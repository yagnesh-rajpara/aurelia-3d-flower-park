import * as THREE from 'three';
import { UnrealBloomPass } from 'three/examples/jsm/postprocessing/UnrealBloomPass.js';
import { FullScreenQuad } from 'three/examples/jsm/postprocessing/Pass.js';

/**
 * Bloom for chosen objects only.
 *
 * A luminance threshold cannot tell a lantern from sunlit marble, so the glow is made
 * from a second, half-resolution image that holds just the emitters. Solid scenery is
 * drawn black there, to hide emitters behind it. The blurred result is added on top of
 * the normal frame, which is left exactly as it was.
 */
export class SelectiveBloom {
  /**
   * @param {object} options
   * @param {(object: THREE.Object3D) => boolean} options.isEmitter
   * @param {THREE.Material[]} options.lampMaterials emissive materials that must bloom
   *   only by their own light, not by the sunlight falling on them
   * @param {(object: THREE.Object3D) => boolean} options.ignore objects too costly or
   *   too small to matter as occluders
   */
  constructor(renderer, scene, { isEmitter, ignore, lampMaterials }) {
    this.lamps = lampMaterials.map((material) => ({ material, color: new THREE.Color() }));
    this.renderer = renderer;
    this.scene = scene;
    this.enabled = true;

    this.pass = new UnrealBloomPass(new THREE.Vector2(512, 512), 0.9, 0.55, 0.6);
    this.source = new THREE.WebGLRenderTarget(1, 1, { type: THREE.HalfFloatType });
    this._size = new THREE.Vector2();
    this._width = 0;
    this._height = 0;

    this.hidden = [];
    this.occluders = [];
    const black = new Map();
    const blackFor = (material) => {
      // Cut-out foliage must keep its holes
      const map = material.alphaTest > 0 ? material.map : null;
      const key = `${map?.uuid}|${material.side}`;
      if (!black.has(key)) {
        black.set(
          key,
          new THREE.MeshBasicMaterial({
            color: 0x000000,
            map,
            alphaTest: map ? material.alphaTest : 0,
            side: material.side,
            fog: false,
          })
        );
      }
      return black.get(key);
    };

    scene.traverse((object) => {
      if (!object.isMesh && !object.isPoints && !object.isLine) return;
      if (isEmitter(object)) return;
      const { material } = object;
      const solid =
        object.isMesh && !ignore(object) && !material.transparent && !material.isShaderMaterial;
      if (solid) this.occluders.push({ object, black: blackFor(material), original: material });
      else this.hidden.push(object);
    });

    this.composite = new FullScreenQuad(
      new THREE.ShaderMaterial({
        uniforms: { tBloom: { value: null } },
        // Screen blend, so glow over bright surfaces rolls off instead of clipping
        blending: THREE.CustomBlending,
        blendSrc: THREE.OneMinusDstColorFactor,
        blendDst: THREE.OneFactor,
        transparent: true,
        depthTest: false,
        depthWrite: false,
        vertexShader: /* glsl */ `
          varying vec2 vUv;
          void main() {
            vUv = uv;
            gl_Position = vec4(position.xy, 0.0, 1.0);
          }
        `,
        fragmentShader: /* glsl */ `
          uniform sampler2D tBloom;
          varying vec2 vUv;
          void main() {
            vec3 glow = texture2D(tBloom, vUv).rgb;
            // Soft roll-off, then to display color, without ever clipping to a hard disc
            gl_FragColor = vec4(pow(1.0 - exp(-glow), vec3(1.0 / 2.2)) * min(1.0, dot(glow, vec3(2.0))), 1.0);
          }
        `,
      })
    );
  }

  /** Call right after the main render. */
  render(camera) {
    if (!this.enabled) return;
    const { renderer, scene } = this;

    renderer.getDrawingBufferSize(this._size).multiplyScalar(0.5).ceil();
    if (this._size.x !== this._width || this._size.y !== this._height) {
      this._width = this._size.x;
      this._height = this._size.y;
      this.source.setSize(this._width, this._height);
      this.pass.setSize(this._width, this._height);
    }

    const restore = [];
    for (const object of this.hidden) {
      if (!object.visible) continue;
      object.visible = false;
      restore.push(object);
    }
    for (const entry of this.occluders) entry.object.material = entry.black;
    const density = scene.fog.density;
    scene.fog.density = 0;

    for (const lamp of this.lamps) {
      lamp.color.copy(lamp.material.color);
      lamp.material.color.setScalar(0);
    }

    renderer.setRenderTarget(this.source);
    renderer.render(scene, camera);

    scene.fog.density = density;
    for (const lamp of this.lamps) lamp.material.color.copy(lamp.color);
    for (const entry of this.occluders) entry.object.material = entry.original;
    for (const object of restore) object.visible = true;

    const { autoClear } = renderer;
    renderer.autoClear = false;
    this.pass.render(renderer, null, this.source, 0, false);
    this.composite.material.uniforms.tBloom.value = this.pass.renderTargetsHorizontal[0].texture;
    renderer.setRenderTarget(null);
    this.composite.render(renderer);
    renderer.autoClear = autoClear;
  }

  dispose() {
    this.pass.dispose();
    this.source.dispose();
    this.composite.material.dispose();
    this.composite.dispose();
  }
}
