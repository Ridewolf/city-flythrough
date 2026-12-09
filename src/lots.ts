/**
 * What stands in each district: buildings set along the streets they face,
 * trees, parked cars, parks, squares, pitches and stadiums.
 *
 * Buildings are laid lot by lot along every street front (boulevards first, so
 * corners face the main road), each lot checked against the roads, viaducts,
 * the river and the lots already placed. Districts decide the lots: towers
 * downtown, terraces in the mid-rise belt and the old towns, houses with
 * yards in the suburbs, sheds and tanks in the works. Before the buildings, a
 * district may keep an open spot: a square with a fountain, a pocket park, a
 * pitch. Parks get paths, ponds, woods, sometimes a stadium.
 *
 * Pure per district and memoized, like the network.
 */
import {
  corners,
  inside,
  type Line,
  makeLine,
  overlaps,
  type Pt,
  quad,
  type Rect,
  walk,
} from './geom';
import { type Net, net as sharedNet } from './graph';
import { type District, density, hash, interchangeAt, waterGap } from './land';
import {
  boundary,
  cellSides,
  type Face,
  faceInfo,
  PED_WIDTH,
  roadWidth,
  vertexJunction,
} from './network';

export type BuildingKind = 'tower' | 'block' | 'terrace' | 'house' | 'shed' | 'tank' | 'kiosk';
export type Roof = 'flat' | 'gable' | 'saw' | 'round';

export interface Building {
  rect: Rect;
  /** Extrusion height, px. */
  height: number;
  kind: BuildingKind;
  roof: Roof;
  /** 0..1 colour variation. */
  tone: number;
  /** 0..1: how much of it is lit at night. */
  lit: number;
  /** A narrower top storey set back on the roof (towers). */
  crown: { rect: Rect; height: number } | null;
}

export interface Tree {
  x: number;
  y: number;
  r: number;
  tone: number;
}

export interface Parked {
  x: number;
  y: number;
  ux: number;
  uy: number;
  tone: number;
}

export interface Ellipse {
  x: number;
  y: number;
  rx: number;
  ry: number;
  rot: number;
}

export interface Plan {
  face: Face;
  buildings: Building[];
  trees: Tree[];
  parked: Parked[];
  /** Footpaths through parks. */
  paths: Pt[][];
  ponds: Ellipse[];
  /** Sports pitches. */
  pitches: Rect[];
  /** Paved squares. */
  squares: Rect[];
  /** Paved round plazas. */
  plazas: Ellipse[];
  /** Backyard pools. */
  pools: Rect[];
  /** Stadium bowl: the stand is the ring between `outer` and `inner`. */
  stadium: { outer: Ellipse; inner: Ellipse; height: number } | null;
  fountains: Array<{ x: number; y: number; r: number }>;
}

function seeded(seed: number): () => number {
  let s = seed >>> 0 || 1;
  return () => {
    s = (s * 1664525 + 1013904223) >>> 0;
    return s / 2 ** 32;
  };
}

/** Distance from an oriented rectangle to segment a→b (0 when they touch). */
export function rectSegDist(r: Rect, ax: number, ay: number, bx: number, by: number): number {
  const tu = (x: number, y: number): number => (x - r.cx) * r.ux + (y - r.cy) * r.uy;
  const tv = (x: number, y: number): number => -(x - r.cx) * r.uy + (y - r.cy) * r.ux;
  const au = tu(ax, ay);
  const av = tv(ax, ay);
  const bu = tu(bx, by);
  const bv = tv(bx, by);
  const du = bu - au;
  const dv = bv - av;
  // Clip the segment against the box (Liang–Barsky): any overlap → 0.
  let t0 = 0;
  let t1 = 1;
  let crosses = true;
  for (const [p, q] of [
    [-du, au + r.hw],
    [du, r.hw - au],
    [-dv, av + r.hh],
    [dv, r.hh - av],
  ] as const) {
    if (p === 0) {
      if (q < 0) {
        crosses = false;
        break;
      }
      continue;
    }
    const t = q / p;
    if (p < 0) t0 = Math.max(t0, t);
    else t1 = Math.min(t1, t);
    if (t0 > t1) {
      crosses = false;
      break;
    }
  }
  if (crosses) return 0;
  const pointRect = (u: number, v: number): number =>
    Math.hypot(Math.max(0, Math.abs(u) - r.hw), Math.max(0, Math.abs(v) - r.hh));
  let best = Math.min(pointRect(au, av), pointRect(bu, bv));
  const l2 = du * du + dv * dv;
  for (const [cu, cv] of [
    [-r.hw, -r.hh],
    [r.hw, -r.hh],
    [r.hw, r.hh],
    [-r.hw, r.hh],
  ] as const) {
    const t = l2 ? Math.max(0, Math.min(1, ((cu - au) * du + (cv - av) * dv) / l2)) : 0;
    best = Math.min(best, Math.hypot(au + du * t - cu, av + dv * t - cv));
  }
  return best;
}

