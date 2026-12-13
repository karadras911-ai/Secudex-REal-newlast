import * as THREE from 'three';
import { configureCrispTexture, configureDynamicTexture, configureUiTextTexture, createLogoTextureAndFallback, heightCanvasToNormalTex } from '../core/textures.js';
import { prepareGeometry, mergePreparedGeometries, createChamferedBoxGeometry } from '../core/geometryMerge.js';
import { createTunnelPulseLinesMat, createTunnelTickerMat, createSpaceFlightWarpMat, createVolumetricBeamMat, createSpatialCoordGridMat } from '../core/shaders.js';
import { computeSpaceFlightMotion } from '../stages/timelineMath.js';
import { LOGO_ASSET_URL, CUBE_SIZE } from '../config/constants.js';

export function createBalancedSpace(scene, deviceProfileOrIsMobile, camera = null) {
  const isMobile = typeof deviceProfileOrIsMobile === 'boolean'
    ? deviceProfileOrIsMobile
    : Boolean(deviceProfileOrIsMobile?.isMobileLayout);
  const profile = typeof deviceProfileOrIsMobile === 'object' && deviceProfileOrIsMobile !== null
    ? deviceProfileOrIsMobile
    : {
      starCount: isMobile ? 1600 : 2600,
      galaxyParticleScale: isMobile ? 0.72 : 1.0,
      galaxyNebulaLayers: isMobile ? 1 : 2,
      parallaxDepthMul: isMobile ? 0.65 : 1.0,
    };

  const spaceGroup = new THREE.Group();

  const starCount = profile.starCount || 2200;
  const sPos = new Float32Array(starCount * 3);
  const sCol = new Float32Array(starCount * 3);
  const sSeed = new Float32Array(starCount * 3);
  // Натуральные астрономические спектральные классы звёзд (O/B голубоватые, A/F белые, G/K тёпло-кремовые)
  const palette = [
    new THREE.Color(0xf8fafc), // чистый белый (F/A)
    new THREE.Color(0xdbeafe), // холодный голубовато-белый (B)
    new THREE.Color(0xfef3c7), // мягкий кремово-жёлтый (G)
    new THREE.Color(0xbfdbfe), // яркий бело-голубой (O/B)
    new THREE.Color(0xfde68a), // редкий тёплый гигант (K)
    new THREE.Color(0xe2e8f0), // далёкий нейтрально-белый
  ];
  for (let i = 0; i < starCount; i++) {
    const layer = i % 12;
    let r;
    if (layer === 0) {
      r = 22 + Math.random() * 14; // ближний слой
    } else if (layer < 5) {
      r = 40 + Math.random() * 44; // средний слой параллакса
    } else {
      r = 88 + Math.random() * 92; // глубокий фон Млечного Пути
    }
    const isMilkyBand = i % 3 === 0;
    const theta = Math.random() * Math.PI * 2;
    const phi = isMilkyBand
      ? Math.PI * 0.5 + (Math.random() - 0.5) * 0.34
      : Math.acos(2 * Math.random() - 1);

    let sx = r * Math.sin(phi) * Math.cos(theta);
    let sy = r * Math.cos(phi);
    let sz = r * Math.sin(phi) * Math.sin(theta);
    if (isMilkyBand) {
      // Диагональный наклон полосы Млечного Пути для глубины неба
      const tilt = 0.48;
      const ny = sy * Math.cos(tilt) - sx * Math.sin(tilt);
      const nx = sy * Math.sin(tilt) + sx * Math.cos(tilt);
      sx = nx;
      sy = ny;
    }
    sPos[i * 3] = sx;
    sPos[i * 3 + 1] = sy + 6;
    sPos[i * 3 + 2] = sz - 14;

    const col = palette[Math.floor(Math.pow(Math.random(), 1.35) * palette.length) % palette.length];
    const mag = Math.pow(Math.random(), 2.4); // много мелких тусклых + редкие яркие звёзды
    const dim = (layer >= 5 ? 0.55 : 0.92) * (0.42 + mag * 0.68);
    sCol[i * 3] = col.r * dim;
    sCol[i * 3 + 1] = col.g * dim;
    sCol[i * 3 + 2] = col.b * dim;
    sSeed[i * 3] = Math.random() * Math.PI * 2;
    sSeed[i * 3 + 1] = 0.6 + Math.random() * 1.9;
    // sizeTier: 70% мелких (0.42..0.72), 24% средних (0.85..1.15), 6% ярких навигационных (1.55..2.15)
    const isHeroStar = (i % 19 === 0) && layer < 5;
    sSeed[i * 3 + 2] = isHeroStar
      ? 1.55 + Math.random() * 0.65
      : (layer >= 5 ? 0.42 + Math.random() * 0.35 : 0.68 + Math.random() * 0.52);
  }

  const starOrbTex = (() => {
    const c = document.createElement('canvas');
    c.width = c.height = 64;
    const ctx = c.getContext('2d');
    const g = ctx.createRadialGradient(32, 32, 0.4, 32, 32, 30);
    g.addColorStop(0, 'rgba(255,255,255,1)');
    g.addColorStop(0.16, 'rgba(241,245,249,0.88)');
    g.addColorStop(0.45, 'rgba(203,213,225,0.22)');
    g.addColorStop(1, 'rgba(0,0,0,0)');
    ctx.fillStyle = g;
    ctx.fillRect(0, 0, 64, 64);
    const tex = new THREE.CanvasTexture(c);
    tex.colorSpace = THREE.SRGBColorSpace;
    return tex;
  })();

  const sGeo = new THREE.BufferGeometry();
  sGeo.setAttribute('position', new THREE.BufferAttribute(sPos, 3));
  sGeo.setAttribute('aStarColor', new THREE.BufferAttribute(sCol, 3));
  sGeo.setAttribute('aSeed', new THREE.BufferAttribute(sSeed, 3));

  const starMat = new THREE.ShaderMaterial({
    uniforms: {
      uTime: { value: 0 },
      uPointSize: { value: isMobile ? 15.0 : 18.0 },
    },
    vertexShader: `
      attribute vec3 aStarColor;
      attribute vec3 aSeed;
      uniform float uTime;
      uniform float uPointSize;
      varying vec3 vColor;
      varying float vTwinkle;
      varying float vSpike;
      void main() {
        vColor = aStarColor;
        vTwinkle = 0.72 + 0.28 * sin(uTime * aSeed.y + aSeed.x);
        vSpike = smoothstep(1.35, 1.9, aSeed.z);
        vec4 mvPosition = modelViewMatrix * vec4(position, 1.0);
        float rawSize = (uPointSize * aSeed.z * (0.90 + 0.14 * vTwinkle)) / max(1.0, -mvPosition.z * 0.085);
        gl_PointSize = clamp(rawSize, 1.1, 10.5);
        gl_Position = projectionMatrix * mvPosition;
      }
    `,
    fragmentShader: `
      varying vec3 vColor;
      varying float vTwinkle;
      varying float vSpike;
      void main() {
        vec2 uv = gl_PointCoord - 0.5;
        float d = length(uv);
        if (d > 0.5) discard;
        // Острое звёздное ядро вместо размытого шарика
        float core = exp(-d * d * 42.0);
        float halo = exp(-d * 8.5) * 0.34;
        // Тонкие 4-лучевые оптические дифракционные лучики только на ярких звёздах
        float ax = exp(-abs(uv.y) * 34.0) * exp(-abs(uv.x) * 6.5);
        float ay = exp(-abs(uv.x) * 34.0) * exp(-abs(uv.y) * 6.5);
        float spikes = (ax + ay) * 0.42 * vSpike;
        float intensity = clamp(core + halo + spikes, 0.0, 1.0);
        if (intensity < 0.02) discard;
        vec3 col = mix(vColor, vec3(1.0), core * 0.65);
        gl_FragColor = vec4(col, intensity * 0.94 * vTwinkle);
      }
    `,
    transparent: true,
    depthWrite: false,
  });
  spaceGroup.add(new THREE.Points(sGeo, starMat));

  const makeGalaxyCombinedGlowTex = (coreColorHex, midColorHex, haloColorHex, coreOp, haloOp) => {
    const c = document.createElement('canvas');
    c.width = c.height = 512;
    const ctx = c.getContext('2d');
    const cCol = new THREE.Color(coreColorHex);
    const mCol = new THREE.Color(midColorHex);
    const hCol = new THREE.Color(haloColorHex);

    const gHalo = ctx.createRadialGradient(256, 256, 4, 256, 256, 250);
    gHalo.addColorStop(0, `rgba(${Math.round(mCol.r * 255)}, ${Math.round(mCol.g * 255)}, ${Math.round(mCol.b * 255)}, ${haloOp})`);
    gHalo.addColorStop(0.38, `rgba(${Math.round(hCol.r * 255)}, ${Math.round(hCol.g * 255)}, ${Math.round(hCol.b * 255)}, ${(haloOp * 0.56).toFixed(3)})`);
    gHalo.addColorStop(0.75, `rgba(${Math.round(hCol.r * 255)}, ${Math.round(hCol.g * 255)}, ${Math.round(hCol.b * 255)}, ${(haloOp * 0.16).toFixed(3)})`);
    gHalo.addColorStop(1, 'rgba(0,0,0,0)');
    ctx.fillStyle = gHalo;
    ctx.fillRect(0, 0, 512, 512);

    const gCore = ctx.createRadialGradient(256, 256, 2, 256, 256, 128);
    gCore.addColorStop(0, `rgba(${Math.round(cCol.r * 255)}, ${Math.round(cCol.g * 255)}, ${Math.round(cCol.b * 255)}, ${coreOp})`);
    gCore.addColorStop(0.24, `rgba(${Math.round(cCol.r * 255)}, ${Math.round(cCol.g * 255)}, ${Math.round(cCol.b * 255)}, ${(coreOp * 0.54).toFixed(3)})`);
    gCore.addColorStop(0.62, `rgba(${Math.round(mCol.r * 255)}, ${Math.round(mCol.g * 255)}, ${Math.round(mCol.b * 255)}, ${(coreOp * 0.16).toFixed(3)})`);
    gCore.addColorStop(1, 'rgba(0,0,0,0)');
    ctx.fillStyle = gCore;
    ctx.fillRect(0, 0, 512, 512);

    const tex = new THREE.CanvasTexture(c);
    tex.colorSpace = THREE.SRGBColorSpace;
    return tex;
  };

  const makeGalaxyNebulaDiskTex = (coreHex, midHex, outerHex, h2Hex, arms, twist, armTightness, barStretch = 1.0) => {
    const c = document.createElement('canvas');
    c.width = c.height = 512;
    const ctx = c.getContext('2d');
    const cCore = new THREE.Color(coreHex);
    const cMid = new THREE.Color(midHex);
    const cOut = new THREE.Color(outerHex);
    const cH2 = new THREE.Color(h2Hex);
    ctx.clearRect(0, 0, 512, 512);

    // Мягкий эллиптический балдж/перемычка в центре галактики
    ctx.save();
    ctx.translate(256, 256);
    ctx.scale(barStretch, 1.0);
    const gBulge = ctx.createRadialGradient(0, 0, 2, 0, 0, 92);
    gBulge.addColorStop(0, `rgba(${Math.round(cCore.r * 255)},${Math.round(cCore.g * 255)},${Math.round(cCore.b * 255)},0.72)`);
    gBulge.addColorStop(0.42, `rgba(${Math.round(cMid.r * 255)},${Math.round(cMid.g * 255)},${Math.round(cMid.b * 255)},0.24)`);
    gBulge.addColorStop(1, 'rgba(0,0,0,0)');
    ctx.fillStyle = gBulge;
    ctx.beginPath();
    ctx.arc(0, 0, 92, 0, Math.PI * 2);
    ctx.fill();
    ctx.restore();

    // Богатые спиральные рукава и редкие H-II области звездообразования
    const maxR = 236;
    for (let a = 0; a < arms; a++) {
      for (let step = 12; step < maxR; step += 3) {
        const t = step / maxR;
        const ang = (a * Math.PI * 2) / arms + Math.log(1 + t * twist * 6.5) * armTightness;
        const px = 256 + Math.cos(ang) * step;
        const py = 256 + Math.sin(ang) * step;
        const rad = 16 + t * 34;
        const mixCol = t < 0.35
          ? cCore.clone().lerp(cMid, t / 0.35)
          : cMid.clone().lerp(cOut, (t - 0.35) / 0.65);
        const alpha = (1 - t * 0.72) * 0.145;
        const g = ctx.createRadialGradient(px, py, 1, px, py, rad);
        g.addColorStop(0, `rgba(${Math.round(mixCol.r * 255)},${Math.round(mixCol.g * 255)},${Math.round(mixCol.b * 255)},${alpha.toFixed(3)})`);
        g.addColorStop(0.55, `rgba(${Math.round(mixCol.r * 255)},${Math.round(mixCol.g * 255)},${Math.round(mixCol.b * 255)},${(alpha * 0.35).toFixed(3)})`);
        g.addColorStop(1, 'rgba(0,0,0,0)');
        ctx.fillStyle = g;
        ctx.fillRect(px - rad, py - rad, rad * 2, rad * 2);

        if (step % 24 === 0 && t > 0.22 && t < 0.78) {
          const hpx = px + Math.cos(ang + 1.2) * (rad * 0.22);
          const hpy = py + Math.sin(ang + 1.2) * (rad * 0.22);
          const hRad = 7 + (step % 5);
          const gh = ctx.createRadialGradient(hpx, hpy, 0.5, hpx, hpy, hRad);
          gh.addColorStop(0, `rgba(${Math.round(cH2.r * 255)},${Math.round(cH2.g * 255)},${Math.round(cH2.b * 255)},0.18)`);
          gh.addColorStop(1, 'rgba(0,0,0,0)');
          ctx.fillStyle = gh;
          ctx.fillRect(hpx - hRad, hpy - hRad, hRad * 2, hRad * 2);
        }
      }
    }

    // Тёмные межзвёздные пылевые полосы по внутреннему краю рукавов (фотореалистичный контраст)
    ctx.save();
    ctx.globalCompositeOperation = 'destination-out';
    for (let a = 0; a < arms; a++) {
      ctx.beginPath();
      for (let step = 18; step < maxR * 0.88; step += 4) {
        const t = step / maxR;
        const ang = (a * Math.PI * 2) / arms + Math.log(1 + t * twist * 6.5) * armTightness - 0.16;
        const px = 256 + Math.cos(ang) * step * 0.94;
        const py = 256 + Math.sin(ang) * step * 0.94;
        if (step === 18) ctx.moveTo(px, py);
        else ctx.lineTo(px, py);
      }
      ctx.strokeStyle = 'rgba(0, 0, 0, 0.42)';
      ctx.lineWidth = 7;
      ctx.lineCap = 'round';
      ctx.stroke();
    }
    ctx.restore();

    const tex = new THREE.CanvasTexture(c);
    tex.colorSpace = THREE.SRGBColorSpace;
    return tex;
  };

  const createRealisticGalaxy = (cfg) => {
    const tiltGroup = new THREE.Group();
    const diskGroup = new THREE.Group();
    const count = Math.max(1400, Math.round(cfg.count * (profile.galaxyParticleScale || 1.0)));
    const gPos = new Float32Array(count * 3);
    const gCol = new Float32Array(count * 3);
    const tmpCol = new THREE.Color();

    for (let i = 0; i < count; i++) {
      const arm = i % cfg.arms;
      const radialT = Math.pow(Math.random(), cfg.radialPow);
      const dist = radialT * cfg.radius;
      const isCoreBulge = radialT < 0.22;
      const isHaloCluster = i % 15 === 0;
      const isH2Knot = !isCoreBulge && !isHaloCluster && radialT > 0.25 && radialT < 0.78 && (i % 19 === 0);

      let px, py, pz;
      if (isHaloCluster) {
        const theta = Math.random() * Math.PI * 2;
        const phi = Math.acos(2 * Math.random() - 1);
        const hr = (0.18 + Math.random() * 0.82) * cfg.radius;
        px = hr * Math.sin(phi) * Math.cos(theta);
        py = hr * Math.cos(phi) * 0.38;
        pz = hr * Math.sin(phi) * Math.sin(theta);
      } else if (isCoreBulge) {
        const theta = Math.random() * Math.PI * 2;
        const bulgeR = Math.pow(Math.random(), 0.72) * cfg.radius * 0.24;
        px = Math.cos(theta) * bulgeR * cfg.barStretch;
        py = (Math.random() - 0.5) * 1.05 * (1 - bulgeR / (cfg.radius * 0.30));
        pz = Math.sin(theta) * bulgeR;
      } else {
        const logAngle = Math.log(1 + dist * cfg.twist) * cfg.armTightness;
        const scatter = (Math.random() - 0.5) * (0.18 + radialT * cfg.scatterScale);
        const angle = logAngle + (arm * Math.PI * 2) / cfg.arms + scatter;
        px = Math.cos(angle) * dist;
        py = (Math.random() - 0.5) * (0.58 / (1 + dist * 0.32));
        pz = Math.sin(angle) * dist;
      }

      gPos[i * 3] = px;
      gPos[i * 3 + 1] = py;
      gPos[i * 3 + 2] = pz;

      if (isH2Knot) {
        tmpCol.copy(cfg.h2Color);
      } else if (radialT < 0.22) {
        tmpCol.copy(cfg.coreColor).lerp(cfg.midColor, radialT / 0.22);
      } else if (radialT < 0.64) {
        tmpCol.copy(cfg.midColor).lerp(cfg.outerColor, (radialT - 0.22) / 0.42);
      } else {
        tmpCol.copy(cfg.outerColor).lerp(cfg.haloColor, (radialT - 0.64) / 0.36);
      }
      const lum = (isHaloCluster ? 0.55 : (isCoreBulge ? 0.85 : 0.70)) + Math.random() * 0.42;
      gCol[i * 3] = Math.min(1, tmpCol.r * lum);
      gCol[i * 3 + 1] = Math.min(1, tmpCol.g * lum);
      gCol[i * 3 + 2] = Math.min(1, tmpCol.b * lum);
    }

    const geo = new THREE.BufferGeometry();
    geo.setAttribute('position', new THREE.BufferAttribute(gPos, 3));
    geo.setAttribute('color', new THREE.BufferAttribute(gCol, 3));
    diskGroup.add(new THREE.Points(geo, new THREE.PointsMaterial({
      size: cfg.starSize,
      map: starOrbTex,
      alphaTest: 0.01,
      vertexColors: true,
      transparent: true,
      opacity: cfg.starOpacity || 0.94,
      blending: THREE.AdditiveBlending,
      depthWrite: false,
      fog: false,
    })));

    const dustTex = makeGalaxyNebulaDiskTex(
      cfg.coreGlowHex,
      cfg.midGlowHex,
      cfg.haloGlowHex,
      cfg.h2Hex,
      cfg.arms,
      cfg.twist,
      cfg.armTightness,
      cfg.barStretch
    );
    const nebulaLayers = profile.galaxyNebulaLayers || 1;
    const dustDisk = new THREE.Mesh(
      new THREE.PlaneGeometry(cfg.radius * 2.18, cfg.radius * 2.18),
      new THREE.MeshBasicMaterial({
        map: dustTex,
        transparent: true,
        opacity: nebulaLayers >= 3 ? 0.84 : (nebulaLayers === 2 ? 0.72 : 0.56),
        blending: THREE.AdditiveBlending,
        depthWrite: false,
        side: THREE.DoubleSide,
        fog: false,
      })
    );
    dustDisk.rotation.x = -Math.PI / 2;
    diskGroup.add(dustDisk);

    const combinedGlowTex = makeGalaxyCombinedGlowTex(
      cfg.coreGlowHex, cfg.midGlowHex, cfg.haloGlowHex, cfg.coreGlowOpacity, cfg.haloGlowOpacity
    );
    const glowSprite = new THREE.Sprite(new THREE.SpriteMaterial({
      map: combinedGlowTex,
      color: 0xffffff,
      transparent: true,
      opacity: 0.94,
      blending: THREE.AdditiveBlending,
      depthWrite: false,
      fog: false,
    }));
    glowSprite.scale.set(...cfg.haloGlowScale);
    diskGroup.add(glowSprite);

    tiltGroup.add(diskGroup);
    tiltGroup.position.set(...cfg.pos);
    tiltGroup.rotation.set(...cfg.rot);
    tiltGroup.scale.setScalar(cfg.scale);
    spaceGroup.add(tiltGroup);
    return { diskGroup, tiltGroup, basePos: [...cfg.pos] };
  };

  // Натуральные фотореалистичные спиральные галактики (кремово-золотое ядро, пылевые рукава и сапфировая периферия)
  const gLeftSpiral = createRealisticGalaxy({
    pos: isMobile ? [-11.8, 17.8, -48] : [-21.8, 19.4, -52],
    rot: [0.64, 0.28, 0.34],
    scale: isMobile ? 1.06 : 1.40,
    count: 3400,
    arms: 2,
    radius: 11.2,
    radialPow: 1.52,
    barStretch: 1.0,
    twist: 1.42,
    armTightness: 2.85,
    scatterScale: 0.48,
    starSize: 0.38,
    starOpacity: 0.96,
    coreColor: new THREE.Color(0xfff6dc),
    midColor: new THREE.Color(0xbcd6ff),
    outerColor: new THREE.Color(0x5b8ce6),
    haloColor: new THREE.Color(0x2a457a),
    h2Color: new THREE.Color(0xe6889e),
    coreGlowHex: 0xfff3d4,
    midGlowHex: 0x8fb8ff,
    haloGlowHex: 0x456eb8,
    h2Hex: 0xe3849c,
    coreGlowOpacity: 0.78,
    haloGlowOpacity: 0.36,
    haloGlowScale: [15.5, 9.8, 1],
  });

  const gRightBarred = createRealisticGalaxy({
    pos: isMobile ? [12.4, 19.2, -52] : [22.8, 21.0, -56],
    rot: [1.08, -0.42, -0.34],
    scale: isMobile ? 1.08 : 1.46,
    count: 3600,
    arms: 3,
    radius: 11.8,
    radialPow: 1.38,
    barStretch: 1.78,
    twist: 1.38,
    armTightness: 2.55,
    scatterScale: 0.42,
    starSize: 0.40,
    starOpacity: 0.95,
    coreColor: new THREE.Color(0xfff0cc),
    midColor: new THREE.Color(0xcbdfff),
    outerColor: new THREE.Color(0x6b9ae8),
    haloColor: new THREE.Color(0x2c477d),
    h2Color: new THREE.Color(0xeba173),
    coreGlowHex: 0xfce7bd,
    midGlowHex: 0x99bef7,
    haloGlowHex: 0x4b70b8,
    h2Hex: 0xe69c70,
    coreGlowOpacity: 0.74,
    haloGlowOpacity: 0.34,
    haloGlowScale: [16.5, 8.6, 1],
  });

  scene.add(spaceGroup);

  // Едва заметная, но чётко осязаемая 3D-координатная сетка-плоскость на уровне платформы куба (1 draw call на GPU)
  const coordGridY = 0.1 - CUBE_SIZE * 0.5 - 0.89;
  const coordGridMat = createSpatialCoordGridMat();
  const coordGridMesh = new THREE.Mesh(new THREE.PlaneGeometry(124, 124, 1, 1), coordGridMat);
  coordGridMesh.rotation.x = -Math.PI / 2;
  coordGridMesh.position.set(0, coordGridY, 0.45);
  coordGridMesh.renderOrder = -2;
  scene.add(coordGridMesh);

  // Оптимизированный GPU-шейдерный 3D-объём звёздного перелёта (1 draw call, активируется только при ускорении камеры)
  const warpStarCount = isMobile ? 150 : 250;
  const warpGeo = new THREE.PlaneGeometry(1, 1);
  const wBasePos = new Float32Array(warpStarCount * 3);
  const wCol = new Float32Array(warpStarCount * 3);
  const wSeed = new Float32Array(warpStarCount * 3);
  for (let i = 0; i < warpStarCount; i++) {
    // Распределяем по боковому цилиндрическому кольцу вокруг центральной оси взгляда
    const angle = Math.random() * Math.PI * 2;
    const rad = 2.6 + Math.pow(Math.random(), 0.72) * 14.5;
    wBasePos[i * 3] = Math.cos(angle) * rad;
    wBasePos[i * 3 + 1] = Math.sin(angle) * rad * 0.72;
    wBasePos[i * 3 + 2] = -2.0 - Math.random() * 36.0;

    const c = palette[i % palette.length];
    const bright = 0.72 + Math.random() * 0.28;
    wCol[i * 3] = c.r * bright;
    wCol[i * 3 + 1] = c.g * bright;
    wCol[i * 3 + 2] = c.b * bright;

    wSeed[i * 3] = Math.random() * Math.PI * 2;
    wSeed[i * 3 + 1] = 0.75 + Math.random() * 0.85;
    wSeed[i * 3 + 2] = 0.65 + Math.random() * 0.85;
  }
  const spaceFlightGeo = new THREE.InstancedBufferGeometry();
  spaceFlightGeo.index = warpGeo.index;
  spaceFlightGeo.attributes.position = warpGeo.attributes.position;
  spaceFlightGeo.attributes.uv = warpGeo.attributes.uv;
  spaceFlightGeo.setAttribute('aBasePos', new THREE.InstancedBufferAttribute(wBasePos, 3));
  spaceFlightGeo.setAttribute('aStarColor', new THREE.InstancedBufferAttribute(wCol, 3));
  spaceFlightGeo.setAttribute('aStarSeed', new THREE.InstancedBufferAttribute(wSeed, 3));
  spaceFlightGeo.instanceCount = warpStarCount;

  const spaceFlightMat = createSpaceFlightWarpMat();
  const spaceFlightMesh = new THREE.Mesh(spaceFlightGeo, spaceFlightMat);
  spaceFlightMesh.frustumCulled = false;
  spaceFlightMesh.visible = false;
  if (camera) {
    camera.add(spaceFlightMesh);
    scene.add(camera);
  } else {
    spaceGroup.add(spaceFlightMesh);
  }

  let hasPrevCamPos = false;
  const _prevCamPos = new THREE.Vector3();
  const _camDeltaWorld = new THREE.Vector3();
  const _camVelLocal = new THREE.Vector3();
  const _invCamQuat = new THREE.Quaternion();
  const _smoothCamVel = { x: 0, y: 0, z: 0 };
  const _flightState = { vx: 0, vy: 0, vz: 0, speed: 0, opacity: 0, stretch: 1 };

  function updateSpace(dt, t, camPos = null, activeCam = null, rushBoost = 0) {
    starMat.uniforms.uTime.value = t;
    coordGridMat.uniforms.uTime.value = t;
    gLeftSpiral.diskGroup.rotation.y += dt * 0.036;
    gRightBarred.diskGroup.rotation.y -= dt * 0.032;
    if (camPos) {
      const pMul = (profile.parallaxDepthMul || 1.0) * 0.035;
      spaceGroup.rotation.y = Math.max(-0.08, Math.min(0.08, -camPos.x * pMul * 0.08));
      spaceGroup.rotation.x = Math.max(-0.05, Math.min(0.05, camPos.y * pMul * 0.02));
    }

    const camRef = activeCam || camera;
    if (camRef && dt > 0.0001) {
      if (!hasPrevCamPos) {
        _prevCamPos.copy(camRef.position);
        hasPrevCamPos = true;
      }
      _camDeltaWorld.subVectors(camRef.position, _prevCamPos);
      _prevCamPos.copy(camRef.position);

      // Отсекаем только мгновенные телепорты камеры, вычисляя точную скорость по фактическому dt кадра
      const velDt = Math.min(0.65, Math.max(0.001, dt));
      const safeDt = Math.min(0.08, velDt);
      const deltaLen = _camDeltaWorld.length();
      if (deltaLen > Math.max(30.0, 280.0 * velDt)) {
        _camVelLocal.set(0, 0, 0);
        _smoothCamVel.x = 0;
        _smoothCamVel.y = 0;
        _smoothCamVel.z = 0;
      } else {
        _camVelLocal.copy(_camDeltaWorld).divideScalar(velDt);
        _invCamQuat.copy(camRef.quaternion).invert();
        _camVelLocal.applyQuaternion(_invCamQuat);
      }

      computeSpaceFlightMotion(_camVelLocal, _smoothCamVel, safeDt, rushBoost, _flightState);
      _smoothCamVel.x += (_camVelLocal.x - _smoothCamVel.x) * (1 - Math.exp(-12.0 * safeDt));
      _smoothCamVel.y += (_camVelLocal.y - _smoothCamVel.y) * (1 - Math.exp(-12.0 * safeDt));
      _smoothCamVel.z += (_camVelLocal.z - _smoothCamVel.z) * (1 - Math.exp(-12.0 * safeDt));

      // Искры/блики звёздного перелёта при движении камеры и первом полёте к SECUDEX временно отключены
      spaceFlightMesh.visible = false;
      spaceFlightMat.uniforms.uOpacity.value = 0;
    }
  }

  return {
    spaceGroup,
    coordGridMesh,
    galaxies: [gLeftSpiral.diskGroup, gRightBarred.diskGroup],
    isWarpActive: () => spaceFlightMesh.visible && spaceFlightMat.uniforms.uOpacity.value > 0.36,
    setGridVisible: (visible) => { coordGridMesh.visible = Boolean(visible); },
    updateSpace,
  };
}

