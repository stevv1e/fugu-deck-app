# Эксплуатация, тестирование и сборки Fugu Deck

## 1. Локальные требования

- Node.js 22 и npm;
- Python 3.12 для backend;
- Go 1.26 для серверных Go-компонентов в монорепе;
- Docker для интеграционных стендов и образов;
- Android SDK/Gradle для локальной нативной сборки, если GitHub Actions недоступен.

В Expo-проекте используйте команды из `mobile/AGENTS.md`. Не обновляйте Expo/React Native и не добавляйте зависимости без проверки manifest/lockfile.

## 2. Проверки приложения

```bash
cd mobile
npm ci
npm test
npm run typecheck
npm run web:export
```

Для полного `npm test` нужны Python-зависимости backend: кросс-тесты вызывают его код. В чистом окружении создайте временный venv и установите `backend/requirements-dev.txt`.

Точечный lint изменённых файлов:

```bash
npx eslint <изменённые-файлы>
```

Полный lint обязателен для push/PR; известных исключений для старых экранов нет.

Windows transport:

```bash
cd desktop/windows
npm ci
npm test
```

Backend:

```bash
cd backend
python -m pip install -r requirements-dev.txt
python -m pytest -q
```

### История и плавность чата

- `GET /api/conversations/{cid}?limit=80` возвращает последние записи в хронологическом порядке и `has_more`. Следующая страница запрашивается с `before=<id первой текущей записи>&limit=80`. Допустимый limit — 1…200; вызов без query сохраняет прежний полный ответ для совместимости.
- Общий Android/Windows экран использует инвертированный FlatList, где последние сообщения находятся на offset `0`. Не возвращайте `scrollToEnd` и ручную компенсацию высоты: строки имеют переменную высоту, а старые страницы должны добавляться в противоположный конец.
- Потоковые RunEvent группируются за 50 мс через `applyEvents`; сохранённые строки имеют стабильные ключи и memo. На web не включайте `removeClippedSubviews`, поскольку это может повлиять на `overflow` ScrollView.
- После изменения списка обязательны полный mobile/backend/Windows набор и реальный сценарий на опубликованных APK/EXE: открытие длинного чата, быстрый скролл в обе стороны, две страницы истории, чтение во время streaming, отправка, остановка и возврат кнопкой вниз.

### Universal-чат и рабочие панели 0.32.0

- SQLite v42 при старте переводит все `conversations.mode` в `universal`. Проверьте старый engineering и `talk`: первый запрос получает discovery tools, после `capability_activate` появляются только разрешённые ACL группы. Не разрешайте повторный `UPDATE` в новых миграциях и не меняйте сохранённые agent tools.
- В Windows откройте старый личный чат, активируйте terminal, переключите dock right/bottom и три размера, перезапустите приложение: геометрия восстанавливается из `fd:client1-panel:<sid>:<cid>`. Legacy значение только позиции мигрирует с безопасным размером по умолчанию.
- Во время `present_result` и media job панель обновляется каждые четыре секунды без закрытия/повторного входа. Diff/Files/CI скрыты при пустом `project.repos`, но Result/Terminal/Log остаются. Android открывает те же результаты отдельным экраном и возвращается в исходный `cid`.
- Проверьте live `start`/`model_fallback`/`scenario_stage`/`usage`: строка показывает фактическую модель и суммарные usage, а не повторно суммирует события при reconnect. Ошибки API показывают retry; клавиатурой доступны tabs, composer, model picker и кнопки закрытия.

Лимиты одного agent run задаются `MAX_AGENT_STEPS`, `AGENT_MAX_RUN_SECONDS`, `AGENT_MAX_TOTAL_TOKENS`, `AGENT_MAX_COST_USD` и `AGENT_MAX_TOOL_CALLS`. Ноль для параметров `AGENT_*` отключает соответствующий дополнительный лимит; `MAX_AGENT_STEPS` остаётся обязательным. При ручном resume выдаётся новый интервал времени и новый лимит шагов, но суммарные токены, стоимость и число вызовов инструментов сохраняются.

### Context/Budget Harness

