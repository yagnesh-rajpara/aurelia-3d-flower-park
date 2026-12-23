// Deterministic seeded PRNG so the grand park layout is rich, balanced, and reproducible
function mulberry32(seed) {
  let a = seed >>> 0;
  return () => {
    a |= 0;
    a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

export const PARK_METRICS = {
  plazaRadius: 11.5,
  innerRingStart: 23.8,
  innerRingEnd: 27.6,
  outerRingStart: 54.0,
  outerRingEnd: 57.6,
  grandAvenueHalfWidth: 2.35,
  diagPathHalfWidth: 1.4,
  outerParkRadius: 76.0,
};

// Lagoon crescent definitions (center angles in radians around origin)
export const LAGOON_ARCS = [
  { angleCenter: Math.PI * 0.25, halfAngle: 0.34, rInner: 60.0, rOuter: 71.0 },
  { angleCenter: Math.PI * 0.75, halfAngle: 0.34, rInner: 60.0, rOuter: 71.0 },
];

export function isInsideLagoon(x, z, padding = 0) {
  const r = Math.hypot(x, z);
  const a = Math.atan2(z, x);
  for (const arc of LAGOON_ARCS) {
    let diff = Math.abs(a - arc.angleCenter);
    if (diff > Math.PI) diff = Math.PI * 2 - diff;
    if (
      r >= arc.rInner - padding &&
      r <= arc.rOuter + padding &&
      diff <= arc.halfAngle + padding / Math.max(20, r)
    ) {
      return true;
    }
  }
  return false;
}

export function isOnStonePath(x, z, extraPad = 0) {
  const r = Math.hypot(x, z);
  if (r < PARK_METRICS.plazaRadius + extraPad) return true;
  if (r > PARK_METRICS.innerRingStart - extraPad && r < PARK_METRICS.innerRingEnd + extraPad) return true;
  if (r > PARK_METRICS.outerRingStart - extraPad && r < PARK_METRICS.outerRingEnd + extraPad) return true;

  // 4 cardinal grand avenues (N, S, E, W)
  if (
    r < PARK_METRICS.outerParkRadius &&
    (Math.abs(x) < PARK_METRICS.grandAvenueHalfWidth + extraPad ||
      Math.abs(z) < PARK_METRICS.grandAvenueHalfWidth + extraPad)
  ) {
    return true;
  }

  // 4 slender diagonal garden paths dividing the 8 wedges cleanly
  const diag1 = Math.abs(x - z) / Math.SQRT2;
  const diag2 = Math.abs(x + z) / Math.SQRT2;
  if (
    r > PARK_METRICS.innerRingEnd &&
    r < PARK_METRICS.outerRingStart &&
    (diag1 < PARK_METRICS.diagPathHalfWidth + extraPad || diag2 < PARK_METRICS.diagPathHalfWidth + extraPad)
  ) {
    return true;
  }

  return false;
}

/**
 * Generates placement data for 23,600+ individual 3D flowers organized into
 * stunning aerial parterres, rainbow tulip ribbons, rose rings, sunflower seas,
 * lavender rows, sakura drifts, lotus lagoons, and wildflower outer meadows.
 */
export function generateParkFlowers() {
  const rand = mulberry32(23042026);
  const buckets = {
    tulip: [],
    rose: [],
    sunflower: [],
    daisy: [],
    lotus: [],
    sakura: [],
    poppy: [],
    lavender: [],
    dahlia: [],
    marigold: [],
    bluebell: [],
    peony: [],
  };

  const pushFlower = (speciesId, x, y, z, scale, colorHex, jitterRot = true) => {
    const ry = jitterRot ? rand() * Math.PI * 2 : 0;
    const lean = speciesId === 'lotus' ? 0.04 : 0.22;
    const rx = (rand() - 0.5) * lean;
    const rz = (rand() - 0.5) * lean;
    buckets[speciesId].push({ x, y, z, scale, ry, rx, rz, color: colorHex });
  };

  // 1. INNER ROYAL ROSE & PEONY PARTERRE RING (r: 13.0 -> 22.8)
  // 4 symmetrical velvet rose quadrants visible right around the central fountain!
  const roseBands = ['#b80c1e', '#e63946', '#ff8fab', '#ffd6e0', '#fff0f3', '#d62828'];
  for (let i = 0; i < 3800; i++) {
    const a = rand() * Math.PI * 2;
    const r = 13.1 + Math.pow(rand(), 0.92) * 9.8;
    const x = Math.cos(a) * r;
    const z = Math.sin(a) * r;
    if (isOnStonePath(x, z, 0.55)) continue;

    // Concentric scalloped color rings inside each quadrant
    const wave = Math.sin(a * 8) * 0.9;
    const bandIdx = Math.floor(((r - 13.0 + wave) / 10.0) * roseBands.length);
    const clampedIdx = Math.max(0, Math.min(roseBands.length - 1, bandIdx));
    const isPeonyEdge = r > 21.4 || r < 14.1;
    if (isPeonyEdge && rand() < 0.45) {
      pushFlower('peony', x, 0, z, 0.78 + rand() * 0.34, roseBands[clampedIdx]);
    } else {
      pushFlower('rose', x, 0, z, 0.8 + rand() * 0.4, roseBands[clampedIdx]);
    }
  }

  // 2. EIGHT GRAND RADIAL BOTANICAL WEDGES (r: 28.4 -> 53.2)
  // Wedge index 0..7 covers angles [i*PI/4 .. (i+1)*PI/4]
  const wedges = [
    { name: 'Tulip Ribbon Valley', type: 'tulipRibbon' },       // 0: E-SE
    { name: 'Lavender Terrace', type: 'lavender' },             // 1: SE-S
    { name: 'Sunlit Sunflower Field', type: 'sunflower' },      // 2: S-SW
    { name: 'Poppy & Marigold Wave', type: 'poppyMarigold' },   // 3: SW-W
    { name: 'Sakura Blossom Grove', type: 'sakura' },           // 4: W-NW
    { name: 'Bluebell & Dahlia Garden', type: 'blueDahlia' },   // 5: NW-N
    { name: 'Daisy & Peony Meadow', type: 'daisyPeony' },       // 6: N-NE
    { name: 'Royal Tulip Tapestry', type: 'tulipRoyal' },       // 7: NE-E
  ];

  const tulipPalette = ['#e63946', '#ff5400', '#ffb703', '#ff85a1', '#b5179e', '#f8edeb', '#ff006e'];
  const royalTulipPalette = ['#d00000', '#ff6b6b', '#ffd166', '#ff99c8', '#7209b7', '#ffffff'];
  const lavenderPalette = ['#7b2cbf', '#9d4edd', '#8a5cf6', '#6c63ff', '#b592e6', '#5e60ce'];
  const sunflowerPalette = ['#ffbe0b', '#fb8500', '#ffd60a', '#f7b801', '#ffc300'];
  const poppyPalette = ['#e63946', '#ff3b1f', '#ff6d00', '#d62828', '#ff8c00'];
  const marigoldPalette = ['#ff9e00', '#ff6d00', '#ffb703', '#ffd000', '#f77f00'];
  const sakuraPalette = ['#ffc8dd', '#ffafcc', '#fde2e4', '#ffffff', '#f9a8d4', '#ffcad4'];
  const bluePalette = ['#3a86ff', '#4895ef', '#4361ee', '#4cc9f0', '#5e60ce'];
  const dahliaPalette = ['#ff006e', '#d90429', '#ff5d8f', '#c77dff', '#fb5607', '#ffbe0b'];
  const daisyPalette = ['#ffffff', '#fff8f0', '#ffeef2', '#fff3c4'];
  const peonyPalette = ['#ff5c8a', '#ff85a1', '#fbb1bd', '#ffd6e0', '#ffffff', '#e05780'];

  wedges.forEach((wedge, wi) => {
    const aMin = wi * (Math.PI / 4) + 0.055;
    const aMax = (wi + 1) * (Math.PI / 4) - 0.055;
    const targetCount = wedge.type === 'sunflower' ? 1650 : 2100;

    let placed = 0;
    let attempts = 0;
    while (placed < targetCount && attempts < targetCount * 4) {
      attempts++;
      const u = rand();
      const v = rand();
      const a = aMin + u * (aMax - aMin);
      // Area-uniform radius sampling across wedge
      const rMin = 28.4;
      const rMax = 53.2;
      const r = Math.sqrt(v * (rMax * rMax - rMin * rMin) + rMin * rMin);
      const x = Math.cos(a) * r;
      const z = Math.sin(a) * r;
      if (isOnStonePath(x, z, 0.55)) continue;

      const tRad = (r - rMin) / (rMax - rMin); // 0..1 radial
      const tAng = u; // 0..1 across wedge

      switch (wedge.type) {
        case 'tulipRibbon': {
          // Iconic rainbow ribbons radiating smoothly from above
          const ribbon = Math.floor((tAng + Math.sin(tRad * Math.PI * 2) * 0.14 + 0.2) * tulipPalette.length);
          const color = tulipPalette[((ribbon % tulipPalette.length) + tulipPalette.length) % tulipPalette.length];
          pushFlower('tulip', x, 0, z, 0.92 + rand() * 0.42, color);
          break;
        }
        case 'tulipRoyal': {
          // Concentric wave bands of royal tulips
          const ribbon = Math.floor((tRad * 1.45 + Math.cos(tAng * Math.PI * 3) * 0.11 + 0.3) * royalTulipPalette.length);
          const color = royalTulipPalette[((ribbon % royalTulipPalette.length) + royalTulipPalette.length) % royalTulipPalette.length];
          pushFlower('tulip', x, 0, z, 0.95 + rand() * 0.42, color);
          break;
        }
        case 'lavender': {
          // Crisp terraced rows of fragrant lavender
          const rowPhase = Math.sin(tRad * Math.PI * 10);
          if (Math.abs(rowPhase) < 0.12 && rand() < 0.6) continue;
          const c = lavenderPalette[Math.floor((tRad * 0.6 + rand() * 0.4) * lavenderPalette.length) % lavenderPalette.length];
          pushFlower('lavender', x, 0, z, 0.85 + rand() * 0.45, c);
          break;
        }
        case 'sunflower': {
          const c = sunflowerPalette[(rand() * sunflowerPalette.length) | 0];
          // Slightly face toward the sun direction (east-south)
          pushFlower('sunflower', x, 0, z, 0.86 + rand() * 0.48, c, false);
          buckets.sunflower[buckets.sunflower.length - 1].ry = 0.8 + (rand() - 0.5) * 0.8;
          break;
        }
        case 'poppyMarigold': {
          // Swirled sunset waves alternating scarlet poppies and saffron marigolds
          const wave = Math.sin(tRad * 9.0 + tAng * 6.0);
          if (wave > -0.1) {
            const c = poppyPalette[(rand() * poppyPalette.length) | 0];
            pushFlower('poppy', x, 0, z, 0.88 + rand() * 0.42, c);
          } else {
            const c = marigoldPalette[(rand() * marigoldPalette.length) | 0];
            pushFlower('marigold', x, 0, z, 0.9 + rand() * 0.42, c);
          }
          break;
        }
        case 'sakura': {
          // Soft pastel blossom carpets with white inner drift
          const c = sakuraPalette[(rand() * sakuraPalette.length) | 0];
          const sp = rand() < 0.72 ? 'sakura' : 'peony';
          pushFlower(sp, x, 0, z, 0.82 + rand() * 0.44, c);
          break;
        }
        case 'blueDahlia': {
          const swirl = Math.sin(tRad * 7.5 - tAng * 5.0);
          if (swirl > 0) {
            const c = bluePalette[(rand() * bluePalette.length) | 0];
            pushFlower('bluebell', x, 0, z, 0.88 + rand() * 0.42, c);
          } else {
            const c = dahliaPalette[(rand() * dahliaPalette.length) | 0];
            pushFlower('dahlia', x, 0, z, 0.85 + rand() * 0.42, c);
          }
          break;
        }
        case 'daisyPeony': {
          if (tRad < 0.45 && rand() < 0.65) {
            const c = peonyPalette[(rand() * peonyPalette.length) | 0];
            pushFlower('peony', x, 0, z, 0.88 + rand() * 0.38, c);
          } else {
            const c = daisyPalette[(rand() * daisyPalette.length) | 0];
            pushFlower('daisy', x, 0, z, 0.86 + rand() * 0.45, c);
          }
          break;
        }
      }
      placed++;
    }
  });

  // 3. FLOATING SACRED LOTUS LAGOONS (inside the two crescent reflection ponds!)
  const lotusPalette = ['#ff8fab', '#ffc2d1', '#ffffff', '#e0aaff', '#ff70a6', '#ffe5ec'];
  LAGOON_ARCS.forEach((arc) => {
    for (let i = 0; i < 240; i++) {
      const a = arc.angleCenter + (rand() - 0.5) * 2 * (arc.halfAngle - 0.03);
      const r = arc.rInner + 1.4 + rand() * (arc.rOuter - arc.rInner - 2.8);
      const x = Math.cos(a) * r;
      const z = Math.sin(a) * r;
      const c = lotusPalette[(rand() * lotusPalette.length) | 0];
      pushFlower('lotus', x, 0.04, z, 0.72 + rand() * 0.48, c);
    }
  });

  // 4. OUTER WILDFLOWER MEADOW RING (r: 58.6 -> 75.0)
  // Lush organic botanical sweeps framing the park perimeter so 23,600+ flowers fill the horizon
  const outerSpecies = [
    { id: 'daisy', palette: daisyPalette, w: 0.22 },
    { id: 'tulip', palette: tulipPalette, w: 0.14 },
    { id: 'poppy', palette: poppyPalette, w: 0.12 },
    { id: 'marigold', palette: marigoldPalette, w: 0.12 },
    { id: 'lavender', palette: lavenderPalette, w: 0.12 },
    { id: 'bluebell', palette: bluePalette, w: 0.1 },
    { id: 'sakura', palette: sakuraPalette, w: 0.1 },
    { id: 'dahlia', palette: dahliaPalette, w: 0.08 },
  ];

  let outerPlaced = 0;
  let outerTries = 0;
  while (outerPlaced < 4600 && outerTries < 18000) {
    outerTries++;
    const a = rand() * Math.PI * 2;
    const r = Math.sqrt(rand() * (75.0 * 75.0 - 58.6 * 58.6) + 58.6 * 58.6);
    const x = Math.cos(a) * r;
    const z = Math.sin(a) * r;
    if (isOnStonePath(x, z, 0.65) || isInsideLagoon(x, z, 1.35)) continue;

    // Clumped organic drift selector via smooth angular/radial noise
    const drift = (Math.sin(x * 0.13) + Math.cos(z * 0.11) + Math.sin((x + z) * 0.09) + 3) / 6;
    const idx = Math.floor(drift * outerSpecies.length * 0.999);
    const entry = outerSpecies[Math.max(0, Math.min(outerSpecies.length - 1, idx))];
    const color = entry.palette[(rand() * entry.palette.length) | 0];
    pushFlower(entry.id, x, 0, z, 0.8 + rand() * 0.5, color);
    outerPlaced++;
  }

  // 5. Compute exact counts per species and total flower count
  const counts = {};
  let totalCount = 0;
  for (const [key, list] of Object.entries(buckets)) {
    counts[key] = list.length;
    totalCount += list.length;
  }

  return { buckets, counts, totalCount };
}

/**
 * Curated camera presets for aerial overview, cinematic dive, and park exploration.
 */
export const CAMERA_PRESETS = [
  {
    id: 'aerial',
    label: 'Top View',
    pos: [0, 128, 12],
    target: [0, 0, 0],
    mode: 'orbit',
    description: 'Bird’s-eye aerial view showcasing all 24,423 flowers in radial botanical symmetry.',
  },
  {
    id: 'plaza',
    label: 'Fountain Plaza',
    pos: [16, 4.2, 16],
    target: [0, 2.2, 0],
    mode: 'orbit',
    description: 'At the sculpted 3-tier marble fountain surrounded by shimmering pools and brass spouts.',
  },
  {
    id: 'rose',
    label: 'Royal Rose Ring',
    pos: [19.5, 3.0, 11.5],
    target: [12.5, 0.8, 7.5],
    mode: 'orbit',
    description: 'Layered velvet Royal Garden Roses framed by manicured emerald boxwood hedges.',
  },
  {
    id: 'archway',
    label: 'Floral Archway',
    pos: [0, 3.2, 34.5],
    target: [0, 2.5, 18],
    mode: 'orbit',
    description: 'Grand avenue view looking through the climbing-rose archway straight to the fountain.',
  },
  {
    id: 'tulip',
    label: 'Tulip Valley',
    pos: [42, 2.6, 8],
    target: [28, 0.8, 18],
    mode: 'orbit',
    description: 'Skimming low over sweeping rainbow ribbons of Dutch Tulips in peak bloom.',
  },
  {
    id: 'lavender',
    label: 'Lavender Rows',
    pos: [16, 3.0, 48],
    target: [14, 0.8, 34],
    mode: 'orbit',
    description: 'Terraced rows of fragrant violet-indigo French Lavender.',
  },
  {
    id: 'sunflower',
    label: 'Sunflower Sea',
    pos: [-16, 3.1, 48],
    target: [-10, 1.4, 34],
    mode: 'orbit',
    description: 'Golden hour light washing through towering textured Giant Sunflowers.',
  },
  {
    id: 'poppy',
    label: 'Poppy & Marigold',
    pos: [-48, 3.1, 18],
    target: [-35, 0.8, 13],
    mode: 'orbit',
    description: 'Fiery waves of Oriental Poppies and ruffled saffron Royal Marigolds.',
  },
  {
    id: 'sakura',
    label: 'Sakura Grove',
    pos: [-44, 4.2, -16],
    target: [-32, 1.8, -10],
    mode: 'orbit',
    description: 'Pastel cherry blossom petals floating under weeping sakura trees.',
  },
  {
    id: 'bluebell',
    label: 'Bluebell & Dahlia',
    pos: [-22, 3.2, -46],
    target: [-14, 0.8, -32],
    mode: 'orbit',
    description: 'Cool cobalt Azure Irises swirling with vibrant Starburst Dahlias.',
  },
  {
    id: 'daisy',
    label: 'Daisy & Peony',
    pos: [22, 3.0, -46],
    target: [14, 0.8, -32],
    mode: 'orbit',
    description: 'Bright Meadow Daisies blending into soft romantic drifts of Silk Peonies.',
  },
  {
    id: 'royaltulip',
    label: 'Royal Tulip',
    pos: [48, 3.1, -18],
    target: [34, 0.8, -13],
    mode: 'orbit',
    description: 'Concentric wave bands of crimson, gold, blush, and ivory Dutch Tulips.',
  },
  {
    id: 'lotus',
    label: 'Lotus Lagoon',
    pos: [52, 4.5, 48],
    target: [46, 0.4, 46],
    mode: 'orbit',
    description: 'Serene crescent reflection pond dotted with floating Sacred Lotus flowers.',
  },
  {
    id: 'bridge',
    label: 'Lagoon Bridge',
    pos: [-58, 5.2, 54],
    target: [-46, 1.8, 46],
    mode: 'orbit',
    description: 'Sculpted wooden arched footbridge gracefully spanning the western lotus lagoon.',
  },
  {
    id: 'meadow',
    label: 'Wildflower Rim',
    pos: [0, 7.5, -72],
    target: [0, 1.2, -32],
    mode: 'orbit',
    description: 'Wide panoramic view over the outer wildflower meadow, trees, and rolling hills.',
  },
  {
    id: 'macro',
    label: 'Flower Macro',
    pos: [14.8, 1.35, 9.2],
    target: [13.2, 0.72, 7.6],
    mode: 'orbit',
    description: 'Close-up botanical view revealing 512px petal veining, bump texture, and stems.',
  },
];

/**
 * Zone lookup so clicking a flower species flies smoothly to its showcase bed.
 */
export const SPECIES_VIEWPOINTS = {
  tulip: { pos: [41, 2.9, 8.5], target: [31, 0.8, 16] },
  rose: { pos: [17, 2.5, 11.5], target: [13, 0.7, 7.2] },
  sunflower: { pos: [-16, 3.2, 48], target: [-10, 1.3, 34] },
  daisy: { pos: [12, 2.6, -46], target: [16, 0.7, -34] },
  lotus: { pos: [52, 4.2, 48], target: [46, 0.3, 46] },
  sakura: { pos: [-43, 3.8, -16], target: [-31, 1.2, -10] },
  poppy: { pos: [-45, 2.7, 17], target: [-35, 0.8, 12] },
  lavender: { pos: [17, 2.9, 47], target: [14, 0.8, 33] },
  dahlia: { pos: [-17, 2.7, -45], target: [-13, 0.8, -32] },
  marigold: { pos: [-42, 2.5, 21], target: [-33, 0.7, 14] },
  bluebell: { pos: [-21, 2.8, -42], target: [-14, 0.8, -30] },
  peony: { pos: [19, 2.3, -38], target: [12, 0.7, -29] },
};
