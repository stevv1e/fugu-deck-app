const assert = require("node:assert/strict");
const { test } = require("node:test");
const { registerSecrets } = require("./secrets");

function fixture(available = true) {
  const handlers = new Map();
  const ipcMain = { handle: (name, fn) => handlers.set(name, fn) };
  const safeStorage = {
    isEncryptionAvailable: () => available,
    encryptString: (value) => Buffer.from(`encrypted:${value}`),
    decryptString: (value) => {
      const text = value.toString();
      if (!text.startsWith("encrypted:")) throw new Error("bad ciphertext");
      return text.slice(10);
    },
  };
  registerSecrets(ipcMain, safeStorage);
  const event = { senderFrame: { url: "fugu-app://bundle/" }, sender: { getURL: () => "fugu-app://bundle/" } };
  return { handlers, event };
}

test("Windows secrets are encrypted by safeStorage and limited to the app window", async () => {
  const { handlers, event } = fixture();
  const encrypted = await handlers.get("secrets:encrypt")(event, "private-value");
  assert.notEqual(encrypted, "private-value");
  assert.equal(await handlers.get("secrets:decrypt")(event, encrypted), "private-value");
  await assert.rejects(async () => handlers.get("secrets:encrypt")({ ...event, senderFrame: { url: "https://evil.example" } }, "x"), /не из окна/);
  await assert.rejects(async () => handlers.get("secrets:decrypt")(event, "bad"), /bad ciphertext/);
});

test("Windows secret bridge fails closed when DPAPI is unavailable", async () => {
  const { handlers, event } = fixture(false);
  await assert.rejects(async () => handlers.get("secrets:encrypt")(event, "x"), /недоступно/);
});
