import { Redirect, router, useLocalSearchParams } from "expo-router";
import { useCallback, useEffect, useMemo, useState } from "react";
import { ScrollView, View } from "react-native";

import type { Attachment, Conversation } from "@/core/types";
import { CHAT_PAGE_SIZE } from "@/core/chatScroll";
import { useApi, useLoad } from "@/state/hooks";
import { useServers } from "@/state/servers";
import { AttachmentList } from "@/ui/Attachments";
import { ArtifactView } from "@/ui/ArtifactView";
import { Btn, Card, Chip, Empty, errText, Loading, Notice, Row, Screen, Txt } from "@/ui/kit";
import { SectionHeading } from "@/ui/SectionHeading";
import { useTheme } from "@/ui/theme";

type ResultChat = Conversation & { projectName: string };

export default function ResultsScreen() {
  const { p } = useTheme();
  const { sid, cid: requestedCid } = useLocalSearchParams<{ sid: string; cid?: string }>();
  const { get } = useServers();
  const rec = get(sid);
  const { api, error: apiError } = useApi(sid);
  const [actionError, setActionError] = useState("");
  const chats = useLoad(useCallback(async (): Promise<ResultChat[] | null> => {
    if (!api) return null;
    const projects = await api.projects();
    const lists = await Promise.all(projects.map(async (project) => {
      const items = await api.conversations(project.id);
      return items.map((chat) => ({ ...chat, projectName: project.name }));
    }));
    const talk = await api.conversations("talk");
    return [...lists.flat(), ...talk.map((chat) => ({ ...chat, projectName: "Личное пространство" }))];
  }, [api]));
  const effectiveCid = chats.data?.some((chat) => chat.id === requestedCid) ? requestedCid! : chats.data?.[0]?.id || "";
  const conversation = useLoad(useCallback(() => api && effectiveCid ? api.conversation(effectiveCid, { limit: CHAT_PAGE_SIZE }) : null, [api, effectiveCid]));
  const jobs = useLoad(useCallback(() => api && effectiveCid ? api.mediaJobs(effectiveCid) : null, [api, effectiveCid]));
  const artifacts = useLoad(useCallback(() => api && effectiveCid ? api.artifacts(effectiveCid) : null, [api, effectiveCid]));
  const attachments = useMemo(() => {
    const byId = new Map<string, Attachment>();
    for (const message of conversation.data?.messages ?? []) {
      for (const attachment of message.meta?.attachments ?? []) byId.set(attachment.id, attachment);
    }
    return [...byId.values()];
  }, [conversation.data?.messages]);
  const reloadJobs = jobs.reload;
  const reloadArtifacts = artifacts.reload;
  useEffect(() => {
    if (!effectiveCid) return;
    const timer = setInterval(() => { void reloadJobs(); void reloadArtifacts(); }, 4000);
    return () => clearInterval(timer);
  }, [effectiveCid, reloadArtifacts, reloadJobs]);

  if (!rec) return <Redirect href="/" />;
  if (!rec.device) return <Redirect href={`/s/${sid}/login`} />;

  const cancel = async (id: string) => {
    if (!api) return;
    setActionError("");
    try { await api.cancelMedia(id); await jobs.reload(); }
    catch (cause) { setActionError(errText(cause)); }
  };

  return (
    <Screen title="Результаты" back>
      <SectionHeading eyebrow={rec.name} title="Файлы и обработка" text="Вложения, созданные документы и медиа-задачи выбранного чата. Открытие и сохранение используют существующий файловый bridge." />
      {apiError || actionError || chats.error || conversation.error || jobs.error || artifacts.error ? <Notice text={(apiError || actionError || chats.error || conversation.error || jobs.error || artifacts.error)!} actionLabel="Повторить загрузку" onAction={() => { void chats.reload(); void conversation.reload(); void jobs.reload(); void artifacts.reload(); }} /> : null}
      {chats.data?.length ? (
        <View>
          <Txt kind="label">чат</Txt>
          <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={{ gap: 7, paddingTop: 8 }}>
            {chats.data.map((chat) => <Btn key={chat.id} small kind={chat.id === effectiveCid ? "primary" : "ghost"}
              title={`${chat.projectName}: ${chat.title}`} onPress={() => router.setParams({ cid: chat.id })} />)}
          </ScrollView>
        </View>
      ) : null}
      {!chats.data && !chats.error ? <Loading text="Собираем результаты…" /> : null}
      {chats.data && !effectiveCid ? <Empty title="Чатов пока нет" text="Создайте универсальный чат и добавьте файл или поставьте задачу агенту." /> : null}
      {artifacts.data?.map((artifact) => <ArtifactView key={`${artifact.id}:${artifact.revision}`} artifact={artifact} api={api!} sid={sid} attachments={attachments} />)}
      {jobs.data?.length ? (
        <Card>
          <Txt kind="label">медиа и PDF</Txt>
          {jobs.data.map((job) => (
            <View key={job.id} style={{ gap: 7, paddingVertical: 7, borderBottomWidth: 1, borderBottomColor: p.line }}>
              <Row style={{ justifyContent: "space-between" }}>
                <Txt style={{ flex: 1 }}>{job.kind === "pdf" ? "PDF / OCR" : "Транскрибация"}</Txt>
                <Chip text={job.status} color={job.status === "error" ? p.accent2 : job.status === "done" ? p.ok : p.accent} />
              </Row>
              <Txt kind="small">Прогресс: {Math.round(job.progress * 100)}%{job.checkpoint.pages_total ? ` · страницы ${job.checkpoint.pages_done || 0}/${job.checkpoint.pages_total}` : ""}</Txt>
              <View accessibilityRole="progressbar" accessibilityLabel={`Прогресс ${Math.round(job.progress * 100)} процентов`} style={{ height: 4, borderRadius: 2, backgroundColor: p.panel2, overflow: "hidden" }}><View style={{ width: `${Math.max(0, Math.min(100, job.progress * 100))}%`, height: 4, backgroundColor: job.status === "error" ? p.accent2 : p.accent }} /></View>
              {job.error ? <Txt kind="small" color={p.accent2}>{job.error}</Txt> : null}
              {["queued", "running"].includes(job.status) ? <Btn small kind="ghost" title="Остановить обработку" onPress={() => void cancel(job.id)} style={{ alignSelf: "flex-start" }} /> : null}
            </View>
          ))}
        </Card>
      ) : null}
      {conversation.data && effectiveCid ? (
        <Card>
          <Row style={{ justifyContent: "space-between" }}>
            <View style={{ flex: 1 }}><Txt kind="h2">{conversation.data.title}</Txt><Txt kind="small">{attachments.length} файлов · {conversation.data.messages.length} сообщений на загруженной странице</Txt></View>
            <Btn small kind="ghost" title="В чат" onPress={() => router.push(`/s/${sid}/c/${effectiveCid}`)} />
          </Row>
          {attachments.length ? <AttachmentList items={attachments} api={api!} /> : <Empty title="Файлов пока нет" text="Вложения и созданные агентом результаты появятся здесь." />}
        </Card>
      ) : null}
    </Screen>
  );
}
