import { Platform } from "react-native";

import { FdSecure } from "fd-secure";

import type { DeviceTerminalJob, TerminalCapabilities, TerminalMode, TerminalStatus } from "@/core/terminal";
import { terminalJobAllowed } from "@/core/terminal";

export type LocalTerminalRead = {
  id: string;
  status: TerminalStatus;
  output: string;
  next_offset: number;
  channel?: "local" | "attached" | "dedicated";
  remote_cwd?: string;
  error?: string;
  exit_code?: number | null;
  truncated?: boolean;
};

export type InteractiveTerminalEvent = {
  type: "data" | "prompt" | "exit" | "clear";
  data?: string;
  cwd?: string;
  status?: string;
  exit_code?: number;
};

type DesktopTerminal = {
  terminalCapabilities(): Promise<TerminalCapabilities>;
  terminalConfigure(value: { deviceId: string; mode: TerminalMode; allowlist: string[]; root?: string; manualSignature: boolean; agentSignature: boolean }): Promise<TerminalCapabilities>;
  terminalChooseRoot(): Promise<string | null>;
  terminalExec(value: Record<string, unknown>): Promise<unknown>;
  terminalWrite(id: string, value: string): Promise<unknown>;
  terminalRead(id: string, offset: number): Promise<LocalTerminalRead>;
  terminalStop(id: string): Promise<unknown>;
  terminalJobs(): Promise<unknown[]>;
  terminalSessionStart(value: { shell: "powershell" | "cmd"; device_id: string }): Promise<{ shell: string; cwd: string; ready: boolean; snapshot?: string }>;
  terminalSessionInput(value: string): Promise<void>;
  terminalSessionSubmit(value: string): Promise<void>;
  terminalSessionCancel(): Promise<void>;
  terminalSessionResize(cols: number, rows: number): Promise<void>;
  terminalSessionClose(): Promise<void>;
  terminalSessionClear(): Promise<void>;
  terminalClipboardRead(): Promise<string>;
  terminalClipboardWrite(value: string): Promise<void>;
  onTerminalSession(callback: (event: InteractiveTerminalEvent) => void): () => void;
};

const desktop = () => (globalThis as typeof globalThis & { fuguDesktop?: Partial<DesktopTerminal> }).fuguDesktop;

export function localTerminalSupported(): boolean {
  if (Platform.OS === "android") return !!(FdSecure?.terminalConfigure && FdSecure.terminalStart && FdSecure.terminalRead && FdSecure.terminalStop);
  return Platform.OS === "web" && !!(desktop()?.terminalConfigure && desktop()?.terminalExec && desktop()?.terminalRead && desktop()?.terminalStop);
}

export function interactiveTerminalSupported(): boolean {
  const bridge = desktop();
  return Platform.OS === "web" && !!(bridge?.terminalSessionStart && bridge.terminalSessionInput && bridge.terminalSessionSubmit &&
    bridge.terminalSessionResize && bridge.terminalSessionClose && bridge.onTerminalSession);
}

export async function configureLocalTerminal(deviceId: string, mode: TerminalMode, allowlist: string[], root: string | undefined, manualSignature: boolean, agentSignature = true): Promise<TerminalCapabilities> {
  if (Platform.OS === "android") {
    if (!FdSecure?.terminalConfigure) throw new Error("Нужна новая сборка Android с app-private terminal");
    return await FdSecure.terminalConfigure({ deviceId, mode, allowlist, manualSignature, agentSignature }) as unknown as TerminalCapabilities;
  }
  const bridge = desktop();
  if (!bridge?.terminalConfigure) throw new Error("Локальный терминал доступен только в приложении Windows");
  return bridge.terminalConfigure({ deviceId, mode, allowlist, root, manualSignature, agentSignature });
}

export async function chooseLocalTerminalRoot(): Promise<string | null> {
  const bridge = desktop();
  if (!bridge?.terminalChooseRoot) return null;
  return bridge.terminalChooseRoot();
}

