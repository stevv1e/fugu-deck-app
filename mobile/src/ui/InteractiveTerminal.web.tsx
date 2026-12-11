import { FitAddon } from "@xterm/addon-fit";
import { Terminal } from "@xterm/xterm";
import "@xterm/xterm/css/xterm.css";
import { useEffect, useRef, useState } from "react";
import { View } from "react-native";

import type { ApprovalRequest, DeckApi } from "@/core/api";
import { argsHash } from "@/core/crypto";
import { terminalCommandRisk, terminalCommandTimeout, type TerminalRisk } from "@/core/terminal";
import type { RunEvent } from "@/core/types";
import {
  cancelInteractiveTerminal,
  clearInteractiveTerminal,
  onInteractiveTerminal,
  readTerminalClipboard,
  resizeInteractiveTerminal,
  startInteractiveTerminal,
  submitInteractiveTerminal,
  writeInteractiveTerminal,
  writeTerminalClipboard,
} from "@/platform/terminal";
import { useDeviceTerminal } from "@/state/deviceTerminal";
import { Btn, Card, Chip, Loading, Notice, Row, Txt } from "@/ui/kit";
import { cleanTerminalPaste, bindTerminalClipboard } from "@/ui/terminalClipboard";
import { bindTerminalFocus } from "@/ui/terminalFocus";
import { writeTerminalOutput } from "@/ui/terminalOutput";
import { MONO, useTheme } from "@/ui/theme";

