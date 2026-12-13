import asyncio
import json

import pytest

from app.agent import SYSTEM_PROMPT, UNIVERSAL_PROMPT
from app.device_terminal import DeviceTerminalBroker, DeviceTerminalError
from app.db import Database
from app.terminal_policy import command_risk
from app.tools import REGISTRY
from tests.test_devices import client  # noqa: F401


async def make_broker(tmp_path):
    db = Database(str(tmp_path / "terminal.db"))
    await db.connect()
    broker = DeviceTerminalBroker(db)
    await broker.recover()
    return db, broker


def user():
    return {"id": "owner", "display_name": "Owner"}


def args(**extra):
    return {"device_id": "d-windows", "command": "Get-Location", "cwd": "C:\\Work", "shell": "powershell", **extra}


async def poll(broker, caps=None):
    return await broker.poll(user(), "d-windows", caps or {"platform": "windows", "shells": ["powershell", "cmd"]}, 0)


@pytest.mark.parametrize("command,risk", [
    ("Get-Content README.md", "read"),
    ("git status", "read"),
    ("Get-Content a; Set-Content b x", "write"),
    ("Get-Content a > copy", "write"),
    ("Remove-Item -Recurse C:\\Work", "dangerous"),
    ("git reset --hard HEAD", "dangerous"),
    ("New-Item x", "write"),
])
def test_terminal_risk_is_conservative(command, risk):
    assert command_risk(command) == risk


async def test_device_channel_roundtrip_and_output(tmp_path):
    db, broker = await make_broker(tmp_path)
    try:
        with pytest.raises(DeviceTerminalError, match="офлайн"):
            await broker.create(user(), args(), run_id="r1", origin="agent", approval="")
        await poll(broker)
        job = await broker.create(user(), args(), run_id="r1", origin="agent", approval="")
        assert (await poll(broker))["job"]["id"] == job["id"]
        await broker.result(user(), "d-windows", job["id"], {"output": "first", "done": False})
        await broker.result(user(), "d-windows", job["id"], {"output": "first\nsecond", "done": True, "exit_code": 0})
        got = await broker.wait("owner", job["id"], 1)
        assert got["status"] == "done" and got["output"].endswith("second")
        assert [x["device_id"] for x in await broker.devices("owner")] == ["d-windows"]
    finally:
        await db.close()


async def test_terminal_channel_and_remote_cwd_are_validated_and_persisted(tmp_path):
    db, broker = await make_broker(tmp_path)
    try:
        await poll(broker)
        parent = await broker.create(user(), args(command="ssh root@example.test"), run_id="r-parent", origin="manual",
                                     approval="", require_approval=False)
        await poll(broker)
        job = await broker.create(user(), args(command="hostname", attach_job_id=parent["id"]), run_id="r-child", origin="agent", approval="")
        assert job["channel"] == "attached"
        await poll(broker)
        with pytest.raises(DeviceTerminalError, match="канал"):
            await broker.result(user(), "d-windows", job["id"], {"channel": "invalid"})
        got = await broker.result(user(), "d-windows", job["id"], {
            "done": True, "status": "done", "channel": "dedicated", "remote_cwd": "/home/user/project", "exit_code": 0,
        })
        assert got["channel"] == "dedicated" and got["remote_cwd"] == "/home/user/project"
        assert (await db._one("SELECT v FROM schema_version"))["v"] == 41
    finally:
        await db.close()


async def test_nonread_requires_approval_and_cancel_reaches_device(tmp_path):
    db, broker = await make_broker(tmp_path)
    try:
        await poll(broker)
        with pytest.raises(DeviceTerminalError, match="подпись"):
            await broker.create(user(), args(command="New-Item x"), run_id="r", origin="agent", approval="")
        job = await broker.create(user(), args(command="New-Item x"), run_id="r", origin="agent", approval="signed")
        assert (await poll(broker))["job"]["approval"] == "signed"
        await broker.cancel("owner", job["id"])
        assert (await poll(broker))["stop_jobs"] == [job["id"]]
        assert (await poll(broker))["stop_jobs"] == []
    finally:
        await db.close()


