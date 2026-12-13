import { STAGES, STAGE_DURATIONS } from './config/stages.js';
import {
  createQualityHysteresisRegulator,
  getDeviceProfile,
  selectInitialQualityPreset,
  shouldThrottleIdleFrame,
} from './config/deviceProfile.js';
import {
  shouldPlayStartupIntro,
  shouldRunBackgroundWarmup,
  shouldSampleFpsGuard,
  GUIDE_BOARD_PHASES,
  FINANCIAL_GUARANTEE_PHASES,
  getGuideBoardCameraPose,
} from './stages/timelineMath.js';
import { createBrushedMetalMaps, createPointSpriteTex, setUiTextMaxAnisotropy } from './core/textures.js';
import { detectGpuInfo, initSceneRenderer } from './core/renderer.js';
import { setGeometryDetail } from './core/geometryMerge.js';
import { createSfxSynth } from './audio/sfxSynth.js';
import { createVoicePlayer } from './audio/voicePlayer.js';
import { createBalancedSpace, createLogoAndBalanceRig } from './scene/environment.js';
import { createCubeRig } from './scene/cubeRig.js';
import { createAiSphereRig } from './scene/aiSpheres.js';
import { createContractRig } from './scene/contractRig.js';
import { createRiskAbsorptionRig } from './scene/riskAbsorption.js';
import { createPolarRelayRig } from './scene/polarRelay.js';
import { createRoboMenuRig } from './scene/roboMenuRig.js';
import { createAssistantRig } from './scene/assistantRig.js';
import { createRetroTimerRig } from './scene/retroTimerRig.js';
import { createGuideBoardRig } from './scene/guideBoardRig.js';
import { createGuideReturnPillarRig } from './scene/guideReturnPillarRig.js';
import { createFinancialSeedRig } from './scene/financialSeedRig.js';
import { createFinancialRoomRig } from './scene/financialRoomRig.js';
import { createFinancialCourtroomRig } from './scene/financialCourtroomRig.js';
import { createLogoPreludeRig } from './scene/logoPreludeRig.js';
import { createStageRunner } from './stages/stageRunner.js';
import { createHudController } from './ui/hudController.js';
import { createSceneLabel } from './ui/sceneLabel.js';
import { createApiKeyController } from './ui/apiKeyController.js';
import { createAssistantMiniPlateController } from './ui/assistantMiniPlateController.js';
import { createSceneWarmup, prewarmStartupRoots, waitForGpuIdle } from './core/warmup.js';
import { createPerfProbe } from './core/perfProbe.js';
import { createDebugReporter } from './core/debugReporter.js';
import { createSessionActionLog } from './core/sessionActionLog.js';

const state = {
  stage: STAGES.LOGO_PRELUDE,
  stageTimer: 0,
  pageIndex: 0,
  pageTimer: 0,
  paused: false,
  threatsExtracted: 0,
  userInteracting: false,
  userCameraOverride: false,
  introZoomSettled: false,
  hasPlayedStartupIntro: false,
  hasVisitedGuideBoard: false,
  preludeSceneVisible: false,
  guideBoardPhase: GUIDE_BOARD_PHASES.IDLE,
  guideBoardActive: false,
  financialGuaranteePhase: FINANCIAL_GUARANTEE_PHASES.IDLE,
  financialGuaranteeActive: false,
  financialGuaranteeScenario: null,
  financialGuaranteeFloor: 1,
  financialScenario1Active: false,
  financialScenario2Active: false,
  sessionLogSummary: '',
};

const urlParams = new URLSearchParams(window.location.search);
// ?debug=perf (или опечатка ?debug-perf) — ошибки и просадки FPS уходят на сервер разработки и пишутся в debug.log (см. README, «Отладка»).
const debugPerfEnabled = urlParams.get('debug') === 'perf' || urlParams.has('debug-perf');
// Подключается первым, чтобы поймать и ошибки сборки сцены.
const debugReporter = createDebugReporter({
  enabled: debugPerfEnabled,
  getStage: () => state.stage,
});
const apiKeyController = createApiKeyController();
const forcedTier = urlParams.get('tier');
const forcedPreset = urlParams.get('preset');
const envMode = urlParams.get('env');
const gpuInfo = detectGpuInfo();
const isSoftwareGl = gpuInfo.isSoftwareGl;
const hwCores = navigator.hardwareConcurrency || 8;
const hwMemGb = navigator.deviceMemory || 8;
const deviceProfile = getDeviceProfile({
  width: window.innerWidth,
  height: window.innerHeight,
  cores: hwCores,
  memoryGb: hwMemGb,
  coarsePointer: Boolean(window.matchMedia?.('(pointer: coarse)')?.matches),
  forcedTier,
  isIntegratedGpu: gpuInfo.isIntegratedGpu,
});
const initialQualityCfg = selectInitialQualityPreset({
  forcedPreset,
  forcedTier,
  tier: deviceProfile.tier,
  isSoftwareGl,
  isIntegratedGpu: gpuInfo.isIntegratedGpu,
  cores: hwCores,
  memoryGb: hwMemGb,
});
const qualityRegulator = createQualityHysteresisRegulator({
  initialPreset: initialQualityCfg.preset,
  canUpgradeToHigh: initialQualityCfg.canUpgradeToHigh,
  locked: initialQualityCfg.locked,
});
let fpsWindowTainted = false;
const isMobile = deviceProfile.isMobileLayout;
debugReporter.report(
  'session-start',
  `${window.location.href} | профиль: ${deviceProfile.label} | GPU: ${gpuInfo.rendererName || 'неизвестно'}`
  + ` | софт-GL: ${isSoftwareGl} | встроенная графика: ${gpuInfo.isIntegratedGpu}`
  + ` | окно ${window.innerWidth}x${window.innerHeight}, DPR ${window.devicePixelRatio}`
);
const container = document.getElementById('canvas-container');
const irisOverlay = document.getElementById('iris-overlay');
const finalLogoScreen = document.getElementById('final-logo-screen');

