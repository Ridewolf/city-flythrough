/**
 * The street network: an endless, deterministic road graph.
 *
 * Districts are the cells of a Voronoi diagram over jittered seeds, so they are
 * polygons of every shape (three to eight sides, long and short), and the
 * boulevards between them meet in Y- and X-junctions at uneven angles. Each
 * district lays its own streets by its plan:
 *
 * - `grid` — rectangular blocks, sometimes cut by a diagonal avenue;
 * - `tri` — three families of streets at 60°, triangular blocks;
 * - `radial` — a round district: ring roads around a central circus, avenues
 *   radiating out;
 * - `organic` — an old town of crooked streets, its heart pedestrian-only;
 * - `suburb` — wavy streets, loops and cul-de-sacs;
 * - `works` — big industrial blocks;
 * - `park` — one drive through greenery.
 *
 * Local streets meet the boulevards in T-junctions; where streets from both
 * sides line up, the junction becomes a crossing. Every district is generated
 * from its own seed and its neighbours' seeds only, so any part of the graph
 * can be rebuilt in any order and comes out the same.
 *
 * Ids are stable strings. Junctions: `v:<three seeds>` (where three districts
 * meet), `x:<two seeds>` (two such points too close together, merged),
 * `s:<two seeds>:k` (a street meeting a boulevard), `l:I:J:k` (inside a
 * district). Roads: `a:<two seeds>:k` (boulevard pieces), `e:I:J:k` (streets).
 */
import {
  cross,
  cubic,
  inside,
  type Line,
  makeLine,
  nearestOn,
  type Pt,
  quad as quadPts,
  segDist2,
  slice,
  walk,
} from './geom';
import { type District, districtAt, hash, interchangeAt, waterGap } from './land';

export const LANE_W = 7;
/** Mean spacing of district seeds, px. */
export const DISTRICT = 1000;
const SEED_JITTER = 0.42;
/** Boulevard edges shorter than this collapse into one junction. */
const SHORT_EDGE = 70;
/** Local streets keep this far (along the boulevard) from its ends. */
const CORNER_CLEAR = 70;
/** Two local streets meeting one boulevard from the same side keep this apart. */
const ATTACH_GAP = 46;
/** Streets from opposite sides closer than this along the boulevard meet as one crossing. */
export const MERGE_GAP = 32;

export type RoadKind = 'street' | 'boulevard' | 'motorway' | 'ramp';

export interface Road {
  id: string;
  kind: RoadKind;
  /** Junction ids at the two ends; the line runs a → b. */
  a: string;
  b: string;
  line: Line;
  /** Lanes in each direction (in its one direction, for a one-way road). */
  lanes: number;
  /** One way only, a → b (ramps). */
  oneway: boolean;
  /** Height of the deck above the ground at a and at b (viaducts and ramps). */
  z: [number, number];
  /** A boulevard between districts (vs a street inside one). */
  major: boolean;
  /** Pedestrian-only: drawn, never driven. */
  ped: boolean;
  width: number;
  /** Speed limit, px/s. */
  limit: number;
}

/**
 * How a junction is run. `signal`: lights in two phases. `round`: a roundabout.
 * `yield`: streets give way to the boulevard. `local`: a minor crossing, one car
 * at a time. `bend`: two streets joined at an angle. `end`: a cul-de-sac.
 * `flow`: a motorway diverge or merge, no stopping.
 */
export type Control = 'signal' | 'round' | 'yield' | 'local' | 'bend' | 'end' | 'flow';

export interface Junction {
  id: string;
  x: number;
  y: number;
  roads: string[];
  control: Control;
  /** Roundabout ring radius (0 otherwise). */
  ring: number;
}

export type Plan = 'grid' | 'tri' | 'radial' | 'organic' | 'suburb' | 'works' | 'park';

export interface Face {
  I: number;
  J: number;
  /** Boulevard centre lines around the district, clockwise on screen. */
  poly: Pt[];
  /** The seed. */
  seed: Pt;
  /** Centre of a radial district's rings (null for other plans). */
  hub: Pt | null;
  centre: Pt;
  district: District;
  plan: Plan;
}

// ── seeds and the Voronoi cells ────────────────────────────────────────────

export type Seed = readonly [number, number];

export const cmpSeed = (a: Seed, b: Seed): number => a[0] - b[0] || a[1] - b[1];
export const seedKey = (s: Seed): string => `${s[0]}:${s[1]}`;
export const pairKey = (a: Seed, b: Seed): string =>
  cmpSeed(a, b) <= 0 ? `${seedKey(a)}:${seedKey(b)}` : `${seedKey(b)}:${seedKey(a)}`;
export const sortSeeds = (list: readonly Seed[]): Seed[] => [...list].sort(cmpSeed);

export function seedPoint(I: number, J: number): Pt {
  return {
    x: I * DISTRICT + (hash(I, J, 501) - 0.5) * 2 * SEED_JITTER * DISTRICT,
    y: J * DISTRICT + (hash(I, J, 502) - 0.5) * 2 * SEED_JITTER * DISTRICT,
  };
}

function circumcentre(a: Pt, b: Pt, c: Pt): Pt {
  const d = 2 * (a.x * (b.y - c.y) + b.x * (c.y - a.y) + c.x * (a.y - b.y));
  const a2 = a.x * a.x + a.y * a.y;
  const b2 = b.x * b.x + b.y * b.y;
  const c2 = c.x * c.x + c.y * c.y;
  return {
    x: (a2 * (b.y - c.y) + b2 * (c.y - a.y) + c2 * (a.y - b.y)) / d,
    y: (a2 * (c.x - b.x) + b2 * (a.x - c.x) + c2 * (b.x - a.x)) / d,
  };
}

