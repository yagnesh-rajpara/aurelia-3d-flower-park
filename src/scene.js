import * as THREE from 'three';
import { OrbitControls } from 'three/examples/jsm/controls/OrbitControls.js';
import {
  createPetalTexture,
  createPetalNormalTexture,
  createCarvedMarbleNormalTexture,
  createWoodSlatTextures,
  createGrassTextures,
  createFoliageTexture,
  createIvyLeafClusterTexture,
  createStonePathTextures,
  createSoilTexture,
  createSoilRoughnessTexture,
  createWaterRippleTexture,
  createSoftGlowTexture,
  createBarkTexture,
  createPlazaMarbleTexture,
  createPlazaRoughnessTexture,
  createWetMarbleRoughnessTexture,
  createContactShadowTexture,
} from './textures.js';
import { createFlowerSpeciesLibrary, attachWindShader } from './flowerGeometries.js';
import { SelectiveBloom } from './bloom.js';
import { createGlintUniforms, createWaterGlints } from './waterGlints.js';
import { createGroundMist, createLampHalos } from './atmosphere.js';
import { attachRimLight } from './rimLight.js';
import { createSky } from './sky.js';
import { Butterflies } from './butterflies.js';
import { createFireflies } from './fireflies.js';
import { HeroFlowers } from './heroFlowers.js';
import { attachBacklitGlow } from './translucency.js';
import { PlanarReflection, REFLECTION_PARS_FRAGMENT, attachReflection } from './waterReflection.js';
import { attachTiledCausticFloor, attachLagoonBedCaustics, attachShallowClarity } from './caustics.js';
import { batchStaticScenery } from './staticBatching.js';
import { WalkCollision } from './walkCollision.js';
import { createFlowerLod } from './flowerLod.js';
import {
  PARK_METRICS,
  LAGOON_ARCS,
  isInsideLagoon,
  generateParkFlowers,
  CAMERA_PRESETS,
  SPECIES_VIEWPOINTS,
} from './parkLayout.js';

/**
 * Injects world-space 3D procedural fBM noise (and optional elongated veining)
 * into a MeshStandardMaterial albedo so large surfaces never look flat or tiled.
 */
function attachWorldFbmNoise(
  material,
  {
    cacheKey,
    scale = 0.5,
    strength = 0.1,
    tintLow = new THREE.Color(0x9ea59d),
    tintHigh = new THREE.Color(0xffffff),
    stretch = new THREE.Vector3(1, 1, 1),
    veinStrength = 0.0,
    veinScale = 1.6,
    veinColor = new THREE.Color(0x8e8679),
    heightMin = 0.0,
    heightMax = 1.0,
    heightWarmth = 0.0,
    heightColor = new THREE.Color(0x7c9c4e),
  } = {}
) {
  const key = cacheKey || `fbm-${scale}-${strength}-${veinStrength}-${heightWarmth}`;
  material.customProgramCacheKey = () => key;

  material.onBeforeCompile = (shader) => {
    shader.uniforms.uFbmScale = { value: scale };
    shader.uniforms.uFbmStrength = { value: strength };
    shader.uniforms.uFbmTintLow = { value: tintLow.clone() };
    shader.uniforms.uFbmTintHigh = { value: tintHigh.clone() };
    shader.uniforms.uFbmStretch = { value: stretch.clone() };
    shader.uniforms.uFbmVeinStrength = { value: veinStrength };
    shader.uniforms.uFbmVeinScale = { value: veinScale };
    shader.uniforms.uFbmVeinColor = { value: veinColor.clone() };
    shader.uniforms.uFbmHeightMin = { value: heightMin };
    shader.uniforms.uFbmHeightMax = { value: heightMax };
    shader.uniforms.uFbmHeightWarmth = { value: heightWarmth };
    shader.uniforms.uFbmHeightColor = { value: heightColor.clone() };

    shader.vertexShader = shader.vertexShader
      .replace(
        '#include <common>',
        `#include <common>
        varying vec3 vNoiseWorldPos;`
      )
      .replace(
        '#include <worldpos_vertex>',
        `#include <worldpos_vertex>
        vNoiseWorldPos = (modelMatrix * vec4(transformed, 1.0)).xyz;`
      );

    shader.fragmentShader = shader.fragmentShader
      .replace(
        '#include <common>',
        `#include <common>
        varying vec3 vNoiseWorldPos;
        uniform float uFbmScale;
        uniform float uFbmStrength;
        uniform vec3 uFbmTintLow;
        uniform vec3 uFbmTintHigh;
        uniform vec3 uFbmStretch;
        uniform float uFbmVeinStrength;
        uniform float uFbmVeinScale;
        uniform vec3 uFbmVeinColor;
        uniform float uFbmHeightMin;
        uniform float uFbmHeightMax;
        uniform float uFbmHeightWarmth;
        uniform vec3 uFbmHeightColor;

        float _fbmHash(vec3 p) {
          p = fract(p * 0.3183099 + 0.1);
          p *= 17.0;
          return fract(p.x * p.y * p.z * (p.x + p.y + p.z));
        }

        float _fbmNoise(vec3 x) {
          vec3 i = floor(x);
          vec3 f = fract(x);
          f = f * f * (3.0 - 2.0 * f);
          return mix(
            mix(
              mix(_fbmHash(i + vec3(0.0, 0.0, 0.0)), _fbmHash(i + vec3(1.0, 0.0, 0.0)), f.x),
              mix(_fbmHash(i + vec3(0.0, 1.0, 0.0)), _fbmHash(i + vec3(1.0, 1.0, 0.0)), f.x),
              f.y
            ),
            mix(
              mix(_fbmHash(i + vec3(0.0, 0.0, 1.0)), _fbmHash(i + vec3(1.0, 0.0, 1.0)), f.x),
              mix(_fbmHash(i + vec3(0.0, 1.0, 1.0)), _fbmHash(i + vec3(1.0, 1.0, 1.0)), f.x),
              f.y
            ),
            f.z
          );
        }

        float _fbm(vec3 p) {
          float v = 0.0;
          float a = 0.5;
          for (int i = 0; i < 4; i++) {
            v += a * _fbmNoise(p);
            p = p * 2.03 + vec3(19.1, 7.3, 13.7);
            a *= 0.5;
          }
          return v;
        }`
      )
      .replace(
        '#include <map_fragment>',
        `#include <map_fragment>
        {
          vec3 _np = vNoiseWorldPos * uFbmStretch * uFbmScale;
          float _n = _fbm(_np);
          vec3 _tint = mix(uFbmTintLow, uFbmTintHigh, smoothstep(0.18, 0.82, _n));
          diffuseColor.rgb = mix(diffuseColor.rgb, diffuseColor.rgb * _tint, uFbmStrength);

          if (uFbmVeinStrength > 0.001) {
            float _warp = _fbm(_np * uFbmVeinScale + vec3(4.2, -1.7, 3.1));
            float _band = abs(sin((_np.x + _np.z * 0.72 + _np.y * 0.45) * 3.14159 * uFbmVeinScale + _warp * 5.2));
            float _vein = 1.0 - smoothstep(0.0, 0.28, _band);
            diffuseColor.rgb = mix(diffuseColor.rgb, uFbmVeinColor, _vein * uFbmVeinStrength);
          }

          if (uFbmHeightWarmth > 0.001) {
            float _h = smoothstep(uFbmHeightMin, uFbmHeightMax, vNoiseWorldPos.y);
            float _patch = _h * (0.45 + 0.55 * _n);
            diffuseColor.rgb = mix(diffuseColor.rgb, uFbmHeightColor, _patch * uFbmHeightWarmth);
          }
        }`
      );
  };
  material.needsUpdate = true;
  return material;
}

const LIGHTING_MOODS = {
  morning: {
    label: 'Spring Morning',
    zenith: 0x3278cf,
    horizon: 0xdff2ff,
    ground: 0x89b37c,
    sunColor: 0xfff7e6,
    sunIntensity: 2.35,
    rimColor: 0x9fd4ff,
    rimIntensity: 0.55,
    mistOpacity: 0.48,
    haloStrength: 0,
    sunPos: [65, 84, 48],
    hemiSky: 0xd4edff,
    hemiGround: 0x4b7038,
    hemiIntensity: 1.12,
    fogColor: 0xd6ecfa,
    fogDensity: 0.0036,
    exposure: 0.96,
    lanternGlow: 0.12,
    lanternLight: 0.0,
    lensGlow: 0,
    glintStrength: 0.7,
    bloomStrength: 0.7,
    fireflyStrength: 0,
    particleColor: 0xfff8df,
    particleOpacity: 0.52,
    waterColor: 0x2e9aab,
  },
  golden: {
    label: 'Golden Hour',
    zenith: 0x3a6aa8,
    horizon: 0xffd09c,
    ground: 0x7c8f58,
    sunColor: 0xffcb78,
    sunIntensity: 2.85,
    rimColor: 0xffc35c,
    rimIntensity: 0.6,
    mistOpacity: 0.36,
    haloStrength: 0,
    sunPos: [96, 32, 50],
    hemiSky: 0xffdfba,
    hemiGround: 0x4c5d2e,
    hemiIntensity: 0.96,
    fogColor: 0xf4d2ae,
    fogDensity: 0.0042,
    exposure: 1.02,
    lanternGlow: 0.75,
    lanternLight: 1.0,
    lensGlow: 0.5,
    glintStrength: 0.8,
    bloomStrength: 0.75,
    fireflyStrength: 0,
    particleColor: 0xffdf8e,
    particleOpacity: 0.75,
    waterColor: 0x2c8599,
  },
  sunset: {
    label: 'Rose Sunset',
    zenith: 0x363466,
    horizon: 0xff9886,
    ground: 0x5c534e,
    sunColor: 0xff9062,
    sunIntensity: 2.3,
    rimColor: 0xff8f7a,
    rimIntensity: 0.45,
    mistOpacity: 0.52,
    haloStrength: 0.45,
    sunPos: [-98, 22, -38],
    hemiSky: 0xffb3a7,
    hemiGround: 0x3f4030,
    hemiIntensity: 0.82,
    fogColor: 0xe49f96,
    fogDensity: 0.0046,
    exposure: 0.94,
    lanternGlow: 1.5,
    lanternLight: 2.8,
    lensGlow: 1.6,
    glintStrength: 0.8,
    bloomStrength: 0.85,
    fireflyStrength: 0.45,
    particleColor: 0xffc6b5,
    particleOpacity: 0.82,
    waterColor: 0x2d6482,
  },
  twilight: {
    label: 'Twilight Lanterns',
    zenith: 0x091128,
    horizon: 0x2a3d6b,
    ground: 0x1a2621,
    sunColor: 0x9abaff,
    sunIntensity: 0.82,
    rimColor: 0x7f9dff,
    rimIntensity: 0.22,
    mistOpacity: 0.55,
    haloStrength: 0.8,
    sunPos: [-60, 58, 65],
    hemiSky: 0x4a6fa5,
    hemiGround: 0x1b2b1e,
    hemiIntensity: 0.58,
    fogColor: 0x192542,
    fogDensity: 0.0054,
    exposure: 1.02,
    lanternGlow: 2.6,
    lanternLight: 6.0,
    lensGlow: 3.0,
    glintStrength: 1.6,
    bloomStrength: 1.0,
    fireflyStrength: 1,
    particleColor: 0xffe680,
    particleOpacity: 0.96,
    waterColor: 0x163954,
  },
};

// How strongly each species glows when the sun shines through its petals
const PETAL_GLOW = {
  tulip: { strength: 2.8 },
  poppy: { strength: 3.1 },
  sakura: { strength: 3.0, tint: 0xffd9c4 },
  rose: { strength: 2.7 },
  sunflower: { strength: 3.0 },
  peony: { strength: 1.8 },
  lotus: { strength: 1.8 },
  daisy: { strength: 1.6 },
  marigold: { strength: 1.6 },
  dahlia: { strength: 1.6 },
  // Paler tint so the warmth does not grey out blue petals
  bluebell: { strength: 1.6, tint: 0xffeedd },
  lavender: { strength: 1.2, tint: 0xffeedd },
};

// Flower beds are split into square cells so the GPU can skip those outside the view
const FLOWER_CELL_SIZE = 20;

// Walk mode keeps visitors just outside the fountain plinth (radius 5.75)
const FOUNTAIN_WALK_RADIUS = 6.3;

// Flowers this close to a lagoon show up in its reflection
const LAGOON_SHORE_WIDTH = 5;

const AERIAL_ORBIT_RADIUS = 14;
const AERIAL_ORBIT_HEIGHT = 128;

const LAGOON_WATER_HEIGHT = 0.042;
const LAGOON_BED_HEIGHT = 0.018;
const POOL_WATER_HEIGHT = 0.72;

export const QUALITY_PRESETS = {
  ultra: { label: 'Ultra', lodDistance: 60, pointLights: true, heroRadius: 20, heroCount: 1600, dprCap: 2.0, reflectionScale: 0.75, shadows: true, shadowSize: 2048, particlesVisible: true, windFactor: 1.0 },
  balanced: { label: 'Balanced', lodDistance: 30, pointLights: true, heroRadius: 14, heroCount: 900, dprCap: 1.5, reflectionScale: 0.5, shadows: true, shadowSize: 1024, particlesVisible: true, windFactor: 1.0 },
  smooth: { label: 'Smooth', lodDistance: 12, pointLights: false, heroRadius: 6, heroCount: 150, dprCap: 1.25, reflectionScale: 0, shadows: false, shadowSize: 512, particlesVisible: false, windFactor: 0.65 },
};

