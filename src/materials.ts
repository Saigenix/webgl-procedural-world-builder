import * as THREE from 'three';
import type { Surface } from './mesh';
import type { Textures } from './textures';

export const SPEC_LAMPS = 8;

/** Values every surface shares; changing one here changes it everywhere. */
export function makeUniforms(tex: Textures) {
  return {
    uTime: { value: 0 },
    /** Brightness of the two groups of flickering lamps. */
    uFlicker: { value: new THREE.Vector2(1, 1) },
    uFogColor: { value: new THREE.Color() },
    uFar: { value: 58 },
    uTintPhase: { value: new THREE.Vector2(0, 0) },
    /** Nearest lamps, for highlights on glossy tiles: position and strength. */
    uLamps: { value: Array.from({ length: SPEC_LAMPS }, () => new THREE.Vector4()) },
    /** Rings on the water from footsteps: x, z, start time, strength. */
    uRings: { value: Array.from({ length: 5 }, () => new THREE.Vector4(0, 0, -100, 0)) },
    uRipples: { value: tex.ripples },
    uGrime: { value: tex.grime },
  };
}
export type Uniforms = ReturnType<typeof makeUniforms>;

const PINK = [1.0, 0.66, 0.92], NEUTRAL = [1.0, 0.95, 0.84], GREEN = [0.68, 1.0, 0.8];
const TINT_X = 0.034, TINT_Z = 0.029;

/** Colour of the light at a place: drifts between pink, neutral and green. Matches tintAt in the shader. */
export function tintAt(x: number, z: number, phase: THREE.Vector2): [number, number, number] {
  const t = (Math.sin(x * TINT_X + phase.x) + Math.sin(z * TINT_Z + phase.y)) * 0.5;
  const s = Math.min(1, Math.abs(t) * 1.5);
  const k = s * s * (3 - 2 * s), to = t > 0 ? PINK : GREEN;
  return [0, 1, 2].map((i) => NEUTRAL[i] + (to[i] - NEUTRAL[i]) * k) as [number, number, number];
}

const vec = (c: number[]) => `vec3(${c.map((v) => v.toFixed(3)).join(', ')})`;

const COMMON = /* glsl */ `
  uniform float uTime;
  uniform vec2 uFlicker;
  uniform vec3 uFogColor;
  uniform float uFar;
  uniform vec2 uTintPhase;
  uniform sampler2D uRipples;

  vec3 tintAt(vec2 p) {
    float t = (sin(p.x * ${TINT_X} + uTintPhase.x) + sin(p.y * ${TINT_Z} + uTintPhase.y)) * 0.5;
    return mix(${vec(NEUTRAL)}, t > 0.0 ? ${vec(PINK)} : ${vec(GREEN)}, smoothstep(0.0, 1.0, abs(t) * 1.5));
  }
  float hazeAt(float d) {
    return max(1.0 - exp(-d * 0.016), smoothstep(uFar * 0.5, uFar * 0.94, d));
  }
  vec2 rippleAt(vec2 p) {
    vec2 a = texture2D(uRipples, p * 0.31 + uTime * vec2(0.021, 0.013)).xy;
    vec2 b = texture2D(uRipples, p.yx * 0.53 + uTime * vec2(-0.017, 0.027)).xy;
    return (a + b - 1.0);
  }
`;

const VERTEX = /* glsl */ `
  attribute vec3 light;
  attribute vec3 color;
  varying vec3 vWorld;
  varying vec3 vNormal;
  varying vec2 vUv;
  varying vec3 vLight;
  varying vec3 vColor;
  varying float vDist;
  void main() {
    vec4 world = modelMatrix * vec4(position, 1.0);
    vec4 view = modelViewMatrix * vec4(position, 1.0);
    vWorld = world.xyz;
    vNormal = normal;
    vUv = uv;
    vLight = light;
    vColor = color;
    vDist = length(view.xyz);
    gl_Position = projectionMatrix * view;
  }
`;

