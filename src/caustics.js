/**
 * Animated sunlit water caustics for the floors under the fountain pool and lagoons.
 *
 * Caustics multiply the light a floor already receives, so they take the color of the
 * current mood and vanish wherever the floor is in shadow.
 */

const CAUSTIC_FUNCTION = /* glsl */ `
  uniform float uTime;

  // Bright wandering network of focused light, 0 in the dark cells up to about 1
  float caustics(vec2 p) {
    vec2 q = mod(p * 6.2831853, 6.2831853) - 250.0;
    vec2 i = q;
    float sum = 1.0;
    const float INTENSITY = 0.005;
    for (int n = 0; n < 4; n++) {
      float t = uTime * 0.45 * (1.0 - 3.5 / float(n + 1));
      i = q + vec2(cos(t - i.x) + sin(t + i.y), sin(t - i.y) + cos(t + i.x));
      sum += 1.0 / length(vec2(q.x / (sin(i.x + t) / INTENSITY), q.y / (cos(i.y + t) / INTENSITY)));
    }
    float c = 1.17 - pow(sum / 4.0, 1.4);
    return clamp(pow(abs(c), 7.0), 0.0, 1.0);
  }
`;

/** Chains a shader patch after any patch already on the material. */
function patchShader(material, key, patch) {
  const previousCompile = material.onBeforeCompile;
  const previousKey = material.customProgramCacheKey();

  material.onBeforeCompile = (shader, renderer) => {
    previousCompile.call(material, shader, renderer);
    shader.vertexShader = shader.vertexShader
      .replace('#include <common>', '#include <common>\nvarying vec3 vFloorPos;')
      .replace(
        '#include <begin_vertex>',
        '#include <begin_vertex>\nvFloorPos = (modelMatrix * vec4(position, 1.0)).xyz;'
      );
    shader.fragmentShader = shader.fragmentShader.replace(
      '#include <common>',
      '#include <common>\nvarying vec3 vFloorPos;'
    );
    patch(shader);
  };
  material.customProgramCacheKey = () => `${previousKey}|${key}`;
  material.needsUpdate = true;
  return material;
}

/** Distance in meters from a point inside a crescent lagoon to its nearest edge. */
function lagoonShoreFunction(arcs) {
  const distances = arcs.map(
    ({ angleCenter, halfAngle, rInner, rOuter }) =>
      `min(min(r - ${rInner.toFixed(3)}, ${rOuter.toFixed(3)} - r), ` +
      `(${halfAngle.toFixed(4)} - abs(a - ${angleCenter.toFixed(4)})) * r)`
  );
  return /* glsl */ `
    float shoreDistance(vec2 p) {
      float r = length(p);
      float a = atan(p.y, p.x);
      return max(0.0, ${distances.reduce((all, d) => `max(${all}, ${d})`)});
    }
  `;
}

/** Turquoise mosaic tiles with caustics, for the fountain basin floor. */
export function attachTiledCausticFloor(material, uTime) {
  return patchShader(material, 'tiled-caustics', (shader) => {
    shader.uniforms.uTime = uTime;
    shader.fragmentShader = shader.fragmentShader
      .replace('#include <common>', `#include <common>\n${CAUSTIC_FUNCTION}`)
      .replace(
        '#include <map_fragment>',
        `#include <map_fragment>
        {
          vec2 tile = vFloorPos.xz / 0.32;
          vec2 edge = abs(fract(tile) - 0.5);
          vec2 blur = fwidth(tile);
          // Grout lines fade out before they are thin enough to shimmer
          float grout = max(
            smoothstep(0.44 - blur.x, 0.44 + blur.x, edge.x),
            smoothstep(0.44 - blur.y, 0.44 + blur.y, edge.y)
          ) * (1.0 - smoothstep(0.15, 0.6, max(blur.x, blur.y)));
          float shade = fract(sin(dot(floor(tile), vec2(12.9898, 78.233))) * 43758.5453);
          diffuseColor.rgb *= 0.85 + 0.35 * shade;
          diffuseColor.rgb = mix(diffuseColor.rgb, vec3(0.42, 0.68, 0.68), grout * 0.55);
        }`
      )
      .replace(
        '#include <lights_fragment_end>',
        `#include <lights_fragment_end>
        {
          float light = caustics(vFloorPos.xz / 2.3);
          reflectedLight.directDiffuse *= 1.0 + light * 4.5;
          reflectedLight.indirectDiffuse *= 1.0 + light * 1.6;
        }`
      );
  });
}

/** Sandy turquoise lagoon bed: pale and lit by caustics at the shore, deep in the middle. */
export function attachLagoonBedCaustics(material, uTime, arcs) {
  return patchShader(material, 'lagoon-bed', (shader) => {
    shader.uniforms.uTime = uTime;
    shader.fragmentShader = shader.fragmentShader
      .replace(
        '#include <common>',
        `#include <common>\n${CAUSTIC_FUNCTION}\n${lagoonShoreFunction(arcs)}`
      )
      .replace(
        '#include <map_fragment>',
        `#include <map_fragment>
        float depth = smoothstep(0.5, 3.6, shoreDistance(vFloorPos.xz));
        diffuseColor.rgb = mix(diffuseColor.rgb, vec3(0.008, 0.07, 0.09), depth);`
      )
      .replace(
        '#include <lights_fragment_end>',
        `#include <lights_fragment_end>
        {
          float light = caustics(vFloorPos.xz / 2.8) * (1.0 - depth);
          reflectedLight.directDiffuse *= 1.0 + light * 4.0;
          reflectedLight.indirectDiffuse *= 1.0 + light * 1.8;
        }`
      );
  });
}

/** Makes lagoon water clear near the shore so the bed below shows through. */
export function attachShallowClarity(material, arcs) {
  return patchShader(material, 'shallow-clarity', (shader) => {
    shader.fragmentShader = shader.fragmentShader
      .replace('#include <common>', `#include <common>\n${lagoonShoreFunction(arcs)}`)
      .replace(
        '#include <map_fragment>',
        `#include <map_fragment>
        diffuseColor.a *= mix(0.3, 1.0, smoothstep(0.6, 3.2, shoreDistance(vFloorPos.xz)));`
      );
  });
}
