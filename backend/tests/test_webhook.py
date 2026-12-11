import httpx
import pytest

from app.config import Settings
from app.tools.webhook_tools import webhook_send
from app.webhook import WebhookClient, WebhookError, enabled, public_url
from tests.test_devices import client, main  # noqa: F401


class FakeClient:
    response = httpx.Response(202, json={"ok": True})
    calls = []

    def __init__(self, *args, **kwargs):
        self.kwargs = kwargs

    async def __aenter__(self):
        return self

    async def __aexit__(self, *args):
        return None

    async def post(self, url, **kwargs):
        self.calls.append((url, kwargs, self.kwargs))
        return self.response


@pytest.mark.asyncio
async def test_standalone_send_uses_fixed_url(monkeypatch):
    monkeypatch.setattr("app.webhook.httpx.AsyncClient", FakeClient)
    monkeypatch.setattr("app.webhook.kgc.enabled", lambda: False)
    FakeClient.calls = []
    settings = Settings(webhook_url="https://bot.example.com/messages?key=secret", webhook_bearer_token="token")
    assert await WebhookClient(settings).send("Готово") == {"ok": True, "status": 202}
    url, call, init = FakeClient.calls[0]
    assert url == settings.webhook_url
    assert call["json"] == {"text": "Готово"} and call["headers"] == {"Authorization": "Bearer token"}
    assert init["follow_redirects"] is False and enabled(settings)


@pytest.mark.asyncio
async def test_standalone_raw_text_keeps_json_content_type(monkeypatch):
    monkeypatch.setattr("app.webhook.httpx.AsyncClient", FakeClient)
    monkeypatch.setattr("app.webhook.kgc.enabled", lambda: False)
    FakeClient.calls = []
    settings = Settings(webhook_url="https://bot.example.com/messages", webhook_body_format="raw")
    await WebhookClient(settings).send("Только текст")
    _, call, _ = FakeClient.calls[0]
    assert call["json"] == "Только текст"
    assert call["headers"] == {"Content-Type": "application/json"}
    assert "content" not in call


@pytest.mark.asyncio
async def test_cluster_send_goes_through_keyguard(monkeypatch):
    monkeypatch.setattr("app.webhook.httpx.AsyncClient", FakeClient)
    monkeypatch.setattr("app.webhook.kgc.enabled", lambda: True)
    monkeypatch.setattr("app.webhook.kgc.token", lambda: "space-token")
    FakeClient.calls = []
    settings = Settings(deck_mode="space", keyguard_url="http://keyguard", space_kind="personal")
    ctx = type("Ctx", (), {"settings": settings})()
    assert (await webhook_send(ctx, {"text": "Готово"}))["status"] == 202
    url, call, _ = FakeClient.calls[0]
    assert url == "http://keyguard/webhook/send"
    assert call["headers"] == {"Authorization": "Bearer space-token"}
    assert call["json"] == {"text": "Готово"}


def test_public_url_validation():
    assert public_url("https://bot.example.com/messages?key=secret")
    for url in ("http://bot.example.com/messages", "https://127.0.0.1/messages", "https://localhost/messages",
                "https://user:pass@bot.example.com/messages", "https://bot.example.com:8443/messages"):
        assert not public_url(url)


@pytest.mark.asyncio
async def test_default_agent_webhook_migration_preserves_other_access(tmp_path):
    from app.db import Database

    db = Database(str(tmp_path / "legacy.sqlite"))
    await db.connect()
    legacy = '["git","ssh","memory","files","skills","mcp","web"]'
    await db._exec("UPDATE agents SET tools=? WHERE id='fugu'", (legacy,))
    await db._exec("ALTER TABLE conversations DROP COLUMN mode")
    await db._exec("ALTER TABLE device_terminal_jobs DROP COLUMN attach_job_id")
    await db._exec("ALTER TABLE device_terminal_jobs DROP COLUMN channel")
    await db._exec("ALTER TABLE device_terminal_jobs DROP COLUMN remote_cwd")
    await db._exec("UPDATE schema_version SET v=33")
    await db.close()

    await db.connect()
    agent = await db.get_agent("fugu")
    assert agent["tools"] == ["git", "ssh", "memory", "files", "skills", "mcp", "web", "webhook", "terminal", "media", "drive"]
    assert (await db._one("SELECT v FROM schema_version"))["v"] == 40

    await db._exec("UPDATE agents SET tools=? WHERE id='fugu'", (legacy,))
    await db.close()
    await db.connect()
    assert "webhook" not in (await db.get_agent("fugu"))["tools"], "владелец может отозвать доступ после миграции"
    await db.close()


