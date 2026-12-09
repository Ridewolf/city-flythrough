/**
 * Traffic on the road graph, and the things that happen in the street.
 *
 * Cars keep right, in lanes. Each lane of each road is a path offset from the
 * road's centre line and trimmed short of the junctions; a car crossing a
 * junction follows a connector curve from its lane to the lane it turns into
 * (round the ring, at a roundabout). Cars follow the car ahead, stop at red
 * lights, give way at T-junctions and roundabouts, merge from ramps into gaps,
 * move over for a turn or to pass, and pull over for sirens.
 *
 * Cars are born and leave only off screen: new cars appear in a band just
 * outside the view, mostly heading in, and are dropped once well outside it.
 * Every car is a new object, so a handle on a dropped car never jumps to
 * another one.
 *
 * Street events start at random, at a rate per minute: a breakdown (a tow
 * truck comes), a crash (police and an ambulance come), a fire (a fire engine
 * comes and puts it out), a police chase, a street race, an ambulance run,
 * road works closing a lane. Responders drive to the scene along the graph.
 *
 * All randomness flows through the injected RNG.
 */
import { cubic, LIFT, type Line, makeLine, type Pt, type Rect, slice, walk } from './geom';
import { type Net, net as sharedNet } from './graph';
import { hash } from './land';
import { facePlan } from './lots';
import { type Junction, LANE_W, type Road } from './network';

export interface Viewport {
  left: number;
  top: number;
  width: number;
  height: number;
}

export type VehicleKind =
  | 'car'
  | 'taxi'
  | 'van'
  | 'bus'
  | 'truck'
  | 'police'
  | 'ambulance'
  | 'fire'
  | 'tow'
  | 'racer'
  | 'works';

export const DIMS: Record<VehicleKind, { len: number; wid: number; ht: number }> = {
  car: { len: 11, wid: 5.6, ht: 4 },
  taxi: { len: 11, wid: 5.6, ht: 4 },
  van: { len: 13, wid: 6, ht: 6 },
  bus: { len: 26, wid: 7, ht: 8 },
  truck: { len: 22, wid: 7, ht: 8 },
  police: { len: 12, wid: 5.8, ht: 4.2 },
  ambulance: { len: 15, wid: 6.4, ht: 7 },
  fire: { len: 22, wid: 7, ht: 8 },
  tow: { len: 17, wid: 6.4, ht: 6 },
  racer: { len: 11, wid: 5.4, ht: 3.2 },
  works: { len: 64, wid: 6, ht: 2 },
};

/** Car paints: mostly quiet, a few loud. */
export const PAINTS = [
  '#e9eaec',
  '#f4f4f2',
  '#2b2e35',
  '#1d1f24',
  '#8a9099',
  '#b9bec5',
  '#1f4e8c',
  '#3a6fb6',
  '#b3262e',
  '#2f6b4f',
  '#d8b04a',
  '#6b3f8f',
  '#e07a2e',
  '#3aa6d8',
];
const RACER_PAINTS = ['#ff2d6f', '#22e3ff', '#b6ff2e', '#ffb800', '#a855f7'];
const FIXED_PAINT: Partial<Record<VehicleKind, string>> = {
  taxi: '#f2c230',
  police: '#f2f4f8',
  ambulance: '#f6f6f6',
  fire: '#d7261e',
  tow: '#f0a020',
  works: '#f97316',
  bus: '#2f7fd1',
};

export type Mode = 'road' | 'turn' | 'ring';
export type Role = 'traffic' | 'responder' | 'offender' | 'racer' | 'wreck' | 'block';

export interface Step {
  road: Road;
  fwd: boolean;
  lane: number;
}

export interface Agent {
  id: number;
  kind: VehicleKind;
  /** Paint (and the colour a caller may tag the car with). */
  color: string;
  /** Ground position; draw at `agentDrawPos`. */
  x: number;
  y: number;
  /** Height above the ground (viaducts, ramps). */
  z: number;
  heading: number;
  speed: number;
  mode: Mode;
  len: number;
  wid: number;
  ht: number;
  road: Road;
  fwd: boolean;
  lane: number;
  /** The path being followed: a lane, or a junction connector. */
  path: Line;
  s: number;
  /** Lane key of `path` while on a road; of the lane being turned into, in a junction. */
  key: string;
  junction: Junction | null;
  next: Step | null;
  /** Lateral offset easing to 0 after a lane change, px (+ = right). */
  shift: number;
  /** Lateral offset when pulling over (or passing, for a siren), px. */
  aside: number;
  speedFactor: number;
  /** Seconds spent waiting at the current stop line. */
  wait: number;
  role: Role;
  siren: boolean;
  hazard: boolean;
  braking: boolean;
  stalled: boolean;
  /** Seconds left pulled over for a siren. */
  yielding: number;
  /** Ignores lights and give-way (sirens, offenders, racers). */
  reckless: boolean;
  /** Steps to take before driving at random again. */
  route: Step[] | null;
  /** Stop and stay here: a distance along one road, in one direction. */
  stopAt: { road: string; fwd: boolean; s: number } | null;
  /** Seconds to stay once there. */
  hold: number;
  /** Follow this car's trail (police after an offender, racers after the leader). */
  follow: Agent | null;
  /** Roads this car has taken, for followers. */
  trail: string[];
  /** Carrying a car on the back (tow trucks). */
  carrying: boolean;
  /** Ram the car ahead instead of braking (the start of a crash). */
  ramming: boolean;
  event: StreetEvent | null;
  /** Heading wobble left by a crash. */
  skew: number;
}

export type EventKind = 'stall' | 'crash' | 'fire' | 'chase' | 'race' | 'ambulance' | 'works';

export interface StreetEvent {
  id: number;
  kind: EventKind;
  x: number;
  y: number;
  t: number;
  stage: 'start' | 'waiting' | 'onscene' | 'clearing' | 'done';
  agents: Agent[];
  /** A burning building. */
  fire: { rect: Rect; height: number; level: number } | null;
  /** Bits of glass and plastic on the road after a crash. */
  debris: Pt[];
  /** Cones round road works. */
  cones: Pt[];
  /** A fire engine is spraying from here. */
  spray: { from: Pt; to: Pt } | null;
}

/** Rates per minute, and how many of one kind may run at once. */
const EVENT_RATE: Record<EventKind, number> = {
  stall: 1.1,
  crash: 0.9,
  fire: 0.7,
  chase: 0.7,
  race: 0.45,
  ambulance: 0.8,
  works: 0.3,
};
const EVENT_MAX = 3;

export const MIN_GAP = 4;
const ACCEL = 42;
const DECEL = 130;
const HEADWAY = 0.75;
const LAT_ACCEL = 70;
const SPAWN_PAD = 26;
const SPAWN_BAND = 150;
const DESPAWN = 200;
const SIGNAL_GREEN = 7.5;
const SIGNAL_AMBER = 1.6;
const SIGNAL_CYCLE = 2 * (SIGNAL_GREEN + SIGNAL_AMBER);

export const laneKey = (r: Road, fwd: boolean, lane: number): string =>
  `${r.id}|${fwd ? 1 : 0}|${lane}`;
const endOf = (r: Road, fwd: boolean): string => (fwd ? r.b : r.a);
const startOf = (r: Road, fwd: boolean): string => (fwd ? r.a : r.b);

/** Where a car is drawn: its ground point lifted by its height. */
export function agentDrawPos(a: Agent): { px: number; py: number } {
  return { px: a.x + LIFT.x * a.z, py: a.y + LIFT.y * a.z };
}

export interface DriveOptions {
  rng?: () => number;
  /** Street events on (off for the minimal backdrop). Default true. */
  events?: boolean;
  net?: Net;
}

export class Traffic {
  readonly agents: Agent[] = [];
  readonly events: StreetEvent[] = [];
  elapsed = 0;
  /** How many cars to keep round the view. */
  target = 60;
  /** Night: more races, and the painter lights things up. */
  night = false;

  private readonly rng: () => number;
  private readonly eventsOn: boolean;
  private readonly net: Net;
  private ids = 0;
  private eventIds = 0;
  private eventClock = 0;
  private lanes = new Map<string, Agent[]>();
  private inJunction = new Map<string, Agent[]>();
  /** Cars crossing a junction, by the lane they are turning into. */
  private incoming = new Map<string, Agent[]>();
  /** Where the camera is heading, px/s (smoothed from the view's movement). */
  private vel = { x: 0, y: 0 };
  private lastView: Viewport | null = null;
  private paths = new Map<string, Line>();
  private connectors = new Map<string, Line>();
  private clear = new Map<string, number>();
  private phases = new Map<string, Map<string, 0 | 1>>();
  private nearCache: { x: number; y: number; w: number; h: number; roads: Road[] } | null = null;
  private seeded = false;

  constructor(options: DriveOptions = {}) {
    this.rng = options.rng ?? Math.random;
    this.eventsOn = options.events ?? true;
    this.net = options.net ?? sharedNet;
  }

  // ── geometry ──

  junction(id: string): Junction | undefined {
    return this.net.junction(id);
  }

