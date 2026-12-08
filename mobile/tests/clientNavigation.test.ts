import assert from "node:assert/strict";
import test from "node:test";

import { normalizeClientExperience } from "../src/core/clientExperience";
import { clientMobileSection, clientMobileSectionPath, clientSection, clientSectionPath } from "../src/core/clientNavigation";
import { showMobileNavigation } from "../src/core/mobileNavigation";

test("client experience is opt-in and unknown stored values fall back safely", () => {
  assert.equal(normalizeClientExperience("client1"), "client1");
  for (const value of ["legacy", "broken", null, undefined, 1, true]) {
    assert.equal(normalizeClientExperience(value), "legacy");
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
