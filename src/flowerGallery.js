import * as THREE from 'three';
import { OrbitControls } from 'three/examples/jsm/controls/OrbitControls.js';
import { createFlowerSpeciesLibrary } from './flowerGeometries.js';
import { getHeroFlower } from './heroGeometries.js';
import { createPetalTexture, createPetalNormalTexture } from './textures.js';

/**
 * Interactive 3D Flower Design Showroom modal.
 * Renders the EXACT same sculpted 3D flower geometry & 512px PBR textures used
 * across all 24,423 instances in the park, on a crisp studio turntable.
 */
export class FlowerDesignGallery {
  constructor({ onJumpToZone, onOpenChange } = {}) {
    this.onJumpToZone = onJumpToZone;
    this.onOpenChange = onOpenChange;
    this.returnFocusEl = null;
    this.modal = document.getElementById('flower-gallery-modal');
    this.canvasWrap = document.getElementById('gallery-canvas-wrap');
    this.listEl = document.getElementById('gallery-species-tabs');
    this.titleEl = document.getElementById('gallery-flower-name');
    this.latinEl = document.getElementById('gallery-flower-latin');
    this.descEl = document.getElementById('gallery-flower-desc');
    this.zoneEl = document.getElementById('gallery-flower-zone');
    this.swatchesEl = document.getElementById('gallery-swatches');
    this.jumpBtn = document.getElementById('gallery-jump-btn');
    this.closeBtn = document.getElementById('gallery-close-btn');

    this.speciesLib = null;
    this.petalTexCache = {};
    this.bumpTex = null;
    this.activeSpeciesId = 'rose';
    this.activeSwatch = null;

    this.renderer = null;
    this.scene = null;
    this.camera = null;
    this.controls = null;
    this.flowerGroup = null;
    this.petalMat = null;
    this.rafId = null;

    this._bindEvents();
  }

  _bindEvents() {
    this.closeBtn?.addEventListener('click', () => this.close());
    this.modal?.addEventListener('click', (e) => {
      if (e.target === this.modal) this.close();
    });
    this.modal?.addEventListener('keydown', (e) => this._trapFocus(e));
    window.addEventListener('keydown', (e) => {
      if (e.key === 'Escape' && this.isOpen) this.close();
    });
    this.jumpBtn?.addEventListener('click', () => {
      const id = this.activeSpeciesId;
      this.close();
      if (this.onJumpToZone) this.onJumpToZone(id);
    });
  }

  get isOpen() {
    return !this.modal.hidden;
  }

  _trapFocus(e) {
    if (e.key !== 'Tab') return;
    const buttons = this.modal.querySelectorAll('button');
    const first = buttons[0];
    const last = buttons[buttons.length - 1];
    if (e.shiftKey && document.activeElement === first) {
      e.preventDefault();
      last.focus();
    } else if (!e.shiftKey && document.activeElement === last) {
      e.preventDefault();
      first.focus();
    }
  }

