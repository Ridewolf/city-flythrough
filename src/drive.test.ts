import { describe, expect, it } from 'bun:test';

import {
  type Agent,
  agentDrawPos,
  DIMS,
  type EventKind,
  laneKey,
  MIN_GAP,
  PAINTS,
  type StreetEvent,
  Traffic,
  type VehicleKind,
  type Viewport,
} from './drive';
import { LIFT } from './geom';
import { net } from './graph';
import type { Road } from './network';

/** A repeatable random source (a constant one would try the same spot for every car). */
function seeded(seed = 7): () => number {
  let state = seed >>> 0;
  return () => {
    state = (state * 1664525 + 1013904223) >>> 0;
    return state / 2 ** 32;
  };
}

const DT = 1 / 30;

/** Places in the world worth driving through, as camera centres. */
const SPOTS = {
  roundabout: { x: 582, y: 690 },
  cloverleaf: { x: 4171, y: 3432 },
  diamond: { x: 6364, y: 3182 },
  downtown: { x: 2911, y: 4714 },
} as const;
type Spot = keyof typeof SPOTS;

/**
 * An 800×600 view centred on a place (`scale` times larger if asked), drifting `pan` px/s east
 * after `frame` frames.
 */
function viewAt(spot: Spot, pan = 0, frame = 0, scale = 1): Viewport {
  const { x, y } = SPOTS[spot];
  return {
    left: x - 400 * scale + (pan * frame) / 30,
    top: y - 300 * scale,
    width: 800 * scale,
    height: 600 * scale,
  };
}

const inside = (a: Agent, v: Viewport, pad = 0): boolean => {
  const p = agentDrawPos(a);
  return (
    p.px > v.left - pad &&
    p.px < v.left + v.width + pad &&
    p.py > v.top - pad &&
    p.py < v.top + v.height + pad
  );
};

/** Run `frames` frames of a view that does not move. */
function run(t: Traffic, spot: Spot, frames: number): Viewport {
  const v = viewAt(spot);
  for (let n = 0; n < frames; n += 1) t.step(DT, v);
  return v;
}

