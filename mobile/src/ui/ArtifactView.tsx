import * as Clipboard from "expo-clipboard";
import { router } from "expo-router";
import { useState } from "react";
import { ScrollView, TextInput, View } from "react-native";

import type { DeckApi } from "@/core/api";
import type { ArtifactBlock, ArtifactRecord } from "@/core/artifacts";
import type { Attachment } from "@/core/types";

import { AttachmentList } from "./Attachments";
import { Btn, Card, Chip, Notice, Row, Txt } from "./kit";
import { MONO, useTheme } from "./theme";

export function ArtifactView({ artifact, api, sid, attachments = [] }: { artifact: ArtifactRecord; api: DeckApi; sid: string; attachments?: Attachment[] }) {
  const { p } = useTheme();
  const [current, setCurrent] = useState(artifact);
  const [history, setHistory] = useState<{ revision: number; blocks: ArtifactBlock[]; created_at: number }[] | null>(null);
  const [error, setError] = useState("");
  const revisions = async () => {
    setError("");
    try { setHistory((await api.artifactRevisions(artifact.id)).revisions); }
    catch (cause) { setError(cause instanceof Error ? cause.message : String(cause)); }
  };
  return <Card accent={p.accent} style={{ padding: 18, gap: 14 }}>
    <Row style={{ justifyContent: "space-between", alignItems: "flex-start", flexWrap: "wrap" }}>
      <View style={{ flex: 1, gap: 5, minWidth: 220 }}>
        <Row gap={6}><Chip text={`${current.kind} · результат`} color={p.accent} /><Chip text={`revision ${current.revision}`} /></Row>
        <Txt kind="title">{current.title}</Txt>
        <Txt kind="small">Обновлено {new Date(current.updated_at).toLocaleString("ru-RU")}</Txt>
      </View>
      <Btn small kind="ghost" title={history ? "Скрыть ревизии" : "Ревизии"} onPress={history ? () => setHistory(null) : () => void revisions()} />
    </Row>
    {error ? <Notice text={error} /> : null}
    {history ? <Row gap={6} style={{ flexWrap: "wrap" }}>{history.map((revision) => <Btn key={revision.revision} small
      kind={revision.revision === current.revision ? "primary" : "ghost"} title={`v${revision.revision}`}
      onPress={() => setCurrent({ ...artifact, revision: revision.revision, blocks: revision.blocks, updated_at: revision.created_at })} />)}</Row> : null}
    {current.blocks.map((block, index) => <Block key={`${current.revision}:${index}`} block={block} artifact={current} api={api} sid={sid} attachments={attachments} />)}
  </Card>;
}

