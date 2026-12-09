import { afterEach, describe, expect, it } from 'bun:test';

import { type CanvasFactory, defaultCanvasFactory, RasterCache, type RasterCanvas } from './raster';
import {
  drawStaticLayer,
  PALETTE_DARK,
  PALETTE_LIGHT,
  renderFrame,
  type Scene,
  snapView,
} from './render';
import { CLOUD_SHAPES, type Cloud, Sky } from './sky';
import { TrafficSim, type Viewport } from './traffic';

/** Deterministic LCG so runs are reproducible. */
function seededRng(seed: number): () => number {
  let state = seed >>> 0;
  return () => {
    state = (state * 1664525 + 1013904223) >>> 0;
    return state / 2 ** 32;
  };
}

interface Call {
  name: string;
  args: unknown[];
}

/** A context that records method calls and property writes instead of drawing. */
function recordingContext(): {
  ctx: CanvasRenderingContext2D;
  calls: Call[];
  sets: Map<string, unknown[]>;
} {
  const calls: Call[] = [];
  const sets = new Map<string, unknown[]>();
  const gradient = { addColorStop: (): void => {} };
  const ctx = new Proxy({} as Record<string, unknown>, {
    get: (_target, property: string) => {
      return (...args: unknown[]) => {
        calls.push({ name: property, args });
        if (property.startsWith('create')) return gradient;
        return undefined;
      };
    },
    set: (_target, property: string, value: unknown) => {
      const list = sets.get(property) ?? [];
      list.push(value);
      sets.set(property, list);
      return true;
    },
  }) as unknown as CanvasRenderingContext2D;
  return { ctx, calls, sets };
}

interface FakeCanvas {
  width: number;
  height: number;
  calls: Call[];
  sets: Map<string, unknown[]>;
  options: unknown;
}

/** A canvas factory whose canvases record what is drawn into them. */
function fakeFactory(): { create: CanvasFactory; made: FakeCanvas[] } {
  const made: FakeCanvas[] = [];
  const create: CanvasFactory = (width, height) => {
    const { ctx, calls, sets } = recordingContext();
    const canvas: FakeCanvas & { getContext: (kind: string, options: unknown) => unknown } = {
      width,
      height,
      calls,
      sets,
      options: undefined,
      getContext: (_kind, options) => {
        canvas.options = options;
        return ctx;
      },
    };
    made.push(canvas);
    return canvas as unknown as RasterCanvas;
  };
  return { create, made };
}

function blits(calls: readonly Call[]): Array<[number, number]> {
  return calls
    .filter((call) => call.name === 'drawImage' && call.args.length === 3)
    .map((call) => [call.args[1] as number, call.args[2] as number]);
}

const VIEW: Viewport = { left: 1003.5, top: -207.25, width: 900, height: 600 };

function buildScene(seed: number, view: Viewport): Scene {
  const sim = new TrafficSim({ rng: seededRng(seed) });
  for (let i = 0; i < 30; i += 1) sim.agents.push(sim.makeAgent(view));
  for (let step = 0; step < 90; step += 1) sim.step(1 / 30, view);
  const sky = new Sky({ rng: seededRng(seed + 1) });
  sky.populate(view, 6);
  return {
    agents: sim.agents,
    incidents: sim.incidents,
    clouds: sky.clouds,
    aircraft: null,
    elapsed: sim.elapsed,
  };
}

