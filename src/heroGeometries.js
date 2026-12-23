import * as THREE from 'three';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';

/**
 * High-detail "hero" flower heads, shown only close to the camera and in the design gallery.
 * Stems and leaves are shared with the park models, so each head sits on the same stem.
 *
 * Every geometry is indexed and carries vertex colors: petals hold a tint that multiplies
 * the flower's own color, centers hold their final colors.
 */

const GOLDEN_ANGLE = Math.PI * (3 - Math.sqrt(5));
const UP = new THREE.Vector3(0, 1, 0);
const { lerp, smoothstep } = THREE.MathUtils;

function seeded(seed) {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

/**
 * One petal grown along a curved midrib.
 *
 * `from` and `to` are the midrib's angle above horizontal at the base and the tip, so a
 * petal can open outward, stand upright, curl inward (beyond PI / 2) or droop.
 */
function petal({
  length,
  width,
  from = 0.3,
  to = from,
  ease = 1, // below 1 bends early, above 1 bends near the tip
  curl = 0, // extra backward roll of the last third
  cup = 0, // how far the side edges rise from the midrib
  crease = 0, // fold along the midrib
  point = 0, // 0 = round tip, 1 = sharp tip
  peak = 0.62, // where the petal is widest
  base = 0.22, // width at the base, as a fraction
  notch = 0,
  ruffle = 0,
  ruffleWaves = 2.5,
  phase = 0,
  tint = '#8f8f8f', // shade at the base, fading to white
  azimuth = 0,
  radius = 0,
  y = 0,
  segsU = 6,
  segsV = 8,
}) {
  const positions = [];
  const colors = [];
  const uvs = [];
  const indices = [];
  const baseColor = new THREE.Color(tint);
  const color = new THREE.Color();
  const white = new THREE.Color(1, 1, 1);

  let spineY = 0;
  let spineZ = 0;
  let previous = 0;

  for (let j = 0; j <= segsV; j++) {
    // Rows bunch toward the tip, where the outline turns fastest
    const v = 1 - Math.pow(1 - j / segsV, 1.35);
    const angleAt = (t) => lerp(from, to, Math.pow(t, ease)) - curl * Math.pow(t, 3);
    const mid = angleAt((v + previous) / 2);
    spineY += Math.sin(mid) * (v - previous) * length;
    spineZ += Math.cos(mid) * (v - previous) * length;
    previous = v;

    const angle = angleAt(v);
    const rise = Math.min(1, v / peak);
    let profile = base + (1 - base) * Math.sin((rise * Math.PI) / 2);
    if (v > peak) {
      const k = (v - peak) / (1 - peak);
      const round = Math.sqrt(Math.max(0, 1 - k * k * 0.93));
      const sharp = 1 - Math.pow(k, 1.15);
      profile *= lerp(round, sharp, point);
    }
    const half = (width * profile) / 2;

    for (let i = 0; i <= segsU; i++) {
      const s = (i / segsU) * 2 - 1;
      const edge = s * s;
      const wave =
        ruffle * Math.sin(s * Math.PI * ruffleWaves + phase) * Math.pow(v, 1.6) +
        ruffle * 0.5 * Math.sin(v * 11 + s * 7 + phase * 2) * edge;
      // Offset along the petal's upper normal
      const lift = cup * edge * Math.min(1, v * 2.5) - crease * (1 - Math.abs(s)) * v + wave;
      // The tip is pulled back at the corners (rounded) and in the middle (notched)
      const back =
        Math.pow(v, 6) * length * (edge * 0.1 * (1 - point) + notch * Math.max(0, 1 - Math.abs(s) * 2));

      positions.push(
        s * half,
        spineY + lift * Math.cos(angle) - back * Math.sin(angle),
        spineZ - lift * Math.sin(angle) - back * Math.cos(angle)
      );
      color.copy(baseColor).lerp(white, smoothstep(v, 0.02, 0.62));
      color.multiplyScalar(1 - 0.1 * (1 - Math.abs(s)) * (1 - v));
      colors.push(color.r, color.g, color.b);
      uvs.push(i / segsU, v);
    }
  }

  const row = segsU + 1;
  for (let j = 0; j < segsV; j++) {
    for (let i = 0; i < segsU; i++) {
      const a = j * row + i;
      indices.push(a, a + row, a + 1, a + 1, a + row, a + row + 1);
    }
  }

  const geometry = new THREE.BufferGeometry();
  geometry.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
  geometry.setAttribute('uv', new THREE.Float32BufferAttribute(uvs, 2));
  geometry.setAttribute('color', new THREE.Float32BufferAttribute(colors, 3));
  geometry.setIndex(indices);
  geometry.computeVertexNormals();
  geometry.translate(0, y, radius);
  geometry.rotateY(azimuth);
  return geometry;
}

function paint(geometry, hex) {
  const color = new THREE.Color(hex);
  const count = geometry.attributes.position.count;
  const data = new Float32Array(count * 3);
  for (let i = 0; i < count; i++) data.set([color.r, color.g, color.b], i * 3);
  geometry.setAttribute('color', new THREE.BufferAttribute(data, 3));
  if (!geometry.index) geometry.setIndex([...Array(count).keys()]);
  return geometry;
}

function ball(hex, r, x, y, z, { sy = 1, w = 8, h = 6 } = {}) {
  const geometry = new THREE.SphereGeometry(r, w, h);
  geometry.scale(1, sy, 1);
  geometry.translate(x, y, z);
  return paint(geometry, hex);
}

/** A thin three-sided strand from `a` to `b`. */
function strand(hex, a, b, thickness) {
  const direction = new THREE.Vector3().subVectors(b, a);
  const geometry = new THREE.CylinderGeometry(thickness * 0.7, thickness, direction.length(), 3, 1, true);
  geometry.applyQuaternion(new THREE.Quaternion().setFromUnitVectors(UP, direction.clone().normalize()));
  geometry.translate((a.x + b.x) / 2, (a.y + b.y) / 2, (a.z + b.z) / 2);
  return paint(geometry, hex);
}

/** Filaments tipped with pollen, spread around the flower's heart. */
function stamens(rand, { count, y, inner, outer, height, stalk, pollen, pollenSize = 0.007 }) {
  const parts = [];
  for (let i = 0; i < count; i++) {
    const a = i * GOLDEN_ANGLE;
    const t = rand();
    const r = lerp(inner, outer, t);
    const tall = height * (0.7 + rand() * 0.5);
    const start = new THREE.Vector3(Math.sin(a) * inner * 0.6, y, Math.cos(a) * inner * 0.6);
    const end = new THREE.Vector3(Math.sin(a) * r, y + tall, Math.cos(a) * r);
    parts.push(strand(stalk, start, end, 0.0028));
    parts.push(ball(pollen, pollenSize, end.x, end.y, end.z, { w: 5, h: 4 }));
  }
  return parts;
}

/** Seeds or tiny florets packed in a sunflower spiral over a low dome. */
function spiralDome({ count, radius, y, dome, size, colorAt }) {
  const parts = [];
  for (let i = 0; i < count; i++) {
    const t = Math.sqrt((i + 0.5) / count);
    const a = i * GOLDEN_ANGLE;
    parts.push(
      ball(colorAt(t, i), size, Math.sin(a) * t * radius, y + dome * (1 - t * t), Math.cos(a) * t * radius, {
        w: 4,
        h: 3,
      })
    );
  }
  return parts;
}

/**
 * Layered bloom: petals spiral outward from the heart. Each property is blended from
 * its innermost value `[0]` to its outermost `[1]`.
 */
function spiral(rand, count, spec) {
  const at = (value, t) => (Array.isArray(value) ? lerp(value[0], value[1], t) : value);
  const parts = [];
  for (let i = 0; i < count; i++) {
    const t = i / (count - 1);
    const options = {};
    for (const [key, value] of Object.entries(spec)) {
      options[key] = typeof value === 'string' ? value : at(value, t);
    }
    options.azimuth = i * GOLDEN_ANGLE + (rand() - 0.5) * 0.25;
    options.length *= 0.92 + rand() * 0.16;
    options.from += (rand() - 0.5) * 0.12;
    options.to += (rand() - 0.5) * 0.18;
    options.phase = rand() * 6.28;
    parts.push(petal(options));
  }
  return parts;
}

/** Evenly spaced petals in one ring, with slight natural variation. */
function ring(rand, count, offset, spec) {
  return Array.from({ length: count }, (_, i) =>
    petal({
      ...spec,
      azimuth: offset + (i / count) * Math.PI * 2 + (rand() - 0.5) * 0.09,
      length: spec.length * (0.93 + rand() * 0.14),
      to: (spec.to ?? spec.from) + (rand() - 0.5) * 0.16,
      phase: rand() * 6.28,
    })
  );
}

const SPECIES = {
  tulip: {
    height: 0.72,
    tilt: 0.14,
    build(rand, y) {
      const cup = { from: 0.25, to: 1.82, ease: 0.45, cup: 0.075, peak: 0.6, base: 0.3, tint: '#d9d49a', segsU: 7, segsV: 10, y };
      const petals = [
        ...ring(rand, 3, 0, { ...cup, length: 0.37, width: 0.27, radius: 0.04, point: 0.12 }),
        ...ring(rand, 3, Math.PI / 3, { ...cup, length: 0.355, width: 0.25, radius: 0.022, point: 0.18, to: 1.88 }),
      ];
      const centers = [
        strand('#9ab85a', new THREE.Vector3(0, y, 0), new THREE.Vector3(0, y + 0.16, 0), 0.02),
        ball('#e8d35a', 0.022, 0, y + 0.17, 0, { sy: 0.7 }),
        ...stamens(rand, { count: 6, y: y + 0.02, inner: 0.03, outer: 0.06, height: 0.15, stalk: '#c9c06a', pollen: '#3a2a3d', pollenSize: 0.012 }),
      ];
      return { petals, centers };
    },
  },

  rose: {
    height: 0.78,
    tilt: 0.42,
    build(rand, y) {
      const petals = spiral(rand, 38, {
        length: [0.12, 0.27],
        width: [0.13, 0.3],
        from: [1.5, 0.28],
        to: [1.78, 0.35],
        ease: 0.8,
        curl: [0, 1.15],
        cup: [0.06, 0.05],
        ruffle: [0.003, 0.009],
        ruffleWaves: 1.5,
        peak: 0.68,
        radius: [0.004, 0.055],
        y: [y + 0.045, y],
        tint: '#9a7478',
        segsU: 6,
        segsV: 7,
      });
      return { petals, centers: stamens(rand, { count: 10, y: y + 0.02, inner: 0.005, outer: 0.02, height: 0.07, stalk: '#d8b54a', pollen: '#e8b820' }) };
    },
  },

  sunflower: {
    height: 1.25,
    tilt: 1.15,
    lift: 0.085, // clears the calyx, which would otherwise poke through the tilted disc
    build(rand, y) {
      const ray = { length: 0.3, width: 0.092, from: 0.16, to: -0.14, ease: 1.4, crease: 0.014, cup: 0.01, point: 0.85, peak: 0.45, base: 0.4, ruffle: 0.004, tint: '#c9761a', radius: 0.165, segsU: 4, segsV: 7 };
      const petals = [
        ...ring(rand, 22, 0, { ...ray, y: y - 0.004 }),
        ...ring(rand, 22, Math.PI / 22, { ...ray, length: 0.25, from: 0.3, to: 0.05, y: y + 0.012 }),
        ...ring(rand, 17, 0.1, { ...ray, length: 0.18, width: 0.07, from: 0.55, to: 0.3, y: y + 0.022 }),
      ];
      const centers = [
        ball('#3a2410', 0.18, 0, y + 0.005, 0, { sy: 0.24, w: 20, h: 8 }),
        ...spiralDome({
          count: 240,
          radius: 0.165,
          y: y + 0.022,
          dome: 0.03,
          size: 0.0115,
          colorAt: (t, i) => (t > 0.82 ? (i % 2 ? '#c98a1c' : '#8a5a10') : t > 0.45 ? (i % 2 ? '#4a2a0c' : '#2c1806') : i % 2 ? '#6b5a1c' : '#43340f'),
        }),
      ];
      return { petals, centers };
    },
  },

  daisy: {
    height: 0.56,
    tilt: 0.48,
    build(rand, y) {
      const ray = { width: 0.05, from: 0.12, to: -0.08, ease: 1.5, cup: 0.008, crease: 0.004, point: 0.05, peak: 0.7, base: 0.35, tint: '#e6e4c8', radius: 0.065, segsU: 3, segsV: 6 };
      const petals = [
        ...ring(rand, 24, 0, { ...ray, length: 0.23, y }),
        ...ring(rand, 21, 0.13, { ...ray, length: 0.2, from: 0.3, to: 0.04, y: y + 0.01 }),
      ];
      const centers = [
        ball('#c99a10', 0.082, 0, y + 0.008, 0, { sy: 0.4, w: 14, h: 8 }),
        ...spiralDome({ count: 110, radius: 0.076, y: y + 0.016, dome: 0.033, size: 0.0085, colorAt: (t, i) => (t < 0.35 ? '#c7b326' : i % 3 ? '#f4c51e' : '#e0a712') }),
      ];
      return { petals, centers };
    },
  },

  lotus: {
    height: 0.1,
    tilt: 0,
    build(rand) {
      const leaf = { ease: 0.8, cup: 0.055, crease: 0.006, point: 0.62, peak: 0.52, base: 0.35, tint: '#f7ecc4', segsU: 6, segsV: 9 };
      const petals = [
        ...ring(rand, 11, 0, { ...leaf, length: 0.47, width: 0.2, from: 0.18, to: 0.42, radius: 0.07, y: 0.035 }),
        ...ring(rand, 10, 0.3, { ...leaf, length: 0.43, width: 0.2, from: 0.55, to: 0.9, radius: 0.065, y: 0.05 }),
        ...ring(rand, 9, 0.1, { ...leaf, length: 0.36, width: 0.18, from: 0.95, to: 1.4, radius: 0.06, y: 0.065 }),
        ...ring(rand, 7, 0.45, { ...leaf, length: 0.28, width: 0.14, from: 1.25, to: 1.75, radius: 0.055, y: 0.08 }),
      ];
      const pod = new THREE.CylinderGeometry(0.078, 0.042, 0.11, 18);
      pod.translate(0, 0.12, 0);
      const centers = [
        paint(pod, '#d9b81e'),
        ...spiralDome({ count: 16, radius: 0.058, y: 0.175, dome: 0, size: 0.01, colorAt: () => '#7d8a1c' }),
        ...stamens(rand, { count: 48, y: 0.08, inner: 0.085, outer: 0.14, height: 0.12, stalk: '#f2d65a', pollen: '#f7a81c' }),
      ];
      return { petals, centers };
    },
  },

  sakura: {
    height: 0.68,
    tilt: 0.56,
    build(rand, y) {
      const petals = ring(rand, 5, 0, { length: 0.29, width: 0.25, from: 0.16, to: 0.42, ease: 1.3, cup: 0.03, notch: 0.16, ruffle: 0.004, peak: 0.66, base: 0.14, tint: '#e06a8c', radius: 0.022, y, segsU: 8, segsV: 10 });
      const centers = [
        ball('#b8305c', 0.034, 0, y + 0.012, 0, { sy: 0.6 }),
        ...stamens(rand, { count: 26, y: y + 0.015, inner: 0.02, outer: 0.11, height: 0.095, stalk: '#f7c3d2', pollen: '#e9b62c' }),
      ];
      return { petals, centers };
    },
  },

  poppy: {
    height: 0.66,
    tilt: 0.4,
    build(rand, y) {
      const silk = { from: 0.22, to: 1.12, ease: 0.9, cup: 0.07, ruffle: 0.007, ruffleWaves: 2.2, peak: 0.74, base: 0.18, tint: '#2a1418', radius: 0.018, segsU: 10, segsV: 10 };
      const petals = [
        ...ring(rand, 2, 0, { ...silk, length: 0.33, width: 0.45, y }),
        ...ring(rand, 2, Math.PI / 2, { ...silk, length: 0.3, width: 0.39, from: 0.36, to: 1.3, y: y + 0.012 }),
      ];
      const centers = [
        ball('#6f7a3a', 0.04, 0, y + 0.055, 0, { sy: 1.15, w: 10, h: 8 }),
        ball('#241a24', 0.038, 0, y + 0.098, 0, { sy: 0.3, w: 10, h: 6 }),
        ...stamens(rand, { count: 56, y: y + 0.02, inner: 0.03, outer: 0.1, height: 0.08, stalk: '#1c1020', pollen: '#2b1c33', pollenSize: 0.009 }),
      ];
      return { petals, centers };
    },
  },

  lavender: {
    height: 0.43,
    tilt: 0,
    build(rand, y) {
      const petals = [];
      const centers = [strand('#6f8f6a', new THREE.Vector3(0, y - 0.04, 0), new THREE.Vector3(0, y + 0.69, 0), 0.011)];
      const whorls = 11;
      for (let w = 0; w < whorls; w++) {
        const t = w / (whorls - 1);
        const size = 1 - t * 0.45;
        // Lower whorls sit apart on the stem, upper ones crowd together
        const level = y + 0.7 * (1 - Math.pow(1 - t, 1.35));
        const count = 8 - Math.round(t * 3);
        for (let k = 0; k < count; k++) {
          const azimuth = (k / count) * Math.PI * 2 + w * 0.7 + (rand() - 0.5) * 0.4;
          const lean = 0.25 + rand() * 0.5 + t * 0.55;
          const reach = 0.052 * size;
          const jitter = (rand() - 0.5) * 0.035;
          const start = new THREE.Vector3(0, level + jitter, 0);
          const tip = new THREE.Vector3(
            Math.sin(azimuth) * Math.cos(lean) * reach,
            level + jitter + Math.sin(lean) * reach,
            Math.cos(azimuth) * Math.cos(lean) * reach
          );
          centers.push(strand('#5b3d78', start, tip, 0.012 * size));
          for (let p = 0; p < 3; p++) {
            const spread = (p - 1) * 0.8;
            const lip = petal({ length: 0.038 * size, width: 0.03 * size, from: lean + (p === 1 ? 0.5 : -0.1), to: lean + (p === 1 ? 1.1 : -0.5), cup: 0.006, peak: 0.65, base: 0.45, tint: '#8c7ab8', segsU: 2, segsV: 3 });
            lip.rotateY(azimuth + spread);
            lip.translate(tip.x, tip.y, tip.z);
            petals.push(lip);
          }
        }
      }
      for (let k = 0; k < 6; k++) {
        const bud = petal({ length: 0.05, width: 0.024, from: 1.1, to: 1.6, point: 0.3, tint: '#8c7ab8', azimuth: k * 1.05, radius: 0.006, y: y + 0.69, segsU: 2, segsV: 3 });
        petals.push(bud);
      }
      return { petals, centers };
    },
  },

  dahlia: {
    height: 0.76,
    tilt: 0.52,
    build(rand, y) {
      // Cup deeper than half the width rolls each floret into the dahlia's quill
      const petals = spiral(rand, 96, {
        length: [0.075, 0.27],
        width: [0.055, 0.1],
        from: [1.45, -0.22],
        to: [1.65, 0.02],
        ease: 1,
        cup: [0.028, 0.05],
        point: 0.7,
        peak: 0.55,
        base: 0.4,
        radius: [0.008, 0.05],
        y: [y + 0.075, y - 0.02],
        tint: '#a87868',
        segsU: 4,
        segsV: 5,
      });
      return { petals, centers: spiralDome({ count: 26, radius: 0.04, y: y + 0.075, dome: 0.02, size: 0.01, colorAt: (t, i) => (i % 2 ? '#e9a13a' : '#c97a22') }) };
    },
  },

  marigold: {
    height: 0.52,
    tilt: 0.38,
    build(rand, y) {
      const petals = spiral(rand, 90, {
        length: [0.085, 0.21],
        width: [0.085, 0.15],
        from: [1.5, -0.1],
        to: [1.75, 0.12],
        ease: 1,
        curl: [0, 0.3],
        cup: 0.014,
        ruffle: [0.012, 0.018],
        ruffleWaves: 3,
        notch: 0.1,
        peak: 0.75,
        base: 0.2,
        radius: [0.008, 0.06],
        y: [y + 0.1, y],
        tint: '#c0582a',
        segsU: 5,
        segsV: 5,
      });
      return { petals, centers: [ball('#c96a0c', 0.032, 0, y + 0.07, 0, { sy: 0.7 })] };
    },
  },

  // The "Azure Iris" keeps its original id
  bluebell: {
    height: 0.66,
    tilt: 0.16,
    build(rand, y) {
      const falls = ring(rand, 3, 0, { length: 0.36, width: 0.25, from: 0.75, to: -1.35, ease: 1.1, cup: 0.014, crease: 0.016, ruffle: 0.016, ruffleWaves: 3, peak: 0.68, base: 0.14, tint: '#d8d2ff', radius: 0.035, y: y + 0.02, segsU: 10, segsV: 14 });
      const standards = ring(rand, 3, Math.PI / 3, { length: 0.31, width: 0.2, from: 0.85, to: 1.85, ease: 0.9, cup: 0.055, ruffle: 0.012, ruffleWaves: 2.5, peak: 0.66, base: 0.12, tint: '#8a86d8', radius: 0.025, y: y + 0.03, segsU: 8, segsV: 10 });
      const arms = ring(rand, 3, 0, { length: 0.14, width: 0.065, from: 0.95, to: 0.1, cup: 0.014, notch: 0.22, tint: '#b8b0f0', radius: 0.02, y: y + 0.05, segsU: 4, segsV: 6 });
      const centers = [ball('#7a78c0', 0.042, 0, y + 0.02, 0, { sy: 1.3 })];
      // The yellow beard running down the middle of each fall
      for (let f = 0; f < 3; f++) {
        const a = (f / 3) * Math.PI * 2;
        for (let i = 0; i < 16; i++) {
          const t = i / 15;
          const r = 0.055 + t * 0.085 + (rand() - 0.5) * 0.012;
          const side = (rand() - 0.5) * 0.022;
          centers.push(
            ball(i % 3 ? '#ffc400' : '#fff0a0', 0.0085, Math.sin(a) * r + Math.cos(a) * side, y + 0.075 + Math.sin(t * 2.4) * 0.028 - t * t * 0.03, Math.cos(a) * r - Math.sin(a) * side, { w: 5, h: 4 })
          );
        }
      }
      return { petals: [...falls, ...standards, ...arms], centers };
    },
  },

  peony: {
    height: 0.74,
    tilt: 0.4,
    build(rand, y) {
      const petals = spiral(rand, 64, {
        length: [0.14, 0.32],
        width: [0.11, 0.3],
        from: [1.45, 0.15],
        to: [1.9, 0.55],
        ease: 0.85,
        curl: [0, 0.3],
        cup: [0.035, 0.07],
        ruffle: [0.016, 0.011],
        ruffleWaves: 2.5,
        notch: [0.12, 0.05],
        peak: 0.7,
        base: 0.16,
        radius: [0.012, 0.055],
        y: [y + 0.05, y],
        tint: '#b08088',
        segsU: 6,
        segsV: 6,
      });
      return { petals, centers: stamens(rand, { count: 24, y: y + 0.04, inner: 0.01, outer: 0.05, height: 0.1, stalk: '#f2d98a', pollen: '#eeb422' }) };
    },
  },
};

function assemble(parts, pivotY, tilt) {
  const merged = mergeGeometries(parts, false);
  parts.forEach((part) => part.dispose());
  // Lean the head around the top of its stem, as the park models do
  merged.translate(0, -pivotY, 0);
  merged.rotateX(tilt);
  merged.translate(0, pivotY, 0);
  merged.computeBoundingSphere();
  return merged;
}

const cache = new Map();

/** Returns `{ petals, center }` for one species, building it on first use. */
export function getHeroFlower(id) {
  if (!cache.has(id)) {
    const { height, tilt, lift = 0, build } = SPECIES[id];
    const rand = seeded(id.length * 7919 + id.charCodeAt(0) * 131);
    const { petals, centers } = build(rand, height + lift);
    cache.set(id, {
      petals: assemble(petals, height, tilt),
      center: assemble(centers, height, tilt),
    });
  }
  return cache.get(id);
}
