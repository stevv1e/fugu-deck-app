import { FitAddon } from "@xterm/addon-fit";
import { Terminal } from "@xterm/xterm";
import "@xterm/xterm/css/xterm.css";
import { useCallback, useEffect, useRef, useState } from "react";
import { View } from "react-native";

import type { ApprovalRequest, DeckApi } from "@/core/api";
import { argsHash } from "@/core/crypto";
import type { RunEvent } from "@/core/types";
import { prefs } from "@/platform/storage";
import { useDeviceTerminal } from "@/state/deviceTerminal";
import { useLoad } from "@/state/hooks";
import { Btn, Card, Chip, Empty, errText, Field, Loading, Notice, Row, Txt } from "@/ui/kit";
import { writeTerminalOutput } from "@/ui/terminalOutput";
import { MONO, useTheme } from "@/ui/theme";

export function WorkspaceTerminal({ api, cid, compact = false }: { api: DeckApi; cid: string; compact?: boolean }) {
  const { p } = useTheme();
  const deviceTerminal = useDeviceTerminal();
  const servers = useLoad(useCallback(() => api.terminalServers(cid), [api, cid]));
  const [server, setServer] = useState("");
  const [why, setWhy] = useState("");
  const [preview, setPreview] = useState("");
  const [optionsOpen, setOptionsOpen] = useState(false);
  const [runId, setRunId] = useState("");
  const [pending, setPending] = useState<ApprovalRequest | null>(null);
  const [typed, setTyped] = useState("");
  const [error, setError] = useState("");
  const host = useRef<HTMLDivElement>(null);
  const termRef = useRef<Terminal | null>(null);
  const stream = useRef<{ close(): void } | null>(null);
  const input = useRef({ value: "", cursor: 0, historyIndex: -1 });
  const history = useRef<string[]>([]);
  const session = useRef({ id: "", server: "" });
  const cwd = useRef("");
  const active = useRef(false);
  const currentRun = useRef("");
  const effectiveServer = server || servers.data?.servers[0]?.id || "";
  const prompt = useCallback(() => `${effectiveServer || "ssh"}:${cwd.current || "~"}$ `, [effectiveServer]);
  const promptRef = useRef(prompt);
  const executeRef = useRef<() => void>(() => {});

  useEffect(() => { promptRef.current = prompt; }, [prompt]);
  useEffect(() => { active.current = !!runId; currentRun.current = runId; }, [runId]);
  useEffect(() => {
    void prefs.get<string[]>(`fd:terminal-history:${cid}`, []).then((items) => { history.current = items; });
    return () => stream.current?.close();
  }, [cid]);

  const execute = useCallback(() => {
    const command = input.current.value.trim();
    if (!effectiveServer || !command || active.current) return;
    if (session.current.server !== effectiveServer || !session.current.id) {
      session.current = { id: `ssh-${cid}-${Date.now()}-${Math.random().toString(36).slice(2, 10)}`, server: effectiveServer };
      cwd.current = "";
    }
    active.current = true;
    setError(""); setPending(null);
    const next = [command, ...history.current.filter((item) => item !== command)].slice(0, 30);
    history.current = next;
    void prefs.set(`fd:terminal-history:${cid}`, next);
    input.current = { value: "", cursor: 0, historyIndex: -1 };
    void api.terminalExec({
      cid, server: effectiveServer, command, why: why.trim(), preview: preview.trim() || undefined, session_id: session.current.id,
      require_signature: deviceTerminal.policy.manualSignature,
    }).then((result) => {
      setRunId(result.run_id);
      stream.current = api.followRun(result.run_id, (event: RunEvent) => {
        if (event.type === "approval_request") setPending(event);
        if (event.type === "approval_resolved") setPending(null);
        if (event.type === "terminal_result") {
          const result = event.result as { stdout?: string; stderr?: string; error?: string; cwd?: string };
          if (result.stdout && termRef.current) writeTerminalOutput(termRef.current, result.stdout);
          if (result.stderr && termRef.current) writeTerminalOutput(termRef.current, result.stderr);
          if (result.cwd) cwd.current = result.cwd;
          if (result.error) setError(result.error);
        }
        if (event.type === "error") setError(event.message);
      }, { onEnd: (cause) => {
        active.current = false;
        setRunId("");
        setPending(null);
        stream.current = null;
        if (cause) setError(errText(cause));
        termRef.current?.write(`\r\n${promptRef.current()}`);
      } });
    }).catch(async (cause) => {
      active.current = false;
      setError(errText(cause));
      termRef.current?.write(`\r\n${promptRef.current()}`);
    });
  }, [api, cid, deviceTerminal.policy.manualSignature, effectiveServer, preview, why]);

  useEffect(() => { executeRef.current = execute; }, [execute]);

  useEffect(() => {
    if (!host.current) return;
    const term = new Terminal({
      cursorBlink: true,
      fontFamily: "Consolas, 'Cascadia Mono', 'JetBrains Mono', monospace",
      fontSize: compact ? 12 : 13,
      lineHeight: 1.25,
      scrollback: 10000,
      theme: { background: p.bg, foreground: p.text, cursor: p.accent, cursorAccent: p.bg, selectionBackground: `${p.accent}55` },
    });
    const fit = new FitAddon();
    term.loadAddon(fit);
    term.open(host.current);
    termRef.current = term;
    fit.fit();
    const observer = new ResizeObserver(() => fit.fit());
    observer.observe(host.current);
    const onData = term.onData((data) => {
      if (data === "\x03") {
        if (currentRun.current) void api.cancel(currentRun.current).catch((cause) => setError(errText(cause)));
        term.write("^C");
        return;
      }
      if (active.current) return;
      if (data === "\r" || data === "\n") {
        term.write("\r\n");
        executeRef.current();
        return;
      }
      if (data === "\x1b[A" || data === "\x1b[B") {
        if (!history.current.length) return;
        const nextIndex = data === "\x1b[A" ? Math.min(input.current.historyIndex + 1, history.current.length - 1) : Math.max(input.current.historyIndex - 1, -1);
        const value = nextIndex >= 0 ? history.current[nextIndex] : "";
        input.current = { value, cursor: value.length, historyIndex: nextIndex };
        term.write(`\r\x1b[K${promptRef.current()}${value}`);
        return;
      }
      if (data === "\x1b[D") {
        if (input.current.cursor > 0) input.current.cursor -= 1;
        term.write(data);
        return;
      }
      if (data === "\x1b[C") {
        if (input.current.cursor < input.current.value.length) input.current.cursor += 1;
        term.write(data);
        return;
      }
      if (data === "\x7f") {
        if (input.current.cursor > 0) {
          input.current.value = input.current.value.slice(0, input.current.cursor - 1) + input.current.value.slice(input.current.cursor);
          input.current.cursor -= 1;
          term.write("\b \b");
        }
        return;
      }
      if (data.startsWith("\x1b")) return;
      const clean = data.replace(/[\r\n\0]/g, "");
      if (!clean) return;
      input.current.value = input.current.value.slice(0, input.current.cursor) + clean + input.current.value.slice(input.current.cursor);
      input.current.cursor += clean.length;
      term.write(clean);
    });
    return () => {
      onData.dispose();
      observer.disconnect();
      stream.current?.close();
      term.dispose();
      termRef.current = null;
    };
  }, [api, compact, p.accent, p.bg, p.text]);

  useEffect(() => {
    session.current = { id: "", server: "" };
    cwd.current = "";
    input.current = { value: "", cursor: 0, historyIndex: -1 };
    if (termRef.current) {
      termRef.current.reset();
      termRef.current.write(`SSH Gateway · ${effectiveServer || "нет доступных серверов"}\r\n${promptRef.current()}`);
    }
  }, [effectiveServer]);

  const decide = async (approve: boolean) => {
    if (!pending) return;
    try { await api.approve(pending, approve, "", typed.trim()); setPending(null); setTyped(""); }
    catch (cause) { setError(errText(cause)); }
  };
  const danger = pending?.sign?.type === "ssh_danger";
  const hashOk = !pending?.args_sha256 || pending.args_sha256 === argsHash(pending.args);

  return <View style={{ flex: 1, minHeight: compact ? 220 : 560, gap: 10 }}>
    {servers.error ? <Notice text={servers.error} /> : null}
    {!servers.data ? <Loading text="Загружаем серверы…" /> : null}
    {servers.data && !servers.data.servers.length ? <Empty title="Нет доступных серверов" text="Выдайте агенту доступ в настройках серверов пространства." /> : null}
    {servers.data?.servers.length ? <>
      <Row gap={6} style={{ flexWrap: "wrap" }}>{servers.data.servers.map((item) => <Btn key={item.id} small kind={item.id === effectiveServer ? "primary" : "ghost"} title={item.name || item.id} onPress={() => { if (!runId) setServer(item.id); }} />)}</Row>
      <View style={{ flex: 1, minHeight: compact ? 180 : 300, borderWidth: 1, borderColor: p.line, borderRadius: 8, overflow: "hidden", backgroundColor: p.bg, padding: 5 }}>
        <div ref={host} style={{ width: "100%", height: "100%", minHeight: compact ? 180 : 300 }} />
      </View>
      <Row style={{ justifyContent: "space-between" }}>
        <Btn small kind="ghost" title={optionsOpen ? "Скрыть параметры" : "Параметры команды"} onPress={() => setOptionsOpen((value) => !value)} />
        <Chip text={runId ? "выполняется" : "готов"} color={runId ? p.warn : p.ok} />
      </Row>
      {optionsOpen ? <Card>
        <Field label="Зачем (видно при подтверждении)" value={why} onChangeText={setWhy} placeholder="Проверить состояние сервиса" />
        <Field label="Безопасный пробный прогон (необязательно)" value={preview} onChangeText={setPreview} placeholder="Например, terraform plan" />
      </Card> : null}
      {pending ? <Card accent={p.warn}>
        <Row style={{ justifyContent: "space-between" }}><Txt kind="h2">Подтверждение команды</Txt><Chip text={danger ? "опасно" : "изменение"} color={danger ? p.accent2 : p.warn} /></Row>
        <Txt selectable style={{ fontFamily: MONO }}>{pending.sign?.command || String(pending.args.command || "")}</Txt>
        <Txt kind="small">Сервер: {pending.sign?.server} · аргументы: {hashOk ? "хэш совпадает" : "НЕ совпадают"}</Txt>
        {danger ? <Field label={`Введите имя сервера: ${pending.sign?.server}`} value={typed} onChangeText={setTyped} /> : null}
        <Row><Btn small kind="ghost" title="Отклонить" onPress={() => void decide(false)} style={{ flex: 1 }} /><Btn small kind={danger ? "danger" : "ok"} title="Разрешить ⌁" onPress={() => void decide(true)} disabled={!hashOk || (!!danger && typed.trim() !== pending.sign?.server)} style={{ flex: 1 }} /></Row>
      </Card> : null}
      {error ? <Notice text={error} /> : null}
    </> : null}
  </View>;
}
