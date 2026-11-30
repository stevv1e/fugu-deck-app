"""Сообщения на подключённый владельцем HTTPS webhook."""
from __future__ import annotations

from ..webhook import WebhookClient, WebhookError, enabled  # noqa: F401
from .providers import ProviderError
from .registry import obj, tool


@tool("webhook_send",
      "Отправить POST на HTTPS webhook, который владелец заранее подключил в приложении. "
      "Формат тела выбирает владелец: JSON {\"text\":\"…\"} или JSON-строка в raw-режиме. "
      "Адрес и получателя изменить нельзя. Используй только по явной просьбе пользователя отправить сообщение на webhook.",
      obj({"text": {"type": "string", "description": "Текст сообщения, до 20000 символов"}}, ["text"]),
      risk="write", group="webhook", title="Сообщение на webhook")
async def webhook_send(ctx, args):
    try:
        return await WebhookClient(ctx.settings).send(args["text"])
    except (KeyError, WebhookError) as e:
        raise ProviderError(str(e) or "Нужен текст сообщения")
