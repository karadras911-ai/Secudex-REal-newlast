import * as THREE from 'three';
import { CONTRACT_PAGES } from '../config/contractData.js';
import { configureCrispTexture, configureUiTextTexture, createBeamFalloffTex, createCloudOrbTex, createScanGlowTex } from '../core/textures.js';
import { prepareGeometry, mergePreparedGeometries, createChamferedBoxGeometry } from '../core/geometryMerge.js';
import { createGpuCloudMat, createVolumetricBeamMat } from '../core/shaders.js';
import {
  getPagePairIndices,
  CONTRACT_TUNNEL_START_Z,
  CONTRACT_PORTAL_Z,
  CONTRACT_TARGET_Z,
} from '../stages/timelineMath.js';

function createPageEdgesTex(maxAnisotropy = 4) {
  const c = document.createElement('canvas');
  c.width = 96;
  c.height = 128;
  const ctx = c.getContext('2d');
  ctx.fillStyle = '#e5dece';
  ctx.fillRect(0, 0, 96, 128);
  for (let x = 2; x < 96; x += 5) {
    ctx.fillStyle = x % 10 === 0 ? '#78716c' : '#f5f0e4';
    ctx.fillRect(x, 0, 1.6, 128);
  }
  const tex = new THREE.CanvasTexture(c);
  tex.wrapS = tex.wrapT = THREE.RepeatWrapping;
  return configureCrispTexture(tex, maxAnisotropy, true);
}

function renderContractPageTexture(pageData, totalPages, maxAnisotropy, lightTextures = false) {
  const c = document.createElement('canvas');
  c.width = lightTextures ? 1024 : 2048;
  c.height = lightTextures ? 1448 : 2896;
  const ctx = c.getContext('2d');
  const w = c.width;
  const h = c.height;

  ctx.save();
  ctx.scale(w / 1536, h / 2176);
  const vw = 1536;
  const vh = 2176;

  // Чистая матовая архивная бумага высокой чёткости без шумового зерна
  const grad = ctx.createLinearGradient(0, 0, vw, vh);
  grad.addColorStop(0, '#fbf9f4');
  grad.addColorStop(0.55, '#f4efe3');
  grad.addColorStop(1, '#eae3d3');
  ctx.fillStyle = grad;
  ctx.fillRect(0, 0, vw, vh);

  ctx.save();
  ctx.translate(vw / 2, vh / 2);
  ctx.rotate(-0.55);
  ctx.fillStyle = 'rgba(30, 58, 138, 0.022)';
  ctx.font = '900 162px "Segoe UI", Arial, sans-serif';
  ctx.textAlign = 'center';
  ctx.fillText('SECUDEX AUDIT', 0, -205);
  ctx.fillText('884-СД // LEGAL', 0, 235);
  ctx.restore();

  ctx.strokeStyle = '#000000';
  ctx.lineWidth = 7;
  ctx.strokeRect(58, 58, vw - 116, vh - 116);
  ctx.lineWidth = 3;
  ctx.strokeRect(76, 76, vw - 152, vh - 152);

  const tabY = 268 + (pageData.pageNum - 1) * 276;
  ctx.fillStyle = '#0f172a';
  ctx.fillRect(vw - 94, tabY, 94, 198);
  ctx.fillStyle = '#38bdf8';
  ctx.fillRect(vw - 94, tabY, 10, 198);
  ctx.save();
  ctx.translate(vw - 44, tabY + 99);
  ctx.rotate(-Math.PI / 2);
  ctx.fillStyle = '#ffffff';
  ctx.font = '900 34px monospace';
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.fillText(`ЛИСТ 0${pageData.pageNum}`, 0, 0);
  ctx.restore();

  for (let r = 0; r < 6; r++) {
    for (let col = 0; col < 6; col++) {
      if ((r * 7 + col * 3 + pageData.pageNum) % 2 === 0) {
        ctx.fillStyle = '#000000';
        ctx.fillRect(vw - 226 + col * 18, 108 + r * 18, 13, 13);
      }
    }
  }
  ctx.fillStyle = '#000000';
  ctx.font = '900 28px monospace';
  ctx.textAlign = 'left';
  ctx.fillText(`DOC:238-P${pageData.pageNum}`, 114, 138);

  ctx.fillStyle = '#000000';
  ctx.textAlign = 'center';
  ctx.font = '900 62px "Segoe UI", Arial, sans-serif';
  ctx.fillText(pageData.header, vw / 2 - 18, 224);

  ctx.font = '800 36px "Segoe UI", Arial, sans-serif';
  ctx.fillStyle = '#0f172a';
  ctx.fillText(
    `Договор поставки № 238 от 25.12.2026г • 650 000 ₽ • Стр. ${pageData.pageNum}/${totalPages}`,
    vw / 2 - 18,
    292
  );

  ctx.strokeStyle = '#020617';
  ctx.lineWidth = 5;
  ctx.beginPath();
  ctx.moveTo(120, 336);
  ctx.lineTo(vw - 152, 336);
  ctx.stroke();

  ctx.textAlign = 'left';
  const bodyLines = [
    '§ 1. ОБЩИЕ ПОЛОЖЕНИЯ И КОНТУР:',
    'Лист передаётся в ИИ-контур для извлечения обязательств.',
    '',
    `§ 2. КЛЮЧЕВОЙ ПУНКТ (${pageData.riskCode}):`,
    pageData.clause,
    '',
    '§ 3. ОТВЕТСТВЕННОСТЬ И АРХИВ:',
    'Данные проверяются ИИ-агентами перед передачей Флагману.',
  ];
  let y = 418;
  bodyLines.forEach((line, idx) => {
    const isRiskTitle = idx === 3;
    const isRiskBody = idx === 4;
    const isSectionHead = idx === 0 || idx === 6;
    ctx.font = (isRiskTitle || isRiskBody || isSectionHead)
      ? '900 47px "Segoe UI", Arial, sans-serif'
      : '800 43px "Segoe UI", Arial, sans-serif';
    ctx.fillStyle = isRiskTitle ? '#881337' : '#000000';
    const words = line.split(' ');
    let cur = '';
    for (const word of words) {
      if ((cur + word).length > 33) {
        ctx.fillText(cur.trim(), 124, y);
        cur = word + ' ';
        y += 62;
      } else {
        cur += word + ' ';
      }
    }
    if (cur.trim()) ctx.fillText(cur.trim(), 124, y);
    y += line ? 72 : 24;
  });

  ctx.fillStyle = 'rgba(225, 29, 72, 0.12)';
  ctx.strokeStyle = '#9f1239';
  ctx.lineWidth = 7;
  ctx.fillRect(120, 1292, vw - 260, 240);
  ctx.strokeRect(120, 1292, vw - 260, 240);
  // Контрастная плашка заголовка угрозы с белым текстом
  ctx.fillStyle = '#9f1239';
  ctx.fillRect(120, 1292, vw - 260, 82);
  ctx.fillStyle = '#ffffff';
  ctx.font = '900 42px monospace';
  ctx.fillText(`УГРОЗА • ${pageData.riskCode} • [${pageData.severity}]`, 156, 1348);
  ctx.fillStyle = '#000000';
  ctx.font = '900 46px "Segoe UI", Arial, sans-serif';
  ctx.fillText(pageData.riskText, 156, 1456);

  ctx.save();
  ctx.translate(364, 1824);
  ctx.strokeStyle = 'rgba(29, 78, 216, 0.96)';
  ctx.lineWidth = 7.5;
  ctx.beginPath();
  ctx.arc(0, 0, 124, 0, Math.PI * 2);
  ctx.stroke();
  ctx.lineWidth = 3.5;
  ctx.setLineDash([9, 5]);
  ctx.beginPath();
  ctx.arc(0, 0, 106, 0, Math.PI * 2);
  ctx.stroke();
  ctx.setLineDash([]);
  ctx.font = '800 32px "Segoe UI", Arial, sans-serif';
  ctx.fillStyle = 'rgba(29, 78, 216, 0.98)';
  ctx.textAlign = 'center';
  ctx.fillText('SECUDEX', 0, -12);
  ctx.font = '800 26px monospace';
  ctx.fillText(`ЛИСТ 0${pageData.pageNum}/0${totalPages}`, 0, 26);
  ctx.restore();

  ctx.strokeStyle = '#1e3a8a';
  ctx.lineWidth = 7;
  ctx.beginPath();
  ctx.moveTo(912, 1836);
  ctx.bezierCurveTo(988, 1712, 1094, 1912, 1222, 1778);
  ctx.bezierCurveTo(1256, 1748, 1290, 1808, 1338, 1790);
  ctx.stroke();

  ctx.fillStyle = '#0f172a';
  ctx.font = '800 31px monospace';
  ctx.textAlign = 'right';
  ctx.fillText(`Стр. ${pageData.pageNum} / ${totalPages}`, vw - 134, vh - 104);
  ctx.restore();

  // Мипмапы включены и для облегчённых текстур: лист на экране в несколько раз меньше холста,
  // без мипмапов буквы рябят и «сыплются». Пирамида строится один раз при загрузке, в кадре ничего не стоит.
  const tex = new THREE.CanvasTexture(c);
  return configureUiTextTexture(tex, maxAnisotropy, true);
}

