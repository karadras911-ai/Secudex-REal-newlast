// Сцена «Финансовая гарантия»:
// 1) Прецизионный индустриально-голографический посадочный квадрат на координатном полу (minY = 0, без левитации):
//    - 4 подвижных скошенных титановых угловых захвата (InstancedMesh = 1 draw call);
//    - центральное низкопрофильное гнездо-колыбель с хромированной окантовкой (2 merged draw calls);
//    - аналитический антиалиасинговый GPU-шейдер поля квадрата с импульсом посадки и схождением энергии (1 draw call).
// 2) Артикулированное металлическое капсульное зерно (готово к будущей анимации развёртывания!):
//    - внутреннее тёмно-титановое ядро + тонкие светящиеся микро-швы (2 draw calls);
//    - 4 твёрдотельных изогнутых титаново-хромовых лепестка-створки с толщиной стенки (4 draw calls);
//    - 2 фрезерованных хромовых торцевых колпачка (2 draw calls);
//    - центральное стопорное кольцо-замок с поворотом на 45° (1 draw call).
// Оптимизация: 0 аллокаций в update(), 0 динамических CanvasTexture, предпрогревается при старте.
import * as THREE from 'three';
import {
  prepareGeometry,
  mergePreparedGeometries,
  createChamferedBoxGeometry,
  seg,
} from '../core/geometryMerge.js';

const SEED_HALF_LEN = 0.46;
const SEED_MAX_R = 0.255;

function capsuleRadiusAt(normS) {
  const a = Math.min(1, Math.abs(normS));
  return SEED_MAX_R * Math.pow(Math.max(0, 1 - Math.pow(a, 2.55)), 0.44);
}

/**
 * Создаёт один герметичный твёрдотельный изогнутый металлический лепесток-створку капсульного зерна
 * (внешняя полированная поверхность + внутренняя стенка + 4 торцевые кромки с точными нормалями).
 */
function createCapsulePetalGeometry({
  xMin = -0.355,
  xMax = 0.355,
  phiStart = 0.045,
  phiEnd = Math.PI * 0.5 - 0.045,
  thickness = 0.028,
  nx = 12,
  nphi = 7,
} = {}) {
  const positions = [];
  const uvs = [];

  const outerPts = [];
  const innerPts = [];

  for (let i = 0; i <= nx; i++) {
    const u = i / nx;
    const x = xMin + (xMax - xMin) * u;
    const normS = x / SEED_HALF_LEN;
    const rOut = Math.max(0.06, capsuleRadiusAt(normS));
    const rIn = Math.max(0.03, rOut - thickness);
    const oRow = [];
    const iRow = [];
    for (let j = 0; j <= nphi; j++) {
      const v = j / nphi;
      const phi = phiStart + (phiEnd - phiStart) * v;
      // Деликатная гранёная микро-фаска по спинке лепестка для благородных бликов металла
      const spineBoost = 1 + 0.018 * Math.sin(v * Math.PI);
      const cp = Math.cos(phi);
      const sp = Math.sin(phi);
      oRow.push([x, rOut * spineBoost * cp, rOut * spineBoost * sp, u, v]);
      iRow.push([x, rIn * cp, rIn * sp, u, v]);
    }
    outerPts.push(oRow);
    innerPts.push(iRow);
  }

  function pushTri(a, b, c) {
    positions.push(a[0], a[1], a[2], b[0], b[1], b[2], c[0], c[1], c[2]);
    uvs.push(a[3], a[4], b[3], b[4], c[3], c[4]);
  }

  // 1. Внешняя оболочка (нормаль наружу: (d - a) x (b - a) -> (a, d, c), (a, c, b))
  for (let i = 0; i < nx; i++) {
    for (let j = 0; j < nphi; j++) {
      const a = outerPts[i][j];
      const b = outerPts[i + 1][j];
      const c = outerPts[i + 1][j + 1];
      const d = outerPts[i][j + 1];
      pushTri(a, d, c);
      pushTri(a, c, b);
    }
  }

  // 2. Внутренняя стенка (нормаль внутрь)
  for (let i = 0; i < nx; i++) {
    for (let j = 0; j < nphi; j++) {
      const a = innerPts[i][j];
      const b = innerPts[i + 1][j];
      const c = innerPts[i + 1][j + 1];
      const d = innerPts[i][j + 1];
      pushTri(a, c, d);
      pushTri(a, b, c);
    }
  }

  // 3. Боковые продольные кромки (j = 0 и j = nphi)
  for (let i = 0; i < nx; i++) {
    // j = 0 (нормаль в сторону -phi)
    const o0 = outerPts[i][0];
    const o1 = outerPts[i + 1][0];
    const i0 = innerPts[i][0];
    const i1 = innerPts[i + 1][0];
    pushTri(o0, o1, i1);
    pushTri(o0, i1, i0);

    // j = nphi (нормаль в сторону +phi)
    const eo0 = outerPts[i][nphi];
    const eo1 = outerPts[i + 1][nphi];
    const ei0 = innerPts[i][nphi];
    const ei1 = innerPts[i + 1][nphi];
    pushTri(eo0, ei1, eo1);
    pushTri(eo0, ei0, ei1);
  }

  // 4. Торцевые кромки (i = 0 -> -X, i = nx -> +X)
  for (let j = 0; j < nphi; j++) {
    // i = 0 (нормаль -X)
    const o0 = outerPts[0][j];
    const o1 = outerPts[0][j + 1];
    const i0 = innerPts[0][j];
    const i1 = innerPts[0][j + 1];
    pushTri(o0, i1, o1);
    pushTri(o0, i0, i1);

    // i = nx (нормаль +X)
    const ro0 = outerPts[nx][j];
    const ro1 = outerPts[nx][j + 1];
    const ri0 = innerPts[nx][j];
    const ri1 = innerPts[nx][j + 1];
    pushTri(ro0, ro1, ri1);
    pushTri(ro0, ri1, ri0);
  }

  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
  geo.setAttribute('uv', new THREE.Float32BufferAttribute(uvs, 2));
  geo.computeVertexNormals();
  geo.computeBoundingSphere();
  return geo;
}

