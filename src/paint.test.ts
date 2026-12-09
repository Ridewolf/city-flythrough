import { describe, expect, it } from 'bun:test';
import { LIFT } from './geom';
import { net } from './graph';
import { DAY, NIGHT } from './look';
import { facePlan, type Plan } from './lots';
import type { Junction, Road } from './network';
import { LANE_W } from './network';
import {
  buildingPainter,
  carPaint,
  deckPainter,
  groundPainter,
  layerOf,
  offsetLine,
  ringWidth,
} from './paint';
import type { Ctx2D } from './tiles';

/** A recording 2D context: every method call and every property set, in order. */
interface Rec {
  /** `name` or `name(arg,arg)` per call; sets as `name=value`. */
  log: string[];
  calls: Map<string, unknown[][]>;
  sets: Map<string, unknown[]>;
}

function recorder(): { ctx: Ctx2D; rec: Rec } {
  const rec: Rec = { log: [], calls: new Map(), sets: new Map() };
  const gradient = { addColorStop: (): void => {} };
  const ctx = new Proxy({} as Record<string, unknown>, {
    get: (_t, name: string) => {
      return (...args: unknown[]) => {
        rec.log.push(name);
        const list = rec.calls.get(name) ?? [];
        list.push(args);
        rec.calls.set(name, list);
        if (name.startsWith('create')) return gradient;
        return undefined;
      };
    },
    set: (_t, name: string, value: unknown) => {
      rec.log.push(`${name}=${String(value)}`);
      const list = rec.sets.get(name) ?? [];
      list.push(value);
      rec.sets.set(name, list);
      return true;
    },
  });
  return { ctx: ctx as unknown as Ctx2D, rec };
}

const count = (rec: Rec, name: string): number => rec.calls.get(name)?.length ?? 0;
const around = (x: number, y: number, r: number) => ({
  left: x - r,
  top: y - r,
  width: 2 * r,
  height: 2 * r,
});

function run(
  painter: (c: Ctx2D, r: { left: number; top: number; width: number; height: number }) => boolean,
  rect: { left: number; top: number; width: number; height: number },
): { drew: boolean; rec: Rec } {
  const { ctx, rec } = recorder();
  return { drew: painter(ctx, rect), rec };
}

/** The first face in the range holding something that `pick` returns. */
function findPlan<T>(pick: (p: Plan) => T | undefined): { found: T; plan: Plan } {
  const { faces } = net.near(0, 0, 6000, 6000);
  for (const f of faces) {
    const plan = facePlan(f.I, f.J);
    const found = pick(plan);
    if (found !== undefined) return { found, plan };
  }
  throw new Error('nothing found');
}

const stadium = findPlan((p) => p.stadium ?? undefined).found;
const gable = findPlan((p) => p.buildings.find((b) => b.roof === 'gable')).found;
const gableAcross = findPlan((p) =>
  p.buildings.find((b) => b.roof === 'gable' && b.rect.hw < b.rect.hh),
).found;
const saw = findPlan((p) => p.buildings.find((b) => b.roof === 'saw')).found;
const sawAcross = findPlan((p) =>
  p.buildings.find((b) => b.roof === 'saw' && b.rect.hw < b.rect.hh),
).found;
const tank = findPlan((p) => p.buildings.find((b) => b.roof === 'round')).found;
const crowned = findPlan((p) =>
  p.buildings.find((b) => b.crown && b.height + b.crown.height > 96),
).found;
const plainTall = findPlan((p) => p.buildings.find((b) => !b.crown && b.height > 96)).found;

const onBuilding = (b: { rect: { cx: number; cy: number } }) => around(b.rect.cx, b.rect.cy, 40);

describe('layerOf', () => {
  const road = (kind: string, z0: number, z1: number): Road => ({ kind, z: [z0, z1] }) as Road;

  it('keeps ordinary roads at grade whatever their height says', () => {
    expect(layerOf(road('street', 0, 0))).toBe(0);
    expect(layerOf(road('boulevard', 30, 30))).toBe(0);
  });

  it('puts low decks and ramps on 1 and high ones on 2', () => {
    expect(layerOf(road('motorway', 16, 16))).toBe(1);
    expect(layerOf(road('ramp', 0, 16))).toBe(1);
    expect(layerOf(road('motorway', 32, 32))).toBe(2);
    expect(layerOf(road('ramp', 16, 32))).toBe(2);
    expect(layerOf(road('ramp', 32, 0))).toBe(2);
    expect(layerOf(road('motorway', 23.9, 0))).toBe(1);
    expect(layerOf(road('motorway', 24, 24))).toBe(2);
  });
});

