import { appSectionPath, type SpaceKind } from "./navigation";

export type ClientCommand = {
  id: string;
  title: string;
  hint: string;
  path: string;
  areas: string[];
};

export function clientCommands({ sid, cluster = null, kind = "standalone", projectId = "" }: {
  sid?: string;
  cluster?: string | null;
  kind?: SpaceKind;
  projectId?: string;
} = {}): ClientCommand[] {
  const out: ClientCommand[] = [
    { id: "home", title: "Главное меню", hint: "Подключения, пространства, вход и регистрация", path: "/", areas: ["auth.connections", "space.selection", "space.launch", "navigation.global"] },
    { id: "add", title: "Добавить сервер", hint: "Ссылка-приглашение и регистрация", path: "/add", areas: ["auth.enrollment"] },
    { id: "scan", title: "Сканировать QR", hint: "Подключение по QR-приглашению", path: "/scan", areas: ["auth.enrollment"] },
    { id: "modules", title: "Модули", hint: "Каталог, конструктор, безопасность и E2EE", path: "/modules", areas: ["modules.core", "modules.autonomy"] },
    { id: "settings", title: "Параметры приложения", hint: "Темы, уведомления, устройство, сборка и обновления", path: "/settings", areas: ["app.settings", "app.updates"] },
  ];
  if (!sid) return out;
  out.push(
    { id: "chats", title: "Чаты", hint: "Universal и прежние чаты, вложения, модели и подтверждения", path: `/s/${sid}/chats`, areas: ["chat.core", "chat.attachments", "chat.models"] },
    { id: "activity", title: "Активность", hint: "Активные и завершённые запуски, остановка и продолжение", path: `/s/${sid}/tasks`, areas: ["runs.center"] },
    { id: "results", title: "Результаты", hint: "Файлы, документы, медиа-задачи, прогресс и сохранение", path: `/s/${sid}/results`, areas: ["media.core"] },
    { id: "projects", title: "Проекты", hint: "Создание, импорт/экспорт, чаты и репозитории", path: `/s/${sid}`, areas: ["projects.core"] },
    { id: "workspace", title: "Workspace", hint: "Файлы репозитория, Git diff, CI и задачи", path: `/s/${sid}/workspace`, areas: ["workspace.git"] },
    { id: "terminal", title: "Терминал устройства", hint: "Полный доступ, живой вывод, stop и общий журнал", path: `/s/${sid}/terminal?kind=device`, areas: ["workspace.local-terminal"] },
    { id: "ssh", title: "SSH", hint: "Persistent SSH, серверные команды и журнал", path: `/s/${sid}/terminal?kind=ssh`, areas: ["workspace.ssh"] },
    { id: "models", title: "Модели", hint: "Каталог, провайдеры, роли, избранное и fallback", path: `/s/${sid}/prefs?tab=models`, areas: ["models.catalog"] },
    { id: "repos", title: "Git и репозитории", hint: "GitHub/GitLab, приватные репозитории и связи с проектами", path: `/s/${sid}/prefs?tab=repos`, areas: ["repositories.catalog"] },
    { id: "connections", title: "Подключения", hint: "AI/Git ключи, Drive, webhook, MCP и сетевой доступ", path: appSectionPath("access", { sid, cluster, kind }), areas: ["access.keys", "access.drive-webhook", "access.network"] },
    { id: "servers", title: "Серверы", hint: "SSH, устройства сервера, отпечатки и отзыв", path: appSectionPath("servers", { sid, cluster, kind }), areas: ["workspace.ssh"] },
    { id: "permissions", title: "Разрешения", hint: "Агенты, участники, устройства и подтверждения", path: appSectionPath("permissions", { sid, cluster, kind }), areas: ["permissions.agents", "permissions.team"] },
    { id: "skills", title: "Скилы агента", hint: "Навыки и инструкции агента", path: `/s/${sid}/skills`, areas: ["permissions.agents"] },
    { id: "usage", title: "Расходы", hint: "Токены, cached tokens, модели, участники и лимиты", path: `/s/${sid}/usage`, areas: ["usage.core"] },
  );
  if (projectId) out.push(
    { id: "knowledge", title: "База знаний проекта", hint: "Поиск, связи, источники, ревизии и проверка актуальности", path: `/s/${sid}/kb/${projectId}`, areas: ["projects.knowledge"] },
    { id: "schedule", title: "Расписания проекта", hint: "Фоновые задания и расписания агента", path: `/s/${sid}/sched/${projectId}`, areas: ["projects.knowledge"] },
  );
  if (cluster) out.push(
    { id: "cluster", title: "Все интеграции кластера", hint: "Ключи, Drive, участники и устройства", path: `/cluster/${cluster}`, areas: ["access.keys", "permissions.team"] },
    { id: "mcp", title: "MCP", hint: "Подключённые MCP-серверы", path: `/mcp/${cluster}`, areas: ["access.network"] },
    { id: "egress", title: "Разрешённые домены", hint: "Сетевой доступ агента", path: `/egress/${cluster}`, areas: ["access.network"] },
    { id: "devices", title: "Устройства", hint: "Pairing, device approval и отзыв", path: `/devices/${cluster}`, areas: ["permissions.team"] },
  );
  return out;
}
