/** Builds the geometry of one cell, with lamp light worked out per vertex. */
import * as THREE from 'three';
import { type Cell, DIRS, cellAt, rand } from './layout';
import {
  CEILING, CELL, FLOOR, HALF, HALL, LANDING, PASSAGE, type Lamp, type Plan, SLOPE_IN, SLOPE_Y,
  STEP_DEPTH, STEP_RISE, type Wall, floorHeight, planCell, wallEnds,
} from './plan';

export type Surface = 'wall' | 'ceiling' | 'floor' | 'guide' | 'metal' | 'panel' | 'lamp' | 'glow';
export type CellGeometry = Partial<Record<Surface, THREE.BufferGeometry>>;

type V3 = [number, number, number];
const add = (a: V3, b: V3, k = 1): V3 => [a[0] + b[0] * k, a[1] + b[1] * k, a[2] + b[2] * k];
const cross = (a: V3, b: V3): V3 => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];
const dot = (a: V3, b: V3) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];

/** Growing vertex lists for one surface. */
class Builder {
  pos: number[] = [];
  nor: number[] = [];
  uv: number[] = [];
  col: number[] = [];
  /** Where light is sampled: the vertex, nudged off nearby walls. */
  probe: number[] = [];
  light: number[] = [];
  idx: number[] = [];

  vertex(p: V3, n: V3, u: number, v: number, c: V3, probe: V3 = p): number {
    this.pos.push(...p);
    this.nor.push(...n);
    this.uv.push(u, v);
    this.col.push(...c);
    this.probe.push(probe[0] + n[0] * 0.04, probe[1] + n[1] * 0.04, probe[2] + n[2] * 0.04);
    return this.pos.length / 3 - 1;
  }

  /** Four corners in order around the edge, split into a grid. The front faces along n. */
  patch(c: [V3, V3, V3, V3], n: V3, uvOf: (p: V3) => [number, number], nu = 1, nv = 1, col: V3 = [1, 1, 1]): void {
    const mid: V3 = [0, 1, 2].map((i) => (c[0][i] + c[1][i] + c[2][i] + c[3][i]) / 4) as V3;
    const base = this.pos.length / 3;
    for (let j = 0; j <= nv; j++)
      for (let i = 0; i <= nu; i++) {
        const s = i / nu, t = j / nv;
        const p = [0, 1, 2].map((k) => (c[0][k] * (1 - s) + c[1][k] * s) * (1 - t) + (c[3][k] * (1 - s) + c[2][k] * s) * t) as V3;
        this.vertex(p, n, ...uvOf(p), col, [0, 1, 2].map((k) => p[k] + (mid[k] - p[k]) * 0.015) as V3);
      }
    const e1 = add(c[1], c[0], -1), e2 = add(c[3], c[0], -1);
    const flip = dot(cross(e1, e2), n) < 0;
    for (let j = 0; j < nv; j++)
      for (let i = 0; i < nu; i++) {
        const a = base + j * (nu + 1) + i, b = a + 1, d = a + nu + 1, e = d + 1;
        if (flip) this.idx.push(a, d, b, b, d, e);
        else this.idx.push(a, b, d, b, e, d);
      }
  }

  /** Box from a centre and three half-size vectors. */
  box(o: V3, x: V3, y: V3, z: V3, col: V3): void {
    for (const [a, b, c] of [[x, y, z], [y, z, x], [z, x, y]])
      for (const s of [-1, 1]) {
        const len = Math.sqrt(dot(c, c));
        const f = add(o, c, s);
        this.patch(
          [add(add(f, a, -1), b, -1), add(add(f, a), b, -1), add(add(f, a), b), add(add(f, a, -1), b)],
          [(c[0] / len) * s, (c[1] / len) * s, (c[2] / len) * s], () => [0, 0], 1, 1, col,
        );
      }
  }

  tube(p: V3, q: V3, r: number, col: V3, sides = 6): void {
    const d = add(q, p, -1);
    const len = Math.sqrt(dot(d, d));
    if (len < 1e-4) return;
    const t: V3 = [d[0] / len, d[1] / len, d[2] / len];
    let u = cross(t, Math.abs(t[1]) > 0.9 ? [1, 0, 0] : [0, 1, 0]);
    const ul = Math.sqrt(dot(u, u));
    u = [u[0] / ul, u[1] / ul, u[2] / ul];
    const v = cross(t, u);
    const cuts = Math.max(1, Math.round(len / 1.2));
    const base = this.pos.length / 3;
    for (let j = 0; j <= cuts; j++)
      for (let i = 0; i <= sides; i++) {
        const a = (i / sides) * Math.PI * 2;
        const n = add([u[0] * Math.cos(a), u[1] * Math.cos(a), u[2] * Math.cos(a)], v, Math.sin(a));
        this.vertex(add(add(p, d, j / cuts), n, r), n, 0, 0, col);
      }
    for (let j = 0; j < cuts; j++)
      for (let i = 0; i < sides; i++) {
        const a = base + j * (sides + 1) + i, b = a + 1, c = a + sides + 1, e = c + 1;
        this.idx.push(a, b, c, b, e, c);
      }
  }

