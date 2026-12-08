const ICONS = {
  plus: '<path d="M12 5v14M5 12h14"/>',
  chat: '<path d="M20 15a3 3 0 0 1-3 3H9l-5 3v-6a3 3 0 0 1-1-2V6a3 3 0 0 1 3-3h11a3 3 0 0 1 3 3z"/>',
  activity: '<path d="M3 12h4l2-7 4 14 2-7h6"/>',
  folder: '<path d="M3 6a2 2 0 0 1 2-2h5l2 3h7a2 2 0 0 1 2 2v9a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2z"/>',
  result: '<path d="M6 3h9l4 4v14H6zM14 3v5h5M9 13h6M9 17h6"/>',
  modules: '<path d="m12 3 8 4.5v9L12 21l-8-4.5v-9zM4 7.5l8 4.5 8-4.5M12 12v9"/>',
  settings: '<circle cx="12" cy="12" r="3"/><path d="M19.4 15a1.7 1.7 0 0 0 .3 1.9l.1.1-2.8 2.8-.1-.1a1.7 1.7 0 0 0-1.9-.3 1.7 1.7 0 0 0-1 1.6v.2h-4V21a1.7 1.7 0 0 0-1-1.6 1.7 1.7 0 0 0-1.9.3l-.1.1L4.2 17l.1-.1a1.7 1.7 0 0 0 .3-1.9A1.7 1.7 0 0 0 3 14H2.8v-4H3a1.7 1.7 0 0 0 1.6-1 1.7 1.7 0 0 0-.3-1.9L4.2 7 7 4.2l.1.1a1.7 1.7 0 0 0 1.9.3A1.7 1.7 0 0 0 10 3V2.8h4V3a1.7 1.7 0 0 0 1 1.6 1.7 1.7 0 0 0 1.9-.3l.1-.1L19.8 7l-.1.1a1.7 1.7 0 0 0-.3 1.9 1.7 1.7 0 0 0 1.6 1h.2v4H21a1.7 1.7 0 0 0-1.6 1z"/>',
  search: '<circle cx="10.5" cy="10.5" r="6.5"/><path d="m16 16 5 5"/>',
  chevron: '<path d="m9 5 7 7-7 7"/>',
  down: '<path d="m6 9 6 6 6-6"/>',
  arrow: '<path d="M5 12h14M13 6l6 6-6 6"/>',
  back: '<path d="M19 12H5M11 6l-6 6 6 6"/>',
  close: '<path d="m6 6 12 12M18 6 6 18"/>',
  check: '<path d="m5 12 4 4L19 6"/>',
  git: '<circle cx="6" cy="5" r="2"/><circle cx="18" cy="6" r="2"/><circle cx="6" cy="19" r="2"/><path d="M6 7v10M8 9c5 0 3-3 8-3"/>',
  terminal: '<path d="m4 6 6 6-6 6M12 18h8"/>',
  file: '<path d="M6 3h9l4 4v14H6zM14 3v5h5"/>',
  ci: '<circle cx="12" cy="12" r="9"/><path d="m8 12 3 3 5-6"/>',
  shield: '<path d="M12 3 4 6v6c0 5 3.5 8 8 9 4.5-1 8-4 8-9V6z"/><path d="m8 12 3 3 5-6"/>',
  model: '<path d="M8 4h8l1 4 4 1v6l-4 1-1 4H8l-1-4-4-1V9l4-1z"/><circle cx="12" cy="12" r="3"/>',
  link: '<path d="M10 13a5 5 0 0 0 7 0l2-2a5 5 0 0 0-7-7l-1 1M14 11a5 5 0 0 0-7 0l-2 2a5 5 0 0 0 7 7l1-1"/>',
  server: '<rect x="3" y="4" width="18" height="6" rx="2"/><rect x="3" y="14" width="18" height="6" rx="2"/><path d="M7 7h.01M7 17h.01M11 7h6M11 17h6"/>',
  users: '<circle cx="9" cy="8" r="4"/><path d="M2 21v-2a6 6 0 0 1 12 0v2M16 4a4 4 0 0 1 0 8M17 15a6 6 0 0 1 5 6"/>',
  key: '<circle cx="8" cy="15" r="4"/><path d="m11 12 9-9M16 7l3 3M14 9l2 2"/>',
  book: '<path d="M4 4a3 3 0 0 1 3-3h5v18H7a3 3 0 0 0-3 3zM20 4a3 3 0 0 0-3-3h-5v18h5a3 3 0 0 1 3 3z"/>',
  clock: '<circle cx="12" cy="12" r="9"/><path d="M12 7v5l3 2"/>',
  more: '<circle cx="5" cy="12" r="1"/><circle cx="12" cy="12" r="1"/><circle cx="19" cy="12" r="1"/>',
  attach: '<path d="m21 11-8 8a6 6 0 0 1-8-8l9-9a4 4 0 0 1 6 6l-9 9a2 2 0 0 1-3-3l8-8"/>',
  bell: '<path d="M18 8a6 6 0 0 0-12 0c0 7-3 7-3 9h18c0-2-3-2-3-9M10 21h4"/>',
  upload: '<path d="M12 16V3M7 8l5-5 5 5M4 15v5h16v-5"/>',
  drive: '<path d="m8 3-6 11 4 7h12l4-7-4-8h-6zM2 14h16M8 3l7 11M18 21l-7-11"/>',
  image: '<rect x="3" y="3" width="18" height="18" rx="2"/><circle cx="8" cy="8" r="2"/><path d="m21 15-5-5L5 21"/>',
  eye: '<path d="M2 12s4-7 10-7 10 7 10 7-4 7-10 7S2 12 2 12z"/><circle cx="12" cy="12" r="3"/>',
};
const I = (name, cls = "") => `<svg class="icon ${cls}" viewBox="0 0 24 24" aria-hidden="true">${ICONS[name] || ICONS.file}</svg>`;
const badge = (text, kind = "") => `<span class="badge ${kind}">${text}</span>`;
const dot = (kind = "ok") => `<span class="dot ${kind}"></span>`;
const screens = {
  "windows-chat": "Windows · Универсальный чат",
  "windows-workspace": "Windows · Diff, CI и терминал",
  "windows-approval": "Windows · Подтверждение действия",
  "windows-projects": "Windows · Проекты и знания",
  "windows-settings": "Windows · Настройки",
  "android-chats": "Android · Чаты и активность",
  "android-chat": "Android · Универсальный чат",
  "android-terminal": "Android · Терминал",
  "android-result": "Android · Результат и источники",
  "android-settings": "Android · Все настройки",
};

