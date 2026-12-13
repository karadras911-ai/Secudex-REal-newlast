# 00_README_NAVIGATION.md — Главная карта проекта SECUDEX (для всех ИИ-моделей)

> **ОБЯЗАТЕЛЬНАЯ ДИРЕКТИВА:** ПЕРЕД ТЕМ КАК НАЧИНАТЬ ВЫПОЛНЕНИЕ ЛЮБОЙ ЗАДАЧИ, ПЕРЕД СЛЕПЫМ ЧТЕНИЕМ ВСЕХ ФАЙЛОВ В ПОИСКАХ НУЖНОГО — ПОСМОТРИ ЭТОТ ФАЙЛ (`00_README_NAVIGATION.md`), найди нужную подсистему в таблице маршрутизации ниже и открывай сразу целевые файлы. ПОСЛЕ ВЫПОЛНЕНИЯ ЗАДАЧИ ВНЕСИ СВОЮ ДИРЕКТИВУ / ИЗМЕНЕНИЯ В ЕГО СТРУКТУРУ, ЕСЛИ ТВОИ ДЕЙСТВИЯ ЕЁ ПОМЕНЯЛИ ДЛЯ ДРУГИХ МОДЕЛЕЙ, КОТОРЫЕ БУДУТ ЕЁ ИСПОЛЬЗОВАТЬ.
>
> **Корень исходного кода приложения:** корень репозитория `./` (ранее использовалась вложенная папка `Secedex-openkey--.../`; префикс `<APP>/` в таблице ниже эквивалентен `./`).
> **Стек:** Three.js `0.160.0` (ES-модули без сборщика через `importmap` в `index.html`), GSAP `3.12.5`, `postprocessing`, `simplex-noise`, Express (`server.js`), Node ESM, встроенный раннер тестов `node --test`.

---

## 1. Быстрая маршрутизация: «Задача → какие файлы читать первыми»

