/** Endless layout. Everything here is a pure function of the seed and cell coordinates. */

/** North, east, south, west as [dx, dz]. North is -z, the way a camera faces by default. */
export const DIRS: readonly (readonly [number, number])[] = [[0, -1], [1, 0], [0, 1], [-1, 0]];
export const opposite = (d: number) => (d + 2) % 4;

export type Kind = 'dead' | 'straight' | 'corner' | 'tee' | 'cross' | 'hall' | 'landing';

export interface Cell {
  x: number;
  z: number;
  /** Which sides are open, in DIRS order. */
  open: [boolean, boolean, boolean, boolean];
  kind: Kind;
}

export function hashSeed(text: string): number {
  let h = 2166136261;
  for (let i = 0; i < text.length; i++) h = Math.imul(h ^ text.charCodeAt(i), 16777619);
  return h >>> 0;
}

/** Repeatable random number in [0, 1) for a place and a purpose (salt). */
export function rand(seed: number, x: number, z: number, salt: number): number {
  let h = seed ^ Math.imul(x | 0, 0x27d4eb2d) ^ Math.imul(z | 0, 0x165667b1) ^ Math.imul(salt | 0, 0x9e3779b1);
  h = Math.imul(h ^ (h >>> 15), 0x85ebca6b);
  h = Math.imul(h ^ (h >>> 13), 0xc2b2ae35);
  h = Math.imul(h ^ (h >>> 16), 0x2c1b3c6d);
  return ((h ^ (h >>> 15)) >>> 0) / 4294967296;
}

/** Chance of an extra opening. Higher means more junctions and shorter walks between them. */
const EXTRA_OPENING = 0.36;

/** You start in a straight passage (0, 0) looking at a crossroads just ahead (0, -1). */
const inIntro = (x: number, z: number) => (x === 0 && z >= -1 && z <= 1) || (x === -1 && z === 0);
const introSide = (x: number, z: number) => x === 0 && z === 0;
const introJunction = (x: number, z: number) => x === 0 && z === -1;

/**
 * Every cell opens north or east, so from anywhere you can always walk on for ever.
 * Neighbouring cells tend to agree, which keeps some straight runs.
 */
function prefersNorth(seed: number, x: number, z: number): boolean {
  if (inIntro(x, z)) return true;
  const block = rand(seed, Math.floor(x / 2), Math.floor(z / 2), 1) < 0.5;
  return rand(seed, x, z, 2) < 0.3 ? !block : block;
}

const northOpen = (seed: number, x: number, z: number) =>
  prefersNorth(seed, x, z) || rand(seed, x, z, 3) < EXTRA_OPENING;

function eastOpen(seed: number, x: number, z: number): boolean {
  if (!prefersNorth(seed, x, z) || introJunction(x, z) || introJunction(x + 1, z)) return true;
  if (introSide(x, z) || introSide(x + 1, z)) return false;
  return rand(seed, x, z, 4) < EXTRA_OPENING;
}

export function isOpen(seed: number, x: number, z: number, dir: number): boolean {
  switch (dir) {
    case 0: return northOpen(seed, x, z);
    case 1: return eastOpen(seed, x, z);
    case 2: return northOpen(seed, x, z + 1);
    default: return eastOpen(seed, x - 1, z);
  }
}

export function cellAt(seed: number, x: number, z: number): Cell {
  const open = [0, 1, 2, 3].map((d) => isOpen(seed, x, z, d)) as Cell['open'];
  const count = open.filter(Boolean).length;
  const special = rand(seed, x, z, 5);
  let kind: Kind;
  if (count === 1) kind = 'dead';
  else if (count === 2) {
    kind = open[0] === open[2] ? 'straight' : 'corner';
    if (kind === 'straight' && special < 0.12 && !introSide(x, z)) kind = 'landing';
  } else {
    kind = count === 3 ? 'tee' : 'cross';
    if (special < 0.35) kind = 'hall';
  }
  return { x, z, open, kind };
}