- `repo_map` возвращает каталоги и сигнатуры, `read_symbol` — конкретную функцию/класс. Не выгружайте репозиторий целиком для локальной правки.
- Runs, события и tool checkpoints хранятся в SQLite schema v29 без API-ключей, DPoP/mTLS-ключей и approval JWS. После перезапуска активный run получает статус `interrupted`, а существующий «Повторить» вызывает resume с тем же `run_id`.
- `done` tool result возвращается из checkpoint. `running` read-only можно повторить; `running` write/danger блокирует resume, потому что неизвестно, успела ли сторона применить действие. Проверьте внешний результат отдельным чатом.
- `auto:auto` появляется в каталоге личных/standalone-пространств только при настройке `MODEL_ROUTER_JSON`. Пример:

  ```bash
  MODEL_ROUTER_JSON='{"simple":"google:gemini-3.5-flash-lite","code":"kimi:kimi-for-coding","complex":"anthropic:claude-sonnet-5-5","media":"google:gemini-3.8-flash"}'
  ```

  Все назначения должны присутствовать в каталоге; отсутствие ключа выбранного провайдера — явная ошибка, а не скрытый fallback. В team-пространствах auto отключён, поскольку спонсорское разрешение выдаётся на точную модель. В Kubernetes тот же JSON задаётся оператору через `DECK_MODEL_ROUTER_JSON`; Space Operator 0.14.0 проверяет категории и формат `provider:model`, затем передаёт только эту публичную настройку в `MODEL_ROUTER_JSON` каждого Space.

### Проверяемая база знаний

- `memory_search` и `GET /api/projects/{pid}/memory?q=…` отдают фрагмент до 360 символов и `truncated`; `memory_read` возвращает полный текст только по запрошенному ID в пределах readable projects.
- `memory_verify` и `POST /api/memory/{mid}/verify` используют сохранённые provider/repo/path/revision, а не URL от пользователя. Viewer проекта может запросить сверку; запись и удаление заметок по-прежнему требуют editor. Результат включает `fresh`, `stale` или `unavailable`, recorded/current revision и фрагмент источника до 480 символов.
- Изменение источника не перезаписывает заметку автоматически: recorded revision сохраняется для расследования, а человек или агент обновляет текст отдельным write-действием. Недоступность не выдаётся за fresh и не доказывает ложность заметки.

### PDF/OCR и восстановление media jobs

- `process_pdf` принимает `attachment_id`, `start` и `end`; `end=0` означает последнюю страницу. Диапазон сохраняется в `media_jobs.options` и не меняется при восстановлении задачи.
- Space 0.30.1 отрисовывает до 12 страниц с изображениями/OCR в JPEG после ответа worker. `page_images` передаются модели однократно через временное состояние Run и остаются доступны пользователю как вложения. Для следующих страниц нужен новый диапазон; исходный PDF целиком в LLM не отправляется.
- В кластере Space сначала спрашивает `GET /media/pdf/{job_id}`. Если worker уже выполняет или завершил задачу, Space продолжает опрос или забирает `result` без повторной загрузки PDF. После потери in-memory состояния worker Space создаёт задачу повторно с тем же ID и диапазоном.
- `POST /media/pdf/{job_id}/cancel` передаёт отмену на worker; активный Tesseract завершается. Keyguard проверяет HTTP method, действие и ID, а `X-Deck-Namespace` всегда заполняет из аутентифицированного ServiceAccount. Пользовательский заголовок namespace не принимается как доказательство.
- SQLite schema v30 хранит options и checkpoint. Для транскрибации после каждого завершённого фрагмента сохраняются `duration`, `next_chunk` и сегменты; временные OGG сохраняются до конца задачи, поэтому после перезапуска завершённые облачные вызовы не повторяются.
- Секреты в options/checkpoint не записываются. Standalone-задача, для которой пользовательский ключ существовал только в памяти старого процесса, после перезапуска требует новый запрос с ключом; кластерный keyguard этим ограничением не страдает.
- Worker хранит статус и результат в памяти не более часа. Удаление pod может потребовать повторного OCR; это не выдаётся за постоянное worker-side хранилище.

