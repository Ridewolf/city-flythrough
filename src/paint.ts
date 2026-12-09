import { corners, LIFT, makeLine, type Pt, type Rect, slice, walk } from './geom';
import { net } from './graph';
import { hash, RIVER_HALF, riversNear, riverY } from './land';
import { alpha, type Look, shade } from './look';
import { type Building, facePlan, type Plan } from './lots';
import { type Junction, LANE_W, type Road } from './network';
import type { Ctx2D, Painter } from './tiles';

// ── shared geometry ────────────────────────────────────────────────────────

/** Height from which a deck belongs to the high layer. */
export const HIGH_Z = 24;

/** Which tile layer a road is drawn in: 0 at grade, 1 the low deck, 2 the high deck. */
export function layerOf(r: Road): 0 | 1 | 2 {
  if (r.kind !== 'motorway' && r.kind !== 'ramp') return 0;
  return Math.max(r.z[0], r.z[1]) >= HIGH_Z ? 2 : 1;
}

/** The deck layer a height on a viaduct or ramp belongs to. */
export function deckLevel(z: number): 1 | 2 {
  return z < HIGH_Z ? 1 : 2;
}

/** A run of a viaduct or ramp that lies in one deck layer: ground points and heights. */
export interface DeckPiece {
  road: Road;
  ground: Pt[];
  z: number[];
}

/**
 * Up to this height a ramp coming down to a boulevard is an ordinary road on
 * its embankment, drawn with the ground; above it, a deck.
 */
export const LOW_Z = 3;

/** The runs of road r whose height lies in [lo, hi), cut exactly at lo and hi. */
export function heightRuns(r: Road, lo: number, hi: number): DeckPiece[] {
  const [z0, z1] = r.z;
  const { pts, cum, len } = r.line;
  const within = (z: number): boolean => z >= lo && z < hi;
  const zs = pts.map((_, n) => z0 + (z1 - z0) * (len ? (cum[n] ?? len) / len : 0));
  const out: DeckPiece[] = [];
  let cur: DeckPiece | null = null;
  for (const [n, p] of pts.entries()) {
    const z = zs[n] as number;
    if (n > 0) {
      const zp = zs[n - 1] as number;
      if (within(zp) !== within(z)) {
        // Cut at the height crossed, shared with the run on the other side.
        const edge = zp < lo !== z < lo ? lo : hi;
        const q = pts[n - 1] as Pt;
        const t = (edge - zp) / (z - zp);
        const cut = { x: q.x + (p.x - q.x) * t, y: q.y + (p.y - q.y) * t };
        if (cur) {
          cur.ground.push(cut);
          cur.z.push(edge);
          if (cur.ground.length > 1) out.push(cur);
          cur = null;
        } else {
          cur = { road: r, ground: [cut], z: [edge] };
        }
      }
    }
    if (within(z)) {
      cur ??= { road: r, ground: [], z: [] };
      cur.ground.push(p);
      cur.z.push(z);
    }
  }
  if (cur && cur.ground.length > 1) out.push(cur);
  return out;
}

/**
 * The runs of a viaduct or ramp in deck layer `level`. A ramp from one deck to
 * the other is cut where it passes HIGH_Z, so each end is drawn with the deck
 * it joins and merges into it; a ramp down to a boulevard is a deck only above
 * LOW_Z.
 */
export function deckPieces(r: Road, level: 1 | 2): DeckPiece[] {
  if (r.kind !== 'motorway' && r.kind !== 'ramp') return [];
  return level === 1
    ? heightRuns(r, LOW_Z, HIGH_Z)
    : heightRuns(r, HIGH_Z, Number.POSITIVE_INFINITY);
}

/** Distance from p to a polyline. */
function distTo(p: Pt, pts: readonly Pt[]): number {
  let best = Number.POSITIVE_INFINITY;
  for (let n = 0; n < pts.length - 1; n += 1) {
    const a = pts[n] as Pt;
    const b = pts[n + 1] as Pt;
    const dx = b.x - a.x;
    const dy = b.y - a.y;
    const l2 = dx * dx + dy * dy || 1;
    const t = Math.max(0, Math.min(1, ((p.x - a.x) * dx + (p.y - a.y) * dy) / l2));
    best = Math.min(best, Math.hypot(a.x + dx * t - p.x, a.y + dy * t - p.y));
  }
  return best;
}

/**
 * Keep drawing on the piece's own side of the cuts at its ends (where it
 * goes on in the other layer), so its edge does not show across the seam.
 */
function clipCuts(c: Ctx2D, piece: DeckPiece, top: readonly Pt[]): boolean {
  const pts = piece.road.line.pts;
  const ends: Array<[Pt, Pt]> = [];
  if (piece.ground[0] !== pts[0]) ends.push([top[0] as Pt, top[1] as Pt]);
  const last = piece.ground.length - 1;
  if (piece.ground[last] !== pts[pts.length - 1]) ends.push([top[last] as Pt, top[last - 1] as Pt]);
  if (!ends.length) return false;
  c.save();
  for (const [p, q] of ends) {
    const l = Math.hypot(q.x - p.x, q.y - p.y) || 1;
    const dx = ((q.x - p.x) / l) * 2000;
    const dy = ((q.y - p.y) / l) * 2000;
    c.beginPath();
    c.moveTo(p.x - dy, p.y + dx);
    c.lineTo(p.x - dy + dx, p.y + dx + dy);
    c.lineTo(p.x + dy + dx, p.y - dx + dy);
    c.lineTo(p.x + dy, p.y - dx);
    c.closePath();
    c.clip();
  }
  return true;
}

