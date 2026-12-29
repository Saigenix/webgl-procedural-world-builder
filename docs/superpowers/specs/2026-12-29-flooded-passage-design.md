# Endless flooded passage: design

Status: approved

## Intent

A liminal space you explore in the browser: an endless, empty, flooded
underground station passage. You wade through it in first person, and it
never ends. It should feel familiar, quiet and slightly wrong.

Decisions marked **(call)** were made by Claude and can be changed.

## What you see and do

1. The page opens on the passage itself, with one line: "Tap to enter".
   Tapping starts the sound and the controls.
2. You wade through ankle-to-shin-deep water. New passages appear ahead,
   hidden by haze until they are close.
3. Walk back and everything is where you left it.
4. The address contains a seed. The same link gives the same world; opening
   the page without one picks a new world. **(call)**

### Look (from the reference screenshots)

- Cream, slightly glossy square wall tiles with dirty grout; chamfered top
  corners; plain, stained ceiling.
- Dark grey-green floor tiles seen through shallow rippling water.
- A yellow tactile guide strip along the floor, following the route and
  turning at corners.
- Rectangular lamps along both walls near the ceiling. Their long, broken
  reflections in the water are the most important visual in the project.
- Double metal handrails, ceiling pipes, framed blank posters, blue
  glowing signs with invented, unreadable lettering.
- Color drifts slowly with location between pink/mauve and sickly green,
  passing through neutral white. **(call)**
- Light film grain and vignette. **(call)**

All textures, signs and models are original and generated in code. The
screenshots are references only and are not included in the project.

### Sound (call)

Synthesised in the browser: lamp hum, distant drips with echo, and wading
footsteps in time with movement. A mute button is always visible.

### Controls (call)

- Computer: mouse to look, WASD or arrows to walk, Shift to walk faster,
  Esc to release the mouse.
- Phone: left half of the screen is a thumb stick, dragging on the right
  half looks around. Portrait and landscape both work.
- No jumping. You slide along walls instead of sticking to them.

## Goals

- You can walk in any available direction forever without reaching an edge,
  a hole, or a sealed area.
- 60 fps on an ordinary laptop; at least 30 fps on a mid-range phone.
- Memory stays level however long you walk.
- It looks right within the first five seconds.

## Non-goals for the first version

Creatures, story, objectives, items, multiplayer, saving, VR, a world
editor, other themes, and swimming.

## Anti-goals

- Jump scares, or anything that turns the unease into a horror game.
- Obvious repetition: the same part with the same details twice in a row.
- Visible pop-in of new passages.

## Approaches considered

1. **Connecting pieces (chosen by the user).** Passage parts joined
   endlessly. Real exploration, good speed, easy to extend; needs enough
   parts and variation to avoid repetition.
2. **One looping passage with small changes.** Fastest and most polished,
   but little to explore.
3. **Drawn by math on the graphics card.** Allows impossible shapes, but
   slow on phones and poor at fine details such as handrails.

## How it works

### Technology (call)

TypeScript, Three.js, Vite and Vitest. It builds to static files with no
server.

### Layout

- The world is a grid of square cells, each holding one part. Every opening
  between cells has the same width, height and floor level, so any two
  parts fit together.
- Whether two neighbouring cells are connected is worked out only from the
  seed and the cell coordinates. Nothing depends on the path walked, so
  going back always gives the same place.
- To prevent sealed areas, every cell always opens to its north or its east
  neighbour, chosen by the seed. Extra openings are added at random to make
  loops and junctions. The start cell always has at least two openings.
- A cell's openings decide its shape: dead end, straight, corner,
  T-junction or crossroads.

### Parts for the first version

Dead end, straight, corner, T-junction, crossroads, a wide pillared hall
(replaces some junctions), and a raised dry landing reached by a few steps
(replaces some straights; both ends return to the standard floor level).

Each part varies by seed: poster and sign placement, pipe routes, stains,
missing tiles, and dead or flickering lamps.

### Loading and unloading

Cells near the player are built a few at a time, so building never causes a
visible stutter; distant ones are removed and their memory released. Haze
reaches full strength before the build distance. Repeated items such as
lamps, rails and frames are drawn in batches.

### Water and light

- There is one flat water level across the whole world, so one mirrored
  render, at reduced resolution and broken up by moving ripples, covers all
  the water.
- The floor stays visible when looking down; reflections dominate at
  shallow angles.
- Lamps glow, but are not individual real-time lights. Wall and floor
  brightness is calculated from nearby lamp positions in the material.
  There are no real-time shadows.
- Quality drops automatically in steps if the frame rate is low: first
  resolution, then reflection size, then view distance.

### Code structure

| Part | Job | Depends on |
|---|---|---|
| Layout | seed + cell → openings, part type, details | nothing |
| Parts | cell description → geometry and walls to collide with | Layout |
| Streaming | which cells exist now | Layout, Parts |
| Player | input, movement, collision | Parts' collision walls |
| Look | materials, water, haze, color, effects | Three.js |
| Sound | hum, drips, footsteps | player movement |

### If something goes wrong

- No WebGL 2: show a plain message instead of a blank page.
- Graphics context lost: pause and offer a reload using the same seed.
- Mouse capture refused: fall back to click-and-drag to look.
- Sound blocked: continue silently.

## Testing

- Automated: the same seed gives the same layout; both sides of every
  opening agree; from many seeds, cells around the start can be reached;
  the player cannot pass through walls; the number of live cells stays
  within its limit on a long simulated walk.
- In a real browser: it loads without errors, and screenshots at computer
  and phone sizes are compared by eye with the references.
- Phone speed must be confirmed on a real phone.

## Build order

1. Walkable grey passages: layout, streaming, movement, touch controls.
2. The look: tiles, lamps, haze, then water and reflections.
3. Details: rails, pipes, posters, signs, hall, landing, color drift.
4. Sound, automatic quality, error messages.

## Left to the builder

Exact cell size, water depth, view distance, probabilities, color values,
and how textures are generated, provided the goals above are met.
