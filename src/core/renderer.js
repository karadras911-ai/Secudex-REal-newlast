import * as THREE from 'three';
import { OrbitControls } from 'three/addons/controls/OrbitControls.js';
import { RGBELoader } from 'three/addons/loaders/RGBELoader.js';
import { EffectComposer } from 'three/addons/postprocessing/EffectComposer.js';
import { RenderPass } from 'three/addons/postprocessing/RenderPass.js';
import { UnrealBloomPass } from 'three/addons/postprocessing/UnrealBloomPass.js';
import { ShaderPass } from 'three/addons/postprocessing/ShaderPass.js';
import { OutputPass } from 'three/addons/postprocessing/OutputPass.js';
import { CAMERA_LIMITS } from '../config/constants.js';
import { CinemaOpticsShader } from './shaders.js';
import { computeCinemaOptics } from '../stages/timelineMath.js';
import {
  INTEGRATED_GPU_BLOOM_SCALE,
  INTEGRATED_GPU_MAX_DPR,
  MIN_RENDER_DPR,
  QUALITY_PRESETS,
  QUALITY_PRESET_SPECS,
  resolveEffectivePixelRatio,
  resolveRenderDpr,
  resolveTextLayerDpr,
} from '../config/deviceProfile.js';
import { attachSmoothWheelZoom } from './cameraMotion.js';
import { SCENE_LAYER, TEXT_LAYER, setTextDepthState } from './sdfText.js';

const STUDIO_HDRI_URL = '/assets/hdri/studio_small_09_1k.hdr';

export function detectGpuInfo() {
  try {
    const c = document.createElement('canvas');
    const gl = c.getContext('webgl2') || c.getContext('webgl');
    if (!gl) return { isSoftwareGl: true, isIntegratedGpu: true, rendererName: '' };
    const ext = gl.getExtension('WEBGL_debug_renderer_info');
    const param = ext ? ext.UNMASKED_RENDERER_WEBGL : gl.RENDERER;
    const gpu = String(gl.getParameter(param) || '');
    gl.getExtension('WEBGL_lose_context')?.loseContext();
    const isSoftwareGl = /SwiftShader|llvmpipe|softpipe|Software|Basic Render|WARP/i.test(gpu);
    // Включает встроенную графику Intel/AMD/ARM и старые мобильные дискретные чипы ноутбуков (GeForce M/MX, Radeon HD/R-серии)
    const isIntegratedGpu = isSoftwareGl || /Intel|Radeon\(TM\)|Radeon\s*(HD|R[2-9]|Vega|5[0-5]\d|6\d\dM)|Mobility\s*Radeon|Vega\s*\d|GeForce\s*(GT\s*)?[2-9]\d\dM\b|GeForce\s*MX\d+|Quadro\s*[KMP]?\d+M\b|NVS\s*\d+|Mali|Adreno|PowerVR|Mesa|Apple\s*GPU|Generic\s*Renderer/i.test(gpu);
    return { isSoftwareGl, isIntegratedGpu, rendererName: gpu };
  } catch {
    return { isSoftwareGl: true, isIntegratedGpu: true, rendererName: '' };
  }
}

export function detectSoftwareGl() {
  return detectGpuInfo().isSoftwareGl;
}

