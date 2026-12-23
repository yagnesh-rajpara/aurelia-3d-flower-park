import * as THREE from 'three';

function createCanvas(size = 512) {
  const canvas = document.createElement('canvas');
  canvas.width = size;
  canvas.height = size;
  return { canvas, ctx: canvas.getContext('2d') };
}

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

function configureTexture(canvas, { repeatX = 1, repeatY = 1, color = true, clamp = false, mipmaps = true } = {}) {
  const tex = new THREE.CanvasTexture(canvas);
  tex.anisotropy = 8;
  tex.generateMipmaps = mipmaps;
  if (color) {
    tex.colorSpace = THREE.SRGBColorSpace;
  }
  if (clamp) {
    tex.wrapS = THREE.ClampToEdgeWrapping;
    tex.wrapT = THREE.ClampToEdgeWrapping;
  } else {
    tex.wrapS = THREE.RepeatWrapping;
    tex.wrapT = THREE.RepeatWrapping;
    tex.repeat.set(repeatX, repeatY);
  }
  tex.needsUpdate = true;
  return tex;
}

/**
 * Converts a grayscale height canvas into a crisp tangent-space RGB normal map
 * using a 3x3 Sobel filter. Wraps seamlessly when clamp is false.
 */
function heightCanvasToNormalTexture(
  heightCanvas,
  { strength = 2.4, repeatX = 1, repeatY = 1, clamp = false, mipmaps = true } = {}
) {
  const w = heightCanvas.width;
  const h = heightCanvas.height;
  const hCtx = heightCanvas.getContext('2d');
  const src = hCtx.getImageData(0, 0, w, h).data;

  const { canvas: nCanvas, ctx: nCtx } = createCanvas(w);
  if (nCanvas.height !== h) nCanvas.height = h;
  const dstImg = nCtx.createImageData(w, h);
  const dst = dstImg.data;

  const sample = (x, y) => {
    const sx = clamp ? Math.max(0, Math.min(w - 1, x)) : ((x % w) + w) % w;
    const sy = clamp ? Math.max(0, Math.min(h - 1, y)) : ((y % h) + h) % h;
    return src[(sy * w + sx) * 4] / 255;
  };

  for (let y = 0; y < h; y++) {
    for (let x = 0; x < w; x++) {
      const tl = sample(x - 1, y - 1);
      const t = sample(x, y - 1);
      const tr = sample(x + 1, y - 1);
      const l = sample(x - 1, y);
      const r = sample(x + 1, y);
      const bl = sample(x - 1, y + 1);
      const b = sample(x, y + 1);
      const br = sample(x + 1, y + 1);

      // Sobel partial derivatives
      const dX = (tr + 2 * r + br) - (tl + 2 * l + bl);
      const dY = (bl + 2 * b + br) - (tl + 2 * t + tr);

      let nx = -dX * strength;
      let ny = -dY * strength;
      let nz = 1.0;
      const invLen = 1.0 / Math.hypot(nx, ny, nz);
      nx *= invLen;
      ny *= invLen;
      nz *= invLen;

      const idx = (y * w + x) * 4;
      dst[idx] = Math.round((nx * 0.5 + 0.5) * 255);
      dst[idx + 1] = Math.round((ny * 0.5 + 0.5) * 255);
      dst[idx + 2] = Math.round((nz * 0.5 + 0.5) * 255);
      dst[idx + 3] = 255;
    }
  }

  nCtx.putImageData(dstImg, 0, 0);
  const tex = configureTexture(nCanvas, { repeatX, repeatY, color: false, clamp, mipmaps });
  tex.colorSpace = THREE.NoColorSpace;
  return tex;
}

/**
 * High-detail 512x512 botanical petal texture with luminous base-to-tip shading,
 * fine radial capillary veining, subtle inner nectar blush, and silky edge sheen.
 */
export function createPetalTexture(style = 'veined') {
  const size = 512;
  const { canvas, ctx } = createCanvas(size);
  const rand = mulberry32(style.length * 1013 + style.charCodeAt(0) * 73);

  ctx.clearRect(0, 0, size, size);

  const grad = ctx.createLinearGradient(0, size, 0, 0);
  if (style === 'tulip') {
    grad.addColorStop(0.0, '#7c7560');
    grad.addColorStop(0.14, '#cfc8b8');
    grad.addColorStop(0.45, '#f6f3ed');
    grad.addColorStop(0.84, '#ffffff');
    grad.addColorStop(1.0, '#f4ede9');
  } else if (style === 'rose') {
    grad.addColorStop(0.0, '#7b686a');
    grad.addColorStop(0.2, '#c8b4b6');
    grad.addColorStop(0.55, '#f2e8ea');
    grad.addColorStop(0.9, '#ffffff');
    grad.addColorStop(1.0, '#fdf6f7');
  } else if (style === 'poppy') {
    grad.addColorStop(0.0, '#140e10');
    grad.addColorStop(0.16, '#26181a');
    grad.addColorStop(0.24, '#dfd3ce');
    grad.addColorStop(0.65, '#faf6f4');
    grad.addColorStop(1.0, '#ffffff');
  } else if (style === 'sakura') {
    grad.addColorStop(0.0, '#c08e9a');
    grad.addColorStop(0.22, '#ecd2d9');
    grad.addColorStop(0.62, '#fdf5f7');
    grad.addColorStop(1.0, '#ffffff');
  } else if (style === 'lotus') {
    grad.addColorStop(0.0, '#d2bf88');
    grad.addColorStop(0.18, '#e8dfd0');
    grad.addColorStop(0.58, '#fbf7f3');
    grad.addColorStop(1.0, '#ffffff');
  } else if (style === 'sunflower') {
    grad.addColorStop(0.0, '#8d5308');
    grad.addColorStop(0.18, '#d49518');
    grad.addColorStop(0.55, '#f8dc6a');
    grad.addColorStop(0.9, '#fff1a8');
    grad.addColorStop(1.0, '#fff7cf');
  } else {
    grad.addColorStop(0.0, '#a6a192');
    grad.addColorStop(0.18, '#e2dfd8');
    grad.addColorStop(0.62, '#f9f8f6');
    grad.addColorStop(1.0, '#ffffff');
  }

  ctx.fillStyle = grad;
  ctx.fillRect(0, 0, size, size);

  // Inner soft nectar highlight flare
  const flare = ctx.createRadialGradient(size * 0.5, size * 0.92, 8, size * 0.5, size * 0.85, size * 0.42);
  if (style === 'poppy') {
    flare.addColorStop(0, 'rgba(18, 10, 12, 0.72)');
    flare.addColorStop(1, 'rgba(18, 10, 12, 0)');
  } else if (style === 'sunflower') {
    flare.addColorStop(0, 'rgba(120, 62, 6, 0.42)');
    flare.addColorStop(1, 'rgba(255, 220, 100, 0)');
  } else {
    flare.addColorStop(0, 'rgba(255, 244, 210, 0.36)');
    flare.addColorStop(1, 'rgba(255, 255, 255, 0)');
  }
  ctx.fillStyle = flare;
  ctx.fillRect(0, 0, size, size);

  // Primary + secondary radial botanical capillary veins
  const veinCount = style === 'rose' || style === 'poppy' ? 42 : 28;
  for (let i = 0; i < veinCount; i++) {
    const t = (i / (veinCount - 1)) * 2 - 1;
    const isMajor = i % 3 === 0;
    ctx.beginPath();
    ctx.moveTo(size * 0.5 + t * size * 0.08, size);
    const cpX = size * 0.5 + t * size * (0.3 + rand() * 0.08);
    const cpY = size * 0.52;
    const endX = size * 0.5 + t * size * 0.58;
    const endY = size * (0.02 + Math.abs(t) * 0.14);
    ctx.quadraticCurveTo(cpX, cpY, endX, endY);
    ctx.strokeStyle =
      style === 'sunflower'
        ? `rgba(130, 72, 6, ${isMajor ? 0.22 : 0.1})`
        : `rgba(98, 84, 88, ${isMajor ? 0.15 : 0.065})`;
    ctx.lineWidth = isMajor ? 2.1 : 1.0;
    ctx.stroke();
  }

  // Velvety microscopic shimmer specks
  for (let i = 0; i < 1200; i++) {
    const x = rand() * size;
    const y = rand() * size;
    const alpha = 0.025 + rand() * 0.05;
    ctx.fillStyle = rand() > 0.45 ? `rgba(255,255,255,${alpha})` : `rgba(88,72,68,${alpha * 0.7})`;
    ctx.fillRect(x, y, 2, 2);
  }

  return configureTexture(canvas, { color: true, clamp: true });
}