const FRAGMENT = /* glsl */ `
  ${COMMON}
  uniform vec4 uLamps[${SPEC_LAMPS}];
  uniform sampler2D uGrime;
  uniform sampler2D uMap;
  uniform sampler2D uNormal;
  varying vec3 vWorld;
  varying vec3 vNormal;
  varying vec2 vUv;
  varying vec3 vLight;
  varying vec3 vColor;
  varying float vDist;

  void main() {
    vec3 N = normalize(vNormal);
    vec3 tint = tintAt(vWorld.xz);
    float lit = vLight.x + dot(vLight.yz, uFlicker);
    vec2 uv = vUv;
    vec3 base = vColor;
    vec3 emit = vec3(0.0);
    float gloss = 0.0;
    float sharp = 90.0;

    #if defined(FLOOR) || defined(GUIDE)
      // Water bends the view of whatever lies under it.
      float under = step(vWorld.y, 0.0) * step(0.5, N.y);
      vec2 bend = rippleAt(vWorld.xz) * under;
      uv += bend * 0.026;
    #endif

    #if defined(WALL) || defined(FLOOR) || defined(GUIDE) || defined(CEILING)
      base = texture2D(uMap, uv).rgb;
      vec2 tilt = texture2D(uNormal, uv).xy * 2.0 - 1.0;
      vec3 T = abs(N.y) > 0.5 ? vec3(1.0, 0.0, 0.0) : normalize(cross(vec3(0.0, 1.0, 0.0), N));
      vec3 B = abs(N.y) > 0.5 ? vec3(0.0, 0.0, 1.0) : vec3(0.0, 1.0, 0.0);
      vec2 grime = texture2D(uGrime, abs(N.y) > 0.5 ? vWorld.xz * 0.083 : vec2((vWorld.x + vWorld.z) * 0.083, vWorld.y * 0.11)).xy;
    #endif

    #ifdef WALL
      lit *= 1.0 + tilt.y * 0.5;
      vec2 cell = floor(uv * 16.0);
      vec2 place = floor((vWorld.xz + 6.0) / 12.0);
      float r = fract(sin(dot(cell, vec2(12.99, 78.23)) + dot(mod(place, 97.0), vec2(3.17, 7.31)) + dot(N.xz, vec2(1.7, 2.9))) * 43758.5);
      float missing = step(r, 0.0016);
      base = mix(base, vec3(0.13, 0.115, 0.095), missing);
      base *= mix(0.72, 1.06, smoothstep(0.3, 0.6, grime.x));
      // A dark, wet band just above the water.
      float wet = 1.0 - smoothstep(0.02, 0.14 + grime.y * 0.42, vWorld.y);
      base *= mix(vec3(1.0), vec3(0.5, 0.47, 0.38), wet * 0.85);
      gloss = 0.55 * (1.0 - missing);
      N = normalize(N + (T * tilt.x + B * tilt.y) * 0.45);
      lit += lit * max(0.0, rippleAt(vWorld.xz * 1.4 + vWorld.y).x) * exp(-max(vWorld.y, 0.0) * 1.6) * 0.8;
    #endif
    #ifdef CEILING
      lit *= 1.55 + (tilt.x + tilt.y) * 0.4;
      base *= mix(0.8, 1.05, smoothstep(0.3, 0.62, grime.x));
    #endif
    #if defined(FLOOR) || defined(GUIDE)
      base *= mix(0.6, 1.1, smoothstep(0.3, 0.62, grime.x));
      lit *= 1.0 + dot(tilt, vec2(0.25, 0.3)) + under * (bend.x + bend.y) * 0.9;
      gloss = 0.4 * (1.0 - under);
      N = normalize(N + (T * tilt.x + B * tilt.y) * 0.3);
    #endif
    #ifdef METAL
      gloss = 0.5;
      sharp = 28.0;
    #endif
    #ifdef PANEL
      base = texture2D(uMap, uv).rgb;
      emit = base * vColor.r;
      gloss = 0.5;
      sharp = 400.0;
    #endif

    vec3 V = normalize(cameraPosition - vWorld);
    float shine = 0.0;
    if (gloss > 0.0) {
      vec3 R = reflect(-V, N);
      for (int i = 0; i < ${SPEC_LAMPS}; i++) {
        vec3 L = uLamps[i].xyz - vWorld;
        float d2 = dot(L, L);
        shine += uLamps[i].w * pow(max(dot(R, L) / sqrt(d2), 0.0), sharp) / (1.0 + d2 * 0.12);
      }
      shine *= gloss * smoothstep(0.02, 0.25, lit) * (0.35 + 0.65 * pow(1.0 - max(dot(N, V), 0.0), 2.0));
    }

    vec3 col = base * tint * (lit + 0.06) + tint * shine * 1.6 + emit;

    #ifdef LAMP
      float power = vColor.x + dot(vColor.yz, uFlicker);
      col = mix(vec3(0.16), mix(vec3(1.0), tint, 0.75) * 4.5, clamp(power, 0.0, 1.0));
    #endif

    gl_FragColor = vec4(mix(col, uFogColor, hazeAt(vDist)), 1.0);
    #include <tonemapping_fragment>
    #include <colorspace_fragment>
  }
`;

