import { describe, expect, it } from 'bun:test';

import {
  area,
  bounds,
  corners,
  cross,
  cubic,
  inside,
  LIFT,
  makeLine,
  nearestOn,
  overlaps,
  type Pt,
  quad,
  type Rect,
  segDist2,
  slice,
  walk,
} from './geom';

/** An L: ten right, then ten down (y-down screen). */
const L = makeLine([
  { x: 0, y: 0 },
  { x: 10, y: 0 },
  { x: 10, y: 10 },
]);

const SQUARE: Pt[] = [
  { x: 0, y: 0 },
  { x: 10, y: 0 },
  { x: 10, y: 10 },
  { x: 0, y: 10 },
];

const rect = (cx: number, cy: number, hw: number, hh: number, ux = 1, uy = 0): Rect => ({
  cx,
  cy,
  ux,
  uy,
  hw,
  hh,
});

describe('makeLine / walk', () => {
  it('accumulates lengths', () => {
    expect(L.cum).toEqual([0, 10, 20]);
    expect(L.len).toBe(20);
  });

  it('walks along each segment with its unit tangent', () => {
    const a = walk(L, 4);
    expect(a).toEqual({ x: 4, y: 0, tx: 1, ty: 0 });
    const b = walk(L, 15);
    expect(b).toEqual({ x: 10, y: 5, tx: 0, ty: 1 });
  });

  it('clamps to the ends', () => {
    expect(walk(L, -5).x).toBe(0);
    const end = walk(L, 99);
    expect([end.x, end.y]).toEqual([10, 10]);
  });

  it('survives a zero-length segment', () => {
    const p = walk(
      makeLine([
        { x: 1, y: 1 },
        { x: 1, y: 1 },
        { x: 5, y: 1 },
      ]),
      0,
    );
    expect(Number.isFinite(p.tx)).toBe(true);
    expect(Number.isFinite(p.x)).toBe(true);
  });
});

describe('slice', () => {
  it('keeps the corner between the cuts', () => {
    expect(slice(L, 5, 15)).toEqual([
      { x: 5, y: 0 },
      { x: 10, y: 0 },
      { x: 10, y: 5 },
    ]);
  });

  it('has just two points inside one segment', () => {
    expect(slice(L, 2, 6)).toEqual([
      { x: 2, y: 0 },
      { x: 6, y: 0 },
    ]);
  });
});

describe('beziers', () => {
  it('quad starts and ends on its anchors and is bowed towards the control', () => {
    const pts = quad({ x: 0, y: 0 }, { x: 5, y: 10 }, { x: 10, y: 0 }, 4);
    expect(pts).toHaveLength(5);
    expect(pts[0]).toEqual({ x: 0, y: 0 });
    expect(pts[4]).toEqual({ x: 10, y: 0 });
    expect(pts[2]).toEqual({ x: 5, y: 5 }); // t = 0.5: a quarter + half + quarter
  });

  it('cubic hits its anchors and the exact midpoint', () => {
    const pts = cubic({ x: 0, y: 0 }, { x: 0, y: 8 }, { x: 10, y: 8 }, { x: 10, y: 0 }, 2);
    expect(pts).toHaveLength(3);
    expect(pts[0]).toEqual({ x: 0, y: 0 });
    expect(pts[2]).toEqual({ x: 10, y: 0 });
    expect(pts[1]?.x).toBeCloseTo(5);
    expect(pts[1]?.y).toBeCloseTo(6);
  });
});

describe('cross', () => {
  it('gives the parameters of a crossing', () => {
    const hit = cross({ x: 0, y: 5 }, { x: 10, y: 5 }, { x: 4, y: 0 }, { x: 4, y: 10 });
    expect(hit?.t).toBeCloseTo(0.4);
    expect(hit?.u).toBeCloseTo(0.5);
  });

  it('is null for parallel and for short segments', () => {
    expect(cross({ x: 0, y: 0 }, { x: 10, y: 0 }, { x: 0, y: 1 }, { x: 10, y: 1 })).toBeNull();
    expect(cross({ x: 0, y: 5 }, { x: 3, y: 5 }, { x: 4, y: 0 }, { x: 4, y: 10 })).toBeNull();
    expect(cross({ x: 0, y: 5 }, { x: 10, y: 5 }, { x: 4, y: 6 }, { x: 4, y: 10 })).toBeNull();
  });
});