function navItem(icon, label, active = false, count = "") {
  return `<div class="nav-item ${active ? "active" : ""}">${I(icon)}<span>${label}</span>${count ? `<span class="count">${count}</span>` : ""}</div>`;
}

function desktopNav(active = "chats") {
  const recents = [
    ["Исправить Android CI", "работает · 2 мин", true],
    ["Отчёт по записи встречи", "готово · 48 мин", false],
    ["Настройка резервного сервера", "ждёт подтверждения", false],
    ["План поездки в Киото", "вчера", false],
  ];
  return `<aside class="desktop-nav">
    <div class="space-switch"><div class="space-logo">G</div><div class="grow"><div class="ellipsis" style="font-size:11px;font-weight:650">Ghostixel</div><div class="faint" style="font-size:9px;margin-top:2px">Личное пространство</div></div>${I("down", "small")}</div>
    <button class="btn new-chat">${I("plus")} Новый чат</button>
    <nav class="nav-primary">
      ${navItem("chat", "Чаты", active === "chats")}
      ${navItem("activity", "Активность", active === "activity", "3")}
      ${navItem("folder", "Проекты", active === "projects")}
      ${navItem("result", "Результаты", active === "results")}
    </nav>
    <div class="recent-block"><div class="section-label recent-label">Недавние</div><div class="recent-list">
      ${recents.map(([title, meta, on]) => `<div class="recent-item ${on ? "active" : ""}"><div class="ellipsis">${title}</div><div class="recent-meta">${title.includes("CI") ? dot("blue") : ""}${meta}</div></div>`).join("")}
    </div></div>
    <div class="nav-bottom">
      ${navItem("modules", "Модули", active === "modules")}
      ${navItem("settings", "Настройки", active === "settings")}
    </div>
  </aside>`;
}

