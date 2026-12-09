<div align="center">
  <picture>
    <source media="(prefers-color-scheme: dark)" srcset="https://raw.githubusercontent.com/Ridewolf/city-flythrough/main/docs/logo-white.png">
    <img src="https://raw.githubusercontent.com/Ridewolf/city-flythrough/main/docs/logo-dark.png" alt="Ridewolf" width="260">
  </picture>
  <h1>@ridewolf/city-flythrough</h1>
  <p>A procedural city in volume, with living traffic, on a plain 2D canvas.<br>
  Districts of every shape, motorways and interchanges, street events,<br>
  day and night, and adaptive performance. Zero dependencies.</p>
</div>

<p align="center">
  <a href="https://github.com/Ridewolf/city-flythrough/actions/workflows/ci.yml"><img alt="CI" src="https://github.com/Ridewolf/city-flythrough/actions/workflows/ci.yml/badge.svg"></a>
  <a href="https://www.npmjs.com/package/@ridewolf/city-flythrough"><img alt="npm" src="https://img.shields.io/npm/v/@ridewolf/city-flythrough"></a>
  <img alt="TypeScript" src="https://img.shields.io/badge/TypeScript-strict-3178c6">
  <img alt="Canvas" src="https://img.shields.io/badge/renders%20to-2D%20canvas-e8842c">
  <img alt="Dependencies" src="https://img.shields.io/badge/dependencies-0-3fb950">
  <a href="LICENSE"><img alt="license" src="https://img.shields.io/badge/license-MIT-blue"></a>
</p>

---

<!-- docs-i18n:switcher -->
<p align="center"><sub><b>English</b> · <a href="docs/i18n/ru/README.md">Русский</a> · <a href="docs/i18n/ro/README.md">Română</a> · <a href="docs/i18n/de/README.md">Deutsch</a> · <a href="docs/i18n/es/README.md">Español</a> · <a href="docs/i18n/fr/README.md">Français</a> · <a href="docs/i18n/it/README.md">Italiano</a> · <a href="docs/i18n/pt/README.md">Português</a> · <a href="docs/i18n/uk/README.md">Українська</a> · <a href="docs/i18n/pl/README.md">Polski</a> · <a href="docs/i18n/tr/README.md">Türkçe</a> · <a href="docs/i18n/sv/README.md">Svenska</a> · <a href="docs/i18n/nl/README.md">Nederlands</a> · <a href="docs/i18n/el/README.md">Ελληνικά</a> · <a href="docs/i18n/ar/README.md">العربية</a> · <a href="docs/i18n/he/README.md">עברית</a></sub></p>
<!-- /docs-i18n:switcher -->

<p align="center">
  <img src="https://raw.githubusercontent.com/Ridewolf/city-flythrough/main/docs/demo.gif" width="680"
       alt="The camera drifting over the city by day, then by night: towers standing up from their blocks, a motorway on a viaduct, cars queueing at lights">
</p>

A camera drifts over an endless city, seen from above at a slight angle, so the
buildings stand up with walls and roofs and the cars pass behind them. Districts are
polygons of every shape: a round one of ring roads and avenues, triangular blocks, a
grid cut by a diagonal, an old town with a pedestrian heart, suburbs of loops and
cul-de-sacs, works, parks. Motorways sweep over them on viaducts, with diamonds and
cloverleafs. Cars keep to their lanes, queue at red lights, give way at roundabouts,
merge from the ramps. Now and then something happens: a breakdown and a tow truck, a
crash with police and an ambulance, a fire, a police chase, a street race, road works.
By day it is a sunlit model; at night the windows, street lamps and headlights come on.

None of it is recorded or faked. It is a **real micro-simulation** over a world that is
a pure function of coordinates, so it runs forever, stores nothing and never repeats.

Built as a lock-screen backdrop for a production mobility app; extracted because it
turned out to be the fun kind of engineering worth sharing.

## Quickstart

```bash
bun add @ridewolf/city-flythrough
```