### Автоматическая E2EE-синхронизация модулей

- `PUT /api/sync` принимает `base_revision`; SQLite атомарно увеличивает `sync_blobs.revision` и возвращает 409 при устаревшей основе. Старый `base_updated_at` сохранён для прежних клиентов. Schema v31 не меняет другие таблицы.
- `fugu-e2ee/2` и очередь находятся на устройстве. Не логируйте `data`, локальный key wrap, passphrase или содержимое SecureStore/DPAPI. В серверной БД допустимы только ciphertext, revision и timestamps.
- Приложение проверяет синхронизацию при старте, foreground и каждые 45 секунд, пока открыто. Для включённой синхронизации в кластерном Space это периодические запросы к выбранному пространству; не включайте её на всех пространствах без необходимости.
- Конфликт версий не следует «чинить» повторным PUT без объединения. Пользователь выбирает версию на устройстве, после чего новая запись содержит объединённые часы и доминирует обе исходные.
- Удаление серверного конверта не требует переустановки клиента: устройство с ключом и локальным состоянием восстановит snapshot. Если серверный конверт и все device-side ключи потеряны, восстановление невозможно по устройству E2EE.

### HTTPS webhook

- Кластерный client сохраняет `webhook` через существующий HPKE `key_put`, но дополнительно подписывает обязательный `endpoint` и выбранный `body_format=json|raw`. Keyguard сравнивает подписанные URL/формат с расшифрованным секретом. Для других провайдеров эти поля запрещены; общие action vectors обновляются через `mobile/tests/vectors.ts`.
- JSON-режим отправляет `{"text":"…"}`. Raw-режим отправляет JSON-строку текста без объекта, например `"Текст"`, с экранированием специальных символов и `Content-Type: application/json`.
- Space вызывает только `POST /webhook/send` keyguard с `{"text":"…"}`. Keyguard получает URL/Bearer из OpenBao, использует существующий публичный egress transport с проверкой IP после DNS и не следует редиректам. В ответ Space получает только `ok/status`, без тела внешнего ответа.
- `POST /api/webhook/send` — ручная проверка владельцем; вызов пишется в audit как `webhook_send`. Agent tool использует тот же `WebhookClient` и группу доступа `webhook`.
- В universal-чате модель получает `webhook_send` после активации группы, только если агенту выдан доступ `webhook` и подключение доступно. В кластере это личное пространство с keyguard; в standalone требуется `WEBHOOK_URL`. Отсутствие схемы функции означает невыполненное условие или неактивированную группу, а не отсутствие обработчика.
- SQLite schema v34 исправляет пропуск доступа у старого Fugu: v33 сравнивала весь JSON-список и не срабатывала при отличающемся составе. Новая миграция добавляет только отсутствующий `webhook`, сохраняет остальные группы и не отменяет последующий явный отзыв права.
- Standalone задаёт `WEBHOOK_URL=https://домен/путь`, `WEBHOOK_BODY_FORMAT=json|raw` и необязательный `WEBHOOK_BEARER_TOKEN`. Это конфигурация администратора, а не аргументы модели. Не записывайте реальный URL с query-secret в публичную документацию или журналы.
- Проверки находятся в `backend/tests/test_webhook.py` и `keyguard/webhook_test.go`: формат секрета, строгий JSON, фиксированный URL/Bearer, HTTPS mock, приватные/IP-адреса, ручной API и audit. Автотесты используют мок; 0.25.4 дополнительно проверен ручным запросом к endpoint пользователя: JSON string получил 200.

### Локальный терминал устройств