| Что нужно изменить / починить | Читать в первую очередь (в порядке важности) | Ключевые символы / подсказки |
|---|---|---|
| **Передняя кнопка «ПРОЕКЦИЯ» на платформе** (форма, наклон, цвет, клик) | `<APP>/src/scene/projectionSourceButton.js`, `<APP>/src/scene/roboMenuRig.js` | `createProjectionSourceButton`, `sourceBtn`, `toggle-deploy` |
| **3D голо-панель управления на выносном пирсе** (кнопки, перетаскивание, растворение песком, боковая кнопка микрофона) | `<APP>/src/scene/roboMenuRig.js`, `<APP>/src/scene/panelDissolve.js`, `<APP>/src/stages/timelineMath.js` | `createRoboMenuRig`, `createPanelDissolve`, `clampPanelOffset`, `stepDissolveProgress` |
| **3D ИИ-помощник** (кибертронский корпус, OLED-визор, глаза, микшер, полёт вокруг сцены, голос) | `<APP>/src/scene/assistantRig.js` (~3920 строк — искать по `grep`), `<APP>/src/config/assistantPreset.js`, `<APP>/src/stages/timelineMath.js` | `createAssistantRig`, `computeAssistantStageBehavior`, `computeAssistantFlightPose`, `computeAssistantEyeGaze` |
| **Голосовой ИИ / Google AI Studio Live API / База знаний, реакции путеводителя, пересоздание сессии и мини-пластина вызова** | `<APP>/src/config/assistantPreset.js`, `<APP>/src/audio/geminiLiveClient.js`, `<APP>/src/ui/assistantMiniPlateController.js`, `<APP>/src/ui/apiKeyController.js` | `createGeminiLiveClient`, `ASSISTANT_SYSTEM_INSTRUCTION_PRESET`, `ASSISTANT_GUIDE_SECTIONS`, `buildGuideButtonReactionPrompt`, `compressConversationHistory`, `shouldRolloverLiveContext`, `isAssistantDismissVoiceCommand`, `createAssistantMiniPlateController` |
| **3D Доска-путеводитель на несущей балке и столб возврата справа** | `<APP>/src/scene/guideBoardRig.js`, `<APP>/src/scene/guideReturnPillarRig.js`, `<APP>/src/stages/stageRunner.js`, `<APP>/src/stages/timelineMath.js` | `createGuideBoardRig`, `gantryGroup`, `DEFAULT_GUIDE_HOTSPOTS`, `createGuideReturnPillarRig`, `setPlacement`, `GUIDE_BOARD_PHASES` |
| **Боковые сцены «Финансовая гарантия» (-90° налево, 1-й этаж Сценарий 1 + 2-й этаж Сценарий 2 Зал суда) и «Участие юриста» (+90° направо)** | `<APP>/src/scene/financialSeedRig.js`, `<APP>/src/scene/financialRoomRig.js`, `<APP>/src/scene/financialCourtroomRig.js`, `<APP>/src/stages/stageRunner.js`, `<APP>/src/stages/timelineMath.js` | `createFinancialSeedRig`, `createFinancialRoomRig`, `createFinancialCourtroomRig`, `computeFinancialScenario1State`, `computeFinancialScenario2State`, `triggerFinancialScenario1`, `triggerFinancialScenario2`, `setFinancialFloor` |
| **Ретро-таймер 7-сегментный** (слева от платформы) | `<APP>/src/scene/retroTimerRig.js`, `<APP>/src/stages/timelineMath.js` | `createRetroTimerRig`, `computeRetroTimerState`, `formatRetroTimerClock` |
| **Космос, звёзды, галактики, координатная сетка, 3D-логотип SECUDEX, Кибер-весы и полоса баланса договора, задний тоннель** | `<APP>/src/scene/environment.js` (~1920 строк), `<APP>/src/stages/timelineMath.js`, `<APP>/src/core/shaders.js` | `createBalancedSpace`, `createLogoAndBalanceRig`, `createRearTunnel`, `getContractBalanceState` |
| **Куб-реактор, постамент, левая башня-накопитель, правая проекционная башня** | `<APP>/src/scene/cubeRig.js` (~1730 строк), `<APP>/src/core/textures.js`, `<APP>/src/core/shaders.js` | `createCubeRig`, `createCubeReactorMaps`, `CUBE_SIZE`, `CUBE_HALF` |
| **3 сферы ИИ-гарантов и сфера ИИ-Флагмана** | `<APP>/src/scene/aiSpheres.js` (~1310 строк), `<APP>/src/config/constants.js` | `createAiSphereRig`, `updateTechnosphereAnimation`, `AGENT_SPECS`, `FLAGSHIP_POS` |
| **3D-договор (5 листов, выезд из тоннеля, оцифровка, распад на облако)** | `<APP>/src/scene/contractRig.js`, `<APP>/src/config/contractData.js`, `<APP>/src/stages/timelineMath.js` | `createContractRig`, `CONTRACT_META`, `CONTRACT_PAGES`, `getContractDropState` |
| **Лазер сканирования, карточки рисков, поглощение угроз сферами, передача Флагману** | `<APP>/src/scene/riskAbsorption.js`, `<APP>/src/stages/timelineMath.js` | `createRiskAbsorptionRig`, `getTransferRiskCardState`, `getRiskProjectionCameraState`, `getAtlasBandOffsetV` |
| **Полярный плазменный импульс вверх и окно терминала юриста (финал)** | `<APP>/src/scene/polarRelay.js`, `<APP>/src/stages/timelineMath.js`, `<APP>/src/stages/stageRunner.js` | `createPolarRelayRig`, `getContinuousPolarRelayState`, `getPolarAscentCameraState` |
| **Стартовая заставка-портал (`LOGO_PRELUDE`, 5.4 с)** | `<APP>/src/scene/logoPreludeRig.js`, `<APP>/src/stages/timelineMath.js`, `<APP>/src/config/stages.js` | `createLogoPreludeRig`, `getLogoPreludeState`, `getLogoPreludeLayout` |
| **Спиральный облёт платформы (`INTRO`) и поведение камеры по стадиям** | `<APP>/src/stages/introDirector.js`, `<APP>/src/stages/stageRunner.js`, `<APP>/src/core/cameraMotion.js` | `updateIntroDirector`, `createStageRunner`, `getStageDefaultPose`, `attachSmoothWheelZoom` |
| **2D HUD** (верхняя линейка 6 этапов, телеметрия, нижняя 2D-панель, ирис-затемнение, финальный экран, кнопка API-ключа) | `<APP>/index.html`, `<APP>/src/ui/hudController.js`, `<APP>/src/ui/hud.css`, `<APP>/src/ui/apiKeyController.js` | `createHudController`, `createApiKeyController` |
| **Звуки (WebAudio SFX) и озвучка (`audio.mp3`, слоты MP3, TTS)** | `<APP>/src/audio/sfxSynth.js`, `<APP>/src/audio/voicePlayer.js`, `<APP>/src/config/stages.js` | `createSfxSynth`, `createVoicePlayer`, `AUDIO_TRACKS` |
| **Производительность, FPS, профили GPU/устройств, пресеты качества, гистерезис, HDRI, рендерер, свет, bloom, прогрев шейдеров** | `<APP>/src/config/deviceProfile.js`, `<APP>/src/core/renderer.js`, `<APP>/src/core/warmup.js`, `<APP>/src/main.js` | `getDeviceProfile`, `selectInitialQualityPreset`, `createQualityHysteresisRegulator`, `shouldThrottleIdleFrame`, `detectGpuInfo`, `initSceneRenderer`, `applyQualityPreset`, `createSceneWarmup` |
| **Отладка `?debug=perf`, сервер и `debug.log`** | `<APP>/server.js`, `<APP>/src/core/debugReporter.js`, `<APP>/src/core/debugChangeContext.js`, `<APP>/src/core/perfProbe.js` | `createDebugReporter`, `buildChangeContextEntry`, `createPerfProbe`, `window.__SECUDEX_PERF__` |
| **Общие хелперы геометрии, PBR-текстур, шейдеров** | `<APP>/src/core/geometryMerge.js`, `<APP>/src/core/textures.js`, `<APP>/src/core/shaders.js` | `createChamferedBoxGeometry`, `applyWorldTriplanarUv`, `mergePreparedGeometries`, `loadPbrTextureSet`, `configureDynamicTexture`, `configureCrispTexture` |
| **Автотесты (Node unit-тесты)** | `<APP>/timeline.test.mjs`, `<APP>/timeline.js` | `npm test` (`60` тестов) |

