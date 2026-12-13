import * as THREE from 'three';
import { getLogoPreludeLayout } from '../stages/timelineMath.js';

// Укороченная заставка «Пролёт в портал SECUDEX».
// Оставлены только уже открытый разрыв измерения (капсула, мембрана с окном и загнутые рваные края)
// и пролёт камеры сквозь него к центру платформы SECUDEX.
// Удалены: звёзды/сканеры, вырезаемый кусок, логотип в прорыве и вспышка ослепления (~3 draw calls).

const WORLD_VERTEX = `
  varying vec3 vWorld;
  void main() {
    vec4 wp = modelMatrix * vec4(position, 1.0);
    vWorld = wp.xyz;
    gl_Position = projectionMatrix * viewMatrix * wp;
  }
`;

// Общие функции неба измерения (вставляются в несколько шейдеров)
const DIM_SKY_CHUNK = `
  uniform float uTime;
  float h31(vec3 p) {
    p = fract(p * 0.3183099 + 0.1);
    p *= 17.0;
    return fract(p.x * p.y * p.z * (p.x + p.y + p.z));
  }
  float vn(vec3 x) {
    vec3 i = floor(x);
    vec3 f = fract(x);
    f = f * f * (3.0 - 2.0 * f);
    return mix(
      mix(mix(h31(i), h31(i + vec3(1.0, 0.0, 0.0)), f.x), mix(h31(i + vec3(0.0, 1.0, 0.0)), h31(i + vec3(1.0, 1.0, 0.0)), f.x), f.y),
      mix(mix(h31(i + vec3(0.0, 0.0, 1.0)), h31(i + vec3(1.0, 0.0, 1.0)), f.x), mix(h31(i + vec3(0.0, 1.0, 1.0)), h31(i + vec3(1.0, 1.0, 1.0)), f.x), f.y),
      f.z
    );
  }
  float fbm(vec3 p) {
    float a = 0.5;
    float s = 0.0;
    for (int i = 0; i < SKY_OCTAVES; i++) {
      s += a * vn(p);
      p = p * 2.03 + vec3(1.7, 9.2, 3.1);
      a *= 0.5;
    }
    return s;
  }
  float starLayer(vec3 d, float s, float thr) {
    vec3 p = d * s;
    vec3 i = floor(p);
    float h = h31(i);
    if (h < thr) return 0.0;
    vec3 c = vec3(h31(i + 7.1), h31(i + 3.7), h31(i + 11.3)) * 0.6 + 0.2;
    float r = length(fract(p) - c);
    float sz = 0.04 + 0.07 * fract(h * 37.0);
    return smoothstep(sz, 0.0, r) * (0.4 + 0.6 * fract(h * 91.0));
  }
  // Космос другого измерения: глубокий синий, голубые волокна, фиолетовые облака, тёмные пылевые прожилки
  vec3 dimSky(vec3 d) {
    float n1 = fbm(d * 1.7 + vec3(0.0, 0.0, uTime * 0.006));
    float n2 = vn(d * 3.1 + 7.3);
    float dust = smoothstep(0.42, 0.72, vn(d * 6.5 + 2.0) * 0.65 + vn(d * 13.0) * 0.35);
    vec3 deep = vec3(0.008, 0.016, 0.05);
    vec3 blue = vec3(0.05, 0.2, 0.52);
    vec3 cyan = vec3(0.16, 0.6, 0.95);
    vec3 violet = vec3(0.36, 0.13, 0.62);
    float neb = smoothstep(0.32, 0.86, n1);
    vec3 c = mix(blue, violet, smoothstep(0.3, 0.75, n2));
    c = mix(c, cyan, smoothstep(0.66, 0.95, n1) * 0.55);
    vec3 col = deep + c * neb * 0.62 * (1.0 - dust * 0.55);
    float st = starLayer(d, 70.0, 0.78) + starLayer(d, 150.0, 0.85) * 0.6;
    vec3 starTint = mix(vec3(0.72, 0.84, 1.0), vec3(1.0, 0.9, 0.78), fract(n2 * 7.0));
    col += starTint * st * (1.0 - dust * 0.7) * 1.4;
    return col;
  }
`;

