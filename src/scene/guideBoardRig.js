// 3D Доска-путеводитель по SECUDEX: универсальный контейнер для вставляемых макетов-изображений
// с верхним логотипом SECUDEX, крестом закрытия и интерактивными кнопками-оверлеями поверх изображения.
// Оптимизация: merged-корпус (2 меша) + статическая шапка + 1 текстура вставленного изображения + 2 оверлей-кнопки,
// 0 аллокаций в update(), generateMipmaps = false на динамических текстурах.
import * as THREE from 'three';
import { LOGO_ASSET_URL } from '../config/constants.js';
import { configureDynamicTexture, configureCrispTexture } from '../core/textures.js';
import { prepareGeometry, mergePreparedGeometries, createChamferedBoxGeometry } from '../core/geometryMerge.js';
import {
  GUIDE_BOARD_BASE_W,
  GUIDE_BOARD_BASE_H,
  GUIDE_BOARD_PHASES,
  GUIDE_BUILD_SEC,
  FINANCIAL_GUARANTEE_FLOOR_Y,
} from '../stages/timelineMath.js';

export const DEFAULT_GUIDE_SLIDE_URL = '/assets/guide-board.webp';

// Координаты кликабельных зон поверх вставленного изображения (нормированы 0..1: x слева направо, y сверху вниз)
export const DEFAULT_GUIDE_HOTSPOTS = Object.freeze([
  Object.freeze({
    id: 'financial_guarantee',
    action: 'open_financial_guarantee',
    label: '← ВЛЕВО',
    direction: 'left',
    x0: 0.058,
    y0: 0.143,
    x1: 0.944,
    y1: 0.335,
    enabled: true,
  }),
  Object.freeze({
    id: 'analysis',
    action: 'open_analysis',
    label: '↑ ВПЕРЁД',
    direction: 'forward',
    x0: 0.058,
    y0: 0.358,
    x1: 0.944,
    y1: 0.539,
    enabled: true,
  }),
  Object.freeze({
    id: 'lawyer_participation',
    action: 'open_lawyer_participation',
    label: 'ВПРАВО →',
    direction: 'right',
    x0: 0.058,
    y0: 0.572,
    x1: 0.944,
    y1: 0.753,
    enabled: true,
  }),
]);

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

function keyOutBlackLogoImage(img) {
  const natW = img.naturalWidth || 1024;
  const natH = img.naturalHeight || 512;
  const scaleDown = natW > 768 ? 768 / natW : 1;
  const srcW = Math.max(16, Math.round(natW * scaleDown));
  const srcH = Math.max(16, Math.round(natH * scaleDown));
  const tmpCanvas = document.createElement('canvas');
  tmpCanvas.width = srcW;
  tmpCanvas.height = srcH;
  const tmpCtx = tmpCanvas.getContext('2d');
  if (!tmpCtx) return null;
  tmpCtx.clearRect(0, 0, srcW, srcH);
  tmpCtx.drawImage(img, 0, 0, srcW, srcH);
  const imgData = tmpCtx.getImageData(0, 0, srcW, srcH);
  const data = imgData.data;

  let minX = srcW;
  let minY = srcH;
  let maxX = 0;
  let maxY = 0;
  for (let y = 0; y < srcH; y++) {
    const rowOff = y * srcW;
    for (let x = 0; x < srcW; x++) {
      const i = (rowOff + x) * 4;
      const r = data[i];
      const g = data[i + 1];
      const b = data[i + 2];
      const maxC = r > g ? (r > b ? r : b) : (g > b ? g : b);
      if (maxC < 26) {
        data[i + 3] = 0;
      } else {
        if (maxC < 78) {
          data[i + 3] = ((maxC - 26) * 255 / 52) | 0;
        }
        if (maxC > 135) {
          data[i] = r * 1.14 > 255 ? 255 : (r * 1.14) | 0;
          data[i + 1] = g * 1.14 > 255 ? 255 : (g * 1.14) | 0;
          data[i + 2] = b * 1.14 > 255 ? 255 : (b * 1.14) | 0;
        }
        if (data[i + 3] > 28) {
          if (x < minX) minX = x;
          if (y < minY) minY = y;
          if (x > maxX) maxX = x;
          if (y > maxY) maxY = y;
        }
      }
    }
  }
  tmpCtx.putImageData(imgData, 0, 0);

  const hasBounds = maxX > minX && maxY > minY;
  const padX = hasBounds ? Math.round((maxX - minX) * 0.02) : 0;
  const padY = hasBounds ? Math.round((maxY - minY) * 0.06) : 0;
  const sx = hasBounds ? Math.max(0, minX - padX) : 0;
  const sy = hasBounds ? Math.max(0, minY - padY) : 0;
  const sw = hasBounds ? Math.min(srcW - sx, maxX - minX + padX * 2) : srcW;
  const sh = hasBounds ? Math.min(srcH - sy, maxY - minY + padY * 2) : srcH;
  return { canvas: tmpCanvas, sx, sy, sw, sh };
}