---

## 2. Полная структура всех файлов проекта

### Корневой уровень репозитория (`./` = `<APP>/`)
| Файл / Папка | Строк | Назначение |
|---|---:|---|
| `00_README_NAVIGATION.md` | ~190 | **Этот файл** — главная универсальная карта навигации для всех ИИ-моделей. |
| `01_PLAN_FINANCIAL_GUARANTEE_V2.md` | ~315 | **План и итоговый отчёт V2 (Этапы 1 и 2 выполнены):** переработка «Финансовой гарантии» + PBR Poly Haven + 1K HDRI + пресеты качества + замеры «ДО/ПОСЛЕ». |
| `README.md` | ~320 | Подробная техническая документация, быстрый старт, правила `debug.log`, roadmap и журнал изменений. |
| `ASSETS.md` | ~34 | Реестр и атрибуция (CC0) скачанных с Poly Haven PBR-карт (`blue_metal_plate` 1K) и студийной HDRI (`studio_small_09_1k.hdr`), суммарный вес `2.53 MB`. |
| `.gitignore` | ~18 | Исключения git (`node_modules`, `*.zip`, `debug.log`, `.aistudio/`, `.kilo/`). |
| `index.html` | ~188 | Точка входа браузера: `importmap` (Three.js `0.160.0` и аддоны), GSAP/Tailwind CDN, DOM-разметка HUD, виджет API-ключа, `#canvas-container`. |
| `server.js` | ~216 | Express-сервер (порт `3000`): статика без кеша для JS/CSS/HTML, `/health`, авто-запись `server-start` и `change-context`, приём логов `POST`/`DELETE /__debug_log` в `debug.log`. |
| `package.json` | ~26 | Скрипты: `npm run dev`, `npm test`, `npm run build`, `npm run lint`; зависимости. |
| `timeline.js` | ~7 | Реэкспорт всех чистых модулей (`src/config/*` + `src/stages/timelineMath.js` + `src/core/sessionActionLog.js`) для Node-тестов. |
| `timeline.test.mjs` | ~3240 | Полный набор unit-тестов (`node --test`, `60` тестов) на таймлайн, математику, профили, пресеты/гистерезис, геометрию, текстуры, помощника, доску, фин. гарантию и отладчик. |
| `metadata.json` | ~5 | Метаданные импорта проекта. |
| `audio.mp3` | бин. | Аудиодорожка финала стартовой заставки `LOGO_PRELUDE`. |
| `public/assets/textures/blue_metal_plate/*` | бин. | Poly Haven 1K PBR-карты металла (`diff`, `nor_gl`, `rough`, JPG, `1.01 MB`) для «Финансовой гарантии». |
| `public/assets/hdri/studio_small_09_1k.hdr` | бин. | Poly Haven 1K студийная HDRI (`1.54 MB`) для `scene.environment` через `RGBELoader` + `PMREMGenerator`. |
| `public/assets/guide-board.webp` | бин. | Основной слайд-макет для 3D Доски-путеводителя (`guideBoardRig.js`). |
| `public/assets/financial-guarantee/*` | бин. | Подготовленные ассеты для режима «Финансовая гарантия» (Сценарий 1 + 2-й этаж зала суда): `contract-single-stack.webp` (`1024×1536` RGBA), `contract-spread-2p.webp` (`1536×1024` RGBA), `contract-page-1.webp` (`737×1016` RGBA), `contract-page-2.webp` (`744×1016` RGBA), `courtroom-reference.webp` (`1672×941` RGB). |
| `public/assets/aistudio/*` | бин. | Статические изображения, включая исходный логотип SECUDEX (`LOGO_ASSET_URL`). |
| `hello/hello.txt` | ~2 | Тестовый маркер синхронизации AI Studio. |

