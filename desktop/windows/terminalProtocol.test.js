const assert = require("node:assert/strict");
const fs = require("node:fs");
const os = require("node:os");
const path = require("node:path");
const test = require("node:test");
const { execFile } = require("node:child_process");

const { WindowsTerminal } = require("./terminal");
const { newNonce, attachedSequence, dedicatedSshArgs, redactSecrets, plainTerminalText } = require("./terminalProtocol");

function fixture(options = {}) {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), "fugu-protocol-"));
  const sender = { id: 1, once() {}, send() {} };
  const spawned = [];
  const manager = new WindowsTerminal(() => root, {
    ...options,
    spawnPty(file, args, opts) {
      const pty = { pid: spawned.length + 100, data: null, exit: null, killed: false, writes: [], onData(cb) { this.data = cb; }, onExit(cb) { this.exit = cb; }, write(value) { this.writes.push(value); }, resize() {}, kill() { this.killed = true; } };
      spawned.push({ file, args, opts, pty });
      return pty;
    },
  });
  manager.configure(sender, { root, mode: "extended", allowlist: [], deviceId: "d-windows", agentSignature: false });
  return { root, sender, manager, spawned };
}

function request(root, extra = {}) {
  return { id: "job-protocol", device_id: "d-windows", command: "hostname", cwd: root, shell: "powershell", timeout_seconds: 10, origin: "agent", allow_unsigned_agent: true, ...extra };
}

function nonceFromScript(script) {
  const match = script.match(/633;D;([a-f0-9]{32});/);
  assert.ok(match);
  return match[1];
}

