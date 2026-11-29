"""POST сообщения на заранее подключённый HTTPS webhook."""
from __future__ import annotations

import ipaddress
from urllib.parse import urlparse

import httpx

from . import keyguard_client as kgc


class WebhookError(ValueError):
    pass


def public_url(url: str) -> bool:
    try:
        parsed = urlparse(url)
        host = parsed.hostname or ""
        try:
            ipaddress.ip_address(host)
            return False
        except ValueError:
            pass
        return (parsed.scheme == "https" and "." in host and not parsed.username and not parsed.password
                and parsed.port in (None, 443) and not parsed.fragment and len(url) <= 240)
    except ValueError:
        return False


def enabled(settings) -> bool:
    if kgc.enabled():
        return settings.space_kind == "personal"
    return bool(settings.webhook_url)


class WebhookClient:
    def __init__(self, settings):
        self.settings = settings

    async def send(self, text: str) -> dict:
        if not text.strip() or len(text) > 20000:
            raise WebhookError("Сообщение должно содержать от 1 до 20000 символов")
        try:
            if kgc.enabled():
                if self.settings.space_kind != "personal":
                    raise WebhookError("Webhook доступен только в личном пространстве")
                url = self.settings.keyguard_url.rstrip("/") + "/webhook/send"
                headers = {"Authorization": f"Bearer {kgc.token()}"}
            else:
                url = self.settings.webhook_url
                if not public_url(url):
                    raise WebhookError("Задайте WEBHOOK_URL: публичный https://домен/путь, порт 443")
                headers = {"Authorization": f"Bearer {self.settings.webhook_bearer_token}"} if self.settings.webhook_bearer_token else {}
            request = {"json": {"text": text}}
            if not kgc.enabled() and self.settings.webhook_body_format == "raw":
                request = {"content": text.encode("utf-8")}
                headers["Content-Type"] = "application/json"
            async with httpx.AsyncClient(timeout=httpx.Timeout(35, connect=10), follow_redirects=False) as client:
                response = await client.post(url, headers=headers, **request)
        except httpx.HTTPError as e:
            raise WebhookError("Webhook или keyguard недоступен") from e
        if not 200 <= response.status_code < 300:
            error = ""
            try:
                error = response.json().get("error", "")
            except ValueError:
                pass
            raise WebhookError(str(error or f"Webhook отклонил сообщение: HTTP {response.status_code}")[:300])
        return {"ok": True, "status": response.status_code}
