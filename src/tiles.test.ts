import { afterEach, describe, expect, it } from 'bun:test';

import type { Viewport } from './drive';
import { type Ctx2D, defaultCanvasFactory, LAP, type Painter, TILE, TileLayer } from './tiles';

interface Call {
  name: string;
  args: unknown[];
}

function recorder(): { ctx: Ctx2D; calls: Call[] } {
  const calls: Call[] = [];
  const ctx = new Proxy({} as Record<string, unknown>, {
    get: (_t, name: string) => {
      return (...args: unknown[]) => {
        calls.push({ name, args });
      };
    },
    set: () => true,
  }) as unknown as Ctx2D;
  return { ctx, calls };
}

class FakeCanvas {
  static made: FakeCanvas[] = [];
  readonly rec = recorder();
  constructor(
    readonly width: number,
    readonly height: number,
  ) {
    FakeCanvas.made.push(this);
  }
  getContext(): Ctx2D {
    return this.rec.ctx;
  }
}

const factory = (w: number, h: number) => new FakeCanvas(w, h) as unknown as HTMLCanvasElement;
const view = (left: number, top: number, width = 400, height = 300): Viewport => ({
  left,
  top,
  width,
  height,
});

/** A painter that records the rectangles asked of it. */
function painterOf(draws = true): { painter: Painter; rects: Viewport[] } {
  const rects: Viewport[] = [];
  return {
    rects,
    painter: (_c, rect) => {
      rects.push(rect);
      return draws;
    },
  };
}

/** A clock that never runs out the budget unless told to. */
const frozen = (): (() => number) => () => 0;

afterEach(() => {
  FakeCanvas.made = [];
});

