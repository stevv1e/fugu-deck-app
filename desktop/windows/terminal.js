const fs = require("node:fs");
const path = require("node:path");
const { execFile } = require("node:child_process");

const MAX_OUTPUT = 512 * 1024;
const MODES = new Set(["read", "workspace", "allowlist", "extended"]);
const READ_COMMAND = /^(?:pwd|cd|ls|dir|cat|type|head|tail|grep|find|findstr|echo|printf|stat|wc|date|whoami|hostname|uname|which|where|ps|df|du|ipconfig|systeminfo|env|printenv|Get-Location|Get-ChildItem|Get-Content|Get-Process|Get-Service|Get-ComputerInfo|Select-String|Test-Path|Resolve-Path|git\s+(?:status|diff|log|show|branch|remote|rev-parse))(?:\s|$)/i;
const DANGER_COMMAND = /(?:^|[\s;|&])(?:rm|del|erase|rmdir|rd|format|mkfs(?:\.[\w-]+)?|shutdown|reboot|diskpart|bcdedit|takeown|icacls|Remove-Item|Remove-AppxPackage|Stop-Computer|Restart-Computer|Stop-Process|Clear-Disk|Initialize-Disk|Set-ExecutionPolicy|reg\s+(?:add|delete)|net\s+(?:user|localgroup)|cipher\s+\/w)(?:\s|$)|git\s+(?:reset\s+--hard|clean\s+-[^\r\n]*f|push\s+[^\r\n]*--force)/i;
const COMPOSITION = /(?:>>?|&&|\|\||;|`\s*\r?\n|\|\s*(?:Out-File|Set-Content|Add-Content|Tee-Object)\b)/i;

function commandRisk(value) {
  if (typeof value !== "string" || !value.trim() || value.length > 4000 || value.includes("\0")) throw new Error("Команда должна быть до 4000 знаков без NUL");
  const command = value.trim();
  if (DANGER_COMMAND.test(command)) return "dangerous";
  return READ_COMMAND.test(command) && !COMPOSITION.test(command) ? "read" : "write";
}

function cleanEnvironment(root) {
  const systemRoot = process.env.SystemRoot || "C:\\Windows";
  return {
    SystemRoot: systemRoot,
    WINDIR: systemRoot,
    COMSPEC: path.join(systemRoot, "System32", "cmd.exe"),
    PATH: [path.join(systemRoot, "System32"), path.join(systemRoot, "System32", "WindowsPowerShell", "v1.0")].join(";"),
    PATHEXT: ".COM;.EXE;.BAT;.CMD",
    TEMP: path.join(root, ".tmp"),
    TMP: path.join(root, ".tmp"),
    USERPROFILE: root,
    HOME: root,
    POWERSHELL_TELEMETRY_OPTOUT: "1",
    TERM: "xterm-256color",
    COLORTERM: "truecolor",
  };
}

function inside(root, target) {
  const relative = path.relative(root, target);
  return relative === "" || (!relative.startsWith(".." + path.sep) && relative !== ".." && !path.isAbsolute(relative));
}

function checked(event) {
  const sender = event.senderFrame?.url || event.sender.getURL();
  if (!sender.startsWith("fugu-app://bundle")) throw new Error("Терминал доступен только окну Fugu Deck");
  return event.sender;
}

class WindowsTerminal {
  constructor(documents, options = {}) {
    this.documents = documents;
    this.spawnPty = options.spawnPty;
    this.killTree = options.killTree || ((pid) => execFile(path.join(process.env.SystemRoot || "C:\\Windows", "System32", "taskkill.exe"), ["/PID", String(pid), "/T", "/F"], { windowsHide: true, env: { SystemRoot: process.env.SystemRoot || "C:\\Windows" } }, () => {}));
    this.sessions = new Map();
  }

  config(sender) {
    let value = this.sessions.get(sender.id);
    if (!value) {
      const root = path.join(this.documents(), "Fugu Deck");
      fs.mkdirSync(root, { recursive: true });
      value = { root, mode: "read", allowlist: [], deviceId: "", jobs: new Map() };
      this.sessions.set(sender.id, value);
      sender.once("destroyed", () => {
        const current = this.sessions.get(sender.id);
        if (current) for (const job of current.jobs.values()) if (job.status === "running") this.stop(sender, job.id);
        this.sessions.delete(sender.id);
      });
    }
    return value;
  }

  configure(sender, input) {
    const state = this.config(sender);
    if (!input || !MODES.has(input.mode) || typeof input.deviceId !== "string") throw new Error("Некорректные настройки терминала");
    const root = path.resolve(String(input.root || state.root));
    if (!path.isAbsolute(root)) throw new Error("Рабочая папка должна быть абсолютной");
    fs.mkdirSync(root, { recursive: true });
    if (!fs.statSync(root).isDirectory()) throw new Error("Рабочий путь не является папкой");
    if (!Array.isArray(input.allowlist) || input.allowlist.length > 20 || input.allowlist.some((x) => typeof x !== "string" || !x.trim() || x.length > 120 || /[\r\n\0]/.test(x))) throw new Error("Некорректный allowlist");
    state.root = root;
    state.mode = input.mode;
    state.allowlist = input.allowlist.map((x) => x.trim());
    state.deviceId = input.deviceId;
    return this.capabilities(sender);
  }

  capabilities(sender) {
    const state = this.config(sender);
    return { platform: "windows", shells: ["powershell", "cmd"], mode: state.mode, root: state.root, device_id: state.deviceId };
  }

  start(sender, req) {
    const state = this.config(sender);
    if (!req || typeof req.id !== "string" || !/^[A-Za-z0-9_-]{8,64}$/.test(req.id) || state.jobs.has(req.id)) throw new Error("Некорректный ID команды");
    if (req.device_id !== state.deviceId || !state.deviceId) throw new Error("Команда предназначена другому устройству");
    if ([...state.jobs.values()].filter((job) => job.status === "running").length >= 20) throw new Error("Локальная очередь заполнена");
    if (state.jobs.size >= 100) {
      const oldest = [...state.jobs.values()].filter((job) => job.status !== "running").sort((a, b) => a.started_at - b.started_at)[0];
      if (oldest) state.jobs.delete(oldest.id);
    }
    const command = String(req.command || "").trim();
    const risk = commandRisk(command);
    if (risk !== "read" && !req.approval) throw new Error("Изменяющей или опасной команде нужна подпись владельца");
    if (state.mode === "read" && risk !== "read") throw new Error("Режим «только чтение» запрещает эту команду");
    if (state.mode === "allowlist" && !state.allowlist.some((prefix) => command === prefix || command.startsWith(prefix + " "))) throw new Error("Команда не входит в allowlist устройства");
    if (!["powershell", "cmd"].includes(req.shell)) throw new Error("Shell не поддерживается Windows");
    const cwd = path.resolve(req.cwd || state.root);
    if (state.mode !== "extended" && !inside(state.root, cwd)) throw new Error("Рабочая папка выходит за разрешённый корень");
    if (!fs.statSync(cwd).isDirectory()) throw new Error("Рабочая папка не найдена");
    const env = cleanEnvironment(state.root);
    fs.mkdirSync(env.TEMP, { recursive: true });
    const spawn = this.spawnPty || require("node-pty").spawn;
    const executable = req.shell === "cmd" ? env.COMSPEC : path.join(env.SystemRoot, "System32", "WindowsPowerShell", "v1.0", "powershell.exe");
    const args = req.shell === "cmd" ? ["/D", "/S", "/C", command] : ["-NoLogo", "-NoProfile", "-Command", command];
    const timeout = Math.max(1, Math.min(Number(req.timeout_seconds) || 120, 3600));
    const job = {
      id: req.id, command, cwd, shell: req.shell, risk, status: "running", output: "", error: "", exit_code: null,
      truncated: false, started_at: Date.now() / 1000, finished_at: null, pty: null, timer: null,
    };
    state.jobs.set(req.id, job);
    try {
      job.pty = spawn(executable, args, { name: "fugu-terminal", cwd, env, useConpty: true, cols: 120, rows: 32 });
      job.pty.onData((data) => this.append(job, data));
      job.pty.onExit(({ exitCode }) => {
        if (job.timer) clearTimeout(job.timer);
        if (job.status === "running") job.status = exitCode === 0 ? "done" : "error";
        job.exit_code = exitCode;
        job.finished_at = Date.now() / 1000;
      });
      job.timer = setTimeout(() => {
        if (job.status !== "running") return;
        job.status = "timeout";
        job.error = "Команда остановлена по таймауту";
        this.kill(job);
      }, timeout * 1000);
      job.timer.unref?.();
      return this.publicJob(job);
    } catch (error) {
      if (job.timer) clearTimeout(job.timer);
      job.status = "error";
      job.error = error.message;
      job.finished_at = Date.now() / 1000;
      return this.publicJob(job);
    }
  }

  append(job, data) {
    const remaining = MAX_OUTPUT - job.output.length;
    if (remaining > 0) job.output += String(data).slice(0, remaining);
    if (String(data).length > remaining) job.truncated = true;
  }

  read(sender, id, offset = 0) {
    const job = this.config(sender).jobs.get(id);
    if (!job) throw new Error("Локальная команда не найдена");
    return { ...this.publicJob(job), output: job.output.slice(Math.max(0, offset)), offset, next_offset: job.output.length };
  }

  jobs(sender) {
    return [...this.config(sender).jobs.values()].map((job) => this.publicJob(job)).sort((a, b) => b.started_at - a.started_at);
  }

  stop(sender, id) {
    const job = this.config(sender).jobs.get(id);
    if (!job) throw new Error("Локальная команда не найдена");
    if (job.status === "running") {
      job.status = "cancelled";
      job.error = "Остановлено пользователем";
      this.kill(job);
    }
    return this.publicJob(job);
  }

  kill(job) {
    if (job.pty?.pid) this.killTree(job.pty.pid);
    try { job.pty?.kill(); } catch {}
    if (job.timer) clearTimeout(job.timer);
    job.finished_at = Date.now() / 1000;
  }

  publicJob(job) {
    const { pty, timer, ...out } = job;
    return { ...out, output: undefined };
  }
}

function registerTerminal(ipcMain, documents, dialog) {
  const manager = new WindowsTerminal(documents);
  ipcMain.handle("terminal:capabilities", (event) => manager.capabilities(checked(event)));
  ipcMain.handle("terminal:configure", (event, value) => manager.configure(checked(event), value));
  ipcMain.handle("terminal:exec", (event, value) => manager.start(checked(event), value));
  ipcMain.handle("terminal:read", (event, id, offset) => manager.read(checked(event), id, offset));
  ipcMain.handle("terminal:stop", (event, id) => manager.stop(checked(event), id));
  ipcMain.handle("terminal:jobs", (event) => manager.jobs(checked(event)));
  ipcMain.handle("terminal:choose-root", async (event) => {
    checked(event);
    const result = await dialog.showOpenDialog({ properties: ["openDirectory", "createDirectory"] });
    return result.canceled ? null : result.filePaths[0] || null;
  });
  return manager;
}

module.exports = { WindowsTerminal, cleanEnvironment, commandRisk, inside, registerTerminal };
