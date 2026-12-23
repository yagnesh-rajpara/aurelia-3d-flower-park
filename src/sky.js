import * as THREE from 'three';

/** Sky settings per lighting mood. Colors are display colors, used exactly as written. */
const SKY_MOODS = {
  morning: { cover: 0.46, lit: 0xffffff, shade: 0x9fb6d8, rim: 0xfffbe8, cirrus: 0.5, stars: 0, night: 0 },
  golden: { cover: 0.5, lit: 0xffe2b4, shade: 0x8a7294, rim: 0xffd27a, cirrus: 0.7, stars: 0, night: 0 },
  sunset: { cover: 0.54, lit: 0xffa27a, shade: 0x5a3560, rim: 0xffc86a, cirrus: 0.85, stars: 0.18, night: 0 },
  twilight: { cover: 0.4, lit: 0x43558a, shade: 0x121a36, rim: 0x9fb4f0, cirrus: 0.3, stars: 1, night: 1 },
};

/** Tileable fractal noise, baked once so the sky costs a few texture reads per pixel. */
function createNoiseTexture(size = 256) {
  const data = new Uint8Array(size * size * 4);
  let seed = 90210;
  const random = () => {
    seed = (seed * 1664525 + 1013904223) >>> 0;
    return seed / 4294967296;
  };
  const smooth = (t) => t * t * (3 - 2 * t);

  for (let channel = 0; channel < 2; channel++) {
    const field = new Float32Array(size * size);
    let amplitude = 0.5;
    for (let cells = 4; cells <= 128; cells *= 2) {
      const lattice = Float32Array.from({ length: cells * cells }, random);
      for (let y = 0; y < size; y++) {
        for (let x = 0; x < size; x++) {
          const fx = (x / size) * cells;
          const fy = (y / size) * cells;
          const ix = Math.floor(fx);
          const iy = Math.floor(fy);
          const tx = smooth(fx - ix);
          const ty = smooth(fy - iy);
          const at = (i, j) => lattice[(j % cells) * cells + (i % cells)];
          const top = at(ix, iy) * (1 - tx) + at(ix + 1, iy) * tx;
          const bottom = at(ix, iy + 1) * (1 - tx) + at(ix + 1, iy + 1) * tx;
          field[y * size + x] += amplitude * (top * (1 - ty) + bottom * ty);
        }
      }
      amplitude *= 0.55;
    }
    // Stretch to the full range so cloud cover behaves the same for any seed
    let low = Infinity;
    let high = -Infinity;
    for (const v of field) {
      low = Math.min(low, v);
      high = Math.max(high, v);
    }
    for (let i = 0; i < field.length; i++) data[i * 4 + channel] = ((field[i] - low) / (high - low)) * 255;
  }

  const texture = new THREE.DataTexture(data, size, size, THREE.RGBAFormat);
  texture.wrapS = texture.wrapT = THREE.RepeatWrapping;
  texture.magFilter = THREE.LinearFilter;
  texture.minFilter = THREE.LinearMipmapLinearFilter;
  texture.generateMipmaps = true;
  texture.needsUpdate = true;
  return texture;
}

const VERTEX = /* glsl */ `
  varying vec3 vWorldPos;
  void main() {
    vec4 world = modelMatrix * vec4(position, 1.0);
    vWorldPos = world.xyz;
    gl_Position = projectionMatrix * viewMatrix * world;
  }
`;

