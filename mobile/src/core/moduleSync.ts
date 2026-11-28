import { xchacha20poly1305 } from "@noble/ciphers/chacha.js";
import { pbkdf2Async } from "@noble/hashes/pbkdf2.js";
import { sha256 } from "@noble/hashes/sha2.js";

import { b64, fromUtf8, randomBytes, randomId, unb64, utf8 } from "@/core/bytes";
import { validateModules } from "@/core/backup";
import type { InstalledModule } from "@/core/modules";

const MAX_ENVELOPE = 8_000_000;
const ROUNDS = 200_000;

export type SyncClock = Record<string, number>;
export type ModuleSyncEntry = { module: InstalledModule | null; clock: SyncClock };
export type ModuleSyncSnapshot = { format: "fugu-module-sync/1"; entries: Record<string, ModuleSyncEntry> };
export type ModuleSyncConflict = { moduleId: string; local: ModuleSyncEntry; remote: ModuleSyncEntry };
export type SyncKeyWrap = { vault: string; salt: string; nonce: string; data: string };
export type PendingModuleChange = { id: string; moduleId: string };
export type LocalModuleSyncState = {
  format: "fugu-module-sync-state/1";
  auto: boolean;
  deviceId: string;
  counter: number;
  entries: Record<string, ModuleSyncEntry>;
  pending: PendingModuleChange[];
  remoteRevision: number;
  keyWrap: SyncKeyWrap | null;
  conflicts: ModuleSyncConflict[];
};

type EnvelopeV2 = {
  format: "fugu-e2ee/2";
  kdf: "PBKDF2-SHA256-200000";
  cipher: "XChaCha20-Poly1305";
  vault: string;
  salt: string;
  wrapped_nonce: string;
  wrapped_key: string;
  nonce: string;
  data: string;
};

const cloneEntries = (entries: Record<string, ModuleSyncEntry>) => Object.fromEntries(
  Object.entries(entries).map(([id, entry]) => [id, { module: entry.module, clock: { ...entry.clock } }]),
);
const sameModule = (a: InstalledModule | null, b: InstalledModule | null) => JSON.stringify(a) === JSON.stringify(b);
const unionClock = (a: SyncClock, b: SyncClock): SyncClock => Object.fromEntries(
  [...new Set([...Object.keys(a), ...Object.keys(b)])].map((id) => [id, Math.max(a[id] || 0, b[id] || 0)]),
);

function compareClock(a: SyncClock, b: SyncClock): -1 | 0 | 1 | 2 {
  const keys = new Set([...Object.keys(a), ...Object.keys(b)]);
  let greater = false;
  let less = false;
  for (const id of keys) {
    if ((a[id] || 0) > (b[id] || 0)) greater = true;
    if ((a[id] || 0) < (b[id] || 0)) less = true;
  }
  return greater && less ? 2 : greater ? 1 : less ? -1 : 0;
}

export function emptySyncSnapshot(): ModuleSyncSnapshot {
  return { format: "fugu-module-sync/1", entries: {} };
}

export function snapshotModules(snapshot: ModuleSyncSnapshot): InstalledModule[] {
  return Object.values(snapshot.entries).flatMap((entry) => entry.module ? [entry.module] : [])
    .sort((a, b) => a.manifest.id.localeCompare(b.manifest.id));
}

export function parseModuleSyncSnapshot(value: unknown): ModuleSyncSnapshot {
  if ((value as any)?.format !== "fugu-module-sync/1" || typeof (value as any).entries !== "object" || Array.isArray((value as any).entries)) {
    throw new Error("Неподдерживаемый снимок синхронизации");
  }
  const rawEntries = Object.entries((value as any).entries as Record<string, any>);
  if (rawEntries.length > 100) throw new Error("В синхронизации больше 100 модулей");
  const entries: Record<string, ModuleSyncEntry> = {};
  for (const [id, entry] of rawEntries) {
    if (!entry || typeof entry.clock !== "object" || Array.isArray(entry.clock)) throw new Error("Повреждена версия модуля");
    const clock: SyncClock = {};
    for (const [device, counter] of Object.entries(entry.clock)) {
      if (!/^[A-Za-z0-9_-]{4,40}$/.test(device) || !Number.isSafeInteger(counter) || (counter as number) < 1) throw new Error("Повреждены часы синхронизации");
      clock[device] = counter as number;
    }
    if (!Object.keys(clock).length) throw new Error("Пустая версия модуля");
    if (entry.module === null) {
      if (!/^[a-z0-9][a-z0-9._-]{1,99}$/.test(id)) throw new Error("Некорректный ID удалённого модуля");
      entries[id] = { module: null, clock };
    } else {
      const module = validateModules([entry.module])[0];
      if (module.manifest.id !== id) throw new Error("ID модуля не совпадает с записью синхронизации");
      entries[id] = { module, clock };
    }
  }
  return { format: "fugu-module-sync/1", entries };
}

