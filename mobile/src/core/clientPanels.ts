export type ClientPanelPosition = "right" | "bottom";
export type ClientPanelTab = "result" | "diff" | "files" | "ci" | "terminal" | "log";
export type ClientPanelGeometry = { position: ClientPanelPosition; size: number };

const TABS: { id: ClientPanelTab; title: string; repository?: boolean }[] = [
  { id: "result", title: "Результат" },
  { id: "diff", title: "Изменения", repository: true },
  { id: "files", title: "Файлы", repository: true },
  { id: "ci", title: "CI", repository: true },
  { id: "terminal", title: "Терминал" },
  { id: "log", title: "Журнал" },
];

const SIZES: Record<ClientPanelPosition, number[]> = {
  right: [320, 400, 500],
  bottom: [300, 380, 480],
};

export function clientPanelTabs(hasRepositories: boolean) {
  return TABS.filter((item) => !item.repository || hasRepositories).map(({ id, title }) => ({ id, title }));
}

export function normalizeClientPanelTab(value: unknown, hasRepositories: boolean): ClientPanelTab {
  const tabs = clientPanelTabs(hasRepositories);
  return tabs.some((item) => item.id === value) ? value as ClientPanelTab : "result";
}

export function normalizeClientPanelGeometry(value: unknown): ClientPanelGeometry {
  const legacyPosition = value === "bottom" || value === "right" ? value : undefined;
  const raw = value && typeof value === "object" ? value as Partial<ClientPanelGeometry> : {};
  const position = legacyPosition || (raw.position === "bottom" ? "bottom" : "right");
  const sizes = SIZES[position];
  const size = typeof raw.size === "number" && sizes.includes(raw.size) ? raw.size : position === "bottom" ? 380 : 400;
  return { position, size };
}

export function nextClientPanelSize(position: ClientPanelPosition, size: number): number {
  const sizes = SIZES[position];
  const index = sizes.indexOf(size);
  return sizes[(index + 1 + sizes.length) % sizes.length];
}

export function clientPanelStorageKey(sid: string, cid: string): string {
  return `fd:client1-panel:${sid}:${cid || "workspace"}`;
}