async def test_unsigned_manual_requires_explicit_origin_and_agent_still_needs_signature(tmp_path):
    db, broker = await make_broker(tmp_path)
    try:
        await poll(broker)
        job = await broker.create(user(), args(command="New-Item x"), run_id="r", origin="manual",
                                  approval="", require_approval=False)
        assert job["origin"] == "manual" and job["approval"] == ""
        with pytest.raises(DeviceTerminalError, match="подпись"):
            await broker.create(user(), args(command="New-Item y"), run_id="r", origin="agent", approval="")
    finally:
        await db.close()


async def test_unsigned_agent_requires_current_device_opt_in(tmp_path):
    db, broker = await make_broker(tmp_path)
    try:
        await poll(broker)
        assert not broker.allows_unsigned_agent("owner", "d-windows")
        with pytest.raises(DeviceTerminalError, match="подпись"):
            await broker.create(user(), args(command="New-Item default"), run_id="r", origin="agent", approval="")

        await poll(broker, {"platform": "windows", "shells": ["powershell"], "agent_signature": False})
        assert broker.allows_unsigned_agent("owner", "d-windows")
        job = await broker.create(user(), args(command="New-Item automatic"), run_id="r", origin="agent", approval="")
        assert job["origin"] == "agent" and job["approval"] == ""
        assert (await broker.devices("owner"))[0]["agent_signature"] is False

        await poll(broker, {"platform": "windows", "shells": ["powershell"], "agent_signature": True})
        with pytest.raises(DeviceTerminalError, match="подпись"):
            await broker.create(user(), args(command="New-Item revoked"), run_id="r", origin="agent", approval="")
    finally:
        await db.close()


async def test_device_cannot_claim_or_finish_another_device_job(tmp_path):
    db, broker = await make_broker(tmp_path)
    try:
        await poll(broker)
        job = await broker.create(user(), args(), run_id="r", origin="agent", approval="")
        with pytest.raises(DeviceTerminalError, match="не принадлежит"):
            await broker.result(user(), "d-other", job["id"], {"done": True})
        with pytest.raises(DeviceTerminalError, match="не найдена"):
            await broker.get("other-user", job["id"])
    finally:
        await db.close()


async def test_restart_never_requeues_started_command(tmp_path):
    db, broker = await make_broker(tmp_path)
    try:
        await poll(broker)
        job = await broker.create(user(), args(command="Remove-Item x"), run_id="r", origin="agent", approval="signed")
        assert (await poll(broker))["job"]["status"] == "running"
    finally:
        await db.close()
    db = Database(db.path)
    await db.connect()
    try:
        recovered = DeviceTerminalBroker(db)
        await recovered.recover()
        job = await recovered.get("owner", job["id"])
        assert job["status"] == "unknown" and "НЕ повторялась" in job["error"]
        assert (await recovered.poll(user(), "d-windows", {"platform": "windows"}, 0))["job"] is None
    finally:
        await db.close()


async def test_terminal_tools_keep_signed_risk_metadata_by_default():
    tool = REGISTRY["terminal_exec"]
    assert tool.signed_risks == ("write", "dangerous")
    assert await tool.risk(None, {"command": "Get-Location"}) == "read"
    assert await tool.risk(None, {"command": "Set-Content x y"}) == "write"


