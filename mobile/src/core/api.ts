/** API сервера Fugu Deck для приложения. Всё идёт через DeviceSession (DPoP + подписи). */
import { uploadFile, type FileReader, type PickedFile, type Uploaded, type UploadOptions } from "./attachments";
import { parseArtifact, parseArtifacts, type ArtifactBlock, type ArtifactRecord } from "./artifacts";
import { argsHash } from "./crypto";
import type { DeviceSession } from "./session";
import type { DeviceTerminalJob, TerminalCapabilities } from "./terminal";
import type { Conversation, ConversationFull, DeviceRow, Project, RunEvent } from "./types";

/** Заметка базы знаний, как её отдаёт агент для экрана. id — для экрана (n<число>), mid — номер записи для правки. */
export type NoteVerificationState = "fresh" | "stale" | "unavailable" | "unverified";
export type NoteVerification = {
  id: number; state: Exclude<NoteVerificationState, "unverified">; source: string; revision: string; current_revision?: string | null;
  last_checked: number; last_verified?: number | null; note: string; source_evidence?: string; source_truncated?: boolean;
};
export type KbNote = {
  id: string; mid: number | null; area: string; title: string; body: string; days: number; source: string; src: string;
  stale: boolean; ext: boolean; pinned: boolean; tags: string; hub?: boolean;
  stale_reason?: string; // почему «устарела»: файл-источник изменился или удалён (сверка раз в сутки)
  last_checked?: number | null; last_verified?: number | null; valid_from?: number; revision?: string | null; verification_error?: string;
  verification_state?: NoteVerificationState; can_verify?: boolean;
};
export type KbGraph = {
  project: { id: string; name: string }; hub: string; notes: KbNote[]; edges: [string, string, string, number][];
  areas: Record<string, { name: string; groups: [string, string[]][] }>; sources: Record<string, string>; link_types: Record<string, string>;
};
/** Предложение агента в проекте с проверкой заметок: в базу знаний попадёт, когда человек примет. */
export type NoteProposal = { id: number; project_id: string; content: string; fields: { title?: string | null; area?: string | null; tags?: string; source_ref?: string | null }; created_at: number };
export type NoteInput = { content: string; title?: string | null; area?: string | null; tags?: string; grp?: string | null; source_ref?: string | null; pinned?: boolean };

export type AppConfig = {
  mode: string;
  me: { id: string; username: string; display_name: string; role: string };
  models: string[];
  default_model: string;
  llm_ready: string[];
  provider_titles?: Record<string, string>;
  custom_endpoints?: { id: string; name: string; base_url: string; models: string[] }[];
  approval_mode: string;
  providers: Record<string, { ok: boolean; login?: string; error?: string }>;
  [k: string]: unknown;
};

export type Skill = { name: string; description: string; body?: string; [k: string]: unknown };
export type UsageMember = {
  user_id: string | null; name: string; me: boolean; requests: number; launched_usd: number; launched_tokens: number;
  paid_usd: number; paid_tokens: number; paid_for_others_usd: number;
};
export type UsageModel = { model: string; usd: number; tokens: number; requests: number };
export type UsageReport = { period: string; since: number; members: UsageMember[]; models: UsageModel[]; total_usd: number; total_tokens: number };
export type MediaJob = {
  id: string; conversation_id: string; attachment_id: string; kind: "transcribe" | "pdf"; status: string; progress: number;
  provider: string; error: string; options: { start?: number; end?: number };
  checkpoint: { pages_done?: number; pages_total?: number; next_chunk?: number }; result: Record<string, unknown>;
};
export type ScheduleKind = "hourly" | "daily" | "weekly" | "once";
export type Schedule = {
  id: string; project_id: string; conversation_id: string | null; title: string; prompt: string; model: string; kind: ScheduleKind;
  at_time: string; weekdays: number[]; tz: string; run_at: number | null; next_at: number | null; enabled: boolean;
  last_run_at: number | null; last_status: string | null; description: string;
};
export type ScheduleInput = Partial<Pick<Schedule, "title" | "prompt" | "kind" | "at_time" | "weekdays" | "tz" | "run_at" | "model" | "enabled" | "conversation_id">>;
/** Проект целиком для переноса: инструкции, скилы и заметки (формат fugu-deck-project/1). */
export type ProjectExport = { format: string; name: string; description: string; instructions: string; skills: unknown[]; memories: unknown[] };

