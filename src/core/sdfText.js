import * as THREE from 'three';
import { Text, BatchedText, preloadFont } from 'troika-three-text';
import {
  computeCapHeightCssPx,
  MIN_READABLE_CAP_CSS_PX,
  shouldHideBelowMinCapHeight,
} from './textMetrics.js';

export const SCENE_LAYER = 0;
export const TEXT_LAYER = 1;

export const FONT_SANS = '/assets/fonts/Inter-Bold.woff';
export const FONT_MONO = '/assets/fonts/JetBrainsMono-Bold.ttf';

export const CANVAS_FONT_SANS = '"Inter", "Segoe UI", Arial, sans-serif';
export const CANVAS_FONT_MONO = '"JetBrains Mono", "Consolas", monospace';

const CAN_SYNC_TROIKA =
  typeof window !== 'undefined' &&
  typeof Worker !== 'undefined' &&
  typeof Blob !== 'undefined';

// 1x1 заглушка глубины (1.0 = дальняя плоскость), чтобы на WebGL2/ANGLE никогда не было предупреждений о пустом sampler2D
const _dummyDepthTex = new THREE.DataTexture(new Uint8Array([255, 255, 255, 255]), 1, 1, THREE.RGBAFormat);
_dummyDepthTex.minFilter = THREE.NearestFilter;
_dummyDepthTex.magFilter = THREE.NearestFilter;
_dummyDepthTex.needsUpdate = true;

export const TEXT_DEPTH_UNIFORMS = {
  uSceneDepthTexture: { value: _dummyDepthTex },
  uSceneDepthActive: { value: 0 },
  uSceneScreenSize: { value: new THREE.Vector2(1, 1) },
  uSceneCameraNear: { value: 0.35 },
  uSceneCameraFar: { value: 380 },
};

/**
 * Обновляет общие uniform-переменные глубины сцены перед проходом отдельного слоя текста.
 * При active = false используется аппаратный Z-буфер (прямой путь без промежуточного буфера).
 */
export function setTextDepthState({
  active = false,
  depthTexture = null,
  width = 1,
  height = 1,
  near = 0.35,
  far = 380,
} = {}) {
  const useDepth = Boolean(active && depthTexture);
  TEXT_DEPTH_UNIFORMS.uSceneDepthActive.value = useDepth ? 1 : 0;
  TEXT_DEPTH_UNIFORMS.uSceneDepthTexture.value = useDepth ? depthTexture : _dummyDepthTex;
  TEXT_DEPTH_UNIFORMS.uSceneScreenSize.value.set(Math.max(1, width), Math.max(1, height));
  TEXT_DEPTH_UNIFORMS.uSceneCameraNear.value = Math.max(0.01, near || 0.35);
  TEXT_DEPTH_UNIFORMS.uSceneCameraFar.value = Math.max(1, far || 380);
}

const _sdfRegistry = [];
const _canvasPanelRegistry = [];
const _minSizeEntries = [];

export function getRegisteredSdfTexts() {
  return _sdfRegistry;
}

export function registerCanvasTextPanel(entry) {
  if (entry && entry.mesh) {
    _canvasPanelRegistry.push(entry);
  }
  return entry;
}

export function getRegisteredCanvasPanels() {
  return _canvasPanelRegistry;
}

/**
 * Базовый материал для SDF-текста:
 * - toneMapped: false (ACES Filmic не искажает неон и белый цвет букв)
 * - перекрытие 3D-объектами через сравнение с линейной глубиной сцены из DepthTexture при рендере поверх scaled RT / Composer
 */
