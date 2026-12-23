import * as THREE from 'three';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';

const IGNORED_MATERIAL_KEYS = new Set(['uuid', 'name', 'version', '_listeners']);

/**
 * Two materials share a key only when every rendering property is identical.
 * Materials listed in `keepMaterials` are never unified.
 */
function materialKey(material, keepMaterials) {
  if (keepMaterials.has(material) || material.userData.batchSafeShader) return material.uuid;

  const parts = [material.type];
  for (const key of Object.keys(material).sort()) {
    if (IGNORED_MATERIAL_KEYS.has(key)) continue;
    const value = material[key];
    if (value?.isTexture) parts.push(`${key}:${value.uuid}`);
    else parts.push(`${key}:${JSON.stringify(value)}`);
  }
  return parts.join('|');
}

/** Ground layers lie millimetres apart, so even rounding differences could show. */
function isFlat(geometry) {
  if (!geometry.boundingBox) geometry.computeBoundingBox();
  const { min, max } = geometry.boundingBox;
  return max.z - min.z === 0;
}

function isBatchable(object) {
  return (
    object.isMesh &&
    !object.isInstancedMesh &&
    !object.isSkinnedMesh &&
    object.visible &&
    object.frustumCulled &&
    object.children.length === 0 &&
    !Array.isArray(object.material) &&
    !object.material.transparent && // blending depends on draw order
    !object.material.isShaderMaterial &&
    // World-space noise is rounding-sensitive; shaders that are not can opt in
    (!Object.hasOwn(object.material, 'onBeforeCompile') || object.material.userData.batchSafeShader) &&
    !isFlat(object.geometry) &&
    object.matrixWorld.determinant() > 0 // mirrored meshes need flipped winding
  );
}

function bakeWorldGeometry(mesh) {
  const geometry = mesh.geometry.clone();
  geometry.applyMatrix4(mesh.matrixWorld);
  if (!geometry.index) {
    const count = geometry.attributes.position.count;
    geometry.setIndex(Array.from({ length: count }, (_, i) => i));
  }
  return geometry;
}

/**
 * Merges opaque scenery that never moves into one mesh per material and map cell.
 * Geometry is unchanged, so the image is the same with far fewer draw calls.
 * Cells keep off-screen scenery cullable. Call once, before the first render.
 */
export function batchStaticScenery(scene, { exclude = [], keepMaterials = [], cellSize = 40 } = {}) {
  scene.updateMatrixWorld(true);
  const excluded = new Set(exclude);
  const keep = new Set(keepMaterials);
  const materialKeys = new Map();
  const batches = new Map();
  const center = new THREE.Vector3();

  const visit = (object) => {
    if (excluded.has(object)) return;
    if (isBatchable(object)) {
      const { geometry, material } = object;
      if (!materialKeys.has(material)) materialKeys.set(material, materialKey(material, keep));
      if (!geometry.boundingSphere) geometry.computeBoundingSphere();
      center.copy(geometry.boundingSphere.center).applyMatrix4(object.matrixWorld);
      const key = [
        Math.round(center.x / cellSize),
        Math.round(center.z / cellSize),
        object.castShadow,
        object.receiveShadow,
        object.renderOrder,
        Object.keys(geometry.attributes).sort().join(','),
        materialKeys.get(material),
      ].join('/');
      if (!batches.has(key)) batches.set(key, []);
      batches.get(key).push(object);
    }
    object.children.forEach(visit);
  };
  visit(scene);

  for (const meshes of batches.values()) {
    if (meshes.length < 2) continue;
    const baked = meshes.map(bakeWorldGeometry);
    const merged = mergeGeometries(baked, false);
    baked.forEach((g) => g.dispose());
    if (!merged) continue;

    const [first] = meshes;
    const batch = new THREE.Mesh(merged, first.material);
    batch.castShadow = first.castShadow;
    batch.receiveShadow = first.receiveShadow;
    batch.renderOrder = first.renderOrder;
    meshes.forEach((m) => m.removeFromParent());
    scene.add(batch);
  }
}
