/**
 * Ввод ключа API в кластере v2 (architecture.md 3.5): ключ шифруется на телефоне для keyguard (HPKE),
 * действие key_put подписывается ключом подтверждения (биометрия) и содержит хэш шифротекста.
 * control-plane передаёт всё как есть: прочитать ключ он не может, подменить шифротекст — тоже (хэш под подписью),
 * подставить чужой шифротекст в свой слот — тоже (AAD = key_put|устройство|провайдер|nonce).
 * Чей это ключ, keyguard определяет по устройству, подписавшему действие, — поля «пользователь» в действии нет.
 * key_hint — последние 4 символа ключа: их человек видит при подписи, keyguard сверяет с расшифрованным.
 */
import { b64, b64u, concat, randomId, utf8 } from "./bytes";
import { sha256 } from "./crypto";
import { HPKE_INFO, hpkeSeal } from "./hpke";

export const LLM_PROVIDERS = ["sakana", "anthropic", "openai", "xai", "google", "kimi", "moonshot", "qwen", "mistral", "minimax", "zai", "deepseek"] as const;
export const SERVICE_PROVIDERS = ["google_drive", "webhook"] as const;
export const KEY_PROVIDERS = [...LLM_PROVIDERS, "github", "gitlab", ...SERVICE_PROVIDERS] as const;
/** Ключи моделей, Git и внешних сервисов — на экране разные кнопки. */
export const GIT_PROVIDERS = ["github", "gitlab"] as const;
export type KeyProvider = (typeof KEY_PROVIDERS)[number];
export type WebhookBodyFormat = "json" | "raw";

export type KeyPutRequest = { jws: string; enc: string; ct: string };
/** Подписывает действие с заданным nonce (он же входит в AAD шифротекста) — signClusterAction. */
type Signer = (body: Record<string, unknown>, nonce: string) => Promise<{ jws: string }>;

const hex = (b: Uint8Array) => Array.from(b, (x) => x.toString(16).padStart(2, "0")).join("");

export function buildWebhookSecret(endpoint: string, token: string, bodyFormat: WebhookBodyFormat = "json"): string {
  const cleanUrl = endpoint.trim();
  const cleanToken = token.trim();
  let url: URL;
  try { url = new URL(cleanUrl); } catch { throw new Error("Нужен полный адрес https://домен/путь"); }
  if (url.protocol !== "https:" || !url.hostname.includes(".") || /^\d{1,3}(\.\d{1,3}){3}$/.test(url.hostname) ||
      url.username || url.password || (url.port && url.port !== "443") || url.hash || cleanUrl.length > 240) {
    throw new Error("Webhook: публичный HTTPS-домен, порт 443, без логина и IP-адреса");
  }
  if (cleanToken && (cleanToken.length < 8 || cleanToken.length > 128 || !/^[\x21-\x7e]+$/.test(cleanToken))) throw new Error("Bearer-токен: 8–128 печатных ASCII-символов без пробелов");
  if (bodyFormat !== "json" && bodyFormat !== "raw") throw new Error("Формат webhook: json или raw");
  const secret = `v1.${b64u(utf8(JSON.stringify({ url: url.toString(), ...(cleanToken ? { token: cleanToken } : {}), ...(bodyFormat === "raw" ? { mode: "raw" } : {}) })))}`;
  if (secret.length > 512) throw new Error("Адрес и токен вместе слишком длинные");
  return secret;
}

/** Те же правила, что у keyguard: 8–512 печатных ASCII без пробелов (CR/LF — инъекция заголовков). */
export function validateApiKey(key: string): string | null {
  if (key.length < 8 || key.length > 512) return "Ключ должен быть от 8 до 512 символов";
  if (!/^[\x21-\x7e]+$/.test(key)) return "В ключе не должно быть пробелов, переносов строк и не-ASCII символов";
  if (!/^[A-Za-z0-9_-]{4}$/.test(key.slice(-4))) return "Последние 4 символа ключа должны быть буквами, цифрами, «_» или «-»";
  return null;
}

export async function buildKeyPut(
  sign: Signer,
  o: { hpkePub: Uint8Array; deviceId: string; provider: KeyProvider; apiKey: string; endpoint?: string; bodyFormat?: WebhookBodyFormat },
): Promise<KeyPutRequest> {
  const apiKey = o.apiKey.trim();
  const bad = validateApiKey(apiKey);
  if (bad) throw new Error(bad);
  if (!KEY_PROVIDERS.includes(o.provider)) throw new Error(`Неизвестный провайдер ${o.provider}`);
  const nonce = randomId(16);
  const aad = utf8(`key_put|${o.deviceId}|${o.provider}|${nonce}`);
  const { enc, ct } = hpkeSeal(o.hpkePub, utf8(HPKE_INFO), aad, utf8(apiKey));
  const signed = await sign(
    { type: "key_put", provider: o.provider, key_hint: apiKey.slice(-4), ct_sha256: hex(sha256(concat(enc, ct))),
      ...(o.endpoint ? { endpoint: o.endpoint } : {}), ...(o.bodyFormat ? { body_format: o.bodyFormat } : {}) },
    nonce,
  );
  return { ...signed, enc: b64(enc), ct: b64(ct) };
}