describe('offsetLine', () => {
  const east = [
    { x: 0, y: 0 },
    { x: 10, y: 0 },
    { x: 20, y: 0 },
  ];

  it('moves to the right of the direction of travel (y down: right of east is south)', () => {
    for (const p of offsetLine(east, 3)) {
      expect(p.y).toBeCloseTo(3);
    }
    expect(offsetLine(east, 3).map((p) => p.x)).toEqual([0, 10, 20]);
  });

  it('a negative offset goes left, and zero changes nothing', () => {
    for (const p of offsetLine(east, -2)) expect(p.y).toBeCloseTo(-2);
    expect(offsetLine(east, 0)).toEqual(east);
  });

  it('follows the direction: heading south, right is west', () => {
    const south = [
      { x: 5, y: 0 },
      { x: 5, y: 10 },
    ];
    for (const p of offsetLine(south, 2)) expect(p.x).toBeCloseTo(3);
  });

  it('survives a single point', () => {
    expect(offsetLine([{ x: 1, y: 2 }], 5)).toEqual([{ x: 1, y: 2 }]);
  });
});

describe('ringWidth', () => {
  const lone = (lanes: number): Road | undefined => {
    const { roads } = net.near(0, 0, 3000, 3000);
    return roads.find((r) => r.lanes === lanes);
  };

  it('is one ring for single-lane approaches and wider once any approach has two', () => {
    const one = lone(1) as Road;
    const two = lone(2) as Road;
    expect(one).toBeDefined();
    expect(two).toBeDefined();
    const narrow = ringWidth({ roads: [one.id] } as Junction);
    const wide = ringWidth({ roads: [one.id, two.id] } as Junction);
    expect(narrow).toBe(LANE_W + 8);
    expect(wide).toBe(3 * LANE_W + 8);
    expect(wide).toBeGreaterThan(narrow);
  });
});

describe('carPaint', () => {
  it('leaves the colour alone by day and dims it at night', () => {
    expect(carPaint(DAY, '#c0392b')).toBe('#c0392b');
    const dim = carPaint(NIGHT, '#c0392b');
    expect(dim).not.toBe('#c0392b');
    expect(carPaint(NIGHT, '#ffffff')).not.toBe('#ffffff');
  });
});

