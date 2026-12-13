import * as THREE from 'three';
import { configureDynamicTexture } from '../core/textures.js';
import { prepareGeometry, mergePreparedGeometries, createChamferedBoxGeometry } from '../core/geometryMerge.js';
import { formatRetroTimerClock, RETRO_TIMER_SCAN_SECONDS } from '../stages/timelineMath.js';
import { FONT_MONO, FONT_SANS, createSdfBatch, createSdfText, setSdfText } from '../core/sdfText.js';

// Битовые маски 7-сегментного индикатора: A(top)=1, B(TR)=2, C(BR)=4, D(bot)=8, E(BL)=16, F(TL)=32, G(mid)=64
const SEVEN_SEG_MASK = {
  0: 0b0111111,
  1: 0b0000110,
  2: 0b1011011,
  3: 0b1001111,
  4: 0b1100110,
  5: 0b1101101,
  6: 0b1111101,
  7: 0b0000111,
  8: 0b1111111,
  9: 0b1101111,
};

const MODE_LABELS = {
  standby: 'TIMER // READY',
  scan: 'SCAN // ACTIVE',
  windup: 'RESET // 01:00',
  flagship: 'AI // ANALYSIS',
  verdict: 'VERDICT // END',
};

function drawHorizontalSegment(ctx, x, y, len, thick) {
  const halfT = thick * 0.5;
  ctx.beginPath();
  ctx.moveTo(x + halfT, y - halfT);
  ctx.lineTo(x + len - halfT, y - halfT);
  ctx.lineTo(x + len, y);
  ctx.lineTo(x + len - halfT, y + halfT);
  ctx.lineTo(x + halfT, y + halfT);
  ctx.lineTo(x, y);
  ctx.closePath();
  ctx.fill();
}

function drawVerticalSegment(ctx, x, y, len, thick) {
  const halfT = thick * 0.5;
  ctx.beginPath();
  ctx.moveTo(x, y);
  ctx.lineTo(x + halfT, y + halfT);
  ctx.lineTo(x + halfT, y + len - halfT);
  ctx.lineTo(x, y + len);
  ctx.lineTo(x - halfT, y + len - halfT);
  ctx.lineTo(x - halfT, y + halfT);
  ctx.closePath();
  ctx.fill();
}

function drawSevenSegmentDigit(ctx, x, y, w, h, thick, mask, fillStyle) {
  const gap = 1.6;
  const halfH = h * 0.5;
  const hLen = w - gap * 2;
  const vLen = halfH - gap * 1.5;

  ctx.fillStyle = fillStyle;
  // A: верх
  if (mask & 1) drawHorizontalSegment(ctx, x + gap, y, hLen, thick);
  // B: право-верх
  if (mask & 2) drawVerticalSegment(ctx, x + w, y + gap * 0.75, vLen, thick);
  // C: право-низ
  if (mask & 4) drawVerticalSegment(ctx, x + w, y + halfH + gap * 0.75, vLen, thick);
  // D: низ
  if (mask & 8) drawHorizontalSegment(ctx, x + gap, y + h, hLen, thick);
  // E: лево-низ
  if (mask & 16) drawVerticalSegment(ctx, x, y + halfH + gap * 0.75, vLen, thick);
  // F: лево-верх
  if (mask & 32) drawVerticalSegment(ctx, x, y + gap * 0.75, vLen, thick);
  // G: середина
  if (mask & 64) drawHorizontalSegment(ctx, x + gap, y + halfH, hLen, thick);
}

/**
 * Компактный ретро-блок таймера («как колода карт») слева от платформы:
 * - 2 объединённых меша корпуса (тёмный матовый корпус с козырьком/кнопкой будильника + титан-хром рамка);
 * - 1 экран 256×128 с красными 7-сегментными цифрами в стиле электронных будильников 2000-х
 *   (generateMipmaps = false, перерисовка строго при смене отображаемого текста);
 * - плавно выстраивается слева от платформы после заставки и облёта INTRO;
 * - 0 аллокаций в кадре.
 */