### Конфигурация (`<APP>/src/config/`)
| Файл | Строк | Ключевые экспорты и ответственность |
|---|---:|---|
| `stages.js` | ~94 | `STAGES` (15 стадий), `STAGE_DURATIONS`, `INTRO_TIME_SCALE`, `AUDIO_TRACKS`, `RULER_STEP_DEFINITIONS` (6 шагов верхней шкалы). |
| `constants.js` | ~66 | `CUBE_SIZE`, `CUBE_HALF`, `CAMERA_LIMITS`, `AGENT_SPECS` (позиции/цвета 3 сфер), `FLAGSHIP_POS`, `FLAGSHIP_RADIUS`, `FLAGSHIP_THEME`, URL ассетов/аудио. |
| `contractData.js` | ~61 | `CONTRACT_META` (Договор № 238, гарантия `650 000 ₽`, вердикт `84%`) и `CONTRACT_PAGES` (5 страниц и их риски/агенты). |
| `deviceProfile.js` | ~442 | `DEVICE_TIERS` (`mobile`/`laptop`/`pc`), `QUALITY_PRESETS` (`low`/`medium`/`high`), `detectDeviceTier`, `getDeviceProfile`, `resolveRenderDpr`, `selectInitialQualityPreset`, `resolveEffectivePixelRatio`, `createQualityHysteresisRegulator`, `shouldThrottleIdleFrame`. |
| `assistantPreset.js` | ~510 | `ASSISTANT_SYSTEM_INSTRUCTION_PRESET` (база знаний и речевой регламент Приоритета №1 + 3D-окружение), 3 вычлененных раздела (`ASSISTANT_SECTION_FINANCIAL_GUARANTEE`, `ASSISTANT_SECTION_HOW_ANALYSIS_WORKS`, `ASSISTANT_SECTION_LAWYER_PARTICIPATION`, `ASSISTANT_GUIDE_SECTIONS`), `buildGuideButtonReactionPrompt`, `buildAssistantResumeDialoguePrompt`, `compressConversationHistory`, `shouldRolloverLiveContext`, `isAssistantDismissVoiceCommand`, `ASSISTANT_ARRIVAL_GREETINGS` (10 фраз), билдеры пакетов Gemini Live API. |

