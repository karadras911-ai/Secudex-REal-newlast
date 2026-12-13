import { STAGES, STAGE_DURATIONS, RULER_STEP_DEFINITIONS, INTRO_TIME_SCALE } from '../config/stages.js';
import { CONTRACT_PAGES } from '../config/contractData.js';
import { CUBE_HALF, CAMERA_LIMITS, AGENT_SPECS, FLAGSHIP_POS } from '../config/constants.js';

export function getPageDuration(pageIndex) {
  const durations = [4.9, 4.5, 4.2, 4.0, 3.85];
  return durations[Math.min(Math.max(0, pageIndex), durations.length - 1)];
}

export function clampOrbitAngles(azimuth, polar) {
  return {
    azimuth: Math.min(CAMERA_LIMITS.maxAzimuthAngle, Math.max(CAMERA_LIMITS.minAzimuthAngle, azimuth)),
    polar: Math.min(CAMERA_LIMITS.maxPolarAngle, Math.max(CAMERA_LIMITS.minPolarAngle, polar)),
  };
}

export function getNextUserAction(stage) {
  switch (stage) {
    case STAGES.INTRO:
      return { action: 'start_scan', label: 'ЗАПУСТИТЬ АНАЛИЗ', audioKey: 'scan' };
    case STAGES.SCAN_PAUSED:
      return { action: 'start_transfer', label: 'ПЕРЕДАТЬ НА АНАЛИЗ ФЛАГМАНА', audioKey: 'transfer' };
    case STAGES.LOGO_REVEAL:
      return { action: 'restart', label: 'ПОВТОРИТЬ СЦЕНУ', audioKey: 'intro' };
    default:
      return null;
  }
}

export function getStageHintText(stage, pageIndex = 0, totalPages = CONTRACT_PAGES.length) {
  switch (stage) {
    case STAGES.LOGO_PRELUDE:
      return 'Пролёт сквозь открытый портал к центру платформы SECUDEX';
    case STAGES.INTRO:
      return 'Нажмите «ЗАПУСТИТЬ АНАЛИЗ» для подачи договора поставки ИИ';
    case STAGES.CONTRACT_DROP:
      return 'Договор поставки № 238 фронтально выходит из тоннеля через главное окно и оцифровывается';
    case STAGES.CONTRACT_BRIEF:
      return 'Камера справа транслирует ключевые реквизиты договора поставки';
    case STAGES.SCAN:
      return `Лист ${Math.min(totalPages, pageIndex + 1)}/${totalPages}: скан, проекция риска и архивация в накопитель`;
    case STAGES.SCAN_PAUSED:
      return 'Все 5 угроз договора поставки извлечены • накопитель 100%';
    case STAGES.TRANSFER:
      return 'Сферы-агенты передают сводку рисков в Флагманский контур';
    case STAGES.ANALYSIS:
      return 'Флагман сопоставляет риски поставки и финансовой гарантии 650 000 ₽';
    case STAGES.VERDICT:
      return 'Вердикт сформирован: критический уровень риска 84%';
    case STAGES.POWERDOWN:
      return 'Контур концентрирует энергию для отправки импульса юристу';
    case STAGES.BEAM_ASCENT:
      return 'Импульс поднимается и наводится на удалённое окно юриста';
    case STAGES.WINDOW_FOCUS:
      return 'Захват цели: терминал дежурного юриста в дальней перспективе';
    case STAGES.WINDOW_RUSH:
      return 'Сверхскоростной переход отчёта напрямую на экран юриста';
    case STAGES.COLLAPSE:
      return 'Синхронизация канала связи завершена';
    case STAGES.LOGO_REVEAL:
      return 'Глобальный анализ договора поставки завершён';
    default:
      return 'Система SECUDEX активна';
  }
}

export function getSlideGroup(stage) {
  if (stage === STAGES.LOGO_PRELUDE || stage === STAGES.INTRO) return 'slide-0';
  if (stage === STAGES.CONTRACT_DROP || stage === STAGES.CONTRACT_BRIEF || stage === STAGES.SCAN || stage === STAGES.SCAN_PAUSED) return 'slide-1';
  if (stage === STAGES.TRANSFER) return 'slide-2';
  return 'slide-3';
}

export function shouldPlayStartupIntro(hasPlayedStartupIntro, stage) {
  return !hasPlayedStartupIntro && (stage === STAGES.LOGO_PRELUDE || stage === STAGES.INTRO);
}

export function shouldShowHudOverlays(hasPlayedStartupIntro, stage, stageTimer, introDuration = STAGE_DURATIONS.intro) {
  if (stage === STAGES.LOGO_PRELUDE) {
    return false;
  }
  if (shouldPlayStartupIntro(hasPlayedStartupIntro, stage) && stageTimer < introDuration) {
    return false;
  }
  return true;
}

/**
 * Разрешает фоновый пошаговый прогрев оставшихся скрытых стадий только вне активного стартового пролёта:
 * ни во время 3D-преданимации логотипа (LOGO_PRELUDE), ни во время спирального облёта INTRO (6.2 с × INTRO_TIME_SCALE)
 * фоновые задачи не должны блокировать драйвер D3D11 и рвать кадры движения камеры.
 */
export function shouldRunBackgroundWarmup({
  stage = STAGES.LOGO_PRELUDE,
  stageTimer = 0,
  hasPlayedStartupIntro = false,
  introDuration = STAGE_DURATIONS.intro,
} = {}) {
  if (stage === STAGES.LOGO_PRELUDE) return false;
  const safeTimer = Number.isFinite(stageTimer) ? stageTimer : 0;
  if (shouldPlayStartupIntro(hasPlayedStartupIntro, stage) && safeTimer < introDuration) {
    return false;
  }
  return true;
}

// Укороченная заставка «Пролёт в портал SECUDEX» (5.4 с):
// с первого кадра портал уже полностью раскрыт (рваные края загнуты внутрь, сквозь окно видна платформа
// SECUDEX и галактики). Камера кратко фиксирует этот кадр, пролетает сквозь портал к центру платформы
// и плавно без рывка переходит на стартовую дугу облёта INTRO.
// Все этапы до раскрытия (вуаль, звёзды, сканеры, подъезд, вырезание) и после полёта
// (разворот на 180°, логотип в портале, вспышка ослепления) удалены.
export const LOGO_PRELUDE_BASE_DURATION = 5.4;
export const LOGO_PRELUDE_TIMING = Object.freeze({
  holdDur: 0.35,         // краткая фиксация кадра открытого портала перед стартом полёта
  flightStart: 0.35,     // пролёт сквозь портал к центру платформы SECUDEX
  flightDur: 4.55,
  blendStart: 3.7,       // плавный переход с оси полёта на стартовую дугу облёта INTRO
  blendEnd: 5.4,
});

// Облёт INTRO при tIntro = 0 (introDirector.js): угол 1.25, радиус 14.4/16.8 → 12/14, высота 13.4 → 8.6
// за 2.55 * INTRO_TIME_SCALE с (облёт замедлен)
const INTRO_START_ANGLE = 1.25;
const INTRO_SPIN_SEC = 2.55 * INTRO_TIME_SCALE;
const INTRO_OMEGA = (0.75 * Math.PI * 3.2) / INTRO_SPIN_SEC;

const _preludeBeats = {
  flight: 0,
  blend: 0,
};

function preludeClamp01(x) {
  return x <= 0 ? 0 : (x >= 1 ? 1 : x);
}

function preludeSmoother(x) {
  const c = preludeClamp01(x);
  return c * c * c * (c * (c * 6 - 15) + 10);
}

/** audio.mp3 (3 с) звучит в финале пролёта к платформе. */
export function getLogoPreludeAudioStartSec(duration = STAGE_DURATIONS.logo_prelude) {
  const safeDur = Math.max(0.5, Number.isFinite(duration) ? duration : LOGO_PRELUDE_BASE_DURATION);
  return Number(Math.max(0, safeDur - 3.0).toFixed(3));
}

const _layoutCache = {};

/**
 * Геометрия заставки (мировые единицы). Платформа — в начале координат. Портал стоит далеко и выше,
 * его нормаль normal смотрит в измерение; ось портала проходит через центр платформы, поэтому сквозь
 * прорыв она видна вдали. right / up / normal — базис плоскости портала (локальные x, y, h).
 * paths — траектории звёзд и сканеров в локальных координатах портала (сегменты: квадратичная Безье / линия).
 */
export function getLogoPreludeLayout(isMobile = false) {
  const key = isMobile ? 'mobile' : 'desktop';
  if (_layoutCache[key]) return _layoutCache[key];

  const center = { x: 0, y: 34, z: 92 };
  const target = { x: 0, y: 3.5, z: -0.5 };
  let dx = target.x - center.x;
  let dy = target.y - center.y;
  let dz = target.z - center.z;
  const axisLen = Math.hypot(dx, dy, dz);
  dx /= axisLen; dy /= axisLen; dz /= axisLen;
  // right = d × Y, up = right × d: правая и верхняя стороны кадра камеры, смотрящей вдоль оси на платформу
  let rx = -dz;
  let rz = dx;
  const rl = Math.hypot(rx, rz) || 1;
  rx /= rl; rz /= rl;
  const ux = -rz * dy;
  const uy = rz * dx - rx * dz;
  const uz = rx * dy;

  const W = isMobile ? 7.5 : 14.0;
  const H = isMobile ? 11.0 : 8.5;
  const hoverDist = isMobile ? 30 : 24;

  const layout = Object.freeze({
    center,
    target,
    normal: { x: -dx, y: -dy, z: -dz },
    right: { x: rx, y: 0, z: rz },
    up: { x: ux, y: uy, z: uz },
    axisLen,
    halfW: W,
    halfH: H,
    flapW: isMobile ? 1.6 : 2.4,
    startDist: hoverDist,
    hoverDist,
    stopDist: isMobile ? 22 : 18,
    skyRadius: 170, // вся капсула измерения в пределах far = 380 камеры
    fov: isMobile ? 58 : 50,
  });
  _layoutCache[key] = layout;
  return layout;
}

function createPreludeComets() {
  return [0, 1, 2, 3].map(() => ({ x: 0, y: 0, h: 0, dx: 1, dy: 0, dh: 0, alpha: 0 }));
}

function computeLogoPreludeBeats(stageTimer, duration) {
  const safeDur = Math.max(0.5, Number.isFinite(duration) ? duration : LOGO_PRELUDE_BASE_DURATION);
  const t = Math.min(safeDur, Math.max(0, Number.isFinite(stageTimer) ? stageTimer : 0));
  const k = safeDur / LOGO_PRELUDE_BASE_DURATION;
  const T = LOGO_PRELUDE_TIMING;
  const b = _preludeBeats;

  b.flight = preludeSmoother((t - T.flightStart * k) / (T.flightDur * k));
  b.blend = preludeSmoother((t - T.blendStart * k) / ((T.blendEnd - T.blendStart) * k));
  return b;
}

/**
 * Чистая математика заставки «Пролёт в портал SECUDEX» перед стартовым облётом куба и сфер.
 * - С t = 0 портал полностью открыт (open = 1, curl = 1), камера стоит перед прорывом на hoverDist
 *   и смотрит вдоль оси портала на центр платформы SECUDEX.
 * - Далее камера пролетает сквозь портал к платформе и в финальной части плавно выходит на дугу
 *   облёта INTRO (в t = duration — ровно стартовая поза INTRO). Up всегда мировой Y — без крена.
 * - audio.mp3 запускается за 3 с до конца (shouldTriggerAudio, audioStartSec).
 */
export function getLogoPreludeState(
  stageTimer,
  isMobile = false,
  duration = STAGE_DURATIONS.logo_prelude,
  out = {}
) {
  const safeDur = Math.max(0.5, Number.isFinite(duration) ? duration : STAGE_DURATIONS.logo_prelude);
  const t = Math.min(safeDur, Math.max(0, Number.isFinite(stageTimer) ? stageTimer : 0));
  const b = computeLogoPreludeBeats(t, safeDur);
  const L = getLogoPreludeLayout(isMobile);
  const audioStartSec = getLogoPreludeAudioStartSec(safeDur);
  const C = L.center;
  const N = L.normal;

  // Поза A — ось портала: s > 0 — перед прорывом в измерении, s < 0 — по сторону платформы SECUDEX
  const flightLen = L.hoverDist + L.axisLen - L.stopDist;
  const s = L.hoverDist - flightLen * b.flight;
  const aX = C.x + N.x * s;
  const aY = C.y + N.y * s;
  const aZ = C.z + N.z * s;

  // Взгляд строго вдоль оси портала на центр платформы SECUDEX
  const afX = -N.x;
  const afY = -N.y;
  const afZ = -N.z;
  const aDist = Math.max(10, L.axisLen + s);
  const aFov = L.fov + 5 * Math.sin(Math.PI * b.flight);

  // Поза B — дуга облёта INTRO (в t = duration ровно его стартовая поза)
  const startRad = isMobile ? 16.8 : 14.4;
  const endRad = isMobile ? 14.0 : 12.0;
  const back = safeDur - t;
  const ang = INTRO_START_ANGLE - INTRO_OMEGA * back;
  const rad = startRad + ((startRad - endRad) / INTRO_SPIN_SEC) * back;
  const bX = Math.sin(ang) * rad;
  const bY = 13.4 + (4.8 / INTRO_SPIN_SEC) * back;
  const bZ = Math.cos(ang) * rad;
  const bLookY = 3.45 + (0.65 / INTRO_SPIN_SEC) * back;
  const bLookZ = -0.2;
  const bDist = Math.hypot(bX, bLookY - bY, bLookZ - bZ) || 1;
  const bfX = -bX / bDist;
  const bfY = (bLookY - bY) / bDist;
  const bfZ = (bLookZ - bZ) / bDist;

  const w = b.blend;
  out.camX = aX + (bX - aX) * w;
  out.camY = aY + (bY - aY) * w;
  out.camZ = aZ + (bZ - aZ) * w;
  if (w >= 1) {
    out.lookX = 0;
    out.lookY = bLookY;
    out.lookZ = bLookZ;
  } else {
    let fX = afX + (bfX - afX) * w;
    let fY = afY + (bfY - afY) * w;
    let fZ = afZ + (bfZ - afZ) * w;
    const fLen = Math.hypot(fX, fY, fZ) || 1;
    fX /= fLen; fY /= fLen; fZ /= fLen;
    const dist = aDist + (bDist - aDist) * w;
    out.lookX = out.camX + fX * dist;
    out.lookY = out.camY + fY * dist;
    out.lookZ = out.camZ + fZ * dist;
  }
  out.upX = 0;
  out.upY = 1;
  out.upZ = 0;
  out.fov = aFov + (48 - aFov) * w;
  out.warpBoost = 0;

  // Камера в локальных координатах портала (x — right, y — up, h — normal): h > 0 — измерение
  const rX = out.camX - C.x;
  const rY = out.camY - C.y;
  const rZ = out.camZ - C.z;
  out.camLocalX = rX * L.right.x + rZ * L.right.z;
  out.camLocalY = rX * L.up.x + rY * L.up.y + rZ * L.up.z;
  out.camSide = rX * N.x + rY * N.y + rZ * N.z;

  if (!out.comets) out.comets = createPreludeComets();
  for (let i = 0; i < 4; i++) out.comets[i].alpha = 0;

  out.progress = t / safeDur;
  out.darkAlpha = 0;
  out.sceneObjectsVisible = true;
  out.contour = 0;
  out.cutTop = 1;
  out.cutBottom = 1;
  out.cutLeft = 1;
  out.cutRight = 1;
  out.breathe = 0;
  out.open = 1;
  out.curl = 1;
  out.rim = 0.45;
  out.logoAlpha = 0;
  out.letterGlow = 0;
  out.flash = 0;
  out.bloomBoost = 0;
  // Туман основной сцены разрежается с дальностью камеры, чтобы платформа читалась издалека сквозь прорыв
  const camDist = Math.hypot(out.camX, out.camY, out.camZ);
  out.fogScale = w >= 1 ? 1 : Math.min(1, Math.max(0.08, 20 / Math.max(1, camDist)));
  // Портал скрывается, как только камера пролетела сквозь него и вышла на дугу облёта
  out.portalVisible = out.camSide > -6 && w < 0.85;
  out.shouldTriggerAudio = t >= audioStartSec;
  out.audioStartSec = audioStartSec;
  return out;
}

export const CONTRACT_TUNNEL_START_Z = -18.5;
export const CONTRACT_PORTAL_Z = -CUBE_HALF + 0.13;
export const CONTRACT_TARGET_Z = 0.15;

/**
 * Фронтальный приход договора из заднего тоннеля сквозь главное портальное окно куба
 * с плавной оцифровкой при проходе через плоскость окна (без лазерной подачи от Флагмана).
 */