/** Агент пространства: имя, модель («» — модель чата), инструкции, доступы и скилы («*» — все). */
export type AgentTool = "git" | "ssh" | "terminal" | "memory" | "files" | "skills" | "mcp" | "web" | "media" | "drive" | "webhook";
/** Подтверждения действий агента: "" — как на сервере; sign — с подписью; tap — без подписи; dangerous — только опасные; none — без подтверждений. */
export type AgentApprovals = "" | "sign" | "tap" | "dangerous" | "none";
export type AgentApprovalAction = "commit_files" | "create_pull_request" | "create_branch" | "create_repo" | "project_repo_set" |
  "memory_save" | "memory_update" | "memory_link" | "memory_delete" | "create_file" | "delegate" | "mcp" |
  "transcribe_media" | "process_pdf" | "media_cancel" | "drive_import" | "webhook_send" | "terminal_exec";
export type SpaceAgent = {
  id: string; name: string; model: string; instructions: string; tools: AgentTool[]; skills: string[];
  approvals?: AgentApprovals; approval_rules?: Partial<Record<AgentApprovalAction, AgentApprovals>>;
};

/** Найденная заметка; linked_to — найдена не по словам, а как связанная с заметкой linked_to. */
export type FoundNote = {
  id: number; project_id: string; project_name?: string; title?: string | null; content: string; area?: string; tags: string;
  linked_to?: number; link_type?: string; truncated?: boolean; source?: string; last_checked?: number | null;
  verification_state?: NoteVerificationState; can_verify?: boolean;
};

export type RepoRef = { provider: "github" | "gitlab"; repo: string };
export type RepoInfo = { full_name: string; private?: boolean; description?: string | null; url?: string; updated_at?: string };
export type ReposByProvider = Record<string, { ok: boolean; repos?: RepoInfo[]; error?: string }>;

export type ApprovalRequest = Extract<RunEvent, { type: "approval_request" }>;

const enc = encodeURIComponent;

export type CustomEndpointInput = { id: string; name: string; base_url: string; models: string[]; api_key: string };
export type SendOptions = {
  fallbackModels?: string[];
  scenario?: { kind: "code-review-summary"; worker: string; review: string; summary: string };
};

export class DeckApi {
  constructor(readonly s: DeviceSession) {}

