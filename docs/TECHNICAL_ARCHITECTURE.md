# Техническая архитектура Fugu Deck

Документ описывает логическую архитектуру приложения **0.29.0** и Space **0.29.0**, SSH Gateway поколения 0.25.6, Control Plane **0.16.0**, Keyguard **0.17.2** и Space Operator **0.14.0**. SQLite schema — **v38**. Конкретные адреса, секреты и параметры приватного кластера в публичную документацию не входят; реальная device-приёмка опубликованных клиентов ведётся отдельно в [ACCEPTANCE.md](ACCEPTANCE.md).

## 1. Компоненты

```text
┌────────────────────── Клиенты ──────────────────────┐
│ Android: React Native / Expo / fd-secure            │
│ Windows: общий Expo web bundle / Electron / Node net │
└───────────────────────┬─────────────────────────────┘
                        │ HTTPS, OAuth, DPoP; затем mTLS
┌───────────────────────▼─────────────────────────────┐
│ Edge / Traefik                                      │
│ invite-gate, rate limit, mTLS, доверенные заголовки │
└──────────────┬──────────────────────┬───────────────┘
               │                      │
┌──────────────▼───────────┐  ┌───────▼────────────────┐
│ Control Plane            │  │ Keycloak               │
│ invites, pairing, spaces │  │ passkey, OAuth/OIDC    │
│ users, teams, Drive OAuth│  │ PKCE, DPoP tokens      │
└──────────────┬───────────┘  └───────┬────────────────┘
               │                      │
┌──────────────▼──────────────────────▼───────────────┐
│ Keyguard                                             │
│ устройства, JWS, nonce, ключи, лимиты, egress        │
└──────────────┬───────────────────────┬───────────────┘
               │                       │
┌──────────────▼─────────────┐  ┌──────▼────────────────┐
│ Space backend / FastAPI    │  │ Внешние API           │
│ чаты, проекты, агенты      │  │ AI, Git, Drive, media │
│ media jobs, KB, schedules  │  │                       │
└──────────────┬─────────────┘  └───────────────────────┘
               │
┌──────────────▼─────────────┐
│ SSH Gateway / OpenBao / DB │
└────────────────────────────┘
```

### Клиенты

- `mobile/` — общий интерфейс Expo Router и React Native. На Android нативный `fd-secure` работает с StrongBox/TEE и аттестацией.
- `desktop/windows/` — Electron shell, защищённая схема `fugu-app://`, preload bridge, Node HTTP(S) transport с поддержкой mTLS, deep links `fugudeck://`. File bridge открывает нативные picker/save dialogs, принимает реальные dropped Files через `webUtils`, читает/пишет частями и выдаёт renderer только случайные handles выбранных файлов, а не произвольный доступ к путям. Update bridge проверяет Ed25519-manifest и SHA-256, сохраняет только проверенный installer handle и запускает его по действию пользователя.
- `local/` — standalone-клиент без кластерного backend.

### Space backend

FastAPI отвечает за чаты, проекты, агентов, инструменты, базу знаний, расписания, медиа-задачи, отчёты и Drive-интеграцию. В кластере вызовы внешних AI/Git/MCP/web API направляются через keyguard. Один backend-процесс хранит часть активного runtime-состояния; долговременные пользовательские данные должны рассматриваться отдельно от памяти процесса.

Agent Harness использует стабильный cached prefix, отдельный снимок памяти, compaction истории и сокращение старых tool results. Запуск ограничивается шагами, временем, суммарными токенами, стоимостью и числом tool calls; последовательные read-only вызовы выполняются параллельно, а write/dangerous остаются последовательными.

Client 1.0 (основной интерфейс для новой конфигурации с 0.28.0) использует явный `conversations.mode=universal` (SQLite schema v35); существующие записи остаются `legacy`. Universal run получает компактные `capability_catalog` и `capability_activate`, а полные схемы только активированных групп — на следующих шагах. Список групп хранится в durable `agent_runs.state`. Доступные группы вычисляются из тех же agent tools, Git/SSH/MCP/webhook availability и owner/sub-run ограничений, что в legacy. Git/MCP инициализируются только при активации или восстановлении уже активированной и всё ещё разрешённой группы; простой разговор не вызывает их. Активация не меняет права и не отменяет риск, approval или `signed_risks`; неактивированный вызов отклоняется. Universal нельзя создать или перенести в скрытый legacy `talk`-проект.

