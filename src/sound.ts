/** All sound is made in the browser: lamp hum, drips and wading. */
export class Sound {
  private ctx: AudioContext | null = null;
  private out!: GainNode;
  private echo!: ConvolverNode;
  private noise!: AudioBuffer;
  private nextDrip = 0;
  muted = false;

  /** Must be called from a tap or click. Failing just means silence. */
  start(): void {
    if (this.ctx) {
      void this.ctx.resume().catch(() => {});
      return;
    }
    try {
      const ctx = new AudioContext();
      this.out = ctx.createGain();
      this.out.gain.value = this.muted ? 0 : 0.8;
      this.out.connect(ctx.destination);
      this.noise = ctx.createBuffer(1, ctx.sampleRate * 2, ctx.sampleRate);
      const n = this.noise.getChannelData(0);
      for (let i = 0; i < n.length; i++) n[i] = Math.random() * 2 - 1;

      // A long tiled tunnel: noise fading out over three seconds, muffled as it goes.
      const room = ctx.createBuffer(2, ctx.sampleRate * 3, ctx.sampleRate);
      for (let c = 0; c < 2; c++) {
        const d = room.getChannelData(c);
        let low = 0;
        for (let i = 0; i < d.length; i++) {
          const t = i / d.length;
          low += (Math.random() * 2 - 1 - low) * (0.55 * (1 - t) + 0.06);
          d[i] = low * Math.pow(1 - t, 3.2);
        }
      }
      this.echo = ctx.createConvolver();
      this.echo.buffer = room;
      const wet = ctx.createGain();
      wet.gain.value = 0.7;
      this.echo.connect(wet).connect(this.out);
      this.ctx = ctx;
      this.hum(ctx);
      this.nextDrip = ctx.currentTime + 1.5;
      void ctx.resume().catch(() => {});
    } catch {
      this.ctx = null;
    }
  }

  private hum(ctx: AudioContext): void {
    for (const [f, g] of [[50, 0.05], [100, 0.045], [100.4, 0.03], [200, 0.012], [300, 0.006], [700, 0.0016]]) {
      const o = ctx.createOscillator(), a = ctx.createGain();
      o.type = f === 100 ? 'triangle' : 'sine';
      o.frequency.value = f;
      a.gain.value = g;
      o.connect(a).connect(this.out);
      o.start();
    }
    const air = ctx.createBufferSource(), f = ctx.createBiquadFilter(), a = ctx.createGain();
    air.buffer = this.noise;
    air.loop = true;
    f.type = 'lowpass';
    f.frequency.value = 190;
    a.gain.value = 0.07;
    air.connect(f).connect(a).connect(this.out);
    air.start();
  }

  /** Call every frame; drips happen at random. */
  update(): void {
    const ctx = this.ctx;
    if (!ctx || ctx.state !== 'running' || ctx.currentTime < this.nextDrip) return;
    this.nextDrip = ctx.currentTime + 0.7 + Math.random() * 5;
    const t = ctx.currentTime, o = ctx.createOscillator(), a = ctx.createGain(), p = ctx.createStereoPanner();
    const f = 700 + Math.random() * 900;
    o.frequency.setValueAtTime(f, t);
    o.frequency.exponentialRampToValueAtTime(f * 1.9, t + 0.05);
    const v = 0.03 + Math.random() * 0.09;
    a.gain.setValueAtTime(0, t);
    a.gain.linearRampToValueAtTime(v, t + 0.004);
    a.gain.exponentialRampToValueAtTime(0.0001, t + 0.09);
    p.pan.value = Math.random() * 1.6 - 0.8;
    o.connect(a).connect(p).connect(this.echo);
    o.start(t);
    o.stop(t + 0.12);
  }

  step(wading: boolean, fast: boolean): void {
    const ctx = this.ctx;
    if (!ctx || ctx.state !== 'running') return;
    const t = ctx.currentTime, long = wading ? 0.42 : 0.12;
    const s = ctx.createBufferSource(), f = ctx.createBiquadFilter(), a = ctx.createGain();
    s.buffer = this.noise;
    f.type = 'bandpass';
    f.Q.value = wading ? 0.9 : 0.6;
    const base = (wading ? 420 : 260) * (0.85 + Math.random() * 0.3);
    f.frequency.setValueAtTime(base, t);
    if (wading) {
      f.frequency.linearRampToValueAtTime(base * 2.6, t + 0.12);
      f.frequency.linearRampToValueAtTime(base * 1.3, t + long);
    }
    a.gain.setValueAtTime(0, t);
    a.gain.linearRampToValueAtTime(fast ? 0.34 : 0.22, t + (wading ? 0.06 : 0.008));
    a.gain.exponentialRampToValueAtTime(0.0008, t + long);
    s.connect(f).connect(a);
    a.connect(this.out);
    a.connect(this.echo);
    s.start(t, Math.random() * 1.4, long + 0.05);
  }

  setMuted(m: boolean): void {
    this.muted = m;
    if (this.ctx) this.out.gain.setTargetAtTime(m ? 0 : 0.8, this.ctx.currentTime, 0.05);
  }

  pause(): void {
    void this.ctx?.suspend().catch(() => {});
  }
}