- `POST /api/device-terminal/poll` доступен только при совпадении аутентифицированного `did` и запрошенного ID. Control Plane 0.16.0 включает `did` в каждый Space token; старый токен без него получает явную 503 для device channel, но остальные API продолжают работать.
- Агент ставит задачи только владельцу активного устройства и только при доступе `terminal`. Ручной запуск пользователя из терминала использует отдельную серверную метку `manual_terminal` и не наследует ACL агента; это не ослабляет вызовы модели. С 0.32.0 прежние `talk`-чаты активируют terminal как universal, тогда как явный legacy API-run сохраняет прежнее ограничение. Результат принимается от того же пользователя и устройства; начатые задачи после перезапуска переводятся в `unknown`, а не повторяются. Вывод ограничен 512 КиБ, очередь — 20 активными задачами.
- `terminal_jobs` — общий журнал ручных и agent-driven jobs. SYSTEM_PROMPT и UNIVERSAL_PROMPT обязуют модель при упоминании открытого терминала сначала вызвать `terminal_jobs`, затем `terminal_read`, а не подменять их `ssh_servers`. `terminal_exec` с `attach_job_id` отправляет команду агента в активную ручную Linux SSH-сессию: parent проверяется по пользователю/устройству и входит в signed args. Remote POSIX marker завершает только attached job; parent остаётся активным. Stop parent завершает и attached, Android-attach отклонён.
- Схемы выдаются только при наличии группы `terminal` в `agents.tools`. SQLite schema v36 добавляет её только к точному legacy-набору старого Fugu и не перезаписует другие/явно изменённые списки. Проверяйте фактический `agents.tools`, а не только наличие обработчиков в `REGISTRY`: при отсутствии группы модель корректно не увидит все пять terminal-функций.
- Для write/danger-команд модели подписанные аргументы сохраняются отдельно от нормализованных значений исполнения. Ручной ввод владельца по умолчанию идёт без approval; локальная настройка `manualSignature` может вернуть подпись. Клиент разрешает unsigned только job с `origin=manual`, а сервер устанавливает origin по run state, а не по аргументам модели. Не удаляйте проверку хэша на клиенте и не передавайте процессу наследуемое окружение.
- Windows Client 1.0 использует `xterm.js` и постоянную ConPTY-сессию с ограниченным scrollback. UI удерживает Enter до backend job flow; approval добавляется для команд модели и при включённой `manualSignature`. Raw paste/newline нельзя использовать для обхода обязательной подписи. Системный OpenSSH добавлен в минимальный PATH. Сессия сохраняется между панелями, но закрывается при смене пространства/устройства и уничтожении окна.
- Канал не является системной фоновой службой: при закрытии/уходе пространства или ошибке доступа локальный процесс останавливается. Для удалённых серверов по-прежнему используется SSH Gateway.
- SSH `/api/terminal/exec` принимает необязательные `session_id` и `require_signature`: Space передаёт ID в `/v1/agent/exec`, gateway открывает persistent PTY и возвращает `cwd`. Без подписи ручной SSH доступен только владельцу и помечается `origin=manual` в журнале; команды модели проходят прежние ACL/classify/signature checks. Пустой ID сохраняет one-shot режим; idle-сессии живут до 30 минут.

### Quality/cost/latency evals

```bash
cd backend
python -m evals.harness_eval offline
python -m evals.harness_eval live --model google:gemini-3.5-flash-lite --output /tmp/fugu-eval.json
python -m evals.harness_eval live --model google:gemini-3.5-flash-lite --model kimi:kimi-for-coding
```

Offline проверяет разметку router и размер контекста на синтетическом fixture. Live использует существующие provider adapters и ключи окружения, выполняет только задачи из `evals/tasks.json` с `live=true`, сохраняет verdict, токены, стоимость, latency и SHA-256 ответа, но не сам текст. Сравнение моделей нужно делать на одном наборе; synthetic context reduction не является доказательством качества или экономии production. Внешний Inspect AI не добавлен: runner использует текущие adapters без новой зависимости.

## 3. Интеграционные проверки

- Keycloak image test поднимает одноразовый Keycloak, создаёт пользователя, проверяет passkey и pairing pending/approved → OAuth code.
- Control plane unit tests проверяют pairing lifecycle, подмену ника/ключа/кода/подписанта и повторное подтверждение.
- Postgres test проверяет общее состояние и гонку двух реплик.
- Keyguard Go tests проверяют TypeScript/Go action vectors и правила доступа.
- Device-to-device сценарий остаётся обязательным: установка APK/EXE, pairing, активация ПК, чат, модель и E2EE-перенос. Web export и unit tests не заменяют эту проверку.