/** A Voronoi vertex, computed the same way whichever cell asks. */
export function vertexPoint(triple: readonly Seed[]): Pt {
  const [a, b, c] = sortSeeds(triple) as [Seed, Seed, Seed];
  return circumcentre(seedPoint(a[0], a[1]), seedPoint(b[0], b[1]), seedPoint(c[0], c[1]));
}

export interface CellSide {
  nb: Seed;
  /** Voronoi vertices at the start and end of this side (cell order). */
  v0: Seed[];
  v1: Seed[];
}

type Labelled = { x: number; y: number; label: Seed | null };

/** Clip a labelled polygon by the half-plane closer to `p` than to `q`. */
function clipHalf(poly: Labelled[], p: Pt, q: Pt, label: Seed): Labelled[] {
  const nx = q.x - p.x;
  const ny = q.y - p.y;
  const mx = (p.x + q.x) / 2;
  const my = (p.y + q.y) / 2;
  const f = (v: Pt): number => (v.x - mx) * nx + (v.y - my) * ny;
  const out: Labelled[] = [];
  for (let k = 0; k < poly.length; k += 1) {
    const P = poly[k] as Labelled;
    const Q = poly[(k + 1) % poly.length] as Labelled;
    const fp = f(P);
    const fq = f(Q);
    const at = (): Pt => {
      const t = fp / (fp - fq);
      return { x: P.x + (Q.x - P.x) * t, y: P.y + (Q.y - P.y) * t };
    };
    if (fp <= 0) {
      out.push(P);
      if (fq > 0) out.push({ ...at(), label });
    } else if (fq <= 0) {
      out.push({ ...at(), label: P.label });
    }
  }
  return out;
}

const cells = new Map<string, CellSide[]>();

/** The sides of district (I, J)'s Voronoi cell, clockwise. */
export function cellSides(I: number, J: number): CellSide[] {
  const k = `${I}:${J}`;
  const hit = cells.get(k);
  if (hit) return hit;
  if (cells.size > 6000) cells.clear();
  const p = seedPoint(I, J);
  const R = DISTRICT * 3;
  let poly: Labelled[] = [
    { x: p.x - R, y: p.y - R, label: null },
    { x: p.x + R, y: p.y - R, label: null },
    { x: p.x + R, y: p.y + R, label: null },
    { x: p.x - R, y: p.y + R, label: null },
  ];
  for (let di = -2; di <= 2; di += 1) {
    for (let dj = -2; dj <= 2; dj += 1) {
      if (!di && !dj) continue;
      poly = clipHalf(poly, p, seedPoint(I + di, J + dj), [I + di, J + dj]);
    }
  }
  const self: Seed = [I, J];
  const sides: CellSide[] = poly.map((v, n) => {
    const prev = (poly[(n - 1 + poly.length) % poly.length] as Labelled).label as Seed;
    const nb = v.label as Seed;
    const next = (poly[(n + 1) % poly.length] as Labelled).label as Seed;
    return { nb, v0: sortSeeds([self, prev, nb]), v1: sortSeeds([self, nb, next]) };
  });
  cells.set(k, sides);
  return sides;
}

/** The side of cell `a` shared with cell `b`. */
export function sharedSide(a: Seed, b: Seed): CellSide | undefined {
  return cellSides(a[0], a[1]).find((s) => s.nb[0] === b[0] && s.nb[1] === b[1]);
}

function edgeLength(a: Seed, b: Seed): number {
  const side = sharedSide(a, b);
  if (!side) return 0;
  const p = vertexPoint(side.v0);
  const q = vertexPoint(side.v1);
  return Math.hypot(q.x - p.x, q.y - p.y);
}

const isShort = (a: Seed, b: Seed): boolean => edgeLength(a, b) < SHORT_EDGE;

/** Junction id and position for a Voronoi vertex (merged when its edge is tiny). */
export function vertexJunction(triple: readonly Seed[]): { id: string; x: number; y: number } {
  const [a, b, c] = sortSeeds(triple) as [Seed, Seed, Seed];
  for (const [p, q] of [
    [a, b],
    [a, c],
    [b, c],
  ] as Array<[Seed, Seed]>) {
    if (isShort(p, q)) {
      const side = sharedSide(p, q) as CellSide;
      const u = vertexPoint(side.v0);
      const v = vertexPoint(side.v1);
      return { id: `x:${pairKey(p, q)}`, x: (u.x + v.x) / 2, y: (u.y + v.y) / 2 };
    }
  }
  const pt = vertexPoint([a, b, c]);
  return { id: `v:${seedKey(a)}:${seedKey(b)}:${seedKey(c)}`, x: pt.x, y: pt.y };
}

/** Lanes per direction on the boulevard between districts a and b. */
export function boulevardLanes(a: Seed, b: Seed): number {
  const [p, q] = sortSeeds([a, b]) as [Seed, Seed];
  const r = hash(p[0] * 7 + q[0], p[1] * 13 + q[1], 510);
  if (r < 0.3) return 3;
  if (r < 0.85) return 2;
  return 1;
}

/**
 * The boulevard between districts a and b, running from the junction with the
 * smaller id to the larger, gently bowed. Null when the edge collapsed.
 */
