const fs = require("node:fs");
const path = require("node:path");
const { execFile } = require("node:child_process");
const { newNonce, attachedSequence, dedicatedSequence, dedicatedSshArgs, redactSecrets, plainTerminalText } = require("./terminalProtocol");

const MAX_OUTPUT = 512 * 1024;
const MODES = new Set(["read", "workspace", "allowlist", "extended"]);
const PROMPT_MARKER = "\x1b]633;D;";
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
    ProgramData: process.env.ProgramData || path.win32.join(path.win32.parse(systemRoot).root, "ProgramData"),
    COMSPEC: path.join(systemRoot, "System32", "cmd.exe"),
    PATH: [
      path.join(systemRoot, "System32"),
      path.join(systemRoot, "System32", "OpenSSH"),
      path.join(systemRoot, "System32", "Wbem"),
      path.join(systemRoot, "System32", "WindowsPowerShell", "v1.0"),
    ].join(";"),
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

function stripAnsi(value) {
  return String(value)
    .replace(/\x1b\]633;D;-?\d+;[^\x07]*\x07/g, "")
    .replace(/\x1b\[[0-?]*[ -/]*[@-~]/g, "")
    .replace(/\x1b\][^\x07]*(?:\x07|\x1b\\)/g, "")
    .replace(/\r/g, "");
}

const ATTACHED_ECHO_COMMAND = "stty -echo";

function filterAttachedEcho(session, value) {
  const state = session.attachedEcho;
  if (!state) return value;
  const rest = value;
  let output = "";
  for (let index = 0; index < rest.length; index += 1) {
    const char = rest[index];
    if (state.done) {
      if (char === "\r" || char === "\n") continue;
      session.attachedEcho = null;
      output += rest.slice(index);
      break;
    }
    if (state.index) {
      if (state.ansi) {
        state.buffer += char;
        if (state.ansi === "start") {
          if (char === "[") state.ansi = "csi";
          else if (char === "]" || char === "P" || char === "X" || char === "^" || char === "_") state.ansi = "osc";
          else state.ansi = "";
        } else if (state.ansi === "csi" && /[@-~]/.test(char)) {
          state.ansi = "";
        } else if (state.ansi === "osc") {
          if (char === "\x07" || (state.ansiEscape && char === "\\")) state.ansi = "";
          state.ansiEscape = char === "\x1b";
        }
        continue;
      }
      if (char === "\x1b") {
        state.buffer += char;
        state.ansi = "start";
        state.ansiEscape = false;
        continue;
      }
      if (char === "\r" || char === "\n") {
        state.buffer += char;
        state.wrapped = true;
        continue;
      }
      if (state.wrapped && char === state.command[state.index - 1] && char !== state.command[state.index]) {
        state.buffer += char;
        state.wrapped = false;
        continue;
      }
      state.wrapped = false;
      if (char === state.command[state.index]) {
        state.buffer += char;
        state.index += 1;
        if (state.index === state.command.length) {
          state.done = true;
          state.buffer = "";
        }
        continue;
      }
      output += state.buffer;
      state.buffer = "";
      state.index = 0;
      state.ansi = "";
    }
    if (char === state.command[0]) {
      state.buffer = char;
      state.index = 1;
    } else {
      output += char;
    }
  }
  return output;
}

class WindowsTerminal {
  constructor(documents, options = {}) {
    this.documents = documents;
    this.spawnPty = options.spawnPty;
    this.enableDedicated = options.enableDedicated ?? !options.spawnPty;
    this.openSSH = options.openSSH || "C:\\Windows\\System32\\OpenSSH\\ssh.exe";
    this.killTree = options.killTree || ((pid) => execFile(path.join(process.env.SystemRoot || "C:\\Windows", "System32", "taskkill.exe"), ["/PID", String(pid), "/T", "/F"], { windowsHide: true, env: { SystemRoot: process.env.SystemRoot || "C:\\Windows" } }, () => {}));
    this.sessions = new Map();
  }

