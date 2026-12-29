import * as THREE from 'three';
import { Input } from './input';
import { hashSeed } from './layout';
import { makeUniforms, tintAt } from './materials';
import { Player } from './player';
import { LEVELS, QualityWatch } from './quality';
import { Sound } from './sound';
import { makeTextures } from './textures';
import { UNDERWATER_LAYER, World, makeBackdrop, makeWater } from './world';

const $ = <T extends HTMLElement>(id: string) => document.getElementById(id) as T;
const canvas = $<HTMLCanvasElement>('view'), enter = $<HTMLButtonElement>('enter'), mute = $<HTMLButtonElement>('mute');
const message = $('message'), help = $('help');
const touch = matchMedia('(pointer: coarse)').matches;
const calm = matchMedia('(prefers-reduced-motion: reduce)');

const params = new URLSearchParams(location.search);
let seedText = params.get('seed');
if (!seedText) {
  seedText = Math.random().toString(36).slice(2, 8);
  params.set('seed', seedText);
  try { history.replaceState(null, '', `?${params}`); } catch {}
}

function stop(text: string, detail: string): void {
  message.textContent = text;
  help.textContent = detail;
  enter.hidden = false;
}

function makeRenderer(): THREE.WebGLRenderer | null {
  try {
    return new THREE.WebGLRenderer({ canvas, antialias: true, powerPreference: 'high-performance' });
  } catch {
    return null;
  }
}

const renderer = makeRenderer();
if (renderer) run(renderer, hashSeed(seedText));
else {
  mute.hidden = true;
  stop('This needs WebGL 2', 'Your browser or device has it turned off or does not support it. Try a recent version of Chrome, Firefox, Safari or Edge.');
}

