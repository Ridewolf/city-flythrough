/**
 * Motorways: viaducts sweeping across the city above the streets, with two
 * kinds of interchange.
 *
 * - Where a motorway crosses a boulevard it may drop a diamond: four one-way
 *   ramps between the deck and two signalled junctions on the boulevard, one
 *   either side of the viaduct.
 * - Where two motorways meet, a cloverleaf: the `N` deck passes over the `E`
 *   deck, four loops take the left turns and four outer ramps the right turns.
 *
 * Traffic keeps to the right. Everything is a pure function of the motorway
 * curves (in `land`) and the boulevards (in `network`), worked out chunk by
 * chunk along each motorway and cached, so it can be rebuilt in any order.
 *
 * Node ids: `hd:<crossing>:<0|1>` (diamond diverge/merge points on the deck),
 * `hc:<k>:<m>:<way>:<0..3>` (cloverleaf points). Ramp ids: `r:d:<crossing>:<0..3>`,
 * `r:c:<k>:<m>:<way>:<p|n>:<o|l>`. Deck pieces: `h><start node id>`.
 */
import { cross, cubic, type Line, makeLine, type Pt, walk } from './geom';
import {
  hash,
  motorwayDir,
  motorwayMeet,
  motorwayPt,
  motorwayStretch,
  motorwaysNear,
  type Way,
} from './land';
import { type BoulevardRef, boulevardsIn, roadWidth, type Seed } from './network';

export const MOTORWAY_LANES = 3;
export const MOTORWAY_WIDTH = roadWidth(MOTORWAY_LANES) + 6;
export const MOTORWAY_LIMIT = 150;
export const RAMP_WIDTH = 18;
export const RAMP_LIMIT = 70;
/** Deck height of each family: `N` passes over `E`. */
export const DECK: Record<Way, number> = { E: 16, N: 32 };

const CHUNK = 2400;
const STEP = 32;
/** Diamond: distance along the deck from the crossing to each diverge/merge point. */
const DIAMOND_ARM = 280;
/** Cloverleaf: outer ramps leave this far before the crossing; loops this far after. */
const CLOVER_OUTER = 400;
const CLOVER_LOOP_NODE = 70;
const LOOP_R = 64;
const LOOP_GAP = 14;
/** A loop meets its circle at least this far round (rad), after easing off the deck. */
const LOOP_EASE = 0.62;

/**
 * How far round its circle a ramp leaving p along d should meet it so the
 * ramp bends one way, gently: the chord to the meeting point turns less than
 * the heading does. `at(a)` is the point `a` rad round and the way it runs.
 */
function easeAngle(p: Pt, d: Pt, at: (a: number) => [Pt, Pt]): number {
  for (let a = LOOP_EASE; a < 1.7; a += 0.04) {
    const [q, dq] = at(a);
    const along = (q.x - p.x) * d.x + (q.y - p.y) * d.y;
    const across = Math.abs((q.x - p.x) * d.y - (q.y - p.y) * d.x);
    const turn = Math.acos(Math.max(-1, Math.min(1, dq.x * d.x + dq.y * d.y)));
    if (along > 0 && Math.atan2(across, along) <= 0.7 * turn) return a;
  }
  return 1.7;
}

const other = (w: Way): Way => (w === 'E' ? 'N' : 'E');
const unit = (x: number, y: number): Pt => {
  const l = Math.hypot(x, y) || 1;
  return { x: x / l, y: y / l };
};
const add = (p: Pt, v: Pt, k = 1): Pt => ({ x: p.x + v.x * k, y: p.y + v.y * k });
const dot = (a: Pt, b: Pt): number => a.x * b.x + a.y * b.y;
const rightOf = (h: Pt): Pt => ({ x: -h.y, y: h.x });