function desktopShell({ active = "chats", title, subtitle = "", center, right = "", status = "Подключено" }) {
  return `<section class="desktop">
    <header class="window-title"><div class="window-brand"><div class="brand-cube">F</div><strong>Fugu Deck</strong>${badge("CLIENT 1.0")}</div><div class="window-title-center">${title}</div><div class="window-controls"><span>—</span><span>□</span><span>×</span></div></header>
    <div class="desktop-body">${desktopNav(active)}<section class="desktop-main">
      <header class="desktop-content-header"><div class="grow"><div class="desktop-content-title ellipsis">${title}</div>${subtitle ? `<div class="faint" style="font-size:9px;margin-top:3px">${subtitle}</div>` : ""}</div>${badge("Синхронизировано", "ok")}<div class="search-command">${I("search", "small")}<span>Команда или раздел</span><span class="key">Ctrl K</span></div></header>
      ${center}
    </section>${right}</div>
    <footer class="desktop-status">${dot()}<span>${status}</span><span>Ghostixel · защищённая сессия</span><span class="right">Fugu Deck 1.0 draft</span></footer>
  </section>`;
}

function runCard(compact = false) {
  return `<div class="card run-card ${compact ? "mobile-run" : ""}">
    <div class="run-head">${I("activity")}<div class="grow"><div class="run-title">Разбираюсь со сборкой Android</div><div class="run-subtitle">GitHub · CI · локальный терминал</div></div>${badge("выполняется", "blue")}</div>
    <div class="run-steps">
      <div class="run-step"><span class="step-check">✓</span><span>Нашёл последний коммит и связанный запуск CI</span><span class="detail">4 с</span></div>
      <div class="run-step"><span class="step-check">✓</span><span>Сопоставил ошибку с изменениями в workflow</span><span class="detail">8 с</span></div>
      <div class="run-step"><span class="step-current"></span><span>Проверяю исправление в локальном окружении</span><span class="detail">1:12</span></div>
    </div>
    <div class="run-footer">${I("terminal", "small")}<span class="muted" style="font-size:10px">Локальная проверка · только чтение и тесты</span><button class="btn small ghost" style="margin-left:auto">Остановить</button></div>
  </div>`;
}

function composer(mobile = false, value = "") {
  return `<div class="${mobile ? "mobile-composer" : "composer-wrap"}"><div class="${mobile ? "" : "composer"}">
    <div class="composer-input">${value || "Спросите что-нибудь или поставьте задачу…"}</div>
    <div class="composer-tools"><span class="composer-chip">${I("plus", "small")}</span><span class="composer-chip">${I("folder", "small")} Fugu Deck ${I("down", "small")}</span><span class="composer-chip">${I("model", "small")} Auto ${I("down", "small")}</span>${mobile ? "" : `<span class="composer-chip">${I("shield", "small")} По правилам</span>`}<span class="send">${I("arrow", "small")}</span></div>
  </div></div>`;
}

function terminalPanel() {
  return `<aside class="context-panel"><div class="context-tabs">
    <div class="context-tab">${I("result", "small")} Результат</div><div class="context-tab">${I("git", "small")} Diff <span class="num">3</span></div><div class="context-tab active">${I("terminal", "small")} Терминал</div><div class="context-tab">${I("file", "small")} Файлы</div>
  </div><div class="context-body"><div class="context-meta"><div class="row-between"><div><div class="card-title">Локальный терминал</div><div class="faint" style="font-size:9px;margin-top:3px">MYPC · рабочая папка проекта</div></div>${badge("online", "ok")}</div></div>
    <div class="terminal"><div class="terminal-tabs"><div class="terminal-tab active">${I("terminal", "small")} PowerShell</div><div class="terminal-tab">cmd</div><div class="terminal-tab">SSH</div><span style="margin-left:auto;color:var(--faint)">+</span></div>
      <div class="terminal-output"><span class="prompt">PS D:\work\fugu-deck-app&gt;</span> <span class="cmd">npm run android:check</span>

<span class="muted">Environment check · локально на MYPC</span>
✓ Node 22.18.0
✓ Android SDK найден
✓ Keystore не запрошен

<span class="error">✗ Workflow использует кэш старого пути</span>
  android-release.yml:42
  expected: mobile/android
  actual:   android

<span class="prompt">PS D:\work\fugu-deck-app&gt;</span> <span class="cmd">git diff --check</span>
<span class="success">✓ Ошибок форматирования нет</span>

<span class="muted">Агент подготовил изменение трёх файлов.
Публикация не запускалась.</span></div>
      <div class="terminal-input"><span>PS &gt;</span><span>Введите команду…</span></div>
    </div></div></aside>`;
}

