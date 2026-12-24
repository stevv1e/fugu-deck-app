/**
 * Вход в кластер v2 (architecture.md 3.3, infra docs/decisions.md D2/D3):
 *   1. QR-приглашение: fugudeck://join?api=…&iss=…&join=…&invite=…
 *   2. Системный браузер: join/start?invite=… ставит короткую cookie приглашения и ведёт в Keycloak (passkey);
 *      Keycloak возвращает в приложение fugudeck://oauth?code=…&state=… (PKCE S256 — перехваченный код бесполезен).
 *   3. Обмен кода на токены С DPoP (ключ сессии): токен доступа привязан к ключу в чипе (cnf.jkt).
 *      Если сервер вернул обычный Bearer — отказ: непривязанный токен можно украсть и использовать.
 *   4. Регистрация: токен + DPoP на этот запрос + действие device_enroll (JWS), подписанное ключом подтверждения (биометрия).
 *      keyguard проверяет все три и создаёт устройство «ожидает подтверждения» (подтверждает пригласивший или своё устройство).
 */
import { p256 } from "@noble/curves/nist.js";

import { b64u, randomBytes, randomId, unb64, utf8, fromUtf8 } from "./bytes";
import { assertPrepared, prepareAction, promptOf, type PreparedAction } from "./actions";
import { canonical } from "./canonical";
import { sha256b64u } from "./crypto";
import { buildCsr } from "./csr";
import { dpopProof } from "./dpop";
import { errorFrom, type Http } from "./http";
import type { DeviceKeys } from "./keys";

export const REDIRECT_URI = "fugudeck://oauth";
export const CLIENT_ID = "deck-app";

/** hpke — публичный ключ HPKE keyguard (base64url, несжатая точка P-256): на него телефон шифрует ключи API.
 *  Едет в QR от доверенного человека вместе с адресами — отдельного неподписанного запроса за ключом нет. */
export type ClusterInvite = { api: string; issuer: string; join: string; invite: string; hpke: string };

const isLocal = (u: URL) => ["localhost", "127.0.0.1", "[::1]"].includes(u.hostname);

function httpsUrl(raw: string | null, what: string): string {
  if (!raw) throw new Error(`В приглашении нет адреса ${what}`);
  const u = new URL(raw);
  if (u.protocol !== "https:" && !(u.protocol === "http:" && isLocal(u))) throw new Error(`${what}: нужен https`);
  if (u.username || u.password) throw new Error(`${what}: логин в адресе недопустим`);
  return u.toString().replace(/\/$/, "");
}

/** Разбор QR-приглашения кластера. Все адреса — https (кроме локальных для разработки). */
export function parseClusterInvite(link: string): ClusterInvite {
  const u = new URL(link);
  if (u.protocol !== "fugudeck:" || (u.hostname || u.pathname.replace(/^\/+/, "")) !== "join") throw new Error("Это не приглашение в кластер");
  const p = u.searchParams;
  const invite = p.get("invite") ?? "";
  if (!/^[A-Za-z0-9_-]{16,256}$/.test(invite)) throw new Error("Повреждённый токен приглашения");
  const hpke = p.get("hpke") ?? "";
  try {
    const pt = unb64(hpke);
    if (pt.length !== 65 || pt[0] !== 4) throw new Error();
    p256.Point.fromBytes(pt).assertValidity();
  } catch {
    throw new Error("В приглашении нет корректного ключа keyguard");
  }
  const c = { api: httpsUrl(p.get("api"), "api"), issuer: httpsUrl(p.get("iss"), "Keycloak"), join: httpsUrl(p.get("join"), "join"), invite, hpke };
  // Все три адреса — одного кластера: общий родительский домен (защита от подставного Keycloak в QR).
  const parent = (h: string) => h.split(".").slice(1).join(".");
  const hosts = [c.api, c.issuer, c.join].map((x) => new URL(x).hostname);
  if (!hosts.every(isLocalHost) && new Set(hosts.map(parent)).size !== 1) throw new Error("Адреса приглашения из разных доменов");
  return c;
}
const isLocalHost = (h: string) => ["localhost", "127.0.0.1", "[::1]"].includes(h);

