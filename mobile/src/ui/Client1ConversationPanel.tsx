import { router } from "expo-router";
import { useCallback, useMemo, useState } from "react";
import { Pressable, ScrollView, Text, View } from "react-native";

import type { Attachment } from "@/core/types";
import { CHAT_PAGE_SIZE } from "@/core/chatScroll";
import { useApi, useLoad } from "@/state/hooks";
import { useServers } from "@/state/servers";

import { AttachmentList } from "./Attachments";
import { ArtifactView } from "./ArtifactView";
import { CLIENT1_TOKENS } from "./clientTokens";
import { DeviceTerminal } from "./DeviceTerminal";
import { Btn, Card, Chip, Empty, IconBtn, Loading, Notice, Row, Txt } from "./kit";
import { alpha, MONO, useTheme } from "./theme";
import { WorkspaceGit } from "./WorkspaceGit";
import { WorkspaceTasks } from "./WorkspaceTasks";
import { WorkspaceTerminal } from "./WorkspaceTerminal";

export type Client1PanelTab = "result" | "diff" | "files" | "ci" | "terminal" | "log";

const TABS: { id: Client1PanelTab; title: string }[] = [
  { id: "result", title: "Результат" },
  { id: "diff", title: "Изменения" },
  { id: "files", title: "Файлы" },
  { id: "ci", title: "CI" },
  { id: "terminal", title: "Терминал" },
  { id: "log", title: "Журнал" },
];