const FRAGMENT = /* glsl */ `
  uniform vec3 uZenithColor;
  uniform vec3 uHorizonColor;
  uniform vec3 uSunDir;
  uniform vec3 uSunColor;
  uniform float uLinearOutput;
  uniform float uTime;
  uniform sampler2D uNoise;
  uniform float uCover;
  uniform vec3 uCloudLit;
  uniform vec3 uCloudShade;
  uniform vec3 uCloudRim;
  uniform float uCirrus;
  uniform float uStars;
  uniform float uNight;
  varying vec3 vWorldPos;

  // The sky skips tone mapping, so ease bright values toward a ceiling instead of clipping
  vec3 shoulder(vec3 c) {
    const float KNEE = 0.75;
    const float RANGE = 0.975 - KNEE;
    vec3 over = max(c - KNEE, 0.0);
    return min(c, vec3(KNEE)) + RANGE * (1.0 - exp(-over / (1.0 - KNEE)));
  }

  // Heaped cumulus: a broad shape, broken up by billows that are sharpest at the edges
  float cumulus(vec2 uv) {
    float shape = texture2D(uNoise, uv).r;
    float billow = 1.0 - abs(texture2D(uNoise, uv * 3.1 + 0.37).g * 2.0 - 1.0);
    float detail = texture2D(uNoise, uv * 9.0 - uTime * 0.0012).r;
    return shape * 0.74 + billow * 0.2 + detail * 0.12 - 0.04;
  }

  float cloudAlpha(float density) {
    float edge = 1.0 - uCover;
    return smoothstep(edge, edge + 0.2, density);
  }

  float hash(vec3 p) {
    return fract(sin(dot(p, vec3(127.1, 311.7, 74.7))) * 43758.5453);
  }

  float starField(vec3 dir, float scale, float rarity) {
    vec3 p = dir * scale;
    vec3 cell = floor(p);
    float h = hash(cell);
    if (h < rarity) return 0.0;
    vec3 offset = vec3(hash(cell + 1.3), hash(cell + 2.7), hash(cell + 4.1)) * 0.5 + 0.25;
    float d = length(fract(p) - offset);
    float twinkle = 0.7 + 0.3 * sin(uTime * (1.5 + h * 40.0) + h * 900.0);
    float brightness = (h - rarity) / (1.0 - rarity);
    return (1.0 - smoothstep(0.08, 0.34, d)) * (0.6 + 0.8 * brightness) * twinkle;
  }

  void main() {
    vec3 dir = normalize(vWorldPos - cameraPosition);
    vec3 sunDir = normalize(uSunDir);
    float h = clamp(dir.y, 0.0, 1.0);
    float sunDot = max(dot(dir, sunDir), 0.0);

    vec3 col = mix(uHorizonColor, uZenithColor, pow(h, 0.56));
    // Warm scattering pools along the horizon on the sun's side
    float low = pow(1.0 - h, 5.0);
    col += uSunColor * low * pow(sunDot, 3.0) * 0.22 * (1.0 - uNight);

    if (uStars > 0.0) {
      // Milky Way: a soft, grainy band across the night sky
      float band = 1.0 - abs(dot(dir, normalize(vec3(0.55, 0.45, -0.7))));
      float milk = pow(band, 9.0) * smoothstep(0.35, 0.85, texture2D(uNoise, dir.xz * 1.7 + dir.y).g);
      col += vec3(0.24, 0.27, 0.44) * milk * uStars * uNight;
      float stars = starField(dir, 90.0, 0.972) + starField(dir, 210.0, 0.968) * (0.55 + milk * 2.2);
      col += vec3(0.85, 0.9, 1.0) * stars * uStars * smoothstep(0.03, 0.25, dir.y);
    }

    // The sun by day; by night the same spot holds a cratered moon
    float discAngle = length(dir - sunDir);
    if (uNight < 0.5) {
      float halo = pow(sunDot, 10.0) * 0.26 + pow(sunDot, 90.0) * 0.32;
      float disc = 1.0 - smoothstep(0.036, 0.046, discAngle);
      col += uSunColor * (halo + disc * 1.45);
    } else {
      float disc = 1.0 - smoothstep(0.042, 0.046, discAngle);
      vec3 side = normalize(cross(sunDir, vec3(0.0, 1.0, 0.0)));
      vec2 face = vec2(dot(dir, side), dot(dir, cross(side, sunDir))) / 0.046;
      float seas = smoothstep(0.4, 0.75, texture2D(uNoise, face * 0.23 + 0.5).r);
      float limb = sqrt(max(0.0, 1.0 - dot(face, face) * 0.55));
      vec3 moon = mix(vec3(0.96, 0.95, 0.88), vec3(0.6, 0.63, 0.68), seas) * limb;
      col = mix(col, moon, disc);
      col += vec3(0.35, 0.45, 0.75) * (pow(sunDot, 60.0) * 0.3 + pow(sunDot, 600.0) * 0.35) * (1.0 - disc);
    }

    if (dir.y > 0.0) {
      // Project onto a flat ceiling, flattened a little so the horizon does not smear
      vec2 ceiling = dir.xz / (dir.y + 0.16);
      vec2 wind = vec2(uTime * 0.0028, uTime * 0.0011);

      // High, wind-combed cirrus
      vec2 streak = vec2(ceiling.x * 0.11 + ceiling.y * 0.05, ceiling.y * 0.5) + wind * 0.5;
      float wisps = smoothstep(0.5, 0.9, texture2D(uNoise, streak).g * 0.75 + texture2D(uNoise, streak * 3.0).r * 0.25);
      vec3 wispColor = mix(uCloudLit, uCloudRim, pow(sunDot, 4.0));
      col = mix(col, wispColor, wisps * uCirrus * 0.55 * smoothstep(0.04, 0.3, dir.y));

      vec2 uv = ceiling * 0.19 + wind;
      float density = cumulus(uv);
      float alpha = cloudAlpha(density);
      if (alpha > 0.002) {
        // Compare with the density a step toward the sun: less there means this side is lit
        vec2 toSun = normalize(sunDir.xz / (sunDir.y + 0.16) - ceiling + 0.0001);
        float ahead = cumulus(uv + toSun * 0.022);
        float farther = cumulus(uv + toSun * 0.055);
        float light = clamp(0.62 + (density - ahead) * 4.2 + (density - farther) * 2.2, 0.0, 1.0);
        light *= 1.0 - 0.35 * smoothstep(1.0 - uCover + 0.16, 1.0, density); // heavy cores stay darker
        vec3 cloud = mix(uCloudShade, uCloudLit, light);
        // Thin edges near the sun light up: the silver lining
        float thin = 1.0 - smoothstep(0.0, 0.7, alpha);
        cloud += uCloudRim * (pow(sunDot, 9.0) * (0.25 + thin * 0.9));
        float fade = smoothstep(0.015, 0.16, dir.y);
        // Distant clouds sink into the horizon haze
        cloud = mix(uHorizonColor, cloud, smoothstep(0.02, 0.32, dir.y));
        // The cloud thins where the sun shines through it, so the disc stays readable
        float veil = 1.0 - 0.6 * (1.0 - uNight) * smoothstep(0.985, 0.999, sunDot);
        col = mix(col, cloud, alpha * fade * veil * 0.96);
      }
    }

    col = shoulder(col);
    // Dither, so smooth gradients do not band
    col += (hash(vec3(gl_FragCoord.xy, 1.0)) - 0.5) / 255.0;
    // These are display colors; reflections are stored as linear light
    col = mix(col, pow(max(col, 0.0), vec3(2.2)), uLinearOutput);
    gl_FragColor = vec4(col, 1.0);
  }
`;