export function clusterJoinParams(text: string): Record<string, string> | null {
  if (!/^fugudeck:\/\/join\/?\?/i.test(text.trim())) return null;
  const c = parseClusterInvite(text);
  return { api: c.api, iss: c.issuer, join: c.join, hpke: c.hpke, invite: c.invite };
}

export type Pkce = { verifier: string; challenge: string; state: string };

export function newPkce(): Pkce {
  const verifier = b64u(randomBytes(32)); // 43 символа, RFC 7636
  return { verifier, challenge: sha256b64u(verifier), state: randomId(16) };
}

export function authorizeUrl(c: ClusterInvite, p: Pkce): string {
  const q = new URLSearchParams({
    client_id: CLIENT_ID, response_type: "code", redirect_uri: REDIRECT_URI, scope: "openid",
    code_challenge: p.challenge, code_challenge_method: "S256", state: p.state,
  });
  return `${c.issuer}/protocol/openid-connect/auth?${q}`;
}

export function registerPasskeyUrl(c: ClusterInvite, p: Pkce): string {
  const url = new URL(authorizeUrl(c, p));
  url.searchParams.set("kc_action", "webauthn-register-passwordless");
  return url.toString();
}

export type DesktopPair = { id: string; code: string; user: string; name: string; deviceId: string; sessionJkt: string; secret: string; expires: string };

/** Куда открыть системный браузер: join проверит приглашение, поставит cookie и уведёт в Keycloak. */
export function browserStartUrl(c: ClusterInvite, p: Pkce): string {
  return `${c.join}/start?${new URLSearchParams({ invite: c.invite, next: authorizeUrl(c, p) })}`;
}

export function browserPairUrl(c: ClusterInvite, p: Pkce, pair: DesktopPair): string {
  return `${c.join}/start?${new URLSearchParams({ invite: c.invite, next: authorizeUrl(c, p), pair: pair.id, pair_secret: pair.secret })}`;
}

export async function startDesktopPair(http: Http, c: ClusterInvite, keys: DeviceKeys, name: string): Promise<DesktopPair> {
  const r = await http.request({ method: "POST", url: `${c.join}/v1/pair/start`, headers: joinHeaders(c),
    body: JSON.stringify({ name: deviceNameOf(name), session_jkt: keys.session.jkt, confirm_jkt: keys.confirm.jkt }) });
  if (r.status !== 200) throw errorFrom(r.status, r.text);
  const out = JSON.parse(r.text) as { pair?: { id?: string; code?: string; user?: string; name?: string; device_id?: string; session_jkt?: string; expires?: string }; secret?: string };
  const p = out.pair;
  if (!p?.id || !p.code || !p.user || !p.name || !p.device_id || !p.session_jkt || !p.expires || !out.secret || p.session_jkt !== keys.session.jkt) {
    throw new Error("Сервер вернул повреждённый pairing");
  }
  return { id: p.id, code: p.code, user: p.user, name: p.name, deviceId: p.device_id, sessionJkt: p.session_jkt, secret: out.secret, expires: p.expires };
}

/** Возврат из браузера: fugudeck://oauth?code=…&state=… Чужой state — отказ (CSRF/подмена ответа). */
export function parseRedirect(url: string, p: Pkce): string {
  const u = new URL(url);
  if (`${u.protocol}//${u.host}${u.pathname}`.replace(/\/$/, "") !== REDIRECT_URI) throw new Error("Чужой адрес возврата");
  const q = u.searchParams;
  if (q.get("error")) throw new Error(`Вход отклонён: ${q.get("error_description") ?? q.get("error")}`);
  if (q.get("state") !== p.state) throw new Error("Ответ входа не от этого запроса (state)");
  const code = q.get("code");
  if (!code) throw new Error("Нет кода входа");
  return code;
}

export type Tokens = { accessToken: string; refreshToken?: string; expiresIn: number; tokenType: string };

const tokenUrl = (c: ClusterInvite) => `${c.issuer}/protocol/openid-connect/token`;