export function newLocalModuleSync(modules: InstalledModule[]): LocalModuleSyncState {
  const state: LocalModuleSyncState = {
    format: "fugu-module-sync-state/1", auto: false, deviceId: randomId(12), counter: 0,
    entries: {}, pending: [], remoteRevision: 0, keyWrap: null, conflicts: [],
  };
  const changed = applyLocalModuleChanges(state, [], modules);
  if (!changed.pending.length) changed.pending.push({ id: randomId(12), moduleId: "" });
  return changed;
}

export function applyLocalModuleChanges(
  state: LocalModuleSyncState,
  previous: InstalledModule[],
  next: InstalledModule[],
): LocalModuleSyncState {
  const validPrevious = validateModules(previous);
  const validNext = validateModules(next);
  const before = new Map(validPrevious.map((item) => [item.manifest.id, item]));
  const after = new Map(validNext.map((item) => [item.manifest.id, item]));
  const out: LocalModuleSyncState = { ...state, entries: cloneEntries(state.entries), pending: [...state.pending], conflicts: [...state.conflicts] };
  for (const id of new Set([...before.keys(), ...after.keys()])) {
    const oldModule = before.get(id) || null;
    const newModule = after.get(id) || null;
    if (sameModule(oldModule, newModule)) continue;
    out.counter += 1;
    const oldClock = out.entries[id]?.clock || {};
    out.entries[id] = { module: newModule, clock: { ...oldClock, [out.deviceId]: out.counter } };
    out.pending.push({ id: randomId(12), moduleId: id });
  }
  return out;
}

export function mergeModuleSnapshots(
  local: ModuleSyncSnapshot,
  remote: ModuleSyncSnapshot,
): { entries: Record<string, ModuleSyncEntry>; conflicts: ModuleSyncConflict[] } {
  const entries: Record<string, ModuleSyncEntry> = {};
  const conflicts: ModuleSyncConflict[] = [];
  for (const id of new Set([...Object.keys(local.entries), ...Object.keys(remote.entries)])) {
    const a = local.entries[id];
    const b = remote.entries[id];
    if (!a) { entries[id] = b; continue; }
    if (!b) { entries[id] = a; continue; }
    const relation = compareClock(a.clock, b.clock);
    if (relation === 1) entries[id] = a;
    else if (relation === -1) entries[id] = b;
    else if (sameModule(a.module, b.module)) entries[id] = { module: a.module, clock: unionClock(a.clock, b.clock) };
    else {
      entries[id] = a;
      conflicts.push({ moduleId: id, local: a, remote: b });
    }
  }
  return { entries, conflicts };
}

export function resolveModuleSyncConflict(
  state: LocalModuleSyncState,
  moduleId: string,
  choice: "local" | "remote",
): LocalModuleSyncState {
  const conflict = state.conflicts.find((item) => item.moduleId === moduleId);
  if (!conflict) throw new Error("Конфликт уже разрешён");
  const selected = choice === "remote" ? conflict.remote : conflict.local;
  const counter = state.counter + 1;
  return {
    ...state,
    counter,
    entries: {
      ...state.entries,
      [moduleId]: {
        module: selected.module,
        clock: { ...unionClock(conflict.local.clock, conflict.remote.clock), [state.deviceId]: counter },
      },
    },
    pending: [...state.pending, { id: randomId(12), moduleId }],
    conflicts: state.conflicts.filter((item) => item.moduleId !== moduleId),
  };
}

