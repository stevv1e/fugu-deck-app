export type ClientExperience = "legacy" | "client1";

export const CLIENT_EXPERIENCE_KEY = "fd:client-experience:v1";
export const DEFAULT_CLIENT_EXPERIENCE: ClientExperience = "client1";

export function normalizeClientExperience(value: unknown): ClientExperience {
  return value === "client1" ? "client1" : "legacy";
}