/** A deck piece's points (or points beside it) raised to their heights. */
function lift(piece: DeckPiece, pts: readonly Pt[] = piece.ground): Pt[] {
  return pts.map((p, n) => {
    const z = piece.z[n] ?? 0;
    return { x: p.x + LIFT.x * z, y: p.y + LIFT.y * z };
  });
}

function trace(c: Ctx2D, pts: readonly Pt[]): void {
  c.beginPath();
  for (const [n, p] of pts.entries()) {
    if (n) c.lineTo(p.x, p.y);
    else c.moveTo(p.x, p.y);
  }
}

/** A polyline moved sideways by `off` (positive = to the right of its direction). */
export function offsetLine(pts: readonly Pt[], off: number): Pt[] {
  return pts.map((p, n) => {
    const a = pts[Math.max(0, n - 1)] as Pt;
    const b = pts[Math.min(pts.length - 1, n + 1)] as Pt;
    const l = Math.hypot(b.x - a.x, b.y - a.y) || 1;
    return { x: p.x - ((b.y - a.y) / l) * off, y: p.y + ((b.x - a.x) / l) * off };
  });
}

/** Width of a roundabout's carriageway: one ring, or two for wide roads. */
export function ringWidth(j: Junction): number {
  let lanes = 1;
  for (const id of j.roads) lanes = Math.max(lanes, net.road(id)?.lanes ?? 1);
  return lanes >= 2 ? 2 * LANE_W + LANE_W + 8 : LANE_W + 8;
}

/** How far short of junction j the markings of road r stop. */
function clearance(j: Junction | undefined, r: Road): number {
  if (!j) return 0;
  switch (j.control) {
    case 'round':
      return j.ring + ringWidth(j) / 2 + 2;
    case 'signal':
    case 'yield':
    case 'local': {
      let widest = 0;
      for (const id of j.roads) {
        if (id === r.id) continue;
        const o = net.road(id);
        if (!o || o.ped) continue;
        if (j.control === 'yield' && r.major && o.major) continue;
        widest = Math.max(widest, o.width);
      }
      return widest ? widest / 2 + 2 : 0;
    }
    default:
      return 0;
  }
}

const trimmedCache = new Map<string, Pt[]>();
/** The part of a road's centre line its markings run along. */
function trimmed(r: Road): Pt[] {
  const hit = trimmedCache.get(r.id);
  if (hit) return hit;
  if (trimmedCache.size > 8000) trimmedCache.clear();
  const ca = clearance(net.junction(r.a), r);
  const cb = clearance(net.junction(r.b), r);
  const pts = ca + cb + 4 < r.line.len ? slice(r.line, ca, r.line.len - cb) : [];
  trimmedCache.set(r.id, pts);
  return pts;
}

function bboxHits(
  pts: readonly Pt[],
  x0: number,
  y0: number,
  x1: number,
  y1: number,
  m: number,
): boolean {
  let ax = Number.POSITIVE_INFINITY;
  let ay = Number.POSITIVE_INFINITY;
  let bx = Number.NEGATIVE_INFINITY;
  let by = Number.NEGATIVE_INFINITY;
  for (const p of pts) {
    if (p.x < ax) ax = p.x;
    if (p.y < ay) ay = p.y;
    if (p.x > bx) bx = p.x;
    if (p.y > by) by = p.y;
  }
  return bx + m >= x0 && ax - m <= x1 && by + m >= y0 && ay - m <= y1;
}

function rectNear(r: Rect, x0: number, y0: number, x1: number, y1: number, m: number): boolean {
  const e = r.hw + r.hh + m;
  return r.cx + e >= x0 && r.cx - e <= x1 && r.cy + e >= y0 && r.cy - e <= y1;
}

function poly(c: Ctx2D, pts: readonly Pt[]): void {
  trace(c, pts);
  c.closePath();
}

function ellipse(c: Ctx2D, e: { x: number; y: number; rx: number; ry: number; rot: number }): void {
  c.beginPath();
  c.ellipse(e.x, e.y, e.rx, e.ry, e.rot, 0, Math.PI * 2);
}

/** Convex hull (monotone chain) — the outline of a footprint swept along its shadow. */
function hull(pts: Pt[]): Pt[] {
  const p = [...pts].sort((a, b) => a.x - b.x || a.y - b.y);
  const cross = (o: Pt, a: Pt, b: Pt): number =>
    (a.x - o.x) * (b.y - o.y) - (a.y - o.y) * (b.x - o.x);
  const lower: Pt[] = [];
  for (const q of p) {
    while (
      lower.length >= 2 &&
      cross(lower[lower.length - 2] as Pt, lower[lower.length - 1] as Pt, q) <= 0
    )
      lower.pop();
    lower.push(q);
  }
  const upper: Pt[] = [];
  for (let n = p.length - 1; n >= 0; n -= 1) {
    const q = p[n] as Pt;
    while (
      upper.length >= 2 &&
      cross(upper[upper.length - 2] as Pt, upper[upper.length - 1] as Pt, q) <= 0
    )
      upper.pop();
    upper.push(q);
  }
  return [...lower.slice(0, -1), ...upper.slice(0, -1)];
}

/** Car paints for parked cars (the moving ones carry their own). */
const PARKED_DAY = [
  '#f2f3f5',
  '#2a2d34',
  '#a9b1bb',
  '#c0392b',
  '#2f62b5',
  '#e9b925',
  '#55606e',
  '#7d8e9c',
];
const PARKED_NIGHT = ['#3a3d44', '#1d1f24', '#30343b', '#3b2224', '#1f2a3d', '#3d3620', '#262a30'];

// ── the ground ─────────────────────────────────────────────────────────────