  config = () => this.s.request<AppConfig>("GET", "/api/config");
  webhookSend = (text: string) => this.s.request<{ ok: boolean; status: number }>("POST", "/api/webhook/send", { text });
  refreshModels = (provider: string) => this.s.request<{ models: string[]; total: number }>("POST", `/api/models/refresh?provider=${enc(provider)}`);
  addModelEndpoint = (value: CustomEndpointInput) => this.s.request("POST", "/api/models/endpoints", value);
  deleteModelEndpoint = (id: string) => this.s.request("DELETE", `/api/models/endpoints/${enc(id)}`);
  projects = () => this.s.request<Project[]>("GET", "/api/projects");
  createProject = (name: string, description = "") => this.s.request<Project>("POST", "/api/projects", { name, description });
  conversations = (pid: string) => this.s.request<Conversation[]>("GET", `/api/projects/${enc(pid)}/conversations`);
  createConversation = (pid: string, model?: string, agentId?: string, mode: "legacy" | "universal" = "universal") =>
    this.s.request<Conversation>("POST", `/api/projects/${enc(pid)}/conversations`, { model: model || null, agent_id: agentId || null, mode });
  agents = () => this.s.request<SpaceAgent[]>("GET", "/api/agents");
  saveAgent = (id: string, a: Partial<Omit<SpaceAgent, "id">>) => this.s.request<SpaceAgent>("PUT", `/api/agents/${enc(id)}`, a);
  deleteAgent = (id: string) => this.s.request("DELETE", `/api/agents/${enc(id)}`);
  setConversationAgent = (cid: string, agentId: string) => this.s.request<Conversation>("PATCH", `/api/conversations/${enc(cid)}`, { agent_id: agentId });
  conversation = (cid: string, page?: { before?: number; limit?: number }) => {
    const query = new URLSearchParams();
    if (page?.before !== undefined) query.set("before", String(page.before));
    if (page?.limit !== undefined) query.set("limit", String(page.limit));
    const suffix = query.size ? `?${query}` : "";
    return this.s.request<ConversationFull>("GET", `/api/conversations/${enc(cid)}${suffix}`);
  };
  // ---- база знаний: заметки проекта со связями (агент: /api/projects/<id>/kb, /api/memory) ----
  kb = (pid: string) => this.s.request<KbGraph>("GET", `/api/projects/${enc(pid)}/kb`);
  addNote = (pid: string, n: NoteInput) => this.s.request<{ id: number }>("POST", `/api/projects/${enc(pid)}/memory`, n);
  updateNote = (mid: number, n: Partial<NoteInput> & { stale?: boolean }) => this.s.request("PATCH", `/api/memory/${mid}`, n);
  verifyNote = (mid: number) => this.s.request<NoteVerification>("POST", `/api/memory/${mid}/verify`);
  deleteNote = (mid: number) => this.s.request("DELETE", `/api/memory/${mid}`);
  linkNotes = (from: number, to: number, type: string) => this.s.request("POST", `/api/memory/${from}/links`, { to, type });
  searchNotes = (pid: string, q: string) =>
    this.s.request<FoundNote[]>("GET", `/api/projects/${enc(pid)}/memory?linked=true&q=${encodeURIComponent(q)}`);
  exportObsidian = (pid: string) => this.s.request<{ filename: string; size: number; data: string }>("GET", `/api/projects/${enc(pid)}/kb/obsidian`);
  importObsidian = (pid: string, data: string) => this.s.request<{ created: number; links: number }>("POST", `/api/projects/${enc(pid)}/kb/obsidian`, { data });
  unlinkNotes = (a: number, b: number, type?: string) => this.s.request("DELETE", `/api/memory/${a}/links/${b}${type ? `?type=${enc(type)}` : ""}`);

