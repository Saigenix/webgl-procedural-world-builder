/** Turns a cell into a floor plan: walls, lamps, panels and steps. No graphics code here. */
import { type Cell, DIRS, cellAt, rand } from './layout';

export const CELL = 12;
export const HALF = CELL / 2;
/** Half the width of a passage and of a hall. */
export const PASSAGE = 2.5;
export const HALL = 5.7;
/** Heights are measured from the water surface, which is 0 everywhere. */
export const FLOOR = -0.28;
export const LANDING = 0.3;
export const CEILING = 3.0;
/** The slope between wall and ceiling starts here and reaches this far in. */
export const SLOPE_Y = 2.35;
export const SLOPE_IN = 0.65;
export const STEP_RISE = 0.145;
export const STEP_DEPTH = 0.35;

/** A wall from a to b. (nx, nz) points into the passage. */
export interface Wall {
  ax: number; az: number; bx: number; bz: number;
  nx: number; nz: number;
  pillar?: boolean;
}

export type LampState = 'on' | 'flickerA' | 'flickerB' | 'dead';
export interface Lamp {
  x: number; y: number; z: number;
  /** Direction the lamp faces. */
  nx: number; ny: number; nz: number;
  /** Horizontal direction of its long side. */
  tx: number; tz: number;
  state: LampState;
}

export interface Panel {
  x: number; z: number; nx: number; nz: number;
  width: number; height: number; y: number;
  /** Picture number in the panel texture: 0-4 posters, 5-7 glowing signs. */
  image: number;
  glow: number;
}

export interface Plan {
  walls: Wall[];
  lamps: Lamp[];
  panels: Panel[];
}

export const PILLARS: readonly (readonly [number, number])[] = [[-3.1, -3.1], [3.1, -3.1], [3.1, 3.1], [-3.1, 3.1]];
export const PILLAR_HALF = 0.38;

export function planWalls(cell: Cell): Wall[] {
  const r = cell.kind === 'hall' ? HALL : PASSAGE;
  const walls: Wall[] = [];
  DIRS.forEach(([dx, dz], d) => {
    // (sx, sz) runs along this side of the room.
    const sx = -dz, sz = dx;
    const add = (a: number, b: number, out: number) =>
      walls.push({ ax: dx * out + sx * a, az: dz * out + sz * a, bx: dx * out + sx * b, bz: dz * out + sz * b, nx: -dx, nz: -dz });
    if (!cell.open[d]) add(-r, r, r);
    else {
      if (r > PASSAGE) {
        add(-r, -PASSAGE, r);
        add(PASSAGE, r, r);
      }
      for (const side of [-1, 1])
        walls.push({
          ax: dx * r + sx * PASSAGE * side, az: dz * r + sz * PASSAGE * side,
          bx: dx * HALF + sx * PASSAGE * side, bz: dz * HALF + sz * PASSAGE * side,
          nx: -sx * side, nz: -sz * side,
        });
    }
  });
  const merged = mergeWalls(walls);
  if (cell.kind === 'hall')
    for (const [px, pz] of PILLARS)
      for (const [nx, nz] of DIRS) {
        const h = PILLAR_HALF;
        merged.push({
          ax: px + nx * h - nz * h, az: pz + nz * h + nx * h,
          bx: px + nx * h + nz * h, bz: pz + nz * h - nx * h, nx, nz, pillar: true,
        });
      }
  return merged;
}

const near = (a: number, b: number) => Math.abs(a - b) < 1e-6;

/** Joins walls that continue each other in a straight line. */
function mergeWalls(input: Wall[]): Wall[] {
  const walls = input.map((w) => ({ ...w }));
  for (let i = 0; i < walls.length; i++)
    for (let j = 0; j < walls.length; j++) {
      const a = walls[i], b = walls[j];
      if (i === j || a.nx !== b.nx || a.nz !== b.nz) continue;
      const ends: [number, number][] = [[a.ax, a.az], [a.bx, a.bz]];
      const others: [number, number][] = [[b.ax, b.az], [b.bx, b.bz]];
      for (let e = 0; e < 2; e++)
        for (let o = 0; o < 2; o++)
          if (near(ends[e][0], others[o][0]) && near(ends[e][1], others[o][1])) {
            [a.ax, a.az] = ends[1 - e];
            [a.bx, a.bz] = others[1 - o];
            walls.splice(j, 1);
            return mergeWalls(walls);
          }
    }
  return walls;
}

