import * as THREE from 'three';
import { getHeroFlower } from './heroGeometries.js';

// Room for the largest quality setting; setRange() picks how much of it is used
const MAX_CAPACITY = 1600;
const MOVE_STEP = 0.5;
const TURN_STEP = 0.985; // cosine of the turn that triggers a new selection

const HIDDEN = new THREE.Matrix4().makeScale(0, 0, 0);

/**
 * Level of detail for flowers: the nearest ones are swapped for hero models.
 *
 * A swapped flower is hidden in its park InstancedMesh and drawn by a hero mesh with the
 * same transform and color, so everything farther away stays exactly as it was.
 */
export class HeroFlowers {
  /**
   * @param {object[]} entries the park's flower cells
   * @param {(id: string) => {petal: THREE.Material, center: THREE.Material}} materialsFor
   */
  constructor(scene, entries, materialsFor) {
    this.entries = entries;
    // Meters from the camera within which flowers are upgraded, and the most at once
    this.radius = 14;
    this.capacity = 900;
    this.species = new Map();
    this.swapped = [];
    this._position = new THREE.Vector3(Infinity, 0, 0);
    this._forward = new THREE.Vector3();
    this._look = new THREE.Vector3();
    this._matrix = new THREE.Matrix4();
    this._color = new THREE.Color();
    this._dirty = true;

    for (const id of new Set(entries.map((e) => e.id))) {
      const geometry = getHeroFlower(id);
      const materials = materialsFor(id);
      const petals = new THREE.InstancedMesh(geometry.petals, materials.petal, MAX_CAPACITY);
      const center = new THREE.InstancedMesh(geometry.center, materials.center, MAX_CAPACITY);
      for (const mesh of [petals, center]) {
        mesh.count = 0;
        mesh.frustumCulled = false; // instances move with the camera
        scene.add(mesh);
      }
      petals.setColorAt(0, this._color);
      this.species.set(id, { petals, center });
    }
  }

  /** @param {number} radius meters @param {number} capacity most hero flowers at once */
  setRange(radius, capacity) {
    this.release();
    this.radius = radius;
    this.capacity = Math.min(capacity, MAX_CAPACITY);
  }

  get meshes() {
    return [...this.species.values()].flatMap((s) => [s.petals, s.center]);
  }

  /** Draws one invisible instance of each model so its buffers are on the GPU before use. */
  warmUp(render) {
    for (const mesh of this.meshes) {
      mesh.setMatrixAt(0, HIDDEN);
      mesh.count = 1;
    }
    render();
    for (const mesh of this.meshes) mesh.count = 0;
  }

  /** Puts every park flower back. Call before anything rewrites their transforms. */
  release() {
    const touched = new Set();
    for (const { entry, index, matrix } of this.swapped) {
      entry.petalMesh.setMatrixAt(index, matrix.petal);
      entry.centerMesh.setMatrixAt(index, matrix.petal);
      touched.add(entry);
    }
    this._upload(touched);
    this.swapped.length = 0;
    for (const { petals, center } of this.species.values()) petals.count = center.count = 0;
    this._dirty = true;
  }

  update(camera) {
    camera.getWorldDirection(this._look);
    if (
      !this._dirty &&
      camera.position.distanceToSquared(this._position) < MOVE_STEP * MOVE_STEP &&
      this._look.dot(this._forward) > TURN_STEP
    ) {
      return;
    }
    this.release();
    this._dirty = false;
    this._position.copy(camera.position);
    this._forward.copy(this._look);

    const touched = new Set();
    for (const { entry, index } of this._nearest()) {
      const hero = this.species.get(entry.id);
      const slot = hero.petals.count;
      const matrix = new THREE.Matrix4();
      entry.petalMesh.getMatrixAt(index, matrix);
      entry.petalMesh.getColorAt(index, this._color);

      hero.petals.setMatrixAt(slot, matrix);
      hero.petals.setColorAt(slot, this._color);
      hero.center.setMatrixAt(slot, matrix);
      hero.petals.count = hero.center.count = slot + 1;

      entry.petalMesh.setMatrixAt(index, HIDDEN);
      entry.centerMesh.setMatrixAt(index, HIDDEN);
      touched.add(entry);
      this.swapped.push({ entry, index, matrix: { petal: matrix } });
    }
    this._upload(touched);
    for (const { petals, center } of this.species.values()) {
      if (petals.count === 0) continue;
      // Send only the slots in use, not the whole buffer
      for (const attribute of [petals.instanceMatrix, petals.instanceColor, center.instanceMatrix]) {
        attribute.clearUpdateRanges();
        attribute.addUpdateRange(0, petals.count * attribute.itemSize);
        attribute.needsUpdate = true;
      }
    }
  }

  _nearest() {
    const found = [];
    const eye = this._position;
    const look = this._forward;
    for (const entry of this.entries) {
      const bounds = entry.petalMesh.boundingSphere;
      if (bounds.center.distanceTo(eye) > this.radius + bounds.radius) continue;
      for (let index = 0; index < entry.list.length; index++) {
        const f = entry.list[index];
        const dx = f.x - eye.x;
        const dy = f.y + 0.7 * f.scale - eye.y;
        const dz = f.z - eye.z;
        const distance = dx * dx + dy * dy + dz * dz;
        if (distance > this.radius * this.radius) continue;
        // Skip flowers well behind the viewer
        if (dx * look.x + dy * look.y + dz * look.z < -1.2) continue;
        found.push({ entry, index, distance });
      }
    }
    return found.sort((a, b) => a.distance - b.distance).slice(0, this.capacity);
  }

  _upload(entries) {
    for (const entry of entries) {
      entry.petalMesh.instanceMatrix.needsUpdate = true;
      entry.centerMesh.instanceMatrix.needsUpdate = true;
    }
  }
}
