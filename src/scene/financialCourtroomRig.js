// 2-й этаж техно-комнаты «Финансовая гарантия» — Зал судебного заседания (Сценарий 2):
// Располагается строго над 1-м этажом (y = FINANCIAL_FLOOR2_BASE_Y, выше верхнего среза камеры 1-го этажа до старта Сценария 2).
// Архитектура и материалы (спокойная реалистичная палитра, точечный неон только на 3D-символах экранов):
// 1) 4 симметричные гладкие несущие опоры в силовых углах комплекса 1-го этажа с консольными подкосами под кольцевой ригель.
// 2) Открытый тёплый ореховый паркет на отметке y = 0.250 (над черновой плитой y = 0.240) с врезными сатиновыми кольцами
//    с polygonOffset против Z-fighting и внешним металлическим бортиком по периметру.
// 3) Двухъярусный амфитеатр с 4 чистыми спокойными материалами статики:
//    архитектурный графит (courtStructMat), матовая кожа кресел (courtLeatherMat),
//    натуральный сатиновый орех столов/трибуны (courtWoodDeskMat) и матовая сталь (steelTrimMat) + чистое стекло.
// 4) Полукруглая задняя колоннада с верхним карнизом строго за трибуной и экранами (z < 1.0) — без висящего переднего тора.
// 5) Внешняя пристыкованная боковая площадка-балкон справа (4.55, 2.85, верх y = 0.250) для столба «ВЕРНУТЬСЯ НАЗАД».
// 6) Поэтажное отсечение: structuralShellGroup (колонны и плита перекрытия) и courtroomInteriorGroup (интерьер 2-го этажа),
//    скрытая на 1-м этаже до старта подъёма для стабильных 55–60 FPS (0 аллокаций в update()).
import * as THREE from 'three';
import {
  prepareGeometry,
  mergePreparedGeometries,
  createChamferedBoxGeometry,
  seg,
} from '../core/geometryMerge.js';
import {
  configureCrispTexture,
  heightCanvasToNormalTex,
} from '../core/textures.js';
import { FINANCIAL_FLOOR2_BASE_Y } from '../stages/timelineMath.js';

const DEFAULT_PAGE1_URL = '/assets/financial-guarantee/contract-page-1.webp';
const DEFAULT_PAGE2_URL = '/assets/financial-guarantee/contract-page-2.webp';

// Процедурные физически корректные PBR-карты натурального тёплого ореха / мореного дуба.
// Генерируются ОДИН раз при старте (0 перерисовок в update, normalMap + линейный NoColorSpace roughnessMap).
function createCourtroomWoodTileMaps(maxAnisotropy = 4, isMobile = false) {
  if (typeof document === 'undefined') {
    return { colorTex: null, normalTex: null, roughTex: null };
  }
  const size = isMobile ? 512 : 1024;
  const colorCanvas = document.createElement('canvas');
  const heightCanvas = document.createElement('canvas');
  const roughCanvas = document.createElement('canvas');
  colorCanvas.width = heightCanvas.width = roughCanvas.width = size;
  colorCanvas.height = heightCanvas.height = roughCanvas.height = size;

  const cCtx = colorCanvas.getContext('2d');
  const hCtx = heightCanvas.getContext('2d');
  const rCtx = roughCanvas.getContext('2d');

  // Естественные тёпло-коричневые швы между паркетными плашками
  cCtx.fillStyle = '#281911';
  cCtx.fillRect(0, 0, size, size);
  hCtx.fillStyle = 'rgb(36, 36, 36)';
  hCtx.fillRect(0, 0, size, size);
  rCtx.fillStyle = 'rgb(216, 216, 216)';
  rCtx.fillRect(0, 0, size, size);

  const rows = 12;
  const cols = 4;
  const cellW = size / cols;
  const cellH = size / rows;
  const gap = Math.max(2, Math.round(size * 0.0028));

  const hash = (a, b, c) => {
    const n = Math.sin(a * 127.1 + b * 311.7 + c * 74.7) * 43758.5453;
    return n - Math.floor(n);
  };

  for (let row = 0; row < rows; row++) {
    const shiftX = (row % 2) * (cellW * 0.5);
    for (let col = -1; col <= cols; col++) {
      const bx = col * cellW + shiftX;
      const by = row * cellH;
      if (bx + cellW <= 0 || bx >= size) continue;

      const tileCol = ((col % cols) + cols) % cols;
      const h1 = hash(row, tileCol, 1);
      const h2 = hash(row, tileCol, 2);
      const h3 = hash(row, tileCol, 3);

      // Читаемый естественный тёплый орех / мореный дуб: rgb(104..136, 70..92, 46..62)
      const baseR = Math.round(104 + h1 * 32);
      const baseG = Math.round(70 + h1 * 18 + h2 * 4);
      const baseB = Math.round(46 + h1 * 13 + h3 * 3);

      const x0 = bx + gap;
      const y0 = by + gap;
      const bw = cellW - gap * 2;
      const bh = cellH - gap * 2;

      cCtx.save();
      cCtx.beginPath();
      cCtx.rect(x0, y0, bw, bh);
      cCtx.clip();

      const plankGrad = cCtx.createLinearGradient(x0, y0, x0, y0 + bh);
      plankGrad.addColorStop(0, `rgb(${Math.min(255, baseR + 9)}, ${Math.min(255, baseG + 6)}, ${Math.min(255, baseB + 4)})`);
      plankGrad.addColorStop(0.5, `rgb(${baseR}, ${baseG}, ${baseB})`);
      plankGrad.addColorStop(1, `rgb(${Math.max(40, baseR - 10)}, ${Math.max(26, baseG - 7)}, ${Math.max(18, baseB - 5)})`);
      cCtx.fillStyle = plankGrad;
      cCtx.fillRect(x0, y0, bw, bh);

      // Высота плашки и сатиновый лак (roughness = 0.36..0.48 => 92..122 в линейном диапазоне)
      const hVal = Math.round(208 + h1 * 22);
      hCtx.fillStyle = `rgb(${hVal}, ${hVal}, ${hVal})`;
      hCtx.fillRect(x0, y0, bw, bh);

      const rVal = Math.round(92 + h2 * 30);
      rCtx.fillStyle = `rgb(${rVal}, ${rVal}, ${rVal})`;
      rCtx.fillRect(x0, y0, bw, bh);

      // Натуральные продольные поры и волокна древесины
      const fiberCount = isMobile ? 12 : 20;
      for (let f = 0; f < fiberCount; f++) {
        const fy = y0 + ((f + 0.5) / fiberCount) * bh;
        const fRand = hash(row * 17 + f, tileCol, 9);
        const darkPore = fRand < 0.58;
        cCtx.strokeStyle = darkPore
          ? `rgba(42, 24, 14, ${(0.09 + fRand * 0.14).toFixed(3)})`
          : `rgba(196, 148, 102, ${(0.07 + (1 - fRand) * 0.09).toFixed(3)})`;
        const lw = Math.max(0.8, (bh / fiberCount) * (0.42 + fRand * 0.62));
        cCtx.lineWidth = lw;
        const waveAmp = (0.55 + h2 * 1.4) * (size / 512);
        const phase = h3 * Math.PI * 2 + f * 0.42;

        cCtx.beginPath();
        cCtx.moveTo(x0, fy);
        cCtx.bezierCurveTo(
          x0 + bw * 0.33, fy + Math.sin(phase) * waveAmp,
          x0 + bw * 0.66, fy - Math.cos(phase) * waveAmp,
          x0 + bw, fy + Math.sin(phase) * waveAmp * 0.35
        );
        cCtx.stroke();

        if (darkPore && f % 2 === 0) {
          hCtx.strokeStyle = 'rgba(148, 148, 148, 0.32)';
          hCtx.lineWidth = lw * 0.8;
          hCtx.beginPath();
          hCtx.moveTo(x0, fy);
          hCtx.lineTo(x0 + bw, fy);
          hCtx.stroke();

          rCtx.strokeStyle = 'rgba(138, 138, 138, 0.32)';
          rCtx.lineWidth = lw;
          rCtx.beginPath();
          rCtx.moveTo(x0, fy);
          rCtx.lineTo(x0 + bw, fy);
          rCtx.stroke();
        }
      }

      // Деликатная микро-фаска плашки
      const bevelW = Math.max(1, Math.round(size * 0.0022));
      cCtx.fillStyle = 'rgba(228, 188, 142, 0.14)';
      cCtx.fillRect(x0, y0, bw, bevelW);
      cCtx.fillStyle = 'rgba(28, 16, 10, 0.30)';
      cCtx.fillRect(x0, y0 + bh - bevelW, bw, bevelW);
      cCtx.restore();

      hCtx.strokeStyle = 'rgb(126, 126, 126)';
      hCtx.lineWidth = Math.max(1.5, gap * 0.72);
      hCtx.strokeRect(x0, y0, bw, bh);
    }
  }

  const repeatCount = 4.2;
  const colorTex = new THREE.CanvasTexture(colorCanvas);
  configureCrispTexture(colorTex, maxAnisotropy, true);
  colorTex.wrapS = THREE.RepeatWrapping;
  colorTex.wrapT = THREE.RepeatWrapping;
  colorTex.repeat.set(repeatCount, repeatCount);

  const normalTex = heightCanvasToNormalTex(heightCanvas, 1.55, repeatCount, repeatCount, maxAnisotropy);

  const roughTex = new THREE.CanvasTexture(roughCanvas);
  configureCrispTexture(roughTex, maxAnisotropy, false);
  roughTex.wrapS = THREE.RepeatWrapping;
  roughTex.wrapT = THREE.RepeatWrapping;
  roughTex.repeat.set(repeatCount, repeatCount);

  return { colorTex, normalTex, roughTex };
}