  /** How far short of junction j the lanes of road r stop. */
  private clearance(j: Junction | undefined, r: Road): number {
    if (!j) return 0;
    const key = `${j.id}>${r.id}`;
    const hit = this.clear.get(key);
    if (hit !== undefined) return hit;
    let c = 0;
    switch (j.control) {
      case 'flow':
        c = 0;
        break;
      case 'end':
        c = 2;
        break;
      case 'bend':
        c = 5;
        break;
      case 'round':
        c = j.ring + LANE_W + 4;
        break;
      default: {
        let widest = 0;
        for (const id of j.roads) {
          if (id === r.id) continue;
          const o = this.net.road(id);
          if (!o || o.ped) continue;
          if (j.control === 'yield' && r.major && o.major) continue;
          widest = Math.max(widest, o.width);
        }
        c = widest / 2 + 3;
      }
    }
    if (this.clear.size > 20000) this.clear.clear();
    this.clear.set(key, c);
    return c;
  }

  /** The path of one lane of a road, trimmed short of its junctions. */
  lanePath(r: Road, fwd: boolean, lane: number): Line {
    const key = laneKey(r, fwd, lane);
    const hit = this.paths.get(key);
    if (hit) return hit;
    if (this.paths.size > 6000) this.paths.clear();
    const src = fwd ? r.line.pts : [...r.line.pts].reverse();
    const off = r.oneway ? (lane - (r.lanes - 1) / 2) * LANE_W : (lane + 0.5) * LANE_W;
    const pts: Pt[] = src.map((p, n) => {
      const a = src[Math.max(0, n - 1)] as Pt;
      const b = src[Math.min(src.length - 1, n + 1)] as Pt;
      const l = Math.hypot(b.x - a.x, b.y - a.y) || 1;
      return { x: p.x - ((b.y - a.y) / l) * off, y: p.y + ((b.x - a.x) / l) * off };
    });
    const line = makeLine(pts);
    let ca = this.clearance(this.junction(startOf(r, fwd)), r);
    let cb = this.clearance(this.junction(endOf(r, fwd)), r);
    const room = line.len - 4;
    if (ca + cb > room) {
      const k = Math.max(0, room) / (ca + cb || 1);
      ca *= k;
      cb *= k;
    }
    const out = makeLine(slice(line, ca, line.len - cb));
    this.paths.set(key, out);
    return out;
  }

  /** The curve across junction j from one lane into another, cached. */
  private crossing(
    j: Junction,
    fromKey: string,
    from: Line,
    toKey: string,
    to: Line,
    ring = 0,
  ): Line {
    const key = `${fromKey}>${toKey}`;
    const hit = this.connectors.get(key);
    if (hit) return hit;
    if (this.connectors.size > 6000) this.connectors.clear();
    const line = this.connector(j, from, to, ring);
    this.connectors.set(key, line);
    return line;
  }

  /**
   * How far along `path` (from s0) car b is in the way, judged by where it is
   * now and where it will be in a moment; null if it is clear of the path.
   */
  private probe(
    path: Line,
    s0: number,
    reach: number,
    b: Agent,
    wid: number,
  ): { d: number; now: boolean } | null {
    const tol = (wid + b.wid) / 2 + 1.2;
    const lead = Math.min(b.speed * 0.7, 22);
    const fx = b.x + Math.cos(b.heading) * lead;
    const fy = b.y + Math.sin(b.heading) * lead;
    const end = Math.min(path.len, s0 + reach);
    let pred: number | null = null;
    for (let s = s0; s <= end; s += 3) {
      const p = walk(path, s);
      if (Math.hypot(p.x - b.x, p.y - b.y) < tol) return { d: s - s0, now: true };
      if (pred === null && Math.hypot(p.x - fx, p.y - fy) < tol) pred = s - s0;
    }
    return pred === null ? null : { d: pred, now: false };
  }

  /** The curve across junction j from the end of one lane to the start of another. */
  private connector(j: Junction, from: Line, to: Line, ring = 0): Line {
    const P = from.pts[from.pts.length - 1] as Pt;
    const Q = to.pts[0] as Pt;
    const tp = walk(from, from.len);
    const tq = walk(to, 0);
    if (j.control === 'round' && j.ring > 0) {
      const R = j.ring + ring;
      const ta = Math.atan2(P.y - j.y, P.x - j.x);
      const tb = Math.atan2(Q.y - j.y, Q.x - j.x);
      const tin = ta - 0.38;
      const tout = tb + 0.38;
      let sweep = tin - tout;
      while (sweep <= 0.25) sweep += Math.PI * 2;
      while (sweep > Math.PI * 2 + 0.25) sweep -= Math.PI * 2;
      const E = { x: j.x + Math.cos(tin) * R, y: j.y + Math.sin(tin) * R };
      const X = { x: j.x + Math.cos(tout) * R, y: j.y + Math.sin(tout) * R };
      const tE = { x: Math.sin(tin), y: -Math.cos(tin) };
      const tX = { x: Math.sin(tout), y: -Math.cos(tout) };
      const pts = cubic(
        P,
        { x: P.x + tp.tx * 6, y: P.y + tp.ty * 6 },
        { x: E.x - tE.x * 7, y: E.y - tE.y * 7 },
        E,
        6,
      );
      const steps = Math.max(2, Math.ceil(sweep / 0.16));
      for (let n = 1; n < steps; n += 1) {
        const th = tin - (sweep * n) / steps;
        pts.push({ x: j.x + Math.cos(th) * R, y: j.y + Math.sin(th) * R });
      }
      pts.push(
        ...cubic(
          X,
          { x: X.x + tX.x * 7, y: X.y + tX.y * 7 },
          { x: Q.x - tq.tx * 6, y: Q.y - tq.ty * 6 },
          Q,
          6,
        ),
      );
      return makeLine(pts);
    }
    const d = Math.hypot(Q.x - P.x, Q.y - P.y);
    const uturn = tp.tx * tq.tx + tp.ty * tq.ty < -0.6;
    const k = uturn ? Math.max(14, d * 1.4) : d * 0.42;
    const n = Math.max(3, Math.ceil(d / 3));
    return makeLine(
      cubic(
        P,
        { x: P.x + tp.tx * k, y: P.y + tp.ty * k },
        { x: Q.x - tq.tx * k, y: Q.y - tq.ty * k },
        Q,
        n,
      ),
    );
  }

  // ── signals ──

  private phaseOf(j: Junction, roadId: string): 0 | 1 {
    let map = this.phases.get(j.id);
    if (!map) {
      map = new Map();
      const angles: Array<[string, number]> = [];
      for (const id of j.roads) {
        const r = this.net.road(id);
        if (!r || r.ped) continue;
        const atA = r.a === j.id;
        const p = atA ? r.line.pts[0] : r.line.pts[r.line.pts.length - 1];
        const q = atA ? r.line.pts[1] : r.line.pts[r.line.pts.length - 2];
        if (!p || !q) continue;
        angles.push([id, Math.atan2(q.y - p.y, q.x - p.x)]);
      }
      const base = angles[0]?.[1] ?? 0;
      for (const [id, a] of angles) {
        let d = Math.abs(((a - base) % Math.PI) + Math.PI) % Math.PI;
        d = Math.min(d, Math.PI - d);
        map.set(id, d < Math.PI / 4 ? 0 : 1);
      }
      if (![...map.values()].includes(1))
        for (const [n, [id]] of angles.entries()) map.set(id, (n % 2) as 0 | 1);
      if (this.phases.size > 4000) this.phases.clear();
      this.phases.set(j.id, map);
    }
    return map.get(roadId) ?? 0;
  }

  /** The light facing traffic arriving at j along road `roadId`. */
  signal(j: Junction, roadId: string, t = this.elapsed): 'green' | 'amber' | 'red' {
    const phase = this.phaseOf(j, roadId);
    const local =
      (((t + hash(Math.round(j.x), Math.round(j.y), 590) * SIGNAL_CYCLE) % SIGNAL_CYCLE) +
        SIGNAL_CYCLE) %
      SIGNAL_CYCLE;
    const start = phase * (SIGNAL_GREEN + SIGNAL_AMBER);
    const into = (((local - start) % SIGNAL_CYCLE) + SIGNAL_CYCLE) % SIGNAL_CYCLE;
    if (into < SIGNAL_GREEN) return 'green';
    if (into < SIGNAL_GREEN + SIGNAL_AMBER) return 'amber';
    return 'red';
  }

  // ── choosing where to go ──

  /** Roads a car arriving at the end of (r, fwd) may take next, with weights. */
  choices(r: Road, fwd: boolean): Array<{ road: Road; fwd: boolean; turn: number; w: number }> {
    const j = this.junction(endOf(r, fwd));
    if (!j) return [];
    const arr = walk(this.lanePath(r, fwd, 0), Number.POSITIVE_INFINITY);
    const out: Array<{ road: Road; fwd: boolean; turn: number; w: number }> = [];
    for (const id of j.roads) {
      if (id === r.id) continue;
      const nr = this.net.road(id);
      if (!nr || nr.ped) continue;
      const nfwd = nr.a === j.id;
      if (!nfwd && nr.b !== j.id) continue;
      if (nr.oneway && !nfwd) continue;
      const dep = walk(this.lanePath(nr, nfwd, 0), 0);
      const turn = Math.atan2(arr.tx * dep.ty - arr.ty * dep.tx, arr.tx * dep.tx + arr.ty * dep.ty);
      if (Math.abs(turn) > 2.5) continue;
      let w = Math.abs(turn) < 0.45 ? 3 : 1;
      if (j.control === 'flow') {
        if (nr.kind === 'ramp') {
          // Only the exit on this carriageway's own side.
          const s = nr.line.pts[0] as Pt;
          if ((s.x - j.x) * -arr.ty + (s.y - j.y) * arr.tx <= 0) continue;
          w = 2;
        } else if (nr.kind === 'motorway') {
          if (Math.abs(turn) > 0.7) continue;
          w = r.kind === 'ramp' ? 10 : 7;
        }
      }
      if (r.major && !nr.major) w *= 0.6;
      out.push({ road: nr, fwd: nfwd, turn, w });
    }
    if (!out.length && !r.oneway) {
      out.push({ road: r, fwd: !fwd, turn: Math.PI, w: 1 });
    }
    return out;
  }

