// Техно-столб возврата к доске-путеводителю справа от платформы SECUDEX:
// - стоит строго на координатной плоскости (floorY = coordGridY, без левитации);
// - увенчан фирменным 3D-щитом SECUDEX (геометрия и градиент взяты напрямую из логотипа);
// - оснащён интерактивной кнопкой «ВЕРНУТЬСЯ К ПУТЕВОДИТЕЛЮ» с hover/press-состояниями;
// - 5 draw calls (2 merged корпуса + 1 неон + 1 merged 3D-щит + 1 экран-кнопка), 0 аллокаций в update().
import * as THREE from 'three';
import { CUBE_SIZE } from '../config/constants.js';
import { configureUiTextTexture } from '../core/textures.js';
import { prepareGeometry, mergePreparedGeometries, createChamferedBoxGeometry } from '../core/geometryMerge.js';

export const GUIDE_RETURN_PILLAR_FLOOR_Y = 0.1 - CUBE_SIZE * 0.5 - 0.89;

const _cA = new THREE.Color();
const _cB = new THREE.Color();
const _cMix = new THREE.Color();

// Точная геометрия 3-сегментного S-щита из логотипа SECUDEX (environment.js)
function buildLogoShieldSegmentGeo(points, colHexA, colHexB, gradDirX = 0.7, gradDirY = -0.7) {
  const shape = new THREE.Shape();
  for (let i = 0; i < points.length; i++) {
    const [x, y] = points[i];
    if (i === 0) shape.moveTo(x, y);
    else shape.lineTo(x, y);
  }
  shape.closePath();

  const extruded = new THREE.ExtrudeGeometry(shape, {
    depth: 0.088,
    bevelEnabled: true,
    bevelThickness: 0.018,
    bevelSize: 0.013,
    bevelSegments: 2,
    curveSegments: 1,
  });
  extruded.translate(0, 0, -0.044);
  const geo = extruded.index ? extruded.toNonIndexed() : extruded;
  if (geo !== extruded) extruded.dispose();
  geo.computeVertexNormals();

  const pos = geo.getAttribute('position');
  const norm = geo.getAttribute('normal');
  const cols = new Float32Array(pos.count * 3);
  _cA.setHex(colHexA);
  _cB.setHex(colHexB);

  for (let i = 0; i < pos.count; i++) {
    const px = pos.getX(i);
    const py = pos.getY(i);
    const nz = norm.getZ(i);
    const proj = (px * gradDirX + py * gradDirY) * 1.35 + 0.5;
    const gT = Math.min(1, Math.max(0, proj));
    _cMix.lerpColors(_cA, _cB, gT);
    const facetShade = Math.abs(nz) > 0.75 ? 1.08 : 0.76;
    cols[i * 3] = Math.min(1, _cMix.r * facetShade);
    cols[i * 3 + 1] = Math.min(1, _cMix.g * facetShade);
    cols[i * 3 + 2] = Math.min(1, _cMix.b * facetShade);
  }
  geo.setAttribute('color', new THREE.BufferAttribute(cols, 3));
  return geo;
}

function traceChamferRect(ctx, x, y, w, h, cut) {
  const c = Math.min(cut, w * 0.4, h * 0.4);
  ctx.beginPath();
  ctx.moveTo(x + c, y);
  ctx.lineTo(x + w - c, y);
  ctx.lineTo(x + w, y + c);
  ctx.lineTo(x + w, y + h - c);
  ctx.lineTo(x + w - c, y + h);
  ctx.lineTo(x + c, y + h);
  ctx.lineTo(x, y + h - c);
  ctx.lineTo(x, y + c);
  ctx.closePath();
}

