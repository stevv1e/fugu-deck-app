"""Консервативная оценка команд локального терминала.

Только простые команды чтения получают risk=read. Составные команды, перенаправление
и всё неизвестное требуют подписи; деструктивные действия помечаются dangerous.
"""
from __future__ import annotations

import re

COMMAND_MAX = 4000
READ_COMMAND = re.compile(
    r"^(?:pwd|cd|ls|dir|cat|type|head|tail|grep|find|findstr|echo|printf|stat|wc|date|whoami|hostname|uname|which|where|"
    r"ps|df|du|ipconfig|systeminfo|env|printenv|Get-Location|Get-ChildItem|Get-Content|Get-Process|Get-Service|"
    r"Get-ComputerInfo|Select-String|Test-Path|Resolve-Path|git\s+(?:status|diff|log|show|branch|remote|rev-parse))(?:\s|$)",
    re.IGNORECASE,
)
DANGER_COMMAND = re.compile(
    r"(?:^|[\s;|&])(?:rm|del|erase|rmdir|rd|format|mkfs(?:\.[\w-]+)?|shutdown|reboot|diskpart|bcdedit|takeown|icacls|"
    r"Remove-Item|Remove-AppxPackage|Stop-Computer|Restart-Computer|Stop-Process|Clear-Disk|Initialize-Disk|"
    r"Set-ExecutionPolicy|reg\s+(?:add|delete)|net\s+(?:user|localgroup)|cipher\s+/w)(?:\s|$)|"
    r"git\s+(?:reset\s+--hard|clean\s+-[^\r\n]*f|push\s+[^\r\n]*--force)",
    re.IGNORECASE,
)
COMPOSITION = re.compile(r"(?:>>?|&&|\|\||;|`\s*\r?\n|\|\s*(?:Out-File|Set-Content|Add-Content|Tee-Object)\b)", re.IGNORECASE)


def validate_command(value: object) -> str:
    if not isinstance(value, str) or not value.strip():
        raise ValueError("Нужна непустая команда")
    command = value.strip()
    if len(command) > COMMAND_MAX or "\x00" in command:
        raise ValueError(f"Команда должна быть до {COMMAND_MAX} знаков без NUL")
    return command


def command_risk(value: object) -> str:
    command = validate_command(value)
    if DANGER_COMMAND.search(command):
        return "dangerous"
    if READ_COMMAND.match(command) and not COMPOSITION.search(command):
        return "read"
    return "write"