@pytest.mark.asyncio
async def test_default_agent_media_drive_migration_is_narrow(tmp_path):
    from app.agent import Agent, Run
    from app.db import Database

    legacy = '["git","ssh","memory","files","skills","mcp","web","webhook","terminal"]'
    db = Database(str(tmp_path / "media-drive.sqlite"))
    await db.connect()
    await db._exec("UPDATE agents SET tools=? WHERE id='fugu'", (legacy,))
    await db._exec("UPDATE schema_version SET v=39")
    await db.close()
    await db.connect()
    agent = await db.get_agent("fugu")
    assert agent["tools"][-2:] == ["media", "drive"]
    assert (await db._one("SELECT v FROM schema_version"))["v"] == 40
    orchestrator = Agent.__new__(Agent)
    orchestrator.settings = Settings()
    run = Run(id="drive-catalog", conversation_id="c", model="google:gemini", project_id="general",
              agent=agent, git_status={}, state={"universal": True})
    groups = {g["id"]: g["tools"] for g in orchestrator.capability_catalog(run)["groups"]}
    assert "drive_search" in groups["drive"] and "process_pdf" in groups["files"]
    await db._exec("UPDATE agents SET tools=? WHERE id='fugu'", ('["git","webhook","terminal"]',))
    await db._exec("UPDATE schema_version SET v=39")
    await db.close()
    await db.connect()
    assert (await db.get_agent("fugu"))["tools"] == ["git", "webhook", "terminal"]
    await db.close()


def test_agent_tool_visibility_in_both_modes(monkeypatch):
    from app.agent import Agent, Run

    agent = Agent.__new__(Agent)
    agent.settings = Settings()
    monkeypatch.setattr("app.agent.webhook_tools.enabled", lambda settings: True)
    for project_id in ("general", "talk"):
        run = Run(id=f"run-{project_id}", conversation_id="c", model="google:gemini", project_id=project_id,
                  agent={"id": "fugu", "tools": ["webhook"]}, git_status={})
        assert "webhook_send" in {tool.name for tool in agent.tools_for(run)}
        run.agent["tools"] = []
        assert "webhook_send" not in {tool.name for tool in agent.tools_for(run)}

    monkeypatch.setattr("app.agent.webhook_tools.enabled", lambda settings: False)
    for project_id in ("general", "talk"):
        run = Run(id=f"disabled-{project_id}", conversation_id="c", model="google:gemini", project_id=project_id,
                  agent={"id": "fugu", "tools": ["webhook"]}, git_status={})
        assert "webhook_send" not in {tool.name for tool in agent.tools_for(run)}


@pytest.mark.asyncio
async def test_validation_and_upstream_error(monkeypatch):
    monkeypatch.setattr("app.webhook.kgc.enabled", lambda: False)
    settings = Settings(webhook_url="https://bot.example.com/messages")
    with pytest.raises(WebhookError, match="20000"):
        await WebhookClient(settings).send("я" * 20001)
    monkeypatch.setattr("app.webhook.httpx.AsyncClient", FakeClient)
    FakeClient.response = httpx.Response(400, json={"error": "bad request"})
    with pytest.raises(WebhookError, match="bad request"):
        await WebhookClient(settings).send("test")


@pytest.mark.asyncio
async def test_manual_api_and_audit(client, monkeypatch):
    assert client.post("/api/auth/login", json={"password": "test-pass"}).status_code == 200
    monkeypatch.setattr(main.settings, "webhook_url", "https://bot.example.com/messages")
    monkeypatch.setattr(main.settings, "webhook_bearer_token", "")
    monkeypatch.setattr("app.webhook.httpx.AsyncClient", FakeClient)
    monkeypatch.setattr("app.webhook.kgc.enabled", lambda: False)
    FakeClient.response = httpx.Response(202, json={"accepted": True})
    response = client.post("/api/webhook/send", json={"text": "Ручная проверка"})
    assert response.status_code == 200 and response.json() == {"ok": True, "status": 202}
    assert client.post("/api/webhook/send", json={"text": ""}).status_code == 422
    log = await main.db().list_audit(1)
    assert log[0]["tool"] == "webhook_send" and log[0]["ok"] and log[0]["args"] == {"text": "Ручная проверка"}