// Общая GLSL-маска заставки «Сканер SECUDEX» для щита и надписи (координаты — плоскость logoGroup).
// Каждый из 4 проходов луча (слева, сверху, справа, снизу) накрывает логотип и добавляет +1 к уровню проявления (0..4).
// Стоимость — несколько smoothstep/exp на фрагмент: без текстур, циклов и ветвлений по данным, дёшево для Intel UHD.
const LOGO_SCAN_GLSL = `
  uniform vec4 uScanP;
  uniform vec4 uScanRect;
  uniform float uRevealMode;
  uniform float uScanTime;
  float logoScanBand(float coord, float front, float p) {
    float bandOn = step(0.001, p) * step(p, 0.999);
    float d = (coord - front) / 0.032;
    float dw = (coord - front) / 0.16;
    return bandOn * (exp(-d * d) + exp(-dw * dw) * 0.28);
  }
  float logoScanLevel(vec2 p, out float beam) {
    beam = 0.0;
    if (uRevealMode < 0.5) return 4.0;
    const float pad = 0.12;
    const float soft = 0.06;
    vec2 lo = uScanRect.xy - pad;
    vec2 hi = uScanRect.zw + pad;
    float f0 = mix(lo.x, hi.x, uScanP.x);
    float f1 = mix(hi.y, lo.y, uScanP.y);
    float f2 = mix(hi.x, lo.x, uScanP.z);
    float f3 = mix(lo.y, hi.y, uScanP.w);
    float c0 = 1.0 - smoothstep(f0 - soft, f0 + soft, p.x);
    float c1 = smoothstep(f1 - soft, f1 + soft, p.y);
    float c2 = smoothstep(f2 - soft, f2 + soft, p.x);
    float c3 = 1.0 - smoothstep(f3 - soft, f3 + soft, p.y);
    beam = max(max(logoScanBand(p.x, f0, uScanP.x), logoScanBand(p.y, f1, uScanP.y)),
               max(logoScanBand(p.x, f2, uScanP.z), logoScanBand(p.y, f3, uScanP.w)));
    beam *= 0.85 + 0.15 * sin(uScanTime * 37.0 + p.y * 40.0);
    return c0 + c1 + c2 + c3;
  }
  float logoScanLines(float y) {
    return 0.5 + 0.5 * sin(y * 420.0 - uScanTime * 7.0);
  }
`;

