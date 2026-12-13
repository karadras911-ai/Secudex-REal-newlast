export const DEVICE_TIERS = {
  MOBILE: 'mobile',
  LAPTOP: 'laptop',
  PC: 'pc',
};

// Трёхуровневая система пресетов качества (старт по умолчанию — medium, без перезагрузки текстур при смене)
export const QUALITY_PRESETS = Object.freeze({
  LOW: 'low',
  MEDIUM: 'medium',
  HIGH: 'high',
});

export const LOW_EMERGENCY_RENDER_SCALE = 0.85;

export const QUALITY_PRESET_SPECS = Object.freeze({
  [QUALITY_PRESETS.LOW]: Object.freeze({
    id: QUALITY_PRESETS.LOW,
    label: 'Эко (Low)',
    maxDpr: 1.0,
    allowComposer: false,
    allowShadows: false,
    particleStep: 2,
  }),
  [QUALITY_PRESETS.MEDIUM]: Object.freeze({
    id: QUALITY_PRESETS.MEDIUM,
    label: 'Баланс (Medium)',
    maxDpr: 1.25,
    allowComposer: false,
    allowShadows: false,
    particleStep: 1,
  }),
  [QUALITY_PRESETS.HIGH]: Object.freeze({
    id: QUALITY_PRESETS.HIGH,
    label: 'Ультра (High)',
    maxDpr: 1.5,
    allowComposer: true,
    allowShadows: false,
    particleStep: 0,
  }),
});

// Разрешение рендера никогда не опускается ниже 1 физического пикселя на CSS-пиксель (нет размытия).
// FPS добираем ТОЛЬКО количеством частиц и полигонов (geometryDetail / cloudParticleRatio), а не DPR.
export const MIN_RENDER_DPR = 1;
export const INTEGRATED_GPU_MAX_DPR = 1.25;
export const INTEGRATED_GPU_BLOOM_SCALE = 0.25;
export const MAX_TEXT_LAYER_DPR = 3;

/**
 * Разрешение отдельного слоя векторного SDF-текста: всегда родной DPR экрана
 * (потолок 3x), независимо от масштаба пресета 3D-сцены и аварийного 0.85x.
 */
export function resolveTextLayerDpr({
  devicePixelRatio = 1,
  maxTextDpr = MAX_TEXT_LAYER_DPR,
} = {}) {
  const cap = Math.max(MIN_RENDER_DPR, Number.isFinite(maxTextDpr) ? maxTextDpr : MAX_TEXT_LAYER_DPR);
  const device = Number.isFinite(devicePixelRatio) && devicePixelRatio > 0 ? devicePixelRatio : 1;
  return Math.max(MIN_RENDER_DPR, Math.min(device, cap));
}

const TIER_PROFILES = {
  [DEVICE_TIERS.MOBILE]: {
    tier: DEVICE_TIERS.MOBILE,
    label: 'Телефон (Эко-60 FPS)',
    isMobileLayout: true,
    minDpr: MIN_RENDER_DPR,
    maxDpr: 1.2,
    antialias: true,
    msaaSamples: 2,
    geometryDetail: 0.6,
    bloomResolutionScale: 0.3,
    bloomStrengthScale: 0.85,
    cinemaGrain: 0.0,
    anamorphicStreak: false,
    starCount: 1400,
    galaxyParticleScale: 0.65,
    galaxyNebulaLayers: 1,
    cloudParticleRatio: 0.78,
    dissolveParticles: 700,
    cameraBreathingAmp: 0.015,
    parallaxDepthMul: 0.65,
  },
  [DEVICE_TIERS.LAPTOP]: {
    tier: DEVICE_TIERS.LAPTOP,
    label: 'Ноутбук (Баланс)',
    isMobileLayout: false,
    minDpr: MIN_RENDER_DPR,
    maxDpr: 1.25,
    antialias: true,
    msaaSamples: 2,
    geometryDetail: 0.85,
    bloomResolutionScale: 0.35,
    bloomStrengthScale: 0.96,
    cinemaGrain: 0.0,
    anamorphicStreak: false,
    starCount: 2200,
    galaxyParticleScale: 0.88,
    galaxyNebulaLayers: 2,
    cloudParticleRatio: 0.92,
    dissolveParticles: 1400,
    cameraBreathingAmp: 0.035,
    parallaxDepthMul: 1.0,
  },
  [DEVICE_TIERS.PC]: {
    tier: DEVICE_TIERS.PC,
    label: 'ПК (Ультра-Кино)',
    isMobileLayout: false,
    minDpr: MIN_RENDER_DPR,
    maxDpr: 1.5,
    antialias: true,
    msaaSamples: 4,
    geometryDetail: 1.0,
    bloomResolutionScale: 0.42,
    bloomStrengthScale: 1.12,
    cinemaGrain: 0.004,
    anamorphicStreak: true,
    starCount: 3200,
    galaxyParticleScale: 1.15,
    galaxyNebulaLayers: 3,
    cloudParticleRatio: 1.0,
    dissolveParticles: 2400,
    cameraBreathingAmp: 0.055,
    parallaxDepthMul: 1.35,
  },
};

