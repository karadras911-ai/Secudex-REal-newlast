import * as THREE from 'three';
import {
  prepareGeometry,
  mergePreparedGeometries,
  createChamferedBoxGeometry,
  createChamferedPlaneGeometry,
  seg,
} from '../core/geometryMerge.js';
import { configureCrispTexture, configureUiTextTexture } from '../core/textures.js';
import {
  wrapAngleRad,
  shouldShowAssistantCallButton,
  computeAssistantStageBehavior,
  computeAssistantFlightPose,
  computeAssistantMixerBarHeight,
  computeAssistantEyeGaze,
  computeAssistantBlinkOpenness,
  getCrispCanvasWidth,
  ASSISTANT_CLICK_LOOK_DURATION_SEC,
  ASSISTANT_ACTION_BUTTON_GLANCE_SEC,
  GUIDE_BOARD_PHASES,
  isAssistantActionStage,
} from '../stages/timelineMath.js';
import { AGENT_SPECS, FLAGSHIP_POS, FLAGSHIP_RADIUS, CUBE_HALF } from '../config/constants.js';
import { STAGE_DURATIONS } from '../config/stages.js';
import {
  ASSISTANT_GUIDE_SECTIONS,
  ASSISTANT_SYSTEM_INSTRUCTION_PRESET,
  buildAssistantPhantomGreetingPrompt,
  buildAssistantResumeDialoguePrompt,
  buildAssistantSystemInstruction,
  buildGuideButtonReactionPrompt,
  pickRandomArrivalGreeting,
} from '../config/assistantPreset.js';
import { createGeminiLiveClient } from '../audio/geminiLiveClient.js';
import { tweenTo, killTween } from '../core/cameraMotion.js';

/**
 * Генерирует тонкие сатиновые керамические карты (жемчужно-белый композит + микро-шероховатость)
 * без грубых шумных треугольников (1 раз при старте).
 */
function createAssistantCeramicMaps(maxAnisotropy = 4) {
  const size = 256;
  const colCanvas = document.createElement('canvas');
  colCanvas.width = size;
  colCanvas.height = size;
  const c = colCanvas.getContext('2d');

  const rCanvas = document.createElement('canvas');
  rCanvas.width = size;
  rCanvas.height = size;
  const rc = rCanvas.getContext('2d');

  // Гладкая светлая жемчужно-керамическая база с едва заметным аэрокосмическим сатином
  const bgGrad = c.createLinearGradient(0, 0, size, size);
  bgGrad.addColorStop(0, '#f3f6fb');
  bgGrad.addColorStop(0.5, '#eaeff7');
  bgGrad.addColorStop(1, '#e3eaf4');
  c.fillStyle = bgGrad;
  c.fillRect(0, 0, size, size);

  rc.fillStyle = '#565656';
  rc.fillRect(0, 0, size, size);

  // Деликатная микро-текстура сатина без муара
  for (let i = 0; i < 650; i++) {
    const x = (i * 73) % size;
    const y = (i * 137) % size;
    const w = 14 + (i % 34);
    c.fillStyle = (i & 1) === 0 ? 'rgba(255, 255, 255, 0.08)' : 'rgba(148, 163, 184, 0.06)';
    c.fillRect(x, y, w, 1);
    rc.fillStyle = (i & 1) === 0 ? '#4e4e4e' : '#5e5e5e';
    rc.fillRect(x, y, w, 1);
  }

  const colorTex = new THREE.CanvasTexture(colCanvas);
  colorTex.wrapS = THREE.RepeatWrapping;
  colorTex.wrapT = THREE.RepeatWrapping;
  colorTex.repeat.set(1.5, 1.5);
  configureCrispTexture(colorTex, maxAnisotropy, true);

  const roughTex = new THREE.CanvasTexture(rCanvas);
  roughTex.wrapS = THREE.RepeatWrapping;
  roughTex.wrapT = THREE.RepeatWrapping;
  roughTex.repeat.set(1.5, 1.5);
  roughTex.generateMipmaps = true;
  roughTex.minFilter = THREE.LinearMipmapLinearFilter;
  roughTex.magFilter = THREE.LinearFilter;
  roughTex.anisotropy = Math.min(4, maxAnisotropy);
  roughTex.needsUpdate = true;

  return { colorTex, roughTex };
}

// Модульный гранёный профиль кибертронского шлема (гибрид автобота и десептикона, CCW)
const MECHA_HELMET_VERTS = [
  [0.0, 0.94],
  [-0.56, 0.78],
  [-1.00, 0.28],
  [-0.92, -0.34],
  [-0.58, -0.82],
  [0.58, -0.82],
  [0.92, -0.34],
  [1.00, 0.28],
  [0.56, 0.78],
];

// Точная геометрия 3-сегментного S-щита логотипа SECUDEX (как в 3D-эмблеме сцены)
const SECUDEX_SHIELD_TOP_VERTS = [
  [-0.37, 0.21], [0.0, 0.41], [0.37, 0.21], [0.37, 0.055],
  [0.205, 0.055], [0.205, 0.12], [0.0, 0.23], [-0.37, 0.03],
];
const SECUDEX_SHIELD_MID_VERTS = [
  [-0.33, -0.015], [-0.115, 0.098], [0.33, -0.105], [0.115, -0.218],
];
const SECUDEX_SHIELD_BOT_VERTS = [
  [-0.37, -0.105], [-0.205, -0.105], [-0.205, -0.195], [0.0, -0.30], [0.37, -0.115],
  [0.37, -0.21], [0.25, -0.325], [0.0, -0.435], [-0.25, -0.325], [-0.37, -0.21],
];
// Внешний бронированный контур щита для прижатой боковой подложки (CCW)
const SECUDEX_SHIELD_OUTLINE_VERTS = [
  [0.0, 0.48],
  [-0.44, 0.25],
  [-0.44, -0.24],
  [-0.29, -0.38],
  [0.0, -0.50],
  [0.29, -0.38],
  [0.44, -0.24],
  [0.44, 0.25],
];

// Модульные грани лицевой брони (правая сторона, CCW — зеркалируются для левой)
const BROW_PLATE_RIGHT_VERTS = [
  [0.19, 0.86],
  [0.18, 0.67],
  [0.45, 0.56],
  [0.77, 0.23],
  [1.04, 0.29],
  [0.59, 0.80],
];
const CHEEK_PLATE_RIGHT_VERTS = [
  [0.76, 0.17],
  [0.69, -0.25],
  [0.52, -0.62],
  [0.63, -0.78],
  [0.97, -0.35],
  [1.05, 0.22],
];
const CHIN_GUARD_VERTS = [
  [-0.46, -0.63],
  [-0.54, -0.82],
  [-0.26, -0.92],
  [0.26, -0.92],
  [0.54, -0.82],
  [0.46, -0.63],
];
const REAR_WING_RIGHT_VERTS = [
  [0.08, 0.84],
  [0.08, -0.76],
  [0.52, -0.76],
  [0.86, -0.32],
  [0.92, 0.26],
  [0.52, 0.72],
];

function getScaledVerts(baseVerts, scaleX = 1, scaleY = scaleX, mirrorX = false) {
  const out = baseVerts.map(([x, y]) => [mirrorX ? -x * scaleX : x * scaleX, y * scaleY]);
  // Зеркалирование по X инвертирует обход — возвращаем CCW для корректных нормалей
  if (mirrorX) out.reverse();
  return out;
}

function createPolygonShape(verts) {
  const shape = new THREE.Shape();
  for (let i = 0; i < verts.length; i++) {
    const [x, y] = verts[i];
    if (i === 0) shape.moveTo(x, y);
    else shape.lineTo(x, y);
  }
  shape.closePath();
  return shape;
}

function createPolygonHolePath(verts) {
  const path = new THREE.Path();
  for (let i = verts.length - 1; i >= 0; i--) {
    const [x, y] = verts[i];
    if (i === verts.length - 1) path.moveTo(x, y);
    else path.lineTo(x, y);
  }
  path.closePath();
  return path;
}

function traceSharpPolygon(target, verts) {
  for (let i = 0; i < verts.length; i++) {
    const [x, y] = verts[i];
    if (i === 0) target.moveTo(x, y);
    else target.lineTo(x, y);
  }
  target.closePath();
  return target;
}

function traceRoundedPolygon(target, verts, cornerRadius) {
  const n = verts.length;
  for (let i = 0; i < n; i++) {
    const prev = verts[(i - 1 + n) % n];
    const curr = verts[i];
    const next = verts[(i + 1) % n];
    const dx1 = prev[0] - curr[0];
    const dy1 = prev[1] - curr[1];
    const len1 = Math.hypot(dx1, dy1) || 1;
    const dx2 = next[0] - curr[0];
    const dy2 = next[1] - curr[1];
    const len2 = Math.hypot(dx2, dy2) || 1;
    const r = Math.min(cornerRadius, len1 * 0.36, len2 * 0.36);
    const pInX = curr[0] + (dx1 / len1) * r;
    const pInY = curr[1] + (dy1 / len1) * r;
    const pOutX = curr[0] + (dx2 / len2) * r;
    const pOutY = curr[1] + (dy2 / len2) * r;
    if (i === 0) target.moveTo(pInX, pInY);
    else target.lineTo(pInX, pInY);
    target.quadraticCurveTo(curr[0], curr[1], pOutX, pOutY);
  }
  target.closePath();
  return target;
}

function createRoundedPolygonShape(verts, cornerRadius) {
  return traceRoundedPolygon(new THREE.Shape(), verts, cornerRadius);
}

function createRoundedPolygonHolePath(verts, cornerRadius) {
  const reversed = verts.slice().reverse();
  return traceRoundedPolygon(new THREE.Path(), reversed, cornerRadius);
}

/**
 * Создаёт полноценно выпуклую строго гранёную (без скруглений) 3D-поверхность визора из прямых углов,
 * прямоугольников, квадратов и ромбов с объёмными гранёными призмами поверх обоих глаз.
 * Поверхность непрозрачна и имеет вертексные PBR-цвета граней для чёткого объёмного света,
 * поверх которого через emissiveMap проецируется живая мимика и анимация глаз.
 */
const _visorCol = new THREE.Color();
function createFacetedConvexVisorGeometry(baseVerts, outerScale = 0.725, innerBezelScale = 0.632, uvSpan = 0.72) {
  const positions = [];
  const uvs = [];
  const colors = [];
  const invSpan = 1 / (2 * uvSpan);

  function pushTri(a, b, c, colorHex = 0x1a2d4c) {
    // Гарантируем CCW-обход в проекции XY (все грани смотрят строго вперёд +Z)
    const crossZ = (b[0] - a[0]) * (c[1] - a[1]) - (b[1] - a[1]) * (c[0] - a[0]);
    const p1 = crossZ >= 0 ? b : c;
    const p2 = crossZ >= 0 ? c : b;
    positions.push(a[0], a[1], a[2], p1[0], p1[1], p1[2], p2[0], p2[1], p2[2]);
    uvs.push(
      0.5 + a[0] * invSpan, 0.5 + a[1] * invSpan,
      0.5 + p1[0] * invSpan, 0.5 + p1[1] * invSpan,
      0.5 + p2[0] * invSpan, 0.5 + p2[1] * invSpan
    );
    _visorCol.setHex(colorHex);
    colors.push(
      _visorCol.r, _visorCol.g, _visorCol.b,
      _visorCol.r, _visorCol.g, _visorCol.b,
      _visorCol.r, _visorCol.g, _visorCol.b
    );
  }

  function pushQuad(a, b, c, d, colorHex = 0x1a2d4c) {
    pushTri(a, b, c, colorHex);
    pushTri(a, c, d, colorHex);
  }

  // Точный 12-вершинный острый периметр визора (9 вершин шлема + 3 точные середины боковых и нижней граней)
  function buildRimRing(scale, zVal) {
    const v = getScaledVerts(baseVerts, scale);
    const midLeft = [(v[2][0] + v[3][0]) * 0.5, (v[2][1] + v[3][1]) * 0.5];
    const midBot = [(v[4][0] + v[5][0]) * 0.5, (v[4][1] + v[5][1]) * 0.5];
    const midRight = [(v[6][0] + v[7][0]) * 0.5, (v[6][1] + v[7][1]) * 0.5];
    return [
      [v[0][0], v[0][1], zVal],       // 0: верхний пик
      [v[1][0], v[1][1], zVal],       // 1: верх-лево
      [v[2][0], v[2][1], zVal],       // 2: скула-лево верх
      [midLeft[0], midLeft[1], zVal], // 3: середина левого борта
      [v[3][0], v[3][1], zVal],       // 4: скула-лево низ
      [v[4][0], v[4][1], zVal],       // 5: челюсть-лево
      [midBot[0], midBot[1], zVal],   // 6: центр низа
      [v[5][0], v[5][1], zVal],       // 7: челюсть-право
      [v[6][0], v[6][1], zVal],       // 8: скула-право низ
      [midRight[0], midRight[1], zVal], // 9: середина правого борта
      [v[7][0], v[7][1], zVal],       // 10: скула-право верх
      [v[8][0], v[8][1], zVal],       // 11: верх-право
    ];
  }

  // Полноценная выразительная выпуклость вперёд (+Z): выходит далеко вперёд за боковую броню шлема!
  const Z_RIM = 0.000;
  const Z_COLLAR = 0.010;      // стык у внутренней хром-рамки
  const Z_WING = 0.118;        // боковые ромбовидные грани щёк
  const Z_CAP_TOP = 0.122;     // верхний ромб-корона над HUD
  const Z_CAP_BOT = 0.128;     // нижний ромб под эквалайзером
  const Z_DECK = 0.165;        // основная выпуклая гранёная дека (уверенно выступает перед бронёй!)
  const Z_BRIDGE_PEAK = 0.206; // высокий центральный ромб переносицы между глазами
  const Z_EYE_MID = 0.222;     // 45° ромбовидный воротник объёмного глаза
  const Z_EYE_TOP = 0.252;     // выступающая квадратная грань оптической линзы глаза

  const EX = 0.225;   // точный центр левого (-EX) и правого (+EX) глаза на визоре
  const EY = 0.0225;  // точная линия глаз (py = 248 -> wy = +0.0225)
  const S = 0.1425;   // полусторона идеального квадрата глазницы (0.285 × 0.285)
  const X_IN = EX - S;  // 0.0825
  const X_OUT = EX + S; // 0.3675
  const Y_ET = EY + S;  // +0.165
  const Y_EB = EY - S;  // -0.120
  const Y_HUD = 0.435;
  const X_HUD = 0.260;
  const Y_EQ = -0.390;
  const X_EQ = 0.300;

  // Цвета плотных непрозрачных PBR-граней (тёмный сапфирово-титановый кристалл с читаемым светотеневым контрастом)
  const COL_RIM = 0x0d1626;
  const COL_SKIRT = 0x1b3052;
  const COL_WING = 0x223b63;
  const COL_DECK = 0x172945;
  const COL_CAP = 0x1f365c;
  const COL_BRIDGE = 0x2b4978;
  const COL_EYE_SLOPE = 0x25406b;
  const COL_EYE_DIAMOND = 0x20385e;
  const COL_EYE_TABLE = 0x101e36;

  const ring0 = buildRimRing(outerScale, Z_RIM);
  const ring1 = buildRimRing(innerBezelScale, Z_COLLAR);

  // 12-вершинный внешний периметр выпуклой гранёной деки (строго прямые углы, ромбы и квадраты)
  const dTopPeak = [0.0, 0.545, Z_CAP_TOP];
  const dHudL = [-X_HUD, Y_HUD, Z_DECK];
  const dEyeTL_L = [-X_OUT, Y_ET, Z_DECK];
  const dWingL = [-0.485, EY, Z_WING];
  const dEyeBL_L = [-X_OUT, Y_EB, Z_DECK];
  const dEqL = [-X_EQ, Y_EQ, Z_DECK];
  const dBotPeak = [0.0, -0.460, Z_CAP_BOT];
  const dEqR = [X_EQ, Y_EQ, Z_DECK];
  const dEyeBR_R = [X_OUT, Y_EB, Z_DECK];
  const dWingR = [0.485, EY, Z_WING];
  const dEyeTR_R = [X_OUT, Y_ET, Z_DECK];
  const dHudR = [X_HUD, Y_HUD, Z_DECK];

  const ring2 = [
    dTopPeak, dHudL, dEyeTL_L, dWingL, dEyeBL_L, dEqL,
    dBotPeak, dEqR, dEyeBR_R, dWingR, dEyeTR_R, dHudR,
  ];

  // 1. Внешний посадочный пояс (ring0 -> ring1) и 12 крутых выпуклых гранёных скосов (ring1 -> ring2)
  for (let i = 0; i < 12; i++) {
    const ni = (i + 1) % 12;
    pushQuad(ring0[i], ring0[ni], ring1[ni], ring1[i], COL_RIM);
    pushQuad(ring1[i], ring1[ni], ring2[ni], ring2[i], COL_SKIRT);
  }

  // 2. Общие вершины границ квадратов глаз и центрального ромба переносицы (ноль T-стыков!)
  const pEyeL_T = [-EX, Y_ET, Z_DECK];
  const pEyeL_B = [-EX, Y_EB, Z_DECK];
  const pEyeL_L = [-X_OUT, EY, Z_DECK];
  const pEyeL_R = [-X_IN, EY, Z_DECK];
  const pEyeL_TR = [-X_IN, Y_ET, Z_DECK];
  const pEyeL_BR = [-X_IN, Y_EB, Z_DECK];

  const pEyeR_T = [EX, Y_ET, Z_DECK];
  const pEyeR_B = [EX, Y_EB, Z_DECK];
  const pEyeR_L = [X_IN, EY, Z_DECK];
  const pEyeR_R = [X_OUT, EY, Z_DECK];
  const pEyeR_TL = [X_IN, Y_ET, Z_DECK];
  const pEyeR_BL = [X_IN, Y_EB, Z_DECK];

  const pMid_T = [0, Y_ET, Z_DECK];
  const pMid_B = [0, Y_EB, Z_DECK];
  const pMid_C = [0, EY, Z_BRIDGE_PEAK];

  const pHud_LIn = [-X_IN, Y_HUD, Z_DECK];
  const pHud_C = [0, Y_HUD, Z_DECK];
  const pHud_RIn = [X_IN, Y_HUD, Z_DECK];

  const pEq_LIn = [-X_IN, Y_EQ, Z_DECK];
  const pEq_C = [0, Y_EQ, Z_DECK];
  const pEq_RIn = [X_IN, Y_EQ, Z_DECK];

  // 3. Боковые ромбовидные грани щёк (снаружи квадратов глаз)
  pushTri(dEyeTL_L, dWingL, pEyeL_L, COL_WING);
  pushTri(pEyeL_L, dWingL, dEyeBL_L, COL_WING);
  pushTri(dEyeTR_R, pEyeR_R, dWingR, COL_WING);
  pushTri(pEyeR_R, dEyeBR_R, dWingR, COL_WING);

  // 4. Центральный выпуклый ромб переносицы между глазами + 4 прямых угла его квадратного обрамления
  pushTri(pMid_T, pEyeL_R, pMid_C, COL_BRIDGE);
  pushTri(pEyeL_R, pMid_B, pMid_C, COL_BRIDGE);
  pushTri(pMid_B, pEyeR_L, pMid_C, COL_BRIDGE);
  pushTri(pEyeR_L, pMid_T, pMid_C, COL_BRIDGE);
  pushTri(pEyeL_TR, pEyeL_R, pMid_T, COL_DECK);
  pushTri(pEyeL_R, pEyeL_BR, pMid_B, COL_DECK);
  pushTri(pMid_B, pEyeR_BL, pEyeR_L, COL_DECK);
  pushTri(pMid_T, pEyeR_L, pEyeR_TL, COL_DECK);

  // 5. Верхнее прямоугольно-квадратное плато HUD + верхний ромбовидный скос
  pushQuad(dHudL, pEyeL_T, pEyeL_TR, pHud_LIn, COL_DECK);
  pushTri(dHudL, dEyeTL_L, pEyeL_T, COL_DECK);
  pushQuad(pHud_LIn, pEyeL_TR, pMid_T, pHud_C, COL_DECK);
  pushQuad(pHud_C, pMid_T, pEyeR_TL, pHud_RIn, COL_DECK);
  pushQuad(pHud_RIn, pEyeR_TL, pEyeR_T, dHudR, COL_DECK);
  pushTri(dHudR, pEyeR_T, dEyeTR_R, COL_DECK);
  // Верхний ромб-корона над HUD
  pushTri(dTopPeak, dHudL, pHud_LIn, COL_CAP);
  pushTri(dTopPeak, pHud_LIn, pHud_C, COL_CAP);
  pushTri(dTopPeak, pHud_C, pHud_RIn, COL_CAP);
  pushTri(dTopPeak, pHud_RIn, dHudR, COL_CAP);

  // 6. Нижнее прямоугольно-квадратное плато эквалайзера + нижний ромбовидный скос
  pushTri(dEyeBL_L, dEqL, pEyeL_B, COL_DECK);
  pushQuad(pEyeL_B, dEqL, pEq_LIn, pEyeL_BR, COL_DECK);
  pushQuad(pEyeL_BR, pEq_LIn, pEq_C, pMid_B, COL_DECK);
  pushQuad(pMid_B, pEq_C, pEq_RIn, pEyeR_BL, COL_DECK);
  pushQuad(pEyeR_BL, pEq_RIn, dEqR, pEyeR_B, COL_DECK);
  pushTri(pEyeR_B, dEqR, dEyeBR_R, COL_DECK);
  // Нижний ромб-скос под эквалайзером
  pushTri(dBotPeak, pEq_LIn, dEqL, COL_CAP);
  pushTri(dBotPeak, pEq_C, pEq_LIn, COL_CAP);
  pushTri(dBotPeak, pEq_RIn, pEq_C, COL_CAP);
  pushTri(dBotPeak, dEqR, pEq_RIn, COL_CAP);

  // 7. Два симметричных 3D-объёмных гранёных глаза:
  //    квадратное основание (Z_DECK) -> выпуклый 45° ромб (Z_EYE_MID) -> передний квадрат линзы (Z_EYE_TOP)
  const D = 0.114; // полудиагональ 45° ромба глаза
  const P = 0.068; // полусторона передней квадратной грани глаза (прямые углы 90°)

  function buildVolumetricFacetedEye(cx, cy, sqTL, sqT, sqTR, sqR, sqBR, sqB, sqBL, sqL) {
    // Средний 45° ромб (выпуклый гранёный воротник глаза)
    const dT = [cx, cy + D, Z_EYE_MID];
    const dR = [cx + D, cy, Z_EYE_MID];
    const dB = [cx, cy - D, Z_EYE_MID];
    const dL = [cx - D, cy, Z_EYE_MID];

    // Передний выступающий квадрат (90° углы поверх зрачка и радужки)
    const pTL = [cx - P, cy + P, Z_EYE_TOP];
    const pTR = [cx + P, cy + P, Z_EYE_TOP];
    const pBR = [cx + P, cy - P, Z_EYE_TOP];
    const pBL = [cx - P, cy - P, Z_EYE_TOP];

    // Внешний гранёный переход: квадрат основания -> 45° ромб
    pushTri(sqTL, sqL, dL, COL_EYE_SLOPE);
    pushTri(sqTL, dL, dT, COL_EYE_SLOPE);
    pushTri(sqTL, dT, sqT, COL_EYE_SLOPE);

    pushTri(sqTR, sqT, dT, COL_EYE_SLOPE);
    pushTri(sqTR, dT, dR, COL_EYE_SLOPE);
    pushTri(sqTR, dR, sqR, COL_EYE_SLOPE);

    pushTri(sqBR, sqR, dR, COL_EYE_SLOPE);
    pushTri(sqBR, dR, dB, COL_EYE_SLOPE);
    pushTri(sqBR, dB, sqB, COL_EYE_SLOPE);

    pushTri(sqBL, sqB, dB, COL_EYE_SLOPE);
    pushTri(sqBL, dB, dL, COL_EYE_SLOPE);
    pushTri(sqBL, dL, sqL, COL_EYE_SLOPE);

    // Верхний гранёный переход: 45° ромб -> передний квадрат линзы (чистые ромбы и прямые грани)
    pushTri(dT, pTL, pTR, COL_EYE_DIAMOND);
    pushTri(dT, dL, pTL, COL_EYE_DIAMOND);
    pushTri(dR, pTR, pBR, COL_EYE_DIAMOND);
    pushTri(dR, dT, pTR, COL_EYE_DIAMOND);
    pushTri(dB, pBR, pBL, COL_EYE_DIAMOND);
    pushTri(dB, dR, pBR, COL_EYE_DIAMOND);
    pushTri(dL, pBL, pTL, COL_EYE_DIAMOND);
    pushTri(dL, dB, pBL, COL_EYE_DIAMOND);

    // Передняя плоская квадратная грань линзы (глубокий оптический обсидиан для макс. контраста глаз и зрачков)
    pushQuad(pTL, pBL, pBR, pTR, COL_EYE_TABLE);
  }

  // Левый объёмный гранёный глаз
  buildVolumetricFacetedEye(-EX, EY, dEyeTL_L, pEyeL_T, pEyeL_TR, pEyeL_R, pEyeL_BR, pEyeL_B, dEyeBL_L, pEyeL_L);
  // Правый объёмный гранёный глаз
  buildVolumetricFacetedEye(EX, EY, pEyeR_TL, pEyeR_T, dEyeTR_R, pEyeR_R, dEyeBR_R, pEyeR_B, pEyeR_BL, pEyeR_L);

  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
  geo.setAttribute('uv', new THREE.Float32BufferAttribute(uvs, 2));
  geo.setAttribute('color', new THREE.Float32BufferAttribute(colors, 3));
  // Неиндексированная геометрия -> computeVertexNormals() даёт бритвенно чёткие плоские нормали каждой грани!
  geo.computeVertexNormals();
  geo.computeBoundingSphere();
  return geo;
}

