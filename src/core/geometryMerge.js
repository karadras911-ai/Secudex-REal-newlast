import * as THREE from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import { computeChamferOctagonProfile } from '../stages/timelineMath.js';

const _tmpColor = new THREE.Color();

// Глобальный множитель детализации полигонов (кубы, блоки, платформа, проекции).
// 1.0 = полная детализация; меньше — меньше сегментов у цилиндров/торов/сфер и без микро-фасок.
// Разрешение рендера (pixelRatio) от него НЕ зависит — FPS добирается только полигонами и частицами.
let _geometryDetail = 1;

export function setGeometryDetail(detail = 1) {
  _geometryDetail = Number.isFinite(detail) ? Math.min(1.5, Math.max(0.3, detail)) : 1;
  return _geometryDetail;
}

export function getGeometryDetail() {
  return _geometryDetail;
}

/**
 * Количество сегментов с учётом детализации (целое, не меньше min).
 * Сегменты <= 8 — это намеренная огранка (шестигранники, восьмигранные подиумы, 6-гранные штыри),
 * их НЕ трогаем, иначе форма деталей изменится. Сглаживаются только «круглые» поверхности.
 */
export function seg(base, min = 6) {
  if (base <= 8) return base;
  return Math.max(min, Math.round(base * _geometryDetail));
}

// Фаска, которая на экране меньше ~3 px при минимальной дистанции камеры, на слабой детализации не строится
const MICRO_BEVEL_LIMIT = 0.03;
const MICRO_BEVEL_DETAIL = 0.75;