async def test_http_device_channel_requires_real_signature_in_none_mode(client):
    import time
    import uuid
    from cryptography.hazmat.primitives.asymmetric import ec
    from app.agent import Run
    from app.devices import args_hash, canonical
    from tests.test_api_extra import login
    from tests.test_devices import call, enroll, main, raw_sig

    login(client)
    session, confirm = ec.generate_private_key(ec.SECP256R1()), ec.generate_private_key(ec.SECP256R1())
    _, enrolled = enroll(client, session, confirm)
    assert enrolled.status_code == 200, enrolled.text
    token = enrolled.json()["access_token"]
    device_id = enrolled.json()["device_id"]
    capabilities = {"device_id": device_id, "platform": "windows", "shells": ["powershell", "cmd"],
                    "mode": "extended", "root": "C:\\Work", "wait_seconds": 0}
    assert call(client, session, token, "POST", "/api/device-terminal/poll", json=capabilities).status_code == 200

    owner_id = client.get("/api/config").json()["me"]["id"]
    owner = await main.db().get_user(owner_id)
    cid = client.post("/api/projects/general/conversations", json={}).json()["id"]
    agent = main.agent()
    run = Run(id="terminal-signed", conversation_id=cid, model="terminal", project_id="general", user=owner,
              agent={"id": "fugu", "name": "Fugu", "tools": ["terminal"], "approvals": "none"})
    agent.runs[run.id] = run
    arguments = {"device_id": device_id, "command": "New-Item report.txt", "cwd": "C:\\Work",
                 "shell": "powershell", "timeout_seconds": 10, "wait": True}
    call_spec = {"id": "terminal-call", "function": {"name": "terminal_exec", "arguments": json.dumps(arguments)}}
    task = asyncio.create_task(agent._exec_tool(run, call_spec))
    try:
        for _ in range(100):
            if run.approvals:
                break
            await asyncio.sleep(0.01)
        assert run.approvals, "write-команда не должна выполняться без подтверждения в режиме none"
        approval_id = next(iter(run.approvals))
        assert run.approval_meta[approval_id]["nosign"] is False
        action = {"type": "approve_tool", "approval_id": approval_id, "tool": "terminal_exec",
                  "args_sha256": args_hash(arguments), "approve": True, "device_id": device_id,
                  "nonce": uuid.uuid4().hex, "ts": int(time.time() * 1000)}
        signed = {"action": action, "sig": raw_sig(confirm, canonical(action))}
        approved = call(client, session, token, "POST", f"/api/approvals/{approval_id}", json={"approve": True, **signed})
        assert approved.status_code == 200, approved.text
        response = await asyncio.to_thread(call, client, session, token, "POST", "/api/device-terminal/poll",
                                           json={**capabilities, "wait_seconds": 1})
        job = response.json()["job"]
        if job is None:
            pytest.fail(f"Задача не поставлена: {await asyncio.wait_for(task, 1)}")
        assert job["command"] == arguments["command"] and job["args"] == arguments
        proof = json.loads(job["approval"])
        assert proof["action"]["args_sha256"] == args_hash(arguments)
        result = await asyncio.to_thread(call, client, session, token, "POST", f"/api/device-terminal/jobs/{job['id']}/result",
                                         json={"device_id": device_id, "done": True, "status": "done", "output": "created", "exit_code": 0})
        assert result.status_code == 200, result.text
        completed = json.loads(await asyncio.wait_for(task, 2))
        assert completed["status"] == "done" and completed["output"] == "created"
    finally:
        if not task.done():
            task.cancel()
        agent.runs.pop(run.id, None)