  private laneFor(nr: Road, turn: number, lane: number, from?: Road, round = false): number {
    if (nr.oneway) return 0;
    // Off a slip road onto the motorway: join the kerb lane.
    if (from?.kind === 'ramp' && nr.kind === 'motorway') return nr.lanes - 1;
    if (turn > 0.45) return nr.lanes - 1;
    // Round a roundabout, and on wide roads turning left, two lanes may turn side by side.
    if (round) return Math.min(lane, nr.lanes - 1);
    if (turn < -0.45) return Math.min(lane, nr.lanes >= 3 ? 1 : 0);
    return Math.min(lane, nr.lanes - 1);
  }

  /** Which ring a car circles a roundabout on: the inner one from the inner lanes. */
  private ringOffset(r: Road, lane: number): number {
    if (r.lanes < 2) return 0;
    return Math.max(-LANE_W, Math.min(LANE_W, (lane - (r.lanes - 1) / 2) * LANE_W));
  }

  /** Decide the road after the current one. */
  private plan(a: Agent): void {
    a.next = null;
    if (a.role === 'block') return;
    let pick: { road: Road; fwd: boolean; turn: number } | undefined;
    const opts = this.choices(a.road, a.fwd);
    if (a.route?.length) {
      const want = a.route[0] as Step;
      pick = opts.find((o) => o.road.id === want.road.id && o.fwd === want.fwd);
      if (pick) a.route.shift();
      else a.route = null;
    }
    if (!pick && a.follow) {
      const trail = a.follow.trail;
      const here = `${a.road.id}|${a.fwd ? 1 : 0}`;
      const at = trail.lastIndexOf(here);
      const want = at >= 0 ? trail[at + 1] : undefined;
      if (want) pick = opts.find((o) => `${o.road.id}|${o.fwd ? 1 : 0}` === want);
    }
    const roundHere = this.junction(endOf(a.road, a.fwd))?.control === 'round';
    // An exit is only taken from where the kerb lane can still be reached.
    const late = a.road.kind === 'motorway' && a.lane < a.road.lanes - 1 && a.path.len - a.s < 220;
    const pool = (late ? opts.filter((o) => o.road.kind !== 'ramp') : opts).map((o) => {
      const lane = this.openLane(
        o.road,
        o.fwd,
        this.laneFor(o.road, o.turn, a.lane, a.road, roundHere),
      );
      return { ...o, lane, w: lane === null ? o.w * 0.03 : o.w };
    });
    if (!pick && pool.length) {
      let total = 0;
      for (const o of pool) total += o.w;
      let roll = this.rng() * total;
      for (const o of pool) {
        roll -= o.w;
        if (roll <= 0) {
          pick = o;
          break;
        }
      }
      pick ??= pool[pool.length - 1];
    }
    if (!pick) return;
    const round = this.junction(endOf(a.road, a.fwd))?.control === 'round';
    const lane = this.laneFor(pick.road, pick.turn, a.lane, a.road, round);
    a.next = {
      road: pick.road,
      fwd: pick.fwd,
      lane: this.openLane(pick.road, pick.fwd, lane) ?? lane,
    };
  }

  /** Is the start of this lane blocked by something that will not move? */
  private blockedAt(key: string): boolean {
    for (const b of this.lanes.get(key) ?? []) {
      if (b.s > 70) return false;
      if (b.stalled || b.role === 'block' || b.role === 'wreck') return true;
    }
    return false;
  }

  /** `lane` if it is open, else the nearest open lane of the road, else null. */
  private openLane(r: Road, fwd: boolean, lane: number): number | null {
    for (let d = 0; d < r.lanes; d += 1) {
      for (const l of d ? [lane - d, lane + d] : [lane]) {
        if (l >= 0 && l < r.lanes && !this.blockedAt(laneKey(r, fwd, l))) return l;
      }
    }
    return null;
  }

  /** The lane a car wants on its road for the turn it plans. */
  private wantLane(a: Agent): number {
    if (a.road.oneway || a.road.lanes < 2 || !a.next) return a.lane;
    const nr = a.next.road;
    if (nr.kind === 'ramp' && a.road.kind === 'motorway') return a.road.lanes - 1;
    const opts = this.choices(a.road, a.fwd);
    const o = opts.find((p) => p.road.id === nr.id && p.fwd === a.next?.fwd);
    const left = a.path.len - a.s;
    if (o && o.turn > 0.45 && (left < 140 || !a.siren)) return a.road.lanes - 1;
    if (this.junction(endOf(a.road, a.fwd))?.control === 'round') return a.siren ? 1 : a.lane;
    if (o && o.turn < -0.45) return a.road.lanes >= 3 ? Math.min(a.lane, 1) : 0;
    // Sirens run up the corridor between the first two lanes.
    if (a.siren) return 1;
    return a.lane;
  }

  /** Which way a car moves over for a siren: the first lane left, the rest right. */
  private yieldSide(a: Agent): number {
    return a.mode === 'road' && !a.road.oneway && a.road.lanes >= 2 && a.lane === 0 ? -1 : 1;
  }

  // ── cars ──

  private makeAgent(kind: VehicleKind, step: Step, s: number, role: Role = 'traffic'): Agent {
    const d = DIMS[kind];
    const path = this.lanePath(step.road, step.fwd, step.lane);
    const paint =
      FIXED_PAINT[kind] ??
      (kind === 'racer'
        ? (RACER_PAINTS[Math.floor(this.rng() * RACER_PAINTS.length)] as string)
        : (PAINTS[Math.floor(this.rng() * PAINTS.length)] as string));
    this.ids += 1;
    const a: Agent = {
      id: this.ids,
      kind,
      color: paint,
      x: 0,
      y: 0,
      z: 0,
      heading: 0,
      speed: 0,
      mode: 'road',
      len: d.len,
      wid: d.wid,
      ht: d.ht,
      road: step.road,
      fwd: step.fwd,
      lane: step.lane,
      path,
      s: Math.max(0, Math.min(path.len, s)),
      key: laneKey(step.road, step.fwd, step.lane),
      junction: null,
      next: null,
      shift: 0,
      aside: 0,
      speedFactor: 0.82 + this.rng() * 0.3,
      wait: 0,
      role,
      siren: false,
      hazard: false,
      braking: false,
      stalled: false,
      yielding: 0,
      reckless: false,
      route: null,
      stopAt: null,
      hold: 0,
      follow: null,
      trail: [`${step.road.id}|${step.fwd ? 1 : 0}`],
      carrying: false,
      ramming: false,
      event: null,
      skew: 0,
    };
    a.speed = step.road.limit * a.speedFactor * 0.8;
    this.place(a);
    this.plan(a);
    return a;
  }

  /** Set position, heading and height from the path. */
  private place(a: Agent): void {
    const p = walk(a.path, a.s);
    const lat = a.shift + a.aside;
    a.x = p.x - p.ty * lat;
    a.y = p.y + p.tx * lat;
    const target = Math.atan2(p.ty, p.tx) + a.skew;
    let d = target - a.heading;
    while (d > Math.PI) d -= Math.PI * 2;
    while (d < -Math.PI) d += Math.PI * 2;
    a.heading += Math.abs(d) > 1.2 ? d : d * 0.5;
    if (a.mode === 'road') {
      const [z0, z1] = a.fwd ? a.road.z : [a.road.z[1], a.road.z[0]];
      a.z = z0 + (z1 - z0) * (a.path.len ? a.s / a.path.len : 0);
    } else if (a.next) {
      const [z0] = a.next.fwd ? a.next.road.z : [a.next.road.z[1]];
      a.z = z0 ?? 0;
    }
  }

  private roadsAround(view: Viewport): Road[] {
    const c = this.nearCache;
    const pad = SPAWN_PAD + SPAWN_BAND + 60;
    if (
      c &&
      Math.abs(c.x - view.left) < 160 &&
      Math.abs(c.y - view.top) < 160 &&
      c.w === view.width &&
      c.h === view.height
    ) {
      return c.roads;
    }
    const roads = this.net
      .near(
        view.left - pad - 200,
        view.top - pad - 200,
        view.left + view.width + pad + 200,
        view.top + view.height + pad + 200,
      )
      .roads.filter((r) => !r.ped);
    this.nearCache = { x: view.left, y: view.top, w: view.width, h: view.height, roads };
    return roads;
  }