export class FloraParkScene {
  constructor(container, callbacks = {}) {
    this.container = container;
    this.callbacks = callbacks;

    this.scene = new THREE.Scene();
    this.scene.fog = new THREE.FogExp2(LIGHTING_MOODS.golden.fogColor, LIGHTING_MOODS.golden.fogDensity);

    this.renderer = new THREE.WebGLRenderer({
      antialias: true,
      powerPreference: 'high-performance',
      alpha: false,
    });
    this.currentQuality = 'balanced';
    this.renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 1.5));
    this.renderer.setSize(container.clientWidth || window.innerWidth, container.clientHeight || window.innerHeight);
    this.renderer.shadowMap.enabled = true;
    this.renderer.shadowMap.type = THREE.PCFSoftShadowMap;
    this.renderer.shadowMap.autoUpdate = false;
    this.renderer.shadowMap.needsUpdate = true;
    this.renderer.toneMapping = THREE.ACESFilmicToneMapping;
    this.renderer.toneMappingExposure = LIGHTING_MOODS.golden.exposure;
    this.renderer.outputColorSpace = THREE.SRGBColorSpace;
    container.appendChild(this.renderer.domElement);

    // PMREM generator for realistic sky reflections on water, marble, brass & petals
    this.pmrem = new THREE.PMREMGenerator(this.renderer);
    this.pmrem.compileEquirectangularShader();
    this.envRenderTarget = null;

    const aspect = (container.clientWidth || window.innerWidth) / (container.clientHeight || window.innerHeight);
    this.camera = new THREE.PerspectiveCamera(48, aspect, 0.2, 460);
    this.camera.position.set(0, 128, 12);

    this.controls = new OrbitControls(this.camera, this.renderer.domElement);
    this.controls.enableDamping = true;
    this.controls.dampingFactor = 0.055;
    this.controls.maxPolarAngle = Math.PI * 0.488;
    this.controls.minDistance = 1.45;
    this.controls.maxDistance = 175;
    this.controls.target.set(0, 0, 0);
    this.controls.update();

    this.clock = new THREE.Clock();
    this.windUniforms = {
      uTime: { value: 0 },
      uWindStrength: { value: 1.0 },
    };

    // Shared by every translucent petal and leaf; setMood() keeps them on the sun
    this.sunUniforms = {
      uSunDirection: { value: new THREE.Vector3(...LIGHTING_MOODS.golden.sunPos).normalize() },
      uSunRadiance: { value: new THREE.Color(LIGHTING_MOODS.golden.sunColor) },
    };

    this.rimUniforms = {
      uRimColor: { value: new THREE.Color(0x000000) },
      uRimTint: { value: new THREE.Color(0xffffff) },
    };

    this.glintUniforms = createGlintUniforms(this.sunUniforms, this.windUniforms.uTime);
    this.fountainLensMat = new THREE.MeshStandardMaterial({
      color: 0x0b3c46,
      emissive: 0x6de3ff,
      emissiveIntensity: 0.5,
      roughness: 0.3,
    });

    // Camera animation state
    this.navMode = 'orbit';
    this.aerialIdleRotate = true;
    this.cinematicAnim = null;
    this.flyAnim = null;
    this.currentMood = 'golden';

    // Walk mode input state (supports simultaneous Android joystick + right-thumb look!)
    this.keys = new Set();
    this.inputSuspended = false;
    this.walkYaw = 0;
    this.walkPitch = -0.06;
    this.walkVel = new THREE.Vector3();
    this.joystickMove = { x: 0, y: 0 };
    this.walkJogging = false;
    this.walkEyeHeight = 1.85;
    this.collision = new WalkCollision();
    this.lookPointerId = null;
    this.isDraggingLook = false;
    this.lastPointer = { x: 0, y: 0 };

    // Pre-allocated scratch vectors (zero GC stutter in animation loop!)
    this._tmpForward = new THREE.Vector3();
    this._tmpRight = new THREE.Vector3();
    this._tmpMove = new THREE.Vector3();
    this._fogColor = new THREE.Color();
    this._tmpEuler = new THREE.Euler(0, 0, 0, 'YXZ');

    // Animated references
    this.butterflies = null;
    this.fireflies = null;
    this.waterMeshes = [];
    this.waterTex = null;
    this.reflections = [];
    this._frame = 0;
    this._lastView = new THREE.Matrix4();
    this.fountainJets = [];
    this.fountainMist = null;
    this.fountainJetTex = null;
    this.fountainDroplets = null;
    this.fountainDropletMeta = [];
    this.fountainRipples = [];
    this.fountainGlowLights = [];
    this.fountainWaterUniforms = null;
    this.fountainStreamUniforms = null;
    this.flowerInstancedEntries = [];
    this.lanternBulbMats = [];
    this.lanternLights = [];
    this.lanternPositions = [];
    this.particles = null;
    this.particleBasePos = null;
    this.skyUniforms = null;

    // Build shared foliage textures once
    this.emeraldFoliageTex = createFoliageTexture('emerald');
    this.sakuraFoliageTex = createFoliageTexture('sakura');
    this.hedgeFoliageTex = createFoliageTexture('hedge');

    // Pre-build shared 3D flower species library so plantpots & archway gates use REAL sculpted blooms!
    this.speciesLib = createFlowerSpeciesLibrary();
    this._petalNormalTex = createPetalNormalTexture();
    this._rosePetalTex = createPetalTexture('rose');
    this._woodSlatLight = createWoodSlatTextures({ repeatX: 1, repeatY: 1, dark: false });
    this._woodSlatDark = createWoodSlatTextures({ repeatX: 1, repeatY: 1, dark: true });
    this._aoRadialTex = createContactShadowTexture('radial');
    this._aoRectTex = createContactShadowTexture('rect');
    this._aoStripTex = createContactShadowTexture('strip');
    this._aoPlaneGeo = new THREE.PlaneGeometry(1, 1);

    // Build the full detailed 3D world
    this._setupLights();
    this._buildSkyDome();
    this._buildDistantHills();
    this._buildGroundAndPaths();
    this._buildLagoonsAndBridges();
    this._buildCentralFountain();
    this._buildHedgesAndUrns();
    this._buildPergolasAndBenches();
    this._buildLanterns();
    this._buildTrees();
    this._buildAllFlowers();
    this._buildHeroFlowers();
    this._buildButterflies();
    this._buildFloatingParticles();

    this._buildAtmosphere();
    this._buildFireflies();

    batchStaticScenery(this.scene, {
      keepMaterials: [...this.lanternBulbMats, this.fountainLensMat],
    });

    const emissive = new Set([...this.lanternBulbMats, this.fountainLensMat]);
    const flowers = new Set([
      ...this.flowerInstancedEntries.flatMap((e) => [e.petalMesh, e.centerMesh, e.stemMesh, ...e.lodMeshes]),
      ...this.heroFlowers.meshes,
      ...this.butterflies.meshes, // too small to hide a light
    ]);
    const lotus = new Set(
      this.flowerInstancedEntries
        .filter((e) => e.id === 'lotus')
        .flatMap((e) => [e.petalMesh, e.centerMesh, e.stemMesh, ...e.lodMeshes])
    );
    this.bloom = new SelectiveBloom(this.renderer, this.scene, {
      isEmitter: (o) =>
        emissive.has(o.material) ||
        o.userData.isGlint ||
        o === this.fireflies.points,
      // Lotus blooms and pads stay as occluders: glints lie right underneath them
      ignore: (o) => flowers.has(o) && !lotus.has(o),
      lampMaterials: [...emissive],
    });

    // Apply initial lighting mood & bake sky reflection environment map
    this.setMood('golden');
    // Phones and tablets start on the light preset; the guide can switch it
    this.setQuality(window.matchMedia('(pointer: coarse)').matches ? 'smooth' : 'balanced');
    // Compile every shader now, so walking up to a hero flower never stalls a frame
    this.renderer.compile(this.scene, this.camera);
    this.heroFlowers.warmUp(() => this.renderer.render(this.scene, this.camera));
    this._warmUpPasses();

    this._bindEvents();
    this._animate = this._animate.bind(this);
    this.rafId = requestAnimationFrame(this._animate);
  }

  /**
   * The mirror and bloom passes build their own shaders the first time water comes
   * into view, which froze the fly-in for a moment. Do that behind the loading screen.
   */
  _warmUpPasses() {
    const position = this.camera.position.clone();
    const quaternion = this.camera.quaternion.clone();
    this.fireflies.points.visible = true;
    // With culling off, each pass meets every material, not only those in these views
    const culled = [];
    this.scene.traverse((object) => {
      if (!object.frustumCulled) return;
      object.frustumCulled = false;
      culled.push(object);
    });
    for (const id of ['plaza', 'lotus', 'aerial']) {
      const view = CAMERA_PRESETS.find((p) => p.id === id);
      this.camera.position.set(...view.pos);
      this.camera.lookAt(...view.target);
      this._renderFrame(true);
    }
    for (const object of culled) object.frustumCulled = true;
    this.fireflies.points.visible = false;
    this.camera.position.copy(position);
    this.camera.quaternion.copy(quaternion);
  }

  _updateEnvMap(mood) {
    const envCanvas = document.createElement('canvas');
    envCanvas.width = 128;
    envCanvas.height = 64;
    const ctx = envCanvas.getContext('2d');
    const g = ctx.createLinearGradient(0, 0, 0, 64);
    g.addColorStop(0.0, '#' + mood.zenith.toString(16).padStart(6, '0'));
    g.addColorStop(0.5, '#' + mood.horizon.toString(16).padStart(6, '0'));
    g.addColorStop(1.0, '#' + mood.ground.toString(16).padStart(6, '0'));
    ctx.fillStyle = g;
    ctx.fillRect(0, 0, 128, 64);

    const tex = new THREE.CanvasTexture(envCanvas);
    tex.mapping = THREE.EquirectangularReflectionMapping;
    tex.colorSpace = THREE.SRGBColorSpace;
    const newRT = this.pmrem.fromEquirectangular(tex);
    tex.dispose();

    if (this.envRenderTarget) this.envRenderTarget.dispose();
    this.envRenderTarget = newRT;
    this.scene.environment = newRT.texture;
  }

  _setupLights() {
    this.hemiLight = new THREE.HemisphereLight(0xffdfba, 0x4c5d2e, 0.96);
    this.scene.add(this.hemiLight);

    this.sunLight = new THREE.DirectionalLight(0xffcb78, 2.85);
    this.sunLight.position.set(96, 32, 50);
    this.sunLight.castShadow = true;
    this.sunLight.shadow.mapSize.set(1024, 1024);
    this.sunLight.shadow.camera.near = 10;
    this.sunLight.shadow.camera.far = 260;
    const d = 90;
    this.sunLight.shadow.camera.left = -d;
    this.sunLight.shadow.camera.right = d;
    this.sunLight.shadow.camera.top = d;
    this.sunLight.shadow.camera.bottom = -d;
    this.sunLight.shadow.bias = -0.0005;
    this.scene.add(this.sunLight);

    this.fillLight = new THREE.DirectionalLight(0xaad0ff, 0.48);
    this.fillLight.position.set(-70, 45, -60);
    this.scene.add(this.fillLight);
  }

  _buildSkyDome() {
    this.sky = createSky(this.windUniforms.uTime);
    this.skyUniforms = this.sky.uniforms;
    this.scene.add(this.sky.mesh);
  }

  /**
   * Places a zero-cost baked contact ambient-occlusion shadow decal beneath a structure
   * or overhang using polygonOffset so there is zero z-fighting with plaza, soil, or marble.
   */
  _addContactAO(parent, { shape = 'radial', x = 0, y = 0.052, z = 0, sx = 1, sz = 1, rotY = 0, opacity = 0.45, doubleSide = false } = {}) {
    const tex = shape === 'rect' ? this._aoRectTex : this._aoRadialTex;
    const mat = new THREE.MeshBasicMaterial({
      map: tex,
      transparent: true,
      opacity,
      depthWrite: false,
      polygonOffset: true,
      polygonOffsetFactor: -2,
      polygonOffsetUnits: -2,
      side: doubleSide ? THREE.DoubleSide : THREE.FrontSide,
    });
    const mesh = new THREE.Mesh(this._aoPlaneGeo, mat);
    mesh.rotation.x = -Math.PI / 2;
    if (rotY) mesh.rotation.z = rotY;
    mesh.position.set(x, y, z);
    mesh.scale.set(sx, sz, 1);
    mesh.renderOrder = 1;
    parent.add(mesh);
    return mesh;
  }

  _buildDistantHills() {
    const hillMat = attachWorldFbmNoise(
      new THREE.MeshStandardMaterial({
        color: 0x456b34,
        roughness: 0.96,
        metalness: 0.0,
      }),
      {
        cacheKey: 'fbm-hills-v1',
        scale: 0.042,
        strength: 0.62,
        tintLow: new THREE.Color(0x5d7a58),
        tintHigh: new THREE.Color(0xd2e0a8),
        stretch: new THREE.Vector3(1.0, 1.35, 1.0),
        heightMin: 0.5,
        heightMax: 24.0,
        heightWarmth: 0.28,
        heightColor: new THREE.Color(0x6e8c45),
      }
    );
    const hillGeo = new THREE.SphereGeometry(1, 18, 10, 0, Math.PI * 2, 0, Math.PI * 0.5);
    const hillCount = 18;
    for (let i = 0; i < hillCount; i++) {
      const a = (i / hillCount) * Math.PI * 2;
      const r = 175 + (i % 3) * 18;
      const h = new THREE.Mesh(hillGeo, hillMat);
      h.position.set(Math.cos(a) * r, -1.5, Math.sin(a) * r);
      const sx = 36 + (i % 4) * 12;
      const sy = 14 + (i % 3) * 9;
      h.scale.set(sx, sy, sx * 0.72);
      h.rotation.y = a + Math.PI * 0.5;
      this.scene.add(h);
    }
  }

  _buildGroundAndPaths() {
    const grassTex = createGrassTextures();
    const stoneTex = createStonePathTextures();
    const soilTex = createSoilTexture();
    const soilRoughTex = createSoilRoughnessTexture();
    const marbleTex = createPlazaMarbleTexture();
    this._stoneRoughTex = stoneTex.roughnessMap;

    const groundMat = new THREE.MeshStandardMaterial({
      map: grassTex.map,
      bumpMap: grassTex.bumpMap,
      bumpScale: 0.14,
      roughnessMap: grassTex.roughnessMap,
      roughness: 1.0,
      metalness: 0.0,
    });
    const ground = new THREE.Mesh(new THREE.CircleGeometry(240, 72), groundMat);
    ground.rotation.x = -Math.PI / 2;
    ground.receiveShadow = true;
    this.scene.add(ground);

    const soilMat = new THREE.MeshStandardMaterial({
      map: soilTex,
      roughnessMap: soilRoughTex,
      roughness: 1.0,
      metalness: 0.0,
    });
    const innerSoil = new THREE.Mesh(new THREE.RingGeometry(12.2, 23.4, 64), soilMat);
    innerSoil.rotation.x = -Math.PI / 2;
    innerSoil.position.y = 0.012;
    innerSoil.receiveShadow = true;
    this.scene.add(innerSoil);

    const wedgeSoil = new THREE.Mesh(new THREE.RingGeometry(27.9, 53.7, 64), soilMat);
    wedgeSoil.rotation.x = -Math.PI / 2;
    wedgeSoil.position.y = 0.012;
    wedgeSoil.receiveShadow = true;
    this.scene.add(wedgeSoil);

    const pathMat = new THREE.MeshStandardMaterial({
      map: stoneTex.map,
      normalMap: stoneTex.normalMap,
      normalScale: new THREE.Vector2(1.15, 1.15),
      roughnessMap: stoneTex.roughnessMap,
      roughness: 1.0,
      metalness: 0.04,
    });

    const innerRing = new THREE.Mesh(
      new THREE.RingGeometry(PARK_METRICS.innerRingStart, PARK_METRICS.innerRingEnd, 80),
      pathMat
    );
    innerRing.rotation.x = -Math.PI / 2;
    innerRing.position.y = 0.032;
    innerRing.receiveShadow = true;
    this.scene.add(innerRing);

    const outerRing = new THREE.Mesh(
      new THREE.RingGeometry(PARK_METRICS.outerRingStart, PARK_METRICS.outerRingEnd, 96),
      pathMat
    );
    outerRing.rotation.x = -Math.PI / 2;
    outerRing.position.y = 0.032;
    outerRing.receiveShadow = true;
    this.scene.add(outerRing);

    const aveGeo = new THREE.PlaneGeometry(PARK_METRICS.grandAvenueHalfWidth * 2, PARK_METRICS.outerParkRadius * 2);
    const aveNS = new THREE.Mesh(aveGeo, pathMat);
    aveNS.rotation.x = -Math.PI / 2;
    aveNS.position.y = 0.036;
    aveNS.receiveShadow = true;
    this.scene.add(aveNS);

    const aveEW = new THREE.Mesh(aveGeo, pathMat);
    aveEW.rotation.x = -Math.PI / 2;
    aveEW.rotation.z = Math.PI / 2;
    aveEW.position.y = 0.036;
    aveEW.receiveShadow = true;
    this.scene.add(aveEW);

    // Diagonal cobblestone paths ONLY in the outer ring (between the 8 flower wedges) —
    // removed inside the small inner Rose Parterre circle so no stone cuts through the roses!
    const diagSegLen = PARK_METRICS.outerRingStart - PARK_METRICS.innerRingEnd + 0.6;
    const diagMidR = (PARK_METRICS.innerRingEnd + PARK_METRICS.outerRingStart) * 0.5;
    const diagGeo = new THREE.PlaneGeometry(PARK_METRICS.diagPathHalfWidth * 2, diagSegLen);
    for (let i = 0; i < 4; i++) {
      const a = Math.PI / 4 + i * (Math.PI / 2);
      const diag = new THREE.Mesh(diagGeo, pathMat);
      diag.rotation.x = -Math.PI / 2;
      diag.rotation.z = -a + Math.PI / 2;
      diag.position.set(Math.cos(a) * diagMidR, 0.034, Math.sin(a) * diagMidR);
      diag.receiveShadow = true;
      this.scene.add(diag);
    }

    // Crisp carved stone curbs
    const curbMat = new THREE.MeshStandardMaterial({
      color: 0xe6dfd3,
      roughness: 0.68,
      metalness: 0.06,
    });
    [
      PARK_METRICS.plazaRadius,
      PARK_METRICS.innerRingStart,
      PARK_METRICS.innerRingEnd,
      PARK_METRICS.outerRingStart,
      PARK_METRICS.outerRingEnd,
    ].forEach((radius) => {
      const curb = new THREE.Mesh(new THREE.TorusGeometry(radius, 0.17, 8, 96), curbMat);
      curb.rotation.x = Math.PI / 2;
      curb.position.y = 0.08;
      curb.receiveShadow = true;
      this.scene.add(curb);
    });

    // Central compass-star travertine marble plaza
    const plazaRoughTex = createPlazaRoughnessTexture();
    const plazaMat = attachWorldFbmNoise(
      new THREE.MeshStandardMaterial({
        map: marbleTex,
        roughnessMap: plazaRoughTex,
        roughness: 1.0,
        metalness: 0.14,
        envMapIntensity: 1.08,
      }),
      {
        cacheKey: 'fbm-plaza-v1',
        scale: 0.34,
        strength: 0.24,
        tintLow: new THREE.Color(0xcbc2b4),
        tintHigh: new THREE.Color(0xfffaf0),
        stretch: new THREE.Vector3(1.0, 1.0, 1.0),
        veinStrength: 0.055,
        veinScale: 1.4,
        veinColor: new THREE.Color(0x9b9080),
      }
    );
    const plaza = new THREE.Mesh(
      new THREE.CircleGeometry(PARK_METRICS.plazaRadius, 64),
      plazaMat
    );
    plaza.rotation.x = -Math.PI / 2;
    plaza.position.y = 0.046;
    plaza.receiveShadow = true;
    this.scene.add(plaza);
  }

  _buildLagoonsAndBridges() {
    this.waterTex = createWaterRippleTexture();
    const waterMat = new THREE.MeshStandardMaterial({
      color: LIGHTING_MOODS.golden.waterColor,
      bumpMap: this.waterTex,
      bumpScale: 0.07,
      roughness: 0.08,
      metalness: 0.58,
      envMapIntensity: 1.35,
      transparent: true,
      opacity: 0.9,
    });
    const rimMat = new THREE.MeshStandardMaterial({
      color: 0xd9d1c3,
      roughnessMap: this._stoneRoughTex,
      roughness: 0.56,
      metalness: 0.06,
      envMapIntensity: 1.12,
    });
    const bridgeWoodMat = new THREE.MeshStandardMaterial({
      color: 0xffffff,
      map: this._woodSlatDark.map,
      normalMap: this._woodSlatDark.normalMap,
      normalScale: new THREE.Vector2(0.95, 0.95),
      roughness: 0.74,
    });
    const bridgeRailMat = new THREE.MeshStandardMaterial({
      color: 0xffffff,
      map: this._woodSlatLight.map,
      normalMap: this._woodSlatLight.normalMap,
      normalScale: new THREE.Vector2(0.82, 0.82),
      roughness: 0.68,
    });

    const lagoonSurfaces = [];
    const bedMat = attachLagoonBedCaustics(
      new THREE.MeshStandardMaterial({ color: 0x6fb8aa, roughness: 0.92, metalness: 0.0 }),
      this.windUniforms.uTime,
      LAGOON_ARCS
    );
    LAGOON_ARCS.forEach((arc) => {
      const shape = new THREE.Shape();
      const segs = 40;
      const start = arc.angleCenter - arc.halfAngle;
      const end = arc.angleCenter + arc.halfAngle;

      for (let i = 0; i <= segs; i++) {
        const a = start + (i / segs) * (end - start);
        const x = Math.cos(a) * arc.rOuter;
        const y = -Math.sin(a) * arc.rOuter;
        if (i === 0) shape.moveTo(x, y);
        else shape.lineTo(x, y);
      }
      for (let i = segs; i >= 0; i--) {
        const a = start + (i / segs) * (end - start);
        const x = Math.cos(a) * arc.rInner;
        const y = -Math.sin(a) * arc.rInner;
        shape.lineTo(x, y);
      }
      shape.closePath();

      const water = new THREE.Mesh(new THREE.ShapeGeometry(shape), waterMat);
      water.rotation.x = -Math.PI / 2;
      water.position.y = LAGOON_WATER_HEIGHT;
      water.receiveShadow = true;
      this.scene.add(water);
      this.waterMeshes.push(water);
      lagoonSurfaces.push(water);
      this.scene.add(createWaterGlints(water, this.glintUniforms));

      // Shallow bed just above the lawn, so there is something to see through the water
      const bed = new THREE.Mesh(water.geometry, bedMat);
      bed.rotation.x = -Math.PI / 2;
      bed.position.y = LAGOON_BED_HEIGHT;
      bed.receiveShadow = true;
      this.scene.add(bed);

      // Shoreline boulders
      const rockGeo = new THREE.DodecahedronGeometry(0.62, 0);
      for (let i = 0; i <= 28; i++) {
        const a = start + (i / 28) * (end - start);
        [arc.rInner - 0.32, arc.rOuter + 0.32].forEach((rr) => {
          const rock = new THREE.Mesh(rockGeo, rimMat);
          rock.position.set(Math.cos(a) * rr, 0.08, Math.sin(a) * rr);
          rock.scale.set(1.25, 0.45 + (i % 3) * 0.16, 0.92);
          rock.rotation.y = a;
          rock.receiveShadow = true;
          this.scene.add(rock);
        });
      }

      // Sculpted Arched Wooden Footbridge spanning across the center of each Lotus Lagoon!
      const bridge = new THREE.Group();
      const midR = (arc.rInner + arc.rOuter) * 0.5;
      bridge.position.set(Math.cos(arc.angleCenter) * midR, 0, Math.sin(arc.angleCenter) * midR);
      bridge.rotation.y = -arc.angleCenter + Math.PI * 0.5;

      const span = arc.rOuter - arc.rInner + 2.2;
      const plankCount = 16;
      for (let p = 0; p < plankCount; p++) {
        const t = p / (plankCount - 1) - 0.5;
        const x = t * span;
        const y = Math.cos(t * Math.PI) * 1.45 + 0.18;
        const plank = new THREE.Mesh(new THREE.BoxGeometry(span / plankCount - 0.08, 0.14, 2.5), bridgeWoodMat);
        plank.position.set(x, y, 0);
        plank.rotation.z = -Math.sin(t * Math.PI) * 0.34;
        plank.castShadow = true;
        plank.receiveShadow = true;
        bridge.add(plank);

        // Baluster posts every 3 planks
        if (p % 3 === 0 || p === plankCount - 1) {
          [-1.18, 1.18].forEach((rz) => {
            const post = new THREE.Mesh(new THREE.BoxGeometry(0.14, 1.05, 0.14), bridgeRailMat);
            post.position.set(x, y + 0.52, rz);
            post.castShadow = true;
            bridge.add(post);
          });
        }
      }

      // Curved handrails on both sides
      [-1.18, 1.18].forEach((rz) => {
        const curve = new THREE.QuadraticBezierCurve3(
          new THREE.Vector3(-span * 0.5, 1.22, rz),
          new THREE.Vector3(0, 3.05, rz),
          new THREE.Vector3(span * 0.5, 1.22, rz)
        );
        const rail = new THREE.Mesh(new THREE.TubeGeometry(curve, 20, 0.085, 6, false), bridgeRailMat);
        rail.castShadow = true;
        bridge.add(rail);
      });

      this.scene.add(bridge);

      // The deck runs along the bridge's local x axis; the handrails block its sides
      const ax = Math.cos(bridge.rotation.y);
      const az = -Math.sin(bridge.rotation.y);
      const { x, z } = bridge.position;
      this.collision.addDeck({ x, z, ax, az, length: span, width: 2.5, height: (t) => Math.cos(t * Math.PI) * 1.45 + 0.25 });
      for (let t = -0.4; t <= 0.4001; t += 0.04) {
        [-1.3, 1.3].forEach((side) => {
          this.collision.addCircle(x + ax * t * span - az * side, z + az * t * span + ax * side, 0.1);
        });
      }
    });

    // Both lagoons lie at the same level, so they share one mirror image
    const reflection = new PlanarReflection({
      height: LAGOON_WATER_HEIGHT,
      surfaces: lagoonSurfaces,
      hideFromMirror: (hide) => this._hideFlowers(hide, (entry) => !entry.nearLagoon),
    });
    attachReflection(waterMat, reflection, this.windUniforms.uTime);
    attachShallowClarity(waterMat, LAGOON_ARCS);
    this.reflections.push(reflection);
  }

  /** Draws full models for the beds near the camera and stand-ins for the rest. */
  _updateFlowerDetail() {
    const reach = QUALITY_PRESETS[this.currentQuality].lodDistance;
    for (const entry of this.flowerInstancedEntries) {
      const near = entry.extent.distanceToPoint(this.camera.position) < reach;
      entry.petalMesh.visible = near;
      entry.centerMesh.visible = near;
      entry.stemMesh.visible = near;
      for (const mesh of entry.lodMeshes) mesh.visible = !near;
    }
  }

  _hideFlowers(hide, shouldHide) {
    for (const entry of this.flowerInstancedEntries) {
      if (!shouldHide(entry)) continue;
      hide(entry.petalMesh);
      hide(entry.centerMesh);
      hide(entry.stemMesh);
      entry.lodMeshes.forEach(hide);
    }
  }

  _createWaterJetTexture() {
    const canvas = document.createElement('canvas');
    canvas.width = 128;
    canvas.height = 64;
    const ctx = canvas.getContext('2d');
    ctx.clearRect(0, 0, 128, 64);

    // Base translucent stream core
    const bodyGrad = ctx.createLinearGradient(0, 0, 0, 64);
    bodyGrad.addColorStop(0.0, 'rgba(215, 245, 255, 0.08)');
    bodyGrad.addColorStop(0.5, 'rgba(240, 252, 255, 0.55)');
    bodyGrad.addColorStop(1.0, 'rgba(215, 245, 255, 0.08)');
    ctx.fillStyle = bodyGrad;
    ctx.fillRect(0, 0, 128, 64);

    // Sparkling frothy streaks scrolling along UV.x
    for (let i = 0; i < 24; i++) {
      const x = (i * 29) % 128;
      const y = 8 + ((i * 17) % 48);
      const w = 14 + (i % 4) * 6;
      const g = ctx.createLinearGradient(x, y, x + w, y);
      g.addColorStop(0, 'rgba(255,255,255,0)');
      g.addColorStop(0.45, 'rgba(255,255,255,0.92)');
      g.addColorStop(1, 'rgba(255,255,255,0)');
      ctx.fillStyle = g;
      ctx.fillRect(x, y - 3, w, 6);
    }

    const tex = new THREE.CanvasTexture(canvas);
    tex.wrapS = THREE.RepeatWrapping;
    tex.wrapT = THREE.ClampToEdgeWrapping;
    tex.repeat.set(3.2, 1);
    tex.colorSpace = THREE.SRGBColorSpace;
    tex.needsUpdate = true;
    return tex;
  }

  _buildCentralFountain() {
    const fountain = new THREE.Group();
    fountain.name = 'RoyalCentralFountain';
    this.scene.add(fountain);

    const marbleCarvedNormal = createCarvedMarbleNormalTexture({ fluted: false, repeatX: 2, repeatY: 2 });
    const marbleFlutedNormal = createCarvedMarbleNormalTexture({ fluted: true, repeatX: 2, repeatY: 1 });
    const marbleWetRoughLight = createWetMarbleRoughnessTexture({ wetBias: 0.35 });
    const marbleWetRoughTrim = createWetMarbleRoughnessTexture({ wetBias: 0.15 });

    const marbleLight = attachWorldFbmNoise(
      new THREE.MeshStandardMaterial({
        color: 0xf1ece2,
        normalMap: marbleCarvedNormal,
        normalScale: new THREE.Vector2(0.45, 0.45),
        roughnessMap: marbleWetRoughLight,
        roughness: 1.0,
        metalness: 0.1,
        envMapIntensity: 1.12,
      }),
      {
        cacheKey: 'fbm-fountain-marble-light-v1',
        scale: 0.92,
        strength: 0.32,
        tintLow: new THREE.Color(0xcbc2b3),
        tintHigh: new THREE.Color(0xfffaf2),
        stretch: new THREE.Vector3(1.0, 1.8, 1.0),
        veinStrength: 0.11,
        veinScale: 1.55,
        veinColor: new THREE.Color(0x9b907f),
      }
    );
    const marbleTrim = attachWorldFbmNoise(
      new THREE.MeshStandardMaterial({
        color: 0xddd4c4,
        normalMap: marbleFlutedNormal,
        normalScale: new THREE.Vector2(0.72, 0.72),
        roughnessMap: marbleWetRoughTrim,
        roughness: 1.0,
        metalness: 0.09,
        envMapIntensity: 1.05,
      }),
      {
        cacheKey: 'fbm-fountain-marble-trim-v1',
        scale: 1.18,
        strength: 0.36,
        tintLow: new THREE.Color(0xb8ad9c),
        tintHigh: new THREE.Color(0xf4ede0),
        stretch: new THREE.Vector3(1.0, 1.65, 1.0),
        veinStrength: 0.13,
        veinScale: 1.7,
        veinColor: new THREE.Color(0x887d6c),
      }
    );
    const brassMat = new THREE.MeshStandardMaterial({
      color: 0xd9a84e,
      roughness: 0.24,
      metalness: 0.88,
      envMapIntensity: 1.35,
    });
    attachRimLight(brassMat, this.rimUniforms, 1.2);
    const poolFloorMat = attachTiledCausticFloor(
      new THREE.MeshStandardMaterial({ color: 0x2a8c99, roughness: 0.65, metalness: 0.08 }),
      this.windUniforms.uTime
    );
    // Custom GLSL animated fountain basin water shader (real caustics + Fresnel sky reflection + multi-point splash ripples!)
    this.fountainWaterUniforms = {
      uTime: { value: 0 },
      uDeepColor: { value: new THREE.Color(0x0d5c73) },
      uShallowColor: { value: new THREE.Color(0x2ea7bd) },
      uSkyColor: { value: new THREE.Color(0xffd6a5) },
      uFoamColor: { value: new THREE.Color(0xeefaff) },
    };

    const basinWaterShader = {
      transparent: true,
      depthWrite: false,
      vertexShader: `
        varying vec2 vUv;
        varying vec3 vWorldPos;
        void main() {
          vUv = uv;
          vec4 wp = modelMatrix * vec4(position, 1.0);
          vWorldPos = wp.xyz;
          gl_Position = projectionMatrix * viewMatrix * wp;
        }
      `,
      fragmentShader: `
        uniform float uTime;
        uniform vec3 uDeepColor;
        uniform vec3 uShallowColor;
        uniform vec3 uSkyColor;
        uniform vec3 uFoamColor;
        varying vec2 vUv;
        varying vec3 vWorldPos;

        #ifdef USE_PLANAR_REFLECTION
        ${REFLECTION_PARS_FRAGMENT}
        #endif

        float wave(vec2 p, float t) {
          float w = sin(p.x * 5.2 + t * 2.1) * cos(p.y * 4.8 - t * 1.7);
          w += 0.55 * sin((p.x + p.y) * 8.5 - t * 2.8);
          w += 0.35 * cos((p.x - p.y) * 11.2 + t * 3.1);
          return w;
        }

        void main() {
          vec2 local = vUv * 2.0 - 1.0;
          float dist = length(local);

          // Concentric ripples radiating outward from center & splash ring
          float rCenter = sin(dist * 28.0 - uTime * 4.6) * exp(-dist * 1.4);
          float rSplashRing = sin(abs(dist - 0.78) * 38.0 - uTime * 5.4) * exp(-abs(dist - 0.78) * 9.0);
          float caust = wave(local * 1.6 + vec2(rCenter * 0.08, rSplashRing * 0.08), uTime);

          // Fresnel-style sky glint depending on viewing angle
          vec3 viewDir = normalize(cameraPosition - vWorldPos);
          vec3 normal = normalize(vec3(
            (rCenter + rSplashRing) * local.x * 0.28 + cos(caust * 2.0) * 0.06,
            1.0,
            (rCenter + rSplashRing) * local.y * 0.28 + sin(caust * 2.0) * 0.06
          ));
          float fresnel = pow(1.0 - max(dot(viewDir, normal), 0.0), 2.8);

          vec3 baseCol = mix(uDeepColor, uShallowColor, smoothstep(0.05, 0.88, dist) * 0.72 + caust * 0.14);
          vec3 col = mix(baseCol, uSkyColor, clamp(fresnel * 0.72 + 0.12, 0.0, 0.85));

          #ifdef USE_PLANAR_REFLECTION
          vec3 mirrored = sampleReflection(vWorldPos, normal.xz * vec2(0.05, 0.08));
          // This shader writes display colors directly, so convert the mirror image to match
          #ifdef TONE_MAPPING
          mirrored = toneMapping(mirrored);
          #endif
          mirrored = linearToOutputTexel(vec4(mirrored, 1.0)).rgb;
          col = mix(col, mirrored, reflectionAmount(viewDir.y));
          #endif

          // Subtle shimmering sunlit caustics + white splash foam crest at landing ring
          float sparkle = pow(max(caust * 0.5 + 0.5, 0.0), 6.0) * 0.28;
          float splashFoam = smoothstep(0.09, 0.0, abs(dist - 0.79)) * (0.45 + 0.35 * sin(uTime * 6.0 + local.x * 16.0));
          col = mix(col, uFoamColor, clamp(sparkle + splashFoam * 0.55, 0.0, 0.82));

          // Clear when seen from above so the tiled floor shows, solid at grazing angles
          float facing = clamp(viewDir.y, 0.0, 1.0);
          float alpha = mix(0.86, 0.42, smoothstep(0.12, 0.65, facing)) + splashFoam * 0.3;
          gl_FragColor = vec4(col, clamp(alpha, 0.0, 0.94));
        }
      `,
    };
    const basinWaterMat = new THREE.ShaderMaterial({ ...basinWaterShader, uniforms: this.fountainWaterUniforms });

    // 1. Stepped circular marble plinth flush on the plaza
    const plinth = new THREE.Mesh(new THREE.CylinderGeometry(5.55, 5.75, 0.16, 64), marbleTrim);
    plinth.position.y = 0.08;
    plinth.receiveShadow = true;
    fountain.add(plinth);

    // 2. Sculpted LatheGeometry outer basin wall with proper recessed interior & rolled coping lip
    const basinProfile = [
      new THREE.Vector2(4.25, 0.16),
      new THREE.Vector2(5.18, 0.16),
      new THREE.Vector2(5.24, 0.28),
      new THREE.Vector2(5.06, 0.44),
      new THREE.Vector2(5.02, 0.72),
      new THREE.Vector2(5.26, 0.82), // rolled coping outer lip
      new THREE.Vector2(5.26, 0.94),
      new THREE.Vector2(5.14, 1.00),
      new THREE.Vector2(4.48, 1.00),
      new THREE.Vector2(4.36, 0.94), // coping inner lip
      new THREE.Vector2(4.36, 0.80),
      new THREE.Vector2(4.44, 0.68),
      new THREE.Vector2(4.42, 0.26),
      new THREE.Vector2(4.25, 0.24),
    ];
    const outerBasin = new THREE.Mesh(new THREE.LatheGeometry(basinProfile, 64), marbleLight);
    outerBasin.castShadow = true;
    outerBasin.receiveShadow = true;
    fountain.add(outerBasin);

    // 8 Carved stone coping buttresses around outer basin rim
    for (let i = 0; i < 8; i++) {
      const a = (i / 8) * Math.PI * 2;
      const pilaster = new THREE.Mesh(new THREE.BoxGeometry(0.46, 0.84, 0.34), marbleTrim);
      pilaster.position.set(Math.cos(a) * 5.14, 0.56, Math.sin(a) * 5.14);
      pilaster.rotation.y = -a + Math.PI / 2;
      pilaster.castShadow = true;
      pilaster.receiveShadow = true;
      fountain.add(pilaster);
    }

    // Deep turquoise tiled basin floor + main water surface
    const poolFloor = new THREE.Mesh(new THREE.CircleGeometry(4.45, 56), poolFloorMat);
    poolFloor.rotation.x = -Math.PI / 2;
    poolFloor.position.y = 0.25;
    poolFloor.receiveShadow = true;
    fountain.add(poolFloor);

    const poolWater = new THREE.Mesh(new THREE.CircleGeometry(4.44, 56));
    poolWater.rotation.x = -Math.PI / 2;
    poolWater.position.y = POOL_WATER_HEIGHT;
    poolWater.receiveShadow = true;
    fountain.add(poolWater);
    this.waterMeshes.push(poolWater);
    fountain.add(createWaterGlints(poolWater, this.glintUniforms));

    const poolReflection = new PlanarReflection({
      height: POOL_WATER_HEIGHT,
      surfaces: [poolWater],
      // The raised basin rim blocks every flower bed from the pool's point of view
      hideFromMirror: (hide) => {
        this._hideFlowers(hide, () => true);
        this.heroFlowers?.meshes.forEach(hide);
      },
    });
    poolWater.material = new THREE.ShaderMaterial({
      ...basinWaterShader,
      defines: { USE_PLANAR_REFLECTION: '' },
      uniforms: { ...this.fountainWaterUniforms, ...poolReflection.uniforms },
    });
    this.reflections.push(poolReflection);

    // 3. Sculpted 3-tier central marble column & recessed bowls (LatheGeometry!)
    const columnProfile = [
      // Wide lower base rising out of pool water
      new THREE.Vector2(0.0, 0.24),
      new THREE.Vector2(1.55, 0.24),
      new THREE.Vector2(1.55, 0.42),
      new THREE.Vector2(1.36, 0.56),
      new THREE.Vector2(1.18, 0.78),
      new THREE.Vector2(0.92, 1.04),
      new THREE.Vector2(0.84, 1.38),
      new THREE.Vector2(1.06, 1.56),
      // Wide Lower Recessed Bowl (r = 2.68m, rim at y = 2.02m)
      new THREE.Vector2(1.92, 1.72),
      new THREE.Vector2(2.58, 1.88),
      new THREE.Vector2(2.74, 1.98),
      new THREE.Vector2(2.72, 2.08),
      new THREE.Vector2(2.58, 2.10),
      new THREE.Vector2(2.46, 2.02),
      new THREE.Vector2(2.36, 1.88),
      new THREE.Vector2(1.52, 1.78),
      new THREE.Vector2(0.68, 1.78),
      // Middle fluted waist pedestal
      new THREE.Vector2(0.66, 2.04),
      new THREE.Vector2(0.54, 2.38),
      new THREE.Vector2(0.52, 2.74),
      new THREE.Vector2(0.72, 2.94),
      // Upper Recessed Bowl (r = 1.62m, rim at y = 3.36m)
      new THREE.Vector2(1.24, 3.08),
      new THREE.Vector2(1.58, 3.22),
      new THREE.Vector2(1.68, 3.32),
      new THREE.Vector2(1.66, 3.40),
      new THREE.Vector2(1.54, 3.42),
      new THREE.Vector2(1.44, 3.34),
      new THREE.Vector2(1.18, 3.20),
      new THREE.Vector2(0.46, 3.18),
      // Top urn pedestal supporting brass crown nozzle
      new THREE.Vector2(0.44, 3.42),
      new THREE.Vector2(0.32, 3.66),
      new THREE.Vector2(0.38, 3.84),
      new THREE.Vector2(0.26, 3.98),
      new THREE.Vector2(0.0, 3.98),
    ];
    const centerColumn = new THREE.Mesh(new THREE.LatheGeometry(columnProfile, 48), marbleLight);
    centerColumn.castShadow = true;
    centerColumn.receiveShadow = true;
    fountain.add(centerColumn);

    // Visible turquoise water filling both the Lower Bowl and Upper Bowl!
    const lowerBowlWater = new THREE.Mesh(new THREE.CircleGeometry(2.46, 40), basinWaterMat);
    lowerBowlWater.rotation.x = -Math.PI / 2;
    lowerBowlWater.position.y = 1.98;
    fountain.add(lowerBowlWater);
    this.waterMeshes.push(lowerBowlWater);

    const upperBowlWater = new THREE.Mesh(new THREE.CircleGeometry(1.46, 32), basinWaterMat);
    upperBowlWater.rotation.x = -Math.PI / 2;
    upperBowlWater.position.y = 3.32;
    fountain.add(upperBowlWater);
    this.waterMeshes.push(upperBowlWater);

    // Decorative brass band moldings around pedestals
    const band1 = new THREE.Mesh(new THREE.TorusGeometry(0.84, 0.055, 8, 32), brassMat);
    band1.rotation.x = Math.PI / 2;
    band1.position.y = 1.38;
    fountain.add(band1);

    const band2 = new THREE.Mesh(new THREE.TorusGeometry(0.54, 0.05, 8, 28), brassMat);
    band2.rotation.x = Math.PI / 2;
    band2.position.y = 2.66;
    fountain.add(band2);

    // 4. Polished Brass Lotus-Crown Nozzle Finial at top
    const finialOrb = new THREE.Mesh(new THREE.SphereGeometry(0.28, 16, 12), brassMat);
    finialOrb.position.y = 4.12;
    finialOrb.castShadow = true;
    fountain.add(finialOrb);

    const crownNozzle = new THREE.Mesh(new THREE.CylinderGeometry(0.08, 0.16, 0.42, 12), brassMat);
    crownNozzle.position.y = 4.42;
    fountain.add(crownNozzle);

    // 8 delicate brass lotus crown petals cupping the nozzle
    const lotusPetalGeo = new THREE.ConeGeometry(0.11, 0.34, 5);
    for (let i = 0; i < 8; i++) {
      const a = (i / 8) * Math.PI * 2;
      const lp = new THREE.Mesh(lotusPetalGeo, brassMat);
      lp.position.set(Math.cos(a) * 0.2, 4.26, Math.sin(a) * 0.2);
      lp.rotation.z = -Math.cos(a) * 0.58;
      lp.rotation.x = Math.sin(a) * 0.58;
      fountain.add(lp);
    }

    // 8 vertical sculpted marble flutes ringing the main pedestal column
    for (let i = 0; i < 8; i++) {
      const a = (i / 8) * Math.PI * 2;
      const flute = new THREE.Mesh(new THREE.CylinderGeometry(0.055, 0.075, 0.85, 6), marbleTrim);
      flute.position.set(Math.cos(a) * 0.9, 1.05, Math.sin(a) * 0.9);
      fountain.add(flute);
    }

    // Crisp gilded brass base collar ring wrapping the plinth step
    const plinthCollar = new THREE.Mesh(new THREE.TorusGeometry(5.54, 0.045, 8, 64), brassMat);
    plinthCollar.rotation.x = Math.PI / 2;
    plinthCollar.position.y = 0.17;
    fountain.add(plinthCollar);

    // Baked contact AO grounding the stepped marble plinth onto the wet compass plaza
    this._addContactAO(fountain, { shape: 'radial', y: 0.052, sx: 13.8, sz: 13.8, opacity: 0.46 });
    // Deep recessed underside crease AO under the Lower Bowl, Upper Bowl, and outer basin rim overhang
    const makeUndersideAORing = (innerR, outerR, y, opacity) => {
      const geo = new THREE.RingGeometry(innerR, outerR, 48);
      const pos = geo.attributes.position;
      const uvs = geo.attributes.uv;
      for (let i = 0; i < pos.count; i++) {
        const r = Math.hypot(pos.getX(i), pos.getY(i));
        const t = (r - innerR) / Math.max(0.001, outerR - innerR);
        // Strip texture is darkest at v=0.5, feathered to 0 at v=0 and v=1
        uvs.setXY(i, 0.5, 0.5 + t * 0.48);
      }
      const mat = new THREE.MeshBasicMaterial({
        map: this._aoStripTex,
        transparent: true,
        opacity,
        depthWrite: false,
        side: THREE.DoubleSide,
      });
      const ring = new THREE.Mesh(geo, mat);
      ring.rotation.x = -Math.PI / 2;
      ring.position.y = y;
      fountain.add(ring);
    };
    makeUndersideAORing(0.86, 2.58, 1.56, 0.56); // Lower Bowl underside crease
    makeUndersideAORing(0.48, 1.58, 2.98, 0.54); // Upper Bowl underside crease
    makeUndersideAORing(4.52, 5.46, 0.175, 0.36); // Outer basin wall base crease on plinth

    // 5. PURE REAL-WORLD ROYAL FOUNTAIN WATER (ZERO rigid pipes, ZERO crossed bottom-to-top jets!)
    //    - 3,420 GPU-simulated ballistic droplets (g = 9.81 m/s², 0 CPU cost per frame!)
    //    - Two gossamer 360° translucent GLSL falling water veils over the carved bowl lips
    //    - One majestic pressurized center plume + 16 brass spout droplet cascades + real splash bounce!
    const GRAVITY = 9.81;

    // 5a. Gossamer 360° Translucent Overflow Water Curtain Shader (real sheet of falling water!)
    this.fountainStreamUniforms = {
      uTime: { value: 0 },
      uWaterTint: { value: new THREE.Color(0x9be2f2) },
      uHighlight: { value: new THREE.Color(0xf6fdff) },
    };

    const curtainMat = new THREE.ShaderMaterial({
      uniforms: this.fountainStreamUniforms,
      transparent: true,
      depthWrite: false,
      side: THREE.DoubleSide,
      vertexShader: `
        varying vec2 vUv;
        varying vec3 vNormalW;
        varying vec3 vViewDir;
        void main() {
          vUv = uv;
          vec4 wp = modelMatrix * vec4(position, 1.0);
          vNormalW = normalize(mat3(modelMatrix) * normal);
          vViewDir = normalize(cameraPosition - wp.xyz);
          gl_Position = projectionMatrix * viewMatrix * wp;
        }
      `,
      fragmentShader: `
        uniform float uTime;
        uniform vec3 uWaterTint;
        uniform vec3 uHighlight;
        varying vec2 vUv;
        varying vec3 vNormalW;
        varying vec3 vViewDir;

        void main() {
          // vUv.y = 0 at splash bottom, 1 at bowl lip top; vUv.x wraps 0..1 around rim
          float fall = 1.0 - vUv.y;
          float angle = vUv.x * 6.283185;

          // Organic vertical ribbons & shimmering sheet breakup as water accelerates downward
          float r1 = sin(angle * 18.0 + sin(fall * 7.0 - uTime * 7.5) * 0.65);
          float r2 = sin(angle * 31.0 - fall * 18.0 + uTime * 11.5);
          float r3 = cos(angle * 11.0 + fall * 26.0 - uTime * 14.0);
          float streak = smoothstep(-0.15, 0.9, r1 * 0.4 + r2 * 0.35 + r3 * 0.25);

          // Fine lacy breakup near the bottom where the thin sheet splits into droplets
          float breakup = mix(1.0, smoothstep(0.18, 0.85, streak + 0.15), smoothstep(0.35, 1.0, fall));

          // Fresnel glint catches the light softly along grazing edges
          float ndv = abs(dot(normalize(vNormalW), normalize(vViewDir)));
          float fresnel = pow(1.0 - ndv, 2.0);

          // Frothy white lip crest where water rolls over the marble bowl edge
          float lipFoam = smoothstep(0.84, 0.99, vUv.y);
          // Soft bottom splash feather
          float bottomFade = smoothstep(0.0, 0.14, vUv.y);
          float topFade = 1.0 - smoothstep(0.96, 1.0, vUv.y);

          vec3 col = mix(uWaterTint, uHighlight, clamp(lipFoam * 0.92 + streak * 0.48 + fresnel * 0.72, 0.0, 1.0));
          float alpha = clamp((0.08 + streak * 0.14 + fresnel * 0.18 + lipFoam * 0.28) * breakup * bottomFade * topFade, 0.0, 0.38);

          gl_FragColor = vec4(col, alpha);
        }
      `,
    });

    // Helper: builds a parabolic gravity-curved 360° LatheGeometry veil spilling smoothly over a bowl rim
    const buildOverflowVeil = (rStart, yStart, rEnd, yEnd, outwardSpeed = 0.38) => {
      const dropH = yStart - yEnd;
      const T = Math.sqrt((2 * dropH) / GRAVITY);
      const pts = [];
      const steps = 16;
      for (let i = 0; i <= steps; i++) {
        // Sample from bottom (yEnd) -> top (yStart) so LatheGeometry v=0 is bottom, v=1 is lip
        const u = 1 - i / steps;
        const t = u * T;
        const r = Math.min(rEnd, rStart + outwardSpeed * t);
        const y = yStart - 0.5 * GRAVITY * t * t;
        pts.push(new THREE.Vector2(r, y));
      }
      return new THREE.LatheGeometry(pts, 64);
    };

    // Upper Bowl -> Lower Bowl 360° water veil (spills gracefully over rolled lip r = 1.66)
    const upperVeil = new THREE.Mesh(
      buildOverflowVeil(1.66, 3.38, 1.92, 1.98, 0.42),
      curtainMat
    );
    fountain.add(upperVeil);

    // Lower Bowl -> Main Pool 360° water veil (spills over lip r = 2.71)
    const lowerVeil = new THREE.Mesh(
      buildOverflowVeil(2.71, 2.04, 3.04, 0.72, 0.5),
      curtainMat
    );
    fountain.add(lowerVeil);

    // 16 subtle brass spouts ringing the Lower Bowl rim (water pours as pure GPU droplet streams below!)
    for (let i = 0; i < 16; i++) {
      const a = (i / 16) * Math.PI * 2;
      const spout = new THREE.Mesh(new THREE.CylinderGeometry(0.03, 0.046, 0.16, 6), brassMat);
      spout.position.set(Math.cos(a) * 2.68, 2.02, Math.sin(a) * 2.68);
      spout.rotation.z = Math.cos(a) * Math.PI * 0.5;
      spout.rotation.x = -Math.sin(a) * Math.PI * 0.5;
      fountain.add(spout);
    }

    // 5b. GPU Ballistic Particle System — 3,420 CRISP, razor-sharp real-gravity water droplets!
    const droplets = [];
    const pushDrop = (px, py, pz, vx, vy, vz, tMax, size, phase, kind) => {
      droplets.push({ px, py, pz, vx, vy, vz, tMax, size, phase, kind });
    };

    // Deterministic fast PRNG for reproducible lush fountain spray
    let seed = 777123;
    const rng = () => {
      seed = (seed * 1664525 + 1013904223) >>> 0;
      return seed / 4294967296;
    };

    // (1) Majestic Central Crown Plume (960 crisp droplets shooting up -> slowing at apex -> raining into Upper Bowl!)
    for (let i = 0; i < 960; i++) {
      const ang = rng() * Math.PI * 2;
      const isCore = i < 420;
      const speedR = isCore ? 0.03 + rng() * 0.18 : 0.18 + rng() * 0.62;
      const vy0 = isCore ? 5.2 + rng() * 1.4 : 4.2 + rng() * 1.6;
      const y0 = 4.54;
      const tMax = (vy0 + Math.sqrt(vy0 * vy0 + 2 * GRAVITY * (y0 - 3.32))) / GRAVITY;
      pushDrop(
        Math.cos(ang) * 0.025,
        y0,
        Math.sin(ang) * 0.025,
        Math.cos(ang) * speedR,
        vy0,
        Math.sin(ang) * speedR,
        tMax,
        isCore ? 10 + rng() * 6 : 7 + rng() * 6,
        rng(),
        0.0
      );
    }

    // (2) Upper Bowl Rim Cascade Droplets (720 fine sparkling droplets spilling off the upper marble lip!)
    for (let i = 0; i < 720; i++) {
      const ang = rng() * Math.PI * 2;
      const r0 = 1.66 + rng() * 0.02;
      const y0 = 3.38;
      const outSpeed = 0.28 + rng() * 0.28;
      const vy0 = 0.05 + rng() * 0.18;
      const tMax = (vy0 + Math.sqrt(vy0 * vy0 + 2 * GRAVITY * (y0 - 1.98))) / GRAVITY;
      pushDrop(
        Math.cos(ang) * r0,
        y0,
        Math.sin(ang) * r0,
        Math.cos(ang) * outSpeed,
        vy0,
        Math.sin(ang) * outSpeed,
        tMax,
        6.5 + rng() * 5.5,
        rng(),
        0.1
      );
    }

    // (3) 16 Crisp Brass Spout Droplet Streams (1,120 tight sparkling droplets — ZERO blurry clouds!)
    for (let s = 0; s < 16; s++) {
      const baseAng = (s / 16) * Math.PI * 2;
      const cosA = Math.cos(baseAng);
      const sinA = Math.sin(baseAng);
      const perSpout = 70;
      for (let k = 0; k < perSpout; k++) {
        const jitterAng = baseAng + (rng() - 0.5) * 0.016;
        const speedOut = 1.32 + (rng() - 0.5) * 0.11;
        const vy0 = 0.62 + (rng() - 0.5) * 0.11;
        const y0 = 2.02;
        const tMax = (vy0 + Math.sqrt(vy0 * vy0 + 2 * GRAVITY * (y0 - 0.72))) / GRAVITY;
        pushDrop(
          cosA * 2.75,
          y0,
          sinA * 2.75,
          Math.cos(jitterAng) * speedOut,
          vy0,
          Math.sin(jitterAng) * speedOut,
          tMax,
          8 + rng() * 5.5,
          (k / perSpout + rng() * 0.04) % 1,
          0.2
        );
      }
    }

    // (4) Active Splash Bounce Micro-Droplets (620 tiny crisp sparkling splash beads!)
    for (let i = 0; i < 620; i++) {
      let sx, sy, sz;
      if (i < 160) {
        const a = rng() * Math.PI * 2;
        const r = 0.12 + rng() * 0.76;
        sx = Math.cos(a) * r;
        sy = 3.33;
        sz = Math.sin(a) * r;
      } else if (i < 330) {
        const a = rng() * Math.PI * 2;
        const r = 1.82 + rng() * 0.28;
        sx = Math.cos(a) * r;
        sy = 1.99;
        sz = Math.sin(a) * r;
      } else {
        const spoutIdx = i % 16;
        const a = (spoutIdx / 16) * Math.PI * 2 + (rng() - 0.5) * 0.08;
        const r = 3.42 + (rng() - 0.5) * 0.34;
        sx = Math.cos(a) * r;
        sy = 0.73;
        sz = Math.sin(a) * r;
      }
      const bAng = rng() * Math.PI * 2;
      const bSpd = 0.18 + rng() * 0.42;
      const bVy = 0.9 + rng() * 0.95;
      const tMax = (2 * bVy) / GRAVITY;
      pushDrop(sx, sy, sz, Math.cos(bAng) * bSpd, bVy, Math.sin(bAng) * bSpd, tMax, 5 + rng() * 4.5, rng(), 0.3);
    }

    // Pack all 3,420 water streaks into GPU instanced attributes (0 CPU loop overhead per frame!)
    const dCount = droplets.length;
    const aOrigin = new Float32Array(dCount * 3);
    const aVel = new Float32Array(dCount * 3);
    const aMeta = new Float32Array(dCount * 3); // x: tMax, y: phase, z: baseWidth

    for (let i = 0; i < dCount; i++) {
      const d = droplets[i];
      aOrigin[i * 3] = d.px;
      aOrigin[i * 3 + 1] = d.py;
      aOrigin[i * 3 + 2] = d.pz;
      aVel[i * 3] = d.vx;
      aVel[i * 3 + 1] = d.vy;
      aVel[i * 3 + 2] = d.vz;
      aMeta[i * 3] = d.tMax;
      aMeta[i * 3 + 1] = d.phase;
      // Convert to slim real-world ribbon width in meters (never fat round dots!)
      aMeta[i * 3 + 2] = Math.max(0.014, Math.min(0.036, d.size * 0.0028));
    }

    const baseQuad = new THREE.PlaneGeometry(1, 1);
    const gpuStreakGeo = new THREE.InstancedBufferGeometry();
    gpuStreakGeo.index = baseQuad.index;
    gpuStreakGeo.attributes.position = baseQuad.attributes.position;
    gpuStreakGeo.attributes.uv = baseQuad.attributes.uv;
    gpuStreakGeo.setAttribute('aOrigin', new THREE.InstancedBufferAttribute(aOrigin, 3));
    gpuStreakGeo.setAttribute('aVel', new THREE.InstancedBufferAttribute(aVel, 3));
    gpuStreakGeo.setAttribute('aMeta', new THREE.InstancedBufferAttribute(aMeta, 3));
    gpuStreakGeo.instanceCount = dCount;
    baseQuad.dispose();

    const gpuStreakMat = new THREE.ShaderMaterial({
      uniforms: this.fountainStreamUniforms,
      transparent: true,
      depthWrite: false,
      side: THREE.DoubleSide,
      vertexShader: `
        attribute vec3 aOrigin;
        attribute vec3 aVel;
        attribute vec3 aMeta;
        uniform float uTime;
        varying vec2 vUv;
        varying float vLife;
        varying float vSpeedFactor;
        void main() {
          vUv = uv;
          float tMax = max(aMeta.x, 0.05);
          float phase = aMeta.y;
          float baseWidth = aMeta.z;

          // Continuous physical flight time along ballistic arc
          float t = mod(uTime * 0.92 + phase * tMax, tMax);
          vLife = t / tMax;

          // Exact Newtonian gravity position: p(t) = p0 + v0*t + 0.5*g*t^2
          vec3 center = aOrigin + aVel * t;
          center.y -= 4.905 * t * t;

          // Instantaneous velocity vector v(t) = (vx, vy - g*t, vz)
          vec3 vel = vec3(aVel.x, aVel.y - 9.81 * t, aVel.z);
          float speed = length(vel);
          vSpeedFactor = clamp(speed / 6.0, 0.0, 1.0);

          // Real motion-blur streak stretching along exact flow direction!
          vec3 dir = speed > 0.001 ? vel / speed : vec3(0.0, 1.0, 0.0);
          vec3 toCam = normalize(cameraPosition - center);
          vec3 side = cross(dir, toCam);
          float sideLen = length(side);
          side = sideLen > 0.001 ? side / sideLen : vec3(1.0, 0.0, 0.0);

          // Fast launch & gravity fall -> long silky streaks; slow apex -> compact teardrop
          float streakLen = clamp(speed * 0.068, 0.055, 0.42);
          // Slightly thinner as water speeds up and stretches out
          float width = baseWidth * (1.0 + vLife * 0.25);

          vec3 worldPos = center + dir * (position.y * streakLen) + side * (position.x * width);
          gl_Position = projectionMatrix * viewMatrix * vec4(worldPos, 1.0);
        }
      `,
      fragmentShader: `
        uniform vec3 uWaterTint;
        uniform vec3 uHighlight;
        varying vec2 vUv;
        varying float vLife;
        varying float vSpeedFactor;
        void main() {
          // Tapered sleek water-thread / teardrop shape (vUv.y = 0 tail -> 1 leading head)
          float along = vUv.y;
          float across = abs(vUv.x - 0.5) * 2.0;

          // Wider near leading edge, gracefully tapered tail (ZERO round polka dots!)
          float widthProfile = mix(0.28, 1.0, sin(pow(along, 0.72) * 3.14159));
          float radial = across / max(widthProfile, 0.08);
          if (radial > 1.0) discard;

          float body = 1.0 - smoothstep(0.18, 1.0, radial);
          float tipFade = smoothstep(0.0, 0.16, along) * (1.0 - smoothstep(0.86, 1.0, along));
          float lifeFade = smoothstep(0.0, 0.04, vLife) * (1.0 - smoothstep(0.92, 1.0, vLife));

          // Bright sunlit water sheen running along the center thread
          float sheen = pow(max(1.0 - across, 0.0), 2.0);
          vec3 col = mix(uWaterTint, uHighlight, clamp(0.42 + vSpeedFactor * 0.35 + sheen * 0.48, 0.0, 1.0));
          float alpha = body * tipFade * lifeFade * (0.42 + vSpeedFactor * 0.28);

          gl_FragColor = vec4(col, alpha);
        }
      `,
    });

    this.fountainDroplets = new THREE.Mesh(gpuStreakGeo, gpuStreakMat);
    this.fountainDroplets.frustumCulled = false;
    fountain.add(this.fountainDroplets);
    // Clear old CPU droplet metadata so _animate() skips CPU loop completely!
    this.fountainDropletMeta = [];

    // 6. Animated Expanding Splash Ripple Rings aligned directly under the 16 brass spout landings!
    const rippleMatBase = new THREE.MeshBasicMaterial({
      color: 0xe6f9ff,
      transparent: true,
      opacity: 0.34,
      side: THREE.DoubleSide,
      depthWrite: false,
    });
    const rippleGeo = new THREE.RingGeometry(0.14, 0.2, 22);
    for (let i = 0; i < 16; i++) {
      const a = (i / 16) * Math.PI * 2;
      const sx = Math.cos(a) * 3.52;
      const sz = Math.sin(a) * 3.52;
      const rMat = rippleMatBase.clone();
      const ring = new THREE.Mesh(rippleGeo, rMat);
      ring.rotation.x = -Math.PI / 2;
      ring.position.set(sx, 0.734, sz);
      fountain.add(ring);
      this.fountainRipples.push({ mesh: ring, mat: rMat, phase: i * 0.22 });
    }

    // 7. Delicate airy mist halo around plume crest & lower splash zone
    const mistCount = 68;
    const mistPos = new Float32Array(mistCount * 3);
    for (let i = 0; i < mistCount; i++) {
      const a = rng() * Math.PI * 2;
      const isCrest = i < 24;
      const r = isCrest ? rng() * 0.42 : 3.15 + rng() * 0.65;
      mistPos[i * 3] = Math.cos(a) * r;
      mistPos[i * 3 + 1] = isCrest ? 5.9 + rng() * 0.7 : 0.76 + rng() * 0.42;
      mistPos[i * 3 + 2] = Math.sin(a) * r;
    }
    const mistGeo = new THREE.BufferGeometry();
    mistGeo.setAttribute('position', new THREE.BufferAttribute(mistPos, 3));
    const mistMat = new THREE.PointsMaterial({
      size: 0.56,
      map: createSoftGlowTexture(),
      color: 0xecfaff,
      transparent: true,
      opacity: 0.14,
      depthWrite: false,
    });
    this.fountainMist = new THREE.Points(mistGeo, mistMat);
    fountain.add(this.fountainMist);

    // 9. Warm golden underwater fountain lights (gorgeous at Sunset & Twilight!)
    for (let i = 0; i < 4; i++) {
      const a = (i / 4) * Math.PI * 2 + Math.PI / 4;
      const uLight = new THREE.PointLight(0x6de3ff, 0.4, 14, 1.5);
      uLight.position.set(Math.cos(a) * 2.8, 1.1, Math.sin(a) * 2.8);
      fountain.add(uLight);
      this.fountainGlowLights.push(uLight);

      // The visible lamp on the basin floor that this light comes from
      const lens = new THREE.Mesh(new THREE.SphereGeometry(0.17, 12, 8), this.fountainLensMat);
      lens.position.set(uLight.position.x, 0.27, uLight.position.z);
      lens.scale.y = 0.45;
      fountain.add(lens);
    }
  }

  _buildHedgesAndUrns() {
    // Low manicured boxwood hedge arcs framing the 4 inner Rose Parterre quadrants!
    const hedgeMat = attachWorldFbmNoise(
      new THREE.MeshStandardMaterial({
        map: this.hedgeFoliageTex,
        roughness: 0.9,
        metalness: 0.0,
      }),
      {
        cacheKey: 'fbm-boxwood-hedge-v1',
        scale: 1.75,
        strength: 0.56,
        tintLow: new THREE.Color(0x557548),
        tintHigh: new THREE.Color(0xcde29c),
        stretch: new THREE.Vector3(1.0, 1.4, 1.0),
      }
    );

    for (let q = 0; q < 4; q++) {
      const startAngle = q * (Math.PI / 2) + 0.24;
      const arcLen = Math.PI / 2 - 0.48;
      [12.75, 23.15].forEach((r) => {
        const hedge = new THREE.Mesh(
          new THREE.TorusGeometry(r, 0.36, 7, 28, arcLen),
          hedgeMat
        );
        hedge.rotation.x = Math.PI / 2;
        hedge.rotation.z = startAngle;
        hedge.scale.set(1, 1, 1.35);
        hedge.position.y = 0.36;
        hedge.castShadow = true;
        hedge.receiveShadow = true;
        this.scene.add(hedge);
        this.collision.addArc(r, startAngle, arcLen, 0.36);

        // Baked contact AO strip darkening the soil mulch directly beneath each hedge arc
        const aoGeo = new THREE.RingGeometry(r - 0.62, r + 0.62, 28, 1, startAngle, arcLen);
        const pos = aoGeo.attributes.position;
        const uvs = aoGeo.attributes.uv;
        for (let i = 0; i < pos.count; i++) {
          const rad = Math.hypot(pos.getX(i), pos.getY(i));
          const v = (rad - (r - 0.62)) / 1.24;
          uvs.setXY(i, 0.5, v);
        }
        const aoMat = new THREE.MeshBasicMaterial({
          map: this._aoStripTex,
          transparent: true,
          opacity: 0.48,
          depthWrite: false,
          polygonOffset: true,
          polygonOffsetFactor: -2,
          polygonOffsetUnits: -2,
        });
        const aoStrip = new THREE.Mesh(aoGeo, aoMat);
        aoStrip.rotation.x = -Math.PI / 2;
        aoStrip.position.y = 0.024;
        aoStrip.renderOrder = 1;
        this.scene.add(aoStrip);
      });
    }

    // 8 Royal Sculpted LatheGeometry Marble Floral Urns (plantpots!) with REAL 3D flowers
    const marbleMat = new THREE.MeshStandardMaterial({
      color: 0xf1ece2,
      roughness: 0.38,
      metalness: 0.08,
      envMapIntensity: 0.85,
    });
    const trimMat = new THREE.MeshStandardMaterial({
      color: 0xd8cfc0,
      roughness: 0.46,
      metalness: 0.06,
    });
    const brassMat = new THREE.MeshStandardMaterial({
      color: 0xd9a84e,
      roughness: 0.26,
      metalness: 0.86,
      envMapIntensity: 1.25,
    });
    const soilMat = new THREE.MeshStandardMaterial({ color: 0x3b2c1e, roughness: 0.96 });
    const leafMat = new THREE.MeshStandardMaterial({ map: this.emeraldFoliageTex, roughness: 0.84 });

    // Classical curved Roman urn silhouette (LatheGeometry)
    const urnProfile = [
      new THREE.Vector2(0.0, 0.0),
      new THREE.Vector2(0.32, 0.0),
      new THREE.Vector2(0.34, 0.07),
      new THREE.Vector2(0.24, 0.14),
      new THREE.Vector2(0.16, 0.26),
      new THREE.Vector2(0.22, 0.38),
      new THREE.Vector2(0.46, 0.56),
      new THREE.Vector2(0.56, 0.78),
      new THREE.Vector2(0.52, 0.92),
      new THREE.Vector2(0.62, 0.98), // rolled rim lip
      new THREE.Vector2(0.62, 1.05),
      new THREE.Vector2(0.54, 1.06),
      new THREE.Vector2(0.48, 0.96),
      new THREE.Vector2(0.42, 0.82),
    ];
    const urnGeo = new THREE.LatheGeometry(urnProfile, 28);

    const potSpeciesCycle = ['rose', 'tulip', 'peony', 'marigold'];
    const potColorPalettes = [
      ['#e63946', '#ff8fab', '#fff1e6'],
      ['#ffb703', '#ff6b35', '#e63946'],
      ['#ff5c8a', '#ffd6e0', '#ffffff'],
      ['#ff9e00', '#ffbe0b', '#fb8500'],
    ];

    const urnCoords = [
      [3.35, 11.4], [-3.35, 11.4],
      [3.35, -11.4], [-3.35, -11.4],
      [11.4, 3.35], [11.4, -3.35],
      [-11.4, 3.35], [-11.4, -3.35],
    ];

    urnCoords.forEach(([x, z], idx) => {
      const g = new THREE.Group();
      g.position.set(x, 0, z);
      this.collision.addCircle(x, z, 0.65);

      // Stepped classical square pedestal base + cap molding
      const baseFoot = new THREE.Mesh(new THREE.BoxGeometry(1.06, 0.14, 1.06), trimMat);
      baseFoot.position.y = 0.07;
      baseFoot.receiveShadow = true;
      g.add(baseFoot);
      this._addContactAO(g, { shape: 'rect', y: 0.053, sx: 1.52, sz: 1.52, opacity: 0.5 });

      const plinth = new THREE.Mesh(new THREE.BoxGeometry(0.86, 0.44, 0.86), marbleMat);
      plinth.position.y = 0.36;
      plinth.castShadow = true;
      plinth.receiveShadow = true;
      g.add(plinth);

      const cap = new THREE.Mesh(new THREE.BoxGeometry(0.98, 0.1, 0.98), trimMat);
      cap.position.y = 0.62;
      cap.castShadow = true;
      g.add(cap);

      // Carved curved Roman urn body
      const urn = new THREE.Mesh(urnGeo, marbleMat);
      urn.position.y = 0.67;
      urn.castShadow = true;
      urn.receiveShadow = true;
      g.add(urn);

      // Subtle gilded brass collar ring & decorative side ring handles
      const collar = new THREE.Mesh(new THREE.TorusGeometry(0.53, 0.025, 6, 28), brassMat);
      collar.rotation.x = Math.PI / 2;
      collar.position.y = 1.44;
      g.add(collar);

      [-0.56, 0.56].forEach((hx) => {
        const handle = new THREE.Mesh(new THREE.TorusGeometry(0.085, 0.02, 6, 12), brassMat);
        handle.position.set(hx, 1.38, 0);
        handle.rotation.y = Math.PI / 2;
        g.add(handle);
      });

      // Dark rich potting soil mound inside the urn
      const soil = new THREE.Mesh(new THREE.CylinderGeometry(0.47, 0.42, 0.1, 18), soilMat);
      soil.position.y = 1.56;
      g.add(soil);

      // Soft trailing greenery tufts around the pot edge
      for (let t = 0; t < 6; t++) {
        const a = (t / 6) * Math.PI * 2;
        const tuft = new THREE.Mesh(new THREE.IcosahedronGeometry(0.22, 0), leafMat);
        tuft.position.set(Math.cos(a) * 0.34, 1.66, Math.sin(a) * 0.34);
        tuft.scale.set(1.1, 0.65, 1.1);
        g.add(tuft);
      }

      // REAL sculpted 3D flowers spilling gracefully out of the urn!
      const spId = potSpeciesCycle[idx % potSpeciesCycle.length];
      const spec = this.speciesLib[spId];
      const palette = potColorPalettes[idx % potColorPalettes.length];
      const centerMat = new THREE.MeshStandardMaterial({ color: spec.centerColor, roughness: 0.8 });
      const stemMat = new THREE.MeshStandardMaterial({ color: spec.stemColor, roughness: 0.78, side: THREE.DoubleSide });

      for (let f = 0; f < 6; f++) {
        const isCenter = f === 0;
        const a = (f / 5) * Math.PI * 2 + idx * 0.4;
        const r = isCenter ? 0 : 0.24;
        const pMat = new THREE.MeshStandardMaterial({
          color: palette[f % palette.length],
          map: this._rosePetalTex,
          normalMap: this._petalNormalTex,
          normalScale: new THREE.Vector2(0.4, 0.4),
          roughness: 0.46,
          side: THREE.DoubleSide,
        });

        const flower = new THREE.Group();
        flower.add(
          new THREE.Mesh(spec.petals, pMat),
          new THREE.Mesh(spec.center, centerMat),
          new THREE.Mesh(spec.stem, stemMat)
        );
        flower.position.set(Math.cos(a) * r, isCenter ? 1.54 : 1.46, Math.sin(a) * r);
        flower.rotation.y = -a + Math.PI / 2;
        flower.rotation.x = isCenter ? 0.08 : 0.32;
        flower.scale.setScalar(isCenter ? 0.92 : 0.76);
        g.add(flower);
      }

      this.scene.add(g);
    });
  }

  _buildPergolasAndBenches() {
    const marbleMat = new THREE.MeshStandardMaterial({
      color: 0xf4efe6,
      roughness: 0.44,
      metalness: 0.07,
      envMapIntensity: 0.85,
    });
    const trimMat = new THREE.MeshStandardMaterial({
      color: 0xdad1c1,
      roughness: 0.48,
      metalness: 0.06,
    });
    const ironMat = new THREE.MeshStandardMaterial({
      color: 0x20252b,
      roughness: 0.42,
      metalness: 0.78,
    });
    const brassMat = new THREE.MeshStandardMaterial({
      color: 0xd9a84e,
      roughness: 0.26,
      metalness: 0.88,
      envMapIntensity: 1.3,
    });
    const vineStemMat = new THREE.MeshStandardMaterial({
      color: 0x3b4d2b,
      roughness: 0.88,
    });

    // Gate marble only; these materials are not used elsewhere
    attachRimLight(marbleMat, this.rimUniforms, 1.2);
    attachRimLight(trimMat, this.rimUniforms, 1.2);

    // High-detail 512px alpha-cutout botanical ivy leaf cluster material
    const ivyTex = createIvyLeafClusterTexture();
    const ivyMat = new THREE.MeshStandardMaterial({
      map: ivyTex,
      alphaTest: 0.42,
      roughness: 0.56,
      metalness: 0.04,
      envMapIntensity: 0.65,
      side: THREE.DoubleSide,
    });
    attachBacklitGlow(ivyMat, this.sunUniforms, { strength: 4.2, tint: 0xf2ff8c, baseThickness: 1.0 });
    ivyMat.userData.batchSafeShader = true;

    // Gently curved 3D ivy spray card geometry (much richer than flat planes or rocky blobs!)
    const ivyCardGeo = new THREE.PlaneGeometry(0.68, 0.68, 3, 3);
    const icPos = ivyCardGeo.attributes.position;
    for (let i = 0; i < icPos.count; i++) {
      const x = icPos.getX(i);
      const y = icPos.getY(i);
      // Soft natural outward bow + droop
      icPos.setZ(i, 0.09 - (x * x + y * y) * 0.48);
    }
    ivyCardGeo.computeVertexNormals();

    // Helper: create a centered blossom-head-only clone so climbing roses sit 100% flush on vines
    const roseSpec = this.speciesLib.rose;
    const roseHeadGeo = roseSpec.petals.clone();
    const roseCenterGeo = roseSpec.center.clone();
    roseHeadGeo.computeBoundingBox();
    const roseMid = new THREE.Vector3();
    roseHeadGeo.boundingBox.getCenter(roseMid);
    roseHeadGeo.translate(-roseMid.x, -roseMid.y, -roseMid.z);
    roseCenterGeo.translate(-roseMid.x, -roseMid.y, -roseMid.z);
    const climbRoseColors = [0xc1121f, 0xe63946, 0xff6b8b, 0xffb3c6];
    const climbRoseCenterMat = new THREE.MeshStandardMaterial({ color: roseSpec.centerColor, roughness: 0.8 });

    const makeRoseBloom = (colorHex, scale = 0.68) => {
      const pMat = new THREE.MeshStandardMaterial({
        color: colorHex,
        map: this._rosePetalTex,
        normalMap: this._petalNormalTex,
        normalScale: new THREE.Vector2(0.4, 0.4),
        roughness: 0.46,
        side: THREE.DoubleSide,
      });
      const r = new THREE.Group();
      r.add(new THREE.Mesh(roseHeadGeo, pMat), new THREE.Mesh(roseCenterGeo, climbRoseCenterMat));
      r.scale.setScalar(scale);
      return r;
    };

    const addIvyCluster = (parent, x, y, z, rx, ry, rz, scale = 1) => {
      const cluster = new THREE.Group();
      cluster.position.set(x, y, z);
      cluster.rotation.set(rx, ry, rz);

      // Pair two crossed/offset curved leaf sprays for lush 3D volume from EVERY angle
      const c1 = new THREE.Mesh(ivyCardGeo, ivyMat);
      c1.scale.setScalar(scale);
      c1.castShadow = true;
      cluster.add(c1);

      const c2 = new THREE.Mesh(ivyCardGeo, ivyMat);
      c2.scale.setScalar(scale * 0.88);
      c2.rotation.y = Math.PI * 0.46;
      c2.rotation.z = 0.42;
      c2.castShadow = true;
      cluster.add(c2);

      parent.add(cluster);
    };

    const lanternBulbMat = new THREE.MeshStandardMaterial({
      color: 0xfff0c8,
      emissive: 0xffb84d,
      emissiveIntensity: 0.75,
      roughness: 0.18,
    });
    this.lanternBulbMats.push(lanternBulbMat);

    const archPositions = [
      { x: 0, z: 25.7, rot: 0 },
      { x: 0, z: -25.7, rot: 0 },
      { x: 25.7, z: 0, rot: Math.PI / 2 },
      { x: -25.7, z: 0, rot: Math.PI / 2 },
    ];

    archPositions.forEach(({ x, z, rot }, gateIdx) => {
      const group = new THREE.Group();
      group.position.set(x, 0, z);
      group.rotation.y = rot;
      [-2.8, 2.8].forEach((px) => {
        this.collision.addCircle(x + Math.cos(rot) * px, z - Math.sin(rot) * px, 0.52);
      });

      // Left & Right Classical White Marble Columns with Plinth & Capital
      [-2.8, 2.8].forEach((px, sideIdx) => {
        const baseStep = new THREE.Mesh(new THREE.BoxGeometry(0.96, 0.26, 0.96), trimMat);
        baseStep.position.set(px, 0.13, 0);
        baseStep.castShadow = true;
        baseStep.receiveShadow = true;
        group.add(baseStep);
        this._addContactAO(group, { shape: 'rect', x: px, y: 0.042, z: 0, sx: 1.54, sz: 1.54, opacity: 0.52 });

        const basePedestal = new THREE.Mesh(new THREE.BoxGeometry(0.76, 0.78, 0.76), marbleMat);
        basePedestal.position.set(px, 0.65, 0);
        basePedestal.castShadow = true;
        basePedestal.receiveShadow = true;
        group.add(basePedestal);

        const baseMolding = new THREE.Mesh(new THREE.TorusGeometry(0.32, 0.06, 8, 20), trimMat);
        baseMolding.rotation.x = Math.PI / 2;
        baseMolding.position.set(px, 1.08, 0);
        group.add(baseMolding);

        const pillar = new THREE.Mesh(new THREE.CylinderGeometry(0.24, 0.29, 3.05, 16), marbleMat);
        pillar.position.set(px, 2.6, 0);
        pillar.castShadow = true;
        pillar.receiveShadow = true;
        group.add(pillar);

        const colBand = new THREE.Mesh(new THREE.TorusGeometry(0.27, 0.03, 6, 18), brassMat);
        colBand.rotation.x = Math.PI / 2;
        colBand.position.set(px, 1.65, 0);
        group.add(colBand);

        const neck = new THREE.Mesh(new THREE.TorusGeometry(0.28, 0.055, 8, 20), trimMat);
        neck.rotation.x = Math.PI / 2;
        neck.position.set(px, 4.12, 0);
        group.add(neck);

        const cap = new THREE.Mesh(new THREE.BoxGeometry(0.78, 0.22, 0.78), marbleMat);
        cap.position.set(px, 4.26, 0);
        cap.castShadow = true;
        cap.receiveShadow = true;
        group.add(cap);

        // Twin organic woody climbing vines spiraling snugly OUTSIDE the marble column (zero clipping!)
        const makePillarVine = (phaseOffset, radiusPad) => {
          const vinePts = [];
          const steps = 22;
          for (let i = 0; i <= steps; i++) {
            const t = i / steps;
            const ang = t * Math.PI * 2.5 + phaseOffset;
            const colR = 0.29 - t * 0.05 + radiusPad;
            vinePts.push(new THREE.Vector3(px + Math.cos(ang) * colR, 1.05 + t * 3.12, Math.sin(ang) * colR));
          }
          return new THREE.CatmullRomCurve3(vinePts);
        };

        const pVineA = makePillarVine(sideIdx * Math.PI * 0.5, 0.025);
        const pVineB = makePillarVine(sideIdx * Math.PI * 0.5 + 1.9, 0.022);
        group.add(new THREE.Mesh(new THREE.TubeGeometry(pVineA, 32, 0.028, 6, false), vineStemMat));
        group.add(new THREE.Mesh(new THREE.TubeGeometry(pVineB, 28, 0.02, 6, false), vineStemMat));

        // Dense, lush, continuous textured ivy clusters wrapping smoothly up both columns!
        for (let s = 0; s < 22; s++) {
          const t = 0.04 + (s / 21) * 0.93;
          const pt = (s % 2 === 0 ? pVineA : pVineB).getPoint(t);
          const outAng = Math.atan2(pt.x - px, pt.z);
          addIvyCluster(
            group,
            pt.x + Math.sin(outAng) * 0.06,
            pt.y,
            pt.z + Math.cos(outAng) * 0.06,
            (s % 2 === 0 ? 0.16 : -0.16),
            outAng,
            (s * 0.65) % Math.PI,
            0.88 + (s % 3) * 0.16
          );
        }

        // Lush climbing roses facing clearly OUTWARD from the ivy on both columns
        for (let rIdx = 0; rIdx < 6; rIdx++) {
          const t = 0.12 + (rIdx / 5) * 0.8;
          const pt = pVineA.getPoint(t);
          const outAng = Math.atan2(pt.x - px, pt.z);
          const rose = makeRoseBloom(climbRoseColors[(rIdx + sideIdx + gateIdx) % climbRoseColors.length], 0.72);
          rose.position.set(
            pt.x + Math.sin(outAng) * 0.16,
            pt.y,
            pt.z + Math.cos(outAng) * 0.16
          );
          rose.rotation.set(Math.PI * 0.4, outAng, 0);
          group.add(rose);
        }
      });

      // Double-Arch Marble & Wrought-Iron Royal Gate Crown
      const archCenterY = 4.28;
      const archR = 2.8;
      const archTube = 0.22;

      const outerArch = new THREE.Mesh(new THREE.TorusGeometry(archR, archTube, 12, 48, Math.PI), marbleMat);
      outerArch.position.set(0, archCenterY, 0);
      outerArch.castShadow = true;
      outerArch.receiveShadow = true;
      group.add(outerArch);

      const innerIronArch = new THREE.Mesh(new THREE.TorusGeometry(2.42, 0.06, 8, 40, Math.PI), ironMat);
      innerIronArch.position.set(0, archCenterY, 0);
      group.add(innerIronArch);

      for (let k = 1; k < 12; k++) {
        const a = (k / 12) * Math.PI;
        const spoke = new THREE.Mesh(new THREE.CylinderGeometry(0.025, 0.025, 0.42, 6), ironMat);
        spoke.position.set(Math.cos(a) * 2.6, archCenterY + Math.sin(a) * 2.6, 0);
        spoke.rotation.z = a - Math.PI / 2;
        group.add(spoke);
      }

      // Carved Stone Keystone Block + Elevated Gilded Brass Crest Medallion (zero sinking!)
      const keystone = new THREE.Mesh(new THREE.BoxGeometry(0.68, 0.56, 0.56), trimMat);
      keystone.position.set(0, archCenterY + archR, 0);
      keystone.castShadow = true;
      group.add(keystone);

      const crest = new THREE.Mesh(new THREE.CylinderGeometry(0.32, 0.32, 0.14, 20), brassMat);
      crest.rotation.x = Math.PI / 2;
      crest.position.set(0, archCenterY + archR + 0.48, 0);
      crest.castShadow = true;
      group.add(crest);

      const crestRing = new THREE.Mesh(new THREE.TorusGeometry(0.34, 0.04, 8, 24), brassMat);
      crestRing.position.set(0, archCenterY + archR + 0.48, 0);
      group.add(crestRing);

      // Hanging warm brass lantern cleanly anchored to a mounting ring on the iron arch!
      const mountRing = new THREE.Mesh(new THREE.TorusGeometry(0.08, 0.02, 6, 12), brassMat);
      mountRing.position.set(0, archCenterY + 2.38, 0);
      group.add(mountRing);

      const chain = new THREE.Mesh(new THREE.CylinderGeometry(0.02, 0.02, 0.52, 6), ironMat);
      chain.position.set(0, archCenterY + 2.12, 0);
      group.add(chain);

      const lCap = new THREE.Mesh(new THREE.ConeGeometry(0.24, 0.18, 6), ironMat);
      lCap.position.set(0, archCenterY + 1.84, 0);
      group.add(lCap);

      const lGlobe = new THREE.Mesh(new THREE.SphereGeometry(0.16, 12, 10), lanternBulbMat);
      lGlobe.position.set(0, archCenterY + 1.64, 0);
      group.add(lGlobe);
      // The globe hangs on the gate's center line, so rotation does not move it
      this.lanternPositions.push(new THREE.Vector3(x, lGlobe.position.y, z));

      // Exact torus-surface-wrapping woody vines (ZERO clipping through the marble arch!)
      const buildWrappedArchVine = (wrapPhase, turns, tubeR) => {
        const pts = [];
        const segs = 36;
        for (let i = 0; i <= segs; i++) {
          const t = i / segs;
          const a = t * Math.PI;
          // Wrap angle around the torus tube cross-section (always stays outside archTube!)
          const wrap = t * Math.PI * 2 * turns + wrapPhase;
          const surfDist = archTube + 0.04;
          const r = archR + Math.cos(wrap) * surfDist;
          const z = Math.sin(wrap) * surfDist;
          pts.push(new THREE.Vector3(Math.cos(a) * r, archCenterY + Math.sin(a) * r, z));
        }
        const curve = new THREE.CatmullRomCurve3(pts);
        group.add(new THREE.Mesh(new THREE.TubeGeometry(curve, 52, tubeR, 6, false), vineStemMat));
        return curve;
      };

      const archCurveA = buildWrappedArchVine(0.3, 2.2, 0.03);
      const archCurveB = buildWrappedArchVine(Math.PI + 0.3, 2.0, 0.024);

      // Rich, dense, continuous textured 3D ivy garland hugging the wrapped arch vines!
      const clusterCount = 44;
      for (let i = 0; i < clusterCount; i++) {
        const t = 0.01 + (i / (clusterCount - 1)) * 0.98;
        const a = t * Math.PI;
        const curve = i % 2 === 0 ? archCurveA : archCurveB;
        const pt = curve.getPoint(t);

        // Compute true outward normal from torus centerline for perfect flush seating
        const cx = Math.cos(a) * archR;
        const cy = archCenterY + Math.sin(a) * archR;
        const nx = pt.x - cx;
        const ny = pt.y - cy;
        const nz = pt.z;
        const nLen = Math.hypot(nx, ny, nz) || 1;
        const px = pt.x + (nx / nLen) * 0.06;
        const py = pt.y + (ny / nLen) * 0.06;
        const pz = pt.z + (nz / nLen) * 0.06;

        addIvyCluster(
          group,
          px,
          py,
          pz,
          (nz / nLen) * 0.25,
          Math.atan2(nx, nz) * 0.35,
          a - Math.PI / 2 + (i % 3) * 0.25,
          0.95 + (i % 3) * 0.16
        );
      }

      // Lush 3D climbing roses placed clearly OUTSIDE the ivy canopy & facing straight OUTWARD!
      for (let r = 0; r < 9; r++) {
        const t = 0.06 + (r / 8) * 0.88;
        const a = t * Math.PI;
        // Skip directly behind the central keystone crest
        if (Math.abs(t - 0.5) < 0.06) continue;

        [-1, 1].forEach((zSign) => {
          const rose = makeRoseBloom(climbRoseColors[(r + (zSign > 0 ? 0 : 2) + gateIdx) % climbRoseColors.length], 0.82);
          rose.position.set(
            Math.cos(a) * (archR + 0.18),
            archCenterY + Math.sin(a) * (archR + 0.18),
            zSign * 0.3
          );
          // Point blossom face outward toward visitors walking up either side of the gate!
          rose.rotation.set(zSign > 0 ? Math.PI * 0.42 : -Math.PI * 0.42, 0, (a - Math.PI / 2) * 0.4);
          group.add(rose);
        });
      }

      this.scene.add(group);
    });

    // 8 Classic Slatted Wood & Ornate Cast-Iron Park Benches facing the Fountain
    const woodMat = new THREE.MeshStandardMaterial({
      color: 0xffffff,
      map: this._woodSlatLight.map,
      normalMap: this._woodSlatLight.normalMap,
      normalScale: new THREE.Vector2(0.95, 0.95),
      roughness: 0.68,
    });
    const woodDarkMat = new THREE.MeshStandardMaterial({
      color: 0xffffff,
      map: this._woodSlatDark.map,
      normalMap: this._woodSlatDark.normalMap,
      normalScale: new THREE.Vector2(1.0, 1.0),
      roughness: 0.72,
    });
    for (let i = 0; i < 8; i++) {
      const a = (i / 8) * Math.PI * 2 + Math.PI / 8;
      const bench = new THREE.Group();
      bench.position.set(Math.cos(a) * 9.5, 0, Math.sin(a) * 9.5);
      bench.rotation.y = -a - Math.PI / 2;
      // Three circles along the seat
      [-0.7, 0, 0.7].forEach((offset) => {
        this.collision.addCircle(
          bench.position.x + Math.cos(bench.rotation.y) * offset,
          bench.position.z - Math.sin(bench.rotation.y) * offset,
          0.42
        );
      });

      // Baked contact AO anchoring the bench seat & cast-iron leg frame onto the marble plaza
      this._addContactAO(bench, { shape: 'rect', y: 0.054, z: -0.02, sx: 2.65, sz: 1.08, opacity: 0.48 });

      // 4 sculpted wooden seat slats
      for (let s = 0; s < 4; s++) {
        const slat = new THREE.Mesh(
          new THREE.BoxGeometry(2.15, 0.055, 0.13),
          s % 2 === 0 ? woodMat : woodDarkMat
        );
        slat.position.set(0, 0.46, -0.2 + s * 0.15);
        slat.castShadow = true;
        bench.add(slat);
      }

      // 3 angled backrest slats
      for (let b = 0; b < 3; b++) {
        const bSlat = new THREE.Mesh(
          new THREE.BoxGeometry(2.15, 0.11, 0.055),
          b % 2 === 0 ? woodMat : woodDarkMat
        );
        bSlat.position.set(0, 0.66 + b * 0.145, -0.25 - b * 0.025);
        bSlat.rotation.x = -0.18;
        bSlat.castShadow = true;
        bench.add(bSlat);
      }

      // Ornate curved cast-iron legs & rounded armrests on both ends
      [-0.92, 0.92].forEach((lx) => {
        const legFront = new THREE.Mesh(new THREE.BoxGeometry(0.07, 0.46, 0.07), ironMat);
        legFront.position.set(lx, 0.23, 0.22);
        bench.add(legFront);

        const legBack = new THREE.Mesh(new THREE.BoxGeometry(0.07, 0.98, 0.07), ironMat);
        legBack.position.set(lx, 0.49, -0.28);
        legBack.rotation.x = -0.1;
        bench.add(legBack);

        const armrest = new THREE.Mesh(new THREE.BoxGeometry(0.08, 0.06, 0.56), ironMat);
        armrest.position.set(lx, 0.66, -0.02);
        bench.add(armrest);

        const railBar = new THREE.Mesh(new THREE.BoxGeometry(0.07, 0.06, 0.54), ironMat);
        railBar.position.set(lx, 0.42, -0.02);
        bench.add(railBar);
      });

      this.scene.add(bench);
    }
  }

  _buildLanterns() {
    const ironMat = new THREE.MeshStandardMaterial({ color: 0x1e2328, roughness: 0.42, metalness: 0.76 });
    const bulbMat = new THREE.MeshStandardMaterial({
      color: 0xfff0c8,
      emissive: 0xffb84d,
      emissiveIntensity: 0.75,
      roughness: 0.18,
    });
    this.lanternBulbMats.push(bulbMat);

    const rings = [
      // Avenue skipping leaves only odd-numbered inner posts, so every one gets a light
      { r: 10.6, count: 8, lightEvery: 1 },
      { r: 27.9, count: 16, lightEvery: 4 },
    ];

    rings.forEach(({ r, count, lightEvery }) => {
      for (let i = 0; i < count; i++) {
        const a = (i / count) * Math.PI * 2 + 0.18;
        const x = Math.cos(a) * r;
        const z = Math.sin(a) * r;
        if (Math.abs(x) < 3.0 || Math.abs(z) < 3.0) continue;

        const post = new THREE.Mesh(new THREE.CylinderGeometry(0.055, 0.11, 3.1, 8), ironMat);
        post.position.set(x, 1.55, z);
        post.castShadow = true;
        this.scene.add(post);
        this.collision.addCircle(x, z, 0.14);

        const cap = new THREE.Mesh(new THREE.ConeGeometry(0.28, 0.22, 6), ironMat);
        cap.position.set(x, 3.46, z);
        this.scene.add(cap);

        const globe = new THREE.Mesh(new THREE.SphereGeometry(0.2, 10, 8), bulbMat);
        globe.position.set(x, 3.18, z);
        this.lanternPositions.push(globe.position.clone());
        this.scene.add(globe);

        if (i % lightEvery === 0 && this.lanternLights.length < 8) {
          const pLight = new THREE.PointLight(0xffb85c, 1.0, 18, 1.65);
          pLight.position.set(x, 3.18, z);
          this.scene.add(pLight);
          this.lanternLights.push(pLight);
        }
      }
    });
  }

  _buildTrees() {
    const barkTex = createBarkTexture();
    const trunkMat = new THREE.MeshStandardMaterial({ map: barkTex, roughness: 0.92 });
    const sakuraMat = new THREE.MeshStandardMaterial({
      map: this.sakuraFoliageTex,
      roughness: 0.84,
      color: 0xffeef4,
    });
    const emeraldMat = new THREE.MeshStandardMaterial({
      map: this.emeraldFoliageTex,
      roughness: 0.86,
      color: 0xeaf5e4,
    });

    const addNaturalTree = (x, z, scale = 1, isSakura = true) => {
      const g = new THREE.Group();
      g.position.set(x, 0, z);
      g.scale.setScalar(scale);
      this.collision.addCircle(x, z, 0.44 * scale);

      // Tapered trunk
      const trunk = new THREE.Mesh(new THREE.CylinderGeometry(0.22, 0.44, 4.3, 8), trunkMat);
      trunk.position.y = 2.15;
      trunk.castShadow = true;
      trunk.receiveShadow = true;
      g.add(trunk);

      // Angled secondary limbs for authentic silhouette when viewed from below
      for (let b = 0; b < 3; b++) {
        const ang = (b / 3) * Math.PI * 2 + 0.5;
        const limb = new THREE.Mesh(new THREE.CylinderGeometry(0.08, 0.16, 2.2, 5), trunkMat);
        limb.position.set(Math.cos(ang) * 0.75, 3.65, Math.sin(ang) * 0.75);
        limb.rotation.z = -Math.cos(ang) * 0.65;
        limb.rotation.x = Math.sin(ang) * 0.65;
        g.add(limb);
      }

      const leafMat = isSakura ? sakuraMat : emeraldMat;
      const puffs = [
        [0, 5.25, 0, 2.5],
        [-1.7, 4.45, 0.75, 1.82],
        [1.6, 4.55, -0.7, 1.88],
        [0.45, 4.75, 1.55, 1.65],
        [-0.55, 4.65, -1.55, 1.72],
        [0, 6.2, 0.25, 1.55],
      ];
      puffs.forEach(([px, py, pz, r]) => {
        const crown = new THREE.Mesh(new THREE.IcosahedronGeometry(r, 1), leafMat);
        crown.position.set(px, py, pz);
        crown.scale.y = 0.72;
        crown.castShadow = true;
        crown.receiveShadow = true;
        g.add(crown);
      });

      this.scene.add(g);
    };

    const ringCount = 24;
    for (let i = 0; i < ringCount; i++) {
      const a = (i / ringCount) * Math.PI * 2 + 0.13;
      const r = 77.5 + (i % 2) * 3.5;
      const x = Math.cos(a) * r;
      const z = Math.sin(a) * r;
      if (Math.abs(x) < 5.5 || Math.abs(z) < 5.5) continue;
      addNaturalTree(x, z, 1.05 + (i % 3) * 0.22, i % 2 === 0);
    }

    const sakuraSpots = [
      [-34, -10, 0.92],
      [-43, -18, 1.08],
      [-39, -6, 0.88],
      [-49, -12, 1.02],
      [-45, -26, 0.95],
    ];
    sakuraSpots.forEach(([x, z, s]) => addNaturalTree(x, z, s, true));

    // Distant lush tree ring framing the rolling hills
    for (let i = 0; i < 42; i++) {
      const a = (i / 42) * Math.PI * 2;
      const r = 94 + (i % 4) * 9;
      addNaturalTree(Math.cos(a) * r, Math.sin(a) * r, 1.38 + (i % 3) * 0.28, i % 5 === 0);
    }
  }

  _createPetalMaterial(spec, map, { vertexColors = false } = {}) {
    const material = attachWindShader(
      new THREE.MeshStandardMaterial({
        map,
        vertexColors,
        normalMap: this._petalNormalTex,
        normalScale: new THREE.Vector2(0.4, 0.4),
        roughness: 0.48,
        metalness: 0.03,
        envMapIntensity: 0.72,
        side: THREE.DoubleSide,
      }),
      this.windUniforms,
      spec.wind
    );
    attachBacklitGlow(material, this.sunUniforms, PETAL_GLOW[spec.id]);
    attachRimLight(material, this.rimUniforms, 0.45);
    return material;
  }

  /** Detailed models for the flowers closest to the camera. */
  _buildHeroFlowers() {
    this.heroFlowers = new HeroFlowers(this.scene, this.flowerInstancedEntries, (id) => {
      const spec = this.speciesLib[id];
      return {
        petal: this._createPetalMaterial(spec, this._petalTexCache[spec.petalStyle], { vertexColors: true }),
        center: attachWindShader(
          new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.7, side: THREE.DoubleSide }),
          this.windUniforms,
          spec.wind
        ),
      };
    });
  }

  _buildAllFlowers() {
    this.parkData = generateParkFlowers();

    const normalTex = this._petalNormalTex;
    // Kept so hero flowers reuse the same textures
    const petalTexCache = (this._petalTexCache = { rose: this._rosePetalTex });
    const getPetalTex = (style) => {
      if (!petalTexCache[style]) {
        petalTexCache[style] = createPetalTexture(style);
      }
      return petalTexCache[style];
    };

    const dummy = new THREE.Object3D();
    const tmpColor = new THREE.Color();
    this.flowerStats = [];

    for (const [id, spec] of Object.entries(this.speciesLib)) {
      const list = this.parkData.buckets[id];
      if (!list || list.length === 0) continue;

      const count = list.length;

      const petalMat = this._createPetalMaterial(spec, getPetalTex(spec.petalStyle));

      const centerMat = attachWindShader(
        new THREE.MeshStandardMaterial({
          color: spec.centerColor,
          roughness: 0.82,
          metalness: 0.0,
        }),
        this.windUniforms,
        spec.wind
      );

      const stemMat = attachWindShader(
        new THREE.MeshStandardMaterial({
          color: spec.stemColor,
          roughness: 0.78,
          metalness: 0.0,
          side: THREE.DoubleSide,
        }),
        this.windUniforms,
        spec.wind
      );

      // The lotus "stem" mesh is its floating lily pad
      if (id === 'lotus') attachRimLight(stemMat, this.rimUniforms, 0.4);

      const cells = new Map();
      list.forEach((flower, speciesIndex) => {
        const key = `${Math.round(flower.x / FLOWER_CELL_SIZE)},${Math.round(flower.z / FLOWER_CELL_SIZE)}`;
        if (!cells.has(key)) cells.set(key, []);
        cells.get(key).push({ flower, speciesIndex });
      });

      // Authentic botanical heliotropism strength (0 = ignores sun, 1 = strong sun-tracker)
      const heliotropismMap = {
        sunflower: 0.9,
        daisy: 0.72,
        poppy: 0.68,
        marigold: 0.62,
        tulip: 0.48,
        dahlia: 0.36,
        bluebell: 0.34,
        rose: 0.3,
        peony: 0.28,
        sakura: 0.22,
        lavender: 0.0,
        lotus: 0.0,
      };
      const lod = createFlowerLod(spec);
      const lodMaterial = (params) =>
        attachWindShader(new THREE.MeshLambertMaterial(params), this.windUniforms, spec.wind);
      const lodHeadMat = lodMaterial({ color: 0xd4d4d4 });
      const lodStemMat = lodMaterial({ color: spec.stemColor, side: THREE.DoubleSide });
      const lodSeedMat = lod.seeds && lodMaterial({ color: spec.centerColor });

      for (const cell of cells.values()) {
        const petalMesh = new THREE.InstancedMesh(spec.petals, petalMat, cell.length);
        const centerMesh = new THREE.InstancedMesh(spec.center, centerMat, cell.length);
        const stemMesh = new THREE.InstancedMesh(spec.stem, stemMat, cell.length);

        cell.forEach(({ flower: f, speciesIndex }, i) => {
          dummy.position.set(f.x, f.y, f.z);
          dummy.rotation.set(f.rx, f.ry, f.rz);
          dummy.scale.setScalar(f.scale);
          dummy.updateMatrix();

          petalMesh.setMatrixAt(i, dummy.matrix);
          centerMesh.setMatrixAt(i, dummy.matrix);
          stemMesh.setMatrixAt(i, dummy.matrix);

          tmpColor.set(f.color);
          const hsl = {};
          tmpColor.getHSL(hsl);
          const shift = ((speciesIndex * 73) % 100) / 100 - 0.5;
          tmpColor.setHSL(
            (hsl.h + shift * 0.025 + 1) % 1,
            Math.min(1, Math.max(0, hsl.s + shift * 0.06)),
            Math.min(0.96, Math.max(0.18, hsl.l + shift * 0.07))
          );
          petalMesh.setColorAt(i, tmpColor);
        });

        const cellList = cell.map(({ flower }) => flower);
        const bounds = this._flowerCellBounds(cellList);
        for (const mesh of [petalMesh, centerMesh, stemMesh]) {
          mesh.boundingSphere = bounds.clone();
          this.scene.add(mesh);
        }

        // Stand-ins share the instance data, so colors and sun-tracking stay in step
        const lodMeshes = [
          [lod.head, lodHeadMat, petalMesh.instanceColor],
          [lod.stem, lodStemMat, null],
          [lod.seeds, lodSeedMat, null],
        ]
          .filter(([geometry]) => geometry)
          .map(([geometry, material, colors]) => {
            const mesh = new THREE.InstancedMesh(geometry, material, cell.length);
            mesh.instanceMatrix = petalMesh.instanceMatrix;
            mesh.instanceColor = colors;
            mesh.boundingSphere = bounds.clone();
            mesh.visible = false;
            this.scene.add(mesh);
            return mesh;
          });

        const extent = new THREE.Box3();
        cellList.forEach((f) => extent.expandByPoint(new THREE.Vector3(f.x, f.y + 0.7, f.z)));

        this.flowerInstancedEntries.push({
          id: spec.id,
          extent,
          lodMeshes,
          list: cellList,
          petalMesh,
          centerMesh,
          stemMesh,
          heliotropism: heliotropismMap[spec.id] ?? 0,
          nearLagoon: cellList.some((f) => isInsideLagoon(f.x, f.z, LAGOON_SHORE_WIDTH)),
        });
      }

      this.flowerStats.push({
        id: spec.id,
        name: spec.name,
        latin: spec.latin,
        zone: spec.zone,
        description: spec.description,
        swatches: spec.swatches,
        count,
      });
    }

    this.totalFlowers = this.parkData.totalCount;
    if (this.callbacks.onReady) {
      this.callbacks.onReady({
        totalFlowers: this.totalFlowers,
        species: this.flowerStats,
      });
    }
  }

  /**
   * Culling sphere for one cell of flowers. The margin covers blossom size, lean,
   * sun-tracking and the strongest wind sway, so visible flowers are never culled.
   */
  _flowerCellBounds(list) {
    const box = new THREE.Box3();
    const point = new THREE.Vector3();
    for (const f of list) box.expandByPoint(point.set(f.x, f.y, f.z));
    box.expandByScalar(3);
    return box.getBoundingSphere(new THREE.Sphere());
  }

  /**
   * Aligns sun-tracking (heliotropic) flowers toward the current sun position.
   * Flower heads built by tiltFlowerHead() face +Z locally, so ry = atan2(sx, sz)
   * points each blossom directly toward the sun! At twilight, heliotropes gently
   * bow slightly to rest (nyctinasty) facing east for dawn.
   */
  _updateFlowerHeliotropism(moodKey, sunPos) {
    if (!this.flowerInstancedEntries || this.flowerInstancedEntries.length === 0) return;

    const isTwilight = moodKey === 'twilight';
    // At twilight, flowers face gently toward eastern dawn; otherwise straight at the sun!
    const targetSunYaw = isTwilight
      ? Math.atan2(65, 25)
      : Math.atan2(sunPos[0], sunPos[2]);
    const restDroop = isTwilight ? 0.16 : 0;

    const dummy = new THREE.Object3D();

    const shortestAngleDelta = (from, to) => {
      let d = (to - from + Math.PI) % (Math.PI * 2);
      if (d < 0) d += Math.PI * 2;
      return d - Math.PI;
    };

    for (const entry of this.flowerInstancedEntries) {
      if (entry.heliotropism <= 0) continue;

      const { list, petalMesh, centerMesh, stemMesh, heliotropism } = entry;
      const droop = restDroop * heliotropism;

      for (let i = 0; i < list.length; i++) {
        const f = list[i];
        const delta = shortestAngleDelta(f.ry, targetSunYaw);
        const ry = f.ry + delta * heliotropism;

        dummy.position.set(f.x, f.y, f.z);
        dummy.rotation.set(f.rx + droop, ry, f.rz);
        dummy.scale.setScalar(f.scale);
        dummy.updateMatrix();

        petalMesh.setMatrixAt(i, dummy.matrix);
        centerMesh.setMatrixAt(i, dummy.matrix);
        stemMesh.setMatrixAt(i, dummy.matrix);
      }

      petalMesh.instanceMatrix.needsUpdate = true;
      centerMesh.instanceMatrix.needsUpdate = true;
      stemMesh.instanceMatrix.needsUpdate = true;
    }
  }

  /** Head positions of the park's flowers, for butterflies and fireflies. */
  _flowerHeads() {
    if (!this._heads) {
      const heights = { tulip: 0.86, rose: 0.9, sunflower: 1.34, daisy: 0.62, lotus: 0.24, sakura: 0.74, poppy: 0.72, lavender: 1.08, dahlia: 0.86, marigold: 0.66, bluebell: 0.8, peony: 0.86 };
      this._heads = Object.entries(this.parkData.buckets).flatMap(([id, list]) =>
        list.map((f) => new THREE.Vector3(f.x, f.y + heights[id] * f.scale, f.z))
      );
    }
    return this._heads;
  }

  _buildButterflies() {
    this.butterflies = new Butterflies(this.scene, this._flowerHeads());
  }

  _buildFireflies() {
    this.fireflies = createFireflies(this._flowerHeads(), {
      uTime: this.windUniforms.uTime,
      uLinearOutput: this.skyUniforms.uLinearOutput,
      fogDensity: this.haloFogDensity,
    });
    this.scene.add(this.fireflies.points);
  }

  _buildFloatingParticles() {
    const count = 420;
    const positions = new Float32Array(count * 3);
    for (let i = 0; i < count; i++) {
      const a = Math.random() * Math.PI * 2;
      const r = Math.sqrt(Math.random()) * 72;
      positions[i * 3] = Math.cos(a) * r;
      positions[i * 3 + 1] = 0.8 + Math.random() * 14;
      positions[i * 3 + 2] = Math.sin(a) * r;
    }
    this.particleBasePos = positions.slice();

    const geo = new THREE.BufferGeometry();
    geo.setAttribute('position', new THREE.BufferAttribute(positions, 3));

    this.particleMat = new THREE.PointsMaterial({
      size: 0.58,
      map: createSoftGlowTexture(),
      color: LIGHTING_MOODS.golden.particleColor,
      transparent: true,
      opacity: LIGHTING_MOODS.golden.particleOpacity,
      depthWrite: false,
      blending: THREE.AdditiveBlending,
    });

    this.particles = new THREE.Points(geo, this.particleMat);
    this.scene.add(this.particles);
  }

  _buildAtmosphere() {
    this.groundMist = createGroundMist({
      fogColor: this.scene.fog.color,
      uTime: this.windUniforms.uTime,
      lagoons: LAGOON_ARCS,
    });
    this.haloFogDensity = { value: this.scene.fog.density };
    this.lampHalos = createLampHalos(this.lanternPositions, {
      fogDensity: this.haloFogDensity,
      uLinearOutput: this.skyUniforms.uLinearOutput,
    });
    this.scene.add(this.groundMist.group, this.lampHalos.mesh);
  }

  setQuality(key) {
    const q = QUALITY_PRESETS[key];
    if (!q) return;
    this.currentQuality = key;
    this.renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, q.dprCap));
    this.renderer.shadowMap.enabled = q.shadows;
    this.sunLight.castShadow = q.shadows;
    if (q.shadows && this.sunLight.shadow.mapSize.x !== q.shadowSize) {
      this.sunLight.shadow.map?.dispose();
      this.sunLight.shadow.map = null;
      this.sunLight.shadow.mapSize.set(q.shadowSize, q.shadowSize);
    }
    this.renderer.shadowMap.needsUpdate = true;
    this.reflections.forEach((r) => {
      r.resolutionScale = q.reflectionScale;
    });
    if (this.particles) this.particles.visible = q.particlesVisible && this.currentMood !== 'twilight';
    this.bloom.enabled = q.particlesVisible;
    this.heroFlowers.setRange(q.heroRadius, q.heroCount);
    // Every point light costs time on every pixel
    for (const light of [...this.lanternLights, ...this.fountainGlowLights]) light.visible = q.pointLights;
    this.groundMist.group.visible = q.particlesVisible;
    this.fireflies.points.geometry.setDrawRange(0, q.particlesVisible ? Infinity : 300);
    if (this.fountainMist) this.fountainMist.visible = q.particlesVisible;
    if (this.fountainDroplets) this.fountainDroplets.visible = q.particlesVisible;
  }

  startCinematicDive() {
    this.aerialIdleRotate = false;
    this.flyAnim = null;
    this.navMode = 'orbit';
    this.controls.enabled = false;

    const posCurve = new THREE.CatmullRomCurve3(
      [
        new THREE.Vector3(0, 128, 12),
        new THREE.Vector3(44, 78, 52),
        new THREE.Vector3(64, 24, 34),
        new THREE.Vector3(46, 5.2, 8),
        new THREE.Vector3(24, 3.8, 14),
        new THREE.Vector3(16.5, 3.6, 15.5),
      ],
      false,
      'centripetal'
    );

    const lookCurve = new THREE.CatmullRomCurve3(
      [
        new THREE.Vector3(0, 0, 0),
        new THREE.Vector3(12, 0, 8),
        new THREE.Vector3(28, 0.8, 12),
        new THREE.Vector3(18, 0.9, 10),
        new THREE.Vector3(4, 1.8, 2),
        new THREE.Vector3(0, 2.0, 0),
      ],
      false,
      'centripetal'
    );

    this.cinematicAnim = {
      elapsed: 0,
      duration: 5600,
      posCurve,
      lookCurve,
    };

    if (this.callbacks.onStateChange) {
      this.callbacks.onStateChange({ cinematic: true, mode: 'orbit', activePreset: 'dive' });
    }
  }

  flyTo(posArr, targetArr, { duration = 1800, presetId = null, speciesId = null } = {}) {
    this.aerialIdleRotate = presetId === 'aerial';
    this.cinematicAnim = null;
    this.navMode = 'orbit';
    this.controls.enabled = false;

    this.flyAnim = {
      elapsed: 0,
      duration,
      fromPos: this.camera.position.clone(),
      toPos: new THREE.Vector3(...posArr),
      fromTarget: this.controls.target.clone(),
      toTarget: new THREE.Vector3(...targetArr),
      presetId,
    };

    if (this.callbacks.onStateChange) {
      const species = this.flowerStats.find((s) => s.id === speciesId);
      this.callbacks.onStateChange({ cinematic: false, mode: 'orbit', activePreset: presetId, species });
    }
  }

  goToPreset(presetId) {
    if (presetId === 'dive') {
      this.startCinematicDive();
      return;
    }
    const preset = CAMERA_PRESETS.find((p) => p.id === presetId);
    if (!preset) return;
    this.flyTo(preset.pos, preset.target, { duration: presetId === 'aerial' ? 2200 : 1700, presetId });
  }

  focusSpecies(speciesId) {
    const vp = SPECIES_VIEWPOINTS[speciesId];
    if (vp) {
      this.flyTo(vp.pos, vp.target, { duration: 1850, speciesId });
    }
  }

  setMode(mode) {
    // Choosing the current mode again must not move the camera or stop a flight
    if (mode === this.navMode) return;

    this.cinematicAnim = null;
    this.flyAnim = null;
    this.aerialIdleRotate = false;
    this.navMode = mode;
    this.walkVel.set(0, 0, 0);

    if (mode === 'walk') {
      this.controls.enabled = false;
      if (this.camera.position.y > 12 || this.camera.position.y < 1.2) {
        this.camera.position.set(0, 1.85, 22);
        this.walkYaw = 0;
        this.walkPitch = -0.05;
      } else {
        this.camera.position.y = 1.85;
        this.camera.getWorldDirection(this._tmpForward);
        this.walkYaw = Math.atan2(-this._tmpForward.x, -this._tmpForward.z);
        this.walkPitch = Math.asin(Math.max(-0.6, Math.min(0.6, this._tmpForward.y)));
      }
      this.walkEyeHeight = 1.85;
      this.collision.resolve(this.camera.position);
      this._keepOutsideFountain();
      this._applyWalkRotation();
    } else {
      this._tmpForward.set(0, 0, -1).applyQuaternion(this.camera.quaternion);
      this.controls.target.copy(this.camera.position).addScaledVector(this._tmpForward, 10);
      this.controls.target.y = Math.max(0.2, Math.min(3.0, this.controls.target.y));
      this.controls.enabled = true;
      this.controls.update();
    }

    if (this.callbacks.onStateChange) {
      this.callbacks.onStateChange({ mode, cinematic: false });
    }
  }

  setMood(moodKey) {
    const mood = LIGHTING_MOODS[moodKey];
    if (!mood) return;
    this.currentMood = moodKey;

    this.scene.fog.color.setHex(mood.fogColor);
    this.scene.fog.density = mood.fogDensity;
    this.groundMist.uniforms.uMistOpacity.value = mood.mistOpacity;
    this.haloFogDensity.value = mood.fogDensity;
    this.lampHalos.uniforms.uHaloStrength.value = mood.haloStrength;
    this.lampHalos.mesh.visible = mood.haloStrength > 0;
    this.fountainLensMat.emissiveIntensity = mood.lensGlow;
    this.glintUniforms.uGlintStrength.value = mood.glintStrength;
    this.bloom.pass.strength = mood.bloomStrength;

    this.sunLight.color.setHex(mood.sunColor);
    this.sunLight.intensity = mood.sunIntensity;
    this.sunLight.position.set(...mood.sunPos);
    this.sunUniforms.uSunDirection.value.set(...mood.sunPos).normalize();
    this.sunUniforms.uSunRadiance.value.setHex(mood.sunColor).multiplyScalar(mood.sunIntensity);
    this.rimUniforms.uRimColor.value.setHex(mood.rimColor).multiplyScalar(mood.rimIntensity);
    this.rimUniforms.uRimTint.value.setHex(mood.rimColor);

    this.hemiLight.color.setHex(mood.hemiSky);
    this.hemiLight.groundColor.setHex(mood.hemiGround);
    this.hemiLight.intensity = mood.hemiIntensity;

    this.skyUniforms.uZenithColor.value.setHex(mood.zenith);
    this.skyUniforms.uHorizonColor.value.setHex(mood.horizon);
    this.skyUniforms.uSunDir.value.set(...mood.sunPos).normalize();
    this.skyUniforms.uSunColor.value.setHex(mood.sunColor);

    this.renderer.toneMappingExposure = mood.exposure;
    this.renderer.shadowMap.needsUpdate = true;

    this.lanternBulbMats.forEach((m) => {
      m.emissiveIntensity = mood.lanternGlow;
    });
    this.lanternLights.forEach((l) => {
      l.intensity = mood.lanternLight;
    });

    const fGlow = this.currentMood === 'twilight' ? 4.2 : this.currentMood === 'sunset' ? 2.1 : this.currentMood === 'golden' ? 0.6 : 0.0;
    this.fountainGlowLights.forEach((l) => {
      l.intensity = fGlow;
    });

    this.waterMeshes.forEach((w) => {
      if (w.material && w.material.color) {
        w.material.color.setHex(mood.waterColor);
      }
    });

    if (this.fountainWaterUniforms) {
      // Blend horizon subtly with clear aqua so water stays crystal turquoise even at Sunset/Golden Hour
      const skyTint = new THREE.Color(mood.horizon).lerp(new THREE.Color(0x9be2f2), 0.58);
      this.fountainWaterUniforms.uSkyColor.value.copy(skyTint);
      this.fountainWaterUniforms.uShallowColor.value.setHex(moodKey === 'twilight' ? 0x1f7196 : 0x2fb3cc);
      this.fountainWaterUniforms.uDeepColor.value.setHex(moodKey === 'twilight' ? 0x072638 : 0x0b5873);
    }
    if (this.fountainStreamUniforms) {
      this.fountainStreamUniforms.uWaterTint.value.setHex(moodKey === 'twilight' ? 0x62b4d4 : 0x9be2f2);
      this.fountainStreamUniforms.uHighlight.value.setHex(moodKey === 'golden' || moodKey === 'sunset' ? 0xfff8f0 : 0xf6fdff);
    }

    this.sky.setMood(moodKey);

    const fireflyStrength = mood.fireflyStrength;
    this.fireflies.uniforms.uStrength.value = fireflyStrength;
    this.fireflies.points.visible = fireflyStrength > 0;
    // Butterflies sleep at night, and fireflies replace the drifting pollen
    this.butterflies.asleep = moodKey === 'twilight';
    this.butterflies.setDaylight(moodKey === 'twilight' ? 0.08 : moodKey === 'sunset' ? 0.6 : 1);
    this.particles.visible = moodKey !== 'twilight' && this.currentQuality !== 'smooth';

    if (this.particleMat) {
      this.particleMat.color.setHex(mood.particleColor);
      this.particleMat.opacity = mood.particleOpacity;
    }

    this._updateEnvMap(mood);
    // Heliotropism rewrites flower transforms, so hand every flower back first
    this.heroFlowers.release();
    this._updateFlowerHeliotropism(moodKey, mood.sunPos);

    if (this.callbacks.onMoodChange) {
      this.callbacks.onMoodChange(moodKey, mood.label);
    }
  }

  setWindStrength(val) {
    this.windUniforms.uWindStrength.value = val;
  }

  setJoystick(x, y) {
    this.joystickMove.x = x;
    this.joystickMove.y = y;
  }

  setJog(enabled) {
    this.walkJogging = !!enabled;
  }

  recenterWalk() {
    if (this.navMode !== 'walk') return;
    this.walkPitch = -0.05;
    this._applyWalkRotation();
  }

  _keepOutsideFountain() {
    const { position } = this.camera;
    const dist = Math.hypot(position.x, position.z);
    if (dist >= FOUNTAIN_WALK_RADIUS) return;
    if (dist < 0.001) {
      position.z = FOUNTAIN_WALK_RADIUS;
      return;
    }
    const s = FOUNTAIN_WALK_RADIUS / dist;
    position.x *= s;
    position.z *= s;
  }

  /** Ignores movement keys while a dialog covers the park. */
  setInputSuspended(suspended) {
    this.inputSuspended = suspended;
    this.keys.clear();
  }

  _applyWalkRotation() {
    this._tmpEuler.set(this.walkPitch, this.walkYaw, 0, 'YXZ');
    this.camera.quaternion.setFromEuler(this._tmpEuler);
  }

  _bindEvents() {
    this._onResize = () => {
      const w = this.container.clientWidth || window.innerWidth;
      const h = this.container.clientHeight || window.innerHeight;
      this.camera.aspect = w / h;
      this.camera.updateProjectionMatrix();
      this.renderer.setSize(w, h);
      // Resizing clears the canvas, so redraw even while paused
      if (this.inputSuspended) this._renderFrame();
    };
    window.addEventListener('resize', this._onResize);

    this._onControlStart = () => {
      this.aerialIdleRotate = false;
      this.flyAnim = null;
    };
    this.controls.addEventListener('start', this._onControlStart);

    this._onKeyDown = (e) => {
      if (e.target.tagName === 'INPUT' || e.target.tagName === 'TEXTAREA') return;
      if (this.inputSuspended) return;
      this.keys.add(e.code);
    };
    this._onKeyUp = (e) => {
      this.keys.delete(e.code);
    };
    window.addEventListener('keydown', this._onKeyDown);
    window.addEventListener('keyup', this._onKeyUp);
    // keyup never arrives if focus leaves mid-press, so release everything
    this._onBlur = () => this.keys.clear();
    window.addEventListener('blur', this._onBlur);

    const dom = this.renderer.domElement;
    this._onPointerDown = (e) => {
      if (this.navMode !== 'walk' || this.lookPointerId !== null) return;
      this.lookPointerId = e.pointerId;
      this.isDraggingLook = true;
      this.lastPointer = { x: e.clientX, y: e.clientY };
    };
    this._onPointerMove = (e) => {
      if (this.navMode !== 'walk' || !this.isDraggingLook || e.pointerId !== this.lookPointerId) return;
      const dx = e.clientX - this.lastPointer.x;
      const dy = e.clientY - this.lastPointer.y;
      this.lastPointer = { x: e.clientX, y: e.clientY };
      this.walkYaw -= dx * 0.0042;
      this.walkPitch = Math.max(-0.75, Math.min(0.65, this.walkPitch - dy * 0.0042));
      this._applyWalkRotation();
    };
    this._onPointerUp = (e) => {
      if (e.pointerId === this.lookPointerId) {
        this.lookPointerId = null;
        this.isDraggingLook = false;
      }
    };
    dom.addEventListener('pointerdown', this._onPointerDown);
    window.addEventListener('pointermove', this._onPointerMove);
    window.addEventListener('pointerup', this._onPointerUp);
    window.addEventListener('pointercancel', this._onPointerUp);
  }

  _animate() {
    this.rafId = requestAnimationFrame(this._animate);
    // Capped so that one stalled frame does not make the camera leap
    const dt = Math.min(this.clock.getDelta(), 0.1);
    const elapsed = this.clock.getElapsedTime();

    // A dialog covers the park, so leave the last frame up
    if (this.inputSuspended) return;

    this.windUniforms.uTime.value = elapsed;

    // Gentle shimmering ripple drift across lagoons & fountain
    if (this.waterTex) {
      this.waterTex.offset.x = elapsed * 0.022;
      this.waterTex.offset.y = elapsed * 0.016;
    }

    // Real gravity-physics flowing fountain animation (g = 9.81 m/s²) + live GLSL water shaders
    if (this.fountainWaterUniforms) {
      this.fountainWaterUniforms.uTime.value = elapsed;
    }
    if (this.fountainStreamUniforms) {
      this.fountainStreamUniforms.uTime.value = elapsed;
    }
    if (this.fountainJetTex) {
      this.fountainJetTex.offset.x = -elapsed * 1.6;
    }
    if (this.fountainRipples.length > 0) {
      for (const r of this.fountainRipples) {
        const p = (elapsed * 0.92 + r.phase) % 1;
        const s = 0.72 + p * 2.2;
        r.mesh.scale.set(s, s, 1);
        r.mat.opacity = (1 - p) * 0.44;
      }
    }
    if (this.fountainDroplets && this.fountainDroplets.visible && this.fountainDropletMeta.length > 0) {
      const attr = this.fountainDroplets.geometry.attributes.position;
      const arr = attr.array;
      const G = 9.81;
      for (let i = 0; i < this.fountainDropletMeta.length; i++) {
        const m = this.fountainDropletMeta[i];
        const idx = i * 3;
        if (m.type === 'plume') {
          m.tau += dt;
          if (m.tau >= m.tMax) m.tau -= m.tMax;
          const t = m.tau;
          arr[idx] = m.vx * t;
          arr[idx + 1] = m.y0 + m.vy0 * t - 0.5 * G * t * t;
          arr[idx + 2] = m.vz * t;
        } else {
          m.tau += dt;
          if (m.tau >= m.stream.T) m.tau -= m.stream.T;
          const t = m.tau;
          const s = m.stream;
          arr[idx] = s.p0.x + s.vx0 * t;
          arr[idx + 1] = s.p0.y + s.vy0 * t - 0.5 * G * t * t;
          arr[idx + 2] = s.p0.z + s.vz0 * t;
        }
      }
      attr.needsUpdate = true;
    }
    if (this.fountainMist && this.fountainMist.visible) {
      this.fountainMist.rotation.y = elapsed * 0.14;
    }

    this.butterflies.update(dt, elapsed, this.camera);

    // Drifting golden pollen and sakura petals
    if (this.particles && this.particles.visible && this.particleBasePos) {
      const attr = this.particles.geometry.attributes.position;
      const arr = attr.array;
      for (let i = 0; i < arr.length; i += 3) {
        const bx = this.particleBasePos[i];
        const by = this.particleBasePos[i + 1];
        const bz = this.particleBasePos[i + 2];
        arr[i] = bx + Math.sin(elapsed * 0.35 + i * 0.01) * 1.5;
        arr[i + 1] = ((by + elapsed * 0.18 + Math.cos(elapsed * 0.8 + i) * 0.3) % 14) + 0.8;
        arr[i + 2] = bz + Math.cos(elapsed * 0.28 + i * 0.01) * 1.3;
      }
      attr.needsUpdate = true;
    }

    // Silky camera transitions & exponential-damped Walk movement
    if (this.cinematicAnim) {
      this.cinematicAnim.elapsed += dt * 1000;
      const rawT = Math.min(1, this.cinematicAnim.elapsed / this.cinematicAnim.duration);
      const t = rawT < 0.5 ? 4 * rawT * rawT * rawT : 1 - Math.pow(-2 * rawT + 2, 3) / 2;
      const pos = this.cinematicAnim.posCurve.getPoint(t);
      const look = this.cinematicAnim.lookCurve.getPoint(t);
      this.camera.position.copy(pos);
      this.camera.lookAt(look);
      this.controls.target.copy(look);

      if (rawT >= 1) {
        this.cinematicAnim = null;
        this.controls.enabled = true;
        this.controls.update();
        if (this.callbacks.onStateChange) {
          this.callbacks.onStateChange({ cinematic: false, mode: 'orbit', activePreset: 'plaza' });
        }
      }
    } else if (this.flyAnim) {
      this.flyAnim.elapsed += dt * 1000;
      const rawT = Math.min(1, this.flyAnim.elapsed / this.flyAnim.duration);
      const t = 1 - Math.pow(1 - rawT, 3);
      this.camera.position.lerpVectors(this.flyAnim.fromPos, this.flyAnim.toPos, t);
      this.controls.target.lerpVectors(this.flyAnim.fromTarget, this.flyAnim.toTarget, t);
      this.camera.lookAt(this.controls.target);

      if (rawT >= 1) {
        this.flyAnim = null;
        this.controls.enabled = true;
        this.controls.update();
      }
    } else if (this.navMode === 'walk') {
      const isJog = this.walkJogging || this.keys.has('ShiftLeft') || this.keys.has('ShiftRight');
      const maxSpeed = isJog ? 14.5 : 7.5;
      this._tmpForward.set(-Math.sin(this.walkYaw), 0, -Math.cos(this.walkYaw));
      this._tmpRight.set(Math.cos(this.walkYaw), 0, -Math.sin(this.walkYaw));
      this._tmpMove.set(0, 0, 0);

      if (this.keys.has('KeyW') || this.keys.has('ArrowUp')) this._tmpMove.add(this._tmpForward);
      if (this.keys.has('KeyS') || this.keys.has('ArrowDown')) this._tmpMove.sub(this._tmpForward);
      if (this.keys.has('KeyD') || this.keys.has('ArrowRight')) this._tmpMove.add(this._tmpRight);
      if (this.keys.has('KeyA') || this.keys.has('ArrowLeft')) this._tmpMove.sub(this._tmpRight);

      // Blend native Android virtual joystick seamlessly!
      if (Math.abs(this.joystickMove.x) > 0.04 || Math.abs(this.joystickMove.y) > 0.04) {
        this._tmpMove.addScaledVector(this._tmpForward, -this.joystickMove.y);
        this._tmpMove.addScaledVector(this._tmpRight, this.joystickMove.x);
      }

      const len = this._tmpMove.length();
      if (len > 1) this._tmpMove.multiplyScalar(1 / len);
      this._tmpMove.multiplyScalar(maxSpeed);

      // Frame-rate independent buttery velocity damping
      const damp = 1 - Math.exp(-8.5 * dt);
      this.walkVel.lerp(this._tmpMove, damp);
      this.collision.move(this.camera.position, this.walkVel.x * dt, this.walkVel.z * dt);

      const dist = Math.hypot(this.camera.position.x, this.camera.position.z);
      if (dist > 74) {
        const s = 74 / dist;
        this.camera.position.x *= s;
        this.camera.position.z *= s;
      }

      this._keepOutsideFountain();

      const speedMag = Math.min(1, this.walkVel.length() / 7.5);
      const eye = 1.85 + this.collision.groundHeight(this.camera.position.x, this.camera.position.z);
      this.walkEyeHeight += (eye - this.walkEyeHeight) * (1 - Math.exp(-10 * dt));
      this.camera.position.y = this.walkEyeHeight + Math.sin(elapsed * 8.5) * 0.042 * speedMag;
    } else {
      if (this.aerialIdleRotate) {
        // Continue from wherever the camera is so arriving at Top View never jumps
        const { position } = this.camera;
        const ease = 1 - Math.exp(-2 * dt);
        const ang = Math.atan2(position.x, position.z) + dt * 0.05;
        const radius = THREE.MathUtils.lerp(Math.hypot(position.x, position.z), AERIAL_ORBIT_RADIUS, ease);
        position.set(
          Math.sin(ang) * radius,
          THREE.MathUtils.lerp(position.y, AERIAL_ORBIT_HEIGHT, ease),
          Math.cos(ang) * radius
        );
        this.controls.target.set(0, 0, 0);
      }
      this.controls.update();
    }

    this._renderFrame();
  }

  /** @param {boolean} [refreshAll] redraw the mirrors even if this frame would skip them */
  _renderFrame(refreshAll = false) {
    this.heroFlowers.update(this.camera);
    this._updateFlowerDetail();

    // Redrawing the mirrors costs a second look at the park: every other frame is
    // enough while the camera moves, and every fourth while it rests
    this.camera.updateMatrixWorld();
    const moved = !this._lastView.equals(this.camera.matrixWorld);
    this._lastView.copy(this.camera.matrixWorld);
    this._frame += 1;
    const mirrorsDue = refreshAll || this._frame % (moved ? 2 : 4) === 0;

    // Fog and sky are authored as display colors, but mirror images hold linear light
    const { fog } = this.scene;
    this._fogColor.copy(fog.color);
    fog.color.convertSRGBToLinear();
    this.skyUniforms.uLinearOutput.value = 1;
    // Screen blending needs colors up to 1; mirror images can exceed that
    this.lampHalos.setScreenBlend(false);

    if (mirrorsDue) this.reflections.forEach((r) => r.update(this.renderer, this.scene, this.camera));

    fog.color.copy(this._fogColor);
    this.skyUniforms.uLinearOutput.value = 0;
    this.lampHalos.setScreenBlend(true);
    this.renderer.render(this.scene, this.camera);
    this.bloom.render(this.camera);
  }

  dispose() {
    cancelAnimationFrame(this.rafId);
    window.removeEventListener('resize', this._onResize);
    window.removeEventListener('keydown', this._onKeyDown);
    window.removeEventListener('keyup', this._onKeyUp);
    window.removeEventListener('blur', this._onBlur);
    window.removeEventListener('pointermove', this._onPointerMove);
    window.removeEventListener('pointerup', this._onPointerUp);
    if (this.envRenderTarget) this.envRenderTarget.dispose();
    this.pmrem.dispose();
    this.reflections.forEach((r) => r.dispose());
    this.bloom.dispose();
    this.controls.dispose();
    this.renderer.dispose();
  }
}

export { LIGHTING_MOODS, CAMERA_PRESETS };