function chatCenter(approval = false) {
  return `<div class="chat-scroll"><div class="chat-column">
    <div class="message user-message"><div class="avatar">ВЫ</div><div class="message-body"><div class="message-author">Вы <time>14:32</time></div><div class="message-text">Проверь, почему после последнего коммита падает Android-сборка, и подготовь исправление. Не публикуй релиз без моего подтверждения.</div></div></div>
    <div class="message"><div class="avatar agent">F</div><div class="message-body"><div class="message-author">Fugu <span class="badge">Auto · code</span><time>14:32</time></div><div class="message-text">Проверю последние изменения и лог CI. Сначала воспроизведу ошибку локально, затем покажу предлагаемый diff. Публиковать ничего не буду.</div>
      ${approval ? approvalCard() : runCard()}
    </div></div>
  </div></div>${composer(false, approval ? "Исправление готово. Можно посмотреть diff или попросить объяснение." : "")}`;
}

function approvalCard() {
  return `<div class="approval-card" style="margin-top:13px"><div class="approval-head"><div class="approval-symbol">${I("shield")}</div><div class="grow"><div class="card-title">Нужно подтверждение: коммит изменений</div><div class="muted" style="font-size:10px;margin-top:4px">Системное действие · подпись устройства</div></div>${badge("write", "warn")}</div>
    <div class="approval-body"><div class="muted" style="line-height:1.45;font-size:11px">Агент исправил путь кэша и проверил workflow. Следующий шаг изменит локальную Git-историю. Релиз и push не входят в это разрешение.</div>
      <div class="command-preview">git commit -m "fix: restore Android build cache path"<br><span class="faint">Репозиторий: stevv1e/fugu-deck-app<br>Файлы: 3 · Тесты: пройдены · Push: запрещён</span></div>
      <div class="row faint" style="font-size:9px">${I("shield", "small")} Подпись покрывает команду, аргументы и репозиторий</div>
      <div class="approval-actions"><button class="btn ghost">Отклонить</button><button class="btn primary">${I("key", "small")} Подписать коммит</button></div>
    </div></div>`;
}

function windowsChat(approval = false) {
  return desktopShell({ title: approval ? "Исправление Android CI · подтверждение" : "Исправление Android CI", subtitle: "Fugu Deck · GitHub и локальное устройство", center: chatCenter(approval), right: approval ? contextDetails() : terminalPanel() });
}

function contextDetails() {
  return `<aside class="context-panel"><div class="context-tabs"><div class="context-tab active">${I("shield", "small")} Безопасность</div><div class="context-tab">${I("activity", "small")} Журнал</div></div><div class="context-body"><div class="page-scroll" style="padding:15px"><div class="stack">
    <div class="card accent-card"><div class="section-label">Проверки перед коммитом</div><div class="stack" style="margin-top:12px"><div class="row">${I("check", "small")} Тесты workflow пройдены</div><div class="row">${I("check", "small")} Diff проверен агентом</div><div class="row">${I("check", "small")} Секреты не добавлены</div><div class="row">${I("check", "small")} Push и release не разрешены</div></div></div>
    <div><div class="section-label">Область разрешения</div><div class="card soft" style="margin-top:9px"><div class="row-between"><span class="muted">Операция</span><span class="mono">git commit</span></div><div class="divider" style="margin:10px 0"></div><div class="row-between"><span class="muted">Устройство</span><span>MYPC</span></div><div class="divider" style="margin:10px 0"></div><div class="row-between"><span class="muted">Одно действие</span>${badge("без повторного использования")}</div></div></div>
    <div class="faint" style="font-size:10px;line-height:1.5">Ответ модели не может подменить эту карточку. Отклонение оставит подготовленный diff без коммита.</div>
  </div></div></div></aside>`;
}

const diffLines = [
  ["18", "18", "      - uses: actions/setup-node@v4", ""],
  ["19", "19", "        with:", ""],
  ["20", "20", "          node-version: 22", ""],
  ["21", "", "          cache-dependency-path: package-lock.json", "del"],
  ["", "21", "          cache-dependency-path: mobile/package-lock.json", "add"],
  ["22", "22", "", ""],
  ["23", "23", "      - name: Install dependencies", ""],
  ["24", "24", "        run: npm ci", ""],
  ["25", "25", "        working-directory: mobile", ""],
];

