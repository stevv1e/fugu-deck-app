import json
from types import SimpleNamespace

import pytest

from app.agent import Run
from app.db import Database
from app.tools.capability_tools import capability_activate
from tests.test_devices import client, main  # noqa: F401
from tests.test_api_extra import login


def test_universal_is_default_and_legacy_talk_routes_remain_compatible(client):
    login(client)
    default = client.post("/api/projects/general/conversations", json={}).json()
    legacy = client.post("/api/projects/general/conversations", json={"mode": "legacy"}).json()
    assert default["mode"] == "universal"
    assert legacy["mode"] == "legacy"
    talk = client.post("/api/projects/talk/conversations", json={"mode": "universal"})
    assert talk.status_code == 200 and talk.json()["mode"] == "universal"
    assert client.post("/api/projects/general/conversations", json={"mode": "other"}).status_code == 422

    patched = client.patch(f"/api/conversations/{default['id']}", json={"mode": "legacy", "title": "Universal"})
    assert patched.status_code == 200 and patched.json()["mode"] == "universal"
    moved = client.patch(f"/api/conversations/{default['id']}", json={"project_id": "talk"})
    assert moved.status_code == 200 and moved.json()["project_id"] == "talk" and moved.json()["mode"] == "universal"


async def test_dynamic_capabilities_do_not_expand_agent_policy(client):
    login(client)
    conversation = client.post("/api/projects/general/conversations", json={"mode": "universal"}).json()
    owner_id = client.get("/api/config").json()["me"]["id"]
    owner = await main.db().get_user(owner_id)
    agent = main.agent()
    limited = await main.db().put_agent("limited", name="Limited", model="", instructions="",
                                        tools=["files", "terminal"], skills=[])
    run = Run(
        id="universal-policy", conversation_id=conversation["id"], model="sakana:x", project_id="general",
        user=owner, agent=limited, git_status={}, state={"universal": True},
    )
    await main.db().save_run(run)
    try:
        assert {tool.name for tool in agent.tools_for(run)} == {"capability_catalog", "capability_activate"}
        catalog = agent.capability_catalog(run)
        groups = {group["id"]: group["tools"] for group in catalog["groups"]}
        assert "read_attachment" in groups["files"]
        assert "terminal_exec" in groups["terminal"]
        assert "git" not in groups and "memory" not in groups

        with pytest.raises(ValueError, match="недоступны"):
            await capability_activate(await agent.context(run.conversation_id, owner, run), {"groups": ["git"]})
        assert run.state.get("capabilities") is None

        activated = await capability_activate(await agent.context(run.conversation_id, owner, run), {"groups": ["files"]})
        assert activated["activated"] == ["files"]
        names = {tool.name for tool in agent.tools_for(run)}
        assert {"capability_catalog", "capability_activate", "read_attachment", "create_file"} <= names
        assert "terminal_exec" not in names and "commit_files" not in names

        blocked = await agent._exec_tool(run, {"id": "not-activated", "function": {"name": "terminal_devices", "arguments": "{}"}})
        assert "недоступен" in json.loads(blocked)["error"]

        agent.runs.pop(run.id, None)
        restored = await agent.get_run(run.id)
        assert restored and restored.universal and restored.state["capabilities"] == ["files"]
        assert "read_attachment" in {tool.name for tool in agent.tools_for(restored)}
        assert "git" not in {group["id"] for group in agent.capability_catalog(restored)["groups"]}
    finally:
        agent.runs.pop(run.id, None)
        await main.db().delete_agent("limited")


async def test_universal_agent_loop_activates_schemas_for_the_next_step(client, monkeypatch):
    login(client)
    conversation = client.post("/api/projects/general/conversations", json={"mode": "universal"}).json()
    owner_id = client.get("/api/config").json()["me"]["id"]
    owner = await main.db().get_user(owner_id)
    await main.db().add_message(conversation["id"], "user", "Прочитай вложение")
    agent = main.agent()
    calls = []

    async def fake_stream(run, messages):
        schemas = [tool["function"]["name"] for tool in [item.schema() for item in agent.tools_for(run)]]
        calls.append(schemas)
        if len(calls) == 1:
            assert set(schemas) == {"capability_catalog", "capability_activate"}
            return SimpleNamespace(text="", tool_calls=[{"id": "activate-files", "function": {
                "name": "capability_activate", "arguments": '{"groups":["files"]}',
            }}], usage=None, provider_blocks=None)
        assert "read_attachment" in schemas and "terminal_exec" not in schemas
        return SimpleNamespace(text="Файловые инструменты подключены", tool_calls=[], usage=None, provider_blocks=None)

    monkeypatch.setattr(agent, "_stream", fake_stream)
    run = await agent.start(conversation["id"], "sakana:x", owner, "general",
                            agent_override={"id": "fugu", "name": "Fugu", "tools": ["files"], "skills": []},
                            universal=True)
    try:
        await run.task
        assert run.status == "done" and run.state["capabilities"] == ["files"]
        assert len(calls) == 2
        messages = await main.db().get_messages(conversation["id"])
        assert messages[-1]["content"] == "Файловые инструменты подключены"
        assert any(message["role"] == "tool" and message["name"] == "capability_activate" for message in messages)
    finally:
        agent.runs.pop(run.id, None)
        agent.active.pop(conversation["id"], None)


