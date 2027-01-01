import { Redirect, router, useLocalSearchParams } from "expo-router";
import { useCallback, useState } from "react";
import { ScrollView, View } from "react-native";

import { useApi, useLoad } from "@/state/hooks";
import { useServers } from "@/state/servers";
import { Btn, Empty, Loading, Notice, Row, Screen, Txt } from "@/ui/kit";
import { DeviceTerminal } from "@/ui/DeviceTerminal";
import { SectionHeading } from "@/ui/SectionHeading";
import { Tabs } from "@/ui/Tabs";
import { useDesktopLayout } from "@/ui/useDesktopLayout";
import { WorkspaceTerminal } from "@/ui/WorkspaceTerminal";

export default function DeviceTerminalScreen() {
  const { sid, cid: requestedCid, kind } = useLocalSearchParams<{ sid: string; cid?: string; kind?: string }>();
  const { get } = useServers();
  const desktop = useDesktopLayout();
  const rec = get(sid);
  const { api, error: apiError } = useApi(sid);
  const [creating, setCreating] = useState(false);
  const [actionError, setActionError] = useState("");
  const projects = useLoad(useCallback(() => api?.projects() ?? null, [api]));
  const conversations = useLoad(useCallback(async () => {
    if (!api || !projects.data) return null;
    const lists = await Promise.all(projects.data.filter((project) => project.id !== "talk").map(async (project) => {
      const items = await api.conversations(project.id);
      return items.map((chat) => ({ ...chat, projectName: project.name }));
    }));
    const talk = await api.conversations("talk");
    return [...lists.flat(), ...talk.map((chat) => ({ ...chat, projectName: "Личное пространство" }))];
  }, [api, projects.data]));
  const effectiveCid = conversations.data?.some((chat) => chat.id === requestedCid) ? requestedCid! : conversations.data?.[0]?.id || "";
  const terminalKind = kind === "ssh" ? "ssh" : "device";
  const fixedConsole = desktop && terminalKind === "device" && !!effectiveCid;

  if (!rec) return <Redirect href="/" />;
  if (!rec.device) return <Redirect href={`/s/${sid}/login`} />;

  const createChat = async () => {
    if (!api || creating) return;
    setCreating(true);
    setActionError("");
    try {
      const chat = await api.createConversation("general", undefined, undefined, "universal");
      router.setParams({ cid: chat.id });
    } catch (cause) {
      setActionError(cause instanceof Error ? cause.message : String(cause));
    } finally {
      setCreating(false);
    }
  };

  return (
    <Screen title="Терминал" back scroll={!fixedConsole}>
      <View style={fixedConsole ? { flex: 1, minHeight: 0, width: "100%", maxWidth: 1380, alignSelf: "center", padding: 20, gap: 12 } : { gap: 14 }}>
        {!desktop ? <SectionHeading eyebrow={rec.name} title="Устройство и SSH" text="Полноэкранный локальный shell с полным доступом и SSH Gateway. Ручной ввод и команды агента сохраняются в общем журнале." /> : null}
        {apiError || actionError || projects.error || conversations.error ? <Notice text={(apiError || actionError || projects.error || conversations.error)!} actionLabel="Повторить загрузку" onAction={() => { void projects.reload(); void conversations.reload(); }} /> : null}
        <Tabs items={[{ id: "device", title: "Это устройство" }, { id: "ssh", title: "SSH" }]} value={terminalKind}
          onChange={(next) => router.setParams({ kind: next })} label="Тип терминала" />
        {conversations.data?.length ? (
          <View>
            <Txt kind="label">чат для журнала и подтверждений</Txt>
            <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={{ gap: 7, paddingTop: 8 }}>
              {conversations.data.map((chat) => <Btn key={chat.id} small kind={chat.id === effectiveCid ? "primary" : "ghost"}
                title={`${chat.projectName}: ${chat.title}`} onPress={() => router.setParams({ cid: chat.id })} />)}
            </ScrollView>
          </View>
        ) : null}
        {!projects.data || !conversations.data ? <Loading text="Загружаем чаты и разрешения…" /> : null}
        {api && effectiveCid && terminalKind === "device" ? <DeviceTerminal key={effectiveCid} api={api} cid={effectiveCid} /> : null}
        {api && effectiveCid && terminalKind === "ssh" ? <WorkspaceTerminal key={effectiveCid} api={api} cid={effectiveCid} /> : null}
        {projects.data && conversations.data && !effectiveCid ? <Empty title="Нужен рабочий чат" text="Чат связывает команду с подтверждениями и общим журналом.">
          <Btn title="Создать универсальный чат" onPress={() => void createChat()} busy={creating} />
        </Empty> : null}
        {effectiveCid ? <Row><Btn small kind="ghost" title="Открыть исходный чат" onPress={() => router.push(`/s/${sid}/c/${effectiveCid}`)} style={{ flex: 1 }} /></Row> : null}
      </View>
    </Screen>
  );
}