// Сдержанная эмблема весов правосудия на фасаде стойки центрального пюпитра (без текста)
function createLecternEmblemTexture(maxAnisotropy = 4) {
  if (typeof document === 'undefined') return null;
  const size = 256;
  const canvas = document.createElement('canvas');
  canvas.width = size;
  canvas.height = size;
  const ctx = canvas.getContext('2d');
  ctx.clearRect(0, 0, size, size);

  const cx = size * 0.5;
  ctx.strokeStyle = 'rgba(203, 213, 225, 0.50)';
  ctx.lineWidth = 2.5;
  ctx.beginPath();
  ctx.arc(cx, cx, 106, 0, Math.PI * 2);
  ctx.stroke();

  ctx.strokeStyle = '#d6c3a5';
  ctx.lineWidth = 5.0;
  ctx.lineCap = 'round';
  ctx.lineJoin = 'round';

  ctx.beginPath();
  ctx.moveTo(cx, 46);
  ctx.lineTo(cx, 206);
  ctx.moveTo(cx - 50, 206);
  ctx.lineTo(cx + 50, 206);
  ctx.moveTo(cx - 72, 80);
  ctx.lineTo(cx + 72, 80);
  ctx.stroke();

  for (const sx of [-1, 1]) {
    const px = cx + sx * 70;
    ctx.lineWidth = 3.2;
    ctx.beginPath();
    ctx.moveTo(px, 80);
    ctx.lineTo(px - 22, 146);
    ctx.moveTo(px, 80);
    ctx.lineTo(px + 22, 146);
    ctx.stroke();

    ctx.lineWidth = 4.2;
    ctx.beginPath();
    ctx.moveTo(px - 28, 146);
    ctx.lineTo(px + 28, 146);
    ctx.quadraticCurveTo(px, 172, px - 28, 146);
    ctx.stroke();
  }

  const tex = new THREE.CanvasTexture(canvas);
  configureCrispTexture(tex, maxAnisotropy, true);
  return tex;
}