export function createGuideBoardRig({
  scene,
  camera,
  controls,
  domElement,
  sfx,
  maxAnisotropy = 2,
  metalTex = null,
  metalNormalTex = null,
  slideUrl = DEFAULT_GUIDE_SLIDE_URL,
  logoUrl = LOGO_ASSET_URL,
  onSelectFinancialGuarantee = null,
  onSelectAnalysis = null,
  onSelectLawyerParticipation = null,
  onClose = null,
} = {}) {
  const root = new THREE.Group();
  root.name = 'SecudexGuideBoard';
  root.visible = false;
  scene.add(root);

  // Физическая несущая балка-портал на координатном полу (удерживает доску-путеводитель снизу и сзади — без левитации!)
  const gantryGroup = new THREE.Group();
  gantryGroup.name = 'SecudexGuideBoardBeamGantry';
  gantryGroup.visible = false;
  scene.add(gantryGroup);

  const W = GUIDE_BOARD_BASE_W; // 3.24
  const H = GUIDE_BOARD_BASE_H; // 4.92
  const D = 0.16;

  // Верхняя шапка (логотип SECUDEX + крест закрытия) и нижний слот под вставляемое изображение (соотношение 1000:1394)
  const headerH = 0.54;
  const slotW = 3.00;
  const slotH = 4.18;
  const headerCenterY = H * 0.5 - 0.08 - headerH * 0.5;
  const slotCenterY = -H * 0.5 + 0.10 + slotH * 0.5;

  // -------------------------------------------------------------------------
  // 1. Объединённый 3D-корпус доски + физическая несущая балка-опора с PBR-металлизацией
  // -------------------------------------------------------------------------
  const darkParts = [];
  const chromeParts = [];
  const accentParts = [];
  const _m = new THREE.Matrix4();
  const _q = new THREE.Quaternion();
  const _e = new THREE.Euler();
  const _p = new THREE.Vector3();
  const _s = new THREE.Vector3(1, 1, 1);
  const _triOpts = { triplanarTileSize: 3.6 };

  function pushGeo(bucket, geo, px = 0, py = 0, pz = 0, vColor = null, rx = 0, ry = 0, rz = 0) {
    _e.set(rx, ry, rz);
    _q.setFromEuler(_e);
    _p.set(px, py, pz);
    _m.compose(_p, _q, _s);
    bucket.push(prepareGeometry(geo, _m, vColor, _triOpts));
    geo.dispose();
  }

  // Основная кованая титановая плита-подложка доски со скошенными гранями и задней хребтовой шиной
  pushGeo(
    darkParts,
    createChamferedBoxGeometry(W, H, D, { corner: 0.12, edge: 0.024 }),
    0, 0, -D * 0.5,
    0x162238
  );
  pushGeo(
    darkParts,
    createChamferedBoxGeometry(W * 0.62, H - 0.42, 0.09, { corner: 0.06, edge: 0.016 }),
    0, 0, -D - 0.04,
    0x1d2d49
  );
  // Боковые силовые рёбра жёсткости + полированные стальные накладки-скобы
  pushGeo(darkParts, createChamferedBoxGeometry(0.075, H - 0.34, D * 0.92, { corner: 0.02, edge: 0.008 }), -W * 0.5 - 0.03, 0, -D * 0.5, 0x20314f);
  pushGeo(darkParts, createChamferedBoxGeometry(0.075, H - 0.34, D * 0.92, { corner: 0.02, edge: 0.008 }), W * 0.5 + 0.03, 0, -D * 0.5, 0x20314f);
  for (const sy of [-1.45, 0, 1.45]) {
    pushGeo(chromeParts, createChamferedBoxGeometry(0.095, 0.32, D + 0.03, { corner: 0.015, edge: 0.006 }), -W * 0.5 - 0.035, sy, -D * 0.48);
    pushGeo(chromeParts, createChamferedBoxGeometry(0.095, 0.32, D + 0.03, { corner: 0.015, edge: 0.006 }), W * 0.5 + 0.035, sy, -D * 0.48);
  }
  // Верхняя и нижняя полированные стальные планки оправы
  pushGeo(chromeParts, createChamferedBoxGeometry(W - 0.36, 0.045, D + 0.02, { corner: 0.015, edge: 0.006 }), 0, H * 0.5 + 0.015, -D * 0.48);
  pushGeo(chromeParts, createChamferedBoxGeometry(W - 0.36, 0.055, D + 0.04, { corner: 0.015, edge: 0.006 }), 0, -H * 0.5 - 0.018, -D * 0.48);

  // Светящаяся техно-окантовка по периметру доски (в едином фиолетово-неоновом стиле SECUDEX)
  const rimZ = 0.008;
  pushGeo(accentParts, new THREE.BoxGeometry(W - 0.22, 0.026, 0.026), 0, H * 0.5 - 0.02, rimZ);
  pushGeo(accentParts, new THREE.BoxGeometry(W - 0.22, 0.026, 0.026), 0, -H * 0.5 + 0.02, rimZ);
  pushGeo(accentParts, new THREE.BoxGeometry(0.026, H - 0.24, 0.026), -W * 0.5 + 0.02, 0, rimZ);
  pushGeo(accentParts, new THREE.BoxGeometry(0.026, H - 0.24, 0.026), W * 0.5 - 0.02, 0, rimZ);
  pushGeo(accentParts, new THREE.BoxGeometry(W - 0.18, 0.020, 0.024), 0, headerCenterY - headerH * 0.5 - 0.022, rimZ);

  const chassisMat = new THREE.MeshStandardMaterial({
    color: 0xffffff,
    vertexColors: true,
    roughness: 0.25,
    metalness: 0.92,
    ...(metalNormalTex ? { normalMap: metalNormalTex, normalScale: new THREE.Vector2(0.26, 0.26) } : {}),
    ...(metalTex ? { roughnessMap: metalTex } : {}),
    envMapIntensity: 2.25,
    transparent: true,
    opacity: 0.99,
  });

  const chromeTrimMat = new THREE.MeshStandardMaterial({
    color: 0xe2ecf7,
    roughness: 0.14,
    metalness: 0.98,
    ...(metalNormalTex ? { normalMap: metalNormalTex, normalScale: new THREE.Vector2(0.16, 0.16) } : {}),
    ...(metalTex ? { roughnessMap: metalTex } : {}),
    envMapIntensity: 2.65,
    transparent: true,
    opacity: 0.99,
  });

  const accentMat = new THREE.MeshBasicMaterial({
    color: 0xa855f7,
    transparent: true,
    opacity: 0.92,
    toneMapped: false,
  });

  const chassisMesh = new THREE.Mesh(mergePreparedGeometries(darkParts), chassisMat);
  chassisMesh.name = 'GuideBoardChassis';
  const chassisChromeMesh = new THREE.Mesh(mergePreparedGeometries(chromeParts), chromeTrimMat);
  chassisChromeMesh.name = 'GuideBoardChassisChrome';
  const accentMesh = new THREE.Mesh(mergePreparedGeometries(accentParts), accentMat);
  accentMesh.name = 'GuideBoardFrameAccent';
  root.add(chassisMesh, chassisChromeMesh, accentMesh);

  // -------------------------------------------------------------------------
  // 1Б. ФИЗИЧЕСКАЯ НЕСУЩАЯ БАЛКА-ТРАВЕРСА И НАПОЛЬНЫЕ СТОЙКИ ПУТЕВОДИТЕЛЯ (gantryGroup)
  //     Основание стоит строго на координатном полу (y = FINANCIAL_GUARANTEE_FLOOR_Y, minY = 0),
  //     а верхняя поперечная двутавровая балка держит нижний торец доски (0 левитации в воздухе!).
  // -------------------------------------------------------------------------
  const gFloorDark = [];
  const gFloorChrome = [];
  const gFloorAccent = [];
  const STANCHION_X = 1.04;

  // Напольная опорная поперечная балка-швеллер и анкерные башмаки на координатной плоскости (minY = 0)
  pushGeo(gFloorDark, createChamferedBoxGeometry(2.92, 0.12, 0.56, { corner: 0.08, edge: 0.018 }), 0, 0.06, -0.08, 0x18243a);
  pushGeo(gFloorChrome, createChamferedBoxGeometry(2.74, 0.032, 0.42, { corner: 0.05, edge: 0.008 }), 0, 0.126, -0.08);
  pushGeo(gFloorAccent, new THREE.BoxGeometry(2.26, 0.016, 0.018), 0, 0.095, 0.195);
  for (const sx of [-1, 1]) {
    const px = sx * STANCHION_X;
    pushGeo(gFloorDark, createChamferedBoxGeometry(0.52, 0.20, 0.78, { corner: 0.07, edge: 0.018 }), px, 0.10, -0.08, 0x20314e);
    pushGeo(gFloorChrome, createChamferedBoxGeometry(0.56, 0.036, 0.82, { corner: 0.07, edge: 0.008 }), px, 0.018, -0.08);
    // Диагональные раскосы-подкосы у основания стоек
    pushGeo(gFloorDark, createChamferedBoxGeometry(0.11, 0.48, 0.14, { corner: 0.02, edge: 0.008 }), px, 0.34, -0.30, 0x26395b, 0.52, 0, 0);
    pushGeo(gFloorChrome, createChamferedBoxGeometry(0.32, 0.14, 0.32, { corner: 0.04, edge: 0.01 }), px, 0.24, -0.08);
  }
  const gantryFloorGroup = new THREE.Group();
  gantryFloorGroup.add(
    new THREE.Mesh(mergePreparedGeometries(gFloorDark), chassisMat),
    new THREE.Mesh(mergePreparedGeometries(gFloorChrome), chromeTrimMat),
    new THREE.Mesh(mergePreparedGeometries(gFloorAccent), accentMat)
  );
  gantryGroup.add(gantryFloorGroup);

  // Телескопические вертикальные несущие колонны (единичной высоты y = 0..1, масштабируются точно до балки!)
  const gShaftDark = [];
  const gShaftChrome = [];
  for (const sx of [-1, 1]) {
    const px = sx * STANCHION_X;
    pushGeo(gShaftDark, createChamferedBoxGeometry(0.18, 1.0, 0.20, { corner: 0.03, edge: 0.008 }), px, 0.5, -0.08, 0x1e2e49);
    pushGeo(gShaftChrome, new THREE.CylinderGeometry(0.055, 0.055, 1.0, 10), px, 0.5, 0.02);
  }
  const gantryShaftsGroup = new THREE.Group();
  gantryShaftsGroup.add(
    new THREE.Mesh(mergePreparedGeometries(gShaftDark), chassisMat),
    new THREE.Mesh(mergePreparedGeometries(gShaftChrome), chromeTrimMat)
  );
  gantryGroup.add(gantryShaftsGroup);

  // Верхняя горизонтальная несущая БАЛКА-ТРАВЕРСА прямо под нижним краем доски-путеводителя
  const gBeamDark = [];
  const gBeamChrome = [];
  const gBeamAccent = [];
  // Мощный двутавровый ригель-балка (y = -0.11..0, держит нижний торец доски на y = 0!)
  pushGeo(gBeamDark, createChamferedBoxGeometry(3.56, 0.20, 0.34, { corner: 0.05, edge: 0.016 }), 0, -0.10, -0.06, 0x1e2e4a);
  pushGeo(gBeamChrome, createChamferedBoxGeometry(3.64, 0.044, 0.38, { corner: 0.04, edge: 0.008 }), 0, -0.01, -0.06);
  pushGeo(gBeamChrome, createChamferedBoxGeometry(3.64, 0.038, 0.36, { corner: 0.04, edge: 0.008 }), 0, -0.195, -0.06);
  pushGeo(gBeamAccent, new THREE.BoxGeometry(3.16, 0.020, 0.022), 0, -0.10, 0.115);
  // Два массивных зажимных кронштейна-ложемента, обхватывающих нижнюю раму доски
  for (const cx of [-0.96, 0.96]) {
    pushGeo(gBeamDark, createChamferedBoxGeometry(0.34, 0.28, 0.42, { corner: 0.04, edge: 0.012 }), cx, -0.04, -0.06, 0x283c5e);
    pushGeo(gBeamChrome, createChamferedBoxGeometry(0.38, 0.06, 0.46, { corner: 0.03, edge: 0.008 }), cx, 0.05, -0.05);
  }
  const gantryBeamGroup = new THREE.Group();
  gantryBeamGroup.add(
    new THREE.Mesh(mergePreparedGeometries(gBeamDark), chassisMat),
    new THREE.Mesh(mergePreparedGeometries(gBeamChrome), chromeTrimMat),
    new THREE.Mesh(mergePreparedGeometries(gBeamAccent), accentMat)
  );
  gantryGroup.add(gantryBeamGroup);

  // -------------------------------------------------------------------------
  // 2. Шапка доски: реальный логотип SECUDEX из public/assets/aistudio + подзаголовок
  // (рисуется один раз при инициализации и обновляется один раз после загрузки изображения)
  // -------------------------------------------------------------------------
  const headerCanvas = document.createElement('canvas');
  headerCanvas.width = 1024;
  headerCanvas.height = 176;
  const headerCtx = headerCanvas.getContext('2d');
  const headerTex = new THREE.CanvasTexture(headerCanvas);
  configureDynamicTexture(headerTex, maxAnisotropy, true);

  function renderHeaderCanvas(logoCrop = null) {
    if (!headerCtx) return;
    const hw = 1024;
    const hh = 176;
    headerCtx.save();
    headerCtx.setTransform(1, 0, 0, 1, 0, 0);
    headerCtx.clearRect(0, 0, hw, hh);

    const grad = headerCtx.createLinearGradient(0, 0, hw, hh);
    grad.addColorStop(0, '#090d1f');
    grad.addColorStop(0.55, '#141032');
    grad.addColorStop(1, '#1e1142');
    headerCtx.fillStyle = grad;
    headerCtx.fillRect(0, 0, hw, hh);

    if (logoCrop) {
      const maxLogoW = 720;
      const targetH = 92;
      const ratio = logoCrop.sw / Math.max(1, logoCrop.sh);
      let drawH = targetH;
      let drawW = drawH * ratio;
      if (drawW > maxLogoW) {
        drawW = maxLogoW;
        drawH = drawW / ratio;
      }
      const drawX = 34;
      const drawY = 14 + (targetH - drawH) * 0.5;
      headerCtx.drawImage(
        logoCrop.canvas,
        logoCrop.sx,
        logoCrop.sy,
        logoCrop.sw,
        logoCrop.sh,
        drawX,
        drawY,
        drawW,
        drawH
      );
    } else {
      headerCtx.textAlign = 'left';
      headerCtx.textBaseline = 'middle';
      headerCtx.fillStyle = '#ffffff';
      headerCtx.font = '900 58px "Segoe UI", Arial, sans-serif';
      headerCtx.fillText('SECUDEX', 38, 62);
    }

    headerCtx.textAlign = 'left';
    headerCtx.textBaseline = 'middle';
    headerCtx.fillStyle = '#c4b5fd';
    headerCtx.font = '700 25px "Segoe UI", Arial, sans-serif';
    headerCtx.fillText('ПУТЕВОДИТЕЛЬ ПО ПЛАТФОРМЕ', 38, 138);
    headerCtx.restore();
    headerTex.needsUpdate = true;
  }

  renderHeaderCanvas(null);

  if (logoUrl && typeof Image !== 'undefined') {
    const logoImg = new Image();
    logoImg.crossOrigin = 'anonymous';
    logoImg.onload = () => {
      const crop = keyOutBlackLogoImage(logoImg);
      if (crop) {
        renderHeaderCanvas(crop);
      }
    };
    logoImg.src = logoUrl;
  }
  const headerMat = new THREE.MeshBasicMaterial({
    map: headerTex,
    transparent: true,
    opacity: 1,
    toneMapped: false,
  });
  const headerMesh = new THREE.Mesh(new THREE.PlaneGeometry(slotW, headerH), headerMat);
  headerMesh.name = 'GuideBoardHeader';
  headerMesh.position.set(0, headerCenterY, 0.012);
  root.add(headerMesh);

  // -------------------------------------------------------------------------
  // 3. Слот вставляемого изображения (готовый макет-картинка, без самостоятельной отрисовки текста)
  // -------------------------------------------------------------------------
  const placeholderCanvas = document.createElement('canvas');
  placeholderCanvas.width = 64;
  placeholderCanvas.height = 64;
  const pCtx = placeholderCanvas.getContext('2d');
  if (pCtx) {
    pCtx.fillStyle = '#0c081c';
    pCtx.fillRect(0, 0, 64, 64);
  }
  const placeholderTex = new THREE.CanvasTexture(placeholderCanvas);
  configureDynamicTexture(placeholderTex, maxAnisotropy, true);

  const imageSlotMat = new THREE.MeshBasicMaterial({
    map: placeholderTex,
    transparent: true,
    opacity: 1,
    toneMapped: false,
  });
  const imageSlotMesh = new THREE.Mesh(new THREE.PlaneGeometry(slotW, slotH), imageSlotMat);
  imageSlotMesh.name = 'GuideBoardImageSlot';
  imageSlotMesh.position.set(0, slotCenterY, 0.012);
  root.add(imageSlotMesh);

  let currentSlideUrl = '';
  let loadedSlideTex = null;
  const texLoader = typeof THREE.TextureLoader === 'function' ? new THREE.TextureLoader() : null;

  function loadSlideImage(url) {
    if (!url || url === currentSlideUrl) return;
    currentSlideUrl = url;
    if (!texLoader || typeof Image === 'undefined') return;
    texLoader.load(
      url,
      (tex) => {
        if (url !== currentSlideUrl) {
          tex.dispose();
          return;
        }
        configureCrispTexture(tex, maxAnisotropy, true);
        tex.generateMipmaps = false;
        tex.minFilter = THREE.LinearFilter;
        tex.magFilter = THREE.LinearFilter;
        if (loadedSlideTex && loadedSlideTex !== placeholderTex) {
          loadedSlideTex.dispose();
        }
        loadedSlideTex = tex;
        imageSlotMat.map = tex;
        imageSlotMat.needsUpdate = true;
      },
      undefined,
      () => {
        // Если изображение временно недоступно — остаётся чистая тёмная подложка слота без падений
      }
    );
  }

  // -------------------------------------------------------------------------
  // 4. Кнопка-крест закрытия «×» в правом верхнем углу доски
  // -------------------------------------------------------------------------
  const closeCanvas = document.createElement('canvas');
  closeCanvas.width = 160;
  closeCanvas.height = 160;
  const closeCtx = closeCanvas.getContext('2d');
  const closeTex = new THREE.CanvasTexture(closeCanvas);
  configureDynamicTexture(closeTex, maxAnisotropy, true);

  let lastCloseDrawKey = '';
  function drawCloseButton(isHover, isPress) {
    const key = `${isHover ? 1 : 0}|${isPress ? 1 : 0}`;
    if (key === lastCloseDrawKey || !closeCtx) return;
    lastCloseDrawKey = key;

    const c = closeCtx;
    const s = 160;
    c.save();
    c.setTransform(1, 0, 0, 1, 0, 0);
    c.clearRect(0, 0, s, s);

    traceChamferRect(c, 12, 12, s - 24, s - 24, 24);
    c.fillStyle = isPress
      ? 'rgba(225, 29, 72, 0.92)'
      : (isHover ? 'rgba(244, 63, 94, 0.72)' : 'rgba(30, 18, 58, 0.90)');
    c.fill();
    c.lineWidth = isHover ? 6 : 4;
    c.strokeStyle = isHover ? '#fda4af' : '#c084fc';
    c.stroke();

    // Чёткий белый крест ×
    c.strokeStyle = '#ffffff';
    c.lineWidth = 12;
    c.lineCap = 'round';
    c.beginPath();
    c.moveTo(52, 52);
    c.lineTo(108, 108);
    c.moveTo(108, 52);
    c.lineTo(52, 108);
    c.stroke();

    c.restore();
    closeTex.needsUpdate = true;
  }
  drawCloseButton(false, false);

  const closeBtnSize = 0.38;
  const closeBtnMat = new THREE.MeshBasicMaterial({
    map: closeTex,
    transparent: true,
    opacity: 1,
    depthWrite: false,
    toneMapped: false,
  });
  const closeBtnMesh = new THREE.Mesh(new THREE.PlaneGeometry(closeBtnSize, closeBtnSize), closeBtnMat);
  closeBtnMesh.name = 'GuideBoardCloseButton';
  closeBtnMesh.position.set(slotW * 0.5 - closeBtnSize * 0.5 - 0.08, headerCenterY, 0.026);
  closeBtnMesh.userData.guideBtnId = 'close';
  root.add(closeBtnMesh);

  // -------------------------------------------------------------------------
  // 5. Интерактивные кнопки-оверлеи + мигающие стрелки направлений (влево / вперёд / вправо)
  // -------------------------------------------------------------------------
  function createDirectionArrowTexture(direction) {
    const canvas = document.createElement('canvas');
    canvas.width = 256;
    canvas.height = 160;
    const ctx = canvas.getContext('2d');
    if (ctx) {
      ctx.clearRect(0, 0, 256, 160);
      ctx.save();
      ctx.lineCap = 'round';
      ctx.lineJoin = 'round';

      if (direction === 'left' || direction === 'right') {
        const dir = direction === 'right' ? 1 : -1;
        const xs = dir > 0 ? [58, 118, 178] : [198, 138, 78];
        const alphas = [0.42, 0.72, 1.0];
        const colors = ['#7dd3fc', '#a855f7', '#e0f2fe'];
        for (let i = 0; i < 3; i++) {
          const cx = xs[i];
          ctx.globalAlpha = alphas[i];
          ctx.strokeStyle = colors[i];
          ctx.shadowColor = direction === 'left' ? '#a855f7' : '#38bdf8';
          ctx.shadowBlur = 16;
          ctx.lineWidth = 16;
          ctx.beginPath();
          ctx.moveTo(cx - dir * 28, 32);
          ctx.lineTo(cx + dir * 24, 80);
          ctx.lineTo(cx - dir * 28, 128);
          ctx.stroke();
        }
      } else {
        // Направление «вперёд» (вглубь к главной платформе анализа): тройной шеврон вверх/вперёд
        const ys = [126, 86, 46];
        const alphas = [0.42, 0.74, 1.0];
        const colors = ['#7dd3fc', '#38bdf8', '#f0f9ff'];
        for (let i = 0; i < 3; i++) {
          const cy = ys[i];
          ctx.globalAlpha = alphas[i];
          ctx.strokeStyle = colors[i];
          ctx.shadowColor = '#38bdf8';
          ctx.shadowBlur = 16;
          ctx.lineWidth = 15;
          ctx.beginPath();
          ctx.moveTo(64, cy + 20);
          ctx.lineTo(128, cy - 22);
          ctx.lineTo(192, cy + 20);
          ctx.stroke();
        }
      }
      ctx.restore();
    }
    const tex = new THREE.CanvasTexture(canvas);
    configureCrispTexture(tex, maxAnisotropy, true);
    return tex;
  }

  const dirArrowTexMap = {
    left: createDirectionArrowTexture('left'),
    forward: createDirectionArrowTexture('forward'),
    right: createDirectionArrowTexture('right'),
  };

  const overlayBtnEntries = [];
  const overlayGroup = new THREE.Group();
  overlayGroup.name = 'GuideBoardOverlays';
  root.add(overlayGroup);

  function createOverlayButton(hotspot) {
    const bw = (hotspot.x1 - hotspot.x0) * slotW;
    const bh = (hotspot.y1 - hotspot.y0) * slotH;
    const cx = ((hotspot.x0 + hotspot.x1) * 0.5 - 0.5) * slotW;
    const cy = slotCenterY + (0.5 - (hotspot.y0 + hotspot.y1) * 0.5) * slotH;

    const canvas = document.createElement('canvas');
    canvas.width = 768;
    canvas.height = 192;
    const ctx = canvas.getContext('2d');
    const tex = new THREE.CanvasTexture(canvas);
    configureDynamicTexture(tex, maxAnisotropy, true);

    let lastKey = '';
    function redraw(isHover, isPress) {
      const key = `${isHover ? 1 : 0}|${isPress ? 1 : 0}`;
      if (key === lastKey || !ctx) return;
      lastKey = key;

      const w = 768;
      const h = 192;
      ctx.save();
      ctx.setTransform(1, 0, 0, 1, 0, 0);
      ctx.clearRect(0, 0, w, h);

      // Прозрачная подсветка-кнопка поверх пункта изображения (сам текст на изображении остаётся идеально читаемым!)
      traceChamferRect(ctx, 6, 6, w - 12, h - 12, 26);
      ctx.fillStyle = isPress
        ? 'rgba(139, 92, 246, 0.28)'
        : (isHover ? 'rgba(139, 92, 246, 0.16)' : 'rgba(124, 58, 237, 0.04)');
      ctx.fill();

      ctx.lineWidth = isHover ? 7 : 4.5;
      ctx.strokeStyle = isPress
        ? '#e9d5ff'
        : (isHover ? '#a855f7' : 'rgba(139, 92, 246, 0.78)');
      ctx.stroke();

      // Акцентная кнопка-бейдж перехода в правом нижнем углу пункта поверх изображения
      const pillW = 198;
      const pillH = 44;
      const pillX = w - pillW - 22;
      const pillY = h - pillH - 16;
      traceChamferRect(ctx, pillX, pillY, pillW, pillH, 12);
      ctx.fillStyle = isPress
        ? '#7c3aed'
        : (isHover ? '#6d28d9' : 'rgba(76, 29, 149, 0.92)');
      ctx.fill();
      ctx.lineWidth = 2.5;
      ctx.strokeStyle = isHover ? '#f3e8ff' : '#c4b5fd';
      ctx.stroke();

      ctx.fillStyle = '#ffffff';
      ctx.font = '800 22px "Segoe UI", Arial, sans-serif';
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      ctx.fillText(hotspot.label || 'ОТКРЫТЬ →', pillX + pillW * 0.5, pillY + pillH * 0.5 + 1);

      ctx.restore();
      tex.needsUpdate = true;
    }
    redraw(false, false);

    const mat = new THREE.MeshBasicMaterial({
      map: tex,
      transparent: true,
      opacity: 1,
      depthWrite: false,
      toneMapped: false,
    });
    const mesh = new THREE.Mesh(new THREE.PlaneGeometry(bw, bh), mat);
    mesh.name = `GuideBoardHotspot_${hotspot.id}`;
    mesh.position.set(cx, cy, 0.024);
    mesh.userData.guideBtnId = hotspot.id;
    mesh.userData.guideAction = hotspot.action;
    overlayGroup.add(mesh);

    // Мигающая стрелка-указатель стороны расположения сцены (влево / вперёд / вправо)
    const dir = hotspot.direction || 'right';
    const arrowTex = dirArrowTexMap[dir] || dirArrowTexMap.right;
    const arrowMat = new THREE.MeshBasicMaterial({
      map: arrowTex,
      transparent: true,
      opacity: 0.9,
      depthWrite: false,
      toneMapped: false,
      side: THREE.DoubleSide,
    });
    const arrowW = dir === 'forward' ? 0.52 : 0.62;
    const arrowH = dir === 'forward' ? 0.38 : 0.36;
    const arrowMesh = new THREE.Mesh(new THREE.PlaneGeometry(arrowW, arrowH), arrowMat);
    arrowMesh.name = `GuideBoardDirectionArrow_${hotspot.id}`;
    const arrowBaseX = dir === 'left'
      ? (-W * 0.5 - 0.36)
      : (W * 0.5 + 0.36);
    const arrowBaseY = cy;
    const arrowBaseZ = 0.05;
    arrowMesh.position.set(arrowBaseX, arrowBaseY, arrowBaseZ);
    if (dir === 'forward') {
      arrowMesh.rotation.x = -0.26;
    }
    overlayGroup.add(arrowMesh);

    return {
      hotspot,
      mesh,
      mat,
      tex,
      redraw,
      baseZ: 0.024,
      direction: dir,
      arrowMesh,
      arrowMat,
      arrowBaseX,
      arrowBaseY,
      arrowBaseZ,
    };
  }

  function setHotspots(hotspots = DEFAULT_GUIDE_HOTSPOTS) {
    while (overlayBtnEntries.length > 0) {
      const prev = overlayBtnEntries.pop();
      overlayGroup.remove(prev.mesh);
      prev.mesh.geometry.dispose();
      prev.mat.dispose();
      prev.tex.dispose();
      if (prev.arrowMesh) {
        overlayGroup.remove(prev.arrowMesh);
        prev.arrowMesh.geometry.dispose();
        prev.arrowMat.dispose();
      }
    }
    const list = Array.isArray(hotspots) ? hotspots : [];
    for (let i = 0; i < list.length; i++) {
      if (list[i]?.enabled) {
        overlayBtnEntries.push(createOverlayButton(list[i]));
      }
    }
  }

  function setSlideImage(url, hotspots = DEFAULT_GUIDE_HOTSPOTS) {
    loadSlideImage(url);
    setHotspots(hotspots);
  }

  setSlideImage(slideUrl, DEFAULT_GUIDE_HOTSPOTS);

  // -------------------------------------------------------------------------
  // 6. Raycaster-взаимодействие (только активный пункт «Как работает анализ» + крест «×»)
  // -------------------------------------------------------------------------
  const raycaster = new THREE.Raycaster();
  const pointerNdc = new THREE.Vector2(-99, -99);
  let hoveredId = null;
  let pressedId = null;
  let pointerDownPos = null;
  let lockedControls = false;
  let prevControlsEnabled = true;
  let ownsCursor = false;

  const _hitTargets = [];
  function getInteractiveMeshes() {
    _hitTargets.length = 0;
    _hitTargets.push(closeBtnMesh);
    for (let i = 0; i < overlayBtnEntries.length; i++) {
      _hitTargets.push(overlayBtnEntries[i].mesh);
    }
    return _hitTargets;
  }

  function releaseControlsLock() {
    if (lockedControls && controls) {
      controls.enabled = prevControlsEnabled;
    }
    lockedControls = false;
  }

  let buildAnim = 0;
  let phase = GUIDE_BOARD_PHASES.IDLE;
  const _anchorPos = new THREE.Vector3();
  const _anchorQuat = new THREE.Quaternion();
  let _anchorScale = 1;
  let _hasAnchor = false;
  const _camFwdTmp = new THREE.Vector3();

  function isInteractiveNow() {
    return root.visible && (phase === GUIDE_BOARD_PHASES.OPEN || (phase === GUIDE_BOARD_PHASES.BUILDING && buildAnim > 0.72));
  }

  function pickButtonId(ev) {
    if (!isInteractiveNow() || !camera || !domElement) return null;
    const rect = domElement.getBoundingClientRect();
    if (rect.width <= 0 || rect.height <= 0) return null;
    pointerNdc.x = ((ev.clientX - rect.left) / rect.width) * 2 - 1;
    pointerNdc.y = -((ev.clientY - rect.top) / rect.height) * 2 + 1;
    raycaster.setFromCamera(pointerNdc, camera);
    const hits = raycaster.intersectObjects(getInteractiveMeshes(), false);
    return hits.length > 0 ? (hits[0].object.userData.guideBtnId || null) : null;
  }

  function syncButtonVisuals() {
    drawCloseButton(hoveredId === 'close', pressedId === 'close');
    closeBtnMesh.position.z = 0.026 + (hoveredId === 'close' ? 0.022 : 0) - (pressedId === 'close' ? 0.012 : 0);
    for (let i = 0; i < overlayBtnEntries.length; i++) {
      const e = overlayBtnEntries[i];
      const isHov = hoveredId === e.hotspot.id;
      const isPrs = pressedId === e.hotspot.id;
      e.redraw(isHov, isPrs);
      e.mesh.position.z = e.baseZ + (isHov ? 0.028 : 0) - (isPrs ? 0.014 : 0);
    }
  }

  function setHover(nextId) {
    if (nextId === hoveredId) return;
    hoveredId = nextId;
    if (domElement) {
      if (hoveredId) {
        domElement.style.cursor = 'pointer';
        ownsCursor = true;
      } else if (ownsCursor) {
        domElement.style.cursor = '';
        ownsCursor = false;
      }
    }
    syncButtonVisuals();
  }

  function handlePointerMove(ev) {
    if (!isInteractiveNow()) {
      if (hoveredId) setHover(null);
      return;
    }
    if (pointerDownPos && Math.hypot(ev.clientX - pointerDownPos.x, ev.clientY - pointerDownPos.y) > 10) {
      pressedId = null;
      pointerDownPos = null;
      releaseControlsLock();
      syncButtonVisuals();
      return;
    }
    setHover(pickButtonId(ev));
  }

  function handlePointerDown(ev) {
    if (ev.button !== undefined && ev.button !== 0) return;
    if (!isInteractiveNow()) return;
    const hitId = pickButtonId(ev);
    if (!hitId) return;
    pressedId = hitId;
    pointerDownPos = { x: ev.clientX, y: ev.clientY };
    setHover(hitId);
    if (controls && !lockedControls) {
      prevControlsEnabled = controls.enabled;
      controls.enabled = false;
      lockedControls = true;
    }
    syncButtonVisuals();
  }

  function handlePointerUp(ev) {
    const wasPressed = pressedId;
    const downPos = pointerDownPos;
    pressedId = null;
    pointerDownPos = null;
    releaseControlsLock();
    syncButtonVisuals();

    if (!wasPressed || !downPos || !isInteractiveNow()) return;
    if (Math.hypot(ev.clientX - downPos.x, ev.clientY - downPos.y) > 10) return;
    const hitId = pickButtonId(ev);
    if (hitId !== wasPressed) return;

    sfx?.playDataTransferSound?.(false);
    setHover(null);
    if (hitId === 'close') {
      onClose?.();
    } else if (hitId === 'financial_guarantee') {
      onSelectFinancialGuarantee?.();
    } else if (hitId === 'analysis') {
      onSelectAnalysis?.();
    } else if (hitId === 'lawyer_participation') {
      onSelectLawyerParticipation?.();
    }
  }

  function handlePointerCancel() {
    pressedId = null;
    pointerDownPos = null;
    releaseControlsLock();
    setHover(null);
  }

  if (domElement && typeof domElement.addEventListener === 'function') {
    domElement.addEventListener('pointermove', handlePointerMove, { passive: true });
    domElement.addEventListener('pointerdown', handlePointerDown, { capture: true });
    window.addEventListener('pointerup', handlePointerUp);
    window.addEventListener('pointercancel', handlePointerCancel);
  }

  // -------------------------------------------------------------------------
  // 7. Постановка перед лицом камеры и плавное выстраивание строго после отхода
  // -------------------------------------------------------------------------
  function setAnchorTransform(transform, cameraQuaternion) {
    if (!transform) return;
    _anchorPos.set(transform.boardX, transform.boardY, transform.boardZ);
    if (cameraQuaternion) {
      _anchorQuat.copy(cameraQuaternion);
    }
    _anchorScale = Number.isFinite(transform.scale) ? transform.scale : 1;
    _hasAnchor = true;
  }

  function setPhase(nextPhase) {
    phase = nextPhase;
    if (phase === GUIDE_BOARD_PHASES.IDLE || phase === GUIDE_BOARD_PHASES.DONE) {
      buildAnim = 0;
      root.visible = false;
      gantryGroup.visible = false;
      setHover(null);
      pressedId = null;
      releaseControlsLock();
    } else if (
      phase === GUIDE_BOARD_PHASES.STEPPING_BACK ||
      phase === GUIDE_BOARD_PHASES.ASSISTANT_ARRIVING
    ) {
      // Доска ждёт завершения отхода камеры и прилёта помощника — ещё не строится
      buildAnim = 0;
      root.visible = false;
      gantryGroup.visible = false;
    } else if (phase === GUIDE_BOARD_PHASES.BUILDING) {
      buildAnim = 0;
    }
  }

  function update(dt = 0.016, t = 0) {
    const safeDt = Math.min(0.1, Math.max(0, Number.isFinite(dt) ? dt : 0.016));

    if (phase === GUIDE_BOARD_PHASES.BUILDING) {
      buildAnim = Math.min(1, buildAnim + safeDt / GUIDE_BUILD_SEC);
      if (buildAnim >= 1) {
        phase = GUIDE_BOARD_PHASES.OPEN;
      }
    } else if (phase === GUIDE_BOARD_PHASES.OPEN) {
      buildAnim = 1;
    } else if (phase === GUIDE_BOARD_PHASES.CLOSING) {
      buildAnim = Math.max(0, buildAnim - safeDt / 0.36);
      if (buildAnim <= 0.001) {
        buildAnim = 0;
        root.visible = false;
        gantryGroup.visible = false;
        return;
      }
    } else {
      root.visible = false;
      gantryGroup.visible = false;
      return;
    }

    if (!_hasAnchor) {
      root.visible = false;
      gantryGroup.visible = false;
      return;
    }

    const e = buildAnim * buildAnim * (3 - 2 * buildAnim);
    root.visible = e > 0.01;
    gantryGroup.visible = root.visible;
    if (!root.visible) return;

    // Выстраивание доски на балке: сначала выдвигается опорная балка и ширина, затем разворачивается высота (БЕЗ левитации!)
    const sx = Math.min(1, e * 1.45);
    const sxEase = sx * sx * (3 - 2 * sx);
    const syRaw = Math.max(0, Math.min(1, (e - 0.14) / 0.86));
    const syEase = syRaw * syRaw * (3 - 2 * syRaw);

    _camFwdTmp.set(0, 0, -1).applyQuaternion(_anchorQuat);
    const boardWorldX = _anchorPos.x + _camFwdTmp.x * ((1 - e) * 0.55);
    const boardWorldY = _anchorPos.y + _camFwdTmp.y * ((1 - e) * 0.55);
    const boardWorldZ = _anchorPos.z + _camFwdTmp.z * ((1 - e) * 0.55);
    const curScaleX = _anchorScale * (0.12 + 0.88 * sxEase);
    const curScaleY = _anchorScale * (0.04 + 0.96 * syEase);
    const curScaleZ = _anchorScale * (0.25 + 0.75 * e);

    root.position.set(boardWorldX, boardWorldY, boardWorldZ);
    root.quaternion.copy(_anchorQuat);
    root.scale.set(curScaleX, curScaleY, curScaleZ);

    // Несущая балка-портал стоит строго вертикально на координатном полу (y = FINANCIAL_GUARANTEE_FLOOR_Y)
    // и держит нижний торец доски-путеводителя на точной высоте bottomWorldY!
    const floorY = FINANCIAL_GUARANTEE_FLOOR_Y;
    const bottomWorldY = Math.max(floorY + 0.34, boardWorldY - H * 0.5 * curScaleY);
    const beamLocalY = bottomWorldY - floorY;
    const facingYaw = Math.atan2(-_camFwdTmp.x, -_camFwdTmp.z);

    gantryGroup.position.set(boardWorldX, floorY, boardWorldZ);
    gantryGroup.rotation.set(0, facingYaw, 0);
    gantryFloorGroup.scale.set(curScaleX, Math.min(1, e * 1.6), _anchorScale);
    gantryBeamGroup.position.set(0, beamLocalY, 0);
    gantryBeamGroup.scale.set(curScaleX, _anchorScale, _anchorScale);

    const shaftStart = 0.20 * Math.min(1, e * 1.6);
    const shaftSpan = Math.max(0.05, beamLocalY - 0.18 - shaftStart);
    gantryShaftsGroup.position.set(0, shaftStart, 0);
    gantryShaftsGroup.scale.set(curScaleX, shaftSpan, _anchorScale);

    const alpha = Math.min(1, e * 1.25);
    chassisMat.opacity = 0.99 * alpha;
    chromeTrimMat.opacity = 0.99 * alpha;
    accentMat.opacity = (0.88 + 0.08 * Math.sin((t || 0) * 2.8)) * alpha;
    headerMat.opacity = alpha;
    imageSlotMat.opacity = alpha;
    closeBtnMat.opacity = alpha;
    const timeNow = Number.isFinite(t) ? t : 0;
    for (let i = 0; i < overlayBtnEntries.length; i++) {
      const entry = overlayBtnEntries[i];
      entry.mat.opacity = alpha;
      if (entry.arrowMesh && entry.arrowMat) {
        const isHov = hoveredId === entry.hotspot.id;
        // Выраженное ритмичное мигание стрелок в сторону расположения каждой сцены
        const blinkWave = 0.5 + 0.5 * Math.sin(timeNow * 5.2 - i * 1.15);
        const blinkAlpha = isHov ? 1.0 : (0.24 + 0.76 * blinkWave * blinkWave);
        entry.arrowMat.opacity = blinkAlpha * alpha;
        const nudge = (isHov ? 0.08 : 0.055) * Math.sin(timeNow * 5.2 - i * 1.15);
        if (entry.direction === 'left') {
          entry.arrowMesh.position.set(entry.arrowBaseX - nudge, entry.arrowBaseY, entry.arrowBaseZ);
        } else if (entry.direction === 'right') {
          entry.arrowMesh.position.set(entry.arrowBaseX + nudge, entry.arrowBaseY, entry.arrowBaseZ);
        } else {
          // Стрелка «вперёд» (вглубь сцены к кубу анализа)
          entry.arrowMesh.position.set(entry.arrowBaseX, entry.arrowBaseY + nudge * 0.75, entry.arrowBaseZ - nudge * 0.85);
        }
      }
    }
  }

  return {
    root,
    gantryGroup,
    chassisMesh,
    chassisChromeMesh,
    accentMesh,
    headerMesh,
    imageSlotMesh,
    closeBtnMesh,
    getOverlayEntries: () => overlayBtnEntries,
    setSlideImage,
    setHotspots,
    setAnchorTransform,
    setPhase,
    getPhase: () => phase,
    getBuildAnim: () => buildAnim,
    isOpen: () => phase === GUIDE_BOARD_PHASES.OPEN,
    update,
  };
}
