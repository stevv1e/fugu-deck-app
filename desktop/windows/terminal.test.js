const assert = require("node:assert/strict");
const fs = require("node:fs");
const os = require("node:os");
const path = require("node:path");
const test = require("node:test");

const { WindowsTerminal, cleanEnvironment, commandRisk, inside, registerTerminal } = require("./terminal");

function fixture(options = {}) {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), "fugu-terminal-"));
  const sender = { id: 1, once() {}, send() {} };
  const spawned = [];
  const manager = new WindowsTerminal(() => root, {
    ...options,
    spawnPty(file, args, opts) {
      const pty = { pid: 123, data: null, exit: null, killed: false, writes: [], onData(cb) { this.data = cb; }, onExit(cb) { this.exit = cb; }, write(value) { this.writes.push(value); }, resize() {}, kill() { this.killed = true; } };
      spawned.push({ file, args, opts, pty });
      return pty;
    },
  });
  manager.configure(sender, { root, mode: "workspace", allowlist: [], deviceId: "d-windows" });
  return { root, sender, manager, spawned };
}

function request(root, extra = {}) {
  return { id: "job-123456", device_id: "d-windows", command: "Get-Location", cwd: root, shell: "powershell", risk: "read", timeout_seconds: 10, ...extra };
}

function attachedNonce(spawned) {
  const match = spawned[0].pty.writes.at(-1).match(/633;D;([a-f0-9]{32});/);
  assert.ok(match, "attached command must contain a random nonce");
  return match[1];
}

test("risk is conservative and danger cannot hide behind a read command", () => {
  assert.equal(commandRisk("Get-Content README.md"), "read");
  assert.equal(commandRisk("git status"), "read");
  assert.equal(commandRisk("Get-Content a; Set-Content b x"), "write");
  assert.equal(commandRisk("Get-Content a > copy"), "write");
  assert.equal(commandRisk("Get-Content a; Remove-Item b"), "dangerous");
  assert.equal(commandRisk("git reset --hard HEAD"), "dangerous");
});

test("ConPTY uses PowerShell without profile and no inherited secrets", () => {
  const { root, sender, manager, spawned } = fixture();
  process.env.FUGU_TEST_SECRET = "must-not-leak";
  const job = manager.start(sender, request(root));
  assert.equal(job.status, "running");
  const call = spawned[0];
  assert.match(call.file, /powershell\.exe$/i);
  assert.deepEqual(call.args.slice(0, 3), ["-NoLogo", "-NoProfile", "-Command"]);
  assert.equal(call.opts.useConpty, true);
  assert.equal(call.opts.env.FUGU_TEST_SECRET, undefined);
  assert.equal(call.opts.env.OPENAI_API_KEY, undefined);
  assert.equal(call.opts.env.USERPROFILE, root);
  delete process.env.FUGU_TEST_SECRET;
});

test("cmd disables AutoRun", () => {
  const { root, sender, manager, spawned } = fixture();
  manager.start(sender, request(root, { shell: "cmd", command: "dir" }));
  assert.deepEqual(spawned[0].args, ["/D", "/S", "/C", "dir"]);
});

test("write and danger require proof; read-only mode still denies them", () => {
  const { root, sender, manager } = fixture();
  assert.throws(() => manager.start(sender, request(root, { command: "New-Item x" })), /подпись/);
  assert.throws(() => manager.start(sender, request(root, { command: "Remove-Item x" })), /подпись/);
  assert.equal(manager.start(sender, request(root, { command: "New-Item x", approval: "signed" })).status, "running");
  manager.configure(sender, { root, mode: "read", allowlist: [], deviceId: "d-windows" });
  assert.throws(() => manager.start(sender, request(root, { id: "job-other", command: "New-Item y", approval: "signed" })), /только чтение/);
});

test("cwd and device binding are enforced", () => {
  const { root, sender, manager } = fixture();
  assert.equal(inside(root, path.join(root, "sub")), true);
  assert.equal(inside(root, path.dirname(root)), false);
  assert.throws(() => manager.start(sender, request(root, { cwd: path.dirname(root) })), /за разрешённый корень/);
  assert.throws(() => manager.start(sender, request(root, { device_id: "d-other" })), /другому устройству/);
});