  config(sender) {
    let value = this.sessions.get(sender.id);
    if (!value) {
      const root = path.join(this.documents(), "Fugu Deck");
      fs.mkdirSync(root, { recursive: true });
      value = { root, mode: "read", allowlist: [], deviceId: "", agentSignature: true, jobs: new Map(), interactive: null };
      this.sessions.set(sender.id, value);
      sender.once("destroyed", () => {
        const current = this.sessions.get(sender.id);
        if (current) {
          if (current.interactive) this.sessionClose(sender);
          for (const job of current.jobs.values()) if (job.status === "running") this.stop(sender, job.id);
        }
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
    state.agentSignature = input.agentSignature !== false;
    return this.capabilities(sender);
  }

  capabilities(sender) {
    const state = this.config(sender);
    return { platform: "windows", shells: ["powershell", "cmd"], mode: state.mode, root: state.root, device_id: state.deviceId, agent_signature: state.agentSignature };
  }

  validateStart(state, req) {
    if (!req || typeof req.id !== "string" || !/^[A-Za-z0-9_-]{8,64}$/.test(req.id) || state.jobs.has(req.id)) throw new Error("Некорректный ID команды");
    if (req.device_id !== state.deviceId || !state.deviceId) throw new Error("Команда предназначена другому устройству");
    if ([...state.jobs.values()].filter((job) => job.status === "running").length >= 20) throw new Error("Локальная очередь заполнена");
    if (state.jobs.size >= 100) {
      const oldest = [...state.jobs.values()].filter((job) => job.status !== "running").sort((a, b) => a.started_at - b.started_at)[0];
      if (oldest) state.jobs.delete(oldest.id);
    }
    const command = String(req.command || "").trim();
    const risk = commandRisk(command);
    const unsignedManual = req.origin === "manual" && req.allow_unsigned_manual === true;
    const unsignedAgent = req.origin === "agent" && req.allow_unsigned_agent === true && state.agentSignature === false;
    if (risk !== "read" && !req.approval && !unsignedManual && !unsignedAgent) throw new Error("Изменяющей или опасной команде нужна подпись владельца");
    if (state.mode === "read" && risk !== "read") throw new Error("Режим «только чтение» запрещает эту команду");
    if (state.mode === "allowlist" && !state.allowlist.some((prefix) => command === prefix || command.startsWith(prefix + " "))) throw new Error("Команда не входит в allowlist устройства");
    if (!["powershell", "cmd"].includes(req.shell)) throw new Error("Shell не поддерживается Windows");
    const cwd = path.resolve(req.cwd || state.root);
    if (state.mode !== "extended" && !inside(state.root, cwd)) throw new Error("Рабочая папка выходит за разрешённый корень");
    if (!fs.statSync(cwd).isDirectory()) throw new Error("Рабочая папка не найдена");
    return { command, risk, cwd };
  }

  start(sender, req) {
    const state = this.config(sender);
    const { command, risk, cwd } = this.validateStart(state, req);
    const timeout = Math.max(1, Math.min(Number(req.timeout_seconds) || 120, 3600));
    const job = {
      id: req.id, command, cwd, shell: req.shell, risk, status: "running", output: "", error: "", exit_code: null,
      origin: req.origin || "agent", attach_job_id: String(req.attach_job_id || ""),
      truncated: false, started_at: Date.now() / 1000, finished_at: null, pty: null, timer: null, interactive: null,
    };
    state.jobs.set(req.id, job);
    if (state.interactive && state.interactive.shell === req.shell && !state.interactive.closed) {
      try {
        return this.startInteractiveJob(sender, state.interactive, job, timeout);
      } catch (error) {
        state.jobs.delete(req.id);
        throw error;
      }
    }
    const env = cleanEnvironment(state.root);
    fs.mkdirSync(env.TEMP, { recursive: true });
    const spawn = this.spawnPty || require("node-pty").spawn;
    const executable = req.shell === "cmd" ? env.COMSPEC : path.join(env.SystemRoot, "System32", "WindowsPowerShell", "v1.0", "powershell.exe");
    const args = req.shell === "cmd" ? ["/D", "/S", "/C", command] : ["-NoLogo", "-NoProfile", "-Command", command];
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

  sessionStart(sender, req = {}) {
    const state = this.config(sender);
    const shell = req.shell || "powershell";
    if (!["powershell", "cmd"].includes(shell)) throw new Error("Shell не поддерживается Windows");
    if (req.device_id && req.device_id !== state.deviceId) throw new Error("Сессия предназначена другому устройству");
    if (state.interactive && !state.interactive.closed && state.interactive.shell === shell && state.interactive.deviceId === state.deviceId) {
      return { shell, cwd: state.interactive.cwd, ready: state.interactive.ready, snapshot: state.interactive.output };
    }
    if (state.interactive) this.sessionClose(sender);
    const env = cleanEnvironment(state.root);
    fs.mkdirSync(env.TEMP, { recursive: true });
    const spawn = this.spawnPty || require("node-pty").spawn;
    const executable = shell === "cmd" ? env.COMSPEC : path.join(env.SystemRoot, "System32", "WindowsPowerShell", "v1.0", "powershell.exe");
    const args = shell === "cmd"
      ? ["/D", "/V", "/K", "prompt $E]633;D;0;$P$G"]
      : ["-NoLogo", "-NoProfile", "-NoExit", "-Command", 'function global:prompt { $code = if ($?) { 0 } elseif ($null -eq $global:LASTEXITCODE) { 1 } else { $global:LASTEXITCODE }; $raw = [Convert]::ToBase64String([Text.Encoding]::UTF8.GetBytes((Get-Location).Path)); "$([char]27)]633;D;$code;$raw$([char]7)PS $((Get-Location).Path)> " }'];
    const session = {
      shell, deviceId: state.deviceId, cwd: state.root, remoteCwd: "", dedicated: "unknown", pty: null, current: null, attached: null, sshParent: null, awaiting: "", ready: false, closed: false,
      buffer: "", filter: "", output: "", editing: false, cols: 120, rows: 32,
    };
    try {
      session.pty = spawn(executable, args, { name: "xterm-256color", cwd: state.root, env, useConpty: true, cols: 120, rows: 32 });
      state.interactive = session;
      session.pty.onData((data) => this.interactiveData(sender, session, data));
      session.pty.onExit(({ exitCode }) => {
        session.closed = true;
        if (session.attached && session.attached.status === "running") {
          session.attached.status = "error";
          session.attached.error = "Родительская SSH-сессия завершена";
          session.attached.exit_code = exitCode;
          session.attached.finished_at = Date.now() / 1000;
          if (session.attached.timer) clearTimeout(session.attached.timer);
          session.attached = null;
        }
        if (session.current && session.current.status === "running") {
          session.current.status = "error";
          session.current.error = "Интерактивная сессия завершена";
          session.current.exit_code = exitCode;
          session.current.finished_at = Date.now() / 1000;
          if (session.current.timer) clearTimeout(session.current.timer);
          session.current = null;
        }
        if (!sender.isDestroyed?.()) sender.send("terminal:session:event", { type: "exit", exit_code: exitCode });
      });
      return { shell, cwd: session.cwd, ready: false, snapshot: "" };
    } catch (error) {
      session.closed = true;
      state.interactive = null;
      throw error;
    }
  }

  startInteractiveJob(sender, session, job, timeout) {
    if (session.current || session.sshParent) return this.startAttachedJob(sender, session, job, timeout);
    session.current = job;
    if (job.origin === "manual" && /^ssh(?:\.exe)?\s/i.test(job.command)) {
      session.sshParent = job;
      session.remoteCwd = "";
      session.dedicated = "unknown";
      this.probeDedicated(session, job);
    }
    job.interactive = session;
    job.pty = session.pty;
    const typed = session.awaiting && session.awaiting === job.command;
    session.awaiting = "";
    if (!typed && session.editing) session.pty.write("\x03");
    session.editing = false;
    if (!typed && session.cwd !== job.cwd) {
      const quoted = job.cwd.replace(/'/g, "''");
      session.pty.write(session.shell === "powershell" ? `Set-Location -LiteralPath '${quoted}'\r` : `cd /D "${job.cwd}"\r`);
    }
    session.pty.write(typed ? "\r" : `${job.command}\r`);
    job.timer = setTimeout(() => {
      if (job.status !== "running") return;
      job.status = "timeout";
      job.error = "Команда остановлена по таймауту";
      this.kill(job);
    }, timeout * 1000);
    job.timer.unref?.();
    return this.publicJob(job);
  }

  startAttachedJob(sender, session, job, timeout) {
    const parent = session.sshParent || session.current;
    if (!parent || parent.status !== "running" || parent.id !== job.attach_job_id || parent.origin !== "manual" || job.origin !== "agent" ||
      !/^ssh(?:\.exe)?\s/i.test(parent.command)) {
      throw new Error("Прикрепиться можно только к активной ручной SSH-сессии");
    }
    if (session.attached?.status === "running") throw new Error("Дождитесь завершения команды агента в SSH-сессии");
    if (session.dedicated === "available") return this.startDedicatedJob(sender, session, job, timeout);
    return this.startAttachedShellJob(sender, session, job, timeout);
  }

  startAttachedShellJob(sender, session, job, timeout) {
    session.attached = job;
    session.attachedEcho = { command: ATTACHED_ECHO_COMMAND, buffer: "", index: 0, done: false };
    job.interactive = session;
    job.pty = session.pty;
    job.channel = "attached";
    job.nonce = newNonce();
    job.remote_cwd = session.remoteCwd;
    this.emitSessionText(sender, session, job, `${job.command}\r\n`);
    session.pty.write(attachedSequence(job.command, job.nonce, session.remoteCwd));
    this.armJob(job, timeout);
    return this.publicJob(job);
  }

  startDedicatedJob(sender, session, job, timeout) {
    job.nonce = newNonce();
    job.channel = "dedicated";
    job.remote_cwd = session.remoteCwd;
    const args = dedicatedSshArgs(session.sshParent.command, dedicatedSequence(job.command, job.nonce, session.remoteCwd));
    if (!args) {
      session.dedicated = "unavailable";
      return this.startAttachedShellJob(sender, session, job, timeout);
    }
    const spawn = this.spawnPty || require("node-pty").spawn;
    try {
      job.pty = spawn(this.openSSH, args, { name: "fugu-ssh-agent", cwd: session.cwd, env: cleanEnvironment(session.cwd), useConpty: true, cols: 120, rows: 32 });
    } catch {
      session.dedicated = "unavailable";
      return this.startAttachedShellJob(sender, session, job, timeout);
    }
    session.attached = job;
    job.dedicatedSession = session;
    job.pty.onData((data) => this.interactiveData(sender, session, data, job));
    job.pty.onExit(({ exitCode }) => {
      if (job.timer) clearTimeout(job.timer);
      if (job.status === "running") {
        job.status = "error";
        job.error = "SSH channel завершился без status marker";
        job.exit_code = exitCode;
        job.finished_at = Date.now() / 1000;
      }
      if (session.attached === job) session.attached = null;
    });
    this.emitSessionText(sender, session, job, `${job.command}\r\n`);
    this.armJob(job, timeout);
    return this.publicJob(job);
  }

  probeDedicated(session, parent) {
    if (!this.enableDedicated) return;
    const args = dedicatedSshArgs(parent.command, "", true);
    if (!args) { session.dedicated = "unavailable"; return; }
    session.dedicated = "checking";
    const spawn = this.spawnPty || require("node-pty").spawn;
    try {
      const probe = spawn(this.openSSH, args, { name: "fugu-ssh-probe", cwd: session.cwd, env: cleanEnvironment(session.cwd), useConpty: true, cols: 120, rows: 32 });
      probe.onData(() => {});
      probe.onExit(({ exitCode }) => {
        if (session.sshParent === parent) session.dedicated = exitCode === 0 ? "available" : "unavailable";
      });
    } catch {
      session.dedicated = "unavailable";
    }
  }

  armJob(job, timeout) {
    job.timer = setTimeout(() => {
      if (job.status !== "running") return;
      job.status = "timeout";
      job.error = "Команда остановлена по таймауту";
      this.kill(job);
    }, timeout * 1000);
    job.timer.unref?.();
  }

  emitSessionText(sender, session, job, value) {
    const safe = redactSecrets(value);
    session.output = (session.output + safe).slice(-MAX_OUTPUT);
    if (!sender.isDestroyed?.()) sender.send("terminal:session:event", { type: "data", data: safe, cwd: session.sshParent ? session.remoteCwd : session.cwd });
    if (job) this.append(job, plainTerminalText(safe));
  }

  interactiveData(sender, session, data, stream = session) {
    const job = session.attached || session.current || session.sshParent;
    let rest = String(stream.filter || "") + String(data);
    let output = "";
    while (rest) {
      const start = rest.indexOf(PROMPT_MARKER);
      if (start < 0) {
        let keep = 0;
        for (let size = Math.min(PROMPT_MARKER.length - 1, rest.length); size > 0; size -= 1) {
          if (PROMPT_MARKER.startsWith(rest.slice(-size))) { keep = size; break; }
        }
        output += rest.slice(0, rest.length - keep);
        stream.filter = keep ? rest.slice(-keep) : "";
        break;
      }
      output += rest.slice(0, start);
      const end = rest.indexOf("\x07", start);
      if (end < 0) {
        stream.filter = rest.slice(start);
        break;
      }
      const marker = rest.slice(start, end + 1);
      const attachedMatch = /^\x1b\]633;D;([a-f0-9]{32});(-?\d+);([^\x07]*)\x07$/.exec(marker);
      const localMatch = /^\x1b\]633;D;(-?\d+);([^\x07]*)\x07$/.exec(marker);
      if (attachedMatch) this.interactiveAttachedResult(sender, session, attachedMatch[1], Number(attachedMatch[2]), attachedMatch[3]);
      else if (localMatch && stream === session) this.interactivePrompt(sender, session, Number(localMatch[1]), localMatch[2]);
      rest = rest.slice(end + 1);
      stream.filter = "";
    }
    output = filterAttachedEcho(session, output);
    if (output) this.emitSessionText(sender, session, job, output);
  }

  interactiveAttachedResult(sender, session, nonce, exitCode, rawCwd) {
    const job = session.attached;
    if (!job || job.status !== "running" || job.nonce !== nonce) return;
    let decoded = "";
    try {
      decoded = Buffer.from(rawCwd, "base64").toString("utf8");
      if (!decoded || decoded.includes("\0") || decoded.length > 4096) throw new Error("cwd");
    } catch {
      job.status = "error";
      job.error = "SSH channel вернул некорректный cwd";
    }
    if (job.status === "running") {
      job.status = exitCode === 0 ? "done" : "error";
      session.remoteCwd = decoded;
      job.remote_cwd = decoded;
    }
    job.exit_code = exitCode;
    job.finished_at = Date.now() / 1000;
    if (job.timer) clearTimeout(job.timer);
    session.attached = null;
    session.ready = true;
    if (!sender.isDestroyed?.()) sender.send("terminal:session:event", { type: "prompt", cwd: session.remoteCwd, status: job.status, exit_code: exitCode, channel: job.channel });
  }

  interactivePrompt(sender, session, exitCode, rawCwd) {
    let decoded = rawCwd;
    try {
      decoded = session.shell === "powershell" ? Buffer.from(rawCwd, "base64").toString("utf8") : rawCwd;
      session.cwd = decoded;
    } catch {}
    session.ready = true;
    session.editing = false;
    const attached = session.attached;
    const windowsCwd = /^[A-Za-z]:\\|^\\\\/.test(decoded);
    if (attached && attached.status === "running" && windowsCwd) {
      const gracefulExit = /^(?:exit|logout)$/i.test(attached.command.trim());
      attached.status = gracefulExit && exitCode === 0 ? "done" : "error";
      attached.error = gracefulExit ? "" : "Родительская SSH-сессия завершена до ответа команды";
      attached.exit_code = exitCode;
      attached.finished_at = Date.now() / 1000;
      if (attached.timer) clearTimeout(attached.timer);
      session.attached = null;
    }
    const job = session.current;
    if (job && job.status === "running" && !(session.sshParent === job && !windowsCwd)) {
      job.status = exitCode === 0 ? "done" : "error";
      job.exit_code = exitCode;
      job.finished_at = Date.now() / 1000;
      if (job.timer) clearTimeout(job.timer);
      if (session.sshParent === job) session.sshParent = null;
      session.current = null;
    }
    const status = attached?.status || session.current?.status || "ready";
    if (!sender.isDestroyed?.()) sender.send("terminal:session:event", { type: "prompt", cwd: session.cwd, status, exit_code: exitCode });
  }

  sessionInput(sender, value) {
    const session = this.config(sender).interactive;
    if (!session || session.closed) throw new Error("Интерактивная сессия не запущена");
    const data = String(value || "");
    if (data.includes("\0")) throw new Error("NUL ввод запрещён");
    if (data.includes("\x03")) {
      session.awaiting = "";
      session.editing = false;
      const active = session.attached || session.current || session.sshParent;
      if (active) this.stop(sender, active.id);
      else session.pty.write("\x03");
      return;
    }
    if (session.attached) throw new Error("Дождитесь завершения команды агента; обычный ввод заблокирован во избежание смешения протокола");
    if (session.sshParent || (session.current && session.current.status === "running")) {
      session.awaiting = "";
      session.editing = false;
      if (data) session.pty.write(data);
      return;
    }
    const filtered = data.replace(/[\r\n]/g, "");
    if (filtered) {
      session.editing = true;
      session.pty.write(filtered);
    }
  }

  sessionSubmit(sender, command) {
    const session = this.config(sender).interactive;
    if (!session || session.closed) throw new Error("Интерактивная сессия не запущена");
    if (session.current || session.sshParent) throw new Error("Дождитесь завершения текущей команды");
    session.awaiting = String(command || "").trim();
    session.editing = false;
  }

  sessionCancel(sender) {
    const session = this.config(sender).interactive;
    if (!session || session.closed) return;
    session.awaiting = "";
    session.editing = false;
    session.pty.write("\x03");
  }

  sessionResize(sender, cols, rows) {
    const session = this.config(sender).interactive;
    if (!session || session.closed) return;
    session.cols = Math.max(20, Math.min(Number(cols) || 120, 300));
    session.rows = Math.max(5, Math.min(Number(rows) || 32, 120));
    session.pty.resize(session.cols, session.rows);
  }

  sessionClear(sender) {
    const state = this.config(sender);
    const session = state.interactive;
    if (session) session.output = "";
    for (const job of state.jobs.values()) {
      job.output = "";
      job.truncated = false;
    }
    if (!sender.isDestroyed?.()) sender.send("terminal:session:event", { type: "clear" });
  }

  sessionClose(sender) {
    const state = this.config(sender);
    const session = state.interactive;
    if (!session) return;
    session.closed = true;
    if (session.attached && session.attached.status === "running") {
      const attached = session.attached;
      attached.status = "cancelled";
      attached.error = "Сессия закрыта";
      attached.finished_at = Date.now() / 1000;
      session.attached = null;
      if (attached.channel === "dedicated") this.kill(attached);
      else if (attached.timer) clearTimeout(attached.timer);
    }
    if (session.current && session.current.status === "running") {
      session.current.status = "cancelled";
      session.current.error = "Сессия закрыта";
      session.current.finished_at = Date.now() / 1000;
      if (session.current.timer) clearTimeout(session.current.timer);
      session.current = null;
    }
    if (session.pty?.pid) this.killTree(session.pty.pid);
    try { session.pty?.kill(); } catch {}
    state.interactive = null;
  }

  append(job, data) {
    const safe = redactSecrets(data);
    const remaining = MAX_OUTPUT - job.output.length;
    if (remaining > 0) job.output += safe.slice(0, remaining);
    if (safe.length > remaining) job.truncated = true;
  }

  write(sender, id, value) {
    const job = this.config(sender).jobs.get(id);
    if (!job) throw new Error("Локальная команда не найдена");
    if (job.status !== "running" || !job.pty) throw new Error("Процесс не принимает ввод");
    const data = String(value ?? "");
    if (data.length > 64 * 1024 || data.includes("\0")) throw new Error("Ввод должен быть до 64 КиБ без NUL");
    job.pty.write(data);
    return { id: job.id, status: job.status };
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
    const state = this.config(sender);
    const job = state.jobs.get(id);
    if (!job) throw new Error("Локальная команда не найдена");
    if (job.status === "running") {
      job.status = "cancelled";
      job.error = "Остановлено пользователем";
      if (state.interactive?.current === job && state.interactive.attached) {
        const attached = state.interactive.attached;
        attached.status = "cancelled";
        attached.error = "Родительская SSH-сессия остановлена";
        attached.finished_at = Date.now() / 1000;
        state.interactive.attached = null;
        if (attached.channel === "dedicated") this.kill(attached);
        else if (attached.timer) clearTimeout(attached.timer);
      }
      this.kill(job);
    }
    return this.publicJob(job);
  }

  kill(job) {
    if (job.interactive) {
      if (job.interactive.attached === job) {
        job.interactive.attached = null;
        try { job.interactive.pty.write("\x03stty echo\n"); } catch {}
      } else {
        try { job.interactive.pty.write("\x03"); } catch {}
      }
      if (job.interactive.current === job) job.interactive.current = null;
      if (job.interactive.sshParent === job) {
        job.interactive.sshParent = null;
        job.interactive.dedicated = "unknown";
      }
      job.interactive.awaiting = "";
    } else {
      if (job.dedicatedSession?.attached === job) job.dedicatedSession.attached = null;
      if (job.pty?.pid) this.killTree(job.pty.pid);
      try { job.pty?.kill(); } catch {}
    }
    if (job.timer) clearTimeout(job.timer);
    job.finished_at = Date.now() / 1000;
  }

  publicJob(job) {
    const { pty, timer, interactive, dedicatedSession, nonce, ...out } = job;
    return { ...out, output: undefined };
  }
}

function registerTerminal(ipcMain, documents, dialog, clipboard) {
  const manager = new WindowsTerminal(documents);
  ipcMain.handle("terminal:capabilities", (event) => manager.capabilities(checked(event)));
  ipcMain.handle("terminal:configure", (event, value) => manager.configure(checked(event), value));
  ipcMain.handle("terminal:exec", (event, value) => manager.start(checked(event), value));
  ipcMain.handle("terminal:write", (event, id, value) => manager.write(checked(event), id, value));
  ipcMain.handle("terminal:read", (event, id, offset) => manager.read(checked(event), id, offset));
  ipcMain.handle("terminal:stop", (event, id) => manager.stop(checked(event), id));
  ipcMain.handle("terminal:jobs", (event) => manager.jobs(checked(event)));
  ipcMain.handle("terminal:session:start", (event, value) => manager.sessionStart(checked(event), value));
  ipcMain.handle("terminal:session:input", (event, value) => manager.sessionInput(checked(event), value));
  ipcMain.handle("terminal:session:submit", (event, value) => manager.sessionSubmit(checked(event), value));
  ipcMain.handle("terminal:session:cancel", (event) => manager.sessionCancel(checked(event)));
  ipcMain.handle("terminal:session:resize", (event, cols, rows) => manager.sessionResize(checked(event), cols, rows));
  ipcMain.handle("terminal:session:close", (event) => manager.sessionClose(checked(event)));
  ipcMain.handle("terminal:session:clear", (event) => manager.sessionClear(checked(event)));
  if (clipboard) {
    ipcMain.handle("terminal:clipboard:read", (event) => {
      checked(event);
      return clipboard.readText().slice(0, 1024 * 1024);
    });
    ipcMain.handle("terminal:clipboard:write", (event, value) => {
      checked(event);
      clipboard.writeText(String(value || "").slice(0, 1024 * 1024));
    });
  }
  ipcMain.handle("terminal:choose-root", async (event) => {
    checked(event);
    const result = await dialog.showOpenDialog({ properties: ["openDirectory", "createDirectory"] });
    return result.canceled ? null : result.filePaths[0] || null;
  });
  return manager;
}

module.exports = { WindowsTerminal, cleanEnvironment, commandRisk, inside, registerTerminal, stripAnsi };
