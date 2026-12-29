/** Keyboard, mouse and touch, turned into "walk this way" and "look this way". */
export class Input {
  yaw = 0;
  pitch = -0.06;
  /** Forward and sideways, each -1 to 1. */
  forward = 0;
  side = 0;
  fast = false;
  active = false;
  /** Set by the on-screen Run button. */
  running = false;
  /** Called when the mouse is released with Esc. */
  onRelease: () => void = () => {};

  private keys = new Set<string>();
  private stick: { id: number; x: number; y: number } | null = null;
  private look: { id: number; x: number; y: number } | null = null;

  /** The two pads are pictures of what the thumbs are doing; touches land on `el`. */
  constructor(private el: HTMLElement, private stickPad: HTMLElement, private lookPad: HTMLElement) {
    addEventListener('keydown', (e) => {
      if (!this.active) return;
      this.keys.add(e.code);
      if (e.code.startsWith('Arrow') || e.code === 'Space') e.preventDefault();
    });
    addEventListener('keyup', (e) => this.keys.delete(e.code));
    addEventListener('blur', () => this.reset());
    document.addEventListener('pointerlockchange', () => {
      if (document.pointerLockElement !== el && this.active) {
        this.reset();
        this.onRelease();
      }
    });
    document.addEventListener('mousemove', (e) => {
      if (document.pointerLockElement === el && this.active) this.turn(e.movementX, e.movementY, 0.0021);
    });
    el.addEventListener('pointerdown', (e) => this.down(e));
    el.addEventListener('pointermove', (e) => this.drag(e));
    for (const t of ['pointerup', 'pointercancel'] as const) el.addEventListener(t, (e) => this.up(e));
    el.addEventListener('contextmenu', (e) => e.preventDefault());
  }

  /** Asks for the mouse. If the browser says no, dragging still works. */
  capture(): void {
    try {
      const p = this.el.requestPointerLock?.() as Promise<void> | undefined;
      p?.catch?.(() => {});
    } catch { /* dragging still works */ }
  }

  reset(): void {
    this.keys.clear();
    this.stick = this.look = null;
    this.rest(this.stickPad);
    this.rest(this.lookPad);
  }

  /** Moves a pad under a thumb. */
  private hold(pad: HTMLElement, e: PointerEvent): void {
    pad.classList.add('held');
    pad.style.left = `${e.clientX}px`;
    pad.style.top = `${e.clientY}px`;
    this.nudge(pad, 0, 0);
  }

  /** Sends a pad back to its usual corner. */
  private rest(pad: HTMLElement): void {
    pad.classList.remove('held');
    pad.style.left = pad.style.top = '';
    this.nudge(pad, 0, 0);
  }

  private nudge(pad: HTMLElement, x: number, y: number): void {
    pad.querySelector('i')!.style.transform = `translate(${x}px, ${y}px)`;
  }

  private turn(dx: number, dy: number, k: number): void {
    this.yaw -= dx * k;
    this.pitch = Math.min(1.35, Math.max(-1.35, this.pitch - dy * k));
  }

  private down(e: PointerEvent): void {
    if (!this.active || document.pointerLockElement === this.el) return;
    try { this.el.setPointerCapture(e.pointerId); } catch { /* pointer already gone */ }
    const p = { id: e.pointerId, x: e.clientX, y: e.clientY };
    if (e.pointerType !== 'mouse' && e.clientX < innerWidth / 2 && !this.stick) {
      this.stick = p;
      this.hold(this.stickPad, e);
      this.moveKnob(0, 0);
    } else if (!this.look) {
      this.look = p;
      this.lookFrom = { x: e.clientX, y: e.clientY };
      if (e.pointerType !== 'mouse') this.hold(this.lookPad, e);
    }
  }

  private lookFrom = { x: 0, y: 0 };
  private stickX = 0;
  private stickY = 0;
  private moveKnob(x: number, y: number): void {
    this.stickX = x;
    this.stickY = y;
    this.nudge(this.stickPad, x * 46, y * 46);
  }

  private drag(e: PointerEvent): void {
    if (this.stick?.id === e.pointerId) {
      let x = (e.clientX - this.stick.x) / 52, y = (e.clientY - this.stick.y) / 52;
      const l = Math.hypot(x, y);
      if (l > 1) { x /= l; y /= l; }
      this.moveKnob(x, y);
    } else if (this.look?.id === e.pointerId) {
      this.turn(e.clientX - this.look.x, e.clientY - this.look.y, e.pointerType === 'mouse' ? 0.004 : 0.0055);
      this.look.x = e.clientX;
      this.look.y = e.clientY;
      const x = e.clientX - this.lookFrom.x, y = e.clientY - this.lookFrom.y, far = Math.max(1, Math.hypot(x, y) / 46);
      this.nudge(this.lookPad, x / far, y / far);
    }
  }

  private up(e: PointerEvent): void {
    if (this.stick?.id === e.pointerId) {
      this.stick = null;
      this.rest(this.stickPad);
    }
    if (this.look?.id === e.pointerId) {
      this.look = null;
      this.rest(this.lookPad);
    }
  }

  /** Reads the current state; call once per frame. */
  poll(): void {
    const k = (...codes: string[]) => (codes.some((c) => this.keys.has(c)) ? 1 : 0);
    let f = k('KeyW', 'ArrowUp') - k('KeyS', 'ArrowDown');
    let s = k('KeyD', 'ArrowRight') - k('KeyA', 'ArrowLeft');
    this.fast = this.running || !!k('ShiftLeft', 'ShiftRight');
    if (this.stick) {
      const l = Math.hypot(this.stickX, this.stickY);
      if (l > 0.12) {
        f -= this.stickY;
        s += this.stickX;
      }
    }
    const l = Math.hypot(f, s);
    this.forward = l > 1 ? f / l : f;
    this.side = l > 1 ? s / l : s;
    if (!this.active) this.forward = this.side = 0;
  }
}