### Ядро, рендер, утилиты и телеметрия (`<APP>/src/core/`)
| Файл | Строк | Ключевые экспорты и ответственность |
|---|---:|---|
| `renderer.js` | ~442 | `detectGpuInfo`, `initSceneRenderer` (`WebGLRenderer`, `EffectComposer`, `UnrealBloomPass`, `CinemaOpticsShader`, `OrbitControls`, 1K HDRI через `RGBELoader` + `PMREMGenerator` с `?env=softbox|hdri` и `onEnvSwap`, `applyQualityPreset`, `stepDownPerformance`). |
| `shaders.js` | ~773 | GLSL-шейдеры: `CinemaOpticsShader`, стекло куба (`createCubeGlassMat`), Specular AA, энергетические лучи/плазма (`createVolumetricBeamMat`, `createTransferPlasmaMat`), координатная сетка (`createSpatialCoordGridMat`), туннель, варп космоса, GPU-облако распада. |
| `textures.js` | ~721 | Процедурные и внешние PBR/UI-текстуры: `loadPbrTextureSet`, `configureCrispTexture`, `configureUiTextTexture`, `configureDynamicTexture` (без мипмапов — анти-фриз!), `heightFloatFieldToNormalTex`, `heightCanvasToNormalTex`, `createBrushedMetalMaps`, `createPbrOrmTexture`, `sampleTileableSimplex2D`, спрайты лучей и логотипа. |
| `geometryMerge.js` | ~248 | `createChamferedBoxGeometry`, `createChamferedPlaneGeometry`, `prepareGeometry`, `mergePreparedGeometries`, `seg`, `setGeometryDetail` (глобальный уровень полигонов). |
| `cameraMotion.js` | ~127 | Обёртки GSAP (`tweenTo`, `killTween`) с безопасным фоллбэком и плавный инерционный зум колесом (`attachSmoothWheelZoom`). |
| `warmup.js` | ~559 | Неблокирующий прогрев текстур и шейдеров скрытых групп: `prewarmStartupRoots`, `createSceneWarmup`, `precompileSceneShaders`, `waitForGpuIdle`. |
| `debugReporter.js` | ~314 | Браузерный сборщик ошибок (`window.onerror`, `unhandledrejection`, `console.error`), `slow-frame` и `stage-spike` → `POST /__debug_log` при `?debug=perf`. |
| `debugChangeContext.js` | ~452 | Серверный модуль (Node): отслеживает дельту изменённых файлов между проверками `?debug=perf` и формирует запись `change-context` в `debug.log`. |
| `perfProbe.js` | ~67 | Консольный профилировщик `enterStage` и преаллоцированный кольцевой буфер интервалов кадров (`window.__SECUDEX_PERF__`) при `?debug=perf`. |
| `sessionActionLog.js` | ~88 | `createSessionActionLog`, `formatSessionActionLog` — кольцевой лог нажатий и переходов пользователя в текущей сессии для тихой передачи в контекст голосового помощника. |

### Аудио и голосовой Live API (`<APP>/src/audio/`)
| Файл | Строк | Ключевые экспорты и ответственность |
|---|---:|---|
| `geminiLiveClient.js` | ~920 | `createGeminiLiveClient` — двусторонний WebSocket-клиент Google AI Studio Live API: AudioWorklet PCM16 16 кГц / воспроизведение 24 кГц, транскрипции входа/выхода, автоматическое пересоздание сессии при заполнении контекстного окна со сжатым контекстом (`recreateSessionWithCompressedContext`), отключение микрофона и короткая фраза ухода по голосовой команде (`dismiss_assistant` / `isAssistantDismissVoiceCommand`) и продолжение диалога. |
| `sfxSynth.js` | ~262 | `createSfxSynth` — процедурный WebAudio-синтезатор звуковых эффектов (скан, перелистывание, передача, клики, импульс). |
| `voicePlayer.js` | ~281 | `createVoicePlayer` — воспроизведение `audio.mp3` прелюдии, 4 слотов озвучки стадий и приветствия помощника (MP3 + фоллбэк Web Speech API). |