export function createLogoAndBalanceRig(scene, maxAnisotropy, isMobile = false, metalTex = null, metalNormalTex = null) {
  const baseAnchor = new THREE.Vector3(0, 3.60, 0.42);
  const rigRoot = new THREE.Group();
  rigRoot.position.copy(baseAnchor);
  scene.add(rigRoot);

  // Подгружаем растровый ассет в фоне для запекания финального экрана #final-logo-canvas
  createLogoTextureAndFallback(LOGO_ASSET_URL, maxAnisotropy);

  // 1. Объёмный 3D-логотип-трансформер SECUDEX (3 литых сегмента щита S + двухслойный шильд SECUDEX + гиро-кольцо сборки)
  const logoGroup = new THREE.Group();
  rigRoot.add(logoGroup);

  const shieldGroup = new THREE.Group();
  logoGroup.add(shieldGroup);

  const _cA = new THREE.Color();
  const _cB = new THREE.Color();
  const _cMix = new THREE.Color();
  function buildShieldSegmentGeo(points, colHexA, colHexB, gradDirX = 0.7, gradDirY = -0.7) {
    const shape = new THREE.Shape();
    points.forEach(([x, y], idx) => {
      if (idx === 0) shape.moveTo(x, y);
      else shape.lineTo(x, y);
    });
    shape.closePath();

    const extruded = new THREE.ExtrudeGeometry(shape, {
      depth: 0.084,
      bevelEnabled: true,
      bevelThickness: 0.018,
      bevelSize: 0.013,
      bevelSegments: 2,
      curveSegments: 1,
    });
    extruded.translate(0, 0, -0.042);
    const geo = extruded.index ? extruded.toNonIndexed() : extruded;
    if (geo !== extruded) extruded.dispose();
    geo.computeVertexNormals();

    const pos = geo.getAttribute('position');
    const norm = geo.getAttribute('normal');
    const cols = new Float32Array(pos.count * 3);
    const uvArr = new Float32Array(pos.count * 2);
    _cA.setHex(colHexA);
    _cB.setHex(colHexB);

    for (let i = 0; i < pos.count; i++) {
      const px = pos.getX(i);
      const py = pos.getY(i);
      const nz = norm.getZ(i);
      const proj = (px * gradDirX + py * gradDirY) * 1.35 + 0.5;
      const gT = Math.min(1, Math.max(0, proj));
      _cMix.lerpColors(_cA, _cB, gT);
      const facetShade = Math.abs(nz) > 0.75 ? 1.06 : 0.72;
      cols[i * 3] = Math.min(1, _cMix.r * facetShade);
      cols[i * 3 + 1] = Math.min(1, _cMix.g * facetShade);
      cols[i * 3 + 2] = Math.min(1, _cMix.b * facetShade);
      uvArr[i * 2] = px + 0.5;
      uvArr[i * 2 + 1] = py + 0.5;
    }
    geo.setAttribute('color', new THREE.BufferAttribute(cols, 3));
    geo.setAttribute('uv', new THREE.BufferAttribute(uvArr, 2));
    geo.computeBoundingSphere();
    return geo;
  }

  // Общие uniform-ы заставки «Сканер SECUDEX» (один объект на щит и надпись — обновляются раз за кадр).
  // uScanP — прогресс 4 проходов луча (слева, сверху, справа, снизу); uScanRect — габарит логотипа в системе logoGroup;
  // uLogoInv — обратная матрица logoGroup, чтобы маска сканера не зависела от масштаба и левитации логотипа.
  // При uRevealMode = 0 шейдеры дают ровно прежнюю картинку (уровень проявления 4, луча нет).
  const scanUniforms = {
    uScanP: { value: new THREE.Vector4(1, 1, 1, 1) },
    uScanRect: { value: new THREE.Vector4(-1.52, -0.50, 1.50, 0.48) },
    uRevealMode: { value: 0 },
    uScanTime: { value: 0 },
    uLogoInv: { value: new THREE.Matrix4() },
  };

  function createSculptedLogoMetalMat({
    baseHex = 0xffffff,
    emissiveHex = 0x1d4ed8,
    emissiveIntensity = 0.42,
    opacity = 1,
    specPower = 44.0,
    specStrength = 1.05,
    normalAmt = 0.16,
    scan = null,
  } = {}) {
    const uniforms = {
      uBaseColor: { value: new THREE.Color(baseHex) },
      uEmissive: { value: new THREE.Color(emissiveHex) },
      uEmissiveIntensity: { value: emissiveIntensity },
      uOpacity: { value: opacity },
      uNormalMap: { value: metalNormalTex },
      uUseNormalMap: { value: metalNormalTex ? 1.0 : 0.0 },
      uNormalAmt: { value: normalAmt },
      uSpecPower: { value: specPower },
      uSpecStrength: { value: specStrength },
      // Без сканера (крылья весов) — собственные выключенные uniform-ы
      uScanP: scan ? scan.uScanP : { value: new THREE.Vector4(1, 1, 1, 1) },
      uScanRect: scan ? scan.uScanRect : { value: new THREE.Vector4(-1, -1, 1, 1) },
      uRevealMode: scan ? scan.uRevealMode : { value: 0 },
      uScanTime: scan ? scan.uScanTime : { value: 0 },
      uLogoInv: scan ? scan.uLogoInv : { value: new THREE.Matrix4() },
    };
    // Лёгкий аналитический шейдер литого анодированного металла вместо тяжёлого MeshStandardMaterial + PMREM + 6 lights:
    // компилируется на Intel UHD Direct3D11 за ~2 мс вместо 2015 мс холодного старта PBR на первом кадре logo_prelude.
    const mat = new THREE.ShaderMaterial({
      uniforms,
      vertexShader: `
        attribute vec3 color;
        uniform mat4 uLogoInv;
        varying vec3 vColor;
        varying vec3 vNormalView;
        varying vec3 vViewDir;
        varying vec2 vUv;
        varying vec2 vLogoXY;
        void main() {
          vColor = color;
          vUv = uv;
          vLogoXY = (uLogoInv * (modelMatrix * vec4(position, 1.0))).xy;
          vec4 mvPosition = modelViewMatrix * vec4(position, 1.0);
          vNormalView = normalize(normalMatrix * normal);
          vViewDir = normalize(-mvPosition.xyz);
          gl_Position = projectionMatrix * mvPosition;
        }
      `,
      fragmentShader: `
        ${LOGO_SCAN_GLSL}
        uniform vec3 uBaseColor;
        uniform vec3 uEmissive;
        uniform float uEmissiveIntensity;
        uniform float uOpacity;
        uniform sampler2D uNormalMap;
        uniform float uUseNormalMap;
        uniform float uNormalAmt;
        uniform float uSpecPower;
        uniform float uSpecStrength;
        varying vec3 vColor;
        varying vec3 vNormalView;
        varying vec3 vViewDir;
        varying vec2 vUv;
        varying vec2 vLogoXY;
        void main() {
          if (uOpacity <= 0.003) discard;
          float scanBeam;
          float level = logoScanLevel(vLogoXY, scanBeam);
          if (level <= 0.001 && scanBeam <= 0.002) discard;
          vec3 n = normalize(vNormalView);
          if (uUseNormalMap > 0.5) {
            vec2 grain = texture2D(uNormalMap, vUv * 2.4).xy * 2.0 - 1.0;
            n = normalize(n + vec3(grain * uNormalAmt, 0.0));
          }
          vec3 v = normalize(vViewDir);
          vec3 keyDir = normalize(vec3(0.42, 0.68, 0.60));
          vec3 rimDir = normalize(vec3(-0.68, 0.32, 0.44));

          float ndotl = max(dot(n, keyDir), 0.0);
          float rimDiff = max(dot(n, rimDir), 0.0);
          float hemi = 0.5 + 0.5 * n.y;
          float fresnel = pow(1.0 - clamp(abs(dot(n, v)), 0.0, 1.0), 2.8);

          vec3 hKey = normalize(keyDir + v);
          vec3 hRim = normalize(rimDir + v);
          float specKey = pow(max(dot(n, hKey), 0.0), uSpecPower) * uSpecStrength;
          float specRim = pow(max(dot(n, hRim), 0.0), uSpecPower * 0.55) * (uSpecStrength * 0.48);

          vec3 albedo = uBaseColor * vColor;
          vec3 lit = albedo * (0.34 + 0.30 * hemi + 0.78 * ndotl + 0.32 * rimDiff);
          lit += vec3(0.94, 0.98, 1.0) * specKey + vec3(0.38, 0.78, 1.0) * (specRim + fresnel * 0.48);
          lit += uEmissive * (uEmissiveIntensity * 0.42);

          // Мягкая кинематографичная компрессия светов в sRGB без пересветов
          lit = lit / (lit + vec3(0.82)) * 1.48;

          // Слои проявления сканером: 1 — неоновый контур граней, 2 — голограмма, 3 — цвет, 4 — литой металл
          float a1 = clamp(level, 0.0, 1.0);
          float a2 = clamp(level - 1.0, 0.0, 1.0);
          float a3 = clamp(level - 2.0, 0.0, 1.0);
          float a4 = clamp(level - 3.0, 0.0, 1.0);
          float ndv = clamp(abs(dot(n, v)), 0.0, 1.0);
          float rimEdge = 1.0 - smoothstep(0.05, 0.62, ndv);
          float lines = logoScanLines(vLogoXY.y);
          vec3 col = vec3(0.30, 0.85, 1.0) * (0.35 + rimEdge * 1.3);
          float alpha = a1 * (0.10 + rimEdge * 0.85);
          vec3 holo = vec3(0.16, 0.62, 1.0) * (0.45 + fresnel * 1.4) * (0.55 + 0.45 * lines);
          col = mix(col, holo, a2);
          alpha = mix(alpha, 0.62, a2);
          vec3 flatCol = albedo * (0.55 + 0.45 * hemi) + uEmissive * 0.25;
          col = mix(col, flatCol, a3);
          alpha = mix(alpha, 0.92, a3);
          col = mix(col, clamp(lit, 0.0, 1.0), a4);
          alpha = mix(alpha, 1.0, a4);
          // Луч сканера подсвечивает поверхность в момент прохода
          col += vec3(0.55, 0.92, 1.0) * scanBeam * 1.35;
          alpha = max(alpha, scanBeam * 0.9);
          gl_FragColor = vec4(clamp(col, 0.0, 1.0), alpha * uOpacity);
        }
      `,
      transparent: true,
      fog: false,
      toneMapped: false,
    });
    Object.defineProperty(mat, 'opacity', {
      get() { return uniforms.uOpacity.value; },
      set(val) { uniforms.uOpacity.value = val; },
      configurable: true,
      enumerable: true,
    });
    Object.defineProperty(mat, 'emissiveIntensity', {
      get() { return uniforms.uEmissiveIntensity.value; },
      set(val) { uniforms.uEmissiveIntensity.value = val; },
      configurable: true,
      enumerable: true,
    });
    return mat;
  }

  const shieldMat = createSculptedLogoMetalMat({
    baseHex: 0xffffff,
    emissiveHex: 0x1d4ed8,
    emissiveIntensity: 0.42,
    opacity: 1,
    specPower: 46.0,
    specStrength: 1.12,
    normalAmt: 0.14,
    scan: scanUniforms,
  });

  const topShieldGeo = buildShieldSegmentGeo([
    [-0.37, 0.21], [0.0, 0.41], [0.37, 0.21], [0.37, 0.055],
    [0.205, 0.055], [0.205, 0.12], [0.0, 0.23], [-0.37, 0.03],
  ], 0x67e8f9, 0x2563eb, 0.85, -0.52);

  const midShieldGeo = buildShieldSegmentGeo([
    [-0.33, -0.015], [-0.115, 0.098], [0.33, -0.105], [0.115, -0.218],
  ], 0x38bdf8, 0x4f46e5, 0.88, -0.48);

  const botShieldGeo = buildShieldSegmentGeo([
    [-0.37, -0.105], [-0.205, -0.105], [-0.205, -0.195], [0.0, -0.30], [0.37, -0.115],
    [0.37, -0.21], [0.25, -0.325], [0.0, -0.435], [-0.25, -0.325], [-0.37, -0.21],
  ], 0x2563eb, 0xc084fc, 0.76, -0.65);

  const shieldTopMesh = new THREE.Mesh(topShieldGeo, shieldMat);
  const shieldMidMesh = new THREE.Mesh(midShieldGeo, shieldMat);
  const shieldBotMesh = new THREE.Mesh(botShieldGeo, shieldMat);
  shieldGroup.add(shieldTopMesh, shieldMidMesh, shieldBotMesh);

  // Предрисованный чёткий шильд "SECUDEX" (0 перерисовок холста в кадре; раскрытие и блик работают на GPU)
  const wmCanvas = document.createElement('canvas');
  wmCanvas.width = 1024;
  wmCanvas.height = 224;
  const wmCtx = wmCanvas.getContext('2d');
  wmCtx.clearRect(0, 0, wmCanvas.width, wmCanvas.height);
  const glyphs = ['S', 'E', 'C', 'U', 'D', 'E', 'X'];
  wmCtx.save();
  wmCtx.textAlign = 'center';
  wmCtx.textBaseline = 'middle';
  wmCtx.font = '900 134px "Segoe UI Black", "Arial Black", "Segoe UI", Arial, sans-serif';
  const stepX = 136;
  const startGlyphX = wmCanvas.width * 0.5 - ((glyphs.length - 1) * stepX) * 0.5;
  for (let i = 0; i < glyphs.length; i++) {
    const gx = startGlyphX + i * stepX;
    wmCtx.save();
    wmCtx.translate(gx, wmCanvas.height * 0.52);
    wmCtx.scale(1.14, 0.94);
    wmCtx.shadowColor = 'rgba(14, 165, 233, 0.55)';
    wmCtx.shadowBlur = 14;
    wmCtx.lineWidth = 6;
    wmCtx.strokeStyle = 'rgba(2, 6, 23, 0.92)';
    wmCtx.strokeText(glyphs[i], 0, 0);
    wmCtx.fillStyle = '#ffffff';
    wmCtx.fillText(glyphs[i], 0, 0);
    wmCtx.restore();
  }
  wmCtx.restore();

  const wordmarkTex = new THREE.CanvasTexture(wmCanvas);
  configureUiTextTexture(wordmarkTex, maxAnisotropy, true);

  const wordmarkGroup = new THREE.Group();
  const wordmarkW = 2.12;
  const wordmarkH = wordmarkW * (wmCanvas.height / wmCanvas.width);
  const wordmarkGeo = new THREE.PlaneGeometry(wordmarkW, wordmarkH);

  const wordmarkFrontMat = new THREE.ShaderMaterial({
    uniforms: {
      uMap: { value: wordmarkTex },
      uReveal: { value: 1.0 },
      uSweep: { value: -1.0 },
      uOpacity: { value: 1.0 },
    },
    vertexShader: `
      varying vec2 vUv;
      void main() {
        vUv = uv;
        gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
      }
    `,
    fragmentShader: `
      uniform sampler2D uMap;
      uniform float uReveal;
      uniform float uSweep;
      uniform float uOpacity;
      varying vec2 vUv;
      void main() {
        vec4 tex = texture2D(uMap, vUv);
        if (tex.a < 0.02) discard;
        float front = uReveal * 1.16;
        float mask = smoothstep(front, front - 0.14, vUv.x);
        if (mask <= 0.002) discard;
        float edgeGlow = smoothstep(0.14, 0.0, abs(vUv.x - (front - 0.05))) * step(0.01, uReveal) * step(uReveal, 0.99);
        float diag = vUv.x * 0.88 + (1.0 - vUv.y) * 0.24;
        float sweep = smoothstep(0.18, 0.0, abs(diag - uSweep));
        vec3 col = mix(tex.rgb, vec3(0.45, 0.86, 1.0), edgeGlow * 0.75);
        col += vec3(0.55, 0.88, 1.0) * sweep * 0.65;
        gl_FragColor = vec4(col, tex.a * mask * uOpacity);
      }
    `,
    transparent: true,
    depthWrite: false,
    toneMapped: false,
    side: THREE.DoubleSide,
  });

  const wordmarkDepthMat = new THREE.MeshBasicMaterial({
    map: wordmarkTex,
    color: 0x1e3a8a,
    transparent: true,
    opacity: 0.72,
    depthWrite: false,
    toneMapped: false,
    side: THREE.DoubleSide,
  });
  const wordmarkFrontMesh = new THREE.Mesh(wordmarkGeo, wordmarkFrontMat);
  const wordmarkDepthMesh = new THREE.Mesh(wordmarkGeo, wordmarkDepthMat);
  wordmarkDepthMesh.position.set(0.012, -0.01, -0.036);
  wordmarkGroup.add(wordmarkDepthMesh, wordmarkFrontMesh);
  wordmarkGroup.position.set(0.38, 0.0, 0.0);
  logoGroup.add(wordmarkGroup);

  const preludeRingMat = new THREE.MeshBasicMaterial({
    color: 0x38bdf8,
    transparent: true,
    opacity: 0,
    blending: THREE.AdditiveBlending,
    depthWrite: false,
    fog: false,
    toneMapped: false,
  });
  const preludeRingMesh = new THREE.Mesh(new THREE.TorusGeometry(0.64, 0.012, 8, 48), preludeRingMat);
  preludeRingMesh.visible = false;
  shieldGroup.add(preludeRingMesh);

  const seamMat = new THREE.MeshBasicMaterial({
    color: 0x38bdf8, transparent: true, opacity: 0, blending: THREE.AdditiveBlending, depthWrite: false, fog: false, toneMapped: false,
  });
  const seamBlade = new THREE.Mesh(new THREE.PlaneGeometry(0.09, 1.08), seamMat);
  seamBlade.position.z = 0.07;
  seamBlade.visible = false;

  // Боковые броне-крылья трансформера позади логотипа с плоскими угловыми фасками и рельефом металла
  const wingArmorMat = createSculptedLogoMetalMat({
    baseHex: 0xffffff,
    emissiveHex: 0x0ea5e9,
    emissiveIntensity: 0.38,
    opacity: 0,
    specPower: 38.0,
    specStrength: 0.96,
    normalAmt: 0.22,
  });
  const rawWingGeo = createChamferedBoxGeometry(0.58, 0.15, 0.085, { corner: 0.03, edge: 0.018 });
  const wingGeo = prepareGeometry(rawWingGeo, null, 0x94a3b8);
  rawWingGeo.dispose();
  const leftWingPlate = new THREE.Mesh(wingGeo, wingArmorMat);
  const rightWingPlate = new THREE.Mesh(wingGeo, wingArmorMat);
  leftWingPlate.position.set(-0.6, 0, -0.08);
  rightWingPlate.position.set(0.6, 0, -0.08);
  leftWingPlate.visible = false;
  rightWingPlate.visible = false;

  logoGroup.add(seamBlade, leftWingPlate, rightWingPlate);

  // 2. Прецизионные ювелирные кибер-весы баланса договора (ПОСТАВЩИК vs КЛИЕНТ) — батч-геометрия
  const scalesGroup = new THREE.Group();
  scalesGroup.visible = false;
  rigRoot.add(scalesGroup);

  const armHalf = isMobile ? 1.30 : 1.54;
  const scaleTitaniumMat = new THREE.MeshStandardMaterial({
    color: 0xdbe7f5, metalness: 0.92, roughness: 0.20,
    normalMap: metalNormalTex, normalScale: new THREE.Vector2(0.45, 0.45),
    roughnessMap: metalTex, envMapIntensity: 1.85,
  });
  const scaleDarkMat = new THREE.MeshStandardMaterial({
    color: 0x0f172a, metalness: 0.86, roughness: 0.34,
    normalMap: metalNormalTex, normalScale: new THREE.Vector2(0.4, 0.4),
    roughnessMap: metalTex, envMapIntensity: 1.4,
  });
  const scaleBrassMat = new THREE.MeshStandardMaterial({
    color: 0xf5c26b, metalness: 0.90, roughness: 0.20,
    normalMap: metalNormalTex, normalScale: new THREE.Vector2(0.32, 0.32),
    envMapIntensity: 1.85, emissive: 0xb45309, emissiveIntensity: 0.38,
  });
  const scaleCyanMat = new THREE.MeshStandardMaterial({
    color: 0x7dd3fc, emissive: 0x0ea5e9, emissiveIntensity: 1.55, metalness: 0.3, roughness: 0.16,
  });
  const scaleWarnMat = new THREE.MeshStandardMaterial({
    color: 0xfb7185, emissive: 0xf43f5e, emissiveIntensity: 1.55, metalness: 0.3, roughness: 0.16,
  });

  // 2a. Статическая точёная колонна, пьедестал и гиро-опора (4 объединённых меша)
  const _sm = new THREE.Matrix4();
  const _sq = new THREE.Quaternion();
  const _se = new THREE.Euler();
  const _sp = new THREE.Vector3();
  const _ss = new THREE.Vector3(1, 1, 1);
  const sDarkParts = [], sTiParts = [], sBrassParts = [], sCyanParts = [];

  const pedLatheGeo = new THREE.LatheGeometry([
    new THREE.Vector2(0.02, -0.44), new THREE.Vector2(0.56, -0.44), new THREE.Vector2(0.52, -0.37),
    new THREE.Vector2(0.40, -0.35), new THREE.Vector2(0.34, -0.29), new THREE.Vector2(0.20, -0.25),
    new THREE.Vector2(0.11, -0.18), new THREE.Vector2(0.085, 0.32), new THREE.Vector2(0.13, 0.36),
    new THREE.Vector2(0.09, 0.42), new THREE.Vector2(0.02, 0.42),
  ], 32);
  sDarkParts.push(prepareGeometry(pedLatheGeo));
  pedLatheGeo.dispose();

  // Твёрдый металлический цилиндр-опора под пьедесталом весов до крыши куба (влит в sDarkParts/sTiParts — 0 новых draw calls)
  const supportColGeo = new THREE.CylinderGeometry(0.24, 0.30, 0.94, 24);
  sDarkParts.push(prepareGeometry(supportColGeo, _sm.makeTranslation(0, -0.90, 0)));
  supportColGeo.dispose();

  const supportTopFlangeGeo = new THREE.CylinderGeometry(0.46, 0.32, 0.08, 24);
  sTiParts.push(prepareGeometry(supportTopFlangeGeo, _sm.makeTranslation(0, -0.48, 0)));
  supportTopFlangeGeo.dispose();

  const supportMidCollarGeo = new THREE.CylinderGeometry(0.31, 0.31, 0.07, 24);
  sTiParts.push(prepareGeometry(supportMidCollarGeo, _sm.makeTranslation(0, -0.88, 0)));
  supportMidCollarGeo.dispose();

  const supportBaseFlangeGeo = new THREE.CylinderGeometry(0.42, 0.50, 0.09, 24);
  sTiParts.push(prepareGeometry(supportBaseFlangeGeo, _sm.makeTranslation(0, -1.325, 0)));
  supportBaseFlangeGeo.dispose();

  [[-0.36, 0.51, 0.015], [-0.28, 0.33, 0.014], [-0.04, 0.115, 0.012], [0.18, 0.115, 0.012], [0.35, 0.135, 0.014]].forEach(([ry, rad, tube]) => {
    const ringGeo = new THREE.TorusGeometry(rad, tube, 10, 32);
    ringGeo.rotateX(Math.PI / 2);
    sBrassParts.push(prepareGeometry(ringGeo, _sm.makeTranslation(0, ry, 0)));
    ringGeo.dispose();
  });

  const ribGeo = new THREE.CylinderGeometry(0.018, 0.028, 0.54, 8);
  for (let k = 0; k < 4; k++) {
    const ang = (k * Math.PI) / 2 + Math.PI / 4;
    _sp.set(Math.cos(ang) * 0.15, -0.06, Math.sin(ang) * 0.15);
    _se.set(Math.sin(ang) * 0.24, 0, -Math.cos(ang) * 0.24);
    _sq.setFromEuler(_se);
    _sm.compose(_sp, _sq, _ss);
    sTiParts.push(prepareGeometry(ribGeo, _sm));
  }
  ribGeo.dispose();

  const hubOuterRingGeo = new THREE.TorusGeometry(0.175, 0.022, 12, 36);
  sBrassParts.push(prepareGeometry(hubOuterRingGeo, _sm.makeTranslation(0, 0.44, 0.04)));
  hubOuterRingGeo.dispose();

  const hubBearingGeo = new THREE.CylinderGeometry(0.125, 0.125, 0.14, 24);
  hubBearingGeo.rotateX(Math.PI / 2);
  sTiParts.push(prepareGeometry(hubBearingGeo, _sm.makeTranslation(0, 0.44, 0.04)));
  hubBearingGeo.dispose();

  const hubGlowRingGeo = new THREE.TorusGeometry(0.085, 0.014, 10, 28);
  sCyanParts.push(prepareGeometry(hubGlowRingGeo, _sm.makeTranslation(0, 0.44, 0.115)));
  hubGlowRingGeo.dispose();

  const arcScaleGeo = new THREE.TorusGeometry(0.32, 0.012, 8, 28, Math.PI * 0.58);
  _sp.set(0, 0.44, 0.02);
  _se.set(0, 0, Math.PI * 0.21);
  _sq.setFromEuler(_se);
  _sm.compose(_sp, _sq, _ss);
  sBrassParts.push(prepareGeometry(arcScaleGeo, _sm));
  arcScaleGeo.dispose();

  scalesGroup.add(
    new THREE.Mesh(mergePreparedGeometries(sDarkParts), scaleDarkMat),
    new THREE.Mesh(mergePreparedGeometries(sTiParts), scaleTitaniumMat),
    new THREE.Mesh(mergePreparedGeometries(sBrassParts), scaleBrassMat),
    new THREE.Mesh(mergePreparedGeometries(sCyanParts), scaleCyanMat)
  );

  // 2b. Изящное ажурное коромысло с натяжной дугой, стрелкой и шарнирами (3 объединённых меша)
  const rockerGroup = new THREE.Group();
  rockerGroup.position.set(0, 0.44, 0.04);

  const rTiParts = [], rBrassParts = [], rDarkParts = [];
  const armHalfLen = armHalf - 0.06;
  const armTaperGeo = new THREE.CylinderGeometry(0.022, 0.044, armHalfLen, 16);
  for (const sgn of [-1, 1]) {
    _sp.set(sgn * (armHalfLen * 0.5 + 0.04), 0, 0);
    _se.set(0, 0, -sgn * Math.PI / 2);
    _sq.setFromEuler(_se);
    _sm.compose(_sp, _sq, _ss);
    rTiParts.push(prepareGeometry(armTaperGeo, _sm));
  }
  armTaperGeo.dispose();

  const upperArcGeo = new THREE.TubeGeometry(new THREE.CatmullRomCurve3([
    new THREE.Vector3(-armHalf, 0.01, 0), new THREE.Vector3(-armHalf * 0.48, 0.135, 0),
    new THREE.Vector3(0, 0.19, 0), new THREE.Vector3(armHalf * 0.48, 0.135, 0),
    new THREE.Vector3(armHalf, 0.01, 0),
  ]), 36, 0.014, 10, false);
  rBrassParts.push(prepareGeometry(upperArcGeo));
  upperArcGeo.dispose();

  const lowerChordGeo = new THREE.TubeGeometry(new THREE.CatmullRomCurve3([
    new THREE.Vector3(-armHalf * 0.86, -0.01, 0),
    new THREE.Vector3(0, -0.085, 0),
    new THREE.Vector3(armHalf * 0.86, -0.01, 0),
  ]), 28, 0.010, 8, false);
  rDarkParts.push(prepareGeometry(lowerChordGeo));
  lowerChordGeo.dispose();

  const strutBarGeo = new THREE.CylinderGeometry(0.008, 0.008, 0.125, 8);
  [-0.55, -0.28, 0.28, 0.55].forEach((fx) => {
    const h = 0.115 + (1 - Math.abs(fx)) * 0.04;
    _sp.set(armHalf * fx, h * 0.48, 0);
    _sq.identity();
    _sm.compose(_sp, _sq, new THREE.Vector3(1, h / 0.125, 1));
    rTiParts.push(prepareGeometry(strutBarGeo, _sm));
  });
  strutBarGeo.dispose();

  const needleGeo = new THREE.ConeGeometry(0.022, 0.34, 8);
  rBrassParts.push(prepareGeometry(needleGeo, _sm.makeTranslation(0, 0.19, 0.025)));
  needleGeo.dispose();

  const pivotCollarGeo = new THREE.TorusGeometry(0.068, 0.015, 10, 24);
  for (const sgn of [-1, 1]) {
    rBrassParts.push(prepareGeometry(pivotCollarGeo, _sm.makeTranslation(sgn * armHalf, 0, 0)));
  }
  pivotCollarGeo.dispose();

  rockerGroup.add(
    new THREE.Mesh(mergePreparedGeometries(rTiParts), scaleTitaniumMat),
    new THREE.Mesh(mergePreparedGeometries(rBrassParts), scaleBrassMat),
    new THREE.Mesh(mergePreparedGeometries(rDarkParts), scaleDarkMat)
  );
  const endOrbGeo = new THREE.SphereGeometry(0.042, 16, 12);
  const leftEndCap = new THREE.Mesh(endOrbGeo, scaleWarnMat);
  leftEndCap.position.set(-armHalf, 0, 0);
  const rightEndCap = new THREE.Mesh(endOrbGeo, scaleCyanMat);
  rightEndCap.position.set(armHalf, 0, 0);
  rockerGroup.add(leftEndCap, rightEndCap);
  scalesGroup.add(rockerGroup);

  // Карточки чаш весов (компактный canvas без mipmap-перегенерации — 0 лагов при наклоне весов).
  // Крупная полоса «БАЛАНС ДОГОВОРА» вынесена на переднюю верхнюю балку куба (src/scene/cubeRig.js).
  const PAN_SCALE = 0.5;      // 512x150 при логической сетке 1024x300

  // 2c. Элегантные точёные чаши-тарелки с 3 тонкими силовыми тросами подвеса (3 меша на чашу)
  function buildRefinedPanMeshes(rimMat) {
    const panGroup = new THREE.Group();
    const dishGeo = new THREE.LatheGeometry([
      new THREE.Vector2(0.005, -0.52), new THREE.Vector2(0.16, -0.515),
      new THREE.Vector2(0.38, -0.495), new THREE.Vector2(0.54, -0.455),
      new THREE.Vector2(0.58, -0.435), new THREE.Vector2(0.56, -0.422),
      new THREE.Vector2(0.46, -0.452), new THREE.Vector2(0.22, -0.478),
      new THREE.Vector2(0.005, -0.482),
    ], 36);
    const dishMesh = new THREE.Mesh(dishGeo, scaleDarkMat);

    const wireParts = [];
    const hookRing = new THREE.TorusGeometry(0.044, 0.009, 8, 20);
    wireParts.push(prepareGeometry(hookRing, _sm.makeTranslation(0, -0.04, 0)));
    hookRing.dispose();

    const rodGeo = new THREE.CylinderGeometry(0.0085, 0.0085, 1.0, 8);
    const _vTop = new THREE.Vector3(0, -0.05, 0);
    const _vBot = new THREE.Vector3(), _vMid = new THREE.Vector3(), _vDir = new THREE.Vector3();
    const _vUp = new THREE.Vector3(0, 1, 0);
    for (let k = 0; k < 3; k++) {
      const a = (k * Math.PI * 2) / 3 + Math.PI / 6;
      _vBot.set(Math.cos(a) * 0.52, -0.438, Math.sin(a) * 0.52);
      _vMid.lerpVectors(_vTop, _vBot, 0.5);
      _vDir.subVectors(_vBot, _vTop);
      const len = _vDir.length();
      _sq.setFromUnitVectors(_vUp, _vDir.normalize());
      _sm.compose(_vMid, _sq, new THREE.Vector3(1, len, 1));
      wireParts.push(prepareGeometry(rodGeo, _sm));
    }
    rodGeo.dispose();

    const finialGeo = new THREE.ConeGeometry(0.055, 0.10, 16);
    finialGeo.rotateX(Math.PI);
    wireParts.push(prepareGeometry(finialGeo, _sm.makeTranslation(0, -0.56, 0)));
    finialGeo.dispose();

    const wiresMesh = new THREE.Mesh(mergePreparedGeometries(wireParts), scaleTitaniumMat);
    const rimGeo = new THREE.TorusGeometry(0.565, 0.015, 10, 40);
    rimGeo.rotateX(Math.PI / 2);
    const rimMesh = new THREE.Mesh(rimGeo, rimMat);
    rimMesh.position.y = -0.432;

    panGroup.add(dishMesh, wiresMesh, rimMesh);
    return panGroup;
  }

  // Левая чаша: ПОСТАВЩИК (перевешивается вниз)
  const supplierPanGroup = buildRefinedPanMeshes(scaleWarnMat);

  // 5 ювелирных точёных энергетических гирь-призм риска (вместо «пластилиновых кубиков»)
  const weightMeshes = [];
  const weightGeo = new THREE.LatheGeometry([
    new THREE.Vector2(0.005, -0.024), new THREE.Vector2(0.115, -0.024),
    new THREE.Vector2(0.125, -0.012), new THREE.Vector2(0.118, 0.016),
    new THREE.Vector2(0.095, 0.028), new THREE.Vector2(0.005, 0.028),
  ], 8);
  const weightCoords = [
    [-0.14, -0.452, 0.06], [0.14, -0.452, 0.06], [0.0, -0.452, -0.14],
    [-0.08, -0.398, -0.02], [0.09, -0.398, -0.02],
  ];
  for (let i = 0; i < 5; i++) {
    const wMat = new THREE.MeshStandardMaterial({
      color: i >= 2 ? 0xff4d6d : 0xf59e0b,
      emissive: i >= 2 ? 0xe11d48 : 0xd97706,
      emissiveIntensity: 1.15, metalness: 0.72, roughness: 0.16, envMapIntensity: 1.65, fog: false,
    });
    const wm = new THREE.Mesh(weightGeo, wMat);
    wm.position.set(...weightCoords[i]);
    wm.visible = false;
    supplierPanGroup.add(wm);
    weightMeshes.push(wm);
  }

  const supCanvas = document.createElement('canvas');
  supCanvas.width = 512; supCanvas.height = 150;
  const supCtx = supCanvas.getContext('2d');
  const supTex = new THREE.CanvasTexture(supCanvas);
  configureDynamicTexture(supTex, maxAnisotropy, true);
  const supLabelMesh = new THREE.Mesh(
    new THREE.PlaneGeometry(isMobile ? 1.24 : 1.44, isMobile ? 0.36 : 0.42),
    new THREE.MeshBasicMaterial({ map: supTex, transparent: true, depthWrite: false, toneMapped: false, fog: false })
  );
  supLabelMesh.position.set(0, -0.74, 0.24);
  supplierPanGroup.add(supLabelMesh);
  scalesGroup.add(supplierPanGroup);

  // Правая чаша: КЛИЕНТ (поднимается вверх)
  const clientPanGroup = buildRefinedPanMeshes(scaleCyanMat);

  const cliCanvas = document.createElement('canvas');
  cliCanvas.width = 512; cliCanvas.height = 150;
  const cliCtx = cliCanvas.getContext('2d');
  const cliTex = new THREE.CanvasTexture(cliCanvas);
  configureDynamicTexture(cliTex, maxAnisotropy, true);
  const cliLabelMesh = new THREE.Mesh(
    new THREE.PlaneGeometry(isMobile ? 1.24 : 1.44, isMobile ? 0.36 : 0.42),
    new THREE.MeshBasicMaterial({ map: cliTex, transparent: true, depthWrite: false, toneMapped: false, fog: false })
  );
  cliLabelMesh.position.set(0, -0.74, 0.24);
  clientPanGroup.add(cliLabelMesh);
  scalesGroup.add(clientPanGroup);

  // Объёмный плазменный луч захвата весов Флагманом при TRANSFER
  const absorbBeamMat = createVolumetricBeamMat(0xf59e0b, 1.85, 0, false, 0, null);
  const absorbBeamMesh = new THREE.Mesh(new THREE.CylinderGeometry(0.14, 0.64, 1.0, 20, 1, true), absorbBeamMat);
  absorbBeamMesh.visible = false;
  scene.add(absorbBeamMesh);

  function traceChamferRect(ctx, x, y, w, h, cut) {
    ctx.beginPath();
    ctx.moveTo(x + cut, y);
    ctx.lineTo(x + w - cut, y);
    ctx.lineTo(x + w, y + cut);
    ctx.lineTo(x + w, y + h - cut);
    ctx.lineTo(x + w - cut, y + h);
    ctx.lineTo(x + cut, y + h);
    ctx.lineTo(x, y + h - cut);
    ctx.lineTo(x, y + cut);
    ctx.closePath();
  }

  let lastPanSupPct = -1;
  let lastPanCliPct = -1;
  function drawPanCard(ctx, tex, title, pct, accentCol, bgCol, borderCol) {
    const w = 1024, h = 300;
    ctx.save();
    ctx.setTransform(PAN_SCALE, 0, 0, PAN_SCALE, 0, 0);
    ctx.clearRect(0, 0, w, h);
    traceChamferRect(ctx, 10, 10, w - 20, h - 20, 28);
    ctx.fillStyle = bgCol;
    ctx.fill();
    ctx.strokeStyle = borderCol;
    ctx.lineWidth = 6;
    ctx.stroke();

    ctx.fillStyle = 'rgba(148, 163, 184, 0.06)';
    for (let sy = 24; sy < h - 24; sy += 18) ctx.fillRect(28, sy, w - 56, 2);

    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.lineJoin = 'round';
    ctx.font = '900 74px "Segoe UI", Arial, sans-serif';
    ctx.lineWidth = 8;
    ctx.strokeStyle = 'rgba(2, 6, 18, 0.95)';
    ctx.strokeText(title, w / 2, 100);
    ctx.fillStyle = '#ffffff';
    ctx.fillText(title, w / 2, 100);

    ctx.font = '900 92px monospace';
    ctx.strokeText(`${pct}%`, w / 2, 212);
    ctx.fillStyle = accentCol;
    ctx.fillText(`${pct}%`, w / 2, 212);
    ctx.restore();
    tex.needsUpdate = true;
  }

  function redrawBalanceReadouts(supplierPct, clientPct) {
    const sup = Math.min(100, Math.max(0, Math.round(supplierPct)));
    const cli = Math.min(100, Math.max(0, Math.round(clientPct)));
    if (sup === lastPanSupPct && cli === lastPanCliPct) return;
    lastPanSupPct = sup;
    lastPanCliPct = cli;

    drawPanCard(
      supCtx,
      supTex,
      'ПОСТАВЩИК',
      sup,
      sup > 65 ? '#fda4af' : '#fde047',
      sup > 65 ? 'rgba(42, 7, 20, 0.97)' : 'rgba(18, 12, 8, 0.97)',
      sup > 65 ? '#ff4d6d' : '#f59e0b'
    );
    drawPanCard(
      cliCtx,
      cliTex,
      'КЛИЕНТ',
      cli,
      '#7dd3fc',
      'rgba(6, 14, 30, 0.97)',
      '#38bdf8'
    );
  }
  redrawBalanceReadouts(50, 50);

  const _scalesWorldPos = new THREE.Vector3();
  const _beamMid = new THREE.Vector3();
  const _beamDir = new THREE.Vector3();
  const _upAxis = new THREE.Vector3(0, 1, 0);

  function updateBalanceRig(balanceState, flagshipPosVec, t = 0) {
    // 1. Объёмный 3D-трансформер логотипа SECUDEX (сборка в преданимации + живая левитация + раскладка на SCAN)
    const lScale = Math.max(0.001, balanceState.logoScale);
    const split = balanceState.logoSplit || 0;
    const assemble = balanceState.logoAssemble !== undefined ? balanceState.logoAssemble : 1;
    const wmReveal = balanceState.wordmarkReveal !== undefined ? balanceState.wordmarkReveal : 1;
    const haloPulse = balanceState.haloPulse || 0;
    const invA = 1 - assemble;

    logoGroup.visible = balanceState.logoScale > 0.015;
    if (logoGroup.visible) {
      const floatY = invA > 0.01 ? 0 : Math.sin(t * 1.9) * 0.024 * (1 - split);
      logoGroup.position.set(0, floatY, 0);
      logoGroup.scale.setScalar(lScale);

      // В начале преданимации щит формируется по центру кадра (x = 0), затем плавно сдвигается влево, открывая SECUDEX
      const shieldRestX = -1.04 * wmReveal - split * 0.68;
      shieldGroup.position.set(shieldRestX, 0, 0);
      shieldGroup.rotation.y = invA * -0.45 + split * 0.48 + (invA < 0.01 && split < 0.01 ? Math.sin(t * 1.35) * 0.085 : 0);
      shieldGroup.rotation.x = invA * 0.18 + (invA < 0.01 && split < 0.01 ? Math.cos(t * 1.1) * 0.035 : 0);

      // Независимая 3D-кинематика трёх граней щита S (сборка из пространства + раскрытие при трансформации в весы)
      shieldTopMesh.position.set(
        -0.72 * invA - split * 0.22,
        0.88 * invA + split * 0.28,
        0.95 * invA + split * 0.14
      );
      shieldTopMesh.rotation.set(-1.35 * invA - split * 0.35, 0.92 * invA, 0.48 * invA + split * 0.18);

      shieldMidMesh.position.set(
        0.78 * invA,
        0.10 * invA,
        1.25 * invA + split * 0.26
      );
      shieldMidMesh.rotation.set(0.55 * invA, Math.PI * invA + split * 0.65, -0.68 * invA);

      shieldBotMesh.position.set(
        0.58 * invA - split * 0.18,
        -0.92 * invA - split * 0.28,
        0.86 * invA + split * 0.12
      );
      shieldBotMesh.rotation.set(1.28 * invA + split * 0.35, -0.88 * invA, -0.44 * invA - split * 0.18);

      const fadeAlpha = Math.min(1, lScale * 1.1) * Math.min(1, 0.18 + assemble * 0.95);
      shieldMat.opacity = fadeAlpha;
      shieldMat.emissiveIntensity = 0.40 + haloPulse * 1.35 + split * 0.55;

      // Шильд SECUDEX: плавное квантовое проявление слева направо + периодический деликатный блик в сцене
      wordmarkGroup.visible = wmReveal > 0.005;
      if (wordmarkGroup.visible) {
        wordmarkGroup.position.set(0.38 + split * 0.76 - (1 - wmReveal) * 0.22, 0, 0);
        wordmarkGroup.rotation.y = -split * 0.42;
        wordmarkFrontMat.uniforms.uReveal.value = wmReveal;
        const idleSweep = (t * 0.32) % 3.6;
        const autoSweep = idleSweep < 1.35 ? -0.3 + idleSweep * 1.3 : -1.0;
        wordmarkFrontMat.uniforms.uSweep.value = balanceState.shimmerSweep !== undefined && balanceState.shimmerSweep > -0.95
          ? balanceState.shimmerSweep
          : autoSweep;
        const wmOpacity = Math.min(1, lScale * 1.1) * (1 - split * 0.35);
        wordmarkFrontMat.uniforms.uOpacity.value = wmOpacity;
        wordmarkDepthMat.opacity = wmOpacity * 0.68 * wmReveal;
      }

      // Энергетическое гиро-кольцо во время 3D-преданимации
      const ringAlpha = (invA > 0.005 ? Math.sin(Math.min(1, assemble * 1.15) * Math.PI) * 0.72 : 0) + haloPulse * 0.55;
      preludeRingMesh.visible = ringAlpha > 0.015;
      if (preludeRingMesh.visible) {
        preludeRingMat.opacity = Math.min(0.92, ringAlpha);
        preludeRingMesh.rotation.set(0.55 + t * 1.9, t * 2.4, 0.25);
        preludeRingMesh.scale.setScalar(0.88 + invA * 0.55 + haloPulse * 0.18);
      }

      const seamAlpha = Math.sin(Math.min(1, split) * Math.PI) * 0.85 + haloPulse * 0.65;
      seamBlade.visible = seamAlpha > 0.015;
      if (seamBlade.visible) {
        seamMat.opacity = Math.min(0.95, seamAlpha);
        seamBlade.position.x = haloPulse > 0.02 && split < 0.02 ? shieldRestX + 0.42 : 0;
        seamBlade.scale.y = 0.6 + Math.max(split, haloPulse) * 0.85;
      }

      const showWings = split > 0.012;
      leftWingPlate.visible = showWings;
      rightWingPlate.visible = showWings;
      if (showWings) {
        wingArmorMat.opacity = split * 0.92;
        leftWingPlate.position.x = -0.45 - split * 0.95;
        rightWingPlate.position.x = 0.45 + split * 0.95;
        leftWingPlate.rotation.z = split * 0.35;
        rightWingPlate.rotation.z = -split * 0.35;
      }
    }

    // 2. Кибер-весы баланса договора + поглощение Флагманом
    const sVis = balanceState.scalesReveal > 0.015;
    scalesGroup.visible = sVis;
    if (sVis) {
      const ab = balanceState.absorbProgress || 0;
      const abEase = ab * ab * (3 - 2 * ab);
      // При поглощении весы сжимаются и поднимаются в нижнее ядро Флагмана
      const targetOffsetX = flagshipPosVec.x - baseAnchor.x;
      const targetOffsetY = (flagshipPosVec.y - 1.2) - baseAnchor.y;
      const targetOffsetZ = flagshipPosVec.z - baseAnchor.z;
      scalesGroup.position.set(
        targetOffsetX * abEase,
        targetOffsetY * abEase,
        targetOffsetZ * abEase
      );
      const sScale = Math.max(0.05, balanceState.scalesReveal * (1 - abEase * 0.86));
      scalesGroup.scale.set(sScale, sScale * (1 - abEase * 0.35), sScale);
      scalesGroup.rotation.y = abEase * Math.PI * 1.4;

      const tilt = balanceState.tiltRad || 0;
      rockerGroup.rotation.z = tilt;

      const cosT = Math.cos(tilt);
      const sinT = Math.sin(tilt);
      const endX = armHalf * cosT;
      const endY = armHalf * sinT;
      // Положительный rotation.z опускает левый край (-armHalf) вниз
      supplierPanGroup.position.set(-endX, 0.44 - endY, 0.04);
      clientPanGroup.position.set(endX, 0.44 + endY, 0.04);

      const wCount = balanceState.activeWeightsCount || 0;
      for (let i = 0; i < weightMeshes.length; i++) {
        weightMeshes[i].visible = i < wCount;
      }

      redrawBalanceReadouts(balanceState.supplierPct, balanceState.clientPct);

      // Энергетический луч поглощения от Флагмана к весам на этапе TRANSFER
      if (ab > 0.02 && ab < 0.97) {
        absorbBeamMesh.visible = true;
        _scalesWorldPos.copy(baseAnchor).add(scalesGroup.position);
        _beamMid.lerpVectors(flagshipPosVec, _scalesWorldPos, 0.5);
        _beamDir.subVectors(_scalesWorldPos, flagshipPosVec);
        const beamDist = Math.max(0.2, _beamDir.length());
        absorbBeamMesh.position.copy(_beamMid);
        absorbBeamMesh.scale.set(1, beamDist, 1);
        absorbBeamMesh.quaternion.setFromUnitVectors(_upAxis, _beamDir.normalize());
        absorbBeamMat.uniforms.uTime.value = t;
        absorbBeamMat.uniforms.uOpacity.value = Math.sin(ab * Math.PI) * 0.78;
      } else {
        absorbBeamMesh.visible = false;
        absorbBeamMat.uniforms.uOpacity.value = 0;
      }
    } else {
      absorbBeamMesh.visible = false;
      absorbBeamMat.uniforms.uOpacity.value = 0;
    }
  }

  return { logoMeshGroup: rigRoot, logoGroup, scalesGroup, updateBalanceRig };
}