function diffView() {
  return `<div class="workspace-content"><div class="file-tree"><div class="section-label" style="padding:3px 8px 10px">Изменённые файлы</div>
    <div class="file-item active">${I("file", "small")} android-release.yml <span class="accent" style="margin-left:auto">+1 −1</span></div><div class="file-item">${I("file", "small")} build.gradle <span class="accent" style="margin-left:auto">+4 −2</span></div><div class="file-item">${I("file", "small")} README.md <span class="accent" style="margin-left:auto">+3</span></div>
    <div class="section-label" style="padding:20px 8px 10px">Проект</div><div class="file-item">${I("folder", "small")} .github</div><div class="file-item">${I("folder", "small")} mobile</div><div class="file-item">${I("folder", "small")} backend</div>
  </div><div class="diff-view"><div class="diff-header"><div class="row-between"><div><div class="card-title mono">.github/workflows/android-release.yml</div><div class="faint" style="font-size:9px;margin-top:4px">Предлагаемое изменение · ещё не закоммичено</div></div>${badge("+1 −1", "ok")}</div></div><div class="diff-code">${diffLines.map(([a,b,code,kind]) => `<div class="diff-line ${kind}"><span class="n">${a}</span><span class="n">${b}</span><span class="code">${code || " "}</span></div>`).join("")}</div><div style="padding:12px 15px;border-top:1px solid var(--line)" class="row"><button class="btn small primary">Открыть полный diff</button><button class="btn small ghost">Прокомментировать</button><span class="faint" style="margin-left:auto;font-size:9px">Автоприменение отключено</span></div></div></div>`;
}

function windowsWorkspace() {
  return desktopShell({ active: "projects", title: "Workspace · Fugu Deck", subtitle: "3 изменённых файла · CI проверен", center: diffView(), right: terminalPanel() });
}

function windowsProjects() {
  const center = `<div class="page-scroll"><div class="page-inner"><div class="row-between"><div><div class="section-label">Контекст ваших задач</div><div class="page-title" style="margin-top:6px">Проекты</div><div class="page-description">Репозитории, знания и расписания подключаются к чату автоматически.</div></div><button class="btn primary">${I("plus")} Новый проект</button></div>
    <div class="stats-row"><div class="stat"><div class="section-label">Проектов</div><div class="stat-value">4</div></div><div class="stat"><div class="section-label">Источников знаний</div><div class="stat-value">28</div></div><div class="stat"><div class="section-label">Запланировано</div><div class="stat-value">3</div></div></div>
    <div class="project-grid"><div class="card project-card"><div class="project-icon">${I("git")}</div><div><div class="card-title">Fugu Deck</div><div class="muted" style="font-size:10px;margin-top:5px">Приложение, backend и инфраструктура</div></div><div class="row">${badge("2 репозитория")}${badge("12 заметок")}</div><button class="btn small ghost">Открыть Workspace ${I("arrow", "small")}</button></div>
    <div class="card project-card"><div class="project-icon">${I("book")}</div><div><div class="card-title">Исследования</div><div class="muted" style="font-size:10px;margin-top:5px">Документы, транскрипты и проверяемые источники</div></div><div class="row">${badge("16 заметок")}${badge("2 расписания", "blue")}</div><button class="btn small ghost">Знания и источники ${I("arrow", "small")}</button></div></div>
    <div class="card" style="margin-top:14px"><div class="row-between"><div><div class="card-title">Проверка актуальности знаний</div><div class="muted" style="font-size:10px;margin-top:4px">Источник меняется — агент должен отличать факт от старой заметки.</div></div>${badge("1 устаревший источник", "warn")}</div><div class="source" style="margin-top:10px"><span class="source-num">1</span><div class="grow"><div style="font-size:11px">Порядок публикации Android Release</div><div class="faint" style="font-size:9px;margin-top:4px">GitHub · recorded revision отличается от current · требуется проверка</div></div><button class="btn small ghost">Проверить</button></div></div>
  </div></div>`;
  return desktopShell({ active: "projects", title: "Проекты", center });
}

function settingsNav() {
  return `<div class="settings-nav"><div class="section-label settings-group" style="margin-top:0">Пространство</div>
    <div class="settings-link active">${I("model", "small")} Модели</div><div class="settings-link">${I("git", "small")} Git и репозитории</div><div class="settings-link">${I("link", "small")} Подключения</div><div class="settings-link">${I("server", "small")} Серверы и SSH</div><div class="settings-link">${I("shield", "small")} Агенты и разрешения</div><div class="settings-link">${I("users", "small")} Участники и устройства</div><div class="settings-link">${I("book", "small")} Скилы</div><div class="settings-link">${I("activity", "small")} Расходы</div>
    <div class="section-label settings-group">Приложение</div><div class="settings-link">${I("modules", "small")} Модули и E2EE</div><div class="settings-link">${I("settings", "small")} Оформление</div><div class="settings-link">${I("bell", "small")} Уведомления</div><div class="settings-link">${I("upload", "small")} Обновления</div><div class="settings-link">${I("key", "small")} Ключи устройства</div>
  </div>`;
}

