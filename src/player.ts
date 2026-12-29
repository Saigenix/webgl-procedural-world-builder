import { CELL, FLOOR, WallMap, floorHeight } from './plan';

const RADIUS = 0.42;
const SUBSTEP = 0.12;

/** Position and collision. Input and camera live elsewhere. */
export class Player {
  x = 0;
  z = 0;
  /** Smoothed floor height under the player. */
  floor = FLOOR;
  /** Total distance actually walked, used for footsteps and head movement. */
  walked = 0;
  private walls: WallMap;

  constructor(seed: number) {
    this.walls = new WallMap(seed);
  }

  /** Moves in direction (dx, dz), length 0 to 1, at a speed in metres per second. */
  move(dx: number, dz: number, speed: number, dt: number): void {
    const dist = Math.hypot(dx, dz) * speed * dt;
    if (dist > 0) {
      const ox = this.x, oz = this.z;
      const n = Math.ceil(dist / SUBSTEP);
      for (let i = 0; i < n; i++) {
        this.x += (dx * speed * dt) / n;
        this.z += (dz * speed * dt) / n;
        this.collide();
      }
      this.walked += Math.hypot(this.x - ox, this.z - oz);
    }
    const cx = Math.round(this.x / CELL), cz = Math.round(this.z / CELL);
    const target = floorHeight(this.walls.get(cx, cz).cell, this.x - cx * CELL, this.z - cz * CELL);
    this.floor += (target - this.floor) * (1 - Math.exp(-dt * 9));
  }

  private collide(): void {
    const cx = Math.round(this.x / CELL), cz = Math.round(this.z / CELL);
    // Two passes settle inside corners, where one push can move into the other wall.
    for (let pass = 0; pass < 2; pass++)
      for (let ix = cx - 1; ix <= cx + 1; ix++)
        for (let iz = cz - 1; iz <= cz + 1; iz++)
          for (const w of this.walls.get(ix, iz).walls) {
            const ax = w.ax + ix * CELL, az = w.az + iz * CELL;
            const ex = w.bx - w.ax, ez = w.bz - w.az;
            const t = Math.min(1, Math.max(0, ((this.x - ax) * ex + (this.z - az) * ez) / (ex * ex + ez * ez)));
            const px = this.x - (ax + ex * t), pz = this.z - (az + ez * t);
            const d = Math.hypot(px, pz);
            if (d >= RADIUS || d < 1e-9) continue;
            this.x += (px / d) * (RADIUS - d);
            this.z += (pz / d) * (RADIUS - d);
          }
  }
}