export function createChamferedBoxGeometry(width, height, depth, options = {}) {
  const { corner = null, fitUv = false, uvTileSize = 4.2 } = options;
  let { edge = null } = options;
  if (_geometryDetail < MICRO_BEVEL_DETAIL && edge !== null && edge <= MICRO_BEVEL_LIMIT) {
    // edge = 0 -> внешние габариты сохраняются (без фаски коробка не «худеет»), но -32 треугольника на деталь
    edge = 0;
  }
  const profile = computeChamferOctagonProfile(width, height, depth, corner, edge);

  const shape = new THREE.Shape();
  profile.points.forEach(([x, y], idx) => {
    if (idx === 0) shape.moveTo(x, y);
    else shape.lineTo(x, y);
  });
  shape.closePath();

  const extruded = new THREE.ExtrudeGeometry(shape, {
    depth: profile.coreDepth,
    bevelEnabled: profile.edge > 0.0005,
    bevelThickness: profile.edge,
    bevelSize: profile.edge,
    bevelSegments: 1,
    curveSegments: 1,
  });
  extruded.rotateX(-Math.PI / 2);
  extruded.center();

  const geo = extruded.index ? extruded.toNonIndexed() : extruded;
  if (geo !== extruded) extruded.dispose();

  geo.computeVertexNormals();

  const pos = geo.getAttribute('position');
  const norm = geo.getAttribute('normal');

  // Плавный фрезерованный профиль нормалей ТОЛЬКО на фасках (основные плоские грани остаются 100% плоскими)
  if (profile.edge > 0.0005 || profile.corner > 0.0005) {
    const vertUniqueNormals = new Map();
    for (let i = 0; i < pos.count; i++) {
      const vx = Math.round(pos.getX(i) * 1000);
      const vy = Math.round(pos.getY(i) * 1000);
      const vz = Math.round(pos.getZ(i) * 1000);
      const vKey = vx * 73856093 ^ vy * 19349663 ^ vz * 83492791;
      const nx = norm.getX(i);
      const ny = norm.getY(i);
      const nz = norm.getZ(i);
      const nKey = ((Math.round(nx * 100) + 128) << 16) | ((Math.round(ny * 100) + 128) << 8) | (Math.round(nz * 100) + 128);
      let bucket = vertUniqueNormals.get(vKey);
      if (!bucket) {
        bucket = new Map();
        vertUniqueNormals.set(vKey, bucket);
      }
      if (!bucket.has(nKey)) {
        bucket.set(nKey, [nx, ny, nz]);
      }
    }

    for (let i = 0; i < pos.count; i++) {
      const fnx = norm.getX(i);
      const fny = norm.getY(i);
      const fnz = norm.getZ(i);
      if (Math.max(Math.abs(fnx), Math.abs(fny), Math.abs(fnz)) > 0.96) continue;

      const vx = Math.round(pos.getX(i) * 1000);
      const vy = Math.round(pos.getY(i) * 1000);
      const vz = Math.round(pos.getZ(i) * 1000);
      const bucket = vertUniqueNormals.get(vx * 73856093 ^ vy * 19349663 ^ vz * 83492791);
      if (!bucket || bucket.size <= 1) continue;

      let sx = 0;
      let sy = 0;
      let sz = 0;
      for (const [nx, ny, nz] of bucket.values()) {
        if (fnx * nx + fny * ny + fnz * nz > 0.55) {
          sx += nx;
          sy += ny;
          sz += nz;
        }
      }
      const sLen = Math.hypot(sx, sy, sz);
      if (sLen > 1e-5) {
        sx /= sLen;
        sy /= sLen;
        sz /= sLen;
        const mx = fnx * 0.42 + sx * 0.58;
        const my = fny * 0.42 + sy * 0.58;
        const mz = fnz * 0.42 + sz * 0.58;
        const mLen = Math.hypot(mx, my, mz) || 1;
        norm.setXYZ(i, mx / mLen, my / mLen, mz / mLen);
      }
    }
    norm.needsUpdate = true;
  }

  // Пропорциональная трипланарная развёртка крупными архитектурными плитами (4.2 м без мелкой ряби и сплющивания)
  const uvArr = new Float32Array(pos.count * 2);
  const invTile = 1 / Math.max(0.1, uvTileSize);
  const invW = fitUv ? 1 / Math.max(0.001, width) : invTile;
  const invH = fitUv ? 1 / Math.max(0.001, height) : invTile;
  const invD = fitUv ? 1 / Math.max(0.001, depth) : invTile;

  for (let i = 0; i < pos.count; i++) {
    const px = pos.getX(i);
    const py = pos.getY(i);
    const pz = pos.getZ(i);
    const ax = Math.abs(norm.getX(i));
    const ay = Math.abs(norm.getY(i));
    const az = Math.abs(norm.getZ(i));

    let u = 0;
    let v = 0;
    if (ay >= ax && ay >= az) {
      u = px * invW + 0.5;
      v = pz * invD + 0.5;
    } else if (ax >= az) {
      u = pz * invD + 0.5;
      v = py * invH + 0.5;
    } else {
      u = px * invW + 0.5;
      v = py * invH + 0.5;
    }
    if (fitUv) {
      uvArr[i * 2] = Math.min(1, Math.max(0, u));
      uvArr[i * 2 + 1] = Math.min(1, Math.max(0, v));
    } else {
      uvArr[i * 2] = u;
      uvArr[i * 2 + 1] = v;
    }
  }
  geo.setAttribute('uv', new THREE.BufferAttribute(uvArr, 2));
  geo.computeBoundingSphere();
  return geo;
}

export function createChamferedPlaneGeometry(width, height, corner = null) {
  const hw = width * 0.5;
  const hh = height * 0.5;
  const rawC = corner === null ? Math.min(width, height) * 0.12 : corner;
  const c = Math.max(0.001, Math.min(rawC, hw * 0.45, hh * 0.45));

  const shape = new THREE.Shape();
  shape.moveTo(-hw + c, -hh);
  shape.lineTo(hw - c, -hh);
  shape.lineTo(hw, -hh + c);
  shape.lineTo(hw, hh - c);
  shape.lineTo(hw - c, hh);
  shape.lineTo(-hw + c, hh);
  shape.lineTo(-hw, hh - c);
  shape.lineTo(-hw, -hh + c);
  shape.closePath();

  const geo = new THREE.ShapeGeometry(shape);
  const pos = geo.getAttribute('position');
  const uvArr = new Float32Array(pos.count * 2);
  const invW = 1 / Math.max(0.001, width);
  const invH = 1 / Math.max(0.001, height);
  for (let i = 0; i < pos.count; i++) {
    uvArr[i * 2] = Math.min(1, Math.max(0, pos.getX(i) * invW + 0.5));
    uvArr[i * 2 + 1] = Math.min(1, Math.max(0, pos.getY(i) * invH + 0.5));
  }
  geo.setAttribute('uv', new THREE.BufferAttribute(uvArr, 2));
  geo.computeBoundingSphere();
  return geo;
}