/** The deck centre line of motorway (way, k) for t in [t0, t1]. */
export function deckLine(way: Way, k: number, t0: number, t1: number): Line {
  const pts: Pt[] = [motorwayPt(way, k, t0)];
  for (let t = Math.ceil(t0 / STEP) * STEP; t < t1; t += STEP)
    if (t > t0) pts.push(motorwayPt(way, k, t));
  pts.push(motorwayPt(way, k, t1));
  return makeLine(pts);
}

// ── crossings with boulevards ──────────────────────────────────────────────

export interface Crossing {
  key: string;
  way: Way;
  k: number;
  t: number;
  pt: Pt;
  /** The deck's direction at the crossing. */
  u: Pt;
  bl: BoulevardRef;
  /** Distance along the boulevard's canonical line. */
  s: number;
  /** The boulevard's direction there. */
  v: Pt;
  sin: number;
}

const crossCache = new Map<string, Crossing[]>();

function chunkCrossings(way: Way, k: number, c: number): Crossing[] {
  const ck = `${way}:${k}:${c}`;
  const hit = crossCache.get(ck);
  if (hit) return hit;
  if (crossCache.size > 3000) crossCache.clear();
  const t0 = c * CHUNK;
  const t1 = (c + 1) * CHUNK;
  const ts: number[] = [];
  for (let t = t0; t <= t1; t += STEP) ts.push(t);
  const pts = ts.map((t) => motorwayPt(way, k, t));
  let x0 = Number.POSITIVE_INFINITY;
  let y0 = Number.POSITIVE_INFINITY;
  let x1 = Number.NEGATIVE_INFINITY;
  let y1 = Number.NEGATIVE_INFINITY;
  for (const p of pts) {
    x0 = Math.min(x0, p.x);
    y0 = Math.min(y0, p.y);
    x1 = Math.max(x1, p.x);
    y1 = Math.max(y1, p.y);
  }
  const out: Crossing[] = [];
  for (const bl of boulevardsIn(x0, y0, x1, y1)) {
    const L = bl.line;
    for (let j = 0; j < L.pts.length - 1; j += 1) {
      const a = L.pts[j] as Pt;
      const b = L.pts[j + 1] as Pt;
      if (Math.max(a.x, b.x) < x0 || Math.min(a.x, b.x) > x1) continue;
      if (Math.max(a.y, b.y) < y0 || Math.min(a.y, b.y) > y1) continue;
      for (let n = 0; n < pts.length - 1; n += 1) {
        const hitN = cross(pts[n] as Pt, pts[n + 1] as Pt, a, b);
        if (!hitN) continue;
        const t = (ts[n] as number) + hitN.t * STEP;
        if (t < t0 || t >= t1) continue;
        const s = (L.cum[j] as number) + hitN.u * ((L.cum[j + 1] as number) - (L.cum[j] as number));
        const u = motorwayDir(way, k, t);
        const v = unit(b.x - a.x, b.y - a.y);
        out.push({
          key: `${way}:${k}:${Math.round(t)}`,
          way,
          k,
          t,
          pt: motorwayPt(way, k, t),
          u,
          bl,
          s,
          v,
          sin: u.x * v.y - u.y * v.x,
        });
      }
    }
  }
  out.sort((p, q) => p.t - q.t);
  crossCache.set(ck, out);
  return out;
}

/** Arc distance along the motorway from crossing x to the nearest cloverleaf. */
function cloverDistance(way: Way, k: number, t: number, pt: Pt): number {
  let best = Number.POSITIVE_INFINITY;
  for (const m of motorwaysNear(
    other(way),
    (way === 'E' ? pt.x : pt.y) - 3000,
    (way === 'E' ? pt.x : pt.y) + 3000,
  )) {
    const meet = way === 'E' ? motorwayMeet(k, m) : motorwayMeet(m, k);
    const tm = way === 'E' ? meet.tE : meet.tN;
    best = Math.min(best, Math.abs(tm - t) * motorwayStretch(way, k, t));
  }
  return best;
}