export function groundPainter(look: Look): Painter {
  return (c, rect) => {
    const x0 = rect.left;
    const y0 = rect.top;
    const x1 = rect.left + rect.width;
    const y1 = rect.top + rect.height;
    const m = 90;
    c.fillStyle = look.ground;
    c.fillRect(x0, y0, rect.width, rect.height);
    const { roads, junctions, faces } = net.near(x0 - m, y0 - m, x1 + m, y1 + m);

    // Districts.
    for (const f of faces) {
      c.fillStyle = f.plan === 'park' ? look.park : look.district[f.district];
      poly(c, f.poly);
      c.fill();
    }

    // Rivers.
    for (const k of riversNear(y0 - RIVER_HALF - 20, y1 + RIVER_HALF + 20)) {
      const top: Pt[] = [];
      const bottom: Pt[] = [];
      for (let x = x0 - 24; x <= x1 + 24; x += 12) {
        top.push({ x, y: riverY(x, k) - RIVER_HALF });
        bottom.push({ x, y: riverY(x, k) + RIVER_HALF });
      }
      c.fillStyle = look.water;
      poly(c, [...top, ...bottom.reverse()]);
      c.fill();
      c.strokeStyle = look.waterEdge;
      c.lineWidth = 2.5;
      trace(c, top);
      c.stroke();
      trace(c, bottom);
      c.stroke();
    }

    const plans: Plan[] = faces.map((f) => facePlan(f.I, f.J));
    const near = (r: Rect, mm = 10): boolean => rectNear(r, x0, y0, x1, y1, mm);

    // Open ground: squares, plazas, pitches, ponds, pools, paths, stadiums, fountains.
    for (const p of plans) {
      c.fillStyle = look.paving;
      for (const q of p.squares) {
        if (!near(q)) continue;
        poly(c, corners(q));
        c.fill();
      }
      for (const e of p.plazas) {
        ellipse(c, e);
        c.fill();
      }
      for (const q of p.pitches) {
        if (!near(q)) continue;
        c.fillStyle = look.pitch;
        poly(c, corners(q));
        c.fill();
        c.strokeStyle = look.pitchLine;
        c.lineWidth = 1;
        const inner = { ...q, hw: q.hw - 3, hh: q.hh - 3 };
        poly(c, corners(inner));
        c.stroke();
        const k = corners(inner);
        const a = k[0] as Pt;
        const b = k[1] as Pt;
        const cc = k[2] as Pt;
        const d = k[3] as Pt;
        c.beginPath();
        c.moveTo((a.x + d.x) / 2 + (b.x - a.x) / 2, (a.y + d.y) / 2 + (b.y - a.y) / 2);
        c.lineTo((b.x + cc.x) / 2 - (b.x - a.x) / 2, (b.y + cc.y) / 2 - (b.y - a.y) / 2);
        c.stroke();
        c.beginPath();
        c.arc(q.cx, q.cy, Math.min(q.hw, q.hh) * 0.3, 0, Math.PI * 2);
        c.stroke();
      }
      for (const e of p.ponds) {
        c.fillStyle = look.water;
        ellipse(c, e);
        c.fill();
        c.strokeStyle = look.waterEdge;
        c.lineWidth = 1.5;
        c.stroke();
      }
      c.fillStyle = look.night ? '#0d2a3a' : '#8fd6f2';
      for (const q of p.pools) {
        if (!near(q)) continue;
        poly(c, corners(q));
        c.fill();
      }
      c.strokeStyle = look.path;
      c.lineWidth = 3.5;
      c.lineCap = 'round';
      c.lineJoin = 'round';
      for (const path of p.paths) {
        if (!bboxHits(path, x0, y0, x1, y1, 4)) continue;
        trace(c, path);
        c.stroke();
      }
      if (p.stadium) {
        const { outer, inner } = p.stadium;
        c.fillStyle = look.night ? '#1b1d22' : '#d9d6cf';
        ellipse(c, outer);
        c.fill();
        c.fillStyle = look.night ? '#24272e' : '#c7c3bb';
        ellipse(c, { ...outer, rx: outer.rx - 6, ry: outer.ry - 6 });
        c.fill();
        c.fillStyle = look.pitch;
        ellipse(c, inner);
        c.fill();
        c.strokeStyle = look.pitchLine;
        c.lineWidth = 1;
        ellipse(c, { ...inner, rx: inner.rx * 0.7, ry: inner.ry * 0.62 });
        c.stroke();
      }
      for (const f of p.fountains) {
        c.fillStyle = look.paving;
        c.beginPath();
        c.arc(f.x, f.y, f.r + 3, 0, Math.PI * 2);
        c.fill();
        c.fillStyle = look.water;
        c.beginPath();
        c.arc(f.x, f.y, f.r, 0, Math.PI * 2);
        c.fill();
        c.fillStyle = look.night ? 'rgba(140,190,255,0.35)' : 'rgba(255,255,255,0.8)';
        c.beginPath();
        c.arc(f.x, f.y, f.r * 0.35, 0, Math.PI * 2);
        c.fill();
      }
    }

    // Grass under the trees in yards and along the verges.
    c.fillStyle = look.lawn;
    for (const p of plans) {
      if (p.face.plan === 'park') continue;
      c.beginPath();
      for (const t of p.trees) {
        if (t.x < x0 - 30 || t.x > x1 + 30 || t.y < y0 - 30 || t.y > y1 + 30) continue;
        c.moveTo(t.x + t.r * 2.8, t.y);
        c.arc(t.x, t.y, t.r * 2.8, 0, Math.PI * 2);
      }
      c.fill();
    }

    // Shadows of everything tall, by day: buildings, then viaducts, then trees.
    if (look.shadow) {
      const { x: sx, y: sy, color } = look.shadow;
      c.fillStyle = color;
      c.beginPath();
      for (const p of plans) {
        for (const b of p.buildings) {
          if (!near(b.rect, b.height)) continue;
          const k = corners(b.rect);
          const h = b.height + (b.crown?.height ?? 0) * 0.6;
          const sh = hull([...k, ...k.map((q) => ({ x: q.x + sx * h, y: q.y + sy * h }))]);
          for (const [n, q] of sh.entries()) {
            if (n) c.lineTo(q.x, q.y);
            else c.moveTo(q.x, q.y);
          }
          c.closePath();
        }
      }
      c.fill();
      c.strokeStyle = color;
      c.lineCap = 'butt';
      for (const r of roads) {
        if (layerOf(r) === 0) continue;
        const [z0, z1] = r.z;
        const pts = r.line.pts.map((q, n) => {
          const z = z0 + (z1 - z0) * ((r.line.cum[n] ?? 0) / (r.line.len || 1));
          return { x: q.x + sx * z, y: q.y + sy * z };
        });
        c.lineWidth = r.width;
        trace(c, pts);
        c.stroke();
      }
    }

    // Roads at grade: kerbs, then asphalt, so crossings merge. The feet of
    // ramps down to a boulevard are among them, and run into it.
    const ground = roads.filter((r) => layerOf(r) === 0);
    const feet = roads
      .filter((r) => r.kind === 'ramp')
      .flatMap((r) => heightRuns(r, Number.NEGATIVE_INFINITY, LOW_Z + 0.5));
    c.lineCap = 'round';
    c.lineJoin = 'round';
    c.strokeStyle = look.sidewalk;
    for (const r of ground) {
      if (r.ped) continue;
      c.lineWidth = r.width + 11;
      trace(c, r.line.pts);
      c.stroke();
    }
    for (const r of ground) {
      c.strokeStyle = r.ped ? shade(look.paving, look.night ? 1.15 : 0.92) : look.kerb;
      c.lineWidth = r.width + 3;
      trace(c, r.line.pts);
      c.stroke();
    }
    c.strokeStyle = look.kerb;
    for (const f of feet) {
      c.lineWidth = f.road.width + 3;
      trace(c, f.ground);
      c.stroke();
    }
    for (const r of ground) {
      c.strokeStyle = r.ped ? look.paving : look.road;
      c.lineWidth = r.width;
      trace(c, r.line.pts);
      c.stroke();
    }
    c.strokeStyle = look.road;
    for (const f of feet) {
      c.lineWidth = f.road.width;
      trace(c, f.ground);
      c.stroke();
    }

    // Roundabouts: the ring over the road ends, and the island.
    for (const j of junctions) {
      if (j.control !== 'round') continue;
      const w = ringWidth(j);
      c.strokeStyle = look.kerb;
      c.lineWidth = w + 3;
      c.beginPath();
      c.arc(j.x, j.y, j.ring, 0, Math.PI * 2);
      c.stroke();
      c.strokeStyle = look.road;
      c.lineWidth = w;
      c.stroke();
      const island = j.ring - w / 2;
      c.fillStyle = look.kerb;
      c.beginPath();
      c.arc(j.x, j.y, island, 0, Math.PI * 2);
      c.fill();
      c.fillStyle = look.island;
      c.beginPath();
      c.arc(j.x, j.y, island - 1.5, 0, Math.PI * 2);
      c.fill();
      c.strokeStyle = look.mark;
      c.lineWidth = 1;
      c.setLineDash([4, 5]);
      c.beginPath();
      c.arc(j.x, j.y, j.ring, 0, Math.PI * 2);
      if (w > LANE_W + 10) c.stroke();
      c.setLineDash([]);
    }

    // Markings.
    c.lineCap = 'butt';
    for (const r of ground) {
      if (r.ped) continue;
      const pts = trimmed(r);
      if (pts.length < 2 || !bboxHits(pts, x0, y0, x1, y1, r.width)) continue;
      if (r.lanes >= 2) {
        c.strokeStyle = look.centre;
        c.lineWidth = 1;
        for (const o of [-1.1, 1.1]) {
          trace(c, offsetLine(pts, o));
          c.stroke();
        }
        c.strokeStyle = look.mark;
        c.setLineDash([5, 8]);
        for (let k = 1; k < r.lanes; k += 1) {
          for (const side of [-1, 1]) {
            trace(c, offsetLine(pts, side * k * LANE_W));
            c.stroke();
          }
        }
        c.setLineDash([]);
      } else {
        c.strokeStyle = look.mark;
        c.lineWidth = 1;
        c.setLineDash([6, 7]);
        trace(c, pts);
        c.stroke();
        c.setLineDash([]);
      }
    }

    // Zebra crossings and stop lines at the lights.
    for (const j of junctions) {
      if (j.control !== 'signal') continue;
      for (const id of j.roads) {
        const r = net.road(id);
        if (!r || r.ped || layerOf(r) !== 0) continue;
        const atA = r.a === j.id;
        const d = clearance(j, r) + 3;
        if (d * 2 + 8 > r.line.len) continue;
        const p = walk(r.line, atA ? d : r.line.len - d);
        const tx = atA ? p.tx : -p.tx;
        const ty = atA ? p.ty : -p.ty;
        // Stripes along the road, across its width.
        c.fillStyle = look.crossing;
        const half = r.width / 2 - 1.5;
        for (let o = -half; o <= half - 1.4; o += 3.2) {
          const cx = p.x - ty * o;
          const cy = p.y + tx * o;
          c.beginPath();
          c.moveTo(cx, cy);
          c.lineTo(cx + tx * 6, cy + ty * 6);
          c.lineTo(cx + tx * 6 - ty * 1.6, cy + ty * 6 + tx * 1.6);
          c.lineTo(cx - ty * 1.6, cy + tx * 1.6);
          c.closePath();
          c.fill();
        }
        // Stop line on the half that arrives here (traffic keeps right).
        c.strokeStyle = look.mark;
        c.lineWidth = 1.6;
        const sx = p.x + tx * 8;
        const sy = p.y + ty * 8;
        c.beginPath();
        c.moveTo(sx, sy);
        c.lineTo(sx + ty * half, sy - tx * half);
        c.stroke();
      }
    }

    // Parked cars.
    const paints = look.night ? PARKED_NIGHT : PARKED_DAY;
    for (const p of plans) {
      for (const q of p.parked) {
        if (q.x < x0 - 10 || q.x > x1 + 10 || q.y < y0 - 10 || q.y > y1 + 10) continue;
        const col = paints[Math.floor(q.tone * paints.length) % paints.length] as string;
        c.save();
        c.translate(q.x, q.y);
        c.transform(q.ux, q.uy, -q.uy, q.ux, 0, 0);
        if (look.shadow) {
          c.fillStyle = look.shadow.color;
          c.fillRect(-4.2, -1.6, 9.4, 5.2);
        }
        c.fillStyle = col;
        c.fillRect(-4.6, -2.2, 9.2, 4.4);
        c.fillStyle = look.night ? 'rgba(0,0,0,0.35)' : 'rgba(20,30,45,0.45)';
        c.fillRect(0.6, -1.6, 2, 3.2);
        c.restore();
      }
    }

    // Trees: a shadow, a canopy a little off the ground, a lit side.
    for (const p of plans) {
      for (const t of p.trees) {
        if (t.x < x0 - 30 || t.x > x1 + 30 || t.y < y0 - 30 || t.y > y1 + 40) continue;
        const lift = t.r * 0.9;
        if (look.shadow) {
          c.fillStyle = look.shadow.color;
          c.beginPath();
          c.arc(
            t.x + look.shadow.x * lift * 1.6,
            t.y + look.shadow.y * lift * 1.6,
            t.r * 0.95,
            0,
            Math.PI * 2,
          );
          c.fill();
        }
        const x = t.x + LIFT.x * lift;
        const y = t.y + LIFT.y * lift;
        c.fillStyle = look.trees[
          Math.floor(t.tone * look.trees.length) % look.trees.length
        ] as string;
        c.beginPath();
        c.arc(x, y, t.r, 0, Math.PI * 2);
        c.fill();
        c.fillStyle = look.treeLight;
        c.beginPath();
        c.arc(x - t.r * 0.3, y - t.r * 0.32, t.r * 0.55, 0, Math.PI * 2);
        c.fill();
      }
    }

    // Street lamps on both sides of every road: posts by day, warm pools by night.
    const POST = 7;
    if (look.lamp) c.globalCompositeOperation = 'lighter';
    c.lineCap = 'round';
    for (const r of ground) {
      if (r.ped || r.line.len < 30) continue;
      if (!bboxHits(r.line.pts, x0, y0, x1, y1, 30)) continue;
      const step = r.major ? 30 : 38;
      for (const side of [1, -1] as const) {
        for (let s = side > 0 ? 12 : 12 + step / 2; s < r.line.len - 10; s += step) {
          const q = walk(r.line, s);
          const off = (r.width / 2 + 3) * side;
          const lx = q.x - q.ty * off;
          const ly = q.y + q.tx * off;
          if (lx < x0 - 30 || lx > x1 + 30 || ly < y0 - 30 || ly > y1 + 30) continue;
          const hx = lx + LIFT.x * POST;
          const hy = ly + LIFT.y * POST;
          if (look.lamp) {
            const g = c.createRadialGradient(lx, ly, 0, lx, ly, r.major ? 19 : 15);
            g.addColorStop(0, `rgba(${look.lamp},0.2)`);
            g.addColorStop(1, `rgba(${look.lamp},0)`);
            c.fillStyle = g;
            c.fillRect(lx - 20, ly - 20, 40, 40);
            c.fillStyle = `rgba(${look.lamp},0.95)`;
            c.fillRect(hx - 0.7, hy - 0.7, 1.4, 1.4);
          } else {
            if (look.shadow) {
              c.strokeStyle = look.shadow.color;
              c.lineWidth = 0.9;
              c.beginPath();
              c.moveTo(lx, ly);
              c.lineTo(lx + look.shadow.x * POST, ly + look.shadow.y * POST);
              c.stroke();
            }
            c.strokeStyle = look.post;
            c.lineWidth = 0.8;
            c.beginPath();
            c.moveTo(lx, ly);
            c.lineTo(hx, hy);
            c.stroke();
            c.fillStyle = look.post;
            c.fillRect(hx - 0.8, hy - 0.6, 1.6, 1.2);
          }
        }
      }
    }
    if (look.lamp) c.globalCompositeOperation = 'source-over';
    return true;
  };
}