test("allowlist is checked locally", () => {
  const { root, sender, manager } = fixture();
  manager.configure(sender, { root, mode: "allowlist", allowlist: ["git status"], deviceId: "d-windows" });
  assert.equal(manager.start(sender, request(root, { command: "git status" })).status, "running");
  assert.throws(() => manager.start(sender, request(root, { id: "job-other", command: "Get-Location" })), /allowlist/);
});

test("output, exit and stop are observable", () => {
  const killed = [];
  const { root, sender, manager, spawned } = fixture({ killTree: (pid) => killed.push(pid) });
  manager.start(sender, request(root));
  spawned[0].pty.data("hello");
  assert.equal(manager.read(sender, "job-123456", 2).output, "llo");
  manager.stop(sender, "job-123456");
  spawned[0].pty.exit({ exitCode: 1 });
  assert.equal(manager.read(sender, "job-123456").status, "cancelled");
  assert.deepEqual(killed, [123]);
  assert.equal(spawned[0].pty.killed, true);
});

test("output cap never grows without limit", () => {
  const { root, sender, manager, spawned } = fixture();
  manager.start(sender, request(root));
  spawned[0].pty.data("x".repeat(600 * 1024));
  const job = manager.read(sender, "job-123456");
  assert.equal(job.next_offset, 512 * 1024);
  assert.equal(job.truncated, true);
});

test("clean environment has a fixed minimal PATH including OpenSSH", () => {
  const env = cleanEnvironment("C:\\Work");
  assert.ok(!Object.keys(env).some((key) => /TOKEN|SECRET|API/i.test(key)));
  assert.equal(env.TEMP, path.join("C:\\Work", ".tmp"));
  assert.ok(env.PATH.split(";").includes(path.join("C:\\Windows", "System32", "OpenSSH")));
});

test("OpenSSH receives ProgramData even when the parent environment is reduced", () => {
  const previousRoot = process.env.SystemRoot;
  const previousData = process.env.ProgramData;
  delete process.env.SystemRoot;
  delete process.env.ProgramData;
  try {
    const env = cleanEnvironment("C:\\Work");
    assert.equal(env.ProgramData, "C:\\ProgramData");
    assert.equal(env.SystemRoot, "C:\\Windows");
    assert.equal(env.FUGU_TEST_SECRET, undefined);
  } finally {
    if (previousRoot === undefined) delete process.env.SystemRoot;
    else process.env.SystemRoot = previousRoot;
    if (previousData === undefined) delete process.env.ProgramData;
    else process.env.ProgramData = previousData;
  }
});

test("only an explicitly enabled unsigned manual command bypasses proof", () => {
  const { root, sender, manager } = fixture();
  assert.throws(() => manager.start(sender, request(root, { command: "New-Item x", origin: "manual" })), /подпись/);
  assert.equal(manager.start(sender, request(root, {
    command: "New-Item x", origin: "manual", allow_unsigned_manual: true,
  })).status, "running");
});

test("unsigned agent execution needs both per-job and current device opt-in while mode limits remain", () => {
  const { root, sender, manager } = fixture();
  assert.equal(manager.capabilities(sender).agent_signature, true);
  assert.throws(() => manager.start(sender, request(root, {
    command: "New-Item x", origin: "agent", allow_unsigned_agent: true,
  })), /подпись/);
  manager.configure(sender, { root, mode: "workspace", allowlist: [], deviceId: "d-windows", agentSignature: false });
  assert.equal(manager.capabilities(sender).agent_signature, false);
  assert.equal(manager.start(sender, request(root, {
    command: "New-Item x", origin: "agent", allow_unsigned_agent: true,
  })).status, "running");
  assert.throws(() => manager.start(sender, request(root, {
    id: "job-manual-spoof", command: "New-Item y", origin: "manual", allow_unsigned_agent: true,
  })), /подпись/);
  manager.configure(sender, { root, mode: "read", allowlist: [], deviceId: "d-windows", agentSignature: false });
  assert.throws(() => manager.start(sender, request(root, {
    id: "job-read-only", command: "New-Item z", origin: "agent", allow_unsigned_agent: true,
  })), /только чтение/);
});

test("unrestricted configuration allows dangerous agent and manual commands outside the initial root", () => {
  const { root, sender, manager } = fixture();
  const outside = path.dirname(root);
  manager.configure(sender, { root, mode: "extended", allowlist: [], deviceId: "d-windows", agentSignature: false });
  assert.equal(manager.start(sender, request(root, {
    command: "Remove-Item unrestricted-agent", cwd: outside, origin: "agent", allow_unsigned_agent: true,
  })).status, "running");
  assert.equal(manager.start(sender, request(root, {
    id: "job-manual-full", command: "Remove-Item unrestricted-manual", cwd: outside,
    origin: "manual", allow_unsigned_manual: true,
  })).status, "running");
});

