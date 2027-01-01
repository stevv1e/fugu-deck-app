import assert from "node:assert/strict";
import { existsSync, readFileSync } from "node:fs";
import path from "node:path";
import test from "node:test";

import { clientCommands } from "../src/core/clientCommands";
import { clientPanelStorageKey, clientPanelTabs, nextClientPanelSize, normalizeClientPanelGeometry, normalizeClientPanelTab } from "../src/core/clientPanels";
import { DEFAULT_CLIENT_EXPERIENCE, normalizeClientExperience } from "../src/core/clientExperience";
import { applyLiveRunEvents, EMPTY_LIVE_RUN, liveRunLabel } from "../src/core/liveRun";
import type { RunEvent } from "../src/core/types";
import { clientMobileSection, clientMobileSectionPath, clientSection, clientSectionPath } from "../src/core/clientNavigation";
import { showMobileNavigation } from "../src/core/mobileNavigation";

test("Client 1.0 is the fresh-install default while explicit legacy and safe normalization remain", () => {
  assert.equal(DEFAULT_CLIENT_EXPERIENCE, "client1");
  assert.equal(normalizeClientExperience("client1"), "client1");
  for (const value of ["legacy", "broken", null, undefined, 1, true]) {
    assert.equal(normalizeClientExperience(value), "legacy");
  }
});