/**
 * Создаёт антиалиасинговый процедурный GPU-шейдер посадочного квадрата (без текстур, без муара).
 */
function createLandingSquareFieldMat() {
  return new THREE.ShaderMaterial({
    uniforms: {
      uTime: { value: 0 },
      uReveal: { value: 0 },
      uTouchdownWave: { value: 0 },
      uFold: { value: 0 },
      uLock: { value: 0 },
      uWarmup: { value: 0 },
      uColorMain: { value: new THREE.Color(0x38bdf8) },
      uColorAccent: { value: new THREE.Color(0xe0f2fe) },
      uColorViolet: { value: new THREE.Color(0x8b5cf6) },
    },
    vertexShader: `
      varying vec2 vLocal;
      void main() {
        vLocal = position.xy;
        gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
      }
    `,
    fragmentShader: `
      uniform float uTime;
      uniform float uReveal;
      uniform float uTouchdownWave;
      uniform float uFold;
      uniform float uLock;
      uniform float uWarmup;
      uniform vec3 uColorMain;
      uniform vec3 uColorAccent;
      uniform vec3 uColorViolet;
      varying vec2 vLocal;

      float aaLine(float d, float width) {
        float fw = max(fwidth(d), 0.0015);
        return 1.0 - smoothstep(width, width + fw * 1.6, abs(d));
      }

      void main() {
        if (uReveal <= 0.005) discard;
        vec2 p = vLocal;
        vec2 ap = abs(p);
        float sqDist = max(ap.x, ap.y);
        float rad = length(p);

        // Внешний и внутренний идеальные контуры квадрата
        float outerHalf = 1.44;
        float innerHalf = 1.28;
        float insideMask = 1.0 - smoothstep(outerHalf + 0.04, outerHalf + 0.18, sqDist);
        if (insideMask <= 0.002) discard;

        float borderOuter = aaLine(sqDist - outerHalf, 0.016);
        float borderInner = aaLine(sqDist - innerHalf, 0.007) * 0.72;

        // Угловые световые скобки (усиливаются при фиксации)
        float cornerMask = smoothstep(0.76, 1.05, min(ap.x, ap.y));
        float cornerGlow = aaLine(sqDist - (outerHalf - 0.07), 0.015) * cornerMask * (0.75 + 0.45 * uLock);

        // Тонкая внутренняя 4x4 микро-сетка и диагональные визиры к центру гнезда
        vec2 gridCoord = p / 0.64;
        vec2 gridDist = abs(fract(gridCoord - 0.5) - 0.5) * 0.64;
        float fwG = max(max(fwidth(p.x), fwidth(p.y)), 0.0015);
        float microGrid = max(
          1.0 - smoothstep(0.004, 0.004 + fwG * 1.5, gridDist.x),
          1.0 - smoothstep(0.004, 0.004 + fwG * 1.5, gridDist.y)
        ) * step(sqDist, innerHalf) * 0.22;

        float diagD = abs(ap.x - ap.y) * 0.7071;
        float diagLine = aaLine(diagD, 0.0045) * smoothstep(0.54, 0.68, rad) * (1.0 - smoothstep(1.18, 1.26, sqDist)) * 0.36;

        // Центральный прицельный круг посадки
        float centerRing = aaLine(rad - 0.56, 0.009) * (0.78 + 0.35 * uLock);
        float innerRing = aaLine(rad - 0.34, 0.006) * 0.45;

        // Монотонно расходящаяся квадратная волна при касании помощника
        float tdW = clamp(uTouchdownWave, 0.0, 1.0);
        float tdEnv = sin(tdW * 3.14159265) * (1.0 - tdW * 0.32);
        float tdRing = aaLine(sqDist - mix(0.32, 1.52, tdW), 0.032) * tdEnv * 1.40;

        // Сходящееся кольцо энергии во время складывания в зерно
        float foldRadius = mix(1.22, 0.26, clamp(uFold, 0.0, 1.0));
        float foldEnv = sin(clamp(uFold, 0.0, 1.0) * 3.14159265);
        float foldRing = aaLine(rad - foldRadius, 0.024) * foldEnv * 1.25;

        // Деликатная подложка квадрата + мягкое затемнение прямо под капсульным зерном (контактная опора)
        float padBase = step(sqDist, outerHalf) * 0.18;
        float seedContact = exp(-rad * rad * 9.5) * (0.28 + 0.28 * uLock);
        float breathe = 0.88 + 0.12 * sin(uTime * 2.1);

        float lineSum = (borderOuter + borderInner + cornerGlow + microGrid + diagLine + centerRing + innerRing) * breathe;
        vec3 baseCol = mix(vec3(0.03, 0.07, 0.16), uColorMain, clamp(lineSum * 0.85, 0.0, 1.0));
        baseCol = mix(baseCol, uColorViolet, cornerMask * 0.32);
        baseCol += uColorAccent * (tdRing + foldRing + cornerGlow * 0.35);
        baseCol = mix(baseCol, vec3(0.01, 0.02, 0.06), seedContact * 0.65);

        // Спокойное микро-свечение магнитного гнезда под сложенным зерном + импульс 2-секундного прогрева
        float warmWave = fract(uTime * 1.15);
        float warmRing = aaLine(sqDist - mix(0.26, outerHalf, warmWave), 0.022) * sin(warmWave * 3.14159265) * uWarmup * 1.15;
        float cradleAura = exp(-rad * rad * 18.0) * (0.35 + 0.25 * sin(uTime * 1.8) + uWarmup * 0.55) * uLock;
        baseCol += uColorMain * cradleAura * 0.85;
        baseCol += mix(uColorMain, uColorViolet, 0.35) * warmRing * 0.95;

        float alpha = clamp((padBase + lineSum * 0.78 + tdRing * 0.65 + foldRing * 0.60 + cradleAura * 0.45 + warmRing * 0.50), 0.0, 0.95);
        alpha *= insideMask * uReveal;
        if (alpha < 0.004) discard;
        gl_FragColor = vec4(baseCol, alpha);
      }
    `,
    transparent: true,
    depthWrite: false,
    side: THREE.DoubleSide,
    toneMapped: false,
  });
}