export function detectDeviceTier({
  width = 1440,
  height = 900,
  cores = 8,
  memoryGb = 8,
  coarsePointer = false,
  forcedTier = null,
} = {}) {
  if (forcedTier && TIER_PROFILES[forcedTier]) {
    return forcedTier;
  }
  const minSide = Math.min(width, height);
  if (width < 640 || (coarsePointer && minSide < 780) || memoryGb <= 3 || cores <= 3) {
    return DEVICE_TIERS.MOBILE;
  }
  if (width >= 1360 && cores >= 8 && memoryGb >= 8 && !coarsePointer) {
    return DEVICE_TIERS.PC;
  }
  return DEVICE_TIERS.LAPTOP;
}

/**
 * Итоговый pixelRatio рендера: не ниже minDpr (>= 1), не выше maxDpr и не выше физического DPR экрана.
 * Программный GL всегда рисует ровно в 1x. Чистая функция — покрыта тестами.
 */
export function resolveRenderDpr({
  devicePixelRatio = 1,
  maxDpr = 1.25,
  minDpr = MIN_RENDER_DPR,
  isSoftwareGl = false,
  isIntegratedGpu = false,
} = {}) {
  const floor = Math.max(MIN_RENDER_DPR, Number.isFinite(minDpr) ? minDpr : MIN_RENDER_DPR);
  if (isSoftwareGl) return floor;
  const device = Number.isFinite(devicePixelRatio) && devicePixelRatio > 0 ? devicePixelRatio : 1;
  let cap = Math.max(floor, Number.isFinite(maxDpr) ? maxDpr : floor);
  if (isIntegratedGpu) {
    cap = Math.max(floor, Math.min(cap, INTEGRATED_GPU_MAX_DPR));
  }
  return Math.max(floor, Math.min(device, cap));
}

export function getDeviceProfile(env = {}) {
  const tier = detectDeviceTier(env);
  const base = TIER_PROFILES[tier] || TIER_PROFILES[DEVICE_TIERS.LAPTOP];
  const isIntegratedGpu = Boolean(env.isIntegratedGpu);
  return {
    ...base,
    isMobileLayout: env.width !== undefined ? env.width < 640 : base.isMobileLayout,
    ...(isIntegratedGpu
      ? {
        maxDpr: Math.max(base.minDpr, Math.min(base.maxDpr, INTEGRATED_GPU_MAX_DPR)),
        msaaSamples: 0,
        bloomResolutionScale: Math.min(base.bloomResolutionScale, INTEGRATED_GPU_BLOOM_SCALE),
      }
      : {}),
  };
}

