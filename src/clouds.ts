/**
 * Clouds: world-anchored, drifting with the wind, high above the city. A cloud
 * (and its shadow on the ground) comes into being only outside the frame and
 * is let go only once both have left it, so nothing pops in or out on screen.
 */
import type { Viewport } from './drive';
import { LIFT } from './geom';

export interface Cloud {
  /** Where it is drawn (its ground point lifted by its height). */
  x: number;
  y: number;
  /** Radius of the silhouette, px. */
  r: number;
  /** Height above the ground, px: sets where its shadow falls. */
  alt: number;
  shape: number;
  alpha: number;
}

/** Silhouettes — each a list of [dx, dy, radiusFactor] blobs. */
export const CLOUD_SHAPES: ReadonlyArray<ReadonlyArray<readonly [number, number, number]>> = [
  [
    [0, 0, 1],
    [-0.5, 0.18, 0.7],
    [0.55, 0.12, 0.75],
    [0.1, -0.22, 0.6],
  ], // classic puff
  [
    [-0.9, 0, 0.55],
    [-0.3, -0.05, 0.7],
    [0.3, 0, 0.72],
    [0.95, 0.05, 0.5],
  ], // stratus
  [
    [0, 0.25, 0.85],
    [-0.35, -0.1, 0.7],
    [0.3, -0.05, 0.7],
    [0, -0.45, 0.6],
    [-0.1, -0.8, 0.4],
  ], // cumulus
  [
    [0, 0, 0.55],
    [0.4, 0.08, 0.4],
    [-0.35, 0.05, 0.42],
  ], // small wisp
  [
    [-0.45, 0, 0.85],
    [0.5, 0.05, 0.8],
    [0.05, -0.2, 0.55],
  ], // fat double
  [
    [-1, 0.1, 0.5],
    [-0.4, -0.1, 0.65],
    [0.2, 0.12, 0.7],
    [0.7, -0.05, 0.55],
    [1.15, 0.15, 0.38],
  ], // ragged
  [
    [0, 0.1, 0.9],
    [-0.7, 0.2, 0.55],
    [0.7, 0.2, 0.55],
    [0, -0.35, 0.5],
  ], // flat anvil
  [
    [-0.3, 0, 0.42],
    [0.3, 0, 0.42],
    [0, -0.15, 0.36],
  ], // tiny trio
  [
    [-1.1, 0.05, 0.5],
    [-0.55, -0.05, 0.6],
    [0, 0, 0.7],
    [0.55, -0.05, 0.6],
    [1.1, 0.05, 0.5],
  ], // billowing line
  [
    [-0.25, 0.15, 0.9],
    [0.45, -0.05, 0.6],
    [0.85, 0.1, 0.42],
    [-0.7, 0.0, 0.5],
  ], // lopsided heap
];

/** Spawn this far outside the view at least (past the edge of the cloud and its shadow). */
const PAD = 40;
/** Let a cloud go once it is this far outside. */
const DESPAWN = 420;
/** View area per cloud, px² (a 1280 × 800 screen holds about sixteen, as 0.2 did). */
const AREA_PER_CLOUD = 140_000;

/** Where the shadow of a cloud falls, relative to where it is drawn, for a sun direction. */
export function shadowOffset(c: Cloud, sun: { x: number; y: number }): { x: number; y: number } {
  return { x: (sun.x - LIFT.x) * c.alt, y: (sun.y - LIFT.y) * c.alt };
}

/** The rectangle covering a cloud and its shadow. */
function extent(
  c: Cloud,
  sun: { x: number; y: number },
): { x0: number; y0: number; x1: number; y1: number } {
  const o = shadowOffset(c, sun);
  const e = c.r * 1.9;
  return {
    x0: Math.min(c.x, c.x + o.x) - e,
    y0: Math.min(c.y, c.y + o.y) - e,
    x1: Math.max(c.x, c.x + o.x) + e,
    y1: Math.max(c.y, c.y + o.y) + e,
  };
}

function inside(c: Cloud, sun: { x: number; y: number }, v: Viewport, m: number): boolean {
  const b = extent(c, sun);
  return (
    b.x1 > v.left - m &&
    b.x0 < v.left + v.width + m &&
    b.y1 > v.top - m &&
    b.y0 < v.top + v.height + m
  );
}

export interface CloudOptions {
  rng?: () => number;
  /** Clouds per view, as a share of the default density (0 for none). */
  density?: number;
  /** Wind, px/s. */
  wind?: { x: number; y: number };
  /** The sun: where shadows fall per unit of height. */
  sun?: { x: number; y: number };
}

