#!/usr/bin/env python3
import json
import re
import struct
from pathlib import Path

ROOT = Path(__file__).resolve().parents[2]
DESIGN = ROOT / "docs" / "client-1-0"
EXPECTED = {
    "windows-chat.png": (1440, 900),
    "windows-workspace.png": (1440, 900),
    "windows-approval.png": (1440, 900),
    "windows-projects.png": (1440, 900),
    "windows-settings.png": (1440, 900),
    "android-chats.png": (390, 844),
    "android-chat.png": (390, 844),
    "android-terminal.png": (390, 844),
    "android-result.png": (390, 844),
    "android-settings.png": (390, 844),
}

inventory = json.loads((DESIGN / "inventory.json").read_text())
assert inventory["schema"] == "fugu-client-inventory/1"
assert inventory["status"] == "approved-preview"
items = inventory["items"]
ids = [item["id"] for item in items]
assert len(ids) == len(set(ids)), "duplicate inventory IDs"
for item in items:
    assert item["features"] and item["target"] and item["platforms"] and item["mock"], item["id"]
    assert set(item["platforms"]) <= {"android", "windows"}, item["id"]

source = (ROOT / "mobile" / "src" / "core" / "navigation.ts").read_text()
required = {match for group in re.findall(r'\{ match: "([^"]+)"', source) for match in group.split(",")}
covered = {route for item in items for route in item["routes"]}
assert required <= covered, f"unmapped ROUTE_INVENTORY patterns: {sorted(required - covered)}"

html = (DESIGN / "prototype.html").read_text()
js = (DESIGN / "prototype.js").read_text()
assert "http://" not in html and "https://" not in html, "prototype must work without network dependencies"
for name in EXPECTED:
    assert f'"{name[:-4]}"' in js, f"screen is not registered: {name}"
    raw = (DESIGN / name).read_bytes()
    assert raw[:8] == b"\x89PNG\r\n\x1a\n", name
    dimensions = struct.unpack(">II", raw[16:24])
    assert dimensions == EXPECTED[name], f"{name}: {dimensions}"
    assert len(raw) > 20_000, f"{name}: suspiciously empty capture"

for document in [ROOT / "docs" / "CLIENT_1_0_UX.md"]:
    for target in re.findall(r"\[[^]]+\]\(([^)]+)\)", document.read_text()):
        if "://" in target or target.startswith("#"):
            continue
        assert (document.parent / target).exists(), f"broken link in {document.name}: {target}"

print(f"Client 1.0 UX: {len(items)} inventory items, {len(required)} route patterns, {len(EXPECTED)} rendered screens — OK")
