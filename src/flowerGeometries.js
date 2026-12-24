import * as THREE from 'three';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';

/**
 * Creates a botanically sculpted, smoothly rounded 3D petal with natural cup
 * curvature, soft arch, organic belly width, and clean [0..1] UVs for radial
 * vein & bump textures.
 */
function buildCurvedPetal({
  width = 0.22,
  length = 0.36,
  cupDepth = 0.055,
  arch = 0.06,
  tipRoundness = 0.8,
  baseTaper = 0.2,
  notch = 0,
  blunt = 0, // 0 = pointed tip, 1 = broad rounded tip
  segsU = 3,
  segsV = 3,
} = {}) {
  const geom = new THREE.PlaneGeometry(1, 1, segsU, segsV);
  const pos = geom.attributes.position;
  const uv = geom.attributes.uv;

  for (let i = 0; i < pos.count; i++) {
    const u = uv.getX(i); // 0..1 across width
    const v = uv.getY(i); // 0..1 base to tip
    const s = u * 2 - 1; // -1..1

    // Smooth teardrop/spoon botanical width profile (never boxy or pointy-diamond!)
    const sinV = Math.sin(Math.pow(v, 0.72) * Math.PI);
    const fullness = Math.pow(Math.max(0, sinV), 0.62);
    const roundedTip = Math.pow(Math.max(0, 1 - v), 0.35);
    const widthProfile =
      baseTaper * (1 - v) +
      (1 - baseTaper) * (fullness * (0.75 + 0.25 * tipRoundness)) +
      (tipRoundness > 0.7 ? 0.08 * sinV * roundedTip : 0);

    // Rounded petals stay broad at the tip instead of closing to a point
    const tipWidth = blunt * 0.78 * THREE.MathUtils.smoothstep(v, 0.45, 1);
    const x = s * width * 0.5 * Math.max(0.06, widthProfile, tipWidth);

    // Optional delicate heart-shaped notch at tip (for Sakura / Rose / Peony)
    const notchDip =
      notch > 0 ? Math.pow(v, 5) * Math.max(0, 1 - Math.abs(s) * 2.2) * notch : 0;
    // Pulling the corners of the tip back turns a straight end into an arc
    const tipArc = blunt * Math.pow(v, 4) * s * s * length * 0.2;
    const z = v * length - notchDip - tipArc;

    // Natural upward-then-relaxed arch + smooth concave cupping across width
    const archY = Math.sin(v * Math.PI * 0.9) * arch - Math.pow(v, 2.5) * arch * 0.38;
    const cupY = s * s * cupDepth * Math.sin(v * Math.PI * 0.95);
    const y = archY + cupY;

    pos.setXYZ(i, x, y, z);
  }

  geom.computeVertexNormals();
  return geom;
}

function place(geom, { tx = 0, ty = 0, tz = 0, rx = 0, ry = 0, rz = 0, sx = 1, sy = 1, sz = 1 } = {}) {
  const g = geom.index ? geom.toNonIndexed() : geom.clone();
  const m = new THREE.Matrix4();
  const q = new THREE.Quaternion().setFromEuler(new THREE.Euler(rx, ry, rz, 'YXZ'));
  m.compose(new THREE.Vector3(tx, ty, tz), q, new THREE.Vector3(sx, sy, sz));
  g.applyMatrix4(m);
  if (!g.attributes.normal) g.computeVertexNormals();
  if (!g.attributes.uv) {
    const count = g.attributes.position.count;
    g.setAttribute('uv', new THREE.BufferAttribute(new Float32Array(count * 2), 2));
  }
  return g;
}

/**
 * Smooth rounded stem, sculpted curved leaves, and subtle green calyx cup
 * seated cleanly underneath every blossom head.
 */