/**
 * Crisp 512x512 petal bump map with organic ridged veining.
 */
export function createPetalBumpTexture() {
  const size = 512;
  const { canvas, ctx } = createCanvas(size);
  ctx.fillStyle = '#808080';
  ctx.fillRect(0, 0, size, size);

  for (let i = 0; i < 36; i++) {
    const t = (i / 35) * 2 - 1;
    ctx.beginPath();
    ctx.moveTo(size * 0.5 + t * size * 0.08, size);
    ctx.quadraticCurveTo(
      size * 0.5 + t * size * 0.34,
      size * 0.5,
      size * 0.5 + t * size * 0.56,
      0
    );
    ctx.strokeStyle = i % 2 === 0 ? '#b2b2b2' : '#565656';
    ctx.lineWidth = i % 3 === 0 ? 4.2 : 2.2;
    ctx.stroke();
  }
  return configureTexture(canvas, { color: false, clamp: true });
}

/**
 * Crisp 512x512 tangent-space normal map for botanical flower petals with
 * primary + secondary radial capillary ridges, central midrib, and velvety micro-grain.
 */
export function createPetalNormalTexture() {
  const size = 512;
  const { canvas, ctx } = createCanvas(size);
  const rand = mulberry32(8844);

  // Neutral mid-height base
  ctx.fillStyle = '#808080';
  ctx.fillRect(0, 0, size, size);

  // Gentle longitudinal pillowing across the petal blade
  const baseGrad = ctx.createLinearGradient(0, 0, size, 0);
  baseGrad.addColorStop(0.0, '#6c6c6c');
  baseGrad.addColorStop(0.25, '#8a8a8a');
  baseGrad.addColorStop(0.5, '#767676');
  baseGrad.addColorStop(0.75, '#8a8a8a');
  baseGrad.addColorStop(1.0, '#6c6c6c');
  ctx.fillStyle = baseGrad;
  ctx.globalAlpha = 0.45;
  ctx.fillRect(0, 0, size, size);
  ctx.globalAlpha = 1;

  // Primary & secondary radial botanical veins
  ctx.lineCap = 'round';
  const veinCount = 42;
  for (let i = 0; i < veinCount; i++) {
    const t = (i / (veinCount - 1)) * 2 - 1;
    const isMajor = i % 3 === 0;
    const cpX = size * 0.5 + t * size * (0.31 + (rand() - 0.5) * 0.04);
    const cpY = size * 0.52;
    const endX = size * 0.5 + t * size * 0.57;
    const endY = size * (0.01 + Math.abs(t) * 0.12);

    // Recessed flanking trough for crisp normal slope
    ctx.beginPath();
    ctx.moveTo(size * 0.5 + t * size * 0.075, size);
    ctx.quadraticCurveTo(cpX, cpY, endX, endY);
    ctx.strokeStyle = isMajor ? '#4a4a4a' : '#646464';
    ctx.lineWidth = isMajor ? 8.5 : 4.2;
    ctx.stroke();

    // Raised vein crest
    ctx.beginPath();
    ctx.moveTo(size * 0.5 + t * size * 0.075, size);
    ctx.quadraticCurveTo(cpX, cpY, endX, endY);
    ctx.strokeStyle = isMajor ? '#e6e6e6' : '#bcbcbc';
    ctx.lineWidth = isMajor ? 3.8 : 2.0;
    ctx.stroke();
  }

  // Fine velvety epidermal cell micro-grain
  for (let i = 0; i < 4200; i++) {
    const x = rand() * size;
    const y = rand() * size;
    const v = (112 + rand() * 32) | 0;
    ctx.fillStyle = `rgb(${v},${v},${v})`;
    ctx.fillRect(x, y, 2, 2);
  }

  return heightCanvasToNormalTexture(canvas, {
    strength: 2.8,
    clamp: true,
    mipmaps: true,
  });
}

/**
 * High-detail manicured botanical lawn with mowed stripes, clover, and moss depth.
 */