## 4. GitHub Actions приложения

Репозиторий: https://github.com/stevv1e/fugu-deck-app/actions

- `validate.yaml` — backend tests, mobile lint/typecheck/tests, общие action vectors, настоящий keyguard `kgcheck`, web export и Electron transport на push/PR.
- `android.yml` — Expo prebuild, arm64 release APK, подпись keystore из Actions secrets, загрузка артефакта и публикация в Release.
- `windows.yml` — Expo web export, Electron transport tests, NSIS x64 installer и публикация в Release.

Сборки запускаются для main и создания Release. Для релиза не нужно собирать APK/EXE на production-сервере.

### Подпись Windows и явный unsigned-режим

Текущий Release **0.32.0** использует `DECK_ALLOW_UNSIGNED_WINDOWS=true`, поскольку сертификат издателя отсутствует. Это осознанная политика, а не удаление проверки:

- `configure-signing.js` записывает в `release.json` `windowsPublisher` и `allowUnsigned`; обычная main-сборка без флага получает `allowUnsigned=false`;
- Release без PFX требует явный `DECK_ALLOW_UNSIGNED_WINDOWS=true`. CI проверяет оба EXE через `Get-AuthenticodeSignature` и требует `NotSigned`; в журнале есть предупреждение об отсутствии Authenticode;
- updater всегда проверяет отдельный Ed25519-манифест, точный официальный Release URL, размер и SHA-256. Только встроенная в эту сборку политика `allowUnsigned=true` разрешает пропустить Authenticode;
- при настроенном PFX electron-builder подписывает приложение и NSIS, CI требует `Valid` и точный subject, а updater не принимает unsigned/чужого издателя даже при общем allow-флаге;
- signed-клиент не откатится и не обновится на unsigned EXE. После перехода на Authenticode возврат к unsigned потребует отдельного решения и новой политики.

Windows/SmartScreen может показывать предупреждение о неизвестном издателе. Прямые ссылки и checksums обязательны; не выдавайте unsigned EXE за доверенную Authenticode-подпись.

Для будущего signed-режима нужен code-signing PFX с экспортируемым закрытым ключом:

1. В PowerShell получите subject и base64 PFX:

   ```powershell
   $password = Read-Host "Пароль PFX" -AsSecureString
   (Get-PfxData -FilePath .\fugu-deck.pfx -Password $password).EndEntityCertificates[0].Subject
   [Convert]::ToBase64String([IO.File]::ReadAllBytes("$PWD\fugu-deck.pfx")) | Set-Clipboard
   ```

2. Создайте Actions secrets `WIN_CSC_LINK` и `WIN_CSC_KEY_PASSWORD`, variable `DECK_WINDOWS_PUBLISHER` с точным subject. PFX не помещайте в Git или `release.json`.
3. Для запрета unsigned удалите `DECK_ALLOW_UNSIGNED_WINDOWS` или установите `false`. Release без PFX тогда снова остановится.

EV-сертификат на закрытом HSM/USB без экспорта PFX требует отдельного signing workflow.

После публикации:

1. Скачайте оба опубликованных файла обратно.
2. Сравните имена и размеры с release assets.
3. Создайте/проверьте `SHA256SUMS.txt` по скачанным файлам.
4. Загрузите checksums в тот же Release. Release workflows также публикуют подписанные отдельным Ed25519-ключом из `DECK_UPDATE_PRIVATE_KEY` манифесты: `update-android.json`/`update-windows.json` для stable и `update-android-beta.json`/`update-windows-beta.json` для pre-release.
5. Обновите прямые ссылки лендинга.

Stable Release и Beta pre-release используют один формат `fugu-deck-update/1`, но разные значения `channel` и разные имена манифестов. Клиент принимает beta только после явного выбора канала; подмена канала или Release URL отклоняется. Control Plane получает `DECK_APP_LATEST`, `DECK_APP_URL`, необязательные `DECK_APP_BETA`, `DECK_APP_BETA_URL`, а также `DECK_APP_PREVIOUS`, `DECK_APP_PREVIOUS_URL` для восстановления Windows.