if (!container) {
  throw new Error('SECUDEX: missing #canvas-container mount element');
}

// Детализация полигонов кубов/блоков/платформы/проекций задаётся ДО создания геометрии.
// Софт-GL и встроенная графика получают пониженную детализацию (0.72 < 0.75 включает отсечение микрофасок <= 3 см) вместо снижения разрешения рендера.
const geometryDetail = Math.min(
  deviceProfile.geometryDetail ?? 1,
  isSoftwareGl ? 0.6 : (gpuInfo.isIntegratedGpu ? 0.72 : 1)
);
setGeometryDetail(geometryDetail);

// Авто-оптимизация при просадке FPS: сокращаем ТОЛЬКО частицы облака распада договора (разрешение рендера не меняется).
// Галактики, звёзды и координатная плоскость не затрагиваются.
const QUALITY_STEP_PARTICLE_RATIO = { 1: 0.8, 2: 0.6, 3: 0.4 };
const baseCloudRatio = gpuInfo.isIntegratedGpu
  ? Math.min(deviceProfile.cloudParticleRatio, 0.48)
  : deviceProfile.cloudParticleRatio;
function applyQualityStep(level) {
  const ratio = QUALITY_STEP_PARTICLE_RATIO[level] ?? 1;
  if (contractRig?.disintegrateCloud && contractRig.cloudCount) {
    contractRig.disintegrateCloud.geometry.setDrawRange(
      0,
      Math.max(120, Math.round(contractRig.cloudCount * baseCloudRatio * ratio))
    );
  }
}

const {
  scene,
  camera,
  renderer,
  controls,
  composer,
  isUsingComposer,
  sceneStats,
  lights,
  renderFrame,
  stepDownPerformance,
  applyQualityPreset,
  getQualityPreset,
  setPreludeBoost,
} = initSceneRenderer(container, deviceProfile, isSoftwareGl, gpuInfo.isIntegratedGpu, {
  onQualityStep: applyQualityStep,
  initialPreset: initialQualityCfg.preset,
  envMode,
  onEnvSwap: () => {
    // Единичная пауза генерации PMREM для 1K HDRI не считается просадкой FPS
    fpsWindowTainted = true;
  },
});

const rawMaxAnisotropy = renderer.capabilities.getMaxAnisotropy();
// На встроенной графике (Intel UHD + общая DDR4) ограничение анизотропии до 2x снимает узкое место TMU на 4-слойных PBR-картах,
// а для 3D-текстовых панелей (1 текстура, MeshBasicMaterial) держим до 8x для полной читаемости без потери FPS.
const maxAnisotropy = isSoftwareGl ? 1 : (gpuInfo.isIntegratedGpu ? Math.min(rawMaxAnisotropy, 2) : rawMaxAnisotropy);
setUiTextMaxAnisotropy(isSoftwareGl ? 1 : Math.min(rawMaxAnisotropy, 8));
const { roughTex: metalTex, normalTex: metalNormalTex } = createBrushedMetalMaps(maxAnisotropy);
const pointSpriteTex = createPointSpriteTex();

const sfx = createSfxSynth(() => voicePlayer.audioState.muted);
const voicePlayer = createVoicePlayer(state, sfx);

const spaceProfile = gpuInfo.isIntegratedGpu
  ? {
    ...deviceProfile,
    starCount: Math.min(deviceProfile.starCount, 1500),
    galaxyParticleScale: Math.min(deviceProfile.galaxyParticleScale, 0.65),
    galaxyNebulaLayers: 1,
  }
  : deviceProfile;
const spaceData = createBalancedSpace(scene, spaceProfile, camera);
const logoBalanceRig = createLogoAndBalanceRig(scene, maxAnisotropy, isMobile, metalTex, metalNormalTex);
const cubeRig = createCubeRig(scene, maxAnisotropy, metalTex, metalNormalTex, gpuInfo.isIntegratedGpu);
const aiRig = createAiSphereRig(scene, maxAnisotropy, pointSpriteTex);
// Статичные текстовые атласы договора и карточек рисков рисуются 1 раз при старте — с мипмапами на GPU стоят 0 FPS;
// урезаем их только на мобильных ради экономии памяти.
const useLightTextures = isMobile;
const contractRig = createContractRig(scene, maxAnisotropy, useLightTextures);
if (contractRig.disintegrateCloud && contractRig.cloudCount) {
  contractRig.disintegrateCloud.geometry.setDrawRange(
    0,
    Math.max(120, Math.round(contractRig.cloudCount * baseCloudRatio))
  );
}
const riskRig = createRiskAbsorptionRig(scene, maxAnisotropy, isMobile, aiRig.agentSpecs, aiRig.flagshipPos, useLightTextures);
const polarRelayRig = createPolarRelayRig(scene, camera, aiRig.flagshipPos, aiRig.flagshipSphere.radius, maxAnisotropy, metalTex, metalNormalTex);
const retroTimerRig = createRetroTimerRig({
  scene,
  maxAnisotropy,
  isMobile,
  metalTex,
  metalNormalTex,
});
const logoPreludeRig = createLogoPreludeRig(scene, maxAnisotropy, isMobile);

