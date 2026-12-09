# Acceptance matrix Fugu Deck

Снимок: 09.12.2026, приложение и Space **0.25.6**, SQLite schema **v35**, Keyguard **0.17.2**, Control Plane **0.16.0**, Space Operator **0.14.0**; Windows Release использует явный unsigned-режим без Authenticode. Реальные сценарии 0.25.6 на ПК и телефоне владельца ещё не выполнены.

Матрица не заменяет тесты и не выдаёт их за проверку на устройстве. `PASS` означает, что указанный уровень проверки действительно выполнен; `PENDING` — сценарий ещё нужно выполнить на опубликованных APK/EXE. Пароли, токены, device IDs, invite/pairing secrets и содержимое чатов в результаты не вносятся.

## 1. Автоматические и production-проверки

| Область | Проверено | Результат |
| --- | --- | --- |
| Terminal и Client 1.0 preview 0.25.6 | Backend **173 passed**, mobile **92 passed / 5 skipped**, Windows **29 passed**, Go race/vet, TypeScript, lint и web export. Проверены manual/agent origin, невозможность подмены origin моделью, optional `manualSignature`, owner-only unsigned SSH, persistent cwd, OpenSSH PATH и неизменённые terminal jobs без перерисовки. [Validate](https://github.com/stevv1e/fugu-deck-app/actions/runs/48336523975), [Windows main](https://github.com/stevv1e/fugu-deck-app/actions/runs/48336523897), [Android main](https://github.com/stevv1e/fugu-deck-app/actions/runs/48336524060), [Space](https://github.com/stevv1e/fugu-deck-app/actions/runs/48336524404), [Windows Release](https://github.com/stevv1e/fugu-deck-app/actions/runs/48339664272), [Android Release](https://github.com/stevv1e/fugu-deck-app/actions/runs/48339664200) success | PASS автоматически; реальные ConPTY/OpenSSH/SSH и UI на устройствах PENDING |
| Release и production 0.25.6 | [Release v0.25.6](https://github.com/stevv1e/fugu-deck-app/releases/tag/v0.25.6): APK 54353139 bytes, SHA-256 `edf92110…90501`, EXE 88362920 bytes, SHA-256 `344d03a6…7419d3`; скачанные assets, `SHA256SUMS.txt` и Ed25519 update manifests проверены. Space digest `sha256:ef995541…975`, SSH Gateway digest `sha256:dfc037d7…529552b`, cosign PASS. GitOps `75254e3` Synced/Healthy, Space health 200, лендинг/changelog HTTP 200 | PASS release/rollout; установка и сценарии на устройствах PENDING |
| Client 1.0 opt-in preview, подготовка до 0.25.6 | Backend 170 passed / 1 skipped: universal creation/migration v35, dynamic policy, запрет неактивированных инструментов, durable restore и двухшаговый agent loop; mobile 96 tests / 0 failed / 5 skipped; Windows 23 passed; typecheck, lint, web export; UX inventory 27 areas / 33 route patterns / 10 screens | PASS исторического pre-release снимка; актуальные release/device результаты — строки выше |
| Chat scroll/history 0.25.5 | Backend 163 passed / 1 skipped, mobile 92 tests / 0 failed / 5 skipped, Windows 23 passed, typecheck/lint/web export. Настоящий Chat в headless Electron: 320 сообщений, две страницы, 2001 события, 3 прогона; открытие и финал на offset `0`, один API-запрос на жест, Δoffset=ΔscrollHeight при второй странице. [Validate](https://github.com/stevv1e/fugu-deck-app/actions/runs/46702142405), [Android Release](https://github.com/stevv1e/fugu-deck-app/actions/runs/46703367973), [Windows Release](https://github.com/stevv1e/fugu-deck-app/actions/runs/46703367363), [Space 0.25.5](https://github.com/stevv1e/fugu-deck-app/actions/runs/46703366469) success. APK 54295795 bytes, SHA-256 `05ae6bae…4bd0`, разрешённый cert `395817b0…c0ba`; EXE 88278962 bytes, SHA-256 `c25bca12…8729`; Ed25519 manifests и SHA256SUMS проверены. Space digest `sha256:17ac8fd4…2ccc`, cosign PASS; GitOps `eb92844` Synced/Healthy, лендинг/changelog HTTP 200 | PASS release/rollout; реальная прокрутка на APK/EXE PENDING |
| Webhook agent visibility main-cc445c997748 | Backend 163 passed: оба режима, запрет без доступа/подключения и миграция v34 без перезаписи явного отзыва; [validate](https://github.com/stevv1e/fugu-deck-app/actions/runs/46484341798) и [Space image](https://github.com/stevv1e/fugu-deck-app/actions/runs/46484341846) success, cosign проверен. В production: schema v34, сохранённый Fugu имеет `webhook`, `webhook_send=True` в general/talk; GitOps Synced/Healthy | PASS rollout; POST из чата PENDING |
| JSON string webhook 0.25.4 | JSON string без объекта, корректное экранирование; targeted backend/Go и 23 Windows tests. С хоста raw text/plain получил 415, JSON string application/json — 200; [validate](https://github.com/stevv1e/fugu-deck-app/actions/runs/46297998443), [Windows](https://github.com/stevv1e/fugu-deck-app/actions/runs/46298062734), [Android](https://github.com/stevv1e/fugu-deck-app/actions/runs/46298062599), Space/Keyguard cosign, manifests, SHA256SUMS и GitOps проверены | PASS |
| Raw webhook 0.25.3 | Backend 161 passed, mobile 86 passed / 2 skipped, Windows 23, Go vet/race, lint/typecheck/web export; JSON и raw UTF-8 с application/json, подпись body_format и совместимость старых подключений; [validate](https://github.com/stevv1e/fugu-deck-app/actions/runs/46295545902), [Windows](https://github.com/stevv1e/fugu-deck-app/actions/runs/46295583095), [Android](https://github.com/stevv1e/fugu-deck-app/actions/runs/46295582958), [Space](https://github.com/stevv1e/fugu-deck-app/actions/runs/46295547419), Keyguard 0.17.1 cosign и GitOps проверены; SHA256SUMS опубликован | PASS release/rollout; live PENDING |
| Windows unsigned 0.25.2 | 23 Electron tests: явный allow-флаг, Ed25519/SHA-256, отказ unsigned без политики, строгий signed-режим и чужой publisher; [validate](https://github.com/stevv1e/fugu-deck-app/actions/runs/46292604379), [Windows Release](https://github.com/stevv1e/fugu-deck-app/actions/runs/46292647146) и [Android Release](https://github.com/stevv1e/fugu-deck-app/actions/runs/46292647111) успешны; EXE size 88278128, SHA-256 `d17af3d9…fa78`, APK size 54287603, SHA-256 `2f869c23…f8d1`; manifests/checksums проверены, Windows latest обновлён | PASS release; реальная установка PENDING |
| Webhook core 0.25.0 | Backend 160 passed, включая direct/keyguard client, строгие лимиты, ручной API и audit; mobile 86 passed / 2 skipped с настоящим `kgcheck`, TypeScript/lint/web export; keyguard Go vet/race и HTTPS mock с фиксированным endpoint/Bearer | PASS локально |
| Public validation 0.25.0 | [Validate](https://github.com/stevv1e/fugu-deck-app/actions/runs/46289820975), [Windows main](https://github.com/stevv1e/fugu-deck-app/actions/runs/46289820847), [Platform validate/secret-scan/release](https://github.com/stevv1e/fugu-deck-platform/actions/runs/46289849824) | PASS |
| Webhook release/rollout | [Android Release](https://github.com/stevv1e/fugu-deck-app/actions/runs/46289912200), [Space image](https://github.com/stevv1e/fugu-deck-app/actions/runs/46289846278); APK size 54287603, SHA-256 `18039350…4b92`, cert и Ed25519 manifest проверены, SHA256SUMS опубликован; Space digest `sha256:377a18d7…4dad` и Keyguard `sha256:26339cd0…fa60` прошли cosign, schema v33/tool проверены; GitOps Synced/Healthy, лендинг обновлён | PASS |
| Windows Release 0.25.0 | Нативная main-сборка успешна; Release остановлен обязательным Authenticode до PFX, неподписанный EXE не публикуется | [BLOCKED — PFX](https://github.com/stevv1e/fugu-deck-app/actions/runs/46289912239) |
| Backend | 160 passed в main 0.25.0 со schema v33, webhook, durable runs/media, KB, PDF/OCR, atomic sync и device terminal; `cd backend && python -m pytest -q` | PASS |
| Local terminal core | 13 backend tests: настоящая DPoP-регистрация и подпись write в режиме `none`, long poll, чужое устройство, отмена, restart/no-replay; 5 cross-client proof/risk tests; 21 Electron test, включая ConPTY args, no-profile/no-AutoRun, env, cwd, output/stop | PASS |
| Control Plane device binding | Go 1.26 tests: Space token содержит подписанный `did` активного устройства и сохраняет прежние claims | PASS |
| Public validation 0.24.0 | Backend 155, mobile lint/typecheck/tests, action vectors, настоящий keyguard `kgcheck`, web export, Electron 21 и нативная Windows main | [PASS](https://github.com/stevv1e/fugu-deck-app/actions/runs/46188565048) · [Windows](https://github.com/stevv1e/fugu-deck-app/actions/runs/46188565060) |
| Terminal release/rollout 0.24.0 | [Android Release](https://github.com/stevv1e/fugu-deck-app/actions/runs/46189439687) и [Space image](https://github.com/stevv1e/fugu-deck-app/actions/runs/46188944830); APK size 54283507, SHA-256 `5e90d5d2…d1ea2`, cert и Ed25519 manifest проверены; Space digest `sha256:c1e148a6…c56c7`, cosign/schema v32/tools проверены; Control Plane digest `sha256:cab364e1…c9` развёрнут до Space; лендинг отдаёт APK и SHA256SUMS | PASS |
| Windows Release 0.24.0 | Нативная main-сборка успешна; Release остановлен обязательным `WIN_CSC_LINK` до PFX, неподписанный EXE не публикуется | [BLOCKED — PFX](https://github.com/stevv1e/fugu-deck-app/actions/runs/46189439710) |
| E2EE automatic core | Offline merge независимых модулей, tombstones, явный concurrent conflict и доминирование resolution, passphrase rewrap, ciphertext authentication, атомарная гонка двух PUT и migration v30→v31; отдельный реальный HTTP-прогон двух клиентов до revision 5 подтвердил merge/conflict и отсутствие module ID/Git URL на сервере | PASS |
| E2EE release/rollout 0.23.0 | [Android Release](https://github.com/stevv1e/fugu-deck-app/actions/runs/46175630012) и [Space image](https://github.com/stevv1e/fugu-deck-app/actions/runs/46175610586); APK size 54246643, SHA-256 `76364b72…f452`, разрешённый cert и signed manifest проверены; Space digest `sha256:708bd57b…b3`, cosign/schema v31 проверены; оба sleeping Space обновлены, лендинг отдаёт APK 0.23.0 | PASS |
| Harness offline | Router 4/4; synthetic 20 files: map reduction 76,45%, одна функция 83 символа против 113580 исходных; live модели не запускались | PASS только offline |
| Harness image/migration | Опубликованный Space 0.20.0: свежая БД получила schema v29 и durable tables, deterministic router выбрал code-модель; router также проверен в sleeping Space specs | PASS |
| Harness production chat | Реальный auto chat и resume после перезапуска; существующие Space спят и не пробуждались для проверки | PENDING |
| Mobile core | 77 passed, 5 skipped без локального `kgcheck`; typecheck и lint; PDF progress/cancel и E2EE v2/vector clocks покрыты тестами | PASS |
| KB evidence/on-demand | 15 targeted backend tests: компактный поиск, memory_read, fresh/stale/unavailable, current revision, REST verify и source evidence; 5 KB mobile tests | PASS |
| KB image/rollout | Space 0.21.0: signed image, schema v29, memory tools smoke; `deck-services` Synced/Healthy, оба sleeping Space spec обновлены | PASS |
| KB Android release | APK 0.21.0 скачан; Ed25519 manifest, размер, SHA-256 и разрешённый сертификат APK проверены | [PASS](https://github.com/stevv1e/fugu-deck-app/actions/runs/46026330082) |
| KB Windows release | Main validation и 10 Electron tests зелёные; Release остановлен отсутствием `WIN_CSC_LINK`/PFX | [BLOCKED — PFX](https://github.com/stevv1e/fugu-deck-app/actions/runs/46026330042) |
| KB device/live | Кнопка на Android/Windows и live-агент с изменившимся источником | PENDING |
| Public validation 0.23.0 | Backend 142, mobile lint/typecheck/tests, action vectors, настоящий keyguard `kgcheck`, web export и Electron 12 | [PASS](https://github.com/stevv1e/fugu-deck-app/actions/runs/46175146753) |
| Electron files/transport/updates/secrets | 7 passed в опубликованном 0.18.1; 12 passed в main 0.23.0, включая Authenticode configuration, NotSigned, чужого издателя, safeStorage/DPAPI и чужое окно | [PASS](https://github.com/stevv1e/fugu-deck-app/actions/runs/46175146728) |
| Authenticode release | Реальные `Get-AuthenticodeSignature = Valid`, совпадение subject и установка подписанного EXE; нужен сертификат издателя | PENDING |
| Android release 0.21.0 | GitHub Actions `apk`, release event; APK скачан, подпись manifest и SHA-256 проверены | [PASS](https://github.com/stevv1e/fugu-deck-app/actions/runs/46026330082) |
| Windows stable 0.18.1 | GitHub Actions `exe`, release event; EXE скачан, подпись manifest и SHA-256 проверены | [PASS](https://github.com/stevv1e/fugu-deck-app/actions/runs/45681554880) |
| Space image 0.21.0 | GHCR build, push, cosign sign/verify; schema v29 и KB tools smoke в опубликованном образе | [PASS](https://github.com/stevv1e/fugu-deck-app/actions/runs/46026296725) |
| Platform images 0.14.0 | keyguard, control-plane, space-operator и ssh-gateway собраны и подписаны | [PASS](https://github.com/stevv1e/fugu-deck-platform/actions/runs/46017508693) |
| Platform validation | Go race tests для четырёх компонентов и disposable Keycloak | [PASS](https://github.com/stevv1e/fugu-deck-platform/actions/runs/46017488005) |
| Production rollout | Keyguard 0.15.0 и Malaysia worker 0.22.0 выкатаны первыми; затем Space specs 0.22.0 и Android 0.22.0 на лендинге; Windows latest/stable 0.18.1, previous 0.17.1 | PASS |
| Production chat mode | Личные Space спят; сквозной запуск и переключение на production ещё не выполнены | PENDING |
| Большое видео | Production-видео 582 МБ → keyguard → FFmpeg worker → корректные OGG-фрагменты | PASS |
| Space → worker | Реальный вызов через keyguard, получен корректный OGG | PASS |
| PDF/OCR 0.22.0 | 19 media tests: диапазон, активный PDF, namespace, удалённая отмена, восстановление PDF/audio и миграция v29→v30 | PASS |
| Keyguard 0.15.0 | Go 1.26 `go test ./...`: фиксированные status/result/cancel routes, range/job validation и namespace | PASS |
| Media release/rollout | [Android 0.22.0](https://github.com/stevv1e/fugu-deck-app/actions/runs/46068049339), [Space image](https://github.com/stevv1e/fugu-deck-app/actions/runs/46067702341), [Keyguard 0.15.0](https://github.com/stevv1e/fugu-deck-platform/actions/runs/46068047292); APK/manifest/SHA-256 и опубликованный image schema v30 проверены | PASS |
| Media device/live | Большой PDF из Drive, выбор диапазона, кнопка отмены и реальные перезапуски Space/worker | PENDING |

## 2. Реальные Android и Windows

Проверять нужно опубликованный релиз, а не development build. Для каждой строки фиксируются версия, ОС устройства, фактический результат и ссылка на issue при ошибке.

| Сценарий | Автоматическая основа | Android | Windows |
| --- | --- | --- | --- |
| Client 1.0: включение preview, universal chat, dynamic Git/Drive/terminal, legacy compatibility, результаты, панели и Back | Опубликованный 0.25.6: backend 173, mobile 92 / 5 skipped, Windows 29, typecheck/lint/web export | PENDING на 0.25.6 | PENDING на 0.25.6 |
| Pairing: положительный путь и обязательный `device_approve` | mobile/platform tests | Подтверждён ранее; повторить на 0.25.6 | Подтверждён ранее; повторить на 0.25.6 |
| Pairing: неверный и истёкший код, повтор и отмена | mobile/control-plane negative tests | PENDING на 0.25.6 | PENDING на 0.25.6 |
| Windows Hello после pairing, повторный PIN/биометрический вход и recovery | PKCE/AIA unit tests; нужен реальный ПК | Не применимо | PENDING на 0.25.6 |
| Повторный запуск и DPoP refresh без браузера | session/core tests | PENDING на 0.25.6 | PENDING на 0.25.6 |
| Revoke устройства и восстановление новым pairing | integration tests отзыва и повторной регистрации | PENDING на 0.25.6 | PENDING на 0.25.6 |
| Личные и общие пространства, проекты и участники | navigation/team tests | Общие данные подтверждены ранее; повторить на 0.25.6 | Общие данные подтверждены ранее; повторить на 0.25.6 |
| Чат, streaming, остановка ответа и multi-model | backend/mobile tests | Модели подтверждены ранее; полный сценарий PENDING на 0.25.6 | Модели подтверждены ранее; полный сценарий PENDING на 0.25.6 |
| Переключатель Инжиниринг/Общение с историей и возвратом исходного проекта | backend migration/move test и typecheck | PENDING на 0.25.6 | PENDING на 0.25.6 |
| Webhook: сохранение с подписью endpoint, ручная отправка, агент и смена/удаление подключения | backend/mobile/keyguard tests; ручной JSON string ранее получил HTTP 200 | PENDING на 0.25.6 | PENDING на 0.25.6 |
| Drive: read, write и create folder | backend tests с моками API | Create folder подтверждён ранее; read/write PENDING на 0.25.6 | PENDING на 0.25.6 |
| Media больше 250 МБ: загрузка, отмена и восстановление частей | chunk upload tests и production worker 582 МБ | PENDING на 0.25.6 | PENDING на 0.25.6 |
| PDF/OCR: диапазон, прогресс по страницам, удалённая отмена и восстановление | backend/worker/keyguard tests и mobile timeline test | PENDING на 0.25.6 | PENDING на 0.25.6 |
| Windows file picker, drag-and-drop, несколько файлов, Unicode, открытие и сохранение | Electron file bridge tests и chunked upload tests | Не применимо | PENDING на 0.25.6 |
| Обновление с сохранением состояния, неверная подпись/hash и отмена | update manifest tests и Windows update bridge tests | PENDING на 0.25.6 | PENDING на 0.25.6 |
| Beta channel и явный rollback на предыдущий stable | отдельные signed-manifest и Windows IPC tests | Beta update PENDING; downgrade поверх не поддерживается ОС | PENDING на 0.25.6 |
| Authenticode: доверенный publisher, NotSigned/чужой publisher, rollback на подписанный stable | Electron tests и CI-политика; текущий 0.25.6 намеренно unsigned | Не применимо | PENDING на будущем подписанном EXE |
| Официальный и custom Git module, сетевые блокировки и журнал | module sandbox/signature/journal tests | PENDING на 0.25.6 | PENDING на 0.25.6 |
| E2EE в обе стороны, offline merge, удаление, неверная/сменённая фраза, потеря конверта и конфликт версий | E2EE v2 round-trip, vector clocks, tombstones, resolution, atomic revision и DPAPI tests | PENDING на 0.25.6 | PENDING на 0.25.6 |
| Локальный терминал: ручной read/write без approval, optional manual signature, подпись write/danger модели, cwd, вывод, stop/timeout, offline и revoke | Backend/mobile/Windows tests 0.25.6: origin, owner-only, риски и политика устройства | PENDING на 0.25.6 | PENDING на 0.25.6 |
| Windows ConPTY/OpenSSH: ввод, `Get-Command ssh`, `ssh -V`, `cd`/`pwd`, сохранение cwd и scrollback | 29 Windows tests, ConPTY spawn args и минимальный PATH; реальный ПК обязателен | Не применимо | PENDING на 0.25.6 |
| Persistent SSH: подключение, ручная команда без JWS, подпись модели, `cd`/`pwd`, idle/stop/revoke | Backend origin tests, Go race/vet и owner-only gateway checks; нужен реальный SSH-сервер | PENDING на 0.25.6 | PENDING на 0.25.6 |
| База знаний: источник, ревизия, fresh/stale/unavailable и ручная пометка | FTS5/BM25 и source-check tests | PENDING на 0.25.6 | PENDING на 0.25.6 |

## 3. Порядок ручного прогона

1. Установить APK и EXE из одного GitHub Release и сверить SHA-256.
2. Проверить pairing, повторный запуск и revoke до остальных сценариев.
3. На одном и том же пространстве проверить чат, модели, Drive и вложения на обоих устройствах.
4. Для media использовать файл больше 250 МБ; отдельно проверить отмену, обрыв и возобновление.
5. Проверить модули и E2EE, включая неверную фразу и одновременные offline-изменения.
6. В терминале проверить ручной read/write без approval, включение «Подпись ручных команд», обязательную подпись write/danger модели и невозможность подмены `origin`; отдельно проверить запрет write в режиме `read`.
7. На Windows выполнить `Get-Command ssh`, `ssh -V`, `cd $env:TEMP`, `pwd`, проверить повторный ввод/Ctrl+C/scrollback; на реальном SSH-сервере проверить persistent `cd`/`pwd`, ручной journal `manual=true`, подпись модели, stop/idle.
8. Проверить offline/revoke и отсутствие новых задач, затем Client 1.0 preview и совместимость legacy.
9. Заменить `PENDING` фактическим результатом; при ошибке завести issue и не помечать сценарий успешным.

P0 считается завершённым только после заполнения этой таблицы фактическими результатами и успешного повторного CI без ручных обходов.
