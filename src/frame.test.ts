import { afterEach, describe, expect, it } from 'bun:test';

import type { Cloud } from './clouds';
import {
  type Agent,
  DIMS,
  type StreetEvent,
  Traffic,
  type VehicleKind,
  type Viewport,
} from './drive';
import {
  carLayer,
  drawCarLights,
  drawCarShadows,
  drawCars,
  drawClouds,
  drawEventAir,
  drawEventGround,
  drawSignals,
  SignalHeads,
  Sprites,
} from './frame';
import { LIFT } from './geom';
import { DAY, type Look, NIGHT } from './look';
import type { CanvasFactory, Ctx2D } from './tiles';

// ── test doubles ───────────────────────────────────────────────────────────

interface Op {
  kind: 'call' | 'set';
  name: string;
  args: unknown[];
}

interface Rec {
  ctx: Ctx2D;
  ops: Op[];
  calls: (name: string) => unknown[][];
  /** Every value assigned to a property, in order. */
  sets: (name: string) => unknown[];
}

function recorder(): Rec {
  const ops: Op[] = [];
  const gradient = { addColorStop: (): void => {} };
  const ctx = new Proxy({} as Record<string, unknown>, {
    get: (_t, name: string) => {
      return (...args: unknown[]) => {
        ops.push({ kind: 'call', name, args });
        if (name.startsWith('create')) return gradient;
        return undefined;
      };
    },
    set: (_t, name: string, value: unknown) => {
      ops.push({ kind: 'set', name, args: [value] });
      return true;
    },
  }) as unknown as Ctx2D;
  return {
    ctx,
    ops,
    calls: (name) => ops.filter((o) => o.kind === 'call' && o.name === name).map((o) => o.args),
    sets: (name) => ops.filter((o) => o.kind === 'set' && o.name === name).map((o) => o.args[0]),
  };
}

class FakeCanvas {
  static made = 0;
  readonly rec = recorder();
  constructor(
    readonly width: number,
    readonly height: number,
  ) {
    FakeCanvas.made += 1;
  }
  getContext(): Ctx2D {
    return this.rec.ctx;
  }
}

const factory: CanvasFactory = (w, h) => new FakeCanvas(w, h) as unknown as HTMLCanvasElement;

afterEach(() => {
  FakeCanvas.made = 0;
});

function seeded(seed = 7): () => number {
  let state = seed >>> 0;
  return () => {
    state = (state * 1664525 + 1013904223) >>> 0;
    return state / 2 ** 32;
  };
}

const view = (cx: number, cy: number): Viewport => ({
  left: cx - 400,
  top: cy - 300,
  width: 800,
  height: 600,
});
const ROUNDABOUT = view(582, 690);
const CLOVERLEAF = view(4171, 3432);

const scenes = new Map<string, Traffic>();
/** A traffic that has run for ten seconds round the view (cached: tests only read it). */
function scene(v: Viewport): Traffic {
  const key = `${v.left},${v.top}`;
  let t = scenes.get(key);
  if (!t) {
    t = new Traffic({ rng: seeded() });
    for (let i = 0; i < 300; i += 1) t.step(1 / 30, v);
    scenes.set(key, t);
  }
  return t;
}

/** A real agent turned into another kind of vehicle, standing at the origin. */
function as(kind: VehicleKind, patch: Partial<Agent> = {}): Agent {
  const base = scene(ROUNDABOUT).agents[0] as Agent;
  return {
    ...base,
    id: 0,
    kind,
    ...DIMS[kind],
    x: 100,
    y: 100,
    z: 0,
    heading: 0,
    role: 'traffic',
    siren: false,
    hazard: false,
    braking: false,
    stalled: false,
    carrying: false,
    ...patch,
  };
}