type Capsule = [number, number, number, number, number];

/** Roads as capsules in a coarse grid, for fast "does this lot touch a road" checks. */
class Obstacles {
  private cells = new Map<number, Capsule[]>();
  private static readonly SIZE = 48;
  private static k(cx: number, cy: number): number {
    return cx * 100003 + cy;
  }

  add(ax: number, ay: number, bx: number, by: number, r: number): void {
    const S = Obstacles.SIZE;
    for (
      let x = Math.floor((Math.min(ax, bx) - r) / S);
      x <= Math.floor((Math.max(ax, bx) + r) / S);
      x += 1
    ) {
      for (
        let y = Math.floor((Math.min(ay, by) - r) / S);
        y <= Math.floor((Math.max(ay, by) + r) / S);
        y += 1
      ) {
        const key = Obstacles.k(x, y);
        const list = this.cells.get(key);
        if (list) list.push([ax, ay, bx, by, r]);
        else this.cells.set(key, [[ax, ay, bx, by, r]]);
      }
    }
  }

  addLine(line: Line, r: number): void {
    for (let n = 0; n < line.pts.length - 1; n += 1) {
      const a = line.pts[n] as Pt;
      const b = line.pts[n + 1] as Pt;
      this.add(a.x, a.y, b.x, b.y, r);
    }
  }

  hits(rect: Rect): boolean {
    const S = Obstacles.SIZE;
    const ext = rect.hw + rect.hh;
    for (let x = Math.floor((rect.cx - ext) / S); x <= Math.floor((rect.cx + ext) / S); x += 1) {
      for (let y = Math.floor((rect.cy - ext) / S); y <= Math.floor((rect.cy + ext) / S); y += 1) {
        const list = this.cells.get(Obstacles.k(x, y));
        if (!list) continue;
        for (const [ax, ay, bx, by, r] of list)
          if (rectSegDist(rect, ax, ay, bx, by) < r) return true;
      }
    }
    return false;
  }
}

/** Placed rectangles, gridded for overlap checks. */
class Placed {
  private cells = new Map<number, Rect[]>();
  private static readonly SIZE = 64;
  private static k(cx: number, cy: number): number {
    return cx * 100003 + cy;
  }
  private span(r: Rect): [number, number, number, number] {
    const ext = r.hw + r.hh;
    const S = Placed.SIZE;
    return [
      Math.floor((r.cx - ext) / S),
      Math.floor((r.cx + ext) / S),
      Math.floor((r.cy - ext) / S),
      Math.floor((r.cy + ext) / S),
    ];
  }
  hits(r: Rect, margin: number): boolean {
    const [x0, x1, y0, y1] = this.span(r);
    for (let x = x0; x <= x1; x += 1) {
      for (let y = y0; y <= y1; y += 1) {
        for (const o of this.cells.get(Placed.k(x, y)) ?? [])
          if (overlaps(r, o, margin)) return true;
      }
    }
    return false;
  }
  add(r: Rect): void {
    const [x0, x1, y0, y1] = this.span(r);
    for (let x = x0; x <= x1; x += 1) {
      for (let y = y0; y <= y1; y += 1) {
        const k = Placed.k(x, y);
        const list = this.cells.get(k);
        if (list) list.push(r);
        else this.cells.set(k, [r]);
      }
    }
  }
}