export function boulevard(
  a: Seed,
  b: Seed,
): { line: Line; j0: string; j1: string; lanes: number } | null {
  if (isShort(a, b)) return null;
  const side = sharedSide(a, b);
  if (!side) return null;
  let p = vertexJunction(side.v0);
  let q = vertexJunction(side.v1);
  if (p.id === q.id) return null;
  if (p.id > q.id) [p, q] = [q, p];
  const dx = q.x - p.x;
  const dy = q.y - p.y;
  const len = Math.hypot(dx, dy);
  const [s, t] = sortSeeds([a, b]) as [Seed, Seed];
  const bow = (hash(s[0] * 3 + t[0], s[1] * 5 + t[1], 511) - 0.5) * 2 * 0.07 * len;
  const c = { x: (p.x + q.x) / 2 - (dy / len) * bow, y: (p.y + q.y) / 2 + (dx / len) * bow };
  const pts: Pt[] = [];
  for (let k = 0; k <= 10; k += 1) {
    const u = k / 10;
    const w = 1 - u;
    pts.push({
      x: w * w * p.x + 2 * w * u * c.x + u * u * q.x,
      y: w * w * p.y + 2 * w * u * c.y + u * u * q.y,
    });
  }
  return { line: makeLine(pts), j0: p.id, j1: q.id, lanes: boulevardLanes(a, b) };
}

export const roadWidth = (lanes: number): number => lanes * 2 * LANE_W + 4;
export const PED_WIDTH = 9;

export function limitFor(major: boolean, lanes: number): number {
  if (lanes >= 3) return 92;
  if (lanes === 2) return major ? 76 : 64;
  return major ? 56 : 42;
}

// ── a district's own streets (before it meets its neighbours) ──────────────

export interface Boundary {
  poly: Pt[];
  /** Polygon edge index → side index. */
  sideOf: number[];
  /** Per side: the neighbour, and the boulevard's canonical line (null when collapsed). */
  sides: Array<{ nb: Seed; line: Line | null; lanes: number }>;
}

export function boundary(I: number, J: number): Boundary {
  const self: Seed = [I, J];
  const poly: Pt[] = [];
  const sideOf: number[] = [];
  const sides: Boundary['sides'] = [];
  cellSides(I, J).forEach((side, n) => {
    const b = boulevard(self, side.nb);
    sides.push({ nb: side.nb, line: b ? b.line : null, lanes: b ? b.lanes : 0 });
    if (!b) return;
    // Orient the canonical line along this cell's clockwise walk.
    const start = vertexJunction(side.v0);
    const pts = b.j0 === start.id ? b.line.pts : [...b.line.pts].reverse();
    for (let k = 0; k < pts.length - 1; k += 1) {
      poly.push(pts[k] as Pt);
      sideOf.push(n);
    }
  });
  return { poly, sideOf, sides };
}

function centroid(poly: readonly Pt[]): Pt {
  let x = 0;
  let y = 0;
  for (const p of poly) {
    x += p.x;
    y += p.y;
  }
  return { x: x / Math.max(1, poly.length), y: y / Math.max(1, poly.length) };
}

/** A district's plan, re-rolled once when it would repeat its west or north neighbour's. */
function pickPlan(I: number, J: number, d: District): Plan {
  const first = basePlan(hash(I, J, 520), d);
  const west = seedPoint(I - 1, J);
  const north = seedPoint(I, J - 1);
  const same =
    first === basePlan(hash(I - 1, J, 520), districtAt(west.x, west.y)) ||
    first === basePlan(hash(I, J - 1, 520), districtAt(north.x, north.y));
  return same && first !== 'park' ? basePlan(hash(I, J, 521), d) : first;
}

function basePlan(r: number, d: District): Plan {
  switch (d) {
    case 'core':
      if (r < 0.3) return 'grid';
      if (r < 0.5) return 'radial';
      if (r < 0.75) return 'tri';
      return 'organic';
    case 'mid':
      if (r < 0.28) return 'grid';
      if (r < 0.48) return 'tri';
      if (r < 0.68) return 'organic';
      if (r < 0.82) return 'radial';
      return 'suburb';
    case 'homes':
      if (r < 0.58) return 'suburb';
      if (r < 0.8) return 'grid';
      return 'organic';
    case 'works':
      return r < 0.8 ? 'works' : 'tri';
    default:
      return r < 0.65 ? 'park' : 'suburb';
  }
}

export function faceInfo(I: number, J: number): Face {
  const { poly } = boundary(I, J);
  const seed = seedPoint(I, J);
  const district = districtAt(seed.x, seed.y);
  const centre = centroid(poly);
  const plan = pickPlan(I, J, district);
  const hub =
    plan === 'radial'
      ? { x: seed.x * 0.6 + centre.x * 0.4, y: seed.y * 0.6 + centre.y * 0.4 }
      : null;
  return { I, J, poly, seed, hub, centre, district, plan };
}

interface Candidate {
  pts: Pt[];
  culdesac: boolean;
  lanes: number;
  ped: boolean;
}

const unit = (x: number, y: number): Pt => {
  const l = Math.hypot(x, y) || 1;
  return { x: x / l, y: y / l };
};

/** Parallel streets at `angle`, `step` apart, across the whole district (optionally wavy). */
function family(
  o: Pt,
  angle: number,
  step: number,
  offset: number,
  extent: number,
  lanesAt: (k: number) => number,
  wave?: { amp: number; len: number; phase: number },
): Candidate[] {
  const dir = { x: Math.cos(angle), y: Math.sin(angle) };
  const nrm = { x: -dir.y, y: dir.x };
  const out: Candidate[] = [];
  const k0 = Math.ceil(-extent / step - offset);
  const k1 = Math.floor(extent / step - offset);
  for (let k = k0; k <= k1; k += 1) {
    const t = (k + offset) * step;
    const pts: Pt[] = [];
    const n = wave ? 48 : 1;
    for (let m = 0; m <= n; m += 1) {
      const u = -extent + (2 * extent * m) / n;
      const w = wave ? wave.amp * Math.sin(u / wave.len + wave.phase + k * 1.7) : 0;
      pts.push({ x: o.x + dir.x * u + nrm.x * (t + w), y: o.y + dir.y * u + nrm.y * (t + w) });
    }
    out.push({ pts, culdesac: false, lanes: lanesAt(k), ped: false });
  }
  return out;
}