let stageRunner = null;
let assistantRig = null;
const sessionActionLog = createSessionActionLog({
  maxEntries: 28,
  onRecord: (_entry, formattedLine) => {
    state.sessionLogSummary = sessionActionLog.getSummary(14);
    assistantRig?.pushSessionActionContext?.(formattedLine);
  },
});
window.__SECUDEX_SESSION_LOG__ = sessionActionLog;

const hud = createHudController({
  state,
  onEnterStage: (nextStage, audioKey, options) => {
    sessionActionLog.record('hud_stage', `Переход к стадии ${nextStage}`);
    stageRunner?.enterStage(nextStage, audioKey, options);
  },
  onTriggerFinancialScenario1: () => {
    sessionActionLog.record('fg_scenario1', 'Нажата кнопка «Сценарий 1: Защита от убытков»');
    stageRunner?.triggerFinancialScenario1?.();
  },
  onTriggerFinancialScenario2: () => {
    sessionActionLog.record('fg_scenario2', 'Нажата кнопка «Сценарий 2: Заседание суда» (вертикальный лифт сквозь 4 этажа)');
    stageRunner?.triggerFinancialScenario2?.();
  },
  onSelectFinancialFloor: (floor) => {
    sessionActionLog.record('fg_floor', floor === 2 ? 'Выбран 2 этаж: Зал суда' : 'Выбран 1 этаж: Финансовая гарантия');
    stageRunner?.setFinancialFloor?.(floor);
  },
  onReturnToGuide: () => {
    sessionActionLog.record('return_guide', 'Нажата кнопка «Вернуться в путеводитель»');
    stageRunner?.returnToGuideBoard?.();
  },
  voicePlayer,
});

const roboMenuRig = createRoboMenuRig({
  scene,
  camera,
  domElement: renderer.domElement,
  controls,
  deviceProfile,
  maxAnisotropy,
  isMobile,
  metalTex,
  metalNormalTex,
  state,
  voicePlayer,
  onEnterStage: (nextStage, audioKey, options) => {
    sessionActionLog.record('panel_stage', `Кнопка 3D-панели: переход к стадии ${nextStage}`);
    stageRunner?.enterStage(nextStage, audioKey, options);
  },
  onTogglePause: () => {
    if (state.stage !== STAGES.SCAN) return;
    state.paused = !state.paused;
    sessionActionLog.record('scan_pause', state.paused ? 'Сканирование поставлено на паузу' : 'Сканирование продолжено');
    hud.syncUI();
  },
  onToggleMute: () => {
    const muted = voicePlayer.toggleMute();
    const muteBtn = document.getElementById('audio-mute-btn');
    const drawerBtn = document.getElementById('audio-drawer-btn');
    if (muteBtn) muteBtn.textContent = muted ? 'Звук: ВЫКЛ' : 'Звук: ВКЛ';
    if (drawerBtn) drawerBtn.textContent = muted ? 'Озвучка: Выкл' : 'Озвучка: Вкл';
    sessionActionLog.record('audio_mute', muted ? 'Звук выключен' : 'Звук включён');
  },
  onToggleAudioDrawer: null,
  sfx,
});

// Экспортируем ссылку на робо-меню для удобной горячей замены 3D-объекта проектора в runtime
window.__SECUDEX_ROBO_MENU__ = roboMenuRig;

assistantRig = createAssistantRig({
  scene,
  camera,
  domElement: renderer.domElement,
  controls,
  deviceProfile,
  maxAnisotropy,
  isMobile,
  metalTex,
  metalNormalTex,
  pointSpriteTex,
  cubeRig,
  roboMenuRig,
  apiKeyController,
  sessionActionLog,
  state,
  voicePlayer,
  sfx,
});
const assistantMiniPlate = createAssistantMiniPlateController({
  onToggleAssistant: () => {
    sessionActionLog.record('mini_plate_toggle', 'Нажата круглая мини-пластина управления помощником');
    assistantRig.toggleFromMiniPlate();
  },
  sfx,
});
assistantRig.setMiniPlateController(assistantMiniPlate);
window.__SECUDEX_ASSISTANT__ = assistantRig;

const guideBoardRig = createGuideBoardRig({
  scene,
  camera,
  controls,
  domElement: renderer.domElement,
  sfx,
  maxAnisotropy,
  metalTex,
  metalNormalTex,
  onSelectFinancialGuarantee: () => {
    sessionActionLog.record('guide_financial', 'На доске-путеводителе выбран раздел «Финансовая гарантия» (влево)');
    stageRunner?.openFinancialGuarantee?.({ fromGuideButton: true });
  },
  onSelectAnalysis: () => {
    sessionActionLog.record('guide_analysis', 'На доске-путеводителе выбран раздел «Как работает анализ» (вперёд)');
    stageRunner?.closeGuideBoard?.({ openProjectionPanel: true, fromGuideButton: true });
  },
  onSelectLawyerParticipation: () => {
    sessionActionLog.record('guide_lawyer', 'На доске-путеводителе выбран раздел «Участие юриста» (вправо)');
    stageRunner?.openLawyerParticipation?.({ fromGuideButton: true });
  },
  onClose: () => {
    sessionActionLog.record('guide_close', 'Закрыта доска-путеводитель');
    stageRunner?.closeGuideBoard?.({ openProjectionPanel: false, fromGuideButton: false });
  },
});
window.__SECUDEX_GUIDE_BOARD__ = guideBoardRig;