function candidate(x: Crossing): boolean {
  if (Math.abs(x.sin) < 0.55) return false;
  if (x.s < 250 || x.bl.line.len - x.s < 250) return false;
  if (cloverDistance(x.way, x.k, x.t, x.pt) < 1000) return false;
  return hash(Math.round(x.t), x.k, x.way === 'E' ? 601 : 602) < 0.8;
}

const rank = (x: Crossing): number => hash(Math.round(x.t), x.k, 603);

/** Is this crossing a diamond interchange? */
function isDiamond(x: Crossing): boolean {
  if (!candidate(x)) return false;
  const c = Math.floor(x.t / CHUNK);
  const reach = 640 / motorwayStretch(x.way, x.k, x.t);
  for (let d = -1; d <= 1; d += 1) {
    for (const y of chunkCrossings(x.way, x.k, c + d)) {
      if (y === x || Math.abs(y.t - x.t) > reach) continue;
      if (candidate(y) && (rank(y) < rank(x) || (rank(y) === rank(x) && y.t < x.t))) return false;
    }
  }
  return true;
}

// ── nodes on the deck ──────────────────────────────────────────────────────

export interface DeckNode {
  id: string;
  way: Way;
  k: number;
  t: number;
  pt: Pt;
  /** Ramps leaving or joining here. */
  ramps: string[];
}

export interface Diamond {
  x: Crossing;
  nodes: [DeckNode, DeckNode];
  /** Distances along the boulevard of the two junctions: right of the deck, left of it. */
  sR: number;
  sL: number;
}

function diamondOf(x: Crossing): Diamond {
  const st = motorwayStretch(x.way, x.k, x.t);
  const ids = [0, 1, 2, 3].map((n) => `r:d:${x.key}:${n}`);
  const node = (n: 0 | 1): DeckNode => {
    const t = x.t + ((n ? 1 : -1) * DIAMOND_ARM) / st;
    // At the first node the + direction leaves (0) and the − direction joins (3).
    return {
      id: `hd:${x.key}:${n}`,
      way: x.way,
      k: x.k,
      t,
      pt: motorwayPt(x.way, x.k, t),
      ramps: n ? [ids[1] as string, ids[2] as string] : [ids[0] as string, ids[3] as string],
    };
  };
  const r = rightOf(x.u);
  const e = (MOTORWAY_WIDTH / 2 + 70) / Math.abs(x.sin);
  const sgn = dot(x.v, r) > 0 ? 1 : -1;
  return { x, nodes: [node(0), node(1)], sR: x.s + sgn * e, sL: x.s - sgn * e };
}

const diamondCache = new Map<string, Diamond[]>();

function chunkDiamonds(way: Way, k: number, c: number): Diamond[] {
  const ck = `${way}:${k}:${c}`;
  const hit = diamondCache.get(ck);
  if (hit) return hit;
  if (diamondCache.size > 3000) diamondCache.clear();
  const out = chunkCrossings(way, k, c).filter(isDiamond).map(diamondOf);
  diamondCache.set(ck, out);
  return out;
}

export function diamondByKey(key: string): Diamond | undefined {
  const [way, k, t] = key.split(':');
  const c = Math.floor(Number(t) / CHUNK);
  for (const d of [0, -1, 1]) {
    const hit = chunkDiamonds(way as Way, Number(k), c + d).find((x) => x.x.key === key);
    if (hit) return hit;
  }
  return undefined;
}

/** Diamonds that put junctions on the boulevard `bl`. */
export function diamondsOn(bl: BoulevardRef): Diamond[] {
  const out: Diamond[] = [];
  let x0 = Number.POSITIVE_INFINITY;
  let y0 = Number.POSITIVE_INFINITY;
  let x1 = Number.NEGATIVE_INFINITY;
  let y1 = Number.NEGATIVE_INFINITY;
  for (const p of bl.line.pts) {
    x0 = Math.min(x0, p.x);
    y0 = Math.min(y0, p.y);
    x1 = Math.max(x1, p.x);
    y1 = Math.max(y1, p.y);
  }
  for (const way of ['E', 'N'] as const) {
    const [lo, hi] = way === 'E' ? [y0, y1] : [x0, x1];
    const [a, b] = way === 'E' ? [x0, x1] : [y0, y1];
    for (const k of motorwaysNear(way, lo, hi)) {
      for (let c = Math.floor((a - 20) / CHUNK); c <= Math.floor((b + 20) / CHUNK); c += 1) {
        for (const d of chunkDiamonds(way, k, c)) if (d.x.bl.pair === bl.pair) out.push(d);
      }
    }
  }
  return out;
}

