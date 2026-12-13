import * as THREE from 'three';
import { AGENT_SPECS, CUBE_HALF, FLAGSHIP_POS, FLAGSHIP_RADIUS, FLAGSHIP_THEME } from '../config/constants.js';
import { configureCrispTexture, configureUiTextTexture, heightCanvasToNormalTex } from '../core/textures.js';
import { prepareGeometry, mergePreparedGeometries, seg } from '../core/geometryMerge.js';

// Модульные временные объекты (ноль аллокаций в цикле анимации)
const _tmpMat4 = new THREE.Matrix4();
const _tmpQuat = new THREE.Quaternion();
const _tmpEuler = new THREE.Euler();
const _tmpPos = new THREE.Vector3();
const _tmpScale = new THREE.Vector3();
const _tmpColor = new THREE.Color();
const _tmpDummy = new THREE.Object3D();

function createSharedTechArmorMaps(maxAnisotropy) {
  const physSize = 256;
  const size = 512;
  const s = physSize / size;
  const colC = document.createElement('canvas'); colC.width = colC.height = physSize;
  const colCtx = colC.getContext('2d'); colCtx.scale(s, s);
  const bumpC = document.createElement('canvas'); bumpC.width = bumpC.height = physSize;
  const bumpCtx = bumpC.getContext('2d'); bumpCtx.scale(s, s);
  const roughC = document.createElement('canvas'); roughC.width = roughC.height = physSize;
  const roughCtx = roughC.getContext('2d'); roughCtx.scale(s, s);
  const emC = document.createElement('canvas'); emC.width = emC.height = physSize;
  const emCtx = emC.getContext('2d'); emCtx.scale(s, s);

  colCtx.fillStyle = '#6f7887'; colCtx.fillRect(0, 0, size, size);
  bumpCtx.fillStyle = '#787878'; bumpCtx.fillRect(0, 0, size, size);
  roughCtx.fillStyle = '#929292'; roughCtx.fillRect(0, 0, size, size);
  emCtx.fillStyle = '#000000'; emCtx.fillRect(0, 0, size, size);

  for (let i = 0; i < 750; i++) {
    const x = Math.random() * size, y = Math.random() * size, w = 14 + Math.random() * 54;
    const v = 105 + Math.floor(Math.random() * 44);
    colCtx.fillStyle = `rgba(${v}, ${v + 4}, ${v + 10}, 0.28)`;
    colCtx.fillRect(x, y, w, 1);
    const rv = 110 + Math.floor(Math.random() * 75);
    roughCtx.fillStyle = `rgb(${rv},${rv},${rv})`;
    roughCtx.fillRect(x, y, w, 1);
  }

  const cols = 4, rows = 4, cellW = size / cols, cellH = size / rows;
  for (let r = 0; r < rows; r++) {
    for (let c = 0; c < cols; c++) {
      const px = c * cellW, py = r * cellH, pad = 5;
      const shade = ((r + c) % 3 === 0) ? '#9aa4b2' : (((r * 3 + c) % 2 === 0) ? '#848e9c' : '#aeb8c6');
      colCtx.strokeStyle = 'rgba(8, 12, 20, 0.92)'; colCtx.lineWidth = 6; colCtx.strokeRect(px, py, cellW, cellH);
      colCtx.fillStyle = shade; colCtx.fillRect(px + pad, py + pad, cellW - pad * 2, cellH - pad * 2);
      colCtx.strokeStyle = 'rgba(226, 232, 240, 0.42)'; colCtx.lineWidth = 1.5;
      colCtx.strokeRect(px + pad + 1, py + pad + 1, cellW - pad * 2 - 2, cellH - pad * 2 - 2);

      bumpCtx.strokeStyle = '#141414'; bumpCtx.lineWidth = 6; bumpCtx.strokeRect(px, py, cellW, cellH);
      bumpCtx.fillStyle = ((r + c) % 2 === 0) ? '#c8c8c8' : '#a8a8a8';
      bumpCtx.fillRect(px + pad + 2, py + pad + 2, cellW - pad * 2 - 4, cellH - pad * 2 - 4);
      roughCtx.fillStyle = ((r + c) % 2 === 0) ? '#828282' : '#aeaeae';
      roughCtx.fillRect(px + pad + 2, py + pad + 2, cellW - pad * 2 - 4, cellH - pad * 2 - 4);

      const bOff = 11;
      [[px + bOff, py + bOff], [px + cellW - bOff, py + bOff], [px + bOff, py + cellH - bOff], [px + cellW - bOff, py + cellH - bOff]].forEach(([bx, by]) => {
        colCtx.fillStyle = '#18202c'; colCtx.beginPath(); colCtx.arc(bx, by, 3.1, 0, Math.PI * 2); colCtx.fill();
        colCtx.fillStyle = '#cbd5e1'; colCtx.beginPath(); colCtx.arc(bx, by, 1.9, 0, Math.PI * 2); colCtx.fill();
        bumpCtx.fillStyle = '#222222'; bumpCtx.beginPath(); bumpCtx.arc(bx, by, 3.0, 0, Math.PI * 2); bumpCtx.fill();
        bumpCtx.fillStyle = '#dcdcdc'; bumpCtx.beginPath(); bumpCtx.arc(bx, by, 1.5, 0, Math.PI * 2); bumpCtx.fill();
      });

      const traceCol = '#e2e8f0';
      if ((r + c) % 2 === 0) {
        for (let lv = 0; lv < 4; lv++) {
          const ly = py + 22 + lv * 7;
          colCtx.fillStyle = '#242d3d'; colCtx.fillRect(px + 18, ly, cellW - 44, 3);
          bumpCtx.fillStyle = '#1e1e1e'; bumpCtx.fillRect(px + 18, ly, cellW - 44, 3);
        }
        emCtx.strokeStyle = traceCol; emCtx.lineWidth = 2.0;
        emCtx.beginPath();
        emCtx.moveTo(px + 18, py + cellH - 28);
        emCtx.lineTo(px + cellW * 0.55, py + cellH - 28);
        emCtx.lineTo(px + cellW * 0.68, py + cellH - 18);
        emCtx.lineTo(px + cellW - 18, py + cellH - 18);
        emCtx.stroke();
        emCtx.fillStyle = traceCol; emCtx.fillRect(px + cellW - 26, py + 14, 10, 3.5);
      } else {
        colCtx.fillStyle = 'rgba(30, 41, 59, 0.45)'; colCtx.font = 'bold 10px monospace';
        colCtx.fillText(`SDX-${r}${c}9`, px + 18, py + 28);
        emCtx.fillStyle = traceCol;
        emCtx.fillRect(px + 18, py + cellH - 20, 18, 3);
        emCtx.fillRect(px + 40, py + cellH - 20, 6, 3);
      }
    }
  }

  const colorTex = new THREE.CanvasTexture(colC);
  colorTex.wrapS = colorTex.wrapT = THREE.RepeatWrapping;
  configureCrispTexture(colorTex, maxAnisotropy, true);

  const normalTex = heightCanvasToNormalTex(bumpC, 3.1, 1, 1, maxAnisotropy);
  const roughTex = new THREE.CanvasTexture(roughC);
  roughTex.wrapS = roughTex.wrapT = THREE.RepeatWrapping;
  configureCrispTexture(roughTex, maxAnisotropy, false);

  const emissiveTex = new THREE.CanvasTexture(emC);
  emissiveTex.wrapS = emissiveTex.wrapT = THREE.RepeatWrapping;
  configureCrispTexture(emissiveTex, maxAnisotropy, true);

  return { colorTex, normalTex, roughTex, emissiveTex };
}

function createBeveledTechPlateGeometry(w, h, depth) {
  const shape = new THREE.Shape();
  const hw = w * 0.5, hh = h * 0.5, ch = Math.min(w, h) * 0.18;
  shape.moveTo(-hw + ch, -hh);
  shape.lineTo(hw - ch, -hh);
  shape.lineTo(hw, -hh + ch);
  shape.lineTo(hw, hh - ch);
  shape.lineTo(hw - ch, hh);
  shape.lineTo(-hw + ch, hh);
  shape.lineTo(-hw, hh - ch);
  shape.lineTo(-hw, -hh + ch);
  shape.closePath();

  const geo = new THREE.ExtrudeGeometry(shape, {
    depth,
    bevelEnabled: true,
    bevelThickness: depth * 0.35,
    bevelSize: Math.min(w, h) * 0.04,
    bevelSegments: 1,
    curveSegments: 1,
  });
  geo.center();
  return geo;
}

function createSharedCodeLayerTex(maxAnisotropy) {
  const c = document.createElement('canvas');
  c.width = 1024; c.height = 512;
  const ctx = c.getContext('2d');
  ctx.save();
  ctx.fillStyle = 'rgba(4, 7, 16, 0.18)';
  ctx.fillRect(0, 0, 1024, 512);
  ctx.font = 'bold 12px monospace';
  const tokens = [
    '0xA4F9::CLAUSE_VERIFY', 'RISK_EVAL => 0.841', 'AST_LEGAL_NODE[2.1]',
    'SHA3:99F1_QUANTUM', 'TRAP_GUARD_ACTIVE', 'WEIGHT_SIGMA:0.924',
    'MEM_BANK[4096x64]', 'AGENT_SYNC_STREAM()', 'SECUDEX_PROTOCOL_V9',
  ];
  for (let row = 0; row < 28; row++) {
    ctx.fillStyle = row % 4 === 0 ? '#f0f9ff' : 'rgba(186, 230, 253, 0.72)';
    const line = `${tokens[row % tokens.length]}  // ${Math.random().toString(16).slice(2, 10).toUpperCase()}  [${(row * 17) % 99}]`;
    ctx.fillText(line, (row * 43) % 240, 14 + row * 18);
    ctx.fillText(line, ((row * 43) % 240) + 512, 14 + row * 18);
  }
  ctx.restore();
  const tex = new THREE.CanvasTexture(c);
  tex.wrapS = tex.wrapT = THREE.RepeatWrapping;
  return configureCrispTexture(tex, maxAnisotropy, true);
}

