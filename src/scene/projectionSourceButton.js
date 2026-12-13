import * as THREE from 'three';
import {
  createChamferedBoxGeometry,
  createChamferedPlaneGeometry,
  prepareGeometry,
  mergePreparedGeometries,
} from '../core/geometryMerge.js';
import { configureDynamicTexture } from '../core/textures.js';

function chamferPath(c, x, y, w, h, r) {
  c.beginPath();
  c.moveTo(x + r, y); c.lineTo(x + w - r, y); c.lineTo(x + w, y + r);
  c.lineTo(x + w, y + h - r); c.lineTo(x + w - r, y + h); c.lineTo(x + r, y + h);
  c.lineTo(x, y + h - r); c.lineTo(x, y + Math.max(0, r)); c.closePath();
}

/**
 * Многослойная выпуклая геометрия клавиши-кристалла со ступенчатыми фасками и выгнутым продольным куполом:
 * даёт глубокий физический объём, острые блики на гранях и плавный выпуклый профиль спереди.
 */
function createConvexLazuriteCapGeometry(width = 1.12, height = 0.36) {
  const parts = [];
  const _m = new THREE.Matrix4();

  // Основание клавиши (широкая гранёная юбка, входящая в хромированный колодец)
  const skirtGeo = createChamferedBoxGeometry(width, 0.056, height, { corner: 0.072, edge: 0.020 });
  skirtGeo.rotateX(Math.PI / 2);
  parts.push(prepareGeometry(skirtGeo, _m.makeTranslation(0, 0, -0.008), 0x0b2a78));
  skirtGeo.dispose();

  // Средний ступенчатый ярус с выраженной гранью-ступенькой
  const midGeo = createChamferedBoxGeometry(width - 0.048, 0.058, height - 0.036, { corner: 0.062, edge: 0.022 });
  midGeo.rotateX(Math.PI / 2);
  parts.push(prepareGeometry(midGeo, _m.makeTranslation(0, 0, 0.026), 0x1649c4));
  midGeo.dispose();

  // Верхняя выпуклая подушка-линза с дополнительным выгибом по центру (купол +Z)
  const crownW = width - 0.096;
  const crownH = height - 0.072;
  const crownGeo = createChamferedBoxGeometry(crownW, 0.048, crownH, { corner: 0.052, edge: 0.020 });
  crownGeo.rotateX(Math.PI / 2);

  const pos = crownGeo.getAttribute('position');
  const hw = crownW * 0.5;
  const hh = crownH * 0.5;
  for (let i = 0; i < pos.count; i++) {
    const px = pos.getX(i);
    const py = pos.getY(i);
    const pz = pos.getZ(i);
    if (pz > -0.002) {
      const nx = Math.min(1, Math.abs(px) / Math.max(0.001, hw));
      const ny = Math.min(1, Math.abs(py) / Math.max(0.001, hh));
      const dome = Math.max(0, (1 - nx * nx * 0.80) * (1 - ny * ny * 0.88));
      const frontLift = Math.max(0, (pz + 0.002) / 0.026);
      pos.setZ(i, pz + dome * 0.028 * Math.min(1, frontLift));
    }
  }
  crownGeo.computeVertexNormals();
  parts.push(prepareGeometry(crownGeo, _m.makeTranslation(0, 0, 0.050), 0x2563eb));
  crownGeo.dispose();

  // Центральная выпуклая хрустальная накладка-кабошон на самой вершине клавиши
  const domeGeo = new THREE.BoxGeometry(crownW - 0.045, crownH - 0.036, 0.022, 16, 8, 1);
  const dPos = domeGeo.getAttribute('position');
  const dhw = (crownW - 0.045) * 0.5;
  const dhh = (crownH - 0.036) * 0.5;
  for (let i = 0; i < dPos.count; i++) {
    const dx = dPos.getX(i);
    const dy = dPos.getY(i);
    const dz = dPos.getZ(i);
    const ux = Math.min(1, Math.abs(dx) / Math.max(0.001, dhw));
    const uy = Math.min(1, Math.abs(dy) / Math.max(0.001, dhh));
    // Скос углов восьмигранником + плавный сферический подушкообразный свод
    const cornerCut = Math.max(0, ux * 0.42 + uy * 0.58 - 0.86);
    if (cornerCut > 0) {
      const shrink = Math.max(0.72, 1 - cornerCut * 0.9);
      dPos.setX(i, dx * shrink);
      dPos.setY(i, dy * shrink);
    }
    const arch = Math.cos(ux * Math.PI * 0.46) * Math.cos(uy * Math.PI * 0.46);
    if (dz > 0) {
      dPos.setZ(i, 0.006 + arch * 0.028);
    } else {
      dPos.setZ(i, -0.006);
    }
  }
  domeGeo.computeVertexNormals();
  parts.push(prepareGeometry(domeGeo, _m.makeTranslation(0, 0, 0.068), 0x2b6ef5));
  domeGeo.dispose();

  return mergePreparedGeometries(parts);
}

