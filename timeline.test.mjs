import test from 'node:test';
import assert from 'node:assert/strict';
import {
  STAGES,
  STAGE_DURATIONS,
  INTRO_TIME_SCALE,
  CONTRACT_PAGES,
  CAMERA_LIMITS,
  LOGO_PRELUDE_AUDIO_URL,
  ASSISTANT_GREET_AUDIO_URL,
  ASSISTANT_GREET_TEXT,
  AUDIO_TRACKS,
  getPageDuration,
  clampOrbitAngles,
  getNextUserAction,
  getStageHintText,
  getSlideGroup,
  shouldPlayStartupIntro,
  shouldShowHudOverlays,
  getLogoPreludeState,
  getLogoPreludeLayout,
  CONTRACT_TUNNEL_START_Z,
  CONTRACT_PORTAL_Z,
  CONTRACT_TARGET_Z,
  getContractDropState,
  getBriefProjectionState,
  getPolarAscentCameraState,
  getContinuousPolarRelayState,
  computeDataStreamPoint,
  computeCinemaOptics,
  getPagePairIndices,
  getStorageTelemetry,
  getRulerStepStates,
  DEVICE_TIERS,
  detectDeviceTier,
  getDeviceProfile,
  resolveRenderDpr,
  MIN_RENDER_DPR,
  getTransferRiskCardState,
  getRiskProjectionCameraState,
  computeSpaceFlightMotion,
  getContractBalanceState,
  computeChamferOctagonProfile,
  getAtlasBandOffsetV,
  shouldSampleFpsGuard,
  shouldRunBackgroundWarmup,
  shouldShowAssistantCallButton,
  enforceSecudexObstacleClearance,
  stepAssistantPositionAroundObstacles,
  computeAssistantStageBehavior,
  computeAssistantFlightPose,
  computeAssistantMixerBarHeight,
  computeAssistantEyeGaze,
  computeAssistantBlinkOpenness,
  ASSISTANT_CLICK_LOOK_DURATION_SEC,
  ASSISTANT_ACTION_BUTTON_GLANCE_SEC,
  isAssistantActionStage,
  RETRO_TIMER_SCAN_SECONDS,
  RETRO_TIMER_FLAGSHIP_SECONDS,
  RETRO_TIMER_WINDUP_SEC,
  formatRetroTimerClock,
  shouldShowRetroTimer,
  computeRetroTimerState,
  GUIDE_BOARD_PHASES,
  GUIDE_ASSISTANT_ARRIVE_SEC,
  isGuideBoardBlockingPlatformUi,
  getGuideBoardCameraPose,
  computeGuideBoardTransform,
  shouldShowGuideReturnPillar,
  FINANCIAL_GUARANTEE_PHASES,
  FINANCIAL_GUARANTEE_FLOOR_Y,
  FINANCIAL_TURN_SEC,
  FINANCIAL_FLIGHT_END_SEC,
  FINANCIAL_DESCEND_END_SEC,
  FINANCIAL_FOLD_END_SEC,
  FINANCIAL_SEED_WARMUP_SEC,
  FINANCIAL_WARMUP_END_SEC,
  FINANCIAL_ROOM_BUILD_SEC,
  FINANCIAL_ROOM_BUILD_END_SEC,
  FINANCIAL_FLOOR2_BASE_Y,
  FINANCIAL_LIFT_TOP_Y,
  FINANCIAL_SCENARIO1_DOORS_SEC,
  FINANCIAL_SCENARIO1_DURATION_SEC,
  FINANCIAL_SCENARIO2_LIFT_SEC,
  FINANCIAL_SCENARIO2_CUT_SEC,
  FINANCIAL_SCENARIO2_DURATION_SEC,
  createSessionActionLog,
  formatSessionActionLog,
  computeFinancialGuaranteeSceneAnchor,
  computeFinancialGuaranteeState,
  computeFinancialScenario1State,
  computeFinancialScenario1CameraPose,
  computeFinancialScenario2State,
  computeFinancialScenario2CameraPose,
  computeFinancialFloor1CameraPose,
  computeFinancialFloor2CameraPose,
  ASSISTANT_SYSTEM_INSTRUCTION_PRESET,
  ASSISTANT_ARRIVAL_GREETINGS,
  ASSISTANT_SECTION_FINANCIAL_GUARANTEE,
  ASSISTANT_SECTION_HOW_ANALYSIS_WORKS,
  ASSISTANT_SECTION_LAWYER_PARTICIPATION,
  ASSISTANT_GUIDE_SECTIONS,
  ASSISTANT_DISMISS_TOOL_NAME,
  SECUDEX_VERIFICATION_GUARANTEE_INFO,
  GEMINI_LIVE_DEFAULT_MODEL,
  sanitizeGeminiApiKey,
  buildGeminiLiveWsUrl,
  describeAssistantSceneEnvironment,
  buildAssistantSystemInstruction,
  buildAssistantPhantomGreetingPrompt,
  buildGuideButtonReactionPrompt,
  buildAssistantResumeDialoguePrompt,
  buildFinancialScenario1Prompt,
  buildFinancialScenario2Prompt,
  buildGeminiLiveClientTurnMessage,
  buildGeminiLiveSetupMessage,
  pickRandomArrivalGreeting,
  isAssistantDismissVoiceCommand,
  shouldRolloverLiveContext,
  compressConversationHistory,
} from './timeline.js';
import { clampMiniPlatePosition } from './src/ui/assistantMiniPlateController.js';
import { createDebugReporter } from './src/core/debugReporter.js';
import {
  buildChangeContextEntry,
  diffFileSnapshots,
  isDebugPerfQuery,
  parseDiffHunkContexts,
  parseNumstat,
  trimDebugLogLines,
} from './src/core/debugChangeContext.js';
import os from 'node:os';
import path from 'node:path';
import {
  createGeminiLiveClient,
  float32ToPcm16Base64,
  pcm16Base64ToFloat32,
  parsePcmSampleRate,
  parseGeminiLiveServerMessage,
} from './src/audio/geminiLiveClient.js';
import fs from 'node:fs/promises';

function makeDebugReporterHarness(stageRef) {
  const sent = [];
  const handlers = {};
  const consoleCalls = [];
  const clock = { t: 0 };
  const win = {
    addEventListener: (type, fn) => { handlers[type] = fn; },
    removeEventListener: (type) => { delete handlers[type]; },
    document: { hidden: false },
    console: { error: (...args) => { consoleCalls.push(args); } },
  };
  const originalConsoleError = win.console.error;
  const nav = { sendBeacon: (url, body) => { sent.push({ url, ...JSON.parse(body) }); return true; } };
  const reporter = createDebugReporter({
    enabled: true, win, nav, now: () => clock.t, getStage: () => stageRef.stage,
  });
  return { sent, handlers, consoleCalls, clock, win, originalConsoleError, reporter };
}

test('page scan duration accelerates progressively across pages', () => {
  const d0 = getPageDuration(0);
  const d1 = getPageDuration(1);
  const d2 = getPageDuration(2);
  const d3 = getPageDuration(3);
  const d4 = getPageDuration(4);
  assert.ok(d0 > d1 && d1 > d2 && d2 > d3 && d3 > d4);
  assert.ok(d0 >= 4.0, 'extended scan duration gives ample time for flip and disintegration');
  assert.equal(CONTRACT_PAGES.length, 5);
  assert.ok(CONTRACT_PAGES.some(p => /поставк/i.test(p.riskText) || /поставк/i.test(p.header)));
  assert.ok(CONTRACT_PAGES.some(p => /650\s*000/.test(p.riskText)));
});

test('beam ascent duration is 2.5 seconds as requested', () => {
  assert.equal(STAGE_DURATIONS.beam_ascent, 2.5);
});

test('free camera orbit allows full 360 horizontal and unrestricted vertical rotation outside animations', () => {
  assert.equal(CAMERA_LIMITS.minAzimuthAngle, -Infinity);
  assert.equal(CAMERA_LIMITS.maxAzimuthAngle, Infinity);
  const fullSpin = clampOrbitAngles(Math.PI * 2.5, 0.15);
  assert.equal(fullSpin.azimuth, Math.PI * 2.5);
  assert.equal(fullSpin.polar, 0.15);

  const behind = clampOrbitAngles(-Math.PI, 2.6);
  assert.equal(behind.azimuth, -Math.PI);
  assert.equal(behind.polar, 2.6);
});

test('button actions and stage hints map cleanly across stages without stale intro text', () => {
  assert.equal(getNextUserAction(STAGES.INTRO)?.action, 'start_scan');
  assert.equal(getNextUserAction(STAGES.SCAN_PAUSED)?.action, 'start_transfer');
  assert.equal(getNextUserAction(STAGES.LOGO_REVEAL)?.action, 'restart');
  assert.equal(getNextUserAction(STAGES.CONTRACT_DROP), null);
  assert.equal(getNextUserAction(STAGES.CONTRACT_BRIEF), null);
  assert.equal(getNextUserAction(STAGES.SCAN), null);
  assert.equal(getSlideGroup(STAGES.CONTRACT_DROP), 'slide-1');
  assert.equal(getSlideGroup(STAGES.CONTRACT_BRIEF), 'slide-1');
  assert.equal(getSlideGroup(STAGES.BEAM_ASCENT), 'slide-3');

  assert.notEqual(getStageHintText(STAGES.WINDOW_FOCUS), getStageHintText(STAGES.INTRO));
  assert.ok(/юрист/i.test(getStageHintText(STAGES.BEAM_ASCENT)));
  assert.ok(/поставк/i.test(getStageHintText(STAGES.SCAN_PAUSED)));
});

test('startup quadcopter and zoom intro only plays once on initial launch', () => {
  assert.equal(shouldPlayStartupIntro(false, STAGES.INTRO), true);
  assert.equal(shouldPlayStartupIntro(true, STAGES.INTRO), false);
  assert.equal(shouldPlayStartupIntro(false, STAGES.SCAN), false);
});

test('HUD stays hidden until initial startup intro completes', () => {
  assert.equal(shouldShowHudOverlays(false, STAGES.LOGO_PRELUDE, 1.5, 6.2), false);
  assert.equal(shouldShowHudOverlays(false, STAGES.INTRO, 2.0, 6.2), false);
  assert.equal(shouldShowHudOverlays(false, STAGES.INTRO, 6.2, 6.2), true);
  assert.equal(shouldShowHudOverlays(true, STAGES.INTRO, 1.0, 6.2), true);
  assert.equal(shouldShowHudOverlays(false, STAGES.CONTRACT_DROP, 0.5, 6.2), true);
});

test('getLogoPreludeState: starts at open portal frame, flies to SECUDEX platform center, smoothly joins INTRO without extra splash phases', () => {
  assert.equal(LOGO_PRELUDE_AUDIO_URL, '/audio.mp3');
  const dur = STAGE_DURATIONS.logo_prelude;
  assert.equal(dur, 5.4);
  const L = getLogoPreludeLayout(false);
  const st = (t, mob = false) => getLogoPreludeState(t, mob, dur, {});
  const camAt = (s) => [s.camX, s.camY, s.camZ];
  const dist = (a, b) => Math.hypot(a[0] - b[0], a[1] - b[1], a[2] - b[2]);
  const angleTo = (s, p) => {
    const f = [s.lookX - s.camX, s.lookY - s.camY, s.lookZ - s.camZ];
    const d = [p.x - s.camX, p.y - s.camY, p.z - s.camZ];
    const dot = f[0] * d[0] + f[1] * d[1] + f[2] * d[2];
    return Math.acos(Math.min(1, dot / Math.hypot(...f) / Math.hypot(...d))) * 180 / Math.PI;
  };

  // Портал далеко и выше платформы; его ось проходит через платформу
  assert.ok(L.center.y > 20 && Math.hypot(L.center.x, L.center.z) > 60, 'portal stands far away and high');

  // Старт (t = 0): портал уже полностью раскрыт, вуали нет, камера прямо перед прорывом смотрит на платформу
  const start = st(0);
  assert.equal(start.darkAlpha, 0, 'no black veil on start');
  assert.ok(Math.abs(start.camSide - L.hoverDist) < 1e-6, 'camera starts directly at the open portal frame');
  assert.ok(angleTo(start, L.target) < 0.5, 'camera aims straight through the open portal at platform center');
  assert.equal(start.open, 1);
  assert.equal(start.curl, 1);
  assert.equal(start.portalVisible, true);
  assert.equal(start.logoAlpha, 0);
  assert.equal(start.flash, 0);
  assert.equal(start.upY, 1, 'no roll');
  for (const c of start.comets) assert.equal(c.alpha, 0, 'no stars or scanners');

  // Пролёт сквозь портал к платформе: сторона меняется, взгляд держит платформу
  const through = st(2.6);
  assert.ok(through.camSide < 0, 'camera has flown through the rift');
  assert.ok(angleTo(through, L.target) < 2, 'platform ahead during the flight');
  assert.equal(through.logoAlpha, 0, 'no logo in rift');
  assert.equal(through.flash, 0, 'no flash');

  // Аудио за 3 с до конца
  assert.equal(st(dur - 3.05).shouldTriggerAudio, false);
  assert.equal(st(dur - 2.95).shouldTriggerAudio, true);

  // Конец заставки — ровно стартовая поза облёта INTRO, портал скрыт, туман восстановлен
  const end = st(dur);
  assert.equal(end.flash, 0);
  assert.equal(end.portalVisible, false);
  assert.equal(end.fogScale, 1, 'scene fog restored for the flyaround');
  assert.ok(Math.abs(end.camX - Math.sin(1.25) * 14.4) < 1e-6);
  assert.ok(Math.abs(end.camY - 13.4) < 1e-6);
  assert.ok(Math.abs(end.camZ - Math.cos(1.25) * 14.4) < 1e-6);
  assert.ok(Math.abs(end.lookY - 3.45) < 1e-6);
  assert.ok(Math.abs(end.lookZ - (-0.2)) < 1e-6);
  assert.ok(Math.abs(end.upY - 1) < 1e-9);
  assert.equal(end.fov, 48);
  const endMob = st(dur, true);
  assert.ok(Math.abs(endMob.camX - Math.sin(1.25) * 16.8) < 1e-6);

  // Непрерывность без рывков на всём пролёте и при стыковке с INTRO
  for (const mob of [false, true]) {
    let prev = st(0, mob);
    for (let i = 1; i <= Math.round(dur * 60); i++) {
      const s = st(i / 60, mob);
      const jump = dist(camAt(s), camAt(prev));
      assert.ok(jump < 1.2, `camera jump ${jump.toFixed(3)} at ${(i / 60).toFixed(3)}s`);
      assert.equal(s.flash, 0);
      assert.equal(s.logoAlpha, 0);
      prev = s;
    }
  }

  // 3D-логотип над кубом в заставке стоит как в облёте
  const bal = getContractBalanceState(STAGES.LOGO_PRELUDE, 0, 0, 0, 3.0);
  assert.equal(bal.mode, 'logo');
  assert.equal(bal.logoScale, 1);
});

test('INTRO flyaround is slowed down by INTRO_TIME_SCALE', () => {
  assert.equal(INTRO_TIME_SCALE, 1.2);
  assert.ok(Math.abs(STAGE_DURATIONS.intro - 6.2 * INTRO_TIME_SCALE) < 1e-9);
});

test('getContractDropState brings contract frontally from rear tunnel through main portal window and digitizes smoothly without flagship laser', () => {
  const start = getContractDropState(0.0);
  assert.equal(start.posY, 0.1);
  assert.equal(start.posZ, CONTRACT_TUNNEL_START_Z);
  assert.equal(start.spinY, 0);
  assert.equal(start.beamOpacity, 0, 'flagship laser beam is disabled');
  assert.equal(start.capsuleOpacity, 0, 'flagship drop capsule is disabled');
  assert.equal(start.contractReveal, 1);

  const midTunnel = getContractDropState(0.28);
  assert.ok(midTunnel.posZ > start.posZ && midTunnel.posZ < CONTRACT_PORTAL_Z, 'glides forward inside rear tunnel toward main window');
  assert.equal(midTunnel.beamOpacity, 0);

  const portalPass = getContractDropState(0.60);
  assert.ok(Math.abs(portalPass.posZ - CONTRACT_PORTAL_Z) < 0.8, 'passes smoothly through main portal window plane');
  assert.ok(portalPass.portalEnergy > 0.75, 'main window energizes during contract passage');
  assert.ok(portalPass.digitizeIntensity > 0.7, 'digitization sweep is active across the window');
  assert.ok(portalPass.digitizeProgress > 0.15 && portalPass.digitizeProgress < 0.9);

  const end = getContractDropState(1.0);
  assert.equal(end.posY, 0.1);
  assert.equal(end.posZ, CONTRACT_TARGET_Z);
  assert.equal(end.scale, 1);
  assert.equal(end.contractReveal, 1);
  assert.equal(end.beamOpacity, 0);
  assert.equal(end.capsuleOpacity, 0);
  assert.equal(end.portalEnergy, 0);
  assert.equal(end.digitizeProgress, 1);
  assert.equal(end.digitizeIntensity, 0);
});

test('getBriefProjectionState advances projection toward camera frontally and reveals 3 lines sequentially', () => {
  const early = getBriefProjectionState(0.10, false);
  assert.ok(early.posZ < 6.5);

  const mid = getBriefProjectionState(0.46, false);
  assert.equal(mid.lines[0].alpha, 1);
  assert.ok(mid.lines[1].alpha > 0.4);
  assert.equal(mid.lines[2].alpha, 0);
  assert.ok(mid.posZ > 7.5, 'projection moves closer to user camera for easy reading');
  assert.ok(mid.posX > 1.0 && mid.posX < 2.6, 'projection stays slightly right of cube center');

  const full = getBriefProjectionState(0.80, false);
  assert.equal(full.lines[0].alpha, 1);
  assert.equal(full.lines[1].alpha, 1);
  assert.equal(full.lines[2].alpha, 1);
  assert.equal(full.lines[2].slideY, 0);
});

test('getPolarAscentCameraState tracks beam vertically from front and pans synchronously toward distant lawyer window', () => {
  const a = getPolarAscentCameraState(0.1, false);
  const b = getPolarAscentCameraState(0.65, false);
  const c = getPolarAscentCameraState(1.0, false);
  assert.equal(a.camZ, b.camZ);
  assert.equal(b.camZ, c.camZ);
  assert.ok(a.camZ > 12, 'camera remains well in front of the vertical beam at z = -1.3');
  assert.ok(a.camY < b.camY && b.camY < c.camY);
  assert.equal(c.camY, 138);
  assert.equal(a.lookZ, -1.3);
  assert.ok(b.lookZ < -10, 'camera begins looking toward distant lawyer window synchronously during ascent');
  assert.equal(c.lookZ, -142);
  assert.equal(c.forwardBeamProgress, 1);
  assert.equal(c.windowReveal, 1);
});

test('computeDataStreamPoint smoothly updates x, y, z within radial bounds', () => {
  const radius = 2.55;
  const outA = { x: 0, y: 0, z: 0 };
  const outB = { x: 0, y: 0, z: 0 };
  computeDataStreamPoint(radius, 1.2, 0.8, 0.655, 0, 1, outA);
  computeDataStreamPoint(radius, 1.2, 0.8, 0.655, 0.5, 1, outB);

  const distA = Math.hypot(outA.x, outA.y, outA.z);
  const distB = Math.hypot(outB.x, outB.y, outB.z);
  assert.ok(distA >= radius * 0.55 && distA <= radius * 0.75);
  assert.ok(distB >= radius * 0.55 && distB <= radius * 0.75);
  assert.notEqual(outA.x, outB.x);
  assert.notEqual(outA.y, outB.y);
  assert.notEqual(outA.z, outB.z);
});

test('computeCinemaOptics keeps contract and near AI spheres razor-sharp without blur or glare', () => {
  const scanOpt = computeCinemaOptics(STAGES.SCAN, 18.5, false);
  assert.equal(scanOpt.focus, 18.5);
  assert.equal(scanOpt.aperture, 0);
  assert.equal(scanOpt.chromaAmount, 0);
  assert.ok(scanOpt.bloomStrength >= 0.12 && scanOpt.bloomStrength <= 0.28);

  const focusOpt = computeCinemaOptics(STAGES.WINDOW_FOCUS, 18, false);
  assert.equal(focusOpt.aperture, 0, 'lawyer window focus must stay crisp with zero DOF blur');

  const warpOpt = computeCinemaOptics(STAGES.WINDOW_RUSH, 120, true);
  assert.equal(warpOpt.focus, 120);
  assert.equal(warpOpt.aperture, 0);
  assert.ok(warpOpt.chromaAmount > scanOpt.chromaAmount);

  const endOpt = computeCinemaOptics(STAGES.LOGO_REVEAL, 10, false);
  assert.equal(endOpt.aperture, 0);
});

test('getContinuousPolarRelayState smoothly bridges BEAM_ASCENT -> WINDOW_FOCUS -> WINDOW_RUSH with C1 continuity', () => {
  const ascentEnd = getContinuousPolarRelayState(STAGES.BEAM_ASCENT, STAGE_DURATIONS.beam_ascent, false);
  const focusStart = getContinuousPolarRelayState(STAGES.WINDOW_FOCUS, 0, false);
  assert.ok(Math.abs(ascentEnd.camY - focusStart.camY) < 0.05);
  assert.ok(Math.abs(ascentEnd.camZ - focusStart.camZ) < 0.05);
  assert.ok(Math.abs(ascentEnd.lookZ - focusStart.lookZ) < 0.05);

  const focusEnd = getContinuousPolarRelayState(STAGES.WINDOW_FOCUS, STAGE_DURATIONS.window_focus, false);
  const rushStart = getContinuousPolarRelayState(STAGES.WINDOW_RUSH, 0, false);
  assert.ok(Math.abs(focusEnd.camY - rushStart.camY) < 0.05);
  assert.ok(Math.abs(focusEnd.camZ - rushStart.camZ) < 0.05);
  assert.ok(Math.abs(focusEnd.fov - rushStart.fov) < 0.05);

  const rushEnd = getContinuousPolarRelayState(STAGES.WINDOW_RUSH, STAGE_DURATIONS.window_rush, false);
  assert.ok(rushEnd.camZ < -120, 'camera rushes all the way into the lawyer portal');
  assert.ok(rushEnd.fov > focusStart.fov, 'FOV smoothly widens into warp');
});

test('getPagePairIndices pre-selects next page beneath current sheet and marks final page cleanly', () => {
  assert.deepEqual(getPagePairIndices(0, 5), { currentIdx: 0, nextIdx: 1, hasNext: true });
  assert.deepEqual(getPagePairIndices(3, 5), { currentIdx: 3, nextIdx: 4, hasNext: true });
  assert.deepEqual(getPagePairIndices(4, 5), { currentIdx: 4, nextIdx: 4, hasNext: false });
});

test('getStorageTelemetry computes battery percentage, IDX-S, K-RISK, and bus flow progressively', () => {
  const idle = getStorageTelemetry(0, 0);
  assert.equal(idle.chargePct, 0);
  assert.equal(idle.indexCoeff, 0);
  assert.equal(idle.riskCoeff, 0);

  const midPull = getStorageTelemetry(1, 0.5);
  assert.equal(midPull.chargePct, 30);
  assert.ok(midPull.indexCoeff > 0.3);
  assert.ok(midPull.riskCoeff > 0.2);
  assert.ok(midPull.flowMbps > 400);

  const full = getStorageTelemetry(5, 0);
  assert.equal(full.chargePct, 100);
  assert.equal(full.storedCount, 5);
  assert.equal(full.indexCoeff, 1.25);
  assert.equal(full.riskCoeff, 0.84);
});

test('getRulerStepStates marks done/active/upcoming stages and includes live risk & battery details', () => {
  const steps = getRulerStepStates(STAGES.SCAN, 2, 2);
  assert.equal(steps.length, 6);
  assert.equal(steps[0].status, 'done');
  assert.equal(steps[1].status, 'done');
  assert.equal(steps[2].status, 'active');
  assert.equal(steps[3].status, 'upcoming');
  assert.ok(steps[2].detailLines.some(l => /лист 3\/5/i.test(l)));
  assert.ok(steps[2].detailLines.some(l => /40%/.test(l)));
});

test('device tier classification distinguishes weak phone, laptop, and desktop PC with explicit override', () => {
  assert.equal(detectDeviceTier({ width: 390, height: 844, cores: 4, memoryGb: 4, coarsePointer: true }), DEVICE_TIERS.MOBILE);
  assert.equal(detectDeviceTier({ width: 1280, height: 720, cores: 4, memoryGb: 8, coarsePointer: false }), DEVICE_TIERS.LAPTOP);
  assert.equal(detectDeviceTier({ width: 1440, height: 900, cores: 8, memoryGb: 8, coarsePointer: false }), DEVICE_TIERS.PC);
  assert.equal(detectDeviceTier({ width: 1440, height: 900, cores: 8, memoryGb: 8, forcedTier: 'mobile' }), DEVICE_TIERS.MOBILE);

  const pc = getDeviceProfile({ width: 1440, height: 900, cores: 8, memoryGb: 8 });
  const mob = getDeviceProfile({ width: 390, height: 844, cores: 4, memoryGb: 4, coarsePointer: true });
  assert.ok(pc.starCount > mob.starCount);
  assert.ok(pc.galaxyNebulaLayers > mob.galaxyNebulaLayers);
  assert.ok(pc.maxDpr > mob.maxDpr);
  assert.equal(mob.anamorphicStreak, false);
  assert.equal(pc.anamorphicStreak, true);
});

test('render pixelRatio never drops below 1 on any tier, antialias stays on, resolution is not used to gain FPS', () => {
  assert.equal(MIN_RENDER_DPR, 1);
  const envs = [
    { width: 390, height: 844, cores: 4, memoryGb: 4, coarsePointer: true },
    { width: 1280, height: 720, cores: 4, memoryGb: 8 },
    { width: 1920, height: 1080, cores: 12, memoryGb: 16 },
  ];
  for (const env of envs) {
    const p = getDeviceProfile(env);
    assert.ok(p.minDpr >= 1, `minDpr >= 1 for ${p.tier}`);
    assert.ok(p.maxDpr >= p.minDpr);
    assert.equal(p.antialias, true);
    assert.ok(p.msaaSamples > 0, `MSAA enabled in post-processing target for ${p.tier}`);
    assert.ok(p.geometryDetail > 0 && p.geometryDetail <= 1);
  }
  const pc = getDeviceProfile(envs[2]);
  const mob = getDeviceProfile(envs[0]);
  assert.ok(pc.geometryDetail > mob.geometryDetail, 'weaker devices lose polygons, not pixels');

  // Низкий DPR экрана (0.5, зум браузера) и любые «экономные» запросы поднимаются до 1
  assert.equal(resolveRenderDpr({ devicePixelRatio: 0.5, maxDpr: 1.25 }), 1);
  assert.equal(resolveRenderDpr({ devicePixelRatio: 1, maxDpr: 0.75 }), 1);
  assert.equal(resolveRenderDpr({ devicePixelRatio: 2, maxDpr: 0.8, minDpr: 0.5 }), 1);
  assert.equal(resolveRenderDpr({ devicePixelRatio: Number.NaN, maxDpr: 1.25 }), 1);
  assert.equal(resolveRenderDpr({ devicePixelRatio: 3, maxDpr: 1.25 }), 1.25);
  assert.equal(resolveRenderDpr({ devicePixelRatio: 1.1, maxDpr: 1.5 }), 1.1);
  assert.equal(resolveRenderDpr({ devicePixelRatio: 2, maxDpr: 1.5, isSoftwareGl: true }), 1);
});

