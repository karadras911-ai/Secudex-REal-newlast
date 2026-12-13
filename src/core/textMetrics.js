import * as THREE from 'three';

export const MIN_READABLE_CAP_CSS_PX = 10;
export const DEFAULT_CAP_HEIGHT_RATIO = 0.72;

/**
 * Проецируемая высота объекта в CSS-пикселях на расстоянии distance при заданном вертикальном FOV.
 */
export function computeScreenHeightCssPx({
  worldHeight = 0,
  distance = 1,
  fovDeg = 48,
  viewportHeightCss = 900,
} = {}) {
  if (!Number.isFinite(worldHeight) || worldHeight <= 0) return 0;
  if (!Number.isFinite(distance) || distance <= 0.001) return Infinity;
  const vh = Math.max(1, Number.isFinite(viewportHeightCss) ? viewportHeightCss : 900);
  const halfTan = Math.tan(((Number.isFinite(fovDeg) ? fovDeg : 48) * Math.PI) / 360);
  if (halfTan <= 0) return 0;
  return (worldHeight / (2 * distance * halfTan)) * vh;
}

/**
 * Высота заглавной буквы (cap height) в CSS-пикселях.
 */
export function computeCapHeightCssPx({
  fontSizeWorld = 0,
  capRatio = DEFAULT_CAP_HEIGHT_RATIO,
  distance = 1,
  fovDeg = 48,
  viewportHeightCss = 900,
} = {}) {
  return computeScreenHeightCssPx({
    worldHeight: fontSizeWorld * capRatio,
    distance,
    fovDeg,
    viewportHeightCss,
  });
}

/**
 * Минимальный мировой кегль fontSize, гарантирующий не менее minCapCssPx CSS-пикселей на заданной дистанции.
 */
export function computeMinWorldFontSize({
  minCapCssPx = MIN_READABLE_CAP_CSS_PX,
  capRatio = DEFAULT_CAP_HEIGHT_RATIO,
  distance = 16,
  fovDeg = 48,
  viewportHeightCss = 900,
} = {}) {
  const vh = Math.max(1, Number.isFinite(viewportHeightCss) ? viewportHeightCss : 900);
  const halfTan = Math.tan(((Number.isFinite(fovDeg) ? fovDeg : 48) * Math.PI) / 360);
  const safeCap = Math.max(0.1, Number.isFinite(capRatio) ? capRatio : DEFAULT_CAP_HEIGHT_RATIO);
  return ((minCapCssPx / vh) * (2 * Math.max(0.01, distance) * halfTan)) / safeCap;
}

/**
 * Отношение текселей текстуры к физическим пикселям экрана (< 1 — растягивание/мыло, > 2 — сжатие/рябь без мипмапов).
 */
export function computeTexelToPixelRatio({
  texHeightPx = 0,
  worldHeight = 0,
  distance = 1,
  fovDeg = 48,
  viewportHeightCss = 900,
  dpr = 1,
} = {}) {
  const screenCss = computeScreenHeightCssPx({ worldHeight, distance, fovDeg, viewportHeightCss });
  const screenPhys = screenCss * Math.max(1, Number.isFinite(dpr) ? dpr : 1);
  if (!Number.isFinite(screenPhys) || screenPhys <= 0.001) return 0;
  return texHeightPx / screenPhys;
}

/**
 * Правило минимального размера: скрывать ли второстепенную подпись при падении ниже порога.
 */
export function shouldHideBelowMinCapHeight({
  capCssPx = 0,
  minCapCssPx = MIN_READABLE_CAP_CSS_PX,
} = {}) {
  return !Number.isFinite(capCssPx) || capCssPx < minCapCssPx;
}

const _worldPos = new THREE.Vector3();
const _worldScale = new THREE.Vector3();
const _camPos = new THREE.Vector3();
const _camForward = new THREE.Vector3();

function isObjectChainVisible(obj) {
  for (let cur = obj; cur; cur = cur.parent || cur.userData?._batchParent || null) {
    if (!cur.visible) return false;
  }
  return true;
}