/**
 * Генерирует единый непрозрачный 3D-меш твёрдых металлических рёбер вдоль всех изломов граней (>14°)
 * выпуклого визора (V-образные рельефные рёбра жёсткости: 1 draw call, ноль прозрачности, ноль работы в кадре).
 */
function createSolidFacetRibsGeometry(visorGeo, thresholdAngle = 14) {
  const edgesGeo = new THREE.EdgesGeometry(visorGeo, thresholdAngle);
  const ePos = edgesGeo.getAttribute('position');
  const positions = [];
  const colors = [];

  const a = new THREE.Vector3();
  const b = new THREE.Vector3();
  const mid = new THREE.Vector3();
  const dir = new THREE.Vector3();
  const out = new THREE.Vector3();
  const side = new THREE.Vector3();

  const hw = 0.0046;      // полуширина металлического ребра
  const rh = 0.0064;      // высота гребня ребра над плоскостью граней
  const baseOff = -0.0018; // лёгкое заглубление основания ребра в поверхность (исключает зазоры)

  function pushFace(p0, p1, p2, col) {
    positions.push(p0.x, p0.y, p0.z, p1.x, p1.y, p1.z, p2.x, p2.y, p2.z);
    colors.push(col.r, col.g, col.b, col.r, col.g, col.b, col.r, col.g, col.b);
  }

  const colOuter = new THREE.Color(0x526784);
  const colEyeRib = new THREE.Color(0x8da4c2);
  const pAL = new THREE.Vector3();
  const pAT = new THREE.Vector3();
  const pAR = new THREE.Vector3();
  const pBL = new THREE.Vector3();
  const pBT = new THREE.Vector3();
  const pBR = new THREE.Vector3();

  for (let i = 0; i < ePos.count; i += 2) {
    a.fromBufferAttribute(ePos, i);
    b.fromBufferAttribute(ePos, i + 1);
    // Пропускаем скрытый внешний контур ring0 за хром-рамкой
    if (a.z <= 0.003 && b.z <= 0.003) continue;

    dir.subVectors(b, a);
    const len = dir.length();
    if (len < 1e-4) continue;
    dir.multiplyScalar(1 / len);

    mid.addVectors(a, b).multiplyScalar(0.5);
    out.set(mid.x * 0.30, mid.y * 0.30, 1.0).normalize();
    side.crossVectors(out, dir);
    if (side.lengthSq() < 1e-6) continue;
    side.normalize();

    pAL.copy(a).addScaledVector(side, -hw).addScaledVector(out, baseOff);
    pAT.copy(a).addScaledVector(out, rh);
    pAR.copy(a).addScaledVector(side, hw).addScaledVector(out, baseOff);

    pBL.copy(b).addScaledVector(side, -hw).addScaledVector(out, baseOff);
    pBT.copy(b).addScaledVector(out, rh);
    pBR.copy(b).addScaledVector(side, hw).addScaledVector(out, baseOff);

    const col = mid.z > 0.175 ? colEyeRib : colOuter;
    // Левый и правый скосы металлического ребра (4 треугольника на ребро)
    pushFace(pAL, pBL, pBT, col);
    pushFace(pAL, pBT, pAT, col);
    pushFace(pAT, pBT, pBR, col);
    pushFace(pAT, pBR, pAR, col);
  }

  edgesGeo.dispose();

  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
  geo.setAttribute('color', new THREE.Float32BufferAttribute(colors, 3));
  const uvArr = new Float32Array((positions.length / 3) * 2);
  geo.setAttribute('uv', new THREE.BufferAttribute(uvArr, 2));
  geo.computeVertexNormals();
  geo.computeBoundingSphere();
  return geo;
}

/**
 * Создаёт литой гранёный 3D-сегмент щита S логотипа SECUDEX с градиентной вертексной окраской
 * (сохраняет точный силуэт фирменного логотипа SECUDEX и готов к слиянию в один draw call).
 */
const _shieldColA = new THREE.Color();
const _shieldColB = new THREE.Color();
const _shieldColMix = new THREE.Color();
function createSculptedShieldSegmentGeo(
  points,
  scale = 1,
  colHexA = 0x67e8f9,
  colHexB = 0x2563eb,
  gradDirX = 0.8,
  gradDirY = -0.55,
  depth = 0.042,
  bevelThickness = 0.011,
  bevelSize = 0.008
) {
  const scaledPts = points.map(([x, y]) => [x * scale, y * scale]);
  const shape = createPolygonShape(scaledPts);
  const extruded = new THREE.ExtrudeGeometry(shape, {
    depth,
    bevelEnabled: true,
    bevelThickness,
    bevelSize,
    bevelSegments: 2,
    curveSegments: 1,
  });
  const geo = extruded.index ? extruded.toNonIndexed() : extruded;
  if (geo !== extruded) extruded.dispose();
  geo.computeVertexNormals();

  const pos = geo.getAttribute('position');
  const norm = geo.getAttribute('normal');
  const cols = new Float32Array(pos.count * 3);
  const uvArr = new Float32Array(pos.count * 2);
  const invScale = 1 / Math.max(0.001, scale);
  _shieldColA.setHex(colHexA);
  _shieldColB.setHex(colHexB);

  for (let i = 0; i < pos.count; i++) {
    const px = pos.getX(i) * invScale;
    const py = pos.getY(i) * invScale;
    const nz = norm.getZ(i);
    const proj = (px * gradDirX + py * gradDirY) * 1.35 + 0.5;
    const gT = Math.min(1, Math.max(0, proj));
    _shieldColMix.lerpColors(_shieldColA, _shieldColB, gT);
    const facetShade = Math.abs(nz) > 0.72 ? 1.08 : 0.72;
    cols[i * 3] = Math.min(1, _shieldColMix.r * facetShade);
    cols[i * 3 + 1] = Math.min(1, _shieldColMix.g * facetShade);
    cols[i * 3 + 2] = Math.min(1, _shieldColMix.b * facetShade);
    uvArr[i * 2] = px + 0.5;
    uvArr[i * 2 + 1] = py + 0.5;
  }
  geo.setAttribute('color', new THREE.BufferAttribute(cols, 3));
  geo.setAttribute('uv', new THREE.BufferAttribute(uvArr, 2));
  geo.computeBoundingSphere();
  return geo;
}

/**
 * Создаёт компактный предрендеренный спрайт одной светящейся OLED-точки (для быстрой матрицы глаз без shadowBlur).
 */
function createLedDotSprite(coreColor, midColor, haloColor) {
  const s = 24;
  const c = document.createElement('canvas');
  c.width = s;
  c.height = s;
  const ctx = c.getContext('2d');
  const half = s * 0.5;
  const g = ctx.createRadialGradient(half, half, 0.8, half, half, half);
  g.addColorStop(0.0, coreColor);
  g.addColorStop(0.32, midColor);
  g.addColorStop(0.62, haloColor);
  g.addColorStop(1.0, 'rgba(0, 0, 0, 0)');
  ctx.fillStyle = g;
  ctx.fillRect(0, 0, s, s);
  return c;
}

function createHoloBeamShaderMat(colorHex = 0x38bdf8) {
  return new THREE.ShaderMaterial({
    uniforms: {
      uTime: { value: 0 },
      uOpacity: { value: 0 },
      uColor: { value: new THREE.Color(colorHex) },
    },
    vertexShader: `
      varying vec2 vUv;
      void main() {
        vUv = uv;
        gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
      }
    `,
    fragmentShader: `
      uniform float uTime;
      uniform float uOpacity;
      uniform vec3 uColor;
      varying vec2 vUv;
      void main() {
        float along = smoothstep(0.0, 0.08, vUv.y) * smoothstep(1.0, 0.08, vUv.y);
        float across = smoothstep(0.0, 0.16, vUv.x) * smoothstep(1.0, 0.84, vUv.x);
        float scan = 0.78 + 0.22 * sin(vUv.y * 28.0 - uTime * 5.2);
        float filament = 0.82 + 0.18 * sin(vUv.x * 22.0);
        float sourceHot = (1.0 - vUv.y) * 0.55;
        float alpha = along * across * scan * filament * 0.25 * uOpacity;
        if (alpha < 0.004) discard;
        gl_FragColor = vec4(uColor * (1.1 + sourceHot), alpha);
      }
    `,
    transparent: true,
    blending: THREE.AdditiveBlending,
    depthWrite: false,
    side: THREE.DoubleSide,
    fog: false,
    toneMapped: false,
  });
}

function chamferRectPath(ctx, x, y, w, h, r) {
  ctx.beginPath();
  ctx.moveTo(x + r, y);
  ctx.lineTo(x + w - r, y);
  ctx.lineTo(x + w, y + r);
  ctx.lineTo(x + w, y + h - r);
  ctx.lineTo(x + w - r, y + h);
  ctx.lineTo(x + r, y + h);
  ctx.lineTo(x, y + h - r);
  ctx.lineTo(x, y + r);
  ctx.closePath();
}

/**
 * Создаёт:
 * 1) Проекционную кнопку «ВЫЗВАТЬ ПОМОЩНИКА», вылетающую из круглой линзы правой башни после облёта INTRO.
 * 2) Модульного кибертронского 3D ИИ-помощника (гибрид автобота и десептикона):
 *    - многослойная модульная броня (жемчужно-титановые пластины + тёмный графитово-стальной эндоскелет,
 *      центральный командирский гребень, скошенные височные плавники-рога и гранёный подбородок) в прежнем габарите (±20%);
 *    - прижатые к бокам на месте ушей объёмные 3-сегментные щиты «S» логотипа SECUDEX (строго боковая ориентация ±90°, видны при взгляде сбоку);
 *    - утопленный глянцевый угловатый OLED-визор с живыми матричными LED-глазами, верхними HUD-иконками и живым голосовым эквалайзером;
 *    - ровную голографическую проекцию с кнопкой микрофона и кнопкой закрытия (✕);
 *    - полный 360° разворот к действию каждого шага сцены или к камере (плюс следование за камерой и клик по корпусу);
 *    - при первом нажатии на микрофон — перелёт зелёной голографической проекции микрофона на бок основной панели;
 *    - весомый перспективный подлёт из дальнего космоса (3.6 с) и обратный перспективный отлёт при закрытии (2.6 с).
 */