const financialSeedRig = createFinancialSeedRig({
  scene,
  metalTex,
  metalNormalTex,
  pointSpriteTex,
  isMobile,
});
window.__SECUDEX_FINANCIAL_SEED__ = financialSeedRig;

const financialRoomRig = createFinancialRoomRig({
  scene,
  camera,
  controls,
  renderer,
  domElement: renderer.domElement,
  sfx,
  metalTex,
  metalNormalTex,
  maxAnisotropy,
  isMobile,
  onReturnToGuide: () => {
    sessionActionLog.record('beam_return_guide', 'Нажата кнопка «ВЕРНУТЬСЯ НАЗАД» на балке Финансовой гарантии');
    stageRunner?.returnToGuideBoard?.();
  },
});
window.__SECUDEX_FINANCIAL_ROOM__ = financialRoomRig;

const financialCourtroomRig = createFinancialCourtroomRig({
  scene,
  renderer,
  metalTex,
  metalNormalTex,
  maxAnisotropy,
  isMobile,
});
window.__SECUDEX_FINANCIAL_COURTROOM__ = financialCourtroomRig;

const guideReturnPillarRig = createGuideReturnPillarRig({
  scene,
  camera,
  controls,
  domElement: renderer.domElement,
  sfx,
  maxAnisotropy,
  isMobile,
  metalTex,
  metalNormalTex,
  onReturnToGuide: () => {
    sessionActionLog.record('pillar_return_guide', 'Нажат столб «Вернуться назад» в путеводитель');
    stageRunner?.returnToGuideBoard?.();
  },
});
window.__SECUDEX_GUIDE_RETURN_PILLAR__ = guideReturnPillarRig;
const updateCallLabel = createSceneLabel(container, assistantRig.callCardMesh, 0.24, 0);
const guideButton = guideReturnPillarRig.btnScreenMesh;
const updateGuideLabel = createSceneLabel(container, guideButton, 0, -0.18 * guideButton.geometry.parameters.height);

stageRunner = createStageRunner({
  state,
  sessionActionLog,
  isMobile,
  isSoftwareGl,
  deviceProfile,
  camera,
  controls,
  lights,
  spaceData,
  cubeRig,
  aiRig,
  contractRig,
  riskRig,
  polarRelayRig,
  logoBalanceRig,
  logoPreludeRig,
  setPreludeBoost,
  roboMenuRig,
  assistantRig,
  retroTimerRig,
  guideBoardRig,
  guideReturnPillarRig,
  financialSeedRig,
  financialRoomRig,
  financialCourtroomRig,
  sfx,
  voicePlayer,
  hud,
  irisOverlay,
  finalLogoScreen,
});

window.addEventListener('resize', () => {
  stageRunner?.syncGuideBoardViewport?.();
}, { passive: true });

function isInitialIntroLocked() {
  if (state.stage === STAGES.LOGO_PRELUDE) return true;
  if (
    state.guideBoardPhase === GUIDE_BOARD_PHASES.STEPPING_BACK ||
    state.guideBoardPhase === GUIDE_BOARD_PHASES.CLOSING
  ) {
    return true;
  }
  if (
    state.financialGuaranteeActive &&
    state.financialGuaranteePhase !== FINANCIAL_GUARANTEE_PHASES.SEED_REST &&
    state.financialGuaranteePhase !== FINANCIAL_GUARANTEE_PHASES.ROOM_READY
  ) {
    return true;
  }
  return shouldPlayStartupIntro(state.hasPlayedStartupIntro, state.stage) && state.stageTimer < STAGE_DURATIONS.intro;
}
controls.addEventListener('start', () => {
  if (isInitialIntroLocked()) {
    state.userInteracting = false;
    return;
  }
  state.userInteracting = true;
  state.userCameraOverride = true;
});
controls.addEventListener('end', () => {
  state.userInteracting = false;
});