```ts
import { createCityFlythrough } from '@ridewolf/city-flythrough';

const flythrough = createCityFlythrough(document.querySelector('canvas'), {
  theme: 'dark',      // the city at night; 'light' is the city by day. Switch live with setTheme()
  minimal: false,     // true → fewer cars, no street events, 30 fps: for a quiet background
});
flythrough.start();
```

Or run the bundled demo: `bun run build && bunx serve .` →
[examples/demo.html](examples/demo.html).

## What makes it interesting

- **A street graph, not a grid.** Districts are the cells of a Voronoi diagram over
  jittered seeds, and each lays its streets by its own plan: radial, triangular, grid,
  old town, suburb, works, park. The boulevards between them meet in Y- and
  X-junctions at uneven angles. A district is built from its own seed and its
  neighbours' only, so any part of the endless graph can be rebuilt in any order and
  comes out the same.
- **Motorways and interchanges.** Two families of viaducts at two heights. Where a
  motorway crosses a boulevard it may drop a diamond with signalled junctions below;
  where two motorways meet, a cloverleaf, its loops easing onto the circle and its ramps
  merging flush into the deck.
- **Volume.** A frame is drawn in layers, bottom up: the ground, the cars at grade, the
  buildings (which hide the cars behind them), the low deck and its cars, the high deck
  and its cars, then smoke and clouds.
- **Honest traffic.** Lanes with connector curves through every junction, car following,
  red lights, giving way at T-junctions and roundabouts, gap-checked merges and lane
  changes, pulling over for sirens. Cars and clouds appear and leave only outside the
  frame, so nothing pops in or out on screen.
- **Street events.** At random, a few a minute: a breakdown, a crash, a fire, a police
  chase, a street race, an ambulance run, road works closing a lane. Responders drive to
  the scene along the graph. `events: false` turns them off; `minimal` does too.
- **Fast because most of it stands still.** The ground, the buildings and the viaducts
  are painted once into tiles and blitted at sub-pixel offsets, so the camera glides
  without shaking; glows and clouds are sprites. On top of that: a mount-time benchmark
  that scales the traffic and the DPR cap to the device, a runtime guard that sheds cars
  if thermals bite, a frame cap, a pause while the canvas is hidden, and a single static
  frame under `prefers-reduced-motion`.
- **Testable by construction.** All randomness flows through an injected RNG. The suite
  drives seeded traffic and asserts real invariants: lights never green to two crossing
  roads at once, no car or cloud is born or let go inside the view, responders arrive
  from off screen, every kind of event plays out and clears, a cloverleaf merge does not
  pile up.

## API

| Export | Purpose |
| --- | --- |
| `createCityFlythrough(canvas, options)` | The full backdrop: `start` / `stop` / `setTheme` / `destroy`, plus live `traffic` and `clouds` handles. |
| `Traffic`, `Clouds` | The simulation, usable headlessly (that is how the tests run it). |
| `Renderer`, `DAY`, `NIGHT` | The renderer and the two looks: bring your own loop, or your own `Look`. |
| `net`, `Net` | The street graph: roads, junctions, lanes, as pure functions of position. |
| `TileLayer`, `defaultCanvasFactory` | The tile cache, reusable for any layer that does not move. |
| `measurePerfFactor`, `dprCapFor` | The device benchmark, reusable for any canvas scene. |
| `agentDrawPos` | Where a car is painted, in world coordinates, for overlays that have to agree with the renderer. |

Options: `minimal`, `theme` / `look`, `events`, `rng` (deterministic scenes),
`respectReducedMotion`, `cache`, `pauseWhenHidden` and `onOverlay`.

### Drawing on top of the scene

`onOverlay` runs once per rendered frame, after the scene, with the context
already in **world coordinates**, so `agentDrawPos(car)` lands where that car
was drawn, with no viewport arithmetic:

```ts
createCityFlythrough(canvas, {
  onOverlay: (ctx, { dt, agents }) => {
    const car = agents[0];
    if (!car) return;
    const { px, py } = agentDrawPos(car);
    ctx.fillText('42 km/h', px, py - 14);
  },
});
```

