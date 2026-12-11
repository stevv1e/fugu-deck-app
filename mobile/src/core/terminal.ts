import { fromUtf8, unb64 } from "./bytes";
import { argsHash } from "./crypto";

export type TerminalMode = "read" | "workspace" | "allowlist" | "extended";
export type TerminalRisk = "read" | "write" | "dangerous";
export type TerminalStatus = "queued" | "running" | "done" | "error" | "cancelled" | "timeout" | "unknown";
export type TerminalCapabilities = {
  device_id: string;
  platform: "windows" | "android";
  shells: ("powershell" | "cmd" | "sh")[];
  mode: TerminalMode;
  root: string;
  agent_signature: boolean;
  last_seen?: number;
};
export type TerminalPolicy = {
  mode: TerminalMode;
  root: string;
  allowlist: string[];
  manualSignature: boolean;
  agentSignature: boolean;
};

export function unrestrictedTerminalPolicy(value: Partial<TerminalPolicy> = {}): TerminalPolicy {
  return { mode: "extended", root: value.root || "", allowlist: [], manualSignature: false, agentSignature: false };
}
export type DeviceTerminalJob = {
  id: string;
  device_id: string;
  conversation_id?: string;
  run_id?: string;
  command: string;
  cwd: string;
  shell: "powershell" | "cmd" | "sh";
  risk: TerminalRisk;
  timeout_seconds: number;
  status: TerminalStatus;
  origin: "agent" | "manual";
  attach_job_id?: string;
  channel?: "local" | "attached" | "dedicated";
  remote_cwd?: string;
  args?: Record<string, unknown>;
  approval?: string;
  output?: string;
  error?: string;
  exit_code?: number | null;
  truncated?: boolean;
  created_at?: number;
  updated_at?: number;
  started_at?: number | null;
  finished_at?: number | null;
};

const READ_COMMAND = /^(?:pwd|cd|ls|dir|cat|type|head|tail|grep|find|findstr|echo|printf|stat|wc|date|whoami|hostname|uname|which|where|ps|df|du|ipconfig|systeminfo|env|printenv|Get-Location|Get-ChildItem|Get-Content|Get-Process|Get-Service|Get-ComputerInfo|Select-String|Test-Path|Resolve-Path|git\s+(?:status|diff|log|show|branch|remote|rev-parse))(?:\s|$)/i;
const DANGER_COMMAND = /(?:^|[\s;|&])(?:rm|del|erase|rmdir|rd|format|mkfs(?:\.[\w-]+)?|shutdown|reboot|diskpart|bcdedit|takeown|icacls|Remove-Item|Remove-AppxPackage|Stop-Computer|Restart-Computer|Stop-Process|Clear-Disk|Initialize-Disk|Set-ExecutionPolicy|reg\s+(?:add|delete)|net\s+(?:user|localgroup)|cipher\s+\/w)(?:\s|$)|git\s+(?:reset\s+--hard|clean\s+-[^\r\n]*f|push\s+[^\r\n]*--force)/i;
const COMPOSITION = /(?:>>?|&&|\|\||;|`\s*\r?\n|\|\s*(?:Out-File|Set-Content|Add-Content|Tee-Object)\b)/i;

export function terminalCommandRisk(value: unknown): TerminalRisk {
  if (typeof value !== "string" || !value.trim() || value.length > 4000 || value.includes("\0")) throw new Error("Команда должна быть до 4000 знаков без NUL");
  const command = value.trim();
  if (DANGER_COMMAND.test(command)) return "dangerous";
  return READ_COMMAND.test(command) && !COMPOSITION.test(command) ? "read" : "write";
}

function approvalAction(proof: string): Record<string, unknown> | null {
  try {
    if (proof.startsWith("{")) {
      const value = JSON.parse(proof);
      return value.action && typeof value.action === "object" ? value.action : null;
    }
    const parts = proof.split(".");
    if (parts.length !== 3) return null;
    const value = JSON.parse(fromUtf8(unb64(parts[1])));
    return value && typeof value === "object" ? value : null;
  } catch {
    return null;
  }
}

/** Устройство повторно проверяет риск и привязку подписи к тем аргументам, которые видел человек. */
export function terminalJobAllowed(job: DeviceTerminalJob, deviceId: string, allowUnsignedManual = false, allowUnsignedAgent = false): { risk: TerminalRisk; approval: string } {
  if (job.device_id !== deviceId) throw new Error("Команда предназначена другому устройству");
  const risk = terminalCommandRisk(job.command);
  if (risk === "read") return { risk, approval: "" };
  if (job.origin === "manual" && allowUnsignedManual) return { risk, approval: "" };
  if (job.origin === "agent" && allowUnsignedAgent) return { risk, approval: "" };
  const approval = job.approval || "";
  const action = approvalAction(approval);
  const signedHash = action?.type === "tool_approve" ? action.args_sha256 : action?.type === "approve_tool" ? action.args_sha256 : null;
  const sameFields = !!job.args && job.args.command === job.command && job.args.device_id === job.device_id &&
    (job.args.cwd ?? "") === job.cwd && (job.args.shell === undefined || job.args.shell === job.shell) &&
    (job.args.timeout_seconds === undefined || job.args.timeout_seconds === job.timeout_seconds);
  if (!sameFields || action?.tool !== "terminal_exec" || signedHash !== argsHash(job.args)) {
    throw new Error("Подпись не соответствует команде, устройству или рабочей папке");
  }
  return { risk, approval };
}

export const terminalActive = (status: TerminalStatus) => status === "queued" || status === "running";

export function terminalCommandTimeout(command: string): number {
  return /^ssh(?:\.exe)?(?:\s|$)/i.test(command.trim()) ? 3600 : 120;
}