async function tokenRequest(http: Http, c: ClusterInvite, keys: DeviceKeys, form: Record<string, string>, now: number): Promise<Tokens> {
  const url = tokenUrl(c);
  const proof = await dpopProof({ key: keys.session, method: "POST", url, now });
  const r = await http.request({
    method: "POST", url, body: new URLSearchParams(form).toString(),
    headers: { "Content-Type": "application/x-www-form-urlencoded", DPoP: proof },
  });
  if (r.status !== 200) throw errorFrom(r.status, r.text);
  const j = JSON.parse(r.text);
  if (String(j.token_type).toLowerCase() !== "dpop") throw new Error("Сервер выдал непривязанный токен (не DPoP) — вход прерван");
  if (claims(j.access_token).cnf?.jkt !== keys.session.jkt) throw new Error("Токен привязан не к ключу этого устройства");
  return { accessToken: j.access_token, refreshToken: j.refresh_token, expiresIn: j.expires_in, tokenType: j.token_type };
}

export function exchangeCode(http: Http, c: ClusterInvite, keys: DeviceKeys, code: string, p: Pkce, now: number) {
  return tokenRequest(http, c, keys, { grant_type: "authorization_code", client_id: CLIENT_ID, code, code_verifier: p.verifier, redirect_uri: REDIRECT_URI }, now);
}

export function refresh(http: Http, c: ClusterInvite, keys: DeviceKeys, refreshToken: string, now: number) {
  return tokenRequest(http, c, keys, { grant_type: "refresh_token", client_id: CLIENT_ID, refresh_token: refreshToken }, now);
}

/** Полезная нагрузка JWT без проверки подписи — только чтобы сверить привязку; проверяет keyguard. */
export function claims(jwt: string): Record<string, any> {
  const p = jwt.split(".")[1];
  if (!p) throw new Error("Не JWT");
  return JSON.parse(fromUtf8(unb64(p)));
}

/** ID устройства в keyguard — как DeviceIDFor: d- + 16 символов отпечатка ключа подтверждения. */
export const clusterDeviceId = (keys: DeviceKeys) => "d-" + keys.confirm.jkt.slice(0, 16);

/** Подписанное действие для keyguard (actions.go): компактный JWS, ключ подтверждения, подпись r‖s. */
export type ClusterSigned = { jws: string };

export type ClusterEnrollRequest = {
  access_token: string; dpop: string; session_jwk: unknown; confirm_jwk: unknown; csr: string;
  enroll: ClusterSigned; key_storage: string; attestation?: unknown; challenge?: string;
};

/** Заголовки запросов регистрации на join: токен приглашения проверяют Traefik (forwardAuth) и control-plane. */
export const joinHeaders = (c: ClusterInvite) => ({ "Content-Type": "application/json", "X-Deck-Invite": c.invite });

/**
 * Вызов для аттестации (keyguard, через join/v1/enroll/challenge). Берётся ДО создания ключей: чип вписывает его в
 * аттестацию, и сервер видит, что ключи созданы для этой регистрации. null — сервер аттестацию не проверяет.
 */
export async function fetchChallenge(http: Http, c: ClusterInvite): Promise<string | null> {
  const r = await http.request({ method: "POST", url: `${c.join}/v1/enroll/challenge`, headers: joinHeaders(c), body: "{}" });
  if (r.status === 404) return null;
  if (r.status !== 200) throw errorFrom(r.status, r.text);
  const ch = (JSON.parse(r.text) as { challenge?: unknown }).challenge;
  if (typeof ch !== "string" || !/^[A-Za-z0-9_-]{16,172}$/.test(ch)) throw new Error("Сервер прислал повреждённый вызов для аттестации");
  return ch;
}

/**
 * JWS действия для keyguard:
 *   заголовок {"alg":"ES256","typ":"deck-action+jws","kid":<device_id>}
 *   payload   канонический JSON конверта (actions.ts): поля действия + device_id, nonce, ts (секунды), space
 * Подписывается только действие, прошедшее prepareAction: набор полей проверен, а текст запроса биометрии построен
 * из тех же полей — вызывающий код не может показать человеку одно, а подписать другое.
 */