/**
 * Выбор стартового пресета качества и потолка автоповышения:
 * - ?preset=low|medium|high закрепляет пресет (отключает автоматику, нужно для воспроизводимых замеров)
 * - Программный GL → закреплённый 'low'
 * - ?tier=pc → старт с 'high' (сохраняет прежний смысл флага)
 * - Встроенная графика и мобильный тир → старт 'medium', потолок 'medium' (canUpgradeToHigh = false)
 * - ПК с дискретным GPU → старт 'medium', потолок 'high' (canUpgradeToHigh = true)
 */
export function selectInitialQualityPreset({
  forcedPreset = null,
  forcedTier = null,
  tier = null,
  isSoftwareGl = false,
  isIntegratedGpu = false,
  cores = 8,
  memoryGb = 8,
} = {}) {
  if (forcedPreset && QUALITY_PRESET_SPECS[forcedPreset]) {
    return {
      preset: forcedPreset,
      locked: true,
      canUpgradeToHigh: forcedPreset === QUALITY_PRESETS.HIGH || (!isSoftwareGl && !isIntegratedGpu && tier !== DEVICE_TIERS.MOBILE),
    };
  }
  if (isSoftwareGl) {
    return {
      preset: QUALITY_PRESETS.LOW,
      locked: true,
      canUpgradeToHigh: false,
    };
  }
  if (forcedTier === DEVICE_TIERS.PC) {
    return {
      preset: QUALITY_PRESETS.HIGH,
      locked: false,
      canUpgradeToHigh: true,
    };
  }
  const isMobileTier = tier === DEVICE_TIERS.MOBILE;
  const canUpgradeToHigh = !isIntegratedGpu && !isMobileTier && cores >= 6 && memoryGb >= 6;
  return {
    preset: QUALITY_PRESETS.MEDIUM,
    locked: false,
    canUpgradeToHigh,
  };
}

/**
 * Итоговый внутренний pixelRatio для активного пресета качества (CSS-размер холста не меняется):
 * - high: <= 1.5 (и <= native DPR)
 * - medium: <= 1.25 (и <= native DPR)
 * - low: <= 1.0, а при аварийных устойчивых просадках (emergencyScale=true) разрешён 0.85.
 */
export function resolveEffectivePixelRatio({
  devicePixelRatio = 1,
  preset = QUALITY_PRESETS.MEDIUM,
  isSoftwareGl = false,
  isIntegratedGpu = false,
  emergencyScale = false,
} = {}) {
  const spec = QUALITY_PRESET_SPECS[preset] || QUALITY_PRESET_SPECS[QUALITY_PRESETS.MEDIUM];
  const baseDpr = resolveRenderDpr({
    devicePixelRatio,
    maxDpr: spec.maxDpr,
    minDpr: MIN_RENDER_DPR,
    isSoftwareGl,
    isIntegratedGpu,
  });
  if (spec.id === QUALITY_PRESETS.LOW) {
    const capped = Math.min(baseDpr, 1.0);
    return emergencyScale ? Math.round(capped * LOW_EMERGENCY_RENDER_SCALE * 100) / 100 : capped;
  }
  return Math.min(baseDpr, spec.maxDpr);
}

/**
 * Устойчивый адаптивный гистерезис качества (low / medium / high):
 * - Понижение: 3 чистых окна подряд с avgFrameMs > downThresholdMs (или 2 окна при движущейся камере);
 *   после любого переключения — пауза cooldownMs (6 с).
 * - Аварийный масштаб на low (0.85): 4 плохих окна подряд.
 * - Повышение: >= 14 с подряд с avgFrameMs < 18 мс и без худшего кадра > 33 мс, только в спокойный момент (canStepUp).
 * - Антидребезг: если понижение случилось в течение 30 с после повышения — потолок фиксируется на нижнем уровне до конца сессии.
 * - «Загрязнённые» окна (прогрев, смена стадии/страницы, скрытая вкладка, idle-троттлинг: canSample === false) игнорируются.
 */
const PRESET_ORDER = [QUALITY_PRESETS.LOW, QUALITY_PRESETS.MEDIUM, QUALITY_PRESETS.HIGH];