Typed Artifacts появились в Space 0.29.0 / SQLite v38. `present_result` принимает до 40 блоков и 256 КиБ данных; неизвестные типы и executable HTML/JS отклоняются. `artifacts` хранит текущую ревизию, `artifact_revisions` — append-only историю в одной SQLite-транзакции. File/media references проверяются по conversation; API дополнительно вызывает `conv_access`. Клиентский `parseArtifact` повторно валидирует ответ, `ArtifactView` отображает только зарегистрированные блоки и локальные формы без model-provided кода.

### Control Plane

Публичный API кластера: приглашения, пользователи, pairing, устройства, личные и общие пространства, роли, Drive OAuth и служебные маршруты. Подписи действий не подменяются control plane: криптографическую проверку выполняет keyguard.

### PDF/OCR worker

`app.media_worker` дополнительно принимает PDF до 200 МБ/400 страниц. PyMuPDF извлекает текст, таблицы и метаданные изображений; Tesseract OCR запускается только при отсутствии текстового слоя. `process_pdf` может ограничить диапазон `start/end`, создаёт Markdown/JSON и хранит параметры в SQLite. В кластере запрос идёт `space → keyguard /media/pdf → Malaysia worker`; фиксированные `status/result/cancel` позволяют продолжить опрос и остановить активный OCR. Keyguard сам подставляет namespace пространства, worker не принимает чужую задачу по одному угадыванию ID. NetworkPolicy запрещает worker произвольный egress, активное содержимое PDF не исполняется. Начиная с Space 0.30.1, Space отрисовывает до 12 страниц с embedded images или OCR в JPEG, прикладывает их к чату и однократно передаёт выбранной модели на следующем шаге; остальные страницы обрабатываются диапазонами. Статус/результат worker находятся в памяти ограниченное время; параметры Space и checkpoints завершённых аудиофрагментов — в SQLite без секретов.

### Keyguard

Единственный компонент, который должен читать секреты провайдеров из защищённого хранилища и подставлять их в исходящие запросы. Он также:

- ведёт реестр устройств и их состояния pending/active/revoked;
- проверяет JWS-действия, сроки и одноразовые nonce;
- проверяет DPoP и соответствие ключа токена/сертификата;
- контролирует allowlist внешних вызовов, цены и лимиты;
- выпускает/запрашивает сертификаты устройств через OpenBao PKI;
- фильтрует ответы и не возвращает секреты агенту.

## 2. Идентичность устройства

При регистрации создаются два независимых P-256 ключа:

- **session key** — DPoP, CSR и последующий mTLS;
- **confirmation key** — подписи пользовательских действий.

`device_id` выводится из thumbprint confirmation key. CSR подписывается session key, а `device_enroll` связывает оба thumbprint. Keyguard проверяет структуру, подписи, сроки и повторное использование nonce.

На Android ключи могут находиться в StrongBox/TEE и иметь аттестацию. Windows использует программное защищённое хранилище клиента; pairing не выдаёт ему аппаратную аттестацию.

## 3. Мобильный OAuth/passkey flow

```text
Invite → join/start → Keycloak passkey → authorization code
→ PKCE exchange + DPoP → access/refresh tokens
→ enroll request + session DPoP + signed device_enroll + CSR
→ keyguard creates pending device → device_approve → certificate
```

Проверки:

- приглашение одноразовое и привязано к нику;
- `state` и PKCE защищают возврат OAuth;
- токен обязан иметь тип DPoP и правильный `cnf.jkt`;
- refresh также требует DPoP ключом устройства;
- новое устройство остаётся pending до отдельной подписи владельца/администратора.

## 4. Windows pairing без Bluetooth/USB

### 4.1. Создание

Windows сначала создаёт session/confirmation keys и получает обычный enrollment challenge. Затем вызывает:

`POST /v1/pair/start` с приглашением, именем ПК и двумя публичными thumbprint.

Control plane создаёт:

- pairing ID — 32 случайных байта;
- pairing secret — 32 случайных байта, в базе только SHA-256;
- человекочитаемый код — 8 символов из 32-символьного алфавита;
- срок — не более 15 минут и не дольше приглашения;
- запись с ником, именем, session/confirmation JKT и device ID.

Секрет попадает в HttpOnly pairing cookie через `/start`. Приглашение на этом шаге не расходуется.

### 4.2. Подтверждение телефоном

