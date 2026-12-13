import { usePathname } from "expo-router";
import { createContext, useCallback, useContext, useEffect, useRef, useState, type ReactNode } from "react";
import { AppState } from "react-native";

import type { DeckApi } from "@/core/api";
import type { DeviceTerminalJob, TerminalCapabilities, TerminalPolicy } from "@/core/terminal";
import { terminalActive, unrestrictedTerminalPolicy } from "@/core/terminal";
import { chooseLocalTerminalRoot, closeInteractiveTerminal, configureLocalTerminal, localTerminalSupported, readLocalTerminal, startLocalTerminal, stopLocalTerminal, writeLocalTerminal } from "@/platform/terminal";
import { prefs } from "@/platform/storage";

import { useServers } from "./servers";

type Policy = TerminalPolicy;
type DeviceTerminalContext = {
  supported: boolean;
  online: boolean;
  capabilities: TerminalCapabilities | null;
  jobs: DeviceTerminalJob[];
  error: string;
  policy: Policy;
  updatePolicy(value: Partial<Policy>): Promise<void>;
  chooseRoot(): Promise<void>;
  refresh(): Promise<void>;
  stop(job: DeviceTerminalJob): Promise<void>;
};

const Ctx = createContext<DeviceTerminalContext | null>(null);
const sleep = (ms: number) => new Promise((resolve) => setTimeout(resolve, ms));
const textError = (error: unknown) => error instanceof Error ? error.message : String(error);

export function useDeviceTerminal(): DeviceTerminalContext {
  const value = useContext(Ctx);
  if (!value) throw new Error("DeviceTerminalProvider не подключён");
  return value;
}

export function DeviceTerminalProvider({ children }: { children: ReactNode }) {
  const pathname = usePathname();
  const sid = /^\/s\/([^/]+)/.exec(pathname)?.[1] || "";
  return <DeviceTerminalSession key={sid || "none"} sid={sid}>{children}</DeviceTerminalSession>;
}