export function getContractDropState(
  progress,
  startZ = CONTRACT_TUNNEL_START_Z,
  targetZ = CONTRACT_TARGET_Z,
  out = {
    posY: 0.1,
    posZ: CONTRACT_TUNNEL_START_Z,
    scale: 1,
    spinY: 0,
    beamOpacity: 0,
    capsuleOpacity: 0,
    contractReveal: 1,
    entryAlpha: 0,
    portalEnergy: 0,
    digitizeProgress: 0,
    digitizeIntensity: 0,
  }
) {
  const p = Math.min(1, Math.max(0, Number.isFinite(progress) ? progress : 0));
  const s01 = (v) => {
    const c = v <= 0 ? 0 : (v >= 1 ? 1 : v);
    return c * c * (3 - 2 * c);
  };

  const safeTargetZ = Number.isFinite(targetZ) ? targetZ : CONTRACT_TARGET_Z;
  const safeStartZ = (Number.isFinite(startZ) && startZ < safeTargetZ) ? startZ : CONTRACT_TUNNEL_START_Z;

  // Плавное фронтальное движение из глубины тоннеля через главное окно (z ≈ -2.045) в центр куба (z = 0.15)
  const travel = 1 - Math.pow(1 - p, 2.35);
  const posZ = p >= 1 ? safeTargetZ : (p <= 0 ? safeStartZ : safeStartZ + (safeTargetZ - safeStartZ) * travel);

  // Всплеск энергии главного окна при прохождении договора сквозь плоскость портала
  const distToPortal = Math.abs(posZ - CONTRACT_PORTAL_Z);
  const portalProximity = Math.exp(-Math.pow(distToPortal / 1.95, 2));
  const portalGate = s01(p / 0.16) * (1 - s01((p - 0.86) / 0.14));

  // Плавная волна оцифровки, проходящая по документу при выходе сквозь главное окно
  const digitizeProgress = s01((p - 0.42) / 0.50);
  const digitizeIn = s01((p - 0.36) / 0.18);
  const digitizeOut = 1 - s01((p - 0.78) / 0.20);

  out.posY = 0.1;
  out.posZ = posZ;
  out.scale = 0.94 + 0.06 * s01(p);
  out.spinY = 0;
  out.beamOpacity = 0;
  out.capsuleOpacity = 0;
  out.contractReveal = 1;
  out.entryAlpha = s01(p / 0.12);
  out.portalEnergy = portalProximity * portalGate;
  out.digitizeProgress = digitizeProgress;
  out.digitizeIntensity = digitizeIn * digitizeOut;
  return out;
}

export function getBriefProjectionState(progress, isMobileOrOut = false, maybeOut) {
  const isMobile = typeof isMobileOrOut === 'boolean' ? isMobileOrOut : false;
  const out = (typeof isMobileOrOut === 'object' && isMobileOrOut !== null)
    ? isMobileOrOut
    : (maybeOut || {
      frameAlpha: 0,
      rayOpacity: 0,
      posX: isMobile ? 0.36 : 1.75,
      posY: isMobile ? 1.45 : 1.05,
      posZ: 0.9,
      scale: 0.45,
      lines: [
        { alpha: 0, slideY: -18 },
        { alpha: 0, slideY: -18 },
        { alpha: 0, slideY: -18 },
      ],
    });

  const p = Math.min(1, Math.max(0, progress));
  const fadeOut = p > 0.90 ? Math.max(0, 1 - (p - 0.90) / 0.10) : 1;
  const frameIn = Math.min(1, p / 0.14);
  const approachT = Math.min(1, p / 0.36);
  const approachEase = 1 - Math.pow(1 - approachT, 3);

  out.frameAlpha = frameIn * fadeOut;
  out.rayOpacity = Math.min(1, p / 0.12) * fadeOut;

  const startX = isMobile ? 1.95 : 2.95;
  const targetX = isMobile ? 0.25 : 2.35;
  const startY = isMobile ? 2.40 : 1.85;
  const targetY = isMobile ? 0.15 : 0.25;
  const startZ = 0.95;
  const targetZ = isMobile ? 9.1 : 8.0;

  out.posX = startX + (targetX - startX) * approachEase;
  out.posY = startY + (targetY - startY) * approachEase;
  out.posZ = startZ + (targetZ - startZ) * approachEase;
  out.scale = 0.42 + approachEase * 0.58;

  const starts = [0.10, 0.34, 0.58];
  const spans = [0.18, 0.18, 0.18];
  for (let i = 0; i < 3; i++) {
    const t = Math.min(1, Math.max(0, (p - starts[i]) / spans[i]));
    const ease = 1 - Math.pow(1 - t, 3);
    out.lines[i].alpha = ease * fadeOut;
    out.lines[i].slideY = ease >= 1 ? 0 : (1 - ease) * -22;
  }
  return out;
}

export function getPolarAscentCameraState(progress, isMobile = false, out = {
  camY: 11.4,
  camZ: 17.0,
  lookY: 14.9,
  lookZ: -1.3,
  beamHeadY: 29.4,
  forwardBeamProgress: 0,
  windowReveal: 0,
}) {
  const p = Math.min(1, Math.max(0, progress));
  const climbEase = p < 0.85
    ? Math.pow(p / 0.85, 1.55) * 0.88
    : 0.88 + ((p - 0.85) / 0.15) * 0.12;
  const startY = 11.4;
  const topY = 138.0;
  const y = startY + climbEase * (topY - startY);
  const frontZ = isMobile ? 22.0 : 17.0;

  const lookPanT = p <= 0.32 ? 0 : Math.min(1, (p - 0.32) / 0.68);
  const lookEase = lookPanT * lookPanT * (3 - 2 * lookPanT);
  const baseLookY = Math.min(topY, y + 3.5);

  out.camY = y;
  out.camZ = frontZ;
  out.lookY = baseLookY + (topY - baseLookY) * lookEase;
  out.lookZ = -1.3 + (-142.0 - (-1.3)) * lookEase;
  out.beamHeadY = Math.min(topY + 4, y + 18.0 * (1 - p * 0.62));
  out.forwardBeamProgress = p <= 0.44 ? 0 : Math.min(1, (p - 0.44) / 0.52);
  out.windowReveal = p <= 0.10 ? 0.16 : Math.min(1, 0.16 + ((p - 0.10) / 0.80) * 0.84);
  return out;
}

export function computeDataStreamPoint(
  radius,
  baseTheta,
  basePhi,
  baseScale,
  streamPhase,
  index,
  out = { x: 0, y: 0, z: 0 },
) {
  const layer = index % 3;
  const dir = layer === 1 ? -1 : 1;
  const azSpeed = (0.55 + layer * 0.32) * dir;
  const phase = index * 0.47;
  const phi = basePhi + streamPhase * azSpeed + Math.sin(streamPhase * 0.85 + phase) * 0.24;
  const thetaRaw = baseTheta + Math.sin(streamPhase * (1.2 + layer * 0.28) + phase) * 0.16;
  const theta = Math.min(Math.PI - 0.24, Math.max(0.24, thetaRaw));
  const rPulse = 1 + Math.sin(streamPhase * 2.2 + phase * 1.4) * 0.055;
  const dr = radius * baseScale * rPulse;
  const sinT = Math.sin(theta);

  out.x = dr * sinT * Math.cos(phi);
  out.y = dr * Math.cos(theta);
  out.z = dr * sinT * Math.sin(phi);
  return out;
}

export function computeCinemaOptics(stage, camDistance, isWarpActive = false, outOrProfile = {
  focus: 17.6,
  aperture: 0,
  bloomStrength: 0.14,
  chromaAmount: 0,
  anamorphicAmount: 0,
}, maybeProfile = null) {
  const isProfileObj = outOrProfile && 'tier' in outOrProfile;
  const profile = isProfileObj ? outOrProfile : maybeProfile;
  const out = isProfileObj ? {
    focus: 17.6,
    aperture: 0,
    bloomStrength: 0.14,
    chromaAmount: 0,
    anamorphicAmount: 0,
  } : outOrProfile;

  const safeDist = Number.isFinite(camDistance) ? camDistance : 17.6;
  out.focus = Math.min(160, Math.max(3.5, safeDist));

  // Полностью отключаем DOF, чтобы все сцены (включая окно юриста и договор) оставались кристально резкими
  out.aperture = 0;

  let baseBloom = 0.13;
  if (stage === STAGES.POWERDOWN) {
    baseBloom = 0.08;
  } else if (stage === STAGES.ANALYSIS || stage === STAGES.VERDICT || stage === STAGES.BEAM_ASCENT) {
    baseBloom = 0.20;
  } else if (stage === STAGES.CONTRACT_DROP || stage === STAGES.CONTRACT_BRIEF || stage === STAGES.SCAN || stage === STAGES.TRANSFER) {
    baseBloom = 0.14;
  }

  // Заставка: раскалённые разрезы, сканеры, накал букв и ослепление усиливают bloom и оптику (out.preludeBoost 0..1)
  const preludeBoost = stage === STAGES.LOGO_PRELUDE ? Math.min(1, Math.max(0, out.preludeBoost || 0)) : 0;
  if (preludeBoost > 0) baseBloom = Math.max(baseBloom, 0.16) + preludeBoost * 0.55;
  const bloomScale = profile?.bloomStrengthScale ?? 1.0;
  out.bloomStrength = Number((baseBloom * bloomScale).toFixed(3));
  out.chromaAmount = isWarpActive ? 0.0011 : (stage === STAGES.VERDICT || stage === STAGES.BEAM_ASCENT ? 0.00028 : preludeBoost * 0.0008);

  const allowAnamorphic = profile?.anamorphicStreak ?? false;
  if (!allowAnamorphic) {
    out.anamorphicAmount = 0;
  } else if (stage === STAGES.VERDICT || stage === STAGES.BEAM_ASCENT || stage === STAGES.WINDOW_RUSH) {
    out.anamorphicAmount = 0.34;
  } else if (stage === STAGES.ANALYSIS || stage === STAGES.TRANSFER || stage === STAGES.CONTRACT_BRIEF) {
    out.anamorphicAmount = 0.22;
  } else if (stage === STAGES.LOGO_PRELUDE) {
    out.anamorphicAmount = 0;
  } else {
    out.anamorphicAmount = 0.12;
  }
  return out;
}

export function getTransferRiskCardState(progress, cardIndex, totalCards = 5, out = {
  visible: false,
  curveT: 0,
  scale: 0.3,
  opacity: 0,
  absorbPulse: 0,
}) {
  const p = Math.min(1, Math.max(0, progress));
  const staggerSpan = 0.42;
  const flightDur = 0.52;
  const start = (cardIndex / Math.max(1, totalCards - 1)) * staggerSpan;
  const local = (p - start) / flightDur;

  if (local <= 0 || local >= 1) {
    out.visible = false;
    out.curveT = local >= 1 ? 1 : 0;
    out.scale = local >= 1 ? 0.18 : 0.3;
    out.opacity = 0;
    out.absorbPulse = (local >= 0.88 && local <= 1.15) ? Math.sin(Math.min(1, (local - 0.88) / 0.27) * Math.PI) : 0;
    return out;
  }

  const ease = local * local * (3 - 2 * local);
  const fadeIn = Math.min(1, local / 0.18);
  const fadeOut = local > 0.78 ? Math.max(0, 1 - (local - 0.78) / 0.22) : 1;

  out.visible = true;
  out.curveT = ease;
  out.scale = 0.48 + Math.sin(ease * Math.PI) * 0.76;
  out.opacity = fadeIn * fadeOut;
  out.absorbPulse = local >= 0.82 ? Math.sin(((local - 0.82) / 0.18) * Math.PI) : 0;
  return out;
}

export function getPagePairIndices(pageIndex, totalPages = CONTRACT_PAGES.length) {
  const clamped = Math.min(Math.max(0, pageIndex), totalPages - 1);
  const hasNext = clamped < totalPages - 1;
  return {
    currentIdx: clamped,
    nextIdx: hasNext ? clamped + 1 : clamped,
    hasNext,
  };
}

export function getStorageTelemetry(pagesStored, pullProgress = 0, pages = CONTRACT_PAGES) {
  const total = pages.length || 5;
  const baseStored = Math.min(total, Math.max(0, pagesStored));
  const fractional = Math.min(1, Math.max(0, pullProgress));
  const rawFraction = Math.min(1, (baseStored + fractional) / total);
  const chargePct = Math.round(rawFraction * 100);

  let riskAccum = 0;
  for (let i = 0; i < baseStored; i++) {
    riskAccum += pages[i]?.riskWeight ?? 0.16;
  }
  if (fractional > 0 && baseStored < total) {
    riskAccum += (pages[baseStored]?.riskWeight ?? 0.16) * fractional;
  }

  const indexCoeff = Number((rawFraction * 1.25).toFixed(2));
  const riskCoeff = Number(Math.min(0.99, riskAccum).toFixed(2));
  const flowMbps = fractional > 0.02 ? Math.round(420 + fractional * 540) : (baseStored > 0 ? 128 : 0);

  return {
    chargePct,
    rawFraction,
    storedCount: baseStored,
    totalCount: total,
    indexCoeff,
    riskCoeff,
    flowMbps,
    statusLabel: chargePct >= 100 ? 'АНАЛИЗ 100% // ГОТОВ' : (fractional > 0.02 ? 'СКАН И ОЦЕНКА...' : (baseStored > 0 ? 'БУФЕР АНАЛИЗА' : 'ОЖИДАНИЕ')),
  };
}

export function getRulerStepStates(currentStage, pageIndex = 0, threatsExtracted = 0, pages = CONTRACT_PAGES) {
  const activeStepIdx = RULER_STEP_DEFINITIONS.findIndex(step => step.stages.includes(currentStage));
  const safeActiveIdx = activeStepIdx === -1 ? 0 : activeStepIdx;

  return RULER_STEP_DEFINITIONS.map((step, idx) => {
    const status = idx < safeActiveIdx ? 'done' : (idx === safeActiveIdx ? 'active' : 'upcoming');
    const detailLines = [step.baseSummary];

    if (step.id === 'delivery' && (status === 'active' || status === 'done')) {
      detailLines.push('Реквизиты: Договор купли-продажи № 238 • 25.12.2026г • фин. гарантия 650 000 ₽.');
    } else if (step.id === 'scan') {
      const pct = Math.round((Math.min(pages.length, threatsExtracted) / pages.length) * 100);
      if (status === 'active') {
        const cur = pages[Math.min(pages.length - 1, pageIndex)];
        detailLines.push(`Сейчас: лист ${Math.min(pages.length, pageIndex + 1)}/${pages.length} (${cur.riskCode} — ${cur.severity}). Шкала анализа: ${pct}%.`);
      } else if (status === 'done') {
        detailLines.push(`Выполнено: извлечено ${pages.length}/${pages.length} рисков поставки, шкала анализа заполнена на 100%.`);
      }
      if (threatsExtracted > 0) {
        const found = pages.slice(0, threatsExtracted).map(p => `${p.riskCode}: ${p.riskText}`);
        detailLines.push(`Выявлено: ${found.join(' • ')}`);
      }
    } else if (step.id === 'verdict' && (status === 'active' || status === 'done')) {
      detailLines.push('Итоговый индекс угрозы: 84% (критический риск удержания финансовой гарантии 650 000 ₽).');
    }

    return {
      id: step.id,
      num: step.num,
      shortLabel: step.shortLabel,
      title: step.title,
      status,
      statusBadge: status === 'done' ? 'Пройдено' : (status === 'active' ? 'Сейчас' : 'Ожидает'),
      jumpStage: step.stages[0],
      detailLines,
    };
  });
}

function hermite(p0, m0, p1, m1, t) {
  const t2 = t * t;
  const t3 = t2 * t;
  return (2 * t3 - 3 * t2 + 1) * p0
    + (t3 - 2 * t2 + t) * m0
    + (-2 * t3 + 3 * t2) * p1
    + (t3 - t2) * m1;
}

export function getContinuousPolarRelayState(stage, stageTimer, isMobile = false, out = {
  camY: 11.4,
  camZ: 17.0,
  lookY: 14.9,
  lookZ: -1.3,
  fov: 48,
  relayProgress: 0,
}) {
  const dAscent = STAGE_DURATIONS.beam_ascent;
  const dFocus = STAGE_DURATIONS.window_focus;
  const dRush = STAGE_DURATIONS.window_rush;
  const totalDur = dAscent + dFocus + dRush;

  let elapsed = 0;
  if (stage === STAGES.BEAM_ASCENT) {
    elapsed = Math.min(dAscent, Math.max(0, stageTimer));
  } else if (stage === STAGES.WINDOW_FOCUS) {
    elapsed = dAscent + Math.min(dFocus, Math.max(0, stageTimer));
  } else if (stage === STAGES.WINDOW_RUSH) {
    elapsed = dAscent + dFocus + Math.min(dRush, Math.max(0, stageTimer));
  }

  const frontZ = isMobile ? 22.0 : 17.0;
  const focusZ = frontZ - 5.0;
  const baseFov = isMobile ? 56 : 48;

  const t1 = dAscent / totalDur;
  const t2 = (dAscent + dFocus) / totalDur;
  const u = Math.min(1, Math.max(0, elapsed / totalDur));
  out.relayProgress = u;

  if (u <= t1) {
    const s = u / t1;
    out.camY = hermite(11.4, 24.0, 138.0, 4.0, s);
    out.camZ = hermite(frontZ, 0.0, frontZ - 1.4, -3.6, s);
    const lookPan = s <= 0.30 ? 0 : (s - 0.30) / 0.70;
    const lookSmooth = lookPan * lookPan * (3 - 2 * lookPan);
    const baseLookY = Math.min(138.0, out.camY + 3.5);
    out.lookY = baseLookY + (138.0 - baseLookY) * lookSmooth;
    out.lookZ = hermite(-1.3, 0.0, -142.0, 0.0, lookSmooth);
    out.fov = baseFov;
  } else if (u <= t2) {
    const s = (u - t1) / (t2 - t1);
    const k = (t2 - t1) / t1;
    const kNext = (1 - t2) / (t2 - t1);
    out.camY = hermite(138.0, 4.0 * k, 138.0, 0.0, s);
    out.camZ = hermite(frontZ - 1.4, -3.6 * k, focusZ, -18.0 / Math.max(0.2, kNext), s);
    out.lookY = 138.0;
    out.lookZ = -142.0;
    out.fov = hermite(baseFov, 0.0, baseFov + 4.0, 12.0 / Math.max(0.2, kNext), s);
  } else {
    const s = (u - t2) / (1 - t2);
    out.camY = 138.0;
    out.camZ = hermite(focusZ, -18.0, -126.0, -210.0, s);
    out.lookY = 138.0;
    out.lookZ = -142.0;
    out.fov = hermite(baseFov + 4.0, 12.0, baseFov + 38.0, 44.0, s);
  }

  return out;
}

