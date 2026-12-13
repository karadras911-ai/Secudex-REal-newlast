/**
 * Отправка ошибок и просадок FPS из браузера на сервер разработки (POST /__debug_log → debug.log).
 * Включается только при ?debug=perf; в обычном режиме возвращает пустые заглушки с нулевыми затратами.
 */

const SLOW_FRAME_THRESHOLD_MS = 33;
const MAX_VALID_FRAME_MS = 2500;
const FRAME_REPORT_WINDOW_MS = 1000;
const STAGE_SPIKE_FRAMES = 12;
const STAGE_SPIKE_MIN_MS = 20;
const STAGE_SPIKE_RATIO = 2;
const ERROR_THROTTLE_MS = 5000;
const MAX_MESSAGE_LEN = 2000;
const MAX_STACK_LEN = 4000;

function noopReporter() {
  return { enabled: false, report() {}, onFrame() {}, dispose() {} };
}

function round1(value) {
  return typeof value === 'number' && Number.isFinite(value)
    ? Math.round(value * 10) / 10
    : null;
}

function clip(value, maxLen) {
  const str = typeof value === 'string' ? value : (value === null || value === undefined ? '' : String(value));
  return str.length > maxLen ? str.slice(0, maxLen) : str;
}

function formatConsoleArg(arg) {
  if (typeof arg === 'string') return arg;
  if (arg instanceof Error) return arg.message || String(arg);
  if (arg && typeof arg === 'object') {
    try {
      return JSON.stringify(arg);
    } catch {
      return String(arg);
    }
  }
  return String(arg);
}