  renameConversation = (cid: string, title: string) => this.s.request<Conversation>("PATCH", `/api/conversations/${enc(cid)}`, { title });
  /** Перенести чат в другой проект (нужна роль редактора в обоих). */
  moveConversation = (cid: string, projectId: string) => this.s.request<Conversation>("PATCH", `/api/conversations/${enc(cid)}`, { project_id: projectId });
  /** Репозитории пользователя на GitHub/GitLab (по его токенам). */
  repos = (q = "") => this.s.request<ReposByProvider>("GET", `/api/repos${q ? `?q=${enc(q)}` : ""}`, undefined, { timeoutMs: 60000 });
  workspaceFiles = (provider: string, repo: string, ref = "", path = "") =>
    this.s.request<{ ref: string; files: string[]; truncated?: boolean }>("GET", `/api/workspace/repos/${enc(provider)}/files?repo=${enc(repo)}&ref=${enc(ref)}&path=${enc(path)}`);
  workspaceFile = (provider: string, repo: string, path: string, ref = "") =>
    this.s.request<{ path: string; content: string; size: number; truncated: boolean }>("GET", `/api/workspace/repos/${enc(provider)}/file?repo=${enc(repo)}&path=${enc(path)}&ref=${enc(ref)}`);
  workspaceDiff = (provider: string, repo: string, base: string, head: string) =>
    this.s.request<{ base: string; head: string; ahead_by: number; behind_by: number; files: { path: string; status: string; patch: string }[] }>("GET", `/api/workspace/repos/${enc(provider)}/diff?repo=${enc(repo)}&base=${enc(base)}&head=${enc(head)}`);
  workspaceCi = (provider: string, repo: string, ref = "") =>
    this.s.request<{ name: string; status: string; conclusion?: string; branch?: string; url: string; created_at: string }[]>("GET", `/api/workspace/repos/${enc(provider)}/ci?repo=${enc(repo)}&ref=${enc(ref)}`);
  workspaceRuns = () => this.s.request<{ run_id: string; conversation_id: string; project_id: string; model: string; status: string; started_at: number; finished_at?: number | null; scenario: boolean; terminal: boolean; step: number; pending_approvals: number; total_tokens: number; total_cost_usd: number; capabilities: string[] }[]>("GET", "/api/workspace/runs");
  terminalServers = (cid: string) => this.s.request<{ servers: { id: string; name?: string; host?: string }[] }>("GET", `/api/terminal/servers?cid=${enc(cid)}`);
  terminalExec = (value: { cid: string; server: string; command: string; why: string; preview?: string; session_id?: string; require_signature?: boolean }) =>
    this.s.request<{ run_id: string }>("POST", "/api/terminal/exec", value);
  localTerminalExec = (value: { cid: string; device_id: string; command: string; cwd: string; shell: string; timeout_seconds: number; wait?: boolean; why?: string; require_signature?: boolean }) =>
    this.s.request<{ run_id: string }>("POST", "/api/terminal/local/exec", value);
  deviceTerminalPoll = (capabilities: TerminalCapabilities, waitSeconds = 20) =>
    this.s.request<{ job: DeviceTerminalJob | null; inputs?: { input_id: string; job_id: string; input: string; press_enter: boolean }[]; stop_jobs: string[]; server_time: number }>("POST", "/api/device-terminal/poll", {
      device_id: capabilities.device_id, platform: capabilities.platform, shells: capabilities.shells,
      mode: capabilities.mode, root: capabilities.root, agent_signature: capabilities.agent_signature, wait_seconds: waitSeconds,
    }, { timeoutMs: (waitSeconds + 15) * 1000 });
  deviceTerminalResult = (id: string, value: { device_id: string; done: boolean; status: string; output: string; error?: string; exit_code?: number | null; channel?: "local" | "attached" | "dedicated"; remote_cwd?: string }) =>
    this.s.request<DeviceTerminalJob>("POST", `/api/device-terminal/jobs/${enc(id)}/result`, value, { timeoutMs: 90000 });
  deviceTerminalDevices = () => this.s.request<{ devices: TerminalCapabilities[] }>("GET", "/api/device-terminal/devices");
  deviceTerminalJobs = (deviceId = "") => this.s.request<{ jobs: DeviceTerminalJob[] }>("GET", `/api/device-terminal/jobs${deviceId ? `?device_id=${enc(deviceId)}` : ""}`);
  deviceTerminalJob = (id: string) => this.s.request<DeviceTerminalJob>("GET", `/api/device-terminal/jobs/${enc(id)}`);
  stopDeviceTerminalJob = (id: string) => this.s.request<DeviceTerminalJob>("POST", `/api/device-terminal/jobs/${enc(id)}/stop`);
  setProjectRepos = (pid: string, repos: RepoRef[]) => this.s.request<Project>("PATCH", `/api/projects/${enc(pid)}`, { repos });
  proposals = (pid: string) => this.s.request<NoteProposal[]>("GET", `/api/projects/${enc(pid)}/kb/proposals`);
  acceptProposal = (id: number) => this.s.request("POST", `/api/kb/proposals/${id}/accept`);
  rejectProposal = (id: number) => this.s.request("DELETE", `/api/kb/proposals/${id}`);
  updateProject = (pid: string, f: { name?: string; description?: string; instructions?: string; kb_review?: boolean }) => this.s.request<Project>("PATCH", `/api/projects/${enc(pid)}`, f);
  exportProject = (pid: string) => this.s.request<ProjectExport>("GET", `/api/projects/${enc(pid)}/export`);
  importProject = (data: ProjectExport) => this.s.request<Project>("POST", "/api/projects/import", data, { timeoutMs: 120000 });

  // ---- скилы агента (общие на пространство; править может владелец) ----
  skills = () => this.s.request<{ writable: boolean; items: Skill[] }>("GET", "/api/skills");
  skill = (name: string) => this.s.request<Skill>("GET", `/api/skills/${enc(name)}`);
  saveSkill = (name: string, description: string, body: string, renameFrom?: string) =>
    this.s.request<Skill>("PUT", `/api/skills/${enc(name)}`, { description, body, rename_from: renameFrom || null });
  deleteSkill = (name: string) => this.s.request("DELETE", `/api/skills/${enc(name)}`);