export function getRiskProjectionCameraState(pullP, isMobile = false, out = {
  camX: 0,
  camY: 0.25,
  camZ: 16.4,
  lookX: 0,
  lookY: 2.45,
  lookZ: -0.2,
  focusWeight: 0,
  projAlpha: 0,
  projScale: 0.85,
  projY: 0.20,
  projZ: CUBE_HALF + 0.34,
}) {
  const p = Math.min(1, Math.max(0, pullP));
  const baseZ = isMobile ? 20.6 : 16.4;
  const closeZ = isMobile ? 9.55 : 5.65;
  const projRestZ = CUBE_HALF + 0.34;
  const projRestY = 0.20;

  let focusWeight = 0;
  if (p > 0 && p < 0.22) {
    const tIn = p / 0.22;
    focusWeight = tIn * tIn * tIn * (tIn * (tIn * 6 - 15) + 10);
  } else if (p >= 0.22 && p <= 0.68) {
    focusWeight = 1;
  } else if (p > 0.68 && p < 1) {
    const tOut = (p - 0.68) / 0.32;
    const easeOut = tOut * tOut * tOut * (tOut * (tOut * 6 - 15) + 10);
    focusWeight = 1 - easeOut;
  }

  const rawIn = p <= 0 ? 0 : Math.min(1, p / 0.14);
  const fadeIn = rawIn * rawIn * (3 - 2 * rawIn);
  const rawOut = p > 0.72 ? Math.max(0, 1 - (p - 0.72) / 0.24) : 1;
  const fadeOut = rawOut * rawOut * (3 - 2 * rawOut);

  out.focusWeight = focusWeight;
  out.camX = 0;
  out.camY = 0.25 + (0.24 - 0.25) * focusWeight;
  out.camZ = baseZ + (closeZ - baseZ) * focusWeight;
  out.lookX = 0;
  out.lookY = 2.45 + (projRestY - 2.45) * focusWeight;
  out.lookZ = -0.2 + (projRestZ - (-0.2)) * focusWeight;

  out.projAlpha = fadeIn * fadeOut;
  out.projScale = 0.84 + fadeIn * 0.18 - (1 - fadeOut) * 0.44;
  out.projY = projRestY - (1 - fadeOut) * 0.50;
  out.projZ = CUBE_HALF + 0.18 + fadeIn * 0.16;
  return out;
}

export function computeSpaceFlightMotion(camVelLocal, prevSmoothVel, dt, rushBoost = 0, out = {
  vx: 0,
  vy: 0,
  vz: 0,
  speed: 0,
  opacity: 0,
  stretch: 1,
}) {
  const safeDt = Math.min(0.1, Math.max(0.001, dt));
  const smoothAlpha = 1 - Math.exp(-12.0 * safeDt);

  // Ограничиваем разовый скачок скорости, чтобы резкие переходы не давали артефактов
  const rawVx = Math.max(-90, Math.min(90, camVelLocal?.x || 0));
  const rawVy = Math.max(-90, Math.min(90, camVelLocal?.y || 0));
  const rawVz = Math.max(-140, Math.min(140, camVelLocal?.z || 0));

  const svx = prevSmoothVel.x + (rawVx - prevSmoothVel.x) * smoothAlpha;
  const svy = prevSmoothVel.y + (rawVy - prevSmoothVel.y) * smoothAlpha;
  const svz = prevSmoothVel.z + (rawVz - prevSmoothVel.z) * smoothAlpha;

  const speed = Math.hypot(svx, svy, svz);
  const boost = Math.min(1, Math.max(0, rushBoost));
  const motionFactor = Math.min(1, Math.max(0, (speed - 3.2) / 26.0));
  const activeIntensity = Math.max(motionFactor, boost);

  // Звёзды в системе координат камеры движутся в сторону, противоположную вектору скорости камеры
  out.vx = -svx;
  out.vy = -svy;
  out.vz = -svz + (boost > 0.05 && Math.abs(svz) < 12 ? boost * 48.0 : 0);
  out.speed = speed;
  out.opacity = activeIntensity <= 0.02 ? 0 : Math.min(0.95, 0.18 + activeIntensity * 0.72);
  out.stretch = 0.055 + activeIntensity * 0.115 + boost * 0.08;
  return out;
}

export function getContractBalanceState(
  stage,
  pageIndex = 0,
  pullP = 0,
  threatsExtracted = 0,
  stageTimer = 0,
  pages = CONTRACT_PAGES,
  out = {
    mode: 'logo',
    logoScale: 1,
    logoSplit: 0,
    scalesReveal: 0,
    absorbProgress: 0,
    supplierPct: 50,
    clientPct: 50,
    tiltRad: 0,
    activeWeightsCount: 0,
  }
) {
  const totalPages = pages.length || 5;
  let totalRiskWeight = 0;
  for (let i = 0; i < totalPages; i++) {
    totalRiskWeight += pages[i]?.riskWeight ?? 0.16;
  }

  // В заставке-портале сцена видна через вырез, поэтому 3D-логотип над кубом стоит как в облёте (без скачка на стыке)
  if (
    stage === STAGES.LOGO_PRELUDE ||
    stage === STAGES.INTRO ||
    stage === STAGES.CONTRACT_DROP ||
    stage === STAGES.CONTRACT_BRIEF
  ) {
    out.mode = 'logo';
    out.logoScale = 1;
    out.logoSplit = 0;
    out.logoAssemble = 1;
    out.wordmarkReveal = 1;
    out.shimmerSweep = -1;
    out.haloPulse = 0;
    out.scalesReveal = 0;
    out.absorbProgress = 0;
    out.supplierPct = 50;
    out.clientPct = 50;
    out.tiltRad = 0;
    out.activeWeightsCount = 0;
    return out;
  }

  if (stage === STAGES.SCAN) {
    const safeTimer = Math.max(0, stageTimer);
    if (pageIndex === 0 && threatsExtracted === 0 && safeTimer < 1.35) {
      out.mode = 'transform_to_scales';
      out.logoScale = Math.max(0, 1 - safeTimer / 0.95);
      out.logoSplit = Math.min(1, safeTimer / 0.70);
      out.scalesReveal = Math.min(1, Math.max(0, (safeTimer - 0.18) / 0.95));
    } else {
      out.mode = 'scales';
      out.logoScale = 0;
      out.logoSplit = 0;
      out.scalesReveal = 1;
    }

    const clampedExtracted = Math.min(totalPages, Math.max(0, threatsExtracted));
    let accumRisk = 0;
    for (let i = 0; i < clampedExtracted; i++) {
      accumRisk += pages[i]?.riskWeight ?? 0.16;
    }

    const safePull = Math.min(1, Math.max(0, pullP));
    const clampedPage = Math.min(totalPages - 1, Math.max(0, pageIndex));
    if (safePull > 0.12 && clampedPage >= clampedExtracted) {
      const partial = Math.min(1, (safePull - 0.12) / 0.65);
      accumRisk += (pages[clampedPage]?.riskWeight ?? 0.16) * partial;
    }

    const normSkew = totalRiskWeight > 0 ? Math.min(1, Math.max(0, accumRisk / totalRiskWeight)) : 0;
    out.supplierPct = Math.round(50 + normSkew * 34);
    out.clientPct = 100 - out.supplierPct;
    out.tiltRad = normSkew * 0.34;
    out.activeWeightsCount = Math.min(
      totalPages,
      clampedExtracted + (safePull >= 0.45 && clampedPage >= clampedExtracted ? 1 : 0)
    );
    out.logoAssemble = 1;
    out.wordmarkReveal = 1;
    out.shimmerSweep = -1;
    out.haloPulse = 0;
    out.absorbProgress = 0;
    return out;
  }

  if (stage === STAGES.SCAN_PAUSED) {
    out.mode = 'scales';
    out.logoScale = 0;
    out.logoSplit = 0;
    out.logoAssemble = 1;
    out.wordmarkReveal = 1;
    out.shimmerSweep = -1;
    out.haloPulse = 0;
    out.scalesReveal = 1;
    out.absorbProgress = 0;
    out.supplierPct = 84;
    out.clientPct = 16;
    out.tiltRad = 0.34;
    out.activeWeightsCount = totalPages;
    return out;
  }

  if (stage === STAGES.TRANSFER) {
    const tp = Math.min(1, Math.max(0, stageTimer / STAGE_DURATIONS.transfer));
    out.absorbProgress = tp < 0.04 ? 0 : Math.min(1, (tp - 0.04) / 0.46);
    out.scalesReveal = tp >= 0.50 ? 0 : Math.max(0, 1 - Math.max(0, (tp - 0.36) / 0.14));

    const ex = tp < 0.42 ? 0 : Math.min(1, (tp - 0.42) / 0.46);
    const exEase = ex * ex * (3 - 2 * ex);
    out.logoScale = ex > 0 ? Math.max(0.02, exEase) : 0;
    out.logoSplit = ex > 0 ? Math.max(0, 1 - ex * 1.15) : 0;
    out.logoAssemble = ex > 0 ? exEase : 0;
    out.wordmarkReveal = ex > 0 ? Math.min(1, Math.max(0, (ex - 0.15) / 0.85)) : 0;
    out.shimmerSweep = ex > 0.25 && ex < 0.98 ? -1 + ((ex - 0.25) / 0.73) * 2.2 : -1;
    out.haloPulse = ex > 0.55 ? Math.sin(Math.min(1, (ex - 0.55) / 0.45) * Math.PI) * 0.65 : 0;

    out.mode = tp < 0.50 ? 'absorb_scales' : 'logo';
    out.supplierPct = 84;
    out.clientPct = 16;
    out.tiltRad = 0.34;
    out.activeWeightsCount = totalPages;
    return out;
  }

  out.mode = 'logo';
  out.logoScale = 1;
  out.logoSplit = 0;
  out.logoAssemble = 1;
  out.wordmarkReveal = 1;
  out.shimmerSweep = -1;
  out.haloPulse = 0;
  out.scalesReveal = 0;
  out.absorbProgress = 0;
  out.supplierPct = 84;
  out.clientPct = 16;
  out.tiltRad = 0;
  out.activeWeightsCount = 0;
  return out;
}

export function computeChamferOctagonProfile(width, height, depth, cornerChamfer = null, edgeBevel = null) {
  const safeW = Math.max(0.01, width);
  const safeH = Math.max(0.01, height);
  const safeD = Math.max(0.01, depth);

  const rawEdge = edgeBevel === null ? Math.min(safeW, safeH, safeD) * 0.10 : Math.max(0, edgeBevel);
  const edge = Math.min(rawEdge, safeW * 0.24, safeH * 0.34, safeD * 0.24);

  const innerHalfW = Math.max(0.002, safeW * 0.5 - edge);
  const innerHalfD = Math.max(0.002, safeD * 0.5 - edge);
  const rawCorner = cornerChamfer === null ? Math.min(safeW, safeD) * 0.16 : Math.max(0, cornerChamfer);
  const corner = Math.min(rawCorner, innerHalfW * 0.82, innerHalfD * 0.82);

  const coreDepth = Math.max(0.002, safeH - edge * 2);

  const points = corner > 0.0005
    ? [
        [-innerHalfW + corner, -innerHalfD],
        [innerHalfW - corner, -innerHalfD],
        [innerHalfW, -innerHalfD + corner],
        [innerHalfW, innerHalfD - corner],
        [innerHalfW - corner, innerHalfD],
        [-innerHalfW + corner, innerHalfD],
        [-innerHalfW, innerHalfD - corner],
        [-innerHalfW, -innerHalfD + corner],
      ]
    : [
        [-innerHalfW, -innerHalfD],
        [innerHalfW, -innerHalfD],
        [innerHalfW, innerHalfD],
        [-innerHalfW, innerHalfD],
      ];

  return {
    points,
    edge,
    corner,
    coreDepth,
    outerWidth: (innerHalfW + edge) * 2,
    outerHeight: coreDepth + edge * 2,
    outerDepth: (innerHalfD + edge) * 2,
  };
}


/**
 * Ограничивает смещение перетаскиваемой панели так, чтобы она оставалась в пределах допустимой области.
 * Чистая функция (покрыта тестами): bounds = { minX, maxX, minY, maxY } в локальных единицах корня меню.
 */
export function clampPanelOffset(x, y, bounds) {
  const b = bounds || { minX: -3, maxX: 3, minY: -1, maxY: 3 };
  return {
    x: Math.min(b.maxX, Math.max(b.minX, Number.isFinite(x) ? x : 0)),
    y: Math.min(b.maxY, Math.max(b.minY, Number.isFinite(y) ? y : 0)),
  };
}

/**
 * Прогресс растворения панели «песком на ветру»: 0 — панель цела, 1 — полностью рассеяна.
 * direction = +1 растворение, -1 сборка обратно. Плавное ускорение в начале и замедление в конце.
 */
export function stepDissolveProgress(progress, dt, direction, duration = 1.4) {
  const speed = 1 / Math.max(0.05, duration);
  const next = progress + direction * dt * speed;
  return Math.min(1, Math.max(0, next));
}

export function easeDissolve(p) {
  const x = Math.min(1, Math.max(0, p));
  return x * x * (3 - 2 * x);
}

/**
 * Число частиц песка: зависит от профиля устройства (слабые устройства получают меньше частиц, а не меньшее разрешение).
 */
export function getDissolveParticleCount(profile) {
  const count = profile?.dissolveParticles;
  if (Number.isFinite(count) && count > 0) return Math.round(count);
  return 1400;
}

/**
 * Размер canvas текстуры панели по её реальному размеру на экране: текст рисуется в физических пикселях
 * (CSS-пиксели × DPR), поэтому не мылится. Шаги по 256 px — canvas не пересоздаётся при малых изменениях.
 */
export function getCrispCanvasWidth(screenWidthCssPx, dpr = 1, minW = 1024, maxW = 2560) {
  const target = Math.max(1, screenWidthCssPx) * Math.max(1, dpr) * 1.25;
  const stepped = Math.ceil(target / 256) * 256;
  return Math.min(maxW, Math.max(minW, stepped));
}

/**
 * Сдвиг текстуры по V для полосы вертикального атласа (полосы нарисованы на canvas сверху вниз, texture.repeat.y = 1 / total).
 * Позволяет заранее нарисовать все карточки в одну текстуру и переключать их без перерисовки и повторной загрузки в видеопамять.
 */
export function getAtlasBandOffsetV(bandIndex, totalBands) {
  const total = Math.max(1, Math.floor(totalBands) || 1);
  const idx = Math.min(total - 1, Math.max(0, Math.floor(bandIndex) || 0));
  return (total - 1 - idx) / total;
}

/**
 * Можно ли учитывать очередное окно замера FPS в авто-страже качества.
 * windowTainted = в окно попал прогрев сцены или смена стадии/листа: такой разовый лаг не должен навсегда снижать качество.
 */
export function shouldSampleFpsGuard({ elapsedSec = 0, hidden = false, windowTainted = false, minElapsedSec = 1.2 } = {}) {
  return elapsedSec > minElapsedSec && !hidden && !windowTainted;
}

/**
 * Разрешает вылет проекционной кнопки «ВЫЗВАТЬ ПОМОЩНИКА» из круглой линзы правой башни:
 * строго после завершения облёта INTRO и начала раскрытия первой панели управления (задержка 0.45 с).
 * Скрывается в заставке, в момент брифинга договора (когда правая линза занята карточкой) и в полярном финале.
 */
export function shouldShowAssistantCallButton(
  hasPlayedStartupIntro,
  stage,
  stageTimer,
  introDuration = STAGE_DURATIONS.intro,
  guideBoardActive = false
) {
  if (guideBoardActive) {
    return false;
  }
  if (
    stage === STAGES.LOGO_PRELUDE ||
    stage === STAGES.CONTRACT_BRIEF ||
    stage === STAGES.BEAM_ASCENT ||
    stage === STAGES.WINDOW_FOCUS ||
    stage === STAGES.WINDOW_RUSH ||
    stage === STAGES.COLLAPSE ||
    stage === STAGES.LOGO_REVEAL
  ) {
    return false;
  }
  if (shouldPlayStartupIntro(hasPlayedStartupIntro, stage)) {
    return (Number.isFinite(stageTimer) ? stageTimer : 0) >= introDuration + 0.45;
  }
  return true;
}

export function wrapAngleRad(rad) {
  let a = Number.isFinite(rad) ? rad : 0;
  while (a > Math.PI) a -= Math.PI * 2;
  while (a < -Math.PI) a += Math.PI * 2;
  return a;
}

const SECUDEX_KEEPOUT_RX = 5.45;
const SECUDEX_KEEPOUT_RZ = 4.65;
const SECUDEX_KEEPOUT_Y_MAX = 6.35;
const FLAGSHIP_KEEPOUT_R = 4.30;

/**
 * Гарантирует, что 3D-точка помощника не входит внутрь куба/башен платформы и Флагманской сферы.
 */
