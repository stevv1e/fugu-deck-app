"""Сохраняемые typed UI Artifacts: структурированные данные, не исполняемый HTML/JavaScript."""
from __future__ import annotations

import json
import re

from .providers import ProviderError
from .registry import obj, tool

BLOCK_TYPES = {"markdown", "table", "chart", "form", "diff", "file", "terminal", "approval", "media", "source", "artifact"}
ID = re.compile(r"^[A-Za-z0-9_-]{1,80}$")


def _text(block: dict, key: str, limit: int = 100_000) -> str:
    value = block.get(key)
    if not isinstance(value, str) or not value.strip() or len(value) > limit:
        raise ProviderError(f"Artifact block: некорректное поле {key}")
    return value


def _id(block: dict, key: str) -> str:
    value = block.get(key)
    if not isinstance(value, str) or not ID.match(value):
        raise ProviderError(f"Artifact block: некорректное поле {key}")
    return value


def validate_blocks(value) -> list[dict]:
    if not isinstance(value, list) or not 1 <= len(value) <= 40:
        raise ProviderError("Artifact должен содержать от 1 до 40 блоков")
    if len(json.dumps(value, ensure_ascii=False).encode()) > 256 * 1024:
        raise ProviderError("Artifact больше 256 КиБ")
    for block in value:
        if not isinstance(block, dict) or block.get("type") not in BLOCK_TYPES:
            raise ProviderError("Неизвестный тип Artifact block")
        if any(key in block for key in ("__proto__", "prototype", "constructor")):
            raise ProviderError("Небезопасный ключ Artifact block")
        kind = block["type"]
        if kind in ("markdown", "diff"):
            _text(block, "text")
        elif kind == "table":
            columns, rows = block.get("columns"), block.get("rows")
            if (not isinstance(columns, list) or not 1 <= len(columns) <= 20 or
                    any(not isinstance(column, str) or len(column) > 100 for column in columns) or
                    not isinstance(rows, list) or len(rows) > 200):
                raise ProviderError("Artifact table: columns/rows не соответствуют схеме")
            if any(not isinstance(row, list) or len(row) != len(columns) or
                   any(not isinstance(cell, (str, int, float, bool)) and cell is not None for cell in row) for row in rows):
                raise ProviderError("Artifact table: строки не соответствуют columns")
        elif kind == "chart":
            values = block.get("values")
            if not isinstance(values, list) or not 1 <= len(values) <= 100:
                raise ProviderError("Artifact chart: нужен values")
            if any(not isinstance(item, dict) or not isinstance(item.get("label"), str) or
                   not isinstance(item.get("value"), (int, float)) for item in values):
                raise ProviderError("Artifact chart: label/value не соответствуют схеме")
        elif kind == "form":
            fields = block.get("fields")
            if not isinstance(fields, list) or not 1 <= len(fields) <= 30:
                raise ProviderError("Artifact form: нужен fields")
            if any(not isinstance(field, dict) or not ID.match(str(field.get("id") or "")) or
                   not isinstance(field.get("label"), str) or
                   field.get("kind", "text") not in ("text", "number", "boolean", "select") for field in fields):
                raise ProviderError("Artifact form: некорректное поле")
        elif kind == "file":
            _id(block, "attachment_id")
        elif kind == "terminal":
            _id(block, "job_id")
        elif kind == "approval":
            _id(block, "approval_id")
        elif kind == "media":
            _id(block, "job_id")
        elif kind == "source":
            _text(block, "title", 500)
            if "text" in block:
                _text(block, "text", 20_000)
        elif kind == "artifact":
            _id(block, "artifact_id")
    return value


@tool("present_result", "Создать или обновить сохраняемый Artifact с типизированными блоками для экрана результатов. "
      "Используй markdown/table/chart/form/diff/file/terminal/approval/media/source/artifact. "
      "Блоки — данные, не HTML и не JavaScript. Для новой ревизии передай artifact_id прежнего результата.",
      obj({"artifact_id": {"type": "string", "description": "ID прежнего Artifact для новой ревизии; пусто — создать"},
           "title": {"type": "string"}, "kind": {"type": "string", "enum": ["report", "dashboard", "note"]},
           "blocks": {"type": "array", "minItems": 1, "maxItems": 40, "items": {"type": "object"}}},
          ["title", "kind", "blocks"]), risk="write", group="files", title="Структурированный результат")
async def present_result(ctx, args):
    title = str(args.get("title") or "").strip()
    if not title or len(title) > 200:
        raise ProviderError("Название Artifact: от 1 до 200 знаков")
    kind = args.get("kind")
    if kind not in ("report", "dashboard", "note"):
        raise ProviderError("Неизвестный вид Artifact")
    artifact_id = str(args.get("artifact_id") or "")
    if artifact_id and not ID.match(artifact_id):
        raise ProviderError("Некорректный artifact_id")
    blocks = validate_blocks(args.get("blocks"))
    for block in blocks:
        if block["type"] == "file":
            attachment = await ctx.db.get_attachment(block["attachment_id"])
            if not attachment or attachment["conversation_id"] != ctx.conversation_id:
                raise ProviderError("Artifact ссылается на чужое вложение")
        if block["type"] == "media":
            job = await ctx.db.get_media_job(block["job_id"])
            if not job or job["conversation_id"] != ctx.conversation_id:
                raise ProviderError("Artifact ссылается на чужую media job")
        if block["type"] == "artifact" and block["artifact_id"] == artifact_id:
            raise ProviderError("Artifact не может ссылаться на самого себя")
    artifact = await ctx.db.save_artifact(ctx.user["id"], ctx.conversation_id, ctx.project_id, title, kind, blocks, artifact_id)
    if ctx.run is not None:
        await ctx.run.emit("artifact", artifact=artifact)
    return {"artifact": {key: artifact[key] for key in ("id", "title", "kind", "revision", "updated_at")},
            "note": "Результат сохранён и доступен на экране «Результаты»"}