export function createFinancialSeedRig({
  scene,
  metalTex = null,
  metalNormalTex = null,
  pointSpriteTex = null,
  isMobile = false,
} = {}) {
  const root = new THREE.Group();
  root.name = 'SecudexFinancialSeedRig';
  root.visible = false;
  scene.add(root);

  // =========================================================================
  // 1. МАТЕРИАЛЫ (высококлассный авиакосмический титан и жидкий хром под PMREM)
  // =========================================================================
  const darkTitaniumMat = new THREE.MeshStandardMaterial({
    color: 0xffffff,
    vertexColors: true,
    roughness: 0.34,
    metalness: 0.82,
    ...(metalNormalTex ? { normalMap: metalNormalTex, normalScale: new THREE.Vector2(0.22, 0.22) } : {}),
    ...(metalTex ? { roughnessMap: metalTex } : {}),
    envMapIntensity: 1.55,
  });

  const chromeTrimMat = new THREE.MeshStandardMaterial({
    color: 0xdbe7f5,
    roughness: 0.16,
    metalness: 0.94,
    ...(metalNormalTex ? { normalMap: metalNormalTex, normalScale: new THREE.Vector2(0.14, 0.14) } : {}),
    envMapIntensity: 2.05,
  });

  // Основной металл лепестков капсульного зерна: сатиновый фрезерованный платино-титан
  const seedPetalMat = new THREE.MeshStandardMaterial({
    color: 0xd6e1ee,
    roughness: 0.19,
    metalness: 0.93,
    ...(metalNormalTex ? { normalMap: metalNormalTex, normalScale: new THREE.Vector2(0.16, 0.16) } : {}),
    ...(metalTex ? { roughnessMap: metalTex } : {}),
    envMapIntensity: 2.15,
  });

  // Полированный жидкий хром для торцевых колпачков и стопорного кольца-замка
  const seedChromeMat = new THREE.MeshStandardMaterial({
    color: 0xeef5fc,
    roughness: 0.11,
    metalness: 0.97,
    envMapIntensity: 2.30,
  });

  // Внутренний тёмный титановый сердечник капсулы
  const seedCoreMat = new THREE.MeshStandardMaterial({
    color: 0x162033,
    roughness: 0.28,
    metalness: 0.86,
    envMapIntensity: 1.45,
  });

  // Холодный сапфирово-ледяной светящийся микро-шов внутри зерна
  const seedGlowMat = new THREE.MeshBasicMaterial({
    color: 0x7dd3fc,
    transparent: true,
    opacity: 0.92,
    toneMapped: false,
  });

  // =========================================================================
  // 2. ПОСАДОЧНЫЙ КВАДРАТ (строго на полу y = 0, без левитации)
  // =========================================================================
  const squareGroup = new THREE.Group();
  squareGroup.name = 'FinancialLandingSquare';
  root.add(squareGroup);

  const _m = new THREE.Matrix4();
  const _q = new THREE.Quaternion();
  const _e = new THREE.Euler();
  const _p = new THREE.Vector3();
  const _s = new THREE.Vector3(1, 1, 1);

  function pushGeo(bucket, geo, px = 0, py = 0, pz = 0, rx = 0, ry = 0, rz = 0, vColor = null) {
    _e.set(rx, ry, rz);
    _q.setFromEuler(_e);
    _p.set(px, py, pz);
    _s.set(1, 1, 1);
    _m.compose(_p, _q, _s);
    bucket.push(prepareGeometry(geo, _m, vColor));
    geo.dispose();
  }

  // 2.1 Поле квадрата (1 процедурный антиалиасинговый шейдер-меш)
  const squareFieldMat = createLandingSquareFieldMat();
  const squareFieldMesh = new THREE.Mesh(new THREE.PlaneGeometry(3.46, 3.46), squareFieldMat);
  squareFieldMesh.name = 'FinancialSquareField';
  squareFieldMesh.rotation.x = -Math.PI / 2;
  squareFieldMesh.position.y = 0.008;
  squareGroup.add(squareFieldMesh);

  // 2.2 Центральное низкопрофильное гнездо-колыбель и бортики (2 merged меша: тёмный титан + хром)
  const cradleDarkParts = [];
  const cradleChromeParts = [];

  // Низкое 8-гранное основание колыбели (ровно от y = 0 вверх)
  pushGeo(cradleDarkParts, new THREE.CylinderGeometry(0.56, 0.64, 0.046, 8), 0, 0.023, 0, 0, Math.PI / 8, 0, 0x0f172a);
  pushGeo(cradleDarkParts, new THREE.CylinderGeometry(0.42, 0.48, 0.032, 8), 0, 0.056, 0, 0, Math.PI / 8, 0, 0x16223a);
  // Две боковые опоры-ложемента под горизонтальное капсульное зерно (x = ±0.24)
  for (const sx of [-0.235, 0.235]) {
    pushGeo(
      cradleDarkParts,
      createChamferedBoxGeometry(0.088, 0.085, 0.28, { corner: 0.016, edge: 0.008 }),
      sx, 0.078, 0, 0, 0, 0, 0x1e2c48
    );
    pushGeo(
      cradleChromeParts,
      createChamferedBoxGeometry(0.044, 0.024, 0.24, { corner: 0.008, edge: 0.004 }),
      sx, 0.122, 0
    );
  }
  // 4 невысоких титановых направляющих ребра по сторонам квадрата (y >= 0)
  for (let side = 0; side < 4; side++) {
    const a = side * (Math.PI * 0.5);
    const rx = Math.sin(a) * 1.44;
    const rz = Math.cos(a) * 1.44;
    pushGeo(
      cradleDarkParts,
      createChamferedBoxGeometry(1.18, 0.042, 0.092, { corner: 0.014, edge: 0.007 }),
      rx, 0.021, rz, 0, a, 0, 0x131d33
    );
    pushGeo(
      cradleChromeParts,
      createChamferedBoxGeometry(0.68, 0.018, 0.036, { corner: 0.006, edge: 0.003 }),
      rx, 0.046, rz, 0, a, 0
    );
  }
  // Хромированный кольцевой кант вокруг гнезда
  pushGeo(cradleChromeParts, new THREE.TorusGeometry(0.46, 0.016, 8, 24), 0, 0.068, 0, Math.PI / 2, 0, 0);

  const cradleBodyMesh = new THREE.Mesh(mergePreparedGeometries(cradleDarkParts), darkTitaniumMat);
  cradleBodyMesh.name = 'FinancialSquareCradleBody';
  const cradleChromeMesh = new THREE.Mesh(mergePreparedGeometries(cradleChromeParts), chromeTrimMat);
  cradleChromeMesh.name = 'FinancialSquareCradleChrome';
  squareGroup.add(cradleBodyMesh, cradleChromeMesh);

  // 2.3 Четыре подвижных L-образных угловых захвата квадрата (InstancedMesh = 1 draw call!)
  const clampParts = [];
  // Угловая ступенчатая титановая скоба (низ строго в y = 0)
  pushGeo(clampParts, createChamferedBoxGeometry(0.56, 0.11, 0.14, { corner: 0.02, edge: 0.01 }), -0.21, 0.055, 0, 0, 0, 0, 0x182542);
  pushGeo(clampParts, createChamferedBoxGeometry(0.14, 0.11, 0.56, { corner: 0.02, edge: 0.01 }), 0, 0.055, -0.21, 0, 0, 0, 0x182542);
  pushGeo(clampParts, createChamferedBoxGeometry(0.24, 0.15, 0.24, { corner: 0.03, edge: 0.014 }), 0.01, 0.075, 0.01, 0, 0, 0, 0x24365a);
  const clampGeo = mergePreparedGeometries(clampParts);
  const cornerClampsInst = new THREE.InstancedMesh(clampGeo, darkTitaniumMat, 4);
  cornerClampsInst.name = 'FinancialSquareCornerClamps';
  cornerClampsInst.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
  squareGroup.add(cornerClampsInst);

  const CORNER_DEFS = [
    { sx: 1, sz: 1, rotY: 0 },
    { sx: -1, sz: 1, rotY: -Math.PI * 0.5 },
    { sx: -1, sz: -1, rotY: Math.PI },
    { sx: 1, sz: -1, rotY: Math.PI * 0.5 },
  ];
  const _clampDummy = new THREE.Object3D();

  // =========================================================================
  // 3. АРТИКУЛИРОВАННОЕ МЕТАЛЛИЧЕСКОЕ КАПСУЛЬНОЕ ЗЕРНО (y = 0.34 над полом)
  // =========================================================================
  const seedGroup = new THREE.Group();
  seedGroup.name = 'FinancialMetallicCapsuleSeed';
  seedGroup.position.set(0, 0.34, 0);
  seedGroup.visible = false;
  root.add(seedGroup);

  // 3.1 Внутренний тёмно-титановый сердечник капсулы (LatheGeometry, повёрнута вдоль X)
  const coreProfile = [];
  const coreSteps = seg(14, 10);
  for (let i = 0; i <= coreSteps; i++) {
    const s = -1 + (2 * i) / coreSteps;
    const x = s * 0.405;
    const r = Math.max(0.004, capsuleRadiusAt(s) * 0.83);
    coreProfile.push(new THREE.Vector2(r, x));
  }
  const coreLatheGeo = new THREE.LatheGeometry(coreProfile, seg(24, 18));
  coreLatheGeo.rotateZ(-Math.PI * 0.5);
  const seedCoreMesh = new THREE.Mesh(coreLatheGeo, seedCoreMat);
  seedCoreMesh.name = 'FinancialSeedInnerCore';
  seedGroup.add(seedCoreMesh);

  // 3.2 Тонкие светящиеся микро-швы на сердечнике (1 merged draw call: экватор + 4 продольные жилы)
  const seamGlowParts = [];
  pushGeo(seamGlowParts, new THREE.TorusGeometry(0.214, 0.0085, 8, seg(28, 20)), 0, 0, 0, 0, Math.PI * 0.5, 0);
  for (let k = 0; k < 4; k++) {
    const a = k * (Math.PI * 0.5);
    pushGeo(
      seamGlowParts,
      new THREE.BoxGeometry(0.66, 0.011, 0.011),
      0, Math.cos(a) * 0.212, Math.sin(a) * 0.212,
      a, 0, 0
    );
  }
  const seedGlowMesh = new THREE.Mesh(mergePreparedGeometries(seamGlowParts), seedGlowMat);
  seedGlowMesh.name = 'FinancialSeedEnergySeams';
  seedGroup.add(seedGlowMesh);

  // 3.3 Четыре твёрдотельных изогнутых металлических лепестка-створки (45°, 135°, 225°, 315° в плоскости YZ)
  const petalEntries = [];
  const seamHalfGap = 0.036;
  const petalNx = isMobile ? 10 : 14;
  const petalNphi = isMobile ? 6 : 8;

  for (let i = 0; i < 4; i++) {
    const phi0 = i * (Math.PI * 0.5) + seamHalfGap;
    const phi1 = (i + 1) * (Math.PI * 0.5) - seamHalfGap;
    const midPhi = (phi0 + phi1) * 0.5;
    const pGeo = createCapsulePetalGeometry({
      xMin: -0.352,
      xMax: 0.352,
      phiStart: phi0,
      phiEnd: phi1,
      thickness: 0.030,
      nx: petalNx,
      nphi: petalNphi,
    });
    const pMesh = new THREE.Mesh(pGeo, seedPetalMat);
    pMesh.name = `FinancialSeedPetal_${i}`;
    seedGroup.add(pMesh);
    petalEntries.push({
      mesh: pMesh,
      dirY: Math.cos(midPhi),
      dirZ: Math.sin(midPhi),
      midPhi,
    });
  }

  // 3.4 Два фрезерованных хромовых торцевых колпачка-наконечника (левый -X и правый +X)
  // Точки идут строго снизу вверх (y возрастает 0.348 -> 0.478) для наружных нормалей LatheGeometry
  function createPolarCapGeometry(signX) {
    const pts = [
      new THREE.Vector2(0.002, 0.348),
      new THREE.Vector2(0.164, 0.348),
      new THREE.Vector2(0.204, 0.354),
      new THREE.Vector2(0.184, 0.382),
      new THREE.Vector2(0.162, 0.394), // микро-канавка фрезеровки
      new THREE.Vector2(0.168, 0.402),
      new THREE.Vector2(0.128, 0.440),
      new THREE.Vector2(0.068, 0.468),
      new THREE.Vector2(0.002, 0.478),
    ];
    const geo = new THREE.LatheGeometry(pts, seg(26, 18));
    geo.rotateZ(signX > 0 ? -Math.PI * 0.5 : Math.PI * 0.5);
    return geo;
  }
  const polarCapLeft = new THREE.Mesh(createPolarCapGeometry(-1), seedChromeMat);
  polarCapLeft.name = 'FinancialSeedPolarCapLeft';
  const polarCapRight = new THREE.Mesh(createPolarCapGeometry(1), seedChromeMat);
  polarCapRight.name = 'FinancialSeedPolarCapRight';
  seedGroup.add(polarCapLeft, polarCapRight);

  // 3.5 Центральное фрезерованное стопорное кольцо-замок (1 merged draw call)
  const ringParts = [];
  const lockRingMain = new THREE.CylinderGeometry(0.264, 0.264, 0.066, seg(28, 20), 1, true);
  pushGeo(ringParts, lockRingMain, 0, 0, 0, 0, 0, Math.PI * 0.5);
  pushGeo(ringParts, new THREE.TorusGeometry(0.263, 0.011, 8, seg(28, 20)), -0.032, 0, 0, 0, Math.PI * 0.5, 0);
  pushGeo(ringParts, new THREE.TorusGeometry(0.263, 0.011, 8, seg(28, 20)), 0.032, 0, 0, 0, Math.PI * 0.5, 0);
  // 4 прецизионных упора-фиксатора по окружности кольца
  for (let k = 0; k < 4; k++) {
    const a = k * (Math.PI * 0.5);
    pushGeo(
      ringParts,
      createChamferedBoxGeometry(0.078, 0.032, 0.044, { corner: 0.006, edge: 0.003 }),
      0, Math.cos(a) * 0.265, Math.sin(a) * 0.265,
      a, 0, 0
    );
  }
  const lockRingMesh = new THREE.Mesh(mergePreparedGeometries(ringParts), seedChromeMat);
  lockRingMesh.name = 'FinancialSeedLockRing';
  seedGroup.add(lockRingMesh);

  // 3.6 Кратковременная оптическая вспышка смыкания створок (скрыта в покое -> 0 лишнего overdraw)
  const seamFlareMat = new THREE.SpriteMaterial({
    map: pointSpriteTex || null,
    color: 0xbae6fd,
    transparent: true,
    opacity: 0,
    blending: THREE.AdditiveBlending,
    depthWrite: false,
    fog: false,
  });
  const seamFlareSprite = new THREE.Sprite(seamFlareMat);
  seamFlareSprite.name = 'FinancialSeedSeamFlare';
  seamFlareSprite.visible = false;
  seedGroup.add(seamFlareSprite);

  // =========================================================================
  // 4. ПОКАДРОВОЕ ОБНОВЛЕНИЕ (0 аллокаций)
  // =========================================================================
  function setAnchor(anchor) {
    if (!anchor) return;
    root.position.set(anchor.squareX, anchor.squareY, anchor.squareZ);
    root.rotation.set(0, anchor.facingYaw, 0);
  }

  function hide() {
    root.visible = false;
    seedGroup.visible = false;
    seamFlareSprite.visible = false;
  }

  function update(finState, t = 0) {
    if (!finState || finState.squareReveal <= 0.005) {
      root.visible = false;
      return;
    }

    const time = Number.isFinite(t) ? t : 0;
    const rev = finState.squareReveal;
    const lock = finState.squareLock || 0;
    const tdWave = finState.touchdownWave || 0;
    const fold = finState.foldProgress || 0;
    const warmup = finState.warmupEase || 0;
    const unfold = finState.seedUnfold || 0;

    root.visible = true;

    // 1) Обновляем посадочный квадрат и 4 скользящих угловых захвата
    squareFieldMat.uniforms.uTime.value = time;
    squareFieldMat.uniforms.uReveal.value = rev;
    squareFieldMat.uniforms.uTouchdownWave.value = tdWave;
    squareFieldMat.uniforms.uFold.value = fold;
    squareFieldMat.uniforms.uLock.value = lock;
    squareFieldMat.uniforms.uWarmup.value = warmup * (1 - unfold);

    const cradleSc = 0.20 + 0.80 * rev;
    cradleBodyMesh.scale.set(cradleSc, rev, cradleSc);
    cradleChromeMesh.scale.set(cradleSc, rev, cradleSc);

    const clampDist = 1.44 + (1 - rev) * 0.42 - lock * 0.055 + unfold * 0.36;
    const clampScale = Math.max(0.01, rev);
    for (let i = 0; i < 4; i++) {
      const def = CORNER_DEFS[i];
      _clampDummy.position.set(def.sx * clampDist, 0, def.sz * clampDist);
      _clampDummy.rotation.set(0, def.rotY, 0);
      _clampDummy.scale.set(clampScale, clampScale, clampScale);
      _clampDummy.updateMatrix();
      cornerClampsInst.setMatrixAt(i, _clampDummy.matrix);
    }
    cornerClampsInst.instanceMatrix.needsUpdate = true;

    // 2) Обновляем артикулированное металлическое капсульное зерно
    const showSeed = Boolean(finState.seedVisible) && (finState.seedReveal || 0) > 0.01;
    seedGroup.visible = showSeed;
    if (!showSeed) {
      seamFlareSprite.visible = false;
      return;
    }

    const sRev = finState.seedReveal || 0;
    const pClose = finState.petalClose || 0;
    const cLock = finState.capLock || 0;
    const rLock = finState.ringLock || 0;
    const flash = finState.seamFlash || 0;

    // Посадка зерна строго в центре гнезда (y = 0.34, без левитации!) + лёгкий подъём на старте раскрытия
    const settleLift = (1 - pClose) * 0.14 + unfold * 0.12;
    const warmVibe = warmup > 0 && unfold <= 0.01
      ? Math.sin(time * (18 + warmup * 26)) * 0.008 * warmup
      : 0;
    seedGroup.position.set(0, 0.34 + settleLift + warmVibe, 0);
    const seedSc = (0.32 + 0.68 * sRev) * (1 + unfold * 0.26);
    seedGroup.scale.setScalar(seedSc);
    seedGroup.rotation.set(0.06 * rLock, (1 - pClose) * 0.42 + unfold * 0.35, 0);

    // 4 изогнутых металлических лепестка смыкаются вокруг сердечника (а при трансформации — раскрываются наружу)
    const openSpread = (1 - pClose) * (0.44 + unfold * 0.28);
    const openTilt = (1 - pClose) * (0.20 + unfold * 0.22);
    for (let i = 0; i < 4; i++) {
      const pe = petalEntries[i];
      pe.mesh.position.set(0, pe.dirY * openSpread, pe.dirZ * openSpread);
      pe.mesh.rotation.set(openTilt * (i % 2 === 0 ? 1 : -1), 0, 0);
      pe.mesh.scale.setScalar(0.84 + 0.16 * pClose);
    }

    // 2 хромовых торцевых колпачка задвигаются вдоль оси X и запирают лепестки
    const capSlide = (1 - cLock) * (0.25 + unfold * 0.18);
    polarCapLeft.position.set(-capSlide, 0, 0);
    polarCapRight.position.set(capSlide, 0, 0);
    const capSc = Math.max(0.01, Math.min(1, sRev * 1.15));
    polarCapLeft.scale.setScalar(capSc);
    polarCapRight.scale.setScalar(capSc);

    // Центральное стопорное кольцо-замок проворачивается на 45° и фиксирует капсулу
    lockRingMesh.rotation.set(rLock * (Math.PI * 0.25), 0, 0);
    const ringSc = 0.72 + 0.28 * Math.min(1, cLock * 1.2 + rLock * 0.3);
    lockRingMesh.scale.set(0.6 + 0.4 * rLock, ringSc, ringSc);

    // Спокойное «дыхание» скрытой энергии в тонких микро-швах зерна (+ усиление в 2с прогреве)
    const idlePulse = 0.52 + 0.18 * Math.sin(time * (1.9 + warmup * 4.5)) + warmup * 0.34;
    seedGlowMat.opacity = Math.min(1, idlePulse + flash * 0.55);

    // Кратковременная оптическая вспышка смыкания створок и щелчка замка
    if (flash > 0.02) {
      seamFlareSprite.visible = true;
      seamFlareMat.opacity = flash * 0.78;
      const fSc = 0.55 + flash * 1.35;
      seamFlareSprite.scale.set(fSc * 1.45, fSc * 0.85, 1);
    } else {
      seamFlareSprite.visible = false;
    }
  }

  return {
    root,
    squareGroup,
    squareFieldMesh,
    cradleBodyMesh,
    cradleChromeMesh,
    cornerClampsInst,
    seedGroup,
    seedCoreMesh,
    seedGlowMesh,
    petalMeshes: petalEntries.map((p) => p.mesh),
    polarCapLeft,
    polarCapRight,
    lockRingMesh,
    setAnchor,
    hide,
    update,
  };
}
