/**
 * The assembled road graph: district streets, the boulevards between
 * districts, and the motorways with their interchanges, as one network of
 * roads and junctions that traffic drives and the painters draw.
 *
 * Built lazily and cached; pure, so a fresh `Net` gives the same ids, roads
 * and junctions, and caches can be dropped whenever they grow.
 */
import { makeLine, type Pt, slice, walk } from './geom';
import {
  type Clover,
  type cloverRamps,
  cloversIn,
  DECK,
  type DeckNode,
  deckLine,
  deckNode,
  diamondByKey,
  diamondRamps,
  diamondsOn,
  MOTORWAY_LANES,
  MOTORWAY_LIMIT,
  MOTORWAY_WIDTH,
  neighbourNode,
  nodesBetween,
  RAMP_LIMIT,
  RAMP_WIDTH,
  rampGeom,
} from './highway';
import { hash, motorwaysNear } from './land';
import {
  type BoulevardRef,
  boulevard,
  boulevardLanes,
  buildRaw,
  type CellSide,
  cellSides,
  districtsIn,
  type Face,
  type Junction,
  limitFor,
  MERGE_GAP,
  PED_WIDTH,
  pairKey,
  parseSeeds,
  type Raw,
  type RawNode,
  type Road,
  roadWidth,
  type Seed,
  seedKey,
  sharedSide,
  sortSeeds,
  vertexJunction,
} from './network';

type Member = { I: number; J: number; idx: number } | { ramps: string[] };

interface Stop {
  s: number;
  x: number;
  y: number;
  members: Member[];
}

export interface FaceGraph {
  face: Face;
  roads: Map<string, Road>;
  junctions: Map<string, Junction>;
}

const isStreet = (m: Member): m is { I: number; J: number; idx: number } => 'idx' in m;

export class Net {
  private raws = new Map<string, Raw>();
  private stopLists = new Map<string, Stop[]>();
  private graphs = new Map<string, FaceGraph>();
  private decks = new Map<string, Road>();
  private ramps = new Map<string, Road>();
  constructor(private readonly capacity = 400) {}

  private trim(): void {
    if (this.graphs.size < this.capacity) return;
    this.graphs.clear();
    this.raws.clear();
    this.stopLists.clear();
    this.decks.clear();
    this.ramps.clear();
  }

  raw(I: number, J: number): Raw {
    const k = `${I}:${J}`;
    let r = this.raws.get(k);
    if (!r) {
      r = buildRaw(I, J);
      this.raws.set(k, r);
    }
    return r;
  }

  /** Junctions along the boulevard between districts a and b, in order. */
  stops(a: Seed, b: Seed): Stop[] {
    const k = pairKey(a, b);
    const hit = this.stopLists.get(k);
    if (hit) return hit;
    const bl = boulevard(a, b);
    const out: Stop[] = [];
    if (bl) {
      const all: Array<{ s: number; m: Member }> = [];
      for (const [self, nb] of [
        [a, b],
        [b, a],
      ] as Array<[Seed, Seed]>) {
        const raw = this.raw(self[0], self[1]);
        const side = raw.bound.sides.findIndex((s) => s.nb[0] === nb[0] && s.nb[1] === nb[1]);
        raw.nodes.forEach((n, idx) => {
          if (side >= 0 && n.side === side)
            all.push({ s: n.s, m: { I: self[0], J: self[1], idx } });
        });
      }
      const ref: BoulevardRef = { pair: k, seeds: sortSeeds([a, b]) as [Seed, Seed], ...bl };
      for (const d of diamondsOn(ref)) {
        const key = d.x.key;
        all.push({ s: d.sR, m: { ramps: [`r:d:${key}:0`, `r:d:${key}:1`] } });
        all.push({ s: d.sL, m: { ramps: [`r:d:${key}:2`, `r:d:${key}:3`] } });
      }
      all.sort((x, y) => x.s - y.s);
      let group: typeof all = [];
      const flush = (): void => {
        if (!group.length) return;
        // A diamond's junction stays where its ramps meet the boulevard.
        const ramp = group.find((g) => !isStreet(g.m));
        const s = ramp ? ramp.s : group.reduce((t, g) => t + g.s, 0) / group.length;
        const p = walk(bl.line, s);
        out.push({ s, x: p.x, y: p.y, members: group.map((g) => g.m) });
        group = [];
      };
      for (const item of all) {
        const prev = group[group.length - 1];
        const clash = !isStreet(item.m) && group.some((g) => !isStreet(g.m));
        if (prev && (item.s - prev.s >= MERGE_GAP || clash)) flush();
        group.push(item);
      }
      flush();
    }
    this.stopLists.set(k, out);
    return out;
  }