function drawProjectorIcon(c, cx, cy, on) {
  c.save();
  c.translate(cx, cy);

  // Внутренний ореол вокруг значка излучателя
  const halo = c.createRadialGradient(0, 6, 6, 0, 6, 92);
  halo.addColorStop(0, on ? 'rgba(96, 165, 250, 0.55)' : 'rgba(56, 189, 248, 0.65)');
  halo.addColorStop(1, 'rgba(30, 64, 175, 0)');
  c.fillStyle = halo;
  c.beginPath();
  c.arc(0, 6, 92, 0, Math.PI * 2);
  c.fill();

  const beam = c.createLinearGradient(0, 44, 0, -84);
  beam.addColorStop(0, on ? 'rgba(147, 197, 253, 0.95)' : 'rgba(125, 211, 252, 0.78)');
  beam.addColorStop(1, 'rgba(59, 130, 246, 0)');
  c.fillStyle = beam;
  c.beginPath();
  c.moveTo(-20, 38); c.lineTo(20, 38); c.lineTo(82, -78); c.lineTo(-82, -78); c.closePath();
  c.fill();

  c.strokeStyle = on ? '#bae6fd' : '#93c5fd';
  c.lineWidth = 7;
  c.setLineDash(on ? [] : [15, 10]);
  c.strokeRect(-80, -94, 160, 32);
  c.setLineDash([]);

  c.fillStyle = '#eff6ff';
  chamferPath(c, -48, 36, 96, 38, 10);
  c.fill();

  c.fillStyle = on ? '#1d4ed8' : '#2563eb';
  c.beginPath();
  c.arc(0, 55, 12, 0, Math.PI * 2);
  c.fill();
  c.fillStyle = '#dbeafe';
  c.beginPath();
  c.arc(-3, 52, 4.5, 0, Math.PI * 2);
  c.fill();
  c.restore();
}

/**
 * Передняя кнопка «ПРОЕКЦИЯ» на выносном причале платформы:
 * установлена на торце под наклоном вперёд к зрителю и выполнена выпуклой многогранной клавишей
 * ярко-глубокого лазуритового цвета с физическим объёмом и самосветящимся кристаллом.
 */
