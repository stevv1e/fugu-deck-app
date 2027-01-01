# История изменений Fugu Deck

Здесь публикуются заметные пользовательские и технические изменения. Планы на будущее находятся в [ROADMAP.md](ROADMAP.md), а не в списке завершённых изменений.

## 0.32.0 / Space 0.32.0 / SQLite v42 — универсальный чат и живые панели — 1 января 2027

- Ручной режим **«Инжиниринг/Общение» удалён**. SQLite v42 переводит существующие разговоры в `universal`; новые чаты используют его по умолчанию. Агент сам активирует нужные группы инструментов, включая Git, Drive, terminal, media и webhook, но только в пределах прежних ACL и правил подтверждения.
- Прежние личные `talk`-чаты сохраняют сообщения, вложения и маршруты. Они доступны в общей ленте, результатах, terminal selector и multi-model; отдельная legacy-фильтрация больше не нужна.
- Windows dock запоминает позицию и размер для каждого чата, поддерживает right/bottom, скрывает неприменимые Git-вкладки и обновляет Artifacts/media каждые четыре секунды. Android сохраняет полноэкранные результаты с возвратом в исходный чат.
- Добавлены единые loading/empty/error-состояния, retry, accessibility labels/roles и доступный прогресс. Во время и после run видны фактически использованная модель, токены и суммарная стоимость.
- Проверки: backend **193 passed / 1 skipped** после исключения отдельного просроченного временем sponsorship fixture; полный набор имеет один известный unrelated failure с тестовым grant, истёкшим 2027-01-01. Mobile **107 passed / 5 skipped**, Windows **46 passed / 1 skipped**, TypeScript, lint и web export успешны. Опубликованные APK/EXE требуют device-приёмки.