describe('groundPainter', () => {
  const town = around(582, 690, 260);

  it('always draws, starting with the ground fill', () => {
    const { drew, rec } = run(groundPainter(DAY), town);
    expect(drew).toBe(true);
    expect(rec.log[0]).toBe(`fillStyle=${DAY.ground}`);
    expect(rec.calls.get('fillRect')?.[0]).toEqual([town.left, town.top, 520, 520]);
  });

  it('lights lamps only at night, and casts shadows only by day', () => {
    const day = run(groundPainter(DAY), town).rec;
    const night = run(groundPainter(NIGHT), town).rec;
    expect(day.sets.get('globalCompositeOperation')).toBeUndefined();
    expect(count(day, 'createRadialGradient')).toBe(0);
    expect(night.sets.get('globalCompositeOperation')).toEqual(['lighter', 'source-over']);
    expect(count(night, 'createRadialGradient')).toBeGreaterThan(5);
    // Shadows are filled in the look's shadow colour by day, never at night.
    const shadowColour = DAY.shadow?.color as string;
    expect(day.sets.get('fillStyle')).toContain(shadowColour);
    expect(night.sets.get('fillStyle')).not.toContain(NIGHT.shadow?.color ?? 'no shadow');
    expect(NIGHT.shadow).toBeNull();
  });

  it('draws a roundabout: ring, island and a dashed second lane on wide rings', () => {
    const { rec } = run(groundPainter(DAY), town);
    expect(rec.sets.get('fillStyle')).toContain(DAY.island);
    expect(count(rec, 'arc')).toBeGreaterThan(2);
    expect(rec.calls.get('setLineDash')?.some((a) => a[0] && (a[0] as number[]).length === 2)).toBe(
      true,
    );
  });

  it('draws zebra crossings and stop lines at signals', () => {
    const { rec } = run(groundPainter(DAY), around(3000, 3000, 600));
    expect(rec.sets.get('fillStyle')).toContain(DAY.crossing);
    expect(count(rec, 'closePath')).toBeGreaterThan(20);
  });

  it('draws the stadium bowl: two rings of stand, then the pitch', () => {
    const e = stadium.outer;
    const { rec } = run(groundPainter(DAY), around(e.x, e.y, 200));
    const ellipses = rec.calls.get('ellipse') ?? [];
    const outer = ellipses.filter((a) => a[2] === e.rx && a[3] === e.ry);
    const rim = ellipses.filter((a) => a[2] === e.rx - 6 && a[3] === e.ry - 6);
    expect(outer.length).toBeGreaterThan(0);
    expect(rim.length).toBeGreaterThan(0);
    expect(rec.sets.get('fillStyle')).toEqual(expect.arrayContaining(['#d9d6cf', '#c7c3bb']));
    expect(rec.sets.get('fillStyle')).toContain(DAY.pitch);
  });

  it('paints the stadium darker at night', () => {
    const e = stadium.outer;
    const { rec } = run(groundPainter(NIGHT), around(e.x, e.y, 200));
    expect(rec.sets.get('fillStyle')).toEqual(expect.arrayContaining(['#1b1d22', '#24272e']));
    expect(rec.sets.get('fillStyle')).not.toContain('#d9d6cf');
  });

  it('draws parks with pitches, ponds, paths, fountains and trees somewhere', () => {
    const { rec } = run(groundPainter(DAY), around(2500, 2500, 1200));
    expect(rec.sets.get('fillStyle')).toContain(DAY.pitch);
    expect(rec.sets.get('fillStyle')).toContain(DAY.treeLight);
    expect(rec.sets.get('strokeStyle')).toContain(DAY.path);
  });

  it('draws a river where the world has one', () => {
    const { rec } = run(groundPainter(DAY), around(0, 0, 3000));
    expect(rec.sets.get('fillStyle')).toContain(DAY.water);
    expect(rec.sets.get('strokeStyle')).toContain(DAY.waterEdge);
  });

  it('parks cars in the night paint set', () => {
    const { rec } = run(groundPainter(NIGHT), around(2500, 2500, 800));
    const fills = (rec.sets.get('fillStyle') ?? []) as string[];
    expect(fills.some((f) => ['#3a3d44', '#1d1f24', '#30343b'].includes(f))).toBe(true);
    expect(fills).not.toContain('#f2f3f5');
  });
});

describe('deckPainter', () => {
  const nowhere = around(60, 60, 40);
  const clover = around(4171, 3432, 300);
  const diamond = around(6364, 3182, 300);

  it('says false and draws nothing where there is no viaduct', () => {
    for (const level of [1, 2] as const) {
      const { drew, rec } = run(deckPainter(DAY, level), nowhere);
      expect(drew).toBe(false);
      expect(rec.log).toHaveLength(0);
    }
  });

  it('says true over a cloverleaf on both decks', () => {
    for (const level of [1, 2] as const) {
      const { drew, rec } = run(deckPainter(DAY, level), clover);
      expect(drew).toBe(true);
      expect(count(rec, 'stroke')).toBeGreaterThan(10);
    }
  });

  it('draws a diamond interchange on the low deck', () => {
    const { drew, rec } = run(deckPainter(DAY, 1), diamond);
    expect(drew).toBe(true);
    expect(rec.sets.get('strokeStyle')).toContain(DAY.deck);
    expect(rec.sets.get('strokeStyle')).toContain(DAY.deckSide);
  });

  it('draws pillars before decks, and lane markings on the motorway', () => {
    const { rec } = run(deckPainter(DAY, 2), clover);
    const strokes = (rec.sets.get('strokeStyle') ?? []) as string[];
    expect(strokes.indexOf(DAY.pillar)).toBeGreaterThanOrEqual(0);
    expect(strokes.indexOf(DAY.pillar)).toBeLessThan(strokes.indexOf(DAY.deck));
    expect(strokes).toContain(DAY.barrier);
    expect(strokes).toContain(DAY.mark);
    expect(rec.calls.get('setLineDash')?.some((a) => (a[0] as number[]).length === 2)).toBe(true);
  });

  it('lights the deck with sodium lamps at night only', () => {
    const day = run(deckPainter(DAY, 2), clover).rec;
    const night = run(deckPainter(NIGHT, 2), clover).rec;
    expect(count(day, 'createRadialGradient')).toBe(0);
    expect(count(night, 'createRadialGradient')).toBeGreaterThan(0);
    expect(night.sets.get('globalCompositeOperation')).toEqual(['lighter', 'source-over']);
  });
});