  geometry(): THREE.BufferGeometry {
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.Float32BufferAttribute(this.pos, 3));
    g.setAttribute('normal', new THREE.Float32BufferAttribute(this.nor, 3));
    g.setAttribute('uv', new THREE.Float32BufferAttribute(this.uv, 2));
    g.setAttribute('color', new THREE.Float32BufferAttribute(this.col, 3));
    g.setAttribute('light', new THREE.Float32BufferAttribute(this.light, 3));
    g.setIndex(this.idx);
    g.computeBoundingSphere();
    return g;
  }
}

const LIGHT_RANGE = 9;

/** Lamps and walls that can matter to a cell, in that cell's coordinates. */
function surroundings(cell: Cell, planOf: (x: number, z: number) => { cell: Cell; plan: Plan }) {
  const lamps: Lamp[] = [];
  const walls: Wall[] = [];
  const seen = new Set<string>();
  const visit = (x: number, z: number, depth: number) => {
    const key = `${x},${z}`;
    if (!seen.has(key)) {
      seen.add(key);
      const { plan } = planOf(x, z);
      const ox = (x - cell.x) * CELL, oz = (z - cell.z) * CELL;
      for (const l of plan.lamps) {
        const lx = l.x + ox, lz = l.z + oz;
        if (l.state !== 'dead' && Math.max(Math.abs(lx), Math.abs(lz)) < HALF + LIGHT_RANGE) lamps.push({ ...l, x: lx, z: lz });
      }
      for (const w of plan.walls) walls.push({ ...w, ax: w.ax + ox, az: w.az + oz, bx: w.bx + ox, bz: w.bz + oz });
    }
    if (depth === 0) return;
    planOf(x, z).cell.open.forEach((o, d) => o && visit(x + DIRS[d][0], z + DIRS[d][1], depth - 1));
  };
  visit(cell.x, cell.z, 2);
  return { lamps, walls };
}

function blocked(walls: Wall[], px: number, pz: number, qx: number, qz: number): boolean {
  for (const w of walls) {
    // Walls are axis-aligned, so only one coordinate has to be crossed.
    if (w.nx !== 0) {
      if ((px - w.ax) * (qx - w.ax) >= 0) continue;
      const z = pz + ((qz - pz) * (w.ax - px)) / (qx - px);
      if (z > Math.min(w.az, w.bz) && z < Math.max(w.az, w.bz)) return true;
    } else {
      if ((pz - w.az) * (qz - w.az) >= 0) continue;
      const x = px + ((qx - px) * (w.az - pz)) / (qz - pz);
      if (x > Math.min(w.ax, w.bx) && x < Math.max(w.ax, w.bx)) return true;
    }
  }
  return false;
}

/** Fills in steady light and the two flicker groups. Pauses regularly so it can be spread over frames. */
function* bake(b: Builder, lamps: Lamp[], walls: Wall[]): Generator<void> {
  const count = b.pos.length / 3;
  for (let i = 0; i < count; i++) {
    if (i % 64 === 63) yield;
    const px = b.probe[i * 3], py = b.probe[i * 3 + 1], pz = b.probe[i * 3 + 2];
    const nx = b.nor[i * 3], ny = b.nor[i * 3 + 1], nz = b.nor[i * 3 + 2];
    const sum = [0, 0, 0];
    for (const l of lamps) {
      const dx = l.x - px, dy = l.y - py, dz = l.z - pz;
      const d2 = dx * dx + dy * dy + dz * dz;
      if (d2 > LIGHT_RANGE * LIGHT_RANGE) continue;
      const d = Math.sqrt(d2) + 1e-4;
      const facing = Math.max(0, (dx * nx + dy * ny + dz * nz) / d) * 0.8 + 0.2;
      const beam = Math.max(0, -(dx * l.nx + dy * l.ny + dz * l.nz) / d) * 0.75 + 0.25;
      const fade = 1 - d / LIGHT_RANGE;
      const e = (2.7 * facing * beam * fade * fade) / (d2 + 0.55);
      if (e < 0.002 || blocked(walls, px, pz, l.x, l.z)) continue;
      sum[l.state === 'flickerA' ? 1 : l.state === 'flickerB' ? 2 : 0] += e;
    }
    b.light.push(...sum);
  }
}