/** Edges of a small Voronoi diagram over jittered points: the old town's lanes. */
function oldTownLanes(
  I: number,
  J: number,
  box: { x0: number; y0: number; x1: number; y1: number },
  step: number,
): Array<[Pt, Pt]> {
  const i0 = Math.floor(box.x0 / step) - 1;
  const i1 = Math.floor(box.x1 / step) + 1;
  const j0 = Math.floor(box.y0 / step) - 1;
  const j1 = Math.floor(box.y1 / step) + 1;
  const pt = (i: number, j: number): Pt => ({
    x: (i + 0.5 + (hash(i, j, 530 + I) - 0.5) * 0.8) * step,
    y: (j + 0.5 + (hash(i, j, 531 + J) - 0.5) * 0.8) * step,
  });
  const seen = new Set<string>();
  const out: Array<[Pt, Pt]> = [];
  for (let i = i0; i <= i1; i += 1) {
    for (let j = j0; j <= j1; j += 1) {
      const p = pt(i, j);
      let poly: Labelled[] = [
        { x: p.x - step * 3, y: p.y - step * 3, label: null },
        { x: p.x + step * 3, y: p.y - step * 3, label: null },
        { x: p.x + step * 3, y: p.y + step * 3, label: null },
        { x: p.x - step * 3, y: p.y + step * 3, label: null },
      ];
      for (let di = -2; di <= 2; di += 1) {
        for (let dj = -2; dj <= 2; dj += 1) {
          if (di || dj) poly = clipHalf(poly, p, pt(i + di, j + dj), [i + di, j + dj]);
        }
      }
      poly.forEach((v, n) => {
        const w = poly[(n + 1) % poly.length] as Labelled;
        const nb = v.label;
        if (!nb) return;
        const k = pairKey([i, j], nb);
        if (seen.has(k)) return;
        seen.add(k);
        out.push([
          { x: v.x, y: v.y },
          { x: w.x, y: w.y },
        ]);
      });
    }
  }
  return out;
}

