// Техно-комната «Финансовая гарантия» (базовый 1-й этаж, разворачивается из капсульного зерна):
// Спокойная архитектурная индустриальная стилистика без навязчивого кассетного штампа:
// 1) Чистый однотонный архитектурный графит / матовый титан и сатиновая сталь;
//    неон применяется строго точечно (контур шахты и сопла техно-лифта + щит SECUDEX «S» при активации).
// 2) Центральный отсек — открытая шахта поднимающегося на реактивной тяге техно-лифта до 2-го этажа.
// 3) Задний блок (-Z) с раздвижными створками и выдвижным горизонтальным пюпитром одностраничного договора.
// 4) Правый блок (+X) с выдвижной защитной стеной и объёмным металлическим щитом SECUDEX «S».
// 5) Оптимизация: сшивка статики через mergePreparedGeometries, поэтажное скрытие невидимых блоков на 2-м этаже,
//    0 динамических CanvasTexture, 0 доп. источников света, 0 аллокаций в update().
import * as THREE from 'three';
import {
  prepareGeometry,
  mergePreparedGeometries,
  createChamferedBoxGeometry,
  applyWorldTriplanarUv,
  seg,
} from '../core/geometryMerge.js';
import {
  configureCrispTexture,
  configureDynamicTexture,
  loadPbrTextureSet,
} from '../core/textures.js';
import {
  FINANCIAL_FLOOR2_BASE_Y,
  FINANCIAL_LIFT_TOP_Y,
  FINANCIAL_SHAFT_TIER_CENTERS,
} from '../stages/timelineMath.js';

// =========================================================================
// 3D-ГРАВИРОВКА ШРИФТОМ ЛОГОТИПА SECUDEX (ОБЪЁМНЫЕ ФРЕЗЕРОВАННЫЕ БУКВЫ С ФАСКОЙ 45°)
// Строит реальную ExtrudeGeometry с контурами и внутренними вырезами (holes) + тёмную подсечку.
// Возвращает 1 сшитый BufferGeometry без загрузки внешних шрифтов (1 draw call).
// =========================================================================
function makeRectShape(x0, y0, x1, y1, ch = 0.04) {
  const s = new THREE.Shape();
  const c = Math.min(ch, Math.abs(x1 - x0) * 0.3, Math.abs(y1 - y0) * 0.3);
  s.moveTo(x0 + c, y0);
  s.lineTo(x1 - c, y0);
  s.lineTo(x1, y0 + c);
  s.lineTo(x1, y1 - c);
  s.lineTo(x1 - c, y1);
  s.lineTo(x0 + c, y1);
  s.lineTo(x0, y1 - c);
  s.lineTo(x0, y0 + c);
  s.closePath();
  return s;
}

function makePolyShape(pts, holes = []) {
  const s = new THREE.Shape();
  for (let i = 0; i < pts.length; i++) {
    if (i === 0) s.moveTo(pts[i][0], pts[i][1]);
    else s.lineTo(pts[i][0], pts[i][1]);
  }
  s.closePath();
  for (const hPts of holes) {
    const p = new THREE.Path();
    for (let i = 0; i < hPts.length; i++) {
      if (i === 0) p.moveTo(hPts[i][0], hPts[i][1]);
      else p.lineTo(hPts[i][0], hPts[i][1]);
    }
    p.closePath();
    s.holes.push(p);
  }
  return s;
}

function getSecudexGlyphShapes(ch) {
  // Нормированная система координат x∈[0..1], y∈[0..1], рубленая геометрия с 45° скосами как в логотипе SECUDEX
  const t = 0.19; // толщина штриха
  switch (ch) {
    case 'Ф':
      return [
        makePolyShape([
          [0.08, 0.24], [0.16, 0.16], [0.84, 0.16], [0.92, 0.24],
          [0.92, 0.76], [0.84, 0.84], [0.16, 0.84], [0.08, 0.76],
        ], [
          [[0.25, 0.32], [0.25, 0.68], [0.42, 0.68], [0.42, 0.32]],
          [[0.58, 0.32], [0.58, 0.68], [0.75, 0.68], [0.75, 0.32]],
        ]),
        makeRectShape(0.41, 0.0, 0.59, 1.0, 0.02),
      ];
    case 'И':
      return [
        makeRectShape(0.08, 0.0, 0.08 + t, 1.0, 0.02),
        makeRectShape(0.92 - t, 0.0, 0.92, 1.0, 0.02),
        makePolyShape([[0.18, 0.0], [0.35, 0.0], [0.82, 1.0], [0.65, 1.0]]),
      ];
    case 'Н':
      return [
        makeRectShape(0.08, 0.0, 0.08 + t, 1.0, 0.02),
        makeRectShape(0.92 - t, 0.0, 0.92, 1.0, 0.02),
        makeRectShape(0.20, 0.41, 0.80, 0.59, 0.01),
      ];
    case 'А':
      return [
        makePolyShape([
          [0.04, 0.0], [0.24, 0.0], [0.31, 0.22], [0.69, 0.22],
          [0.76, 0.0], [0.96, 0.0], [0.60, 1.0], [0.40, 1.0],
        ], [
          [[0.37, 0.39], [0.63, 0.39], [0.50, 0.78]],
        ]),
      ];
    case 'С':
      return [
        makePolyShape([
          [0.92, 0.0], [0.20, 0.0], [0.08, 0.14], [0.08, 0.86], [0.20, 1.0],
          [0.92, 1.0], [0.92, 0.81], [0.28, 0.81], [0.26, 0.78], [0.26, 0.22],
          [0.28, 0.19], [0.92, 0.19],
        ]),
      ];
    case 'О':
      return [
        makePolyShape([
          [0.20, 0.0], [0.80, 0.0], [0.92, 0.14], [0.92, 0.86],
          [0.80, 1.0], [0.20, 1.0], [0.08, 0.86], [0.08, 0.14],
        ], [
          [[0.27, 0.19], [0.27, 0.81], [0.73, 0.81], [0.73, 0.19]],
        ]),
      ];
    case 'В':
      return [
        makePolyShape([
          [0.08, 0.0], [0.80, 0.0], [0.92, 0.12], [0.92, 0.42], [0.82, 0.51],
          [0.89, 0.60], [0.89, 0.88], [0.78, 1.0], [0.08, 1.0],
        ], [
          [[0.27, 0.17], [0.27, 0.42], [0.72, 0.42], [0.72, 0.17]],
          [[0.27, 0.59], [0.27, 0.83], [0.70, 0.83], [0.70, 0.59]],
        ]),
      ];
    case 'Я':
      return [
        makePolyShape([
          [0.06, 0.0], [0.27, 0.0], [0.46, 0.40], [0.73, 0.40], [0.73, 0.0],
          [0.92, 0.0], [0.92, 1.0], [0.22, 1.0], [0.10, 0.87], [0.10, 0.52],
          [0.22, 0.40], [0.26, 0.40],
        ], [
          [[0.29, 0.57], [0.29, 0.82], [0.73, 0.82], [0.73, 0.57]],
        ]),
      ];
    case 'Г':
      return [
        makePolyShape([
          [0.10, 0.0], [0.30, 0.0], [0.30, 0.81], [0.92, 0.81], [0.92, 1.0], [0.10, 1.0],
        ]),
      ];
    case 'Р':
      return [
        makePolyShape([
          [0.08, 0.0], [0.27, 0.0], [0.27, 0.40], [0.80, 0.40], [0.92, 0.53],
          [0.92, 0.87], [0.80, 1.0], [0.08, 1.0],
        ], [
          [[0.27, 0.58], [0.27, 0.82], [0.73, 0.82], [0.73, 0.58]],
        ]),
      ];
    case 'Т':
      return [
        makePolyShape([
          [0.04, 0.81], [0.40, 0.81], [0.40, 0.0], [0.60, 0.0],
          [0.60, 0.81], [0.96, 0.81], [0.96, 1.0], [0.04, 1.0],
        ]),
      ];
    default:
      return [];
  }
}

function buildSecudexEngraved3DTextGeo(text, {
  charW = 0.172,
  charH = 0.215,
  depth = 0.036,
  letterGap = 0.038,
  spaceGap = 0.155,
} = {}) {
  const upper = String(text || '').toUpperCase();
  let totalW = 0;
  for (let i = 0; i < upper.length; i++) {
    const ch = upper[i];
    if (ch === ' ') {
      totalW += spaceGap;
    } else {
      const wMul = ch === 'Ф' ? 1.16 : (ch === 'Г' ? 0.86 : 1.0);
      totalW += charW * wMul + (i < upper.length - 1 ? letterGap : 0);
    }
  }

  const parts = [];
  const extrudeFrontOpts = {
    depth: depth * 0.72,
    bevelEnabled: true,
    bevelThickness: 0.0085,
    bevelSize: 0.0062,
    bevelSegments: 1,
    curveSegments: 1,
  };
  const extrudeUndercutOpts = {
    depth: depth * 0.36,
    bevelEnabled: true,
    bevelThickness: 0.004,
    bevelSize: 0.011,
    bevelSegments: 1,
    curveSegments: 1,
  };

  let cursorX = -totalW * 0.5;
  for (let i = 0; i < upper.length; i++) {
    const ch = upper[i];
    if (ch === ' ') {
      cursorX += spaceGap;
      continue;
    }
    const wMul = ch === 'Ф' ? 1.16 : (ch === 'Г' ? 0.86 : 1.0);
    const w = charW * wMul;
    const shapes = getSecudexGlyphShapes(ch);
    for (let s = 0; s < shapes.length; s++) {
      // Масштабируем 2D-контур в реальные размеры буквы до экструзии (чтобы 45°-фаска была равномерной по X и Y!)
      const rawShape = shapes[s];
      const scaledShape = new THREE.Shape();
      const mapPt = (v) => [cursorX + v.x * w, (v.y - 0.5) * charH];
      const outlinePts = rawShape.getPoints(1);
      for (let k = 0; k < outlinePts.length; k++) {
        const [px, py] = mapPt(outlinePts[k]);
        if (k === 0) scaledShape.moveTo(px, py);
        else scaledShape.lineTo(px, py);
      }
      scaledShape.closePath();
      for (const h of rawShape.holes) {
        const hp = new THREE.Path();
        const hPts = h.getPoints(1);
        for (let k = 0; k < hPts.length; k++) {
          const [px, py] = mapPt(hPts[k]);
          if (k === 0) hp.moveTo(px, py);
          else hp.lineTo(px, py);
        }
        hp.closePath();
        scaledShape.holes.push(hp);
      }

      // Тёмная фрезерованная подсечка-тень по контуру у дна ниши
      const underGeo = createVertexColoredExtrudeGeo(scaledShape, extrudeUndercutOpts, 0x162033, 0x0b1120, 0.85, 0.65);
      underGeo.translate(0, 0, -depth * 0.16);
      parts.push(underGeo);

      // Основной объёмный сатиновый платино-титановый рельеф буквы с 45°-фаской
      const faceGeo = createVertexColoredExtrudeGeo(scaledShape, extrudeFrontOpts, 0xf1f5fa, 0xbecad8, 1.08, 0.56);
      faceGeo.translate(0, 0, depth * 0.22);
      parts.push(faceGeo);
    }
    cursorX += w + letterGap;
  }

  return mergePreparedGeometries(parts);
}

const _cA = new THREE.Color();
const _cB = new THREE.Color();
const _cC = new THREE.Color();
const _cMix = new THREE.Color();

const CONTRACT_SINGLE_STACK_URL = '/assets/financial-guarantee/contract-single-stack.webp';

// =========================================================================
// КОНСТРУКТОР ОБЪЁМНОГО МЕТАЛЛИЧЕСКОГО ЩИТА SECUDEX:
// Буква «S» целиком формирует расширенный каплевидный щит (настенный, без неона!)
// =========================================================================
function createVertexColoredExtrudeGeo(shape, extrudeOpts, colTopHex, colBotHex, facetBright = 1.08, sideShade = 0.72) {
  const extruded = new THREE.ExtrudeGeometry(shape, extrudeOpts);
  extruded.translate(0, 0, -extrudeOpts.depth * 0.5);
  const geo = extruded.index ? extruded.toNonIndexed() : extruded;
  if (geo !== extruded) extruded.dispose();
  geo.computeVertexNormals();

  const pos = geo.getAttribute('position');
  const norm = geo.getAttribute('normal');
  const cols = new Float32Array(pos.count * 3);
  _cA.setHex(colTopHex);
  _cB.setHex(colBotHex);

  for (let i = 0; i < pos.count; i++) {
    const px = pos.getX(i);
    const py = pos.getY(i);
    const nz = norm.getZ(i);
    // Благородный металлический перелив от верхнего левого края к нижнему острию капли
    const gT = Math.min(1, Math.max(0, 0.5 - py * 0.82 + px * 0.24));
    _cMix.lerpColors(_cA, _cB, gT);
    const shade = Math.abs(nz) > 0.72 ? facetBright : sideShade;
    cols[i * 3] = Math.min(1, _cMix.r * shade);
    cols[i * 3 + 1] = Math.min(1, _cMix.g * shade);
    cols[i * 3 + 2] = Math.min(1, _cMix.b * shade);
  }
  geo.setAttribute('color', new THREE.BufferAttribute(cols, 3));
  return geo;
}

function buildWideTeardropContour(scaleX = 1, scaleY = 1) {
  // Геральдический каплевидный щит оригинального логотипа SECUDEX:
  // заострённый верхний шеврон, сильные плечи, плавный изгиб к острому нижнему острию капли (w/h ≈ 0.92)
  const pts = [
    [0.00, 0.59],
    [0.24, 0.49],
    [0.48, 0.36],
    [0.54, 0.16],
    [0.50, -0.08],
    [0.39, -0.31],
    [0.21, -0.49],
    [0.00, -0.60],
    [-0.21, -0.49],
    [-0.39, -0.31],
    [-0.50, -0.08],
    [-0.54, 0.16],
    [-0.48, 0.36],
    [-0.24, 0.49],
  ];
  return pts.map(([x, y]) => [x * scaleX, y * scaleY]);
}

// Загибает края геометрии щита внутрь (-Z) по реалистичному выпуклому профилю геральдического щита
function applyShieldInwardCurve(geo, curveX = 0.24, curveY = 0.09) {
  const pos = geo.getAttribute('position');
  for (let i = 0; i < pos.count; i++) {
    const x = pos.getX(i);
    const y = pos.getY(i);
    const z = pos.getZ(i);
    const bend = x * x * curveX + y * y * curveY;
    pos.setZ(i, z - bend);
  }
  pos.needsUpdate = true;
  geo.computeVertexNormals();
  applyWorldTriplanarUv(geo, 1.35);
}

// Вершинная окраска 3-сегментной буквы «S» в точной оригинальной палитре логотипа SECUDEX:
// верх-лево яркий голубой (#38bdf8) → центр королевский синий (#3b82f6 / #6366f1) → низ-право фиолетовый (#a855f7 / #c084fc)
function createSecudexLogoGradientExtrudeGeo(shape, extrudeOpts, facetBright = 1.06, sideShade = 0.72) {
  const raw = new THREE.ExtrudeGeometry(shape, extrudeOpts);
  const geo = raw.index ? raw.toNonIndexed() : raw;
  if (geo !== raw) raw.dispose();
  applyShieldInwardCurve(geo, 0.24, 0.09);
  const pos = geo.getAttribute('position');
  const norm = geo.getAttribute('normal');
  const cols = new Float32Array(pos.count * 3);

  _cA.setHex(0x38bdf8); // верхний циан-голубой оригинального логотипа
  _cB.setHex(0x4f46e5); // средний насыщенный сине-индиговый
  _cC.setHex(0xb366f9); // нижний фирменный сиренево-фиолетовый

  for (let i = 0; i < pos.count; i++) {
    const px = pos.getX(i);
    const py = pos.getY(i);
    const nz = norm.getZ(i);
    // Диагональный градиент точно как в оригинальном логотипе SECUDEX (сверху-слева вниз-вправо)
    const gT = Math.min(1, Math.max(0, 0.48 - py * 0.84 + px * 0.34));
    if (gT < 0.5) {
      _cMix.lerpColors(_cA, _cB, gT * 2.0);
    } else {
      _cMix.lerpColors(_cB, _cC, (gT - 0.5) * 2.0);
    }
    const shade = Math.abs(nz) > 0.65 ? facetBright : sideShade;
    cols[i * 3] = Math.min(1, _cMix.r * shade);
    cols[i * 3 + 1] = Math.min(1, _cMix.g * shade);
    cols[i * 3 + 2] = Math.min(1, _cMix.b * shade);
  }
  geo.setAttribute('color', new THREE.BufferAttribute(cols, 3));
  return geo;
}

function buildWideTeardropSecudexShieldParts() {
  // ЧАСТЬ 1: Тёмный кованый бронированный корпус щита с загнутыми внутрь краями и утопленной сердцевиной
  const housingParts = [];

  const backShape = new THREE.Shape();
  const backPts = buildWideTeardropContour(0.98, 0.99);
  backPts.forEach(([x, y], i) => (i === 0 ? backShape.moveTo(x, y) : backShape.lineTo(x, y)));
  backShape.closePath();

  const backGeo = createVertexColoredExtrudeGeo(
    backShape,
    { depth: 0.056, bevelEnabled: true, bevelThickness: 0.016, bevelSize: 0.014, bevelSegments: 2, curveSegments: 1 },
    0x1b263b,
    0x0d1322,
    0.92,
    0.64
  );
  backGeo.translate(0, 0, -0.024);
  applyShieldInwardCurve(backGeo, 0.24, 0.09);
  housingParts.push(backGeo);

  // Внешний рельефный обод щита, загибающийся внутрь по контуру (реалистичный объём бронированного щита)
  const rimOuter = buildWideTeardropContour(1.03, 1.03);
  const rimInner = buildWideTeardropContour(0.90, 0.90);
  const rimShape = new THREE.Shape();
  rimOuter.forEach(([x, y], i) => (i === 0 ? rimShape.moveTo(x, y) : rimShape.lineTo(x, y)));
  rimShape.closePath();
  const rimHole = new THREE.Path();
  for (let i = rimInner.length - 1; i >= 0; i--) {
    const [x, y] = rimInner[i];
    if (i === rimInner.length - 1) rimHole.moveTo(x, y);
    else rimHole.lineTo(x, y);
  }
  rimHole.closePath();
  rimShape.holes.push(rimHole);

  const rimGeo = createVertexColoredExtrudeGeo(
    rimShape,
    { depth: 0.088, bevelEnabled: true, bevelThickness: 0.022, bevelSize: 0.016, bevelSegments: 2, curveSegments: 1 },
    0x5a7090,
    0x27364e,
    1.05,
    0.70
  );
  rimGeo.translate(0, 0, 0.006);
  applyShieldInwardCurve(rimGeo, 0.25, 0.095);
  housingParts.push(rimGeo);

  // ЧАСТЬ 2: ТРИ СКУЛЬПТУРНЫЕ СЕКЦИИ ОРИГИНАЛЬНОГО ЛОГОТИПА SECUDEX «S»
  // (верхний шеврон + центральная диагональная лента + нижняя каплевидная чаша с чёткими тёмными зазорами!)
  const emblemParts = [];
  const emblemExtrude = {
    depth: 0.082,
    bevelEnabled: true,
    bevelThickness: 0.018,
    bevelSize: 0.013,
    bevelSegments: 2,
    curveSegments: 1,
  };

  // 2.1 Верхний шеврон буквы «S» (циан → синий)
  const topCapShape = new THREE.Shape();
  const topCapPts = [
    [0.00, 0.53],
    [0.49, 0.32],
    [0.49, 0.13],
    [0.26, 0.19],
    [0.00, 0.31],
    [-0.49, 0.12],
    [-0.49, 0.32],
  ];
  topCapPts.forEach(([x, y], i) => (i === 0 ? topCapShape.moveTo(x, y) : topCapShape.lineTo(x, y)));
  topCapShape.closePath();
  const topCapGeo = createSecudexLogoGradientExtrudeGeo(topCapShape, emblemExtrude);
  topCapGeo.translate(0, 0, 0.042);
  emblemParts.push(topCapGeo);

  // 2.2 Центральная диагональная перемычка буквы «S» (голубой → индиго, чётко отделена тёмными каналами!)
  const midBarShape = new THREE.Shape();
  const midBarPts = [
    [-0.45, 0.05],
    [-0.15, 0.16],
    [0.45, -0.05],
    [0.15, -0.16],
  ];
  midBarPts.forEach(([x, y], i) => (i === 0 ? midBarShape.moveTo(x, y) : midBarShape.lineTo(x, y)));
  midBarShape.closePath();
  const midBarGeo = createSecudexLogoGradientExtrudeGeo(midBarShape, emblemExtrude);
  midBarGeo.translate(0, 0, 0.048);
  emblemParts.push(midBarGeo);

  // 2.3 Нижняя каплевидная чаша-остриё буквы «S» (синий → фиолетовый)
  const botCupShape = new THREE.Shape();
  const botCupPts = [
    [-0.49, -0.12],
    [-0.27, -0.18],
    [0.00, -0.35],
    [0.27, -0.22],
    [0.49, -0.13],
    [0.40, -0.30],
    [0.22, -0.46],
    [0.00, -0.55],
    [-0.22, -0.46],
    [-0.40, -0.30],
  ];
  botCupPts.forEach(([x, y], i) => (i === 0 ? botCupShape.moveTo(x, y) : botCupShape.lineTo(x, y)));
  botCupShape.closePath();
  const botCupGeo = createSecudexLogoGradientExtrudeGeo(botCupShape, emblemExtrude);
  botCupGeo.translate(0, 0, 0.042);
  emblemParts.push(botCupGeo);

  return {
    housingGeo: mergePreparedGeometries(housingParts),
    emblemGeo: mergePreparedGeometries(emblemParts),
  };
}