export function createDebugReporter({
  enabled = false,
  getStage = () => '',
  win = typeof window !== 'undefined' ? window : null,
  nav = typeof navigator !== 'undefined' ? navigator : null,
  now = () => (typeof performance !== 'undefined' && typeof performance.now === 'function' ? performance.now() : Date.now()),
  endpoint = '/__debug_log',
} = {}) {
  if (!enabled || !win) return noopReporter();

  let disposed = false;
  let lastFps = null;
  let baselineFrameMs = 0;
  let lastStage = null;
  let transitionFrom = '';
  let transitionTo = '';
  let stageFramesLeft = 0;

  let lastSlowSentAt = -Infinity;
  let pendingSlowCount = 0;
  let pendingSlowWorstMs = 0;
  let pendingSlowFps = null;
  let pendingSlowStage = '';

  const errorThrottleMap = new Map();

  function safeStage() {
    try {
      return String(getStage?.() ?? '');
    } catch {
      return '';
    }
  }

  function sendEntry(entry) {
    if (disposed) return;
    const payload = JSON.stringify({
      timestamp: new Date().toISOString(),
      type: clip(entry.type || 'unknown', 40),
      stage: clip(entry.stage ?? safeStage(), 40),
      fps: round1(entry.fps ?? lastFps),
      frameTimeMs: round1(entry.frameTimeMs),
      message: clip(entry.message || '', MAX_MESSAGE_LEN),
      stack: clip(entry.stack || '', MAX_STACK_LEN),
    });

    try {
      if (nav && typeof nav.sendBeacon === 'function' && nav.sendBeacon(endpoint, payload)) {
        return;
      }
    } catch {
      // fallback to fetch
    }

    const fetchFn = (typeof win.fetch === 'function' ? win.fetch.bind(win) : null)
      || (typeof fetch === 'function' ? fetch : null);
    if (fetchFn) {
      try {
        fetchFn(endpoint, {
          method: 'POST',
          headers: { 'Content-Type': 'text/plain;charset=UTF-8' },
          body: payload,
          keepalive: true,
        }).catch(() => {});
      } catch {
        // ignore network errors in debug telemetry
      }
    }
  }

  function sendThrottledError(type, rawMessage, stack = '') {
    if (disposed) return;
    const baseMessage = clip(rawMessage || 'Unknown error', MAX_MESSAGE_LEN - 80);
    const key = `${type}\0${baseMessage}`;
    const t = now();
    const rec = errorThrottleMap.get(key);
    if (rec && t - rec.lastSentAt < ERROR_THROTTLE_MS) {
      rec.suppressed += 1;
      return;
    }
    const suppressed = rec ? rec.suppressed : 0;
    errorThrottleMap.set(key, { lastSentAt: t, suppressed: 0 });
    const finalMessage = suppressed > 0
      ? `${baseMessage} (пропущено ещё ${suppressed} таких же)`
      : baseMessage;
    sendEntry({
      type,
      stage: safeStage(),
      fps: lastFps,
      frameTimeMs: null,
      message: finalMessage,
      stack,
    });
  }

  function flushPendingSlowFrames(t) {
    if (pendingSlowCount <= 0) return;
    lastSlowSentAt = t;
    const worst = round1(pendingSlowWorstMs);
    const count = pendingSlowCount;
    const stage = pendingSlowStage || safeStage();
    const fps = pendingSlowFps ?? lastFps;
    pendingSlowCount = 0;
    pendingSlowWorstMs = 0;
    pendingSlowFps = null;
    pendingSlowStage = '';
    sendEntry({
      type: 'slow-frame',
      stage,
      fps,
      frameTimeMs: worst,
      message: `Худший кадр ${worst} мс, медленных кадров за окно: ${count}`,
      stack: '',
    });
  }

  function onWindowError(ev) {
    const msg = ev?.message || ev?.error?.message || 'Script error';
    const file = ev?.filename || '';
    const line = ev?.lineno ? `:${ev.lineno}${ev?.colno ? `:${ev.colno}` : ''}` : '';
    const loc = file ? ` @ ${file}${line}` : '';
    const stack = typeof ev?.error?.stack === 'string' ? ev.error.stack : '';
    sendThrottledError('error', `${msg}${loc}`, stack);
  }

  function onUnhandledRejection(ev) {
    const reason = ev?.reason;
    let msg = 'Unhandled promise rejection';
    let stack = '';
    if (reason instanceof Error) {
      msg = reason.message || String(reason);
      stack = typeof reason.stack === 'string' ? reason.stack : '';
    } else if (reason !== undefined && reason !== null) {
      msg = formatConsoleArg(reason);
    }
    sendThrottledError('unhandledrejection', msg, stack);
  }

  const targetConsole = win.console || null;
  const originalConsoleError = targetConsole && typeof targetConsole.error === 'function'
    ? targetConsole.error
    : null;

  if (originalConsoleError) {
    targetConsole.error = (...args) => {
      try {
        originalConsoleError.apply(targetConsole, args);
      } finally {
        let stack = '';
        for (const arg of args) {
          if (!stack && arg instanceof Error && typeof arg.stack === 'string') {
            stack = arg.stack;
          }
        }
        sendThrottledError('console.error', args.map(formatConsoleArg).join(' '), stack);
      }
    };
  }

  function flushBeforeUnload() {
    if (pendingSlowCount > 0) flushPendingSlowFrames(now());
  }

  win.addEventListener?.('error', onWindowError);
  win.addEventListener?.('unhandledrejection', onUnhandledRejection);
  win.addEventListener?.('pagehide', flushBeforeUnload);

  return {
    enabled: true,

    report(type, message, extra = {}) {
      if (disposed) return;
      sendEntry({
        type,
        stage: extra.stage ?? safeStage(),
        fps: extra.fps ?? lastFps,
        frameTimeMs: extra.frameTimeMs ?? null,
        message,
        stack: extra.stack || '',
      });
    },

    onFrame(frameTimeMs, fps) {
      if (disposed) return;
      if (typeof fps === 'number' && Number.isFinite(fps)) lastFps = fps;
      if (win.document?.hidden) return;
      if (typeof frameTimeMs !== 'number' || !Number.isFinite(frameTimeMs) || frameTimeMs <= 0 || frameTimeMs > MAX_VALID_FRAME_MS) {
        return;
      }

      const t = now();
      const stage = safeStage();

      if (pendingSlowCount > 0 && t - lastSlowSentAt >= FRAME_REPORT_WINDOW_MS) {
        flushPendingSlowFrames(t);
      }

      if (lastStage === null) {
        lastStage = stage;
      } else if (stage !== lastStage) {
        transitionFrom = lastStage;
        transitionTo = stage;
        lastStage = stage;
        stageFramesLeft = STAGE_SPIKE_FRAMES;
      }

      let spikedThisFrame = false;
      if (stageFramesLeft > 0) {
        stageFramesLeft -= 1;
        if (
          baselineFrameMs > 0
          && frameTimeMs >= STAGE_SPIKE_MIN_MS
          && frameTimeMs >= baselineFrameMs * STAGE_SPIKE_RATIO
        ) {
          spikedThisFrame = true;
          stageFramesLeft = 0;
          sendEntry({
            type: 'stage-spike',
            stage: transitionTo || stage,
            fps: lastFps,
            frameTimeMs,
            message: `Скачок кадра на переходе ${transitionFrom} → ${transitionTo || stage}: ${round1(frameTimeMs)} мс (обычно ${round1(baselineFrameMs)} мс)`,
            stack: '',
          });
        }
      }

      if (frameTimeMs > SLOW_FRAME_THRESHOLD_MS) {
        if (t - lastSlowSentAt >= FRAME_REPORT_WINDOW_MS && pendingSlowCount === 0) {
          lastSlowSentAt = t;
          sendEntry({
            type: 'slow-frame',
            stage,
            fps: lastFps,
            frameTimeMs,
            message: `Медленный кадр ${round1(frameTimeMs)} мс, медленных кадров за окно: 1`,
            stack: '',
          });
        } else {
          pendingSlowCount += 1;
          if (frameTimeMs > pendingSlowWorstMs) {
            pendingSlowWorstMs = frameTimeMs;
            pendingSlowStage = stage;
          }
          pendingSlowFps = lastFps;
        }
      }

      if (!spikedThisFrame && frameTimeMs <= SLOW_FRAME_THRESHOLD_MS * 1.5) {
        baselineFrameMs = baselineFrameMs > 0
          ? baselineFrameMs * 0.9 + frameTimeMs * 0.1
          : frameTimeMs;
      } else if (baselineFrameMs === 0) {
        baselineFrameMs = Math.min(frameTimeMs, SLOW_FRAME_THRESHOLD_MS);
      }
    },

    dispose() {
      if (disposed) return;
      disposed = true;
      if (originalConsoleError && targetConsole) {
        targetConsole.error = originalConsoleError;
      }
      win.removeEventListener?.('error', onWindowError);
      win.removeEventListener?.('unhandledrejection', onUnhandledRejection);
      win.removeEventListener?.('pagehide', flushBeforeUnload);
      errorThrottleMap.clear();
    },
  };
}

