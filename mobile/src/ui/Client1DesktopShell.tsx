import { router, useLocalSearchParams, usePathname } from "expo-router";
import { useCallback, useEffect, useState, type ReactNode } from "react";
import { Pressable, StyleSheet, Text, View, type ViewStyle } from "react-native";

import { clientSection, clientSectionPath, type ClientSection } from "@/core/clientNavigation";
import { clientPanelStorageKey, nextClientPanelSize, normalizeClientPanelGeometry, type ClientPanelGeometry, type ClientPanelPosition } from "@/core/clientPanels";
import { prefs } from "@/platform/storage";
import { clusterOfSid, parseSid } from "@/state/cluster";
import { useClientExperience } from "@/state/clientExperience";
import { useApi } from "@/state/hooks";
import { useServers } from "@/state/servers";

import { BrandMark } from "./BrandMark";
import { CLIENT1_TOKENS } from "./clientTokens";
import { Client1ConversationPanel, Client1PanelReopen, type Client1PanelTab } from "./Client1ConversationPanel";
import { DesktopConversationSidebar } from "./DesktopChatPanels";
import { DesktopCommandPalette } from "./DesktopCommandPalette";
import { Btn, Notice } from "./kit";
import { SpaceSwitcher } from "./SpaceSwitcher";
import { alpha, MONO, useTheme } from "./theme";
import { useDesktopLayout } from "./useDesktopLayout";
import { WebScrollbarStyle } from "./WebScrollbarStyle";

type DesktopBridge = { minimize(): void; maximize(): void; close(): void };
const desktopBridge = () => (globalThis as typeof globalThis & { fuguDesktop?: DesktopBridge }).fuguDesktop;
const draggable = { WebkitAppRegion: "drag" } as ViewStyle;
const notDraggable = { WebkitAppRegion: "no-drag" } as ViewStyle;

const PRIMARY: { id: ClientSection; title: string; glyph: string }[] = [
  { id: "chats", title: "Чаты", glyph: "◫" },
  { id: "activity", title: "Активность", glyph: "◷" },
  { id: "results", title: "Результаты", glyph: "▧" },
  { id: "projects", title: "Проекты", glyph: "▤" },
  { id: "workspace", title: "Workspace", glyph: "⌘" },
];

function NavButton({ glyph, title, active, collapsed, onPress }: {
  glyph: string; title: string; active?: boolean; collapsed: boolean; onPress(): void;
}) {
  const { p } = useTheme();
  return (
    <Pressable onPress={onPress} accessibilityLabel={title} accessibilityRole="button" accessibilityState={{ selected: !!active }}
      style={({ hovered, pressed }: { hovered?: boolean; pressed: boolean }) => [
        styles.navButton,
        active ? { backgroundColor: p.panel2, borderLeftColor: p.accent } : null,
        hovered || pressed ? { backgroundColor: p.panel2 } : null,
      ]}>
      <Text style={[styles.navGlyph, { color: active ? p.accent : p.dim }]}>{glyph}</Text>
      {!collapsed ? <Text numberOfLines={1} style={[styles.navLabel, { color: active ? p.text : p.dim }]}>{title}</Text> : null}
    </Pressable>
  );
}

function WindowButton({ glyph, label, action, danger }: { glyph: string; label: string; action?: () => void; danger?: boolean }) {
  const { p } = useTheme();
  return (
    <Pressable onPress={action} disabled={!action} accessibilityRole="button" accessibilityLabel={label} accessibilityState={{ disabled: !action }}
      style={({ pressed }) => [styles.windowButton, pressed && action ? { backgroundColor: danger ? "#c42b1c" : p.panel2 } : null]}>
      <Text style={{ color: p.dim, fontSize: 16 }}>{glyph}</Text>
    </Pressable>
  );
}

