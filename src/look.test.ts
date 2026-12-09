import { describe, expect, it } from 'bun:test';

import { alpha, DAY, mix, NIGHT, shade } from './look';

describe('mix', () => {
  it('returns the ends at t = 0 and t = 1', () => {
    expect(mix('#000000', '#ffffff', 0)).toBe('rgb(0,0,0)');
    expect(mix('#000000', '#ffffff', 1)).toBe('rgb(255,255,255)');
  });

  it('blends hex colours channel by channel and rounds', () => {
    expect(mix('#ff0000', '#0000ff', 0.5)).toBe('rgb(128,0,128)');
  });

  it('accepts rgb() inputs, mixed with hex ones', () => {
    expect(mix('rgb(10,20,30)', 'rgb(110,120,130)', 0.5)).toBe('rgb(60,70,80)');
    expect(mix('rgb(0,0,0)', '#c8c8c8', 0.5)).toBe('rgb(100,100,100)');
  });

  it('reads the colour part of an rgba() string and ignores its alpha', () => {
    expect(mix('rgba(0,0,0,0.5)', 'rgba(100,100,100,0.1)', 1)).toBe('rgb(100,100,100)');
  });

  it('treats an unparseable colour as black', () => {
    expect(mix('nonsense', '#ffffff', 0)).toBe('rgb(0,0,0)');
  });
});

describe('shade', () => {
  it('scales towards black below 1', () => {
    expect(shade('#c8c8c8', 0.5)).toBe('rgb(100,100,100)');
    expect(shade('#ffffff', 0)).toBe('rgb(0,0,0)');
  });

  it('leaves the colour alone at exactly 1', () => {
    expect(shade('rgb(12,34,56)', 1)).toBe('rgb(12,34,56)');
  });

  it('scales towards white above 1', () => {
    expect(shade('#000000', 1.5)).toBe('rgb(128,128,128)');
    expect(shade('#000000', 2)).toBe('rgb(255,255,255)');
    expect(shade('rgb(100,0,0)', 1.5)).toBe('rgb(178,128,128)');
  });
});

describe('alpha', () => {
  it('turns a hex colour into rgba with the given alpha', () => {
    expect(alpha('#102030', 0.4)).toBe('rgba(16,32,48,0.4)');
  });

  it('keeps the channels of an rgb() colour', () => {
    expect(alpha('rgb(1,2,3)', 0.5)).toBe('rgba(1,2,3,0.5)');
  });

  it('handles fractional channels', () => {
    expect(alpha('rgb(1.5,2,3)', 1)).toBe('rgba(1.5,2,3,1)');
  });
});

describe('the two looks', () => {
  it('day has shadows and clouds but no lamps, lit windows or headlights', () => {
    expect(DAY.night).toBe(false);
    expect(DAY.shadow).not.toBeNull();
    expect(DAY.cloud).not.toBeNull();
    expect(DAY.lamp).toBeNull();
    expect(DAY.windowLit).toBeNull();
    expect(DAY.headlights).toBe(false);
  });

  it('night has lamps, lit windows, headlights and thin clouds, but no shadows', () => {
    expect(NIGHT.night).toBe(true);
    expect(NIGHT.shadow).toBeNull();
    expect(NIGHT.cloud?.shadow).toBe(0);
    expect(NIGHT.cloud?.alpha).toBeLessThan(DAY.cloud?.alpha ?? 0);
    expect(NIGHT.lamp).not.toBeNull();
    expect(NIGHT.windowLit).not.toBeNull();
    expect(NIGHT.headlights).toBe(true);
  });

  it('night is darker than day (backdrop)', () => {
    const sum = (c: string): number => {
      const n = Number.parseInt(c.slice(1), 16);
      return ((n >> 16) & 255) + ((n >> 8) & 255) + (n & 255);
    };
    expect(sum(NIGHT.backdrop)).toBeLessThan(sum(DAY.backdrop));
  });

  it('both define every building kind and district', () => {
    for (const look of [DAY, NIGHT]) {
      expect(Object.keys(look.roof).sort()).toEqual(Object.keys(DAY.roof).sort());
      expect(Object.keys(look.district).sort()).toEqual(Object.keys(DAY.district).sort());
    }
  });
});