function settingRow(icon, title, sub, value = "", toggle = false) {
  return `<div class="setting-row"><div class="setting-icon">${I(icon)}</div><div class="grow"><div style="font-size:12px;font-weight:600">${title}</div><div class="muted" style="font-size:10px;margin-top:4px">${sub}</div></div>${value ? badge(value) : ""}${toggle ? `<span class="toggle on"></span>` : ""}</div>`;
}

function windowsSettings() {
  const center = `<div class="settings-layout">${settingsNav()}<div class="settings-content"><div class="settings-inner"><div class="row-between"><div><div class="section-label">Настройки пространства</div><div class="page-title" style="margin-top:6px">Модели и маршрутизация</div><div class="page-description">Auto выбирает модель по задаче. Ручной выбор и все провайдеры остаются доступны.</div></div>${badge("12 провайдеров", "ok")}</div>
    <div class="card accent-card" style="margin-top:18px"><div class="row-between"><div><div class="card-title">Автоматический выбор</div><div class="muted" style="font-size:10px;margin-top:5px">Simple · Code · Complex · Media · fallback после ошибки</div></div><span class="toggle on"></span></div><div class="stats-row" style="margin:14px 0 0"><div class="stat"><div class="section-label">Обычные задачи</div><div style="margin-top:7px;font-size:12px">Быстрая модель</div></div><div class="stat"><div class="section-label">Код</div><div style="margin-top:7px;font-size:12px">Code + review</div></div><div class="stat"><div class="section-label">Медиа</div><div style="margin-top:7px;font-size:12px">По типу файла</div></div></div></div>
    <div style="margin-top:17px">${settingRow("model", "Каталог моделей", "50 моделей · поиск, избранное и недавние", "Открыть")}${settingRow("key", "Ключи провайдеров", "HPKE → keyguard · секреты не показываются модели", "8 задано")}${settingRow("activity", "Роли и fallback", "Исполнитель, независимое ревью и сводка", "Настроить")}${settingRow("users", "Модели общего пространства", "Предложение участникам, спонсор и лимиты", "Управление")}</div>
    <div class="card soft" style="margin-top:17px"><div class="row">${I("shield")}<div><div class="card-title">Auto меняет модель, но не права</div><div class="muted" style="font-size:10px;margin-top:4px">Инструменты загружаются по задаче и остаются ограничены настройками агента.</div></div></div></div>
  </div></div></div>`;
  return desktopShell({ active: "settings", title: "Настройки", center });
}

function phoneStatus() {
  return `<div class="phone-status"><span>14:35</span><span class="right">● ● ▰</span></div>`;
}
function phoneTabs(active = "chats") {
  return `<nav class="phone-bottom"><div class="phone-tab ${active === "chats" ? "active" : ""}">${I("chat")}Чаты</div><div class="phone-tab ${active === "projects" ? "active" : ""}">${I("folder")}Проекты</div><div class="phone-tab ${active === "activity" ? "active" : ""}">${I("activity")}Задачи</div><div class="phone-tab ${active === "more" ? "active" : ""}">${I("more")}Ещё</div></nav>`;
}
function phoneShell({ title, subtitle = "", content, tabs = "chats", back = false, headerRight = "", fab = false, before = "", after = "" }) {
  return `<div class="android-stage"><section class="phone">${phoneStatus()}<header class="phone-header">${back ? I("back") : `<div class="brand-cube">F</div>`}<div class="grow"><div class="phone-title ellipsis">${title}</div>${subtitle ? `<div class="phone-subtitle ellipsis">${subtitle}</div>` : ""}</div>${headerRight || I("more")}</header>${before}<div class="phone-content ${back ? "no-pad" : ""}">${content}</div>${after}${tabs ? phoneTabs(tabs) : ""}${fab ? `<div class="mobile-fab">${I("plus")}</div>` : ""}</section></div>`;
}