/** Sky dome with sun or moon, stars and drifting clouds, drawn entirely in one shader. */
export function createSky(uTime) {
  const uniforms = {
    uZenithColor: { value: new THREE.Color() },
    uHorizonColor: { value: new THREE.Color() },
    uSunDir: { value: new THREE.Vector3(0, 1, 0) },
    uSunColor: { value: new THREE.Color() },
    uLinearOutput: { value: 0 },
    uTime,
    uNoise: { value: createNoiseTexture() },
    uCover: { value: 0.5 },
    uCloudLit: { value: new THREE.Color() },
    uCloudShade: { value: new THREE.Color() },
    uCloudRim: { value: new THREE.Color() },
    uCirrus: { value: 0.5 },
    uStars: { value: 0 },
    uNight: { value: 0 },
  };

  const mesh = new THREE.Mesh(
    new THREE.SphereGeometry(310, 32, 20),
    new THREE.ShaderMaterial({
      uniforms,
      vertexShader: VERTEX,
      fragmentShader: FRAGMENT,
      side: THREE.BackSide,
      depthWrite: false,
    })
  );
  // Drawn after the solid scenery, so only pixels that show sky are shaded
  mesh.renderOrder = 100;
  mesh.frustumCulled = false;

  const setMood = (key) => {
    const mood = SKY_MOODS[key];
    const raw = (uniform, hex) => uniform.value.setHex(hex, THREE.LinearSRGBColorSpace);
    raw(uniforms.uCloudLit, mood.lit);
    raw(uniforms.uCloudShade, mood.shade);
    raw(uniforms.uCloudRim, mood.rim);
    uniforms.uCover.value = mood.cover;
    uniforms.uCirrus.value = mood.cirrus;
    uniforms.uStars.value = mood.stars;
    uniforms.uNight.value = mood.night;
  };

  return { mesh, uniforms, setMood };
}
