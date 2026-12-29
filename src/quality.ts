export interface Quality { pixels: number; mirror: number; far: number }

/** From best to fastest: screen resolution first, then reflection, then view distance. */
export const LEVELS: readonly Quality[] = [
  { pixels: 2, mirror: 0.6, far: 50 },
  { pixels: 1.5, mirror: 0.5, far: 50 },
  { pixels: 1.1, mirror: 0.5, far: 48 },
  { pixels: 1, mirror: 0.35, far: 44 },
  { pixels: 0.75, mirror: 0.3, far: 38 },
];

/** Watches frame times and says when to drop a level. It never goes back up, to avoid see-sawing. */
export class QualityWatch {
  private frames = 0;
  private time = 0;
  private slow = 0;
  constructor(public level: number, private locked: boolean) {}

  /** Returns true when the level has just changed. */
  frame(seconds: number): boolean {
    // Long gaps are a hidden tab or a one-off hiccup, not steady slowness.
    if (this.locked || seconds > 0.4) return false;
    this.frames++;
    this.time += seconds;
    if (this.time < 1.5) return false;
    const fps = this.frames / this.time;
    this.frames = this.time = 0;
    this.slow = fps < 45 ? this.slow + 1 : 0;
    if (this.slow < 2 || this.level >= LEVELS.length - 1) return false;
    // Phones locked to 30 are left alone at the lower levels, as long as they hold it.
    if (this.level >= 3 && fps >= 29) return false;
    this.slow = 0;
    this.level++;
    return true;
  }
}
