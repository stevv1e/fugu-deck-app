# Документация Fugu Deck

Актуально для **0.27.1**: Android/Windows с оптимизированной прокруткой, opt-in Client 1.0 preview, постоянными Windows ConPTY и SSH PTY, работающим вводом и `ProgramData` для Microsoft OpenSSH, агентскими командами внутри ручной Linux SSH-сессии через `attach_job_id`, **полным доступом локального терминала без approval/read-only/allowlist/cwd-ограничений**, composer, разблокирующимся сразу по финальному run event, HTTPS webhook с JSON object/string. Space **0.26.0** использует SQLite schema **v37**, Control Plane — **0.16.0**, Keyguard — **0.17.2**, Space Operator — **0.14.0**. Windows Release использует явный unsigned-режим без Authenticode, с Ed25519/SHA-256-проверкой обновлений и предупреждением SmartScreen. Реальная device-приёмка 0.27.1 ещё не завершена.

## Документы

- [Руководство пользователя](USER_GUIDE.md) — установка Android/Windows, вход по коду, модели, чаты, Drive, webhook, media и модули.
- [Интерфейс и маршрутизация](INTERFACE.md) — главное меню, разделы, Android/Windows навигация, запуск пространства и совместимость маршрутов.
- [Client 1.0 — UX и opt-in preview](CLIENT_1_0_UX.md) — утверждённый интерфейс, универсальный чат, dynamic capabilities, инвентарь функций и макеты Windows/Android; реализация доступна за feature flag, но не является выпущенным поведением по умолчанию.
- [Техническая архитектура](TECHNICAL_ARCHITECTURE.md) — компоненты, хранение данных, OAuth/DPoP/mTLS, Windows pairing, sandbox модулей и границы безопасности.
- [Эксплуатация и сборки](OPERATIONS.md) — локальный запуск, тесты, GitHub Actions, образы GHCR, релизы и диагностика.
- [Acceptance matrix](ACCEPTANCE.md) — автоматические проверки и фактические результаты на Android/Windows.
- [Руководство для ИИ-разработчиков](AI_DEVELOPMENT_GUIDE.md) — карта кода, инварианты, порядок изменений и обязательные проверки.
- [План развития](ROADMAP.md) — завершённые этапы, приоритеты и измеримые критерии следующих релизов.
- [История изменений](CHANGELOG.md) — пользовательские и технические изменения по опубликованным версиям.

## Коротко о проекте

Fugu Deck — клиент AI-агентов для Android и Windows с общим серверным пространством. Пользователь работает с чатами, проектами, репозиториями, медиа, Google Drive, внешними webhook и Git-модулями, а чувствительные действия подтверждает ключом своего устройства.

Основные свойства:

- одинаковые пространства, чаты и настройки моделей на подключённых устройствах;
- 50 облачных моделей от 12 провайдеров, роли моделей и fallback;
- Android и Windows на общем React Native/Expo интерфейсе, Windows дополнительно использует Electron;
- вход Windows по короткому коду с подписанным подтверждением на телефоне, без Bluetooth и USB;
- DPoP, mTLS, PKCE и компактные JWS-подписи действий;
- изолированные Git-модули с pinned commit, SHA-256 и подписанным официальным каталогом;
- транскрибация аудио/видео, отчёты, генерация изображений и Google Drive;
- POST сообщений на заранее подключённый HTTPS webhook без раскрытия адреса и токена модели;
- постоянные Windows ConPTY и SSH PTY, Android `sh` и общий журнал; локальный терминал 0.27.0 выполняет ручные и агентские команды без approval и прежних cwd/allowlist-ограничений;
- экспорт модулей и автоматическая E2EE-синхронизация без экспорта API-ключей.

## Исходный код и установка

- Репозиторий приложения: https://github.com/stevv1e/fugu-deck-app
- Официальные модули: https://github.com/stevv1e/fugu-modules
- Релизы Android/Windows: https://github.com/stevv1e/fugu-deck-app/releases
- Пользовательский сайт: https://fugu.ghostixel.io

Перед изменением кода ИИ-агент должен сначала прочитать [AI_DEVELOPMENT_GUIDE.md](AI_DEVELOPMENT_GUIDE.md), ближайший `AGENTS.md` и документы затрагиваемого компонента.