const CAPSULE_FRAGMENT = `
  varying vec3 vWorld;
  ${DIM_SKY_CHUNK}
  void main() {
    gl_FragColor = vec4(dimSky(normalize(vWorld - cameraPosition)), 1.0);
  }
`;

// Мембрана портала: плоскость в локальных координатах портала (x — right, y — up, z — normal в измерение).
// Со стороны измерения — космос измерения + тонкий контур + раскалённые разрезы, после раскрытия — дыра;
// со стороны SECUDEX — только окно прорыва, сквозь которое виден космос измерения.
const LOCAL_VERTEX = `
  varying vec3 vWorld;
  varying vec2 vLocal;
  void main() {
    vLocal = position.xy;
    vec4 wp = modelMatrix * vec4(position, 1.0);
    vWorld = wp.xyz;
    gl_Position = projectionMatrix * viewMatrix * wp;
  }
`;

const BOX_CHUNK = `
  uniform vec2 uHalf;
  uniform float uFlapW;
  float sdBox(vec2 p, vec2 b) {
    vec2 q = abs(p) - b;
    return length(max(q, 0.0)) + min(max(q.x, q.y), 0.0);
  }
`;


// Открытая мембрана портала: со стороны измерения вырезано окно в сцену SECUDEX;
// со стороны SECUDEX видно только окно обратно в измерение.
const MEMBRANE_FRAGMENT = `
  uniform float uCamSide;
  varying vec3 vWorld;
  varying vec2 vLocal;
  ${DIM_SKY_CHUNK}
  ${BOX_CHUNK}
  void main() {
    vec2 p = vLocal;
    float d = sdBox(p, uHalf);
    if (uCamSide >= 0.0) {
      if (d < uFlapW) discard;
    } else if (d >= uFlapW) {
      discard;
    }
    vec3 dir = normalize(vWorld - cameraPosition);
    vec3 col = dimSky(dir);
    if (uCamSide < 0.0) {
      col += vec3(0.22, 0.5, 1.0) * exp(-abs(d) * 1.4) * 0.12;
    }
    gl_FragColor = vec4(col, 1.0);
  }
`;


// Рваные края прорыва: кольцевой лоскут от кромки окна (aRad = 0) до шарнира в мембране (aRad = 1).
// При раскрытии лоскут аккуратно загибается по дуге внутрь, в мир SECUDEX, — «загнутый прорыв».
const FLAP_VERTEX = `
  attribute vec2 aOut;
  attribute float aRad;
  attribute float aAlong;
  attribute float aBend; // 1 — вдоль стороны окна, 0 — продление за угол (остаётся плоским)
  uniform float uCurl;
  uniform float uFlapW;
  varying vec3 vWorld;
  varying float vRad;
  varying float vAlong;
  void main() {
    vRad = aRad;
    vAlong = aAlong;
    vec2 hinge = position.xy + aOut * uFlapW;
    float u = (1.0 - aRad) * uFlapW;
    float wob = 0.85 + 0.3 * sin(aAlong * 0.37);
    float kk = uCurl * 2.7 * wob * aBend / uFlapW;
    float inward = u;
    float z = 0.0;
    if (kk > 1e-4) {
      float R = 1.0 / kk;
      inward = R * sin(u * kk);
      z = -R * (1.0 - cos(u * kk));
    }
    vec3 p = vec3(hinge - aOut * inward, z);
    vec4 wp = modelMatrix * vec4(p, 1.0);
    vWorld = wp.xyz;
    gl_Position = projectionMatrix * viewMatrix * wp;
  }
`;

