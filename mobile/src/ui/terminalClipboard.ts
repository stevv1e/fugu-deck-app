import type { Terminal } from "@xterm/xterm";

export function cleanTerminalPaste(value: string): string {
  return value.replace(/\x1b\[200~/g, "").replace(/\x1b\[201~/g, "")
    .replace(/\0/g, "").replace(/[\r\n]+/g, " ").slice(0, 1024 * 1024);
}

export function bindTerminalClipboard(
  term: Terminal,
  readText: () => Promise<string>,
  writeText: (value: string) => Promise<void>,
  insert: (value: string) => void,
  onError: (cause: unknown) => void,
): () => void {
  let active = true;
  term.attachCustomKeyEventHandler((event) => {
    if (event.type !== "keydown") return true;
    const key = event.key.toLowerCase();
    if (event.ctrlKey && !event.altKey && event.shiftKey && key === "c" && term.hasSelection()) {
      event.preventDefault();
      void writeText(term.getSelection()).catch((cause) => { if (active) onError(cause); });
      return false;
    }
    if (event.ctrlKey && !event.altKey && key === "v") {
      event.preventDefault();
      void readText().then((value) => { if (active) insert(cleanTerminalPaste(value)); })
        .catch((cause) => { if (active) onError(cause); });
      return false;
    }
    return true;
  });
  return () => {
    active = false;
    term.attachCustomKeyEventHandler(() => true);
  };
}