Windows rollback является отдельной операцией: предыдущий stable скачивается и проверяется так же, как обновление, но запускается только кнопкой подтверждения. Не выдавайте его за автоматический атомарный откат: установка поверх и сохранение состояния проверяются на реальном ПК. Android не поддерживает обычную установку APK с меньшим `versionCode`; для него нужен отдельный recovery-пакет с новым номером сборки, которого пока нет.

## 5. Серверные образы

Публичные GHCR-имена:

```text
ghcr.io/stevv1e/deck-space
ghcr.io/stevv1e/deck-space-operator
ghcr.io/stevv1e/deck-control-plane
ghcr.io/stevv1e/deck-keyguard
ghcr.io/stevv1e/deck-ssh-gateway
ghcr.io/stevv1e/deck-keycloak
ghcr.io/stevv1e/deck-squid
```

### Публичные source repositories и workflows

- `fugu-deck-platform/.github/workflows/release.yaml` — space-operator, control plane, keyguard и SSH Gateway.
- `fugu-deck-platform/.github/workflows/platform-images.yaml` — Keycloak и Squid.
- `fugu-deck-app/.github/workflows/space-image.yaml` — `deck-space` из публичного `backend/`.

Push в main создаёт `main-<sha>`, тег `vX.Y.Z` создаёт `X.Y.Z` там, где это предусмотрено workflow. Dockerfile Go-сервисов выполняет тесты до сборки результата. Образы публикуются в GHCR и подписываются cosign keyless. Kyverno проверяет issuer и точный workflow identity; production может закреплять образ по digest.

Приватная монорепа на переходный период сохраняет прежние workflows и overlays, но не является новым каноническим публичным источником.

### Требование к зелёной сборке

Релиз нельзя считать полностью собранным, пока все нужные matrix jobs не `completed success`. Ошибку `permission_denied: write_package` исправляют через GHCR Actions access для связанного репозитория, а не публикацией неподписанного обходного образа.

## 6. Порядок релиза

### Приложение

1. Обновить `VERSION` и версии/lockfile Windows.
2. Проверить `git ls-remote --tags origin "v$(cat VERSION)"`: клиент и Space используют одно пространство тегов. Если тег уже есть, увеличьте клиентскую версию; существующий тег нельзя переносить или использовать повторно.
3. Прогнать полный mobile/backend/Electron набор и реальные пользовательские сценарии.
4. Опубликовать main и создать GitHub Release с новым тегом `vX.Y.Z`.
5. Дождаться APK/EXE и проверить, что версия в имени каждого asset и внутри подписанного manifest совпадает с `VERSION`.
6. Проверить assets и SHA-256.

### Сервер

1. Обновить зависимые action vectors и документацию.
2. Выпустить серверный тег и дождаться всех необходимых образов.
3. Обновить control plane/keyguard/space tags по фактической области изменений.
4. Для Keycloak зафиксировать новый подписанный digest.
5. Обновить `DECK_APP_LATEST`, `DECK_APP_URL` и лендинг.
6. Дать GitOps применить изменения и дождаться Synced/Healthy.
7. Проверить публичный OIDC, pairing, регистрацию, чат и модель.

## 7. Диагностика

### Pairing 404

Проверьте, что публичный join route пропускает точный `Path(/v1/pair/start)` и имеет invite-gate. Наличие работающего `/v1/enroll` не доказывает наличие pairing route.

### ПК видит ожидание, но телефон не находит код

Проверьте срок 15 минут, активную сессию телефона, API mTLS и отсутствие подмены регистра кода. Не создавайте pairing вручную в базе для обхода ошибки.

### Телефон подтвердил код, но ПК не получает OAuth

Проверьте `X-Deck-Pair-Status` на invite-gate, его копирование Traefik и authenticator Keycloak. Не принимайте этот заголовок напрямую от интернет-клиента.

### Устройство зарегистрировано, но API запрещает доступ