export function createGrassTextures() {
  const size = 512;
  const { canvas, ctx } = createCanvas(size);
  const { canvas: bumpCanvas, ctx: bCtx } = createCanvas(size);
  const { canvas: roughCanvas, ctx: rCtx } = createCanvas(size);
  const rand = mulberry32(42069);

  ctx.fillStyle = '#4c7935';
  ctx.fillRect(0, 0, size, size);
  bCtx.fillStyle = '#787878';
  bCtx.fillRect(0, 0, size, size);
  // Velvety matte lawn base (~0.91 roughness)
  rCtx.fillStyle = '#e8e8e8';
  rCtx.fillRect(0, 0, size, size);

  // Subtle manicured park lawn stripes
  for (let s = 0; s < 4; s++) {
    ctx.fillStyle = s % 2 === 0 ? 'rgba(116, 162, 68, 0.14)' : 'rgba(54, 92, 34, 0.1)';
    ctx.fillRect(s * (size / 4), 0, size / 4, size);
    rCtx.fillStyle = s % 2 === 0 ? 'rgba(210, 210, 210, 0.35)' : 'rgba(248, 248, 248, 0.35)';
    rCtx.fillRect(s * (size / 4), 0, size / 4, size);
  }

  // Organic mossy patches
  for (let i = 0; i < 110; i++) {
    const x = rand() * size;
    const y = rand() * size;
    const r = 18 + rand() * 58;
    const g = ctx.createRadialGradient(x, y, 2, x, y, r);
    const tone = rand();
    g.addColorStop(0, tone < 0.4 ? 'rgba(58, 98, 38, 0.34)' : 'rgba(104, 148, 60, 0.26)');
    g.addColorStop(1, 'rgba(76, 121, 53, 0)');
    ctx.fillStyle = g;
    ctx.beginPath();
    ctx.arc(x, y, r, 0, Math.PI * 2);
    ctx.fill();

    // Slightly softer velvety roughness in mossy patches
    const rg = rCtx.createRadialGradient(x, y, 2, x, y, r);
    const rv = tone < 0.4 ? 245 : 212;
    rg.addColorStop(0, `rgba(${rv}, ${rv}, ${rv}, 0.5)`);
    rg.addColorStop(1, 'rgba(232, 232, 232, 0)');
    rCtx.fillStyle = rg;
    rCtx.beginPath();
    rCtx.arc(x, y, r, 0, Math.PI * 2);
    rCtx.fill();
  }

  // Dense lush grass blades
  const palette = ['#386224', '#47762e', '#588c38', '#6ca144', '#7db550', '#31571f'];
  for (let i = 0; i < 7200; i++) {
    const x = rand() * size;
    const y = rand() * size;
    const len = 4 + rand() * 11;
    const ang = -Math.PI * 0.5 + (rand() - 0.5) * 0.95;
    ctx.strokeStyle = palette[(rand() * palette.length) | 0];
    ctx.globalAlpha = 0.45 + rand() * 0.45;
    ctx.lineWidth = 1 + rand() * 1.1;
    ctx.beginPath();
    ctx.moveTo(x, y);
    ctx.lineTo(x + Math.cos(ang) * len, y + Math.sin(ang) * len);
    ctx.stroke();

    const bv = (90 + rand() * 130) | 0;
    bCtx.strokeStyle = `rgb(${bv},${bv},${bv})`;
    bCtx.lineWidth = 1.2;
    bCtx.beginPath();
    bCtx.moveTo(x, y);
    bCtx.lineTo(x + Math.cos(ang) * len, y + Math.sin(ang) * len);
    bCtx.stroke();

    // Most blades velvety matte (0.80–0.96); occasional blade catches faint morning dew (~0.62)
    const rv = rand() > 0.92 ? (156 + rand() * 24) | 0 : (204 + rand() * 44) | 0;
    rCtx.strokeStyle = `rgb(${rv},${rv},${rv})`;
    rCtx.lineWidth = 1.1;
    rCtx.beginPath();
    rCtx.moveTo(x, y);
    rCtx.lineTo(x + Math.cos(ang) * len, y + Math.sin(ang) * len);
    rCtx.stroke();
  }
  ctx.globalAlpha = 1;

  // Tiny wildflower/clover speckles
  for (let i = 0; i < 280; i++) {
    const x = rand() * size;
    const y = rand() * size;
    ctx.fillStyle = rand() > 0.25 ? 'rgba(136, 182, 84, 0.36)' : 'rgba(248, 242, 204, 0.3)';
    ctx.beginPath();
    ctx.arc(x, y, 1 + rand() * 1.6, 0, Math.PI * 2);
    ctx.fill();
  }

  return {
    map: configureTexture(canvas, { repeatX: 30, repeatY: 30, color: true }),
    bumpMap: configureTexture(bumpCanvas, { repeatX: 30, repeatY: 30, color: false }),
    roughnessMap: configureTexture(roughCanvas, { repeatX: 30, repeatY: 30, color: false }),
  };
}

/**
 * Dappled organic foliage texture for trees & sculpted boxwood hedges.
 */
export function createFoliageTexture(paletteType = 'emerald') {
  const size = 256;
  const { canvas, ctx } = createCanvas(size);
  const rand = mulberry32(paletteType === 'sakura' ? 5150 : 8181);

  const colors =
    paletteType === 'sakura'
      ? ['#f7a3c0', '#ffc2d6', '#ffdbe7', '#ffeef4', '#e889ad', '#ffffff']
      : paletteType === 'hedge'
        ? ['#245028', '#2e6331', '#387639', '#468a44', '#1f4422']
        : ['#2c5c2c', '#3c7536', '#4e8f42', '#62a64d', '#254e24'];

  ctx.fillStyle = colors[0];
  ctx.fillRect(0, 0, size, size);

  for (let i = 0; i < 1600; i++) {
    const x = rand() * size;
    const y = rand() * size;
    const rx = 4 + rand() * 8;
    const ry = 2.5 + rand() * 5;
    const a = rand() * Math.PI * 2;
    ctx.save();
    ctx.translate(x, y);
    ctx.rotate(a);
    ctx.fillStyle = colors[(rand() * colors.length) | 0];
    ctx.globalAlpha = 0.72 + rand() * 0.28;
    ctx.beginPath();
    ctx.ellipse(0, 0, rx, ry, 0, 0, Math.PI * 2);
    ctx.fill();
    ctx.restore();
  }
  ctx.globalAlpha = 1;

  return configureTexture(canvas, { repeatX: 2, repeatY: 2, color: true });
}

/**
 * High-detail 512x512 alpha-cutout climbing ivy & botanical vine leaf spray.
 * Draws layered 3-lobed & heart-shaped ivy leaves with central midribs,
 * fine lateral veining, glossy sunlight highlights, and deep forest shades.
 */