function buildStudioSoftboxEnv(renderer) {
  const envScene = new THREE.Scene();
  envScene.background = new THREE.Color(0x060a16);

  // Аналитическая C1-гладкая косинусная маска софтбокса (256x256 DataTexture без ступенек Canvas-градиента):
  // даёт плавный спад яркости к краям = 0 с нулевой производной в центре и по периметру (без колец Маха и засветов на фасках).
  const maskSize = 256;
  const maskData = new Uint8Array(maskSize * maskSize * 4);
  const halfMask = (maskSize - 1) * 0.5;
  for (let y = 0; y < maskSize; y++) {
    const ny = (y - halfMask) / halfMask;
    for (let x = 0; x < maskSize; x++) {
      const nx = (x - halfMask) / halfMask;
      const r = Math.min(1, Math.hypot(nx, ny));
      const falloff = Math.pow(0.5 + 0.5 * Math.cos(Math.PI * r), 1.35);
      const p = (y * maskSize + x) * 4;
      maskData[p] = 255;
      maskData[p + 1] = 255;
      maskData[p + 2] = 255;
      maskData[p + 3] = Math.round(falloff * 255);
    }
  }
  const featherTex = new THREE.DataTexture(maskData, maskSize, maskSize, THREE.RGBAFormat);
  featherTex.minFilter = THREE.LinearFilter;
  featherTex.magFilter = THREE.LinearFilter;
  featherTex.needsUpdate = true;

  const disposables = [featherTex];
  const addPanel = (w, h, colorHex, intensity, pos, rot) => {
    const geo = new THREE.PlaneGeometry(w, h);
    const mat = new THREE.MeshBasicMaterial({
      color: new THREE.Color(colorHex).multiplyScalar(intensity),
      map: featherTex,
      transparent: true,
      blending: THREE.AdditiveBlending,
      depthWrite: false,
      side: THREE.DoubleSide,
    });
    const mesh = new THREE.Mesh(geo, mat);
    mesh.position.set(...pos);
    mesh.rotation.set(...rot);
    envScene.add(mesh);
    disposables.push(geo, mat);
  };

  const boxGeo = new THREE.BoxGeometry(36, 26, 36);
  const boxMat = new THREE.MeshBasicMaterial({ color: 0x0b1224, side: THREE.BackSide });
  envScene.add(new THREE.Mesh(boxGeo, boxMat));
  disposables.push(boxGeo, boxMat);

  // Сбалансированные студийные софтбоксы: глубокие насыщенные цветоотражения без выбеливания в ACES Filmic
  addPanel(24, 10.5, 0xe2e8f0, 1.56, [0, 12.6, 3.2], [Math.PI / 2, 0, 0]);
  addPanel(10.5, 20, 0x38bdf8, 1.62, [-14.8, 2.5, -2.5], [0, Math.PI / 2, 0]);
  addPanel(10.5, 19, 0x8b5cf6, 1.48, [14.8, 2.0, 1.5], [0, -Math.PI / 2, 0]);
  addPanel(19, 7.2, 0xdbeafe, 1.28, [2.5, 8.4, 14.8], [0, Math.PI, 0]);
  addPanel(16, 6.2, 0xcbd5e1, 1.08, [-6.0, -3.5, 13.2], [-0.25, Math.PI + 0.35, 0]);
  addPanel(28, 28, 0x16203c, 1.05, [0, -11.5, 0], [-Math.PI / 2, 0, 0]);

  const pmrem = new THREE.PMREMGenerator(renderer);
  const rt = pmrem.fromScene(envScene, 0.048);
  pmrem.dispose();
  disposables.forEach(d => d.dispose());
  return rt;
}

