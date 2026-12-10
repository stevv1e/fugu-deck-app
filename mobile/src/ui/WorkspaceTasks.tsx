import { router } from "expo-router";
import { useCallback, useEffect, useState } from "react";
import { View } from "react-native";

import type { DeckApi } from "@/core/api";
import { useLoad } from "@/state/hooks";

import { Btn, Card, Chip, Empty, errText, Loading, Notice, Row, Txt } from "./kit";
import { useTheme } from "./theme";

const STATUS: Record<string, string> = {
  running: "выполняется", done: "готово", error: "ошибка", cancelled: "остановлено",
  paused: "можно продолжить", interrupted: "прервано", unknown: "результат неизвестен",
};

export function WorkspaceTasks({ api, sid }: { api: DeckApi; sid: string }) {
  const { p } = useTheme();
  const runs = useLoad(useCallback(() => api.workspaceRuns(), [api]));
  const [error, setError] = useState("");
  const [busy, setBusy] = useState("");
  const reloadRuns = runs.reload;
  useEffect(() => {
    const timer = setInterval(() => { void reloadRuns(); }, 5000);
    return () => clearInterval(timer);
  }, [reloadRuns]);
  const cancel = async (rid: string) => {
    setBusy(rid);
    try { await api.cancel(rid); await runs.reload(); }
    catch (cause) { setError(errText(cause)); }
    finally { setBusy(""); }
  };
  const resume = async (cid: string) => {
    setBusy(cid);
    setError("");
    try { await api.retry(cid); router.push(`/s/${sid}/c/${cid}`); }
    catch (cause) { setError(errText(cause)); }
    finally { setBusy(""); }
  };
  const active = runs.data?.filter((run) => run.status === "running").length || 0;
  const waiting = runs.data?.filter((run) => run.pending_approvals > 0).length || 0;
  const resumable = runs.data?.filter((run) => ["paused", "interrupted", "error"].includes(run.status)).length || 0;
  return <View style={{ gap: 12 }}>
    {runs.data ? <View style={{ flexDirection: "row", flexWrap: "wrap", gap: 10 }}>
      {[["активные", active, p.ok], ["ждут решения", waiting, p.warn], ["можно продолжить", resumable, p.accent]].map(([label, value, color]) =>
        <Card key={String(label)} style={{ flex: 1, minWidth: 145, padding: 13, gap: 4 }}>
          <Txt kind="label">{label}</Txt><Txt kind="title" style={{ fontSize: 22, color: color as string }}>{String(value)}</Txt>
        </Card>)}
    </View> : null}
    {error || runs.error ? <Notice text={(error || runs.error)!} /> : null}
    {!runs.data && !runs.error ? <Loading /> : null}
    {runs.data?.map((run) => {
      const duration = run.finished_at ? Math.max(0, Math.round(run.finished_at - run.started_at)) : null;
      const status = run.pending_approvals ? "нужно подтверждение" : STATUS[run.status] || run.status;
      return <Card key={run.run_id} accent={run.pending_approvals ? p.warn : run.status === "running" ? p.ok : undefined}
        onPress={() => router.push(`/s/${sid}/c/${run.conversation_id}`)}>
        <Row style={{ justifyContent: "space-between", alignItems: "flex-start" }}>
          <View style={{ flex: 1, gap: 4 }}>
            <Txt kind="h2" numberOfLines={1}>{run.terminal ? "Локальный терминал" : run.scenario ? "Multi-model задача" : run.model.split(":").pop()}</Txt>
            <Txt kind="small">{new Date(run.started_at * 1000).toLocaleString("ru-RU")} · {duration === null ? "ещё выполняется" : `${duration} сек`} · шаг {run.step}</Txt>
          </View>
          <Chip text={status} color={run.pending_approvals ? p.warn : run.status === "running" ? p.ok : run.status === "error" ? p.accent2 : p.dim} />
        </Row>
        <Row style={{ justifyContent: "space-between", flexWrap: "wrap" }}>
          <Txt kind="small">{run.total_tokens.toLocaleString("ru-RU")} tokens · ${run.total_cost_usd.toFixed(4)}</Txt>
          <Txt kind="small">{run.project_id}</Txt>
        </Row>
        {run.capabilities.length ? <Row gap={5} style={{ flexWrap: "wrap" }}>{run.capabilities.map((capability) => <Chip key={capability} text={capability} color={p.accent} />)}</Row> : null}
        <Row gap={7} style={{ flexWrap: "wrap" }}>
          {run.status === "running" ? <Btn small kind="danger" title="Остановить" busy={busy === run.run_id} onPress={() => void cancel(run.run_id)} /> : null}
          {["paused", "interrupted", "error"].includes(run.status) ? <Btn small title="Продолжить в чате" busy={busy === run.conversation_id} onPress={() => void resume(run.conversation_id)} /> : null}
          <Btn small kind="ghost" title="Открыть исходный чат" onPress={() => router.push(`/s/${sid}/c/${run.conversation_id}`)} />
        </Row>
      </Card>;
    })}
    {runs.data && !runs.data.length ? <Empty title="Нет запусков" text="Активные и недавние задачи агента появятся здесь после старта." /> : null}
  </View>;
}
