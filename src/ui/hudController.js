import { STAGES, STAGE_DURATIONS, RULER_STEP_DEFINITIONS } from '../config/stages.js';
import { CONTRACT_PAGES } from '../config/contractData.js';
import {
  getNextUserAction,
  getSlideGroup,
  shouldShowHudOverlays,
  getRulerStepStates,
  getStorageTelemetry,
  getPageDuration,
  FINANCIAL_GUARANTEE_PHASES,
} from '../stages/timelineMath.js';

export function createHudController({
  state,
  onEnterStage,
  onTriggerFinancialScenario1 = null,
  onTriggerFinancialScenario2 = null,
  onSelectFinancialFloor = null,
  onReturnToGuide = null,
  voicePlayer,
}) {
  const rulerStepsEl = document.getElementById('ruler-steps');
  const rulerFillEl = document.getElementById('ruler-track-fill');
  const telemetryBadgeEl = document.getElementById('ruler-telemetry-badge');
  const detailPopoverEl = document.getElementById('ruler-detail-popover');
  const detailTitleEl = document.getElementById('ruler-detail-title');
  const detailStatusEl = document.getElementById('ruler-detail-status');
  const detailBodyEl = document.getElementById('ruler-detail-body');
  const jumpBtn = document.getElementById('ruler-jump-btn');
  const closeDetailBtn = document.getElementById('ruler-close-btn');

  const primaryBtn = document.getElementById('primary-action-btn');
  const pauseBtn = document.getElementById('pause-btn');

  const rulerWrapEl = document.getElementById('stage-ruler-wrap');
  const rulerToggleBtn = document.getElementById('ruler-toggle-btn');
  const rulerToggleLabel = document.getElementById('ruler-toggle-label');

  const perfWrapEl = document.getElementById('perf-diag-wrap');
  const perfBtnEl = document.getElementById('perf-diag-btn');
  const perfFpsPillEl = document.getElementById('perf-fps-pill');
  const perfTierEl = document.getElementById('perf-tier');
  const perfFpsEl = document.getElementById('perf-fps');
  const perfCallsEl = document.getElementById('perf-calls');
  const perfTrisEl = document.getElementById('perf-tris');
  const perfDprEl = document.getElementById('perf-dpr');

  const fgReturnGuideBtn = document.getElementById('fg-return-guide-btn');
  const fgScenario1Btn = document.getElementById('fg-scenario1-btn');
  const fgScenario2Btn = document.getElementById('fg-scenario2-btn');
  const fgFloor1Btn = document.getElementById('fg-floor1-btn');
  const fgFloor2Btn = document.getElementById('fg-floor2-btn');

  let selectedStepId = null;

  // Создаём 6 объёмных кнопок-этапов на верхней линейке
  const stepButtons = new Map();
  RULER_STEP_DEFINITIONS.forEach(def => {
    const btn = document.createElement('button');
    btn.type = 'button';
    btn.className = 'ruler-step';
    btn.setAttribute('data-step-id', def.id);
    btn.setAttribute('aria-expanded', 'false');
    btn.innerHTML = `<span class="ruler-step-pip" aria-hidden="true"></span><span class="ruler-step-num">${def.num}</span><span class="ruler-step-label">${def.shortLabel}</span>`;
    btn.addEventListener('click', () => {
      selectedStepId = selectedStepId === def.id ? null : def.id;
      syncUI();
    });
    rulerStepsEl.appendChild(btn);
    stepButtons.set(def.id, btn);
  });

  function renderDetailPopover(stepStates) {
    if (!selectedStepId) {
      detailPopoverEl.classList.remove('open');
      return;
    }
    const found = stepStates.find(s => s.id === selectedStepId);
    if (!found) {
      detailPopoverEl.classList.remove('open');
      return;
    }
    detailPopoverEl.classList.add('open');
    detailTitleEl.textContent = found.title;
    detailStatusEl.textContent = found.statusBadge;
    detailBodyEl.innerHTML = '';
    found.detailLines.forEach(line => {
      const p = document.createElement('div');
      p.textContent = line;
      detailBodyEl.appendChild(p);
    });
    jumpBtn.setAttribute('data-jump-stage', found.jumpStage);
  }

  function syncUI() {
    document.body.setAttribute('data-stage', state.stage);
    document.body.setAttribute('data-threats', String(state.threatsExtracted));
    document.body.classList.toggle(
      'intro-cinematic-active',
      !shouldShowHudOverlays(state.hasPlayedStartupIntro, state.stage, state.stageTimer, STAGE_DURATIONS.intro)
    );

    const stepStates = getRulerStepStates(state.stage, state.pageIndex, state.threatsExtracted);
    let activeIdx = 0;
    stepStates.forEach((st, idx) => {
      if (st.status === 'active') activeIdx = idx;
      const btn = stepButtons.get(st.id);
      if (btn) {
        btn.classList.toggle('done', st.status === 'done');
        btn.classList.toggle('active', st.status === 'active');
        btn.classList.toggle('selected', selectedStepId === st.id);
        btn.setAttribute('aria-expanded', String(selectedStepId === st.id));
      }
    });

    const pctRail = Math.round((activeIdx / Math.max(1, stepStates.length - 1)) * 100);
    rulerFillEl.style.width = `${pctRail}%`;

    const stored = (
      state.stage === STAGES.LOGO_PRELUDE ||
      state.stage === STAGES.INTRO ||
      state.stage === STAGES.CONTRACT_DROP ||
      state.stage === STAGES.CONTRACT_BRIEF
    )
      ? 0
      : state.threatsExtracted;
    let pullP = 0;
    if (state.stage === STAGES.SCAN) {
      const p = Math.min(state.pageTimer / getPageDuration(state.pageIndex), 1);
      if (p >= 0.64) pullP = (p - 0.64) / 0.36;
    }
    const tel = getStorageTelemetry(stored, pullP);
    telemetryBadgeEl.textContent = `УГРОЗ: ${state.threatsExtracted}/${CONTRACT_PAGES.length} • АНАЛИЗ: ${tel.chargePct}%`;
    lastBadgePct = tel.chargePct;
    lastBadgeThreats = state.threatsExtracted;

    renderDetailPopover(stepStates);

    const activeSlide = getSlideGroup(state.stage);
    document.querySelectorAll('.slide-btn').forEach(btn => {
      btn.classList.toggle('active', `slide-${btn.getAttribute('data-slide')}` === activeSlide);
    });

    const nextAct = getNextUserAction(state.stage);
    if (nextAct) {
      primaryBtn.disabled = false;
      primaryBtn.textContent = nextAct.label;
    } else {
      primaryBtn.disabled = true;
      primaryBtn.textContent = 'ИДЕТ ПРОЦЕСС...';
    }

    pauseBtn.disabled = !(state.stage === STAGES.SCAN);
    pauseBtn.textContent = state.paused ? 'Продолжить скан' : 'Пауза скана';

    const showFinancialDock = Boolean(
      state.financialGuaranteeActive &&
      state.financialGuaranteeScenario === 'financial_guarantee' &&
      state.financialGuaranteePhase === FINANCIAL_GUARANTEE_PHASES.ROOM_READY
    );
    document.body.classList.toggle('financial-guarantee-dock-active', showFinancialDock);
    const activeFloor = state.financialGuaranteeFloor === 2 ? 2 : 1;
    fgFloor1Btn?.classList.toggle('active', activeFloor === 1);
    fgFloor2Btn?.classList.toggle('active', activeFloor === 2);
    fgScenario1Btn?.classList.toggle('active', Boolean(state.financialScenario1Active));
    fgScenario2Btn?.classList.toggle('active', Boolean(state.financialScenario2Active));
  }

  closeDetailBtn.addEventListener('click', () => {
    selectedStepId = null;
    syncUI();
  });

  jumpBtn.addEventListener('click', () => {
    const targetStage = jumpBtn.getAttribute('data-jump-stage');
    if (!targetStage) return;
    selectedStepId = null;
    const audioMap = {
      [STAGES.INTRO]: 'intro',
      [STAGES.CONTRACT_DROP]: 'scan',
      [STAGES.SCAN]: 'scan',
      [STAGES.TRANSFER]: 'transfer',
      [STAGES.ANALYSIS]: 'finale',
      [STAGES.BEAM_ASCENT]: 'finale',
    };
    onEnterStage(targetStage, audioMap[targetStage] || null, { smoothSlide: true });
  });

  primaryBtn.addEventListener('click', () => {
    const act = getNextUserAction(state.stage);
    if (!act) return;
    if (act.action === 'start_scan') onEnterStage(STAGES.CONTRACT_DROP, 'scan', { smoothSlide: true });
    else if (act.action === 'start_transfer') onEnterStage(STAGES.TRANSFER, 'transfer', { smoothSlide: true });
    else if (act.action === 'restart') onEnterStage(STAGES.LOGO_PRELUDE);
  });

  pauseBtn.addEventListener('click', () => {
    if (state.stage !== STAGES.SCAN) return;
    state.paused = !state.paused;
    syncUI();
  });

  fgReturnGuideBtn?.addEventListener('click', () => {
    onReturnToGuide?.();
  });

  fgScenario1Btn?.addEventListener('click', () => {
    onTriggerFinancialScenario1?.();
  });

  fgScenario2Btn?.addEventListener('click', () => {
    onTriggerFinancialScenario2?.();
  });

  fgFloor1Btn?.addEventListener('click', () => {
    onSelectFinancialFloor?.(1);
  });

  fgFloor2Btn?.addEventListener('click', () => {
    onSelectFinancialFloor?.(2);
  });

  document.getElementById('reset-btn').addEventListener('click', () => {
    selectedStepId = null;
    onEnterStage(STAGES.INTRO, 'intro', { smoothSlide: true });
  });

  document.getElementById('final-replay-btn').addEventListener('click', () => {
    selectedStepId = null;
    onEnterStage(STAGES.LOGO_PRELUDE);
  });

  document.querySelectorAll('.slide-btn').forEach(btn => {
    btn.addEventListener('click', () => {
      const idx = Number(btn.getAttribute('data-slide'));
      if (idx === 0) onEnterStage(STAGES.INTRO, 'intro', { smoothSlide: true });
      else if (idx === 1) onEnterStage(STAGES.CONTRACT_DROP, 'scan', { smoothSlide: true });
      else if (idx === 2) onEnterStage(STAGES.TRANSFER, 'transfer', { smoothSlide: true });
      else if (idx === 3) onEnterStage(STAGES.ANALYSIS, 'finale', { smoothSlide: true });
    });
  });

  document.getElementById('dock-toggle-btn').addEventListener('click', (e) => {
    const wrap = document.getElementById('bottom-dock-wrap');
    const collapsed = wrap.classList.toggle('collapsed');
    e.currentTarget.textContent = collapsed ? '2D-панель / Озвучка' : 'Свернуть панель';
    e.currentTarget.setAttribute('aria-expanded', String(!collapsed));
  });

  document.getElementById('audio-drawer-btn').addEventListener('click', (e) => {
    const drawer = document.getElementById('audio-drawer');
    const open = drawer.classList.toggle('open');
    e.currentTarget.setAttribute('aria-expanded', String(open));
  });

  document.getElementById('audio-mute-btn').addEventListener('click', (e) => {
    const muted = voicePlayer.toggleMute();
    e.currentTarget.textContent = muted ? 'Звук: ВЫКЛ' : 'Звук: ВКЛ';
    document.getElementById('audio-drawer-btn').textContent = muted ? 'Озвучка: Выкл' : 'Озвучка: Вкл';
  });

  perfBtnEl?.addEventListener('click', () => {
    const isOpen = perfWrapEl?.classList.toggle('open');
    perfBtnEl.setAttribute('aria-expanded', String(Boolean(isOpen)));
  });

  rulerToggleBtn?.addEventListener('click', () => {
    if (!rulerWrapEl) return;
    const collapsed = rulerWrapEl.classList.toggle('collapsed');
    document.body.classList.toggle('top-ruler-collapsed', collapsed);
    rulerToggleBtn.setAttribute('aria-expanded', String(!collapsed));
    if (rulerToggleLabel) {
      rulerToggleLabel.textContent = collapsed ? 'Этапы' : 'Свернуть';
    }
    if (collapsed && selectedStepId !== null) {
      selectedStepId = null;
      syncUI();
    }
  });

  let lastPerfKey = '';
  function updatePerfStats({ fps, calls, triangles, dpr, tierLabel }) {
    const fpsInt = Math.round(fps || 0);
    const tierStr = tierLabel || '';
    const key = `${fpsInt}|${calls}|${triangles}|${dpr}|${tierStr}`;
    if (key === lastPerfKey) return;
    lastPerfKey = key;

    if (perfFpsPillEl) perfFpsPillEl.textContent = `FPS: ${fpsInt}`;
    if (perfTierEl && tierStr) perfTierEl.textContent = tierStr;
    if (perfFpsEl) perfFpsEl.textContent = `${fpsInt}`;
    if (perfCallsEl) perfCallsEl.textContent = `${calls}`;
    if (perfTrisEl) perfTrisEl.textContent = Number(triangles || 0).toLocaleString('en-US');
    if (perfDprEl) perfDprEl.textContent = `${Number(dpr || 1).toFixed(2)}x`;
  }

  let lastBadgePct = -1;
  let lastBadgeThreats = -1;

  function updateLiveBattery(telemetry) {
    if (!telemetry) return;
    if (telemetry.chargePct === lastBadgePct && state.threatsExtracted === lastBadgeThreats) return;
    lastBadgePct = telemetry.chargePct;
    lastBadgeThreats = state.threatsExtracted;
    telemetryBadgeEl.textContent = `УГРОЗ: ${state.threatsExtracted}/${CONTRACT_PAGES.length} • АНАЛИЗ: ${telemetry.chargePct}%`;
  }

  return {
    syncUI,
    updateLiveBattery,
    updatePerfStats,
  };
}
