/**
 * The land under the streets: deterministic hashing, smooth noise, districts
 * and rivers. Everything is a pure function of world coordinates, so any part
 * of the endless city can be rebuilt, identically, whenever it comes into view.
 */

/** Deterministic hash of integer coordinates → [0, 1). */
export function hash(x: number, y: number, salt = 0): number {
  let h = (x | 0) * 374761393 + (y | 0) * 668265263 + salt * 2147483647;
  h = (h ^ (h >> 13)) * 1274126177;
  h = h ^ (h >> 16);
  return ((h >>> 0) % 100000) / 100000;
}

const smooth = (t: number): number => t * t * (3 - 2 * t);

/** Smooth value noise in [0, 1): lattice points every `period` units of (x, y). */
export function noise(x: number, y: number, period: number, salt: number): number {
  const u = x / period;
  const v = y / period;
  const x0 = Math.floor(u);
  const y0 = Math.floor(v);
  const fx = smooth(u - x0);
  const fy = smooth(v - y0);
  const a = hash(x0, y0, salt);
  const b = hash(x0 + 1, y0, salt);
  const c = hash(x0, y0 + 1, salt);
  const d = hash(x0 + 1, y0 + 1, salt);
  return a + (b - a) * fx + (c - a) * fy + (a - b - c + d) * fx * fy;
}

/**
 * What a part of town is: towers downtown, mid-rise blocks with courtyards,
 * houses with yards, works and warehouses, parks and fields.
 */
export type District = 'core' | 'mid' | 'homes' | 'works' | 'green';

/** How built-up the land is at (x, y), in [0, 1). */
export function density(x: number, y: number): number {
  return 0.68 * noise(x, y, 2600, 401) + 0.32 * noise(x, y, 900, 402);
}

export function districtAt(x: number, y: number): District {
  const d = density(x, y);
  if (noise(x, y, 2100, 403) > 0.72 && d < 0.56) return 'works';
  if (d > 0.62) return 'core';
  if (d > 0.48) return 'mid';
  if (d > 0.31) return 'homes';
  return 'green';
}

// ── Rivers ─────────────────────────────────────────────────────────────────

/** Rivers run roughly east–west, one every this many px north–south. */
export const RIVER_PERIOD = 4600;
/** Half the width of the water. */
export const RIVER_HALF = 58;

/** Centre line of river `k` at world x. */
export function riverY(x: number, k: number): number {
  return (
    (k + 0.5) * RIVER_PERIOD +
    640 * Math.sin(x / 2100 + k * 1.7) +
    240 * Math.sin(x / 760 + k * 0.9)
  );
}

/** Rivers that could reach the band [top, bottom]. */
export function riversNear(top: number, bottom: number): number[] {
  const out: number[] = [];
  const k0 = Math.floor((top - 1000) / RIVER_PERIOD);
  const k1 = Math.floor((bottom + 1000) / RIVER_PERIOD);
  for (let k = k0; k <= k1; k += 1) out.push(k);
  return out;
}

/** Vertical distance from (x, y) to the nearest river's water edge (negative = in the water). */
export function waterGap(x: number, y: number): number {
  let best = Number.POSITIVE_INFINITY;
  for (const k of riversNear(y, y)) best = Math.min(best, Math.abs(riverY(x, k) - y) - RIVER_HALF);
  return best;
}

// ── Motorways ──────────────────────────────────────────────────────────────

/**
 * Two families of motorways sweep across the city on viaducts: `E` runs
 * roughly east–west (its offset is a y, its parameter t an x), `N` roughly
 * north–south (offset an x, parameter a y).
 */
export type Way = 'E' | 'N';

export const MOTORWAY_GAP: Record<Way, number> = { E: 5600, N: 6800 };
/** How far a motorway strays from its mean line, at most. */
const MOTORWAY_SWAY = 1000;

/** Cross-axis coordinate of motorway (way, k) at parameter t. */
export function motorwayOff(way: Way, k: number, t: number): number {
  return way === 'E'
    ? (k + 0.5) * MOTORWAY_GAP.E +
        700 * Math.sin(t / 3100 + k * 2.3) +
        260 * Math.sin(t / 1250 + k * 1.1)
    : (k + 0.5) * MOTORWAY_GAP.N +
        760 * Math.sin(t / 3500 + k * 1.9) +
        220 * Math.sin(t / 1400 + k * 0.7);
}

export function motorwayPt(way: Way, k: number, t: number): { x: number; y: number } {
  const o = motorwayOff(way, k, t);
  return way === 'E' ? { x: t, y: o } : { x: o, y: t };
}

/** Unit tangent of motorway (way, k) at t, pointing towards growing t. */
export function motorwayDir(way: Way, k: number, t: number): { x: number; y: number } {
  const d = (motorwayOff(way, k, t + 1) - motorwayOff(way, k, t - 1)) / 2;
  const l = Math.hypot(1, d);
  return way === 'E' ? { x: 1 / l, y: d / l } : { x: d / l, y: 1 / l };
}

/** Length along the motorway per unit of t, at t. */
export function motorwayStretch(way: Way, k: number, t: number): number {
  return Math.hypot(1, (motorwayOff(way, k, t + 1) - motorwayOff(way, k, t - 1)) / 2);
}

/** Motorways of a family whose band could reach cross-axis coordinates [lo, hi]. */
export function motorwaysNear(way: Way, lo: number, hi: number): number[] {
  const gap = MOTORWAY_GAP[way];
  const out: number[] = [];
  const k0 = Math.floor((lo - MOTORWAY_SWAY) / gap - 0.5);
  const k1 = Math.ceil((hi + MOTORWAY_SWAY) / gap - 0.5);
  for (let k = k0; k <= k1; k += 1) {
    const mid = (k + 0.5) * gap;
    if (mid + MOTORWAY_SWAY >= lo && mid - MOTORWAY_SWAY <= hi) out.push(k);
  }
  return out;
}

/** Where E-motorway k meets N-motorway m: the t of each there, and the point. */
const meets = new Map<string, { tE: number; tN: number; x: number; y: number }>();

export function motorwayMeet(
  k: number,
  m: number,
): { tE: number; tN: number; x: number; y: number } {
  const key = `${k}:${m}`;
  const hit = meets.get(key);
  if (hit) return hit;
  if (meets.size > 4000) meets.clear();
  let x = (m + 0.5) * MOTORWAY_GAP.N;
  let y = (k + 0.5) * MOTORWAY_GAP.E;
  for (let n = 0; n < 24; n += 1) {
    y = motorwayOff('E', k, x);
    x = motorwayOff('N', m, y);
  }
  const meet = { tE: x, tN: y, x, y };
  meets.set(key, meet);
  return meet;
}

/** Radius of the grounds kept clear around a motorway-to-motorway interchange. */
export const INTERCHANGE_R = 480;

/** The interchange whose grounds hold (x, y), if any. */
export function interchangeAt(
  x: number,
  y: number,
): { k: number; m: number; x: number; y: number } | null {
  for (const k of motorwaysNear('E', y - INTERCHANGE_R, y + INTERCHANGE_R)) {
    for (const m of motorwaysNear('N', x - INTERCHANGE_R, x + INTERCHANGE_R)) {
      const p = motorwayMeet(k, m);
      if (Math.hypot(p.x - x, p.y - y) < INTERCHANGE_R) return { k, m, x: p.x, y: p.y };
    }
  }
  return null;
}
