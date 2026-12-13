import * as THREE from 'three';
import { STAGES } from '../config/stages.js';
import { CONTRACT_PAGES } from '../config/contractData.js';
import { CUBE_HALF } from '../config/constants.js';
import {
  getNextUserAction, getSlideGroup, getStorageTelemetry, shouldShowHudOverlays,
  clampPanelOffset, stepDissolveProgress, easeDissolve, getDissolveParticleCount, getCrispCanvasWidth,
} from '../stages/timelineMath.js';
import { configureUiTextTexture } from '../core/textures.js';
import { createPanelDissolve, DISSOLVE_COMMON_GLSL } from './panelDissolve.js';
import { createProjectionSourceButton } from './projectionSourceButton.js';
import { tweenTo, killTween } from '../core/cameraMotion.js';
import { prepareGeometry, mergePreparedGeometries, createChamferedBoxGeometry, createChamferedPlaneGeometry, seg } from '../core/geometryMerge.js';

/**
 * Стандартный сменный 3D-модуль голо-проектора.
 * Может быть полностью заменён любым Object3D или фабрикой через rig.setProjectorModule(...).
 */
export function createDefaultHoloProjectorModule({ armorMat, chromeMat, glowMat, ringMat }) {
  const mod = new THREE.Group();
  mod.name = 'SecudexHoloProjectorModule';

  const armorParts = [];
  const chromeParts = [];
  const glowParts = [];
  const _m = new THREE.Matrix4();
  const _q = new THREE.Quaternion();
  const _e = new THREE.Euler();
  const _p = new THREE.Vector3();
  const _s = new THREE.Vector3(1, 1, 1);

  const bodyGeo = createChamferedBoxGeometry(0.92, 0.24, 0.66, { corner: 0.14, edge: 0.03 });
  armorParts.push(prepareGeometry(bodyGeo, _m.makeTranslation(0, 0.12, 0), 0x16223d));
  bodyGeo.dispose();

  const turretGeo = new THREE.CylinderGeometry(0.24, 0.30, 0.12, seg(16));
  chromeParts.push(prepareGeometry(turretGeo, _m.makeTranslation(0, 0.28, -0.02)));
  turretGeo.dispose();

  const finGeo = createChamferedBoxGeometry(0.10, 0.14, 0.06, { corner: 0.015, edge: 0.008 });
  for (const side of [-1, 1]) {
    for (let i = -1; i <= 1; i++) {
      _p.set(side * 0.49, 0.13, i * 0.14);
      _q.identity();
      _m.compose(_p, _q, _s);
      chromeParts.push(prepareGeometry(finGeo, _m));
    }
  }
  finGeo.dispose();

  const mainLensGeo = new THREE.CylinderGeometry(0.15, 0.18, 0.06, seg(20));
  glowParts.push(prepareGeometry(mainLensGeo, _m.makeTranslation(0, 0.35, -0.02)));
  mainLensGeo.dispose();

  const subLensGeo = new THREE.CylinderGeometry(0.055, 0.07, 0.05, seg(12));
  for (const sx of [-0.30, 0.30]) {
    _p.set(sx, 0.25, 0.05);
    _e.set(0.18, 0, -sx * 0.45);
    _q.setFromEuler(_e);
    _m.compose(_p, _q, _s);
    glowParts.push(prepareGeometry(subLensGeo, _m));
  }
  subLensGeo.dispose();

  mod.add(
    new THREE.Mesh(mergePreparedGeometries(armorParts), armorMat),
    new THREE.Mesh(mergePreparedGeometries(chromeParts), chromeMat),
    new THREE.Mesh(mergePreparedGeometries(glowParts), glowMat)
  );

  const focusRing = new THREE.Mesh(new THREE.TorusGeometry(0.22, 0.014, 8, seg(32)), ringMat);
  focusRing.rotation.x = Math.PI / 2;
  focusRing.position.set(0, 0.355, -0.02);
  mod.add(focusRing);

  const emitterTip = new THREE.Object3D();
  emitterTip.name = 'emitterTip';
  emitterTip.position.set(0, 0.38, -0.02);
  mod.add(emitterTip);

  mod.userData.emitterTip = emitterTip;
  mod.userData.updateModule = (dt, deployVal) => {
    focusRing.rotation.z += dt * (0.45 + deployVal * 1.4);
    focusRing.scale.setScalar(0.92 + deployVal * 0.14);
  };
  return mod;
}

