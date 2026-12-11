const crypto = require("node:crypto");

const NONCE_PATTERN = /^[a-f0-9]{32}$/;
const SSH_OPTION_WITH_VALUE = new Set(["-B", "-b", "-c", "-D", "-E", "-e", "-F", "-I", "-i", "-J", "-L", "-l", "-m", "-O", "-o", "-P", "-p", "-Q", "-R", "-S", "-W", "-w"]);

function newNonce() {
  return crypto.randomBytes(16).toString("hex");
}

function posixQuote(value) {
  return `'${String(value).replace(/'/g, `'\\''`)}'`;
}

function marker(nonce) {
  if (!NONCE_PATTERN.test(nonce)) throw new Error("Некорректный terminal nonce");
  return String.raw`__fugu_rc=$?; __fugu_cwd=$(pwd -P | base64 -w0); printf '\033]633;D;${nonce};%s;%s;\a' "$__fugu_rc" "$__fugu_cwd"`;
}

function attachedSequence(command, nonce, remoteCwd = "") {
  const cd = remoteCwd ? `cd -- ${posixQuote(remoteCwd)} || exit $?\n` : "";
  return `stty -echo\n(\nexport GIT_PAGER=cat PAGER=cat GIT_TERMINAL_PROMPT=0\n${cd}trap ${posixQuote(marker(nonce))} EXIT\n${command}\n)\nstty echo\r`;
}

function dedicatedSequence(command, nonce, remoteCwd = "") {
  const cd = remoteCwd ? `cd -- ${posixQuote(remoteCwd)} || exit $?\n` : "";
  return `export GIT_PAGER=cat PAGER=cat GIT_TERMINAL_PROMPT=0\n${cd}trap ${posixQuote(marker(nonce))} EXIT\n${command}`;
}

function commandArgs(value) {
  const args = [];
  let current = "";
  let quote = "";
  for (let index = 0; index < value.length; index += 1) {
    const char = value[index];
    if (quote) {
      if (char === quote) quote = "";
      else if (char === "\\" && value[index + 1] === quote) {
        current += quote;
        index += 1;
      } else current += char;
    } else if (char === "'" || char === '"') quote = char;
    else if (/\s/.test(char)) {
      if (current) { args.push(current); current = ""; }
    } else current += char;
  }
  if (quote) throw new Error("Не завершены кавычки SSH-команды");
  if (current) args.push(current);
  return args;
}

function sshTarget(command) {
  const args = commandArgs(command);
  if (!args.length || !/^ssh(?:\.exe)?$/i.test(args[0])) return null;
  for (let index = 1; index < args.length; index += 1) {
    const arg = args[index];
    if (arg === "--") return index + 1 < args.length ? args.slice(1, index + 2) : null;
    if (arg.startsWith("-")) {
      if (SSH_OPTION_WITH_VALUE.has(arg)) index += 1;
      continue;
    }
    return args.slice(1, index + 1);
  }
  return null;
}

function dedicatedSshArgs(parentCommand, script, probe = false) {
  const target = sshTarget(parentCommand);
  if (!target) return null;
  const base = ["-o", "BatchMode=yes", "-o", "NumberOfPasswordPrompts=0", "-o", "ConnectTimeout=8", ...target];
  if (probe) return [...base, "exit"];
  return [...base.slice(0, -1), "-T", base.at(-1), script];
}

function redactSecrets(value) {
  return String(value)
    .replace(/-----BEGIN [^-]+PRIVATE KEY-----[\s\S]*?-----END [^-]+PRIVATE KEY-----/g, "[PRIVATE KEY REDACTED]")
    .replace(/\b(Bearer[ \t]+)[A-Za-z0-9._~+/=-]{8,}/gi, "$1[REDACTED]")
    .replace(/\b((?:password|passwd|passphrase|token|secret|api[_-]?key|authorization)[ \t]*[:=][ \t]*)([^\s,;]+)/gi, "$1[REDACTED]")
    .replace(/\b((?:password|passwd|passphrase)[ \t]+)([^\s,;]+)/gi, "$1[REDACTED]")
    .replace(/\b(?:AKIA|ASIA)[A-Z0-9]{16}\b/g, "[AWS KEY REDACTED]")
    .replace(/\b(?:ghp|github_pat|sk|sk-ant|xoxb|xoxp|xoxa|xoxr|xoxs)[-_A-Za-z0-9]{12,}\b/g, "[TOKEN REDACTED]")
    .replace(/\bAIza[A-Za-z0-9_-]{20,}\b/g, "[GOOGLE KEY REDACTED]");
}

function plainTerminalText(value) {
  const text = String(value)
    .replace(/\x1b\]633;D;[^\x07]*\x07/g, "")
    .replace(/\x1b\[[0-?]*[ -/]*[@-~]/g, "")
    .replace(/\x1b\][^\x07]*(?:\x07|\x1b\\)/g, "");
  let output = "";
  for (const char of text) {
    if (char === "\x08") output = output.slice(0, -1);
    else if (char !== "\r" && char !== "\x07" && char !== "\0") output += char;
  }
  return output;
}

module.exports = { newNonce, posixQuote, attachedSequence, dedicatedSequence, commandArgs, sshTarget, dedicatedSshArgs, redactSecrets, plainTerminalText };