export function createQualityHysteresisRegulator({
  initialPreset = QUALITY_PRESETS.MEDIUM,
  canUpgradeToHigh = true,
  locked = false,
  downThresholdMs = 30,
  emergencyDownThresholdMs = 45,
  upThresholdMs = 18,
  upMaxSpikeMs = 33,
  downWindowsRequired = 3,
  cameraMovingDownWindowsRequired = 2,
  emergencyDownWindowsRequired = 4,
  upStableRequiredMs = 14000,
  cooldownMs = 6000,
  bounceLockMs = 30000,
} = {}) {
  let preset = QUALITY_PRESET_SPECS[initialPreset] ? initialPreset : QUALITY_PRESETS.MEDIUM;
  let emergencyScale = false;
  let downStreak = 0;
  let upStableMs = 0;
  let clockMs = 0;
  let cooldownUntilMs = 0;
  let lastStepUpAtMs = -Infinity;
  let maxAllowedRank = canUpgradeToHigh ? 2 : 1;
  let ceilingLocked = false;
  let emergencyCeilingLocked = false;

  const getRank = (p) => {
    const idx = PRESET_ORDER.indexOf(p);
    return idx >= 0 ? idx : 1;
  };

  return {
    getState() {
      return {
        preset,
        emergencyScale,
        downStreak,
        upStableMs,
        cooldownRemainingMs: Math.max(0, cooldownUntilMs - clockMs),
        maxAllowedPreset: PRESET_ORDER[maxAllowedRank] || QUALITY_PRESETS.MEDIUM,
        ceilingLocked,
      };
    },
    setPreset(nextPreset, nextEmergency = false) {
      if (QUALITY_PRESET_SPECS[nextPreset]) {
        preset = nextPreset;
        emergencyScale = preset === QUALITY_PRESETS.LOW ? Boolean(nextEmergency) : false;
        downStreak = 0;
        upStableMs = 0;
        cooldownUntilMs = clockMs;
      }
      return { preset, emergencyScale };
    },
    evaluateWindow({
      avgFrameMs = 16.6,
      maxFrameMs = 16.6,
      windowMs = 1000,
      canSample = true,
      cameraMoving = false,
      canStepUp = true,
    } = {}) {
      if (locked || !canSample || !Number.isFinite(avgFrameMs) || avgFrameMs <= 0) {
        return { preset, emergencyScale, changed: false, reason: 'skipped' };
      }

      const safeWindowMs = Math.max(200, Number.isFinite(windowMs) ? windowMs : 1000);
      clockMs += safeWindowMs;

      if (clockMs < cooldownUntilMs) {
        downStreak = 0;
        upStableMs = 0;
        return { preset, emergencyScale, changed: false, reason: 'cooldown' };
      }

      const isEmergencyCheck = preset === QUALITY_PRESETS.LOW && !emergencyScale;
      const slowThresh = isEmergencyCheck ? emergencyDownThresholdMs : downThresholdMs;
      const isSlow = avgFrameMs > slowThresh;

      if (isSlow) {
        downStreak++;
        upStableMs = 0;
        const needed = isEmergencyCheck
          ? emergencyDownWindowsRequired
          : (cameraMoving ? cameraMovingDownWindowsRequired : downWindowsRequired);

        if (downStreak >= needed) {
          downStreak = 0;
          const bouncedAfterUp = (clockMs - lastStepUpAtMs) <= bounceLockMs;

          if (preset === QUALITY_PRESETS.HIGH) {
            preset = QUALITY_PRESETS.MEDIUM;
            emergencyScale = false;
            cooldownUntilMs = clockMs + cooldownMs;
            if (bouncedAfterUp) {
              maxAllowedRank = Math.min(maxAllowedRank, 1);
              ceilingLocked = true;
            }
            return { preset, emergencyScale, changed: true, reason: bouncedAfterUp ? 'step_down_medium_bounce_lock' : 'step_down_medium' };
          }
          if (preset === QUALITY_PRESETS.MEDIUM) {
            preset = QUALITY_PRESETS.LOW;
            emergencyScale = false;
            cooldownUntilMs = clockMs + cooldownMs;
            if (bouncedAfterUp) {
              maxAllowedRank = Math.min(maxAllowedRank, 0);
              ceilingLocked = true;
            }
            return { preset, emergencyScale, changed: true, reason: bouncedAfterUp ? 'step_down_low_bounce_lock' : 'step_down_low' };
          }
          if (preset === QUALITY_PRESETS.LOW && !emergencyScale) {
            emergencyScale = true;
            cooldownUntilMs = clockMs + cooldownMs;
            if (bouncedAfterUp) {
              maxAllowedRank = 0;
              emergencyCeilingLocked = true;
              ceilingLocked = true;
            }
            return { preset, emergencyScale, changed: true, reason: bouncedAfterUp ? 'step_down_low_scale_bounce_lock' : 'step_down_low_scale' };
          }
        }
        return { preset, emergencyScale, changed: false, reason: 'slow_accumulating' };
      }

      downStreak = 0;
      const isSmooth = avgFrameMs < upThresholdMs && maxFrameMs <= upMaxSpikeMs;
      if (isSmooth && canStepUp) {
        upStableMs += safeWindowMs;
        if (upStableMs >= upStableRequiredMs) {
          upStableMs = 0;
          const curRank = getRank(preset);
          if (preset === QUALITY_PRESETS.LOW && emergencyScale && !emergencyCeilingLocked) {
            emergencyScale = false;
            lastStepUpAtMs = clockMs;
            cooldownUntilMs = clockMs + cooldownMs;
            return { preset, emergencyScale, changed: true, reason: 'step_up_low_full_scale' };
          }
          if (preset === QUALITY_PRESETS.LOW && !emergencyScale && maxAllowedRank >= 1) {
            preset = QUALITY_PRESETS.MEDIUM;
            lastStepUpAtMs = clockMs;
            cooldownUntilMs = clockMs + cooldownMs;
            return { preset, emergencyScale, changed: true, reason: 'step_up_medium' };
          }
          if (curRank === 1 && maxAllowedRank >= 2) {
            preset = QUALITY_PRESETS.HIGH;
            lastStepUpAtMs = clockMs;
            cooldownUntilMs = clockMs + cooldownMs;
            return { preset, emergencyScale, changed: true, reason: 'step_up_high' };
          }
        }
      } else if (!isSmooth) {
        upStableMs = 0;
      }

      return { preset, emergencyScale, changed: false, reason: 'steady' };
    },
  };
}

