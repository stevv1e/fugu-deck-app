import assert from "node:assert/strict";
import test from "node:test";

import { parseArtifact, parseArtifacts } from "../src/core/artifacts";

const base = {
  id: "artifact-1", user_id: "owner", conversation_id: "chat-1", project_id: "general",
  title: "Отчёт", kind: "report", revision: 2, created_at: 1, updated_at: 2,
};

test("typed artifacts parse every supported block without executable content", () => {
  const artifact = parseArtifact({ ...base, blocks: [
    { type: "markdown", text: "Итоги" },
    { type: "table", columns: ["A"], rows: [[1]] },
    { type: "chart", values: [{ label: "Done", value: 3 }] },
    { type: "form", fields: [{ id: "decision", label: "Решение", kind: "boolean" }] },
    { type: "diff", text: "+ok" },
    { type: "file", attachment_id: "attachment-1" },
    { type: "terminal", job_id: "job-1" },
    { type: "approval", approval_id: "approval-1" },
    { type: "media", job_id: "media-1" },
    { type: "source", title: "Transcript" },
    { type: "artifact", artifact_id: "artifact-2" },
  ] });
  assert.equal(artifact.blocks.length, 11);
  assert.equal(parseArtifacts({ artifacts: [{ ...base, blocks: [{ type: "markdown", text: "ok" }] }] }).length, 1);
});

test("unknown or malformed artifact blocks fail closed", () => {
  assert.throws(() => parseArtifact({ ...base, blocks: [{ type: "html", text: "<script>alert(1)</script>" }] }), /Неизвестный/);
  assert.throws(() => parseArtifact({ ...base, blocks: [{ type: "table", columns: ["A", "B"], rows: [[1]] }] }), /таблица/);
  assert.throws(() => parseArtifact({ ...base, blocks: [] }), /схеме/);
});
