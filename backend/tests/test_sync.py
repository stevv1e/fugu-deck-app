import asyncio
import sqlite3

import pytest

from app.db import Database


@pytest.mark.asyncio
async def test_sync_revision_is_atomic_and_migrates_existing_envelope(tmp_path):
    path = tmp_path / "sync.sqlite"
    db = Database(str(path))
    await db.connect()
    user = await db.upsert_owner("owner")
    await db._exec("ALTER TABLE sync_blobs DROP COLUMN revision")
    await db._exec("ALTER TABLE conversations DROP COLUMN mode")
    await db._exec("ALTER TABLE device_terminal_jobs DROP COLUMN attach_job_id")
    await db._exec("ALTER TABLE device_terminal_jobs DROP COLUMN channel")
    await db._exec("ALTER TABLE device_terminal_jobs DROP COLUMN remote_cwd")
    await db._exec("DELETE FROM schema_version")
    await db._exec("INSERT INTO schema_version (v) VALUES (30)")
    await db._exec("INSERT INTO sync_blobs (user_id,data,updated_at) VALUES (?,?,?)", (user["id"], "encrypted-v1", 10))
    await db.close()

    await db.connect()
    current = await db.get_sync(user["id"])
    assert current == {"data": "encrypted-v1", "updated_at": 10, "revision": 1}
    results = await asyncio.gather(
        db.put_sync(user["id"], "first", None, 1),
        db.put_sync(user["id"], "second", None, 1),
        return_exceptions=True,
    )
    assert sum(isinstance(result, dict) for result in results) == 1
    assert sum(isinstance(result, ValueError) for result in results) == 1
    current = await db.get_sync(user["id"])
    assert current["revision"] == 2 and current["data"] in {"first", "second"}
    raw = await db._one("SELECT data,revision FROM sync_blobs WHERE user_id=?", (user["id"],))
    assert set(raw) == {"data", "revision"}, "server stores no plaintext module metadata"
    await db.close()

    con = sqlite3.connect(path)
    assert con.execute("SELECT v FROM schema_version").fetchone()[0] == 40
    con.close()