export function createIvyLeafClusterTexture() {
  const size = 512;
  const { canvas, ctx } = createCanvas(size);
  const rand = mulberry32(31415);

  ctx.clearRect(0, 0, size, size);

  const drawIvyLeaf = (cx, cy, radius, angle, toneIdx) => {
    const fills = [
      ['#1f4722', '#356c33'],
      ['#28592a', '#43823d'],
      ['#336e31', '#589c49'],
      ['#3f8236', '#72b55a'],
      ['#214b24', '#3d7838'],
    ];
    const [dark, light] = fills[toneIdx % fills.length];

    ctx.save();
    ctx.translate(cx, cy);
    ctx.rotate(angle);

    // Subtle petiole stem connecting leaf into the cluster
    ctx.strokeStyle = '#33522b';
    ctx.lineWidth = Math.max(2, radius * 0.08);
    ctx.beginPath();
    ctx.moveTo(0, radius * 0.25);
    ctx.lineTo(0, radius * 0.65);
    ctx.stroke();

    // Sculpted 3-lobed botanical ivy leaf silhouette
    const g = ctx.createLinearGradient(0, radius * 0.35, 0, -radius * 1.05);
    g.addColorStop(0, dark);
    g.addColorStop(0.65, light);
    g.addColorStop(1, '#7fc264');

    ctx.beginPath();
    ctx.moveTo(0, radius * 0.28);
    // Right basal lobe
    ctx.bezierCurveTo(radius * 0.55, radius * 0.36, radius * 0.88, radius * 0.06, radius * 0.72, -radius * 0.28);
    // Right shoulder to apex
    ctx.bezierCurveTo(radius * 0.52, -radius * 0.44, radius * 0.34, -radius * 0.74, 0, -radius * 1.04);
    // Left apex to shoulder
    ctx.bezierCurveTo(-radius * 0.34, -radius * 0.74, -radius * 0.52, -radius * 0.44, -radius * 0.72, -radius * 0.28);
    // Left basal lobe back to stem
    ctx.bezierCurveTo(-radius * 0.88, radius * 0.06, -radius * 0.55, radius * 0.36, 0, radius * 0.28);
    ctx.closePath();

    ctx.fillStyle = g;
    ctx.fill();

    // Crisp organic dark edge
    ctx.strokeStyle = 'rgba(20, 44, 18, 0.55)';
    ctx.lineWidth = 2;
    ctx.stroke();

    // Central midrib + side veins radiating smoothly
    ctx.strokeStyle = 'rgba(182, 224, 146, 0.55)';
    ctx.lineWidth = 1.9;
    ctx.beginPath();
    ctx.moveTo(0, radius * 0.22);
    ctx.lineTo(0, -radius * 0.88);
    ctx.stroke();

    ctx.lineWidth = 1.25;
    [
      [0.02, -0.05, 0.54, -0.22],
      [0.02, -0.05, -0.54, -0.22],
      [0.0, -0.34, 0.36, -0.54],
      [0.0, -0.34, -0.36, -0.54],
      [0.0, -0.58, 0.2, -0.76],
      [0.0, -0.58, -0.2, -0.76],
    ].forEach(([x1, y1, x2, y2]) => {
      ctx.beginPath();
      ctx.moveTo(x1 * radius, y1 * radius);
      ctx.lineTo(x2 * radius, y2 * radius);
      ctx.stroke();
    });

    ctx.restore();
  };

  // Delicate center twig holding the spray together
  ctx.strokeStyle = '#3c542e';
  ctx.lineWidth = 7;
  ctx.lineCap = 'round';
  ctx.beginPath();
  ctx.moveTo(size * 0.5, size * 0.92);
  ctx.quadraticCurveTo(size * 0.46, size * 0.52, size * 0.52, size * 0.16);
  ctx.stroke();

  // Back shadow leaves
  const backCount = 9;
  for (let i = 0; i < backCount; i++) {
    const a = (i / backCount) * Math.PI * 2 + rand() * 0.3;
    const dist = size * (0.14 + rand() * 0.14);
    const cx = size * 0.5 + Math.cos(a) * dist;
    const cy = size * 0.5 + Math.sin(a) * dist;
    drawIvyLeaf(cx, cy, 72 + rand() * 28, a + Math.PI * 0.5 + (rand() - 0.5) * 0.5, i % 2 === 0 ? 0 : 4);
  }

  // Front sunlit crisp ivy leaves
  const frontCount = 7;
  for (let i = 0; i < frontCount; i++) {
    const a = (i / frontCount) * Math.PI * 2 + 0.35 + rand() * 0.25;
    const dist = size * (0.06 + rand() * 0.14);
    const cx = size * 0.5 + Math.cos(a) * dist;
    const cy = size * 0.48 + Math.sin(a) * dist;
    drawIvyLeaf(cx, cy, 58 + rand() * 26, a + Math.PI * 0.5 + (rand() - 0.5) * 0.6, 1 + (i % 3));
  }

  return configureTexture(canvas, { color: true, clamp: true });
}

/**
 * Warm carved cobblestone promenade textures with subtle mossy mortar.
 */