function run(renderer: THREE.WebGLRenderer, seed: number): void {
  renderer.toneMapping = THREE.ACESFilmicToneMapping;
  renderer.toneMappingExposure = 1.15;

  const scene = new THREE.Scene();
  const camera = new THREE.PerspectiveCamera(66, 1, 0.05, 100);
  camera.rotation.order = 'YXZ';
  camera.layers.enable(UNDERWATER_LAYER);

  const tex = makeTextures();
  const uniforms = makeUniforms(tex);
  uniforms.uTintPhase.value.set(1.2 + (seed % 97) / 140, 1.2 + (seed % 89) / 130);
  const world = new World(scene, seed, uniforms, tex);
  const water = makeWater(scene, uniforms, camera);
  const backdrop = makeBackdrop(uniforms);
  scene.add(water, backdrop);

  const player = new Player(seed);
  const input = new Input(canvas, $('stick'), $('look'));
  const sound = new Sound();

  const asked = params.get('quality');
  const fixed = asked !== null && /^\d$/.test(asked);
  const quality = new QualityWatch(fixed ? Math.min(+asked, LEVELS.length - 1) : touch ? 1 : 0, fixed);

  const resize = () => {
    const q = LEVELS[quality.level];
    const w = canvas.clientWidth || innerWidth, h = canvas.clientHeight || innerHeight, ratio = Math.min(devicePixelRatio, q.pixels);
    renderer.setPixelRatio(ratio);
    renderer.setSize(w, h, false);
    water.getRenderTarget().setSize(Math.max(1, Math.round(w * ratio * q.mirror)), Math.max(1, Math.round(h * ratio * q.mirror)));
    uniforms.uFar.value = q.far;
    camera.aspect = w / h;
    camera.fov = w < h ? 76 : w > h * 1.9 ? 57 : 64;
    camera.updateProjectionMatrix();
  };
  new ResizeObserver(resize).observe(canvas);
  resize();
  makeGrain();

  const start = () => {
    if (lost) return location.reload();
    enter.hidden = true;
    input.active = true;
    sound.start();
    if (touch) {
      $('controls').hidden = false;
      void goSideways();
    } else input.capture();
  };
  const pause = () => {
    input.active = false;
    input.reset();
    $('controls').hidden = true;
    sound.pause();
    stop('Paused', touch ? 'Tap to carry on' : 'Click to carry on');
  };
  let lost = false;
  enter.addEventListener('click', start);
  input.onRelease = pause;
  $('pause').addEventListener('click', pause);
  const runButton = $('run');
  runButton.addEventListener('click', () => {
    input.running = !input.running;
    runButton.setAttribute('aria-pressed', String(input.running));
  });
  document.addEventListener('visibilitychange', () => {
    if (document.hidden && input.active) pause();
  });
  mute.addEventListener('click', () => {
    sound.setMuted(!sound.muted);
    mute.textContent = sound.muted ? 'Sound off' : 'Sound on';
    mute.setAttribute('aria-pressed', String(sound.muted));
  });
  addEventListener('keydown', (e) => {
    if (e.code === 'KeyM' && !e.repeat) mute.click();
  });
  canvas.addEventListener('webglcontextlost', (e) => {
    e.preventDefault();
    lost = true;
    input.active = false;
    sound.pause();
    document.exitPointerLock?.();
    stop('The picture was lost', 'Your device ran low on graphics memory. Tap to reload the same place.');
  });
  const sideways = matchMedia('(orientation: landscape)');
  const showHelp = () => {
    if (enter.hidden || lost) return;
    help.textContent = !touch
      ? 'Mouse to look, WASD or arrows to walk, Shift to run, M for sound'
      : sideways.matches ? 'Left thumb walks, right thumb looks around' : 'Best with your phone turned sideways';
  };
  sideways.addEventListener('change', showHelp);
  showHelp();
  message.textContent = touch ? 'Tap to enter' : 'Click to enter';

  world.update(0, 0, 1500);

  let last = performance.now(), time = 0, stepAt = 0.5, ring = 0, speed = 0;

  const frame = (now: number) => {
    if (lost) return;
    requestAnimationFrame(frame);
    const real = (now - last) / 1000;
    last = now;
    const dt = Math.min(0.1, Math.max(0, real));
    time += dt;
    if (quality.frame(real)) resize();

    input.poll();
    const moving = Math.hypot(input.forward, input.side);
    const wading = player.floor < -0.05;
    const goal = (input.fast ? 4.4 : 2.6) * (wading ? 1 : 1.1);
    speed += ((moving > 0 ? goal : 0) - speed) * (1 - Math.exp(-dt * 7));
    const s = Math.sin(input.yaw), c = Math.cos(input.yaw);
    if (moving > 0) player.move(input.side * c - input.forward * s, -input.side * s - input.forward * c, speed, dt);
    else player.move(0, 0, 0, dt);

    if (player.walked > stepAt) {
      stepAt = player.walked + (input.fast ? 1.15 : 0.85);
      sound.step(wading, input.fast);
      if (wading) {
        uniforms.uRings.value[ring].set(player.x, player.z, time, input.fast ? 1.1 : 0.7);
        ring = (ring + 1) % uniforms.uRings.value.length;
      }
    }

    const bob = calm.matches ? 0 : Math.sin(player.walked * 3.7) * 0.022;
    camera.position.set(player.x, player.floor + 1.62 + bob, player.z);
    camera.rotation.set(input.pitch, input.yaw, calm.matches ? 0 : Math.sin(time * 0.37) * 0.0025);
    camera.updateMatrixWorld();

    uniforms.uTime.value = time;
    uniforms.uFlicker.value.set(calm.matches ? 1 : flicker(time, 0), calm.matches ? 1 : flicker(time, 40));
    const tint = tintAt(player.x, player.z, uniforms.uTintPhase.value);
    uniforms.uFogColor.value.setRGB(tint[0] * 0.3, tint[1] * 0.3, tint[2] * 0.3);
    backdrop.position.copy(camera.position);
    water.position.set(player.x, 0, player.z);

    world.update(player.x, player.z, 4);
    world.updateLamps(player.x - s * 3, player.z - c * 3);
    sound.update();
    renderer.render(scene, camera);
  };
  requestAnimationFrame(frame);

  if (params.has('debug')) Object.assign(window, { debug: { player, input, world, renderer, quality, uniforms } });
}

async function goSideways(): Promise<void> {
  try {
    await document.documentElement.requestFullscreen?.({ navigationUI: 'hide' });
    await (screen.orientation as ScreenOrientation & { lock?: (o: string) => Promise<void> }).lock?.('landscape');
  } catch {}
}

function flicker(t: number, offset: number): number {
  const slot = Math.floor(t * 2 + offset);
  const r = Math.abs(Math.sin(slot * 91.7) * 4375.5) % 1;
  if (r > 0.3) return 1;
  const p = (t * 2 + offset) % 1;
  return 1 - Math.sin(p * Math.PI) ** 2 * (0.4 + r * 1.9);
}

function makeGrain(): void {
  const c = document.createElement('canvas');
  c.width = c.height = 128;
  const g = c.getContext('2d')!;
  const d = g.createImageData(128, 128);
  for (let i = 0; i < d.data.length; i += 4) {
    d.data[i] = d.data[i + 1] = d.data[i + 2] = Math.random() * 255;
    d.data[i + 3] = 255;
  }
  g.putImageData(d, 0, 0);
  $('film').style.backgroundImage = `url(${c.toDataURL()})`;
}
