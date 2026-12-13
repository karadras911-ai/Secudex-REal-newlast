  import * as THREE from 'three';
import { STAGES, STAGE_DURATIONS } from '../config/stages.js';
import { CONTRACT_PAGES } from '../config/contractData.js';
import { CUBE_HALF } from '../config/constants.js';
import {
  getPageDuration,
  shouldPlayStartupIntro,
  getLogoPreludeState,
  getContractDropState,
  getBriefProjectionState,
  getPolarAscentCameraState,
  getContinuousPolarRelayState,
  getStorageTelemetry,
  getTransferRiskCardState,
  getRiskProjectionCameraState,
  getContractBalanceState,
  computeRetroTimerState,
  RETRO_TIMER_SCAN_SECONDS,
  GUIDE_BOARD_PHASES,
  GUIDE_STEP_BACK_SEC,
  GUIDE_ASSISTANT_ARRIVE_SEC,
  GUIDE_RETURN_SEC,
  isGuideBoardBlockingPlatformUi,
  getGuideBoardCameraPose,
  computeGuideBoardTransform,
  shouldShowGuideReturnPillar,
  FINANCIAL_GUARANTEE_PHASES,
  FINANCIAL_GUARANTEE_FLOOR_Y,
  FINANCIAL_FOLD_END_SEC,
  FINANCIAL_WARMUP_END_SEC,
  FINANCIAL_ROOM_BUILD_END_SEC,
  FINANCIAL_FLOOR2_BASE_Y,
  computeFinancialGuaranteeSceneAnchor,
  computeFinancialGuaranteeState,
  computeFinancialScenario1State,
  computeFinancialScenario1CameraPose,
  computeFinancialScenario2State,
  computeFinancialScenario2CameraPose,
  computeFinancialFloor1CameraPose,
  computeFinancialFloor2CameraPose,
} from './timelineMath.js';
import {
  buildFinancialScenario1Prompt,
  buildFinancialScenario2Prompt,
} from '../config/assistantPreset.js';
import { updateTechnosphereAnimation } from '../scene/aiSpheres.js';
import { updateIntroDirector } from './introDirector.js';
import { ensureFinalLogoCanvasReady } from '../core/textures.js';
import { tweenTo, killTween } from '../core/cameraMotion.js';

const BRIEF_CORNER_SIGNS = [
  [-0.5, 0.5],
  [0.5, 0.5],
  [-0.5, -0.5],
  [0.5, -0.5],
];

const RISK_CARD_ANCHORS = [
  [-1.15, 0.40],
  [0, 0.46],
  [1.15, 0.40],
  [-1.15, -0.40],
  [0, -0.46],
  [1.15, -0.40],
];