export function createStonePathTextures() {
  const size = 512;
  const { canvas, ctx } = createCanvas(size);
  const { canvas: bumpCanvas, ctx: bCtx } = createCanvas(size);
  const { canvas: roughCanvas, ctx: rCtx } = createCanvas(size);
  const rand = mulberry32(1337);

  ctx.fillStyle = '#8b8272';
  ctx.fillRect(0, 0, size, size);
  bCtx.fillStyle = '#303030';
  bCtx.fillRect(0, 0, size, size);
  // Mortar seams stay very matte (~0.93)
  rCtx.fillStyle = '#ededed';
  rCtx.fillRect(0, 0, size, size);

  // Faint moss tucked into mortar seams
  for (let i = 0; i < 200; i++) {
    ctx.fillStyle = `rgba(74, 108, 52, ${0.14 + rand() * 0.14})`;
    ctx.beginPath();
    ctx.arc(rand() * size, rand() * size, 4 + rand() * 9, 0, Math.PI * 2);
    ctx.fill();
  }

  const rows = 8;
  const cols = 6;
  const cellH = size / rows;
  const cellW = size / cols;

  for (let r = 0; r < rows; r++) {
    const offset = r % 2 === 0 ? 0 : cellW * 0.5;
    for (let c = -1; c <= cols; c++) {
      const x = c * cellW + offset + 4;
      const y = r * cellH + 4;
      const w = cellW - 8;
      const h = cellH - 8;

      const shade = 204 + ((rand() - 0.5) * 32) | 0;
      const warm = ((rand() - 0.25) * 20) | 0;
      ctx.fillStyle = `rgb(${Math.min(244, shade + warm)}, ${Math.min(236, shade + warm * 0.55)}, ${Math.max(150, shade - 18)})`;

      const rad = 8;
      ctx.beginPath();
      ctx.roundRect(x, y, w, h, rad);
      ctx.fill();

      ctx.strokeStyle = `rgba(255,250,242,${0.28 + rand() * 0.16})`;
      ctx.lineWidth = 2;
      ctx.stroke();

      for (let s = 0; s < 32; s++) {
        const sx = x + 3 + rand() * (w - 6);
        const sy = y + 3 + rand() * (h - 6);
        ctx.fillStyle = rand() > 0.5 ? 'rgba(90,82,70,0.14)' : 'rgba(255,252,244,0.18)';
        ctx.fillRect(sx, sy, 2 + rand() * 2, 2 + rand() * 2);
      }

      // Recessed mortar bevel halo so normal slopes softly into joints
      const bVal = 190 + ((rand() - 0.5) * 42) | 0;
      bCtx.fillStyle = `rgb(${Math.round(bVal * 0.62)},${Math.round(bVal * 0.62)},${Math.round(bVal * 0.62)})`;
      bCtx.beginPath();
      bCtx.roundRect(x, y, w, h, rad);
      bCtx.fill();

      // Raised slightly domed stone plateau
      bCtx.fillStyle = `rgb(${bVal},${bVal},${bVal})`;
      bCtx.beginPath();
      bCtx.roundRect(x + 3.5, y + 3.5, w - 7, h - 7, Math.max(3, rad - 3));
      bCtx.fill();

      // Inner crown highlight for rounded cobble feel
      const crown = Math.min(255, bVal + 24);
      bCtx.fillStyle = `rgb(${crown},${crown},${crown})`;
      bCtx.beginPath();
      bCtx.roundRect(x + 9, y + 8, w - 18, h - 16, Math.max(2, rad - 5));
      bCtx.fill();

      // Worn satin cobble stone roughness (occasional damp stone lower ~0.34–0.44)
      const isDamp = rand() > 0.78;
      const baseR = isDamp ? (90 + rand() * 28) | 0 : (148 + rand() * 44) | 0;
      rCtx.fillStyle = `rgb(${baseR},${baseR},${baseR})`;
      rCtx.beginPath();
      rCtx.roundRect(x + 1, y + 1, w - 2, h - 2, rad);
      rCtx.fill();

      const crownR = Math.max(58, baseR - 26);
      rCtx.fillStyle = `rgb(${crownR},${crownR},${crownR})`;
      rCtx.beginPath();
      rCtx.roundRect(x + 9, y + 8, w - 18, h - 16, Math.max(2, rad - 5));
      rCtx.fill();

      // Chiseled stone micro-pitting for realistic raking light
      for (let s = 0; s < 26; s++) {
        const sx = x + 4 + rand() * (w - 8);
        const sy = y + 4 + rand() * (h - 8);
        const pv = Math.max(95, Math.min(255, bVal + (((rand() - 0.5) * 44) | 0)));
        bCtx.fillStyle = `rgb(${pv},${pv},${pv})`;
        bCtx.fillRect(sx, sy, 2 + rand() * 2.5, 2 + rand() * 2.5);

        const rv = Math.max(60, Math.min(245, baseR + (((rand() - 0.5) * 38) | 0)));
        rCtx.fillStyle = `rgb(${rv},${rv},${rv})`;
        rCtx.fillRect(sx, sy, 2 + rand() * 3, 2 + rand() * 3);
      }
    }
  }

  return {
    map: configureTexture(canvas, { repeatX: 4, repeatY: 16, color: true }),
    bumpMap: configureTexture(bumpCanvas, { repeatX: 4, repeatY: 16, color: false }),
    roughnessMap: configureTexture(roughCanvas, { repeatX: 4, repeatY: 16, color: false }),
    normalMap: heightCanvasToNormalTexture(bumpCanvas, {
      strength: 3.4,
      repeatX: 4,
      repeatY: 16,
      clamp: false,
    }),
  };
}

export function createSoilTexture() {
  const size = 256;
  const { canvas, ctx } = createCanvas(size);
  const rand = mulberry32(9901);

  ctx.fillStyle = '#382b1f';
  ctx.fillRect(0, 0, size, size);

  for (let i = 0; i < 3600; i++) {
    const x = rand() * size;
    const y = rand() * size;
    const r = 1 + rand() * 3.5;
    const tones = ['#291e14', '#423224', '#503b28', '#33251a', '#5d4732'];
    ctx.fillStyle = tones[(rand() * tones.length) | 0];
    ctx.beginPath();
    ctx.arc(x, y, r, 0, Math.PI * 2);
    ctx.fill();
  }
  return configureTexture(canvas, { repeatX: 8, repeatY: 8, color: true });
}

export function createWaterRippleTexture() {
  const size = 256;
  const { canvas, ctx } = createCanvas(size);
  const img = ctx.createImageData(size, size);
  const data = img.data;

  for (let y = 0; y < size; y++) {
    for (let x = 0; x < size; x++) {
      const nx = (x / size) * Math.PI * 2;
      const ny = (y / size) * Math.PI * 2;
      const h =
        Math.sin(nx * 3 + Math.cos(ny * 2)) * 0.32 +
        Math.cos(ny * 4 - Math.sin(nx * 3)) * 0.28 +
        Math.sin((nx + ny) * 5) * 0.2 +
        Math.cos((nx - ny) * 7) * 0.12 +
        Math.sin(nx * 9 - ny * 4) * 0.08;
      const v = Math.floor(128 + h * 105);
      const idx = (y * size + x) * 4;
      data[idx] = v;
      data[idx + 1] = v;
      data[idx + 2] = 255;
      data[idx + 3] = 255;
    }
  }
  ctx.putImageData(img, 0, 0);
  return configureTexture(canvas, { repeatX: 7, repeatY: 7, color: false });
}

export function createSoftGlowTexture() {
  const size = 64;
  const { canvas, ctx } = createCanvas(size);
  const g = ctx.createRadialGradient(size / 2, size / 2, 1, size / 2, size / 2, size / 2);
  g.addColorStop(0.0, 'rgba(255,255,255,1)');
  g.addColorStop(0.28, 'rgba(255,252,235,0.85)');
  g.addColorStop(0.65, 'rgba(255,245,210,0.22)');
  g.addColorStop(1.0, 'rgba(255,245,210,0)');
  ctx.fillStyle = g;
  ctx.fillRect(0, 0, size, size);
  return configureTexture(canvas, { color: true, clamp: true });
}