async function actionJws(keys: DeviceKeys, p: PreparedAction): Promise<ClusterSigned> {
  assertPrepared(p);
  const header = b64u(canonical({ alg: "ES256", typ: "deck-action+jws", kid: p.envelope.device_id }));
  const payload = b64u(canonical(p.envelope));
  const sig = await keys.confirm.sign(utf8(`${header}.${payload}`), promptOf(p));
  return { jws: `${header}.${payload}.${b64u(sig)}` };
}

export type SignOptions = { space?: string; nonce?: string; nowMs?: number };

/** Подготовить действие этого устройства: проверка схемы + текст для человека. Экран может показать description заранее. */
export function prepareClusterAction(keys: DeviceKeys, body: unknown, o: SignOptions = {}): PreparedAction {
  return prepareAction(body, { deviceId: clusterDeviceId(keys), nonce: o.nonce ?? randomId(16), nowSec: (o.nowMs ?? Date.now()) / 1000, space: o.space });
}

/** Подписанное действие от устройства кластера (key_put, grant, device_approve, …) — JWS для keyguard. */
export async function signClusterAction(keys: DeviceKeys, body: unknown, o: SignOptions = {}): Promise<ClusterSigned> {
  return actionJws(keys, prepareClusterAction(keys, body, o));
}

/** Имя устройства для действия: без пробелов по краям и не длиннее 80 символов (схема отклонит невидимые символы). */
export const deviceNameOf = (name: string) => name.trim().slice(0, 80).trim() || "Телефон";

/** Тело join/v1/enroll: control-plane проверит приглашение и передаст в keyguard как есть. */
export async function buildEnroll(c: ClusterInvite, keys: DeviceKeys, tokens: Tokens, deviceName: string, now: number, challenge?: string | null): Promise<ClusterEnrollRequest> {
  const enrollUrl = `${c.join}/v1/enroll`;
  const dpop = await dpopProof({ key: keys.session, method: "POST", url: enrollUrl, accessToken: tokens.accessToken, now });
  const enroll = await signClusterAction(
    keys,
    { type: "device_enroll", session_jkt: keys.session.jkt, confirm_jkt: keys.confirm.jkt, name: deviceNameOf(deviceName) },
    { nowMs: now * 1000 },
  );
  // CSR подписан ключом сессии: keyguard сверит ключ с токеном и выпустит сертификат mTLS после подтверждения.
  const csr = await buildCsr(keys.session, clusterDeviceId(keys));
  return {
    access_token: tokens.accessToken, dpop, session_jwk: keys.session.jwk, confirm_jwk: keys.confirm.jwk, csr,
    enroll, key_storage: keys.storage, attestation: keys.attestation ?? undefined,
    challenge: keys.attestation && challenge ? challenge : undefined, // вызов, вписанный в аттестацию при создании ключей
  };
}

export type DeviceStatus = { device_id: string; status: "pending" | "active" | "revoked"; cert_pem?: string; cert_expires?: number };

/** Тело join/v1/enroll/status: доказательство владения ключом сессии ЭТОГО устройства (как DPoP). */
export async function statusRequest(c: ClusterInvite, keys: DeviceKeys, now: number, renew = false) {
  const proof = await dpopProof({ key: keys.session, method: "POST", url: `${c.join}/v1/enroll/status`, now });
  return { device_id: clusterDeviceId(keys), proof, ...(renew ? { renew: true } : {}) };
}

/** Опрос статуса: pending → (подтвердил пригласивший) → active + сертификат для mTLS на api. */
export async function fetchStatus(http: Http, c: ClusterInvite, keys: DeviceKeys, now: number, renew = false): Promise<DeviceStatus> {
  const r = await http.request({ method: "POST", url: `${c.join}/v1/enroll/status`, headers: { "Content-Type": "application/json" },
    body: JSON.stringify(await statusRequest(c, keys, now, renew)) });
  if (r.status !== 200) throw errorFrom(r.status, r.text);
  return JSON.parse(r.text) as DeviceStatus;
}

export const _test = { utf8 };
