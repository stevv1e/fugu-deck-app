import { useEffect, useRef, useState } from "react";
import { ScrollView, TextInput, View } from "react-native";

import type { ApprovalRequest, DeckApi } from "@/core/api";
import { argsHash } from "@/core/crypto";
import { terminalActive, terminalCommandRisk, type DeviceTerminalJob, type TerminalMode } from "@/core/terminal";
import type { RunEvent } from "@/core/types";
import { prefs } from "@/platform/storage";
import { interactiveTerminalSupported } from "@/platform/terminal";
import { useDeviceTerminal } from "@/state/deviceTerminal";
import { InteractiveTerminal } from "@/ui/InteractiveTerminal";
import { Btn, Card, Chip, Empty, errText, Field, IconBtn, Notice, Row, Txt } from "@/ui/kit";
import { MONO, useTheme } from "@/ui/theme";

const MODES: { id: TerminalMode; title: string }[] = [
  { id: "read", title: "Чтение" },
  { id: "workspace", title: "Рабочая папка" },
  { id: "allowlist", title: "Allowlist" },
  { id: "extended", title: "Расширенный" },
];

function terminalPrompt(shell: string, cwd: string, fallback = ""): string {
  const location = cwd || fallback;
  if (shell === "powershell") return `PS ${location}>`;
  if (shell === "cmd") return `${location}>`;
  return `${location || "~"}$`;
}