/** Candidate street centre lines for a district, before clipping to it. */
function candidates(f: Face, b: Boundary): Candidate[] {
  const { I, J } = f;
  const h = (k: number): number => hash(I * 31 + k, J * 17 - k, 540 + k);
  let x0 = Number.POSITIVE_INFINITY;
  let y0 = Number.POSITIVE_INFINITY;
  let x1 = Number.NEGATIVE_INFINITY;
  let y1 = Number.NEGATIVE_INFINITY;
  for (const p of b.poly) {
    x0 = Math.min(x0, p.x);
    y0 = Math.min(y0, p.y);
    x1 = Math.max(x1, p.x);
    y1 = Math.max(y1, p.y);
  }
  const box = { x0, y0, x1, y1 };
  const o = f.centre;
  const extent = Math.hypot(x1 - x0, y1 - y0) * 0.6 + 40;
  // The longest boundary side: grids align to it, like streets laid off a main road.
  let along = 0;
  let longest = 0;
  for (const s of b.sides) {
    if (!s.line) continue;
    const p = s.line.pts[0] as Pt;
    const q = s.line.pts[s.line.pts.length - 1] as Pt;
    const l = Math.hypot(q.x - p.x, q.y - p.y);
    if (l > longest) {
      longest = l;
      along = Math.atan2(q.y - p.y, q.x - p.x);
    }
  }
  const out: Candidate[] = [];

  switch (f.plan) {
    case 'grid':
    case 'works': {
      const works = f.plan === 'works';
      const base: Record<District, [number, number]> = {
        core: [150, 96],
        mid: [176, 124],
        homes: [210, 150],
        works: [300, 210],
        green: [220, 160],
      };
      const [sa, sb] = works ? base.works : base[f.district];
      const turn = h(1) < 0.6 ? 0 : (h(2) - 0.5) * 0.9;
      const ang = along + turn;
      const first = family(o, ang, sa, h(3), extent, (k) => (k % 4 === 0 ? 2 : 1));
      if (!works && (f.district === 'core' || f.district === 'mid') && h(9) < 0.6) {
        // A walking street: the one nearest the middle, cars kept out.
        const mid = first.reduce((best, c) => {
          const p = c.pts[0] as Pt;
          const q = best.pts[0] as Pt;
          const d = Math.abs(-(p.x - o.x) * Math.sin(ang) + (p.y - o.y) * Math.cos(ang));
          const e = Math.abs(-(q.x - o.x) * Math.sin(ang) + (q.y - o.y) * Math.cos(ang));
          return d < e ? c : best;
        });
        mid.ped = true;
        mid.lanes = 1;
      }
      out.push(...first);
      out.push(...family(o, ang + Math.PI / 2, sb, h(4), extent, (k) => (k % 5 === 0 ? 2 : 1)));
      if (!works && h(5) < 0.55) {
        // A diagonal avenue cutting the grid: triangles and wedges along it.
        const d = ang + (Math.PI / 4) * (h(6) < 0.5 ? 1 : -1) + (h(7) - 0.5) * 0.3;
        out.push(...family(o, d, extent * 4, h(8) * 0.04 - 0.02, extent, () => 2));
      }
      break;
    }
    case 'tri': {
      const step = f.district === 'core' ? 176 : 214;
      const ang = along + (h(1) - 0.5) * 0.4;
      for (let k = 0; k < 3; k += 1) {
        out.push(
          ...family(o, ang + (k * Math.PI) / 3, step, h(2 + k), extent, (m) =>
            k === 0 && m % 3 === 0 ? 2 : 1,
          ),
        );
      }
      break;
    }
    case 'radial': {
      const c = f.hub as Pt;
      [66, 200, 340, 490, 650].forEach((r, k) => {
        const pts: Pt[] = [];
        const n = Math.max(24, Math.round(r / 9));
        for (let m = 0; m <= n; m += 1) {
          const t = (m / n) * Math.PI * 2 + h(10);
          pts.push({ x: c.x + Math.cos(t) * r, y: c.y + Math.sin(t) * r });
        }
        out.push({ pts, culdesac: false, lanes: k === 2 ? 2 : 1, ped: false });
      });
      const spokes = 6 + Math.floor(h(11) * 4);
      for (let k = 0; k < spokes; k += 1) {
        const t = h(12) * 6 + (k / spokes) * Math.PI * 2 + (h(13 + k) - 0.5) * 0.18;
        out.push({
          pts: [
            { x: c.x + Math.cos(t) * 40, y: c.y + Math.sin(t) * 40 },
            { x: c.x + Math.cos(t) * extent * 2, y: c.y + Math.sin(t) * extent * 2 },
          ],
          culdesac: false,
          lanes: k % 2 === 0 ? 2 : 1,
          ped: false,
        });
      }
      break;
    }
    case 'organic': {
      const heart = Math.min(x1 - x0, y1 - y0) * 0.3;
      for (const [p, q] of oldTownLanes(I, J, box, 150)) {
        const mx = (p.x + q.x) / 2;
        const my = (p.y + q.y) / 2;
        const bend =
          (hash(Math.round(mx), Math.round(my), 550) - 0.5) *
          0.18 *
          Math.hypot(q.x - p.x, q.y - p.y);
        const n = unit(-(q.y - p.y), q.x - p.x);
        out.push({
          pts: [p, { x: mx + n.x * bend, y: my + n.y * bend }, q],
          culdesac: false,
          lanes: 1,
          ped: Math.hypot(mx - o.x, my - o.y) < heart,
        });
      }
      // Gate streets: from the edge of the walking heart out to each boulevard.
      b.sides.forEach((side, k) => {
        if (!side.line || side.line.len < 260) return;
        const m = walk(side.line, side.line.len * (0.35 + h(30 + k) * 0.3));
        const d = unit(m.x - o.x, m.y - o.y);
        const n = { x: -d.y, y: d.x };
        const r0 = heart * 0.95;
        const far = Math.hypot(m.x - o.x, m.y - o.y) + 60;
        const bend = (h(40 + k) - 0.5) * 120;
        out.push({
          pts: quadPts(
            { x: o.x + d.x * r0, y: o.y + d.y * r0 },
            {
              x: o.x + d.x * (r0 + far) * 0.5 + n.x * bend,
              y: o.y + d.y * (r0 + far) * 0.5 + n.y * bend,
            },
            { x: o.x + d.x * far, y: o.y + d.y * far },
            10,
          ),
          culdesac: false,
          lanes: 1,
          ped: false,
        });
      });
      break;
    }
    case 'suburb': {
      // Long, gently curving streets, a few cross streets, closes and loops.
      const ang = along + (h(1) - 0.5) * 0.5;
      const mains = family(o, ang, 196, h(2), extent, () => 1, {
        amp: 34,
        len: 260,
        phase: h(3) * 6,
      });
      const crosses = family(o, ang + Math.PI / 2, 470, h(4), extent, () => 1, {
        amp: 22,
        len: 300,
        phase: h(5) * 6,
      });
      out.push(...mains, ...crosses);
      const lines = [...mains, ...crosses].map((c) => makeLine(c.pts));
      const clear = (p: Pt, q: Pt, parent: number): boolean => {
        for (let k = 0; k < lines.length; k += 1) {
          if (k === parent) continue;
          const l = lines[k] as Line;
          if (nearestOn(l, q.x, q.y).d < 40) return false;
          for (let n = 0; n < l.pts.length - 1; n += 1) {
            if (cross(p, q, l.pts[n] as Pt, l.pts[n + 1] as Pt)) return false;
          }
        }
        return true;
      };
      mains.forEach((_, k) => {
        const l = lines[k] as Line;
        let side = h(20 + (k % 5)) < 0.5 ? 1 : -1;
        for (
          let s = 90 + h(25 + (k % 5)) * 90;
          s < l.len - 90;
          s += 120 + hash(k, Math.round(s), 562) * 80
        ) {
          side = -side;
          const at = walk(l, s);
          const dir = { x: -at.ty * side, y: at.tx * side };
          const roll = hash(Math.round(s), k, 561);
          if (roll < 0.22) {
            // A loop: out and back to the same street.
            const w = 46 + roll * 60;
            const depth = 70 + roll * 40;
            const p0 = walk(l, s - w);
            const p1 = walk(l, s + w);
            const pts = cubic(
              { x: p0.x - dir.x * 6, y: p0.y - dir.y * 6 },
              { x: p0.x + dir.x * depth * 1.3, y: p0.y + dir.y * depth * 1.3 },
              { x: p1.x + dir.x * depth * 1.3, y: p1.y + dir.y * depth * 1.3 },
              { x: p1.x - dir.x * 6, y: p1.y - dir.y * 6 },
              16,
            );
            const tip = { x: at.x + dir.x * depth, y: at.y + dir.y * depth };
            if (!clear(at, tip, k)) continue;
            out.push({ pts, culdesac: false, lanes: 1, ped: false });
            s += w;
            continue;
          }
          const len = 62 + roll * 30;
          const tip = { x: at.x + dir.x * len, y: at.y + dir.y * len };
          if (!clear(at, tip, k)) continue;
          out.push({
            pts: [{ x: at.x - dir.x * 6, y: at.y - dir.y * 6 }, tip],
            culdesac: true,
            lanes: 1,
            ped: false,
          });
        }
      });
      break;
    }
    case 'park': {
      // One winding drive through the park.
      const t = h(1) * Math.PI;
      const d = { x: Math.cos(t), y: Math.sin(t) };
      const n = { x: -d.y, y: d.x };
      const sway = extent * 0.35 * (h(2) - 0.5);
      out.push({
        pts: cubic(
          { x: o.x - d.x * extent, y: o.y - d.y * extent },
          { x: o.x - d.x * extent * 0.3 + n.x * sway, y: o.y - d.y * extent * 0.3 + n.y * sway },
          { x: o.x + d.x * extent * 0.3 - n.x * sway, y: o.y + d.y * extent * 0.3 - n.y * sway },
          { x: o.x + d.x * extent, y: o.y + d.y * extent },
          24,
        ),
        culdesac: false,
        lanes: 1,
        ped: false,
      });
      break;
    }
  }
  return out;
}

