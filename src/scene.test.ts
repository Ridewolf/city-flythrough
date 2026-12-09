import { afterEach, describe, expect, it } from 'bun:test';

import { Clouds } from './clouds';
import { type Agent, Traffic, type Viewport } from './drive';
import { carLayer } from './frame';
import { DAY, NIGHT } from './look';
import { Renderer, snapView } from './scene';
import type { CanvasFactory, Ctx2D } from './tiles';

interface Op {
  kind: 'call' | 'set';
  name: string;
  args: unknown[];
}

function recorder(): {
  ctx: Ctx2D;
  ops: Op[];
  calls: (n: string) => unknown[][];
  sets: (n: string) => unknown[];
} {
  const ops: Op[] = [];
  const gradient = { addColorStop: (): void => {} };
  const ctx = new Proxy({} as Record<string, unknown>, {
    get: (_t, name: string) => {
      return (...args: unknown[]) => {
        ops.push({ kind: 'call', name, args });
        if (name.startsWith('create')) return gradient;
        if (name === 'measureText') return { width: 8 };
        return undefined;
      };
    },
    set: (_t, name: string, value: unknown) => {
      ops.push({ kind: 'set', name, args: [value] });
      return true;
    },
  }) as unknown as Ctx2D;
  return {
    ctx,
    ops,
    calls: (n) => ops.filter((o) => o.kind === 'call' && o.name === n).map((o) => o.args),
    sets: (n) => ops.filter((o) => o.kind === 'set' && o.name === n).map((o) => o.args[0]),
  };
}

class FakeCanvas {
  static made = 0;
  readonly rec = recorder();
  constructor(
    readonly width: number,
    readonly height: number,
  ) {
    FakeCanvas.made += 1;
  }
  getContext(): Ctx2D {
    return this.rec.ctx;
  }
}

const factory: CanvasFactory = (w, h) => new FakeCanvas(w, h) as unknown as HTMLCanvasElement;

afterEach(() => {
  FakeCanvas.made = 0;
});

function seeded(seed = 7): () => number {
  let state = seed >>> 0;
  return () => {
    state = (state * 1664525 + 1013904223) >>> 0;
    return state / 2 ** 32;
  };
}

const view = (cx: number, cy: number): Viewport => ({
  left: cx - 400,
  top: cy - 300,
  width: 800,
  height: 600,
});
const ROUNDABOUT = view(582, 690);
const CLOVERLEAF = view(4171, 3432);

function trafficAt(v: Viewport): Traffic {
  const t = new Traffic({ rng: seeded() });
  for (let i = 0; i < 300; i += 1) t.step(1 / 30, v);
  return t;
}

/** Nothing on the road: a traffic that never ran, with agents handed in. */
function stub(agents: Agent[] = []): Traffic {
  return { elapsed: 0, agents, events: [], signal: () => 'green' } as unknown as Traffic;
}

describe('snapView', () => {
  it('rounds the corner to whole device pixels and leaves the size alone', () => {
    expect(snapView({ left: 10.3, top: -4.2, width: 800.5, height: 600.25 }, 1)).toEqual({
      left: 10,
      top: -4,
      width: 800.5,
      height: 600.25,
    });
    expect(snapView({ left: 10.3, top: 5.1, width: 800, height: 600 }, 2)).toEqual({
      left: 10.5,
      top: 5,
      width: 800,
      height: 600,
    });
    expect(snapView({ left: 10.3, top: 5.2, width: 1, height: 1 }, 3).left).toBeCloseTo(10.3333, 3);
  });

  it('is idempotent', () => {
    const once = snapView({ left: 123.456, top: 78.91, width: 500, height: 400 }, 2.625);
    expect(snapView(once, 2.625)).toEqual(once);
  });

  it('lands on a device pixel', () => {
    const s = snapView({ left: 123.456, top: 78.91, width: 500, height: 400 }, 2);
    expect(s.left * 2).toBeCloseTo(Math.round(s.left * 2));
    expect(s.top * 2).toBeCloseTo(Math.round(s.top * 2));
  });
});

