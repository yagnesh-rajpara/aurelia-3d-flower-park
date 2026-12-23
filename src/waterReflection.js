import * as THREE from 'three';
import { Reflector } from 'three/examples/jsm/objects/Reflector.js';

// From high above, water reflects almost nothing but sky, so the pass fades out and stops
const FADE_START_HEIGHT = 35;
const FADE_END_HEIGHT = 55;

/**
 * Renders one mirror image of the scene for all water surfaces at the same height.
 *
 * three's Reflector supplies the mirrored camera and render target. It is driven by
 * hand instead of being added to the scene, so several surfaces share one pass and
 * keep their own water materials, which sample the image through `uniforms`.
 */
export class PlanarReflection {
  /**
   * @param {object} options
   * @param {number} options.height world-space water level
   * @param {THREE.Mesh[]} options.surfaces water meshes that show this reflection
   * @param {(hide: (object: THREE.Object3D) => void) => void} options.hideFromMirror
   *   hides objects that the mirror image does not need
   */
  constructor({ height, surfaces, hideFromMirror }) {
    this.height = height;
    this.surfaces = surfaces;
    this.hideFromMirror = hideFromMirror;
    this.resolutionScale = 0.5;

    this.reflector = new Reflector(new THREE.PlaneGeometry(1, 1), { clipBias: 0.003 });
    this.reflector.rotation.x = -Math.PI / 2;
    this.reflector.position.y = height;
    this.reflector.updateMatrixWorld(true);
    this._worldToReflector = this.reflector.matrixWorld.clone().invert();

    this.uniforms = {
      tReflection: { value: this.reflector.getRenderTarget().texture },
      uReflectionMatrix: { value: new THREE.Matrix4() },
      uReflectionStrength: { value: 0 },
    };

    this._frustum = new THREE.Frustum();
    this._viewProjection = new THREE.Matrix4();
    this._size = new THREE.Vector2();
    this._hidden = [];
    this._hide = (object) => {
      if (!object.visible) return;
      object.visible = false;
      this._hidden.push(object);
    };
  }

  /** Call before the main render. Does nothing when no surface can be seen. */
  update(renderer, scene, camera) {
    camera.updateMatrixWorld();
    const above = camera.position.y - this.height;
    const fade = 1 - THREE.MathUtils.smoothstep(above, FADE_START_HEIGHT, FADE_END_HEIGHT);
    const strength = this.resolutionScale > 0 && above > 0 ? fade : 0;
    this.uniforms.uReflectionStrength.value = strength;
    if (strength === 0 || !this._isInView(camera)) return;

    renderer.getDrawingBufferSize(this._size).multiplyScalar(this.resolutionScale).ceil();
    this.reflector.getRenderTarget().setSize(this._size.x, this._size.y);

    // The water must not sample the image while it is being drawn
    this.surfaces.forEach(this._hide);
    this.hideFromMirror?.(this._hide);
    this.reflector.onBeforeRender(renderer, scene, camera);
    for (const object of this._hidden) object.visible = true;
    this._hidden.length = 0;

    this.uniforms.uReflectionMatrix.value.multiplyMatrices(
      this.reflector.material.uniforms.textureMatrix.value,
      this._worldToReflector
    );
  }

  _isInView(camera) {
    this._viewProjection.multiplyMatrices(camera.projectionMatrix, camera.matrixWorldInverse);
    this._frustum.setFromProjectionMatrix(this._viewProjection);
    return this.surfaces.some((surface) => this._frustum.intersectsObject(surface));
  }

  dispose() {
    this.reflector.geometry.dispose();
    this.reflector.dispose();
  }
}

/** Shared by every water shader that shows a reflection. */
export const REFLECTION_PARS_FRAGMENT = /* glsl */ `
  uniform sampler2D tReflection;
  uniform mat4 uReflectionMatrix;
  uniform float uReflectionStrength;

  // Linear color of the mirrored scene, shifted by a small ripple slope
  vec3 sampleReflection(vec3 worldPos, vec2 ripple) {
    vec4 p = uReflectionMatrix * vec4(worldPos, 1.0);
    return texture2D(tReflection, clamp(p.xy / p.w + ripple, 0.001, 0.999)).rgb;
  }

  // Schlick-style: faint looking straight down, near mirror at grazing angles
  float reflectionAmount(float cosView) {
    return uReflectionStrength * (0.1 + 0.82 * pow(1.0 - clamp(cosView, 0.0, 1.0), 2.6));
  }
`;

/** Adds the reflection to a lit water material, keeping its color, shadows and highlights. */
export function attachReflection(material, reflection, uTime) {
  material.onBeforeCompile = (shader) => {
    Object.assign(shader.uniforms, reflection.uniforms, { uTime });

    shader.vertexShader = shader.vertexShader
      .replace('#include <common>', '#include <common>\nvarying vec3 vWaterWorldPos;')
      .replace(
        '#include <begin_vertex>',
        '#include <begin_vertex>\nvWaterWorldPos = (modelMatrix * vec4(position, 1.0)).xyz;'
      );

    shader.fragmentShader = shader.fragmentShader
      .replace(
        '#include <common>',
        `#include <common>
        varying vec3 vWaterWorldPos;
        uniform float uTime;
        ${REFLECTION_PARS_FRAGMENT}`
      )
      .replace(
        '#include <opaque_fragment>',
        `{
          vec2 w = vWaterWorldPos.xz;
          vec2 slope = vec2(
            sin(w.x * 1.9 + w.y * 0.8 + uTime * 0.9) + 0.6 * sin(w.y * 4.3 - w.x * 1.3 - uTime * 1.5),
            sin(w.y * 2.2 - w.x * 0.7 - uTime * 0.8) + 0.6 * sin(w.x * 3.9 + w.y * 1.7 + uTime * 1.3)
          );
          vec3 toCamera = cameraPosition - vWaterWorldPos;
          float dist = length(toCamera);
          // Ripples cover less of the screen as the water gets farther away
          vec2 ripple = slope * vec2(0.0035, 0.007) * min(1.0, 14.0 / dist);
          float amount = reflectionAmount(toCamera.y / dist);
          outgoingLight = mix(outgoingLight, sampleReflection(vWaterWorldPos, ripple), amount);
          diffuseColor.a = mix(diffuseColor.a, 1.0, amount);
        }
        #include <opaque_fragment>`
      );
  };
  material.customProgramCacheKey = () => 'lagoon-reflection';
  return material;
}