export function enforceSecudexObstacleClearance(pos, out = pos) {
  let x = Number.isFinite(pos?.x) ? pos.x : 5.65;
  let y = Number.isFinite(pos?.y) ? pos.y : 2.85;
  let z = Number.isFinite(pos?.z) ? pos.z : 3.65;

  // 1) Нижний эллиптический цилиндр: куб, треугольные контрфорсы, башни и платформа
  if (y > -3.6 && y < SECUDEX_KEEPOUT_Y_MAX) {
    const nx = x / SECUDEX_KEEPOUT_RX;
    const nz = z / SECUDEX_KEEPOUT_RZ;
    const norm = Math.hypot(nx, nz);
    if (norm < 1.02) {
      if (norm > 1e-4) {
        const push = 1.02 / norm;
        x *= push;
        z *= push;
      } else {
        x = SECUDEX_KEEPOUT_RX * 1.04;
        z = 1.2;
      }
    }
  }

  // 2) Верхняя Флагманская сфера
  const fx = x - FLAGSHIP_POS.x;
  const fy = y - FLAGSHIP_POS.y;
  const fz = z - FLAGSHIP_POS.z;
  const fDist = Math.hypot(fx, fy, fz);
  if (fDist < FLAGSHIP_KEEPOUT_R) {
    if (fDist > 1e-4) {
      const push = FLAGSHIP_KEEPOUT_R / fDist;
      x = FLAGSHIP_POS.x + fx * push;
      y = FLAGSHIP_POS.y + fy * push;
      z = FLAGSHIP_POS.z + fz * push;
    } else {
      x = FLAGSHIP_POS.x + FLAGSHIP_KEEPOUT_R;
    }
  }

  out.x = x;
  out.y = y;
  out.z = z;
  return out;
}

/**
 * Плавный шаг позиции помощника от cur к target с автоматическим облётом платформы по касательной дуге,
 * если прямой отрезок пересекает куб или башни (исключает прохождение сквозь текстуры с любого ракурса).
 */
export function stepAssistantPositionAroundObstacles(cur, target, alpha, out = cur) {
  const a = Math.min(1, Math.max(0, Number.isFinite(alpha) ? alpha : 0));
  const cx = cur.x;
  const cy = cur.y;
  const cz = cur.z;
  const tx = target.x;
  const ty = target.y;
  const tz = target.z;

  // Проверяем, пересекает ли хорда cur -> target запретный эллипс платформы
  const ncx = cx / SECUDEX_KEEPOUT_RX;
  const ncz = cz / SECUDEX_KEEPOUT_RZ;
  const ntx = tx / SECUDEX_KEEPOUT_RX;
  const ntz = tz / SECUDEX_KEEPOUT_RZ;
  const dx = ntx - ncx;
  const dz = ntz - ncz;
  const segLenSq = dx * dx + dz * dz;
  let crossesStructure = false;

  if (segLenSq > 1e-5 && Math.min(cy, ty) < SECUDEX_KEEPOUT_Y_MAX) {
    const tClosest = Math.min(1, Math.max(0, -(ncx * dx + ncz * dz) / segLenSq));
    const px = ncx + dx * tClosest;
    const pz = ncz + dz * tClosest;
    if (px * px + pz * pz < 1.06) {
      crossesStructure = true;
    }
  }

  if (crossesStructure) {
    // Облёт по кратчайшей полярной дуге вокруг внешнего контура платформы
    const angCur = Math.atan2(ncx, ncz);
    const angTgt = Math.atan2(ntx, ntz);
    const nextAng = wrapAngleRad(angCur + wrapAngleRad(angTgt - angCur) * a);
    const rCur = Math.hypot(ncx, ncz);
    const rTgt = Math.hypot(ntx, ntz);
    const safeR = Math.max(1.12, rCur + (rTgt - rCur) * a);
    out.x = Math.sin(nextAng) * safeR * SECUDEX_KEEPOUT_RX;
    out.z = Math.cos(nextAng) * safeR * SECUDEX_KEEPOUT_RZ;
    out.y = cy + (ty - cy) * a;
  } else {
    out.x = cx + (tx - cx) * a;
    out.y = cy + (ty - cy) * a;
    out.z = cz + (tz - cz) * a;
  }

  return enforceSecudexObstacleClearance(out, out);
}

export const ASSISTANT_CLICK_LOOK_DURATION_SEC = 2.0;
export const ASSISTANT_ACTION_BUTTON_GLANCE_SEC = 0.7;

/**
 * Определяет, выполняет ли сейчас сцена активное действие (подача договора, брифинг, скан,
 * передача Флагману, анализ, вердикт), за которым помощник должен наблюдать.
 * В обзоре (INTRO), на паузе и в ожидании после скана (SCAN_PAUSED) помощник смотрит на камеру.
 */
export function isAssistantActionStage(stage, isPaused = false) {
  if (stage === STAGES.SCAN) return !isPaused;
  return (
    stage === STAGES.CONTRACT_DROP ||
    stage === STAGES.CONTRACT_BRIEF ||
    stage === STAGES.TRANSFER ||
    stage === STAGES.ANALYSIS ||
    stage === STAGES.VERDICT ||
    stage === STAGES.POWERDOWN
  );
}

/**
 * Стационарная базовая позиция помощника на правом фланге платформы после первичного подлёта:
 * помощник не совершает постоянных перелётов за камерой и по стадиям — остаётся на своей точке,
 * мягко анимируется на месте и выполняет полный 360° разворот головы/взгляда к событиям сцены,
 * камере и нажатиям кнопок.
 */
export function computeAssistantStageBehavior({
  stage = STAGES.INTRO,
  stageTimer = 0,
  pageIndex = 0,
  pageTimer = 0,
  isMobile = false,
  isPaused = false,
  engagingUser = false,
  isRecording = false,
  cameraPos = null,
  controlsTarget = null,
  pointerLookTarget = null,
} = {}, out = {}) {
  const camX = Number.isFinite(cameraPos?.x) ? cameraPos.x : 0;
  const camY = Number.isFinite(cameraPos?.y) ? cameraPos.y : -0.1;
  const camZ = Number.isFinite(cameraPos?.z) ? cameraPos.z : (isMobile ? 21.8 : 16.6);
  const tgtX = Number.isFinite(controlsTarget?.x) ? controlsTarget.x : 0;
  const tgtZ = Number.isFinite(controlsTarget?.z) ? controlsTarget.z : -0.3;

  const vx = camX - tgtX;
  const vz = camZ - tgtZ;
  const distXZ = Math.hypot(vx, vz);
  const fx = distXZ > 0.25 ? vx / distXZ : 0;
  const fz = distXZ > 0.25 ? vz / distXZ : 1;
  // Экранный вектор «вправо» относительно текущего ракурса камеры (для живого наклона головы при клике)
  const rx = fz;
  const rz = -fx;

  // Стационарная базовая точка на правом фланге платформы (без перелётов за камерой и по стадиям)
  const x = isMobile ? 4.25 : 5.75;
  const y = isMobile ? 2.55 : 2.85;
  const z = isMobile ? 3.95 : 3.75;
  let lookX = camX;
  let lookY = camY + 0.15;
  let lookZ = camZ;
  let trackAction = false;

  const smooth01 = (v) => {
    const c = Math.min(1, Math.max(0, Number.isFinite(v) ? v : 0));
    return c * c * (3 - 2 * c);
  };

  if (stage === STAGES.CONTRACT_DROP) {
    const rawP = Math.min(1, Math.max(0, stageTimer / Math.max(0.1, STAGE_DURATIONS.contract_drop)));
    const travel = 1 - Math.pow(1 - rawP, 2.35);
    const contractZ = CONTRACT_TUNNEL_START_Z + (CONTRACT_TARGET_Z - CONTRACT_TUNNEL_START_Z) * travel;
    lookX = 0;
    lookY = 0.15;
    lookZ = Math.max(-7.5, contractZ);
    trackAction = true;
  } else if (stage === STAGES.CONTRACT_BRIEF) {
    lookX = 0;
    lookY = 0.75;
    lookZ = 2.25;
    trackAction = true;
  } else if (stage === STAGES.SCAN) {
    const safeIdx = Math.min(CONTRACT_PAGES.length - 1, Math.max(0, Math.floor(pageIndex) || 0));
    const curPage = CONTRACT_PAGES[safeIdx] || CONTRACT_PAGES[0];
    const pageDur = getPageDuration(safeIdx);
    const p = Math.min(1, Math.max(0, pageTimer / Math.max(0.1, pageDur)));
    const agentPos = AGENT_SPECS[curPage.agentIndex]?.pos || [0, -1.35, 2.95];

    if (p < 0.46) {
      const scanWave = Math.sin(Math.min(1, Math.max(0, (p - 0.14) / 0.32)) * Math.PI);
      lookX = 0;
      lookY = 0.55 - scanWave * 0.75;
      lookZ = 0.25;
    } else if (p < 0.72) {
      lookX = 0;
      lookY = 0.22;
      lookZ = 2.55;
    } else {
      lookX = agentPos[0];
      lookY = agentPos[1] + 0.25;
      lookZ = agentPos[2];
    }
    trackAction = !isPaused;
  } else if (stage === STAGES.SCAN_PAUSED) {
    // Сканирование завершено — помощник поворачивается к камере в ожидании команды отправки Флагману
    trackAction = false;
  } else if (stage === STAGES.TRANSFER) {
    const tp = smooth01(stageTimer / Math.max(0.1, STAGE_DURATIONS.transfer));
    lookX = 0;
    lookY = -0.6 + (FLAGSHIP_POS.y - -0.6) * tp;
    lookZ = 1.6 + (FLAGSHIP_POS.z - 1.6) * tp;
    trackAction = true;
  } else if (stage === STAGES.ANALYSIS) {
    lookX = FLAGSHIP_POS.x;
    lookY = FLAGSHIP_POS.y;
    lookZ = FLAGSHIP_POS.z;
    trackAction = true;
  } else if (stage === STAGES.VERDICT || stage === STAGES.POWERDOWN) {
    lookX = FLAGSHIP_POS.x;
    lookY = FLAGSHIP_POS.y + 0.75;
    lookZ = FLAGSHIP_POS.z;
    trackAction = true;
  }

  out.x = x;
  out.y = y;
  out.z = z;
  enforceSecudexObstacleClearance(out, out);
  const finalX = out.x;
  const finalY = out.y;
  const finalZ = out.z;

  // При обращении к пользователю (клик по корпусу, речь, запись голоса) или в обзоре — поворот к камере на месте
  if (engagingUser || isRecording || !trackAction) {
    lookX = camX;
    lookY = camY + 0.15;
    lookZ = camZ;
  }

  // При нажатии курсором на экран или кнопку — помощник поворачивается к точке нажатия (через 2 с возвращается)
  let headTiltZ = 0;
  const rawPtrWeight = Number.isFinite(pointerLookTarget?.weight)
    ? Math.min(1, Math.max(0, pointerLookTarget.weight))
    : 0;
  if (
    rawPtrWeight > 0.001 &&
    !isRecording &&
    Number.isFinite(pointerLookTarget?.x) &&
    Number.isFinite(pointerLookTarget?.y) &&
    Number.isFinite(pointerLookTarget?.z)
  ) {
    const ptrW = (engagingUser && !pointerLookTarget.isClick) ? rawPtrWeight * 0.45 : rawPtrWeight;
    lookX += (pointerLookTarget.x - lookX) * ptrW;
    lookY += (pointerLookTarget.y - lookY) * ptrW;
    lookZ += (pointerLookTarget.z - lookZ) * ptrW;

    // Лёгкий живой наклон головы (любопытство при взгляде на клик пользователя)
    const sideDelta = (pointerLookTarget.x - finalX) * rx + (pointerLookTarget.z - finalZ) * rz;
    const tiltDir = Math.max(-1, Math.min(1, sideDelta / 6.5));
    headTiltZ = -tiltDir * (pointerLookTarget.isClick ? 0.115 : 0.065) * ptrW;
  }

  const dx = lookX - finalX;
  const dy = lookY - finalY;
  const dz = lookZ - finalZ;
  const horiz = Math.max(0.001, Math.hypot(dx, dz));

  const rotY = Math.atan2(dx, dz);
  const rotX = Math.min(0.62, Math.max(-0.68, -Math.atan2(dy, horiz)));

  out.rotX = rotX;
  out.rotY = rotY;
  out.headTiltZ = headTiltZ;
  out.lookX = lookX;
  out.lookY = lookY;
  out.lookZ = lookZ;
  return out;
}

/**
 * Весомая космическая траектория подлёта ('approach') и обратного перспективного отлёта ('depart'),
 * адаптированная к текущему ракурсу камеры: при вызове с любой стороны помощник вылетает из дальнего космоса
 * по внешнему коридору, облетает платформу/куб/Флагман и никогда не проходит сквозь текстуры.
 */
export function computeAssistantFlightPose(
  progress,
  isMobile = false,
  out = {},
  targetPose = null,
  direction = 'approach',
  cameraPos = null
) {
  const p = Math.min(1, Math.max(0, Number.isFinite(progress) ? progress : 0));
  const u = p * p * p * (p * (p * 6 - 15) + 10);
  const iu = 1 - u;

  const hoverX = Number.isFinite(targetPose?.x) ? targetPose.x : (isMobile ? 4.25 : 5.75);
  const hoverY = Number.isFinite(targetPose?.y) ? targetPose.y : (isMobile ? 2.55 : 2.85);
  const hoverZ = Number.isFinite(targetPose?.z) ? targetPose.z : (isMobile ? 3.95 : 3.75);
  const hoverYaw = Number.isFinite(targetPose?.rotY) ? targetPose.rotY : (isMobile ? -0.18 : -0.26);
  const hoverPitch = Number.isFinite(targetPose?.rotX) ? targetPose.rotX : 0;

  // Строим коридор дальнего космоса по открытому правому флангу текущего ракурса камеры
  const camX = Number.isFinite(cameraPos?.x) ? cameraPos.x : 0;
  const camZ = Number.isFinite(cameraPos?.z) ? cameraPos.z : (isMobile ? 21.8 : 16.6);
  const camDistXZ = Math.hypot(camX, camZ);
  const fx = camDistXZ > 0.25 ? camX / camDistXZ : 0;
  const fz = camDistXZ > 0.25 ? camZ / camDistXZ : 1;
  const rx = fz;
  const rz = -fx;

  const deepSide = isMobile ? 34.0 : 46.0;
  const deepBack = 124.0;
  const deepX = rx * deepSide - fx * deepBack;
  const deepY = isMobile ? 21.0 : 25.5;
  const deepZ = rz * deepSide - fz * deepBack;

  const midSide = isMobile ? 24.0 : 32.0;
  const midBack = 58.0;
  const nearSide = isMobile ? 9.5 : 11.8;

  let p0x, p0y, p0z, p1x, p1y, p1z, p2x, p2y, p2z, p3x, p3y, p3z;
  if (direction === 'depart') {
    p0x = hoverX; p0y = hoverY; p0z = hoverZ;
    p1x = hoverX + rx * 4.5 - fx * 3.8; p1y = hoverY + 2.6; p1z = hoverZ + rz * 4.5 - fz * 3.8;
    p2x = rx * midSide - fx * midBack; p2y = deepY * 0.68; p2z = rz * midSide - fz * midBack;
    p3x = deepX; p3y = deepY; p3z = deepZ;
  } else {
    p0x = deepX; p0y = deepY; p0z = deepZ;
    p1x = rx * midSide - fx * midBack; p1y = deepY * 0.70; p1z = rz * midSide - fz * midBack;
    p2x = rx * nearSide + fx * 2.2; p2y = hoverY + 1.8; p2z = rz * nearSide + fz * 2.2;
    p3x = hoverX; p3y = hoverY; p3z = hoverZ;
  }

  const b0 = iu * iu * iu;
  const b1 = 3 * iu * iu * u;
  const b2 = 3 * iu * u * u;
  const b3 = u * u * u;

  out.x = b0 * p0x + b1 * p1x + b2 * p2x + b3 * p3x;
  out.y = b0 * p0y + b1 * p1y + b2 * p2y + b3 * p3y;
  out.z = b0 * p0z + b1 * p1z + b2 * p2z + b3 * p3z;

  // Жёсткий обход препятствий на каждом кадре траектории
  enforceSecudexObstacleClearance(out, out);

  const tx = 3 * iu * iu * (p1x - p0x) + 6 * iu * u * (p2x - p1x) + 3 * u * u * (p3x - p2x);
  const ty = 3 * iu * iu * (p1y - p0y) + 6 * iu * u * (p2y - p1y) + 3 * u * u * (p3y - p2y);
  const tz = 3 * iu * iu * (p1z - p0z) + 6 * iu * u * (p2z - p1z) + 3 * u * u * (p3z - p2z);
  const tHoriz = Math.max(0.001, Math.hypot(tx, tz));
  const flightYaw = Math.atan2(tx, tz);
  const flightPitch = Math.min(0.45, Math.max(-0.45, -Math.atan2(ty, tHoriz)));
  const speedBell = Math.sin(p * Math.PI);

  if (direction === 'depart') {
    const turnAway = Math.min(1, Math.max(0, (p - 0.04) / 0.42));
    const turnEase = turnAway * turnAway * (3 - 2 * turnAway);
    out.rotY = hoverYaw + wrapAngleRad(flightYaw - hoverYaw) * turnEase;
    out.rotX = hoverPitch * (1 - turnEase) + (flightPitch - 0.14 * speedBell) * turnEase;
    out.rotZ = 0.22 * speedBell * (1 - p * 0.35);
    const shrink = Math.min(1, Math.max(0, (p - 0.18) / 0.82));
    out.scale = 1.0 - 0.88 * (shrink * shrink * (3 - 2 * shrink));
  } else {
    const settle = Math.min(1, Math.max(0, (p - 0.56) / 0.44));
    const settleEase = settle * settle * (3 - 2 * settle);
    const brakeFlare = Math.sin(settle * Math.PI) * -0.14;
    out.rotY = flightYaw + wrapAngleRad(hoverYaw - flightYaw) * settleEase;
    out.rotX = flightPitch * (1 - settleEase) + hoverPitch * settleEase + brakeFlare;
    out.rotZ = -0.22 * speedBell * (1 - settleEase);
    const grow = Math.min(1, Math.max(0, p / 0.68));
    out.scale = 0.12 + 0.88 * (grow * grow * (3 - 2 * grow));
  }
  return out;
}

