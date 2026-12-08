import { appSection, appSectionPath, type SpaceKind } from "./navigation";

export type ClientSection = "home" | "chats" | "activity" | "results" | "projects" | "workspace" | "models" |
  "connections" | "servers" | "permissions" | "usage" | "modules" | "settings";
export type ClientMobileSection = "chats" | "projects" | "tasks" | "more";

export function clientSection(pathname: string, tab = ""): ClientSection {
  if (pathname === "/modules") return "modules";
  if (pathname === "/settings") return "settings";
  if (pathname.includes("/tasks")) return "activity";
  if (pathname.includes("/results")) return "results";
  if (pathname.includes("/workspace") || pathname.includes("/terminal")) return "workspace";
  if (pathname.includes("/usage")) return "usage";
  if (pathname.includes("/prefs")) {
    if (tab === "agents") return "permissions";
    if (tab === "repos") return "projects";
    return "models";
  }
  const section = appSection(pathname);
  if (section === "home") return "home";
  if (section === "projects") return "projects";
  if (section === "access") return "connections";
  if (section === "servers") return "servers";
  if (section === "permissions") return "permissions";
  if (section === "parameters") return "settings";
  return "chats";
}

export function clientSectionPath(section: ClientSection, o: { sid?: string; cluster?: string | null; kind?: SpaceKind } = {}): string {
  const { sid, cluster, kind } = o;
  if (section === "home") return "/";
  if (section === "modules") return "/modules";
  if (section === "settings") return "/settings";
  if (!sid) return "/";
  switch (section) {
    case "chats": return `/s/${sid}/chats`;
    case "activity": return `/s/${sid}/tasks`;
    case "results": return `/s/${sid}/results`;
    case "projects": return `/s/${sid}`;
    case "workspace": return `/s/${sid}/workspace`;
    case "models": return `/s/${sid}/prefs?tab=models`;
    case "connections": return appSectionPath("access", { sid, cluster, kind });
    case "servers": return appSectionPath("servers", { sid, cluster, kind });
    case "permissions": return appSectionPath("permissions", { sid, cluster, kind });
    case "usage": return `/s/${sid}/usage`;
  }
}

export function clientMobileSection(pathname: string, tab = ""): ClientMobileSection {
  const section = clientSection(pathname, tab);
  if (section === "activity") return "tasks";
  if (section === "projects" || section === "workspace") return "projects";
  if (section === "chats") return "chats";
  return "more";
}

export function clientMobileSectionPath(section: Exclude<ClientMobileSection, "more">, sid?: string): string {
  if (!sid) return "/";
  if (section === "tasks") return `/s/${sid}/tasks`;
  return clientSectionPath(section, { sid });
}
