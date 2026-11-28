import { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState, type ReactNode } from "react";
import { AppState } from "react-native";

import type { InstalledModule } from "@/core/modules";
import type { LocalModuleSyncState } from "@/core/moduleSync";
import type { ServerRecord } from "@/core/types";
import {
  changeModuleSyncPassphrase,
  disableModuleSync,
  enableModuleSync,
  flushModuleSync,
  moduleSyncState,
  queueModuleChanges,
  resolveModuleSyncChoice,
  type ModuleSyncResult,
} from "@/platform/moduleSync";
import { prefs } from "@/platform/storage";
import { useServers } from "@/state/servers";

const STORE = "fd:installed-modules";

type Status = { state: LocalModuleSyncState | null; result?: ModuleSyncResult; error?: string; updatedAt: number };
type Context = {
  ready: boolean;
  installed: InstalledModule[] | null;
  statuses: Record<string, Status>;
  saveLocal(items: InstalledModule[]): Promise<void>;
  refresh(): Promise<void>;
  enable(server: ServerRecord, passphrase: string): Promise<ModuleSyncResult>;
  disable(server: ServerRecord): Promise<void>;
  changePassphrase(server: ServerRecord, passphrase: string): Promise<ModuleSyncResult>;
  syncNow(server: ServerRecord): Promise<ModuleSyncResult>;
  resolve(server: ServerRecord, moduleId: string, choice: "local" | "remote"): Promise<ModuleSyncResult>;
};

const ModuleSyncContext = createContext<Context | null>(null);

export function useModuleSync(): Context {
  const value = useContext(ModuleSyncContext);
  if (!value) throw new Error("ModuleSyncProvider не подключён");
  return value;
}

export function ModuleSyncProvider({ children }: { children: ReactNode }) {
  const { ready: serversReady, servers, api } = useServers();
  const [ready, setReady] = useState(false);
  const [installed, setInstalled] = useState<InstalledModule[] | null>(null);
  const [statuses, setStatuses] = useState<Record<string, Status>>({});
  const current = useRef<InstalledModule[]>([]);
  const running = useRef(false);
  const connected = useMemo(() => servers.filter((server) => server.device), [servers]);

  useEffect(() => {
    void prefs.get<InstalledModule[]>(STORE, []).then((items) => {
      current.current = items;
      setInstalled(items);
      setReady(true);
    });
  }, []);

  const applySynced = useCallback((items: InstalledModule[]) => {
    current.current = items;
    setInstalled(items);
    void prefs.set(STORE, items);
  }, []);

  const refresh = useCallback(async () => {
    if (!ready || !serversReady || running.current) return;
    running.current = true;
    try {
      const initial = await Promise.all(connected.map(async (server) => [server.id, {
        state: await moduleSyncState(server), updatedAt: Date.now(),
      }] as const));
      setStatuses(Object.fromEntries(initial));
      for (const server of connected) {
        const state = await moduleSyncState(server);
        if (!state?.auto) continue;
        try {
          const result = await flushModuleSync(server, await api(server.id), current.current);
          applySynced(result.installed);
          const syncedState = await moduleSyncState(server);
          setStatuses((all) => ({ ...all, [server.id]: { state: syncedState, result, updatedAt: Date.now() } }));
        } catch (error) {
          setStatuses((all) => ({ ...all, [server.id]: {
            state, error: error instanceof Error ? error.message : String(error), updatedAt: Date.now(),
          } }));
        }
      }
    } finally {
      running.current = false;
    }
  }, [api, applySynced, connected, ready, serversReady]);

  useEffect(() => {
    if (!ready || !serversReady) return;
    void refresh();
    const timer = setInterval(() => { void refresh(); }, 45_000);
    const subscription = AppState.addEventListener("change", (state) => { if (state === "active") void refresh(); });
    return () => { clearInterval(timer); subscription.remove(); };
  }, [ready, refresh, serversReady]);

  const saveLocal = useCallback(async (items: InstalledModule[]) => {
    const previous = current.current;
    current.current = items;
    setInstalled(items);
    await prefs.set(STORE, items);
    await queueModuleChanges(connected, previous, items);
    void refresh();
  }, [connected, refresh]);

  const finish = useCallback(async (result: ModuleSyncResult) => {
    applySynced(result.installed);
    const server = connected.find((item) => item.id === result.serverId);
    const state = server ? await moduleSyncState(server) : null;
    setStatuses((all) => ({ ...all, [result.serverId]: { state, result, updatedAt: Date.now() } }));
    return result;
  }, [applySynced, connected]);

  const enable = useCallback(async (server: ServerRecord, passphrase: string) =>
    finish(await enableModuleSync(server, await api(server.id), current.current, passphrase)), [api, finish]);
  const changePassphrase = useCallback(async (server: ServerRecord, passphrase: string) =>
    finish(await changeModuleSyncPassphrase(server, await api(server.id), passphrase)), [api, finish]);
  const syncNow = useCallback(async (server: ServerRecord) =>
    finish(await flushModuleSync(server, await api(server.id), current.current)), [api, finish]);
  const resolve = useCallback(async (server: ServerRecord, moduleId: string, choice: "local" | "remote") =>
    finish(await resolveModuleSyncChoice(server, await api(server.id), moduleId, choice)), [api, finish]);
  const disable = useCallback(async (server: ServerRecord) => {
    await disableModuleSync(server);
    const state = await moduleSyncState(server);
    setStatuses((all) => ({ ...all, [server.id]: { state, updatedAt: Date.now() } }));
  }, []);

  const value = useMemo(() => ({
    ready, installed, statuses, saveLocal, refresh, enable, disable, changePassphrase, syncNow, resolve,
  }), [ready, installed, statuses, saveLocal, refresh, enable, disable, changePassphrase, syncNow, resolve]);
  return <ModuleSyncContext.Provider value={value}>{children}</ModuleSyncContext.Provider>;
}