  usage = (period: "today" | "week" | "month" | "all") => this.s.request<UsageReport>("GET", `/api/usage/members?period=${period}`);
  audit = () => this.s.request<{ id: number; ts: number; tool: string; args: Record<string, unknown>; approved: boolean | null; ok: boolean; summary: string }[]>("GET", "/api/audit?limit=200");
  sync = () => this.s.request<{ data: string; updated_at: number; revision?: number }>("GET", "/api/sync");
  putSync = (data: string, baseUpdatedAt: number | null, baseRevision: number | null = null) =>
    this.s.request<{ updated_at: number; revision?: number }>("PUT", "/api/sync", { data, base_updated_at: baseUpdatedAt, base_revision: baseRevision });

  // ---- задания по расписанию ----
  schedules = (pid: string) => this.s.request<Schedule[]>("GET", `/api/projects/${enc(pid)}/schedules`);
  createSchedule = (pid: string, v: ScheduleInput) => this.s.request<Schedule>("POST", `/api/projects/${enc(pid)}/schedules`, v);
  updateSchedule = (id: string, v: ScheduleInput) => this.s.request<Schedule>("PATCH", `/api/schedules/${enc(id)}`, v);
  deleteSchedule = (id: string) => this.s.request("DELETE", `/api/schedules/${enc(id)}`);
  runSchedule = (id: string) => this.s.request<Schedule>("POST", `/api/schedules/${enc(id)}/run`);

  /** Удалить чат со всей перепиской и вложениями; идущее задание агента в нём останавливается. */
  deleteConversation = (cid: string) => this.s.request<{ ok: boolean }>("DELETE", `/api/conversations/${enc(cid)}`);
  send = (cid: string, content: string, model?: string, attachmentIds: string[] = [], options: SendOptions = {}) =>
    this.s.request<{ run_id: string }>("POST", `/api/conversations/${enc(cid)}/messages`, {
      content, model: model || null, attachment_ids: attachmentIds,
      fallback_models: options.fallbackModels || [], scenario: options.scenario || null,
    });
  /** Загрузить вложение в чат: маленький файл — одним запросом, большой — частями (attachments.ts, uploadFile). */
  upload = (cid: string, f: PickedFile, read: FileReader, onProgress?: (done: number, total: number) => void, options?: UploadOptions) =>
    uploadFile((m, p, b, o) => this.s.request(m, p, b, o), cid, f, read, onProgress, options);
  /** Кусок вложения (base64) — для скачивания на телефон. */
  attachmentChunk = (aid: string, offset: number) =>
    this.s.request<Uploaded & { data: string; offset: number; eof: boolean }>("GET", `/api/attachments/${enc(aid)}/chunk?offset=${offset}`, undefined, { timeoutMs: 90000 });
  /** Содержимое вложения (предпросмотр картинки): JSON с base64 — как и загрузка. */
  attachment = (aid: string) =>
    this.s.request<Uploaded & { data: string }>("GET", `/api/attachments/${enc(aid)}/json`, undefined, { timeoutMs: 120000 });
  deleteProject = (pid: string) => this.s.request<{ ok: boolean }>("DELETE", `/api/projects/${enc(pid)}`);
  /** Сменить модель чата (личное пространство; в общем — через предложение и спонсора). */
  setModel = (cid: string, model: string) => this.s.request<{ applied: boolean }>("POST", `/api/conversations/${enc(cid)}/model`, { model });
  /** Продолжить прерванное задание (агент перезапускался): та же переписка, без нового сообщения. */
  retry = (cid: string) => this.s.request<{ run_id: string }>("POST", `/api/conversations/${enc(cid)}/retry`);
  cancel = (rid: string) => this.s.request("POST", `/api/runs/${enc(rid)}/cancel`);
  mediaJobs = (cid: string) => this.s.request<MediaJob[]>("GET", `/api/conversations/${enc(cid)}/media-jobs`);
  artifacts = async (cid: string): Promise<ArtifactRecord[]> => parseArtifacts(await this.s.request("GET", `/api/conversations/${enc(cid)}/artifacts`));
  artifactRevisions = async (aid: string): Promise<{ artifact: ArtifactRecord; revisions: { revision: number; blocks: ArtifactBlock[]; created_at: number }[] }> => {
    const value = await this.s.request<{ artifact: unknown; revisions: { revision: number; blocks: ArtifactBlock[]; created_at: number }[] }>("GET", `/api/artifacts/${enc(aid)}/revisions`);
    const artifact = parseArtifact(value.artifact);
    return { artifact, revisions: value.revisions.map((revision) => ({ ...revision, blocks: parseArtifact({ ...artifact, revision: revision.revision, blocks: revision.blocks }).blocks })) };
  };
  cancelMedia = (jid: string) => this.s.request<MediaJob>("POST", `/api/media-jobs/${enc(jid)}/cancel`);

