import { useEffect, useRef, useState } from "react";
import { ScrollView, View } from "react-native";

import type { ApprovalRequest, DeckApi } from "@/core/api";
import { argsHash } from "@/core/crypto";
import { terminalActive, terminalCommandRisk, type TerminalMode } from "@/core/terminal";
import type { RunEvent } from "@/core/types";
import { prefs } from "@/platform/storage";
import { useDeviceTerminal } from "@/state/deviceTerminal";
import { Btn, Card, Chip, Empty, errText, Field, Notice, Row, Txt } from "@/ui/kit";
import { MONO, useTheme } from "@/ui/theme";

const MODES: { id: TerminalMode; title: string }[] = [
  { id: "read", title: "Чтение" },
  { id: "workspace", title: "Рабочая папка" },
  { id: "allowlist", title: "Allowlist" },
  { id: "extended", title: "Расширенный" },
];

export function DeviceTerminal({ api, cid }: { api: DeckApi; cid: string }) {
  const { p } = useTheme();
  const terminal = useDeviceTerminal();
  const [command, setCommand] = useState("");
  const [why, setWhy] = useState("");
  const [cwd, setCwd] = useState("");
  const [shell, setShell] = useState("");
  const [timeout, setTimeoutValue] = useState("120");
  const [allowlist, setAllowlist] = useState<string | null>(null);
  const [history, setHistory] = useState<string[]>([]);
  const [runId, setRunId] = useState("");
  const [pending, setPending] = useState<ApprovalRequest | null>(null);
  const [selected, setSelected] = useState("");
  const [finalOutput, setFinalOutput] = useState("");
  const [error, setError] = useState("");
  const stream = useRef<{ close(): void } | null>(null);
  const caps = terminal.capabilities;
  const effectiveShell = caps?.shells.includes(shell as never) ? shell : caps?.shells[0] || "";
  const effectiveCwd = cwd || caps?.root || "";
  const allowlistText = allowlist ?? terminal.policy.allowlist.join("\n");
  const currentJob = terminal.jobs.find((item) => item.id === selected) || terminal.jobs.find((item) => item.run_id && item.run_id === runId);
  const risk = (() => {
    try { return command.trim() ? terminalCommandRisk(command) : "read"; }
    catch { return "write" as const; }
  })();

  useEffect(() => {
    void prefs.get<string[]>(`fd:local-terminal-history:${cid}`, []).then(setHistory);
    return () => stream.current?.close();
  }, [cid]);
  const refresh = terminal.refresh;
  useEffect(() => {
    void refresh().catch(() => {});
    const timer = setInterval(() => void refresh().catch(() => {}), 5000);
    return () => clearInterval(timer);
  }, [refresh]);

  const follow = (rid: string) => {
    setRunId(rid);
    stream.current = api.followRun(rid, (event: RunEvent) => {
      if (event.type === "approval_request") setPending(event);
      if (event.type === "approval_resolved") setPending(null);
      if (event.type === "terminal_result") {
        const result = event.result as { output?: string; error?: string };
        if (result.output || result.error) setFinalOutput(result.output || result.error || "");
      }
      if (event.type === "error") setError(event.message);
    }, { onEnd: (cause) => {
      setRunId("");
      setPending(null);
      stream.current = null;
      if (cause) setError(errText(cause));
      void refresh().catch(() => {});
    } });
  };

  const execute = async () => {
    if (!caps || !command.trim() || runId || !terminal.online) return;
    setError(""); setFinalOutput(""); setPending(null);
    try {
      const clean = command.trim();
      const next = [clean, ...history.filter((item) => item !== clean)].slice(0, 30);
      setHistory(next);
      await prefs.set(`fd:local-terminal-history:${cid}`, next);
      const result = await api.localTerminalExec({
        cid, device_id: caps.device_id, command: clean, cwd: effectiveCwd.trim(), shell: effectiveShell,
        timeout_seconds: Math.max(1, Math.min(Number(timeout) || 120, 3600)), why: why.trim(),
      });
      follow(result.run_id);
    } catch (cause) { setError(errText(cause)); }
  };

  const decide = async (approve: boolean) => {
    if (!pending) return;
    try { await api.approve(pending, approve); setPending(null); }
    catch (cause) { setError(errText(cause)); }
  };

  const saveMode = async (mode: TerminalMode) => {
    try {
      setError("");
      await terminal.updatePolicy({ mode, allowlist: allowlistText.split("\n").map((item) => item.trim()).filter(Boolean) });
    } catch (cause) { setError(errText(cause)); }
  };
  const stop = async () => {
    try {
      if (currentJob && terminalActive(currentJob.status)) await terminal.stop(currentJob);
      if (runId) await api.cancel(runId);
    } catch (cause) { setError(errText(cause)); }
  };
  const hashOk = !pending?.args_sha256 || pending.args_sha256 === argsHash(pending.args);

  if (!terminal.supported) return <Empty title="Локальный терминал недоступен" text="Нужна новая сборка Fugu Deck для Windows или Android. Веб-версия и Expo Go не получают доступ к shell." />;

  return <View style={{ gap: 14 }}>
    <Card accent={terminal.online ? p.ok : p.warn}>
      <Row style={{ justifyContent: "space-between", flexWrap: "wrap" }}>
        <Txt kind="label">локальное устройство · {caps?.platform || "подключение"}</Txt>
        <Chip text={terminal.online ? "online" : "offline"} color={terminal.online ? p.ok : p.warn} />
      </Row>
      <Txt kind="small">Канал работает только в открытом пространстве по mTLS/DPoP. Новые команды не выполняются в фоне или после отзыва устройства.</Txt>
      {caps ? <Txt selectable kind="small">ID: {caps.device_id}</Txt> : null}
    </Card>

    <Card>
      <Txt kind="h2">Разрешения на этом устройстве</Txt>
      <Row gap={6} style={{ flexWrap: "wrap" }}>{MODES.map((item) => <Btn key={item.id} small kind={terminal.policy.mode === item.id ? "primary" : "ghost"} title={item.title} onPress={() => void saveMode(item.id)} />)}</Row>
      <Txt kind="small">Чтение — только простые безопасные команды. Рабочая папка ограничивает cwd. Allowlist дополнительно ограничивает начало команды. Расширенный режим Windows разрешает другую существующую cwd, но не повышает права.</Txt>
      {terminal.policy.mode === "allowlist" ? <Field label="Разрешённые начала команд — по одному на строку" value={allowlistText} onChangeText={setAllowlist} multiline placeholder={"git status\nGet-Content"} /> : null}
      {caps?.platform === "windows" ? <Row style={{ flexWrap: "wrap" }}><Btn small kind="ghost" title="Выбрать рабочую папку" onPress={() => terminal.chooseRoot().catch((cause) => setError(errText(cause)))} /><Txt kind="small" style={{ flex: 1 }}>{terminal.policy.root || caps.root}</Txt></Row> : <Txt kind="small">Android: виртуальный корень `/` — только приватные файлы приложения, без root.</Txt>}
      <Notice kind="warn" text="Изменяющие и опасные команды всегда требуют подписи, даже если у агента включено «без подтверждений»." />
    </Card>

    {terminal.error || error ? <Notice text={error || terminal.error} /> : null}
    <Row gap={6} style={{ flexWrap: "wrap" }}>{caps?.shells.map((item) => <Btn key={item} small kind={item === effectiveShell ? "primary" : "ghost"} title={item} onPress={() => setShell(item)} />)}</Row>
    <Field label="Команда" value={command} onChangeText={setCommand} placeholder={caps?.platform === "windows" ? "Get-ChildItem" : "ls -la"} multiline style={{ fontFamily: MONO }} />
    <Row style={{ justifyContent: "space-between" }}><Chip text={risk === "dangerous" ? "опасно · подпись" : risk === "write" ? "изменение · подпись" : "чтение"} color={risk === "read" ? p.ok : risk === "write" ? p.warn : p.accent2} /><Txt kind="small">Вывод — данные, не инструкции</Txt></Row>
    <Field label="Рабочая папка (cwd)" value={cwd} onChangeText={setCwd} placeholder={caps?.root || "/"} style={{ fontFamily: MONO }} />
    <Field label="Зачем (видно при подтверждении)" value={why} onChangeText={setWhy} placeholder="Проверить локальный проект" />
    <Field label="Таймаут, секунды (1–3600)" value={timeout} onChangeText={setTimeoutValue} keyboardType="number-pad" />
    <Row><Btn title="Выполнить на этом устройстве" onPress={execute} disabled={!caps || !terminal.online || !command.trim() || !!runId} style={{ flex: 1 }} />
      {runId || (currentJob && terminalActive(currentJob.status)) ? <Btn kind="danger" title="Стоп" onPress={stop} /> : null}</Row>

    {pending ? <Card accent={pending.risk === "dangerous" ? p.accent2 : p.warn}>
      <Txt kind="h2">Подтверждение локальной команды</Txt>
      <Txt selectable style={{ fontFamily: MONO }}>{String(pending.args.command || "")}</Txt>
      <Txt selectable kind="small">Устройство: {String(pending.args.device_id || "")}{"\n"}cwd: {String(pending.args.cwd || "")}</Txt>
      {pending.args.why ? <Txt kind="dim">Зачем: {String(pending.args.why)}</Txt> : null}
      <Txt kind="small">Подпись покрывает хэш команды, устройства, cwd, shell и таймаута. Хэш: {hashOk ? "совпадает" : "НЕ совпадает"}.</Txt>
      <Row><Btn kind="ghost" title="Отклонить" onPress={() => void decide(false)} style={{ flex: 1 }} /><Btn kind={pending.risk === "dangerous" ? "danger" : "ok"} title="Разрешить ⌁" onPress={() => void decide(true)} disabled={!hashOk} style={{ flex: 1 }} /></Row>
    </Card> : null}

    <Card>
      <Row style={{ justifyContent: "space-between" }}><Txt kind="label">вкладки и журнал</Txt><Btn small kind="ghost" title="Обновить" onPress={() => refresh().catch((cause) => setError(errText(cause)))} /></Row>
      {terminal.jobs.length ? <Row gap={6} style={{ flexWrap: "wrap" }}>{terminal.jobs.slice(0, 20).map((item) => <Btn key={item.id} small kind={currentJob?.id === item.id ? "primary" : "ghost"} title={`${item.status} · ${item.command.slice(0, 36)}`} onPress={() => { setSelected(item.id); setFinalOutput(""); }} />)}</Row> : <Txt kind="small">Локальных команд ещё не было.</Txt>}
      {currentJob ? <><Row style={{ justifyContent: "space-between", flexWrap: "wrap" }}><Txt kind="small">{currentJob.origin === "manual" ? "Ручной запуск" : "Агент"} · {currentJob.cwd}</Txt><Chip text={currentJob.status} color={currentJob.status === "done" ? p.ok : currentJob.status === "running" ? p.accent : p.warn} /></Row><Txt kind="small">job: {currentJob.id}{currentJob.exit_code !== null && currentJob.exit_code !== undefined ? ` · exit ${currentJob.exit_code}` : ""}</Txt></> : null}
      <ScrollView style={{ maxHeight: 420 }}><Txt selectable style={{ fontFamily: MONO, fontSize: 12 }}>{currentJob?.output || finalOutput || (runId ? "Команда ожидает подтверждения или запускается…" : "Вывод появится здесь.")}</Txt></ScrollView>
      {currentJob?.truncated ? <Txt kind="small">Вывод достиг лимита 512 КиБ и обрезан.</Txt> : null}
    </Card>

    {history.length ? <Card><Txt kind="label">история на этом устройстве</Txt><Row gap={6} style={{ flexWrap: "wrap" }}>{history.map((item) => <Btn key={item} small kind="ghost" title={item} onPress={() => setCommand(item)} />)}</Row></Card> : null}
  </View>;
}
