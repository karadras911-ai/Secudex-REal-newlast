const STORAGE_POS_KEY = 'secudex_mini_plate_pos_v1';

/**
 * Ограничивает координаты перетаскиваемой круглой мини-пластины границами окна браузера.
 */
export function clampMiniPlatePosition(left, top, viewportW, viewportH, plateW = 112, plateH = 128, margin = 8) {
  const vw = Math.max(200, Number(viewportW) || 1280);
  const vh = Math.max(200, Number(viewportH) || 720);
  const pw = Math.max(48, Number(plateW) || 112);
  const ph = Math.max(48, Number(plateH) || 128);
  const pad = Math.max(0, Number(margin) || 8);

  const maxLeft = Math.max(pad, vw - pw - pad);
  const maxTop = Math.max(pad, vh - ph - pad);
  const clampedLeft = Math.min(maxLeft, Math.max(pad, Number.isFinite(left) ? left : maxLeft - 14));
  const clampedTop = Math.min(maxTop, Math.max(pad, Number.isFinite(top) ? top : Math.round(vh * 0.30)));
  return { left: Math.round(clampedLeft), top: Math.round(clampedTop) };
}

/**
 * Контроллер круглой летающей мини-пластины с голографической проекцией вызова / отлёта помощника:
 * - по умолчанию парит справа чуть выше центра (не в самом углу);
 * - свободно перетаскивается мышкой / пальцем куда удобно по экрану без прокрутки 3D-камеры;
 * - в активном состоянии позволяет отправить помощника в отлёт / отключить микрофон,
 *   а в свёрнутом состоянии — вернуть помощника и продолжить диалог с сохранённым контекстом.
 */