export function InteractiveTerminal({ api, cid, shell, onShellChange, onCwdChange, compact = false }: {
  api: DeckApi;
  cid: string;
  shell: "powershell" | "cmd";
  onShellChange(shell: "powershell" | "cmd"): void;
  onCwdChange(cwd: string): void;
  compact?: boolean;
}) {
  const { p } = useTheme();
  const terminal = useDeviceTerminal();
  const host = useRef<HTMLDivElement>(null);
  const online = useRef(terminal.online);
  const manualSignature = useRef(terminal.policy.manualSignature);
  const [ready, setReady] = useState(false);
  const [pending, setPending] = useState<ApprovalRequest | null>(null);
  const [error, setError] = useState("");
  const [risk, setRisk] = useState<TerminalRisk>("read");
  const caps = terminal.capabilities;
  const refresh = terminal.refresh;

  useEffect(() => { online.current = terminal.online; }, [terminal.online]);
  useEffect(() => { manualSignature.current = terminal.policy.manualSignature; }, [terminal.policy.manualSignature]);

  useEffect(() => {
    if (!host.current || !caps?.device_id) return;
    let disposed = false;
    let active = false;
    let shellReady = false;
    let runId = "";
    let buffer = "";
    let cursor = 0;
    let historyIndex = -1;
    let stream: { close(): void } | null = null;
    const history: string[] = [];
    const cwd = { current: caps.root };
    const term = new Terminal({
      cursorBlink: true,
      cursorStyle: "block",
      fontFamily: "Consolas, 'Cascadia Mono', 'JetBrains Mono', monospace",
      fontSize: compact ? 12 : 13,
      lineHeight: 1.25,
      scrollback: 10000,
      convertEol: false,
      theme: { background: p.bg, foreground: p.text, cursor: p.accent, cursorAccent: p.bg, selectionBackground: `${p.accent}55` },
    });
    const fit = new FitAddon();
    term.loadAddon(fit);
    term.open(host.current);
    fit.fit();
    const releaseTerminalFocus = bindTerminalFocus(host.current, term);

    const resize = () => {
      fit.fit();
      void resizeInteractiveTerminal(term.cols, term.rows).catch(() => {});
    };
    const observer = new ResizeObserver(resize);
    observer.observe(host.current);
    const unsubscribe = onInteractiveTerminal((event) => {
      if (disposed) return;
      if (event.type === "data" && event.data) writeTerminalOutput(term, event.data);
      if (event.type === "clear") {
        term.reset();
        buffer = "";
        cursor = 0;
        setRisk("read");
      }
      if (event.cwd) {
        cwd.current = event.cwd;
        onCwdChange(event.cwd);
      }
      if (event.type === "prompt") {
        shellReady = true;
        setReady(true);
      }
      if (event.type === "exit") {
        shellReady = false;
        setReady(false);
        active = false;
      }
    });

    const cancel = async () => {
      buffer = ""; cursor = 0; historyIndex = -1;
      setRisk("read");
      await writeInteractiveTerminal("\x03").catch(() => {});
      if (runId) await api.cancel(runId).catch(() => {});
      await cancelInteractiveTerminal().catch(() => {});
    };

    const updateRisk = () => {
      try { setRisk(buffer.trim() ? terminalCommandRisk(buffer) : "read"); }
      catch { setRisk("write"); }
    };

    const execute = async () => {
      const command = buffer.trim();
      if (!command || active || !online.current) return;
      active = true;
      setError("");
      if (!history.includes(command)) history.unshift(command);
      historyIndex = -1;
      try {
        await submitInteractiveTerminal(command);
        const result = await api.localTerminalExec({
          cid, device_id: caps.device_id, command, cwd: cwd.current, shell,
          timeout_seconds: terminalCommandTimeout(command), why: "Интерактивная команда пользователя",
          require_signature: manualSignature.current,
        });
        runId = result.run_id;
        let failed = false;
        stream = api.followRun(runId, (event: RunEvent) => {
          if (event.type === "approval_request") setPending(event);
          if (event.type === "approval_resolved") setPending(null);
          if (event.type === "terminal_result") {
            const result = event.result as { error?: string };
            if (result.error) {
              failed = true;
              setError(result.error);
            }
          }
          if (event.type === "error") {
            failed = true;
            setError(event.message);
          }
        }, { onEnd: (cause) => {
          active = false;
          runId = "";
          buffer = ""; cursor = 0;
          setRisk("read");
          setPending(null);
          stream = null;
          if (cause) {
            failed = true;
            setError(cause instanceof Error ? cause.message : String(cause));
          }
          if (failed) void cancelInteractiveTerminal().catch(() => {});
          void refresh().catch(() => {});
        } });
      } catch (cause) {
        active = false;
        runId = "";
        setPending(null);
        setError(cause instanceof Error ? cause.message : String(cause));
        await cancelInteractiveTerminal().catch(() => {});
      }
    };

    const replaceInput = (value: string) => {
      void writeInteractiveTerminal("\x03").then(async () => {
        buffer = value;
        cursor = value.length;
        updateRisk();
        if (value) await writeInteractiveTerminal(value);
      }).catch((cause) => setError(cause instanceof Error ? cause.message : String(cause)));
    };

    const insertText = (data: string) => {
      const clean = cleanTerminalPaste(data);
      if (!clean) return;
      if (active) {
        void writeInteractiveTerminal(clean).catch((cause) => setError(cause instanceof Error ? cause.message : String(cause)));
        return;
      }
      buffer = buffer.slice(0, cursor) + clean + buffer.slice(cursor);
      cursor += clean.length;
      updateRisk();
      void writeInteractiveTerminal(clean).catch((cause) => setError(cause instanceof Error ? cause.message : String(cause)));
    };

    const onData = term.onData((data) => {
      if (!shellReady) return;
      if (data === "\x03") {
        void cancel();
        return;
      }
      if (active) {
        if (data.startsWith("\x1b[200~") || (data.length > 1 && /[\r\n]/.test(data))) insertText(data);
        else if (data) void writeInteractiveTerminal(data).catch((cause) => setError(cause instanceof Error ? cause.message : String(cause)));
        return;
      }
      if (data === "\r" || data === "\n") {
        void execute();
        return;
      }
      if (data === "\x1b[A" || data === "\x1b[B") {
        if (!history.length) return;
        historyIndex = data === "\x1b[A" ? Math.min(historyIndex + 1, history.length - 1) : Math.max(historyIndex - 1, -1);
        replaceInput(historyIndex >= 0 ? history[historyIndex] : "");
        return;
      }
      if (data === "\x1b[D") {
        if (cursor > 0) cursor -= 1;
        void writeInteractiveTerminal(data).catch(() => {});
        return;
      }
      if (data === "\x1b[C") {
        if (cursor < buffer.length) cursor += 1;
        void writeInteractiveTerminal(data).catch(() => {});
        return;
      }
      if (data === "\x1b[H" || data === "\x1b[F") {
        cursor = data === "\x1b[H" ? 0 : buffer.length;
        void writeInteractiveTerminal(data).catch(() => {});
        return;
      }
      if (data === "\x7f") {
        if (cursor > 0) {
          buffer = buffer.slice(0, cursor - 1) + buffer.slice(cursor);
          cursor -= 1;
          updateRisk();
          void writeInteractiveTerminal(data).catch(() => {});
        }
        return;
      }
      if (data === "\x1b[3~") {
        if (cursor < buffer.length) {
          buffer = buffer.slice(0, cursor) + buffer.slice(cursor + 1);
          updateRisk();
          void writeInteractiveTerminal(data).catch(() => {});
        }
        return;
      }
      if (data.startsWith("\x1b[200~")) {
        insertText(data);
        return;
      }
      if (data.startsWith("\x1b")) return;
      insertText(data);
    });
    const releaseClipboard = bindTerminalClipboard(term, readTerminalClipboard, writeTerminalClipboard, insertText,
      (cause) => setError(cause instanceof Error ? cause.message : String(cause)));

    void startInteractiveTerminal(shell, caps.device_id).then((session) => {
      if (disposed) return;
      if (session.snapshot) term.write(session.snapshot);
      cwd.current = session.cwd;
      onCwdChange(session.cwd);
      shellReady = session.ready;
      setReady(session.ready);
      resize();
    }).catch((cause) => { if (!disposed) setError(cause instanceof Error ? cause.message : String(cause)); });

    return () => {
      disposed = true;
      onData.dispose();
      unsubscribe();
      observer.disconnect();
      stream?.close();
      releaseClipboard();
      releaseTerminalFocus();
      term.dispose();
    };
  }, [api, caps?.device_id, caps?.root, cid, compact, onCwdChange, p.accent, p.bg, p.text, refresh, shell]);

  const decide = async (approve: boolean) => {
    if (!pending) return;
    try {
      await api.approve(pending, approve);
      setPending(null);
      if (!approve) await cancelInteractiveTerminal();
    } catch (cause) { setError(cause instanceof Error ? cause.message : String(cause)); }
  };
  const hashOk = !pending?.args_sha256 || pending.args_sha256 === argsHash(pending.args);

  if (!caps) return <Loading text="Подключаем локальный терминал…" />;

  return <View style={{ flex: 1, minHeight: compact ? 220 : 400, gap: 8 }}>
    <View style={{ flex: 1, minHeight: compact ? 180 : 300, borderWidth: 1, borderColor: p.line, borderRadius: 8, overflow: "hidden", backgroundColor: p.bg, padding: 5 }}>
      <div ref={host} style={{ width: "100%", height: "100%", minHeight: compact ? 180 : 300 }} />
    </View>
    {!ready && !error ? <Txt kind="small">Запускаем {shell} через ConPTY…</Txt> : null}
    {error ? <Notice text={error} /> : null}
    {pending ? <Card accent={pending.risk === "dangerous" ? p.accent2 : p.warn} style={{ padding: 12, gap: 7 }}>
      <Txt kind="h2">Подтверждение команды</Txt>
      <Txt selectable style={{ fontFamily: MONO }}>{String(pending.args.command || "")}</Txt>
      <Txt selectable kind="small">cwd: {String(pending.args.cwd || "")}</Txt>
      <Txt kind="small">Подпись связывает команду, устройство, cwd, shell и таймаут. Хэш: {hashOk ? "совпадает" : "НЕ совпадает"}.</Txt>
      <Row><Btn small kind="ghost" title="Отклонить" onPress={() => void decide(false)} style={{ flex: 1 }} /><Btn small kind={pending.risk === "dangerous" ? "danger" : "ok"} title="Разрешить ⌁" onPress={() => void decide(true)} disabled={!hashOk} style={{ flex: 1 }} /></Row>
    </Card> : null}
    <Row style={{ justifyContent: "space-between", flexWrap: "wrap" }}>
      <Row gap={5}>{caps.shells.map((item) => <Btn key={item} small kind={item === shell ? "primary" : "ghost"} title={item} onPress={() => { if (item !== "sh") onShellChange(item); }} />)}</Row>
      <Row gap={5}>
        <Btn small kind="ghost" title="Очистить" onPress={() => void clearInteractiveTerminal().catch((cause) => setError(cause instanceof Error ? cause.message : String(cause)))} />
        <Chip text={risk === "read" ? terminal.online ? "готов" : "offline" : terminal.policy.manualSignature ? `${risk === "dangerous" ? "опасно" : "изменение"} · подпись` : "ручной запуск"} color={risk === "read" ? p.ok : risk === "write" ? p.warn : p.accent2} />
      </Row>
    </Row>
  </View>;
}