[Release 0.32.0](https://github.com/stevv1e/fugu-deck-app/releases/tag/v0.32.0) · [Android APK](https://github.com/stevv1e/fugu-deck-app/releases/download/v0.32.0/Fugu-Deck-Android-0.32.0-arm64.apk) · [Windows Setup](https://github.com/stevv1e/fugu-deck-app/releases/download/v0.32.0/Fugu-Deck-Setup-0.32.0.exe) · [SHA-256](https://github.com/stevv1e/fugu-deck-app/releases/download/v0.32.0/SHA256SUMS.txt)

## 0.31.2 / Keyguard 0.17.4 — автоматическое продление mTLS — 24 декабря 2026

- Исправлено отсутствие продления 30-дневных сертификатов устройств кластера. Android и Windows проверяют срок при создании сессии и обновляют сертификат за семь дней до истечения.
- Уже истёкший mTLS больше не требует сброса устройства, новых ключей или приглашения. Клиент получает новый сертификат через публичный `join/v1/enroll/status` по свежему доказательству владения исходным session key.
- Keyguard перевыпускает сертификат только активному неотозванному устройству, повторно проверяет исходный CSR и возвращает `cert_expires`. Обычный запрос статуса не вызывает перевыпуск; pending/revoked сертификат не получают.
- Чаты, проекты, OAuth refresh token, API-ключи и SQLite schema не меняются. Публичные HTTPS-сертификаты Let’s Encrypt к этой проблеме отношения не имели.
- Проверки: Go test/race/vet, mobile typecheck/lint, **104 passed / 5 skipped**; добавлены regression-тесты истёкшего, свежего, чужого и отозванного устройства.

[Release 0.31.2](https://github.com/stevv1e/fugu-deck-app/releases/tag/v0.31.2) · [Android APK](https://github.com/stevv1e/fugu-deck-app/releases/download/v0.31.2/Fugu-Deck-Android-0.31.2-arm64.apk) · [Windows Setup](https://github.com/stevv1e/fugu-deck-app/releases/download/v0.31.2/Fugu-Deck-Setup-0.31.2.exe) · [SHA-256](https://github.com/stevv1e/fugu-deck-app/releases/download/v0.31.2/SHA256SUMS.txt)

## 0.31.1 / Space 0.31.1 — Sakana Fugu Max v2 — 15 декабря 2026

- Добавлена **Sakana Fugu Max v2** с API ID `sakana:fugu-max-v2.0`; она первая в каталоге и используется по умолчанию для новых чатов.
- `sakana:fugu-max-v1.0` сохранён для существующих сценариев. Согласно официальному API alias `sakana:fugu-max` теперь использует тариф v2: **$1 / $4.50 / $0.10** за 1M input/output/cached tokens.
- Каталог и оценка стоимости обновлены в backend и standalone Local. Маршрут Sakana через Malaysia и сохранённые пользовательские ключи не меняются.
- **Keyguard 0.17.3** добавляет v2 в серверный allowlist и синхронизирует тариф alias. Полные Go-тесты, race-детектор и vet успешны; реальный запрос через Malaysia вернул HTTP 200 и `OK`.
- Источники: [анонс Fugu Max v2](https://sakana.ai/sakana-code-release/), [официальные тарифы](https://console.sakana.ai/pricing).

[Release 0.31.1](https://github.com/stevv1e/fugu-deck-app/releases/tag/v0.31.1) · [Android APK](https://github.com/stevv1e/fugu-deck-app/releases/download/v0.31.1/Fugu-Deck-Android-0.31.1-arm64.apk) · [Windows Setup](https://github.com/stevv1e/fugu-deck-app/releases/download/v0.31.1/Fugu-Deck-Setup-0.31.1.exe) · [SHA-256](https://github.com/stevv1e/fugu-deck-app/releases/download/v0.31.1/SHA256SUMS.txt)

## 0.31.0 / Space 0.31.0 / SQLite v41 — интерактивный агентский терминал — 13 декабря 2026

- **Terminal Protocol 1.2:** `terminal_write` передаёт ответ в stdin запущенной локальной команды или ручной SSH-сессии. `press_enter` добавляет Enter; вывод продолжается через `terminal_read`. Пароли и токены запрещено передавать через аргументы модели — секретный ввод остаётся ручным PTY-вводом.
- `terminal_sessions` показывает активные локальные/SSH-сессии с автоматическим именем SSH-цели. `terminal_exec` принимает `session=user@host` вместо ручного поиска `attach_job_id`; неоднозначные имена отклоняются, старый параметр сохранён.
- Одноразовая SQLite-очередь ввода привязана к владельцу, устройству и running job. Текст стирается при доставке, отмене, завершении и восстановлении после рестарта; доставленный ввод автоматически не повторяется. Текущий полный доступ устройства распространяется на `terminal_write`, legacy-политика подписи сохраняется.
- `terminal_read` получил `limit`, `tail`, `output_length` и `has_more`, чтобы модель читала длинный вывод порциями вместо повторной загрузки всего журнала. `terminal_jobs(active_only=true)` и подсказка после `wait=false` упрощают фоновую работу.
- Windows передаёт ввод выбранному ConPTY/dedicated/attached процессу; Android — в stdin существующего app-private процесса. Root/admin не повышаются.
- Проверки: backend **194 passed**, mobile **103 passed / 5 skipped**, Windows **46 passed / 1 skipped**, TypeScript, lint и web export. Реальные интерактивные сценарии на опубликованных APK/EXE требуют device-приёмки.

[Release 0.31.0](https://github.com/stevv1e/fugu-deck-app/releases/tag/v0.31.0) · [Android APK](https://github.com/stevv1e/fugu-deck-app/releases/download/v0.31.0/Fugu-Deck-Android-0.31.0-arm64.apk) · [Windows Setup](https://github.com/stevv1e/fugu-deck-app/releases/download/v0.31.0/Fugu-Deck-Setup-0.31.0.exe) · [SHA-256](https://github.com/stevv1e/fugu-deck-app/releases/download/v0.31.0/SHA256SUMS.txt)

## Space / SQLite v40 — доступ Fugu к Drive и media — 11 декабря 2026

- Исправлена миграция старого стандартного агента `fugu`: точный legacy-набор получает отсутствующие `media` и `drive`; изменённые и пользовательские права не перезаписываются.
- В universal-чате `capability_catalog` снова содержит `drive_search`. Агенту не нужен `web_fetch` или отдельное разрешение домена `drive.google.com`: используется подключённый Google OAuth через keyguard.
- Production-причина подтверждена: у `fugu` отсутствовали обе группы, модель вызывала `web_fetch` и получала законный отказ egress. Миграция и видимость инструментов покрыты тестами; backend **186 passed / 1 skipped**.

## 0.30.1 / Space 0.30.1 — 11 декабря 2026

- `process_pdf` больше не ограничивается числом изображений: страницы с embedded images и сканы отрисовываются в JPEG и прикладываются к чату.
- До 12 отрисованных страниц однократно показываются выбранной модели на следующем шаге вместе с текстом/OCR; остальные обрабатываются через `start/end`.
- Сохранены выделенный PDF worker в Малайзии, диапазоны, прогресс, отмена и восстановление задач. Содержимое страниц помечается как данные, а не инструкции.
- Проверки: реальный PDF с изображением, создание JPEG, передача модели без повторной отправки; backend **185 passed / 1 skipped**.

[Release 0.30.1](https://github.com/stevv1e/fugu-deck-app/releases/tag/v0.30.1) · [Android APK](https://github.com/stevv1e/fugu-deck-app/releases/download/v0.30.1/Fugu-Deck-Android-0.30.1-arm64.apk) · [Windows Setup](https://github.com/stevv1e/fugu-deck-app/releases/download/v0.30.1/Fugu-Deck-Setup-0.30.1.exe) · [SHA-256](https://github.com/stevv1e/fugu-deck-app/releases/download/v0.30.1/SHA256SUMS.txt)

## 0.30.0 / Space 0.30.0 / SQLite v39 — 11 декабря 2026

- **Terminal Protocol 1.1:** каждая attached/dedicated команда получает случайный 128-bit nonce. Чужой или повреждённый OSC-marker больше не может завершить job или подменить cwd.
- **Dedicated SSH channel:** при успешном BatchMode probe агент подключается отдельным SSH-процессом с теми же target/ключами и `-T`, без ControlMaster и без повторного выполнения команды. При недоступной неинтерактивной аутентификации используется guarded attached subshell.
- **Attached subshell:** `stty -echo`/`stty echo`, `trap … EXIT`, неинтерактивные `GIT_PAGER`, `PAGER` и `GIT_TERMINAL_PROMPT`. Служебная обёртка не эхируется, remote cwd не меняет пользовательский shell.
- Persistent `sshParent`, строгая очередь и запрет ввода во время agent job. Parser buffers разделены по каналам; local/remote cwd и `channel` возвращаются в журнале и доступны модели.
- Stop/timeout останавливает только нужный процесс и восстанавливает terminal state. Dedicated job не убивает parent.
- Секреты и private keys маскируются перед сохранением вывода. Кнопка **«Очистить»** удаляет локальный snapshot и output журнала, не закрывая SSH.
- Clipboard Ctrl+V/Ctrl+Shift+V/Ctrl+Shift+C сохранён. SQLite schema v39 добавляет `channel` и `remote_cwd`.
- Проверки: Windows **44 passed / 1 skipped на Linux**, 40 fuzz-задач, настоящий attached и dedicated POSIX PTY, mobile TypeScript/lint. На Windows runner добавлен реальный ConPTY/OpenSSH smoke.

[Release 0.30.0](https://github.com/stevv1e/fugu-deck-app/releases/tag/v0.30.0) · [Android APK](https://github.com/stevv1e/fugu-deck-app/releases/download/v0.30.0/Fugu-Deck-Android-0.30.0-arm64.apk) · [Windows Setup](https://github.com/stevv1e/fugu-deck-app/releases/download/v0.30.0/Fugu-Deck-Setup-0.30.0.exe) · [SHA-256](https://github.com/stevv1e/fugu-deck-app/releases/download/v0.30.0/SHA256SUMS.txt)

## 0.29.4 — 11 декабря 2026

- **Hotfix:** remote OSC-marker больше не помечает ручную SSH-сессию завершённой. Добавлен persistent `sshParent` до настоящего локального выхода из SSH.
- Команда агента без точного `attach_job_id` отклоняется внутри SSH до записи в PTY и не остаётся ложной `running`-записью. Это устраняет попадание `Set-Location` и других PowerShell-команд в Linux.
- `stty -echo`/`stty echo` и clipboard 0.29.3 сохранены. После настоящего выхода из SSH локальные команды снова разрешены.
- Regression повторяет remote marker, две запрещённые команды без attach, attached completion и локальный выход. Windows **37 passed**; Space не меняется.

[Release 0.29.4](https://github.com/stevv1e/fugu-deck-app/releases/tag/v0.29.4) · [Android APK](https://github.com/stevv1e/fugu-deck-app/releases/download/v0.29.4/Fugu-Deck-Android-0.29.4-arm64.apk) · [Windows Setup](https://github.com/stevv1e/fugu-deck-app/releases/download/v0.29.4/Fugu-Deck-Setup-0.29.4.exe) · [SHA-256](https://github.com/stevv1e/fugu-deck-app/releases/download/v0.29.4/SHA256SUMS.txt)

## 0.29.3 — 11 декабря 2026

- Attached SSH использует `stty -echo` перед командой агента и `stty echo` после status marker. Длинная `__fugu_rc`/`__fugu_cwd`-обёртка больше не попадает в remote echo даже при backspace, soft-wrap и ANSI; команда отображается локально.
- Проверен настоящий POSIX PTY: служебные команды отсутствуют в потоке, обычный вывод виден один раз, terminal echo восстанавливается.
- В Windows-терминале работают **Ctrl+V / Ctrl+Shift+V** для системной вставки и **Ctrl+Shift+C** для копирования выделения. Поддержан bracketed paste.
- Многострочная вставка заменяет переносы пробелами и не отправляет Enter; обычный ввод в активную PTY сохраняется. Clipboard IPC ограничен окном приложения и 1 МиБ.
- Windows **36 passed**, добавлены mobile clipboard regression и Electron IPC negative test. Space не меняется.

[Release 0.29.3](https://github.com/stevv1e/fugu-deck-app/releases/tag/v0.29.3) · [Android APK](https://github.com/stevv1e/fugu-deck-app/releases/download/v0.29.3/Fugu-Deck-Android-0.29.3-arm64.apk) · [Windows Setup](https://github.com/stevv1e/fugu-deck-app/releases/download/v0.29.3/Fugu-Deck-Setup-0.29.3.exe) · [SHA-256](https://github.com/stevv1e/fugu-deck-app/releases/download/v0.29.3/SHA256SUMS.txt)

## 0.29.2 — 11 декабря 2026

- Исправлено отображение служебной attached SSH-обёртки при мягких переносах ConPTY: newline и повтор пограничного символа (`base\ne64`, `fin\nnd`) больше не обходят фильтр.
- Фильтр также пропускает ANSI escape sequences внутри echo и сохраняет ANSI в обычном цветном выводе команды.
- Regression повторяет production-форму echo, разбивает её на пакеты по 7 байт и проверяет snapshot/job output. Windows **35 passed**; Space не меняется.

[Release 0.29.2](https://github.com/stevv1e/fugu-deck-app/releases/tag/v0.29.2) · [Android APK](https://github.com/stevv1e/fugu-deck-app/releases/download/v0.29.2/Fugu-Deck-Android-0.29.2-arm64.apk) · [Windows Setup](https://github.com/stevv1e/fugu-deck-app/releases/download/v0.29.2/Fugu-Deck-Setup-0.29.2.exe) · [SHA-256](https://github.com/stevv1e/fugu-deck-app/releases/download/v0.29.2/SHA256SUMS.txt)

## 0.29.1 — 11 декабря 2026

- В Windows скрыто echo служебной обёртки `__fugu_rc`, `__fugu_cwd` и OSC status marker при выполнении агентом команды внутри ручной SSH-сессии.
- В терминале и журнале остаются только команда агента, её обычный вывод и prompt. Exit code, удалённый cwd, timeout и сохранение parent SSH-сессии работают как прежде.
- Потоковый фильтр проверен при разбиении echo на пакеты по 7 байт. Windows **35 passed**; серверная часть и SQLite schema не меняются.

[Release 0.29.1](https://github.com/stevv1e/fugu-deck-app/releases/tag/v0.29.1) · [Android APK](https://github.com/stevv1e/fugu-deck-app/releases/download/v0.29.1/Fugu-Deck-Android-0.29.1-arm64.apk) · [Windows Setup](https://github.com/stevv1e/fugu-deck-app/releases/download/v0.29.1/Fugu-Deck-Setup-0.29.1.exe) · [SHA-256](https://github.com/stevv1e/fugu-deck-app/releases/download/v0.29.1/SHA256SUMS.txt)

## 0.29.0 / Space 0.29.0 / SQLite v38 — 10 декабря 2026

- **Typed Artifacts:** инструмент `present_result` создаёт и обновляет сохраняемые результаты. Поддержаны markdown, table, chart, form, diff, file, terminal, approval, media, source и artifact references. HTML/JavaScript и неизвестные блоки отклоняются.
- SQLite schema v38 хранит текущие Artifacts и все ревизии. API возвращает список и историю; ссылки на вложения/media проверяются по чату. Клиент повторно валидирует каждый блок.
- Результаты Android/Windows отображают ревизии, таблицы, bar charts, diff, интерактивные локальные формы, файлы и источники. Список Artifacts/media обновляется каждые 4 секунды; Artifacts доступны и в правой панели чата.
- **Run Center:** реальные шаги, токены, стоимость, capabilities, pending approvals, stop и resume; добавлены сводные счётчики вместо только технического списка.
- **Проекты:** реальные метрики проектов/заметок/репозиториев, карточная сетка и быстрые Workspace/Знания/Расписания.
- **Windows Workspace:** терминал можно закрепить справа или снизу; выбор сохраняется для рабочего контекста. Desktop TopBar стал компактнее.
- Termux renderer не включён: официальные `terminal-view`/`terminal-emulator` имеют GPL-3.0, а не Apache-2.0; добавление требует отдельного лицензионного решения. Текущий Android native shell продолжает работать.
- Проверки: backend **182 passed / 1 skipped**, mobile **102 passed / 5 skipped**, Windows **35 passed**, TypeScript, lint и web export. Реальные model-generated Artifact и dock на опубликованных клиентах требуют device-приёмки.

[Release 0.29.0](https://github.com/stevv1e/fugu-deck-app/releases/tag/v0.29.0) · [Android APK](https://github.com/stevv1e/fugu-deck-app/releases/download/v0.29.0/Fugu-Deck-Android-0.29.0-arm64.apk) · [Windows Setup](https://github.com/stevv1e/fugu-deck-app/releases/download/v0.29.0/Fugu-Deck-Setup-0.29.0.exe) · [SHA-256](https://github.com/stevv1e/fugu-deck-app/releases/download/v0.29.0/SHA256SUMS.txt)

## 0.28.0 — 10 декабря 2026

- **Client 1.0 становится основным интерфейсом для новой конфигурации.** Явно сохранённый выбор «Прежний» не меняется; вернуть legacy можно в параметрах или из статусной строки Windows.
- Добавлен общий `clientCommands` каталог: `Ctrl+K` теперь открывает результаты, Workspace, оба терминала, Git/репозитории, подключения, серверы, разрешения, скилы, устройства и расходы. На project route добавляются знания и расписания.
- Все **27 утверждённых функциональных областей** связаны с реальными Expo Router экранами и командами. Машинный parity-тест проверяет существование каждого route и покрытие каждой области каталогом.
- Universal chat, dynamic capabilities, вложения, модели, Run Center, проекты, Drive, media, модули, E2EE, обновления и полный доступ терминала используют существующие реализации без дублирования.
- На Windows пользователь подтвердил реальные unsigned terminal и ввод в чат на 0.27.1. Android absolute cwd, полный Client 1.0 и остальная device matrix продолжают приёмку.
- Проверки: backend **180 passed / 1 skipped**, mobile **100 passed / 5 skipped**, Windows **35 passed**, TypeScript, lint и web export. Space 0.26.0 не меняется. Typed Generative UI/Artifacts и Termux renderer остаются отдельными будущими этапами.

[Release 0.28.0](https://github.com/stevv1e/fugu-deck-app/releases/tag/v0.28.0) · [Android APK](https://github.com/stevv1e/fugu-deck-app/releases/download/v0.28.0/Fugu-Deck-Android-0.28.0-arm64.apk) · [Windows Setup](https://github.com/stevv1e/fugu-deck-app/releases/download/v0.28.0/Fugu-Deck-Setup-0.28.0.exe) · [SHA-256](https://github.com/stevv1e/fugu-deck-app/releases/download/v0.28.0/SHA256SUMS.txt)

## 0.27.1 — 10 декабря 2026

- Исправлен фактический повторный approval в полном доступе: `deviceTerminalPoll` вручную собирал body и не отправлял `agent_signature`. Production-журнал показал `mode=extended`, но `agent_signature=true`; теперь `false` сериализуется явно и сервер не возвращается к безопасному default.
- Исправлен захват клавиатуры xterm: убраны автоматические `term.focus()` при монтировании и завершении async ConPTY start. Терминал получает фокус только по прямому клику, а pointerdown вне терминала освобождает скрытое textarea для composer.
- Async start после unmount игнорируется, cleanup снимает listeners и делает blur. Финальные run events из 0.27.0 продолжают закрывать поток сразу.
- Проверки: backend **180 passed / 1 skipped**, mobile **99 passed / 5 skipped**, Windows **35 passed**, TypeScript, lint и web export. Space 0.26.0 не меняется. Реальные composer и unsigned-команды требуют повторной device-приёмки.

[Release 0.27.1](https://github.com/stevv1e/fugu-deck-app/releases/tag/v0.27.1) · [Android APK](https://github.com/stevv1e/fugu-deck-app/releases/download/v0.27.1/Fugu-Deck-Android-0.27.1-arm64.apk) · [Windows Setup](https://github.com/stevv1e/fugu-deck-app/releases/download/v0.27.1/Fugu-Deck-Setup-0.27.1.exe) · [SHA-256](https://github.com/stevv1e/fugu-deck-app/releases/download/v0.27.1/SHA256SUMS.txt)

## 0.27.0 — 10 декабря 2026

- Исправлена блокировка composer после терминала: финальные события `done`, `cancelled` и `error` сразу закрывают run stream и возвращают поле ввода, не дожидаясь отдельного SSE-кадра `end`. Повторный `onEnd` подавляется.
- Локальный терминал переведён в **полный доступ**: ручные команды и агент выполняют read/write/danger без подтверждения, включая attached SSH. Старые сохранённые настройки read-only, allowlist и подписей перезаписываются при запуске.
- Новые клиенты всегда используют `extended` и `agent_signature=false`. Windows принимает любую существующую cwd; Android принимает абсолютную cwd в пределах прав приложения ОС. Выбранная начальная папка сохраняется как удобный cwd, а не как граница доступа.
- Из карточки правил агента убран неэффективный переключатель подтверждений терминала. Технические timeout, stop, риск и журнал остаются; права текущего пользователя ОС не повышаются.
- Проверки: backend **180 passed / 1 skipped**, mobile **97 passed / 5 skipped**, Windows **35 passed**, TypeScript, lint и web export. Space 0.26.0 не меняется. Реальные composer и полный доступ на устройствах требуют приёмки.

[Release 0.27.0](https://github.com/stevv1e/fugu-deck-app/releases/tag/v0.27.0) · [Android APK](https://github.com/stevv1e/fugu-deck-app/releases/download/v0.27.0/Fugu-Deck-Android-0.27.0-arm64.apk) · [Windows Setup](https://github.com/stevv1e/fugu-deck-app/releases/download/v0.27.0/Fugu-Deck-Setup-0.27.0.exe) · [SHA-256](https://github.com/stevv1e/fugu-deck-app/releases/download/v0.27.0/SHA256SUMS.txt)

## 0.26.0 / Space 0.26.0 — 10 декабря 2026

- В настройках локального терминала добавлен отдельный переключатель **«Агент без подтверждения»**. Он действует только на выбранном устройстве и не связан с настройкой подписи ручных команд.
- По умолчанию подпись агентских write/danger остаётся обязательной. После явного отключения `agent_signature` агент выполняет команды без approval даже при общей настройке агента `sign`; это работает и для attached SSH-сессии.
- Разрешение проверяется трижды: перед ожиданием approval, при постановке job и непосредственно перед запуском процесса на Windows/Android. Старые клиенты без поля остаются в безопасном режиме.
- Режимы read/workspace/allowlist/extended, cwd, allowlist, риск, таймауты, stop, ACL агента и журнал не отключаются. Отзыв настройки снова запрещает unsigned write/danger.
- Проверки: backend **180 passed / 1 skipped**, mobile **95 passed / 5 skipped**, Windows **34 passed**, TypeScript, lint и web export. Production Space подтвердил default deny и explicit opt-in; реальная приёмка на опубликованных клиентах выполняется отдельно.

[Release 0.26.0](https://github.com/stevv1e/fugu-deck-app/releases/tag/v0.26.0) · [Android APK](https://github.com/stevv1e/fugu-deck-app/releases/download/v0.26.0/Fugu-Deck-Android-0.26.0-arm64.apk) · [Windows Setup](https://github.com/stevv1e/fugu-deck-app/releases/download/v0.26.0/Fugu-Deck-Setup-0.26.0.exe) · [SHA-256](https://github.com/stevv1e/fugu-deck-app/releases/download/v0.26.0/SHA256SUMS.txt)

## 0.25.10 — 10 декабря 2026

- Исправлена задержка отображения вывода агентских команд в открытом терминале Windows: больше не должно требоваться переключение в другое приложение и возврат в Fugu Deck.
- Electron сохраняет таймеры и кадры при потере фокуса через `backgroundThrottling: false`. После обработки каждого блока xterm явно обновляет видимые строки; автопрокрутка следует за выводом только если пользователь уже находился внизу.
- Тот же путь отрисовки используется для результата SSH Gateway. Проверки: mobile **94 passed / 5 skipped**, Windows **33 passed**, TypeScript, lint и web export. Настоящий xterm в headless Electron отрисовал текст при `focused=false`. Реальная отрисовка на ПК требует device-приёмки; выполнение attached read-команды на 0.25.9 уже подтверждено.

[Release 0.25.10](https://github.com/stevv1e/fugu-deck-app/releases/tag/v0.25.10) · [Android APK](https://github.com/stevv1e/fugu-deck-app/releases/download/v0.25.10/Fugu-Deck-Android-0.25.10-arm64.apk) · [Windows Setup](https://github.com/stevv1e/fugu-deck-app/releases/download/v0.25.10/Fugu-Deck-Setup-0.25.10.exe) · [SHA-256](https://github.com/stevv1e/fugu-deck-app/releases/download/v0.25.10/SHA256SUMS.txt)

## 0.25.9 / SQLite v37 — 9 декабря 2026

- Владелец может вручную подключиться к Linux SSH-узлу, а затем агент выполняет команды **внутри той же сессии** через `terminal_exec` с `attach_job_id`. Это закрывает случай узлов, к которым модель не может подключиться самостоятельно.
- `terminal_jobs` возвращает parent для прикрепления. Каждая команда агента — отдельный job с риском, журналом и обязательной подписью write/danger; `attach_job_id` входит в подписанные аргументы. Ручной unsigned bypass не распространяется на модель.
- Завершение attached-команды не закрывает родительскую сессию. Stop attached оставляет parent активным, stop parent завершает и attached. Поддержаны POSIX marker и remote cwd; Android-attach явно отклонён.
- SQLite schema v37 добавляет `attach_job_id`. Проверки: backend **178 passed / 1 skipped**, Windows **33 passed**, TypeScript и профильный lint. На опубликованном EXE реальная attached read-команда завершилась с кодом `0`, родительская сессия осталась активной; write/danger и stop требуют отдельной device-приёмки.

[Release 0.25.9](https://github.com/stevv1e/fugu-deck-app/releases/tag/v0.25.9) · [Android APK](https://github.com/stevv1e/fugu-deck-app/releases/download/v0.25.9/Fugu-Deck-Android-0.25.9-arm64.apk) · [Windows Setup](https://github.com/stevv1e/fugu-deck-app/releases/download/v0.25.9/Fugu-Deck-Setup-0.25.9.exe) · [SHA-256](https://github.com/stevv1e/fugu-deck-app/releases/download/v0.25.9/SHA256SUMS.txt)

## Space main-c5237d2b0279 / SQLite v36 — 9 декабря 2026

- Исправлена видимость terminal-инструментов у старого агента Fugu: его сохранённый спуск доступов не содержал `terminal`, поэтому модель правильно сообщала об отсутствии `terminal_jobs` и `terminal_read`, несмотря на их наличие в backend.
- SQLite schema v36 добавляет `terminal` только к точному legacy-списку `git/ssh/memory/files/skills/mcp/web/webhook`. Изменённые или явно отозванные списки не перезаписываются.
- Проверено, что группа выдаёт все пять схем: `terminal_devices`, `terminal_exec`, `terminal_read`, `terminal_stop`, `terminal_jobs`; без неё terminal-схемы отсутствуют. Backend **177 passed, 1 skipped**. Клиент остаётся 0.25.8.

## Space main-41feb1ce2306 — 9 декабря 2026

- Агент получил явное правило при вопросе об открытом терминале сначала вызывать `terminal_jobs` и `terminal_read`, а не уходить в отдельный список `ssh_servers`/SSH Gateway. Ручная активная SSH-сессия теперь обнаруживается как `running` вместе с командой и выводом.
- Реальный production-журнал содержал активное подключение пользователя `ssh root@201.18.222.71`, но модель не вызывала `terminal_jobs` и ошибочно сообщала об отсутствии доступа. Обновлены SYSTEM_PROMPT, UNIVERSAL_PROMPT и описание инструмента.
- Модель не получает независимый канал ввода в активную ручную сессию; для agent-driven подключения пользователь сначала завершает свою сессию через `exit`. Проверки: backend **175 passed, 1 skipped**. Клиент остаётся 0.25.8 — обновление APK/EXE не требуется.

## 0.25.8 — 9 декабря 2026

- Исправлен непосредственный запуск Microsoft OpenSSH в «Это устройство»: в минимальное окружение ConPTY добавлен стандартный `ProgramData`, который OpenSSH требует даже для `ssh -V` и вывода usage.
- До исправления локальные команды `ssh`, `ssh root@…` и `ssh user@host` действительно создавались, но завершались примерно за 0,4 секунды с кодом 255 и пустым выводом; `ipconfig`, `pwd` и `Get-Command ssh` работали. Это подтверждено журналом production-задач и совпадает с независимо воспроизведённым Windows OpenSSH environment bug.
- `ProgramData` вычисляется из системного диска либо берётся из существующего стандартного значения; остальные переменные окружения и секреты не наследуются. Интерактивный ввод host key/пароля из 0.25.7 сохранён.
- Проверки: Windows 31 passed, включая отсутствие `ProgramData` в родительском environment. Реальные `ssh -V`, host key и подключения к двум узлам на опубликованном EXE требуют device-приёмки. Space остаётся 0.25.6.

[Release 0.25.8](https://github.com/stevv1e/fugu-deck-app/releases/tag/v0.25.8) · [Android APK](https://github.com/stevv1e/fugu-deck-app/releases/download/v0.25.8/Fugu-Deck-Android-0.25.8-arm64.apk) · [Windows Setup](https://github.com/stevv1e/fugu-deck-app/releases/download/v0.25.8/Fugu-Deck-Setup-0.25.8.exe) · [SHA-256](https://github.com/stevv1e/fugu-deck-app/releases/download/v0.25.8/SHA256SUMS.txt)

## 0.25.7 — 9 декабря 2026

- Исправлен ввод в уже запущенном Windows-процессе: ответы `yes/no`, пароль SSH, Enter и другие клавиши передаются в тот же ConPTY вместо игнорирования до таймаута.
- После завершения процесса ввод снова требует отдельный job; подмена origin и обход подписи модели не добавлены. Ctrl+C по-прежнему останавливает активную команду.
- Интерактивный `ssh`/`ssh.exe` получает таймаут 3600 секунд вместо 120; обычные команды сохраняют прежний лимит.
- Проверки: mobile 93 passed / 5 skipped, Windows 30 passed, TypeScript, профильный lint и web export. Реальные host key/password/exit на опубликованном EXE требуют device-приёмки. Space остаётся 0.25.6 — серверный rollout не требуется.

[Release 0.25.7](https://github.com/stevv1e/fugu-deck-app/releases/tag/v0.25.7) · [Android APK](https://github.com/stevv1e/fugu-deck-app/releases/download/v0.25.7/Fugu-Deck-Android-0.25.7-arm64.apk) · [Windows Setup](https://github.com/stevv1e/fugu-deck-app/releases/download/v0.25.7/Fugu-Deck-Setup-0.25.7.exe) · [SHA-256](https://github.com/stevv1e/fugu-deck-app/releases/download/v0.25.7/SHA256SUMS.txt)

## 0.25.6 / Space 0.25.6 / SSH Gateway — 9 декабря 2026

- **Client 1.0 preview** опубликован как opt-in: универсальный чат, dynamic capabilities, новые Windows/Android оболочки, Run Center и панели результатов. Прежний интерфейс остаётся по умолчанию; Space получил SQLite schema v35. Полное feature parity и device acceptance нового UI ещё не завершены.
- Windows получил постоянную ConPTY PowerShell/cmd с `xterm.js`, сохранением cwd и scrollback; SSH Gateway поддерживает persistent PTY с сохранением cwd между командами.
- Ручной ввод владельца больше не ждёт подтверждения и подписи каждой команды. В настройках терминала можно вернуть **«Подпись ручных команд»**; команды, сгенерированные моделью, по-прежнему требуют подписи и не могут подменить origin. Режимы read/workspace/allowlist/extended, cwd и allowlist продолжают действовать.
- В минимальный Windows PATH добавлен системный OpenSSH, поэтому `ssh`/`ssh.exe` распознаётся PowerShell. Уменьшены задержка опроса локального вывода и лишние перерисовки терминала.
- Проверки: backend 173 passed, mobile 92 passed / 5 skipped, Windows 29 passed, Go race/vet, TypeScript, lint и web export. Реальные ConPTY/OpenSSH и persistent SSH на опубликованных клиентах требуют device-приёмки.

[Release 0.25.6](https://github.com/stevv1e/fugu-deck-app/releases/tag/v0.25.6) · [Android APK](https://github.com/stevv1e/fugu-deck-app/releases/download/v0.25.6/Fugu-Deck-Android-0.25.6-arm64.apk) · [Windows Setup](https://github.com/stevv1e/fugu-deck-app/releases/download/v0.25.6/Fugu-Deck-Setup-0.25.6.exe) · [SHA-256](https://github.com/stevv1e/fugu-deck-app/releases/download/v0.25.6/SHA256SUMS.txt)

## 0.25.5 / Space 0.25.5 — 1 декабря 2026

- Чат на Android и Windows переведён на перевёрнутый виртуализированный список: последние сообщения находятся на offset `0`, поэтому открытие и потоковый ответ не требуют приблизительного `scrollToEnd` по строкам переменной высоты.
- Сервер отдаёт историю страницами по 80 сообщений через `before`/`limit`; старый вызов без параметров сохраняет полный ответ. Один жест к старым сообщениям запрашивает только одну страницу, а кнопка «Предыдущие сообщения» остаётся явным запасным действием.
- Ключи сохранённых сообщений привязаны к ID в БД, строки и разбор RichText мемоизированы. События потока применяются пакетами каждые 50 мс, а не отдельным обновлением экрана на каждый token.
- `removeClippedSubviews` включён только на нативных клиентах: на web он мог менять `overflow` и мешать нормальному скроллу. Колесо или жест пользователя отключают автоследование; кнопка вниз возвращает к последним сообщениям мгновенно.
- Проверки: backend 163 passed / 1 skipped, mobile 92 tests / 0 failed / 5 skipped, Windows 23 passed, TypeScript, lint и web export. Настоящий экран Chat в headless Electron трижды прошёл 320 сообщений, две страницы истории и 2001 потоковых событий; финальный offset — `0`. Опубликованные APK/EXE требуют отдельной device-приёмки.

[Release 0.25.5](https://github.com/stevv1e/fugu-deck-app/releases/tag/v0.25.5) · [Android APK](https://github.com/stevv1e/fugu-deck-app/releases/download/v0.25.5/Fugu-Deck-Android-0.25.5-arm64.apk) · [Windows Setup](https://github.com/stevv1e/fugu-deck-app/releases/download/v0.25.5/Fugu-Deck-Setup-0.25.5.exe) · [SHA-256](https://github.com/stevv1e/fugu-deck-app/releases/download/v0.25.5/SHA256SUMS.txt)

## Space main-cc445c997748 — 30 ноября 2026

- `webhook_send` теперь выдаётся модели и в режиме **«Инжиниринг»**, и в режиме **«Общение»**, если агенту разрешён доступ `webhook` и подключение настроено.
- SQLite schema v34 исправляет доступ старого агента Fugu: прежняя миграция пропускала список, отличающийся от одного точного JSON. Остальные доступы сохраняются, а явный отзыв `webhook` после миграции не перезаписывается.
- На production проверены schema v34, доступ Fugu и наличие функции в обоих режимах. Версии Android/Windows остаются 0.25.4 — обновлять приложение для этого серверного исправления не нужно.

## 0.25.4 / Space 0.25.4 / Keyguard 0.17.2 — 29 ноября 2026

- Исправлен режим webhook **«Только текст»**: теперь значение сериализуется как JSON-строка, например `"Текст сообщения"`, без объекта и поля `text`.
- Переносы строк, кавычки, обратная косая и другие специальные символы корректно экранируются. `Content-Type: application/json` сохраняется.
- Это исправляет совместимость с endpoint, которые принимают JSON string, но отклоняют незакавыченный raw text или объект.

[Release 0.25.4](https://github.com/stevv1e/fugu-deck-app/releases/tag/v0.25.4) · [Android APK](https://github.com/stevv1e/fugu-deck-app/releases/download/v0.25.4/Fugu-Deck-Android-0.25.4-arm64.apk) · [Windows Setup](https://github.com/stevv1e/fugu-deck-app/releases/download/v0.25.4/Fugu-Deck-Setup-0.25.4.exe) · [SHA-256](https://github.com/stevv1e/fugu-deck-app/releases/download/v0.25.4/SHA256SUMS.txt)

## 0.25.3 / Space 0.25.3 / Keyguard 0.17.1 — 29 ноября 2026

- В настройках HTTPS webhook добавлен выбор **«Только текст»**: тело запроса содержит точный UTF-8-текст без JSON-объекта, поля `text` и кавычек. `Content-Type: application/json` сохраняется для совместимости с такими endpoint.
- Прежний режим **JSON `{"text":"…"}`** остаётся по умолчанию; существующие подключения продолжают работать без изменения формата.
- Формат входит в HPKE-конфигурацию и подписанное `body_format`, отображается до биометрии и сверяется keyguard после расшифровки.
- Standalone получил `WEBHOOK_BODY_FORMAT=json|raw`. Добавлены backend, mobile и keyguard-тесты JSON/raw и неизвестных форматов.

[Release 0.25.3](https://github.com/stevv1e/fugu-deck-app/releases/tag/v0.25.3) · [Android APK](https://github.com/stevv1e/fugu-deck-app/releases/download/v0.25.3/Fugu-Deck-Android-0.25.3-arm64.apk) · [Windows Setup](https://github.com/stevv1e/fugu-deck-app/releases/download/v0.25.3/Fugu-Deck-Setup-0.25.3.exe) · [SHA-256](https://github.com/stevv1e/fugu-deck-app/releases/download/v0.25.3/SHA256SUMS.txt)

Windows 0.25.3 остаётся намеренно unsigned и может вызвать SmartScreen. Для raw-режима пересохраните существующий webhook с выбором «Только текст».

## 0.25.2 — 29 ноября 2026

- Исправлена PowerShell-интерполяция `${file}` в проверке Windows Release: прежний `$file:` вызывал ParserError до публикации уже собранного EXE.
- Явный unsigned-режим, проверки `NotSigned`, Ed25519-манифеста и SHA-256 сохранены.

[Release 0.25.2](https://github.com/stevv1e/fugu-deck-app/releases/tag/v0.25.2) · [Windows Setup](https://github.com/stevv1e/fugu-deck-app/releases/download/v0.25.2/Fugu-Deck-Setup-0.25.2.exe) · [SHA-256](https://github.com/stevv1e/fugu-deck-app/releases/download/v0.25.2/SHA256SUMS.txt)

## 0.25.1 — 29 ноября 2026

- Добавлен явный режим **unsigned Windows Release** для установок без Authenticode-сертификата. Он включается только переменной репозитория `DECK_ALLOW_UNSIGNED_WINDOWS=true` и не меняет строгость подписанного режима.
- CI записывает политику в `release.json`, проверяет статус `NotSigned` обоих EXE и выводит предупреждение. Без явного флага отсутствие PFX по-прежнему останавливает Release.
- Обновления Windows по-прежнему скачиваются только из точного официального GitHub Release и проверяют Ed25519-манифест, размер и SHA-256. Клиент пропускает Authenticode только если политика `allowUnsigned` встроена в его собственную сборку; подписанная сборка не примет unsigned или чужого издателя.
- Windows может предупредить о неизвестном издателе через SmartScreen. При появлении PFX можно вернуть Authenticode с закреплением точного subject.

[Release 0.25.1](https://github.com/stevv1e/fugu-deck-app/releases/tag/v0.25.1) · [Windows Setup](https://github.com/stevv1e/fugu-deck-app/releases/download/v0.25.1/Fugu-Deck-Setup-0.25.1.exe) · [SHA-256](https://github.com/stevv1e/fugu-deck-app/releases/download/v0.25.1/SHA256SUMS.txt)

## 0.25.0 / Space 0.25.0 / Keyguard 0.17.0 — 29 ноября 2026

- В **Подключения** добавлен произвольный HTTPS webhook: владелец сохраняет endpoint и необязательный Bearer-токен, затем может отправить тестовое сообщение кнопкой.
- Агент получил инструмент `webhook_send`: `POST application/json` с телом `{"text":"…"}` только на заранее сохранённый адрес. Отдельное правило подтверждения находится в настройках агента.
- Endpoint и токен шифруются на устройстве через HPKE для keyguard. Адрес показывается перед подписью и сверяется с расшифрованными настройками; модель не получает endpoint, query-secret или Bearer-токен.
- Keyguard разрешает только публичные HTTPS-домены на порту 443, блокирует приватные адреса после DNS и не следует редиректам. Поддерживается любой ответ 2xx; текст ограничен 20 000 символов.
- Standalone использует серверные `WEBHOOK_URL` и необязательный `WEBHOOK_BEARER_TOKEN`. SQLite schema v33 добавляет доступ webhook агенту Fugu по умолчанию; для остальных агентов он выдаётся отдельно.
- Проверки: backend 160 passed, mobile 86 passed / 2 skipped с настоящим `kgcheck`, TypeScript/lint/web export, keyguard Go vet и race-тесты. Живая доставка на пользовательский endpoint остаётся отдельной приёмкой.

[Скачать Android APK 0.25.0](https://github.com/stevv1e/fugu-deck-app/releases/download/v0.25.0/Fugu-Deck-Android-0.25.0-arm64.apk) · [Release](https://github.com/stevv1e/fugu-deck-app/releases/tag/v0.25.0) · [SHA-256](https://github.com/stevv1e/fugu-deck-app/releases/download/v0.25.0/SHA256SUMS.txt)

Windows stable остаётся 0.18.1 до настройки Authenticode PFX.

## 0.24.0 / Space 0.24.0 / Control Plane 0.16.0 — 28 ноября 2026

- В Workspace добавлена вкладка **«Устройство»**: локальный PowerShell/cmd через ConPTY на Windows и app-private `/system/bin/sh` на Android, без root и автоматической эскалации администратора.
- Ручные команды и агент используют общие задачи, вкладки, историю, живой вывод, фоновый режим, таймаут и остановку. Добавлены `terminal_devices`, `terminal_exec`, `terminal_read`, `terminal_stop` и `terminal_jobs`.
- Режимы read-only, рабочая папка, allowlist и расширенный доступ применяются локально. Изменения и опасные команды требуют подписи даже при настройке агента `none`; подписанный хэш связывает команду, `device_id`, `cwd`, shell и таймаут.
- Устройство получает задачи аутентифицированным long poll по существующему mTLS/DPoP-каналу. Control Plane добавляет `did` в Space token, поэтому устройство не может забрать чужую очередь. При ошибке канала или уходе пространства процесс останавливается.
- Окружение процесса очищено от API/GitHub/device secrets. Вывод ограничен 512 КиБ. SQLite schema v32 хранит журнал; после перезапуска Space начатая команда получает неизвестный результат и никогда не повторяется автоматически.
- Добавлены attack-тесты подмены аргументов, чужого устройства, неподписанной danger-команды, отмены, переполнения вывода и восстановления после перезапуска.

[Скачать Android APK 0.24.0](https://github.com/stevv1e/fugu-deck-app/releases/download/v0.24.0/Fugu-Deck-Android-0.24.0-arm64.apk) · [Release](https://github.com/stevv1e/fugu-deck-app/releases/tag/v0.24.0) · [SHA-256](https://github.com/stevv1e/fugu-deck-app/releases/download/v0.24.0/SHA256SUMS.txt)

Windows stable остаётся 0.18.1 до настройки Authenticode PFX. Выполнение реальных команд, отмена, обрыв связи и revoke на опубликованных клиентах остаются отдельной приёмкой.

## 0.23.0 / Space 0.23.0 — 28 ноября 2026

- Git-модули получили автоматическую E2EE-синхронизацию Android ↔ Windows: постоянная offline-очередь, запуск при старте/возвращении в приложение и проверка каждые 45 секунд в активном приложении.
- Vector clocks объединяют независимые изменения и передают удаления через tombstones. Параллельное изменение одного модуля останавливает автоматическую запись и требует явного выбора версии в интерфейсе.
- Добавлен `fugu-e2ee/2`: случайный ключ XChaCha20-Poly1305, PBKDF2-SHA256 для passphrase wrap, свежий nonce каждой ревизии. Ключ хранится в Android Keystore или Windows DPAPI; фраза не сохраняется.
- Поддержаны смена парольной фразы, повторная разблокировка и восстановление потерянного серверного конверта из настроенного устройства. Ручной `fugu-e2ee/1` остаётся доступен для совместимости.
- SQLite schema v31 добавляет `sync_blobs.revision` с атомарной optimistic concurrency. Старый `base_updated_at` продолжает работать; сервер по-прежнему не получает код, ID/имена модулей или секреты.
- Windows secrets теперь проходят через изолированный Electron IPC и `safeStorage`; добавлены тесты чужого окна, недоступного DPAPI, merge/conflict/offline queue и гонки серверных ревизий.

[Скачать Android APK 0.23.0](https://github.com/stevv1e/fugu-deck-app/releases/download/v0.23.0/Fugu-Deck-Android-0.23.0-arm64.apk) · [Release](https://github.com/stevv1e/fugu-deck-app/releases/tag/v0.23.0) · [SHA-256](https://github.com/stevv1e/fugu-deck-app/releases/download/v0.23.0/SHA256SUMS.txt)

Windows stable остаётся 0.18.1 до настройки Authenticode PFX. Двусторонняя приёмка offline-очереди, смены фразы и конфликтов на опубликованных клиентах остаётся в acceptance matrix.

## 0.22.0 / Space 0.22.0 / Keyguard 0.15.0 — 27 ноября 2026

- `process_pdf` принимает диапазон `start/end`; результат сохраняет исходное число страниц и фактические обработанные номера. Отдельное правило подтверждения PDF/OCR добавлено в настройки агентов.
- Worker получил управляемые `status`, `result` и `cancel`. Keyguard пропускает только строгие routes и сам подставляет namespace аутентифицированного пространства; произвольный URL или новый egress не добавлены.
- Отмена останавливает активный Tesseract на worker. Android и Windows показывают прогресс по страницам и кнопку «Остановить обработку».
- Media jobs перешли на SQLite schema v30 с options/checkpoints. После перезапуска Space PDF продолжает опрос существующей worker-задачи; транскрибация не повторяет завершённые аудиофрагменты.
- API-ключи, DPoP/mTLS-ключи и подписи не записываются в checkpoints. Если standalone перезапуск потерял пользовательский ключ в памяти, для продолжения нужен настроенный серверный ключ или новый запрос с ключом.
- Активное содержимое PDF не исполняется и не попадает в текстовый результат; добавлены тесты отмены, диапазонов, namespace и восстановления.

[Скачать Android APK 0.22.0](https://github.com/stevv1e/fugu-deck-app/releases/download/v0.22.0/Fugu-Deck-Android-0.22.0-arm64.apk) · [Release](https://github.com/stevv1e/fugu-deck-app/releases/tag/v0.22.0) · [SHA-256](https://github.com/stevv1e/fugu-deck-app/releases/download/v0.22.0/SHA256SUMS.txt)

Keyguard 0.15.0 и Malaysia worker развёрнуты перед Space 0.22.0. Windows stable остаётся 0.18.1 до настройки Authenticode PFX; новый Windows Release не выдаётся за опубликованный без подписанного EXE.

## 0.21.0 — 27 ноября 2026

- Поиск по базе знаний возвращает короткие доказательства вокруг совпадения. Полная заметка доступна агенту через `memory_read`, а пользователю — прежним нажатием на карточку.
- Добавлены `memory_verify` и `POST /api/memory/{id}/verify`: on-demand сверка с GitHub/GitLab, fresh/stale/unavailable, записанная и текущая ревизии, фрагмент текущего источника.
- В карточке заметки добавлены понятный статус, дата последней проверки и кнопка «Проверить актуальность».
- Проверка работает только через существующие Git providers; произвольный URL или SSH-доступ новому endpoint не добавлялся.

[Скачать Android APK 0.21.0](https://github.com/stevv1e/fugu-deck-app/releases/download/v0.21.0/Fugu-Deck-Android-0.21.0-arm64.apk) · [Release](https://github.com/stevv1e/fugu-deck-app/releases/tag/v0.21.0) · [SHA-256](https://github.com/stevv1e/fugu-deck-app/releases/download/v0.21.0/SHA256SUMS.txt)

Space 0.21.0 развёрнут. Windows stable остаётся 0.18.1: Release 0.21.0 остановлен обязательной проверкой Authenticode, поскольку `WIN_CSC_LINK`/PFX ещё не настроен. Проверка подписи не отключалась.

## Space 0.20.0 — 27 ноября 2026

- Добавлены `repo_map` и `read_symbol`: агент сначала получает карту и сигнатуры, затем читает конкретные диапазоны кода.
- Runs сохраняют шаги, SSE-события, usage, router metadata и tool checkpoints в SQLite. После перезапуска «Повторить» продолжает тот же run без повторного выполнения завершённых инструментов.
- Незавершённое write/danger-действие не повторяется автоматически; повтор `call_id` с другими аргументами запрещён.
- Добавлен opt-in `auto:auto` с детерминированными simple/code/complex/media-правилами. Ручной выбор и явные fallback не изменены.
- Добавлены offline и live quality/cost/latency evals. Offline baseline: router 4/4; на синтетических 20 файлах map на 76,45% меньше полного исходного текста. Это не production-benchmark моделей.

## main — Authenticode, ещё не выпущено

- Windows CI поддерживает Authenticode/SHA-256 с RFC 3161 timestamp для приложения и NSIS; Release без PFX и точного publisher завершается ошибкой.
- Перед обновлением или откатом клиент проверяет доверенную Authenticode-подпись и закреплённый subject издателя в дополнение к Ed25519/SHA-256; неподписанный или чужой EXE удаляется без запуска.
- Исправлена публикация `update-windows-beta.json` в pre-release.
- Для реального подписанного релиза ещё нужен сертификат издателя и проверка на Windows. Откат с первого подписанного релиза на старый unsigned EXE будет намеренно отклонён.

## 0.18.1 / Space 0.19.0 / Control Plane 0.12.0 — 25 ноября 2026

[Скачать релиз](https://github.com/stevv1e/fugu-deck-app/releases/tag/v0.18.1)

- Внутри чата добавлен переключатель **Инжиниринг/Общение**. Он сохраняет историю и вложения, а исходный инженерный проект запоминается на сервере для возврата с любого устройства.
- «Общение» по-прежнему не получает Git, SSH, MCP и память проекта; multi-model сценарий доступен только в инженерном режиме.
- Добавлены stable/beta-каналы с отдельными Ed25519-подписанными манифестами. Beta создаётся из GitHub pre-release и не может заменить stable без явного выбора.
- Control Plane отдаёт stable, beta и предыдущую stable-версию; старый ответ `latest`/`url` сохранён.
- На Windows добавлен явный откат на предыдущий stable: старый установщик скачивается отдельно, проверяется по подписи/SHA-256 и запускается только после подтверждения.
- Обычное обновление по-прежнему отклоняет старые версии. Android downgrade поверх установленного приложения не обещается из-за ограничения `versionCode` в ОС.
- Authenticode и реальная проверка обновления/отката на устройствах остаются отдельными пунктами приёмки.

## 0.17.1 — 24 ноября 2026

[Скачать релиз](https://github.com/stevv1e/fugu-deck-app/releases/tag/v0.17.1)

- После успешного Windows pairing появляется необязательная кнопка **Создать Windows Hello**.
- Локальный passkey регистрируется через штатный Keycloak AIA `webauthn-register-passwordless` с PKCE.
- Телефонный passkey сохраняется, pairing по коду остаётся recovery; мобильный flow не изменён.

## Space 0.18.0 / Keyguard 0.13.0 — 24 ноября 2026

- Добавлен выделенный PDF/OCR worker в Малайзии: до 200 МБ и 400 страниц.
- Извлекаются текст с номерами страниц, таблицы и метаданные изображений; OCR — только для страниц без текстового слоя.
- `process_pdf` создаёт Markdown и JSON как вложения чата; задачи имеют прогресс и отмену.
- Keyguard получил потоковый `/media/pdf` с существующей авторизацией пространств и worker token.

## 0.17.0 — 24 ноября 2026

[Скачать релиз](https://github.com/stevv1e/fugu-deck-app/releases/tag/v0.17.0)

- База знаний показывает источник, ревизию, время проверки и состояние fresh/stale/unavailable.
- Ответы `memory_search` содержат доказательства и явное «не подтверждено» при недоступном источнике.
- Исправлены fresh-статус неизменного файла и сохранение ручной пометки «устарела».
- Подтверждено использование существующих FTS5/BM25, связей и SHA-256-сверки без добавления embeddings.

## 0.16.1 — 24 ноября 2026

[Скачать релиз](https://github.com/stevv1e/fugu-deck-app/releases/tag/v0.16.1)

- Добавлены фоновые обновления Android и Windows через подписанные Ed25519 update-манифесты.
- Перед установкой проверяются официальный Release URL, версия, размер и SHA-256 пакета.
- Windows получил прогресс загрузки, отложенный перезапуск и запуск только проверенного installer handle.
- Android получил прогресс, отмену и открытие системного установщика без скрытой установки.
- Windows build теперь получает версию и commit из общего `VERSION`/Git SHA.

## 0.15.1 — 24 ноября 2026

[Скачать релиз](https://github.com/stevv1e/fugu-deck-app/releases/tag/v0.15.1)

- На Windows добавлены нативный выбор нескольких файлов, drag-and-drop и чтение больших файлов частями.
- Добавлены прогресс, отмена и повтор загрузки с подтверждённого сервером offset; при отмене частичный файл удаляется.
- Открытие и сохранение вложений на Windows работают через нативные приложения и системный диалог.
- Добавлены server upload status/cancel endpoints и проверки Unicode-имён, изменения файла, границ чтения и прав доступа к выбранным handles.
- Публичный CI теперь проверяет backend, mobile, keyguard cross-tests, action vectors, lint, web export и Electron.

## 0.14.1 — 23 ноября 2026

[Скачать релиз](https://github.com/stevv1e/fugu-deck-app/releases/tag/v0.14.1)

- Увеличен предел аудио/видео до 2 ГБ на Android, Windows и сервере.
- Добавлен выделенный FFmpeg media worker: видео потоком проходит через keyguard, а на транскрибацию отправляются только аудиофрагменты OGG.
- Исправлена обработка актуального формата изображений Gemini Interactions API.
- Сохраняются Gemini `thought_signature` при вызовах инструментов, что устраняет ошибки HTTP 400 после tool call.
- Опубликованы APK, Windows EXE и SHA-256; обновлён лендинг.

## 0.14.0 — 21 ноября 2026

[Скачать релиз](https://github.com/stevv1e/fugu-deck-app/releases/tag/v0.14.0)

- Добавлен быстрый переключатель пространств внутри рабочей области Windows и Android.
- Для каждого пространства сохраняются последний чат, проект, Workspace и вкладка настроек.
- Восстановление маршрута ограничено проверенными внутренними адресами выбранного пространства.

## 0.13.0 — 21 ноября 2026

[Скачать релиз](https://github.com/stevv1e/fugu-deck-app/releases/tag/v0.13.0)

- Выбор сервера открывает список личных и общих пространств без немедленного запуска.
- Создание общего пространства доступно на экране выбора.
- Старые deep links и прямой запуск продолжают работать.

## 0.12.1 — 21 ноября 2026

[Скачать релиз](https://github.com/stevv1e/fugu-deck-app/releases/tag/v0.12.1)

- Исправлен повторный запуск пространства при пересоздании записи устройства.
- Запуск привязан к стабильному ID устройства; отложенный переход отменяется при уходе с экрана.

## 0.12.0 — 20 ноября 2026

[Скачать релиз](https://github.com/stevv1e/fugu-deck-app/releases/tag/v0.12.0)

- Добавлены отдельное главное меню и понятная навигация по рабочим разделам.
- Windows получил collapsible sidebar, центральную колонку чата и компактные полосы прокрутки.
- Android получил компактные вкладки без удаления существующих функций и кнопок.
- Добавлена документация интерфейса и реестр сохраняемых маршрутов.

## 0.11.0 — 20 ноября 2026

[Скачать релиз](https://github.com/stevv1e/fugu-deck-app/releases/tag/v0.11.0)

- Windows pairing по короткому коду с подтверждением на телефоне, без USB и Bluetooth.
- Добавлены подписанный `pair_approve`, OAuth PKCE/DPoP и отдельная активация устройства.
- Android и Windows используют общие пространства, чаты и модели.

## 0.10.0 — 20 ноября 2026

[Скачать релиз](https://github.com/stevv1e/fugu-deck-app/releases/tag/v0.10.0)

- Добавлены конструктор модулей, локальная отладка и атомарная GitHub-публикация.
- Официальный каталог подписывается Ed25519; пользовательские источники не получают доверие официальной подписи.
- Добавлены журнал безопасности, экспорт/импорт и ручная E2EE-синхронизация модулей.
- Добавлены загрузка в Drive, создание папок, отчёты по транскриптам и генерация изображений.
- Улучшено восстановление длинных ответов транскрибации Gemini.

## 0.8.2 — 19 ноября 2026

[Скачать релиз](https://github.com/stevv1e/fugu-deck-app/releases/tag/v0.8.2)

- Подключение Google Drive через разрешение аккаунта и OAuth authorization code + PKCE.

## 0.8.0 — 19 ноября 2026

[Скачать релиз](https://github.com/stevv1e/fugu-deck-app/releases/tag/v0.8.0)

- Добавлены Media Core, фоновая транскрибация аудио/видео и импорт файлов Google Drive.

## 0.7.x — 18–19 ноября 2026

- Добавлена поддержка ключей Kimi Code.
- Улучшены мобильная навигация и настройки подтверждений агента.
- Добавлены подключение Windows к кластеру, cluster links и сброс локальных устройств.
- Исправлены авторизация и передача URL в Electron.

Полный список версий и установщиков: [GitHub Releases](https://github.com/stevv1e/fugu-deck-app/releases).