/**
 * Высота [0.08..1.0] одного объёмного столбика 3D-микшера звуковых волн в углублении пентагона.
 */
export function computeAssistantMixerBarHeight(
  barIndex,
  barCount,
  timeSec,
  speakingEnergy = 0,
  listeningEnergy = 0,
  liveMicLevel = 0
) {
  const count = Math.max(1, barCount);
  const u = count > 1 ? (barIndex / (count - 1)) * 2 - 1 : 0;
  const bell = Math.exp(-u * u * 1.95);
  const t = Number.isFinite(timeSec) ? timeSec : 0;

  const idle = (0.11 + 0.055 * (0.5 + 0.5 * Math.sin(t * 2.5 + barIndex * 0.62))) * (0.55 + 0.45 * bell);

  const sp = Math.min(1, Math.max(0, speakingEnergy));
  const speechCadence = 0.52 + 0.48 * (0.5 + 0.5 * Math.sin(t * 6.4 + 0.35));
  const speechHarmonic = Math.abs(
    Math.sin(t * 10.8 + barIndex * 0.78) * 0.58 +
    Math.sin(t * 17.6 - barIndex * 1.18) * 0.42
  );
  const speechLevel = sp * bell * (0.24 + 0.76 * speechHarmonic * speechCadence);

  const ls = Math.min(1, Math.max(0, listeningEnergy));
  const micAmp = Math.min(1, Math.max(0, liveMicLevel));
  const listenWave = 0.35 + 0.65 * Math.abs(Math.sin(t * 7.4 - Math.abs(u) * 4.2));
  const listenLevel = ls * bell * Math.max(0.24 + 0.52 * listenWave, 0.20 + 0.80 * micAmp * (0.6 + 0.4 * listenWave));

  return Math.min(1, Math.max(0.08, Math.max(idle, speechLevel, listenLevel)));
}

/**
 * Вычисляет локальное направление взгляда глаз помощника на 3D-цель (курсор, клик или этап сцены),
 * переводя мировой вектор цели в локальную систему координат лица (обратный YXZ-поворот).
 * Глаза опережают поворот корпуса, создавая живую вестибуло-окулярную реакцию.
 */
export function computeAssistantEyeGaze({
  assistantPos = null,
  assistantRotX = 0,
  assistantRotY = 0,
  targetWorldPos = null,
  maxOffsetX = 18,
  maxOffsetY = 12,
} = {}, out = { normX: 0, normY: 0, pixelX: 0, pixelY: 0 }) {
  if (
    !assistantPos ||
    !targetWorldPos ||
    !Number.isFinite(targetWorldPos.x) ||
    !Number.isFinite(targetWorldPos.y) ||
    !Number.isFinite(targetWorldPos.z)
  ) {
    out.normX = 0;
    out.normY = 0;
    out.pixelX = 0;
    out.pixelY = 0;
    return out;
  }

  const dx = targetWorldPos.x - (Number.isFinite(assistantPos.x) ? assistantPos.x : 0);
  const dy = targetWorldPos.y - (Number.isFinite(assistantPos.y) ? assistantPos.y : 0);
  const dz = targetWorldPos.z - (Number.isFinite(assistantPos.z) ? assistantPos.z : 0);

  const cosY = Math.cos(assistantRotY);
  const sinY = Math.sin(assistantRotY);
  const lx = dx * cosY - dz * sinY;
  const lz1 = dx * sinY + dz * cosY;

  const cosX = Math.cos(assistantRotX);
  const sinX = Math.sin(assistantRotX);
  const ly = dy * cosX + lz1 * sinX;
  const lz = -dy * sinX + lz1 * cosX;

  const yawLocal = Math.atan2(lx, Math.max(0.35, lz));
  const pitchLocal = Math.atan2(ly, Math.max(0.35, Math.hypot(lx, Math.max(0.12, lz))));

  const normX = Math.max(-1, Math.min(1, yawLocal / 0.72));
  // На canvas визора ось Y направлена вниз, а в 3D +Y вверх — инвертируем знак для естественного взгляда вверх/вниз
  const normY = Math.max(-1, Math.min(1, -pitchLocal / 0.58));

  out.normX = normX;
  out.normY = normY;
  out.pixelX = normX * maxOffsetX;
  out.pixelY = normY * maxOffsetY;
  return out;
}

const BLINK_CYCLE_LEN = 19.6;
// Неравномерные живые интервалы моргания (включая редкое естественное двойное моргание на 9.1 / 9.44 с)
const BLINK_EVENTS = [
  { t: 1.85, dur: 0.17 },
  { t: 5.95, dur: 0.19 },
  { t: 9.10, dur: 0.15 },
  { t: 9.44, dur: 0.17 },
  { t: 13.85, dur: 0.18 },
  { t: 17.40, dur: 0.16 },
];

/**
 * Естественное неритмичное моргание (быстрое закрытие, плавное открытие) + рефлекторное моргание при клике.
 */
export function computeAssistantBlinkOpenness(timeSec, reflexBlink = 0) {
  const t = Number.isFinite(timeSec) ? ((timeSec % BLINK_CYCLE_LEN) + BLINK_CYCLE_LEN) % BLINK_CYCLE_LEN : 0;
  let openness = 1.0;

  for (let i = 0; i < BLINK_EVENTS.length; i++) {
    const ev = BLINK_EVENTS[i];
    const dt = t - ev.t;
    if (dt >= 0 && dt <= ev.dur) {
      const u = dt / ev.dur;
      // Быстрое смыкание (0..0.38) и мягкое раскрытие (0.38..1.0)
      const closeFactor = u < 0.38
        ? Math.sin((u / 0.38) * Math.PI * 0.5)
        : Math.cos(((u - 0.38) / 0.62) * Math.PI * 0.5);
      openness = Math.min(openness, 1.0 - closeFactor * 0.94);
    }
  }

  const r = Math.min(1, Math.max(0, Number.isFinite(reflexBlink) ? reflexBlink : 0));
  if (r > 0.01) {
    const reflexClose = Math.sin(r * Math.PI);
    openness = Math.min(openness, 1.0 - reflexClose * 0.86);
  }
  return Math.max(0.06, Math.min(1.0, openness));
}

export const RETRO_TIMER_SCAN_SECONDS = 7200;     // 02:00:00
export const RETRO_TIMER_FLAGSHIP_SECONDS = 3600; // 01:00:00
export const RETRO_TIMER_WINDUP_SEC = 1.15;

export function formatRetroTimerClock(totalSeconds) {
  const sec = Math.max(0, Math.round(Number.isFinite(totalSeconds) ? totalSeconds : 0));
  const h = Math.floor(sec / 3600);
  const m = Math.floor((sec % 3600) / 60);
  const s = sec % 60;
  const hh = h < 10 ? `0${h}` : `${h}`;
  const mm = m < 10 ? `0${m}` : `${m}`;
  const ss = s < 10 ? `0${s}` : `${s}`;
  return `${hh}:${mm}:${ss}`;
}

/**
 * Блок ретро-таймера слева от платформы плавно выстраивается после заставки LOGO_PRELUDE
 * и завершения стартового облёта INTRO, а в полярном финале мягко убирается.
 */
export function shouldShowRetroTimer(
  hasPlayedStartupIntro,
  stage,
  stageTimer,
  introDuration = STAGE_DURATIONS.intro,
  guideBoardActive = false
) {
  if (guideBoardActive) {
    return false;
  }
  if (
    stage === STAGES.LOGO_PRELUDE ||
    stage === STAGES.BEAM_ASCENT ||
    stage === STAGES.WINDOW_FOCUS ||
    stage === STAGES.WINDOW_RUSH ||
    stage === STAGES.COLLAPSE ||
    stage === STAGES.LOGO_REVEAL
  ) {
    return false;
  }
  if (shouldPlayStartupIntro(hasPlayedStartupIntro, stage)) {
    return (Number.isFinite(stageTimer) ? stageTimer : 0) >= introDuration;
  }
  return true;
}

/**
 * Чистая математика ретро-таймера (0 аллокаций в кадре):
 * - До скана: 02:00:00 (ожидание).
 * - SCAN: ускоренный обратный отсчёт 02:00:00 → 00:00:00 строго пропорционально прогрессу всего скана.
 * - SCAN_PAUSED: быстрый завод 00:00:00 → 01:00:00 за RETRO_TIMER_WINDUP_SEC и удержание 01:00:00.
 * - TRANSFER → ANALYSIS → VERDICT: ускоренный обратный отсчёт 01:00:00 → 00:00:00 до вердикта.
 */
export function computeRetroTimerState({
  stage = STAGES.LOGO_PRELUDE,
  stageTimer = 0,
  pageIndex = 0,
  pageTimer = 0,
  hasPlayedStartupIntro = false,
  introDuration = STAGE_DURATIONS.intro,
  totalPages = CONTRACT_PAGES.length,
  guideBoardActive = false,
} = {}, out = {
  visible: false,
  seconds: RETRO_TIMER_SCAN_SECONDS,
  mode: 'standby',
  active: false,
  colonOn: true,
}) {
  const safeStageTimer = Number.isFinite(stageTimer) ? Math.max(0, stageTimer) : 0;
  const visible = shouldShowRetroTimer(hasPlayedStartupIntro, stage, safeStageTimer, introDuration, guideBoardActive);

  let seconds = RETRO_TIMER_SCAN_SECONDS;
  let mode = 'standby';
  let active = false;
  let colonOn = true;

  if (stage === STAGES.SCAN) {
    const pagesCount = Math.max(1, Math.floor(Number.isFinite(totalPages) ? totalPages : CONTRACT_PAGES.length));
    const clampedPage = Math.min(pagesCount - 1, Math.max(0, Math.floor(Number.isFinite(pageIndex) ? pageIndex : 0)));
    let totalScanDur = 0;
    let elapsedScan = 0;
    for (let i = 0; i < pagesCount; i++) {
      const d = getPageDuration(i);
      totalScanDur += d;
      if (i < clampedPage) {
        elapsedScan += d;
      } else if (i === clampedPage) {
        const curT = Number.isFinite(pageTimer) ? Math.min(d, Math.max(0, pageTimer)) : 0;
        elapsedScan += curT;
      }
    }
    const scanProgress = totalScanDur > 0 ? Math.min(1, Math.max(0, elapsedScan / totalScanDur)) : 1;
    seconds = Math.round(RETRO_TIMER_SCAN_SECONDS * (1 - scanProgress));
    mode = 'scan';
    active = true;
    colonOn = true;
  } else if (stage === STAGES.SCAN_PAUSED) {
    const u = Math.min(1, safeStageTimer / RETRO_TIMER_WINDUP_SEC);
    const ease = 1 - Math.pow(1 - u, 3);
    seconds = Math.round(RETRO_TIMER_FLAGSHIP_SECONDS * ease);
    mode = u < 1 ? 'windup' : 'standby';
    active = u < 1;
    colonOn = true;
  } else if (stage === STAGES.TRANSFER || stage === STAGES.ANALYSIS) {
    const dTransfer = Math.max(0.1, STAGE_DURATIONS.transfer);
    const dAnalysis = Math.max(0.1, STAGE_DURATIONS.analysis);
    const totalFlagshipDur = dTransfer + dAnalysis;
    const elapsed = stage === STAGES.TRANSFER
      ? Math.min(dTransfer, safeStageTimer)
      : dTransfer + Math.min(dAnalysis, safeStageTimer);
    const p = Math.min(1, Math.max(0, elapsed / totalFlagshipDur));
    seconds = Math.round(RETRO_TIMER_FLAGSHIP_SECONDS * (1 - p));
    mode = 'flagship';
    active = true;
    colonOn = true;
  } else if (
    stage === STAGES.VERDICT ||
    stage === STAGES.POWERDOWN ||
    stage === STAGES.BEAM_ASCENT ||
    stage === STAGES.WINDOW_FOCUS ||
    stage === STAGES.WINDOW_RUSH ||
    stage === STAGES.COLLAPSE ||
    stage === STAGES.LOGO_REVEAL
  ) {
    seconds = 0;
    mode = 'verdict';
    active = true;
    colonOn = true;
  }

  out.visible = visible;
  out.seconds = seconds;
  out.mode = mode;
  out.active = active;
  out.colonOn = colonOn;
  return out;
}

// ---------------------------------------------------------------------------
// Доска-путеводитель по SECUDEX: отход камеры на шаг + оптимальный масштаб +
// позиция нависающего сверху ИИ-помощника (0 аллокаций в кадре)
// ---------------------------------------------------------------------------
export const GUIDE_BOARD_PHASES = Object.freeze({
  IDLE: 'idle',
  STEPPING_BACK: 'stepping_back',
  ASSISTANT_ARRIVING: 'assistant_arriving',
  BUILDING: 'building',
  OPEN: 'open',
  CLOSING: 'closing',
  DONE: 'done',
});

export const GUIDE_STEP_BACK_SEC = 1.15;
export const GUIDE_ASSISTANT_ARRIVE_SEC = 0.95;
export const GUIDE_BUILD_SEC = 0.85;
export const GUIDE_RETURN_SEC = 0.90;

export const GUIDE_BOARD_BASE_W = 3.24;
export const GUIDE_BOARD_BASE_H = 4.92;
export const GUIDE_BOARD_VIEW_DIST = 7.8;

/**
 * Возвращает true, пока доска-путеводитель активна (включая шаг камеры назад, прилёт помощника, выстраивание и показ):
 * в это время проекционная панель платформы и правая кнопка ручного вызова помощника не отображаются.
 */
export function isGuideBoardBlockingPlatformUi(phase) {
  return (
    phase === GUIDE_BOARD_PHASES.STEPPING_BACK ||
    phase === GUIDE_BOARD_PHASES.ASSISTANT_ARRIVING ||
    phase === GUIDE_BOARD_PHASES.BUILDING ||
    phase === GUIDE_BOARD_PHASES.OPEN ||
    phase === GUIDE_BOARD_PHASES.CLOSING
  );
}

/**
 * Поза камеры после шага назад от финальной точки стартового облёта платформы.
 */
export function getGuideBoardCameraPose(isMobile = false) {
  return {
    pos: isMobile ? [0, 0.35, 27.6] : [0, 0.35, 22.2],
    look: [0, 2.65, -0.3],
    platformPos: isMobile ? [0, -0.1, 21.8] : [0, -0.1, 16.6],
    platformLook: [0, 2.65, -0.3],
  };
}

/**
 * Вычисляет точную мировую позу и максимально читаемый масштаб 3D доски-путеводителя
 * прямо перед лицом камеры, а также точку зависания ИИ-помощника чуть выше верхнего края доски.
 */
export function computeGuideBoardTransform({
  camPos = { x: 0, y: 0.35, z: 22.2 },
  lookAt = { x: 0, y: 2.35, z: -0.3 },
  fovDeg = 45,
  aspect = 16 / 9,
  isMobile = false,
  distance = GUIDE_BOARD_VIEW_DIST,
  baseWidth = GUIDE_BOARD_BASE_W,
  baseHeight = GUIDE_BOARD_BASE_H,
} = {}, out = {}) {
  const cx = Number.isFinite(camPos?.x) ? camPos.x : 0;
  const cy = Number.isFinite(camPos?.y) ? camPos.y : 0.35;
  const cz = Number.isFinite(camPos?.z) ? camPos.z : (isMobile ? 27.6 : 22.2);
  const lx = Number.isFinite(lookAt?.x) ? lookAt.x : 0;
  const ly = Number.isFinite(lookAt?.y) ? lookAt.y : 2.35;
  const lz = Number.isFinite(lookAt?.z) ? lookAt.z : -0.3;

  let fx = lx - cx;
  let fy = ly - cy;
  let fz = lz - cz;
  const fLen = Math.hypot(fx, fy, fz) || 1;
  fx /= fLen;
  fy /= fLen;
  fz /= fLen;

  // right = normalize(fwd x worldUp(0,1,0)) = (-fz, 0, fx)
  let rx = -fz;
  let ry = 0;
  let rz = fx;
  const rLen = Math.hypot(rx, rz);
  if (rLen > 1e-4) {
    rx /= rLen;
    rz /= rLen;
  } else {
    rx = 1;
    rz = 0;
  }

  // camUp = right x fwd
  let ux = ry * fz - rz * fy;
  let uy = rz * fx - rx * fz;
  let uz = rx * fy - ry * fx;
  const uLen = Math.hypot(ux, uy, uz) || 1;
  ux /= uLen;
  uy /= uLen;
  uz /= uLen;

  const safeFov = Math.min(85, Math.max(20, Number.isFinite(fovDeg) ? fovDeg : 45));
  const safeAspect = Math.min(3.2, Math.max(0.38, Number.isFinite(aspect) ? aspect : (16 / 9)));
  const dist = Math.max(3.5, Number.isFinite(distance) ? distance : GUIDE_BOARD_VIEW_DIST);

  const visH = 2 * dist * Math.tan((safeFov * Math.PI) / 360);
  const visW = visH * safeAspect;

  // Максимально читаемый масштаб с запасом сверху под нависающего ИИ-помощника
  const targetHRatio = isMobile ? 0.65 : 0.68;
  const targetWRatio = isMobile ? 0.88 : 0.82;
  const scale = Math.min(
    (visH * targetHRatio) / Math.max(0.1, baseHeight),
    (visW * targetWRatio) / Math.max(0.1, baseWidth)
  );
  const worldH = baseHeight * scale;
  const worldW = baseWidth * scale;

  // Слегка смещаем центр доски вниз по оси экрана, освобождая верхнюю зону под помощника
  const downOffset = -visH * (isMobile ? 0.082 : 0.088);
  const bx = cx + fx * dist + ux * downOffset;
  const by = cy + fy * dist + uy * downOffset;
  const bz = cz + fz * dist + uz * downOffset;

  // Позиция ИИ-помощника: чуть выше верхнего края и немного ЗА доской, чтобы не перекрывать логотип и надписи
  const assistantScale = Math.max(0.42, Math.min(0.74, (visH * (isMobile ? 0.175 : 0.195)) / 1.55));
  const perchUp = worldH * 0.5 + 0.68 * assistantScale;
  const behindBoardOffset = 0.72;
  const ax = bx + ux * perchUp + fx * behindBoardOffset;
  const ay = by + uy * perchUp + fy * behindBoardOffset;
  const az = bz + uz * perchUp + fz * behindBoardOffset;

  out.boardX = bx;
  out.boardY = by;
  out.boardZ = bz;
  out.scale = scale;
  out.worldW = worldW;
  out.worldH = worldH;
  out.visW = visW;
  out.visH = visH;
  out.fwdX = fx;
  out.fwdY = fy;
  out.fwdZ = fz;
  out.upX = ux;
  out.upY = uy;
  out.upZ = uz;
  out.assistantX = ax;
  out.assistantY = ay;
  out.assistantZ = az;
  out.assistantScale = assistantScale;
  return out;
}