describe('RasterCache tiles', () => {
  it('covers the whole view with tiles blitted at whole device pixels', () => {
    for (const dpr of [1, 1.5, 2, 3]) {
      const { create } = fakeFactory();
      const cache = new RasterCache({ createCanvas: create, tileSize: 256, prefetchPerFrame: 0 });
      cache.setDpr(dpr);
      const target = recordingContext();
      const view = snapView(VIEW, dpr);
      cache.blitStatic(target.ctx, PALETTE_DARK, view);

      const positions = blits(target.calls);
      expect(positions.length).toBe(cache.tileCount);
      for (const [x, y] of positions) {
        expect(Number.isInteger(x)).toBe(true);
        expect(Number.isInteger(y)).toBe(true);
      }
      // The union of the blitted tiles spans the canvas, edge to edge.
      const xs = positions.map(([x]) => x);
      const ys = positions.map(([, y]) => y);
      expect(Math.min(...xs)).toBeLessThanOrEqual(0);
      expect(Math.min(...ys)).toBeLessThanOrEqual(0);
      expect(Math.max(...xs) + 256).toBeGreaterThanOrEqual(view.width * dpr);
      expect(Math.max(...ys) + 256).toBeGreaterThanOrEqual(view.height * dpr);
      // …with no gaps: every column and row of tiles is a whole step apart.
      const columns = [...new Set(xs)].sort((a, b) => a - b);
      for (let n = 1; n < columns.length; n += 1) {
        expect((columns[n] as number) - (columns[n - 1] as number)).toBe(256);
      }
    }
  });

  it('rounds the blit offsets itself when handed an unsnapped camera', () => {
    const { create } = fakeFactory();
    const cache = new RasterCache({ createCanvas: create, prefetchPerFrame: 0 });
    cache.setDpr(1.5);
    const target = recordingContext();
    cache.blitStatic(target.ctx, PALETTE_DARK, { ...VIEW, left: 10.3, top: -4.45 });
    for (const [x, y] of blits(target.calls)) {
      expect(Number.isInteger(x)).toBe(true);
      expect(Number.isInteger(y)).toBe(true);
    }
  });

  it('draws a tile once and reuses it while the camera stays over it', () => {
    const { create, made } = fakeFactory();
    const cache = new RasterCache({ createCanvas: create, prefetchPerFrame: 0 });
    const target = recordingContext();
    cache.blitStatic(target.ctx, PALETTE_DARK, VIEW);
    const canvasesAfterFirst = made.length;
    const fillsAfterFirst = made.reduce((sum, c) => sum + c.calls.length, 0);

    for (let n = 1; n <= 5; n += 1) {
      cache.blitStatic(target.ctx, PALETTE_DARK, { ...VIEW, left: VIEW.left + n * 0.5 });
    }
    expect(made.length).toBe(canvasesAfterFirst);
    // At most one new column can come into view over 2.5 px — not a redraw.
    const fillsAfter = made.reduce((sum, c) => sum + c.calls.length, 0);
    expect(fillsAfter).toBeLessThan(fillsAfterFirst * 1.5);
    // Tiles are opaque, which lets the browser skip blending them.
    expect(made.every((c) => (c.options as { alpha: boolean }).alpha === false)).toBe(true);
  });

  it('draws the ring just outside the view ahead of need, a few tiles per frame', () => {
    const { create } = fakeFactory();
    const cache = new RasterCache({ createCanvas: create, tileSize: 256, prefetchPerFrame: 2 });
    const target = recordingContext();
    cache.blitStatic(target.ctx, PALETTE_DARK, VIEW);
    const visible = blits(target.calls).length;
    expect(cache.tileCount).toBe(visible + 2);

    for (let frame = 0; frame < 40; frame += 1) {
      cache.blitStatic(recordingContext().ctx, PALETTE_DARK, VIEW);
    }
    // Every ring tile is there now, and nothing beyond it.
    const columns = Math.ceil(VIEW.width / 256) + 1;
    const rows = Math.ceil(VIEW.height / 256) + 1;
    expect(cache.tileCount).toBeLessThanOrEqual((columns + 2) * (rows + 2));
    expect(cache.tileCount).toBeGreaterThan(visible);
  });

  it('drops tiles the camera has left behind, so memory stays flat', () => {
    const { create, made } = fakeFactory();
    const cache = new RasterCache({ createCanvas: create, prefetchPerFrame: 2 });
    let peak = 0;
    for (let step = 0; step < 400; step += 1) {
      cache.blitStatic(recordingContext().ctx, PALETTE_DARK, {
        ...VIEW,
        left: VIEW.left + step * 40,
        top: VIEW.top + step * 25,
      });
      peak = Math.max(peak, cache.tileCount);
    }
    const columns = Math.ceil(VIEW.width / 256) + 1;
    const rows = Math.ceil(VIEW.height / 256) + 1;
    expect(peak).toBeLessThanOrEqual((columns + 2) * (rows + 2));
    // Released canvases are reused, not reallocated for every new tile.
    expect(made.length).toBeLessThan(peak + 30);
  });

  it('starts over when the palette or the pixel ratio changes', () => {
    const { create } = fakeFactory();
    const cache = new RasterCache({ createCanvas: create, prefetchPerFrame: 0 });
    cache.blitStatic(recordingContext().ctx, PALETTE_DARK, VIEW);
    expect(cache.tileCount).toBeGreaterThan(0);

    const light = recordingContext();
    cache.blitStatic(light.ctx, PALETTE_LIGHT, VIEW);
    // Redrawn in the new palette: the ground colour of every fresh tile.
    expect(cache.tileCount).toBe(blits(light.calls).length);

    cache.setDpr(2);
    expect(cache.dpr).toBe(2);
    expect(cache.tileCount).toBe(0);
    cache.setDpr(2); // same ratio — nothing to do
    cache.setDpr(0); // nonsense — ignored
    cache.setDpr(Number.NaN);
    expect(cache.dpr).toBe(2);
  });

  it('refuses a canvas without a 2D context instead of drawing nowhere', () => {
    const cache = new RasterCache({
      createCanvas: () => ({ getContext: () => null }) as unknown as RasterCanvas,
    });
    expect(() => cache.blitStatic(recordingContext().ctx, PALETTE_DARK, VIEW)).toThrow(
      /2D context/,
    );
  });
});