export function createLogoDisplay(scene, maxAnisotropy) {
  return createLogoAndBalanceRig(scene, maxAnisotropy).logoMeshGroup;
}

function createTunnelArmorMaps(maxAnisotropy) {
  const physSize = 512;
  const size = 1024;
  const s = physSize / size;
  const colC = document.createElement('canvas'); colC.width = colC.height = physSize;
  const colCtx = colC.getContext('2d'); colCtx.scale(s, s);
  const bumpC = document.createElement('canvas'); bumpC.width = bumpC.height = physSize;
  const bumpCtx = bumpC.getContext('2d'); bumpCtx.scale(s, s);
  const roughC = document.createElement('canvas'); roughC.width = roughC.height = physSize;
  const roughCtx = roughC.getContext('2d'); roughCtx.scale(s, s);
  const emC = document.createElement('canvas'); emC.width = emC.height = physSize;
  const emCtx = emC.getContext('2d'); emCtx.scale(s, s);

  colCtx.fillStyle = '#0c1324';
  colCtx.fillRect(0, 0, size, size);
  bumpCtx.fillStyle = '#505050';
  bumpCtx.fillRect(0, 0, size, size);
  roughCtx.fillStyle = '#686868';
  roughCtx.fillRect(0, 0, size, size);
  emCtx.fillStyle = '#000000';
  emCtx.fillRect(0, 0, size, size);

  // Текстура шлифованного титана и техно-микроцарапин
  for (let i = 0; i < 1600; i++) {
    const x = Math.random() * size;
    const y = Math.random() * size;
    const h = 14 + Math.random() * 64;
    const v = 22 + Math.floor(Math.random() * 34);
    colCtx.fillStyle = `rgba(${v + 16}, ${v + 24}, ${v + 48}, 0.30)`;
    colCtx.fillRect(x, y, 1.8, h);
    bumpCtx.fillStyle = `rgba(${105 + v}, ${105 + v}, ${105 + v}, 0.22)`;
    bumpCtx.fillRect(x, y, 1.5, h * 0.7);
  }

  // Чёткие техно-бронеплиты 2x4 с глубоким рельефом, фасками, жалюзи и трассами шин
  const cols = 2;
  const rows = 4;
  const cw = size / cols;
  const ch = size / rows;
  for (let r = 0; r < rows; r++) {
    for (let c = 0; c < cols; c++) {
      const px = c * cw;
      const py = r * ch;
      const pad = 14;

      colCtx.strokeStyle = '#03060f';
      colCtx.lineWidth = 14;
      colCtx.strokeRect(px, py, cw, ch);
      bumpCtx.strokeStyle = '#0c0c0c';
      bumpCtx.lineWidth = 16;
      bumpCtx.strokeRect(px, py, cw, ch);

      const isAlt = (r + c) % 2 === 0;
      colCtx.fillStyle = isAlt ? '#1d2b4a' : '#16213b';
      colCtx.fillRect(px + pad, py + pad, cw - pad * 2, ch - pad * 2);
      colCtx.strokeStyle = 'rgba(148, 163, 184, 0.56)';
      colCtx.lineWidth = 4;
      colCtx.strokeRect(px + pad + 4, py + pad + 4, cw - pad * 2 - 8, ch - pad * 2 - 8);

      bumpCtx.fillStyle = isAlt ? '#dedede' : '#b8b8b8';
      bumpCtx.fillRect(px + pad + 4, py + pad + 4, cw - pad * 2 - 8, ch - pad * 2 - 8);
      roughCtx.fillStyle = isAlt ? '#686868' : '#888888';
      roughCtx.fillRect(px + pad + 4, py + pad + 4, cw - pad * 2 - 8, ch - pad * 2 - 8);

      // Глубокая ниша техно-жалюзи и силовые рёбра
      const innerX = px + 44;
      const innerY = py + 38;
      const innerW = cw - 88;
      const innerH = ch - 76;
      colCtx.fillStyle = '#090f1e';
      colCtx.fillRect(innerX, innerY, innerW, innerH);
      bumpCtx.fillStyle = '#242424';
      bumpCtx.fillRect(innerX, innerY, innerW, innerH);
      roughCtx.fillStyle = '#909090';
      roughCtx.fillRect(innerX, innerY, innerW, innerH);

      for (let lv = 0; lv < 4; lv++) {
        const ly = innerY + 18 + lv * ((innerH - 32) / 4);
        colCtx.fillStyle = '#2c3e66';
        colCtx.fillRect(innerX + 14, ly, innerW - 28, 14);
        colCtx.fillStyle = '#64748b';
        colCtx.fillRect(innerX + 14, ly, innerW - 28, 3);
        bumpCtx.fillStyle = '#eaeaea';
        bumpCtx.fillRect(innerX + 14, ly, innerW - 28, 12);
        roughCtx.fillStyle = '#5c5c5c';
        roughCtx.fillRect(innerX + 14, ly, innerW - 28, 12);
      }

      // Техно-трасса платы на краю плиты
      colCtx.strokeStyle = 'rgba(103, 232, 249, 0.34)';
      colCtx.lineWidth = 3;
      colCtx.beginPath();
      colCtx.moveTo(px + 26, py + ch - 26);
      colCtx.lineTo(px + cw * 0.45, py + ch - 26);
      colCtx.lineTo(px + cw * 0.58, py + ch - 14);
      colCtx.lineTo(px + cw - 26, py + ch - 14);
      colCtx.stroke();

      const rivets = [
        [px + 28, py + 28],
        [px + cw - 28, py + 28],
        [px + 28, py + ch - 28],
        [px + cw - 28, py + ch - 28],
      ];
      rivets.forEach(([rx, ry]) => {
        colCtx.fillStyle = '#04070e';
        colCtx.beginPath(); colCtx.arc(rx, ry, 8, 0, Math.PI * 2); colCtx.fill();
        colCtx.fillStyle = '#cbd5e1';
        colCtx.beginPath(); colCtx.arc(rx, ry, 4.4, 0, Math.PI * 2); colCtx.fill();
        bumpCtx.fillStyle = '#ffffff';
        bumpCtx.beginPath(); bumpCtx.arc(rx, ry, 6, 0, Math.PI * 2); bumpCtx.fill();
      });

      emCtx.strokeStyle = r % 2 === 0 ? '#38bdf8' : '#818cf8';
      emCtx.lineWidth = 4.5;
      emCtx.beginPath();
      emCtx.moveTo(px + 20, py + 6);
      emCtx.lineTo(px + cw - 20, py + 6);
      emCtx.stroke();
      if (c === 0) {
        emCtx.fillStyle = '#38bdf8';
        emCtx.fillRect(px + cw - 8, py + 30, 5, ch - 60);
      }
    }
  }

  const repeatX = 2;
  const repeatZ = 22;

  const colorTex = new THREE.CanvasTexture(colC);
  colorTex.wrapS = colorTex.wrapT = THREE.RepeatWrapping;
  colorTex.repeat.set(repeatX, repeatZ);
  configureCrispTexture(colorTex, maxAnisotropy, true);

  const normalTex = heightCanvasToNormalTex(bumpC, 2.4, repeatX, repeatZ, maxAnisotropy);

  const roughTex = new THREE.CanvasTexture(roughC);
  roughTex.wrapS = roughTex.wrapT = THREE.RepeatWrapping;
  roughTex.repeat.set(repeatX, repeatZ);
  configureCrispTexture(roughTex, maxAnisotropy, false);

  const emissiveTex = new THREE.CanvasTexture(emC);
  emissiveTex.wrapS = emissiveTex.wrapT = THREE.RepeatWrapping;
  emissiveTex.repeat.set(repeatX, repeatZ);
  configureCrispTexture(emissiveTex, maxAnisotropy, true);

  return { colorTex, normalTex, roughTex, emissiveTex };
}