The transform is a scale for the device plus a translation, so text and line widths
keep their CSS pixel sizes. Anything that persists across frames should advance on `dt`
and drop its subject once it leaves `agents`: cars are let go once they are off screen,
and a handle kept past that pins an overlay to a car the scene no longer draws.

### Upgrading from 0.2

The city underneath is new, so the low-level API changed; the backdrop's own API did not.
`createCityFlythrough`, `theme`, `setTheme`, `minimal`, `onOverlay`, `agentDrawPos` and an
agent's `color` and `mode` work as before.

- `fly.sim` is now `fly.traffic`, and `fly.sky` is `fly.clouds`.
- The `palette` option is now `look` (a `Look`, such as `DAY` or `NIGHT`).
- The grid world and its renderer are gone: `TrafficSim`, `Sky`, `renderFrame`,
  `PALETTE_DARK`, `PALETTE_LIGHT`, `roadInfo`, `lightGreen`, `blockKind` and the rest of
  the grid functions. Use `Traffic`, `Clouds`, `Renderer` and `net` instead.
- There are no aircraft any more.

## Performance

**In the browser.** Chrome on an Apple M4, a CDP trace of the real frame loop, time per
frame on each thread, five seconds per run:

| Scene | GPU process | Main thread | Frames dropped |
| --- | --- | --- | --- |
| Laptop 1440×900 @2×, night | 16.2 → 1.7 ms | 0.7 → 1.8 ms | 9 → 0 |
| Laptop 1440×900 @2×, day | 15.7 → 1.8 ms | 0.7 → 1.7 ms | 10 → 0 |
| Phone 390×844 @3×, CPU slowed 4× | 8.4 → 0.4 ms | 1.3 → 1.6 ms | 0 → 0 |

Left of the arrow is 0.2, which redrew every road, building and tree each frame; right is
this version. The GPU work fell nine- to nineteen-fold because a frame is now mostly tile
blits. The main thread does a little more, because the simulation is richer (a street
graph, more cars, street events) and tiles are painted as the camera reaches new ground.

**Our own work**, measured with [mitata](https://github.com/evanwashere/mitata) on the same
machine, Bun 1.3 (`bun run bench`, seeded traffic, a 1280×800 view downtown):

| What | Time |
| --- | --- |
| `Traffic.step`, 40 / 80 / 140 cars | 183 / 322 / 470 µs |
| `Renderer.draw`, 80 cars, day / night | 227 / 163 µs |
| One 512-pixel tile: ground / buildings / viaducts | 389 / 483 / 406 µs |

**Read these honestly.** The drawing here runs against a no-op context, so it is our
JavaScript, not the GPU's rasterisation. A tile is paid for once, when the camera first
needs it; the ring just outside the view is painted ahead within a 4 ms budget per frame,
so flying into new ground does not stall. The simulation is now the larger share: at
140 cars it takes about half a millisecond of a 16.7 ms frame at 60 Hz, which is why the
adaptive budget scales the number of cars, not only the resolution.

## Documentation

- [The simulation](docs/simulation.md): the street graph, the traffic and its events, and
  the performance envelope.

## Why we built this

At [Ridewolf](https://ridewolf.com) the operator app needed a lock screen that felt
alive without shipping video assets or burning batteries. A procedural city was the
answer, and somewhere between "cars should stop at lights" and "entrants must
yield to the ring", it quietly became a traffic simulation with opinions. Later it grew
districts, motorways and a night shift. It still doubles as our favourite demo of
adaptive canvas performance.

## Contributing

Contributions welcome: new district plans, vehicle behaviours, street events and looks
especially. See the [contributing guide](https://github.com/Ridewolf/.github/blob/main/CONTRIBUTING.md).
Run `bun test`, `bun run lint`, `bun run typecheck` before a PR. Security issues:
[SECURITY.md](https://github.com/Ridewolf/.github/blob/main/SECURITY.md), never in a public issue.

## License

[MIT](LICENSE) © [Ridewolf](https://ridewolf.com)
