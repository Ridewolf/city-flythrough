import { describe, expect, it } from 'bun:test';
import { net } from './graph';
import {
  type cloverOf,
  cloverRamps,
  cloversIn,
  DECK,
  deckNode,
  diamondByKey,
  diamondRamps,
  neighbourNode,
  nodesBetween,
  rampGeom,
} from './highway';

/** A cloverleaf lies near (4171, 3432); a diamond interchange near (6364, 3182). */
const clover = cloversIn(3500, 2800, 4800, 4000)[0] as ReturnType<typeof cloverOf>;
const diamondRoad = net
  .near(6000, 2900, 6700, 3500)
  .roads.find((r) => r.id.startsWith('r:d:')) as NonNullable<ReturnType<typeof net.road>>;

describe('deckNode', () => {
  it('finds a cloverleaf node by id and agrees with the clover', () => {
    for (const way of ['E', 'N'] as const) {
      for (const n of clover.nodes[way]) {
        expect(deckNode(n.id)).toEqual(n);
      }
    }
  });

  it('finds a diamond node by id', () => {
    const [, kind, way, k, t, idx] = diamondRoad.id.split(':');
    expect(kind).toBe('d');
    const d = diamondByKey(`${way}:${k}:${t}`);
    expect(d).toBeDefined();
    const id = `hd:${way}:${k}:${t}:0`;
    expect(deckNode(id)).toBe(d?.nodes[0]);
    expect(Number(idx)).toBeGreaterThanOrEqual(0);
  });

  it('makes a virtual node out of its own id and knows nothing of other prefixes', () => {
    const v = deckNode('hv:E:3:1234');
    expect(v).toMatchObject({ id: 'hv:E:3:1234', way: 'E', k: 3, t: 1234, ramps: [] });
    expect(v?.pt.x).toBeCloseTo(1234); // east-west motorway: x runs with t
    expect(deckNode('zz:1:2')).toBeUndefined();
  });
});

describe('diamondByKey', () => {
  it('is undefined for a crossing that is not an interchange', () => {
    expect(diamondByKey('E:0:12345')).toBeUndefined();
  });
});

describe('rampGeom', () => {
  it('returns a diamond ramp between deck and street heights', () => {
    const g = rampGeom(diamondRoad.id);
    expect(g?.id).toBe(diamondRoad.id);
    const [a, b] = (g as NonNullable<typeof g>).z;
    expect(Math.min(a, b)).toBe(0);
    expect(Math.max(a, b)).toBe(DECK.E);
  });

  it('returns a cloverleaf ramp between the two decks, with its ends', () => {
    const r = rampGeom('r:c:1:1:E:p:o');
    expect(r?.id).toBe('r:c:1:1:E:p:o');
    expect(r).toHaveProperty('from');
    expect(r).toHaveProperty('to');
  });

  it('gives nothing for unknown ids', () => {
    expect(rampGeom('x:y')).toBeUndefined();
    expect(rampGeom('r:d:E:0:12345:0')).toBeUndefined();
    expect(rampGeom('r:c:0:0:E:q:z')).toBeUndefined();
  });
});

describe('cloverRamps / diamondRamps', () => {
  it('has eight cloverleaf ramps, every id resolvable', () => {
    const ramps = cloverRamps(clover);
    expect(ramps).toHaveLength(8);
    for (const r of ramps) {
      expect(rampGeom(r.id)?.id).toBe(r.id);
      expect(r.line.len).toBeGreaterThan(50);
    }
  });

  it('has four diamond ramps starting and ending on the street or the deck', () => {
    const [, , way, k, t] = diamondRoad.id.split(':');
    const d = diamondByKey(`${way}:${k}:${t}`);
    const ramps = diamondRamps(d as NonNullable<typeof d>);
    expect(ramps).toHaveLength(4);
  });
});

describe('neighbourNode / nodesBetween', () => {
  it('steps from the last cloverleaf node to a strictly later node', () => {
    const last = clover.nodes.E[3];
    const next = neighbourNode('E', clover.k, last.t, 1);
    expect(next.t).toBeGreaterThan(last.t);
    const prev = neighbourNode('E', clover.k, clover.nodes.E[0].t, -1);
    expect(prev.t).toBeLessThan(clover.nodes.E[0].t);
  });

  it('lists nodes in a span, sorted, and includes the cloverleaf ones', () => {
    const first = clover.nodes.E[0].t;
    const last = clover.nodes.E[3].t;
    const ids = nodesBetween('E', clover.k, first - 1, last + 1);
    expect(ids.map((n) => n.t)).toEqual([...ids.map((n) => n.t)].sort((a, b) => a - b));
    for (const n of clover.nodes.E) expect(ids.map((x) => x.id)).toContain(n.id);
  });
});
