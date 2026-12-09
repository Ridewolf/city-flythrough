/**
 * Where a frame's time goes, measured without a GPU:
 *
 *   bun run bench
 *
 * - `Traffic.step` at a few car counts: the simulation, street events included.
 * - `Renderer.draw` over painted tiles: what every frame pays (cars, lights,
 *   traffic lights, events, clouds, the tile blits).
 * - One tile of each layer: what the camera pays, spread over frames, as it
 *   flies into new ground.
 *
 * Drawing runs against a no-op context, so this is our own work, not the
 * browser's rasteriser: use a CDP trace in Chrome for that.
 */
import { bench, boxplot, run, summary } from 'mitata';
import { Clouds } from '../src/clouds';
import { Traffic, type Viewport } from '../src/drive';
import { DAY, NIGHT } from '../src/look';
import { buildingPainter, deckPainter, groundPainter } from '../src/paint';
import { Renderer } from '../src/scene';
import type { CanvasFactory } from '../src/tiles';

/** Downtown, then a cloverleaf with viaducts. */
const VIEW: Viewport = { left: 2911 - 640, top: 4714 - 400, width: 1280, height: 800 };
const DECKS: Viewport = { left: 4171 - 256, top: 3432 - 256, width: 512, height: 512 };

function seededRng(seed: number): () => number {
  let state = seed >>> 0;
  return () => {
    state = (state * 1664525 + 1013904223) >>> 0;
    return state / 2 ** 32;
  };
}

/** A context that accepts every call and does nothing — measures our own work. */
function noopContext(): CanvasRenderingContext2D {
  const gradient = { addColorStop: () => {} };
  return new Proxy({} as Record<string, unknown>, {
    get: (_t, property: string) => () => {
      if (property.startsWith('create')) return gradient;
      if (property === 'measureText') return { width: 8 };
      return undefined;
    },
    set: () => true,
  }) as unknown as CanvasRenderingContext2D;
}

const ctx = noopContext();
const factory: CanvasFactory = (width, height) =>
  ({ width, height, getContext: () => noopContext() }) as unknown as OffscreenCanvas;

function trafficWith(cars: number): Traffic {
  const t = new Traffic({ rng: seededRng(1) });
  t.target = cars;
  for (let step = 0; step < 240; step += 1) t.step(1 / 60, VIEW); // settle into traffic
  return t;
}

const COUNTS = [40, 80, 140];
const TRAFFIC = new Map(COUNTS.map((count) => [count, trafficWith(count)]));
const clouds = new Clouds({ rng: seededRng(2) });
clouds.update(0, VIEW);

boxplot(() => {
  summary(() => {
    for (const count of COUNTS) {
      const t = TRAFFIC.get(count) as Traffic;
      bench(`Traffic.step · ${count} cars`, () => t.step(1 / 60, VIEW)).gc('inner');
    }
    for (const [name, look] of [
      ['day', DAY],
      ['night', NIGHT],
    ] as const) {
      const r = new Renderer(look, factory);
      const t = TRAFFIC.get(80) as Traffic;
      r.draw(ctx, VIEW, t, clouds); // paint the tiles once
      bench(`Renderer.draw · 80 cars · ${name}`, () => r.draw(ctx, VIEW, t, clouds)).gc('inner');
    }

    // A tile is 512 device px; at DPR 2 that is 256 world px. The rectangle
    // moves per iteration so nothing is hoisted or cached across runs.
    let n = 0;
    const tile = (): Viewport => {
      n += 1;
      return { left: VIEW.left + (n % 5) * 256, top: VIEW.top + ((n >> 3) % 3) * 256, width: 256, height: 256 };
    };
    const ground = groundPainter(NIGHT);
    const buildings = buildingPainter(NIGHT);
    const decks = deckPainter(DAY, 2);
    bench('tile · ground', () => ground(ctx, tile())).gc('inner');
    bench('tile · buildings', () => buildings(ctx, tile())).gc('inner');
    bench('tile · viaducts', () => decks(ctx, DECKS)).gc('inner');
  });
});

await run();