describe('the public constants', () => {
  it('give every vehicle kind a body, and keep the quiet paints plentiful', () => {
    const kinds: VehicleKind[] = [
      'car',
      'taxi',
      'van',
      'bus',
      'truck',
      'police',
      'ambulance',
      'fire',
      'tow',
      'racer',
      'works',
    ];
    expect(Object.keys(DIMS).sort()).toEqual([...kinds].sort());
    for (const k of kinds) {
      expect(DIMS[k].len).toBeGreaterThan(DIMS[k].wid);
      expect(DIMS[k].ht).toBeGreaterThan(0);
    }
    expect(DIMS.bus.len).toBeGreaterThan(DIMS.car.len);
    expect(new Set(PAINTS).size).toBe(PAINTS.length);
    for (const p of PAINTS) expect(p).toMatch(/^#[0-9a-f]{6}$/);
    expect(MIN_GAP).toBeGreaterThan(0);
  });

  it('keys a lane by road, direction and lane number', () => {
    const road = { id: 'r:1' } as Road;
    expect(laneKey(road, true, 2)).toBe('r:1|1|2');
    expect(laneKey(road, false, 0)).toBe('r:1|0|0');
    expect(laneKey(road, true, 0)).not.toBe(laneKey(road, false, 0));
  });

  it('draws a car at its ground point lifted by its height', () => {
    const t = new Traffic({ rng: seeded(1), events: false });
    t.step(DT, viewAt('downtown'));
    const a = t.agents[0] as Agent;
    a.z = 0;
    expect(agentDrawPos(a)).toEqual({ px: a.x, py: a.y });
    a.z = 5;
    const p = agentDrawPos(a);
    expect(p.px).toBeCloseTo(a.x + LIFT.x * 5, 9);
    expect(p.py).toBeCloseTo(a.y + LIFT.y * 5, 9);
  });
});

describe('Traffic: lanes, junctions and choices', () => {
  const t = new Traffic({ rng: seeded(2), events: false });
  const near = net.near(
    SPOTS.downtown.x - 600,
    SPOTS.downtown.y - 500,
    SPOTS.downtown.x + 600,
    SPOTS.downtown.y + 500,
  );
  const drivable = near.roads.filter((r) => !r.ped);

  it('finds a junction by id, and none for an unknown id', () => {
    const j = near.junctions[0];
    expect(j).toBeDefined();
    expect(t.junction((j as { id: string }).id)).toBe(j);
    expect(t.junction('no-such-junction')).toBeUndefined();
  });

  it('caches lane paths and trims them short of the junctions', () => {
    const r = drivable.find((x) => x.line.len > 120 && !x.oneway) as Road;
    const p = t.lanePath(r, true, 0);
    expect(t.lanePath(r, true, 0)).toBe(p);
    expect(t.lanePath(r, true, 1)).not.toBe(p);
    expect(p.len).toBeLessThan(r.line.len);
    expect(p.len).toBeGreaterThan(0);
  });

  it('keeps right: the forward lane is right of the centre line, the reverse lane too', () => {
    // A road whose end segments are long enough that the trimmed lane still starts on them.
    const r = drivable.find((x) => {
      const pts = x.line.pts;
      const first = pts[1];
      const last = pts[pts.length - 2];
      const a = pts[0];
      const z = pts[pts.length - 1];
      if (!a || !first || !last || !z) return false;
      return (
        !x.oneway &&
        x.lanes >= 1 &&
        Math.hypot(first.x - a.x, first.y - a.y) > 80 &&
        Math.hypot(last.x - z.x, last.y - z.y) > 80
      );
    }) as Road;
    expect(r).toBeDefined();
    const pts = r.line.pts;
    const cross = (a: { x: number; y: number }, b: { x: number; y: number }, p: typeof a): number =>
      (b.x - a.x) * (p.y - a.y) - (b.y - a.y) * (p.x - a.x);
    // Screen y points down, so a positive cross product is the right-hand side.
    const fwd = t.lanePath(r, true, 0).pts[0] as { x: number; y: number };
    expect(cross(pts[0] as typeof fwd, pts[1] as typeof fwd, fwd)).toBeGreaterThan(0);
    const back = t.lanePath(r, false, 0).pts[0] as { x: number; y: number };
    const n = pts.length;
    expect(cross(pts[n - 1] as typeof back, pts[n - 2] as typeof back, back)).toBeGreaterThan(0);
    // A second lane sits further out than the first.
    if (r.lanes >= 2) {
      const outer = t.lanePath(r, true, 1).pts[0] as typeof fwd;
      expect(cross(pts[0] as typeof fwd, pts[1] as typeof fwd, outer)).toBeGreaterThan(
        cross(pts[0] as typeof fwd, pts[1] as typeof fwd, fwd),
      );
    }
  });

  it('never offers a one-way road against its direction, nor a road that does not meet here', () => {
    const roads = [
      ...near.roads,
      ...net.near(4171 - 500, 3432 - 400, 4171 + 500, 3432 + 400).roads,
    ];
    let oneWays = 0;
    let checked = 0;
    for (const r of roads) {
      if (r.ped) continue;
      for (const fwd of [true, false]) {
        if (r.oneway && !fwd) continue;
        const j = t.junction(fwd ? r.b : r.a);
        for (const o of t.choices(r, fwd)) {
          checked += 1;
          if (o.road === r) {
            // The only road that may be offered back is a turn round in a dead end.
            expect(r.oneway).toBe(false);
            expect(o.fwd).toBe(!fwd);
            expect(o.turn).toBe(Math.PI);
            continue;
          }
          expect(o.road.ped).toBe(false);
          expect(o.w).toBeGreaterThan(0);
          // It starts where this road ends, in the direction it points away from here.
          expect(o.fwd ? o.road.a : o.road.b).toBe(j?.id as string);
          if (o.road.oneway) {
            oneWays += 1;
            expect(o.fwd).toBe(true);
            expect(o.road.a).toBe(j?.id as string);
          }
          expect(Math.abs(o.turn)).toBeLessThanOrEqual(2.5);
        }
      }
    }
    expect(checked).toBeGreaterThan(100);
    expect(oneWays).toBeGreaterThan(0);
  });

  it('turns a car round at a dead end, and offers nothing where there is no junction', () => {
    const roads = net.near(
      SPOTS.cloverleaf.x - 400,
      SPOTS.cloverleaf.y - 300,
      SPOTS.cloverleaf.x + 400,
      SPOTS.cloverleaf.y + 300,
    );
    const end = roads.junctions.find((j) => j.control === 'end');
    expect(end).toBeDefined();
    const id = (end as { roads: string[] }).roads[0] as string;
    const r = net.road(id) as Road;
    const fwd = r.b === (end as { id: string }).id;
    const out = t.choices(r, fwd);
    expect(out).toHaveLength(1);
    expect(out[0]?.road).toBe(r);
    expect(out[0]?.fwd).toBe(!fwd);
    // A road end with no junction behind it has no choices at all.
    const fake = { ...r, a: 'nowhere', b: 'nowhere' } as Road;
    expect(t.choices(fake, true)).toEqual([]);
  });

  it('routes along real roads from one road to another, and only that', () => {
    // Walk a few steps along the graph; the end of that walk is reachable by construction.
    const start = drivable.find((r) => r.kind === 'boulevard' && !r.oneway) as Road;
    expect(start).toBeDefined();
    const walked: Array<{ road: Road; fwd: boolean }> = [{ road: start, fwd: true }];
    for (let n = 0; n < 6; n += 1) {
      const last = walked[walked.length - 1] as { road: Road; fwd: boolean };
      const opts = t
        .choices(last.road, last.fwd)
        .filter((o) => o.road !== last.road && !walked.some((w) => w.road === o.road));
      const o = opts[0];
      if (!o) break;
      walked.push({ road: o.road, fwd: o.fwd });
    }
    expect(walked.length).toBeGreaterThan(3);
    const goal = walked[walked.length - 1] as { road: Road; fwd: boolean };
    const route = t.route({ road: start, fwd: true, lane: 0 }, { ...goal, lane: 0 }, 3200);
    expect(route).not.toBeNull();
    const steps = route as NonNullable<typeof route>;
    expect(steps.length).toBeGreaterThan(0);
    // It ends on the goal and every step is something the previous road can turn into.
    const end = steps[steps.length - 1];
    expect(end?.road).toBe(goal.road);
    expect(end?.fwd).toBe(goal.fwd);
    let prev = { road: start, fwd: true };
    for (const s of steps) {
      const ok = t.choices(prev.road, prev.fwd).some((o) => o.road === s.road && o.fwd === s.fwd);
      expect(ok).toBe(true);
      expect(s.lane).toBeGreaterThanOrEqual(0);
      expect(s.lane).toBeLessThan(s.road.lanes);
      prev = { road: s.road, fwd: s.fwd };
    }
    // A street route never strays onto a motorway or a ramp.
    for (const s of steps) expect(['motorway', 'ramp']).not.toContain(s.road.kind);
    // Already there: nothing to do. Budget spent: no route.
    expect(
      t.route({ road: start, fwd: true, lane: 0 }, { road: start, fwd: true, lane: 0 }, 99),
    ).toEqual([]);
    expect(t.route({ road: start, fwd: true, lane: 0 }, { ...goal, lane: 0 }, 0)).toBeNull();
  });

  it('will not route a street onto a motorway unless asked to', () => {
    const c = SPOTS.cloverleaf;
    const around = net.near(c.x - 500, c.y - 400, c.x + 500, c.y + 400);
    const street = around.roads.find((r) => r.kind === 'street' && !r.oneway) as Road;
    const deck = around.roads.find((r) => r.kind === 'motorway') as Road;
    expect(street).toBeDefined();
    expect(deck).toBeDefined();
    expect(
      t.route(
        { road: street, fwd: true, lane: 0 },
        { road: deck, fwd: true, lane: 0 },
        3200,
        false,
      ),
    ).toBeNull();
  });
});

describe('Traffic: signals', () => {
  const t = new Traffic({ rng: seeded(3), events: false });
  const signals = [
    ...net.near(
      SPOTS.roundabout.x - 400,
      SPOTS.roundabout.y - 300,
      SPOTS.roundabout.x + 400,
      SPOTS.roundabout.y + 300,
    ).junctions,
    ...net.near(
      SPOTS.diamond.x - 400,
      SPOTS.diamond.y - 300,
      SPOTS.diamond.x + 400,
      SPOTS.diamond.y + 300,
    ).junctions,
  ].filter((j) => j.control === 'signal');

  /** One road's light every 0.05 s over a bit more than a full cycle. */
  const timeline = (j: (typeof signals)[number], road: string): string[] => {
    const out: string[] = [];
    for (let s = 0; s < 18.2; s += 0.05) out.push(t.signal(j, road, s));
    return out;
  };

  it('has signalled junctions to test', () => {
    expect(signals.length).toBeGreaterThan(2);
  });

  it('cycles green, amber, red for every approach, in about 7.5 s, 1.6 s and 9.1 s', () => {
    for (const j of signals) {
      for (const road of j.roads) {
        const line = timeline(j, road);
        const secs = (c: string): number => line.filter((x) => x === c).length * 0.05;
        expect(secs('green')).toBeCloseTo(7.5, 0);
        expect(secs('amber')).toBeCloseTo(1.6, 0);
        expect(secs('red')).toBeCloseTo(9.1, 0);
        // Always in the order green → amber → red (and round again).
        const order = line.filter((c, n) => c !== line[(n + line.length - 1) % line.length]);
        expect(order.length).toBe(3);
        const after = (c: string): string => order[(order.indexOf(c) + 1) % 3] as string;
        expect(after('green')).toBe('amber');
        expect(after('amber')).toBe('red');
        expect(after('red')).toBe('green');
      }
    }
  });

  it('never shows green to two crossing roads at once, and holds the others on red', () => {
    for (const j of signals) {
      const roads = j.roads.filter((id) => !net.road(id)?.ped);
      const lines = roads.map((id) => timeline(j, id));
      // The approaches fall in exactly two groups (two phases) that never overlap.
      const groups = new Map<string, number[]>();
      lines.forEach((l, n) => {
        const k = l.join('');
        groups.set(k, [...(groups.get(k) ?? []), n]);
      });
      expect(groups.size).toBe(2);
      const [first, second] = [...groups.keys()].map(
        (k) => k.length && lines[groups.get(k)?.[0] ?? 0],
      );
      for (let n = 0; n < (first as string[]).length; n += 1) {
        const a = (first as string[])[n];
        const b = (second as string[])[n];
        expect(a === 'green' && b === 'green').toBe(false);
        if (a === 'green') expect(b).toBe('red');
        if (b === 'green') expect(a).toBe('red');
        if (a === 'amber') expect(b).toBe('red');
        if (b === 'amber') expect(a).toBe('red');
      }
    }
  });

  it('repeats every cycle, answers for times before zero, and reads the clock by default', () => {
    const j = signals[0] as (typeof signals)[number];
    const road = j.roads[0] as string;
    for (const s of [0.3, 4.4, 8.9, 12.2, 16.7]) {
      expect(t.signal(j, road, s)).toBe(t.signal(j, road, s + 18.2));
      expect(t.signal(j, road, s)).toBe(t.signal(j, road, s - 18.2));
    }
    const clock = new Traffic({ rng: seeded(3), events: false });
    for (let n = 0; n < 200; n += 1) clock.step(DT, viewAt('roundabout'));
    expect(clock.elapsed).toBeCloseTo(200 * DT, 6);
    expect(clock.signal(j, road)).toBe(clock.signal(j, road, clock.elapsed));
  });
});

describe('Traffic: spawning and despawning', () => {
  it('seeds the first frame about 55% inside the view and the rest in a band round it', () => {
    for (const spot of Object.keys(SPOTS) as Spot[]) {
      const t = new Traffic({ rng: seeded(11), events: false });
      const v = viewAt(spot);
      t.step(DT, v);
      expect(t.agents.length).toBe(t.target);
      const within = t.agents.filter((a) => inside(a, v)).length;
      expect(within).toBeGreaterThanOrEqual(Math.round(t.target * 0.55) - 2);
      expect(within).toBeLessThan(t.target);
      // Nobody is further out than the band the cars are born in, plus a frame of driving.
      for (const a of t.agents) expect(inside(a, v, 26 + 150 + 12)).toBe(true);
    }
  });

  it('never gives birth to a car inside the view after the first frame', () => {
    for (const spot of Object.keys(SPOTS) as Spot[]) {
      const t = new Traffic({ rng: seeded(21), events: false });
      t.step(DT, viewAt(spot));
      let born = 0;
      for (let n = 0; n < 1500; n += 1) {
        const v = viewAt(spot);
        const before = new Set(t.agents.map((a) => a.id));
        t.step(DT, v);
        for (const a of t.agents) {
          if (before.has(a.id)) continue;
          born += 1;
          expect(inside(a, v)).toBe(false);
        }
      }
      expect(born).toBeGreaterThan(5);
    }
  }, 20_000);

  it('also keeps new cars out of the view while the camera is moving', () => {
    const t = new Traffic({ rng: seeded(22), events: false });
    t.step(DT, viewAt('downtown'));
    let born = 0;
    for (let n = 1; n < 1200; n += 1) {
      const v = viewAt('downtown', 90, n);
      const before = new Set(t.agents.map((a) => a.id));
      t.step(DT, v);
      for (const a of t.agents) {
        if (before.has(a.id)) continue;
        born += 1;
        expect(inside(a, v)).toBe(false);
      }
    }
    // A camera that moves 90 px/s through 40 s of city needs plenty of new cars.
    expect(born).toBeGreaterThan(40);
  });

  it('drops cars only once they are well outside the view, and keeps the target', () => {
    const t = new Traffic({ rng: seeded(23), events: false });
    t.step(DT, viewAt('diamond'));
    let dropped = 0;
    let short = 0;
    for (let n = 0; n < 1500; n += 1) {
      const v = viewAt('diamond');
      const before = new Map(t.agents.map((a) => [a.id, a]));
      t.step(DT, v);
      const now = new Set(t.agents.map((a) => a.id));
      for (const [id, a] of before) {
        if (now.has(id)) continue;
        dropped += 1;
        // It was already out in the margin, not in the picture.
        expect(inside(a, v, 150)).toBe(false);
      }
      expect(t.agents.length).toBeLessThanOrEqual(t.target);
      if (t.agents.length < t.target - 6) short += 1;
    }
    expect(dropped).toBeGreaterThan(5);
    expect(short).toBe(0);
  });

  it('gives every car a fresh object and a distinct id', () => {
    const t = new Traffic({ rng: seeded(24), events: false });
    const seen = new Map<number, Agent>();
    for (let n = 0; n < 900; n += 1) {
      t.step(DT, viewAt('downtown'));
      for (const a of t.agents) {
        const prev = seen.get(a.id);
        if (prev) expect(prev).toBe(a);
        seen.set(a.id, a);
      }
    }
    expect(seen.size).toBeGreaterThan(t.target);
  });

  it('honours a smaller target', () => {
    const t = new Traffic({ rng: seeded(25), events: false });
    t.target = 20;
    run(t, 'roundabout', 600);
    expect(t.agents.length).toBeLessThanOrEqual(20);
    expect(t.agents.length).toBeGreaterThanOrEqual(14);
  });

  it('sheds only cars outside the view, and lowers the target', () => {
    const t = new Traffic({ rng: seeded(26), events: false });
    const v = run(t, 'downtown', 120);
    const before = [...t.agents];
    const seen = before.filter((a) => inside(a, v, 16));
    expect(seen.length).toBeGreaterThan(0);
    expect(seen.length).toBeLessThan(before.length);
    t.shed(v, 30);
    expect(t.target).toBe(30);
    // Everything in the picture stays; what goes was outside it; the pool is trimmed to the target.
    for (const a of seen) expect(t.agents).toContain(a);
    for (const a of before) if (!t.agents.includes(a)) expect(inside(a, v, 16)).toBe(false);
    expect(t.agents.length).toBeLessThan(before.length);
    expect(t.agents.length).toBeGreaterThanOrEqual(Math.min(30, before.length));
    // Asking to keep more never raises the target again; asking for almost none floors at 4.
    t.shed(v, 500);
    expect(t.target).toBe(30);
    t.shed(v, 0);
    expect(t.target).toBe(4);
    expect(t.agents.length).toBeGreaterThanOrEqual(seen.length);
    for (const a of seen) expect(t.agents).toContain(a);
    // The frames after that settle on the smaller target.
    run(t, 'downtown', 300);
    expect(t.agents.length).toBeLessThanOrEqual(Math.max(4, seen.length) + 4);
  });

  it('does not shed a car that belongs to a street event', () => {
    const t = new Traffic({ rng: seeded(27), events: true });
    const v = run(t, 'diamond', 90);
    let e: StreetEvent | null = null;
    for (let n = 0; n < 30 && !e; n += 1) {
      e = t.startEvent('ambulance', v);
      if (!e) run(t, 'diamond', 10);
    }
    expect(e).not.toBeNull();
    const amb = (e as StreetEvent).agents[0] as Agent;
    expect(inside(amb, v, 16)).toBe(false);
    t.shed(v, 4);
    expect(t.agents).toContain(amb);
  });
});

describe('Traffic: driving', () => {
  it('keeps every car finite, on a lane or a junction curve, inside its own road limit', () => {
    const t = new Traffic({ rng: seeded(31), events: false });
    const modes = new Set<string>();
    const v = viewAt('roundabout');
    for (let n = 0; n < 1800; n += 1) {
      t.step(DT, v);
      for (const a of t.agents) {
        modes.add(a.mode);
        expect(Number.isFinite(a.x) && Number.isFinite(a.y) && Number.isFinite(a.heading)).toBe(
          true,
        );
        expect(a.speed).toBeGreaterThanOrEqual(0);
        expect(a.speed).toBeLessThan(a.road.limit * 2.5);
        expect(a.s).toBeGreaterThanOrEqual(0);
        expect(a.s).toBeLessThanOrEqual(a.path.len + 40);
        if (a.mode === 'road') expect(a.junction).toBeNull();
        else expect(a.junction).not.toBeNull();
      }
    }
    // The roundabout is in the picture: cars cross junctions and go round the ring.
    expect(modes.has('road')).toBe(true);
    expect(modes.has('turn')).toBe(true);
    expect(modes.has('ring')).toBe(true);
  });

  it('does not let two cars on one lane drive through each other', () => {
    for (const spot of ['roundabout', 'diamond', 'downtown'] as Spot[]) {
      for (const seed of [41, 42]) {
        const t = new Traffic({ rng: seeded(seed), events: false });
        const v = viewAt(spot);
        let worst = Number.POSITIVE_INFINITY;
        let pairs = 0;
        for (let n = 0; n < 1500; n += 1) {
          t.step(DT, v);
          const lanes = new Map<string, Agent[]>();
          for (const a of t.agents) {
            if (a.mode !== 'road') continue;
            lanes.set(a.key, [...(lanes.get(a.key) ?? []), a]);
          }
          for (const list of lanes.values()) {
            list.sort((p, q) => p.s - q.s);
            for (let k = 1; k < list.length; k += 1) {
              const behind = list[k - 1] as Agent;
              const front = list[k] as Agent;
              // Bumper to bumper, measured on the ground (a lane's own distance runs slightly
              // short on the first metres after a curve).
              const gap =
                Math.hypot(front.x - behind.x, front.y - behind.y) - (front.len + behind.len) / 2;
              worst = Math.min(worst, gap);
              pairs += 1;
            }
          }
        }
        expect(pairs).toBeGreaterThan(500);
        // Cars brake to MIN_GAP; nothing may sit inside another.
        expect(worst).toBeGreaterThan(MIN_GAP * 0.9);
      }
    }
  }, 20_000);

  it('merges on the motorway interchange without a pile-up', () => {
    const t = new Traffic({ rng: seeded(43), events: false });
    const v = viewAt('cloverleaf');
    let worst = Number.POSITIVE_INFINITY;
    let onDeck = 0;
    for (let n = 0; n < 1800; n += 1) {
      t.step(DT, v);
      const lanes = new Map<string, Agent[]>();
      for (const a of t.agents) {
        if (a.mode !== 'road') continue;
        if (a.road.kind === 'motorway') onDeck += 1;
        lanes.set(a.key, [...(lanes.get(a.key) ?? []), a]);
      }
      for (const list of lanes.values()) {
        list.sort((p, q) => p.s - q.s);
        for (let k = 1; k < list.length; k += 1) {
          const behind = list[k - 1] as Agent;
          const front = list[k] as Agent;
          worst = Math.min(
            worst,
            Math.hypot(front.x - behind.x, front.y - behind.y) - (front.len + behind.len) / 2,
          );
        }
      }
    }
    expect(onDeck).toBeGreaterThan(500);
    // A merge may squeeze a car in; two cars never overlap by more than a body's thickness.
    expect(worst).toBeGreaterThan(-3);
  });

  it('queues at a red light and moves off on green', () => {
    // Find a signalled junction in the picture and watch its stop lines.
    const t = new Traffic({ rng: seeded(44), events: false });
    const v = viewAt('diamond');
    let stopped = 0;
    let movedOnGreen = 0;
    for (let n = 0; n < 2400; n += 1) {
      t.step(DT, v);
      for (const a of t.agents) {
        if (a.mode !== 'road' || a.reckless || !a.next) continue;
        const j = t.junction(a.fwd ? a.road.b : a.road.a);
        if (j?.control !== 'signal') continue;
        const left = a.path.len - a.s;
        const light = t.signal(j, a.road.id);
        if (light === 'red' && left < 40) {
          // On red nobody enters the junction.
          expect(a.mode).toBe('road');
          if (a.speed < 1 && left < 12) stopped += 1;
        }
        if (light === 'green' && left < 2 && a.speed > 5) movedOnGreen += 1;
      }
    }
    expect(stopped).toBeGreaterThan(20);
    expect(movedOnGreen).toBeGreaterThan(0);
  });

  it('runs on the default random source and shared network', () => {
    const t = new Traffic();
    const v = viewAt('downtown');
    for (let n = 0; n < 120; n += 1) t.step(DT, v);
    expect(t.agents.length).toBeGreaterThan(0);
    expect(t.agents.length).toBeLessThanOrEqual(t.target);
    for (const a of t.agents) expect(Number.isFinite(a.x)).toBe(true);
  });

  it('accepts a zero-length step without moving anything', () => {
    const t = new Traffic({ rng: seeded(45), events: false });
    const v = run(t, 'downtown', 30);
    const before = t.agents.map((a) => [a.id, a.s, a.mode]);
    t.step(0, v);
    expect(t.agents.map((a) => [a.id, a.s, a.mode])).toEqual(before);
  });
});

/** What happened during one event, frame by frame. */
interface Play {
  t: Traffic;
  e: StreetEvent;
  stages: StreetEvent['stage'][];
  /** Every kind of vehicle that ever belonged to the event. */
  kinds: Set<VehicleKind>;
  /** Frames from the start until the event was cleared away. */
  frames: number;
  finished: boolean;
  /** Fire level at every frame. */
  levels: number[];
  sprayed: boolean;
  sirenSeen: boolean;
  /** Cars that had stopped for the event at some frame. */
  frozen: Agent[];
  /** Agents of the event still alive (in `t.agents`) at the end. */
  alive: Agent[];
  /** Agents of the event that had been dropped from the picture by the end. */
  gone: Agent[];
}

/** How the camera behaves while an event plays: drifting `pan` px/s, `scale` times the usual view. */
interface Drive {
  pan?: number;
  scale?: number;
  max?: number;
}

/** Start `kind` at `spot` and drive until the event is cleared away (or `max` frames). */
function play(kind: EventKind, spot: Spot, seed: number, how: Drive = {}): Play | null {
  const { pan = 0, scale = 1, max = 4000 } = how;
  const t = new Traffic({ rng: seeded(seed) });
  let frame = 0;
  const tick = (): void => {
    frame += 1;
    t.step(DT, viewAt(spot, pan, frame, scale));
  };
  for (let n = 0; n < 60; n += 1) tick();
  let e: StreetEvent | null = null;
  for (let tries = 0; tries < 40 && !e; tries += 1) {
    e = t.startEvent(kind, viewAt(spot, pan, frame, scale));
    if (!e) for (let n = 0; n < 10; n += 1) tick();
  }
  if (!e) return null;
  const rec: Play = {
    t,
    e,
    stages: [e.stage],
    kinds: new Set(),
    frames: 0,
    finished: false,
    levels: [],
    sprayed: false,
    sirenSeen: false,
    frozen: [],
    alive: [],
    gone: [],
  };
  while (t.events.includes(e) && rec.frames < max) {
    tick();
    rec.frames += 1;
    if (rec.stages[rec.stages.length - 1] !== e.stage) rec.stages.push(e.stage);
    for (const a of e.agents) {
      rec.kinds.add(a.kind);
      if (a.siren) rec.sirenSeen = true;
      if (a.stalled && !rec.frozen.includes(a)) rec.frozen.push(a);
    }
    if (e.fire) rec.levels.push(e.fire.level);
    if (e.spray) rec.sprayed = true;
  }
  rec.finished = !t.events.includes(e);
  rec.alive = e.agents.filter((a) => t.agents.includes(a));
  rec.gone = e.agents.filter((a) => !t.agents.includes(a));
  return rec;
}

const PLACES: Spot[] = ['diamond', 'downtown', 'roundabout', 'cloverleaf'];

/**
 * A wide view: fast cars (police chases, races) stay inside the margin that cars are dropped
 * beyond for long enough to play the whole event out.
 */
const WIDE = 2.5;

/** The first run of `kind`, over a few places and seeds, that satisfies `want`. */
function find(
  kind: EventKind,
  want: (p: Play) => boolean,
  opts: Drive & { seeds?: number[]; spots?: Spot[] } = {},
): Play | null {
  for (const seed of opts.seeds ?? [1, 2, 3, 4]) {
    for (const spot of opts.spots ?? PLACES) {
      const p = play(kind, spot, seed, opts);
      if (p && want(p)) return p;
    }
  }
  return null;
}

const chain = (p: Play): string => p.stages.join('>');

describe('Traffic: street events', () => {
  it('has no events at all when they are switched off, and one started by hand still plays out', () => {
    const t = new Traffic({ rng: seeded(51), events: false });
    const v = viewAt('diamond');
    for (let n = 0; n < 4000; n += 1) {
      t.step(DT, v);
      expect(t.events).toHaveLength(0);
    }
    expect(t.agents.every((a) => a.role === 'traffic' && !a.siren && !a.stalled)).toBe(true);
    // An event started by hand runs to its end, and no other starts by chance.
    const e = t.startEvent('stall', v) as StreetEvent;
    expect(e).not.toBeNull();
    for (let n = 0; n < 400; n += 1) t.step(DT, v);
    expect(e.t).toBeGreaterThan(10);
    for (let n = 0; n < 4000 && t.events.length; n += 1) t.step(DT, v);
    expect(t.events).toHaveLength(0);
    expect(e.stage).toBe('done');
  }, 20_000);

  it('starts road works under a camera that stands still', () => {
    const t = new Traffic({ rng: seeded(52), events: false });
    const v = viewAt('downtown');
    for (let n = 0; n < 60; n += 1) t.step(DT, v);
    expect(t.startEvent('works', v)).not.toBeNull();
  });

  it('starts events on its own when they are on, never more than three, one of a kind', () => {
    const kindsSeen = new Set<EventKind>();
    let most = 0;
    for (const seed of [61, 62]) {
      const t = new Traffic({ rng: seeded(seed) });
      const v = viewAt('diamond');
      for (let n = 0; n < 7000; n += 1) {
        t.step(DT, v);
        most = Math.max(most, t.events.length);
        const ks = t.events.map((e) => e.kind);
        expect(new Set(ks).size).toBe(ks.length);
        for (const k of ks) kindsSeen.add(k);
      }
    }
    expect(kindsSeen.size).toBeGreaterThanOrEqual(3);
    expect(most).toBeGreaterThan(0);
    expect(most).toBeLessThanOrEqual(3);
  }, 30_000);

  it('only rolls for a race at night at 2.5 times the daytime rate', () => {
    const roll = (night: boolean): EventKind[] => {
      let source = seeded(71);
      const t = new Traffic({ rng: () => source(), events: true });
      t.night = night;
      t.step(DT, viewAt('downtown'));
      // After the first frame every roll is 0.0185 — above the day rate of a race (0.45/min = 0.0075/s)
      // and of every kind before it in the list, below the night rate (0.01875/s).
      source = () => 0.0185;
      const asked: EventKind[] = [];
      t.startEvent = (kind) => {
        asked.push(kind);
        return null;
      };
      for (let n = 0; n < 150; n += 1) t.step(DT, viewAt('downtown'));
      return asked;
    };
    expect(roll(false)).toEqual([]);
    const night = roll(true);
    // One roll a second: five seconds of frames, a race every time.
    expect(night.length).toBeGreaterThanOrEqual(4);
    expect(new Set(night)).toEqual(new Set(['race']));
  });

  it('declines an event when the view offers no place for it', () => {
    const t = new Traffic({ rng: seeded(72), events: true });
    const v = viewAt('downtown');
    // No cars yet: nothing to stall or crash.
    expect(t.startEvent('stall', v)).toBeNull();
    expect(t.startEvent('crash', v)).toBeNull();
    expect(t.events).toHaveLength(0);
    // A view far from every car: nobody there to stall or chase.
    const nowhere = { left: -2e6, top: -2e6, width: 800, height: 600 };
    run(t, 'downtown', 60);
    expect(t.startEvent('stall', nowhere)).toBeNull();
    expect(t.startEvent('chase', nowhere)).toBeNull();
  });

  it('runs a breakdown: the car stops, a tow truck comes, loads it and leaves', () => {
    const p = find('stall', (r) => chain(r) === 'start>waiting>onscene>done');
    expect(p).not.toBeNull();
    const run1 = p as Play;
    const car = run1.e.agents[0] as Agent;
    expect(run1.finished).toBe(true);
    expect(run1.kinds.has('tow')).toBe(true);
    expect(run1.frozen).toContain(car);
    // The broken car was winched on and is gone from the road; the truck now carries it.
    expect(run1.gone).toContain(car);
    const tow = run1.e.agents.find((a) => a.kind === 'tow') as Agent;
    expect(tow.carrying).toBe(true);
    expect(tow.role).toBe('responder');
    expect(tow.event).toBeNull();
    expect(tow.stopAt).toBeNull();
    // A tow truck shows no siren: it is a work vehicle with hazards.
    expect(tow.siren).toBe(false);
  });

  it('lets a breakdown clear itself if the tow truck never arrives', () => {
    const p = find('stall', (r) => chain(r) === 'start>waiting>done');
    expect(p).not.toBeNull();
    const car = (p as Play).e.agents[0] as Agent;
    // The driver got it going again.
    expect(car.stalled).toBe(false);
    expect(car.hazard).toBe(false);
    expect((p as Play).alive).toContain(car);
  });

  it('runs a crash: two cars wreck, debris, police and an ambulance come, then it clears', () => {
    const p = find('crash', (r) => chain(r) === 'start>waiting>onscene>clearing>done');
    expect(p).not.toBeNull();
    const c = p as Play;
    expect(c.finished).toBe(true);
    expect(c.kinds.has('police')).toBe(true);
    expect(c.kinds.has('ambulance')).toBe(true);
    expect(c.e.debris).toHaveLength(9);
    // The ones that crashed were stopped and marked as wrecks, then went back to traffic.
    const wrecks = c.e.agents.filter((a) => a.role !== 'responder');
    expect(wrecks.length).toBeGreaterThanOrEqual(1);
    for (const w of wrecks) {
      expect(c.frozen).toContain(w);
      expect(w.stalled).toBe(false);
      expect(w.hazard).toBe(false);
      expect(w.role).toBe('traffic');
      expect(w.skew).toBe(0);
      expect(w.event).toBeNull();
    }
    // The crash site is between where the cars met, and the responders drove off normally.
    for (const r of c.e.agents.filter((a) => a.role === 'responder')) {
      expect(r.siren).toBe(false);
      expect(r.reckless).toBe(false);
      expect(r.stopAt).toBeNull();
      expect(r.event).toBeNull();
    }
    expect(c.sirenSeen).toBe(true);
  });

  it('calls off a crash that never happens (the car ahead got away)', () => {
    const p = find('crash', (r) => chain(r) === 'start>done');
    expect(p).not.toBeNull();
    for (const a of (p as Play).e.agents) {
      expect(a.ramming).toBe(false);
      expect(a.stalled).toBe(false);
      expect(a.role).toBe('traffic');
      expect(a.event).toBeNull();
    }
  });

  it('runs a fire: it grows, engines come and spray, the level falls to nothing', () => {
    const p = find('fire', (r) => chain(r) === 'start>waiting>onscene>clearing>done' && r.sprayed);
    expect(p).not.toBeNull();
    const f = p as Play;
    const fire = f.e.fire as NonNullable<StreetEvent['fire']>;
    expect(f.kinds.has('fire')).toBe(true);
    // It starts small, climbs while nobody is there, and is put out by the spray.
    expect(f.levels[0]).toBeGreaterThan(0.05);
    const peak = Math.max(...f.levels);
    expect(peak).toBeGreaterThan(0.3);
    expect(peak).toBeLessThanOrEqual(1);
    expect(fire.level).toBe(0);
    expect(f.levels.indexOf(peak)).toBeGreaterThan(0);
    expect(f.levels.indexOf(peak)).toBeLessThan(f.levels.length - 1);
    expect(f.e.spray).toBeNull();
    // Burning goes on at the building's own spot.
    expect(f.e.x).toBe(fire.rect.cx);
    expect(f.e.y).toBe(fire.rect.cy);
    expect(fire.height).toBeGreaterThan(0);
    // The engines have put their sirens away and carry on as traffic.
    for (const a of f.e.agents) {
      expect(a.siren).toBe(false);
      expect(a.stopAt).toBeNull();
      expect(a.event).toBeNull();
    }
  });

  it('sprays from the engine to the burning building', () => {
    const t = new Traffic({ rng: seeded(81) });
    const v = viewAt('diamond');
    for (let n = 0; n < 60; n += 1) t.step(DT, v);
    const e = t.startEvent('fire', v) as StreetEvent;
    expect(e).not.toBeNull();
    let sprayed: NonNullable<StreetEvent['spray']> | null = null;
    for (let n = 0; n < 2400 && t.events.includes(e); n += 1) {
      t.step(DT, v);
      if (e.spray && !sprayed) sprayed = { from: { ...e.spray.from }, to: { ...e.spray.to } };
      if (e.spray) expect(e.stage).toBe('onscene');
    }
    expect(sprayed).not.toBeNull();
    const fire = e.fire as NonNullable<StreetEvent['fire']>;
    expect(sprayed?.to).toEqual({ x: fire.rect.cx, y: fire.rect.cy });
    expect(
      Math.hypot((sprayed?.from.x ?? 0) - fire.rect.cx, (sprayed?.from.y ?? 0) - fire.rect.cy),
    ).toBeLessThan(120);
  });

  it('lets a fire nobody can reach burn out', () => {
    // The camera far from any road a truck could use: take the engines away by hand.
    const t = new Traffic({ rng: seeded(82) });
    const v = viewAt('diamond');
    for (let n = 0; n < 60; n += 1) t.step(DT, v);
    const e = t.startEvent('fire', v) as StreetEvent;
    expect(e).not.toBeNull();
    let peak = 0;
    for (let n = 0; n < 3000 && t.events.includes(e); n += 1) {
      t.step(DT, v);
      for (const a of e.agents) if (a.kind === 'fire') t.agents.splice(t.agents.indexOf(a), 1);
      peak = Math.max(peak, e.fire?.level ?? 0);
      expect(e.spray).toBeNull();
    }
    expect(t.events.includes(e)).toBe(false);
    expect(e.stage).toBe('done');
    expect(peak).toBeGreaterThan(0.3);
    expect(e.fire?.level ?? 0).toBeLessThanOrEqual(0);
  });

  it('runs a police chase that ends with the offender pulled over and the police behind', () => {
    const p = find('chase', (r) => chain(r) === 'start>onscene>clearing>done', {
      scale: WIDE,
      seeds: [1, 2],
      spots: ['roundabout', 'downtown'],
    });
    expect(p).not.toBeNull();
    const c = p as Play;
    expect(c.kinds.has('police')).toBe(true);
    expect(c.sirenSeen).toBe(true);
    // Whoever is still on the road is ordinary traffic again.
    expect(c.alive.length).toBeGreaterThan(0);
    for (const a of c.alive) {
      expect(a.role).toBe('traffic');
      expect(a.siren).toBe(false);
      expect(a.reckless).toBe(false);
      expect(a.follow).toBeNull();
      expect(a.stopAt).toBeNull();
      expect(a.event).toBeNull();
    }
  });

  it('stops the offender at the roadside with the police behind it when the chase catches up', () => {
    let seen = false;
    for (const seed of [1, 2]) {
      for (const spot of ['roundabout', 'downtown'] as Spot[]) {
        const t = new Traffic({ rng: seeded(seed) });
        let frame = 0;
        const tick = (): void => {
          frame += 1;
          t.step(DT, viewAt(spot, 0, frame, WIDE));
        };
        for (let n = 0; n < 60; n += 1) tick();
        let e: StreetEvent | null = null;
        for (let k = 0; k < 40 && !e; k += 1) {
          e = t.startEvent('chase', viewAt(spot, 0, frame, WIDE));
          if (!e) for (let n = 0; n < 10; n += 1) tick();
        }
        if (!e) continue;
        const off = e.agents.find((a) => a.role === 'offender') as Agent;
        expect(off.reckless).toBe(true);
        expect(off.speedFactor).toBeGreaterThan(1.4);
        const cops = e.agents.filter((a) => a.kind === 'police');
        expect(cops.length).toBeGreaterThanOrEqual(1);
        for (const c of cops) {
          expect(c.follow).toBe(off);
          expect(c.siren).toBe(true);
          expect(c.role).toBe('responder');
        }
        for (let n = 0; n < 3000 && t.events.includes(e) && e.stage !== 'onscene'; n += 1) tick();
        if (e.stage !== 'onscene') continue;
        seen = true;
        expect(off.stopAt).not.toBeNull();
        expect(off.reckless).toBe(false);
        expect(off.hazard).toBe(true);
        expect(off.hold).toBeGreaterThanOrEqual(7);
        for (const c of cops) {
          expect(c.stopAt?.road).toBe(off.stopAt?.road);
          expect(c.stopAt?.fwd).toBe(off.stopAt?.fwd);
          expect(c.stopAt?.s as number).toBeLessThan(off.stopAt?.s as number);
        }
        break;
      }
      if (seen) break;
    }
    expect(seen).toBe(true);
  });

  it('ends a chase that outruns the view, and calms whoever is left', () => {
    const p = find('chase', (r) => chain(r) === 'start>done', {
      seeds: [1, 2],
      spots: ['diamond'],
    });
    expect(p).not.toBeNull();
    const c = p as Play;
    // The offender (fast, reckless) left the picture; the police that stayed are ordinary traffic.
    expect(c.gone.length).toBeGreaterThan(0);
    for (const a of c.gone) expect(c.t.agents).not.toContain(a);
    for (const a of c.alive) {
      expect(a.role).toBe('traffic');
      expect(a.siren).toBe(false);
      expect(a.follow).toBeNull();
    }
  });

  it('runs a street race of racers that are later ordinary traffic', () => {
    const p = find('race', (r) => r.frames > 30 * 30 && r.alive.length > 0, {
      scale: WIDE,
      seeds: [1, 2],
      spots: ['roundabout', 'diamond'],
    });
    expect(p).not.toBeNull();
    const r = p as Play;
    expect([...r.kinds]).toEqual(['racer']);
    expect(r.e.agents.length).toBeGreaterThanOrEqual(2);
    expect(r.stages).toEqual(['start', 'done']);
    // 34 seconds, then the event is struck off.
    expect(r.frames).toBeGreaterThan(33 * 30);
    expect(r.frames).toBeLessThan(35 * 30);
    for (const a of r.alive) {
      expect(a.reckless).toBe(false);
      expect(a.role).toBe('traffic');
      expect(a.speedFactor).toBeLessThanOrEqual(1.1);
      expect(a.event).toBeNull();
    }
  });

  it('runs an ambulance with its siren on until it is called off', () => {
    // Long runs part ways between platforms (Math.sin and friends differ in the last bit
    // between macOS on arm64 and Linux on x64), so these seeds and places are ones that
    // play out the same on both.
    const p = find('ambulance', (r) => r.frames > 30 * 30 && r.alive.length > 0, {
      scale: WIDE,
      seeds: [1, 3, 8],
      spots: ['downtown', 'diamond'],
    });
    expect(p).not.toBeNull();
    const a = p as Play;
    expect(a.stages).toEqual(['start', 'done']);
    expect(a.sirenSeen).toBe(true);
    expect([...a.kinds]).toEqual(['ambulance']);
    expect(a.frames).toBeLessThanOrEqual(35 * 30);
    const amb = a.alive[0] as Agent;
    expect(amb.kind).toBe('ambulance');
    expect(amb.siren).toBe(false);
    expect(amb.role).toBe('traffic');
  });

  it('drops an ambulance that has driven out of range, and ends its run', () => {
    const p = find('ambulance', (r) => r.alive.length === 0, { seeds: [1], spots: ['cloverleaf'] });
    expect(p).not.toBeNull();
    const a = p as Play;
    expect(a.stages).toEqual(['start', 'done']);
    expect(a.frames).toBeLessThan(30 * 30);
    expect(a.t.agents).not.toContain(a.e.agents[0] as Agent);
  });

  it('puts road works in the kerb lane with a taper of cones, and takes them away after 45 s', () => {
    // Works go where the camera is heading, so the camera has to move.
    const p = find('works', (r) => r.finished, { pan: 15, seeds: [1] });
    expect(p).not.toBeNull();
    const w = p as Play;
    const block = w.e.agents[0] as Agent;
    expect(block.kind).toBe('works');
    expect(block.role).toBe('block');
    expect(block.lane).toBe(block.road.lanes - 1);
    expect(w.e.cones).toHaveLength(14);
    // The cones start across the lane and run alongside it, near the works.
    for (const c of w.e.cones) expect(Math.hypot(c.x - w.e.x, c.y - w.e.y)).toBeLessThan(100);
    expect(w.frames).toBeGreaterThan(44 * 30);
    expect(w.frames).toBeLessThan(47 * 30);
    // They are packed away when it is over.
    expect(w.gone).toContain(block);
  });

  it('holds a lane closed: the works never move and nobody drives through them', () => {
    const t = new Traffic({ rng: seeded(91) });
    let frame = 0;
    const tick = (): void => {
      frame += 1;
      t.step(DT, viewAt('downtown', 15, frame));
    };
    for (let n = 0; n < 60; n += 1) tick();
    let e: StreetEvent | null = null;
    for (let k = 0; k < 60 && !e; k += 1) {
      e = t.startEvent('works', viewAt('downtown', 15, frame));
      if (!e) for (let n = 0; n < 10; n += 1) tick();
    }
    expect(e).not.toBeNull();
    const block = (e as StreetEvent).agents[0] as Agent;
    const at = { x: block.x, y: block.y, s: block.s };
    let nearest = Number.POSITIVE_INFINITY;
    for (let n = 0; n < 1000 && t.events.includes(e as StreetEvent); n += 1) {
      tick();
      expect(block.speed).toBe(0);
      expect(block.s).toBe(at.s);
      expect(block.x).toBe(at.x);
      expect(block.y).toBe(at.y);
      for (const a of t.agents) {
        if (a === block || a.mode !== 'road' || a.key !== block.key) continue;
        // Anything in the closed lane stops short of the works; it never drives onto them.
        if (a.s < block.s) nearest = Math.min(nearest, block.s - a.s);
        expect(a.s > block.s - block.len / 2 && a.s < block.s + block.len / 2).toBe(false);
      }
    }
    // Cars did come up behind the works, and changed lanes in good time rather than queueing at them.
    expect(Number.isFinite(nearest)).toBe(true);
    expect(nearest).toBeGreaterThan(block.len / 2);
  });

  it('clears every kind of event, and leaves no car pointing at a finished event', () => {
    const runs: Array<[EventKind, Spot, number]> = [
      ['stall', 'downtown', 1],
      ['crash', 'diamond', 3],
      ['fire', 'diamond', 1],
      ['chase', 'diamond', 1],
      ['race', 'cloverleaf', 2],
      ['ambulance', 'cloverleaf', 1],
    ];
    for (const [kind, spot, seed] of runs) {
      const p = play(kind, spot, seed, { max: 6000, scale: kind === 'race' ? WIDE : 1 });
      expect(p).not.toBeNull();
      const r = p as Play;
      expect(r.finished).toBe(true);
      expect(r.e.stage).toBe('done');
      expect(r.t.events).not.toContain(r.e);
      // No one points at the finished event any more; those still driving are off call.
      for (const a of r.e.agents) expect(a.event).toBeNull();
      for (const a of r.alive) {
        expect(a.stalled).toBe(false);
        expect(a.siren).toBe(false);
        expect(a.ramming).toBe(false);
      }
      // Whoever was taken off the road is no longer in the traffic.
      for (const a of r.gone) expect(r.t.agents).not.toContain(a);
    }
  });

  it('brings every responder from outside the view, never out of thin air', () => {
    for (const kind of ['crash', 'fire', 'ambulance', 'chase', 'race'] as EventKind[]) {
      const t = new Traffic({ rng: seeded(95) });
      const v = viewAt('diamond');
      for (let n = 0; n < 60; n += 1) t.step(DT, v);
      let e: StreetEvent | null = null;
      for (let k = 0; k < 40 && !e; k += 1) {
        e = t.startEvent(kind, v);
        if (!e) run(t, 'diamond', 10);
      }
      if (!e) continue;
      const wrecksOrDrivers = new Set(e.agents.filter((a) => a.role === 'traffic'));
      const seen = new Set<Agent>();
      for (let n = 0; n < 900 && t.events.includes(e); n += 1) {
        const before = new Set(e.agents);
        t.step(DT, v);
        for (const a of e.agents) {
          if (before.has(a) || wrecksOrDrivers.has(a) || seen.has(a)) continue;
          seen.add(a);
          // The frame it joined, it was somewhere the camera cannot see it.
          expect(inside(a, v)).toBe(false);
        }
      }
    }
  });
});

describe('Traffic: holds', () => {
  it('counts down the hold of a car stopped at its stop point, then releases it', () => {
    const t = new Traffic({ rng: seeded(101), events: false });
    const v = run(t, 'downtown', 30);
    const a = t.agents.find((c) => c.mode === 'road') as Agent;
    a.speed = 0;
    a.stopAt = { road: a.road.id, fwd: a.fwd, s: a.s };
    a.siren = true;
    a.reckless = true;
    a.hazard = true;
    a.hold = 1;
    t.tickHolds(0.6);
    expect(a.hold).toBeCloseTo(0.4, 9);
    expect(a.stopAt).not.toBeNull();
    expect(a.siren).toBe(true);
    t.tickHolds(0.6);
    expect(a.stopAt).toBeNull();
    expect(a.siren).toBe(false);
    expect(a.reckless).toBe(false);
    expect(a.hazard).toBe(false);
    expect(v.width).toBe(800);
  });

  it('does not count down for a car that is still driving, or not yet at its spot', () => {
    const t = new Traffic({ rng: seeded(102), events: false });
    run(t, 'downtown', 30);
    const a = t.agents.find((c) => c.mode === 'road') as Agent;
    a.stopAt = { road: a.road.id, fwd: a.fwd, s: a.s };
    a.hold = 2;
    a.speed = 20;
    t.tickHolds(1);
    expect(a.hold).toBe(2);
    a.speed = 0;
    a.stopAt = { road: a.road.id, fwd: a.fwd, s: a.s + 200 };
    t.tickHolds(1);
    expect(a.hold).toBe(2);
    a.stopAt = { road: a.road.id, fwd: !a.fwd, s: a.s };
    t.tickHolds(1);
    expect(a.hold).toBe(2);
  });
});
