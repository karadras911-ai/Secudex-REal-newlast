// Плавное движение камеры и реакций интерфейса на базе GSAP (window.gsap подключается в <head> через CDN).
// Если CDN недоступен, твины выполняются мгновенно: логика кнопок и стадий от этого не ломается.

const GSAP_VAR_KEYS = new Set([
  'duration', 'ease', 'delay', 'overwrite', 'onStart', 'onUpdate', 'onComplete', 'onInterrupt', 'repeat', 'yoyo', 'paused',
]);

export function getGsap() {
  const g = typeof window !== 'undefined' ? window.gsap : null;
  return g && typeof g.to === 'function' ? g : null;
}

/**
 * gsap.to() с безопасным запасным вариантом без GSAP.
 * Возвращает твин GSAP (или null в запасном режиме).
 */
export function tweenTo(target, vars) {
  const gsap = getGsap();
  if (gsap) return gsap.to(target, vars);
  for (const key of Object.keys(vars)) {
    if (!GSAP_VAR_KEYS.has(key)) target[key] = vars[key];
  }
  vars.onStart?.();
  vars.onUpdate?.();
  vars.onComplete?.();
  return null;
}

export function killTween(tween) {
  if (tween && typeof tween.kill === 'function') tween.kill();
}

/**
 * Плавный инерционный зум колесом мыши поверх OrbitControls.
 * Штатный зум OrbitControls по колесу срабатывает рывком: здесь событие перехватывается раньше него
 * (capture на window), а расстояние до цели плавно «доезжает» через gsap.to() с затуханием.
 * Pinch-зум двумя пальцами на тач-экранах остаётся штатным (OrbitControls).
 */
export function attachSmoothWheelZoom({
  camera,
  controls,
  domElement,
  zoomSpeed = 1.0,
  duration = 0.65,
  ease = 'power3.out',
}) {
  const zoomState = { distance: 0 };
  let targetDistance = 0;
  let tween = null;
  let interacting = false;

  const clampDistance = (d) => Math.min(controls.maxDistance, Math.max(controls.minDistance, d));

  function applyDistance() {
    // Скриптовый пролёт забрал камеру (controls выключены) — зум сразу уступает ему
    if (!controls.enabled) {
      killTween(tween);
      finish();
      return;
    }
    const offset = camera.position.clone().sub(controls.target);
    const len = offset.length();
    if (len < 1e-6) return;
    offset.multiplyScalar(zoomState.distance / len);
    camera.position.copy(controls.target).add(offset);
  }

  function finish() {
    tween = null;
    if (interacting) {
      interacting = false;
      controls.dispatchEvent({ type: 'end' });
    }
  }

  function onWheel(ev) {
    if (ev.target !== domElement) return;
    // Перехватываем колесо всегда, чтобы штатный рывковый зум OrbitControls не срабатывал параллельно
    ev.preventDefault();
    ev.stopPropagation();
    if (!controls.enabled || !controls.enableZoom) return;

    let delta = ev.deltaY;
    if (ev.deltaMode === 1) delta *= 16;
    else if (ev.deltaMode === 2) delta *= 100;
    delta = Math.max(-240, Math.min(240, delta));
    if (delta === 0) return;

    const currentDistance = camera.position.distanceTo(controls.target);
    if (!tween) {
      targetDistance = currentDistance;
      zoomState.distance = currentDistance;
    }
    targetDistance = clampDistance(targetDistance * Math.exp(delta * 0.0012 * zoomSpeed));

    if (!interacting) {
      interacting = true;
      // Те же события, что и у OrbitControls: main.js помечает ручное управление камерой (автополёт уступает пользователю)
      controls.dispatchEvent({ type: 'start' });
    }

    killTween(tween);
    tween = tweenTo(zoomState, {
      distance: targetDistance,
      duration,
      ease,
      overwrite: true,
      onUpdate: applyDistance,
      onComplete: finish,
    });
    if (!tween) finish();
  }

  window.addEventListener('wheel', onWheel, { capture: true, passive: false });

  return {
    cancel() {
      killTween(tween);
      finish();
    },
    dispose() {
      killTween(tween);
      tween = null;
      window.removeEventListener('wheel', onWheel, { capture: true });
    },
  };
}
