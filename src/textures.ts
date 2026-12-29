/** Every picture in the project is drawn here; nothing is downloaded. */
import * as THREE from 'three';

const hash = (x: number, y: number, s: number) => {
  let h = Math.imul(x, 374761393) ^ Math.imul(y, 668265263) ^ Math.imul(s, 1274126177);
  h = Math.imul(h ^ (h >>> 13), 1103515245);
  return ((h ^ (h >>> 16)) >>> 0) / 4294967296;
};
const mod = (a: number, n: number) => ((a % n) + n) % n;
const smooth = (a: number, b: number, x: number) => {
  const t = Math.min(1, Math.max(0, (x - a) / (b - a)));
  return t * t * (3 - 2 * t);
};

/** Noise that repeats every `period` units, so textures tile without seams. */
function noise(x: number, y: number, period: number, s: number): number {
  const ix = Math.floor(x), iy = Math.floor(y);
  const fx = x - ix, fy = y - iy;
  const ux = fx * fx * (3 - 2 * fx), uy = fy * fy * (3 - 2 * fy);
  const g = (a: number, b: number) => hash(mod(a, period), mod(b, period), s);
  return (g(ix, iy) * (1 - ux) + g(ix + 1, iy) * ux) * (1 - uy) + (g(ix, iy + 1) * (1 - ux) + g(ix + 1, iy + 1) * ux) * uy;
}
function fbm(u: number, v: number, period: number, octaves: number, s: number): number {
  let sum = 0, amp = 0.5, total = 0;
  for (let i = 0; i < octaves; i++) {
    const p = period << i;
    sum += noise(u * p, v * p, p, s + i) * amp;
    total += amp;
    amp *= 0.5;
  }
  return sum / total;
}

interface Pixel { r: number; g: number; b: number; nx: number; ny: number }

function finish(data: Uint8Array, size: number, srgb: boolean): THREE.DataTexture {
  const t = new THREE.DataTexture(data, size, size, THREE.RGBAFormat);
  t.wrapS = t.wrapT = THREE.RepeatWrapping;
  t.magFilter = THREE.LinearFilter;
  t.minFilter = THREE.LinearMipmapLinearFilter;
  t.generateMipmaps = true;
  t.anisotropy = 8;
  if (srgb) t.colorSpace = THREE.SRGBColorSpace;
  t.needsUpdate = true;
  return t;
}

/** Colour (0-1, sRGB) and surface tilt for each point of a repeating square. */
function paint(size: number, at: (u: number, v: number) => Pixel) {
  const color = new Uint8Array(size * size * 4), normal = new Uint8Array(size * size * 4);
  const byte = (x: number) => Math.min(255, Math.max(0, Math.round(x * 255)));
  for (let y = 0; y < size; y++)
    for (let x = 0; x < size; x++) {
      const p = at((x + 0.5) / size, (y + 0.5) / size);
      const i = (y * size + x) * 4;
      color.set([byte(p.r), byte(p.g), byte(p.b), 255], i);
      normal.set([byte(p.nx * 0.5 + 0.5), byte(p.ny * 0.5 + 0.5), 255, 255], i);
    }
  return { map: finish(color, size, true), normal: finish(normal, size, false) };
}

function tiles(size: number, count: number, grout: number, base: number[], groutColor: number[], vary: number, tilt: number, s: number) {
  return paint(size, (u, v) => {
    const tx = Math.floor(u * count), ty = Math.floor(v * count);
    const fx = u * count - tx, fy = v * count - ty;
    const ex = Math.min(fx, 1 - fx), ey = Math.min(fy, 1 - fy);
    const inside = smooth(grout, grout * 1.8, Math.min(ex, ey));
    const tone = 1 + (hash(tx, ty, s) - 0.5) * vary;
    const dirt = 0.9 + 0.2 * fbm(u, v, 8, 4, s + 9);
    const bevel = grout * 3.2;
    const edge = (f: number) => (f < bevel ? -(1 - f / bevel) : f > 1 - bevel ? 1 - (1 - f) / bevel : 0) * 0.55;
    const wave = tilt * 0.5;
    const c = base.map((b, i) => (groutColor[i] * (1 - inside) + b * tone * inside) * dirt);
    return {
      r: c[0], g: c[1], b: c[2],
      nx: edge(fx) + (hash(tx, ty, s + 1) - 0.5) * tilt + (noise(u * 48, v * 48, 48, s + 3) - 0.5) * wave,
      ny: edge(fy) + (hash(tx, ty, s + 2) - 0.5) * tilt + (noise(u * 48, v * 48, 48, s + 4) - 0.5) * wave,
    };
  });
}