  /** Everything owned by district (I, J). */
  graph(I: number, J: number): FaceGraph {
    const k = `${I}:${J}`;
    const hit = this.graphs.get(k);
    if (hit) return hit;
    this.trim();
    const g = this.build(I, J);
    this.graphs.set(k, g);
    return g;
  }

  private stopId(I: number, J: number, idx: number): string {
    const raw = this.raw(I, J);
    const node = raw.nodes[idx] as RawNode;
    if (node.side < 0) return `l:${I}:${J}:${idx}`;
    const nb = (raw.bound.sides[node.side] as { nb: Seed }).nb;
    const n = this.stops([I, J], nb).findIndex((s) =>
      s.members.some((m) => isStreet(m) && m.I === I && m.J === J && m.idx === idx),
    );
    return `s:${pairKey([I, J], nb)}:${n}`;
  }

  /** The boulevard piece between a and b that ends at the given junction. */
  private boulevardEnd(a: Seed, b: Seed, junctionId: string): string | null {
    const bl = boulevard(a, b);
    if (!bl) return null;
    const k = pairKey(a, b);
    if (bl.j0 === junctionId) return `a:${k}:0`;
    if (bl.j1 === junctionId) return `a:${k}:${this.stops(a, b).length}`;
    return null;
  }

  private build(I: number, J: number): FaceGraph {
    const self: Seed = [I, J];
    const raw = this.raw(I, J);
    const roads = new Map<string, Road>();
    const junctions = new Map<string, Junction>();
    const owns = (list: readonly Seed[]): boolean => {
      const first = sortSeeds(list)[0] as Seed;
      return first[0] === I && first[1] === J;
    };

    for (const side of cellSides(I, J)) {
      const nb = side.nb;
      const bl = owns([self, nb]) ? boulevard(self, nb) : null;
      if (bl) {
        const k = pairKey(self, nb);
        const stops = this.stops(self, nb);
        const cutsAt = [0, ...stops.map((s) => s.s), bl.line.len];
        for (let n = 0; n < cutsAt.length - 1; n += 1) {
          const id = `a:${k}:${n}`;
          roads.set(id, {
            id,
            kind: 'boulevard',
            a: n === 0 ? bl.j0 : `s:${k}:${n - 1}`,
            b: n === cutsAt.length - 2 ? bl.j1 : `s:${k}:${n}`,
            line: makeLine(slice(bl.line, cutsAt[n] as number, cutsAt[n + 1] as number)),
            lanes: bl.lanes,
            oneway: false,
            z: [0, 0],
            major: true,
            ped: false,
            width: roadWidth(bl.lanes),
            limit: limitFor(true, bl.lanes),
          });
        }
        stops.forEach((stop, n) => {
          const id = `s:${k}:${n}`;
          const list = [`a:${k}:${n}`, `a:${k}:${n + 1}`];
          let ramps = false;
          for (const m of stop.members) {
            if (!isStreet(m)) {
              list.push(...m.ramps);
              ramps = true;
              continue;
            }
            this.raw(m.I, m.J).edges.forEach((e, ei) => {
              if (e.a === m.idx || e.b === m.idx) list.push(`e:${m.I}:${m.J}:${ei}`);
            });
          }
          junctions.set(id, {
            id,
            x: stop.x,
            y: stop.y,
            roads: list,
            control: ramps ? 'signal' : 'yield',
            ring: 0,
          });
        });
      }
      const vj = vertexJunction(side.v0);
      const merged = vj.id.startsWith('x:');
      const members = merged ? parseSeeds(vj.id.slice(2).split(':')) : side.v0;
      if (!owns(members) || junctions.has(vj.id)) continue;
      const around = new Map<string, Seed>();
      if (merged) {
        const sh = sharedSide(members[0] as Seed, members[1] as Seed) as CellSide;
        for (const s of [...sh.v0, ...sh.v1]) around.set(seedKey(s), s);
      } else {
        for (const s of side.v0) around.set(seedKey(s), s);
      }
      const ring = [...around.values()];
      const list: string[] = [];
      let widest = 1;
      for (let m = 0; m < ring.length; m += 1) {
        for (let n = m + 1; n < ring.length; n += 1) {
          const id = this.boulevardEnd(ring[m] as Seed, ring[n] as Seed, vj.id);
          if (id && !list.includes(id)) {
            list.push(id);
            widest = Math.max(widest, boulevardLanes(ring[m] as Seed, ring[n] as Seed));
          }
        }
      }
      const round = hash(Math.round(vj.x), Math.round(vj.y), 580) < 0.24;
      junctions.set(vj.id, {
        id: vj.id,
        x: vj.x,
        y: vj.y,
        roads: list,
        control: round ? 'round' : 'signal',
        ring: round ? roadWidth(widest) / 2 + 16 : 0,
      });
    }

    const deg = raw.nodes.map(() => 0);
    for (const e of raw.edges) {
      if (e.ped) continue;
      deg[e.a] = (deg[e.a] as number) + 1;
      deg[e.b] = (deg[e.b] as number) + 1;
    }
    raw.edges.forEach((e, ei) => {
      const id = `e:${I}:${J}:${ei}`;
      const pts = [...e.pts];
      for (const [end, at] of [
        [e.a, 0],
        [e.b, pts.length - 1],
      ] as const) {
        const n = raw.nodes[end] as RawNode;
        if (n.side < 0) continue;
        const nb = (raw.bound.sides[n.side] as { nb: Seed }).nb;
        const stop = this.stops(self, nb).find((s) =>
          s.members.some((m) => isStreet(m) && m.I === I && m.J === J && m.idx === end),
        );
        if (stop) pts[at] = { x: stop.x, y: stop.y };
      }
      roads.set(id, {
        id,
        kind: 'street',
        a: this.stopId(I, J, e.a),
        b: this.stopId(I, J, e.b),
        line: makeLine(pts),
        lanes: e.lanes,
        oneway: false,
        z: [0, 0],
        major: false,
        ped: e.ped,
        width: e.ped ? PED_WIDTH : roadWidth(e.lanes),
        limit: limitFor(false, e.lanes),
      });
    });
    raw.nodes.forEach((n, idx) => {
      if (n.side >= 0) return;
      const id = `l:${I}:${J}:${idx}`;
      const list: string[] = [];
      raw.edges.forEach((e, ei) => {
        if (e.a === idx || e.b === idx) list.push(`e:${I}:${J}:${ei}`);
      });
      const d = deg[idx] as number;
      junctions.set(id, {
        id,
        x: n.x,
        y: n.y,
        roads: list,
        control: d <= 1 ? 'end' : d === 2 ? 'bend' : 'local',
        ring: 0,
      });
    });
    return { face: raw.face, roads, junctions };
  }

