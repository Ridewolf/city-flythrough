---
'@ridewolf/city-flythrough': minor
---

A new city, drawn in volume, and a frame that costs the GPU a tenth of what it did.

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