/** How far each end of a wall's inset line moves along the wall, per metre of inset. */
export function wallEnds(walls: Wall[], w: Wall): { a: number; b: number; aFree: boolean; bFree: boolean } {
  const len = Math.hypot(w.bx - w.ax, w.bz - w.az);
  const tx = (w.bx - w.ax) / len, tz = (w.bz - w.az) / len;
  const at = (x: number, z: number) => {
    for (const o of walls)
      if (o !== w && ((near(o.ax, x) && near(o.az, z)) || (near(o.bx, x) && near(o.bz, z)))) return o.nx * tx + o.nz * tz;
    return null;
  };
  const a = at(w.ax, w.az), b = at(w.bx, w.bz);
  return { a: a ?? 0, b: b ?? 0, aFree: a === null, bFree: b === null };
}

export function planCell(seed: number, cell: Cell): Plan {
  const walls = planWalls(cell);
  const lamps: Lamp[] = [];
  const panels: Panel[] = [];
  let salt = 100;
  const rnd = () => rand(seed, cell.x, cell.z, salt++);
  const intro = cell.x === 0 && Math.abs(cell.z) <= 2;
  const gloomy = !intro && rnd() < 0.07;
  let flickers = intro ? 1 : 0;
  const lampState = (): LampState => {
    const r = rnd();
    if (r < (gloomy ? 0.75 : intro ? 0 : 0.08)) return 'dead';
    if (flickers === 0 && r > 0.93) {
      flickers++;
      return (cell.x + cell.z) & 1 ? 'flickerA' : 'flickerB';
    }
    return 'on';
  };

  for (const w of walls) {
    if (w.pillar) continue;
    const len = Math.hypot(w.bx - w.ax, w.bz - w.az);
    const tx = (w.bx - w.ax) / len, tz = (w.bz - w.az) / len;
    const ends = wallEnds(walls, w);
    const a0 = Math.max(0, ends.a) * SLOPE_IN, b0 = len - Math.max(0, -ends.b) * SLOPE_IN;
    // Position along the wall on the cell's own grid, so spacing carries on between cells.
    const start = w.ax * tx + w.az * tz;
    for (const g of [-4.5, -1.5, 1.5, 4.5]) {
      const t = g - start;
      if (t - 0.5 < a0 || t + 0.5 > b0) continue;
      const mid = SLOPE_IN / 2;
      const slopeLen = Math.hypot(SLOPE_IN, CEILING - SLOPE_Y);
      const inn = (CEILING - SLOPE_Y) / slopeLen, down = -SLOPE_IN / slopeLen;
      lamps.push({
        x: w.ax + tx * t + w.nx * (mid + inn * 0.07), y: (SLOPE_Y + CEILING) / 2 + down * 0.07, z: w.az + tz * t + w.nz * (mid + inn * 0.07),
        nx: w.nx * inn, ny: down, nz: w.nz * inn, tx, tz, state: lampState(),
      });
    }
    for (const g of [-3, 0, 3]) {
      const t = g - start;
      const r = rnd(), pick = rnd(), lit = rnd();
      if (t < 0.9 || t > len - 0.9 || cell.kind === 'landing') continue;
      if (r < 0.62) {
        const sign = r < 0.09;
        panels.push({
          x: w.ax + tx * t, z: w.az + tz * t, nx: w.nx, nz: w.nz,
          width: sign ? 1.25 : 0.86, height: sign ? 0.94 : 1.2, y: sign ? 1.72 : 1.55,
          image: sign ? 5 + Math.floor(pick * 3) : Math.floor(pick * 5),
          glow: sign ? 1.5 : lit < 0.15 ? 0.9 : 0,
        });
      }
    }
  }
  if (cell.kind === 'hall')
    for (const [x, z] of [[0, -1.8], [0, 1.8], [-1.8, 0], [1.8, 0]])
      lamps.push({ x, y: CEILING - 0.07, z, nx: 0, ny: -1, nz: 0, tx: z ? 1 : 0, tz: z ? 0 : 1, state: lampState() });
  return { walls, lamps, panels };
}

/** Floor height at a point given relative to the cell's centre. */
export function floorHeight(cell: Cell, lx: number, lz: number): number {
  if (cell.kind !== 'landing') return FLOOR;
  const a = Math.abs(cell.open[0] ? lz : lx);
  if (a < PASSAGE) return LANDING;
  const step = Math.floor((a - PASSAGE) / STEP_DEPTH) + 1;
  return step >= 4 ? FLOOR : LANDING - STEP_RISE * step;
}

/** Finds the walls of nearby cells, remembering recent ones. */
export class WallMap {
  private cache = new Map<string, { cell: Cell; walls: Wall[] }>();
  constructor(private seed: number) {}
  get(x: number, z: number) {
    const key = `${x},${z}`;
    let hit = this.cache.get(key);
    if (!hit) {
      if (this.cache.size > 400) this.cache.clear();
      const cell = cellAt(this.seed, x, z);
      hit = { cell, walls: planWalls(cell) };
      this.cache.set(key, hit);
    }
    return hit;
  }
}