Телефон вызывает `/v1/pair/lookup` по коду через активную mTLS/DPoP-сессию. Перед подписью приложение показывает ник, имя ПК, код и device ID.

Подписывается `pair_approve` с полями:

```text
pairing, user, target, name, code, session_jkt
+ device_id подписавшего, nonce, timestamp
```

Keyguard проверяет confirmation key активного устройства, срок, nonce и право подтверждать пользователя. Control plane сравнивает все поля с исходной записью и атомарно отмечает pairing approved. Повторное подтверждение отклоняется.

### 4.3. OAuth после подтверждения

Браузер ПК периодически обновляет страницу. При каждом запросе Traefik вызывает control plane invite-gate и перезаписывает доверенные заголовки:

- `X-Deck-Invite-Nick`;
- `X-Deck-Pair-Status`: none/pending/approved/invalid.

Keycloak показывает ожидание при pending. При approved его authenticator завершает обычный authorization code flow. Приложение дальше использует тот же PKCE/DPoP/enroll путь, что мобильный клиент.

Pairing не активирует устройство: после enroll требуется обычный `device_approve`. Мобильный passkey flow при отсутствии pairing cookie не меняется; обычный `/start` стирает старую pairing cookie.

## 5. Подписанные действия

Действие — компактный JWS ES256 над каноническим JSON. Конверт содержит тип, строго определённые поля, device ID, nonce и timestamp; действия пространства дополнительно содержат space.

Примеры: `device_enroll`, `device_approve`, `pair_approve`, `invite_create`, `key_put`, `agent_rights`, `ssh_write`, `ssh_danger`, `tool_approve`.

Схема приложения и keyguard должна совпадать. Лишние поля, управляющие/невидимые символы, неправильный тип, старый timestamp и повтор nonce отклоняются. Текст биометрии строится из тех же проверенных полей, которые подписываются.

Общие детерминированные векторы: `mobile/tests/vectors.ts` → `fugu-deck-platform/keyguard/testdata/action-vectors.json`; на переходный период копия также синхронизируется в приватную монорепу.

## 6. Доступ к API после активации

Обычный запрос к API требует согласованную комбинацию:

1. mTLS-сертификат устройства;
2. DPoP access token Keycloak с `cnf.jkt`;
3. отдельное DPoP-доказательство на метод/URL запроса;
4. активный, неотозванный статус устройства.

Отзыв устройства прекращает доступ независимо от оставшегося срока сертификата. Space backend дополнительно получает краткоживущий служебный токен, роль пользователя и подписанный Control Plane `did` устройства. Этот `did` обязателен для локального device channel; клиентский заголовок сам по себе доказательством не является.

## 7. Модели и секреты

Ключ API шифруется на устройстве с HPKE для публичного ключа keyguard. Подписанное действие включает hint и хэш шифротекста, но не секрет. Keyguard расшифровывает и сохраняет ключ в защищённом хранилище.

Вызов модели проходит через provider-specific proxy: разрешённые поля и пути, цена, резерв/фактический расход, потоковый ответ и фильтрация секретов. Добавление модели без server-side proxy, цены и лимита не считается завершённым.

## 8. Media и Drive

Media Core отвечает за большие загрузки, разбиение, FFmpeg, фоновые задачи, прогресс и отмену. Медиафайлы до 2 ГБ загружаются частями. В кластере видео потоком проходит через keyguard в выделенный FFmpeg-воркер, который возвращает только проверенный tar-архив аудиофрагментов OGG; исходное видео провайдеру транскрибации не отправляется. Провайдер транскрибации вызывается через keyguard. Длинные ответы модели проверяются на формат и восстанавливаются по частям.

Google Drive использует OAuth authorization code + PKCE, state и offline refresh token. Keyguard получает refresh token через защищённый exchange и выполняет ограниченные Drive-запросы. Операции включают чтение, загрузку и создание папок.

### Исходящий HTTPS webhook

```text
Android/Windows → подписанный key_put(provider=webhook, endpoint, ct_sha256)
                → HPKE(endpoint + необязательный Bearer) → OpenBao
Agent/manual → Space POST /api/webhook/send {text}
             → keyguard POST /webhook/send → проверка public DNS/IP → HTTPS endpoint
```