export interface Clover {
  k: number;
  m: number;
  pt: Pt;
  /** Four nodes on each deck at −outer, −loop, +loop, +outer along it. */
  nodes: Record<Way, [DeckNode, DeckNode, DeckNode, DeckNode]>;
}

const cloverCache = new Map<string, Clover>();

export function cloverOf(k: number, m: number): Clover {
  const key = `${k}:${m}`;
  const hit = cloverCache.get(key);
  if (hit) return hit;
  if (cloverCache.size > 400) cloverCache.clear();
  const meet = motorwayMeet(k, m);
  const make = (way: Way): Clover['nodes'][Way] => {
    const idx = way === 'E' ? k : m;
    const tc = way === 'E' ? meet.tE : meet.tN;
    const st = motorwayStretch(way, idx, tc);
    const offs = [-CLOVER_OUTER, -CLOVER_LOOP_NODE, CLOVER_LOOP_NODE, CLOVER_OUTER];
    return offs.map((o, n) => {
      const t = tc + o / st;
      return {
        id: `hc:${k}:${m}:${way}:${n}`,
        way,
        k: idx,
        t,
        pt: motorwayPt(way, idx, t),
        ramps: [],
      };
    }) as unknown as Clover['nodes'][Way];
  };
  const clover: Clover = {
    k,
    m,
    pt: { x: meet.x, y: meet.y },
    nodes: { E: make('E'), N: make('N') },
  };
  for (const ramp of cloverRamps(clover)) {
    clover.nodes[ramp.from.way][ramp.from.n]?.ramps.push(ramp.id);
    clover.nodes[ramp.to.way][ramp.to.n]?.ramps.push(ramp.id);
  }
  cloverCache.set(key, clover);
  return clover;
}

function chunkNodes(way: Way, k: number, c: number): DeckNode[] {
  const out: DeckNode[] = [];
  for (const d of chunkDiamonds(way, k, c)) out.push(...d.nodes);
  const t0 = c * CHUNK;
  const t1 = t0 + CHUNK;
  // Cloverleafs whose crossing falls in this chunk.
  // The crossing family's offset is this family's parameter, and vice versa.
  for (const m of motorwaysNear(other(way), t0, t1)) {
    const meet = way === 'E' ? motorwayMeet(k, m) : motorwayMeet(m, k);
    const tc = way === 'E' ? meet.tE : meet.tN;
    if (tc < t0 || tc >= t1) continue;
    const clover = way === 'E' ? cloverOf(k, m) : cloverOf(m, k);
    out.push(...clover.nodes[way]);
  }
  return out;
}

/** The first deck node strictly after (dir 1) or before (dir −1) t. */
export function neighbourNode(way: Way, k: number, t: number, dir: 1 | -1): DeckNode {
  const c0 = Math.floor(t / CHUNK);
  let best: DeckNode | null = null;
  for (let step = -1; step <= 12; step += 1) {
    const c = c0 + step * dir;
    for (const n of chunkNodes(way, k, c)) {
      if ((n.t - t) * dir <= 1e-6) continue;
      if (!best || (n.t - best.t) * dir < 0) best = n;
    }
    // Nodes stray at most CLOVER_OUTER / stretch (< 500) from their chunk.
    if (best && step >= 1 && (c * CHUNK + (dir > 0 ? 0 : CHUNK) - best.t) * dir > 600) break;
  }
  if (best) return best;
  // A motorway with no interchange for 30 km: end the piece at a virtual node.
  const tv = t + dir * CHUNK * 12;
  return {
    id: `hv:${way}:${k}:${Math.round(tv)}`,
    way,
    k,
    t: tv,
    pt: motorwayPt(way, k, tv),
    ramps: [],
  };
}