async def test_universal_prompt_requires_discovery_and_avoids_needless_tools(client):
    login(client)
    conversation = client.post("/api/projects/general/conversations", json={"mode": "universal"}).json()
    run = Run(id="universal-prompt", conversation_id=conversation["id"], model="sakana:x", project_id="general",
              git_status={}, state={"universal": True})
    messages = await main.agent()._build_messages(conversation["id"], await main.agent().context(conversation["id"], run=run))
    prompt = messages[0]["content"]
    assert "универсальный ИИ-помощник" in prompt
    assert "без инструментов" in prompt and "capability_catalog" in prompt and "не даёт новых прав" in prompt


@pytest.mark.asyncio
async def test_existing_conversations_migrate_to_universal(tmp_path):
    db = Database(str(tmp_path / "legacy-chat.sqlite"))
    await db.connect()
    existing = await db.create_conversation("sakana:x", "talk", None, mode="legacy")
    await db._exec("ALTER TABLE conversations DROP COLUMN mode")
    await db._exec("ALTER TABLE device_terminal_jobs DROP COLUMN attach_job_id")
    await db._exec("ALTER TABLE device_terminal_jobs DROP COLUMN channel")
    await db._exec("ALTER TABLE device_terminal_jobs DROP COLUMN remote_cwd")
    await db._exec("UPDATE schema_version SET v=34")
    await db.close()

    await db.connect()
    migrated = await db.get_conversation(existing["id"])
    created = await db.create_conversation("sakana:x", "general", None)
    assert migrated and migrated["mode"] == "universal"
    assert created["mode"] == "universal"
    assert (await db._one("SELECT v FROM schema_version"))["v"] == 42
    await db.close()


async def test_universal_legacy_talk_uses_dynamic_capabilities_without_expanding_acl(client):
    login(client)
    conversation = client.post("/api/projects/talk/conversations", json={}).json()
    owner_id = client.get("/api/config").json()["me"]["id"]
    owner = await main.db().get_user(owner_id)
    agent = main.agent()
    run = Run(id="universal-talk", conversation_id=conversation["id"], model="sakana:x", project_id="talk",
              user=owner, agent={"id": "fugu", "name": "Fugu", "tools": ["terminal"], "skills": []},
              git_status={}, state={"universal": True})
    assert {tool.name for tool in agent.tools_for(run)} == {"capability_catalog", "capability_activate"}
    assert "git" not in {group["id"] for group in agent.capability_catalog(run)["groups"]}
    activated = await capability_activate(await agent.context(conversation["id"], owner, run), {"groups": ["terminal"]})
    assert activated["activated"] == ["terminal"]
    assert "terminal_exec" in {tool.name for tool in agent.tools_for(run)}
    prompt, _ = await agent._system_prompt(await agent.context(conversation["id"], owner, run))
    assert "универсальный ИИ-помощник" in prompt and "capability_catalog" in prompt


async def test_simple_universal_run_does_not_initialize_git_or_mcp(client, monkeypatch):
    login(client)
    conversation = client.post("/api/projects/general/conversations", json={"mode": "universal"}).json()
    owner_id = client.get("/api/config").json()["me"]["id"]
    owner = await main.db().get_user(owner_id)
    await main.db().add_message(conversation["id"], "user", "Просто поздоровайся")
    agent = main.agent()
    external = []

    async def forbidden_git(providers):
        external.append("git")
        raise AssertionError("Git не нужен для простого разговора")

    async def forbidden_mcp():
        external.append("mcp")
        raise AssertionError("MCP не нужен для простого разговора")

    async def fake_stream(run, messages):
        assert external == []
        return SimpleNamespace(text="Привет", tool_calls=[], usage=None, provider_blocks=None)

    monkeypatch.setattr(agent, "git_status", forbidden_git)
    monkeypatch.setattr("app.agent.mcp_client.enabled", lambda: True)
    monkeypatch.setattr("app.agent.mcp_client.tools", forbidden_mcp)
    monkeypatch.setattr(agent, "_stream", fake_stream)
    run = await agent.start(conversation["id"], "sakana:x", owner, "general",
                            agent_override={"id": "fugu", "name": "Fugu", "tools": ["git", "mcp"], "skills": []},
                            universal=True)
    try:
        await run.task
        assert run.status == "done" and external == []
    finally:
        agent.runs.pop(run.id, None)
        agent.active.pop(conversation["id"], None)


async def test_git_is_checked_when_capability_is_activated(client, monkeypatch):
    login(client)
    conversation = client.post("/api/projects/general/conversations", json={"mode": "universal"}).json()
    owner_id = client.get("/api/config").json()["me"]["id"]
    owner = await main.db().get_user(owner_id)
    agent = main.agent()
    run = Run(id="lazy-git", conversation_id=conversation["id"], model="sakana:x", project_id="general",
              user=owner, agent={"id": "fugu", "name": "Fugu", "tools": ["git"], "skills": []},
              git={"github": object()}, git_status=None, state={"universal": True})
    checks = []

    async def check_git(providers):
        checks.append(tuple(providers))
        return {"github": "octo"}

    monkeypatch.setattr(agent, "git_status", check_git)
    catalog = agent.capability_catalog(run)
    assert "commit_files" in next(group["tools"] for group in catalog["groups"] if group["id"] == "git")
    assert checks == []
    activated = await capability_activate(await agent.context(conversation["id"], owner, run), {"groups": ["git"]})
    assert checks == [("github",)]
    assert "commit_files" in activated["tools"]
    assert run.state["capabilities"] == ["git"]