const TILE = 2.4;
const PAINT = 4;
const STEEL: V3 = [0.42, 0.42, 0.4];
const PIPE: V3 = [0.3, 0.3, 0.27];
const DARK: V3 = [0.09, 0.09, 0.09];
const WHITE: V3 = [0.62, 0.62, 0.58];

const flatUV = (scale: number) => (p: V3): [number, number] => [p[0] / scale, p[2] / scale];

function buildWalls(cell: Cell, plan: Plan, out: Record<Surface, Builder>): void {
  for (const w of plan.walls) {
    const len = Math.hypot(w.bx - w.ax, w.bz - w.az);
    const n: V3 = [w.nx, 0, w.nz];
    const t: V3 = [(w.bx - w.ax) / len, 0, (w.bz - w.az) / len];
    // Seen from inside the passage, u runs to the right.
    const right: V3 = [n[2], 0, -n[0]];
    const uv = (p: V3): [number, number] => [dot(p, right) / TILE, p[1] / TILE];
    const top = w.pillar ? CEILING : SLOPE_Y;
    const a: V3 = [w.ax, 0, w.az], b: V3 = [w.bx, 0, w.bz];
    const at = (p: V3, y: number): V3 => [p[0], y, p[2]];
    const cols = Math.max(1, Math.round(len / 0.6));
    // Continue below the floor: only the mirrored view sees it, where ripples peek past the waterline.
    out.wall.patch([at(a, -1.2), at(b, -1.2), at(b, FLOOR), at(a, FLOOR)], n, uv, cols, 1);
    out.wall.patch([at(a, FLOOR), at(b, FLOOR), at(b, top), at(a, top)], n, uv, cols, 5);
    if (w.pillar) continue;

    const ends = wallEnds(plan.walls, w);
    const inset = (d: number): [V3, V3] => [add(add(a, n, d), t, ends.a * d), add(add(b, n, d), t, ends.b * d)];
    const [ia, ib] = inset(SLOPE_IN);
    const sl = Math.hypot(SLOPE_IN, CEILING - SLOPE_Y);
    const sn: V3 = [(n[0] * (CEILING - SLOPE_Y)) / sl, -SLOPE_IN / sl, (n[2] * (CEILING - SLOPE_Y)) / sl];
    out.ceiling.patch([at(a, SLOPE_Y), at(b, SLOPE_Y), at(ib, CEILING), at(ia, CEILING)], sn, (p) => [dot(p, right) / PAINT, p[1] / PAINT], cols, 2);
    // Thin trim where tile meets plaster.
    const [ta, tb] = inset(0.012);
    out.metal.patch([at(ta, SLOPE_Y - 0.05), at(tb, SLOPE_Y - 0.05), at(tb, SLOPE_Y + 0.02), at(ta, SLOPE_Y + 0.02)], n, () => [0, 0], cols, 1, [0.35, 0.34, 0.31]);

    if (cell.kind === 'hall') continue;
    const [ra, rb] = inset(0.1);
    const cuts = cell.kind === 'landing' ? Math.round(len / STEP_DEPTH) : 1;
    const ramp = (p: V3) => {
      if (cell.kind !== 'landing') return FLOOR;
      const k = (Math.abs(cell.open[0] ? p[2] : p[0]) - PASSAGE) / (3 * STEP_DEPTH);
      return LANDING + (FLOOR - LANDING) * Math.min(1, Math.max(0, k));
    };
    for (const h of [0.66, 0.94]) {
      let prev: V3 | null = null;
      for (let i = 0; i <= cuts; i++) {
        const p = add(ra, add(rb, ra, -1), i / cuts);
        p[1] = ramp(p) + h;
        if (prev) out.metal.tube(prev, p, 0.022, STEEL);
        prev = p;
      }
    }
    const start = dot(a, t);
    for (let g = -5.25; g < HALF; g += 1.5) {
      if (g - start < 0.15 || g - start > len - 0.15) continue;
      const p = add(add(a, t, g - start), n, 0.1);
      const y = ramp(p);
      out.metal.tube(at(p, y + 0.58), at(p, y + 0.94), 0.016, STEEL, 5);
      out.metal.tube(at(p, y + 0.6), at(add(p, n, -0.1), y + 0.6), 0.016, STEEL, 5);
    }
  }
}