export function createSdfBaseMaterial({
  side = THREE.DoubleSide,
  opacity = 1,
  depthWrite = false,
  depthTest = true,
  fog = false,
} = {}) {
  const mat = new THREE.MeshBasicMaterial({
    color: 0xffffff,
    side,
    transparent: true,
    opacity,
    depthWrite,
    depthTest,
    fog,
    toneMapped: false,
  });

  mat.customProgramCacheKey = () => 'secudex-sdf-depth-occlusion-v1';
  mat.onBeforeCompile = (shader) => {
    shader.uniforms.uSceneDepthTexture = TEXT_DEPTH_UNIFORMS.uSceneDepthTexture;
    shader.uniforms.uSceneDepthActive = TEXT_DEPTH_UNIFORMS.uSceneDepthActive;
    shader.uniforms.uSceneScreenSize = TEXT_DEPTH_UNIFORMS.uSceneScreenSize;
    shader.uniforms.uSceneCameraNear = TEXT_DEPTH_UNIFORMS.uSceneCameraNear;
    shader.uniforms.uSceneCameraFar = TEXT_DEPTH_UNIFORMS.uSceneCameraFar;

    shader.fragmentShader = shader.fragmentShader
      .replace(
        'void main() {',
        `uniform sampler2D uSceneDepthTexture;
uniform float uSceneDepthActive;
uniform vec2 uSceneScreenSize;
uniform float uSceneCameraNear;
uniform float uSceneCameraFar;
float secudexLinearizeDepth(float d, float nearP, float farP) {
  float z = d * 2.0 - 1.0;
  return (2.0 * nearP * farP) / max(0.0001, farP + nearP - z * (farP - nearP));
}
void main() {
  if (uSceneDepthActive > 0.5) {
    vec2 sdxUv = gl_FragCoord.xy / max(uSceneScreenSize, vec2(1.0));
    float sdxSceneDepth = texture2D(uSceneDepthTexture, sdxUv).r;
    if (sdxSceneDepth < 0.99999) {
      float sdxDistScene = secudexLinearizeDepth(sdxSceneDepth, uSceneCameraNear, uSceneCameraFar);
      float sdxDistFrag = secudexLinearizeDepth(gl_FragCoord.z, uSceneCameraNear, uSceneCameraFar);
      if (sdxDistFrag > sdxDistScene + 0.045) discard;
    }
  }`
      );
  };

  return mat;
}

const _sharedFrontMat = createSdfBaseMaterial({ side: THREE.FrontSide });
const _sharedDoubleMat = createSdfBaseMaterial({ side: THREE.DoubleSide });

/**
 * Создаёт векторный SDF-текст на отдельном слое TEXT_LAYER (1).
 * Неон: сплошное чёткое ядро + отдельный SDF-ореол (outlineBlur <= 0.2 * fontSize, outlineOpacity <= 0.5).
 */
export function createSdfText({
  text = '',
  font = FONT_SANS,
  fontSize = 0.2,
  color = '#ffffff',
  anchorX = 'center',
  anchorY = 'middle',
  textAlign = 'center',
  lineHeight = 1.18,
  letterSpacing = 0,
  maxWidth = Infinity,
  overflowWrap = 'normal',
  whiteSpace = 'normal',
  curveRadius = 0,
  side = THREE.DoubleSide,
  opacity = 1,
  sdfGlyphSize = 64,
  neonColor = null,
  neonBlur = null,
  neonOpacity = 0.42,
  position = null,
  name = '',
  debugName = '',
  hideBelowMinPx = false,
  minCapCssPx = MIN_READABLE_CAP_CSS_PX,
  batched = false,
} = {}) {
  const mesh = new Text();
  if (name) mesh.name = name;
  mesh.layers.set(TEXT_LAYER);
  if (!batched) {
    mesh.material = side === THREE.FrontSide ? _sharedFrontMat : _sharedDoubleMat;
  }
  mesh.font = font;
  mesh.fontSize = fontSize;
  mesh.color = color;
  mesh.anchorX = anchorX;
  mesh.anchorY = anchorY;
  mesh.textAlign = textAlign;
  mesh.lineHeight = lineHeight;
  mesh.letterSpacing = letterSpacing;
  if (Number.isFinite(maxWidth)) mesh.maxWidth = maxWidth;
  mesh.overflowWrap = overflowWrap;
  mesh.whiteSpace = whiteSpace;
  if (curveRadius) mesh.curveRadius = curveRadius;
  mesh.sdfGlyphSize = sdfGlyphSize;
  mesh.fillOpacity = opacity;
  mesh.text = String(text);

  // Этап 5: неон — сплошное неразмытое ядро + отдельный SDF-ореол (радиус <= 0.2 высоты буквы, прозрачность <= 0.5)
  const clampedNeonOpacity = neonColor ? Math.min(0.5, Math.max(0, neonOpacity)) : 0;
  if (neonColor && clampedNeonOpacity > 0) {
    const maxBlur = fontSize * 0.2;
    const requestedBlur = Number.isFinite(neonBlur) ? neonBlur : fontSize * 0.16;
    mesh.outlineColor = neonColor;
    mesh.outlineWidth = 0;
    mesh.outlineBlur = Math.min(maxBlur, Math.max(0.004, requestedBlur));
    mesh.outlineOpacity = clampedNeonOpacity * opacity;
  }
  mesh.userData._baseNeonOpacity = clampedNeonOpacity;
  mesh.userData._baseOpacity = opacity;
  mesh.userData._userVisible = true;
  mesh.userData._minSizeAllowed = true;
  mesh.userData._hideBelowMinPx = Boolean(hideBelowMinPx);
  mesh.userData._minCapCssPx = minCapCssPx;
  mesh.userData._isSdfText = true;

  if (Array.isArray(position)) {
    mesh.position.set(position[0] || 0, position[1] || 0, position[2] || 0);
  }
  mesh.renderOrder = 2;

  const entry = { mesh, debugName: debugName || name || String(text).slice(0, 24) };
  _sdfRegistry.push(entry);
  if (hideBelowMinPx) {
    _minSizeEntries.push(entry);
  }

  if (CAN_SYNC_TROIKA && !batched) {
    mesh.sync();
  }
  return mesh;
}