  private pickKind(r: Road): VehicleKind {
    const roll = this.rng();
    if (r.kind === 'motorway' || r.kind === 'ramp') {
      if (roll < 0.16) return 'truck';
      if (roll < 0.24) return 'van';
      if (roll < 0.27) return 'bus';
      return 'car';
    }
    if (roll < 0.07) return 'taxi';
    if (roll < 0.16) return 'van';
    if (r.major && roll < 0.21) return 'bus';
    if (r.major && roll < 0.25) return 'truck';
    return 'car';
  }

  private inView(x: number, y: number, v: Viewport, pad: number): boolean {
    return (
      x > v.left - pad &&
      x < v.left + v.width + pad &&
      y > v.top - pad &&
      y < v.top + v.height + pad
    );
  }

  /** A free spot on some lane: in the view (`inside`), or in the band just outside it. */
  private spot(
    view: Viewport,
    inside: boolean,
    filter?: (r: Road) => boolean,
    minS = 0,
    /** Only where the camera is heading (things that stand still). */
    aheadOnly = false,
    /** Only on a lane that runs into the view (things meant to be seen). */
    entering = false,
  ): (Step & { s: number }) | null {
    const roads = this.roadsAround(view).filter((r) => !filter || filter(r));
    if (!roads.length) return null;
    let total = 0;
    const w = roads.map((r) => {
      const k =
        r.kind === 'motorway' ? 2.2 : r.kind === 'boulevard' ? 1.5 : r.kind === 'ramp' ? 0.8 : 0.7;
      const v = r.line.len * r.lanes * k;
      total += v;
      return v;
    });
    const cx = view.left + view.width / 2;
    const cy = view.top + view.height / 2;
    for (let tries = 0; tries < 16; tries += 1) {
      let roll = this.rng() * total;
      let r = roads[0] as Road;
      for (let n = 0; n < roads.length; n += 1) {
        roll -= w[n] as number;
        if (roll <= 0) {
          r = roads[n] as Road;
          break;
        }
      }
      const fwd = r.oneway ? true : this.rng() < 0.5;
      const lane = Math.floor(this.rng() * r.lanes);
      const path = this.lanePath(r, fwd, lane);
      if (path.len < 12 + minS) continue;
      const s = minS + this.rng() * (path.len - minS);
      const p = walk(path, s);
      const z = r.z[0] + (r.z[1] - r.z[0]) * (s / path.len);
      const px = p.x + LIFT.x * z;
      const py = p.y + LIFT.y * z;
      if (inside) {
        if (!this.inView(px, py, view, -8)) continue;
      } else {
        if (this.inView(px, py, view, SPAWN_PAD)) continue;
        if (!this.inView(px, py, view, SPAWN_PAD + SPAWN_BAND)) continue;
        // Mostly heading in.
        const inward = p.tx * (cx - p.x) + p.ty * (cy - p.y);
        if (inward < 0 && this.rng() < 0.85) continue;
        // Where the camera is going, for things that stand still (anywhere, when it is still).
        if (
          aheadOnly &&
          Math.hypot(this.vel.x, this.vel.y) >= 5 &&
          (p.x - cx) * this.vel.x + (p.y - cy) * this.vel.y <= 0
        )
          continue;
        if (entering) {
          let into = false;
          for (let k = s; k < path.len && !into; k += 24) {
            const q = walk(path, k);
            into = this.inView(q.x, q.y, view, -40);
          }
          if (!into) continue;
        }
      }
      const key = laneKey(r, fwd, lane);
      if ((this.lanes.get(key) ?? []).some((o) => Math.abs(o.s - s) < 26)) continue;
      if ((this.incoming.get(key) ?? []).some((o) => o.path.len - o.s + s < 26)) continue;
      return { road: r, fwd, lane, s };
    }
    return null;
  }

  private spawn(view: Viewport, inside: boolean): Agent | null {
    const at = this.spot(view, inside);
    if (!at) return null;
    const a = this.makeAgent(this.pickKind(at.road), at, at.s);
    // Come in at the pace of whoever is just ahead.
    for (const b of this.lanes.get(a.key) ?? []) {
      if (b.s > a.s && b.s - a.s < 160) a.speed = Math.min(a.speed, b.speed);
    }
    this.agents.push(a);
    this.index(a);
    return a;
  }

  private index(a: Agent): void {
    if (a.mode === 'road') {
      const list = this.lanes.get(a.key);
      if (list) list.push(a);
      else this.lanes.set(a.key, [a]);
    } else if (a.junction) {
      const list = this.inJunction.get(a.junction.id);
      if (list) list.push(a);
      else this.inJunction.set(a.junction.id, [a]);
      const into = this.incoming.get(a.key);
      if (into) into.push(a);
      else this.incoming.set(a.key, [a]);
    }
  }

  private reindex(): void {
    this.lanes.clear();
    this.inJunction.clear();
    this.incoming.clear();
    for (const a of this.agents) this.index(a);
    for (const list of this.lanes.values()) list.sort((p, q) => p.s - q.s);
  }

  /** Drop cars off screen now and keep fewer from here on (a struggling device). */
  shed(view: Viewport, keep: number): void {
    this.target = Math.max(4, Math.min(this.target, keep));
    for (let n = this.agents.length - 1; n >= 0; n -= 1) {
      const a = this.agents[n] as Agent;
      if (this.agents.length <= this.target) break;
      if (a.event) continue;
      const p = agentDrawPos(a);
      if (!this.inView(p.px, p.py, view, 16)) this.agents.splice(n, 1);
    }
  }

  // ── the step ──

  step(dt: number, view: Viewport): void {
    this.elapsed += dt;
    if (this.lastView && dt > 0) {
      const k = Math.min(1, dt * 0.8);
      this.vel.x += ((view.left - this.lastView.left) / dt - this.vel.x) * k;
      this.vel.y += ((view.top - this.lastView.top) / dt - this.vel.y) * k;
    }
    this.lastView = { ...view };
    if (!this.seeded) {
      // The first frame: fill the view; afterwards cars only come from outside.
      this.seeded = true;
      const inside = Math.round(this.target * 0.55);
      for (let n = 0; n < this.target * 3 && this.agents.length < inside; n += 1)
        this.spawn(view, true);
      for (let n = 0; n < this.target * 3 && this.agents.length < this.target; n += 1)
        this.spawn(view, false);
    }
    this.reindex();
    for (const a of this.agents) this.think(a, dt);
    for (const a of this.agents) this.move(a, dt);
    this.sirens(dt);
    this.tickHolds(dt);
    this.updateEvents(dt, view);
    // Leave once well off screen; come in from just off screen.
    for (let n = this.agents.length - 1; n >= 0; n -= 1) {
      const a = this.agents[n] as Agent;
      const p = agentDrawPos(a);
      if (
        !this.inView(p.px, p.py, view, DESPAWN) &&
        !(a.event && a.role !== 'traffic' && a.event.stage !== 'done' && a.stopAt !== null)
      ) {
        this.agents.splice(n, 1);
      }
    }
    let budget = 3;
    if (this.agents.length < this.target) this.reindex();
    while (this.agents.length < this.target && budget > 0) {
      budget -= 1;
      if (!this.spawn(view, false)) break;
    }
  }

  /** A siren squeezes past cars that have moved over for it. */
  private ignores(a: Agent, b: Agent): boolean {
    return a.siren && b.yielding > 0 && !b.stalled && b.role === 'traffic';
  }