export function createGuideReturnPillarRig({
  scene,
  camera,
  controls,
  domElement,
  sfx,
  maxAnisotropy = 4,
  isMobile = false,
  metalTex = null,
  metalNormalTex = null,
  onReturnToGuide = null,
} = {}) {
  const root = new THREE.Group();
  root.name = 'SecudexGuideReturnPillar';
  root.visible = false;
  scene.add(root);

  const floorY = GUIDE_RETURN_PILLAR_FLOOR_Y;
  const defaultX = isMobile ? 4.35 : 6.95;
  const defaultZ = isMobile ? 3.55 : 2.75;
  const defaultRotY = isMobile ? -0.32 : -0.40;
  const defaultScale = isMobile ? 0.80 : 1.0;

  let curX = defaultX;
  let curY = floorY;
  let curZ = defaultZ;
  let curRotY = defaultRotY;
  let curScale = defaultScale;
  let compactBackLabel = false;

  // Столб закреплён строго на уровне пола (y = floorY), без левитации
  root.position.set(curX, curY, curZ);
  root.rotation.set(0, curRotY, 0);

  const bodyDarkMat = new THREE.MeshStandardMaterial({
    color: 0xffffff,
    vertexColors: true,
    roughness: 0.25,
    metalness: 0.92,
    ...(metalNormalTex ? { normalMap: metalNormalTex, normalScale: new THREE.Vector2(0.26, 0.26) } : {}),
    ...(metalTex ? { roughnessMap: metalTex } : {}),
    envMapIntensity: 2.20,
  });

  const trimChromeMat = new THREE.MeshStandardMaterial({
    color: 0xe2ecf7,
    roughness: 0.14,
    metalness: 0.98,
    ...(metalNormalTex ? { normalMap: metalNormalTex, normalScale: new THREE.Vector2(0.16, 0.16) } : {}),
    ...(metalTex ? { roughnessMap: metalTex } : {}),
    envMapIntensity: 2.65,
  });

  const neonMat = new THREE.MeshBasicMaterial({
    color: 0x38bdf8,
    transparent: true,
    opacity: 0.88,
    toneMapped: false,
  });

  const darkParts = [];
  const chromeParts = [];
  const neonParts = [];
  const _m = new THREE.Matrix4();
  const _q = new THREE.Quaternion();
  const _e = new THREE.Euler();
  const _p = new THREE.Vector3();
  const _s = new THREE.Vector3(1, 1, 1);
  const _triOpts = { triplanarTileSize: 3.4 };

  function pushGeo(bucket, geo, px = 0, py = 0, pz = 0, rx = 0, ry = 0, rz = 0, vColor = null) {
    _e.set(rx, ry, rz);
    _q.setFromEuler(_e);
    _p.set(px, py, pz);
    _m.compose(_p, _q, _s);
    bucket.push(prepareGeometry(geo, _m, vColor, _triOpts));
    geo.dispose();
  }

  // -------------------------------------------------------------------------
  // 1. Опорный фундамент (строго от y = 0 вверх, приварен к полу)
  // -------------------------------------------------------------------------
  // Нижняя тяжёлая плита-якорь (низ ровно в y = 0.00)
  pushGeo(darkParts, createChamferedBoxGeometry(1.56, 0.22, 1.32, { corner: 0.18, edge: 0.032 }), 0, 0.11, 0, 0, 0, 0, 0x0d1424);
  // Второй ступенчатый цоколь
  pushGeo(darkParts, createChamferedBoxGeometry(1.16, 0.26, 1.00, { corner: 0.14, edge: 0.028 }), 0, 0.35, 0, 0, 0, 0, 0x131d34);
  // Боковые силовые контрфорсы у основания
  for (const sx of [-0.54, 0.54]) {
    pushGeo(darkParts, createChamferedBoxGeometry(0.18, 0.64, 0.56, { corner: 0.03, edge: 0.016 }), sx, 0.54, 0, 0, 0, sx > 0 ? 0.22 : -0.22, 0x16223d);
  }
  // Хромированный опорный пояс фундамента + светящееся напольное кольцо-якорь
  pushGeo(chromeParts, createChamferedBoxGeometry(1.24, 0.055, 1.08, { corner: 0.14, edge: 0.012 }), 0, 0.23, 0);
  pushGeo(neonParts, new THREE.BoxGeometry(1.42, 0.024, 0.036), 0, 0.025, 0.65);
  pushGeo(neonParts, new THREE.BoxGeometry(1.42, 0.024, 0.036), 0, 0.025, -0.65);
  pushGeo(neonParts, new THREE.BoxGeometry(0.036, 0.024, 1.18), -0.77, 0.025, 0);
  pushGeo(neonParts, new THREE.BoxGeometry(0.036, 0.024, 1.18), 0.77, 0.025, 0);

  // -------------------------------------------------------------------------
  // 2. Высокая технологичная колонна-стойка (y = 0.46 .. 4.38)
  // -------------------------------------------------------------------------
  pushGeo(darkParts, createChamferedBoxGeometry(0.62, 3.92, 0.56, { corner: 0.09, edge: 0.026 }), 0, 2.42, 0, 0, 0, 0, 0x10182b);
  // Боковые рёбра жёсткости по всей высоте колонны
  for (const sx of [-0.35, 0.35]) {
    pushGeo(darkParts, createChamferedBoxGeometry(0.09, 3.60, 0.42, { corner: 0.02, edge: 0.012 }), sx, 2.42, 0, 0, 0, 0, 0x1a2744);
    pushGeo(chromeParts, new THREE.BoxGeometry(0.032, 3.45, 0.06), sx * 1.12, 2.42, 0.16);
  }
  // Поперечные технологические хомуты-кольца на стойке
  for (const ry of [0.95, 1.55, 2.15, 4.18]) {
    pushGeo(chromeParts, createChamferedBoxGeometry(0.76, 0.065, 0.66, { corner: 0.08, edge: 0.012 }), 0, ry, 0);
  }
  // Вертикальные световые шины-энерговоды вдоль колонны
  for (const sx of [-0.24, 0.24]) {
    pushGeo(neonParts, new THREE.BoxGeometry(0.026, 3.68, 0.028), sx, 2.42, 0.285);
  }

  // -------------------------------------------------------------------------
  // 3. Корпус интерактивной консоли-кнопки на уровне глаз (y = 3.24)
  // -------------------------------------------------------------------------
  const panelY = 3.24;
  const panelW = 1.72;
  const panelH = 1.42;
  const panelD = 0.24;
  const panelZ = 0.34;

  pushGeo(darkParts, createChamferedBoxGeometry(panelW, panelH, panelD, { corner: 0.11, edge: 0.026 }), 0, panelY, panelZ, 0, 0, 0, 0x0d1326);
  // Защитный верхний и нижний козырьки консоли
  pushGeo(darkParts, createChamferedBoxGeometry(panelW + 0.08, 0.09, 0.32, { corner: 0.03, edge: 0.014 }), 0, panelY + panelH * 0.5 + 0.02, panelZ + 0.03, 0, 0, 0, 0x182442);
  pushGeo(darkParts, createChamferedBoxGeometry(panelW + 0.08, 0.09, 0.32, { corner: 0.03, edge: 0.014 }), 0, panelY - panelH * 0.5 - 0.02, panelZ + 0.03, 0, 0, 0, 0x182442);
  // Хромированные боковые зажимы консоли
  for (const sx of [-panelW * 0.5 - 0.035, panelW * 0.5 + 0.035]) {
    pushGeo(chromeParts, new THREE.BoxGeometry(0.048, panelH - 0.18, 0.14), sx, panelY, panelZ + 0.03);
  }
  // Неоновая окантовка панели
  pushGeo(neonParts, new THREE.BoxGeometry(panelW - 0.22, 0.024, 0.026), 0, panelY + panelH * 0.5 - 0.04, panelZ + panelD * 0.5 + 0.012);
  pushGeo(neonParts, new THREE.BoxGeometry(panelW - 0.22, 0.024, 0.026), 0, panelY - panelH * 0.5 + 0.04, panelZ + panelD * 0.5 + 0.012);

  // -------------------------------------------------------------------------
  // 4. Верхний постамент-корона под 3D-щит SECUDEX (y = 4.38 .. 4.62)
  // -------------------------------------------------------------------------
  pushGeo(darkParts, createChamferedBoxGeometry(0.96, 0.18, 0.86, { corner: 0.14, edge: 0.024 }), 0, 4.44, 0, 0, 0, 0, 0x111a30);
  pushGeo(chromeParts, createChamferedBoxGeometry(0.84, 0.075, 0.74, { corner: 0.12, edge: 0.014 }), 0, 4.56, 0);
  pushGeo(neonParts, new THREE.TorusGeometry(0.38, 0.022, 8, 28), 0, 4.61, 0, Math.PI / 2, 0, 0);

  const bodyMesh = new THREE.Mesh(mergePreparedGeometries(darkParts), bodyDarkMat);
  bodyMesh.name = 'GuideReturnPillarBody';
  const trimMesh = new THREE.Mesh(mergePreparedGeometries(chromeParts), trimChromeMat);
  trimMesh.name = 'GuideReturnPillarTrim';
  const neonMesh = new THREE.Mesh(mergePreparedGeometries(neonParts), neonMat);
  neonMesh.name = 'GuideReturnPillarNeon';
  root.add(bodyMesh, trimMesh, neonMesh);

  // -------------------------------------------------------------------------
  // 5. Фирменный 3D-щит SECUDEX (взятый с логотипа, 1 объединённый draw call)
  // -------------------------------------------------------------------------
  const shieldGroup = new THREE.Group();
  shieldGroup.name = 'GuideReturnPillarShield';
  shieldGroup.position.set(0, 5.26, 0);
  root.add(shieldGroup);

  const topShieldGeo = buildLogoShieldSegmentGeo([
    [-0.37, 0.21], [0.0, 0.41], [0.37, 0.21], [0.37, 0.055],
    [0.205, 0.055], [0.205, 0.12], [0.0, 0.23], [-0.37, 0.03],
  ], 0x67e8f9, 0x2563eb, 0.85, -0.52);

  const midShieldGeo = buildLogoShieldSegmentGeo([
    [-0.33, -0.015], [-0.115, 0.098], [0.33, -0.105], [0.115, -0.218],
  ], 0x38bdf8, 0x4f46e5, 0.88, -0.48);

  const botShieldGeo = buildLogoShieldSegmentGeo([
    [-0.37, -0.105], [-0.205, -0.105], [-0.205, -0.195], [0.0, -0.30], [0.37, -0.115],
    [0.37, -0.21], [0.25, -0.325], [0.0, -0.435], [-0.25, -0.325], [-0.37, -0.21],
  ], 0x2563eb, 0xc084fc, 0.76, -0.65);

  const identityMat = new THREE.Matrix4();
  const mergedShieldGeo = mergePreparedGeometries([
    prepareGeometry(topShieldGeo, identityMat),
    prepareGeometry(midShieldGeo, identityMat),
    prepareGeometry(botShieldGeo, identityMat),
  ]);
  topShieldGeo.dispose();
  midShieldGeo.dispose();
  botShieldGeo.dispose();

  const shieldMat = new THREE.MeshStandardMaterial({
    color: 0xffffff,
    vertexColors: true,
    emissive: new THREE.Color(0x2563eb),
    emissiveIntensity: 0.48,
    roughness: 0.24,
    metalness: 0.72,
    envMapIntensity: 1.5,
  });

  const shieldMesh = new THREE.Mesh(mergedShieldGeo, shieldMat);
  shieldMesh.name = 'GuideReturnShieldEmblem';
  shieldMesh.scale.setScalar(1.28);
  shieldMesh.userData.guideReturnHit = true;
  shieldGroup.add(shieldMesh);

  // -------------------------------------------------------------------------
  // 6. Интерактивный экран-кнопка «ВЕРНУТЬСЯ К ПУТЕВОДИТЕЛЮ» (1 draw call, перерисовка только по hover/click)
  // -------------------------------------------------------------------------
  const btnScale = 1.5;
  const btnCanvas = document.createElement('canvas');
  btnCanvas.width = Math.round(512 * btnScale);
  btnCanvas.height = Math.round(420 * btnScale);
  const btnCtx = btnCanvas.getContext('2d');
  const btnTex = new THREE.CanvasTexture(btnCanvas);
  configureUiTextTexture(btnTex, maxAnisotropy, true);

  let lastDrawKey = '';
  function drawButtonPanel(isHover, isPress) {
    const key = `${isHover ? 1 : 0}|${isPress ? 1 : 0}|${compactBackLabel ? 1 : 0}`;
    if (key === lastDrawKey || !btnCtx) return;
    lastDrawKey = key;

    const c = btnCtx;
    const w = 512;
    const h = 420;
    c.save();
    c.setTransform(btnScale, 0, 0, btnScale, 0, 0);
    c.clearRect(0, 0, w, h);

    // Тёмный технологичный фон консоли
    const bgGrad = c.createLinearGradient(0, 0, 0, h);
    bgGrad.addColorStop(0, '#0a1024');
    bgGrad.addColorStop(0.55, '#111634');
    bgGrad.addColorStop(1, '#1a123b');
    c.fillStyle = bgGrad;
    c.fillRect(0, 0, w, h);

    c.textAlign = 'center';
    c.textBaseline = 'middle';

    // Тонкая разделительная линия
    const sepGrad = c.createLinearGradient(44, 0, w - 44, 0);
    sepGrad.addColorStop(0, 'rgba(56, 189, 248, 0.05)');
    sepGrad.addColorStop(0.5, isHover ? 'rgba(192, 132, 252, 0.95)' : 'rgba(56, 189, 248, 0.65)');
    sepGrad.addColorStop(1, 'rgba(56, 189, 248, 0.05)');
    c.fillStyle = sepGrad;
    c.fillRect(44, 70, w - 88, 3);

    // Главная интерактивная кнопка «ВЕРНУТЬСЯ К ПУТЕВОДИТЕЛЮ»
    const bx = 28;
    const by = 96;
    const bw = w - 56;
    const bh = 286;
    traceChamferRect(c, bx, by, bw, bh, 26);

    const btnGrad = c.createLinearGradient(bx, by, bx + bw, by + bh);
    if (isPress) {
      btnGrad.addColorStop(0, '#4f46e5');
      btnGrad.addColorStop(1, '#7c3aed');
    } else if (isHover) {
      btnGrad.addColorStop(0, '#1d4ed8');
      btnGrad.addColorStop(0.5, '#6d28d9');
      btnGrad.addColorStop(1, '#9333ea');
    } else {
      btnGrad.addColorStop(0, 'rgba(29, 78, 216, 0.44)');
      btnGrad.addColorStop(0.5, 'rgba(88, 28, 135, 0.56)');
      btnGrad.addColorStop(1, 'rgba(109, 40, 217, 0.48)');
    }
    c.fillStyle = btnGrad;
    c.fill();

    c.lineWidth = isHover ? 7 : 4.5;
    c.strokeStyle = isPress ? '#f5d0fe' : (isHover ? '#67e8f9' : '#a855f7');
    c.stroke();

    // Иконка возврата ↩ в круглой техно-капсуле
    const icx = w * 0.5;
    const icy = 166;
    c.beginPath();
    c.arc(icx, icy, 34, 0, Math.PI * 2);
    c.fillStyle = isHover ? 'rgba(103, 232, 249, 0.22)' : 'rgba(56, 189, 248, 0.14)';
    c.fill();
    c.lineWidth = 3;
    c.strokeStyle = isHover ? '#67e8f9' : '#7dd3fc';
    c.stroke();

    c.fillStyle = '#ffffff';
    c.font = '900 38px "Segoe UI", Arial, sans-serif';
    c.fillText('↩', icx, icy + 2);

    c.restore();
    btnTex.needsUpdate = true;
  }
  drawButtonPanel(false, false);

  const btnScreenMat = new THREE.MeshBasicMaterial({
    map: btnTex,
    transparent: true,
    opacity: 1,
    toneMapped: false,
  });
  const btnScreenBaseZ = panelZ + panelD * 0.5 + 0.016;
  const btnScreenMesh = new THREE.Mesh(new THREE.PlaneGeometry(panelW - 0.18, panelH - 0.18), btnScreenMat);
  btnScreenMesh.name = 'GuideReturnPillarButton';
  btnScreenMesh.position.set(0, panelY, btnScreenBaseZ);
  btnScreenMesh.userData.guideReturnHit = true;
  root.add(btnScreenMesh);

  // -------------------------------------------------------------------------
  // 7. Raycaster-взаимодействие (клик по кнопке или по 3D-щиту SECUDEX)
  // -------------------------------------------------------------------------
  const raycaster = new THREE.Raycaster();
  const pointerNdc = new THREE.Vector2(-99, -99);
  const hitMeshes = [btnScreenMesh, shieldMesh];
  let deployAnim = 0;
  let hovered = false;
  let pressed = false;
  let pointerDownPos = null;
  let lockedControls = false;
  let prevControlsEnabled = true;
  let ownsCursor = false;

  function isInteractiveNow() {
    return root.visible && deployAnim > 0.65;
  }

  function releaseControlsLock() {
    if (lockedControls && controls) {
      controls.enabled = prevControlsEnabled;
    }
    lockedControls = false;
  }

  function hitTest(ev) {
    if (!isInteractiveNow() || !camera || !domElement) return false;
    const rect = domElement.getBoundingClientRect();
    if (rect.width <= 0 || rect.height <= 0) return false;
    pointerNdc.x = ((ev.clientX - rect.left) / rect.width) * 2 - 1;
    pointerNdc.y = -((ev.clientY - rect.top) / rect.height) * 2 + 1;
    raycaster.setFromCamera(pointerNdc, camera);
    const hits = raycaster.intersectObjects(hitMeshes, false);
    return hits.length > 0 && Boolean(hits[0].object.userData.guideReturnHit);
  }

  function syncVisuals() {
    drawButtonPanel(hovered, pressed);
    btnScreenMesh.position.z = btnScreenBaseZ + (hovered ? 0.022 : 0) - (pressed ? 0.010 : 0);
  }

  function setHover(next) {
    if (next === hovered) return;
    hovered = next;
    if (domElement) {
      if (hovered) {
        domElement.style.cursor = 'pointer';
        ownsCursor = true;
      } else if (ownsCursor) {
        domElement.style.cursor = '';
        ownsCursor = false;
      }
    }
    syncVisuals();
  }

  function handlePointerMove(ev) {
    if (!isInteractiveNow()) {
      if (hovered) setHover(false);
      return;
    }
    if (pointerDownPos && Math.hypot(ev.clientX - pointerDownPos.x, ev.clientY - pointerDownPos.y) > 10) {
      pressed = false;
      pointerDownPos = null;
      releaseControlsLock();
      syncVisuals();
      return;
    }
    setHover(hitTest(ev));
  }

  function handlePointerDown(ev) {
    if (ev.button !== undefined && ev.button !== 0) return;
    if (!isInteractiveNow()) return;
    if (!hitTest(ev)) return;
    pressed = true;
    pointerDownPos = { x: ev.clientX, y: ev.clientY };
    setHover(true);
    if (controls && !lockedControls) {
      prevControlsEnabled = controls.enabled;
      controls.enabled = false;
      lockedControls = true;
    }
    syncVisuals();
  }

  function handlePointerUp(ev) {
    const wasPressed = pressed;
    const downPos = pointerDownPos;
    pressed = false;
    pointerDownPos = null;
    releaseControlsLock();
    syncVisuals();

    if (!wasPressed || !downPos || !isInteractiveNow()) return;
    if (Math.hypot(ev.clientX - downPos.x, ev.clientY - downPos.y) > 10) return;
    if (!hitTest(ev)) return;

    sfx?.playDataTransferSound?.(false);
    setHover(false);
    onReturnToGuide?.();
  }

  function handlePointerCancel() {
    pressed = false;
    pointerDownPos = null;
    releaseControlsLock();
    setHover(false);
  }

  if (domElement && typeof domElement.addEventListener === 'function') {
    domElement.addEventListener('pointermove', handlePointerMove, { passive: true });
    domElement.addEventListener('pointerdown', handlePointerDown, { capture: true });
    window.addEventListener('pointerup', handlePointerUp);
    window.addEventListener('pointercancel', handlePointerCancel);
  }

  function setPlacement({ x, y, z, rotY, scale, compactBack = false } = {}) {
    if (Number.isFinite(x)) curX = x;
    if (Number.isFinite(y)) curY = y;
    if (Number.isFinite(z)) curZ = z;
    if (Number.isFinite(rotY)) curRotY = rotY;
    if (Number.isFinite(scale) && scale > 0.05) curScale = scale;
    const nextCompact = Boolean(compactBack);
    if (nextCompact !== compactBackLabel) {
      compactBackLabel = nextCompact;
      drawButtonPanel(hovered, pressed);
    }
  }

  function resetPlacement() {
    curX = defaultX;
    curY = floorY;
    curZ = defaultZ;
    curRotY = defaultRotY;
    curScale = defaultScale;
    if (compactBackLabel) {
      compactBackLabel = false;
      drawButtonPanel(hovered, pressed);
    }
  }

  // -------------------------------------------------------------------------
  // 8. Покадровое обновление (0 аллокаций, без левитации корпуса)
  // -------------------------------------------------------------------------
  function update(shouldBeVisible, dt = 0.016, t = 0) {
    const safeDt = Math.min(0.1, Math.max(0, Number.isFinite(dt) ? dt : 0.016));
    const target = shouldBeVisible ? 1 : 0;
    const speed = shouldBeVisible ? 2.4 : 4.2;
    deployAnim += (target - deployAnim) * (1 - Math.exp(-speed * safeDt));
    if (deployAnim < 0.005 && target === 0) deployAnim = 0;
    if (deployAnim > 0.996 && target === 1) deployAnim = 1;

    const e = deployAnim * deployAnim * (3 - 2 * deployAnim);
    root.visible = e > 0.01;
    if (!root.visible) {
      if (hovered) setHover(false);
      pressed = false;
      releaseControlsLock();
      return;
    }

    // Столб выдвигается строго от пола curY вверх, основание всегда прижато к полу/палубе
    root.position.set(curX, curY, curZ);
    root.rotation.set(0, curRotY, 0);
    root.scale.set(
      curScale * (0.28 + 0.72 * e),
      curScale * Math.max(0.01, e),
      curScale * (0.28 + 0.72 * e)
    );

    // Плавный поворот 3D-щита SECUDEX на вершине столба и мягкая пульсация неона
    const time = Number.isFinite(t) ? t : 0;
    shieldGroup.rotation.y = Math.sin(time * 1.15) * 0.34;
    shieldMat.emissiveIntensity = (hovered ? 0.92 : 0.48) + Math.sin(time * 2.6) * 0.08;
    neonMat.opacity = (hovered ? 0.98 : 0.80 + Math.sin(time * 2.4) * 0.08) * e;
    btnScreenMat.opacity = Math.min(1, e * 1.25);
  }

  return {
    root,
    bodyMesh,
    trimMesh,
    neonMesh,
    shieldGroup,
    shieldMesh,
    btnScreenMesh,
    getButtonLabel: () => compactBackLabel ? 'Назад' : 'К путеводителю',
    floorY,
    setPlacement,
    resetPlacement,
    update,
  };
}