async function deriveKey(passphrase: string, salt: Uint8Array): Promise<Uint8Array> {
  if (passphrase.length < 10) throw new Error("Парольная фраза должна содержать не меньше 10 символов");
  return pbkdf2Async(sha256, utf8(passphrase), salt, { c: ROUNDS, dkLen: 32 });
}

export async function wrapModuleSyncKey(key: Uint8Array, passphrase: string): Promise<SyncKeyWrap> {
  if (key.length !== 32) throw new Error("Некорректный ключ синхронизации");
  const salt = randomBytes(16);
  const nonce = randomBytes(24);
  const wrappingKey = await deriveKey(passphrase, salt);
  return { vault: randomId(12), salt: b64(salt), nonce: b64(nonce), data: b64(xchacha20poly1305(wrappingKey, nonce).encrypt(key)) };
}

export async function createModuleSyncVault(passphrase: string): Promise<{ key: Uint8Array; wrap: SyncKeyWrap }> {
  const key = randomBytes(32);
  return { key, wrap: await wrapModuleSyncKey(key, passphrase) };
}

export async function unwrapModuleSyncKey(wrap: SyncKeyWrap, passphrase: string): Promise<Uint8Array> {
  try {
    const salt = unb64(wrap.salt);
    const nonce = unb64(wrap.nonce);
    if (salt.length !== 16 || nonce.length !== 24 || !/^[A-Za-z0-9_-]{4,40}$/.test(wrap.vault)) throw new Error("bad wrap");
    const key = xchacha20poly1305(await deriveKey(passphrase, salt), nonce).decrypt(unb64(wrap.data));
    if (key.length !== 32) throw new Error("bad key");
    return key;
  } catch (error) {
    if (error instanceof Error && error.message.includes("Парольная")) throw error;
    throw new Error("Неверная парольная фраза или повреждённый ключ синхронизации");
  }
}

export async function encryptModuleSync(snapshot: ModuleSyncSnapshot, key: Uint8Array, wrap: SyncKeyWrap): Promise<string> {
  const plain = utf8(JSON.stringify(parseModuleSyncSnapshot(snapshot)));
  if (plain.length > MAX_ENVELOPE) throw new Error("Синхронизация больше 8 МБ");
  const nonce = randomBytes(24);
  const envelope: EnvelopeV2 = {
    format: "fugu-e2ee/2", kdf: "PBKDF2-SHA256-200000", cipher: "XChaCha20-Poly1305",
    vault: wrap.vault, salt: wrap.salt, wrapped_nonce: wrap.nonce, wrapped_key: wrap.data,
    nonce: b64(nonce), data: b64(xchacha20poly1305(key, nonce).encrypt(plain)),
  };
  const text = JSON.stringify(envelope);
  if (utf8(text).length > MAX_ENVELOPE) throw new Error("Зашифрованная синхронизация больше 8 МБ");
  return text;
}

export function moduleSyncKeyWrap(text: string): SyncKeyWrap {
  const value = JSON.parse(text) as EnvelopeV2;
  if (value.format !== "fugu-e2ee/2" || value.kdf !== "PBKDF2-SHA256-200000" || value.cipher !== "XChaCha20-Poly1305") {
    throw new Error("Нужен конверт fugu-e2ee/2");
  }
  return { vault: value.vault, salt: value.salt, nonce: value.wrapped_nonce, data: value.wrapped_key };
}

export function decryptModuleSync(text: string, key: Uint8Array): ModuleSyncSnapshot {
  if (utf8(text).length > MAX_ENVELOPE) throw new Error("Синхронизация больше 8 МБ");
  try {
    const envelope = JSON.parse(text) as EnvelopeV2;
    moduleSyncKeyWrap(text);
    const nonce = unb64(envelope.nonce);
    if (nonce.length !== 24) throw new Error("bad nonce");
    return parseModuleSyncSnapshot(JSON.parse(fromUtf8(xchacha20poly1305(key, nonce).decrypt(unb64(envelope.data)))));
  } catch {
    throw new Error("Не удалось расшифровать снимок синхронизации");
  }
}
