import * as THREE from 'three';
import { CUBE_SIZE, CUBE_HALF } from '../config/constants.js';
import {
  configureCrispTexture,
  configureDynamicTexture,
  configureUiTextTexture,
  createPbrOrmTexture,
  heightFloatFieldToNormalTex,
  sampleTileableSimplex2D,
} from '../core/textures.js';
import { prepareGeometry, mergePreparedGeometries, createChamferedBoxGeometry, seg } from '../core/geometryMerge.js';
import { applyPbrSpecularAntiAliasing, createCubeGlassMat, createCubePillarPulseMat } from '../core/shaders.js';
import { createRearTunnel } from './environment.js';
import {
  FONT_MONO,
  FONT_SANS,
  createSdfBatch,
  createSdfText,
  setSdfOpacity,
  setSdfText,
} from '../core/sdfText.js';

function smoothstep01(edge0, edge1, x) {
  const t = Math.min(1, Math.max(0, (x - edge0) / Math.max(1e-6, edge1 - edge0)));
  return t * t * (3 - 2 * t);
}

function roundedBoxSdf2D(px, py, hx, hy, r) {
  const qx = Math.abs(px) - hx + r;
  const qy = Math.abs(py) - hy + r;
  const outDist = Math.hypot(Math.max(qx, 0), Math.max(qy, 0));
  const inDist = Math.min(Math.max(qx, qy), 0);
  return outDist + inDist - r;
}

function applyTriplanarUv(geo, tileSize = 3.2) {
  const g = geo.index ? geo.toNonIndexed() : geo;
  if (g !== geo) geo.dispose();
  g.computeVertexNormals();
  const pos = g.getAttribute('position');
  const norm = g.getAttribute('normal');
  const inv = 1 / Math.max(0.1, tileSize);
  const uvArr = new Float32Array(pos.count * 2);
  for (let i = 0; i < pos.count; i++) {
    const px = pos.getX(i);
    const py = pos.getY(i);
    const pz = pos.getZ(i);
    const ax = Math.abs(norm.getX(i));
    const ay = Math.abs(norm.getY(i));
    const az = Math.abs(norm.getZ(i));
    if (ay >= ax && ay >= az) {
      uvArr[i * 2] = px * inv + 0.5;
      uvArr[i * 2 + 1] = pz * inv + 0.5;
    } else if (ax >= az) {
      uvArr[i * 2] = pz * inv + 0.5;
      uvArr[i * 2 + 1] = py * inv + 0.5;
    } else {
      uvArr[i * 2] = px * inv + 0.5;
      uvArr[i * 2 + 1] = py * inv + 0.5;
    }
  }
  g.setAttribute('uv', new THREE.BufferAttribute(uvArr, 2));
  return g;
}

/**
 * Генерирует физически корректный PBR-набор бронеплит реактора куба без 8-битных ступенек Canvas2D:
 * - colorTex: анодированный PVD-титан с бесшовным Simplex-микрозерном (удалены нарисованные 2D белые блики);
 * - normalTex: плавные многотексельные SDF-фаски + микрозерно сплава FlakesTexture (без 1px лесенок Собеля);
 * - ormTex: единая упакованная карта R=AO, G=Roughness, B=Metalness (заменяет отдельные карты, даёт Specular Occlusion в швах;
 *   шумящая диагональными лесенками emissiveMap удалена для чистоты отражений и экономии выборки текстур).
 */
export function createCubeReactorMaps(maxAnisotropy = 4) {
  const size = 512;
  const invSize = 1 / size;
  const step = size / 4; // 128 текселей на бронеплиту
  const halfStep = step * 0.5;

  const colorBytes = new Uint8Array(size * size * 4);
  const heightField = new Float32Array(size * size);
  const aoField = new Float32Array(size * size);
  const roughField = new Float32Array(size * size);
  const metalField = new Float32Array(size * size);

  for (let y = 0; y < size; y++) {
    const v = y * invSize;
    const row = Math.floor(y / step);
    const ly = y - row * step;
    const cy = ly - halfStep;

    for (let x = 0; x < size; x++) {
      const u = x * invSize;
      const col = Math.floor(x / step);
      const lx = x - col * step;
      const cx = lx - halfStep;
      const idx = y * size + x;
      const isAlt = ((row + col) & 1) === 0;

      // Бесшовная многомасштабная фактура дробеструйного титана (Simplex Noise)
      const macroCloud = sampleTileableSimplex2D(u, v, 4);
      const midGrain = sampleTileableSimplex2D(u * 0.7, v, 16);
      const microGrain = sampleTileableSimplex2D(u, v, 40);
      const alloyNoise = macroCloud * 0.45 + midGrain * 0.35 + microGrain * 0.20;

      // Плавная косинусная фаска межплитного шва шириной 7 текселей (ноль 1px ступенек)
      const edgeDist = Math.min(Math.min(lx, step - lx), Math.min(ly, step - ly));
      const plateRaise = smoothstep01(2.2, 9.2, edgeDist);

      let hVal = 0.14 + plateRaise * (isAlt ? 0.64 : 0.56) + alloyNoise * 0.018;
      let aoVal = 0.36 + plateRaise * 0.64;
      let roughVal = (1 - plateRaise) * 0.84 + plateRaise * ((isAlt ? 0.42 : 0.47) - alloyNoise * 0.035);
      let metalVal = (1 - plateRaise) * 0.20 + plateRaise * (isAlt ? 0.84 : 0.78);

      // Базовый глубокий графитово-титановый оттенок без искусственных белых полос
      let baseR = isAlt ? 25 : 20;
      let baseG = isAlt ? 37 : 30;
      let baseB = isAlt ? 60 : 50;

      if (plateRaise > 0.25) {
        if (isAlt) {
          // 3 широких фрезерованных охлаждающих канала с мягкими стенками (без резких 1px граней)
          for (let lv = -1; lv <= 1; lv++) {
            const slotY = -12 + lv * 15;
            const dSlot = roundedBoxSdf2D(cx, cy - slotY, 38, 3.2, 2.2);
            const slotMask = 1 - smoothstep01(-1.4, 2.6, dSlot);
            if (slotMask > 0.001) {
              hVal -= slotMask * 0.14;
              aoVal *= 1 - slotMask * 0.42;
              roughVal = roughVal + slotMask * (0.76 - roughVal);
              metalVal = metalVal * (1 - slotMask * 0.55);
              baseR *= 1 - slotMask * 0.44;
              baseG *= 1 - slotMask * 0.42;
              baseB *= 1 - slotMask * 0.36;
            }
          }
        } else {
          // Плавная сервисная ниша с округлым SDF-контуром без диагональных заломов
          const dBay = roundedBoxSdf2D(cx, cy, 40, 34, 6.0);
          const bayMask = 1 - smoothstep01(-2.0, 3.2, dBay);
          if (bayMask > 0.001) {
            hVal -= bayMask * 0.09;
            aoVal *= 1 - bayMask * 0.22;
            roughVal = roughVal + bayMask * (0.55 - roughVal);
            metalVal = metalVal + bayMask * (0.68 - metalVal);
            baseR *= 1 - bayMask * 0.22;
            baseG *= 1 - bayMask * 0.20;
            baseB *= 1 - bayMask * 0.16;
          }
        }

        // Утопленные крепёжные втулки в углах плиты с мягким кольцевым профилем
        const boltDx = Math.abs(cx) - (halfStep - 16.5);
        const boltDy = Math.abs(cy) - (halfStep - 16.5);
        const dBolt = Math.hypot(boltDx, boltDy);
        if (dBolt < 7.5) {
          const wellMask = 1 - smoothstep01(3.2, 6.2, dBolt);
          const capMask = 1 - smoothstep01(1.2, 3.0, dBolt);
          hVal = hVal - wellMask * 0.08 + capMask * 0.06;
          aoVal *= 1 - (wellMask - capMask * 0.65) * 0.32;
          roughVal = roughVal + wellMask * 0.12 - capMask * 0.06;
        }
      }

      const shade = (0.34 + 0.66 * plateRaise) * (1 + alloyNoise * 0.075);
      const p = idx * 4;
      colorBytes[p] = Math.min(255, Math.max(4, Math.round(baseR * shade)));
      colorBytes[p + 1] = Math.min(255, Math.max(6, Math.round(baseG * shade)));
      colorBytes[p + 2] = Math.min(255, Math.max(12, Math.round(baseB * shade)));
      colorBytes[p + 3] = 255;

      heightField[idx] = hVal;
      aoField[idx] = aoVal;
      roughField[idx] = roughVal;
      metalField[idx] = metalVal;
    }
  }

  const colorTex = new THREE.DataTexture(colorBytes, size, size, THREE.RGBAFormat);
  colorTex.wrapS = colorTex.wrapT = THREE.RepeatWrapping;
  configureCrispTexture(colorTex, maxAnisotropy, true);

  const normalTex = heightFloatFieldToNormalTex(heightField, size, size, {
    strength: 0.78,
    smoothPasses: 3,
    flakeStrength: 0.014,
    repeatX: 1,
    repeatY: 1,
    maxAnisotropy,
  });

  const ormTex = createPbrOrmTexture(aoField, roughField, metalField, size, size, {
    repeatX: 1,
    repeatY: 1,
    maxAnisotropy,
  });

  return { colorTex, normalTex, ormTex };
}

function createPortalFieldTex(maxAnisotropy) {
  const c = document.createElement('canvas');
  c.width = 256; c.height = 256;
  const ctx = c.getContext('2d');
  // Плавный радиально-градиентный энергетический экран без высокочастотной сетки и тонких полосок
  ctx.fillStyle = 'rgba(15, 23, 42, 0.10)';
  ctx.fillRect(0, 0, 256, 256);

  const g = ctx.createRadialGradient(128, 128, 8, 128, 128, 124);
  g.addColorStop(0, 'rgba(125, 211, 252, 0.74)');
  g.addColorStop(0.35, 'rgba(56, 189, 248, 0.50)');
  g.addColorStop(0.72, 'rgba(99, 102, 241, 0.24)');
  g.addColorStop(1, 'rgba(15, 23, 42, 0.04)');
  ctx.fillStyle = g;
  ctx.fillRect(0, 0, 256, 256);

  // Мягкая бесшовная вертикальная энергетическая волна для плавного дрейфа offset.y
  const wave = ctx.createLinearGradient(0, 0, 0, 256);
  wave.addColorStop(0, 'rgba(56, 189, 248, 0.0)');
  wave.addColorStop(0.5, 'rgba(186, 230, 253, 0.22)');
  wave.addColorStop(1, 'rgba(56, 189, 248, 0.0)');
  ctx.fillStyle = wave;
  ctx.fillRect(0, 0, 256, 256);

  const tex = new THREE.CanvasTexture(c);
  tex.wrapS = tex.wrapT = THREE.RepeatWrapping;
  return configureCrispTexture(tex, maxAnisotropy, true);
}

