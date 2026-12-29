# Low Water: SOUL.md

The one document to read before touching this project. It records what the
place is, everything implemented so far, how it is built, and what to know for
a Godot version. The code has no comments on purpose; the reasons live here.

- Play: https://saigenix.github.io/webgl-procedural-world-builder/
- Last updated: 2026-12-29
- Original design: `docs/superpowers/specs/2026-12-29-flooded-passage-design.md`.
  Where the two differ, this file describes what actually exists.

## 1. What it is

An endless, empty, flooded underground station passage, explored in first
person. It should feel familiar, quiet and slightly wrong.

**Keep**

- Long broken lamp reflections in the water. They do most of the work.
- Shallow water with the tiled floor and yellow guide strip visible below.
- Light that drifts between pink, neutral white and sickly green.
- Emptiness: hum, drips, your own wading, an occasional flicker.
- The feeling that it goes on for ever, while going back always finds the same place.

**Avoid**

- Jump scares and creatures.
- Visible pop-in, obvious repetition, sealed areas.
- Real station names, logos or readable text. All art is original.

## 2. What is implemented

| Area | Now |
|---|---|
| World | Endless, from a seed; the same seed always gives the same world |
| Parts | Dead end, straight, corner, T-junction, crossroads, pillared hall, raised dry landing with steps |
| Details | Handrails, pipes, ceiling beams, posters, glowing signs, missing tiles, stains, waterline |
| Light | Lamps on, dead or flickering; about 7% of cells are gloomy |
| Water | Real mirrored reflection, ripples, bent view of the floor, rings from footsteps |
| Sound | Lamp hum, echoing drips, wading and dry footsteps, all synthesised |
| Computer | Mouse, WASD or arrows, Shift to run, M for sound, Esc to pause; click-and-drag if the mouse cannot be captured |
| Phone | Walk pad, Look pad, Run and Pause buttons; asks for full screen and landscape |
| Speed | Drops quality in steps on slow devices |
| Failure messages | No WebGL 2; graphics context lost |
| Reduced motion | No head bob, sway or flicker when the device asks for it |
| Hosting | GitHub Pages, deployed on every push to `main` |

Not implemented: story, goals, items, creatures, saving, multiplayer, a world
editor, a Godot version.

## 3. Architecture

Each stage only needs the ones before it:

```
seed + cell position
  -> layout.ts      which sides are open, what kind of part
  -> plan.ts        walls, lamps, panels, steps (plain numbers)
  -> mesh.ts        3D shapes with lamp light stored in each vertex
  -> world.ts       keeps the right cells alive (streaming.ts picks them)
  -> materials.ts   shaders draw surfaces, water, glow and haze

input.ts -> player.ts -> camera, footsteps, rings on the water
main.ts connects everything and runs the frame loop
```

`layout.ts`, `plan.ts`, `player.ts` and `streaming.ts` contain no graphics
code. They are the part to carry over to another engine.

| File | Job |
|---|---|
| `src/layout.ts` | Seeded random numbers, openings, part type |
| `src/plan.ts` | Sizes, walls, lamps, panels, floor height |
| `src/mesh.ts` | Geometry and stored lamp light |
| `src/streaming.ts` | Which cells could be seen from here |
| `src/world.ts` | Builds and removes cells, nearest lamps, water, backdrop |
| `src/materials.ts` | All shaders and the light colors |
| `src/textures.ts` | Tiles, plaster, guide strip, ripples, grime, posters, signs |
| `src/player.ts` | Movement, collision, floor height |
| `src/input.ts` | Keyboard, mouse, touch |
| `src/sound.ts` | Synthesised audio |
| `src/quality.ts` | Quality levels and slow-frame detection |
| `src/main.ts` | Start-up, frame loop, pause, messages |
| `index.html`, `src/style.css` | Page, on-screen controls, vignette and film grain |

Built with TypeScript, Three.js, Vite and Vitest.

## 4. The rules of the world

### Grid and sizes

Metres. Water surface is height 0 everywhere. North is -z.

| Thing | Value |
|---|---|
| Cell | 12 x 12 |
| Passage width | 5 |
| Hall width | 11.4, with four pillars 0.76 wide at (±3.1, ±3.1) |
| Floor | -0.28 |
| Dry landing | +0.30, four steps of 0.145 high and 0.35 deep |
| Ceiling | 3.0 |
| Slope between wall and ceiling | starts at 2.35, reaches 0.65 inward |
| Eye height | 1.62 above the floor |
| Player radius | 0.42 |

Every opening has the same width, height and floor level, so any two parts fit.

### Which cells connect

1. Every cell always opens **north or east**. This is why no area can ever be
   sealed: from anywhere you can keep going.
2. The choice is shared by 2 x 2 blocks of cells, and 30% of cells go against
   their block. This keeps some straight runs.
3. Each remaining north or east side opens with a 36% chance. **This number
   controls how often you get a choice of ways.** Higher means shorter walks.
4. Each opening is decided once, from the edge itself, so both cells agree.
5. You start at (0, 0) in a straight passage, facing a crossroads at (0, -1).

The average walk between junctions is about 1.3 cells, or 16 m.

### Part types

- One opening is a dead end; two are a straight or a corner; three or four are
  a junction.
- 12% of straights become dry landings.
- 35% of junctions become pillared halls.

Changing any rule, chance or random-number order changes every world, so
previously shared seeds will show different places.

### Details

- Lamps sit on the slope at ±1.5 and ±4.5 along the cell's grid, so spacing
  continues between cells. 8% are dead, 75% in gloomy cells.