// Поддержка ?autostart=1 / brief / transfer / beam / intro / guide / guarantee / guarantee2 / scenario2 / lawyer
// (+ optional &stageTime= / &pageTime= / &fgTime= / &instant=1 / &tier=)
const autostartMode = urlParams.get('autostart');
const forcedStageTime = parseFloat(urlParams.get('stageTime') || '');
const forcedPageIndex = parseInt(urlParams.get('pageIndex') || '', 10);
const forcedPageTime = parseFloat(urlParams.get('pageTime') || '');
const forcedFgTime = parseFloat(urlParams.get('fgTime') || '');
const instantStart = urlParams.get('instant') === '1';
if (autostartMode === '1') {
  stageRunner.enterStage(STAGES.SCAN);
} else if (autostartMode === 'brief') {
  stageRunner.enterStage(STAGES.CONTRACT_BRIEF);
} else if (autostartMode === 'transfer') {
  stageRunner.enterStage(STAGES.TRANSFER);
} else if (autostartMode === 'beam') {
  stageRunner.enterStage(STAGES.BEAM_ASCENT);
} else if (autostartMode === 'intro') {
  stageRunner.enterStage(STAGES.INTRO, 'intro', { fromPrelude: true });
} else if (autostartMode === 'guide') {
  state.hasPlayedStartupIntro = true;
  state.introZoomSettled = true;
  stageRunner.enterStage(STAGES.INTRO, null);
  stageRunner.startGuideBoardSequence({ instant: instantStart });
} else if (
  autostartMode === 'guarantee' ||
  autostartMode === 'guarantee2' ||
  autostartMode === 'scenario2' ||
  autostartMode === 'lawyer'
) {
  state.hasPlayedStartupIntro = true;
  state.introZoomSettled = true;
  stageRunner.enterStage(STAGES.INTRO, null);
  const gPose = getGuideBoardCameraPose(isMobile);
  camera.position.set(gPose.pos[0], gPose.pos[1], gPose.pos[2]);
  controls.target.set(gPose.look[0], gPose.look[1], gPose.look[2]);
  camera.lookAt(controls.target);
  if (autostartMode === 'lawyer') {
    stageRunner.openLawyerParticipation();
  } else if (autostartMode === 'scenario2') {
    stageRunner.openFinancialGuarantee({ startAtFloor: 1, instantReady: true });
    stageRunner.triggerFinancialScenario2();
    if (Number.isFinite(forcedFgTime) && forcedFgTime >= 0) {
      stageRunner.setFinancialScenario2Time(forcedFgTime, true);
    }
  } else if (autostartMode === 'guarantee2') {
    stageRunner.openFinancialGuarantee({ startAtFloor: 2, instantReady: true });
  } else {
    stageRunner.openFinancialGuarantee({ startAtFloor: 1, instantReady: instantStart });
  }
} else {
  stageRunner.resetVisualsForStage(STAGES.LOGO_PRELUDE);
  controls.enabled = false;
  hud.syncUI();
}
if (Number.isFinite(forcedPageIndex) && forcedPageIndex >= 0 && forcedPageIndex < 5) {
  state.pageIndex = forcedPageIndex;
  state.threatsExtracted = forcedPageIndex;
  contractRig.setPagePair(forcedPageIndex);
  hud.syncUI();
}
if (Number.isFinite(forcedStageTime) && forcedStageTime >= 0) {
  state.stageTimer = forcedStageTime;
  state.paused = true;
}
if (Number.isFinite(forcedPageTime) && forcedPageTime >= 0) {
  state.pageTimer = forcedPageTime;
  if (state.stage === STAGES.SCAN) {
    state.stageTimer = Math.max(state.stageTimer, 1.8);
  }
  state.paused = true;
}

function afterDraw(cb) {
  try {
    const gl = renderer.getContext();
    const sync = gl.fenceSync && gl.fenceSync(gl.SYNC_GPU_COMMANDS_COMPLETE, 0);
    if (!sync) {
      window.setTimeout(cb, 16);
      return;
    }
    gl.flush();
    const poll = () => {
      const st = gl.getSyncParameter(sync, gl.SYNC_STATUS);
      if (st === gl.UNSIGNALED) {
        window.setTimeout(poll, 5);
      } else {
        gl.deleteSync(sync);
        window.setTimeout(cb, 16);
      }
    };
    window.setTimeout(poll, 5);
  } catch {
    window.setTimeout(cb, 16);
  }
}

// Диагностика лагов: ?debug=perf — в консоль пишется время каждого enterStage и первых кадров после него
const perfProbe = createPerfProbe(debugPerfEnabled);
if (perfProbe.enabled) {
  const rawEnterStage = stageRunner.enterStage;
  stageRunner.enterStage = (...args) => {
    const t0 = performance.now();
    rawEnterStage(...args);
    perfProbe.markEnterStage(args[0], performance.now() - t0);
  };
  window.__SECUDEX_PERF__ = {
    reset: () => perfProbe.resetStats(),
    snapshot: () => perfProbe.getStats(sceneStats),
    getState: () => stageRunner.getFinancialScenario2Snapshot(),
    setScenario2Time: (sec, freeze = true) => stageRunner.setFinancialScenario2Time(sec, freeze),
    openGuideInstant: () => {
      if (state.financialGuaranteeActive) stageRunner.exitFinancialGuarantee();
      state.hasPlayedStartupIntro = true;
      state.introZoomSettled = true;
      stageRunner.enterStage(STAGES.INTRO, null);
      stageRunner.startGuideBoardSequence({ instant: true });
    },
    openFloor1Instant: () => {
      if (state.guideBoardActive) {
        state.guideBoardActive = false;
        state.guideBoardPhase = GUIDE_BOARD_PHASES.DONE;
        guideBoardRig?.setPhase?.(GUIDE_BOARD_PHASES.DONE);
      }
      if (state.financialGuaranteeActive) stageRunner.exitFinancialGuarantee();
      const gPose = getGuideBoardCameraPose(isMobile);
      camera.position.set(gPose.pos[0], gPose.pos[1], gPose.pos[2]);
      controls.target.set(gPose.look[0], gPose.look[1], gPose.look[2]);
      camera.lookAt(controls.target);
      stageRunner.openFinancialGuarantee({ startAtFloor: 1, instantReady: true });
    },
    triggerScenario2: () => stageRunner.triggerFinancialScenario2(),
    setQualityPreset: (preset, emergencyScale = false) => {
      qualityRegulator.setPreset(preset, emergencyScale);
      return applyQualityPreset(preset, { emergencyScale });
    },
    getQualityPreset: () => getQualityPreset(),
    openMainSceneInstant: () => {
      if (state.financialGuaranteeActive) stageRunner.exitFinancialGuarantee();
      if (state.guideBoardActive) stageRunner.closeGuideBoard?.();
      state.hasPlayedStartupIntro = true;
      state.introZoomSettled = true;
      stageRunner.enterStage(STAGES.INTRO, null);
    },
    getRenderInfo: () => ({
      calls: sceneStats.calls,
      triangles: sceneStats.triangles,
      dpr: sceneStats.dpr,
      preset: sceneStats.preset || initialQualityCfg.preset,
      tierLabel: sceneStats.tierLabel || deviceProfile.label,
      isSoftwareGl,
      rendererName: gpuInfo.rendererName || '',
    }),
  };
}