// ── the viaducts ───────────────────────────────────────────────────────────

export function deckPainter(look: Look, level: 1 | 2): Painter {
  return (c, rect) => {
    const x0 = rect.left;
    const y0 = rect.top;
    const x1 = rect.left + rect.width;
    const y1 = rect.top + rect.height;
    const m = 70;
    const pieces: DeckPiece[] = [];
    for (const r of net.near(x0 - m, y0 - m, x1 + m, y1 + m).roads) {
      for (const piece of deckPieces(r, level)) {
        if (bboxHits(lift(piece), x0, y0, x1, y1, r.width + 8)) pieces.push(piece);
      }
    }
    if (!pieces.length) return false;
    c.lineJoin = 'round';

    // Pillars.
    c.lineCap = 'butt';
    for (const { road: r, ground, z: zs } of pieces) {
      const line = makeLine(ground);
      const zAt = (s: number): number => {
        let n = 1;
        while (n < ground.length - 1 && (line.cum[n] ?? 0) < s) n += 1;
        const a = line.cum[n - 1] ?? 0;
        const b = line.cum[n] ?? a;
        const t = b > a ? (s - a) / (b - a) : 0;
        return (zs[n - 1] ?? 0) + ((zs[n] ?? 0) - (zs[n - 1] ?? 0)) * t;
      };
      for (let s = 30; s < line.len; s += 64) {
        const z = zAt(s);
        if (z < 5) continue;
        const q = walk(line, s);
        const tx = q.x + LIFT.x * z;
        const ty = q.y + LIFT.y * z;
        const w = r.kind === 'ramp' ? 5 : 9;
        c.strokeStyle = shade(look.pillar, 0.8);
        c.lineWidth = w;
        c.beginPath();
        c.moveTo(q.x, q.y);
        c.lineTo(tx, ty);
        c.stroke();
        c.strokeStyle = look.pillar;
        c.lineWidth = w * 0.55;
        c.beginPath();
        c.moveTo(q.x - w * 0.2, q.y);
        c.lineTo(tx - w * 0.2, ty);
        c.stroke();
      }
    }

    // Every deck in the layer pass by pass, so where a ramp leaves or joins a
    // motorway the two surfaces run into one another: no barrier across the
    // mouth, no edge drawn over the lanes.
    c.lineCap = 'butt';
    const tops = pieces.map((p) => lift(p));
    for (const [n, p] of pieces.entries()) {
      const top = tops[n] as Pt[];
      const clipped = clipCuts(c, p, top);
      // The deck's edge, thinning out where a ramp comes down to the ground.
      c.strokeStyle = look.deckSide;
      c.lineWidth = p.road.width + 4;
      trace(
        c,
        top.map((q, k) => ({ x: q.x, y: q.y + Math.min(3.5, (p.z[k] ?? 0) * 0.5) })),
      );
      c.stroke();
      if (clipped) c.restore();
    }
    c.strokeStyle = look.barrier;
    for (const [n, p] of pieces.entries()) {
      c.lineWidth = p.road.width + 3;
      trace(c, tops[n] as Pt[]);
      c.stroke();
    }
    c.strokeStyle = look.deck;
    for (const [n, p] of pieces.entries()) {
      c.lineWidth = p.road.width - 1;
      trace(c, tops[n] as Pt[]);
      c.stroke();
    }
    const decks = pieces.filter((p) => p.road.kind === 'motorway');
    for (const [n, p] of pieces.entries()) {
      const r = p.road;
      if (r.kind === 'motorway') {
        c.strokeStyle = look.barrier;
        c.lineWidth = 2.4;
        trace(c, tops[n] as Pt[]);
        c.stroke();
        c.strokeStyle = look.mark;
        c.lineWidth = 1;
        c.setLineDash([7, 9]);
        for (let k = 1; k < r.lanes; k += 1) {
          for (const side of [-1, 1]) {
            trace(c, lift(p, offsetLine(p.ground, side * k * LANE_W + side * 1.5)));
            c.stroke();
          }
        }
        c.setLineDash([]);
        for (const side of [-1, 1]) {
          trace(c, lift(p, offsetLine(p.ground, side * (r.lanes * LANE_W + 1.5))));
          c.stroke();
        }
      } else {
        // A ramp's edge lines stop where it runs on a motorway's lanes or comes
        // down onto a boulevard: there the road's own markings carry on.
        c.strokeStyle = look.mark;
        c.lineWidth = 0.9;
        for (const side of [-1, 1]) {
          const line = offsetLine(p.ground, side * (r.width / 2 - 2.5));
          const top = lift(p, line);
          let run: Pt[] = [];
          for (const [k, q] of line.entries()) {
            const onDeck = decks.some(
              (d) =>
                Math.abs((d.z[0] ?? 0) - (p.z[k] ?? 0)) < 6 &&
                distTo(q, d.ground) < d.road.width / 2,
            );
            if (!onDeck && (p.z[k] ?? 0) >= 2) {
              run.push(top[k] as Pt);
              continue;
            }
            if (run.length > 1) {
              trace(c, run);
              c.stroke();
            }
            run = [];
          }
          if (run.length > 1) {
            trace(c, run);
            c.stroke();
          }
        }
      }
    }

    // Sodium lamps along the decks by night.
    if (look.lamp) {
      c.globalCompositeOperation = 'lighter';
      for (const [n, p] of pieces.entries()) {
        if (p.road.kind !== 'motorway') continue;
        const top = makeLine(tops[n] as Pt[]);
        for (let s = 20; s < top.len; s += 60) {
          const q = walk(top, s);
          const g = c.createRadialGradient(q.x, q.y, 0, q.x, q.y, 26);
          g.addColorStop(0, `rgba(${look.lamp},0.16)`);
          g.addColorStop(1, `rgba(${look.lamp},0)`);
          c.fillStyle = g;
          c.fillRect(q.x - 28, q.y - 28, 56, 56);
        }
      }
      c.globalCompositeOperation = 'source-over';
    }
    return true;
  };
}