const FLAP_FRAGMENT = `
  uniform float uRim;
  varying vec3 vWorld;
  varying float vRad;
  varying float vAlong;
  ${DIM_SKY_CHUNK}
  void main() {
    float tear = vn(vec3(vAlong * 0.55, 0.0, 1.0)) * 0.55 + vn(vec3(vAlong * 2.3, 3.0, 2.0)) * 0.45;
    float e = vRad - tear * 0.38;
    if (e < 0.0) discard;
    vec3 col = dimSky(normalize(vWorld - cameraPosition)) * 0.85;
    // Тлеющая кромка разрыва: горячее золото у самого края, остывает в голубое
    vec3 rimCol = mix(vec3(1.0, 0.82, 0.52) * 2.4, vec3(0.35, 0.7, 1.0) * 1.2, smoothstep(0.0, 0.06, e));
    col += rimCol * exp(-e * 34.0) * uRim * 0.85;
    col += vec3(0.25, 0.45, 1.0) * exp(-e * 6.0) * 0.12;
    gl_FragColor = vec4(col, 1.0);
  }
`;

/**
 * Кольцевой лоскут вокруг окна: вершины на кромке окна (aRad = 0) и на шарнире (aRad = 1).
 * Полосы сторон вытянуты за углы на ширину лоскута — скруглённые углы выреза мембраны закрыты без щелей.
 */