export function createRearTunnel(cyberArmorMat, maxAnisotropy = 4) {
  const rearTunnelGroup = new THREE.Group();
  const tunnelLen = 96;
  const tunnelSpan = CUBE_SIZE - 0.12;
  const tunnelWallThick = 0.26;
  const innerSpan = tunnelSpan - tunnelWallThick * 2;

  const armorMaps = createTunnelArmorMaps(maxAnisotropy);

  const tunnelArmorMat = new THREE.MeshStandardMaterial({
    color: 0xf1f5f9,
    map: armorMaps.colorTex,
    normalMap: armorMaps.normalTex,
    normalScale: new THREE.Vector2(1.20, 1.20),
    roughnessMap: armorMaps.roughTex,
    roughness: 0.42,
    metalness: 0.78,
    envMapIntensity: 1.35,
    emissive: 0xffffff,
    emissiveMap: armorMaps.emissiveTex,
    emissiveIntensity: 0.78,
  });

  const _m = new THREE.Matrix4();
  const _q = new THREE.Quaternion();
  const _e = new THREE.Euler();
  const _p = new THREE.Vector3();
  const _s = new THREE.Vector3(1, 1, 1);

  function buildTransformedGeo(srcGeo, px, py, pz, rx = 0, ry = 0, rz = 0, order = 'XYZ', colorHex = null) {
    _e.set(rx, ry, rz, order);
    _q.setFromEuler(_e);
    _p.set(px, py, pz);
    _m.compose(_p, _q, _s);
    return prepareGeometry(srcGeo, _m, colorHex);
  }

  // Объединённая рельефная НАРУЖНАЯ обшивка + продольные рёбра жёсткости + наружные кассеты на 4 стенах (1 draw call)
  // Зазор 4.5 см относительно внутреннего короба исключает z-fighting по всей 96-метровой длине туннеля при зуме.
  const outerHalf = tunnelSpan / 2;
  const wallPanelGeo = new THREE.PlaneGeometry(tunnelSpan, tunnelLen);
  const wallLongRibGeo = new THREE.BoxGeometry(0.18, 0.14, tunnelLen - 2);
  const armorWallGeos = [
    // Верхняя наружная грань (+Y)
    buildTransformedGeo(wallPanelGeo, 0, outerHalf + 0.025, -tunnelLen / 2 - 0.08, -Math.PI / 2, 0, 0),
    // Нижняя наружная грань (-Y)
    buildTransformedGeo(wallPanelGeo, 0, -outerHalf - 0.025, -tunnelLen / 2 - 0.08, Math.PI / 2, 0, 0),
    // Левая наружная стена (-X)
    buildTransformedGeo(wallPanelGeo, -outerHalf - 0.025, 0, -tunnelLen / 2 - 0.08, 0, -Math.PI / 2, 0),
    // Правая наружная стена (+X)
    buildTransformedGeo(wallPanelGeo, outerHalf + 0.025, 0, -tunnelLen / 2 - 0.08, 0, Math.PI / 2, 0),
  ];
  [-1.08, 1.08].forEach((offset) => {
    armorWallGeos.push(
      buildTransformedGeo(wallLongRibGeo, offset, outerHalf + 0.075, -tunnelLen / 2 - 0.08),
      buildTransformedGeo(wallLongRibGeo, offset, -outerHalf - 0.075, -tunnelLen / 2 - 0.08),
      buildTransformedGeo(wallLongRibGeo, -outerHalf - 0.075, offset, -tunnelLen / 2 - 0.08, 0, 0, Math.PI / 2),
      buildTransformedGeo(wallLongRibGeo, outerHalf + 0.075, offset, -tunnelLen / 2 - 0.08, 0, 0, Math.PI / 2)
    );
  });
  // Наружные объёмные броне-кассеты со скошенными гранями вдоль боковых стен и крыши туннеля
  const outerCassetteGeo = createChamferedBoxGeometry(0.18, 0.86, 2.6, { corner: 0.05, edge: 0.032 });
  const outerRoofPodGeo = createChamferedBoxGeometry(1.18, 0.18, 2.8, { corner: 0.16, edge: 0.032 });
  [-5.0, -13.0, -25.0].forEach((cz) => {
    armorWallGeos.push(
      buildTransformedGeo(outerCassetteGeo, -outerHalf - 0.08, -0.58, cz),
      buildTransformedGeo(outerCassetteGeo, outerHalf + 0.08, -0.58, cz),
      buildTransformedGeo(outerRoofPodGeo, 0, outerHalf + 0.08, cz)
    );
  });
  wallPanelGeo.dispose();
  wallLongRibGeo.dispose();
  outerCassetteGeo.dispose();
  outerRoofPodGeo.dispose();
  rearTunnelGroup.add(new THREE.Mesh(mergePreparedGeometries(armorWallGeos), tunnelArmorMat));

  // Наружные продольные рельсы (1 draw call) и основной короб + наружные трубы/рельефные шпангоуты (1 draw call через cyberArmorMat)
  const outerRailOffset = outerHalf + 0.09;
  const tunnelRailGeo = new THREE.BoxGeometry(0.065, 0.065, tunnelLen - 2);
  const tunnelRailMat = new THREE.MeshBasicMaterial({ color: 0x38bdf8, transparent: true, opacity: 0.72 });
  const conduitGeo = new THREE.CylinderGeometry(0.095, 0.095, tunnelLen - 2, 6);
  conduitGeo.rotateX(Math.PI / 2);

  const railGeos = [];
  const hBoxGeo = new THREE.BoxGeometry(tunnelSpan - 0.04, tunnelWallThick, tunnelLen);
  const vBoxGeo = new THREE.BoxGeometry(tunnelWallThick, innerSpan, tunnelLen);
  const tickerBezelGeo = createChamferedBoxGeometry(0.11, 0.08, 48, { corner: 0.025, edge: 0.015 });
  const armorStructGeos = [
    buildTransformedGeo(hBoxGeo, 0, outerHalf - 0.02 - tunnelWallThick / 2, -tunnelLen / 2 - 0.08, 0, 0, 0, 'XYZ', 0x0b1222),
    buildTransformedGeo(hBoxGeo, 0, -outerHalf + 0.02 + tunnelWallThick / 2, -tunnelLen / 2 - 0.08, 0, 0, 0, 'XYZ', 0x0b1222),
    buildTransformedGeo(vBoxGeo, -outerHalf + 0.02 + tunnelWallThick / 2, 0, -tunnelLen / 2 - 0.08, 0, 0, 0, 'XYZ', 0x0b1222),
    buildTransformedGeo(vBoxGeo, outerHalf - 0.02 - tunnelWallThick / 2, 0, -tunnelLen / 2 - 0.08, 0, 0, 0, 'XYZ', 0x0b1222),
    // Наружные рельефные 3D-направляющие цифровых табло бегущей строки вынесены поверх шпангоутов
    buildTransformedGeo(tickerBezelGeo, -outerHalf - 0.24, 0.72, -24.4, 0, 0, 0, 'XYZ', 0x1e2c4d),
    buildTransformedGeo(tickerBezelGeo, -outerHalf - 0.24, 0.00, -24.4, 0, 0, 0, 'XYZ', 0x1e2c4d),
    buildTransformedGeo(tickerBezelGeo, outerHalf + 0.24, 0.72, -24.4, 0, 0, 0, 'XYZ', 0x1e2c4d),
    buildTransformedGeo(tickerBezelGeo, outerHalf + 0.24, 0.00, -24.4, 0, 0, 0, 'XYZ', 0x1e2c4d),
  ];
  hBoxGeo.dispose();
  vBoxGeo.dispose();
  tickerBezelGeo.dispose();
  [[-outerRailOffset, outerRailOffset], [outerRailOffset, outerRailOffset], [-outerRailOffset, -outerRailOffset], [outerRailOffset, -outerRailOffset]].forEach(([rx, ry]) => {
    railGeos.push(buildTransformedGeo(tunnelRailGeo, rx, ry, -tunnelLen / 2 - 0.08));
    armorStructGeos.push(buildTransformedGeo(conduitGeo, rx * 0.96, ry * 0.96, -tunnelLen / 2 - 0.08, 0, 0, 0, 'XYZ', 0x1a2642));
  });
  tunnelRailGeo.dispose();
  conduitGeo.dispose();
  rearTunnelGroup.add(new THREE.Mesh(mergePreparedGeometries(railGeos), tunnelRailMat));

  // Наружный рельеф туннеля подсвечивается студийным PMREM и собственной эмиссией без лишних PointLight на всю сцену

  const ringSteps = [-1.6, -4.4, -8.4, -14.0, -21.5, -31.0, -43.0, -58.0];
  const outerFrameGeo = new THREE.EdgesGeometry(new THREE.BoxGeometry(tunnelSpan + 0.28, tunnelSpan + 0.28, 0.36));
  const frameBasePos = outerFrameGeo.getAttribute('position').array;
  const vertsPerRing = outerFrameGeo.getAttribute('position').count;
  const mergedLinePos = new Float32Array(ringSteps.length * vertsPerRing * 3);
  const mergedLineParity = new Float32Array(ringSteps.length * vertsPerRing);

  const outerRibTopGeo = new THREE.BoxGeometry(tunnelSpan + 0.36, 0.24, 0.42);
  const outerRibSideGeo = new THREE.BoxGeometry(0.24, tunnelSpan + 0.36, 0.42);
  const outerCornerButtressGeo = new THREE.BoxGeometry(0.62, 0.22, 0.36);

  ringSteps.forEach((rz, idx) => {
    const parity = idx % 2 === 0 ? 0.0 : 1.0;
    const baseOffset = idx * vertsPerRing;
    for (let v = 0; v < vertsPerRing; v++) {
      mergedLinePos[(baseOffset + v) * 3] = frameBasePos[v * 3];
      mergedLinePos[(baseOffset + v) * 3 + 1] = frameBasePos[v * 3 + 1];
      mergedLinePos[(baseOffset + v) * 3 + 2] = frameBasePos[v * 3 + 2] + rz;
      mergedLineParity[baseOffset + v] = parity;
    }

    armorStructGeos.push(
      // Мощные наружные шпангоуты вокруг всего туннеля
      buildTransformedGeo(outerRibTopGeo, 0, outerHalf + 0.12, rz, 0, 0, 0, 'XYZ', 0x1e2e4f),
      buildTransformedGeo(outerRibTopGeo, 0, -outerHalf - 0.12, rz, 0, 0, 0, 'XYZ', 0x1e2e4f),
      buildTransformedGeo(outerRibSideGeo, -outerHalf - 0.12, 0, rz, 0, 0, 0, 'XYZ', 0x1e2e4f),
      buildTransformedGeo(outerRibSideGeo, outerHalf + 0.12, 0, rz, 0, 0, 0, 'XYZ', 0x1e2e4f)
    );
    if (idx < 4) {
      armorStructGeos.push(
        // Наружные диагональные косынки только на ближних 4 шпангоутах (без субпиксельной мелочи вдали)
        buildTransformedGeo(outerCornerButtressGeo, -outerHalf - 0.04, outerHalf + 0.04, rz, 0, 0, -Math.PI / 4, 'XYZ', 0x2b3e68),
        buildTransformedGeo(outerCornerButtressGeo, outerHalf + 0.04, outerHalf + 0.04, rz, 0, 0, Math.PI / 4, 'XYZ', 0x2b3e68),
        buildTransformedGeo(outerCornerButtressGeo, -outerHalf - 0.04, -outerHalf - 0.04, rz, 0, 0, Math.PI / 4, 'XYZ', 0x2b3e68),
        buildTransformedGeo(outerCornerButtressGeo, outerHalf + 0.04, -outerHalf - 0.04, rz, 0, 0, -Math.PI / 4, 'XYZ', 0x2b3e68)
      );
    }
  });
  outerFrameGeo.dispose();
  outerRibTopGeo.dispose();
  outerRibSideGeo.dispose();
  outerCornerButtressGeo.dispose();

  const tunnelEndCapGeo = new THREE.PlaneGeometry(tunnelSpan, tunnelSpan);
  armorStructGeos.push(
    buildTransformedGeo(tunnelEndCapGeo, 0, 0, -tunnelLen - 0.08, 0, 0, 0, 'XYZ', 0x03050c)
  );
  tunnelEndCapGeo.dispose();

  rearTunnelGroup.add(new THREE.Mesh(mergePreparedGeometries(armorStructGeos), cyberArmorMat));

  // Кольца импульсов скрыты в спокойных стадиях, чтобы не давать муар сквозь полупрозрачный портал
  const pulseLinesGeo = new THREE.BufferGeometry();
  pulseLinesGeo.setAttribute('position', new THREE.BufferAttribute(mergedLinePos, 3));
  pulseLinesGeo.setAttribute('aRingParity', new THREE.BufferAttribute(mergedLineParity, 1));
  const pulseLinesMat = createTunnelPulseLinesMat(tunnelLen);
  const pulseLinesMesh = new THREE.LineSegments(pulseLinesGeo, pulseLinesMat);
  pulseLinesMesh.visible = false;
  rearTunnelGroup.add(pulseLinesMesh);

  // Цифровая бегущая строка СНАРУЖИ туннеля вдаль (1 texture + 1 merged mesh = 1 draw call)
  const tickerCanvas = document.createElement('canvas');
  tickerCanvas.width = 2048;
  tickerCanvas.height = 192;
  const tCtx = tickerCanvas.getContext('2d');
  tCtx.fillStyle = 'rgba(3, 9, 24, 0.96)';
  tCtx.fillRect(0, 0, 2048, 192);
  tCtx.fillStyle = 'rgba(56, 189, 248, 0.96)';
  tCtx.fillRect(0, 6, 2048, 7);
  tCtx.fillRect(0, 179, 2048, 7);

  tCtx.font = '900 78px "Segoe UI", Arial, sans-serif';
  tCtx.textBaseline = 'middle';
  tCtx.textAlign = 'left';
  const segments = [
    { text: 'SECUDEX', color: '#ffffff', pad: 44 },
    { text: '•', color: '#38bdf8', pad: 34 },
    { text: 'АНАЛИЗ ДОГОВОРОВ', color: '#a5f3fc', pad: 44 },
    { text: '•', color: '#38bdf8', pad: 34 },
    { text: 'ФИНАНСОВАЯ ГАРАНТИЯ', color: '#fde047', pad: 44 },
    { text: '///', color: '#818cf8', pad: 36 },
  ];
  let cx = 24;
  segments.forEach((seg) => {
    if (seg.text === 'SECUDEX') {
      const mW = tCtx.measureText(seg.text).width;
      tCtx.fillStyle = 'rgba(14, 116, 144, 0.94)';
      tCtx.fillRect(cx - 14, 24, mW + 28, 144);
      tCtx.strokeStyle = '#7dd3fc';
      tCtx.lineWidth = 4;
      tCtx.strokeRect(cx - 14, 24, mW + 28, 144);
    }
    tCtx.fillStyle = seg.color;
    tCtx.fillText(seg.text, cx, 98);
    cx += tCtx.measureText(seg.text).width + seg.pad;
  });

  const tickerTex = new THREE.CanvasTexture(tickerCanvas);
  tickerTex.wrapS = THREE.RepeatWrapping;
  tickerTex.wrapT = THREE.ClampToEdgeWrapping;
  configureUiTextTexture(tickerTex, maxAnisotropy, true);

  const tickerLen = 48;
  const tickerStripGeo = new THREE.PlaneGeometry(tickerLen, 0.66);
  const uvAttr = tickerStripGeo.getAttribute('uv');
  for (let i = 0; i < uvAttr.count; i++) {
    uvAttr.setX(i, uvAttr.getX(i) * 4.5);
  }
  const tickerBevelGeo = new THREE.PlaneGeometry(tickerLen, 0.44);
  const uvAttrB = tickerBevelGeo.getAttribute('uv');
  for (let i = 0; i < uvAttrB.count; i++) {
    uvAttrB.setX(i, uvAttrB.getX(i) * 4.5);
  }

  function makeTickerGeo(srcGeo, dirVal, px, py, pz, rx, ry, rz, order = 'XYZ') {
    const g = buildTransformedGeo(srcGeo, px, py, pz, rx, ry, rz, order);
    const count = g.getAttribute('position').count;
    const dirs = new Float32Array(count);
    dirs.fill(dirVal);
    g.setAttribute('aScrollDir', new THREE.BufferAttribute(dirs, 1));
    return g;
  }

  // Наружные экраны бегущей строки поверх шпангоутов: левая наружная стена, правая наружная стена и две верхние наружные фаски
  const tickerParts = [
    makeTickerGeo(tickerStripGeo, 1.0, -outerHalf - 0.285, 0.36, -tickerLen / 2 - 0.45, 0, -Math.PI / 2, 0),
    makeTickerGeo(tickerStripGeo, -1.0, outerHalf + 0.285, 0.36, -tickerLen / 2 - 0.45, 0, Math.PI / 2, 0),
    makeTickerGeo(tickerBevelGeo, 1.0, -outerHalf - 0.14, outerHalf + 0.18, -tickerLen / 2 - 0.45, -0.68, -Math.PI / 2, 0, 'YXZ'),
    makeTickerGeo(tickerBevelGeo, -1.0, outerHalf + 0.14, outerHalf + 0.18, -tickerLen / 2 - 0.45, -0.68, Math.PI / 2, 0, 'YXZ'),
  ];
  const tickerMergedGeo = mergePreparedGeometries(tickerParts);
  tickerStripGeo.dispose();
  tickerBevelGeo.dispose();

  const tickerMat = createTunnelTickerMat(tickerTex, tickerLen);
  rearTunnelGroup.add(new THREE.Mesh(tickerMergedGeo, tickerMat));

  function updateTunnel(t, pulseSpeed = 1.6, activityBoost = 1.0) {
    const isActive = activityBoost > 1.04;
    const calmScale = isActive ? activityBoost : 0.68;
    armorMaps.emissiveTex.offset.y = -(t * 0.14 * pulseSpeed) % 1;
    tunnelArmorMat.emissiveIntensity = (1.02 + 0.28 * Math.sin(t * 2.2)) * calmScale;
    tunnelRailMat.opacity = Math.min(0.95, (0.62 + 0.18 * Math.sin(t * 2.6)) * calmScale);
    pulseLinesMesh.visible = isActive;
    if (isActive) {
      pulseLinesMat.uniforms.uTime.value = t;
      pulseLinesMat.uniforms.uPulseSpeed.value = pulseSpeed;
      pulseLinesMat.uniforms.uBoost.value = activityBoost;
    }
    tickerMat.uniforms.uScroll.value = (t * 0.38 * pulseSpeed) % 1000;
    tickerMat.uniforms.uBoost.value = activityBoost;
  }

  return { rearTunnelGroup, updateTunnel };
}