export class Clouds {
  readonly clouds: Cloud[] = [];
  readonly wind: { x: number; y: number };
  readonly sun: { x: number; y: number };
  density: number;
  private readonly rng: () => number;
  private seeded = false;
  private last: Viewport | null = null;
  private vx = 0;
  private vy = 0;

  constructor(options: CloudOptions = {}) {
    this.rng = options.rng ?? Math.random;
    this.density = options.density ?? 1;
    this.wind = options.wind ?? { x: 7, y: 2.5 };
    this.sun = options.sun ?? { x: 0.55, y: 0.32 };
  }

  /** How many the view should hold. */
  target(view: Viewport): number {
    const band = 2 * (PAD + 200);
    return Math.round(
      (((view.width + band) * (view.height + band)) / AREA_PER_CLOUD) * this.density,
    );
  }

  private make(x: number, y: number): Cloud {
    const { rng } = this;
    return {
      x,
      y,
      r: 46 + rng() * 70,
      alt: 70 + rng() * 60,
      shape: Math.floor(rng() * CLOUD_SHAPES.length),
      alpha: 0.65 + rng() * 0.35,
    };
  }

  /** A cloud placed so that neither it nor its shadow touches the view. */
  private spawnOutside(view: Viewport): Cloud | null {
    const { rng } = this;
    // Ahead of where the camera (relative to the wind) is heading, mostly.
    const mx = this.vx - this.wind.x;
    const my = this.vy - this.wind.y;
    for (let tries = 0; tries < 12; tries += 1) {
      const c = this.make(0, 0);
      const span = 260;
      let side: number;
      const sp = Math.hypot(mx, my);
      if (sp > 4 && rng() < 0.8) {
        side = Math.abs(mx) > Math.abs(my) ? (mx > 0 ? 1 : 3) : my > 0 ? 2 : 0;
      } else side = Math.floor(rng() * 4);
      const o = shadowOffset(c, this.sun);
      const e = c.r * 1.9;
      const left = view.left;
      const top = view.top;
      const right = view.left + view.width;
      const bottom = view.top + view.height;
      if (side === 0) {
        c.x = left - span + rng() * (view.width + 2 * span);
        c.y = top - PAD - e - Math.max(0, o.y) - rng() * span;
      } else if (side === 2) {
        c.x = left - span + rng() * (view.width + 2 * span);
        c.y = bottom + PAD + e + Math.max(0, -o.y) + rng() * span;
      } else if (side === 3) {
        c.x = left - PAD - e - Math.max(0, o.x) - rng() * span;
        c.y = top - span + rng() * (view.height + 2 * span);
      } else {
        c.x = right + PAD + e + Math.max(0, -o.x) + rng() * span;
        c.y = top - span + rng() * (view.height + 2 * span);
      }
      if (!inside(c, this.sun, view, PAD * 0.5)) return c;
    }
    return null;
  }

  update(dt: number, view: Viewport): void {
    if (this.last && dt > 0) {
      const k = Math.min(1, dt * 2);
      this.vx += ((view.left - this.last.left) / dt - this.vx) * k;
      this.vy += ((view.top - this.last.top) / dt - this.vy) * k;
    }
    this.last = { ...view };
    const want = this.target(view);
    if (!this.seeded) {
      // The first frame: the sky is already there, in and around the view.
      this.seeded = true;
      for (let n = 0; n < want; n += 1) {
        const m = 300;
        this.clouds.push(
          this.make(
            view.left - m + this.rng() * (view.width + 2 * m),
            view.top - m + this.rng() * (view.height + 2 * m),
          ),
        );
      }
    }
    for (const c of this.clouds) {
      c.x += this.wind.x * dt;
      c.y += this.wind.y * dt;
    }
    for (let n = this.clouds.length - 1; n >= 0; n -= 1) {
      const c = this.clouds[n] as Cloud;
      if (!inside(c, this.sun, view, DESPAWN)) this.clouds.splice(n, 1);
    }
    let budget = 2;
    while (this.clouds.length < want && budget > 0) {
      budget -= 1;
      const c = this.spawnOutside(view);
      if (c) this.clouds.push(c);
    }
  }

  /** Drop clouds outside the view down to `keep` (a slow device). */
  shed(view: Viewport, keep: number): void {
    for (let n = this.clouds.length - 1; n >= 0 && this.clouds.length > keep; n -= 1) {
      if (!inside(this.clouds[n] as Cloud, this.sun, view, 0)) this.clouds.splice(n, 1);
    }
  }
}