interface Front {
  line: Line;
  width: number;
  major: boolean;
  ped: boolean;
  /** A boulevard round the district: only one side faces in. */
  edge: boolean;
}

interface LotSpec {
  width: [number, number];
  depth: [number, number];
  setback: number;
  gap: number;
  height: (rand: () => number, d: number) => number;
  kind: BuildingKind;
  roof: (rand: () => number) => Roof;
}

const flat = (): Roof => 'flat';

const SPECS: Record<'tower' | 'block' | 'terrace' | 'house' | 'shed', LotSpec> = {
  tower: {
    width: [30, 58],
    depth: [34, 64],
    setback: 4,
    gap: 3,
    height: (r, d) => 34 + r() * 70 * (0.5 + d),
    kind: 'tower',
    roof: flat,
  },
  block: {
    width: [24, 40],
    depth: [20, 30],
    setback: 4,
    gap: 0.8,
    height: (r) => 14 + r() * 22,
    kind: 'block',
    roof: flat,
  },
  terrace: {
    width: [14, 26],
    depth: [16, 24],
    setback: 2,
    gap: 0.4,
    height: (r) => 11 + r() * 12,
    kind: 'terrace',
    roof: (r) => (r() < 0.55 ? 'gable' : 'flat'),
  },
  house: {
    width: [17, 25],
    depth: [11, 15],
    setback: 6,
    gap: 3.5,
    height: (r) => 6 + r() * 4,
    kind: 'house',
    roof: (r) => (r() < 0.85 ? 'gable' : 'flat'),
  },
  shed: {
    width: [46, 90],
    depth: [34, 64],
    setback: 7,
    gap: 6,
    height: (r) => 9 + r() * 9,
    kind: 'shed',
    roof: (r) => (r() < 0.6 ? 'saw' : 'flat'),
  },
};

function specFor(face: Face): LotSpec {
  if (face.plan === 'works') return SPECS.shed;
  if (face.plan === 'organic') return face.district === 'homes' ? SPECS.house : SPECS.terrace;
  switch (face.district) {
    case 'core':
      return SPECS.tower;
    case 'mid':
      return SPECS.block;
    case 'works':
      return SPECS.shed;
    default:
      return SPECS.house;
  }
}