test("interactive session reuses one ConPTY and submits only the typed Enter", () => {
  const { root, sender, manager, spawned } = fixture();
  manager.sessionStart(sender, { shell: "powershell", device_id: "d-windows" });
  assert.equal(spawned.length, 1);
  assert.deepEqual(spawned[0].args.slice(0, 4), ["-NoLogo", "-NoProfile", "-NoExit", "-Command"]);
  assert.match(spawned[0].args[4], /PS \$\(\(Get-Location\)\.Path\)>/);
  assert.equal(spawned[0].pty.writes.length, 0);
  assert.equal(spawned[0].opts.useConpty, true);
  manager.sessionInput(sender, "Get-Location\rRemove-Item x\n");
  assert.equal(spawned[0].pty.writes.at(-1), "Get-LocationRemove-Item x");
  manager.sessionSubmit(sender, "Get-Location");
  manager.start(sender, request(root));
  assert.equal(spawned[0].pty.writes.at(-1), "\r");
  assert.equal(spawned.length, 1);
});

test("interactive prompt completes the current job and tracks cwd across split markers", () => {
  const { root, sender, manager, spawned } = fixture();
  manager.sessionStart(sender, { shell: "powershell", device_id: "d-windows" });
  manager.sessionSubmit(sender, "Get-Location");
  manager.start(sender, request(root));
  spawned[0].pty.data("hello\r\n");
  const marker = `\x1b]633;D;0;${Buffer.from(root, "utf8").toString("base64")}\x07`;
  spawned[0].pty.data(marker.slice(0, 9));
  spawned[0].pty.data(marker.slice(9));
  const job = manager.read(sender, "job-123456");
  assert.equal(job.status, "done");
  assert.equal(job.exit_code, 0);
  assert.match(job.output, /hello/);
  assert.equal(manager.jobs(sender).length, 1);
  const restored = manager.sessionStart(sender, { shell: "powershell", device_id: "d-windows" });
  assert.match(restored.snapshot, /hello/);
  assert.equal(spawned.length, 1);
});

test("interactive stop sends Ctrl+C without killing the persistent shell", () => {
  const { root, sender, manager, spawned } = fixture();
  manager.sessionStart(sender, { shell: "powershell", device_id: "d-windows" });
  manager.sessionSubmit(sender, "Get-Location");
  manager.start(sender, request(root));
  manager.stop(sender, "job-123456");
  assert.equal(manager.read(sender, "job-123456").status, "cancelled");
  assert.equal(spawned[0].pty.killed, false);
  assert.equal(spawned[0].pty.writes.at(-1), "\x03");
});

test("agent commands enter the same session without impersonating typed input", () => {
  const { root, sender, manager, spawned } = fixture();
  manager.sessionStart(sender, { shell: "powershell", device_id: "d-windows" });
  manager.start(sender, request(root));
  assert.equal(spawned[0].pty.writes.at(-1), "Get-Location\r");
  manager.sessionClose(sender);
  assert.equal(spawned[0].pty.killed, true);
});

test("cmd starts through K with a hidden static readiness marker", () => {
  const { root, sender, manager, spawned } = fixture();
  manager.sessionStart(sender, { shell: "cmd", device_id: "d-windows" });
  assert.deepEqual(spawned[0].args.slice(0, 3), ["/D", "/V", "/K"]);
  assert.equal(spawned[0].args[3], "prompt $E]633;D;0;$P$G");
  assert.equal(spawned[0].pty.writes.length, 0);
  manager.sessionSubmit(sender, "ipconfig");
  manager.start(sender, request(root, { shell: "cmd", command: "ipconfig" }));
  assert.equal(spawned[0].pty.writes.at(-1), "\r");
  spawned[0].pty.data(`\x1b]633;D;0;${root}\x07`);
  assert.equal(manager.read(sender, "job-123456").status, "done");
});

