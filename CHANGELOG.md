# @ridewolf/city-flythrough

## 0.3.0

### Minor Changes

- [`44ce5a2`](https://github.com/Ridewolf/city-flythrough/commit/44ce5a289a307a9680277a59a617cfa68f361837) Thanks [@nicholasbishopkiv](https://github.com/nicholasbishopkiv)! - A new city, drawn in volume, and a frame that costs the GPU a tenth of what it did.

  **The look.** The city is seen from above at a slight angle: buildings stand up with
  walls and roofs, cars pass behind them, and motorways ride on viaducts above the streets.
  `theme: 'light'` is the city by day; `theme: 'dark'` is the city at night, with lit
  windows, street lamps, headlights and tail lights. Clouds drift over both, as thin veils
  without shadows at night.

  **The city.** The square grid is gone. Districts are polygons of every shape, the cells
  of a Voronoi diagram, and each lays its streets by its own plan: round districts of ring
  roads and avenues, triangular blocks, grids cut by a diagonal, old towns with a
  pedestrian heart, suburbs of loops and cul-de-sacs, works and parks. Boulevards between
  them meet at uneven angles. Two families of motorways cross the city on viaducts, with
  diamonds where they cross a boulevard and cloverleafs where they meet. Blocks are dense
  again: frontage, back rows and courtyards, street and yard trees, parked cars, lamps.

  **Traffic and events.** Cars drive the street graph in lanes, follow, stop at lights,
  give way, merge from ramps and pull over for sirens. Cars and clouds now appear and leave
  only outside the frame. Street events start at random: a breakdown, a crash, a fire, a
  police chase, a street race, an ambulance run, road works. Responders drive to the scene
  from off screen. New option `events` (default on, off when `minimal`).

  **Speed.** The ground, the buildings and the viaducts are painted once into tiles and
  blitted at sub-pixel offsets, so the camera glides without shaking; glows and clouds are
  sprites. In Chrome on an Apple M4 at 1440×900 @2× the GPU work per frame fell from about
  16 ms to under 2 ms and no frames are dropped; on a phone-sized view, from 8.4 to 0.4 ms.
  The scene also stops drawing while its canvas is off screen or hidden. New options:
  `cache` and `pauseWhenHidden` (both default `true`).

  **Breaking.** `createCityFlythrough`, `theme`, `setTheme`, `minimal`, `onOverlay`,
  `agentDrawPos` and an agent's `color` and `mode` work as before. Below that the API is
  new: `fly.sim` is now `fly.traffic` and `fly.sky` is `fly.clouds`; the `palette` option
  is now `look`; `TrafficSim`, `Sky`, `renderFrame`, the palettes and the grid world
  functions are replaced by `Traffic`, `Clouds`, `Renderer`, `DAY`, `NIGHT` and `net`. There
  are no aircraft any more. See "Upgrading from 0.2" in the README.

## 0.2.0

### Minor Changes

- [#5](https://github.com/Ridewolf/city-flythrough/pull/5) [`c693b2c`](https://github.com/Ridewolf/city-flythrough/commit/c693b2c030128ce0c92cfb83358218870af0c519) Thanks [@oxygrimmkiv](https://github.com/oxygrimmkiv)! - Add `onOverlay`, so a consumer can draw on top of the finished scene, and export
  `agentDrawPos` so it can pin what it draws to a car.

  The scene owns its frame loop, which left no way to add anything to it: an app
  wanting a label above a moving car had to either fork the renderer or run a
  second canvas and re-derive the camera. `onOverlay` runs once per rendered
  frame, after the scene, with the context already under the world transform —
  the same one `renderFrame` draws in — so `agentDrawPos(car)` is directly usable
  and no viewport arithmetic is needed. The transform is translate-only, so text
  and line widths keep their pixel sizes.

  The callback also receives `dt`, `elapsed`, `view` and the live `agents` array
  (not a copy), which is what an overlay needs to animate and to notice when the
  sim recycles the car it was following.

  Both are additive: existing callers are unaffected.

## 0.1.1

### Patch Changes

- [#3](https://github.com/Ridewolf/city-flythrough/pull/3) [`523de0d`](https://github.com/Ridewolf/city-flythrough/commit/523de0d15b62d700817280d644c825bf30edc108) Thanks [@oxygrimmkiv](https://github.com/oxygrimmkiv)! - Verify this package's own trusted publisher. `0.1.0` was published by hand — npm cannot
  configure a trusted publisher for a package that does not exist on the registry yet — so
  the release workflow has never authenticated as itself here. `track-playback@0.1.1` has
  since proved the workflow is correct, but each package carries its own trusted-publisher
  entry, typed in separately, and a mistake in this one would first surface during a release
  that mattered.

  No functional change: the tarball is identical to `0.1.0` apart from the version and this
  changelog entry. `0.1.1` is the first version published from CI, so it is also the first
  to carry a provenance attestation.

## 0.1.0 — 2026-07-31

### Minor Changes

- First public release: a procedural city with living traffic on a 2D canvas — deterministic world
  generation, real traffic lights and roundabouts, lane discipline, and a three-layer adaptive
  performance envelope.