/**
 * Возвращает true, когда техно-столб возврата к доске-путеводителю справа от платформы
 * должен быть виден и доступен для клика:
 * после стартового облёта, пока доска-путеводитель не открыта и сцена не ушла в полярный финал.
 */
export function shouldShowGuideReturnPillar(
  hasPlayedStartupIntro,
  stage,
  stageTimer,
  introDuration = STAGE_DURATIONS.intro,
  guideBoardActive = false
) {
  if (guideBoardActive) return false;
  if (
    stage === STAGES.LOGO_PRELUDE ||
    stage === STAGES.BEAM_ASCENT ||
    stage === STAGES.WINDOW_FOCUS ||
    stage === STAGES.WINDOW_RUSH ||
    stage === STAGES.COLLAPSE ||
    stage === STAGES.LOGO_REVEAL
  ) {
    return false;
  }
  if (stage === STAGES.INTRO) {
    if (shouldPlayStartupIntro(hasPlayedStartupIntro, stage)) {
      return stageTimer >= Math.max(0.5, introDuration - 0.12);
    }
    return true;
  }
  return true;
}

// ---------------------------------------------------------------------------
// Сцена «Финансовая гарантия»: кинематографичный поворот камеры на 90° на месте,
// подлёт помощника в центр сцены, посадка в квадрат и складывание в металлическое
// капсульное зерно (0 аллокаций в кадре).
// ---------------------------------------------------------------------------
export const FINANCIAL_GUARANTEE_PHASES = Object.freeze({
  IDLE: 'idle',
  TURNING: 'turning',
  DESCENDING: 'descending',
  FOLDING: 'folding',
  SEED_REST: 'seed_rest',
  SEED_WARMUP: 'seed_warmup',
  ROOM_TRANSFORM: 'room_transform',
  ROOM_READY: 'room_ready',
});

export const FINANCIAL_GUARANTEE_FLOOR_Y = 0.1 - CUBE_HALF - 0.89;
export const FINANCIAL_TURN_SEC = 1.85;
export const FINANCIAL_FLIGHT_START_SEC = 0.18;
export const FINANCIAL_FLIGHT_END_SEC = 2.45;
export const FINANCIAL_DESCEND_END_SEC = 3.45;
export const FINANCIAL_FOLD_END_SEC = 5.15;
export const FINANCIAL_SEED_WARMUP_SEC = 2.00;
export const FINANCIAL_WARMUP_END_SEC = FINANCIAL_FOLD_END_SEC + FINANCIAL_SEED_WARMUP_SEC;
export const FINANCIAL_ROOM_BUILD_SEC = 3.60;
export const FINANCIAL_ROOM_BUILD_END_SEC = FINANCIAL_WARMUP_END_SEC + FINANCIAL_ROOM_BUILD_SEC;
export const FINANCIAL_FLOOR2_BASE_Y = 7.10;
export const FINANCIAL_LIFT_FLOOR_COUNT = 4;
export const FINANCIAL_LIFT_TOP_Y = 25.6;
export const FINANCIAL_SHAFT_TIER_STEP_Y = FINANCIAL_LIFT_TOP_Y / FINANCIAL_LIFT_FLOOR_COUNT;
export const FINANCIAL_SHAFT_TIER_CENTERS = Object.freeze([
  6.2,
  6.2 + FINANCIAL_SHAFT_TIER_STEP_Y,
  6.2 + FINANCIAL_SHAFT_TIER_STEP_Y * 2,
  FINANCIAL_LIFT_TOP_Y + 1.65,
]);
export const FINANCIAL_LIFT_STOP_OFFSETS = Object.freeze([
  4.50,
  4.50 + FINANCIAL_SHAFT_TIER_STEP_Y,
  4.50 + FINANCIAL_SHAFT_TIER_STEP_Y * 2,
  FINANCIAL_LIFT_TOP_Y,
]);
export const FINANCIAL_SCENARIO2_DWELL_WINDOWS = Object.freeze([
  Object.freeze([2.65, 3.75]),
  Object.freeze([4.75, 5.85]),
  Object.freeze([6.85, 7.95]),
  Object.freeze([9.30, 10.25]),
]);
export const FINANCIAL_SCENARIO1_DOORS_SEC = 1.10;
export const FINANCIAL_SCENARIO1_DURATION_SEC = 3.25;
export const FINANCIAL_SCENARIO2_EXIT_SEC = 1.65;
export const FINANCIAL_SCENARIO2_LIFT_START_SEC = 1.65;
export const FINANCIAL_SCENARIO2_LIFT_SEC = 10.25;
export const FINANCIAL_SCENARIO2_RETRACT_END_SEC = 11.65;
export const FINANCIAL_SCENARIO2_CUT_SEC = 12.35;
export const FINANCIAL_SCENARIO2_DURATION_SEC = 14.40;

function fgClamp01(v) {
  return v <= 0 ? 0 : (v >= 1 ? 1 : v);
}

function fgSmooth(v) {
  const c = fgClamp01(v);
  return c * c * (3 - 2 * c);
}

function fgQuintic(v) {
  const c = fgClamp01(v);
  if (c <= 0) return 0;
  if (c >= 1 - 1e-12) return 1;
  return fgClamp01(c * c * c * (c * (c * 6 - 15) + 10));
}

/**
 * Вычисляет мировой якорь боковой сцены-капсулы строго на ±90° по горизонтали от текущего
 * направления взгляда камеры (камера остаётся на месте!).
 * turnSign = -1 — поворот налево (-90°, «Финансовая гарантия»);
 * turnSign = +1 — поворот направо (+90°, «Участие юриста»).
 */
export function computeFinancialGuaranteeSceneAnchor({
  camPos = { x: 0, y: 0.35, z: 22.2 },
  lookAt = { x: 0, y: 2.65, z: -0.3 },
  floorY = FINANCIAL_GUARANTEE_FLOOR_Y,
  isMobile = false,
  turnSign = -1,
  enableRoomBuild = false,
  startAssistantPos = null,
  startAssistantScale = null,
} = {}, out = {}) {
  const cx = Number.isFinite(camPos?.x) ? camPos.x : 0;
  const cy = Number.isFinite(camPos?.y) ? camPos.y : 0.35;
  const cz = Number.isFinite(camPos?.z) ? camPos.z : (isMobile ? 27.6 : 22.2);

  const lx = Number.isFinite(lookAt?.x) ? lookAt.x : 0;
  const ly = Number.isFinite(lookAt?.y) ? lookAt.y : 2.65;
  const lz = Number.isFinite(lookAt?.z) ? lookAt.z : -0.3;

  let fx = lx - cx;
  let fz = lz - cz;
  const fHoriz = Math.hypot(fx, fz);
  if (fHoriz > 1e-4) {
    fx /= fHoriz;
    fz /= fHoriz;
  } else {
    fx = 0;
    fz = -1;
  }
  const dy0 = ly - cy;
  const pitch0 = Math.atan2(dy0, Math.max(1e-3, fHoriz));

  // Поворот на ровно ±90° вокруг мировой оси Y:
  // right = fwd0 x worldUp = (-fz, 0, fx) для turnSign = +1 (направо),
  // left  = -right         = (fz, 0, -fx) для turnSign = -1 (налево).
  const sign = turnSign < 0 ? -1 : 1;
  const r90x = -fz * sign;
  const r90z = fx * sign;

  const safeFloorY = Number.isFinite(floorY) ? floorY : FINANCIAL_GUARANTEE_FLOOR_Y;
  const roomBuildEnabled = Boolean(enableRoomBuild);
  // Архитектурная дистанция без эффекта «миниатюрности»:
  // весь 1-й этаж, правый блок со щитом SECUDEX и столб «ВЕРНУТЬСЯ НАЗАД» целиком входят в экран 16:9 с запасом справа,
  // а 2-й этаж (FINANCIAL_FLOOR2_BASE_Y = 7.10) до нажатия Сценария 2 остаётся строго выше верхнего среза кадра.
  const stageDist = roomBuildEnabled
    ? (isMobile ? 11.8 : 9.15)
    : (isMobile ? 9.4 : 7.8);

  // Локальная ось +X комнаты (вправо от зрителя): центрируем 1-й этаж + правый столб возврата по оптической оси!
  const right90X = -r90z;
  const right90Z = r90x;
  const centerShiftRight = roomBuildEnabled ? (isMobile ? 1.18 : 1.38) : 0;

  const lookCenterX = cx + r90x * stageDist;
  const lookCenterZ = cz + r90z * stageDist;

  const squareX = lookCenterX - right90X * centerShiftRight;
  const squareY = safeFloorY;
  const squareZ = lookCenterZ - right90Z * centerShiftRight;

  // Итоговая точка взгляда: на архитектурном горизонте 1-го этажа (2-й этаж на y=7.10 полностью выше верхнего края кадра)
  const targetLookY = safeFloorY + (roomBuildEnabled
    ? (isMobile ? 1.24 : 1.32)
    : (isMobile ? 0.68 : 0.56));
  const pitch1 = Math.atan2(targetLookY - cy, stageDist);
  const cosPitch1 = Math.cos(pitch1);
  const sinPitch1 = Math.sin(pitch1);
  const look90X = cx + r90x * cosPitch1 * stageDist;
  const look90Y = cy + sinPitch1 * stageDist;
  const look90Z = cz + r90z * cosPitch1 * stageDist;

  // Ориентация квадрата, техно-комнаты и помощника строго лицом к неподвижной камере
  const facingYaw = Math.atan2(-r90x, -r90z);

  const hoverY = safeFloorY + (roomBuildEnabled
    ? (isMobile ? 2.28 : 2.12)
    : (isMobile ? 1.98 : 1.82));
  const landY = safeFloorY + 0.88;
  const seedY = safeFloorY + 0.34;
  const heroScale = roomBuildEnabled
    ? (isMobile ? 0.98 : 1.04)
    : (isMobile ? 0.78 : 0.84);

  // Точка старта помощника (над доской-путеводителем или его текущая мировая позиция)
  const startX = Number.isFinite(startAssistantPos?.x) ? startAssistantPos.x : (cx + fx * 7.8);
  const startY = Number.isFinite(startAssistantPos?.y) ? startAssistantPos.y : (cy + 2.85);
  const startZ = Number.isFinite(startAssistantPos?.z) ? startAssistantPos.z : (cz + fz * 7.8);
  const startSc = Number.isFinite(startAssistantScale) && startAssistantScale > 0.1 ? startAssistantScale : 0.64;

  // Две контрольные точки плавной дуги Безье в кадре параллельно повороту камеры (углы ~36° и ~80°)
  const c1a = 0.63;
  const c1x = fx * Math.cos(c1a) + r90x * Math.sin(c1a);
  const c1z = fz * Math.cos(c1a) + r90z * Math.sin(c1a);
  const c1Dist = stageDist * 1.16;

  const c2a = 1.40;
  const c2x = fx * Math.cos(c2a) + r90x * Math.sin(c2a);
  const c2z = fz * Math.cos(c2a) + r90z * Math.sin(c2a);
  const c2Dist = stageDist * 1.04;

  out.camPosX = cx;
  out.camPosY = cy;
  out.camPosZ = cz;
  out.fwd0X = fx;
  out.fwd0Z = fz;
  out.fwd90X = r90x;
  out.fwd90Z = r90z;
  out.turnSign = sign;
  out.enableRoomBuild = roomBuildEnabled;
  out.pitch0 = pitch0;
  out.pitch1 = pitch1;
  out.stageDist = stageDist;
  out.facingYaw = facingYaw;

  out.squareX = squareX;
  out.squareY = squareY;
  out.squareZ = squareZ;
  out.look90X = look90X;
  out.look90Y = look90Y;
  out.look90Z = look90Z;

  out.hoverY = hoverY;
  out.landY = landY;
  out.seedY = seedY;
  out.heroScale = heroScale;

  out.startX = startX;
  out.startY = startY;
  out.startZ = startZ;
  out.startScale = startSc;

  out.ctrl1X = cx + c1x * c1Dist;
  out.ctrl1Y = Math.max(startY + 0.25, hoverY + 2.15);
  out.ctrl1Z = cz + c1z * c1Dist;

  out.ctrl2X = cx + c2x * c2Dist;
  out.ctrl2Y = hoverY + 1.12;
  out.ctrl2Z = cz + c2z * c2Dist;

  return out;
}

/**
 * Рассчитывает непрерывное состояние кинематографичной сцены «Финансовая гарантия»
 * на момент времени elapsedSec >= 0 (0 аллокаций).
 */
