/** Кластеры v2: запись хранится в prefs, refresh-токен — в защищённом хранилище (Keychain/Keystore). */
import type { ClusterInvite, DeviceStatus } from "@/core/cluster";
import { prefs, secrets } from "@/platform/storage";

export type ClusterRecord = {
  id: string;                                   // хост Keycloak
  api: string; issuer: string; join: string; hpke: string;
  alias: string;                                // псевдоним ключей устройства
  deviceId: string; user: string; name: string;
  status: DeviceStatus["status"];
  certPem?: string;
  certExpires?: number;
};

const KEY = "fd.clusters";
export const clusterId = (c: Pick<ClusterInvite, "issuer">) => new URL(c.issuer).host;
export const listClusters = () => prefs.get<ClusterRecord[]>(KEY, []);
export async function getCluster(id: string) { return (await listClusters()).find((c) => c.id === id) ?? null; }
export async function saveCluster(r: ClusterRecord) {
  const all = (await listClusters()).filter((c) => c.id !== r.id);
  await prefs.set(KEY, [...all, r]);
}
export async function removeCluster(id: string) {
  await prefs.set(KEY, (await listClusters()).filter((c) => c.id !== id));
}
export const saveRefresh = (id: string, t: string | undefined) => (t ? secrets.set(`cluster.${id}.refresh`, t) : Promise.resolve());
export const loadRefresh = (id: string) => secrets.get(`cluster.${id}.refresh`);
export const removeRefresh = (id: string) => secrets.del(`cluster.${id}.refresh`);

/**
 * Идентификатор пространства кластера в списке серверов приложения: экраны чатов работают с ним как с сервером.
 * Личное пространство — cluster.<кластер>; общее — cluster.<кластер>~<t-id> («~» не встречается ни в имени хоста, ни в id).
 */
export const SPACE_PREFIX = "cluster.";
export const spaceSid = (clusterId: string, team?: string | null) => SPACE_PREFIX + clusterId + (team ? "~" + team : "");
export function parseSid(sid: string): { cluster: string; team: string | null } | null {
  if (!sid.startsWith(SPACE_PREFIX)) return null;
  const [cluster, team] = sid.slice(SPACE_PREFIX.length).split("~");
  return { cluster, team: team || null };
}
export const clusterOfSid = (sid: string) => parseSid(sid)?.cluster ?? null;

// Названия общих пространств: сервер отдаёт их списком, экраны чатов показывают в заголовке. Только в памяти.
const titles = new Map<string, string>();
export const rememberSpaceTitle = (sid: string, title: string) => void titles.set(sid, title);
export const spaceTitle = (sid: string) => titles.get(sid);