  // ── motorways ──

  /** The deck piece starting at a node. */
  private deck(start: DeckNode): Road {
    const id = `h>${start.id}`;
    const hit = this.decks.get(id);
    if (hit) return hit;
    const end = neighbourNode(start.way, start.k, start.t, 1);
    const line = deckLine(start.way, start.k, start.t, end.t);
    const z = DECK[start.way];
    const road: Road = {
      id,
      kind: 'motorway',
      a: start.id,
      b: end.id,
      line,
      lanes: MOTORWAY_LANES,
      oneway: false,
      z: [z, z],
      major: true,
      ped: false,
      width: MOTORWAY_WIDTH,
      limit: MOTORWAY_LIMIT,
    };
    this.decks.set(id, road);
    return road;
  }

  private ramp(id: string): Road | undefined {
    const hit = this.ramps.get(id);
    if (hit) return hit;
    const geom = rampGeom(id);
    if (!geom) return undefined;
    const parts = id.split(':');
    let a: string;
    let b: string;
    if (parts[1] === 'd') {
      const key = parts.slice(2, 5).join(':');
      const d = diamondByKey(key);
      if (!d) return undefined;
      const n = Number(parts[5]);
      const [s0, s1] = d.x.bl.seeds;
      const stops = this.stops(s0, s1);
      const at = stops.findIndex((s) =>
        s.members.some((m) => !isStreet(m) && m.ramps.includes(id)),
      );
      const stop = `s:${d.x.bl.pair}:${at}`;
      const node = n === 0 || n === 3 ? d.nodes[0].id : d.nodes[1].id;
      // 0 and 2 leave the deck; 1 and 3 join it.
      [a, b] = n === 0 || n === 2 ? [node, stop] : [stop, node];
    } else {
      return undefined;
    }
    const road: Road = {
      id,
      kind: 'ramp',
      a,
      b,
      line: geom.line,
      lanes: 1,
      oneway: true,
      z: geom.z,
      major: false,
      ped: false,
      width: RAMP_WIDTH,
      limit: RAMP_LIMIT,
    };
    this.ramps.set(id, road);
    return road;
  }

