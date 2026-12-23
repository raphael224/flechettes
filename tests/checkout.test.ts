import { describe, expect, it } from 'vitest';
import { isDouble, label, points } from '../src/board';
import { checkout } from '../src/checkout';

const show = (n: number, darts = 3, dbl = true) => checkout(n, darts, dbl)?.map(label).join(' ') ?? null;

describe('combinaisons de fin', () => {
  it.each([
    [170, 'T20 T20 BULL'], [167, 'T20 T19 BULL'], [164, 'T20 T18 BULL'], [161, 'T20 T17 BULL'],
    [160, 'T20 T20 D20'], [100, 'T20 D20'], [60, '20 D20'], [50, '10 D20'], [40, 'D20'], [32, 'D16'], [2, 'D1'],
  ])('%i → %s', (n, s) => expect(show(n)).toBe(s));
  it('exactement les restes réputés impossibles sur double', () => {
    const none = Array.from({ length: 180 }, (_, i) => i + 1).filter((n) => !checkout(n, 3, true));
    expect(none).toEqual([1, 159, 162, 163, 165, 166, 168, 169, ...Array.from({ length: 10 }, (_, i) => 171 + i)]);
  });
  it('toute proposition est exacte et respecte la fin choisie', () => {
    for (const dbl of [true, false]) for (const darts of [1, 2, 3]) for (let n = 1; n <= 180; n++) {
      const c = checkout(n, darts, dbl);
      if (!c) continue;
      expect(c.length).toBeLessThanOrEqual(darts);
      expect(c.reduce((a, x) => a + points(x), 0)).toBe(n);
      if (dbl) expect(isDouble(c.at(-1)!)).toBe(true);
    }
  });
  it('tient compte des fléchettes restantes', () => {
    expect(show(50, 1)).toBe('BULL');
    expect(show(100, 1)).toBeNull();
    expect(show(20, 1, false)).toBe('20');
  });
});
