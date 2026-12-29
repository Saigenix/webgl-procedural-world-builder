import { expect, it } from 'vitest';
import { LEVELS, QualityWatch } from '../src/quality';

const run = (q: QualityWatch, fps: number, seconds: number) => {
  for (let i = 0; i < fps * seconds; i++) q.frame(1 / fps);
};

it('drops quality when slow, stops at the lowest, and leaves smooth or locked devices alone', () => {
  const smooth = new QualityWatch(0, false);
  run(smooth, 60, 30);
  expect(smooth.level).toBe(0);
  const slow = new QualityWatch(0, false);
  run(slow, 15, 60);
  expect(slow.level).toBe(LEVELS.length - 1);
  const locked = new QualityWatch(0, true);
  run(locked, 15, 60);
  expect(locked.level).toBe(0);
});
