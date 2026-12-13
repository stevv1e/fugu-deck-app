"""Защищённая очередь команд между агентом пространства и устройством владельца.

Устройство само делает аутентифицированный long poll. Сервер не открывает соединение
к устройству и никогда повторно не ставит на выполнение уже начатую write/danger-команду.
"""
from __future__ import annotations

import asyncio
import json
import re
import shlex
import time
from typing import Any

from .db import new_id
from .terminal_policy import command_risk

MAX_OUTPUT = 512 * 1024
ONLINE_SECONDS = 45
FINISHED = ("done", "error", "cancelled", "timeout", "unknown")


class DeviceTerminalError(RuntimeError):
    pass


class DeviceTerminalBroker:
    def __init__(self, db):
        self.db = db
        self.presence: dict[tuple[str, str], dict] = {}

    async def recover(self) -> None:
        now = time.time()
        async with self.db.conn.execute(
            "SELECT id,status FROM device_terminal_jobs WHERE status IN ('queued','running')"
        ) as cur:
            rows = await cur.fetchall()
        for row in rows:
            status = "cancelled" if row["status"] == "queued" else "unknown"
            error = "Сервер перезапустился до начала выполнения" if status == "cancelled" else \
                "Сервер перезапустился во время выполнения; результат неизвестен, команда НЕ повторялась"
            await self.db.conn.execute(
                "UPDATE device_terminal_jobs SET status=?,error=?,updated_at=?,finished_at=? WHERE id=?",
                (status, error, now, now, row["id"]),
            )
        await self.db.conn.execute(
            "UPDATE device_terminal_inputs SET input='',status='cancelled' WHERE status='queued'"
        )
        await self.db.conn.commit()

    def _presence(self, user_id: str, device_id: str) -> dict | None:
        item = self.presence.get((user_id, device_id))
        if not item or item["expires_at"] < time.time():
            return None
        return item

    async def devices(self, user_id: str) -> list[dict]:
        return [self._public_presence(v) for (uid, _), v in self.presence.items()
                if uid == user_id and v["expires_at"] >= time.time()]

    @staticmethod
    def _public_presence(item: dict) -> dict:
        return {k: item[k] for k in ("device_id", "platform", "shells", "mode", "root", "agent_signature", "last_seen")}

    @staticmethod
    def _session_name(job: dict) -> str:
        command = str(job.get("command") or "").strip()
        if not re.match(r"^ssh(?:\.exe)?(?:\s|$)", command, re.IGNORECASE):
            return command[:120]
        try:
            tokens = shlex.split(command, posix=True)
        except ValueError:
            return command[:120]
        with_value = {"-B", "-b", "-c", "-D", "-E", "-e", "-F", "-I", "-i", "-J", "-L", "-l", "-m", "-O", "-o", "-P", "-p", "-Q", "-R", "-S", "-W", "-w"}
        skip_next = False
        for token in tokens[1:]:
            if skip_next:
                skip_next = False
                continue
            if token in with_value:
                skip_next = True
                continue
            if token.startswith("-"):
                continue
            return token[:120]
        return command[:120]

    @classmethod
    def _session(cls, job: dict) -> dict:
        command = str(job.get("command") or "").strip()
        ssh = bool(re.match(r"^ssh(?:\.exe)?(?:\s|$)", command, re.IGNORECASE))
        return {
            "session_id": job["id"], "name": cls._session_name(job), "kind": "ssh" if ssh else "local",
            "device_id": job["device_id"], "status": job["status"], "origin": job["origin"],
            "shell": job["shell"], "cwd": job["cwd"], "remote_cwd": job.get("remote_cwd") or "",
            "accepts_input": job["status"] == "running",
            "can_attach": ssh and job["status"] == "running" and job["origin"] == "manual",
        }

    async def sessions(self, user_id: str, device_id: str = "") -> list[dict]:
        jobs = await self.jobs(user_id, device_id, 100)
        return [self._session(job) for job in jobs if job["status"] in ("queued", "running")]

    async def resolve_session(self, user_id: str, selector: str, device_id: str = "") -> dict:
        wanted = str(selector or "").strip().casefold()
        if not wanted:
            raise DeviceTerminalError("Укажите активную сессию")
        matches = [session for session in await self.sessions(user_id, device_id)
                   if wanted in (session["session_id"].casefold(), session["name"].casefold())]
        if not matches:
            raise DeviceTerminalError("Активная сессия не найдена — вызовите terminal_sessions")
        if len(matches) > 1:
            raise DeviceTerminalError("Несколько сессий с таким именем — используйте session_id")
        return matches[0]

    def allows_unsigned_agent(self, user_id: str, device_id: str) -> bool:
        item = self._presence(user_id, device_id)
        return bool(item and item["agent_signature"] is False)

    async def poll(self, user: dict, device_id: str, capabilities: dict, wait_seconds: int = 20) -> dict:
        now = time.time()
        item = {
            "device_id": device_id,
            "platform": str(capabilities.get("platform") or ""),
            "shells": capabilities.get("shells") or [],
            "mode": str(capabilities.get("mode") or "read"),
            "root": str(capabilities.get("root") or "")[:500],
            "agent_signature": bool(capabilities.get("agent_signature", True)),
            "last_seen": now,
            "expires_at": now + ONLINE_SECONDS,
        }
        self.presence[(user["id"], device_id)] = item
        deadline = now + max(0, min(wait_seconds, 25))
        while True:
            job = await self._take(user["id"], device_id)
            inputs = await self._take_inputs(user["id"], device_id)
            stops = await self._take_stops(user["id"], device_id)
            if job or inputs or stops or time.time() >= deadline:
                return {"job": job, "inputs": inputs, "stop_jobs": stops, "server_time": time.time()}
            await asyncio.sleep(min(0.2, max(0.01, deadline - time.time())))

    async def _take(self, user_id: str, device_id: str) -> dict | None:
        now = time.time()
        row = await self.db._one(
            "SELECT * FROM device_terminal_jobs WHERE user_id=? AND device_id=? AND status='queued' ORDER BY created_at LIMIT 1",
            (user_id, device_id),
        )
        if not row:
            return None
        cur = await self.db.conn.execute(
            "UPDATE device_terminal_jobs SET status='running',started_at=?,updated_at=? WHERE id=? AND status='queued'",
            (now, now, row["id"]),
        )
        await self.db.conn.commit()
        if cur.rowcount != 1:
            return None
        return self._job({**row, "status": "running", "started_at": now, "updated_at": now}, command=True)

    async def _take_stops(self, user_id: str, device_id: str) -> list[str]:
        rows = await self.db._all(
            "SELECT id FROM device_terminal_jobs WHERE user_id=? AND device_id=? AND status='cancelled' AND cancel_notified=0",
            (user_id, device_id),
        )
        ids = [r["id"] for r in rows]
        if ids:
            await self.db.conn.execute(
                f"UPDATE device_terminal_jobs SET cancel_notified=1 WHERE id IN ({','.join('?' * len(ids))})", ids
            )
            await self.db.conn.commit()
        return ids

    async def _take_inputs(self, user_id: str, device_id: str) -> list[dict]:
        rows = await self.db._all(
            "SELECT * FROM device_terminal_inputs WHERE user_id=? AND device_id=? AND status='queued' ORDER BY created_at LIMIT 20",
            (user_id, device_id),
        )
        result = []
        now = time.time()
        for row in rows:
            cur = await self.db.conn.execute(
                "UPDATE device_terminal_inputs SET input='',status='delivered',delivered_at=? WHERE id=? AND status='queued'",
                (now, row["id"]),
            )
            if cur.rowcount == 1:
                result.append({"input_id": row["id"], "job_id": row["job_id"],
                               "input": row["input"], "press_enter": bool(row["press_enter"])})
        if rows:
            await self.db.conn.commit()
        return result

    async def write(self, user_id: str, job_id: str, data: object, press_enter: object = True) -> dict:
        if not isinstance(data, str) or len(data) > 64 * 1024 or "\x00" in data:
            raise DeviceTerminalError("Ввод должен быть строкой до 64 КиБ без NUL")
        if not data and press_enter is not True:
            raise DeviceTerminalError("Пустой ввод без Enter не имеет действия")
        job = await self.get(user_id, job_id)
        if job["status"] != "running":
            raise DeviceTerminalError("Вводить можно только в запущенную команду")
        count = await self.db._one(
            "SELECT COUNT(*) n FROM device_terminal_inputs WHERE job_id=? AND status='queued'", (job_id,)
        )
        if count["n"] >= 20:
            raise DeviceTerminalError("Очередь ввода заполнена — дождитесь обработки")
        input_id, now = new_id(), time.time()
        await self.db.conn.execute(
            """INSERT INTO device_terminal_inputs (id,job_id,user_id,device_id,input,press_enter,status,created_at)
            VALUES (?,?,?,?,?,?,'queued',?)""",
            (input_id, job_id, user_id, job["device_id"], data, int(press_enter is not False), now),
        )
        await self.db.conn.commit()
        return {"input_id": input_id, "job_id": job_id, "device_id": job["device_id"],
                "status": "queued", "note": "Ввод будет передан один раз; результат читайте через terminal_read"}

    async def create(self, user: dict, args: dict, *, run_id: str, origin: str, approval: str,
                     approval_args: dict | None = None, require_approval: bool = True) -> dict:
        device_id = str(args.get("device_id") or "")
        present = self._presence(user["id"], device_id)
        if not present:
            raise DeviceTerminalError("Устройство офлайн: откройте пространство на нём и включите локальный терминал")
        command = str(args["command"]).strip()
        shell = str(args.get("shell") or ("sh" if present["platform"] == "android" else "powershell"))
        risk = command_risk(command)
        unsigned_agent = origin == "agent" and self.allows_unsigned_agent(user["id"], device_id)
        if require_approval and risk != "read" and not approval and not unsigned_agent:
            raise DeviceTerminalError("Изменяющей или опасной команде нужна подпись владельца")
        attach_job_id = str(args.get("attach_job_id") or "")
        if attach_job_id:
            if origin != "agent":
                raise DeviceTerminalError("Прикрепление к существующей сессии доступно только командам агента")
            if present["platform"] != "windows":
                raise DeviceTerminalError("Прикрепление к SSH-сессии поддерживается только на Windows")
            try:
                parent = await self._owned(user["id"], device_id, attach_job_id)
            except DeviceTerminalError as error:
                raise DeviceTerminalError("Прикрепиться можно только к активной ручной SSH-сессии") from error
            parent_command = str(parent.get("command") or "").strip().lower()
            if parent["status"] != "running" or parent["origin"] != "manual" or not parent_command.startswith(("ssh ", "ssh.exe ")):
                raise DeviceTerminalError("Прикрепиться можно только к активной ручной SSH-сессии")
        count = await self.db._one(
            "SELECT COUNT(*) n FROM device_terminal_jobs WHERE device_id=? AND status IN ('queued','running')", (device_id,)
        )
        if count["n"] >= 20:
            raise DeviceTerminalError("Очередь устройства заполнена")
        now, jid = time.time(), new_id()
        record = {
            "id": jid, "user_id": user["id"], "device_id": device_id,
            "conversation_id": args.get("conversation_id") or "", "run_id": run_id,
            "command": command, "cwd": str(args.get("cwd") or ""), "shell": shell,
            "risk": risk, "timeout_seconds": int(args.get("timeout_seconds") or 120),
            "status": "queued", "origin": origin, "attach_job_id": attach_job_id,
            "channel": "attached" if attach_job_id else "local", "remote_cwd": "",
            "args": json.dumps(approval_args if approval_args is not None else args, ensure_ascii=False),
            "approval": approval, "created_at": now, "updated_at": now,
        }
        await self.db.conn.execute(
            """INSERT INTO device_terminal_jobs
            (id,user_id,device_id,conversation_id,run_id,command,cwd,shell,risk,timeout_seconds,status,origin,attach_job_id,channel,remote_cwd,args,approval,created_at,updated_at)
            VALUES (:id,:user_id,:device_id,:conversation_id,:run_id,:command,:cwd,:shell,:risk,:timeout_seconds,:status,:origin,:attach_job_id,:channel,:remote_cwd,:args,:approval,:created_at,:updated_at)""",
            record,
        )
        await self.db.conn.commit()
        return self._job(record, command=True)

    async def result(self, user: dict, device_id: str, job_id: str, body: dict) -> dict:
        row = await self._owned(user["id"], device_id, job_id)
        if row["status"] == "cancelled" and body.get("done"):
            return self._job(row)
        if row["status"] not in ("running", "unknown"):
            raise DeviceTerminalError("Команда уже завершена — повторный результат не принят")
        output = str(body.get("output") or "")
        truncated = len(output) > MAX_OUTPUT
        output = output[-MAX_OUTPUT:]
        done = bool(body.get("done"))
        status = str(body.get("status") or ("done" if done else "running"))
        if status not in ("running", *FINISHED):
            raise DeviceTerminalError("Неизвестный статус команды")
        now = time.time()
        error = str(body.get("error") or "")[:2000]
        channel = str(body.get("channel") or row["channel"] or "local")
        if channel not in ("local", "attached", "dedicated"):
            raise DeviceTerminalError("Неизвестный канал терминала")
        remote_cwd = str(body.get("remote_cwd") or row["remote_cwd"] or "")[:4096]
        exit_code = body.get("exit_code")
        if not isinstance(exit_code, int):
            exit_code = None
        await self.db.conn.execute(
            """UPDATE device_terminal_jobs SET status=?,output=?,error=?,exit_code=?,truncated=?,updated_at=?,channel=?,remote_cwd=?,
            finished_at=CASE WHEN ?=1 THEN ? ELSE finished_at END WHERE id=?""",
            (status, output, error, exit_code, int(truncated or bool(row["truncated"])), now, channel, remote_cwd, int(done), now, job_id),
        )
        if done:
            await self.db.conn.execute(
                "UPDATE device_terminal_inputs SET input='',status='cancelled' WHERE job_id=? AND status='queued'", (job_id,)
            )
        await self.db.conn.commit()
        row = await self.db._one("SELECT * FROM device_terminal_jobs WHERE id=?", (job_id,))
        return self._job(row)

    async def get(self, user_id: str, job_id: str) -> dict:
        row = await self.db._one("SELECT * FROM device_terminal_jobs WHERE id=? AND user_id=?", (job_id, user_id))
        if not row:
            raise DeviceTerminalError("Задача терминала не найдена")
        return self._job(row, command=True)

    async def jobs(self, user_id: str, device_id: str = "", limit: int = 50) -> list[dict]:
        if device_id:
            rows = await self.db._all(
                "SELECT * FROM device_terminal_jobs WHERE user_id=? AND device_id=? ORDER BY created_at DESC LIMIT ?",
                (user_id, device_id, min(max(limit, 1), 100)),
            )
        else:
            rows = await self.db._all(
                "SELECT * FROM device_terminal_jobs WHERE user_id=? ORDER BY created_at DESC LIMIT ?",
                (user_id, min(max(limit, 1), 100)),
            )
        return [self._job(r, command=True) for r in rows]

    async def cancel(self, user_id: str, job_id: str) -> dict:
        row = await self.db._one("SELECT * FROM device_terminal_jobs WHERE id=? AND user_id=?", (job_id, user_id))
        if not row:
            raise DeviceTerminalError("Задача терминала не найдена")
        if row["status"] not in FINISHED:
            await self.db.conn.execute(
                "UPDATE device_terminal_jobs SET status='cancelled',error=?,updated_at=?,finished_at=?,cancel_notified=0 WHERE id=?",
                ("Остановлено пользователем", time.time(), time.time(), job_id),
            )
            await self.db.conn.execute(
                "UPDATE device_terminal_inputs SET input='',status='cancelled' WHERE job_id=? AND status='queued'", (job_id,)
            )
            await self.db.conn.commit()
        return await self.get(user_id, job_id)

    async def wait(self, user_id: str, job_id: str, timeout: float) -> dict:
        deadline = time.time() + timeout
        try:
            while True:
                job = await self.get(user_id, job_id)
                if job["status"] in FINISHED:
                    return job
                if time.time() >= deadline:
                    await self.db.conn.execute(
                        "UPDATE device_terminal_jobs SET status='unknown',error=?,updated_at=? WHERE id=? AND status='running'",
                        ("Устройство не вернуло результат вовремя; команда не повторялась", time.time(), job_id),
                    )
                    await self.db.conn.execute(
                        "UPDATE device_terminal_inputs SET input='',status='cancelled' WHERE job_id=? AND status='queued'", (job_id,)
                    )
                    await self.db.conn.commit()
                    return await self.get(user_id, job_id)
                await asyncio.sleep(min(0.2, max(0.01, deadline - time.time())))
        except asyncio.CancelledError:
            await self.cancel(user_id, job_id)
            raise

    async def _owned(self, user_id: str, device_id: str, job_id: str) -> dict:
        row = await self.db._one(
            "SELECT * FROM device_terminal_jobs WHERE id=? AND user_id=? AND device_id=?", (job_id, user_id, device_id)
        )
        if not row:
            raise DeviceTerminalError("Задача не принадлежит этому устройству")
        return row

    @staticmethod
    def _job(row: dict, command: bool = False) -> dict:
        out = {k: row.get(k) for k in (
            "id", "device_id", "conversation_id", "run_id", "cwd", "shell", "risk", "timeout_seconds", "status",
            "origin", "attach_job_id", "channel", "remote_cwd", "output", "error", "exit_code", "truncated", "created_at", "updated_at", "started_at", "finished_at",
        )}
        if command:
            out["command"] = row.get("command")
            out["args"] = json.loads(row["args"]) if isinstance(row.get("args"), str) else row.get("args", {})
            out["approval"] = row.get("approval") or ""
        return out


def device_id_of(user: dict) -> str:
    return str(user.get("_device_id") or (user.get("_device") or {}).get("id") or "")
