import * as THREE from 'three';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';

const COUNT = 96;
const SPAN = 0.17; // one wing, body to tip (slightly larger than life so it reads)
const CHORD = 0.2;
const CELL = 8; // meters, for finding a flower near a butterfly
const FOLLOW_DISTANCE = 24; // farther butterflies move back around a low camera

// Painted as the right-hand wing pair: x runs outward from the body, y from front to back
const FORE = 'M4,104 C40,40 130,6 236,14 C254,18 250,50 226,82 C200,116 120,130 4,128 Z';
const HIND = 'M4,126 C80,120 176,128 190,170 C200,214 150,246 96,240 C52,232 16,186 4,140 Z';
const TAIL = 'M112,232 C122,246 128,254 140,254 C146,246 136,238 130,226 Z';
const VEINS = [[236, 20], [240, 50], [200, 100], [150, 120], [182, 160], [168, 214], [120, 238], [60, 214]];

const SPECIES = [
  { name: 'monarch', inner: '#f7941d', outer: '#e2600c', border: '#160c06', vein: '#1c0f07', dots: '#fff6e0' },
  { name: 'morpho', inner: '#8fe4ff', outer: '#0a5fe0', border: '#050a1c', vein: 'rgba(5,20,70,0.45)', dots: '#dff4ff' },
  { name: 'swallowtail', inner: '#fff08a', outer: '#f5c518', border: '#14110a', vein: '#14110a', dots: '#ffe25a', stripes: true, tail: true },
  { name: 'white', inner: '#fdfdf4', outer: '#f1ecd2', border: '#6d6a58', vein: 'rgba(90,90,70,0.4)', spot: '#2c2a22', thin: true },
  { name: 'peacock', inner: '#b8321a', outer: '#7c1d12', border: '#2a130c', vein: 'rgba(30,8,4,0.55)', eyes: true },
  { name: 'emperor', inner: '#c9a2ff', outer: '#5b2ea6', border: '#140822', vein: 'rgba(25,8,50,0.6)', dots: '#f3e8ff' },
];

function paintWing(spec) {
  const canvas = document.createElement('canvas');
  canvas.width = canvas.height = 256;
  const ctx = canvas.getContext('2d');
  const wings = [new Path2D(FORE), new Path2D(HIND)];
  if (spec.tail) wings.push(new Path2D(TAIL));

  for (const wing of wings) {
    ctx.save();
    const fill = ctx.createRadialGradient(0, 120, 10, 0, 120, 240);
    fill.addColorStop(0, spec.inner);
    fill.addColorStop(1, spec.outer);
    ctx.fillStyle = fill;
    ctx.fill(wing);
    ctx.clip(wing);

    if (spec.stripes) {
      ctx.fillStyle = spec.border;
      for (let i = 0; i < 4; i++) {
        ctx.beginPath();
        ctx.moveTo(34 + i * 48, 0);
        ctx.lineTo(52 + i * 48, 0);
        ctx.lineTo(24 + i * 34, 150);
        ctx.lineTo(16 + i * 34, 150);
        ctx.fill();
      }
    }

    ctx.strokeStyle = spec.vein;
    ctx.lineWidth = 3.2;
    for (const [x, y] of VEINS) {
      ctx.beginPath();
      ctx.moveTo(4, 120);
      ctx.quadraticCurveTo(x * 0.45, 120 + (y - 120) * 0.8, x, y);
      ctx.stroke();
    }

    // Dark margin: half of each stroke is clipped away
    ctx.strokeStyle = spec.border;
    ctx.lineWidth = spec.thin ? 9 : 27;
    ctx.stroke(wing);

    if (spec.dots) {
      ctx.fillStyle = spec.dots;
      for (const [x, y] of [[222, 26], [232, 44], [222, 66], [208, 88], [190, 104], [180, 166], [184, 192], [168, 218], [140, 232], [108, 232], [198, 20], [168, 18]]) {
        ctx.beginPath();
        ctx.arc(x, y, 3.6, 0, Math.PI * 2);
        ctx.fill();
      }
    }
    if (spec.spot) {
      ctx.fillStyle = spec.spot;
      for (const [x, y, r] of [[240, 24, 34], [150, 76, 13], [128, 176, 9]]) {
        ctx.beginPath();
        ctx.arc(x, y, r, 0, Math.PI * 2);
        ctx.fill();
      }
    }
    if (spec.eyes) {
      for (const [x, y, r] of [[196, 46, 26], [126, 188, 28]]) {
        for (const [scale, color] of [[1, '#e8b84a'], [0.74, '#1a0d12'], [0.48, '#3f78d8'], [0.18, '#e9f4ff']]) {
          ctx.fillStyle = color;
          ctx.beginPath();
          ctx.arc(x, y, r * scale, 0, Math.PI * 2);
          ctx.fill();
        }
      }
    }
    ctx.restore();
  }

  const texture = new THREE.CanvasTexture(canvas);
  texture.colorSpace = THREE.SRGBColorSpace;
  texture.anisotropy = 4;
  return texture;
}

