import assert from "node:assert/strict";
import test from "node:test";

import { argsHash } from "../src/core/crypto";
import { terminalCommandRisk, terminalCommandTimeout, terminalJobAllowed, unrestrictedTerminalPolicy, type DeviceTerminalJob } from "../src/core/terminal";
import { writeTerminalOutput } from "../src/ui/terminalOutput";
import { bindTerminalClipboard, cleanTerminalPaste } from "../src/ui/terminalClipboard";
import { bindTerminalFocus } from "../src/ui/terminalFocus";

const rawArgs = { device_id: "d-windows", command: "New-Item x", cwd: "C:\\Work", shell: "powershell", wait: true };

function job(extra: Partial<DeviceTerminalJob> = {}): DeviceTerminalJob {
  return {
    id: "job-1", device_id: "d-windows", command: "Get-Location", cwd: "C:\\Work", shell: "powershell",
    risk: "read", timeout_seconds: 120, status: "queued", origin: "agent", args: { device_id: "d-windows", command: "Get-Location" }, ...extra,
  };
}

test("terminal risk matches conservative cross-shell policy", () => {
  assert.equal(terminalCommandRisk("Get-Content README.md"), "read");
  assert.equal(terminalCommandRisk("git status"), "read");
  assert.equal(terminalCommandRisk("Get-Content a; Set-Content b x"), "write");
  assert.equal(terminalCommandRisk("Get-Content a > copy"), "write");
  assert.equal(terminalCommandRisk("Get-Content a; Remove-Item b"), "dangerous");
  assert.equal(terminalCommandRisk("git reset --hard HEAD"), "dangerous");
  assert.throws(() => terminalCommandRisk("x\0y"), /NUL/);
});

test("read command needs no proof but is bound to the target device", () => {
  assert.equal(terminalJobAllowed(job(), "d-windows").risk, "read");
  assert.throws(() => terminalJobAllowed(job(), "d-other"), /другому устройству/);
});

test("standalone signed approval binds exact original arguments", () => {
  const args = { ...rawArgs };
  const proof = JSON.stringify({ action: { type: "approve_tool", tool: "terminal_exec", args_sha256: argsHash(args), approve: true }, sig: "signature" });
  const value = job({ command: rawArgs.command, risk: "write", args, approval: proof });
  assert.equal(terminalJobAllowed(value, "d-windows").approval, proof);
  assert.throws(() => terminalJobAllowed({ ...value, cwd: "C:\\Other" }, "d-windows"), /Подпись|подпись/);
});

test("cluster JWS payload must match arguments and tool", () => {
  const action = { type: "tool_approve", tool: "terminal_exec", args_sha256: argsHash(rawArgs) };
  const payload = Buffer.from(JSON.stringify(action)).toString("base64url");
  const proof = `header.${payload}.signature`;
  assert.equal(terminalJobAllowed(job({ command: rawArgs.command, risk: "write", args: rawArgs, approval: proof }), "d-windows").risk, "write");
  assert.throws(() => terminalJobAllowed(job({ command: rawArgs.command, risk: "write", args: rawArgs, approval: "not-a-proof" }), "d-windows"), /Подпись/);
});

test("danger classification is recomputed locally instead of trusting server label", () => {
  const value = job({ command: "Remove-Item x", risk: "read", args: { command: "Get-Location" }, approval: "" });
  assert.throws(() => terminalJobAllowed(value, "d-windows"), /Подпись/);
});

test("unsigned manual mode is local opt-in and never covers agent commands", () => {
  const manual = job({ command: "New-Item x", risk: "write", origin: "manual", approval: "" });
  assert.throws(() => terminalJobAllowed(manual, "d-windows"), /Подпись/);
  assert.equal(terminalJobAllowed(manual, "d-windows", true).risk, "write");
  const agent = { ...manual, origin: "agent" as const };
  assert.throws(() => terminalJobAllowed(agent, "d-windows", true), /Подпись/);
});

test("unsigned agent mode is separate, explicit and never covers manual origin spoofing", () => {
  const agent = job({ command: "New-Item x", risk: "write", origin: "agent", approval: "" });
  assert.throws(() => terminalJobAllowed(agent, "d-windows"), /Подпись/);
  assert.throws(() => terminalJobAllowed(agent, "d-windows", true), /Подпись/);
  assert.equal(terminalJobAllowed(agent, "d-windows", false, true).risk, "write");
  assert.throws(() => terminalJobAllowed({ ...agent, origin: "manual" }, "d-windows", false, true), /Подпись/);
});

test("unrestricted policy overrides all stored restrictions but preserves the chosen initial root", () => {
  assert.deepEqual(unrestrictedTerminalPolicy({
    mode: "read", root: "C:\\Work", allowlist: ["git status"], manualSignature: true, agentSignature: true,
  }), { mode: "extended", root: "C:\\Work", allowlist: [], manualSignature: false, agentSignature: false });
});