### 2D-интерфейс (`<APP>/src/ui/`)
| Файл | Строк | Ключевые экспорты и ответственность |
|---|---:|---|
| `hudController.js` | ~266 | `createHudController` — синхронизация верхней линейки 6 этапов, попапа деталей, бейджа угроз/анализа, 2D-панели/озвучки и панели метрик WebGL (`FPS`, `Draw Calls`, `Triangles`, `DPR`). |
| `apiKeyController.js` | ~216 | `createApiKeyController` — кнопка-ключ в левом верхнем углу для ввода и сохранения API-ключа Google AI Studio в `localStorage`. |
| `assistantMiniPlateController.js` | ~185 | `createAssistantMiniPlateController`, `clampMiniPlatePosition` — круглая летающая перетаскиваемая мышкой мини-пластина справа чуть выше центра (`#assistant-mini-plate`) с голографической проекцией вызова / продолжения диалога или отправки помощника в отлёт во всех пространствах. |
| `hud.css` | ~1375 | Стили всех 2D-оверлеев (`#stage-ruler-wrap`, `#bottom-dock-wrap`, `#api-key-widget`, `#assistant-mini-plate`, `#perf-diag-wrap`, `#iris-overlay`, `#final-logo-screen`, без `backdrop-filter: blur`). |

### Оркестрация и математика стадий (`<APP>/src/stages/` и `src/main.js`)
| Файл | Строк | Ключевые экспорты и ответственность |
|---|---:|---|
| `src/main.js` | ~958 | Главная сборка приложения: единый `state`, инициализация всех ригов, обработчики событий, URL-параметры (`?debug=perf`, `?tier=`, `?preset=`, `?env=`, `?autostart=`, `?instant=1`, `?fgTime=`), цикл `requestAnimationFrame` с `try/catch/finally`, гистерезис качества, idle-троттлинг (`low`, ~30 Гц) и пошаговый прогрев. |
| `src/stages/stageRunner.js` | ~2252 | `createStageRunner` — конечный автомат всех 15 стадий + режимов `GuideBoard` и `FinancialGuarantee`; управляет переходами `enterStage`, камерой, видимостью ригов, таймаутом ириса Зала суда (`1.5 с`), `isIdleThrottleAllowed()` и покадровым `update(dt, t)`. |
| `src/stages/introDirector.js` | ~135 | `updateIntroDirector` — хореография спирального облёта платформы в стадии `INTRO` и передача управления пользователю. |
| `src/stages/timelineMath.js` | ~2878 | **Чистая математика без Three.js и DOM** (исполняется в Node-тестах): расчёт поз камеры, прелюдии, договора, весов, таймера, помощника, доски-путеводителя, финансовой гарантии (`FINANCIAL_SHAFT_TIER_CENTERS`, `FINANCIAL_LIFT_STOP_OFFSETS`, `FINANCIAL_SCENARIO2_DWELL_WINDOWS`), оптики, статистики кадров (`computeFramePerfStats`) и геометрии фасок. |