export function createRoboMenuRig({
  scene,
  camera,
  domElement,
  controls = null,
  deviceProfile = null,
  maxAnisotropy,
  isMobile,
  metalTex,
  metalNormalTex,
  state,
  voicePlayer,
  onEnterStage,
  onTogglePause,
  onToggleAudioDrawer,
  onToggleMute,
  sfx,
}) {
  const platformY = 0.1 - CUBE_HALF - 0.56;
  const root = new THREE.Group();
  root.position.set(0, platformY, 5.10);
  scene.add(root);

  const armorMat = new THREE.MeshStandardMaterial({
    color: 0xffffff,
    vertexColors: true,
    roughness: 0.44,
    metalness: 0.80,
    normalMap: metalNormalTex || null,
    normalScale: metalNormalTex ? new THREE.Vector2(0.50, 0.50) : undefined,
    roughnessMap: metalTex || null,
    envMapIntensity: 1.38,
  });
  const chromeMat = new THREE.MeshStandardMaterial({
    color: 0xd0e2f7,
    roughness: 0.28,
    metalness: 0.90,
    normalMap: metalNormalTex || null,
    normalScale: metalNormalTex ? new THREE.Vector2(0.35, 0.35) : undefined,
    roughnessMap: metalTex || null,
    envMapIntensity: 1.45,
  });
  const glowMat = new THREE.MeshStandardMaterial({
    color: 0x38bdf8,
    emissive: 0x0ea5e9,
    emissiveIntensity: 1.18,
    roughness: 0.40,
    metalness: 0.16,
    envMapIntensity: 0.42,
  });
  const ringMat = new THREE.MeshStandardMaterial({
    color: 0xbae6fd,
    emissive: 0x38bdf8,
    emissiveIntensity: 1.12,
    roughness: 0.32,
    metalness: 0.65,
    envMapIntensity: 0.75,
  });

  // Монументальное консольное ответвление-причал от переднего фундамента платформы (слито в 3 меша)
  const armArmorParts = [];
  const armChromeParts = [];
  const armGlowParts = [];
  const _m = new THREE.Matrix4();

  const dockCollarGeo = createChamferedBoxGeometry(2.15, 0.40, 0.56, { corner: 0.12, edge: 0.04 });
  armArmorParts.push(prepareGeometry(dockCollarGeo, _m.makeTranslation(0, -0.02, -0.32), 0x131d36));
  dockCollarGeo.dispose();

  const boomGeo = createChamferedBoxGeometry(0.28, 0.24, 1.72, { corner: 0.05, edge: 0.025 });
  const boomRailGeo = createChamferedBoxGeometry(0.10, 0.065, 1.62, { corner: 0.02, edge: 0.012 });
  for (const sx of [-0.56, 0.56]) {
    armArmorParts.push(prepareGeometry(boomGeo, _m.makeTranslation(sx, -0.04, 0.44), 0x182542));
    armChromeParts.push(prepareGeometry(boomRailGeo, _m.makeTranslation(sx, 0.10, 0.44)));
  }
  boomGeo.dispose();
  boomRailGeo.dispose();

  const spineGeo = createChamferedBoxGeometry(0.44, 0.18, 1.56, { corner: 0.06, edge: 0.024 });
  armArmorParts.push(prepareGeometry(spineGeo, _m.makeTranslation(0, -0.06, 0.42), 0x0f182c));
  spineGeo.dispose();

  const fiberGeo = new THREE.BoxGeometry(0.08, 0.03, 1.44);
  armGlowParts.push(prepareGeometry(fiberGeo, _m.makeTranslation(0, 0.04, 0.42)));
  fiberGeo.dispose();

  const podKeelGeo = createChamferedBoxGeometry(1.74, 0.20, 1.18, { corner: 0.22, edge: 0.036 });
  armArmorParts.push(prepareGeometry(podKeelGeo, _m.makeTranslation(0, -0.22, 1.44), 0x0d1527));
  podKeelGeo.dispose();

  const podBaseGeo = createChamferedBoxGeometry(2.04, 0.34, 1.44, { corner: 0.28, edge: 0.048 });
  armArmorParts.push(prepareGeometry(podBaseGeo, _m.makeTranslation(0, -0.02, 1.44), 0x16223d));
  podBaseGeo.dispose();

  const podTrimGeo = createChamferedBoxGeometry(1.74, 0.10, 1.18, { corner: 0.24, edge: 0.024 });
  armChromeParts.push(prepareGeometry(podTrimGeo, _m.makeTranslation(0, 0.16, 1.44)));
  podTrimGeo.dispose();

  const socketRingGeo = new THREE.CylinderGeometry(0.50, 0.60, 0.085, 8);
  armChromeParts.push(prepareGeometry(socketRingGeo, _m.makeTranslation(0, 0.22, 1.44)));
  socketRingGeo.dispose();

  const socketGlowGeo = new THREE.TorusGeometry(0.47, 0.018, 8, seg(32));
  socketGlowGeo.rotateX(Math.PI / 2);
  armGlowParts.push(prepareGeometry(socketGlowGeo, _m.makeTranslation(0, 0.255, 1.44)));
  socketGlowGeo.dispose();

  const branchGroup = new THREE.Group();
  branchGroup.add(
    new THREE.Mesh(mergePreparedGeometries(armArmorParts), armorMat),
    new THREE.Mesh(mergePreparedGeometries(armChromeParts), chromeMat),
    new THREE.Mesh(mergePreparedGeometries(armGlowParts), glowMat)
  );
  root.add(branchGroup);

  // Стандартизированный сменный слот для проецирующего 3D-объекта
  const emitterMount = new THREE.Group();
  emitterMount.name = 'ProjectorEmitterMount';
  emitterMount.position.set(0, 0.24, 1.44);
  root.add(emitterMount);

  let activeProjectorModule = null;
  function setProjectorModule(moduleOrFactory) {
    if (activeProjectorModule) emitterMount.remove(activeProjectorModule);
    const nextMod = typeof moduleOrFactory === 'function'
      ? moduleOrFactory({ armorMat, chromeMat, glowMat, ringMat })
      : moduleOrFactory;
    if (nextMod) {
      activeProjectorModule = nextMod;
      emitterMount.add(nextMod);
    }
    return activeProjectorModule;
  }
  setProjectorModule(createDefaultHoloProjectorModule);

  const holoAnchor = new THREE.Group();
  holoAnchor.position.set(0, 0.62, 1.44);
  root.add(holoAnchor);

  const panelW = isMobile ? 5.15 : 5.75;
  const panelH = isMobile ? 1.52 : 1.56;

  const coneShaderMat = new THREE.ShaderMaterial({
    uniforms: {
      uTime: { value: 0 },
      uDeploy: { value: 1 },
      uColor: { value: new THREE.Color(0x38bdf8) },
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
      uniform float uDeploy;
      uniform vec3 uColor;
      varying vec2 vUv;
      void main() {
        float beamH = smoothstep(0.0, 0.12, vUv.y) * smoothstep(1.0, 0.08, vUv.y);
        float edgeX = smoothstep(0.0, 0.18, vUv.x) * smoothstep(1.0, 0.82, vUv.x);
        float scan = 0.72 + 0.28 * sin(vUv.y * 34.0 - uTime * 5.2);
        float rays = 0.75 + 0.25 * sin(vUv.x * 28.0);
        float alpha = beamH * edgeX * scan * rays * 0.24 * uDeploy;
        if (alpha < 0.005) discard;
        gl_FragColor = vec4(uColor * (1.1 + (1.0 - vUv.y) * 0.4), alpha);
      }
    `,
    transparent: true,
    blending: THREE.AdditiveBlending,
    depthWrite: false,
    side: THREE.DoubleSide,
    fog: false,
  });

  const coneGeo = new THREE.BufferGeometry();
  coneGeo.setAttribute('position', new THREE.BufferAttribute(new Float32Array([
    -0.22, 0.0, 0.0,
    0.22, 0.0, 0.0,
    panelW * 0.47, 0.44, 0.12,
    -panelW * 0.47, 0.44, 0.12,
  ]), 3));
  coneGeo.setAttribute('uv', new THREE.BufferAttribute(new Float32Array([0, 0, 1, 0, 1, 1, 0, 1]), 2));
  coneGeo.setIndex([0, 1, 2, 0, 2, 3]);
  holoAnchor.add(new THREE.Mesh(coneGeo, coneShaderMat));

  const panelPivot = new THREE.Group();
  panelPivot.position.set(0, 1.18, 0.28);
  panelPivot.rotation.x = -0.34;
  holoAnchor.add(panelPivot);

  const BUTTON_DEFS = [
    { id: 'primary', x: 0.03, y: 0.22, w: 0.38, h: 0.34, kind: 'primary' },
    { id: 'pause',   x: 0.43, y: 0.22, w: 0.19, h: 0.34, kind: 'secondary' },
    { id: 'audio',   x: 0.64, y: 0.22, w: 0.19, h: 0.34, kind: 'secondary' },
    { id: 'reset',   x: 0.85, y: 0.22, w: 0.12, h: 0.34, kind: 'danger' },
    { id: 'slide-0', x: 0.03, y: 0.62, w: 0.22, h: 0.29, kind: 'tab', slideIdx: 0, label: '1. ОБЗОР' },
    { id: 'slide-1', x: 0.27, y: 0.62, w: 0.22, h: 0.29, kind: 'tab', slideIdx: 1, label: '2. СКАН' },
    { id: 'slide-2', x: 0.51, y: 0.62, w: 0.22, h: 0.29, kind: 'tab', slideIdx: 2, label: '3. ПЕРЕДАЧА' },
    { id: 'slide-3', x: 0.75, y: 0.62, w: 0.22, h: 0.29, kind: 'tab', slideIdx: 3, label: '4. ВЕРДИКТ' },
    // Кнопка «×» в шапке: панель рассеивается песком; вернуть её можно кнопкой «ПРОЕКЦИЯ» на корпусе излучателя
    { id: 'close', x: 0.925, y: 0.045, w: 0.05, h: 0.14, kind: 'close' },
  ];

  // Логическая сетка рисования 1536x420, а реальный canvas крупнее (≥2048 px по ширине):
  // текст рисуется в физических пикселях экрана и остаётся чётким при любом зуме и DPR (без роста draw calls).
  const canvasW = 1536;
  const canvasH = 420;
  const _fovRad = THREE.MathUtils.degToRad(camera.fov || 48);
  const _estDist = isMobile ? 21.8 : 16.6;
  const _estCssW = (panelW / (2 * _estDist * Math.tan(_fovRad / 2))) * Math.max(1, window.innerHeight);
  const _isLightProfile = deviceProfile?.tier === 'mobile' || deviceProfile?.tier === 'laptop';
  const texW = getCrispCanvasWidth(_estCssW, Math.min(window.devicePixelRatio || 1, 2), _isLightProfile ? 1536 : 2048, _isLightProfile ? 1792 : 2560);
  const texScale = texW / canvasW;
  const texH = Math.round(canvasH * texScale);
  const panelCanvas = document.createElement('canvas');
  panelCanvas.width = texW;
  panelCanvas.height = texH;
  const pCtx = panelCanvas.getContext('2d');
  const panelTex = new THREE.CanvasTexture(panelCanvas);
  // Динамическая панель перерисовывается на переходах стадий, при наведении и кликах — отключаем mipmap-перегенерацию на GPU,
  // чтобы убрать 100–300 мс фризы на встроенной графике Intel UHD.
  configureUiTextTexture(panelTex, maxAnisotropy, true);

  const panelBackMat = new THREE.ShaderMaterial({
    uniforms: {
      uMap: { value: panelTex },
      uTime: { value: 0 },
      uOpacity: { value: 0.96 },
      uDissolve: { value: 0 },
    },
    vertexShader: `
      varying vec2 vUv;
      void main() {
        vUv = uv;
        gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
      }
    `,
    fragmentShader: `
      ${DISSOLVE_COMMON_GLSL}
      uniform sampler2D uMap;
      uniform float uTime;
      uniform float uOpacity;
      uniform float uDissolve;
      varying vec2 vUv;
      void main() {
        vec4 tex = texture2D(uMap, vUv);
        // Линии развёртки убраны: они делали мелкий текст мыльным. Остался лишь мягкий световой проход.
        float sw = (vUv.x - fract(uTime * 0.14)) * 11.0;
        float sweep = exp(-sw * sw) * 0.10;
        vec3 col = tex.rgb + vec3(0.22, 0.76, 0.98) * sweep * tex.a;
        float a = tex.a * uOpacity;
        // Растворение песком: зерно слева направо, на фронте — раскалённая кромка
        float l = (dissolveWave(uDissolve) - dissolveOrder(vUv)) / 0.38;
        if (l > 0.0) discard;
        float edge = smoothstep(-0.12, 0.0, l);
        col += vec3(0.45, 0.85, 1.0) * edge * 1.4;
        if (a < 0.01) discard;
        gl_FragColor = vec4(col, a);
      }
    `,
    transparent: true,
    depthWrite: false,
    side: THREE.DoubleSide,
    fog: false,
    toneMapped: false,
  });

  // Сама панель — поверхность для перетаскивания (кнопки лежат чуть ближе к камере и ловят клик первыми)
  const panelMesh = new THREE.Mesh(createChamferedPlaneGeometry(panelW, panelH, 0.14), panelBackMat);
  panelMesh.userData.roboButtonId = 'panel-drag';
  panelPivot.add(panelMesh);

  // Интерактивные 3D-кэпы с физическим ходом по Z при наведении и клике
  const buttonEntries = [];
  const capHighlightMatBase = new THREE.MeshBasicMaterial({
    color: 0x38bdf8, transparent: true, opacity: 0.0, blending: THREE.AdditiveBlending,
    depthWrite: false, side: THREE.DoubleSide, fog: false, toneMapped: false,
  });

  BUTTON_DEFS.forEach((def) => {
    const bw = def.w * panelW;
    const bh = def.h * panelH;
    const cx = (def.x + def.w * 0.5 - 0.5) * panelW;
    const cy = (0.5 - (def.y + def.h * 0.5)) * panelH;

    const capGroup = new THREE.Group();
    capGroup.position.set(cx, cy, 0.032);

    const capGeo = createChamferedPlaneGeometry(bw, bh, 0.055);
    const capMat = capHighlightMatBase.clone();
    const capMesh = new THREE.Mesh(capGeo, capMat);
    capMesh.userData.roboButtonId = def.id;

    const rimMat = new THREE.LineBasicMaterial({
      color: def.kind === 'primary' ? 0x7dd3fc : (def.kind === 'danger' ? 0xfda4af : 0x38bdf8),
      transparent: true, opacity: 0.65, blending: THREE.AdditiveBlending, depthWrite: false, fog: false,
    });
    const rimMesh = new THREE.LineSegments(new THREE.EdgesGeometry(capGeo, 24), rimMat);
    rimMesh.position.z = 0.008;

    capGroup.add(capMesh, rimMesh);
    panelPivot.add(capGroup);
    buttonEntries.push({
      def, capGroup, capMesh, capMat, rimMat,
      hoverAmount: 0, pressAmount: 0,
      hoverTarget: 0, pressTarget: 0, hoverTween: null, pressTween: null,
    });
  });

  // Частицы-«песок» для растворения панели: геометрия создаётся один раз, в кадре меняется только uniform
  const dissolve = createPanelDissolve({
    panelW, panelH, panelTex, count: getDissolveParticleCount(deviceProfile),
  });
  panelPivot.add(dissolve.points);

  // Боковая зелёная голографическая секция микрофона (пристыковывается справа к панели после первого нажатия микрофона у помощника)
  const micDockW = isMobile ? 0.94 : 1.04;
  const micDockH = panelH * 0.88;
  const micDockLocalX = panelW * 0.5 + micDockW * 0.5 + 0.14;
  const micDockGroup = new THREE.Group();
  micDockGroup.name = 'AssistantMicSideDock';
  micDockGroup.position.set(micDockLocalX, 0, 0.014);
  micDockGroup.visible = false;
  panelPivot.add(micDockGroup);

  const micDockCanvasW = 360;
  const micDockCanvasH = 460;
  const micDockCanvas = document.createElement('canvas');
  micDockCanvas.width = micDockCanvasW;
  micDockCanvas.height = micDockCanvasH;
  const micDockCtx = micDockCanvas.getContext('2d');
  const micDockTex = new THREE.CanvasTexture(micDockCanvas);
  configureUiTextTexture(micDockTex, maxAnisotropy, true);

  const micDockGeo = createChamferedPlaneGeometry(micDockW, micDockH, 0.085);
  const micDockMat = new THREE.MeshBasicMaterial({
    map: micDockTex,
    transparent: true,
    opacity: 0,
    side: THREE.DoubleSide,
    depthWrite: false,
    fog: false,
    toneMapped: false,
  });
  const micDockMesh = new THREE.Mesh(micDockGeo, micDockMat);
  micDockMesh.userData.roboButtonId = 'assistant-mic-dock';

  const micDockHoverMat = new THREE.MeshBasicMaterial({
    color: 0x34d399,
    transparent: true,
    opacity: 0,
    blending: THREE.AdditiveBlending,
    depthWrite: false,
    side: THREE.DoubleSide,
    fog: false,
    toneMapped: false,
  });
  const micDockHoverMesh = new THREE.Mesh(micDockGeo, micDockHoverMat);
  micDockHoverMesh.position.z = 0.012;

  const micDockRimMat = new THREE.LineBasicMaterial({
    color: 0x34d399,
    transparent: true,
    opacity: 0,
    blending: THREE.AdditiveBlending,
    depthWrite: false,
    fog: false,
  });
  const micDockRim = new THREE.LineSegments(new THREE.EdgesGeometry(micDockGeo, 15), micDockRimMat);
  micDockRim.position.z = 0.016;

  // Два зелёных энергетических стыковочных мостика к правому краю основной панели
  const micBridgeGeo = new THREE.BufferGeometry();
  const bxL = -micDockW * 0.5 - 0.14;
  const bxR = -micDockW * 0.5 + 0.01;
  micBridgeGeo.setAttribute('position', new THREE.BufferAttribute(new Float32Array([
    bxL,  0.24, 0,  bxR,  0.24, 0,  bxR,  0.28, 0,  bxL,  0.28, 0,
    bxL, -0.28, 0,  bxR, -0.28, 0,  bxR, -0.24, 0,  bxL, -0.24, 0,
  ]), 3));
  micBridgeGeo.setIndex([0, 1, 2, 0, 2, 3, 4, 5, 6, 4, 6, 7]);
  const micBridgeMat = new THREE.MeshBasicMaterial({
    color: 0x34d399,
    transparent: true,
    opacity: 0,
    blending: THREE.AdditiveBlending,
    depthWrite: false,
    side: THREE.DoubleSide,
    fog: false,
    toneMapped: false,
  });
  micDockGroup.add(micDockMesh, micDockHoverMesh, micDockRim, new THREE.Mesh(micBridgeGeo, micBridgeMat));

  let micDockDocked = false;
  let micDockActive = false;
  let micDockReveal = 0;
  let micDockFlash = 0;
  let lastMicDockKey = '';
  let assistantMicHandler = null;

  function redrawMicDockCanvas(force = false) {
    const isHov = hoveredId === 'assistant-mic-dock';
    const isPrs = pressedId === 'assistant-mic-dock';
    const key = `${micDockActive ? 1 : 0}|${isHov ? 1 : 0}|${isPrs ? 1 : 0}`;
    if (!force && key === lastMicDockKey) return;
    lastMicDockKey = key;

    const c = micDockCtx;
    const w = micDockCanvasW;
    const h = micDockCanvasH;
    c.save();
    c.clearRect(0, 0, w, h);

    // Зелёная технологичная стеклянная плита с фасками
    const bg = c.createLinearGradient(0, 0, w, h);
    if (micDockActive) {
      bg.addColorStop(0, isHov ? 'rgba(6, 95, 70, 0.96)' : 'rgba(6, 78, 59, 0.94)');
      bg.addColorStop(1, isHov ? 'rgba(16, 185, 129, 0.72)' : 'rgba(4, 47, 46, 0.95)');
    } else {
      bg.addColorStop(0, isHov ? 'rgba(6, 78, 59, 0.94)' : 'rgba(5, 38, 30, 0.92)');
      bg.addColorStop(1, isHov ? 'rgba(6, 95, 70, 0.90)' : 'rgba(4, 24, 22, 0.94)');
    }
    traceChamfer(c, 10, 10, w - 20, h - 20, 28);
    c.fillStyle = bg;
    c.fill();
    c.lineWidth = micDockActive || isHov ? 6 : 4;
    c.strokeStyle = micDockActive ? '#6ee7b7' : (isHov ? '#34d399' : 'rgba(16, 185, 129, 0.85)');
    c.stroke();

    // Внутренний контур
    traceChamfer(c, 22, 22, w - 44, h - 44, 20);
    c.lineWidth = 1.6;
    c.strokeStyle = 'rgba(110, 231, 183, 0.32)';
    c.stroke();

    // Верхний индикатор состояния
    c.beginPath();
    c.arc(w * 0.5, 56, 9, 0, Math.PI * 2);
    c.fillStyle = micDockActive ? '#a7f3d0' : '#10b981';
    c.fill();

    // Зелёный медальон с иконкой микрофона
    const cx = w * 0.5;
    const cy = 200;
    c.save();
    c.translate(cx, cy);
    const halo = c.createRadialGradient(0, 0, 16, 0, 0, 104);
    halo.addColorStop(0, micDockActive ? 'rgba(52, 211, 153, 0.58)' : 'rgba(16, 185, 129, 0.38)');
    halo.addColorStop(1, 'rgba(16, 185, 129, 0)');
    c.fillStyle = halo;
    c.beginPath();
    c.arc(0, 0, 104, 0, Math.PI * 2);
    c.fill();

    c.strokeStyle = micDockActive ? '#a7f3d0' : '#34d399';
    c.lineWidth = 5;
    c.setLineDash([28, 12]);
    c.beginPath();
    c.arc(0, 0, 82, 0, Math.PI * 2);
    c.stroke();
    c.setLineDash([]);

    c.fillStyle = micDockActive ? 'rgba(16, 185, 129, 0.34)' : 'rgba(4, 47, 46, 0.92)';
    c.beginPath();
    c.arc(0, 0, 66, 0, Math.PI * 2);
    c.fill();
    c.lineWidth = 3.5;
    c.strokeStyle = '#6ee7b7';
    c.stroke();

    // Иконка микрофона
    const iconCol = micDockActive ? '#ecfdf5' : '#a7f3d0';
    c.fillStyle = iconCol;
    c.beginPath();
    if (typeof c.roundRect === 'function') c.roundRect(-18, -40, 36, 50, 18);
    else traceChamfer(c, -18, -40, 36, 50, 14);
    c.fill();

    c.strokeStyle = '#064e3b';
    c.lineWidth = 3;
    for (let gy = -24; gy <= -4; gy += 10) {
      c.beginPath();
      c.moveTo(-11, gy);
      c.lineTo(11, gy);
      c.stroke();
    }

    c.strokeStyle = iconCol;
    c.lineWidth = 6.5;
    c.lineCap = 'round';
    c.beginPath();
    c.arc(0, -4, 31, 0.12 * Math.PI, 0.88 * Math.PI);
    c.stroke();
    c.beginPath();
    c.moveTo(0, 27);
    c.lineTo(0, 44);
    c.moveTo(-20, 44);
    c.lineTo(20, 44);
    c.stroke();

    // Дуги звуковой волны при активном микрофоне
    if (micDockActive) {
      c.strokeStyle = '#6ee7b7';
      c.lineWidth = 4;
      [-1, 1].forEach((side) => {
        c.beginPath();
        c.arc(side * 40, -6, 18, side > 0 ? -0.6 : Math.PI - 0.6, side > 0 ? 0.6 : Math.PI + 0.6);
        c.stroke();
      });
    }
    c.restore();

    // Подписи
    c.textAlign = 'center';
    c.textBaseline = 'middle';
    c.fillStyle = '#ecfdf5';
    c.font = '900 34px "Segoe UI", "Inter", system-ui, sans-serif';
    c.fillText('МИКРОФОН', cx, 344);

    c.fillStyle = micDockActive ? '#6ee7b7' : '#34d399';
    c.font = '800 24px "JetBrains Mono", "Consolas", monospace';
    c.fillText(micDockActive ? 'АКТИВЕН' : 'ГОЛОС ИИ', cx, 396);

    c.restore();
    micDockTex.needsUpdate = true;
  }

  // Кнопка «ПРОЕКЦИЯ» (источник проекции) на корпусе излучателя: включает/возвращает панель
  const sourceBtn = createProjectionSourceButton({ chromeMat, maxAnisotropy });
  root.add(sourceBtn.group);
  const deployBtnMesh = sourceBtn.pickMesh;
  const SOURCE_BTN_BASE_Y = sourceBtn.group.position.y;
  const SOURCE_BTN_BASE_Z = sourceBtn.group.position.z;

  let isDeployed = true;
  let dissolveP = 0; // 0 — панель цела, 1 — рассеяна
  const panelOffset = { x: 0, y: 0 }; // смещение панели пользователем (локально в root)
  const PANEL_BOUNDS = isMobile
    ? { minX: -1.2, maxX: 1.2, minY: -0.6, maxY: 3.2 }
    : { minX: -4.2, maxX: 4.2, minY: -0.6, maxY: 4.0 };
  function isPolarHiddenStage(stage) {
    return (
      stage === STAGES.LOGO_PRELUDE ||
      stage === STAGES.BEAM_ASCENT || stage === STAGES.WINDOW_FOCUS ||
      stage === STAGES.WINDOW_RUSH || stage === STAGES.COLLAPSE ||
      stage === STAGES.LOGO_REVEAL
    );
  }
  let pierAnim = isPolarHiddenStage(state.stage) ? 0.0 : 1.0;
  function applyPierTransform(val) {
    const visible = val > 0.004;
    root.visible = visible;
    if (!visible) return 0;
    const pierEase = val * val * (3 - 2 * val);
    const retract = 1 - pierEase;
    branchGroup.position.set(0, -0.14 * retract, -0.18 * retract);
    branchGroup.scale.set(1, 0.35 + 0.65 * pierEase, Math.max(0.001, pierEase));

    const mountT = pierEase <= 0.25 ? 0 : (pierEase - 0.25) / 0.75;
    const mountEase = mountT * mountT * (3 - 2 * mountT);
    const mountVisible = mountEase > 0.01;
    emitterMount.visible = mountVisible;
    if (mountVisible) {
      emitterMount.position.set(0, 0.24 - 0.14 * retract - 0.12 * (1 - mountEase), -0.18 * retract + 1.44 * pierEase);
      emitterMount.scale.setScalar(0.15 + 0.85 * mountEase);
    }
    sourceBtn.group.visible = mountVisible;
    if (mountVisible) {
      sourceBtn.group.position.set(
        0,
        SOURCE_BTN_BASE_Y - 0.14 * retract - 0.10 * (1 - mountEase),
        -0.18 * retract + SOURCE_BTN_BASE_Z * pierEase
      );
      sourceBtn.group.scale.setScalar(0.15 + 0.85 * mountEase);
    }
    return pierEase;
  }
  applyPierTransform(pierAnim);

  let deployAnim = shouldShowHudOverlays(state.hasPlayedStartupIntro, state.stage, state.stageTimer) ? 1.0 : 0.0;
  holoAnchor.visible = deployAnim > 0.015;
  let hoveredId = null;
  let pressedId = null;
  let lastDrawKey = '';

  function traceChamfer(ctx, x, y, w, h, c) {
    ctx.beginPath();
    ctx.moveTo(x + c, y); ctx.lineTo(x + w - c, y); ctx.lineTo(x + w, y + c);
    ctx.lineTo(x + w, y + h - c); ctx.lineTo(x + w - c, y + h); ctx.lineTo(x + c, y + h);
    ctx.lineTo(x, y + h - c); ctx.lineTo(x, y + c); ctx.closePath();
  }

  function redrawPanelCanvas(force = false) {
    const nextAct = getNextUserAction(state.stage);
    const activeSlide = getSlideGroup(state.stage);
    const primaryLabel = nextAct ? nextAct.label : 'ИДЕТ ПРОЦЕСС...';
    const primaryEnabled = Boolean(nextAct);
    const pauseEnabled = state.stage === STAGES.SCAN;
    const pauseLabel = state.paused ? 'ПРОДОЛЖИТЬ' : 'ПАУЗА';
    const audioMuted = Boolean(voicePlayer?.audioState?.muted);
    const audioLabel = audioMuted ? 'ЗВУК: ВЫКЛ' : 'ЗВУК: ВКЛ';
    const stored = (
      state.stage === STAGES.LOGO_PRELUDE ||
      state.stage === STAGES.INTRO ||
      state.stage === STAGES.CONTRACT_DROP ||
      state.stage === STAGES.CONTRACT_BRIEF
    )
      ? 0 : state.threatsExtracted;
    const tel = getStorageTelemetry(stored, 0);

    const drawKey = `${primaryLabel}|${primaryEnabled}|${pauseEnabled}|${pauseLabel}|${audioMuted}|${activeSlide}|${hoveredId}|${pressedId}|${state.threatsExtracted}|${tel.chargePct}`;
    if (!force && drawKey === lastDrawKey) return;
    lastDrawKey = drawKey;

    const w = canvasW, h = canvasH;
    // Рисуем в логической сетке 1536x420, но на реальном холсте texW x texH — текст чёткий в физических пикселях
    pCtx.setTransform(1, 0, 0, 1, 0, 0);
    pCtx.clearRect(0, 0, texW, texH);
    pCtx.setTransform(texScale, 0, 0, texScale, 0, 0);
    // Подгоняет шрифт под ширину кнопки: надпись всегда целиком и крупно, без обрезки
    const fitFont = (text, weight, px, maxW, family) => {
      pCtx.font = `${weight} ${px}px ${family}`;
      const wText = pCtx.measureText(text).width;
      const size = wText > maxW ? Math.max(20, Math.floor(px * maxW / wText)) : px;
      pCtx.font = `${weight} ${size}px ${family}`;
    };
    const SANS = '"Segoe UI", Arial, sans-serif';

    traceChamfer(pCtx, 8, 8, w - 16, h - 16, 30);
    const bgGrad = pCtx.createLinearGradient(0, 0, w, h);
    bgGrad.addColorStop(0, 'rgba(6, 12, 28, 0.90)');
    bgGrad.addColorStop(0.5, 'rgba(11, 18, 42, 0.88)');
    bgGrad.addColorStop(1, 'rgba(7, 14, 32, 0.90)');
    pCtx.fillStyle = bgGrad;
    pCtx.fill();
    pCtx.strokeStyle = 'rgba(56, 189, 248, 0.82)';
    pCtx.lineWidth = 4;
    pCtx.stroke();

    pCtx.fillStyle = 'rgba(14, 165, 233, 0.14)';
    pCtx.fillRect(42, 22, w - 84, 52);
    pCtx.fillStyle = '#7dd3fc';
    pCtx.textAlign = 'left';
    pCtx.textBaseline = 'middle';
    fitFont('SECUDEX // КОНСОЛЬ УПРАВЛЕНИЯ', 800, 34, 600, SANS);
    pCtx.fillText('SECUDEX // КОНСОЛЬ УПРАВЛЕНИЯ', 62, 49);

    pCtx.fillStyle = state.threatsExtracted > 0 ? '#fda4af' : '#bae6fd';
    pCtx.textAlign = 'right';
    const statusText = `УГРОЗ: ${state.threatsExtracted}/${CONTRACT_PAGES.length}  •  АНАЛИЗ: ${tel.chargePct}%`;
    fitFont(statusText, 800, 32, 640, SANS);
    pCtx.fillText(statusText, w - 168, 49);

    BUTTON_DEFS.forEach((def) => {
      const bx = def.x * w, by = def.y * h, bw = def.w * w, bh = def.h * h;
      const isHover = hoveredId === def.id;
      const isPress = pressedId === def.id;
      let label = def.label || '';
      let disabled = false;
      let isActiveTab = false;
      if (def.id === 'primary') { label = primaryLabel; disabled = !primaryEnabled; }
      else if (def.id === 'pause') { label = pauseLabel; disabled = !pauseEnabled; }
      else if (def.id === 'audio') { label = audioLabel; }
      else if (def.id === 'reset') { label = 'СБРОС'; }
      else if (def.id === 'close') { label = '×'; }
      else if (def.kind === 'tab') { isActiveTab = activeSlide === def.id; }

      traceChamfer(pCtx, bx, by, bw, bh, def.id === 'close' ? 10 : 16);
      if (def.id === 'close') {
        pCtx.fillStyle = isHover ? 'rgba(190, 18, 60, 0.82)' : 'rgba(30, 41, 59, 0.82)';
      } else if (def.id === 'primary' && !disabled) {
        const g = pCtx.createLinearGradient(bx, by, bx + bw, by + bh);
        g.addColorStop(0, isHover ? '#0284c7' : '#0369a1');
        g.addColorStop(1, isHover ? '#7c3aed' : '#5b21b6');
        pCtx.fillStyle = g;
      } else if (def.id === 'reset') {
        pCtx.fillStyle = isHover ? 'rgba(159, 18, 57, 0.72)' : 'rgba(136, 19, 55, 0.42)';
      } else if (isActiveTab) {
        pCtx.fillStyle = isHover ? 'rgba(56, 189, 248, 0.36)' : 'rgba(99, 102, 241, 0.34)';
      } else if (disabled) {
        pCtx.fillStyle = 'rgba(15, 23, 42, 0.62)';
      } else {
        pCtx.fillStyle = isHover ? 'rgba(30, 58, 138, 0.62)' : 'rgba(15, 23, 42, 0.82)';
      }
      pCtx.fill();

      pCtx.lineWidth = isHover || isActiveTab ? 4 : 2.5;
      pCtx.strokeStyle = disabled ? 'rgba(100, 116, 139, 0.35)'
        : (def.id === 'reset' ? (isHover ? '#ff5c7c' : 'rgba(251, 113, 133, 0.7)')
          : ((isActiveTab || isHover || def.id === 'primary') ? '#7dd3fc' : 'rgba(56, 189, 248, 0.45)'));
      pCtx.stroke();

      if (isActiveTab) {
        pCtx.fillStyle = '#38bdf8';
        pCtx.fillRect(bx + 10, by + 18, 7, bh - 36);
      }

      pCtx.textAlign = 'center';
      pCtx.textBaseline = 'middle';
      if (def.id === 'close') {
        pCtx.font = `900 54px ${SANS}`;
      } else {
        fitFont(label, def.id === 'primary' ? 900 : 800, def.id === 'primary' ? 40 : 36, bw - 36, SANS);
      }
      pCtx.fillStyle = disabled ? '#64748b' : (isPress ? '#bae6fd' : '#ffffff');
      pCtx.fillText(label, bx + bw * 0.5, by + bh * 0.5 + (def.id === 'close' ? -3 : 0) + (isPress ? 2 : 0));
    });
    panelTex.needsUpdate = true;
  }



  // Raycaster-взаимодействие (мышь + тач, не мешает перетаскиванию OrbitControls)
  const raycaster = new THREE.Raycaster();
  const pointerNdc = new THREE.Vector2(-99, -99);
  const pickTargets = [...buttonEntries.map(b => b.capMesh), micDockMesh, panelMesh, deployBtnMesh];
  let pointerDownPos = null;
  let pointerDownBtn = null;

  // Перетаскивание панели: плоскость z=const через панель, смещение = разность точек пересечения луча (1:1 с курсором)
  const dragPlane = new THREE.Plane(new THREE.Vector3(0, 0, 1), 0);
  const _dragHit = new THREE.Vector3();
  const _panelWorld = new THREE.Vector3();
  const DRAG_THRESHOLD_PX = 8;
  const drag = {
    armed: false, active: false, viaPanel: false,
    startHit: new THREE.Vector3(), startOffset: { x: 0, y: 0 }, lockedControls: false, prevControlsEnabled: true,
  };
  const isPanelShown = () => deployAnim > 0.35 && dissolveP < 0.05;

  function releaseControlsLock() {
    if (drag.lockedControls && controls) controls.enabled = drag.prevControlsEnabled;
    drag.lockedControls = false;
  }

  function updateNdc(ev) {
    const rect = domElement.getBoundingClientRect();
    pointerNdc.x = ((ev.clientX - rect.left) / Math.max(1, rect.width)) * 2 - 1;
    pointerNdc.y = -((ev.clientY - rect.top) / Math.max(1, rect.height)) * 2 + 1;
  }

  function pickButtonHit(ev) {
    if (!root.visible || pierAnim < 0.85) return null;
    updateNdc(ev);
    raycaster.setFromCamera(pointerNdc, camera);
    const activeTargets = isPanelShown()
      ? (micDockDocked && micDockReveal > 0.35 ? pickTargets : pickTargets.filter((m) => m !== micDockMesh))
      : [deployBtnMesh];
    const hits = raycaster.intersectObjects(activeTargets, false);
    return hits.length > 0 ? hits[0] : null;
  }

  function pickButton(ev) {
    const hit = pickButtonHit(ev);
    return hit ? (hit.object.userData.roboButtonId || null) : null;
  }

  function getPointerHitWorldPoint(ev, out = new THREE.Vector3()) {
    const hit = pickButtonHit(ev);
    if (!hit) return null;
    out.copy(hit.point);
    return {
      id: hit.object.userData.roboButtonId || null,
      point: out,
    };
  }

  function triggerButtonAction(btnId) {
    if (!btnId) return;
    if (btnId === 'toggle-deploy') {
      isDeployed = !isDeployed;
      // Панель собирается из песка над излучателем (на исходном месте)
      if (isDeployed) { panelOffset.x = 0; panelOffset.y = 0; }
      sfx?.playDataTransferSound?.(false);
      return;
    }
    if (btnId === 'close') {
      isDeployed = false;
      sfx?.playDataTransferSound?.(false);
      return;
    }
    if (btnId === 'assistant-mic-dock') {
      assistantMicHandler?.();
      redrawMicDockCanvas(true);
      return;
    }
    if (btnId === 'primary') {
      const act = getNextUserAction(state.stage);
      if (!act) return;
      if (act.action === 'start_scan') onEnterStage(STAGES.CONTRACT_DROP, 'scan', { smoothSlide: true });
      else if (act.action === 'start_transfer') onEnterStage(STAGES.TRANSFER, 'transfer', { smoothSlide: true });
      else if (act.action === 'restart') onEnterStage(STAGES.LOGO_PRELUDE);
    } else if (btnId === 'pause') {
      if (state.stage === STAGES.SCAN) onTogglePause?.();
    } else if (btnId === 'audio') {
      onToggleMute?.();
      onToggleAudioDrawer?.();
    } else if (btnId === 'reset') {
      onEnterStage(STAGES.INTRO, 'intro', { smoothSlide: true });
    } else if (btnId.startsWith('slide-')) {
      const idx = Number(btnId.slice(6));
      if (idx === 0) onEnterStage(STAGES.INTRO, 'intro', { smoothSlide: true });
      else if (idx === 1) onEnterStage(STAGES.CONTRACT_DROP, 'scan', { smoothSlide: true });
      else if (idx === 2) onEnterStage(STAGES.TRANSFER, 'transfer', { smoothSlide: true });
      else if (idx === 3) onEnterStage(STAGES.ANALYSIS, 'finale', { smoothSlide: true });
    }
    redrawPanelCanvas();
  }

  // Точка пересечения луча курсора с плоскостью панели (в мировых координатах)
  function pointerOnPanelPlane(ev) {
    updateNdc(ev);
    raycaster.setFromCamera(pointerNdc, camera);
    panelPivot.getWorldPosition(_panelWorld);
    dragPlane.constant = -_panelWorld.z;
    return raycaster.ray.intersectPlane(dragPlane, _dragHit) ? _dragHit : null;
  }

  function setDomCursor(value) {
    if (domElement.style.cursor !== value) domElement.style.cursor = value;
  }

  domElement.addEventListener('pointermove', (ev) => {
    if (drag.armed) {
      const moved = Math.hypot(ev.clientX - pointerDownPos.x, ev.clientY - pointerDownPos.y);
      if (!drag.active && moved >= DRAG_THRESHOLD_PX) {
        drag.active = true;
        pressedId = null; // нажатие превратилось в перетаскивание — кнопка не сработает
        redrawPanelCanvas();
      }
      if (drag.active) {
        const hit = pointerOnPanelPlane(ev);
        if (hit) {
          const next = clampPanelOffset(
            drag.startOffset.x + (hit.x - drag.startHit.x),
            drag.startOffset.y + (hit.y - drag.startHit.y),
            PANEL_BOUNDS
          );
          panelOffset.x = next.x;
          panelOffset.y = next.y;
        }
        setDomCursor('grabbing');
        return;
      }
    }
    const hitId = pickButton(ev);
    if (hitId !== hoveredId) {
      hoveredId = hitId;
      redrawPanelCanvas();
    }
    setDomCursor(hoveredId === 'panel-drag' ? 'grab' : (hoveredId ? 'pointer' : ''));
  }, { passive: true });

  // capture на window: срабатывает ДО OrbitControls, поэтому камера не вращается, пока тянем панель или жмём кнопку
  window.addEventListener('pointerdown', (ev) => {
    if (ev.target !== domElement) return;
    const hitId = pickButton(ev);
    if (!hitId) {
      pointerDownPos = null;
      pointerDownBtn = null;
      return;
    }
    pointerDownPos = { x: ev.clientX, y: ev.clientY };
    pointerDownBtn = hitId;
    if (hitId !== 'panel-drag') {
      pressedId = hitId;
      redrawPanelCanvas();
    }
    // Перетаскивание можно начать с фона панели или с любой её кнопки (кроме кнопки источника на корпусе)
    drag.viaPanel = hitId !== 'toggle-deploy';
    if (drag.viaPanel) {
      const hit = pointerOnPanelPlane(ev);
      if (hit) {
        drag.armed = true;
        drag.active = false;
        drag.startHit.copy(hit);
        drag.startOffset.x = panelOffset.x;
        drag.startOffset.y = panelOffset.y;
      }
    }
    if (controls && !drag.lockedControls) {
      drag.prevControlsEnabled = controls.enabled;
      controls.enabled = false;
      drag.lockedControls = true;
    }
  }, { capture: true, passive: true });

  function finishPointer(ev) {
    const wasDragging = drag.active;
    // Сначала возвращаем камеру, а уже потом запускаем действие: enterStage сам решает, включены ли controls
    releaseControlsLock();
    if (!wasDragging && pointerDownBtn && pointerDownPos && ev.type === 'pointerup') {
      const moved = Math.hypot(ev.clientX - pointerDownPos.x, ev.clientY - pointerDownPos.y);
      const upHit = pickButton(ev);
      if (moved < 12 && upHit === pointerDownBtn && pointerDownBtn !== 'panel-drag') triggerButtonAction(pointerDownBtn);
    }
    drag.armed = false;
    drag.active = false;
    if (pressedId !== null) {
      pressedId = null;
      redrawPanelCanvas();
    }
    if (wasDragging) setDomCursor(hoveredId === 'panel-drag' ? 'grab' : '');
    pointerDownPos = null;
    pointerDownBtn = null;
  }
  window.addEventListener('pointerup', finishPointer, { passive: true });
  window.addEventListener('pointercancel', finishPointer, { passive: true });

  redrawPanelCanvas(true);
  redrawMicDockCanvas(true);

  function update(dt, t) {
    const hudAllowed = shouldShowHudOverlays(state.hasPlayedStartupIntro, state.stage, state.stageTimer);
    const hideInPolar = isPolarHiddenStage(state.stage);
    const blockedByGuide = Boolean(state.guideBoardActive || state.financialGuaranteeActive);
    const targetPier = hideInPolar ? 0.0 : 1.0;
    const pierRate = hideInPolar ? 6.5 : 3.2;
    pierAnim += (targetPier - pierAnim) * (1 - Math.exp(-pierRate * Math.min(dt, 0.1)));
    if (hideInPolar && pierAnim < 0.004) pierAnim = 0;
    else if (!hideInPolar && pierAnim > 0.998) pierAnim = 1;

    const pierEase = applyPierTransform(pierAnim);
    if (!root.visible) {
      if (!hudAllowed || hideInPolar || blockedByGuide) {
        deployAnim = 0;
        holoAnchor.visible = false;
      }
      return;
    }

    // Пока активна доска-путеводитель, проекция не вызывает панель управления
    const targetDeploy = (!hideInPolar && !blockedByGuide && hudAllowed && pierEase > 0.85) ? 1.0 : 0.0;
    deployAnim += (targetDeploy - deployAnim) * (1 - Math.exp(-7.5 * dt));
    dissolveP = stepDissolveProgress(dissolveP, dt, isDeployed ? -1 : 1, isDeployed ? 1.0 : 1.4);
    const dissolveEased = easeDissolve(dissolveP);

    activeProjectorModule?.userData?.updateModule?.(dt, deployAnim * (1 - dissolveEased), t);

    const eased = deployAnim * deployAnim * (3 - 2 * deployAnim);
    // Конус и панель живут, пока идёт растворение; после полного рассеивания всё скрыто и ничего не рисуется
    holoAnchor.visible = eased > 0.015 && dissolveP < 0.999;
    if (holoAnchor.visible) {
      panelPivot.position.set(
        panelOffset.x,
        0.34 + eased * 0.86 + Math.sin(t * 2.1) * 0.018 * eased + panelOffset.y,
        0.04 + eased * 0.24
      );
      panelPivot.scale.set(0.18 + eased * 0.82, Math.max(0.02, eased), 1);

      coneShaderMat.uniforms.uTime.value = t;
      coneShaderMat.uniforms.uDeploy.value = eased * (1 - dissolveEased);
      panelBackMat.uniforms.uTime.value = t;
      panelBackMat.uniforms.uOpacity.value = eased * 0.96;
      panelBackMat.uniforms.uDissolve.value = dissolveEased;
      // Масштаб точек: пиксели на единицу мира для текущего размера окна и поля зрения
      dissolve.setProgress(
        dissolveEased, t,
        window.innerHeight / (2 * Math.tan(THREE.MathUtils.degToRad(camera.fov) / 2))
      );

      for (let i = 0; i < buttonEntries.length; i++) {
        const b = buttonEntries[i];
        const targetH = hoveredId === b.def.id ? 1 : 0;
        const targetP = pressedId === b.def.id ? 1 : 0;
        // Реакции кнопок на наведение/нажатие — твины gsap.to() (запускаются только при смене состояния)
        if (b.hoverTarget !== targetH) {
          b.hoverTarget = targetH;
          killTween(b.hoverTween);
          b.hoverTween = tweenTo(b, { hoverAmount: targetH, duration: 0.22, ease: 'power2.out', overwrite: 'auto' });
        }
        if (b.pressTarget !== targetP) {
          b.pressTarget = targetP;
          killTween(b.pressTween);
          b.pressTween = tweenTo(b, {
            pressAmount: targetP,
            duration: targetP ? 0.1 : 0.32,
            ease: targetP ? 'power2.out' : 'back.out(2.2)',
            overwrite: 'auto',
          });
        }

        b.capGroup.position.z = 0.028 + b.hoverAmount * 0.055 - b.pressAmount * 0.045;
        const alive = eased * (1 - dissolveEased);
        b.capMat.opacity = (b.hoverAmount * 0.16 + b.pressAmount * 0.14) * alive;
        b.rimMat.opacity = (0.38 + b.hoverAmount * 0.52) * alive;
      }

      // Плавное раскрытие и синхронизация зелёной боковой кнопки микрофона на панели
      const targetDock = micDockDocked ? 1 : 0;
      micDockReveal += (targetDock - micDockReveal) * (1 - Math.exp(-8.0 * dt));
      if (micDockReveal < 0.008 && !micDockDocked) micDockReveal = 0;
      if (micDockFlash > 0) micDockFlash = Math.max(0, micDockFlash - dt * 2.4);
      const dockAlive = micDockReveal * eased * (1 - dissolveEased);
      micDockGroup.visible = dockAlive > 0.015;
      if (micDockGroup.visible) {
        const dockEase = micDockReveal * micDockReveal * (3 - 2 * micDockReveal);
        const isHov = hoveredId === 'assistant-mic-dock';
        const isPrs = pressedId === 'assistant-mic-dock';
        micDockGroup.position.set(
          panelW * 0.5 + (micDockW * 0.5 + 0.14) * dockEase,
          0,
          0.014 + (isHov ? 0.05 : 0) - (isPrs ? 0.035 : 0)
        );
        micDockGroup.scale.set(0.18 + 0.82 * dockEase, 0.25 + 0.75 * dockEase, 1);
        micDockMat.opacity = 0.96 * dockAlive;
        const activePulse = micDockActive ? (0.14 + 0.10 * Math.sin(t * 5.2)) : 0;
        micDockHoverMat.opacity = Math.min(0.65, ((isHov ? 0.18 : 0) + (isPrs ? 0.14 : 0) + activePulse + micDockFlash * 0.45) * dockAlive);
        micDockRimMat.opacity = Math.min(1, (0.55 + (isHov ? 0.40 : 0) + (micDockActive ? 0.25 : 0) + micDockFlash * 0.4) * dockAlive);
        micBridgeMat.opacity = (0.58 + 0.22 * Math.sin(t * 4.5)) * dockAlive;
        redrawMicDockCanvas();
      }
      redrawPanelCanvas();
    }

    sourceBtn.update(dt, t, {
      deployed: isDeployed,
      hovered: hoveredId === 'toggle-deploy',
      pressed: pressedId === 'toggle-deploy',
    });
  }

  const _micDockWorldTmp = new THREE.Vector3();
  function getMicDockWorldPosition(out = new THREE.Vector3()) {
    panelPivot.updateMatrixWorld(true);
    _micDockWorldTmp.set(micDockLocalX, 0, 0.02);
    return out.copy(_micDockWorldTmp).applyMatrix4(panelPivot.matrixWorld);
  }

  function setAssistantMicState({ docked, active } = {}) {
    if (typeof docked === 'boolean') {
      if (docked && !micDockDocked) micDockFlash = 1.0;
      micDockDocked = docked;
    }
    if (typeof active === 'boolean') {
      micDockActive = active;
    }
    redrawMicDockCanvas(true);
  }

  function setAssistantMicHandler(fn) {
    assistantMicHandler = typeof fn === 'function' ? fn : null;
  }

  return {
    root,
    branchGroup,
    emitterMount,
    setProjectorModule,
    getProjectorModule: () => activeProjectorModule,
    setDeployed: (val, { immediate = false } = {}) => {
      isDeployed = Boolean(val);
      if (immediate) {
        dissolveP = isDeployed ? 0 : 1;
        if (!isDeployed) deployAnim = 0;
      }
    },
    getMicDockWorldPosition,
    setAssistantMicState,
    setAssistantMicHandler,
    isAssistantMicDocked: () => micDockDocked,
    isHoveringActionButton: () => Boolean(hoveredId && hoveredId !== 'panel-drag'),
    isActionButtonAtEvent: (ev) => {
      const id = pickButton(ev);
      return Boolean(id && id !== 'panel-drag');
    },
    getPointerHitWorldPoint,
    // Без принудительной перерисовки: холст панели обновляется, только если изменилось то, что на нём нарисовано
    sync: () => redrawPanelCanvas(),
    update,
  };
}