export function createAssistantMiniPlateController({
  onToggleAssistant = null,
  sfx = null,
} = {}) {
  const rootEl = typeof document !== 'undefined' ? document.getElementById('assistant-mini-plate') : null;
  const actionLabelEl = typeof document !== 'undefined' ? document.getElementById('mini-plate-action-label') : null;
  const subLabelEl = typeof document !== 'undefined' ? document.getElementById('mini-plate-sub-label') : null;

  let hasCustomPos = false;
  let curLeft = 0;
  let curTop = 0;
  let dragging = false;
  let movedBeyondClick = false;
  let startClientX = 0;
  let startClientY = 0;
  let startOriginLeft = 0;
  let startOriginTop = 0;
  let activePointerId = null;

  let lastStateKey = '';

  function applyPosition(left, top) {
    if (!rootEl || typeof window === 'undefined') return;
    const rect = rootEl.getBoundingClientRect();
    const pw = rect.width > 20 ? rect.width : 112;
    const ph = rect.height > 20 ? rect.height : 128;
    const clamped = clampMiniPlatePosition(left, top, window.innerWidth, window.innerHeight, pw, ph, 10);
    curLeft = clamped.left;
    curTop = clamped.top;
    rootEl.style.right = 'auto';
    rootEl.style.bottom = 'auto';
    rootEl.style.left = `${curLeft}px`;
    rootEl.style.top = `${curTop}px`;
  }

  function loadSavedPosition() {
    if (!rootEl || typeof window === 'undefined') return;
    try {
      const raw = window.sessionStorage?.getItem(STORAGE_POS_KEY);
      if (!raw) return;
      const parsed = JSON.parse(raw);
      if (Number.isFinite(parsed?.left) && Number.isFinite(parsed?.top)) {
        hasCustomPos = true;
        applyPosition(parsed.left, parsed.top);
      }
    } catch {
      // noop
    }
  }

  function saveCustomPosition() {
    if (!hasCustomPos || typeof window === 'undefined') return;
    try {
      window.sessionStorage?.setItem(STORAGE_POS_KEY, JSON.stringify({ left: curLeft, top: curTop }));
    } catch {
      // noop
    }
  }

  if (rootEl && typeof window !== 'undefined') {
    loadSavedPosition();

    rootEl.addEventListener('pointerdown', (ev) => {
      if (ev.button !== undefined && ev.button !== 0) return;
      ev.stopPropagation();
      const rect = rootEl.getBoundingClientRect();
      startOriginLeft = rect.left;
      startOriginTop = rect.top;
      startClientX = ev.clientX;
      startClientY = ev.clientY;
      activePointerId = ev.pointerId;
      dragging = true;
      movedBeyondClick = false;
      rootEl.classList.add('is-dragging');
      try {
        rootEl.setPointerCapture?.(ev.pointerId);
      } catch {
        // noop
      }
    });

    window.addEventListener('pointermove', (ev) => {
      if (!dragging || (activePointerId !== null && ev.pointerId !== activePointerId)) return;
      const dx = ev.clientX - startClientX;
      const dy = ev.clientY - startClientY;
      if (!movedBeyondClick && Math.hypot(dx, dy) > 6) {
        movedBeyondClick = true;
      }
      if (movedBeyondClick) {
        hasCustomPos = true;
        applyPosition(startOriginLeft + dx, startOriginTop + dy);
      }
    }, { passive: true });

    const finishPointer = (ev) => {
      if (!dragging || (activePointerId !== null && ev.pointerId !== activePointerId)) return;
      dragging = false;
      activePointerId = null;
      rootEl.classList.remove('is-dragging');
      try {
        rootEl.releasePointerCapture?.(ev.pointerId);
      } catch {
        // noop
      }
      if (movedBeyondClick) {
        saveCustomPosition();
      } else if (ev.type === 'pointerup') {
        sfx?.playDataTransferSound?.(false);
        onToggleAssistant?.();
      }
      movedBeyondClick = false;
    };

    window.addEventListener('pointerup', finishPointer, { passive: true });
    window.addEventListener('pointercancel', finishPointer, { passive: true });

    rootEl.addEventListener('keydown', (ev) => {
      if (ev.key === 'Enter' || ev.key === ' ') {
        ev.preventDefault();
        sfx?.playDataTransferSound?.(false);
        onToggleAssistant?.();
      }
    });

    window.addEventListener('resize', () => {
      if (hasCustomPos) {
        applyPosition(curLeft, curTop);
      }
    }, { passive: true });
  }

  /**
   * Синхронизирует визуал проекции круглой мини-пластины без лишних перерисовок DOM.
   */
  function syncState({
    assistantPresent = false,
    voiceActive = false,
    isSpeaking = false,
    isListening = false,
    hasPriorDialogue = false,
    inAnalysisSpace = true,
  } = {}) {
    if (!rootEl) return;
    const isEngaged = Boolean(assistantPresent || voiceActive || isSpeaking || isListening);
    let plateMode = 'call';
    let mainText = 'ВЫЗВАТЬ ИИ';
    let subText = 'голос • старт';

    if (isEngaged) {
      plateMode = isSpeaking ? 'speaking' : (isListening ? 'listening' : 'active');
      mainText = inAnalysisSpace && assistantPresent ? 'УЛЕТЕТЬ' : 'НЕ МЕШАТЬ';
      subText = isSpeaking ? 'говорит • стоп' : (isListening ? 'слушает • стоп' : 'скрыть помощника');
    } else if (hasPriorDialogue) {
      plateMode = 'resume';
      mainText = 'ПРОДОЛЖИТЬ';
      subText = 'вернуть диалог';
    }

    const key = `${plateMode}|${mainText}|${subText}`;
    if (key === lastStateKey) return;
    lastStateKey = key;

    rootEl.setAttribute('data-plate-state', plateMode);
    rootEl.setAttribute(
      'aria-label',
      isEngaged
        ? 'Отправить голосового помощника в отлёт и выключить микрофон (можно перетащить мышкой)'
        : (hasPriorDialogue
          ? 'Вернуть голосового помощника и продолжить диалог (можно перетащить мышкой)'
          : 'Вызвать голосового помощника SECUDEX (можно перетащить мышкой)')
    );
    if (actionLabelEl) actionLabelEl.textContent = mainText;
    if (subLabelEl) subLabelEl.textContent = subText;
  }

  return {
    syncState,
  };
}