// Звуковой граф собирается сразу на этапе инициализации (без создания AudioContext посреди анимации)
sfx.prebuild?.();

const sharedWarmedTextures = new WeakSet();
// Прогреваем ВСЕ ключевые контуры сцен, шейдеры и текстуры до первого кадра,
// чтобы на переходах logo_prelude → intro → contract_drop → scan → transfer → beam не было фризов компиляции D3D11/ANGLE.
const startupWarmRoots = [
  spaceData.spaceGroup,
  spaceData.coordGridMesh,
  camera,
  logoBalanceRig.logoGroup,
  cubeRig.cubeGroup,
  aiRig.aiRootGroup,
  roboMenuRig.root,
  retroTimerRig.root,
  guideBoardRig.root,
  guideBoardRig.gantryGroup,
  guideReturnPillarRig.root,
  financialSeedRig.root,
  financialRoomRig.root,
  financialCourtroomRig.root,
  assistantRig.assistantGroup,
  assistantRig.callGroup,
  assistantRig.dockTransferGroup,
  contractRig.contractPivot,
  contractRig.portalDigitizeGroup,
  contractRig.flipSheetGroup,
  contractRig.archivedSheetGroup,
  contractRig.disintegrateCloud,
  riskRig.briefProjGroup,
  riskRig.riskProjGroup,
  riskRig.agentScanBeam,
  riskRig.absorbRays,
  riskRig.absorbRing,
  riskRig.absorbOrbsInst,
  riskRig.transferStreamsMesh,
  riskRig.transferCargoGroup,
  polarRelayRig.polarBeamGroup,
  polarRelayRig.polarForwardGroup,
  polarRelayRig.lawyerWindow?.group,
  ...logoPreludeRig.warmRoots,
];

const startupExtraTextures = [
  ...(contractRig.warmupTextures || []),
  ...(financialRoomRig.warmupTextures || []),
  ...(financialCourtroomRig.warmupTextures || []),
];
const textureWarmTasks = [];
const sceneWarmup = createSceneWarmup({
  renderer,
  scene,
  camera,
  direct: () => !isUsingComposer(),
  skipRoots: startupWarmRoots,
  warmedTexSet: sharedWarmedTextures,
  extraTasks: textureWarmTasks,
  onLog: perfProbe.enabled ? (msg) => perfProbe.log(msg) : null,
});

let lastFrameTime = performance.now();
let startTimestamp = lastFrameTime;
let fpsFrameCount = 0;
let fpsWindowStart = lastFrameTime;
let currentFps = 60;
let perfPushAccum = 0;
let qualityWindowStartMs = lastFrameTime;
let qualityWindowFrames = 0;
let qualityWindowMaxMs = 0;
let qualityWindowCameraMoved = false;

// On-demand / idle-троттлинг рендера (решение D4):
// 1) Пропуск только прохода рендера (обновление логики продолжается), когда холст закрыт (#iris-overlay или финальный экран).
// 2) Половинная частота (~30 Гц) при простое >= 2 с ТОЛЬКО на пресете 'low' (на medium/high — полная частота);
//    окна простоя помечаются fpsWindowTainted = true, чтобы троттлинг никогда не вызывал ложное понижение пресета.
let lastUserActivityMs = lastFrameTime;
let lastIdleRenderMs = 0;
let lastFrameRenderedGl = false;
let prevCamX = camera.position.x;
let prevCamY = camera.position.y;
let prevCamZ = camera.position.z;
let prevTgtX = controls.target.x;
let prevTgtY = controls.target.y;
let prevTgtZ = controls.target.z;
const markUserActivity = () => { lastUserActivityMs = performance.now(); };
window.addEventListener('pointermove', markUserActivity, { passive: true });
window.addEventListener('pointerdown', markUserActivity, { passive: true });
window.addEventListener('wheel', markUserActivity, { passive: true });
window.addEventListener('keydown', markUserActivity, { passive: true });
window.addEventListener('touchstart', markUserActivity, { passive: true });
controls.addEventListener('change', markUserActivity);