export function Client1DesktopShell({ children }: { children: ReactNode }) {
  const desktop = useDesktopLayout();
  const pathname = usePathname();
  const { tab } = useLocalSearchParams<{ tab?: string }>();
  const { p } = useTheme();
  const { servers, get } = useServers();
  const { setExperience } = useClientExperience();
  const [palette, setPalette] = useState(false);
  const [switcher, setSwitcher] = useState(false);
  const [collapsed, setCollapsed] = useState(false);
  const [creating, setCreating] = useState(false);
  const [actionError, setActionError] = useState("");
  const [panelOpen, setPanelOpen] = useState(true);
  const [panelTab, setPanelTab] = useState<Client1PanelTab>("result");
  const sid = /^\/s\/([^/]+)/.exec(pathname)?.[1];
  const [lastSid, setLastSid] = useState("");
  const activeSid = sid || lastSid || servers.find((server) => server.device)?.id || "";
  const chatMatch = /^\/s\/([^/]+)\/c\/([^/]+)/.exec(pathname);
  const chatCid = chatMatch?.[2] || "";
  const current = activeSid ? get(activeSid) : undefined;
  const cluster = activeSid ? clusterOfSid(activeSid) : null;
  const kind = activeSid && parseSid(activeSid)?.team ? "team" : cluster ? "cluster" : "standalone";
  const bridge = desktopBridge();
  const { api } = useApi(activeSid);
  const section = clientSection(pathname, typeof tab === "string" ? tab : "");
  const home = section === "home";
  const [panelGeometry, setPanelGeometry] = useState<ClientPanelGeometry>({ position: "right", size: 400 });
  const panelKey = clientPanelStorageKey(activeSid, chatCid);
  useEffect(() => {
    if (!activeSid) return;
    let alive = true;
    void prefs.get<unknown>(panelKey, "right").then((value) => {
      if (alive) setPanelGeometry(normalizeClientPanelGeometry(value));
    });
    return () => { alive = false; };
  }, [panelKey, activeSid]);
  const panelPosition = panelGeometry.position;
  const terminalBottom = panelOpen && panelTab === "terminal" && panelPosition === "bottom";
  const savePanelGeometry = (next: ClientPanelGeometry) => {
    setPanelGeometry(next);
    void prefs.set(panelKey, next);
  };
  const changePanelPosition = (position: ClientPanelPosition) => {
    savePanelGeometry(normalizeClientPanelGeometry({ position }));
  };
  const cyclePanelSize = () => {
    savePanelGeometry({ position: panelPosition, size: nextClientPanelSize(panelPosition, panelGeometry.size) });
  };

  const go = useCallback((path: string) => {
    if (sid) setLastSid(sid);
    setActionError("");
    router.push(path as never);
  }, [sid]);
  const pathFor = useCallback((id: ClientSection) => clientSectionPath(id, { sid: activeSid, cluster, kind }), [activeSid, cluster, kind]);
  const newChat = useCallback(async () => {
    if (!api || !activeSid || creating) return;
    setCreating(true);
    setActionError("");
    try {
      const chat = await api.createConversation("general", undefined, undefined, "universal");
      setPanelTab("result");
      setPanelOpen(true);
      go(`/s/${activeSid}/c/${chat.id}`);
    } catch (cause) {
      setActionError(cause instanceof Error ? cause.message : String(cause));
    } finally {
      setCreating(false);
    }
  }, [activeSid, api, creating, go]);

  useEffect(() => {
    if (!desktop) return;
    const onKey = (event: KeyboardEvent) => {
      if (event.ctrlKey && event.key.toLowerCase() === "k") { event.preventDefault(); setPalette(true); }
      if (event.ctrlKey && event.altKey && event.key.toLowerCase() === "t" && activeSid) { event.preventDefault(); go(`/s/${activeSid}/workspace`); }
      if (event.ctrlKey && !event.altKey && event.key === "`" && activeSid) {
        event.preventDefault();
        if (chatCid) { setPanelOpen(true); setPanelTab("terminal"); }
        else go(`/s/${activeSid}/workspace?tab=local`);
      }
      if (event.ctrlKey && !event.altKey && event.key.toLowerCase() === "n" && activeSid) { event.preventDefault(); void newChat(); }
    };
    globalThis.addEventListener("keydown", onKey);
    return () => globalThis.removeEventListener("keydown", onKey);
  }, [activeSid, chatCid, desktop, go, newChat]);

  if (!desktop) return children;

  return (
    <View style={[styles.window, { backgroundColor: p.bg }]}>
      <WebScrollbarStyle />
      <View style={[styles.titlebar, draggable, { backgroundColor: p.bg2, borderColor: p.line }]}>
        <Pressable style={styles.brand} onPress={() => go("/")} accessibilityLabel="В главное меню">
          <BrandMark size={24} />
          <Text style={{ color: p.text, fontSize: 12, fontWeight: "600" }}>Fugu Deck</Text>
          <View style={[styles.preview, { borderColor: alpha(p.accent, 0.35) }]}><Text style={{ color: p.accent, fontSize: 8 }}>CLIENT 1.0</Text></View>
        </Pressable>
        <Text style={[styles.titleCenter, { color: p.faint }]}>{home ? "Главное меню" : current?.name || "Локальные настройки"}</Text>
        <View style={[styles.windowControls, notDraggable]}>
          <WindowButton glyph="—" label="Свернуть" action={bridge?.minimize} />
          <WindowButton glyph="□" label="Развернуть" action={bridge?.maximize} />
          <WindowButton glyph="×" label="Закрыть" action={bridge?.close} danger />
        </View>
      </View>
      <View style={styles.workspace}>
        {!home ? (
          <View style={[styles.sidebar, { width: collapsed ? 58 : CLIENT1_TOKENS.desktopNavWidth, backgroundColor: p.bg2, borderColor: p.line }]}>
            {current ? <Pressable onPress={() => setSwitcher(true)} accessibilityLabel="Сменить пространство" style={[styles.spaceSwitcher, { backgroundColor: p.panel, borderColor: p.line }]}>
              {collapsed ? <Text style={{ color: p.accent, fontSize: 18, textAlign: "center" }}>⇄</Text> : <>
                <Text numberOfLines={1} style={{ color: p.text, fontSize: 12, fontWeight: "600" }}>{current.name}</Text>
                <Text style={{ color: p.faint, fontSize: 10 }}>Сменить пространство</Text>
              </>}
            </Pressable> : null}
            <View style={styles.newChat}>
              <Btn title={collapsed ? "+" : "+  Новый чат"} onPress={() => void newChat()} busy={creating} disabled={!api} />
            </View>
            <View style={styles.navList}>
              {PRIMARY.map((item) => <NavButton key={item.id} glyph={item.glyph} title={item.title} collapsed={collapsed}
                active={section === item.id} onPress={() => go(pathFor(item.id))} />)}
            </View>
            <Pressable onPress={() => setPalette(true)} style={[styles.command, { backgroundColor: p.panel, borderColor: p.line }]}>
              <Text style={{ color: p.dim, fontSize: collapsed ? 16 : 11 }}>{collapsed ? "⌕" : "Поиск и команды"}</Text>
              {!collapsed ? <Text style={{ color: p.faint, fontFamily: MONO, fontSize: 9 }}>Ctrl K</Text> : null}
            </Pressable>
            <View style={styles.sidebarBottom}>
              {activeSid ? <NavButton glyph="◇" title="Настройки пространства" collapsed={collapsed}
                active={["models", "connections", "servers", "permissions", "usage"].includes(section)}
                onPress={() => go(pathFor("models"))} /> : null}
              <NavButton glyph="▦" title="Модули" collapsed={collapsed} active={section === "modules"} onPress={() => go("/modules")} />
              <NavButton glyph="⚙" title="Параметры приложения" collapsed={collapsed} active={section === "settings"} onPress={() => go("/settings")} />
              <NavButton glyph={collapsed ? "⇥" : "⇤"} title={collapsed ? "Развернуть панель" : "Свернуть панель"} collapsed={collapsed} onPress={() => setCollapsed((value) => !value)} />
            </View>
          </View>
        ) : null}
        {chatMatch ? <DesktopConversationSidebar sid={chatMatch[1]} cid={chatMatch[2]} onNewChat={() => void newChat()} /> : null}
        <View style={styles.center}>
          <View style={styles.content}>
            {actionError ? <Notice text={actionError} /> : null}
            {children}
          </View>
          {chatMatch && panelOpen && terminalBottom ? <Client1ConversationPanel sid={chatMatch[1]} cid={chatMatch[2]} tab={panelTab} onTab={setPanelTab}
            onClose={() => setPanelOpen(false)} size={panelGeometry.size} position="bottom" onPosition={changePanelPosition}
            onSize={cyclePanelSize} /> : null}
        </View>
        {chatMatch && panelOpen && !terminalBottom ? <Client1ConversationPanel sid={chatMatch[1]} cid={chatMatch[2]} tab={panelTab} onTab={setPanelTab}
          onClose={() => setPanelOpen(false)} size={panelGeometry.size} position="right" onPosition={changePanelPosition}
          onSize={cyclePanelSize} /> : null}
        {chatMatch && !panelOpen ? <Client1PanelReopen onPress={() => setPanelOpen(true)} /> : null}
      </View>
      <View style={[styles.statusbar, { backgroundColor: p.bg2, borderColor: p.line }]}>
        <View style={[styles.statusDot, { backgroundColor: current?.device || servers.some((server) => server.device) ? p.ok : p.faint }]} />
        <Text style={[styles.statusText, { color: p.dim }]}>{current?.device ? "Подключено" : servers.some((server) => server.device) ? "Готов" : "Нет подключения"}</Text>
        <Text style={[styles.statusText, { color: p.faint }]}>{current?.url || "Локальные настройки"}</Text>
        <Pressable onPress={() => setExperience("legacy")} style={styles.statusRight} accessibilityLabel="Вернуть прежний интерфейс">
          <Text style={[styles.statusText, { color: p.dim }]}>Прежний интерфейс</Text>
        </Pressable>
      </View>
      {palette ? <DesktopCommandPalette visible sid={activeSid} onClose={() => setPalette(false)} /> : null}
      <SpaceSwitcher visible={switcher} currentSid={activeSid} onClose={() => setSwitcher(false)} />
    </View>
  );
}

