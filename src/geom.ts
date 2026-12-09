/**
 * Small plane-geometry kit for the street network: polylines walked by arc
 * length, Bezier sampling, segment intersection, polygon tests and oriented
 * rectangles. Pure functions over plain numbers; nothing here allocates more
 * than its result.
 */

export interface Pt {
  x: number;
  y: number;
}

/** A polyline with cumulative lengths, walkable by distance. */
export interface Line {
  /** Points, at least two. */
  pts: Pt[];
  /** `cum[n]` = length from `pts[0]` to `pts[n]`. */
  cum: number[];
  len: number;
}

export function makeLine(pts: Pt[]): Line {
  const cum = [0];
  for (let n = 1; n < pts.length; n += 1) {
    const a = pts[n - 1] as Pt;
    const b = pts[n] as Pt;
    cum.push((cum[n - 1] as number) + Math.hypot(b.x - a.x, b.y - a.y));
  }
  return { pts, cum, len: cum[cum.length - 1] as number };
}

/** Index of the segment holding distance `s` (clamped). */
function segAt(l: Line, s: number): number {
  const { cum } = l;
  let lo = 0;
  let hi = cum.length - 2;
  while (lo < hi) {
    const mid = (lo + hi + 1) >> 1;
    if ((cum[mid] as number) <= s) lo = mid;
    else hi = mid - 1;
  }
  return lo;
}

/** Point and unit tangent at distance `s` along the line (clamped to its ends). */
export function walk(l: Line, s: number): { x: number; y: number; tx: number; ty: number } {
  const d = Math.max(0, Math.min(l.len, s));
  const n = segAt(l, d);
  const a = l.pts[n] as Pt;
  const b = l.pts[n + 1] as Pt;
  const seg = (l.cum[n + 1] as number) - (l.cum[n] as number) || 1;
  const t = (d - (l.cum[n] as number)) / seg;
  return {
    x: a.x + (b.x - a.x) * t,
    y: a.y + (b.y - a.y) * t,
    tx: (b.x - a.x) / seg,
    ty: (b.y - a.y) / seg,
  };
}

/** Quadratic Bezier a → b bowed through control point c, as `n` segments. */
export function quad(a: Pt, c: Pt, b: Pt, n: number): Pt[] {
  const out: Pt[] = [];
  for (let k = 0; k <= n; k += 1) {
    const t = k / n;
    const u = 1 - t;
    out.push({
      x: u * u * a.x + 2 * u * t * c.x + t * t * b.x,
      y: u * u * a.y + 2 * u * t * c.y + t * t * b.y,
    });
  }
  return out;
}

/** Cubic Bezier sampled as `n` segments. */
export function cubic(p0: Pt, p1: Pt, p2: Pt, p3: Pt, n: number): Pt[] {
  const out: Pt[] = [];
  for (let k = 0; k <= n; k += 1) {
    const t = k / n;
    const u = 1 - t;
    const a = u * u * u;
    const b = 3 * u * u * t;
    const c = 3 * u * t * t;
    const d = t * t * t;
    out.push({
      x: a * p0.x + b * p1.x + c * p2.x + d * p3.x,
      y: a * p0.y + b * p1.y + c * p2.y + d * p3.y,
    });
  }
  return out;
}

/** Sub-polyline between distances `s0 < s1`. */
export function slice(l: Line, s0: number, s1: number): Pt[] {
  const a = walk(l, s0);
  const b = walk(l, s1);
  const out: Pt[] = [{ x: a.x, y: a.y }];
  for (let n = 1; n < l.pts.length - 1; n += 1) {
    const c = l.cum[n] as number;
    if (c > s0 && c < s1) out.push(l.pts[n] as Pt);
  }
  out.push({ x: b.x, y: b.y });
  return out;
}

/**
 * Where segment p→q crosses segment a→b: the parameters along each (both in
 * [0, 1]), or null when they miss or run parallel.
 */
export function cross(p: Pt, q: Pt, a: Pt, b: Pt): { t: number; u: number } | null {
  const rx = q.x - p.x;
  const ry = q.y - p.y;
  const sx = b.x - a.x;
  const sy = b.y - a.y;
  const den = rx * sy - ry * sx;
  if (Math.abs(den) < 1e-9) return null;
  const t = ((a.x - p.x) * sy - (a.y - p.y) * sx) / den;
  const u = ((a.x - p.x) * ry - (a.y - p.y) * rx) / den;
  if (t < 0 || t > 1 || u < 0 || u > 1) return null;
  return { t, u };
}

/** Even–odd point-in-polygon. */
export function inside(poly: readonly Pt[], x: number, y: number): boolean {
  let hit = false;
  for (let n = 0, m = poly.length - 1; n < poly.length; m = n, n += 1) {
    const a = poly[n] as Pt;
    const b = poly[m] as Pt;
    if (a.y > y !== b.y > y && x < ((b.x - a.x) * (y - a.y)) / (b.y - a.y) + a.x) hit = !hit;
  }
  return hit;
}