### 3D-риги сцены (`<APP>/src/scene/`)
| Файл | Строк | Ключевые экспорты и ответственность |
|---|---:|---|
| `logoPreludeRig.js` | ~347 | `createLogoPreludeRig` — открытый портал измерения с рваными загнутыми краями и туманом для `LOGO_PRELUDE`. |
| `environment.js` | ~1924 | `createBalancedSpace` (звёзды, Млечный Путь, галактики, координатная сетка), `createLogoAndBalanceRig` (3D-логотип SECUDEX, Кибер-весы, полоса баланса договора), `createLogoDisplay`, `createRearTunnel`. |
| `cubeRig.js` | ~1732 | `createCubeRig`, `createCubeReactorMaps` — центральный куб-реактор, фундамент-платформа, подиумы сфер, левая башня-накопитель (с экраном телеметрии), правая проекционная башня (с линзой и экраном брифинга). |
| `aiSpheres.js` | ~1307 | `createAiSphereRig`, `updateTechnosphereAnimation` — 3 периферийных агента ИИ и ИИ-Флагман с GPU-раскрытием бронепластин и потоковыми частицами. |
| `contractRig.js` | ~951 | `createContractRig` — 5 страниц договора № 238, подача из тоннеля, перелистывание, оцифровка и GPU-облако распада в архив. |
| `riskAbsorption.js` | ~602 | `createRiskAbsorptionRig` — веерный лазер сканирования, вертикальный атлас карточек рисков, лучи/орбы поглощения агентами и передача отчётов вверх Флагману. |
| `polarRelay.js` | ~297 | `createPolarRelayRig` — вертикальный и продольный полярный плазменный импульс и удалённое окно терминала дежурного юриста. |
| `roboMenuRig.js` | ~1162 | `createRoboMenuRig`, `createDefaultHoloProjectorModule` — передний выносной пирс, 3D голо-проектор, интерактивная перетаскиваемая 3D-панель управления, стыковочная зелёная кнопка микрофона, raycasting. |
| `projectionSourceButton.js` | ~415 | `createProjectionSourceButton` — передняя наклонная выпуклая лазуритовая кнопка «ПРОЕКЦИЯ» на торце пирса (открывает/скрывает 3D-панель). |
| `panelDissolve.js` | ~153 | `createPanelDissolve`, `DISSOLVE_COMMON_GLSL` — GPU-эффект растворения/сборки 3D-панели управления песком. |
| `assistantRig.js` | ~3923 | `createAssistantRig` — 3D ИИ-помощник (модульная кибертронская броня, S-щиты, выпуклый гранёный OLED-визор с живыми глазами и эквалайзером, голограмма микрофона, интеграция с `geminiLiveClient`, перелёт и слежение взглядом). |
| `retroTimerRig.js` | ~422 | `createRetroTimerRig` — 7-сегментный ретро-таймер слева от платформы (`02:00:00` скан → заводка → `01:00:00` анализ Флагмана). |
| `guideBoardRig.js` | ~890 | `createGuideBoardRig` — 3D Доска-путеводитель на физической несущей балке-портале (`gantryGroup` на координатном полу без левитации) с логотипом SECUDEX, макетом (`guide-board.webp`), кнопкой «×» и хотспотами (`financial_guarantee`, `analysis`, `lawyer_participation`). |
| `guideReturnPillarRig.js` | ~595 | `createGuideReturnPillarRig` — техно-столб навигации справа с 3D-щитом SECUDEX: полноразмерный справа от главной платформы и компактный малый столб «ВЕРНУТЬСЯ НАЗАД» справа в боковых сценах (`setPlacement` / `resetPlacement`). |
| `financialSeedRig.js` | ~700 | `createFinancialSeedRig` — общий переиспользуемый посадочный голо-квадрат на координатной плоскости и артикулированное металлическое капсульное зерно (с 2с прогревом и раскрытием для левой сцены «Финансовая гарантия» и правой сцены «Участие юриста»). |
| `financialRoomRig.js` | ~2680 | `createFinancialRoomRig` — 1-й этаж «Финансовой гарантии» на 1K PBR-картах Poly Haven (`blue_metal_plate`) со статическими контактными тенями: единая вынесенная фасадная балка с 3D-гравировкой (фаска 45°) и левой кнопкой возврата, раздвижная кабина 4-этажного лифта, плавный выезд/заезд договора на напольной стойке, плавно поднимающийся платиновый отчёт с выключенным тёмно-титановым щитом «S» и 4 оптическими индикаторами фиксации рисков, 4 откалиброванные уголковые рамки рисков, 4 замкнутые камеры шахты (culling ≤ 2) и герметичный бронешлюз со створками. |
| `financialCourtroomRig.js` | ~1250 | `createFinancialCourtroomRig` — 2-й этаж Зала суда (Сценарий 2) с поэтажным отсечением (`structuralShellGroup` + `courtroomInteriorGroup`, скрытие при подъёме в высокой шахте): 4 опоры, ореховый паркет, центральный 3D-пюпитр с бумажным плейсхолдером и проверкой `arePagesReady()`, откалиброванная уголковая рамка пропущенного 4-го риска (п. 3.2) и 3 экрана 3D-символов. |

---

## 3. Архитектура стадий и поток управления