Проверьте второе `device_approve`, статус active, сертификат, session key и refresh token. Pairing approval сам не выпускает сертификат.

### `certificate required` после длительного неиспользования

Проверьте срок именно клиентского mTLS-сертификата, а не только публичного HTTPS. До 0.31.2 кластерные клиенты не продлевали его и через 30 дней теряли доступ. Обновите Keyguard до 0.17.4 и клиент до 0.31.2: приложение само получит новый сертификат через `join/v1/enroll/status` с `renew=true`, используя исходный session key. Не сбрасывайте устройство и не перевыпускайте приглашение, если локальные ключи сохранились. Обычный HTTPS handshake без клиентского сертификата к `api.<домен>` по-прежнему обязан получать `certificate required`.

### Windows terminal: `ssh` не распознан или ввод зависает

1. Сначала проверьте версию клиента **0.25.8+** и режим терминала. В `read` `ssh` классифицируется как write и намеренно запрещён; это не доказывает проблему PATH. На 0.25.6 ввод в активном SSH игнорировался, а на 0.25.6–0.25.7 отсутствующий `ProgramData` приводил к немедленному exit 255 без stderr.
2. В разрешённом режиме выполните на реальном ПК:

   ```powershell
   Get-Command ssh
   ssh -V
   cd $env:TEMP
   pwd
   ```

3. Минимальный PATH клиента содержит `%SystemRoot%\System32\OpenSSH`. Если `Get-Command` не находит `ssh`, проверьте физическое наличие `%SystemRoot%\System32\OpenSSH\ssh.exe`. Отсутствующий компонент устанавливается через Windows Optional Features / OpenSSH Client, отдельно от приложения и с правами администратора. Не добавляйте наследуемый `process.env.PATH` ради обхода: вместе с ним могут утечь секреты. Если `ssh -V` возвращает 255 без текста на версии ниже 0.25.8, причина — отсутствующий `ProgramData`; в 0.25.8 он восстанавливается из стандартного значения или системного диска.
4. На 0.27.1 проверьте ручной и агентский write/danger без approval и убедитесь через `terminal_devices`, что сервер видит `agent_signature=false`. Проверьте любую существующую cwd на Windows и абсолютную cwd на Android, затем `attach_job_id`. Старые `manualSignature`, read-only и allowlist не должны восстанавливаться из preferences. После `done`, `cancelled` и `error` кликните composer и введите текст: xterm не должен забирать фокус автоматически, клик вне него освобождает textarea. Timeout, stop, риск и журнал должны работать.
5. Для persistent ConPTY проверьте `cd`/`pwd`, повторный ввод, Ctrl+C, scrollback и смену панели. Для локального OpenSSH отдельно пройдите `ssh -V`, host key (`yes`), пароль, команды на удалённом узле и `exit`; на 0.25.6 этот ввод был заблокирован, на 0.25.7 он передаётся в активный PTY, а на 0.25.8 восстановлен обязательный `ProgramData`. Malaysia подтверждён на опубликованном EXE. На 0.25.9 реальная attached read-команда выполнена в той же сессии с сохранением parent. На 0.25.10 дополнительно проверьте, что вывод attached-команды появляется без Alt+Tab: Electron не должен throttling-ить кадры, а xterm обновляет строки после parse callback. Для persistent SSH Gateway нужен реальный сервер, сохранение удалённого cwd и `manual=true` только для owner-driven команд.

### Модель возвращает 401/403/404

Отдельно проверьте ключ, provider endpoint, модель и регион. Не считайте причиной одинаковой ошибки приложение без подтверждения. Sakana/Google могут требовать отдельный сетевой egress.

### Drive access_denied

Проверьте consent screen, тестового пользователя и scopes. Refresh token не выводить в логи и не сохранять в клиентском общем хранилище.

## 8. Правила публикации операционной информации

Можно публиковать архитектуру, имена образов, команды тестов, generic manifest и чек-листы. Нельзя публиковать PAT, OAuth secrets, refresh tokens, приватные ключи, keystore, DB DSN, реальные invites/pairing secrets и приватные egress credentials.