export function computeFinancialGuaranteeState(elapsedSec, anchor, out = {}) {
  const t = Math.max(0, Number.isFinite(elapsedSec) ? elapsedSec : 0);

  // 1. Кинематографичный поворот камеры на 90° строго на месте (camPos не сдвигается ни на миллиметр!)
  const turnT = fgClamp01(t / FINANCIAL_TURN_SEC);
  const turnEase = fgQuintic(turnT);
  const theta = Math.PI * 0.5 * turnEase;
  const cosT = Math.cos(theta);
  const sinT = Math.sin(theta);

  const dirX = anchor.fwd0X * cosT + anchor.fwd90X * sinT;
  const dirZ = anchor.fwd0Z * cosT + anchor.fwd90Z * sinT;
  const pitch = anchor.pitch0 + (anchor.pitch1 - anchor.pitch0) * turnEase;
  const cosP = Math.cos(pitch);
  const sinP = Math.sin(pitch);

  const lookX = anchor.camPosX + dirX * cosP * anchor.stageDist;
  const lookY = anchor.camPosY + sinP * anchor.stageDist;
  const lookZ = anchor.camPosZ + dirZ * cosP * anchor.stageDist;
  const sign = (anchor.turnSign ?? -1) < 0 ? -1 : 1;
  // Деликатный кинематографичный микро-крен горизонта в пике разворота (ровно 0 в начале и конце)
  const bankRoll = -sign * Math.sin(Math.PI * turnEase) * 0.026;

  // 2. Проявление посадочного квадрата, импульс касания и фиксация угловых захватов
  const squareReveal = fgSmooth((t - 0.42) / 1.15);
  const touchdownRaw = fgClamp01((t - 3.28) / 0.85);
  const touchdownPulse = touchdownRaw > 0 && touchdownRaw < 1
    ? Math.sin(touchdownRaw * Math.PI) * (1 - touchdownRaw * 0.35)
    : 0;
  const squareLock = fgSmooth((t - 4.45) / 0.70);

  // 3. Полёт помощника в центр сцены -> вертикальная посадка в квадрат -> механическое складывание
  const flightT = fgClamp01((t - FINANCIAL_FLIGHT_START_SEC) / (FINANCIAL_FLIGHT_END_SEC - FINANCIAL_FLIGHT_START_SEC));
  const flightEase = fgQuintic(flightT);

  const descendT = fgClamp01((t - FINANCIAL_FLIGHT_END_SEC) / (FINANCIAL_DESCEND_END_SEC - FINANCIAL_FLIGHT_END_SEC));
  const descendEase = fgQuintic(descendT);

  const foldT = fgClamp01((t - FINANCIAL_DESCEND_END_SEC) / (FINANCIAL_FOLD_END_SEC - FINANCIAL_DESCEND_END_SEC));
  const retractEase = fgSmooth(foldT / 0.58);

  let ax;
  let ay;
  let az;
  let aScale;
  let aRotX = 0;
  let aRotY = anchor.facingYaw;
  let aRotZ = 0;
  let thrusterPower = 0.25;

  if (t < FINANCIAL_FLIGHT_END_SEC) {
    // Кубическая дуга Безье из точки над доской прямо в центр новой сцены над квадратом
    const u = flightEase;
    const inv = 1 - u;
    const inv2 = inv * inv;
    const u2 = u * u;
    ax = inv2 * inv * anchor.startX
      + 3 * inv2 * u * anchor.ctrl1X
      + 3 * inv * u2 * anchor.ctrl2X
      + u2 * u * anchor.squareX;
    ay = inv2 * inv * anchor.startY
      + 3 * inv2 * u * anchor.ctrl1Y
      + 3 * inv * u2 * anchor.ctrl2Y
      + u2 * u * anchor.hoverY;
    az = inv2 * inv * anchor.startZ
      + 3 * inv2 * u * anchor.ctrl1Z
      + 3 * inv * u2 * anchor.ctrl2Z
      + u2 * u * anchor.squareZ;

    aScale = anchor.startScale + (anchor.heroScale - anchor.startScale) * fgSmooth(flightT);

    // Плавный доворот корпуса в сторону камеры + авиационный крен в вираже
    const startYaw = Math.atan2(-anchor.fwd0X, -anchor.fwd0Z);
    let dYaw = anchor.facingYaw - startYaw;
    while (dYaw > Math.PI) dYaw -= Math.PI * 2;
    while (dYaw < -Math.PI) dYaw += Math.PI * 2;
    const yawEase = fgSmooth(Math.min(1, flightT * 1.12));
    aRotY = startYaw + dYaw * yawEase;

    const arcEnergy = Math.sin(flightT * Math.PI);
    aRotZ = -sign * arcEnergy * 0.22;
    aRotX = 0.14 * arcEnergy;
    thrusterPower = 0.35 + arcEnergy * 0.75;
  } else if (t < FINANCIAL_DESCEND_END_SEC) {
    // Плавная вертикальная посадка точно в центр квадрата
    ax = anchor.squareX;
    ay = anchor.hoverY + (anchor.landY - anchor.hoverY) * descendEase;
    az = anchor.squareZ;
    aScale = anchor.heroScale;

    // Небольшой «кивок» торможения при зависании и плавное выравнивание в момент касания
    aRotX = Math.sin(descendT * Math.PI) * 0.08;
    aRotY = anchor.facingYaw;
    aRotZ = 0;
    thrusterPower = 0.26 * (1 - descendEase * 0.72);
  } else {
    // Складывание внутрь металлического капсульного зерна в центре гнезда квадрата
    ax = anchor.squareX;
    ay = anchor.landY + (anchor.seedY - anchor.landY) * retractEase;
    az = anchor.squareZ;
    aScale = anchor.heroScale * (1 - retractEase * 0.84);
    aRotX = retractEase * 0.22;
    aRotY = anchor.facingYaw + sign * retractEase * (Math.PI * 0.5);
    aRotZ = 0;
    thrusterPower = 0.08 * (1 - retractEase);
  }

  // Закрытие глаз визора при посадке и перед складыванием
  const visorClose = fgSmooth((t - 3.12) / 0.68);

  // Артикуляция металлического капсульного зерна (4 изогнутых лепестка, 2 торцевые крышки, стопорное кольцо)
  const seedReveal = fgSmooth((foldT - 0.14) / 0.26);
  let petalClose = fgQuintic((foldT - 0.24) / 0.64);
  let capLock = fgQuintic((foldT - 0.54) / 0.38);
  let ringLock = fgQuintic((foldT - 0.76) / 0.24);
  const seamFlashA = Math.exp(-Math.pow((foldT - 0.56) / 0.12, 2));
  const seamFlashB = Math.exp(-Math.pow((foldT - 0.93) / 0.06, 2)) * 0.72;
  let seamFlash = foldT > 0.15 && foldT < 1.0 ? Math.min(1, seamFlashA + seamFlashB) : 0;

  // 4. Прогрев капсулы (ровно 2 секунды при полностью статичной камере) -> трансформация в 1-й этаж техно-комнаты
  const enableRoomBuild = Boolean(anchor.enableRoomBuild);
  const warmupProgress = enableRoomBuild
    ? fgClamp01((t - FINANCIAL_FOLD_END_SEC) / FINANCIAL_SEED_WARMUP_SEC)
    : 0;
  const warmupEase = fgSmooth(warmupProgress);
  const roomBuildProgress = enableRoomBuild
    ? fgClamp01((t - FINANCIAL_WARMUP_END_SEC) / FINANCIAL_ROOM_BUILD_SEC)
    : 0;

  let seedFade = 1;
  let squareFade = 1;
  let seedUnfold = 0;
  let blueprintReveal = 0;
  let centralBuild = 0;
  let liftBuild = 0;
  let rearBuild = 0;
  let rightBuild = 0;
  let shieldReveal = 0;
  let liftThrust = 0;
  let roomVisible = false;

  if (enableRoomBuild) {
    // Нарастающий световой импульс прогрева внутри швов капсулы на излёте 2-секундной паузы
    if (warmupProgress > 0 && roomBuildProgress <= 0) {
      const chargeRamp = fgSmooth((warmupProgress - 0.12) / 0.88);
      const chargeRipple = 0.5 + 0.5 * Math.sin(warmupProgress * Math.PI * 5.0);
      seamFlash = Math.max(seamFlash, chargeRamp * (0.32 + 0.28 * chargeRipple));
    }

    if (roomBuildProgress > 0) {
      // Капсула расщёлкивает замок, раздвигает 4 титановых лепестка и вплавляется в фундамент лифтовой шахты
      const ringUnlock = fgQuintic(roomBuildProgress / 0.13);
      const capUnlock = fgQuintic((roomBuildProgress - 0.03) / 0.16);
      const petalOpen = fgQuintic((roomBuildProgress - 0.05) / 0.20);
      ringLock = Math.max(0, ringLock * (1 - ringUnlock));
      capLock = Math.max(0, capLock * (1 - capUnlock));
      petalClose = Math.max(0, petalClose * (1 - petalOpen));
      seedUnfold = petalOpen;

      const unfoldBurst = Math.exp(-Math.pow((roomBuildProgress - 0.11) / 0.075, 2));
      seamFlash = Math.min(1, Math.max(seamFlash, unfoldBurst * 0.95));

      seedFade = 1 - fgSmooth((roomBuildProgress - 0.14) / 0.17);
      squareFade = 1 - fgSmooth((roomBuildProgress - 0.10) / 0.28);
    }

    // Проекция силового контура 1-го этажа на пол во второй половине 2-сек прогрева -> плавное затухание при сборке
    const bpIn = fgSmooth((warmupProgress - 0.18) / 0.78);
    const bpOut = 1 - fgSmooth((roomBuildProgress - 0.42) / 0.36);
    blueprintReveal = bpIn * bpOut;

    // Пошаговая архитектурная сборка модулей 1-го этажа:
    // 1) центральная шахта техно-лифта -> 2) кабина лифта -> 3) задний блок -> 4) правый блок -> 5) 3D-щит SECUDEX + тяга лифта
    centralBuild = fgQuintic((roomBuildProgress - 0.04) / 0.44);
    liftBuild = fgQuintic((roomBuildProgress - 0.22) / 0.42);
    rearBuild = fgQuintic((roomBuildProgress - 0.34) / 0.42);
    rightBuild = fgQuintic((roomBuildProgress - 0.46) / 0.42);
    shieldReveal = fgQuintic((roomBuildProgress - 0.66) / 0.34);
    liftThrust = fgSmooth((roomBuildProgress - 0.58) / 0.40);
    roomVisible = blueprintReveal > 0.004 || roomBuildProgress > 0.001;
  }

  let phase = FINANCIAL_GUARANTEE_PHASES.TURNING;
  if (enableRoomBuild) {
    if (t >= FINANCIAL_ROOM_BUILD_END_SEC) {
      phase = FINANCIAL_GUARANTEE_PHASES.ROOM_READY;
    } else if (t >= FINANCIAL_WARMUP_END_SEC) {
      phase = FINANCIAL_GUARANTEE_PHASES.ROOM_TRANSFORM;
    } else if (t >= FINANCIAL_FOLD_END_SEC) {
      phase = FINANCIAL_GUARANTEE_PHASES.SEED_WARMUP;
    } else if (t >= FINANCIAL_DESCEND_END_SEC) {
      phase = FINANCIAL_GUARANTEE_PHASES.FOLDING;
    } else if (t >= FINANCIAL_TURN_SEC) {
      phase = FINANCIAL_GUARANTEE_PHASES.DESCENDING;
    }
  } else if (t >= FINANCIAL_FOLD_END_SEC) {
    phase = FINANCIAL_GUARANTEE_PHASES.SEED_REST;
  } else if (t >= FINANCIAL_DESCEND_END_SEC) {
    phase = FINANCIAL_GUARANTEE_PHASES.FOLDING;
  } else if (t >= FINANCIAL_TURN_SEC) {
    phase = FINANCIAL_GUARANTEE_PHASES.DESCENDING;
  }

  out.phase = phase;
  out.turnProgress = turnT;
  out.turnEase = turnEase;
  out.camX = anchor.camPosX;
  out.camY = anchor.camPosY;
  out.camZ = anchor.camPosZ;
  out.lookX = lookX;
  out.lookY = lookY;
  out.lookZ = lookZ;
  out.bankRoll = bankRoll;

  out.squareReveal = squareReveal * squareFade;
  out.touchdownPulse = touchdownPulse;
  out.touchdownWave = touchdownRaw;
  out.squareLock = squareLock;

  out.flightProgress = flightT;
  out.descendProgress = descendT;
  out.foldProgress = foldT;
  out.retractProgress = retractEase;
  out.visorClose = visorClose;

  out.assistantX = ax;
  out.assistantY = ay;
  out.assistantZ = az;
  out.assistantScale = aScale;
  out.assistantRotX = aRotX;
  out.assistantRotY = aRotY;
  out.assistantRotZ = aRotZ;
  out.thrusterPower = thrusterPower;
  out.assistantVisible = foldT < 0.62;

  out.seedVisible = foldT > 0.14 && seedFade > 0.01;
  out.seedReveal = seedReveal * seedFade;
  out.seedFade = seedFade;
  out.seedUnfold = seedUnfold;
  out.petalClose = petalClose;
  out.capLock = capLock;
  out.ringLock = ringLock;
  out.seamFlash = seamFlash;

  out.enableRoomBuild = enableRoomBuild;
  out.warmupProgress = warmupProgress;
  out.warmupEase = warmupEase;
  out.roomBuildProgress = roomBuildProgress;
  out.blueprintReveal = blueprintReveal;
  out.centralBuild = centralBuild;
  out.liftBuild = liftBuild;
  out.rearBuild = rearBuild;
  out.rightBuild = rightBuild;
  out.shieldReveal = shieldReveal;
  out.liftThrust = liftThrust;
  out.roomVisible = roomVisible;

  return out;
}

/**
 * Преобразует локальную точку (lx, ly, lz) внутри комнаты «Финансовая гарантия»
 * в мировые координаты относительно якоря anchor (0 аллокаций).
 * Локальный +Z смотрит на камеру (-fwd90), локальный +X направлен вправо (-fwd90Z, +fwd90X).
 */
function financialLocalToWorld(anchor, lx, ly, lz, out, keyPrefix) {
  const fx = Number.isFinite(anchor?.fwd90X) ? anchor.fwd90X : -1;
  const fz = Number.isFinite(anchor?.fwd90Z) ? anchor.fwd90Z : 0;
  const rightX = -fz;
  const rightZ = fx;
  const baseX = Number.isFinite(anchor?.squareX) ? anchor.squareX : 0;
  const baseY = Number.isFinite(anchor?.squareY) ? anchor.squareY : FINANCIAL_GUARANTEE_FLOOR_Y;
  const baseZ = Number.isFinite(anchor?.squareZ) ? anchor.squareZ : 0;

  out[`${keyPrefix}X`] = baseX + rightX * lx - fx * lz;
  out[`${keyPrefix}Y`] = baseY + ly;
  out[`${keyPrefix}Z`] = baseZ + rightZ * lx - fz * lz;
}

/**
 * Рассчитывает непрерывное состояние Сценария 1 на 1-м этаже «Финансовой гарантии» (0 аллокаций):
 * - rearDoorsOpen (0..1, 0.0–1.1 с): разъезд задних лифтовых створок влево/вправо;
 * - shieldWallAdvance (0..1, 0.4–2.5 с): выезд задней стены правого блока со щитом «S» вперёд;
 * - contractBoomExtend (0..1, 0.5–2.6 с): выезд горизонтального штатива-пюпитра с договором в центр;
 * - shieldVioletGlow (0 → пик ~1.38 → стационарные 1.0): ровно один импульс активации, затем ровное фиолетовое свечение.
 */
export function computeFinancialScenario1State(elapsedSec, active = false, out = {}) {
  if (!active) {
    out.active = false;
    out.elapsed = 0;
    out.rearDoorsOpen = 0;
    out.contractBoomExtend = 0;
    out.riskOverlayAlpha = 0;
    out.shieldWallAdvance = 0;
    out.shieldVioletGlow = 0;
    out.shieldPulsePeak = 0;
    out.cameraFocusProgress = 0;
    out.settled = false;
    return out;
  }

  const t = Math.max(0, Number.isFinite(elapsedSec) ? elapsedSec : 0);
  const rearDoorsOpen = fgQuintic(t / FINANCIAL_SCENARIO1_DOORS_SEC);
  const shieldWallAdvance = fgQuintic((t - 0.40) / 2.10);
  const contractBoomExtend = fgQuintic((t - 0.50) / 2.10);
  const riskOverlayAlpha = fgSmooth((t - 1.15) / 0.75);

  // Одиночный импульс-вспышка при фиксации стены со щитом «S» на переднем рубеже,
  // затем стабильное постоянное свечение 1.0 без бесконечного мигания.
  const baseGlow = fgSmooth((t - 1.50) / 0.88);
  const pulseBell = t > 2.00 && t < FINANCIAL_SCENARIO1_DURATION_SEC
    ? Math.exp(-Math.pow((t - 2.55) / 0.22, 2)) * (1 - fgSmooth((t - 2.95) / 0.30))
    : 0;
  const shieldPulsePeak = pulseBell * 0.38;
  const shieldVioletGlow = baseGlow + shieldPulsePeak;
  const cameraFocusProgress = fgQuintic(t / 1.85);

  out.active = true;
  out.elapsed = t;
  out.rearDoorsOpen = rearDoorsOpen;
  out.contractBoomExtend = contractBoomExtend;
  out.riskOverlayAlpha = riskOverlayAlpha;
  out.shieldWallAdvance = shieldWallAdvance;
  out.shieldVioletGlow = shieldVioletGlow;
  out.shieldPulsePeak = shieldPulsePeak;
  out.cameraFocusProgress = cameraFocusProgress;
  out.settled = t >= FINANCIAL_SCENARIO1_DURATION_SEC;

  return out;
}

/**
 * Рассчитывает позу камеры для крупного читаемого плана Сценария 1 на 1-м этаже:
 * одновременно в кадре крупно читается выехавший договор в центре и передняя стена со щитом «S» справа.
 */
export function computeFinancialScenario1CameraPose(anchor, progress = 1, isMobile = false, out = {}) {
  const p = fgQuintic(progress);
  const startCamX = Number.isFinite(anchor?.camPosX) ? anchor.camPosX : 0;
  const startCamY = Number.isFinite(anchor?.camPosY) ? anchor.camPosY : 0.35;
  const startCamZ = Number.isFinite(anchor?.camPosZ) ? anchor.camPosZ : 22.2;
  const startLookX = Number.isFinite(anchor?.look90X) ? anchor.look90X : 0;
  const startLookY = Number.isFinite(anchor?.look90Y) ? anchor.look90Y : 0;
  const startLookZ = Number.isFinite(anchor?.look90Z) ? anchor.look90Z : 0;

  // Целевые локальные координаты камеры и взгляда на 1-м этаже:
  // крупный читаемый план договора в центре + видимый оригинальный 3D-щит «S» справа
  const localCamX = isMobile ? 0.56 : 0.64;
  const localCamY = isMobile ? 2.02 : 1.88;
  const localCamZ = isMobile ? 6.85 : 4.75;

  const localLookX = isMobile ? 0.62 : 0.72;
  const localLookY = 1.76;
  const localLookZ = 0.82;

  financialLocalToWorld(anchor, localCamX, localCamY, localCamZ, out, 'targetCam');
  financialLocalToWorld(anchor, localLookX, localLookY, localLookZ, out, 'targetLook');

  out.camX = startCamX + (out.targetCamX - startCamX) * p;
  out.camY = startCamY + (out.targetCamY - startCamY) * p;
  out.camZ = startCamZ + (out.targetCamZ - startCamZ) * p;
  out.lookX = startLookX + (out.targetLookX - startLookX) * p;
  out.lookY = startLookY + (out.targetLookY - startLookY) * p;
  out.lookZ = startLookZ + (out.targetLookZ - startLookZ) * p;
  out.progress = p;
  return out;
}

/**
 * Рассчитывает непрерывное состояние Сценария 2 («Заседание суда») с вертикальным пролётом
 * сквозь 4 разных этажа-среды, боковым платиновым отчётом SECUDEX, фиксацией 3 из 4 рисков,
 * нетронутым 4-м риском, закрытием створок и кинематографичным затуханием в Зал суда (0 аллокаций).
 */