// GPU-шейдер реактивной тяги под кабиной техно-лифта (1 draw call на все сопла, без текстур)
function createLiftThrustPlumeMat() {
  return new THREE.ShaderMaterial({
    uniforms: {
      uTime: { value: 0 },
      uThrust: { value: 0 },
      uCoreColor: { value: new THREE.Color(0xe0f2fe) },
      uOuterColor: { value: new THREE.Color(0x38bdf8) },
      uDeepColor: { value: new THREE.Color(0x4f46e5) },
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
      uniform float uThrust;
      uniform vec3 uCoreColor;
      uniform vec3 uOuterColor;
      uniform vec3 uDeepColor;
      varying vec2 vUv;

      void main() {
        if (uThrust <= 0.005) discard;
        float flow = fract(vUv.y * 2.4 + uTime * 3.8);
        float streak = 0.72 + 0.28 * sin(vUv.x * 18.84955 + uTime * 7.0) * sin(flow * 6.28318);
        float vertical = pow(clamp(vUv.y, 0.0, 1.0), 0.75) * smoothstep(0.0, 0.22, vUv.y);
        float pulse = 0.88 + 0.12 * sin(uTime * 11.0 + vUv.y * 5.0);
        vec3 col = mix(uDeepColor, uOuterColor, clamp(vUv.y * 1.15, 0.0, 1.0));
        col = mix(col, uCoreColor, pow(clamp(vUv.y, 0.0, 1.0), 2.1));
        float alpha = vertical * streak * pulse * uThrust * 0.76;
        if (alpha < 0.008) discard;
        gl_FragColor = vec4(col, alpha);
      }
    `,
    transparent: true,
    depthWrite: false,
    blending: THREE.AdditiveBlending,
    side: THREE.DoubleSide,
    toneMapped: false,
  });
}

// GPU-шейдер чертёжной разметки пола 1-го этажа во время 2-секундного прогрева и начала развёртывания
function createRoomBlueprintFloorMat() {
  return new THREE.ShaderMaterial({
    uniforms: {
      uTime: { value: 0 },
      uReveal: { value: 0 },
      uColorCyan: { value: new THREE.Color(0x38bdf8) },
      uColorViolet: { value: new THREE.Color(0x818cf8) },
    },
    vertexShader: `
      varying vec2 vWorldXZ;
      void main() {
        vWorldXZ = vec2(position.x, -position.y);
        gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
      }
    `,
    fragmentShader: `
      uniform float uTime;
      uniform float uReveal;
      uniform vec3 uColorCyan;
      uniform vec3 uColorViolet;
      varying vec2 vWorldXZ;

      float boxSdf(vec2 p, vec2 c, vec2 b) {
        vec2 d = abs(p - c) - b;
        return length(max(d, 0.0)) + min(max(d.x, d.y), 0.0);
      }

      float aaLine(float d, float w) {
        float fw = max(fwidth(d), 0.004);
        return 1.0 - smoothstep(w, w + fw * 1.6, abs(d));
      }

      void main() {
        if (uReveal <= 0.005) discard;
        vec2 p = vWorldXZ;

        float dCenter = boxSdf(p, vec2(0.0, 0.0), vec2(1.96, 1.76));
        float dRear = boxSdf(p, vec2(0.0, -2.98), vec2(1.76, 1.24));
        float dRight = boxSdf(p, vec2(3.36, -0.12), vec2(1.42, 1.48));
        float dAll = min(dCenter, min(dRear, dRight));

        float scanR = mix(1.0, 7.2, clamp(uReveal * 1.12, 0.0, 1.0));
        float radialMask = 1.0 - smoothstep(scanR - 0.55, scanR + 0.15, length(p));
        float sweepWave = aaLine(length(p) - scanR, 0.045) * 1.15;

        float outlineAll = aaLine(dAll, 0.028);
        float outlineInner = (aaLine(dCenter, 0.014) + aaLine(dRear, 0.014) + aaLine(dRight, 0.014)) * 0.55;
        float liftCircle = aaLine(length(p) - 1.02, 0.018) * 0.85;

        float fill = (1.0 - smoothstep(0.0, 0.08, dAll)) * 0.10;
        float pulse = 0.84 + 0.16 * sin(uTime * 3.4);

        vec3 col = mix(uColorCyan, uColorViolet, smoothstep(1.5, 4.6, p.x) * 0.45);
        float intensity = (outlineAll * 0.95 + outlineInner * 0.45 + liftCircle + fill) * radialMask * pulse;
        intensity += sweepWave * (1.0 - smoothstep(-0.3, 0.9, dAll));

        float alpha = clamp(intensity * uReveal, 0.0, 0.88);
        if (alpha < 0.005) discard;
        gl_FragColor = vec4(col + vec3(0.25, 0.35, 0.45) * sweepWave, alpha);
      }
    `,
    transparent: true,
    depthWrite: false,
    side: THREE.DoubleSide,
    toneMapped: false,
  });
}

export function createFinancialRoomRig({
  scene,
  camera = null,
  controls = null,
  renderer = null,
  domElement = null,
  sfx = null,
  metalTex = null,
  metalNormalTex = null,
  maxAnisotropy = 4,
  isMobile = false,
  onReturnToGuide = null,
} = {}) {
  const root = new THREE.Group();
  root.name = 'SecudexFinancialTechnoRoomRig';
  root.visible = false;
  scene.add(root);

  // =========================================================================
  // 1. PBR-МАТЕРИАЛЫ НА КАРТАХ POLY HAVEN (blue_metal_plate 1K: Diffuse sRGB, Normal GL, Roughness)
  //    + мягкие статические контактные тени (0 динамических shadow map!)
  // =========================================================================
  const armorNormalTex = null;
  const armorOrmTex = null;

  const polyMetalSet = loadPbrTextureSet({
    mapUrl: '/assets/textures/blue_metal_plate/blue_metal_plate_diff_1k.jpg',
    normalUrl: '/assets/textures/blue_metal_plate/blue_metal_plate_nor_gl_1k.jpg',
    roughnessUrl: '/assets/textures/blue_metal_plate/blue_metal_plate_rough_1k.jpg',
    maxAnisotropy,
    onTextureLoaded: (tex) => renderer?.initTexture?.(tex),
  });
  const polyMetalDiffTex = polyMetalSet.map;
  const polyMetalNormTex = polyMetalSet.normalMap;
  const polyMetalRoughTex = polyMetalSet.roughnessMap;

  const armorDarkMat = new THREE.MeshStandardMaterial({
    color: polyMetalDiffTex ? 0xffffff : 0xcbd2dc,
    vertexColors: true,
    ...(polyMetalDiffTex ? { map: polyMetalDiffTex } : {}),
    ...(polyMetalNormTex
      ? { normalMap: polyMetalNormTex, normalScale: new THREE.Vector2(0.30, 0.30) }
      : (metalNormalTex ? { normalMap: metalNormalTex, normalScale: new THREE.Vector2(0.12, 0.12) } : {})),
    ...(polyMetalRoughTex ? { roughnessMap: polyMetalRoughTex } : {}),
    roughness: polyMetalRoughTex ? 0.78 : 0.42,
    metalness: 0.60,
    envMapIntensity: 1.18,
  });

  const steelTrimMat = new THREE.MeshStandardMaterial({
    color: 0xdce5f0,
    roughness: polyMetalRoughTex ? 0.44 : 0.26,
    metalness: 0.88,
    ...(polyMetalNormTex
      ? { normalMap: polyMetalNormTex, normalScale: new THREE.Vector2(0.22, 0.22) }
      : (metalNormalTex ? { normalMap: metalNormalTex, normalScale: new THREE.Vector2(0.14, 0.14) } : {})),
    ...(polyMetalRoughTex ? { roughnessMap: polyMetalRoughTex } : (metalTex ? { roughnessMap: metalTex } : {})),
    envMapIntensity: 1.38,
  });

  const cyanNeonMat = new THREE.MeshBasicMaterial({
    color: 0x38bdf8,
    transparent: true,
    opacity: 0.82,
    toneMapped: false,
  });

  // Сдержанный холодно-стальной архитектурный акцент для правого блока (без яркого неона вокруг щита)
  const subtleTrimLightMat = new THREE.MeshBasicMaterial({
    color: 0x7dd3fc,
    transparent: true,
    opacity: 0.36,
    toneMapped: false,
  });

  // Процедурная мягкая статическая контактная тень (128x128 DataTexture, 0 shadow map, depthWrite: false)
  const csSize = 128;
  const csData = new Uint8Array(csSize * csSize * 4);
  const csHalf = (csSize - 1) * 0.5;
  for (let y = 0; y < csSize; y++) {
    const ny = Math.abs(y - csHalf) / csHalf;
    for (let x = 0; x < csSize; x++) {
      const nx = Math.abs(x - csHalf) / csHalf;
      // Плавный суперэллипс для аккуратного затемнения под прямоугольными и овальными основаниями
      const d = Math.pow(Math.pow(nx, 3.2) + Math.pow(ny, 3.2), 1 / 3.2);
      const a = Math.max(0, Math.min(1, 1 - d));
      const smoothA = a * a * (3 - 2 * a);
      const idx = (y * csSize + x) * 4;
      csData[idx] = 4;
      csData[idx + 1] = 8;
      csData[idx + 2] = 18;
      csData[idx + 3] = Math.round(smoothA * 255);
    }
  }
  const contactShadowTex = new THREE.DataTexture(csData, csSize, csSize, THREE.RGBAFormat);
  contactShadowTex.minFilter = THREE.LinearFilter;
  contactShadowTex.magFilter = THREE.LinearFilter;
  contactShadowTex.needsUpdate = true;

  const contactShadowMat = new THREE.MeshBasicMaterial({
    map: contactShadowTex,
    transparent: true,
    opacity: 0.72,
    depthWrite: false,
    polygonOffset: true,
    polygonOffsetFactor: -1,
    polygonOffsetUnits: -1,
  });

  function makeContactShadowPlane(w, d, x, y, z, name = 'ContactShadow') {
    const m = new THREE.Mesh(new THREE.PlaneGeometry(w, d), contactShadowMat);
    m.name = name;
    m.rotation.x = -Math.PI * 0.5;
    m.position.set(x, y, z);
    return m;
  }

  const _m = new THREE.Matrix4();
  const _q = new THREE.Quaternion();
  const _e = new THREE.Euler();
  const _p = new THREE.Vector3();
  const _s = new THREE.Vector3(1, 1, 1);

  const _triplanarOpts = { triplanarTileSize: 3.6 };

  function modulateArmorTint(vColor) {
    if (!polyMetalDiffTex || vColor === null || vColor === undefined) return vColor;
    // Оставляем светлые цвета (бумага >= 0xb0b0b0) без сдвига; тёмные цвета брони поднимаем,
    // чтобы умножение на тёмно-стальной Poly Haven Diffuse не проваливало тени в чёрный!
    const r = (vColor >> 16) & 255;
    const g = (vColor >> 8) & 255;
    const b = vColor & 255;
    if (r >= 165 && g >= 165 && b >= 165) return vColor;
    const lr = Math.min(255, Math.round(92 + r * 1.55));
    const lg = Math.min(255, Math.round(92 + g * 1.55));
    const lb = Math.min(255, Math.round(96 + b * 1.55));
    return (lr << 16) | (lg << 8) | lb;
  }

  function pushGeo(bucket, geo, px = 0, py = 0, pz = 0, rx = 0, ry = 0, rz = 0, vColor = null) {
    _e.set(rx, ry, rz);
    _q.setFromEuler(_e);
    _p.set(px, py, pz);
    _s.set(1, 1, 1);
    _m.compose(_p, _q, _s);
    bucket.push(prepareGeometry(geo, _m, modulateArmorTint(vColor), _triplanarOpts));
    geo.dispose();
  }

  // =========================================================================
  // 2. НАПОЛЬНАЯ ЧЕРТЁЖНАЯ ПРОЕКЦИЯ 1-ГО ЭТАЖА (активна в 2с прогреве)
  // =========================================================================
  const blueprintMat = createRoomBlueprintFloorMat();
  const blueprintMesh = new THREE.Mesh(new THREE.PlaneGeometry(13.6, 11.2), blueprintMat);
  blueprintMesh.name = 'FinancialRoomBlueprintFloor';
  blueprintMesh.rotation.x = -Math.PI * 0.5;
  blueprintMesh.position.set(0, 0.014, 0);
  blueprintMesh.visible = false;
  root.add(blueprintMesh);

  // =========================================================================
  // 3. ЦЕНТРАЛЬНАЯ КОМНАТА — ШАХТА ТЕХНО-ЛИФТА 1-ГО ЭТАЖА (x ∈ [-1.95, +1.95], z ∈ [-1.75, +1.75])
  //    Открытый индустриальный фасад, наклонные трапецеидальные силовые пилоны, без куба!
  // =========================================================================
  const centralGroup = new THREE.Group();
  centralGroup.name = 'FinancialCentralLiftBay';
  centralGroup.visible = false;
  root.add(centralGroup);

  const cDark = [];
  const cChrome = [];
  const cNeon = [];

  // 3.1 Фундаментная силовая рама вокруг дефлекторной ямы тяги (строго от y = 0 вверх)
  pushGeo(cDark, createChamferedBoxGeometry(3.92, 0.24, 0.64, { corner: 0.14, edge: 0.03 }), 0, 0.12, 1.44, 0, 0, 0, 0x202e46);
  pushGeo(cDark, createChamferedBoxGeometry(3.92, 0.24, 0.64, { corner: 0.14, edge: 0.03 }), 0, 0.12, -1.44, 0, 0, 0, 0x202e46);
  pushGeo(cDark, createChamferedBoxGeometry(0.76, 0.24, 2.28, { corner: 0.08, edge: 0.025 }), -1.58, 0.12, 0, 0, 0, 0, 0x253552);
  pushGeo(cDark, createChamferedBoxGeometry(0.76, 0.24, 2.28, { corner: 0.08, edge: 0.025 }), 1.58, 0.12, 0, 0, 0, 0, 0x253552);
  // Низкое дно тяговой дефлекторной ямы (y = 0 .. 0.08) + центральный конус-рассекатель выхлопа
  pushGeo(cDark, createChamferedBoxGeometry(2.56, 0.08, 2.34, { corner: 0.12, edge: 0.015 }), 0, 0.04, 0, 0, 0, 0, 0x162033);
  pushGeo(cDark, new THREE.CylinderGeometry(0.28, 0.72, 0.14, 8), 0, 0.11, 0, 0, Math.PI / 8, 0, 0x2b3e5e);
  // Передний ступенчатый порог-пандус входа (строго от y = 0 вверх) + фрезерованные поперечные рёбра
  pushGeo(cDark, createChamferedBoxGeometry(2.56, 0.10, 0.34, { corner: 0.06, edge: 0.018 }), 0, 0.05, 1.86, 0, 0, 0, 0x283a59);
  for (const gx of [-0.88, -0.44, 0, 0.44, 0.88]) {
    pushGeo(cChrome, createChamferedBoxGeometry(0.26, 0.024, 0.24, { corner: 0.01, edge: 0.005 }), gx, 0.106, 1.86);
  }
  pushGeo(cChrome, createChamferedBoxGeometry(2.32, 0.035, 0.09, { corner: 0.02, edge: 0.008 }), 0, 0.245, 1.72);
  pushGeo(cChrome, new THREE.TorusGeometry(0.98, 0.032, 8, seg(28, 20)), 0, 0.14, 0, Math.PI * 0.5, 0, 0);
  pushGeo(cNeon, new THREE.TorusGeometry(0.86, 0.018, 8, seg(28, 20)), 0, 0.125, 0, Math.PI * 0.5, 0, 0);
  for (let k = 0; k < 4; k++) {
    const a = k * (Math.PI * 0.5) + Math.PI * 0.25;
    pushGeo(cChrome, createChamferedBoxGeometry(0.68, 0.04, 0.075, { corner: 0.01, edge: 0.005 }), Math.cos(a) * 0.64, 0.11, Math.sin(a) * 0.64, 0, -a, 0);
  }

  // 3.2 Четыре массивных наклонных угловых силовых пилона (A-образная ферма + фрезерованные рёбра жёсткости)
  const PYLON_CORNERS = [
    { sx: -1, sz: 1 },
    { sx: 1, sz: 1 },
    { sx: -1, sz: -1 },
    { sx: 1, sz: -1 },
  ];
  for (const c of PYLON_CORNERS) {
    const px = c.sx * 1.74;
    const pz = c.sz * 1.54;
    pushGeo(cDark, createChamferedBoxGeometry(0.56, 0.42, 0.56, { corner: 0.09, edge: 0.024 }), px, 0.21, pz, 0, 0, 0, 0x24334d);
    pushGeo(cChrome, createChamferedBoxGeometry(0.60, 0.055, 0.60, { corner: 0.09, edge: 0.01 }), px, 0.43, pz);
    pushGeo(
      cDark,
      createChamferedBoxGeometry(0.34, 3.28, 0.36, { corner: 0.06, edge: 0.018 }),
      c.sx * 1.66, 2.04, c.sz * 1.46,
      c.sz * 0.045, 0, c.sx * 0.052,
      0x2c3f5e
    );
    // Внешний хромированный силовой контрфорс + 3 поперечных обжимных металлических хомута-ребра
    pushGeo(
      cChrome,
      createChamferedBoxGeometry(0.09, 2.86, 0.14, { corner: 0.02, edge: 0.008 }),
      c.sx * 1.84, 1.98, c.sz * 1.52,
      c.sz * 0.045, 0, c.sx * 0.052
    );
    for (const ry of [1.18, 2.02, 2.86]) {
      pushGeo(
        cChrome,
        createChamferedBoxGeometry(0.41, 0.065, 0.43, { corner: 0.06, edge: 0.012 }),
        c.sx * (1.66 - (ry - 2.04) * 0.052), ry, c.sz * (1.46 - (ry - 2.04) * 0.045)
      );
    }
    pushGeo(
      cNeon,
      new THREE.BoxGeometry(0.024, 2.65, 0.024),
      c.sx * 1.54, 2.02, c.sz * 1.60,
      c.sz * 0.045, 0, c.sx * 0.052
    );
  }

  // Левая силовая диагональная ферма-стенка
  pushGeo(cDark, createChamferedBoxGeometry(0.14, 0.20, 2.68, { corner: 0.03, edge: 0.012 }), -1.68, 1.86, 0, 0, 0, 0, 0x263754);
  pushGeo(cDark, createChamferedBoxGeometry(0.16, 0.18, 2.82, { corner: 0.03, edge: 0.012 }), -1.68, 0.94, 0, 0, 0, 0, 0x202e47);
  pushGeo(cChrome, new THREE.BoxGeometry(0.05, 0.07, 2.55), -1.78, 1.86, 0);
  pushGeo(cDark, createChamferedBoxGeometry(0.10, 0.12, 2.42, { corner: 0.02, edge: 0.008 }), -1.66, 2.68, 0, 0.56, 0, 0, 0x31466b);
  pushGeo(cDark, createChamferedBoxGeometry(0.10, 0.12, 2.42, { corner: 0.02, edge: 0.008 }), -1.66, 2.68, 0, -0.56, 0, 0, 0x31466b);

  // 3.3 Четыре вертикальных прецизионных рельса-направляющих шахты лифта 1-го этажа
  //     Нижняя секция (y = 0.22..3.76) — в centralGroup; верхний участок (y = 3.76..FINANCIAL_FLOOR2_BASE_Y)
  //     вынесен в centralUpperShaftGroup, чтобы на подъёме Сценария 2 скрываться и не перекрывать Среду 1!
  const RAIL_POS = [
    [-1.36, 1.18],
    [1.36, 1.18],
    [-1.36, -1.18],
    [1.36, -1.18],
  ];
  const LOWER_RAIL_H = 3.54;
  const LOWER_RAIL_CY = 0.22 + LOWER_RAIL_H * 0.5;
  const UPPER_RAIL_H = Math.max(0.5, FINANCIAL_FLOOR2_BASE_Y - 3.76);
  const UPPER_RAIL_CY = 3.76 + UPPER_RAIL_H * 0.5;
  const cuDark = [];
  const cuChrome = [];
  const cuNeon = [];

  for (const [rx, rz] of RAIL_POS) {
    pushGeo(cChrome, createChamferedBoxGeometry(0.11, LOWER_RAIL_H, 0.11, { corner: 0.02, edge: 0.008 }), rx, LOWER_RAIL_CY, rz);
    pushGeo(cDark, new THREE.BoxGeometry(0.14, LOWER_RAIL_H - 0.14, 0.055), rx, LOWER_RAIL_CY, rz, 0, 0, 0, 0x19253b);
    for (const my of [1.05, 2.05, 3.05]) {
      pushGeo(cNeon, new THREE.BoxGeometry(0.026, 0.16, 0.026), rx * 0.94, my, rz * 0.94);
    }

    pushGeo(cuChrome, createChamferedBoxGeometry(0.11, UPPER_RAIL_H, 0.11, { corner: 0.02, edge: 0.008 }), rx, UPPER_RAIL_CY, rz);
    pushGeo(cuDark, new THREE.BoxGeometry(0.14, UPPER_RAIL_H - 0.12, 0.055), rx, UPPER_RAIL_CY, rz, 0, 0, 0, 0x19253b);
    pushGeo(cuChrome, createChamferedBoxGeometry(0.20, 0.14, 0.20, { corner: 0.03, edge: 0.01 }), rx, FINANCIAL_FLOOR2_BASE_Y - 0.16, rz);
    for (const my of [4.35, 5.65]) {
      if (my < FINANCIAL_FLOOR2_BASE_Y - 0.4) {
        pushGeo(cuNeon, new THREE.BoxGeometry(0.026, 0.16, 0.026), rx * 0.94, my, rz * 0.94);
      }
    }
  }

  // 3.4 Силовые пояса шахты 1-го этажа (задний и боковые — передний объединён в единую фасадную балку frontHeaderBeamGroup!)
  pushGeo(cDark, createChamferedBoxGeometry(3.64, 0.30, 0.42, { corner: 0.08, edge: 0.022 }), 0, 3.68, -1.40, 0, 0, 0, 0x23334e);
  pushGeo(cDark, createChamferedBoxGeometry(0.44, 0.30, 2.48, { corner: 0.06, edge: 0.022 }), -1.58, 3.68, 0, 0, 0, 0, 0x283a59);
  pushGeo(cDark, createChamferedBoxGeometry(0.44, 0.30, 2.48, { corner: 0.06, edge: 0.022 }), 1.58, 3.68, 0, 0, 0, 0, 0x283a59);
  pushGeo(cChrome, createChamferedBoxGeometry(3.46, 0.065, 0.18, { corner: 0.03, edge: 0.01 }), 0, 3.86, -1.52);

  // Промежуточный межэтажный хомут жёсткости шахты на пути к 2-му этажу (скрывается при входе в высокую шахту Сценария 2)
  const MID_COLLAR_Y = (3.86 + FINANCIAL_FLOOR2_BASE_Y) * 0.5;
  pushGeo(cuDark, createChamferedBoxGeometry(3.16, 0.18, 0.24, { corner: 0.05, edge: 0.015 }), 0, MID_COLLAR_Y, 1.24, 0, 0, 0, 0x1f2e47);
  pushGeo(cuDark, createChamferedBoxGeometry(3.16, 0.18, 0.24, { corner: 0.05, edge: 0.015 }), 0, MID_COLLAR_Y, -1.24, 0, 0, 0, 0x1f2e47);
  pushGeo(cuDark, createChamferedBoxGeometry(0.24, 0.18, 2.26, { corner: 0.05, edge: 0.015 }), -1.42, MID_COLLAR_Y, 0, 0, 0, 0, 0x243552);
  pushGeo(cuDark, createChamferedBoxGeometry(0.24, 0.18, 2.26, { corner: 0.05, edge: 0.015 }), 1.42, MID_COLLAR_Y, 0, 0, 0, 0, 0x243552);

  for (const c of PYLON_CORNERS) {
    pushGeo(cDark, createChamferedBoxGeometry(0.42, 0.22, 0.42, { corner: 0.07, edge: 0.016 }), c.sx * 1.56, 3.92, c.sz * 1.38, 0, 0, 0, 0x31466b);
    pushGeo(cChrome, new THREE.CylinderGeometry(0.085, 0.11, 0.14, 8), c.sx * 1.56, 4.08, c.sz * 1.38);
  }

  const centralDarkMesh = new THREE.Mesh(mergePreparedGeometries(cDark), armorDarkMat);
  centralDarkMesh.name = 'FinancialCentralBayDark';
  const centralChromeMesh = new THREE.Mesh(mergePreparedGeometries(cChrome), steelTrimMat);
  centralChromeMesh.name = 'FinancialCentralBayChrome';
  const centralNeonMesh = new THREE.Mesh(mergePreparedGeometries(cNeon), cyanNeonMat);
  centralNeonMesh.name = 'FinancialCentralBayNeon';

  const centralUpperShaftGroup = new THREE.Group();
  centralUpperShaftGroup.name = 'FinancialCentralUpperShaftSection';
  centralUpperShaftGroup.add(
    new THREE.Mesh(mergePreparedGeometries(cuDark), armorDarkMat),
    new THREE.Mesh(mergePreparedGeometries(cuChrome), steelTrimMat),
    new THREE.Mesh(mergePreparedGeometries(cuNeon), cyanNeonMat)
  );
  // Мягкие статические контактные тени под фундаментом 1-го этажа и под кабиной лифта (0 shadow map!)
  const roomBaseContactShadow = makeContactShadowPlane(9.8, 7.6, 1.35, 0.008, -0.75, 'FinancialRoomBaseContactShadow');
  const liftPitContactShadow = makeContactShadowPlane(2.7, 2.35, 0, 0.088, 0, 'FinancialLiftPitContactShadow');
  centralGroup.add(
    centralDarkMesh,
    centralChromeMesh,
    centralNeonMesh,
    centralUpperShaftGroup,
    roomBaseContactShadow,
    liftPitContactShadow
  );

  // =========================================================================
  // 4. КАБИНА / ПЛАТФОРМА ТЕХНО-ЛИФТА НА АКТИВНОЙ ТЯГЕ (с раздвижной широкой консолью для Сценария 2)
  // =========================================================================
  const liftCarriageGroup = new THREE.Group();
  liftCarriageGroup.name = 'FinancialTechnoLiftCarriage';
  liftCarriageGroup.visible = false;
  root.add(liftCarriageGroup);

  const lDark = [];
  const lChrome = [];
  const lNeon = [];

  pushGeo(lDark, createChamferedBoxGeometry(2.44, 0.22, 2.16, { corner: 0.26, edge: 0.03 }), 0, 0.11, 0, 0, 0, 0, 0x2c3f5e);
  pushGeo(lDark, createChamferedBoxGeometry(2.04, 0.06, 1.78, { corner: 0.20, edge: 0.014 }), 0, 0.23, 0, 0, 0, 0, 0x1d2b44);
  pushGeo(lChrome, createChamferedBoxGeometry(1.78, 0.025, 1.52, { corner: 0.16, edge: 0.008 }), 0, 0.265, 0);
  // Рельефные металлические противоскользящие рёбра на палубе лифта
  for (const dz of [-0.48, -0.16, 0.16, 0.48]) {
    pushGeo(lDark, createChamferedBoxGeometry(1.42, 0.022, 0.09, { corner: 0.015, edge: 0.006 }), 0, 0.28, dz, 0, 0, 0, 0x33496e);
  }
  pushGeo(lNeon, new THREE.BoxGeometry(1.66, 0.020, 0.028), 0, 0.275, 0.84);
  pushGeo(lNeon, new THREE.BoxGeometry(1.66, 0.020, 0.028), 0, 0.275, -0.84);
  pushGeo(lNeon, new THREE.BoxGeometry(0.028, 0.020, 1.42), -0.94, 0.275, 0);
  pushGeo(lNeon, new THREE.BoxGeometry(0.028, 0.020, 1.42), 0.94, 0.275, 0);

  for (const [rx, rz] of RAIL_POS) {
    const bx = Math.sign(rx) * 1.24;
    const bz = Math.sign(rz) * 1.06;
    pushGeo(lDark, createChamferedBoxGeometry(0.32, 0.42, 0.30, { corner: 0.05, edge: 0.016 }), bx, 0.26, bz, 0, 0, 0, 0x32486d);
    pushGeo(lChrome, createChamferedBoxGeometry(0.24, 0.10, 0.24, { corner: 0.03, edge: 0.01 }), rx, 0.34, rz);
    pushGeo(lChrome, createChamferedBoxGeometry(0.24, 0.10, 0.24, { corner: 0.03, edge: 0.01 }), rx, 0.10, rz);
    pushGeo(lNeon, new THREE.BoxGeometry(0.030, 0.24, 0.030), rx * 0.96, 0.22, rz * 0.96);
  }

  // Левый бортовой поручень 1-го этажа (скрывается при расширении кабины в Сценарии 2)
  const lRailParts = [];
  pushGeo(lRailParts, new THREE.CylinderGeometry(0.022, 0.022, 0.68, 8), -1.04, 0.58, 0.62);
  pushGeo(lRailParts, new THREE.CylinderGeometry(0.022, 0.022, 0.68, 8), -1.04, 0.58, -0.62);
  pushGeo(lRailParts, createChamferedBoxGeometry(0.055, 0.055, 1.38, { corner: 0.015, edge: 0.008 }), -1.04, 0.92, 0);
  const liftHandrailMesh = new THREE.Mesh(mergePreparedGeometries(lRailParts), steelTrimMat);
  liftHandrailMesh.name = 'FinancialLiftHandrail';

  // Выдвижные боковые крылья широкой кабины (w ≈ 4.65) в Сценарии 2:
  // правая силовая консоль механически держит платиновый отчёт, левая уравновешивает и цепляет рельсы x=±2.65!
  const liftWideExtensionGroup = new THREE.Group();
  liftWideExtensionGroup.name = 'FinancialLiftWideDeckExtension';
  liftWideExtensionGroup.visible = false;
  const lwDark = [];
  const lwChrome = [];
  // Правая силовая палуба-консоль (x ∈ [+1.05, +2.58]) с нижними косынками жёсткости
  pushGeo(lwDark, createChamferedBoxGeometry(1.56, 0.20, 1.88, { corner: 0.14, edge: 0.024 }), 1.74, 0.11, -0.02, 0, 0, 0, 0x263754);
  pushGeo(lwChrome, createChamferedBoxGeometry(1.42, 0.032, 1.56, { corner: 0.08, edge: 0.008 }), 1.72, 0.228, -0.02);
  for (const kz of [-0.62, 0.58]) {
    pushGeo(lwDark, createChamferedBoxGeometry(1.32, 0.14, 0.12, { corner: 0.02, edge: 0.008 }), 1.58, -0.04, kz, 0, 0, 0.12, 0x1d2b44);
  }
  // Левая балансирующая палуба (x ∈ [-2.58, -1.05]) под широкие направляющие высокой шахты
  pushGeo(lwDark, createChamferedBoxGeometry(1.32, 0.20, 1.88, { corner: 0.14, edge: 0.024 }), -1.70, 0.11, -0.02, 0, 0, 0, 0x263754);
  pushGeo(lwChrome, createChamferedBoxGeometry(1.14, 0.032, 1.56, { corner: 0.08, edge: 0.008 }), -1.68, 0.228, -0.02);
  // Силовые захваты на широких рельсах x = ±2.65, z = -0.45
  for (const sx of [-1, 1]) {
    pushGeo(lwDark, createChamferedBoxGeometry(0.38, 0.36, 0.44, { corner: 0.04, edge: 0.012 }), sx * 2.52, 0.16, -0.45, 0, 0, 0, 0x31466b);
    pushGeo(lwChrome, createChamferedBoxGeometry(0.28, 0.09, 0.32, { corner: 0.02, edge: 0.008 }), sx * 2.65, 0.28, -0.45);
    pushGeo(lwChrome, createChamferedBoxGeometry(0.28, 0.09, 0.32, { corner: 0.02, edge: 0.008 }), sx * 2.65, 0.04, -0.45);
  }
  liftWideExtensionGroup.add(
    new THREE.Mesh(mergePreparedGeometries(lwDark), armorDarkMat),
    new THREE.Mesh(mergePreparedGeometries(lwChrome), steelTrimMat)
  );

  const NOZZLE_POS = [
    [-0.78, 0.66],
    [0.78, 0.66],
    [-0.78, -0.66],
    [0.78, -0.66],
  ];
  for (const [nx, nz] of NOZZLE_POS) {
    pushGeo(lDark, new THREE.CylinderGeometry(0.18, 0.24, 0.20, seg(16, 12)), nx, -0.09, nz, 0, 0, 0, 0x1e2c44);
    pushGeo(lChrome, new THREE.TorusGeometry(0.22, 0.024, 8, seg(18, 12)), nx, -0.19, nz, Math.PI * 0.5, 0, 0);
    pushGeo(lNeon, new THREE.TorusGeometry(0.17, 0.018, 8, seg(18, 12)), nx, -0.185, nz, Math.PI * 0.5, 0, 0);
  }
  pushGeo(lDark, new THREE.CylinderGeometry(0.46, 0.56, 0.18, seg(20, 14), 1, true), 0, -0.08, 0, 0, 0, 0, 0x243452);
  pushGeo(lChrome, new THREE.TorusGeometry(0.54, 0.032, 8, seg(24, 16)), 0, -0.17, 0, Math.PI * 0.5, 0, 0);
  pushGeo(lNeon, new THREE.TorusGeometry(0.44, 0.022, 8, seg(24, 16)), 0, -0.165, 0, Math.PI * 0.5, 0, 0);

  const liftDarkMesh = new THREE.Mesh(mergePreparedGeometries(lDark), armorDarkMat);
  liftDarkMesh.name = 'FinancialLiftCarriageDark';
  const liftChromeMesh = new THREE.Mesh(mergePreparedGeometries(lChrome), steelTrimMat);
  liftChromeMesh.name = 'FinancialLiftCarriageChrome';
  const liftNeonMesh = new THREE.Mesh(mergePreparedGeometries(lNeon), cyanNeonMat);
  liftNeonMesh.name = 'FinancialLiftCarriageNeon';

  const plumeParts = [];
  for (const [nx, nz] of NOZZLE_POS) {
    const cone = new THREE.CylinderGeometry(0.16, 0.30, 0.56, seg(14, 10), 1, true);
    pushGeo(plumeParts, cone, nx, -0.46, nz);
  }
  const centerPlume = new THREE.CylinderGeometry(0.42, 0.68, 0.60, seg(20, 14), 1, true);
  pushGeo(plumeParts, centerPlume, 0, -0.46, 0);

  const thrustPlumeMat = createLiftThrustPlumeMat();
  const thrustPlumeMesh = new THREE.Mesh(mergePreparedGeometries(plumeParts), thrustPlumeMat);
  thrustPlumeMesh.name = 'FinancialLiftThrustPlumes';
  thrustPlumeMesh.visible = false;

  liftCarriageGroup.add(
    liftDarkMesh,
    liftChromeMesh,
    liftNeonMesh,
    liftHandrailMesh,
    liftWideExtensionGroup,
    thrustPlumeMesh
  );
  const LIFT_BASE_Y = 0.76;
  liftCarriageGroup.position.set(0, LIFT_BASE_Y, 0);

  // =========================================================================
  // 5. ЗАДНИЙ ДОПОЛНИТЕЛЬНЫЙ БЛОК (-Z: x ∈ [-1.75, +1.75], z ∈ [-4.22, -1.75], y ∈ [0, 3.88])
  // =========================================================================
  const rearBlockGroup = new THREE.Group();
  rearBlockGroup.name = 'FinancialRearBlock';
  rearBlockGroup.visible = false;
  root.add(rearBlockGroup);

  const bDark = [];
  const bChrome = [];
  const bNeon = [];

  pushGeo(bDark, createChamferedBoxGeometry(3.52, 0.24, 2.48, { corner: 0.14, edge: 0.03 }), 0, 0.12, -2.98, 0, 0, 0, 0x1e2c44);
  pushGeo(bChrome, createChamferedBoxGeometry(2.40, 0.035, 0.32, { corner: 0.04, edge: 0.008 }), 0, 0.245, -1.86);

  for (const sx of [-1, 1]) {
    pushGeo(bDark, createChamferedBoxGeometry(0.42, 3.12, 0.44, { corner: 0.08, edge: 0.022 }), sx * 1.46, 1.78, -1.94, 0, 0, sx * 0.04, 0x293b59);
    pushGeo(bChrome, new THREE.BoxGeometry(0.06, 2.75, 0.09), sx * 1.24, 1.78, -1.76, 0, 0, sx * 0.04);
    pushGeo(bDark, createChamferedBoxGeometry(0.26, 3.08, 2.18, { corner: 0.06, edge: 0.02 }), sx * 1.60, 1.78, -3.04, 0, 0, sx * 0.045, 0x22314a);
    pushGeo(bDark, createChamferedBoxGeometry(0.18, 2.65, 0.24, { corner: 0.03, edge: 0.012 }), sx * 1.74, 1.62, -2.62, 0, 0, sx * 0.045, 0x31466b);
    pushGeo(bDark, createChamferedBoxGeometry(0.18, 2.65, 0.24, { corner: 0.03, edge: 0.012 }), sx * 1.74, 1.62, -3.48, 0, 0, sx * 0.045, 0x31466b);
  }
  pushGeo(bDark, createChamferedBoxGeometry(3.38, 0.34, 2.46, { corner: 0.12, edge: 0.026 }), 0, 3.38, -2.98, 0, 0, 0, 0x263754);
  pushGeo(bChrome, createChamferedBoxGeometry(2.68, 0.065, 0.16, { corner: 0.03, edge: 0.01 }), 0, 3.22, -1.78);
  pushGeo(bNeon, new THREE.BoxGeometry(2.24, 0.028, 0.028), 0, 3.16, -1.78);

  for (const fx of [-0.92, 0, 0.92]) {
    pushGeo(bDark, createChamferedBoxGeometry(0.46, 0.36, 1.72, { corner: 0.06, edge: 0.016 }), fx, 3.72, -3.02, 0, 0, 0, 0x3b4454);
    pushGeo(bChrome, createChamferedBoxGeometry(0.16, 0.06, 1.56, { corner: 0.02, edge: 0.008 }), fx, 3.91, -3.02);
  }

  pushGeo(bDark, createChamferedBoxGeometry(3.16, 3.04, 0.28, { corner: 0.08, edge: 0.02 }), 0, 1.76, -4.08, 0, 0, 0, 0x2c3340);
  for (const mx of [-0.94, 0, 0.94]) {
    const isMid = mx === 0;
    pushGeo(bDark, createChamferedBoxGeometry(isMid ? 0.78 : 0.62, isMid ? 2.48 : 2.18, 0.34, { corner: 0.07, edge: 0.018 }), mx, 1.66, -3.86, 0, 0, 0, isMid ? 0x3a4352 : 0x323a48);
    pushGeo(bChrome, createChamferedBoxGeometry(isMid ? 0.68 : 0.52, 0.07, 0.38, { corner: 0.02, edge: 0.01 }), mx, 2.52, -3.84);
    pushGeo(bChrome, createChamferedBoxGeometry(isMid ? 0.68 : 0.52, 0.07, 0.38, { corner: 0.02, edge: 0.01 }), mx, 0.84, -3.84);
    // Горизонтальные металлические рёбра на сейфовых ячейках (без лишнего неона)
    for (const ry of [1.26, 1.68, 2.10]) {
      pushGeo(bChrome, createChamferedBoxGeometry(isMid ? 0.58 : 0.44, 0.032, 0.06, { corner: 0.01, edge: 0.005 }), mx, ry, -3.68);
    }
  }

  const rearDarkMesh = new THREE.Mesh(mergePreparedGeometries(bDark), armorDarkMat);
  rearDarkMesh.name = 'FinancialRearBlockDark';
  const rearChromeMesh = new THREE.Mesh(mergePreparedGeometries(bChrome), steelTrimMat);
  rearChromeMesh.name = 'FinancialRearBlockChrome';
  const rearNeonMesh = new THREE.Mesh(mergePreparedGeometries(bNeon), cyanNeonMat);
  rearNeonMesh.name = 'FinancialRearBlockNeon';
  rearBlockGroup.add(rearDarkMesh, rearChromeMesh, rearNeonMesh);

  // 5.1 Раздвижные створки в проёме задней стены (как двери лифта — разъезжаются в Сценарии 1, чистый металл без неона)
  const DOOR_CLOSED_OFFSET_X = 0.61;
  const DOOR_SLIDE_DIST_X = 1.06;
  const DOOR_CENTER_Y = 1.72;
  const DOOR_Z = -1.80;

  function buildRearDoorLeaf(sideSign) {
    const leafGroup = new THREE.Group();
    leafGroup.name = sideSign < 0 ? 'FinancialRearDoorLeft' : 'FinancialRearDoorRight';
    const dDark = [];
    const dChrome = [];
    // Основная плита створки
    pushGeo(dDark, createChamferedBoxGeometry(1.20, 2.88, 0.14, { corner: 0.04, edge: 0.016 }), 0, 0, 0, 0, 0, 0, 0x333b48);
    // Утопленная центральная филёнка с горизонтальными стальными вставками
    pushGeo(dDark, createChamferedBoxGeometry(0.92, 2.32, 0.06, { corner: 0.03, edge: 0.01 }), 0, 0, 0.06, 0, 0, 0, 0x3d4656);
    for (const ry of [-0.72, -0.24, 0.24, 0.72]) {
      pushGeo(dChrome, createChamferedBoxGeometry(0.84, 0.042, 0.04, { corner: 0.01, edge: 0.005 }), 0, ry, 0.095);
    }
    // Внутренняя стыковочная стальная кромка замка
    const seamX = -sideSign * 0.57;
    pushGeo(dChrome, createChamferedBoxGeometry(0.06, 2.84, 0.16, { corner: 0.01, edge: 0.006 }), seamX, 0, 0.01);

    leafGroup.add(
      new THREE.Mesh(mergePreparedGeometries(dDark), armorDarkMat),
      new THREE.Mesh(mergePreparedGeometries(dChrome), steelTrimMat)
    );
    leafGroup.position.set(sideSign * DOOR_CLOSED_OFFSET_X, DOOR_CENTER_Y, DOOR_Z);
    return leafGroup;
  }

  const leftDoorGroup = buildRearDoorLeaf(-1);
  const rightDoorGroup = buildRearDoorLeaf(1);
  rearBlockGroup.add(leftDoorGroup, rightDoorGroup);

  // 5.2 Выдвижной пюпитр с одностраничным договором и 3D-стопкой листов:
  //     На 1-м этаже выезжает на телескопической направляющей; в лифте Сценария 2 опирается
  //     на моторизованную напольную стойку-пюпитр, физически закреплённую на палубе лифта!
  const contractBoomGroup = new THREE.Group();
  contractBoomGroup.name = 'FinancialScenario1ContractBoom';
  contractBoomGroup.visible = false;
  root.add(contractBoomGroup);

  const CONTRACT_BOOM_START_Z = -2.85;
  const CONTRACT_BOOM_END_Z = 0.82;
  const CONTRACT_BOOM_S2_Z = 0.22;
  const CONTRACT_BOOM_Y = 1.80;

  const boomRearDark = [];
  const boomRearChrome = [];
  const boomDark = [];
  const boomChrome = [];
  const boomPaper = [];

  // Задняя телескопическая балка-штатив (видна ТОЛЬКО на 1-м этаже при выезде из заднего отсека,
  // скрывается при старте лифта наверх, чтобы ни одна палка не торчала в пустоту!)
  pushGeo(boomRearDark, createChamferedBoxGeometry(0.22, 0.14, 3.25, { corner: 0.03, edge: 0.012 }), 0, -0.10, -1.78, 0, 0, 0, 0x333b48);
  pushGeo(boomRearChrome, createChamferedBoxGeometry(0.08, 0.05, 3.18, { corner: 0.012, edge: 0.005 }), -0.10, -0.10, -1.76);
  pushGeo(boomRearChrome, createChamferedBoxGeometry(0.08, 0.05, 3.18, { corner: 0.012, edge: 0.005 }), 0.10, -0.10, -1.76);
  const boomRearRailGroup = new THREE.Group();
  boomRearRailGroup.name = 'FinancialContractRearTelescopicRail';
  boomRearRailGroup.add(
    new THREE.Mesh(mergePreparedGeometries(boomRearDark), armorDarkMat),
    new THREE.Mesh(mergePreparedGeometries(boomRearChrome), steelTrimMat)
  );

  // Телескопическая напольная моторизованная стойка-пюпитр, физически стоящая на палубе лифта (y_deck = -0.76 в коорд. boom)
  const LECTERN_TILT_X = -0.075;
  // Опорный фланец и зажим на полу кабины лифта
  pushGeo(boomDark, createChamferedBoxGeometry(0.86, 0.07, 0.64, { corner: 0.08, edge: 0.012 }), 0, -0.735, -0.08, 0, 0, 0, 0x26344a);
  pushGeo(boomChrome, createChamferedBoxGeometry(0.90, 0.022, 0.68, { corner: 0.08, edge: 0.005 }), 0, -0.768, -0.08);
  // Двойные вертикальные телескопические стойки + гидравлические цилиндры до задней рамы пюпитра
  for (const sx of [-0.24, 0.24]) {
    pushGeo(boomDark, createChamferedBoxGeometry(0.11, 0.56, 0.12, { corner: 0.02, edge: 0.006 }), sx, -0.44, -0.13, 0, 0, 0, 0x2f3f58);
    pushGeo(boomChrome, new THREE.CylinderGeometry(0.032, 0.032, 0.42, 10), sx, -0.22, -0.13);
  }
  pushGeo(boomDark, createChamferedBoxGeometry(0.58, 0.22, 0.20, { corner: 0.03, edge: 0.010 }), 0, -0.12, -0.14, 0, 0, 0, 0x374760);
  // Задняя опорная металлическая рама-планшетка под стопкой договора
  pushGeo(boomDark, createChamferedBoxGeometry(1.18, 1.72, 0.06, { corner: 0.04, edge: 0.012 }), 0, 0.04, -0.085, LECTERN_TILT_X, 0, 0, 0x2e3644);
  // Нижняя полка-упор и верхний прижимной зажим пюпитра
  pushGeo(boomChrome, createChamferedBoxGeometry(1.22, 0.055, 0.14, { corner: 0.015, edge: 0.006 }), 0, -0.82, -0.01, LECTERN_TILT_X, 0, 0);
  pushGeo(boomChrome, createChamferedBoxGeometry(0.42, 0.05, 0.11, { corner: 0.015, edge: 0.006 }), 0, 0.89, -0.10, LECTERN_TILT_X, 0, 0);

  // Реальный 3D-объём стопки листов договора позади фронтального листа (5 ступенчатых слоёв бумаги в 1 меше)
  const STACK_LAYERS = [
    { z: -0.048, w: 1.05, h: 1.59, dx: 0.014, dy: -0.006, col: 0xd5dce6 },
    { z: -0.036, w: 1.04, h: 1.58, dx: -0.012, dy: 0.008, col: 0xdfe5ee },
    { z: -0.024, w: 1.03, h: 1.57, dx: 0.010, dy: -0.004, col: 0xe8edf4 },
    { z: -0.012, w: 1.02, h: 1.56, dx: -0.008, dy: 0.005, col: 0xf1f5f9 },
    { z: -0.002, w: 1.01, h: 1.55, dx: 0.0, dy: 0.0, col: 0xf8fafc },
  ];
  for (const sl of STACK_LAYERS) {
    pushGeo(boomPaper, new THREE.BoxGeometry(sl.w, sl.h, 0.012), sl.dx, 0.04 + sl.dy, sl.z, LECTERN_TILT_X, 0, 0, sl.col);
  }

  const paperStackMat = new THREE.MeshStandardMaterial({
    color: 0xd0d7e2,
    vertexColors: true,
    roughness: 0.94,
    metalness: 0.0,
    envMapIntensity: 0.16,
  });

  let contractSingleTex = null;
  if (typeof document !== 'undefined') {
    const textureLoader = new THREE.TextureLoader();
    contractSingleTex = textureLoader.load(CONTRACT_SINGLE_STACK_URL);
    configureCrispTexture(contractSingleTex, maxAnisotropy, { srgb: true });
  }

  // Чёткая бумага БЕЗ пересвета и БЕЗ запуска Bloom поверх чёрного шрифта (читается как оригинал!)
  const contractFrontMat = new THREE.MeshBasicMaterial({
    ...(contractSingleTex ? { map: contractSingleTex } : {}),
    color: 0xd6dce6,
    transparent: true,
    alphaTest: 0.08,
    toneMapped: true,
  });

  const contractFrontMesh = new THREE.Mesh(new THREE.PlaneGeometry(1.10, 1.65), contractFrontMat);
  contractFrontMesh.name = 'FinancialScenario1ContractSheet';
  contractFrontMesh.position.set(0, 0.04, 0.012);
  contractFrontMesh.rotation.x = LECTERN_TILT_X;

  // 4 откалиброванные строго по абзацам contract-single-stack.webp сканер-рамки реальных рисков:
  // п. 1.2 (v≈46.2%), п. 2.2 (v≈60.3%), п. 3.1 (v≈71.5%), п. 3.2 «включает, но не ограничивается…» (v≈81.0%).
  // Чёткие уголковые скобы + тонкий резкий алый контур БЕЗ мутной розовой заливки — текст читается идеально!
  const CONTRACT_RISK_SPECS = [
    { id: 'risk_0', y: 0.062, w: 0.82, h: 0.148 },
    { id: 'risk_1', y: -0.172, w: 0.82, h: 0.092 },
    { id: 'risk_2', y: -0.355, w: 0.82, h: 0.158 },
    { id: 'risk_3', y: -0.512, w: 0.82, h: 0.162 },
  ];
  const contractRiskFrames = [];
  const riskFramesGroup = new THREE.Group();
  riskFramesGroup.name = 'FinancialContractRedRiskFrames';
  riskFramesGroup.visible = false;
  contractFrontMesh.add(riskFramesGroup);

  for (let i = 0; i < CONTRACT_RISK_SPECS.length; i++) {
    const rs = CONTRACT_RISK_SPECS[i];
    const tBar = 0.0085;
    const tCorner = 0.0175;
    const armX = 0.068;
    const armY = Math.min(0.052, rs.h * 0.42);
    const hw = rs.w * 0.5;
    const hh = rs.h * 0.5;
    const bParts = [];
    // Тонкий резкий периметральный алый контур
    pushGeo(bParts, new THREE.BoxGeometry(rs.w, tBar, 0.005), 0, hh, 0);
    pushGeo(bParts, new THREE.BoxGeometry(rs.w, tBar, 0.005), 0, -hh, 0);
    pushGeo(bParts, new THREE.BoxGeometry(tBar, rs.h + tBar, 0.005), -hw, 0, 0);
    pushGeo(bParts, new THREE.BoxGeometry(tBar, rs.h + tBar, 0.005), hw, 0, 0);
    // 4 выразительные L-образные уголковые скобы сканера
    for (const sx of [-1, 1]) {
      for (const sy of [-1, 1]) {
        pushGeo(bParts, new THREE.BoxGeometry(armX, tCorner, 0.009), sx * (hw - armX * 0.5 + 0.004), sy * (hh + 0.002), 0.002);
        pushGeo(bParts, new THREE.BoxGeometry(tCorner, armY, 0.009), sx * (hw + 0.002), sy * (hh - armY * 0.5 + 0.004), 0.002);
      }
    }
    const borderMat = new THREE.MeshBasicMaterial({
      color: 0xff2442,
      transparent: true,
      opacity: 0,
      depthWrite: false,
      toneMapped: false,
    });
    const borderMesh = new THREE.Mesh(mergePreparedGeometries(bParts), borderMat);
    const fGroup = new THREE.Group();
    fGroup.name = `FinancialContractRiskFrame_${i}`;
    fGroup.position.set(0, rs.y, 0.009);
    fGroup.add(borderMesh);
    riskFramesGroup.add(fGroup);
    contractRiskFrames.push({ spec: rs, group: fGroup, borderMat });
  }

  // Узкая горизонтальная полоса сканирования по активному пункту договора (только на этажах 1–3!)
  const contractScanBarMat = new THREE.MeshBasicMaterial({
    color: 0x38bdf8,
    transparent: true,
    opacity: 0,
    blending: THREE.AdditiveBlending,
    depthWrite: false,
    toneMapped: false,
  });
  const contractScanBarMesh = new THREE.Mesh(new THREE.PlaneGeometry(0.92, 0.022), contractScanBarMat);
  contractScanBarMesh.name = 'FinancialContractScanStrip';
  contractScanBarMesh.position.set(0, 0, 0.014);
  contractScanBarMesh.visible = false;
  contractFrontMesh.add(contractScanBarMesh);

  const contractDeckShadow = makeContactShadowPlane(1.24, 0.94, 0, -0.755, -0.08, 'FinancialContractPedestalContactShadow');
  contractBoomGroup.add(
    boomRearRailGroup,
    new THREE.Mesh(mergePreparedGeometries(boomDark), armorDarkMat),
    new THREE.Mesh(mergePreparedGeometries(boomChrome), steelTrimMat),
    new THREE.Mesh(mergePreparedGeometries(boomPaper), paperStackMat),
    contractFrontMesh,
    contractDeckShadow
  );
  contractBoomGroup.position.set(0, CONTRACT_BOOM_Y, CONTRACT_BOOM_START_Z);

  // =========================================================================
  // 6. ПРАВЫЙ ДОПОЛНИТЕЛЬНЫЙ БЛОК (+X: x ∈ [+1.95, +4.78], z ∈ [-1.62, +1.36], y ∈ [0, 3.52])
  //    Открытый бронированный отсек с фрезерованной задней стеной и силовым настенным креплением щита!
  // =========================================================================
  const rightBlockGroup = new THREE.Group();
  rightBlockGroup.name = 'FinancialRightShieldBlock';
  rightBlockGroup.visible = false;
  root.add(rightBlockGroup);

  const rDark = [];
  const rChrome = [];
  const rAccent = [];

  const RIGHT_CX = 3.36;
  const RIGHT_CZ = -0.10;
  const SHIELD_WALL_Y = 1.82;
  const SHIELD_WALL_Z = -1.24;

  // 6.1 Фундамент правого блока (строго от y = 0 вверх, сплошная фрезерованная металлическая палуба)
  pushGeo(rDark, createChamferedBoxGeometry(2.84, 0.24, 2.98, { corner: 0.16, edge: 0.03 }), RIGHT_CX, 0.12, RIGHT_CZ, 0, 0, 0, 0x202e46);
  pushGeo(rChrome, createChamferedBoxGeometry(0.24, 0.04, 1.92, { corner: 0.03, edge: 0.008 }), 1.98, 0.25, RIGHT_CZ);
  pushGeo(rDark, createChamferedBoxGeometry(2.38, 0.10, 0.26, { corner: 0.05, edge: 0.016 }), RIGHT_CX, 0.05, 1.44, 0, 0, 0, 0x273855);
  // Утопленная металлическая напольная панель с поперечными рёбрами (без парящего излучателя!)
  pushGeo(rDark, createChamferedBoxGeometry(1.96, 0.05, 1.92, { corner: 0.12, edge: 0.012 }), RIGHT_CX, 0.25, RIGHT_CZ, 0, 0, 0, 0x19253a);
  for (const rz of [-0.62, -0.22, 0.18, 0.58]) {
    pushGeo(rChrome, createChamferedBoxGeometry(1.56, 0.022, 0.075, { corner: 0.01, edge: 0.004 }), RIGHT_CX, 0.278, RIGHT_CZ + rz);
  }

  // 6.2 Правая наружная наклонная бронестена с мощными рельефными рёбрами жёсткости
  pushGeo(rDark, createChamferedBoxGeometry(0.32, 3.04, 2.74, { corner: 0.09, edge: 0.024 }), 4.62, 1.74, RIGHT_CZ, 0, 0, 0.045, 0x23334e);
  pushGeo(rDark, createChamferedBoxGeometry(0.18, 2.52, 0.34, { corner: 0.04, edge: 0.014 }), 4.78, 1.56, 0.64, 0, 0, 0.045, 0x31466b);
  pushGeo(rDark, createChamferedBoxGeometry(0.18, 2.52, 0.34, { corner: 0.04, edge: 0.014 }), 4.78, 1.56, -0.84, 0, 0, 0.045, 0x31466b);
  pushGeo(rChrome, createChamferedBoxGeometry(0.08, 2.72, 0.14, { corner: 0.02, edge: 0.008 }), 4.52, 1.74, 1.24, 0, 0, 0.045);
  // Внутренние горизонтальные силовые рёбра правой стены
  for (const ry of [1.05, 1.82, 2.58]) {
    pushGeo(rChrome, createChamferedBoxGeometry(0.07, 0.07, 2.24, { corner: 0.015, edge: 0.006 }), 4.44, ry, RIGHT_CZ);
  }

  // 6.3 Дальняя бронированная стена правого блока (z = -1.50) + настенная монтажная рама-ложемент для щита!
  //     Выделена в подвижную группу movableShieldWallGroup: в Сценарии 1 плавно выезжает вместе со щитом «S»
  //     вперёд на передний край правого блока, становясь передней защитной стеной отсека.
  const SHIELD_WALL_ADVANCE_Z = 2.62;
  // Направляющие рельсы выдвижения стены на полу и потолке правого блока (статика)
  for (const rx of [RIGHT_CX - 1.18, RIGHT_CX + 1.12]) {
    pushGeo(rChrome, createChamferedBoxGeometry(0.08, 0.03, 2.74, { corner: 0.01, edge: 0.005 }), rx, 0.27, RIGHT_CZ);
    pushGeo(rChrome, createChamferedBoxGeometry(0.08, 0.03, 2.74, { corner: 0.01, edge: 0.005 }), rx, 3.20, RIGHT_CZ);
  }

  const movableShieldWallGroup = new THREE.Group();
  movableShieldWallGroup.name = 'FinancialMovableShieldWall';
  rightBlockGroup.add(movableShieldWallGroup);

  const mwDark = [];
  const mwChrome = [];
  const mwViolet = [];

  pushGeo(mwDark, createChamferedBoxGeometry(2.74, 3.04, 0.24, { corner: 0.08, edge: 0.02 }), RIGHT_CX, 1.74, -1.50, 0, 0, 0, 0x1a263b);
  // Боковые ступенчатые металлические пилястры на стене с глубокими горизонтальными прорезями-рёбрами
  for (const sx of [-1, 1]) {
    pushGeo(mwDark, createChamferedBoxGeometry(0.32, 2.72, 0.24, { corner: 0.05, edge: 0.014 }), RIGHT_CX + sx * 1.04, 1.74, -1.34, 0, sx * 0.18, 0, 0x2a3d5c);
    for (const ry of [0.85, 1.30, 1.75, 2.20, 2.65]) {
      pushGeo(mwChrome, createChamferedBoxGeometry(0.28, 0.042, 0.09, { corner: 0.01, edge: 0.005 }), RIGHT_CX + sx * 1.02, ry, -1.21, 0, sx * 0.18, 0);
    }
    // Фиолетовые контурные полосы активной защиты (загораются при активации Сценария 1)
    pushGeo(mwViolet, new THREE.BoxGeometry(0.026, 2.24, 0.026), RIGHT_CX + sx * 0.84, SHIELD_WALL_Y, -1.30);
  }
  pushGeo(mwViolet, new THREE.BoxGeometry(1.66, 0.024, 0.024), RIGHT_CX, SHIELD_WALL_Y + 1.02, -1.30);
  pushGeo(mwViolet, new THREE.BoxGeometry(1.66, 0.024, 0.024), RIGHT_CX, SHIELD_WALL_Y - 1.02, -1.30);

  // Монтажная бронированная подложка-кронштейн на стене, к которой физически прикреплён щит SECUDEX
  pushGeo(mwDark, createChamferedBoxGeometry(1.58, 1.82, 0.12, { corner: 0.16, edge: 0.018 }), RIGHT_CX, SHIELD_WALL_Y, -1.36, 0, 0, 0, 0x22324c);
  // 4 кованых стальных настенных зажима-кронштейна, держащих щит вплотную к стене (без зазора левитации!)
  const WALL_CLAMPS = [
    [-0.58, 0.42],
    [0.58, 0.42],
    [-0.44, -0.44],
    [0.44, -0.44],
  ];
  for (const [cx, cy] of WALL_CLAMPS) {
    pushGeo(mwDark, createChamferedBoxGeometry(0.24, 0.14, 0.16, { corner: 0.03, edge: 0.008 }), RIGHT_CX + cx, SHIELD_WALL_Y + cy, -1.30, 0, 0, 0, 0x31466b);
    pushGeo(mwChrome, createChamferedBoxGeometry(0.16, 0.08, 0.14, { corner: 0.02, edge: 0.006 }), RIGHT_CX + cx * 0.94, SHIELD_WALL_Y + cy, -1.24);
  }
  // Центральная вертикальная силовая шина крепления щита к стене
  pushGeo(mwChrome, createChamferedBoxGeometry(0.18, 1.56, 0.10, { corner: 0.03, edge: 0.008 }), RIGHT_CX, SHIELD_WALL_Y, -1.32);

  const shieldWallVioletMat = new THREE.MeshBasicMaterial({
    color: 0xa855f7,
    transparent: true,
    opacity: 0,
    toneMapped: false,
  });

  const movableWallDarkMesh = new THREE.Mesh(mergePreparedGeometries(mwDark), armorDarkMat);
  movableWallDarkMesh.name = 'FinancialMovableShieldWallDark';
  const movableWallChromeMesh = new THREE.Mesh(mergePreparedGeometries(mwChrome), steelTrimMat);
  movableWallChromeMesh.name = 'FinancialMovableShieldWallChrome';
  const movableWallVioletMesh = new THREE.Mesh(mergePreparedGeometries(mwViolet), shieldWallVioletMat);
  movableWallVioletMesh.name = 'FinancialMovableShieldWallViolet';
  movableShieldWallGroup.add(movableWallDarkMesh, movableWallChromeMesh, movableWallVioletMesh);

  // 6.4 Верхний консольный металлический козырёк + компактный потолочный козырёк-подсветка (деликатный акцент)
  pushGeo(rDark, createChamferedBoxGeometry(2.94, 0.30, 2.96, { corner: 0.16, edge: 0.026 }), RIGHT_CX - 0.04, 3.36, RIGHT_CZ, 0, 0, 0, 0x263754);
  pushGeo(rChrome, createChamferedBoxGeometry(2.62, 0.065, 0.16, { corner: 0.03, edge: 0.01 }), RIGHT_CX, 3.52, 1.32);
  // Встроенный металлический козырёк мягкой настенной подсветки у потолка перед щитом
  pushGeo(rDark, createChamferedBoxGeometry(1.36, 0.10, 0.24, { corner: 0.03, edge: 0.01 }), RIGHT_CX, 3.16, -0.82, 0.28, 0, 0, 0x1d2b44);
  pushGeo(rAccent, new THREE.BoxGeometry(1.06, 0.018, 0.024), RIGHT_CX, 3.11, -0.88);
  pushGeo(rAccent, new THREE.BoxGeometry(1.88, 0.022, 0.022), RIGHT_CX, 3.22, 1.34);

  const rightDarkMesh = new THREE.Mesh(mergePreparedGeometries(rDark), armorDarkMat);
  rightDarkMesh.name = 'FinancialRightBlockDark';
  const rightChromeMesh = new THREE.Mesh(mergePreparedGeometries(rChrome), steelTrimMat);
  rightChromeMesh.name = 'FinancialRightBlockChrome';
  const rightNeonMesh = new THREE.Mesh(mergePreparedGeometries(rAccent), subtleTrimLightMat);
  rightNeonMesh.name = 'FinancialRightBlockNeon';
  rightBlockGroup.add(rightDarkMesh, rightChromeMesh, rightNeonMesh);

  // =========================================================================
  // 7. ОБЪЁМНЫЙ МЕТАЛЛИЧЕСКИЙ ЩИТ SECUDEX (БУКВА «S» В ФОРМЕ ШИРОКОЙ КАПЛИ)
  //    Изначально НЕ парит — жёстко закреплён на дальней стене правого блока, без неона!
  // =========================================================================
  const shieldContainer = new THREE.Group();
  shieldContainer.name = 'FinancialRightSecudexShieldContainer';
  shieldContainer.position.set(RIGHT_CX, SHIELD_WALL_Y, SHIELD_WALL_Z);
  shieldContainer.visible = false;
  root.add(shieldContainer);

  const { housingGeo: shieldHousingGeo, emblemGeo: shieldEmblemGeo } = buildWideTeardropSecudexShieldParts();

  // Тёмный кованый бронированный корпус щита (загнутые внутрь края, глубокий контраст за вырезами S, чистая шлифовка без кассетных швов)
  const shieldBrushNormal = metalNormalTex || null;
  const shieldHousingMat = new THREE.MeshStandardMaterial({
    color: 0xffffff,
    vertexColors: true,
    emissive: new THREE.Color(0x060b18),
    emissiveIntensity: 0.02,
    roughness: 0.24,
    metalness: 0.95,
    ...(shieldBrushNormal ? { normalMap: shieldBrushNormal, normalScale: new THREE.Vector2(0.18, 0.18) } : {}),
    ...(metalTex ? { roughnessMap: metalTex } : {}),
    envMapIntensity: 2.25,
  });

  // 3-сегментная эмблема «S» в точной цветовой схеме оригинального логотипа SECUDEX (циан → синий → фиолетовый):
  // onBeforeCompile умножает emissive на vColor, чтобы свечение сохраняло оригинальный градиент логотипа!
  const shieldMat = new THREE.MeshStandardMaterial({
    color: 0xffffff,
    vertexColors: true,
    emissive: new THREE.Color(0xffffff),
    emissiveIntensity: 0.04,
    roughness: 0.20,
    metalness: 0.93,
    ...(shieldBrushNormal ? { normalMap: shieldBrushNormal, normalScale: new THREE.Vector2(0.12, 0.12) } : {}),
    ...(metalTex ? { roughnessMap: metalTex } : {}),
    envMapIntensity: 2.35,
  });
  shieldMat.onBeforeCompile = (shader) => {
    shader.fragmentShader = shader.fragmentShader.replace(
      '#include <emissivemap_fragment>',
      `#include <emissivemap_fragment>
      #ifdef USE_COLOR
        totalEmissiveRadiance *= vColor.rgb;
      #endif`
    );
  };

  const SHIELD_HERO_SCALE = isMobile ? 1.48 : 1.58;
  const shieldHousingMesh = new THREE.Mesh(shieldHousingGeo, shieldHousingMat);
  shieldHousingMesh.name = 'FinancialRightSecudexShieldHousing';
  shieldHousingMesh.scale.setScalar(SHIELD_HERO_SCALE);

  const shieldMesh = new THREE.Mesh(shieldEmblemGeo, shieldMat);
  shieldMesh.name = 'FinancialRightSecudexShieldEmblem';
  shieldMesh.scale.setScalar(SHIELD_HERO_SCALE);
  shieldContainer.add(shieldHousingMesh, shieldMesh);

  // =========================================================================
  // 7.5 ПЕРЕДНЯЯ ВЕРХНЯЯ БАЛКА 1-ГО ЭТАЖА:
  // - По центру: ОБЪЁМНАЯ 3D-ГРАВИРОВКА «ФИНАНСОВАЯ ГАРАНТИЯ» шрифтом логотипа SECUDEX (не проекция!)
  // - Слева выше щита: интерактивная кнопка «← ВЕРНУТЬСЯ НАЗАД» (raycaster → returnToGuideBoard)
  // - Исчезает при начале вертикального движения платформы наверх (Сценарий 2)
  // =========================================================================
  // 7.5 ЕДИНАЯ ФАСАДНАЯ СИЛОВАЯ БАЛКА-ФРИЗ 1-ГО ЭТАЖА (вынесена вперёд перед пилонами на z = 1.92):
  // - 0 пересечений с пилонами шахты (пилоны заканчиваются по глубине на z ≈ 1.57 < 1.75)
  // - По центру-справа: выфрезерованный в металле рельеф с 3D-буквами (фаска 45°) «ФИНАНСОВАЯ ГАРАНТИЯ»
  // - Слева выше щита: встроенная кликабельная кнопка «← ВЕРНУТЬСЯ НАЗАД» полностью вне пилонов
  // - Плавно исчезает при старте движения лифта наверх (Сценарий 2)
  // =========================================================================
  const frontHeaderBeamGroup = new THREE.Group();
  frontHeaderBeamGroup.name = 'FinancialFrontHeaderBeamGroup';
  frontHeaderBeamGroup.visible = false;
  root.add(frontHeaderBeamGroup);

  const HEADER_BEAM_Y = 3.62;
  const HEADER_BEAM_Z = 1.92;
  const hbDark = [];
  const hbChrome = [];
  // Единая массивная силовая балка-фриз (x ∈ [-2.40, +4.80], z ∈ [1.75, 2.09]) — строго впереди всех пилонов!
  pushGeo(hbDark, createChamferedBoxGeometry(7.20, 0.46, 0.34, { corner: 0.08, edge: 0.022 }), 1.20, HEADER_BEAM_Y, HEADER_BEAM_Z, 0, 0, 0, 0x1e293b);
  // Верхний и нижний фрезерованные сатиновые карнизы балки
  pushGeo(hbChrome, createChamferedBoxGeometry(7.12, 0.048, 0.12, { corner: 0.014, edge: 0.008 }), 1.20, HEADER_BEAM_Y + 0.235, HEADER_BEAM_Z + 0.125);
  pushGeo(hbChrome, createChamferedBoxGeometry(7.12, 0.048, 0.12, { corner: 0.014, edge: 0.008 }), 1.20, HEADER_BEAM_Y - 0.235, HEADER_BEAM_Z + 0.125);

  // Консольные силовые кронштейны сзади балки к капителям передних пилонов и козырьку правого отсека (без левитации!)
  for (const bx of [-1.58, 1.58]) {
    pushGeo(hbDark, createChamferedBoxGeometry(0.42, 0.34, 0.50, { corner: 0.05, edge: 0.014 }), bx, HEADER_BEAM_Y + 0.02, HEADER_BEAM_Z - 0.36, 0, 0, 0, 0x26354d);
    pushGeo(hbChrome, createChamferedBoxGeometry(0.46, 0.05, 0.44, { corner: 0.012, edge: 0.006 }), bx, HEADER_BEAM_Y + 0.20, HEADER_BEAM_Z - 0.34);
  }
  pushGeo(hbDark, createChamferedBoxGeometry(0.40, 0.32, 0.56, { corner: 0.05, edge: 0.014 }), 4.54, HEADER_BEAM_Y - 0.08, HEADER_BEAM_Z - 0.38, 0, 0, 0, 0x26354d);

  // Утопленная фрезерованная канавка-ниша со скошенной рамкой под 3D-гравировку «ФИНАНСОВАЯ ГАРАНТИЯ»
  const TITLE_CX = 1.62;
  const TITLE_POCKET_W = 4.64;
  pushGeo(hbDark, createChamferedBoxGeometry(TITLE_POCKET_W + 0.14, 0.35, 0.05, { corner: 0.035, edge: 0.012 }), TITLE_CX, HEADER_BEAM_Y, HEADER_BEAM_Z + 0.155, 0, 0, 0, 0x273549);
  pushGeo(hbDark, createChamferedBoxGeometry(TITLE_POCKET_W, 0.285, 0.032, { corner: 0.02, edge: 0.006 }), TITLE_CX, HEADER_BEAM_Y, HEADER_BEAM_Z + 0.172, 0, 0, 0, 0x0d1526);
  pushGeo(hbChrome, createChamferedBoxGeometry(TITLE_POCKET_W + 0.08, 0.022, 0.04, { corner: 0.006, edge: 0.004 }), TITLE_CX, HEADER_BEAM_Y + 0.156, HEADER_BEAM_Z + 0.176);
  pushGeo(hbChrome, createChamferedBoxGeometry(TITLE_POCKET_W + 0.08, 0.022, 0.04, { corner: 0.006, edge: 0.004 }), TITLE_CX, HEADER_BEAM_Y - 0.156, HEADER_BEAM_Z + 0.176);

  // Левый консольный блок кнопки «← ВЕРНУТЬСЯ НАЗАД» (x = -1.52, полностью спереди и вне пилонов!)
  const BTN_CX = -1.52;
  pushGeo(hbDark, createChamferedBoxGeometry(1.60, 0.35, 0.08, { corner: 0.04, edge: 0.012 }), BTN_CX, HEADER_BEAM_Y, HEADER_BEAM_Z + 0.158, 0, 0, 0, 0x1b263b);
  pushGeo(hbChrome, createChamferedBoxGeometry(1.64, 0.034, 0.09, { corner: 0.01, edge: 0.005 }), BTN_CX, HEADER_BEAM_Y + 0.178, HEADER_BEAM_Z + 0.162);
  pushGeo(hbChrome, createChamferedBoxGeometry(1.64, 0.034, 0.09, { corner: 0.01, edge: 0.005 }), BTN_CX, HEADER_BEAM_Y - 0.178, HEADER_BEAM_Z + 0.162);

  const headerBeamDarkMesh = new THREE.Mesh(mergePreparedGeometries(hbDark), armorDarkMat);
  headerBeamDarkMesh.name = 'FinancialHeaderBeamDark';
  const headerBeamChromeMesh = new THREE.Mesh(mergePreparedGeometries(hbChrome), steelTrimMat);
  headerBeamChromeMesh.name = 'FinancialHeaderBeamChrome';

  // Физические объёмные 3D-буквы «ФИНАНСОВАЯ ГАРАНТИЯ» (экструзия с 45°-фаской и тёмной подсечкой — 1 draw call)
  const engravedLetterMat = new THREE.MeshStandardMaterial({
    color: 0xe6edf6,
    vertexColors: true,
    roughness: 0.25,
    metalness: 0.88,
    envMapIntensity: 1.45,
  });
  const engravedTitleGeo = buildSecudexEngraved3DTextGeo('ФИНАНСОВАЯ ГАРАНТИЯ', {
    charW: 0.178,
    charH: 0.212,
    depth: 0.038,
    letterGap: 0.038,
    spaceGap: 0.16,
  });
  const engravedTitleMesh = new THREE.Mesh(engravedTitleGeo, engravedLetterMat);
  engravedTitleMesh.name = 'FinancialBeamEngravedTitle3D';
  engravedTitleMesh.position.set(TITLE_CX, HEADER_BEAM_Y, HEADER_BEAM_Z + 0.184);

  // Интерактивная кнопка «← ВЕРНУТЬСЯ НАЗАД» слева на балке
  let beamReturnTex = null;
  let beamReturnCanvas = null;
  let beamReturnCtx = null;
  if (typeof document !== 'undefined') {
    beamReturnCanvas = document.createElement('canvas');
    beamReturnCanvas.width = 512;
    beamReturnCanvas.height = 128;
    beamReturnCtx = beamReturnCanvas.getContext('2d');
    beamReturnTex = new THREE.CanvasTexture(beamReturnCanvas);
    configureDynamicTexture(beamReturnTex, maxAnisotropy, true);
  }
  let beamBtnLastKey = '';
  function redrawBeamReturnButton(isHover, isPress) {
    const key = `${isHover ? 1 : 0}|${isPress ? 1 : 0}`;
    if (key === beamBtnLastKey || !beamReturnCtx || !beamReturnTex) return;
    beamBtnLastKey = key;
    const c = beamReturnCtx;
    const w = 512;
    const h = 128;
    c.save();
    c.clearRect(0, 0, w, h);
    const bg = c.createLinearGradient(0, 0, w, h);
    if (isPress) {
      bg.addColorStop(0, '#5b21b6');
      bg.addColorStop(1, '#312e81');
    } else if (isHover) {
      bg.addColorStop(0, '#3b2478');
      bg.addColorStop(1, '#1e3a5f');
    } else {
      bg.addColorStop(0, '#131d33');
      bg.addColorStop(1, '#1c1938');
    }
    c.fillStyle = bg;
    c.fillRect(6, 6, w - 12, h - 12);
    c.lineWidth = isHover ? 6 : 4;
    c.strokeStyle = isHover ? '#e9d5ff' : '#a78bfa';
    c.strokeRect(8, 8, w - 16, h - 16);

    c.fillStyle = '#ffffff';
    c.font = '800 32px "Segoe UI", Arial, sans-serif';
    c.textAlign = 'center';
    c.textBaseline = 'middle';
    c.fillText('← ВЕРНУТЬСЯ НАЗАД', w * 0.5, h * 0.5 + 2);
    c.restore();
    beamReturnTex.needsUpdate = true;
  }
  redrawBeamReturnButton(false, false);

  const beamReturnBtnMat = new THREE.MeshBasicMaterial({
    ...(beamReturnTex ? { map: beamReturnTex } : { color: 0x3b2478 }),
    transparent: true,
    opacity: 0.98,
    toneMapped: false,
  });
  const beamReturnBtnMesh = new THREE.Mesh(new THREE.PlaneGeometry(1.48, 0.29), beamReturnBtnMat);
  beamReturnBtnMesh.name = 'FinancialBeamReturnButton';
  beamReturnBtnMesh.position.set(BTN_CX, HEADER_BEAM_Y, HEADER_BEAM_Z + 0.205);
  beamReturnBtnMesh.userData.financialBeamBtn = 'return_guide';

  frontHeaderBeamGroup.add(
    headerBeamDarkMesh,
    headerBeamChromeMesh,
    engravedTitleMesh,
    beamReturnBtnMesh
  );

  // Raycaster для клика по кнопке «← ВЕРНУТЬСЯ НАЗАД» на левой части балки (0 аллокаций)
  const beamRaycaster = new THREE.Raycaster();
  const beamPointerNdc = new THREE.Vector2(-99, -99);
  const _beamHitTargets = [beamReturnBtnMesh];
  let beamBtnHovered = false;
  let beamBtnPressed = false;
  let beamBtnDownPos = null;
  let beamLockedControls = false;
  let beamPrevControlsEnabled = true;
  let beamOwnsCursor = false;
  let beamInteractiveEnabled = false;

  function releaseBeamControlsLock() {
    if (beamLockedControls && controls) {
      controls.enabled = beamPrevControlsEnabled;
    }
    beamLockedControls = false;
  }

  function isHitBeamReturn(ev) {
    if (!beamInteractiveEnabled || !frontHeaderBeamGroup.visible || !root.visible || !camera || !domElement) {
      return false;
    }
    const rect = domElement.getBoundingClientRect();
    if (rect.width <= 0 || rect.height <= 0) return false;
    beamPointerNdc.x = ((ev.clientX - rect.left) / rect.width) * 2 - 1;
    beamPointerNdc.y = -((ev.clientY - rect.top) / rect.height) * 2 + 1;
    beamRaycaster.setFromCamera(beamPointerNdc, camera);
    const hits = beamRaycaster.intersectObjects(_beamHitTargets, false);
    return hits.length > 0;
  }

  function setBeamHover(nextHov) {
    if (nextHov === beamBtnHovered) return;
    beamBtnHovered = nextHov;
    if (domElement) {
      if (beamBtnHovered) {
        domElement.style.cursor = 'pointer';
        beamOwnsCursor = true;
      } else if (beamOwnsCursor) {
        domElement.style.cursor = '';
        beamOwnsCursor = false;
      }
    }
    redrawBeamReturnButton(beamBtnHovered, beamBtnPressed);
  }

  function onBeamPointerMove(ev) {
    if (!beamInteractiveEnabled || !frontHeaderBeamGroup.visible || !root.visible) {
      if (beamBtnHovered) setBeamHover(false);
      return;
    }
    if (beamBtnDownPos && Math.hypot(ev.clientX - beamBtnDownPos.x, ev.clientY - beamBtnDownPos.y) > 10) {
      beamBtnPressed = false;
      beamBtnDownPos = null;
      releaseBeamControlsLock();
      redrawBeamReturnButton(beamBtnHovered, false);
      return;
    }
    setBeamHover(isHitBeamReturn(ev));
  }

  function onBeamPointerDown(ev) {
    if (ev.button !== undefined && ev.button !== 0) return;
    if (!isHitBeamReturn(ev)) return;
    beamBtnPressed = true;
    beamBtnDownPos = { x: ev.clientX, y: ev.clientY };
    setBeamHover(true);
    redrawBeamReturnButton(true, true);
    if (controls && !beamLockedControls) {
      beamPrevControlsEnabled = controls.enabled;
      controls.enabled = false;
      beamLockedControls = true;
    }
  }

  function onBeamPointerUp(ev) {
    const wasPressed = beamBtnPressed;
    const downPos = beamBtnDownPos;
    beamBtnPressed = false;
    beamBtnDownPos = null;
    releaseBeamControlsLock();
    redrawBeamReturnButton(beamBtnHovered, false);
    if (!wasPressed || !downPos) return;
    if (Math.hypot(ev.clientX - downPos.x, ev.clientY - downPos.y) > 10) return;
    if (!isHitBeamReturn(ev)) return;
    sfx?.playDataTransferSound?.(false);
    setBeamHover(false);
    onReturnToGuide?.();
  }

  function onBeamPointerCancel() {
    beamBtnPressed = false;
    beamBtnDownPos = null;
    releaseBeamControlsLock();
    setBeamHover(false);
  }

  if (domElement && typeof domElement.addEventListener === 'function') {
    domElement.addEventListener('pointermove', onBeamPointerMove, { passive: true });
    domElement.addEventListener('pointerdown', onBeamPointerDown, { capture: true });
    window.addEventListener('pointerup', onBeamPointerUp);
    window.addEventListener('pointercancel', onBeamPointerCancel);
  }

  // =========================================================================
  // 7.6 БОКОВАЯ МЕХАНИЧЕСКАЯ КОНСОЛЬ С ПЛАТИНОВЫМ ОТЧЁТОМ SECUDEX:
  // Жёстко закреплена на правом крыле широкой кабины лифта (никакого парения!).
  // Многослойный индустриальный металлический фолиант (НЕ бумага, без надписей),
  // честная холодная шлифованная платина + выключенный объёмный щит «S» в нише!
  // =========================================================================
  const sideReportPlatformGroup = new THREE.Group();
  sideReportPlatformGroup.name = 'FinancialSidePlatinumReportPlatform';
  sideReportPlatformGroup.visible = false;
  root.add(sideReportPlatformGroup);

  const srBase = [];
  const srPlatinum = [];
  const srChrome = [];

  // Механический опорный кронштейн-колыбель с рёбрами жёсткости, пристыкованный к палубе крыла (y = -0.76)
  pushGeo(srBase, createChamferedBoxGeometry(1.16, 0.08, 0.88, { corner: 0.10, edge: 0.015 }), 0, -0.735, -0.04, 0, 0, 0, 0x223047);
  pushGeo(srChrome, createChamferedBoxGeometry(1.20, 0.024, 0.92, { corner: 0.10, edge: 0.006 }), 0, -0.768, -0.04);
  // Левый силовой кронштейн-переходник к центральной секции кабины + двойные вертикальные стойки фиксатора
  pushGeo(srBase, createChamferedBoxGeometry(0.56, 0.10, 0.44, { corner: 0.03, edge: 0.01 }), -0.76, -0.73, -0.06, 0, 0, 0, 0x1d293e);
  for (const sx of [-0.26, 0.26]) {
    pushGeo(srBase, createChamferedBoxGeometry(0.11, 0.22, 0.18, { corner: 0.02, edge: 0.008 }), sx, -0.60, -0.06, 0, 0, 0, 0x2f4059);
    pushGeo(srChrome, createChamferedBoxGeometry(0.14, 0.05, 0.24, { corner: 0.015, edge: 0.006 }), sx, -0.49, -0.04);
  }
  pushGeo(srBase, createChamferedBoxGeometry(0.92, 0.08, 0.24, { corner: 0.02, edge: 0.008 }), 0, -0.46, -0.02, LECTERN_TILT_X, 0, 0, 0x26354d);

  // Многослойный индустриальный платиново-серебряный фолиант «Анализ договора SECUDEX» (НЕ бумага, БЕЗ надписей!)
  // 1) Основной ступенчатый скошенный металлический корпус с фасками
  pushGeo(srPlatinum, createChamferedBoxGeometry(1.06, 1.48, 0.125, { corner: 0.07, edge: 0.020 }), 0, 0.24, -0.02, LECTERN_TILT_X, 0, 0);
  // 2) Задняя бронированная тыльная плита-основание
  pushGeo(srBase, createChamferedBoxGeometry(1.00, 1.42, 0.045, { corner: 0.05, edge: 0.010 }), 0, 0.24, -0.075, LECTERN_TILT_X, 0, 0, 0x1d293e);
  // 3) Периметральная фрезерованная рамка вокруг утопленной центральной панели
  pushGeo(srChrome, createChamferedBoxGeometry(0.96, 0.052, 0.04, { corner: 0.012, edge: 0.006 }), 0.02, 0.92, 0.095, LECTERN_TILT_X, 0, 0);
  pushGeo(srChrome, createChamferedBoxGeometry(0.96, 0.052, 0.04, { corner: 0.012, edge: 0.006 }), 0.02, -0.44, -0.01, LECTERN_TILT_X, 0, 0);
  pushGeo(srChrome, createChamferedBoxGeometry(0.052, 1.38, 0.04, { corner: 0.012, edge: 0.006 }), 0.48, 0.24, 0.042, LECTERN_TILT_X, 0, 0);
  pushGeo(srChrome, createChamferedBoxGeometry(0.052, 1.38, 0.04, { corner: 0.012, edge: 0.006 }), -0.44, 0.24, 0.042, LECTERN_TILT_X, 0, 0);
  // 4) Утопленная центральная платиновая панель-ниша под выключенный тёмно-титановый щит «S»
  //    (шлифованное светлое серебро-платина для чёткого контраста за тёмным щитом!)
  pushGeo(srPlatinum, createChamferedBoxGeometry(0.84, 1.24, 0.022, { corner: 0.04, edge: 0.008 }), 0.02, 0.24, 0.042, LECTERN_TILT_X, 0, 0);
  // 5) 4 угловые титановые защёлки-фиксаторы фолианта
  for (const cx of [-0.46, 0.50]) {
    for (const cy of [-0.44, 0.92]) {
      const cz = 0.042 + (cy - 0.24) * Math.sin(-LECTERN_TILT_X);
      pushGeo(srBase, createChamferedBoxGeometry(0.11, 0.11, 0.055, { corner: 0.018, edge: 0.006 }), cx, cy, cz, LECTERN_TILT_X, 0, 0, 0x1e293b);
      pushGeo(srChrome, createChamferedBoxGeometry(0.055, 0.055, 0.068, { corner: 0.008, edge: 0.004 }), cx, cy, cz + 0.006, LECTERN_TILT_X, 0, 0);
    }
  }
  // 6) Шарнирный корешок слева с 6 микро-рёбрами жёсткости
  pushGeo(srBase, createChamferedBoxGeometry(0.09, 1.50, 0.16, { corner: 0.022, edge: 0.008 }), -0.535, 0.24, -0.02, LECTERN_TILT_X, 0, 0, 0x26344a);
  for (let rk = 0; rk < 6; rk++) {
    const ry = -0.32 + rk * 0.22;
    const rz = -0.02 + (ry - 0.24) * Math.sin(-LECTERN_TILT_X);
    pushGeo(srChrome, createChamferedBoxGeometry(0.11, 0.045, 0.18, { corner: 0.01, edge: 0.005 }), -0.535, ry, rz, LECTERN_TILT_X, 0, 0);
  }

  // Честная холодная шлифованная платина/серебро на PBR-картах Normal GL + Roughness Poly Haven (без сиреневой засветки!)
  const platinumReportMat = new THREE.MeshStandardMaterial({
    color: 0xe4ecf5,
    roughness: polyMetalRoughTex ? 0.44 : 0.26,
    metalness: 0.89,
    ...(polyMetalNormTex
      ? { normalMap: polyMetalNormTex, normalScale: new THREE.Vector2(0.20, 0.20) }
      : (metalNormalTex ? { normalMap: metalNormalTex, normalScale: new THREE.Vector2(0.12, 0.12) } : {})),
    ...(polyMetalRoughTex ? { roughnessMap: polyMetalRoughTex } : (metalTex ? { roughnessMap: metalTex } : {})),
    envMapIntensity: 1.30,
  });

  // Выключенный объёмный металлический щит «S» SECUDEX в нише платинового отчёта (1 сшитый draw call!):
  // холодный матовый тёмный титан (корпус 0x243042 + эмблема 0x526176), emissiveIntensity = 0 (строго выключен!)
  const unlitReportShieldMat = new THREE.MeshStandardMaterial({
    color: 0xffffff,
    vertexColors: true,
    emissive: new THREE.Color(0x000000),
    emissiveIntensity: 0,
    roughness: 0.34,
    metalness: 0.86,
    envMapIntensity: 1.12,
  });
  const unlitShieldParts = [];
  const _idMat = new THREE.Matrix4();
  unlitShieldParts.push(prepareGeometry(shieldHousingGeo.clone(), _idMat, 0x243042));
  unlitShieldParts.push(prepareGeometry(shieldEmblemGeo.clone(), _idMat, 0x526176));
  const reportShieldMesh = new THREE.Mesh(mergePreparedGeometries(unlitShieldParts), unlitReportShieldMat);
  reportShieldMesh.name = 'FinancialPlatinumReportUnlitShieldMesh';

  const reportShieldGroup = new THREE.Group();
  reportShieldGroup.name = 'FinancialPlatinumReportUnlitShield';
  reportShieldGroup.position.set(0.02, 0.32, 0.078);
  reportShieldGroup.rotation.x = LECTERN_TILT_X;
  reportShieldGroup.scale.setScalar(0.55);
  reportShieldGroup.add(reportShieldMesh);

  // 4 физических оптических индикатора фиксации рисков внизу лицевой панели платинового отчёта (без надписей):
  // рама индикаторов сшита прямо в srBase/srChrome (-2 draw calls), а 4 слота отрисовываются одним InstancedMesh (-3 draw calls)!
  // Слоты 1–3 последовательно загораются чистым цианом на этажах 1–3, а 4-й слот остаётся неактивным (слепая зона).
  const reportIndicatorsGroup = new THREE.Group();
  reportIndicatorsGroup.name = 'FinancialPlatinumReportRiskIndicators';
  reportIndicatorsGroup.position.set(0.02, 0.24, 0.056);
  reportIndicatorsGroup.rotation.x = LECTERN_TILT_X;

  const cosRepTilt = Math.cos(LECTERN_TILT_X);
  const sinRepTilt = Math.sin(LECTERN_TILT_X);
  const pushOnReportFace = (bucket, geo, lx, ly, lz, vColor = null) => {
    const wx = 0.02 + lx;
    const wy = 0.24 + ly * cosRepTilt - lz * sinRepTilt;
    const wz = 0.056 + ly * sinRepTilt + lz * cosRepTilt;
    pushGeo(bucket, geo, wx, wy, wz, LECTERN_TILT_X, 0, 0, vColor);
  };
  pushOnReportFace(srBase, createChamferedBoxGeometry(0.76, 0.115, 0.028, { corner: 0.018, edge: 0.006 }), 0, -0.495, 0, 0x182334);
  pushOnReportFace(srChrome, createChamferedBoxGeometry(0.78, 0.016, 0.032, { corner: 0.004, edge: 0.003 }), 0, -0.432, 0.002);
  pushOnReportFace(srChrome, createChamferedBoxGeometry(0.78, 0.016, 0.032, { corner: 0.004, edge: 0.003 }), 0, -0.558, 0.002);
  for (const dx of [-0.185, 0, 0.185]) {
    pushOnReportFace(srChrome, new THREE.BoxGeometry(0.014, 0.095, 0.030), dx, -0.495, 0.003);
  }

  const indSlotGeo = new THREE.BoxGeometry(0.145, 0.058, 0.018);
  const indSlotInstMat = new THREE.MeshBasicMaterial({
    color: 0xffffff,
    transparent: true,
    opacity: 0.94,
    toneMapped: false,
  });
  const reportIndicatorsInstMesh = new THREE.InstancedMesh(indSlotGeo, indSlotInstMat, 4);
  reportIndicatorsInstMesh.name = 'FinancialReportRiskIndicatorsInstanced';
  const IND_SLOT_XS = [-0.278, -0.093, 0.093, 0.278];
  const reportRiskIndicators = [];
  const _indInitColor = new THREE.Color(0x1b273a);
  for (let i = 0; i < 4; i++) {
    _m.makeTranslation(IND_SLOT_XS[i], -0.495, 0.013);
    reportIndicatorsInstMesh.setMatrixAt(i, _m);
    reportIndicatorsInstMesh.setColorAt(i, _indInitColor);
    reportRiskIndicators.push({ index: i, color: _indInitColor.clone() });
  }
  reportIndicatorsInstMesh.instanceMatrix.needsUpdate = true;
  if (reportIndicatorsInstMesh.instanceColor) {
    reportIndicatorsInstMesh.instanceColor.needsUpdate = true;
  }
  reportIndicatorsGroup.add(reportIndicatorsInstMesh);

  // Оптический приёмный порт на левом торце отчёта (откликается при фиксации рисков 1–3)
  const reportReceiveMat = new THREE.MeshBasicMaterial({
    color: 0x38bdf8,
    transparent: true,
    opacity: 0,
    blending: THREE.AdditiveBlending,
    depthWrite: false,
    toneMapped: false,
  });
  const reportReceiveStrip = new THREE.Mesh(new THREE.BoxGeometry(0.032, 1.26, 0.042), reportReceiveMat);
  reportReceiveStrip.position.set(-0.50, 0.24, 0.068);
  reportReceiveStrip.rotation.x = LECTERN_TILT_X;

  const reportDeckShadow = makeContactShadowPlane(1.42, 1.08, 0, -0.755, -0.04, 'FinancialReportConsoleContactShadow');
  sideReportPlatformGroup.add(
    new THREE.Mesh(mergePreparedGeometries(srBase), armorDarkMat),
    new THREE.Mesh(mergePreparedGeometries(srPlatinum), platinumReportMat),
    new THREE.Mesh(mergePreparedGeometries(srChrome), steelTrimMat),
    reportShieldGroup,
    reportIndicatorsGroup,
    reportReceiveStrip,
    reportDeckShadow
  );

  // Многослойный импульс/поток переноса риска от договора к приёмному торцу платинового отчёта (только риски 0, 1, 2!)
  const riskTransferBeamMesh = new THREE.Group();
  riskTransferBeamMesh.name = 'FinancialRiskToReportTransferBeam';
  riskTransferBeamMesh.visible = false;
  const riskTransferCoreMat = new THREE.MeshBasicMaterial({
    color: 0xe0f2fe,
    transparent: true,
    opacity: 0,
    blending: THREE.AdditiveBlending,
    depthWrite: false,
    toneMapped: false,
  });
  const riskTransferBeamMat = new THREE.MeshBasicMaterial({
    color: 0x38bdf8,
    transparent: true,
    opacity: 0,
    blending: THREE.AdditiveBlending,
    depthWrite: false,
    toneMapped: false,
  });
  const riskTransferPacketMat = new THREE.MeshBasicMaterial({
    color: 0x7dd3fc,
    transparent: true,
    opacity: 0,
    blending: THREE.AdditiveBlending,
    depthWrite: false,
    toneMapped: false,
  });
  const transferCoreBar = new THREE.Mesh(new THREE.BoxGeometry(0.96, 0.014, 0.014), riskTransferCoreMat);
  const transferSheathBar = new THREE.Mesh(new THREE.BoxGeometry(0.96, 0.048, 0.022), riskTransferBeamMat);
  const transferPackets = [];
  const packetGeo = new THREE.BoxGeometry(0.14, 0.036, 0.030);
  for (let pk = 0; pk < 3; pk++) {
    const pMesh = new THREE.Mesh(packetGeo, riskTransferPacketMat);
    riskTransferBeamMesh.add(pMesh);
    transferPackets.push(pMesh);
  }
  riskTransferBeamMesh.add(transferSheathBar, transferCoreBar);
  root.add(riskTransferBeamMesh);

  // =========================================================================
  // 7.7 ВЫСОКАЯ ШАХТА ЛИФТА СКВОЗЬ 4 ЗАМКНУТЫЕ РЕАЛИСТИЧНЫЕ СРЕДЫ + ГЕРМЕТИЧНЫЙ БРОНЕШЛЮЗ:
  // - Направляющие рельсы вынесены наружу и вглубь (x = ±2.65, z ≤ -0.45) — 0 перекрытий кадра!
  // - Каждая камера архитектурно замкнута сзади и с боков (0 пустого космоса позади!).
  // - В кадре одновременно видимы не более 2 ближайших камер (culling по высоте лифта).
  // =========================================================================
  const tallLiftShaftGroup = new THREE.Group();
  tallLiftShaftGroup.name = 'FinancialTall4FloorLiftShaft';
  tallLiftShaftGroup.visible = false;
  root.add(tallLiftShaftGroup);

  const TALL_RAIL_POS = [
    [-2.65, -0.45],
    [2.65, -0.45],
    [-2.65, -1.85],
    [2.65, -1.85],
  ];
  const tallRailsParts = [];
  const tallRailsDarkParts = [];
  const TALL_RAIL_H = FINANCIAL_LIFT_TOP_Y + 0.8;
  const TALL_RAIL_CY = 4.2 + TALL_RAIL_H * 0.5;
  for (const [rx, rz] of TALL_RAIL_POS) {
    pushGeo(tallRailsParts, createChamferedBoxGeometry(0.14, TALL_RAIL_H, 0.14, { corner: 0.02, edge: 0.008 }), rx, TALL_RAIL_CY, rz);
    pushGeo(tallRailsDarkParts, new THREE.BoxGeometry(0.20, TALL_RAIL_H, 0.08), rx + Math.sign(rx) * 0.08, TALL_RAIL_CY, rz, 0, 0, 0, 0x1b2638);
  }
  const tallRailsMesh = new THREE.Mesh(mergePreparedGeometries(tallRailsParts), steelTrimMat);
  tallRailsMesh.name = 'FinancialTallShaftRails';
  const tallRailsSpineMesh = new THREE.Mesh(mergePreparedGeometries(tallRailsDarkParts), armorDarkMat);
  tallRailsSpineMesh.name = 'FinancialTallShaftRailSpines';
  tallLiftShaftGroup.add(tallRailsMesh, tallRailsSpineMesh);

  // Общее дымчатое архитектурное стекло для камер 1 и 2
  const chamberGlassMat = new THREE.MeshStandardMaterial({
    color: 0x1d2d40,
    roughness: 0.16,
    metalness: 0.25,
    transparent: true,
    opacity: 0.58,
    envMapIntensity: 1.4,
  });

  // -------------------------------------------------------------------------
  // СРЕДА 1 (FINANCIAL_SHAFT_TIER_CENTERS[0]) — «Оптическая крио-камера сканирования» (холодный титан + стекло + ледяной циан)
  // Замкнутая сзади и по бокам бронекамера с горизонтальными ламелями и 4 оптическими головками по бокам!
  // -------------------------------------------------------------------------
  const [TIER1_Y, TIER2_Y, TIER3_Y, TIER4_Y] = FINANCIAL_SHAFT_TIER_CENTERS;
  const tier1Group = new THREE.Group();
  tier1Group.name = 'FinancialShaftEnvTier1_CyanOptics';
  tier1Group.position.set(0.40, TIER1_Y, 0);
  const t1Dark = [];
  const t1Chrome = [];
  const t1Glass = [];
  const t1Glow = [];

  // Задняя глухая крио-бронестена (z = -2.45) + горизонтальные ребристые ламели охлаждения
  pushGeo(t1Dark, createChamferedBoxGeometry(7.60, 6.20, 0.34, { corner: 0.06, edge: 0.018 }), 0, 0, -2.55, 0, 0, 0, 0x152236);
  for (let ly = -2.35; ly <= 2.35; ly += 0.58) {
    pushGeo(t1Dark, createChamferedBoxGeometry(6.80, 0.14, 0.18, { corner: 0.02, edge: 0.008 }), 0, ly, -2.30, 0.18, 0, 0, 0x1e324d);
    pushGeo(t1Chrome, new THREE.BoxGeometry(6.40, 0.026, 0.04), 0, ly + 0.06, -2.21);
  }
  // Скошенные боковые бронестены (замыкают камеру слева и справа от z = -2.45 до z = +1.45)
  for (const sx of [-1, 1]) {
    pushGeo(t1Dark, createChamferedBoxGeometry(0.36, 6.20, 4.10, { corner: 0.06, edge: 0.018 }), sx * 3.72, 0, -0.55, 0, sx * 0.06, 0, 0x182840);
    // Стеклянные крио-окна и рёбра жёсткости на боковых стенах
    pushGeo(t1Glass, new THREE.BoxGeometry(0.06, 4.40, 2.40), sx * 3.50, 0, -0.70);
    for (const bz of [-1.85, -0.75, 0.45]) {
      pushGeo(t1Dark, createChamferedBoxGeometry(0.24, 5.90, 0.24, { corner: 0.03, edge: 0.01 }), sx * 3.45, 0, bz, 0, 0, 0, 0x243a58);
      pushGeo(t1Chrome, new THREE.BoxGeometry(0.06, 5.60, 0.08), sx * 3.32, 0, bz);
    }
    // 2 артикулированные оптические головки-линзы на боковых кронштейнах (сверху и снизу)
    for (const oy of [-0.95, 0.95]) {
      pushGeo(t1Dark, createChamferedBoxGeometry(0.55, 0.22, 0.22, { corner: 0.03, edge: 0.008 }), sx * 3.12, oy, -0.15, 0, 0, -sx * 0.12, 0x2a4160);
      pushGeo(t1Chrome, new THREE.CylinderGeometry(0.14, 0.18, 0.34, 12), sx * 2.82, oy, -0.05, 0, 0, sx * Math.PI * 0.5);
      pushGeo(t1Glow, new THREE.CylinderGeometry(0.09, 0.09, 0.06, 12), sx * 2.64, oy, -0.05, 0, 0, sx * Math.PI * 0.5);
    }
    // Вертикальные световые каналы ледяного циана в углах задней стены
    pushGeo(t1Glow, new THREE.BoxGeometry(0.045, 5.20, 0.045), sx * 3.22, 0, -2.26);
  }
  // Верхний и нижний обрамляющие пояса камеры (только по задней и боковым сторонам!)
  for (const sy of [-2.92, 2.92]) {
    pushGeo(t1Dark, createChamferedBoxGeometry(7.60, 0.28, 3.80, { corner: 0.06, edge: 0.016 }), 0, sy, -0.70, 0, 0, 0, 0x131f31);
    pushGeo(t1Glow, new THREE.BoxGeometry(6.60, 0.032, 0.032), 0, sy - Math.sign(sy) * 0.16, -2.24);
  }

  const tier1GlowMat = new THREE.MeshBasicMaterial({ color: 0x38bdf8, transparent: true, opacity: 0.84, toneMapped: false });
  tier1Group.add(
    new THREE.Mesh(mergePreparedGeometries(t1Dark), armorDarkMat),
    new THREE.Mesh(mergePreparedGeometries(t1Chrome), steelTrimMat),
    new THREE.Mesh(mergePreparedGeometries(t1Glass), chamberGlassMat),
    new THREE.Mesh(mergePreparedGeometries(t1Glow), tier1GlowMat)
  );
  tallLiftShaftGroup.add(tier1Group);

  // -------------------------------------------------------------------------
  // СРЕДА 2 (FINANCIAL_SHAFT_TIER_CENTERS[1]) — «Палата правовой архитектуры» (тёплый графит + сатиновая латунь/бронза + дымчатое стекло)
  // Многоярусная полукруглая кессонная галерея строго сзади и по бокам (z ≤ 0.85, 0 перекрытий перед камерой!)
  // -------------------------------------------------------------------------
  const tier2Group = new THREE.Group();
  tier2Group.name = 'FinancialShaftEnvTier2_AmberGyro';
  tier2Group.position.set(0.40, TIER2_Y, 0);
  const t2Dark = [];
  const t2Brass = [];
  const t2Glass = [];
  const t2Glow = [];
  const t2AmberMat = new THREE.MeshStandardMaterial({
    color: 0xc99a52,
    roughness: 0.30,
    metalness: 0.84,
    ...(metalNormalTex ? { normalMap: metalNormalTex, normalScale: new THREE.Vector2(0.10, 0.10) } : {}),
    envMapIntensity: 1.45,
  });
  const t2GlowMat = new THREE.MeshBasicMaterial({ color: 0xfbbf24, transparent: true, opacity: 0.72, toneMapped: false });

  // Полукруглая 7-секционная кессонная задняя галерея (углы от -0.42π до +0.42π в -Z)
  const GALLERY_BAYS = 7;
  const GALLERY_R = 3.85;
  for (let b = 0; b < GALLERY_BAYS; b++) {
    const frac = b / (GALLERY_BAYS - 1);
    const ang = -Math.PI * 0.44 + frac * Math.PI * 0.88; // 0 = строго назад (-Z)
    const bx = Math.sin(ang) * GALLERY_R;
    const bz = -Math.cos(ang) * GALLERY_R + 0.95;
    // Глухая кессонная секция стены из тёплого графита
    pushGeo(t2Dark, createChamferedBoxGeometry(1.78, 6.20, 0.32, { corner: 0.04, edge: 0.014 }), bx, 0, bz, 0, -ang, 0, 0x222630);
    // Врезное дымчатое стекло в центральной нише секции
    pushGeo(t2Glass, new THREE.BoxGeometry(1.12, 4.20, 0.06), Math.sin(ang) * (GALLERY_R - 0.16), 0, -Math.cos(ang) * (GALLERY_R - 0.16) + 0.95, 0, -ang, 0);
    // Пилястра с сатиновой латунной капителью, базой и фрезерованным стволом на стыках секций
    const px = Math.sin(ang) * (GALLERY_R - 0.24);
    const pz = -Math.cos(ang) * (GALLERY_R - 0.24) + 0.95;
    pushGeo(t2Dark, createChamferedBoxGeometry(0.26, 5.80, 0.26, { corner: 0.03, edge: 0.01 }), px, 0, pz, 0, -ang, 0, 0x2e323e);
    pushGeo(t2Brass, createChamferedBoxGeometry(0.36, 0.22, 0.36, { corner: 0.04, edge: 0.01 }), px, 2.55, pz, 0, -ang, 0);
    pushGeo(t2Brass, createChamferedBoxGeometry(0.36, 0.22, 0.36, { corner: 0.04, edge: 0.01 }), px, -2.55, pz, 0, -ang, 0);
    pushGeo(t2Brass, new THREE.BoxGeometry(0.06, 4.80, 0.06), Math.sin(ang) * (GALLERY_R - 0.37), 0, -Math.cos(ang) * (GALLERY_R - 0.37) + 0.95, 0, -ang, 0);
    pushGeo(t2Glow, new THREE.BoxGeometry(0.032, 4.10, 0.032), Math.sin(ang) * (GALLERY_R - 0.19), 0, -Math.cos(ang) * (GALLERY_R - 0.19) + 0.95, 0, -ang, 0);
  }
  // Верхний и нижний полукруглые латунные карнизы-резонаторы (дуги Math.PI — строго позади, никогда не пересекают передний план!)
  for (const sy of [-2.82, 2.82]) {
    pushGeo(t2Dark, createChamferedBoxGeometry(7.60, 0.30, 3.80, { corner: 0.06, edge: 0.016 }), 0, sy, -0.85, 0, 0, 0, 0x1b1e28);
    pushGeo(t2Brass, new THREE.TorusGeometry(3.45, 0.075, 8, seg(28, 18), Math.PI), 0, sy - Math.sign(sy) * 0.22, 0.95, Math.PI * 0.5, 0, Math.PI);
  }
  // Задняя декоративная сатиновая латунная арка-резонатор (строго на z = -2.25 за лифтом!)
  const tier2OuterRing = new THREE.Mesh(new THREE.TorusGeometry(2.15, 0.065, 8, seg(32, 20)), t2AmberMat);
  tier2OuterRing.position.set(0, 0, -2.35);
  const tier2InnerRing = new THREE.Mesh(new THREE.TorusGeometry(1.78, 0.026, 8, seg(32, 20)), t2GlowMat);
  tier2InnerRing.position.set(0, 0, -2.28);

  tier2Group.add(
    new THREE.Mesh(mergePreparedGeometries(t2Dark), armorDarkMat),
    new THREE.Mesh(mergePreparedGeometries(t2Brass), t2AmberMat),
    new THREE.Mesh(mergePreparedGeometries(t2Glass), chamberGlassMat),
    new THREE.Mesh(mergePreparedGeometries(t2Glow), t2GlowMat),
    tier2OuterRing,
    tier2InnerRing
  );
  tallLiftShaftGroup.add(tier2Group);

  // -------------------------------------------------------------------------
  // СРЕДА 3 (FINANCIAL_SHAFT_TIER_CENTERS[2]) — «Квантовый отсек синтеза отчёта» (глубокий обсидиан + хром + УФ-световоды)
  // Восьмиугольный ребристый свод с вертикальными серверными радиаторами-лезвиями (строго z ≤ 1.0!)
  // -------------------------------------------------------------------------
  const tier3Group = new THREE.Group();
  tier3Group.name = 'FinancialShaftEnvTier3_UltravioletSynthesis';
  tier3Group.position.set(0.40, TIER3_Y, 0);
  const t3Dark = [];
  const t3Chrome = [];
  const t3Violet = [];
  const t3GlowMat = new THREE.MeshBasicMaterial({ color: 0xa855f7, transparent: true, opacity: 0.84, toneMapped: false });

  // Глухая обсидиановая задняя стена + две 45° угловые панели + боковые стены (восьмиугольный полусвод)
  pushGeo(t3Dark, createChamferedBoxGeometry(5.20, 6.20, 0.34, { corner: 0.06, edge: 0.018 }), 0, 0, -2.70, 0, 0, 0, 0x131122);
  for (const sx of [-1, 1]) {
    pushGeo(t3Dark, createChamferedBoxGeometry(2.40, 6.20, 0.34, { corner: 0.06, edge: 0.018 }), sx * 3.10, 0, -1.92, 0, -sx * Math.PI * 0.25, 0, 0x18142c);
    pushGeo(t3Dark, createChamferedBoxGeometry(0.36, 6.20, 3.00, { corner: 0.06, edge: 0.018 }), sx * 3.85, 0, 0.10, 0, 0, 0, 0x141225);
  }
  // Вертикальные серверные радиаторы-лезвия вдоль задней стены
  for (let bx = -2.10; bx <= 2.10; bx += 0.42) {
    pushGeo(t3Dark, createChamferedBoxGeometry(0.14, 5.10, 0.36, { corner: 0.02, edge: 0.008 }), bx, 0, -2.38, 0, 0, 0, 0x20193a);
    pushGeo(t3Chrome, new THREE.BoxGeometry(0.036, 4.90, 0.06), bx, 0, -2.18);
  }
  // 3 ступенчатые портальные ребристые арки (только задняя + боковые стойки, без переднего перекрытия!)
  for (const az of [-2.05, -0.85, 0.35]) {
    for (const sx of [-1, 1]) {
      const ax = az < -1.5 ? sx * 2.95 : sx * 3.55;
      pushGeo(t3Dark, createChamferedBoxGeometry(0.28, 5.90, 0.28, { corner: 0.04, edge: 0.012 }), ax, 0, az, 0, 0, 0, 0x1e1936);
      pushGeo(t3Chrome, new THREE.BoxGeometry(0.06, 5.60, 0.10), ax - sx * 0.14, 0, az);
      pushGeo(t3Violet, new THREE.BoxGeometry(0.032, 5.20, 0.032), ax - sx * 0.17, 0, az + 0.08);
    }
    // Верхняя перемычка портальной арки над лифтом
    pushGeo(t3Dark, createChamferedBoxGeometry(7.20, 0.26, 0.28, { corner: 0.04, edge: 0.012 }), 0, 2.86, az, 0, 0, 0, 0x1b1631);
    pushGeo(t3Violet, new THREE.BoxGeometry(6.40, 0.032, 0.032), 0, 2.72, az + 0.12);
  }
  // Нижняя плита основания камеры
  pushGeo(t3Dark, createChamferedBoxGeometry(7.60, 0.28, 3.80, { corner: 0.06, edge: 0.016 }), 0, -2.92, -0.80, 0, 0, 0, 0x110e1f);
  // Ультрафиолетовые вертикальные световоды на угловых панелях
  for (const sx of [-1, 1]) {
    pushGeo(t3Violet, new THREE.BoxGeometry(0.042, 4.90, 0.042), sx * 2.55, 0, -2.20);
  }

  tier3Group.add(
    new THREE.Mesh(mergePreparedGeometries(t3Dark), armorDarkMat),
    new THREE.Mesh(mergePreparedGeometries(t3Chrome), steelTrimMat),
    new THREE.Mesh(mergePreparedGeometries(t3Violet), t3GlowMat)
  );
  tallLiftShaftGroup.add(tier3Group);

  // -------------------------------------------------------------------------
  // СРЕДА 4 (FINANCIAL_SHAFT_TIER_CENTERS[3]) — «Герметичный бронешлюз слепой зоны»
  // Тёмная бронесталь + багровые индустриальные маяки + ПОЛНОСТЬЮ ЗАМКНУТАЯ ЗАДНЯЯ КАМЕРА (0 дыр в космос!)
  // + массивные многослойные раздвижные бронестворки!
  // -------------------------------------------------------------------------
  const tier4Group = new THREE.Group();
  tier4Group.name = 'FinancialShaftEnvTier4_CrimsonBlindSpot';
  tier4Group.position.set(0, TIER4_Y, 0);
  const t4Dark = [];
  const t4Chrome = [];
  const t4Crimson = [];
  const t4CrimsonMat = new THREE.MeshBasicMaterial({ color: 0xe11d48, transparent: true, opacity: 0.82, toneMapped: false });

  // 1) Полностью герметичный глубокий задний отсек-шлюз (z ∈ [-3.80, -0.95], куда уезжает договор!)
  // Задняя глухая бронестена шлюза (закрывает весь проём без щелей в звёздное небо!)
  pushGeo(t4Dark, createChamferedBoxGeometry(8.20, 6.20, 0.36, { corner: 0.06, edge: 0.018 }), 0.35, 0.15, -3.75, 0, 0, 0, 0x120f1a);
  for (let ry = -1.60; ry <= 1.90; ry += 0.70) {
    pushGeo(t4Dark, createChamferedBoxGeometry(4.40, 0.14, 0.16, { corner: 0.02, edge: 0.008 }), 0, ry, -3.52, 0, 0, 0, 0x1b1626);
  }
  // Боковые стены задней камеры + внешние скошенные стены приёмной камеры 4-го этажа
  for (const sx of [-1, 1]) {
    const wallX = sx < 0 ? -3.45 : 4.15;
    pushGeo(t4Dark, createChamferedBoxGeometry(0.38, 6.20, 5.20, { corner: 0.06, edge: 0.018 }), wallX, 0.15, -1.25, 0, 0, 0, 0x15111f);
    // Внутренние стенки самого приёмного тоннеля шлюза (x = ±2.05)
    pushGeo(t4Dark, createChamferedBoxGeometry(0.42, 4.40, 2.90, { corner: 0.05, edge: 0.014 }), sx * 2.08, 0.08, -2.35, 0, 0, 0, 0x1a1424);
  }
  // Потолок и пол герметичной камеры (сплошные плиты от z = -3.8 до z = +1.3)
  pushGeo(t4Dark, createChamferedBoxGeometry(8.20, 0.36, 5.10, { corner: 0.06, edge: 0.018 }), 0.35, 2.95, -1.25, 0, 0, 0, 0x110e18);
  pushGeo(t4Dark, createChamferedBoxGeometry(8.20, 0.34, 5.10, { corner: 0.06, edge: 0.018 }), 0.35, -2.45, -1.25, 0, 0, 0, 0x110e18);

  // 2) Массивная портальная рама шлюза на плоскости z = -0.95 с силовыми скосами и рёбрами жёсткости
  pushGeo(t4Dark, createChamferedBoxGeometry(7.80, 1.05, 0.85, { corner: 0.08, edge: 0.022 }), 0.35, 2.28, -1.15, 0, 0, 0, 0x1c1727);
  pushGeo(t4Dark, createChamferedBoxGeometry(7.80, 0.72, 0.85, { corner: 0.08, edge: 0.022 }), 0.35, -2.02, -1.15, 0, 0, 0, 0x1c1727);
  // Левое и правое массивные глухие крылья переборки вокруг шлюзового проёма (полностью закрывают фон по X!)
  pushGeo(t4Dark, createChamferedBoxGeometry(1.75, 4.20, 0.82, { corner: 0.06, edge: 0.020 }), -2.62, 0.12, -1.15, 0, 0, 0, 0x1b1526);
  pushGeo(t4Dark, createChamferedBoxGeometry(2.45, 4.20, 0.82, { corner: 0.06, edge: 0.020 }), 2.96, 0.12, -1.15, 0, 0, 0, 0x1b1526);
  // Стальные направляющие полозья бронестворок над и под проёмом
  pushGeo(t4Chrome, createChamferedBoxGeometry(4.20, 0.12, 0.30, { corner: 0.02, edge: 0.008 }), 0, 1.82, -0.82);
  pushGeo(t4Chrome, createChamferedBoxGeometry(4.20, 0.12, 0.30, { corner: 0.02, edge: 0.008 }), 0, -1.68, -0.82);
  // Багровые индустриальные маяки-предупреждения слепой зоны по периметру портала и на боковых стенах
  for (const sx of [-1, 1]) {
    pushGeo(t4Crimson, new THREE.BoxGeometry(0.055, 3.35, 0.055), sx * 1.76, 0.08, -0.72);
    pushGeo(t4Crimson, new THREE.BoxGeometry(0.08, 0.36, 0.12), sx * 2.15, 1.55, -0.70);
    pushGeo(t4Crimson, new THREE.BoxGeometry(0.08, 0.36, 0.12), sx * 2.15, -1.35, -0.70);
    pushGeo(t4Chrome, createChamferedBoxGeometry(0.18, 3.48, 0.16, { corner: 0.02, edge: 0.008 }), sx * 1.86, 0.08, -0.78);
  }
  pushGeo(t4Crimson, new THREE.BoxGeometry(3.48, 0.048, 0.048), 0, 1.74, -0.72);

  // 3) Массивные многослойные раздвижные бронестворки (с рёбрами жёсткости, замками и стыковочными зубцами!)
  const topLeftDoorGroup = new THREE.Group();
  const topRightDoorGroup = new THREE.Group();
  function buildArmoredAirlockDoor(sideSign) {
    const grp = new THREE.Group();
    const dDark = [];
    const dChrome = [];
    const dRed = [];
    // Толстая бронеплита створки
    pushGeo(dDark, createChamferedBoxGeometry(1.78, 3.46, 0.24, { corner: 0.05, edge: 0.018 }), 0, 0.06, -0.92, 0, 0, 0, 0x1e2433);
    // Вторая рельефная накладная бронепанель с 3 горизонтальными рёбрами жёсткости
    pushGeo(dDark, createChamferedBoxGeometry(1.42, 2.94, 0.08, { corner: 0.03, edge: 0.012 }), -sideSign * 0.08, 0.06, -0.78, 0, 0, 0, 0x293245);
    for (const ry of [-0.95, 0.06, 1.07]) {
      pushGeo(dChrome, createChamferedBoxGeometry(1.36, 0.085, 0.07, { corner: 0.015, edge: 0.006 }), -sideSign * 0.06, ry, -0.73);
    }
    // Силовой замок-засов по центру стыка + 3 стальных стыковочных зубца
    const seamX = -sideSign * 0.86;
    pushGeo(dChrome, createChamferedBoxGeometry(0.10, 3.40, 0.28, { corner: 0.015, edge: 0.008 }), seamX, 0.06, -0.90);
    for (const ty of [-0.72, 0.06, 0.84]) {
      pushGeo(dChrome, createChamferedBoxGeometry(0.18, 0.24, 0.14, { corner: 0.02, edge: 0.006 }), seamX + sideSign * 0.04, ty, -0.76);
    }
    // Багровый индикатор герметизации на створке
    pushGeo(dRed, new THREE.BoxGeometry(0.04, 2.65, 0.04), seamX + sideSign * 0.14, 0.06, -0.73);

    grp.add(
      new THREE.Mesh(mergePreparedGeometries(dDark), armorDarkMat),
      new THREE.Mesh(mergePreparedGeometries(dChrome), steelTrimMat),
      new THREE.Mesh(mergePreparedGeometries(dRed), t4CrimsonMat)
    );
    return grp;
  }
  topLeftDoorGroup.add(buildArmoredAirlockDoor(-1));
  topRightDoorGroup.add(buildArmoredAirlockDoor(1));

  const TOP_DOOR_CLOSED_X = 0.89;
  const TOP_DOOR_OPEN_SHIFT = 1.62;
  topLeftDoorGroup.position.x = -(TOP_DOOR_CLOSED_X + TOP_DOOR_OPEN_SHIFT);
  topRightDoorGroup.position.x = TOP_DOOR_CLOSED_X + TOP_DOOR_OPEN_SHIFT;

  tier4Group.add(
    new THREE.Mesh(mergePreparedGeometries(t4Dark), armorDarkMat),
    new THREE.Mesh(mergePreparedGeometries(t4Chrome), steelTrimMat),
    new THREE.Mesh(mergePreparedGeometries(t4Crimson), t4CrimsonMat),
    topLeftDoorGroup,
    topRightDoorGroup
  );
  tallLiftShaftGroup.add(tier4Group);

  const _riskRedColor = new THREE.Color(0xff1e42);
  const _riskCyanColor = new THREE.Color(0x38bdf8);
  const _riskTmpColor = new THREE.Color();
  const _indIdleColor = new THREE.Color(0x1b273a);
  const _indCapturedColor = new THREE.Color(0x22d3ee);
  const _indFlashColor = new THREE.Color(0xdcf6ff);
  const _indMissedDimColor = new THREE.Color(0x4a1d2c);

  function smooth01(v) {
    const c = v <= 0 ? 0 : (v >= 1 ? 1 : v);
    return c * c * (3 - 2 * c);
  }

  // =========================================================================
  // 8. ПОКАДРОВОЕ ОБНОВЛЕНИЕ (0 аллокаций)
  // =========================================================================
  function setAnchor(anchor) {
    if (!anchor) return;
    root.position.set(anchor.squareX, anchor.squareY, anchor.squareZ);
    root.rotation.set(0, anchor.facingYaw, 0);
  }

  function hide() {
    root.visible = false;
    blueprintMesh.visible = false;
    centralGroup.visible = false;
    liftCarriageGroup.visible = false;
    liftWideExtensionGroup.visible = false;
    thrustPlumeMesh.visible = false;
    rearBlockGroup.visible = false;
    rightBlockGroup.visible = false;
    shieldContainer.visible = false;
    contractBoomGroup.visible = false;
    riskFramesGroup.visible = false;
    contractScanBarMesh.visible = false;
    frontHeaderBeamGroup.visible = false;
    sideReportPlatformGroup.visible = false;
    riskTransferBeamMesh.visible = false;
    tallLiftShaftGroup.visible = false;
    beamInteractiveEnabled = false;
    setBeamHover(false);
    releaseBeamControlsLock();
    leftDoorGroup.position.x = -DOOR_CLOSED_OFFSET_X;
    rightDoorGroup.position.x = DOOR_CLOSED_OFFSET_X;
    movableShieldWallGroup.position.z = 0;
    shieldWallVioletMat.opacity = 0;
  }

  function update(finState, t = 0, scenario1State = null, scenario2State = null, floorContext = null) {
    if (!finState || !finState.roomVisible) {
      if (root.visible) hide();
      return;
    }

    const time = Number.isFinite(t) ? t : 0;
    const bpRev = finState.blueprintReveal || 0;
    const cBuild = finState.centralBuild || 0;
    const lBuild = finState.liftBuild || 0;
    const bBuild = finState.rearBuild || 0;
    const rBuild = finState.rightBuild || 0;
    const sRev = finState.shieldReveal || 0;
    const thrust = finState.liftThrust || 0;

    const s2Active = Boolean(scenario2State?.active);
    const s2InLift = Boolean(s2Active && scenario2State?.inLiftShaft);
    const s2InCourtroom = Boolean(s2Active && scenario2State?.inCourtroom);
    const s2LiftOffsetY = s2InLift ? (scenario2State?.liftWorldOffsetY || 0) : 0;
    const s2BeamFade = s2Active ? (scenario2State?.beamFadeOut || 0) : 0;

    const rearDoorsOpen = s2InLift
      ? (scenario2State?.doorsOpen || 0)
      : (scenario1State?.rearDoorsOpen || 0);
    const contractBoomExtend = s2InLift
      ? (scenario2State?.contractExtend || 0)
      : (scenario1State?.contractBoomExtend || 0);
    const riskOverlayAlpha = s2InLift
      ? (scenario2State?.riskOverlayAlpha || 0)
      : (scenario1State?.riskOverlayAlpha || 0);

    const shieldWallAdvance = scenario1State?.shieldWallAdvance || 0;
    const shieldVioletGlow = scenario1State?.shieldVioletGlow || 0;
    const shieldPulsePeak = scenario1State?.shieldPulsePeak || 0;
    const liftAscend = scenario2State?.liftAscend || 0;
    const sideReportRev = s2InLift ? (scenario2State?.sideReportReveal || 0) : 0;
    const onFloor2 = (floorContext && floorContext.activeFloor === 2 && !s2InLift) || s2InCourtroom;

    root.visible = true;

    // 1) Напольная чертёжная проекция 1-го этажа (скрыта после сборки и на 2-м этаже -> 0 overdraw)
    if (!onFloor2 && !s2InLift && bpRev > 0.005) {
      blueprintMesh.visible = true;
      blueprintMat.uniforms.uTime.value = time;
      blueprintMat.uniforms.uReveal.value = bpRev;
    } else {
      blueprintMesh.visible = false;
    }

    // 2) Центральный отсек — шахта техно-лифта (вырастает строго вверх от пола y = 0)
    //    Верхняя узкая секция рельсов скрывается при входе лифта в высокую 4-этажную шахту Сценария 2!
    if (cBuild > 0.005 && (!s2InLift || s2LiftOffsetY < 5.5)) {
      centralGroup.visible = true;
      const xzSc = 0.24 + 0.76 * Math.min(1, cBuild * 1.35);
      const ySc = Math.max(0.02, cBuild);
      centralGroup.scale.set(xzSc, ySc, xzSc);
      centralUpperShaftGroup.visible = !(s2InLift && s2LiftOffsetY > 0.35);
    } else {
      centralGroup.visible = false;
    }

    // 2.5) Единая верхняя фасадная балка 1-го этажа с 3D-гравировкой «ФИНАНСОВАЯ ГАРАНТИЯ»
    //      и левой кнопкой «← ВЕРНУТЬСЯ НАЗАД» (плавно исчезает при старте подъёма лифта!)
    const beamVisibleScale = Math.max(0, 1 - s2BeamFade);
    const showHeaderBeam = !onFloor2 && cBuild >= 0.86 && beamVisibleScale > 0.02;
    frontHeaderBeamGroup.visible = showHeaderBeam;
    beamInteractiveEnabled = showHeaderBeam && s2BeamFade < 0.05;
    if (showHeaderBeam) {
      const bIn = Math.min(1, (cBuild - 0.86) / 0.14);
      const bFactor = bIn * beamVisibleScale;
      frontHeaderBeamGroup.position.set(0, (1 - beamVisibleScale) * 0.55, 0);
      frontHeaderBeamGroup.scale.set(0.78 + 0.22 * bFactor, Math.max(0.01, bFactor), 1);
      beamReturnBtnMat.opacity = 0.98 * bFactor;
    } else if (beamBtnHovered) {
      setBeamHover(false);
    }

    // 3) Широкая технологичная кабина техно-лифта + выдвижные крылья в Сценарии 2 + реактивная тяга
    let currentCarriageY = LIFT_BASE_Y;
    if (lBuild > 0.005) {
      liftCarriageGroup.visible = true;
      const hoverBob = thrust > 0.02 ? Math.sin(time * 2.55) * 0.024 * thrust * (1 - liftAscend * 0.75) : 0;
      const baseDeployY = 0.24 + (LIFT_BASE_Y - 0.24) * lBuild;
      const deployY = s2InLift
        ? (LIFT_BASE_Y + s2LiftOffsetY + hoverBob * 0.35)
        : (onFloor2 ? (FINANCIAL_FLOOR2_BASE_Y - 1.48) : (baseDeployY + hoverBob));
      currentCarriageY = deployY;
      liftCarriageGroup.position.set(0, deployY, 0);
      const lSc = 0.30 + 0.70 * lBuild;
      liftCarriageGroup.scale.set(lSc, 0.25 + 0.75 * lBuild, lSc);

      // Плавное выдвижение боковых крыльев широкой кабины (сначала выходят крылья, затем из них поднимается отчёт)
      const wingDeploy = s2InLift ? smooth01(sideReportRev / 0.55) : 0;
      if (wingDeploy > 0.002) {
        liftWideExtensionGroup.visible = true;
        liftWideExtensionGroup.scale.set(0.02 + 0.98 * wingDeploy, 1, 1);
        liftHandrailMesh.visible = false;
      } else {
        liftWideExtensionGroup.visible = false;
        liftHandrailMesh.visible = !s2InLift;
      }

      const activeThrust = Math.min(1.25, thrust + (s2InLift ? 0.42 : 0));
      if (!onFloor2 && activeThrust > 0.01) {
        thrustPlumeMesh.visible = true;
        thrustPlumeMat.uniforms.uTime.value = time;
        thrustPlumeMat.uniforms.uThrust.value = Math.min(1, activeThrust);
        const thrustStretch = 0.72 + 0.34 * activeThrust + Math.sin(time * 13.0) * 0.045 * thrust;
        thrustPlumeMesh.scale.set(1, thrustStretch, 1);
      } else {
        thrustPlumeMesh.visible = false;
      }
    } else {
      liftCarriageGroup.visible = false;
      liftWideExtensionGroup.visible = false;
      thrustPlumeMesh.visible = false;
    }

    // На 2-м этаже скрываем невидимые под палубой внутренние блоки 1-го этажа и высокую шахту
    if (onFloor2) {
      rearBlockGroup.visible = false;
      contractBoomGroup.visible = false;
      riskFramesGroup.visible = false;
      contractScanBarMesh.visible = false;
      rightBlockGroup.visible = false;
      shieldContainer.visible = false;
      sideReportPlatformGroup.visible = false;
      riskTransferBeamMesh.visible = false;
      tallLiftShaftGroup.visible = false;
      const neonPulse = 0.76 + 0.10 * Math.sin(time * 2.2);
      cyanNeonMat.opacity = neonPulse * Math.max(cBuild, bBuild);
      return;
    }

    // 4) Задний дополнительный блок (скрывается, когда лифт высоко в шахте Сценария 2)
    if (bBuild > 0.005 && (!s2InLift || s2LiftOffsetY < 5.5)) {
      rearBlockGroup.visible = true;
      const bScaleX = 0.42 + 0.58 * Math.min(1, bBuild * 1.25);
      const bScaleY = Math.max(0.02, bBuild);
      const bScaleZ = 0.15 + 0.85 * bBuild;
      rearBlockGroup.position.set(0, 0, -1.75 * (1 - bScaleZ));
      rearBlockGroup.scale.set(bScaleX, bScaleY, bScaleZ);
      // Раздвижные лифтовые створки заднего проёма
      leftDoorGroup.position.x = -DOOR_CLOSED_OFFSET_X - rearDoorsOpen * DOOR_SLIDE_DIST_X;
      rightDoorGroup.position.x = DOOR_CLOSED_OFFSET_X + rearDoorsOpen * DOOR_SLIDE_DIST_X;
    } else {
      rearBlockGroup.visible = false;
    }

    // 4.1) Договор на напольном моторизованном пюпитре (стоит на палубе лифта!) + 4 откалиброванные рамки рисков
    //      Плавный выезд из заднего отсека и плавный уезд вглубь шлюза (0 резкого появления и 0 рваного исчезновения!)
    const contractY = currentCarriageY + (CONTRACT_BOOM_Y - LIFT_BASE_Y);
    const folioRise = s2InLift ? smooth01((sideReportRev - 0.14) / 0.86) : 0;
    const contractX = s2InLift ? (-0.48 * folioRise) : 0;
    const targetBoomEndZ = s2InLift ? CONTRACT_BOOM_S2_Z : CONTRACT_BOOM_END_Z;
    const contractZ = CONTRACT_BOOM_START_Z + (targetBoomEndZ - CONTRACT_BOOM_START_Z) * contractBoomExtend;
    const topDoorsCloseVal = s2InLift ? (scenario2State?.topDoorsClose || 0) : 0;
    const contractEmerge = smooth01(contractBoomExtend / 0.14);
    const keepHiddenBehindClosedDoors = s2InLift && topDoorsCloseVal > 0.72 && contractBoomExtend <= 0.005;
    if (!keepHiddenBehindClosedDoors && contractBoomExtend > 0.0005 && bBuild >= 0.99) {
      contractBoomGroup.visible = true;
      contractBoomGroup.position.set(contractX, contractY, contractZ);
      // Масштаб выходит на 1.0 пока договор ещё в глубине задней ниши (z < -2.3), поэтому в проёме нет рывка!
      const boomSc = 0.04 + 0.96 * contractEmerge;
      contractBoomGroup.scale.set(boomSc, boomSc, 0.35 + 0.65 * contractEmerge);
      // Задняя телескопическая направляющая плавно втягивается при старте лифта наверх (без резкого щелчка)
      const rearRailRemain = s2InLift ? (1 - smooth01(liftAscend / 0.06)) : 1;
      if (rearRailRemain > 0.005) {
        boomRearRailGroup.visible = true;
        boomRearRailGroup.scale.set(1, 1, rearRailRemain);
      } else {
        boomRearRailGroup.visible = false;
      }

      // Обновление 4 откалиброванных рамок рисков (уголковые скобы + тонкий алый контур, 0 грязно-серого следа!)
      if (riskOverlayAlpha > 0.01) {
        riskFramesGroup.visible = true;
        const fixedVals0 = s2InLift ? (scenario2State?.riskFixed0 || 0) : 0;
        const fixedVals1 = s2InLift ? (scenario2State?.riskFixed1 || 0) : 0;
        const fixedVals2 = s2InLift ? (scenario2State?.riskFixed2 || 0) : 0;
        const fixedVals3 = 0; // 4-й риск (п. 3.2) ВСЕГДА остаётся нетронутым и красным!
        const activeTier = s2InLift ? (scenario2State?.activeShaftTier || 0) : 0;

        for (let i = 0; i < contractRiskFrames.length; i++) {
          const rf = contractRiskFrames[i];
          const fixed = i === 0 ? fixedVals0 : (i === 1 ? fixedVals1 : (i === 2 ? fixedVals2 : fixedVals3));
          const isLastUntouched = i === 3;
          const pulse = isLastUntouched && activeTier === 4
            ? (0.76 + 0.24 * Math.sin(time * 8.0))
            : (0.86 + 0.14 * Math.sin(time * 4.2 + i * 0.9));

          // Обработанные риски 0..2 вспыхивают цианом на миг фиксации и ЧИСТО исчезают до opacity = 0!
          if (fixed >= 0.98) {
            rf.group.visible = false;
            rf.borderMat.opacity = 0;
          } else {
            rf.group.visible = true;
            _riskTmpColor.copy(_riskRedColor).lerp(_riskCyanColor, Math.min(1, fixed * 1.4));
            rf.borderMat.color.copy(_riskTmpColor);
            const cleanOut = Math.max(0, 1 - fixed * 1.05);
            rf.borderMat.opacity = Math.min(1, riskOverlayAlpha * pulse * cleanOut);
          }
        }
      } else {
        riskFramesGroup.visible = false;
      }

      // Узкая полоса сканирования по активному пункту риска (только на этажах 1–3, никогда на 4-м!)
      const scanIdx = s2InLift ? (scenario2State?.scanBarRiskIndex ?? -1) : -1;
      const scanP = s2InLift ? (scenario2State?.scanBarProgress || 0) : 0;
      if (s2InLift && scanIdx >= 0 && scanIdx <= 2 && scanP > 0.01 && scanP < 0.99) {
        const rs = CONTRACT_RISK_SPECS[scanIdx];
        contractScanBarMesh.visible = true;
        contractScanBarMesh.position.set(0, rs.y + (0.5 - scanP) * (rs.h * 1.15), 0.014);
        const edgeFade = Math.sin(scanP * Math.PI);
        contractScanBarMat.opacity = 0.92 * edgeFade;
      } else {
        contractScanBarMesh.visible = false;
      }
    } else {
      contractBoomGroup.visible = false;
      riskFramesGroup.visible = false;
      contractScanBarMesh.visible = false;
    }

    // 4.2) Боковая консоль с платиновым отчётом SECUDEX (плавный механический подъём из палубы крыла и опускание обратно!)
    //      0 резкого появления в воздухе и 0 рваного исчезновения; 4 физических оптических индикатора фиксации рисков.
    if (s2InLift && folioRise > 0.002) {
      sideReportPlatformGroup.visible = true;
      const deckEmerge = smooth01(folioRise / 0.28);
      const reportX = 0.88 + 0.50 * folioRise;
      const riseDropY = -1.12 * (1 - folioRise) * (1 - folioRise);
      const reportZ = CONTRACT_BOOM_S2_Z * 0.88;
      sideReportPlatformGroup.position.set(reportX, contractY + riseDropY, reportZ);
      sideReportPlatformGroup.rotation.set(-0.32 * (1 - folioRise), -0.16 * folioRise, 0);
      sideReportPlatformGroup.scale.set(
        0.04 + 0.96 * deckEmerge,
        0.02 + 0.98 * deckEmerge,
        0.04 + 0.96 * deckEmerge
      );

      const transferPulse = scenario2State?.riskTransferPulse || 0;
      const transferIdx = scenario2State?.riskTransferIndex ?? -1;
      const activeTier = scenario2State?.activeShaftTier || 0;
      reportReceiveMat.opacity = transferPulse * 0.95 * folioRise;
      // Щит «S» на лицевой стороне платинового отчёта строго ВЫКЛЮЧЕН!
      unlitReportShieldMat.emissiveIntensity = 0;

      // Обновление 4 оптических индикаторов на отчёте через единый InstancedMesh (0 аллокаций, 1 draw call):
      // слоты 0..2 загораются по мере фиксации рисков 1–3, слот 3 остаётся пустым!
      const rf0 = scenario2State?.riskFixed0 || 0;
      const rf1 = scenario2State?.riskFixed1 || 0;
      const rf2 = scenario2State?.riskFixed2 || 0;
      for (let i = 0; i < reportRiskIndicators.length; i++) {
        const ind = reportRiskIndicators[i];
        const fixedVal = i === 0 ? rf0 : (i === 1 ? rf1 : (i === 2 ? rf2 : 0));
        if (i < 3) {
          ind.color.copy(_indIdleColor).lerp(_indCapturedColor, smooth01(fixedVal));
          if (transferIdx === i && transferPulse > 0.02) {
            ind.color.lerp(_indFlashColor, transferPulse * 0.78);
          }
        } else {
          // 4-й слот не зафиксирован: в слепой зоне 4-го этажа лишь едва заметно темнеет багровым контуром без активации
          const missPulse = activeTier === 4 ? (0.45 + 0.35 * Math.sin(time * 7.2)) : 0;
          ind.color.copy(_indIdleColor).lerp(_indMissedDimColor, missPulse);
        }
        reportIndicatorsInstMesh.setColorAt(i, ind.color);
      }
      if (reportIndicatorsInstMesh.instanceColor) {
        reportIndicatorsInstMesh.instanceColor.needsUpdate = true;
      }

      if (transferPulse > 0.02 && transferIdx >= 0 && transferIdx <= 2) {
        const rsY = CONTRACT_RISK_SPECS[transferIdx].y;
        const startX = contractX + 0.44;
        const endX = reportX - 0.50;
        const midX = (startX + endX) * 0.5;
        const spanX = Math.max(0.25, endX - startX);
        riskTransferBeamMesh.visible = true;
        riskTransferBeamMesh.position.set(midX, contractY + 0.04 + rsY, contractZ + 0.05);
        transferCoreBar.scale.set(spanX / 0.96, 0.8 + transferPulse * 0.8, 1);
        transferSheathBar.scale.set(spanX / 0.96, 0.7 + transferPulse * 1.2, 1);
        riskTransferCoreMat.opacity = transferPulse * 0.96;
        riskTransferBeamMat.opacity = transferPulse * 0.52;
        riskTransferPacketMat.opacity = transferPulse * 0.92;
        for (let pk = 0; pk < transferPackets.length; pk++) {
          const frac = ((time * 2.4 + pk / transferPackets.length) % 1) - 0.5;
          transferPackets[pk].position.set(frac * spanX * 0.88, 0, 0.008);
          transferPackets[pk].scale.set(0.8 + transferPulse * 0.5, 0.8 + transferPulse * 0.6, 1);
        }
      } else {
        riskTransferBeamMesh.visible = false;
      }
    } else {
      sideReportPlatformGroup.visible = false;
      riskTransferBeamMesh.visible = false;
    }

    // 4.3) Высокая 4-этажная шахта лифта с 4 замкнутыми средами + culling (≤ 2 камеры видимы одновременно!)
    if (s2InLift && liftAscend > 0.001) {
      tallLiftShaftGroup.visible = true;
      const activeTier = scenario2State?.activeShaftTier || 0;
      const focusY = contractY;
      tier1Group.visible = Math.abs(TIER1_Y - focusY) < 9.2;
      tier2Group.visible = Math.abs(TIER2_Y - focusY) < 9.2;
      tier3Group.visible = Math.abs(TIER3_Y - focusY) < 9.2;
      tier4Group.visible = Math.abs(TIER4_Y - focusY) < 9.8;

      if (tier1Group.visible) {
        tier1GlowMat.opacity = activeTier === 1 ? (0.86 + 0.14 * Math.sin(time * 5.0)) : 0.45;
      }
      if (tier2Group.visible) {
        tier2OuterRing.rotation.z = time * 0.42;
        tier2InnerRing.rotation.z = -time * 0.78;
        t2GlowMat.opacity = activeTier === 2 ? (0.82 + 0.14 * Math.sin(time * 4.5)) : 0.44;
      }
      if (tier3Group.visible) {
        t3GlowMat.opacity = activeTier === 3 ? (0.88 + 0.12 * Math.sin(time * 5.5)) : 0.46;
      }
      if (tier4Group.visible) {
        t4CrimsonMat.opacity = activeTier === 4 ? (0.68 + 0.32 * Math.sin(time * 6.5)) : 0.42;
        const topClose = scenario2State?.topDoorsClose || 0;
        const topShift = (1 - topClose) * TOP_DOOR_OPEN_SHIFT;
        topLeftDoorGroup.position.x = -(TOP_DOOR_CLOSED_X + topShift);
        topRightDoorGroup.position.x = TOP_DOOR_CLOSED_X + topShift;
      }
    } else {
      tallLiftShaftGroup.visible = false;
    }

    // 5) Правый дополнительный блок (скрывается, когда лифт высоко в шахте Сценария 2)
    const wallAdvanceOffsetZ = shieldWallAdvance * SHIELD_WALL_ADVANCE_Z;
    if (rBuild > 0.005 && (!s2InLift || s2LiftOffsetY < 5.5)) {
      rightBlockGroup.visible = true;
      const rScaleX = 0.15 + 0.85 * rBuild;
      const rScaleY = Math.max(0.02, rBuild);
      const rScaleZ = 0.42 + 0.58 * Math.min(1, rBuild * 1.25);
      rightBlockGroup.position.set(1.95 * (1 - rScaleX), 0, 0);
      rightBlockGroup.scale.set(rScaleX, rScaleY, rScaleZ);
      movableShieldWallGroup.position.z = wallAdvanceOffsetZ;
      shieldWallVioletMat.opacity = Math.min(0.95, shieldVioletGlow * 0.72);
    } else {
      rightBlockGroup.visible = false;
    }

    // 6) Настенный металлический щит SECUDEX (скрывается, когда лифт высоко в шахте Сценария 2)
    if (sRev > 0.005 && (!s2InLift || s2LiftOffsetY < 5.5)) {
      shieldContainer.visible = true;
      const lockSeatZ = SHIELD_WALL_Z - (1 - sRev) * 0.14 + wallAdvanceOffsetZ;
      shieldContainer.position.set(RIGHT_CX, SHIELD_WALL_Y, lockSeatZ);
      const pulseScale = 1 + shieldPulsePeak * 0.06;
      const sSc = (0.35 + 0.65 * sRev) * pulseScale;
      shieldContainer.scale.set(sSc, sSc, (0.25 + 0.75 * sRev) * pulseScale);
      shieldContainer.rotation.set(0, 0, 0);

      shieldMat.emissiveIntensity = 0.04 * sRev + shieldVioletGlow * 0.56;
    } else {
      shieldContainer.visible = false;
    }

    const neonPulse = 0.76 + 0.10 * Math.sin(time * 2.2);
    cyanNeonMat.opacity = neonPulse * Math.max(cBuild, bBuild);
    subtleTrimLightMat.opacity = 0.34 * rBuild;
  }

  return {
    root,
    armorNormalTex,
    armorOrmTex,
    warmupTextures: [
      contractSingleTex,
      beamReturnTex,
      polyMetalDiffTex,
      polyMetalNormTex,
      polyMetalRoughTex,
    ].filter(Boolean),
    blueprintMesh,
    centralGroup,
    centralDarkMesh,
    centralChromeMesh,
    centralNeonMesh,
    frontHeaderBeamGroup,
    engravedTitleMesh,
    beamReturnBtnMesh,
    liftCarriageGroup,
    liftDarkMesh,
    liftChromeMesh,
    liftNeonMesh,
    thrustPlumeMesh,
    rearBlockGroup,
    rearDarkMesh,
    rearChromeMesh,
    rearNeonMesh,
    leftDoorGroup,
    rightDoorGroup,
    contractBoomGroup,
    contractFrontMesh,
    riskFramesGroup,
    contractRiskFrames,
    sideReportPlatformGroup,
    reportShieldGroup,
    reportRiskIndicators,
    riskTransferBeamMesh,
    tallLiftShaftGroup,
    tier1Group,
    tier2Group,
    tier3Group,
    tier4Group,
    topLeftDoorGroup,
    topRightDoorGroup,
    rightBlockGroup,
    rightDarkMesh,
    rightChromeMesh,
    rightNeonMesh,
    movableShieldWallGroup,
    shieldContainer,
    shieldHousingMesh,
    shieldMesh,
    setAnchor,
    hide,
    update,
  };
}