describe('RasterCache sprites', () => {
  it('paints one arrow sprite per colour, glow included', () => {
    const { create, made } = fakeFactory();
    const cache = new RasterCache({ createCanvas: create });
    cache.setDpr(1.5);
    const first = cache.arrowSprite('#34d399');
    expect(cache.arrowSprite('#34d399')).toBe(first);
    cache.arrowSprite('#38bdf8');
    expect(made).toHaveLength(2);

    const canvas = made[0] as FakeCanvas;
    expect(canvas.width % 2).toBe(0); // centre on a pixel corner
    expect(first.half * 2 * 1.5).toBeCloseTo(canvas.width);
    expect(canvas.sets.get('shadowBlur')).toEqual([9]);
  });

  it('paints a cloud once, and again only when the sky recycles it', () => {
    const { create, made } = fakeFactory();
    const cache = new RasterCache({ createCanvas: create });
    cache.setDpr(2);
    const cloud: Cloud = { x: 10, y: 20, r: 60, vx: 8, alpha: 0.7, shape: 2 };

    const sprite = cache.cloudSprite(cloud, PALETTE_DARK);
    expect(cache.cloudSprite(cloud, PALETTE_DARK)).toBe(sprite);
    expect(made).toHaveLength(1);
    const gradients = (made[0] as FakeCanvas).calls.filter(
      (call) => call.name === 'createRadialGradient',
    );
    expect(gradients).toHaveLength(CLOUD_SHAPES[2]?.length ?? -1);

    // The sprite's rectangle contains every blob of the shape.
    for (const [ox, oy, rf] of CLOUD_SHAPES[2] ?? []) {
      expect(sprite.x).toBeLessThanOrEqual((ox - rf) * cloud.r);
      expect(sprite.y).toBeLessThanOrEqual((oy - rf) * cloud.r);
      expect(sprite.x + sprite.width).toBeGreaterThanOrEqual((ox + rf) * cloud.r);
      expect(sprite.y + sprite.height).toBeGreaterThanOrEqual((oy + rf) * cloud.r);
    }

    // Drifting doesn't touch the sprite; being recycled into a new cloud does,
    // and reuses the same canvas.
    cloud.x += 50;
    expect(cache.cloudSprite(cloud, PALETTE_DARK)).toBe(sprite);
    // Any one of size, opacity or silhouette changing is a different cloud.
    let previous = sprite;
    for (const change of [{ r: 90 }, { alpha: 0.55 }, { shape: 5 }]) {
      Object.assign(cloud, change);
      const recycled = cache.cloudSprite(cloud, PALETTE_DARK);
      expect(recycled).not.toBe(previous);
      expect(recycled.canvas).toBe(sprite.canvas);
      previous = recycled;
    }
    const recycled = previous;
    expect(made).toHaveLength(1);

    // A new palette repaints it in the new colours.
    expect(cache.cloudSprite(cloud, PALETTE_LIGHT)).not.toBe(recycled);
  });
});