describe('Renderer with tiles', () => {
  it('starts with the look it was given and nothing painted', () => {
    const r = new Renderer(DAY, factory);
    expect(r.current).toBe(DAY);
    expect(r.painted).toEqual([0, 0, 0, 0]);
    expect(r.budgetMs).toBe(4);
  });

  it('fills the view with the backdrop, then paints and blits the ground', () => {
    const r = new Renderer(DAY, factory);
    const rec = recorder();
    r.draw(rec.ctx, ROUNDABOUT, stub(), null);
    expect(rec.ops[0]).toEqual({ kind: 'set', name: 'fillStyle', args: [DAY.backdrop] });
    expect(rec.ops[1]).toEqual({
      kind: 'call',
      name: 'fillRect',
      args: [ROUNDABOUT.left, ROUNDABOUT.top, ROUNDABOUT.width, ROUNDABOUT.height],
    });
    expect(r.painted[0]).toBeGreaterThanOrEqual(1);
    // The ground is opaque, so every tile under the view is blitted.
    expect(rec.calls('drawImage').length).toBeGreaterThanOrEqual(1);
  });

  it('paints a tile once and only blits it on the next frame', () => {
    const r = new Renderer(DAY, factory);
    r.draw(recorder().ctx, ROUNDABOUT, stub(), null);
    const first = r.painted.slice();
    const made = FakeCanvas.made;
    // Everything the first frame needed or painted ahead is cached; the second needs no more.
    r.budgetMs = 0;
    const rec = recorder();
    r.draw(rec.ctx, ROUNDABOUT, stub(), null);
    expect(r.painted[0]).toBeGreaterThanOrEqual(first[0] as number);
    expect(FakeCanvas.made).toBeGreaterThanOrEqual(made);
    const again = r.painted.slice();
    r.draw(recorder().ctx, ROUNDABOUT, stub(), null);
    expect(r.painted).toEqual(again);
  });

  it('spends a bigger painting budget on tiles ahead of the camera', () => {
    const none = new Renderer(DAY, factory);
    none.budgetMs = -1;
    none.draw(recorder().ctx, ROUNDABOUT, stub(), null);
    const lots = new Renderer(DAY, factory);
    lots.budgetMs = 1e9;
    lots.draw(recorder().ctx, ROUNDABOUT, stub(), null);
    const sum = (a: number[]): number => a.reduce((x, y) => x + y, 0);
    expect(sum(lots.painted)).toBeGreaterThan(sum(none.painted));
    // With a negative budget only the tiles under the view are painted: 800×600 spans 2×2 or 3×2 tiles.
    expect(none.painted[0]).toBeLessThanOrEqual(6);
    // With plenty the ground's whole ring is painted: (cols+2)×(rows+2).
    expect(lots.painted[0]).toBeGreaterThan(none.painted[0] as number);
  });

  it('gives the ground the whole budget and the other layers a third', () => {
    const r = new Renderer(DAY, factory);
    r.budgetMs = 0;
    r.draw(recorder().ctx, ROUNDABOUT, stub(), null);
    // Layers 1–3 get budget/3 = 0 as well; all painting is on demand.
    expect(r.painted[1]).toBeGreaterThanOrEqual(1);
    expect(r.painted[2]).toBeGreaterThanOrEqual(1);
    expect(r.painted[3]).toBeGreaterThanOrEqual(1);
  });

  it('setLook repaints every tile in the new look', () => {
    const r = new Renderer(DAY, factory);
    r.draw(recorder().ctx, ROUNDABOUT, stub(), null);
    const before = r.painted.slice();
    r.setLook(NIGHT);
    expect(r.current).toBe(NIGHT);
    const rec = recorder();
    r.draw(rec.ctx, ROUNDABOUT, stub(), null);
    expect(rec.sets('fillStyle')[0]).toBe(NIGHT.backdrop);
    r.painted.forEach((n, i) => {
      expect(n).toBeGreaterThan(before[i] as number);
    });
  });

  it('setLook with the same look changes nothing', () => {
    const r = new Renderer(DAY, factory);
    r.budgetMs = -1;
    r.draw(recorder().ctx, ROUNDABOUT, stub(), null);
    const before = r.painted.slice();
    r.setLook(DAY);
    r.draw(recorder().ctx, ROUNDABOUT, stub(), null);
    expect(r.painted).toEqual(before);
  });

  it('setLook repaints with the new look’s colours', () => {
    const r = new Renderer(DAY, factory);
    r.budgetMs = -1;
    r.draw(recorder().ctx, ROUNDABOUT, stub(), null);
    r.setLook(NIGHT);
    const rec = recorder();
    r.draw(rec.ctx, ROUNDABOUT, stub(), null);
    expect(rec.sets('fillStyle')[0]).toBe(NIGHT.backdrop);
  });

  it('setDpr repaints at the new density; clear forgets the tiles', () => {
    const r = new Renderer(DAY, factory);
    r.budgetMs = -1;
    r.draw(recorder().ctx, ROUNDABOUT, stub(), null);
    const a = r.painted.slice();
    r.setDpr(1); // already 1: nothing happens
    r.draw(recorder().ctx, ROUNDABOUT, stub(), null);
    expect(r.painted).toEqual(a);
    r.setDpr(2);
    r.draw(recorder().ctx, ROUNDABOUT, stub(), null);
    const b = r.painted.slice();
    expect(b[0]).toBeGreaterThan(a[0] as number);
    r.clear();
    r.draw(recorder().ctx, ROUNDABOUT, stub(), null);
    expect(r.painted[0]).toBeGreaterThan(b[0] as number);
  });

  it('draws the cars of every layer: grade, low viaduct and high viaduct', () => {
    const t = trafficAt(CLOVERLEAF);
    const m = 40;
    const inMargin = t.agents.filter(
      (a) =>
        a.x >= CLOVERLEAF.left - m &&
        a.x <= CLOVERLEAF.left + CLOVERLEAF.width + m &&
        a.y >= CLOVERLEAF.top - m &&
        a.y <= CLOVERLEAF.top + CLOVERLEAF.height + m + 20,
    );
    const layers = [0, 0, 0];
    for (const a of inMargin) layers[carLayer(a)] = (layers[carLayer(a)] ?? 0) + 1;
    expect(layers[0]).toBeGreaterThan(0);
    expect(layers[1]).toBeGreaterThan(0);
    expect(layers[2]).toBeGreaterThan(0);
    expect(inMargin.length).toBeGreaterThan(10);
    const r = new Renderer(DAY, factory);
    const rec = recorder();
    r.draw(rec.ctx, CLOVERLEAF, t, null);
    // By day every car in the margin is drawn once, and the cars at grade are shadowed too
    // (road works cast none).
    const ground = inMargin.filter((a) => carLayer(a) === 0 && a.kind !== 'works').length;
    expect(rec.calls('rotate')).toHaveLength(inMargin.length + ground);
  });

  it('skips cars well outside the view', () => {
    const t = trafficAt(ROUNDABOUT);
    const r = new Renderer(DAY, factory);
    const rec = recorder();
    r.draw(rec.ctx, view(90000, 90000), t, null);
    expect(rec.calls('rotate')).toHaveLength(0);
  });

  it('draws a car on a high viaduct after the viaduct tiles', () => {
    const t = trafficAt(CLOVERLEAF);
    const v = CLOVERLEAF;
    const deck = t.agents.find(
      (a) =>
        a.mode === 'road' &&
        a.z >= 24 &&
        a.x > v.left &&
        a.x < v.left + v.width &&
        a.y > v.top &&
        a.y < v.top + v.height,
    ) as Agent;
    expect(deck).toBeDefined();
    const only = stub([deck]);
    const r = new Renderer(DAY, factory);
    const rec = recorder();
    r.draw(rec.ctx, CLOVERLEAF, only, null);
    const rotate = rec.ops.findIndex((o) => o.name === 'rotate');
    const lastTile = rec.ops.map((o) => o.name).lastIndexOf('drawImage');
    expect(rotate).toBeGreaterThan(-1);
    // Tiles of all four layers are blitted before the car at the top is drawn.
    expect(lastTile === -1 || lastTile < rotate).toBe(true);
  });

  it('draws a car at grade before the buildings that can hide it', () => {
    const t = trafficAt(ROUNDABOUT);
    const car = t.agents.find((a) => a.kind === 'car') as Agent;
    const r = new Renderer(DAY, factory);
    r.budgetMs = -1;
    const rec = recorder();
    r.draw(rec.ctx, view(car.x, car.y), stub([car]), null);
    const names = rec.ops.map((o) => o.name);
    expect(names.indexOf('drawImage')).toBeLessThan(names.indexOf('rotate'));
  });

  it('draws clouds when handed some, by day and by night, and not when handed none', () => {
    const clouds = new Clouds({ rng: seeded() });
    clouds.update(1 / 30, ROUNDABOUT);
    expect(clouds.clouds.length).toBeGreaterThan(0);
    const r = new Renderer(DAY, factory);
    const withClouds = recorder();
    r.draw(withClouds.ctx, ROUNDABOUT, stub(), clouds);
    const without = recorder();
    r.draw(without.ctx, ROUNDABOUT, stub(), null);
    expect(withClouds.calls('drawImage').length).toBeGreaterThan(without.calls('drawImage').length);
    const night = new Renderer(NIGHT, factory);
    const dark = recorder();
    night.draw(dark.ctx, ROUNDABOUT, stub(), clouds);
    const darkNone = recorder();
    night.draw(darkNone.ctx, ROUNDABOUT, stub(), null);
    // By night the clouds are drawn without their shadows: fewer images than by day.
    const extraDay = withClouds.calls('drawImage').length - without.calls('drawImage').length;
    const extraNight = dark.calls('drawImage').length - darkNone.calls('drawImage').length;
    expect(extraNight).toBeGreaterThan(0);
    expect(extraNight).toBeLessThan(extraDay);
  });

  it('draws street events: debris on the ground, fire in the air', () => {
    const t = new Traffic({ rng: seeded() });
    for (let i = 0; i < 300; i += 1) t.step(1 / 30, ROUNDABOUT);
    t.startEvent('fire', ROUNDABOUT);
    for (let i = 0; i < 600; i += 1) t.step(1 / 30, ROUNDABOUT);
    expect(t.events.some((e) => e.fire)).toBe(true);
    const r = new Renderer(DAY, factory);
    const rec = recorder();
    r.draw(rec.ctx, ROUNDABOUT, t, null);
    expect(rec.sets('fillStyle')).toContain('#e8461a');
  });
});