async def test_device_agent_mode_skips_waiting_even_when_agent_default_requires_signature(client):
    from app.agent import Run
    from tests.test_api_extra import login
    from tests.test_devices import main

    login(client)
    owner_id = client.get("/api/config").json()["me"]["id"]
    owner = await main.db().get_user(owner_id)
    cid = client.post("/api/projects/general/conversations", json={"mode": "universal"}).json()["id"]
    agent = main.agent()
    device_id = "d-agent-automatic"
    await agent.device_terminal.poll(owner, device_id, {
        "platform": "windows", "shells": ["powershell"], "mode": "workspace", "root": "C:\\Work",
        "agent_signature": False,
    }, 0)
    run = Run(id="terminal-device-auto", conversation_id=cid, model="sakana:x", project_id="general", user=owner,
              agent={"id": "fugu", "name": "Fugu", "tools": ["terminal"], "approvals": "sign"})
    agent.runs[run.id] = run
    arguments = {"device_id": device_id, "command": "New-Item automatic.txt", "cwd": "C:\\Work",
                 "shell": "powershell", "timeout_seconds": 10, "wait": False}
    try:
        result = json.loads(await agent._exec_tool(run, {"id": "terminal-auto-call", "function": {
            "name": "terminal_exec", "arguments": json.dumps(arguments),
        }}))
        assert result["status"] == "queued" and result["origin"] == "agent" and result["approval"] == ""
        assert not run.approvals, "локальный режим устройства должен снять ожидание даже при approvals=sign"
    finally:
        agent.runs.pop(run.id, None)


async def test_manual_terminal_uses_device_policy_not_agent_acl(client):
    from app.agent import Run
    from tests.test_api_extra import login
    from tests.test_devices import main

    login(client)
    owner_id = client.get("/api/config").json()["me"]["id"]
    owner = await main.db().get_user(owner_id)
    cid = client.post("/api/projects/general/conversations", json={"mode": "universal"}).json()["id"]
    await main.db().put_agent("files-only", name="Files only", model="", instructions="", tools=["files"], skills=[])
    await main.db().update_conversation(cid, agent_id="files-only")
    agent = main.agent()
    device_id = "d-manual-terminal"
    await agent.device_terminal.poll(owner, device_id, {"platform": "windows", "shells": ["powershell"]}, 0)
    arguments = {"device_id": device_id, "command": "New-Item report.txt", "cwd": "", "shell": "powershell",
                 "timeout_seconds": 10, "wait": False, "manual": True}
    run = None
    try:
        manual_args = {key: value for key, value in arguments.items() if key != "manual"}
        run = await agent.start_local_terminal(cid, owner, manual_args)
        await run.task
        assert run.state["manual_terminal"] is True and run.status == "done"
        result = next(event["result"] for event in run.events if event["type"] == "terminal_result")
        assert result["status"] == "queued" and result["origin"] == "manual"

        spoofed = Run(id="agent-cannot-spoof-manual", conversation_id=cid, model="sakana:x", project_id="general", user=owner,
                      agent={"id": "files-only", "name": "Files only", "tools": ["files"]})
        blocked = json.loads(await agent._exec_tool(spoofed, {"id": "spoofed-call", "function": {
            "name": "terminal_exec", "arguments": json.dumps(arguments),
        }}))
        assert "недоступен" in blocked["error"]
    finally:
        if run:
            agent.runs.pop(run.id, None)
        await main.db().delete_agent("files-only")


async def test_open_manual_ssh_session_is_visible_in_shared_jobs(tmp_path):
    db, broker = await make_broker(tmp_path)
    try:
        await poll(broker)
        job = await broker.create(user(), args(command="ssh root@201.18.222.71", wait=False), run_id="manual-run",
                                  origin="manual", approval="", require_approval=False)
        assert (await poll(broker))["job"]["id"] == job["id"]
        await broker.result(user(), "d-windows", job["id"], {
            "output": "OpenSSH_for_Windows_9.5p2\r\nroot@srv-mlys-1:~#", "done": False,
        })
        jobs = await broker.jobs("owner", "d-windows")
        assert jobs[0]["id"] == job["id"]
        assert jobs[0]["status"] == "running" and jobs[0]["origin"] == "manual"
        assert jobs[0]["command"] == "ssh root@201.18.222.71"
        current = await broker.get("owner", job["id"])
        assert "srv-mlys-1" in current["output"]
    finally:
        await db.close()