export function Client1ConversationPanel({ sid, cid, tab, onTab, onClose, width, onWidth, position = "right", onPosition }: {
  sid: string;
  cid: string;
  tab: Client1PanelTab;
  onTab(tab: Client1PanelTab): void;
  onClose(): void;
  width: number;
  onWidth(): void;
  position?: "right" | "bottom";
  onPosition(position: "right" | "bottom"): void;
}) {
  const { p } = useTheme();
  const { get } = useServers();
  const { api, error: apiError } = useApi(sid);
  const conv = useLoad(useCallback(() => api?.conversation(cid, { limit: CHAT_PAGE_SIZE }) ?? null, [api, cid]));
  const projects = useLoad(useCallback(() => api?.projects() ?? null, [api]));
  const artifacts = useLoad(useCallback(() => api?.artifacts(cid) ?? null, [api, cid]));
  const [terminalKind, setTerminalKind] = useState<"device" | "ssh">("device");
  const [creatingTerminalChat, setCreatingTerminalChat] = useState(false);
  const [terminalError, setTerminalError] = useState("");
  const rec = get(sid);
  const data = conv.data;
  const project = projects.data?.find((item) => item.id === data?.project_id);
  const compactTerminal = tab === "terminal" && data?.project_id !== "talk";
  const attachments = useMemo(() => {
    const byId = new Map<string, Attachment>();
    for (const message of data?.messages ?? []) {
      for (const attachment of message.meta?.attachments ?? []) byId.set(attachment.id, attachment);
    }
    return [...byId.values()];
  }, [data?.messages]);

  const createTerminalChat = async () => {
    if (!api || creatingTerminalChat) return;
    setCreatingTerminalChat(true);
    setTerminalError("");
    try {
      const chat = await api.createConversation("general", undefined, undefined, "universal");
      router.push(`/s/${sid}/c/${chat.id}`);
    } catch (cause) {
      setTerminalError(cause instanceof Error ? cause.message : String(cause));
    } finally {
      setCreatingTerminalChat(false);
    }
  };

  const body = <>
    {apiError || conv.error || artifacts.error || terminalError ? <Notice text={(apiError || conv.error || artifacts.error || terminalError)!} /> : null}
    {!api || !data ? <Loading /> : null}
    {api && data && tab === "result" ? (
      <>
        <Card accent={data.active_run ? p.ok : p.accent}>
          <Row style={{ justifyContent: "space-between" }}>
            <Txt kind="h2" style={{ flex: 1 }}>{data.title}</Txt>
            <Chip text={data.active_run ? "работает" : "готов"} color={data.active_run ? p.ok : p.dim} />
          </Row>
          <Detail label="Проект" value={project?.name || data.project_id} />
          <Detail label="Модель" value={data.model.split(":").pop() || data.model} accent />
          <Detail label="Тип чата" value={data.mode === "universal" ? "Universal · Auto capabilities" : "Legacy · прежние права"} />
          <Detail label="Сообщений на странице" value={String(data.messages.length)} />
        </Card>
        {artifacts.data?.map((artifact) => <ArtifactView key={`${artifact.id}:${artifact.revision}`} artifact={artifact} api={api} sid={sid} attachments={attachments} />)}
        <View>
          <Txt kind="label">файлы и результаты чата</Txt>
          {attachments.length ? <View style={{ marginTop: 8 }}><AttachmentList items={attachments} api={api} /></View> : <Empty title="Файлов пока нет" text="Вложения, отчёты и созданные агентом документы появятся здесь." />}
        </View>
        <Card>
          <Txt kind="label">контекст и безопасность</Txt>
          <Txt kind="small">✓ DPoP-сессия устройства</Txt>
          <Txt kind="small">✓ Ключ сервера закреплён</Txt>
          {rec?.device?.certPem ? <Txt kind="small">✓ Сертификат mTLS</Txt> : null}
          <Txt kind="small">✓ Изменения выполняются по правилам выбранного агента</Txt>
        </Card>
        {project?.repos?.length ? <Row gap={6} style={{ flexWrap: "wrap" }}>{project.repos.map((repo) => <Chip key={`${repo.provider}:${repo.repo}`} text={repo.repo} color={p.accent} />)}</Row> : null}
      </>
    ) : null}
    {api && data && ["diff", "files", "ci"].includes(tab) ? <WorkspaceGit api={api} repos={project?.repos || []} mode={tab as "diff" | "files" | "ci"} /> : null}
    {api && data && tab === "terminal" ? (
      <>
        <Row gap={6}>
          <Btn small kind={terminalKind === "device" ? "primary" : "ghost"} title="Это устройство" onPress={() => setTerminalKind("device")} style={{ flex: 1 }} />
          <Btn small kind={terminalKind === "ssh" ? "primary" : "ghost"} title="SSH" onPress={() => setTerminalKind("ssh")} style={{ flex: 1 }} />
        </Row>
        {!compactTerminal ? <Txt kind="small">Ручные команды и команды агента используют один защищённый job protocol и журнал.</Txt> : null}
        {data.project_id === "talk" ? <Empty title="Нужен рабочий чат" text="Legacy «Общение» сохраняет прежний запрет SSH и терминала. Новый Universal-чат получит отдельный контекст прав и журнала.">
          <Btn title="Создать Universal и открыть терминал" onPress={() => void createTerminalChat()} busy={creatingTerminalChat} />
        </Empty> : terminalKind === "device" ? <DeviceTerminal api={api} cid={cid} compact onExpand={() => router.push(`/s/${sid}/terminal?cid=${cid}&kind=device`)} /> : <WorkspaceTerminal api={api} cid={cid} compact />}
      </>
    ) : null}
    {api && data && tab === "log" ? <WorkspaceTasks api={api} sid={sid} /> : null}
  </>;

  return (
    <View style={position === "bottom"
      ? { height: 380, flexShrink: 0, backgroundColor: p.bg2, borderTopWidth: 1, borderTopColor: p.line, minHeight: 0 }
      : { width, backgroundColor: p.bg2, borderLeftWidth: 1, borderLeftColor: p.line, minHeight: 0 }}>
      <View style={{ paddingHorizontal: 12, paddingTop: 10, paddingBottom: 8, gap: 8, borderBottomWidth: 1, borderBottomColor: p.line }}>
        <Row style={{ justifyContent: "space-between" }}>
          <View style={{ flex: 1 }}>
            <Txt kind="label">рабочая панель</Txt>
            <Txt numberOfLines={1} style={{ fontWeight: "600" }}>{project?.name || "Текущий чат"}</Txt>
          </View>
          {tab === "terminal" ? <IconBtn glyph={position === "right" ? "↓" : "→"} label={position === "right" ? "Терминал снизу" : "Терминал справа"}
            onPress={() => onPosition(position === "right" ? "bottom" : "right")} /> : null}
          {position === "right" ? <IconBtn glyph="↔" label="Изменить ширину панели" onPress={onWidth} /> : null}
          <IconBtn glyph="×" label="Закрыть рабочую панель" onPress={onClose} />
        </Row>
        <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={{ gap: 3 }}>
          {TABS.map((item) => {
            const active = tab === item.id;
            return (
              <Pressable key={item.id} onPress={() => onTab(item.id)} accessibilityRole="button" accessibilityState={{ selected: active }}
                style={{ minHeight: 31, justifyContent: "center", paddingHorizontal: 9, borderRadius: 7, backgroundColor: active ? p.panel2 : "transparent", borderBottomWidth: 2, borderBottomColor: active ? p.accent : "transparent" }}>
                <Text style={{ color: active ? p.text : p.dim, fontSize: 10 }}>{item.title}</Text>
              </Pressable>
            );
          })}
        </ScrollView>
      </View>
      {compactTerminal ? <View style={{ flex: 1, minHeight: 0, padding: 12 }}>{body}</View> :
        <ScrollView style={{ flex: 1, minHeight: 0 }} contentContainerStyle={{ padding: 12, gap: 12, paddingBottom: 30 }} keyboardShouldPersistTaps="handled">{body}</ScrollView>}
    </View>
  );
}

export function Client1PanelReopen({ onPress }: { onPress(): void }) {
  const { p } = useTheme();
  return (
    <Pressable onPress={onPress} accessibilityLabel="Открыть рабочую панель" style={{ width: 34, alignItems: "center", justifyContent: "center", borderLeftWidth: 1, borderLeftColor: p.line, backgroundColor: alpha(p.accent, 0.04) }}>
      <Text style={{ color: p.accent, fontFamily: MONO, fontSize: 17 }}>◨</Text>
    </Pressable>
  );
}

function Detail({ label, value, accent }: { label: string; value: string; accent?: boolean }) {
  const { p } = useTheme();
  return <Row style={{ justifyContent: "space-between", alignItems: "flex-start", gap: 8 }}><Txt kind="small">{label}</Txt><Txt kind="small" color={accent ? p.accent : p.text} numberOfLines={2} style={{ maxWidth: 210, textAlign: "right", fontFamily: accent ? MONO : undefined }}>{value}</Txt></Row>;
}

export const CLIENT1_PANEL_DEFAULT_WIDTH = CLIENT1_TOKENS.desktopContextWidth;