test("attached protocol uses random nonces, noninteractive environment and quoted remote cwd", () => {
  const first = newNonce(), second = newNonce();
  assert.notEqual(first, second);
  const script = attachedSequence("cd /tmp && git diff", first, "/home/user/with space");
  assert.match(script, /export GIT_PAGER=cat PAGER=cat GIT_TERMINAL_PROMPT=0/);
  assert.match(script, /cd -- '\/home\/user\/with space' \|\| exit \$\?/);
  assert.match(script, /trap '__fugu_rc=/);
  assert.match(script, new RegExp(first));
  assert.match(script, /stty -echo/);
  assert.match(script, /stty echo\r$/);
});

test("BatchMode args preserve the original SSH target and key paths without a shell", () => {
  const script = "hostname";
  const args = dedicatedSshArgs('ssh -i "C:/Users/User Name/.ssh/id ed25519" -p 2222 user@example.test', script);
  assert.deepEqual(args.slice(0, 6), ["-o", "BatchMode=yes", "-o", "NumberOfPasswordPrompts=0", "-o", "ConnectTimeout=8"]);
  assert.ok(args.includes("C:/Users/User Name/.ssh/id ed25519"));
  assert.equal(args.at(-1), script);
  assert.equal(args.at(-3), "-T");
  assert.equal(args.at(-2), "user@example.test");
  assert.equal(dedicatedSshArgs("ssh user@example.test", "", true).at(-1), "exit");
  assert.equal(dedicatedSshArgs("hostname", "pwd"), null);
});

test("secret redaction covers credentials while preserving prompts and ordinary output", () => {
  const input = "password: secret123 token=abc.def.ghi Bearer abcdef123456\npassword: \nordinary text";
  const output = redactSecrets(input);
  assert.doesNotMatch(output, /secret123|abc\.def\.ghi|abcdef123456/);
  assert.match(output, /password: \n/);
  assert.match(output, /ordinary text/);
  assert.equal(plainTerminalText("ab\x08c\r\n"), "ac\n");
});

test("dedicated BatchMode channel executes once, validates nonce and keeps the parent alive", () => {
  const { root, sender, manager, spawned } = fixture({ enableDedicated: true });
  manager.sessionStart(sender, { shell: "powershell", device_id: "d-windows" });
  const parent = request(root, { id: "job-parent", command: "ssh user@example.test", origin: "manual", allow_unsigned_manual: true });
  manager.start(sender, parent);
  assert.equal(spawned.length, 2);
  assert.equal(spawned[1].args.at(-1), "exit");
  spawned[1].pty.exit({ exitCode: 0 });
  const job = manager.start(sender, request(root, { id: "job-dedicated", attach_job_id: parent.id }));
  assert.equal(job.channel, "dedicated");
  assert.equal(spawned.length, 3);
  const script = spawned[2].args.at(-1);
  const nonce = nonceFromScript(script);
  const remoteCwd = Buffer.from("/root", "utf8").toString("base64");
  spawned[2].pty.data(`\x1b]633;D;${"0".repeat(32)};0;${remoteCwd}\x07`);
  assert.equal(manager.read(sender, job.id).status, "running");
  spawned[2].pty.data(`hostname\n\x1b]633;D;${nonce};0;${remoteCwd}\x07`);
  assert.equal(manager.read(sender, job.id).status, "done");
  assert.equal(manager.read(sender, parent.id).status, "running");
  assert.equal(spawned[0].pty.killed, false);
  const next = manager.start(sender, request(root, { id: "job-dedicated-stop", attach_job_id: parent.id }));
  manager.stop(sender, next.id);
  assert.equal(spawned[3].pty.killed, true);
  assert.equal(spawned[0].pty.killed, false);
  assert.equal(manager.read(sender, parent.id).status, "running");
});

test("failed BatchMode probe falls back to the guarded attached runner", () => {
  const { root, sender, manager, spawned } = fixture({ enableDedicated: true });
  manager.sessionStart(sender, { shell: "powershell", device_id: "d-windows" });
  const parent = request(root, { id: "job-parent", command: "ssh user@example.test", origin: "manual", allow_unsigned_manual: true });
  manager.start(sender, parent);
  spawned[1].pty.exit({ exitCode: 255 });
  const job = manager.start(sender, request(root, { id: "job-attached-fallback", attach_job_id: parent.id }));
  assert.equal(job.channel, "attached");
  assert.equal(spawned.length, 2);
  assert.match(spawned[0].pty.writes.at(-1), /stty -echo/);
});

test("session clear wipes local output without closing SSH", () => {
  const { root, sender, manager, spawned } = fixture();
  manager.sessionStart(sender, { shell: "powershell", device_id: "d-windows" });
  const parent = request(root, { id: "job-parent", command: "ssh user@example.test", origin: "manual", allow_unsigned_manual: true });
  manager.start(sender, parent);
  manager.sessionClear(sender);
  const restored = manager.sessionStart(sender, { shell: "powershell", device_id: "d-windows" });
  assert.equal(restored.snapshot, "");
  assert.equal(manager.read(sender, parent.id).output, "");
  assert.equal(manager.read(sender, parent.id).status, "running");
  assert.equal(spawned[0].pty.killed, false);
});

test("stream parser survives 40 fragmented attached jobs and forged markers", () => {
  const { root, sender, manager, spawned } = fixture();
  manager.sessionStart(sender, { shell: "powershell", device_id: "d-windows" });
  const parent = request(root, { id: "job-parent", command: "ssh user@example.test", origin: "manual", allow_unsigned_manual: true });
  manager.start(sender, parent);
  const remoteCwd = Buffer.from("/root", "utf8").toString("base64");
  for (let index = 0; index < 40; index += 1) {
    const id = `job-fragment-${index}`;
    manager.start(sender, request(root, { id, attach_job_id: parent.id }));
    const nonce = nonceFromScript(spawned[0].pty.writes.at(-1));
    const stream = `stty -\n-\x1b[31mecho\r\nresult-${index}\r\n` +
      `\x1b]633;D;${"0".repeat(32)};0;${remoteCwd}\x07` +
      `\x1b]633;D;${nonce};0;${remoteCwd}\x07`;
    for (let offset = 0; offset < stream.length;) {
      const size = 1 + (offset * 7 + index * 3) % 17;
      spawned[0].pty.data(stream.slice(offset, offset + size));
      offset += size;
    }
    const job = manager.read(sender, id);
    assert.equal(job.status, "done", id);
    assert.match(job.output, new RegExp(`result-${index}`));
    assert.doesNotMatch(job.output, /__fugu|633;D|stty/);
    assert.equal(manager.read(sender, parent.id).status, "running");
  }
});

test("real ConPTY and Microsoft OpenSSH execute smoke commands on Windows", { skip: process.platform !== "win32" }, async () => {
  await new Promise((resolve, reject) => {
    execFile(process.execPath, [path.join(__dirname, "realPtySmoke.cjs")], { timeout: 75000, windowsHide: true, maxBuffer: 1024 * 1024 }, (error, stdout, stderr) => {
      if (stdout) console.log(stdout);
      if (stderr) console.error(stderr);
      if (error) reject(error);
      else resolve();
    });
  });
});


test("agent stdin is written only to the selected running PTY", () => {
  const { root, sender, manager, spawned } = fixture();
  const job = manager.start(sender, request(root, { id: "job-stdin", command: "python script.py" }));
  manager.write(sender, job.id, "answer\r");
  assert.deepEqual(spawned[0].pty.writes, ["answer\r"]);
  manager.stop(sender, job.id);
  assert.throws(() => manager.write(sender, job.id, "late\r"), /не принимает ввод/);
  assert.throws(() => manager.write(sender, "missing-job", "no\r"), /не найдена/);
});

test("agent stdin reaches the manual SSH parent without opening another channel", () => {
  const { root, sender, manager, spawned } = fixture({ enableDedicated: false });
  manager.sessionStart(sender, { shell: "powershell", device_id: "d-windows" });
  const parent = manager.start(sender, request(root, {
    id: "job-parent-input", command: "ssh user@example.test", origin: "manual", allow_unsigned_manual: true,
  }));
  spawned[0].pty.writes.length = 0;
  manager.write(sender, parent.id, "yes\r");
  manager.write(sender, parent.id, "user-entered-password\r");
  assert.deepEqual(spawned[0].pty.writes, ["yes\r", "user-entered-password\r"]);
  assert.equal(manager.read(sender, parent.id).status, "running");
});