const KINDS: VehicleKind[] = [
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

// ── sprites ────────────────────────────────────────────────────────────────

describe('Sprites', () => {
  it('paints one glow canvas per colour and hands the same one back', () => {
    const s = new Sprites(factory);
    const red = s.glow('255,0,0');
    expect(red).not.toBeNull();
    expect(s.glow('255,0,0')).toBe(red);
    expect(s.glow('0,255,0')).not.toBe(red);
    expect(FakeCanvas.made).toBe(2);
    expect([red?.width, red?.height]).toEqual([64, 64]);
  });

  it('paints the headlight beam once', () => {
    const s = new Sprites(factory);
    const beam = s.headlights();
    expect([beam?.width, beam?.height]).toEqual([96, 64]);
    expect(s.headlights()).toBe(beam);
    expect(FakeCanvas.made).toBe(1);
  });

  it('caches a cloud sprite per shape, colour and softness', () => {
    const s = new Sprites(factory);
    const a = s.cloud(0, '255,255,255', 1);
    expect(s.cloud(0, '255,255,255', 1)).toBe(a);
    expect(s.cloud(1, '255,255,255', 1)).not.toBe(a);
    expect(s.cloud(0, '40,48,70', 1)).not.toBe(a);
    expect(s.cloud(0, '255,255,255', 0.5)).not.toBe(a);
    expect(FakeCanvas.made).toBe(4);
  });

  it('wraps a shape index past the table', () => {
    const s = new Sprites(factory);
    expect(s.cloud(1000, '1,2,3', 1)).not.toBeNull();
  });

  it('returns null for everything without a canvas factory', () => {
    const s = new Sprites(null);
    expect(s.glow('1,2,3')).toBeNull();
    expect(s.headlights()).toBeNull();
    expect(s.cloud(0, '1,2,3', 1)).toBeNull();
  });

  it('returns null when a canvas has no 2D context', () => {
    const s = new Sprites(() => ({ getContext: () => null }) as unknown as HTMLCanvasElement);
    expect(s.glow('1,2,3')).toBeNull();
    expect(s.headlights()).toBeNull();
    expect(s.cloud(0, '1,2,3', 1)).toBeNull();
  });
});

// ── cars ───────────────────────────────────────────────────────────────────

describe('carLayer', () => {
  it('puts cars on ordinary roads at grade', () => {
    const t = scene(ROUNDABOUT);
    expect(t.agents.length).toBeGreaterThan(10);
    for (const a of t.agents) expect(carLayer(a)).toBe(0);
  });

  it('puts cars on viaducts and ramps in layers 1 and 2', () => {
    const t = scene(CLOVERLEAF);
    const seen = new Set<number>();
    for (const a of t.agents) {
      const l = carLayer(a);
      seen.add(l);
      if (a.mode === 'road')
        expect(l).toBe(a.road.kind === 'motorway' || a.road.kind === 'ramp' ? l : 0);
    }
    expect(seen.has(0)).toBe(true);
    expect(seen.has(1)).toBe(true);
    expect(seen.has(2)).toBe(true);
  });

  it('sorts a car in a junction by height: grade, low deck, high deck', () => {
    expect(carLayer(as('car', { mode: 'turn', z: 0 }))).toBe(0);
    expect(carLayer(as('car', { mode: 'turn', z: 0.99 }))).toBe(0);
    expect(carLayer(as('car', { mode: 'turn', z: 1 }))).toBe(1);
    expect(carLayer(as('car', { mode: 'turn', z: 23.9 }))).toBe(1);
    expect(carLayer(as('car', { mode: 'turn', z: 24 }))).toBe(2);
    expect(carLayer(as('car', { mode: 'ring', z: 30 }))).toBe(2);
  });
});

describe('drawCars', () => {
  it('draws every kind of vehicle, by day and by night', () => {
    for (const look of [DAY, NIGHT]) {
      for (const kind of KINDS) {
        const r = recorder();
        drawCars(r.ctx, look, [as(kind)], 0);
        expect(r.calls('fillRect').length + r.calls('stroke').length).toBeGreaterThan(3);
        expect(r.calls('save')).toHaveLength(1);
        expect(r.calls('restore')).toHaveLength(1);
      }
    }
  });

  it('places the car at its lifted position and turns it to its heading', () => {
    const r = recorder();
    drawCars(r.ctx, DAY, [as('car', { x: 50, y: 70, z: 10, heading: 1.2 })], 0);
    expect(r.calls('translate')[0]).toEqual([50 + LIFT.x * 10, 70 + LIFT.y * 10]);
    expect(r.calls('rotate')[0]).toEqual([1.2]);
  });

  it('draws the cars further up the screen first', () => {
    const r = recorder();
    drawCars(r.ctx, DAY, [as('car', { y: 200 }), as('car', { y: 100 }), as('car', { y: 150 })], 0);
    expect(r.calls('translate').map((a) => a[1])).toEqual([100, 150, 200]);
  });

  it('does not reorder the caller’s array', () => {
    const cars = [as('car', { y: 200 }), as('car', { y: 100 })];
    drawCars(recorder().ctx, DAY, cars, 0);
    expect(cars.map((c) => c.y)).toEqual([200, 100]);
  });

  it('paints a car in its own colour by day and darker at night', () => {
    const day = recorder();
    const night = recorder();
    drawCars(day.ctx, DAY, [as('car', { color: '#ff8000' })], 0);
    drawCars(night.ctx, NIGHT, [as('car', { color: '#ff8000' })], 0);
    expect(day.sets('fillStyle')).toContain('#ff8000');
    expect(night.sets('fillStyle')).not.toContain('#ff8000');
    expect(night.sets('fillStyle')).toContain('#0b0e14'); // night glass
    expect(day.sets('fillStyle')).toContain('#2c3a4c'); // day glass
  });

  it('gives each kind its tell-tale marks', () => {
    const fills = (kind: VehicleKind, look: Look = DAY, patch: Partial<Agent> = {}): unknown[] => {
      const r = recorder();
      drawCars(r.ctx, look, [as(kind, patch)], 0);
      return r.sets('fillStyle');
    };
    expect(fills('taxi')).toContain('#ffffff'); // roof sign
    expect(fills('taxi', NIGHT)).toContain('#ffe6a0');
    expect(fills('car')).not.toContain('#ffffff');
    expect(fills('police')).toContain('#1e2633'); // dark bonnet and boot
    expect(fills('police', NIGHT)).toContain('#14161b');
    expect(fills('racer')).toContain('#ffffff'); // stripe
    expect(fills('ambulance')).toContain('#d4232b'); // red band
    expect(fills('truck')).toContain('#eef0f3'); // trailer roof
    expect(fills('truck', NIGHT)).toContain('#3a3d44');
    expect(fills('works')).toContain('#9a958c'); // dug-up asphalt
    expect(fills('works', NIGHT)).toContain('#121418');
    expect(fills('tow')).toContain('#6c727b'); // flatbed
    expect(fills('tow', NIGHT)).toContain('#2c2f35');
  });

  it('draws a ladder on the fire engine and stripes on the road works', () => {
    const fire = recorder();
    drawCars(fire.ctx, DAY, [as('fire')], 0);
    expect(fire.calls('stroke')).toHaveLength(1);
    expect(fire.sets('strokeStyle')).toContain('#d9dce1');
    const night = recorder();
    drawCars(night.ctx, NIGHT, [as('fire')], 0);
    expect(night.sets('strokeStyle')).toContain('#8b9099');

    const works = recorder();
    drawCars(works.ctx, DAY, [as('works')], 0);
    expect(works.sets('strokeStyle')).toEqual(expect.arrayContaining(['#f97316', '#ffffff']));
    expect(works.calls('stroke').length).toBeGreaterThan(10);
    const nightWorks = recorder();
    drawCars(nightWorks.ctx, NIGHT, [as('works')], 0);
    expect(nightWorks.sets('strokeStyle')).toEqual(expect.arrayContaining(['#c45b17', '#8d8f94']));
  });

  it('shows the car on a tow truck only while it is carrying one', () => {
    const empty = recorder();
    const loaded = recorder();
    drawCars(empty.ctx, DAY, [as('tow')], 0);
    drawCars(loaded.ctx, DAY, [as('tow', { carrying: true })], 0);
    expect(loaded.calls('fillRect').length).toBeGreaterThan(empty.calls('fillRect').length);
    expect(loaded.sets('fillStyle')).toContain('#9aa1ab');
    expect(empty.sets('fillStyle')).not.toContain('#9aa1ab');
    const night = recorder();
    drawCars(night.ctx, NIGHT, [as('tow', { carrying: true })], 0);
    expect(night.sets('fillStyle')).toContain('#3a3d44');
  });

  it('flashes the siren bar red then blue, and never both lit', () => {
    const at = (t: number): unknown[] => {
      const r = recorder();
      drawCars(r.ctx, DAY, [as('police', { siren: true, id: 0 })], t);
      return r.sets('fillStyle');
    };
    // floor(t*6 + id) % 2: 0 at t=0 (red lit), 1 at t=1/6 (blue lit).
    const first = at(0);
    expect(first).toContain('#ff4040');
    expect(first).not.toContain('#4aa3ff');
    const second = at(1 / 6 + 0.001);
    expect(second).toContain('#4aa3ff');
    expect(second).not.toContain('#ff4040');
  });

  it('keeps the bar dark on an emergency vehicle whose siren is off', () => {
    for (const kind of ['police', 'ambulance', 'fire'] as const) {
      const r = recorder();
      drawCars(r.ctx, DAY, [as(kind, { siren: false })], 0);
      expect(r.sets('fillStyle')).toEqual(expect.arrayContaining(['#c43a3a', '#3260c4']));
      expect(r.sets('fillStyle')).not.toContain('#ff4040');
    }
    const plain = recorder();
    drawCars(plain.ctx, DAY, [as('car')], 0);
    expect(plain.sets('fillStyle')).not.toContain('#c43a3a');
    const night = recorder();
    drawCars(night.ctx, NIGHT, [as('police')], 0);
    expect(night.sets('fillStyle')).toEqual(expect.arrayContaining(['#5a1d22', '#1b2d55']));
  });

  it('draws tail lights for braking and hazard, and by night; not otherwise by day', () => {
    const tails = (look: Look, patch: Partial<Agent>): { red: boolean; dull: boolean } => {
      const r = recorder();
      drawCars(r.ctx, look, [as('car', patch)], 0);
      const fills = r.sets('fillStyle');
      return { red: fills.includes('#ff2a2a'), dull: fills.includes('#c0262a') };
    };
    expect(tails(DAY, {})).toEqual({ red: false, dull: false });
    expect(tails(DAY, { braking: true })).toEqual({ red: true, dull: false });
    expect(tails(DAY, { hazard: true })).toEqual({ red: false, dull: true });
    expect(tails(NIGHT, {})).toEqual({ red: false, dull: true });
    expect(tails(NIGHT, { braking: true })).toEqual({ red: true, dull: false });
  });

  it('gives road works no tail lights', () => {
    const r = recorder();
    drawCars(r.ctx, NIGHT, [as('works', { braking: true, hazard: true })], 0);
    expect(r.sets('fillStyle')).not.toContain('#ff2a2a');
    expect(r.sets('fillStyle')).not.toContain('#c0262a');
  });

  it('draws a whole busy scene, viaducts included, without trouble', () => {
    const t = scene(CLOVERLEAF);
    const r = recorder();
    drawCars(r.ctx, DAY, t.agents, t.elapsed);
    expect(r.calls('save')).toHaveLength(t.agents.length);
    expect(r.calls('restore')).toHaveLength(t.agents.length);
  });
});

describe('drawCarShadows', () => {
  it('casts a shadow from every car except road works, by day', () => {
    const cars = [as('car'), as('bus'), as('works')];
    const r = recorder();
    drawCarShadows(r.ctx, DAY, cars);
    expect(r.calls('fillRect')).toHaveLength(2);
    expect(r.sets('fillStyle')).toEqual([DAY.shadow?.color]);
    expect(r.calls('rotate')).toHaveLength(2);
  });

  it('offsets the shadow away from the light, further for taller vehicles', () => {
    const car = recorder();
    const bus = recorder();
    drawCarShadows(car.ctx, DAY, [as('car', { x: 0, y: 0 })]);
    drawCarShadows(bus.ctx, DAY, [as('bus', { x: 0, y: 0 })]);
    const [cx, cy] = car.calls('translate')[0] as number[];
    const [bx, by] = bus.calls('translate')[0] as number[];
    expect(cx).toBeCloseTo(0.55 * 4 * 0.55);
    expect(cy).toBeCloseTo(0.32 * 4 * 0.55);
    expect(bx as number).toBeGreaterThan(cx as number);
    expect(by as number).toBeGreaterThan(cy as number);
  });

  it('draws nothing at night', () => {
    const r = recorder();
    drawCarShadows(r.ctx, NIGHT, [as('car')]);
    expect(r.ops).toHaveLength(0);
  });
});

describe('drawCarLights', () => {
  it('at night, throws a beam ahead of every car that is running', () => {
    const sprites = new Sprites(factory);
    const cars = [as('car', { x: 10, y: 10 }), as('car', { x: 40, y: 40 })];
    const r = recorder();
    drawCarLights(r.ctx, NIGHT, sprites, cars, 0);
    const beam = sprites.headlights();
    const beams = r.calls('drawImage').filter((a) => a[0] === beam);
    expect(beams).toHaveLength(2);
    // 26 px long, a third of its length up from the axis.
    expect(beams[0]).toEqual([beam, 0, -26 * 0.33, 26, 26 * 0.66]);
    // Moved to the nose of the car and turned to its heading.
    expect(r.calls('translate')[0]).toEqual([10 + 11 / 2 - 0.5, 10]);
  });

  it('makes a racer’s beam longer', () => {
    const sprites = new Sprites(factory);
    const r = recorder();
    drawCarLights(r.ctx, NIGHT, sprites, [as('racer')], 0);
    const beam = r.calls('drawImage').find((a) => a[0] === sprites.headlights());
    expect(beam?.[3]).toBe(34);
  });

  it('gives no beam or tail glow to wrecks, stalled cars and road works', () => {
    const sprites = new Sprites(factory);
    const r = recorder();
    drawCarLights(
      r.ctx,
      NIGHT,
      sprites,
      [as('car', { role: 'wreck' }), as('car', { stalled: true }), as('works')],
      0,
    );
    expect(r.calls('drawImage')).toHaveLength(0);
  });

  it('draws no beams by day, and nothing at all for a plain car', () => {
    const sprites = new Sprites(factory);
    const r = recorder();
    drawCarLights(r.ctx, DAY, sprites, [as('car')], 0);
    expect(r.calls('drawImage')).toHaveLength(0);
    expect(FakeCanvas.made).toBe(0);
  });

  it('glows red behind a braking car, even by day, brighter and bigger at night', () => {
    const sprites = new Sprites(factory);
    const day = recorder();
    drawCarLights(day.ctx, DAY, sprites, [as('car', { braking: true })], 0);
    expect(day.calls('drawImage')).toHaveLength(1);
    expect(day.calls('drawImage')[0]?.[3]).toBe(9);
    expect(day.sets('globalAlpha')).toContain(0.35);

    const night = recorder();
    drawCarLights(night.ctx, NIGHT, sprites, [as('car', { braking: true })], 0);
    const glows = night.calls('drawImage').filter((a) => a[0] === sprites.glow('255,40,40'));
    expect(glows[0]?.[3]).toBe(18);
    expect(night.sets('globalAlpha')).toContain(0.75);

    const dim = recorder();
    drawCarLights(dim.ctx, NIGHT, sprites, [as('car')], 0);
    const small = dim.calls('drawImage').filter((a) => a[0] === sprites.glow('255,40,40'));
    expect(small[0]?.[3]).toBe(10);
  });

  it('flashes the siren glow red, then blue, at the light bar', () => {
    const sprites = new Sprites(factory);
    const siren = as('police', { siren: true, id: 0 });
    const drawn = (t: number): unknown => {
      const r = recorder();
      drawCarLights(r.ctx, DAY, sprites, [siren], t);
      return r.calls('drawImage')[0]?.[0];
    };
    expect(drawn(0)).toBe(sprites.glow('255,50,50'));
    expect(drawn(1 / 6 + 0.001)).toBe(sprites.glow('70,150,255'));
    const night = recorder();
    drawCarLights(night.ctx, NIGHT, sprites, [siren], 0);
    expect(night.calls('drawImage').some((a) => a[3] === 46)).toBe(true);
    const day = recorder();
    drawCarLights(day.ctx, DAY, sprites, [siren], 0);
    expect(day.calls('drawImage')[0]?.[3]).toBe(22);
  });

  it('blinks four amber hazard lights on and off', () => {
    const sprites = new Sprites(factory);
    const car = as('car', { hazard: true, id: 0 });
    const on = recorder();
    drawCarLights(on.ctx, DAY, sprites, [car], 0);
    expect(on.calls('drawImage')).toHaveLength(4);
    expect(on.calls('drawImage').every((a) => a[0] === sprites.glow('255,170,30'))).toBe(true);
    const off = recorder();
    drawCarLights(off.ctx, DAY, sprites, [car], 0.7); // floor(0.7*1.6) = 1 → off
    expect(off.calls('drawImage')).toHaveLength(0);
  });

  it('adds light, then restores normal compositing', () => {
    const r = recorder();
    drawCarLights(r.ctx, NIGHT, new Sprites(factory), [as('car')], 0);
    expect(r.sets('globalCompositeOperation')).toEqual(['lighter', 'source-over']);
  });

  it('falls back to plain dots with no canvas factory', () => {
    const sprites = new Sprites(null);
    const r = recorder();
    drawCarLights(
      r.ctx,
      NIGHT,
      sprites,
      [as('car', { siren: true, hazard: true, braking: true })],
      0,
    );
    expect(r.calls('drawImage')).toHaveLength(0);
    // Tail, siren and four hazards.
    expect(r.calls('arc')).toHaveLength(6);
    expect(r.sets('fillStyle')).toContain('rgb(255,40,40)');
  });
});

// ── traffic lights ─────────────────────────────────────────────────────────

describe('SignalHeads', () => {
  it('finds the heads of the signalled junctions round the view', () => {
    const heads = new SignalHeads().get(ROUNDABOUT);
    expect(heads.length).toBeGreaterThan(0);
    for (const h of heads) {
      expect(h.j.control).toBe('signal');
      expect(h.x).toBeGreaterThan(ROUNDABOUT.left - 400);
      expect(h.x).toBeLessThan(ROUNDABOUT.left + ROUNDABOUT.width + 400);
    }
  });

  it('keeps the same list until the view has moved 120 px', () => {
    const s = new SignalHeads();
    const first = s.get(ROUNDABOUT);
    expect(s.get({ ...ROUNDABOUT, left: ROUNDABOUT.left + 119 })).toBe(first);
    expect(s.get({ ...ROUNDABOUT, top: ROUNDABOUT.top - 119 })).toBe(first);
    expect(s.get({ ...ROUNDABOUT, left: ROUNDABOUT.left + 120 })).not.toBe(first);
  });

  it('measures the move from where it last looked, not from the last frame', () => {
    const s = new SignalHeads();
    s.get(ROUNDABOUT);
    // Many small steps add up to a recompute.
    let moved = false;
    let last = s.get(ROUNDABOUT);
    for (let dx = 20; dx <= 200; dx += 20) {
      const next = s.get({ ...ROUNDABOUT, left: ROUNDABOUT.left + dx });
      if (next !== last) moved = true;
      last = next;
    }
    expect(moved).toBe(true);
  });

  it('looks again when the view is resized', () => {
    const s = new SignalHeads();
    const first = s.get(ROUNDABOUT);
    expect(s.get({ ...ROUNDABOUT, width: 900 })).not.toBe(first);
    const second = s.get({ ...ROUNDABOUT, width: 900 });
    expect(s.get({ ...ROUNDABOUT, width: 900, height: 700 })).not.toBe(second);
  });

  it('follows the view to another part of the city', () => {
    const far = view(4171, 3432);
    const heads = new SignalHeads().get(far);
    expect(heads.length).toBeGreaterThan(0);
    for (const h of heads) {
      expect(h.x).toBeGreaterThan(far.left - 400);
      expect(h.x).toBeLessThan(far.left + far.width + 400);
      expect(h.y).toBeGreaterThan(far.top - 400);
      expect(h.y).toBeLessThan(far.top + far.height + 400);
    }
  });

  it('is deterministic', () => {
    const a = new SignalHeads().get(ROUNDABOUT).map((h) => [h.road, h.x, h.y]);
    const b = new SignalHeads().get(ROUNDABOUT).map((h) => [h.road, h.x, h.y]);
    expect(a).toEqual(b);
  });
});

describe('drawSignals', () => {
  const heads = new SignalHeads().get(ROUNDABOUT);
  const withState = (state: 'green' | 'amber' | 'red'): Traffic =>
    ({ signal: () => state }) as unknown as Traffic;

  it('asks traffic for the state of each head in view', () => {
    const asked: Array<[string, string]> = [];
    const traffic = {
      signal: (j: { id: string }, road: string) => {
        asked.push([j.id, road]);
        return 'green';
      },
    } as unknown as Traffic;
    drawSignals(recorder().ctx, DAY, new Sprites(factory), heads, traffic, ROUNDABOUT);
    const inView = heads.filter(
      (h) =>
        h.x >= ROUNDABOUT.left - 20 &&
        h.x <= ROUNDABOUT.left + ROUNDABOUT.width + 20 &&
        h.y >= ROUNDABOUT.top - 20 &&
        h.y <= ROUNDABOUT.top + ROUNDABOUT.height + 30,
    );
    expect(inView.length).toBeGreaterThan(0);
    expect(asked).toEqual(inView.map((h) => [h.j.id, h.road]));
  });

  it('skips heads outside the view without asking', () => {
    let asked = 0;
    const traffic = {
      signal: () => {
        asked += 1;
        return 'red';
      },
    } as unknown as Traffic;
    const r = recorder();
    drawSignals(r.ctx, DAY, new Sprites(factory), heads, traffic, view(90000, 90000));
    expect(asked).toBe(0);
    expect(r.ops).toHaveLength(0);
  });

  it('shows go, wait and stop in the look’s colours', () => {
    for (const look of [DAY, NIGHT]) {
      const lamp = (state: 'green' | 'amber' | 'red'): unknown[] => {
        const r = recorder();
        drawSignals(r.ctx, look, new Sprites(factory), heads, withState(state), ROUNDABOUT);
        return r.sets('fillStyle');
      };
      expect(lamp('green')).toContain(look.signal.go);
      expect(lamp('green')).not.toContain(look.signal.stop);
      expect(lamp('amber')).toContain(look.signal.wait);
      expect(lamp('red')).toContain(look.signal.stop);
      expect(lamp('red')).not.toContain(look.signal.go);
    }
  });

  it('draws a pole up to a lifted head', () => {
    const r = recorder();
    drawSignals(r.ctx, DAY, new Sprites(factory), heads, withState('red'), ROUNDABOUT);
    const moves = r.calls('moveTo');
    const lines = r.calls('lineTo');
    expect(moves.length).toBe(lines.length);
    const [mx, my] = moves[0] as number[];
    const [lx, ly] = lines[0] as number[];
    expect(lx).toBeCloseTo((mx as number) + LIFT.x * 9);
    expect(ly).toBeCloseTo((my as number) + LIFT.y * 9);
  });

  it('adds glows at night only', () => {
    const day = recorder();
    drawSignals(day.ctx, DAY, new Sprites(factory), heads, withState('green'), ROUNDABOUT);
    expect(day.calls('drawImage')).toHaveLength(0);
    const night = recorder();
    const sprites = new Sprites(factory);
    drawSignals(night.ctx, NIGHT, sprites, heads, withState('green'), ROUNDABOUT);
    expect(night.calls('drawImage').length).toBeGreaterThan(0);
    expect(night.calls('drawImage').every((a) => a[0] === sprites.glow('60,255,140'))).toBe(true);
    expect(night.sets('globalCompositeOperation')).toContain('lighter');
    const amber = recorder();
    drawSignals(amber.ctx, NIGHT, sprites, heads, withState('amber'), ROUNDABOUT);
    expect(amber.calls('drawImage')[0]?.[0]).toBe(sprites.glow('255,190,60'));
    const red = recorder();
    drawSignals(red.ctx, NIGHT, sprites, heads, withState('red'), ROUNDABOUT);
    expect(red.calls('drawImage')[0]?.[0]).toBe(sprites.glow('255,70,60'));
  });

  it('reads the live lights of a running traffic', () => {
    const t = scene(ROUNDABOUT);
    const r = recorder();
    drawSignals(r.ctx, DAY, new Sprites(factory), heads, t, ROUNDABOUT);
    const colours = r
      .sets('fillStyle')
      .filter((c) => Object.values(DAY.signal).includes(c as string));
    expect(colours.length).toBeGreaterThan(0);
  });
});

// ── street events ──────────────────────────────────────────────────────────

function eventOf(patch: Partial<StreetEvent> = {}): StreetEvent {
  return {
    id: 3,
    kind: 'fire',
    x: 0,
    y: 0,
    t: 0,
    stage: 'onscene',
    agents: [],
    fire: null,
    debris: [],
    cones: [],
    spray: null,
    ...patch,
  };
}

const RECT = { cx: 200, cy: 200, ux: 1, uy: 0, hw: 30, hh: 20 };

describe('drawEventGround', () => {
  it('draws nothing for an event with nothing on the road', () => {
    const r = recorder();
    drawEventGround(r.ctx, DAY, [eventOf()]);
    expect(r.ops).toHaveLength(0);
  });

  it('draws each bit of debris, every third one bright', () => {
    const debris = Array.from({ length: 6 }, (_, n) => ({ x: n * 5, y: 10 }));
    const r = recorder();
    drawEventGround(r.ctx, DAY, [eventOf({ debris })]);
    expect(r.calls('fillRect')).toHaveLength(6);
    expect(r.sets('fillStyle')).toEqual([
      '#ffffff',
      '#6b717a',
      '#6b717a',
      '#ffffff',
      '#6b717a',
      '#6b717a',
    ]);
    const night = recorder();
    drawEventGround(night.ctx, NIGHT, [eventOf({ debris })]);
    expect(night.sets('fillStyle')[0]).toBe('#8fa3b8');
    expect(night.sets('fillStyle')[1]).toBe('#3b3f47');
  });

  it('draws each cone as an orange triangle with a white stripe', () => {
    const cones = [
      { x: 10, y: 10 },
      { x: 30, y: 10 },
    ];
    const r = recorder();
    drawEventGround(r.ctx, DAY, [eventOf({ cones })]);
    expect(r.calls('fill')).toHaveLength(2);
    expect(r.calls('fillRect')).toHaveLength(2);
    expect(r.sets('fillStyle')).toEqual(['#f97316', '#ffffff', '#f97316', '#ffffff']);
    // The tip lifts up the screen by the world lift.
    expect(r.calls('lineTo')[1]).toEqual([10 + LIFT.x * 4.5, 10 + LIFT.y * 4.5]);
    const night = recorder();
    drawEventGround(night.ctx, NIGHT, [eventOf({ cones })]);
    expect(night.sets('fillStyle')[0]).toBe('#c4570f');
  });

  it('draws every event in the list', () => {
    const r = recorder();
    drawEventGround(r.ctx, DAY, [
      eventOf({ debris: [{ x: 1, y: 1 }] }),
      eventOf({ debris: [{ x: 2, y: 2 }] }),
    ]);
    expect(r.calls('fillRect')).toHaveLength(2);
  });

  it('draws what a real crash leaves behind', () => {
    const v = ROUNDABOUT;
    const t = new Traffic({ rng: seeded() });
    for (let i = 0; i < 300; i += 1) t.step(1 / 30, v);
    const e = t.startEvent('crash', v);
    expect(e).not.toBeNull();
    for (let i = 0; i < 600; i += 1) t.step(1 / 30, v);
    expect(e?.debris.length).toBeGreaterThan(0);
    const r = recorder();
    drawEventGround(r.ctx, DAY, t.events);
    expect(r.calls('fillRect').length).toBeGreaterThanOrEqual(e?.debris.length ?? 0);
  });
});

describe('drawEventAir', () => {
  const burning = (level: number): StreetEvent =>
    eventOf({ fire: { rect: RECT, height: 30, level } });

  it('draws nothing for an event with neither fire nor spray', () => {
    const r = recorder();
    drawEventAir(r.ctx, DAY, new Sprites(factory), [eventOf()], 0);
    expect(r.ops).toHaveLength(0);
  });

  it('draws nothing for a fire that is all but out', () => {
    const r = recorder();
    drawEventAir(r.ctx, DAY, new Sprites(factory), [burning(0.02)], 0);
    expect(r.ops).toHaveLength(0);
  });

  it('scorches the roof, then smoke and flames, for a burning building', () => {
    const r = recorder();
    drawEventAir(r.ctx, DAY, new Sprites(factory), [burning(1)], 0);
    const fills = r.sets('fillStyle');
    expect(fills[0]).toBe('rgba(28,14,8,0.55)');
    // Twelve puffs of smoke.
    expect(r.calls('arc')).toHaveLength(12);
    expect(fills).toEqual(expect.arrayContaining(['#e8461a', '#ff9a2e', '#ffe27a']));
    // Roof outline: four corners.
    expect(r.calls('lineTo').length).toBeGreaterThanOrEqual(3);
    expect(r.calls('quadraticCurveTo').length).toBeGreaterThan(8);
    // Flames stand on roof edges and in the middle: three layers each.
    const flames = fills.filter((f) => f === '#e8461a').length;
    expect(fills.filter((f) => f === '#ff9a2e')).toHaveLength(flames);
    expect(flames).toBeGreaterThan(8);
  });

  it('draws a bigger fire with more scorch, taller flames and more glow', () => {
    const small = recorder();
    const big = recorder();
    drawEventAir(small.ctx, DAY, new Sprites(factory), [burning(0.2)], 0);
    drawEventAir(big.ctx, DAY, new Sprites(factory), [burning(1)], 0);
    expect(small.sets('fillStyle')[0]).toBe('rgba(28,14,8,0.27)');
    const size = (r: Rec): number => r.calls('drawImage')[0]?.[3] as number;
    expect(size(big)).toBeGreaterThan(size(small));
    const alpha = (r: Rec): number => r.sets('globalAlpha')[0] as number;
    expect(alpha(big)).toBeGreaterThan(alpha(small));
  });

  it('lights the sky up around a fire at night, and not by day', () => {
    const day = recorder();
    drawEventAir(day.ctx, DAY, new Sprites(factory), [burning(1)], 0);
    expect(day.sets('globalCompositeOperation')).toEqual(['source-over', 'source-over']);
    expect(day.calls('drawImage')).toHaveLength(1);
    const night = recorder();
    drawEventAir(night.ctx, NIGHT, new Sprites(factory), [burning(1)], 0);
    expect(night.sets('globalCompositeOperation')).toEqual(['lighter', 'source-over']);
    expect(night.calls('drawImage')).toHaveLength(2);
  });

  it('puts the glow on the roof, lifted by the building’s height', () => {
    const r = recorder();
    drawEventAir(r.ctx, DAY, new Sprites(factory), [burning(1)], 0);
    const [, x, y, w] = r.calls('drawImage')[0] as number[];
    const size = 70 + 30 * 3 + 70;
    expect(w).toBe(size);
    expect(x).toBeCloseTo(200 + LIFT.x * 30 - size / 2);
    expect(y).toBeCloseTo(200 + LIFT.y * 30 - size / 2);
  });

  it('moves the flames and smoke with time', () => {
    const a = recorder();
    const b = recorder();
    drawEventAir(a.ctx, DAY, new Sprites(factory), [burning(1)], 0);
    drawEventAir(b.ctx, DAY, new Sprites(factory), [burning(1)], 1.3);
    expect(a.calls('arc')[0]).not.toEqual(b.calls('arc')[0]);
  });

  it('colours the smoke by age and time of day', () => {
    const day = recorder();
    const night = recorder();
    drawEventAir(day.ctx, DAY, new Sprites(factory), [burning(1)], 0);
    drawEventAir(night.ctx, NIGHT, new Sprites(factory), [burning(1)], 0);
    expect(day.sets('fillStyle')).toEqual(expect.arrayContaining(['#4a4a4e', '#6e6f74']));
    expect(night.sets('fillStyle')).toEqual(expect.arrayContaining(['#8a5a3c', '#4a4442']));
  });

  it('draws a dashed arc of water from the engine to the fire', () => {
    const e = eventOf({
      fire: { rect: RECT, height: 30, level: 1 },
      spray: { from: { x: 100, y: 300 }, to: { x: 999, y: 999 } },
    });
    const r = recorder();
    drawEventAir(r.ctx, DAY, new Sprites(factory), [e], 0);
    expect(r.calls('setLineDash')).toEqual([[[3, 2]], [[]]]);
    const q = r.calls('quadraticCurveTo').find((a) => a.length === 4 && a[2] === 200 + LIFT.x * 30);
    // It lands on the burning roof, not on the spray's own target.
    expect(q?.[2]).toBeCloseTo(200 + LIFT.x * 30);
    expect(q?.[3]).toBeCloseTo(200 + LIFT.y * 30);
    expect(r.sets('strokeStyle')).toContain('rgba(120,190,255,0.85)');
    expect(r.calls('fillRect').length).toBeGreaterThanOrEqual(6);
  });

  it('sprays at the spray’s own target when nothing is burning', () => {
    const e = eventOf({ spray: { from: { x: 100, y: 300 }, to: { x: 150, y: 120 } } });
    const r = recorder();
    drawEventAir(r.ctx, NIGHT, new Sprites(factory), [e], 0);
    const q = r.calls('quadraticCurveTo')[0] as number[];
    expect([q[2], q[3]]).toEqual([150, 120]);
    // Starts at the lifted nozzle.
    expect(r.calls('moveTo')[0]).toEqual([100 + LIFT.x * 9, 300 + LIFT.y * 9]);
    expect(r.sets('strokeStyle')).toContain('rgba(150,200,255,0.55)');
    expect(r.sets('fillStyle')).toContain('rgba(170,210,255,0.5)');
    // No fire: no flames, no smoke.
    expect(r.calls('arc')).toHaveLength(0);
  });

  it('draws the fire a real fire engine fights', () => {
    const t = new Traffic({ rng: seeded() });
    for (let i = 0; i < 300; i += 1) t.step(1 / 30, ROUNDABOUT);
    const e = t.startEvent('fire', ROUNDABOUT);
    expect(e).not.toBeNull();
    for (let i = 0; i < 3000 && !(e?.stage === 'onscene' && e.spray); i += 1) {
      t.step(1 / 30, ROUNDABOUT);
    }
    expect(e?.fire).not.toBeNull();
    expect(e?.spray).not.toBeNull();
    const r = recorder();
    drawEventAir(r.ctx, DAY, new Sprites(factory), [e as StreetEvent], t.elapsed);
    expect(r.calls('arc')).toHaveLength(12);
    expect(r.calls('setLineDash').length).toBe(2);
  });

  it('falls back to dots for glows with no canvas factory', () => {
    const r = recorder();
    drawEventAir(r.ctx, NIGHT, new Sprites(null), [burning(1)], 0);
    expect(r.calls('drawImage')).toHaveLength(0);
    // 12 smoke puffs plus two glow dots.
    expect(r.calls('arc')).toHaveLength(14);
  });
});

// ── clouds ─────────────────────────────────────────────────────────────────

describe('drawClouds', () => {
  const sun = { x: 0.55, y: 0.32 };
  const V: Viewport = { left: 0, top: 0, width: 800, height: 600 };
  const cloud = (x: number, y: number, extra: Partial<Cloud> = {}): Cloud => ({
    x,
    y,
    r: 50,
    alt: 100,
    shape: 0,
    alpha: 0.8,
    ...extra,
  });

  it('draws nothing for a look without clouds', () => {
    const r = recorder();
    drawClouds(r.ctx, { ...NIGHT, cloud: null }, new Sprites(factory), [cloud(400, 300)], sun, V);
    expect(r.ops).toHaveLength(0);
  });

  it('draws night clouds without shadows', () => {
    const r = recorder();
    drawClouds(r.ctx, NIGHT, new Sprites(factory), [cloud(400, 300)], sun, V);
    expect(r.ops.filter((o) => o.name === 'drawImage')).toHaveLength(1);
  });

  it('draws shadows first, then the clouds, and puts alpha back to 1', () => {
    const sprites = new Sprites(factory);
    const r = recorder();
    drawClouds(r.ctx, DAY, sprites, [cloud(400, 300), cloud(300, 200, { shape: 1 })], sun, V);
    const images = r.calls('drawImage').map((a) => a[0]);
    expect(images).toEqual([
      sprites.cloud(0, '40,48,70', 1),
      sprites.cloud(1, '40,48,70', 1),
      sprites.cloud(0, '255,255,255', 1),
      sprites.cloud(1, '255,255,255', 1),
    ]);
    expect(r.sets('globalAlpha').at(-1)).toBe(1);
  });

  it('draws shadows faintly and clouds at the look’s opacity', () => {
    const r = recorder();
    drawClouds(r.ctx, DAY, new Sprites(factory), [cloud(400, 300)], sun, V);
    const alphas = r.sets('globalAlpha');
    expect(alphas[0]).toBeCloseTo((DAY.cloud?.shadow ?? 0) * 0.8);
    expect(alphas[1]).toBeCloseTo((DAY.cloud?.alpha ?? 0) * 0.8);
  });

  it('draws a sprite five radii across, centred on the cloud', () => {
    const r = recorder();
    drawClouds(r.ctx, DAY, new Sprites(factory), [cloud(400, 300)], sun, V);
    const [, x, y, w, h] = r.calls('drawImage')[1] as number[];
    expect([x, y, w, h]).toEqual([400 - 125, 300 - 125, 250, 250]);
  });

  it('puts the shadow where shadowOffset says', () => {
    const r = recorder();
    drawClouds(r.ctx, DAY, new Sprites(factory), [cloud(400, 300)], sun, V);
    const [, x, y] = r.calls('drawImage')[0] as number[];
    expect(x).toBeCloseTo(400 + (0.55 - LIFT.x) * 100 - 125);
    expect(y).toBeCloseTo(300 + (0.32 - LIFT.y) * 100 - 125);
  });

  it('skips clouds outside the view', () => {
    const r = recorder();
    drawClouds(r.ctx, DAY, new Sprites(factory), [cloud(-1000, 300), cloud(400, 5000)], sun, V);
    expect(r.calls('drawImage')).toHaveLength(0);
  });

  it('draws the shadow of a cloud that is itself off-screen but whose shadow falls in view', () => {
    const r = recorder();
    // Very high cloud, up and left of the view; its shadow lands in the view.
    const high = cloud(-200, -300, { alt: 1200 });
    drawClouds(r.ctx, DAY, new Sprites(factory), [high], sun, V);
    expect(r.calls('drawImage')).toHaveLength(1);
  });

  it('draws nothing without sprites', () => {
    const r = recorder();
    drawClouds(r.ctx, DAY, new Sprites(null), [cloud(400, 300)], sun, V);
    expect(r.calls('drawImage')).toHaveLength(0);
    expect(r.sets('globalAlpha')).toEqual([1]);
  });
});