export function createCubeRig(scene, maxAnisotropy, metalTex, metalNormalTex, frontSideGlass = false) {
  const half = CUBE_HALF;
  const up = new THREE.Vector3(0, 1, 0);

  const cubeGroup = new THREE.Group();
  cubeGroup.position.set(0, 0.1, 0);
  scene.add(cubeGroup);

  const cubeReactorMaps = createCubeReactorMaps(maxAnisotropy);
  const portalFieldTex = createPortalFieldTex(maxAnisotropy);

  const cyberArmorMat = applyPbrSpecularAntiAliasing(new THREE.MeshStandardMaterial({
    color: 0xffffff,
    vertexColors: true,
    roughness: 0.48,
    metalness: 0.80,
    normalMap: metalNormalTex,
    normalScale: new THREE.Vector2(0.28, 0.28),
    roughnessMap: metalTex,
    envMapIntensity: 0.94,
  }), { minRoughness: 0.22, specShoulder: 0.38 });

  // Броня куба: единая ORM-текстура (R=AO со Specular Occlusion в швах, G=Roughness, B=Metalness),
  // сглаженные нормали с микрозерном FlakesTexture и удалённая emissiveMap (минус выборка текстуры и ноль лесенок)
  const cubeReactorArmorMat = applyPbrSpecularAntiAliasing(new THREE.MeshStandardMaterial({
    color: 0xffffff,
    map: cubeReactorMaps.colorTex,
    normalMap: cubeReactorMaps.normalTex,
    normalScale: new THREE.Vector2(0.36, 0.36),
    aoMap: cubeReactorMaps.ormTex,
    aoMapIntensity: 0.86,
    roughnessMap: cubeReactorMaps.ormTex,
    roughness: 1.0,
    metalnessMap: cubeReactorMaps.ormTex,
    metalness: 1.0,
    envMapIntensity: 0.96,
    emissive: 0x000000,
    emissiveIntensity: 0.72,
  }), { minRoughness: 0.22, specShoulder: 0.38 });

  // Сатиновый фрезерованный титан-хром без нормал-карты и тяжёлых dFdx/dFdy производных
  const cyberChromeMat = new THREE.MeshStandardMaterial({
    color: 0xc6dbf2,
    roughness: 0.34,
    metalness: 0.88,
    envMapIntensity: 0.96,
  });

  // Анодированные фиолетово-индиговые шины без нормал-карты и тяжёлых dFdx/dFdy производных
  const violetAccentMat = new THREE.MeshStandardMaterial({
    color: 0x6d28d9,
    emissive: 0x4c1d95,
    emissiveIntensity: 0.72,
    roughness: 0.46,
    metalness: 0.78,
    envMapIntensity: 0.88,
  });

  const electrodeGlowMat = new THREE.MeshStandardMaterial({
    color: 0x38bdf8,
    emissive: 0x0ea5e9,
    emissiveIntensity: 1.08,
    roughness: 0.42,
    metalness: 0.14,
    envMapIntensity: 0.34,
  });
  const glassMat = createCubeGlassMat(frontSideGlass);
  const pillarPulseMat = createCubePillarPulseMat(half);

  // Сборник статической геометрии куба для объединения по материалам (снижение Draw Calls)
  const staticRoot = new THREE.Group();
  const matBuckets = new Map([
    [cyberArmorMat, []],
    [cubeReactorArmorMat, []],
    [cyberChromeMat, []],
    [violetAccentMat, []],
    [electrodeGlowMat, []],
    [glassMat, []],
    [pillarPulseMat, []],
  ]);

  const beamDirs = [
    { p: [-half, 0, -half], r: [0, 0, 0] }, { p: [half, 0, -half], r: [0, 0, 0] },
    { p: [-half, 0, half], r: [0, 0, 0] }, { p: [half, 0, half], r: [0, 0, 0] },
    { p: [0, -half, -half], r: [0, 0, Math.PI / 2] }, { p: [0, half, -half], r: [0, 0, Math.PI / 2] },
    { p: [0, -half, half], r: [0, 0, Math.PI / 2] }, { p: [0, half, half], r: [0, 0, Math.PI / 2] },
    { p: [-half, -half, 0], r: [Math.PI / 2, 0, 0] }, { p: [half, -half, 0], r: [Math.PI / 2, 0, 0] },
    { p: [-half, half, 0], r: [Math.PI / 2, 0, 0] }, { p: [half, half, 0], r: [Math.PI / 2, 0, 0] },
  ];
  // Монументальные балки куба (торцы разведены от угловых замков — ноль пересечений и z-fighting)
  const barGeo = createChamferedBoxGeometry(0.32, CUBE_SIZE - 0.50, 0.32, { corner: 0.055, edge: 0.024 });
  const shroudGeo = createChamferedBoxGeometry(0.39, 1.26, 0.39, { corner: 0.075, edge: 0.028 });
  const stripGeo1 = new THREE.BoxGeometry(0.064, CUBE_SIZE - 0.52, 0.358);
  const stripGeo2 = new THREE.BoxGeometry(0.358, CUBE_SIZE - 0.54, 0.064);
  const railGeo = new THREE.CylinderGeometry(0.022, 0.022, CUBE_SIZE - 0.50, 4);
  const finGeo = new THREE.BoxGeometry(0.44, 0.036, 0.44);
  const bushingGeo = new THREE.CylinderGeometry(0.078, 0.108, 0.13, 6);
  const tipConeGeo = new THREE.ConeGeometry(0.034, 0.16, 6);
  const centerLockGeo = createChamferedBoxGeometry(0.46, 0.44, 0.46, { corner: 0.09, edge: 0.03 });
  const centerChromeGeo = createChamferedBoxGeometry(0.50, 0.19, 0.50, { corner: 0.10, edge: 0.022 });
  const centerPlasmaGeo = createChamferedBoxGeometry(0.545, 0.042, 0.545, { corner: 0.11, edge: 0.008 });

  // Открытый 8-гранный рукав со скошенными углами для диагональной волны по столбам/граням (16 треугольников, без торцов)
  function createOpenOctagonSleeveGeo(w, h, corner, alongOffset) {
    const hw = w * 0.5;
    const hh = h * 0.5;
    const c = Math.min(corner, hw * 0.9);
    const pts = [
      [hw - c, hw],
      [hw, hw - c],
      [hw, -hw + c],
      [hw - c, -hw],
      [-hw + c, -hw],
      [-hw, -hw + c],
      [-hw, hw - c],
      [-hw + c, hw],
    ];
    const segLens = [];
    let totalPerim = 0;
    for (let i = 0; i < 8; i++) {
      const n = (i + 1) & 7;
      const len = Math.hypot(pts[n][0] - pts[i][0], pts[n][1] - pts[i][1]);
      segLens.push(len);
      totalPerim += len;
    }
    const pos = [];
    const uv = [];
    let acc = 0;
    const yBot = alongOffset - hh;
    const yTop = alongOffset + hh;
    for (let i = 0; i < 8; i++) {
      const n = (i + 1) & 7;
      const u0 = acc / totalPerim;
      acc += segLens[i];
      const u1 = acc / totalPerim;
      const [x0, z0] = pts[i];
      const [x1, z1] = pts[n];
      pos.push(
        x0, -hh, z0, x1, -hh, z1, x1, hh, z1,
        x0, -hh, z0, x1, hh, z1, x0, hh, z0
      );
      uv.push(
        u0, yBot, u1, yBot, u1, yTop,
        u0, yBot, u1, yTop, u0, yTop
      );
    }
    const geo = new THREE.BufferGeometry();
    geo.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
    geo.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2));
    geo.computeVertexNormals();
    return geo;
  }

  const pulseShroudNegGeo = createOpenOctagonSleeveGeo(0.408, 1.24, 0.078, -1.25);
  const pulseShroudPosGeo = createOpenOctagonSleeveGeo(0.408, 1.24, 0.078, 1.25);
  const pulseMidNegGeo = createOpenOctagonSleeveGeo(0.374, 0.38, 0.068, -0.42);
  const pulseMidPosGeo = createOpenOctagonSleeveGeo(0.374, 0.38, 0.068, 0.42);

  beamDirs.forEach(d => {
    const beamGroup = new THREE.Group();
    const barMesh = new THREE.Mesh(barGeo, cyberArmorMat);
    barMesh.userData.vColor = 0x241046;
    beamGroup.add(
      barMesh,
      new THREE.Mesh(stripGeo1, violetAccentMat),
      new THREE.Mesh(stripGeo2, violetAccentMat)
    );
    [-1.25, 1.25].forEach(sy => {
      const shroud = new THREE.Mesh(shroudGeo, cyberArmorMat);
      shroud.userData.vColor = 0x1c2742;
      shroud.position.y = sy;
      beamGroup.add(shroud);
    });
    const pulseShroudNeg = new THREE.Mesh(pulseShroudNegGeo, pillarPulseMat);
    pulseShroudNeg.position.y = -1.25;
    const pulseShroudPos = new THREE.Mesh(pulseShroudPosGeo, pillarPulseMat);
    pulseShroudPos.position.y = 1.25;
    const pulseMidNeg = new THREE.Mesh(pulseMidNegGeo, pillarPulseMat);
    pulseMidNeg.position.y = -0.42;
    const pulseMidPos = new THREE.Mesh(pulseMidPosGeo, pillarPulseMat);
    pulseMidPos.position.y = 0.42;
    beamGroup.add(pulseShroudNeg, pulseShroudPos, pulseMidNeg, pulseMidPos);
    [-0.76, 0.76].forEach(fy => {
      const fin = new THREE.Mesh(finGeo, cyberChromeMat);
      fin.position.y = fy;
      beamGroup.add(fin);
    });
    const centerLock = new THREE.Mesh(centerLockGeo, cyberArmorMat);
    centerLock.userData.vColor = 0x181f38;
    beamGroup.add(
      centerLock,
      new THREE.Mesh(centerChromeGeo, cyberChromeMat),
      new THREE.Mesh(centerPlasmaGeo, electrodeGlowMat)
    );
    [[-0.175, -0.175], [0.175, 0.175], [-0.175, 0.175], [0.175, -0.175]].forEach(([ox, oz]) => {
      const rail = new THREE.Mesh(railGeo, cyberChromeMat);
      rail.position.set(ox, 0, oz);
      beamGroup.add(rail);
    });
    beamGroup.position.set(...d.p);
    beamGroup.rotation.set(...d.r);
    staticRoot.add(beamGroup);

    const worldPt = new THREE.Vector3(0, 0, 0).applyEuler(beamGroup.rotation).add(beamGroup.position);
    const inward = worldPt.clone().negate().normalize();
    const edgeNode = new THREE.Group();
    edgeNode.position.copy(worldPt);
    edgeNode.quaternion.setFromUnitVectors(up, inward);
    const bushing = new THREE.Mesh(bushingGeo, cyberArmorMat);
    bushing.userData.vColor = 0x1b2644;
    bushing.position.y = 0.14;
    const tip = new THREE.Mesh(tipConeGeo, electrodeGlowMat);
    tip.position.y = 0.28;
    edgeNode.add(bushing, tip);
    staticRoot.add(edgeNode);
  });

  // Тяжёлые литые угловые замки-бастионы куба со ступенями высот 0.56 / 0.60 / 0.64 / 0.68 (ноль z-fighting)
  const cCoreGeo = createChamferedBoxGeometry(0.56, 0.56, 0.56, { corner: 0.11, edge: 0.042 });
  const cBar1 = createChamferedBoxGeometry(0.68, 0.22, 0.68, { corner: 0.13, edge: 0.03 });
  const cBar2 = createChamferedBoxGeometry(0.22, 0.64, 0.64, { corner: 0.05, edge: 0.025 });
  const cBar3 = createChamferedBoxGeometry(0.60, 0.60, 0.22, { corner: 0.05, edge: 0.025 });
  const cOctGeo = new THREE.OctahedronGeometry(0.30, 0);
  const pinBaseGeo = new THREE.CylinderGeometry(0.08, 0.115, 0.17, 6);
  const pinGlowGeo = new THREE.SphereGeometry(0.052, 6, 4);

  for (const x of [-half, half]) {
    for (const y of [-half, half]) {
      for (const z of [-half, half]) {
        const node = new THREE.Group();
        const cCoreMesh = new THREE.Mesh(cCoreGeo, cyberArmorMat);
        cCoreMesh.userData.vColor = 0x1b243e;
        const cBar2Mesh = new THREE.Mesh(cBar2, cyberArmorMat);
        cBar2Mesh.userData.vColor = 0x1b1538;
        const cBar3Mesh = new THREE.Mesh(cBar3, cyberArmorMat);
        cBar3Mesh.userData.vColor = 0x1b1538;
        node.add(
          cCoreMesh,
          new THREE.Mesh(cBar1, cyberChromeMat),
          cBar2Mesh,
          cBar3Mesh,
          new THREE.Mesh(cOctGeo, violetAccentMat)
        );
        const inward = new THREE.Vector3(-x, -y, -z).normalize();
        const cornerPin = new THREE.Group();
        cornerPin.quaternion.setFromUnitVectors(up, inward);
        const pinBase = new THREE.Mesh(pinBaseGeo, cyberChromeMat);
        pinBase.position.y = 0.32;
        const pinGlow = new THREE.Mesh(pinGlowGeo, electrodeGlowMat);
        pinGlow.position.y = 0.44;
        cornerPin.add(pinBase, pinGlow);
        node.add(cornerPin);
        node.position.set(x, y, z);
        staticRoot.add(node);
      }
    }
  }

  // Монументальный многоярусный монолит-фундамент (стилобат + бастионное плато + нижний кессон-киль)
  const pedestalGroup = new THREE.Group();
  pedestalGroup.position.set(0, -half - 0.08, 0.45);

  const pedUpper = new THREE.Mesh(
    applyTriplanarUv(new THREE.CylinderGeometry(2.74, 3.24, 0.30, 8), 4.2),
    cubeReactorArmorMat
  );
  pedUpper.rotation.y = Math.PI / 8;
  pedUpper.position.set(0, -0.05, -0.45);
  const pedUpperRim = new THREE.Mesh(new THREE.CylinderGeometry(2.86, 3.06, 0.09, 8), cyberChromeMat);
  pedUpperRim.rotation.y = Math.PI / 8;
  pedUpperRim.position.set(0, 0.08, -0.45);
  const pedGlowRing = new THREE.Mesh(new THREE.TorusGeometry(2.92, 0.032, 8, seg(48)), electrodeGlowMat);
  pedGlowRing.rotation.x = Math.PI / 2;
  pedGlowRing.position.set(0, -0.15, -0.45);

  // Ярус 1: Верхняя тяжёлая бронепалуба-стилобат с глубокими фасками
  const plateauTopGeo = createChamferedBoxGeometry(9.8, 0.36, 7.4, { corner: 0.72, edge: 0.07 });
  const plateauTop = new THREE.Mesh(plateauTopGeo, cubeReactorArmorMat);
  plateauTop.position.set(0, -0.34, 0.05);

  // Металлический борт-карниз по верхнему периметру вместо плоских проволочных линий
  const plateauTrimGeo = createChamferedBoxGeometry(10.06, 0.11, 7.66, { corner: 0.76, edge: 0.03 });
  const plateauTrim = new THREE.Mesh(plateauTrimGeo, cyberChromeMat);
  plateauTrim.position.set(0, -0.47, 0.05);

  // Ярус 2: Основной глубокий монолитный фундамент-бастион
  const plateauBaseGeo = createChamferedBoxGeometry(11.6, 0.62, 9.1, { corner: 0.92, edge: 0.10 });
  const plateauBase = new THREE.Mesh(plateauBaseGeo, cyberArmorMat);
  plateauBase.userData.vColor = 0x152038;
  plateauBase.position.set(0, -0.82, 0.05);

  // Ярус 3: Массивный цокольный плинтус-ступень
  const plateauPlinthGeo = createChamferedBoxGeometry(12.2, 0.24, 9.6, { corner: 1.02, edge: 0.055 });
  const plateauPlinth = new THREE.Mesh(plateauPlinthGeo, cubeReactorArmorMat);
  plateauPlinth.position.set(0, -1.18, 0.05);

  // Ярус 4: Глубокий нижний киль-кессон под фундаментом
  const plateauKeelGeo = createChamferedBoxGeometry(9.4, 0.56, 6.8, { corner: 0.66, edge: 0.08 });
  const plateauKeel = new THREE.Mesh(plateauKeelGeo, cyberArmorMat);
  plateauKeel.userData.vColor = 0x0d1527;
  plateauKeel.position.set(0, -1.52, -0.05);

  // Фронтальный силовой пояс-отбойник и цифровая световая шина с чётким ступенчатым рельефом >= 2.5 см (без z-fighting на скосах)
  const frontSillChrome = new THREE.Mesh(createChamferedBoxGeometry(9.9, 0.22, 0.32, { corner: 0.08, edge: 0.04 }), cyberChromeMat);
  frontSillChrome.position.set(0, -0.62, 4.62);
  const frontSillArmor = new THREE.Mesh(createChamferedBoxGeometry(9.4, 0.14, 0.34, { corner: 0.05, edge: 0.025 }), cyberArmorMat);
  frontSillArmor.userData.vColor = 0x1a2644;
  frontSillArmor.position.set(0, -0.62, 4.645);
  const frontSillGlow = new THREE.Mesh(new THREE.BoxGeometry(8.9, 0.042, 0.06), electrodeGlowMat);
  frontSillGlow.position.set(0, -0.62, 4.835);
  const topDeckGlow = new THREE.Mesh(createChamferedBoxGeometry(8.1, 0.036, 0.11, { corner: 0.04, edge: 0.008 }), electrodeGlowMat);
  topDeckGlow.position.set(0, -0.136, 3.58);

  pedestalGroup.add(
    pedUpper, pedUpperRim, pedGlowRing,
    plateauTop, plateauTrim,
    plateauBase, plateauPlinth,
    plateauKeel,
    frontSillChrome, frontSillArmor, frontSillGlow, topDeckGlow
  );

  // Боковые несущие рельсы-брусья и массивные боковые контрфорсы
  const sideRailGeo = createChamferedBoxGeometry(0.28, 0.22, 7.5, { corner: 0.08, edge: 0.036 });
  const sideGlowGeo = new THREE.BoxGeometry(0.046, 0.042, 6.85);
  const sidePierGeo = createChamferedBoxGeometry(0.54, 0.88, 0.82, { corner: 0.12, edge: 0.045 });
  const cornerBastionGeo = createChamferedBoxGeometry(0.92, 1.02, 0.92, { corner: 0.16, edge: 0.055 });
  const cornerBastionCapGeo = createChamferedBoxGeometry(0.76, 0.14, 0.76, { corner: 0.14, edge: 0.03 });
  [-1, 1].forEach((sideSign) => {
    const sr = new THREE.Mesh(sideRailGeo, cyberChromeMat);
    sr.position.set(sideSign * 5.76, -0.64, 0.05);
    const sg = new THREE.Mesh(sideGlowGeo, electrodeGlowMat);
    sg.position.set(sideSign * 5.925, -0.64, 0.05);
    pedestalGroup.add(sr, sg);
    [-2.4, 0.05, 2.5].forEach((pz) => {
      const pier = new THREE.Mesh(sidePierGeo, cubeReactorArmorMat);
      pier.position.set(sideSign * 5.72, -0.84, pz);
      pedestalGroup.add(pier);
    });
    // 4 массивных угловых опорных бастиона по 45° срезам фундамента
    [-1, 1].forEach((zSign) => {
      const cb = new THREE.Mesh(cornerBastionGeo, cubeReactorArmorMat);
      cb.position.set(sideSign * 5.22, -0.82, 0.05 + zSign * 3.96);
      cb.rotation.y = Math.PI / 4;
      const cbCap = new THREE.Mesh(cornerBastionCapGeo, cyberChromeMat);
      cbCap.position.set(sideSign * 5.22, -0.28, 0.05 + zSign * 3.96);
      cbCap.rotation.y = Math.PI / 4;
      pedestalGroup.add(cb, cbCap);
    });
  });

  // Встроенные в бронепалубу цифровые каналы-шины к трём подиумам агентов ИИ (чёткий рельеф >= 2.8 см над палубой)
  const deckBusSpecs = [
    { from: [-1.85, 0.10], to: [-3.10, 1.75] },
    { from: [0, 0.55], to: [0, 2.35] },
    { from: [1.85, 0.10], to: [3.10, 1.75] },
  ];
  deckBusSpecs.forEach(({ from, to }) => {
    const dx = to[0] - from[0];
    const dz = to[1] - from[1];
    const len = Math.hypot(dx, dz);
    const ang = Math.atan2(dx, dz);
    const mx = (from[0] + to[0]) * 0.5;
    const mz = (from[1] + to[1]) * 0.5;
    const channel = new THREE.Mesh(new THREE.BoxGeometry(0.24, 0.036, len), cyberArmorMat);
    channel.userData.vColor = 0x0b1224;
    channel.position.set(mx, -0.140, mz);
    channel.rotation.y = ang;
    const trace = new THREE.Mesh(new THREE.BoxGeometry(0.068, 0.032, len - 0.12), electrodeGlowMat);
    trace.position.set(mx, -0.106, mz);
    trace.rotation.y = ang;
    pedestalGroup.add(channel, trace);
  });

  // Тяжёлые фронтальные и тыловые бастионные контрфорсы с фрезерованными оголовками
  const deckButtressGeo = createChamferedBoxGeometry(0.62, 0.94, 0.88, { corner: 0.14, edge: 0.05 });
  const deckButtressCapGeo = createChamferedBoxGeometry(0.68, 0.14, 0.94, { corner: 0.15, edge: 0.028 });
  [-4.1, -2.05, 0, 2.05, 4.1].forEach((bx) => {
    const fb = new THREE.Mesh(deckButtressGeo, cubeReactorArmorMat);
    fb.position.set(bx, -0.82, 4.48);
    const fbCap = new THREE.Mesh(deckButtressCapGeo, cyberChromeMat);
    fbCap.position.set(bx, -0.34, 4.48);
    const rb = new THREE.Mesh(deckButtressGeo, cyberArmorMat);
    rb.userData.vColor = 0x1a2846;
    rb.position.set(bx, -0.82, -4.32);
    const rbCap = new THREE.Mesh(deckButtressCapGeo, cyberChromeMat);
    rbCap.position.set(bx, -0.34, -4.32);
    pedestalGroup.add(fb, fbCap, rb, rbCap);
  });

  // 3 массивных многоступенчатых посадочных подиума на плато под периферийными сферами ИИ
  const dockBaseOuterGeo = applyTriplanarUv(new THREE.CylinderGeometry(1.06, 1.24, 0.16, seg(12)), 4.2);
  const dockBaseInnerGeo = new THREE.CylinderGeometry(0.90, 1.00, 0.10, seg(16));
  const dockRingGeo = new THREE.TorusGeometry(0.96, 0.030, 8, seg(32));
  [[-3.2, 1.90], [0, 2.50], [3.2, 1.90]].forEach(([dx, dz]) => {
    const dbo = new THREE.Mesh(dockBaseOuterGeo, cubeReactorArmorMat);
    dbo.position.set(dx, -0.18, dz);
    const dbi = new THREE.Mesh(dockBaseInnerGeo, cyberChromeMat);
    dbi.position.set(dx, -0.09, dz);
    const dr = new THREE.Mesh(dockRingGeo, electrodeGlowMat);
    dr.rotation.x = Math.PI / 2;
    dr.position.set(dx, -0.025, dz);
    pedestalGroup.add(dbo, dbi, dr);
  });

  const strutGeo = createChamferedBoxGeometry(0.84, 0.44, 0.26, { corner: 0.06, edge: 0.03 });
  const finTipGeo = createChamferedBoxGeometry(0.20, 0.30, 0.30, { corner: 0.05, edge: 0.025 });
  for (let k = 0; k < 8; k++) {
    const ang = (k / 8) * Math.PI * 2 + Math.PI / 8;
    const fin = new THREE.Group();
    fin.position.set(Math.cos(ang) * 3.06, -0.12, Math.sin(ang) * 3.06 - 0.45);
    fin.rotation.y = -ang;
    const strut = new THREE.Mesh(strutGeo, cyberChromeMat);
    const finTip = new THREE.Mesh(finTipGeo, violetAccentMat);
    finTip.position.x = 0.36;
    fin.add(strut, finTip);
    pedestalGroup.add(fin);
  }
  staticRoot.add(pedestalGroup);

  const floorPadRing = new THREE.Mesh(new THREE.TorusGeometry(1.45, 0.028, 8, seg(48)), cyberChromeMat);
  floorPadRing.rotation.x = Math.PI / 2;
  floorPadRing.position.y = -half + 0.07;
  const floorPadGlow = new THREE.Mesh(new THREE.TorusGeometry(1.18, 0.016, 8, seg(48)), electrodeGlowMat);
  floorPadGlow.rotation.x = Math.PI / 2;
  floorPadGlow.position.y = -half + 0.075;
  staticRoot.add(floorPadRing, floorPadGlow);

  // 5 бронестёкол куба с физической фаской и отражающим бликом (без кислотного проволочного каркаса)
  const glassPlaneGeo = new THREE.PlaneGeometry(CUBE_SIZE - 0.16, CUBE_SIZE - 0.16);
  [
    { pos: [0, 0, half - 0.04], rot: [0, 0, 0] },
    { pos: [-half + 0.04, 0, 0], rot: [0, -Math.PI / 2, 0] },
    { pos: [half - 0.04, 0, 0], rot: [0, Math.PI / 2, 0] },
    { pos: [0, half - 0.04, 0], rot: [-Math.PI / 2, 0, 0] },
    { pos: [0, -half + 0.04, 0], rot: [Math.PI / 2, 0, 0] },
  ].forEach(cfg => {
    const pane = new THREE.Mesh(glassPlaneGeo, glassMat);
    pane.position.set(...cfg.pos);
    pane.rotation.set(...cfg.rot);
    staticRoot.add(pane);
  });

  const backWallStatic = new THREE.Group();
  backWallStatic.position.set(0, 0, -half + 0.05);
  const bwTop = new THREE.Mesh(createChamferedBoxGeometry(CUBE_SIZE - 0.12, 0.28, 0.24, { corner: 0.04, edge: 0.025 }), cyberArmorMat);
  bwTop.userData.vColor = 0x1b2540;
  bwTop.position.y = (CUBE_SIZE - 0.14) / 2 - 0.13;
  const bwBottom = new THREE.Mesh(createChamferedBoxGeometry(CUBE_SIZE - 0.12, 0.28, 0.24, { corner: 0.04, edge: 0.025 }), cyberArmorMat);
  bwBottom.userData.vColor = 0x1b2540;
  bwBottom.position.y = -(CUBE_SIZE - 0.14) / 2 + 0.13;
  const bwLeft = new THREE.Mesh(createChamferedBoxGeometry(0.28, CUBE_SIZE - 0.68, 0.24, { corner: 0.04, edge: 0.025 }), cyberArmorMat);
  bwLeft.userData.vColor = 0x1b2540;
  bwLeft.position.x = -(CUBE_SIZE - 0.14) / 2 + 0.13;
  const bwRight = new THREE.Mesh(createChamferedBoxGeometry(0.28, CUBE_SIZE - 0.68, 0.24, { corner: 0.04, edge: 0.025 }), cyberArmorMat);
  bwRight.userData.vColor = 0x1b2540;
  bwRight.position.x = (CUBE_SIZE - 0.14) / 2 - 0.13;
  backWallStatic.add(bwTop, bwBottom, bwLeft, bwRight);

  const bwRibGeo = new THREE.BoxGeometry(0.10, CUBE_SIZE - 0.28, 0.25);
  [-1.88, 1.88].forEach(bx => {
    const rib = new THREE.Mesh(bwRibGeo, cyberChromeMat);
    rib.position.x = bx;
    backWallStatic.add(rib);
  });
  const bwHBeamGeo = new THREE.BoxGeometry(CUBE_SIZE - 0.28, 0.14, 0.21);
  const bwHGlowGeo = new THREE.BoxGeometry(3.64, 0.032, 0.268);
  [-1.92, 1.92].forEach(by => {
    const hBeam = new THREE.Mesh(bwHBeamGeo, cyberArmorMat);
    hBeam.position.y = by;
    const hGlow = new THREE.Mesh(bwHGlowGeo, electrodeGlowMat);
    hGlow.position.y = by;
    backWallStatic.add(hBeam, hGlow);
  });
  const bwRollerGeo = new THREE.CylinderGeometry(0.045, 0.045, 3.68, 6);
  [-1.82, 1.82].forEach(rx => {
    const feedRoller = new THREE.Mesh(bwRollerGeo, electrodeGlowMat);
    feedRoller.position.set(rx, 0, 0.11);
    backWallStatic.add(feedRoller);
  });
  staticRoot.add(backWallStatic);

  const portalGlowMat = new THREE.MeshBasicMaterial({
    map: portalFieldTex, color: 0xbae6fd, transparent: true, opacity: 0.10, blending: THREE.AdditiveBlending, depthWrite: false,
  });
  const portalSlot = new THREE.Mesh(new THREE.PlaneGeometry(3.56, 3.56), portalGlowMat);
  portalSlot.position.set(0, 0, -half + 0.13);
  cubeGroup.add(portalSlot);

  const rearTunnel = createRearTunnel(cyberArmorMat, maxAnisotropy);
  rearTunnel.rearTunnelGroup.position.set(0, 0, -half + 0.05);
  cubeGroup.add(rearTunnel.rearTunnelGroup);

  const fPlateGeo = createChamferedBoxGeometry(0.50, 0.50, 0.10, { corner: 0.06, edge: 0.022 });
  const fFlangeGeo = new THREE.CylinderGeometry(0.18, 0.22, 0.10, 6);
  const fOuterCapGeo = new THREE.CylinderGeometry(0.062, 0.082, 0.07, 6);
  const fCapBlockGeo = new THREE.BoxGeometry(0.54, 0.15, 0.14);
  const fBusGlowGeo = new THREE.BoxGeometry(0.34, 0.028, 0.188);
  const fPodGeo = createChamferedBoxGeometry(0.30, 1.54, 0.20, { corner: 0.05, edge: 0.028 });
  const fPodTrimGeo = new THREE.BoxGeometry(0.08, 1.32, 0.248);

  const emitterConfigs = [];
  [
    { pos: [0, 0, half - 0.02], rot: [0, 0, 0], center: false },
    { pos: [-half + 0.02, 0, 0], rot: [0, -Math.PI / 2, 0], center: true },
    { pos: [half - 0.02, 0, 0], rot: [0, Math.PI / 2, 0], center: true },
    { pos: [0, half - 0.02, 0], rot: [-Math.PI / 2, 0, 0], center: true },
    { pos: [0, -half + 0.02, 0], rot: [Math.PI / 2, 0, 0], center: true },
  ].forEach(cfg => {
    const fGroup = new THREE.Group();
    fGroup.position.set(...cfg.pos);
    fGroup.rotation.set(...cfg.rot);

    const cOff = 1.56;
    [[-cOff, cOff], [cOff, cOff], [-cOff, -cOff], [cOff, -cOff]].forEach(([ex, ey]) => {
      const mod = new THREE.Group();
      mod.position.set(ex, ey, 0);
      const fPlate = new THREE.Mesh(fPlateGeo, cyberArmorMat);
      fPlate.userData.vColor = 0x1b2644;
      const flange = new THREE.Mesh(fFlangeGeo, cyberChromeMat);
      flange.rotation.x = Math.PI / 2;
      // Разведение по глубине: тыл фланца (-0.034) уходит внутрь плиты (-0.05), лицо (+0.066) выступает над её лицом (+0.05) — нет копланарного Z-fighting
      flange.position.z = 0.016;
      const outerCap = new THREE.Mesh(fOuterCapGeo, electrodeGlowMat);
      outerCap.rotation.x = Math.PI / 2;
      outerCap.position.z = 0.06;
      mod.add(fPlate, flange, outerCap);
      fGroup.add(mod);
    });

    [-0.74, 0.74].forEach(bx => {
      [-1.78, 1.78].forEach(by => {
        const capBlock = new THREE.Mesh(fCapBlockGeo, cyberArmorMat);
        capBlock.position.set(bx, by, 0);
        const busGlow = new THREE.Mesh(fBusGlowGeo, electrodeGlowMat);
        busGlow.position.set(bx, by, 0);
        fGroup.add(capBlock, busGlow);
      });
    });

    if (cfg.center) {
      [-1.42, 1.42].forEach(mx => {
        const pod = new THREE.Mesh(fPodGeo, cyberArmorMat);
        pod.userData.vColor = 0x1a2440;
        pod.position.set(mx, 0, 0);
        const podTrim = new THREE.Mesh(fPodTrimGeo, violetAccentMat);
        podTrim.position.set(mx, 0, 0);
        fGroup.add(pod, podTrim);
      });
      emitterConfigs.push({ pos: cfg.pos, rot: cfg.rot });
    }
    staticRoot.add(fGroup);
  });

  // 4 вращающихся эмиттера граней через 3 InstancedMesh (3 draw calls вместо 44)
  const emitterOuterChromeGeo = new THREE.TorusGeometry(0.62, 0.052, seg(10), seg(32));
  const hexBaseGeo = new THREE.CylinderGeometry(0.22, 0.27, 0.12, 6);
  hexBaseGeo.rotateX(Math.PI / 2);
  const emitterArmorParts = [
    prepareGeometry(new THREE.TorusGeometry(0.49, 0.04, 8, seg(24)), null, 0x150929),
    prepareGeometry(hexBaseGeo, null, 0x1e1138),
  ];
  hexBaseGeo.dispose();
  const clampSrc = new THREE.BoxGeometry(0.13, 0.25, 0.12);
  const _emMat = new THREE.Matrix4();
  const _emQuat = new THREE.Quaternion();
  const _emEuler = new THREE.Euler();
  const _emPos = new THREE.Vector3();
  const _emScale = new THREE.Vector3(1, 1, 1);
  for (let k = 0; k < 6; k++) {
    const a = (k * Math.PI) / 3;
    _emPos.set(Math.cos(a) * 0.62, Math.sin(a) * 0.62, 0);
    _emEuler.set(0, 0, a + Math.PI / 2);
    _emQuat.setFromEuler(_emEuler);
    _emMat.compose(_emPos, _emQuat, _emScale);
    emitterArmorParts.push(prepareGeometry(clampSrc, _emMat, 0x150929));
  }
  clampSrc.dispose();
  const emitterOuterArmorGeo = mergePreparedGeometries(emitterArmorParts);

  const coilRingGeo = new THREE.TorusGeometry(0.37, 0.024, 8, seg(24));
  const centerNeedleGeo = new THREE.ConeGeometry(0.058, 0.34, 8);
  centerNeedleGeo.rotateX(-Math.PI / 2);
  centerNeedleGeo.translate(0, 0, -0.21);
  const emitterInnerGlowGeo = mergePreparedGeometries([
    prepareGeometry(coilRingGeo),
    prepareGeometry(centerNeedleGeo),
  ]);
  coilRingGeo.dispose();
  centerNeedleGeo.dispose();

  const emitterCount = emitterConfigs.length;
  const emitterOuterChromeInst = new THREE.InstancedMesh(emitterOuterChromeGeo, cyberChromeMat, emitterCount);
  const emitterOuterArmorInst = new THREE.InstancedMesh(emitterOuterArmorGeo, cyberArmorMat, emitterCount);
  const emitterInnerGlowInst = new THREE.InstancedMesh(emitterInnerGlowGeo, electrodeGlowMat, emitterCount);
  cubeGroup.add(emitterOuterChromeInst, emitterOuterArmorInst, emitterInnerGlowInst);

  const emitterQuats = emitterConfigs.map(cfg => new THREE.Quaternion().setFromEuler(new THREE.Euler(...cfg.rot)));
  const emitterOffsets = emitterConfigs.map(cfg => new THREE.Vector3(...cfg.pos));
  const emitterSpinOuter = new Float32Array(emitterCount);
  const emitterSpinInner = new Float32Array(emitterCount);
  const _spinQuat = new THREE.Quaternion();
  const _finalQuat = new THREE.Quaternion();
  const _zAxis = new THREE.Vector3(0, 0, 1);

  function updateEmitters(dt) {
    for (let i = 0; i < emitterCount; i++) {
      const dir = i % 2 === 0 ? 1 : -1;
      emitterSpinOuter[i] += dt * 0.52 * dir;
      emitterSpinInner[i] -= dt * 0.63 * dir;

      _spinQuat.setFromAxisAngle(_zAxis, emitterSpinOuter[i]);
      _finalQuat.copy(emitterQuats[i]).multiply(_spinQuat);
      _emMat.compose(emitterOffsets[i], _finalQuat, _emScale);
      emitterOuterChromeInst.setMatrixAt(i, _emMat);
      emitterOuterArmorInst.setMatrixAt(i, _emMat);

      _spinQuat.setFromAxisAngle(_zAxis, emitterSpinInner[i]);
      _finalQuat.copy(emitterQuats[i]).multiply(_spinQuat);
      _emMat.compose(emitterOffsets[i], _finalQuat, _emScale);
      emitterInnerGlowInst.setMatrixAt(i, _emMat);
    }
    emitterOuterChromeInst.instanceMatrix.needsUpdate = true;
    emitterOuterArmorInst.instanceMatrix.needsUpdate = true;
    emitterInnerGlowInst.instanceMatrix.needsUpdate = true;
  }
  updateEmitters(0);

  // -------------------------------------------------------------------------
  // Монументальные боковые треугольные контрфорсы-буферы и массивные башни над ними
  // -------------------------------------------------------------------------
  const towerX = half + 0.80; // 2.975 (внешний край 3.695 — вписывается в экран телефона и ПК)
  const towerW = 1.48;
  const towerH = 3.38;
  const towerD = 1.66;
  const bufBotY = -2.10;
  const bufTopY = 2.10;
  const towerCenterY = bufTopY + 0.02 + towerH / 2; // 3.81
  const bufInnerX = half - 0.04; // 2.135
  const bufOuterX = half + 1.56; // 3.735

  function buildBufferTriangleGeo(sideSign) {
    const shape = new THREE.Shape();
    const xIn = sideSign * bufInnerX;
    const xOut = sideSign * bufOuterX;
    if (sideSign < 0) {
      shape.moveTo(xIn, bufBotY);
      shape.lineTo(xOut, bufBotY);
      shape.lineTo(xIn, bufTopY);
    } else {
      shape.moveTo(xIn, bufBotY);
      shape.lineTo(xIn, bufTopY);
      shape.lineTo(xOut, bufBotY);
    }
    shape.closePath();
    const raw = new THREE.ExtrudeGeometry(shape, {
      depth: 1.52,
      bevelEnabled: true,
      bevelThickness: 0.085,
      bevelSize: 0.065,
      bevelSegments: 1,
    });
    raw.translate(0, 0, -0.76 + 0.05);
    const geo = raw.index ? raw.toNonIndexed() : raw;
    if (geo !== raw) raw.dispose();
    geo.computeVertexNormals();

    // Пропорциональные мировые UV (1 тайл = 2.2 м, в точности как на башнях и платформе)
    const uvAttr = geo.getAttribute('uv');
    if (uvAttr) {
      const invTile = 1 / 2.2;
      for (let i = 0; i < uvAttr.count; i++) {
        uvAttr.setXY(i, uvAttr.getX(i) * invTile, uvAttr.getY(i) * invTile);
      }
      uvAttr.needsUpdate = true;
    }
    return geo;
  }

  function buildBufferEnergyPlaneGeo(sideSign) {
    const shape = new THREE.Shape();
    const xIn = sideSign * (bufInnerX + 0.18);
    const xOut = sideSign * (bufOuterX - 0.30);
    const yBot = bufBotY + 0.24;
    const yTop = bufTopY - 0.42;
    if (sideSign < 0) {
      shape.moveTo(xIn, yBot);
      shape.lineTo(xOut, yBot);
      shape.lineTo(xIn, yTop);
    } else {
      shape.moveTo(xIn, yBot);
      shape.lineTo(xIn, yTop);
      shape.lineTo(xOut, yBot);
    }
    shape.closePath();
    const front = new THREE.ShapeGeometry(shape);
    const back = front.clone();
    front.translate(0, 0, 0.928);
    back.translate(0, 0, -0.828);
    return mergePreparedGeometries([prepareGeometry(front), prepareGeometry(back)]);
  }

  const leftTriEnergyGeo = buildBufferEnergyPlaneGeo(-1);
  const rightTriEnergyGeo = buildBufferEnergyPlaneGeo(1);
  const leftTriVertCount = leftTriEnergyGeo.getAttribute('position').count;
  const rightTriVertCount = rightTriEnergyGeo.getAttribute('position').count;
  const mergedBufEnergyGeo = mergePreparedGeometries([leftTriEnergyGeo, rightTriEnergyGeo]);
  const aSideAttr = new Float32Array(leftTriVertCount + rightTriVertCount);
  aSideAttr.fill(-1.0, 0, leftTriVertCount);
  aSideAttr.fill(1.0, leftTriVertCount, leftTriVertCount + rightTriVertCount);
  mergedBufEnergyGeo.setAttribute('aSide', new THREE.BufferAttribute(aSideAttr, 1));

  // Утопленные технологические цифровые решётки потоков в треугольных буферах с аналитическим антиалиасингом fwidth (без муара и лесенок при зуме)
  const bufferZoneEnergyMat = new THREE.ShaderMaterial({
    uniforms: {
      uTime: { value: 0 },
      uPulseLeft: { value: 0.35 },
      uPulseRight: { value: 0.35 },
      uColorLeft: { value: new THREE.Color(0x38bdf8) },
      uColorRight: { value: new THREE.Color(0x818cf8) },
    },
    vertexShader: `
      attribute float aSide;
      varying float vSide;
      varying vec3 vPos;
      void main() {
        vSide = aSide;
        vPos = position;
        gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
      }
    `,
    fragmentShader: `
      uniform float uTime;
      uniform float uPulseLeft;
      uniform float uPulseRight;
      uniform vec3 uColorLeft;
      uniform vec3 uColorRight;
      varying float vSide;
      varying vec3 vPos;
      void main() {
        float pulse = vSide < 0.0 ? uPulseLeft : uPulseRight;
        vec3 baseCol = vSide < 0.0 ? uColorLeft : uColorRight;
        float flowDir = vSide < 0.0 ? -1.0 : 1.0;
        float fy = fwidth(vPos.y * 12.0);
        float fx = fwidth(vPos.x * 11.0);
        float attY = 1.0 - smoothstep(0.35, 1.15, fy);
        float attX = 1.0 - smoothstep(0.35, 1.15, fx);
        float louver = smoothstep(0.68 - min(0.22, fy * 0.45), 0.96, abs(sin(vPos.y * 12.0))) * attY;
        float dataCol = smoothstep(0.84 - min(0.20, fx * 0.45), 0.98, abs(sin(vPos.x * 11.0))) * attX;
        float chev = pow(0.5 + 0.5 * sin((vPos.y * 7.5 - abs(vPos.x) * 3.8 * flowDir) - uTime * 3.8), 3.5) * attY;
        vec3 col = mix(baseCol, vec3(0.88, 0.97, 1.0), chev * 0.52);
        float alpha = (0.09 + louver * 0.09 + dataCol * 0.06 + chev * 0.24) * (0.42 + pulse * 0.68);
        gl_FragColor = vec4(col, clamp(alpha, 0.0, 0.52));
      }
    `,
    transparent: true,
    blending: THREE.AdditiveBlending,
    depthWrite: false,
    side: THREE.DoubleSide,
    extensions: { derivatives: true },
  });
  const bufferZonesEnergyMesh = new THREE.Mesh(mergedBufEnergyGeo, bufferZoneEnergyMat);
  cubeGroup.add(bufferZonesEnergyMesh);

  const conduitVGeo = new THREE.CylinderGeometry(0.095, 0.11, 0.38, seg(10));
  const sleeveVGeo = new THREE.CylinderGeometry(0.135, 0.135, 0.12, seg(10));
  const pylonSpan = (towerCenterY - towerH / 2) - bufBotY;
  const towerCornerRailGeo = createChamferedBoxGeometry(0.28, towerH + 0.10, 0.12, { corner: 0.032, edge: 0.022 });
  const towerEdgeNeonGeo = new THREE.BoxGeometry(0.040, towerH - 0.24, 0.030);
  const towerFlankFinGeo = createChamferedBoxGeometry(0.26, 0.15, towerD - 0.30, { corner: 0.05, edge: 0.028 });
  const towerPilasterGeo = createChamferedBoxGeometry(0.14, towerH - 0.16, 0.20, { corner: 0.032, edge: 0.024 });
  const towerBodyGeo = createChamferedBoxGeometry(towerW, towerH, towerD, { corner: 0.24, edge: 0.058 });
  const towerCapGeo = createChamferedBoxGeometry(towerW + 0.26, 0.24, towerD + 0.26, { corner: 0.26, edge: 0.048 });
  const towerPlinthGeo = createChamferedBoxGeometry(towerW + 0.34, 0.22, towerD + 0.32, { corner: 0.28, edge: 0.048 });
  const towerCrownGeo = createChamferedBoxGeometry(1.24, 0.22, 1.24, { corner: 0.18, edge: 0.04 });
  const towerCrownCapGeo = createChamferedBoxGeometry(0.92, 0.12, 0.92, { corner: 0.14, edge: 0.026 });
  const towerVisorGeo = createChamferedBoxGeometry(1.29, 0.046, 1.29, { corner: 0.19, edge: 0.008 });
  const towerWaistGeo = createChamferedBoxGeometry(towerW + 0.22, 0.18, towerD + 0.22, { corner: 0.25, edge: 0.038 });
  const towerWaistNeonGeo = createChamferedBoxGeometry(towerW + 0.27, 0.034, towerD + 0.27, { corner: 0.265, edge: 0.008 });

  [-1, 1].forEach((sideSign) => {
    const sx = sideSign * towerX;

    // 1. Массивный литой треугольный контрфорс-буфер (без плоской голографической проволоки по контуру)
    const triBodyGeo = buildBufferTriangleGeo(sideSign);
    const triBodyMesh = new THREE.Mesh(triBodyGeo, cubeReactorArmorMat);
    staticRoot.add(triBodyMesh);

    // Нижняя тяжёлая горизонтальная плита-опора треугольного буфера с чётким ступенчатым рельефом >= 3 см
    const triBaseWidth = bufOuterX - bufInnerX + 0.24;
    const triBaseCenterX = sideSign * ((bufInnerX + bufOuterX) * 0.5);
    const triBaseSill = new THREE.Mesh(createChamferedBoxGeometry(triBaseWidth, 0.24, 1.76, { corner: 0.14, edge: 0.042 }), cyberChromeMat);
    triBaseSill.position.set(triBaseCenterX, bufBotY - 0.05, 0.05);
    const triBaseArmor = new THREE.Mesh(createChamferedBoxGeometry(triBaseWidth - 0.08, 0.12, 1.83, { corner: 0.10, edge: 0.02 }), cyberArmorMat);
    triBaseArmor.userData.vColor = 0x16223d;
    triBaseArmor.position.set(triBaseCenterX, bufBotY - 0.05, 0.05);
    const triBaseNeon = new THREE.Mesh(createChamferedBoxGeometry(triBaseWidth - 0.18, 0.036, 1.89, { corner: 0.08, edge: 0.008 }), electrodeGlowMat);
    triBaseNeon.position.set(triBaseCenterX, bufBotY - 0.05, 0.05);
    // Внутренний вертикальный опорный пилон треугольника + два горизонтальных ребра жёсткости
    const triInnerCol = new THREE.Mesh(new THREE.BoxGeometry(0.22, bufTopY - bufBotY, 1.74), cyberChromeMat);
    triInnerCol.position.set(sideSign * (bufInnerX + 0.08), (bufTopY + bufBotY) * 0.5, 0.05);
    const triStepRib1 = new THREE.Mesh(new THREE.BoxGeometry(triBaseWidth * 0.52, 0.16, 1.76), cyberArmorMat);
    triStepRib1.userData.vColor = 0x1e2c4d;
    triStepRib1.position.set(sideSign * (bufInnerX + triBaseWidth * 0.26), -0.35, 0.05);
    const triStepRib2 = new THREE.Mesh(new THREE.BoxGeometry(triBaseWidth * 0.74, 0.16, 1.76), cyberArmorMat);
    triStepRib2.userData.vColor = 0x1a2644;
    triStepRib2.position.set(sideSign * (bufInnerX + triBaseWidth * 0.37), -1.25, 0.05);
    staticRoot.add(triBaseSill, triBaseArmor, triBaseNeon, triInnerCol, triStepRib1, triStepRib2);

    // Мощная диагональная несущая балка-косынка вдоль гипотенузы контрфорса (чёткие ступеньки >= 3 см)
    const hypStart = new THREE.Vector3(sideSign * bufOuterX, bufBotY, 0.05);
    const hypEnd = new THREE.Vector3(sideSign * bufInnerX, bufTopY, 0.05);
    const hypLen = hypStart.distanceTo(hypEnd);
    const hypMid = new THREE.Vector3().lerpVectors(hypStart, hypEnd, 0.5);
    const hypQuat = new THREE.Quaternion().setFromUnitVectors(
      new THREE.Vector3(0, 1, 0),
      new THREE.Vector3().subVectors(hypEnd, hypStart).normalize()
    );
    const hypBeam = new THREE.Mesh(createChamferedBoxGeometry(0.26, hypLen, 1.78, { corner: 0.06, edge: 0.036 }), cyberChromeMat);
    hypBeam.position.copy(hypMid);
    hypBeam.quaternion.copy(hypQuat);
    const hypCore = new THREE.Mesh(createChamferedBoxGeometry(0.14, hypLen - 0.12, 1.85, { corner: 0.035, edge: 0.018 }), cyberArmorMat);
    hypCore.userData.vColor = 0x1a2442;
    hypCore.position.copy(hypMid);
    hypCore.quaternion.copy(hypQuat);
    const hypNeon = new THREE.Mesh(new THREE.BoxGeometry(0.042, hypLen - 0.22, 1.91), electrodeGlowMat);
    hypNeon.position.copy(hypMid);
    hypNeon.quaternion.copy(hypQuat);
    staticRoot.add(hypBeam, hypCore, hypNeon);

    // Массивная внешняя опорная колонна-бастион от фундамента до башни
    const pylonX = sideSign * (towerX + towerW / 2 - 0.02);
    const outerPylon = new THREE.Mesh(createChamferedBoxGeometry(0.36, pylonSpan, 1.74, { corner: 0.08, edge: 0.04 }), cyberArmorMat);
    outerPylon.userData.vColor = 0x182542;
    outerPylon.position.set(pylonX, bufBotY + pylonSpan / 2, 0.05);
    // Внешние грани брони, хрома и неона НЕ лежат в одной плоскости (иначе z-fighting-мерцание с обеих сторон):
    // броня +0.18, хром +0.21 (выступает на 3 см), неон +0.235 (ещё на 2.5 см). По высоте хром короче брони.
    const outerPylonChrome = new THREE.Mesh(createChamferedBoxGeometry(0.16, pylonSpan - 0.06, 1.80, { corner: 0.04, edge: 0.024 }), cyberChromeMat);
    outerPylonChrome.position.set(pylonX + sideSign * 0.13, bufBotY + pylonSpan / 2 + 0.01, 0.05);
    const outerPylonNeon = new THREE.Mesh(new THREE.BoxGeometry(0.040, pylonSpan - 0.18, 1.85), electrodeGlowMat);
    outerPylonNeon.position.set(pylonX + sideSign * 0.22, bufBotY + pylonSpan / 2, 0.05);
    const pylonShoe = new THREE.Mesh(createChamferedBoxGeometry(0.50, 0.30, 1.88, { corner: 0.10, edge: 0.04 }), cyberChromeMat);
    pylonShoe.position.set(pylonX - sideSign * 0.04, bufBotY + 0.10, 0.05);
    staticRoot.add(outerPylon, outerPylonChrome, outerPylonNeon, pylonShoe);

    // 2. Монументальная многоступенчатая бронебашня (цоколь + тело + пояс + карниз + крона)
    const towerStatic = new THREE.Group();
    towerStatic.position.set(sx, towerCenterY, 0.05);

    const towerBody = new THREE.Mesh(towerBodyGeo, cubeReactorArmorMat);
    const towerCapTop = new THREE.Mesh(towerCapGeo, cyberChromeMat);
    towerCapTop.position.y = towerH / 2 + 0.08;
    const towerCrown = new THREE.Mesh(towerCrownGeo, cyberArmorMat);
    towerCrown.userData.vColor = 0x1b2948;
    towerCrown.position.y = towerH / 2 + 0.26;
    const towerCrownCap = new THREE.Mesh(towerCrownCapGeo, cyberChromeMat);
    towerCrownCap.position.y = towerH / 2 + 0.40;
    const towerVisor = new THREE.Mesh(towerVisorGeo, electrodeGlowMat);
    towerVisor.position.y = towerH / 2 + 0.25;
    const towerCapBot = new THREE.Mesh(towerCapGeo, cyberChromeMat);
    towerCapBot.position.y = -towerH / 2 - 0.04;
    const towerPlinth = new THREE.Mesh(towerPlinthGeo, cyberArmorMat);
    towerPlinth.userData.vColor = 0x141f38;
    towerPlinth.position.y = -towerH / 2 - 0.18;
    const towerWaistBelt = new THREE.Mesh(towerWaistGeo, cyberChromeMat);
    towerWaistBelt.position.y = 0.06;
    const towerWaistNeon = new THREE.Mesh(towerWaistNeonGeo, electrodeGlowMat);
    towerWaistNeon.position.y = 0.06;

    towerStatic.add(
      towerBody, towerCapTop, towerCrown, towerCrownCap, towerVisor,
      towerCapBot, towerPlinth, towerWaistBelt, towerWaistNeon
    );

    // 4 массивных угловых стальных бруса по 45° фаскам башни с чётко выступающим световым швом
    [-1, 1].forEach((sxSign) => {
      [-1, 1].forEach((szSign) => {
        const cx = sxSign * (towerW * 0.5 - 0.105);
        const cz = szSign * (towerD * 0.5 - 0.105);
        const chamferYaw = sxSign * szSign * (Math.PI / 4);
        const rail = new THREE.Mesh(towerCornerRailGeo, cyberChromeMat);
        rail.position.set(cx, 0, cz);
        rail.rotation.y = chamferYaw;
        towerStatic.add(rail);
        if (szSign > 0) {
          const neonEdge = new THREE.Mesh(towerEdgeNeonGeo, electrodeGlowMat);
          neonEdge.position.set(cx + sxSign * 0.056, 0, cz + szSign * 0.056);
          neonEdge.rotation.y = chamferYaw;
          towerStatic.add(neonEdge);
        }
      });
    });

    // Передние рельефные пилястры по бокам экранов + мощные внешние боковые радиаторные рёбра
    [-towerW / 2 + 0.15, towerW / 2 - 0.15].forEach((px) => {
      const pilaster = new THREE.Mesh(towerPilasterGeo, cyberArmorMat);
      pilaster.userData.vColor = 0x1e2c4d;
      pilaster.position.set(px, 0, towerD / 2 + 0.06);
      towerStatic.add(pilaster);
    });
    for (let f = -3; f <= 3; f++) {
      const fin = new THREE.Mesh(towerFlankFinGeo, cyberChromeMat);
      fin.position.set(sideSign * (towerW / 2 + 0.10), f * 0.42, 0);
      towerStatic.add(fin);
    }

    // Тяжёлая вертикальная силовая муфта от основания башни вниз к кубу и буферу
    const vc = new THREE.Mesh(conduitVGeo, cyberChromeMat);
    vc.position.set(-sideSign * (towerW / 2 - 0.16), -towerH / 2 - 0.16, 0);
    const vs = new THREE.Mesh(sleeveVGeo, electrodeGlowMat);
    vs.position.set(-sideSign * (towerW / 2 - 0.16), -towerH / 2 - 0.11, 0);
    towerStatic.add(vc, vs);
    staticRoot.add(towerStatic);
  });

  // -------------------------------------------------------------------------
  // Левая Башня Архива: 5 слотов хранения + верхний дисплей "ШКАЛА АНАЛИЗА И РИСКОВ"
  // -------------------------------------------------------------------------
  const leftStorageGroup = new THREE.Group();
  leftStorageGroup.position.set(-towerX, towerCenterY, 0.05);

  const vaultSlots = [];
  const bayBezelGeo = new THREE.BoxGeometry(1.12, 0.23, 1.58);
  const coreBarGeo = new THREE.BoxGeometry(0.92, 0.12, 1.66);
  const vaultCoreMat = new THREE.MeshStandardMaterial({
    color: 0xffffff,
    emissive: 0x0ea5e9,
    emissiveIntensity: 0.92,
    metalness: 0.45,
    roughness: 0.34,
    envMapIntensity: 0.85,
  });
  const vaultCoreInst = new THREE.InstancedMesh(coreBarGeo, vaultCoreMat, 5);
  leftStorageGroup.add(vaultCoreInst);

  const _slotAnchorDummy = new THREE.Object3D();
  const _slotColor = new THREE.Color();
  const slotColorsState = new Int32Array(5).fill(-1);

  for (let s = 0; s < 5; s++) {
    const sy = -1.32 + s * 0.28;
    const anchor = new THREE.Object3D();
    anchor.position.set(0.0, sy, 0.04);
    leftStorageGroup.add(anchor);

    const bayBezel = new THREE.Mesh(bayBezelGeo, cyberArmorMat);
    bayBezel.userData.vColor = 0x182542;
    bayBezel.position.set(-towerX, towerCenterY + sy, 0.09);
    staticRoot.add(bayBezel);

    _slotAnchorDummy.position.set(0.0, sy, 0.04);
    _slotAnchorDummy.updateMatrix();
    vaultCoreInst.setMatrixAt(s, _slotAnchorDummy.matrix);
    _slotColor.setHex(0x0c1528);
    vaultCoreInst.setColorAt(s, _slotColor);
    vaultSlots.push({ group: anchor, lit: false });
  }
  vaultCoreInst.instanceMatrix.needsUpdate = true;
  if (vaultCoreInst.instanceColor) vaultCoreInst.instanceColor.needsUpdate = true;

  const storageCanvas = document.createElement('canvas');
  storageCanvas.width = 512;
  storageCanvas.height = 460;
  const storageCtx = storageCanvas.getContext('2d');
  const storageScreenTex = new THREE.CanvasTexture(storageCanvas);
  configureUiTextTexture(storageScreenTex, maxAnisotropy, true);

  const scrW = 1.22;
  const scrH = 1.14;
  const scrLocalY = 0.80;
  const scrBezelZ = 0.05 + towerD / 2 + 0.095;
  // Передняя грань рамки-бескожуха = scrBezelZ + 0.055 (0.11 / 2). Экран и контур ДОЛЖНЫ лежать перед ней,
  // иначе текст пропадает за рамкой при малейшей потере точности depth-буфера (MSAA, дальний ракурс).
  const scrSurfaceZ = scrBezelZ + 0.055 + 0.012;
  const scrRimZ = scrSurfaceZ + 0.004;

  // Глубокий бронекожух-рамка экранов башен с верхним и нижним козырьками
  const towerMonitorBezelGeo = createChamferedBoxGeometry(scrW + 0.14, scrH + 0.14, 0.11, { corner: 0.06, edge: 0.024 });
  const towerMonitorHoodGeo = createChamferedBoxGeometry(scrW + 0.18, 0.09, 0.22, { corner: 0.05, edge: 0.018 });
  const leftMonitorBezel = new THREE.Mesh(towerMonitorBezelGeo, cyberArmorMat);
  leftMonitorBezel.userData.vColor = 0x16223d;
  leftMonitorBezel.position.set(-towerX, towerCenterY + scrLocalY, scrBezelZ);
  const leftMonitorHood = new THREE.Mesh(towerMonitorHoodGeo, cyberChromeMat);
  leftMonitorHood.position.set(-towerX, towerCenterY + scrLocalY + scrH * 0.5 + 0.06, scrBezelZ + 0.05);
  const rightMonitorBezel = new THREE.Mesh(towerMonitorBezelGeo, cyberArmorMat);
  rightMonitorBezel.userData.vColor = 0x16223d;
  rightMonitorBezel.position.set(towerX, towerCenterY + scrLocalY, scrBezelZ);
  const rightMonitorHood = new THREE.Mesh(towerMonitorHoodGeo, cyberChromeMat);
  rightMonitorHood.position.set(towerX, towerCenterY + scrLocalY + scrH * 0.5 + 0.06, scrBezelZ + 0.05);
  staticRoot.add(leftMonitorBezel, leftMonitorHood, rightMonitorBezel, rightMonitorHood);

  const leftScrGeo = new THREE.PlaneGeometry(scrW, scrH);
  leftScrGeo.translate(-towerX, towerCenterY + scrLocalY, scrSurfaceZ);
  cubeGroup.add(new THREE.Mesh(
    leftScrGeo,
    new THREE.MeshBasicMaterial({ map: storageScreenTex, side: THREE.DoubleSide, toneMapped: false })
  ));

  // SDF-подписи левой башни (объединены в 1 BatchedText на слое TEXT_LAYER; кегль >= 0.20 >= 10 CSS px в обзоре)
  const leftTitleSdf = createSdfText({
    text: 'АНАЛИЗ',
    font: FONT_SANS,
    fontSize: 0.20,
    color: '#7dd3fc',
    neonColor: '#38bdf8',
    neonOpacity: 0.36,
    position: [0, 0.43, 0],
    debugName: 'Левая башня: заголовок',
    batched: true,
  });
  const leftPctSdf = createSdfText({
    text: '0%',
    font: FONT_MONO,
    fontSize: 0.26,
    color: '#ffffff',
    neonColor: '#38bdf8',
    neonOpacity: 0.40,
    anchorX: 'left',
    textAlign: 'left',
    position: [-0.52, 0.19, 0],
    debugName: 'Левая башня: %',
    batched: true,
  });
  const leftRiskSdf = createSdfText({
    text: 'РИСК 0.00',
    font: FONT_MONO,
    fontSize: 0.20,
    color: '#fde047',
    position: [0, -0.09, 0],
    debugName: 'Левая башня: К-риск',
    batched: true,
  });
  const leftPagesSdf = createSdfText({
    text: 'ЛИСТЫ 0/5',
    font: FONT_MONO,
    fontSize: 0.20,
    color: '#ffffff',
    position: [0, -0.35, 0],
    debugName: 'Левая башня: листы',
    batched: true,
  });
  const leftTowerTextBatch = createSdfBatch(
    [leftTitleSdf, leftPctSdf, leftRiskSdf, leftPagesSdf],
    { side: THREE.FrontSide, name: 'LeftTowerSdfBatch' }
  );
  leftTowerTextBatch.position.set(-towerX, towerCenterY + scrLocalY, scrSurfaceZ + 0.014);
  cubeGroup.add(leftTowerTextBatch);
  cubeGroup.add(leftStorageGroup);

  // -------------------------------------------------------------------------
  // Правая Башня Проекции: оптический излучатель + дисплей реквизитов договора
  // -------------------------------------------------------------------------
  const rightTowerGroup = new THREE.Group();
  rightTowerGroup.position.set(towerX, towerCenterY, 0.05);

  const projBayLocalY = -0.78;
  const projBayFrame = new THREE.Mesh(createChamferedBoxGeometry(1.12, 1.10, 0.22, { corner: 0.14, edge: 0.036 }), cyberArmorMat);
  projBayFrame.userData.vColor = 0x16223d;
  projBayFrame.position.set(towerX, towerCenterY + projBayLocalY, 0.05 + towerD / 2 + 0.03);
  const projRingOuter = new THREE.Mesh(new THREE.TorusGeometry(0.34, 0.048, seg(10), seg(24)), cyberChromeMat);
  projRingOuter.position.set(towerX, towerCenterY + projBayLocalY, 0.05 + towerD / 2 + 0.15);
  const projBarrel = new THREE.Mesh(new THREE.CylinderGeometry(0.22, 0.27, 0.24, seg(16)), cyberArmorMat);
  projBarrel.userData.vColor = 0x1b2744;
  projBarrel.rotation.x = Math.PI / 2;
  projBarrel.position.set(towerX, towerCenterY + projBayLocalY, 0.05 + towerD / 2 + 0.17);
  staticRoot.add(projBayFrame, projRingOuter, projBarrel);

  const rightCamLensMat = new THREE.MeshStandardMaterial({
    color: 0x38bdf8, emissive: 0x38bdf8, emissiveIntensity: 0.55, roughness: 0.28,
  });
  const rightCamLens = new THREE.Mesh(new THREE.SphereGeometry(0.15, seg(16), seg(16)), rightCamLensMat);
  rightCamLens.position.set(0, projBayLocalY, towerD / 2 + 0.26);
  rightTowerGroup.add(rightCamLens);

  // Фон правой башни (2 состояния: ожидание / активна) без текста — все надписи векторные (SDF)
  const projBandCount = 2;
  const projCanvas = document.createElement('canvas');
  projCanvas.width = 512;
  projCanvas.height = 460 * projBandCount;
  const projCtx = projCanvas.getContext('2d');

  function paintProjectionTowerBg(bandIdx, active) {
    const vw = 512;
    const vh = 460;
    projCtx.save();
    projCtx.setTransform(1, 0, 0, 1, 0, bandIdx * vh);
    projCtx.fillStyle = '#030816';
    projCtx.fillRect(0, 0, vw, vh);

    projCtx.strokeStyle = active ? '#7dd3fc' : '#6366f1';
    projCtx.lineWidth = 8;
    projCtx.strokeRect(8, 8, vw - 16, vh - 16);

    // Плашка статуса
    projCtx.fillStyle = active ? 'rgba(56, 189, 248, 0.22)' : 'rgba(15, 23, 42, 0.94)';
    projCtx.strokeStyle = active ? '#38bdf8' : 'rgba(99, 102, 241, 0.72)';
    projCtx.lineWidth = 3.5;
    projCtx.fillRect(20, 110, vw - 40, 88);
    projCtx.strokeRect(20, 110, vw - 40, 88);

    // Две крупные ячейки реквизитов
    projCtx.fillStyle = 'rgba(15, 23, 42, 0.96)';
    projCtx.fillRect(20, 224, vw - 40, 92);
    projCtx.fillRect(20, 336, vw - 40, 92);
    projCtx.strokeStyle = 'rgba(56, 189, 248, 0.35)';
    projCtx.lineWidth = 2.5;
    projCtx.strokeRect(20, 224, vw - 40, 92);
    projCtx.strokeRect(20, 336, vw - 40, 92);
    projCtx.restore();
  }

  paintProjectionTowerBg(0, false);
  paintProjectionTowerBg(1, true);
  const projScreenTex = new THREE.CanvasTexture(projCanvas);
  configureUiTextTexture(projScreenTex, maxAnisotropy, true);
  projScreenTex.repeat.set(1, 1 / projBandCount);

  const rightScrGeo = new THREE.PlaneGeometry(scrW, scrH);
  rightScrGeo.translate(towerX, towerCenterY + scrLocalY, scrSurfaceZ);
  cubeGroup.add(new THREE.Mesh(
    rightScrGeo,
    new THREE.MeshBasicMaterial({ map: projScreenTex, side: THREE.DoubleSide, toneMapped: false })
  ));

  const rightTitleSdf = createSdfText({
    text: 'ПРОЕКЦИЯ',
    font: FONT_SANS,
    fontSize: 0.20,
    color: '#7dd3fc',
    neonColor: '#38bdf8',
    neonOpacity: 0.36,
    position: [0, 0.43, 0],
    debugName: 'Правая башня: заголовок',
    batched: true,
  });
  const rightStatusSdf = createSdfText({
    text: 'ОЖИДАНИЕ',
    font: FONT_MONO,
    fontSize: 0.20,
    color: '#e0e7ff',
    position: [0, 0.18, 0],
    debugName: 'Правая башня: статус',
    batched: true,
  });
  const rightDocSdf = createSdfText({
    text: 'ДОГ. № 238',
    font: FONT_MONO,
    fontSize: 0.20,
    color: '#38bdf8',
    position: [0, -0.09, 0],
    debugName: 'Правая башня: номер',
    batched: true,
  });
  const rightGuaranteeSdf = createSdfText({
    text: '650 000 ₽',
    font: FONT_MONO,
    fontSize: 0.20,
    color: '#fde68a',
    position: [0, -0.35, 0],
    debugName: 'Правая башня: гарантия',
    batched: true,
  });
  const rightTowerTextBatch = createSdfBatch(
    [rightTitleSdf, rightStatusSdf, rightDocSdf, rightGuaranteeSdf],
    { side: THREE.FrontSide, name: 'RightTowerSdfBatch' }
  );
  rightTowerTextBatch.position.set(towerX, towerCenterY + scrLocalY, scrSurfaceZ + 0.014);
  cubeGroup.add(rightTowerTextBatch);
  cubeGroup.add(rightTowerGroup);

  const COMPACT_PROJ_STATUS = {
    'ПРОЕКЦИЯ В ПОЛЕ': 'В ПОЛЕ',
    'МАТЕРИАЛИЗАЦИЯ': 'ЗАГРУЗКА',
    'СИНХРОНИЗАЦИЯ': 'СИНХРО',
  };
  let lastProjScreenKey = '';
  function drawProjectionTowerDisplay(statusLabel = 'ОЖИДАНИЕ', active = false) {
    const key = `${statusLabel}|${active ? 1 : 0}`;
    if (key === lastProjScreenKey) return;
    lastProjScreenKey = key;
    projScreenTex.offset.y = active ? 0 : 0.5;
    const compact = COMPACT_PROJ_STATUS[statusLabel] || statusLabel;
    setSdfText(rightStatusSdf, compact, active ? '#ffffff' : '#e0e7ff');
  }
  drawProjectionTowerDisplay('ОЖИДАНИЕ', false);

  // -------------------------------------------------------------------------
  // Крупная оптимизированная полоса «БАЛАНС ДОГОВОРА» на передней верхней балке куба
  // (кожух вливается в staticRoot = 0 лишних draw calls; 1 динамический экран 1024x200 без mipmap-перегенерации)
  // -------------------------------------------------------------------------
  const balBarW = 3.56;
  const balBarH = 0.68;
  const balCenterY = half - 0.02;
  const balBezelZ = half + 0.275;
  const balSurfaceZ = balBezelZ + 0.05 + 0.012;

  const balBezel = new THREE.Mesh(
    createChamferedBoxGeometry(balBarW + 0.14, balBarH + 0.12, 0.10, { corner: 0.06, edge: 0.02 }),
    cyberArmorMat
  );
  balBezel.userData.vColor = 0x16223d;
  balBezel.position.set(0, balCenterY, balBezelZ);
  const balTopHood = new THREE.Mesh(
    createChamferedBoxGeometry(balBarW + 0.18, 0.058, 0.16, { corner: 0.045, edge: 0.014 }),
    cyberChromeMat
  );
  balTopHood.position.set(0, balCenterY + balBarH * 0.5 + 0.05, balBezelZ + 0.024);
  const balBotSill = new THREE.Mesh(
    createChamferedBoxGeometry(balBarW + 0.16, 0.046, 0.14, { corner: 0.04, edge: 0.012 }),
    cyberChromeMat
  );
  balBotSill.position.set(0, balCenterY - balBarH * 0.5 - 0.044, balBezelZ + 0.018);
  staticRoot.add(balBezel, balTopHood, balBotSill);

  const balanceBarCanvas = document.createElement('canvas');
  balanceBarCanvas.width = 1024;
  balanceBarCanvas.height = 200;
  const balanceBarCtx = balanceBarCanvas.getContext('2d');
  const balanceBarTex = new THREE.CanvasTexture(balanceBarCanvas);
  configureDynamicTexture(balanceBarTex, maxAnisotropy, true);

  const balanceBarGeo = new THREE.PlaneGeometry(balBarW, balBarH);
  balanceBarGeo.translate(0, balCenterY, balSurfaceZ);
  const balanceBarMat = new THREE.MeshBasicMaterial({
    map: balanceBarTex,
    transparent: true,
    opacity: 0,
    depthWrite: false,
    toneMapped: false,
  });
  const balanceBarMesh = new THREE.Mesh(balanceBarGeo, balanceBarMat);
  balanceBarMesh.name = 'CubeBeamBalanceBar';
  balanceBarMesh.visible = false;
  cubeGroup.add(balanceBarMesh);

  // Векторные SDF-подписи полосы баланса договора (кегль >= 0.20 >= 10 CSS px в обзоре, без strokeText и maxWidth)
  const balSupSdf = createSdfText({
    text: 'ПОСТАВЩИК 50%',
    font: FONT_SANS,
    fontSize: 0.205,
    color: '#fca5a5',
    anchorX: 'left',
    textAlign: 'left',
    position: [-balBarW * 0.475, balBarH * 0.30, 0],
    debugName: 'Баланс: поставщик',
    batched: true,
  });
  const balTitleSdf = createSdfText({
    text: 'БАЛАНС',
    font: FONT_SANS,
    fontSize: 0.205,
    color: '#ffffff',
    neonColor: '#38bdf8',
    neonOpacity: 0.38,
    position: [0, balBarH * 0.30, 0],
    debugName: 'Баланс: заголовок',
    batched: true,
  });
  const balCliSdf = createSdfText({
    text: 'КЛИЕНТ 50%',
    font: FONT_SANS,
    fontSize: 0.205,
    color: '#86efac',
    anchorX: 'right',
    textAlign: 'right',
    position: [balBarW * 0.475, balBarH * 0.30, 0],
    debugName: 'Баланс: клиент',
    batched: true,
  });
  const balStatusSdf = createSdfText({
    text: 'РАВНОВЕСИЕ (50% / 50%)',
    font: FONT_SANS,
    fontSize: 0.20,
    color: '#86efac',
    position: [0, -balBarH * 0.31, 0],
    debugName: 'Баланс: статус',
    batched: true,
  });
  const balanceBarSdfItems = [balSupSdf, balTitleSdf, balCliSdf, balStatusSdf];
  const balanceBarTextBatch = createSdfBatch(balanceBarSdfItems, {
    side: THREE.FrontSide,
    name: 'CubeBeamBalanceBarSdf',
  });
  balanceBarTextBatch.position.set(0, balCenterY, balSurfaceZ + 0.015);
  balanceBarTextBatch.visible = false;
  balanceBarSdfItems.forEach((m) => setSdfOpacity(m, 0));
  cubeGroup.add(balanceBarTextBatch);

  let lastBalanceSupPct = -1;
  let lastBalanceCliPct = -1;
  let lastBalanceReveal = -1;

  function drawBalanceBar(supplierPct = 50, clientPct = null) {
    const sup = Math.min(100, Math.max(0, Math.round(Number.isFinite(supplierPct) ? supplierPct : 50)));
    const cli = clientPct === null || clientPct === undefined
      ? 100 - sup
      : Math.min(100, Math.max(0, Math.round(Number.isFinite(clientPct) ? clientPct : 100 - sup)));
    if (sup === lastBalanceSupPct && cli === lastBalanceCliPct) return false;
    lastBalanceSupPct = sup;
    lastBalanceCliPct = cli;

    const w = 1024;
    const h = 200;
    const ctx = balanceBarCtx;
    ctx.save();
    ctx.setTransform(1, 0, 0, 1, 0, 0);
    ctx.clearRect(0, 0, w, h);

    // Гранёная подложка табло (только рамка и шкала без текста — текст векторный SDF)
    const cut = 20;
    ctx.beginPath();
    ctx.moveTo(6 + cut, 6);
    ctx.lineTo(w - 6 - cut, 6);
    ctx.lineTo(w - 6, 6 + cut);
    ctx.lineTo(w - 6, h - 6 - cut);
    ctx.lineTo(w - 6 - cut, h - 6);
    ctx.lineTo(6 + cut, h - 6);
    ctx.lineTo(6, h - 6 - cut);
    ctx.lineTo(6, 6 + cut);
    ctx.closePath();
    ctx.fillStyle = 'rgba(4, 9, 22, 0.97)';
    ctx.fill();
    ctx.strokeStyle = sup > 50 ? '#ef4444' : '#22c55e';
    ctx.lineWidth = 6;
    ctx.stroke();

    // Крупная высококонтрастная шкала перевеса сторон: красная и зелёная полоски
    const bx = 34;
    const by = 78;
    const bw = w - 68;
    const bh = 44;
    const supW = Math.round(bw * (sup / 100));

    const supGrad = ctx.createLinearGradient(bx, by, bx + Math.max(1, supW), by);
    supGrad.addColorStop(0, '#b91c1c');
    supGrad.addColorStop(0.55, '#ef4444');
    supGrad.addColorStop(1, '#f87171');
    ctx.fillStyle = supGrad;
    ctx.fillRect(bx, by, supW, bh);

    const cliGrad = ctx.createLinearGradient(bx + supW, by, bx + bw, by);
    cliGrad.addColorStop(0, '#4ade80');
    cliGrad.addColorStop(0.45, '#22c55e');
    cliGrad.addColorStop(1, '#15803d');
    ctx.fillStyle = cliGrad;
    ctx.fillRect(bx + supW, by, bw - supW, bh);

    ctx.fillStyle = 'rgba(255, 255, 255, 0.16)';
    ctx.fillRect(bx, by, bw, 10);

    ctx.fillStyle = 'rgba(255, 255, 255, 0.45)';
    ctx.fillRect(bx + bw * 0.5 - 1.5, by - 5, 3, bh + 10);
    ctx.fillStyle = '#ffffff';
    ctx.fillRect(bx + supW - 2.5, by - 3, 5, bh + 6);

    ctx.strokeStyle = '#e2e8f0';
    ctx.lineWidth = 3.5;
    ctx.strokeRect(bx, by, bw, bh);

    ctx.restore();
    balanceBarTex.needsUpdate = true;

    setSdfText(balSupSdf, `ПОСТАВЩИК ${sup}%`);
    setSdfText(balCliSdf, `КЛИЕНТ ${cli}%`);
    const statusText = sup > 50
      ? `ПЕРЕВЕС ПОСТАВЩИКА (${sup}% / ${cli}%)`
      : 'РАВНОВЕСИЕ (50% / 50%)';
    setSdfText(balStatusSdf, statusText, sup > 50 ? '#fca5a5' : '#86efac');
    return true;
  }

  function updateBalanceBar(supplierPct = 50, clientPct = null, scalesReveal = 1) {
    // Полоса баланса появляется строго после выхода кибер-весов (scalesReveal > 0.65)
    const rawRev = Number.isFinite(scalesReveal) ? scalesReveal : 0;
    const barRev = rawRev <= 0.65 ? 0 : Math.min(1, (rawRev - 0.65) / 0.35);
    const smoothRev = barRev * barRev * (3 - 2 * barRev);
    if (smoothRev !== lastBalanceReveal) {
      lastBalanceReveal = smoothRev;
      const shown = smoothRev > 0.01;
      balanceBarMesh.visible = shown;
      balanceBarMat.opacity = smoothRev;
      balanceBarTextBatch.visible = shown;
      for (let i = 0; i < balanceBarSdfItems.length; i++) {
        setSdfOpacity(balanceBarSdfItems[i], smoothRev);
      }
    }
    return drawBalanceBar(supplierPct, clientPct);
  }
  drawBalanceBar(50, 50);

  // Финальное объединение всей статической геометрии куба по материалам (6 draw calls вместо ~600!)
  // с немедленным освобождением временных исходных буферов для экономии GPU/RAM памяти
  staticRoot.updateMatrixWorld(true);
  const tempGeosToDispose = new Set();
  staticRoot.traverse(obj => {
    if (obj.isMesh && matBuckets.has(obj.material)) {
      const vColor = obj.material === cyberArmorMat ? (obj.userData.vColor ?? 0x150929) : null;
      matBuckets.get(obj.material).push(prepareGeometry(obj.geometry, obj.matrixWorld, vColor));
      tempGeosToDispose.add(obj.geometry);
    }
  });
  tempGeosToDispose.forEach(g => g?.dispose?.());

  matBuckets.forEach((geos, mat) => {
    const merged = mergePreparedGeometries(geos);
    if (merged) {
      cubeGroup.add(new THREE.Mesh(merged, mat));
    }
  });

  // Пока лист втягивается в накопитель, процент и поток меняются каждый кадр.
  // Экран рисуется на компактном 512x460 холсте без mipmap-перегенерации не чаще ~7 раз в секунду; смена числа листов рисуется сразу.
  const STORAGE_REDRAW_MIN_MS = 140;
  let lastDrawnKey = '';
  let lastStorageStructKey = '';
  let lastStorageDrawAt = -Infinity;
  function drawStorageTelemetry(telemetry) {
    const key = `${telemetry.chargePct}|${telemetry.storedCount}|${telemetry.statusLabel}|${telemetry.flowMbps}`;
    if (key === lastDrawnKey) return;
    const structKey = `${telemetry.storedCount}|${telemetry.statusLabel}`;
    const nowMs = performance.now();
    if (structKey === lastStorageStructKey && nowMs - lastStorageDrawAt < STORAGE_REDRAW_MIN_MS) return;
    lastDrawnKey = key;
    lastStorageStructKey = structKey;
    lastStorageDrawAt = nowMs;

    const pct = telemetry.chargePct;
    const vw = 512;
    const vh = 460;
    storageCtx.save();
    storageCtx.setTransform(1, 0, 0, 1, 0, 0);
    storageCtx.fillStyle = '#030816';
    storageCtx.fillRect(0, 0, vw, vh);

    storageCtx.strokeStyle = pct >= 80 ? '#ff5c7c' : '#38bdf8';
    storageCtx.lineWidth = 8;
    storageCtx.strokeRect(8, 8, vw - 16, vh - 16);

    if (pct >= 80) {
      storageCtx.fillStyle = '#881337';
      storageCtx.fillRect(18, 108, 224, 92);
      storageCtx.strokeStyle = '#ff5c7c';
      storageCtx.lineWidth = 3;
      storageCtx.strokeRect(18, 108, 224, 92);
    }

    const bx = 256, by = 122, bw = 232, bh = 64;
    storageCtx.strokeStyle = 'rgba(125, 211, 252, 0.85)';
    storageCtx.lineWidth = 4;
    storageCtx.strokeRect(bx, by, bw, bh);

    const segW = (bw - 24) / 5;
    for (let s = 0; s < 5; s++) {
      const segMin = s * 20;
      const segFill = Math.min(1, Math.max(0, (pct - segMin) / 20));
      const sx = bx + 8 + s * (segW + 2);
      storageCtx.fillStyle = 'rgba(30, 41, 59, 0.88)';
      storageCtx.fillRect(sx, by + 8, segW - 2, bh - 16);
      if (segFill > 0.02) {
        storageCtx.fillStyle = s >= 4 ? '#f43f5e' : (s >= 3 ? '#a855f7' : '#38bdf8');
        storageCtx.fillRect(sx, by + 8, (segW - 2) * segFill, bh - 16);
      }
    }

    // Две крупные ячейки под SDF-строки К-РИСК и ЛИСТЫ
    const danger = pct >= 60;
    storageCtx.fillStyle = danger ? '#881337' : 'rgba(15, 23, 42, 0.96)';
    storageCtx.fillRect(20, 224, vw - 40, 92);
    storageCtx.strokeStyle = danger ? '#ff5c7c' : 'rgba(56, 189, 248, 0.35)';
    storageCtx.lineWidth = 2.5;
    storageCtx.strokeRect(20, 224, vw - 40, 92);

    storageCtx.fillStyle = 'rgba(15, 23, 42, 0.96)';
    storageCtx.fillRect(20, 336, vw - 40, 92);
    storageCtx.strokeStyle = 'rgba(56, 189, 248, 0.35)';
    storageCtx.strokeRect(20, 336, vw - 40, 92);
    storageCtx.restore();
    storageScreenTex.needsUpdate = true;

    // Обновление SDF-надписей сменой строки без перезаливки шрифтовой текстуры
    setSdfText(leftPctSdf, `${pct}%`, '#ffffff');
    setSdfText(leftRiskSdf, `РИСК ${telemetry.riskCoeff.toFixed(2)}`, danger ? '#ffffff' : '#fde047');
    setSdfText(leftPagesSdf, `ЛИСТЫ ${telemetry.storedCount}/${telemetry.totalCount}`, '#ffffff');
  }

  function updateStorageDisplay(telemetry) {
    const filledFloat = telemetry.rawFraction * vaultSlots.length;
    let colorDirty = false;
    for (let i = 0; i < vaultSlots.length; i++) {
      const slot = vaultSlots[i];
      const cellFill = Math.min(1, Math.max(0, filledFloat - i));
      const isActive = cellFill > 0.05;
      slot.lit = cellFill >= 0.99;
      const targetHex = isActive ? (i >= 3 ? 0xf43f5e : 0x0ea5e9) : 0x0c1528;
      if (slotColorsState[i] !== targetHex) {
        slotColorsState[i] = targetHex;
        _slotColor.setHex(targetHex);
        vaultCoreInst.setColorAt(i, _slotColor);
        colorDirty = true;
      }
    }
    if (colorDirty && vaultCoreInst.instanceColor) {
      vaultCoreInst.instanceColor.needsUpdate = true;
    }
    drawStorageTelemetry(telemetry);
  }

  function setVaultSlotLit(idx, lit) {
    const slot = vaultSlots[idx];
    if (!slot) return;
    slot.lit = lit;
    const targetHex = lit ? (idx >= 3 ? 0xf43f5e : 0x0ea5e9) : 0x0c1528;
    if (slotColorsState[idx] !== targetHex) {
      slotColorsState[idx] = targetHex;
      _slotColor.setHex(targetHex);
      vaultCoreInst.setColorAt(idx, _slotColor);
      if (vaultCoreInst.instanceColor) vaultCoreInst.instanceColor.needsUpdate = true;
    }
  }

  drawStorageTelemetry({
    chargePct: 0,
    rawFraction: 0,
    storedCount: 0,
    totalCount: 5,
    indexCoeff: 0,
    riskCoeff: 0,
    flowMbps: 0,
    statusLabel: 'ОЖИДАНИЕ',
  });

  function updateBufferZones(t, pulseLeft = 0.35, pulseRight = 0.35) {
    bufferZoneEnergyMat.uniforms.uTime.value = t;
    bufferZoneEnergyMat.uniforms.uPulseLeft.value = pulseLeft;
    bufferZoneEnergyMat.uniforms.uPulseRight.value = pulseRight;
    pillarPulseMat.uniforms.uTime.value = t;
    pillarPulseMat.uniforms.uIntensity.value = Math.min(1.15, violetAccentMat.emissiveIntensity / 0.85);
  }

  return {
    cubeGroup,
    updateEmitters,
    portalFieldTex,
    portalGlowMat,
    vaultSlots,
    setVaultSlotLit,
    updateStorageDisplay,
    drawStorageTelemetry,
    drawProjectionTowerDisplay,
    updateBalanceBar,
    balanceBarMesh,
    balanceBarTex,
    updateBufferZones,
    rightCamLens,
    rightCamLensMat,
    updateRearTunnel: rearTunnel.updateTunnel,
    materials: {
      electrodeGlowMat,
      violetAccentMat,
      cubeReactorArmorMat,
    },
  };
}