export function initSceneRenderer(container, deviceProfile, isSoftwareGl, isIntegratedGpu = false, options = {}) {
  // Колбэк авто-оптимизации: FPS добираем ТОЛЬКО сокращением частиц/полигонов (level 1..3), разрешение рендера не трогаем
  const onQualityStep = typeof options?.onQualityStep === 'function' ? options.onQualityStep : null;
  const isMobile = Boolean(deviceProfile?.isMobileLayout);
  const scene = new THREE.Scene();
  scene.background = new THREE.Color(0x030109);
  scene.fog = new THREE.FogExp2(0x030109, 0.0105);

  // Near-плоскость 0.35 (вместо 0.1) в 3.5 раза повышает точность Z-буфера на кубе, башнях и платформе (ноль z-fighting при зуме)
  const camera = new THREE.PerspectiveCamera(isMobile ? 56 : 48, window.innerWidth / Math.max(1, window.innerHeight), 0.35, 380);
  camera.position.set(0, -0.1, isMobile ? 22.8 : 17.6);

  // Стартовый пресет качества: по умолчанию medium (DPR <= 1.25), high (<= 1.5), low (<= 1.0, аварийно 0.85 без изменения CSS-размера)
  let activePreset = QUALITY_PRESET_SPECS[options?.initialPreset]
    ? options.initialPreset
    : QUALITY_PRESETS.MEDIUM;
  let activeEmergencyScale = false;

  const RENDER_DPR_CAP = isIntegratedGpu
    ? Math.min(deviceProfile?.maxDpr ?? INTEGRATED_GPU_MAX_DPR, INTEGRATED_GPU_MAX_DPR)
    : Math.min(deviceProfile?.maxDpr ?? 1.5, 1.5);
  const getTargetDpr = () => {
    const eff = resolveEffectivePixelRatio({
      devicePixelRatio: window.devicePixelRatio,
      preset: activePreset,
      isSoftwareGl,
      isIntegratedGpu,
      emergencyScale: activeEmergencyScale,
    });
    return activePreset === QUALITY_PRESETS.LOW ? eff : Math.min(eff, RENDER_DPR_CAP);
  };
  const getTextDpr = () => resolveTextLayerDpr({ devicePixelRatio: window.devicePixelRatio });
  let activeDpr = getTargetDpr();
  let textDpr = getTextDpr();

  // На встроенной графике, мобильных профилях, ноутбуках и программном GL сразу используем быстрый прямой WebGLRenderer
  // с аппаратным сглаживанием (antialias: true) — чёткость граней и текста сохраняется без лишних проходов композера.
  const isLaptopOrMobileTier = deviceProfile?.tier === 'laptop' || deviceProfile?.tier === 'mobile';
  const canCreateComposer = !isSoftwareGl && !isIntegratedGpu && !isLaptopOrMobileTier;
  let useComposer = canCreateComposer && Boolean(QUALITY_PRESET_SPECS[activePreset]?.allowComposer);
  const presetLabel = QUALITY_PRESET_SPECS[activePreset]?.label || 'Баланс (Medium)';
  const perfModeLabel = isSoftwareGl
    ? `Софт-GL • ${presetLabel}`
    : ((isIntegratedGpu || isLaptopOrMobileTier) ? `${deviceProfile?.label || 'Ноутбук'} • ${presetLabel}` : `${deviceProfile?.label || 'ПК'} • ${presetLabel}`);

  // Холст всегда работает в родном DPR экрана (потолок 3x) для чёткого векторного слоя текста;
  // тяжёлая 3D-сцена при activeDpr < textDpr рисуется в промежуточный буфер масштаба пресета.
  const renderer = new THREE.WebGLRenderer({
    antialias: true,
    powerPreference: 'high-performance',
  });
  renderer.shadowMap.enabled = false;
  renderer.outputColorSpace = THREE.SRGBColorSpace;
  renderer.toneMapping = THREE.ACESFilmicToneMapping;
  renderer.toneMappingExposure = 1.12;
  renderer.setPixelRatio(textDpr);
  renderer.setSize(window.innerWidth, window.innerHeight);
  if (container) {
    container.appendChild(renderer.domElement);
  }

  renderer.domElement.addEventListener('webglcontextlost', (e) => {
    e.preventDefault();
  }, false);

  const envMode = options?.envMode === 'softbox' ? 'softbox' : 'hdri';
  const onEnvSwap = typeof options?.onEnvSwap === 'function' ? options.onEnvSwap : null;
  let fallbackEnvRt = null;
  let hdriEnvRt = null;
  try {
    // Мгновенный процедурный fallback на первый кадр, чтобы сцена не была чёрной до загрузки 1K HDRI
    fallbackEnvRt = buildStudioSoftboxEnv(renderer);
    scene.environment = fallbackEnvRt.texture;
  } catch (err) {
    console.warn('PMREM environment fallback:', err);
  }

  // Асинхронная загрузка студийной 1K HDRI (Poly Haven studio_small_09_1k.hdr) строго через RGBELoader + PMREMGenerator:
  // назначается ТОЛЬКО в scene.environment (scene.background остаётся нетронутым космосом!).
  // При ?env=softbox остаётся процедурный софтбокс для воспроизводимого A/B-сравнения.
  if (typeof document !== 'undefined' && envMode !== 'softbox') {
    try {
      const rgbeLoader = new RGBELoader();
      rgbeLoader.load(
        STUDIO_HDRI_URL,
        (hdrTex) => {
          try {
            hdrTex.mapping = THREE.EquirectangularReflectionMapping;
            const pmrem = new THREE.PMREMGenerator(renderer);
            pmrem.compileEquirectangularShader();
            const nextRt = pmrem.fromEquirectangular(hdrTex);
            pmrem.dispose();
            hdrTex.dispose();
            const prevRt = hdriEnvRt || fallbackEnvRt;
            hdriEnvRt = nextRt;
            fallbackEnvRt = null;
            scene.environment = nextRt.texture;
            onEnvSwap?.('hdri');
            if (prevRt && prevRt !== nextRt) {
              prevRt.dispose?.();
            }
          } catch (envErr) {
            hdrTex.dispose?.();
            console.warn('HDRI PMREM generation fallback:', envErr);
          }
        },
        undefined,
        (loadErr) => {
          console.warn('Studio HDRI load fallback:', loadErr?.message || loadErr);
        }
      );
    } catch (err) {
      console.warn('RGBELoader init fallback:', err);
    }
  }

  const controls = new OrbitControls(camera, renderer.domElement);
  // Инерционное вращение: после отпускания мыши/пальца камера плавно «доезжает» с затуханием.
  // Включение damping по ходу кадра управляется в stageRunner (во время скриптовых пролётов инерция выключена).
  controls.enableDamping = false;
  controls.dampingFactor = 0.045;
  controls.rotateSpeed = 0.85;
  controls.minDistance = CAMERA_LIMITS.minDistance;
  controls.maxDistance = CAMERA_LIMITS.maxDistance;
  controls.minAzimuthAngle = CAMERA_LIMITS.minAzimuthAngle;
  controls.maxAzimuthAngle = CAMERA_LIMITS.maxAzimuthAngle;
  controls.minPolarAngle = CAMERA_LIMITS.minPolarAngle;
  controls.maxPolarAngle = CAMERA_LIMITS.maxPolarAngle;
  controls.target.set(0, 2.65, -0.3);
  controls.touches = { ONE: THREE.TOUCH.ROTATE, TWO: THREE.TOUCH.DOLLY_PAN };

  // Плавный инерционный зум колесом мыши (gsap.to); pinch-зум на тач-экранах остаётся штатным
  const wheelZoom = attachSmoothWheelZoom({ camera, controls, domElement: renderer.domElement });

  // Сбалансированное 6-точечное освещение (минимум нагрузки на фрагментный шейдер при сохранённом рельефе металла)
  const hemiLight = new THREE.HemisphereLight(0xa5b4fc, 0x0b1120, 1.18);
  const keyLight = new THREE.DirectionalLight(0xf8fafc, 2.45);
  keyLight.position.set(7.5, 13.5, 11.5);
  const rimLight = new THREE.DirectionalLight(0x38bdf8, 1.85);
  rimLight.position.set(-9, 5, -7);
  const bottomLight = new THREE.PointLight(0x6d28d9, 3.8, 24);
  bottomLight.position.set(0, -4.4, 5.2);
  const flagshipLight = new THREE.PointLight(0x38bdf8, 5.5, 28);
  flagshipLight.position.set(0, 10.6, -1.4);
  const scanLight = new THREE.PointLight(0x38bdf8, 0, 8.5, 1.8);
  scene.add(hemiLight, keyLight, rimLight, bottomLight, flagshipLight, scanLight);

  let composer = null;
  let bloomPass = null;
  let cinemaOpticsPass = null;
  let lastComposerDepthTex = null;
  const opticsState = { focus: 16.5, aperture: 0, bloomStrength: 0.14, chromaAmount: 0, anamorphicAmount: 0, preludeBoost: 0 };
  const sceneStats = { calls: 0, triangles: 0, dpr: activeDpr, textDpr, tierLabel: perfModeLabel, preset: activePreset };
  const bloomScale = isIntegratedGpu
    ? Math.min(deviceProfile?.bloomResolutionScale ?? INTEGRATED_GPU_BLOOM_SCALE, INTEGRATED_GPU_BLOOM_SCALE)
    : (deviceProfile?.bloomResolutionScale ?? 0.35);

  const depthTextureSupported =
    renderer.capabilities.isWebGL2 || Boolean(renderer.extensions?.get?.('WEBGL_depth_texture'));

  function createSceneDepthTexture(width, height) {
    if (!depthTextureSupported) return null;
    const dTex = new THREE.DepthTexture(Math.max(1, width), Math.max(1, height));
    dTex.format = THREE.DepthFormat;
    dTex.type = renderer.capabilities.isWebGL2 ? THREE.UnsignedIntType : THREE.UnsignedShortType;
    dTex.minFilter = THREE.NearestFilter;
    dTex.magFilter = THREE.NearestFilter;
    return dTex;
  }

  // Промежуточный буфер для масштабированной 3D-сцены (когда activeDpr < textDpr и без композера) + блит на экран
  let sceneRt = null;
  const blitScene = new THREE.Scene();
  const blitCamera = new THREE.OrthographicCamera(-1, 1, 1, -1, 0, 1);
  const blitMat = new THREE.MeshBasicMaterial({
    map: null,
    depthTest: false,
    depthWrite: false,
    toneMapped: true,
  });
  const blitQuad = new THREE.Mesh(new THREE.PlaneGeometry(2, 2), blitMat);
  blitQuad.frustumCulled = false;
  blitScene.add(blitQuad);

  function needsScaledSceneBuffer() {
    return !(composer && useComposer && !isSoftwareGl) && activeDpr < textDpr - 0.001;
  }

  function syncScaledSceneRt(w, h) {
    if (!needsScaledSceneBuffer()) {
      if (sceneRt) {
        sceneRt.depthTexture?.dispose?.();
        sceneRt.dispose();
        sceneRt = null;
        blitMat.map = null;
      }
      return null;
    }
    const rtW = Math.max(1, Math.floor(w * activeDpr));
    const rtH = Math.max(1, Math.floor(h * activeDpr));
    if (!sceneRt) {
      const rtSamples = (!isIntegratedGpu && !isSoftwareGl && renderer.capabilities.isWebGL2 && (deviceProfile?.msaaSamples ?? 0) > 0)
        ? Math.min(deviceProfile.msaaSamples, renderer.capabilities.maxSamples || 2)
        : 0;
      sceneRt = new THREE.WebGLRenderTarget(rtW, rtH, {
        type: renderer.capabilities.isWebGL2 ? THREE.HalfFloatType : THREE.UnsignedByteType,
        samples: rtSamples,
        minFilter: THREE.LinearFilter,
        magFilter: THREE.LinearFilter,
        generateMipmaps: false,
        depthBuffer: true,
        depthTexture: createSceneDepthTexture(rtW, rtH),
      });
      blitMat.map = sceneRt.texture;
      blitMat.needsUpdate = true;
    } else if (sceneRt.width !== rtW || sceneRt.height !== rtH) {
      sceneRt.setSize(rtW, rtH);
    }
    return sceneRt;
  }

  if (canCreateComposer) {
    try {
      const w = Math.max(1, window.innerWidth);
      const h = Math.max(1, window.innerHeight);
      const rawTierSamples = deviceProfile?.msaaSamples ?? 0;
      const tierSamples = isIntegratedGpu ? 0 : rawTierSamples;
      const maxSamples = (renderer.capabilities.isWebGL2 && tierSamples > 0)
        ? Math.min(tierSamples, renderer.capabilities.maxSamples || tierSamples)
        : 0;

      const rtW = Math.max(1, Math.floor(w * activeDpr));
      const rtH = Math.max(1, Math.floor(h * activeDpr));
      const rt = new THREE.WebGLRenderTarget(rtW, rtH, {
        type: THREE.HalfFloatType,
        samples: maxSamples,
        depthBuffer: true,
        depthTexture: createSceneDepthTexture(rtW, rtH),
      });
      composer = new EffectComposer(renderer, rt);
      if (composer.renderTarget2 && !composer.renderTarget2.depthTexture && depthTextureSupported) {
        composer.renderTarget2.depthTexture = createSceneDepthTexture(rtW, rtH);
      }
      composer.setPixelRatio(activeDpr);
      composer.setSize(w, h);

      const renderPass = new RenderPass(scene, camera);
      const origRenderPassRender = renderPass.render.bind(renderPass);
      renderPass.render = (ren, writeBuffer, readBuffer, deltaTime, maskActive) => {
        camera.layers.set(SCENE_LAYER);
        origRenderPassRender(ren, writeBuffer, readBuffer, deltaTime, maskActive);
        lastComposerDepthTex = readBuffer?.depthTexture || null;
      };
      composer.addPass(renderPass);

      const bloomW = Math.max(1, Math.floor(w * activeDpr * bloomScale));
      const bloomH = Math.max(1, Math.floor(h * activeDpr * bloomScale));
      bloomPass = new UnrealBloomPass(new THREE.Vector2(bloomW, bloomH), 0.11, 0.28, 1.68);
      composer.addPass(bloomPass);
      bloomPass.setSize(bloomW, bloomH);

      cinemaOpticsPass = new ShaderPass(CinemaOpticsShader);
      cinemaOpticsPass.uniforms.uGrain.value = deviceProfile?.cinemaGrain ?? 0;
      composer.addPass(cinemaOpticsPass);
      composer.addPass(new OutputPass());
    } catch (err) {
      console.warn('EffectComposer fallback to direct WebGLRenderer:', err);
      composer = null;
      bloomPass = null;
      cinemaOpticsPass = null;
      useComposer = false;
    }
  }

  const _drawBufSize = new THREE.Vector2();

  function renderTextLayerPass(sceneDepthTex) {
    const prevAutoClear = renderer.autoClear;
    const prevBg = scene.background;
    const prevFog = scene.fog;
    renderer.setRenderTarget(null);
    renderer.autoClear = false;
    if (sceneDepthTex) {
      // Основная сцена уже выведена в цветовой буфер (после блита RT или OutputPass);
      // сбрасываем только Z-буфер экрана, а перекрытие 3D-объектами выполняется по DepthTexture сцены.
      renderer.clearDepth();
      renderer.getDrawingBufferSize(_drawBufSize);
      setTextDepthState({
        active: true,
        depthTexture: sceneDepthTex,
        width: _drawBufSize.x,
        height: _drawBufSize.y,
        near: camera.near,
        far: camera.far,
      });
    } else {
      setTextDepthState({ active: false });
    }
    scene.background = null;
    scene.fog = null;
    camera.layers.set(TEXT_LAYER);
    renderer.render(scene, camera);
    scene.background = prevBg;
    scene.fog = prevFog;
    camera.layers.set(SCENE_LAYER);
    renderer.autoClear = prevAutoClear;
    setTextDepthState({ active: false });
  }

  // Применение пресета качества low / medium / high без перезагрузки текстур и без изменения CSS-размера холста
  function applyQualityPreset(nextPreset, { emergencyScale = false } = {}) {
    const spec = QUALITY_PRESET_SPECS[nextPreset];
    if (!spec) return false;
    activePreset = spec.id;
    activeEmergencyScale = spec.id === QUALITY_PRESETS.LOW ? Boolean(emergencyScale) : false;
    activeDpr = getTargetDpr();
    textDpr = getTextDpr();
    useComposer = Boolean(composer && canCreateComposer && spec.allowComposer && !isSoftwareGl && !isIntegratedGpu);
    if (cinemaOpticsPass) {
      cinemaOpticsPass.enabled = useComposer && spec.id === QUALITY_PRESETS.HIGH;
    }
    renderer.shadowMap.enabled = false;
    const w = Math.max(1, window.innerWidth);
    const h = Math.max(1, window.innerHeight);
    renderer.setPixelRatio(textDpr);
    renderer.setSize(w, h, false);
    if (composer && useComposer) {
      composer.setPixelRatio(activeDpr);
      composer.setSize(w, h);
      if (bloomPass) {
        const bloomW = Math.max(1, Math.floor(w * activeDpr * bloomScale));
        const bloomH = Math.max(1, Math.floor(h * activeDpr * bloomScale));
        bloomPass.setSize(bloomW, bloomH);
      }
    }
    syncScaledSceneRt(w, h);
    sceneStats.dpr = activeDpr;
    sceneStats.textDpr = textDpr;
    sceneStats.preset = activePreset;
    const scaleTag = activeEmergencyScale ? ` • ${Math.round(activeDpr * 100)}%` : '';
    sceneStats.tierLabel = isSoftwareGl
      ? `Софт-GL • ${spec.label}${scaleTag}`
      : `${deviceProfile?.label || 'ПК'} • ${spec.label}${scaleTag}`;
    onQualityStep?.(spec.particleStep);
    return true;
  }

  // Адаптивное управление производительностью (обратная совместимость + связь с гистерезисом)
  let qualityLevel = useComposer ? 0 : 2;

  function stepDownPerformance(measuredFps) {
    if (qualityLevel === 0 && measuredFps < 34) {
      qualityLevel = 1;
      applyQualityPreset(QUALITY_PRESETS.MEDIUM);
      return true;
    }
    if (qualityLevel <= 1 && measuredFps < 26) {
      qualityLevel = 2;
      applyQualityPreset(QUALITY_PRESETS.LOW);
      return true;
    }
    if (qualityLevel === 2 && measuredFps < 18) {
      qualityLevel = 3;
      applyQualityPreset(QUALITY_PRESETS.LOW, { emergencyScale: true });
      return true;
    }
    return false;
  }

  /** Усиление bloom/оптики на время заставки (0..1), без новых проходов композера. */
  function setPreludeBoost(v) {
    opticsState.preludeBoost = Number.isFinite(v) ? v : 0;
  }

  function updatePostProcessing(stage, warpActive, elapsedSec) {
    if (!composer || !useComposer) return;
    const camDist = camera.position.distanceTo(controls.target);
    computeCinemaOptics(stage, camDist, warpActive, opticsState, deviceProfile);
    if (bloomPass) {
      bloomPass.strength = opticsState.bloomStrength;
    }
    if (cinemaOpticsPass && cinemaOpticsPass.enabled) {
      cinemaOpticsPass.uniforms.uTime.value = elapsedSec;
      cinemaOpticsPass.uniforms.uChroma.value = opticsState.chromaAmount;
      cinemaOpticsPass.uniforms.uGrain.value = deviceProfile?.cinemaGrain ?? 0;
      cinemaOpticsPass.uniforms.uAnamorphic.value = opticsState.anamorphicAmount;
    }
  }

  function renderFrame(stage, warpActive, elapsedSec) {
    const prevAutoReset = renderer.info.autoReset;
    renderer.info.autoReset = false;
    renderer.info.reset();
    try {
      camera.layers.set(SCENE_LAYER);
      if (composer && useComposer && !isSoftwareGl) {
        updatePostProcessing(stage, warpActive, elapsedSec);
        composer.render();
        // После OutputPass рисуем слой текста напрямую в экран в родном DPR (без bloom, хроматики и ACES)
        renderTextLayerPass(lastComposerDepthTex);
      } else if (needsScaledSceneBuffer()) {
        const w = Math.max(1, window.innerWidth);
        const h = Math.max(1, window.innerHeight);
        const rt = syncScaledSceneRt(w, h);
        if (rt) {
          renderer.setRenderTarget(rt);
          renderer.clear(true, true, true);
          renderer.render(scene, camera);
          renderer.setRenderTarget(null);
          renderer.render(blitScene, blitCamera);
          renderTextLayerPass(rt.depthTexture || null);
        } else {
          renderer.setRenderTarget(null);
          renderer.render(scene, camera);
          renderTextLayerPass(null);
        }
      } else {
        // Масштаб сцены равен родному DPR: прямой путь без промежуточного буфера и с аппаратным MSAA/Z-буфером
        renderer.setRenderTarget(null);
        renderer.render(scene, camera);
        renderTextLayerPass(null);
      }
      sceneStats.calls = renderer.info.render.calls;
      sceneStats.triangles = renderer.info.render.triangles;
    } finally {
      renderer.info.autoReset = prevAutoReset;
    }
  }

  function onResize() {
    const w = Math.max(1, window.innerWidth);
    const h = Math.max(1, window.innerHeight);
    activeDpr = getTargetDpr();
    textDpr = getTextDpr();
    sceneStats.dpr = activeDpr;
    sceneStats.textDpr = textDpr;
    camera.aspect = w / h;
    camera.updateProjectionMatrix();
    renderer.setPixelRatio(textDpr);
    renderer.setSize(w, h);
    if (composer && useComposer) {
      composer.setPixelRatio(activeDpr);
      composer.setSize(w, h);
      if (bloomPass) {
        const bloomW = Math.max(1, Math.floor(w * activeDpr * bloomScale));
        const bloomH = Math.max(1, Math.floor(h * activeDpr * bloomScale));
        bloomPass.setSize(bloomW, bloomH);
      }
    }
    syncScaledSceneRt(w, h);
  }
  window.addEventListener('resize', onResize);

  return {
    scene,
    camera,
    renderer,
    controls,
    wheelZoom,
    composer,
    isUsingComposer: () => Boolean(composer && useComposer && !isSoftwareGl),
    sceneStats,
    lights: { hemiLight, keyLight, rimLight, bottomLight, flagshipLight, scanLight },
    updatePostProcessing,
    setPreludeBoost,
    renderFrame,
    stepDownPerformance,
    applyQualityPreset,
    getQualityPreset: () => ({ preset: activePreset, emergencyScale: activeEmergencyScale, dpr: activeDpr, textDpr }),
  };
}