const GLOW_VERTEX = /* glsl */ `
  attribute vec3 color;
  varying vec2 vUv;
  varying vec3 vColor;
  varying vec3 vWorld;
  varying float vDist;
  void main() {
    vec4 view = modelViewMatrix * vec4(position, 1.0);
    vWorld = (modelMatrix * vec4(position, 1.0)).xyz;
    vDist = length(view.xyz);
    view.xyz *= 1.0 - min(0.6 / vDist, 0.5);
    view.xy += uv * 1.05;
    vUv = uv;
    vColor = color;
    gl_Position = projectionMatrix * view;
  }
`;
const GLOW_FRAGMENT = /* glsl */ `
  ${COMMON}
  varying vec2 vUv;
  varying vec3 vColor;
  varying vec3 vWorld;
  varying float vDist;
  void main() {
    float r = max(0.0, 1.0 - length(vUv));
    float a = (r * r * 0.22 + pow(r, 5.0) * 0.35) * (vColor.x + dot(vColor.yz, uFlicker));
    a *= (1.0 - hazeAt(vDist)) * smoothstep(0.4, 1.6, vDist);
    gl_FragColor = vec4(tintAt(vWorld.xz) * a, 1.0);
    #include <tonemapping_fragment>
    #include <colorspace_fragment>
  }
`;

export function makeMaterials(u: Uniforms, tex: Textures): Record<Surface, THREE.ShaderMaterial> {
  const make = (define: string, t?: { map: THREE.Texture; normal?: THREE.Texture }) =>
    new THREE.ShaderMaterial({
      name: define,
      defines: { [define]: '' },
      vertexShader: VERTEX,
      fragmentShader: FRAGMENT,
      uniforms: { ...u, uMap: { value: t?.map ?? null }, uNormal: { value: t?.normal ?? null } },
    });
  return {
    wall: make('WALL', tex.wall),
    ceiling: make('CEILING', tex.ceiling),
    floor: make('FLOOR', tex.floor),
    guide: make('GUIDE', tex.guide),
    metal: make('METAL'),
    panel: make('PANEL', { map: tex.panels }),
    lamp: make('LAMP'),
    glow: new THREE.ShaderMaterial({
      name: 'GLOW', vertexShader: GLOW_VERTEX, fragmentShader: GLOW_FRAGMENT, uniforms: { ...u },
      transparent: true, depthWrite: false, blending: THREE.AdditiveBlending,
    }),
  };
}

export const WATER_SHADER = {
  name: 'Water',
  uniforms: { color: { value: null }, tDiffuse: { value: null }, textureMatrix: { value: null } },
  vertexShader: /* glsl */ `
    uniform mat4 textureMatrix;
    varying vec4 vProj;
    varying vec3 vWorld;
    void main() {
      vProj = textureMatrix * vec4(position, 1.0);
      vWorld = (modelMatrix * vec4(position, 1.0)).xyz;
      gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
    }
  `,
  fragmentShader: /* glsl */ `
    ${COMMON}
    uniform sampler2D tDiffuse;
    uniform vec4 uRings[5];
    varying vec4 vProj;
    varying vec3 vWorld;
    void main() {
      vec3 V = normalize(cameraPosition - vWorld);
      vec2 n = rippleAt(vWorld.xz) * 0.85 + 0.55 * rippleAt(vWorld.xz * 2.7 + 11.0) + 0.3 * rippleAt(vWorld.xz * 6.1 + 5.0);
      for (int i = 0; i < 5; i++) {
        vec2 d = vWorld.xz - uRings[i].xy;
        float r = length(d) + 1e-3, age = uTime - uRings[i].z;
        float front = r - age * 0.75;
        float ring = sin(front * 22.0) * exp(-front * front * 14.0) * exp(-age * 1.3) * uRings[i].w * step(0.0, age);
        n += d / r * ring;
      }
      // Tilt towards the viewer stretches reflections; sideways tilt only shifts them a little.
      vec2 toEye = normalize(V.xz + 1e-4);
      float along = dot(n, toEye), side = dot(n, vec2(-toEye.y, toEye.x));
      vec2 uv = vProj.xy / vProj.w + vec2(side * 0.035, along * 0.13);
      vec3 mirror = texture2D(tDiffuse, clamp(uv, 0.002, 0.998)).rgb;

      float facing = clamp(V.y + along * 0.25, 0.0, 1.0);
      float shine = 0.05 + 0.9 * pow(1.0 - facing, 2.6);
      vec3 tint = tintAt(vWorld.xz);
      // Longer paths through the water look murkier.
      float murk = 1.0 - exp(-0.28 / max(V.y, 0.12) * 0.55);
      vec3 body = vec3(0.028, 0.042, 0.034) * tint;
      vec3 col = mirror * shine + body * murk * (1.0 - shine);
      float alpha = 1.0 - (1.0 - shine) * (1.0 - murk);
      float haze = hazeAt(distance(cameraPosition, vWorld));
      col = mix(col, uFogColor, haze);
      gl_FragColor = vec4(col, mix(alpha, 1.0, haze));
      #include <tonemapping_fragment>
      #include <colorspace_fragment>
    }
  `,
};
