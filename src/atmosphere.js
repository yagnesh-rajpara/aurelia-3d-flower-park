import * as THREE from 'three';

const MIST_INNER_RADIUS = 54;
const MIST_OUTER_RADIUS = 86;
// Stacked translucent sheets read as a volume when seen from near ground level
const MIST_LAYERS = [0.22, 0.55, 0.95, 1.45];

/**
 * Low drifting mist over the lagoons and the outer meadow, on top of the scene's FogExp2.
 *
 * It shares the fog color object, so it follows every mood (and the linear-light
 * conversion used while drawing reflections) without extra work.
 */
export function createGroundMist({ fogColor, uTime, lagoons }) {
  const uniforms = {
    uMistColor: { value: fogColor },
    uMistOpacity: { value: 0 },
    uTime,
  };
  const lagoonBoost = lagoons
    .map(
      ({ angleCenter, halfAngle }) =>
        `boost = max(boost, 1.0 - smoothstep(${(halfAngle - 0.08).toFixed(3)}, ` +
        `${(halfAngle + 0.2).toFixed(3)}, abs(a - ${angleCenter.toFixed(4)})));`
    )
    .join('\n');

  const material = new THREE.ShaderMaterial({
    uniforms,
    transparent: true,
    depthWrite: false,
    side: THREE.DoubleSide,
    vertexShader: /* glsl */ `
      varying vec3 vWorldPos;
      void main() {
        vec4 world = modelMatrix * vec4(position, 1.0);
        vWorldPos = world.xyz;
        gl_Position = projectionMatrix * viewMatrix * world;
      }
    `,
    fragmentShader: /* glsl */ `
      uniform vec3 uMistColor;
      uniform float uMistOpacity;
      uniform float uTime;
      varying vec3 vWorldPos;

      float hash(vec2 p) {
        return fract(sin(dot(p, vec2(127.1, 311.7))) * 43758.5453);
      }
      float noise(vec2 p) {
        vec2 i = floor(p);
        vec2 f = fract(p);
        f = f * f * (3.0 - 2.0 * f);
        return mix(mix(hash(i), hash(i + vec2(1.0, 0.0)), f.x),
                   mix(hash(i + vec2(0.0, 1.0)), hash(i + vec2(1.0, 1.0)), f.x), f.y);
      }

      void main() {
        vec2 p = vWorldPos.xz;
        float r = length(p);
        float a = atan(p.y, p.x);

        float boost = 0.0;
        ${lagoonBoost}

        // Each height drifts its own way, so the sheets never line up
        vec2 drift = vec2(uTime * 0.35, -uTime * 0.21) * (0.6 + vWorldPos.y);
        float n = noise((p + drift) * 0.11 + vWorldPos.y * 7.0) * 0.65
                + noise((p - drift) * 0.29) * 0.35;
        float patches = smoothstep(0.28, 0.72, n);

        float band = smoothstep(${MIST_INNER_RADIUS}.0, 63.0, r)
                   * (1.0 - smoothstep(74.0, ${MIST_OUTER_RADIUS}.0, r));

        vec3 toCamera = cameraPosition - vWorldPos;
        float dist = length(toCamera);
        // Thicker along grazing sight lines, and never a wall right in front of the eye
        float depthLook = mix(1.0, 0.3, smoothstep(0.08, 0.7, abs(toCamera.y) / dist));
        float nearFade = smoothstep(2.0, 14.0, dist);

        float alpha = uMistOpacity * patches * band * mix(0.6, 1.0, boost) * depthLook * nearFade;
        // Mist scatters more light than distant haze, which also keeps it visible at night
        gl_FragColor = vec4(mix(uMistColor, vec3(0.86, 0.9, 1.0), 0.28), min(alpha, 0.75));
      }
    `,
  });

  const geometry = new THREE.RingGeometry(MIST_INNER_RADIUS, MIST_OUTER_RADIUS, 96, 1);
  geometry.rotateX(-Math.PI / 2);

  const group = new THREE.Group();
  for (const height of MIST_LAYERS) {
    const sheet = new THREE.Mesh(geometry, material);
    sheet.position.y = height;
    sheet.renderOrder = 2;
    group.add(sheet);
  }
  return { group, uniforms };
}

/**
 * Soft glow around every lantern globe, drawn as camera-facing quads in one draw call.
 *
 * @param {THREE.Vector3[]} positions globe centers
 * @param {object} uLinearOutput 1 while drawing into a reflection, which holds linear light
 */
export function createLampHalos(positions, { fogDensity, uLinearOutput }) {
  const uniforms = {
    uHaloColor: { value: new THREE.Color(0xffb45e) },
    uHaloStrength: { value: 0 },
    uHaloFogDensity: fogDensity,
    uLinearOutput,
  };

  const quad = new THREE.PlaneGeometry(1, 1);
  const geometry = new THREE.InstancedBufferGeometry();
  geometry.index = quad.index;
  geometry.setAttribute('position', quad.attributes.position);
  geometry.setAttribute('uv', quad.attributes.uv);
  geometry.setAttribute(
    'aCenter',
    new THREE.InstancedBufferAttribute(new Float32Array(positions.flatMap((p) => p.toArray())), 3)
  );
  geometry.instanceCount = positions.length;

  const material = new THREE.ShaderMaterial({
    uniforms,
    transparent: true,
    depthWrite: false,
    // Screen blend (src * (1 - dst) + dst) brightens without ever clipping
    blending: THREE.CustomBlending,
    blendSrc: THREE.OneMinusDstColorFactor,
    blendDst: THREE.OneFactor,
    vertexShader: /* glsl */ `
      attribute vec3 aCenter;
      uniform float uHaloFogDensity;
      varying vec2 vUv;
      varying float vVisibility;
      void main() {
        vUv = uv;
        vec4 view = viewMatrix * vec4(aCenter, 1.0);
        float dist = length(view.xyz);
        float fog = uHaloFogDensity * dist;
        vVisibility = exp(-fog * fog) * smoothstep(0.6, 2.5, dist);
        // Pull toward the eye so the globe itself does not cut the halo in half
        view.xyz *= max(0.0, dist - 0.5) / max(dist, 0.001);
        view.xy += position.xy * 3.2 * max(0.0, dist - 0.5) / max(dist, 0.001);
        gl_Position = projectionMatrix * view;
      }
    `,
    fragmentShader: /* glsl */ `
      uniform vec3 uHaloColor;
      uniform float uHaloStrength;
      uniform float uLinearOutput;
      varying vec2 vUv;
      varying float vVisibility;
      void main() {
        float d = length(vUv - 0.5) * 2.0;
        float edge = max(0.0, 1.0 - d);
        float glow = 0.75 * exp(-d * d * 22.0) + 0.3 * edge * edge;
        vec3 color = uHaloColor;
        color = mix(color, pow(color, vec3(2.2)), uLinearOutput);
        gl_FragColor = vec4(color * min(1.0, glow * uHaloStrength * vVisibility), 1.0);
      }
    `,
  });

  const mesh = new THREE.Mesh(geometry, material);
  mesh.frustumCulled = false;
  mesh.renderOrder = 3;
  const setScreenBlend = (on) => {
    material.blendSrc = on ? THREE.OneMinusDstColorFactor : THREE.OneFactor;
  };
  return { mesh, uniforms, setScreenBlend };
}
