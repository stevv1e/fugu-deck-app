const assert = require("node:assert/strict");
const { test } = require("node:test");
const { signingConfiguration } = require("./configure-signing");

test("unsigned validation build is explicit and release requires an explicit policy", () => {
  assert.deepEqual(signingConfiguration({}), { windowsPublisher: "", allowUnsigned: false });
  assert.throws(() => signingConfiguration({ DECK_REQUIRE_AUTHENTICODE: "true" }), /WIN_CSC_LINK/);
  assert.deepEqual(signingConfiguration({ DECK_REQUIRE_AUTHENTICODE: "true", DECK_ALLOW_UNSIGNED_WINDOWS: "true" }), { windowsPublisher: "", allowUnsigned: true });
});

test("signed build pins the publisher and rejects incomplete configuration", () => {
  const publisher = "CN=Fugu Deck, O=Fugu Deck";
  assert.deepEqual(signingConfiguration({ WIN_CSC_LINK: "base64-pfx", DECK_WINDOWS_PUBLISHER: publisher }), { windowsPublisher: publisher, allowUnsigned: false });
  assert.throws(() => signingConfiguration({ WIN_CSC_LINK: "base64-pfx" }), /DECK_WINDOWS_PUBLISHER/);
  assert.throws(() => signingConfiguration({ WIN_CSC_LINK: "base64-pfx", DECK_WINDOWS_PUBLISHER: "x".repeat(513) }), /слишком длинный/);
});