function createSharedRingBandTex(maxAnisotropy) {
  const ringBandCanvas = document.createElement('canvas');
  ringBandCanvas.width = 1024; ringBandCanvas.height = 128;
  const rbCtx = ringBandCanvas.getContext('2d');
  rbCtx.clearRect(0, 0, 1024, 128);
  rbCtx.save();
  for (let x = 0; x < 1024; x += 16) {
    const tall = x % 64 === 0 ? 52 : (x % 32 === 0 ? 34 : 18);
    rbCtx.fillStyle = x % 64 === 0 ? '#ffffff' : '#bae6fd';
    rbCtx.fillRect(x, 64 - tall * 0.5, 6, tall);
  }
  rbCtx.strokeStyle = '#e0f2fe'; rbCtx.lineWidth = 3;
  rbCtx.beginPath(); rbCtx.moveTo(0, 20); rbCtx.lineTo(1024, 20); rbCtx.moveTo(0, 108); rbCtx.lineTo(1024, 108); rbCtx.stroke();
  rbCtx.fillStyle = '#ffffff'; rbCtx.font = 'bold 14px monospace';
  for (let s = 0; s < 4; s++) rbCtx.fillText(`DATA_BUS::0${s + 1} // SYNC_OK`, 28 + s * 256, 15);
  rbCtx.restore();

  const dataRingTex = new THREE.CanvasTexture(ringBandCanvas);
  dataRingTex.wrapS = THREE.RepeatWrapping;
  dataRingTex.repeat.set(3, 1);
  return configureCrispTexture(dataRingTex, maxAnisotropy, true);
}

function createOuterShellInstancedMat(atlasTex) {
  return new THREE.ShaderMaterial({
    uniforms: {
      uAtlasMap: { value: atlasTex },
      uTime: { value: 0 },
      uEmissiveScale: { value: 1.0 },
    },
    vertexShader: `
      attribute vec4 aUvRect;
      attribute float aWaveAmp;
      uniform float uTime;
      varying vec2 vAtlasUv;
      varying vec3 vViewPos;
      varying vec3 vWorldNormal;
      varying vec3 vFresnelCol;
      void main() {
        float wave = sin(position.x * 5.2 + uTime * 2.4) * cos(position.y * 4.8 - uTime * 1.9) * sin(position.z * 4.5 + uTime * 1.5);
        vec3 displaced = position + normal * (wave * aWaveAmp);
        vec4 mvPosition = modelViewMatrix * instanceMatrix * vec4(displaced, 1.0);
        gl_Position = projectionMatrix * mvPosition;
        vViewPos = -mvPosition.xyz;
        vWorldNormal = normalize(mat3(modelViewMatrix) * mat3(instanceMatrix) * normal);
        vAtlasUv = uv * aUvRect.zw + aUvRect.xy;
        #ifdef USE_INSTANCING_COLOR
          vFresnelCol = instanceColor;
        #else
          vFresnelCol = vec3(0.49, 0.23, 0.93);
        #endif
      }
    `,
    fragmentShader: `
      uniform sampler2D uAtlasMap;
      uniform float uEmissiveScale;
      varying vec2 vAtlasUv;
      varying vec3 vViewPos;
      varying vec3 vWorldNormal;
      varying vec3 vFresnelCol;
      void main() {
        vec4 texel = texture2D(uAtlasMap, vAtlasUv);
        float fresnel = pow(1.0 - clamp(abs(dot(normalize(vWorldNormal), normalize(vViewPos))), 0.0, 1.0), 3.0);
        vec3 col = texel.rgb * (0.88 + 0.68 * uEmissiveScale) + vFresnelCol * (texel.rgb * 0.42 * uEmissiveScale + fresnel * 0.65 * uEmissiveScale);
        float alpha = clamp(texel.a * 0.44 + fresnel * 0.36 * uEmissiveScale, 0.0, 0.78);
        gl_FragColor = vec4(col, alpha);
      }
    `,
    transparent: true,
    depthWrite: false,
    side: THREE.FrontSide,
  });
}

function createSharedDataPointsMat(spriteTex) {
  return new THREE.ShaderMaterial({
    uniforms: {
      uSprite: { value: spriteTex },
      uPixelRatio: { value: Math.min(window.devicePixelRatio || 1, 1.5) },
      uStreamPhases: { value: new THREE.Vector4(0, 0, 0, 0) },
      uDustTime: { value: 0 },
      uDustTravel: { value: 0 },
    },
    vertexShader: `
      attribute float aSize;
      attribute vec3 aColor;
      attribute vec4 aStreamMeta;
      attribute float aSphereIdx;
      varying vec3 vColor;
      uniform float uPixelRatio;
      uniform vec4 uStreamPhases;
      uniform float uDustTime;
      uniform float uDustTravel;
      void main() {
        vColor = aColor;
        vec3 worldPos = position;
        if (aSphereIdx >= -0.5) {
          float streamPhase = aSphereIdx < 0.5 ? uStreamPhases.x
            : (aSphereIdx < 1.5 ? uStreamPhases.y : (aSphereIdx < 2.5 ? uStreamPhases.z : uStreamPhases.w));
          float idx = aStreamMeta.w;
          float layer = mod(idx, 3.0);
          float dir = abs(layer - 1.0) < 0.5 ? -1.0 : 1.0;
          float azSpeed = (0.55 + layer * 0.32) * dir;
          float phase = idx * 0.47;
          float phi = aStreamMeta.y + streamPhase * azSpeed + sin(streamPhase * 0.85 + phase) * 0.24;
          float thetaRaw = aStreamMeta.x + sin(streamPhase * (1.2 + layer * 0.28) + phase) * 0.16;
          float theta = clamp(thetaRaw, 0.24, 2.90159265);
          float rPulse = 1.0 + sin(streamPhase * 2.2 + phase * 1.4) * 0.055;
          float dr = aStreamMeta.z * rPulse;
          float sinT = sin(theta);
          worldPos += vec3(dr * sinT * cos(phi), dr * cos(theta), dr * sinT * sin(phi));
        } else {
          float ph = aStreamMeta.x + uDustTime * 1.1;
          float dIdx = aStreamMeta.y;
          worldPos.x += sin(ph + dIdx * 0.13) * 0.055;
          worldPos.y = -1.95 + mod(position.y + 1.95 + uDustTravel, 4.90);
          worldPos.z += cos(ph * 0.8 + dIdx * 0.19) * 0.055;
        }
        vec4 mvPosition = modelViewMatrix * vec4(worldPos, 1.0);
        gl_PointSize = aSize * uPixelRatio * (310.0 / max(1.0, -mvPosition.z));
        gl_Position = projectionMatrix * mvPosition;
      }
    `,
    fragmentShader: `
      uniform sampler2D uSprite;
      varying vec3 vColor;
      void main() {
        vec4 tex = texture2D(uSprite, gl_PointCoord);
        if (tex.a < 0.02) discard;
        gl_FragColor = vec4(vColor * tex.rgb, tex.a * 0.92);
      }
    `,
    transparent: true,
    blending: THREE.AdditiveBlending,
    depthWrite: false,
  });
}

