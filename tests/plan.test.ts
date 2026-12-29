import { describe, expect, it } from 'vitest';
import { cellAt, hashSeed } from '../src/layout';
import { CELL, FLOOR, LANDING, floorHeight, planCell } from '../src/plan';
import { Player } from '../src/player';
import { LEVELS } from '../src/quality';
import { visibleCells } from '../src/streaming';

const seed = hashSeed('test');

describe('plan', () => {
  it('joins neighbouring floors at the same height', () => {
    for (let x = -15; x < 15; x++)
      for (let z = -15; z < 15; z++) {
        const c = cellAt(seed, x, z);
        [[0, -6], [6, 0], [0, 6], [-6, 0]].forEach(([lx, lz], d) => {
          if (c.open[d]) expect(floorHeight(c, lx, lz)).toBe(FLOOR);
        });
        if (c.kind === 'landing') expect(floorHeight(c, 0, 0)).toBe(LANDING);
      }
  });

  it('places lamps inside their own cell, and lights ordinary cells', () => {
    let lit = 0, total = 0;
    for (let x = -10; x < 10; x++)
      for (let z = -10; z < 10; z++) {
        const lamps = planCell(seed, cellAt(seed, x, z)).lamps;
        for (const l of lamps) {
          expect(Math.abs(l.x)).toBeLessThan(CELL / 2);
          expect(Math.abs(l.z)).toBeLessThan(CELL / 2);
        }
        total++;
        if (lamps.some((l) => l.state !== 'dead')) lit++;
      }
    expect(lit / total).toBeGreaterThan(0.85);
  });
});

describe('player', () => {
  it('cannot leave the passages, however it bumps around', () => {
    const p = new Player(seed);
    let a = 1;
    const rnd = () => ((a = (a * 16807) % 2147483647) / 2147483647);
    let yaw = 0;
    let far = 0;
    for (let i = 0; i < 20000; i++) {
      if (i % 40 === 0) yaw = rnd() * Math.PI * 2;
      p.move(Math.sin(yaw), Math.cos(yaw), 3.6, 0.05);
      const cx = Math.round(p.x / CELL), cz = Math.round(p.z / CELL);
      const cell = cellAt(seed, cx, cz);
      const lx = Math.abs(p.x - cx * CELL), lz = Math.abs(p.z - cz * CELL);
      const half = cell.kind === 'hall' ? 5.7 : 2.5;
      expect((lx <= half && lz <= half) || lx <= 2.5 || lz <= 2.5).toBe(true);
      if (lx > half) expect(cell.open[p.x > cx * CELL ? 1 : 3]).toBe(true);
      if (lz > half) expect(cell.open[p.z > cz * CELL ? 2 : 0]).toBe(true);
      far = Math.max(far, Math.hypot(p.x, p.z));
    }
    expect(far).toBeGreaterThan(CELL);
  });

  it('slides along a wall instead of sticking', () => {
    const p = new Player(seed);
    for (let i = 0; i < 40; i++) p.move(Math.SQRT1_2, -Math.SQRT1_2, 2, 0.05);
    expect(p.z).toBeLessThan(-2.5);
    expect(p.x).toBeLessThan(2.5);
  });
});

describe('streaming', () => {
  it('keeps a bounded set of cells on a long walk, always including where you stand', () => {
    let cx = 0, cz = 0;
    for (let i = 0; i < 1000; i++) {
      const cells = visibleCells(seed, cx * CELL, cz * CELL, LEVELS[0].far);
      expect(cells.length).toBeLessThan(90);
      expect(cells[0]).toEqual({ x: cx, z: cz });
      const c = cellAt(seed, cx, cz);
      if (c.open[0] && (i % 3 || !c.open[1])) cz--;
      else cx++;
    }
  });
});
