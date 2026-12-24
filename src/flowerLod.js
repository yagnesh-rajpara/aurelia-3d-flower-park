import * as THREE from 'three';

/**
 * Stand-ins for flowers too far away to show their shape: a dozen triangles with
 * the size and place of the real model, in place of several hundred.
 */
export function createFlowerLod(spec) {
  const size = new THREE.Vector3();
  const center = new THREE.Vector3();
  const box = (geometry) => {
    geometry.computeBoundingBox();
    geometry.boundingBox.getSize(size);
    geometry.boundingBox.getCenter(center);
  };

  box(spec.petals);
  const head = new THREE.OctahedronGeometry(0.5, 0);
  head.scale(size.x * 0.92, size.y, size.z * 0.92);
  head.translate(center.x, center.y, center.z);
  brighten(head, center);

  // The lotus stands on a floating pad; everything else on a thin stalk
  let stem;
  if (spec.id === 'lotus') {
    box(spec.stem);
    stem = new THREE.CircleGeometry(size.x / 2, 7);
    stem.rotateX(-Math.PI / 2);
    stem.translate(center.x, 0.012, center.z);
  } else {
    box(spec.petals);
    const top = center.y;
    stem = new THREE.BufferGeometry();
    stem.setAttribute(
      'position',
      new THREE.Float32BufferAttribute([-0.022, 0, 0, 0.022, 0, 0, 0, top, 0, 0, 0, -0.022, 0, 0, 0.022, 0, top, 0], 3)
    );
    stem.setAttribute('normal', new THREE.Float32BufferAttribute(new Array(6).fill([0, 1, 0]).flat(), 3));
  }

  // Large dark seed heads still read from a distance
  let seeds = null;
  if (spec.id === 'sunflower' || spec.id === 'daisy') {
    box(spec.center);
    seeds = new THREE.OctahedronGeometry(0.5, 0);
    seeds.scale(size.x, size.y, size.z * 1.6);
    seeds.translate(center.x, center.y, center.z);
    brighten(seeds, center);
  }

  return { head, stem, seeds };
}

/** Lights every face mostly from above, so the far side of a stand-in is not black. */
function brighten(geometry, center) {
  const position = geometry.attributes.position;
  const normal = geometry.attributes.normal;
  const n = new THREE.Vector3();
  for (let i = 0; i < position.count; i++) {
    n.fromBufferAttribute(position, i).sub(center).normalize();
    n.y += 1.4;
    n.normalize();
    normal.setXYZ(i, n.x, n.y, n.z);
  }
}