- At most one flickering lamp per cell, in one of two groups that flicker
  separately.
- Posters and signs go at -3, 0 and 3 along walls: 53% poster, 9% sign.
- Pipes are decided per opening, so they always continue next door.

## 5. How the look is made

**Stored lamp light.** There are no real-time lights or shadows. For each
vertex, brightness from lamps within 9 m is added up, skipping lamps behind
walls. Neighbouring cells' lamps are included, so there are no seams. Three
numbers are stored: steady light and one for each flicker group.

**Highlights.** The 8 lamps nearest a point 3 m ahead of you are sent to the
shader for shine on tiles. The furthest fades out, so none pop.

**Light color.** Two slow waves over world position choose between pink
(1.0, 0.66, 0.92), neutral (1.0, 0.95, 0.84) and green (0.68, 1.0, 0.8). The
start is near pink. The same formula exists in TypeScript (`tintAt`, for the
haze) and in the shader; change both together.

**Water.**

- One flat level means one mirrored render covers all water, at reduced size.
- Ripples shift the reflection mostly toward and away from the viewer, which
  stretches lamps into long streaks.
- Reflection is strong at shallow angles and weak looking down, where the
  floor shows, slightly bent by the same ripples.
- Floor and guide strip are left out of the mirrored render.
- Three.js's `Reflector` cuts the mirrored view at the waterline, which left
  pale slivers along the walls. The cut is undone in `makeWater`, and walls
  continue down to -1.2 so ripples always find something to reflect.

**Haze.** It becomes complete just before the view distance, hiding cells being
built. A box around the camera is painted with the same color so the far end
matches exactly. Water works out haze per pixel because its plane is too large
for per-vertex distance.

**Glow and film.** Each lamp has an additive glow facing the camera. Vignette
and grain are CSS, so they cost the 3D view nothing.

**Textures.** Drawn in code at start-up. Sizes divide evenly into 12 m so they
join across cells.

## 6. How it stays fast

- Only cells connected through openings, within 8 steps and in range, exist.
- Cells are built in small slices, about 4 ms per frame. Everything in view is
  built before the first picture.
- Cells are removed 6 m beyond the view distance, and their memory is freed.
- Each cell is merged into at most 8 meshes, one per material.

| Level | Max pixel ratio | Reflection size | View distance |
|---|---|---|---|
| 0 | 2 | 60% | 50 m |
| 1 (phones start here) | 1.5 | 50% | 50 m |
| 2 | 1.1 | 50% | 48 m |
| 3 | 1 | 35% | 44 m |
| 4 | 0.75 | 30% | 38 m |

It drops a level after about 3 seconds below 45 frames per second, and never
goes back up, to avoid flipping between levels. Levels 3 and above accept a
steady 30.

## 7. Movement and sound

- Walk 2.6 m/s, run 4.4 m/s, 10% faster on dry floor.
- Moves in small steps and is pushed out of walls, so you slide along them and
  cannot pass through at any speed.
- A footstep every 0.85 m walking and 1.15 m running. In water, each one makes
  a sound and a ring.
- Flicker is limited to about two dips a second.

## 8. Working on it

```sh
npm install
npm run dev
npm test
npm run build
```

Address options: `?seed=anything`, `?quality=0` to `4` to lock quality, and
`?debug` to expose the player, world and renderer as `window.debug`.

The tests check that layouts repeat, openings agree from both sides, nothing is
sealed, junctions come soon enough, lamps stay in their cells, the player cannot
leave the passages, live cells stay limited, and quality drops correctly.

Every push to `main` runs the tests, builds, and deploys through
`.github/workflows/deploy.yml`. If a test fails, the old site stays up.

## 9. Known issues and unknowns

- **On-screen controls were reported missing by the user; cause not confirmed.**
  They appear only after tapping to enter, and only if the browser reports a
  touchscreen as its main input. "Desktop site" mode may hide them. Likely fix:
  show them at the first touch.
- Speed has not been measured on a real phone.
- The sound has not been judged by ear.
- iPhones may not allow a page to force full screen or landscape.
- A shared link opens the same world at its start, not where you were standing.
- The claude.ai "Low Water" page is an older version.

## 10. Notes for a Godot version

Target: phones only. Godot version not yet known. Nothing has been built.

Direction suggested, not yet decided: use this project as the blueprint and
rebuild it as a Godot scene. Godot cannot run this WebGL code directly, and a
web view on top of the game would not mix with the game's own objects.

| Here | In Godot |
|---|---|
| `layout.ts`, `plan.ts`, `streaming.ts` | Translate almost line by line |
| `mesh.ts` | `ArrayMesh` or `SurfaceTool`, keeping light in vertex data |
| `materials.ts` | Godot shaders; the maths carries over |
| `textures.ts` | Export once as images, or generate again |
| `player.ts`, `input.ts` | Use the game's own player; add wall collision shapes |
| `sound.ts` | Recorded or generated loops with a reverb bus |
| Water mirror | Hardest and most costly part |

Suggested order: layout and plan with matching tests, plain geometry with
collision, stored light, tiles and haze, then water.

Start water with fake lamp streaks computed from lamp positions, and try a true
mirror only if phones can afford it.

The random function relies on 32-bit integer overflow. Godot integers are
64-bit, so mask to 32 bits after every multiplication or worlds will not match.

## 11. Ideas for later

- More places: stairwells, deeper flooded sections, a drained platform, a long
  escalator.
- Rare strange moments: a passage with every lamp out, a sign that changes when
  you look back.