test("all 27 approved Client 1.0 areas keep real routes and command palette access", () => {
  const root = path.resolve(__dirname, "../..");
  const inventory = JSON.parse(readFileSync(path.join(root, "docs/client-1-0/inventory.json"), "utf8"));
  assert.equal(inventory.items.length, 27);
  const commands = clientCommands({ sid: "one", cluster: "c1", kind: "cluster", projectId: "general" });
  const covered = new Set(commands.flatMap((command) => command.areas));
  assert.equal(new Set(commands.map((command) => command.id)).size, commands.length);
  const app = path.join(root, "mobile/src/app");
  for (const item of inventory.items) {
    assert.ok(covered.has(item.id), `${item.id} is missing from client commands`);
    for (const route of item.routes) {
      const clean = route.split("?")[0];
      const relative = clean === "/" ? "index" : clean.replace(/^\//, "");
      assert.ok(existsSync(path.join(app, `${relative}.tsx`)) || existsSync(path.join(app, relative, "index.tsx")), `${item.id}: missing route ${route}`);
    }
  }
});

test("Client 1.0 navigation maps existing routes without losing their space", () => {
  assert.equal(clientSection("/s/one/chats"), "chats");
  assert.equal(clientSection("/s/one/c/chat"), "chats");
  assert.equal(clientSection("/s/one/tasks"), "activity");
  assert.equal(clientSection("/s/one/results"), "results");
  assert.equal(clientSection("/s/one/workspace"), "workspace");
  assert.equal(clientSection("/s/one/terminal"), "workspace");
  assert.equal(clientSection("/s/one/prefs", "agents"), "permissions");
  assert.equal(clientSection("/s/one/prefs", "repos"), "projects");
  assert.equal(clientSection("/keys/c1"), "connections");
  assert.equal(clientSection("/modules"), "modules");
  assert.equal(clientSection("/settings"), "settings");
  assert.equal(clientSection("/"), "home");

  assert.equal(clientSectionPath("chats", { sid: "one" }), "/s/one/chats");
  assert.equal(clientSectionPath("activity", { sid: "one" }), "/s/one/tasks");
  assert.equal(clientSectionPath("results", { sid: "one" }), "/s/one/results");
  assert.equal(clientSectionPath("workspace", { sid: "one" }), "/s/one/workspace");
  assert.equal(clientSectionPath("models", { sid: "one" }), "/s/one/prefs?tab=models");
  assert.equal(clientSectionPath("servers", { sid: "one", cluster: "c1" }), "/servers/c1");
  assert.equal(clientSectionPath("connections", { sid: "one", cluster: "c1" }), "/keys/c1");
  assert.equal(clientSectionPath("permissions", { sid: "one", kind: "team" }), "/team/one");
  assert.equal(clientSectionPath("usage", { sid: "one" }), "/s/one/usage");
});

test("Client 1.0 mobile tabs separate tasks and keep models in the complete more menu", () => {
  assert.equal(clientMobileSection("/s/one/chats"), "chats");
  assert.equal(clientMobileSection("/s/one/tasks"), "tasks");
  assert.equal(clientMobileSection("/s/one/p/general"), "projects");
  assert.equal(clientMobileSection("/s/one/workspace"), "projects");
  assert.equal(clientMobileSection("/s/one/results"), "more");
  assert.equal(clientMobileSection("/s/one/prefs", "models"), "more");
  assert.equal(clientMobileSection("/keys/c1"), "more");
  assert.equal(clientMobileSection("/settings"), "more");

  assert.equal(clientMobileSectionPath("chats", "one"), "/s/one/chats");
  assert.equal(clientMobileSectionPath("projects", "one"), "/s/one");
  assert.equal(clientMobileSectionPath("tasks", "one"), "/s/one/tasks");
  assert.equal(clientMobileSectionPath("chats"), "/");
});

test("full-screen conversation, terminal and results keep bottom navigation out of the way", () => {
  assert.equal(showMobileNavigation("/s/one/c/chat"), false);
  assert.equal(showMobileNavigation("/s/one/terminal"), false);
  assert.equal(showMobileNavigation("/s/one/results"), false);
  assert.equal(showMobileNavigation("/s/one/chats"), true);
  assert.equal(showMobileNavigation("/s/one/tasks"), true);
});

test("conversation panels hide unavailable repository tabs and preserve terminal/results", () => {
  assert.deepEqual(clientPanelTabs(false).map((item) => item.id), ["result", "terminal", "log"]);
  assert.deepEqual(clientPanelTabs(true).map((item) => item.id), ["result", "diff", "files", "ci", "terminal", "log"]);
  assert.equal(normalizeClientPanelTab("diff", false), "result");
  assert.equal(normalizeClientPanelTab("terminal", false), "terminal");
  assert.equal(normalizeClientPanelTab("unknown", true), "result");
});

test("dock geometry migrates legacy position, validates sizes and cycles both orientations", () => {
  assert.deepEqual(normalizeClientPanelGeometry("bottom"), { position: "bottom", size: 380 });
  assert.deepEqual(normalizeClientPanelGeometry({ position: "right", size: 500 }), { position: "right", size: 500 });
  assert.deepEqual(normalizeClientPanelGeometry({ position: "bottom", size: 500 }), { position: "bottom", size: 380 });
  assert.deepEqual(normalizeClientPanelGeometry(null), { position: "right", size: 400 });
  assert.equal(nextClientPanelSize("right", 400), 500);
  assert.equal(nextClientPanelSize("right", 500), 320);
  assert.equal(nextClientPanelSize("bottom", 380), 480);
  assert.equal(clientPanelStorageKey("space", "chat"), "fd:client1-panel:space:chat");
});

test("live run events expose actual model, tokens and accumulated cost immutably", () => {
  const events: RunEvent[] = [
    { seq: 0, type: "start", model: "sakana:fugu-max-v2.0" },
    { seq: 1, type: "usage", cost_usd: 0.0012, prompt_tokens: 100, completion_tokens: 20 },
    { seq: 2, type: "scenario_stage", stage: "review", model: "kimi:k3" },
    { seq: 3, type: "usage", cost_usd: 0.0023, prompt_tokens: 30, completion_tokens: 10 },
  ];
  const result = applyLiveRunEvents(EMPTY_LIVE_RUN, events);
  assert.equal(result.model, "kimi:k3");
  assert.equal(result.tokens, 160);
  assert.ok(Math.abs(result.costUsd - 0.0035) < 1e-9);
  assert.match(liveRunLabel(result), /160/);
  assert.match(liveRunLabel(result), /\$0\.0035/);
  assert.deepEqual(EMPTY_LIVE_RUN, { model: "", costUsd: 0, tokens: 0 });
});
