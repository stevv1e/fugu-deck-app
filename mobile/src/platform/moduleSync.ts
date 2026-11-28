import { b64, unb64 } from "@/core/bytes";
import { decryptBackup } from "@/core/backup";
import type { InstalledModule } from "@/core/modules";
import {
  applyLocalModuleChanges,
  createModuleSyncVault,
  decryptModuleSync,
  emptySyncSnapshot,
  encryptModuleSync,
  mergeModuleSnapshots,
  moduleSyncKeyWrap,
  newLocalModuleSync,
  resolveModuleSyncConflict,
  snapshotModules,
  unwrapModuleSyncKey,
  wrapModuleSyncKey,
  type LocalModuleSyncState,
  type ModuleSyncConflict,
  type ModuleSyncSnapshot,
} from "@/core/moduleSync";
import type { ServerRecord } from "@/core/types";
import { prefs, secrets } from "@/platform/storage";

export type ModuleSyncTransport = {
  sync(): Promise<{ data: string; updated_at: number; revision?: number }>;
  putSync(data: string, baseUpdatedAt: number | null, baseRevision?: number | null): Promise<{ updated_at: number; revision?: number }>;
};
export type ModuleSyncServer = Pick<ServerRecord, "id" | "name" | "device">;
export type ModuleSyncResult = {
  serverId: string;
  installed: InstalledModule[];
  conflicts: ModuleSyncConflict[];
  revision: number;
  pending: number;
};

const locks = new Map<string, Promise<unknown>>();
const accountId = (server: ModuleSyncServer) => `${server.id}:${server.device!.user.id}`;
const stateKey = (server: ModuleSyncServer) => `fd:module-sync:${accountId(server)}`;
const secretKey = (server: ModuleSyncServer, vault: string) => `fd.module-sync.${server.id}.${server.device!.user.id}.${vault}`;
const revisionOf = (record: { revision?: number }) => Number.isSafeInteger(record.revision) ? Number(record.revision) : 0;

async function locked<T>(key: string, action: () => Promise<T>): Promise<T> {
  const previous = locks.get(key) || Promise.resolve();
  const run = previous.catch(() => {}).then(action);
  const tail = run.catch(() => {});
  locks.set(key, tail);
  try { return await run; }
  finally { if (locks.get(key) === tail) locks.delete(key); }
}

export async function moduleSyncState(server: ModuleSyncServer): Promise<LocalModuleSyncState | null> {
  if (!server.device) return null;
  const state = await prefs.get<LocalModuleSyncState | null>(stateKey(server), null);
  return state?.format === "fugu-module-sync-state/1" && state.deviceId && state.keyWrap ? state : null;
}

async function saveState(server: ModuleSyncServer, state: LocalModuleSyncState): Promise<void> {
  await prefs.set(stateKey(server), state);
}

async function storedKey(server: ModuleSyncServer, state: LocalModuleSyncState): Promise<Uint8Array> {
  const value = await secrets.get(secretKey(server, state.keyWrap!.vault));
  if (!value) throw new Error("Синхронизация заблокирована: введите парольную фразу на экране модулей");
  const key = unb64(value);
  if (key.length !== 32) throw new Error("Локальный ключ синхронизации повреждён");
  return key;
}

function isV2(text: string): boolean {
  try { return JSON.parse(text)?.format === "fugu-e2ee/2"; }
  catch { return false; }
}

function legacySnapshot(modules: InstalledModule[]): ModuleSyncSnapshot {
  return {
    format: "fugu-module-sync/1",
    entries: Object.fromEntries(modules.map((module) => [module.manifest.id, { module, clock: { legacy: 1 } }])),
  };
}

function withRemoteModules(state: LocalModuleSyncState, installed: InstalledModule[]): LocalModuleSyncState {
  return applyLocalModuleChanges(state, snapshotModules({ format: "fugu-module-sync/1", entries: state.entries }), installed);
}

async function flushUnlocked(
  server: ModuleSyncServer,
  api: ModuleSyncTransport,
  legacy?: { record: { data: string; updated_at: number; revision?: number }; snapshot: ModuleSyncSnapshot },
): Promise<ModuleSyncResult> {
  let state = (await moduleSyncState(server))!;
  if (!state.auto) throw new Error("Автоматическая синхронизация выключена");
  const key = await storedKey(server, state);
  let remote = legacy?.record || await api.sync();
  let legacyState = legacy?.snapshot || null;

  for (let attempt = 0; attempt < 4; attempt += 1) {
    let remoteSnapshot = emptySyncSnapshot();
    let remoteWrap = state.keyWrap!;
    if (remote.data) {
      if (legacyState) remoteSnapshot = legacyState;
      else if (isV2(remote.data)) {
        remoteWrap = moduleSyncKeyWrap(remote.data);
        if (remoteWrap.vault !== state.keyWrap!.vault) throw new Error("Серверный конверт создан заново. Разблокируйте синхронизацию парольной фразой.");
        remoteSnapshot = decryptModuleSync(remote.data, key);
      } else throw new Error("Старый серверный снимок нужно один раз разблокировать парольной фразой");
    }
    const merged = mergeModuleSnapshots({ format: "fugu-module-sync/1", entries: state.entries }, remoteSnapshot);
    state = { ...state, entries: merged.entries, conflicts: merged.conflicts, keyWrap: remoteWrap, remoteRevision: revisionOf(remote) };
    const installed = snapshotModules({ format: "fugu-module-sync/1", entries: merged.entries });
    if (merged.conflicts.length) {
      await saveState(server, state);
      return { serverId: server.id, installed, conflicts: merged.conflicts, revision: revisionOf(remote), pending: state.pending.length };
    }
    const shouldUpload = state.pending.length > 0 || !remote.data || !!legacyState;
    if (!shouldUpload) {
      await saveState(server, state);
      return { serverId: server.id, installed, conflicts: [], revision: revisionOf(remote), pending: 0 };
    }
    const data = await encryptModuleSync({ format: "fugu-module-sync/1", entries: merged.entries }, key, state.keyWrap!);
    try {
      const put = await api.putSync(data, remote.data ? remote.updated_at : null, remote.data ? revisionOf(remote) : 0);
      const revision = Number.isSafeInteger(put.revision) ? Number(put.revision) : revisionOf(remote) + 1;
      state = { ...state, pending: [], conflicts: [], remoteRevision: revision };
      await saveState(server, state);
      return { serverId: server.id, installed, conflicts: [], revision, pending: 0 };
    } catch (error) {
      if ((error as { status?: number })?.status !== 409 || attempt === 3) throw error;
      remote = await api.sync();
      legacyState = null;
    }
  }
  throw new Error("Не удалось объединить одновременные изменения");
}