Последовательность `STAGES` (`src/config/stages.js` → `src/stages/stageRunner.js`):
1. `LOGO_PRELUDE` (5.4 с) — пролёт сквозь открытый портал к платформе SECUDEX.
2. `INTRO` (`6.2 * INTRO_TIME_SCALE`) — спиральный облёт платформы (`introDirector.js`), затем открывается HUD и свободное вращение камеры 360°.
3. `CONTRACT_DROP` → `CONTRACT_BRIEF` — выезд договора № 238 из заднего тоннеля в куб и брифинг.
4. `SCAN` / `SCAN_PAUSED` — постраничное сканирование 5 листов, карточки рисков, поглощение сферами, Кибер-весы (84% / 16%), ретро-таймер, архив.
5. `TRANSFER` → `ANALYSIS` → `VERDICT` → `POWERDOWN` — передача угроз Флагману и вердикт `84%`.
6. `BEAM_ASCENT` → `WINDOW_FOCUS` → `WINDOW_RUSH` → `COLLAPSE` → `LOGO_REVEAL` — полярный импульс к терминалу юриста и финальный экран.

**Внестадийные интерактивные режимы (управляются из `stageRunner.js`):**
- **Доска-путеводитель (`guideBoardActive`)** — камера отступает назад, собирается доска `guideBoardRig`, платформа и `roboMenuRig` временно скрываются; возврат через столб `guideReturnPillarRig`.
- **Боковые сцены-капсулы (`financialGuaranteeActive`, `financialGuaranteeScenario`)** — запускаются из хотспотов доски (`financial_guarantee` → поворот камеры на **-90° налево**, `lawyer_participation` → поворот камеры на **+90° направо**), помощник прилетает в посадочный квадрат и складывается в общее переиспользуемое капсульное зерно `financialSeedRig`.

---

## 4. Критические инварианты (нельзя нарушать)

1. **Чистота `src/stages/timelineMath.js`:** никакого `three`, `window` или `document` — файл импортируется напрямую в Node (`timeline.js` → `timeline.test.mjs`).
2. **Анти-фриз динамических текстур:** любые `CanvasTexture`, которые перерисовываются во время работы, настраивать через `configureDynamicTexture` (`generateMipmaps = false`, `THREE.LinearFilter`) из `src/core/textures.js`.
3. **Ноль аллокаций в `update(dt, t)`:** все временные `Vector3`, `Matrix4`, `Quaternion`, `Color` объявлять на уровне модуля/замыкания.
4. **Разрешение рендера (`DPR >= 1` базово):** `resolveRenderDpr` никогда не опускает базовый `pixelRatio` ниже `1`; ниже `1` допустим только аварийный внутренний масштаб (`0.85`, `LOW_EMERGENCY_RENDER_SCALE`) исключительно на пресете `low` после устойчивой серии тяжёлых окон, без изменения CSS-размера холста.
5. **Стык `LOGO_PRELUDE → INTRO`:** конечная поза `getLogoPreludeState` должна точно совпадать со стартом `updateIntroDirector` при `tIntro = 0`.
6. **Отказоустойчивый цикл:** `tick()` в `src/main.js` обязан планировать следующий кадр внутри `finally` (на Software GL при пропуске рендера — через `requestAnimationFrame`).
7. **Отладка по `debug.log`:** после проверки в браузере с `?debug=perf` сначала читать `./debug.log` (записи `change-context`, `session-start`, `error`, `slow-frame`, `stage-spike`).

---

## 5. Команды запуска и проверки

Выполнять из корня репозитория (`./`):

```bash
npm run dev      # запуск Express-сервера на http://0.0.0.0:3000 (?debug=perf пишет в debug.log)
npm test         # запуск всех unit-тестов (timeline.test.mjs, 60 тестов)
npm run build    # синтаксическая проверка server.js, timeline.js и всего src/**/*.js
npm run lint     # синтаксическая проверка всех JS-модулей
```

---

## 6. Завершённые планы (архив)

- **Переработка «Финансовой гарантии» V2 + PBR Poly Haven + 1K HDRI + пресеты качества с гистерезисом:** завершена (Этапы 1 и 2 + аудит и доработка). Детали, замеры и итоговый отчёт — в [`01_PLAN_FINANCIAL_GUARANTEE_V2.md`](./01_PLAN_FINANCIAL_GUARANTEE_V2.md) и [`README.md`](./README.md) (раздел «Журнал изменений»).