Webhook — не Telegram-specific proxy. Приёмник получает `POST application/json`: в JSON-режиме — объект с единственным полем `text`, в raw-режиме — JSON-строка текста без объекта, с обязательными кавычками и экранированием. Bearer-токен добавляется только keyguard. Модель не передаёт URL, заголовки, формат или получателя. Владелец видит и подписывает endpoint и `body_format`, а keyguard сравнивает их с расшифрованной конфигурацией; старое подключение без mode означает JSON. Разрешены публичные DNS-имена, HTTPS и порт 443; IP, userinfo, приватные/служебные адреса и редиректы запрещены. Ответ 2xx возвращает только `ok/status`. SQLite schema v33 добавляет отдельную группу агента `webhook` и правило `webhook_send`; v34 точечно дописывает этот доступ старому Fugu независимо от порядка и состава остальных групп, не восстанавливая его после явного отзыва владельцем. Схема функции выдаётся в режимах «Инжиниринг» и «Общение» только при включённом доступе `webhook` и доступном подключении; в кластере — только в личном пространстве. Standalone использует `WEBHOOK_URL`/`WEBHOOK_BEARER_TOKEN` и `WEBHOOK_BODY_FORMAT=json|raw` без хранения этих значений в SQLite.

### Локальный терминал устройства

`terminal_devices` видит только устройства текущего пользователя, которые недавно прошли аутентифицированный poll. `terminal_exec` создает SQLite-задачу; `terminal_read`, `terminal_stop` и `terminal_jobs` работают с тем же ID. Общий журнал содержит ручные и agent-driven jobs: модель сначала вызывает `terminal_sessions` для уже открытого терминала и `terminal_read` по session_id, а для новой команды — `terminal_devices`/`terminal_exec`. Terminal Protocol 1.2 автоматически называет SSH-сессию по target; `session=name` разрешается в активный manual parent, а неоднозначное имя отклоняется. Совместимый `attach_job_id` сохранён: backend требует running manual parent на том же пользователе/устройстве. `terminal_write` ставит одноразовый stdin в SQLite v41 с `press_enter`; устройство получает его через тот же poll и пишет только в PTY выбранного running job. Текст стирается при доставке/отмене/завершении, а после сбоя ввод не повторяется. Аргументы модели не предназначены для паролей и токенов: секретный ввод остаётся ручным.

`terminal_read` принимает `offset/limit/tail` и возвращает `next_offset/output_length/has_more`; `terminal_jobs(active_only=true)` оставляет только активные задачи. `wait=false` сохраняет фоновую задачу, которую модель опрашивает тем же ID. Технический output cap сохраняется: pagination сокращает контекст модели, но не превращает журнал в неограниченное файловое хранилище.

Terminal Protocol 1.1 сначала пробует отдельное BatchMode SSH-подключение с теми же target/ключами и `-T`; если оно недоступно, используется guarded attached subshell с `stty -echo`, `trap EXIT` и nonce 128 bit. Команда не повторяется на другом канале. Parser buffers, local/remote cwd и stop разделены, `channel`/`remote_cwd` сохраняются в SQLite v39. Секреты маскируются перед журналом; очистка snapshot не закрывает SSH. В Windows `backgroundThrottling=false` сохраняет кадры без фокуса; после parse callback xterm обновляет видимые строки и прокручивает вывод только при bottom-lock.

Риск вычисляется на сервере и повторно на устройстве для отображения и журнала. В 0.26.0 подпись write/danger зависела от per-device `agent_signature`; Space 0.26.0 сохраняет этот протокол для совместимости. Клиент 0.27.0 создаёт `unrestrictedTerminalPolicy`: `mode=extended`, пустой allowlist, `manualSignature=false` и `agent_signature=false`, перезаписывая сохранённые ограничения. В 0.27.1 `deviceTerminalPoll` явно включает `agent_signature` в JSON body: прежняя ручная сериализация пропускала поле, и сервер использовал безопасный default `true`. Поэтому agent и broker пропускают approval, а Windows/Android принимают unsigned manual/agent jobs. В 0.31.0 тот же opt-in распространяется на `terminal_write`; legacy-режим ожидает подпись через общий approval pipeline, а устройство получает одноразовый ввод только по аутентифицированному каналу. Общие `approvals` и `approval_rules.terminal_exec` на новый клиент не влияют. Legacy-клиенты без `agent_signature=false` сохраняют прежнюю подпись. Криптографическая проверка signed jobs остаётся для совместимости.

