function registerSecrets(ipcMain, safeStorage) {
  const check = (event, value) => {
    const sender = event.senderFrame?.url || event.sender.getURL();
    if (!sender.startsWith("fugu-app://bundle")) throw new Error("Запрос не из окна Fugu Deck");
    if (typeof value !== "string" || value.length > 4_000_000) throw new Error("Некорректное значение");
    if (!safeStorage.isEncryptionAvailable()) throw new Error("Защищённое хранилище Windows недоступно");
  };
  ipcMain.handle("secrets:encrypt", (event, value) => {
    check(event, value);
    return safeStorage.encryptString(value).toString("base64");
  });
  ipcMain.handle("secrets:decrypt", (event, value) => {
    check(event, value);
    return safeStorage.decryptString(Buffer.from(value, "base64"));
  });
}

module.exports = { registerSecrets };