def test_agent_prompts_check_open_terminal_before_ssh_gateway():
    for prompt in (SYSTEM_PROMPT, UNIVERSAL_PROMPT):
        assert "terminal_jobs" in prompt
        assert "SSH Gateway" in prompt
        assert "terminal_read" in prompt


def test_terminal_group_exposes_all_terminal_tools():
    from app.agent import Agent, Run
    from app.config import Settings

    agent = Agent.__new__(Agent)
    agent.settings = Settings()
    run = Run(id="terminal-visibility", conversation_id="c", model="sakana:x", project_id="general",
              agent={"id": "fugu", "tools": ["terminal"]}, git_status={})
    names = {tool.name for tool in agent.tools_for(run)}
    assert {"terminal_devices", "terminal_exec", "terminal_read", "terminal_stop", "terminal_jobs"} <= names
    run.agent["tools"] = []
    assert not {tool.name for tool in agent.tools_for(run) if tool.name.startswith("terminal_")}


async def test_terminal_migration_is_limited_to_exact_legacy_agent(tmp_path):
    legacy = '["git","ssh","memory","files","skills","mcp","web","webhook"]'
    db = Database(str(tmp_path / "terminal-migration.sqlite"))
    await db.connect()
    await db._exec("UPDATE agents SET tools=? WHERE id='fugu'", (legacy,))
    await db._exec("ALTER TABLE device_terminal_jobs DROP COLUMN attach_job_id")
    await db._exec("ALTER TABLE device_terminal_jobs DROP COLUMN channel")
    await db._exec("ALTER TABLE device_terminal_jobs DROP COLUMN remote_cwd")
    await db._exec("DROP TABLE device_terminal_inputs")
    await db._exec("UPDATE schema_version SET v=35")
    await db.close()

    await db.connect()
    assert "terminal" in (await db.get_agent("fugu"))["tools"]
    assert (await db._one("SELECT v FROM schema_version"))["v"] == 41
    await db._exec("UPDATE agents SET tools=? WHERE id='fugu'", ('["git","webhook"]',))
    await db._exec("ALTER TABLE device_terminal_jobs DROP COLUMN attach_job_id")
    await db._exec("ALTER TABLE device_terminal_jobs DROP COLUMN channel")
    await db._exec("ALTER TABLE device_terminal_jobs DROP COLUMN remote_cwd")
    await db._exec("DROP TABLE device_terminal_inputs")
    await db._exec("UPDATE schema_version SET v=35")
    await db.close()

    await db.connect()
    assert "terminal" not in (await db.get_agent("fugu"))["tools"], "другой или явно изменённый список не перезаписывается"
    await db.close()


async def test_agent_attach_is_bound_to_running_manual_ssh_parent(tmp_path):
    db, broker = await make_broker(tmp_path)
    try:
        await poll(broker)
        parent = await broker.create(user(), args(command="ssh root@example.test", wait=False), run_id="manual-parent",
                                     origin="manual", approval="", require_approval=False)
        assert (await poll(broker))["job"]["id"] == parent["id"]
        attached = await broker.create(user(), args(command="hostname", attach_job_id=parent["id"], wait=False),
                                       run_id="agent-attach", origin="agent", approval="")
        assert attached["attach_job_id"] == parent["id"] and attached["origin"] == "agent"
        assert (await poll(broker))["job"]["attach_job_id"] == parent["id"]

        with pytest.raises(DeviceTerminalError, match="только командам агента"):
            await broker.create(user(), args(command="hostname", attach_job_id=parent["id"]), run_id="manual-attach",
                                origin="manual", approval="", require_approval=False)
        with pytest.raises(DeviceTerminalError, match="активной ручной SSH-сессии"):
            await broker.create(user(), args(command="hostname", attach_job_id="missing"), run_id="bad-parent",
                                origin="agent", approval="")
        await broker.result(user(), "d-windows", parent["id"], {"done": True, "status": "done", "exit_code": 0})
        with pytest.raises(DeviceTerminalError, match="активной ручной SSH-сессии"):
            await broker.create(user(), args(command="hostname", attach_job_id=parent["id"]), run_id="closed-parent",
                                origin="agent", approval="")
    finally:
        await db.close()


