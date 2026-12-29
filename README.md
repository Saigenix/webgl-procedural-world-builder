# Low Water

An endless, empty, flooded underground passage to wander through in the
browser. Everything you see and hear is generated in code from a seed: share
the page address and the other person gets the same place.

Play it: https://saigenix.github.io/webgl-procedural-world-builder/

## Run it

```sh
npm install
npm run dev      # local preview
npm test         # layout, collision, streaming and quality tests
npm run build    # static site in dist/
```

Every push to `main` is tested, built and put online by
`.github/workflows/deploy.yml`.

## Controls

- Computer: mouse to look, WASD or arrows to walk, Shift to run, M for
  sound, Esc to pause.
- Phone: hold it sideways. The Walk pad is on the left and the Look pad on the
  right, and touching anywhere on that half works too. Run switches running on
  and off.

## Address options

- `?seed=anything` picks the world.
- `?quality=0` to `?quality=4` fixes the quality, best to fastest. Without it,
  quality drops by itself on slow devices.

## Where things are

| File | Job |
|---|---|
| `src/layout.ts` | Which passages connect, from seed and position alone |
| `src/plan.ts` | Floor plan of a cell: walls, lamps, panels, steps |
| `src/mesh.ts` | Geometry, and lamp light worked out per vertex |
| `src/materials.ts` | Shaders for surfaces, water, glow and haze |
| `src/textures.ts` | Tiles, plaster, posters and signs, all drawn in code |
| `src/world.ts` | Builds cells ahead and removes them behind |
| `src/player.ts`, `src/input.ts` | Walking, collision, keyboard, mouse, touch |
| `src/sound.ts` | Hum, drips and footsteps |

Everything about how it works is in [docs/SOUL.md](docs/SOUL.md).