export function createProjectionSourceButton({ chromeMat, maxAnisotropy = 4 }) {
  const group = new THREE.Group();
  group.name = 'ProjectionSourceButton';
  // Вынесена на самый передний край пирса и приподнята над кромкой, чтобы не перекрываться корпусом
  group.position.set(0, 0.27, 2.12);

  const _m = new THREE.Matrix4();
  const _q = new THREE.Quaternion();
  const _e = new THREE.Euler();
  const _p = new THREE.Vector3();
  const _s = new THREE.Vector3(1, 1, 1);

  // Массивный скошенный пьедестал-основание цвета тёмного ультрамарина
  const housingMat = new THREE.MeshStandardMaterial({
    color: 0xffffff,
    vertexColors: true,
    roughness: 0.36,
    metalness: 0.82,
    envMapIntensity: 1.45,
  });
  const housingParts = [];

  const plinthGeo = createChamferedBoxGeometry(1.30, 0.16, 0.40, { corner: 0.10, edge: 0.032 });
  housingParts.push(prepareGeometry(plinthGeo, _m.makeTranslation(0, -0.02, -0.02), 0x0c1e4a));
  plinthGeo.dispose();

  // Наклонный косой ложемент под клавишу (развёрнут лицевым срезом вперёд к камере)
  const cradleGeo = createChamferedBoxGeometry(1.24, 0.14, 0.36, { corner: 0.085, edge: 0.026 });
  cradleGeo.rotateX(Math.PI / 2);
  _p.set(0, 0.125, 0.035);
  _e.set(-0.42, 0, 0);
  _q.setFromEuler(_e);
  _m.compose(_p, _q, _s);
  housingParts.push(prepareGeometry(cradleGeo, _m, 0x102a6b));
  cradleGeo.dispose();

  const housing = new THREE.Mesh(mergePreparedGeometries(housingParts), housingMat);

  // Объёмная хромированная оправа-колодец вокруг выпуклой клавиши (повторяет наклон вперёд)
  const bezelParts = [];
  const bezelGeo = createChamferedBoxGeometry(1.20, 0.075, 0.40, { corner: 0.078, edge: 0.022 });
  bezelGeo.rotateX(Math.PI / 2);
  _p.set(0, 0.132, 0.055);
  _e.set(-0.42, 0, 0);
  _q.setFromEuler(_e);
  _m.compose(_p, _q, _s);
  bezelParts.push(prepareGeometry(bezelGeo, _m));
  bezelGeo.dispose();

  const sideGuardGeo = createChamferedBoxGeometry(0.065, 0.32, 0.12, { corner: 0.016, edge: 0.012 });
  for (const sx of [-0.61, 0.61]) {
    _p.set(sx, 0.135, 0.068);
    _m.compose(_p, _q, _s);
    bezelParts.push(prepareGeometry(sideGuardGeo, _m));
  }
  sideGuardGeo.dispose();

  const bezel = new THREE.Mesh(mergePreparedGeometries(bezelParts), chromeMat);

  // Передняя световая полоса-маяк лазуритового свечения на торце пьедестала
  const ledMat = new THREE.MeshBasicMaterial({ color: 0x3b82f6, toneMapped: false, fog: false });
  const ledStrip = new THREE.Mesh(new THREE.BoxGeometry(0.96, 0.022, 0.018), ledMat);
  ledStrip.position.set(0, -0.015, 0.184);

  // Наклон вперёд к зрителю (~24° от вертикали): лицевая грань смотрит прямо в камеру и немного вверх
  const tilt = new THREE.Group();
  tilt.position.set(0, 0.142, 0.082);
  tilt.rotation.x = -0.42;

  // Ярко-глубокий лазуритовый полированный материал с лаковым глянцем (clearcoat) и внутренним свечением
  const capMat = new THREE.MeshPhysicalMaterial({
    color: 0xffffff,
    vertexColors: true,
    emissive: 0x1545c8,
    emissiveIntensity: 0.92,
    roughness: 0.14,
    metalness: 0.18,
    clearcoat: 1.0,
    clearcoatRoughness: 0.08,
    reflectivity: 1.0,
    envMapIntensity: 1.85,
  });
  const cap = new THREE.Mesh(createConvexLazuriteCapGeometry(1.12, 0.36), capMat);
  cap.userData.roboButtonId = 'toggle-deploy';

  // Выгнутая фронтальная табличка на вершине купола клавиши (подразделённая сетка повторяет выпуклый свод кабошона)
  const labelCanvas = document.createElement('canvas');
  labelCanvas.width = 1024;
  labelCanvas.height = 320;
  const ctx = labelCanvas.getContext('2d');
  const labelTex = new THREE.CanvasTexture(labelCanvas);
  configureDynamicTexture(labelTex, maxAnisotropy, true);

  const labelW = 0.96;
  const labelH = 0.255;
  const labelGeo = new THREE.PlaneGeometry(labelW, labelH, 16, 8);
  const lPos = labelGeo.getAttribute('position');
  const lhw = labelW * 0.5;
  const lhh = labelH * 0.5;
  for (let i = 0; i < lPos.count; i++) {
    const lx = lPos.getX(i);
    const ly = lPos.getY(i);
    const ux = Math.min(1, Math.abs(lx) / lhw);
    const uy = Math.min(1, Math.abs(ly) / lhh);
    const arch = Math.cos(ux * Math.PI * 0.46) * Math.cos(uy * Math.PI * 0.46);
    lPos.setZ(i, arch * 0.028);
  }
  labelGeo.computeVertexNormals();
  labelGeo.computeBoundingSphere();

  const labelMat = new THREE.MeshBasicMaterial({
    map: labelTex,
    transparent: true,
    toneMapped: false,
    fog: false,
    polygonOffset: true,
    polygonOffsetFactor: -2,
    polygonOffsetUnits: -2,
  });
  const label = new THREE.Mesh(labelGeo, labelMat);
  label.position.z = 0.0765;

  // Двойной сияющий гранёный контур по ступеням выпуклой клавиши
  const rimMat = new THREE.LineBasicMaterial({
    color: 0x60a5fa,
    transparent: true,
    opacity: 0.88,
    blending: THREE.AdditiveBlending,
    depthWrite: false,
    fog: false,
  });
  const outerPlaneGeo = createChamferedPlaneGeometry(1.10, 0.345, 0.064);
  const innerPlaneGeo = createChamferedPlaneGeometry(1.01, 0.295, 0.048);
  const outerRimGeo = new THREE.EdgesGeometry(outerPlaneGeo, 20);
  const innerRimGeo = new THREE.EdgesGeometry(innerPlaneGeo, 20);
  outerPlaneGeo.dispose();
  innerPlaneGeo.dispose();
  innerRimGeo.translate(0, 0, 0.026);
  const rim = new THREE.LineSegments(outerRimGeo, rimMat);
  rim.position.z = 0.046;
  const innerRim = new THREE.LineSegments(innerRimGeo, rimMat);
  innerRim.position.z = 0.046;

  tilt.add(cap, label, rim, innerRim);
  group.add(housing, bezel, ledStrip, tilt);

  let lastKey = '';
  function drawLabel(deployed, hovered, pressed) {
    const key = `${deployed}|${hovered}|${pressed}`;
    if (key === lastKey) return;
    lastKey = key;

    const W = labelCanvas.width;
    const H = labelCanvas.height;
    ctx.clearRect(0, 0, W, H);

    // Глубокая лазуритовая подложка с объёмным внутренним свечением и верхним бликом линзы
    chamferPath(ctx, 8, 8, W - 16, H - 16, 44);
    const bg = ctx.createLinearGradient(0, 0, 0, H);
    if (hovered) {
      bg.addColorStop(0, '#3b82f6');
      bg.addColorStop(0.36, '#1d4ed8');
      bg.addColorStop(0.76, '#132f8c');
      bg.addColorStop(1, '#09184d');
    } else {
      bg.addColorStop(0, '#2563eb');
      bg.addColorStop(0.38, '#173da6');
      bg.addColorStop(0.78, '#0e2469');
      bg.addColorStop(1, '#07133d');
    }
    ctx.fillStyle = bg;
    ctx.fill();

    // Радиальное сияние из центра лазуритового камня + золотисто-пиритовые искры лазурита
    ctx.save();
    chamferPath(ctx, 10, 10, W - 20, H - 20, 42);
    ctx.clip();

    const coreGlow = ctx.createRadialGradient(W * 0.48, H * 0.42, 24, W * 0.48, H * 0.5, W * 0.56);
    coreGlow.addColorStop(0, hovered ? 'rgba(96, 165, 250, 0.52)' : 'rgba(59, 130, 246, 0.40)');
    coreGlow.addColorStop(0.55, 'rgba(29, 78, 216, 0.16)');
    coreGlow.addColorStop(1, 'rgba(10, 25, 78, 0)');
    ctx.fillStyle = coreGlow;
    ctx.fillRect(0, 0, W, H);

    // Верхний выпуклый глянцевый блик (эффект полированного кабошона)
    const gloss = ctx.createLinearGradient(0, 10, 0, H * 0.46);
    gloss.addColorStop(0, 'rgba(219, 234, 254, 0.46)');
    gloss.addColorStop(0.45, 'rgba(147, 197, 253, 0.16)');
    gloss.addColorStop(1, 'rgba(59, 130, 246, 0)');
    ctx.fillStyle = gloss;
    chamferPath(ctx, 26, 16, W - 52, H * 0.42, 32);
    ctx.fill();

    // Нижний глубокий рефлекс на фаске
    const bottomRefl = ctx.createLinearGradient(0, H * 0.76, 0, H - 10);
    bottomRefl.addColorStop(0, 'rgba(37, 99, 235, 0)');
    bottomRefl.addColorStop(1, 'rgba(96, 165, 250, 0.34)');
    ctx.fillStyle = bottomRefl;
    ctx.fillRect(24, H * 0.76, W - 48, H * 0.24);
    ctx.restore();

    // Двойная ювелирная фаска-обводка
    chamferPath(ctx, 8, 8, W - 16, H - 16, 44);
    ctx.lineWidth = hovered ? 11 : 8;
    ctx.strokeStyle = hovered ? '#bfdbfe' : '#60a5fa';
    ctx.stroke();

    chamferPath(ctx, 22, 22, W - 44, H - 44, 34);
    ctx.lineWidth = 3;
    ctx.strokeStyle = 'rgba(191, 219, 254, 0.42)';
    ctx.stroke();

    drawProjectorIcon(ctx, 168, 164, deployed);

    ctx.textBaseline = 'middle';
    ctx.textAlign = 'left';
    ctx.shadowColor = 'rgba(8, 20, 68, 0.85)';
    ctx.shadowBlur = 10;
    ctx.shadowOffsetY = 4;
    ctx.fillStyle = pressed ? '#dbeafe' : '#ffffff';
    ctx.font = '900 104px "Segoe UI", Arial, sans-serif';
    ctx.fillText('ПРОЕКЦИЯ', 316, 118);

    ctx.font = '800 52px "Segoe UI", Arial, sans-serif';
    ctx.fillStyle = deployed ? '#bae6fd' : '#fde68a';
    ctx.fillText(deployed ? 'ВКЛЮЧЕНА · СКРЫТЬ' : 'ОТКРЫТЬ ПАНЕЛЬ', 318, 224);
    ctx.shadowBlur = 0;
    ctx.shadowOffsetY = 0;

    // Объёмный индикатор состояния в правом верхнем углу
    const indX = W - 64;
    const indY = 64;
    const indGlow = ctx.createRadialGradient(indX, indY, 4, indX, indY, 34);
    indGlow.addColorStop(0, deployed ? 'rgba(52, 211, 153, 0.9)' : 'rgba(96, 165, 250, 0.95)');
    indGlow.addColorStop(1, 'rgba(30, 64, 175, 0)');
    ctx.fillStyle = indGlow;
    ctx.beginPath();
    ctx.arc(indX, indY, 34, 0, Math.PI * 2);
    ctx.fill();

    ctx.beginPath();
    ctx.arc(indX, indY, 17, 0, Math.PI * 2);
    ctx.fillStyle = deployed ? '#34d399' : '#fbbf24';
    ctx.fill();

    labelTex.needsUpdate = true;
  }
  drawLabel(true, false, false);

  let hoverAmt = 0;
  let pressAmt = 0;
  return {
    group,
    pickMesh: cap,
    update(dt, t, { deployed, hovered, pressed }) {
      drawLabel(deployed, hovered, pressed);
      hoverAmt += ((hovered ? 1 : 0) - hoverAmt) * (1 - Math.exp(-14 * dt));
      pressAmt += ((pressed ? 1 : 0) - pressAmt) * (1 - Math.exp(-24 * dt));

      // Упругий объёмный ход выпуклой клавиши: при наведении приподнимается навстречу, при клике утапливается в ложемент
      const liftZ = hoverAmt * 0.018 - pressAmt * 0.026;
      cap.position.z = liftZ;
      label.position.z = 0.0765 + liftZ;
      rim.position.z = 0.046 + liftZ;
      innerRim.position.z = 0.046 + liftZ;

      // При закрытой панели лазуритовый кристалл притягательно дышит, зовя открыть проекцию
      const pulse = deployed ? 0.08 * (0.5 + 0.5 * Math.sin(t * 2.2)) : 0.34 * (0.5 + 0.5 * Math.sin(t * 3.6));
      rimMat.opacity = Math.min(1, 0.68 + hoverAmt * 0.32 + pulse * 0.65);
      ledMat.color.setHex(hovered ? 0x93c5fd : (deployed ? 0x3b82f6 : 0x60a5fa));
      capMat.emissiveIntensity = 0.88 + hoverAmt * 0.85 + pulse * 1.35;
    },
  };
}