describe('inside / area', () => {
  it('tells inside from outside', () => {
    expect(inside(SQUARE, 5, 5)).toBe(true);
    expect(inside(SQUARE, 15, 5)).toBe(false);
    expect(inside(SQUARE, 5, -1)).toBe(false);
  });

  it('is positive for clockwise on a y-down screen and flips with the order', () => {
    expect(area(SQUARE)).toBe(100);
    expect(area([...SQUARE].reverse())).toBe(-100);
  });
});

describe('distances', () => {
  const a = { x: 0, y: 0 };
  const b = { x: 10, y: 0 };

  it('segDist2 is perpendicular within the span and to the end beyond it', () => {
    expect(segDist2(5, 3, a, b)).toBe(9);
    expect(segDist2(-4, 3, a, b)).toBe(25);
    expect(segDist2(13, 4, a, b)).toBe(25);
  });

  it('segDist2 degenerates to a point distance', () => {
    expect(segDist2(3, 4, a, a)).toBe(25);
  });

  it('nearestOn returns the distance and the arc length of the foot', () => {
    const r = nearestOn(L, 13, 6);
    expect(r.d).toBeCloseTo(3);
    expect(r.s).toBeCloseTo(16);
    const first = nearestOn(L, 4, -2);
    expect(first.d).toBeCloseTo(2);
    expect(first.s).toBeCloseTo(4);
  });

  it('nearestOn copes with a repeated point', () => {
    const r = nearestOn(
      makeLine([
        { x: 0, y: 0 },
        { x: 0, y: 0 },
        { x: 4, y: 0 },
      ]),
      2,
      1,
    );
    expect(r.d).toBeCloseTo(1);
    expect(r.s).toBeCloseTo(2);
  });
});

describe('bounds', () => {
  it('wraps the points and grows by the pad', () => {
    const pts = [
      { x: 1, y: 5 },
      { x: -2, y: 3 },
      { x: 4, y: -1 },
    ];
    expect(bounds(pts)).toEqual({ x0: -2, y0: -1, x1: 4, y1: 5 });
    expect(bounds(pts, 2)).toEqual({ x0: -4, y0: -3, x1: 6, y1: 7 });
  });
});

describe('corners', () => {
  it('is clockwise on screen and encloses the half extents', () => {
    const k = corners(rect(10, 20, 4, 2));
    expect(k).toEqual([
      { x: 6, y: 18 },
      { x: 14, y: 18 },
      { x: 14, y: 22 },
      { x: 6, y: 22 },
    ]);
    expect(area(k)).toBe(32);
  });

  it('turns with its axis', () => {
    const k = corners(rect(0, 0, 4, 2, 0, 1)); // u points down
    expect(k[0]?.x).toBeCloseTo(2);
    expect(k[0]?.y).toBeCloseTo(-4);
    expect(area(k)).toBeCloseTo(32);
  });
});

describe('overlaps', () => {
  it('detects overlap, separation and the margin', () => {
    const a = rect(0, 0, 5, 5);
    expect(overlaps(a, rect(8, 0, 5, 5))).toBe(true);
    expect(overlaps(a, rect(12, 0, 5, 5))).toBe(false);
    expect(overlaps(a, rect(12, 0, 5, 5), 3)).toBe(true);
  });

  it('knows a turned rectangle clips the corner only when it really does', () => {
    const d = Math.SQRT1_2;
    const diamond = rect(10, 0, 4, 4, d, d); // a square turned 45°, its tip at x ≈ 4.34
    expect(overlaps(rect(0, 0, 5, 5), diamond)).toBe(true);
    expect(overlaps(rect(0, 0, 3, 3), diamond)).toBe(false);
  });

  it('separates on the second rectangle axes too', () => {
    const d = Math.SQRT1_2;
    const thin = rect(9, 9, 12, 0.5, d, d); // a long strip along the diagonal
    expect(overlaps(rect(0, 0, 2, 2), rect(7, 0, 1, 1))).toBe(false);
    expect(overlaps(rect(8, 0, 1, 1), thin)).toBe(false);
  });
});

describe('LIFT', () => {
  it('leans up and to the left', () => {
    expect(LIFT.x).toBeLessThan(0);
    expect(LIFT.y).toBeLessThan(0);
  });
});