export function createStageRunner({
  state,
  sessionActionLog = null,
  isMobile,
  isSoftwareGl = false,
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
  logoPreludeRig = null,
  setPreludeBoost = null,
  roboMenuRig,
  assistantRig = null,
  retroTimerRig = null,
  guideBoardRig = null,
  guideReturnPillarRig = null,
  financialSeedRig = null,
  financialRoomRig = null,
  financialCourtroomRig = null,
  sfx,
  voicePlayer,
  hud,
  irisOverlay,
  finalLogoScreen,
}) {
  const smooth01 = (v) => {
    const c = v <= 0 ? 0 : (v >= 1 ? 1 : v);
    return c * c * (3 - 2 * c);
  };
  const _v1 = new THREE.Vector3();
  const _v2 = new THREE.Vector3();
  const _v3 = new THREE.Vector3();
  const _scanLeft = new THREE.Vector3();
  const _scanRight = new THREE.Vector3();
  const _scanCenter = new THREE.Vector3();
  const _scanOrigin = new THREE.Vector3();
  const _scanTmp = new THREE.Vector3();
  const _vaultWorld = new THREE.Vector3();
  const _foldOrigin = new THREE.Vector3();
  const _foldPortal = new THREE.Vector3(-2.90, -0.35, 0.25);
  const _briefCamPos = new THREE.Vector3();
  const _briefCorner = new THREE.Vector3();
  const _orbDummy = new THREE.Object3D();
  const _orbPos = new THREE.Vector3();
  const _pktDummy = new THREE.Object3D();
  const _pktPos = new THREE.Vector3();
  const _cardPos = new THREE.Vector3();
  const _cardState = {
    visible: false,
    curveT: 0,
    scale: 0.3,
    opacity: 0,
    absorbPulse: 0,
  };
  const cameraBreathingAmp = deviceProfile?.cameraBreathingAmp ?? 0.025;

  const _dropState = {
    posY: 0.1,
    posZ: -18.5,
    scale: 1,
    spinY: 0,
    beamOpacity: 0,
    capsuleOpacity: 0,
    contractReveal: 1,
    entryAlpha: 0,
    portalEnergy: 0,
    digitizeProgress: 0,
    digitizeIntensity: 0,
  };
  const _briefState = {
    frameAlpha: 0, rayOpacity: 0, posX: 1.85, posY: 1.05, posZ: 8.2, scale: 1,
    lines: [{ alpha: 0, slideY: -18 }, { alpha: 0, slideY: -18 }, { alpha: 0, slideY: -18 }],
  };
  const _polarCamState = {
    camY: 11.4, camZ: 17.0, lookY: 14.9, lookZ: -1.3, beamHeadY: 29.4, forwardBeamProgress: 0, windowReveal: 0,
  };
  const _relayCamState = {
    camY: 11.4, camZ: 17.0, lookY: 14.9, lookZ: -1.3, fov: 48, relayProgress: 0,
  };
  const _riskCamState = {
    camX: 0, camY: 0.25, camZ: 16.4, lookX: 0, lookY: 2.45, lookZ: -0.2,
    focusWeight: 0, projAlpha: 0, projScale: 0.85, projY: 0.20, projZ: CUBE_HALF + 0.34,
  };
  const _balanceState = {
    mode: 'logo',
    logoScale: 1,
    logoSplit: 0,
    logoAssemble: 1,
    wordmarkReveal: 1,
    shimmerSweep: -1,
    haloPulse: 0,
    scalesReveal: 0,
    absorbProgress: 0,
    supplierPct: 50,
    clientPct: 50,
    tiltRad: 0,
    activeWeightsCount: 0,
  };
  const _retroTimerState = {
    visible: false,
    seconds: RETRO_TIMER_SCAN_SECONDS,
    mode: 'standby',
    active: false,
    colonOn: true,
  };
  // Состояние отхода камеры и доски-путеводителя после стартового облёта (0 аллокаций в кадре)
  const _guideTransform = {
    boardX: 0, boardY: 0, boardZ: 0, scale: 1, worldW: 3.24, worldH: 4.92,
    visW: 10, visH: 6, fwdX: 0, fwdY: 0, fwdZ: -1, upX: 0, upY: 1, upZ: 0,
    assistantX: 0, assistantY: 3, assistantZ: 14, assistantScale: 0.68,
  };
  const _guideCamStartPos = new THREE.Vector3();
  const _guideCamStartLook = new THREE.Vector3();
  const _guideCamTargetPos = new THREE.Vector3();
  const _guideCamTargetLook = new THREE.Vector3();
  const _guidePerchObj = { x: 0, y: 0, z: 0, scale: 0.68 };
  const _guideCamTmpQuat = new THREE.Quaternion();
  const _guideLookMat = new THREE.Matrix4();
  const _guideUpVec = new THREE.Vector3(0, 1, 0);
  let guidePhaseTimer = 0;
  let guideCloseOpenPanel = false;

  function computeAndApplyGuideAnchor(fromPos, fromLook, camQuat) {
    computeGuideBoardTransform({
      camPos: fromPos,
      lookAt: fromLook,
      fovDeg: camera.fov,
      aspect: camera.aspect || (window.innerWidth / Math.max(1, window.innerHeight)),
      isMobile,
    }, _guideTransform);
    guideBoardRig?.setAnchorTransform?.(_guideTransform, camQuat);
    _guidePerchObj.x = _guideTransform.assistantX;
    _guidePerchObj.y = _guideTransform.assistantY;
    _guidePerchObj.z = _guideTransform.assistantZ;
    _guidePerchObj.scale = _guideTransform.assistantScale;
  }

  function startGuideBoardSequence(options = {}) {
    if (!guideBoardRig) return;
    const pose = getGuideBoardCameraPose(isMobile);
    _guideCamStartPos.copy(camera.position);
    _guideCamStartLook.copy(controls.target);
    _guideCamTargetPos.set(pose.pos[0], pose.pos[1], pose.pos[2]);
    _guideCamTargetLook.set(pose.look[0], pose.look[1], pose.look[2]);
    guidePhaseTimer = 0;
    guideCloseOpenPanel = false;
    state.guideBoardActive = true;
    if (options?.instant) {
      camera.position.copy(_guideCamTargetPos);
      controls.target.copy(_guideCamTargetLook);
      camera.lookAt(controls.target);
      camera.updateMatrixWorld(true);
      computeAndApplyGuideAnchor(camera.position, controls.target, camera.quaternion);
      state.hasVisitedGuideBoard = true;
      state.guideBoardPhase = GUIDE_BOARD_PHASES.OPEN;
      controls.enabled = true;
      guideBoardRig.setPhase(GUIDE_BOARD_PHASES.OPEN);
      assistantRig?.enterGuidePerch?.(_guidePerchObj, { isInitialGuideOpen: false });
      guideBoardRig.update?.(5.0, 5.0);
      hud.syncUI();
      return;
    }
    state.guideBoardPhase = GUIDE_BOARD_PHASES.STEPPING_BACK;
    controls.enabled = false;
    guideBoardRig.setPhase(GUIDE_BOARD_PHASES.STEPPING_BACK);
    hud.syncUI();
  }

  function returnToGuideBoard() {
    if (!guideBoardRig || state.guideBoardActive) return;
    if (state.financialGuaranteeActive) {
      exitFinancialGuarantee();
    }
    stopSlideTransition();
    roboMenuRig?.setDeployed?.(false, { immediate: false });
    if (state.stage !== STAGES.INTRO) {
      const prevCamX = camera.position.x;
      const prevCamY = camera.position.y;
      const prevCamZ = camera.position.z;
      const prevLookX = controls.target.x;
      const prevLookY = controls.target.y;
      const prevLookZ = controls.target.z;
      state.hasPlayedStartupIntro = true;
      enterStage(STAGES.INTRO, null);
      camera.position.set(prevCamX, prevCamY, prevCamZ);
      controls.target.set(prevLookX, prevLookY, prevLookZ);
      camera.lookAt(controls.target);
    }
    startGuideBoardSequence();
  }

  function closeGuideBoard({ openProjectionPanel = false, fromGuideButton = false } = {}) {
    if (!state.guideBoardActive || state.guideBoardPhase === GUIDE_BOARD_PHASES.CLOSING) return;
    const pose = getGuideBoardCameraPose(isMobile);
    _guideCamStartPos.copy(camera.position);
    _guideCamStartLook.copy(controls.target);
    _guideCamTargetPos.set(pose.platformPos[0], pose.platformPos[1], pose.platformPos[2]);
    _guideCamTargetLook.set(pose.platformLook[0], pose.platformLook[1], pose.platformLook[2]);
    guidePhaseTimer = 0;
    guideCloseOpenPanel = Boolean(openProjectionPanel);
    state.guideBoardPhase = GUIDE_BOARD_PHASES.CLOSING;
    controls.enabled = false;
    guideBoardRig?.setPhase?.(GUIDE_BOARD_PHASES.CLOSING);
    if (fromGuideButton) {
      assistantRig?.enterAnalysisFromGuide?.();
    } else {
      assistantRig?.leaveGuidePerch?.();
    }
  }

  function syncGuideBoardViewport() {
    if (
      state.guideBoardPhase !== GUIDE_BOARD_PHASES.ASSISTANT_ARRIVING &&
      state.guideBoardPhase !== GUIDE_BOARD_PHASES.BUILDING &&
      state.guideBoardPhase !== GUIDE_BOARD_PHASES.OPEN
    ) {
      return;
    }
    const pose = getGuideBoardCameraPose(isMobile);
    _v1.set(pose.pos[0], pose.pos[1], pose.pos[2]);
    _v2.set(pose.look[0], pose.look[1], pose.look[2]);
    _guideLookMat.lookAt(_v1, _v2, _guideUpVec);
    _guideCamTmpQuat.setFromRotationMatrix(_guideLookMat);
    computeAndApplyGuideAnchor(_v1, _v2, _guideCamTmpQuat);
    assistantRig?.updateGuidePerchTarget?.(_guidePerchObj);
  }

  function updateGuideBoardFlow(dt) {
    const phase = state.guideBoardPhase;
    if (!isGuideBoardBlockingPlatformUi(phase)) return;
    const safeDt = Math.min(0.1, Math.max(0, dt));
    guidePhaseTimer += safeDt;

    if (phase === GUIDE_BOARD_PHASES.STEPPING_BACK) {
      const p = smooth01(guidePhaseTimer / GUIDE_STEP_BACK_SEC);
      camera.position.lerpVectors(_guideCamStartPos, _guideCamTargetPos, p);
      controls.target.lerpVectors(_guideCamStartLook, _guideCamTargetLook, p);
      camera.lookAt(controls.target);
      if (guidePhaseTimer >= GUIDE_STEP_BACK_SEC) {
        camera.position.copy(_guideCamTargetPos);
        controls.target.copy(_guideCamTargetLook);
        camera.lookAt(controls.target);
        camera.updateMatrixWorld(true);
        computeAndApplyGuideAnchor(camera.position, controls.target, camera.quaternion);
        guidePhaseTimer = 0;

        // Сначала прилетает помощник (если не отключён пользователем), а затем под ним выстраивается доска-путеводитель
        const mutedByUser = Boolean(assistantRig?.isUserDismissed?.());
        if (!mutedByUser) {
          state.guideBoardPhase = GUIDE_BOARD_PHASES.ASSISTANT_ARRIVING;
          guideBoardRig?.setPhase?.(GUIDE_BOARD_PHASES.ASSISTANT_ARRIVING);
          assistantRig?.enterGuidePerch?.(_guidePerchObj, { isInitialGuideOpen: !state.hasVisitedGuideBoard });
          state.hasVisitedGuideBoard = true;
        } else {
          state.guideBoardPhase = GUIDE_BOARD_PHASES.BUILDING;
          guideBoardRig?.setPhase?.(GUIDE_BOARD_PHASES.BUILDING);
          state.hasVisitedGuideBoard = true;
        }
      }
    } else if (phase === GUIDE_BOARD_PHASES.ASSISTANT_ARRIVING) {
      if (guidePhaseTimer >= GUIDE_ASSISTANT_ARRIVE_SEC) {
        state.guideBoardPhase = GUIDE_BOARD_PHASES.BUILDING;
        guidePhaseTimer = 0;
        guideBoardRig?.setPhase?.(GUIDE_BOARD_PHASES.BUILDING);
      }
    } else if (phase === GUIDE_BOARD_PHASES.BUILDING) {
      if (guideBoardRig?.isOpen?.()) {
        state.guideBoardPhase = GUIDE_BOARD_PHASES.OPEN;
        controls.enabled = true;
      }
    } else if (phase === GUIDE_BOARD_PHASES.CLOSING) {
      const p = smooth01(guidePhaseTimer / GUIDE_RETURN_SEC);
      camera.position.lerpVectors(_guideCamStartPos, _guideCamTargetPos, p);
      controls.target.lerpVectors(_guideCamStartLook, _guideCamTargetLook, p);
      camera.lookAt(controls.target);
      if (guidePhaseTimer >= GUIDE_RETURN_SEC) {
        camera.position.copy(_guideCamTargetPos);
        controls.target.copy(_guideCamTargetLook);
        camera.lookAt(controls.target);
        state.guideBoardPhase = GUIDE_BOARD_PHASES.DONE;
        state.guideBoardActive = false;
        guideBoardRig?.setPhase?.(GUIDE_BOARD_PHASES.DONE);
        roboMenuRig?.setDeployed?.(guideCloseOpenPanel, { immediate: !guideCloseOpenPanel });
        controls.enabled = true;
        hud.syncUI();
      }
    }
  }

  // Сцена «Финансовая гарантия»: поворот камеры на 90° на месте + подлёт помощника + посадка в квадрат + капсульное зерно
  const _finAnchor = {};
  const _finState = {};
  const _finScenario1State = {};
  const _finScenario2State = {};
  const _finCamPose = {};
  const _finPillarPlacement = { x: 0, y: 0, z: 0, rotY: 0, scale: 0.5, compactBack: true };
  const _finFloorCtx = { activeFloor: 1 };
  const _finCamFwd = new THREE.Vector3();
  const _finCamRight = new THREE.Vector3();
  const _finCamUp = new THREE.Vector3();
  const _finWorldUp = new THREE.Vector3(0, 1, 0);
  const _finCamGlideStartPos = new THREE.Vector3();
  const _finCamGlideStartLook = new THREE.Vector3();
  const _finCamGlideTargetPos = new THREE.Vector3();
  const _finCamGlideTargetLook = new THREE.Vector3();
  const _finLightColorBase = new THREE.Color(0xfff5e8);
  const _finLightColorViolet = new THREE.Color(0xc4b5fd);
  let finTimer = 0;
  let finScenario1Timer = 0;
  let finScenario2Timer = 0;
  let finTouchdownSfxPlayed = false;
  let finFoldSfxPlayed = false;
  let finWarmupSfxPlayed = false;
  let finTransformSfxPlayed = false;
  let finControlsUnlocked = false;
  let finRoomReadySynced = false;
  let finCamGlideActive = false;
  let finCamGlideTimer = 0;
  let finCamGlideDuration = 1.2;

  function startFinCameraGlide(tx, ty, tz, lx, ly, lz, durationSec = 1.2) {
    _finCamGlideStartPos.copy(camera.position);
    _finCamGlideStartLook.copy(controls.target);
    _finCamGlideTargetPos.set(tx, ty, tz);
    _finCamGlideTargetLook.set(lx, ly, lz);
    finCamGlideActive = true;
    finCamGlideTimer = 0;
    finCamGlideDuration = Math.max(0.25, durationSec);
    state.userCameraOverride = false;
  }

  function openSideSeedScene({
    turnSign = -1,
    scenario = 'financial_guarantee',
    startAtFloor = 1,
    instantReady = false,
    fromGuideButton = false,
  } = {}) {
    if (state.financialGuaranteeActive) return;
    stopSlideTransition();
    const aGroup = assistantRig?.assistantGroup;
    const startAssistantPos = (aGroup && aGroup.visible) ? aGroup.position : null;
    const startAssistantScale = (aGroup && aGroup.visible) ? aGroup.scale.x : null;
    const enableRoomBuild = scenario === 'financial_guarantee';

    computeFinancialGuaranteeSceneAnchor({
      camPos: camera.position,
      lookAt: controls.target,
      floorY: FINANCIAL_GUARANTEE_FLOOR_Y,
      isMobile,
      turnSign,
      enableRoomBuild,
      startAssistantPos,
      startAssistantScale,
    }, _finAnchor);

    // Плавно сворачиваем доску-путеводитель без возврата камеры к платформе
    state.guideBoardActive = false;
    state.guideBoardPhase = GUIDE_BOARD_PHASES.DONE;
    guideBoardRig?.setPhase?.(GUIDE_BOARD_PHASES.CLOSING);

    state.financialGuaranteeActive = true;
    state.financialGuaranteeScenario = scenario;
    state.financialGuaranteePhase = FINANCIAL_GUARANTEE_PHASES.TURNING;
    state.financialGuaranteeFloor = enableRoomBuild && startAtFloor === 2 ? 2 : 1;
    state.financialScenario1Active = false;
    state.financialScenario2Active = false;
    finTimer = 0;
    finScenario1Timer = 0;
    finScenario2Timer = 0;
    finTouchdownSfxPlayed = false;
    finFoldSfxPlayed = false;
    finWarmupSfxPlayed = false;
    finTransformSfxPlayed = false;
    finControlsUnlocked = false;
    finRoomReadySynced = false;
    finCamGlideActive = false;
    controls.enabled = false;

    financialSeedRig?.setAnchor?.(_finAnchor);
    if (enableRoomBuild) {
      financialRoomRig?.setAnchor?.(_finAnchor);
      financialCourtroomRig?.setAnchor?.(_finAnchor);
    } else {
      financialRoomRig?.hide?.();
      financialCourtroomRig?.hide?.();
    }
    assistantRig?.enterFinancialSeed?.({ keepVoiceSession: Boolean(fromGuideButton) });
    if (fromGuideButton) {
      assistantRig?.triggerGuideSectionReaction?.(scenario);
    }

    if (enableRoomBuild && instantReady) {
      finTimer = FINANCIAL_ROOM_BUILD_END_SEC + 0.05;
      finTouchdownSfxPlayed = true;
      finFoldSfxPlayed = true;
      finWarmupSfxPlayed = true;
      finTransformSfxPlayed = true;
      state.financialGuaranteePhase = FINANCIAL_GUARANTEE_PHASES.ROOM_READY;
      finControlsUnlocked = true;
      finRoomReadySynced = true;
      camera.up.set(0, 1, 0);
      if (state.financialGuaranteeFloor === 2) {
        computeFinancialFloor2CameraPose(_finAnchor, isMobile, _finCamPose);
      } else {
        computeFinancialFloor1CameraPose(_finAnchor, _finCamPose);
      }
      camera.position.set(_finCamPose.camX, _finCamPose.camY, _finCamPose.camZ);
      controls.target.set(_finCamPose.lookX, _finCamPose.lookY, _finCamPose.lookZ);
      camera.lookAt(controls.target);
      controls.enabled = true;
    } else {
      sfx?.playContractBeamSound?.();
    }
    hud.syncUI();
  }

  function openFinancialGuarantee(options = {}) {
    openSideSeedScene({
      turnSign: -1,
      scenario: 'financial_guarantee',
      startAtFloor: options?.startAtFloor === 2 ? 2 : 1,
      instantReady: Boolean(options?.instantReady),
      fromGuideButton: Boolean(options?.fromGuideButton),
    });
  }

  function openLawyerParticipation(options = {}) {
    openSideSeedScene({
      turnSign: 1,
      scenario: 'lawyer_participation',
      fromGuideButton: Boolean(options?.fromGuideButton),
    });
  }

  let finScenario2CutLogged = false;
  let finScenario2CamTracking = false;
  let finScenario2TimeFrozen = false;
  let courtroomIrisWaitSec = 0;
  const COURTROOM_PAGES_WAIT_MAX_SEC = 1.5;

  function triggerFinancialScenario1() {
    if (
      !state.financialGuaranteeActive ||
      !_finAnchor.enableRoomBuild ||
      state.financialGuaranteePhase !== FINANCIAL_GUARANTEE_PHASES.ROOM_READY
    ) {
      return;
    }
    state.financialGuaranteeFloor = 1;
    state.financialScenario1Active = true;
    state.financialScenario2Active = false;
    finScenario1Timer = 0;
    finScenario2Timer = 0;
    finScenario2CamTracking = false;
    finScenario2CutLogged = false;
    if (irisOverlay) irisOverlay.style.opacity = '0';

    computeFinancialScenario1CameraPose(_finAnchor, 1, isMobile, _finCamPose);
    startFinCameraGlide(
      _finCamPose.targetCamX,
      _finCamPose.targetCamY,
      _finCamPose.targetCamZ,
      _finCamPose.targetLookX,
      _finCamPose.targetLookY,
      _finCamPose.targetLookZ,
      1.65
    );

    // Озвучка Сценария 1 идёт ТОЛЬКО голосом через скрытый промпт (если пользователь не выключал помощника)
    const scenarioPrompt = buildFinancialScenario1Prompt(state);
    assistantRig?.triggerVoiceOnlyPrompt?.(scenarioPrompt);
    sfx?.playDataTransferSound?.(false);
    hud.syncUI();
  }

  function triggerFinancialScenario2() {
    if (
      !state.financialGuaranteeActive ||
      !_finAnchor.enableRoomBuild ||
      state.financialGuaranteePhase !== FINANCIAL_GUARANTEE_PHASES.ROOM_READY
    ) {
      return;
    }
    state.financialGuaranteeFloor = 1;
    state.financialScenario1Active = false;
    state.financialScenario2Active = true;
    finScenario1Timer = 0;
    finScenario2Timer = 0;
    finScenario2CamTracking = true;
    finScenario2CutLogged = false;
    finScenario2TimeFrozen = false;
    courtroomIrisWaitSec = 0;
    finCamGlideActive = false;
    controls.enabled = false;
    if (irisOverlay) irisOverlay.style.opacity = '0';

    // Озвучка Сценария 2 идёт ТОЛЬКО голосом через скрытый промпт (если пользователь не выключал помощника)
    const scenarioPrompt = buildFinancialScenario2Prompt(state);
    assistantRig?.triggerVoiceOnlyPrompt?.(scenarioPrompt);
    sfx?.playContractBeamSound?.();
    hud.syncUI();
  }

  function setFinancialFloor(floor) {
    if (
      !state.financialGuaranteeActive ||
      !_finAnchor.enableRoomBuild ||
      state.financialGuaranteePhase !== FINANCIAL_GUARANTEE_PHASES.ROOM_READY
    ) {
      return;
    }
    const nextFloor = floor === 2 ? 2 : 1;
    state.financialGuaranteeFloor = nextFloor;
    finScenario2CamTracking = false;
    if (nextFloor === 1) {
      state.financialScenario2Active = false;
      finScenario2Timer = 0;
    } else if (state.financialScenario2Active && !_finScenario2State.inCourtroom) {
      // Прямой осмотр 2-го этажа без ожидания лифта
      state.financialScenario2Active = false;
      finScenario2Timer = 0;
    }
    if (irisOverlay) irisOverlay.style.opacity = '0';

    if (nextFloor === 2) {
      if (state.financialScenario2Active) {
        computeFinancialScenario2CameraPose(_finAnchor, 1, isMobile, _finCamPose);
        startFinCameraGlide(
          _finCamPose.targetCamX,
          _finCamPose.targetCamY,
          _finCamPose.targetCamZ,
          _finCamPose.targetLookX,
          _finCamPose.targetLookY,
          _finCamPose.targetLookZ,
          1.25
        );
      } else {
        computeFinancialFloor2CameraPose(_finAnchor, isMobile, _finCamPose);
        startFinCameraGlide(
          _finCamPose.camX,
          _finCamPose.camY,
          _finCamPose.camZ,
          _finCamPose.lookX,
          _finCamPose.lookY,
          _finCamPose.lookZ,
          1.25
        );
      }
    } else if (state.financialScenario1Active) {
      computeFinancialScenario1CameraPose(_finAnchor, 1, isMobile, _finCamPose);
      startFinCameraGlide(
        _finCamPose.targetCamX,
        _finCamPose.targetCamY,
        _finCamPose.targetCamZ,
        _finCamPose.targetLookX,
        _finCamPose.targetLookY,
        _finCamPose.targetLookZ,
        1.15
      );
    } else {
      computeFinancialFloor1CameraPose(_finAnchor, _finCamPose);
      startFinCameraGlide(
        _finCamPose.camX,
        _finCamPose.camY,
        _finCamPose.camZ,
        _finCamPose.lookX,
        _finCamPose.lookY,
        _finCamPose.lookZ,
        1.15
      );
    }
    sfx?.playDataTransferSound?.(false);
    hud.syncUI();
  }

  function exitFinancialGuarantee() {
    if (!state.financialGuaranteeActive) return;
    state.financialGuaranteeActive = false;
    state.financialGuaranteeScenario = null;
    state.financialGuaranteePhase = FINANCIAL_GUARANTEE_PHASES.IDLE;
    state.financialGuaranteeFloor = 1;
    state.financialScenario1Active = false;
    state.financialScenario2Active = false;
    finTimer = 0;
    finScenario1Timer = 0;
    finScenario2Timer = 0;
    finScenario2CamTracking = false;
    finScenario2CutLogged = false;
    finControlsUnlocked = false;
    finRoomReadySynced = false;
    finCamGlideActive = false;
    camera.up.set(0, 1, 0);
    if (irisOverlay) irisOverlay.style.opacity = '0';
    lights.scanLight.intensity = 0;
    lights.scanLight.distance = 8.5;
    lights.scanLight.color.setHex(0x38bdf8);
    lights.bottomLight.intensity = 3.8;
    lights.rimLight.intensity = 1.85;
    guideReturnPillarRig?.resetPlacement?.();
    financialSeedRig?.hide?.();
    financialRoomRig?.hide?.();
    financialCourtroomRig?.hide?.();
    assistantRig?.exitFinancialSeed?.();
    hud.syncUI();
  }

  function updateFinancialGuaranteeFlow(dt, t) {
    if (!state.financialGuaranteeActive) return;
    const safeDt = Math.min(0.1, Math.max(0, dt));
    finTimer += safeDt;

    computeFinancialGuaranteeState(finTimer, _finAnchor, _finState);
    state.financialGuaranteePhase = _finState.phase;

    if (state.financialScenario1Active) {
      finScenario1Timer += safeDt;
    }
    if (state.financialScenario2Active && !finScenario2TimeFrozen) {
      finScenario2Timer += safeDt;
    }
    computeFinancialScenario1State(finScenario1Timer, state.financialScenario1Active, _finScenario1State);
    computeFinancialScenario2State(finScenario2Timer, state.financialScenario2Active, _finScenario2State);

    // Переключение этажа в Зал суда в точке пика кинематографичного затухания Сценария 2
    if (state.financialScenario2Active && _finScenario2State.inCourtroom && !finScenario2CutLogged) {
      finScenario2CutLogged = true;
      state.financialGuaranteeFloor = 2;
      sessionActionLog?.record?.('fg_courtroom_arrival', 'Сцена перешла в 2-й этаж Зала суда с подсветкой пропущенного 4-го риска');
      hud.syncUI();
    }

    // 1. Управление камерой:
    //    - фаза входа (разворот ±90° и сборка 1-го этажа);
    //    - синхронное сопровождение лифта Сценария 2 сквозь 4 этажа + скрытый переход в Зал суда;
    //    - либо плавный glide при переключении этажей / Сценария 1.
    if (!finControlsUnlocked) {
      camera.position.set(_finState.camX, _finState.camY, _finState.camZ);
      controls.target.set(_finState.lookX, _finState.lookY, _finState.lookZ);
      if (Math.abs(_finState.bankRoll) > 1e-5) {
        _finCamFwd.set(
          _finState.lookX - _finState.camX,
          _finState.lookY - _finState.camY,
          _finState.lookZ - _finState.camZ
        ).normalize();
        _finCamRight.crossVectors(_finCamFwd, _finWorldUp).normalize();
        _finCamUp.crossVectors(_finCamRight, _finCamFwd).normalize();
        camera.up.copy(_finCamUp).multiplyScalar(Math.cos(_finState.bankRoll))
          .addScaledVector(_finCamRight, Math.sin(_finState.bankRoll))
          .normalize();
      } else {
        camera.up.set(0, 1, 0);
      }
      camera.lookAt(controls.target);

      const readyPhase = _finAnchor.enableRoomBuild
        ? FINANCIAL_GUARANTEE_PHASES.ROOM_READY
        : FINANCIAL_GUARANTEE_PHASES.SEED_REST;
      if (_finState.phase === readyPhase) {
        finControlsUnlocked = true;
        camera.up.set(0, 1, 0);
        controls.target.set(_finAnchor.look90X, _finAnchor.look90Y, _finAnchor.look90Z);
        camera.lookAt(controls.target);
        controls.enabled = true;
        if (!finRoomReadySynced) {
          finRoomReadySynced = true;
          hud.syncUI();
        }
      }
    } else if (state.financialScenario2Active && finScenario2CamTracking) {
      computeFinancialScenario2CameraPose(_finAnchor, _finScenario2State, isMobile, _finCamPose);
      camera.position.set(_finCamPose.camX, _finCamPose.camY, _finCamPose.camZ);
      controls.target.set(_finCamPose.lookX, _finCamPose.lookY, _finCamPose.lookZ);
      camera.up.set(0, 1, 0);
      camera.lookAt(controls.target);
      if (_finScenario2State.settled) {
        finScenario2CamTracking = false;
        controls.enabled = true;
      }
    } else if (finCamGlideActive) {
      if (state.userInteracting) {
        finCamGlideActive = false;
      } else {
        finCamGlideTimer += safeDt;
        const p = smooth01(finCamGlideTimer / finCamGlideDuration);
        camera.position.lerpVectors(_finCamGlideStartPos, _finCamGlideTargetPos, p);
        controls.target.lerpVectors(_finCamGlideStartLook, _finCamGlideTargetLook, p);
        camera.lookAt(controls.target);
        if (finCamGlideTimer >= finCamGlideDuration) {
          camera.position.copy(_finCamGlideTargetPos);
          controls.target.copy(_finCamGlideTargetLook);
          camera.lookAt(controls.target);
          finCamGlideActive = false;
          controls.enabled = true;
        }
      }
    }

    // 2. Обновление помощника, 3D-рига квадрата/капсулы, 1-го этажа (и 4-этажного лифта) и 2-го этажа (Зал суда)
    assistantRig?.applyFinancialSeedPose?.(_finState);
    financialSeedRig?.update?.(_finState, t);
    if (_finAnchor.enableRoomBuild) {
      _finFloorCtx.activeFloor = state.financialGuaranteeFloor === 2 ? 2 : 1;
      financialRoomRig?.update?.(_finState, t, _finScenario1State, _finScenario2State, _finFloorCtx);
      financialCourtroomRig?.update?.(_finState, t, _finScenario2State, _finFloorCtx);
    }

    // 3. Кинематографичное освещение и плавное затухание света в переходе лифт -> Зал суда
    const roomBuild = _finState.roomBuildProgress || 0;
    const rightX = -_finAnchor.fwd90Z;
    const rightZ = _finAnchor.fwd90X;
    const shieldGlow = _finScenario1State.shieldVioletGlow || 0;
    const s2LightScale = state.financialScenario2Active ? (_finScenario2State.lightScale ?? 1) : 1;
    let s2Darkness = state.financialScenario2Active ? (_finScenario2State.cinematicDarkness || 0) : 0;
    // Не открываем Зал суда поверх чёрных недогруженных страниц: держим ирис тёмным до готовности текстур (лимит 1.5 с)
    if (
      state.financialScenario2Active &&
      _finScenario2State.inCourtroom &&
      financialCourtroomRig?.arePagesReady &&
      !financialCourtroomRig.arePagesReady() &&
      courtroomIrisWaitSec < COURTROOM_PAGES_WAIT_MAX_SEC
    ) {
      courtroomIrisWaitSec += dt;
      s2Darkness = Math.max(s2Darkness, 0.995);
    }

    if (irisOverlay) {
      irisOverlay.style.opacity = s2Darkness > 0.002 ? s2Darkness.toFixed(3) : '0';
    }

    lights.bottomLight.intensity = 0.7 * s2LightScale;
    lights.rimLight.intensity = 0.65 * s2LightScale;

    if (_finAnchor.enableRoomBuild && state.financialScenario2Active && _finScenario2State.inLiftShaft) {
      const liftY = _finScenario2State.liftWorldOffsetY || 0;
      const tier = _finScenario2State.activeShaftTier || 0;
      // Нейтральный студийный холодно-белый свет (едва заметный оттенок ≤ 10% под этаж),
      // чтобы платиновый отчёт SECUDEX всегда оставался честной холодной платиной без сиреневой засветки!
      const tierHex = tier === 1 ? 0xedf6ff : (tier === 2 ? 0xfff8ee : (tier === 3 ? 0xf2f0ff : (tier === 4 ? 0xf5ecee : 0xf4f7fb)));
      lights.scanLight.color.setHex(tierHex);
      lights.scanLight.distance = 18;
      lights.scanLight.position.set(
        _finAnchor.squareX - _finAnchor.fwd90X * 2.8 + rightX * 0.35,
        _finAnchor.squareY + liftY + 2.55,
        _finAnchor.squareZ - _finAnchor.fwd90Z * 2.8 + rightZ * 0.35
      );
      lights.scanLight.intensity = (tier === 4 ? 2.4 : 2.9) * s2LightScale;
    } else if (_finAnchor.enableRoomBuild && (state.financialGuaranteeFloor === 2 || _finScenario2State.inCourtroom)) {
      lights.scanLight.color.setHex(0xfff5e8);
      lights.scanLight.distance = 18;
      lights.scanLight.position.set(
        _finAnchor.squareX - _finAnchor.fwd90X * 0.6,
        _finAnchor.squareY + FINANCIAL_FLOOR2_BASE_Y + 4.2,
        _finAnchor.squareZ - _finAnchor.fwd90Z * 0.6
      );
      lights.scanLight.intensity = 5.2 * s2LightScale;
    } else {
      lights.scanLight.distance = 14;
      if (shieldGlow > 0.005) {
        lights.scanLight.color.lerpColors(_finLightColorBase, _finLightColorViolet, Math.min(0.45, shieldGlow * 0.45));
      } else {
        lights.scanLight.color.setHex(roomBuild > 0.25 ? 0xfff5e8 : 0xdbeafe);
      }
      lights.scanLight.position.set(
        _finAnchor.squareX - _finAnchor.fwd90X * (1.15 + roomBuild * 1.95 + shieldGlow * 0.65) + rightX * (roomBuild * 1.65),
        _finAnchor.seedY + 1.55 + roomBuild * 1.25,
        _finAnchor.squareZ - _finAnchor.fwd90Z * (1.15 + roomBuild * 1.95 + shieldGlow * 0.65) + rightZ * (roomBuild * 1.65)
      );
      const seedLightBoost = _finState.squareReveal * 2.1 + (_finState.seamFlash || 0) * 2.4;
      const roomLightBoost = roomBuild * 3.8 + (_finState.shieldReveal || 0) * 0.45 + shieldGlow * 1.0;
      lights.scanLight.intensity = Math.max(seedLightBoost, roomLightBoost) * s2LightScale;
    }

    // 4. Звуковые акценты посадки, щелчка замка, 2-секундного прогрева и трансформации комнаты
    if (finTimer >= 3.30 && !finTouchdownSfxPlayed) {
      finTouchdownSfxPlayed = true;
      sfx?.playDataTransferSound?.(false);
    }
    if (finTimer >= 4.05 && !finFoldSfxPlayed) {
      finFoldSfxPlayed = true;
      sfx?.playSeedFoldSound?.();
    }
    if (_finAnchor.enableRoomBuild && finTimer >= FINANCIAL_FOLD_END_SEC + 0.05 && !finWarmupSfxPlayed) {
      finWarmupSfxPlayed = true;
      sfx?.playSeedWarmupSound?.();
    }
    if (_finAnchor.enableRoomBuild && finTimer >= FINANCIAL_WARMUP_END_SEC + 0.04 && !finTransformSfxPlayed) {
      finTransformSfxPlayed = true;
      sfx?.playRoomTransformSound?.();
    }
  }
  // Кадр заставки «Разрыв измерения» (заполняется getLogoPreludeState без аллокаций)
  const _preludeState = {
    progress: 0, darkAlpha: 1, sceneObjectsVisible: true, shouldTriggerAudio: false, audioStartSec: 16,
    camX: 0, camY: 50, camZ: 150, lookX: 0, lookY: 0, lookZ: 0, upX: 0, upY: 1, upZ: 0, fov: 50, warpBoost: 0,
    camSide: 1, camLocalX: 0, camLocalY: 0, comets: null,
    contour: 0, cutTop: 0, cutBottom: 0, cutLeft: 0, cutRight: 0, breathe: 0, open: 0, curl: 0, rim: 1,
    logoAlpha: 0, letterGlow: 0, flash: 0, bloomBoost: 0, fogScale: 1, portalVisible: true,
  };

  function applyPreludeCamera() {
    camera.up.set(_preludeState.upX, _preludeState.upY, _preludeState.upZ);
    camera.position.set(_preludeState.camX, _preludeState.camY, _preludeState.camZ);
    controls.target.set(_preludeState.lookX, _preludeState.lookY, _preludeState.lookZ);
    camera.lookAt(controls.target);
    if (Math.abs(camera.fov - _preludeState.fov) > 0.005) {
      camera.fov = _preludeState.fov;
      camera.updateProjectionMatrix();
    }
  }

  let preludeAudioTriggered = false;
  let lastFlipSfxPage = -1;
  let lastScanSfxPage = -1;
  let lastCloudSfxPage = -1;
  let lastStorageSyncedCount = -1;
  let projRefreshAccum = 0;
  let briefRefreshAccum = 0.05;

  // Автополёт камеры по кнопкам (smoothSlide) — твин gsap.to() с прежними длительностью и кривой (cubic in-out)
  const slideTransition = {
    active: false,
    duration: 0.42,
    tween: null,
    progress: { u: 0 },
    startPos: new THREE.Vector3(),
    endPos: new THREE.Vector3(),
    startLook: new THREE.Vector3(),
    endLook: new THREE.Vector3(),
    startFov: 48,
    endFov: 48,
  };

  function applySlideTransitionFrame() {
    const ease = slideTransition.progress.u;
    camera.position.lerpVectors(slideTransition.startPos, slideTransition.endPos, ease);
    controls.target.lerpVectors(slideTransition.startLook, slideTransition.endLook, ease);
    const nextFov = slideTransition.startFov + (slideTransition.endFov - slideTransition.startFov) * ease;
    if (Math.abs(camera.fov - nextFov) > 0.01) {
      camera.fov = nextFov;
      camera.updateProjectionMatrix();
    }
  }

  function stopSlideTransition() {
    killTween(slideTransition.tween);
    slideTransition.tween = null;
    slideTransition.active = false;
  }

  function startSlideTransition() {
    killTween(slideTransition.tween);
    slideTransition.active = true;
    slideTransition.progress.u = 0;
    // Кадр камеры выставляется в update() (порядок с остальной логикой стадии сохранён), твин двигает только прогресс
    slideTransition.tween = tweenTo(slideTransition.progress, {
      u: 1,
      duration: slideTransition.duration,
      ease: 'power2.inOut',
      overwrite: true,
      onComplete: () => {
        slideTransition.tween = null;
      },
    });
  }

  function getStageDefaultPose(targetStage) {
    if (targetStage === STAGES.INTRO) {
      return { x: 0, y: -0.1, z: isMobile ? 21.8 : 16.6, lx: 0, ly: 2.65, lz: -0.3, fov: isMobile ? 56 : 48 };
    }
    if (targetStage === STAGES.CONTRACT_DROP || targetStage === STAGES.CONTRACT_BRIEF) {
      return { x: 0, y: 0.3, z: isMobile ? 20.6 : 16.6, lx: 0, ly: 2.45, lz: -0.2, fov: isMobile ? 56 : 48 };
    }
    if (targetStage === STAGES.SCAN || targetStage === STAGES.SCAN_PAUSED) {
      return { x: 0, y: 0.25, z: isMobile ? 20.6 : 16.4, lx: 0, ly: 2.45, lz: -0.2, fov: isMobile ? 56 : 48 };
    }
    if (targetStage === STAGES.TRANSFER) {
      return { x: 0, y: -0.25, z: isMobile ? 20.6 : 17.0, lx: 0, ly: 3.7, lz: -0.8, fov: isMobile ? 56 : 48 };
    }
    if (targetStage === STAGES.ANALYSIS) {
      return { x: 0, y: -0.8, z: isMobile ? 15.8 : 12.8, lx: 0, ly: 7.1, lz: -1.3, fov: isMobile ? 56 : 48 };
    }
    if (targetStage === STAGES.VERDICT || targetStage === STAGES.POWERDOWN) {
      return { x: 0, y: 1.35, z: isMobile ? 16.0 : 13.2, lx: 0, ly: 8.75, lz: -1.3, fov: isMobile ? 56 : 48 };
    }
    return null;
  }

  function dampCam(targetPos, targetLook, lambda, dt) {
    const alpha = 1 - Math.exp(-lambda * dt);
    camera.position.lerp(targetPos, alpha);
    controls.target.lerp(targetLook, alpha);
  }

  function setMainRigVisibility(visible) {
    const vis = Boolean(visible);
    state.preludeSceneVisible = vis;
    cubeRig.cubeGroup.visible = vis;
    aiRig.setVisible?.(vis);
    spaceData.setGridVisible?.(vis);
  }

  function resetVisualsForStage(targetStage) {
    finalLogoScreen.classList.remove('visible');
    irisOverlay.style.opacity = '0';
    // В заставке-портале куб, тоннель, сетка и сферы видны сквозь вырез, поэтому сцена включена всегда
    setMainRigVisibility(true);
    if (targetStage !== STAGES.LOGO_PRELUDE) {
      logoPreludeRig?.hide();
      setPreludeBoost?.(0);
    }

    polarRelayRig.polarBeamGroup.visible = false;
    polarRelayRig.polarForwardGroup.visible = false;
    polarRelayRig.lawyerWindow.visible = false;
    polarRelayRig.lawyerWindow.scale.setScalar(1);

    riskRig.agentScanBeam.visible = false;
    riskRig.riskProjGroup.visible = false;
    riskRig.absorbRays.visible = false;
    riskRig.absorbRing.visible = false;
    riskRig.absorbOrbsInst.visible = false;
    riskRig.briefProjGroup.visible = false;
    riskRig.transferCargoGroup.visible = false;
    riskRig.transferStreamsMesh.visible = false;
    riskRig.transferStreamMat.uniforms.uOpacity.value = 0;
    for (let i = 0; i < riskRig.transferRiskCards.length; i++) {
      riskRig.cardAlphaAttr.setX(i, 0);
    }
    riskRig.cardAlphaAttr.needsUpdate = true;

    cubeRig.rightCamLensMat.emissiveIntensity = 0.35;
    // Экран башни проекции здесь не сбрасывается: update() каждый кадр выставляет подпись текущей стадии,
    // а сброс в «ОЖИДАНИЕ» давал лишнюю перерисовку и загрузку атласа на каждом переходе.
    contractRig.ufoBeamGroup.visible = false;
    contractRig.contractDropCore.visible = false;
    contractRig.flipSheetGroup.visible = false;
    contractRig.archivedSheetGroup.visible = false;
    contractRig.disintegrateCloud.visible = false;
    contractRig.disintegrateMat.uniforms.uPullProgress.value = 0;
    contractRig.setPageReveal(1.0);
    contractRig.setDigitizeState?.(0, 0, 0);
    contractRig.updatePortalDigitize?.(0, 0, 0);
    contractRig.scanBarMat.opacity = 0;
    contractRig.scanCoreMat.opacity = 0;
    lights.scanLight.intensity = 0;
    lights.scanLight.distance = 8.5;
    lights.scanLight.color.setHex(0x38bdf8);
    contractRig.contractPivot.scale.setScalar(1);
    contractRig.pageMat.opacity = 1;
    contractRig.pageMesh.visible = true;
    contractRig.nextPageMesh.visible = true;
    contractRig.contractPivot.visible = (
      targetStage !== STAGES.LOGO_PRELUDE &&
      targetStage !== STAGES.INTRO
    );

    camera.up.set(0, 1, 0);
    camera.fov = isMobile ? 56 : 48;
    camera.updateProjectionMatrix();

    lights.hemiLight.intensity = 1.18;
    lights.keyLight.intensity = 2.45;
    lights.rimLight.intensity = 1.85;
    lights.bottomLight.intensity = 3.8;
    lights.flagshipLight.color.setHex(0xbae6fd);
    lights.flagshipLight.intensity = 5.5;

    aiRig.flagshipSphere.coreMat.emissiveIntensity = 1.9;
    aiRig.flagshipSphere.outerMat.emissiveIntensity = 0.9;
    aiRig.flagshipSphere.armorMats?.forEach((m, idx) => { m.emissiveIntensity = idx === 2 || idx === 3 ? 1.25 : 0.9; });
    aiRig.flagshipSphere.setArmorAperture?.(0);
    aiRig.flagshipSphere.updateVerdictHologram(false);
    aiRig.flagshipSphere.dataRingBandMat.opacity = 0.85;
    aiRig.flagshipSphere.dataRingCoreMat.opacity = 0.9;

    cubeRig.materials.electrodeGlowMat.emissiveIntensity = 1.18;
    cubeRig.materials.violetAccentMat.emissiveIntensity = 0.85;
    cubeRig.materials.cubeReactorArmorMat.emissiveIntensity = 0.72;

    aiRig.agentSpheres.forEach(a => {
      a.coreMat.emissiveIntensity = 1.9;
      a.outerMat.emissiveIntensity = 0.9;
      a.armorMats?.forEach((m, idx) => { m.emissiveIntensity = idx === 2 || idx === 3 ? 1.25 : 0.9; });
      a.setArmorAperture?.(0);
      a.updateVerdictHologram(false);
      a.dataRingBandMat.opacity = 0.72;
      a.dataRingCoreMat.opacity = 0.9;
    });

    const isPreScan = (
      targetStage === STAGES.LOGO_PRELUDE ||
      targetStage === STAGES.INTRO ||
      targetStage === STAGES.CONTRACT_DROP ||
      targetStage === STAGES.CONTRACT_BRIEF
    );
    const storedCount = isPreScan ? 0 : (targetStage === STAGES.SCAN ? state.threatsExtracted : CONTRACT_PAGES.length);
    lastStorageSyncedCount = storedCount;
    cubeRig.updateStorageDisplay(getStorageTelemetry(storedCount, 0));

    if (targetStage === STAGES.LOGO_PRELUDE) {
      preludeAudioTriggered = false;
      state.introZoomSettled = false;
      state.threatsExtracted = 0;
      state.pageIndex = 0;
      lastFlipSfxPage = -1;
      lastScanSfxPage = -1;
      lastCloudSfxPage = -1;
      contractRig.setPagePair(0);
      contractRig.contractPivot.position.set(0, 0.1, 0.15);
      getLogoPreludeState(0, isMobile, STAGE_DURATIONS.logo_prelude, _preludeState);
      camera.fov = _preludeState.fov;
      camera.updateProjectionMatrix();
      applyPreludeCamera();
      logoPreludeRig?.update(_preludeState, 0, camera.aspect, camera);
      irisOverlay.style.opacity = _preludeState.darkAlpha.toFixed(3);
      aiRig.flagshipSphere.updateProjection('idle', 'STANDBY // GLOBAL AI');
      aiRig.agentSpheres.forEach((a, i) => a.updateProjection('idle', `АГЕНТ-0${i + 1} // ГОТОВ`));
    } else if (targetStage === STAGES.INTRO) {
      state.introZoomSettled = state.hasPlayedStartupIntro;
      state.threatsExtracted = 0;
      state.pageIndex = 0;
      lastFlipSfxPage = -1;
      lastScanSfxPage = -1;
      lastCloudSfxPage = -1;
      contractRig.setPagePair(0);
      contractRig.contractPivot.position.set(0, 0.1, 0.15);
      aiRig.flagshipSphere.updateProjection('idle', 'STANDBY // GLOBAL AI');
      aiRig.agentSpheres.forEach((a, i) => a.updateProjection('idle', `АГЕНТ-0${i + 1} // ГОТОВ`));
    }
  }

  function enterStage(nextStage, triggerAudioKey = null, options = {}) {
    if (!options?.fromPrelude) {
      state.hasPlayedStartupIntro = nextStage !== STAGES.LOGO_PRELUDE;
      if (nextStage !== STAGES.LOGO_PRELUDE) {
        voicePlayer.stopLogoPreludeAudio?.();
      }
    }
    const prevStage = state.stage;
    const prevPosX = camera.position.x;
    const prevPosY = camera.position.y;
    const prevPosZ = camera.position.z;
    const prevLookX = controls.target.x;
    const prevLookY = controls.target.y;
    const prevLookZ = controls.target.z;
    const prevFov = camera.fov;

    state.stage = nextStage;
    state.stageTimer = 0;
    state.paused = false;

    if (nextStage === STAGES.LOGO_PRELUDE) {
      exitFinancialGuarantee();
      state.guideBoardPhase = GUIDE_BOARD_PHASES.IDLE;
      state.guideBoardActive = false;
      guideBoardRig?.setPhase?.(GUIDE_BOARD_PHASES.IDLE);
      assistantRig?.leaveGuidePerch?.();
    } else if (nextStage !== STAGES.INTRO) {
      exitFinancialGuarantee();
      if (state.guideBoardActive) {
        state.guideBoardPhase = GUIDE_BOARD_PHASES.DONE;
        state.guideBoardActive = false;
        guideBoardRig?.setPhase?.(GUIDE_BOARD_PHASES.DONE);
        assistantRig?.leaveGuidePerch?.();
      }
    }

    resetVisualsForStage(nextStage);

    const keepManualOrbit = (
      (prevStage === STAGES.CONTRACT_DROP && nextStage === STAGES.CONTRACT_BRIEF) ||
      (prevStage === STAGES.CONTRACT_BRIEF && nextStage === STAGES.SCAN) ||
      (prevStage === STAGES.SCAN && nextStage === STAGES.SCAN_PAUSED)
    );
    if (!keepManualOrbit) {
      state.userCameraOverride = false;
    }

    const pose = options?.smoothSlide ? getStageDefaultPose(nextStage) : null;
    if (pose) {
      slideTransition.startPos.set(prevPosX, prevPosY, prevPosZ);
      slideTransition.startLook.set(prevLookX, prevLookY, prevLookZ);
      slideTransition.startFov = prevFov;
      slideTransition.endPos.set(pose.x, pose.y, pose.z);
      slideTransition.endLook.set(pose.lx, pose.ly, pose.lz);
      slideTransition.endFov = pose.fov;
      startSlideTransition();
    } else {
      stopSlideTransition();
    }

    if (nextStage === STAGES.CONTRACT_DROP) {
      state.pageIndex = 0;
      state.pageTimer = 0;
      state.threatsExtracted = 0;
      lastFlipSfxPage = -1;
      lastScanSfxPage = -1;
      lastCloudSfxPage = -1;
      contractRig.setPagePair(0);
      contractRig.ufoBeamGroup.visible = false;
      contractRig.contractDropCore.visible = false;
      contractRig.contractPivot.visible = true;
      contractRig.contractPivot.position.set(0, 0.1, contractRig.tunnelStartZ);
      contractRig.contractPivot.rotation.set(0, 0, 0);
      contractRig.setPageReveal(1.0);
      contractRig.setDigitizeState?.(0, 0, 0);
      contractRig.updatePortalDigitize?.(0, 0, 0);
      controls.enabled = true;
      aiRig.flagshipSphere.updateProjection('idle', 'TUNNEL INTAKE // DIGITIZING');
      sfx.playContractBeamSound();
    } else if (nextStage === STAGES.CONTRACT_BRIEF) {
      contractRig.setPagePair(0);
      contractRig.contractPivot.visible = true;
      contractRig.contractPivot.scale.setScalar(1);
      contractRig.contractPivot.position.set(0, 0.1, 0.16);
      riskRig.briefProjGroup.visible = true;
      cubeRig.rightCamLensMat.emissiveIntensity = 1.6;
      riskRig.drawBriefProjection(getBriefProjectionState(0.05, isMobile, _briefState));
      controls.enabled = true;
      aiRig.flagshipSphere.updateProjection('idle', 'DOC #238 // BRIEFING');
      sfx.playDataTransferSound(false);
    } else if (nextStage === STAGES.SCAN) {
      state.pageIndex = 0;
      state.pageTimer = 0;
      state.threatsExtracted = 0;
      lastFlipSfxPage = -1;
      lastScanSfxPage = -1;
      lastCloudSfxPage = -1;
      contractRig.setPagePair(0);
      contractRig.contractPivot.visible = true;
      contractRig.contractPivot.scale.setScalar(1);
      contractRig.contractPivot.position.set(0, 0.1, 0.2);
      cubeRig.updateStorageDisplay(getStorageTelemetry(0, 0));
      controls.enabled = true;
    } else if (nextStage === STAGES.TRANSFER) {
      if (state.threatsExtracted < CONTRACT_PAGES.length) {
        state.threatsExtracted = CONTRACT_PAGES.length;
      }
      cubeRig.updateStorageDisplay(getStorageTelemetry(CONTRACT_PAGES.length, 0));
      aiRig.flagshipSphere.updateProjection('idle', 'RECEIVING REPORTS...');
      sfx.playDataTransferSound(true);
    } else if (nextStage === STAGES.ANALYSIS) {
      if (state.threatsExtracted < CONTRACT_PAGES.length) {
        state.threatsExtracted = CONTRACT_PAGES.length;
      }
      cubeRig.updateStorageDisplay(getStorageTelemetry(CONTRACT_PAGES.length, 0));
      aiRig.flagshipSphere.updateProjection('scan', 'COMPUTING GLOBAL RISK MATRIX...');
    } else if (nextStage === STAGES.VERDICT) {
      aiRig.flagshipSphere.updateProjection('verdict', '', '84%');
      aiRig.flagshipSphere.updateVerdictHologram(true, '84%', 0, state.threatsExtracted || CONTRACT_PAGES.length);
    } else if (nextStage === STAGES.POWERDOWN) {
      aiRig.flagshipSphere.updateProjection('powerdown');
      aiRig.flagshipSphere.updateVerdictHologram(false);
      aiRig.agentSpheres.forEach(a => a.updateProjection('powerdown'));
    } else if (nextStage === STAGES.BEAM_ASCENT || nextStage === STAGES.WINDOW_FOCUS) {
      polarRelayRig.polarBeamGroup.visible = true;
      polarRelayRig.polarForwardGroup.visible = true;
      polarRelayRig.lawyerWindow.visible = true;
      controls.enabled = false;
    } else if (nextStage === STAGES.WINDOW_RUSH) {
      polarRelayRig.polarBeamGroup.visible = true;
      polarRelayRig.polarForwardGroup.visible = true;
      polarRelayRig.lawyerWindow.visible = true;
      controls.enabled = false;
    } else if (nextStage === STAGES.COLLAPSE) {
      ensureFinalLogoCanvasReady();
      polarRelayRig.lawyerWindow.visible = true;
      controls.enabled = false;
    } else if (nextStage === STAGES.LOGO_PRELUDE) {
      controls.enabled = false;
    } else if (nextStage === STAGES.LOGO_REVEAL) {
      ensureFinalLogoCanvasReady();
      finalLogoScreen.classList.add('visible');
      controls.enabled = false;
    } else {
      controls.enabled = true;
    }

    if (triggerAudioKey) voicePlayer.playVoiceTrack(triggerAudioKey);
    hud.syncUI();
    roboMenuRig?.sync();
    assistantRig?.onStageEnter?.(nextStage);
  }

  function update(dt, t) {
    if (!state.paused) {
      state.stageTimer += dt;
    }

    if (state.stage === STAGES.LOGO_PRELUDE) {
      getLogoPreludeState(state.stageTimer, isMobile, STAGE_DURATIONS.logo_prelude, _preludeState);
      logoPreludeRig?.update(_preludeState, t, camera.aspect, camera);
      setPreludeBoost?.(_preludeState.bloomBoost || 0);
      if (_preludeState.shouldTriggerAudio && !preludeAudioTriggered) {
        preludeAudioTriggered = true;
        voicePlayer.playLogoPreludeAudio?.();
      }
    }

    const stageRushBoost = state.stage === STAGES.WINDOW_RUSH
      ? Math.min(1, 0.30 + Math.pow(Math.min(state.stageTimer / STAGE_DURATIONS.window_rush, 1), 1.6) * 0.70)
      : (state.stage === STAGES.INTRO ? (state.introWarpBoost || 0) : 0);
    spaceData.updateSpace(dt, t, camera.position, camera, stageRushBoost);

    // Поворот договора к камере. Объявлен вне блока ниже: его читает и ветка CONTRACT_DROP
    // (раньше const внутри блока давал ReferenceError на подаче договора и обрывал цикл кадров).
    let clampedYaw = 0;
    if (state.stage !== STAGES.LOGO_PRELUDE || state.preludeSceneVisible) {
      cubeRig.updateEmitters(dt);
      cubeRig.portalFieldTex.offset.y -= dt * (state.stage === STAGES.CONTRACT_DROP ? 0.95 : (state.stage === STAGES.SCAN ? 0.62 : 0.16));
      const tunnelSpeed = state.stage === STAGES.CONTRACT_DROP
        ? 2.85
        : ((state.stage === STAGES.VERDICT || state.stage === STAGES.BEAM_ASCENT)
          ? 2.5
          : ((state.stage === STAGES.SCAN || state.stage === STAGES.TRANSFER || state.stage === STAGES.ANALYSIS) ? 2.1 : 1.35));
      const tunnelBoost = state.stage === STAGES.CONTRACT_DROP
        ? 1.48
        : ((state.stage === STAGES.SCAN || state.stage === STAGES.ANALYSIS || state.stage === STAGES.VERDICT) ? 1.24 : 1.0);
      cubeRig.updateRearTunnel(t, tunnelSpeed, tunnelBoost);

      let pulseLeft = 0.28 + Math.sin(t * 2.1) * 0.07;
      let pulseRight = 0.28 + Math.cos(t * 2.1) * 0.07;
      if (state.stage === STAGES.CONTRACT_DROP) {
        pulseLeft = 0.56 + Math.sin(t * 5.0) * 0.16;
        pulseRight = 0.72 + Math.sin(t * 5.0) * 0.18;
        cubeRig.drawProjectionTowerDisplay('ОЦИФРОВКА', true);
      } else if (state.stage === STAGES.CONTRACT_BRIEF) {
        pulseRight = 0.96;
        cubeRig.drawProjectionTowerDisplay('ПРОЕКЦИЯ В ПОЛЕ', true);
      } else if (state.stage === STAGES.SCAN) {
        const pageDurNow = getPageDuration(state.pageIndex);
        const pagePNow = Math.min(state.pageTimer / pageDurNow, 1);
        pulseLeft = pagePNow >= 0.46 ? 0.78 + Math.sin(t * 9.0) * 0.22 : 0.48;
        pulseRight = 0.34;
        cubeRig.drawProjectionTowerDisplay('СИНХРОНИЗАЦИЯ', false);
      } else if (state.stage === STAGES.SCAN_PAUSED || state.stage === STAGES.TRANSFER) {
        pulseLeft = 0.62;
        pulseRight = 0.36;
        cubeRig.drawProjectionTowerDisplay('СИНХРОНИЗАЦИЯ', false);
      } else {
        cubeRig.drawProjectionTowerDisplay('ОЖИДАНИЕ', false);
      }
      cubeRig.updateBufferZones(t, pulseLeft, pulseRight);

      const targetYaw = Math.atan2(camera.position.x, Math.max(0.6, Math.abs(camera.position.z)));
      clampedYaw = Math.min(0.36, Math.max(-0.36, targetYaw));
      contractRig.contractPivot.rotation.set(0, clampedYaw, 0);

      const agentActivity = state.stage === STAGES.SCAN ? 1.8 : (state.stage === STAGES.TRANSFER ? 2.2 : 1.0);
      const flagshipActivity = state.stage === STAGES.ANALYSIS ? 2.8 : (state.stage === STAGES.POWERDOWN ? 0.15 : 1.0);
      aiRig.updateChamberDust(dt, Math.max(agentActivity, flagshipActivity * 0.7));
      aiRig.agentSpheres.forEach(a => updateTechnosphereAnimation(a, dt, t, agentActivity));
      updateTechnosphereAnimation(aiRig.flagshipSphere, dt, t, flagshipActivity);
    }

    projRefreshAccum += dt;
    if (projRefreshAccum >= 0.45 && state.stage !== STAGES.LOGO_PRELUDE && state.stage !== STAGES.VERDICT && state.stage !== STAGES.POWERDOWN) {
      projRefreshAccum = 0;
      if (state.stage === STAGES.SCAN) {
        const curPage = CONTRACT_PAGES[state.pageIndex];
        aiRig.agentSpheres.forEach((a, i) => {
          a.updateProjection(
            i === curPage.agentIndex ? 'scan' : 'idle',
            i === curPage.agentIndex ? `EXTRACT: ${curPage.riskCode}` : `BUFFER: ${state.threatsExtracted} RISKS`
          );
        });
        aiRig.flagshipSphere.updateProjection('idle', `WAITING AGENTS // ${state.threatsExtracted}/${CONTRACT_PAGES.length}`);
      } else if (state.stage === STAGES.ANALYSIS) {
        aiRig.flagshipSphere.updateProjection('scan', 'COMPUTING GLOBAL RISK MATRIX...');
      } else if (state.stage === STAGES.INTRO) {
        aiRig.flagshipSphere.updateProjection('idle', 'SECUDEX FLAGSHIP // READY');
      }
    }

    if (state.stage === STAGES.LOGO_PRELUDE) {
      controls.enabled = false;
      irisOverlay.style.opacity = _preludeState.darkAlpha.toFixed(3);
      applyPreludeCamera();
      if (state.stageTimer >= STAGE_DURATIONS.logo_prelude) {
        irisOverlay.style.opacity = '0';
        logoPreludeRig?.hide();
        setPreludeBoost?.(0);
        camera.up.set(0, 1, 0);
        enterStage(STAGES.INTRO, 'intro', { fromPrelude: true });
      }
    } else if (state.stage === STAGES.INTRO) {
      updateIntroDirector({
        state,
        dt,
        camera,
        controls,
        isMobile,
        irisOverlay,
        polarRelayRig,
        onIntroComplete: () => {
          if (guideBoardRig && state.guideBoardPhase === GUIDE_BOARD_PHASES.IDLE) {
            startGuideBoardSequence();
          } else {
            hud.syncUI();
          }
        },
      });
      updateGuideBoardFlow(dt);
      updateFinancialGuaranteeFlow(dt, t);
      cubeRig.portalGlowMat.opacity = 0.24 + Math.sin(t * 2.2) * 0.05;
    } else if (state.stage === STAGES.CONTRACT_DROP) {
      const p = Math.min(state.stageTimer / STAGE_DURATIONS.contract_drop, 1);
      getContractDropState(p, contractRig.tunnelStartZ, contractRig.targetZ, _dropState);

      // Флагманская сфера не сбрасывает договор лазером — договор фронтально приходит из заднего тоннеля
      contractRig.ufoBeamGroup.visible = false;
      contractRig.contractDropCore.visible = false;

      contractRig.contractPivot.visible = true;
      contractRig.contractPivot.position.set(0, _dropState.posY, _dropState.posZ);
      contractRig.contractPivot.scale.setScalar(_dropState.scale);
      // Внутри тоннеля и при проходе через главное окно договор идёт строго фронтально, а внутри куба плавно доворачивается к камере
      const yawBlend = smooth01((p - 0.68) / 0.32);
      contractRig.contractPivot.rotation.set(0, clampedYaw * yawBlend, 0);

      contractRig.pageMat.opacity = _dropState.entryAlpha;
      contractRig.nextPageMesh.visible = _dropState.entryAlpha > 0.35;
      contractRig.setPageReveal(1.0);
      contractRig.setDigitizeState?.(_dropState.digitizeProgress, _dropState.digitizeIntensity, t);
      contractRig.updatePortalDigitize?.(_dropState.portalEnergy, _dropState.digitizeProgress, t);

      cubeRig.portalGlowMat.opacity = 0.24 + _dropState.portalEnergy * 0.56;

      lights.scanLight.position.set(0, _dropState.posY + 0.15, Math.max(-5.5, _dropState.posZ + 0.65));
      lights.scanLight.color.setHex(0x38bdf8);
      lights.scanLight.intensity = 0.25 + _dropState.portalEnergy * 0.95 + _dropState.digitizeIntensity * 0.35;

      if (!state.userInteracting && !state.userCameraOverride && !slideTransition.active) {
        _v2.set(
          Math.sin(t * 0.62) * cameraBreathingAmp * 1.4,
          0.35 + Math.cos(t * 0.85) * cameraBreathingAmp,
          isMobile ? 20.8 : 16.8
        );
        _v3.set(0, 2.45, -0.2);
        dampCam(_v2, _v3, 2.6, dt);
      }

      if (p >= 1) {
        contractRig.pageMat.opacity = 1;
        contractRig.nextPageMesh.visible = true;
        contractRig.setPageReveal(1.0);
        contractRig.setDigitizeState?.(0, 0, 0);
        contractRig.updatePortalDigitize?.(0, 0, 0);
        lights.scanLight.intensity = 0;
        enterStage(STAGES.CONTRACT_BRIEF);
      }
    } else if (state.stage === STAGES.CONTRACT_BRIEF) {
      const p = Math.min(state.stageTimer / STAGE_DURATIONS.contract_brief, 1);
      getBriefProjectionState(p, isMobile, _briefState);

      contractRig.contractPivot.visible = true;
      contractRig.contractPivot.position.set(0, 0.1, 0.16);
      cubeRig.portalGlowMat.opacity = 0.20;

      riskRig.briefProjGroup.visible = _briefState.frameAlpha > 0.01;
      riskRig.briefFrameGroup.position.set(
        _briefState.posX,
        _briefState.posY + Math.sin(t * 2.2) * 0.03,
        _briefState.posZ
      );
      riskRig.briefFrameGroup.scale.setScalar(_briefState.scale);
      riskRig.briefFrameGroup.quaternion.copy(camera.quaternion);
      riskRig.briefFrameGroup.updateMatrixWorld(true);
      riskRig.briefMat.opacity = _briefState.frameAlpha;
      riskRig.briefBorderMat.opacity = _briefState.frameAlpha * 0.90;
      riskRig.briefRayMat.opacity = _briefState.rayOpacity * 0.36;
      cubeRig.rightCamLensMat.emissiveIntensity = 0.5 + _briefState.rayOpacity * 1.4;

      riskRig.drawBriefProjection(_briefState);

      cubeRig.rightCamLens.getWorldPosition(_briefCamPos);
      const bArr = riskRig.briefRayGeo.attributes.position;
      const bw = riskRig.briefPlaneW;
      const bh = riskRig.briefPlaneH;
      for (let idx = 0; idx < BRIEF_CORNER_SIGNS.length; idx++) {
        _briefCorner.set(BRIEF_CORNER_SIGNS[idx][0] * bw, BRIEF_CORNER_SIGNS[idx][1] * bh, 0);
        riskRig.briefFrameGroup.localToWorld(_briefCorner);
        bArr.setXYZ(idx * 2, _briefCamPos.x, _briefCamPos.y, _briefCamPos.z);
        bArr.setXYZ(idx * 2 + 1, _briefCorner.x, _briefCorner.y, _briefCorner.z);
      }
      bArr.needsUpdate = true;

      if (!state.userInteracting && !state.userCameraOverride && !slideTransition.active) {
        _v2.set(
          Math.sin(t * 0.62) * cameraBreathingAmp * 1.4,
          0.25 + Math.cos(t * 0.85) * cameraBreathingAmp,
          isMobile ? 20.6 : 16.6
        );
        _v3.set(0, 2.45, -0.2);
        dampCam(_v2, _v3, 2.6, dt);
      }

      if (p >= 1) {
        riskRig.briefProjGroup.visible = false;
        cubeRig.rightCamLensMat.emissiveIntensity = 0.35;
        enterStage(STAGES.SCAN);
      }
    } else if (state.stage === STAGES.SCAN) {
      const curPage = CONTRACT_PAGES[state.pageIndex];
      const pageDur = getPageDuration(state.pageIndex);

      if (!state.paused) {
        state.pageTimer += dt;
      }
      const p = Math.min(state.pageTimer / pageDur, 1);
      const activeAgent = aiRig.agentSpheres[curPage.agentIndex];
      contractRig.contractPivot.visible = true;
      contractRig.contractPivot.scale.setScalar(1);

      if (p < 0.46 && lastStorageSyncedCount !== state.threatsExtracted) {
        lastStorageSyncedCount = state.threatsExtracted;
        const baseTele = getStorageTelemetry(state.threatsExtracted, 0);
        cubeRig.updateStorageDisplay(baseTele);
        hud.updateLiveBattery?.(baseTele);
      }

      if (p < 0.14) {
        const flipP = p / 0.14;
        const flipEase = smooth01(flipP);
        if (lastFlipSfxPage !== state.pageIndex) {
          lastFlipSfxPage = state.pageIndex;
          contractRig.setPagePair(state.pageIndex);
          if (state.pageIndex > 0) sfx.playPageFlipSound();
        }
        const zStart = state.pageIndex === 0 ? 0.16 : 0.20;
        const zLift = state.pageIndex === 0 ? 0 : Math.sin(flipP * Math.PI) * 0.04;
        contractRig.contractPivot.position.set(0, 0.1, zStart + (0.20 - zStart) * flipEase + zLift);
        cubeRig.portalGlowMat.opacity = state.pageIndex === 0 ? 0.24 : 0.42;
        riskRig.agentScanBeam.visible = false;
        contractRig.scanBarMat.opacity = 0;
        contractRig.scanCoreMat.opacity = 0;
        lights.scanLight.intensity = 0;
        riskRig.riskProjGroup.visible = false;
        riskRig.absorbRays.visible = false;
        riskRig.absorbRing.visible = false;
        riskRig.absorbOrbsInst.visible = false;
        aiRig.agentSpheres.forEach(a => a.setArmorAperture?.(0));
        contractRig.archivedSheetGroup.visible = false;
        contractRig.pageMat.opacity = 1;
        contractRig.pageMesh.visible = true;
        contractRig.disintegrateCloud.visible = false;
        contractRig.disintegrateMat.uniforms.uPullProgress.value = 0;

        if (state.pageIndex === 0) {
          contractRig.flipSheetGroup.visible = false;
        } else {
          contractRig.flipSheetGroup.visible = true;
          contractRig.flipLeaves.forEach((leaf, idx) => {
            if (leaf.material.userData?.shader) {
              leaf.material.userData.shader.uniforms.uFlipProgress.value = flipP;
            }
            const localP = Math.min(1, Math.max(0, (flipP - idx * 0.14) / 0.72));
            const lift = Math.sin(localP * Math.PI);
            leaf.position.z = idx * 0.012 + lift * 0.06;
            leaf.material.opacity = (idx === 0 ? 0.96 : 0.88) * lift;
          });
        }
      } else if (p < 0.46) {
        contractRig.flipSheetGroup.visible = false;
        contractRig.archivedSheetGroup.visible = false;
        contractRig.pageMat.opacity = 1;
        contractRig.pageMesh.visible = true;
        contractRig.disintegrateCloud.visible = false;
        contractRig.disintegrateMat.uniforms.uPullProgress.value = 0;

        if (lastScanSfxPage !== state.pageIndex) {
          lastScanSfxPage = state.pageIndex;
          contractRig.setPagePair(state.pageIndex);
          sfx.playScanSweepSound();
        }

        const scanP = (p - 0.14) / 0.32;
        const scanEnv = smooth01(scanP / 0.10) * (1 - smooth01((scanP - 0.88) / 0.12));
        const breathEase = 1 - smooth01((p - 0.38) / 0.08);
        contractRig.contractPivot.position.set(0, 0.1, 0.2 + Math.sin(t * 2.5) * 0.025 * breathEase);
        contractRig.contractPivot.updateMatrixWorld();
        cubeRig.portalGlowMat.opacity = 0.24;

        const scanColorHex = aiRig.agentSpecs[curPage.agentIndex].accent;
        contractRig.scanBarMat.color.setHex(scanColorHex);
        contractRig.scanBarMat.opacity = 0.68 * scanEnv;
        contractRig.scanCoreMat.opacity = 0.72 * scanEnv;
        contractRig.scanBar.position.y = 1.42 - scanP * 2.84;

        _scanLeft.set(-1.12, 0, 0.02);
        contractRig.scanBar.localToWorld(_scanLeft);
        _scanRight.set(1.12, 0, 0.02);
        contractRig.scanBar.localToWorld(_scanRight);
        _scanCenter.set(0, 0, 0.02);
        contractRig.scanBar.localToWorld(_scanCenter);

        _scanOrigin.copy(activeAgent.group.position).lerp(_scanCenter, 0.15);
        riskRig.scanApertureGlow.position.copy(_scanOrigin);
        riskRig.scanApertureGlow.lookAt(_scanCenter);
        riskRig.scanApertureMat.color.setHex(scanColorHex);
        riskRig.scanApertureMat.opacity = (0.65 + Math.sin(t * 10) * 0.12) * scanEnv;

        _v1.subVectors(camera.position, _scanCenter).normalize();
        lights.scanLight.position.copy(_scanCenter).addScaledVector(_v1, 0.55);
        lights.scanLight.color.setHex(scanColorHex);
        lights.scanLight.intensity = (0.52 + Math.sin(t * 10) * 0.08) * scanEnv;

        const fv = riskRig.scanFanGeo.attributes.position;
        fv.setXYZ(0, _scanOrigin.x, _scanOrigin.y, _scanOrigin.z);
        fv.setXYZ(1, _scanLeft.x, _scanLeft.y, _scanLeft.z);
        fv.setXYZ(2, _scanRight.x, _scanRight.y, _scanRight.z);
        fv.needsUpdate = true;
        riskRig.agentBeamMat.color.setHex(scanColorHex);
        riskRig.agentBeamMat.opacity = (0.24 + Math.sin(t * 8) * 0.04) * scanEnv;
        riskRig.scanFanTex.offset.y -= dt * 1.45;

        const rv = riskRig.scanRaysGeo.attributes.position;
        for (let r = 0; r < 5; r++) {
          const frac = r / 4;
          const tx = _scanLeft.x + (_scanRight.x - _scanLeft.x) * frac;
          const ty = _scanLeft.y + (_scanRight.y - _scanLeft.y) * frac;
          const tz = _scanLeft.z + (_scanRight.z - _scanLeft.z) * frac;
          rv.setXYZ(r * 2, _scanOrigin.x, _scanOrigin.y, _scanOrigin.z);
          rv.setXYZ(r * 2 + 1, tx, ty, tz);
        }
        rv.needsUpdate = true;
        riskRig.scanRaysMat.color.setHex(scanColorHex);
        riskRig.scanRaysMat.opacity = 0.92 * scanEnv;

        const cv = riskRig.calibRaysGeo.attributes.position;
        _scanLeft.set(-1.12, -1.56, 0.04);
        contractRig.pageMesh.localToWorld(_scanLeft);
        _scanRight.set(1.12, -1.56, 0.04);
        contractRig.pageMesh.localToWorld(_scanRight);
        let cSlot = 0;
        aiRig.agentSpheres.forEach((ag, aIdx) => {
          if (aIdx !== curPage.agentIndex && cSlot < 2) {
            const cornerTarget = cSlot === 0 ? _scanLeft : _scanRight;
            _scanTmp.copy(ag.group.position).lerp(cornerTarget, 0.14);
            cv.setXYZ(cSlot * 2, _scanTmp.x, _scanTmp.y, _scanTmp.z);
            cv.setXYZ(cSlot * 2 + 1, cornerTarget.x, cornerTarget.y, cornerTarget.z);
            cSlot++;
          }
        });
        cv.needsUpdate = true;

        riskRig.agentScanBeam.visible = scanEnv > 0.01;
        riskRig.riskProjGroup.visible = false;
        riskRig.absorbRays.visible = false;
        riskRig.absorbRing.visible = false;
        riskRig.absorbOrbsInst.visible = false;
        aiRig.agentSpheres.forEach((ag, aIdx) => ag.setArmorAperture?.(aIdx === curPage.agentIndex ? 0.35 * scanEnv : 0));
      } else {
        // Фаза C (0.46..1.0): проекция риска появляется перед кубом, камера быстро приближается для чтения и плавно отъезжает обратно,
        // затем риск поглощается сферой-агентом, а лист складывается налево в накопитель!
        contractRig.flipSheetGroup.visible = false;
        const pullP = (p - 0.46) / 0.54;
        const pageFade = pullP < 0.40 ? 1 : (pullP < 0.46 ? 1 - (pullP - 0.40) / 0.06 : 0);
        contractRig.pageMesh.visible = pullP < 0.46;
        contractRig.pageMat.opacity = pageFade;
        contractRig.nextPageMesh.visible = pullP >= 0.40;

        riskRig.agentScanBeam.visible = false;
        contractRig.scanBarMat.opacity = 0;
        contractRig.scanCoreMat.opacity = 0;
        contractRig.contractPivot.updateMatrixWorld();

        const agentAccentHex = aiRig.agentSpecs[curPage.agentIndex].accent;
        if (lastCloudSfxPage !== state.pageIndex) {
          lastCloudSfxPage = state.pageIndex;
          contractRig.setPagePair(state.pageIndex);
          riskRig.showRiskCard(state.pageIndex);
          sfx.playDataTransferSound(false);
        }

        // Обновляем шкалу батареи, %, индекс и коэффициент в левом блоке и на верхней линейке
        const liveTelemetry = getStorageTelemetry(state.pageIndex, pullP);
        cubeRig.updateStorageDisplay(liveTelemetry);
        hud.updateLiveBattery?.(liveTelemetry);

        getRiskProjectionCameraState(pullP, isMobile, _riskCamState);
        const projOutFade = pullP > 0.72 ? Math.max(0, 1 - (pullP - 0.72) / 0.24) : 1;

        riskRig.riskProjGroup.visible = _riskCamState.projAlpha > 0.02;
        riskRig.riskProjGroup.position.set(0, _riskCamState.projY, _riskCamState.projZ);
        riskRig.riskProjGroup.scale.setScalar(_riskCamState.projScale);
        riskRig.riskProjMat.opacity = _riskCamState.projAlpha;
        if (riskRig.riskFrameBackingMat) {
          riskRig.riskFrameBackingMat.opacity = _riskCamState.projAlpha * 0.92;
        }
        riskRig.riskProjBorderMat.color.setHex(agentAccentHex);
        riskRig.riskProjBorderMat.opacity = _riskCamState.projAlpha * 0.92;

        const absorbT = Math.min(1, Math.max(0, (pullP - 0.50) / 0.46));
        const beamAlpha = Math.sin(absorbT * Math.PI);
        riskRig.absorbRays.visible = absorbT > 0.01 && absorbT < 0.99;
        riskRig.absorbRayMat.color.setHex(agentAccentHex);
        riskRig.absorbRayMat.opacity = beamAlpha * 0.72;

        const rArr = riskRig.absorbRayGeo.attributes.position;
        const aPos = activeAgent.group.position;
        const cardCenter = riskRig.riskProjGroup.position;
        for (let idx = 0; idx < RISK_CARD_ANCHORS.length; idx++) {
          const anchor = RISK_CARD_ANCHORS[idx];
          rArr.setXYZ(idx * 2, cardCenter.x + anchor[0] * projOutFade, cardCenter.y + anchor[1] * projOutFade, cardCenter.z);
          rArr.setXYZ(idx * 2 + 1, aPos.x, aPos.y, aPos.z);
        }
        rArr.needsUpdate = true;

        const absorbVisible = absorbT > 0.01 && absorbT < 0.99;
        riskRig.absorbOrbsInst.visible = absorbVisible;
        if (absorbVisible) {
          for (let k = 0; k < riskRig.absorbOrbCount; k++) {
            const u = absorbT * 1.45 - (k / riskRig.absorbOrbCount) * 0.48;
            if (u > 0.02 && u < 0.98) {
              const ue = u * u * (3 - 2 * u);
              _orbPos.lerpVectors(cardCenter, aPos, ue);
              _orbPos.x += Math.sin(ue * Math.PI * 2 + k * 0.7) * 0.24 * (1 - ue);
              _orbPos.y += Math.sin(ue * Math.PI) * 0.30;
              _orbDummy.position.copy(_orbPos);
              _orbDummy.lookAt(aPos);
              const sBase = Math.sin(ue * Math.PI) * (1.15 - ue * 0.45);
              _orbDummy.scale.set(sBase, sBase, sBase * 1.65);
            } else {
              _orbDummy.position.set(0, -999, 0);
              _orbDummy.scale.setScalar(0.0001);
            }
            _orbDummy.updateMatrix();
            riskRig.absorbOrbsInst.setMatrixAt(k, _orbDummy.matrix);
          }
          riskRig.absorbOrbsInst.instanceMatrix.needsUpdate = true;
        }
        riskRig.absorbOrbMat.opacity = Math.max(0.2, beamAlpha * 0.92);

        const pulseT = Math.min(1, Math.max(0, (pullP - 0.62) / 0.36));
        riskRig.absorbRing.visible = pulseT > 0.02 && pulseT < 0.98;
        riskRig.absorbRing.position.copy(aPos);
        riskRig.absorbRing.lookAt(camera.position);
        riskRig.absorbRing.scale.setScalar(0.68 + pulseT * 0.54);
        riskRig.absorbRingMat.color.setHex(agentAccentHex);
        riskRig.absorbRingMat.opacity = Math.sin(pulseT * Math.PI) * 0.52;

        activeAgent.coreMat.emissiveIntensity = 1.9 + beamAlpha * 1.4;
        activeAgent.dataRingCoreMat.opacity = Math.min(1, 0.78 + beamAlpha * 0.22);
        activeAgent.setArmorAperture?.(0.35 + beamAlpha * 0.65);

        const targetVault = cubeRig.vaultSlots[state.pageIndex];
        targetVault.group.getWorldPosition(_vaultWorld);

        const foldP = Math.min(1, Math.max(0, (pullP - 0.45) / 0.42));
        const wingP = Math.min(1, foldP / 0.62);
        const wingEase = wingP * wingP * (3 - 2 * wingP);
        const compactP = Math.min(1, Math.max(0, (foldP - 0.42) / 0.58));
        const compactEase = compactP * compactP * (3 - 2 * compactP);

        const glideP = Math.min(1, Math.max(0, (pullP - 0.56) / 0.44));
        const glideEase = glideP * glideP * (3 - 2 * glideP);
        const oneMinusG = 1 - glideEase;

        _foldOrigin.set(0, 0, 0.095);
        contractRig.contractPivot.localToWorld(_foldOrigin);

        contractRig.archivedSheetGroup.visible = pullP >= 0.40 && pullP < 0.98;
        contractRig.archivedSheetGroup.position.set(
          oneMinusG * oneMinusG * _foldOrigin.x + 2 * oneMinusG * glideEase * _foldPortal.x + glideEase * glideEase * _vaultWorld.x,
          oneMinusG * oneMinusG * _foldOrigin.y + 2 * oneMinusG * glideEase * _foldPortal.y + glideEase * glideEase * _vaultWorld.y,
          oneMinusG * oneMinusG * _foldOrigin.z + 2 * oneMinusG * glideEase * _foldPortal.z + glideEase * glideEase * _vaultWorld.z
        );
        contractRig.archivedSheetGroup.quaternion.copy(contractRig.contractPivot.quaternion);
        contractRig.archivedSheetGroup.rotateY(-glideEase * 0.85);
        contractRig.archivedSheetGroup.rotateZ(glideEase * 0.32);

        contractRig.foldVertWrap.scale.set(
          1 - compactEase * 0.44 - glideEase * 0.18,
          1 - compactEase * 0.82 - glideEase * 0.06,
          1
        );
        contractRig.foldVertWrap.rotation.x = -compactEase * 0.22;

        const sheetAlpha = glideP > 0.74 ? Math.max(0, 1 - (glideP - 0.74) / 0.24) : 0.96;
        const foldInAlpha = pullP < 0.45 ? Math.min(1, Math.max(0, (pullP - 0.40) / 0.05)) : 1;
        const cyanBlend = Math.min(1, Math.max(0, (pullP - 0.42) / 0.18));
        contractRig.setFoldTransition(wingEase * Math.PI * 0.94, sheetAlpha * foldInAlpha, cyanBlend);

        // 1100 частиц распада рассчитываются целиком на GPU через uniforms
        contractRig.disintegrateCloud.visible = pullP >= 0.44;
        contractRig.disintegrateMat.uniforms.uPullProgress.value = Math.max(0, (pullP - 0.44) / 0.56);
        contractRig.disintegrateMat.uniforms.uTime.value = t;
        contractRig.disintegrateMat.uniforms.uOriginMatrix.value.copy(contractRig.pageMesh.matrixWorld);
        contractRig.disintegrateMat.uniforms.uPortalPos.value.copy(_foldPortal);
        contractRig.disintegrateMat.uniforms.uVaultPos.value.copy(_vaultWorld);

        lights.scanLight.position.copy(aPos);
        lights.scanLight.color.setHex(agentAccentHex);
        lights.scanLight.intensity = 0.68 + beamAlpha * 0.9;
      }

      if (!state.userInteracting && !state.userCameraOverride && !slideTransition.active) {
        if (p >= 0.46) {
          const pullPNow = (p - 0.46) / 0.54;
          getRiskProjectionCameraState(pullPNow, isMobile, _riskCamState);
          const breathAtten = 1 - _riskCamState.focusWeight * 0.92;
          _v2.set(
            _riskCamState.camX + Math.sin(t * 0.62) * cameraBreathingAmp * 1.1 * breathAtten,
            _riskCamState.camY + Math.cos(t * 0.85) * cameraBreathingAmp * breathAtten,
            _riskCamState.camZ
          );
          _v3.set(_riskCamState.lookX, _riskCamState.lookY, _riskCamState.lookZ);
          if (state.paused) {
            camera.position.copy(_v2);
            controls.target.copy(_v3);
          } else {
            const camLambda = 4.2 + _riskCamState.focusWeight * 5.8;
            dampCam(_v2, _v3, camLambda, dt);
          }
        } else {
          _v2.set(
            Math.sin(t * 0.62) * cameraBreathingAmp * 1.3,
            0.25 + Math.cos(t * 0.85) * cameraBreathingAmp,
            isMobile ? 20.6 : 16.4
          );
          _v3.set(0, 2.45, -0.2);
          dampCam(_v2, _v3, 3.6, dt);
        }
      }

      if (p >= 1) {
        riskRig.riskProjGroup.visible = false;
        riskRig.absorbRays.visible = false;
        riskRig.absorbRing.visible = false;
        riskRig.absorbOrbsInst.visible = false;
        activeAgent.coreMat.emissiveIntensity = 1.9;
        activeAgent.setArmorAperture?.(0);
        contractRig.archivedSheetGroup.visible = false;
        contractRig.pageMat.opacity = 1;
        contractRig.pageMesh.visible = true;
        contractRig.disintegrateCloud.visible = false;
        contractRig.disintegrateMat.uniforms.uPullProgress.value = 0;
        contractRig.flipSheetGroup.visible = false;
        lights.scanLight.intensity = 0;

        state.threatsExtracted++;
        cubeRig.updateStorageDisplay(getStorageTelemetry(state.threatsExtracted, 0));

        if (state.pageIndex < CONTRACT_PAGES.length - 1) {
          state.pageIndex++;
          state.pageTimer = 0;
          contractRig.setPagePair(state.pageIndex);
          hud.syncUI();
        } else {
          enterStage(STAGES.SCAN_PAUSED);
        }
      }
    } else if (state.stage === STAGES.SCAN_PAUSED) {
      if (!state.userInteracting && !state.userCameraOverride && !slideTransition.active) {
        _v2.set(
          Math.sin(t * 0.62) * cameraBreathingAmp * 1.4,
          0.25 + Math.cos(t * 0.85) * cameraBreathingAmp,
          isMobile ? 20.6 : 16.4
        );
        _v3.set(0, 2.45, -0.2);
        dampCam(_v2, _v3, 2.5, dt);
      }
    } else if (state.stage === STAGES.TRANSFER) {
      const p = Math.min(state.stageTimer / STAGE_DURATIONS.transfer, 1);
      const pulseAlpha = Math.sin(p * Math.PI);
      riskRig.transferStreamsMesh.visible = true;
      riskRig.transferStreamMat.uniforms.uTime.value = t;
      riskRig.transferStreamMat.uniforms.uOpacity.value = 0.88 * pulseAlpha;

      // Проекции 5 поглощённых рисков + импульсные пакеты поднимаются от агентов к главной ИИ-сфере
      riskRig.transferCargoGroup.visible = true;
      let maxAbsorbPulse = 0;
      for (let i = 0; i < riskRig.transferRiskCards.length; i++) {
        const card = riskRig.transferRiskCards[i];
        getTransferRiskCardState(p, i, riskRig.transferRiskCards.length, _cardState);
        if (_cardState.absorbPulse > maxAbsorbPulse) maxAbsorbPulse = _cardState.absorbPulse;
        if (_cardState.visible) {
          const stream = riskRig.transferStreams[card.agentIndex] || riskRig.transferStreams[0];
          stream.curve.getPoint(Math.min(1, Math.max(0, _cardState.curveT)), _cardPos);
          _cardPos.z += Math.sin(_cardState.curveT * Math.PI) * 0.42;
          _cardPos.y += (i % 2 === 0 ? 0.14 : -0.14) * Math.sin(_cardState.curveT * Math.PI);
          _pktDummy.position.copy(_cardPos);
          _pktDummy.quaternion.copy(camera.quaternion);
          _pktDummy.scale.setScalar(_cardState.scale);
          _pktDummy.updateMatrix();
          riskRig.transferCardsInst.setMatrixAt(i, _pktDummy.matrix);
          riskRig.cardAlphaAttr.setX(i, _cardState.opacity * 0.96);
        } else {
          _pktDummy.position.set(0, -999, 0);
          _pktDummy.scale.setScalar(0.0001);
          _pktDummy.updateMatrix();
          riskRig.transferCardsInst.setMatrixAt(i, _pktDummy.matrix);
          riskRig.cardAlphaAttr.setX(i, 0);
        }
      }
      riskRig.transferCardsInst.instanceMatrix.needsUpdate = true;
      riskRig.cardAlphaAttr.needsUpdate = true;

      for (let k = 0; k < riskRig.transferPacketCount; k++) {
        const stream = riskRig.transferStreams[k % riskRig.transferStreams.length];
        const u = (t * 0.58 + k / riskRig.transferPacketCount) % 1;
        stream.curve.getPoint(u, _pktPos);
        _pktDummy.position.copy(_pktPos);
        _pktDummy.quaternion.identity();
        const sPkt = (0.55 + 0.75 * Math.sin(u * Math.PI)) * Math.max(0.15, pulseAlpha);
        _pktDummy.scale.setScalar(sPkt);
        _pktDummy.updateMatrix();
        riskRig.transferPacketInst.setMatrixAt(k, _pktDummy.matrix);
      }
      riskRig.transferPacketInst.instanceMatrix.needsUpdate = true;

      aiRig.agentSpheres.forEach(a => a.setArmorAperture?.(0.55 * pulseAlpha));
      aiRig.flagshipSphere.setArmorAperture?.(0.35 + p * 0.45 + maxAbsorbPulse * 0.12);
      aiRig.flagshipSphere.coreMat.emissiveIntensity = 1.9 + maxAbsorbPulse * 1.25;
      lights.flagshipLight.intensity = 5.5 + maxAbsorbPulse * 2.1;

      if (!state.userInteracting && !state.userCameraOverride && !slideTransition.active) {
        _v2.set(
          Math.sin(t * 0.62) * cameraBreathingAmp * 1.4,
          -0.25 + Math.cos(t * 0.85) * cameraBreathingAmp,
          isMobile ? 20.6 : 17.0
        );
        _v3.set(0, 3.7, -0.8);
        dampCam(_v2, _v3, 2.4, dt);
      }

      if (p >= 1) {
        riskRig.transferCargoGroup.visible = false;
        riskRig.transferStreamsMesh.visible = false;
        enterStage(STAGES.ANALYSIS, 'finale');
      }
    } else if (state.stage === STAGES.ANALYSIS) {
      const p = Math.min(state.stageTimer / STAGE_DURATIONS.analysis, 1);
      aiRig.flagshipSphere.setArmorAperture?.(0.75 + Math.sin(t * 5.0) * 0.15);
      if (!state.userInteracting && !state.userCameraOverride && !slideTransition.active) {
        _v2.set(Math.sin(p * 0.9) * 1.5, -0.8, isMobile ? 15.8 : 12.8);
        _v3.set(0, 7.1, -1.3);
        dampCam(_v2, _v3, 2.8, dt);
      }
      lights.flagshipLight.intensity = 5.4 + Math.sin(t * 7) * 0.8;

      if (p >= 1) {
        enterStage(STAGES.VERDICT);
      }
    } else if (state.stage === STAGES.VERDICT) {
      const p = Math.min(state.stageTimer / STAGE_DURATIONS.verdict, 1);
      aiRig.flagshipSphere.setArmorAperture?.(1.0);
      if (!state.userInteracting && !state.userCameraOverride && !slideTransition.active) {
        _v2.set(0, 1.35, isMobile ? 16.0 : 13.2);
        _v3.set(0, 8.75, -1.3);
        dampCam(_v2, _v3, 4.5, dt);
      }
      lights.flagshipLight.color.setHex(0xff3b5c);
      lights.flagshipLight.intensity = 6.2;
      if (projRefreshAccum >= 0.08) {
        projRefreshAccum = 0;
        aiRig.flagshipSphere.updateVerdictHologram(true, '84%', state.stageTimer, state.threatsExtracted || CONTRACT_PAGES.length);
      }

      if (p >= 1) {
        enterStage(STAGES.POWERDOWN);
      }
    } else if (state.stage === STAGES.POWERDOWN) {
      const p = Math.min(state.stageTimer / STAGE_DURATIONS.powerdown, 1);
      const dim = 1 - p * 0.92;
      aiRig.flagshipSphere.setArmorAperture?.(1.0 - p);
      lights.hemiLight.intensity = 1.18 * dim;
      lights.keyLight.intensity = 2.45 * dim;
      lights.rimLight.intensity = 1.85 * dim;
      lights.bottomLight.intensity = 3.8 * dim;
      lights.flagshipLight.intensity = 5.5 * dim;

      aiRig.flagshipSphere.coreMat.emissiveIntensity = 1.9 * dim;
      aiRig.flagshipSphere.outerMat.emissiveIntensity = 0.9 * dim;
      aiRig.flagshipSphere.dataRingBandMat.opacity = 0.85 * dim;
      aiRig.flagshipSphere.dataRingCoreMat.opacity = 0.9 * dim;
      aiRig.flagshipSphere.armorMats?.forEach((m, idx) => { m.emissiveIntensity = (idx === 2 || idx === 3 ? 1.25 : 0.9) * dim; });

      cubeRig.materials.electrodeGlowMat.emissiveIntensity = 1.18 * dim;
      cubeRig.materials.violetAccentMat.emissiveIntensity = 0.85 * dim;
      cubeRig.materials.cubeReactorArmorMat.emissiveIntensity = 0.72 * dim;

      aiRig.agentSpheres.forEach(a => {
        a.coreMat.emissiveIntensity = 1.9 * dim;
        a.outerMat.emissiveIntensity = 0.9 * dim;
        a.dataRingBandMat.opacity = 0.72 * dim;
        a.dataRingCoreMat.opacity = 0.9 * dim;
        a.armorMats?.forEach((m, idx) => { m.emissiveIntensity = (idx === 2 || idx === 3 ? 1.25 : 0.9) * dim; });
      });

      if (!state.userInteracting && !state.userCameraOverride && !slideTransition.active) {
        const easeP = smooth01(p);
        const fromZ = isMobile ? 16.0 : 13.2;
        const toZ = isMobile ? 22.0 : 17.0;
        camera.position.set(
          0,
          1.35 + (11.4 - 1.35) * easeP,
          fromZ + (toZ - fromZ) * easeP
        );
        controls.target.set(
          0,
          8.75 + (14.9 - 8.75) * easeP,
          -1.3
        );
        camera.lookAt(controls.target);
      }

      if (p >= 1) {
        enterStage(STAGES.BEAM_ASCENT);
      }
    } else if (state.stage === STAGES.BEAM_ASCENT) {
      const p = Math.min(state.stageTimer / STAGE_DURATIONS.beam_ascent, 1);
      getPolarAscentCameraState(p, isMobile, _polarCamState);
      getContinuousPolarRelayState(STAGES.BEAM_ASCENT, state.stageTimer, isMobile, _relayCamState);
      camera.position.set(0, _relayCamState.camY, _relayCamState.camZ);
      controls.target.set(0, _relayCamState.lookY, _relayCamState.lookZ);
      camera.lookAt(controls.target);

      polarRelayRig.polarCoreMat.uniforms.uTime.value = t;
      polarRelayRig.polarMidMat.uniforms.uTime.value = t;
      polarRelayRig.polarOuterMat.uniforms.uTime.value = t;
      polarRelayRig.polarCoreMat.uniforms.uOpacity.value = 0.96;
      polarRelayRig.polarMidMat.uniforms.uOpacity.value = 0.82 + Math.sin(t * 16) * 0.10;
      polarRelayRig.polarOuterMat.uniforms.uOpacity.value = 0.56 + Math.sin(t * 12) * 0.08;

      const headOriginY = Math.min(132.5, _polarCamState.camY - 2.2);
      const beamRiseH = Math.max(4, headOriginY - polarRelayRig.polarBeamGroup.position.y);
      const beamScaleY = beamRiseH / polarRelayRig.polarHeight;
      polarRelayRig.polarCore.scale.set(1, beamScaleY, 1);
      polarRelayRig.polarCore.position.y = beamRiseH * 0.5;
      polarRelayRig.polarMid.scale.set(1, beamScaleY, 1);
      polarRelayRig.polarMid.position.y = beamRiseH * 0.5;
      polarRelayRig.polarOuter.scale.set(1, beamScaleY, 1);
      polarRelayRig.polarOuter.position.y = beamRiseH * 0.5;
      polarRelayRig.polarBeamHead.position.y = beamRiseH;

      polarRelayRig.updateShockRings(t, beamRiseH, 1.0);

      polarRelayRig.lawyerWindow.visible = true;
      polarRelayRig.lawyerWindow.scale.setScalar(0.32 + _polarCamState.windowReveal * 0.68);
      const fProg = _polarCamState.forwardBeamProgress;
      const distToWin = Math.hypot(138 - headOriginY, -142 - (-1.3));
      polarRelayRig.polarForwardGroup.position.set(0, headOriginY, -1.3);
      polarRelayRig.polarForwardGroup.lookAt(0, 138, -142);
      polarRelayRig.polarForwardGroup.visible = fProg > 0.01;
      polarRelayRig.polarForwardGroup.scale.set(1, 1, Math.max(0.02, fProg * (distToWin / polarRelayRig.forwardBeamLen)));
      polarRelayRig.polarPlasmaTex.offset.y -= dt * 3.8;
      polarRelayRig.polarForwardCoreMat.opacity = fProg * 0.95;
      polarRelayRig.polarForwardOuterMat.opacity = fProg * 0.60;
      polarRelayRig.polarTurnFlare.material.opacity = fProg * 0.88;
      polarRelayRig.updateForwardRings(t, fProg);

      if (p >= 1) {
        enterStage(STAGES.WINDOW_FOCUS);
      }
    } else if (state.stage === STAGES.WINDOW_FOCUS) {
      const p = Math.min(state.stageTimer / STAGE_DURATIONS.window_focus, 1);
      getContinuousPolarRelayState(STAGES.WINDOW_FOCUS, state.stageTimer, isMobile, _relayCamState);
      camera.position.set(0, _relayCamState.camY, _relayCamState.camZ);
      controls.target.set(0, _relayCamState.lookY, _relayCamState.lookZ);
      camera.lookAt(controls.target);
      camera.fov = _relayCamState.fov;
      camera.updateProjectionMatrix();
      polarRelayRig.lawyerWindow.scale.setScalar(1);

      polarRelayRig.polarCoreMat.uniforms.uTime.value = t;
      polarRelayRig.polarMidMat.uniforms.uTime.value = t;
      polarRelayRig.polarOuterMat.uniforms.uTime.value = t;
      polarRelayRig.polarCoreMat.uniforms.uOpacity.value = 0.55 * (1 - p);
      polarRelayRig.polarMidMat.uniforms.uOpacity.value = 0.45 * (1 - p);
      polarRelayRig.polarOuterMat.uniforms.uOpacity.value = 0.28 * (1 - p);

      const focusBeamH = 132.5 - polarRelayRig.polarBeamGroup.position.y;
      const focusBeamScaleY = focusBeamH / polarRelayRig.polarHeight;
      polarRelayRig.polarCore.scale.set(1, focusBeamScaleY, 1);
      polarRelayRig.polarCore.position.y = focusBeamH * 0.5;
      polarRelayRig.polarMid.scale.set(1, focusBeamScaleY, 1);
      polarRelayRig.polarMid.position.y = focusBeamH * 0.5;
      polarRelayRig.polarOuter.scale.set(1, focusBeamScaleY, 1);
      polarRelayRig.polarOuter.position.y = focusBeamH * 0.5;
      polarRelayRig.polarBeamHead.position.y = focusBeamH;
      polarRelayRig.updateShockRings(t, focusBeamH, 1 - p);
      polarRelayRig.polarForwardGroup.position.set(0, 132.5, -1.3);
      polarRelayRig.polarForwardGroup.lookAt(0, 138, -142);
      polarRelayRig.polarForwardGroup.visible = p < 0.95;
      polarRelayRig.polarForwardGroup.scale.set(1, 1, Math.hypot(138 - 132.5, -142 - (-1.3)) / polarRelayRig.forwardBeamLen);
      polarRelayRig.polarPlasmaTex.offset.y -= dt * 3.0;
      polarRelayRig.polarForwardCoreMat.opacity = 0.88 * (1 - p);
      polarRelayRig.polarForwardOuterMat.opacity = 0.48 * (1 - p);
      polarRelayRig.polarTurnFlare.material.opacity = 0.85 * (1 - p);
      polarRelayRig.updateForwardRings(t, 1 - p, 1.0);

      if (p >= 1) {
        enterStage(STAGES.WINDOW_RUSH);
      }
    } else if (state.stage === STAGES.WINDOW_RUSH) {
      const p = Math.min(state.stageTimer / STAGE_DURATIONS.window_rush, 1);
      getContinuousPolarRelayState(STAGES.WINDOW_RUSH, state.stageTimer, isMobile, _relayCamState);
      camera.position.set(0, _relayCamState.camY, _relayCamState.camZ);
      controls.target.set(0, _relayCamState.lookY, _relayCamState.lookZ);
      camera.lookAt(controls.target);
      camera.fov = _relayCamState.fov;
      camera.updateProjectionMatrix();

      if (p >= 1) {
        enterStage(STAGES.COLLAPSE);
      }
    } else if (state.stage === STAGES.COLLAPSE) {
      const p = Math.min(state.stageTimer / STAGE_DURATIONS.collapse, 1);
      // Только композитный opacity без пересчёта полноэкранного CSS radial-gradient на CPU (убирает спайк 500 мс)
      irisOverlay.style.opacity = smooth01(p).toFixed(3);

      if (p >= 1) {
        enterStage(STAGES.LOGO_REVEAL);
      }
    }

    let currentPullP = 0;
    if (state.stage === STAGES.SCAN) {
      const pNow = Math.min(state.pageTimer / getPageDuration(state.pageIndex), 1);
      currentPullP = pNow >= 0.46 ? (pNow - 0.46) / 0.54 : 0;
    }
    getContractBalanceState(
      state.stage,
      state.pageIndex,
      currentPullP,
      state.threatsExtracted,
      state.stageTimer,
      CONTRACT_PAGES,
      _balanceState
    );
    logoBalanceRig?.updateBalanceRig(_balanceState, aiRig.flagshipPos, t);
    cubeRig.updateBalanceBar?.(_balanceState.supplierPct, _balanceState.clientPct, _balanceState.scalesReveal);
    computeRetroTimerState({
      stage: state.stage,
      stageTimer: state.stageTimer,
      pageIndex: state.pageIndex,
      pageTimer: state.pageTimer,
      hasPlayedStartupIntro: state.hasPlayedStartupIntro,
      guideBoardActive: Boolean(state.guideBoardActive || state.financialGuaranteeActive),
    }, _retroTimerState);
    retroTimerRig?.update(_retroTimerState, dt, t);
    guideBoardRig?.update(dt, t);
    let showGuideReturnPillar = false;
    if (state.financialGuaranteeActive) {
      // В режиме «Финансовая гарантия» (enableRoomBuild = true) столб возврата УБРАН:
      // на 1-м этаже кнопка «ВЕРНУТЬСЯ НАЗАД» вынесена на левую балку выше щита, а на 2-м — в нижнюю панель.
      // В «Участии юриста» (enableRoomBuild = false) компактный столб возврата сохраняется.
      const sideReady = !_finAnchor.enableRoomBuild
        && state.financialGuaranteePhase === FINANCIAL_GUARANTEE_PHASES.SEED_REST;
      if (sideReady && !state.guideBoardActive) {
        const rightX = -_finAnchor.fwd90Z;
        const rightZ = _finAnchor.fwd90X;
        const fwdToCamX = -_finAnchor.fwd90X;
        const fwdToCamZ = -_finAnchor.fwd90Z;
        const locX = 2.35;
        const locY = 0;
        const locZ = 1.45;
        const pScale = isMobile ? 0.44 : 0.52;
        const pRotOffset = -0.38;
        _finPillarPlacement.x = _finAnchor.squareX + rightX * locX + fwdToCamX * locZ;
        _finPillarPlacement.y = _finAnchor.squareY + locY;
        _finPillarPlacement.z = _finAnchor.squareZ + rightZ * locX + fwdToCamZ * locZ;
        _finPillarPlacement.rotY = _finAnchor.facingYaw + pRotOffset;
        _finPillarPlacement.scale = pScale;
        _finPillarPlacement.compactBack = true;
        guideReturnPillarRig?.setPlacement?.(_finPillarPlacement);
        showGuideReturnPillar = true;
      }
    } else {
      guideReturnPillarRig?.resetPlacement?.();
      showGuideReturnPillar = shouldShowGuideReturnPillar(
        state.hasPlayedStartupIntro,
        state.stage,
        state.stageTimer,
        STAGE_DURATIONS.intro,
        Boolean(state.guideBoardActive)
      );
    }
    guideReturnPillarRig?.update(showGuideReturnPillar, dt, t);
    roboMenuRig?.update(dt, t);
    assistantRig?.update(dt, t);

    if (slideTransition.active) {
      if (state.userInteracting) {
        // Пользователь перехватил камеру — автополёт уступает ему сразу
        stopSlideTransition();
      } else {
        applySlideTransitionFrame();
        if (!slideTransition.tween) slideTransition.active = false;
      }
    }

    const scriptedIntroActive = (
      state.stage === STAGES.LOGO_PRELUDE ||
      (shouldPlayStartupIntro(state.hasPlayedStartupIntro, state.stage)
        && !state.userInteracting && state.stageTimer < STAGE_DURATIONS.intro)
    );
    if (!scriptedIntroActive && controls.enabled) {
      controls.enableDamping = !isSoftwareGl && (state.userInteracting || state.userCameraOverride);
      controls.update();
    }
  }

  function setFinancialScenario2Time(sec, freeze = true) {
    if (!state.financialGuaranteeActive || !_finAnchor.enableRoomBuild) return false;
    const tSec = Math.max(0, Number.isFinite(sec) ? sec : 0);
    state.financialScenario1Active = false;
    state.financialScenario2Active = true;
    finScenario2Timer = tSec;
    finScenario2TimeFrozen = Boolean(freeze);
    courtroomIrisWaitSec = 0;
    finScenario2CamTracking = true;
    finCamGlideActive = false;
    finControlsUnlocked = true;
    computeFinancialScenario2State(finScenario2Timer, true, _finScenario2State);
    if (_finScenario2State.inCourtroom) {
      state.financialGuaranteeFloor = 2;
      finScenario2CutLogged = true;
    } else {
      state.financialGuaranteeFloor = 1;
      finScenario2CutLogged = false;
    }
    hud.syncUI();
    return true;
  }

  function getFinancialScenario2Snapshot() {
    return {
      active: state.financialScenario2Active,
      timer: finScenario2Timer,
      floor: state.financialGuaranteeFloor,
      phase: state.financialGuaranteePhase,
      guideBoardPhase: state.guideBoardPhase,
      inLiftShaft: Boolean(_finScenario2State.inLiftShaft),
      inCourtroom: Boolean(_finScenario2State.inCourtroom),
      activeShaftTier: _finScenario2State.activeShaftTier || 0,
      settled: Boolean(_finScenario2State.settled),
    };
  }

  // Единый агрегатор спокойного состояния для idle-троттлинга и безопасного повышения пресета качества:
  // по умолчанию сцена считается занятой; простой разрешён только для явно перечисленных статичных состояний.
  function isIdleThrottleAllowed() {
    if (state.userInteracting || slideTransition.active || finCamGlideActive) return false;
    if (state.financialScenario1Active || state.financialScenario2Active) return false;
    if (state.guideBoardActive) {
      return state.guideBoardPhase === GUIDE_BOARD_PHASES.OPEN;
    }
    if (state.financialGuaranteeActive) {
      return (
        state.financialGuaranteePhase === FINANCIAL_GUARANTEE_PHASES.ROOM_READY ||
        state.financialGuaranteePhase === FINANCIAL_GUARANTEE_PHASES.SEED_REST
      );
    }
    return state.stage === STAGES.INTRO && Boolean(state.introZoomSettled) && Boolean(state.hasPlayedStartupIntro);
  }

  return {
    enterStage,
    resetVisualsForStage,
    update,
    startGuideBoardSequence,
    returnToGuideBoard,
    closeGuideBoard,
    openFinancialGuarantee,
    openLawyerParticipation,
    triggerFinancialScenario1,
    triggerFinancialScenario2,
    setFinancialScenario2Time,
    getFinancialScenario2Snapshot,
    isIdleThrottleAllowed,
    setFinancialFloor,
    exitFinancialGuarantee,
    syncGuideBoardViewport,
  };
}
