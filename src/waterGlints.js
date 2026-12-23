import * as THREE from 'three';

/** Uniforms shared by all glint surfaces. */
export function createGlintUniforms(sunUniforms, uTime) {
  return { ...sunUniforms, uTime, uGlintStrength: { value: 1 } };
}

/** Additive layer of tiny twinkling sun glints lying on a water surface. */
export function createWaterGlints(waterMesh, uniforms) {
  const material = new THREE.ShaderMaterial({
    uniforms,
    transparent: true,
    depthWrite: false,
    blending: THREE.AdditiveBlending,
    polygonOffset: true,
    polygonOffsetFactor: -2,
    polygonOffsetUnits: -2,
    vertexShader: /* glsl */ `
      varying vec3 vWorldPos;
      void main() {
        vec4 world = modelMatrix * vec4(position, 1.0);
        vWorldPos = world.xyz;
        gl_Position = projectionMatrix * viewMatrix * world;
      }
    `,
    fragmentShader: /* glsl */ `
      uniform vec3 uSunDirection;
      uniform vec3 uSunRadiance;
      uniform float uTime;
      uniform float uGlintStrength;
      varying vec3 vWorldPos;

      vec3 hash3(vec2 p) {
        vec3 q = vec3(dot(p, vec2(127.1, 311.7)), dot(p, vec2(269.5, 183.3)), dot(p, vec2(419.2, 371.9)));
        return fract(sin(q) * 43758.5453);
      }

      void main() {
        vec2 grid = vWorldPos.xz / 0.36;
        vec2 cell = floor(grid);
        vec3 h = hash3(cell);
        if (h.z < 0.72) discard;

        float twinkle = pow(max(0.0, sin(uTime * (1.6 + h.x * 2.4) + h.y * 6.2831)), 8.0);
        float spot = 1.0 - smoothstep(0.05, 0.16, length(fract(grid) - 0.25 - 0.5 * h.xy));

        vec3 toCamera = cameraPosition - vWorldPos;
        float dist = length(toCamera);
        // Brightest along the line where the water mirrors the sun
        vec3 mirrored = reflect(-toCamera / dist, vec3(0.0, 1.0, 0.0));
        float path = 0.35 + 0.65 * pow(max(dot(mirrored, uSunDirection), 0.0), 6.0);

        float light = twinkle * spot * path * uGlintStrength * (1.0 - smoothstep(28.0, 60.0, dist));
        if (light < 0.01) discard;
        gl_FragColor = vec4(uSunRadiance * light * 2.2, 1.0);
      }
    `,
  });
  const glints = new THREE.Mesh(waterMesh.geometry, material);
  glints.position.copy(waterMesh.position);
  glints.position.y += 0.003;
  glints.rotation.copy(waterMesh.rotation);
  glints.renderOrder = 1;
  glints.userData.isGlint = true;
  return glints;
}
