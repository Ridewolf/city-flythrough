import { describe, expect, it } from 'bun:test';

import { CLOUD_SHAPES, type Cloud, Clouds, shadowOffset } from './clouds';
import type { Viewport } from './drive';
import { LIFT } from './geom';

function seeded(seed = 7): () => number {
  let state = seed >>> 0;
  return () => {
    state = (state * 1664525 + 1013904223) >>> 0;
    return state / 2 ** 32;
  };
}

const VIEW: Viewport = { left: 1000, top: 2000, width: 800, height: 600 };

/** Does any part of the cloud or of its shadow overlap the view? Mirrors the module's own extent. */
function touches(c: Cloud, sun: { x: number; y: number }, v: Viewport): boolean {
  const o = shadowOffset(c, sun);
  const e = c.r * 1.9;
  const x0 = Math.min(c.x, c.x + o.x) - e;
  const x1 = Math.max(c.x, c.x + o.x) + e;
  const y0 = Math.min(c.y, c.y + o.y) - e;
  const y1 = Math.max(c.y, c.y + o.y) + e;
  return x1 > v.left && x0 < v.left + v.width && y1 > v.top && y0 < v.top + v.height;
}

describe('Clouds', () => {
  it('shadowOffset scales with altitude and follows the sun', () => {
    const c = { x: 0, y: 0, r: 50, alt: 100, shape: 0, alpha: 1 };
    const sun = { x: 0.55, y: 0.32 };
    expect(shadowOffset(c, sun)).toEqual({ x: (0.55 - LIFT.x) * 100, y: (0.32 - LIFT.y) * 100 });
    const higher = shadowOffset({ ...c, alt: 200 }, sun);
    expect(higher.x).toBeCloseTo(2 * shadowOffset(c, sun).x);
  });

  it('target grows with the view and with density, and is 0 for no density', () => {
    const base = new Clouds({ rng: seeded() });
    const small = base.target({ ...VIEW, width: 400, height: 300 });
    const large = base.target({ ...VIEW, width: 1600, height: 1200 });
    expect(large).toBeGreaterThan(small);
    const dense = new Clouds({ rng: seeded(), density: 2 });
    expect(dense.target(VIEW)).toBe(Math.round(2 * ((1280 * 1080) / 140_000)));
    expect(new Clouds({ density: 0 }).target(VIEW)).toBe(0);
  });

  it('seeds the sky on the first frame, in and around the view', () => {
    const c = new Clouds({ rng: seeded() });
    c.update(1 / 30, VIEW);
    expect(c.clouds.length).toBe(c.target(VIEW));
    for (const cl of c.clouds) {
      expect(cl.x).toBeGreaterThan(VIEW.left - 400);
      expect(cl.x).toBeLessThan(VIEW.left + VIEW.width + 400);
    }
  });

  it('gives each cloud a known shape, size and altitude', () => {
    const c = new Clouds({ rng: seeded(3) });
    c.update(1 / 30, VIEW);
    for (const cl of c.clouds) {
      expect(cl.shape).toBeGreaterThanOrEqual(0);
      expect(cl.shape).toBeLessThan(CLOUD_SHAPES.length);
      expect(cl.r).toBeGreaterThanOrEqual(46);
      expect(cl.r).toBeLessThanOrEqual(116);
      expect(cl.alt).toBeGreaterThanOrEqual(70);
      expect(cl.alt).toBeLessThanOrEqual(130);
      expect(cl.alpha).toBeGreaterThanOrEqual(0.65);
      expect(cl.alpha).toBeLessThanOrEqual(1);
    }
  });

  it('spawns nothing at all with zero density', () => {
    const c = new Clouds({ rng: seeded(), density: 0 });
    for (let n = 0; n < 50; n += 1) c.update(1 / 30, VIEW);
    expect(c.clouds).toHaveLength(0);
  });

  it('drifts every cloud with the wind', () => {
    const c = new Clouds({ rng: seeded(), wind: { x: 10, y: -4 } });
    c.update(1 / 30, VIEW);
    const first = c.clouds[0] as Cloud;
    const { x, y } = first;
    c.update(2, VIEW);
    expect(first.x).toBeCloseTo(x + 20);
    expect(first.y).toBeCloseTo(y - 8);
  });

  it('never lets a new cloud or its shadow appear inside a still view', () => {
    const c = new Clouds({ rng: seeded(11) });
    c.update(1 / 30, VIEW);
    const known = new Set<Cloud>(c.clouds);
    let spawned = 0;
    for (let n = 0; n < 4000; n += 1) {
      c.update(0.5, VIEW);
      for (const cl of c.clouds) {
        if (known.has(cl)) continue;
        known.add(cl);
        spawned += 1;
        // It appears already drifted by one step; allow that sliver.
        const probe = { ...cl, x: cl.x - c.wind.x * 0.5, y: cl.y - c.wind.y * 0.5 };
        expect(touches(probe, c.sun, VIEW)).toBe(false);
      }
    }
    expect(spawned).toBeGreaterThan(5);
  });

  it('never lets a new cloud appear inside a moving view either', () => {
    const c = new Clouds({ rng: seeded(5) });
    const view = { ...VIEW };
    c.update(1 / 30, view);
    const known = new Set<Cloud>(c.clouds);
    let spawned = 0;
    for (let n = 0; n < 3000; n += 1) {
      view.left += 40;
      view.top -= 10;
      c.update(0.25, view);
      for (const cl of c.clouds) {
        if (known.has(cl)) continue;
        known.add(cl);
        spawned += 1;
        const probe = { ...cl, x: cl.x - c.wind.x * 0.25, y: cl.y - c.wind.y * 0.25 };
        expect(touches(probe, c.sun, view)).toBe(false);
      }
    }
    expect(spawned).toBeGreaterThan(20);
  });

  it('keeps the count at target(view) once settled', () => {
    for (const density of [0.5, 1, 2]) {
      const c = new Clouds({ rng: seeded(9), density });
      for (let n = 0; n < 3000; n += 1) c.update(1 / 30, VIEW);
      const want = c.target(VIEW);
      expect(c.clouds.length).toBeLessThanOrEqual(want);
      expect(c.clouds.length).toBeGreaterThanOrEqual(want - 1);
    }
  });

  it('spawns at most two clouds per frame', () => {
    const c = new Clouds({ rng: seeded(), density: 3 });
    c.update(1 / 30, VIEW);
    // Pretend the sky was lost: the next frame refills only two.
    c.clouds.length = 0;
    c.update(1 / 30, VIEW);
    expect(c.clouds).toHaveLength(2);
  });

  it('lets a cloud go only once it is far outside the view', () => {
    const c = new Clouds({ rng: seeded(), density: 0 });
    c.update(1 / 30, VIEW);
    const near: Cloud = {
      x: VIEW.left - 300,
      y: VIEW.top + 100,
      r: 50,
      alt: 0,
      shape: 0,
      alpha: 1,
    };
    const far: Cloud = { x: VIEW.left - 900, y: VIEW.top + 100, r: 50, alt: 0, shape: 0, alpha: 1 };
    c.clouds.push(near, far);
    c.update(1 / 30, VIEW);
    expect(c.clouds).toContain(near);
    expect(c.clouds).not.toContain(far);
  });

  it('lets go of a cloud that drifts away with the wind', () => {
    const c = new Clouds({ rng: seeded(), density: 0, wind: { x: 100, y: 0 } });
    c.update(1 / 30, VIEW);
    const cl: Cloud = {
      x: VIEW.left + VIEW.width + 300,
      y: VIEW.top,
      r: 50,
      alt: 0,
      shape: 0,
      alpha: 1,
    };
    c.clouds.push(cl);
    let frames = 0;
    while (c.clouds.includes(cl) && frames < 1000) {
      c.update(1 / 30, VIEW);
      frames += 1;
    }
    expect(c.clouds).not.toContain(cl);
    // 300 + 420 - ~(extent) px at 100 px/s: seconds, not frames.
    expect(frames).toBeGreaterThan(30);
  });

  it('keeps a cloud whose shadow, not the cloud, is still near the view', () => {
    const c = new Clouds({ rng: seeded(), density: 0, wind: { x: 0, y: 0 } });
    c.update(1 / 30, VIEW);
    // Far above the view, but a tall cloud throws its shadow down into it.
    const cl: Cloud = {
      x: VIEW.left + 100,
      y: VIEW.top - 600,
      r: 46,
      alt: 1000,
      shape: 0,
      alpha: 1,
    };
    const o = shadowOffset(cl, c.sun);
    expect(o.y).toBeGreaterThan(300);
    c.clouds.push(cl);
    c.update(1 / 30, VIEW);
    expect(c.clouds).toContain(cl);
  });

  it('biases new clouds to the side the camera is heading for', () => {
    const sides = { left: 0, right: 0, top: 0, bottom: 0 };
    const c = new Clouds({ rng: seeded(21), wind: { x: 0, y: 0 } });
    const view = { ...VIEW };
    c.update(1 / 30, view);
    const known = new Set<Cloud>(c.clouds);
    for (let n = 0; n < 1500; n += 1) {
      view.left += 12; // 360 px/s to the right
      c.update(1 / 30, view);
      for (const cl of c.clouds) {
        if (known.has(cl)) continue;
        known.add(cl);
        if (cl.x > view.left + view.width) sides.right += 1;
        else if (cl.x < view.left) sides.left += 1;
        else if (cl.y < view.top) sides.top += 1;
        else sides.bottom += 1;
      }
    }
    const total = sides.left + sides.right + sides.top + sides.bottom;
    expect(total).toBeGreaterThan(30);
    expect(sides.right / total).toBeGreaterThan(0.6);
  });

  it('biases them upward when the camera heads up the map', () => {
    const c = new Clouds({ rng: seeded(22), wind: { x: 0, y: 0 } });
    const view = { ...VIEW };
    c.update(1 / 30, view);
    const known = new Set<Cloud>(c.clouds);
    let above = 0;
    let total = 0;
    for (let n = 0; n < 1500; n += 1) {
      view.top -= 12;
      c.update(1 / 30, view);
      for (const cl of c.clouds) {
        if (known.has(cl)) continue;
        known.add(cl);
        total += 1;
        if (cl.y < view.top) above += 1;
      }
    }
    expect(total).toBeGreaterThan(30);
    expect(above / total).toBeGreaterThan(0.6);
  });

  it('biases them to the left and below for those headings', () => {
    for (const [dx, dy, test] of [
      [-12, 0, (cl: Cloud, v: Viewport) => cl.x < v.left],
      [0, 12, (cl: Cloud, v: Viewport) => cl.y > v.top + v.height],
    ] as const) {
      const c = new Clouds({ rng: seeded(23), wind: { x: 0, y: 0 } });
      const view = { ...VIEW };
      c.update(1 / 30, view);
      const known = new Set<Cloud>(c.clouds);
      let hit = 0;
      let total = 0;
      for (let n = 0; n < 1500; n += 1) {
        view.left += dx;
        view.top += dy;
        c.update(1 / 30, view);
        for (const cl of c.clouds) {
          if (known.has(cl)) continue;
          known.add(cl);
          total += 1;
          if (test(cl, view)) hit += 1;
        }
      }
      expect(total).toBeGreaterThan(30);
      expect(hit / total).toBeGreaterThan(0.6);
    }
  });

  it('shed() drops off-view clouds down to the count asked for and keeps those in view', () => {
    const c = new Clouds({ rng: seeded(), density: 0 });
    c.update(1 / 30, VIEW);
    const mk = (x: number, y: number): Cloud => ({ x, y, r: 50, alt: 0, shape: 0, alpha: 1 });
    const inView = mk(VIEW.left + 400, VIEW.top + 300);
    const off1 = mk(VIEW.left - 300, VIEW.top);
    const off2 = mk(VIEW.left + VIEW.width + 300, VIEW.top);
    c.clouds.push(inView, off1, off2);
    c.shed(VIEW, 2);
    expect(c.clouds).toEqual([inView, off1]);
    c.shed(VIEW, 0);
    expect(c.clouds).toEqual([inView]);
  });

  it('shed() does nothing when already at or under the count', () => {
    const c = new Clouds({ rng: seeded(), density: 0 });
    const off: Cloud = { x: VIEW.left - 500, y: VIEW.top, r: 50, alt: 0, shape: 0, alpha: 1 };
    c.clouds.push(off);
    c.shed(VIEW, 1);
    expect(c.clouds).toEqual([off]);
  });

  it('uses Math.random when given no rng', () => {
    const c = new Clouds();
    c.update(1 / 30, VIEW);
    expect(c.clouds.length).toBe(c.target(VIEW));
  });

  it('ignores a zero time step for the camera speed', () => {
    const c = new Clouds({ rng: seeded() });
    c.update(1 / 30, VIEW);
    expect(() => c.update(0, { ...VIEW, left: VIEW.left + 50 })).not.toThrow();
  });
});