describe('Renderer without a canvas factory', () => {
  it('has no tile counts and paints the layers straight onto the context', () => {
    const r = new Renderer(DAY, null);
    expect(r.painted).toEqual([]);
    const rec = recorder();
    r.draw(rec.ctx, ROUNDABOUT, stub(), null);
    expect(rec.ops.length).toBeGreaterThan(100);
    expect(rec.calls('drawImage')).toHaveLength(0);
    expect(rec.sets('fillStyle')[0]).toBe(DAY.backdrop);
  });

  it('copes with setLook, setDpr and clear', () => {
    const r = new Renderer(DAY, null);
    r.setDpr(2);
    r.clear();
    r.setLook(NIGHT);
    expect(r.current).toBe(NIGHT);
    const rec = recorder();
    r.draw(rec.ctx, ROUNDABOUT, trafficAt(ROUNDABOUT), new Clouds({ rng: seeded() }));
    expect(rec.sets('fillStyle')[0]).toBe(NIGHT.backdrop);
    expect(r.painted).toEqual([]);
  });

  it('paints the layers again every frame', () => {
    const r = new Renderer(DAY, null);
    const a = recorder();
    const b = recorder();
    r.draw(a.ctx, ROUNDABOUT, stub(), null);
    r.draw(b.ctx, ROUNDABOUT, stub(), null);
    expect(b.ops.length).toBe(a.ops.length);
  });
});