// Страж FPS не учитывает окна замера, в которые попал прогрев сцены, подмена HDRI, простой или смена стадии/листа:
// разовый лаг перехода не переключает пресет; работает двусторонний гистерезис low / medium / high с cooldown 6 с и антидребезгом 30 с.
const FPS_GUARD_HOLD_MS = 1000;
const QUALITY_WINDOW_MS = 1000;
// Если прогрев по какой-то причине не завершился, страж всё равно включается через это время
const WARMUP_GUARD_MAX_SEC = 24;
let fpsGuardHoldUntilMs = 0;
let lastGuardStage = state.stage;
let lastGuardPage = state.pageIndex;
let lastGuardFinPhase = state.financialGuaranteePhase;

function isCanvasOccludedOrHidden() {
  if (document.hidden) return true;
  if (state.stage === STAGES.LOGO_REVEAL && state.stageTimer > 1.25 && finalLogoScreen) {
    return true;
  }
  if (irisOverlay) {
    const irisOpacity = parseFloat(irisOverlay.style.opacity || '0');
    if (Number.isFinite(irisOpacity) && irisOpacity >= 0.995) {
      return true;
    }
  }
  return false;
}

function didCameraPoseChange() {
  const eps = 1e-4;
  const changed = (
    Math.abs(camera.position.x - prevCamX) > eps ||
    Math.abs(camera.position.y - prevCamY) > eps ||
    Math.abs(camera.position.z - prevCamZ) > eps ||
    Math.abs(controls.target.x - prevTgtX) > eps ||
    Math.abs(controls.target.y - prevTgtY) > eps ||
    Math.abs(controls.target.z - prevTgtZ) > eps
  );
  prevCamX = camera.position.x;
  prevCamY = camera.position.y;
  prevCamZ = camera.position.z;
  prevTgtX = controls.target.x;
  prevTgtY = controls.target.y;
  prevTgtZ = controls.target.z;
  return changed;
}

function runFrame(now) {
  lastFrameRenderedGl = false;
  const nowMs = typeof now === 'number' ? now : performance.now();
  const maxDt = isSoftwareGl ? 0.65 : 0.05;
  const rawDtSec = Math.max(0.0001, (nowMs - lastFrameTime) / 1000);
  const frameMs = rawDtSec * 1000;
  const dt = Math.min(rawDtSec, maxDt);
  lastFrameTime = nowMs;
  const elapsedSec = (nowMs - startTimestamp) * 0.001;

  // Скрытая вкладка: полностью пропускаем работу и помечаем окно стража
  if (document.hidden) {
    fpsWindowTainted = true;
    return;
  }

  const cameraChanged = didCameraPoseChange();
  if (cameraChanged) {
    lastUserActivityMs = nowMs;
    qualityWindowCameraMoved = true;
  }

  const calmStateAllowed = stageRunner.isIdleThrottleAllowed();
  const activePresetId = sceneStats.preset || initialQualityCfg.preset;
  const skipForIdle = shouldThrottleIdleFrame({
    preset: activePresetId,
    debugPerfEnabled,
    warmupDone: sceneWarmup.done,
    calmStateAllowed,
    userInteracting: state.userInteracting,
    cameraChanged,
    idleElapsedMs: nowMs - lastUserActivityMs,
    sinceLastRenderMs: nowMs - lastIdleRenderMs,
  });
  if (skipForIdle) {
    // Окно с троттлингом простоя помечается загрязнённым, чтобы не вызывать ложное понижение пресета качества
    fpsWindowTainted = true;
    return;
  }
  lastIdleRenderMs = nowMs;

  if (nowMs < fpsGuardHoldUntilMs || (!sceneWarmup.done && elapsedSec < WARMUP_GUARD_MAX_SEC)) {
    fpsWindowTainted = true;
  }

  fpsFrameCount++;
  qualityWindowFrames++;
  if (frameMs > qualityWindowMaxMs) qualityWindowMaxMs = frameMs;

  const fpsSpan = nowMs - fpsWindowStart;
  if (fpsSpan >= 500) {
    currentFps = (fpsFrameCount * 1000) / fpsSpan;
    fpsFrameCount = 0;
    fpsWindowStart = nowMs;
  }

  // Двусторонний гистерезис качества (low / medium / high) по 1-секундным окнам:
  // понижение — после серии устойчивых просадок (2 окна при движении камеры / 3 в покое), cooldown 6 с, антидребезг 30 с;
  // повышение — после >= 14 с стабильной работы в спокойный момент.
  const qualitySpan = nowMs - qualityWindowStartMs;
  if (qualitySpan >= QUALITY_WINDOW_MS) {
    const avgWindowFrameMs = qualityWindowFrames > 0 ? qualitySpan / qualityWindowFrames : 16.6;
    const maxWindowFrameMs = qualityWindowMaxMs;
    const movedInWindow = qualityWindowCameraMoved;
    qualityWindowStartMs = nowMs;
    qualityWindowFrames = 0;
    qualityWindowMaxMs = 0;
    qualityWindowCameraMoved = false;

    const guardSample = shouldSampleFpsGuard({ elapsedSec, hidden: document.hidden, windowTainted: fpsWindowTainted });
    fpsWindowTainted = false;
    const res = qualityRegulator.evaluateWindow({
      avgFrameMs: avgWindowFrameMs,
      maxFrameMs: maxWindowFrameMs,
      windowMs: qualitySpan,
      canSample: guardSample && !isSoftwareGl,
      cameraMoving: movedInWindow,
      canStepUp: calmStateAllowed,
    });
    if (res.changed) {
      applyQualityPreset(res.preset, { emergencyScale: res.emergencyScale });
      fpsWindowTainted = true;
      if (perfProbe.enabled) {
        perfProbe.log(`quality hysteresis -> ${res.preset} (emergencyScale=${res.emergencyScale}, reason=${res.reason})`);
      }
    }
  }

  const stageBeforeUpdate = state.stage;
  const updateStartMs = perfProbe.enabled ? performance.now() : 0;
  stageRunner.update(dt, elapsedSec);
  // Автоматические переходы стадий происходят внутри update() и раньше в ?debug=perf не попадали.
  // Для них sync = время всего update() в кадре перехода.
  if (perfProbe.enabled && state.stage !== stageBeforeUpdate) {
    perfProbe.markEnterStage(`${state.stage} [авто]`, performance.now() - updateStartMs);
  }
  if (
    state.stage !== lastGuardStage ||
    state.pageIndex !== lastGuardPage ||
    state.financialGuaranteePhase !== lastGuardFinPhase
  ) {
    lastGuardStage = state.stage;
    lastGuardPage = state.pageIndex;
    lastGuardFinPhase = state.financialGuaranteePhase;
    fpsGuardHoldUntilMs = nowMs + FPS_GUARD_HOLD_MS;
    fpsWindowTainted = true;
  }

  // Фоновый прогрев оставшихся стадий запускается строго после окончания LOGO_PRELUDE и стартового облёта INTRO,
  // чтобы ни одна компиляция или загрузка текстуры не дёргала кадры заставки и спирального облёта.
  if (!sceneWarmup.done && shouldRunBackgroundWarmup({
    stage: state.stage,
    stageTimer: state.stageTimer,
    hasPlayedStartupIntro: state.hasPlayedStartupIntro,
  })) {
    sceneWarmup.step();
  }

  // Если холст полностью закрыт (#iris-overlay непрозрачен или открыт финальный экран):
  // обновление логики уже выполнено выше, пропускаем только тяжёлый проход рендера!
  if (isCanvasOccludedOrHidden()) {
    fpsWindowTainted = true;
    return;
  }

  renderFrame(state.stage, spaceData.isWarpActive(), elapsedSec);
  updateCallLabel(camera, window.innerWidth, window.innerHeight, 'Вызвать ИИ');
  updateGuideLabel(camera, window.innerWidth, window.innerHeight, guideReturnPillarRig.getButtonLabel());
  lastFrameRenderedGl = true;
  perfProbe.onFrame(rawDtSec * 1000);
  debugReporter.onFrame(rawDtSec * 1000, currentFps);

  perfPushAccum += rawDtSec;
  if (perfPushAccum >= 0.25) {
    perfPushAccum = 0;
    hud.updatePerfStats({
      fps: currentFps,
      calls: sceneStats.calls,
      triangles: sceneStats.triangles,
      dpr: sceneStats.dpr,
      tierLabel: sceneStats.tierLabel || deviceProfile.label,
    });
  }
}

