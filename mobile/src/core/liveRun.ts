import type { RunEvent } from "./types";

export type LiveRunState = { model: string; costUsd: number; tokens: number };

export const EMPTY_LIVE_RUN: LiveRunState = { model: "", costUsd: 0, tokens: 0 };

export function applyLiveRunEvents(state: LiveRunState, events: RunEvent[]): LiveRunState {
  let next = state;
  for (const event of events) {
    if (event.type === "start" || event.type === "model_fallback") {
      if (next.model !== event.model) next = { ...next, model: event.model };
    } else if (event.type === "scenario_stage") {
      if (next.model !== event.model) next = { ...next, model: event.model };
    } else if (event.type === "usage") {
      next = {
        ...next,
        costUsd: next.costUsd + (event.cost_usd || 0),
        tokens: next.tokens + (event.prompt_tokens || 0) + (event.completion_tokens || 0),
      };
    }
  }
  return next;
}

export function liveRunLabel(state: LiveRunState): string {
  const parts = [];
  if (state.tokens) parts.push(`${state.tokens.toLocaleString("ru-RU")} токенов`);
  if (state.costUsd) parts.push(`$${state.costUsd.toFixed(state.costUsd < 0.01 ? 4 : 2)}`);
  return parts.join(" · ");
}