test('computeCinemaOptics scales bloom and anamorphic flare by device profile while keeping aperture 0', () => {
  const pc = getDeviceProfile({ width: 1920, height: 1080, cores: 12, memoryGb: 16 });
  const mob = getDeviceProfile({ width: 390, height: 844, cores: 4, memoryGb: 2, coarsePointer: true });

  const pcOpt = computeCinemaOptics(STAGES.VERDICT, 15, false, pc);
  const mobOpt = computeCinemaOptics(STAGES.VERDICT, 15, false, mob);
  assert.equal(pcOpt.aperture, 0);
  assert.equal(mobOpt.aperture, 0);
  assert.ok(pcOpt.bloomStrength > mobOpt.bloomStrength);
  assert.ok(pcOpt.bloomStrength <= 0.28);
  assert.ok(pcOpt.anamorphicAmount > 0);
  assert.equal(mobOpt.anamorphicAmount, 0);
});

test('getTransferRiskCardState staggers absorbed risk projections along transfer curves cleanly', () => {
  const firstEarly = getTransferRiskCardState(0.08, 0, 5);
  const lastEarly = getTransferRiskCardState(0.08, 4, 5);
  assert.equal(firstEarly.visible, true);
  assert.equal(lastEarly.visible, false);

  const midCard = getTransferRiskCardState(0.55, 2, 5);
  assert.equal(midCard.visible, true);
  assert.ok(midCard.curveT > 0.2 && midCard.curveT < 0.9);
  assert.ok(midCard.opacity > 0.5);

  const arriving = getTransferRiskCardState(0.90, 4, 5);
  assert.equal(arriving.visible, true);
  assert.ok(arriving.absorbPulse > 0);
});

test('getRiskProjectionCameraState zooms in rapidly to read each risk projection and pulls back smoothly', () => {
  const start = getRiskProjectionCameraState(0, false);
  assert.equal(start.focusWeight, 0);
  assert.equal(start.camZ, 16.4);
  assert.equal(start.projAlpha, 0);

  const readPc = getRiskProjectionCameraState(0.40, false);
  assert.equal(readPc.focusWeight, 1);
  assert.equal(readPc.projAlpha, 1);
  assert.ok(readPc.camZ < 6.0, 'desktop camera zooms right up to risk projection');
  assert.ok(Math.abs(readPc.lookY - readPc.projY) < 0.01);

  const readMob = getRiskProjectionCameraState(0.45, true);
  assert.equal(readMob.focusWeight, 1);
  assert.equal(readMob.projAlpha, 1);
  assert.ok(readMob.camZ <= 9.8 && readMob.camZ >= 9.0, 'mobile camera frames wide card cleanly within portrait viewport');

  const end = getRiskProjectionCameraState(1.0, false);
  assert.equal(end.focusWeight, 0);
  assert.equal(end.camZ, 16.4);
  assert.equal(end.projAlpha, 0);
});

test('computeSpaceFlightMotion generates directional forward/backward star motion and fades out at rest', () => {
  const rest = computeSpaceFlightMotion({ x: 0, y: 0, z: 0 }, { x: 0, y: 0, z: 0 }, 0.016, 0);
  assert.equal(rest.opacity, 0);

  const forwardRush = computeSpaceFlightMotion({ x: 0, y: 0, z: -45 }, { x: 0, y: 0, z: -30 }, 0.016, 0);
  assert.ok(forwardRush.vz > 20, 'camera moving forward (-Z) causes stars to stream toward viewer (+Z)');
  assert.ok(forwardRush.opacity > 0.5);

  const backwardPull = computeSpaceFlightMotion({ x: 0, y: 0, z: 45 }, { x: 0, y: 0, z: 30 }, 0.016, 0);
  assert.ok(backwardPull.vz < -20, 'camera pulling back (+Z) causes stars to stream away into depth (-Z)');
  assert.ok(backwardPull.opacity > 0.5);
});

test('getContractBalanceState transforms SECUDEX logo into Cyber-Scales weighted toward Supplier then restores logo on Transfer', () => {
  const pre = getContractBalanceState(STAGES.CONTRACT_BRIEF, 0, 0, 0, 1.0);
  assert.equal(pre.mode, 'logo');
  assert.equal(pre.logoScale, 1);
  assert.equal(pre.scalesReveal, 0);
  assert.equal(pre.supplierPct, 50);
  assert.equal(pre.clientPct, 50);

  const midTransform = getContractBalanceState(STAGES.SCAN, 0, 0, 0, 0.55);
  assert.equal(midTransform.mode, 'transform_to_scales');
  assert.ok(midTransform.logoSplit > 0.5);
  assert.ok(midTransform.scalesReveal > 0.2);

  const midScan = getContractBalanceState(STAGES.SCAN, 2, 0.7, 2, 1.9);
  assert.equal(midScan.mode, 'scales');
  assert.equal(midScan.scalesReveal, 1);
  assert.ok(midScan.supplierPct > 65 && midScan.supplierPct < 80);
  assert.equal(midScan.supplierPct + midScan.clientPct, 100);
  assert.ok(midScan.tiltRad > 0.15, 'positive tiltRad drops Supplier (left) pan downward');
  assert.equal(midScan.activeWeightsCount, 3);

  const pausedFull = getContractBalanceState(STAGES.SCAN_PAUSED, 4, 0, 5, 0.2);
  assert.equal(pausedFull.supplierPct, 84);
  assert.equal(pausedFull.clientPct, 16);
  assert.equal(pausedFull.activeWeightsCount, 5);

  const transferAbsorb = getContractBalanceState(STAGES.TRANSFER, 4, 0, 5, STAGE_DURATIONS.transfer * 0.26);
  assert.equal(transferAbsorb.mode, 'absorb_scales');
  assert.ok(transferAbsorb.absorbProgress > 0.3);

  const transferRestore = getContractBalanceState(STAGES.TRANSFER, 4, 0, 5, STAGE_DURATIONS.transfer * 0.90);
  assert.equal(transferRestore.mode, 'logo');
  assert.equal(transferRestore.scalesReveal, 0);
  assert.ok(transferRestore.logoScale > 0.95);
});

test('computeChamferOctagonProfile computes flat 8-vertex chamfered rectangular cross-section within bounds', () => {
  const prof = computeChamferOctagonProfile(4.0, 1.2, 2.0, 0.35, 0.08);
  assert.equal(prof.points.length, 8);
  assert.ok(Math.abs(prof.outerWidth - 4.0) < 1e-6);
  assert.ok(Math.abs(prof.outerHeight - 1.2) < 1e-6);
  assert.ok(Math.abs(prof.outerDepth - 2.0) < 1e-6);
  assert.equal(prof.edge, 0.08);
  assert.equal(prof.corner, 0.35);

  const flatBox = computeChamferOctagonProfile(2.0, 1.0, 1.0, 0, 0);
  assert.equal(flatBox.points.length, 4);
});

test('getContractDropState and getRiskProjectionCameraState maintain continuity across phase boundaries', () => {
  const beforeSplit = getContractDropState(0.4599);
  const afterSplit = getContractDropState(0.46);
  assert.ok(Math.abs(beforeSplit.scale - afterSplit.scale) < 0.005);
  assert.ok(Math.abs(beforeSplit.spinY - afterSplit.spinY) < 0.01);

  const camA = getRiskProjectionCameraState(0.0);
  const camB = getRiskProjectionCameraState(0.02);
  const camPeak = getRiskProjectionCameraState(0.35);
  assert.equal(camA.focusWeight, 0);
  assert.ok(camB.focusWeight > 0 && camB.focusWeight < 0.05, 'quintic smootherstep starts smoothly with zero jump');
  assert.equal(camPeak.focusWeight, 1);
});

test('getAtlasBandOffsetV selects a pre-rendered card band of a top-to-bottom canvas atlas without redraw', () => {
  const total = CONTRACT_PAGES.length;
  assert.equal(getAtlasBandOffsetV(0, total), 0.8, 'first card is the top band of the canvas (highest V)');
  assert.equal(getAtlasBandOffsetV(total - 1, total), 0, 'last card is the bottom band');
  for (let i = 0; i < total; i++) {
    const off = getAtlasBandOffsetV(i, total);
    assert.ok(off >= 0 && off + 1 / total <= 1 + 1e-9, 'band stays inside the texture');
    if (i > 0) assert.ok(off < getAtlasBandOffsetV(i - 1, total), 'bands do not overlap');
  }
  assert.equal(getAtlasBandOffsetV(-3, total), getAtlasBandOffsetV(0, total), 'index is clamped from below');
  assert.equal(getAtlasBandOffsetV(99, total), 0, 'index is clamped from above');
  assert.equal(getAtlasBandOffsetV(0, 1), 0, 'single-band atlas has no offset');
  assert.equal(getAtlasBandOffsetV(NaN, total), getAtlasBandOffsetV(0, total));
});

test('shouldSampleFpsGuard ignores FPS windows tainted by warmup or stage transitions', () => {
  assert.equal(shouldSampleFpsGuard({ elapsedSec: 5, hidden: false, windowTainted: false }), true);
  assert.equal(shouldSampleFpsGuard({ elapsedSec: 5, hidden: false, windowTainted: true }), false, 'transition/warmup lag must not lower quality');
  assert.equal(shouldSampleFpsGuard({ elapsedSec: 5, hidden: true, windowTainted: false }), false, 'hidden tab is throttled by the browser');
  assert.equal(shouldSampleFpsGuard({ elapsedSec: 0.8, hidden: false, windowTainted: false }), false, 'startup is not sampled');
  assert.equal(shouldSampleFpsGuard(), false);
});

test('shouldRunBackgroundWarmup holds off during logo_prelude and startup intro flyaround, then resumes on idle', () => {
  assert.equal(shouldRunBackgroundWarmup({ stage: STAGES.LOGO_PRELUDE, stageTimer: 0.5, hasPlayedStartupIntro: false }), false);
  assert.equal(shouldRunBackgroundWarmup({ stage: STAGES.LOGO_PRELUDE, stageTimer: 4.5, hasPlayedStartupIntro: false }), false);
  assert.equal(shouldRunBackgroundWarmup({ stage: STAGES.INTRO, stageTimer: 0.0, hasPlayedStartupIntro: false }), false);
  assert.equal(shouldRunBackgroundWarmup({ stage: STAGES.INTRO, stageTimer: 5.9, hasPlayedStartupIntro: false }), false);
  assert.equal(shouldRunBackgroundWarmup({ stage: STAGES.INTRO, stageTimer: STAGE_DURATIONS.intro, hasPlayedStartupIntro: false }), true);
  assert.equal(shouldRunBackgroundWarmup({ stage: STAGES.INTRO, stageTimer: 1.0, hasPlayedStartupIntro: true }), true);
  assert.equal(shouldRunBackgroundWarmup({ stage: STAGES.SCAN, stageTimer: 0.1, hasPlayedStartupIntro: false }), true);
  assert.equal(shouldRunBackgroundWarmup(), false);
});

test('createDebugReporter is a no-op unless enabled and does not patch console.error', () => {
  const con = { error: () => {} };
  const originalError = con.error;
  const win = { addEventListener: () => { throw new Error('must not subscribe'); }, console: con };
  const reporter = createDebugReporter({ enabled: false, win });
  assert.equal(reporter.enabled, false);
  reporter.onFrame(500, 2);
  reporter.report('x', 'y');
  assert.equal(con.error, originalError);
});

test('createDebugReporter reports slow frames at most once per second with the worst frame and stage', () => {
  const stageRef = { stage: 'scan' };
  const { sent, clock, reporter } = makeDebugReporterHarness(stageRef);
  for (let i = 0; i < 20; i++) { clock.t += 16; reporter.onFrame(16, 60); }
  assert.equal(sent.length, 0, 'frames within 33 ms are not reported');

  clock.t += 50; reporter.onFrame(50, 42);
  assert.equal(sent.length, 1, 'first slow frame is reported immediately');
  assert.equal(sent[0].url, '/__debug_log');
  assert.equal(sent[0].type, 'slow-frame');
  assert.equal(sent[0].frameTimeMs, 50);
  assert.equal(sent[0].fps, 42);
  assert.equal(sent[0].stage, 'scan');
  assert.ok(!Number.isNaN(Date.parse(sent[0].timestamp)));

  clock.t += 40; reporter.onFrame(40, 30);
  clock.t += 90; reporter.onFrame(90, 30);
  clock.t += 45; reporter.onFrame(45, 30);
  assert.equal(sent.length, 1, 'slow frames inside the 1 s window are accumulated, not sent');

  clock.t += 900; reporter.onFrame(16, 30);
  assert.equal(sent.length, 2, 'accumulated slow frames are flushed once the window has passed');
  assert.equal(sent[1].frameTimeMs, 90, 'worst frame of the window');
  assert.match(sent[1].message, /: 3$/, 'number of slow frames in the window');

  reporter.onFrame(9000, 30);
  reporter.onFrame(NaN, 30);
  assert.equal(sent.length, 2, 'tab pauses and invalid values are ignored');
  reporter.dispose();
});

test('createDebugReporter flags a frame-time spike right after a stage change even below 33 ms', () => {
  const stageRef = { stage: 'scan' };
  const { sent, clock, reporter } = makeDebugReporterHarness(stageRef);
  for (let i = 0; i < 30; i++) { clock.t += 10; reporter.onFrame(10, 100); }
  clock.t += 25; reporter.onFrame(25, 100);
  assert.equal(sent.length, 0, 'the same frame without a stage change is not a spike');

  stageRef.stage = 'transfer';
  clock.t += 28; reporter.onFrame(28, 100);
  assert.equal(sent.length, 1);
  assert.equal(sent[0].type, 'stage-spike');
  assert.equal(sent[0].stage, 'transfer');
  assert.equal(sent[0].frameTimeMs, 28);
  assert.match(sent[0].message, /scan → transfer/);

  for (let i = 0; i < 20; i++) { clock.t += 10; reporter.onFrame(10, 100); }
  clock.t += 2000; reporter.onFrame(28, 100);
  assert.equal(sent.length, 1, 'spike detection only covers the first frames of a new stage');
  reporter.dispose();
});

test('createDebugReporter forwards errors, rejections and console.error, throttling identical repeats', () => {
  const stageRef = { stage: 'verdict' };
  const { sent, handlers, consoleCalls, clock, win, originalConsoleError, reporter } = makeDebugReporterHarness(stageRef);

  const boom = new Error('boom');
  handlers.error({ message: 'Uncaught Error: boom', filename: 'main.js', lineno: 7, colno: 3, error: boom });
  assert.equal(sent[0].type, 'error');
  assert.match(sent[0].message, /boom @ main\.js:7:3/);
  assert.equal(sent[0].stack, boom.stack.slice(0, 4000));
  assert.equal(sent[0].stage, 'verdict');

  handlers.unhandledrejection({ reason: new Error('rejected') });
  assert.equal(sent[1].type, 'unhandledrejection');
  assert.equal(sent[1].message, 'rejected');

  for (let i = 0; i < 50; i++) { clock.t += 16; win.console.error('WebGL: INVALID_OPERATION', { code: 1282 }); }
  assert.equal(consoleCalls.length, 50, 'original console.error is always called');
  assert.equal(sent.length, 3, 'identical console errors are not sent every frame');
  assert.equal(sent[2].type, 'console.error');
  assert.equal(sent[2].message, 'WebGL: INVALID_OPERATION {"code":1282}');

  clock.t += 6000; win.console.error('WebGL: INVALID_OPERATION', { code: 1282 });
  assert.equal(sent.length, 4);
  assert.match(sent[3].message, /ещё 49 таких же/);

  reporter.dispose();
  assert.equal(win.console.error, originalConsoleError, 'dispose restores console.error');
  assert.equal(handlers.error, undefined);
});

test('createChamferedBoxGeometry keeps flat faces razor-flat while smoothing bevel normals and proportional UVs', async () => {
  const { createChamferedBoxGeometry } = await import('./src/core/geometryMerge.js');
  const geo = createChamferedBoxGeometry(9.8, 0.36, 7.4, { corner: 0.72, edge: 0.07 });
  const pos = geo.getAttribute('position');
  const norm = geo.getAttribute('normal');
  const uv = geo.getAttribute('uv');

  let flatTopVerts = 0;
  let bevelVariedTris = 0;
  let maxTopSpanU = -Infinity;
  let minTopSpanU = Infinity;

  for (let i = 0; i < pos.count; i += 3) {
    const n0x = norm.getX(i), n0y = norm.getY(i), n0z = norm.getZ(i);
    const n1x = norm.getX(i + 1), n1y = norm.getY(i + 1), n1z = norm.getZ(i + 1);
    const n2x = norm.getX(i + 2), n2y = norm.getY(i + 2), n2z = norm.getZ(i + 2);
    if (n0y > 0.99 && n1y > 0.99 && n2y > 0.99) {
      flatTopVerts += 3;
      maxTopSpanU = Math.max(maxTopSpanU, uv.getX(i), uv.getX(i + 1), uv.getX(i + 2));
      minTopSpanU = Math.min(minTopSpanU, uv.getX(i), uv.getX(i + 1), uv.getX(i + 2));
    } else if (Math.max(Math.abs(n0x), Math.abs(n0y), Math.abs(n0z)) < 0.96) {
      const diff01 = Math.hypot(n0x - n1x, n0y - n1y, n0z - n1z);
      const diff12 = Math.hypot(n1x - n2x, n1y - n2y, n1z - n2z);
      if (diff01 > 0.05 || diff12 > 0.05) bevelVariedTris++;
    }
  }

  assert.ok(flatTopVerts >= 6, 'top deck faces stay completely flat');
  assert.ok(bevelVariedTris > 0, 'bevel triangles smoothly roll vertex normals to eliminate specular staircase');
  assert.ok(maxTopSpanU - minTopSpanU > 2.0, 'wide platform deck tiles UVs proportionally instead of stretching 1 tile');
  geo.dispose();
});

test('shader materials apply Nyquist anti-aliasing on coordinate grid and clean glass rim without specular staircase', async () => {
  const { createSpatialCoordGridMat, createCubeGlassMat } = await import('./src/core/shaders.js');
  const gridMat = createSpatialCoordGridMat();
  const glassMat = createCubeGlassMat(false);
  assert.match(gridMat.fragmentShader, /nyquistFade/, 'coordinate grid applies per-axis Nyquist fade');
  assert.doesNotMatch(glassMat.fragmentShader, /innerBevelLine/, 'glass rim avoids 1px specular staircase line');
  gridMat.dispose();
  glassMat.dispose();
});

test('assistant call projection appears right after intro flyaround settles and hides during brief/polar finale', () => {
  assert.equal(shouldShowAssistantCallButton(false, STAGES.LOGO_PRELUDE, 2.0), false);
  assert.equal(shouldShowAssistantCallButton(false, STAGES.INTRO, STAGE_DURATIONS.intro - 0.2), false);
  assert.equal(shouldShowAssistantCallButton(false, STAGES.INTRO, STAGE_DURATIONS.intro + 0.1), false);
  assert.equal(shouldShowAssistantCallButton(false, STAGES.INTRO, STAGE_DURATIONS.intro + 0.5), true);
  assert.equal(shouldShowAssistantCallButton(true, STAGES.SCAN, 1.0), true);
  assert.equal(shouldShowAssistantCallButton(true, STAGES.CONTRACT_BRIEF, 0.5), false);
  assert.equal(shouldShowAssistantCallButton(true, STAGES.BEAM_ASCENT, 0.5), false);
  assert.equal(shouldShowAssistantCallButton(true, STAGES.LOGO_REVEAL, 0.5), false);
});

test('assistant deep-space perspective flight and 3D sound-wave mixer math behave smoothly', () => {
  const start = computeAssistantFlightPose(0, false, {}, null, 'approach');
  const early = computeAssistantFlightPose(0.05, false, {}, null, 'approach');
  const mid = computeAssistantFlightPose(0.5, false, {}, null, 'approach');
  const end = computeAssistantFlightPose(1, false, {}, null, 'approach');
  assert.ok(start.z < -100 && start.scale < 0.2, 'starts far in deep space in perspective');
  assert.ok(Math.abs(early.z - start.z) < 0.5, 'zero-jerk S-curve avoids abrupt jump at start');
  assert.ok(mid.z > start.z && mid.z < end.z, 'progresses smoothly forward toward platform');
  assert.ok(end.x > 4 && end.z > 2 && Math.abs(end.scale - 1) < 1e-6, 'arrives at hover pose at full scale');
  assert.ok(Math.abs(end.rotZ) < 1e-6, 'levels roll cleanly on arrival for straight projections');

  const depStart = computeAssistantFlightPose(0, false, {}, end, 'depart');
  const depMid = computeAssistantFlightPose(0.5, false, {}, end, 'depart');
  const depEnd = computeAssistantFlightPose(1, false, {}, end, 'depart');
  assert.ok(Math.abs(depStart.z - end.z) < 1e-5, 'departure begins smoothly from current hover pose');
  assert.ok(depMid.z < depStart.z && depEnd.z < -100 && depEnd.scale < 0.2, 'inverse perspective flight accelerates away into deep cosmos');

  const idleCenter = computeAssistantMixerBarHeight(7, 15, 1.2, 0, 0, 0);
  const speakCenter = computeAssistantMixerBarHeight(7, 15, 1.2, 1, 0, 0);
  const speakEdge = computeAssistantMixerBarHeight(0, 15, 1.2, 1, 0, 0);
  const listenCenter = computeAssistantMixerBarHeight(7, 15, 1.2, 0, 1, 0.85);
  assert.ok(speakCenter > idleCenter * 1.8, 'speaking raises center volumetric mixer waves');
  assert.ok(speakCenter > speakEdge, 'center recess bars rise higher than edge bars');
  assert.ok(listenCenter > idleCenter * 2.0 && listenCenter <= 1.0, 'listening mode drives bounded mixer peaks');

  assert.equal(ASSISTANT_GREET_AUDIO_URL, '/assistant_greet.mp3');
  assert.equal(ASSISTANT_GREET_TEXT, 'Обратитесь ко мне');
  assert.equal(AUDIO_TRACKS.assistant_greet.url, '/assistant_greet.mp3');
});

test('assistant stays stationary at its base anchor after fly-in while turning head/gaze 360 degrees toward events and camera', () => {
  const camFront = { x: 0, y: 0, z: 16.6 };
  const camBack = { x: 0, y: 2.0, z: -16.6 };
  const intro = computeAssistantStageBehavior({ stage: STAGES.INTRO, cameraPos: camFront });
  const dropStart = computeAssistantStageBehavior({ stage: STAGES.CONTRACT_DROP, stageTimer: 0.05, cameraPos: camFront });
  const dropEnd = computeAssistantStageBehavior({ stage: STAGES.CONTRACT_DROP, stageTimer: STAGE_DURATIONS.contract_drop, cameraPos: camFront });
  const scanLaser = computeAssistantStageBehavior({ stage: STAGES.SCAN, pageIndex: 0, pageTimer: 1.5, cameraPos: camFront });
  const scanAgent = computeAssistantStageBehavior({ stage: STAGES.SCAN, pageIndex: 0, pageTimer: 4.2, cameraPos: camFront });
  const transferEnd = computeAssistantStageBehavior({ stage: STAGES.TRANSFER, stageTimer: STAGE_DURATIONS.transfer, cameraPos: camFront });
  const verdict = computeAssistantStageBehavior({ stage: STAGES.VERDICT, stageTimer: 0.5, cameraPos: camFront });
  const orbitBack = computeAssistantStageBehavior({ stage: STAGES.INTRO, cameraPos: camBack, userCameraOverride: true });
  const faceUserDuringScan = computeAssistantStageBehavior({ stage: STAGES.SCAN, pageIndex: 0, pageTimer: 1.5, cameraPos: camFront, engagingUser: true });
  const recordingPose = computeAssistantStageBehavior({ stage: STAGES.INTRO, cameraPos: camFront, isRecording: true });

  // Помощник остаётся на стационарной базовой позиции во всех стадиях, при вращении камеры и записи голоса
  for (const pose of [dropStart, dropEnd, scanLaser, scanAgent, transferEnd, verdict, orbitBack, faceUserDuringScan, recordingPose]) {
    assert.equal(pose.x, intro.x, 'stationary X anchor does not chase camera or relocate across stages');
    assert.equal(pose.y, intro.y, 'stationary Y anchor stays fixed in place');
    assert.equal(pose.z, intro.z, 'stationary Z anchor stays fixed in place');
  }

  assert.ok(dropStart.lookZ < dropEnd.lookZ, 'tracks contract emerging forward from rear tunnel through portal window into cube center');
  assert.ok(scanLaser.rotY < -1.6, 'turns fully past -90 deg toward the cube center rather than clamping halfway');
  assert.ok(scanAgent.rotX > 0.15, 'pitches downward toward active agent sphere during risk absorption');
  assert.ok(verdict.rotX < -0.35, 'gazes upward at flagship verdict hologram from stationary perch');
  assert.ok(Math.abs(orbitBack.rotY) > 2.0, 'rotates head in place toward camera when user orbits behind platform');
  assert.ok(Math.abs(faceUserDuringScan.rotY - intro.rotY) < 0.05, 'turns completely back toward camera when engaging user mid-stage');

  // Obstacle fly-around helper still works cleanly when called directly
  const cur = { x: 5.8, y: 2.5, z: 3.8 };
  const opp = { x: -5.8, y: 2.5, z: -3.8 };
  for (let i = 0; i < 40; i++) {
    stepAssistantPositionAroundObstacles(cur, opp, 0.14, cur);
    const ellipNorm = Math.hypot(cur.x / 5.45, cur.z / 4.65);
    assert.ok(ellipNorm >= 0.99, `step ${i} stayed outside central SECUDEX structure (norm=${ellipNorm.toFixed(3)})`);
  }

  // Initial deep-space approach from an arbitrary back-left camera angle stays clear of the platform/cube
  const camRearLeft = { x: -14.5, y: 2.0, z: -11.5 };
  const rearTarget = computeAssistantStageBehavior({ stage: STAGES.INTRO, cameraPos: camRearLeft, userCameraOverride: true });
  for (let s = 0; s <= 20; s++) {
    const fp = computeAssistantFlightPose(s / 20, false, {}, rearTarget, 'approach', camRearLeft);
    if (fp.y < 6.35) {
      const ellipNorm = Math.hypot(fp.x / 5.45, fp.z / 4.65);
      assert.ok(ellipNorm >= 0.99, `flight t=${s / 20} stayed outside SECUDEX keepout`);
    }
  }

  // Prelude flight keeps sparks/glare disabled
  const preMid = getLogoPreludeState(STAGE_DURATIONS.logo_prelude * 0.5, false);
  const preOpt = computeCinemaOptics(STAGES.LOGO_PRELUDE, 25, false, getDeviceProfile(DEVICE_TIERS.PC));
  assert.equal(preMid.warpBoost, 0);
  assert.equal(preOpt.anamorphicAmount, 0);
});