function buildStemAndLeaves(stemHeight = 0.68, stemRadius = 0.022, leafCount = 2, leafScale = 1, calyxRadius = 0.055) {
  const parts = [];
  const stem = new THREE.CylinderGeometry(stemRadius * 0.78, stemRadius, stemHeight, 6, 1);
  parts.push(place(stem, { ty: stemHeight * 0.5 }));

  // Small green receptacle / calyx cup seamlessly connecting stem to petals
  if (calyxRadius > 0) {
    const calyx = new THREE.CylinderGeometry(calyxRadius, stemRadius * 1.1, 0.07, 6, 1);
    parts.push(place(calyx, { ty: stemHeight - 0.02 }));
  }

  for (let i = 0; i < Math.min(3, leafCount); i++) {
    const leaf = buildCurvedPetal({
      width: 0.14 * leafScale,
      length: 0.36 * leafScale,
      cupDepth: 0.02,
      arch: 0.07 * leafScale,
      tipRoundness: 0.35,
      baseTaper: 0.18,
      segsU: 2,
      segsV: 2,
    });
    const angle = (i / Math.max(1, leafCount)) * Math.PI * 2 + 0.5;
    const h = stemHeight * (0.24 + (i % 2) * 0.18);
    // Negative rx tilts leaf gracefully upward and outward from the stem
    parts.push(place(leaf, { ty: h, rx: -0.58, ry: angle }));
  }

  return mergeParts(parts);
}

function mergeParts(parts) {
  const clean = parts.map((g) => {
    const c = g.index ? g.toNonIndexed() : g.clone();
    for (const key of Object.keys(c.attributes)) {
      if (key !== 'position' && key !== 'normal' && key !== 'uv') {
        c.deleteAttribute(key);
      }
    }
    if (!c.attributes.normal) c.computeVertexNormals();
    return c;
  });
  const merged = mergeGeometries(clean, false);
  clean.forEach((g) => g.dispose());
  merged.computeBoundingSphere();
  return merged;
}

/**
 * Tilts a flower's head (petals + center) gracefully forward around its stem top
 * (0, pivotY, 0) so blossoms face outward toward sunlight and passersby instead
 * of staring straight up at the sky.
 */
function tiltFlowerHead(geom, pivotY, tiltRad) {
  if (!tiltRad) return geom;
  const g = geom.clone();
  g.translate(0, -pivotY, 0);
  g.rotateX(tiltRad); // rotates the smooth normals too, so they are not recomputed
  g.translate(0, pivotY, 0);
  g.computeBoundingSphere();
  return g;
}

/**
 * Adds organic GPU wind-sway animation shared between stems, centers, and petals.
 */
export function attachWindShader(material, windUniforms, strength = 1.0) {
  material.onBeforeCompile = (shader) => {
    shader.uniforms.uTime = windUniforms.uTime;
    shader.uniforms.uWindStrength = windUniforms.uWindStrength;
    shader.uniforms.uSpeciesStrength = { value: strength };

    shader.vertexShader = shader.vertexShader
      .replace(
        '#include <common>',
        `#include <common>
        uniform float uTime;
        uniform float uWindStrength;
        uniform float uSpeciesStrength;`
      )
      .replace(
        '#include <begin_vertex>',
        `#include <begin_vertex>
        float hFactor = clamp(position.y, 0.0, 2.2);
        #ifdef USE_INSTANCING
          vec3 worldSeed = vec3(instanceMatrix[3][0], instanceMatrix[3][1], instanceMatrix[3][2]);
        #else
          vec3 worldSeed = vec3(0.0);
        #endif
        float waveA = sin(uTime * 1.45 + worldSeed.x * 0.14 + worldSeed.z * 0.11);
        float waveB = cos(uTime * 2.1 + worldSeed.x * 0.23 - worldSeed.z * 0.19);
        float gust = (waveA * 0.65 + waveB * 0.35) * uWindStrength * uSpeciesStrength * 0.095;
        transformed.x += gust * hFactor * hFactor;
        transformed.z += gust * 0.55 * hFactor * hFactor;`
      );
  };
  material.customProgramCacheKey = () => `flora-wind-${strength.toFixed(2)}`;
  return material;
}

