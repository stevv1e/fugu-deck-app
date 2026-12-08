const { app, BrowserWindow } = require("electron");
const fs = require("node:fs/promises");
const path = require("node:path");

const root = __dirname;
const screens = [
  ["windows-chat", 1440, 900],
  ["windows-workspace", 1440, 900],
  ["windows-approval", 1440, 900],
  ["windows-projects", 1440, 900],
  ["windows-settings", 1440, 900],
  ["android-chats", 390, 844],
  ["android-chat", 390, 844],
  ["android-terminal", 390, 844],
  ["android-result", 390, 844],
  ["android-settings", 390, 844],
];

app.whenReady().then(async () => {
  const window = new BrowserWindow({
    show: false,
    useContentSize: true,
    backgroundColor: "#0e1012",
    webPreferences: { sandbox: true, offscreen: true, backgroundThrottling: false },
  });
  for (const [name, width, height] of screens) {
    window.setContentSize(width, height);
    await window.loadFile(path.join(root, "prototype.html"), { query: { screen: name } });
    await window.webContents.executeJavaScript("document.fonts.ready");
    await window.webContents.executeJavaScript("new Promise(resolve => requestAnimationFrame(() => requestAnimationFrame(resolve)))");
    const rendered = await window.webContents.executeJavaScript(`(() => {
      const app = document.getElementById("app");
      return {
        title: document.title,
        children: app.children.length,
        selector: app.querySelector(".desktop") ? "desktop" : app.querySelector(".phone") ? "phone" : "missing",
        toolbar: getComputedStyle(document.getElementById("prototypeBar")).display,
      };
    })()`);
    const expected = name.startsWith("android") ? "phone" : "desktop";
    if (rendered.selector !== expected || rendered.children !== 1 || rendered.toolbar !== "none") {
      throw new Error(`${name}: invalid rendered state ${JSON.stringify(rendered)}`);
    }
    await new Promise(resolve => setTimeout(resolve, 100));
    const image = await window.webContents.capturePage();
    const output = path.join(root, `${name}.png`);
    await fs.writeFile(output, image.toPNG());
    const size = image.getSize();
    if (size.width !== width || size.height !== height) {
      throw new Error(`${name}: expected ${width}x${height}, received ${size.width}x${size.height}`);
    }
    console.log(`${name}.png ${width}x${height}`);
  }
  window.destroy();
  app.exit(0);
}).catch((error) => {
  console.error(error);
  app.exit(1);
});
