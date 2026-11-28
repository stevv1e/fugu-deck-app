import assert from "node:assert/strict";
import { test } from "node:test";

import {
  applyLocalModuleChanges,
  createModuleSyncVault,
  decryptModuleSync,
  encryptModuleSync,
  mergeModuleSnapshots,
  newLocalModuleSync,
  resolveModuleSyncConflict,
  snapshotModules,
  unwrapModuleSyncKey,
  wrapModuleSyncKey,
  type LocalModuleSyncState,
  type ModuleSyncSnapshot,
} from "../src/core/moduleSync";
import { draftFromTemplate, draftModule } from "../src/core/moduleStudio";
import type { InstalledModule } from "../src/core/modules";

function installed(id = "local-panel"): InstalledModule {
  const module = { ...draftModule(draftFromTemplate("panel")), commit: "a".repeat(40), repository: "https://github.com/acme/modules", path: "modules/panel" };
  return id === module.manifest.id ? module : { ...module, manifest: { ...module.manifest, id, name: id } };
}

const snapshot = (state: LocalModuleSyncState): ModuleSyncSnapshot => ({ format: "fugu-module-sync/1", entries: state.entries });

test("independent offline module changes and deletions merge without last-write-wins", () => {
  const first = installed();
  const second = installed("second-panel");
  let a = newLocalModuleSync([first]);
  let b = newLocalModuleSync([]);
  b = { ...b, entries: mergeModuleSnapshots(snapshot(b), snapshot(a)).entries, pending: [] };
  const disabled = { ...first, enabled: false };
  a = applyLocalModuleChanges(a, [first], [first, second]);
  b = applyLocalModuleChanges(b, [first], [disabled]);
  const merged = mergeModuleSnapshots(snapshot(a), snapshot(b));
  assert.equal(merged.conflicts.length, 0);
  const modules = snapshotModules({ format: "fugu-module-sync/1", entries: merged.entries });
  assert.deepEqual(modules.map((item) => item.manifest.id), ["local-panel", "second-panel"]);
  assert.equal(modules[0].enabled, false);
  assert.equal(a.pending.length, 2, "bootstrap and offline install stay queued until upload");

  const withoutSecond = modules.filter((item) => item.manifest.id !== second.manifest.id);
  a = applyLocalModuleChanges({ ...a, entries: merged.entries }, modules, withoutSecond);
  const deleted = mergeModuleSnapshots(snapshot(a), snapshot(b));
  assert.equal(deleted.entries["second-panel"].module, null, "deletion is a versioned tombstone");
});

test("concurrent edits stop at an explicit conflict and resolution dominates both versions", () => {
  const original = installed();
  let a = newLocalModuleSync([original]);
  let b = newLocalModuleSync([original]);
  const local = { ...original, enabled: false };
  a = applyLocalModuleChanges(a, [original], [local]);
  b = applyLocalModuleChanges(b, [original], []);
  const conflicted = mergeModuleSnapshots(snapshot(a), snapshot(b));
  assert.equal(conflicted.conflicts.length, 1);
  assert.deepEqual(conflicted.entries[original.manifest.id].module, local, "local value is retained while waiting for user");
  b = { ...b, entries: conflicted.entries, conflicts: conflicted.conflicts };
  const resolved = resolveModuleSyncConflict(b, original.manifest.id, "remote");
  assert.equal(resolved.entries[original.manifest.id].module, null);
  assert.equal(resolved.conflicts.length, 0);
  assert.equal(resolved.pending.length > 0, true);
  const after = mergeModuleSnapshots(snapshot(resolved), snapshot(a));
  assert.equal(after.conflicts.length, 0);
  assert.equal(after.entries[original.manifest.id].module, null);
});

test("equal concurrent payloads converge clocks instead of reporting a false conflict", () => {
  const original = installed();
  const a = newLocalModuleSync([original]);
  const b = newLocalModuleSync([original]);
  const merged = mergeModuleSnapshots(snapshot(a), snapshot(b));
  assert.equal(merged.conflicts.length, 0);
  assert.deepEqual(Object.keys(merged.entries[original.manifest.id].clock).sort(), [a.deviceId, b.deviceId].sort());
});

test("E2EE v2 reuses vault key across snapshots and supports passphrase rewrap", async () => {
  const passphrase = "correct horse battery staple";
  const { key, wrap } = await createModuleSyncVault(passphrase);
  const state = newLocalModuleSync([installed()]);
  const first = await encryptModuleSync(snapshot(state), key, wrap);
  assert.ok(!first.includes("local-panel"));
  assert.ok(!first.includes("github.com/acme"));
  assert.deepEqual(snapshotModules(decryptModuleSync(first, key))[0].manifest, installed().manifest);
  const second = await encryptModuleSync(snapshot(state), key, wrap);
  assert.notEqual(first, second, "fresh nonce for every revision");
  assert.deepEqual(decryptModuleSync(second, key), decryptModuleSync(first, key));
  await assert.rejects(unwrapModuleSyncKey(wrap, "wrong password"), /Неверная парольная/);
  const rewrapped = { ...await wrapModuleSyncKey(key, "new correct horse"), vault: wrap.vault };
  assert.deepEqual(await unwrapModuleSyncKey(rewrapped, "new correct horse"), key);
  assert.deepEqual(decryptModuleSync(await encryptModuleSync(snapshot(state), key, rewrapped), key), snapshot(state));
  const damaged = JSON.parse(first);
  damaged.data = damaged.data.slice(0, -4) + (damaged.data.endsWith("AAAA") ? "BBBB" : "AAAA");
  assert.throws(() => decryptModuleSync(JSON.stringify(damaged), key), /Не удалось расшифровать/);
});