export function createRetroTimerRig({
  scene,
  maxAnisotropy = 4,
  isMobile = false,
  metalTex = null,
  metalNormalTex = null,
}) {
  const root = new THREE.Group();
  root.name = 'SecudexRetroTimer';
  root.visible = false;
  scene.add(root);

  const W = 2.52;
  const H = 3.24;
  const D = 0.44;

  const baseX = isMobile ? -3.85 : -6.85;
  const baseY = isMobile ? 0.45 : 0.48;
  const baseZ = isMobile ? 3.35 : 2.75;
  // Разворачиваем корпус ощутимо сильнее в сторону камеры для идеальной читаемости
  const baseRotY = isMobile ? 0.34 : 0.44;
  const baseRotX = isMobile ? -0.04 : -0.05;
  const baseScale = isMobile ? 0.78 : 1.0;

  const bodyDarkMat = new THREE.MeshStandardMaterial({
    color: 0xffffff,
    vertexColors: true,
    roughness: 0.42,
    metalness: 0.72,
    ...(metalNormalTex ? { normalMap: metalNormalTex, normalScale: new THREE.Vector2(0.24, 0.24) } : {}),
    ...(metalTex ? { roughnessMap: metalTex } : {}),
    envMapIntensity: 1.25,
  });

  const trimChromeMat = new THREE.MeshStandardMaterial({
    color: 0xcbd8ea,
    roughness: 0.28,
    metalness: 0.88,
    envMapIntensity: 1.45,
  });

  const darkParts = [];
  const chromeParts = [];
  const _m = new THREE.Matrix4();
  const _q = new THREE.Quaternion();
  const _e = new THREE.Euler();
  const _p = new THREE.Vector3();
  const _s = new THREE.Vector3(1, 1, 1);

  function pushGeo(bucket, geo, px = 0, py = 0, pz = 0, rx = 0, ry = 0, rz = 0, vColor = null) {
    _e.set(rx, ry, rz);
    _q.setFromEuler(_e);
    _p.set(px, py, pz);
    _m.compose(_p, _q, _s);
    bucket.push(prepareGeometry(geo, _m, vColor));
    geo.dispose();
  }

  // 1. Объединённый вертикальный корпус «колода карт» (1 draw call)
  pushGeo(
    darkParts,
    createChamferedBoxGeometry(W, H, D, { corner: 0.11, edge: 0.032 }),
    0, 0, 0, 0, 0, 0,
    0x121928
  );
  // Утопленный передний козырёк-рамка дисплея
  pushGeo(darkParts, createChamferedBoxGeometry(W - 0.12, 0.095, 0.095, { corner: 0.022, edge: 0.012 }), 0, H * 0.5 - 0.06, D * 0.5 + 0.014, 0, 0, 0, 0x0b101b);
  pushGeo(darkParts, createChamferedBoxGeometry(W - 0.12, 0.095, 0.095, { corner: 0.022, edge: 0.012 }), 0, -H * 0.5 + 0.06, D * 0.5 + 0.014, 0, 0, 0, 0x0b101b);
  pushGeo(darkParts, createChamferedBoxGeometry(0.095, H - 0.22, 0.085, { corner: 0.02, edge: 0.010 }), -W * 0.5 + 0.068, 0, D * 0.5 + 0.010, 0, 0, 0, 0x0b101b);
  pushGeo(darkParts, createChamferedBoxGeometry(0.095, H - 0.22, 0.085, { corner: 0.02, edge: 0.010 }), W * 0.5 - 0.068, 0, D * 0.5 + 0.010, 0, 0, 0, 0x0b101b);
  // Верхняя широкая клавиша будильника + вертикальные боковые рифления «колоды»
  pushGeo(darkParts, createChamferedBoxGeometry(1.15, 0.08, 0.22, { corner: 0.024, edge: 0.012 }), 0, H * 0.5 + 0.032, -0.02, 0, 0, 0, 0x1e293b);
  for (let i = -4; i <= 4; i++) {
    const ry = i * 0.28;
    pushGeo(darkParts, new THREE.BoxGeometry(0.038, 0.052, D - 0.14), -W * 0.5 - 0.008, ry, 0, 0, 0, 0, 0x0b111e);
    pushGeo(darkParts, new THREE.BoxGeometry(0.038, 0.052, D - 0.14), W * 0.5 + 0.008, ry, 0, 0, 0, 0, 0x0b111e);
  }
  // Нижние резиновые ножки-подставки будильника
  for (const sx of [-0.82, 0.82]) {
    pushGeo(darkParts, createChamferedBoxGeometry(0.38, 0.068, 0.30, { corner: 0.022, edge: 0.012 }), sx, -H * 0.5 - 0.028, 0, 0, 0, 0, 0x090d16);
  }

  // 2. Объединённая металлическая окантовка корпуса (1 draw call)
  pushGeo(chromeParts, new THREE.BoxGeometry(W - 0.20, 0.026, 0.036), 0, H * 0.5 - 0.115, D * 0.5 + 0.036);
  pushGeo(chromeParts, new THREE.BoxGeometry(W - 0.20, 0.026, 0.036), 0, -H * 0.5 + 0.115, D * 0.5 + 0.036);
  pushGeo(chromeParts, new THREE.BoxGeometry(0.026, H - 0.23, 0.036), -W * 0.5 + 0.118, 0, D * 0.5 + 0.036);
  pushGeo(chromeParts, new THREE.BoxGeometry(0.026, H - 0.23, 0.036), W * 0.5 - 0.118, 0, D * 0.5 + 0.036);
  // Декоративная металлическая полоска на верхней клавише
  pushGeo(chromeParts, new THREE.BoxGeometry(0.96, 0.02, 0.05), 0, H * 0.5 + 0.074, 0.02);

  const bodyMesh = new THREE.Mesh(mergePreparedGeometries(darkParts), bodyDarkMat);
  const trimMesh = new THREE.Mesh(mergePreparedGeometries(chromeParts), trimChromeMat);
  bodyMesh.name = 'RetroTimerBody';
  trimMesh.name = 'RetroTimerTrim';
  root.add(bodyMesh, trimMesh);

  // 3. Вертикальный экран 512×640: крупные белые подписи сверху + 7-сегментный циферблат снизу (1 draw call, generateMipmaps = false)
  const screenCanvas = document.createElement('canvas');
  screenCanvas.width = 512;
  screenCanvas.height = 640;
  const screenCtx = screenCanvas.getContext('2d');
  const screenTex = new THREE.CanvasTexture(screenCanvas);
  configureDynamicTexture(screenTex, maxAnisotropy, true);

  const scrW = W - 0.28;
  const scrH = H - 0.28;
  const screenGeo = new THREE.PlaneGeometry(scrW, scrH);
  const screenMat = new THREE.MeshBasicMaterial({
    map: screenTex,
    transparent: true,
    opacity: 1,
    toneMapped: false,
  });
  const screenMesh = new THREE.Mesh(screenGeo, screenMat);
  screenMesh.name = 'RetroTimerScreen';
  screenMesh.position.set(0, 0, D * 0.5 + 0.016);
  root.add(screenMesh);

  // Векторные SDF-подписи таймера (объединены в 1 BatchedText на слое TEXT_LAYER; кегль >= 0.20)
  const scanTitleSdf = createSdfText({
    text: 'Время сканирования',
    font: FONT_SANS,
    fontSize: 0.20,
    color: '#ffffff',
    position: [0, (0.5 - 70 / 640) * scrH, 0],
    debugName: 'Таймер: Время сканирования',
    batched: true,
  });
  const scanValSdf = createSdfText({
    text: '2 часа',
    font: FONT_SANS,
    fontSize: 0.30,
    color: '#ffffff',
    neonColor: '#ff3b4a',
    neonOpacity: 0.35,
    position: [0, (0.5 - 134 / 640) * scrH, 0],
    debugName: 'Таймер: 2 часа',
    batched: true,
  });
  const analysisTitleSdf = createSdfText({
    text: 'Время анализа',
    font: FONT_SANS,
    fontSize: 0.20,
    color: '#ffffff',
    position: [0, (0.5 - 244 / 640) * scrH, 0],
    debugName: 'Таймер: Время анализа',
    batched: true,
  });
  const analysisValSdf = createSdfText({
    text: '1 час',
    font: FONT_SANS,
    fontSize: 0.30,
    color: '#ffffff',
    neonColor: '#fbbf24',
    neonOpacity: 0.35,
    position: [0, (0.5 - 308 / 640) * scrH, 0],
    debugName: 'Таймер: 1 час',
    batched: true,
  });
  const modeLabelSdf = createSdfText({
    text: MODE_LABELS.standby,
    font: FONT_MONO,
    fontSize: 0.195,
    color: '#f87171',
    anchorX: 'left',
    textAlign: 'left',
    position: [-scrW * 0.42, (0.5 - 402 / 640) * scrH, 0],
    debugName: 'Таймер: режим',
    batched: true,
  });
  const unitsSdf = createSdfText({
    text: 'HRS     MIN     SEC',
    font: FONT_MONO,
    fontSize: 0.195,
    color: '#f87171',
    position: [0, (0.5 - 594 / 640) * scrH, 0],
    debugName: 'Таймер: HRS/MIN/SEC',
    hideBelowMinPx: true,
    batched: true,
  });
  const timerSdfItems = [scanTitleSdf, scanValSdf, analysisTitleSdf, analysisValSdf, modeLabelSdf, unitsSdf];
  const timerTextBatch = createSdfBatch(timerSdfItems, {
    side: THREE.FrontSide,
    name: 'RetroTimerSdfBatch',
  });
  timerTextBatch.position.set(0, 0, 0.015);
  screenMesh.add(timerTextBatch);

  let lastDrawKey = '';
  let lastRenderedText = '';
  let redrawCount = 0;
  const _digitXs = [36, 102, 194, 260, 352, 418];
  const _colonXs = [171, 329];
  const _digits = new Int8Array(6);

  function drawClockScreen(displayText, mode = 'standby', colonOn = true) {
    const key = `${displayText}|${mode}|${colonOn ? 1 : 0}`;
    if (key === lastDrawKey) return false;
    lastDrawKey = key;
    lastRenderedText = displayText;
    redrawCount++;

    const c = screenCtx;
    const w = 512;
    const h = 640;
    c.save();
    c.setTransform(1, 0, 0, 1, 0, 0);

    // Глубокий тёмный фон вертикального табло
    c.fillStyle = '#060812';
    c.fillRect(0, 0, w, h);

    // Внешняя рамка экрана
    c.strokeStyle = 'rgba(148, 163, 184, 0.44)';
    c.lineWidth = 4;
    c.strokeRect(8, 8, w - 16, h - 16);

    const isScanPhase = mode === 'standby' || mode === 'scan';
    const isAnalysisPhase = mode === 'windup' || mode === 'flagship' || mode === 'verdict';

    // Блок 1: подложка «Время сканирования» (текст вынесен в SDF)
    c.fillStyle = isScanPhase ? 'rgba(18, 30, 56, 0.94)' : 'rgba(10, 16, 30, 0.80)';
    c.fillRect(22, 24, w - 44, 158);
    c.strokeStyle = isScanPhase ? 'rgba(248, 113, 113, 0.72)' : 'rgba(148, 163, 184, 0.28)';
    c.lineWidth = 2.5;
    c.strokeRect(22, 24, w - 44, 158);
    if (isScanPhase) {
      c.fillStyle = '#ff3b4a';
      c.fillRect(22, 24, 9, 158);
    }

    // Блок 2: подложка «Время анализа» (текст вынесен в SDF)
    c.fillStyle = isAnalysisPhase ? 'rgba(24, 24, 54, 0.94)' : 'rgba(10, 16, 30, 0.80)';
    c.fillRect(22, 198, w - 44, 158);
    c.strokeStyle = isAnalysisPhase ? 'rgba(251, 191, 36, 0.75)' : 'rgba(148, 163, 184, 0.28)';
    c.lineWidth = 2.5;
    c.strokeRect(22, 198, w - 44, 158);
    if (isAnalysisPhase) {
      c.fillStyle = '#fbbf24';
      c.fillRect(22, 198, 9, 158);
    }

    // ---------------------------------------------------------------------
    // НИЖНЯЯ ЧАСТЬ: крупное ретро 7-сегментное табло HH:MM:SS
    // ---------------------------------------------------------------------
    const ledX = 22;
    const ledY = 376;
    const ledW = w - 44;
    const ledH = 240;

    c.fillStyle = '#090204';
    c.fillRect(ledX, ledY, ledW, ledH);
    c.strokeStyle = mode === 'verdict' ? 'rgba(255, 52, 68, 0.68)' : 'rgba(185, 28, 42, 0.48)';
    c.lineWidth = 3;
    c.strokeRect(ledX, ledY, ledW, ledH);

    // LED-индикатор режима (строка режима обновляется в SDF)
    c.fillStyle = mode === 'standby' ? '#991b1b' : '#ff2a3c';
    c.fillRect(ledX + ledW - 28, ledY + 18, 14, 14);
    setSdfText(modeLabelSdf, MODE_LABELS[mode] || MODE_LABELS.standby, mode === 'standby' ? '#f87171' : '#ff5c6c');

    // 6 крупных цифр HH:MM:SS в классической 7-сегментной ретро-матрице
    const digitW = 50;
    const digitH = 122;
    const segThick = 10.5;
    const digitY = ledY + 56;

    _digits[0] = displayText.charCodeAt(0) - 48;
    _digits[1] = displayText.charCodeAt(1) - 48;
    _digits[2] = displayText.charCodeAt(3) - 48;
    _digits[3] = displayText.charCodeAt(4) - 48;
    _digits[4] = displayText.charCodeAt(6) - 48;
    _digits[5] = displayText.charCodeAt(7) - 48;

    const isBright = mode !== 'standby';
    const ghostCol = 'rgba(92, 12, 20, 0.22)';
    const glowCol = isBright ? 'rgba(255, 24, 42, 0.36)' : 'rgba(220, 38, 38, 0.24)';
    const coreCol = isBright ? '#ff293b' : '#dc2626';
    const hotCol = isBright ? '#ff99a2' : '#f87171';

    for (let i = 0; i < 6; i++) {
      const dx = _digitXs[i];
      drawSevenSegmentDigit(c, dx, digitY, digitW, digitH, segThick, 0b1111111, ghostCol);
      const mask = SEVEN_SEG_MASK[_digits[i]] ?? 0;
      if (mask) {
        drawSevenSegmentDigit(c, dx, digitY, digitW, digitH, segThick + 4.0, mask, glowCol);
        drawSevenSegmentDigit(c, dx, digitY, digitW, digitH, segThick, mask, coreCol);
        drawSevenSegmentDigit(c, dx, digitY, digitW, digitH, segThick * 0.42, mask, hotCol);
      }
    }

    // Двоеточия между HH : MM : SS
    for (let k = 0; k < 2; k++) {
      const cx = _colonXs[k];
      const topY = digitY + digitH * 0.30;
      const botY = digitY + digitH * 0.70;
      c.fillStyle = ghostCol;
      c.fillRect(cx - 5.5, topY - 5.5, 11, 11);
      c.fillRect(cx - 5.5, botY - 5.5, 11, 11);
      if (colonOn) {
        c.fillStyle = glowCol;
        c.fillRect(cx - 8, topY - 8, 16, 16);
        c.fillRect(cx - 8, botY - 8, 16, 16);
        c.fillStyle = coreCol;
        c.fillRect(cx - 5.5, topY - 5.5, 11, 11);
        c.fillRect(cx - 5.5, botY - 5.5, 11, 11);
        c.fillStyle = hotCol;
        c.fillRect(cx - 2.2, topY - 2.2, 4.4, 4.4);
        c.fillRect(cx - 2.2, botY - 2.2, 4.4, 4.4);
      }
    }

    c.restore();
    screenTex.needsUpdate = true;
    return true;
  }

  let lastFormattedSec = -1;
  let cachedClockText = formatRetroTimerClock(RETRO_TIMER_SCAN_SECONDS);
  drawClockScreen(cachedClockText, 'standby', true);
  lastFormattedSec = RETRO_TIMER_SCAN_SECONDS;

  let deploy = 0;

  function update(timerState, dt = 0, t = 0) {
    const targetDeploy = timerState?.visible ? 1 : 0;
    const safeDt = Math.min(0.1, Math.max(0, Number.isFinite(dt) ? dt : 0));
    if (safeDt > 0) {
      deploy += (targetDeploy - deploy) * (1 - Math.exp(-3.4 * safeDt));
      if (deploy < 0.005 && targetDeploy === 0) deploy = 0;
      if (deploy > 0.996 && targetDeploy === 1) deploy = 1;
    } else {
      deploy = targetDeploy;
    }

    const e = deploy * deploy * (3 - 2 * deploy);
    root.visible = e > 0.01;
    if (!root.visible) return;

    const inv = 1 - e;
    const floatY = Math.sin(t * 1.35 + 0.7) * 0.032 * e;
    root.position.set(
      baseX + 0.78 * inv,
      baseY - 0.92 * inv + floatY,
      baseZ - 0.42 * inv
    );
    root.rotation.set(
      baseRotX + 0.14 * inv,
      baseRotY - 0.45 * inv,
      0
    );
    root.scale.set(
      baseScale * (0.14 + 0.86 * e),
      baseScale * (0.08 + 0.92 * e),
      baseScale * (0.14 + 0.86 * e)
    );
    screenMat.opacity = Math.min(1, e * 1.15);

    const secInt = Math.max(0, Math.round(Number.isFinite(timerState.seconds) ? timerState.seconds : 0));
    if (secInt !== lastFormattedSec) {
      lastFormattedSec = secInt;
      cachedClockText = formatRetroTimerClock(secInt);
    }

    const mode = timerState.mode || 'standby';
    const colonOn = timerState.colonOn !== false;
    drawClockScreen(cachedClockText, mode, colonOn);
  }

  return {
    root,
    bodyMesh,
    trimMesh,
    screenMesh,
    screenTex,
    update,
    drawClockScreen,
    getLastRenderedText: () => lastRenderedText,
    getRedrawCount: () => redrawCount,
  };
}