/** Deck nodes with t in [t0, t1], sorted. */
export function nodesBetween(way: Way, k: number, t0: number, t1: number): DeckNode[] {
  const out: DeckNode[] = [];
  for (let c = Math.floor((t0 - 600) / CHUNK); c <= Math.floor((t1 + 600) / CHUNK); c += 1) {
    for (const n of chunkNodes(way, k, c)) if (n.t >= t0 && n.t <= t1) out.push(n);
  }
  return out.sort((a, b) => a.t - b.t);
}

export function deckNode(id: string): DeckNode | undefined {
  const parts = id.split(':');
  if (parts[0] === 'hd') {
    const d = diamondByKey(parts.slice(1, 4).join(':'));
    return d?.nodes[Number(parts[4]) as 0 | 1];
  }
  if (parts[0] === 'hc') {
    const clover = cloverOf(Number(parts[1]), Number(parts[2]));
    return clover.nodes[parts[3] as Way][Number(parts[4])];
  }
  if (parts[0] === 'hv') {
    const way = parts[1] as Way;
    const k = Number(parts[2]);
    const t = Number(parts[3]);
    return { id, way, k, t, pt: motorwayPt(way, k, t), ramps: [] };
  }
  return undefined;
}

// ── ramp geometry ──────────────────────────────────────────────────────────

/** Smooth path through the points (Catmull–Rom), `per` samples a span. */
function spline(ps: Pt[], per: number): Pt[] {
  const out: Pt[] = [ps[0] as Pt];
  for (let n = 0; n < ps.length - 1; n += 1) {
    const p0 = ps[Math.max(0, n - 1)] as Pt;
    const p1 = ps[n] as Pt;
    const p2 = ps[n + 1] as Pt;
    const p3 = ps[Math.min(ps.length - 1, n + 2)] as Pt;
    for (let m = 1; m <= per; m += 1) {
      const t = m / per;
      const t2 = t * t;
      const t3 = t2 * t;
      const f = (a: number, b: number, c: number, d: number): number =>
        0.5 *
        (2 * b + (-a + c) * t + (2 * a - 5 * b + 4 * c - d) * t2 + (-a + 3 * b - 3 * c + d) * t3);
      out.push({ x: f(p0.x, p1.x, p2.x, p3.x), y: f(p0.y, p1.y, p2.y, p3.y) });
    }
  }
  return out;
}

export interface RampGeom {
  id: string;
  line: Line;
  /** Heights at the start and the end. */
  z: [number, number];
}

/** Ramps leave and join a deck with their outer barrier flush with the deck's. */
const EDGE = MOTORWAY_WIDTH / 2 - RAMP_WIDTH / 2;

/** The four ramps of a diamond: + exit, + entry, − exit, − entry. */
export function diamondRamps(d: Diamond): RampGeom[] {
  const { x } = d;
  const u = x.u;
  const r = rightOf(u);
  const pR = walk(x.bl.line, d.sR);
  const pL = walk(x.bl.line, d.sL);
  // The boulevard's normal pointing back along the deck (−u side) and ahead.
  let back = rightOf(x.v);
  if (dot(back, u) > 0) back = { x: -back.x, y: -back.y };
  const ahead = { x: -back.x, y: -back.y };
  const n0 = d.nodes[0].pt;
  const n1 = d.nodes[1].pt;
  const z = DECK[x.way];
  const arm = DIAMOND_ARM * 0.5;
  const bend = 60;
  const mk = (n: number, pts: Pt[], z0: number, z1: number): RampGeom => ({
    id: `r:d:${x.key}:${n}`,
    line: makeLine(pts),
    z: [z0, z1],
  });
  const s0 = add(n0, r, EDGE);
  const e1 = add(n1, r, EDGE);
  const s2 = add(n1, r, -EDGE);
  const e3 = add(n0, r, -EDGE);
  return [
    // Peel off the deck edge, run alongside, then turn square onto the boulevard.
    mk(0, cubic(s0, add(add(s0, u, arm), r, 18), add(pR, back, bend), pR, 18), z, 0),
    mk(1, cubic(pR, add(pR, ahead, bend), add(add(e1, u, -arm), r, 18), e1, 18), 0, z),
    mk(2, cubic(s2, add(add(s2, u, -arm), r, -18), add(pL, ahead, bend), pL, 18), z, 0),
    mk(3, cubic(pL, add(pL, back, bend), add(add(e3, u, arm), r, -18), e3, 18), 0, z),
  ];
}

