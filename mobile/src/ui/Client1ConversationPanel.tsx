import { router } from "expo-router";
import { useCallback, useEffect, useMemo, useState } from "react";
import { Pressable, ScrollView, Text, View } from "react-native";

import type { Attachment } from "@/core/types";
import { CHAT_PAGE_SIZE } from "@/core/chatScroll";
import { clientPanelTabs, normalizeClientPanelTab, type ClientPanelPosition, type ClientPanelTab } from "@/core/clientPanels";
import { useApi, useLoad } from "@/state/hooks";
import { useServers } from "@/state/servers";

import { AttachmentList } from "./Attachments";
import { ArtifactView } from "./ArtifactView";
import { CLIENT1_TOKENS } from "./clientTokens";
import { DeviceTerminal } from "./DeviceTerminal";
import { Btn, Card, Chip, Empty, errText, IconBtn, Loading, Notice, Row, Txt } from "./kit";
import { alpha, MONO, useTheme } from "./theme";
import { WorkspaceGit } from "./WorkspaceGit";
import { WorkspaceTasks } from "./WorkspaceTasks";
import { WorkspaceTerminal } from "./WorkspaceTerminal";

export type { ClientPanelTab as Client1PanelTab } from "@/core/clientPanels";

export function Client1ConversationPanel({ sid, cid, tab, onTab, onClose, size, onSize, position = "right", onPosition }: {
  sid: string;
  cid: string;
  tab: ClientPanelTab;
  onTab(tab: ClientPanelTab): void;
  onClose(): void;
  size: number;
  onSize(): void;
  position?: ClientPanelPosition;
  onPosition(position: ClientPanelPosition): void;
}) {
  const { p } = useTheme();
  const { get } = useServers();
  const { api, error: apiError } = useApi(sid);
  const conv = useLoad(useCallback(() => api?.conversation(cid, { limit: CHAT_PAGE_SIZE }) ?? null, [api, cid]));
  const projects = useLoad(useCallback(() => api?.projects() ?? null, [api]));
  const artifacts = useLoad(useCallback(() => api?.artifacts(cid) ?? null, [api, cid]));
  const jobs = useLoad(useCallback(() => api?.mediaJobs(cid) ?? null, [api, cid]));
  const [terminalKind, setTerminalKind] = useState<"device" | "ssh">("device");
  const [actionError, setActionError] = useState("");
  const rec = get(sid);
  const data = conv.data;
  const project = projects.data?.find((item) => item.id === data?.project_id);
  const hasRepositories = !!project?.repos?.length;
  const tabs = useMemo(() => clientPanelTabs(hasRepositories), [hasRepositories]);
  const attachments = useMemo(() => {
    const byId = new Map<string, Attachment>();
    for (const message of data?.messages ?? []) {
      for (const attachment of message.meta?.attachments ?? []) byId.set(attachment.id, attachment);
    }
    return [...byId.values()];
  }, [data?.messages]);
  const reloadConversation = conv.reload;
  const reloadArtifacts = artifacts.reload;
  const reloadJobs = jobs.reload;

  useEffect(() => {
    onTab(normalizeClientPanelTab(tab, hasRepositories));
  }, [hasRepositories, onTab, tab]);

  useEffect(() => {
    if (!api) return;
    const timer = setInterval(() => {
      void reloadConversation();
      void reloadArtifacts();
      void reloadJobs();
    }, 4000);
    return () => clearInterval(timer);
  }, [api, reloadArtifacts, reloadConversation, reloadJobs]);

  const cancelMedia = async (id: string) => {
    if (!api) return;
    setActionError("");
    try {
      await api.cancelMedia(id);
      await reloadJobs();
    } catch (cause) {
      setActionError(errText(cause));
    }
  };

  const error = apiError || conv.error || artifacts.error || jobs.error || actionError;
  const body = <>
    {error ? <Notice text={error} actionLabel="Повторить загрузку" onAction={() => { void reloadConversation(); void reloadArtifacts(); void reloadJobs(); }} /> : null}
    {!api || !data ? <Loading text="Загружаем контекст чата…" /> : null}
    {api && data && tab === "result" ? (
      <>
        <Card accent={data.active_run ? p.ok : p.accent}>
          <Row style={{ justifyContent: "space-between" }}>
            <Txt kind="h2" style={{ flex: 1 }}>{data.title}</Txt>
            <Chip text={data.active_run ? "работает" : "готов"} color={data.active_run ? p.ok : p.dim} />
          </Row>
          <Detail label="Проект" value={project?.name || (data.project_id === "talk" ? "Личное пространство" : data.project_id)} />
          <Detail label="Модель" value={data.model.split(":").pop() || data.model} accent />
          <Detail label="Инструменты" value={data.mode === "universal" ? "Автоматически по задаче" : "Прежняя схема чата"} />
          <Detail label="Сообщений на странице" value={String(data.messages.length)} />
        </Card>
        {artifacts.data?.map((artifact) => <ArtifactView key={`${artifact.id}:${artifact.revision}`} artifact={artifact} api={api} sid={sid} attachments={attachments} />)}
        {jobs.data?.length ? <Card>
          <Txt kind="label">медиа и PDF</Txt>
          {jobs.data.map((job) => <View key={job.id} style={{ gap: 7, paddingVertical: 7, borderBottomWidth: 1, borderBottomColor: p.line }}>
            <Row style={{ justifyContent: "space-between" }}>
              <Txt style={{ flex: 1 }}>{job.kind === "pdf" ? "PDF / OCR" : "Транскрибация"}</Txt>
              <Chip text={job.status} color={job.status === "error" ? p.accent2 : job.status === "done" ? p.ok : p.accent} />
            </Row>
            <Txt kind="small">Прогресс: {Math.round(job.progress * 100)}%{job.checkpoint.pages_total ? ` · страницы ${job.checkpoint.pages_done || 0}/${job.checkpoint.pages_total}` : ""}</Txt>
            <View accessibilityRole="progressbar" accessibilityLabel={`Прогресс ${Math.round(job.progress * 100)} процентов`} style={{ height: 4, borderRadius: 2, backgroundColor: p.panel2, overflow: "hidden" }}>
              <View style={{ width: `${Math.max(0, Math.min(100, job.progress * 100))}%`, height: 4, backgroundColor: job.status === "error" ? p.accent2 : p.accent }} />
            </View>
            {job.error ? <Txt kind="small" color={p.accent2}>{job.error}</Txt> : null}
            {["queued", "running"].includes(job.status) ? <Btn small kind="ghost" title="Остановить обработку" onPress={() => void cancelMedia(job.id)} style={{ alignSelf: "flex-start" }} /> : null}
          </View>)}
        </Card> : null}
        <View>
          <Txt kind="label">файлы и результаты чата</Txt>
          {attachments.length ? <View style={{ marginTop: 8 }}><AttachmentList items={attachments} api={api} /></View> : null}
          {!attachments.length && !artifacts.data?.length && !jobs.data?.length ? <Empty compact title="Результатов пока нет" text="Попросите агента создать отчёт, таблицу или файл. Новые результаты появятся здесь автоматически." /> : null}
        </View>
        <Card>
          <Txt kind="label">контекст и безопасность</Txt>
          <Txt kind="small">✓ DPoP-сессия устройства</Txt>
          <Txt kind="small">✓ Ключ сервера закреплён</Txt>
          {rec?.device?.certPem ? <Txt kind="small">✓ Сертификат mTLS</Txt> : null}
          <Txt kind="small">✓ Dynamic capabilities не расширяют права агента</Txt>
        </Card>
        {project?.repos?.length ? <Row gap={6} style={{ flexWrap: "wrap" }}>{project.repos.map((repo) => <Chip key={`${repo.provider}:${repo.repo}`} text={repo.repo} color={p.accent} />)}</Row> : null}
      </>
    ) : null}
    {api && data && hasRepositories && ["diff", "files", "ci"].includes(tab) ? <WorkspaceGit api={api} repos={project?.repos || []} mode={tab as "diff" | "files" | "ci"} /> : null}
    {api && data && tab === "terminal" ? (
      <>
        <Row gap={6}>
          <Btn small kind={terminalKind === "device" ? "primary" : "ghost"} title="Это устройство" onPress={() => setTerminalKind("device")} style={{ flex: 1 }} />
          <Btn small kind={terminalKind === "ssh" ? "primary" : "ghost"} title="SSH" onPress={() => setTerminalKind("ssh")} style={{ flex: 1 }} />
        </Row>
        {terminalKind === "device" ? <DeviceTerminal api={api} cid={cid} compact onExpand={() => router.push(`/s/${sid}/terminal?cid=${cid}&kind=device`)} /> : <WorkspaceTerminal api={api} cid={cid} compact />}
      </>
    ) : null}
    {api && data && tab === "log" ? <WorkspaceTasks api={api} sid={sid} /> : null}
  </>;

  return (
    <View style={position === "bottom"
      ? { height: size, flexShrink: 0, backgroundColor: p.bg2, borderTopWidth: 1, borderTopColor: p.line, minHeight: 0 }
      : { width: size, backgroundColor: p.bg2, borderLeftWidth: 1, borderLeftColor: p.line, minHeight: 0 }}>
      <View style={{ paddingHorizontal: 12, paddingTop: 10, paddingBottom: 8, gap: 8, borderBottomWidth: 1, borderBottomColor: p.line }}>
        <Row style={{ justifyContent: "space-between" }}>
          <View style={{ flex: 1 }}>
            <Txt kind="label">рабочая панель</Txt>
            <Txt numberOfLines={1} style={{ fontWeight: "600" }}>{project?.name || "Текущий чат"}</Txt>
          </View>
          {tab === "terminal" ? <IconBtn glyph={position === "right" ? "↓" : "→"} label={position === "right" ? "Терминал снизу" : "Терминал справа"}
            onPress={() => onPosition(position === "right" ? "bottom" : "right")} /> : null}
          <IconBtn glyph={position === "right" ? "↔" : "↕"} label={position === "right" ? "Изменить ширину панели" : "Изменить высоту панели"} onPress={onSize} />
          <IconBtn glyph="×" label="Закрыть рабочую панель" onPress={onClose} />
        </Row>
        <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={{ gap: 3 }}>
          {tabs.map((item) => {
            const active = tab === item.id;
            return (
              <Pressable key={item.id} onPress={() => onTab(item.id)} accessibilityRole="tab" accessibilityLabel={item.title} accessibilityState={{ selected: active }}
                style={{ minHeight: 34, justifyContent: "center", paddingHorizontal: 9, borderRadius: 7, backgroundColor: active ? p.panel2 : "transparent", borderBottomWidth: 2, borderBottomColor: active ? p.accent : "transparent" }}>
                <Text style={{ color: active ? p.text : p.dim, fontSize: 10 }}>{item.title}</Text>
              </Pressable>
            );
          })}
        </ScrollView>
      </View>
      {tab === "terminal" ? <View style={{ flex: 1, minHeight: 0, padding: 12 }}>{body}</View> :
        <ScrollView style={{ flex: 1, minHeight: 0 }} contentContainerStyle={{ padding: 12, gap: 12, paddingBottom: 30 }} keyboardShouldPersistTaps="handled">{body}</ScrollView>}
    </View>
  );
}

export function Client1PanelReopen({ onPress }: { onPress(): void }) {
  const { p } = useTheme();
  return (
    <Pressable onPress={onPress} accessibilityRole="button" accessibilityLabel="Открыть рабочую панель" style={{ width: 34, alignItems: "center", justifyContent: "center", borderLeftWidth: 1, borderLeftColor: p.line, backgroundColor: alpha(p.accent, 0.04) }}>
      <Text style={{ color: p.accent, fontFamily: MONO, fontSize: 17 }}>◨</Text>
    </Pressable>
  );
}

function Detail({ label, value, accent }: { label: string; value: string; accent?: boolean }) {
  const { p } = useTheme();
  return <Row style={{ justifyContent: "space-between", alignItems: "flex-start", gap: 8 }}><Txt kind="small">{label}</Txt><Txt kind="small" color={accent ? p.accent : p.text} numberOfLines={2} style={{ maxWidth: 210, textAlign: "right", fontFamily: accent ? MONO : undefined }}>{value}</Txt></Row>;
}

export const CLIENT1_PANEL_DEFAULT_WIDTH = CLIENT1_TOKENS.desktopContextWidth;