export async function startLocalTerminal(job: DeviceTerminalJob, allowUnsignedManual = false, allowUnsignedAgent = false): Promise<void> {
  const { approval } = terminalJobAllowed(job, job.device_id, allowUnsignedManual, allowUnsignedAgent);
  if (Platform.OS === "android") {
    if (job.attach_job_id) throw new Error("Прикрепление к SSH-сессии поддерживается только на Windows");
    if (!FdSecure?.terminalStart) throw new Error("Android terminal недоступен");
    FdSecure.terminalStart({
      id: job.id, deviceId: job.device_id, command: job.command, cwd: job.cwd,
      approval, timeoutSeconds: job.timeout_seconds, origin: job.origin,
    });
    return;
  }
  const bridge = desktop();
  if (!bridge?.terminalExec) throw new Error("Windows terminal недоступен");
  await bridge.terminalExec({
    id: job.id, device_id: job.device_id, command: job.command, cwd: job.cwd, shell: job.shell,
    risk: job.risk, approval, timeout_seconds: job.timeout_seconds, origin: job.origin, attach_job_id: job.attach_job_id || "",
    allow_unsigned_manual: allowUnsignedManual, allow_unsigned_agent: allowUnsignedAgent,
  });
}

export async function writeLocalTerminal(id: string, value: string, pressEnter = true): Promise<void> {
  const data = value + (pressEnter ? "\n" : "");
  if (Platform.OS === "android") {
    if (!FdSecure?.terminalWrite) throw new Error("Нужна новая сборка Android с интерактивным вводом");
    await FdSecure.terminalWrite(id, data);
    return;
  }
  const bridge = desktop();
  if (!bridge?.terminalWrite) throw new Error("Нужна новая сборка Windows с интерактивным вводом");
  await bridge.terminalWrite(id, pressEnter ? value + "\r" : value);
}

export async function readLocalTerminal(id: string, offset: number): Promise<LocalTerminalRead> {
  if (Platform.OS === "android") {
    if (!FdSecure?.terminalRead) throw new Error("Android terminal недоступен");
    const value = await FdSecure.terminalRead(id, offset);
    return { ...value, output: value.output || "", next_offset: value.next_offset ?? offset, status: value.status };
  }
  const bridge = desktop();
  if (!bridge?.terminalRead) throw new Error("Windows terminal недоступен");
  return bridge.terminalRead(id, offset);
}

export async function stopLocalTerminal(id: string): Promise<void> {
  if (Platform.OS === "android") {
    await FdSecure?.terminalStop?.(id);
    return;
  }
  await desktop()?.terminalStop?.(id);
}

export async function startInteractiveTerminal(shell: "powershell" | "cmd", deviceId: string): Promise<{ shell: string; cwd: string; ready: boolean; snapshot?: string }> {
  const bridge = desktop();
  if (!bridge?.terminalSessionStart) throw new Error("Интерактивный терминал доступен только в новом приложении Windows");
  return bridge.terminalSessionStart({ shell, device_id: deviceId });
}

export async function writeInteractiveTerminal(value: string): Promise<void> {
  const bridge = desktop();
  if (!bridge?.terminalSessionInput) throw new Error("Интерактивный терминал недоступен");
  await bridge.terminalSessionInput(value);
}

export async function submitInteractiveTerminal(value: string): Promise<void> {
  const bridge = desktop();
  if (!bridge?.terminalSessionSubmit) throw new Error("Интерактивный терминал недоступен");
  await bridge.terminalSessionSubmit(value);
}

export async function cancelInteractiveTerminal(): Promise<void> {
  await desktop()?.terminalSessionCancel?.();
}

export async function resizeInteractiveTerminal(cols: number, rows: number): Promise<void> {
  await desktop()?.terminalSessionResize?.(cols, rows);
}

export async function closeInteractiveTerminal(): Promise<void> {
  await desktop()?.terminalSessionClose?.();
}

export async function clearInteractiveTerminal(): Promise<void> {
  await desktop()?.terminalSessionClear?.();
}

export async function readTerminalClipboard(): Promise<string> {
  const bridge = desktop();
  if (!bridge?.terminalClipboardRead) throw new Error("Буфер обмена доступен только в новом приложении Windows");
  return bridge.terminalClipboardRead();
}

export async function writeTerminalClipboard(value: string): Promise<void> {
  const bridge = desktop();
  if (!bridge?.terminalClipboardWrite) throw new Error("Буфер обмена доступен только в новом приложении Windows");
  await bridge.terminalClipboardWrite(value);
}

export function onInteractiveTerminal(callback: (event: InteractiveTerminalEvent) => void): () => void {
  const bridge = desktop();
  if (!bridge?.onTerminalSession) throw new Error("Интерактивный терминал недоступен");
  return bridge.onTerminalSession(callback);
}