function renderArchiveCompleteTexture(maxAnisotropy, lightTextures = false) {
  const c = document.createElement('canvas');
  c.width = lightTextures ? 512 : 768;
  c.height = lightTextures ? 684 : 1024;
  const ctx = c.getContext('2d');
  const w = 768;
  const h = 1024;
  ctx.save();
  ctx.scale(c.width / w, c.height / h);

  ctx.fillStyle = '#0c1322';
  ctx.fillRect(0, 0, w, h);
  ctx.strokeStyle = 'rgba(56, 189, 248, 0.55)';
  ctx.lineWidth = 4;
  ctx.strokeRect(24, 24, w - 48, h - 48);

  ctx.strokeStyle = 'rgba(56, 189, 248, 0.14)';
  ctx.lineWidth = 2;
  for (let y = 80; y < h - 80; y += 64) {
    ctx.beginPath();
    ctx.moveTo(40, y);
    ctx.lineTo(w - 40, y);
    ctx.stroke();
  }

  ctx.fillStyle = '#38bdf8';
  ctx.textAlign = 'center';
  ctx.font = 'bold 34px monospace';
  ctx.fillText('SECUDEX // КОНТУР ОЧИЩЕН', w / 2, h / 2 - 42);
  ctx.fillStyle = '#e2e8f0';
  ctx.font = 'bold 28px Arial, sans-serif';
  ctx.fillText('АРХИВ ЗАВЕРШЁН (5 / 5)', w / 2, h / 2 + 12);
  ctx.fillStyle = '#94a3b8';
  ctx.font = 'bold 22px monospace';
  ctx.fillText('ДАННЫЕ ЗАГРУЖЕНЫ В НАКОПИТЕЛЬ 100%', w / 2, h / 2 + 64);
  ctx.restore();

  const tex = new THREE.CanvasTexture(c);
  return configureUiTextTexture(tex, maxAnisotropy, true);
}

