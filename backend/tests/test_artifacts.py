import pytest

from app.tools.artifact_tools import present_result, validate_blocks
from app.tools.providers import ProviderError
from tests.test_api_extra import login
from tests.test_devices import client, main  # noqa: F401


async def test_artifact_revisions_are_saved_and_returned_by_api(client):
    from types import SimpleNamespace

    login(client)
    owner_id = client.get("/api/config").json()["me"]["id"]
    cid = client.post("/api/projects/general/conversations", json={"mode": "universal"}).json()["id"]
    ctx = SimpleNamespace(user={"id": owner_id}, conversation_id=cid, project_id="general", db=main.db(), run=None)
    first = await present_result(ctx, {"title": "Итоги встречи", "kind": "report", "blocks": [
        {"type": "markdown", "text": "Ключевые решения"},
        {"type": "table", "columns": ["Задача", "Готово"], "rows": [["UX", True]]},
        {"type": "chart", "values": [{"label": "Решено", "value": 3}]},
    ]})
    aid = first["artifact"]["id"]
    assert first["artifact"]["revision"] == 1
    second = await present_result(ctx, {"artifact_id": aid, "title": "Итоги встречи", "kind": "report", "blocks": [
        {"type": "markdown", "text": "Обновлённый результат"},
        {"type": "source", "title": "Transcript", "text": "00:12:40"},
    ]})
    assert second["artifact"]["revision"] == 2

    listed = client.get(f"/api/conversations/{cid}/artifacts")
    assert listed.status_code == 200 and listed.json()["artifacts"][0]["revision"] == 2
    revisions = client.get(f"/api/artifacts/{aid}/revisions")
    assert revisions.status_code == 200
    assert [row["revision"] for row in revisions.json()["revisions"]] == [2, 1]
    assert revisions.json()["revisions"][1]["blocks"][1]["type"] == "table"


async def test_artifact_rejects_unknown_blocks_and_foreign_references(client):
    from types import SimpleNamespace

    login(client)
    owner_id = client.get("/api/config").json()["me"]["id"]
    cid = client.post("/api/projects/general/conversations", json={"mode": "universal"}).json()["id"]
    ctx = SimpleNamespace(user={"id": owner_id}, conversation_id=cid, project_id="general", db=main.db(), run=None)
    with pytest.raises(ProviderError, match="Неизвестный тип"):
        validate_blocks([{"type": "html", "text": "<script>alert(1)</script>"}])
    with pytest.raises(ProviderError, match="чужое вложение"):
        await present_result(ctx, {"title": "Bad", "kind": "report", "blocks": [
            {"type": "file", "attachment_id": "missing-attachment"},
        ]})
    with pytest.raises(ProviderError, match="самого себя"):
        await present_result(ctx, {"artifact_id": aid if (aid := "self-reference") else "", "title": "Bad", "kind": "report", "blocks": [
            {"type": "artifact", "artifact_id": "self-reference"},
        ]})