function androidChats() {
  const chats = [
    ["git", "Исправить Android CI", "Fugu проверяет исправление · 2 мин", "выполняется", "blue"],
    ["result", "Отчёт по записи встречи", "Transcript, решения и задачи · 48 мин", "готово", "ok"],
    ["server", "Настройка резервного сервера", "Нужна подпись команды · 1 ч", "подтверждение", "warn"],
    ["chat", "План поездки в Киото", "Маршрут на пять дней · вчера", "", ""],
    ["image", "Иллюстрация для лендинга", "4 варианта · вчера", "", ""],
  ];
  const content = `<div class="mobile-space"><div class="space-logo">G</div><div class="grow"><div style="font-size:11px;font-weight:650">Ghostixel</div><div class="faint" style="font-size:9px;margin-top:2px">Личное пространство · online</div></div>${I("down", "small")}</div><div class="mobile-search">${I("search", "small")} Поиск по всем чатам</div><div class="row-between" style="margin:4px 2px 6px"><span class="section-label">Недавние</span>${badge("3 активных", "blue")}</div>
    ${chats.map(([icon,title,sub,status,kind]) => `<div class="mobile-chat"><div class="mobile-chat-icon">${I(icon)}</div><div class="grow"><div class="row-between"><div class="mobile-chat-title ellipsis">${title}</div>${status ? badge(status, kind) : ""}</div><div class="mobile-chat-preview">${sub}</div></div></div>`).join("")}`;
  return phoneShell({ title: "Чаты", subtitle: "Все разговоры · без выбора режима", content, fab: true, headerRight: I("search") });
}

function androidChat() {
  const content = `<div class="mobile-conversation"><div class="mobile-message user">Найди причину ошибки Android CI и подготовь исправление. Релиз не публикуй.</div><div class="mobile-message agent"><div class="row" style="margin-bottom:7px"><div class="avatar agent" style="width:24px;height:24px">F</div><strong>Fugu</strong>${badge("Auto · code")}</div>Проверю коммит и лог CI, затем воспроизведу ошибку на компьютере. Покажу diff перед любыми изменениями.</div>${runCard(true)}<div class="card soft" style="padding:10px"><div class="row">${I("file", "small")}<div class="grow"><div style="font-size:10px">android-release.yml</div><div class="faint" style="font-size:9px;margin-top:2px">Найдена несовместимая настройка кэша</div></div>${I("chevron", "small")}</div></div></div>`;
  return phoneShell({ title: "Исправление Android CI", subtitle: "Fugu Deck · агент работает", content, back: true, tabs: "", after: composer(true) });
}

function androidTerminal() {
  const content = `<div class="mobile-terminal"><div class="mobile-terminal-meta"><div class="row-between"><div class="row">${badge("Устройство", "ok")}${badge("App-private")}</div>${I("settings", "small")}</div><div class="faint" style="font-size:9px;margin-top:8px">Android · без root · очищенное окружение</div></div><div class="terminal-tabs"><div class="terminal-tab active">${I("terminal", "small")} Shell</div><div class="terminal-tab">SSH</div><div class="terminal-tab">Журнал</div><span style="margin-left:auto;color:var(--faint)">+</span></div>
    <div class="mobile-terminal-output"><span class="accent">~/workspace $</span> ls -la
<span class="muted">drwx------  2 fugu fugu  4096 reports</span>
<span class="muted">-rw-------  1 fugu fugu 18240 transcript.txt</span>
<span class="muted">-rw-------  1 fugu fugu  4218 summary.md</span>

<span class="accent">~/workspace $</span> cat summary.md
<span class="muted"># Итоги встречи

1. Исправить кэш Android CI.
2. Проверить обновление на устройстве.
3. Опубликовать после подтверждения.</span>

<span class="accent">~/workspace $</span> <span class="muted">Только файлы приложения. Write/danger требуют подписи.</span></div>
    <div class="extra-keys"><span class="extra-key">ESC</span><span class="extra-key">TAB</span><span class="extra-key">CTRL</span><span class="extra-key">↑</span><span class="extra-key">↓</span><span class="extra-key">←</span><span class="extra-key">→</span><span class="extra-key">/</span><span class="extra-key">-</span></div><div class="mobile-command"><span>$</span><span class="muted">Введите команду…</span></div></div>`;
  return phoneShell({ title: "Терминал", subtitle: "Это устройство · online", content, back: true, tabs: "" });
}