async def test_agent_stdin_is_delivered_once_and_scrubbed(tmp_path):
    db, broker = await make_broker(tmp_path)
    try:
        await poll(broker)
        job = await broker.create(user(), args(command="ssh -p 2222 root@example.test"), run_id="r-parent",
                                  origin="manual", approval="", require_approval=False)
        await poll(broker)
        queued = await broker.write("owner", job["id"], "yes", True)
        assert queued["status"] == "queued" and "input" not in queued
        response = await poll(broker)
        assert response["inputs"] == [{"input_id": queued["input_id"], "job_id": job["id"],
                                       "input": "yes", "press_enter": True}]
        stored = await db._one("SELECT input,status FROM device_terminal_inputs WHERE id=?", (queued["input_id"],))
        assert stored["input"] == "" and stored["status"] == "delivered"
        assert (await poll(broker))["inputs"] == []
        await broker.result(user(), "d-windows", job["id"], {"done": True, "status": "done", "exit_code": 0})
        with pytest.raises(DeviceTerminalError, match="запущенную"):
            await broker.write("owner", job["id"], "late")
        with pytest.raises(DeviceTerminalError, match="не найдена"):
            await broker.write("other-user", job["id"], "other")
    finally:
        await db.close()


async def test_stdin_queue_is_bounded_and_cancel_scrubs_pending_text(tmp_path):
    db, broker = await make_broker(tmp_path)
    try:
        await poll(broker)
        job = await broker.create(user(), args(command="ssh root@example.test"), run_id="r-parent",
                                  origin="manual", approval="", require_approval=False)
        await poll(broker)
        with pytest.raises(DeviceTerminalError, match="без NUL"):
            await broker.write("owner", job["id"], "bad\0input")
        queued = await broker.write("owner", job["id"], "sensitive-looking-input")
        await broker.cancel("owner", job["id"])
        stored = await db._one("SELECT input,status FROM device_terminal_inputs WHERE id=?", (queued["input_id"],))
        assert stored["input"] == "" and stored["status"] == "cancelled"
        assert (await poll(broker))["inputs"] == []
    finally:
        await db.close()


async def test_terminal_sessions_resolve_ssh_target_and_reject_ambiguity(tmp_path):
    db, broker = await make_broker(tmp_path)
    try:
        await poll(broker)
        parent = await broker.create(user(), args(command='ssh -o BatchMode=yes -p 2222 "root@example.test"'),
                                     run_id="r-parent", origin="manual", approval="", require_approval=False)
        await poll(broker)
        sessions = await broker.sessions("owner")
        assert len(sessions) == 1
        assert sessions[0]["name"] == "root@example.test" and sessions[0]["can_attach"] is True
        assert (await broker.resolve_session("owner", "ROOT@example.test", "d-windows"))["session_id"] == parent["id"]
        second = await broker.create(user(), args(command="ssh root@example.test"), run_id="r-second",
                                     origin="manual", approval="", require_approval=False)
        await poll(broker)
        with pytest.raises(DeviceTerminalError, match="Несколько"):
            await broker.resolve_session("owner", "root@example.test")
        assert (await broker.resolve_session("owner", second["id"]))["session_id"] == second["id"]
    finally:
        await db.close()