function buildFloors(cell: Cell, out: Record<Surface, Builder>): void {
  const r = cell.kind === 'hall' ? HALL : PASSAGE;
  const up: V3 = [0, 1, 0], down: V3 = [0, -1, 0];
  const rect = (b: Builder, x0: number, x1: number, z0: number, z1: number, y: number, n: V3, scale: number, grid = 0.65) =>
    b.patch([[x0, y, z0], [x1, y, z0], [x1, y, z1], [x0, y, z1]], n, flatUV(scale),
      Math.max(1, Math.round((x1 - x0) / grid)), Math.max(1, Math.round((z1 - z0) / grid)));

  rect(out.ceiling, -r, r, -r, r, CEILING, down, PAINT);
  rect(out.floor, -r, r, -r, r, cell.kind === 'landing' ? LANDING : FLOOR, up, TILE);
  const g = 0.3;
  const lift = 0.012;
  rect(out.guide, -g, g, -g, g, floorHeight(cell, 0, 0) + lift, up, 0.6);

  cell.open.forEach((open, d) => {
    if (!open) return;
    const [dx, dz] = DIRS[d];
    /** Rectangle across the opening, from distance a to b out from the centre. */
    const across = (half: number, a: number, b: number): [number, number, number, number] =>
      dx ? [Math.min(dx * a, dx * b), Math.max(dx * a, dx * b), -half, half] : [-half, half, Math.min(dz * a, dz * b), Math.max(dz * a, dz * b)];
    rect(out.ceiling, ...across(PASSAGE, r, HALF), CEILING, down, PAINT);
    if (cell.kind === 'landing') {
      for (let i = 0; i < 4; i++) {
        const a = PASSAGE + i * STEP_DEPTH, y = LANDING - STEP_RISE * i;
        const s: V3 = [-dz, 0, dx], o: V3 = [dx * a, 0, dz * a];
        const c = (k: number, h: number): V3 => [o[0] + s[0] * k, h, o[2] + s[2] * k];
        out.floor.patch([c(-PASSAGE, y - STEP_RISE), c(PASSAGE, y - STEP_RISE), c(PASSAGE, y), c(-PASSAGE, y)], [dx, 0, dz],
          (p) => [(p[0] * s[0] + p[2] * s[2]) / TILE, p[1] / TILE], 6, 1);
        // Yellow edge on each step.
        rect(out.guide, ...across(PASSAGE, a - 0.07, a - 0.01), y + 0.004, up, 0.6);
        if (i < 3) rect(out.floor, ...across(PASSAGE, a, a + STEP_DEPTH), y - STEP_RISE, up, TILE);
      }
      const flat = PASSAGE + 3 * STEP_DEPTH;
      rect(out.floor, ...across(PASSAGE, flat, HALF), FLOOR, up, TILE);
      rect(out.guide, ...across(g, g, PASSAGE - 0.3), LANDING + lift, up, 0.6);
      rect(out.guide, ...across(g, flat + 0.3, HALF), FLOOR + lift, up, 0.6);
    } else {
      rect(out.floor, ...across(PASSAGE, r, HALF), FLOOR, up, TILE);
      rect(out.guide, ...across(g, g, HALF), FLOOR + lift, up, 0.6);
    }
    // Half a ceiling beam; the neighbour builds the other half.
    const w = PASSAGE - SLOPE_IN + 0.12;
    out.metal.box([dx * (HALF - 0.1), CEILING - 0.05, dz * (HALF - 0.1)], [-dz * w, 0, dx * w], [0, 0.07, 0], [dx * 0.1, 0, dz * 0.1], WHITE);
  });
}

function buildPipes(seed: number, cell: Cell, out: Record<Surface, Builder>): void {
  const o = 1.15, y = CEILING - 0.09;
  let any = false;
  cell.open.forEach((open, d) => {
    if (!open) return;
    // The same edge must give the same answer from both sides.
    const ex = cell.x + (d === 1 ? 1 : 0), ez = cell.z + (d === 2 ? 1 : 0);
    if (rand(seed, ex, ez, d % 2 ? 41 : 40) > 0.6) return;
    any = true;
    const [dx, dz] = DIRS[d];
    const end: V3 = dx ? [dx * HALF, y, o] : [o, y, dz * HALF];
    out.metal.tube([o, y, o], end, 0.05, PIPE, 7);
    const thin: V3 = dx ? [0, 0.03, 0.13] : [0.13, 0.03, 0];
    out.metal.tube(add([o, y, o], thin), add(end, thin), 0.022, PIPE, 5);
  });
  if (any) out.metal.box([o + 0.04, y, o + 0.04], [0.17, 0, 0], [0, 0.085, 0], [0, 0, 0.17], PIPE);
}