  /** Distance and speed of whatever is ahead, and whether to stop at the line. */
  private ahead(a: Agent): { gap: number; v: number } {
    let gap = Number.POSITIVE_INFINITY;
    let v = 0;
    const take = (g: number, sp: number): void => {
      if (g < gap) {
        gap = g;
        v = sp;
      }
    };
    if (a.mode === 'road') {
      const list = this.lanes.get(a.key) ?? [];
      const at = list.indexOf(a);
      for (let n = at + 1; n < list.length; n += 1) {
        const b = list[n] as Agent;
        if (this.ignores(a, b)) continue;
        if (a.ramming && b === list[at + 1]) {
          take(b.s - a.s - (a.len + b.len) / 2 + MIN_GAP + 0.5, b.speed);
          break;
        }
        take(b.s - a.s - (a.len + b.len) / 2, b.speed);
        break;
      }
      const left = a.path.len - a.s;
      if (a.stopAt && a.stopAt.road === a.road.id && a.stopAt.fwd === a.fwd)
        take(a.stopAt.s - a.s + MIN_GAP, 0);
      if (left < 160 && gap > left) {
        if (!a.next || this.mustStop(a)) {
          take(left + MIN_GAP - 1.5, 0);
        } else {
          const nextKey = laneKey(a.next.road, a.next.fwd, a.next.lane);
          const to = this.lanePath(a.next.road, a.next.fwd, a.next.lane);
          const j = this.junction(endOf(a.road, a.fwd));
          const P = a.path.pts[a.path.pts.length - 1] as Pt;
          const Q = to.pts[0] as Pt;
          const across = Math.hypot(Q.x - P.x, Q.y - P.y) * 1.1 + 2;
          // Cars already crossing into the same lane go first.
          for (const b of this.incoming.get(nextKey) ?? []) {
            if (this.ignores(a, b)) continue;
            const rem = b.path.len - b.s;
            const lens = (a.len + b.len) / 2;
            if (rem < left + across - lens) take(left + across - rem - lens, b.speed);
            else take(left + MIN_GAP - 1.5, 0);
          }
          const first = (this.lanes.get(nextKey) ?? []).find((b) => !this.ignores(a, b));
          if (first) take(left + across + first.s - (a.len + first.len) / 2, first.speed);
          // Anyone in the junction on the curve this car is about to take.
          if (j && left < 45 && j.control !== 'flow') {
            const curve = this.crossing(
              j,
              a.key,
              a.path,
              nextKey,
              to,
              this.ringOffset(a.road, a.lane),
            );
            for (const b of this.inJunction.get(j.id) ?? []) {
              if (b.key === nextKey || this.ignores(a, b)) continue;
              // Only the mouth of the curve: further round is for the junction to sort out.
              const h = this.probe(curve, 0, 30, b, a.wid);
              // At a roundabout the give-way rule judges who is coming; here only who is in the way.
              if (!h || (!h.now && j.control === 'round')) continue;
              take(
                h.now ? left + h.d - (a.len + b.len) / 2 : left + MIN_GAP - 1.5,
                h.now ? b.speed : 0,
              );
            }
          }
          // Ease into the curve across the junction.
          const tight = this.curveSpeed(a);
          if (tight < a.speed) {
            const need = (a.speed * a.speed - tight * tight) / (2 * DECEL * 0.6);
            if (need > left) take(left + MIN_GAP + (tight * tight) / (2 * DECEL), tight);
          }
        }
      }
    } else if (a.junction) {
      // Merge order into the lane ahead: whoever has less of the junction left.
      const rem = a.path.len - a.s;
      for (const b of this.incoming.get(a.key) ?? []) {
        if (b === a || this.ignores(a, b)) continue;
        const rb = b.path.len - b.s;
        if (rb < rem || (rb === rem && b.id < a.id)) take(rem - rb - (a.len + b.len) / 2, b.speed);
      }
      const first = (this.lanes.get(a.key) ?? []).find((b) => !this.ignores(a, b));
      if (first) take(rem + first.s - (a.len + first.len) / 2, first.speed);
      // Cars on crossing curves: follow the one in the way, give way to the one about to be.
      if (a.wait < 6) {
        for (const b of this.inJunction.get(a.junction.id) ?? []) {
          if (b === a || b.key === a.key || this.ignores(a, b)) continue;
          const h = this.probe(a.path, a.s, 48, b, a.wid);
          if (!h) continue;
          const back = this.probe(b.path, b.s, 48, a, b.wid);
          const lens = (a.len + b.len) / 2;
          if (h.now) {
            if (back?.now && a.id > b.id) continue;
            take(h.d - lens, b.speed);
            continue;
          }
          if (a.wait > 3 || back?.now) continue;
          if (!back || back.d < h.d || (back.d === h.d && b.id < a.id)) take(h.d - lens - 2, 0);
        }
      }
    }
    return { gap, v };
  }

  /** A comfortable speed for the curve across the coming junction. */
  private curveSpeed(a: Agent): number {
    if (!a.next) return 0;
    const opts = this.choices(a.road, a.fwd);
    const o = opts.find((p) => p.road.id === a.next?.road.id && p.fwd === a.next.fwd);
    const turn = Math.abs(o?.turn ?? 0);
    const j = this.junction(endOf(a.road, a.fwd));
    if (j?.control === 'round') return 32;
    if (turn < 0.3) return 999;
    const radius = Math.max(6, (this.clearance(j, a.road) + 6) / Math.max(0.3, turn));
    return Math.max(12, Math.sqrt(LAT_ACCEL * radius));
  }

  /** Must this car wait at the end of its lane? */
  private mustStop(a: Agent): boolean {
    if (a.stalled || a.role === 'block') return true;
    const j = this.junction(endOf(a.road, a.fwd));
    if (!j || !a.next) return true;
    if (a.reckless) return false;
    const left = a.path.len - a.s;
    const busy = this.inJunction.get(j.id) ?? [];
    switch (j.control) {
      case 'signal': {
        const light = this.signal(j, a.road.id);
        if (light === 'green') return false;
        // On amber, go if too close to stop.
        if (light === 'amber') return left > (a.speed * a.speed) / (2 * DECEL) + 2;
        return true;
      }
      case 'yield': {
        if (a.road.major) return false;
        if (left > 30) return false;
        if (busy.some((b) => b.road.major || b.next?.road.major)) return true;
        return this.majorApproaching(j, 60);
      }
      case 'local': {
        if (left > 26) return false;
        return busy.length > 0 && a.wait < 4;
      }
      case 'round': {
        if (left > 26) return false;
        const R = j.ring;
        const ta = Math.atan2(a.y - j.y, a.x - j.x);
        const wrap = (v: number): number => ((v % (Math.PI * 2)) + Math.PI * 2) % (Math.PI * 2);
        // Give way to cars on the ring that will pass this entry within about a second,
        // and less fussily after a long wait.
        const window = (a.wait > 6 ? 18 : 30) / R;
        return busy.some((b) => {
          if (b.mode !== 'ring' || b.speed < 2) return false;
          if (Math.hypot(b.x - j.x, b.y - j.y) > R + 12) return false;
          const d = wrap(Math.atan2(b.y - j.y, b.x - j.x) - ta);
          if (d > window) return false;
          // Leaving the ring before it gets here?
          const Q = b.path.pts[b.path.pts.length - 1] as Pt;
          const out = wrap(Math.atan2(b.y - j.y, b.x - j.x) - Math.atan2(Q.y - j.y, Q.x - j.x));
          return out > d;
        });
      }
      case 'flow': {
        if (a.road.kind !== 'ramp' || left > 70) return false;
        const nk = laneKey(a.next.road, a.next.fwd, a.next.lane);
        const lens = a.len + 14;
        if ((this.lanes.get(nk) ?? []).some((b) => b.s < lens)) return true;
        if ((this.incoming.get(nk) ?? []).some((b) => b !== a)) return true;
        // Cars on the deck that will reach the merge about when this one does.
        const mine = left / Math.max(8, a.speed);
        for (const id of j.roads) {
          const r = this.net.road(id);
          if (r?.kind !== 'motorway') continue;
          const fwd = r.b === j.id;
          if (r.id === a.next.road.id) continue;
          const list = this.lanes.get(laneKey(r, fwd, a.next.lane)) ?? [];
          for (const b of list) {
            const d = b.path.len - b.s;
            if (d < lens || Math.abs(d / Math.max(8, b.speed) - mine) < 1.1) return true;
          }
        }
        return false;
      }
      default:
        return false;
    }
  }

  private majorApproaching(j: Junction, within: number): boolean {
    for (const id of j.roads) {
      const r = this.net.road(id);
      if (!r?.major) continue;
      const toward = r.b === j.id;
      if (r.oneway && !toward) continue;
      for (let lane = 0; lane < r.lanes; lane += 1) {
        const list = this.lanes.get(laneKey(r, toward, lane));
        if (list?.some((b) => b.path.len - b.s < within && b.speed > 4)) return true;
      }
    }
    return false;
  }

  /** Lane changes and the desired speed. */
  private think(a: Agent, dt: number): void {
    a.shift *= Math.exp(-dt * 2.6);
    if (Math.abs(a.shift) < 0.05) a.shift = 0;
    if (a.yielding > 0) {
      a.yielding -= dt;
      a.aside += (3.6 * this.yieldSide(a) - a.aside) * Math.min(1, dt * 3);
    } else if (!a.siren) {
      a.aside += (0 - a.aside) * Math.min(1, dt * 2);
    }
    if (a.mode === 'road' && a.wait > 2.5 && !a.route?.length && a.next) {
      if (this.blockedAt(laneKey(a.next.road, a.next.fwd, a.next.lane))) {
        this.plan(a);
        a.wait = 1;
      }
    }
    if (a.mode !== 'road' || a.road.oneway || a.road.lanes < 2 || a.stalled || a.role === 'block')
      return;
    const left = a.path.len - a.s;
    if (left < 24) return;
    let want = this.wantLane(a);
    if (a.yielding > 0 && want === a.lane) return;
    const list = this.lanes.get(a.key) ?? [];
    const lead = list[list.indexOf(a) + 1];
    const parked =
      lead && (lead.stalled || lead.role === 'block' || (this.onScene(lead) && lead.speed < 2));
    const blocked = parked && lead.s - a.s < 70;
    if (want === a.lane) {
      const slow = lead && lead.speed < a.speed * 0.7 && lead.s - a.s < 46;
      const eager = a.reckless ? 0.9 : 0.25;
      if (
        (blocked || (slow && this.rng() < eager * dt * 4)) &&
        !a.next?.road.kind.includes('ramp')
      ) {
        want =
          a.lane > 0 && (this.rng() < 0.5 || a.lane === a.road.lanes - 1) ? a.lane - 1 : a.lane + 1;
      }
    }
    if (want === a.lane) return;
    const to = a.lane + Math.sign(want - a.lane);
    if (to < 0 || to >= a.road.lanes) return;
    const path = this.lanePath(a.road, a.fwd, to);
    const s = (a.s / (a.path.len || 1)) * path.len;
    const key = laneKey(a.road, a.fwd, to);
    const others = this.lanes.get(key) ?? [];
    const room = a.reckless ? 4 : 10;
    const entering = (this.incoming.get(key) ?? []).map((b) => ({
      s: b.s - b.path.len,
      len: b.len,
      speed: b.speed,
    }));
    const clear = [...others, ...entering].every((b) => {
      const d = b.s - s;
      if (d > 0) return d > (a.len + b.len) / 2 + room + Math.max(0, a.speed - b.speed) * 0.8;
      return -d > (a.len + b.len) / 2 + room + Math.max(0, b.speed - a.speed) * 0.8;
    });
    if (!clear) return;
    const offOld = (a.lane + 0.5) * LANE_W;
    const offNew = (to + 0.5) * LANE_W;
    a.shift += offOld - offNew;
    a.lane = to;
    a.path = path;
    a.s = s;
    a.key = key;
    const sorted = others;
    sorted.push(a);
    sorted.sort((p, q) => p.s - q.s);
    this.lanes.set(key, sorted);
    const old = list.indexOf(a);
    if (old >= 0) list.splice(old, 1);
    if (a.next && !a.next.road.oneway) a.next.lane = Math.min(a.next.lane, a.next.road.lanes - 1);
  }