export function applyWorldTriplanarUv(geo, tileSize = 4.2) {
  if (!geo) return geo;
  const pos = geo.getAttribute('position');
  const norm = geo.getAttribute('normal');
  if (!pos || !norm || pos.count === 0) return geo;

  const invTile = 1 / Math.max(0.05, tileSize);
  const count = pos.count;
  let uvAttr = geo.getAttribute('uv');
  const uvArr = (uvAttr && uvAttr.array && uvAttr.array.length === count * 2)
    ? uvAttr.array
    : new Float32Array(count * 2);

  for (let i = 0; i < count; i++) {
    const px = pos.getX(i);
    const py = pos.getY(i);
    const pz = pos.getZ(i);
    const ax = Math.abs(norm.getX(i));
    const ay = Math.abs(norm.getY(i));
    const az = Math.abs(norm.getZ(i));

    if (ay >= ax && ay >= az) {
      uvArr[i * 2] = px * invTile;
      uvArr[i * 2 + 1] = pz * invTile;
    } else if (ax >= az) {
      uvArr[i * 2] = pz * invTile;
      uvArr[i * 2 + 1] = py * invTile;
    } else {
      uvArr[i * 2] = px * invTile;
      uvArr[i * 2 + 1] = py * invTile;
    }
  }

  if (!uvAttr || uvAttr.array !== uvArr) {
    geo.setAttribute('uv', new THREE.BufferAttribute(uvArr, 2));
  } else {
    uvAttr.needsUpdate = true;
  }
  return geo;
}

export function prepareGeometry(geo, matrix = null, colorHex = null, options = null) {
  const g = geo.index ? geo.toNonIndexed() : geo.clone();
  if (matrix) {
    g.applyMatrix4(matrix);
  }
  const posAttr = g.getAttribute('position');
  const count = posAttr ? posAttr.count : 0;

  if (!g.getAttribute('normal')) {
    g.computeVertexNormals();
  }
  if (options?.triplanarTileSize && count > 0) {
    applyWorldTriplanarUv(g, options.triplanarTileSize);
  } else if (!g.getAttribute('uv') && count > 0) {
    g.setAttribute('uv', new THREE.BufferAttribute(new Float32Array(count * 2), 2));
  }

  for (const key of Object.keys(g.attributes)) {
    if (key !== 'position' && key !== 'normal' && key !== 'uv' && key !== 'color') {
      g.deleteAttribute(key);
    }
  }

  if (colorHex !== null && count > 0) {
    _tmpColor.setHex(colorHex);
    const colArr = new Float32Array(count * 3);
    for (let i = 0; i < count; i++) {
      colArr[i * 3] = _tmpColor.r;
      colArr[i * 3 + 1] = _tmpColor.g;
      colArr[i * 3 + 2] = _tmpColor.b;
    }
    g.setAttribute('color', new THREE.BufferAttribute(colArr, 3));
  } else if (g.getAttribute('color') && colorHex === null) {
    g.deleteAttribute('color');
  }

  return g;
}

export function mergePreparedGeometries(geos) {
  if (!geos || geos.length === 0) return null;
  if (geos.length === 1) return geos[0];
  const merged = mergeGeometries(geos, false);
  for (let i = 0; i < geos.length; i++) {
    geos[i].dispose();
  }
  if (merged) {
    merged.computeBoundingSphere();
  }
  return merged;
}
