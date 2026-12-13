import { computeFramePerfStats } from '../stages/timelineMath.js';

/**
 * Диагностика лагов (включается только через ?debug=perf, иначе все методы — пустые функции без затрат).
 * После каждого enterStage выводит в консоль время синхронной части и длительность первых 12 кадров,
 * а также ведёт преаллоцированный кольцевой буфер интервалов кадров без аллокаций в runFrame.
 */
export function createPerfProbe(enabled = false, ringSize = 4096) {
  if (!enabled) {
    return {
      enabled: false,
      markEnterStage() {},
      onFrame() {},
      log() {},
      resetStats() {},
      getStats() {
        return { sampleCount: 0, avgFrameMs: 0, avgFps: 0, p95FrameMs: 0, maxFrameMs: 0, calls: 0, triangles: 0, dpr: 1 };
      },
    };
  }
  const capacity = Math.max(64, Math.floor(ringSize));
  const ring = new Float64Array(capacity);
  let ringIdx = 0;
  let ringCount = 0;
  let pending = null;

  return {
    enabled: true,
    markEnterStage(stage, syncMs) {
      pending = { stage, syncMs, frames: [] };
    },
    onFrame(frameMs) {
      if (Number.isFinite(frameMs) && frameMs > 0) {
        ring[ringIdx] = frameMs;
        ringIdx = (ringIdx + 1) % capacity;
        if (ringCount < capacity) ringCount++;
      }
      if (!pending) return;
      pending.frames.push(Math.round(frameMs * 10) / 10);
      if (pending.frames.length >= 12) {
        const worst = Math.max(...pending.frames);
        console.info(
          `[SECUDEX perf] enterStage(${pending.stage}): sync=${pending.syncMs.toFixed(1)}ms, ` +
          `кадры мс: ${pending.frames.join(', ')} | худший=${worst}ms`
        );
        pending = null;
      }
    },
    resetStats() {
      ringIdx = 0;
      ringCount = 0;
    },
    getStats(sceneStats = null) {
      const stats = computeFramePerfStats(ring, ringCount);
      return {
        ...stats,
        calls: sceneStats?.calls ?? 0,
        triangles: sceneStats?.triangles ?? 0,
        dpr: sceneStats?.dpr ?? 1,
        tierLabel: sceneStats?.tierLabel ?? '',
      };
    },
    log(message) {
      console.info(`[SECUDEX perf] ${message}`);
    },
  };
}