  private move(a: Agent, dt: number): void {
    if (a.role === 'block') {
      a.speed = 0;
      this.place(a);
      return;
    }
    let v0 = a.road.limit * a.speedFactor;
    if (a.mode !== 'road')
      v0 = Math.min(v0, a.mode === 'ring' ? 32 : Math.max(16, this.curveSpeed(a) || 30));
    if (a.stalled) v0 = 0;
    if (a.yielding > 0) v0 *= 0.35;
    const { gap, v } = this.ahead(a);
    const free = gap - MIN_GAP;
    let vt = v0;
    if (free <= 0) vt = 0;
    else if (Number.isFinite(gap)) {
      vt = Math.min(
        v0,
        Math.sqrt(2 * DECEL * 0.7 * free) + Math.min(v, v0) * 0.5,
        v + free / HEADWAY,
      );
    }
    const prev = a.speed;
    const dv = Math.max(
      -DECEL * 1.5 * dt,
      Math.min(ACCEL * dt * (a.reckless ? 1.8 : 1), vt - a.speed),
    );
    a.speed = Math.max(0, a.speed + dv);
    a.braking = a.speed < prev - 0.5 * dt * DECEL * 0.1 || (a.speed < 2 && vt < 1);
    if (a.ramming && free <= 0.6) this.crashNow(a);
    if (a.speed < 1 && (a.mode !== 'road' || a.path.len - a.s < 10)) a.wait += dt;
    else if (a.speed > 4) a.wait = 0;
    a.s += a.speed * dt;
    // Across the end of the path: into a junction, or out onto the next road.
    for (let guard = 0; guard < 3 && a.s >= a.path.len; guard += 1) {
      const over = a.s - a.path.len;
      if (a.mode === 'road') {
        const j = this.junction(endOf(a.road, a.fwd));
        if (!a.next || !j) {
          a.s = a.path.len;
          a.speed = 0;
          break;
        }
        const to = this.lanePath(a.next.road, a.next.fwd, a.next.lane);
        const toKey = laneKey(a.next.road, a.next.fwd, a.next.lane);
        a.path = this.crossing(j, a.key, a.path, toKey, to, this.ringOffset(a.road, a.lane));
        a.mode = j.control === 'round' ? 'ring' : 'turn';
        a.junction = j;
        a.key = toKey;
        a.s = over;
        a.wait = 0;
      } else {
        const n = a.next as Step;
        a.road = n.road;
        a.fwd = n.fwd;
        a.lane = n.lane;
        a.path = this.lanePath(n.road, n.fwd, n.lane);
        a.key = laneKey(n.road, n.fwd, n.lane);
        a.mode = 'road';
        a.junction = null;
        a.s = over;
        a.trail.push(`${n.road.id}|${n.fwd ? 1 : 0}`);
        if (a.trail.length > 40) a.trail.shift();
        this.plan(a);
      }
    }
    this.place(a);
  }

  /** Cars ahead of a siren move over and slow down. */
  private sirens(dt: number): void {
    for (const s of this.agents) {
      if (!s.siren) continue;
      // Parked at the scene: only the cars beside it stay pulled over.
      if (this.onScene(s)) {
        for (const a of this.agents) {
          if (
            a === s ||
            a.role !== 'traffic' ||
            a.mode !== 'road' ||
            a.road !== s.road ||
            a.fwd !== s.fwd
          )
            continue;
          if (Math.abs(a.s - s.s) < (a.len + s.len) / 2 + 2) a.yielding = Math.max(a.yielding, 0.3);
        }
        continue;
      }
      const wide = s.mode === 'road' && !s.road.oneway && s.road.lanes >= 2;
      const side = wide ? (s.lane === 0 ? 3.5 : -3.5) : -3.2;
      s.aside += (side - s.aside) * Math.min(1, dt * 3);
      for (const a of this.agents) {
        if (a === s || a.siren || a.role !== 'traffic' || a.stalled) continue;
        const dx = a.x - s.x;
        const dy = a.y - s.y;
        const along = dx * Math.cos(s.heading) + dy * Math.sin(s.heading);
        const across = -dx * Math.sin(s.heading) + dy * Math.cos(s.heading);
        if (along > -16 && along < 110 && Math.abs(across) < 16 && Math.abs(a.z - s.z) < 4)
          a.yielding = 1.4;
      }
    }
  }

  // ── events ──

  private updateEvents(dt: number, view: Viewport): void {
    // With events off none start by chance; one started by hand still plays out.
    if (!this.eventsOn && !this.events.length) return;
    this.eventClock -= dt;
    if (this.eventsOn && this.eventClock <= 0) {
      this.eventClock = 1;
      if (this.events.length < EVENT_MAX) {
        for (const kind of Object.keys(EVENT_RATE) as EventKind[]) {
          if (this.events.some((e) => e.kind === kind)) continue;
          let rate = EVENT_RATE[kind] / 60;
          if (kind === 'race' && this.night) rate *= 2.5;
          if (this.rng() < rate) {
            this.startEvent(kind, view);
            break;
          }
        }
      }
    }
    for (const e of this.events) {
      e.t += dt;
      this.runEvent(e, dt, view);
    }
    for (let n = this.events.length - 1; n >= 0; n -= 1) {
      const e = this.events[n] as StreetEvent;
      if (e.stage === 'done') {
        for (const a of e.agents) if (a.event === e) a.event = null;
        this.events.splice(n, 1);
      }
    }
  }

  private newEvent(kind: EventKind, x: number, y: number): StreetEvent {
    this.eventIds += 1;
    return {
      id: this.eventIds,
      kind,
      x,
      y,
      t: 0,
      stage: 'start',
      agents: [],
      fire: null,
      debris: [],
      cones: [],
      spray: null,
    };
  }