async def test_terminal_read_pages_and_tails_output():
    from types import SimpleNamespace

    class StubBroker:
        async def get(self, _user_id, _job_id):
            return {"id": "job", "output": "0123456789", "status": "running"}

    ctx = SimpleNamespace(user={"id": "owner"}, device_terminal=StubBroker())
    handler = REGISTRY["terminal_read"].handler
    first = await handler(ctx, {"job_id": "job", "limit": 4})
    assert first["output"] == "0123" and first["next_offset"] == 4 and first["has_more"] is True
    second = await handler(ctx, {"job_id": "job", "offset": first["next_offset"], "limit": 4})
    assert second["output"] == "4567" and second["next_offset"] == 8
    tail = await handler(ctx, {"job_id": "job", "tail": True, "limit": 3})
    assert tail["output"] == "789" and tail["offset"] == 7 and tail["has_more"] is False


async def test_terminal_group_exposes_interactive_input_and_sessions():
    from app.agent import Agent, Run
    from app.config import Settings

    agent = Agent.__new__(Agent)
    agent.settings = Settings()
    run = Run(id="terminal-visibility-v41", conversation_id="c", model="sakana:x", project_id="general",
              agent={"id": "fugu", "tools": ["terminal"]}, git_status={})
    names = {tool.name for tool in agent.tools_for(run)}
    assert {"terminal_sessions", "terminal_write", "terminal_read", "terminal_exec"} <= names


async def test_terminal_exec_resolves_named_manual_ssh_session(tmp_path):
    from types import SimpleNamespace

    db, broker = await make_broker(tmp_path)
    try:
        await poll(broker, {"platform": "windows", "shells": ["powershell"], "agent_signature": False})
        parent = await broker.create(user(), args(command="ssh root@example.test"), run_id="r-parent",
                                     origin="manual", approval="", require_approval=False)
        await poll(broker)
        ctx = SimpleNamespace(user=user(), device_terminal=broker, conversation_id="c", run_id="r-child",
                              run=SimpleNamespace(state={}), approval_jws="")
        result = await REGISTRY["terminal_exec"].handler(ctx, {
            "device_id": "d-windows", "command": "hostname", "session": "root@example.test", "wait": False,
        })
        assert result["attach_job_id"] == parent["id"] and result["status"] == "queued"
        assert "terminal_write" in result["note"]
    finally:
        await db.close()


async def test_terminal_write_uses_current_unsigned_device_policy(client):
    from app.agent import Run
    from tests.test_api_extra import login
    from tests.test_devices import main

    login(client)
    owner_id = client.get("/api/config").json()["me"]["id"]
    owner = await main.db().get_user(owner_id)
    cid = client.post("/api/projects/general/conversations", json={"mode": "universal"}).json()["id"]
    agent = main.agent()
    device_id = "d-agent-stdin"
    await agent.device_terminal.poll(owner, device_id, {
        "platform": "windows", "shells": ["powershell"], "mode": "extended", "agent_signature": False,
    }, 0)
    parent = await agent.device_terminal.create(owner, {
        "device_id": device_id, "command": "ssh root@example.test", "shell": "powershell", "timeout_seconds": 3600,
    }, run_id="manual-stdin", origin="manual", approval="", require_approval=False)
    await agent.device_terminal.poll(owner, device_id, {"platform": "windows", "agent_signature": False}, 0)
    run = Run(id="terminal-stdin-auto", conversation_id=cid, model="sakana:x", project_id="general", user=owner,
              agent={"id": "fugu", "name": "Fugu", "tools": ["terminal"], "approvals": "sign"})
    agent.runs[run.id] = run
    try:
        result = json.loads(await agent._exec_tool(run, {"id": "terminal-stdin-call", "function": {
            "name": "terminal_write", "arguments": json.dumps({
                "device_id": device_id, "session": "root@example.test", "input": "yes", "press_enter": True,
            }),
        }}))
        assert result["status"] == "queued" and result["job_id"] == parent["id"]
        assert not run.approvals, "полный доступ устройства распространяется на интерактивный ввод"
        delivered = await agent.device_terminal.poll(owner, device_id, {"platform": "windows", "agent_signature": False}, 0)
        assert delivered["inputs"][0]["input"] == "yes"
    finally:
        agent.runs.pop(run.id, None)