export function createFinancialCourtroomRig({
  scene,
  renderer = null,
  metalTex = null,
  metalNormalTex = null,
  maxAnisotropy = 4,
  isMobile = false,
} = {}) {
  const root = new THREE.Group();
  root.name = 'SecudexFinancialCourtroomFloor2Rig';
  root.visible = false;
  scene.add(root);

  // Поэтажное разделение: несущий каркас (виден с 1-го этажа) и интерьер Зала суда (включается при подъёме/на 2-м этаже)
  const structuralShellGroup = new THREE.Group();
  structuralShellGroup.name = 'FinancialCourtroomStructuralShell';
  root.add(structuralShellGroup);

  const courtroomInteriorGroup = new THREE.Group();
  courtroomInteriorGroup.name = 'FinancialCourtroomInterior';
  root.add(courtroomInteriorGroup);

  // =========================================================================
  // 4 ЧИСТЫХ СПОКОЙНЫХ МАТЕРИАЛА СТАТИКИ (БЕЗ КАССЕТНОГО ШТАМПА И ТОТАЛЬНОГО НЕОНА)
  // =========================================================================
  const { colorTex: woodColorTex, normalTex: woodNormalTex, roughTex: woodRoughTex } =
    createCourtroomWoodTileMaps(maxAnisotropy, isMobile);

  // 1) Спокойный архитектурный графит / матовый титан (колонны, плита, каркас трибуны, рамы экранов)
  const courtStructMat = new THREE.MeshStandardMaterial({
    color: 0x343b46,
    vertexColors: true,
    roughness: 0.42,
    metalness: 0.55,
    envMapIntensity: 1.15,
  });

  // 2) Чистая матовая кожа кресел (без металлического блеска и техно-полос)
  const courtLeatherMat = new THREE.MeshStandardMaterial({
    color: 0x262930,
    roughness: 0.65,
    metalness: 0.02,
    envMapIntensity: 0.60,
  });

  // 3) Натуральное сатиновое дерево ореха (паркет, столешницы амфитеатра, фасад трибуны)
  const woodDeckMat = new THREE.MeshStandardMaterial({
    ...(woodColorTex ? { map: woodColorTex } : { color: 0x765036 }),
    ...(woodNormalTex ? { normalMap: woodNormalTex, normalScale: new THREE.Vector2(0.36, 0.36) } : {}),
    ...(woodRoughTex ? { roughnessMap: woodRoughTex, roughness: 1.0 } : { roughness: 0.42 }),
    metalness: 0.0,
    envMapIntensity: 1.05,
  });

  const courtWoodDeskMat = new THREE.MeshStandardMaterial({
    ...(woodColorTex ? { map: woodColorTex } : { color: 0x765036 }),
    ...(woodNormalTex ? { normalMap: woodNormalTex, normalScale: new THREE.Vector2(0.28, 0.28) } : {}),
    ...(woodRoughTex ? { roughnessMap: woodRoughTex, roughness: 1.0 } : { roughness: 0.40 }),
    metalness: 0.0,
    envMapIntensity: 1.0,
  });

  // 4) Спокойная матово-сатиновая сталь (фаски столов, опоры кресел, балюстрада, элементы 3D-символов)
  const steelTrimMat = new THREE.MeshStandardMaterial({
    color: 0xcbd5e1,
    roughness: 0.28,
    metalness: 0.88,
    ...(metalNormalTex ? { normalMap: metalNormalTex, normalScale: new THREE.Vector2(0.12, 0.12) } : {}),
    ...(metalTex ? { roughnessMap: metalTex } : {}),
    envMapIntensity: 1.45,
  });

  // Врезные сатиново-бронзовые кольца на паркете с polygonOffset против Z-fighting
  const floorInlayMat = new THREE.MeshStandardMaterial({
    color: 0xb69c78,
    roughness: 0.34,
    metalness: 0.76,
    envMapIntensity: 1.25,
    polygonOffset: true,
    polygonOffsetFactor: -1,
    polygonOffsetUnits: -1,
  });

  // Чистое спокойное тонированное архитектурное стекло (вставки трибуны, балюстрада, настольные экраны)
  const smokedGlassMat = new THREE.MeshStandardMaterial({
    color: 0x162231,
    roughness: 0.08,
    metalness: 0.12,
    transparent: true,
    opacity: 0.42,
    depthWrite: false,
    envMapIntensity: 1.65,
  });

  // Тёпло-белая лампа чтения над раскрытым договором (без кислотного неона)
  const readingLampMat = new THREE.MeshBasicMaterial({
    color: 0xfff3d6,
    toneMapped: true,
  });

  // Фирменные голубо-фиолетовые акценты SECUDEX — СТРОГО точечно на 3D-символах трёх экранов!
  const cyanNeonMat = new THREE.MeshBasicMaterial({
    color: 0x38bdf8,
    transparent: true,
    opacity: 0.86,
    toneMapped: false,
  });

  const violetNeonMat = new THREE.MeshBasicMaterial({
    color: 0xa855f7,
    transparent: true,
    opacity: 0.88,
    toneMapped: false,
  });

  const paperStackMat = new THREE.MeshStandardMaterial({
    color: 0xd8dfe9,
    vertexColors: true,
    roughness: 0.92,
    metalness: 0.0,
    envMapIntensity: 0.20,
  });

  const _m = new THREE.Matrix4();
  const _q = new THREE.Quaternion();
  const _e = new THREE.Euler();
  const _p = new THREE.Vector3();
  const _s = new THREE.Vector3(1, 1, 1);
  const _up = new THREE.Vector3(0, 1, 0);
  const _dir = new THREE.Vector3();
  const _triplanarStruct = { triplanarTileSize: 4.4 };
  const _triplanarWood = { triplanarTileSize: 2.4 };

  function pushGeo(bucket, geo, px = 0, py = 0, pz = 0, rx = 0, ry = 0, rz = 0, vColor = null, uvOpts = _triplanarStruct) {
    _e.set(rx, ry, rz);
    _q.setFromEuler(_e);
    _p.set(px, py, pz);
    _s.set(1, 1, 1);
    _m.compose(_p, _q, _s);
    bucket.push(prepareGeometry(geo, _m, vColor, uvOpts));
    geo.dispose();
  }

  function pushGeoMatrix(bucket, geo, mat4, vColor = null, uvOpts = _triplanarStruct) {
    bucket.push(prepareGeometry(geo, mat4, vColor, uvOpts));
    geo.dispose();
  }

  function pushStrutBetween(bucket, geo, x0, y0, z0, x1, y1, z1, vColor = null) {
    _dir.set(x1 - x0, y1 - y0, z1 - z0);
    const len = _dir.length();
    if (len < 1e-4) {
      geo.dispose();
      return;
    }
    _dir.divideScalar(len);
    _q.setFromUnitVectors(_up, _dir);
    _p.set((x0 + x1) * 0.5, (y0 + y1) * 0.5, (z0 + z1) * 0.5);
    _s.set(1, len, 1);
    _m.compose(_p, _q, _s);
    bucket.push(prepareGeometry(geo, _m, vColor, _triplanarStruct));
    geo.dispose();
  }

  // Бакеты несущего каркаса (видимы и с 1-го этажа)
  const shellStruct = [];
  const shellSteel = [];

  // Бакеты интерьера 2-го этажа (скрываются на 1-м этаже до старта подъёма)
  const cStruct = [];
  const cLeather = [];
  const cWood = [];
  const cSteel = [];
  const cGlass = [];
  const cInlay = [];
  const cLamp = [];
  const cCyan = [];
  const cViolet = [];
  const cPaper = [];

  // =========================================================================
  // 1. НЕСУЩИЙ КАРКАС 2-ГО ЭТАЖА: ЧЕРНОВАЯ ПЛИТА (ВЕРХ y = 0.240) + 4 СИММЕТРИЧНЫЕ ОПОРЫ
  // =========================================================================
  const deckSides = seg(36, 22);
  const DECK_OUTER_R = 5.18;
  const DECK_INNER_R = 4.86;
  const DECK_TOP_Y = 0.240;

  // Приёмная горловина техно-лифта под палубой 2-го этажа
  pushGeo(shellStruct, new THREE.CylinderGeometry(2.38, 1.96, 0.34, seg(20, 14)), 0, -0.17, 0, 0, 0, 0, 0xc8d0dc);
  pushGeo(shellSteel, new THREE.TorusGeometry(2.16, 0.046, 6, seg(28, 18)), 0, -0.24, 0, Math.PI * 0.5, 0, 0);

  // Черновая силовая плита палубы: высота 0.24 при y = 0.12 => верх строго на y = 0.240 (ниже паркета y = 0.250!)
  pushGeo(shellStruct, new THREE.CylinderGeometry(DECK_OUTER_R - 0.04, DECK_OUTER_R, 0.24, deckSides), 0, 0.12, 0, 0, 0, 0, 0xd4dbe5);
  pushGeo(shellStruct, new THREE.CylinderGeometry(DECK_OUTER_R - 0.36, DECK_OUTER_R - 0.16, 0.16, deckSides), 0, -0.08, 0, 0, 0, 0, 0xbec7d4);

  // Кольцевой подплатформенный ригель и 8 радиальных несущих балок (чистые BoxGeometry вместо chamfered)
  const RING_GIRDER_R = 4.56;
  const RING_GIRDER_Y = -0.24;
  pushGeo(shellStruct, new THREE.TorusGeometry(RING_GIRDER_R, 0.18, 8, seg(36, 22)), 0, RING_GIRDER_Y, 0, Math.PI * 0.5, 0, 0, 0xc4cdd9);
  pushGeo(shellSteel, new THREE.TorusGeometry(RING_GIRDER_R, 0.036, 6, seg(36, 22)), 0, RING_GIRDER_Y - 0.18, 0, Math.PI * 0.5, 0, 0);

  for (let i = 0; i < 8; i++) {
    const a = (i / 8) * Math.PI * 2;
    const midR = 3.30;
    pushGeo(
      shellStruct,
      new THREE.BoxGeometry(0.22, 0.20, 2.48),
      Math.sin(a) * midR,
      -0.18,
      Math.cos(a) * midR,
      0,
      a,
      0,
      0xcad3df
    );
  }

  // 4 СПОКОЙНЫЕ СИММЕТРИЧНЫЕ АРХИТЕКТУРНЫЕ ОПОРЫ В СИЛОВЫХ УГЛАХ 1-ГО ЭТАЖА
  // Не перекрывают шахту лифта, задний отсек договора и выдвижную стену со щитом SECUDEX!
  const COL_FOOT_Y = -FINANCIAL_FLOOR2_BASE_Y;
  const COL_BRACKET_Y = -1.65; // y = 5.45 от пола 1-го этажа -> плавное сведение консольных подкосов к 7.10
  const COL_TOP_Y = -0.22;
  const COL_H = COL_TOP_Y - COL_FOOT_Y;
  const COL_MID_Y = COL_FOOT_Y + COL_H * 0.5;

  const SYMMETRIC_COLUMNS = [
    { x: -2.36, z: 1.48 },   // Передняя левая опора (вдоль внешнего контура левой стороны)
    { x: -2.36, z: -3.65 },  // Задняя левая опора
    { x: 4.92, z: 1.24 },    // Передняя правая опора (по внешнему контуру правого блока)
    { x: 4.92, z: -1.52 },   // Задняя правая опора
  ];

  for (const col of SYMMETRIC_COLUMNS) {
    const cx = col.x;
    const cz = col.z;
    const radialDist = Math.hypot(cx, cz);
    const dirToCenterX = radialDist > 1e-4 ? -cx / radialDist : 0;
    const dirToCenterZ = radialDist > 1e-4 ? -cz / radialDist : -1;
    const yaw = Math.atan2(dirToCenterX, dirToCenterZ);

    // 1) Монолитный башмак-фундамент строго на полу 1-го этажа (minY = -FINANCIAL_FLOOR2_BASE_Y)
    pushGeo(shellStruct, new THREE.BoxGeometry(0.62, 0.24, 0.62), cx, COL_FOOT_Y + 0.12, cz, 0, 0, 0, 0xc2cbd7);
    pushGeo(shellStruct, new THREE.BoxGeometry(0.48, 0.24, 0.48), cx, COL_FOOT_Y + 0.36, cz, 0, 0, 0, 0xd2dae4);
    pushGeo(shellSteel, new THREE.BoxGeometry(0.54, 0.04, 0.54), cx, COL_FOOT_Y + 0.25, cz);

    // 2) Гладкий архитектурный ствол колонны без техно-паттерна и без неоновых полосок
    pushGeo(shellStruct, new THREE.BoxGeometry(0.36, COL_H - 0.50, 0.36), cx, COL_MID_Y + 0.06, cz, 0, 0, 0, 0xd8dfe8);
    // Сдержанные стальные обжимные пояса по высоте
    for (const frac of [0.34, 0.68]) {
      const ry = COL_FOOT_Y + COL_H * frac;
      pushGeo(shellSteel, new THREE.BoxGeometry(0.42, 0.055, 0.42), cx, ry, cz);
    }

    // 3) Капитель и наклонный консольный подкос от y = 5.45 (-1.65) к опорному кольцевому ригелю 2-го этажа (7.10)
    const targetR = Math.min(RING_GIRDER_R, radialDist > 3.6 ? RING_GIRDER_R : radialDist * 0.85);
    const tx = (cx / radialDist) * targetR;
    const tz = (cz / radialDist) * targetR;
    const topJointX = cx + (tx - cx) * 0.45;
    const topJointZ = cz + (tz - cz) * 0.45;

    // Вертикальный участок опоры доходит до кронштейна у y = -1.65, выше идут строгие наклонные подкосы к плите/ригелю
    pushGeo(shellStruct, new THREE.BoxGeometry(0.48, 0.22, 0.48), cx, COL_BRACKET_Y, cz, 0, 0, 0, 0xc8d1dd);
    pushGeo(shellSteel, new THREE.BoxGeometry(0.52, 0.045, 0.52), cx, COL_BRACKET_Y + 0.11, cz);

    // Главный силовой подкос к кольцевому ригелю 2-го этажа
    pushStrutBetween(
      shellStruct,
      new THREE.BoxGeometry(0.24, 1.0, 0.24),
      cx, COL_BRACKET_Y + 0.04, cz,
      tx, RING_GIRDER_Y + 0.04, tz,
      0xcfd7e2
    );
    // Вспомогательная верхняя полка-консоль к краю плиты перекрытия
    pushStrutBetween(
      shellSteel,
      new THREE.BoxGeometry(0.08, 1.0, 0.12),
      cx, COL_BRACKET_Y + 0.12, cz,
      topJointX, -0.06, topJointZ
    );
    // Верхняя приёмная подушка в точке стыка с плитой/ригелем
    pushGeo(shellStruct, new THREE.BoxGeometry(0.52, 0.20, 0.52), tx, RING_GIRDER_Y + 0.06, tz, 0, yaw, 0, 0xc6cfd9);
  }

  // =========================================================================
  // 2. ИНТЕРЬЕР ПАЛУБЫ: ОТКРЫТЫЙ ОРЕХОВЫЙ ПАРКЕТ (y = 0.250), ВНЕШНИЙ БОРТИК И ВРЕЗНЫЕ КОЛЬЦА
  // =========================================================================
  // Внешний металлический бортик строго по кольцу r = 4.86..5.14 на отметке верха y = 0.256 (вокруг паркета!)
  const rimShape = new THREE.Shape();
  rimShape.absarc(0, 0, DECK_OUTER_R - 0.04, 0, Math.PI * 2, false);
  const rimHole = new THREE.Path();
  rimHole.absarc(0, 0, DECK_INNER_R, 0, Math.PI * 2, true);
  rimShape.holes.push(rimHole);
  const rimGeo = new THREE.ExtrudeGeometry(rimShape, {
    depth: 0.022,
    bevelEnabled: false,
    curveSegments: seg(36, 22),
  });
  pushGeo(cStruct, rimGeo, 0, 0.256, 0, Math.PI * 0.5, 0, 0, 0xcbd3de);
  pushGeo(cSteel, new THREE.TorusGeometry(DECK_INNER_R + 0.015, 0.018, 6, seg(40, 24)), 0, 0.256, 0, Math.PI * 0.5, 0, 0);
  pushGeo(cSteel, new THREE.TorusGeometry(DECK_OUTER_R - 0.04, 0.024, 6, seg(40, 24)), 0, 0.246, 0, Math.PI * 0.5, 0, 0);

  // Открытый паркетный пол Зала суда ровно на y = 0.250 (выше черновой плиты y = 0.240!)
  const woodDeckMesh = new THREE.Mesh(new THREE.CircleGeometry(DECK_INNER_R, seg(44, 24)), woodDeckMat);
  woodDeckMesh.name = 'FinancialCourtroomWoodTileFloor';
  woodDeckMesh.rotation.x = -Math.PI * 0.5;
  woodDeckMesh.position.set(0, 0.250, 0);
  courtroomInteriorGroup.add(woodDeckMesh);

  // Спокойные врезные сатиново-бронзовые кольца вокруг (0, 0) на y = 0.252..0.254 с polygonOffset (без кислотного неона)
  for (const [rRing, halfW, ringY] of [
    [1.48, 0.028, 0.252],
    [2.16, 0.024, 0.2525],
    [2.90, 0.024, 0.253],
    [3.84, 0.026, 0.2535],
  ]) {
    pushGeo(cInlay, new THREE.RingGeometry(rRing - halfW, rRing + halfW, seg(44, 24)), 0, ringY, 0, -Math.PI * 0.5, 0, 0);
  }

  // =========================================================================
  // 2.1 ВНЕШНЯЯ ПРИСТЫКОВАННАЯ ПЛОЩАДКА-БАЛКОН СПРАВА ДЛЯ СТОЛБА «ВЕРНУТЬСЯ НАЗАД»
  //     Координаты (4.68, 2.10), верх строго y = 0.250 (вровень с паркетом, целиком в кадре 16:9)
  // =========================================================================
  const BALCONY_X = 4.68;
  const BALCONY_Z = 2.10;
  const BALCONY_YAW = Math.atan2(-BALCONY_X, -BALCONY_Z);
  const balconyDist = Math.hypot(BALCONY_X, BALCONY_Z);
  const bDirX = BALCONY_X / balconyDist;
  const bDirZ = BALCONY_Z / balconyDist;

  // Восьмигранная площадка-балкон (верх ровно y = 0.250, толщина 0.24)
  pushGeo(cStruct, new THREE.CylinderGeometry(0.80, 0.84, 0.24, 8), BALCONY_X, 0.130, BALCONY_Z, 0, BALCONY_YAW + Math.PI / 8, 0, 0xcad2de);
  pushGeo(cSteel, new THREE.TorusGeometry(0.80, 0.020, 6, 16), BALCONY_X, 0.250, BALCONY_Z, Math.PI * 0.5, 0, 0);
  // Соединительная перемычка к круглой палубе (чистый графит без бликующей верхней стальной пластины)
  const bridgeMidR = (DECK_OUTER_R - 0.36 + balconyDist - 0.36) * 0.5;
  pushGeo(cStruct, new THREE.BoxGeometry(0.96, 0.24, 0.82), bDirX * bridgeMidR, 0.130, bDirZ * bridgeMidR, 0, BALCONY_YAW, 0, 0xc4cdd9);
  // Нижняя силовая консольная подпорка балкона к кольцевому ригелю палубы (0 левитации!)
  pushStrutBetween(
    shellStruct,
    new THREE.BoxGeometry(0.24, 1.0, 0.24),
    bDirX * (RING_GIRDER_R - 0.12), RING_GIRDER_Y, bDirZ * (RING_GIRDER_R - 0.12),
    BALCONY_X, 0.02, BALCONY_Z,
    0xc4cdd9
  );

  // =========================================================================
  // 3. ОБЛЕГЧЁННЫЙ ДВУХЪЯРУСНЫЙ АМФИТЕАТР: ДЕРЕВЯННЫЕ СТОЛЫ + МАТОВЫЕ КОЖАНЫЕ КРЕСЛА
  // =========================================================================
  function pushCouncilDeskSegment(cx, cy, cz, yaw, width = 0.92) {
    const fwdX = Math.sin(yaw);
    const fwdZ = Math.cos(yaw);
    // Спокойная тумба стола (архитектурный графит) + чистое стекло
    pushGeo(cStruct, new THREE.BoxGeometry(width, 0.72, 0.11), cx + fwdX * 0.20, cy + 0.36, cz + fwdZ * 0.20, 0, yaw, 0, 0xcbd3de);
    pushGeo(cGlass, new THREE.BoxGeometry(width - 0.14, 0.42, 0.028), cx + fwdX * 0.25, cy + 0.38, cz + fwdZ * 0.25, 0, yaw, 0);
    // Натуральная деревянная столешница ореха + тонкая матово-стальная фаска (БЕЗ неоновых лент!)
    pushGeo(cWood, new THREE.BoxGeometry(width + 0.04, 0.058, 0.46), cx, cy + 0.74, cz, 0.04, yaw, 0, null, _triplanarWood);
    pushGeo(cSteel, new THREE.BoxGeometry(width + 0.05, 0.022, 0.036), cx + fwdX * 0.22, cy + 0.752, cz + fwdZ * 0.22, 0, yaw, 0);
    // Компактный стеклянный монитор заседателя на тонкой стальной ножке
    pushGeo(cSteel, new THREE.BoxGeometry(0.05, 0.10, 0.04), cx + fwdX * 0.06, cy + 0.805, cz + fwdZ * 0.06, -0.30, yaw, 0);
    pushGeo(cGlass, new THREE.BoxGeometry(0.26, 0.16, 0.016), cx + fwdX * 0.05, cy + 0.875, cz + fwdZ * 0.05, -0.40, yaw, 0);
  }

  function pushCourtChair(cx, cy, cz, yaw) {
    const fwdX = Math.sin(yaw);
    const fwdZ = Math.cos(yaw);
    const rightX = Math.cos(yaw);
    const rightZ = -Math.sin(yaw);

    // Облегчённая опора кресла (6-гранные цилиндры, матовая сталь)
    pushGeo(cSteel, new THREE.CylinderGeometry(0.045, 0.17, 0.05, 6), cx, cy + 0.025, cz);
    pushGeo(cSteel, new THREE.CylinderGeometry(0.038, 0.044, 0.22, 6), cx, cy + 0.155, cz);

    // Чистая матовая кожа: сиденье, высокая спинка, подголовник и мягкие накладки подлокотников
    pushGeo(cLeather, new THREE.BoxGeometry(0.52, 0.10, 0.50), cx, cy + 0.295, cz, -0.03, yaw, 0);
    const backX = cx - fwdX * 0.23;
    const backZ = cz - fwdZ * 0.23;
    pushGeo(cLeather, new THREE.BoxGeometry(0.50, 0.62, 0.09), backX, cy + 0.64, backZ, -0.14, yaw, 0);
    pushGeo(cLeather, new THREE.BoxGeometry(0.36, 0.18, 0.08), backX - fwdX * 0.045, cy + 1.05, backZ - fwdZ * 0.045, -0.06, yaw, 0);

    for (const s of [-1, 1]) {
      const ax = cx + rightX * s * 0.27;
      const az = cz + rightZ * s * 0.27;
      pushGeo(cSteel, new THREE.BoxGeometry(0.036, 0.18, 0.04), ax, cy + 0.39, az, 0, yaw, 0);
      pushGeo(cLeather, new THREE.BoxGeometry(0.056, 0.045, 0.36), ax, cy + 0.49, az, 0, yaw, 0);
    }
  }

  // Первый ярус амфитеатра (4 места слева + 4 места справа, строго на паркете y = 0.250)
  const INNER_ANGLES = [-0.54, -0.19, 0.16, 0.51];
  for (const side of [-1, 1]) {
    for (const ang of INNER_ANGLES) {
      const deskR = 2.74;
      const chairR = 3.32;
      const dx = side * Math.cos(ang) * deskR;
      const dz = 0.14 + Math.sin(ang) * deskR;
      const cx = side * Math.cos(ang) * chairR;
      const cz = 0.14 + Math.sin(ang) * chairR;
      const yaw = Math.atan2(-cx, -0.20 - cz);
      pushCouncilDeskSegment(dx, 0.250, dz, yaw, 0.88);
      pushCourtChair(cx, 0.250, cz, yaw);
    }
  }

  // Второй возвышенный ярус амфитеатра (5 мест слева + 5 мест справа = 18 мест амфитеатра)
  const OUTER_ANGLES = [-0.66, -0.35, -0.04, 0.27, 0.58];
  for (const side of [-1, 1]) {
    for (const ang of OUTER_ANGLES) {
      const tierR = 4.18;
      const deskR = 3.88;
      const chairR = 4.40;
      const tx = side * Math.cos(ang) * tierR;
      const tz = 0.14 + Math.sin(ang) * tierR;
      const dx = side * Math.cos(ang) * deskR;
      const dz = 0.14 + Math.sin(ang) * deskR;
      const cx = side * Math.cos(ang) * chairR;
      const cz = 0.14 + Math.sin(ang) * chairR;
      const yaw = Math.atan2(-cx, -0.20 - cz);
      pushGeo(cStruct, new THREE.BoxGeometry(1.06, 0.26, 1.04), tx, 0.380, tz, 0, yaw, 0, 0xc3ccd8);
      pushGeo(cSteel, new THREE.BoxGeometry(1.04, 0.024, 0.04), dx, 0.512, dz, 0, yaw, 0);
      pushCouncilDeskSegment(dx, 0.510, dz, yaw, 0.94);
      pushCourtChair(cx, 0.510, cz, yaw);
    }
  }

  // Облегчённая стеклянно-стальная балюстрада ограждения амфитеатра по бокам палубы
  for (const side of [-1, 1]) {
    const BAL_ANGLES = [-0.82, -0.48, -0.14, 0.20, 0.54, 0.86];
    for (let i = 0; i < BAL_ANGLES.length; i++) {
      const ang = BAL_ANGLES[i];
      const br = 4.86;
      const bx = side * Math.cos(ang) * br;
      const bz = 0.10 + Math.sin(ang) * br;
      const byaw = Math.atan2(-bx, -bz);
      pushGeo(cSteel, new THREE.BoxGeometry(0.075, 0.94, 0.075), bx, 0.72, bz, 0, byaw, 0);
      if (i < BAL_ANGLES.length - 1) {
        const nextAng = BAL_ANGLES[i + 1];
        const midAng = (ang + nextAng) * 0.5;
        const mx = side * Math.cos(midAng) * br;
        const mz = 0.10 + Math.sin(midAng) * br;
        const myaw = Math.atan2(-mx, -mz);
        pushGeo(cGlass, new THREE.BoxGeometry(1.52, 0.72, 0.028), mx, 0.71, mz, 0, myaw, 0);
        pushGeo(cSteel, new THREE.BoxGeometry(1.60, 0.044, 0.08), mx, 1.17, mz, 0, myaw, 0);
      }
    }
  }

  // =========================================================================
  // 4. КОНСОЛЬНАЯ ТРИБУНА СУДЬИ (НАТУРАЛЬНЫЙ ОРЕХ + ГРАФИТ + СТЕКЛО, БЕЗ ЛЕСТНИЦЫ)
  //    И ПОЛУКРУГЛАЯ ЗАДНЯЯ КОЛОННАДА С КАРНИЗОМ СТРОГО ЗА ТРИБУНОЙ (z < 1.0)
  // =========================================================================
  const JUDGE_DECK_Y = 1.62;
  const JUDGE_Z = -3.26;

  // Консольная платформа трибуны судьи (без неона)
  pushGeo(cStruct, createChamferedBoxGeometry(5.32, 0.28, 2.04, { corner: 0.14, edge: 0.022 }), 0, JUDGE_DECK_Y, JUDGE_Z, 0, 0, 0, 0xd0d8e2);
  pushGeo(cStruct, new THREE.BoxGeometry(4.60, 0.20, 1.58), 0, JUDGE_DECK_Y - 0.24, JUDGE_Z - 0.14, 0, 0, 0, 0xc0c9d6);
  pushGeo(cSteel, new THREE.BoxGeometry(5.10, 0.046, 0.12), 0, JUDGE_DECK_Y + 0.15, JUDGE_Z + 0.98);

  // Два боковых наклонных силовых пилона под консолью трибуны (центр чист — без лестницы)
  for (const sx of [-1, 1]) {
    pushGeo(cStruct, new THREE.BoxGeometry(0.42, 1.72, 0.58), sx * 2.34, 0.94, JUDGE_Z + 0.18, 0, 0, sx * 0.18, 0xc8d1dd);
    pushGeo(cSteel, new THREE.BoxGeometry(0.08, 1.54, 0.10), sx * 2.16, 0.96, JUDGE_Z + 0.46, 0, 0, sx * 0.18);
  }

  // Главный стол Верховного арбитра: фасад и столешница из натурального ореха + стеклянная вставка + стальная фаска
  pushGeo(cWood, createChamferedBoxGeometry(3.64, 0.96, 0.80, { corner: 0.10, edge: 0.02 }), 0, JUDGE_DECK_Y + 0.64, JUDGE_Z + 0.42, 0, 0, 0, null, _triplanarWood);
  pushGeo(cGlass, new THREE.BoxGeometry(2.92, 0.50, 0.036), 0, JUDGE_DECK_Y + 0.64, JUDGE_Z + 0.82);
  pushGeo(cWood, createChamferedBoxGeometry(3.92, 0.11, 1.02, { corner: 0.08, edge: 0.016 }), 0, JUDGE_DECK_Y + 1.15, JUDGE_Z + 0.42, 0, 0, 0, null, _triplanarWood);
  pushGeo(cSteel, new THREE.BoxGeometry(3.76, 0.04, 0.09), 0, JUDGE_DECK_Y + 1.21, JUDGE_Z + 0.90);

  // Боковые судейские крылья-консоли секретариата (орех + стальная кромка)
  for (const sx of [-1, 1]) {
    pushGeo(cWood, new THREE.BoxGeometry(0.92, 0.82, 0.68), sx * 2.18, JUDGE_DECK_Y + 0.54, JUDGE_Z + 0.28, 0, -sx * 0.28, 0, null, _triplanarWood);
    pushGeo(cSteel, new THREE.BoxGeometry(0.96, 0.036, 0.72), sx * 2.18, JUDGE_DECK_Y + 0.96, JUDGE_Z + 0.28, 0, -sx * 0.28, 0);
  }

  // Высокое кожаное кресло судьи в центре трибуны + стеклянные мониторы
  pushGeo(cLeather, new THREE.BoxGeometry(0.76, 0.14, 0.60), 0, JUDGE_DECK_Y + 0.52, JUDGE_Z - 0.14);
  pushGeo(cLeather, new THREE.BoxGeometry(0.78, 1.18, 0.16), 0, JUDGE_DECK_Y + 1.08, JUDGE_Z - 0.36, -0.07, 0, 0);
  pushGeo(cSteel, new THREE.BoxGeometry(0.80, 0.055, 0.10), 0, JUDGE_DECK_Y + 1.66, JUDGE_Z - 0.40);
  for (const mx of [-0.52, 0.52]) {
    pushGeo(cGlass, new THREE.BoxGeometry(0.40, 0.23, 0.018), mx, JUDGE_DECK_Y + 1.32, JUDGE_Z + 0.56, -0.34, 0, 0);
    pushGeo(cSteel, new THREE.BoxGeometry(0.06, 0.11, 0.06), mx, JUDGE_DECK_Y + 1.23, JUDGE_Z + 0.52);
  }

  // Задняя полукруглая архитектурная колоннада строго за трибуной и экранами (z < 1.0)
  // Верхний карниз физически опирается на 6 задних пилястр и НЕ перекрывает верх кадра спереди!
  const PILASTERS = [
    [-4.12, -1.96],
    [-3.18, -3.52],
    [-1.48, -4.46],
    [1.48, -4.46],
    [3.18, -3.52],
    [4.12, -1.96],
  ];
  const CORNICE_Y = 5.36;
  for (const [kx, kz] of PILASTERS) {
    const pyaw = Math.atan2(-kx, -kz);
    pushGeo(cStruct, new THREE.BoxGeometry(0.34, 5.10, 0.38), kx, 2.80, kz, 0, pyaw, 0, 0xcad2de);
    pushGeo(cSteel, new THREE.BoxGeometry(0.07, 4.90, 0.08), kx * 0.955, 2.80, kz * 0.955, 0, pyaw, 0);
    pushGeo(cStruct, new THREE.BoxGeometry(0.46, 0.18, 0.46), kx, CORNICE_Y - 0.09, kz, 0, pyaw, 0, 0xd4dce6);
  }
  // Сегментированный верхний карниз строго вдоль задней дуги от 1-й до 6-й пилястры
  for (let i = 0; i < PILASTERS.length - 1; i++) {
    const [x0, z0] = PILASTERS[i];
    const [x1, z1] = PILASTERS[i + 1];
    const dx = x1 - x0;
    const dz = z1 - z0;
    const segLen = Math.hypot(dx, dz) + 0.24;
    const mx = (x0 + x1) * 0.5;
    const mz = (z0 + z1) * 0.5;
    const segYaw = Math.atan2(dx, dz);
    pushGeo(cStruct, new THREE.BoxGeometry(0.40, 0.24, segLen), mx, CORNICE_Y + 0.06, mz, 0, segYaw, 0, 0xd4dbe5);
    pushGeo(cSteel, new THREE.BoxGeometry(0.44, 0.04, segLen), mx, CORNICE_Y - 0.06, mz, 0, segYaw, 0);
  }

  // =========================================================================
  // 5. ЦЕНТРАЛЬНЫЙ 3D-ПЮПИТР С РАСКРЫТЫМ ДОГОВОРОМ И ТЁПЛО-БЕЛОЙ ЛАМПОЙ ЧТЕНИЯ
  // =========================================================================
  const LECTERN_Z = 0.54;
  pushGeo(cStruct, createChamferedBoxGeometry(1.72, 0.14, 1.24, { corner: 0.12, edge: 0.02 }), 0, 0.32, LECTERN_Z, 0, 0, 0, 0xcbd3de);
  pushGeo(cStruct, createChamferedBoxGeometry(1.38, 0.11, 0.98, { corner: 0.09, edge: 0.016 }), 0, 0.45, LECTERN_Z, 0, 0, 0, 0xd5dce6);
  pushGeo(cSteel, new THREE.BoxGeometry(1.76, 0.032, 1.28), 0, 0.264, LECTERN_Z);

  pushGeo(cStruct, createChamferedBoxGeometry(1.00, 1.16, 0.80, { corner: 0.09, edge: 0.02 }), 0, 1.09, LECTERN_Z, 0, 0, 0, 0xd0d8e2);
  for (const sx of [-1, 1]) {
    pushGeo(cSteel, new THREE.BoxGeometry(0.065, 1.12, 0.10), sx * 0.49, 1.09, LECTERN_Z + 0.38);
  }

  const DESK_Y = 1.72;
  const DESK_TILT_X = 0.42;
  // Ложемент пюпитра из натурального ореха + стеклянная защита + стальная упорная планка
  pushGeo(cWood, createChamferedBoxGeometry(2.46, 0.10, 1.62, { corner: 0.08, edge: 0.018 }), 0, DESK_Y, LECTERN_Z + 0.04, DESK_TILT_X, 0, 0, null, _triplanarWood);
  pushGeo(cGlass, new THREE.BoxGeometry(2.34, 0.022, 1.52), 0, DESK_Y + 0.058, LECTERN_Z + 0.04, DESK_TILT_X, 0, 0);
  pushGeo(cSteel, new THREE.BoxGeometry(2.50, 0.048, 0.075), 0, DESK_Y - 0.33, LECTERN_Z + 0.79, DESK_TILT_X, 0, 0);

  // Спокойная тёпло-белая лампа чтения над договором (без голубого неона!)
  pushGeo(cSteel, new THREE.BoxGeometry(0.045, 0.32, 0.045), -0.78, DESK_Y + 0.42, LECTERN_Z - 0.66, DESK_TILT_X, 0, 0);
  pushGeo(cSteel, new THREE.BoxGeometry(0.045, 0.32, 0.045), 0.78, DESK_Y + 0.42, LECTERN_Z - 0.66, DESK_TILT_X, 0, 0);
  pushGeo(cSteel, new THREE.BoxGeometry(1.74, 0.044, 0.085), 0, DESK_Y + 0.56, LECTERN_Z - 0.60, DESK_TILT_X, 0, 0);
  pushGeo(cLamp, new THREE.BoxGeometry(1.56, 0.018, 0.026), 0, DESK_Y + 0.535, LECTERN_Z - 0.57, DESK_TILT_X, 0, 0);

  const openBookGroup = new THREE.Group();
  openBookGroup.name = 'FinancialCourtroomOpenBook';
  openBookGroup.position.set(0, DESK_Y + 0.072, LECTERN_Z + 0.04);
  openBookGroup.rotation.x = DESK_TILT_X;
  courtroomInteriorGroup.add(openBookGroup);

  const PAGE_W = 0.99;
  const PAGE_H = 1.36;
  const WING_ANGLE = 0.068;
  const WING_CENTER_X = 0.515;

  const bookCoverParts = [];
  pushGeo(bookCoverParts, new THREE.BoxGeometry(1.06, 0.032, 1.44), -0.535, 0.016, 0, 0, 0, -WING_ANGLE, 0xb8c2cf);
  pushGeo(bookCoverParts, new THREE.BoxGeometry(1.06, 0.032, 1.44), 0.535, 0.016, 0, 0, 0, WING_ANGLE, 0xb8c2cf);
  pushGeo(bookCoverParts, new THREE.BoxGeometry(0.13, 0.044, 1.45), 0, 0.008, 0, 0, 0, 0, 0xcad2de);

  const STACK_STEPS = 6;
  const STACK_TOTAL_THICK = 0.156;
  const layerH = STACK_TOTAL_THICK / STACK_STEPS;
  const LAYER_COLORS = [0xc2cbd8, 0xcbd4e0, 0xd4dce7, 0xdde4ee, 0xe5ebf3, 0xedf2f8];

  for (const side of [-1, 1]) {
    for (let k = 0; k < STACK_STEPS; k++) {
      const frac = k / (STACK_STEPS - 1);
      const stepW = PAGE_W + (1 - frac) * 0.024;
      const stepD = PAGE_H + (1 - frac) * 0.018;
      const yOff = 0.040 + k * layerH;
      const xOff = side * (WING_CENTER_X + (1 - frac) * 0.008);
      pushGeo(
        cPaper,
        new THREE.BoxGeometry(stepW, layerH * 0.98, stepD),
        xOff,
        yOff,
        0,
        0,
        0,
        side * WING_ANGLE,
        LAYER_COLORS[k]
      );
    }
  }

  const bookCoverMesh = new THREE.Mesh(mergePreparedGeometries(bookCoverParts), courtStructMat);
  bookCoverMesh.name = 'FinancialCourtroomBookCover';
  const bookPaperMesh = new THREE.Mesh(mergePreparedGeometries(cPaper), paperStackMat);
  bookPaperMesh.name = 'FinancialCourtroomBookPageStacks';
  openBookGroup.add(bookCoverMesh, bookPaperMesh);

  // Выпрямленные чёткие страницы договора № 27/ПР-2024 (без Bloom, чистый MeshBasicMaterial)
  // Тёпло-бумажный DataTexture-плейсхолдер 1x1 + отслеживание загрузки, чтобы страницы никогда не мигали чёрным!
  const paperFallbackTex = new THREE.DataTexture(new Uint8Array([228, 232, 238, 255]), 1, 1, THREE.RGBAFormat);
  paperFallbackTex.colorSpace = THREE.SRGBColorSpace;
  paperFallbackTex.needsUpdate = true;

  let leftPageLoaded = typeof document === 'undefined';
  let rightPageLoaded = typeof document === 'undefined';
  const leftPageMat = new THREE.MeshBasicMaterial({
    map: paperFallbackTex,
    color: 0xd8dee8,
    toneMapped: true,
  });
  const rightPageMat = new THREE.MeshBasicMaterial({
    map: paperFallbackTex,
    color: 0xd8dee8,
    toneMapped: true,
  });

  const textureLoader = typeof document !== 'undefined' ? new THREE.TextureLoader() : null;
  let leftPageTex = null;
  let rightPageTex = null;
  if (textureLoader) {
    leftPageTex = textureLoader.load(
      DEFAULT_PAGE1_URL,
      (tex) => {
        configureCrispTexture(tex, maxAnisotropy, true);
        leftPageMat.map = tex;
        leftPageMat.needsUpdate = true;
        renderer?.initTexture?.(tex);
        leftPageLoaded = true;
      },
      undefined,
      () => { leftPageLoaded = true; }
    );
    configureCrispTexture(leftPageTex, maxAnisotropy, true);
    rightPageTex = textureLoader.load(
      DEFAULT_PAGE2_URL,
      (tex) => {
        configureCrispTexture(tex, maxAnisotropy, true);
        rightPageMat.map = tex;
        rightPageMat.needsUpdate = true;
        renderer?.initTexture?.(tex);
        rightPageLoaded = true;
      },
      undefined,
      () => { rightPageLoaded = true; }
    );
    configureCrispTexture(rightPageTex, maxAnisotropy, true);
  }

  function arePagesReady() {
    return leftPageLoaded && rightPageLoaded;
  }

  const pagePlaneGeo = new THREE.PlaneGeometry(PAGE_W, PAGE_H);
  const topStackCenterY = 0.040 + (STACK_STEPS - 1) * layerH;
  const normalOffset = layerH * 0.5 + 0.0025;
  const cosW = Math.cos(WING_ANGLE);
  const sinW = Math.sin(WING_ANGLE);

  const leftPageMesh = new THREE.Mesh(pagePlaneGeo, leftPageMat);
  leftPageMesh.name = 'FinancialCourtroomPageLeft';
  leftPageMesh.rotation.order = 'ZXY';
  leftPageMesh.position.set(-WING_CENTER_X + sinW * normalOffset, topStackCenterY + cosW * normalOffset, 0);
  leftPageMesh.rotation.set(-Math.PI * 0.5, 0, -WING_ANGLE);

  const rightPageMesh = new THREE.Mesh(pagePlaneGeo, rightPageMat);
  rightPageMesh.name = 'FinancialCourtroomPageRight';
  rightPageMesh.rotation.order = 'ZXY';
  rightPageMesh.position.set(WING_CENTER_X - sinW * normalOffset, topStackCenterY + cosW * normalOffset, 0);
  rightPageMesh.rotation.set(-Math.PI * 0.5, 0, WING_ANGLE);

  // Откалиброванная красная сканер-рамка пропущенного 4-го риска (п. 3.2 «включает, но не ограничивается…»):
  // v ∈ [83.2%, 95.2%] на contract-page-1.webp → центр y = -0.390 * PAGE_H, высота 0.132 * PAGE_H, уголковые скобы без мутной заливки!
  const missedRiskGroup = new THREE.Group();
  missedRiskGroup.name = 'FinancialCourtroomMissedRiskHighlight';
  const mrW = PAGE_W * 0.85;
  const mrH = PAGE_H * 0.132;
  const mrT = 0.009;
  const mrCornerT = 0.018;
  const mrArmX = 0.068;
  const mrArmY = 0.046;
  const mrHw = mrW * 0.5;
  const mrHh = mrH * 0.5;
  const mrBorderParts = [];
  pushGeo(mrBorderParts, new THREE.BoxGeometry(mrW, mrT, 0.005), 0, mrHh, 0);
  pushGeo(mrBorderParts, new THREE.BoxGeometry(mrW, mrT, 0.005), 0, -mrHh, 0);
  pushGeo(mrBorderParts, new THREE.BoxGeometry(mrT, mrH + mrT, 0.005), -mrHw, 0, 0);
  pushGeo(mrBorderParts, new THREE.BoxGeometry(mrT, mrH + mrT, 0.005), mrHw, 0, 0);
  for (const sx of [-1, 1]) {
    for (const sy of [-1, 1]) {
      pushGeo(mrBorderParts, new THREE.BoxGeometry(mrArmX, mrCornerT, 0.008), sx * (mrHw - mrArmX * 0.5 + 0.004), sy * (mrHh + 0.002), 0.002);
      pushGeo(mrBorderParts, new THREE.BoxGeometry(mrCornerT, mrArmY, 0.008), sx * (mrHw + 0.002), sy * (mrHh - mrArmY * 0.5 + 0.004), 0.002);
    }
  }
  const missedRiskBorderMat = new THREE.MeshBasicMaterial({
    color: 0xff2442,
    transparent: true,
    opacity: 0.94,
    depthWrite: false,
    toneMapped: false,
  });
  const missedRiskBorderMesh = new THREE.Mesh(mergePreparedGeometries(mrBorderParts), missedRiskBorderMat);
  missedRiskGroup.add(missedRiskBorderMesh);
  missedRiskGroup.position.set(0, -PAGE_H * 0.390, 0.006);
  leftPageMesh.add(missedRiskGroup);

  openBookGroup.add(leftPageMesh, rightPageMesh);

  // Сдержанная эмблема весов на фронтальной грани стойки центрального пюпитра
  const lecternEmblemTex = createLecternEmblemTexture(maxAnisotropy);
  const lecternEmblemMat = new THREE.MeshBasicMaterial({
    ...(lecternEmblemTex ? { map: lecternEmblemTex } : { color: 0xd6c3a5 }),
    transparent: true,
    opacity: 0.90,
    toneMapped: true,
  });
  const lecternEmblemMesh = new THREE.Mesh(new THREE.PlaneGeometry(0.54, 0.54), lecternEmblemMat);
  lecternEmblemMesh.name = 'FinancialCourtroomLecternEmblem';
  lecternEmblemMesh.position.set(0, 1.09, LECTERN_Z + 0.415);
  courtroomInteriorGroup.add(lecternEmblemMesh);

  // =========================================================================
  // 6. ТРИ ЗАСТЕКЛЁННЫЕ НИШИ-ЭКРАНА С 3D-ВЕСАМИ И 3D-МОЛОТАМИ (ТОЧЕЧНЫЙ АКЦЕНТ SECUDEX)
  // =========================================================================
  const bayBackdropMat = new THREE.MeshBasicMaterial({
    color: 0x0b0f1c,
    transparent: true,
    opacity: 0.92,
  });

  function buildTechBayFrame(name, width, height, px, py, pz, ry) {
    const _bm = new THREE.Matrix4();
    const _bq = new THREE.Quaternion().setFromEuler(new THREE.Euler(0, ry, 0));
    const _bp = new THREE.Vector3(px, py, pz);
    const _bs = new THREE.Vector3(1, 1, 1);
    const bayMat = new THREE.Matrix4().compose(_bp, _bq, _bs);
    const _loc = new THREE.Matrix4();

    const addLocal = (bucket, geo, lx, ly, lz, rx = 0, rly = 0, rz = 0, col = null) => {
      _e.set(rx, rly, rz);
      _q.setFromEuler(_e);
      _p.set(lx, ly, lz);
      _loc.compose(_p, _q, _bs);
      _bm.multiplyMatrices(bayMat, _loc);
      pushGeoMatrix(bucket, geo, _bm, col);
    };

    const hw = width * 0.5;
    const hh = height * 0.5;
    // Спокойная графитовая рама экрана + тонкая стальная фаска (без неоновых рамок по краю короба)
    addLocal(cStruct, new THREE.BoxGeometry(width + 0.26, 0.14, 0.24), 0, hh + 0.06, -0.04, 0, 0, 0, 0xcad2de);
    addLocal(cStruct, new THREE.BoxGeometry(width + 0.26, 0.14, 0.24), 0, -hh - 0.06, -0.04, 0, 0, 0, 0xcad2de);
    addLocal(cStruct, new THREE.BoxGeometry(0.14, height + 0.12, 0.24), -hw - 0.06, 0, -0.04, 0, 0, 0, 0xcad2de);
    addLocal(cStruct, new THREE.BoxGeometry(0.14, height + 0.12, 0.24), hw + 0.06, 0, -0.04, 0, 0, 0, 0xcad2de);
    addLocal(cSteel, new THREE.BoxGeometry(width + 0.08, 0.032, 0.05), 0, hh + 0.008, 0.085);
    addLocal(cSteel, new THREE.BoxGeometry(width + 0.08, 0.032, 0.05), 0, -hh - 0.008, 0.085);
    addLocal(cSteel, new THREE.BoxGeometry(0.032, height + 0.04, 0.05), -hw - 0.008, 0, 0.085);
    addLocal(cSteel, new THREE.BoxGeometry(0.032, height + 0.04, 0.05), hw + 0.008, 0, 0.085);

    const mesh = new THREE.Mesh(new THREE.PlaneGeometry(width, height), bayBackdropMat);
    mesh.name = name;
    mesh.position.set(px, py, pz - 0.12);
    mesh.rotation.y = ry;
    courtroomInteriorGroup.add(mesh);
    return { mesh, addLocal };
  }

  // 6.1 ЦЕНТРАЛЬНАЯ НИША — ОБЪЁМНЫЕ 3D-ВЕСЫ ПРАВОСУДИЯ (Истец vs Клиент SECUDEX)
  const centerBay = buildTechBayFrame('FinancialCourtroomScalesScreen', 2.76, 2.04, 0, 3.84, -3.94, 0);
  {
    const a = centerBay.addLocal;
    a(cViolet, new THREE.TorusGeometry(0.78, 0.015, 6, 28), 0, 0.04, -0.02);
    a(cCyan, new THREE.TorusGeometry(0.92, 0.011, 6, 30), 0, 0.04, -0.04);

    a(cStruct, new THREE.CylinderGeometry(0.30, 0.42, 0.15, 10), 0, -0.70, 0.18, 0, 0, 0, 0xd0d8e2);
    a(cSteel, new THREE.CylinderGeometry(0.19, 0.26, 0.10, 10), 0, -0.58, 0.18);
    a(cSteel, new THREE.CylinderGeometry(0.052, 0.072, 1.22, 10), 0, 0.04, 0.18);
    a(cViolet, new THREE.CylinderGeometry(0.024, 0.024, 1.14, 8), 0, 0.04, 0.22);
    a(cSteel, new THREE.OctahedronGeometry(0.12, 0), 0, 0.74, 0.18);
    a(cViolet, new THREE.TorusGeometry(0.14, 0.016, 6, 16), 0, 0.58, 0.18, Math.PI * 0.5, 0, 0);

    a(cStruct, new THREE.BoxGeometry(1.80, 0.095, 0.11), 0, 0.46, 0.18, 0, 0, 0, 0xd6dde8);
    a(cSteel, new THREE.BoxGeometry(1.84, 0.042, 0.13), 0, 0.50, 0.18);
    a(cViolet, new THREE.BoxGeometry(1.72, 0.026, 0.026), 0, 0.46, 0.25);

    const panX = 0.76;
    const panY = -0.26;
    for (const sx of [-1, 1]) {
      const px = sx * panX;
      a(cSteel, new THREE.SphereGeometry(0.056, 8, 8), px, 0.46, 0.18);
      for (const [dx, dz] of [[-0.23, 0.11], [0.23, 0.11], [0, -0.21]]) {
        const len = Math.hypot(dx, 0.70, dz);
        const mx = px + dx * 0.5;
        const my = (0.46 + panY) * 0.5;
        const mz = 0.18 + dz * 0.5;
        const tiltZ = Math.atan2(dx, 0.70);
        const tiltX = -Math.atan2(dz, 0.70);
        a(cSteel, new THREE.CylinderGeometry(0.012, 0.012, len, 6), mx, my, mz, tiltX, 0, tiltZ);
      }
      a(cStruct, new THREE.CylinderGeometry(0.33, 0.13, 0.16, 14), px, panY - 0.08, 0.18, 0, 0, 0, 0xcbd3de);
      a(cSteel, new THREE.TorusGeometry(0.33, 0.025, 6, 20), px, panY, 0.18, Math.PI * 0.5, 0, 0);
      a(cViolet, new THREE.TorusGeometry(0.35, 0.014, 6, 20), px, panY + 0.01, 0.18, Math.PI * 0.5, 0, 0);
    }

    // Левая чаша: символ претензии Истца (без текста)
    a(cStruct, new THREE.BoxGeometry(0.24, 0.30, 0.055), -panX, panY + 0.23, 0.18, 0, 0.22, 0, 0xcad2de);
    a(cCyan, new THREE.ConeGeometry(0.098, 0.17, 3), -panX, panY + 0.24, 0.22, 0, 0.22, 0);

    // Правая чаша: символ защиты Клиента SECUDEX (без текста)
    a(cStruct, new THREE.CylinderGeometry(0.17, 0.045, 0.28, 6), panX, panY + 0.23, 0.18, 0, 0, 0, 0xd2c8e8);
    a(cViolet, new THREE.TorusGeometry(0.16, 0.022, 6, 6), panX, panY + 0.24, 0.23);
  }

  // 6.2 ЛЕВАЯ И ПРАВАЯ НИШИ — ОБЪЁМНЫЕ 3D СУДЕЙСКИЕ МОЛОТКИ В ЗАМАХЕ НАД 3D-НАКОВАЛЬНЯМИ
  function buildVolumetricGavelBay(name, px, py, pz, ry, mirrorSign) {
    const bay = buildTechBayFrame(name, 1.78, 1.78, px, py, pz, ry);
    const a = bay.addLocal;

    const anvilX = -mirrorSign * 0.08;
    const anvilY = -0.48;
    const anvilZ = 0.22;
    a(cStruct, new THREE.CylinderGeometry(0.33, 0.39, 0.11, 12), anvilX, anvilY - 0.05, anvilZ, 0, 0, 0, 0xc8d1dd);
    a(cStruct, new THREE.CylinderGeometry(0.25, 0.29, 0.09, 12), anvilX, anvilY + 0.05, anvilZ, 0, 0, 0, 0xd5dce6);
    a(cSteel, new THREE.TorusGeometry(0.27, 0.023, 6, 18), anvilX, anvilY + 0.095, anvilZ, Math.PI * 0.5, 0, 0);
    a(cCyan, new THREE.TorusGeometry(0.35, 0.014, 6, 18), anvilX, anvilY + 0.005, anvilZ, Math.PI * 0.5, 0, 0);

    const arcGeo = new THREE.TorusGeometry(0.55, 0.016, 6, 18, Math.PI * 0.48);
    a(cCyan, arcGeo, mirrorSign * 0.16, -0.22, 0.14, 0, 0, mirrorSign > 0 ? Math.PI * 0.96 : Math.PI * 0.56);

    const swingAngle = mirrorSign * -0.72;
    const pivotX = mirrorSign * 0.04;
    const pivotY = 0.15;
    const pivotZ = 0.28;
    const cosA = Math.cos(swingAngle);
    const sinA = Math.sin(swingAngle);

    a(cStruct, new THREE.CylinderGeometry(0.15, 0.15, 0.64, 14), pivotX, pivotY, pivotZ, 0, 0, swingAngle + Math.PI * 0.5, 0xd4dbe5);
    const headDx = cosA * 0.27;
    const headDy = sinA * 0.27;
    a(cSteel, new THREE.CylinderGeometry(0.168, 0.168, 0.078, 14), pivotX + headDx, pivotY + headDy, pivotZ, 0, 0, swingAngle + Math.PI * 0.5);
    a(cSteel, new THREE.CylinderGeometry(0.168, 0.168, 0.078, 14), pivotX - headDx, pivotY - headDy, pivotZ, 0, 0, swingAngle + Math.PI * 0.5);
    a(cViolet, new THREE.TorusGeometry(0.160, 0.020, 6, 18), pivotX + headDx * 0.65, pivotY + headDy * 0.65, pivotZ, 0, Math.PI * 0.5, swingAngle);
    a(cViolet, new THREE.TorusGeometry(0.160, 0.020, 6, 18), pivotX - headDx * 0.65, pivotY - headDy * 0.65, pivotZ, 0, Math.PI * 0.5, swingAngle);

    const handleLen = 0.68;
    const hDx = sinA * (handleLen * 0.5);
    const hDy = -cosA * (handleLen * 0.5);
    a(cSteel, new THREE.CylinderGeometry(0.044, 0.058, handleLen, 10), pivotX + hDx, pivotY + hDy, pivotZ, 0, 0, swingAngle);
    a(cStruct, new THREE.CylinderGeometry(0.066, 0.054, 0.17, 10), pivotX + hDx * 1.78, pivotY + hDy * 1.78, pivotZ, 0, 0, swingAngle, 0xc4cdd9);

    return bay;
  }

  const leftBay = buildVolumetricGavelBay('FinancialCourtroomGavelScreenLeft', -2.48, 3.76, -3.42, 0.34, 1);
  const rightBay = buildVolumetricGavelBay('FinancialCourtroomGavelScreenRight', 2.48, 3.76, -3.42, -0.34, -1);

  // Сшиваем статику несущего каркаса (2 меша)
  const courtDarkMesh = new THREE.Mesh(mergePreparedGeometries(shellStruct), courtStructMat);
  courtDarkMesh.name = 'FinancialCourtroomStructuralColumnsAndDeck';
  const shellSteelMesh = new THREE.Mesh(mergePreparedGeometries(shellSteel), steelTrimMat);
  shellSteelMesh.name = 'FinancialCourtroomStructuralSteel';
  structuralShellGroup.add(courtDarkMesh, shellSteelMesh);

  // Сшиваем статику интерьера Зала суда по чистым материалам
  const interiorStructMesh = new THREE.Mesh(mergePreparedGeometries(cStruct), courtStructMat);
  interiorStructMesh.name = 'FinancialCourtroomInteriorStruct';
  const courtLeatherMesh = new THREE.Mesh(mergePreparedGeometries(cLeather), courtLeatherMat);
  courtLeatherMesh.name = 'FinancialCourtroomInteriorLeather';
  const courtWoodDeskMesh = new THREE.Mesh(mergePreparedGeometries(cWood), courtWoodDeskMat);
  courtWoodDeskMesh.name = 'FinancialCourtroomInteriorWoodDesks';
  const courtChromeMesh = new THREE.Mesh(mergePreparedGeometries(cSteel), steelTrimMat);
  courtChromeMesh.name = 'FinancialCourtroomInteriorSteel';
  const courtGlassMesh = new THREE.Mesh(mergePreparedGeometries(cGlass), smokedGlassMat);
  courtGlassMesh.name = 'FinancialCourtroomInteriorGlass';
  const floorInlayMesh = new THREE.Mesh(mergePreparedGeometries(cInlay), floorInlayMat);
  floorInlayMesh.name = 'FinancialCourtroomFloorInlayRings';
  const readingLampMesh = new THREE.Mesh(mergePreparedGeometries(cLamp), readingLampMat);
  readingLampMesh.name = 'FinancialCourtroomReadingLamp';
  const courtCyanMesh = new THREE.Mesh(mergePreparedGeometries(cCyan), cyanNeonMat);
  courtCyanMesh.name = 'FinancialCourtroomScreenSymbolsCyan';
  const courtVioletMesh = new THREE.Mesh(mergePreparedGeometries(cViolet), violetNeonMat);
  courtVioletMesh.name = 'FinancialCourtroomScreenSymbolsViolet';

  courtroomInteriorGroup.add(
    interiorStructMesh,
    courtLeatherMesh,
    courtWoodDeskMesh,
    courtChromeMesh,
    courtGlassMesh,
    floorInlayMesh,
    readingLampMesh,
    courtCyanMesh,
    courtVioletMesh
  );

  // =========================================================================
  // 7. ПУБЛИЧНЫЕ МЕТОДЫ УПРАВЛЕНИЯ И ПОЭТАЖНОЕ ОТСЕЧЕНИЕ (0 аллокаций в update)
  // =========================================================================
  function setSpreadTextures(leftUrl = null, rightUrl = null) {
    if (!textureLoader) return;
    if (typeof leftUrl === 'string' && leftUrl.trim()) {
      const nextLeft = textureLoader.load(leftUrl.trim());
      configureCrispTexture(nextLeft, maxAnisotropy, true);
      const prev = leftPageTex;
      leftPageTex = nextLeft;
      leftPageMat.map = nextLeft;
      leftPageMat.needsUpdate = true;
      prev?.dispose?.();
    }
    if (typeof rightUrl === 'string' && rightUrl.trim()) {
      const nextRight = textureLoader.load(rightUrl.trim());
      configureCrispTexture(nextRight, maxAnisotropy, true);
      const prev = rightPageTex;
      rightPageTex = nextRight;
      rightPageMat.map = nextRight;
      rightPageMat.needsUpdate = true;
      prev?.dispose?.();
    }
  }

  function setAnchor(anchor) {
    if (!anchor) return;
    root.position.set(anchor.squareX, anchor.squareY + FINANCIAL_FLOOR2_BASE_Y, anchor.squareZ);
    root.rotation.set(0, anchor.facingYaw, 0);
  }

  function hide() {
    root.visible = false;
    structuralShellGroup.visible = false;
    courtroomInteriorGroup.visible = false;
  }

  function update(finState, t = 0, scenario2State = null, floorContext = null) {
    if (!finState || !finState.roomVisible || (finState.centralBuild || 0) < 0.72) {
      if (root.visible) hide();
      return;
    }
    // Пока идёт вертикальный пролёт лифта сквозь 4 этажа-среды (до затухания), Зал суда скрыт,
    // чтобы шахта лифта свободно поднималась вверх без столкновения с перекрытием 2-го этажа.
    if (scenario2State?.active && scenario2State?.inLiftShaft) {
      if (root.visible) hide();
      return;
    }
    // Во время подъёма по высокой 4-этажной шахте Сценария 2 скрываем каркас 2-го этажа,
    // чтобы плита перекрытия y = 7.10 не пересекала 1-ю оптическую камеру!
    const inLiftHigh = Boolean(
      scenario2State?.active &&
      scenario2State?.inLiftShaft &&
      (scenario2State?.liftWorldOffsetY || 0) > 1.0
    );
    if (inLiftHigh) {
      root.visible = false;
      return;
    }

    const build = Math.min(1, Math.max(0, ((finState.centralBuild || 0) - 0.72) / 0.28));
    root.visible = true;
    structuralShellGroup.visible = true;
    const xzSc = 0.75 + 0.25 * build;
    const ySc = 0.20 + 0.80 * build;
    root.scale.set(xzSc, ySc, xzSc);

    // Поэтажное отсечение невидимого интерьера Зала суда на 1-м этаже до старта подъёма
    const activeFloor = floorContext && Number.isFinite(floorContext.activeFloor)
      ? floorContext.activeFloor
      : null;
    const inCourtroom = Boolean(scenario2State?.active && scenario2State?.inCourtroom);
    const showInterior = activeFloor === null
      ? true
      : (activeFloor === 2 || inCourtroom);
    courtroomInteriorGroup.visible = showInterior;
    if (!showInterior) return;

    const time = Number.isFinite(t) ? t : 0;
    const s2Ring = scenario2State?.courtRingGlow || 0;
    const s2Lectern = scenario2State?.lecternFocus || 0;
    const s2Scales = scenario2State?.scalesGlow || 0;
    const s2Missed = scenario2State?.active ? (scenario2State?.courtMissedRiskGlow || 0) : 1;

    const idlePulse = 0.78 + 0.05 * Math.sin(time * 2.0);
    cyanNeonMat.opacity = Math.min(1.0, (idlePulse + s2Ring * 0.20) * build);
    violetNeonMat.opacity = Math.min(1.0, (0.82 + 0.05 * Math.sin(time * 2.0 + 1.1) + s2Scales * 0.18) * build);
    bayBackdropMat.opacity = 0.92 * build;
    lecternEmblemMat.opacity = Math.min(1.0, (0.84 + s2Lectern * 0.16) * build);

    // Пульсирующая красная сканер-рамка пропущенного 4-го риска прямо на п. 3.2 договора в Зале суда (0 заливки!)
    const riskPulse = 0.78 + 0.22 * Math.sin(time * 4.4);
    missedRiskGroup.visible = s2Missed > 0.02;
    missedRiskBorderMat.opacity = Math.min(1.0, s2Missed * riskPulse * build);

    // Мягкий акцент чтения на белых страницах договора (строго ниже порога Bloom!)
    const pageTone = Math.round(218 + s2Lectern * 16);
    const pageHex = (pageTone << 16) | ((pageTone + 3) << 8) | Math.min(255, pageTone + 8);
    leftPageMat.color.setHex(pageHex);
    rightPageMat.color.setHex(pageHex);
  }

  return {
    root,
    structuralShellGroup,
    courtroomInteriorGroup,
    warmupTextures: [leftPageTex, rightPageTex, lecternEmblemTex, woodColorTex, woodNormalTex, woodRoughTex].filter(Boolean),
    courtDarkMesh,
    shellSteelMesh,
    interiorStructMesh,
    courtLeatherMesh,
    courtWoodDeskMesh,
    courtChromeMesh,
    courtGlassMesh,
    floorInlayMesh,
    readingLampMesh,
    woodDeckMesh,
    openBookGroup,
    leftPageMesh,
    rightPageMesh,
    missedRiskGroup,
    centerScreenMesh: centerBay.mesh,
    leftScreenMesh: leftBay.mesh,
    rightScreenMesh: rightBay.mesh,
    deckTopY: DECK_TOP_Y,
    arePagesReady,
    setSpreadTextures,
    setAnchor,
    hide,
    update,
  };
}