describe('renderFrame with a cache', () => {
  it('never blurs on the visible canvas — the glow comes from the sprite', () => {
    const { create } = fakeFactory();
    const cache = new RasterCache({ createCanvas: create });
    const target = recordingContext();
    renderFrame(target.ctx, PALETTE_DARK, VIEW, buildScene(3, VIEW), cache);
    expect(target.sets.get('shadowBlur')).toBeUndefined();
    expect(target.calls.some((call) => call.name === 'createRadialGradient')).toBe(false);
    expect(target.calls.filter((call) => call.name === 'drawImage').length).toBeGreaterThan(30);
  });

  it('leaves the context stack balanced', () => {
    const { create } = fakeFactory();
    const cache = new RasterCache({ createCanvas: create });
    const target = recordingContext();
    const scene: Scene = {
      ...buildScene(5, VIEW),
      aircraft: { kind: 'heli', x: 100, y: 80, vx: 90, vy: 2, rotor: 0.4 },
    };
    renderFrame(target.ctx, PALETTE_LIGHT, VIEW, scene, cache);
    const saves = target.calls.filter((call) => call.name === 'save').length;
    const restores = target.calls.filter((call) => call.name === 'restore').length;
    expect(saves).toBe(restores);
  });

  it('draws cars and city from the same snapped camera', () => {
    const { create } = fakeFactory();
    const cache = new RasterCache({ createCanvas: create, prefetchPerFrame: 0 });
    cache.setDpr(2);
    const target = recordingContext();
    renderFrame(target.ctx, PALETTE_DARK, VIEW, buildScene(8, VIEW), cache);
    const world = target.calls.find(
      (call) => call.name === 'setTransform' && call.args[0] === 2 && call.args[3] === 2,
    );
    if (!world) throw new Error('expected the world transform to be set');
    const snapped = snapView(VIEW, 2);
    expect(world.args[4]).toBe(-snapped.left * 2);
    expect(world.args[5]).toBe(-snapped.top * 2);
  });
});

describe('drawStaticLayer', () => {
  it('pins the centre-line dashes to the world, not to the camera', () => {
    // The dashes used to start at the viewport's edge, so they slid along the
    // road with the camera instead of scrolling with it — and two tiles would
    // disagree about where a dash falls.
    const starts = new Set<number>();
    for (const top of [0, 7.5, 133.25, -401]) {
      const { ctx, calls } = recordingContext();
      drawStaticLayer(ctx, PALETTE_DARK, { left: 0, top, width: 300, height: 200 });
      expect(calls.find((call) => call.name === 'setLineDash')?.args[0]).toEqual([9, 9]);
      for (const call of calls) {
        if (call.name !== 'moveTo') continue;
        const [x, y] = call.args as [number, number];
        if (x % 170 === 0 && y < top) starts.add(((y % 18) + 18) % 18);
      }
    }
    expect([...starts]).toEqual([0]);
  });
});

describe('snapView', () => {
  it('moves the camera onto whole device pixels and keeps the size', () => {
    for (const dpr of [1, 1.25, 2, 3]) {
      const v = snapView(VIEW, dpr);
      expect(Number.isInteger(Math.round(v.left * dpr * 1e9) / 1e9)).toBe(true);
      expect(Math.abs(v.left - VIEW.left)).toBeLessThanOrEqual(0.5 / dpr);
      expect(v.width).toBe(VIEW.width);
      expect(v.height).toBe(VIEW.height);
      expect(snapView(v, dpr)).toEqual(v);
    }
  });
});

describe('defaultCanvasFactory', () => {
  const g = globalThis as { OffscreenCanvas?: unknown; document?: unknown };
  const originalOffscreen = g.OffscreenCanvas;
  const originalDocument = g.document;
  afterEach(() => {
    if (originalOffscreen === undefined) delete g.OffscreenCanvas;
    else g.OffscreenCanvas = originalOffscreen;
    if (originalDocument === undefined) delete g.document;
    else g.document = originalDocument;
  });

  it('is null where there is no canvas at all', () => {
    delete g.OffscreenCanvas;
    delete g.document;
    expect(defaultCanvasFactory()).toBeNull();
  });

  it('prefers OffscreenCanvas', () => {
    g.OffscreenCanvas = class {
      constructor(
        readonly width: number,
        readonly height: number,
      ) {}
    };
    const canvas = defaultCanvasFactory()?.(30, 20) as unknown as { width: number };
    expect(canvas.width).toBe(30);
  });

  it('falls back to a detached <canvas>', () => {
    delete g.OffscreenCanvas;
    g.document = { createElement: () => ({ width: 0, height: 0 }) };
    const canvas = defaultCanvasFactory()?.(40, 10) as unknown as { width: number; height: number };
    expect(canvas).toEqual({ width: 40, height: 10 });
  });
});