export function createAiSphereRig(scene, maxAnisotropy, dataPointSpriteTex) {
  const half = CUBE_HALF;

  const chamberDustCount = 140;
  const chamberDustPhase = new Float32Array(chamberDustCount);
  for (let i = 0; i < chamberDustCount; i++) {
    chamberDustPhase[i] = Math.random() * Math.PI * 2;
  }

  // 2. Общие текстуры и лёгкие PBR-материалы (MeshStandardMaterial без clearcoat/iridescence)
  const armorMaps = createSharedTechArmorMaps(maxAnisotropy);
  const sharedCodeTex = createSharedCodeLayerTex(maxAnisotropy);
  const sharedDataRingTex = createSharedRingBandTex(maxAnisotropy);

  const hullCowlMat = new THREE.MeshStandardMaterial({
    color: 0xffffff,
    vertexColors: true,
    map: armorMaps.colorTex,
    normalMap: armorMaps.normalTex,
    normalScale: new THREE.Vector2(1.4, 1.4),
    roughnessMap: armorMaps.roughTex,
    roughness: 0.68,
    metalness: 0.34,
    envMapIntensity: 0.45,
    emissive: 0x60a5fa,
    emissiveMap: armorMaps.emissiveTex,
    emissiveIntensity: 0.52,
    side: THREE.DoubleSide,
  });

  const structRingMat = new THREE.MeshStandardMaterial({
    color: 0xffffff,
    vertexColors: true,
    metalness: 0.68,
    roughness: 0.34,
    roughnessMap: armorMaps.roughTex,
    normalMap: armorMaps.normalTex,
    normalScale: new THREE.Vector2(0.85, 0.85),
    envMapIntensity: 0.82,
    emissive: 0x1e293b,
    emissiveIntensity: 0.45,
  });

  const armorOpenUniform = { value: new THREE.Vector4(0, 0, 0, 0) };
  const armorApertureCacheKey = () => 'secudex-armor-aperture-v1';
  function injectArmorApertureShader(shader) {
    shader.uniforms.uSphereOpen = armorOpenUniform;
    shader.vertexShader = 'attribute vec4 aPlateAnim;\nuniform vec4 uSphereOpen;\n' + shader.vertexShader
      .replace(
        '#include <beginnormal_vertex>',
        `#include <beginnormal_vertex>
        float nOpenAmt = aPlateAnim.x < 0.5 ? uSphereOpen.x : (aPlateAnim.x < 1.5 ? uSphereOpen.y : (aPlateAnim.x < 2.5 ? uSphereOpen.z : uSphereOpen.w));
        if (nOpenAmt > 0.0005) {
          float nTiltA = nOpenAmt * 0.24 * aPlateAnim.z;
          float ncA = cos(nTiltA);
          float nsA = sin(nTiltA);
          objectNormal = vec3(
            objectNormal.x,
            objectNormal.y * ncA - objectNormal.z * nsA,
            objectNormal.y * nsA + objectNormal.z * ncA
          );
        }`
      )
      .replace(
        '#include <begin_vertex>',
        `#include <begin_vertex>
        float openAmt = aPlateAnim.x < 0.5 ? uSphereOpen.x : (aPlateAnim.x < 1.5 ? uSphereOpen.y : (aPlateAnim.x < 2.5 ? uSphereOpen.z : uSphereOpen.w));
        if (openAmt > 0.0005) {
          float tiltA = openAmt * 0.24 * aPlateAnim.z;
          float cA = cos(tiltA);
          float sA = sin(tiltA);
          float invScaleY = aPlateAnim.w;
          float scaleY = 1.0 / max(0.001, invScaleY);
          transformed = vec3(
            transformed.x,
            transformed.y * cA - transformed.z * invScaleY * sA,
            transformed.y * scaleY * sA + transformed.z * cA + openAmt * aPlateAnim.y
          );
        }`
      );
    shader.fragmentShader = shader.fragmentShader.replace(
      '#include <emissivemap_fragment>',
      `#include <emissivemap_fragment>
      #if defined(USE_COLOR) || defined(USE_INSTANCING_COLOR)
      totalEmissiveRadiance *= vColor;
      #endif`
    );
  }

  const plateMat = new THREE.MeshStandardMaterial({
    color: 0xffffff,
    map: armorMaps.colorTex,
    normalMap: armorMaps.normalTex,
    normalScale: new THREE.Vector2(1.45, 1.45),
    roughnessMap: armorMaps.roughTex,
    roughness: 0.68,
    metalness: 0.32,
    envMapIntensity: 0.44,
    emissive: 0xffffff,
    emissiveMap: armorMaps.emissiveTex,
    emissiveIntensity: 0.54,
  });
  plateMat.onBeforeCompile = injectArmorApertureShader;
  plateMat.customProgramCacheKey = armorApertureCacheKey;

  // Те же флаги карт и customProgramCacheKey, что и у plateMat -> единая скомпилированная WebGLProgram в D3D11
  const digitalModuleMat = new THREE.MeshStandardMaterial({
    color: 0x0b1322,
    map: armorMaps.colorTex,
    normalMap: armorMaps.normalTex,
    normalScale: new THREE.Vector2(0.35, 0.35),
    roughnessMap: armorMaps.roughTex,
    emissive: 0xffffff,
    emissiveMap: armorMaps.emissiveTex,
    emissiveIntensity: 1.25,
    metalness: 0.82,
    roughness: 0.28,
  });
  digitalModuleMat.onBeforeCompile = injectArmorApertureShader;
  digitalModuleMat.customProgramCacheKey = armorApertureCacheKey;

  const gimbalTrackRawMat = new THREE.MeshBasicMaterial({ color: 0xffffff });
  const gimbalTrackMat = {
    _val: 1.25,
    get emissiveIntensity() { return this._val; },
    set emissiveIntensity(v) {
      this._val = v;
      gimbalTrackRawMat.color.setScalar(Math.min(1, Math.max(0.08, v / 1.25)));
    },
  };

  const coreMat = new THREE.MeshBasicMaterial({
    color: 0xffffff,
    vertexColors: true,
  });

  const gimbalBodyMat = new THREE.MeshStandardMaterial({
    color: 0xffffff,
    vertexColors: true,
    metalness: 0.93,
    roughness: 0.30,
    roughnessMap: armorMaps.roughTex,
    normalMap: armorMaps.normalTex,
    normalScale: new THREE.Vector2(0.85, 0.85),
    envMapIntensity: 1.45,
  });

  // Конфигурация всех 4 сфер (3 агента + 1 флагман)
  const agentSpecs = AGENT_SPECS.map(s => ({ ...s, posVec: new THREE.Vector3(...s.pos) }));
  const flagshipPos = new THREE.Vector3(FLAGSHIP_POS.x, FLAGSHIP_POS.y, FLAGSHIP_POS.z);

  const sphereConfigs = [
    ...agentSpecs.map(s => ({
      radius: 0.68,
      position: s.posVec,
      accentColor: s.accent,
      secondaryColor: s.secondary,
      cowlColor: s.cowlColor,
      ringColor: s.ringColor,
      wireColor: s.wireColor,
      platePalette: s.platePalette,
      label: s.label,
      isFlagship: false,
    })),
    {
      radius: FLAGSHIP_RADIUS,
      position: flagshipPos,
      accentColor: FLAGSHIP_THEME.accent,
      secondaryColor: FLAGSHIP_THEME.secondary,
      contourColor: FLAGSHIP_THEME.contourColor,
      cowlColor: FLAGSHIP_THEME.cowlColor,
      ringColor: FLAGSHIP_THEME.ringColor,
      wireColor: FLAGSHIP_THEME.wireColor,
      platePalette: FLAGSHIP_THEME.platePalette,
      label: 'SECUDEX FLAGSHIP AI',
      isFlagship: true,
    },
  ];
  const sphereCount = sphereConfigs.length;

  // 3. Единый 2x2 Canvas-атлас проекций для 4 сфер (1024x512 без mipmaps — в 8 раз легче при обновлении на старых GPU)
  const PROJ_ATLAS_SCALE = 0.5;
  const projAtlasCanvas = document.createElement('canvas');
  projAtlasCanvas.width = 1024;
  projAtlasCanvas.height = 512;
  const projAtlasCtx = projAtlasCanvas.getContext('2d');
  const projAtlasTex = new THREE.CanvasTexture(projAtlasCanvas);
  projAtlasTex.colorSpace = THREE.SRGBColorSpace;
  projAtlasTex.generateMipmaps = false;
  projAtlasTex.minFilter = THREE.LinearFilter;
  projAtlasTex.magFilter = THREE.LinearFilter;

  // 4. Общие InstancedMesh-ы ядра, каркаса, ауры, колец кода, орбитальных лент и гимбал-колец
  const rawCoreGeo = new THREE.OctahedronGeometry(0.175, 1);
  const coreGeo = rawCoreGeo.index ? rawCoreGeo.toNonIndexed() : rawCoreGeo;
  if (coreGeo !== rawCoreGeo) rawCoreGeo.dispose();
  coreGeo.computeVertexNormals();
  {
    const cNorm = coreGeo.getAttribute('normal');
    const cCols = new Float32Array(cNorm.count * 3);
    for (let i = 0; i < cNorm.count; i++) {
      const shade = 0.68 + 0.38 * Math.max(0, cNorm.getY(i) * 0.55 + Math.abs(cNorm.getZ(i)) * 0.65);
      cCols[i * 3] = shade;
      cCols[i * 3 + 1] = shade;
      cCols[i * 3 + 2] = shade;
    }
    coreGeo.setAttribute('color', new THREE.BufferAttribute(cCols, 3));
  }
  const coreInst = new THREE.InstancedMesh(coreGeo, coreMat, sphereCount);
  const coreCageInst = new THREE.InstancedMesh(
    new THREE.IcosahedronGeometry(0.22, 0),
    new THREE.MeshBasicMaterial({ color: 0xffffff, wireframe: true, transparent: true, opacity: 0.72 }),
    sphereCount
  );
  const coreAuraInst = new THREE.InstancedMesh(
    new THREE.SphereGeometry(0.28, seg(16, 10), seg(12, 8)),
    new THREE.MeshBasicMaterial({ color: 0xffffff, transparent: true, opacity: 0.2, blending: THREE.AdditiveBlending, depthWrite: false }),
    sphereCount
  );
  const wireShellInst = new THREE.InstancedMesh(
    new THREE.IcosahedronGeometry(1.028, 2),
    new THREE.MeshBasicMaterial({ color: 0xffffff, wireframe: true, transparent: true, opacity: 0.34 }),
    sphereCount
  );
  const codeSphereInst = new THREE.InstancedMesh(
    new THREE.SphereGeometry(0.76, seg(28, 16), seg(20, 12)),
    new THREE.MeshBasicMaterial({
      map: sharedCodeTex, color: 0xffffff, transparent: true, opacity: 0.56,
      blending: THREE.AdditiveBlending, depthWrite: false, side: THREE.DoubleSide,
    }),
    sphereCount
  );
  const dataRingBandMat = new THREE.MeshBasicMaterial({
    map: sharedDataRingTex, color: 0xffffff, transparent: true, opacity: 0.8,
    blending: THREE.AdditiveBlending, depthWrite: false, side: THREE.DoubleSide,
  });
  const dataRingCoreMat = new THREE.MeshBasicMaterial({
    color: 0xffffff, transparent: true, opacity: 0.9,
    blending: THREE.AdditiveBlending, depthWrite: false,
  });
  const dataRingBandInst = new THREE.InstancedMesh(new THREE.CylinderGeometry(1, 1, 0.135, seg(56, 32), 1, true), dataRingBandMat, sphereCount);
  const dataRingCoreInst = new THREE.InstancedMesh(new THREE.TorusGeometry(1, 0.009, 8, seg(64, 36)), dataRingCoreMat, sphereCount);

  // Гимбал-кольцо + зажимы объединены в 1 геометрию (экономит отдельный InstancedMesh для 84 зажимов!)
  const unitRingParts = [prepareGeometry(new THREE.TorusGeometry(1, 0.032, 8, seg(42, 24)), null, 0x1e293b)];
  const unitClampSrc = new THREE.BoxGeometry(0.09, 0.12, 0.12);
  for (let c = 0; c < 8; c++) {
    const a = (c / 8) * Math.PI * 2;
    _tmpPos.set(Math.cos(a), Math.sin(a), 0);
    _tmpEuler.set(0, 0, a);
    _tmpQuat.setFromEuler(_tmpEuler);
    _tmpScale.set(1, 1, 1);
    _tmpMat4.compose(_tmpPos, _tmpQuat, _tmpScale);
    unitRingParts.push(prepareGeometry(unitClampSrc, _tmpMat4, 0x64748b));
  }
  unitClampSrc.dispose();
  const unitGimbalBodyGeo = mergePreparedGeometries(unitRingParts);
  const gimbalBodyInst = new THREE.InstancedMesh(unitGimbalBodyGeo, gimbalBodyMat, sphereCount * 3);
  const gimbalTrackInst = new THREE.InstancedMesh(new THREE.TorusGeometry(1.006, 0.011, 6, seg(42, 24)), gimbalTrackRawMat, sphereCount * 3);

  // 5. OuterShell InstancedMesh (4 сферы -> 1 draw call на GPU-шейдере с 2x2 атласом!)
  const outerGeo = new THREE.SphereGeometry(0.96, seg(36, 20), seg(24, 14));
  const uvRectArray = new Float32Array(sphereCount * 4);
  const waveAmpArray = new Float32Array(sphereCount);
  const outerShellMat = createOuterShellInstancedMat(projAtlasTex);
  const outerShellInst = new THREE.InstancedMesh(outerGeo, outerShellMat, sphereCount);

  // 6. Объединённая статическая броня: Cowls (1 draw call) + StructRings (1 draw call)
  const cowlGeos = [];
  const structRingGeos = [];

  // 7. Бронепластины и цифровые модули всех 4 сфер (2 InstancedMesh-а -> 2 draw calls)
  const allPlates = [];
  const allMods = [];
  const spherePlateRanges = [];
  const sphereModRanges = [];

  // 8. Потоковые частицы данных всех 4 сфер + пыль камеры в одном THREE.Points (траектории целиком на GPU)
  const totalSphereDataPts = sphereConfigs.reduce((acc, cfg) => acc + (cfg.isFlagship ? 340 : 140), 0);
  const totalPoints = totalSphereDataPts + chamberDustCount;
  const sharedDataPos = new Float32Array(totalPoints * 3);
  const sharedDataCol = new Float32Array(totalPoints * 3);
  const sharedDataSize = new Float32Array(totalPoints);
  const sharedStreamMeta = new Float32Array(totalPoints * 4);
  const sharedSphereIdx = new Float32Array(totalPoints);
  let ptCursor = 0;

  for (let i = 0; i < chamberDustCount; i++) {
    const idx = totalSphereDataPts + i;
    sharedDataPos[idx * 3] = (Math.random() - 0.5) * 5.2;
    sharedDataPos[idx * 3 + 1] = -1.9 + Math.random() * 4.8;
    sharedDataPos[idx * 3 + 2] = (Math.random() - 0.5) * 5.2;
    sharedDataCol[idx * 3] = 0.729 * 0.32;
    sharedDataCol[idx * 3 + 1] = 0.902 * 0.32;
    sharedDataCol[idx * 3 + 2] = 0.992 * 0.32;
    sharedDataSize[idx] = 0.045;
    sharedStreamMeta[idx * 4] = chamberDustPhase[i];
    sharedStreamMeta[idx * 4 + 1] = i;
    sharedStreamMeta[idx * 4 + 2] = 0;
    sharedStreamMeta[idx * 4 + 3] = -1;
    sharedSphereIdx[idx] = -1;
  }

  const aiRootGroup = new THREE.Group();
  aiRootGroup.name = 'AiSpheresRoot';
  scene.add(aiRootGroup);

  const sphereRigs = sphereConfigs.map((cfg, sIdx) => {
    const {
      radius, position, accentColor, secondaryColor, cowlColor, ringColor, wireColor, platePalette, label, isFlagship,
    } = cfg;

    // Установка базовых цветов инстансов
    _tmpColor.setHex(accentColor);
    coreInst.setColorAt(sIdx, _tmpColor);
    coreAuraInst.setColorAt(sIdx, _tmpColor);
    codeSphereInst.setColorAt(sIdx, _tmpColor);
    dataRingBandInst.setColorAt(sIdx, _tmpColor);
    dataRingCoreInst.setColorAt(sIdx, _tmpColor.setHex(isFlagship ? ringColor : accentColor));

    _tmpColor.setHex(ringColor);
    coreCageInst.setColorAt(sIdx, _tmpColor);
    _tmpColor.setHex(wireColor);
    wireShellInst.setColorAt(sIdx, _tmpColor);

    _tmpColor.setHex(secondaryColor);
    outerShellInst.setColorAt(sIdx, _tmpColor);
    for (let rIdx = 0; rIdx < 3; rIdx++) {
      gimbalTrackInst.setColorAt(sIdx * 3 + rIdx, _tmpColor);
    }

    // Квадрант 2x2 атласа для outerShellInst (uOff, vOff, 0.5, 0.5)
    const qCol = sIdx % 2;
    const qRow = Math.floor(sIdx / 2);
    const uOff = qCol * 0.5;
    const vOff = 1.0 - (qRow + 1) * 0.5; // WebGL V=0 снизу, canvas Y=0 сверху
    uvRectArray[sIdx * 4] = uOff;
    uvRectArray[sIdx * 4 + 1] = vOff;
    uvRectArray[sIdx * 4 + 2] = 0.5;
    uvRectArray[sIdx * 4 + 3] = 0.5;
    waveAmpArray[sIdx] = radius * 0.012;

    // Начальная матрица outerShellInst (поворот -PI/2 и масштаб radius)
    _tmpPos.copy(position);
    _tmpEuler.set(0, -Math.PI / 2, 0);
    _tmpQuat.setFromEuler(_tmpEuler);
    _tmpScale.setScalar(radius);
    _tmpMat4.compose(_tmpPos, _tmpQuat, _tmpScale);
    outerShellInst.setMatrixAt(sIdx, _tmpMat4);

    // CoreAura (не крутится отдельно, просто стоит в центре сферы)
    _tmpQuat.identity();
    _tmpMat4.compose(_tmpPos, _tmpQuat, _tmpScale);
    coreAuraInst.setMatrixAt(sIdx, _tmpMat4);

    // Cowls & StructRings для слияния в 2 статических меша (оставляем широкое переднее окно, чтобы внутри всё было видно)
    const cowlScale = isFlagship ? 0.945 : 0.93;
    const cowlTop = new THREE.SphereGeometry(radius * cowlScale, seg(32, 18), seg(12, 8), 0, Math.PI * 2, isFlagship ? 0.14 : 0.18, isFlagship ? 0.64 : 0.54);
    const cowlBot = new THREE.SphereGeometry(radius * cowlScale, seg(32, 18), seg(12, 8), 0, Math.PI * 2, isFlagship ? 2.30 : 2.38, isFlagship ? 0.64 : 0.56);
    const rearPhiStart = isFlagship ? Math.PI * 0.78 : Math.PI * 0.82;
    const rearPhiLen = isFlagship ? Math.PI * 1.44 : Math.PI * 1.36;
    const cowlRear = new THREE.SphereGeometry(radius * cowlScale, seg(32, 18), seg(16, 10), rearPhiStart, rearPhiLen, 0.68, 1.78);
    _tmpMat4.makeTranslation(position.x, position.y, position.z);
    cowlGeos.push(
      prepareGeometry(cowlTop, _tmpMat4, cowlColor),
      prepareGeometry(cowlBot, _tmpMat4, cowlColor),
      prepareGeometry(cowlRear, _tmpMat4, cowlColor)
    );
    cowlTop.dispose(); cowlBot.dispose(); cowlRear.dispose();

    const collarGeo = new THREE.TorusGeometry(radius * 0.79, radius * 0.022, 8, seg(44, 24));
    _tmpEuler.set(Math.PI / 2, 0, 0);
    _tmpQuat.setFromEuler(_tmpEuler);
    _tmpScale.set(1, 1, 1);
    _tmpPos.set(position.x, position.y + radius * 0.58, position.z);
    _tmpMat4.compose(_tmpPos, _tmpQuat, _tmpScale);
    structRingGeos.push(prepareGeometry(collarGeo, _tmpMat4, ringColor));
    _tmpPos.set(position.x, position.y - radius * 0.58, position.z);
    _tmpMat4.compose(_tmpPos, _tmpQuat, _tmpScale);
    structRingGeos.push(prepareGeometry(collarGeo, _tmpMat4, ringColor));
    collarGeo.dispose();

    if (isFlagship) {
      const crownGeo = new THREE.CylinderGeometry(radius * 0.16, radius * 0.24, radius * 0.12, seg(12, 8), 1, true);
      _tmpMat4.makeTranslation(position.x, position.y + radius * 0.97, position.z);
      structRingGeos.push(prepareGeometry(crownGeo, _tmpMat4, ringColor));
      crownGeo.dispose();

      // Золото-оранжевые контурные дуги и боковые рёбра Флагмана (не перекрывают фронтальное окно обзора)
      const arcGeo = new THREE.TorusGeometry(radius * 0.985, radius * 0.017, 8, seg(48, 28));
      [-0.86, 0.86, -1.24, 1.24].forEach(ry => {
        _tmpEuler.set(0, ry, 0);
        _tmpQuat.setFromEuler(_tmpEuler);
        _tmpPos.copy(position);
        _tmpMat4.compose(_tmpPos, _tmpQuat, _tmpScale);
        structRingGeos.push(prepareGeometry(arcGeo, _tmpMat4, FLAGSHIP_THEME.contourColor));
      });
      arcGeo.dispose();

      // Открытая спереди полукруглая золото-оранжевая контурная шина вокруг экватора Флагмана
      const eqContourGeo = new THREE.TorusGeometry(radius * 1.015, radius * 0.015, 8, seg(40, 24), Math.PI * 1.38);
      [-0.24, 0.24].forEach((eyOff) => {
        _tmpEuler.set(Math.PI / 2, 0, Math.PI * 0.81);
        _tmpQuat.setFromEuler(_tmpEuler);
        _tmpPos.set(position.x, position.y + radius * eyOff, position.z);
        _tmpMat4.compose(_tmpPos, _tmpQuat, _tmpScale);
        structRingGeos.push(prepareGeometry(eqContourGeo, _tmpMat4, FLAGSHIP_THEME.contourColor));
      });
      eqContourGeo.dispose();
    }

    // Бронепластины и цифровые модули
    const pStart = allPlates.length;
    const mStart = allMods.length;
    const latSteps = isFlagship ? 10 : 5;
    const plateCandidates = [];
    for (let li = 0; li < latSteps; li++) {
      const tNorm = (li + 0.5) / latSteps;
      const theta = 0.20 + tNorm * (Math.PI - 0.40);
      const sinT = Math.sin(theta), cosT = Math.cos(theta);
      const lonCount = Math.max(6, Math.round((isFlagship ? 17 : 8) * sinT));
      for (let lj = 0; lj < lonCount; lj++) {
        const phi = (lj / lonCount) * Math.PI * 2 + (li % 2) * (Math.PI / lonCount);
        const nx = sinT * Math.cos(phi), ny = cosT, nz = sinT * Math.sin(phi);
        const inFrontAperture = isFlagship ? (nz > 0.32 && Math.abs(ny) < 0.58) : (nz > 0.36 && Math.abs(ny) < 0.56);
        if (!inFrontAperture) plateCandidates.push({ nx, ny, nz, tier: (li + lj) % 2 });
      }
    }
    const plateScaleRatio = isFlagship ? 0.45 / 0.38 : 0.42 / 0.38;
    const geminiModPalette = [0x4285f4, 0x8b5cf6, 0x38bdf8];
    plateCandidates.forEach((pt, idx) => {
      const rPlace = radius * (pt.tier === 0 ? 0.975 : 1.005);
      const sc = (pt.tier === 0 ? 1.0 : 0.92) * plateScaleRatio;
      allPlates.push({
        cx: position.x, cy: position.y, cz: position.z, radius,
        nx: pt.nx, ny: pt.ny, nz: pt.nz, rBase: rPlace, scale: sc, tier: pt.tier,
        colorHex: platePalette[idx % platePalette.length],
      });
      if (idx % 3 !== 1) {
        const modHex = isFlagship
          ? FLAGSHIP_THEME.contourColor
          : (sIdx === 2 ? geminiModPalette[idx % geminiModPalette.length] : accentColor);
        allMods.push({
          cx: position.x, cy: position.y, cz: position.z, radius,
          nx: pt.nx, ny: pt.ny, nz: pt.nz, rBase: rPlace + radius * 0.022, scale: plateScaleRatio, tier: pt.tier,
          colorHex: modHex,
        });
      }
    });
    spherePlateRanges.push([pStart, allPlates.length]);
    sphereModRanges.push([mStart, allMods.length]);

    // Частицы данных этой сферы (позиция = центр сферы, движение считается в вершинном шейдере)
    const dataCount = isFlagship ? 340 : 140;
    const latBands = isFlagship ? 10 : 6;
    const ptStart = ptCursor;
    _tmpColor.setHex(accentColor);
    for (let i = 0; i < dataCount; i++) {
      const idx = ptStart + i;
      const band = i % latBands;
      const theta = 0.35 + (band / (latBands - 1)) * (Math.PI - 0.7);
      const phi = (i / dataCount) * Math.PI * 18 + band * 0.7;
      const sc = 0.61 + (i % 3) * 0.045;
      sharedDataPos[idx * 3] = position.x;
      sharedDataPos[idx * 3 + 1] = position.y;
      sharedDataPos[idx * 3 + 2] = position.z;
      sharedDataCol[idx * 3] = _tmpColor.r;
      sharedDataCol[idx * 3 + 1] = _tmpColor.g;
      sharedDataCol[idx * 3 + 2] = _tmpColor.b;
      sharedDataSize[idx] = isFlagship ? 0.085 : 0.042;
      sharedStreamMeta[idx * 4] = theta;
      sharedStreamMeta[idx * 4 + 1] = phi;
      sharedStreamMeta[idx * 4 + 2] = radius * sc;
      sharedStreamMeta[idx * 4 + 3] = i;
      sharedSphereIdx[idx] = sIdx;
    }
    ptCursor += dataCount;

    // Лёгкий Group-якорь позиции (0 draw calls) + голограмма вердикта у Флагмана
    const group = new THREE.Group();
    group.position.copy(position);
    aiRootGroup.add(group);

    let verdictHoloGroup = null;
    let verdictHoloPlaneMat = null;
    let verdictCtx = null;
    let verdictCanvas = null;
    let verdictTex = null;
    let lastVerdictKey = '';

    if (isFlagship) {
      verdictHoloGroup = new THREE.Group();
      verdictHoloGroup.position.set(0, radius * 1.74, 0.45);
      verdictHoloGroup.visible = false;
      verdictCanvas = document.createElement('canvas');
      verdictCanvas.width = 768; verdictCanvas.height = 288;
      verdictCtx = verdictCanvas.getContext('2d');
      verdictTex = new THREE.CanvasTexture(verdictCanvas);
      verdictTex.colorSpace = THREE.SRGBColorSpace;
      verdictTex.generateMipmaps = false;
      verdictTex.minFilter = THREE.LinearFilter;
      verdictTex.magFilter = THREE.LinearFilter;

      verdictHoloPlaneMat = new THREE.MeshBasicMaterial({
        map: verdictTex, transparent: true, opacity: 0.96,
        blending: THREE.AdditiveBlending, depthWrite: false, side: THREE.DoubleSide, toneMapped: false,
      });
      const verdictHoloPlane = new THREE.Mesh(
        new THREE.PlaneGeometry(radius * 2.5, radius * 0.92),
        verdictHoloPlaneMat
      );
      const verdictCone = new THREE.Mesh(
        new THREE.CylinderGeometry(radius * 0.52, radius * 0.14, radius * 0.56, 24, 1, true),
        new THREE.MeshBasicMaterial({ color: 0xff3b5c, transparent: true, opacity: 0.1, blending: THREE.AdditiveBlending, depthWrite: false, side: THREE.DoubleSide })
      );
      verdictCone.position.set(0, -radius * 0.68, -0.35);
      verdictHoloGroup.add(verdictCone, verdictHoloPlane);
      group.add(verdictHoloGroup);
    }

    function updateVerdictHologram(visible, percentText = '84%', elapsed = 0, threatCount = 5) {
      if (!verdictHoloGroup) return;
      verdictHoloGroup.visible = visible;
      if (!visible) return;
      const vKey = `${percentText}|${threatCount}`;
      if (vKey !== lastVerdictKey) {
        lastVerdictKey = vKey;
        const w = 1024, h = 384;
        verdictCtx.save();
        verdictCtx.setTransform(768 / 1024, 0, 0, 288 / 384, 0, 0);
        verdictCtx.clearRect(0, 0, w, h);
        const bgGrad = verdictCtx.createLinearGradient(0, 0, 0, h);
        bgGrad.addColorStop(0, 'rgba(30, 8, 20, 0.72)');
        bgGrad.addColorStop(0.5, 'rgba(48, 8, 24, 0.86)');
        bgGrad.addColorStop(1, 'rgba(20, 6, 16, 0.72)');
        verdictCtx.fillStyle = bgGrad;
        verdictCtx.fillRect(36, 26, w - 72, h - 52);
        verdictCtx.fillStyle = 'rgba(255, 77, 109, 0.08)';
        for (let y = 32; y < h - 32; y += 8) verdictCtx.fillRect(40, y, w - 80, 2);
        verdictCtx.strokeStyle = 'rgba(255, 77, 109, 0.92)';
        verdictCtx.lineWidth = 6;
        const bx0 = 36, bx1 = w - 36, by0 = 26, by1 = h - 26, br = 42;
        verdictCtx.beginPath();
        verdictCtx.moveTo(bx0, by0 + br); verdictCtx.lineTo(bx0, by0); verdictCtx.lineTo(bx0 + br, by0);
        verdictCtx.moveTo(bx1 - br, by0); verdictCtx.lineTo(bx1, by0); verdictCtx.lineTo(bx1, by0 + br);
        verdictCtx.moveTo(bx0, by1 - br); verdictCtx.lineTo(bx0, by1); verdictCtx.lineTo(bx0 + br, by1);
        verdictCtx.moveTo(bx1 - br, by1); verdictCtx.lineTo(bx1, by1); verdictCtx.lineTo(bx1, by1 - br);
        verdictCtx.stroke();

        verdictCtx.textAlign = 'center'; verdictCtx.textBaseline = 'middle';
        verdictCtx.fillStyle = '#9f1239';
        verdictCtx.fillRect(76, 44, w - 152, 58);
        verdictCtx.strokeStyle = '#ff5c7c';
        verdictCtx.lineWidth = 3;
        verdictCtx.strokeRect(76, 44, w - 152, 58);
        verdictCtx.fillStyle = '#ffffff'; verdictCtx.font = '900 27px monospace';
        verdictCtx.fillText(`ГОЛОГРАФИЧЕСКИЙ ВЕРДИКТ SECUDEX • УГРОЗ: ${threatCount}/5`, w / 2, 74);
        verdictCtx.lineWidth = 8; verdictCtx.strokeStyle = '#4c0519';
        verdictCtx.font = '900 128px Arial, sans-serif';
        verdictCtx.strokeText(percentText, w / 2, 200);
        verdictCtx.fillStyle = '#ff6b81';
        verdictCtx.fillText(percentText, w / 2, 200);
        verdictCtx.fillStyle = '#ffffff'; verdictCtx.font = '900 32px Arial, sans-serif';
        verdictCtx.fillText('КРИТИЧЕСКИЙ УРОВЕНЬ ЮРИДИЧЕСКОГО РИСКА', w / 2, 310);
        verdictCtx.restore();
        verdictTex.needsUpdate = true;
      }
      verdictHoloGroup.position.y = radius * (1.74 + Math.sin(elapsed * 3.2) * 0.02);
      if (verdictHoloPlaneMat) {
        verdictHoloPlaneMat.opacity = 0.84 + Math.sin(elapsed * 8) * 0.12;
      }
    }

    let lastProjKey = '';
    function updateProjection(mode, statusText, percentText) {
      const pKey = `${mode}|${statusText || ''}|${percentText || ''}`;
      if (pKey === lastProjKey) return;
      lastProjKey = pKey;

      const qw = 1024, qh = 512;
      const qx = qCol * qw, qy = qRow * qh;
      projAtlasCtx.save();
      projAtlasCtx.setTransform(PROJ_ATLAS_SCALE, 0, 0, PROJ_ATLAS_SCALE, 0, 0);
      projAtlasCtx.clearRect(qx, qy, qw, qh);

      projAtlasCtx.strokeStyle = mode === 'powerdown'
        ? 'rgba(30, 41, 59, 0.25)'
        : (mode === 'verdict' ? 'rgba(255, 59, 92, 0.45)' : 'rgba(56, 189, 248, 0.24)');
      projAtlasCtx.lineWidth = 1;
      for (let x = qw * 0.25; x <= qw * 0.75; x += qw / 24) {
        projAtlasCtx.beginPath(); projAtlasCtx.moveTo(qx + x, qy + qh * 0.22); projAtlasCtx.lineTo(qx + x, qy + qh * 0.78); projAtlasCtx.stroke();
      }
      for (let y = qh * 0.25; y <= qh * 0.75; y += qh / 12) {
        projAtlasCtx.beginPath(); projAtlasCtx.moveTo(qx + qw * 0.25, qy + y); projAtlasCtx.lineTo(qx + qw * 0.75, qy + y); projAtlasCtx.stroke();
      }

      // Концентрическая прицельная шкала и боковые индикаторы телеметрии
      if (mode !== 'powerdown') {
        const cx = qx + qw * 0.5;
        const cy = qy + qh * 0.5;
        projAtlasCtx.strokeStyle = mode === 'verdict' ? 'rgba(255, 92, 124, 0.35)' : 'rgba(125, 211, 252, 0.28)';
        projAtlasCtx.lineWidth = 1.6;
        [qh * 0.24, qh * 0.32].forEach((rad, rIdx) => {
          projAtlasCtx.beginPath();
          projAtlasCtx.arc(cx, cy, rad, rIdx === 0 ? -0.45 : Math.PI - 0.55, rIdx === 0 ? 0.45 : Math.PI + 0.55);
          projAtlasCtx.stroke();
          projAtlasCtx.beginPath();
          projAtlasCtx.arc(cx, cy, rad, rIdx === 0 ? Math.PI - 0.45 : -0.55, rIdx === 0 ? Math.PI + 0.45 : 0.55);
          projAtlasCtx.stroke();
        });
        for (let b = 0; b < 5; b++) {
          const by = qy + qh * 0.34 + b * 28;
          const barW = 14 + ((b * 7 + sIdx * 3) % 18);
          projAtlasCtx.fillStyle = mode === 'verdict' ? 'rgba(255, 92, 124, 0.55)' : 'rgba(56, 189, 248, 0.48)';
          projAtlasCtx.fillRect(qx + qw * 0.26, by, barW, 5);
          projAtlasCtx.fillRect(qx + qw * 0.74 - barW, by, barW, 5);
        }
      }

      if (mode === 'powerdown') {
        dataRingBandMat.opacity = 0.08;
        dataRingCoreMat.opacity = 0.1;
        projAtlasCtx.restore();
        projAtlasTex.needsUpdate = true;
        return;
      }

      if (mode === 'verdict' && isFlagship) {
        _tmpColor.setHex(0xff3b5c);
        dataRingBandInst.setColorAt(sIdx, _tmpColor);
        _tmpColor.setHex(0xff6b81);
        dataRingCoreInst.setColorAt(sIdx, _tmpColor);
        if (dataRingBandInst.instanceColor) dataRingBandInst.instanceColor.needsUpdate = true;
        if (dataRingCoreInst.instanceColor) dataRingCoreInst.instanceColor.needsUpdate = true;
        dataRingBandMat.opacity = 0.95;
        dataRingCoreMat.opacity = 0.95;

        projAtlasCtx.fillStyle = 'rgba(28, 4, 14, 0.84)';
        projAtlasCtx.fillRect(qx + qw * 0.31, qy + qh * 0.28, qw * 0.38, qh * 0.44);
        projAtlasCtx.strokeStyle = '#ff3b5c'; projAtlasCtx.lineWidth = 4;
        projAtlasCtx.strokeRect(qx + qw * 0.31, qy + qh * 0.28, qw * 0.38, qh * 0.44);
        projAtlasCtx.textAlign = 'center'; projAtlasCtx.textBaseline = 'middle';
        projAtlasCtx.fillStyle = '#ffffff'; projAtlasCtx.font = '900 24px monospace';
        projAtlasCtx.fillText('ВЕРДИКТ ИИ • РИСК', qx + qw / 2, qy + qh * 0.38);
        projAtlasCtx.fillStyle = '#ff6b81'; projAtlasCtx.font = '900 108px Arial, sans-serif';
        projAtlasCtx.fillText(percentText || '84%', qx + qw / 2, qy + qh * 0.56);
      } else {
        _tmpColor.setHex(accentColor);
        dataRingBandInst.setColorAt(sIdx, _tmpColor);
        dataRingCoreInst.setColorAt(sIdx, _tmpColor.setHex(isFlagship ? FLAGSHIP_THEME.ringColor : accentColor));
        if (dataRingBandInst.instanceColor) dataRingBandInst.instanceColor.needsUpdate = true;
        if (dataRingCoreInst.instanceColor) dataRingCoreInst.instanceColor.needsUpdate = true;
        dataRingBandMat.opacity = 0.82;
        dataRingCoreMat.opacity = 0.9;

        projAtlasCtx.strokeStyle = mode === 'scan' ? '#ff5c7c' : '#38bdf8';
        projAtlasCtx.lineWidth = isFlagship ? 2.4 : 1.8;
        projAtlasCtx.beginPath();
        for (let x = qw * 0.3; x <= qw * 0.7; x += 6) {
          const env = Math.sin(((x - qw * 0.3) / (qw * 0.4)) * Math.PI);
          const y = qh * 0.5 + (Math.sin(x * 0.05) * (qh * 0.11) + Math.cos(x * 0.12) * (qh * 0.04)) * env;
          if (x === qw * 0.3) projAtlasCtx.moveTo(qx + x, qy + y); else projAtlasCtx.lineTo(qx + x, qy + y);
        }
        projAtlasCtx.stroke();

        projAtlasCtx.strokeStyle = 'rgba(148, 163, 184, 0.72)';
        projAtlasCtx.lineWidth = 2.2;
        const bx0 = qx + qw * 0.33, bx1 = qx + qw * 0.67, by0 = qy + qh * 0.31, by1 = qy + qh * 0.69, br = 18;
        projAtlasCtx.beginPath();
        projAtlasCtx.moveTo(bx0, by0 + br); projAtlasCtx.lineTo(bx0, by0); projAtlasCtx.lineTo(bx0 + br, by0);
        projAtlasCtx.moveTo(bx1 - br, by0); projAtlasCtx.lineTo(bx1, by0); projAtlasCtx.lineTo(bx1, by0 + br);
        projAtlasCtx.moveTo(bx0, by1 - br); projAtlasCtx.lineTo(bx0, by1); projAtlasCtx.lineTo(bx0 + br, by1);
        projAtlasCtx.moveTo(bx1 - br, by1); projAtlasCtx.lineTo(bx1, by1); projAtlasCtx.lineTo(bx1, by1 - br);
        projAtlasCtx.stroke();

        projAtlasCtx.fillStyle = '#ffffff'; projAtlasCtx.textAlign = 'center';
        projAtlasCtx.font = `800 ${isFlagship ? 24 : 20}px monospace`;
        projAtlasCtx.fillText(label, qx + qw / 2, qy + qh * 0.37);
        projAtlasCtx.fillStyle = mode === 'scan' ? '#ffe4e6' : '#bae6fd';
        projAtlasCtx.font = `800 ${isFlagship ? 21 : 17}px monospace`;
        projAtlasCtx.fillText(statusText || 'ONLINE // MATRIX', qx + qw / 2, qy + qh * 0.64);
      }
      projAtlasCtx.restore();
      projAtlasTex.needsUpdate = true;
    }

    return {
      sIdx,
      radius,
      position,
      accentColor,
      group,
      isFlagship,
      dataStart: ptStart,
      dataCount,
      dataStreamPhase: 0,
      coreRot: new THREE.Euler(),
      cageRot: new THREE.Euler(),
      codeRotY: 0,
      wireRotY: 0,
      dataRingRot: new THREE.Euler(0.28, 0, -0.14),
      ringRots: [
        new THREE.Euler(0, 0, 0),
        new THREE.Euler(0.92, 0.65, 0.42),
        new THREE.Euler(1.84, 1.30, 0.84),
      ],
      ringRadii: [radius * 0.35, radius * 0.46, radius * 0.57],
      verdictHoloGroup,
      updateVerdictHologram,
      updateProjection,
      armorMats: [hullCowlMat, plateMat, digitalModuleMat, gimbalTrackMat],
      coreMat: {
        _val: 1.9,
        get emissiveIntensity() { return this._val; },
        set emissiveIntensity(v) {
          if (Math.abs(v - this._val) < 0.01) return;
          this._val = v;
          _tmpColor.setHex(accentColor).multiplyScalar(Math.max(0.05, v / 1.9));
          coreInst.setColorAt(sIdx, _tmpColor);
          if (coreInst.instanceColor) coreInst.instanceColor.needsUpdate = true;
        },
      },
      outerMat: {
        _val: 0.9,
        get emissiveIntensity() { return this._val; },
        set emissiveIntensity(v) {
          this._val = v;
          outerShellMat.uniforms.uEmissiveScale.value = Math.max(0.05, v / 0.9);
        },
      },
      dataRingBandMat,
      dataRingCoreMat,
      setArmorAperture: null, // Заполняется после создания plateInst/modInst
    };
  });

  // Завершаем настройку геометрических батчей и инстансов
  outerGeo.setAttribute('aUvRect', new THREE.InstancedBufferAttribute(uvRectArray, 4));
  outerGeo.setAttribute('aWaveAmp', new THREE.InstancedBufferAttribute(waveAmpArray, 1));
  if (coreInst.instanceColor) coreInst.instanceColor.needsUpdate = true;
  if (coreCageInst.instanceColor) coreCageInst.instanceColor.needsUpdate = true;
  if (coreAuraInst.instanceColor) coreAuraInst.instanceColor.needsUpdate = true;
  if (wireShellInst.instanceColor) wireShellInst.instanceColor.needsUpdate = true;
  if (codeSphereInst.instanceColor) codeSphereInst.instanceColor.needsUpdate = true;
  if (dataRingBandInst.instanceColor) dataRingBandInst.instanceColor.needsUpdate = true;
  if (dataRingCoreInst.instanceColor) dataRingCoreInst.instanceColor.needsUpdate = true;
  if (outerShellInst.instanceColor) outerShellInst.instanceColor.needsUpdate = true;
  if (gimbalTrackInst.instanceColor) gimbalTrackInst.instanceColor.needsUpdate = true;

  [
    coreInst, coreCageInst, coreAuraInst, wireShellInst, codeSphereInst,
    dataRingBandInst, dataRingCoreInst, gimbalBodyInst, gimbalTrackInst, outerShellInst,
  ].forEach(inst => {
    inst.frustumCulled = false;
    aiRootGroup.add(inst);
  });

  aiRootGroup.add(new THREE.Mesh(mergePreparedGeometries(cowlGeos), hullCowlMat));
  aiRootGroup.add(new THREE.Mesh(mergePreparedGeometries(structRingGeos), structRingMat));

  // Бронепластины + цифровые модули всех 4 сфер (базовые матрицы статичны, раскрытие и наклон — в вершинном шейдере)
  const plateGeo = createBeveledTechPlateGeometry(0.38, 0.26, 0.032);
  const modGeo = createBeveledTechPlateGeometry(0.22, 0.10, 0.018);
  const plateInst = new THREE.InstancedMesh(plateGeo, plateMat, allPlates.length);
  const modInst = new THREE.InstancedMesh(modGeo, digitalModuleMat, allMods.length);
  plateInst.frustumCulled = false;
  modInst.frustumCulled = false;
  const plateAnimArr = new Float32Array(allPlates.length * 4);
  const modAnimArr = new Float32Array(allMods.length * 4);

  spherePlateRanges.forEach(([pStart, pEnd], sIdx) => {
    for (let i = pStart; i < pEnd; i++) {
      const p = allPlates[i];
      _tmpColor.setHex(p.colorHex);
      plateInst.setColorAt(i, _tmpColor);
      _tmpDummy.position.set(p.cx + p.nx * p.rBase, p.cy + p.ny * p.rBase, p.cz + p.nz * p.rBase);
      _tmpDummy.lookAt(p.cx + p.nx * p.rBase * 2, p.cy + p.ny * p.rBase * 2, p.cz + p.nz * p.rBase * 2);
      _tmpDummy.scale.set(p.radius * p.scale, p.radius * p.scale, p.radius);
      _tmpDummy.updateMatrix();
      plateInst.setMatrixAt(i, _tmpDummy.matrix);
      plateAnimArr[i * 4] = sIdx;
      plateAnimArr[i * 4 + 1] = 0.095 * (p.tier === 0 ? 0.72 : 1.15);
      plateAnimArr[i * 4 + 2] = p.ny >= 0 ? -1 : 1;
      plateAnimArr[i * 4 + 3] = 1 / p.scale;
    }
  });

  sphereModRanges.forEach(([mStart, mEnd], sIdx) => {
    for (let i = mStart; i < mEnd; i++) {
      const m = allMods[i];
      _tmpColor.setHex(m.colorHex);
      modInst.setColorAt(i, _tmpColor);
      _tmpDummy.position.set(m.cx + m.nx * m.rBase, m.cy + m.ny * m.rBase, m.cz + m.nz * m.rBase);
      _tmpDummy.lookAt(m.cx + m.nx * m.rBase * 2, m.cy + m.ny * m.rBase * 2, m.cz + m.nz * m.rBase * 2);
      _tmpDummy.scale.set(m.radius * m.scale, m.radius * m.scale, m.radius);
      _tmpDummy.updateMatrix();
      modInst.setMatrixAt(i, _tmpDummy.matrix);
      modAnimArr[i * 4] = sIdx;
      modAnimArr[i * 4 + 1] = 0.095 * (m.tier === 0 ? 0.82 : 1.25);
      modAnimArr[i * 4 + 2] = m.ny >= 0 ? -1 : 1;
      modAnimArr[i * 4 + 3] = 1 / m.scale;
    }
  });

  plateGeo.setAttribute('aPlateAnim', new THREE.InstancedBufferAttribute(plateAnimArr, 4));
  modGeo.setAttribute('aPlateAnim', new THREE.InstancedBufferAttribute(modAnimArr, 4));
  plateInst.instanceMatrix.needsUpdate = true;
  modInst.instanceMatrix.needsUpdate = true;
  if (plateInst.instanceColor) plateInst.instanceColor.needsUpdate = true;
  if (modInst.instanceColor) modInst.instanceColor.needsUpdate = true;
  aiRootGroup.add(plateInst, modInst);

  sphereRigs.forEach((rig, sIdx) => {
    let lastArmorOpen = 0;
    rig.setArmorAperture = (openAmt = 0) => {
      const clamped = Math.min(1, Math.max(0, openAmt));
      if (Math.abs(clamped - lastArmorOpen) < 0.002) return;
      lastArmorOpen = clamped;
      armorOpenUniform.value.setComponent(sIdx, clamped);
    };
    rig.updateProjection('idle', 'STANDBY // CORE LOCKED');
  });

  // Единый THREE.Points для потоковых частиц всех 4 сфер + пыли (1 draw call, 0 обновлений атрибутов на CPU)
  const dataGeo = new THREE.BufferGeometry();
  dataGeo.setAttribute('position', new THREE.BufferAttribute(sharedDataPos, 3));
  dataGeo.setAttribute('aColor', new THREE.BufferAttribute(sharedDataCol, 3));
  dataGeo.setAttribute('aSize', new THREE.BufferAttribute(sharedDataSize, 1));
  dataGeo.setAttribute('aStreamMeta', new THREE.BufferAttribute(sharedStreamMeta, 4));
  dataGeo.setAttribute('aSphereIdx', new THREE.BufferAttribute(sharedSphereIdx, 1));
  const dataPointsMat = createSharedDataPointsMat(dataPointSpriteTex);
  const dataPoints = new THREE.Points(dataGeo, dataPointsMat);
  dataPoints.frustumCulled = false;
  aiRootGroup.add(dataPoints);

  function updateChamberDust(dt, activity = 1.0) {
    dataPointsMat.uniforms.uDustTime.value += dt;
    dataPointsMat.uniforms.uDustTravel.value += (0.14 + activity * 0.1) * dt;
  }

  // Силовые кабели агентов + клеммные муфты с импульсной индикацией объединены в 1 draw call
  const cableUniforms = { uTime: { value: 0 } };
  const cableMat = new THREE.MeshStandardMaterial({
    color: 0xffffff,
    vertexColors: true,
    map: armorMaps.colorTex,
    normalMap: armorMaps.normalTex,
    normalScale: new THREE.Vector2(0.95, 0.95),
    roughnessMap: armorMaps.roughTex,
    roughness: 0.32,
    metalness: 0.72,
    envMapIntensity: 0.85,
  });
  cableMat.onBeforeCompile = (shader) => {
    shader.uniforms.uTime = cableUniforms.uTime;
    shader.vertexShader = 'attribute float aCablePulse;\nvarying float vCablePulse;\nvarying vec2 vCableUv;\n' + shader.vertexShader.replace(
      '#include <begin_vertex>',
      '#include <begin_vertex>\nvCablePulse = aCablePulse;\nvCableUv = uv;\n'
    );
    shader.fragmentShader = 'uniform float uTime;\nvarying float vCablePulse;\nvarying vec2 vCableUv;\n' + shader.fragmentShader.replace(
      '#include <emissivemap_fragment>',
      `
      #include <emissivemap_fragment>
      float wave = pow(0.5 + 0.5 * sin(vCableUv.x * 16.0 - uTime * 3.4), 3.0);
      float seam = smoothstep(0.32, 0.68, sin(vCableUv.y * 12.566));
      totalEmissiveRadiance += vColor * (0.24 + wave * 0.95 * vCablePulse) * (0.55 + 0.45 * seam);
      `
    );
  };

  const cableEndTargets = [
    new THREE.Vector3(-half, -half + 0.1, half),
    new THREE.Vector3(0, -half + 0.1, half),
    new THREE.Vector3(half, -half + 0.1, half),
  ];
  const cableParts = [];
  const collarBaseGeo = new THREE.CylinderGeometry(0.068, 0.082, 0.14, 10);
  const _cableDir = new THREE.Vector3();
  const _cableUp = new THREE.Vector3(0, 1, 0);
  const _cableQuat = new THREE.Quaternion();
  const _cableMat4 = new THREE.Matrix4();
  const _cableScale = new THREE.Vector3(1, 1, 1);

  agentSpecs.forEach((spec, idx) => {
    const start = spec.posVec;
    const end = cableEndTargets[idx];
    const mid = new THREE.Vector3().lerpVectors(start, end, 0.5);
    mid.y -= 0.24;
    const curve = new THREE.CatmullRomCurve3([start, mid, end]);
    const tube = new THREE.TubeGeometry(curve, 24, 0.042, 10, false);
    const prepTube = prepareGeometry(tube, null, 0x334155);
    tube.dispose();

    const tubeCol = prepTube.getAttribute('color');
    const cAccent = _tmpColor.setHex(spec.accent);
    const tubePulse = new Float32Array(tubeCol.count).fill(1.0);
    for (let v = 0; v < tubeCol.count; v++) {
      tubeCol.setXYZ(v, 0.16 + cAccent.r * 0.45, 0.20 + cAccent.g * 0.45, 0.28 + cAccent.b * 0.45);
    }
    prepTube.setAttribute('aCablePulse', new THREE.BufferAttribute(tubePulse, 1));
    cableParts.push(prepTube);

    // Торцевые клеммные муфты на концах кабеля
    [0.06, 0.94].forEach((ct) => {
      const pt = curve.getPointAt(ct);
      _cableDir.copy(curve.getTangentAt(ct)).normalize();
      _cableQuat.setFromUnitVectors(_cableUp, _cableDir);
      _cableMat4.compose(pt, _cableQuat, _cableScale);
      const collar = prepareGeometry(collarBaseGeo, _cableMat4, 0x94a3b8);
      const collarPulse = new Float32Array(collar.getAttribute('position').count).fill(0.15);
      collar.setAttribute('aCablePulse', new THREE.BufferAttribute(collarPulse, 1));
      cableParts.push(collar);
    });
  });
  collarBaseGeo.dispose();
  aiRootGroup.add(new THREE.Mesh(mergePreparedGeometries(cableParts), cableMat));

  // Присоединяем вспомогательную функцию обновления инстансов к каждому сферическому ригу
  const agentSpheres = sphereRigs.slice(0, 3);
  const flagshipSphere = sphereRigs[3];

  function updateSphereInstance(sphere, dt, t, intensity = 1.0) {
    const { sIdx, radius, position } = sphere;

    sphere.coreRot.y += dt * 1.1 * intensity;
    sphere.coreRot.x += dt * 0.7 * intensity;
    const pulse = 0.94 + Math.sin(t * 3.8) * 0.08 * intensity;
    _tmpQuat.setFromEuler(sphere.coreRot);
    _tmpScale.setScalar(radius * pulse);
    _tmpMat4.compose(position, _tmpQuat, _tmpScale);
    coreInst.setMatrixAt(sIdx, _tmpMat4);

    sphere.cageRot.y -= dt * 0.65 * intensity;
    sphere.cageRot.z += dt * 0.45 * intensity;
    _tmpQuat.setFromEuler(sphere.cageRot);
    _tmpScale.setScalar(radius);
    _tmpMat4.compose(position, _tmpQuat, _tmpScale);
    coreCageInst.setMatrixAt(sIdx, _tmpMat4);

    sphere.codeRotY += dt * 0.25 * intensity;
    _tmpEuler.set(0, sphere.codeRotY, 0);
    _tmpQuat.setFromEuler(_tmpEuler);
    _tmpMat4.compose(position, _tmpQuat, _tmpScale);
    codeSphereInst.setMatrixAt(sIdx, _tmpMat4);

    sphere.wireRotY -= dt * 0.12 * intensity;
    _tmpEuler.set(0, sphere.wireRotY, 0);
    _tmpQuat.setFromEuler(_tmpEuler);
    _tmpMat4.compose(position, _tmpQuat, _tmpScale);
    wireShellInst.setMatrixAt(sIdx, _tmpMat4);

    sphere.dataRingRot.y += dt * 0.42 * intensity;
    const ringR = radius * (sphere.isFlagship ? 1.24 : 1.28);
    _tmpQuat.setFromEuler(sphere.dataRingRot);
    _tmpScale.setScalar(ringR);
    _tmpMat4.compose(position, _tmpQuat, _tmpScale);
    dataRingBandInst.setMatrixAt(sIdx, _tmpMat4);

    _tmpEuler.set(Math.PI / 2, 0, 0);
    _tmpDummy.quaternion.copy(_tmpQuat).multiply(_tmpQuat.setFromEuler(_tmpEuler));
    _tmpMat4.compose(position, _tmpDummy.quaternion, _tmpScale);
    dataRingCoreInst.setMatrixAt(sIdx, _tmpMat4);

    for (let r = 0; r < 3; r++) {
      const rEuler = sphere.ringRots[r];
      rEuler.x += dt * (0.55 + r * 0.25) * intensity * (r % 2 === 0 ? 1 : -1);
      rEuler.y += dt * (0.7 + r * 0.2) * intensity;
      _tmpQuat.setFromEuler(rEuler);
      _tmpScale.setScalar(sphere.ringRadii[r]);
      _tmpMat4.compose(position, _tmpQuat, _tmpScale);
      const flatIdx = sIdx * 3 + r;
      gimbalBodyInst.setMatrixAt(flatIdx, _tmpMat4);
      gimbalTrackInst.setMatrixAt(flatIdx, _tmpMat4);
    }

    sphere.dataStreamPhase += dt * intensity;
    dataPointsMat.uniforms.uStreamPhases.value.setComponent(sIdx, sphere.dataStreamPhase);

    if (sphere.isFlagship) {
      sharedCodeTex.offset.y -= dt * 0.18 * intensity;
      sharedCodeTex.offset.x += dt * 0.06 * intensity;
      sharedDataRingTex.offset.x -= dt * 0.16 * intensity;
      outerShellMat.uniforms.uTime.value = t * intensity;
      cableUniforms.uTime.value = t;

      coreInst.instanceMatrix.needsUpdate = true;
      coreCageInst.instanceMatrix.needsUpdate = true;
      codeSphereInst.instanceMatrix.needsUpdate = true;
      wireShellInst.instanceMatrix.needsUpdate = true;
      dataRingBandInst.instanceMatrix.needsUpdate = true;
      dataRingCoreInst.instanceMatrix.needsUpdate = true;
      gimbalBodyInst.instanceMatrix.needsUpdate = true;
      gimbalTrackInst.instanceMatrix.needsUpdate = true;
    }
  }

  sphereRigs.forEach(s => {
    s._updateInstance = (dt, t, intensity) => updateSphereInstance(s, dt, t, intensity);
  });
  // Инициализация стартовых матриц всех инстансов
  sphereRigs.forEach(s => updateSphereInstance(s, 0, 0, 1));

  function setVisible(visible) {
    aiRootGroup.visible = Boolean(visible);
  }

  return { agentSpecs, agentSpheres, flagshipPos, flagshipSphere, updateChamberDust, aiRootGroup, setVisible };
}

export function updateTechnosphereAnimation(sphere, dt, t, intensity = 1.0) {
  sphere._updateInstance?.(dt, t, intensity);
}