  road(id: string): Road | undefined {
    if (id.startsWith('h>')) {
      const start = deckNode(id.slice(2));
      return start ? this.deck(start) : undefined;
    }
    if (id.startsWith('r:')) return this.ramp(id) ?? this.cloverRoad(id);
    const [kind, ...rest] = id.split(':');
    const owner = this.ownerOf(kind as string, rest);
    return owner ? this.graph(owner[0], owner[1]).roads.get(id) : undefined;
  }

  private cloverRoad(id: string): Road | undefined {
    const hit = this.ramps.get(id);
    if (hit) return hit;
    const parts = id.split(':');
    if (parts[1] !== 'c') return undefined;
    const k = Number(parts[2]);
    const m = Number(parts[3]);
    const geom = rampGeom(id) as ReturnType<typeof cloverRamps>[number] | undefined;
    if (!geom) return undefined;
    const road: Road = {
      id,
      kind: 'ramp',
      a: `hc:${k}:${m}:${geom.from.way}:${geom.from.n}`,
      b: `hc:${k}:${m}:${geom.to.way}:${geom.to.n}`,
      line: geom.line,
      lanes: 1,
      oneway: true,
      z: geom.z,
      major: false,
      ped: false,
      width: RAMP_WIDTH,
      limit: RAMP_LIMIT,
    };
    this.ramps.set(id, road);
    return road;
  }

  junction(id: string): Junction | undefined {
    if (id.startsWith('hd:') || id.startsWith('hc:') || id.startsWith('hv:')) {
      const n = deckNode(id);
      if (!n) return undefined;
      const prev = neighbourNode(n.way, n.k, n.t, -1);
      return {
        id,
        x: n.pt.x,
        y: n.pt.y,
        roads: [`h>${prev.id}`, `h>${n.id}`, ...n.ramps],
        control: 'flow',
        ring: 0,
      };
    }
    const [kind, ...rest] = id.split(':');
    const owner = this.ownerOf(kind as string, rest);
    return owner ? this.graph(owner[0], owner[1]).junctions.get(id) : undefined;
  }