export function createBarkTexture() {
  const size = 256;
  const { canvas, ctx } = createCanvas(size);
  const rand = mulberry32(7733);

  ctx.fillStyle = '#5a4332';
  ctx.fillRect(0, 0, size, size);

  for (let i = 0; i < 620; i++) {
    const x = rand() * size;
    const y = rand() * size;
    const w = 1.5 + rand() * 5.5;
    const h = 18 + rand() * 54;
    ctx.fillStyle = rand() > 0.45 ? 'rgba(54,37,25,0.45)' : 'rgba(122,96,72,0.28)';
    ctx.fillRect(x, y, w, h);
  }
  return configureTexture(canvas, { repeatX: 2, repeatY: 4, color: true });
}

/**
 * Refined 1024x1024 travertine & rose-marble radial compass plaza texture.
 */
export function createPlazaMarbleTexture() {
  const size = 1024;
  const { canvas, ctx } = createCanvas(size);
  const cx = size / 2;
  const cy = size / 2;
  const rand = mulberry32(2026);

  ctx.fillStyle = '#e2d9c8';
  ctx.fillRect(0, 0, size, size);

  const rings = [
    { r: 506, color: '#bfb29c' },
    { r: 486, color: '#ece5d8' },
    { r: 422, color: '#cfc1aa' },
    { r: 404, color: '#f0eadf' },
    { r: 300, color: '#c4b59a' },
    { r: 280, color: '#eae2d4' },
    { r: 215, color: '#d5c7af' },
  ];
  rings.forEach(({ r, color }) => {
    ctx.fillStyle = color;
    ctx.beginPath();
    ctx.arc(cx, cy, r, 0, Math.PI * 2);
    ctx.fill();
  });

  // 8-point inlaid marble compass star visible dramatically from aerial top view!
  for (let i = 0; i < 8; i++) {
    const a = (i / 8) * Math.PI * 2;
    ctx.save();
    ctx.translate(cx, cy);
    ctx.rotate(a);
    ctx.fillStyle = i % 2 === 0 ? '#a99577' : '#c7b8a0';
    ctx.beginPath();
    ctx.moveTo(0, -160);
    ctx.lineTo(28, -460);
    ctx.lineTo(0, -490);
    ctx.lineTo(-28, -460);
    ctx.closePath();
    ctx.fill();
    ctx.restore();
  }

  // Radial masonry seams
  for (let i = 0; i < 16; i++) {
    const a = (i / 16) * Math.PI * 2;
    ctx.strokeStyle = 'rgba(110, 98, 82, 0.34)';
    ctx.lineWidth = i % 2 === 0 ? 4 : 2;
    ctx.beginPath();
    ctx.moveTo(cx + Math.cos(a) * 120, cy + Math.sin(a) * 120);
    ctx.lineTo(cx + Math.cos(a) * 508, cy + Math.sin(a) * 508);
    ctx.stroke();
  }

  // Natural marble veining
  for (let i = 0; i < 160; i++) {
    const x = rand() * size;
    const y = rand() * size;
    ctx.strokeStyle = `rgba(135,122,106,${0.06 + rand() * 0.08})`;
    ctx.lineWidth = 1.2 + rand() * 2;
    ctx.beginPath();
    ctx.moveTo(x, y);
    ctx.quadraticCurveTo(
      x + (rand() - 0.5) * 90,
      y + (rand() - 0.5) * 90,
      x + (rand() - 0.5) * 160,
      y + (rand() - 0.5) * 160
    );
    ctx.stroke();
  }

  return configureTexture(canvas, { color: true, clamp: true });
}

/**
 * Crisp 512x512 tangent-space normal map for carved architectural marble
 * (fountain plinth, rims, and vertical fluted columns) with sculpted fluting
 * channels, delicate travertine pores, and subtle hand-chiseled relief.
 */
export function createCarvedMarbleNormalTexture({ fluted = false, repeatX = 2, repeatY = 2 } = {}) {
  const size = 512;
  const { canvas, ctx } = createCanvas(size);
  const rand = mulberry32(fluted ? 6412 : 4199);

  ctx.fillStyle = '#828282';
  ctx.fillRect(0, 0, size, size);

  if (fluted) {
    // Soft classical vertical flutes with crisp fillets between channels
    const flutes = 12;
    const fw = size / flutes;
    for (let i = 0; i < flutes; i++) {
      const x0 = i * fw;
      const g = ctx.createLinearGradient(x0, 0, x0 + fw, 0);
      g.addColorStop(0.0, '#d8d8d8');
      g.addColorStop(0.12, '#cfcfcf');
      g.addColorStop(0.24, '#707070');
      g.addColorStop(0.5, '#3d3d3d');
      g.addColorStop(0.76, '#707070');
      g.addColorStop(0.88, '#cfcfcf');
      g.addColorStop(1.0, '#d8d8d8');
      ctx.fillStyle = g;
      ctx.fillRect(x0, 0, fw + 0.5, size);
    }
  } else {
    // Subtle carved travertine block dressing & shallow horizontal tooling
    for (let y = 0; y < size; y += 64) {
      const seam = ctx.createLinearGradient(0, y, 0, y + 6);
      seam.addColorStop(0, '#5a5a5a');
      seam.addColorStop(0.5, '#4c4c4c');
      seam.addColorStop(1, '#8c8c8c');
      ctx.fillStyle = seam;
      ctx.fillRect(0, y, size, 6);
    }
    for (let i = 0; i < 420; i++) {
      const x = rand() * size;
      const y = rand() * size;
      const w = 14 + rand() * 58;
      const h = 1.5 + rand() * 3.5;
      const v = (110 + rand() * 44) | 0;
      ctx.fillStyle = `rgb(${v},${v},${v})`;
      ctx.fillRect(x, y, w, h);
    }
  }

  // Fine mineral pitting characteristic of honed travertine marble
  for (let i = 0; i < 2400; i++) {
    const x = rand() * size;
    const y = rand() * size;
    const v = rand() > 0.35 ? (116 + rand() * 28) | 0 : (72 + rand() * 26) | 0;
    ctx.fillStyle = `rgb(${v},${v},${v})`;
    ctx.fillRect(x, y, 1.5 + rand() * 2.5, 1.2 + rand() * 1.8);
  }

  // Delicate diagonal vein creases
  ctx.lineCap = 'round';
  for (let i = 0; i < 28; i++) {
    const sx = rand() * size;
    const sy = rand() * size;
    const v = rand() > 0.5 ? 102 : 146;
    ctx.strokeStyle = `rgb(${v},${v},${v})`;
    ctx.lineWidth = 1.2 + rand() * 1.8;
    ctx.beginPath();
    ctx.moveTo(sx, sy);
    ctx.quadraticCurveTo(
      sx + (rand() - 0.5) * 90,
      sy + (rand() - 0.5) * 70,
      sx + (rand() - 0.5) * 170,
      sy + (rand() - 0.5) * 120
    );
    ctx.stroke();
  }

  return heightCanvasToNormalTexture(canvas, {
    strength: fluted ? 2.6 : 1.75,
    repeatX,
    repeatY,
    clamp: false,
  });
}