  /** Start an event of this kind, if the view offers a place for it. */
  startEvent(kind: EventKind, view: Viewport): StreetEvent | null {
    const visible = this.agents.filter(
      (a) =>
        a.role === 'traffic' && !a.event && a.mode === 'road' && this.inView(a.x, a.y, view, -40),
    );
    const pickVisible = (ok: (a: Agent) => boolean): Agent | undefined => {
      const all = visible.filter(ok);
      const ahead = all.filter((a) => this.inFront(a.x, a.y, view));
      const list = ahead.length ? ahead : all;
      return list[Math.floor(this.rng() * list.length)];
    };
    let e: StreetEvent | null = null;
    switch (kind) {
      case 'stall': {
        const a = pickVisible((c) => c.speed > 8 && c.kind !== 'bus' && c.road.kind !== 'ramp');
        if (!a) return null;
        e = this.newEvent(kind, a.x, a.y);
        a.stalled = true;
        a.hazard = true;
        a.event = e;
        e.agents.push(a);
        break;
      }
      case 'crash': {
        const a = pickVisible((c) => {
          if (c.speed < 18 || c.road.kind === 'ramp') return false;
          const list = this.lanes.get(c.key) ?? [];
          const b = list[list.indexOf(c) + 1];
          return !!b && !b.event && b.role === 'traffic' && b.s - c.s < 70 && b.s - c.s > 16;
        });
        if (!a) return null;
        e = this.newEvent(kind, a.x, a.y);
        a.ramming = true;
        a.event = e;
        e.agents.push(a);
        break;
      }
      case 'fire': {
        const b = this.pickBuilding(view);
        if (!b) return null;
        e = this.newEvent(kind, b.rect.cx, b.rect.cy);
        e.fire = { rect: b.rect, height: b.height, level: 0.05 };
        break;
      }
      case 'chase': {
        const at = this.spot(
          view,
          false,
          (r) => r.major && r.kind !== 'ramp' && r.line.len > 220,
          110,
          false,
          true,
        );
        if (!at) return null;
        const p = walk(this.lanePath(at.road, at.fwd, at.lane), at.s);
        e = this.newEvent(kind, p.x, p.y);
        const off = this.makeAgent(this.rng() < 0.5 ? 'car' : 'racer', at, at.s, 'offender');
        off.speedFactor = 1.55;
        off.reckless = true;
        off.event = e;
        off.speed = at.road.limit * 1.3;
        this.agents.push(off);
        e.agents.push(off);
        const cops = this.rng() < 0.5 ? 2 : 1;
        for (let k = 0; k < cops; k += 1) {
          const lane = Math.min(at.road.lanes - 1, Math.max(0, at.lane + (k % 2 ? 1 : 0)));
          const cop = this.makeAgent(
            'police',
            { road: at.road, fwd: at.fwd, lane },
            at.s - 46 - k * 40,
            'responder',
          );
          cop.siren = true;
          cop.reckless = true;
          cop.speedFactor = 1.6;
          cop.follow = off;
          cop.event = e;
          cop.speed = off.speed;
          this.agents.push(cop);
          e.agents.push(cop);
        }
        break;
      }
      case 'race': {
        const at = this.spot(
          view,
          false,
          (r) => r.lanes >= 2 && r.kind !== 'ramp' && r.line.len > 160,
          40,
          false,
          true,
        );
        if (!at) return null;
        const p = walk(this.lanePath(at.road, at.fwd, at.lane), at.s);
        e = this.newEvent(kind, p.x, p.y);
        let lead: Agent | null = null;
        for (let lane = 0; lane < Math.min(3, at.road.lanes); lane += 1) {
          const r = this.makeAgent(
            'racer',
            { road: at.road, fwd: at.fwd, lane },
            at.s - lane * 6,
            'racer',
          );
          r.speedFactor = 1.55 + this.rng() * 0.3;
          r.reckless = true;
          r.event = e;
          r.speed = at.road.limit * 1.2;
          if (lead) r.follow = lead;
          lead ??= r;
          this.agents.push(r);
          e.agents.push(r);
        }
        break;
      }
      case 'ambulance': {
        const at = this.spot(view, false, (r) => r.major && r.kind !== 'ramp', 0, false, true);
        if (!at) return null;
        const p = walk(this.lanePath(at.road, at.fwd, at.lane), at.s);
        e = this.newEvent(kind, p.x, p.y);
        const a = this.makeAgent('ambulance', at, at.s, 'responder');
        a.siren = true;
        a.reckless = true;
        a.speedFactor = 1.4;
        a.event = e;
        this.agents.push(a);
        e.agents.push(a);
        break;
      }
      case 'works': {
        const at = this.spot(
          view,
          false,
          (r) => r.lanes >= 2 && !r.oneway && r.kind !== 'motorway' && r.line.len > 160,
          60,
          true,
        );
        if (!at) return null;
        const lane = at.road.lanes - 1;
        const path = this.lanePath(at.road, at.fwd, lane);
        const s = Math.min(path.len - 40, Math.max(40, at.s));
        const near = (list: Agent[] | undefined): boolean =>
          !!list?.some((b) => Math.abs(b.s - s) < 60);
        if (near(this.lanes.get(laneKey(at.road, at.fwd, lane)))) return null;
        const block = this.makeAgent('works', { road: at.road, fwd: at.fwd, lane }, s, 'block');
        block.next = null;
        const p = walk(path, s);
        e = this.newEvent(kind, p.x, p.y);
        block.event = e;
        this.agents.push(block);
        e.agents.push(block);
        // A taper of cones ahead of the works, then a line along the lane.
        for (let d = -58; d <= 36; d += 7) {
          const q = walk(path, s + d);
          const lat = d < -34 ? ((d + 58) / 24) * 3.5 - 3.5 : -3.5;
          e.cones.push({ x: q.x - q.ty * lat, y: q.y + q.tx * lat });
        }
        break;
      }
    }
    if (!e) return null;
    // Whoever an event brings must arrive from off screen like everyone else.
    const brought = e.agents.filter(
      (a) => a.role !== 'traffic' && a.role !== 'block' && a.event === e && !a.stalled,
    );
    if (
      kind !== 'crash' &&
      kind !== 'stall' &&
      brought.some((a) => {
        const p = agentDrawPos(a);
        return this.inView(p.px, p.py, view, SPAWN_PAD);
      })
    ) {
      for (const a of brought) this.drop(a);
      return null;
    }
    this.events.push(e);
    return e;
  }

  private crashNow(a: Agent): void {
    a.ramming = false;
    const list = this.lanes.get(a.key) ?? [];
    const b = list[list.indexOf(a) + 1];
    const e = a.event;
    if (!e) return;
    for (const c of b ? [a, b] : [a]) {
      c.stalled = true;
      c.hazard = true;
      c.speed = 0;
      c.role = 'wreck';
      c.event = e;
      c.skew = (this.rng() - 0.5) * 0.7;
      if (!e.agents.includes(c)) e.agents.push(c);
    }
    e.x = b ? (a.x + b.x) / 2 : a.x;
    e.y = b ? (a.y + b.y) / 2 : a.y;
    for (let k = 0; k < 9; k += 1) {
      e.debris.push({ x: e.x + (this.rng() - 0.5) * 14, y: e.y + (this.rng() - 0.5) * 14 });
    }
    e.stage = 'waiting';
    e.t = 0;
  }

  private pickBuilding(view: Viewport): { rect: Rect; height: number } | null {
    const cx = view.left + view.width / 2;
    const cy = view.top + view.height / 2;
    const faces = this.net.facesIn(
      view.left,
      view.top,
      view.left + view.width,
      view.top + view.height,
    );
    const pool: Array<{ rect: Rect; height: number }> = [];
    for (const [i, j] of faces) {
      for (const b of facePlan(i, j).buildings) {
        if (b.kind === 'tank' || b.kind === 'kiosk') continue;
        const r = b.rect;
        if (!this.inView(r.cx, r.cy - b.height * 0.5, view, -60)) continue;
        if (Math.hypot(r.cx - cx, r.cy - cy) > Math.max(view.width, view.height)) continue;
        pool.push({ rect: r, height: b.height });
      }
    }
    const ahead = pool.filter((b) => this.inFront(b.rect.cx, b.rect.cy, view));
    const from = ahead.length ? ahead : pool;
    return from[Math.floor(this.rng() * from.length)] ?? null;
  }

  /** Send a vehicle from off screen to stop near (x, y). */
  private dispatch(
    kind: VehicleKind,
    e: StreetEvent,
    view: Viewport,
    x: number,
    y: number,
    deck = false,
  ): Agent | null {
    const goal = this.nearestLane(x, y, view, deck);
    if (!goal) return null;
    let best: { at: Step & { s: number }; route: Step[]; len: number } | null = null;
    for (let tries = 0; tries < 8; tries += 1) {
      const at = this.spot(view, false, (r) =>
        deck ? r.kind === 'motorway' : r.kind !== 'ramp' && r.kind !== 'motorway',
      );
      if (!at) continue;
      const route = this.route(at, goal, deck ? 3200 : 1600, deck);
      if (!route) continue;
      const len = route.reduce((sum, st) => sum + st.road.line.len, 0) - at.s;
      if (!best || len < best.len) best = { at, route, len };
    }
    if (best) {
      const { at, route } = best;
      const a = this.makeAgent(kind, at, at.s, 'responder');
      a.siren = true;
      a.reckless = true;
      a.speedFactor = 1.55;
      a.route = route;
      a.stopAt = {
        road: goal.road.id,
        fwd: goal.fwd,
        s: Math.max(4, goal.s - 18 - this.rng() * 10),
      };
      a.hold = 9 + this.rng() * 4;
      a.event = e;
      this.plan(a);
      this.agents.push(a);
      e.agents.push(a);
      return a;
    }
    return null;
  }

  /** The lane point nearest (x, y) on a drivable road. */
  private nearestLane(
    x: number,
    y: number,
    view: Viewport,
    deck = false,
  ): (Step & { s: number }) | null {
    let best: (Step & { s: number }) | null = null;
    let bestD = 90;
    for (const r of this.roadsAround(view)) {
      if ((r.kind === 'motorway') !== deck || r.kind === 'ramp') continue;
      for (const fwd of r.oneway ? [true] : [true, false]) {
        const lane = r.oneway ? 0 : r.lanes - 1;
        const path = this.lanePath(r, fwd, lane);
        for (let s = 10; s < path.len - 10; s += 8) {
          const p = walk(path, s);
          const d = Math.hypot(p.x - x, p.y - y);
          if (d < bestD) {
            bestD = d;
            best = { road: r, fwd, lane, s };
          }
        }
      }
    }
    return best;
  }

