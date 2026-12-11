const fs = require("node:fs");
const os = require("node:os");
const path = require("node:path");
const { WindowsTerminal } = require("./terminal");

async function main() {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), "fugu-real-pty-"));
  const sender = { id: 1, once() {}, send() {} };
  const manager = new WindowsTerminal(() => root, { enableDedicated: false });
  manager.configure(sender, { root, mode: "extended", allowlist: [], deviceId: "d-windows", agentSignature: false });
  let first, second;
  const wait = async (job) => {
    const deadline = Date.now() + 45000;
    while (manager.read(sender, job.id).status === "running" && Date.now() < deadline) await new Promise((resolve) => setTimeout(resolve, 25));
    if (manager.read(sender, job.id).status === "running") throw new Error(`PTY timeout: ${job.id}`);
  };
  try {
    console.log("real ConPTY: starting Get-Location");
    first = manager.start(sender, {
      id: "job-real-cwd", device_id: "d-windows", command: "Get-Location", cwd: root,
      shell: "powershell", timeout_seconds: 45, origin: "agent", allow_unsigned_agent: true,
    });
    await wait(first);
    if (manager.read(sender, first.id).status !== "done") throw new Error(manager.read(sender, first.id).error || "Get-Location failed");
    console.log("real ConPTY: starting ssh -V");
    second = manager.start(sender, {
      id: "job-real-ssh", device_id: "d-windows", command: "ssh -V", cwd: root,
      shell: "powershell", timeout_seconds: 45, origin: "agent", allow_unsigned_agent: true,
    });
    await wait(second);
    const job = manager.read(sender, second.id);
    if (job.status !== "done") throw new Error(job.error || "ssh -V failed");
    if (!/OpenSSH/i.test(job.output)) throw new Error(`Unexpected ssh output: ${job.output}`);
    console.log("real ConPTY and OpenSSH smoke OK");
  } finally {
    if (first) manager.stop(sender, first.id);
    if (second) manager.stop(sender, second.id);
    manager.sessionClose(sender);
  }
}

main().then(() => process.exit(0), (error) => {
  console.error(error);
  process.exit(1);
});