// ── the buildings ──────────────────────────────────────────────────────────

/** Light comes from the upper left; walls facing east catch a little of it. */
function wallShade(look: Look, nx: number): number {
  const [dark, light] = look.wall;
  return dark + (light - dark) * Math.max(0, nx);
}

/** The walls of a box from height h0 to h1 that face the viewer, with their windows. */
function walls(
  c: Ctx2D,
  look: Look,
  k: Pt[],
  h0: number,
  h1: number,
  base: string,
  b: Building,
  glass: boolean,
): void {
  for (let n = 0; n < 4; n += 1) {
    const p = k[n] as Pt;
    const q = k[(n + 1) % 4] as Pt;
    const ex = q.x - p.x;
    const ey = q.y - p.y;
    const len = Math.hypot(ex, ey) || 1;
    const nx = ey / len;
    const ny = -ex / len;
    // Facing the viewer, who looks from below and a little to the right.
    if (nx * -LIFT.x + ny * -LIFT.y <= 0) continue;
    const a0 = { x: p.x + LIFT.x * h0, y: p.y + LIFT.y * h0 };
    const b0 = { x: q.x + LIFT.x * h0, y: q.y + LIFT.y * h0 };
    const a1 = { x: p.x + LIFT.x * h1, y: p.y + LIFT.y * h1 };
    const b1 = { x: q.x + LIFT.x * h1, y: q.y + LIFT.y * h1 };
    c.fillStyle = shade(base, wallShade(look, nx));
    poly(c, [a0, b0, b1, a1]);
    c.fill();
    if (!glass || h1 - h0 < 5) continue;
    const floors = Math.max(1, Math.floor((h1 - h0) / 4.6));
    if (look.windowLit) {
      const cols = Math.max(1, Math.floor(len / 4.4));
      const seed = Math.round(b.rect.cx * 7 + b.rect.cy * 13) + n * 101;
      const share = 0.18 + b.lit * 0.5;
      for (let f = 0; f < floors; f += 1) {
        const hf = h0 + 2.6 + f * 4.6;
        for (let col = 0; col < cols; col += 1) {
          const roll = hash(seed, f, col);
          if (roll > share) continue;
          const t = (col + 0.5) / cols;
          const x = p.x + ex * t + LIFT.x * hf;
          const y = p.y + ey * t + LIFT.y * hf;
          c.fillStyle = roll < share * 0.35 ? '#fff1d6' : look.windowLit;
          c.globalAlpha = 0.55 + 0.45 * (roll / share);
          c.fillRect(x - 0.8, y - 0.6, 1.7, 1.3);
        }
      }
      c.globalAlpha = 1;
    } else {
      c.strokeStyle = look.window;
      c.lineWidth = 1.3;
      c.beginPath();
      for (let f = 0; f < floors; f += 1) {
        const hf = h0 + 2.6 + f * 4.6;
        c.moveTo(p.x + ex * 0.06 + LIFT.x * hf, p.y + ey * 0.06 + LIFT.y * hf);
        c.lineTo(p.x + ex * 0.94 + LIFT.x * hf, p.y + ey * 0.94 + LIFT.y * hf);
      }
      c.stroke();
    }
  }
}