export const IDLE_THROTTLE_WAIT_MS = 2000;
export const IDLE_THROTTLE_INTERVAL_MS = 33; // ~30 Гц на пресете low (ниже 30 Гц не опускаемся при maxDt = 0.05)

/**
 * Чистое правило троттлинга простоя (решение D4):
 * - Работает ТОЛЬКО на пресете 'low' (на medium/high остаётся полная частота).
 * - Требует >= 2 с без ввода и без движения камеры, в явно разрешённом спокойном состоянии после завершения прогрева.
 * - Пробуждение мгновенное на ближайшем кадре после любого ввода, сдвига камеры или смены состояния.
 */
export function shouldThrottleIdleFrame({
  preset = QUALITY_PRESETS.MEDIUM,
  debugPerfEnabled = false,
  warmupDone = false,
  calmStateAllowed = false,
  userInteracting = false,
  cameraChanged = false,
  idleElapsedMs = 0,
  sinceLastRenderMs = Infinity,
} = {}) {
  if (debugPerfEnabled) return false;
  if (preset !== QUALITY_PRESETS.LOW) return false;
  if (!warmupDone || !calmStateAllowed || userInteracting || cameraChanged) return false;
  if (!Number.isFinite(idleElapsedMs) || idleElapsedMs < IDLE_THROTTLE_WAIT_MS) return false;
  return Number.isFinite(sinceLastRenderMs) && sinceLastRenderMs < IDLE_THROTTLE_INTERVAL_MS;
}