/**
 * 512x512 seasoned teak/cedar wood slat textures with longitudinal grain,
 * gentle growth rings, subtle plank bevels, and a crisp tangent-space normalMap.
 */
export function createWoodSlatTextures({ repeatX = 1, repeatY = 1, dark = false } = {}) {
  const size = 512;
  const { canvas, ctx } = createCanvas(size);
  const { canvas: hCanvas, ctx: hCtx } = createCanvas(size);
  const rand = mulberry32(dark ? 9311 : 7193);

  ctx.fillStyle = dark ? '#5b3922' : '#805334';
  ctx.fillRect(0, 0, size, size);
  hCtx.fillStyle = '#848484';
  hCtx.fillRect(0, 0, size, size);

  // Broad warm/cool wood fiber bands
  for (let y = 0; y < size; y += 2) {
    const wave = Math.sin(y * 0.045) * 0.5 + Math.cos(y * 0.13) * 0.5;
    const alpha = 0.06 + Math.abs(wave) * 0.09;
    ctx.fillStyle = wave > 0 ? `rgba(218, 168, 118, ${alpha})` : `rgba(42, 22, 12, ${alpha})`;
    ctx.fillRect(0, y, size, 2.5);

    const hv = Math.round(132 + wave * 24);
    hCtx.fillStyle = `rgb(${hv},${hv},${hv})`;
    hCtx.fillRect(0, y, size, 2.5);
  }

  // Fine longitudinal grain streaks & carved pore grooves
  for (let i = 0; i < 620; i++) {
    const y = rand() * size;
    const x = rand() * size;
    const w = 48 + rand() * 210;
    const h = 1 + rand() * 2.2;
    const isLight = rand() > 0.58;
    ctx.fillStyle = isLight
      ? `rgba(222, 178, 128, ${0.08 + rand() * 0.12})`
      : `rgba(38, 19, 10, ${0.12 + rand() * 0.18})`;
    ctx.fillRect(x, y, w, h);

    const hv = isLight ? (150 + rand() * 34) | 0 : (76 + rand() * 36) | 0;
    hCtx.fillStyle = `rgb(${hv},${hv},${hv})`;
    hCtx.fillRect(x, y, w, h);
  }

  // Subtle rounded bevel on top/bottom slat edges
  const topBevel = hCtx.createLinearGradient(0, 0, 0, 26);
  topBevel.addColorStop(0, '#3e3e3e');
  topBevel.addColorStop(1, 'rgba(132,132,132,0)');
  hCtx.fillStyle = topBevel;
  hCtx.fillRect(0, 0, size, 26);

  const botBevel = hCtx.createLinearGradient(0, size - 26, 0, size);
  botBevel.addColorStop(0, 'rgba(132,132,132,0)');
  botBevel.addColorStop(1, '#3e3e3e');
  hCtx.fillStyle = botBevel;
  hCtx.fillRect(0, size - 26, size, 26);

  return {
    map: configureTexture(canvas, { repeatX, repeatY, color: true }),
    normalMap: heightCanvasToNormalTexture(hCanvas, {
      strength: 2.35,
      repeatX,
      repeatY,
      clamp: false,
    }),
  };
}

/**
 * 256x256 matte dry soil mulch roughnessMap (values 0.86–0.99) with subtle
 * dry bark chips, organic clods, and tiny quartz grit specks.
 */
export function createSoilRoughnessTexture() {
  const size = 256;
  const { canvas, ctx } = createCanvas(size);
  const rand = mulberry32(9902);

  // Deep matte dry earth base (~0.95)
  ctx.fillStyle = '#f2f2f2';
  ctx.fillRect(0, 0, size, size);

  for (let i = 0; i < 3600; i++) {
    const x = rand() * size;
    const y = rand() * size;
    const r = 1 + rand() * 3.5;
    const v = rand() > 0.96 ? (185 + rand() * 25) | 0 : (220 + rand() * 34) | 0;
    ctx.fillStyle = `rgb(${v},${v},${v})`;
    ctx.beginPath();
    ctx.arc(x, y, r, 0, Math.PI * 2);
    ctx.fill();
  }

  return configureTexture(canvas, { repeatX: 8, repeatY: 8, color: false });
}

/**
 * 1024x1024 radial compass plaza roughnessMap:
 * - Glossy wet marble ring right around the fountain rim & splashing step edge (0.06–0.18)
 * - Organic splash puddle lobes fanning slightly outward onto the inner travertine ring
 * - Honed satin travertine inlays across the rest of the plaza (0.36–0.58)
 */