describe('TileLayer', () => {
  it('paints the tiles under the view once, then only blits them', () => {
    const { painter, rects } = painterOf();
    const layer = new TileLayer(painter, factory, true, frozen());
    const { ctx, calls } = recorder();
    layer.blit(ctx, view(0, 0, 400, 300), -1);
    // a negative budget and a frozen clock: nothing is painted ahead.
    expect(layer.painted).toBe(1);
    expect(calls.filter((c) => c.name === 'drawImage')).toHaveLength(1);
    layer.blit(ctx, view(0, 0, 400, 300), -1);
    expect(layer.painted).toBe(1);
    expect(calls.filter((c) => c.name === 'drawImage')).toHaveLength(2);
    // A tile is painted one lap past its right and bottom edges.
    expect(rects[0]).toEqual({ left: 0, top: 0, width: TILE + LAP, height: TILE + LAP });
  });

  it('blits each tile at its offset from the view corner', () => {
    const layer = new TileLayer(painterOf().painter, factory, true, frozen());
    const { ctx, calls } = recorder();
    // 100 px in, 50 px down; spans tiles 0..1 across and 0 down.
    layer.blit(ctx, view(100, 50, 600, 300), -1);
    const draws = calls.filter((c) => c.name === 'drawImage').map((c) => [c.args[1], c.args[2]]);
    expect(draws).toEqual([
      [-100, -50],
      [TILE - 100, -50],
    ]);
  });

  it('draws in device pixels, resetting the transform around the blit', () => {
    const layer = new TileLayer(painterOf().painter, factory, true, frozen());
    const { ctx, calls } = recorder();
    layer.blit(ctx, view(0, 0, 100, 100), -1);
    const names = calls.map((c) => c.name);
    expect(names[0]).toBe('save');
    expect(calls[1]).toEqual({ name: 'setTransform', args: [1, 0, 0, 1, 0, 0] });
    expect(names.at(-1)).toBe('restore');
  });

  it('paints negative tile coordinates too', () => {
    const { painter, rects } = painterOf();
    const layer = new TileLayer(painter, factory, true, frozen());
    layer.blit(recorder().ctx, view(-10, -10, 100, 100), -1);
    expect(rects.map((r) => [r.left, r.top])).toContainEqual([-TILE, -TILE]);
    expect(rects.map((r) => [r.left, r.top])).toContainEqual([0, 0]);
  });

  it('paints the tile in world coordinates of its own rectangle', () => {
    const { painter } = painterOf();
    const layer = new TileLayer(painter, factory, true, frozen());
    layer.blit(recorder().ctx, view(TILE, 0, 100, 100), -1);
    const tile = FakeCanvas.made[0] as FakeCanvas;
    const transform = tile.rec.calls.filter((c) => c.name === 'setTransform').at(-1);
    expect(transform?.args).toEqual([1, 0, 0, 1, -TILE, -0]);
  });

  it('drops tiles the camera has left and reuses their canvases', () => {
    const layer = new TileLayer(painterOf().painter, factory, true, frozen());
    const { ctx } = recorder();
    layer.blit(ctx, view(0, 0, 100, 100), -1);
    expect(layer.live).toBe(1);
    // Three tiles away: tile (0,0) is beyond the one-tile margin and is dropped,
    // its canvas going to the pool.
    layer.blit(ctx, view(TILE * 3, 0, 100, 100), -1);
    expect(layer.live).toBe(1);
    const made = FakeCanvas.made.length;
    expect(made).toBe(2);
    layer.blit(ctx, view(TILE * 6, 0, 100, 100), -1);
    expect(layer.live).toBe(1);
    expect(FakeCanvas.made).toHaveLength(made); // the pooled canvas was reused
  });

  it('keeps tiles inside the one-tile margin around the view', () => {
    const layer = new TileLayer(painterOf().painter, factory, true, frozen());
    const { ctx } = recorder();
    layer.blit(ctx, view(0, 0, 100, 100), 1e9);
    // Everything in the 3×3 ring is painted ahead (clock is frozen, budget huge).
    expect(layer.live).toBe(9);
    layer.blit(ctx, view(TILE, 0, 100, 100), -1);
    // Columns -1..2 are now relevant; column -1 left the ring, 2 is new but not yet painted.
    expect(layer.live).toBeGreaterThanOrEqual(6);
    expect(layer.live).toBeLessThanOrEqual(9);
  });

  it('keeps no canvas for an empty tile of a transparent layer', () => {
    const { painter } = painterOf(false);
    const layer = new TileLayer(painter, factory, false, frozen());
    const { ctx, calls } = recorder();
    layer.blit(ctx, view(0, 0, 100, 100), 1e9);
    expect(layer.painted).toBe(9);
    expect(layer.live).toBe(0);
    expect(calls.filter((c) => c.name === 'drawImage')).toHaveLength(0);
    // The emptiness is remembered: nothing is painted again.
    layer.blit(ctx, view(0, 0, 100, 100), 1e9);
    expect(layer.painted).toBe(9);
    // Empty tiles hand their canvas back, so only one canvas was ever needed.
    expect(FakeCanvas.made).toHaveLength(1);
  });

  it('keeps an empty tile of an opaque layer (it is the backdrop)', () => {
    const layer = new TileLayer(painterOf(false).painter, factory, true, frozen());
    layer.blit(recorder().ctx, view(0, 0, 100, 100), -1);
    expect(layer.live).toBe(1);
  });

  it('asks for an alpha channel only on transparent layers', () => {
    const seen: unknown[] = [];
    const create = (w: number, h: number) => {
      const c = new FakeCanvas(w, h);
      c.getContext = ((_k: string, o: unknown) => {
        seen.push(o);
        return c.rec.ctx;
      }) as never;
      return c as unknown as HTMLCanvasElement;
    };
    new TileLayer(painterOf().painter, create, true, frozen()).blit(
      recorder().ctx,
      view(0, 0, 9, 9),
      -1,
    );
    new TileLayer(painterOf().painter, create, false, frozen()).blit(
      recorder().ctx,
      view(0, 0, 9, 9),
      -1,
    );
    expect(seen).toEqual([{ alpha: false }, { alpha: true }]);
  });

  it('throws when a canvas has no 2D context', () => {
    const create = () => ({ getContext: () => null }) as unknown as HTMLCanvasElement;
    const layer = new TileLayer(painterOf().painter, create, true, frozen());
    expect(() => layer.blit(recorder().ctx, view(0, 0, 10, 10), 0)).toThrow(/2D context/);
  });

  it('respects the paint-ahead budget', () => {
    const { painter } = painterOf();
    let t = 0;
    // Every clock read costs 1 ms.
    const layer = new TileLayer(painter, factory, true, () => (t += 1));
    layer.blit(recorder().ctx, view(0, 0, 100, 100), 3);
    // One tile on demand, then ahead only while the clock is within 3 ms of the start.
    expect(layer.painted).toBeGreaterThan(1);
    expect(layer.painted).toBeLessThan(9);
    const after = layer.painted;
    layer.blit(recorder().ctx, view(0, 0, 100, 100), 1e9);
    expect(layer.painted).toBe(9);
    expect(after).toBeLessThan(layer.painted);
  });

  it('paints the tiles under the view even with no budget at all', () => {
    const { painter } = painterOf();
    const layer = new TileLayer(painter, factory, true, frozen());
    layer.blit(recorder().ctx, view(0, 0, TILE * 2, TILE), -1);
    expect(layer.painted).toBe(2);
  });

  it('repaint() paints every tile again, with the new painter, reusing canvases', () => {
    const first = painterOf();
    const second = painterOf();
    const layer = new TileLayer(first.painter, factory, true, frozen());
    const { ctx } = recorder();
    layer.blit(ctx, view(0, 0, 100, 100), -1);
    const made = FakeCanvas.made.length;
    layer.repaint(second.painter);
    expect(layer.live).toBe(0);
    layer.blit(ctx, view(0, 0, 100, 100), -1);
    expect(first.rects).toHaveLength(1);
    expect(second.rects).toHaveLength(1);
    expect(FakeCanvas.made).toHaveLength(made);
  });

  it('repaint() without a painter keeps the old one', () => {
    const p = painterOf();
    const layer = new TileLayer(p.painter, factory, true, frozen());
    const { ctx } = recorder();
    layer.blit(ctx, view(0, 0, 100, 100), -1);
    layer.repaint();
    layer.blit(ctx, view(0, 0, 100, 100), -1);
    expect(p.rects).toHaveLength(2);
  });

  it('repaint() keeps at most a dozen canvases for reuse', () => {
    const layer = new TileLayer(painterOf().painter, factory, true, frozen());
    const { ctx } = recorder();
    layer.blit(ctx, view(0, 0, TILE * 6, TILE * 4), 1e9);
    const made = FakeCanvas.made.length;
    expect(made).toBeGreaterThan(12);
    layer.repaint();
    layer.blit(ctx, view(0, 0, TILE * 6, TILE * 4), 1e9);
    // 12 came from the pool; the rest had to be made again.
    expect(FakeCanvas.made.length).toBe(made + (made - 12));
  });

  it('setDpr() repaints at the new density and scales tiles by it', () => {
    const p = painterOf();
    const layer = new TileLayer(p.painter, factory, true, frozen());
    const { ctx } = recorder();
    layer.blit(ctx, view(0, 0, 100, 100), -1);
    layer.setDpr(1); // same: no-op
    expect(layer.live).toBe(1);
    layer.setDpr(2);
    expect(layer.live).toBe(0);
    layer.blit(ctx, view(0, 0, 100, 100), -1);
    expect(p.rects.at(-1)).toEqual({
      left: 0,
      top: 0,
      width: (TILE + LAP) / 2,
      height: (TILE + LAP) / 2,
    });
    const tile = FakeCanvas.made.at(-1) as FakeCanvas;
    expect(tile.rec.calls.filter((c) => c.name === 'setTransform').at(-1)?.args).toEqual([
      2, 0, 0, 2, -0, -0,
    ]);
  });

  it('at dpr 2 a view covers twice the device pixels, so more tiles', () => {
    const p = painterOf();
    const layer = new TileLayer(p.painter, factory, true, frozen());
    layer.setDpr(2);
    layer.blit(recorder().ctx, view(0, 0, TILE, TILE / 2), -1);
    expect(layer.painted).toBe(2);
  });

  it('clear() forgets every tile and every pooled canvas', () => {
    const layer = new TileLayer(painterOf().painter, factory, true, frozen());
    const { ctx } = recorder();
    layer.blit(ctx, view(0, 0, 100, 100), -1);
    layer.clear();
    expect(layer.live).toBe(0);
    layer.blit(ctx, view(0, 0, 100, 100), -1);
    expect(FakeCanvas.made).toHaveLength(2);
  });
});