/** Right wing pair lying flat, hinged on the z axis, with a slight camber. */
function wingGeometry() {
  const geometry = new THREE.PlaneGeometry(SPAN, CHORD, 4, 3);
  geometry.translate(SPAN / 2, 0, 0);
  geometry.rotateX(Math.PI / 2); // top of the painting faces forward (+z)
  const position = geometry.attributes.position;
  for (let i = 0; i < position.count; i++) {
    const u = position.getX(i) / SPAN;
    position.setY(i, 0.014 * Math.sin(u * Math.PI) - 0.006 * u * u);
  }
  geometry.computeVertexNormals();
  return geometry;
}

function bodyGeometry() {
  const part = (geometry, x, y, z) => geometry.translate(x, y, z);
  const abdomen = new THREE.SphereGeometry(0.011, 8, 6).scale(1, 1, 4.2);
  const thorax = new THREE.SphereGeometry(0.014, 8, 6).scale(1, 1, 1.7);
  const head = new THREE.SphereGeometry(0.012, 8, 6);
  const parts = [part(abdomen, 0, 0, -0.035), part(thorax, 0, 0.002, 0.02), part(head, 0, 0.004, 0.05)];
  for (const side of [-1, 1]) {
    const feeler = new THREE.CylinderGeometry(0.0012, 0.0012, 0.07, 4)
      .rotateX(Math.PI / 2 - 0.45)
      .rotateY(side * 0.42);
    parts.push(part(feeler, side * 0.014, 0.022, 0.082));
    parts.push(part(new THREE.SphereGeometry(0.0038, 5, 4), side * 0.028, 0.037, 0.112));
  }
  const merged = mergeGeometries(parts);
  parts.forEach((g) => g.dispose());
  return merged;
}

/**
 * Butterflies that wander between flowers, settle on them to rest with slowly
 * opening wings, and take off again. At night they stay asleep on their flowers.
 */