/**
 * Creates 12 botanically accurate, properly oriented, lushly sculpted 3D flower
 * species with rounded spoon petals, soft pollen domes, smooth stems & calyxes.
 * Note on tilt math: buildCurvedPetal extends along +Z; NEGATIVE rx lifts tips UP (+Y).
 */
export function createFlowerSpeciesLibrary() {
  const species = {};

  // 1. Dutch Tulip — iconic overlapping 6-petal cupped chalice
  {
    const h = 0.72;
    const petalParts = [];
    for (let i = 0; i < 6; i++) {
      const outer = i % 2 === 0;
      const p = buildCurvedPetal({
        width: outer ? 0.24 : 0.21,
        length: outer ? 0.38 : 0.35,
        cupDepth: 0.1,
        arch: outer ? -0.075 : -0.055, // negative: bellies outward, tips curl in
        tipRoundness: 0.78,
        blunt: 0.85,
        baseTaper: 0.28,
        segsU: 3,
        segsV: 3,
      });
      petalParts.push(
        place(p, {
          tx: Math.sin((i / 6) * Math.PI * 2) * (outer ? 0.062 : 0.03),
          ty: h,
          tz: Math.cos((i / 6) * Math.PI * 2) * (outer ? 0.062 : 0.03),
          rx: outer ? -1.34 : -1.38,
          ry: (i / 6) * Math.PI * 2,
        })
      );
    }
    const center = place(new THREE.SphereGeometry(0.052, 8, 6), { ty: h + 0.09, sy: 1.5 });
    species.tulip = {
      id: 'tulip',
      name: 'Dutch Tulip',
      latin: 'Tulipa gesneriana',
      zone: 'Tulip Ribbon Valley',
      petalStyle: 'tulip',
      centerColor: 0xf4c430,
      stemColor: 0x3b7a3c,
      petals: tiltFlowerHead(mergeParts(petalParts), h, 0.22),
      center: tiltFlowerHead(center, h, 0.22),
      stem: buildStemAndLeaves(h, 0.024, 2, 1.2, 0.065),
      wind: 1.0,
      swatches: ['#e63946', '#ff6b35', '#ffb703', '#ff85a1', '#b5179e', '#f8edeb'],
      description: 'Sculpted chalice blooms arranged in sweeping Keukenhof-inspired color ribbons.',
    };
  }

  // 2. Royal Rose — lush 3-tier spiral cupped cabbage rose
  {
    const h = 0.78;
    const petalParts = [];
    const rings = [
      { count: 5, tilt: -1.24, len: 0.19, wid: 0.21, r: 0.022, y: 0.075, cup: 0.075 },
      { count: 6, tilt: -0.82, len: 0.25, wid: 0.25, r: 0.048, y: 0.038, cup: 0.065 },
      { count: 7, tilt: -0.36, len: 0.31, wid: 0.29, r: 0.072, y: 0.0, cup: 0.055 },
    ];
    rings.forEach((ring, ri) => {
      for (let i = 0; i < ring.count; i++) {
        const a = (i / ring.count) * Math.PI * 2 + ri * 0.55;
        const p = buildCurvedPetal({
          width: ring.wid,
          length: ring.len,
          cupDepth: ring.cup,
          arch: 0.045,
          tipRoundness: 0.95,
          blunt: 1,
          baseTaper: 0.3,
          segsU: 3,
          segsV: 2,
        });
        petalParts.push(
          place(p, {
            tx: Math.sin(a) * ring.r,
            ty: h + ring.y,
            tz: Math.cos(a) * ring.r,
            rx: ring.tilt,
            ry: a,
          })
        );
      }
    });
    const center = place(new THREE.SphereGeometry(0.052, 8, 6), { ty: h + 0.085, sy: 0.85 });
    species.rose = {
      id: 'rose',
      name: 'Royal Garden Rose',
      latin: 'Rosa hybrida',
      zone: 'Royal Rose Parterre',
      petalStyle: 'rose',
      centerColor: 0xe6b800,
      stemColor: 0x2f6830,
      petals: tiltFlowerHead(mergeParts(petalParts), h, 0.42),
      center: tiltFlowerHead(center, h, 0.42),
      stem: buildStemAndLeaves(h, 0.024, 3, 0.92, 0.075),
      wind: 0.85,
      swatches: ['#c1121f', '#e63946', '#ff9ebb', '#ffd6e0', '#fff1e6', '#d62828'],
      description: 'Multi-layered spiral velvet petals framing the central marble fountain plaza.',
    };
  }

  // 3. Giant Sunflower — double-ring golden rays tilted naturally toward the sun!
  {
    const h = 1.25;
    const petalParts = [];
    // Outer ring (14 golden rays)
    for (let i = 0; i < 14; i++) {
      const a = (i / 14) * Math.PI * 2;
      const p = buildCurvedPetal({
        width: 0.14,
        length: 0.42,
        cupDepth: 0.024,
        arch: 0.05,
        tipRoundness: 0.32,
        baseTaper: 0.28,
        segsU: 2,
        segsV: 3,
      });
      petalParts.push(
        place(p, {
          tx: Math.sin(a) * 0.16,
          ty: h,
          tz: Math.cos(a) * 0.16,
          rx: -0.14, // slightly lifted upward toward the sky (never drooping!)
          ry: a,
        })
      );
    }
    // Inner staggered ring (10 golden rays)
    for (let i = 0; i < 10; i++) {
      const a = (i / 10) * Math.PI * 2 + 0.22;
      const p = buildCurvedPetal({
        width: 0.12,
        length: 0.34,
        cupDepth: 0.024,
        arch: 0.045,
        tipRoundness: 0.36,
        baseTaper: 0.28,
        segsU: 2,
        segsV: 2,
      });
      petalParts.push(
        place(p, {
          tx: Math.sin(a) * 0.15,
          ty: h + 0.022,
          tz: Math.cos(a) * 0.15,
          rx: -0.34,
          ry: a,
        })
      );
    }
    const center = place(new THREE.SphereGeometry(0.19, 12, 8), { ty: h + 0.02, sy: 0.36 });
    species.sunflower = {
      id: 'sunflower',
      name: 'Giant Sunflower',
      latin: 'Helianthus annuus',
      zone: 'Sunlit Sunflower Field',
      petalStyle: 'sunflower',
      centerColor: 0x3b2210,
      stemColor: 0x4b7f36,
      // Real sunflowers face outward toward the sun (~66° tilt from vertical!)
      petals: tiltFlowerHead(mergeParts(petalParts), h, 1.15),
      center: tiltFlowerHead(center, h, 1.15),
      stem: buildStemAndLeaves(h, 0.036, 3, 1.38, 0.12),
      wind: 0.9,
      swatches: ['#ffbe0b', '#fb8500', '#ffd60a', '#f7b801'],
      description: 'Double-ring golden corona tilted toward the sun around a dark seed disc.',
    };
  }

  // 4. Meadow Daisy — 12 crisp rounded radial petals & sunny golden cushion dome
  {
    const h = 0.56;
    const petalParts = [];
    for (let i = 0; i < 12; i++) {
      const a = (i / 12) * Math.PI * 2;
      const p = buildCurvedPetal({
        width: 0.105,
        length: 0.28,
        cupDepth: 0.018,
        arch: 0.032,
        tipRoundness: 0.85,
        blunt: 0.7,
        baseTaper: 0.26,
        segsU: 2,
        segsV: 2,
      });
      petalParts.push(
        place(p, {
          tx: Math.sin(a) * 0.068,
          ty: h,
          tz: Math.cos(a) * 0.068,
          rx: -0.14 - (i % 2) * 0.05,
          ry: a,
        })
      );
    }
    const center = place(new THREE.SphereGeometry(0.088, 10, 7), { ty: h + 0.016, sy: 0.52 });
    species.daisy = {
      id: 'daisy',
      name: 'Meadow Daisy',
      latin: 'Bellis perennis',
      zone: 'Daisy & Peony Meadow',
      petalStyle: 'veined',
      centerColor: 0xf5b700,
      stemColor: 0x4f8c44,
      petals: tiltFlowerHead(mergeParts(petalParts), h, 0.48),
      center: tiltFlowerHead(center, h, 0.48),
      stem: buildStemAndLeaves(h, 0.018, 2, 0.82, 0.048),
      wind: 1.25,
      swatches: ['#ffffff', '#fff8f0', '#ffe8f0', '#fff3c4'],
      description: 'Twelve crisp rounded radial petals surrounding a bright golden pollen dome.',
    };
  }

  // 5. Sacred Lotus — serene 3-tier cupped water blossom resting flat on emerald lily pad
  {
    const petalParts = [];
    const tiers = [
      { count: 6, tilt: -0.96, len: 0.34, wid: 0.22, y: 0.075, r: 0.04 },
      { count: 8, tilt: -0.52, len: 0.44, wid: 0.26, y: 0.05, r: 0.055 },
      { count: 8, tilt: -0.16, len: 0.5, wid: 0.28, y: 0.03, r: 0.06 },
    ];
    tiers.forEach((tier, ti) => {
      for (let i = 0; i < tier.count; i++) {
        const a = (i / tier.count) * Math.PI * 2 + ti * 0.38;
        const p = buildCurvedPetal({
          width: tier.wid,
          length: tier.len,
          cupDepth: 0.06,
          arch: 0.055,
          tipRoundness: 0.45,
          baseTaper: 0.34,
          segsU: 2,
          segsV: 3,
        });
        petalParts.push(
          place(p, {
            tx: Math.sin(a) * tier.r,
            ty: tier.y,
            tz: Math.cos(a) * tier.r,
            rx: tier.tilt,
            ry: a,
          })
        );
      }
    });
    const center = place(new THREE.CylinderGeometry(0.11, 0.07, 0.09, 10), { ty: 0.1 });
    const pad = place(
      new THREE.CylinderGeometry(0.68, 0.68, 0.025, 16, 1, false, 0.25, Math.PI * 1.85),
      { ty: 0.012 }
    );
    species.lotus = {
      id: 'lotus',
      name: 'Sacred Lotus',
      latin: 'Nelumbo nucifera',
      zone: 'Lotus Reflection Lagoon',
      petalStyle: 'lotus',
      centerColor: 0xf0c929,
      stemColor: 0x3f7a4c,
      petals: mergeParts(petalParts), // Lotus naturally floats flat upward on water!
      center,
      stem: pad,
      wind: 0.15,
      swatches: ['#ff8fab', '#ffc2d1', '#ffffff', '#e0aaff', '#ff70a6'],
      description: 'Floating multi-tier lotus blossoms drifting serenely on emerald lily pads.',
    };
  }

  // 6. Sakura Blossom — authentic 5-petal heart-notched cherry blossom
  {
    const h = 0.68;
    const petalParts = [];
    for (let i = 0; i < 5; i++) {
      const a = (i / 5) * Math.PI * 2;
      const p = buildCurvedPetal({
        width: 0.25,
        length: 0.32,
        cupDepth: 0.04,
        arch: 0.04,
        tipRoundness: 0.96,
        baseTaper: 0.22,
        notch: 0.042,
        blunt: 0.95,
        // A middle column of vertices lets the notch show (16 triangles, was 18)
        segsU: 4,
        segsV: 2,
      });
      petalParts.push(place(p, { ty: h, rx: -0.3, ry: a }));
    }
    const center = place(new THREE.SphereGeometry(0.06, 8, 6), { ty: h + 0.032, sy: 0.62 });
    species.sakura = {
      id: 'sakura',
      name: 'Sakura Blossom',
      latin: 'Prunus serrulata',
      zone: 'Sakura Blossom Grove',
      petalStyle: 'sakura',
      centerColor: 0xd94873,
      stemColor: 0x5c7d47,
      petals: tiltFlowerHead(mergeParts(petalParts), h, 0.56),
      center: tiltFlowerHead(center, h, 0.56),
      stem: buildStemAndLeaves(h, 0.019, 2, 0.85, 0.048),
      wind: 1.15,
      swatches: ['#ffc8dd', '#ffafcc', '#fde2e4', '#ffffff', '#f9a8d4'],
      description: 'Heart-notched five-petal pastel blooms clustering beneath weeping cherry trees.',
    };
  }

  // 7. Oriental Poppy — wide silky overlapping saucer petals & dark velvety pod
  {
    const h = 0.66;
    const petalParts = [];
    for (let i = 0; i < 4; i++) {
      const a = (i / 4) * Math.PI * 2 + (i % 2) * 0.08;
      const p = buildCurvedPetal({
        width: 0.38,
        length: 0.34,
        cupDepth: 0.078,
        arch: 0.055,
        tipRoundness: 1.0,
        blunt: 1,
        baseTaper: 0.22,
        segsU: 3,
        segsV: 3,
      });
      petalParts.push(place(p, { ty: h + (i % 2) * 0.012, rx: -0.45, ry: a }));
    }
    const center = place(new THREE.SphereGeometry(0.082, 10, 7), { ty: h + 0.048, sy: 0.6 });
    species.poppy = {
      id: 'poppy',
      name: 'Oriental Poppy',
      latin: 'Papaver orientale',
      zone: 'Poppy & Marigold Wave',
      petalStyle: 'poppy',
      centerColor: 0x1a1416,
      stemColor: 0x4b783b,
      petals: tiltFlowerHead(mergeParts(petalParts), h, 0.45),
      center: tiltFlowerHead(center, h, 0.45),
      stem: buildStemAndLeaves(h, 0.02, 2, 0.92, 0.055),
      wind: 1.35,
      swatches: ['#e63946', '#ff4d2e', '#ff7b00', '#d62828', '#ff9f1c'],
      description: 'Broad papery scarlet saucer petals framing a velvety dark stamen crown.',
    };
  }

  // 8. French Lavender — authentic soft clustered floret whorls spiraling up a slender spike!
  {
    const h = 0.9;
    const petalParts = [];
    const tiers = 7;
    for (let w = 0; w < tiers; w++) {
      const y = h * 0.48 + w * 0.075;
      const s = 1 - w * 0.085;
      const budsInWhorl = w < 5 ? 5 : 4;
      for (let k = 0; k < budsInWhorl; k++) {
        const a = (k / budsInWhorl) * Math.PI * 2 + w * 0.68;
        const bud = new THREE.SphereGeometry(0.048 * s, 5, 3);
        petalParts.push(
          place(bud, {
            tx: Math.sin(a) * 0.046 * s,
            ty: y,
            tz: Math.cos(a) * 0.046 * s,
            sy: 1.32,
          })
        );
      }
    }
    const tipBud = place(new THREE.SphereGeometry(0.042, 5, 3), {
      ty: h * 0.48 + tiers * 0.075,
      sy: 1.65,
    });
    petalParts.push(tipBud);
    const center = place(new THREE.SphereGeometry(0.015, 5, 4), { ty: h * 0.48 });
    species.lavender = {
      id: 'lavender',
      name: 'French Lavender',
      latin: 'Lavandula angustifolia',
      zone: 'Lavender Terrace',
      petalStyle: 'veined',
      centerColor: 0x6a4c93,
      stemColor: 0x5c7f67,
      petals: mergeParts(petalParts),
      center,
      stem: buildStemAndLeaves(h * 0.56, 0.017, 2, 0.85, 0.02),
      wind: 1.3,
      swatches: ['#7b2cbf', '#9d4edd', '#8a5cf6', '#6c63ff', '#b592e6', '#5e60ce'],
      description: 'Soft violet-indigo floret buds spiraling up slender aromatic stems.',
    };
  }

  // 9. Starburst Dahlia — lush 3-tier rounded geometric starburst dome
  {
    const h = 0.76;
    const petalParts = [];
    const layers = [
      { count: 10, tilt: -0.18, len: 0.31, wid: 0.14, y: 0.0 },
      { count: 8, tilt: -0.52, len: 0.24, wid: 0.125, y: 0.045 },
      { count: 6, tilt: -0.92, len: 0.18, wid: 0.11, y: 0.085 },
    ];
    layers.forEach((l, li) => {
      for (let i = 0; i < l.count; i++) {
        const a = (i / l.count) * Math.PI * 2 + li * 0.34;
        const p = buildCurvedPetal({
          width: l.wid,
          length: l.len,
          cupDepth: 0.042,
          arch: 0.032,
          tipRoundness: 0.5,
          baseTaper: 0.35,
          segsU: 2,
          segsV: 2,
        });
        petalParts.push(place(p, { ty: h + l.y, rx: l.tilt, ry: a }));
      }
    });
    const center = place(new THREE.SphereGeometry(0.068, 8, 6), { ty: h + 0.095, sy: 0.75 });
    species.dahlia = {
      id: 'dahlia',
      name: 'Starburst Dahlia',
      latin: 'Dahlia pinnata',
      zone: 'Bluebell & Dahlia Garden',
      petalStyle: 'rose',
      centerColor: 0xf4a261,
      stemColor: 0x3b6f36,
      petals: tiltFlowerHead(mergeParts(petalParts), h, 0.52),
      center: tiltFlowerHead(center, h, 0.52),
      stem: buildStemAndLeaves(h, 0.024, 2, 1.0, 0.068),
      wind: 0.85,
      swatches: ['#ff006e', '#d90429', '#ff5d8f', '#c77dff', '#fb5607', '#ffbe0b'],
      description: 'Three concentric tiers of jewel-toned petals blooming into a lush sphere.',
    };
  }

  // 10. Royal Marigold — full ruffled golden-orange pom-pom rosette
  {
    const h = 0.52;
    const petalParts = [];
    const tiers = [
      { count: 8, tilt: -0.22, len: 0.27, wid: 0.19, y: 0.0 },
      { count: 6, tilt: -0.68, len: 0.22, wid: 0.165, y: 0.048 },
      { count: 5, tilt: -1.12, len: 0.16, wid: 0.14, y: 0.085 },
    ];
    tiers.forEach((tier, ti) => {
      for (let i = 0; i < tier.count; i++) {
        const a = (i / tier.count) * Math.PI * 2 + ti * 0.48;
        const p = buildCurvedPetal({
          width: tier.wid,
          length: tier.len,
          cupDepth: 0.062,
          arch: 0.045,
          tipRoundness: 0.96,
          blunt: 0.9,
          baseTaper: 0.32,
          segsU: 2,
          segsV: 2,
        });
        petalParts.push(place(p, { ty: h + tier.y, rx: tier.tilt, ry: a }));
      }
    });
    const center = place(new THREE.SphereGeometry(0.062, 8, 6), { ty: h + 0.09, sy: 0.8 });
    species.marigold = {
      id: 'marigold',
      name: 'Royal Marigold',
      latin: 'Tagetes erecta',
      zone: 'Poppy & Marigold Wave',
      petalStyle: 'sunflower',
      centerColor: 0xcc5803,
      stemColor: 0x3f7533,
      petals: tiltFlowerHead(mergeParts(petalParts), h, 0.38),
      center: tiltFlowerHead(center, h, 0.38),
      stem: buildStemAndLeaves(h, 0.02, 2, 0.9, 0.058),
      wind: 1.0,
      swatches: ['#ff9e00', '#ff6d00', '#ffb703', '#ff7b00', '#ffd000'],
      description: 'Festive ruffled saffron and tangerine pom-poms glowing warmly in sunlight.',
    };
  }

  // 11. Azure Iris — iconic upright standards & gracefully arched royal blue falls
  {
    const h = 0.66;
    const petalParts = [];
    for (let i = 0; i < 6; i++) {
      const a = (i / 6) * Math.PI * 2;
      const isStandard = i % 2 === 1;
      const p = buildCurvedPetal({
        width: isStandard ? 0.16 : 0.2,
        length: isStandard ? 0.29 : 0.32,
        cupDepth: isStandard ? 0.055 : 0.045,
        arch: isStandard ? 0.07 : 0.09,
        tipRoundness: 0.72,
        blunt: 0.75,
        baseTaper: 0.22,
        segsU: 2,
        segsV: 3,
      });
      petalParts.push(
        place(p, {
          ty: h,
          rx: isStandard ? -1.06 : -0.14,
          ry: a,
        })
      );
    }
    const center = place(new THREE.SphereGeometry(0.052, 8, 6), { ty: h + 0.055, sy: 0.9 });
    species.bluebell = {
      id: 'bluebell',
      name: 'Azure Iris',
      latin: 'Iris sibirica',
      zone: 'Bluebell & Dahlia Garden',
      petalStyle: 'veined',
      centerColor: 0xffd166,
      stemColor: 0x3d7a4f,
      petals: tiltFlowerHead(mergeParts(petalParts), h, 0.35),
      center: tiltFlowerHead(center, h, 0.35),
      stem: buildStemAndLeaves(h, 0.021, 2, 1.15, 0.055),
      wind: 1.1,
      swatches: ['#3a86ff', '#4895ef', '#4361ee', '#4cc9f0', '#5e60ce', '#72efdd'],
      description: 'Graceful upright inner standards and arched cobalt outer falls.',
    };
  }

  // 12. Silk Peony — lush rounded multi-tier romantic blossom
  {
    const h = 0.74;
    const petalParts = [];
    const tiers = [
      { count: 6, tilt: -0.32, len: 0.36, wid: 0.32, y: 0.0 },
      { count: 5, tilt: -0.78, len: 0.28, wid: 0.27, y: 0.05 },
      { count: 4, tilt: -1.16, len: 0.2, wid: 0.21, y: 0.088 },
    ];
    tiers.forEach((tier, ti) => {
      for (let i = 0; i < tier.count; i++) {
        const a = (i / tier.count) * Math.PI * 2 + ti * 0.56;
        const p = buildCurvedPetal({
          width: tier.wid,
          length: tier.len,
          cupDepth: 0.06,
          arch: 0.05,
          tipRoundness: 0.95,
          blunt: 1,
          baseTaper: 0.28,
          notch: 0.03,
          segsU: 3,
          segsV: 2,
        });
        petalParts.push(place(p, { ty: h + tier.y, rx: tier.tilt, ry: a }));
      }
    });
    const center = place(new THREE.SphereGeometry(0.068, 8, 6), { ty: h + 0.095, sy: 0.75 });
    species.peony = {
      id: 'peony',
      name: 'Silk Peony',
      latin: 'Paeonia lactiflora',
      zone: 'Daisy & Peony Meadow',
      petalStyle: 'rose',
      centerColor: 0xffd166,
      stemColor: 0x3b7236,
      petals: tiltFlowerHead(mergeParts(petalParts), h, 0.4),
      center: tiltFlowerHead(center, h, 0.4),
      stem: buildStemAndLeaves(h, 0.024, 3, 1.0, 0.072),
      wind: 0.9,
      swatches: ['#ff5c8a', '#ff85a1', '#fbb1bd', '#f9bec7', '#ffffff', '#e05780'],
      description: 'Velvety three-tier overlapping blossoms adding soft romantic fullness.',
    };
  }

  return species;
}
