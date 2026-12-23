import * as THREE from 'three';

const COUNT = 1100;
const NEAR_SHARE = 0.55; // these travel with the viewer, so there are always some close by
const FIELD = 36; // meters: size of the square they fill around the camera

/**
 * Fireflies (jugnu): each one wanders on its own path and flashes on its own rhythm,
 * with long dark pauses. All motion runs on the GPU in one draw call.
 *
 * @param {THREE.Vector3[]} homes places fireflies gather, such as flower heads
 */
export function createFireflies(homes, { uTime, uLinearOutput, fogDensity }) {
  const uniforms = {
    uTime,
    uLinearOutput,
    uFogDensity: fogDensity,
    uStrength: { value: 0 },
    uPixelScale: { value: 600 },
  };

  const positions = new Float32Array(COUNT * 3);
  const seeds = new Float32Array(COUNT * 4);
  const nearFlags = new Float32Array(COUNT);
  for (let i = 0; i < COUNT; i++) {
    // Most gather around flowers; the rest drift anywhere over the park
    let x;
    let y;
    let z;
    const near = i % 20 < NEAR_SHARE * 20;
    if (near) {
      // A position inside one field tile; the shader repeats the tile around the camera
      x = Math.random() * FIELD;
      z = Math.random() * FIELD;
      y = 0.95 + Math.pow(Math.random(), 1.4) * 2.3;
    } else if (i % 3) {
      const home = homes[Math.floor(Math.random() * homes.length)];
      x = home.x + (Math.random() - 0.5) * 2;
      z = home.z + (Math.random() - 0.5) * 2;
      y = home.y + 0.1 + Math.pow(Math.random(), 1.6) * 1.6;
    } else {
      const a = Math.random() * Math.PI * 2;
      const r = 8 + Math.sqrt(Math.random()) * 68;
      x = Math.cos(a) * r;
      z = Math.sin(a) * r;
      y = 0.5 + Math.random() * 3.2;
    }
    positions.set([x, y, z], i * 3);
    nearFlags[i] = near ? 1 : 0;
    seeds.set([Math.random(), Math.random(), Math.random(), Math.random()], i * 4);
  }

  const geometry = new THREE.BufferGeometry();
  geometry.setAttribute('position', new THREE.BufferAttribute(positions, 3));
  geometry.setAttribute('aSeed', new THREE.BufferAttribute(seeds, 4));
  geometry.setAttribute('aNear', new THREE.BufferAttribute(nearFlags, 1));

  const material = new THREE.ShaderMaterial({
    uniforms,
    transparent: true,
    depthWrite: false,
    blending: THREE.AdditiveBlending,
    vertexShader: /* glsl */ `
      attribute vec4 aSeed;
      attribute float aNear;
      uniform float uTime;
      uniform float uStrength;
      uniform float uPixelScale;
      uniform float uFogDensity;
      varying float vGlow;
      varying float vWarmth;

      void main() {
        float t = uTime * (0.55 + aSeed.x * 0.6);
        vec4 s = aSeed * 6.2831;
        // Two slow loops of different size give a looping, hesitant flight
        vec3 wander = vec3(
          sin(t * 0.53 + s.x) * 0.9 + sin(t * 1.37 + s.y) * 0.28,
          sin(t * 0.71 + s.z) * 0.32 + sin(t * 1.93 + s.w) * 0.11,
          cos(t * 0.47 + s.y) * 0.9 + cos(t * 1.51 + s.z) * 0.28
        );
        vec3 home = position;
        float inField = 1.0;
        if (aNear > 0.5) {
          home.xz = cameraPosition.xz + mod(position.xz - cameraPosition.xz, ${FIELD}.0) - ${FIELD / 2}.0;
          // Fade at the tile edge, over water-free high views and beyond the park
          vec2 edge = abs(home.xz - cameraPosition.xz);
          inField = (1.0 - smoothstep(${FIELD / 2 - 5}.0, ${FIELD / 2}.0, max(edge.x, edge.y)))
            * (1.0 - smoothstep(12.0, 30.0, cameraPosition.y))
            * (1.0 - smoothstep(76.0, 84.0, length(home.xz)));
        }
        vec3 world = home + wander;
        world.y = max(world.y, 0.25);

        // A flash rises quickly, lingers, fades, then the firefly goes dark
        float cycle = fract(uTime / (2.2 + aSeed.y * 3.8) + aSeed.z);
        float flash = smoothstep(0.0, 0.07, cycle) * (1.0 - smoothstep(0.22, 0.66, cycle));
        float glow = 0.1 + 0.9 * flash;

        vec4 view = viewMatrix * vec4(world, 1.0);
        float dist = max(0.1, -view.z);
        float fog = uFogDensity * dist;
        float pixels = (0.2 + 0.12 * aSeed.w) * (0.55 + 0.45 * flash) * uPixelScale / dist;
        // Far ones keep a minimum size and dim instead, so they do not sparkle
        float fade = clamp(pixels / 3.0, 0.3, 1.0) * smoothstep(0.4, 1.4, dist);
        gl_PointSize = clamp(pixels, 3.0, 90.0);
        gl_Position = projectionMatrix * view;
        vGlow = glow * uStrength * fade * inField * exp(-fog * fog * 0.5);
        vWarmth = aSeed.w;
      }
    `,
    fragmentShader: /* glsl */ `
      uniform float uLinearOutput;
      varying float vGlow;
      varying float vWarmth;

      void main() {
        float d = length(gl_PointCoord - 0.5) * 2.0;
        if (d > 1.0 || vGlow < 0.004) discard;
        float core = 1.0 - smoothstep(0.06, 0.24, d);
        float halo = exp(-d * d * 5.0) * (1.0 - d);
        vec3 color = mix(vec3(0.68, 1.0, 0.22), vec3(1.0, 0.84, 0.28), vWarmth);
        color = mix(color, vec3(1.0, 1.0, 0.82), core);
        color = mix(color, pow(color, vec3(2.2)), uLinearOutput);
        gl_FragColor = vec4(color, min(1.0, core + halo * 0.85) * vGlow);
      }
    `,
  });

  const points = new THREE.Points(geometry, material);
  points.frustumCulled = false;
  points.renderOrder = 4;

  // Size in pixels depends on the target being drawn (screen, reflection or bloom)
  const viewport = new THREE.Vector4();
  points.onBeforeRender = (renderer, scene, camera) => {
    renderer.getCurrentViewport(viewport);
    uniforms.uPixelScale.value = viewport.w * 0.5 * camera.projectionMatrix.elements[5];
    material.uniformsNeedUpdate = true;
  };

  return { points, uniforms };
}