  /** The district that owns an id, or undefined for an id that names none. */
  private ownerOf(kind: string, parts: string[]): Seed | undefined {
    let seed: Seed | undefined;
    if (kind === 'e' || kind === 'l') seed = [Number(parts[0]), Number(parts[1])];
    else seed = sortSeeds(parseSeeds(kind === 'v' ? parts.slice(0, 6) : parts.slice(0, 4)))[0];
    return seed && Number.isInteger(seed[0]) && Number.isInteger(seed[1]) ? seed : undefined;
  }

  /** Districts whose cell could touch the rectangle. */
  facesIn(x0: number, y0: number, x1: number, y1: number): Seed[] {
    return districtsIn(x0, y0, x1, y1);
  }

  /** Roads, junctions and districts that could touch the rectangle (each once). */
  near(
    x0: number,
    y0: number,
    x1: number,
    y1: number,
  ): { roads: Road[]; junctions: Junction[]; faces: Face[]; clovers: Clover[] } {
    const roads: Road[] = [];
    const junctions: Junction[] = [];
    const faces: Face[] = [];
    const touches = (pts: readonly Pt[], m: number): boolean => {
      let rx0 = Number.POSITIVE_INFINITY;
      let ry0 = Number.POSITIVE_INFINITY;
      let rx1 = Number.NEGATIVE_INFINITY;
      let ry1 = Number.NEGATIVE_INFINITY;
      for (const q of pts) {
        rx0 = Math.min(rx0, q.x);
        ry0 = Math.min(ry0, q.y);
        rx1 = Math.max(rx1, q.x);
        ry1 = Math.max(ry1, q.y);
      }
      return rx1 + m >= x0 && rx0 - m <= x1 && ry1 + m >= y0 && ry0 - m <= y1;
    };
    for (const [i, j] of this.facesIn(x0, y0, x1, y1)) {
      const g = this.graph(i, j);
      faces.push(g.face);
      for (const r of g.roads.values()) if (touches(r.line.pts, r.width)) roads.push(r);
      for (const jn of g.junctions.values()) {
        if (jn.x >= x0 - 60 && jn.x <= x1 + 60 && jn.y >= y0 - 60 && jn.y <= y1 + 60)
          junctions.push(jn);
      }
    }
    const seenRamps = new Set<string>();
    for (const way of ['E', 'N'] as const) {
      const [lo, hi] = way === 'E' ? [y0, y1] : [x0, x1];
      const [t0, t1] = way === 'E' ? [x0, x1] : [y0, y1];
      for (const k of motorwaysNear(way, lo - 60, hi + 60)) {
        // Pieces from the node before t0 to the node after t1.
        let node = neighbourNode(way, k, t0 - 600, -1);
        for (let guard = 0; guard < 64 && node.t < t1 + 600; guard += 1) {
          const deck = this.deck(node);
          if (touches(deck.line.pts, MOTORWAY_WIDTH + 40)) roads.push(deck);
          node = neighbourNode(way, k, node.t, 1);
        }
        for (const n of nodesBetween(way, k, t0 - 700, t1 + 700)) {
          if (n.pt.x >= x0 - 60 && n.pt.x <= x1 + 60 && n.pt.y >= y0 - 60 && n.pt.y <= y1 + 60) {
            const jn = this.junction(n.id);
            if (jn) junctions.push(jn);
          }
          for (const rid of n.ramps) {
            if (seenRamps.has(rid)) continue;
            seenRamps.add(rid);
            const r = this.road(rid);
            if (r && touches(r.line.pts, RAMP_WIDTH)) roads.push(r);
          }
        }
      }
    }
    return { roads, junctions, faces: faces, clovers: cloversIn(x0, y0, x1, y1) };
  }
}

/** The shared network every part of the scene reads from. */
export const net = new Net();

export { diamondRamps };