/** Squared distance from (x, y) to segment a→b. */
export function segDist2(x: number, y: number, a: Pt, b: Pt): number {
  const dx = b.x - a.x;
  const dy = b.y - a.y;
  const l2 = dx * dx + dy * dy;
  const t = l2 ? Math.max(0, Math.min(1, ((x - a.x) * dx + (y - a.y) * dy) / l2)) : 0;
  const ex = a.x + dx * t - x;
  const ey = a.y + dy * t - y;
  return ex * ex + ey * ey;
}

/** Distance from (x, y) to a polyline, with the distance along it of the nearest point. */
export function nearestOn(l: Line, x: number, y: number): { d: number; s: number } {
  let best = Number.POSITIVE_INFINITY;
  let bestS = 0;
  for (let n = 0; n < l.pts.length - 1; n += 1) {
    const a = l.pts[n] as Pt;
    const b = l.pts[n + 1] as Pt;
    const dx = b.x - a.x;
    const dy = b.y - a.y;
    const l2 = dx * dx + dy * dy;
    const t = l2 ? Math.max(0, Math.min(1, ((x - a.x) * dx + (y - a.y) * dy) / l2)) : 0;
    const ex = a.x + dx * t - x;
    const ey = a.y + dy * t - y;
    const d2 = ex * ex + ey * ey;
    if (d2 < best) {
      best = d2;
      bestS = (l.cum[n] as number) + t * Math.sqrt(l2);
    }
  }
  return { d: Math.sqrt(best), s: bestS };
}

/** Axis-aligned bounds of a point list, grown by `pad`. */
export function bounds(
  pts: readonly Pt[],
  pad = 0,
): { x0: number; y0: number; x1: number; y1: number } {
  let x0 = Number.POSITIVE_INFINITY;
  let y0 = Number.POSITIVE_INFINITY;
  let x1 = Number.NEGATIVE_INFINITY;
  let y1 = Number.NEGATIVE_INFINITY;
  for (const p of pts) {
    if (p.x < x0) x0 = p.x;
    if (p.y < y0) y0 = p.y;
    if (p.x > x1) x1 = p.x;
    if (p.y > y1) y1 = p.y;
  }
  return { x0: x0 - pad, y0: y0 - pad, x1: x1 + pad, y1: y1 + pad };
}

/**
 * An oriented rectangle: centre, unit axis `u` (its "width" direction), half
 * extents. Buildings and lots are these.
 */
export interface Rect {
  cx: number;
  cy: number;
  ux: number;
  uy: number;
  hw: number;
  hh: number;
}

/** Corners of an oriented rectangle, clockwise on screen. */
export function corners(r: Rect): Pt[] {
  const vx = -r.uy;
  const vy = r.ux;
  const ax = r.ux * r.hw;
  const ay = r.uy * r.hw;
  const bx = vx * r.hh;
  const by = vy * r.hh;
  return [
    { x: r.cx - ax - bx, y: r.cy - ay - by },
    { x: r.cx + ax - bx, y: r.cy + ay - by },
    { x: r.cx + ax + bx, y: r.cy + ay + by },
    { x: r.cx - ax + bx, y: r.cy - ay + by },
  ];
}

/** Separating-axis overlap test for two oriented rectangles, with a margin. */
export function overlaps(a: Rect, b: Rect, margin = 0): boolean {
  const axes: Array<[number, number]> = [
    [a.ux, a.uy],
    [-a.uy, a.ux],
    [b.ux, b.uy],
    [-b.uy, b.ux],
  ];
  const dx = b.cx - a.cx;
  const dy = b.cy - a.cy;
  for (const [x, y] of axes) {
    const ra = a.hw * Math.abs(a.ux * x + a.uy * y) + a.hh * Math.abs(-a.uy * x + a.ux * y);
    const rb = b.hw * Math.abs(b.ux * x + b.uy * y) + b.hh * Math.abs(-b.uy * x + b.ux * y);
    if (Math.abs(dx * x + dy * y) > ra + rb + margin) return false;
  }
  return true;
}

/** Signed area (positive = clockwise on a y-down screen). */
export function area(poly: readonly Pt[]): number {
  let s = 0;
  for (let n = 0, m = poly.length - 1; n < poly.length; m = n, n += 1) {
    const a = poly[m] as Pt;
    const b = poly[n] as Pt;
    s += a.x * b.y - b.x * a.y;
  }
  return s / 2;
}

/**
 * Where height goes on screen: a point `h` px above the ground is drawn at
 * (x + LIFT.x·h, y + LIFT.y·h). The volume look leans everything up and a
 * little to the left; cars on a viaduct move with its deck.
 */
export const LIFT: Readonly<Pt> = { x: -0.2, y: -0.5 };