function createFlapGeometry(halfW, halfH, flapW, segPerUnit) {
  const ew = halfW + flapW;
  const eh = halfH + flapW;
  const sides = [
    { a: [-ew, halfH], b: [ew, halfH], out: [0, 1] },
    { a: [halfW, eh], b: [halfW, -eh], out: [1, 0] },
    { a: [ew, -halfH], b: [-ew, -halfH], out: [0, -1] },
    { a: [-halfW, -eh], b: [-halfW, eh], out: [-1, 0] },
  ];
  const pos = [];
  const outs = [];
  const rads = [];
  const alongs = [];
  const bends = [];
  const idx = [];
  const RINGS = 6;
  let along = 0;
  let base = 0;
  for (const s of sides) {
    const len = Math.hypot(s.b[0] - s.a[0], s.b[1] - s.a[1]);
    const segs = Math.max(8, Math.round(len * segPerUnit));
    for (let i = 0; i <= segs; i++) {
      const f = i / segs;
      const x = s.a[0] + (s.b[0] - s.a[0]) * f;
      const y = s.a[1] + (s.b[1] - s.a[1]) * f;
      for (let j = 0; j <= RINGS; j++) {
        pos.push(x, y, 0);
        outs.push(s.out[0], s.out[1]);
        rads.push(j / RINGS);
        alongs.push(along + f * len);
        // Доля продления за угол окна: там лоскут не загибается и закрывает скруглённый угол мембраны
        const tang = s.out[0] === 0 ? Math.abs(x) - halfW : Math.abs(y) - halfH;
        bends.push(Math.min(1, Math.max(0, 1 - tang / (flapW * 0.35))));
      }
    }
    for (let i = 0; i < segs; i++) {
      for (let j = 0; j < RINGS; j++) {
        const a = base + i * (RINGS + 1) + j;
        const b = a + RINGS + 1;
        idx.push(a, b, a + 1, a + 1, b, b + 1);
      }
    }
    base += (segs + 1) * (RINGS + 1);
    along += len;
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  g.setAttribute('aOut', new THREE.Float32BufferAttribute(outs, 2));
  g.setAttribute('aRad', new THREE.Float32BufferAttribute(rads, 1));
  g.setAttribute('aAlong', new THREE.Float32BufferAttribute(alongs, 1));
  g.setAttribute('aBend', new THREE.Float32BufferAttribute(bends, 1));
  g.setIndex(idx);
  return g;
}

export function createLogoPreludeRig(scene, _maxAnisotropy = 4, isMobile = false) {
  const L = getLogoPreludeLayout(isMobile);
  const C = new THREE.Vector3(L.center.x, L.center.y, L.center.z);
  const R = new THREE.Vector3(L.right.x, L.right.y, L.right.z);
  const U = new THREE.Vector3(L.up.x, L.up.y, L.up.z);
  const N = new THREE.Vector3(L.normal.x, L.normal.y, L.normal.z);
  const defines = { SKY_OCTAVES: isMobile ? 3 : 4 };

  const root = new THREE.Group();
  root.name = 'LogoPreludeRift';
  root.visible = false;
  scene.add(root);

  // Локальный базис портала: x — right, y — up, z — normal (в измерение)
  const portal = new THREE.Group();
  portal.matrixAutoUpdate = false;
  portal.matrix.makeBasis(R, U, N).setPosition(C);
  root.add(portal);

  const timeU = { value: 0 };
  const halfU = { value: new THREE.Vector2(L.halfW, L.halfH) };
  const flapWU = { value: L.flapW };

  // Слои измерения — в прозрачном списке с renderOrder 900+, то есть после всей основной сцены.
  // Пока камера в измерении, они рисуются без теста глубины и перекрывают всё, что не в окне прорыва.
  const dimMats = [];
  const baseMat = (vertexShader, fragmentShader, uniforms, extra = {}) => {
    const m = new THREE.ShaderMaterial({
      uniforms: { uTime: timeU, ...uniforms },
      vertexShader,
      fragmentShader,
      defines,
      transparent: true,
      fog: false,
      toneMapped: false,
      ...extra,
    });
    dimMats.push(m);
    return m;
  };

  // Капсула измерения: коробка по сторону измерения без грани на плоскости портала (её роль играет мембрана)
  const S = L.skyRadius;
  const capsuleGeo = new THREE.BoxGeometry(S * 2, S * 2, S);
  capsuleGeo.translate(0, 0, S / 2);
  capsuleGeo.setDrawRange(0, 30); // грани px, nx, py, ny, pz; nz (z = 0) отброшена
  const capsule = new THREE.Mesh(capsuleGeo, baseMat(WORLD_VERTEX, CAPSULE_FRAGMENT, {}, { side: THREE.BackSide }));
  capsule.frustumCulled = false;
  capsule.renderOrder = 900;
  portal.add(capsule);

  const membraneUniforms = {
    uHalf: halfU,
    uFlapW: flapWU,
    uCamSide: { value: 1 },
  };
  const membrane = new THREE.Mesh(
    new THREE.PlaneGeometry(S * 2, S * 2, 1, 1),
    baseMat(LOCAL_VERTEX, MEMBRANE_FRAGMENT, membraneUniforms, { side: THREE.DoubleSide })
  );
  membrane.frustumCulled = false;
  membrane.renderOrder = 901;
  portal.add(membrane);

  // Загнутые рваные края открытого прорыва
  const flapUniforms = { uCurl: { value: 1 }, uFlapW: flapWU, uRim: { value: 0.45 } };
  const flap = new THREE.Mesh(
    createFlapGeometry(L.halfW, L.halfH, L.flapW, isMobile ? 1.6 : 2.6),
    baseMat(FLAP_VERTEX, FLAP_FRAGMENT, flapUniforms, { side: THREE.DoubleSide })
  );
  flap.frustumCulled = false;
  flap.renderOrder = 903;
  flap.visible = true;
  portal.add(flap);

  // Туман основной сцены разрежается во время пролёта, чтобы платформа читалась издалека сквозь прорыв
  const baseFogDensity = scene.fog && 'density' in scene.fog ? scene.fog.density : null;
  function setFogScale(k) {
    if (baseFogDensity !== null && scene.fog) scene.fog.density = baseFogDensity * k;
  }

  /** Кадр заставки: state — результат getLogoPreludeState. */
  function update(state, t = 0) {
    root.visible = Boolean(state.portalVisible);
    timeU.value = t;
    if (root.visible) {
      const inDimension = (state.camSide ?? 1) >= 0;
      capsule.visible = inDimension;
      for (let i = 0; i < dimMats.length; i++) dimMats[i].depthTest = !inDimension;
      membraneUniforms.uCamSide.value = state.camSide ?? 1;
      flapUniforms.uCurl.value = state.curl ?? 1;
      flapUniforms.uRim.value = state.rim ?? 0.45;
    }
    setFogScale(state.fogScale ?? 1);
  }

  function hide() {
    root.visible = false;
    setFogScale(1);
  }

  return { root, flareMesh: null, warmRoots: [root], update, hide };
}