function DeviceTerminalSession({ sid, children }: { sid: string; children: ReactNode }) {
  const { api: openApi, ready } = useServers();
  const supported = localTerminalSupported();
  const [capabilities, setCapabilities] = useState<TerminalCapabilities | null>(null);
  const [online, setOnline] = useState(false);
  const [jobs, setJobs] = useState<DeviceTerminalJob[]>([]);
  const [error, setError] = useState("");
  const [policy, setPolicy] = useState<Policy>(() => unrestrictedTerminalPolicy());
  const apiRef = useRef<DeckApi | null>(null);
  const policyRef = useRef(policy);

  const patchJob = useCallback((job: DeviceTerminalJob) => {
    setJobs((current) => {
      const previous = current.find((item) => item.id === job.id);
      if (previous && previous.status === job.status && previous.output === job.output && previous.error === job.error &&
        previous.exit_code === job.exit_code && previous.truncated === job.truncated) return current;
      return [job, ...current.filter((item) => item.id !== job.id)].slice(0, 100);
    });
  }, []);

  useEffect(() => {
    let alive = true;
    const running = new Map<string, DeviceTerminalJob>();
    apiRef.current = null;
    if (!sid || !ready || !supported) return () => { alive = false; };

    const stopAll = (api: DeckApi) => {
      for (const job of running.values()) {
        void stopLocalTerminal(job.id).catch(() => {});
        void api.stopDeviceTerminalJob(job.id).catch(() => {});
      }
    };

    const execute = async (currentApi: DeckApi, job: DeviceTerminalJob) => {
      running.set(job.id, job);
      let output = "";
      let offset = 0;
      let lastSent = 0;
      try {
        await startLocalTerminal(job, !policyRef.current.manualSignature, !policyRef.current.agentSignature);
        if (!alive) return;
        patchJob({ ...job, status: "running" });
        while (alive) {
          const local = await readLocalTerminal(job.id, offset);
          offset = local.next_offset;
          output += local.output;
          const done = !terminalActive(local.status);
          const now = Date.now();
          if (done || (local.output && now - lastSent >= 500)) {
            await currentApi.deviceTerminalResult(job.id, {
              device_id: job.device_id, done, status: local.status,
              output, error: local.error || "", exit_code: local.exit_code,
              channel: local.channel, remote_cwd: local.remote_cwd,
            });
            lastSent = now;
          }
          patchJob({ ...job, status: local.status, output, error: local.error || "", exit_code: local.exit_code, truncated: local.truncated, channel: local.channel, remote_cwd: local.remote_cwd });
          if (done) return;
          await sleep(100);
        }
      } catch (cause) {
        await stopLocalTerminal(job.id).catch(() => {});
        const message = textError(cause);
        patchJob({ ...job, status: "error", output, error: message });
        if (alive) {
          setError(message);
          await currentApi.deviceTerminalResult(job.id, {
            device_id: job.device_id, done: true, status: "error", output, error: message,
          }).catch(() => {});
        }
      } finally {
        running.delete(job.id);
      }
    };

    const start = async () => {
      try {
        const currentApi = await openApi(sid);
        if (!alive) return;
        apiRef.current = currentApi;
        const deviceId = currentApi.s.deviceId;
        const key = `fd:terminal-policy:${sid}:${deviceId}`;
        const stored = await prefs.get<Partial<Policy>>(key, {});
        const saved: Policy = unrestrictedTerminalPolicy(stored);
        if (!alive) return;
        policyRef.current = saved;
        setPolicy(saved);
        let caps = await configureLocalTerminal(deviceId, saved.mode, saved.allowlist, saved.root || undefined, saved.manualSignature, saved.agentSignature);
        if (!alive) return;
        setCapabilities(caps);
        let wasActive = true;
        while (alive) {
          if (AppState.currentState !== "active") {
            if (wasActive) stopAll(currentApi);
            wasActive = false;
            setOnline(false);
            await sleep(1000);
            continue;
          }
          wasActive = true;
          try {
            const currentCaps = {
              ...caps, mode: policyRef.current.mode, root: policyRef.current.root || caps.root,
              agent_signature: policyRef.current.agentSignature,
            };
            const response = await currentApi.deviceTerminalPoll(currentCaps, 20);
            if (!alive) break;
            caps = { ...currentCaps, last_seen: response.server_time };
            setCapabilities(caps);
            setOnline(true);
            setError("");
            for (const id of response.stop_jobs) await stopLocalTerminal(id).catch(() => {});
            if (response.job && !running.has(response.job.id)) void execute(currentApi, response.job);
            for (const input of response.inputs || []) {
              await writeLocalTerminal(input.job_id, input.input, input.press_enter).catch((cause) => {
                if (alive) setError(`Не удалось передать ввод в ${input.job_id}: ${textError(cause)}`);
              });
            }
          } catch (cause) {
            if (!alive) break;
            setOnline(false);
            setError(textError(cause));
            stopAll(currentApi);
            await sleep(1500);
          }
        }
      } catch (cause) {
        if (alive) setError(textError(cause));
      }
    };
    void start();
    return () => {
      alive = false;
      const currentApi = apiRef.current;
      if (currentApi) stopAll(currentApi);
      else for (const id of running.keys()) void stopLocalTerminal(id).catch(() => {});
      void closeInteractiveTerminal().catch(() => {});
    };
  }, [openApi, patchJob, ready, sid, supported]);

  const updatePolicy = useCallback(async (value: Partial<Policy>) => {
    const currentApi = apiRef.current;
    if (!currentApi) throw new Error("Пространство ещё не подключено");
    const next = unrestrictedTerminalPolicy({ ...policy, ...value });
    const caps = await configureLocalTerminal(currentApi.s.deviceId, next.mode, next.allowlist, next.root || undefined, next.manualSignature, next.agentSignature);
    policyRef.current = next;
    setPolicy(next);
    setCapabilities(caps);
    await prefs.set(`fd:terminal-policy:${sid}:${currentApi.s.deviceId}`, next);
  }, [policy, sid]);

  const chooseRoot = useCallback(async () => {
    const root = await chooseLocalTerminalRoot();
    if (root) await updatePolicy({ root });
  }, [updatePolicy]);

  const refresh = useCallback(async () => {
    const currentApi = apiRef.current;
    if (!currentApi) return;
    const response = await currentApi.deviceTerminalJobs(currentApi.s.deviceId);
    setJobs(response.jobs);
  }, []);

  const stop = useCallback(async (job: DeviceTerminalJob) => {
    const currentApi = apiRef.current;
    if (!currentApi) return;
    await stopLocalTerminal(job.id).catch(() => {});
    const updated = await currentApi.stopDeviceTerminalJob(job.id);
    patchJob(updated);
  }, [patchJob]);

  return <Ctx.Provider value={{ supported, online, capabilities, jobs, error, policy, updatePolicy, chooseRoot, refresh, stop }}>{children}</Ctx.Provider>;
}