  _ensureScene() {
    if (this.renderer) return;

    this.speciesLib = createFlowerSpeciesLibrary();
    this.normalTex = createPetalNormalTexture();

    this.scene = new THREE.Scene();

    const w = this.canvasWrap.clientWidth || 520;
    const h = this.canvasWrap.clientHeight || 360;
    this.camera = new THREE.PerspectiveCamera(40, w / h, 0.05, 30);
    this.camera.position.set(1.15, 1.38, 1.45);

    this.renderer = new THREE.WebGLRenderer({ antialias: true, alpha: true });
    this.renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 2));
    this.renderer.setSize(w, h);
    this.renderer.outputColorSpace = THREE.SRGBColorSpace;
    this.renderer.toneMapping = THREE.ACESFilmicToneMapping;
    this.renderer.toneMappingExposure = 1.1;
    this.canvasWrap.innerHTML = '';
    this.canvasWrap.appendChild(this.renderer.domElement);

    this.controls = new OrbitControls(this.camera, this.renderer.domElement);
    this.controls.enableDamping = true;
    this.controls.dampingFactor = 0.07;
    this.controls.enablePan = false;
    this.controls.minDistance = 0.75;
    this.controls.maxDistance = 3.2;
    this.controls.target.set(0, 0.65, 0);
    this.controls.autoRotate = true;
    this.controls.autoRotateSpeed = 1.6;
    this.controls.update();

    // Soft bright botanical studio lighting
    const hemi = new THREE.HemisphereLight(0xffffff, 0x6b8f5e, 1.25);
    this.scene.add(hemi);

    const key = new THREE.DirectionalLight(0xfff6e0, 2.2);
    key.position.set(2.5, 4.0, 2.8);
    this.scene.add(key);

    const rim = new THREE.DirectionalLight(0xc2dcff, 1.0);
    rim.position.set(-2.5, 2.0, -2.5);
    this.scene.add(rim);

    // Subtle botanical pedestal disc
    const pedestal = new THREE.Mesh(
      new THREE.CylinderGeometry(0.55, 0.6, 0.04, 40),
      new THREE.MeshStandardMaterial({ color: 0x3b6036, roughness: 0.9 })
    );
    pedestal.position.y = -0.02;
    this.scene.add(pedestal);

    this.flowerGroup = new THREE.Group();
    this.scene.add(this.flowerGroup);

    this._buildSpeciesTabs();
    this._onResize = () => {
      if (!this.renderer || this.modal.hidden) return;
      const nw = this.canvasWrap.clientWidth || 520;
      const nh = this.canvasWrap.clientHeight || 360;
      this.camera.aspect = nw / nh;
      this.camera.updateProjectionMatrix();
      this.renderer.setSize(nw, nh);
    };
    window.addEventListener('resize', this._onResize);
  }

  _buildSpeciesTabs() {
    this.listEl.innerHTML = '';
    Object.values(this.speciesLib).forEach((spec) => {
      const btn = document.createElement('button');
      btn.type = 'button';
      btn.className = 'gallery-tab';
      btn.dataset.species = spec.id;
      btn.innerHTML = `
        <span class="gallery-tab-dot" style="background:${spec.swatches[0]}"></span>
        <span>${spec.name}</span>
      `;
      btn.addEventListener('click', () => this.selectSpecies(spec.id));
      this.listEl.appendChild(btn);
    });
  }

  _getPetalTexture(style) {
    if (!this.petalTexCache[style]) {
      this.petalTexCache[style] = createPetalTexture(style);
    }
    return this.petalTexCache[style];
  }

  selectSpecies(id) {
    const spec = this.speciesLib?.[id];
    if (!spec) return;
    this.activeSpeciesId = id;
    this.activeSwatch = spec.swatches[0];

    this.listEl.querySelectorAll('.gallery-tab').forEach((b) => {
      b.classList.toggle('active', b.dataset.species === id);
    });

    this.titleEl.textContent = spec.name;
    this.latinEl.textContent = spec.latin;
    this.descEl.textContent = spec.description;
    this.zoneEl.textContent = spec.zone;

    // Color swatches so user can preview different real petal colors live
    this.swatchesEl.innerHTML = '';
    spec.swatches.forEach((hex, idx) => {
      const sw = document.createElement('button');
      sw.type = 'button';
      sw.className = 'gallery-swatch' + (idx === 0 ? ' active' : '');
      sw.style.background = hex;
      sw.title = hex;
      sw.setAttribute('aria-label', `Color ${hex}`);
      sw.addEventListener('click', () => {
        this.activeSwatch = hex;
        if (this.petalMat) this.petalMat.color.set(hex);
        this.swatchesEl.querySelectorAll('.gallery-swatch').forEach((el) => el.classList.remove('active'));
        sw.classList.add('active');
      });
      this.swatchesEl.appendChild(sw);
    });

    // Clear previous flower meshes cleanly
    while (this.flowerGroup.children.length > 0) {
      const child = this.flowerGroup.children.pop();
      if (child.material) child.material.dispose();
    }

    this.petalMat = new THREE.MeshStandardMaterial({
      color: this.activeSwatch,
      vertexColors: true,
      map: this._getPetalTexture(spec.petalStyle),
      normalMap: this.normalTex,
      normalScale: new THREE.Vector2(0.4, 0.4),
      roughness: 0.45,
      metalness: 0.02,
      side: THREE.DoubleSide,
    });

    const centerMat = new THREE.MeshStandardMaterial({
      vertexColors: true,
      roughness: 0.7,
      side: THREE.DoubleSide,
    });

    const stemMat = new THREE.MeshStandardMaterial({
      color: spec.stemColor,
      roughness: 0.78,
      side: THREE.DoubleSide,
    });

    const hero = getHeroFlower(id);
    const petalsMesh = new THREE.Mesh(hero.petals, this.petalMat);
    const centerMesh = new THREE.Mesh(hero.center, centerMat);
    const stemMesh = new THREE.Mesh(spec.stem, stemMat);

    this.flowerGroup.add(petalsMesh, centerMesh, stemMesh);

    // Frame camera gently based on flower height (lotus is low & wide, sunflower is tall!)
    if (id === 'lotus') {
      this.controls.target.set(0, 0.14, 0);
      this.camera.position.set(0.95, 0.85, 1.05);
    } else if (id === 'sunflower') {
      this.controls.target.set(0, 0.92, 0);
      this.camera.position.set(1.3, 1.72, 1.55);
    } else if (id === 'lavender') {
      this.controls.target.set(0, 0.56, 0);
      this.camera.position.set(0.95, 0.98, 1.1);
    } else {
      this.controls.target.set(0, 0.58, 0);
      this.camera.position.set(0.9, 1.18, 1.05);
    }
    this.controls.update();
  }

  open(speciesId) {
    if (!this.isOpen) this.returnFocusEl = document.activeElement;
    this.modal.hidden = false;
    this.closeBtn?.focus();
    this.onOpenChange?.(true);
    this._ensureScene();
    this._onResize();
    this.selectSpecies(speciesId || this.activeSpeciesId || 'rose');
    if (!this.rafId) {
      const loop = () => {
        if (this.modal.hidden) {
          this.rafId = null;
          return;
        }
        this.rafId = requestAnimationFrame(loop);
        this.controls.update();
        this.renderer.render(this.scene, this.camera);
      };
      this.rafId = requestAnimationFrame(loop);
    }
  }

  close() {
    this.modal.hidden = true;
    this.returnFocusEl?.focus();
    this.returnFocusEl = null;
    this.onOpenChange?.(false);
    if (this.rafId) {
      cancelAnimationFrame(this.rafId);
      this.rafId = null;
    }
  }
}
