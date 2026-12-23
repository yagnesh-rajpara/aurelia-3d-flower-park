import * as THREE from 'three';

/**
 * Fakes sunlight passing through thin petals and leaves. The glow appears only when
 * the camera faces the sun, on surfaces lit from behind, and wraps softly past the
 * light/shadow edge. It replaces no existing lighting, so front-lit views are unchanged.
 *
 * Wraps any shader patch already on the material (such as wind), so apply it last.
 *
 * @param {object} sunUniforms shared `{ uSunDirection, uSunRadiance }`, in world space
 * @param {number} options.strength transmitted light relative to front-lit diffuse
 * @param {number} options.tint hex color sunlight picks up inside the petal or leaf
 * @param {number} options.baseThickness 0..1 glow left at the petal base (uv.y = 0);
 *   1 means uniform thickness
 */
export function attachBacklitGlow(
  material,
  sunUniforms,
  { strength = 1.0, tint = 0xffdcae, baseThickness = 0.3 } = {}
) {
  const previousCompile = material.onBeforeCompile;
  const previousKey = material.customProgramCacheKey();

  material.onBeforeCompile = (shader, renderer) => {
    previousCompile.call(material, shader, renderer);

    shader.uniforms.uSunDirection = sunUniforms.uSunDirection;
    shader.uniforms.uSunRadiance = sunUniforms.uSunRadiance;
    shader.uniforms.uGlowTint = { value: new THREE.Color(tint).multiplyScalar(strength) };
    shader.uniforms.uGlowBase = { value: baseThickness };

    shader.fragmentShader = shader.fragmentShader
      .replace(
        '#include <common>',
        `#include <common>
        uniform vec3 uSunDirection;
        uniform vec3 uSunRadiance;
        uniform vec3 uGlowTint;
        uniform float uGlowBase;`
      )
      .replace(
        '#include <lights_fragment_end>',
        `#include <lights_fragment_end>
        {
          vec3 sunDir = normalize((viewMatrix * vec4(uSunDirection, 0.0)).xyz);
          vec3 viewRay = -normalize(vViewPosition);

          // 1 when looking straight into the sun, 0 from the side or with the sun behind
          float facingSun = pow(saturate(dot(viewRay, sunDir)), 3.0);

          // The normal faces the camera, so light from behind gives a negative dot
          const float WRAP = 0.45;
          float through = saturate((WRAP - dot(normal, sunDir)) / (1.0 + WRAP));

          float thinness = mix(uGlowBase, 1.0, smoothstep(0.0, 0.75, vMapUv.y));
          // Crossing the whole petal filters light more than reflecting off it, so the
          // glow is more saturated than the surface color
          vec3 transmitted = pow(diffuseColor.rgb, vec3(1.6));
          reflectedLight.directDiffuse += BRDF_Lambert(transmitted)
            * uSunRadiance * uGlowTint * (facingSun * through * thinness);
        }`
      );
  };
  material.customProgramCacheKey = () => `${previousKey}|backlit-glow`;
  material.needsUpdate = true;
  return material;
}