export class Butterflies {
  /** @param {THREE.Vector3[]} perches flower-head positions they may land on */
  constructor(scene, perches) {
    this.asleep = false;
    this.cells = new Map();
    for (const p of perches) {
      const key = `${Math.floor(p.x / CELL)},${Math.floor(p.z / CELL)}`;
      if (!this.cells.has(key)) this.cells.set(key, []);
      this.cells.get(key).push(p);
    }
    this.perches = perches;

    this.meshes = [];
    const wing = wingGeometry();
    const perSpecies = COUNT / SPECIES.length;
    this.wings = SPECIES.map((spec) => {
      const map = paintWing(spec);
      // A little self-light stands in for sun passing through the thin wing
      const material = new THREE.MeshLambertMaterial({
        color: 0x8c8c8c,
        map,
        emissive: 0xffffff,
        emissiveMap: map,
        emissiveIntensity: 0.5,
        alphaTest: 0.5,
        side: THREE.DoubleSide,
      });
      const mesh = new THREE.InstancedMesh(wing, material, perSpecies * 2);
      this.meshes.push(mesh);
      return mesh;
    });
    this.body = new THREE.InstancedMesh(
      bodyGeometry(),
      new THREE.MeshStandardMaterial({ color: 0x1d140e, roughness: 0.7 }),
      COUNT
    );
    this.meshes.push(this.body);
    for (const mesh of this.meshes) {
      mesh.frustumCulled = false;
      scene.add(mesh);
    }

    this.list = Array.from({ length: COUNT }, (_, i) => {
      const home = perches[Math.floor(Math.random() * perches.length)];
      const b = {
        species: i % SPECIES.length,
        slot: Math.floor(i / SPECIES.length),
        size: 1 + Math.random() * 0.4,
        position: home.clone(),
        velocity: new THREE.Vector3(),
        target: home.clone(),
        perched: Math.random() < 0.35,
        timer: Math.random() * 6,
        yaw: Math.random() * Math.PI * 2,
        pitch: 0,
        roll: 0,
        phase: Math.random() * 20,
        speed: 0.8 + Math.random() * 0.6,
        flap: 0.3,
      };
      if (!b.perched) {
        b.position.y += 0.5 + Math.random();
        this._chooseFlower(b);
      }
      return b;
    });

    this._matrix = new THREE.Matrix4();
    this._wingMatrix = new THREE.Matrix4();
    this._turn = new THREE.Matrix4();
    this._mirror = new THREE.Matrix4().makeScale(-1, 1, 1);
    this._quaternion = new THREE.Quaternion();
    this._euler = new THREE.Euler(0, 0, 0, 'YXZ');
    this._scale = new THREE.Vector3();
    this._desired = new THREE.Vector3();
    this.update(0, 0);
  }

  /** Dims the self-light that stands in for sun through the wing. */
  setDaylight(amount) {
    for (const wing of this.wings) wing.material.emissiveIntensity = 0.5 * amount;
  }

  /** Picks a flower a few meters away as the next place to fly to. */
  _chooseFlower(b) {
    for (let tries = 0; tries < 8; tries++) {
      const x = b.position.x + (Math.random() - 0.5) * 14;
      const z = b.position.z + (Math.random() - 0.5) * 14;
      const cell = this.cells.get(`${Math.floor(x / CELL)},${Math.floor(z / CELL)}`);
      if (!cell) continue;
      const flower = cell[Math.floor(Math.random() * cell.length)];
      if (flower.distanceToSquared(b.position) < 4) continue;
      b.target.copy(flower);
      return;
    }
    b.target.copy(this.perches[Math.floor(Math.random() * this.perches.length)]);
  }

  /** Keeps the flock where it can be seen: strays reappear near a ground-level camera. */
  _follow(b, camera, forward) {
    if (!camera || camera.position.y > 20) return;
    if (b.position.distanceToSquared(camera.position) < FOLLOW_DISTANCE * FOLLOW_DISTANCE) return;
    const angle = Math.atan2(forward.x, forward.z) + (Math.random() - 0.5) * 2.4;
    const reach = 4 + Math.random() * 15;
    const x = camera.position.x + Math.sin(angle) * reach;
    const z = camera.position.z + Math.cos(angle) * reach;
    const cell = this.cells.get(`${Math.floor(x / CELL)},${Math.floor(z / CELL)}`);
    if (!cell) return;
    b.position.copy(cell[Math.floor(Math.random() * cell.length)]);
    b.target.copy(b.position);
    b.velocity.set(0, 0, 0);
    b.perched = true;
    b.timer = Math.random() * 3;
  }

  update(dt, time, camera) {
    const forward = camera ? camera.getWorldDirection(this._scale).clone() : null;
    for (const b of this.list) {
      this._follow(b, camera, forward);
      if (b.perched) this._rest(b, dt, time);
      else this._fly(b, dt, time);
      this._write(b, time);
    }
    for (const mesh of this.meshes) mesh.instanceMatrix.needsUpdate = true;
  }