describe('defaultCanvasFactory', () => {
  const g = globalThis as Record<string, unknown>;
  const had = { off: 'OffscreenCanvas' in g, doc: 'document' in g };
  const off = g.OffscreenCanvas;
  const doc = g.document;
  afterEach(() => {
    if (had.off) g.OffscreenCanvas = off;
    else delete g.OffscreenCanvas;
    if (had.doc) g.document = doc;
    else delete g.document;
  });

  it('prefers OffscreenCanvas', () => {
    g.OffscreenCanvas = FakeCanvas;
    g.document = { createElement: () => ({}) };
    const make = defaultCanvasFactory();
    const c = make?.(10, 20) as unknown as FakeCanvas;
    expect(c).toBeInstanceOf(FakeCanvas);
    expect([c.width, c.height]).toEqual([10, 20]);
  });

  it('falls back to a detached <canvas>', () => {
    delete g.OffscreenCanvas;
    g.document = { createElement: (tag: string) => ({ tag }) };
    const c = defaultCanvasFactory()?.(30, 40) as unknown as {
      tag: string;
      width: number;
      height: number;
    };
    expect(c).toEqual({ tag: 'canvas', width: 30, height: 40 });
  });

  it('returns null where there is neither', () => {
    delete g.OffscreenCanvas;
    delete g.document;
    expect(defaultCanvasFactory()).toBeNull();
  });

  it('returns null when document cannot create elements', () => {
    delete g.OffscreenCanvas;
    g.document = {};
    expect(defaultCanvasFactory()).toBeNull();
  });
});
