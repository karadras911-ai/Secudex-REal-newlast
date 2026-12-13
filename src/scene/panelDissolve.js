import * as THREE from 'three';

/**
 * Растворение панели «песком на ветру» целиком на GPU.
 * Все данные (позиции, случайные числа) создаются ОДИН раз при загрузке; в кадре меняется только uniform uDissolve.
 * Общий GLSL-блок ниже используется и шейдером самой панели, и шейдером частиц, поэтому фронт
 * растворения панели и вылет частиц совпадают по времени и месту.
 */
export const DISSOLVE_COMMON_GLSL = `
  float dissolveHash(vec2 p) {
    p = fract(p * vec2(123.34, 456.21));
    p += dot(p, p + 45.32);
    return fract(p.x * p.y);
  }
  // Зерно «песка» на панели и порядок осыпания: ветер дует вправо, поэтому панель осыпается слева направо
  float dissolveOrder(vec2 uv) {
    float n = dissolveHash(floor(uv * vec2(190.0, 52.0)));
    return 0.5 * n + 0.5 * uv.x;
  }
  float dissolveWave(float d) {
    return d * 1.5 - 0.12;
  }
`;

function mulberry32(seed) {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6D2B79F5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

export function createPanelDissolve({ panelW, panelH, panelTex, count = 1400 }) {
  const rand = mulberry32(0x5EC0DE);
  const aspect = panelW / panelH;
  const cols = Math.max(1, Math.round(Math.sqrt(count * aspect)));
  const rows = Math.max(1, Math.ceil(count / cols));
  const total = cols * rows;

  const positions = new Float32Array(total * 3);
  const uvs = new Float32Array(total * 2);
  const rnd = new Float32Array(total * 4);
  let k = 0;
  for (let r = 0; r < rows; r++) {
    for (let c = 0; c < cols; c++) {
      const u = (c + rand()) / cols;
      const v = (r + rand()) / rows;
      positions[k * 3] = (u - 0.5) * panelW;
      positions[k * 3 + 1] = (v - 0.5) * panelH;
      positions[k * 3 + 2] = 0.04;
      uvs[k * 2] = u;
      uvs[k * 2 + 1] = v;
      rnd[k * 4] = rand();
      rnd[k * 4 + 1] = rand();
      rnd[k * 4 + 2] = rand();
      rnd[k * 4 + 3] = rand();
      k++;
    }
  }

  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.BufferAttribute(positions, 3));
  geo.setAttribute('aUv', new THREE.BufferAttribute(uvs, 2));
  geo.setAttribute('aRand', new THREE.BufferAttribute(rnd, 4));

  const mat = new THREE.ShaderMaterial({
    uniforms: {
      uMap: { value: panelTex },
      uDissolve: { value: 0 },
      uTime: { value: 0 },
      uSize: { value: 0.036 },
      uPxScale: { value: 900 },
      uTint: { value: new THREE.Color(0x7dd3fc) },
    },
    vertexShader: `
      ${DISSOLVE_COMMON_GLSL}
      uniform float uDissolve;
      uniform float uTime;
      uniform float uSize;
      uniform float uPxScale;
      attribute vec2 aUv;
      attribute vec4 aRand;
      varying vec2 vUv;
      varying float vAlpha;
      varying float vHeat;
      void main() {
        float l = (dissolveWave(uDissolve) - dissolveOrder(aUv)) / 0.38;
        float p = clamp(l, 0.0, 1.0);

        vec3 pos = position;
        // Порыв ветра вправо + завихрения + лёгкий подъём и оседание под действием тяжести
        pos.x += (1.6 + 3.2 * aRand.y) * pow(p, 1.15);
        pos.y += sin(p * 5.0 + aRand.z * 6.2831 + uTime * 1.7) * 0.22 * p + (aRand.z - 0.35) * 0.7 * p - 0.85 * p * p;
        pos.z += (aRand.w - 0.5) * 1.5 * p + cos(p * 4.0 + aRand.x * 6.2831 + uTime * 1.3) * 0.18 * p;

        vAlpha = step(0.0, l) * smoothstep(0.0, 0.05, l) * (1.0 - smoothstep(0.5, 1.0, p));
        vHeat = 1.0 - p;
        vUv = aUv;

        vec4 mv = modelViewMatrix * vec4(pos, 1.0);
        gl_Position = projectionMatrix * mv;
        float size = max(1.5, uSize * (0.65 + 0.9 * aRand.x) * (1.0 - 0.45 * p) * uPxScale / max(0.1, -mv.z));
        gl_PointSize = vAlpha > 0.0 ? size : 0.0;
      }
    `,
    fragmentShader: `
      uniform sampler2D uMap;
      uniform vec3 uTint;
      varying vec2 vUv;
      varying float vAlpha;
      varying float vHeat;
      void main() {
        vec2 c = gl_PointCoord - 0.5;
        float d = dot(c, c) * 4.0;
        if (d > 1.0 || vAlpha <= 0.0) discard;
        vec4 tex = texture2D(uMap, vUv);
        if (tex.a < 0.15) discard;
        vec3 col = mix(tex.rgb, uTint, 0.35 + 0.3 * vHeat) * (1.15 + 0.8 * vHeat);
        gl_FragColor = vec4(col, vAlpha * (1.0 - d) * 0.95);
      }
    `,
    transparent: true,
    blending: THREE.AdditiveBlending,
    depthWrite: false,
    fog: false,
    toneMapped: false,
  });

  const points = new THREE.Points(geo, mat);
  points.name = 'PanelDissolveSand';
  points.frustumCulled = false;
  points.visible = false;
  points.renderOrder = 6;

  return {
    points,
    count: total,
    /** eased: 0..1 (панель цела → рассеяна). Включает/выключает отрисовку частиц, чтобы вне анимации они ничего не стоили. */
    setProgress(eased, t, pxScale) {
      mat.uniforms.uDissolve.value = eased;
      mat.uniforms.uTime.value = t;
      if (pxScale > 0) mat.uniforms.uPxScale.value = pxScale;
      points.visible = eased > 0.001 && eased < 0.999;
    },
    dispose() {
      geo.dispose();
      mat.dispose();
    },
  };
}