function scheduleNextTick() {
  if (isSoftwareGl && lastFrameRenderedGl) {
    afterDraw(() => tick(performance.now()));
  } else {
    requestAnimationFrame(tick);
  }
}

// Исключение внутри кадра раньше обрывало цепочку requestAnimationFrame: сцена «застывала» навсегда,
// а кнопки продолжали издавать звуки (обработчики кликов живут отдельно от цикла кадров).
// Теперь следующий кадр планируется всегда, а ошибка уходит в console.error (при ?debug=perf — в debug.log со стеком).
const TICK_ERROR_REPEAT_MS = 2000;
let lastTickErrorKey = '';
let lastTickErrorAtMs = -Infinity;
function tick(now) {
  try {
    runFrame(now);
  } catch (err) {
    const key = String(err?.message || err);
    const t = performance.now();
    if (key !== lastTickErrorKey || t - lastTickErrorAtMs >= TICK_ERROR_REPEAT_MS) {
      lastTickErrorKey = key;
      lastTickErrorAtMs = t;
      console.error(`SECUDEX: ошибка в кадре анимации на стадии ${state.stage} (цикл продолжает работу):`, err);
    }
  } finally {
    scheduleNextTick();
  }
}

// До запуска таймера анимации выставляем стартовую позу t=0 (открытый портал), параллельно компилируем
// стартовый контур (LOGO_PRELUDE + INTRO), отрисовываем начальный кадр и дожидаемся готовности GPU.
if (irisOverlay && state.stage === STAGES.LOGO_PRELUDE) {
  irisOverlay.style.opacity = '0';
}
stageRunner.update(0, 0);

const bootWarmStartMs = performance.now();
prewarmStartupRoots({
  renderer,
  scene,
  camera,
  roots: startupWarmRoots,
  extraTextures: startupExtraTextures,
  forComposer: isUsingComposer(),
  direct: !isUsingComposer(),
  warmedTexSet: sharedWarmedTextures,
  timeoutMs: 4200,
})
  .then(() => {
    renderFrame(state.stage, spaceData.isWarpActive(), 0);
    return waitForGpuIdle(renderer, 1800);
  })
  .finally(() => {
    if (perfProbe.enabled) {
      perfProbe.log(`startup prewarm ready in ${(performance.now() - bootWarmStartMs).toFixed(0)}ms`);
    }
    lastFrameTime = performance.now();
    startTimestamp = lastFrameTime;
    fpsWindowStart = lastFrameTime;
    fpsFrameCount = 0;
    scheduleNextTick();
  });