test("interactive SSH forwards host key and password input only while its job is running", () => {
  const { root, sender, manager, spawned } = fixture();
  manager.sessionStart(sender, { shell: "powershell", device_id: "d-windows" });
  manager.sessionSubmit(sender, "ssh user@example.test");
  manager.start(sender, request(root, { command: "ssh user@example.test", origin: "manual", allow_unsigned_manual: true }));
  spawned[0].pty.writes.length = 0;
  manager.sessionInput(sender, "yes\r");
  manager.sessionInput(sender, "secret-password\r");
  assert.deepEqual(spawned[0].pty.writes, ["yes\r", "secret-password\r"]);
  assert.equal(spawned.length, 1);
  assert.equal(manager.jobs(sender).length, 1);
  const marker = `\x1b]633;D;0;${Buffer.from("C:\\Users\\BSPB\\Documents\\Fugu Deck", "utf8").toString("base64")}\x07`;
  spawned[0].pty.data(marker);
  assert.equal(manager.read(sender, "job-123456").status, "done");
  manager.sessionInput(sender, "New-Item should-not-run\r");
  assert.equal(spawned[0].pty.writes.at(-1), "New-Item should-not-run");
  assert.equal(manager.jobs(sender).length, 1);
});

test("agent attaches to a manual SSH session and finishes commands without closing it", () => {
  const { root, sender, manager, spawned } = fixture();
  manager.sessionStart(sender, { shell: "powershell", device_id: "d-windows" });
  const parent = request(root, { command: "ssh root@example.test", origin: "manual", allow_unsigned_manual: true });
  manager.start(sender, parent);
  manager.start(sender, request(root, {
    id: "job-agent-attach", command: "hostname", origin: "agent", attach_job_id: parent.id,
  }));
  assert.match(spawned[0].pty.writes.at(-1), /^stty -echo\n\(\nexport GIT_PAGER=cat PAGER=cat GIT_TERMINAL_PROMPT=0/);
  assert.match(spawned[0].pty.writes.at(-1), /trap '__fugu_rc=/);
  assert.match(spawned[0].pty.writes.at(-1), /\)\nstty echo\r$/);
  const nonce = attachedNonce(spawned);
  const echo = "stty -\n-\x1b[31mecho\r\n";
  for (let offset = 0; offset < echo.length; offset += 7) spawned[0].pty.data(echo.slice(offset, offset + 7));
  const remoteCwd = Buffer.from("/root", "utf8").toString("base64");
  spawned[0].pty.data(`\x1b[32msrv-example\x1b[0m\r\n\x1b]633;D;${nonce};0;${remoteCwd}\x07`);
  assert.equal(manager.read(sender, "job-agent-attach").status, "done");
  assert.match(manager.read(sender, "job-agent-attach").output, /srv-example/);
  assert.doesNotMatch(manager.read(sender, "job-agent-attach").output, /__fugu|633;D|stty/);
  const restored = manager.sessionStart(sender, { shell: "powershell", device_id: "d-windows" });
  assert.match(restored.snapshot, /hostname[\s\S]*srv-example/);
  assert.ok(restored.snapshot.includes("\x1b[32msrv-example"));
  assert.doesNotMatch(restored.snapshot, /__fugu|633;D|stty/);
  assert.equal(manager.read(sender, parent.id).status, "running");
  manager.start(sender, request(root, {
    id: "job-agent-stop", command: "uptime", origin: "agent", attach_job_id: parent.id, approval: "signed",
  }));
  manager.stop(sender, "job-agent-stop");
  assert.equal(manager.read(sender, "job-agent-stop").status, "cancelled");
  assert.equal(manager.read(sender, parent.id).status, "running");
  manager.start(sender, request(root, {
    id: "job-agent-cancel", command: "uptime", origin: "agent", attach_job_id: parent.id, approval: "signed",
  }));
  manager.stop(sender, parent.id);
  assert.equal(manager.read(sender, parent.id).status, "cancelled");
  assert.equal(manager.read(sender, "job-agent-cancel").status, "cancelled");
});

test("remote prompt cannot close SSH parent or leak local commands into it", () => {
  const { root, sender, manager, spawned } = fixture();
  manager.sessionStart(sender, { shell: "powershell", device_id: "d-windows" });
  manager.sessionSubmit(sender, "ssh root@example.test");
  const parent = request(root, { command: "ssh root@example.test", origin: "manual", allow_unsigned_manual: true });
  manager.start(sender, parent);
  const remoteCwd = Buffer.from("/root", "utf8").toString("base64");
  spawned[0].pty.data(`\x1b]633;D;0;${remoteCwd}\x07`);
  assert.equal(manager.read(sender, parent.id).status, "running");
  assert.throws(() => manager.sessionSubmit(sender, "hostname"), /Дождитесь завершения/);
  const beforeRejected = spawned[0].pty.writes.length;
  assert.throws(() => manager.start(sender, request(root, { id: "job-no-attach", command: "hostname", origin: "agent" })), /активной ручной SSH-сессии/);
  assert.equal(spawned[0].pty.writes.length, beforeRejected);
  assert.equal(manager.jobs(sender).some((job) => job.id === "job-no-attach"), false);
  manager.start(sender, request(root, { id: "job-attached-ok", command: "hostname", origin: "agent", attach_job_id: parent.id }));
  const nonce = attachedNonce(spawned);
  spawned[0].pty.data(`\x1b]633;D;${"0".repeat(32)};0;${remoteCwd}\x07`);
  assert.equal(manager.read(sender, "job-attached-ok").status, "running");
  spawned[0].pty.data(`\x1b]633;D;${nonce};0;${remoteCwd}\x07`);
  assert.equal(manager.read(sender, "job-attached-ok").status, "done");
  assert.equal(manager.read(sender, parent.id).status, "running");
  const beforeSecondReject = spawned[0].pty.writes.length;
  assert.throws(() => manager.start(sender, request(root, { id: "job-no-attach-2", command: "hostname", origin: "agent" })), /активной ручной SSH-сессии/);
  assert.equal(spawned[0].pty.writes.length, beforeSecondReject);
  assert.equal(manager.jobs(sender).some((job) => job.id === "job-no-attach-2"), false);
  const localCwd = Buffer.from("C:\\Users\\BSPB\\Documents\\Fugu Deck", "utf8").toString("base64");
  spawned[0].pty.data(`\x1b]633;D;0;${localCwd}\x07`);
  assert.equal(manager.read(sender, parent.id).status, "done");
  assert.equal(manager.start(sender, request(root, { id: "job-local-next", origin: "agent" })).status, "running");
});

test("attach is limited to an agent command on the exact manual parent and keeps signature policy", () => {
  const { root, sender, manager } = fixture();
  manager.sessionStart(sender, { shell: "powershell", device_id: "d-windows" });
  const parent = request(root, { command: "ssh root@example.test", origin: "manual", allow_unsigned_manual: true });
  manager.start(sender, parent);
  assert.throws(() => manager.start(sender, request(root, {
    id: "job-manual-attach", command: "hostname", origin: "manual", attach_job_id: parent.id,
  })), /активной ручной SSH-сессии/);
  assert.throws(() => manager.start(sender, request(root, {
    id: "job-wrong-parent", command: "hostname", origin: "agent", attach_job_id: "job-missing",
  })), /активной ручной SSH-сессии/);
  assert.throws(() => manager.start(sender, request(root, {
    id: "job-danger-attach", command: "Remove-Item x", origin: "agent", attach_job_id: parent.id,
  })), /подпись/);
  manager.configure(sender, { root, mode: "workspace", allowlist: [], deviceId: "d-windows", agentSignature: false });
  const automatic = manager.start(sender, request(root, {
    id: "job-auto-attach", command: "uptime", origin: "agent", attach_job_id: parent.id, allow_unsigned_agent: true,
  }));
  assert.equal(automatic.status, "running");
  assert.equal(manager.read(sender, parent.id).status, "running");
});

test("terminal clipboard IPC is limited to the application window", () => {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), "fugu-clipboard-"));
  const handlers = new Map();
  const written = [];
  registerTerminal({ handle(name, fn) { handlers.set(name, fn); } }, () => root, {}, {
    readText: () => "clipboard text",
    writeText: (value) => written.push(value),
  });
  const event = { senderFrame: { url: "fugu-app://bundle/" }, sender: { getURL: () => "fugu-app://bundle/" } };
  assert.equal(handlers.get("terminal:clipboard:read")(event), "clipboard text");
  handlers.get("terminal:clipboard:write")(event, "selected text");
  assert.deepEqual(written, ["selected text"]);
  const foreign = { senderFrame: { url: "https://evil.example" }, sender: { getURL: () => "https://evil.example" } };
  assert.throws(() => handlers.get("terminal:clipboard:read")(foreign), /только окну Fugu Deck/);
});