export function createAssistantRig({
  scene,
  camera,
  domElement,
  controls,
  deviceProfile,
  maxAnisotropy = 4,
  isMobile = false,
  metalTex,
  metalNormalTex,
  pointSpriteTex,
  cubeRig,
  roboMenuRig = null,
  apiKeyController = null,
  sessionActionLog = null,
  state,
  voicePlayer,
  sfx,
}) {
  const SANS = '"Segoe UI", "Inter", system-ui, sans-serif';
  const MONO = '"JetBrains Mono", "Consolas", monospace';
  const _isLightProfile = deviceProfile?.tier === 'mobile' || deviceProfile?.tier === 'laptop';
  const MONOLITH_SCALE = isMobile ? 1.06 : 1.18;

  // Материалы: сатиновая титано-керамическая броня автобота, тёмный графитовый металл каркаса и десептикон-панелей, хром-титан и энерго-акценты
  const ceramicMaps = createAssistantCeramicMaps(maxAnisotropy);
  const activeRough = ceramicMaps.roughTex || metalTex || null;

  const armorMat = new THREE.MeshStandardMaterial({
    color: 0xffffff,
    vertexColors: true,
    map: ceramicMaps.colorTex,
    roughness: 0.25,
    metalness: 0.44,
    ...(activeRough ? { roughnessMap: activeRough } : {}),
    envMapIntensity: 1.48,
  });
  const darkMetalMat = new THREE.MeshStandardMaterial({
    color: 0xffffff,
    vertexColors: true,
    roughness: 0.34,
    metalness: 0.80,
    ...(metalNormalTex ? { normalMap: metalNormalTex, normalScale: new THREE.Vector2(0.18, 0.18) } : {}),
    envMapIntensity: 1.55,
  });
  // Полированный сатиновый хром-титан для внутреннего металлического контура лица и модульных фиксаторов
  const visorChromeMat = new THREE.MeshStandardMaterial({
    color: 0xffffff,
    vertexColors: true,
    roughness: 0.16,
    metalness: 0.94,
    ...(metalNormalTex ? { normalMap: metalNormalTex, normalScale: new THREE.Vector2(0.16, 0.16) } : {}),
    ...(metalTex ? { roughnessMap: metalTex } : {}),
    envMapIntensity: 1.95,
  });
  const glowMat = new THREE.MeshStandardMaterial({
    color: 0xbae6fd,
    emissive: 0x38bdf8,
    emissiveIntensity: 1.75,
    roughness: 0.18,
    metalness: 0.10,
    envMapIntensity: 0.45,
    toneMapped: false,
  });
  // Фиолетово-индиговый энерго-акцент десептикона для внутренних канавок гребня и заднего реактора
  const decepticonGlowMat = new THREE.MeshStandardMaterial({
    color: 0xd8b4fe,
    emissive: 0x8b5cf6,
    emissiveIntensity: 1.32,
    roughness: 0.20,
    metalness: 0.12,
    envMapIntensity: 0.45,
    toneMapped: false,
  });
  // Литой анодированный металл для боковых 3D-щитов S логотипа SECUDEX (градиент cyan -> blue -> violet)
  const shieldEmblemMat = new THREE.MeshStandardMaterial({
    color: 0xffffff,
    vertexColors: true,
    roughness: 0.22,
    metalness: 0.78,
    emissive: 0x1d4ed8,
    emissiveIntensity: 0.40,
    ...(metalNormalTex ? { normalMap: metalNormalTex, normalScale: new THREE.Vector2(0.14, 0.14) } : {}),
    envMapIntensity: 1.85,
  });

  // =========================================================================
  // 1. МОДУЛЬНЫЙ КИБЕРТРОНСКИЙ 3D ИИ-ПОМОЩНИК (АВТОБОТ + ДЕСЕПТИКОН + БОКОВЫЕ ЩИТЫ SECUDEX S + OLED-ВИЗОР)
  // =========================================================================
  const assistantGroup = new THREE.Group();
  assistantGroup.name = 'SecudexVoiceAssistant';
  // Порядок YXZ: полный 360° разворот (yaw) вокруг вертикали без завала горизонта
  assistantGroup.rotation.order = 'YXZ';
  assistantGroup.visible = false;
  scene.add(assistantGroup);

  const bodyPivot = new THREE.Group();
  bodyPivot.scale.setScalar(MONOLITH_SCALE);
  assistantGroup.add(bodyPivot);

  const armorParts = [];
  const darkParts = [];
  const chromeParts = [];
  const glowParts = [];
  const violetGlowParts = [];

  const _m = new THREE.Matrix4();
  const _q = new THREE.Quaternion();
  const _e = new THREE.Euler();
  const _p = new THREE.Vector3();
  const _s = new THREE.Vector3(1, 1, 1);

  function pushPart(list, geo, px = 0, py = 0, pz = 0, rx = 0, ry = 0, rz = 0, colorHex = 0xeef2f7, sx = 1, sy = 1, sz = 1) {
    _e.set(rx, ry, rz);
    _q.setFromEuler(_e);
    _p.set(px, py, pz);
    _s.set(sx, sy, sz);
    _m.compose(_p, _q, _s);
    list.push(prepareGeometry(geo, _m, colorHex));
    geo.dispose();
  }

  const mechaCurveSegs = 3;
  const bevelSegs = _isLightProfile ? 2 : 3;

  // 1.1 Внутренний тёмный титано-графитовый эндоскелет (виден в межплитных швах, на боковинах и строго позади визора)
  const coreDarkGeo = new THREE.ExtrudeGeometry(
    createRoundedPolygonShape(getScaledVerts(MECHA_HELMET_VERTS, 0.92), 0.042),
    {
      depth: 0.36,
      bevelEnabled: true,
      bevelThickness: 0.032,
      bevelSize: 0.026,
      bevelSegments: 2,
      curveSegments: mechaCurveSegs,
    }
  );
  pushPart(darkParts, coreDarkGeo, 0, 0, -0.215, 0, 0, 0, 0x161f2e);

  // Базовый тёмно-стальной подслой лицевого каркаса (образует глубокие модульные зазоры между светлыми бронепластинами)
  const subFrameShape = createRoundedPolygonShape(getScaledVerts(MECHA_HELMET_VERTS, 0.97), 0.044);
  subFrameShape.holes.push(createRoundedPolygonHolePath(getScaledVerts(MECHA_HELMET_VERTS, 0.76), 0.040));
  const subFrameGeo = new THREE.ExtrudeGeometry(subFrameShape, {
    depth: 0.14,
    bevelEnabled: true,
    bevelThickness: 0.026,
    bevelSize: 0.020,
    bevelSegments: 2,
    curveSegments: mechaCurveSegs,
  });
  pushPart(darkParts, subFrameGeo, 0, 0, 0.075, 0, 0, 0, 0x202b3d);

  // Внутренняя тёмная строго гранёная рама-туннель визора (без скруглений)
  const visorBezelShape = createPolygonShape(getScaledVerts(MECHA_HELMET_VERTS, 0.765));
  visorBezelShape.holes.push(createPolygonHolePath(getScaledVerts(MECHA_HELMET_VERTS, 0.708)));
  const visorBezelGeo = new THREE.ExtrudeGeometry(visorBezelShape, {
    depth: 0.085,
    bevelEnabled: true,
    bevelThickness: 0.016,
    bevelSize: 0.012,
    bevelSegments: 1,
    curveSegments: 1,
  });
  pushPart(darkParts, visorBezelGeo, 0, 0, 0.168, 0, 0, 0, 0x0f1623);

  // 1.2 Модульные гранёные пластины лицевой брони (разделённые надбровья, челюстные скулы-мандибулы и подбородочный щиток)
  [-1, 1].forEach((sideSign) => {
    const isLeft = sideSign < 0;

    // Верхняя надбровная титановая бронепластина (со скосом в стиле шлема автобота/десептикона)
    const browVerts = getScaledVerts(BROW_PLATE_RIGHT_VERTS, 1.0, 1.0, isLeft);
    const browGeo = new THREE.ExtrudeGeometry(createPolygonShape(browVerts), {
      depth: 0.105,
      bevelEnabled: true,
      bevelThickness: 0.030,
      bevelSize: 0.022,
      bevelSegments: bevelSegs,
      curveSegments: 1,
    });
    pushPart(armorParts, browGeo, 0, 0, 0.168, 0, 0, 0, 0xeef4fb);

    // Тёмная накладка десептикон-надбровья и скошенная неоновая энерго-щель на виске
    const browSlopeAngle = Math.atan2(0.51, 0.45);
    pushPart(
      darkParts,
      createChamferedBoxGeometry(0.28, 0.068, 0.046, { corner: 0.010, edge: 0.006 }),
      sideSign * 0.56, 0.59, 0.292,
      0, sideSign * -0.14, -sideSign * browSlopeAngle,
      0x1d2738
    );
    pushPart(
      glowParts,
      createChamferedBoxGeometry(0.20, 0.020, 0.028, { corner: 0.005, edge: 0.003 }),
      sideSign * 0.56, 0.59, 0.314,
      0, sideSign * -0.14, -sideSign * browSlopeAngle,
      0x7dd3fc
    );

    // Боковая гранёная скула-мандибула (модульная пластина с зазором от надбровья и подбородка)
    const cheekVerts = getScaledVerts(CHEEK_PLATE_RIGHT_VERTS, 1.0, 1.0, isLeft);
    const cheekGeo = new THREE.ExtrudeGeometry(createPolygonShape(cheekVerts), {
      depth: 0.125,
      bevelEnabled: true,
      bevelThickness: 0.030,
      bevelSize: 0.022,
      bevelSegments: bevelSegs,
      curveSegments: 1,
    });
    pushPart(armorParts, cheekGeo, 0, 0, 0.155, 0, 0, 0, 0xe3ebf6);

    // Накладная тёмно-стальная скуловая броня десептикона с угловыми вентиляционными прорезями
    pushPart(
      darkParts,
      createChamferedBoxGeometry(0.22, 0.44, 0.095, { corner: 0.026, edge: 0.012 }),
      sideSign * 0.89, -0.15, 0.255,
      0.04, sideSign * -0.26, sideSign * -0.14,
      0x253145
    );
    for (let v = 0; v < 3; v++) {
      const vy = -0.05 - v * 0.095;
      pushPart(
        darkParts,
        new THREE.BoxGeometry(0.11, 0.024, 0.042),
        sideSign * (0.875 - v * 0.014), vy, 0.296,
        0, sideSign * -0.26, sideSign * -0.28,
        0x0b101b
      );
    }
    // Вертикальная светящаяся микро-щель в стыке скулы
    pushPart(
      glowParts,
      createChamferedBoxGeometry(0.022, 0.16, 0.024, { corner: 0.005, edge: 0.003 }),
      sideSign * 0.77, -0.12, 0.305,
      0, sideSign * -0.18, sideSign * -0.12,
      0x7dd3fc
    );

    // Фрезерованный хром-титановый силовой замок между надбровьем и скулой + боковая силовая рельса каркаса
    pushPart(
      chromeParts,
      createChamferedBoxGeometry(0.14, 0.052, 0.055, { corner: 0.010, edge: 0.005 }),
      sideSign * 0.90, 0.24, 0.278,
      0, sideSign * -0.22, sideSign * 0.16,
      0xdce6f2
    );
    pushPart(
      darkParts,
      createChamferedBoxGeometry(0.16, 0.78, 0.36, { corner: 0.032, edge: 0.012 }),
      sideSign * 0.96, 0.04, -0.04,
      0, 0, sideSign * -0.05,
      0x1a2333
    );
    // Вентиляционные рёбра на нижней боковой щеке эндоскелета
    for (let v = 0; v < 3; v++) {
      pushPart(
        darkParts,
        new THREE.BoxGeometry(0.036, 0.044, 0.18),
        sideSign * (0.88 - v * 0.045), -0.46 - v * 0.085, 0.02,
        0, 0, sideSign * -0.46,
        0x0d1320
      );
    }
  });

  // Модульный подбородочный блок (гранёная броня автобота + острая накладка десептикона + 3 энерго-щели)
  const chinGuardGeo = new THREE.ExtrudeGeometry(createPolygonShape(CHIN_GUARD_VERTS), {
    depth: 0.135,
    bevelEnabled: true,
    bevelThickness: 0.028,
    bevelSize: 0.020,
    bevelSegments: bevelSegs,
    curveSegments: 1,
  });
  pushPart(armorParts, chinGuardGeo, 0, 0, 0.155, 0, 0, 0, 0xe8eff8);

  // Центральная тёмно-стальная угловатая накладка подбородка
  pushPart(
    darkParts,
    createChamferedBoxGeometry(0.42, 0.20, 0.085, { corner: 0.032, edge: 0.012 }),
    0, -0.78, 0.295,
    0.10, 0, 0,
    0x1d2738
  );
  pushPart(
    armorParts,
    createChamferedBoxGeometry(0.24, 0.125, 0.065, { corner: 0.022, edge: 0.010 }),
    0, -0.825, 0.322,
    0.16, 0, 0,
    0xdde7f4
  );
  // 3 сегментированные голубые энерго-щели на подбородочной решётке (выступают поверх тёмной накладки подбородка)
  [-0.125, 0, 0.125].forEach((gx, idx) => {
    const gw = idx === 1 ? 0.115 : 0.082;
    pushPart(
      glowParts,
      createChamferedBoxGeometry(gw, 0.022, 0.026, { corner: 0.005, edge: 0.003 }),
      gx, -0.715, 0.350,
      0.10, 0, 0,
      0x93c5fd
    );
  });
  [-1, 1].forEach((sideSign) => {
    pushPart(
      chromeParts,
      createChamferedBoxGeometry(0.068, 0.042, 0.042, { corner: 0.008, edge: 0.004 }),
      sideSign * 0.27, -0.79, 0.336,
      0.10, sideSign * -0.18, 0,
      0xe2ecf7
    );
  });

  // 1.3 Подвижный верхний модуль короны: героический центральный гребень автобота + скошенные парные рога-плавники десептикона
  const crownModuleGroup = new THREE.Group();
  crownModuleGroup.name = 'AssistantCrownModule';
  bodyPivot.add(crownModuleGroup);

  const crownArmorParts = [];
  const crownDarkParts = [];
  const crownChromeParts = [];
  const crownGlowParts = [];
  const crownVioletParts = [];

  // Тёмная силовая база центрального гребня (врезана в верхний свод шлема)
  pushPart(
    crownDarkParts,
    createChamferedBoxGeometry(0.30, 0.34, 0.56, { corner: 0.036, edge: 0.014 }),
    0, 0.87, 0.02,
    -0.08, 0, 0,
    0x1b2434
  );
  // Выступающий серебристо-титановый командирский гребень автобота (пик Y <= 1.12 — строго в пределах +20%)
  pushPart(
    crownArmorParts,
    createChamferedBoxGeometry(0.18, 0.32, 0.48, { corner: 0.028, edge: 0.012 }),
    0, 0.94, 0.05,
    -0.12, 0, 0,
    0xf1f5fb
  );
  // Фронтальный V-образный надбровный клин над центральной осью визора
  pushPart(
    crownArmorParts,
    createChamferedBoxGeometry(0.24, 0.16, 0.11, { corner: 0.026, edge: 0.010 }),
    0, 0.72, 0.275,
    0.14, 0, 0,
    0xe6eef8
  );
  pushPart(
    crownChromeParts,
    createChamferedBoxGeometry(0.12, 0.24, 0.045, { corner: 0.012, edge: 0.005 }),
    0, 0.86, 0.312,
    -0.08, 0, 0,
    0xeef4fb
  );
  // Вертикальный голубой энерго-кристалл в центре гребня
  pushPart(
    crownGlowParts,
    createChamferedBoxGeometry(0.044, 0.18, 0.032, { corner: 0.008, edge: 0.004 }),
    0, 0.865, 0.332,
    -0.08, 0, 0,
    0x93c5fd
  );

  // Парные угловатые десептикон-плавники / V-рога короны (скошены вверх-назад, строго в пределах габарита)
  const finProfile = [
    [-0.08, -0.14],
    [0.10, -0.10],
    [0.05, 0.25],
    [-0.06, 0.18],
  ];
  [-1, 1].forEach((sideSign) => {
    const isLeft = sideSign < 0;
    const finDarkGeo = new THREE.ExtrudeGeometry(
      createPolygonShape(getScaledVerts(finProfile, 1.05, 1.02, isLeft)),
      { depth: 0.28, bevelEnabled: true, bevelThickness: 0.016, bevelSize: 0.012, bevelSegments: 2, curveSegments: 1 }
    );
    pushPart(
      crownDarkParts,
      finDarkGeo,
      sideSign * 0.37, 0.88, -0.12,
      -0.14, sideSign * 0.18, sideSign * -0.44,
      0x1d2638
    );

    const finArmorGeo = new THREE.ExtrudeGeometry(
      createPolygonShape(getScaledVerts(finProfile, 0.82, 0.90, isLeft)),
      { depth: 0.22, bevelEnabled: true, bevelThickness: 0.014, bevelSize: 0.010, bevelSegments: 2, curveSegments: 1 }
    );
    pushPart(
      crownArmorParts,
      finArmorGeo,
      sideSign * 0.41, 0.90, -0.07,
      -0.14, sideSign * 0.18, sideSign * -0.44,
      0xdce6f3
    );

    // Тонкая фиолетовая энерго-жила десептикона вдоль внутренней кромки плавника
    pushPart(
      crownVioletParts,
      createChamferedBoxGeometry(0.024, 0.24, 0.036, { corner: 0.005, edge: 0.003 }),
      sideSign * 0.32, 0.91, 0.15,
      -0.12, sideSign * 0.14, sideSign * -0.44,
      0xc084fc
    );
  });

  const crownArmorMesh = new THREE.Mesh(mergePreparedGeometries(crownArmorParts), armorMat);
  const crownDarkMesh = new THREE.Mesh(mergePreparedGeometries(crownDarkParts), darkMetalMat);
  const crownChromeMesh = new THREE.Mesh(mergePreparedGeometries(crownChromeParts), visorChromeMat);
  const crownGlowMesh = new THREE.Mesh(mergePreparedGeometries(crownGlowParts), glowMat);
  const crownVioletMesh = new THREE.Mesh(mergePreparedGeometries(crownVioletParts), decepticonGlowMat);
  crownArmorMesh.userData.assistantButtonId = 'assistant-body';
  crownDarkMesh.userData.assistantButtonId = 'assistant-body';
  crownChromeMesh.userData.assistantButtonId = 'assistant-body';
  crownModuleGroup.add(crownArmorMesh, crownDarkMesh, crownChromeMesh, crownGlowMesh, crownVioletMesh);

  // 1.4 Модульный разрезной задний панцирь, титановый хребет, компактные спинные крылышки и 8-гранный реактор
  [-1, 1].forEach((sideSign) => {
    const isLeft = sideSign < 0;
    const rearWingGeo = new THREE.ExtrudeGeometry(
      createPolygonShape(getScaledVerts(REAR_WING_RIGHT_VERTS, 1.0, 1.0, isLeft)),
      {
        depth: 0.15,
        bevelEnabled: true,
        bevelThickness: 0.055,
        bevelSize: 0.042,
        bevelSegments: bevelSegs,
        curveSegments: 1,
      }
    );
    pushPart(armorParts, rearWingGeo, 0, 0, -0.39, 0, 0, 0, 0xe3eaf4);

    // Компактный угловатый задний стабилизатор-крылышко (внутри габарита)
    pushPart(
      darkParts,
      createChamferedBoxGeometry(0.24, 0.42, 0.08, { corner: 0.022, edge: 0.010 }),
      sideSign * 0.56, 0.38, -0.445,
      -0.12, sideSign * 0.28, sideSign * -0.26,
      0x212c40
    );
    pushPart(
      violetGlowParts,
      createChamferedBoxGeometry(0.022, 0.22, 0.026, { corner: 0.005, edge: 0.003 }),
      sideSign * 0.50, 0.38, -0.482,
      -0.12, sideSign * 0.28, sideSign * -0.26,
      0xc084fc
    );
  });

  // Спинной модульный хребет с 3 сегментами-позвонками
  for (let sp = 0; sp < 3; sp++) {
    const sy = 0.56 - sp * 0.30;
    pushPart(
      darkParts,
      createChamferedBoxGeometry(0.22, 0.22, 0.14, { corner: 0.025, edge: 0.010 }),
      0, sy, -0.435,
      0, 0, 0,
      0x182130
    );
    pushPart(
      chromeParts,
      createChamferedBoxGeometry(0.11, 0.08, 0.04, { corner: 0.010, edge: 0.004 }),
      0, sy, -0.502,
      0, 0, 0,
      0xcbd5e1
    );
  }

  // Восьмигранный кибертронский задний энерго-реактор
  pushPart(darkParts, new THREE.CylinderGeometry(0.31, 0.37, 0.09, 8), 0, -0.06, -0.485, Math.PI / 2, Math.PI / 8, 0, 0x1a2232);
  pushPart(darkParts, new THREE.CylinderGeometry(0.18, 0.21, 0.055, 8), 0, -0.06, -0.528, Math.PI / 2, Math.PI / 8, 0, 0x101622);
  pushPart(glowParts, new THREE.TorusGeometry(0.24, 0.020, 8, 8), 0, -0.06, -0.528, 0, 0, Math.PI / 8, 0x7dd3fc);
  pushPart(violetGlowParts, new THREE.TorusGeometry(0.13, 0.014, 8, 8), 0, -0.06, -0.548, 0, 0, Math.PI / 8, 0xc084fc);

  // 1.5 Нижний восьмигранный бронированный ховер-репульсор с 4 угловыми стабилизаторами
  pushPart(darkParts, new THREE.CylinderGeometry(0.27, 0.22, 0.11, 8), 0, -0.90, -0.02, 0, Math.PI / 8, 0, 0x1e2738);
  pushPart(darkParts, new THREE.CylinderGeometry(0.20, 0.16, 0.075, 8), 0, -0.955, -0.02, 0, Math.PI / 8, 0, 0x121824);
  pushPart(glowParts, new THREE.TorusGeometry(0.15, 0.020, 8, 8), 0, -0.985, -0.02, Math.PI / 2, 0, Math.PI / 8, 0x7dd3fc);
  pushPart(darkParts, new THREE.CylinderGeometry(0.11, 0.11, 0.025, 8), 0, -0.980, -0.02, 0, Math.PI / 8, 0, 0x0b1220);
  for (let f = 0; f < 4; f++) {
    const fa = (f * Math.PI) / 2 + Math.PI / 4;
    pushPart(
      chromeParts,
      createChamferedBoxGeometry(0.055, 0.12, 0.04, { corner: 0.008, edge: 0.004 }),
      Math.cos(fa) * 0.25, -0.91, -0.02 + Math.sin(fa) * 0.25,
      0, -fa, 0,
      0xcbd5e1
    );
  }

  // 1.6 Два бронированных нижних излучателя голографической проекции (сохраняют полную геометрию и работу проекции)
  const EMITTER_NOZZLES_LOCAL = [
    new THREE.Vector3(-0.54, -0.78, 0.23),
    new THREE.Vector3(0.54, -0.78, 0.23),
  ];
  const EMITTER_NOZZLES = EMITTER_NOZZLES_LOCAL.map((v) => v.clone().multiplyScalar(MONOLITH_SCALE));
  EMITTER_NOZZLES_LOCAL.forEach((nz, i) => {
    const sideSign = i === 0 ? -1 : 1;
    pushPart(darkParts, new THREE.CylinderGeometry(0.058, 0.048, 0.085, 8), nz.x, nz.y + 0.02, nz.z - 0.03, 0.55, sideSign * -0.18, 0, 0x1b2434);
    pushPart(chromeParts, new THREE.CylinderGeometry(0.048, 0.048, 0.024, 8), nz.x, nz.y + 0.005, nz.z - 0.008, 0.55, sideSign * -0.18, 0, 0xdce6f2);
    pushPart(glowParts, new THREE.SphereGeometry(0.027, seg(10, 8), seg(10, 8)), nz.x, nz.y, nz.z, 0, 0, 0, 0x7dd3fc);
  });

  // 1.7 Прижатые к бокам (на месте ушей) модульные щиты-эмблемы «S» из логотипа SECUDEX
  // ВАЖНО: ориентированы строго вбок (rotation.y = ±90°), без фронтального разворота — прижаты к боковым граням
  // и полностью читаются именно при взгляде сбоку (или когда помощник поворачивает голову к сцене).
  const sidePodGroups = [];
  const sidePodHitMeshes = [];
  const SHIELD_EAR_SCALE = 0.88;
  const SHIELD_MOUNT_X = 1.09;

  [-1, 1].forEach((sideSign) => {
    const podGroup = new THREE.Group();
    podGroup.name = sideSign < 0 ? 'AssistantSideShieldLeft' : 'AssistantSideShieldRight';
    podGroup.position.set(sideSign * SHIELD_MOUNT_X, 0.04, -0.08);
    // Строго боковая плоскость (±90° вокруг Y): при взгляде спереди виден только тонкий бронированный торец,
    // а при взгляде сбоку (+X или -X) знак S-щита читается прямо и незеркально с обеих сторон!
    podGroup.rotation.set(0, sideSign * (Math.PI * 0.5), 0);
    bodyPivot.add(podGroup);

    const podArmorParts = [];
    const podDarkParts = [];
    const podChromeParts = [];
    const podGlowParts = [];
    const podShieldParts = [];

    // Компактный тёмный посадочный фланец, плотно прижимающий модуль щита к боковине шлема
    const mountHubGeo = new THREE.ExtrudeGeometry(
      createPolygonShape(getScaledVerts(SECUDEX_SHIELD_OUTLINE_VERTS, SHIELD_EAR_SCALE * 0.85)),
      { depth: 0.090, bevelEnabled: true, bevelThickness: 0.010, bevelSize: 0.010, bevelSegments: 2, curveSegments: 1 }
    );
    pushPart(podDarkParts, mountHubGeo, 0, 0, -0.090, 0, 0, 0, 0x121926);

    // Гранёная бронированная основа в форме щита SECUDEX (прижата к боковой части, z = 0.00..0.056)
    const shieldBaseGeo = new THREE.ExtrudeGeometry(
      createPolygonShape(getScaledVerts(SECUDEX_SHIELD_OUTLINE_VERTS, SHIELD_EAR_SCALE)),
      { depth: 0.036, bevelEnabled: true, bevelThickness: 0.010, bevelSize: 0.010, bevelSegments: 2, curveSegments: 1 }
    );
    pushPart(podDarkParts, shieldBaseGeo, 0, 0, 0.010, 0, 0, 0, 0x1a2436);

    // Тёмная утопленная ниша под подсветкой знака S (z = 0.055..0.063)
    const shieldCavityGeo = new THREE.ExtrudeGeometry(
      createPolygonShape(getScaledVerts(SECUDEX_SHIELD_OUTLINE_VERTS, SHIELD_EAR_SCALE * 0.83)),
      { depth: 0.008, bevelEnabled: false, curveSegments: 1 }
    );
    pushPart(podDarkParts, shieldCavityGeo, 0, 0, 0.055, 0, 0, 0, 0x0b101b);

    // Верхний и нижний модульные титановые зажимы-накладки корпуса щита (кибертронский замок без перекрытия знака S)
    pushPart(
      podArmorParts,
      createChamferedBoxGeometry(0.24, 0.076, 0.068, { corner: 0.016, edge: 0.008 }),
      0, 0.425 * SHIELD_EAR_SCALE, 0.032,
      0, 0, 0,
      0xe2ebf7
    );
    pushPart(
      podArmorParts,
      createChamferedBoxGeometry(0.18, 0.070, 0.068, { corner: 0.015, edge: 0.008 }),
      0, -0.460 * SHIELD_EAR_SCALE, 0.032,
      0, 0, 0,
      0xdce6f3
    );
    // 4 боковых хром-титановых фиксатора по граням щита
    [
      [-0.415, 0.21, 0.28],
      [0.415, 0.21, -0.28],
      [-0.415, -0.20, -0.28],
      [0.415, -0.20, 0.28],
    ].forEach(([cx, cy, rotZ]) => {
      pushPart(
        podChromeParts,
        createChamferedBoxGeometry(0.052, 0.115, 0.064, { corner: 0.010, edge: 0.005 }),
        cx * SHIELD_EAR_SCALE, cy * SHIELD_EAR_SCALE, 0.030,
        0, 0, rotZ,
        0xd8e4f2
      );
    });

    // Внутренняя подсвеченная энерго-подложка за сегментами S (чётко открыта в зазорах знака S, z = 0.062..0.074)
    const shieldGlowBedGeo = new THREE.ExtrudeGeometry(
      createPolygonShape(getScaledVerts(SECUDEX_SHIELD_OUTLINE_VERTS, SHIELD_EAR_SCALE * 0.78)),
      { depth: 0.012, bevelEnabled: false, curveSegments: 1 }
    );
    pushPart(podGlowParts, shieldGlowBedGeo, 0, 0, 0.062, 0, 0, 0, 0x7dd3fc);

    // 3 объёмных литых сегмента фирменного щита «S» логотипа SECUDEX (выступают поверх энерго-подложки до z = 0.138)
    const segScale = SHIELD_EAR_SCALE * 0.90;
    const topSegGeo = createSculptedShieldSegmentGeo(
      SECUDEX_SHIELD_TOP_VERTS, segScale, 0x67e8f9, 0x2563eb, 0.85, -0.52, 0.036, 0.010, 0.007
    );
    topSegGeo.translate(0, 0, 0.084);
    podShieldParts.push(topSegGeo);

    const midSegGeo = createSculptedShieldSegmentGeo(
      SECUDEX_SHIELD_MID_VERTS, segScale, 0x38bdf8, 0x4f46e5, 0.88, -0.48, 0.042, 0.011, 0.007
    );
    midSegGeo.translate(0, 0, 0.085);
    podShieldParts.push(midSegGeo);

    const botSegGeo = createSculptedShieldSegmentGeo(
      SECUDEX_SHIELD_BOT_VERTS, segScale, 0x2563eb, 0xc084fc, 0.76, -0.65, 0.036, 0.010, 0.007
    );
    botSegGeo.translate(0, 0, 0.084);
    podShieldParts.push(botSegGeo);

    const podArmorMesh = new THREE.Mesh(mergePreparedGeometries(podArmorParts), armorMat);
    const podDarkMesh = new THREE.Mesh(mergePreparedGeometries(podDarkParts), darkMetalMat);
    const podChromeMesh = new THREE.Mesh(mergePreparedGeometries(podChromeParts), visorChromeMat);
    const podGlowMesh = new THREE.Mesh(mergePreparedGeometries(podGlowParts), glowMat);
    const podShieldMesh = new THREE.Mesh(mergePreparedGeometries(podShieldParts), shieldEmblemMat);
    podArmorMesh.userData.assistantButtonId = 'assistant-body';
    podDarkMesh.userData.assistantButtonId = 'assistant-body';
    podChromeMesh.userData.assistantButtonId = 'assistant-body';
    podShieldMesh.userData.assistantButtonId = 'assistant-body';
    podGroup.add(podArmorMesh, podDarkMesh, podChromeMesh, podGlowMesh, podShieldMesh);
    sidePodHitMeshes.push(podArmorMesh, podDarkMesh, podChromeMesh, podShieldMesh);
    sidePodGroups.push({
      group: podGroup,
      sideSign,
      basePosX: sideSign * SHIELD_MOUNT_X,
      baseRotX: 0,
      baseRotY: sideSign * (Math.PI * 0.5),
      baseRotZ: 0,
    });
  });

  // Слияние статической геометрии основного корпуса в 5 лёгких мешей; клик по корпусу разворачивает помощника к камере
  const mergedArmorMesh = new THREE.Mesh(mergePreparedGeometries(armorParts), armorMat);
  const mergedDarkMesh = new THREE.Mesh(mergePreparedGeometries(darkParts), darkMetalMat);
  const mergedChromeMesh = new THREE.Mesh(mergePreparedGeometries(chromeParts), visorChromeMat);
  const mergedGlowMesh = new THREE.Mesh(mergePreparedGeometries(glowParts), glowMat);
  const mergedVioletMesh = new THREE.Mesh(mergePreparedGeometries(violetGlowParts), decepticonGlowMat);
  mergedArmorMesh.userData.assistantButtonId = 'assistant-body';
  mergedDarkMesh.userData.assistantButtonId = 'assistant-body';
  mergedChromeMesh.userData.assistantButtonId = 'assistant-body';
  bodyPivot.add(mergedArmorMesh, mergedDarkMesh, mergedChromeMesh, mergedGlowMesh, mergedVioletMesh);

  // Оптические вспышки в 2 нижних микро-излучателях проекции (ледяной голубой)
  const nozzleFlareMat = new THREE.SpriteMaterial({
    map: pointSpriteTex || null,
    color: 0x7dd3fc,
    transparent: true,
    opacity: 0.0,
    blending: THREE.AdditiveBlending,
    depthWrite: false,
    fog: false,
  });
  const nozzleFlares = EMITTER_NOZZLES_LOCAL.map((nz) => {
    const sp = new THREE.Sprite(nozzleFlareMat);
    sp.position.copy(nz).add(new THREE.Vector3(0, -0.01, 0.02));
    sp.scale.setScalar(0.24);
    bodyPivot.add(sp);
    return sp;
  });

  // Мягкое голубое свечение грави-сопла снизу при парении/подлёте
  const thrusterFlareMat = new THREE.SpriteMaterial({
    map: pointSpriteTex || null,
    color: 0x38bdf8,
    transparent: true,
    opacity: 0.0,
    blending: THREE.AdditiveBlending,
    depthWrite: false,
    fog: false,
  });
  const thrusterFlare = new THREE.Sprite(thrusterFlareMat);
  thrusterFlare.position.set(0, -1.04, -0.02);
  thrusterFlare.scale.set(0.85, 0.65, 1);
  bodyPivot.add(thrusterFlare);

  // 1.8 Угловатый кибертронский OLED-визор со светящимися матричными LED-глазами и голосовым эквалайзером
  const VISOR_SIZE = 512;
  const VISOR_UV_SPAN = 0.72;
  const visorCanvas = document.createElement('canvas');
  visorCanvas.width = VISOR_SIZE;
  visorCanvas.height = VISOR_SIZE;
  const visorCtx = visorCanvas.getContext('2d');

  // Предрендеренный статичный слой визора (глубокий OLED-фон, тонкая угловатая неоновая рамка, HUD-метки и верхние иконки)
  const visorStaticCanvas = document.createElement('canvas');
  visorStaticCanvas.width = VISOR_SIZE;
  visorStaticCanvas.height = VISOR_SIZE;
  const vsCtx = visorStaticCanvas.getContext('2d');

  function visorWorldToPx(wx, wy) {
    return [
      (0.5 + wx / (2 * VISOR_UV_SPAN)) * VISOR_SIZE,
      (0.5 - wy / (2 * VISOR_UV_SPAN)) * VISOR_SIZE,
    ];
  }

  function buildVisorStaticLayer() {
    const c = vsCtx;
    c.clearRect(0, 0, VISOR_SIZE, VISOR_SIZE);

    // Чёрная подложка для emissiveMap: тёмные зоны не засвечивают плотные PBR-грани визора,
    // а светящаяся мимика, глаза, фиолетовые зрачки и HUD ярко ложатся поверх твёрдых граней!
    c.fillStyle = '#000000';
    c.fillRect(0, 0, VISOR_SIZE, VISOR_SIZE);

    // Деликатные технологические линии сканирования дисплея
    c.fillStyle = 'rgba(125, 211, 252, 0.025)';
    for (let y = 0; y < VISOR_SIZE; y += 6) {
      c.fillRect(0, y, VISOR_SIZE, 1);
    }

    // Внутренний гранёный сатиново-металлический контур без скруглений и теневой паз под 3D-рамкой лица
    const metalRimVerts = getScaledVerts(MECHA_HELMET_VERTS, 0.642).map(([x, y]) => visorWorldToPx(x, y));
    c.save();
    c.beginPath();
    traceSharpPolygon(c, metalRimVerts);
    const metalGrad = c.createLinearGradient(72, 64, 440, 448);
    metalGrad.addColorStop(0.0, 'rgba(226, 238, 250, 0.74)');
    metalGrad.addColorStop(0.28, 'rgba(148, 163, 184, 0.44)');
    metalGrad.addColorStop(0.55, 'rgba(241, 245, 249, 0.82)');
    metalGrad.addColorStop(0.82, 'rgba(100, 116, 139, 0.48)');
    metalGrad.addColorStop(1.0, 'rgba(203, 213, 225, 0.70)');
    c.strokeStyle = 'rgba(2, 6, 16, 0.82)';
    c.lineWidth = 10;
    c.stroke();
    c.strokeStyle = metalGrad;
    c.lineWidth = 3.0;
    c.stroke();
    c.restore();

    // Чёткая строго гранёная неоновая HUD-рамка без скруглений + тонкая геометрия квадратов и ромбов (запечена один раз!)
    const hudVerts = getScaledVerts(MECHA_HELMET_VERTS, 0.610).map(([x, y]) => visorWorldToPx(x, y));
    c.save();
    c.beginPath();
    traceSharpPolygon(c, hudVerts);
    c.strokeStyle = 'rgba(56, 189, 248, 0.22)';
    c.lineWidth = 6;
    c.stroke();
    c.strokeStyle = 'rgba(125, 211, 252, 0.76)';
    c.lineWidth = 1.8;
    c.stroke();

    // Тонкая геометрическая сетка граней (прямые углы, квадраты глазниц и центральный ромб переносицы)
    c.strokeStyle = 'rgba(125, 211, 252, 0.16)';
    c.lineWidth = 1.2;
    const [el0, et0] = visorWorldToPx(-0.3675, 0.165);
    const [er0, eb0] = visorWorldToPx(-0.0825, -0.120);
    const [rl0] = visorWorldToPx(0.0825, 0.165);
    c.strokeRect(el0, et0, er0 - el0, eb0 - et0);
    c.strokeRect(rl0, et0, er0 - el0, eb0 - et0);
    // Центральный ромб переносицы
    const [mtX, mtY] = visorWorldToPx(0, 0.165);
    const [mrX, mrY] = visorWorldToPx(0.0825, 0.0225);
    const [mbX, mbY] = visorWorldToPx(0, -0.120);
    const [mlX, mlY] = visorWorldToPx(-0.0825, 0.0225);
    c.beginPath();
    c.moveTo(mtX, mtY); c.lineTo(mrX, mrY); c.lineTo(mbX, mbY); c.lineTo(mlX, mlY);
    c.closePath();
    c.stroke();
    c.restore();

    // Тактические угловые HUD-скобки и кибер-риски в нижней и височной зоне визора
    c.save();
    c.strokeStyle = 'rgba(186, 214, 240, 0.52)';
    c.lineWidth = 1.6;
    c.beginPath();
    c.moveTo(106, 344); c.lineTo(122, 388); c.lineTo(144, 388);
    c.moveTo(406, 344); c.lineTo(390, 388); c.lineTo(368, 388);
    c.moveTo(92, 232); c.lineTo(108, 232);
    c.moveTo(420, 232); c.lineTo(404, 232);
    c.stroke();
    c.strokeRect(104, 326, 7, 7);
    c.strokeRect(401, 326, 7, 7);
    c.restore();

    // Верхняя центральная иконка меню (3 полоски в гранёной рамке)
    c.save();
    c.strokeStyle = 'rgba(125, 211, 252, 0.80)';
    c.lineWidth = 2.0;
    c.lineCap = 'round';
    chamferRectPath(c, 231, 114, 50, 28, 7);
    c.stroke();
    c.beginPath();
    c.moveTo(242, 122); c.lineTo(270, 122);
    c.moveTo(242, 128); c.lineTo(270, 128);
    c.moveTo(242, 134); c.lineTo(264, 134);
    c.stroke();
    c.restore();

    // Верхняя правая иконка шестерёнки (настройки)
    c.save();
    c.translate(326, 128);
    c.strokeStyle = 'rgba(125, 211, 252, 0.80)';
    c.lineWidth = 2.0;
    c.beginPath();
    c.arc(0, 0, 5.2, 0, Math.PI * 2);
    c.stroke();
    c.beginPath();
    c.arc(0, 0, 9.5, 0, Math.PI * 2);
    c.stroke();
    for (let i = 0; i < 8; i++) {
      const a = (i * Math.PI) / 4;
      c.beginPath();
      c.moveTo(Math.cos(a) * 9.5, Math.sin(a) * 9.5);
      c.lineTo(Math.cos(a) * 13.0, Math.sin(a) * 13.0);
      c.stroke();
    }
    c.restore();
  }
  buildVisorStaticLayer();

  // Предрендеренные кэш-спрайты для живых OLED-глаз (рисуются один раз на старте:
  // ноль createRadialGradient и ноль циклов по 150 точкам в кадре при 100% идентичном качестве!)
  function createEyeHaloSprite(innerCol, midCol, outerCol) {
    const sz = 160;
    const c = document.createElement('canvas');
    c.width = sz;
    c.height = sz;
    const g = c.getContext('2d');
    const half = sz * 0.5;
    const grad = g.createRadialGradient(half, half, 6, half, half, half);
    grad.addColorStop(0.0, innerCol);
    grad.addColorStop(0.55, midCol);
    grad.addColorStop(1.0, outerCol);
    g.fillStyle = grad;
    g.fillRect(0, 0, sz, sz);
    return c;
  }

  function createEyeDotGridSprite(brightDot, softDot, bgInner, bgMid, bgOuter) {
    const w = 128;
    const h = 112;
    const c = document.createElement('canvas');
    c.width = w;
    c.height = h;
    const g = c.getContext('2d');
    const cx = w * 0.5;
    const cy = h * 0.5;
    const bgGrad = g.createRadialGradient(cx, cy, 4, cx, cy, w * 0.56);
    bgGrad.addColorStop(0.0, bgInner);
    bgGrad.addColorStop(0.55, bgMid);
    bgGrad.addColorStop(1.0, bgOuter);
    g.fillStyle = bgGrad;
    g.fillRect(0, 0, w, h);

    const step = 7.2;
    for (let py = step * 0.5; py < h; py += step) {
      for (let px = step * 0.5; px < w; px += step) {
        const rimDist = Math.hypot((px - cx) / (w * 0.45), (py - cy) / (h * 0.44));
        const edgeFade = Math.max(0.32, 1.0 - Math.pow(Math.min(1, rimDist), 2.0) * 0.55);
        const isCore = rimDist < 0.62;
        const dotSize = isCore ? 11.0 : 9.0;
        g.globalAlpha = edgeFade * 0.90;
        g.drawImage(isCore ? brightDot : softDot, px - dotSize * 0.5, py - dotSize * 0.5, dotSize, dotSize);
      }
    }
    g.globalAlpha = 1;
    return c;
  }

  function createEyeIrisSprite(ringCol, coreCol, midCol, outerCol) {
    const sz = 96;
    const c = document.createElement('canvas');
    c.width = sz;
    c.height = sz;
    const g = c.getContext('2d');
    const half = sz * 0.5;
    const r = sz * 0.36;

    // Светящаяся радужка основного цвета (голубая / мятная при прослушивании)
    const irisGrad = g.createRadialGradient(half, half, r * 0.22, half, half, r * 0.96);
    irisGrad.addColorStop(0.0, coreCol);
    irisGrad.addColorStop(0.48, midCol);
    irisGrad.addColorStop(1.0, outerCol);
    g.fillStyle = irisGrad;
    g.beginPath();
    g.arc(half, half, r * 0.96, 0, Math.PI * 2);
    g.fill();

    g.strokeStyle = ringCol;
    g.lineWidth = 2.4;
    g.beginPath();
    g.arc(half, half, r, 0, Math.PI * 2);
    g.stroke();

    // Небольшой фиолетовый зрачок фирменного цвета SECUDEX (#8b5cf6 / #a855f7 / #c084fc) — запекается один раз!
    const pupilR = r * 0.38;
    const pupilHalo = g.createRadialGradient(half, half, pupilR * 0.65, half, half, pupilR * 1.95);
    pupilHalo.addColorStop(0.0, 'rgba(168, 85, 247, 0.62)');
    pupilHalo.addColorStop(0.55, 'rgba(139, 92, 246, 0.28)');
    pupilHalo.addColorStop(1.0, 'rgba(139, 92, 246, 0)');
    g.fillStyle = pupilHalo;
    g.beginPath();
    g.arc(half, half, pupilR * 1.95, 0, Math.PI * 2);
    g.fill();

    const pupilGrad = g.createRadialGradient(half - pupilR * 0.18, half - pupilR * 0.18, 0.8, half, half, pupilR);
    pupilGrad.addColorStop(0.0, '#c084fc');
    pupilGrad.addColorStop(0.32, '#8b5cf6');
    pupilGrad.addColorStop(0.72, '#5b21b6');
    pupilGrad.addColorStop(1.0, '#2e1065');
    g.fillStyle = pupilGrad;
    g.beginPath();
    g.arc(half, half, pupilR, 0, Math.PI * 2);
    g.fill();

    // Чёткий лавандово-фиолетовый кант зрачка SECUDEX
    g.strokeStyle = 'rgba(192, 132, 252, 0.92)';
    g.lineWidth = 1.6;
    g.beginPath();
    g.arc(half, half, pupilR + 0.5, 0, Math.PI * 2);
    g.stroke();

    // Двойной живой роговичный блик поверх зрачка и радужки
    const g1x = half - r * 0.34;
    const g1y = half - r * 0.32;
    const g1r = r * 0.23;
    const glow = g.createRadialGradient(g1x, g1y, 0.5, g1x, g1y, g1r * 1.85);
    glow.addColorStop(0.0, 'rgba(255, 255, 255, 0.98)');
    glow.addColorStop(0.55, 'rgba(233, 213, 255, 0.60)');
    glow.addColorStop(1.0, 'rgba(255, 255, 255, 0)');
    g.fillStyle = glow;
    g.beginPath();
    g.arc(g1x, g1y, g1r * 1.85, 0, Math.PI * 2);
    g.fill();

    g.fillStyle = '#ffffff';
    g.beginPath();
    g.arc(g1x, g1y, g1r * 0.70, 0, Math.PI * 2);
    g.fill();

    g.fillStyle = 'rgba(233, 213, 255, 0.88)';
    g.beginPath();
    g.arc(half + r * 0.28, half + r * 0.26, r * 0.11, 0, Math.PI * 2);
    g.fill();
    return c;
  }

  const ledDotCyanBright = createLedDotSprite('rgba(240, 252, 255, 1)', 'rgba(96, 185, 255, 0.92)', 'rgba(37, 99, 235, 0.34)');
  const ledDotCyanSoft = createLedDotSprite('rgba(165, 226, 255, 0.92)', 'rgba(56, 152, 248, 0.72)', 'rgba(30, 64, 175, 0.22)');
  const ledDotMintBright = createLedDotSprite('rgba(236, 253, 245, 1)', 'rgba(52, 211, 153, 0.92)', 'rgba(16, 185, 129, 0.32)');
  const ledDotMintSoft = createLedDotSprite('rgba(167, 243, 208, 0.92)', 'rgba(16, 185, 129, 0.72)', 'rgba(6, 95, 70, 0.22)');

  const eyeHaloCyan = createEyeHaloSprite('rgba(56, 189, 248, 0.44)', 'rgba(37, 99, 235, 0.15)', 'rgba(37, 99, 235, 0)');
  const eyeHaloMint = createEyeHaloSprite('rgba(52, 211, 153, 0.44)', 'rgba(16, 185, 129, 0.15)', 'rgba(16, 185, 129, 0)');
  const eyeDotGridCyan = createEyeDotGridSprite(
    ledDotCyanBright, ledDotCyanSoft,
    'rgba(125, 211, 252, 0.58)', 'rgba(37, 99, 235, 0.34)', 'rgba(12, 34, 78, 0.28)'
  );
  const eyeDotGridMint = createEyeDotGridSprite(
    ledDotMintBright, ledDotMintSoft,
    'rgba(110, 231, 183, 0.56)', 'rgba(16, 185, 129, 0.34)', 'rgba(6, 78, 59, 0.24)'
  );
  const eyeIrisCyan = createEyeIrisSprite(
    'rgba(224, 242, 254, 0.90)', 'rgba(245, 252, 255, 0.98)', 'rgba(125, 211, 252, 0.80)', 'rgba(56, 189, 248, 0.04)'
  );
  const eyeIrisMint = createEyeIrisSprite(
    'rgba(209, 250, 229, 0.88)', 'rgba(240, 253, 244, 0.96)', 'rgba(110, 231, 183, 0.78)', 'rgba(16, 185, 129, 0.04)'
  );
  const cheekGlowCyan = createEyeHaloSprite('rgba(56, 189, 248, 0.30)', 'rgba(56, 189, 248, 0.08)', 'rgba(56, 189, 248, 0)');
  const cheekGlowMint = createEyeHaloSprite('rgba(52, 211, 153, 0.30)', 'rgba(52, 211, 153, 0.08)', 'rgba(52, 211, 153, 0)');

  const MIXER_COLS = 15;
  const visorTex = new THREE.CanvasTexture(visorCanvas);
  // Живая текстура лица обновляется 24–32 раза/сек: отключаем перегенерацию mipmap-пирамиды на GPU,
  // сохраняя 100% чёткость OLED-дисплея и полностью убирая статтеры D3D11/ANGLE на встроенной графике.
  visorTex.colorSpace = THREE.SRGBColorSpace;
  visorTex.generateMipmaps = false;
  visorTex.minFilter = THREE.LinearFilter;
  visorTex.magFilter = THREE.LinearFilter;
  visorTex.anisotropy = Math.max(1, maxAnisotropy || 1);

  // Полноценно выпуклая НЕПРОЗРАЧНАЯ гранёная поверхность визора (прямые углы, ромбы, квадраты + 3D-объём глаз):
  // реальное PBR-освещение каждой плоской грани + живая мимика и анимация глаз поверх неё через emissiveMap (1 draw call, 0 прозрачности!)
  const visorScreenGeo = createFacetedConvexVisorGeometry(MECHA_HELMET_VERTS, 0.725, 0.632, VISOR_UV_SPAN);
  const visorScreenMat = new THREE.MeshStandardMaterial({
    color: 0xffffff,
    vertexColors: true,
    roughness: 0.22,
    metalness: 0.68,
    envMapIntensity: 2.15,
    emissive: 0xffffff,
    emissiveMap: visorTex,
    emissiveIntensity: 1.32,
  });
  const visorScreenMesh = new THREE.Mesh(visorScreenGeo, visorScreenMat);
  visorScreenMesh.name = 'AssistantFacetedVisorScreen';
  visorScreenMesh.position.z = 0.200;
  visorScreenMesh.userData.assistantButtonId = 'assistant-body';
  bodyPivot.add(visorScreenMesh);

  // Рельефный строго гранёный 3D металлический контур вокруг визора (без скруглений, хром-титан)
  const visorInnerMetalParts = [];
  const innerContourShape = createPolygonShape(getScaledVerts(MECHA_HELMET_VERTS, 0.702));
  innerContourShape.holes.push(createPolygonHolePath(getScaledVerts(MECHA_HELMET_VERTS, 0.654)));
  const innerContourGeo = new THREE.ExtrudeGeometry(innerContourShape, {
    depth: 0.012,
    bevelEnabled: true,
    bevelSegments: 1,
    steps: 1,
    bevelSize: 0.007,
    bevelThickness: 0.007,
    curveSegments: 1,
  });
  pushPart(visorInnerMetalParts, innerContourGeo, 0, 0, 0.206, 0, 0, 0, 0xdce6f2);

  // Вторая утопленная сатиново-стальная ступенька внутри металлического контура
  const innerStepShape = createPolygonShape(getScaledVerts(MECHA_HELMET_VERTS, 0.652));
  innerStepShape.holes.push(createPolygonHolePath(getScaledVerts(MECHA_HELMET_VERTS, 0.632)));
  const innerStepGeo = new THREE.ExtrudeGeometry(innerStepShape, {
    depth: 0.006,
    bevelEnabled: true,
    bevelSegments: 1,
    steps: 1,
    bevelSize: 0.004,
    bevelThickness: 0.004,
    curveSegments: 1,
  });
  pushPart(visorInnerMetalParts, innerStepGeo, 0, 0, 0.204, 0, 0, 0, 0x94a3b8);

  // Фрезерованные металлические микро-клипсы на ключевых вершинах углового контура + височные вставки
  const innerVerts3D = getScaledVerts(MECHA_HELMET_VERTS, 0.678);
  for (let i = 0; i < innerVerts3D.length; i++) {
    const [vx, vy] = innerVerts3D[i];
    const [nx, ny] = innerVerts3D[(i + 1) % innerVerts3D.length];
    const [px, py] = innerVerts3D[(i + innerVerts3D.length - 1) % innerVerts3D.length];
    const tx = nx - px;
    const ty = ny - py;
    const tangAngle = Math.atan2(ty, tx);
    pushPart(
      visorInnerMetalParts,
      createChamferedBoxGeometry(0.072, 0.020, 0.014, { corner: 0.004, edge: 0.003 }),
      vx * 0.96, vy * 0.96, 0.215,
      0, 0, tangAngle,
      0xeef4fb
    );
  }

  pushPart(
    visorInnerMetalParts,
    createChamferedBoxGeometry(0.022, 0.14, 0.012, { corner: 0.004, edge: 0.003 }),
    -0.595, 0.01, 0.209,
    0, 0, 0.08,
    0xcbd5e1
  );
  pushPart(
    visorInnerMetalParts,
    createChamferedBoxGeometry(0.022, 0.14, 0.012, { corner: 0.004, edge: 0.003 }),
    0.595, 0.01, 0.209,
    0, 0, -0.08,
    0xcbd5e1
  );

  const visorInnerMetalMesh = new THREE.Mesh(
    mergePreparedGeometries(visorInnerMetalParts),
    visorChromeMat
  );
  visorInnerMetalMesh.userData.assistantButtonId = 'assistant-body';
  bodyPivot.add(visorInnerMetalMesh);

  // Непрозрачные 3D металлические рёбра жёсткости по всем изломам граней (>14°):
  // заменяют полупрозрачную сетку на физические твёрдые титановые рёбра (1 draw call, 0 прозрачности, без raycast)
  const visorSolidRibsGeo = createSolidFacetRibsGeometry(visorScreenGeo, 14);
  const visorSolidRibsMesh = new THREE.Mesh(visorSolidRibsGeo, visorChromeMat);
  visorSolidRibsMesh.name = 'AssistantFacetedVisorRibs';
  visorSolidRibsMesh.position.z = 0.200;
  visorSolidRibsMesh.raycast = () => {};
  bodyPivot.add(visorSolidRibsMesh);

  let visorLastDrawTime = -1;
  let pointerGazeTimer = 0;
  let pointerGazeIsClick = false;
  let pointerGazeSource = null; // 'screen' | 'button' | null
  let pointerGazeWeight = 0;
  let hoverFaceCamTimer = 0;
  let lastPausedState = Boolean(state?.paused);
  let curiosityPulse = 0;
  let reflexBlinkTimer = 0;
  let idleSaccadeX = 0;
  let idleSaccadeY = 0;
  let idleSaccadeTargetX = 0;
  let idleSaccadeTargetY = 0;
  let idleSaccadeTimer = 1.1;
  let smoothEyeGazeX = 0;
  let smoothEyeGazeY = 0;
  let smoothHeadTiltZ = 0;

  function drawVisorMicIcon(ctx, listeningActive) {
    ctx.save();
    ctx.translate(186, 128);
    const col = listeningActive ? '#34d399' : 'rgba(125, 211, 252, 0.85)';
    if (listeningActive) {
      const g = ctx.createRadialGradient(0, 0, 2, 0, 0, 20);
      g.addColorStop(0, 'rgba(52, 211, 153, 0.48)');
      g.addColorStop(1, 'rgba(52, 211, 153, 0)');
      ctx.fillStyle = g;
      ctx.beginPath();
      ctx.arc(0, 0, 20, 0, Math.PI * 2);
      ctx.fill();
    }
    ctx.strokeStyle = col;
    ctx.lineWidth = 2.1;
    ctx.lineCap = 'round';
    if (typeof ctx.roundRect === 'function') {
      ctx.beginPath();
      ctx.roundRect(-4.5, -11, 9, 14, 4.5);
      ctx.stroke();
    } else {
      ctx.strokeRect(-4.5, -11, 9, 14);
    }
    ctx.beginPath();
    ctx.arc(0, -1, 8.2, 0.12 * Math.PI, 0.88 * Math.PI);
    ctx.stroke();
    ctx.beginPath();
    ctx.moveTo(0, 7.2); ctx.lineTo(0, 12);
    ctx.moveTo(-5, 12); ctx.lineTo(5, 12);
    ctx.stroke();
    ctx.restore();
  }

  /**
   * Рисует живой выразительный OLED-глаз из предрендеренных кэш-спрайтов:
   * подвижные веки, выразительная микро-бровь, матрица точек, подвижная радужка + зрачок
   * с параллаксом взгляда и двойной живой блик (без единого градиента или цикла в кадре).
   */
  function drawLivingOledEye(ctx, {
    cx,
    cy,
    rx,
    ry,
    side, // -1 левый, +1 правый
    openness,
    gazeX,
    gazeY,
    listeningMode,
    energyBoost,
    curiosity = 0,
    warmSquint = 0,
    browLift = 0,
    timeSec = 0,
  }) {
    const effRy = Math.max(4.5, ry * openness);
    const haloSprite = listeningMode ? eyeHaloMint : eyeHaloCyan;
    const dotGridSprite = listeningMode ? eyeDotGridMint : eyeDotGridCyan;
    const irisSprite = listeningMode ? eyeIrisMint : eyeIrisCyan;

    // 1. Дышащий мягкий OLED-ореол вокруг глазницы (один быстрый drawImage из кэша)
    ctx.save();
    const haloR = Math.max(rx, effRy) * 1.54;
    ctx.globalAlpha = Math.min(1, 0.78 + energyBoost * 0.34 + curiosity * 0.16);
    ctx.drawImage(haloSprite, cx + gazeX * 0.32 - haloR, cy + gazeY * 0.32 - haloR, haloR * 2, haloR * 2);
    ctx.globalAlpha = 1;

    // 2. Живой анатомически-футуристичный контур глаза с подвижными верхним и нижним веками
    const upperOuterShift = -curiosity * 5.0 + (listeningMode ? -2.0 : 0);
    const upperInnerShift = -curiosity * 1.8;
    const lowerSmileLift = warmSquint * effRy * 0.42;

    const leftX = cx - rx;
    const rightX = cx + rx;
    const outerTopY = cy - effRy + (side < 0 ? upperOuterShift : upperInnerShift);
    const innerTopY = cy - effRy + (side < 0 ? upperInnerShift : upperOuterShift);
    const topPeakY = cy - effRy * (1.18 + curiosity * 0.06);
    const bottomPeakY = cy + effRy * 1.14 - lowerSmileLift;

    const traceEyePath = () => {
      ctx.beginPath();
      ctx.moveTo(leftX, cy + 1.5);
      ctx.bezierCurveTo(
        cx - rx * 0.86, outerTopY - effRy * 0.12,
        cx - rx * 0.32, topPeakY,
        cx, topPeakY
      );
      ctx.bezierCurveTo(
        cx + rx * 0.32, topPeakY,
        cx + rx * 0.86, innerTopY - effRy * 0.12,
        rightX, cy + 1.5
      );
      ctx.bezierCurveTo(
        cx + rx * 0.84, cy + effRy * 0.88 - lowerSmileLift * 0.35,
        cx + rx * 0.34, bottomPeakY,
        cx, bottomPeakY
      );
      ctx.bezierCurveTo(
        cx - rx * 0.34, bottomPeakY,
        cx - rx * 0.84, cy + effRy * 0.88 - lowerSmileLift * 0.35,
        leftX, cy + 1.5
      );
      ctx.closePath();
    };

    ctx.save();
    traceEyePath();
    ctx.clip();

    // 3. Предрендеренная OLED-матрица точек + объёмная подложка глазницы (один drawImage!)
    const gridW = rx * 2.26;
    const gridH = Math.max(24, effRy * 2.48);
    ctx.globalAlpha = Math.min(1, 0.88 + energyBoost * 0.14);
    ctx.drawImage(dotGridSprite, cx + gazeX * 0.25 - gridW * 0.5, cy + gazeY * 0.22 - gridH * 0.5, gridW, gridH);
    ctx.globalAlpha = 1;

    // 4. Подвижная радужка + фокусное кольцо + дышащий зрачок + двойной живой блик (один drawImage из кэша!)
    if (openness > 0.20) {
      const irisX = cx + gazeX * 1.38;
      const irisY = cy + gazeY * 1.25 - effRy * 0.05;
      const pupilBreath = 1.0 + Math.sin(timeSec * 1.9 + side * 0.3) * 0.035 + curiosity * 0.12 + energyBoost * 0.08;
      const irisR = Math.min(rx * 0.46, Math.max(13, effRy * 0.66)) * pupilBreath;
      const spriteHalf = irisR / 0.36;
      ctx.drawImage(irisSprite, irisX - spriteHalf, irisY - spriteHalf, spriteHalf * 2, spriteHalf * 2);
    }

    ctx.restore(); // конец clip глаза

    // 5. Светящаяся кромка верхнего и нижнего века (делает моргание и прищур кристально выразительными)
    ctx.save();
    traceEyePath();
    ctx.strokeStyle = listeningMode
      ? `rgba(167, 243, 208, ${0.65 + energyBoost * 0.25})`
      : `rgba(186, 230, 253, ${0.68 + energyBoost * 0.24 + curiosity * 0.10})`;
    ctx.lineWidth = openness < 0.25 ? 3.2 : 2.1;
    ctx.stroke();
    ctx.restore();

    // 6. Живая светящаяся микро-бровь над глазом (реагирует на любопытство, речь и моргание)
    const blinkDip = (1.0 - openness) * 10.0;
    const browY = cy - ry - 19 - browLift * 9.5 + blinkDip;
    const browTilt = side * (curiosity * 5.2 + (listeningMode ? 2.5 : 0));
    ctx.save();
    ctx.strokeStyle = listeningMode
      ? `rgba(110, 231, 183, ${0.62 + energyBoost * 0.30})`
      : `rgba(147, 215, 255, ${0.60 + energyBoost * 0.28 + curiosity * 0.22})`;
    ctx.lineWidth = 3.2;
    ctx.lineCap = 'round';
    ctx.beginPath();
    ctx.moveTo(cx - rx * 0.72, browY + 3 - browTilt * 0.5);
    ctx.quadraticCurveTo(cx, browY - 6 - browLift * 3.5, cx + rx * 0.72, browY + 3 + browTilt * 0.5);
    ctx.stroke();
    ctx.restore();

    ctx.restore();
  }

  function updateVisorDisplay(t, force = false) {
    if (!force && visorLastDrawTime >= 0) {
      const fastVisor = (
        speakEnergy > 0.05 ||
        listenEnergy > 0.05 ||
        bodyAckFlash > 0.05 ||
        pointerGazeWeight > 0.04 ||
        hoverFaceCamTimer > 0.02 ||
        curiosityPulse > 0.04 ||
        reflexBlinkTimer > 0.01
      );
      const targetInterval = fastVisor ? (1 / 30) : (1 / 22);
      if (t - visorLastDrawTime < targetInterval) return;
    }
    visorLastDrawTime = t;

    const liveLevels = liveClient.sampleLevels();
    liveMicLevel = liveLevels.inputLevel;
    liveSpeakLevel = liveLevels.outputLevel;

    const c = visorCtx;
    c.drawImage(visorStaticCanvas, 0, 0);

    const listeningMode = listenEnergy > 0.25;
    drawVisorMicIcon(c, listeningMode);

    // Органичное неритмичное моргание + рефлекторное моргание при клике пользователя и подтверждении по корпусу
    const ackReflex = bodyAckFlash > 0.45 ? (bodyAckFlash - 0.45) / 0.55 : 0;
    const rawOpenness = computeAssistantBlinkOpenness(t, Math.max(reflexBlinkTimer, ackReflex));
    const openness = mode === 'financial_seed'
      ? rawOpenness * Math.max(0.05, 1 - finVisorClose * 0.95)
      : rawOpenness;

    // Живое дыхание взгляда и расширение глаз при интересе к действию пользователя
    const breathAmp = Math.sin(t * 2.15) * 1.1;
    const speechInflect = speakEnergy * (0.5 + 0.5 * Math.sin(t * 7.8));
    const eyeRx = 46 + curiosityPulse * 2.2 + speechInflect * 1.6;
    const eyeRy = (listeningMode ? 31 : (34.5 + curiosityPulse * 3.8 + speechInflect * 2.8)) + breathAmp * 0.55;
    const eyeY = 248;
    const eyeEnergy = Math.max(speakEnergy * 0.88, listenEnergy * 0.78, bodyAckFlash, curiosityPulse * 0.65);

    // Асимметричный «любопытный» приподъём бровей при наведении/клике пользователя
    const gazeSideBias = Math.max(-1, Math.min(1, smoothEyeGazeX / 16));
    const leftBrowLift = Math.max(0, curiosityPulse * (0.65 - gazeSideBias * 0.35) + pointerGazeWeight * 0.24 + speechInflect * 0.42);
    const rightBrowLift = Math.max(0, curiosityPulse * (0.65 + gazeSideBias * 0.35) + pointerGazeWeight * 0.24 + speechInflect * 0.42);
    // Лёгкий тёплый прищур нижних век при обращении к пользователю / клике по корпусу
    const warmSquint = Math.min(1, bodyAckFlash * 0.95 + speakEnergy * 0.22);

    // Мягкие живые индикаторы «щёк/висков» под глазами (кэшированный спрайт без createRadialGradient)
    const cheekGlow = Math.min(1, bodyAckFlash * 0.8 + speakEnergy * 0.42 + curiosityPulse * 0.52 + listenEnergy * 0.45);
    if (cheekGlow > 0.04) {
      const cheekSprite = listeningMode ? cheekGlowMint : cheekGlowCyan;
      c.save();
      c.globalAlpha = cheekGlow * 0.78;
      c.drawImage(cheekSprite, 138 - 34, 296 - 34, 68, 68);
      c.drawImage(cheekSprite, 374 - 34, 296 - 34, 68, 68);
      c.restore();
    }

    // Два живых выразительных OLED-глаза (взгляд опережает поворот корпуса к курсору/клику пользователя)
    const sockX = smoothEyeGazeX * 0.46;
    const sockY = smoothEyeGazeY * 0.42;
    drawLivingOledEye(c, {
      cx: 176 + sockX,
      cy: eyeY + sockY,
      rx: eyeRx,
      ry: eyeRy,
      side: -1,
      openness,
      gazeX: smoothEyeGazeX * 0.58,
      gazeY: smoothEyeGazeY * 0.58,
      listeningMode,
      energyBoost: eyeEnergy,
      curiosity: Math.max(curiosityPulse, pointerGazeWeight * 0.45),
      warmSquint,
      browLift: leftBrowLift,
      timeSec: t,
    });
    drawLivingOledEye(c, {
      cx: 336 + sockX,
      cy: eyeY + sockY,
      rx: eyeRx,
      ry: eyeRy,
      side: 1,
      openness,
      gazeX: smoothEyeGazeX * 0.58,
      gazeY: smoothEyeGazeY * 0.58,
      listeningMode,
      energyBoost: eyeEnergy,
      curiosity: Math.max(curiosityPulse, pointerGazeWeight * 0.45),
      warmSquint,
      browLift: rightBrowLift,
      timeSec: t,
    });

    // Нижняя полоса голосового эквалайзера (как на референсе: ...|||...)
    const waveY = 366;
    const waveSpan = 148;
    c.save();
    // Тонкие боковые направляющие штрихи рядом с волной
    c.strokeStyle = listeningMode ? 'rgba(52, 211, 153, 0.35)' : 'rgba(96, 165, 250, 0.32)';
    c.lineWidth = 1.6;
    c.beginPath();
    c.moveTo(128, waveY); c.lineTo(164, waveY);
    c.moveTo(348, waveY); c.lineTo(384, waveY);
    c.stroke();

    for (let col = 0; col < MIXER_COLS; col++) {
      const u = (col / (MIXER_COLS - 1)) * 2 - 1;
      const x = 256 + u * (waveSpan * 0.5);
      const rawH = computeAssistantMixerBarHeight(col, MIXER_COLS, t, speakEnergy, listenEnergy, liveMicLevel);
      const bell = Math.pow(Math.max(0, Math.cos(u * Math.PI * 0.5)), 1.35);
      const maxBarH = 12 + bell * 44;
      const h = Math.max(3.5, rawH * maxBarH * (0.58 + Math.max(speakEnergy, listenEnergy) * 0.72));
      const bw = 4.2;

      // Мягкое свечение столбика
      c.fillStyle = listeningMode ? 'rgba(52, 211, 153, 0.26)' : 'rgba(56, 189, 248, 0.28)';
      c.fillRect(x - bw * 1.15, waveY - h * 0.5 - 3, bw * 2.3, h + 6);

      // Яркое ядро столбика
      c.fillStyle = listeningMode
        ? (rawH > 0.62 ? '#d1fae5' : '#34d399')
        : (rawH > 0.62 ? '#e0f2fe' : '#60a5fa');
      if (typeof c.roundRect === 'function') {
        c.beginPath();
        c.roundRect(x - bw * 0.5, waveY - h * 0.5, bw, h, bw * 0.5);
        c.fill();
      } else {
        c.fillRect(x - bw * 0.5, waveY - h * 0.5, bw, h);
      }
    }
    c.restore();

    visorTex.needsUpdate = true;
  }

  // 1.7 Ровная голографическая проекция вперёд чуть ниже основания пентагона (кнопка микрофона + закрыть ✕)
  const projAnchor = new THREE.Group();
  projAnchor.visible = false;
  assistantGroup.add(projAnchor);

  const PROJ_W = 2.42;
  const PROJ_H = 0.94;
  const PROJ_POS = new THREE.Vector3(0, -1.56 * (MONOLITH_SCALE / 1.18), 1.02);
  const PROJ_TILT_X = -0.13;

  const projPivot = new THREE.Group();
  projPivot.position.copy(PROJ_POS);
  projPivot.rotation.x = PROJ_TILT_X;
  projAnchor.add(projPivot);

  const projCornersLocal = [
    new THREE.Vector3(-PROJ_W * 0.48, PROJ_H * 0.46, 0),
    new THREE.Vector3(PROJ_W * 0.48, PROJ_H * 0.46, 0),
    new THREE.Vector3(PROJ_W * 0.48, -PROJ_H * 0.46, 0),
    new THREE.Vector3(-PROJ_W * 0.48, -PROJ_H * 0.46, 0),
  ].map((v) => v.applyAxisAngle(new THREE.Vector3(1, 0, 0), PROJ_TILT_X).add(PROJ_POS));

  const [nzL, nzR] = EMITTER_NOZZLES;
  const [cTL, cTR, cBR, cBL] = projCornersLocal;
  const cTM = cTL.clone().lerp(cTR, 0.5);
  const cBM = cBL.clone().lerp(cBR, 0.5);

  const twinBeamVerts = new Float32Array([
    nzL.x - 0.02, nzL.y, nzL.z,  nzL.x + 0.02, nzL.y, nzL.z,  cTM.x, cTM.y, cTM.z,  cTL.x, cTL.y, cTL.z,
    nzL.x - 0.02, nzL.y, nzL.z,  nzL.x + 0.02, nzL.y, nzL.z,  cBM.x, cBM.y, cBM.z,  cBL.x, cBL.y, cBL.z,
    nzR.x - 0.02, nzR.y, nzR.z,  nzR.x + 0.02, nzR.y, nzR.z,  cTR.x, cTR.y, cTR.z,  cTM.x, cTM.y, cTM.z,
    nzR.x - 0.02, nzR.y, nzR.z,  nzR.x + 0.02, nzR.y, nzR.z,  cBR.x, cBR.y, cBR.z,  cBM.x, cBM.y, cBM.z,
  ]);
  const twinBeamUvs = new Float32Array([
    0, 0, 1, 0, 1, 1, 0, 1,
    0, 0, 1, 0, 1, 1, 0, 1,
    0, 0, 1, 0, 1, 1, 0, 1,
    0, 0, 1, 0, 1, 1, 0, 1,
  ]);
  const twinBeamIndices = [
    0, 1, 2, 0, 2, 3,
    4, 5, 6, 4, 6, 7,
    8, 9, 10, 8, 10, 11,
    12, 13, 14, 12, 14, 15,
  ];
  const twinBeamGeo = new THREE.BufferGeometry();
  twinBeamGeo.setAttribute('position', new THREE.BufferAttribute(twinBeamVerts, 3));
  twinBeamGeo.setAttribute('uv', new THREE.BufferAttribute(twinBeamUvs, 2));
  twinBeamGeo.setIndex(twinBeamIndices);
  const twinBeamMat = createHoloBeamShaderMat(0x38bdf8);
  projAnchor.add(new THREE.Mesh(twinBeamGeo, twinBeamMat));

  const guideRayVerts = new Float32Array([
    nzL.x, nzL.y, nzL.z, cTL.x, cTL.y, cTL.z,
    nzL.x, nzL.y, nzL.z, cBL.x, cBL.y, cBL.z,
    nzR.x, nzR.y, nzR.z, cTR.x, cTR.y, cTR.z,
    nzR.x, nzR.y, nzR.z, cBR.x, cBR.y, cBR.z,
  ]);
  const guideRayGeo = new THREE.BufferGeometry();
  guideRayGeo.setAttribute('position', new THREE.BufferAttribute(guideRayVerts, 3));
  const guideRayMat = new THREE.LineBasicMaterial({
    color: 0x7dd3fc,
    transparent: true,
    opacity: 0,
    blending: THREE.AdditiveBlending,
    depthWrite: false,
    fog: false,
  });
  projAnchor.add(new THREE.LineSegments(guideRayGeo, guideRayMat));

  const projLogW = 1024;
  const projLogH = 404;
  const projTexW = getCrispCanvasWidth(380, Math.min(window.devicePixelRatio || 1, 2), _isLightProfile ? 1024 : 1280, 1536);
  const projTexScale = projTexW / projLogW;
  const projTexH = Math.round(projLogH * projTexScale);
  const projCanvas = document.createElement('canvas');
  projCanvas.width = projTexW;
  projCanvas.height = projTexH;
  const projCtx = projCanvas.getContext('2d');
  const projTex = new THREE.CanvasTexture(projCanvas);
  configureUiTextTexture(projTex, maxAnisotropy, true);

  const projCardMat = new THREE.MeshBasicMaterial({
    map: projTex,
    transparent: true,
    opacity: 0,
    side: THREE.DoubleSide,
    depthWrite: false,
    fog: false,
    toneMapped: false,
  });
  const projCardMesh = new THREE.Mesh(createChamferedPlaneGeometry(PROJ_W, PROJ_H, 0.09), projCardMat);
  projPivot.add(projCardMesh);

  const PROJ_BUTTONS = [
    { id: 'assistant-mic', x: 0.045, y: 0.23, w: 0.78, h: 0.68 },
    { id: 'assistant-close', x: 0.855, y: 0.07, w: 0.115, h: 0.28 },
  ];
  const projBtnEntries = PROJ_BUTTONS.map((def) => {
    const bw = def.w * PROJ_W;
    const bh = def.h * PROJ_H;
    const bx = (def.x + def.w * 0.5 - 0.5) * PROJ_W;
    const by = (0.5 - (def.y + def.h * 0.5)) * PROJ_H;
    const capGroup = new THREE.Group();
    capGroup.position.set(bx, by, 0.018);

    const capMat = new THREE.MeshBasicMaterial({
      color: def.id === 'assistant-close' ? 0xfb7185 : 0x38bdf8,
      transparent: true,
      opacity: 0,
      blending: THREE.AdditiveBlending,
      depthWrite: false,
      side: THREE.DoubleSide,
      fog: false,
      toneMapped: false,
    });
    const capGeo = createChamferedPlaneGeometry(bw, bh, 0.045);
    const capMesh = new THREE.Mesh(capGeo, capMat);
    capMesh.userData.assistantButtonId = def.id;

    const rimMat = new THREE.LineBasicMaterial({
      color: def.id === 'assistant-close' ? 0xfb7185 : 0x7dd3fc,
      transparent: true,
      opacity: 0.35,
      blending: THREE.AdditiveBlending,
      depthWrite: false,
      fog: false,
    });
    const rimMesh = new THREE.LineSegments(new THREE.EdgesGeometry(capGeo, 15), rimMat);
    rimMesh.position.z = 0.004;

    capGroup.add(capMesh, rimMesh);
    projPivot.add(capGroup);
    return {
      def,
      capGroup,
      capMesh,
      capMat,
      rimMat,
      hoverAmount: 0,
      hoverTarget: 0,
      hoverTween: null,
      pressAmount: 0,
      pressTarget: 0,
      pressTween: null,
    };
  });

  // =========================================================================
  // 2. ПЕРЕЛЁТ ЗЕЛЁНОЙ ПРОЕКЦИИ МИКРОФОНА НА БОК ОСНОВНОЙ ПАНЕЛИ (ПОСЛЕ 1-ГО НАЖАТИЯ)
  // =========================================================================
  const dockTransferGroup = new THREE.Group();
  dockTransferGroup.name = 'MicProjectionTransfer';
  dockTransferGroup.visible = false;
  scene.add(dockTransferGroup);

  const transferCardGeo = createChamferedPlaneGeometry(0.76, 0.88, 0.07);
  const transferCardMat = new THREE.MeshBasicMaterial({
    color: 0x34d399,
    transparent: true,
    opacity: 0.78,
    blending: THREE.AdditiveBlending,
    depthWrite: false,
    side: THREE.DoubleSide,
    fog: false,
    toneMapped: false,
  });
  const transferCardMesh = new THREE.Mesh(transferCardGeo, transferCardMat);
  const transferCardRim = new THREE.LineSegments(
    new THREE.EdgesGeometry(transferCardGeo, 15),
    new THREE.LineBasicMaterial({
      color: 0xa7f3d0,
      transparent: true,
      opacity: 0.95,
      blending: THREE.AdditiveBlending,
      depthWrite: false,
      fog: false,
    })
  );
  transferCardMesh.add(transferCardRim);

  const transferFlare = new THREE.Sprite(new THREE.SpriteMaterial({
    map: pointSpriteTex || null,
    color: 0x34d399,
    transparent: true,
    opacity: 0.92,
    blending: THREE.AdditiveBlending,
    depthWrite: false,
    fog: false,
  }));
  transferFlare.scale.setScalar(1.15);
  transferCardMesh.add(transferFlare);
  dockTransferGroup.add(transferCardMesh);

  const TRANSFER_TRAIL_PTS = 18;
  const transferTrailPositions = new Float32Array(TRANSFER_TRAIL_PTS * 3);
  const transferTrailGeo = new THREE.BufferGeometry();
  transferTrailGeo.setAttribute('position', new THREE.BufferAttribute(transferTrailPositions, 3));
  const transferTrailMat = new THREE.LineBasicMaterial({
    color: 0x34d399,
    transparent: true,
    opacity: 0.85,
    blending: THREE.AdditiveBlending,
    depthWrite: false,
    fog: false,
  });
  const transferTrailLine = new THREE.Line(transferTrailGeo, transferTrailMat);
  transferTrailLine.frustumCulled = false;
  dockTransferGroup.add(transferTrailLine);

  let hasDockedMicToPanel = false;
  let dockTransferActive = false;
  let dockTransferProgress = 0;
  const _transferStart = new THREE.Vector3();
  const _transferCtrl = new THREE.Vector3();
  const _transferEnd = new THREE.Vector3();
  const _transferPos = new THREE.Vector3();

  function launchGreenMicProjectionToPanel() {
    if (hasDockedMicToPanel || dockTransferActive || !roboMenuRig?.getMicDockWorldPosition) return;
    projPivot.updateMatrixWorld(true);
    projPivot.getWorldPosition(_transferStart);
    roboMenuRig.getMicDockWorldPosition(_transferEnd);
    _transferCtrl.copy(_transferStart).lerp(_transferEnd, 0.5);
    _transferCtrl.y += 1.25;
    _transferCtrl.z += 1.40;
    dockTransferActive = true;
    dockTransferProgress = 0;
    dockTransferGroup.visible = true;
    sfx?.playDataTransferSound?.(true);
  }

  // =========================================================================
  // 3. ПРОЕКЦИЯ КНОПКИ «ВЫЗВАТЬ ПОМОЩНИКА» ИЗ КРУГЛОЙ ЛИНЗЫ ПРАВОЙ БАШНИ
  // =========================================================================
  const callGroup = new THREE.Group();
  callGroup.name = 'AssistantCallProjection';
  callGroup.visible = false;
  scene.add(callGroup);

  const CALL_W = isMobile ? 2.15 : 2.38;
  const CALL_H = isMobile ? 0.78 : 0.84;
  const CALL_TARGET_POS = new THREE.Vector3(isMobile ? 4.08 : 5.38, isMobile ? 2.86 : 2.95, isMobile ? 2.68 : 2.55);
  const CALL_ROT_Y = isMobile ? -0.14 : -0.20;

  const callCardPivot = new THREE.Group();
  callCardPivot.position.copy(CALL_TARGET_POS);
  callCardPivot.rotation.set(0, CALL_ROT_Y, 0);
  callGroup.add(callCardPivot);

  const callLogW = 960;
  const callLogH = 340;
  const callTexW = getCrispCanvasWidth(360, Math.min(window.devicePixelRatio || 1, 2), _isLightProfile ? 1024 : 1280, 1536);
  const callTexScale = callTexW / callLogW;
  const callTexH = Math.round(callLogH * callTexScale);
  const callCanvas = document.createElement('canvas');
  callCanvas.width = callTexW;
  callCanvas.height = callTexH;
  const callCtx = callCanvas.getContext('2d');
  const callTex = new THREE.CanvasTexture(callCanvas);
  configureUiTextTexture(callTex, maxAnisotropy, true);

  const callCardMat = new THREE.MeshBasicMaterial({
    map: callTex,
    transparent: true,
    opacity: 0.96,
    side: THREE.DoubleSide,
    depthWrite: false,
    fog: false,
    toneMapped: false,
  });
  const callCardGeo = createChamferedPlaneGeometry(CALL_W, CALL_H, 0.085);
  const callCardMesh = new THREE.Mesh(callCardGeo, callCardMat);
  callCardMesh.userData.assistantButtonId = 'assistant-call';

  const callHoverMat = new THREE.MeshBasicMaterial({
    color: 0x38bdf8,
    transparent: true,
    opacity: 0,
    blending: THREE.AdditiveBlending,
    depthWrite: false,
    side: THREE.DoubleSide,
    fog: false,
    toneMapped: false,
  });
  const callHoverMesh = new THREE.Mesh(callCardGeo, callHoverMat);
  callHoverMesh.position.z = 0.012;

  const callRimMat = new THREE.LineBasicMaterial({
    color: 0x7dd3fc,
    transparent: true,
    opacity: 0.65,
    blending: THREE.AdditiveBlending,
    depthWrite: false,
    fog: false,
  });
  const callRim = new THREE.LineSegments(new THREE.EdgesGeometry(callCardGeo, 15), callRimMat);
  callRim.position.z = 0.016;
  callCardPivot.add(callCardMesh, callHoverMesh, callRim);

  const callBeamPositions = new Float32Array(12);
  const callBeamGeo = new THREE.BufferGeometry();
  callBeamGeo.setAttribute('position', new THREE.BufferAttribute(callBeamPositions, 3));
  callBeamGeo.setAttribute('uv', new THREE.BufferAttribute(new Float32Array([0, 0, 1, 0, 1, 1, 0, 1]), 2));
  callBeamGeo.setIndex([0, 1, 2, 0, 2, 3]);
  const callBeamMat = createHoloBeamShaderMat(0x38bdf8);
  const callBeamMesh = new THREE.Mesh(callBeamGeo, callBeamMat);
  callBeamMesh.frustumCulled = false;
  callGroup.add(callBeamMesh);

  const callRayPositions = new Float32Array(2 * 6);
  const callRayGeo = new THREE.BufferGeometry();
  callRayGeo.setAttribute('position', new THREE.BufferAttribute(callRayPositions, 3));
  const callRayMat = new THREE.LineBasicMaterial({
    color: 0x7dd3fc,
    transparent: true,
    opacity: 0,
    blending: THREE.AdditiveBlending,
    depthWrite: false,
    fog: false,
  });
  const callRayLines = new THREE.LineSegments(callRayGeo, callRayMat);
  callRayLines.frustumCulled = false;
  callGroup.add(callRayLines);

  if (cubeRig?.rightCamLens) {
    cubeRig.rightCamLens.userData.assistantButtonId = 'assistant-call';
  }

  // =========================================================================
  // 4. СОСТОЯНИЕ, МИКРОФОН, ОБРАЩЕНИЕ К КАМЕРЕ И ОТРИСОВКА ХОЛСТОВ
  // =========================================================================
  // Режимы: 'hidden' | 'approaching' | 'hovering' | 'departing'
  let mode = 'hidden';
  let flightProgress = 0; // 0..1 для подлёта и 0..1 для обратного отлёта
  let projDeploy = 0;
  let callDeploy = 0;
  let greetingSpeaking = false;
  let isSpeaking = false;
  let isListening = false;
  let liveStatus = 'idle'; // 'idle' | 'connecting' | 'listening' | 'speaking' | 'error'
  let liveErrorText = '';
  let userFocusTimer = 0; // > 0: помощник полностью повёрнут к камере пользователя (по клику на корпус)
  let bodyAckFlash = 0;
  let speakEnergy = 0;
  let listenEnergy = 0;
  let hoveredId = null;
  let pressedId = null;
  const callHoverState = { amt: 0 };
  let callHoverTarget = 0;
  let callHoverTween = null;

  let liveMicLevel = 0;
  let liveSpeakLevel = 0;
  let lastSyncedMuted = false;
  let hasGreetedLiveThisAppearance = false;
  let liveAutoGreetTriggered = false;
  let dismissedWithStandby = false;
  let userDismissedAssistant = false;
  let hasCompletedInitialGuideGreeting = false;
  let pendingInitialGuideGreeting = false;
  let pendingResumeOnArrival = false;
  let miniPlateController = null;
  const _miniPlateStateObj = {
    assistantPresent: false,
    voiceActive: false,
    isSpeaking: false,
    isListening: false,
    hasPriorDialogue: false,
    inAnalysisSpace: true,
  };

  function setMiniPlateController(ctrl) {
    miniPlateController = ctrl || null;
  }

  function cancelSpeechSynthesisFallback() {
    if (typeof window !== 'undefined' && window.speechSynthesis) {
      try {
        window.speechSynthesis.cancel();
      } catch {
        // noop
      }
    }
  }

  function speakFallbackPhrase(text) {
    const clean = typeof text === 'string' ? text.trim() : '';
    if (!clean || voicePlayer?.audioState?.muted) return false;
    if (typeof window === 'undefined' || !window.speechSynthesis || typeof window.SpeechSynthesisUtterance !== 'function') {
      return false;
    }
    try {
      cancelSpeechSynthesisFallback();
      const utter = new window.SpeechSynthesisUtterance(clean);
      utter.lang = 'ru-RU';
      utter.rate = 1.02;
      greetingSpeaking = true;
      syncVoiceFlags();
      redrawProjCanvas();
      utter.onend = () => {
        greetingSpeaking = false;
        syncVoiceFlags();
        redrawProjCanvas();
      };
      utter.onerror = () => {
        greetingSpeaking = false;
        syncVoiceFlags();
        redrawProjCanvas();
      };
      window.speechSynthesis.speak(utter);
      return true;
    } catch {
      greetingSpeaking = false;
      syncVoiceFlags();
      return false;
    }
  }

  function syncVoiceFlags() {
    isSpeaking = greetingSpeaking || liveStatus === 'speaking';
    isListening = liveStatus === 'connecting' || liveStatus === 'listening';
  }

  function syncPanelMicDock() {
    const channelOpen = liveStatus === 'connecting' || liveStatus === 'listening' || liveStatus === 'speaking';
    roboMenuRig?.setAssistantMicState?.({
      docked: hasDockedMicToPanel,
      active: channelOpen,
    });
  }

  const liveClient = createGeminiLiveClient({
    getApiKey: () => apiKeyController?.getApiKey?.() || '',
    getSystemInstruction: (compressedContext) =>
      buildAssistantSystemInstruction(
        ASSISTANT_SYSTEM_INSTRUCTION_PRESET,
        state,
        compressedContext,
        sessionActionLog?.getSummary?.() || ''
      ),
    getMuted: () => Boolean(voicePlayer?.audioState?.muted),
    onSetupComplete: () => {
      hasGreetedLiveThisAppearance = true;
    },
    onVoiceDismiss: () => {
      dismissedWithStandby = true;
      userDismissedAssistant = true;
      handleDismissAcrossSpaces({ preserveHistory: true, fromVoice: true });
    },
    onStatusChange: ({ status: nextSt, error: errMsg }) => {
      liveStatus = nextSt;
      liveErrorText = errMsg || '';
      syncVoiceFlags();
      if (liveStatus === 'listening' || liveStatus === 'speaking') {
        userFocusTimer = Math.max(userFocusTimer, 8.0);
      }
      syncPanelMicDock();
      apiKeyController?.setLiveStatus?.({ status: liveStatus, error: liveErrorText });
      redrawProjCanvas();
    },
    onError: ({ code, message }) => {
      if (code === 'missing_key') {
        apiKeyController?.openPrompt?.('Вставьте API-ключ Google AI Studio — помощник сразу представится', () => {
          if (mode === 'hovering' || mode === 'approaching' || mode === 'guide_perch' || state.financialGuaranteeActive) {
            startLiveMic({ autoGreet: !hasGreetedLiveThisAppearance && !dismissedWithStandby, resumeDialogue: dismissedWithStandby });
          }
        });
      } else if (code === 'invalid_key') {
        apiKeyController?.openPrompt?.(message || 'Неверный API-ключ Google AI Studio', () => {
          if (mode === 'hovering' || mode === 'approaching' || mode === 'guide_perch' || state.financialGuaranteeActive) {
            startLiveMic({ autoGreet: !hasGreetedLiveThisAppearance && !dismissedWithStandby, resumeDialogue: dismissedWithStandby });
          }
        });
      }
    },
  });

  function pushSessionActionContext(formattedLine) {
    const clean = typeof formattedLine === 'string' ? formattedLine.trim() : '';
    if (!clean || !liveClient.isActive()) return false;
    return liveClient.sendSilentContextUpdate(
      `[ОБНОВЛЕНИЕ ЛОГА СЕССИИ — НЕ ОТВЕЧАЙ САМ, ПРОСТО ЗАПОМНИ КОНТЕКСТ]: Пользователь выполнил действие: ${clean}`
    );
  }

  function stopLiveMic({ preserveHistory = true } = {}) {
    liveClient.stop({ preserveHistory });
    liveStatus = 'idle';
    liveErrorText = '';
    liveMicLevel = 0;
    liveSpeakLevel = 0;
    syncVoiceFlags();
    syncPanelMicDock();
    apiKeyController?.setLiveStatus?.({ status: 'idle', error: '' });
  }

  function startLiveMic({
    autoGreet = !hasGreetedLiveThisAppearance,
    optionalMic = false,
    resumeDialogue = false,
    waitForUser = false,
    customPrompt = '',
  } = {}) {
    if (apiKeyController && !apiKeyController.hasApiKey()) {
      liveStatus = 'error';
      liveErrorText = 'Вставьте API-ключ (кнопка 🔑)';
      syncVoiceFlags();
      sfx?.playDataTransferSound?.(false);
      redrawProjCanvas();
      apiKeyController.openPrompt('Вставьте API-ключ Google AI Studio для живого голосового диалога', () => {
        if (mode === 'hovering' || mode === 'approaching' || mode === 'guide_perch' || state.financialGuaranteeActive) {
          startLiveMic({ autoGreet: !hasGreetedLiveThisAppearance && !resumeDialogue, optionalMic, resumeDialogue, waitForUser, customPrompt });
        }
      });
      return;
    }

    dismissedWithStandby = false;
    userDismissedAssistant = false;
    userFocusTimer = Math.max(userFocusTimer, 10.0);
    voicePlayer?.stopAssistantGreeting?.();
    cancelSpeechSynthesisFallback();
    greetingSpeaking = false;
    liveErrorText = '';
    sfx?.playDataTransferSound?.(false);

    // Стыкуем зелёную проекцию микрофона на бок основной панели, когда помощник уже парит перед пользователем
    if (mode === 'hovering' && !hasDockedMicToPanel && !dockTransferActive) {
      launchGreenMicProjectionToPanel();
    } else {
      syncPanelMicDock();
    }

    let initialPrompt = '';
    if (customPrompt) {
      initialPrompt = customPrompt;
    } else if (waitForUser || resumeDialogue || liveClient.hasConversationHistory()) {
      // При возобновлении диалога помощник НЕ начинает говорить сам — тихо слушает и ждёт вопроса/ответа пользователя
      initialPrompt = '';
    } else if (autoGreet) {
      initialPrompt = buildAssistantPhantomGreetingPrompt(pickRandomArrivalGreeting(), state);
    }

    liveClient.start({ initialPrompt, optionalMic, preserveHistory: true });
    redrawProjCanvas();
  }

  /**
   * Отправляет скрытый голосовой промпт в Gemini Live API БЕЗ возврата 3D-корпуса помощника
   * (используется в Сценариях «Финансовой гарантии» и боковых пространствах).
   * Если пользователь ранее выключил помощника — кнопки его повторно НЕ включают.
   */
  function triggerVoiceOnlyPrompt(promptText) {
    const clean = typeof promptText === 'string' ? promptText.trim() : '';
    if (!clean) return false;
    if (userDismissedAssistant) return false;
    if (apiKeyController && !apiKeyController.hasApiKey()) {
      return false;
    }
    voicePlayer?.stopAssistantGreeting?.();
    cancelSpeechSynthesisFallback();
    greetingSpeaking = false;
    liveClient.unlockAudio?.();
    if (liveClient.isActive()) {
      liveClient.sendTextTurn(clean, { interrupt: true });
      return true;
    }
    liveClient.start({ initialPrompt: clean, optionalMic: true, preserveHistory: true });
    return true;
  }

  /**
   * Реакция голосового помощника на нажатие одной из 3 кнопок Доски-путеводителя.
   * Если пользователь ранее выключил помощника — кнопки путеводителя его НЕ включают.
   */
  function triggerGuideSectionReaction(sectionId) {
    if (userDismissedAssistant) return false;
    const section = ASSISTANT_GUIDE_SECTIONS[sectionId] || ASSISTANT_GUIDE_SECTIONS.analysis;
    const reactionPrompt = buildGuideButtonReactionPrompt(section.id, state);
    hasGreetedLiveThisAppearance = true;
    liveAutoGreetTriggered = true;
    voicePlayer?.stopAssistantGreeting?.();
    cancelSpeechSynthesisFallback();
    greetingSpeaking = false;

    if (!apiKeyController || apiKeyController.hasApiKey()) {
      liveClient.unlockAudio?.();
      if (liveClient.isActive()) {
        liveClient.sendTextTurn(reactionPrompt, { interrupt: true });
      } else {
        liveClient.start({ initialPrompt: reactionPrompt, optionalMic: true, preserveHistory: true });
      }
      redrawProjCanvas();
      return true;
    }

    return speakFallbackPhrase(section.fallbackSpeech);
  }

  // Подключаем зелёную боковую кнопку микрофона на основной панели к управлению помощником
  roboMenuRig?.setAssistantMicHandler?.(() => {
    if (mode === 'hidden' || mode === 'departing') {
      summon({ resumeDialogue: liveClient.hasConversationHistory(), fromUser: true });
      return;
    }
    if (mode === 'hovering') {
      toggleMicrophone();
    }
  });

  let lastCallDrawKey = '';
  function redrawCallCanvas(force = false) {
    const isHov = hoveredId === 'assistant-call';
    const isPrs = pressedId === 'assistant-call';
    const key = `${isHov ? 1 : 0}|${isPrs ? 1 : 0}`;
    if (!force && key === lastCallDrawKey) return;
    lastCallDrawKey = key;

    const c = callCtx;
    c.save();
    c.setTransform(callTexScale, 0, 0, callTexScale, 0, 0);
    c.clearRect(0, 0, callLogW, callLogH);

    const bgGrad = c.createLinearGradient(0, 0, callLogW, callLogH);
    bgGrad.addColorStop(0, isHov ? 'rgba(8, 22, 50, 0.95)' : 'rgba(5, 11, 26, 0.92)');
    bgGrad.addColorStop(1, isHov ? 'rgba(15, 28, 62, 0.95)' : 'rgba(9, 15, 34, 0.92)');
    chamferRectPath(c, 10, 10, callLogW - 20, callLogH - 20, 30);
    c.fillStyle = bgGrad;
    c.fill();

    c.lineWidth = isHov ? 5.5 : 4;
    c.strokeStyle = isHov ? '#7dd3fc' : 'rgba(56, 189, 248, 0.78)';
    c.stroke();

    chamferRectPath(c, 22, 22, callLogW - 44, callLogH - 44, 22);
    c.lineWidth = 1.5;
    c.strokeStyle = 'rgba(125, 211, 252, 0.28)';
    c.stroke();

    // Значок обновлённого модульного кибертронского 3D-помощника (автобот+десептикон с прижатыми боковыми торцами щитов)
    const icx = 128;
    const icy = callLogH * 0.5;
    c.save();
    c.translate(icx, icy);
    const ringGrad = c.createRadialGradient(0, 0, 12, 0, 0, 76);
    ringGrad.addColorStop(0, isHov ? 'rgba(56, 189, 248, 0.36)' : 'rgba(14, 165, 233, 0.22)');
    ringGrad.addColorStop(1, 'rgba(14, 165, 233, 0.0)');
    c.fillStyle = ringGrad;
    c.beginPath();
    c.arc(0, 0, 76, 0, Math.PI * 2);
    c.fill();

    // Прижатые боковые торцы модульных щитов SECUDEX (вид спереди — тонкий бронированный профиль)
    [-1, 1].forEach((side) => {
      c.save();
      c.fillStyle = '#1e293b';
      c.strokeStyle = '#38bdf8';
      c.lineWidth = 1.8;
      c.fillRect(side > 0 ? 44 : -53, -22, 9, 44);
      c.strokeRect(side > 0 ? 44 : -53, -22, 9, 44);
      c.restore();
    });

    // Парные скошенные плавники-рога десептикона + центральный гребень автобота
    [-1, 1].forEach((side) => {
      c.save();
      c.beginPath();
      c.moveTo(side * 12, -38);
      c.lineTo(side * 34, -52);
      c.lineTo(side * 28, -28);
      c.closePath();
      c.fillStyle = '#1e293b';
      c.fill();
      c.lineWidth = 2;
      c.strokeStyle = '#a855f7';
      c.stroke();
      c.restore();
    });

    // Основной гранёный кибертронский шлем
    const iconMechaOuter = MECHA_HELMET_VERTS.map(([x, y]) => [x * 46, -y * 46]);
    const iconMechaInner = MECHA_HELMET_VERTS.map(([x, y]) => [x * 33, -y * 33]);
    c.beginPath();
    traceRoundedPolygon(c, iconMechaOuter, 4);
    c.fillStyle = '#e5ecf6';
    c.fill();
    c.lineWidth = 3;
    c.strokeStyle = '#475569';
    c.stroke();

    // Центральный командирский гребень автобота
    c.fillStyle = '#eef4fb';
    c.strokeStyle = '#38bdf8';
    c.lineWidth = 1.8;
    c.beginPath();
    c.moveTo(-6, -32);
    c.lineTo(-4, -54);
    c.lineTo(4, -54);
    c.lineTo(6, -32);
    c.closePath();
    c.fill();
    c.stroke();

    // Тёмный угловатый кибер-визор
    c.beginPath();
    traceRoundedPolygon(c, iconMechaInner, 3);
    c.fillStyle = '#050d1e';
    c.fill();
    c.lineWidth = 2.2;
    c.strokeStyle = '#38bdf8';
    c.stroke();

    // Два спокойных голубых LED-глаза + полоска голосового эквалайзера
    c.fillStyle = '#7dd3fc';
    [-12, 12].forEach((ex) => {
      if (typeof c.roundRect === 'function') {
        c.beginPath();
        c.roundRect(ex - 7, -7, 14, 9, 3);
        c.fill();
      } else {
        c.fillRect(ex - 7, -7, 14, 9);
      }
    });
    const barHeights = [4, 9, 14, 9, 4];
    c.fillStyle = '#38bdf8';
    barHeights.forEach((h, idx) => {
      c.fillRect(-13 + idx * 6, 14 - h * 0.5, 3, h);
    });
    c.restore();

    c.restore();
    callTex.needsUpdate = true;
  }

  let lastProjDrawKey = '';
  function redrawProjCanvas(force = false) {
    const hovMic = hoveredId === 'assistant-mic';
    const prsMic = pressedId === 'assistant-mic';
    const hovClose = hoveredId === 'assistant-close';
    const prsClose = pressedId === 'assistant-close';
    const status = `${liveStatus}|${greetingSpeaking ? 1 : 0}|${liveErrorText ? 1 : 0}`;
    const key = `${status}|${hovMic ? 1 : 0}|${prsMic ? 1 : 0}|${hovClose ? 1 : 0}|${prsClose ? 1 : 0}|${hasDockedMicToPanel ? 1 : 0}`;
    if (!force && key === lastProjDrawKey) return;
    lastProjDrawKey = key;

    const c = projCtx;
    c.save();
    c.setTransform(projTexScale, 0, 0, projTexScale, 0, 0);
    c.clearRect(0, 0, projLogW, projLogH);

    const bgGrad = c.createLinearGradient(0, 0, projLogW, projLogH);
    bgGrad.addColorStop(0, 'rgba(4, 10, 24, 0.94)');
    bgGrad.addColorStop(1, 'rgba(10, 15, 36, 0.94)');
    chamferRectPath(c, 8, 8, projLogW - 16, projLogH - 16, 28);
    c.fillStyle = bgGrad;
    c.fill();

    const frameCol = isListening ? '#34d399' : (isSpeaking ? '#bae6fd' : 'rgba(56, 189, 248, 0.84)');
    c.lineWidth = 4.5;
    c.strokeStyle = frameCol;
    c.stroke();

    c.textAlign = 'left';
    c.textBaseline = 'middle';
    c.fillStyle = isListening ? '#6ee7b7' : '#7dd3fc';
    c.font = `800 24px ${MONO}`;
    c.fillText('SECUDEX // ГОЛОСОВОЙ ПОМОЩНИК', 42, 48);

    c.beginPath();
    c.arc(24, 48, 7, 0, Math.PI * 2);
    c.fillStyle = isListening ? '#34d399' : (isSpeaking ? '#bae6fd' : '#38bdf8');
    c.fill();

    // Кнопка «×» Закрыть
    const cx = 0.855 * projLogW;
    const cy = 0.07 * projLogH;
    const cw = 0.115 * projLogW;
    const ch = 0.28 * projLogH;
    chamferRectPath(c, cx, cy, cw, ch, 14);
    c.fillStyle = prsClose
      ? 'rgba(225, 29, 72, 0.65)'
      : (hovClose ? 'rgba(190, 18, 60, 0.50)' : 'rgba(136, 19, 55, 0.34)');
    c.fill();
    c.lineWidth = hovClose ? 3.5 : 2.5;
    c.strokeStyle = hovClose ? '#fda4af' : 'rgba(251, 113, 133, 0.72)';
    c.stroke();

    c.textAlign = 'center';
    c.textBaseline = 'middle';
    c.fillStyle = '#ffffff';
    c.font = `900 44px ${SANS}`;
    c.fillText('×', cx + cw * 0.5, cy + ch * 0.48);

    // Главная технологичная кнопка микрофона
    const mx = 0.045 * projLogW;
    const my = 0.23 * projLogH;
    const mw = 0.78 * projLogW;
    const mh = 0.68 * projLogH;
    chamferRectPath(c, mx, my, mw, mh, 24);
    const btnGrad = c.createLinearGradient(mx, my, mx + mw, my + mh);
    if (isListening) {
      btnGrad.addColorStop(0, hovMic ? 'rgba(16, 185, 129, 0.44)' : 'rgba(16, 185, 129, 0.30)');
      btnGrad.addColorStop(1, hovMic ? 'rgba(5, 150, 105, 0.42)' : 'rgba(6, 78, 59, 0.50)');
    } else if (isSpeaking) {
      btnGrad.addColorStop(0, 'rgba(14, 165, 233, 0.36)');
      btnGrad.addColorStop(1, 'rgba(79, 70, 229, 0.36)');
    } else {
      btnGrad.addColorStop(0, hovMic ? 'rgba(14, 165, 233, 0.32)' : 'rgba(12, 20, 38, 0.88)');
      btnGrad.addColorStop(1, hovMic ? 'rgba(79, 70, 229, 0.30)' : 'rgba(12, 20, 38, 0.80)');
    }
    c.fillStyle = btnGrad;
    c.fill();
    c.lineWidth = hovMic || isListening || isSpeaking ? 4.5 : 3;
    c.strokeStyle = isListening ? '#34d399' : (hovMic || isSpeaking ? '#7dd3fc' : 'rgba(56, 189, 248, 0.62)');
    c.stroke();

    const micCx = mx + 122;
    const micCy = my + mh * 0.5;
    c.save();
    c.translate(micCx, micCy);
    const halo = c.createRadialGradient(0, 0, 14, 0, 0, 82);
    halo.addColorStop(0, isListening ? 'rgba(52, 211, 153, 0.52)' : 'rgba(56, 189, 248, 0.42)');
    halo.addColorStop(1, 'rgba(56, 189, 248, 0)');
    c.fillStyle = halo;
    c.beginPath();
    c.arc(0, 0, 82, 0, Math.PI * 2);
    c.fill();

    c.strokeStyle = isListening ? '#34d399' : '#38bdf8';
    c.lineWidth = 4;
    c.setLineDash([28, 12]);
    c.beginPath();
    c.arc(0, 0, 68, 0, Math.PI * 2);
    c.stroke();
    c.setLineDash([]);

    c.fillStyle = isListening ? 'rgba(6, 78, 59, 0.94)' : 'rgba(6, 15, 36, 0.96)';
    c.beginPath();
    c.arc(0, 0, 54, 0, Math.PI * 2);
    c.fill();
    c.lineWidth = 3;
    c.strokeStyle = isListening ? '#6ee7b7' : '#7dd3fc';
    c.stroke();

    const micCol = isListening ? '#a7f3d0' : '#e0f2fe';
    c.fillStyle = micCol;
    c.beginPath();
    if (typeof c.roundRect === 'function') c.roundRect(-14, -32, 28, 40, 14);
    else chamferRectPath(c, -14, -32, 28, 40, 12);
    c.fill();

    c.strokeStyle = isListening ? '#064e3b' : '#0b1836';
    c.lineWidth = 2.5;
    for (let gy = -20; gy <= -4; gy += 8) {
      c.beginPath();
      c.moveTo(-9, gy);
      c.lineTo(9, gy);
      c.stroke();
    }

    c.strokeStyle = micCol;
    c.lineWidth = 5;
    c.lineCap = 'round';
    c.beginPath();
    c.arc(0, -4, 24, 0.12 * Math.PI, 0.88 * Math.PI);
    c.stroke();
    c.beginPath();
    c.moveTo(0, 20);
    c.lineTo(0, 34);
    c.moveTo(-16, 34);
    c.lineTo(16, 34);
    c.stroke();
    c.restore();

    const tx = mx + 230;
    c.textAlign = 'left';
    c.textBaseline = 'middle';
    c.fillStyle = liveStatus === 'error' ? '#fda4af' : (prsMic ? '#bae6fd' : '#ffffff');
    c.font = `900 42px ${SANS}`;
    let mainTitle = 'МИКРОФОН';
    if (greetingSpeaking) {
      mainTitle = '«ОБРАТИТЕСЬ КО МНЕ»';
    } else if (liveStatus === 'connecting') {
      mainTitle = 'ПОДКЛЮЧЕНИЕ LIVE...';
    } else if (liveStatus === 'speaking') {
      mainTitle = 'ОТВЕЧАЕТ ИИ...';
    } else if (liveStatus === 'listening') {
      mainTitle = 'СЛУШАЮ ВАС...';
    } else if (liveStatus === 'error') {
      mainTitle = 'НУЖЕН КЛЮЧ / ПОВТОР';
    }
    c.fillText(mainTitle, tx, my + mh * 0.38);

    c.fillStyle = liveStatus === 'error'
      ? '#fda4af'
      : (isListening ? '#6ee7b7' : (isSpeaking ? '#7dd3fc' : '#94a3b8'));
    c.font = `700 22px ${MONO}`;
    let subTitle = 'GOOGLE AI STUDIO • LIVE API';
    if (greetingSpeaking) {
      subTitle = 'НАЖМИТЕ ДЛЯ ЗАПУСКА GEMINI LIVE';
    } else if (liveStatus === 'connecting') {
      subTitle = 'GOOGLE AI STUDIO • ОТКРЫТИЕ КАНАЛА';
    } else if (liveStatus === 'speaking') {
      subTitle = 'GEMINI LIVE ГОВОРИТ • НАЖМИТЕ ДЛЯ СТОПА';
    } else if (liveStatus === 'listening') {
      subTitle = hasDockedMicToPanel
        ? 'GEMINI LIVE АКТИВЕН • ГОВОРИТЕ'
        : 'ПЕРЕНОС ПРОЕКЦИИ • ГОВОРИТЕ';
    } else if (liveStatus === 'error') {
      subTitle = liveErrorText
        ? liveErrorText.toUpperCase().slice(0, 38)
        : 'ПРОВЕРЬТЕ КНОПКУ КЛЮЧА В УГЛУ ЭКРАНА';
    }
    c.fillText(subTitle, tx, my + mh * 0.69);

    c.textAlign = 'center';
    c.fillStyle = hovClose ? '#fda4af' : '#64748b';
    c.font = `800 18px ${MONO}`;
    c.fillText('ЗАКРЫТЬ', cx + cw * 0.5, cy + ch + 26);

    c.restore();
    projTex.needsUpdate = true;
  }

  // =========================================================================
  // 5. УПРАВЛЕНИЕ СОСТОЯНИЯМИ (ПОДЛЁТ, ОБРАТНЫЙ ОТЛЁТ, ФОКУС НА КАМЕРУ, МИКРОФОН)
  // =========================================================================
  // Состояние автоматического зависания помощника над доской-путеводителем SECUDEX
  const _guidePerchTarget = { x: 0, y: 3.0, z: 14.0, scale: 0.68 };
  let guidePerchAnim = 0;
  let guidePerchGreetTriggered = false;
  let departDurationSec = 2.6;
  let finRetractProgress = 0;
  let finVisorClose = 0;
  let finThrusterPower = 0;

  function resetBodyMechanicalRig() {
    bodyPivot.scale.setScalar(MONOLITH_SCALE);
    crownModuleGroup.position.set(0, 0, 0);
    crownModuleGroup.scale.setScalar(1);
    for (let i = 0; i < sidePodGroups.length; i++) {
      const pod = sidePodGroups[i];
      pod.group.position.set(pod.basePosX, 0.04, -0.08);
      pod.group.rotation.set(pod.baseRotX, pod.baseRotY, pod.baseRotZ);
      pod.group.scale.setScalar(1);
    }
  }

  function enterFinancialSeed({ keepVoiceSession = false } = {}) {
    if (!keepVoiceSession) {
      stopLiveMic({ preserveHistory: true });
      hasGreetedLiveThisAppearance = false;
      liveAutoGreetTriggered = false;
      voicePlayer?.stopAssistantGreeting?.();
      cancelSpeechSynthesisFallback();
      greetingSpeaking = false;
      syncVoiceFlags();
    }
    resetBodyMechanicalRig();
    finRetractProgress = 0;
    finVisorClose = 0;
    finThrusterPower = 0.35;
    mode = 'financial_seed';
    flightProgress = 0;
    projDeploy = 0;
    userFocusTimer = 0;
    assistantGroup.visible = true;
    redrawProjCanvas();
  }

  function applyFinancialSeedPose(finState) {
    if (mode !== 'financial_seed' || !finState) return;
    finRetractProgress = Math.min(1, Math.max(0, finState.retractProgress || 0));
    finVisorClose = Math.min(1, Math.max(0, finState.visorClose || 0));
    finThrusterPower = Math.min(1, Math.max(0, finState.thrusterPower || 0));
    assistantGroup.visible = Boolean(finState.assistantVisible);
    if (!assistantGroup.visible) return;
    assistantGroup.position.set(finState.assistantX, finState.assistantY, finState.assistantZ);
    assistantGroup.scale.setScalar(Math.max(0.01, finState.assistantScale));
    assistantGroup.rotation.set(finState.assistantRotX || 0, finState.assistantRotY || 0, finState.assistantRotZ || 0);
  }

  function exitFinancialSeed({ keepVoiceSession = false } = {}) {
    if (!keepVoiceSession) {
      stopLiveMic({ preserveHistory: true });
      voicePlayer?.stopAssistantGreeting?.();
      cancelSpeechSynthesisFallback();
      greetingSpeaking = false;
      syncVoiceFlags();
    }
    if (mode !== 'financial_seed') return;
    resetBodyMechanicalRig();
    finRetractProgress = 0;
    finVisorClose = 0;
    finThrusterPower = 0;
    mode = 'hidden';
    _hoverPoseInitialized = false;
    assistantGroup.visible = false;
    thrusterFlareMat.opacity = 0;
  }

  function enterGuidePerch(perchTarget, { resumeDialogue = false, isInitialGuideOpen = false } = {}) {
    if (perchTarget) {
      _guidePerchTarget.x = Number.isFinite(perchTarget.x) ? perchTarget.x : _guidePerchTarget.x;
      _guidePerchTarget.y = Number.isFinite(perchTarget.y) ? perchTarget.y : _guidePerchTarget.y;
      _guidePerchTarget.z = Number.isFinite(perchTarget.z) ? perchTarget.z : _guidePerchTarget.z;
      _guidePerchTarget.scale = Number.isFinite(perchTarget.scale) ? perchTarget.scale : _guidePerchTarget.scale;
    }
    if (userDismissedAssistant && !resumeDialogue) {
      return;
    }
    if (!resumeDialogue && !isInitialGuideOpen && liveClient.isActive()) {
      // Возврат на доску при уже активной сессии — плавно переводим корпус без перезапуска приветствия
      resetBodyMechanicalRig();
      guidePerchAnim = 0;
      guidePerchGreetTriggered = true;
      pendingInitialGuideGreeting = false;
      pendingResumeOnArrival = false;
      mode = 'guide_perch';
      flightProgress = 0;
      projDeploy = 0;
      userFocusTimer = 9.0;
      assistantGroup.visible = true;
      redrawProjCanvas();
      return;
    }
    stopLiveMic({ preserveHistory: true });
    resetBodyMechanicalRig();
    dismissedWithStandby = false;
    if (resumeDialogue) {
      userDismissedAssistant = false;
    }
    pendingResumeOnArrival = Boolean(resumeDialogue);
    pendingInitialGuideGreeting = Boolean(isInitialGuideOpen && !hasCompletedInitialGuideGreeting && !resumeDialogue);
    hasGreetedLiveThisAppearance = !pendingInitialGuideGreeting;
    liveAutoGreetTriggered = !pendingInitialGuideGreeting;
    guidePerchAnim = 0;
    guidePerchGreetTriggered = false;
    departDurationSec = 1.15;
    mode = 'guide_perch';
    flightProgress = 0;
    projDeploy = 0;
    userFocusTimer = 9.0;
    assistantGroup.visible = true;
    redrawProjCanvas();
  }

  function updateGuidePerchTarget(perchTarget) {
    if (!perchTarget) return;
    if (Number.isFinite(perchTarget.x)) _guidePerchTarget.x = perchTarget.x;
    if (Number.isFinite(perchTarget.y)) _guidePerchTarget.y = perchTarget.y;
    if (Number.isFinite(perchTarget.z)) _guidePerchTarget.z = perchTarget.z;
    if (Number.isFinite(perchTarget.scale)) _guidePerchTarget.scale = perchTarget.scale;
  }

  function leaveGuidePerch({ preserveHistory = true } = {}) {
    if (mode !== 'guide_perch') return;
    departDurationSec = 1.15;
    dismiss({ preserveHistory });
  }

  /**
   * Плавный перелёт помощника с Доски-путеводителя в 1-е пространство Анализа
   * при нажатии на кнопку «Как работает анализ» — если пользователь ранее выключил
   * помощника, кнопка его повторно НЕ включает.
   */
  function enterAnalysisFromGuide() {
    if (userDismissedAssistant) return;
    resetBodyMechanicalRig();
    dismissedWithStandby = false;
    pendingResumeOnArrival = false;
    hasGreetedLiveThisAppearance = true;
    liveAutoGreetTriggered = true;
    departDurationSec = 2.6;
    mode = 'approaching';
    flightProgress = 0.45;
    projDeploy = 0;
    userFocusTimer = 9.0;
    assistantGroup.visible = true;
    triggerGuideSectionReaction('analysis');
    redrawProjCanvas(true);
  }

  function summon({ resumeDialogue = false, fromUser = true } = {}) {
    if (fromUser) {
      userDismissedAssistant = false;
    }
    if (mode === 'approaching' || mode === 'hovering') {
      if (resumeDialogue && !liveClient.isActive()) {
        startLiveMic({ resumeDialogue: true, waitForUser: true, optionalMic: false });
      }
      return;
    }
    stopLiveMic({ preserveHistory: true });
    dismissedWithStandby = false;
    pendingResumeOnArrival = Boolean(resumeDialogue || liveClient.hasConversationHistory());
    hasGreetedLiveThisAppearance = pendingResumeOnArrival;
    liveAutoGreetTriggered = false;
    departDurationSec = 2.6;
    // Разблокируем WebAudio прямо в пользовательском клике вызова помощника
    liveClient.unlockAudio?.();
    mode = 'approaching';
    flightProgress = 0;
    projDeploy = 0;
    userFocusTimer = 7.5;
    assistantGroup.visible = true;
    sfx?.playContractBeamSound?.();
    redrawProjCanvas(true);
  }

  function dismiss({ preserveHistory = true, byUser = false } = {}) {
    if (byUser) {
      userDismissedAssistant = true;
      dismissedWithStandby = true;
    }
    if (mode === 'hidden' || mode === 'departing') return;
    const fromGuide = mode === 'guide_perch';
    liveClient.disableMicrophoneInput?.();
    stopLiveMic({ preserveHistory });
    pendingResumeOnArrival = false;
    hasGreetedLiveThisAppearance = false;
    liveAutoGreetTriggered = false;
    voicePlayer?.stopAssistantGreeting?.();
    cancelSpeechSynthesisFallback();
    greetingSpeaking = false;
    syncVoiceFlags();
    userFocusTimer = 0;
    departDurationSec = fromGuide ? 1.15 : 2.6;
    mode = 'departing';
    // Фиксируем текущую позу как точку старта обратного перспективного полёта
    _departOriginPose.x = assistantGroup.position.x;
    _departOriginPose.y = assistantGroup.position.y;
    _departOriginPose.z = assistantGroup.position.z;
    _departOriginPose.rotX = assistantGroup.rotation.x;
    _departOriginPose.rotY = assistantGroup.rotation.y;
    flightProgress = 0;
    sfx?.playDataTransferSound?.(false);
    redrawProjCanvas();
  }

  /**
   * Универсальный уход / выключение микрофона по голосовой команде («уходи / выключись / не говори»)
   * или клику на круглую мини-пластину:
   * - в 1-м пространстве анализа помощник улетает в космос;
   * - в других пространствах (путеводитель, финансовая гарантия, юрист) сворачивает активность
   *   в круглую мини-проекцию вызова для обратного продолжения диалога.
   */
  function handleDismissAcrossSpaces({ preserveHistory = true } = {}) {
    dismissedWithStandby = true;
    userDismissedAssistant = true;
    liveClient.disableMicrophoneInput?.();
    stopLiveMic({ preserveHistory });
    voicePlayer?.stopAssistantGreeting?.();
    cancelSpeechSynthesisFallback();
    greetingSpeaking = false;
    syncVoiceFlags();

    if (mode === 'hovering' || mode === 'approaching') {
      dismiss({ preserveHistory, byUser: true });
    } else if (mode === 'guide_perch') {
      leaveGuidePerch({ preserveHistory });
    } else {
      redrawProjCanvas();
    }
  }

  /**
   * Переключатель для летающей круглой мини-пластины:
   * если помощник / голос активен — отправляет в отлёт и гасит микрофон;
   * если свёрнут — возвращает помощника и включает микрофон в тихом режиме ожидания ответа пользователя.
   */
  function toggleFromMiniPlate() {
    const inSideScene = Boolean(state?.financialGuaranteeActive);
    const onGuide = Boolean(state?.guideBoardActive);
    const voiceEngaged = liveClient.isActive() || greetingSpeaking;
    const isEngaged = onGuide
      ? (mode === 'guide_perch' || voiceEngaged)
      : (inSideScene
        ? voiceEngaged
        : (mode === 'approaching' || mode === 'hovering' || voiceEngaged));

    if (isEngaged) {
      handleDismissAcrossSpaces({ preserveHistory: true });
      return;
    }

    dismissedWithStandby = false;
    userDismissedAssistant = false;
    liveClient.unlockAudio?.();
    if (onGuide) {
      enterGuidePerch(null, { resumeDialogue: true });
    } else if (inSideScene) {
      startLiveMic({ resumeDialogue: true, waitForUser: true, optionalMic: false });
    } else {
      summon({ resumeDialogue: true, fromUser: true });
    }
  }

  function toggleMicrophone() {
    if (mode !== 'hovering') return;
    if (liveClient.isActive()) {
      userDismissedAssistant = true;
      stopLiveMic();
      sfx?.playDataTransferSound?.(false);
      redrawProjCanvas();
    } else {
      userDismissedAssistant = false;
      startLiveMic({ resumeDialogue: liveClient.hasConversationHistory(), waitForUser: liveClient.hasConversationHistory() });
    }
  }

  function focusCamera() {
    if (mode !== 'hovering') return;
    // Повторное нажатие на корпус переключает фокус: повернуться к камере / вернуться к наблюдению за этапом
    userFocusTimer = userFocusTimer > 0.5 ? 0 : 7.5;
    pointerGazeTimer = 0;
    pointerGazeIsClick = false;
    pointerGazeSource = null;
    bodyAckFlash = 1.0;
    sfx?.playDataTransferSound?.(false);
  }

  function onStageEnter(nextStage) {
    lastPausedState = Boolean(state?.paused);
    if (mode !== 'hovering') return;
    if (isAssistantActionStage(nextStage, false)) {
      // Запуск активного действия (подача, брифинг, скан, передача Флагману, анализ, вердикт):
      // освобождаем фиксацию камеры и после короткого взгляда на нажатую кнопку переводим взгляд на само действие
      userFocusTimer = 0;
      if (pointerGazeSource === 'button' && pointerGazeTimer > ASSISTANT_ACTION_BUTTON_GLANCE_SEC) {
        pointerGazeTimer = ASSISTANT_ACTION_BUTTON_GLANCE_SEC;
      }
    }
  }

  function triggerGreetingSpeech({ silentNoKeyModal = false } = {}) {
    if (liveClient.isActive()) return;
    const resumeFlag = pendingResumeOnArrival;
    pendingResumeOnArrival = false;

    // При возобновлении диалога помощник тихо открывает микрофон и ждёт ответа пользователя (не начинает говорить сам)
    if (!apiKeyController || apiKeyController.hasApiKey()) {
      startLiveMic({
        autoGreet: !resumeFlag,
        optionalMic: !resumeFlag,
        resumeDialogue: resumeFlag,
        waitForUser: resumeFlag,
      });
      return;
    }

    // Если это возврат в диалог без ключа — не проигрываем приветствие заново
    if (resumeFlag) {
      if (!silentNoKeyModal) {
        apiKeyController.openPrompt(
          'Вставьте API-ключ Google AI Studio для продолжения голосового диалога',
          () => {
            if (mode === 'hovering' || mode === 'approaching' || mode === 'guide_perch') {
              startLiveMic({
                autoGreet: false,
                optionalMic: false,
                resumeDialogue: true,
                waitForUser: true,
              });
            }
          }
        );
      }
      return;
    }

    // Если ключ ещё не вставлен — при ручном вызове открываем окно ввода ключа,
    // а при авто-появлении над доской не перекрываем путеводитель модальным окном
    if (!silentNoKeyModal) {
      apiKeyController.openPrompt(
        'Вставьте API-ключ Google AI Studio — помощник сразу представится голосом',
        () => {
          if (mode === 'hovering' || mode === 'approaching' || mode === 'guide_perch') {
            startLiveMic({
              autoGreet: !hasGreetedLiveThisAppearance && !resumeFlag,
              optionalMic: !resumeFlag,
              resumeDialogue: resumeFlag,
            });
          }
        }
      );
    }

    greetingSpeaking = true;
    syncVoiceFlags();
    userFocusTimer = Math.max(userFocusTimer, 4.5);
    redrawProjCanvas();
    if (voicePlayer?.playAssistantGreeting) {
      voicePlayer.playAssistantGreeting({
        onStart: () => {
          if (liveClient.isActive()) return;
          greetingSpeaking = true;
          syncVoiceFlags();
          redrawProjCanvas();
        },
        onEnd: () => {
          greetingSpeaking = false;
          syncVoiceFlags();
          redrawProjCanvas();
        },
      });
    } else {
      window.setTimeout(() => {
        greetingSpeaking = false;
        syncVoiceFlags();
        redrawProjCanvas();
      }, 2400);
    }
  }

  // =========================================================================
  // 6. RAYCASTER-ВЗАИМОДЕЙСТВИЕ (КНОПКИ ПРОЕКЦИИ + КЛИК ПО КОРПУСУ ПОМОЩНИКА)
  // =========================================================================
  const raycaster = new THREE.Raycaster();
  const pointerNdc = new THREE.Vector2(-99, -99);
  let pointerDownPos = null;
  let pointerDownId = null;
  let lockedControls = false;
  let prevControlsEnabled = true;
  let ownsCursor = false;

  const projHitMeshes = projBtnEntries.map((e) => e.capMesh);
  const bodyHitMeshes = [
    mergedArmorMesh,
    mergedDarkMesh,
    mergedChromeMesh,
    crownArmorMesh,
    crownDarkMesh,
    crownChromeMesh,
    visorScreenMesh,
    visorInnerMetalMesh,
    ...sidePodHitMeshes,
  ];
  const callHitMeshes = cubeRig?.rightCamLens ? [callCardMesh, cubeRig.rightCamLens] : [callCardMesh];

  // Аналитические объёмы 3D-блоков сцены (без кнопок) для мгновенного определения точки взгляда без нагрузки на FPS
  const SCENE_BLOCK_BOXES = [
    // Центральный куб-реактор и договор внутри
    new THREE.Box3(new THREE.Vector3(-CUBE_HALF, 0.1 - CUBE_HALF, -CUBE_HALF), new THREE.Vector3(CUBE_HALF, 0.1 + CUBE_HALF, CUBE_HALF)),
    // Левая башня-накопитель и буферная зона
    new THREE.Box3(new THREE.Vector3(-3.95, -2.0, -1.65), new THREE.Vector3(-2.15, 4.35, 1.85)),
    // Правая башня проекции и буферная зона
    new THREE.Box3(new THREE.Vector3(2.15, -2.0, -1.65), new THREE.Vector3(3.95, 4.35, 1.85)),
    // Монументальный постамент / платформа
    new THREE.Box3(new THREE.Vector3(-6.2, -3.7, -4.4), new THREE.Vector3(6.2, -1.85, 5.2)),
    // 3D-логотип / кибер-весы над кубом
    new THREE.Box3(new THREE.Vector3(-2.6, 2.55, -0.7), new THREE.Vector3(2.6, 4.85, 1.2)),
    // Задний тоннель
    new THREE.Box3(new THREE.Vector3(-2.35, -2.25, -36.0), new THREE.Vector3(2.35, 2.45, -CUBE_HALF)),
  ];
  const SCENE_BLOCK_SPHERES = [
    new THREE.Sphere(new THREE.Vector3(FLAGSHIP_POS.x, FLAGSHIP_POS.y, FLAGSHIP_POS.z), FLAGSHIP_RADIUS),
    ...AGENT_SPECS.map((spec) => new THREE.Sphere(new THREE.Vector3(spec.pos[0], spec.pos[1], spec.pos[2]), 0.72)),
  ];
  const pointerGazeWorld = new THREE.Vector3(0, 1.8, 0);
  const _spaceRay = new THREE.Ray();
  const _spacePlane = new THREE.Plane();
  const _spaceCamDir = new THREE.Vector3();
  const _spaceHitTmp = new THREE.Vector3();
  const _panelHitTmp = new THREE.Vector3();
  const _screenDeltaTmp = new THREE.Vector3();
  let spaceTapOrigin = null;

  function isDomButtonTarget(target) {
    if (!target || typeof target.closest !== 'function') return false;
    return Boolean(target.closest('#api-key-widget, button, a, input, select, textarea, label, [role="button"]'));
  }

  function projectToAssistantScreenPlane(outPoint) {
    camera.getWorldDirection(_spaceCamDir);
    _spacePlane.setFromNormalAndCoplanarPoint(_spaceCamDir, assistantGroup.position);
    const camToAssistantDist = camera.position.distanceTo(assistantGroup.position);
    const forwardTowardCam = Math.min(5.5, Math.max(2.2, camToAssistantDist * 0.42));

    if (_spaceRay.intersectPlane(_spacePlane, _spaceHitTmp)) {
      _screenDeltaTmp.subVectors(_spaceHitTmp, assistantGroup.position);
      const maxSpan = 15.0;
      if (_screenDeltaTmp.length() > maxSpan) {
        _screenDeltaTmp.setLength(maxSpan);
      }
      outPoint.copy(assistantGroup.position).add(_screenDeltaTmp).addScaledVector(_spaceCamDir, -forwardTowardCam);
      return true;
    }

    const fallbackDist = Math.min(16, Math.max(6, camToAssistantDist * 0.72));
    outPoint.copy(_spaceRay.origin).addScaledVector(_spaceRay.direction, fallbackDist);
    return true;
  }

  function resolvePointerWorldPoint(ev, outPoint, { isDomUi = false } = {}) {
    updateNdc(ev);
    raycaster.setFromCamera(pointerNdc, camera);
    _spaceRay.copy(raycaster.ray);

    if (isDomUi) {
      return projectToAssistantScreenPlane(outPoint);
    }

    let bestDistSq = Infinity;
    let found = false;

    for (let i = 0; i < SCENE_BLOCK_BOXES.length; i++) {
      if (_spaceRay.intersectBox(SCENE_BLOCK_BOXES[i], _spaceHitTmp)) {
        const dSq = _spaceRay.origin.distanceToSquared(_spaceHitTmp);
        if (dSq > 0.25 && dSq < bestDistSq) {
          bestDistSq = dSq;
          outPoint.copy(_spaceHitTmp);
          found = true;
        }
      }
    }
    for (let i = 0; i < SCENE_BLOCK_SPHERES.length; i++) {
      if (_spaceRay.intersectSphere(SCENE_BLOCK_SPHERES[i], _spaceHitTmp)) {
        const dSq = _spaceRay.origin.distanceToSquared(_spaceHitTmp);
        if (dSq > 0.25 && dSq < bestDistSq) {
          bestDistSq = dSq;
          outPoint.copy(_spaceHitTmp);
          found = true;
        }
      }
    }

    if (found) return true;

    return projectToAssistantScreenPlane(outPoint);
  }

  function isHoveringAssistantProjButton(id) {
    return id === 'assistant-mic' || id === 'assistant-close';
  }

  function registerPointerLookAction(ev, { source = 'screen', worldPoint = null, isDomUi = false } = {}) {
    if (mode !== 'hovering' || !assistantGroup.visible || isListening) return;

    if (worldPoint) {
      pointerGazeWorld.copy(worldPoint);
    } else {
      resolvePointerWorldPoint(ev, pointerGazeWorld, { isDomUi });
    }
    hoverFaceCamTimer = 0;
    pointerGazeTimer = ASSISTANT_CLICK_LOOK_DURATION_SEC;
    pointerGazeIsClick = true;
    pointerGazeSource = source;
    curiosityPulse = 1.0;
    reflexBlinkTimer = 1.0;
    userFocusTimer = 0;
  }

  function updateNdc(ev) {
    const rect = domElement.getBoundingClientRect();
    pointerNdc.x = ((ev.clientX - rect.left) / Math.max(1, rect.width)) * 2 - 1;
    pointerNdc.y = -((ev.clientY - rect.top) / Math.max(1, rect.height)) * 2 + 1;
  }

  function pickAssistantTarget(ev) {
    const canPickProj = assistantGroup.visible && projAnchor.visible && projDeploy > 0.35;
    const canPickBody = assistantGroup.visible && mode === 'hovering';
    const canPickCall = callGroup.visible && callDeploy > 0.35 && mode === 'hidden';
    if (!canPickProj && !canPickBody && !canPickCall) return null;

    updateNdc(ev);
    raycaster.setFromCamera(pointerNdc, camera);
    if (canPickProj) {
      const hits = raycaster.intersectObjects(projHitMeshes, false);
      if (hits.length > 0) return hits[0].object.userData.assistantButtonId || null;
    }
    if (canPickBody) {
      const hits = raycaster.intersectObjects(bodyHitMeshes, false);
      if (hits.length > 0) return 'assistant-body';
    }
    if (canPickCall) {
      const hits = raycaster.intersectObjects(callHitMeshes, false);
      if (hits.length > 0) return hits[0].object.userData.assistantButtonId || null;
    }
    return null;
  }

  function releaseControlsLock() {
    if (lockedControls && controls) controls.enabled = prevControlsEnabled;
    lockedControls = false;
  }

  window.addEventListener('pointermove', (ev) => {
    const onCanvas = ev.target === domElement;
    const hitId = onCanvas ? pickAssistantTarget(ev) : null;
    const nowHoveringProjBtn = isHoveringAssistantProjButton(hitId);
    if (hitId !== hoveredId) {
      hoveredId = hitId;
      redrawCallCanvas();
      redrawProjCanvas();
    }
    if (hitId) {
      domElement.style.cursor = 'pointer';
      ownsCursor = true;
    } else if (ownsCursor) {
      domElement.style.cursor = '';
      ownsCursor = false;
    }

    // При наведении на кнопки самой проекции помощника («МИКРОФОН» / «×») поворачиваем её к камере для удобного нажатия
    if (mode === 'hovering' && nowHoveringProjBtn) {
      hoverFaceCamTimer = 0.65;
      pointerGazeTimer = 0;
      pointerGazeIsClick = false;
      pointerGazeSource = null;
      return;
    }

    // Если пользователь тянет камеру (орбита), сразу возвращаем взгляд помощника к камере
    if (spaceTapOrigin && (ev.buttons & 1)) {
      const dragMoved = Math.hypot(ev.clientX - spaceTapOrigin.x, ev.clientY - spaceTapOrigin.y);
      if (dragMoved > 14) {
        spaceTapOrigin = null;
        pointerGazeTimer = 0;
        pointerGazeIsClick = false;
        pointerGazeSource = null;
      }
    }
  }, { passive: true });

  window.addEventListener('pointerdown', (ev) => {
    const onCanvas = ev.target === domElement;
    const hitId = onCanvas ? pickAssistantTarget(ev) : null;
    if (!hitId) {
      pointerDownPos = null;
      pointerDownId = null;
      if (mode === 'hovering') {
        const panelHit = onCanvas ? roboMenuRig?.getPointerHitWorldPoint?.(ev, _panelHitTmp) : null;
        if (panelHit) {
          spaceTapOrigin = null;
          registerPointerLookAction(ev, {
            source: panelHit.id === 'panel-drag' ? 'screen' : 'button',
            worldPoint: panelHit.point,
          });
        } else if (isDomButtonTarget(ev.target) || !onCanvas) {
          spaceTapOrigin = null;
          registerPointerLookAction(ev, { source: 'button', isDomUi: true });
        } else {
          spaceTapOrigin = { x: ev.clientX, y: ev.clientY };
          registerPointerLookAction(ev, { source: 'screen', isDomUi: false });
        }
      }
      return;
    }
    spaceTapOrigin = null;
    pointerDownPos = { x: ev.clientX, y: ev.clientY };
    pointerDownId = hitId;
    pressedId = hitId;
    redrawCallCanvas();
    redrawProjCanvas();
    if (controls && !lockedControls) {
      prevControlsEnabled = controls.enabled;
      controls.enabled = false;
      lockedControls = true;
    }
  }, { capture: true, passive: true });

  function finishPointer(ev) {
    releaseControlsLock();
    spaceTapOrigin = null;
    if (pointerDownId && pointerDownPos && ev.type === 'pointerup') {
      const moved = Math.hypot(ev.clientX - pointerDownPos.x, ev.clientY - pointerDownPos.y);
      const upHit = pickAssistantTarget(ev);
      if (moved < 14 && upHit === pointerDownId) {
        if (pointerDownId === 'assistant-call') summon({ resumeDialogue: liveClient.hasConversationHistory(), fromUser: true });
        else if (pointerDownId === 'assistant-mic') toggleMicrophone();
        else if (pointerDownId === 'assistant-close') dismiss({ preserveHistory: true, byUser: true });
        else if (pointerDownId === 'assistant-body') focusCamera();
      }
    }
    if (pressedId !== null) {
      pressedId = null;
      redrawCallCanvas();
      redrawProjCanvas();
    }
    pointerDownPos = null;
    pointerDownId = null;
  }
  window.addEventListener('pointerup', finishPointer, { passive: true });
  window.addEventListener('pointercancel', finishPointer, { passive: true });

  // =========================================================================
  // 7. ПОКАДРОВОЕ ОБНОВЛЕНИЕ (БЕЗ АЛЛОКАЦИЙ ПАМЯТИ)
  // =========================================================================
  const _flightPose = { x: 0, y: 0, z: 0, scale: 1, rotX: 0, rotY: 0, rotZ: 0 };
  const _stageTarget = { x: 0, y: 0, z: 0, rotX: 0, rotY: 0, headTiltZ: 0, lookX: 0, lookY: 0, lookZ: 0 };
  const _departOriginPose = { x: 0, y: 0, z: 0, rotX: 0, rotY: 0 };
  const _eyeGazeOut = { normX: 0, normY: 0, pixelX: 0, pixelY: 0 };
  const _pointerLookArg = { x: 0, y: 0, z: 0, weight: 0, isClick: false };
  const _worldLookTmp = new THREE.Vector3();
  const _curHoverPos = new THREE.Vector3();
  let _curHoverRotX = 0;
  let _curHoverRotY = isMobile ? -0.18 : -0.26;
  let _hoverPoseInitialized = false;
  const _lensWorld = new THREE.Vector3(2.975, 3.13, 1.14);
  const _cardTL = new THREE.Vector3();
  const _cardBL = new THREE.Vector3();

  function updateCallBeamGeometry(easedCall) {
    if (cubeRig?.rightCamLens) {
      cubeRig.rightCamLens.getWorldPosition(_lensWorld);
    }
    callCardPivot.updateMatrixWorld();
    _cardTL.set(-CALL_W * 0.48, CALL_H * 0.44, 0).applyMatrix4(callCardPivot.matrixWorld);
    _cardBL.set(-CALL_W * 0.48, -CALL_H * 0.44, 0).applyMatrix4(callCardPivot.matrixWorld);

    const bp = callBeamGeo.attributes.position.array;
    bp[0] = _lensWorld.x; bp[1] = _lensWorld.y + 0.04; bp[2] = _lensWorld.z;
    bp[3] = _lensWorld.x; bp[4] = _lensWorld.y - 0.04; bp[5] = _lensWorld.z;
    bp[6] = _cardBL.x;    bp[7] = _cardBL.y;           bp[8] = _cardBL.z;
    bp[9] = _cardTL.x;    bp[10] = _cardTL.y;          bp[11] = _cardTL.z;
    callBeamGeo.attributes.position.needsUpdate = true;

    const rp = callRayGeo.attributes.position.array;
    rp[0] = _lensWorld.x; rp[1] = _lensWorld.y; rp[2] = _lensWorld.z;
    rp[3] = _cardTL.x;    rp[4] = _cardTL.y;    rp[5] = _cardTL.z;
    rp[6] = _lensWorld.x; rp[7] = _lensWorld.y; rp[8] = _lensWorld.z;
    rp[9] = _cardBL.x;    rp[10] = _cardBL.y;   rp[11] = _cardBL.z;
    callRayGeo.attributes.position.needsUpdate = true;

    callBeamMat.uniforms.uOpacity.value = easedCall;
    callRayMat.opacity = 0.42 * easedCall;
  }

  function updateDockTransfer(dt) {
    if (!dockTransferActive) return;
    dockTransferProgress = Math.min(1, dockTransferProgress + dt / 0.92);
    const p = dockTransferProgress;
    const e = p * p * (3 - 2 * p);
    const ie = 1 - e;

    // Актуализируем точку приземления на боку панели (даже если панель смещена)
    roboMenuRig?.getMicDockWorldPosition?.(_transferEnd);

    // Квадратичная дуга полёта зелёной проекции к панели
    _transferPos.set(
      ie * ie * _transferStart.x + 2 * ie * e * _transferCtrl.x + e * e * _transferEnd.x,
      ie * ie * _transferStart.y + 2 * ie * e * _transferCtrl.y + e * e * _transferEnd.y,
      ie * ie * _transferStart.z + 2 * ie * e * _transferCtrl.z + e * e * _transferEnd.z
    );
    transferCardMesh.position.copy(_transferPos);
    transferCardMesh.lookAt(camera.position);
    const arcScale = 0.65 + 0.55 * Math.sin(p * Math.PI);
    transferCardMesh.scale.setScalar(arcScale);
    transferCardMat.opacity = 0.85 * Math.sin(Math.min(1, p * 1.05) * Math.PI * 0.85 + 0.15);

    const trailArr = transferTrailGeo.attributes.position.array;
    for (let i = 0; i < TRANSFER_TRAIL_PTS; i++) {
      const tailFrac = i / (TRANSFER_TRAIL_PTS - 1);
      const tp = Math.max(0, e - (1 - tailFrac) * 0.38);
      const itp = 1 - tp;
      trailArr[i * 3]     = itp * itp * _transferStart.x + 2 * itp * tp * _transferCtrl.x + tp * tp * _transferEnd.x;
      trailArr[i * 3 + 1] = itp * itp * _transferStart.y + 2 * itp * tp * _transferCtrl.y + tp * tp * _transferEnd.y;
      trailArr[i * 3 + 2] = itp * itp * _transferStart.z + 2 * itp * tp * _transferCtrl.z + tp * tp * _transferEnd.z;
    }
    transferTrailGeo.attributes.position.needsUpdate = true;
    transferTrailMat.opacity = 0.88 * (1 - p * 0.45);

    if (dockTransferProgress >= 1) {
      dockTransferActive = false;
      dockTransferGroup.visible = false;
      hasDockedMicToPanel = true;
      syncPanelMicDock();
      redrawProjCanvas(true);
      sfx?.playDataTransferSound?.(false);
    }
  }

  redrawCallCanvas(true);
  redrawProjCanvas(true);
  updateVisorDisplay(0, true);

  function update(dt, t) {
    const isPausedNow = Boolean(state?.paused);
    if (lastPausedState && !isPausedNow && mode === 'hovering' && isAssistantActionStage(state.stage, false)) {
      userFocusTimer = 0;
      if (pointerGazeSource === 'button' && pointerGazeTimer > ASSISTANT_ACTION_BUTTON_GLANCE_SEC) {
        pointerGazeTimer = ASSISTANT_ACTION_BUTTON_GLANCE_SEC;
      }
    }
    lastPausedState = isPausedNow;

    if (userFocusTimer > 0 && !isSpeaking && !isListening) {
      userFocusTimer = Math.max(0, userFocusTimer - dt);
    }
    if (bodyAckFlash > 0) {
      bodyAckFlash = Math.max(0, bodyAckFlash - dt * 2.2);
    }
    if (pointerGazeTimer > 0) {
      pointerGazeTimer = Math.max(0, pointerGazeTimer - dt);
      if (pointerGazeTimer <= 0) {
        pointerGazeIsClick = false;
        pointerGazeSource = null;
      }
    }
    const hoveringAssistantProjBtn = mode === 'hovering' && isHoveringAssistantProjButton(hoveredId);
    if (hoveringAssistantProjBtn) {
      hoverFaceCamTimer = 0.65;
    } else if (hoverFaceCamTimer > 0) {
      hoverFaceCamTimer = Math.max(0, hoverFaceCamTimer - dt);
    }
    if (curiosityPulse > 0) {
      curiosityPulse = Math.max(0, curiosityPulse - dt * 1.35);
    }
    if (reflexBlinkTimer > 0) {
      reflexBlinkTimer = Math.max(0, reflexBlinkTimer - dt / 0.16);
    }

    const hoverTurnToCam = hoveringAssistantProjBtn || hoverFaceCamTimer > 0;
    const targetPtrWeight = (mode === 'hovering' && !isListening && !hoverTurnToCam && pointerGazeTimer > 0)
      ? Math.min(1, pointerGazeTimer / 0.35)
      : 0;
    pointerGazeWeight += (targetPtrWeight - pointerGazeWeight) * (1 - Math.exp(-(targetPtrWeight > pointerGazeWeight ? 11.5 : 4.2) * dt));
    if (pointerGazeWeight < 0.004 && targetPtrWeight === 0) pointerGazeWeight = 0;

    updateDockTransfer(dt);

    const callAllowed = shouldShowAssistantCallButton(
      state.hasPlayedStartupIntro,
      state.stage,
      state.stageTimer,
      STAGE_DURATIONS.intro,
      Boolean(state.guideBoardActive || state.financialGuaranteeActive)
    );

    const currentMuted = Boolean(voicePlayer?.audioState?.muted);
    if (currentMuted !== lastSyncedMuted) {
      lastSyncedMuted = currentMuted;
      liveClient.setMuted(currentMuted);
    }

    const closingGuideToPlatform =
      state.guideBoardPhase === GUIDE_BOARD_PHASES.CLOSING && (mode === 'approaching' || mode === 'hovering');
    const hideAll =
      !callAllowed &&
      state.stage !== 'contract_brief' &&
      mode !== 'guide_perch' &&
      mode !== 'financial_seed' &&
      !closingGuideToPlatform &&
      !(mode === 'departing' && state.guideBoardActive);
    if (hideAll && mode !== 'hidden') {
      if (!state.financialGuaranteeActive && !state.guideBoardActive) {
        stopLiveMic({ preserveHistory: true });
      }
      hasGreetedLiveThisAppearance = false;
      liveAutoGreetTriggered = false;
      voicePlayer?.stopAssistantGreeting?.();
      cancelSpeechSynthesisFallback();
      greetingSpeaking = false;
      syncVoiceFlags();
      userFocusTimer = 0;
      pointerGazeTimer = 0;
      pointerGazeWeight = 0;
      pointerGazeIsClick = false;
      pointerGazeSource = null;
      mode = 'hidden';
      flightProgress = 0;
      projDeploy = 0;
      _hoverPoseInitialized = false;
      assistantGroup.visible = false;
    }

    // 1) Проекционная кнопка «ВЫЗВАТЬ ПОМОЩНИКА» из круглой линзы правой башни
    const targetCall = (callAllowed && mode === 'hidden') ? 1 : 0;
    callDeploy += (targetCall - callDeploy) * (1 - Math.exp(-7.2 * dt));
    if (callDeploy < 0.008 && targetCall === 0) callDeploy = 0;
    const callEased = callDeploy * callDeploy * (3 - 2 * callDeploy);

    callGroup.visible = callEased > 0.015;
    if (callGroup.visible) {
      if (cubeRig?.rightCamLens) {
        cubeRig.rightCamLens.getWorldPosition(_lensWorld);
      }
      const nextCallHov = hoveredId === 'assistant-call' ? 1 : 0;
      if (nextCallHov !== callHoverTarget) {
        callHoverTarget = nextCallHov;
        killTween(callHoverTween);
        callHoverTween = tweenTo(callHoverState, {
          amt: nextCallHov,
          duration: 0.2,
          ease: 'power2.out',
          overwrite: 'auto',
        });
      }

      callCardPivot.position.lerpVectors(_lensWorld, CALL_TARGET_POS, callEased);
      callCardPivot.position.y += Math.sin(t * 2.3) * 0.028 * callEased;
      callCardPivot.position.z += callHoverState.amt * 0.10;
      callCardPivot.scale.set(0.12 + callEased * 0.88, Math.max(0.04, callEased), 1);
      callCardMat.opacity = 0.96 * callEased;
      callHoverMat.opacity = (0.14 * callHoverState.amt + (pressedId === 'assistant-call' ? 0.14 : 0)) * callEased;
      callRimMat.opacity = (0.42 + 0.48 * callHoverState.amt) * callEased;
      callBeamMat.uniforms.uTime.value = t;
      updateCallBeamGeometry(callEased);

      if (cubeRig?.rightCamLensMat) {
        cubeRig.rightCamLensMat.emissiveIntensity = 0.85 + 0.55 * callEased + 0.35 * callHoverState.amt + Math.sin(t * 3.4) * 0.15;
      }
    }

    // 2) Полная 360° ориентация: лицом к камере, на нажатия курсором по экрану/кнопкам (с возвратом через 2 с)
    // и на активные действия сцены (сканирование, передача Флагману, анализ, вердикт)
    let activePtrArg = null;
    if (!hoverTurnToCam && pointerGazeWeight > 0.005) {
      _pointerLookArg.x = pointerGazeWorld.x;
      _pointerLookArg.y = pointerGazeWorld.y;
      _pointerLookArg.z = pointerGazeWorld.z;
      _pointerLookArg.weight = pointerGazeWeight;
      _pointerLookArg.isClick = pointerGazeIsClick;
      activePtrArg = _pointerLookArg;
    }

    const liveDialogActive = liveStatus === 'connecting' || liveStatus === 'listening' || liveStatus === 'speaking';

    computeAssistantStageBehavior({
      stage: state.stage,
      stageTimer: state.stageTimer,
      pageIndex: state.pageIndex,
      pageTimer: state.pageTimer,
      isMobile,
      isPaused: isPausedNow,
      engagingUser: liveDialogActive || isListening || userFocusTimer > 0 || hoverTurnToCam,
      isRecording: isListening,
      cameraPos: camera?.position,
      controlsTarget: controls?.target,
      userCameraOverride: Boolean(state.userCameraOverride),
      pointerLookTarget: activePtrArg,
    }, _stageTarget);

    if (mode === 'approaching') {
      // Весомый перспективный подлёт из дальнего космоса по внешнему коридору с облётом платформы (3.6 с)
      flightProgress = Math.min(1, flightProgress + dt / 3.6);
      computeAssistantFlightPose(flightProgress, isMobile, _flightPose, _stageTarget, 'approach', camera?.position);
      assistantGroup.visible = true;
      assistantGroup.position.set(_flightPose.x, _flightPose.y, _flightPose.z);
      assistantGroup.scale.setScalar(_flightPose.scale);
      assistantGroup.rotation.set(_flightPose.rotX, _flightPose.rotY, _flightPose.rotZ);
      const thrustEnv = Math.sin(flightProgress * Math.PI);
      thrusterFlareMat.opacity = thrustEnv * 0.92;
      thrusterFlare.scale.setScalar(0.85 + thrustEnv * 1.25);

      // За 0.4 с до полной остановки (в момент раскрытия проекции) заранее открываем сессию
      // Gemini Live API и отправляем скрытый фантомный промпт, чтобы речь прозвучала ровно в точке зависания
      if (flightProgress >= 0.88 && !liveAutoGreetTriggered && (!apiKeyController || apiKeyController.hasApiKey())) {
        liveAutoGreetTriggered = true;
        triggerGreetingSpeech();
      }

      if (flightProgress >= 1) {
        mode = 'hovering';
        _curHoverPos.set(_flightPose.x, _flightPose.y, _flightPose.z);
        _curHoverRotX = _flightPose.rotX;
        _curHoverRotY = _flightPose.rotY;
        _hoverPoseInitialized = true;
        thrusterFlareMat.opacity = 0.18;
        if (liveClient.isActive() && !hasDockedMicToPanel && !dockTransferActive) {
          launchGreenMicProjectionToPanel();
        }
        if (!liveAutoGreetTriggered) {
          liveAutoGreetTriggered = true;
          triggerGreetingSpeech();
        }
      }
    } else if (mode === 'hovering') {
      if (!_hoverPoseInitialized) {
        _curHoverPos.set(_stageTarget.x, _stageTarget.y, _stageTarget.z);
        _curHoverRotX = _stageTarget.rotX;
        _curHoverRotY = _stageTarget.rotY;
        _hoverPoseInitialized = true;
      } else {
        // Стационарная базовая точка без перелётов за камерой: мягкая фиксация на месте и живой поворот головы/взгляда
        const rotSpeed = hoverTurnToCam ? 5.6 : (pointerGazeIsClick ? 5.8 : (pointerGazeWeight > 0.1 ? 4.8 : 3.6));
        const rotAlpha = 1 - Math.exp(-rotSpeed * dt);
        _curHoverPos.set(_stageTarget.x, _stageTarget.y, _stageTarget.z);
        _curHoverRotX += (_stageTarget.rotX - _curHoverRotX) * rotAlpha;
        _curHoverRotY = wrapAngleRad(_curHoverRotY + wrapAngleRad(_stageTarget.rotY - _curHoverRotY) * rotAlpha);
      }

      const targetTiltZ = Number.isFinite(_stageTarget.headTiltZ) ? _stageTarget.headTiltZ : 0;
      smoothHeadTiltZ += (targetTiltZ - smoothHeadTiltZ) * (1 - Math.exp(-6.5 * dt));

      // Мягкая стационарная анимация невесомого парения на своей точке (0 аллокаций)
      const hoverY = Math.sin(t * 1.45) * 0.10 + Math.sin(t * 0.72 + 0.8) * 0.035;
      const hoverX = Math.cos(t * 0.92) * 0.04;
      const hoverZ = Math.sin(t * 1.05 + 1.1) * 0.038;
      assistantGroup.visible = true;
      assistantGroup.position.set(_curHoverPos.x + hoverX, _curHoverPos.y + hoverY, _curHoverPos.z + hoverZ);
      assistantGroup.scale.setScalar(1);
      assistantGroup.rotation.set(
        _curHoverRotX + Math.sin(t * 0.95) * 0.018,
        _curHoverRotY + Math.sin(t * 0.68) * 0.022,
        smoothHeadTiltZ + Math.cos(t * 0.82) * 0.012
      );
      thrusterFlareMat.opacity = 0.20 + 0.08 * Math.sin(t * 3.2);
      thrusterFlare.scale.setScalar(0.50);
    } else if (mode === 'guide_perch') {
      // Помощник автоматически занимает место чуть выше доски-путеводителя, слегка нависая сверху,
      // и запускает скрытый фантомный промпт приветствия
      guidePerchAnim = Math.min(1, guidePerchAnim + dt / 0.85);
      const ge = guidePerchAnim * guidePerchAnim * (3 - 2 * guidePerchAnim);
      const inv = 1 - ge;
      const hoverY = Math.sin(t * 1.45) * 0.042 * ge;
      const hoverX = Math.cos(t * 0.92) * 0.018 * ge;

      const px = _guidePerchTarget.x + hoverX;
      const py = _guidePerchTarget.y + 1.25 * inv + hoverY;
      const pz = _guidePerchTarget.z - 1.45 * inv;
      const sc = _guidePerchTarget.scale * (0.42 + 0.58 * ge);

      assistantGroup.visible = true;
      assistantGroup.position.set(px, py, pz);
      assistantGroup.scale.setScalar(sc);

      const camX = camera?.position?.x ?? 0;
      const camY = camera?.position?.y ?? 0.35;
      const camZ = camera?.position?.z ?? 22.2;
      const dx = camX - px;
      const dy = (camY - 0.12) - py;
      const dz = camZ - pz;
      const horiz = Math.max(0.001, Math.hypot(dx, dz));
      const rotY = Math.atan2(dx, dz);
      const rotX = Math.min(0.42, Math.max(-0.42, -Math.atan2(dy, horiz) + 0.06));
      assistantGroup.rotation.set(
        rotX + Math.sin(t * 0.95) * 0.015,
        rotY + Math.sin(t * 0.68) * 0.018,
        Math.cos(t * 0.82) * 0.010
      );
      thrusterFlareMat.opacity = 0.22 + 0.45 * Math.sin(ge * Math.PI);
      thrusterFlare.scale.setScalar(0.45 + 0.35 * inv);

      if (guidePerchAnim >= 0.72 && !guidePerchGreetTriggered) {
        guidePerchGreetTriggered = true;
        liveAutoGreetTriggered = true;
        if (pendingInitialGuideGreeting) {
          pendingInitialGuideGreeting = false;
          hasCompletedInitialGuideGreeting = true;
          triggerGreetingSpeech({ silentNoKeyModal: true });
        } else if (pendingResumeOnArrival) {
          triggerGreetingSpeech({ silentNoKeyModal: false });
        }
      }
    } else if (mode === 'financial_seed') {
      // Поза, позиция и масштаб обновляются из stageRunner через applyFinancialSeedPose()
      thrusterFlareMat.opacity = finThrusterPower * 0.85;
      thrusterFlare.scale.setScalar(0.45 + finThrusterPower * 0.65);
    } else if (mode === 'departing') {
      // Сначала сворачиваем нижнюю проекцию, затем выполняем естественный обратный перспективный отлёт в космос
      projDeploy = Math.max(0, projDeploy - dt * 4.2);
      if (projDeploy <= 0.05) {
        flightProgress = Math.min(1, flightProgress + dt / Math.max(0.5, departDurationSec));
      }
      computeAssistantFlightPose(flightProgress, isMobile, _flightPose, _departOriginPose, 'depart', camera?.position);
      assistantGroup.position.set(_flightPose.x, _flightPose.y, _flightPose.z);
      assistantGroup.scale.setScalar(_flightPose.scale);
      assistantGroup.rotation.set(_flightPose.rotX, _flightPose.rotY, _flightPose.rotZ);
      const departThrust = Math.sin(flightProgress * Math.PI);
      thrusterFlareMat.opacity = 0.25 + departThrust * 0.85;
      thrusterFlare.scale.setScalar(0.70 + departThrust * 1.35);

      if (flightProgress >= 1) {
        mode = 'hidden';
        _hoverPoseInitialized = false;
        assistantGroup.visible = false;
        thrusterFlareMat.opacity = 0;
      }
    }

    // Обновляем летающую круглую мини-пластину во всех пространствах (0 аллокаций)
    if (miniPlateController) {
      const inAnalysis = !state.guideBoardActive && !state.financialGuaranteeActive;
      const voiceNow = liveClient.isActive() || greetingSpeaking;
      _miniPlateStateObj.inAnalysisSpace = inAnalysis;
      _miniPlateStateObj.voiceActive = voiceNow;
      _miniPlateStateObj.isSpeaking = isSpeaking;
      _miniPlateStateObj.isListening = isListening;
      _miniPlateStateObj.assistantPresent = inAnalysis
        ? (mode === 'approaching' || mode === 'hovering')
        : (state.guideBoardActive ? mode === 'guide_perch' : voiceNow);
      _miniPlateStateObj.hasPriorDialogue = dismissedWithStandby || liveClient.hasConversationHistory();
      miniPlateController.syncState(_miniPlateStateObj);
    }

    if (!assistantGroup.visible) {
      // Поддерживаем плавное затухание уровня речи даже когда 3D-корпус скрыт в техно-комнате
      const idleLevels = liveClient.sampleLevels();
      liveMicLevel = idleLevels.inputLevel;
      liveSpeakLevel = idleLevels.outputLevel;
      return;
    }

    // 3) Живая вестибуло-окулярная динамика взгляда: глаза мгновенно переводятся на курсор/клик, опережая поворот головы
    idleSaccadeTimer -= dt;
    if (idleSaccadeTimer <= 0) {
      idleSaccadeTimer = 1.05 + ((Math.sin(t * 3.7) * 0.5 + 0.5) * 1.45);
      const sPhase = t * 1.93;
      idleSaccadeTargetX = Math.sin(sPhase) * 6.5 + Math.cos(sPhase * 2.3) * 2.5;
      idleSaccadeTargetY = Math.cos(sPhase * 0.87) * 3.8;
    }
    const saccAlpha = 1 - Math.exp(-14.0 * dt);
    idleSaccadeX += (idleSaccadeTargetX - idleSaccadeX) * saccAlpha;
    idleSaccadeY += (idleSaccadeTargetY - idleSaccadeY) * saccAlpha;

    let desiredEyeX = idleSaccadeX;
    let desiredEyeY = idleSaccadeY;
    if (mode === 'hovering') {
      if (pointerGazeWeight > 0.02) {
        computeAssistantEyeGaze({
          assistantPos: assistantGroup.position,
          assistantRotX: _curHoverRotX,
          assistantRotY: _curHoverRotY,
          targetWorldPos: pointerGazeWorld,
          maxOffsetX: 20,
          maxOffsetY: 13,
        }, _eyeGazeOut);
        desiredEyeX = _eyeGazeOut.pixelX * pointerGazeWeight + idleSaccadeX * (1 - pointerGazeWeight) * 0.25;
        desiredEyeY = _eyeGazeOut.pixelY * pointerGazeWeight + idleSaccadeY * (1 - pointerGazeWeight) * 0.25;
      } else {
        _worldLookTmp.set(_stageTarget.lookX, _stageTarget.lookY, _stageTarget.lookZ);
        computeAssistantEyeGaze({
          assistantPos: assistantGroup.position,
          assistantRotX: _curHoverRotX,
          assistantRotY: _curHoverRotY,
          targetWorldPos: _worldLookTmp,
          maxOffsetX: 16,
          maxOffsetY: 11,
        }, _eyeGazeOut);
        const idleAmp = (isSpeaking || isListening || userFocusTimer > 0) ? 0.22 : 0.30;
        desiredEyeX = _eyeGazeOut.pixelX + idleSaccadeX * idleAmp;
        desiredEyeY = _eyeGazeOut.pixelY + idleSaccadeY * idleAmp;
      }
    }
    const eyeSmooth = 1 - Math.exp(-(pointerGazeWeight > 0.05 ? 16.5 : 9.5) * dt);
    smoothEyeGazeX += (Math.max(-21, Math.min(21, desiredEyeX)) - smoothEyeGazeX) * eyeSmooth;
    smoothEyeGazeY += (Math.max(-14, Math.min(14, desiredEyeY)) - smoothEyeGazeY) * eyeSmooth;

    const targetSpeak = greetingSpeaking
      ? 1
      : (liveStatus === 'speaking' ? Math.max(0.45, Math.min(1, 0.42 + liveSpeakLevel * 0.72)) : 0);
    const targetListen = isListening ? 1 : 0;
    speakEnergy += (targetSpeak - speakEnergy) * (1 - Math.exp(-9.0 * dt));
    listenEnergy += (targetListen - listenEnergy) * (1 - Math.exp(-8.5 * dt));

    // Модульная микро-артикуляция: боковые щиты SECUDEX остаются строго прижаты к бокам (rotation.y = ±90°),
    // лишь слегка «дышат» на гидравлических штифтах вбок при речи/слушании; в режиме financial_seed
    // модули механически втягиваются в корпус при складывании в капсульное металлическое зерно.
    if (mode === 'financial_seed') {
      const r = finRetractProgress;
      for (let i = 0; i < sidePodGroups.length; i++) {
        const pod = sidePodGroups[i];
        pod.group.position.x = pod.basePosX * (1 - 0.58 * r);
        pod.group.rotation.x = pod.baseRotX;
        pod.group.rotation.y = pod.baseRotY;
        pod.group.rotation.z = pod.baseRotZ;
        pod.group.scale.setScalar(Math.max(0.08, 1 - 0.56 * r));
      }
      crownModuleGroup.position.y = -0.38 * r;
      crownModuleGroup.position.z = -0.06 * r;
      crownModuleGroup.scale.setScalar(Math.max(0.12, 1 - 0.45 * r));
      bodyPivot.scale.set(
        MONOLITH_SCALE * (1 + 0.18 * r),
        MONOLITH_SCALE * (1 - 0.28 * r),
        MONOLITH_SCALE * (1 - 0.28 * r)
      );
    } else {
      const podActivity = Math.max(speakEnergy * 0.65, listenEnergy, bodyAckFlash * 0.8, curiosityPulse * 0.82);
      const modBreath = Math.sin(t * 1.9);
      for (let i = 0; i < sidePodGroups.length; i++) {
        const pod = sidePodGroups[i];
        const breathe = Math.sin(t * 1.9 + i * 0.35);
        pod.group.position.x = pod.basePosX + pod.sideSign * (breathe * 0.008 + podActivity * 0.020);
        pod.group.rotation.x = pod.baseRotX + breathe * 0.012;
        pod.group.rotation.y = pod.baseRotY;
        pod.group.rotation.z = pod.baseRotZ;
        pod.group.scale.setScalar(1);
      }
      crownModuleGroup.position.y = modBreath * 0.005 + podActivity * 0.018;
      crownModuleGroup.position.z = podActivity * 0.010;
      crownModuleGroup.scale.setScalar(1);
      bodyPivot.scale.setScalar(MONOLITH_SCALE);
    }

    // Раскрытие ровной нижней проекции с кнопкой микрофона (в самом финале торможения)
    const targetProj = (mode === 'hovering' || (mode === 'approaching' && flightProgress > 0.88)) ? 1 : 0;
    projDeploy += (targetProj - projDeploy) * (1 - Math.exp(-8.0 * dt));
    if (projDeploy < 0.008 && targetProj === 0) projDeploy = 0;
    const projEased = projDeploy * projDeploy * (3 - 2 * projDeploy);

    nozzleFlareMat.opacity = (0.35 + 0.55 * projEased) * (0.88 + 0.12 * Math.sin(t * 6.0));
    const flareSc = 0.20 + 0.16 * projEased;
    nozzleFlares[0].scale.setScalar(flareSc);
    nozzleFlares[1].scale.setScalar(flareSc);

    projAnchor.visible = projEased > 0.015;
    if (projAnchor.visible) {
      projPivot.scale.set(0.18 + 0.82 * projEased, Math.max(0.04, projEased), 1);
      projCardMat.opacity = 0.96 * projEased;
      twinBeamMat.uniforms.uTime.value = t;
      twinBeamMat.uniforms.uOpacity.value = projEased;
      twinBeamMat.uniforms.uColor.value.setHex(isListening ? 0x34d399 : 0x38bdf8);
      guideRayMat.opacity = 0.44 * projEased;
      guideRayMat.color.setHex(isListening ? 0x6ee7b7 : 0x7dd3fc);

      for (let i = 0; i < projBtnEntries.length; i++) {
        const b = projBtnEntries[i];
        const targetH = hoveredId === b.def.id ? 1 : 0;
        const targetP = pressedId === b.def.id ? 1 : 0;
        if (b.hoverTarget !== targetH) {
          b.hoverTarget = targetH;
          killTween(b.hoverTween);
          b.hoverTween = tweenTo(b, { hoverAmount: targetH, duration: 0.2, ease: 'power2.out', overwrite: 'auto' });
        }
        if (b.pressTarget !== targetP) {
          b.pressTarget = targetP;
          killTween(b.pressTween);
          b.pressTween = tweenTo(b, {
            pressAmount: targetP,
            duration: targetP ? 0.09 : 0.26,
            ease: targetP ? 'power2.out' : 'back.out(2)',
            overwrite: 'auto',
          });
        }
        b.capGroup.position.z = 0.018 + b.hoverAmount * 0.042 - b.pressAmount * 0.032;
        b.capMat.opacity = (b.hoverAmount * 0.16 + b.pressAmount * 0.14) * projEased;
        b.rimMat.opacity = (0.32 + b.hoverAmount * 0.56) * projEased;
      }
    }

    glowMat.emissive.setHex(isListening ? 0x10b981 : 0x38bdf8);
    glowMat.color.setHex(isListening ? 0xa7f3d0 : 0xbae6fd);
    glowMat.emissiveIntensity = 1.62 + speakEnergy * 0.45 + listenEnergy * 0.40 + bodyAckFlash * 0.65 + Math.sin(t * 3.4) * 0.10;
    decepticonGlowMat.emissive.setHex(isListening ? 0x10b981 : 0x8b5cf6);
    decepticonGlowMat.color.setHex(isListening ? 0xa7f3d0 : 0xd8b4fe);
    decepticonGlowMat.emissiveIntensity = 1.24 + speakEnergy * 0.38 + listenEnergy * 0.36 + bodyAckFlash * 0.55 + Math.sin(t * 2.8 + 1.1) * 0.10;
    shieldEmblemMat.emissive.setHex(isListening ? 0x059669 : 0x1d4ed8);
    shieldEmblemMat.emissiveIntensity = 0.38 + speakEnergy * 0.25 + listenEnergy * 0.28 + bodyAckFlash * 0.45;
    thrusterFlareMat.color.setHex(isListening ? 0x34d399 : 0x38bdf8);
    nozzleFlareMat.color.setHex(isListening ? 0x6ee7b7 : 0x7dd3fc);
    updateVisorDisplay(t);
  }

  return {
    assistantGroup,
    callGroup,
    callCardMesh,
    dockTransferGroup,
    setMiniPlateController,
    summon,
    dismiss,
    enterGuidePerch,
    updateGuidePerchTarget,
    leaveGuidePerch,
    enterAnalysisFromGuide,
    enterFinancialSeed,
    applyFinancialSeedPose,
    exitFinancialSeed,
    triggerVoiceOnlyPrompt,
    triggerGuideSectionReaction,
    pushSessionActionContext,
    isUserDismissed: () => userDismissedAssistant,
    toggleFromMiniPlate,
    handleDismissAcrossSpaces,
    toggleMicrophone,
    focusCamera,
    onStageEnter,
    getMode: () => mode,
    isSpeaking: () => isSpeaking,
    isListening: () => isListening,
    isMicDockedToPanel: () => hasDockedMicToPanel,
    isFocusingUser: () => userFocusTimer > 0 || hoverFaceCamTimer > 0 || isSpeaking || isListening,
    update,
  };
}