  /**
   * Подтверждение инструмента. «Разрешить» подписывается ключом подтверждения (биометрия):
   * подписываем хэш тех аргументов, которые человек видит на экране, — сервер сверит со своими.
   * «Отклонить» подписи не требует: это безопасное направление.
   */
  async approve(req: ApprovalRequest, approve: boolean, comment = "", typedServer?: string) {
    const path = `/api/approvals/${enc(req.approval_id)}`;
    if (!approve) return this.s.request("POST", path, { approve: false, comment });
    if (req.nosign && !req.sign) return this.s.request("POST", path, { approve: true, comment }); // агент «без подписи»
    if (req.sign) {
      // Команда на сервере: подпись предназначена ssh-gateway и покрывает саму команду, а не «разрешение инструмента».
      return this.s.request("POST", path, { approve: true, comment, ...(await this.s.signCommand(req.sign, typedServer)) });
    }
    // Формат подписи зависит от того, кто её проверяет: одиночный сервер — сам, пространство кластера — через keyguard.
    const signed = await this.s.signApproval({ approvalId: req.approval_id, tool: req.name, argsHash: argsHash(req.args), title: req.title || req.name });
    return this.s.request("POST", path, { approve: true, comment, ...signed });
  }

  devices = () => this.s.request<DeviceRow[]>("GET", "/api/devices");

  async revokeDevice(did: string, name: string) {
    const signed = await this.s.signAction({ type: "revoke_device", target: did }, `Отозвать «${name}»`);
    return this.s.request("POST", `/api/devices/${enc(did)}/revoke`, signed);
  }

  renewCert = (csr: string) => this.s.request<{ cert_pem: string; ca_pem: string; expires: number }>("POST", "/api/devices/cert", { csr });
  invite = () => this.s.request<{ link: string; url: string; fingerprint: string }>("GET", "/api/server/invite");

  /** Следить за запуском агента: события с seq, после обрыва продолжаем с последнего. */
  followRun(rid: string, onEvent: (e: RunEvent) => void, on: { onEnd?(err?: Error): void; onState?(s: string): void } = {}) {
    let after = 0;
    let finished = false;
    let handle: { close(): void } | null = null;
    const finish = (err?: Error) => {
      if (finished) return;
      finished = true;
      handle?.close();
      on.onEnd?.(err);
    };
    handle = this.s.sse(
      () => `/api/runs/${enc(rid)}/events?after=${after}`,
      {
        onMessage: (m) => {
          if (!m.data) return;
          let e: RunEvent;
          try {
            e = JSON.parse(m.data);
          } catch {
            return;
          }
          if (typeof e.seq === "number") after = Math.max(after, e.seq + 1);
          onEvent(e);
          if (e.type === "done" || e.type === "cancelled" || e.type === "error") finish();
        },
        onEnd: finish,
        onState: on.onState,
      },
    );
    return { close() { finished = true; handle.close(); } };
  }

  /** Общий поток изменений: новые чаты, запросы на подтверждение, присутствие. */
  followUpdates(onEvent: (e: any) => void, deviceTag: string) {
    return this.s.sse(() => `/api/events?device_id=${enc(deviceTag)}`, {
      onMessage: (m) => {
        try {
          onEvent(JSON.parse(m.data));
        } catch {}
      },
    });
  }
}
