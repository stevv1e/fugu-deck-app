import { Platform } from "react-native";

import { FdSecure } from "fd-secure";

import type { DeviceTerminalJob, TerminalCapabilities, TerminalMode, TerminalStatus } from "@/core/terminal";
import { terminalJobAllowed } from "@/core/terminal";

export type LocalTerminalRead = {
  id: string;
  status: TerminalStatus;
  output: string;
  next_offset: number;
  error?: string;
  exit_code?: number | null;
  truncated?: boolean;
};

type DesktopTerminal = {
  terminalCapabilities(): Promise<TerminalCapabilities>;
  terminalConfigure(value: { deviceId: string; mode: TerminalMode; allowlist: string[]; root?: string }): Promise<TerminalCapabilities>;
  terminalChooseRoot(): Promise<string | null>;
  terminalExec(value: Record<string, unknown>): Promise<unknown>;
  terminalRead(id: string, offset: number): Promise<LocalTerminalRead>;
  terminalStop(id: string): Promise<unknown>;
  terminalJobs(): Promise<unknown[]>;
};

const desktop = () => (globalThis as typeof globalThis & { fuguDesktop?: Partial<DesktopTerminal> }).fuguDesktop;

export function localTerminalSupported(): boolean {
  if (Platform.OS === "android") return !!(FdSecure?.terminalConfigure && FdSecure.terminalStart && FdSecure.terminalRead && FdSecure.terminalStop);
  return Platform.OS === "web" && !!(desktop()?.terminalConfigure && desktop()?.terminalExec && desktop()?.terminalRead && desktop()?.terminalStop);
}

export async function configureLocalTerminal(deviceId: string, mode: TerminalMode, allowlist: string[], root?: string): Promise<TerminalCapabilities> {
  if (Platform.OS === "android") {
    if (!FdSecure?.terminalConfigure) throw new Error("Нужна новая сборка Android с app-private terminal");
    return await FdSecure.terminalConfigure({ deviceId, mode, allowlist }) as unknown as TerminalCapabilities;
  }
  const bridge = desktop();
  if (!bridge?.terminalConfigure) throw new Error("Локальный терминал доступен только в приложении Windows");
  return bridge.terminalConfigure({ deviceId, mode, allowlist, root });
}

export async function chooseLocalTerminalRoot(): Promise<string | null> {
  const bridge = desktop();
  if (!bridge?.terminalChooseRoot) return null;
  return bridge.terminalChooseRoot();
}

export async function startLocalTerminal(job: DeviceTerminalJob): Promise<void> {
  const { approval } = terminalJobAllowed(job, job.device_id);
  if (Platform.OS === "android") {
    if (!FdSecure?.terminalStart) throw new Error("Android terminal недоступен");
    FdSecure.terminalStart({
      id: job.id, deviceId: job.device_id, command: job.command, cwd: job.cwd,
      approval, timeoutSeconds: job.timeout_seconds,
    });
    return;
  }
  const bridge = desktop();
  if (!bridge?.terminalExec) throw new Error("Windows terminal недоступен");
  await bridge.terminalExec({
    id: job.id, device_id: job.device_id, command: job.command, cwd: job.cwd, shell: job.shell,
    risk: job.risk, approval, timeout_seconds: job.timeout_seconds,
  });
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
