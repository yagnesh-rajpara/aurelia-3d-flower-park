const BODY = 0.25; // half the width of a visitor
const STEP = 0.25; // longest move checked at once, so nothing thin can be skipped over

/** What a visitor cannot walk through, and the bridge decks they can walk up. */
export class WalkCollision {
  constructor() {
    this.circles = [];
    this.arcs = [];
    this.decks = [];
  }

  addCircle(x, z, radius) {
    this.circles.push({ x, z, radius });
  }

  /** An arc around the park center, `halfWidth` thick, from angle `start` over `length`. */
  addArc(radius, start, length, halfWidth) {
    this.arcs.push({ radius, mid: start + length / 2, half: length / 2, halfWidth });
  }

  /** An arched deck: `length` along (ax, az), `width` across, `height(t)` for t in -0.5..0.5. */
  addDeck({ x, z, ax, az, length, width, height }) {
    this.decks.push({ x, z, ax, az, length, width, height });
  }

  /** Moves `position` by (dx, dz), sliding along anything in the way. */
  move(position, dx, dz) {
    const steps = Math.max(1, Math.ceil(Math.hypot(dx, dz) / STEP));
    for (let i = 0; i < steps; i++) {
      position.x += dx / steps;
      position.z += dz / steps;
      this.resolve(position);
    }
  }

  /** Pushes `position` out of anything it overlaps. */
  resolve(position) {
    for (const c of this.circles) this._push(position, c.x, c.z, c.radius + BODY);

    for (const arc of this.arcs) {
      // Nearest point of the arc, so its ends are rounded and the paths stay open
      const angle = Math.atan2(position.z, position.x);
      const diff = Math.atan2(Math.sin(angle - arc.mid), Math.cos(angle - arc.mid));
      const near = arc.mid + Math.max(-arc.half, Math.min(arc.half, diff));
      this._push(position, Math.cos(near) * arc.radius, Math.sin(near) * arc.radius, arc.halfWidth + BODY);
    }
  }

  /** Height of the deck under (x, z), or 0 on the ground. */
  groundHeight(x, z) {
    for (const d of this.decks) {
      const along = (x - d.x) * d.ax + (z - d.z) * d.az;
      const across = (z - d.z) * d.ax - (x - d.x) * d.az;
      if (Math.abs(along) <= d.length / 2 && Math.abs(across) <= d.width / 2) {
        return d.height(along / d.length);
      }
    }
    return 0;
  }

  _push(position, x, z, reach) {
    const dx = position.x - x;
    const dz = position.z - z;
    const distance = Math.hypot(dx, dz);
    if (distance >= reach || distance < 1e-6) return;
    position.x = x + (dx / distance) * reach;
    position.z = z + (dz / distance) * reach;
  }
}
