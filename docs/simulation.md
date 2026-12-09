# The simulation

What happens under the pixels: a world that is a pure function of position, a street
graph built district by district, a small but real traffic model with street events,
a scene drawn in volume, and an adaptive performance envelope. Sources:
[`src/land.ts`](../src/land.ts), [`src/network.ts`](../src/network.ts),
[`src/highway.ts`](../src/highway.ts), [`src/graph.ts`](../src/graph.ts),
[`src/lots.ts`](../src/lots.ts), [`src/drive.ts`](../src/drive.ts),
[`src/scene.ts`](../src/scene.ts), [`src/tiles.ts`](../src/tiles.ts),
[`src/perf.ts`](../src/perf.ts); behaviour pinned in the test suites beside them.

## The deterministic world

There is no map data and no stored world. Every question ("what district is this?",
"which streets does it have?", "where does the motorway run?", "is this light green at
t = 12.3 s?") is answered from hashes and smooth noise of the coordinates.

- **The land** ([`land.ts`](../src/land.ts)). A density field of value noise decides what
  a part of town is: towers downtown (`core`), mid-rise blocks with courtyards (`mid`),
  houses with yards (`homes`), works and warehouses (`works`), parks and fields
  (`green`). Rivers wind east–west, one every 4 600 px; nothing is built on the water.
- **Districts and streets** ([`network.ts`](../src/network.ts)). Districts are the cells of
  a Voronoi diagram over jittered seeds, so they are polygons of three to eight sides, and
  the boulevards along their edges meet in Y- and X-junctions at uneven angles. Each
  district lays its own streets by a plan picked from its seed: `grid` (sometimes cut by
  a diagonal avenue), `tri` (three families of streets at 60°, triangular blocks),
  `radial` (ring roads round a circus, avenues radiating out), `organic` (an old town of
  crooked streets with a pedestrian heart), `suburb` (wavy streets, loops, cul-de-sacs),
  `works` and `park`. Local streets meet the boulevards in T-junctions, or in crossings
  where streets from both sides line up. A district depends only on its own seed and its
  neighbours', so any part of the graph can be built in any order and comes out the same.
- **Motorways** ([`highway.ts`](../src/highway.ts)). Two families of curves sweep across
  the city on viaducts: `E` at a height of 16 and `N` at 32, so `N` passes over `E`. Where
  a motorway crosses a boulevard it may drop a diamond, four one-way ramps down to two
  signalled junctions. Where two motorways meet, a cloverleaf: four loops take the left
  turns and four outer ramps the right turns. A loop eases onto its circle along a cubic
  whose length adapts to the angle between the motorways, so acute and obtuse quadrants
  both read as smooth curves, and a ramp's barrier runs flush with the deck's. No local
  street is built on an interchange's ground.
- **The graph** ([`graph.ts`](../src/graph.ts)). Streets, boulevards, ramps and motorways
  are one network of roads and junctions with stable string ids, built lazily and cached.
  Traffic drives it and the painters draw it.
- **What stands on it** ([`lots.ts`](../src/lots.ts)). Buildings are laid lot by lot along
  every street front (boulevards first, so corners face the main road), a back row behind
  the front and a fill in the middle of the block, each lot checked against the roads,
  the viaducts, the water and the lots already placed. Street trees, yard trees, parked
  cars along the kerbs, squares with fountains, pocket parks, pitches, stadiums and
  container yards follow the district.

Because the world is a pure function of position, the camera can fly anywhere forever
and come back to find everything exactly where it was.

## The traffic model

Cars are agents on the graph ([`drive.ts`](../src/drive.ts)):

- **Lanes.** Cars keep right. Each lane is a path offset from its road's centre line and
  trimmed short of the junctions; a car crossing a junction follows a connector curve
  from its lane to the lane it turns into, round the ring at a roundabout. Speed on a
  curve is held to a lateral acceleration limit.
- **Following.** A car keeps a time headway to the car ahead (0.75 s plus a minimum gap)
  and brakes harder than it accelerates, so queues compress and move off in a ripple.
- **Junctions.** Signals cycle green, amber and red for every approach (about 7.5 s and
  1.6 s, then red while the crossing road has its turn), phase-shifted per junction so
  the city does not blink in unison; two crossing roads are never green at once, which a
  test pins. Cars give way at T-junctions, give way to the ring at a roundabout, and
  merge from ramps into gaps.
- **Sirens.** Cars move over for a responder with its lights on, and the responder passes.
- **Born and let go off screen.** New cars appear in a band just outside the view, mostly
  heading in, and are dropped only once well outside it. Every car is a new object, so a
  handle on a dropped car never jumps to another one.

### Street events

Events start at random, each kind at its own rate per minute, at most three at a time,
and only where the camera is not looking yet or at the edge of the frame:

| Event | Rate / min | What happens |
| --- | --- | --- |
| Breakdown | 1.1 | A car stalls in its lane; a tow truck comes, or it clears on its own. |
| Crash | 0.9 | Two cars wreck, debris on the road; police and an ambulance come, then it clears. |
| Fire | 0.7 | A car burns with smoke; a fire engine comes and puts it out, or it burns out. |
| Chase | 0.7 | An offender speeds through the streets with police on its tail, until it is caught and pulls over or outruns the view. |
| Race | 0.45 | Two or three racers in bright paint start side by side and tear along. |
| Ambulance | 0.8 | An ambulance runs with its lights on. |
| Road works | 0.3 | Cones and barriers close a lane; traffic merges past. |

Responders drive to the scene along the graph from outside the view. `events: false`
turns events off (`minimal` does too); `traffic.startEvent(kind, view)` starts one by hand.

All randomness flows through an injected RNG, so a seeded run is fully reproducible.

## Drawing in volume

The scene is seen from above at a slight angle: a height `z` is drawn shifted by
`LIFT` (up and a little left), so walls show on one side and cars on a viaduct ride above
their shadows. A frame is drawn in layers, bottom up ([`scene.ts`](../src/scene.ts)):

1. the ground: districts, water, roads and markings, parked cars, trees, shadows, lamps;
2. what lies on the road: debris and cones;
3. cars at grade, their shadows and lights, and the traffic lights;
4. the buildings, which hide the cars behind them;
5. the low decks and the cars on them, then the high decks and theirs; a ramp is cut by
   height into the layer each run belongs to, so it slips under or over the right deck;
6. fire, smoke and water from the engines, then the clouds and their shadows.

The two looks ([`look.ts`](../src/look.ts)) are plain data. `DAY` is a sunlit model with
long shadows. `NIGHT` lights the windows, the street lamps, the headlights and tail
lights, and thins the clouds to pale veils without shadows. A caller may pass a `Look` of
its own.

## The performance envelope

1. **Tiles** ([`tiles.ts`](../src/tiles.ts)). The ground, the buildings and the two deck
   layers do not move, so each is cut into 512-device-pixel tiles, painted once and
   blitted. A tile is painted the first time it is needed; the ring just outside the view
   is painted ahead within a 4 ms budget per frame; tiles the camera has left are dropped
   and their canvases reused, and a transparent tile with nothing on it keeps no canvas.
   Each tile is painted one device pixel past its edges and blitted at the camera's exact,
   sub-pixel offset, so the camera glides without shaking and without seams. Glows and
   clouds are sprites painted once per colour. In Chrome on an Apple M4 this took the GPU
   process's work per frame from 16 ms to under 2 ms at 1440×900 @2×.
2. **Mount-time micro-benchmark** ([`perf.ts`](../src/perf.ts)). Times a sim-shaped
   workload, best of two to survive a stray GC pause, and maps it onto a 0.25–1.2 factor
   that scales the number of cars and the canvas DPR cap. Weak devices get a lighter city,
   not a slideshow.
3. **Frame cap.** The loop holds 60 fps (30 in `minimal`) on faster panels, with `dt` taken
   from rendered frames so motion speed is unaffected.
4. **Runtime shed guard.** If the average frame over a ~2 s window is slower than 25 fps
   (thermal throttling the benchmark could not see), a quarter of the cars and clouds
   outside the view are let go, down to a floor.

A canvas scrolled out of view or hidden stops drawing (`IntersectionObserver`) and picks
up where it left off. `prefers-reduced-motion` short-circuits all of it: one static frame,
no loop.
