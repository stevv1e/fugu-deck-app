import type { Terminal } from "@xterm/xterm";

export function writeTerminalOutput(term: Terminal, data: string): void {
  if (!data) return;
  const followOutput = term.buffer.active.viewportY >= term.buffer.active.baseY;
  term.write(data, () => {
    if (followOutput) term.scrollToBottom();
    term.refresh(0, term.rows - 1);
  });
}