test("device poll serializes unrestricted agent_signature=false instead of relying on the safe server default", async () => {
  const { DeckApi } = require("../src/core/api");
  let body: any;
  const api = new DeckApi({ request: async (_method: string, _path: string, value: unknown) => {
    body = value;
    return { job: null, stop_jobs: [], server_time: 1 };
  } });
  await api.deviceTerminalPoll({
    device_id: "d-windows", platform: "windows", shells: ["powershell"], mode: "extended",
    root: "C:\\Work", agent_signature: false,
  }, 0);
  assert.equal(body.mode, "extended");
  assert.equal(body.agent_signature, false);
});

test("interactive SSH gets a longer session timeout without changing ordinary commands", () => {
  assert.equal(terminalCommandTimeout("ssh user@example.test"), 3600);
  assert.equal(terminalCommandTimeout("  SSH.EXE -V  "), 3600);
  assert.equal(terminalCommandTimeout("Get-Location"), 120);
  assert.equal(terminalCommandTimeout("Write-Output ssh"), 120);
});

test("terminal output repaints after parsing and follows only an already bottom-locked viewport", () => {
  const calls: unknown[][] = [];
  let parsed: () => void = () => { throw new Error("terminal output was not parsed"); };
  const term = {
    buffer: { active: { viewportY: 12, baseY: 12 } }, rows: 32,
    write(data: string, callback: () => void) { calls.push(["write", data]); parsed = callback; },
    scrollToBottom() { calls.push(["bottom"]); },
    refresh(start: number, end: number) { calls.push(["refresh", start, end]); },
  };
  writeTerminalOutput(term as never, "agent output\r\n");
  assert.deepEqual(calls, [["write", "agent output\r\n"]]);
  parsed();
  assert.deepEqual(calls.slice(1), [["bottom"], ["refresh", 0, 31]]);

  calls.length = 0;
  term.buffer.active.viewportY = 3;
  writeTerminalOutput(term as never, "later output\r\n");
  parsed();
  assert.deepEqual(calls, [["write", "later output\r\n"], ["refresh", 0, 31]]);
});

test("terminal takes focus only from a direct click and releases it for chat input", () => {
  let focused = 0;
  let blurred = 0;
  let onFocus = () => {};
  let onRelease: (event: { target: unknown }) => void = () => {};
  const doc = {
    addEventListener(_type: string, callback: (event: { target: unknown }) => void) { onRelease = callback; },
    removeEventListener() { onRelease = () => {}; },
  };
  const host = {
    ownerDocument: doc,
    contains(target: unknown) { return target === "inside"; },
    addEventListener(_type: string, callback: () => void) { onFocus = callback; },
    removeEventListener() { onFocus = () => {}; },
  };
  const term = { focus() { focused++; }, textarea: { blur() { blurred++; } } };
  const release = bindTerminalFocus(host as never, term as never);
  assert.equal(focused, 0, "binding must not steal focus from the composer");
  onFocus();
  assert.equal(focused, 1);
  onRelease({ target: "inside" });
  assert.equal(blurred, 0);
  onRelease({ target: "chat-input" });
  assert.equal(blurred, 1);
  release();
  assert.equal(blurred, 2);
});

test("terminal clipboard pastes sanitized system text and copies the xterm selection", async () => {
  let handler: (event: KeyboardEvent) => boolean = () => true;
  const inserted: string[] = [];
  const copied: string[] = [];
  const term = {
    hasSelection: () => true,
    getSelection: () => "selected text",
    attachCustomKeyEventHandler(fn: (event: KeyboardEvent) => boolean) { handler = fn; },
  };
  const release = bindTerminalClipboard(term as never,
    async () => "\x1b[200~git status\r\npwd\x1b[201~",
    async (value) => { copied.push(value); },
    (value) => inserted.push(value),
    (cause) => { throw cause; });
  let prevented = 0;
  const event = { type: "keydown", key: "v", ctrlKey: true, shiftKey: true, altKey: false, preventDefault() { prevented += 1; } };
  assert.equal(handler(event as KeyboardEvent), false);
  await new Promise((resolve) => setImmediate(resolve));
  assert.deepEqual(inserted, ["git status pwd"]);
  assert.equal(prevented, 1);
  assert.equal(handler({ ...event, key: "c" } as KeyboardEvent), false);
  await new Promise((resolve) => setImmediate(resolve));
  assert.deepEqual(copied, ["selected text"]);
  assert.equal(cleanTerminalPaste("first\r\nsecond\0"), "first second");
  release();
  assert.equal(handler(event as KeyboardEvent), true);
});