export function createContractRig(scene, maxAnisotropy, lightTextures = false) {
  const contractPivot = new THREE.Group();
  contractPivot.position.set(0, 0.1, 0.15);
  contractPivot.visible = false;
  scene.add(contractPivot);

  const pageEdgesTex = createPageEdgesTex(maxAnisotropy);

  // Предварительная генерация и кэш текстур всех 5 листов договора (без задержек при перелистывании и без пустого белого листа)
  const pageTextures = CONTRACT_PAGES.map(page =>
    renderContractPageTexture(page, CONTRACT_PAGES.length, maxAnisotropy, lightTextures)
  );
  const archiveCompleteTex = renderArchiveCompleteTexture(maxAnisotropy, lightTextures);

  // Абсолютно плоская поверхность листа без микро-шума нормалей для кристальной чёткости шрифта
  const pageGeo = new THREE.PlaneGeometry(2.26, 3.20, 8, 10);
  const pPos = pageGeo.attributes.position;
  for (let i = 0; i < pPos.count; i++) {
    const px = pPos.getX(i);
    const u = (px + 1.13) / 2.26;
    const bow = Math.sin(u * Math.PI) * 0.005;
    pPos.setZ(i, bow);
  }
  pageGeo.computeVertexNormals();

  // Текущий активный лист с шейдером сканирующей материализации в фазе подачи (uReveal).
  // Матовая бумага (metalness = 0) использует диффузный MeshLambertMaterial вместо PBR+PMREM,
  // чтобы не компилировать 450-строчный CubeUV+GGX шейдер ради матовой бумаги (убирает фриз 1.3 с на Intel UHD).
  const pageMat = new THREE.MeshLambertMaterial({
    map: pageTextures[0],
    emissive: 0xf4efe4,
    emissiveMap: pageTextures[0],
    emissiveIntensity: 0.045,
    transparent: true,
    side: THREE.DoubleSide,
  });
  pageMat.onBeforeCompile = (shader) => {
    shader.uniforms.uReveal = { value: 1.0 };
    shader.uniforms.uDigitizeProgress = { value: 0.0 };
    shader.uniforms.uDigitizeIntensity = { value: 0.0 };
    shader.uniforms.uDigitizeTime = { value: 0.0 };
    pageMat.userData.shader = shader;
    shader.vertexShader = 'varying vec2 vRevealUv;\n' + shader.vertexShader.replace(
      '#include <begin_vertex>',
      '#include <begin_vertex>\nvRevealUv = uv;\n'
    );
    shader.fragmentShader =
      'uniform float uReveal;\nuniform float uDigitizeProgress;\nuniform float uDigitizeIntensity;\nuniform float uDigitizeTime;\nvarying vec2 vRevealUv;\n'
      + shader.fragmentShader.replace(
        '#include <dithering_fragment>',
        `
        if (uReveal < 0.995) {
          float distEdge = abs(vRevealUv.y - 0.5) * 1.45 + abs(vRevealUv.x - 0.5) * 0.65;
          float thresh = uReveal * 1.18;
          if (distEdge > thresh) discard;
          float edgeGlow = smoothstep(thresh - 0.09, thresh, distEdge);
          gl_FragColor.rgb = mix(gl_FragColor.rgb, vec3(0.28, 0.88, 1.0), edgeGlow * 0.92);
        }
        if (uDigitizeIntensity > 0.004) {
          float sweepCoord = 1.0 - vRevealUv.y;
          float front = mix(-0.18, 1.18, uDigitizeProgress);
          float dFront = sweepCoord - front;
          float scanBand = exp(-pow(dFront * 11.5, 2.0));
          float trailMask = smoothstep(-0.40, -0.02, dFront) * (1.0 - smoothstep(0.0, 0.14, dFront));

          vec2 cellUv = fract(vRevealUv * vec2(26.0, 38.0));
          float gridX = 1.0 - smoothstep(0.04, 0.12, min(cellUv.x, 1.0 - cellUv.x));
          float gridY = 1.0 - smoothstep(0.04, 0.12, min(cellUv.y, 1.0 - cellUv.y));
          float cyberGrid = max(gridX, gridY);

          vec2 cellId = floor(vRevealUv * vec2(26.0, 38.0));
          float cellPulse = fract(sin(dot(cellId, vec2(127.1, 311.7)) + floor(uDigitizeTime * 10.0) * 0.37) * 43758.5453);
          float dataBit = step(0.84, cellPulse) * trailMask;

          float rimDist = min(min(vRevealUv.x, 1.0 - vRevealUv.x), min(vRevealUv.y, 1.0 - vRevealUv.y));
          float pageRim = (1.0 - smoothstep(0.0, 0.032, rimDist)) * uDigitizeIntensity;

          float preMask = smoothstep(-0.06, 0.08, dFront) * uDigitizeIntensity;
          gl_FragColor.rgb = mix(gl_FragColor.rgb, gl_FragColor.rgb * vec3(0.76, 0.88, 1.02), preMask * 0.42);

          vec3 cyanDigital = vec3(0.18, 0.84, 1.0);
          vec3 whiteCore = vec3(0.88, 0.98, 1.0);
          gl_FragColor.rgb = mix(gl_FragColor.rgb, cyanDigital, clamp((cyberGrid * 0.52 * trailMask + pageRim * 0.65) * uDigitizeIntensity, 0.0, 0.82));
          gl_FragColor.rgb += cyanDigital * (dataBit * 0.55 + scanBand * 0.62) * uDigitizeIntensity;
          gl_FragColor.rgb += whiteCore * (scanBand * scanBand * 0.52) * uDigitizeIntensity;
        }
        #include <dithering_fragment>
        `
      );
  };
  pageMat.customProgramCacheKey = () => 'secudex-contract-page-reveal-digitize-v2';
  const pageMesh = new THREE.Mesh(pageGeo, pageMat);
  pageMesh.position.z = 0.062;
  contractPivot.add(pageMesh);

  // Следующий заранее отрендеренный лист строго под текущим (чтобы при уходе текущего в архив не оставался пустой белый лист)
  const nextPageMat = new THREE.MeshLambertMaterial({
    map: pageTextures[1] || archiveCompleteTex,
    emissive: 0xf4efe4,
    emissiveMap: pageTextures[1] || archiveCompleteTex,
    emissiveIntensity: 0.04,
    side: THREE.DoubleSide,
  });
  const nextPageMesh = new THREE.Mesh(pageGeo, nextPageMat);
  nextPageMesh.position.set(0.006, -0.004, 0.048);
  contractPivot.add(nextPageMesh);

  const stackEdgeMat = new THREE.MeshLambertMaterial({
    color: 0xdad2c0, map: pageEdgesTex, emissive: 0xd8d0be, emissiveIntensity: 0.06,
  });
  const stackBlock = new THREE.Mesh(
    createChamferedBoxGeometry(2.26, 3.20, 0.20, { corner: 0.035, edge: 0.016, fitUv: true }),
    stackEdgeMat
  );
  stackBlock.position.set(0.02, -0.015, -0.06);
  contractPivot.add(stackBlock);

  // Веер листов стопки объединён в 1 InstancedMesh с кромкой на GPU (1 draw call вместо 8)
  const fannedMat = new THREE.MeshLambertMaterial({
    color: 0xffffff, emissive: 0xd8cfc0, emissiveIntensity: 0.045, side: THREE.DoubleSide,
  });
  fannedMat.onBeforeCompile = (shader) => {
    shader.vertexShader = 'varying vec2 vFanUv;\n' + shader.vertexShader.replace(
      '#include <begin_vertex>',
      '#include <begin_vertex>\nvFanUv = uv;\n'
    );
    shader.fragmentShader = 'varying vec2 vFanUv;\n' + shader.fragmentShader.replace(
      '#include <dithering_fragment>',
      `
      float fEdge = min(min(vFanUv.x, 1.0 - vFanUv.x), min(vFanUv.y, 1.0 - vFanUv.y));
      float fRim = 1.0 - smoothstep(0.0, 0.012, fEdge);
      gl_FragColor.rgb = mix(gl_FragColor.rgb, vec3(0.39, 0.45, 0.55), fRim * 0.55);
      #include <dithering_fragment>
      `
    );
  };
  fannedMat.customProgramCacheKey = () => 'secudex-contract-fanned';
  const fannedSheetsInst = new THREE.InstancedMesh(new THREE.PlaneGeometry(2.25, 3.18), fannedMat, 4);
  fannedSheetsInst.frustumCulled = false;
  const _fanDummy = new THREE.Object3D();
  const _fanColor = new THREE.Color();
  for (let s = 1; s <= 4; s++) {
    _fanDummy.position.set(0.044 * s, -0.032 * s, -0.14 - 0.036 * s);
    _fanDummy.rotation.set(0, 0.018 * s, -0.014 * s);
    _fanDummy.updateMatrix();
    fannedSheetsInst.setMatrixAt(s - 1, _fanDummy.matrix);
    _fanColor.setHex(s % 2 === 1 ? 0xeae3d4 : 0xd8cfc0);
    fannedSheetsInst.setColorAt(s - 1, _fanColor);
  }
  if (fannedSheetsInst.instanceColor) fannedSheetsInst.instanceColor.needsUpdate = true;
  fannedSheetsInst.instanceMatrix.needsUpdate = true;
  contractPivot.add(fannedSheetsInst);

  // Зажим стопки (хром + неоновый индикатор) объединён в 1 Mesh с атрибутом aClampGlow
  const rawClampBody = createChamferedBoxGeometry(0.14, 0.62, 0.30, { corner: 0.028, edge: 0.014 });
  const clampBodyGeo = prepareGeometry(rawClampBody, null, 0xcbd5e1);
  rawClampBody.dispose();
  const clampGlowMat4 = new THREE.Matrix4().makeTranslation(-0.02, 0, 0);
  const rawClampGlow = createChamferedBoxGeometry(0.055, 0.44, 0.315, { corner: 0.014, edge: 0.008 });
  const clampGlowGeo = prepareGeometry(rawClampGlow, clampGlowMat4, 0x67e8f9);
  rawClampGlow.dispose();
  const bodyGlowAttr = new Float32Array(clampBodyGeo.getAttribute('position').count);
  const stripGlowAttr = new Float32Array(clampGlowGeo.getAttribute('position').count).fill(1.0);
  const mergedClampGeo = mergePreparedGeometries([clampBodyGeo, clampGlowGeo]);
  const combinedGlowAttr = new Float32Array(bodyGlowAttr.length + stripGlowAttr.length);
  combinedGlowAttr.set(bodyGlowAttr, 0);
  combinedGlowAttr.set(stripGlowAttr, bodyGlowAttr.length);
  mergedClampGeo.setAttribute('aClampGlow', new THREE.BufferAttribute(combinedGlowAttr, 1));

  const clampMat = new THREE.MeshStandardMaterial({
    color: 0xffffff, vertexColors: true, roughness: 0.28, metalness: 0.90,
  });
  clampMat.onBeforeCompile = (shader) => {
    shader.vertexShader = 'attribute float aClampGlow;\nvarying float vClampGlow;\n' + shader.vertexShader.replace(
      '#include <begin_vertex>',
      '#include <begin_vertex>\nvClampGlow = aClampGlow;\n'
    );
    shader.fragmentShader = 'varying float vClampGlow;\n' + shader.fragmentShader.replace(
      '#include <emissivemap_fragment>',
      '#include <emissivemap_fragment>\ntotalEmissiveRadiance += vec3(0.024, 0.714, 0.831) * (1.25 * vClampGlow);\n'
    );
  };
  const clampClip = new THREE.Mesh(mergedClampGeo, clampMat);
  clampClip.position.set(-1.11, 1.06, -0.02);
  contractPivot.add(clampClip);

  // Перелистывание внутри стопки с GPU vertex-bend шейдером изгиба вокруг левого зажима
  const flipSheetGroup = new THREE.Group();
  flipSheetGroup.position.set(0, 0, 0.08);
  flipSheetGroup.visible = false;
  const flipPageGeo = new THREE.PlaneGeometry(2.18, 3.10, 20, 4);
  const flipLeaves = [];
  const flipLeafCacheKey = () => 'secudex-contract-flip-leaf';
  for (let l = 0; l < 3; l++) {
    const initTex = pageTextures[l % pageTextures.length];
    const fMat = new THREE.MeshLambertMaterial({
      map: initTex,
      emissive: 0xf4efe4,
      emissiveMap: initTex,
      emissiveIntensity: 0.075,
      side: THREE.DoubleSide,
      transparent: true,
      opacity: l === 0 ? 0.96 : 0.88,
    });
    fMat.customProgramCacheKey = flipLeafCacheKey;
    fMat.onBeforeCompile = (shader) => {
      shader.uniforms.uFlipProgress = { value: 0 };
      shader.uniforms.uLeafIndex = { value: l };
      fMat.userData.shader = shader;
      shader.vertexShader = 'uniform float uFlipProgress;\nuniform float uLeafIndex;\nvarying vec2 vFlipUv;\n' + shader.vertexShader;
      shader.vertexShader = shader.vertexShader.replace(
        '#include <begin_vertex>',
        `
        #include <begin_vertex>
        vFlipUv = uv;
        float localP = clamp((uFlipProgress - uLeafIndex * 0.14) / 0.72, 0.0, 1.0);
        float flipArc = sin(localP * 3.14159);
        float spineU = clamp((transformed.x + 1.09) / 2.18, 0.0, 1.0);
        float curlAngle = flipArc * (1.02 + spineU * 0.72);
        transformed.z += sin(spineU * 3.14159) * flipArc * 0.44 + pow(spineU, 1.25) * flipArc * 0.24;
        transformed.x -= (1.0 - cos(curlAngle)) * spineU * 0.46;
        transformed.y += sin(localP * 3.14159) * 0.07 * spineU;
        `
      );
      shader.fragmentShader = 'varying vec2 vFlipUv;\n' + shader.fragmentShader.replace(
        '#include <dithering_fragment>',
        `
        float rimX = min(vFlipUv.x, 1.0 - vFlipUv.x);
        float rimY = min(vFlipUv.y, 1.0 - vFlipUv.y);
        float rim = 1.0 - smoothstep(0.0, 0.014, min(rimX, rimY));
        gl_FragColor.rgb = mix(gl_FragColor.rgb, vec3(0.22, 0.74, 0.97), rim * 0.72);
        #include <dithering_fragment>
        `
      );
    };
    const leaf = new THREE.Mesh(flipPageGeo, fMat);
    leaf.position.z = l * 0.012;
    flipSheetGroup.add(leaf);
    flipLeaves.push(leaf);
  }
  contractPivot.add(flipSheetGroup);

  // Складывающийся в 3 створки уходящий лист в 1 draw call (GPU-шарниры боковых створок)
  const archivedSheetGroup = new THREE.Group();
  archivedSheetGroup.visible = false;
  const foldVertWrap = new THREE.Group();
  archivedSheetGroup.add(foldVertWrap);

  function buildFoldStripGeo(panelW, uMin, uMax, centerX) {
    const geo = new THREE.PlaneGeometry(panelW, 3.14, 1, 1);
    const uv = geo.attributes.uv;
    for (let i = 0; i < uv.count; i++) {
      uv.setX(i, uMin + uv.getX(i) * (uMax - uMin));
    }
    return prepareGeometry(geo, new THREE.Matrix4().makeTranslation(centerX, 0, 0));
  }

  const foldLeftGeo = buildFoldStripGeo(0.75, 0, 1 / 3, -0.755);
  const foldCenterGeo = buildFoldStripGeo(0.76, 1 / 3, 2 / 3, 0);
  const foldRightGeo = buildFoldStripGeo(0.75, 2 / 3, 1, 0.755);
  const cL = foldLeftGeo.getAttribute('position').count;
  const cC = foldCenterGeo.getAttribute('position').count;
  const cR = foldRightGeo.getAttribute('position').count;
  const foldMergedGeo = mergePreparedGeometries([foldLeftGeo, foldCenterGeo, foldRightGeo]);
  const aWingArr = new Float32Array(cL + cC + cR);
  aWingArr.fill(-1.0, 0, cL);
  aWingArr.fill(0.0, cL, cL + cC);
  aWingArr.fill(1.0, cL + cC, cL + cC + cR);
  foldMergedGeo.setAttribute('aWing', new THREE.BufferAttribute(aWingArr, 1));

  const archivedSheetMat = new THREE.MeshLambertMaterial({
    map: pageTextures[0],
    emissive: 0x38bdf8,
    emissiveIntensity: 0.14,
    side: THREE.DoubleSide,
    transparent: true,
    opacity: 0.96,
  });
  archivedSheetMat.customProgramCacheKey = () => 'secudex-contract-archived-fold';
  archivedSheetMat.onBeforeCompile = (shader) => {
    shader.uniforms.uFoldAngle = { value: 0 };
    shader.uniforms.uRimOpacity = { value: 0.72 };
    archivedSheetMat.userData.shader = shader;
    shader.vertexShader = 'attribute float aWing;\nuniform float uFoldAngle;\nvarying vec2 vFoldUv;\n' + shader.vertexShader
      .replace(
        '#include <beginnormal_vertex>',
        `
        #include <beginnormal_vertex>
        if (abs(aWing) > 0.5) {
          float thN = -aWing * uFoldAngle;
          float cN = cos(thN);
          float sN = sin(thN);
          float nx = objectNormal.x * cN + objectNormal.z * sN;
          float nz = -objectNormal.x * sN + objectNormal.z * cN;
          objectNormal.x = nx;
          objectNormal.z = nz;
        }
        `
      )
      .replace(
        '#include <begin_vertex>',
        `
        #include <begin_vertex>
        vFoldUv = uv;
        if (abs(aWing) > 0.5) {
          float hingeX = aWing * 0.38;
          float th = -aWing * uFoldAngle;
          float c = cos(th);
          float s = sin(th);
          float dx = transformed.x - hingeX;
          float dz = transformed.z;
          transformed.x = hingeX + dx * c + dz * s;
          transformed.z = -dx * s + dz * c;
        }
        `
      );
    shader.fragmentShader = 'uniform float uRimOpacity;\nvarying vec2 vFoldUv;\n' + shader.fragmentShader.replace(
      '#include <dithering_fragment>',
      `
      float rimDist = min(min(vFoldUv.x, 1.0 - vFoldUv.x), min(vFoldUv.y, 1.0 - vFoldUv.y));
      float rimFactor = (1.0 - smoothstep(0.0, 0.016, rimDist)) * uRimOpacity;
      gl_FragColor.rgb = mix(gl_FragColor.rgb, vec3(0.49, 0.83, 0.99), rimFactor);
      #include <dithering_fragment>
      `
    );
  };
  const archivedSheetMesh = new THREE.Mesh(foldMergedGeo, archivedSheetMat);
  foldVertWrap.add(archivedSheetMesh);
  scene.add(archivedSheetGroup);

  const _paperEmissiveColor = new THREE.Color(0xf4efe4);
  const _cyanEmissiveColor = new THREE.Color(0x38bdf8);

  function setFoldState(foldAngle, sheetAlpha) {
    archivedSheetMat.opacity = sheetAlpha;
    if (archivedSheetMat.userData.shader) {
      archivedSheetMat.userData.shader.uniforms.uFoldAngle.value = foldAngle;
      archivedSheetMat.userData.shader.uniforms.uRimOpacity.value = sheetAlpha * 0.78;
    }
  }

  function setFoldTransition(foldAngle, sheetAlpha, cyanBlend = 1.0) {
    const b = Math.min(1, Math.max(0, cyanBlend));
    archivedSheetMat.emissive.lerpColors(_paperEmissiveColor, _cyanEmissiveColor, b);
    archivedSheetMat.emissiveIntensity = 0.045 + b * 0.115;
    setFoldState(foldAngle, sheetAlpha);
    if (archivedSheetMat.userData.shader) {
      archivedSheetMat.userData.shader.uniforms.uRimOpacity.value = sheetAlpha * (0.25 + 0.55 * b);
    }
  }

  let lastPagePairIdx = -1;
  function setPagePair(pageIndex) {
    const { currentIdx, nextIdx, hasNext } = getPagePairIndices(pageIndex, CONTRACT_PAGES.length);
    nextPageMesh.visible = true;
    // Повторный вызов для того же листа (смена фаз скана, вход в стадию) ничего не меняет
    if (currentIdx === lastPagePairIdx) return;
    lastPagePairIdx = currentIdx;

    const curTex = pageTextures[currentIdx];
    const nxtTex = hasNext ? pageTextures[nextIdx] : archiveCompleteTex;

    // material.needsUpdate здесь НЕ ставится: текстура меняется на другую такую же по формату,
    // шейдерная программа остаётся прежней, а uniform карты three.js обновляет сам при отрисовке.
    pageMat.map = curTex;
    pageMat.emissiveMap = curTex;

    nextPageMat.map = nxtTex;
    nextPageMat.emissiveMap = nxtTex;

    archivedSheetMat.map = curTex;

    flipLeaves.forEach((leaf, idx) => {
      const texForLeaf = idx === 0 ? curTex : (idx === 1 ? nxtTex : pageTextures[(currentIdx + 2) % pageTextures.length]);
      leaf.material.map = texForLeaf;
      leaf.material.emissiveMap = texForLeaf;
    });

    fannedSheetsInst.count = Math.max(0, Math.min(4, CONTRACT_PAGES.length - currentIdx));
  }
  setPagePair(0);

  // Луч подачи и центральная частица-кристалл
  const beamFalloffTex = createBeamFalloffTex();
  const cloudOrbTex = createCloudOrbTex();
  const scanGlowTex = createScanGlowTex();

  const dropOrigin = new THREE.Vector3(0, 5.25, -0.7);
  const dropTarget = new THREE.Vector3(0, 0.1, 0.15);
  const dropLen = dropOrigin.distanceTo(dropTarget);
  const ufoBeamGroup = new THREE.Group();
  ufoBeamGroup.visible = false;
  ufoBeamGroup.position.copy(dropOrigin);
  ufoBeamGroup.quaternion.setFromUnitVectors(
    new THREE.Vector3(0, -1, 0),
    new THREE.Vector3().subVectors(dropTarget, dropOrigin).normalize()
  );

  const ufoOuterGeo = new THREE.CylinderGeometry(0.26, 0.06, dropLen, 20, 1, true);
  ufoOuterGeo.translate(0, -dropLen / 2, 0);
  const ufoBeamOuterMat = createVolumetricBeamMat(0x38bdf8, 2.2, 0, true, 1.4, beamFalloffTex);
  const ufoInnerGeo = new THREE.CylinderGeometry(0.085, 0.018, dropLen, 16, 1, true);
  ufoInnerGeo.translate(0, -dropLen / 2, 0);
  const ufoBeamInnerMat = createVolumetricBeamMat(0xe0f2fe, 2.6, 0, false, 0.0, beamFalloffTex);
  ufoBeamGroup.add(new THREE.Mesh(ufoOuterGeo, ufoBeamOuterMat), new THREE.Mesh(ufoInnerGeo, ufoBeamInnerMat));

  const ufoRings = [];
  for (let r = 0; r < 2; r++) {
    const ringMat = new THREE.MeshBasicMaterial({
      color: r === 0 ? 0x7dd3fc : 0xa78bfa, transparent: true, opacity: 0, blending: THREE.AdditiveBlending, depthWrite: false, side: THREE.DoubleSide,
    });
    const ringMesh = new THREE.Mesh(new THREE.TorusGeometry(0.24, 0.012, 8, 24), ringMat);
    ringMesh.rotation.x = Math.PI / 2;
    ufoBeamGroup.add(ringMesh);
    ufoRings.push({ mesh: ringMesh, mat: ringMat, phase: r * 0.5 });
  }
  scene.add(ufoBeamGroup);

  const contractDropCore = new THREE.Group();
  contractDropCore.position.copy(dropTarget);
  contractDropCore.visible = false;
  const dropCapsuleMat = new THREE.MeshBasicMaterial({ color: 0xe0f2fe, transparent: true, opacity: 0, blending: THREE.AdditiveBlending });
  const dropGyroMat = new THREE.MeshBasicMaterial({ color: 0x38bdf8, transparent: true, opacity: 0, blending: THREE.AdditiveBlending });
  const dropCapsuleMesh = new THREE.Mesh(new THREE.OctahedronGeometry(0.11, 2), dropCapsuleMat);
  const dropRing1 = new THREE.Mesh(new THREE.TorusGeometry(0.22, 0.008, 8, 32), dropGyroMat);
  const dropRing2 = new THREE.Mesh(new THREE.TorusGeometry(0.28, 0.006, 8, 32), dropGyroMat);
  dropRing2.rotation.x = Math.PI / 2;
  const dropGlowSprite = new THREE.Sprite(
    new THREE.SpriteMaterial({ map: cloudOrbTex, color: 0x7dd3fc, transparent: true, opacity: 0, blending: THREE.AdditiveBlending, depthWrite: false })
  );
  dropGlowSprite.scale.setScalar(0.75);
  contractDropCore.add(dropCapsuleMesh, dropRing1, dropRing2, dropGlowSprite);
  scene.add(contractDropCore);

  // Каретка лазерного сканирования по поверхности листа
  const scanBar = new THREE.Group();
  const scanBarMat = new THREE.MeshBasicMaterial({
    map: scanGlowTex, color: 0x38bdf8, transparent: true, opacity: 0, blending: THREE.AdditiveBlending, depthWrite: false, side: THREE.DoubleSide,
  });
  const scanCoreMat = new THREE.MeshBasicMaterial({
    color: 0xe0f2fe, transparent: true, opacity: 0, blending: THREE.AdditiveBlending, depthWrite: false,
  });
  const scanSwath = new THREE.Mesh(new THREE.PlaneGeometry(2.34, 0.34), scanBarMat);
  const laserLineGeo = new THREE.PlaneGeometry(2.28, 0.028);
  const bracketGeo = createChamferedBoxGeometry(0.065, 0.24, 0.03, { corner: 0.015, edge: 0.008 });
  const scanCoreMergedGeo = mergePreparedGeometries([
    prepareGeometry(laserLineGeo, new THREE.Matrix4().makeTranslation(0, 0, 0.005)),
    prepareGeometry(bracketGeo, new THREE.Matrix4().makeTranslation(-1.14, 0, 0.01)),
    prepareGeometry(bracketGeo, new THREE.Matrix4().makeTranslation(1.14, 0, 0.01)),
  ]);
  laserLineGeo.dispose();
  bracketGeo.dispose();
  const scanCoreMesh = new THREE.Mesh(scanCoreMergedGeo, scanCoreMat);
  scanBar.add(scanSwath, scanCoreMesh);
  scanBar.position.z = 0.075;
  pageMesh.add(scanBar);

  // GPU-облако распада листа (1100 частиц по кривой Безье на видеокарте с нулевой нагрузкой на CPU)
  const cloudCount = 1100;
  const cloudOrigins = new Float32Array(cloudCount * 3);
  const cloudColors = new Float32Array(cloudCount * 3);
  const cloudSeeds = new Float32Array(cloudCount * 4);
  for (let i = 0; i < cloudCount; i++) {
    cloudOrigins[i * 3] = (Math.random() * 2 - 1) * 1.10;
    cloudOrigins[i * 3 + 1] = (Math.random() * 2 - 1) * 1.54;
    cloudOrigins[i * 3 + 2] = 0.09 + (Math.random() - 0.5) * 0.04;

    cloudSeeds[i * 4] = Math.random(); // фаза вихря X
    cloudSeeds[i * 4 + 1] = 0.72 + Math.random() * 0.72; // размер частицы
    cloudSeeds[i * 4 + 2] = (i / cloudCount) * 0.65 + Math.random() * 0.35; // задержка старта
    cloudSeeds[i * 4 + 3] = (Math.random() - 0.5) * 1.4; // разброс по Y

    const mix = i % 3;
    cloudColors[i * 3] = mix === 2 ? 0.92 : 0.32;
    cloudColors[i * 3 + 1] = mix === 2 ? 0.62 : 0.88;
    cloudColors[i * 3 + 2] = 1.0;
  }
  const disintegrateGeo = new THREE.BufferGeometry();
  disintegrateGeo.setAttribute('position', new THREE.BufferAttribute(cloudOrigins, 3));
  disintegrateGeo.setAttribute('aColor', new THREE.BufferAttribute(cloudColors, 3));
  disintegrateGeo.setAttribute('aSeed', new THREE.BufferAttribute(cloudSeeds, 4));
  const disintegrateMat = createGpuCloudMat(cloudOrbTex);
  const disintegrateCloud = new THREE.Points(disintegrateGeo, disintegrateMat);
  disintegrateCloud.frustumCulled = false;
  disintegrateCloud.visible = false;
  scene.add(disintegrateCloud);

  // Портальная мембрана оцифровки в главном окне тоннеля (активируется при фронтальном проходе договора)
  const portalDigitizeGroup = new THREE.Group();
  portalDigitizeGroup.name = 'ContractPortalDigitize';
  portalDigitizeGroup.position.set(0, 0.1, CONTRACT_PORTAL_Z);
  portalDigitizeGroup.visible = false;

  const portalCurtainMat = new THREE.ShaderMaterial({
    uniforms: {
      uEnergy: { value: 0 },
      uProgress: { value: 0 },
      uTime: { value: 0 },
    },
    vertexShader: `
      varying vec2 vUv;
      void main() {
        vUv = uv;
        gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
      }
    `,
    fragmentShader: `
      uniform float uEnergy;
      uniform float uProgress;
      uniform float uTime;
      varying vec2 vUv;
      void main() {
        if (uEnergy < 0.005) discard;
        vec2 p = vUv - 0.5;
        // Прямоугольный контур проходящего договора (2.26 x 3.20 в окне 3.52 x 3.52)
        vec2 halfDoc = vec2(0.322, 0.455);
        vec2 dBox = abs(p) - halfDoc;
        float sdf = length(max(dBox, 0.0)) + min(max(dBox.x, dBox.y), 0.0);

        float contourGlow = exp(-abs(sdf) * 26.0);
        float rippleDist = sdf - fract(uTime * 1.15) * 0.22;
        float ripple = exp(-abs(rippleDist) * 42.0) * smoothstep(0.0, 0.03, sdf) * (1.0 - smoothstep(0.04, 0.24, sdf));

        // Тонкая лазерная матрица оцифровки по площади окна
        float scanLines = 0.5 + 0.5 * sin(vUv.y * 120.0 - uTime * 16.0);
        float vGrid = 1.0 - smoothstep(0.03, 0.09, abs(fract(vUv.x * 16.0) - 0.5));
        float hGrid = 1.0 - smoothstep(0.03, 0.09, abs(fract(vUv.y * 18.0 - uTime * 0.55) - 0.5));
        float grid = max(vGrid * 0.45, hGrid * 0.65);

        // Яркая горизонтальная полоса сканирования по высоте окна
        float barY = mix(0.95, 0.05, uProgress);
        float sweepBar = exp(-abs(vUv.y - barY) * 28.0) * step(abs(p.x), halfDoc.x + 0.08);

        float edgeFade = smoothstep(0.0, 0.07, vUv.x) * smoothstep(1.0, 0.93, vUv.x)
          * smoothstep(0.0, 0.07, vUv.y) * smoothstep(1.0, 0.93, vUv.y);

        vec3 cyan = vec3(0.22, 0.84, 1.0);
        vec3 ice = vec3(0.84, 0.98, 1.0);
        vec3 col = cyan * (0.35 * grid + 0.95 * contourGlow + 0.72 * ripple + 0.22 * scanLines)
          + ice * (contourGlow * 0.55 + sweepBar * 1.15);
        float alpha = (0.10 + grid * 0.22 + contourGlow * 0.62 + ripple * 0.45 + sweepBar * 0.72) * edgeFade * uEnergy;
        if (alpha < 0.004) discard;
        gl_FragColor = vec4(col, min(0.88, alpha));
      }
    `,
    transparent: true,
    blending: THREE.AdditiveBlending,
    depthWrite: false,
    side: THREE.DoubleSide,
    fog: false,
    toneMapped: false,
  });
  const portalCurtainMesh = new THREE.Mesh(new THREE.PlaneGeometry(3.52, 3.52), portalCurtainMat);
  portalDigitizeGroup.add(portalCurtainMesh);

  // GPU-поток цифровых искр/битов, срывающихся с контура договора при проходе сквозь главное окно
  const portalSparkCount = 144;
  const sparkPos = new Float32Array(portalSparkCount * 3);
  const sparkSeeds = new Float32Array(portalSparkCount * 4);
  for (let i = 0; i < portalSparkCount; i++) {
    const side = i % 4;
    const tEdge = ((i * 0.6180339887) % 1) * 2 - 1;
    let sx = 0;
    let sy = 0;
    if (side === 0) { sx = tEdge * 1.15; sy = 1.60; }
    else if (side === 1) { sx = tEdge * 1.15; sy = -1.60; }
    else if (side === 2) { sx = -1.15; sy = tEdge * 1.60; }
    else { sx = 1.15; sy = tEdge * 1.60; }
    sparkPos[i * 3] = sx + (Math.random() - 0.5) * 0.14;
    sparkPos[i * 3 + 1] = sy + (Math.random() - 0.5) * 0.14;
    sparkPos[i * 3 + 2] = (Math.random() - 0.5) * 0.08;
    sparkSeeds[i * 4] = Math.random(); // фаза
    sparkSeeds[i * 4 + 1] = 0.65 + Math.random() * 0.95; // скорость вылета вперёд
    sparkSeeds[i * 4 + 2] = 0.055 + Math.random() * 0.075; // размер
    sparkSeeds[i * 4 + 3] = (Math.random() - 0.5) * 0.32; // боковой дрейф
  }
  const portalSparksGeo = new THREE.BufferGeometry();
  portalSparksGeo.setAttribute('position', new THREE.BufferAttribute(sparkPos, 3));
  portalSparksGeo.setAttribute('aSeed', new THREE.BufferAttribute(sparkSeeds, 4));
  const portalSparksMat = new THREE.ShaderMaterial({
    uniforms: {
      uSprite: { value: cloudOrbTex },
      uTime: { value: 0 },
      uEnergy: { value: 0 },
      uPixelRatio: { value: Math.min(window.devicePixelRatio || 1, 1.75) },
    },
    vertexShader: `
      attribute vec4 aSeed;
      uniform float uTime;
      uniform float uEnergy;
      uniform float uPixelRatio;
      varying float vAlpha;
      varying float vMix;
      void main() {
        float life = fract(aSeed.x + uTime * (0.75 + aSeed.y * 0.65));
        vec3 p = position;
        p.z += life * (1.85 + aSeed.y * 1.45);
        p.x += sin(life * 6.2831 + aSeed.x * 12.0) * 0.09 + aSeed.w * life;
        p.y += cos(life * 5.2 + aSeed.x * 9.0) * 0.08;
        vAlpha = sin(life * 3.14159) * uEnergy;
        vMix = aSeed.x;
        vec4 mv = modelViewMatrix * vec4(p, 1.0);
        gl_PointSize = aSeed.z * uPixelRatio * (340.0 / max(1.0, -mv.z)) * (0.55 + 0.65 * sin(life * 3.14159));
        gl_Position = projectionMatrix * mv;
      }
    `,
    fragmentShader: `
      uniform sampler2D uSprite;
      varying float vAlpha;
      varying float vMix;
      void main() {
        if (vAlpha < 0.01) discard;
        vec4 tex = texture2D(uSprite, gl_PointCoord);
        if (tex.a < 0.03) discard;
        vec3 col = mix(vec3(0.22, 0.84, 1.0), vec3(0.84, 0.98, 1.0), vMix);
        gl_FragColor = vec4(col * tex.rgb, tex.a * vAlpha * 0.92);
      }
    `,
    transparent: true,
    blending: THREE.AdditiveBlending,
    depthWrite: false,
    fog: false,
    toneMapped: false,
  });
  const portalSparksPoints = new THREE.Points(portalSparksGeo, portalSparksMat);
  portalSparksPoints.frustumCulled = false;
  portalDigitizeGroup.add(portalSparksPoints);
  scene.add(portalDigitizeGroup);

  const _stackBaseEmissive = new THREE.Color(0xd8d0be);
  const _stackCyanEmissive = new THREE.Color(0x38bdf8);

  function setPageReveal(revealVal = 1.0) {
    if (pageMat.userData.shader) {
      pageMat.userData.shader.uniforms.uReveal.value = revealVal;
    }
  }

  function setDigitizeState(progress = 0, intensity = 0, timeSec = 0) {
    const safeInt = Math.min(1, Math.max(0, intensity));
    if (pageMat.userData.shader) {
      pageMat.userData.shader.uniforms.uDigitizeProgress.value = progress;
      pageMat.userData.shader.uniforms.uDigitizeIntensity.value = safeInt;
      pageMat.userData.shader.uniforms.uDigitizeTime.value = timeSec;
    }
    stackEdgeMat.emissive.lerpColors(_stackBaseEmissive, _stackCyanEmissive, safeInt * 0.72);
    stackEdgeMat.emissiveIntensity = 0.06 + safeInt * 0.34;
    nextPageMat.emissive.lerpColors(_paperEmissiveColor, _cyanEmissiveColor, safeInt * 0.35);
    nextPageMat.emissiveIntensity = 0.04 + safeInt * 0.14;
  }

  function updatePortalDigitize(portalEnergy = 0, digitizeProgress = 0, timeSec = 0) {
    const e = Math.min(1, Math.max(0, portalEnergy));
    portalDigitizeGroup.visible = e > 0.01;
    portalCurtainMat.uniforms.uEnergy.value = e;
    portalCurtainMat.uniforms.uProgress.value = digitizeProgress;
    portalCurtainMat.uniforms.uTime.value = timeSec;
    portalSparksMat.uniforms.uEnergy.value = e;
    portalSparksMat.uniforms.uTime.value = timeSec;
  }

  return {
    contractPivot,
    pageMesh,
    pageMat,
    nextPageMesh,
    fannedSheetsInst,
    setPagePair,
    setPageReveal,
    setDigitizeState,
    updatePortalDigitize,
    portalDigitizeGroup,
    tunnelStartZ: CONTRACT_TUNNEL_START_Z,
    portalZ: CONTRACT_PORTAL_Z,
    targetZ: CONTRACT_TARGET_Z,
    flipSheetGroup,
    flipLeaves,
    archivedSheetGroup,
    foldVertWrap,
    setFoldState,
    setFoldTransition,
    ufoBeamGroup,
    ufoBeamOuterMat,
    ufoBeamInnerMat,
    ufoRings,
    dropOrigin,
    dropTarget,
    dropLen,
    contractDropCore,
    dropRing1,
    dropRing2,
    dropCapsuleMat,
    dropGyroMat,
    dropGlowSprite,
    scanBar,
    scanBarMat,
    scanCoreMat,
    disintegrateCloud,
    disintegrateGeo,
    disintegrateMat,
    cloudCount,
    // Текстуры для прогрева: листы 4–5 и «архив» на старте не привязаны ни к одному материалу,
    // без прогрева они впервые грузились бы в видеопамять прямо во время перелистывания.
    warmupTextures: [...pageTextures, archiveCompleteTex],
  };
}
