/**
 * Subtle Fresnel rim light: a mood-colored edge where a surface turns away from view.
 *
 * Chains after any shader patch already on the material, so apply it last.
 *
 * @param {object} rimUniforms shared `{ uRimColor, uRimTint }`: the light added at the edge
 *   (linear, scaled by mood) and the color that bright surfaces shift toward
 * @param {number} strength per-material multiplier
 */
export function attachRimLight(material, rimUniforms, strength = 1.0) {
  const previousCompile = material.onBeforeCompile;
  const previousKey = material.customProgramCacheKey();

  material.onBeforeCompile = (shader, renderer) => {
    previousCompile.call(material, shader, renderer);

    shader.uniforms.uRimColor = rimUniforms.uRimColor;
    shader.uniforms.uRimTint = rimUniforms.uRimTint;
    shader.uniforms.uRimStrength = { value: strength };
    shader.fragmentShader = shader.fragmentShader
      .replace(
        '#include <common>',
        `#include <common>
        uniform vec3 uRimColor;
        uniform vec3 uRimTint;
        uniform float uRimStrength;`
      )
      .replace(
        '#include <opaque_fragment>',
        `{
          // The geometric normal, so normal maps cannot make the thin edge sparkle
          float NdotV = saturate(dot(nonPerturbedNormal, normalize(vViewPosition)));
          float rim = uRimStrength * pow(1.0 - NdotV, 4.0);
          // Added light alone cannot be seen on white marble, so tint the edge as well
          outgoingLight *= mix(vec3(1.0), uRimTint, min(rim, 1.0));
          outgoingLight += uRimColor * rim;
        }
        #include <opaque_fragment>`
      );
  };
  material.customProgramCacheKey = () => `${previousKey}|rim-light`;
  material.userData.batchSafeShader = true;
  material.needsUpdate = true;
  return material;
}