/** Lay out district (I, J). */
export function planFace(I: number, J: number, n: Net = sharedNet): Plan {
  const face = faceInfo(I, J);
  const plan: Plan = {
    face,
    buildings: [],
    trees: [],
    parked: [],
    paths: [],
    ponds: [],
    pitches: [],
    squares: [],
    plazas: [],
    pools: [],
    stadium: null,
    fountains: [],
  };
  const poly = face.poly;
  if (poly.length < 3) return plan;
  const rand = seeded(hash(I, J, 300) * 2 ** 31 + 7);
  const between = (range: [number, number]): number => range[0] + rand() * (range[1] - range[0]);
  const c = face.centre;
  const bound = boundary(I, J);
  const graph = n.graph(I, J);

  // Fronts: the boulevards round the district, then its own streets.
  const fronts: Front[] = [];
  for (const side of bound.sides) {
    if (side.line)
      fronts.push({
        line: side.line,
        width: roadWidth(side.lanes),
        major: true,
        ped: false,
        edge: true,
      });
  }
  for (const r of graph.roads.values()) {
    if (r.kind === 'street') {
      fronts.push({ line: r.line, width: r.width, major: r.lanes > 1, ped: r.ped, edge: false });
    }
  }

  const obstacles = new Obstacles();
  for (const f of fronts) obstacles.addLine(f.line, f.width / 2 + 2);
  for (const side of cellSides(I, J)) {
    const v = vertexJunction(side.v0);
    obstacles.add(v.x, v.y, v.x, v.y, 52);
  }
  let bx0 = Number.POSITIVE_INFINITY;
  let by0 = Number.POSITIVE_INFINITY;
  let bx1 = Number.NEGATIVE_INFINITY;
  let by1 = Number.NEGATIVE_INFINITY;
  for (const p of poly) {
    bx0 = Math.min(bx0, p.x);
    by0 = Math.min(by0, p.y);
    bx1 = Math.max(bx1, p.x);
    by1 = Math.max(by1, p.y);
  }
  // Viaducts and ramps over the district: nothing is built underneath.
  for (const r of n.near(bx0, by0, bx1, by1).roads) {
    if (r.kind === 'motorway' || r.kind === 'ramp') obstacles.addLine(r.line, r.width / 2 + 10);
  }
  for (const jn of graph.junctions.values()) {
    if (jn.control === 'end') obstacles.add(jn.x, jn.y, jn.x, jn.y, 15);
  }

  const placed = new Placed();
  const dens = density(c.x, c.y);

  const dryLand = (x: number, y: number, pad: number): boolean =>
    inside(poly, x, y) && waterGap(x, y) >= pad && interchangeAt(x, y) === null;

  const fits = (r: Rect, margin: number): boolean => {
    for (const q of corners(r)) if (!dryLand(q.x, q.y, 6)) return false;
    if (!dryLand(r.cx, r.cy, 6)) return false;
    return !obstacles.hits(r) && !placed.hits(r, margin);
  };

  const addTree = (x: number, y: number, r: number): void => {
    const rect: Rect = { cx: x, cy: y, ux: 1, uy: 0, hw: r * 0.7, hh: r * 0.7 };
    if (!dryLand(x, y, r) || obstacles.hits(rect) || placed.hits(rect, 0)) return;
    plan.trees.push({ x, y, r, tone: rand() });
  };

  const clump = (count: number, cx: number, cy: number, spread: number): void => {
    for (let k = 0; k < count; k += 1) {
      const t = rand() * Math.PI * 2;
      const d = Math.sqrt(rand()) * spread;
      addTree(cx + Math.cos(t) * d, cy + Math.sin(t) * d, 4 + rand() * 5);
    }
  };

  /** Direction of the nearest front at (x, y). */
  const alongAt = (x: number, y: number): Pt => {
    let best = Number.POSITIVE_INFINITY;
    let dir: Pt = { x: 1, y: 0 };
    for (const f of fronts) {
      for (let k = 0; k < f.line.pts.length - 1; k += 1) {
        const a = f.line.pts[k] as Pt;
        const b = f.line.pts[k + 1] as Pt;
        const dx = b.x - a.x;
        const dy = b.y - a.y;
        const l2 = dx * dx + dy * dy || 1;
        const t = Math.max(0, Math.min(1, ((x - a.x) * dx + (y - a.y) * dy) / l2));
        const d = Math.hypot(a.x + dx * t - x, a.y + dy * t - y);
        if (d < best) {
          best = d;
          const l = Math.sqrt(l2);
          dir = { x: dx / l, y: dy / l };
        }
      }
    }
    return dir;
  };

  /** Find room for a w × h open spot around (x, y); reserve it. */
  const reserve = (
    x: number,
    y: number,
    w: number,
    h: number,
    tries: number,
    spread: number,
  ): Rect | null => {
    for (let k = 0; k < tries; k += 1) {
      const px = x + (rand() - 0.5) * spread;
      const py = y + (rand() - 0.5) * spread;
      const u = alongAt(px, py);
      for (const scale of [1, 0.8, 0.62]) {
        const r: Rect = {
          cx: px,
          cy: py,
          ux: u.x,
          uy: u.y,
          hw: (w * scale) / 2,
          hh: (h * scale) / 2,
        };
        if (fits(r, 4)) {
          placed.add(r);
          return r;
        }
      }
    }
    return null;
  };

  // ── open spots first, so the buildings close round them ──

  if (face.plan === 'radial' && face.hub) {
    const h = face.hub;
    plan.plazas.push({ x: h.x, y: h.y, rx: 50, ry: 50, rot: 0 });
    plan.fountains.push({ x: h.x, y: h.y, r: 13 });
    placed.add({ cx: h.x, cy: h.y, ux: 1, uy: 0, hw: 50, hh: 50 });
  }

  if (face.plan === 'organic') {
    // Squares where the walking lanes meet, nearest the middle first.
    const nodes = [...graph.junctions.values()]
      .filter((j) => j.roads.length >= 3 && Math.hypot(j.x - c.x, j.y - c.y) < 260)
      .sort((a, b) => Math.hypot(a.x - c.x, a.y - c.y) - Math.hypot(b.x - c.x, b.y - c.y));
    let made = 0;
    for (const j of nodes) {
      if (made >= 2) break;
      const r = 26 + rand() * 12;
      const rect: Rect = { cx: j.x, cy: j.y, ux: 1, uy: 0, hw: r, hh: r };
      if (placed.hits(rect, 30)) continue;
      placed.add(rect);
      plan.plazas.push({ x: j.x, y: j.y, rx: r, ry: r, rot: 0 });
      if (made === 0) plan.fountains.push({ x: j.x, y: j.y, r: 8 });
      made += 1;
    }
  }

  if (face.plan === 'park') {
    const roll = hash(I, J, 310);
    if (roll < 0.3) {
      // A stadium in the park, with its car parks.
      const rx = 118;
      const ry = 88;
      const spot = reserve(c.x, c.y, rx * 2 + 60, ry * 2 + 60, 24, 300);
      if (spot) {
        const rot = Math.atan2(spot.uy, spot.ux);
        const outer: Ellipse = { x: spot.cx, y: spot.cy, rx, ry, rot };
        const inner: Ellipse = { x: spot.cx, y: spot.cy, rx: rx * 0.7, ry: ry * 0.62, rot };
        plan.stadium = { outer, inner, height: 18 + rand() * 10 };
        plan.pitches.push({
          cx: spot.cx,
          cy: spot.cy,
          ux: spot.ux,
          uy: spot.uy,
          hw: inner.rx * 0.8,
          hh: inner.ry * 0.72,
        });
        for (const side of [1, -1]) {
          for (let row = 0; row < 3; row += 1) {
            for (let k = -10; k <= 10; k += 1) {
              if (rand() < 0.3) continue;
              const along = k * 10;
              const across = side * (ry + 46 + row * 16);
              const x = spot.cx + spot.ux * along - spot.uy * across;
              const y = spot.cy + spot.uy * along + spot.ux * across;
              const r: Rect = { cx: x, cy: y, ux: -spot.uy, uy: spot.ux, hw: 4.6, hh: 2.3 };
              if (!fits(r, 0.6)) continue;
              placed.add(r);
              plan.parked.push({ x, y, ux: -spot.uy, uy: spot.ux, tone: rand() });
            }
          }
        }
      }
    } else if (roll < 0.55) {
      for (let k = 0; k < 4; k += 1) {
        const p = reserve(c.x, c.y, 100, 66, 10, 520);
        if (p) plan.pitches.push(p);
      }
    }
    // Paths between the middles of opposite sides, bowed; ponds; woods.
    const mids = bound.sides
      .filter((s) => s.line)
      .map((s) => walk(s.line as Line, (s.line as Line).len / 2));
    const half = Math.ceil(mids.length / 2);
    for (let k = 0; k < Math.min(3, half); k += 1) {
      const p = mids[k] as Pt;
      const q = mids[(k + half) % mids.length] as Pt;
      const l = Math.hypot(q.x - p.x, q.y - p.y) || 1;
      const bow = (rand() - 0.5) * 220;
      const mid = {
        x: (p.x + q.x) / 2 - ((q.y - p.y) / l) * bow,
        y: (p.y + q.y) / 2 + ((q.x - p.x) / l) * bow,
      };
      const path = quad(p, mid, q, 18);
      plan.paths.push(path);
      const line = makeLine(path);
      for (let s = 0; s < line.len; s += 8) {
        const at = walk(line, s);
        obstacles.add(at.x, at.y, at.x, at.y, 5);
      }
    }
    for (let k = 0; k < 2; k += 1) {
      if (rand() > 0.65) continue;
      const rx = 36 + rand() * 50;
      const ry = 24 + rand() * 30;
      const spot = reserve(c.x, c.y, rx * 2 + 10, ry * 2 + 10, 14, 560);
      if (spot)
        plan.ponds.push({ x: spot.cx, y: spot.cy, rx, ry, rot: Math.atan2(spot.uy, spot.ux) });
    }
    const woods = 26 + Math.floor(rand() * 14);
    for (let k = 0; k < woods; k += 1) {
      clump(
        18 + Math.floor(rand() * 22),
        c.x + (rand() - 0.5) * 900,
        c.y + (rand() - 0.5) * 900,
        40 + rand() * 60,
      );
    }
    for (let k = 0; k < 120; k += 1)
      addTree(c.x + (rand() - 0.5) * 950, c.y + (rand() - 0.5) * 950, 4 + rand() * 4);
    const pav = reserve(c.x, c.y, 20, 13, 12, 500);
    if (pav) {
      plan.buildings.push({
        rect: pav,
        height: 5,
        kind: 'kiosk',
        roof: 'flat',
        tone: rand(),
        lit: rand(),
        crown: null,
      });
    }
  } else {
    // A pocket: a square in town, a small park or a pitch further out.
    const pockets = face.district === 'core' ? 2 : face.district === 'works' ? 0 : 1;
    for (let k = 0; k < pockets; k += 1) {
      const roll = rand();
      const town = face.district === 'core' || face.district === 'mid';
      const spot = reserve(c.x, c.y, town ? 104 : 96, town ? 78 : 64, 30, 620);
      if (!spot) continue;
      if (town && roll < 0.6) {
        plan.squares.push(spot);
        plan.fountains.push({ x: spot.cx, y: spot.cy, r: 9 });
        for (const [sx, sy] of [
          [1, 1],
          [1, -1],
          [-1, 1],
          [-1, -1],
        ] as const) {
          const x = spot.cx + spot.ux * sx * (spot.hw - 8) - spot.uy * sy * (spot.hh - 8);
          const y = spot.cy + spot.uy * sx * (spot.hw - 8) + spot.ux * sy * (spot.hh - 8);
          plan.trees.push({ x, y, r: 5, tone: rand() });
        }
      } else if (roll < 0.8 && face.district !== 'core') {
        plan.pitches.push({ ...spot, hw: spot.hw - 6, hh: spot.hh - 6 });
      } else {
        for (let t = 0; t < 14; t += 1) {
          const x = spot.cx + (rand() - 0.5) * spot.hw * 1.7;
          const y = spot.cy + (rand() - 0.5) * spot.hh * 1.7;
          plan.trees.push({ x, y, r: 4 + rand() * 4, tone: rand() });
        }
      }
    }
  }

  // ── buildings along the fronts ──

  const spec = specFor(face);
  const frontage = (f: Front, side: 1 | -1, s: LotSpec): void => {
    let at0 = 6 + rand() * 8;
    while (at0 < f.line.len - 8) {
      const w = between(s.width);
      const at = walk(f.line, Math.min(f.line.len, at0 + w / 2));
      const d = between(s.depth);
      const nx = -at.ty * side;
      const ny = at.tx * side;
      const off = f.width / 2 + s.setback + d / 2;
      const rect: Rect = {
        cx: at.x + nx * off,
        cy: at.y + ny * off,
        ux: at.tx,
        uy: at.ty,
        hw: Math.max(3, w / 2 - s.gap / 2),
        hh: d / 2,
      };
      if (!fits(rect, s.gap * 0.5)) {
        at0 += w * 0.45;
        continue;
      }
      placed.add(rect);
      at0 += w;
      plan.buildings.push(makeBuilding(rect, s, rand, dens, f.major));
      // A second row behind the first closes the block round its courtyard.
      if (s.kind === 'block' || s.kind === 'tower' || s.kind === 'terrace') {
        const d2 = between(s.depth) * (s.kind === 'tower' ? 0.8 : 0.9);
        const off2 = off + d / 2 + 1.5 + d2 / 2;
        const back: Rect = {
          cx: at.x + nx * off2,
          cy: at.y + ny * off2,
          ux: at.tx,
          uy: at.ty,
          hw: rect.hw,
          hh: d2 / 2,
        };
        if (rand() < 0.8 && fits(back, s.gap * 0.5)) {
          placed.add(back);
          plan.buildings.push(makeBuilding(back, s, rand, dens * 0.85, false));
        }
      }
      if (s.kind === 'house') {
        const back = off + d / 2 + 7 + rand() * 6;
        addTree(
          at.x + nx * back + at.tx * (rand() - 0.5) * w,
          at.y + ny * back + at.ty * (rand() - 0.5) * w,
          3.5 + rand() * 3,
        );
        if (rand() < 0.14) {
          const pool: Rect = {
            cx: at.x + nx * (back + 2),
            cy: at.y + ny * (back + 2),
            ux: at.tx,
            uy: at.ty,
            hw: 4 + rand() * 2,
            hh: 2.5 + rand(),
          };
          if (fits(pool, 1)) {
            placed.add(pool);
            plan.pools.push(pool);
          }
        }
      }
    }
  };

  /** Which sides of a front face into the district: both for its own streets. */
  const intoFace = (f: Front): Array<1 | -1> => {
    if (!f.edge) return [1, -1];
    const mid = walk(f.line, f.line.len / 2);
    return [inside(poly, mid.x - mid.ty * 20, mid.y + mid.tx * 20) ? 1 : -1];
  };

  if (face.plan !== 'park') {
    const ordered = [...fronts].sort(
      (a, b) => Number(b.major) - Number(a.major) || Number(a.ped) - Number(b.ped),
    );
    for (const f of ordered) for (const side of intoFace(f)) frontage(f, side, spec);
    // Fill the deep middles of downtown blocks and works yards.
    {
      const tries = spec.kind === 'shed' ? 120 : spec.kind === 'house' ? 260 : 220;
      // Smaller than the frontage: what fits behind it.
      const fill = spec.kind === 'tower' ? 0.72 : 1;
      for (let k = 0; k < tries; k += 1) {
        const x = c.x + (rand() - 0.5) * 900;
        const y = c.y + (rand() - 0.5) * 900;
        const u = alongAt(x, y);
        const rect: Rect = {
          cx: x,
          cy: y,
          ux: u.x,
          uy: u.y,
          hw: (between(spec.width) / 2) * fill,
          hh: (between(spec.depth) / 2) * fill,
        };
        if (!fits(rect, spec.gap + 1)) continue;
        placed.add(rect);
        plan.buildings.push(makeBuilding(rect, spec, rand, dens * 0.8, false));
      }
    }
  }

  if (face.plan === 'works' || face.district === 'works') {
    for (let k = 0; k < 90; k += 1) {
      const x = c.x + (rand() - 0.5) * 820;
      const y = c.y + (rand() - 0.5) * 820;
      if (rand() < 0.45) {
        const r = 8 + rand() * 9;
        const rect: Rect = { cx: x, cy: y, ux: 1, uy: 0, hw: r, hh: r };
        if (fits(rect, 3)) {
          placed.add(rect);
          plan.buildings.push({
            rect,
            height: 10 + rand() * 14,
            kind: 'tank',
            roof: 'round',
            tone: rand(),
            lit: 0,
            crown: null,
          });
        }
      } else {
        const u = alongAt(x, y);
        const rect: Rect = { cx: x, cy: y, ux: u.x, uy: u.y, hw: 7, hh: 2.6 };
        if (fits(rect, 1)) {
          placed.add(rect);
          plan.buildings.push({
            rect,
            height: 3 + Math.floor(rand() * 3) * 2.6,
            kind: 'kiosk',
            roof: 'flat',
            tone: rand(),
            lit: 0,
            crown: null,
          });
        }
      }
    }
  }

  // ── greenery and parked cars ──

  const leafy = face.district === 'mid' || face.district === 'homes' || face.district === 'green';
  for (const f of fronts) {
    if (f.ped) {
      // Walking streets: a row of trees down each side.
      for (const side of [1, -1] as const) {
        for (let s = 12; s < f.line.len - 12; s += 26) {
          const at = walk(f.line, s);
          const off = PED_WIDTH / 2 + 3;
          addTree(at.x - at.ty * side * off, at.y + at.tx * side * off, 3.2);
        }
      }
      continue;
    }
    if (face.district === 'works' || face.plan === 'works') continue;
    const step = leafy ? 15 : 19;
    for (const side of intoFace(f)) {
      for (let s = 9; s < f.line.len - 9; s += step + rand() * 6) {
        const at = walk(f.line, s);
        const off = f.width / 2 + 3.6;
        addTree(at.x - at.ty * side * off, at.y + at.tx * side * off, 2.8 + rand() * 1.8);
      }
    }
  }

  if (face.plan !== 'park') {
    for (const f of fronts) {
      if (f.major || f.ped) continue;
      for (const side of [1, -1] as const) {
        for (let s = 14; s < f.line.len - 14; s += 10.5 + rand() * 3) {
          if (rand() < (face.district === 'works' || face.plan === 'works' ? 0.7 : 0.28)) continue;
          const at = walk(f.line, s);
          const off = f.width / 2 + 2.6;
          const x = at.x - at.ty * side * off;
          const y = at.y + at.tx * side * off;
          const r: Rect = { cx: x, cy: y, ux: at.tx, uy: at.ty, hw: 5, hh: 2.4 };
          if (placed.hits(r, 0.5) || !inside(poly, x, y)) continue;
          placed.add(r);
          plan.parked.push({ x, y, ux: at.tx, uy: at.ty, tone: rand() });
        }
      }
    }
  }

  // Courtyards and leftover ground: a jittered grid of trees where there is room.
  if (face.plan !== 'park') {
    const share: Record<District, number> = {
      core: 0.4,
      mid: 0.6,
      homes: 0.5,
      works: 0.12,
      green: 0.7,
    };
    const p = face.plan === 'works' ? 0.08 : share[face.district];
    const step = 12;
    for (let y = by0 + step / 2; y < by1; y += step) {
      for (let x = bx0 + step / 2; x < bx1; x += step) {
        if (rand() > p) continue;
        addTree(x + (rand() - 0.5) * step * 0.8, y + (rand() - 0.5) * step * 0.8, 3 + rand() * 3.4);
      }
    }
  }
  return plan;
}

function makeBuilding(
  rect: Rect,
  spec: LotSpec,
  rand: () => number,
  dens: number,
  major: boolean,
): Building {
  let height = spec.height(rand, dens);
  if (spec.kind === 'tower' && major) height *= 1.15;
  let crown: Building['crown'] = null;
  if (spec.kind === 'tower' && height > 58 && rand() < 0.45) {
    crown = {
      rect: { ...rect, hw: rect.hw * (0.55 + rand() * 0.2), hh: rect.hh * (0.55 + rand() * 0.2) },
      height: height * (0.16 + rand() * 0.2),
    };
  }
  return { rect, height, kind: spec.kind, roof: spec.roof(rand), tone: rand(), lit: rand(), crown };
}

const plans = new Map<string, Plan>();

/** Memoized `planFace` over the shared network. */
export function facePlan(I: number, J: number): Plan {
  const key = `${I},${J}`;
  const hit = plans.get(key);
  if (hit) return hit;
  if (plans.size > 300) plans.clear();
  const plan = planFace(I, J);
  plans.set(key, plan);
  return plan;
}