function lifted(k: readonly Pt[], h: number): Pt[] {
  return k.map((p) => ({ x: p.x + LIFT.x * h, y: p.y + LIFT.y * h }));
}

/** A building's roof colour: one of its kind's, picked and nudged by its tone. */
export function roofColor(look: Look, b: Building): string {
  const list = look.roof[b.kind];
  const k = b.tone * list.length;
  const base = list[Math.min(list.length - 1, Math.floor(k))] as string;
  return shade(base, 0.96 + (k % 1) * 0.08);
}

function building(c: Ctx2D, look: Look, b: Building): void {
  const roof = roofColor(look, b);
  const h = b.height;
  const r = b.rect;
  if (b.roof === 'round') {
    // A tank: a cylinder.
    const rad = Math.min(r.hw, r.hh);
    const L = { x: LIFT.x * h, y: LIFT.y * h };
    const ll = Math.hypot(L.x, L.y) || 1;
    const nx = -L.y / ll;
    const ny = L.x / ll;
    c.fillStyle = shade(roof, look.wall[0]);
    c.beginPath();
    c.arc(r.cx, r.cy, rad, 0, Math.PI * 2);
    c.fill();
    poly(c, [
      { x: r.cx + nx * rad, y: r.cy + ny * rad },
      { x: r.cx - nx * rad, y: r.cy - ny * rad },
      { x: r.cx - nx * rad + L.x, y: r.cy - ny * rad + L.y },
      { x: r.cx + nx * rad + L.x, y: r.cy + ny * rad + L.y },
    ]);
    c.fill();
    c.fillStyle = roof;
    c.beginPath();
    c.arc(r.cx + L.x, r.cy + L.y, rad, 0, Math.PI * 2);
    c.fill();
    c.strokeStyle = look.roofEdge;
    c.lineWidth = 1;
    c.stroke();
    return;
  }
  const k = corners(r);
  const glass =
    b.kind === 'tower' ||
    b.kind === 'block' ||
    b.kind === 'terrace' ||
    (look.night && b.kind !== 'tank');
  if (b.roof === 'gable') {
    // Walls up to the eaves, then two roof planes up to the ridge along the long side.
    walls(c, look, k, 0, h, roof, b, look.night);
    const along = r.hw >= r.hh;
    const ridge = Math.min(r.hw, r.hh) * 0.9;
    const top = lifted(k, h);
    const [p0, p1, p2, p3] = top as [Pt, Pt, Pt, Pt];
    const mid = (a: Pt, bb: Pt): Pt => ({
      x: (a.x + bb.x) / 2 + LIFT.x * ridge,
      y: (a.y + bb.y) / 2 + LIFT.y * ridge,
    });
    // Ridge ends over the middle of the two short sides.
    const [ra, rb] = along ? [mid(p0, p3), mid(p1, p2)] : [mid(p0, p1), mid(p3, p2)];
    const planes: Array<[Pt[], number]> = along
      ? [
          [[p0, p1, rb, ra], -1],
          [[p3, p2, rb, ra], 1],
        ]
      : [
          [[p0, p3, rb, ra], -1],
          [[p1, p2, rb, ra], 1],
        ];
    for (const [pts, side] of planes) {
      c.fillStyle = shade(roof, side < 0 ? (look.night ? 1.05 : 1.04) : look.wall[1]);
      poly(c, pts);
      c.fill();
    }
    // Gable ends facing the viewer.
    const ends: Array<[Pt, Pt, Pt]> = along ? [[p1, p2, rb]] : [[p3, p2, rb]];
    c.fillStyle = shade(roof, look.wall[0] * 0.98);
    for (const [a, bb, cc] of ends) {
      poly(c, [a, bb, cc]);
      c.fill();
    }
    c.strokeStyle = look.roofEdge;
    c.lineWidth = 0.8;
    c.beginPath();
    c.moveTo(ra.x, ra.y);
    c.lineTo(rb.x, rb.y);
    c.stroke();
    return;
  }
  walls(c, look, k, 0, h, roof, b, glass);
  const top = lifted(k, h);
  c.fillStyle = roof;
  poly(c, top);
  c.fill();
  if (b.roof === 'saw') {
    c.strokeStyle = shade(roof, look.night ? 1.25 : 0.86);
    c.lineWidth = 2;
    const along = r.hw >= r.hh;
    const [a, bb, cc, d] = top as [Pt, Pt, Pt, Pt];
    const n = Math.max(2, Math.floor((along ? r.hw : r.hh) / 4));
    c.beginPath();
    for (let s = 1; s < n; s += 1) {
      const t = s / n;
      const from = along
        ? { x: a.x + (bb.x - a.x) * t, y: a.y + (bb.y - a.y) * t }
        : { x: a.x + (d.x - a.x) * t, y: a.y + (d.y - a.y) * t };
      const to = along
        ? { x: d.x + (cc.x - d.x) * t, y: d.y + (cc.y - d.y) * t }
        : { x: bb.x + (cc.x - bb.x) * t, y: bb.y + (cc.y - bb.y) * t };
      c.moveTo(from.x, from.y);
      c.lineTo(to.x, to.y);
    }
    c.stroke();
  } else if (b.kind === 'tower' || b.kind === 'block') {
    // A parapet and a couple of rooftop units.
    c.strokeStyle = look.roofEdge;
    c.lineWidth = 1;
    poly(c, lifted(corners({ ...r, hw: r.hw - 2, hh: r.hh - 2 }), h));
    c.stroke();
    const units = 1 + Math.floor(hash(Math.round(r.cx), Math.round(r.cy), 77) * 3);
    for (let u = 0; u < units; u += 1) {
      const fx = (hash(Math.round(r.cx), u, 78) - 0.5) * (r.hw - 5);
      const fy = (hash(u, Math.round(r.cy), 79) - 0.5) * (r.hh - 5);
      const unit: Rect = {
        cx: r.cx + r.ux * fx - r.uy * fy,
        cy: r.cy + r.uy * fx + r.ux * fy,
        ux: r.ux,
        uy: r.uy,
        hw: 2.2,
        hh: 1.8,
      };
      const uk = corners(unit);
      walls(c, look, uk, h, h + 2.4, roof, b, false);
      c.fillStyle = shade(roof, look.night ? 1.2 : 0.95);
      poly(c, lifted(uk, h + 2.4));
      c.fill();
    }
  }
  c.strokeStyle = look.roofEdge;
  c.lineWidth = 1;
  poly(c, top);
  c.stroke();
  if (b.crown) {
    const ck = corners(b.crown.rect);
    const ch = h + b.crown.height;
    walls(c, look, ck, h, ch, roof, b, glass);
    c.fillStyle = shade(roof, look.night ? 1.08 : 1.02);
    poly(c, lifted(ck, ch));
    c.fill();
    c.stroke();
  }
  // A red light on the tallest, by night.
  if (
    look.night &&
    h + (b.crown?.height ?? 0) > 96 &&
    hash(Math.round(r.cx), Math.round(r.cy), 81) < 0.45
  ) {
    const top2 = b.crown
      ? lifted([{ x: b.crown.rect.cx, y: b.crown.rect.cy }], h + b.crown.height)[0]
      : lifted([{ x: r.cx, y: r.cy }], h)[0];
    if (top2) {
      c.fillStyle = '#ff3b30';
      c.beginPath();
      c.arc(top2.x, top2.y, 1.3, 0, Math.PI * 2);
      c.fill();
    }
  }
}