function Block({ block, artifact, api, sid, attachments }: { block: ArtifactBlock; artifact: ArtifactRecord; api: DeckApi; sid: string; attachments: Attachment[] }) {
  const { p } = useTheme();
  if (block.type === "markdown") return <Txt selectable style={{ lineHeight: 22 }}>{block.text}</Txt>;
  if (block.type === "diff") return <View style={{ backgroundColor: p.bg, borderRadius: 8, padding: 12, gap: 2 }}>{block.text.split("\n").map((line, index) =>
    <Txt key={index} selectable kind="mono" color={line.startsWith("+") ? p.ok : line.startsWith("-") ? p.accent2 : p.dim}>{line || " "}</Txt>)}</View>;
  if (block.type === "table") return <ScrollView horizontal showsHorizontalScrollIndicator={false}><View style={{ minWidth: "100%", borderWidth: 1, borderColor: p.line, borderRadius: 8, overflow: "hidden" }}>
    {[block.columns, ...block.rows].map((row, rowIndex) => <Row key={rowIndex} gap={0} style={{ backgroundColor: rowIndex === 0 ? p.panel2 : p.bg, borderBottomWidth: 1, borderBottomColor: p.line }}>
      {row.map((cell, column) => <View key={column} style={{ width: 150, padding: 10 }}><Txt selectable={rowIndex > 0} style={{ fontWeight: rowIndex === 0 ? "700" : "400" }}>{String(cell ?? "")}</Txt></View>)}
    </Row>)}
  </View></ScrollView>;
  if (block.type === "chart") {
    const max = Math.max(...block.values.map((point) => Math.abs(point.value)), 1);
    return <Card style={{ backgroundColor: p.bg, gap: 10 }}>{block.title ? <Txt kind="h2">{block.title}</Txt> : null}{block.values.map((point) =>
      <View key={point.label} style={{ gap: 4 }}><Row style={{ justifyContent: "space-between" }}><Txt kind="small">{point.label}</Txt><Txt kind="mono">{point.value}</Txt></Row>
        <View style={{ height: 8, borderRadius: 4, backgroundColor: p.panel2 }}><View style={{ width: `${Math.max(2, Math.abs(point.value) / max * 100)}%`, height: 8, borderRadius: 4, backgroundColor: p.accent }} /></View>
      </View>)}</Card>;
  }
  if (block.type === "form") return <ArtifactForm block={block} />;
  if (block.type === "file") {
    const attachment = attachments.find((item) => item.id === block.attachment_id);
    return attachment ? <AttachmentList items={[attachment]} api={api} /> : <Reference title={block.label || "Вложение"} id={block.attachment_id} />;
  }
  if (block.type === "terminal") return <Reference title={block.label || "Команда терминала"} id={block.job_id} action={() => router.push(`/s/${sid}/terminal?cid=${artifact.conversation_id}&kind=device`)} />;
  if (block.type === "approval") return <Reference title={block.label || "Подтверждение"} id={block.approval_id} />;
  if (block.type === "media") return <Reference title={block.label || "Медиа-задача"} id={block.job_id} />;
  if (block.type === "artifact") return <Reference title={block.label || "Связанный Artifact"} id={block.artifact_id} />;
  if (block.type === "source") return <Card style={{ backgroundColor: p.bg, borderLeftWidth: 2, borderLeftColor: p.accent }}>
    <Txt style={{ fontWeight: "600" }}>{block.title}</Txt>{block.text ? <Txt kind="small">{block.text}</Txt> : null}{block.uri ? <Txt selectable kind="mono">{block.uri}</Txt> : null}
  </Card>;
  return null;
}

function Reference({ title, id, action }: { title: string; id: string; action?(): void }) {
  return <Row style={{ justifyContent: "space-between", flexWrap: "wrap" }}><View style={{ flex: 1 }}><Txt>{title}</Txt><Txt selectable kind="mono">{id}</Txt></View>{action ? <Btn small kind="ghost" title="Открыть" onPress={action} /> : null}</Row>;
}

function ArtifactForm({ block }: { block: Extract<ArtifactBlock, { type: "form" }> }) {
  const { p } = useTheme();
  const [values, setValues] = useState<Record<string, string | boolean>>({});
  const [copied, setCopied] = useState(false);
  const copy = async () => { await Clipboard.setStringAsync(JSON.stringify(values, null, 2)); setCopied(true); };
  return <Card style={{ backgroundColor: p.bg }}>{block.title ? <Txt kind="h2">{block.title}</Txt> : null}{block.fields.map((field) => {
    const kind = field.kind || "text";
    if (kind === "boolean") return <Row key={field.id} style={{ justifyContent: "space-between" }}><Txt>{field.label}</Txt><Btn small kind={values[field.id] ? "primary" : "ghost"} title={values[field.id] ? "Да" : "Нет"} onPress={() => setValues({ ...values, [field.id]: !values[field.id] })} /></Row>;
    if (kind === "select") return <View key={field.id} style={{ gap: 6 }}><Txt kind="label">{field.label}</Txt><Row gap={5} style={{ flexWrap: "wrap" }}>{(field.options || []).map((option) => <Btn key={option} small kind={values[field.id] === option ? "primary" : "ghost"} title={option} onPress={() => setValues({ ...values, [field.id]: option })} />)}</Row></View>;
    return <View key={field.id} style={{ gap: 5 }}><Txt kind="label">{field.label}</Txt><TextInput value={String(values[field.id] || "")} keyboardType={kind === "number" ? "numeric" : "default"}
      onChangeText={(value) => setValues({ ...values, [field.id]: value })} placeholderTextColor={p.faint}
      style={{ borderWidth: 1, borderColor: p.line2, borderRadius: 8, padding: 10, color: p.text, fontFamily: MONO }} /></View>;
  })}<Btn small kind="ghost" title={copied ? "Ответы скопированы" : "Скопировать ответы"} onPress={() => void copy()} /></Card>;
}