function androidResult() {
  const content = `<div style="padding:14px;overflow:hidden"><div class="report-hero"><div class="row-between">${badge("Результат · отчёт", "ok")}${I("more")}</div><div class="report-title">Итоги продуктовой встречи</div><div class="muted" style="font-size:10px">48 минут аудио · 6 решений · 4 задачи</div><div class="row" style="margin-top:13px"><button class="btn small ghost">Экспорт</button><button class="btn small ghost">Открыть transcript</button></div></div>
    <div class="report-section"><h3>Ключевые решения</h3><p>Новый клиент строится вокруг универсального чата. Пользователь не выбирает инженерный режим: возможности подключаются по задаче.</p><p>Существующие подтверждения и границы устройств сохраняются.</p></div>
    <div class="report-section"><h3>Следующие действия</h3><p>□ Утвердить UX-макеты Windows и Android</p><p>□ Проверить универсальный запуск на реальных задачах</p><p>□ Сохранить feature parity перед beta</p></div>
    <div class="report-section"><h3>Источники</h3><div class="source"><span class="source-num">1</span><div><div style="font-size:10px">Transcript · 00:12:40–00:18:20</div><div class="faint" style="font-size:9px;margin-top:4px">Обсуждение единого интерфейса</div></div></div><div class="source"><span class="source-num">2</span><div><div style="font-size:10px">Transcript · 00:31:05–00:35:12</div><div class="faint" style="font-size:9px;margin-top:4px">Безопасность и подтверждения</div></div></div></div>
  </div>`;
  return phoneShell({ title: "Результат", subtitle: "Создан из обработки аудио", content, back: true, tabs: "" });
}

function mobileSetting(icon, title, sub) {
  return `<div class="mobile-list-item"><div class="setting-icon">${I(icon, "small")}</div><div class="grow"><div class="mobile-list-title">${title}</div><div class="mobile-list-sub ellipsis">${sub}</div></div><span class="chevron">›</span></div>`;
}

function androidSettings() {
  const content = `<div class="mobile-space" style="margin-bottom:12px"><div class="space-logo">G</div><div class="grow"><div style="font-size:11px;font-weight:650">Ghostixel</div><div class="faint" style="font-size:9px;margin-top:2px">Сменить пространство</div></div>${I("down", "small")}</div><div class="mobile-list">
    <div class="mobile-list-group">Работа</div>${mobileSetting("result", "Результаты", "Документы, отчёты, изображения и файлы")}${mobileSetting("git", "Workspace", "Файлы, diff, CI, терминал и SSH")}
    <div class="mobile-list-group">Пространство</div>${mobileSetting("model", "Модели", "Auto, каталог, роли, fallback и ключи")}${mobileSetting("git", "Git и репозитории", "GitHub/GitLab и репозитории проектов")}${mobileSetting("link", "Подключения", "Drive, webhook, MCP и домены")}${mobileSetting("server", "Серверы", "SSH, устройства сервера и журнал")}${mobileSetting("shield", "Разрешения", "Агенты, опасные действия и скилы")}${mobileSetting("users", "Участники и устройства", "Роли, pairing, приглашения и отзыв")}${mobileSetting("activity", "Расходы", "Токены, стоимость и лимиты")}
    <div class="mobile-list-group">Приложение</div>${mobileSetting("modules", "Модули", "Каталог, конструктор, безопасность и E2EE")}${mobileSetting("settings", "Параметры", "Темы, уведомления, обновления и сборка")}${mobileSetting("key", "Главное меню", "Подключения, вход и регистрация")}
  </div>`;
  return phoneShell({ title: "Ещё", subtitle: "Все возможности пространства и приложения", content, tabs: "more" });
}

function render(name) {
  const screen = screens[name] ? name : "windows-chat";
  const android = screen.startsWith("android");
  document.body.classList.toggle("capture-android", android && document.body.classList.contains("capture"));
  const html = {
    "windows-chat": () => windowsChat(false),
    "windows-workspace": windowsWorkspace,
    "windows-approval": () => windowsChat(true),
    "windows-projects": windowsProjects,
    "windows-settings": windowsSettings,
    "android-chats": androidChats,
    "android-chat": androidChat,
    "android-terminal": androidTerminal,
    "android-result": androidResult,
    "android-settings": androidSettings,
  }[screen]();
  document.getElementById("app").innerHTML = html;
  const picker = document.getElementById("screenPicker");
  if (picker) picker.value = screen;
  document.title = `${screens[screen]} · Fugu Deck Client 1.0`;
}

const picker = document.getElementById("screenPicker");
Object.entries(screens).forEach(([id, label]) => picker.add(new Option(label, id)));
picker.addEventListener("change", () => render(picker.value));
const params = new URLSearchParams(location.search);
const requested = params.get("screen");
if (requested) document.body.classList.add("capture");
render(requested || "windows-chat");
window.renderPrototype = render;