export function DeviceTerminal({ api, cid, compact = false, onExpand }: {
  api: DeckApi;
  cid: string;
  compact?: boolean;
  onExpand?(): void;
}) {
  const { p } = useTheme();
  const terminal = useDeviceTerminal();
  const [command, setCommand] = useState("");
  const [why, setWhy] = useState("");
  const [cwd, setCwd] = useState("");
  const [shell, setShell] = useState("");
  const [timeout, setTimeoutValue] = useState("120");
  const [allowlist, setAllowlist] = useState<string | null>(null);
  const [history, setHistory] = useState<string[]>([]);
  const [historyIndex, setHistoryIndex] = useState(-1);
  const [runId, setRunId] = useState("");
  const [activeCommand, setActiveCommand] = useState("");
  const [pending, setPending] = useState<ApprovalRequest | null>(null);
  const [selected, setSelected] = useState("");
  const [finalOutput, setFinalOutput] = useState("");
  const [error, setError] = useState("");
  const [settingsOpen, setSettingsOpen] = useState(false);
  const stream = useRef<{ close(): void } | null>(null);
  const outputScroll = useRef<ScrollView>(null);
  const caps = terminal.capabilities;
  const interactive = interactiveTerminalSupported() && caps?.platform === "windows";
  const effectiveShell = caps?.shells.includes(shell as never) ? shell : caps?.shells[0] || "";
  const effectiveCwd = cwd || caps?.root || "";
  const allowlistText = allowlist ?? terminal.policy.allowlist.join("\n");
  const currentJob = terminal.jobs.find((item) => item.id === selected) || terminal.jobs.find((item) => item.run_id && item.run_id === runId) ||
    terminal.jobs.find((item) => terminalActive(item.status));
  const visibleJobs = terminal.jobs.filter((item) => !caps || item.device_id === caps.device_id).slice(0, 30).reverse();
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
      setActiveCommand("");
      setPending(null);
      stream.current = null;
      if (cause) setError(errText(cause));
      void refresh().catch(() => {});
    } });
  };

  const execute = async () => {
    if (!caps || !command.trim() || runId || !terminal.online) return;
    setError(""); setFinalOutput(""); setPending(null); setSelected(""); setSettingsOpen(false);
    try {
      const clean = command.trim();
      const next = [clean, ...history.filter((item) => item !== clean)].slice(0, 30);
      setHistory(next);
      setHistoryIndex(-1);
      await prefs.set(`fd:local-terminal-history:${cid}`, next);
      const result = await api.localTerminalExec({
        cid, device_id: caps.device_id, command: clean, cwd: effectiveCwd.trim(), shell: effectiveShell,
        timeout_seconds: Math.max(1, Math.min(Number(timeout) || 120, 3600)), why: why.trim(),
        require_signature: terminal.policy.manualSignature,
      });
      setActiveCommand(clean);
      setCommand("");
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
  const navigateHistory = (key: string) => {
    if (!history.length) return;
    if (key === "ArrowUp") {
      const next = Math.min(historyIndex + 1, history.length - 1);
      setHistoryIndex(next);
      setCommand(history[next]);
    }
    if (key === "ArrowDown") {
      const next = historyIndex - 1;
      setHistoryIndex(Math.max(next, -1));
      setCommand(next >= 0 ? history[next] : "");
    }
  };
  const hashOk = !pending?.args_sha256 || pending.args_sha256 === argsHash(pending.args);
  const running = !!runId || !!(currentJob && terminalActive(currentJob.status));
  const prompt = terminalPrompt(effectiveShell, effectiveCwd.trim(), caps?.root);

  if (!terminal.supported) return <Empty title="Локальный терминал недоступен" text="Нужна новая сборка Fugu Deck для Windows или Android. Веб-версия и Expo Go не получают доступ к shell." />;

  const permissions = <Card>
    <Txt kind="h2">Разрешения на этом устройстве</Txt>
    <Row gap={6} style={{ flexWrap: "wrap" }}>{MODES.map((item) => <Btn key={item.id} small kind={terminal.policy.mode === item.id ? "primary" : "ghost"} title={item.title} onPress={() => void saveMode(item.id)} />)}</Row>
    <Txt kind="small">Чтение — только простые безопасные команды. Рабочая папка ограничивает cwd. Allowlist дополнительно ограничивает начало команды. Расширенный режим Windows разрешает другую существующую cwd, но не повышает права.</Txt>
    {terminal.policy.mode === "allowlist" ? <Field label="Разрешённые начала команд — по одному на строку" value={allowlistText} onChangeText={setAllowlist} multiline placeholder={"git status\nGet-Content"} /> : null}
    {caps?.platform === "windows" ? <Row style={{ flexWrap: "wrap" }}><Btn small kind="ghost" title="Выбрать рабочую папку" onPress={() => terminal.chooseRoot().catch((cause) => setError(errText(cause)))} /><Txt kind="small" style={{ flex: 1 }}>{terminal.policy.root || caps.root}</Txt></Row> : <Txt kind="small">Android: виртуальный корень `/` — только приватные файлы приложения, без root.</Txt>}
    <Btn small kind={terminal.policy.manualSignature ? "primary" : "ghost"} title={terminal.policy.manualSignature ? "Подпись ручных команд включена" : "Ручные команды без подтверждения"}
      onPress={() => terminal.updatePolicy({ manualSignature: !terminal.policy.manualSignature }).catch((cause) => setError(errText(cause)))} />
    <Btn small kind={terminal.policy.agentSignature ? "primary" : "danger"} title={terminal.policy.agentSignature ? "Агент: подтверждение команд" : "Агент без подтверждения"}
      onPress={() => terminal.updatePolicy({ agentSignature: !terminal.policy.agentSignature }).catch((cause) => setError(errText(cause)))} />
    <Notice kind={terminal.policy.agentSignature ? "info" : "warn"} text={terminal.policy.agentSignature
      ? "Команды агента требуют подписи по общим правилам. Ручной ввод подтверждается только при включённой настройке выше. Ограничения режима устройства продолжают действовать."
      : "Агент сам выполняет изменяющие и опасные команды на этом устройстве без запроса. Рабочая папка, allowlist, таймауты, остановка и журнал продолжают действовать."} />
  </Card>;

  const commandOptions = <Card>
    <Txt kind="h2">Параметры команды</Txt>
    <Field label="Рабочая папка (cwd)" value={cwd} onChangeText={setCwd} placeholder={caps?.root || "/"} style={{ fontFamily: MONO }} />
    <Field label="Зачем (видно при подтверждении)" value={why} onChangeText={setWhy} placeholder="Проверить локальный проект" />
    <Field label="Таймаут, секунды (1–3600)" value={timeout} onChangeText={setTimeoutValue} keyboardType="number-pad" />
  </Card>;

  const approval = pending ? <Card accent={pending.risk === "dangerous" ? p.accent2 : p.warn} style={{ padding: compact ? 12 : 16, gap: 7 }}>
    <Txt kind="h2">Подтверждение локальной команды</Txt>
    <Txt selectable style={{ fontFamily: MONO }}>{String(pending.args.command || "")}</Txt>
    <Txt selectable kind="small">Устройство: {String(pending.args.device_id || "")}{"\n"}cwd: {String(pending.args.cwd || "")}</Txt>
    {pending.args.why ? <Txt kind="dim">Зачем: {String(pending.args.why)}</Txt> : null}
    <Txt kind="small">Подпись покрывает хэш команды, устройства, cwd, shell и таймаута. Хэш: {hashOk ? "совпадает" : "НЕ совпадает"}.</Txt>
    <Row><Btn small={compact} kind="ghost" title="Отклонить" onPress={() => void decide(false)} style={{ flex: 1 }} /><Btn small={compact} kind={pending.risk === "dangerous" ? "danger" : "ok"} title="Разрешить ⌁" onPress={() => void decide(true)} disabled={!hashOk} style={{ flex: 1 }} /></Row>
  </Card> : null;

  const journal = <Card>
    <Row style={{ justifyContent: "space-between" }}><Txt kind="label">журнал команд</Txt><Btn small kind="ghost" title="Обновить" onPress={() => refresh().catch((cause) => setError(errText(cause)))} /></Row>
    {terminal.jobs.length ? <Row gap={6} style={{ flexWrap: "wrap" }}>{terminal.jobs.slice(0, 20).map((item) => <Btn key={item.id} small kind={currentJob?.id === item.id ? "primary" : "ghost"} title={`${item.status} · ${item.command.slice(0, 36)}`} onPress={() => setSelected(item.id)} />)}</Row> : <Txt kind="small">Локальных команд ещё не было.</Txt>}
    {currentJob ? <><Row style={{ justifyContent: "space-between", flexWrap: "wrap" }}><Txt kind="small">{currentJob.origin === "manual" ? "Ручной запуск" : "Агент"} · {currentJob.cwd}</Txt><Chip text={currentJob.status} color={currentJob.status === "done" ? p.ok : currentJob.status === "running" ? p.accent : p.warn} /></Row><Txt kind="small">job: {currentJob.id}{currentJob.exit_code !== null && currentJob.exit_code !== undefined ? ` · exit ${currentJob.exit_code}` : ""}</Txt></> : null}
    {currentJob?.truncated ? <Txt kind="small">Вывод достиг лимита 512 КиБ и обрезан.</Txt> : null}
  </Card>;

  const historyCard = history.length ? <Card><Txt kind="label">история ввода · стрелки ↑ ↓</Txt><Row gap={6} style={{ flexWrap: "wrap" }}>{history.map((item) => <Btn key={item} small kind="ghost" title={item} onPress={() => setCommand(item)} />)}</Row></Card> : null;

  return <View style={compact ? { flex: 1, minHeight: 0, gap: 9 } : { flex: 1, minHeight: 560, gap: 12 }}>
    <Row gap={7}>
      <View style={{ flex: 1, minWidth: 0 }}>
        <Txt kind="label">локальный терминал</Txt>
        <Txt kind="small" numberOfLines={1}>{caps?.platform || "подключение"} · {effectiveShell || "shell"}</Txt>
      </View>
      <Chip text={terminal.online ? "online" : "offline"} color={terminal.online ? p.ok : p.warn} />
      {onExpand ? <IconBtn glyph="⛶" label="Развернуть терминал" onPress={onExpand} /> : null}
      <IconBtn glyph={settingsOpen ? "×" : "⚙"} label={settingsOpen ? "Вернуться к консоли" : "Настройки терминала"} onPress={() => setSettingsOpen((value) => !value)} />
    </Row>
    {settingsOpen ? <ScrollView style={{ flex: 1, minHeight: 0 }} contentContainerStyle={{ gap: 10, paddingBottom: 12 }} keyboardShouldPersistTaps="handled">
      <Card accent={terminal.online ? p.ok : p.warn}>
        <Txt kind="small">Канал работает только в открытом пространстве по mTLS/DPoP. Новые команды не выполняются в фоне или после отзыва устройства.</Txt>
        {caps ? <Txt selectable kind="small">ID: {caps.device_id}</Txt> : null}
      </Card>
      {permissions}
      {commandOptions}
      {journal}
      {historyCard}
    </ScrollView> : interactive && effectiveShell ? <InteractiveTerminal key={effectiveShell} api={api} cid={cid} shell={effectiveShell as "powershell" | "cmd"}
      onShellChange={setShell} onCwdChange={setCwd} compact={compact} /> : <>
      <ScrollView ref={outputScroll} style={{ flex: 1, minHeight: compact ? 100 : 300, borderWidth: 1, borderColor: p.line, borderRadius: 8, backgroundColor: p.bg }}
        contentContainerStyle={{ padding: 12, flexGrow: 1, gap: 13 }} keyboardShouldPersistTaps="handled"
        onContentSizeChange={() => outputScroll.current?.scrollToEnd({ animated: false })}>
        {!visibleJobs.length && !activeCommand ? <Txt selectable style={{ fontFamily: MONO, fontSize: 12, lineHeight: 19, color: p.dim }}>
          Fugu Deck Terminal{"\n"}Команды выполняются на этом устройстве. Enter — запустить, ↑ ↓ — история.
        </Txt> : null}
        {visibleJobs.map((job: DeviceTerminalJob) => <View key={job.id} style={{ gap: 4 }}>
          <Txt selectable style={{ fontFamily: MONO, fontSize: 12, lineHeight: 18, color: p.accent }}>
            {job.origin === "agent" ? "[агент] " : ""}{terminalPrompt(job.shell, job.cwd, caps?.root)} <Txt style={{ color: p.text }}>{job.command}</Txt>
          </Txt>
          {job.output ? <Txt selectable style={{ fontFamily: MONO, fontSize: 12, lineHeight: 18, color: p.text }}>{job.output}</Txt> : null}
          {job.error ? <Txt selectable style={{ fontFamily: MONO, fontSize: 12, lineHeight: 18, color: p.accent2 }}>{job.error}</Txt> : null}
          {terminalActive(job.status) ? <Txt style={{ fontFamily: MONO, fontSize: 10, color: p.dim }}>{job.status === "queued" ? "ожидает запуска…" : "выполняется…"}</Txt> : null}
          {!terminalActive(job.status) && job.exit_code !== null && job.exit_code !== undefined && job.exit_code !== 0 ? <Txt style={{ fontFamily: MONO, fontSize: 10, color: p.warn }}>exit {job.exit_code}</Txt> : null}
        </View>)}
        {activeCommand && !visibleJobs.some((job) => job.run_id === runId) ? <View style={{ gap: 4 }}>
          <Txt selectable style={{ fontFamily: MONO, fontSize: 12, color: p.accent }}>{prompt} <Txt style={{ color: p.text }}>{activeCommand}</Txt></Txt>
          <Txt style={{ fontFamily: MONO, fontSize: 10, color: p.dim }}>{pending ? "ожидает подтверждения…" : "запускается…"}</Txt>
        </View> : null}
        {finalOutput && !visibleJobs.some((job) => job.output === finalOutput || job.error === finalOutput) ? <Txt selectable style={{ fontFamily: MONO, fontSize: 12, lineHeight: 18 }}>{finalOutput}</Txt> : null}
      </ScrollView>
      {terminal.error || error ? <Notice text={error || terminal.error} /> : null}
      {approval}
      <Row gap={6} style={{ justifyContent: "space-between", flexWrap: "wrap" }}>
        <Row gap={5}>{caps?.shells.map((item) => <Btn key={item} small kind={item === effectiveShell ? "primary" : "ghost"} title={item} onPress={() => setShell(item)} />)}</Row>
        <Chip text={risk === "read" ? "чтение" : terminal.policy.manualSignature ? `${risk === "dangerous" ? "опасно" : "изменение"} · подпись` : "ручной запуск"} color={risk === "read" ? p.ok : risk === "write" ? p.warn : p.accent2} />
      </Row>
      <Row gap={6} style={{ borderWidth: 1, borderColor: p.line2, borderRadius: 8, backgroundColor: p.bg, paddingLeft: 10, paddingRight: 5, paddingVertical: 4 }}>
        <Txt numberOfLines={1} style={{ maxWidth: compact ? 145 : 280, fontFamily: MONO, fontSize: 11, color: p.accent }}>{prompt}</Txt>
        <TextInput accessibilityLabel="Команда локального терминала" value={command} onChangeText={(value) => { setCommand(value); setHistoryIndex(-1); }}
          placeholder={caps?.platform === "windows" ? "Get-ChildItem" : "ls -la"} placeholderTextColor={p.faint}
          autoCapitalize="none" autoCorrect={false} returnKeyType="send" blurOnSubmit={false}
          onSubmitEditing={() => void execute()} onKeyPress={(event) => navigateHistory(event.nativeEvent.key)}
          style={{ flex: 1, minWidth: 0, minHeight: 36, color: p.text, paddingHorizontal: 7, paddingVertical: 7, fontFamily: MONO, fontSize: 12 }} />
        {running ? <IconBtn glyph="■" label="Остановить команду" color={p.accent2} onPress={() => void stop()} /> :
          <IconBtn glyph="↑" label="Выполнить команду" color={!caps || !terminal.online || !command.trim() ? p.faint : p.accent} onPress={() => void execute()} />}
      </Row>
    </>}
  </View>;
}