export function computeFinancialScenario2State(elapsedSec, active = false, out = {}) {
  if (!active) {
    out.active = false;
    out.elapsed = 0;
    out.doorsOpen = 0;
    out.contractExtend = 0;
    out.riskOverlayAlpha = 0;
    out.beamFadeOut = 0;
    out.liftAscend = 0;
    out.liftWorldOffsetY = 0;
    out.activeShaftTier = 0;
    out.sideReportReveal = 0;
    out.riskFixed0 = 0;
    out.riskFixed1 = 0;
    out.riskFixed2 = 0;
    out.riskFixed3 = 0;
    out.riskTransferPulse = 0;
    out.riskTransferIndex = -1;
    out.scanBarProgress = 0;
    out.scanBarRiskIndex = -1;
    out.topDoorsClose = 0;
    out.cinematicDarkness = 0;
    out.lightScale = 1;
    out.inCourtroom = false;
    out.inLiftShaft = false;
    out.cameraAscend = 0;
    out.courtRingGlow = 0;
    out.lecternFocus = 0;
    out.gavelStrike = 0;
    out.scalesBalance = 0;
    out.scalesGlow = 0;
    out.scalesPulsePeak = 0;
    out.courtMissedRiskGlow = 0;
    out.settled = false;
    return out;
  }

  const t = Math.max(0, Number.isFinite(elapsedSec) ? elapsedSec : 0);

  // Фаза 0 (0.00–1.65 с): плавный выезд договора на 1-м этаже с красными рамками 4 рисков + исчезновение балки
  const doorsOpen = fgQuintic(t / 0.85);
  const extendIn = fgQuintic((t - 0.28) / 1.02);
  const retractOut = fgQuintic((t - 10.12) / 0.96);
  const contractExtend = fgClamp01(extendIn * (1 - retractOut));
  const riskOverlayAlpha = fgSmooth((t - 0.72) / 0.65) * (1 - fgSmooth((t - 10.72) / 0.42));
  const beamFadeOut = fgSmooth((t - 1.35) / 0.68);

  // Фаза 1 (1.65–10.25 с): ступенчатый подъём с чистыми остановками (dwell, скорость = 0) в центре каждой из 4 камер шахты
  // Координаты остановок и окна dwell вынесены в общие константы FINANCIAL_LIFT_STOP_OFFSETS и FINANCIAL_SCENARIO2_DWELL_WINDOWS
  const [T1_Y, T2_Y, T3_Y, T4_Y] = FINANCIAL_LIFT_STOP_OFFSETS;
  const [[D1_START, D1_END], [D2_START, D2_END], [D3_START, D3_END], [D4_START]] = FINANCIAL_SCENARIO2_DWELL_WINDOWS;
  let liftWorldOffsetY = 0;
  if (t <= FINANCIAL_SCENARIO2_LIFT_START_SEC) {
    liftWorldOffsetY = 0;
  } else if (t < D1_START) {
    liftWorldOffsetY = T1_Y * fgQuintic((t - FINANCIAL_SCENARIO2_LIFT_START_SEC) / (D1_START - FINANCIAL_SCENARIO2_LIFT_START_SEC));
  } else if (t <= D1_END) {
    liftWorldOffsetY = T1_Y;
  } else if (t < D2_START) {
    liftWorldOffsetY = T1_Y + (T2_Y - T1_Y) * fgQuintic((t - D1_END) / (D2_START - D1_END));
  } else if (t <= D2_END) {
    liftWorldOffsetY = T2_Y;
  } else if (t < D3_START) {
    liftWorldOffsetY = T2_Y + (T3_Y - T2_Y) * fgQuintic((t - D2_END) / (D3_START - D2_END));
  } else if (t <= D3_END) {
    liftWorldOffsetY = T3_Y;
  } else if (t < D4_START) {
    liftWorldOffsetY = T3_Y + (T4_Y - T3_Y) * fgQuintic((t - D3_END) / (D4_START - D3_END));
  } else {
    liftWorldOffsetY = T4_Y;
  }
  const liftAscendClamped = fgClamp01(liftWorldOffsetY / Math.max(0.01, FINANCIAL_LIFT_TOP_Y));

  let activeShaftTier = 0;
  if (t >= FINANCIAL_SCENARIO2_LIFT_START_SEC && t < FINANCIAL_SCENARIO2_CUT_SEC) {
    if (t < 4.10) activeShaftTier = 1;
    else if (t < 6.20) activeShaftTier = 2;
    else if (t < 8.30) activeShaftTier = 3;
    else activeShaftTier = 4;
  }

  // Боковая консоль с платиновым отчётом SECUDEX (плавный механический выезд из палубы без рывков и поп-ина)
  const reportIn = fgQuintic((t - 1.48) / 0.95);
  const reportOut = fgQuintic((t - 10.02) / 0.98);
  const sideReportReveal = fgClamp01(reportIn * (1 - reportOut));

  // Фиксация первых 3 рисков в платиновый отчёт на остановках этажей 1–3; 4-й риск остаётся НЕТРОНУТЫМ (0)!
  const riskFixed0 = fgSmooth((t - 2.75) / 0.85);
  const riskFixed1 = fgSmooth((t - 4.85) / 0.85);
  const riskFixed2 = fgSmooth((t - 6.95) / 0.85);
  const riskFixed3 = 0; // Последний риск на 4-м этаже не исправлен, не пересканирован и не передан в отчёт!

  // Полоса сканирования проходит по активному пункту риска 0, 1, 2 (на 4-м этаже НЕ проходит!)
  let scanBarProgress = 0;
  let scanBarRiskIndex = -1;
  if (t >= 2.45 && t <= 3.35) {
    scanBarProgress = fgClamp01((t - 2.45) / 0.90);
    scanBarRiskIndex = 0;
  } else if (t >= 4.55 && t <= 5.45) {
    scanBarProgress = fgClamp01((t - 4.55) / 0.90);
    scanBarRiskIndex = 1;
  } else if (t >= 6.65 && t <= 7.55) {
    scanBarProgress = fgClamp01((t - 6.65) / 0.90);
    scanBarRiskIndex = 2;
  }

  const pulse0 = t > 2.55 && t < 3.85 ? Math.exp(-Math.pow((t - 3.20) / 0.28, 2)) : 0;
  const pulse1 = t > 4.65 && t < 5.95 ? Math.exp(-Math.pow((t - 5.30) / 0.28, 2)) : 0;
  const pulse2 = t > 6.75 && t < 8.05 ? Math.exp(-Math.pow((t - 7.40) / 0.28, 2)) : 0;
  let riskTransferPulse = 0;
  let riskTransferIndex = -1;
  if (pulse0 >= pulse1 && pulse0 >= pulse2 && pulse0 > 0.02) {
    riskTransferPulse = pulse0;
    riskTransferIndex = 0;
  } else if (pulse1 >= pulse0 && pulse1 >= pulse2 && pulse1 > 0.02) {
    riskTransferPulse = pulse1;
    riskTransferIndex = 1;
  } else if (pulse2 > 0.02) {
    riskTransferPulse = pulse2;
    riskTransferIndex = 2;
  }

  // Фаза 2 (10.25–11.65 с): остановка платформы, уезд договора внутрь шлюза и герметичное смыкание бронестворок
  const topDoorsClose = fgQuintic((t - 10.80) / 0.85);

  // Фаза 3–4 (11.35–13.50 с): плавное кинематографичное затухание света → смена на Зал суда → проявление света
  const fadeOut = fgSmooth((t - 11.35) / 0.90);
  const fadeIn = fgSmooth((t - 12.55) / 0.95);
  const cinematicDarkness = fgClamp01(fadeOut * (1 - fadeIn));
  const lightScale = Math.max(0.04, 1 - cinematicDarkness * 0.96);

  const inCourtroom = t >= FINANCIAL_SCENARIO2_CUT_SEC;
  const inLiftShaft = !inCourtroom;
  const cameraAscend = inCourtroom ? 1 : liftAscendClamped * 0.88;

  // Зал суда (проявление после затухания, 12.55–14.40 с)
  const courtRingGlow = inCourtroom ? fgSmooth((t - 12.55) / 0.95) : 0;
  const lecternFocus = inCourtroom ? fgSmooth((t - 12.60) / 0.90) : 0;
  const courtMissedRiskGlow = inCourtroom ? fgSmooth((t - 12.65) / 0.75) : 0;

  const gavelBase = inCourtroom ? fgSmooth((t - 12.85) / 0.75) : 0;
  const gavelBell = t > 13.05 && t < 14.20
    ? Math.exp(-Math.pow((t - 13.55) / 0.22, 2)) * 0.28
    : 0;
  const gavelStrike = Math.min(1.25, gavelBase * 0.86 + gavelBell);

  const scalesBalance = inCourtroom ? fgQuintic((t - 12.80) / 1.15) : 0;
  const scalesBaseGlow = inCourtroom ? fgSmooth((t - 12.85) / 0.85) : 0;
  const scalesBell = t > 13.15 && t < FINANCIAL_SCENARIO2_DURATION_SEC
    ? Math.exp(-Math.pow((t - 13.75) / 0.22, 2)) * (1 - fgSmooth((t - 14.05) / 0.32))
    : 0;
  const scalesPulsePeak = scalesBell * 0.36;
  const scalesGlow = scalesBaseGlow + scalesPulsePeak;

  out.active = true;
  out.elapsed = t;
  out.doorsOpen = doorsOpen;
  out.contractExtend = contractExtend;
  out.riskOverlayAlpha = riskOverlayAlpha;
  out.beamFadeOut = beamFadeOut;
  out.liftAscend = liftAscendClamped;
  out.liftWorldOffsetY = liftWorldOffsetY;
  out.activeShaftTier = activeShaftTier;
  out.sideReportReveal = sideReportReveal;
  out.riskFixed0 = riskFixed0;
  out.riskFixed1 = riskFixed1;
  out.riskFixed2 = riskFixed2;
  out.riskFixed3 = riskFixed3;
  out.riskTransferPulse = riskTransferPulse;
  out.riskTransferIndex = riskTransferIndex;
  out.scanBarProgress = scanBarProgress;
  out.scanBarRiskIndex = scanBarRiskIndex;
  out.topDoorsClose = topDoorsClose;
  out.cinematicDarkness = cinematicDarkness;
  out.lightScale = lightScale;
  out.inCourtroom = inCourtroom;
  out.inLiftShaft = inLiftShaft;
  out.cameraAscend = cameraAscend;
  out.courtRingGlow = courtRingGlow;
  out.lecternFocus = lecternFocus;
  out.gavelStrike = gavelStrike;
  out.scalesBalance = scalesBalance;
  out.scalesGlow = scalesGlow;
  out.scalesPulsePeak = scalesPulsePeak;
  out.courtMissedRiskGlow = courtMissedRiskGlow;
  out.settled = t >= FINANCIAL_SCENARIO2_DURATION_SEC;

  return out;
}

/**
 * Рассчитывает кинематографичную позу камеры Сценария 2:
 * - если передан объект scenario2State в фазе лифта (inLiftShaft): синхронно сопровождает
 *   едущий вверх договор и боковую консоль с платиновым отчётом SECUDEX сквозь 4 этажа;
 * - после затухания (inCourtroom) или при передаче числа progress=1: ставит камеру в Зал суда 2-го этажа.
 */
export function computeFinancialScenario2CameraPose(anchor, stateOrProgress = 1, isMobile = false, out = {}) {
  const isStateObj = stateOrProgress && typeof stateOrProgress === 'object';

  if (isStateObj && stateOrProgress.inLiftShaft) {
    const liftY = Number.isFinite(stateOrProgress.liftWorldOffsetY) ? stateOrProgress.liftWorldOffsetY : 0;
    const focusT = fgQuintic((stateOrProgress.elapsed || 0) / 1.45);
    const reportShift = (stateOrProgress.sideReportReveal || 0) * (isMobile ? 0.36 : 0.40);

    const startCamX = Number.isFinite(anchor?.camPosX) ? anchor.camPosX : 0;
    const startCamY = Number.isFinite(anchor?.camPosY) ? anchor.camPosY : 0.35;
    const startCamZ = Number.isFinite(anchor?.camPosZ) ? anchor.camPosZ : 22.2;
    const startLookX = Number.isFinite(anchor?.look90X) ? anchor.look90X : 0;
    const startLookY = Number.isFinite(anchor?.look90Y) ? anchor.look90Y : 0;
    const startLookZ = Number.isFinite(anchor?.look90Z) ? anchor.look90Z : 0;

    const localCamX = reportShift;
    const localCamY = liftY + (isMobile ? 2.02 : 1.86);
    const localCamZ = isMobile ? 6.85 : 5.05;

    const localLookX = reportShift * 0.94;
    const localLookY = liftY + 1.72;
    const localLookZ = 0.05;

    financialLocalToWorld(anchor, localCamX, localCamY, localCamZ, out, 'targetCam');
    financialLocalToWorld(anchor, localLookX, localLookY, localLookZ, out, 'targetLook');

    out.camX = startCamX + (out.targetCamX - startCamX) * focusT;
    out.camY = startCamY + (out.targetCamY - startCamY) * focusT;
    out.camZ = startCamZ + (out.targetCamZ - startCamZ) * focusT;
    out.lookX = startLookX + (out.targetLookX - startLookX) * focusT;
    out.lookY = startLookY + (out.targetLookY - startLookY) * focusT;
    out.lookZ = startLookZ + (out.targetLookZ - startLookZ) * focusT;
    out.floor = 1;
    out.progress = stateOrProgress.liftAscend || 0;
    return out;
  }

  const rawProgress = isStateObj ? (stateOrProgress.inCourtroom ? 1 : (stateOrProgress.cameraAscend || 0)) : stateOrProgress;
  const p = fgQuintic(rawProgress);
  const startCamX = Number.isFinite(anchor?.camPosX) ? anchor.camPosX : 0;
  const startCamY = Number.isFinite(anchor?.camPosY) ? anchor.camPosY : 0.35;
  const startCamZ = Number.isFinite(anchor?.camPosZ) ? anchor.camPosZ : 22.2;
  const startLookX = Number.isFinite(anchor?.look90X) ? anchor.look90X : 0;
  const startLookY = Number.isFinite(anchor?.look90Y) ? anchor.look90Y : 0;
  const startLookZ = Number.isFinite(anchor?.look90Z) ? anchor.look90Z : 0;

  const localCamX = 0;
  const localCamY = FINANCIAL_FLOOR2_BASE_Y + (isMobile ? 2.68 : 2.34);
  const localCamZ = isMobile ? 8.35 : 6.48;

  const localLookX = 0;
  const localLookY = FINANCIAL_FLOOR2_BASE_Y + (isMobile ? 1.94 : 1.90);
  const localLookZ = -1.32;

  financialLocalToWorld(anchor, localCamX, localCamY, localCamZ, out, 'targetCam');
  financialLocalToWorld(anchor, localLookX, localLookY, localLookZ, out, 'targetLook');

  out.camX = startCamX + (out.targetCamX - startCamX) * p;
  out.camY = startCamY + (out.targetCamY - startCamY) * p;
  out.camZ = startCamZ + (out.targetCamZ - startCamZ) * p;
  out.lookX = startLookX + (out.targetLookX - startLookX) * p;
  out.lookY = startLookY + (out.targetLookY - startLookY) * p;
  out.lookZ = startLookZ + (out.targetLookZ - startLookZ) * p;
  out.floor = 2;
  out.progress = p;
  return out;
}

/**
 * Рассчитывает панорамную позу камеры для осмотра 2-го этажа («Зал судебного заседания»)
 * над 1-м этажом техно-комнаты «Финансовая гарантия».
 */
export function computeFinancialFloor2CameraPose(anchor, isMobile = false, out = {}) {
  const localCamX = 0;
  const localCamY = FINANCIAL_FLOOR2_BASE_Y + (isMobile ? 3.55 : 2.92);
  const localCamZ = isMobile ? 10.6 : 8.85;

  const localLookX = 0;
  const localLookY = FINANCIAL_FLOOR2_BASE_Y + (isMobile ? 2.02 : 1.98);
  const localLookZ = -0.95;

  financialLocalToWorld(anchor, localCamX, localCamY, localCamZ, out, 'cam');
  financialLocalToWorld(anchor, localLookX, localLookY, localLookZ, out, 'look');
  out.floor = 2;
  out.floorBaseY = (Number.isFinite(anchor?.squareY) ? anchor.squareY : FINANCIAL_GUARANTEE_FLOOR_Y) + FINANCIAL_FLOOR2_BASE_Y;
  return out;
}

/**
 * Рассчитывает базовую обзорную позу камеры для 1-го этажа «Финансовой гарантии» (возврат с 2-го этажа).
 */
export function computeFinancialFloor1CameraPose(anchor, out = {}) {
  out.camX = Number.isFinite(anchor?.camPosX) ? anchor.camPosX : 0;
  out.camY = Number.isFinite(anchor?.camPosY) ? anchor.camPosY : 0.35;
  out.camZ = Number.isFinite(anchor?.camPosZ) ? anchor.camPosZ : 22.2;
  out.lookX = Number.isFinite(anchor?.look90X) ? anchor.look90X : 0;
  out.lookY = Number.isFinite(anchor?.look90Y) ? anchor.look90Y : 0;
  out.lookZ = Number.isFinite(anchor?.look90Z) ? anchor.look90Z : 0;
  out.floor = 1;
  return out;
}

/**
 * Чистый расчёт статистики времени кадров из кольцевого буфера (средний FPS, среднее, p95, максимум мс).
 */
export function computeFramePerfStats(samples, count = samples?.length || 0) {
  const n = Math.max(0, Math.min(Number.isFinite(count) ? Math.floor(count) : 0, samples?.length || 0));
  if (n === 0) {
    return { sampleCount: 0, avgFrameMs: 0, avgFps: 0, p95FrameMs: 0, maxFrameMs: 0 };
  }
  const vals = new Array(n);
  let sum = 0;
  let maxMs = 0;
  let valid = 0;
  for (let i = 0; i < n; i++) {
    const v = samples[i];
    if (!Number.isFinite(v) || v <= 0) continue;
    vals[valid++] = v;
    sum += v;
    if (v > maxMs) maxMs = v;
  }
  if (valid === 0) {
    return { sampleCount: 0, avgFrameMs: 0, avgFps: 0, p95FrameMs: 0, maxFrameMs: 0 };
  }
  vals.length = valid;
  vals.sort((a, b) => a - b);
  const avgFrameMs = sum / valid;
  const avgFps = avgFrameMs > 0 ? 1000 / avgFrameMs : 0;
  const p95Idx = Math.min(valid - 1, Math.max(0, Math.ceil(valid * 0.95) - 1));
  const p95FrameMs = vals[p95Idx];
  return {
    sampleCount: valid,
    avgFrameMs: Math.round(avgFrameMs * 100) / 100,
    avgFps: Math.round(avgFps * 100) / 100,
    p95FrameMs: Math.round(p95FrameMs * 100) / 100,
    maxFrameMs: Math.round(maxMs * 100) / 100,
  };
}
