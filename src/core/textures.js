import * as THREE from 'three';
import { createNoise2D } from 'simplex-noise';
import { FlakesTexture } from 'three/addons/textures/FlakesTexture.js';

function createSeededPrng(seed = 0x5ec0de) {
  let s = seed >>> 0;
  return () => {
    s = (s + 0x6d2b79f5) | 0;
    let t = Math.imul(s ^ (s >>> 15), 1 | s);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

const _sharedSimplex2D = createNoise2D(createSeededPrng(0x5ec0de26));
const _flakeCache = new Map();

/**
 * Бесшовный тайлящийся 2D Simplex Noise на периоде [0..1) x [0..1) с C1-гладкой сшивкой краёв.
 */
export function sampleTileableSimplex2D(u, v, scale = 4, noise2D = _sharedSimplex2D) {
  const fu = ((u % 1) + 1) % 1;
  const fv = ((v % 1) + 1) % 1;
  const x = fu * scale;
  const y = fv * scale;
  const n00 = noise2D(x, y);
  const n10 = noise2D(x - scale, y);
  const n01 = noise2D(x, y - scale);
  const n11 = noise2D(x - scale, y - scale);
  const wu = fu * fu * (3 - 2 * fu);
  const wv = fv * fv * (3 - 2 * fv);
  const nx0 = n00 + (n10 - n00) * wu;
  const nx1 = n01 + (n11 - n01) * wu;
  return nx0 + (nx1 - nx0) * wv;
}

function getMicroFlakeField(size = 256) {
  if (_flakeCache.has(size)) return _flakeCache.get(size);

  const fx = new Float32Array(size * size);
  const fy = new Float32Array(size * size);

  if (typeof document !== 'undefined') {
    const flakeCanvas = new FlakesTexture(size, size);
    const ctx = flakeCanvas.getContext('2d');
    const raw = ctx.getImageData(0, 0, size, size).data;
    const tmpX = new Float32Array(size * size);
    const tmpY = new Float32Array(size * size);
    for (let i = 0, p = 0; i < size * size; i++, p += 4) {
      tmpX[i] = (raw[p] / 127.5) - 1.0;
      tmpY[i] = (raw[p + 1] / 127.5) - 1.0;
    }
    // Мягкая фильтрация [1, 2, 1]/4 убирает жёсткие 1px края кружков FlakesTexture
    for (let y = 0; y < size; y++) {
      const yTop = ((y - 1 + size) % size) * size;
      const yMid = y * size;
      const yBot = ((y + 1) % size) * size;
      for (let x = 0; x < size; x++) {
        const xl = (x - 1 + size) % size;
        const xr = (x + 1) % size;
        const idx = yMid + x;
        fx[idx] = (
          tmpX[yTop + x] + tmpX[yBot + x] + tmpX[yMid + xl] + tmpX[yMid + xr] + 4 * tmpX[idx]
        ) * 0.125;
        fy[idx] = (
          tmpY[yTop + x] + tmpY[yBot + x] + tmpY[yMid + xl] + tmpY[yMid + xr] + 4 * tmpY[idx]
        ) * 0.125;
      }
    }
  } else {
    const inv = 1 / size;
    for (let y = 0; y < size; y++) {
      for (let x = 0; x < size; x++) {
        const idx = y * size + x;
        fx[idx] = sampleTileableSimplex2D(x * inv, y * inv, 24);
        fy[idx] = sampleTileableSimplex2D(x * inv + 0.37, y * inv + 0.61, 24);
      }
    }
  }

  const res = { size, fx, fy };
  _flakeCache.set(size, res);
  return res;
}

export function configureCrispTexture(tex, maxAnisotropy = 4, srgb = true) {
  tex.colorSpace = srgb ? THREE.SRGBColorSpace : THREE.NoColorSpace;
  tex.generateMipmaps = true;
  tex.minFilter = THREE.LinearMipmapLinearFilter;
  tex.magFilter = THREE.LinearFilter;
  tex.anisotropy = Math.max(1, maxAnisotropy || 1);
  tex.needsUpdate = true;
  return tex;
}

let _uiTextAnisotropyFloor = 1;

/**
 * Задаёт минимальный уровень анизотропной фильтрации для 3D-текстовых панелей (MeshBasicMaterial),
 * чтобы на встроенной графике PBR-карты могли оставаться на 2x, а наклонённый текст сохранял полную чёткость без потери FPS.
 */
export function setUiTextMaxAnisotropy(anisotropy = 1) {
  _uiTextAnisotropyFloor = Math.max(1, Number.isFinite(anisotropy) ? Math.floor(anisotropy) : 1);
  return _uiTextAnisotropyFloor;
}

export function configureUiTextTexture(tex, maxAnisotropy = 4, srgb = true) {
  tex.colorSpace = srgb ? THREE.SRGBColorSpace : THREE.NoColorSpace;
  tex.generateMipmaps = true;
  tex.minFilter = THREE.LinearMipmapLinearFilter;
  tex.magFilter = THREE.LinearFilter;
  tex.anisotropy = Math.min(8, Math.max(1, maxAnisotropy || 1, _uiTextAnisotropyFloor));
  tex.needsUpdate = true;
  return tex;
}

/**
 * Конфигурация динамически перерисовываемых canvas-текстур (UI-панели, весы, проекции переходов стадий):
 * отключает дорогую перегенерацию mipmap-пирамиды на GPU при каждом tex.needsUpdate = true,
 * убирая 100–300 мс фризы на встроенной графике (Intel UHD / ANGLE D3D11).
 */
export function configureDynamicTexture(tex, maxAnisotropy = 4, srgb = true) {
  tex.colorSpace = srgb ? THREE.SRGBColorSpace : THREE.NoColorSpace;
  tex.generateMipmaps = false;
  tex.minFilter = THREE.LinearFilter;
  tex.magFilter = THREE.LinearFilter;
  tex.anisotropy = Math.max(1, maxAnisotropy || 1);
  tex.needsUpdate = true;
  return tex;
}

/**
 * Генерирует карту нормалей напрямую из Float32-поля высот (без 8-битной ступенчатой квантизации Canvas2D)
 * с многопроходной предфильтрацией фасок и деликатным микрозерном анодированного сплава (FlakesTexture).
 */
export function heightFloatFieldToNormalTex(
  heightField,
  w,
  h,
  {
    strength = 1.6,
    smoothPasses = 2,
    flakeStrength = 0,
    repeatX = 1,
    repeatY = 1,
    maxAnisotropy = 4,
  } = {}
) {
  const count = w * h;
  let srcBuf = new Float32Array(heightField);
  const tmpBuf = new Float32Array(count);
  const dstBuf = new Float32Array(count);

  const xPrev = new Int32Array(w);
  const xNext = new Int32Array(w);
  for (let x = 0; x < w; x++) {
    xPrev[x] = x === 0 ? w - 1 : x - 1;
    xNext[x] = x === w - 1 ? 0 : x + 1;
  }

  const passes = Math.max(0, Math.round(smoothPasses));
  for (let pass = 0; pass < passes; pass++) {
    for (let y = 0; y < h; y++) {
      const row = y * w;
      for (let x = 0; x < w; x++) {
        tmpBuf[row + x] = (srcBuf[row + xPrev[x]] + 2 * srcBuf[row + x] + srcBuf[row + xNext[x]]) * 0.25;
      }
    }
    for (let y = 0; y < h; y++) {
      const rTop = (y === 0 ? h - 1 : y - 1) * w;
      const rMid = y * w;
      const rBot = (y === h - 1 ? 0 : y + 1) * w;
      for (let x = 0; x < w; x++) {
        dstBuf[rMid + x] = (tmpBuf[rTop + x] + 2 * tmpBuf[rMid + x] + tmpBuf[rBot + x]) * 0.25;
      }
    }
    srcBuf.set(dstBuf);
  }

  const flakes = flakeStrength > 0 ? getMicroFlakeField(256) : null;
  const out = new Uint8Array(count * 4);

  for (let y = 0; y < h; y++) {
    const rowTop = (y === 0 ? h - 1 : y - 1) * w;
    const rowMid = y * w;
    const rowBot = (y === h - 1 ? 0 : y + 1) * w;
    const outRow = y * w * 4;
    const fyIdx = flakes ? (y % flakes.size) * flakes.size : 0;

    for (let x = 0; x < w; x++) {
      const xl = xPrev[x];
      const xr = xNext[x];

      const tl = srcBuf[rowTop + xl];
      const t = srcBuf[rowTop + x];
      const tr = srcBuf[rowTop + xr];
      const l = srcBuf[rowMid + xl];
      const r = srcBuf[rowMid + xr];
      const bl = srcBuf[rowBot + xl];
      const b = srcBuf[rowBot + x];
      const br = srcBuf[rowBot + xr];

      const dx = (tr + 2 * r + br) - (tl + 2 * l + bl);
      const dy = (bl + 2 * b + br) - (tl + 2 * t + tr);
      let nx = -dx * strength;
      let ny = -dy * strength;

      if (flakes) {
        const fIdx = fyIdx + (x % flakes.size);
        nx += flakes.fx[fIdx] * flakeStrength;
        ny += flakes.fy[fIdx] * flakeStrength;
      }

      const invLen = 1 / Math.sqrt(nx * nx + ny * ny + 1.0);
      const idx = outRow + x * 4;
      out[idx] = Math.min(255, Math.max(0, (nx * invLen * 0.5 + 0.5) * 255 + 0.5));
      out[idx + 1] = Math.min(255, Math.max(0, (ny * invLen * 0.5 + 0.5) * 255 + 0.5));
      out[idx + 2] = Math.min(255, Math.max(0, (invLen * 0.5 + 0.5) * 255 + 0.5));
      out[idx + 3] = 255;
    }
  }

  const tex = new THREE.DataTexture(out, w, h, THREE.RGBAFormat);
  tex.colorSpace = THREE.NoColorSpace;
  tex.wrapS = tex.wrapT = THREE.RepeatWrapping;
  tex.repeat.set(repeatX, repeatY);
  tex.anisotropy = Math.max(1, maxAnisotropy || 1);
  tex.generateMipmaps = true;
  tex.minFilter = THREE.LinearMipmapLinearFilter;
  tex.magFilter = THREE.LinearFilter;
  tex.needsUpdate = true;
  return tex;
}

/**
 * Упаковывает физические каналы Occlusion (R) + Roughness (G) + Metalness (B)
 * в единую ORM DataTexture (1 выборка из кэша текстур вместо 3 отдельных карт, 0 потерь FPS).
 */
export function createPbrOrmTexture(
  aoField,
  roughField,
  metalField,
  w,
  h,
  { repeatX = 1, repeatY = 1, maxAnisotropy = 4 } = {}
) {
  const count = w * h;
  const out = new Uint8Array(count * 4);
  for (let i = 0; i < count; i++) {
    const ao = aoField ? Math.min(1, Math.max(0, aoField[i])) : 1;
    const rough = roughField ? Math.min(1, Math.max(0.04, roughField[i])) : 0.5;
    const metal = metalField ? Math.min(1, Math.max(0, metalField[i])) : 0.8;
    const p = i * 4;
    out[p] = ao * 255 + 0.5;
    out[p + 1] = rough * 255 + 0.5;
    out[p + 2] = metal * 255 + 0.5;
    out[p + 3] = 255;
  }
  const tex = new THREE.DataTexture(out, w, h, THREE.RGBAFormat);
  tex.colorSpace = THREE.NoColorSpace;
  tex.channel = 0;
  tex.wrapS = tex.wrapT = THREE.RepeatWrapping;
  tex.repeat.set(repeatX, repeatY);
  tex.anisotropy = Math.max(1, maxAnisotropy || 1);
  tex.generateMipmaps = true;
  tex.minFilter = THREE.LinearMipmapLinearFilter;
  tex.magFilter = THREE.LinearFilter;
  tex.needsUpdate = true;
  return tex;
}

export function heightCanvasToNormalTex(canvas, strength = 2.6, repeatX = 1, repeatY = 1, maxAnisotropy = 4) {
  const w = canvas.width;
  const h = canvas.height;
  const ctx = canvas.getContext('2d');
  const src = ctx.getImageData(0, 0, w, h).data;
  const inv255 = 1 / 255;
  const hRaw = new Float32Array(w * h);
  for (let i = 0, p = 0; i < w * h; i++, p += 4) {
    hRaw[i] = src[p] * inv255;
  }
  return heightFloatFieldToNormalTex(hRaw, w, h, {
    strength,
    smoothPasses: 2,
    flakeStrength: 0,
    repeatX,
    repeatY,
    maxAnisotropy,
  });
}

export function createBrushedMetalMaps(maxAnisotropy = 4) {
  const size = 256;
  const inv = 1 / size;
  const heightField = new Float32Array(size * size);
  const roughBytes = new Uint8Array(size * size * 4);

  // Бесшовный анизотропный шлифованный металл на базе периодического Simplex Noise (без резких 1px полос fillRect)
  for (let y = 0; y < size; y++) {
    const v = y * inv;
    for (let x = 0; x < size; x++) {
      const u = x * inv;
      const idx = y * size + x;
      const brushedBand = sampleTileableSimplex2D(u, v, 3) * 0.35
        + sampleTileableSimplex2D(u * 0.5, v, 18) * 0.45
        + sampleTileableSimplex2D(u, v, 36) * 0.20;
      heightField[idx] = 0.5 + brushedBand * 0.085;
      // Канал G управляет roughnessFactor: мягкий диапазон ~0.82..0.98 вокруг базовой шероховатости материала (ноль зеркальных провалов)
      const rVal = Math.min(255, Math.max(0, Math.round((0.89 + brushedBand * 0.075) * 255)));
      const p = idx * 4;
      roughBytes[p] = 255;
      roughBytes[p + 1] = rVal;
      roughBytes[p + 2] = 255;
      roughBytes[p + 3] = 255;
    }
  }

  const roughTex = new THREE.DataTexture(roughBytes, size, size, THREE.RGBAFormat);
  roughTex.wrapS = roughTex.wrapT = THREE.RepeatWrapping;
  roughTex.repeat.set(2, 2);
  configureCrispTexture(roughTex, maxAnisotropy, false);

  const normalTex = heightFloatFieldToNormalTex(heightField, size, size, {
    strength: 0.52,
    smoothPasses: 1,
    flakeStrength: 0.022,
    repeatX: 2,
    repeatY: 2,
    maxAnisotropy,
  });
  return { roughTex, normalTex };
}

export function createPaperNormalTex(maxAnisotropy = 4) {
  const c = document.createElement('canvas');
  c.width = 256; c.height = 256;
  const ctx = c.getContext('2d');
  ctx.fillStyle = '#808080';
  ctx.fillRect(0, 0, 256, 256);
  for (let i = 0; i < 1800; i++) {
    const v = 120 + Math.floor(Math.random() * 18);
    ctx.fillStyle = `rgb(${v},${v},${v})`;
    ctx.fillRect(Math.random() * 256, Math.random() * 256, 2 + Math.random() * 4, 1);
  }
  return heightCanvasToNormalTex(c, 0.22, 4, 5, maxAnisotropy);
}

export function createPointSpriteTex() {
  const c = document.createElement('canvas');
  c.width = c.height = 32;
  const ctx = c.getContext('2d');
  const g = ctx.createRadialGradient(16, 16, 1, 16, 16, 15);
  g.addColorStop(0, 'rgba(255, 255, 255, 1)');
  g.addColorStop(0.35, 'rgba(186, 230, 253, 0.85)');
  g.addColorStop(1, 'rgba(56, 189, 248, 0)');
  ctx.fillStyle = g;
  ctx.fillRect(0, 0, 32, 32);
  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

export function createCloudOrbTex() {
  const c = document.createElement('canvas');
  c.width = c.height = 32;
  const ctx = c.getContext('2d');
  const g = ctx.createRadialGradient(16, 16, 1, 16, 16, 15);
  g.addColorStop(0, 'rgba(255,255,255,1)');
  g.addColorStop(0.45, 'rgba(186,230,253,0.85)');
  g.addColorStop(1, 'rgba(56,189,248,0)');
  ctx.fillStyle = g;
  ctx.fillRect(0, 0, 32, 32);
  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

export function createBeamFalloffTex() {
  const c = document.createElement('canvas');
  c.width = 64; c.height = 256;
  const ctx = c.getContext('2d');
  const g = ctx.createLinearGradient(0, 0, 0, 256);
  g.addColorStop(0, 'rgba(56, 189, 248, 0.05)');
  g.addColorStop(0.2, 'rgba(56, 189, 248, 0.55)');
  g.addColorStop(0.85, 'rgba(186, 230, 253, 0.9)');
  g.addColorStop(1, 'rgba(224, 242, 254, 0)');
  ctx.fillStyle = g;
  ctx.fillRect(0, 0, 64, 256);
  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

export function createScanGlowTex() {
  const c = document.createElement('canvas');
  c.width = 256; c.height = 64;
  const ctx = c.getContext('2d');
  const g = ctx.createLinearGradient(0, 0, 0, 64);
  g.addColorStop(0, 'rgba(56, 189, 248, 0)');
  g.addColorStop(0.38, 'rgba(56, 189, 248, 0.45)');
  g.addColorStop(0.5, 'rgba(224, 242, 254, 1.0)');
  g.addColorStop(0.62, 'rgba(56, 189, 248, 0.45)');
  g.addColorStop(1, 'rgba(56, 189, 248, 0)');
  ctx.fillStyle = g;
  ctx.fillRect(0, 0, 256, 64);
  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

export function createScanFanTex() {
  const c = document.createElement('canvas');
  c.width = 256; c.height = 256;
  const ctx = c.getContext('2d');
  const g = ctx.createLinearGradient(0, 0, 0, 256);
  g.addColorStop(0, 'rgba(224, 242, 254, 0.72)');
  g.addColorStop(0.22, 'rgba(56, 189, 248, 0.26)');
  g.addColorStop(0.82, 'rgba(56, 189, 248, 0.12)');
  g.addColorStop(1, 'rgba(186, 230, 253, 0.42)');
  ctx.fillStyle = g;
  ctx.fillRect(0, 0, 256, 256);

  ctx.fillStyle = 'rgba(224, 242, 254, 0.45)';
  ctx.fillRect(0, 0, 5, 256);
  ctx.fillRect(251, 0, 5, 256);
  for (let x = 28; x < 232; x += 34) {
    ctx.fillStyle = 'rgba(255, 255, 255, 0.14)';
    ctx.fillRect(x, 0, 2, 256);
  }
  for (let y = 16; y < 256; y += 26) {
    ctx.fillStyle = 'rgba(186, 230, 253, 0.16)';
    ctx.fillRect(0, y, 256, 2);
  }
  const tex = new THREE.CanvasTexture(c);
  tex.wrapS = tex.wrapT = THREE.RepeatWrapping;
  return configureCrispTexture(tex, 4, true);
}

export function createPolarPlasmaTex() {
  const c = document.createElement('canvas');
  c.width = 128; c.height = 512;
  const ctx = c.getContext('2d');
  ctx.fillStyle = '#000000';
  ctx.fillRect(0, 0, 128, 512);
  for (let x = 8; x < 120; x += 14) {
    const g = ctx.createLinearGradient(0, 0, 0, 512);
    g.addColorStop(0, 'rgba(56, 189, 248, 0.15)');
    g.addColorStop(0.25, 'rgba(186, 230, 253, 0.85)');
    g.addColorStop(0.5, 'rgba(255, 255, 255, 1.0)');
    g.addColorStop(0.75, 'rgba(125, 211, 252, 0.72)');
    g.addColorStop(1, 'rgba(56, 189, 248, 0.15)');
    ctx.fillStyle = g;
    ctx.fillRect(x, 0, 5, 512);
  }
  const tex = new THREE.CanvasTexture(c);
  tex.wrapS = tex.wrapT = THREE.RepeatWrapping;
  tex.repeat.set(1, 4);
  return configureCrispTexture(tex, 4, true);
}

let _pendingFinalLogoBake = null;

export function ensureFinalLogoCanvasReady() {
  if (typeof _pendingFinalLogoBake === 'function') {
    const fn = _pendingFinalLogoBake;
    _pendingFinalLogoBake = null;
    fn();
  }
}

function drawDownscaledGlow(dstCtx, srcCanvas, sx, sy, sw, sh, dstW, dstH, shadowColor, blurSmallPx) {
  const glowW = Math.max(64, Math.round(dstW * 0.25));
  const glowH = Math.max(24, Math.round(dstH * 0.25));
  const glowCanvas = document.createElement('canvas');
  glowCanvas.width = glowW;
  glowCanvas.height = glowH;
  const gCtx = glowCanvas.getContext('2d');
  const pad = Math.ceil(blurSmallPx * 2);
  gCtx.save();
  gCtx.shadowColor = shadowColor;
  gCtx.shadowBlur = blurSmallPx;
  gCtx.drawImage(srcCanvas, sx, sy, sw, sh, pad, pad, Math.max(1, glowW - pad * 2), Math.max(1, glowH - pad * 2));
  gCtx.restore();

  const scaleX = dstW / Math.max(1, glowW - pad * 2);
  const scaleY = dstH / Math.max(1, glowH - pad * 2);
  dstCtx.save();
  dstCtx.imageSmoothingEnabled = true;
  dstCtx.drawImage(
    glowCanvas,
    0,
    0,
    glowW,
    glowH,
    -pad * scaleX,
    -pad * scaleY,
    glowW * scaleX,
    glowH * scaleY
  );
  dstCtx.restore();
}

export function createLogoTextureAndFallback(logoUrl, maxAnisotropy = 4, onReady) {
  let tex = null;
  if (onReady) {
    const placeholderCanvas = document.createElement('canvas');
    placeholderCanvas.width = 16;
    placeholderCanvas.height = 8;
    tex = new THREE.CanvasTexture(placeholderCanvas);
    tex.colorSpace = THREE.SRGBColorSpace;
  }

  const img = new Image();
  img.crossOrigin = 'anonymous';
  img.onload = () => {
    const bake = () => {
      const natW = img.naturalWidth || 1024;
      const natH = img.naturalHeight || 512;
      const scaleDown = natW > 768 ? 768 / natW : 1;
      const srcW = Math.max(16, Math.round(natW * scaleDown));
      const srcH = Math.max(16, Math.round(natH * scaleDown));
      const tmpCanvas = document.createElement('canvas');
      tmpCanvas.width = srcW;
      tmpCanvas.height = srcH;
      const tmpCtx = tmpCanvas.getContext('2d');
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
              data[i] = r * 1.18 > 255 ? 255 : (r * 1.18) | 0;
              data[i + 1] = g * 1.18 > 255 ? 255 : (g * 1.18) | 0;
              data[i + 2] = b * 1.18 > 255 ? 255 : (b * 1.18) | 0;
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
    const padX = Math.round((maxX - minX) * 0.04);
    const padY = Math.round((maxY - minY) * 0.14);
    const sx = hasBounds ? Math.max(0, minX - padX) : 0;
    const sy = hasBounds ? Math.max(0, minY - padY) : 0;
    const sw = hasBounds ? Math.min(srcW - sx, maxX - minX + padX * 2) : srcW;
    const sh = hasBounds ? Math.min(srcH - sy, maxY - minY + padY * 2) : srcH;

      const outW = 1024;
      const outH = Math.max(256, Math.round(outW * (sh / Math.max(1, sw))));

      if (onReady) {
        const canvas = document.createElement('canvas');
        canvas.width = outW;
        canvas.height = outH;
        const ctx = canvas.getContext('2d');
        ctx.clearRect(0, 0, outW, outH);
        drawDownscaledGlow(ctx, tmpCanvas, sx, sy, sw, sh, outW, outH, 'rgba(2, 6, 23, 0.96)', 4);
        ctx.drawImage(tmpCanvas, sx, sy, sw, sh, 0, 0, outW, outH);
        const loadedTex = new THREE.CanvasTexture(canvas);
        configureUiTextTexture(loadedTex, maxAnisotropy, true);
        onReady(outW / outH, loadedTex);
      }

      const finalCanvas = typeof document !== 'undefined' ? document.getElementById('final-logo-canvas') : null;
      if (finalCanvas) {
        finalCanvas.width = outW;
        finalCanvas.height = outH;
        const fCtx = finalCanvas.getContext('2d');
        fCtx.clearRect(0, 0, outW, outH);
        drawDownscaledGlow(fCtx, tmpCanvas, sx, sy, sw, sh, outW, outH, 'rgba(96, 165, 250, 0.62)', 6);
        fCtx.drawImage(tmpCanvas, sx, sy, sw, sh, 0, 0, outW, outH);
      }
    };

    if (onReady) {
      bake();
      return;
    }

    // Не блокируем кадры во время LOGO_PRELUDE (14 с) и облёта INTRO (6.2 с):
    // запекаем финальный экран в спокойную паузу после стартового интро или по требованию перед показом финала.
    _pendingFinalLogoBake = bake;
    const scheduleIdle = () => {
      if (!_pendingFinalLogoBake) return;
      if (typeof window !== 'undefined' && typeof window.requestIdleCallback === 'function') {
        window.requestIdleCallback(() => ensureFinalLogoCanvasReady(), { timeout: 2000 });
      } else {
        ensureFinalLogoCanvasReady();
      }
    };
    if (typeof window !== 'undefined') {
      window.setTimeout(scheduleIdle, 12500);
    } else {
      ensureFinalLogoCanvasReady();
    }
  };
  img.onerror = () => {
    const paintFallback = () => {
      const fb = document.createElement('canvas');
      fb.width = 1024;
      fb.height = 280;
      const ctx = fb.getContext('2d');
      if (ctx) {
        ctx.clearRect(0, 0, fb.width, fb.height);
        ctx.font = '900 132px "Segoe UI", Arial, sans-serif';
        ctx.textAlign = 'center';
        ctx.textBaseline = 'middle';
        ctx.fillStyle = '#e2e8f0';
        ctx.fillText('SECUDEX', fb.width / 2, fb.height / 2);
      }
      const finalCanvas = typeof document !== 'undefined' ? document.getElementById('final-logo-canvas') : null;
      if (finalCanvas) {
        finalCanvas.width = fb.width;
        finalCanvas.height = fb.height;
        finalCanvas.getContext('2d')?.drawImage(fb, 0, 0);
      }
      if (onReady) {
        const fbTex = new THREE.CanvasTexture(fb);
        configureUiTextTexture(fbTex, maxAnisotropy, true);
        onReady(fb.width / fb.height, fbTex);
      }
    };
    if (onReady) paintFallback();
    else _pendingFinalLogoBake = paintFallback;
  };
  img.src = logoUrl;
  return tex;
}

/**
 * Общий загрузчик набора PBR-карт (Poly Haven и др.), безопасный для Node-тестов (без DOM при импорте).
 * - map (Diffuse/Base Color) -> THREE.SRGBColorSpace
 * - normalMap / roughnessMap / metalnessMap -> THREE.NoColorSpace
 * - RepeatWrapping, мипмапы включены, анизотропия ограничена maxAnisotropy
 * - onTextureLoaded(tex, slot) позволяет сразу прогреть текстуру (renderer.initTexture) после декодирования.
 */
export function loadPbrTextureSet({
  mapUrl = null,
  normalUrl = null,
  roughnessUrl = null,
  metalnessUrl = null,
  maxAnisotropy = 4,
  repeat = null,
  onTextureLoaded = null,
  loader = null,
} = {}) {
  const result = {
    map: null,
    normalMap: null,
    roughnessMap: null,
    metalnessMap: null,
    textures: [],
  };

  if (typeof document === 'undefined' && !loader) {
    return result;
  }

  const texLoader = loader || new THREE.TextureLoader();
  const safeAniso = Math.min(8, Math.max(1, Number.isFinite(maxAnisotropy) ? maxAnisotropy : 1));
  const repX = Array.isArray(repeat) ? repeat[0] : (Number.isFinite(repeat) ? repeat : 1);
  const repY = Array.isArray(repeat) ? repeat[1] : (Number.isFinite(repeat) ? repeat : 1);

  const loadSlot = (url, slot, isSrgb) => {
    if (!url) return null;
    const tex = texLoader.load(
      url,
      (loaded) => {
        loaded.wrapS = THREE.RepeatWrapping;
        loaded.wrapT = THREE.RepeatWrapping;
        loaded.generateMipmaps = true;
        loaded.minFilter = THREE.LinearMipmapLinearFilter;
        loaded.magFilter = THREE.LinearFilter;
        loaded.anisotropy = safeAniso;
        loaded.colorSpace = isSrgb ? THREE.SRGBColorSpace : THREE.NoColorSpace;
        if (repX !== 1 || repY !== 1) {
          loaded.repeat.set(repX, repY);
        }
        onTextureLoaded?.(loaded, slot);
      },
      undefined,
      (err) => {
        console.warn(`[SECUDEX PBR] Failed to load ${slot} (${url}):`, err?.message || err);
      }
    );
    if (tex) {
      tex.wrapS = THREE.RepeatWrapping;
      tex.wrapT = THREE.RepeatWrapping;
      tex.generateMipmaps = true;
      tex.minFilter = THREE.LinearMipmapLinearFilter;
      tex.magFilter = THREE.LinearFilter;
      tex.anisotropy = safeAniso;
      tex.colorSpace = isSrgb ? THREE.SRGBColorSpace : THREE.NoColorSpace;
      if (repX !== 1 || repY !== 1) {
        tex.repeat.set(repX, repY);
      }
      result.textures.push(tex);
    }
    return tex || null;
  };

  result.map = loadSlot(mapUrl, 'map', true);
  result.normalMap = loadSlot(normalUrl, 'normalMap', false);
  result.roughnessMap = loadSlot(roughnessUrl, 'roughnessMap', false);
  result.metalnessMap = loadSlot(metalnessUrl, 'metalnessMap', false);
  return result;
}
