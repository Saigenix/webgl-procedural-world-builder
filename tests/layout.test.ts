import { describe, expect, it } from 'vitest';
import { DIRS, cellAt, hashSeed, isOpen, opposite } from '../src/layout';

const seeds = ['a', 'pool', '12345', 'zz-top', 'q9'].map(hashSeed);

describe('layout', () => {
  it('gives the same cell for the same seed and place', () => {
    for (const s of seeds) expect(cellAt(s, 7, -3)).toEqual(cellAt(s, 7, -3));
  });

  it('gives different worlds for different seeds', () => {
    const sig = (s: number) => {
      let out = '';
      for (let x = 5; x < 15; x++) for (let z = 5; z < 15; z++) out += cellAt(s, x, z).kind[0];
      return out;
    };
    expect(new Set(seeds.map(sig)).size).toBe(seeds.length);
  });

  it('agrees about every opening from both sides', () => {
    for (const s of seeds)
      for (let x = -20; x < 20; x++)
        for (let z = -20; z < 20; z++)
          for (let d = 0; d < 4; d++)
            expect(isOpen(s, x, z, d)).toBe(isOpen(s, x + DIRS[d][0], z + DIRS[d][1], opposite(d)));
  });

  it('never seals an area: every cell opens north or east', () => {
    for (const s of seeds)
      for (let x = -40; x < 40; x++)
        for (let z = -40; z < 40; z++) expect(isOpen(s, x, z, 0) || isOpen(s, x, z, 1)).toBe(true);
  });

  it('can reach the cells around the start', () => {
    for (const s of seeds) {
      const R = 60;
      const seen = new Set(['0,0']);
      const queue = [[0, 0]];
      while (queue.length) {
        const [x, z] = queue.pop()!;
        for (let d = 0; d < 4; d++) {
          if (!isOpen(s, x, z, d)) continue;
          const nx = x + DIRS[d][0], nz = z + DIRS[d][1], k = `${nx},${nz}`;
          if (Math.abs(nx) > R || Math.abs(nz) > R || seen.has(k)) continue;
          seen.add(k);
          queue.push([nx, nz]);
        }
      }
      for (let x = -8; x <= 8; x++) for (let z = -8; z <= 8; z++) expect(seen.has(`${x},${z}`)).toBe(true);
    }
  });

  it('offers a choice of ways soon, at the start and everywhere else', () => {
    for (const s of seeds) {
      expect(cellAt(s, 0, -1).open).toEqual([true, true, true, true]);
      // Average run of cells walked before reaching one with three or more openings.
      let total = 0, walks = 0;
      for (let x = -20; x < 20; x++)
        for (let z = -20; z < 20; z++) {
          const from = cellAt(s, x, z);
          if (from.open.filter(Boolean).length < 3) continue;
          for (let d = 0; d < 4; d++) {
            if (!from.open[d]) continue;
            let cx = x, cz = z, dir = d, steps = 0;
            for (;;) {
              cx += DIRS[dir][0];
              cz += DIRS[dir][1];
              steps++;
              const open = cellAt(s, cx, cz).open;
              if (open.filter(Boolean).length !== 2) break;
              dir = [0, 1, 2, 3].find((k) => open[k] && k !== opposite(dir))!;
            }
            total += steps;
            walks++;
          }
        }
      expect(total / walks).toBeLessThan(1.6);
    }
  });

  it('starts in a straight passage and contains every kind of part', () => {
    const kinds = new Set<string>();
    for (const s of seeds) {
      expect(cellAt(s, 0, 0).kind).toBe('straight');
      for (let x = -30; x < 30; x++) for (let z = -30; z < 30; z++) kinds.add(cellAt(s, x, z).kind);
    }
    expect([...kinds].sort()).toEqual(['corner', 'cross', 'dead', 'hall', 'landing', 'straight', 'tee']);
  });
});