export interface RawNode {
  x: number;
  y: number;
  /** Side of the district this node sits on (a boulevard attachment), or -1. */
  side: number;
  /** Distance along that boulevard's canonical line (attachments only). */
  s: number;
  culdesac: boolean;
}

export interface RawEdge {
  a: number;
  b: number;
  pts: Pt[];
  lanes: number;
  ped: boolean;
}

export interface Raw {
  face: Face;
  bound: Boundary;
  nodes: RawNode[];
  edges: RawEdge[];
}

type End = { attach: number } | { free: boolean };

interface Piece {
  pts: Pt[];
  start: End;
  end: End;
  lanes: number;
  ped: boolean;
}

/** Cut a polyline to the inside of the district polygon. */
function clip(c: Candidate, poly: Pt[], sideOf: number[]): Piece[] {
  const { pts } = c;
  const pieces: Piece[] = [];
  const first = pts[0] as Pt;
  let cur: Pt[] | null = inside(poly, first.x, first.y) ? [first] : null;
  let start: End = { free: false };
  for (let n = 0; n < pts.length - 1; n += 1) {
    const p = pts[n] as Pt;
    const q = pts[n + 1] as Pt;
    const hits: Array<{ t: number; side: number }> = [];
    for (let e = 0; e < poly.length; e += 1) {
      const hit = cross(p, q, poly[e] as Pt, poly[(e + 1) % poly.length] as Pt);
      if (hit && !hits.some((o) => Math.abs(o.t - hit.t) < 1e-7)) {
        hits.push({ t: hit.t, side: sideOf[e] as number });
      }
    }
    hits.sort((x, y) => x.t - y.t);
    for (const hit of hits) {
      const at = { x: p.x + (q.x - p.x) * hit.t, y: p.y + (q.y - p.y) * hit.t };
      if (cur) {
        cur.push(at);
        pieces.push({ pts: cur, start, end: { attach: hit.side }, lanes: c.lanes, ped: c.ped });
        cur = null;
      } else {
        cur = [at];
        start = { attach: hit.side };
      }
    }
    if (cur) cur.push(q);
  }
  if (cur) pieces.push({ pts: cur, start, end: { free: c.culdesac }, lanes: c.lanes, ped: c.ped });
  return pieces;
}

/** Split pieces where they run through water (streets stop at the river). */
function dry(piece: Piece): Piece[] {
  const line = makeLine(piece.pts);
  const step = 6;
  const out: Piece[] = [];
  let runStart = -1;
  let startEnd: End = piece.start;
  const steps = Math.ceil(line.len / step);
  for (let k = 0; k <= steps; k += 1) {
    const s = Math.min(line.len, k * step);
    const p = walk(line, s);
    // Streets stop at the river and at a motorway interchange's grounds.
    const wet = waterGap(p.x, p.y) < 12 || interchangeAt(p.x, p.y) !== null;
    if (!wet && runStart < 0) {
      runStart = s;
      if (k > 0) startEnd = { free: false };
    }
    if ((wet || k === steps) && runStart >= 0) {
      const s1 = wet ? Math.max(runStart, s - step) : line.len;
      if (s1 - runStart > 4) {
        out.push({
          pts: slice(line, runStart, s1),
          start: startEnd,
          end: wet ? { free: false } : piece.end,
          lanes: piece.lanes,
          ped: piece.ped,
        });
      }
      runStart = -1;
    }
  }
  return out;
}