  /** Steps from a road to a goal road (A* over directed roads), or null. */
  route(from: Step, goal: Step, budget: number, highway = false): Step[] | null {
    const key = (r: Road, f: boolean): string => `${r.id}|${f ? 1 : 0}`;
    const goalKey = key(goal.road, goal.fwd);
    const gp = walk(goal.road.line, goal.road.line.len / 2);
    const open: Array<{
      r: Road;
      f: boolean;
      g: number;
      h: number;
      prev: string | null;
      turn: number;
    }> = [{ r: from.road, f: from.fwd, g: 0, h: 0, prev: null, turn: 0 }];
    const seen = new Map<string, { r: Road; f: boolean; prev: string | null; turn: number }>();
    let expanded = 0;
    while (open.length && expanded < 500) {
      open.sort((p, q) => p.g + p.h - (q.g + q.h));
      const cur = open.shift() as (typeof open)[number];
      const ck = key(cur.r, cur.f);
      if (seen.has(ck)) continue;
      seen.set(ck, { r: cur.r, f: cur.f, prev: cur.prev, turn: cur.turn });
      expanded += 1;
      if (ck === goalKey) {
        const steps: Step[] = [];
        let k: string | null = ck;
        let lane = 0;
        while (k && k !== key(from.road, from.fwd)) {
          const node = seen.get(k);
          if (!node) break;
          lane = this.laneFor(node.r, node.turn, lane);
          steps.unshift({ road: node.r, fwd: node.f, lane });
          k = node.prev;
        }
        return steps;
      }
      if (cur.g > budget) continue;
      for (const o of this.choices(cur.r, cur.f)) {
        if (!highway && (o.road.kind === 'motorway' || o.road.kind === 'ramp')) continue;
        const ok = key(o.road, o.fwd);
        if (seen.has(ok)) continue;
        const mid = walk(o.road.line, o.road.line.len / 2);
        open.push({
          r: o.road,
          f: o.fwd,
          g: cur.g + o.road.line.len,
          h: Math.hypot(mid.x - gp.x, mid.y - gp.y),
          prev: ck,
          turn: o.turn,
        });
      }
    }
    return null;
  }

  private runEvent(e: StreetEvent, dt: number, view: Viewport): void {
    const alive = e.agents.filter((a) => this.agents.includes(a));
    switch (e.kind) {
      case 'stall': {
        const car = e.agents[0];
        if (!car || !this.agents.includes(car)) {
          e.stage = 'done';
          return;
        }
        if (e.stage === 'start' && e.t > 5) {
          e.stage = 'waiting';
          const tow = this.dispatch('tow', e, view, car.x, car.y, car.road.kind === 'motorway');
          if (tow) {
            tow.siren = false;
            tow.hazard = true;
            tow.reckless = false;
            tow.speedFactor = 1.1;
          } else e.stage = 'clearing';
          return;
        }
        if (e.stage === 'waiting') {
          const tow = alive.find((a) => a.kind === 'tow');
          if (!tow) e.stage = 'clearing';
          else if (this.onScene(tow) && Math.hypot(tow.x - car.x, tow.y - car.y) < 40) {
            e.stage = 'onscene';
            e.t = 0;
          }
          if (e.t > 40) e.stage = 'clearing';
        }
        if (e.stage === 'onscene' && e.t > 3) {
          const tow = alive.find((a) => a.kind === 'tow');
          this.drop(car);
          if (tow) {
            tow.carrying = true;
            tow.stopAt = null;
            tow.hold = 0;
          }
          e.stage = 'done';
        }
        if (e.stage === 'clearing') {
          car.stalled = false;
          car.hazard = false;
          e.stage = 'done';
        }
        return;
      }
      case 'crash': {
        if (e.stage === 'start') {
          if (e.t > 6 || !alive.length) {
            for (const a of alive) a.ramming = false;
            e.stage = 'done';
          }
          return;
        }
        if (e.stage === 'waiting' && e.t > 2.5 && !alive.some((a) => a.role === 'responder')) {
          const deck = e.agents.some((a) => a.role === 'wreck' && a.road.kind === 'motorway');
          this.dispatch('police', e, view, e.x, e.y, deck);
          this.dispatch('ambulance', e, view, e.x, e.y, deck);
          e.stage = 'onscene';
          e.t = 0;
        }
        if (e.stage === 'onscene') {
          const responders = alive.filter((a) => a.role === 'responder');
          const arrived = responders.some((a) => this.onScene(a));
          if ((arrived && e.t > 14) || e.t > 40) {
            for (const a of alive) {
              if (a.role === 'wreck') {
                a.stalled = false;
                a.hazard = false;
                a.role = 'traffic';
                a.skew = 0;
                a.speedFactor = 0.5;
              }
              if (a.role === 'responder') {
                a.siren = false;
                a.stopAt = null;
                a.reckless = false;
              }
            }
            e.stage = 'clearing';
            e.t = 0;
          }
        }
        if (e.stage === 'clearing' && e.t > 6) e.stage = 'done';
        return;
      }
      case 'fire': {
        const f = e.fire;
        if (!f) {
          e.stage = 'done';
          return;
        }
        if (e.stage === 'start') {
          f.level = Math.min(1, f.level + dt * 0.16);
          if (e.t > 2) {
            this.dispatch('fire', e, view, f.rect.cx, f.rect.cy);
            if (this.rng() < 0.5) this.dispatch('fire', e, view, f.rect.cx, f.rect.cy);
            if (this.rng() < 0.4) this.dispatch('police', e, view, f.rect.cx, f.rect.cy);
            e.stage = 'waiting';
          }
          return;
        }
        if (e.stage === 'waiting') {
          f.level = Math.min(1, f.level + dt * 0.08);
          const truck = alive.find((a) => a.kind === 'fire' && this.onScene(a));
          if (truck) {
            e.stage = 'onscene';
            e.t = 0;
            truck.hold = 99;
            e.spray = { from: { x: truck.x, y: truck.y }, to: { x: f.rect.cx, y: f.rect.cy } };
          } else if (e.t > 45 || !alive.some((a) => a.kind === 'fire')) {
            // Nobody could get there: it burns out.
            f.level -= dt * 0.1;
            if (f.level <= 0) e.stage = 'done';
          }
          return;
        }
        if (e.stage === 'onscene') {
          f.level -= dt * 0.085;
          if (f.level <= 0) {
            f.level = 0;
            e.spray = null;
            for (const a of alive) {
              a.siren = false;
              a.stopAt = null;
              a.reckless = false;
            }
            e.stage = 'clearing';
            e.t = 0;
          }
          return;
        }
        if (e.stage === 'clearing' && e.t > 8) e.stage = 'done';
        return;
      }
      case 'works': {
        if (e.t > 45 || !alive.length) {
          for (const a of alive) this.drop(a);
          e.stage = 'done';
        }
        return;
      }
      case 'chase': {
        const off = alive.find((a) => a.role === 'offender');
        if (!off || !alive.some((a) => a.kind === 'police')) {
          for (const a of alive) this.calm(a);
          e.stage = 'done';
          return;
        }
        // The police catch up: the offender pulls over, the cars stop behind it.
        if (e.stage === 'start' && e.t > 12 && off.mode === 'road' && off.road.kind !== 'ramp') {
          const room = off.path.len - off.s;
          if (room > 70) {
            const at = off.s + 40;
            off.stopAt = { road: off.road.id, fwd: off.fwd, s: at };
            off.hold = 7 + this.rng() * 3;
            off.reckless = false;
            off.hazard = true;
            off.speedFactor = 0.9;
            off.route = null;
            alive
              .filter((a) => a.kind === 'police')
              .forEach((cop, k) => {
                cop.stopAt = { road: off.road.id, fwd: off.fwd, s: at - 19 - k * 17 };
                cop.hold = off.hold + 1;
              });
            e.stage = 'onscene';
            e.t = 0;
          }
        }
        if (e.stage === 'onscene' && e.t > 4 && !off.stopAt) {
          for (const a of alive) this.calm(a);
          e.stage = 'clearing';
          e.t = 0;
        }
        if ((e.stage === 'onscene' && e.t > 40) || e.t > 90) {
          for (const a of alive) this.calm(a);
          e.stage = 'done';
        }
        if (e.stage === 'clearing' && e.t > 3) e.stage = 'done';
        return;
      }
      default: {
        // Races and ambulance runs: after a while everyone drives like everyone else.
        if (e.t > (e.kind === 'race' ? 28 : 32)) for (const a of alive) this.calm(a);
        if (!alive.length || e.t > 34) e.stage = 'done';
      }
    }
  }

  /** In the half of the view the camera is moving into (or anywhere, when it is still). */
  private inFront(x: number, y: number, view: Viewport): boolean {
    if (Math.hypot(this.vel.x, this.vel.y) < 5) return true;
    return (
      (x - view.left - view.width / 2) * this.vel.x +
        (y - view.top - view.height / 2) * this.vel.y >
      0
    );
  }

  /** Back to ordinary traffic. */
  private calm(a: Agent): void {
    a.role = 'traffic';
    a.siren = false;
    a.reckless = false;
    a.hazard = false;
    a.follow = null;
    a.stopAt = null;
    a.route = null;
    a.speedFactor = Math.min(a.speedFactor, 1.1);
  }

  private drop(a: Agent): void {
    const n = this.agents.indexOf(a);
    if (n >= 0) this.agents.splice(n, 1);
  }

  /** Stopped at its stop point. */
  private onScene(a: Agent): boolean {
    const p = a.stopAt;
    return (
      !!p &&
      a.mode === 'road' &&
      p.road === a.road.id &&
      p.fwd === a.fwd &&
      a.speed < 1 &&
      Math.abs(p.s - a.s) < 30
    );
  }

  /** Responders on scene count down, then drive off. */
  tickHolds(dt: number): void {
    for (const a of this.agents) {
      if (!this.onScene(a)) continue;
      a.hold -= dt;
      if (a.hold <= 0) {
        a.stopAt = null;
        a.siren = false;
        a.reckless = false;
        a.hazard = false;
      }
    }
  }
}