export function createPlazaRoughnessTexture() {
  const size = 1024;
  const { canvas, ctx } = createCanvas(size);
  const cx = size / 2;
  const cy = size / 2;
  const rand = mulberry32(2027);

  // Honed satin travertine outer plaza base (~0.48)
  ctx.fillStyle = '#7a7a7a';
  ctx.fillRect(0, 0, size, size);

  // Subtle tile-to-tile sheen variation
  for (let i = 0; i < 24; i++) {
    const a0 = (i / 24) * Math.PI * 2;
    const a1 = ((i + 1) / 24) * Math.PI * 2;
    const rv = (108 + rand() * 44) | 0;
    ctx.beginPath();
    ctx.moveTo(cx, cy);
    ctx.arc(cx, cy, size * 0.5, a0, a1);
    ctx.closePath();
    ctx.fillStyle = `rgba(${rv},${rv},${rv},0.42)`;
    ctx.fill();
  }

  // Glossy wet marble splash apron radiating from the fountain rim (plaza r ≈ 11m, fountain outer step r ≈ 4.6m -> normalized r ≈ 0.42)
  const wetGrad = ctx.createRadialGradient(cx, cy, size * 0.16, cx, cy, size * 0.34);
  wetGrad.addColorStop(0.0, 'rgba(18, 18, 18, 0.96)');   // Mirror-wet ~0.07 right under spray
  wetGrad.addColorStop(0.45, 'rgba(30, 30, 30, 0.88)');  // Glossy wet step edge ~0.12
  wetGrad.addColorStop(0.75, 'rgba(68, 68, 68, 0.48)');  // Damp transition ~0.27
  wetGrad.addColorStop(1.0, 'rgba(122, 122, 122, 0.0)'); // Back to satin travertine
  ctx.fillStyle = wetGrad;
  ctx.beginPath();
  ctx.arc(cx, cy, size * 0.34, 0, Math.PI * 2);
  ctx.fill();

  // Organic splashed puddle lobes breaking up the wet boundary naturally
  for (let i = 0; i < 28; i++) {
    const a = (i / 28) * Math.PI * 2 + (rand() - 0.5) * 0.25;
    const dist = size * (0.21 + rand() * 0.11);
    const px = cx + Math.cos(a) * dist;
    const py = cy + Math.sin(a) * dist;
    const pr = size * (0.025 + rand() * 0.042);
    const pg = ctx.createRadialGradient(px, py, 2, px, py, pr);
    pg.addColorStop(0.0, 'rgba(22, 22, 22, 0.72)');
    pg.addColorStop(0.6, 'rgba(48, 48, 48, 0.38)');
    pg.addColorStop(1.0, 'rgba(122, 122, 122, 0.0)');
    ctx.fillStyle = pg;
    ctx.beginPath();
    ctx.arc(px, py, pr, 0, Math.PI * 2);
    ctx.fill();
  }

  return configureTexture(canvas, { color: false, clamp: true });
}

/**
 * 512x512 wet-and-satin marble roughnessMap for the central fountain bowls,
 * rim, and splashing step edge (glossy wet runoff streaks 0.08–0.22 mixed with
 * damp honed marble 0.34–0.52).
 */
export function createWetMarbleRoughnessTexture({ wetBias = 0.0 } = {}) {
  const size = 512;
  const { canvas, ctx } = createCanvas(size);
  const rand = mulberry32(wetBias > 0 ? 5509 : 5501);

  const base = Math.round(108 - wetBias * 28); // ~0.42 damp stone, darker when wetter
  ctx.fillStyle = `rgb(${base},${base},${base})`;
  ctx.fillRect(0, 0, size, size);

  // Broad damp sheen patches
  for (let i = 0; i < 64; i++) {
    const x = rand() * size;
    const y = rand() * size;
    const r = 24 + rand() * 72;
    const rv = Math.max(18, Math.min(155, Math.round(base + (rand() - 0.58) * 64)));
    const g = ctx.createRadialGradient(x, y, 2, x, y, r);
    g.addColorStop(0, `rgba(${rv},${rv},${rv},0.55)`);
    g.addColorStop(1, `rgba(${base},${base},${base},0)`);
    ctx.fillStyle = g;
    ctx.beginPath();
    ctx.arc(x, y, r, 0, Math.PI * 2);
    ctx.fill();
  }

  // Glossy vertical water-runoff streaks dripping over the bowl rims & plinth
  for (let i = 0; i < 42; i++) {
    const x = rand() * size;
    const w = 6 + rand() * 18;
    const h = 110 + rand() * 340;
    const y = rand() * (size * 0.5);
    const g = ctx.createLinearGradient(0, y, 0, y + h);
    g.addColorStop(0.0, 'rgba(20, 20, 20, 0.72)');
    g.addColorStop(0.55, 'rgba(28, 28, 28, 0.55)');
    g.addColorStop(1.0, `rgba(${base},${base},${base},0)`);
    ctx.fillStyle = g;
    ctx.fillRect(x, y, w, h);
  }

  return configureTexture(canvas, { repeatX: 2, repeatY: 1, color: false });
}

/**
 * 128x128 baked contact ambient-occlusion shadow texture.
 * shape: 'radial' (circular bases), 'rect' (benches, square plinths), 'strip' (curved hedge arcs)
 */
export function createContactShadowTexture(shape = 'radial') {
  const size = 128;
  const { canvas, ctx } = createCanvas(size);
  ctx.clearRect(0, 0, size, size);

  if (shape === 'strip') {
    // Transverse AO gradient across a curved hedge base (V = 0..1)
    const g = ctx.createLinearGradient(0, 0, 0, size);
    g.addColorStop(0.0, 'rgba(10, 14, 12, 0.0)');
    g.addColorStop(0.24, 'rgba(10, 14, 12, 0.34)');
    g.addColorStop(0.5, 'rgba(8, 12, 10, 0.88)');
    g.addColorStop(0.76, 'rgba(10, 14, 12, 0.34)');
    g.addColorStop(1.0, 'rgba(10, 14, 12, 0.0)');
    ctx.fillStyle = g;
    ctx.fillRect(0, 0, size, size);
  } else if (shape === 'rect') {
    // Layered soft rounded-rectangle AO for crisp square/rectangular creases
    for (let i = 0; i < 16; i++) {
      const t = i / 15; // 0 = outermost, 1 = deepest center crease
      const pad = (1 - t) * 28 + 4;
      const rad = Math.max(4, (1 - t) * 26 + 6);
      ctx.fillStyle = `rgba(10, 14, 14, ${0.045 + t * t * 0.095})`;
      ctx.beginPath();
      ctx.roundRect(pad, pad, size - pad * 2, size - pad * 2, rad);
      ctx.fill();
    }
  } else {
    // Smooth radial contact AO falloff (deep under crease, feathered softly out)
    const cx = size / 2;
    const cy = size / 2;
    const g = ctx.createRadialGradient(cx, cy, size * 0.04, cx, cy, size * 0.5);
    g.addColorStop(0.0, 'rgba(10, 14, 16, 0.92)');
    g.addColorStop(0.45, 'rgba(10, 14, 16, 0.66)');
    g.addColorStop(0.74, 'rgba(10, 14, 16, 0.24)');
    g.addColorStop(1.0, 'rgba(10, 14, 16, 0.0)');
    ctx.fillStyle = g;
    ctx.fillRect(0, 0, size, size);
  }

  return configureTexture(canvas, { color: true, clamp: true });
}
