import { afterEach, describe, expect, it } from 'bun:test';

import { dprCapFor, factorFromMs, measurePerfFactor } from './perf';

describe('factorFromMs', () => {
  it('is 1 at the reference time and scales inversely', () => {
    expect(factorFromMs(8)).toBe(1);
    expect(factorFromMs(16)).toBeCloseTo(0.5);
    expect(factorFromMs(10)).toBeCloseTo(0.8);
  });

  it('clamps to 0.25 … 1.2', () => {
    expect(factorFromMs(1000)).toBe(0.25);
    expect(factorFromMs(1)).toBe(1.2);
  });

  it('treats an unmeasurable time as a very fast device', () => {
    expect(factorFromMs(0)).toBe(1.2);
    expect(factorFromMs(-3)).toBe(1.2);
    expect(factorFromMs(Number.NaN)).toBe(1.2);
    expect(factorFromMs(Number.POSITIVE_INFINITY)).toBe(1.2);
  });
});

describe('dprCapFor', () => {
  it('steps down with the factor at 0.9 and 0.5', () => {
    expect(dprCapFor(1.2)).toBe(2);
    expect(dprCapFor(0.9)).toBe(2);
    expect(dprCapFor(0.89)).toBe(1.5);
    expect(dprCapFor(0.5)).toBe(1.5);
    expect(dprCapFor(0.49)).toBe(1);
    expect(dprCapFor(0.25)).toBe(1);
  });
});

describe('measurePerfFactor', () => {
  const g = globalThis as { performance?: unknown };
  const real = g.performance;
  afterEach(() => {
    g.performance = real;
  });

  it('lands inside the clamp and is memoised', () => {
    const first = measurePerfFactor();
    expect(first).toBeGreaterThanOrEqual(0.25);
    expect(first).toBeLessThanOrEqual(1.2);
    // Even a clock that has gone away cannot change a measured answer.
    g.performance = undefined;
    expect(measurePerfFactor()).toBe(first);
  });

  /** Runs measurePerfFactor twice in a clean process (it memoises per module). */
  function inFreshProcess(setup: string): number[] {
    const code = `${setup}
      const { measurePerfFactor } = await import(${JSON.stringify(`${import.meta.dir}/perf.ts`)});
      console.log(JSON.stringify([measurePerfFactor(), measurePerfFactor()]));`;
    // The running Bun itself, not whatever `bun` is on PATH (there may be none).
    const out = Bun.spawnSync([process.execPath, '-e', code]);
    return JSON.parse(out.stdout.toString()) as number[];
  }

  it('is neutral (1) without a usable clock', () => {
    expect(inFreshProcess('globalThis.performance = undefined;')).toEqual([1, 1]);
  });

  it('is neutral when the clock has no now()', () => {
    expect(inFreshProcess('globalThis.performance = {};')).toEqual([1, 1]);
  });

  it('turns a slow clock into a lower factor, read only once', () => {
    const [a, b] = inFreshProcess('let t = 0; globalThis.performance = { now: () => (t += 20) };');
    expect(a).toBeCloseTo(8 / 20); // both timed runs take 20 ms
    expect(b).toBe(a as number);
  });
});