function guideStrip() {
  return paint(256, (u, v) => {
    const n = 10;
    const fx = (u * n) % 1 - 0.5, fy = (v * n) % 1 - 0.5;
    const d = Math.hypot(fx, fy);
    const dome = smooth(0.36, 0.24, d);
    const rim = d > 0.2 && d < 0.38 ? 0.9 : 0;
    const seam = smooth(0.004, 0.012, Math.min((u * 2) % 1, 1 - ((u * 2) % 1), (v * 2) % 1, 1 - ((v * 2) % 1)) / 2);
    const k = (0.7 + 0.18 * dome + 0.24 * (fbm(u, v, 6, 4, 77) - 0.5)) * (0.5 + 0.5 * seam);
    return { r: 0.86 * k, g: 0.66 * k, b: 0.17 * k, nx: (fx / (d + 1e-3)) * rim, ny: (fy / (d + 1e-3)) * rim };
  });
}

function plaster() {
  return paint(512, (u, v) => {
    const big = fbm(u, v, 3, 5, 21), fine = fbm(u, v, 40, 3, 22);
    const stain = smooth(0.56, 0.72, fbm(u, v, 4, 5, 23));
    const k = 0.62 + 0.14 * big + 0.06 * (fine - 0.5) - 0.13 * stain;
    return {
      r: k, g: k * (0.985 - 0.03 * stain), b: k * (0.94 - 0.1 * stain),
      nx: (fbm(u + 0.004, v, 40, 3, 22) - fine) * 2.2, ny: (fbm(u, v + 0.004, 40, 3, 22) - fine) * 2.2,
    };
  });
}

function ripples() {
  const h = (u: number, v: number) => fbm(u, v, 5, 3, 31);
  const e = 1 / 256;
  return paint(256, (u, v) => {
    const c = h(u, v);
    return { r: c, g: c, b: c, nx: ((h(u + e, v) - c) / e) * 0.12, ny: ((h(u, v + e) - c) / e) * 0.12 };
  }).normal;
}

function grime() {
  const t = paint(256, (u, v) => {
    const a = fbm(u, v, 4, 5, 51), b = fbm(u, v, 16, 3, 52);
    return { r: a, g: b, b: 0, nx: 0, ny: 0 };
  }).map;
  t.colorSpace = THREE.NoColorSpace;
  return t;
}