export interface CloverRamp extends RampGeom {
  from: { way: Way; n: number };
  to: { way: Way; n: number };
}

/** A cloverleaf's eight ramps: per deck and direction, an outer right turn and a loop. */
export function cloverRamps(c: Clover): CloverRamp[] {
  const out: CloverRamp[] = [];
  const C = c.pt;
  const dirs: Record<Way, Pt> = {
    E: motorwayDir('E', c.k, c.nodes.E[1].t + (c.nodes.E[2].t - c.nodes.E[1].t) / 2),
    N: motorwayDir('N', c.m, c.nodes.N[1].t + (c.nodes.N[2].t - c.nodes.N[1].t) / 2),
  };
  const D = MOTORWAY_WIDTH / 2 + LOOP_GAP + LOOP_R;
  for (const X of ['E', 'N'] as const) {
    const Y = other(X);
    const uX = dirs[X];
    const uY = dirs[Y];
    for (const delta of [1, -1] as const) {
      const h = { x: uX.x * delta, y: uX.y * delta };
      const r = rightOf(h);
      const sigma = dot(uY, r) > 0 ? 1 : -1;
      const v = { x: uY.x * sigma, y: uY.y * sigma };
      const sinPhi = Math.abs(h.x * v.y - h.y * v.x) || 1;
      const zX = DECK[X];
      const zY = DECK[Y];
      // Outer ramp: leave before the crossing, sweep round outside the loop.
      {
        const fromN = delta > 0 ? 0 : 3;
        const toN = sigma > 0 ? 3 : 0;
        const a0 = add(c.nodes[X][fromN].pt, r, EDGE);
        const b0 = add(c.nodes[Y][toN].pt, rightOf(v), EDGE);
        const diag = unit(-h.x + v.x, -h.y + v.y);
        const oLoop = add(C, { x: -h.x + v.x, y: -h.y + v.y }, D / sinPhi);
        const m = add(oLoop, diag, LOOP_R + 36);
        const pts = spline([a0, add(a0, h, 90), m, add(b0, v, -90), b0], 10);
        out.push({
          id: `r:c:${c.k}:${c.m}:${X}:${delta > 0 ? 'p' : 'n'}:o`,
          line: makeLine(pts),
          z: [zX, zY],
          from: { way: X, n: fromN },
          to: { way: Y, n: toN },
        });
      }
      // Loop: pass the crossing, leave right, turn 270° and join the other deck.
      {
        const fromN = delta > 0 ? 2 : 1;
        const toN = sigma > 0 ? 2 : 1;
        const O = add(C, { x: h.x + v.x, y: h.y + v.y }, D / sinPhi);
        const footX = add(C, h, dot({ x: O.x - C.x, y: O.y - C.y }, h));
        const footY = add(C, v, dot({ x: O.x - C.x, y: O.y - C.y }, v));
        const nX = unit(O.x - footX.x, O.y - footX.y);
        const nY = unit(O.x - footY.x, O.y - footY.y);
        const t1 = add(footX, nX, MOTORWAY_WIDTH / 2 + LOOP_GAP);
        const t2 = add(footY, nY, MOTORWAY_WIDTH / 2 + LOOP_GAP);
        const away = { x: -v.x, y: -v.y };
        const s = add(c.nodes[X][fromN].pt, r, EDGE);
        const e = add(c.nodes[Y][toN].pt, rightOf(away), EDGE);
        const th1 = Math.atan2(t1.y - O.y, t1.x - O.x);
        const th2 = Math.atan2(t2.y - O.y, t2.x - O.x);
        // Turn the way that starts along h (clockwise on screen for a right loop).
        const sgn = dot({ x: -Math.sin(th1), y: Math.cos(th1) }, h) > 0 ? 1 : -1;
        let sweep = (th2 - th1) * sgn;
        while (sweep <= 0) sweep += Math.PI * 2;
        // Ease off the deck edge and onto the circle a little way round it,
        // turning all along, and ease back onto the other deck the same way:
        // no straight stub, no kink where the ramp leaves or joins.
        const onCircle = (phi: number): [Pt, Pt] => {
          const th = th1 + sgn * phi;
          return [
            { x: O.x + Math.cos(th) * LOOP_R, y: O.y + Math.sin(th) * LOOP_R },
            { x: -Math.sin(th) * sgn, y: Math.cos(th) * sgn },
          ];
        };
        // Where the circle sits far down the deck (an acute corner) the
        // ramp meets it early; where it sits close (an obtuse one), later.
        const easeIn = easeAngle(s, h, onCircle);
        const easeOut = easeAngle(e, { x: -away.x, y: -away.y }, (a) => {
          const [q, dq] = onCircle(sweep - a);
          return [q, { x: -dq.x, y: -dq.y }];
        });
        const [pa, da] = onCircle(easeIn);
        const [pb, db] = onCircle(sweep - easeOut);
        const kIn = Math.hypot(pa.x - s.x, pa.y - s.y) * 0.42;
        const kOut = Math.hypot(e.x - pb.x, e.y - pb.y) * 0.42;
        const pts: Pt[] = cubic(s, add(s, h, kIn), add(pa, da, -kIn), pa, 10);
        const arc = sweep - easeIn - easeOut;
        const steps = Math.ceil(arc / 0.12);
        for (let n = 1; n <= steps; n += 1) pts.push(onCircle(easeIn + arc * (n / steps))[0]);
        pts.push(...cubic(pb, add(pb, db, kOut), add(e, away, -kOut), e, 10).slice(1));
        out.push({
          id: `r:c:${c.k}:${c.m}:${X}:${delta > 0 ? 'p' : 'n'}:l`,
          line: makeLine(pts),
          z: [zX, zY],
          from: { way: X, n: fromN },
          to: { way: Y, n: toN },
        });
      }
    }
  }
  return out;
}

/** Parse a ramp id into its interchange. */
export function rampGeom(id: string): RampGeom | CloverRamp | undefined {
  const parts = id.split(':');
  if (parts[1] === 'd') {
    const d = diamondByKey(parts.slice(2, 5).join(':'));
    return d ? diamondRamps(d)[Number(parts[5])] : undefined;
  }
  if (parts[1] === 'c') {
    return cloverRamps(cloverOf(Number(parts[2]), Number(parts[3]))).find((r) => r.id === id);
  }
  return undefined;
}

/** Cloverleafs whose grounds could touch the rectangle. */
export function cloversIn(x0: number, y0: number, x1: number, y1: number): Clover[] {
  const out: Clover[] = [];
  for (const k of motorwaysNear('E', y0 - 600, y1 + 600)) {
    for (const m of motorwaysNear('N', x0 - 600, x1 + 600)) {
      const p = motorwayMeet(k, m);
      if (p.x > x0 - 600 && p.x < x1 + 600 && p.y > y0 - 600 && p.y < y1 + 600)
        out.push(cloverOf(k, m));
    }
  }
  return out;
}

export type { Seed };