function buildFittings(plan: Plan, out: Record<Surface, Builder>): void {
  for (const l of plan.lamps) {
    const o: V3 = [l.x, l.y, l.z], n: V3 = [l.nx, l.ny, l.nz], t: V3 = [l.tx, 0, l.tz];
    const u = cross(n, t);
    out.metal.box(o, [t[0] * 0.5, 0, t[2] * 0.5], [u[0] * 0.18, u[1] * 0.18, u[2] * 0.18], [n[0] * 0.05, n[1] * 0.05, n[2] * 0.05], WHITE);
    const f = add(o, n, 0.054);
    const power: V3 = l.state === 'on' ? [1, 0, 0] : l.state === 'flickerA' ? [0, 1, 0] : l.state === 'flickerB' ? [0, 0, 1] : [0.012, 0, 0];
    const c = (a: number, b: number): V3 => add(add(f, t, a * 0.46), u, b * 0.145);
    out.lamp.patch([c(-1, -1), c(1, -1), c(1, 1), c(-1, 1)], n, () => [0, 0], 1, 1, power);
    if (l.state === 'dead') continue;
    const g = add(o, n, 0.12), at = out.glow.pos.length / 3;
    for (const [x, y] of [[-1, -1], [1, -1], [1, 1], [-1, 1]]) out.glow.vertex(g, n, x, y, power);
    out.glow.idx.push(at, at + 1, at + 2, at, at + 2, at + 3);
  }
  for (const p of plan.panels) {
    const n: V3 = [p.nx, 0, p.nz], right: V3 = [n[2], 0, -n[0]];
    const w = p.width / 2, h = p.height / 2;
    out.metal.box([p.x + n[0] * 0.03, p.y, p.z + n[2] * 0.03], [right[0] * (w + 0.045), 0, right[2] * (w + 0.045)], [0, h + 0.045, 0], [n[0] * 0.03, 0, n[2] * 0.03], DARK);
    const c = (a: number, b: number): V3 => [p.x + n[0] * 0.065 + right[0] * a * w, p.y + b * h, p.z + n[2] * 0.065 + right[2] * a * w];
    const u0 = (p.image % 4) / 4, v0 = p.image < 4 ? 0.5 : 0;
    out.panel.patch([c(-1, -1), c(1, -1), c(1, 1), c(-1, 1)], n, (q) => {
      const a = ((q[0] - p.x) * right[0] + (q[2] - p.z) * right[2]) / p.width + 0.5, b = (q[1] - p.y) / p.height + 0.5;
      return [u0 + (0.004 + a * 0.992) / 4, v0 + (0.004 + b * 0.992) / 2];
    }, 1, 1, [p.glow, 0, 0]);
  }
}

/** Remembers recent floor plans, because each cell needs its neighbours' lamps. */
export class PlanMap {
  private cache = new Map<string, { cell: Cell; plan: Plan }>();
  constructor(readonly seed: number) {}
  get = (x: number, z: number) => {
    const key = `${x},${z}`;
    let hit = this.cache.get(key);
    if (!hit) {
      if (this.cache.size > 600) this.cache.clear();
      const cell = cellAt(this.seed, x, z);
      hit = { cell, plan: planCell(this.seed, cell) };
      this.cache.set(key, hit);
    }
    return hit;
  };
}

/** Builds a cell in small slices; the generator's return value is the finished geometry. */
export function* buildCell(plans: PlanMap, x: number, z: number): Generator<void, CellGeometry> {
  const { cell, plan } = plans.get(x, z);
  const names: Surface[] = ['wall', 'ceiling', 'floor', 'guide', 'metal', 'panel', 'lamp', 'glow'];
  const out = Object.fromEntries(names.map((n) => [n, new Builder()])) as Record<Surface, Builder>;
  buildWalls(cell, plan, out);
  yield;
  buildFloors(cell, out);
  buildPipes(plans.seed, cell, out);
  yield;
  buildFittings(plan, out);
  yield;
  const { lamps, walls } = surroundings(cell, plans.get);
  const result: CellGeometry = {};
  for (const n of names) {
    const b = out[n];
    if (!b.idx.length) continue;
    if (n === 'lamp' || n === 'glow') b.light = b.pos.map(() => 0);
    else yield* bake(b, lamps, walls);
    result[n] = b.geometry();
    yield;
  }
  return result;
}