test('assistant tracks user pointer hover/clicks on space and non-button blocks with living eye gaze and organic blinks', () => {
  const camFront = { x: 0, y: 0, z: 16.6 };
  const idlePose = computeAssistantStageBehavior({ stage: STAGES.INTRO, cameraPos: camFront });
  const lookLeftBlock = computeAssistantStageBehavior({
    stage: STAGES.INTRO,
    cameraPos: camFront,
    pointerLookTarget: { x: -4.2, y: 1.4, z: 0.2, weight: 1.0, isClick: true },
  });
  const lookHighSpace = computeAssistantStageBehavior({
    stage: STAGES.INTRO,
    cameraPos: camFront,
    pointerLookTarget: { x: 2.0, y: 7.5, z: 1.5, weight: 0.9, isClick: false },
  });

  assert.ok(lookLeftBlock.rotY < idlePose.rotY - 0.5, 'turns head strongly toward left block when clicked');
  assert.ok(Math.abs(lookLeftBlock.headTiltZ) > 0.04, 'applies lively curious head tilt on user click');
  assert.ok(lookHighSpace.rotX < idlePose.rotX - 0.25, 'pitches upward when user hovers high open space');

  // Local eye gaze shifts immediately in the exact direction of target (eye leads head!)
  const assistantPos = { x: 5.5, y: 2.8, z: 3.7 };
  const gazeRight = computeAssistantEyeGaze({
    assistantPos,
    assistantRotX: 0,
    assistantRotY: 0,
    targetWorldPos: { x: 9.5, y: 2.8, z: 8.7 },
    maxOffsetX: 20,
    maxOffsetY: 13,
  });
  const gazeLeftUp = computeAssistantEyeGaze({
    assistantPos,
    assistantRotX: 0,
    assistantRotY: 0,
    targetWorldPos: { x: 1.5, y: 6.2, z: 8.7 },
    maxOffsetX: 20,
    maxOffsetY: 13,
  });
  assert.ok(gazeRight.pixelX > 8, 'target to local right shifts pupils right');
  assert.ok(gazeLeftUp.pixelX < -8, 'target to local left shifts pupils left');
  assert.ok(gazeLeftUp.pixelY < -5, 'target above shifts pupils up on visor canvas (negative Y)');

  // Organic non-mechanical blinks + reflex blink on user click
  const openMid = computeAssistantBlinkOpenness(3.2, 0);
  const blinking = computeAssistantBlinkOpenness(1.91, 0);
  const reflexMid = computeAssistantBlinkOpenness(3.2, 0.5);
  assert.equal(openMid, 1.0);
  assert.ok(blinking < 0.25, 'organic blink closes smoothly');
  assert.ok(reflexMid < 0.25, 'reflex blink responds immediately to user click');
});

test('Gemini Live API preset instruction, setup message, and PCM16 streaming helpers work cleanly', () => {
  assert.ok(ASSISTANT_SYSTEM_INSTRUCTION_PRESET.includes('SECUDEX'), 'preset includes SECUDEX context');
  assert.ok(ASSISTANT_SYSTEM_INSTRUCTION_PRESET.includes('238'), 'preset includes contract #238');
  assert.ok(ASSISTANT_SYSTEM_INSTRUCTION_PRESET.includes('650 000'), 'preset includes 650 000 RUB guarantee');
  assert.ok(ASSISTANT_SYSTEM_INSTRUCTION_PRESET.includes('84%'), 'preset includes 84% risk verdict');

  assert.equal(sanitizeGeminiApiKey('  "AIzaSyTestKey_123" \n'), 'AIzaSyTestKey_123');
  assert.equal(sanitizeGeminiApiKey('   '), '');

  const wsUrl = buildGeminiLiveWsUrl('AIzaSyTestKey_123');
  assert.match(wsUrl, /^wss:\/\/generativelanguage\.googleapis\.com\/ws\/.*BidiGenerateContent\?key=AIzaSyTestKey_123$/);
  assert.equal(buildGeminiLiveWsUrl(''), '');

  const customInst = buildAssistantSystemInstruction('Кастомный пресет юриста', {
    stage: STAGES.SCAN,
    threatsExtracted: 3,
  });
  assert.match(customInst, /^Кастомный пресет юриста/);
  assert.match(customInst, /scan/);
  assert.match(customInst, /3 из 5/);

  const setupMsg = buildGeminiLiveSetupMessage({
    model: GEMINI_LIVE_DEFAULT_MODEL,
    systemInstruction: customInst,
    voiceName: 'Puck',
  });
  assert.equal(setupMsg.setup.model, `models/${GEMINI_LIVE_DEFAULT_MODEL}`);
  assert.deepEqual(setupMsg.setup.generationConfig.responseModalities, ['AUDIO']);
  assert.equal(setupMsg.setup.generationConfig.speechConfig.voiceConfig.prebuiltVoiceConfig.voiceName, 'Puck');
  assert.equal(setupMsg.setup.systemInstruction.parts[0].text, customInst);
  assert.equal(setupMsg.setup.generationConfig.thinkingConfig, undefined, 'thinkingConfig omitted for gemini-3.8-live compatibility');

  // PCM16 little-endian roundtrip
  const orig = new Float32Array([0, 0.5, -0.5, 0.99, -0.99]);
  const b64 = float32ToPcm16Base64(orig);
  const decoded = pcm16Base64ToFloat32(b64);
  assert.equal(decoded.length, orig.length);
  for (let i = 0; i < orig.length; i++) {
    assert.ok(Math.abs(decoded[i] - orig[i]) < 0.001, `sample ${i} preserved within 16-bit precision`);
  }

  assert.equal(parsePcmSampleRate('audio/pcm;rate=24000'), 24000);
  assert.equal(parsePcmSampleRate('audio/pcm;rate=16000'), 16000);
  assert.equal(parsePcmSampleRate('audio/pcm'), 24000);

  const setupEvt = parseGeminiLiveServerMessage({ setupComplete: {} });
  assert.equal(setupEvt.setupComplete, true);

  const audioEvt = parseGeminiLiveServerMessage({
    serverContent: {
      modelTurn: {
        parts: [{ inlineData: { mimeType: 'audio/pcm;rate=24000', data: b64 } }],
      },
      interrupted: false,
      turnComplete: true,
    },
  });
  assert.equal(audioEvt.audioChunks.length, 1);
  assert.equal(audioEvt.audioChunks[0].sampleRate, 24000);
  assert.equal(audioEvt.audioChunks[0].base64, b64);
  assert.equal(audioEvt.turnComplete, true);
});

test('API key button widget is present on site open and not hidden during intro cinematic', async () => {
  const html = await fs.readFile(new URL('./index.html', import.meta.url), 'utf8');
  const css = await fs.readFile(new URL('./src/ui/hud.css', import.meta.url), 'utf8');
  assert.match(html, /id="api-key-widget"/);
  assert.match(html, /id="api-key-btn"/);
  assert.match(html, /id="api-key-input"/);
  assert.doesNotMatch(
    css,
    /body\.intro-cinematic-active\s+#api-key-widget/,
    'API key button stays visible right upon opening the site'
  );
});

test('assistant turns only to camera, 2s screen/button clicks, and active scan/transfer/verdict actions (no passive hover)', async () => {
  assert.equal(ASSISTANT_CLICK_LOOK_DURATION_SEC, 2.0, 'screen/button click look lasts 2 seconds before returning to camera');
  assert.ok(ASSISTANT_ACTION_BUTTON_GLANCE_SEC > 0.3 && ASSISTANT_ACTION_BUTTON_GLANCE_SEC < 1.2);

  // Action stages vs camera-facing idle stages
  assert.equal(isAssistantActionStage(STAGES.INTRO, false), false, 'overview faces camera');
  assert.equal(isAssistantActionStage(STAGES.SCAN_PAUSED, false), false, 'post-scan wait faces camera');
  assert.equal(isAssistantActionStage(STAGES.SCAN, true), false, 'paused scan faces camera');
  assert.equal(isAssistantActionStage(STAGES.CONTRACT_DROP, false), true);
  assert.equal(isAssistantActionStage(STAGES.CONTRACT_BRIEF, false), true);
  assert.equal(isAssistantActionStage(STAGES.SCAN, false), true);
  assert.equal(isAssistantActionStage(STAGES.TRANSFER, false), true);
  assert.equal(isAssistantActionStage(STAGES.ANALYSIS, false), true);
  assert.equal(isAssistantActionStage(STAGES.VERDICT, false), true);
  assert.equal(isAssistantActionStage(STAGES.POWERDOWN, false), true);

  // Camera-facing behavior on INTRO, SCAN_PAUSED, and paused SCAN
  const camFront = { x: 0, y: 0, z: 16.6 };
  const introPose = computeAssistantStageBehavior({ stage: STAGES.INTRO, cameraPos: camFront });
  const scanPausedPose = computeAssistantStageBehavior({ stage: STAGES.SCAN_PAUSED, cameraPos: camFront });
  const pausedScanPose = computeAssistantStageBehavior({ stage: STAGES.SCAN, pageIndex: 1, pageTimer: 1.5, isPaused: true, cameraPos: camFront });
  assert.ok(Math.abs(scanPausedPose.lookX - camFront.x) < 1e-6 && Math.abs(scanPausedPose.lookZ - camFront.z) < 1e-6);
  assert.ok(Math.abs(pausedScanPose.lookX - camFront.x) < 1e-6 && Math.abs(pausedScanPose.lookZ - camFront.z) < 1e-6);

  // Clicking a button or screen point turns strongly toward the click even during greeting engagement,
  // and returning weight to 0 after 2s returns cleanly to facing the camera
  const clickedBtn = computeAssistantStageBehavior({
    stage: STAGES.INTRO,
    cameraPos: camFront,
    engagingUser: true,
    pointerLookTarget: { x: 0, y: -2.2, z: 6.5, weight: 1.0, isClick: true },
  });
  assert.ok(Math.abs(clickedBtn.rotY - introPose.rotY) > 0.25 || Math.abs(clickedBtn.rotX - introPose.rotX) > 0.25);

  const afterTwoSec = computeAssistantStageBehavior({
    stage: STAGES.INTRO,
    cameraPos: camFront,
    pointerLookTarget: { x: 0, y: -2.2, z: 6.5, weight: 0, isClick: false },
  });
  assert.ok(Math.abs(afterTwoSec.rotY - introPose.rotY) < 1e-6);
  assert.ok(Math.abs(afterTwoSec.rotX - introPose.rotX) < 1e-6);

  // Verify assistantRig.js has no passive hover look tracking and handles screen + 3D panel + 2D button clicks
  const rigSrc = await fs.readFile(new URL('./src/scene/assistantRig.js', import.meta.url), 'utf8');
  const moveIdx = rigSrc.indexOf("window.addEventListener('pointermove'");
  const downIdx = rigSrc.indexOf("window.addEventListener('pointerdown'");
  assert.ok(moveIdx > 0 && downIdx > moveIdx);
  const pointerMoveBlock = rigSrc.slice(moveIdx, downIdx);
  assert.doesNotMatch(pointerMoveBlock, /registerPointerLookAction/, 'pointermove must never trigger passive hover look');
  const pointerDownBlock = rigSrc.slice(downIdx, rigSrc.indexOf('function finishPointer'));
  assert.match(pointerDownBlock, /getPointerHitWorldPoint/, 'pointerdown tracks 3D panel button presses');
  assert.match(pointerDownBlock, /isDomButtonTarget/, 'pointerdown tracks all 2D DOM button presses');
  assert.match(pointerDownBlock, /source:\s*'screen'/, 'pointerdown tracks screen clicks');
  assert.match(rigSrc, /pointerGazeTimer\s*=\s*ASSISTANT_CLICK_LOOK_DURATION_SEC/, 'click look uses 2s constant');
});

test('assistant phantom greeting on appearance, 10 galactic arrival phrases, full SECUDEX architecture prompt, and Live API clientContent turn work end-to-end', async () => {
  // 1) Ровно 10 уникальных фраз о прибытии из другой галактики сквозь пространство и время ради пользователя в SECUDEX
  assert.equal(ASSISTANT_ARRIVAL_GREETINGS.length, 10);
  const uniqueSet = new Set(ASSISTANT_ARRIVAL_GREETINGS);
  assert.equal(uniqueSet.size, 10, 'all 10 arrival greetings are unique');
  for (let i = 0; i < 10; i++) {
    const phrase = ASSISTANT_ARRIVAL_GREETINGS[i];
    assert.match(phrase, /галактик/i, `phrase ${i} mentions galaxy`);
    assert.match(phrase, /пространств.*врем/i, `phrase ${i} mentions crossing space-time`);
    assert.match(phrase, /Секьюдекс/i, `phrase ${i} mentions SECUDEX`);
    assert.equal(pickRandomArrivalGreeting(() => i / 10), phrase);
  }

  // 2) Системный промпт раскрывает всю архитектуру SECUDEX, резервный слот фин. гарантии и 3D-окружение
  assert.match(ASSISTANT_SYSTEM_INSTRUCTION_PRESET, /другой галактики/i);
  assert.match(ASSISTANT_SYSTEM_INSTRUCTION_PRESET, /давно несёшь здесь вахту/i);
  assert.match(ASSISTANT_SYSTEM_INSTRUCTION_PRESET, /НЕ обычный шаблонный ИИ-анализ/i);
  assert.match(ASSISTANT_SYSTEM_INSTRUCTION_PRESET, /ИИ-Флагман/);
  assert.match(ASSISTANT_SYSTEM_INSTRUCTION_PRESET, /20 до 60 страниц/);
  assert.match(ASSISTANT_SYSTEM_INSTRUCTION_PRESET, /глобальный вердикт договорных обременений/i);
  assert.match(ASSISTANT_SYSTEM_INSTRUCTION_PRESET, /профессиональному практикующему юристу/i);
  assert.match(ASSISTANT_SYSTEM_INSTRUCTION_PRESET, /специализированному ИИ перепроверки/i);
  assert.match(ASSISTANT_SYSTEM_INSTRUCTION_PRESET, /финансовую гарантию на качество проверки/i);
  assert.ok(ASSISTANT_SYSTEM_INSTRUCTION_PRESET.includes(SECUDEX_VERIFICATION_GUARANTEE_INFO), 'includes reserved placeholder for SECUDEX verification guarantee details');
  assert.match(ASSISTANT_SYSTEM_INSTRUCTION_PRESET, /Кибер-весы/i);
  assert.match(ASSISTANT_SYSTEM_INSTRUCTION_PRESET, /TLS-Q/);

  // 3) Скрытый фантомный промпт варьируется выбранной фразой и содержит контекст 3D-сцены
  const envDesc = describeAssistantSceneEnvironment({
    stage: STAGES.SCAN,
    pageIndex: 2,
    threatsExtracted: 2,
    paused: true,
    userCameraOverride: true,
  });
  assert.match(envDesc, /лист 3 из 5/);
  assert.match(envDesc, /ПУНКТ 3\.1/);
  assert.match(envDesc, /паузу/);
  assert.match(envDesc, /вручную вращает камеру/);

  const chosen = ASSISTANT_ARRIVAL_GREETINGS[4];
  const phantomPrompt = buildAssistantPhantomGreetingPrompt(chosen, { stage: STAGES.INTRO, threatsExtracted: 0 });
  assert.ok(phantomPrompt.includes(chosen), 'phantom prompt embeds the chosen arrival greeting as reference inspiration');
  assert.match(phantomPrompt, /представься/i);
  assert.match(phantomPrompt, /можешь объяснить/i);
  assert.match(phantomPrompt, /не повторяй её механически/i);

  const turnMsg = buildGeminiLiveClientTurnMessage(phantomPrompt);
  assert.equal(turnMsg.clientContent.turnComplete, true);
  assert.equal(turnMsg.clientContent.turns.length, 1);
  assert.equal(turnMsg.clientContent.turns[0].role, 'user');
  assert.equal(turnMsg.clientContent.turns[0].parts[0].text, phantomPrompt);
  assert.equal(buildGeminiLiveClientTurnMessage('   '), null);

  // 4) Проверка немедленной отправки setup -> setupComplete -> clientContent (фантомный промпт) в GeminiLiveClient даже без микрофона
  const prevWs = globalThis.WebSocket;
  const prevWin = globalThis.window;
  const sentFrames = [];
  let openedSocket = null;

  class FakeWebSocket {
    static OPEN = 1;
    static CONNECTING = 0;
    constructor(url) {
      this.url = url;
      this.readyState = FakeWebSocket.CONNECTING;
      openedSocket = this;
    }
    send(payload) {
      sentFrames.push(JSON.parse(payload));
    }
    close() {
      this.readyState = 3;
    }
  }

  globalThis.WebSocket = FakeWebSocket;
  globalThis.window = prevWin || {};
  try {
    let setupDoneCount = 0;
    const client = createGeminiLiveClient({
      getApiKey: () => 'AIzaSyFakeLiveTestKey',
      getSystemInstruction: () => ASSISTANT_SYSTEM_INSTRUCTION_PRESET,
      onSetupComplete: () => { setupDoneCount++; },
    });

    const started = await client.start({ initialPrompt: phantomPrompt, optionalMic: true });
    assert.equal(started, true);
    assert.ok(openedSocket, 'WebSocket opened immediately without waiting on microphone dialog');

    openedSocket.readyState = FakeWebSocket.OPEN;
    openedSocket.onopen();
    assert.equal(sentFrames.length, 1, 'setup message sent on WebSocket open');
    assert.ok(sentFrames[0].setup);

    await openedSocket.onmessage({ data: JSON.stringify({ setupComplete: {} }) });
    assert.equal(setupDoneCount, 1);
    assert.equal(sentFrames.length, 2, 'hidden phantom prompt sent immediately upon setupComplete');
    assert.equal(sentFrames[1].clientContent.turns[0].parts[0].text, phantomPrompt);
    assert.equal(sentFrames[1].clientContent.turnComplete, true);

    client.stop();
  } finally {
    globalThis.WebSocket = prevWs;
    globalThis.window = prevWin;
  }
});

test('cube PBR texture stack uses seamless Simplex noise, packed ORM (AO+Roughness+Metalness), no aliasing emissiveMap, and Specular AA', async () => {
  const THREE = await import('three');
  const { sampleTileableSimplex2D, createBrushedMetalMaps } = await import('./src/core/textures.js');
  const { applyPbrSpecularAntiAliasing, createCubeGlassMat } = await import('./src/core/shaders.js');
  const { createCubeReactorMaps } = await import('./src/scene/cubeRig.js');

  // 1) Бесшовность тайлинга Simplex-шума по обеим осям [0..1)
  for (const t of [0.13, 0.47, 0.89]) {
    const diffU = Math.abs(sampleTileableSimplex2D(0.0, t, 8) - sampleTileableSimplex2D(0.999999, t, 8));
    const diffV = Math.abs(sampleTileableSimplex2D(t, 0.0, 8) - sampleTileableSimplex2D(t, 0.999999, 8));
    assert.ok(diffU < 1e-3 && diffV < 1e-3, 'tileable Simplex noise matches seamlessly across wrap borders');
  }

  // 2) Оптимизированный набор текстур куба: colorTex + normalTex + ormTex (emissiveTex удалена)
  const maps = createCubeReactorMaps(4);
  assert.ok(maps.colorTex && maps.normalTex && maps.ormTex);
  assert.equal(maps.emissiveTex, undefined, 'aliasing raster emissiveMap removed from cube armor');
  assert.equal(maps.ormTex.channel, 0, 'ORM map uses primary UV channel 0 without extra attribute');

  const ormData = maps.ormTex.image.data;
  const colData = maps.colorTex.image.data;
  // Тексель в центре межплитного шва (x=0, y=64) vs на плоской поверхности бронеплиты (x=64, y=108)
  const seamIdx = (64 * 512 + 0) * 4;
  const plateIdx = (108 * 512 + 64) * 4;
  assert.ok(ormData[seamIdx] < 115 && ormData[plateIdx] > 235, 'ORM R-channel encodes physical cavity AO in seams');
  assert.ok(ormData[seamIdx + 1] > 195 && ormData[plateIdx + 1] < 140, 'ORM G-channel raises roughness in seams to prevent seam glare');
  assert.ok(ormData[seamIdx + 2] < 75 && ormData[plateIdx + 2] > 180, 'ORM B-channel separates dielectric seam from metallic titanium plate');

  let maxChannel = 0;
  for (let i = 0; i < colData.length; i += 4) {
    maxChannel = Math.max(maxChannel, colData[i], colData[i + 1], colData[i + 2]);
  }
  assert.ok(maxChannel < 95, 'no baked 2D white highlight strokes in cube armor albedo');

  // 3) Шлифованный металл без Canvas2D 1px-ступенек и шейдерный Specular AA + компрессия цветных бликов
  const brushed = createBrushedMetalMaps(4);
  assert.ok(brushed.roughTex.isDataTexture && brushed.normalTex.isDataTexture);

  const stdMat = applyPbrSpecularAntiAliasing(new THREE.MeshStandardMaterial(), {
    minRoughness: 0.22,
    specShoulder: 0.38,
  });
  const fakeShader = {
    uniforms: {},
    fragmentShader: '#include <common>\nvoid main(){\n#include <normal_fragment_maps>\n#include <aomap_fragment>\n}',
  };
  stdMat.onBeforeCompile(fakeShader);
  assert.match(fakeShader.fragmentShader, /specAaKernel2/, 'injects derivative Specular AA kernel');
  assert.match(fakeShader.fragmentShader, /specRatio/, 'injects hue-preserving highlight rolloff');

  const glassMat = createCubeGlassMat(true);
  assert.match(glassMat.fragmentShader, /cornerSdf/, 'glass uses smooth rounded SDF seal');

  maps.colorTex.dispose();
  maps.normalTex.dispose();
  maps.ormTex.dispose();
  brushed.roughTex.dispose();
  brushed.normalTex.dispose();
  stdMat.dispose();
  glassMat.dispose();
});