export async function enableModuleSync(
  server: ModuleSyncServer,
  api: ModuleSyncTransport,
  installed: InstalledModule[],
  passphrase: string,
): Promise<ModuleSyncResult> {
  if (!server.device) throw new Error("Сначала войдите на сервер");
  return locked(accountId(server), async () => {
    const existing = await moduleSyncState(server);
    let state = existing || newLocalModuleSync(installed);
    if (existing) state = withRemoteModules(existing, installed);
    const remote = await api.sync();
    let key: Uint8Array;
    let legacy: { record: typeof remote; snapshot: ModuleSyncSnapshot } | undefined;
    if (remote.data && isV2(remote.data)) {
      const wrap = moduleSyncKeyWrap(remote.data);
      key = await unwrapModuleSyncKey(wrap, passphrase);
      state = { ...state, keyWrap: wrap };
    } else if (remote.data) {
      const modules = await decryptBackup(remote.data, passphrase);
      const vault = await createModuleSyncVault(passphrase);
      key = vault.key;
      state = { ...state, keyWrap: vault.wrap };
      legacy = { record: remote, snapshot: legacySnapshot(modules) };
    } else if (state.keyWrap) {
      key = await unwrapModuleSyncKey(state.keyWrap, passphrase);
    } else {
      const vault = await createModuleSyncVault(passphrase);
      key = vault.key;
      state = { ...state, keyWrap: vault.wrap };
    }
    state = { ...state, auto: true };
    await saveState(server, state);
    await secrets.set(secretKey(server, state.keyWrap!.vault), b64(key));
    return flushUnlocked(server, api, legacy);
  });
}

export async function disableModuleSync(server: ModuleSyncServer): Promise<void> {
  if (!server.device) return;
  return locked(accountId(server), async () => {
    const state = await moduleSyncState(server);
    if (!state) return;
    await saveState(server, { ...state, auto: false });
    await secrets.del(secretKey(server, state.keyWrap!.vault)).catch(() => {});
  });
}

export async function unlockModuleSync(
  server: ModuleSyncServer,
  api: ModuleSyncTransport,
  installed: InstalledModule[],
  passphrase: string,
): Promise<ModuleSyncResult> {
  return enableModuleSync(server, api, installed, passphrase);
}

export async function changeModuleSyncPassphrase(
  server: ModuleSyncServer,
  api: ModuleSyncTransport,
  newPassphrase: string,
): Promise<ModuleSyncResult> {
  if (!server.device) throw new Error("Сначала войдите на сервер");
  return locked(accountId(server), async () => {
    let state = await moduleSyncState(server);
    if (!state?.auto) throw new Error("Сначала включите синхронизацию");
    const key = await storedKey(server, state);
    const wrapped = await wrapModuleSyncKey(key, newPassphrase);
    const wrap = { ...wrapped, vault: state.keyWrap!.vault };
    state = { ...state, keyWrap: wrap, pending: [...state.pending, { id: `${state.deviceId}-${state.counter + 1}`, moduleId: "" }] };
    await saveState(server, state);
    return flushUnlocked(server, api);
  });
}

export async function queueModuleChanges(
  servers: ModuleSyncServer[],
  previous: InstalledModule[],
  next: InstalledModule[],
): Promise<void> {
  for (const server of servers) {
    if (!server.device) continue;
    await locked(accountId(server), async () => {
      const state = await moduleSyncState(server);
      if (!state?.auto) return;
      await saveState(server, applyLocalModuleChanges(state, previous, next));
    });
  }
}

export async function flushModuleSync(
  server: ModuleSyncServer,
  api: ModuleSyncTransport,
  installed?: InstalledModule[],
): Promise<ModuleSyncResult> {
  if (!server.device) throw new Error("Сначала войдите на сервер");
  return locked(accountId(server), async () => {
    if (installed) {
      const state = await moduleSyncState(server);
      if (state?.auto) await saveState(server, withRemoteModules(state, installed));
    }
    return flushUnlocked(server, api);
  });
}

export async function resolveModuleSyncChoice(
  server: ModuleSyncServer,
  api: ModuleSyncTransport,
  moduleId: string,
  choice: "local" | "remote",
): Promise<ModuleSyncResult> {
  if (!server.device) throw new Error("Сначала войдите на сервер");
  return locked(accountId(server), async () => {
    const state = await moduleSyncState(server);
    if (!state) throw new Error("Синхронизация не настроена");
    await saveState(server, resolveModuleSyncConflict(state, moduleId, choice));
    return flushUnlocked(server, api);
  });
}
