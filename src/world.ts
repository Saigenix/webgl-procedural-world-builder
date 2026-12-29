import * as THREE from 'three';
import { type CellGeometry, PlanMap, type Surface, buildCell } from './mesh';
import { SPEC_LAMPS, type Uniforms, WATER_SHADER, makeMaterials } from './materials';
import { CELL, type Lamp } from './plan';
import { visibleCells } from './streaming';
import type { Textures } from './textures';
import { Reflector } from 'three/examples/jsm/objects/Reflector.js';

/** Things under the water are skipped when drawing the reflection. */
export const UNDERWATER_LAYER = 1;

interface LiveCell { group: THREE.Group; lamps: Lamp[]; x: number; z: number }

/** The cells that exist right now. */
export class World {
  readonly live = new Map<string, LiveCell>();
  private plans: PlanMap;
  private materials: Record<Surface, THREE.ShaderMaterial>;
  private job: { key: string; x: number; z: number; run: Generator<void, CellGeometry> } | null = null;
  private wanted: { x: number; z: number }[] = [];
  private last = '';

  constructor(private scene: THREE.Scene, seed: number, private uniforms: Uniforms, tex: Textures) {
    this.plans = new PlanMap(seed);
    this.materials = makeMaterials(uniforms, tex);
  }

  /** Builds and removes cells around a point, spending at most about `budget` milliseconds. */
  update(px: number, pz: number, budget: number): void {
    const reach = this.uniforms.uFar.value;
    // Walking two metres can bring another cell into range.
    const here = `${Math.round(px / 2)},${Math.round(pz / 2)},${reach}`;
    if (here !== this.last) {
      this.last = here;
      this.wanted = visibleCells(this.plans.seed, px, pz, reach);
      const keep = new Set(visibleCells(this.plans.seed, px, pz, reach + 6).map((c) => `${c.x},${c.z}`));
      for (const [key, cell] of this.live) if (!keep.has(key)) this.remove(key, cell);
    }
    const end = performance.now() + budget;
    do {
      if (!this.job) {
        const next = this.wanted.find((c) => !this.live.has(`${c.x},${c.z}`));
        if (!next) return;
        this.job = { ...next, key: `${next.x},${next.z}`, run: buildCell(this.plans, next.x, next.z) };
      }
      const step = this.job.run.next();
      if (step.done) {
        this.place(this.job.key, this.job.x, this.job.z, step.value);
        this.job = null;
      }
    } while (performance.now() < end);
  }

  private place(key: string, x: number, z: number, geometry: CellGeometry): void {
    const group = new THREE.Group();
    group.position.set(x * CELL, 0, z * CELL);
    for (const [name, g] of Object.entries(geometry) as [Surface, THREE.BufferGeometry][]) {
      const mesh = new THREE.Mesh(g, this.materials[name]);
      if (name === 'floor' || name === 'guide') mesh.layers.set(UNDERWATER_LAYER);
      if (name === 'glow') {
        g.boundingSphere!.radius += 1.5;
        mesh.renderOrder = 2;
      }
      group.add(mesh);
    }
    group.updateMatrixWorld(true);
    this.scene.add(group);
    this.live.set(key, { group, lamps: this.plans.get(x, z).plan.lamps, x, z });
  }

  private remove(key: string, cell: LiveCell): void {
    this.scene.remove(cell.group);
    for (const m of cell.group.children) (m as THREE.Mesh).geometry.dispose();
    this.live.delete(key);
  }

  /** Passes the lamps nearest to a point on to the shaders, fading out the furthest so none pop. */
  updateLamps(px: number, pz: number): void {
    const near: { d: number; x: number; y: number; z: number; w: number }[] = [];
    const flicker = this.uniforms.uFlicker.value;
    for (const c of this.live.values()) {
      if (Math.abs(c.x * CELL - px) > CELL * 1.5 || Math.abs(c.z * CELL - pz) > CELL * 1.5) continue;
      for (const l of c.lamps) {
        if (l.state === 'dead') continue;
        const x = l.x + c.x * CELL, z = l.z + c.z * CELL;
        near.push({ d: Math.hypot(x - px, z - pz), x, y: l.y, z, w: l.state === 'flickerA' ? flicker.x : l.state === 'flickerB' ? flicker.y : 1 });
      }
    }
    near.sort((a, b) => a.d - b.d);
    const edge = near[SPEC_LAMPS]?.d ?? 12;
    this.uniforms.uLamps.value.forEach((v, i) => {
      const l = near[i];
      if (l) v.set(l.x, l.y, l.z, l.w * Math.min(1, (edge - l.d) / 1.5));
      else v.set(0, -50, 0, 0);
    });
  }
}

export function makeWater(scene: THREE.Scene, uniforms: Uniforms, camera: THREE.PerspectiveCamera): Reflector {
  const water = new Reflector(new THREE.PlaneGeometry(140, 140), { shader: WATER_SHADER, multisample: 0, clipBias: 0.002 });
  water.rotation.x = -Math.PI / 2;
  water.renderOrder = 1;
  water.frustumCulled = false;
  const m = water.material as THREE.ShaderMaterial;
  Object.assign(m.uniforms, uniforms);
  m.transparent = true;
  m.depthWrite = false;
  m.blending = THREE.CustomBlending;
  m.blendSrc = THREE.OneFactor;
  m.blendDst = THREE.OneMinusSrcAlphaFactor;
  const mirror = water.getReflectionCamera(camera) as THREE.PerspectiveCamera;
  mirror.layers.set(0);
  // Reflector cuts the mirrored view off exactly at the water, and ripples then show slivers of
  // empty background along the walls. Nothing under the water can get in the way here, so undo the cut.
  scene.onBeforeRender = (_r, _s, cam) => {
    if (cam === mirror) mirror.projectionMatrix.copy(camera.projectionMatrix);
  };
  return water;
}

/** Fills everything beyond the haze with the haze's own colour, treated exactly like the surfaces. */
export function makeBackdrop(uniforms: Uniforms): THREE.Mesh {
  const mesh = new THREE.Mesh(
    new THREE.BoxGeometry(90, 90, 90),
    new THREE.ShaderMaterial({
      side: THREE.BackSide,
      depthWrite: false,
      uniforms: { uFogColor: uniforms.uFogColor },
      vertexShader: 'void main() { gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }',
      fragmentShader: `uniform vec3 uFogColor;
        void main() {
          gl_FragColor = vec4(uFogColor, 1.0);
          #include <tonemapping_fragment>
          #include <colorspace_fragment>
        }`,
    }),
  );
  mesh.renderOrder = -1;
  mesh.frustumCulled = false;
  return mesh;
}