Ручной terminal endpoint доступен владельцу и создаёт run с `manual_terminal`; origin нельзя подделать аргументом инструмента. В 0.27.0 ручные и агентские read/write/danger выполняются без approval. Timeout, stop, output cap, очередь и журнал являются техническими ограничениями и продолжают действовать.

Windows использует ConPTY с `PowerShell -NoProfile` или `cmd /D`, фиксированным минимальным окружением и остановкой дерева процесса. В PATH входят System32, OpenSSH, Wbem и WindowsPowerShell. Стандартный `ProgramData` сохраняется или вычисляется из системного диска; остальные пользовательские секреты не наследуются. Client 1.0 отображает поток через `xterm.js` и сохраняет одну интерактивную ConPTY-сессию между панелями. В 0.27.0 разрешена любая существующая cwd, но это не отдельный OS-пользователь и не повышение privileges. Агентские jobs попадают в ту же сессию без подмены пользовательского ввода. Android использует `/system/bin/sh` с очищенным env; в extended разрешена абсолютная cwd, доступ ограничен правами приложения ОС, без root. Смена пространства или устройства закрывает сессию.

### Удалённый SSH терминал

`POST /api/terminal/exec` с необязательными `session_id` и `require_signature` проходит тот же `ssh_exec`, а SSH Gateway открывает persistent PTY вместо one-shot `sess.Run`. Сессия привязана к `principal + server + session_id`; сертификат и приватный ключ остаются в gateway. Случайный маркер отделяет вывод команды и возвращает `cwd`, поэтому `cd` сохраняется между HTTP-запросами. Каждая команда проходит ACL, classify и журнал. Для модели обязательна прежняя подпись; owner-only ручной run с `manualSignature=false` передаёт `origin=manual`, выполняется без JWS и получает `manual=true` в журнале. Idle timeout — 30 минут; timeout команды или завершение shell закрывает сессию.

## 9. Git-модули

Модуль состоит из `module.json` и JavaScript, привязанных к commit и SHA-256. Официальный индекс загружается по commit и проверяется Ed25519 по сырым байтам файла.

Sandbox ограничивает выполнение WebView/iframe и RPC. В текущей версии разрешены ограниченное storage и сеть по allowlist. Секреты приложения модулю напрямую не выдаются. Пользовательские источники не получают доверие официальной подписи.

E2EE-перенос использует PBKDF2-SHA256 (200 000 итераций) и XChaCha20-Poly1305. Экспортируются только модули/манифесты/код. Ручной `fugu-e2ee/1` сохранён для совместимости. Автоматический `fugu-e2ee/2` шифрует снимок случайным ключом хранилища; парольная фраза только оборачивает этот ключ для восстановления. Ключ находится в Android Keystore через SecureStore, на Windows новые значения secrets шифруются Electron `safeStorage`/DPAPI. Локальная очередь и vector clocks каждой записи позволяют объединять независимые offline-изменения и tombstones. При concurrent conflict запись не перезаписывается до явного выбора пользователя. SQLite schema v31 хранит только непрозрачный конверт, `updated_at` и атомарную `revision`; `base_updated_at` остаётся совместимым способом optimistic concurrency.

## 10. Границы безопасности

- Компрометация control plane не должна позволить подделать confirmation key или активировать устройство.
- Компрометация Space backend не должна раскрыть исходные API-ключи или разрешить произвольный egress.
- Pairing заменяет только браузерную аутентификацию Windows, но не вторую активацию устройства.
- Пользовательские модули не являются доверенным нативным кодом.
- Git/SSH и server-side module execution сознательно не включены в текущую модель безопасности.
- Публичная документация не должна содержать refresh tokens, пароли, приватные ключи, PAT, реальные pairing secrets или закрытые параметры кластера.

## 11. Основные ограничения текущей версии

- Windows installer 0.25.6 намеренно выпущен без Authenticode через явный `DECK_ALLOW_UNSIGNED_WINDOWS=true`; Ed25519 manifest, точный Release URL, размер и SHA-256 проверяются. Для доверенной подписи издателя нужен PFX и отдельная Windows-приёмка.
- Автоматическая E2EE работает при запуске и в активном приложении, но не как системная служба ОС при полностью закрытом приложении.
- Модульное расписание не является системным фоновым scheduler.
- Локальные AI-модели не запускаются.
- Общая история чатов синхронизируется серверным пространством, а не E2EE module backup.