export function buildRaw(I: number, J: number): Raw {
  const face = faceInfo(I, J);
  const bound = boundary(I, J);
  const { poly, sideOf } = bound;
  const sideLines = bound.sides.map((s) => s.line);
  const raw: Raw = { face, bound, nodes: [], edges: [] };
  if (poly.length < 3) return raw;

  const distToEdge = (x: number, y: number): number => {
    let near = Number.POSITIVE_INFINITY;
    for (let e = 0; e < poly.length; e += 1) {
      near = Math.min(near, segDist2(x, y, poly[e] as Pt, poly[(e + 1) % poly.length] as Pt));
    }
    return Math.sqrt(near);
  };

  const pieces: Piece[] = [];
  for (const cand of candidates(face, bound)) {
    for (const piece of clip(cand, poly, sideOf)) {
      // A street hugging a boulevard would leave a sliver of a block: drop it.
      const l = makeLine(piece.pts);
      if (l.len < 20) continue;
      const mid = walk(l, l.len / 2);
      if (distToEdge(mid.x, mid.y) < 50) continue;
      pieces.push(...dry(piece));
    }
  }

  // Nodes: attachments, free ends, and every crossing between pieces.
  const nodes: RawNode[] = [];
  const nodeAt = (x: number, y: number, side: number, culdesac: boolean): number => {
    for (let n = 0; n < nodes.length; n += 1) {
      const o = nodes[n] as RawNode;
      if (Math.abs(o.x - x) < 3 && Math.abs(o.y - y) < 3 && o.side === side) {
        o.culdesac = o.culdesac && culdesac;
        return n;
      }
    }
    let s = 0;
    const sl = side >= 0 ? sideLines[side] : null;
    if (sl) s = nearestOn(sl, x, y).s;
    nodes.push({ x, y, side, s, culdesac });
    return nodes.length - 1;
  };
  const lines = pieces.map((p) => makeLine(p.pts));
  const cuts: Array<Array<{ s: number; node: number }>> = pieces.map(() => []);
  pieces.forEach((p, n) => {
    const l = lines[n] as Line;
    const first = p.pts[0] as Pt;
    const last = p.pts[p.pts.length - 1] as Pt;
    const sa = 'attach' in p.start ? p.start.attach : -1;
    const sb = 'attach' in p.end ? p.end.attach : -1;
    (cuts[n] as Array<{ s: number; node: number }>).push(
      { s: 0, node: nodeAt(first.x, first.y, sa, 'free' in p.start && p.start.free) },
      { s: l.len, node: nodeAt(last.x, last.y, sb, 'free' in p.end && p.end.free) },
    );
  });
  for (let m = 0; m < pieces.length; m += 1) {
    const A = lines[m] as Line;
    for (let n = m + 1; n < pieces.length; n += 1) {
      const B = lines[n] as Line;
      for (let i = 0; i < A.pts.length - 1; i += 1) {
        const a0 = A.pts[i] as Pt;
        const a1 = A.pts[i + 1] as Pt;
        for (let j = 0; j < B.pts.length - 1; j += 1) {
          const hit = cross(a0, a1, B.pts[j] as Pt, B.pts[j + 1] as Pt);
          if (!hit) continue;
          const node = nodeAt(
            a0.x + (a1.x - a0.x) * hit.t,
            a0.y + (a1.y - a0.y) * hit.t,
            -1,
            false,
          );
          const sa =
            (A.cum[i] as number) + hit.t * ((A.cum[i + 1] as number) - (A.cum[i] as number));
          const sb =
            (B.cum[j] as number) + hit.u * ((B.cum[j + 1] as number) - (B.cum[j] as number));
          (cuts[m] as Array<{ s: number; node: number }>).push({ s: sa, node });
          (cuts[n] as Array<{ s: number; node: number }>).push({ s: sb, node });
        }
      }
    }
  }

  let edges: RawEdge[] = [];
  cuts.forEach((list, n) => {
    const l = lines[n] as Line;
    const piece = pieces[n] as Piece;
    list.sort((x, y) => x.s - y.s);
    for (let k = 0; k < list.length - 1; k += 1) {
      const from = list[k] as { s: number; node: number };
      const to = list[k + 1] as { s: number; node: number };
      if (from.node === to.node || to.s - from.s < 2) continue;
      edges.push({
        a: from.node,
        b: to.node,
        pts: slice(l, from.s, to.s),
        lanes: piece.lanes,
        ped: piece.ped,
      });
    }
  });

  // Merge interior nodes joined by a tiny edge (three streets nearly meeting).
  for (let pass = 0; pass < 12; pass += 1) {
    const tiny = edges.find((e) => {
      const A = nodes[e.a] as RawNode;
      const B = nodes[e.b] as RawNode;
      return A.side < 0 && B.side < 0 && Math.hypot(A.x - B.x, A.y - B.y) < 18;
    });
    if (!tiny) break;
    const keep = tiny.a;
    const gone = tiny.b;
    const K = nodes[keep] as RawNode;
    const G = nodes[gone] as RawNode;
    K.x = (K.x + G.x) / 2;
    K.y = (K.y + G.y) / 2;
    K.culdesac = K.culdesac && G.culdesac;
    edges = edges.filter((e) => e !== tiny);
    for (const e of edges) {
      if (e.a === gone) e.a = keep;
      if (e.b === gone) e.b = keep;
    }
    edges = edges.filter((e) => e.a !== e.b);
  }

  // A cul-de-sac needs room for its turning circle away from the boulevard.
  for (const n of nodes) if (n.culdesac && distToEdge(n.x, n.y) < 44) n.culdesac = false;

  const degree = (): number[] => {
    const deg = nodes.map(() => 0);
    for (const e of edges) {
      deg[e.a] = (deg[e.a] as number) + 1;
      deg[e.b] = (deg[e.b] as number) + 1;
    }
    return deg;
  };
  const lenOf = (e: RawEdge): number => makeLine(e.pts).len;

  // Some streets are left out, so blocks merge into bigger, uneven ones.
  const drop: Partial<Record<Plan, number>> = {
    grid: 0.12,
    tri: 0.16,
    suburb: 0.08,
    works: 0.2,
    organic: 0.08,
  };
  const rate = drop[face.plan] ?? 0;
  if (rate > 0) {
    const deg = degree();
    edges = edges.filter((e, n) => {
      const A = nodes[e.a] as RawNode;
      const B = nodes[e.b] as RawNode;
      if (A.side >= 0 || B.side >= 0 || e.lanes > 1) return true;
      if ((deg[e.a] as number) < 3 || (deg[e.b] as number) < 3) return true;
      if (hash(I * 7 + n, J * 3 - n, 570) >= rate) return true;
      deg[e.a] = (deg[e.a] as number) - 1;
      deg[e.b] = (deg[e.b] as number) - 1;
      return false;
    });
  }

  // Attachments: not too near a junction, not too near each other, not stubs.
  edges = edges.filter((e) => {
    for (const end of [e.a, e.b]) {
      const node = nodes[end] as RawNode;
      if (node.side < 0) continue;
      const sl = sideLines[node.side];
      if (!sl) return false;
      if (node.s < CORNER_CLEAR || node.s > sl.len - CORNER_CLEAR) return false;
      if (lenOf(e) < 26) return false;
    }
    return true;
  });
  for (let side = 0; side < bound.sides.length; side += 1) {
    const used = new Set<number>();
    for (const e of edges) {
      for (const end of [e.a, e.b]) if ((nodes[end] as RawNode).side === side) used.add(end);
    }
    const sorted = [...used].sort((x, y) => (nodes[x] as RawNode).s - (nodes[y] as RawNode).s);
    let last = Number.NEGATIVE_INFINITY;
    const banned = new Set<number>();
    for (const id of sorted) {
      const s = (nodes[id] as RawNode).s;
      if (s - last < ATTACH_GAP) banned.add(id);
      else last = s;
    }
    edges = edges.filter((e) => !banned.has(e.a) && !banned.has(e.b));
  }

  // Prune dead ends that are not meant to be cul-de-sacs, until none are left.
  for (let pass = 0; pass < 80; pass += 1) {
    const deg = degree();
    const before = edges.length;
    edges = edges.filter((e) => {
      for (const end of [e.a, e.b]) {
        const node = nodes[end] as RawNode;
        if (node.side < 0 && !node.culdesac && deg[end] === 1) return false;
      }
      const A = nodes[e.a] as RawNode;
      const B = nodes[e.b] as RawNode;
      return !(A.culdesac && B.culdesac);
    });
    if (edges.length === before) break;
  }

  // Keep only what cars can reach from a boulevard; footpaths where they touch it.
  const reach = new Set<number>();
  const queue: number[] = [];
  for (const e of edges) {
    for (const end of [e.a, e.b]) {
      if ((nodes[end] as RawNode).side >= 0 && !reach.has(end)) {
        reach.add(end);
        queue.push(end);
      }
    }
  }
  while (queue.length) {
    const at = queue.pop() as number;
    for (const e of edges) {
      if (e.ped) continue;
      const other = e.a === at ? e.b : e.b === at ? e.a : -1;
      if (other >= 0 && !reach.has(other)) {
        reach.add(other);
        queue.push(other);
      }
    }
  }
  // Footpaths: everything joined to a reachable node through other footpaths.
  const walkable = new Set(reach);
  for (let grow = true; grow; ) {
    grow = false;
    for (const e of edges) {
      if (!e.ped) continue;
      if (walkable.has(e.a) !== walkable.has(e.b)) {
        walkable.add(e.a);
        walkable.add(e.b);
        grow = true;
      }
    }
  }
  edges = edges.filter((e) =>
    e.ped ? walkable.has(e.a) && walkable.has(e.b) : reach.has(e.a) && reach.has(e.b),
  );

  // Compact: only nodes still in use, renumbered; ends pinned onto their nodes.
  const keep = new Map<number, number>();
  for (const e of edges) {
    for (const end of [e.a, e.b]) {
      if (!keep.has(end)) {
        keep.set(end, raw.nodes.length);
        raw.nodes.push(nodes[end] as RawNode);
      }
    }
  }
  raw.edges = edges.map((e) => {
    const pts = [...e.pts];
    const A = nodes[e.a] as RawNode;
    const B = nodes[e.b] as RawNode;
    pts[0] = { x: A.x, y: A.y };
    pts[pts.length - 1] = { x: B.x, y: B.y };
    return {
      a: keep.get(e.a) as number,
      b: keep.get(e.b) as number,
      pts,
      lanes: e.lanes,
      ped: e.ped,
    };
  });
  return raw;
}

