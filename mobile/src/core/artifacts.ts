export type ArtifactBlock =
  | { type: "markdown" | "diff"; text: string }
  | { type: "table"; columns: string[]; rows: (string | number | boolean | null)[][] }
  | { type: "chart"; title?: string; values: { label: string; value: number }[] }
  | { type: "form"; title?: string; fields: { id: string; label: string; kind?: "text" | "number" | "boolean" | "select"; options?: string[] }[] }
  | { type: "file"; attachment_id: string; label?: string }
  | { type: "terminal"; job_id: string; label?: string }
  | { type: "approval"; approval_id: string; label?: string }
  | { type: "media"; job_id: string; label?: string }
  | { type: "source"; title: string; text?: string; uri?: string }
  | { type: "artifact"; artifact_id: string; label?: string };

export type ArtifactRecord = {
  id: string;
  user_id: string;
  conversation_id: string;
  project_id: string;
  title: string;
  kind: "report" | "dashboard" | "note";
  revision: number;
  blocks: ArtifactBlock[];
  created_at: number;
  updated_at: number;
};

const TYPES = new Set(["markdown", "table", "chart", "form", "diff", "file", "terminal", "approval", "media", "source", "artifact"]);
const ref = (value: unknown) => typeof value === "string" && /^[A-Za-z0-9_-]{1,80}$/.test(value);
const text = (value: unknown) => typeof value === "string" && value.trim().length > 0;

export function parseArtifact(value: unknown): ArtifactRecord {
  const item = value as ArtifactRecord;
  if (!item || !ref(item.id) || !ref(item.conversation_id) || !text(item.title) || !["report", "dashboard", "note"].includes(item.kind) ||
    !Number.isInteger(item.revision) || item.revision < 1 || !Array.isArray(item.blocks) || item.blocks.length < 1 || item.blocks.length > 40) {
    throw new Error("Artifact не соответствует схеме");
  }
  if (JSON.stringify(item.blocks).length > 300_000) throw new Error("Artifact слишком большой");
  for (const block of item.blocks) {
    if (!block || !TYPES.has(block.type)) throw new Error("Неизвестный Artifact block");
    if ((block.type === "markdown" || block.type === "diff") && !text(block.text)) throw new Error("Пустой текст Artifact");
    if (block.type === "table" && (!Array.isArray(block.columns) || !block.columns.length || !Array.isArray(block.rows) ||
      block.rows.some((row) => !Array.isArray(row) || row.length !== block.columns.length))) throw new Error("Некорректная таблица Artifact");
    if (block.type === "chart" && (!Array.isArray(block.values) || !block.values.length ||
      block.values.some((point) => !text(point.label) || typeof point.value !== "number" || !Number.isFinite(point.value)))) throw new Error("Некорректный график Artifact");
    if (block.type === "form" && (!Array.isArray(block.fields) || !block.fields.length ||
      block.fields.some((field) => !ref(field.id) || !text(field.label)))) throw new Error("Некорректная форма Artifact");
    if (block.type === "file" && !ref(block.attachment_id)) throw new Error("Некорректная ссылка на вложение");
    if ((block.type === "terminal" || block.type === "media") && !ref(block.job_id)) throw new Error("Некорректная ссылка на задачу");
    if (block.type === "approval" && !ref(block.approval_id)) throw new Error("Некорректная ссылка на подтверждение");
    if (block.type === "source" && !text(block.title)) throw new Error("Некорректный источник Artifact");
    if (block.type === "artifact" && !ref(block.artifact_id)) throw new Error("Некорректная ссылка на Artifact");
  }
  return item;
}

export function parseArtifacts(value: unknown): ArtifactRecord[] {
  const rows = (value as { artifacts?: unknown[] })?.artifacts;
  if (!Array.isArray(rows)) throw new Error("Сервер не вернул список Artifacts");
  return rows.map(parseArtifact);
}
