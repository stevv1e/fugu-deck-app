import type { Terminal } from "@xterm/xterm";

export function bindTerminalFocus(host: HTMLElement, term: Terminal): () => void {
  const doc = host.ownerDocument;
  const focus = () => term.focus();
  const release = (event: PointerEvent) => {
    if (event.target && !host.contains(event.target as Node)) term.textarea?.blur();
  };
  host.addEventListener("pointerdown", focus);
  doc.addEventListener("pointerdown", release, true);
  return () => {
    host.removeEventListener("pointerdown", focus);
    doc.removeEventListener("pointerdown", release, true);
    term.textarea?.blur();
  };
}
