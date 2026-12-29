import { DIRS, isOpen } from './layout';
import { CELL } from './plan';

const MAX_STEPS = 8;

/** Cells you could see from a point: connected through openings and within reach. Nearest first. */
export function visibleCells(seed: number, px: number, pz: number, reach: number): { x: number; z: number }[] {
  const start = { x: Math.round(px / CELL), z: Math.round(pz / CELL) };
  const out = [start];
  const seen = new Set([`${start.x},${start.z}`]);
  let from = 0;
  for (let step = 0; step < MAX_STEPS; step++) {
    const to = out.length;
    for (; from < to; from++) {
      const c = out[from];
      for (let d = 0; d < 4; d++) {
        const x = c.x + DIRS[d][0], z = c.z + DIRS[d][1], key = `${x},${z}`;
        if (seen.has(key) || !isOpen(seed, c.x, c.z, d)) continue;
        // Distance from the player to the nearest point of the cell.
        const dx = Math.max(0, Math.abs(x * CELL - px) - CELL / 2), dz = Math.max(0, Math.abs(z * CELL - pz) - CELL / 2);
        if (Math.hypot(dx, dz) > reach) continue;
        seen.add(key);
        out.push({ x, z });
      }
    }
  }
  return out;
}