/** Posters and signs with made-up lettering: 4 columns by 2 rows. */
function panels(): THREE.CanvasTexture {
  const S = 256;
  const canvas = document.createElement('canvas');
  canvas.width = S * 4;
  canvas.height = S * 2;
  const g = canvas.getContext('2d')!;
  const glyph = (x: number, y: number, s: number, id: number) => {
    // Random strokes between points of a 3 by 3 grid: looks like writing, says nothing.
    g.beginPath();
    for (let i = 0; i < 4; i++) {
      const p = (k: number) => Math.floor(hash(id, i * 2 + k, 61) * 9);
      const a = p(0), b = p(1);
      g.moveTo(x + ((a % 3) * s) / 2, y + (Math.floor(a / 3) * s) / 2);
      g.lineTo(x + ((b % 3) * s) / 2, y + (Math.floor(b / 3) * s) / 2);
    }
    g.stroke();
  };
  const line = (x: number, y: number, s: number, n: number, id: number) => {
    for (let i = 0; i < n; i++) if (hash(id, i, 62) > 0.12) glyph(x + i * s * 1.45, y, s, id * 31 + i);
  };
  const cell = (i: number, draw: () => void) => {
    g.save();
    g.translate((i % 4) * S, Math.floor(i / 4) * S);
    g.beginPath();
    g.rect(0, 0, S, S);
    g.clip();
    draw();
    g.restore();
  };
  const fill = (stops: [number, string][]) => {
    const grad = g.createLinearGradient(0, 0, 0, S);
    stops.forEach(([o, c]) => grad.addColorStop(o, c));
    g.fillStyle = grad;
    g.fillRect(0, 0, S, S);
  };
  g.lineCap = 'round';
  cell(0, () => {
    fill([[0, '#c9c4b4'], [1, '#aaa593']]);
    g.fillStyle = 'rgba(90,75,50,.18)';
    g.fillRect(20, 0, 26, 170);
    g.fillRect(170, 0, 14, 230);
  });
  cell(1, () => {
    fill([[0, '#7f9bab'], [0.55, '#d9c6a6'], [0.56, '#6d8a86'], [1, '#33504f']]);
    g.fillStyle = '#f1e6c8';
    g.beginPath();
    g.arc(170, 112, 20, 0, 7);
    g.fill();
  });
  cell(2, () => {
    fill([[0, '#b9a79a'], [1, '#8e7d78']]);
    for (let i = 5; i > 0; i--) {
      g.fillStyle = i % 2 ? '#70525a' : '#c7b59c';
      g.beginPath();
      g.arc(128, 256, i * 34, 0, 7);
      g.fill();
    }
  });
  cell(3, () => {
    fill([[0, '#23292e'], [1, '#14181b']]);
    g.fillStyle = '#c9b36a';
    g.fillRect(150, 92, 26, 38);
    g.fillStyle = '#14181b';
    g.fillRect(162, 92, 3, 38);
  });
  cell(4, () => {
    fill([[0, '#cfd2c6'], [1, '#b2b6a8']]);
    g.fillStyle = '#7d9a8c';
    g.fillRect(28, 28, 200, 110);
    g.strokeStyle = '#444a45';
    g.lineWidth = 3;
    line(30, 160, 18, 7, 3);
    g.lineWidth = 1.6;
    for (let i = 0; i < 4; i++) line(30, 196 + i * 13, 7, 19, 10 + i);
  });
  for (let k = 0; k < 3; k++)
    cell(5 + k, () => {
      g.fillStyle = '#0a1420';
      g.fillRect(0, 0, S, S);
      for (let r = 0; r < 2; r++)
        for (let c = 0; c < 2; c++) {
          const id = 100 + k * 10 + r * 2 + c;
          if (hash(id, 0, 63) < 0.2) continue;
          g.fillStyle = hash(id, 1, 63) < 0.7 ? '#1c62b8' : '#2b3fae';
          g.fillRect(8 + c * 122, 8 + r * 122, 118, 118);
          g.strokeStyle = '#e8f4ff';
          g.lineWidth = 4;
          line(20 + c * 122, 24 + r * 122, 22, 3, id);
          g.lineWidth = 1.8;
          line(20 + c * 122, 66 + r * 122, 9, 7, id + 40);
          line(20 + c * 122, 86 + r * 122, 9, 6, id + 60);
        }
    });
  const t = new THREE.CanvasTexture(canvas);
  t.colorSpace = THREE.SRGBColorSpace;
  t.anisotropy = 8;
  return t;
}

export function makeTextures() {
  return {
    wall: tiles(1024, 16, 0.02, [0.86, 0.82, 0.74], [0.42, 0.38, 0.32], 0.09, 0.1, 1),
    floor: tiles(512, 12, 0.03, [0.42, 0.45, 0.42], [0.13, 0.14, 0.13], 0.22, 0.08, 5),
    guide: guideStrip(),
    ceiling: plaster(),
    panels: panels(),
    ripples: ripples(),
    grime: grime(),
  };
}
export type Textures = ReturnType<typeof makeTextures>;