export function buildingPainter(look: Look): Painter {
  return (c, rect) => {
    const x0 = rect.left;
    const y0 = rect.top;
    const x1 = rect.left + rect.width;
    const y1 = rect.top + rect.height;
    // Tall buildings below and right of the tile lean into it.
    const list: Building[] = [];
    for (const [i, j] of net.facesIn(x0 - 40, y0 - 20, x1 + 40, y1 + 80)) {
      for (const b of facePlan(i, j).buildings) {
        const r = b.rect;
        const e = r.hw + r.hh;
        const h = b.height + (b.crown?.height ?? 0);
        if (r.cx + e < x0 || r.cx - e + LIFT.x * h > x1 + 2) continue;
        if (r.cy + e < y0 + 0 && r.cy + e + LIFT.y * h < y0) continue;
        if (r.cy - e + LIFT.y * h > y1 || r.cy + e < y0) continue;
        list.push(b);
      }
    }
    if (!list.length) return false;
    list.sort((a, b) => a.rect.cy + a.rect.cx * 0.4 - (b.rect.cy + b.rect.cx * 0.4));
    c.lineJoin = 'round';
    for (const b of list) building(c, look, b);
    return true;
  };
}

/** The colour a car's body is drawn in, for a look (night dims the paint). */
export function carPaint(look: Look, color: string): string {
  return look.night ? shade(color, 0.55) : color;
}

export { alpha };