export const parseSeeds = (parts: string[]): Seed[] => {
  const out: Seed[] = [];
  for (let k = 0; k + 1 < parts.length; k += 2) out.push([Number(parts[k]), Number(parts[k + 1])]);
  return out;
};

/** Districts whose cell could touch the rectangle. */
export function districtsIn(x0: number, y0: number, x1: number, y1: number): Seed[] {
  const pad = DISTRICT * 1.5;
  const out: Seed[] = [];
  const i0 = Math.floor((x0 - pad) / DISTRICT);
  const i1 = Math.ceil((x1 + pad) / DISTRICT);
  const j0 = Math.floor((y0 - pad) / DISTRICT);
  const j1 = Math.ceil((y1 + pad) / DISTRICT);
  for (let i = i0; i <= i1; i += 1) {
    for (let j = j0; j <= j1; j += 1) {
      let cx0 = Number.POSITIVE_INFINITY;
      let cy0 = Number.POSITIVE_INFINITY;
      let cx1 = Number.NEGATIVE_INFINITY;
      let cy1 = Number.NEGATIVE_INFINITY;
      for (const s of cellSides(i, j)) {
        const p = vertexPoint(s.v0);
        cx0 = Math.min(cx0, p.x);
        cy0 = Math.min(cy0, p.y);
        cx1 = Math.max(cx1, p.x);
        cy1 = Math.max(cy1, p.y);
      }
      if (cx1 + 80 >= x0 && cx0 - 80 <= x1 && cy1 + 80 >= y0 && cy0 - 80 <= y1) out.push([i, j]);
    }
  }
  return out;
}

export interface BoulevardRef {
  pair: string;
  seeds: [Seed, Seed];
  line: Line;
  j0: string;
  j1: string;
  lanes: number;
}

/** Every boulevard with a district in the rectangle, once each. */
export function boulevardsIn(x0: number, y0: number, x1: number, y1: number): BoulevardRef[] {
  const seen = new Set<string>();
  const out: BoulevardRef[] = [];
  for (const self of districtsIn(x0, y0, x1, y1)) {
    for (const side of cellSides(self[0], self[1])) {
      const pair = pairKey(self, side.nb);
      if (seen.has(pair)) continue;
      seen.add(pair);
      const b = boulevard(self, side.nb);
      if (b) out.push({ pair, seeds: sortSeeds([self, side.nb]) as [Seed, Seed], ...b });
    }
  }
  return out;
}