  _rest(b, dt, time) {
    b.timer -= dt;
    b.pitch += (0 - b.pitch) * Math.min(1, dt * 4);
    b.roll += (0 - b.roll) * Math.min(1, dt * 4);
    // Wings lift together over the back, then open flat to bask
    const open = this.asleep ? 1.42 : 0.72 + 0.62 * Math.sin(time * 1.3 + b.phase);
    b.flap += (open - b.flap) * Math.min(1, dt * 6);
    if (b.timer > 0 || this.asleep) return;
    b.perched = false;
    b.velocity.set(Math.sin(b.yaw) * 0.4, 0.9, Math.cos(b.yaw) * 0.4);
    this._chooseFlower(b);
  }

  _fly(b, dt, time) {
    const desired = this._desired.copy(b.target).sub(b.position);
    const distance = desired.length();
    if (distance < 0.09) {
      b.position.copy(b.target);
      b.velocity.set(0, 0, 0);
      b.perched = true;
      b.timer = 2.5 + Math.random() * 6;
      return;
    }
    // Slow down to land; cruise a little above the blooms on the way
    const near = Math.min(1, distance / 1.6);
    desired.multiplyScalar((b.speed * (0.3 + 0.7 * near)) / distance);
    desired.y += 0.55 * near;
    // Butterflies never fly straight
    desired.x += Math.sin(time * 2.3 + b.phase) * 0.8 * near;
    desired.y += Math.sin(time * 5.1 + b.phase * 2) * 0.55 * near;
    desired.z += Math.cos(time * 1.9 + b.phase * 3) * 0.8 * near;
    b.velocity.lerp(desired, Math.min(1, dt * (near < 0.5 ? 7 : 2.6)));
    b.position.addScaledVector(b.velocity, dt);
    b.position.y = Math.max(b.position.y, b.target.y - 0.05);

    const heading = Math.atan2(b.velocity.x, b.velocity.z);
    let turn = heading - b.yaw;
    turn = Math.atan2(Math.sin(turn), Math.cos(turn));
    b.yaw += turn * Math.min(1, dt * 6);
    b.pitch = THREE.MathUtils.clamp(-b.velocity.y * 0.35, -0.5, 0.5) - 0.18;
    b.roll += (THREE.MathUtils.clamp(-turn * 0.8, -0.5, 0.5) - b.roll) * Math.min(1, dt * 5);

    // Bursts of quick strokes broken by short glides
    const gliding = near > 0.6 && Math.sin(time * 1.7 + b.phase) > 0.72;
    const stroke = gliding ? 0.32 : 0.28 + 1.05 * Math.sin((time + b.phase) * 17 * b.speed);
    b.flap += (stroke - b.flap) * (gliding ? Math.min(1, dt * 8) : 1);
  }

  _write(b, time) {
    // The body dips as the wings rise
    const bob = b.perched ? 0 : -Math.sin((time + b.phase) * 17 * b.speed) * 0.018;
    this._euler.set(b.pitch, b.yaw, b.roll);
    this._quaternion.setFromEuler(this._euler);
    this._matrix.compose(b.position, this._quaternion, this._scale.setScalar(b.size));
    this._matrix.elements[13] += bob + 0.02;
    this.body.setMatrixAt(b.slot * SPECIES.length + b.species, this._matrix);

    const mesh = this.wings[b.species];
    this._turn.makeRotationZ(b.flap);
    this._wingMatrix.multiplyMatrices(this._matrix, this._turn);
    mesh.setMatrixAt(b.slot * 2, this._wingMatrix);
    this._turn.makeRotationZ(-b.flap);
    this._wingMatrix.multiplyMatrices(this._matrix, this._turn).multiply(this._mirror);
    mesh.setMatrixAt(b.slot * 2 + 1, this._wingMatrix);
  }
}