/**
 * Группирует статичные/совместные SDF-надписи в один BatchedText (1-2 draw calls вместо N).
 */
export function createSdfBatch(members = [], { side = THREE.DoubleSide, name = 'SdfTextBatch' } = {}) {
  const batch = new BatchedText();
  batch.name = name;
  batch.layers.set(TEXT_LAYER);
  batch.material = side === THREE.FrontSide ? _sharedFrontMat : _sharedDoubleMat;
  batch.renderOrder = 2;
  batch.userData._isSdfBatch = true;
  for (let i = 0; i < members.length; i++) {
    const m = members[i];
    if (!m) continue;
    m.userData._batchParent = batch;
    batch.addText(m);
    if (CAN_SYNC_TROIKA) {
      m.sync();
    }
  }
  if (CAN_SYNC_TROIKA) {
    batch.sync();
  }
  return batch;
}

/**
 * Обновляет текст/цвет SDF-надписи без лишних sync() при неизменном значении.
 */
export function setSdfText(mesh, nextText, nextColor = null) {
  if (!mesh) return false;
  const str = String(nextText ?? '');
  let dirty = false;
  if (mesh.text !== str) {
    mesh.text = str;
    dirty = true;
  }
  if (nextColor !== null && nextColor !== undefined && mesh.color !== nextColor) {
    mesh.color = nextColor;
    dirty = true;
  }
  if (dirty && CAN_SYNC_TROIKA) {
    mesh.sync();
  }
  return dirty;
}

/**
 * Управляет прозрачностью SDF-текста (ядро + пропорциональный неоновый ореол).
 */
export function setSdfOpacity(mesh, opacity) {
  if (!mesh) return;
  const op = Math.min(1, Math.max(0, Number.isFinite(opacity) ? opacity : 0));
  mesh.userData._baseOpacity = op;
  mesh.fillOpacity = op;
  const baseNeon = mesh.userData._baseNeonOpacity || 0;
  if (baseNeon > 0) {
    mesh.outlineOpacity = baseNeon * op;
  }
  mesh.userData._userVisible = op > 0.01;
  mesh.visible = mesh.userData._userVisible && (mesh.userData._minSizeAllowed !== false);
}

const _tmpWPos = new THREE.Vector3();
const _tmpWScale = new THREE.Vector3();
const _tmpCamPos = new THREE.Vector3();

/**
 * Этап 3: скрывает второстепенные SDF-подписи (hideBelowMinPx: true), если их высота заглавной буквы
 * на текущей дистанции камеры опускается ниже порога (~10 CSS px).
 */