const styles = StyleSheet.create({
  window: { flex: 1, height: "100%" },
  titlebar: { height: CLIENT1_TOKENS.titlebarHeight, flexDirection: "row", alignItems: "center", borderBottomWidth: 1 },
  brand: { flexDirection: "row", alignItems: "center", gap: 8, paddingHorizontal: 12 },
  preview: { borderWidth: 1, borderRadius: 5, paddingHorizontal: 5, paddingVertical: 2 },
  titleCenter: { position: "absolute", left: "45%", fontSize: 11 },
  windowControls: { marginLeft: "auto", alignSelf: "stretch", flexDirection: "row" },
  windowButton: { width: 46, alignItems: "center", justifyContent: "center" },
  workspace: { flex: 1, flexDirection: "row", minHeight: 0 },
  sidebar: { paddingVertical: 12, paddingHorizontal: 10, borderRightWidth: 1 },
  spaceSwitcher: { borderWidth: 1, borderRadius: 10, padding: 10, marginBottom: 12, gap: 3 },
  newChat: { marginBottom: 9 },
  navList: { gap: 3 },
  navButton: { minHeight: 36, borderLeftWidth: 2, borderLeftColor: "transparent", borderRadius: CLIENT1_TOKENS.navRadius, flexDirection: "row", alignItems: "center", paddingHorizontal: 9, gap: 10 },
  navGlyph: { width: 21, fontSize: 18, lineHeight: 22, textAlign: "center" },
  navLabel: { fontSize: 12, fontWeight: "500", flex: 1 },
  command: { minHeight: 33, marginTop: 12, borderWidth: 1, borderRadius: 8, paddingHorizontal: 9, flexDirection: "row", alignItems: "center", justifyContent: "space-between" },
  sidebarBottom: { marginTop: "auto", paddingTop: 10, borderTopWidth: 1, borderTopColor: "#ffffff12", gap: 3 },
  center: { flex: 1, minWidth: 0, minHeight: 0, flexDirection: "column" },
  content: { flex: 1, minWidth: 0, minHeight: 0 },
  statusbar: { height: CLIENT1_TOKENS.statusbarHeight, borderTopWidth: 1, flexDirection: "row", alignItems: "center", paddingHorizontal: 12, gap: 8 },
  statusDot: { width: 6, height: 6, borderRadius: 3 },
  statusText: { fontFamily: MONO, fontSize: 9 },
  statusRight: { marginLeft: "auto" },
});