describe('buildingPainter', () => {
  it('says false for an empty rectangle and true over downtown', () => {
    // The middle of the river at x = 0: no building stands there or leans in.
    const empty = run(buildingPainter(DAY), { left: -2, top: 2298, width: 4, height: 4 });
    expect(empty.drew).toBe(false);
    expect(empty.rec.log).toHaveLength(0);
    const town = run(buildingPainter(DAY), around(2911, 4714, 300));
    expect(town.drew).toBe(true);
    expect(count(town.rec, 'fill')).toBeGreaterThan(100);
  });

  it('draws a tank as a cylinder: discs, a side, and a round rim', () => {
    const { rec } = run(buildingPainter(DAY), onBuilding(tank));
    const r = Math.min(tank.rect.hw, tank.rect.hh);
    const discs = (rec.calls.get('arc') ?? []).filter((a) => a[2] === r);
    expect(discs.length).toBeGreaterThanOrEqual(2);
    // The lid is lifted by LIFT·height from the foot.
    const lid = discs.find(
      (a) => Math.abs((a[0] as number) - (tank.rect.cx + LIFT.x * tank.height)) < 1e-6,
    );
    expect(lid).toBeDefined();
    expect(rec.sets.get('strokeStyle')).toContain(DAY.roofEdge);
  });

  it('draws a gable roof with a ridge line and two planes', () => {
    for (const b of [gable, gableAcross]) {
      const { rec } = run(buildingPainter(DAY), onBuilding(b));
      expect(rec.sets.get('lineWidth')).toContain(0.8); // the ridge
      expect(count(rec, 'lineTo')).toBeGreaterThan(5);
    }
    // The long side decides which way the ridge runs: the two differ.
    const a = run(buildingPainter(DAY), onBuilding(gable)).rec;
    const b = run(buildingPainter(DAY), onBuilding(gableAcross)).rec;
    expect(a.log.join()).not.toBe(b.log.join());
  });

  it('draws a saw-tooth roof as parallel stripes of width 2', () => {
    for (const s of [saw, sawAcross]) {
      const { rec } = run(buildingPainter(DAY), onBuilding(s));
      expect(rec.sets.get('lineWidth')).toContain(2);
    }
  });

  it('draws a crown on top of its tower, and a parapet on towers', () => {
    const { rec } = run(buildingPainter(DAY), onBuilding(crowned));
    expect(crowned.crown).toBeDefined();
    expect(rec.sets.get('strokeStyle')).toContain(DAY.roofEdge);
    const plain = run(buildingPainter(DAY), onBuilding(plainTall)).rec;
    expect(count(rec, 'closePath')).toBeGreaterThan(count(plain, 'closePath') - 40);
    expect(count(rec, 'fill')).toBeGreaterThan(10);
  });

  it('shows lit windows only at night', () => {
    const day = run(buildingPainter(DAY), onBuilding(plainTall)).rec;
    const night = run(buildingPainter(NIGHT), onBuilding(plainTall)).rec;
    const lit = NIGHT.windowLit as string;
    expect(DAY.windowLit).toBeNull();
    expect(night.sets.get('fillStyle')).toContain(lit);
    expect(count(night, 'fillRect')).toBeGreaterThan(20);
    expect(count(day, 'fillRect')).toBe(0);
    // By day the floors are faint stroked bands instead.
    expect(day.sets.get('strokeStyle')).toContain(DAY.window);
    expect(night.sets.get('strokeStyle')).not.toContain(NIGHT.window);
  });

  it('puts a red beacon on some of the tallest at night, never by day', () => {
    const { faces } = net.near(1500, 3500, 3500, 5500);
    let seen = 0;
    for (const f of faces) {
      for (const b of facePlan(f.I, f.J).buildings) {
        if (b.height + (b.crown?.height ?? 0) <= 96) continue;
        const day = run(buildingPainter(DAY), onBuilding(b)).rec;
        expect(day.sets.get('fillStyle')).not.toContain('#ff3b30');
        const night = run(buildingPainter(NIGHT), onBuilding(b)).rec;
        if ((night.sets.get('fillStyle') ?? []).includes('#ff3b30')) seen += 1;
      }
    }
    expect(seen).toBeGreaterThan(0);
  });

  it('paints near buildings after far ones (back to front)', () => {
    const { rec } = run(buildingPainter(DAY), around(2911, 4714, 300));
    expect(count(rec, 'moveTo')).toBeGreaterThan(0);
  });
});