/**
 * Режим диагностики ?debug=text (Этап 0):
 * показывает для каждой видимой текстовой панели тип (SDF / Canvas), высоту заглавной буквы
 * в CSS и физических пикселях и отношение тексель/пиксель.
 */
export function createTextDebugOverlay({
  enabled = false,
  camera,
  renderer,
  getSdfEntries,
  getCanvasEntries,
  getTextLayerDpr,
  getSceneDpr,
} = {}) {
  let rootEl = null;
  let bodyEl = null;
  let headerEl = null;
  let lastUpdateMs = -Infinity;

  if (enabled && typeof document !== 'undefined' && document.body) {
    rootEl = document.createElement('aside');
    rootEl.id = 'secudex-text-debug';
    rootEl.style.cssText = [
      'position:fixed',
      'left:10px',
      'bottom:54px',
      'z-index:9999',
      'max-width:min(94vw,660px)',
      'max-height:48vh',
      'overflow:auto',
      'padding:8px 10px',
      'border-radius:8px',
      'background:rgba(4,9,22,0.92)',
      'border:1px solid rgba(56,189,248,0.55)',
      'color:#e2e8f0',
      'font:600 11px/1.35 "JetBrains Mono",monospace',
      'pointer-events:auto',
      'box-shadow:0 8px 24px rgba(0,0,0,0.65)',
    ].join(';');
    headerEl = document.createElement('div');
    headerEl.style.cssText = 'margin-bottom:6px;color:#7dd3fc;font-weight:700;';
    bodyEl = document.createElement('table');
    bodyEl.style.cssText = 'width:100%;border-collapse:collapse;font-size:11px;';
    rootEl.appendChild(headerEl);
    rootEl.appendChild(bodyEl);
    document.body.appendChild(rootEl);
  }

  function collectSnapshot() {
    if (!camera) return { rows: [], sceneDpr: 1, textDpr: 1, belowMinCount: 0 };
    const viewportH = typeof window !== 'undefined' ? Math.max(1, window.innerHeight) : 900;
    const textDpr = typeof getTextLayerDpr === 'function' ? getTextLayerDpr() : (renderer?.getPixelRatio?.() || 1);
    const sceneDpr = typeof getSceneDpr === 'function' ? getSceneDpr() : textDpr;
    const fov = camera.fov || 48;
    camera.getWorldPosition(_camPos);
    camera.getWorldDirection(_camForward);

    const rows = [];
    const sdfList = typeof getSdfEntries === 'function' ? getSdfEntries() : [];
    for (let i = 0; i < sdfList.length; i++) {
      const entry = sdfList[i];
      const mesh = entry.mesh;
      if (!mesh || !isObjectChainVisible(mesh)) continue;
      if ((mesh.fillOpacity ?? 1) <= 0.02) continue;
      if (!mesh.text || !String(mesh.text).trim()) continue;
      const batchParent = mesh.userData?._batchParent;
      if (batchParent) {
        _worldPos.copy(mesh.position).applyMatrix4(batchParent.matrixWorld);
        batchParent.getWorldScale(_worldScale);
        _worldScale.multiply(mesh.scale);
      } else {
        mesh.getWorldPosition(_worldPos);
        mesh.getWorldScale(_worldScale);
      }
      const dist = Math.max(0.1, _worldPos.distanceTo(_camPos));
      const worldFont = (mesh.fontSize || 0.2) * Math.max(0.001, Math.abs(_worldScale.y));
      const capCss = computeCapHeightCssPx({
        fontSizeWorld: worldFont,
        distance: dist,
        fovDeg: fov,
        viewportHeightCss: viewportH,
      });
      const capPhys = capCss * textDpr;
      rows.push({
        label: entry.debugName || mesh.name || String(mesh.text).slice(0, 22),
        kind: 'SDF',
        distance: Math.round(dist * 100) / 100,
        capCssPx: Math.round(capCss * 10) / 10,
        capPhysPx: Math.round(capPhys * 10) / 10,
        texelPerPixel: 'SDF',
        ok: capCss >= MIN_READABLE_CAP_CSS_PX - 0.1,
      });
    }

    const canvasList = typeof getCanvasEntries === 'function' ? getCanvasEntries() : [];
    for (let i = 0; i < canvasList.length; i++) {
      const entry = canvasList[i];
      const mesh = entry.mesh;
      if (!mesh || !isObjectChainVisible(mesh)) continue;
      const op = mesh.material?.opacity ?? 1;
      if (op <= 0.02) continue;
      mesh.getWorldPosition(_worldPos);
      mesh.getWorldScale(_worldScale);
      const dist = Math.max(0.1, _worldPos.distanceTo(_camPos));
      const worldH = (entry.worldHeight || 1) * Math.max(0.001, Math.abs(_worldScale.y));
      const texH = entry.texHeightPx || 256;
      const fontPx = entry.fontPx || 24;
      const ratio = computeTexelToPixelRatio({
        texHeightPx: texH,
        worldHeight: worldH,
        distance: dist,
        fovDeg: fov,
        viewportHeightCss: viewportH,
        dpr: sceneDpr,
      });
      const capWorld = (fontPx / Math.max(1, texH)) * worldH;
      const capCss = computeCapHeightCssPx({
        fontSizeWorld: capWorld,
        distance: dist,
        fovDeg: fov,
        viewportHeightCss: viewportH,
      });
      const capPhys = capCss * sceneDpr;
      rows.push({
        label: entry.debugName || mesh.name || 'CanvasPanel',
        kind: 'Canvas',
        distance: Math.round(dist * 100) / 100,
        capCssPx: Math.round(capCss * 10) / 10,
        capPhysPx: Math.round(capPhys * 10) / 10,
        texelPerPixel: Math.round(ratio * 100) / 100,
        ok: capCss >= MIN_READABLE_CAP_CSS_PX - 0.1,
      });
    }

    const belowMinCount = rows.filter((r) => !r.ok).length;
    return { rows, sceneDpr, textDpr, belowMinCount };
  }

  function update(nowMs = performance.now()) {
    if (!enabled || !rootEl || !bodyEl) return;
    if (nowMs - lastUpdateMs < 250) return;
    lastUpdateMs = nowMs;

    const snap = collectSnapshot();
    headerEl.textContent =
      `TEXT DEBUG • Scene DPR: ${snap.sceneDpr.toFixed(2)} | Text DPR: ${snap.textDpr.toFixed(2)} | `
      + `Visible: ${snap.rows.length} | <10px: ${snap.belowMinCount}`;

    const htmlRows = [
      '<tr style="color:#94a3b8;text-align:left;border-bottom:1px solid rgba(148,163,184,0.25)">'
      + '<th style="padding:2px 6px 2px 0">Панель</th>'
      + '<th style="padding:2px 6px">Тип</th>'
      + '<th style="padding:2px 6px">Дист.</th>'
      + '<th style="padding:2px 6px">Буква (CSS / Физ)</th>'
      + '<th style="padding:2px 6px">Тексель/Пикс</th></tr>',
    ];
    for (let i = 0; i < snap.rows.length; i++) {
      const r = snap.rows[i];
      const col = r.ok ? '#86efac' : '#fda4af';
      htmlRows.push(
        `<tr style="color:${col}">`
        + `<td style="padding:1px 6px 1px 0">${r.label}</td>`
        + `<td style="padding:1px 6px">${r.kind}</td>`
        + `<td style="padding:1px 6px">${r.distance}</td>`
        + `<td style="padding:1px 6px">${r.capCssPx}px / ${r.capPhysPx}px</td>`
        + `<td style="padding:1px 6px">${r.texelPerPixel}</td></tr>`
      );
    }
    bodyEl.innerHTML = htmlRows.join('');
  }

  return {
    enabled: Boolean(enabled),
    update,
    snapshot: collectSnapshot,
  };
}