test('modular cybertronian assistant keeps dimensions within 20%, mounts flush side-facing SECUDEX S-shields, and preserves visor + projection', async () => {
  const THREE = await import('three');
  const prevWin = globalThis.window;
  const prevDoc = globalThis.document;
  const gradientColors = [];
  const grad = { addColorStop(_stop, color) { gradientColors.push(String(color)); } };
  const makeCtx = () => ({
    save() {}, restore() {}, clearRect() {}, fillRect() {}, strokeRect() {},
    beginPath() {}, closePath() {}, moveTo() {}, lineTo() {}, quadraticCurveTo() {},
    bezierCurveTo() {}, arc() {}, fill() {}, stroke() {}, clip() {}, translate() {},
    setTransform() {}, setLineDash() {}, drawImage() {}, fillText() {}, roundRect() {},
    createLinearGradient() { return grad; },
    createRadialGradient() { return grad; },
  });

  globalThis.window = {
    devicePixelRatio: 1,
    addEventListener() {},
    removeEventListener() {},
    setTimeout: () => 0,
  };
  globalThis.document = {
    createElement(tag) {
      return tag === 'canvas' ? { width: 256, height: 256, getContext: makeCtx } : {};
    },
  };

  try {
    const { createAssistantRig } = await import('./src/scene/assistantRig.js');
    const scene = new THREE.Scene();
    const camera = new THREE.PerspectiveCamera();
    const domElement = { getBoundingClientRect: () => ({ left: 0, top: 0, width: 1280, height: 720 }), style: {} };
    const rig = createAssistantRig({
      scene,
      camera,
      domElement,
      controls: null,
      deviceProfile: { tier: 'pc' },
      maxAnisotropy: 4,
      isMobile: false,
      metalTex: null,
      metalNormalTex: null,
      pointSpriteTex: null,
      cubeRig: null,
      roboMenuRig: null,
      apiKeyController: null,
      state: { stage: STAGES.INTRO, hasPlayedStartupIntro: true, stageTimer: 10, paused: false },
      voicePlayer: null,
      sfx: null,
    });

    const bodyPivot = rig.assistantGroup.children[0];
    const projAnchor = rig.assistantGroup.children[1];
    const leftShield = bodyPivot.getObjectByName('AssistantSideShieldLeft');
    const rightShield = bodyPivot.getObjectByName('AssistantSideShieldRight');
    const crownMod = bodyPivot.getObjectByName('AssistantCrownModule');

    assert.ok(leftShield && rightShield, 'both flush side-mounted SECUDEX S-shield ear modules exist');
    assert.ok(crownMod, 'modular cybertronian crown crest & fin module exists');

    // Measure local bounding box (before MONOLITH_SCALE) against baseline core [1.933, 1.917, 0.865]
    const savedScale = bodyPivot.scale.clone();
    bodyPivot.scale.set(1, 1, 1);
    rig.assistantGroup.visible = true;
    bodyPivot.updateMatrixWorld(true);

    const coreBox = new THREE.Box3();
    const fullBox = new THREE.Box3();
    const allMeshes = [];
    bodyPivot.traverse((obj) => {
      if (!obj.isMesh) return;
      allMeshes.push(obj);
      const b = new THREE.Box3().setFromObject(obj);
      fullBox.union(b);
      if (obj.parent !== leftShield && obj.parent !== rightShield) coreBox.union(b);
    });
    const coreSize = new THREE.Vector3();
    const fullSize = new THREE.Vector3();
    coreBox.getSize(coreSize);
    fullBox.getSize(fullSize);

    assert.ok(Math.abs(coreSize.x - 1.933) / 1.933 <= 0.20, `core width ${coreSize.x.toFixed(3)} stays within ±20%`);
    assert.ok(Math.abs(fullSize.y - 1.917) / 1.917 <= 0.20, `height ${fullSize.y.toFixed(3)} stays within ±20%`);
    assert.ok(Math.abs(fullSize.z - 0.865) / 0.865 <= 0.20, `depth ${fullSize.z.toFixed(3)} stays within ±20%`);

    // Side shields must face strictly sideways (±90 deg around Y), pressed flush to flanks (not rotated frontally)
    assert.ok(Math.abs(leftShield.rotation.y + Math.PI * 0.5) < 1e-6, 'left S-shield faces strictly -X');
    assert.ok(Math.abs(rightShield.rotation.y - Math.PI * 0.5) < 1e-6, 'right S-shield faces strictly +X');

    // Raycast verifies solid opaque convex faceted visor surface (with emissiveMap facial animation),
    // solid opaque 3D metallic facet ribs, protruding 3D volumetric eyes, and purely side-facing S-shield relief
    const visorScreen = bodyPivot.getObjectByName('AssistantFacetedVisorScreen');
    const visorRibs = bodyPivot.getObjectByName('AssistantFacetedVisorRibs');
    assert.ok(visorScreen && visorRibs, 'solid convex faceted visor surface and solid 3D metallic facet ribs exist');
    assert.equal(visorScreen.material.transparent, false, 'faceted visor surface is solid and opaque');
    assert.ok(visorScreen.material.emissiveMap, 'living facial animation renders on top of solid PBR facets via emissiveMap');
    assert.equal(visorRibs.material.transparent, false, 'facet ribs are solid opaque 3D metallic geometry');
    assert.equal(visorScreen.geometry.index, null, 'faceted visor uses non-indexed flat-shaded geometry');
    const visorTriCount = visorScreen.geometry.getAttribute('position').count / 3;
    assert.ok(visorTriCount >= 80 && visorTriCount <= 180, `low-poly faceted visor stays lightweight (${visorTriCount} tris)`);
    assert.ok(
      gradientColors.some((col) => /#8b5cf6|#a855f7|#c084fc/i.test(col)),
      'cached iris sprites include small SECUDEX purple pupils'
    );

    const rc = new THREE.Raycaster();
    rc.set(new THREE.Vector3(0.01, 0.03, 5), new THREE.Vector3(0, 0, -1));
    const centerHits = rc.intersectObjects(allMeshes, false);
    assert.equal(centerHits[0]?.object, visorScreen, 'solid convex faceted visor is frontmost and unobstructed');

    // Boldly convex visor deck and volumetric faceted eyes protrude well ahead of surrounding armor (>0.35 / >0.44)
    rc.set(new THREE.Vector3(-0.225, 0.0225, 5), new THREE.Vector3(0, 0, -1));
    const leftEyeHit = rc.intersectObject(visorScreen, false)[0];
    rc.set(new THREE.Vector3(0.225, 0.0225, 5), new THREE.Vector3(0, 0, -1));
    const rightEyeHit = rc.intersectObject(visorScreen, false)[0];
    rc.set(new THREE.Vector3(0.315, 0.0225, 5), new THREE.Vector3(0, 0, -1));
    const eyeSlopeHit = rc.intersectObject(visorScreen, false)[0];
    rc.set(new THREE.Vector3(0.08, 0.36, 5), new THREE.Vector3(0, 0, -1));
    const hudHit = rc.intersectObject(visorScreen, false)[0];
    rc.set(new THREE.Vector3(0.48, 0.16, 5), new THREE.Vector3(0, 0, -1));
    const skirtHit = rc.intersectObject(visorScreen, false)[0];

    assert.ok(leftEyeHit && rightEyeHit && eyeSlopeHit && hudHit && skirtHit);
    assert.ok(Math.abs(leftEyeHit.point.z - rightEyeHit.point.z) < 1e-5, 'left and right 3D eye prisms are symmetric');
    assert.ok(leftEyeHit.point.z > 0.44, `eye geometry protrudes boldly forward (${leftEyeHit.point.z.toFixed(3)})`);
    assert.ok(leftEyeHit.point.z > hudHit.point.z + 0.07, 'eye geometry protrudes convexly ahead of main visor deck');
    assert.ok(hudHit.point.z > 0.35 && hudHit.point.z > skirtHit.point.z + 0.05, 'visor deck protrudes boldly ahead of outer bevels');
    const slopeNorm = eyeSlopeHit.face.normal.clone().transformDirection(visorScreen.matrixWorld);
    assert.ok(Math.abs(slopeNorm.x) > 0.35, 'faceted 45-deg diamond eye slope has strong angled normal for crisp 3D volume');

    rc.set(new THREE.Vector3(5, 0.04, -0.08), new THREE.Vector3(-1, 0, 0));
    const rightSideHits = rc.intersectObjects(allMeshes, false);
    assert.equal(rightSideHits[0]?.object.parent, rightShield, 'right SECUDEX S-shield is clearly visible from the right side');
    const rightNorm = rightSideHits[0].face.normal.clone().transformDirection(rightSideHits[0].object.matrixWorld);
    assert.ok(rightNorm.x > 0.99 && Math.abs(rightNorm.z) < 0.01, 'right S-shield normal points purely outward (+X)');

    // Restore scale, summon and step into hovering to confirm projection capability and side-shield lock
    bodyPivot.scale.copy(savedScale);
    rig.assistantGroup.visible = false;
    rig.summon();
    for (let i = 0; i < 120; i++) rig.update(0.04, i * 0.04);
    assert.equal(rig.getMode(), 'hovering');
    assert.equal(projAnchor.visible, true, 'holographic projection deploys and remains functional');
    assert.ok(Math.abs(leftShield.rotation.y + Math.PI * 0.5) < 1e-6, 'left S-shield stays strictly flush during animation');
    assert.ok(Math.abs(rightShield.rotation.y - Math.PI * 0.5) < 1e-6, 'right S-shield stays strictly flush during animation');
  } finally {
    globalThis.window = prevWin;
    globalThis.document = prevDoc;
  }
});

test('integrated GPU profile keeps native-quality DPR (no blur), disables composer MSAA, lowers bloom buffer scale, and dynamic textures skip mipmaps', async () => {
  const THREE = await import('three');
  const { configureDynamicTexture } = await import('./src/core/textures.js');

  const igpuLaptop = getDeviceProfile({ width: 1562, height: 754, cores: 8, memoryGb: 8, isIntegratedGpu: true });
  const discretePc = getDeviceProfile({ width: 1920, height: 1080, cores: 12, memoryGb: 16, isIntegratedGpu: false });

  assert.equal(igpuLaptop.maxDpr, 1.25);
  assert.equal(igpuLaptop.msaaSamples, 0);
  assert.ok(igpuLaptop.bloomResolutionScale <= 0.25);
  assert.equal(discretePc.maxDpr, 1.5);
  assert.equal(discretePc.msaaSamples, 4);

  assert.equal(resolveRenderDpr({ devicePixelRatio: 1.23, maxDpr: 1.5, isIntegratedGpu: true }), 1.23);
  assert.equal(resolveRenderDpr({ devicePixelRatio: 1.0, maxDpr: 1.5, isIntegratedGpu: true }), 1);
  assert.equal(resolveRenderDpr({ devicePixelRatio: 0.75, maxDpr: 1.5, isIntegratedGpu: true }), 1);

  const tex = new THREE.Texture();
  configureDynamicTexture(tex, 2, true);
  assert.equal(tex.generateMipmaps, false);
  assert.equal(tex.minFilter, THREE.LinearFilter);
  assert.equal(tex.magFilter, THREE.LinearFilter);
  assert.equal(tex.anisotropy, 2);
  tex.dispose();
});

test('debugChangeContext records exact delta right before each ?debug=perf check and pins context before session-start on log trim', async () => {
  assert.equal(isDebugPerfQuery({ debug: 'perf' }), true);
  assert.equal(isDebugPerfQuery({ 'debug-perf': '' }), true);
  assert.equal(isDebugPerfQuery({ debug: 'other' }), false);
  assert.equal(isDebugPerfQuery({}), false);
  assert.equal(isDebugPerfQuery(new URLSearchParams('?debug=perf')), true);
  assert.equal(isDebugPerfQuery(new URLSearchParams('?debug-perf')), true);

  const numstat = parseNumstat('12\t4\tsrc/scene/roboMenuRig.js\n-\t-\tpublic/a.bin\n');
  assert.deepEqual(numstat['src/scene/roboMenuRig.js'], { added: 12, deleted: 4 });
  assert.deepEqual(numstat['public/a.bin'], { added: null, deleted: null });

  const hunks = parseDiffHunkContexts([
    'diff --git a/src/scene/roboMenuRig.js b/src/scene/roboMenuRig.js',
    '+++ b/src/scene/roboMenuRig.js',
    '@@ -960,5 +990,8 @@ function update(dt, t) {',
  ].join('\n'));
  assert.deepEqual(hunks['src/scene/roboMenuRig.js'], ['function update(dt, t) {']);

  const delta = diffFileSnapshots(
    { 'a.js': { hash: '111', mtimeMs: 10 }, 'b.js': { hash: '222', mtimeMs: 20 } },
    { 'a.js': { hash: '111', mtimeMs: 10 }, 'c.js': { hash: '333', mtimeMs: 30 } }
  );
  assert.deepEqual(delta, { added: ['c.js'], modified: [], deleted: ['b.js'] });

  const tmpDir = await fs.mkdtemp(path.join(os.tmpdir(), 'secudex-ctx-'));
  try {
    const stateFile = path.join(tmpDir, 'debug.log.state.json');
    await fs.writeFile(path.join(tmpDir, 'alpha.js'), 'export const a = 1;\n');
    await fs.writeFile(path.join(tmpDir, 'beta.js'), 'export const b = 2;\n');

    const first = await buildChangeContextEntry({
      projectDir: tmpDir,
      stateFilePath: stateFile,
      trigger: 'page-open',
      requestUrl: '/?debug=perf',
      nowIso: '2026-12-03T07:30:00.000Z',
    });
    assert.equal(first.type, 'change-context');
    assert.ok(first.message.includes('url: /?debug=perf'));

    await fs.writeFile(path.join(tmpDir, 'beta.js'), 'export const b = 42;\n');
    await fs.writeFile(path.join(tmpDir, 'gamma.js'), 'export const c = 3;\n');

    const second = await buildChangeContextEntry({
      projectDir: tmpDir,
      stateFilePath: stateFile,
      trigger: 'page-open',
      requestUrl: '/?debug=perf',
      nowIso: '2026-12-03T07:35:00.000Z',
    });
    assert.equal(second.type, 'change-context');
    assert.ok(second.message.includes('2026-12-03T07:30:00.000Z'));
    assert.ok(second.message.includes('beta.js'));
    assert.ok(second.message.includes('gamma.js'));
    assert.ok(!second.message.includes('alpha.js'));
    assert.ok(second.stack.includes('[mod] beta.js'));
    assert.ok(second.stack.includes('[add] gamma.js'));

    const third = await buildChangeContextEntry({
      projectDir: tmpDir,
      stateFilePath: stateFile,
      trigger: 'page-open',
      requestUrl: '/?debug=perf',
      nowIso: '2026-12-03T07:36:00.000Z',
    });
    assert.ok(third.message.includes('новых правок нет'));
  } finally {
    await fs.rm(tmpDir, { recursive: true, force: true });
  }

  const lines = [
    JSON.stringify({ type: 'server-start', message: 'srv' }),
    JSON.stringify({ type: 'change-context', message: 'ctx-1' }),
    JSON.stringify({ type: 'session-start', message: 'ses-1' }),
    ...Array.from({ length: 12 }, (_, i) => JSON.stringify({ type: 'slow-frame', message: `f-${i}` })),
  ];
  const trimmed = trimDebugLogLines(lines, 10);
  assert.equal(trimmed.length, 10);
  assert.ok(trimmed[0].includes('"type":"change-context"'));
  assert.ok(trimmed[1].includes('"type":"session-start"'));
  assert.ok(trimmed[trimmed.length - 1].includes('f-11'));
});

test('Block 3.1: balance bar moves from cyber-scales to front upper cube beam with integer-percent cache and generateMipmaps=false', async () => {
  const THREE = await import('three');
  const prevDoc = globalThis.document;
  const grad = { addColorStop() {} };
  const makeCtx = () => ({
    save() {}, restore() {}, clearRect() {}, fillRect() {}, strokeRect() {},
    beginPath() {}, closePath() {}, moveTo() {}, lineTo() {}, arc() {},
    fill() {}, stroke() {}, setTransform() {}, scale() {},
    strokeText() {}, fillText() {},
    measureText: (txt) => ({ width: String(txt).length * 20 }),
    getImageData: (_x, _y, w, h) => ({ data: new Uint8ClampedArray(w * h * 4) }),
    createLinearGradient: () => grad,
    createRadialGradient: () => grad,
  });
  globalThis.document = {
    createElement(tag) {
      return tag === 'canvas' ? { width: 256, height: 256, getContext: makeCtx } : {};
    },
  };

  try {
    const { createCubeRig } = await import('./src/scene/cubeRig.js');
    const { CUBE_HALF } = await import('./src/config/constants.js');
    const scene = new THREE.Scene();
    const rig = createCubeRig(scene, 4, null, null, false);

    assert.ok(rig.balanceBarMesh, 'cubeRig creates front upper beam balance bar mesh');
    assert.equal(rig.balanceBarMesh.name, 'CubeBeamBalanceBar');
    assert.equal(rig.balanceBarTex.generateMipmaps, false, 'dynamic balance bar disables mipmap regeneration');
    assert.equal(rig.balanceBarTex.minFilter, THREE.LinearFilter);
    assert.equal(rig.balanceBarTex.image.width, 1024);
    assert.equal(rig.balanceBarTex.image.height, 200);

    rig.balanceBarMesh.geometry.computeBoundingBox();
    const bb = rig.balanceBarMesh.geometry.boundingBox;
    const center = new THREE.Vector3();
    bb.getCenter(center);
    assert.ok(Math.abs(center.y - CUBE_HALF) < 0.12, 'balance bar sits on front upper horizontal beam');
    assert.ok(center.z > CUBE_HALF + 0.25, 'balance bar sits cleanly in front of the beam without z-fighting');
    assert.ok((bb.max.x - bb.min.x) > 3.2, 'balance bar is wide and prominent across the upper beam');

    // Strict integer-percentage redraw cache + visibility gated strictly after scales appear
    assert.equal(rig.balanceBarMesh.visible, false, 'balance bar stays hidden before cyber-scales appear');
    rig.updateBalanceBar(50, 50, 0.4);
    assert.equal(rig.balanceBarMesh.visible, false, 'balance bar remains hidden while scales are still materializing');
    assert.equal(rig.updateBalanceBar(50, 50, 1.0), false, 'unchanged 50/50 does not redraw');
    assert.equal(rig.balanceBarMesh.visible, true, 'balance bar appears once cyber-scales are deployed');
    assert.equal(rig.updateBalanceBar(50.2, 49.8, 1.0), false, 'sub-integer change rounding to same percent does not redraw');
    assert.equal(rig.updateBalanceBar(62, 38, 1.0), true, 'new integer percentage triggers redraw');
    assert.equal(rig.updateBalanceBar(62, 38, 1.0), false, 'repeated 62/38 is cached');
    assert.equal(rig.updateBalanceBar(84, 16, 1.0), true, 'final 84/16 triggers redraw');
    rig.updateBalanceBar(84, 16, 0.0);
    assert.equal(rig.balanceBarMesh.visible, false, 'balance bar hides again once scales disappear');

    // Red (Supplier) and Green (Client) stripes
    const cubeSrc = await fs.readFile(new URL('./src/scene/cubeRig.js', import.meta.url), 'utf8');
    assert.match(cubeSrc, /#ef4444/, 'supplier stripe uses red color');
    assert.match(cubeSrc, /#22c55e/, 'client stripe uses green color');

    // Scales in environment.js no longer carry the old header banner
    const envSrc = await fs.readFile(new URL('./src/scene/environment.js', import.meta.url), 'utf8');
    assert.doesNotMatch(envSrc, /balanceHeaderMesh/, 'old balanceHeaderMesh removed from cyber-scales');
  } finally {
    globalThis.document = prevDoc;
  }
});

test('Block 3.3: retro 7-segment timer math and optimized 3-draw-call deck-of-cards rig follow scan, wind-up, and flagship countdowns', async () => {
  // 1) Pure clock formatting and visibility after INTRO
  assert.equal(formatRetroTimerClock(7200), '02:00:00');
  assert.equal(formatRetroTimerClock(3600), '01:00:00');
  assert.equal(formatRetroTimerClock(3661), '01:01:01');
  assert.equal(formatRetroTimerClock(0), '00:00:00');

  assert.equal(shouldShowRetroTimer(false, STAGES.LOGO_PRELUDE, 2.0), false);
  assert.equal(shouldShowRetroTimer(false, STAGES.INTRO, STAGE_DURATIONS.intro - 0.1), false);
  assert.equal(shouldShowRetroTimer(false, STAGES.INTRO, STAGE_DURATIONS.intro), true);
  assert.equal(shouldShowRetroTimer(true, STAGES.SCAN, 0.5), true);
  assert.equal(shouldShowRetroTimer(true, STAGES.BEAM_ASCENT, 0.2), false);

  // 2) Proportional 02:00:00 -> 00:00:00 during SCAN
  const out = {};
  const scanStart = computeRetroTimerState({
    stage: STAGES.SCAN, pageIndex: 0, pageTimer: 0, hasPlayedStartupIntro: true,
  }, out);
  assert.equal(scanStart.seconds, RETRO_TIMER_SCAN_SECONDS);
  assert.equal(formatRetroTimerClock(scanStart.seconds), '02:00:00');
  assert.equal(scanStart.mode, 'scan');

  const scanMid = computeRetroTimerState({
    stage: STAGES.SCAN, pageIndex: 2, pageTimer: getPageDuration(2) * 0.5, hasPlayedStartupIntro: true,
  }, {});
  assert.ok(scanMid.seconds > 2400 && scanMid.seconds < 4800, 'counts down proportionally across all 5 pages');

  const scanEnd = computeRetroTimerState({
    stage: STAGES.SCAN,
    pageIndex: CONTRACT_PAGES.length - 1,
    pageTimer: getPageDuration(CONTRACT_PAGES.length - 1),
    hasPlayedStartupIntro: true,
  }, {});
  assert.equal(scanEnd.seconds, 0);
  assert.equal(formatRetroTimerClock(scanEnd.seconds), '00:00:00');

  // 3) Quick wind-up to 01:00:00 on SCAN_PAUSED
  const pauseStart = computeRetroTimerState({
    stage: STAGES.SCAN_PAUSED, stageTimer: 0, hasPlayedStartupIntro: true,
  }, {});
  const pauseMid = computeRetroTimerState({
    stage: STAGES.SCAN_PAUSED, stageTimer: RETRO_TIMER_WINDUP_SEC * 0.4, hasPlayedStartupIntro: true,
  }, {});
  const pauseDone = computeRetroTimerState({
    stage: STAGES.SCAN_PAUSED, stageTimer: RETRO_TIMER_WINDUP_SEC + 0.2, hasPlayedStartupIntro: true,
  }, {});
  assert.equal(pauseStart.seconds, 0);
  assert.ok(pauseMid.seconds > 0 && pauseMid.seconds < RETRO_TIMER_FLAGSHIP_SECONDS, 'rapidly winds up toward 01:00:00');
  assert.equal(pauseDone.seconds, RETRO_TIMER_FLAGSHIP_SECONDS);
  assert.equal(formatRetroTimerClock(pauseDone.seconds), '01:00:00');

  // 4) Rapid 01:00:00 -> 00:00:00 across TRANSFER -> ANALYSIS -> VERDICT
  const transferStart = computeRetroTimerState({
    stage: STAGES.TRANSFER, stageTimer: 0, hasPlayedStartupIntro: true,
  }, {});
  const analysisMid = computeRetroTimerState({
    stage: STAGES.ANALYSIS, stageTimer: STAGE_DURATIONS.analysis * 0.5, hasPlayedStartupIntro: true,
  }, {});
  const verdictState = computeRetroTimerState({
    stage: STAGES.VERDICT, stageTimer: 0.2, hasPlayedStartupIntro: true,
  }, {});
  assert.equal(transferStart.seconds, RETRO_TIMER_FLAGSHIP_SECONDS);
  assert.ok(analysisMid.seconds > 0 && analysisMid.seconds < 1800, 'continues counting down during flagship analysis');
  assert.equal(verdictState.seconds, 0);
  assert.equal(formatRetroTimerClock(verdictState.seconds), '00:00:00');

  // 5) Vertical larger 3D rig structure, 512x640 no-mipmap screen, turned toward camera, white labels above clock, 3 draw calls
  const THREE = await import('three');
  const prevDoc = globalThis.document;
  const drawnTexts = [];
  const makeCtx = () => ({
    fillStyle: '',
    strokeStyle: '',
    font: '',
    save() {}, restore() {}, fillRect() {}, strokeRect() {},
    beginPath() {}, closePath() {}, moveTo() {}, lineTo() {}, fill() {},
    setTransform() {},
    fillText(txt) { drawnTexts.push({ text: String(txt), fillStyle: this.fillStyle, font: this.font }); },
  });
  globalThis.document = {
    createElement(tag) {
      return tag === 'canvas' ? { width: 512, height: 640, getContext: makeCtx } : {};
    },
  };
  try {
    const { createRetroTimerRig } = await import('./src/scene/retroTimerRig.js');
    const scene = new THREE.Scene();
    const rig = createRetroTimerRig({ scene, maxAnisotropy: 2, isMobile: false });

    const meshes = [];
    rig.root.traverse((obj) => { if (obj.isMesh) meshes.push(obj); });
    assert.equal(meshes.length, 3, '2 merged body meshes + 1 dynamic LED screen mesh = 3 draw calls total');
    assert.equal(rig.screenTex.image.width, 512);
    assert.equal(rig.screenTex.image.height, 640);
    assert.ok(rig.screenTex.image.height > rig.screenTex.image.width, 'timer screen is vertical');
    assert.equal(rig.screenTex.generateMipmaps, false, 'LED screen skips mipmap regeneration');
    assert.equal(rig.screenTex.minFilter, THREE.LinearFilter);

    // Large white Russian labels displayed above the 7-segment clock
    assert.ok(drawnTexts.some((t) => t.text === 'Время сканирования' && t.fillStyle === '#ffffff'));
    assert.ok(drawnTexts.some((t) => t.text === '2 часа' && t.fillStyle === '#ffffff'));
    assert.ok(drawnTexts.some((t) => t.text === 'Время анализа' && t.fillStyle === '#ffffff'));
    assert.ok(drawnTexts.some((t) => t.text === '1 час' && t.fillStyle === '#ffffff'));

    // Hidden during INTRO fly-around
    rig.update({ visible: false, seconds: 7200, mode: 'standby', colonOn: true }, 0.016, 0.5);
    assert.equal(rig.root.visible, false);

    // Smoothly deploys left of platform and turned noticeably toward camera once visible
    const redrawsBefore = rig.getRedrawCount();
    for (let i = 0; i < 90; i++) {
      rig.update({ visible: true, seconds: 7200, mode: 'standby', colonOn: true }, 0.03, i * 0.03);
    }
    assert.equal(rig.root.visible, true);
    assert.ok(rig.root.position.x < -5.5, 'positioned cleanly to the left of the platform');
    assert.ok(rig.root.rotation.y >= 0.35, 'turned noticeably toward the camera');
    assert.equal(rig.getLastRenderedText(), '02:00:00');
    assert.equal(rig.getRedrawCount(), redrawsBefore, '0 redraws across 90 frames when displayed time is unchanged');

    rig.update({ visible: true, seconds: 7199, mode: 'scan', colonOn: true }, 0.016, 3.0);
    assert.equal(rig.getLastRenderedText(), '01:59:59');
    assert.equal(rig.getRedrawCount(), redrawsBefore + 1, 'redraws immediately when displayed time changes');
    rig.update({ visible: true, seconds: 7199, mode: 'scan', colonOn: true }, 0.016, 3.02);
    assert.equal(rig.getRedrawCount(), redrawsBefore + 1, 'caches repeated same-second frames');
  } finally {
    globalThis.document = prevDoc;
  }
});

test('Guide Board SECUDEX: camera steps back first, board builds at optimal readable scale with inserted image + analysis hotspot + close X + perched assistant', async () => {
  // 1) Inserted guide image asset exists in public/assets/guide-board.webp
  const assetStat = await fs.stat(new URL('./public/assets/guide-board.webp', import.meta.url));
  assert.ok(assetStat.size > 20000, 'inserted guide-board.webp image asset exists and is non-empty');

  // 2) Camera steps back from platform pose & gates platform UI while active
  const deskPose = getGuideBoardCameraPose(false);
  const mobPose = getGuideBoardCameraPose(true);
  assert.ok(deskPose.pos[2] > deskPose.platformPos[2] + 3.0, 'desktop camera steps back before board builds');
  assert.ok(mobPose.pos[2] > mobPose.platformPos[2] + 3.0, 'mobile camera steps back before board builds');

  assert.equal(isGuideBoardBlockingPlatformUi(GUIDE_BOARD_PHASES.STEPPING_BACK), true);
  assert.equal(isGuideBoardBlockingPlatformUi(GUIDE_BOARD_PHASES.BUILDING), true);
  assert.equal(isGuideBoardBlockingPlatformUi(GUIDE_BOARD_PHASES.OPEN), true);
  assert.equal(isGuideBoardBlockingPlatformUi(GUIDE_BOARD_PHASES.DONE), false);

  assert.equal(shouldShowAssistantCallButton(true, STAGES.INTRO, 20, STAGE_DURATIONS.intro, true), false, 'call button hidden while guide board is active');
  assert.equal(shouldShowAssistantCallButton(true, STAGES.INTRO, 20, STAGE_DURATIONS.intro, false), true, 'call button returns once guide board closes');
  assert.equal(shouldShowRetroTimer(true, STAGES.INTRO, 20, STAGE_DURATIONS.intro, true), false, 'retro timer holds off while guide board is active');
  assert.equal(shouldShowRetroTimer(true, STAGES.INTRO, 20, STAGE_DURATIONS.intro, false), true, 'retro timer appears once guide board closes');

  // 3) Optimal readable board transform on desktop & mobile + assistant hovering slightly above board
  const deskTf = computeGuideBoardTransform({
    camPos: { x: deskPose.pos[0], y: deskPose.pos[1], z: deskPose.pos[2] },
    lookAt: { x: deskPose.look[0], y: deskPose.look[1], z: deskPose.look[2] },
    fovDeg: 48,
    aspect: 16 / 9,
    isMobile: false,
  });
  assert.ok(deskTf.worldH / deskTf.visH > 0.60 && deskTf.worldH / deskTf.visH < 0.74, 'desktop board fills optimal readable height');
  assert.ok(deskTf.assistantY > deskTf.boardY + deskTf.worldH * 0.5, 'assistant perches above the top edge of the guide board');
  assert.ok(deskTf.assistantZ < deskTf.boardZ, 'assistant sits slightly behind the guide board so it never overlaps the header logo');

  const mobTf = computeGuideBoardTransform({
    camPos: { x: mobPose.pos[0], y: mobPose.pos[1], z: mobPose.pos[2] },
    lookAt: { x: mobPose.look[0], y: mobPose.look[1], z: mobPose.look[2] },
    fovDeg: 48,
    aspect: 9 / 19.5,
    isMobile: true,
  });
  assert.ok(mobTf.worldW <= mobTf.visW * 0.90, 'mobile board never overflows screen width');
  assert.ok(mobTf.assistantY > mobTf.boardY + mobTf.worldH * 0.5, 'mobile assistant perches above top edge');
  assert.ok(mobTf.assistantZ < mobTf.boardZ, 'mobile assistant sits slightly behind the guide board');

  // 4) 3D Guide Board rig structure: image slot, SECUDEX header, close X button, and ONLY analysis hotspot active
  const THREE = await import('three');
  const prevDoc = globalThis.document;
  const grad = { addColorStop() {} };
  const makeCtx = () => ({
    save() {}, restore() {}, clearRect() {}, fillRect() {}, strokeRect() {},
    beginPath() {}, closePath() {}, moveTo() {}, lineTo() {}, fill() {}, stroke() {},
    setTransform() {}, fillText() {}, createLinearGradient: () => grad,
  });
  globalThis.document = {
    createElement(tag) {
      return tag === 'canvas' ? { width: 256, height: 256, getContext: makeCtx } : {};
    },
  };
  try {
    const { createGuideBoardRig, DEFAULT_GUIDE_HOTSPOTS } = await import('./src/scene/guideBoardRig.js');
    const scene = new THREE.Scene();
    const rig = createGuideBoardRig({ scene, maxAnisotropy: 2 });

    assert.equal(DEFAULT_GUIDE_HOTSPOTS.length, 3, 'financial_guarantee, analysis, and lawyer_participation hotspots are enabled');
    assert.deepEqual(
      DEFAULT_GUIDE_HOTSPOTS.map((h) => h.id),
      ['financial_guarantee', 'analysis', 'lawyer_participation'],
      'row 01 ("Финансовая гарантия"), row 02 ("Как работает анализ"), and row 03 ("Участие юриста") are clickable'
    );
    assert.equal(rig.getOverlayEntries().length, 3);
    assert.equal(rig.closeBtnMesh.userData.guideBtnId, 'close', 'close X button is wired');
    assert.ok(rig.imageSlotMesh, 'reusable image slot mesh exists for inserted slide layouts');
    assert.ok(rig.headerMesh, 'top SECUDEX logo header mesh exists');

    // Board does NOT build during STEPPING_BACK — only after stepping back finishes
    rig.setAnchorTransform(deskTf, new THREE.Quaternion());
    rig.setPhase(GUIDE_BOARD_PHASES.STEPPING_BACK);
    rig.update(0.25, 1.0);
    assert.equal(rig.root.visible, false, 'board stays hidden while camera is stepping back');

    rig.setPhase(GUIDE_BOARD_PHASES.BUILDING);
    for (let i = 0; i < 40; i++) rig.update(0.03, 1.0 + i * 0.03);
    assert.equal(rig.root.visible, true, 'board unfolds smoothly after camera step-back');
    assert.equal(rig.isOpen(), true, 'board reaches open interactive state');

    rig.setPhase(GUIDE_BOARD_PHASES.CLOSING);
    for (let i = 0; i < 20; i++) rig.update(0.03, 3.0 + i * 0.03);
    assert.equal(rig.root.visible, false, 'board hides cleanly when closed');
  } finally {
    globalThis.document = prevDoc;
  }

  // 5) Assistant guide_perch mode & manual summon wiring verified in source
  const assistantSrc = await fs.readFile(new URL('./src/scene/assistantRig.js', import.meta.url), 'utf8');
  assert.match(assistantSrc, /function enterGuidePerch/, 'assistant supports automatic perch above guide board');
  assert.match(assistantSrc, /mode === 'guide_perch'/, 'assistant animates hovering over guide board');
  assert.match(assistantSrc, /triggerGreetingSpeech\(\{ silentNoKeyModal: true \}\)/, 'assistant triggers hidden greeting prompt automatically above guide board');
  assert.match(assistantSrc, /function leaveGuidePerch/, 'assistant departs when guide board closes so manual summon works later');
});

test('Guide Board uses real SECUDEX logo asset and Guide Return Pillar stands grounded right of platform with 3D shield and button', async () => {
  const { LOGO_ASSET_URL } = await import('./src/config/constants.js');
  const logoStat = await fs.stat(new URL(`./public${LOGO_ASSET_URL}`, import.meta.url));
  assert.ok(logoStat.size > 10000, 'real SECUDEX logo asset exists in public/assets/aistudio');

  const guideBoardSrc = await fs.readFile(new URL('./src/scene/guideBoardRig.js', import.meta.url), 'utf8');
  assert.match(guideBoardSrc, /LOGO_ASSET_URL/, 'guide board header uses real LOGO_ASSET_URL');
  assert.doesNotMatch(guideBoardSrc, /SHIELD_TOP/, 'hand-drawn polygon shield removed from guide board header');

  // Visibility gating for the standing return pillar
  assert.equal(shouldShowGuideReturnPillar(false, STAGES.LOGO_PRELUDE, 2, STAGE_DURATIONS.intro, false), false, 'pillar hidden during prelude');
  assert.equal(shouldShowGuideReturnPillar(false, STAGES.INTRO, 1.0, STAGE_DURATIONS.intro, false), false, 'pillar hidden during startup flyaround');
  assert.equal(shouldShowGuideReturnPillar(true, STAGES.INTRO, 1.0, STAGE_DURATIONS.intro, true), false, 'pillar hidden while guide board is already open');
  assert.equal(shouldShowGuideReturnPillar(true, STAGES.INTRO, 1.0, STAGE_DURATIONS.intro, false), true, 'pillar visible on platform after guide board closes');
  assert.equal(shouldShowGuideReturnPillar(true, STAGES.SCAN, 2.0, STAGE_DURATIONS.intro, false), true, 'pillar remains available during platform analysis stages');
  assert.equal(shouldShowGuideReturnPillar(true, STAGES.BEAM_ASCENT, 1.0, STAGE_DURATIONS.intro, false), false, 'pillar hidden during polar finale');

  const THREE = await import('three');
  const prevDoc = globalThis.document;
  const grad = { addColorStop() {} };
  const makeCtx = () => ({
    save() {}, restore() {}, clearRect() {}, fillRect() {}, strokeRect() {},
    beginPath() {}, closePath() {}, moveTo() {}, lineTo() {}, arc() {}, fill() {}, stroke() {},
    setTransform() {}, fillText() {}, createLinearGradient: () => grad,
  });
  globalThis.document = {
    createElement(tag) {
      return tag === 'canvas' ? { width: 512, height: 420, getContext: makeCtx } : {};
    },
  };
  try {
    const { createGuideReturnPillarRig, GUIDE_RETURN_PILLAR_FLOOR_Y } = await import('./src/scene/guideReturnPillarRig.js');
    const scene = new THREE.Scene();
    const rig = createGuideReturnPillarRig({ scene, maxAnisotropy: 2, isMobile: false });

    assert.ok(rig.root.position.x > 6.0, 'pillar stands to the right of the platform');
    assert.equal(rig.root.position.y, GUIDE_RETURN_PILLAR_FLOOR_Y, 'pillar root anchored directly on coordinate floor');

    rig.bodyMesh.geometry.computeBoundingBox();
    const minY = rig.bodyMesh.geometry.boundingBox.min.y;
    assert.ok(Math.abs(minY) < 0.02, `pillar base rests flush on floor (minY=${minY.toFixed(4)}) without levitating`);

    assert.equal(rig.btnScreenMesh.userData.guideReturnHit, true, 'return button panel is interactive');
    assert.equal(rig.shieldMesh.userData.guideReturnHit, true, '3D SECUDEX shield emblem is interactive');
    assert.ok(rig.shieldGroup.position.y > 4.5, 'pillar stands tall with SECUDEX shield mounted at top');

    for (let i = 0; i < 40; i++) rig.update(true, 0.05, i * 0.05);
    assert.equal(rig.root.visible, true, 'pillar becomes visible when active');
    assert.equal(rig.root.position.y, GUIDE_RETURN_PILLAR_FLOOR_Y, 'pillar never levitates during update');

    for (let i = 0; i < 40; i++) rig.update(false, 0.05, 2.0 + i * 0.05);
    assert.equal(rig.root.visible, false, 'pillar hides cleanly when guide board opens');
  } finally {
    globalThis.document = prevDoc;
  }
});

test('Side Seed Scenes: Financial Guarantee turns -90° LEFT and Lawyer Participation turns +90° RIGHT in place, assistant lands in square and folds into metallic capsule seed', async () => {
  const deskPose = getGuideBoardCameraPose(false);
  const camPos = { x: deskPose.pos[0], y: deskPose.pos[1], z: deskPose.pos[2] };
  const lookAt = { x: deskPose.look[0], y: deskPose.look[1], z: deskPose.look[2] };

  // 1) Financial Guarantee turns LEFT (-90°, turnSign = -1) while Lawyer Participation turns RIGHT (+90°, turnSign = +1)
  const leftAnchor = computeFinancialGuaranteeSceneAnchor({
    camPos,
    lookAt,
    floorY: FINANCIAL_GUARANTEE_FLOOR_Y,
    isMobile: false,
    turnSign: -1,
    startAssistantPos: { x: 0, y: 3.4, z: 14.0 },
    startAssistantScale: 0.66,
  });
  const rightAnchor = computeFinancialGuaranteeSceneAnchor({
    camPos,
    lookAt,
    floorY: FINANCIAL_GUARANTEE_FLOOR_Y,
    isMobile: false,
    turnSign: 1,
    startAssistantPos: { x: 0, y: 3.4, z: 14.0 },
    startAssistantScale: 0.66,
  });

  assert.ok(leftAnchor.fwd90X < -0.999 && Math.abs(leftAnchor.fwd90Z) < 1e-6, 'Financial Guarantee turns exact -90° LEFT (-X)');
  assert.ok(rightAnchor.fwd90X > 0.999 && Math.abs(rightAnchor.fwd90Z) < 1e-6, 'Lawyer Participation turns exact +90° RIGHT (+X)');
  assert.ok(leftAnchor.squareX < camPos.x, 'Financial Guarantee landing square sits to the left of camera');
  assert.ok(rightAnchor.squareX > camPos.x, 'Lawyer Participation landing square sits to the right of camera');

  // Verify symmetric opposite bank roll mid-turn
  const midL = computeFinancialGuaranteeState(FINANCIAL_TURN_SEC * 0.5, leftAnchor, {});
  const midR = computeFinancialGuaranteeState(FINANCIAL_TURN_SEC * 0.5, rightAnchor, {});
  assert.ok(midL.bankRoll * midR.bankRoll < 0, 'left and right 90° camera pans bank symmetrically in opposite directions');
  assert.ok(midL.assistantRotZ * midR.assistantRotZ < 0, 'assistant banks symmetrically in opposite directions on left vs right flight');

  // 2) Full timeline verification for BOTH left (-90°) and right (+90°) anchors
  for (const anchor of [leftAnchor, rightAnchor]) {
    const dotHoriz = anchor.fwd0X * anchor.fwd90X + anchor.fwd0Z * anchor.fwd90Z;
    assert.ok(Math.abs(dotHoriz) < 1e-6, `90-degree turn vectors must be strictly orthogonal (dot=${dotHoriz})`);
    assert.ok(Math.abs(Math.hypot(anchor.fwd90X, anchor.fwd90Z) - 1) < 1e-6, 'fwd90 is unit length');
    assert.equal(anchor.squareY, FINANCIAL_GUARANTEE_FLOOR_Y, 'landing square rests directly on coordinate floor');

    const st = {};
    let maxBank = 0;
    for (let i = 0; i <= 120; i++) {
      const t = i * 0.05;
      computeFinancialGuaranteeState(t, anchor, st);
      assert.equal(st.camX, anchor.camPosX, 'camera X stays strictly in place');
      assert.equal(st.camY, anchor.camPosY, 'camera Y stays strictly in place');
      assert.equal(st.camZ, anchor.camPosZ, 'camera Z stays strictly in place');
      maxBank = Math.max(maxBank, Math.abs(st.bankRoll));
    }
    assert.ok(maxBank > 0.01 && maxBank < 0.04, 'subtle cinematic bank roll occurs mid-pan');

    // Check exact ±90° settled look direction at FINANCIAL_TURN_SEC
    computeFinancialGuaranteeState(FINANCIAL_TURN_SEC, anchor, st);
    const lx = st.lookX - st.camX;
    const lz = st.lookZ - st.camZ;
    const lLen = Math.hypot(lx, lz);
    assert.ok(Math.abs(lx / lLen - anchor.fwd90X) < 1e-5, 'camera finishes turned exact ±90° along X');
    assert.ok(Math.abs(lz / lLen - anchor.fwd90Z) < 1e-5, 'camera finishes turned exact ±90° along Z');
    assert.ok(Math.abs(st.bankRoll) < 1e-6, 'camera bank roll resolves cleanly to 0 at end of turn');

    // Check arrival above center of square at FINANCIAL_FLIGHT_END_SEC
    computeFinancialGuaranteeState(FINANCIAL_FLIGHT_END_SEC, anchor, st);
    assert.ok(Math.abs(st.assistantX - anchor.squareX) < 1e-4, 'assistant arrives dead center X over square');
    assert.ok(Math.abs(st.assistantZ - anchor.squareZ) < 1e-4, 'assistant arrives dead center Z over square');
    assert.ok(Math.abs(st.assistantY - anchor.hoverY) < 1e-4, 'assistant hovers cleanly at hoverY before descent');
    assert.equal(st.assistantVisible, true, 'assistant visible during hover');

    // Check touchdown in square at FINANCIAL_DESCEND_END_SEC
    computeFinancialGuaranteeState(FINANCIAL_DESCEND_END_SEC, anchor, st);
    assert.ok(Math.abs(st.assistantY - anchor.landY) < 1e-4, 'assistant descends into square landing height');
    assert.equal(st.phase, FINANCIAL_GUARANTEE_PHASES.FOLDING, 'enters folding phase right after landing');

    // Check final folded metallic capsule seed state at FINANCIAL_FOLD_END_SEC
    computeFinancialGuaranteeState(FINANCIAL_FOLD_END_SEC + 0.2, anchor, st);
    assert.equal(st.phase, FINANCIAL_GUARANTEE_PHASES.SEED_REST, 'settles in SEED_REST phase');
    assert.equal(st.assistantVisible, false, 'assistant is fully enclosed inside metallic capsule seed');
    assert.equal(st.seedVisible, true, 'metallic capsule seed is visible at rest');
    assert.equal(st.petalClose, 1, 'all 4 metallic petals fully closed');
    assert.equal(st.capLock, 1, 'both chrome polar caps locked shut');
    assert.equal(st.ringLock, 1, 'equatorial locking ring rotated into detent');
    assert.equal(st.squareLock, 1, 'landing square corner clamps locked');
  }

  // 3) Single reused 3D FinancialSeedRig works identically for left (-90°) and right (+90°) anchors (0 duplicate draw calls)
  const THREE = await import('three');
  const { createFinancialSeedRig } = await import('./src/scene/financialSeedRig.js');
  const scene = new THREE.Scene();
  const rig = createFinancialSeedRig({ scene, isMobile: false });
  rig.cradleBodyMesh.geometry.computeBoundingBox();
  const cradleMinY = rig.cradleBodyMesh.geometry.boundingBox.min.y;
  assert.ok(cradleMinY >= -0.005 && cradleMinY <= 0.01, `landing square cradle rests flush on floor (minY=${cradleMinY.toFixed(4)})`);
  assert.equal(rig.petalMeshes.length, 4, 'capsule seed has 4 articulated solid metallic hull petals');
  assert.equal(rig.cornerClampsInst.count, 4, '4 landing square corner clamps batched into 1 InstancedMesh draw call');

  const st = {};
  for (const anchor of [leftAnchor, rightAnchor]) {
    rig.setAnchor(anchor);
    computeFinancialGuaranteeState(FINANCIAL_FOLD_END_SEC + 0.5, anchor, st);
    rig.update(st, 6.0);
    assert.equal(rig.root.visible, true, 'financialSeedRig visible during SEED_REST');
    assert.equal(rig.root.position.x, anchor.squareX, 'reused rig moves seamlessly to target side anchor');
    assert.equal(rig.seedGroup.visible, true, 'metallic capsule seed visible');
    assert.ok(Math.abs(rig.lockRingMesh.rotation.x - Math.PI * 0.25) < 1e-4, 'lock ring rotates exact 45° when locked');
    assert.ok(Math.abs(rig.polarCapLeft.position.x) < 1e-4 && Math.abs(rig.polarCapRight.position.x) < 1e-4, 'polar end-caps flush locked');
    for (const pm of rig.petalMeshes) {
      assert.ok(pm.position.length() < 1e-4, 'metallic petals close flush with zero open gap');
    }
  }

  rig.hide();
  assert.equal(rig.root.visible, false, 'financialSeedRig hides cleanly on exit');

  // 4) Wiring verification across guideBoardRig, assistantRig, stageRunner, and main
  const [guideSrc, assistantSrc, runnerSrc, mainSrc] = await Promise.all([
    fs.readFile(new URL('./src/scene/guideBoardRig.js', import.meta.url), 'utf8'),
    fs.readFile(new URL('./src/scene/assistantRig.js', import.meta.url), 'utf8'),
    fs.readFile(new URL('./src/stages/stageRunner.js', import.meta.url), 'utf8'),
    fs.readFile(new URL('./src/main.js', import.meta.url), 'utf8'),
  ]);
  assert.match(guideSrc, /onSelectFinancialGuarantee/, 'guideBoardRig dispatches Financial Guarantee click');
  assert.match(guideSrc, /onSelectLawyerParticipation/, 'guideBoardRig dispatches Lawyer Participation click');
  assert.match(assistantSrc, /mode === 'financial_seed'/, 'assistantRig implements financial_seed mode');
  assert.match(runnerSrc, /openSideSeedScene\(\{\s*turnSign:\s*-1,\s*scenario:\s*'financial_guarantee'/, 'Financial Guarantee turns left (-90°)');
  assert.match(runnerSrc, /openSideSeedScene\(\{\s*turnSign:\s*1,\s*scenario:\s*'lawyer_participation'/, 'Lawyer Participation turns right (+90°)');
  assert.match(mainSrc, /onSelectLawyerParticipation/, 'main.js wires Lawyer Participation board button');
  assert.match(mainSrc, /createFinancialSeedRig/, 'main.js instantiates and prewarms single shared financialSeedRig');
});

test('Financial Guarantee 1st-floor Techno-Room: exact 2s static-camera capsule warmup -> transforms into Central Thrust Techno-Lift + Rear Block + Right Block with exact 3D SECUDEX Shield', async () => {
  const deskPose = getGuideBoardCameraPose(false);
  const camPos = { x: deskPose.pos[0], y: deskPose.pos[1], z: deskPose.pos[2] };
  const lookAt = { x: deskPose.look[0], y: deskPose.look[1], z: deskPose.look[2] };

  assert.equal(FINANCIAL_SEED_WARMUP_SEC, 2.0, 'capsule warmup pause is strictly 2 seconds');
  assert.ok(
    Math.abs(FINANCIAL_WARMUP_END_SEC - (FINANCIAL_FOLD_END_SEC + 2.0)) < 1e-6,
    'room transformation begins exactly 2s after capsule fold completes'
  );

  // 1) Wide static framing is set immediately for enableRoomBuild = true (desktop & mobile)
  const roomAnchor = computeFinancialGuaranteeSceneAnchor({
    camPos,
    lookAt,
    floorY: FINANCIAL_GUARANTEE_FLOOR_Y,
    isMobile: false,
    turnSign: -1,
    enableRoomBuild: true,
    startAssistantPos: { x: 0, y: 3.4, z: 14.0 },
    startAssistantScale: 0.66,
  });
  const seedOnlyAnchor = computeFinancialGuaranteeSceneAnchor({
    camPos,
    lookAt,
    floorY: FINANCIAL_GUARANTEE_FLOOR_Y,
    isMobile: false,
    turnSign: 1,
    enableRoomBuild: false,
  });
  assert.ok(roomAnchor.stageDist > seedOnlyAnchor.stageDist, 'room scene uses wider camera distance immediately so full structure fits in view');
  assert.ok(roomAnchor.look90Y > seedOnlyAnchor.look90Y, 'room scene aims higher to frame 1st-floor structure vertically');

  // 2) Camera stays 100% STATIC throughout SEED_WARMUP, ROOM_TRANSFORM, and ROOM_READY
  const stTurnEnd = computeFinancialGuaranteeState(FINANCIAL_TURN_SEC, roomAnchor, {});
  const st = {};
  for (let t = FINANCIAL_FOLD_END_SEC; t <= FINANCIAL_ROOM_BUILD_END_SEC + 1.0; t += 0.15) {
    computeFinancialGuaranteeState(t, roomAnchor, st);
    assert.equal(st.camX, roomAnchor.camPosX, 'camera X stays strictly static during warmup & transform');
    assert.equal(st.camY, roomAnchor.camPosY, 'camera Y stays strictly static during warmup & transform');
    assert.equal(st.camZ, roomAnchor.camPosZ, 'camera Z stays strictly static during warmup & transform');
    assert.ok(Math.abs(st.lookX - stTurnEnd.lookX) < 1e-6, 'camera lookX stays strictly static after turn');
    assert.ok(Math.abs(st.lookY - stTurnEnd.lookY) < 1e-6, 'camera lookY stays strictly static after turn');
    assert.ok(Math.abs(st.lookZ - stTurnEnd.lookZ) < 1e-6, 'camera lookZ stays strictly static after turn');
    assert.ok(Math.abs(st.bankRoll) < 1e-6, 'camera bankRoll stays strictly 0 during warmup & transform');
  }

  // 3) Verify exact phase transitions: SEED_WARMUP -> ROOM_TRANSFORM -> ROOM_READY
  const stWarmMid = computeFinancialGuaranteeState(FINANCIAL_FOLD_END_SEC + 1.0, roomAnchor, {});
  assert.equal(stWarmMid.phase, FINANCIAL_GUARANTEE_PHASES.SEED_WARMUP, '1s after fold is in SEED_WARMUP');
  assert.ok(stWarmMid.warmupProgress > 0.45 && stWarmMid.warmupProgress < 0.55, 'warmupProgress tracks 2s interval');
  assert.equal(stWarmMid.roomBuildProgress, 0, 'room has not started building during 2s warmup');
  assert.equal(stWarmMid.seedVisible, true, 'capsule remains visible during warmup');
  assert.ok(stWarmMid.blueprintReveal > 0.1, 'floor blueprint contour illuminates during warmup');

  const stBuildMid = computeFinancialGuaranteeState(FINANCIAL_WARMUP_END_SEC + FINANCIAL_ROOM_BUILD_SEC * 0.55, roomAnchor, {});
  assert.equal(stBuildMid.phase, FINANCIAL_GUARANTEE_PHASES.ROOM_TRANSFORM, 'mid-build is in ROOM_TRANSFORM');
  assert.ok(stBuildMid.centralBuild > 0.8, 'central lift bay unfolds first');
  assert.ok(stBuildMid.liftBuild > 0.4, 'techno-lift carriage unfolds onto shaft rails');
  assert.ok(stBuildMid.rearBuild > 0.2, 'rear block begins unfolding behind central bay');
  assert.ok(stBuildMid.rightBuild > 0.05, 'right block begins unfolding to the right');

  const stReady = computeFinancialGuaranteeState(FINANCIAL_ROOM_BUILD_END_SEC + 0.5, roomAnchor, {});
  assert.equal(stReady.phase, FINANCIAL_GUARANTEE_PHASES.ROOM_READY, 'settles cleanly in ROOM_READY');
  assert.equal(stReady.centralBuild, 1, 'central lift bay 100% assembled');
  assert.equal(stReady.liftBuild, 1, 'techno-lift carriage 100% assembled');
  assert.equal(stReady.rearBuild, 1, 'rear block 100% assembled');
  assert.equal(stReady.rightBuild, 1, 'right block 100% assembled');
  assert.equal(stReady.shieldReveal, 1, '3D SECUDEX shield 100% revealed in right block');
  assert.equal(stReady.liftThrust, 1, 'central techno-lift active thrust engaged at 100%');
  assert.equal(stReady.seedVisible, false, 'capsule seed cleanly integrated into floor deck');
  assert.equal(stReady.blueprintReveal, 0, 'temporary blueprint plane fades to 0 overdraw at rest');

  // 4) Verify 3D FinancialRoomRig geometry grounding, spatial placement, and zero-allocation updates
  const THREE = await import('three');
  const { createFinancialRoomRig } = await import('./src/scene/financialRoomRig.js');
  const scene = new THREE.Scene();
  const roomRig = createFinancialRoomRig({ scene, isMobile: false });
  roomRig.setAnchor(roomAnchor);

  for (const [label, mesh] of [
    ['central bay', roomRig.centralDarkMesh],
    ['rear block', roomRig.rearDarkMesh],
    ['right block', roomRig.rightDarkMesh],
  ]) {
    mesh.geometry.computeBoundingBox();
    const bb = mesh.geometry.boundingBox;
    assert.ok(bb.min.y >= -0.005 && bb.min.y <= 0.01, `${label} rests strictly flush on floor (minY=${bb.min.y.toFixed(4)})`);
  }

  // Verify rear block is behind central bay (-Z) and right block + wall-mounted wide teardrop S-shield are on the right (+X)
  roomRig.rearDarkMesh.geometry.computeBoundingBox();
  roomRig.rightDarkMesh.geometry.computeBoundingBox();
  assert.ok(roomRig.rearDarkMesh.geometry.boundingBox.max.z < -1.5, 'rear block sits behind central lift bay (-Z)');
  assert.ok(roomRig.rightDarkMesh.geometry.boundingBox.min.x > 1.7, 'right block sits to the right of central lift bay (+X)');
  assert.ok(roomRig.shieldContainer.position.x > 2.5, '3D SECUDEX S-shield mounted inside right block (+X)');
  assert.ok(roomRig.shieldContainer.position.z < -1.1, '3D SECUDEX S-shield is mounted flat on the far rear wall of the right block (not floating in mid-air)');
  assert.ok(roomRig.shieldContainer.position.y > 1.2 && roomRig.shieldContainer.position.y < 2.4, '3D SECUDEX S-shield mounted at center height on right back wall');
  assert.ok(roomRig.shieldMesh.geometry.getAttribute('color'), '3D SECUDEX S-shield preserves metallic vertex-color shading');
  roomRig.shieldMesh.geometry.computeBoundingBox();
  const sbb = roomRig.shieldMesh.geometry.boundingBox;
  const shieldRatio = (sbb.max.x - sbb.min.x) / (sbb.max.y - sbb.min.y);
  assert.ok(shieldRatio > 0.85 && shieldRatio < 1.05, `wide teardrop S-shield keeps slightly wider teardrop proportions (w/h=${shieldRatio.toFixed(3)})`);
  assert.ok(roomRig.shieldMesh.material.metalness >= 0.9, '3D SECUDEX S-shield has high metallic finish');
  assert.ok(roomRig.shieldMesh.material.emissiveIntensity <= 0.08, '3D SECUDEX S-shield is wall-mounted without bright neon self-glow');
  assert.equal(roomRig.armorNormalTex, null, 'room uses clean architectural graphite without heavy cassette normal map');
  assert.equal(roomRig.armorOrmTex, null, 'room uses clean architectural graphite without heavy cassette ORM map');

  roomRig.update(stReady, 12.0);
  const posAt12 = roomRig.shieldContainer.position.clone();
  roomRig.update(stReady, 14.5);
  assert.ok(roomRig.shieldContainer.position.distanceTo(posAt12) < 1e-6, 'wall-mounted S-shield stays stationary (does not float or bob)');
  assert.equal(roomRig.shieldContainer.rotation.y, 0, 'wall-mounted S-shield does not spin on the wall');
  assert.equal(roomRig.root.visible, true, 'financialRoomRig visible in ROOM_READY');
  assert.equal(roomRig.centralGroup.visible, true, 'central lift bay visible');
  assert.equal(roomRig.liftCarriageGroup.visible, true, 'techno-lift carriage visible');
  assert.equal(roomRig.thrustPlumeMesh.visible, true, 'active thrust plumes visible under techno-lift');
  assert.equal(roomRig.rearBlockGroup.visible, true, 'rear block visible');
  assert.equal(roomRig.rightBlockGroup.visible, true, 'right block visible');
  assert.equal(roomRig.shieldContainer.visible, true, '3D SECUDEX shield visible');
  assert.equal(roomRig.blueprintMesh.visible, false, 'blueprint floor plane hidden at rest (0 overdraw)');

  roomRig.hide();
  assert.equal(roomRig.root.visible, false, 'financialRoomRig hides cleanly on exit');

  // 5) Verify wiring in stageRunner.js and main.js (only financial_guarantee triggers room build, prewarmed at startup)
  const [runnerSrc, mainSrc] = await Promise.all([
    fs.readFile(new URL('./src/stages/stageRunner.js', import.meta.url), 'utf8'),
    fs.readFile(new URL('./src/main.js', import.meta.url), 'utf8'),
  ]);
  assert.match(runnerSrc, /enableRoomBuild\s*=\s*scenario\s*===\s*'financial_guarantee'/, 'only Financial Guarantee enables 1st-floor room transform');
  assert.match(runnerSrc, /financialRoomRig\?\.update\?\./, 'stageRunner updates financialRoomRig');
  assert.match(mainSrc, /createFinancialRoomRig/, 'main.js instantiates financialRoomRig');
  assert.match(mainSrc, /financialRoomRig\.root/, 'main.js prewarms financialRoomRig at startup');
});

test('Financial Guarantee Scenario 1 (1st floor) & Floor 2 Courtroom: pure math, single violet shield pulse -> steady glow, voice-only prompt, 3D rigs & wiring', async () => {
  const deskPose = getGuideBoardCameraPose(false);
  const anchor = computeFinancialGuaranteeSceneAnchor({
    camPos: { x: deskPose.pos[0], y: deskPose.pos[1], z: deskPose.pos[2] },
    lookAt: { x: deskPose.look[0], y: deskPose.look[1], z: deskPose.look[2] },
    floorY: FINANCIAL_GUARANTEE_FLOOR_Y,
    isMobile: false,
    turnSign: -1,
    enableRoomBuild: true,
  });

  // 1) Inactive Scenario 1 returns all zeros
  const idleS1 = computeFinancialScenario1State(5.0, false, {});
  assert.equal(idleS1.active, false);
  assert.equal(idleS1.rearDoorsOpen, 0);
  assert.equal(idleS1.contractBoomExtend, 0);
  assert.equal(idleS1.shieldWallAdvance, 0);
  assert.equal(idleS1.shieldVioletGlow, 0);

  // 2) Active Scenario 1: sliding doors -> right shield wall advance + contract boom -> SINGLE violet pulse -> steady 1.0 glow
  const sDoorsDone = computeFinancialScenario1State(FINANCIAL_SCENARIO1_DOORS_SEC, true, {});
  assert.equal(sDoorsDone.rearDoorsOpen, 1, 'rear elevator doors fully open by FINANCIAL_SCENARIO1_DOORS_SEC');
  assert.ok(sDoorsDone.contractBoomExtend > 0 && sDoorsDone.contractBoomExtend < 0.6, 'contract boom begins extending after doors start parting');

  const sPeak = computeFinancialScenario1State(2.55, true, {});
  assert.equal(sPeak.shieldWallAdvance, 1, 'right shield wall reaches front edge by 2.55s');
  assert.ok(sPeak.shieldVioletGlow > 1.25 && sPeak.shieldVioletGlow < 1.5, `shield fires a single activation pulse > 1.25 (got ${sPeak.shieldVioletGlow.toFixed(3)})`);

  const sSettledA = computeFinancialScenario1State(FINANCIAL_SCENARIO1_DURATION_SEC + 0.2, true, {});
  const sSettledB = computeFinancialScenario1State(FINANCIAL_SCENARIO1_DURATION_SEC + 12.0, true, {});
  assert.equal(sSettledA.settled, true, 'Scenario 1 marks settled after single pulse completes');
  assert.equal(sSettledA.contractBoomExtend, 1, 'contract boom fully extended to center');
  assert.equal(sSettledA.shieldVioletGlow, 1, 'shield settles to steady constant purple glow 1.0');
  assert.equal(sSettledB.shieldVioletGlow, 1, 'shield stays constant 1.0 with zero infinite oscillation');

  // 3) Camera poses for Scenario 1, Floor 1, and Floor 2 Courtroom
  const camS1 = computeFinancialScenario1CameraPose(anchor, 1, false, {});
  const camF1 = computeFinancialFloor1CameraPose(anchor, {});
  const camF2 = computeFinancialFloor2CameraPose(anchor, false, {});
  assert.ok(Number.isFinite(camS1.camX) && Number.isFinite(camS1.lookY), 'Scenario 1 camera pose finite');
  assert.ok(Math.abs(camF1.camX - anchor.camPosX) < 1e-6, 'Floor 1 overview returns to room anchor camPos');
  assert.ok(camF2.camY > camF1.camY + 3.0, 'Floor 2 courtroom camera elevates cleanly above Floor 1');
  assert.ok(Math.abs(camF2.floorBaseY - (anchor.squareY + FINANCIAL_FLOOR2_BASE_Y)) < 1e-6, 'Floor 2 baseY matches FINANCIAL_FLOOR2_BASE_Y');

  // 4) Hidden phantom prompt for voice-only Scenario 1 narration
  const prompt = buildFinancialScenario1Prompt({ stage: STAGES.INTRO });
  assert.match(prompt, /СКРЫТЫЙ ИМПУЛЬС СЦЕНАРИЯ 1/i);
  assert.match(prompt, /27\/ПР-2024/);
  assert.match(prompt, /фиолетовым щитом/i);
  assert.match(prompt, /убытков/i);

  // 5) 3D FinancialRoomRig Scenario 1 mechanics + FinancialCourtroomRig Floor 2 structure
  const THREE = await import('three');
  const { createFinancialRoomRig } = await import('./src/scene/financialRoomRig.js');
  const { createFinancialCourtroomRig } = await import('./src/scene/financialCourtroomRig.js');
  const scene = new THREE.Scene();
  const roomRig = createFinancialRoomRig({ scene, isMobile: false });
  const courtRig = createFinancialCourtroomRig({
    scene,
    armorNormalTex: roomRig.armorNormalTex,
    armorOrmTex: roomRig.armorOrmTex,
    isMobile: false,
  });
  roomRig.setAnchor(anchor);
  courtRig.setAnchor(anchor);

  const stReady = computeFinancialGuaranteeState(FINANCIAL_ROOM_BUILD_END_SEC + 0.5, anchor, {});
  roomRig.update(stReady, 15.0, idleS1);
  const closedLeftX = roomRig.leftDoorGroup.position.x;
  const closedRightX = roomRig.rightDoorGroup.position.x;
  const idleWallZ = roomRig.movableShieldWallGroup.position.z;
  const idleShieldZ = roomRig.shieldContainer.position.z;
  assert.equal(roomRig.contractBoomGroup.visible, false, 'contract boom hidden before Scenario 1');

  roomRig.update(stReady, 18.0, sSettledA);
  assert.ok(roomRig.leftDoorGroup.position.x < closedLeftX - 0.9, 'left rear door slides left in Scenario 1');
  assert.ok(roomRig.rightDoorGroup.position.x > closedRightX + 0.9, 'right rear door slides right in Scenario 1');
  assert.equal(roomRig.contractBoomGroup.visible, true, 'contract boom extends into center in Scenario 1');
  assert.ok(roomRig.contractBoomGroup.position.z > 0.5, 'contract lectern reaches readable center position');
  assert.ok(roomRig.movableShieldWallGroup.position.z > idleWallZ + 2.4, 'right rear wall slides forward to front edge');
  assert.ok(roomRig.shieldContainer.position.z > idleShieldZ + 2.4, '3D SECUDEX S-shield advances synchronously with right wall');
  assert.ok(roomRig.shieldHousingMesh, '3D SECUDEX shield has separate dark curved armored housing for high contrast');
  assert.ok(roomRig.shieldMesh.material.emissiveIntensity > 0.55, 'S-shield illuminates with steady original logo-gradient glow');
  assert.equal(roomRig.contractFrontMesh.material.isMeshBasicMaterial, true, 'Floor 1 contract uses non-bloomed crisp readable material');

  // Floor 2 Courtroom sits directly above Floor 1, exposes open parquet above structural deck,
  // 4 clean architectural materials, floor-based culling (structuralShellGroup/courtroomInteriorGroup), and 3D volumetric bays
  assert.equal(roomRig.armorNormalTex, null, 'Floor 1 room omits heavy machined armor cassette normal map');
  assert.equal(roomRig.armorOrmTex, null, 'Floor 1 room omits heavy machined armor cassette ORM map');

  courtRig.update(stReady, 18.0, null, { activeFloor: 1 });
  assert.equal(courtRig.root.visible, true, 'Floor 2 Courtroom root visible once Floor 1 is built');
  assert.equal(courtRig.structuralShellGroup.visible, true, 'Floor 2 structural columns/deck visible from Floor 1');
  assert.equal(courtRig.courtroomInteriorGroup.visible, false, 'Floor 2 courtroom interior culled on Floor 1 before ascent');

  courtRig.update(stReady, 18.0, null, { activeFloor: 2 });
  assert.equal(courtRig.courtroomInteriorGroup.visible, true, 'Floor 2 courtroom interior visible on Floor 2');
  assert.ok(courtRig.deckTopY < courtRig.woodDeckMesh.position.y, 'Parquet wood deck sits strictly above structural cylinder top');
  assert.ok(Math.abs(courtRig.woodDeckMesh.position.y - 0.250) < 1e-6, 'Parquet sits cleanly at y = 0.250');
  assert.ok(courtRig.courtLeatherMesh && courtRig.courtWoodDeskMesh && courtRig.floorInlayMesh && courtRig.readingLampMesh, 'Courtroom exposes clean leather, wood desks, inlay rings, and warm reading lamp meshes');
  assert.ok(Math.abs(courtRig.root.position.y - (anchor.squareY + FINANCIAL_FLOOR2_BASE_Y)) < 1e-5, 'Courtroom sits strictly above Floor 1');
  courtRig.courtDarkMesh.geometry.computeBoundingBox();
  assert.ok(
    courtRig.courtDarkMesh.geometry.boundingBox.min.y <= -FINANCIAL_FLOOR2_BASE_Y + 0.05,
    'Floor 2 symmetric perimeter support columns reach all the way down to Floor 1 ground'
  );
  assert.equal(typeof courtRig.setSpreadTextures, 'function', 'Courtroom exposes setSpreadTextures(leftUrl, rightUrl)');
  assert.ok(courtRig.leftPageMesh && courtRig.rightPageMesh, 'Courtroom open-book lectern has left and right page meshes');
  assert.equal(courtRig.leftPageMesh.material.isMeshBasicMaterial, true, 'Floor 2 open book uses non-bloomed crisp readable material');
  assert.ok(courtRig.centerScreenMesh && courtRig.leftScreenMesh && courtRig.rightScreenMesh, 'Courtroom has 3 architectural bays above judge podium');

  // Floor 1 culls unseen under-deck blocks when viewing Floor 2
  roomRig.update(stReady, 20.0, sSettledA, null, { activeFloor: 2 });
  assert.equal(roomRig.rearBlockGroup.visible, false, 'Floor 1 rear block culled when viewing Floor 2');
  assert.equal(roomRig.rightBlockGroup.visible, false, 'Floor 1 right block culled when viewing Floor 2');
  assert.equal(roomRig.contractBoomGroup.visible, false, 'Floor 1 contract boom culled when viewing Floor 2');
  assert.equal(roomRig.shieldContainer.visible, false, 'Floor 1 shield culled when viewing Floor 2');

  // 6) Verify wiring across index.html, hudController.js, assistantRig.js, stageRunner.js, main.js
  const [htmlSrc, hudSrc, assistantSrc, runnerSrc, mainSrc] = await Promise.all([
    fs.readFile(new URL('./index.html', import.meta.url), 'utf8'),
    fs.readFile(new URL('./src/ui/hudController.js', import.meta.url), 'utf8'),
    fs.readFile(new URL('./src/scene/assistantRig.js', import.meta.url), 'utf8'),
    fs.readFile(new URL('./src/stages/stageRunner.js', import.meta.url), 'utf8'),
    fs.readFile(new URL('./src/main.js', import.meta.url), 'utf8'),
  ]);
  assert.match(htmlSrc, /id="financial-guarantee-dock"/, 'index.html includes simplified Financial Guarantee dock');
  assert.match(htmlSrc, /id="fg-scenario1-btn"/, 'index.html includes Scenario 1 button');
  assert.match(hudSrc, /financial-guarantee-dock-active/, 'hudController toggles simplified dock in ROOM_READY');
  assert.match(assistantSrc, /function triggerVoiceOnlyPrompt/, 'assistantRig supports voice-only hidden prompts without restoring 3D body');
  assert.match(runnerSrc, /triggerFinancialScenario1/, 'stageRunner implements triggerFinancialScenario1');
  assert.match(runnerSrc, /setFinancialFloor/, 'stageRunner implements setFinancialFloor');
  assert.match(mainSrc, /createFinancialCourtroomRig/, 'main.js instantiates and prewarms financialCourtroomRig');
  assert.match(mainSrc, /autostartMode === 'guarantee2'/, 'main.js supports ?autostart=guarantee2 for instant Floor 2 inspection');
});

test('Scenario 2 Courtroom, non-miniature Floor 1 camera framing, triplanar UV fix, GuideBoard beam gantry, and compact right return pillar', async () => {
  const THREE = await import('three');
  const deskPose = getGuideBoardCameraPose(false);
  const anchor = computeFinancialGuaranteeSceneAnchor({
    camPos: { x: deskPose.pos[0], y: deskPose.pos[1], z: deskPose.pos[2] },
    lookAt: { x: deskPose.look[0], y: deskPose.look[1], z: deskPose.look[2] },
    floorY: FINANCIAL_GUARANTEE_FLOOR_Y,
    isMobile: false,
    turnSign: -1,
    enableRoomBuild: true,
  });

  // 1) До нажатия Сценария 2 камера стоит на архитектурной дистанции 9.15:
  //    весь 1-й этаж [-1.96..+4.78], щит SECUDEX и правый столб возврата (locX=3.45, locZ=2.35) входят в 16:9 целиком,
  //    а палуба 2-го этажа (y = FINANCIAL_FLOOR2_BASE_Y) строго ВЫШЕ верхнего среза кадра!
  assert.ok(anchor.stageDist <= 9.5 && anchor.stageDist >= 8.8, 'Floor 1 camera frames structure + right return pillar with monumental scale');
  const camLocalY = anchor.camPosY - anchor.squareY;
  const lookLocalY = anchor.look90Y - anchor.squareY;
  const pitchRad = Math.atan2(lookLocalY - camLocalY, anchor.stageDist);
  const halfVRad = (48 * 0.5 * Math.PI) / 180;
  const topSlope = Math.tan(pitchRad + halfVRad);
  const topVisibleAtFrontDeck = camLocalY + (anchor.stageDist - 5.18) * topSlope;
  const topVisibleAtCenter = camLocalY + anchor.stageDist * topSlope;
  const topVisibleAtRearDeck = camLocalY + (anchor.stageDist + 5.18) * topSlope;
  assert.ok(topVisibleAtFrontDeck < FINANCIAL_FLOOR2_BASE_Y - 1.5, 'Floor 2 front rim is well above Floor 1 camera frustum');
  assert.ok(topVisibleAtCenter < FINANCIAL_FLOOR2_BASE_Y - 1.0, 'Floor 2 center is well above Floor 1 camera frustum');
  assert.ok(topVisibleAtRearDeck < FINANCIAL_FLOOR2_BASE_Y - 0.2, 'Entire Floor 2 deck stays out of frame until Scenario 2 is pressed');

  // Горизонтальный охват при 16:9 вмещает левый край шахты (-2.36), правый блок со щитом (+4.92) и столб возврата (3.45, z=2.35)
  const rightX = -anchor.fwd90Z;
  const rightZ = anchor.fwd90X;
  const lookCenterLocalX = (anchor.look90X - anchor.squareX) * rightX + (anchor.look90Z - anchor.squareZ) * rightZ;
  const halfSpanX = (anchor.stageDist - 1.44) * Math.tan(halfVRad) * (16 / 9);
  assert.ok(lookCenterLocalX - halfSpanX < -2.45, 'Left columns & pylon of Floor 1 fit cleanly inside frame');
  assert.ok(lookCenterLocalX + halfSpanX > 5.05, 'Right SECUDEX shield block & right columns fit cleanly inside frame');
  const pillarHalfSpanX = (anchor.stageDist - 2.35) * Math.tan(halfVRad) * (16 / 9);
  assert.ok(lookCenterLocalX + pillarHalfSpanX > 4.20, 'Floor 1 compact return pillar + button at locX=3.45 fit cleanly inside 16:9 frame with right margin');

  // 2) Математика Сценария 2 и скрытый голосовой промпт Зала суда
  const s2Idle = computeFinancialScenario2State(2.0, false);
  assert.equal(s2Idle.active, false);
  assert.equal(s2Idle.liftAscend, 0);

  const s2Lift = computeFinancialScenario2State(FINANCIAL_SCENARIO2_LIFT_SEC, true);
  assert.ok(s2Lift.liftAscend > 0.99, 'techno-lift carriage reaches top of 4-floor shaft by FINANCIAL_SCENARIO2_LIFT_SEC');
  const s2Peak = computeFinancialScenario2State(13.75, true);
  const s2Settled = computeFinancialScenario2State(FINANCIAL_SCENARIO2_DURATION_SEC + 1.0, true);
  assert.ok(s2Peak.scalesGlow > 1.05, 'Scales of Justice perform single activation pulse in Courtroom after lift fade');
  assert.equal(s2Settled.settled, true);
  assert.ok(Math.abs(s2Settled.scalesGlow - 1.0) < 1e-6, 'Scales of Justice settle to steady 1.0 glow');

  const s2Cam = computeFinancialScenario2CameraPose(anchor, 1, false);
  assert.equal(s2Cam.floor, 2);
  assert.ok(s2Cam.targetCamY > anchor.squareY + FINANCIAL_FLOOR2_BASE_Y + 2.0, 'Scenario 2 camera lands inside Floor 2 Courtroom');

  const s2Prompt = buildFinancialScenario2Prompt({ financialGuaranteeActive: true, financialGuaranteeFloor: 2 });
  assert.match(s2Prompt, /Зал[а]?\s+судебного заседания/i, 'Scenario 2 prompt describes the Floor 2 Courtroom');
  assert.match(s2Prompt, /корпус.*не отображается/i, 'Scenario 2 prompt enforces voice-only mode');

  // 3) Проверка трипланарных UV, физической несущей балки Доски-путеводителя и малого правого столба возврата
  const { applyWorldTriplanarUv } = await import('./src/core/geometryMerge.js');
  const cyl = new THREE.CylinderGeometry(4.8, 4.9, 0.24, 16);
  applyWorldTriplanarUv(cyl, 4.4);
  const uv = cyl.getAttribute('uv');
  assert.ok(uv && uv.count > 0, 'applyWorldTriplanarUv populates clean world-scale UVs on cylindrical deck');
  cyl.dispose();

  const makeCtx = () => ({
    save() {}, restore() {}, setTransform() {}, clearRect() {}, fillRect() {}, strokeRect() {},
    beginPath() {}, moveTo() {}, lineTo() {}, closePath() {}, arc() {}, quadraticCurveTo() {}, bezierCurveTo() {},
    rect() {}, clip() {}, fill() {}, stroke() {}, fillText() {}, drawImage() {},
    createLinearGradient: () => ({ addColorStop() {} }),
    getImageData: () => ({ data: new Uint8ClampedArray(16) }),
    putImageData() {},
  });
  const prevDoc = globalThis.document;
  globalThis.document = {
    createElement(tag) {
      return tag === 'canvas' ? { width: 256, height: 256, getContext: makeCtx } : {};
    },
  };
  try {
    const { createGuideBoardRig } = await import('./src/scene/guideBoardRig.js');
    const { createGuideReturnPillarRig } = await import('./src/scene/guideReturnPillarRig.js');
    const scene = new THREE.Scene();

    const gRig = createGuideBoardRig({ scene, maxAnisotropy: 2 });
    const deskTf = computeGuideBoardTransform({
      camPos: deskPose.pos,
      lookAt: deskPose.look,
      fovDeg: 48,
      aspect: 16 / 9,
      isMobile: false,
    });
    gRig.setAnchorTransform(deskTf, new THREE.Quaternion());
    gRig.setPhase(GUIDE_BOARD_PHASES.OPEN);
    gRig.update(0.016, 1.0);
    const yAt1 = gRig.root.position.y;
    gRig.update(0.016, 2.2);
    const yAt2 = gRig.root.position.y;
    assert.equal(gRig.gantryGroup.visible, true, 'Guide Board physical support beam gantry is visible');
    assert.equal(gRig.gantryGroup.position.y, FINANCIAL_GUARANTEE_FLOOR_Y, 'Guide Board support beam gantry stands strictly on floor');
    assert.ok(Math.abs(yAt1 - yAt2) < 1e-9, 'Guide Board rests solidly on beam without mid-air floating bob');

    const pRig = createGuideReturnPillarRig({ scene, maxAnisotropy: 2 });
    pRig.setPlacement({ x: 3.5, y: -1.96, z: 2.2, rotY: -0.4, scale: 0.48, compactBack: true });
    for (let i = 0; i < 30; i++) pRig.update(true, 0.03, i * 0.03);
    assert.equal(pRig.root.visible, true);
    assert.ok(Math.abs(pRig.root.position.x - 3.5) < 1e-6, 'Compact right return pillar adopts side-scene right placement');
    assert.ok(Math.abs(pRig.root.scale.x - 0.48) < 0.02, 'Compact right return pillar uses compact scale');
    pRig.resetPlacement();
    pRig.update(true, 0.03, 2.0);
    assert.ok(pRig.root.scale.x > 0.75, 'resetPlacement restores main platform pillar scale');
  } finally {
    globalThis.document = prevDoc;
  }

  const [htmlSrc, runnerSrc] = await Promise.all([
    fs.readFile(new URL('./index.html', import.meta.url), 'utf8'),
    fs.readFile(new URL('./src/stages/stageRunner.js', import.meta.url), 'utf8'),
  ]);
  assert.match(htmlSrc, /id="fg-scenario2-btn"/, 'index.html includes Scenario 2 Courtroom button');
  assert.match(runnerSrc, /triggerFinancialScenario2/, 'stageRunner implements triggerFinancialScenario2');
  assert.match(runnerSrc, /0xfff5e8/, 'stageRunner uses warm neutral interior lighting for Floor 2 Courtroom');
  assert.match(runnerSrc, /lights\.bottomLight\.intensity\s*=\s*0\.7/, 'stageRunner dims violet bottomLight during side scene');
  assert.match(runnerSrc, /lights\.bottomLight\.intensity\s*=\s*3\.8/, 'stageRunner restores bottomLight on exit');
});

test('SECUDEX voice knowledge base, 3 extracted guide sections, guide button reactions, context rollover compression, voice dismiss, and draggable circular mini-plate work end-to-end', async () => {
  // 1) Приоритет №1 базы знаний и речевого регламента в системном промпте + 3 вычлененных раздела
  assert.match(ASSISTANT_SYSTEM_INSTRUCTION_PRESET, /ПРИОРИТЕТ № 1/);
  assert.match(ASSISTANT_SYSTEM_INSTRUCTION_PRESET, /не выявили — компенсируем/i);
  assert.match(ASSISTANT_SYSTEM_INSTRUCTION_PRESET, /пэдээф, ворд или эф-бэ-два/i);
  assert.match(ASSISTANT_SYSTEM_INSTRUCTION_PRESET, /РЕАКЦИЯ НА НАЖАТИЕ КНОПКИ ПУТЕВОДИТЕЛЯ/);
  assert.match(ASSISTANT_SYSTEM_INSTRUCTION_PRESET, /dismiss_assistant/);
  assert.ok(ASSISTANT_SYSTEM_INSTRUCTION_PRESET.includes(ASSISTANT_SECTION_FINANCIAL_GUARANTEE));
  assert.ok(ASSISTANT_SYSTEM_INSTRUCTION_PRESET.includes(ASSISTANT_SECTION_HOW_ANALYSIS_WORKS));
  assert.ok(ASSISTANT_SYSTEM_INSTRUCTION_PRESET.includes(ASSISTANT_SECTION_LAWYER_PARTICIPATION));

  assert.match(ASSISTANT_SECTION_FINANCIAL_GUARANTEE, /вступившим в законную силу судебным актом/i);
  assert.match(ASSISTANT_SECTION_FINANCIAL_GUARANTEE, /никогда не называй гарантию словом «страховка»/i);
  assert.match(ASSISTANT_SECTION_HOW_ANALYSIS_WORKS, /бесплатную предпроверку на сайте SECUDEX/i);
  assert.match(ASSISTANT_SECTION_HOW_ANALYSIS_WORKS, /без раскрытия оглавления/i);
  assert.match(ASSISTANT_SECTION_LAWYER_PARTICIPATION, /живой профильный юрист/i);
  assert.match(ASSISTANT_SECTION_LAWYER_PARTICIPATION, /закрытый кабинет/i);

  // 2) Реакции на все 3 кнопки путеводителя помечены как реакция, содержат свой раздел и предлагают не мешать / рассказать
  for (const key of ['financial_guarantee', 'analysis', 'lawyer_participation']) {
    const section = ASSISTANT_GUIDE_SECTIONS[key];
    assert.ok(section && section.sectionPrompt.length > 100);
    const reaction = buildGuideButtonReactionPrompt(key, {
      stage: STAGES.INTRO,
      financialGuaranteeActive: key !== 'analysis',
      financialGuaranteeScenario: key,
    });
    assert.match(reaction, /\[РЕАКЦИЯ НА НАЖАТИЕ КНОПКИ ПУТЕВОДИТЕЛЯ:/);
    assert.ok(reaction.includes(section.sectionPrompt), `${key} reaction includes extracted section`);
    assert.match(reaction, /не мешать/i, `${key} reaction offers not to disturb`);
    assert.match(reaction, /рассказать подробнее/i, `${key} reaction offers full explanation`);
  }

  // 3) Детектор голосовой команды «уходи / выключись / не говори» без ложных срабатываний на текст договора
  assert.equal(isAssistantDismissVoiceCommand('Пожалуйста, уходи пока'), true);
  assert.equal(isAssistantDismissVoiceCommand('Выключись, я сам посмотрю'), true);
  assert.equal(isAssistantDismissVoiceCommand('Не говори сейчас, не мешай'), true);
  assert.equal(isAssistantDismissVoiceCommand('Помолчи секунду'), true);
  assert.equal(isAssistantDismissVoiceCommand('А если контрагент уходит от ответственности в договоре?'), false);
  assert.equal(isAssistantDismissVoiceCommand('Расскажи подробнее про гарантию'), false);

  // 4) Сжатие истории и расчёт порога пересоздания сессии при заполнении контекстного окна
  assert.equal(shouldRolloverLiveContext({ totalTokens: 5000, turnCount: 3, audioSeconds: 30 }), false);
  assert.equal(shouldRolloverLiveContext({ totalTokens: 20000, maxTokens: 24000, rolloverRatio: 0.8 }), true);
  assert.equal(shouldRolloverLiveContext({ totalTokens: 1000, turnCount: 16, maxTurns: 16 }), true);
  assert.equal(shouldRolloverLiveContext({ totalTokens: 1000, goAway: true }), true);

  const compressed = compressConversationHistory([
    { role: 'user', text: buildGuideButtonReactionPrompt('financial_guarantee') },
    { role: 'assistant', text: 'Здесь работает принцип не выявили — компенсируем. Рассказать подробнее или не мешать?' },
    { role: 'user', text: 'Расскажи про решение суда' },
    { role: 'assistant', text: 'Выплата открывается вступившим в силу судебным актом в пределах лимита тарифа.' },
  ], '', 700);
  assert.match(compressed, /нажата кнопка путеводителя: Финансовая гарантия/);
  assert.match(compressed, /решение суда/);
  assert.ok(compressed.length <= 700);

  const instWithCompressed = buildAssistantSystemInstruction('Базовый пресет', { stage: STAGES.INTRO }, compressed);
  assert.match(instWithCompressed, /СЖАТЫЙ КОНТЕКСТ ПРЕДЫДУЩЕГО ДИАЛОГА/);
  assert.ok(instWithCompressed.includes(compressed));

  const resumePrompt = buildAssistantResumeDialoguePrompt({ guideBoardActive: true }, compressed);
  assert.match(resumePrompt, /ВОЗВРАТА В ДИАЛОГ/);
  assert.match(resumePrompt, /НЕ НАЧИНАЙ ГОВОРИТЬ САМ/);

  // 5) Интеграционная проверка GeminiLiveClient: авто-пересоздание сессии при заполнении контекстного окна + уход по голосу
  const prevWs = globalThis.WebSocket;
  const prevWin = globalThis.window;
  const sockets = [];

  class RolloverFakeWebSocket {
    static OPEN = 1;
    static CONNECTING = 0;
    constructor(url) {
      this.url = url;
      this.readyState = RolloverFakeWebSocket.CONNECTING;
      this.sent = [];
      sockets.push(this);
    }
    send(payload) {
      this.sent.push(JSON.parse(payload));
    }
    close() {
      this.readyState = 3;
    }
  }

  globalThis.WebSocket = RolloverFakeWebSocket;
  globalThis.window = prevWin || {};
  try {
    let rolloverCount = 0;
    let dismissCount = 0;
    let lastDismissSummary = '';
    const client = createGeminiLiveClient({
      getApiKey: () => 'AIzaSyRolloverTestKey',
      getSystemInstruction: (summary) =>
        buildAssistantSystemInstruction('Тестовый системный промпт SECUDEX', { stage: STAGES.INTRO }, summary),
      contextMaxTokens: 10000,
      contextRolloverRatio: 0.8,
      onContextRollover: () => { rolloverCount++; },
      onVoiceDismiss: ({ compressedSummary }) => {
        dismissCount++;
        lastDismissSummary = compressedSummary;
      },
    });

    await client.start({ initialPrompt: 'Привет, расскажи про гарантию', optionalMic: true });
    assert.equal(sockets.length, 1);
    const ws1 = sockets[0];
    ws1.readyState = RolloverFakeWebSocket.OPEN;
    ws1.onopen();
    assert.ok(ws1.sent[0].setup.inputAudioTranscription, 'extended setup enables inputAudioTranscription');
    assert.ok(ws1.sent[0].setup.outputAudioTranscription, 'extended setup enables outputAudioTranscription');
    assert.equal(ws1.sent[0].setup.tools[0].functionDeclarations[0].name, ASSISTANT_DISMISS_TOOL_NAME);

    await ws1.onmessage({ data: JSON.stringify({ setupComplete: {} }) });
    // Эмулируем ответ модели и заполнение контекстного окна (8500 >= 8000 токенов)
    await ws1.onmessage({
      data: JSON.stringify({
        usageMetadata: { totalTokenCount: 8500 },
        serverContent: {
          inputTranscription: { text: 'Как работает финансовая гарантия?' },
          outputTranscription: { text: 'Не выявили риск в договоре — компенсируем убытки по решению суда.' },
          turnComplete: true,
        },
      }),
    });

    assert.equal(rolloverCount, 1, 'session automatically recreated when context window fills up');
    assert.equal(sockets.length, 2, 'second WebSocket opened seamlessly');
    const ws2 = sockets[1];
    ws2.readyState = RolloverFakeWebSocket.OPEN;
    ws2.onopen();
    const setup2Text = ws2.sent[0].setup.systemInstruction.parts[0].text;
    assert.match(setup2Text, /СЖАТЫЙ КОНТЕКСТ ПРЕДЫДУЩЕГО ДИАЛОГА/, 'recreated session receives compressed context');
    assert.match(setup2Text, /финансовая гарантия/i, 'compressed context preserves user question');

    await ws2.onmessage({ data: JSON.stringify({ setupComplete: {} }) });
    // Эмулируем голосовую просьбу «уходи, не мешай» + короткую реплику помощника и вызов dismiss_assistant
    await ws2.onmessage({
      data: JSON.stringify({
        serverContent: {
          inputTranscription: { text: 'Ладно, уходи пока, не говори' },
          outputTranscription: { text: 'Понял, не мешаю. Если понадоблюсь — вызовите меня справа.' },
          turnComplete: true,
        },
        toolCall: {
          functionCalls: [{ id: 'call_1', name: ASSISTANT_DISMISS_TOOL_NAME, args: { reason: 'user_asked_silence' } }],
        },
      }),
    });

    assert.equal(dismissCount, 1, 'onVoiceDismiss fired after short farewell turn completes');
    assert.equal(client.isActive(), false, 'client enters standby idle after voice dismiss');
    assert.equal(client.hasConversationHistory(), true, 'conversation history retained for resume');
    assert.match(lastDismissSummary, /Понял, не мешаю/, 'farewell and prior context preserved in compressed summary');
    client.stop();
  } finally {
    globalThis.WebSocket = prevWs;
    globalThis.window = prevWin;
  }

  // 6) Проверка перетаскиваемой круглой мини-пластины справа чуть выше угла (без backdrop-filter: blur)
  const clampedTopLeft = clampMiniPlatePosition(-50, -30, 1280, 720, 112, 128, 10);
  assert.deepEqual(clampedTopLeft, { left: 10, top: 10 });
  const clampedBottomRight = clampMiniPlatePosition(2000, 1500, 1280, 720, 112, 128, 10);
  assert.deepEqual(clampedBottomRight, { left: 1158, top: 582 });

  const [htmlSrc, cssSrc, mainSrc, stageSrc] = await Promise.all([
    fs.readFile(new URL('./index.html', import.meta.url), 'utf8'),
    fs.readFile(new URL('./src/ui/hud.css', import.meta.url), 'utf8'),
    fs.readFile(new URL('./src/main.js', import.meta.url), 'utf8'),
    fs.readFile(new URL('./src/stages/stageRunner.js', import.meta.url), 'utf8'),
  ]);
  assert.match(htmlSrc, /id="assistant-mini-plate"/, 'index.html mounts floating circular mini-plate');
  assert.match(cssSrc, /#assistant-mini-plate\s*\{[\s\S]*?right:\s*22px;[\s\S]*?top:\s*30%;/, 'mini-plate positioned on the right slightly above center');
  assert.doesNotMatch(cssSrc.slice(cssSrc.indexOf('#assistant-mini-plate')), /backdrop-filter/, 'no backdrop-filter blur on mini-plate');
  assert.match(mainSrc, /createAssistantMiniPlateController/, 'main.js initializes draggable circular mini-plate');
  assert.match(stageSrc, /triggerGuideSectionReaction/, 'stageRunner triggers section reaction on Guide Board button press');
  assert.match(stageSrc, /enterAnalysisFromGuide/, 'stageRunner transitions assistant into Analysis with reaction');
});

test('ScriptProcessor fallback, passive SpeechRecognition, and server ?debug=perf cooldown survive session rollover without staleness or queue spam', async () => {
  const prevWs = globalThis.WebSocket;
  const prevWin = globalThis.window;
  const prevNavDesc = Object.getOwnPropertyDescriptor(globalThis, 'navigator');
  const prevBtoa = globalThis.btoa;
  const prevAtob = globalThis.atob;

  const sockets = [];
  let scriptProcessorRef = null;
  let speechRecRef = null;

  class RolloverMicWebSocket {
    static OPEN = 1;
    static CONNECTING = 0;
    constructor(url) {
      this.url = url;
      this.readyState = RolloverMicWebSocket.CONNECTING;
      this.sent = [];
      sockets.push(this);
    }
    send(payload) {
      this.sent.push(JSON.parse(payload));
    }
    close() {
      this.readyState = 3;
    }
  }

  class FakeSpeechRecognition {
    constructor() {
      this.started = 0;
      this.stopped = 0;
      speechRecRef = this;
    }
    start() { this.started++; }
    stop() { this.stopped++; }
  }

  class FakeAudioContext {
    constructor() {
      this.state = 'running';
      this.sampleRate = 16000;
      this.destination = {};
      // Без audioWorklet -> принудительно включает резервный ScriptProcessorNode
    }
    createGain() {
      return { gain: { value: 1 }, connect() {}, disconnect() {} };
    }
    createAnalyser() {
      return { fftSize: 256, connect() {}, disconnect() {}, getByteTimeDomainData() {} };
    }
    createMediaStreamSource() {
      return { connect() {}, disconnect() {} };
    }
    createScriptProcessor() {
      scriptProcessorRef = {
        onaudioprocess: null,
        connect() {},
        disconnect() {},
      };
      return scriptProcessorRef;
    }
    async close() { this.state = 'closed'; }
  }

  globalThis.WebSocket = RolloverMicWebSocket;
  globalThis.btoa = prevBtoa || ((str) => Buffer.from(str, 'binary').toString('base64'));
  globalThis.atob = prevAtob || ((b64) => Buffer.from(b64, 'base64').toString('binary'));
  globalThis.window = {
    AudioContext: FakeAudioContext,
    SpeechRecognition: FakeSpeechRecognition,
  };
  Object.defineProperty(globalThis, 'navigator', {
    configurable: true,
    value: {
      mediaDevices: {
        async getUserMedia() {
          return { getTracks: () => [{ stop() {} }] };
        },
      },
    },
  });

  try {
    let dismissCount = 0;
    const client = createGeminiLiveClient({
      getApiKey: () => 'AIzaSyMicRolloverKey',
      getSystemInstruction: () => 'Системная инструкция SECUDEX',
      contextMaxTokens: 10000,
      contextRolloverRatio: 0.8,
      onVoiceDismiss: () => { dismissCount++; },
    });

    const started = await client.start({ optionalMic: false });
    assert.equal(started, true, 'microphone capture attached via ScriptProcessor fallback');
    assert.ok(scriptProcessorRef?.onaudioprocess, 'ScriptProcessor onaudioprocess registered');
    assert.ok(speechRecRef, 'passive SpeechRecognition started');

    const ws1 = sockets[0];
    ws1.readyState = RolloverMicWebSocket.OPEN;
    ws1.onopen();
    await ws1.onmessage({ data: JSON.stringify({ setupComplete: {} }) });

    // Переполняем контекстное окно -> пересоздаём сессию (sessionToken увеличивается, а micGenToken сохраняется)
    await ws1.onmessage({
      data: JSON.stringify({
        usageMetadata: { totalTokenCount: 9000 },
        serverContent: { outputTranscription: { text: 'Ответ до пересоздания' }, turnComplete: true },
      }),
    });
    assert.equal(sockets.length, 2, 'session rolled over to ws2');
    const ws2 = sockets[1];
    ws2.readyState = RolloverMicWebSocket.OPEN;
    ws2.onopen();
    await ws2.onmessage({ data: JSON.stringify({ setupComplete: {} }) });

    // 1) Проверяем, что ScriptProcessor продолжает пересылать звук в ws2 после пересоздания сессии
    const samples = new Float32Array(1600).fill(0.25);
    scriptProcessorRef.onaudioprocess({
      inputBuffer: { getChannelData: () => samples },
    });
    const audioFramesOnWs2 = ws2.sent.filter((f) => Boolean(f.realtimeInput?.audio?.data));
    assert.equal(audioFramesOnWs2.length, 1, 'ScriptProcessor still forwards PCM audio after context rollover');

    // 2) Проверяем, что пассивный SpeechRecognition перезапускается на onend и ловит «уходи» после пересоздания сессии
    const prevStartCount = speechRecRef.started;
    speechRecRef.onend();
    assert.equal(speechRecRef.started, prevStartCount + 1, 'passive SpeechRecognition auto-restarts after rollover');

    speechRecRef.onresult({
      resultIndex: 0,
      results: [[{ transcript: 'уходи пожалуйста' }]],
    });
    assert.equal(client.isMicEnabled(), false, 'passive SpeechRecognition immediately disables mic on voice dismiss');
    await ws2.onmessage({
      data: JSON.stringify({
        serverContent: { outputTranscription: { text: 'Принято, не мешаю.' }, turnComplete: true },
      }),
    });
    assert.equal(dismissCount, 1, 'passive SpeechRecognition completes voice dismiss after rollover');
    client.stop();
  } finally {
    globalThis.WebSocket = prevWs;
    globalThis.window = prevWin;
    globalThis.btoa = prevBtoa;
    globalThis.atob = prevAtob;
    if (prevNavDesc) {
      Object.defineProperty(globalThis, 'navigator', prevNavDesc);
    } else {
      delete globalThis.navigator;
    }
  }

  // 3) Проверяем защиту GET /?debug=perf от спама очереди в server.js
  const serverSrc = await fs.readFile(new URL('./server.js', import.meta.url), 'utf8');
  assert.match(serverSrc, /!pageOpenContextInFlight/, 'server.js prevents concurrent page-open queue buildup');
  assert.match(serverSrc, /now - lastPageOpenCaptureAt >= CHANGE_CONTEXT_DEDUPE_MS/, 'server.js throttles GET /?debug=perf by CHANGE_CONTEXT_DEDUPE_MS');
});

test('Upgrade blocks 1-5: assistant-first guide board with blinking arrows, reference prompt, session action log, 3D engraved beam, and 4-floor lift with platinum report to courtroom', async () => {
  const THREE = await import('three');
  const fs = await import('node:fs/promises');

  // 1) Фаза ASSISTANT_ARRIVING перед BUILDING на доске-путеводителе + приветствие про 3 направления
  assert.equal(GUIDE_BOARD_PHASES.ASSISTANT_ARRIVING, 'assistant_arriving');
  assert.ok(GUIDE_ASSISTANT_ARRIVE_SEC > 0.5);
  assert.equal(isGuideBoardBlockingPlatformUi(GUIDE_BOARD_PHASES.ASSISTANT_ARRIVING), true);

  const guideGreeting = buildAssistantPhantomGreetingPrompt(null, { stage: STAGES.INTRO, guideBoardActive: true });
  assert.match(guideGreeting, /прилетел первым/i);
  assert.match(guideGreeting, /мигающими стрелками/i);
  assert.match(guideGreeting, /Финансовая гарантия/i);
  assert.match(guideGreeting, /Как работает анализ/i);
  assert.match(guideGreeting, /Участие юриста/i);

  // 2) Системный промпт в формате справочного материала + блок лога сессии
  assert.match(ASSISTANT_SYSTEM_INSTRUCTION_PRESET, /УКАЗАНИЯ ПО ИСПОЛЬЗОВАНИЮ СПРАВОЧНОГО МАТЕРИАЛА/);
  assert.match(ASSISTANT_SYSTEM_INSTRUCTION_PRESET, /ЛОГ ДЕЙСТВИЙ ПОЛЬЗОВАТЕЛЯ В СЕССИИ/);

  let fakeNow = 10000;
  const recordedLines = [];
  const log = createSessionActionLog({
    maxEntries: 6,
    now: () => fakeNow,
    onRecord: (_entry, line) => recordedLines.push(line),
  });
  log.record('guide_financial', 'Выбрана Финансовая гарантия');
  fakeNow += 4500;
  log.record('fg_scenario2', 'Запущен Сценарий 2: Заседание суда');
  assert.equal(log.size(), 2);
  assert.equal(recordedLines.length, 2);
  const summary = log.getSummary();
  assert.match(summary, /Выбрана Финансовая гарантия/);
  assert.match(summary, /Запущен Сценарий 2/);
  assert.equal(formatSessionActionLog([]), '');

  const sysInstWithLog = buildAssistantSystemInstruction(
    ASSISTANT_SYSTEM_INSTRUCTION_PRESET,
    { stage: STAGES.INTRO, financialGuaranteeActive: true, financialGuaranteeFloor: 1 },
    '',
    summary
  );
  assert.match(sysInstWithLog, /ЛОГ ДЕЙСТВИЙ ПОЛЬЗОВАТЕЛЯ В СЕССИИ/);
  assert.ok(sysInstWithLog.includes('Запущен Сценарий 2'));

  // 3) Математика 4-этажного лифта Сценария 2:
  //    - красные рамки 4 рисков -> 3 фиксируются на этажах 1-3, 4-й остаётся НЕТРОНУТЫМ (riskFixed3 === 0)
  //    - исчезновение верхней балки при начале подъёма
  //    - закрытие верхних створок + плавное кинематографичное затухание -> Зал суда с подсветкой 4-го риска
  const sExit = computeFinancialScenario2State(1.20, true);
  assert.ok(sExit.doorsOpen > 0.9, '1st floor doors open before ascent');
  assert.ok(sExit.contractExtend > 0.85, 'contract extends with red risk frames');
  assert.ok(sExit.riskOverlayAlpha > 0.5, 'red risk frames appear on extended contract');
  assert.equal(sExit.beamFadeOut, 0, 'header beam stays visible before lift starts');

  const sTier1 = computeFinancialScenario2State(3.20, true);
  assert.equal(sTier1.activeShaftTier, 1);
  assert.ok(sTier1.beamFadeOut > 0.95, 'header beam fades out once lift ascends');
  assert.ok(sTier1.sideReportReveal > 0.95, 'side platinum SECUDEX report rides alongside contract');
  assert.ok(sTier1.riskFixed0 > 0.2 && sTier1.riskFixed0 < 1, 'risk 0 transfers on floor 1');
  assert.equal(sTier1.riskTransferIndex, 0);
  assert.equal(sTier1.riskFixed3, 0, '4th risk stays untouched');

  const sTier3Done = computeFinancialScenario2State(8.05, true);
  assert.ok(sTier3Done.riskFixed0 === 1 && sTier3Done.riskFixed1 === 1 && sTier3Done.riskFixed2 === 1, 'first 3 risks fixed in platinum report by end of floor 3');
  assert.equal(sTier3Done.riskFixed3, 0, '4th risk remains untouched after floor 3');

  const sTier4 = computeFinancialScenario2State(9.40, true);
  assert.equal(sTier4.activeShaftTier, 4);
  assert.equal(sTier4.riskFixed3, 0, '4th risk stays strictly untouched on floor 4');
  assert.equal(sTier4.riskTransferPulse, 0, 'no transfer beam on floor 4');
  assert.ok(sTier4.liftWorldOffsetY > FINANCIAL_LIFT_TOP_Y * 0.85);

  const sDoorsClose = computeFinancialScenario2State(11.45, true);
  assert.ok(sDoorsClose.contractExtend < 0.05, 'contract retracts back into rear hatch at top');
  assert.ok(sDoorsClose.topDoorsClose > 0.75, 'top sliding doors close after contract retracts');

  const sDarkPeak = computeFinancialScenario2State(FINANCIAL_SCENARIO2_CUT_SEC, true);
  assert.ok(sDarkPeak.cinematicDarkness > 0.95, 'cinematic light fade reaches darkness at cut');
  assert.ok(sDarkPeak.lightScale < 0.1, 'scene light dims cleanly at dark cut');
  assert.equal(sDarkPeak.inCourtroom, true, 'switches to Courtroom at cut');

  const sCourt = computeFinancialScenario2State(FINANCIAL_SCENARIO2_DURATION_SEC, true);
  assert.equal(sCourt.inCourtroom, true);
  assert.equal(sCourt.cinematicDarkness, 0, 'light restores completely in Courtroom');
  assert.equal(sCourt.courtMissedRiskGlow, 1, 'missed 4th risk glows on Courtroom contract');

  // 4) 3D-риги: мигающие стрелки доски, 3D-гравировка на балке + кнопка возврата слева,
  //    боковой платиновый отчёт с выключенным щитом, 4 разные среды шахты, подсветка риска в Зале суда
  const makeCtx = () => ({
    save() {}, restore() {}, setTransform() {}, clearRect() {}, fillRect() {}, strokeRect() {},
    beginPath() {}, moveTo() {}, lineTo() {}, closePath() {}, arc() {}, quadraticCurveTo() {}, bezierCurveTo() {},
    rect() {}, clip() {}, fill() {}, stroke() {}, fillText() {}, drawImage() {},
    createLinearGradient: () => ({ addColorStop() {} }),
    getImageData: () => ({ data: new Uint8ClampedArray(16) }),
    putImageData() {},
  });
  const prevDoc = globalThis.document;
  const makeEl = (tag) => (tag === 'canvas'
    ? { width: 256, height: 256, getContext: makeCtx }
    : { addEventListener() {}, removeEventListener() {}, style: {} });
  globalThis.document = {
    createElement: makeEl,
    createElementNS: (_ns, tag) => makeEl(tag),
  };
  try {
    const { DEFAULT_GUIDE_HOTSPOTS, createGuideBoardRig } = await import('./src/scene/guideBoardRig.js');
    const { createFinancialRoomRig } = await import('./src/scene/financialRoomRig.js');
    const { createFinancialCourtroomRig } = await import('./src/scene/financialCourtroomRig.js');
    const scene = new THREE.Scene();

    assert.deepEqual(
      DEFAULT_GUIDE_HOTSPOTS.map((h) => h.direction),
      ['left', 'forward', 'right'],
      'guide board hotspots declare left/forward/right directions'
    );
    const gb = createGuideBoardRig({ scene, maxAnisotropy: 2 });
    gb.setPhase(GUIDE_BOARD_PHASES.ASSISTANT_ARRIVING);
    gb.update(0.016, 0.5);
    assert.equal(gb.root.visible, false, 'guide board stays hidden while assistant arrives first');

    const room = createFinancialRoomRig({ scene, maxAnisotropy: 2 });
    const court = createFinancialCourtroomRig({ scene, maxAnisotropy: 2 });
    const finReady = {
      roomVisible: true,
      blueprintReveal: 0,
      centralBuild: 1,
      liftBuild: 1,
      rearBuild: 1,
      rightBuild: 1,
      shieldReveal: 1,
      liftThrust: 0.8,
    };

    // На 1-м этаже видна верхняя балка с 3D-гравировкой и кнопкой возврата слева
    room.update(finReady, 1.0, null, null, { activeFloor: 1 });
    assert.equal(room.frontHeaderBeamGroup.visible, true, 'front header beam with 3D engraving & return button is visible on Floor 1');
    assert.ok(room.engravedTitleMesh.geometry.getAttribute('position').count > 100, '3D engraved SECUDEX title has physical 3D geometry');
    assert.ok(room.beamReturnBtnMesh.position.x < room.engravedTitleMesh.position.x, 'return button sits left of center engraving on beam');

    // Во время подъёма по 4-этажному лифту: балка исчезла, шахта из 4 сред и боковой платиновый отчёт видны, Зал суда скрыт
    room.update(finReady, 4.0, null, sTier1, { activeFloor: 1 });
    court.update(finReady, 4.0, sTier1, { activeFloor: 1 });
    assert.equal(room.frontHeaderBeamGroup.visible, false, 'front header beam disappears when lift ascends');
    assert.equal(room.tallLiftShaftGroup.visible, true, '4-floor tall lift shaft is visible during ascent');
    assert.equal(room.sideReportPlatformGroup.visible, true, 'side platinum SECUDEX report rides alongside contract');
    assert.equal(room.contractRiskFrames.length, 4, '4 red risk highlight frames mounted on contract');
    assert.equal(court.root.visible, false, 'Courtroom stays hidden while climbing 4-floor lift shaft');

    // После затухания в Зале суда: Зал суда и подсветка пропущенного 4-го риска видны
    room.update(finReady, 14.4, null, sCourt, { activeFloor: 2 });
    court.update(finReady, 14.4, sCourt, { activeFloor: 2 });
    assert.equal(room.tallLiftShaftGroup.visible, false, 'tall lift shaft hides inside Courtroom');
    assert.equal(court.root.visible, true, 'Courtroom appears after cinematic fade');
    assert.equal(court.missedRiskGroup.visible, true, 'missed 4th risk frame is highlighted on Courtroom contract');
  } finally {
    globalThis.document = prevDoc;
  }

  // 5) Проверка архитектурных инвариантов в исходниках
  const [assistantSrc, runnerSrc, htmlSrc] = await Promise.all([
    fs.readFile(new URL('./src/scene/assistantRig.js', import.meta.url), 'utf8'),
    fs.readFile(new URL('./src/stages/stageRunner.js', import.meta.url), 'utf8'),
    fs.readFile(new URL('./index.html', import.meta.url), 'utf8'),
  ]);
  assert.match(assistantSrc, /if \(userDismissedAssistant\) return false;/, 'navigation/scenario buttons do not re-enable assistant after user dismiss');
  assert.match(assistantSrc, /waitForUser \|\| resumeDialogue/, 'resuming dialogue stays silent and waits for user response');
  assert.match(runnerSrc, /!_finAnchor\.enableRoomBuild\s*&&\s*state\.financialGuaranteePhase/, 'return pillar is hidden inside Financial Guarantee');
  assert.match(htmlSrc, /id="fg-return-guide-btn"/, '2D return-to-guide button present in Financial Guarantee dock');
});

test('Financial Guarantee V2 (Blocks A & B): perf stats, 3-tier quality presets with hysteresis/cooldown/bounce-lock, idle throttle, PBR/HDRI wiring & courtroom page readiness', async () => {
  const fs = await import('node:fs/promises');
  const {
    computeFramePerfStats,
    QUALITY_PRESETS,
    DEVICE_TIERS,
    selectInitialQualityPreset,
    resolveEffectivePixelRatio,
    createQualityHysteresisRegulator,
    shouldThrottleIdleFrame,
    IDLE_THROTTLE_WAIT_MS,
    IDLE_THROTTLE_INTERVAL_MS,
  } = await import('./timeline.js');

  // 1) Pure frame perf stats calculator
  const emptyStats = computeFramePerfStats(new Float64Array(16), 0);
  assert.equal(emptyStats.sampleCount, 0);
  assert.equal(emptyStats.avgFps, 0);

  const sampleBuf = new Float64Array([16, 17, 16, 18, 20, 16, 17, 16, 19, 40]);
  const perfStats = computeFramePerfStats(sampleBuf, 10);
  assert.equal(perfStats.sampleCount, 10);
  assert.equal(perfStats.maxFrameMs, 40);
  assert.equal(perfStats.p95FrameMs, 40);
  assert.ok(perfStats.avgFrameMs > 19 && perfStats.avgFrameMs < 20);
  assert.ok(perfStats.avgFps > 50 && perfStats.avgFps < 53);

  // 2) 3-tier quality presets (default medium, software GL locked low, ?tier=pc high, mobile/iGPU capped at medium)
  const defLaptop = selectInitialQualityPreset({ isIntegratedGpu: true, cores: 8, memoryGb: 8 });
  assert.equal(defLaptop.preset, QUALITY_PRESETS.MEDIUM, 'default startup preset is medium');
  assert.equal(defLaptop.canUpgradeToHigh, false, 'integrated GPU caps automatic upgrade at medium');

  const defMobile = selectInitialQualityPreset({ tier: DEVICE_TIERS.MOBILE, isIntegratedGpu: false, cores: 8, memoryGb: 8 });
  assert.equal(defMobile.preset, QUALITY_PRESETS.MEDIUM);
  assert.equal(defMobile.canUpgradeToHigh, false, 'mobile tier caps automatic upgrade at medium');

  const defSoftware = selectInitialQualityPreset({ isSoftwareGl: true, cores: 8, memoryGb: 8 });
  assert.equal(defSoftware.preset, QUALITY_PRESETS.LOW, 'software GL starts locked on low');
  assert.equal(defSoftware.locked, true);

  const defPc = selectInitialQualityPreset({ isIntegratedGpu: false, isSoftwareGl: false, cores: 12, memoryGb: 16 });
  assert.equal(defPc.preset, QUALITY_PRESETS.MEDIUM, 'desktop PC starts safely on medium');
  assert.equal(defPc.canUpgradeToHigh, true, 'discrete GPU desktop may upgrade to high after sustained stability');

  const forcedPcTier = selectInitialQualityPreset({ forcedTier: DEVICE_TIERS.PC, isSoftwareGl: false });
  assert.equal(forcedPcTier.preset, QUALITY_PRESETS.HIGH, '?tier=pc keeps starting on high');
  assert.equal(forcedPcTier.locked, false);

  const forcedLow = selectInitialQualityPreset({ forcedPreset: 'low' });
  assert.equal(forcedLow.preset, QUALITY_PRESETS.LOW);
  assert.equal(forcedLow.locked, true);

  assert.equal(resolveEffectivePixelRatio({ devicePixelRatio: 2, preset: 'high' }), 1.5);
  assert.equal(resolveEffectivePixelRatio({ devicePixelRatio: 2, preset: 'medium' }), 1.25);
  assert.equal(resolveEffectivePixelRatio({ devicePixelRatio: 2, preset: 'low', emergencyScale: false }), 1.0);
  assert.equal(resolveEffectivePixelRatio({ devicePixelRatio: 2, preset: 'low', emergencyScale: true }), 0.85);
  assert.equal(resolveEffectivePixelRatio({ devicePixelRatio: 1, preset: 'high' }), 1.0, 'never exceeds native DPR');

  // 3) Hysteresis regulator: single spike ignored, 3 slow windows step down (2 when cameraMoving),
  //    6s cooldown, 4 slow windows for emergency 0.85 on low, >=14s smooth step up (calm only), 30s bounce lock
  const reg = createQualityHysteresisRegulator({ initialPreset: 'medium', canUpgradeToHigh: true });
  // Single slow spike ignored
  assert.equal(reg.evaluateWindow({ avgFrameMs: 38, maxFrameMs: 45, windowMs: 1000, canSample: true }).changed, false);
  assert.equal(reg.evaluateWindow({ avgFrameMs: 16, maxFrameMs: 20, windowMs: 1000, canSample: true }).changed, false);
  assert.equal(reg.getState().preset, 'medium', 'single slow window does not drop preset');
  // Tainted windows ignored
  for (let i = 0; i < 4; i++) {
    assert.equal(reg.evaluateWindow({ avgFrameMs: 55, maxFrameMs: 70, windowMs: 1000, canSample: false }).changed, false);
  }
  assert.equal(reg.getState().preset, 'medium', 'tainted windows never drop preset');
  // 3 consecutive slow windows drop medium -> low
  reg.evaluateWindow({ avgFrameMs: 34, maxFrameMs: 40, windowMs: 1000, canSample: true });
  reg.evaluateWindow({ avgFrameMs: 35, maxFrameMs: 41, windowMs: 1000, canSample: true });
  const rDrop = reg.evaluateWindow({ avgFrameMs: 36, maxFrameMs: 42, windowMs: 1000, canSample: true });
  assert.equal(rDrop.changed, true);
  assert.equal(rDrop.preset, 'low');
  assert.equal(rDrop.emergencyScale, false);
  // 6s cooldown blocks immediate re-switching
  for (let i = 0; i < 5; i++) {
    const cd = reg.evaluateWindow({ avgFrameMs: 50, maxFrameMs: 60, windowMs: 1000, canSample: true });
    assert.equal(cd.changed, false);
    assert.equal(cd.reason, 'cooldown');
  }
  // 4 consecutive slow windows after cooldown activate emergency 0.85 scale on low
  reg.evaluateWindow({ avgFrameMs: 48, maxFrameMs: 55, windowMs: 1000, canSample: true });
  reg.evaluateWindow({ avgFrameMs: 49, maxFrameMs: 56, windowMs: 1000, canSample: true });
  reg.evaluateWindow({ avgFrameMs: 50, maxFrameMs: 58, windowMs: 1000, canSample: true });
  const rEmerg = reg.evaluateWindow({ avgFrameMs: 51, maxFrameMs: 59, windowMs: 1000, canSample: true });
  assert.equal(rEmerg.changed, true);
  assert.equal(rEmerg.preset, 'low');
  assert.equal(rEmerg.emergencyScale, true);

  // Cooldown (6s) + calm-moment gate (canStepUp=false does not upgrade) + >=14s smooth steps up
  for (let i = 0; i < 5; i++) {
    reg.evaluateWindow({ avgFrameMs: 14, maxFrameMs: 18, windowMs: 1000, canSample: true, canStepUp: true });
  }
  for (let i = 0; i < 16; i++) {
    const blockedUp = reg.evaluateWindow({ avgFrameMs: 14, maxFrameMs: 18, windowMs: 1000, canSample: true, canStepUp: false });
    assert.equal(blockedUp.changed, false, 'step-up waits for calm moment (canStepUp=true)');
  }
  let stepUpRes = null;
  for (let i = 0; i < 14; i++) {
    stepUpRes = reg.evaluateWindow({ avgFrameMs: 14, maxFrameMs: 18, windowMs: 1000, canSample: true, canStepUp: true });
  }
  assert.equal(stepUpRes.changed, true);
  assert.equal(stepUpRes.preset, 'low');
  assert.equal(stepUpRes.emergencyScale, false);

  // Anti-chatter bounce-lock: dropping within 30s of step-up locks ceiling for the session
  const bounceReg = createQualityHysteresisRegulator({ initialPreset: 'low', canUpgradeToHigh: true });
  let upToMed = null;
  for (let i = 0; i < 14; i++) {
    upToMed = bounceReg.evaluateWindow({ avgFrameMs: 14, maxFrameMs: 18, windowMs: 1000, canSample: true, canStepUp: true });
  }
  assert.equal(upToMed.changed, true);
  assert.equal(upToMed.preset, 'medium');
  // Wait out 6s cooldown, then 2 slow windows while cameraMoving=true drop back to low within 30s -> bounce lock!
  for (let i = 0; i < 5; i++) {
    bounceReg.evaluateWindow({ avgFrameMs: 16, maxFrameMs: 20, windowMs: 1000, canSample: true });
  }
  bounceReg.evaluateWindow({ avgFrameMs: 36, maxFrameMs: 42, windowMs: 1000, canSample: true, cameraMoving: true });
  const rBounce = bounceReg.evaluateWindow({ avgFrameMs: 37, maxFrameMs: 43, windowMs: 1000, canSample: true, cameraMoving: true });
  assert.equal(rBounce.changed, true);
  assert.equal(rBounce.preset, 'low');
  assert.equal(bounceReg.getState().ceilingLocked, true, 'bounce within 30s locks ceiling at low');
  for (let i = 0; i < 30; i++) {
    const noRebounce = bounceReg.evaluateWindow({ avgFrameMs: 12, maxFrameMs: 16, windowMs: 1000, canSample: true, canStepUp: true });
    assert.equal(noRebounce.changed, false, 'locked ceiling prevents further oscillation');
  }

  // 4) Idle throttle rule: ONLY on 'low' preset, >=2s idle, ~30Hz interval, immediate wake on input/camera change
  assert.equal(
    shouldThrottleIdleFrame({ preset: 'medium', warmupDone: true, calmStateAllowed: true, idleElapsedMs: 5000, sinceLastRenderMs: 10 }),
    false,
    'idle throttling disabled on medium preset (D4)'
  );
  assert.equal(
    shouldThrottleIdleFrame({ preset: 'high', warmupDone: true, calmStateAllowed: true, idleElapsedMs: 5000, sinceLastRenderMs: 10 }),
    false,
    'idle throttling disabled on high preset (D4)'
  );
  assert.equal(
    shouldThrottleIdleFrame({ preset: 'low', warmupDone: true, calmStateAllowed: true, idleElapsedMs: IDLE_THROTTLE_WAIT_MS + 100, sinceLastRenderMs: IDLE_THROTTLE_INTERVAL_MS - 10 }),
    true,
    'idle throttling skips intermediate frame on low preset'
  );
  assert.equal(
    shouldThrottleIdleFrame({ preset: 'low', warmupDone: true, calmStateAllowed: true, idleElapsedMs: IDLE_THROTTLE_WAIT_MS + 100, sinceLastRenderMs: IDLE_THROTTLE_INTERVAL_MS + 1 }),
    false,
    'idle throttling renders at ~30Hz cadence'
  );
  assert.equal(
    shouldThrottleIdleFrame({ preset: 'low', warmupDone: true, calmStateAllowed: true, cameraChanged: true, idleElapsedMs: 5000, sinceLastRenderMs: 5 }),
    false,
    'camera motion wakes immediately on next frame'
  );
  assert.equal(
    shouldThrottleIdleFrame({ preset: 'low', warmupDone: true, calmStateAllowed: true, idleElapsedMs: 50, sinceLastRenderMs: 5 }),
    false,
    'user input resets idle wait and wakes immediately'
  );

  // 5) Architectural invariants: RGBELoader 1K HDRI, A/B envMode, Poly Haven PBR maps, culling, courtroom readiness + timeout, ASSETS.md
  const [rendererSrc, roomSrc, courtSrc, runnerSrc, mainSrc, assetsMd] = await Promise.all([
    fs.readFile(new URL('./src/core/renderer.js', import.meta.url), 'utf8'),
    fs.readFile(new URL('./src/scene/financialRoomRig.js', import.meta.url), 'utf8'),
    fs.readFile(new URL('./src/scene/financialCourtroomRig.js', import.meta.url), 'utf8'),
    fs.readFile(new URL('./src/stages/stageRunner.js', import.meta.url), 'utf8'),
    fs.readFile(new URL('./src/main.js', import.meta.url), 'utf8'),
    fs.readFile(new URL('./ASSETS.md', import.meta.url), 'utf8'),
  ]);
  assert.match(rendererSrc, /RGBELoader/, 'renderer uses Three.js 0.160.0 RGBELoader for 1K HDRI');
  assert.match(rendererSrc, /studio_small_09_1k\.hdr/, 'renderer loads local Poly Haven 1K studio HDRI');
  assert.match(rendererSrc, /envMode === 'softbox'/, 'renderer supports ?env=softbox A/B mode');
  assert.match(rendererSrc, /onEnvSwap/, 'renderer notifies FPS guard on async HDRI PMREM swap');
  assert.match(rendererSrc, /applyQualityPreset/, 'renderer exposes live preset switching without reloading textures');
  assert.match(roomSrc, /loadPbrTextureSet/, 'room uses shared loadPbrTextureSet helper from textures.js');
  assert.match(roomSrc, /blue_metal_plate_diff_1k\.jpg/, 'room loads Poly Haven 1K metal diffuse map');
  assert.match(roomSrc, /blue_metal_plate_nor_gl_1k\.jpg/, 'room loads Poly Haven 1K Normal GL map');
  assert.match(roomSrc, /blue_metal_plate_rough_1k\.jpg/, 'room loads Poly Haven 1K roughness map');
  assert.match(roomSrc, /makeContactShadowPlane/, 'room adds static contact shadows with zero shadow maps');
  assert.match(roomSrc, /FinancialPlatinumReportRiskIndicators/, 'platinum report mounts 4 physical optical capture indicators');
  assert.match(roomSrc, /deckEmerge/, 'platinum report deploys smoothly out of right cabin wing without pop-in');
  assert.match(courtSrc, /arePagesReady/, 'courtroom exposes page texture readiness check');
  assert.match(courtSrc, /renderer\?\.initTexture\?\.\(tex\)/, 'courtroom warms page textures on load');
  assert.match(runnerSrc, /COURTROOM_PAGES_WAIT_MAX_SEC/, 'courtroom iris hold has finite timeout cap');
  assert.match(runnerSrc, /isIdleThrottleAllowed/, 'stageRunner exposes single idle-throttle state aggregator');
  assert.match(mainSrc, /if \(skipForIdle\)[\s\S]*fpsWindowTainted = true/, 'idle throttle taints FPS guard window');
  assert.match(mainSrc, /if \(isSoftwareGl && lastFrameRenderedGl\)/, 'skipped frames on software GL schedule via rAF');
  assert.match(assetsMd, /blue_metal_plate/, 'ASSETS.md documents blue_metal_plate attribution');
  assert.match(assetsMd, /studio_small_09/, 'ASSETS.md documents studio_small_09 HDRI attribution');
});

test('Financial Guarantee V2 geometry, dwell kinematics, Draw Calls & PBR loader: AABB clearance, zero rail occlusion, zero fill meshes & color spaces', async () => {
  const THREE = await import('three');
  const {
    FINANCIAL_LIFT_FLOOR_COUNT,
    FINANCIAL_LIFT_TOP_Y,
    FINANCIAL_SHAFT_TIER_STEP_Y,
    FINANCIAL_SHAFT_TIER_CENTERS,
    FINANCIAL_LIFT_STOP_OFFSETS,
    FINANCIAL_SCENARIO2_DWELL_WINDOWS,
    FINANCIAL_SCENARIO2_CUT_SEC,
    computeFinancialScenario2State,
    computeFinancialScenario2CameraPose,
  } = await import('./timeline.js');
  const { loadPbrTextureSet } = await import('./src/core/textures.js');

  // 1) Shared lift floor constants & zero-velocity dwell stops
  assert.equal(FINANCIAL_LIFT_FLOOR_COUNT, 4);
  assert.equal(FINANCIAL_SHAFT_TIER_STEP_Y, FINANCIAL_LIFT_TOP_Y / FINANCIAL_LIFT_FLOOR_COUNT);
  assert.equal(FINANCIAL_SHAFT_TIER_CENTERS.length, 4);
  assert.equal(FINANCIAL_LIFT_STOP_OFFSETS.length, 4);

  for (let i = 0; i < FINANCIAL_SCENARIO2_DWELL_WINDOWS.length; i++) {
    const [t0, t1] = FINANCIAL_SCENARIO2_DWELL_WINDOWS[i];
    const tMid = (t0 + t1) * 0.5;
    const sStart = computeFinancialScenario2State(t0 + 0.02, true);
    const sMid = computeFinancialScenario2State(tMid, true);
    const sEnd = computeFinancialScenario2State(t1 - 0.02, true);
    assert.equal(sStart.liftWorldOffsetY, FINANCIAL_LIFT_STOP_OFFSETS[i], `floor ${i + 1} dwell starts at stop offset`);
    assert.equal(sMid.liftWorldOffsetY, FINANCIAL_LIFT_STOP_OFFSETS[i], `floor ${i + 1} dwell stays strictly stationary`);
    assert.equal(sEnd.liftWorldOffsetY, FINANCIAL_LIFT_STOP_OFFSETS[i], `floor ${i + 1} dwell ends at exact stop offset`);
  }

  // 2) Finale choreography order: retract -> doors close -> dark peak -> courtroom
  const sRetracting = computeFinancialScenario2State(10.60, true);
  const sRetracted = computeFinancialScenario2State(11.15, true);
  const sDoorsClosed = computeFinancialScenario2State(11.70, true);
  const sCut = computeFinancialScenario2State(FINANCIAL_SCENARIO2_CUT_SEC, true);
  assert.ok(sRetracting.contractExtend > 0.1 && sRetracting.topDoorsClose === 0, 'contract starts retracting before top doors close');
  assert.ok(sRetracted.contractExtend < 0.01 && sRetracted.topDoorsClose > 0.2, 'doors close once contract retracts');
  assert.ok(sDoorsClosed.topDoorsClose >= 0.99 && sDoorsClosed.cinematicDarkness < 0.5, 'top armored doors seal before full darkness');
  assert.ok(sCut.cinematicDarkness > 0.95 && sCut.inCourtroom === true, 'cut to courtroom happens at peak darkness');

  // 3) Screen-space projection at all 4 dwell stops: tall shaft rails (x=±2.65) never occlude contract or platinum report
  const anchor = {
    squareX: 0, squareY: 0, squareZ: 0,
    fwd90X: 0, fwd90Z: -1,
    camPosX: 0, camPosY: 2.0, camPosZ: 6.5,
    look90X: 0, look90Y: 1.8, look90Z: 0,
  };
  const cam = new THREE.PerspectiveCamera(48, 16 / 9, 0.35, 380);
  const railCoords = [[-2.65, -0.45], [2.65, -0.45], [-2.65, -1.85], [2.65, -1.85]];
  for (let i = 0; i < FINANCIAL_SCENARIO2_DWELL_WINDOWS.length; i++) {
    const [t0, t1] = FINANCIAL_SCENARIO2_DWELL_WINDOWS[i];
    const s2 = computeFinancialScenario2State((t0 + t1) * 0.5, true);
    const pose = computeFinancialScenario2CameraPose(anchor, s2, false);
    cam.position.set(pose.camX, pose.camY, pose.camZ);
    cam.lookAt(pose.lookX, pose.lookY, pose.lookZ);
    cam.updateMatrixWorld(true);

    const objY = 0.76 + s2.liftWorldOffsetY + 0.98;
    const contractLeft = new THREE.Vector3(-0.48 - 0.55, objY, 0.10).project(cam);
    const reportRight = new THREE.Vector3(1.38 + 0.55, objY, 0.09).project(cam);
    for (const [rx, rz] of railCoords) {
      const railProj = new THREE.Vector3(rx, objY, rz).project(cam);
      const outsideHorizontally = railProj.x < contractLeft.x || railProj.x > reportRight.x;
      assert.ok(outsideHorizontally, `stop ${i + 1}: rail (${rx}, ${rz}) NDC x=${railProj.x.toFixed(3)} stays clear of [${contractLeft.x.toFixed(3)}, ${reportRight.x.toFixed(3)}]`);
    }
  }

  // 4) 3D rig checks: header beam AABB vs pylons/collars, zero risk fill meshes, compact platinum report draw calls
  const makeCtx = () => ({
    save() {}, restore() {}, setTransform() {}, clearRect() {}, fillRect() {}, strokeRect() {},
    beginPath() {}, moveTo() {}, lineTo() {}, closePath() {}, arc() {}, quadraticCurveTo() {}, bezierCurveTo() {},
    rect() {}, clip() {}, fill() {}, stroke() {}, fillText() {}, drawImage() {},
    createLinearGradient: () => ({ addColorStop() {} }),
    getImageData: () => ({ data: new Uint8ClampedArray(16) }),
    putImageData() {},
  });
  const prevDoc = globalThis.document;
  const makeEl = (tag) => (tag === 'canvas'
    ? { width: 256, height: 256, getContext: makeCtx }
    : { addEventListener() {}, removeEventListener() {}, style: {} });
  globalThis.document = {
    createElement: makeEl,
    createElementNS: (_ns, tag) => makeEl(tag),
  };
  try {
    const { createFinancialRoomRig } = await import('./src/scene/financialRoomRig.js');
    const { createFinancialCourtroomRig } = await import('./src/scene/financialCourtroomRig.js');
    const scene = new THREE.Scene();
    const room = createFinancialRoomRig({ scene, maxAnisotropy: 2 });
    const court = createFinancialCourtroomRig({ scene, maxAnisotropy: 2 });

    room.root.updateMatrixWorld(true);
    const titleBox = new THREE.Box3().setFromObject(room.engravedTitleMesh);
    const btnBox = new THREE.Box3().setFromObject(room.beamReturnBtnMesh);
    const maxPylonNodeZ = 1.70; // front pylon collar / chrome rod outer edge
    assert.ok(titleBox.min.z >= maxPylonNodeZ + 0.10, `engraved title minZ (${titleBox.min.z.toFixed(3)}) clears pylons by >= 0.10`);
    assert.ok(btnBox.min.z >= maxPylonNodeZ + 0.10, `return button minZ (${btnBox.min.z.toFixed(3)}) clears pylons by >= 0.10`);

    // Every risk frame has 0 fill planes (border mesh only)
    for (let i = 0; i < room.contractRiskFrames.length; i++) {
      const rf = room.contractRiskFrames[i];
      assert.equal(rf.group.children.length, 1, `risk frame ${i} has no fill plane`);
      assert.equal(rf.fillMat, undefined, `risk frame ${i} has no fillMat`);
    }
    assert.equal(court.missedRiskGroup.children.length, 1, 'courtroom p.3.2 risk frame has no fill plane');

    // Consolidated platinum report draw calls (down from 13 to <= 7) & no old tier1ScanPlane
    let reportMeshes = 0;
    room.sideReportPlatformGroup.traverse((o) => { if (o.isMesh) reportMeshes++; });
    assert.ok(reportMeshes <= 7, `platinum report uses <= 7 draw calls (got ${reportMeshes})`);
    assert.equal(room.tier1Group.children.length, 4, 'tier 1 removes old tier1ScanPlane (4 merged meshes only)');
  } finally {
    globalThis.document = prevDoc;
  }

  // 5) Shared PBR texture loader helper: color spaces, RepeatWrapping, mipmaps & onTextureLoaded warmup hook
  const loadedSlots = [];
  const mockLoader = {
    load(url, onLoad) {
      const tex = new THREE.Texture();
      tex.name = url;
      onLoad?.(tex);
      return tex;
    },
  };
  const pbrSet = loadPbrTextureSet({
    mapUrl: '/assets/textures/blue_metal_plate/blue_metal_plate_diff_1k.jpg',
    normalUrl: '/assets/textures/blue_metal_plate/blue_metal_plate_nor_gl_1k.jpg',
    roughnessUrl: '/assets/textures/blue_metal_plate/blue_metal_plate_rough_1k.jpg',
    maxAnisotropy: 4,
    onTextureLoaded: (_tex, slot) => loadedSlots.push(slot),
    loader: mockLoader,
  });
  assert.equal(pbrSet.map.colorSpace, THREE.SRGBColorSpace);
  assert.equal(pbrSet.normalMap.colorSpace, THREE.NoColorSpace);
  assert.equal(pbrSet.roughnessMap.colorSpace, THREE.NoColorSpace);
  assert.equal(pbrSet.map.wrapS, THREE.RepeatWrapping);
  assert.equal(pbrSet.map.generateMipmaps, true);
  assert.deepEqual(loadedSlots, ['map', 'normalMap', 'roughnessMap']);
});

test('3D UI text readability: 25 FPS stays at 1.0x DPR and configureUiTextTexture honors UI anisotropy floor', async () => {
  const { createQualityHysteresisRegulator } = await import('./src/config/deviceProfile.js');
  const reg = createQualityHysteresisRegulator({ initialPreset: 'low', canUpgradeToHigh: false });
  for (let i = 0; i < 6; i++) {
    const r = reg.evaluateWindow({ avgFrameMs: 40, maxFrameMs: 44, windowMs: 1000, canSample: true });
    assert.equal(r.emergencyScale, false, '25 FPS (40ms) must not drop pixelRatio to 0.85x');
  }
  const THREE = await import('three');
  const {
    configureUiTextTexture,
    configureDynamicTexture,
    setUiTextMaxAnisotropy,
  } = await import('./src/core/textures.js');
  setUiTextMaxAnisotropy(8);
  try {
    const uiTex = new THREE.Texture();
    configureUiTextTexture(uiTex, 2, true);
    assert.equal(uiTex.minFilter, THREE.LinearMipmapNearestFilter);
    assert.equal(uiTex.anisotropy, 8, 'UI text uses high anisotropy even when PBR anisotropy is capped at 2');

    const dynTex = new THREE.Texture();
    configureDynamicTexture(dynTex, 2, true);
    assert.equal(dynTex.minFilter, THREE.LinearFilter);
    assert.equal(dynTex.anisotropy, 2, 'dynamic textures keep caller anisotropy');
  } finally {
    setUiTextMaxAnisotropy(1);
  }
});