export function updateSdfMinSizeVisibility(camera, viewportHeightCss = 900) {
  if (!camera || _minSizeEntries.length === 0) return;
  camera.getWorldPosition(_tmpCamPos);
  const fov = camera.fov || 48;
  for (let i = 0; i < _minSizeEntries.length; i++) {
    const mesh = _minSizeEntries[i].mesh;
    if (!mesh) continue;
    if (!mesh.userData._userVisible) {
      mesh.visible = false;
      continue;
    }
    const batchParent = mesh.userData._batchParent;
    if (batchParent) {
      _tmpWPos.copy(mesh.position).applyMatrix4(batchParent.matrixWorld);
      batchParent.getWorldScale(_tmpWScale);
      _tmpWScale.multiply(mesh.scale);
    } else {
      mesh.getWorldPosition(_tmpWPos);
      mesh.getWorldScale(_tmpWScale);
    }
    const dist = Math.max(0.1, _tmpWPos.distanceTo(_tmpCamPos));
    const capCss = computeCapHeightCssPx({
      fontSizeWorld: (mesh.fontSize || 0.2) * Math.max(0.001, Math.abs(_tmpWScale.y)),
      distance: dist,
      fovDeg: fov,
      viewportHeightCss,
    });
    const hidden = shouldHideBelowMinCapHeight({
      capCssPx: capCss,
      minCapCssPx: mesh.userData._minCapCssPx ?? MIN_READABLE_CAP_CSS_PX,
    });
    mesh.userData._minSizeAllowed = !hidden;
    mesh.visible = !hidden;
  }
}

const PRELOAD_CHARS =
  'АБВГДЕЁЖЗИЙКЛМНОПРСТУФХЦЧШЩЪЫЬЭЮЯабвгдеёжзийклмнопрстуфхцчшщъыьэюя'
  + 'ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz'
  + '0123456789%№₽.,:;/+-×•·→←↩()[]—«»!? ';

/**
 * Предзагрузка локальных шрифтов (Inter Bold + JetBrains Mono Bold) для Troika SDF и Canvas2D до первого кадра.
 */
export function preloadSdfFonts({ timeoutMs = 3500 } = {}) {
  const jobs = [];

  if (CAN_SYNC_TROIKA) {
    const loadOne = (font) => new Promise((resolve) => {
      try {
        preloadFont({ font, characters: PRELOAD_CHARS, sdfGlyphSize: 64 }, () => resolve(true));
      } catch {
        resolve(false);
      }
    });
    jobs.push(loadOne(FONT_SANS), loadOne(FONT_MONO));
  }

  if (typeof document !== 'undefined' && document.fonts && typeof document.fonts.load === 'function') {
    jobs.push(
      document.fonts.load('700 32px "Inter"').catch(() => null),
      document.fonts.load('700 32px "JetBrains Mono"').catch(() => null),
      document.fonts.ready.catch(() => null)
    );
  }

  if (jobs.length === 0) return Promise.resolve();

  return new Promise((resolve) => {
    let settled = false;
    const finish = () => {
      if (settled) return;
      settled = true;
      resolve();
    };
    const timer = typeof setTimeout === 'function' ? setTimeout(finish, timeoutMs) : null;
    Promise.allSettled(jobs).then(() => {
      if (timer) clearTimeout(timer);
      finish();
    });
  });
}

/**
 * Дожидается завершения раскладки всех зарегистрированных SDF-надписей (для прогрева до первого кадра).
 */
export function syncAllSdfTexts({ timeoutMs = 2500 } = {}) {
  if (!CAN_SYNC_TROIKA || _sdfRegistry.length === 0) return Promise.resolve();
  return new Promise((resolve) => {
    let settled = false;
    const finish = () => {
      if (settled) return;
      settled = true;
      resolve();
    };
    const timer = typeof setTimeout === 'function' ? setTimeout(finish, timeoutMs) : null;
    const tasks = _sdfRegistry.map(({ mesh }) => new Promise((res) => {
      try {
        mesh.sync(() => res());
      } catch {
        res();
      }
    }));
    Promise.allSettled(tasks).then(() => {
      if (timer) clearTimeout(timer);
      finish();
    });
  });
}

export { Text, BatchedText };
