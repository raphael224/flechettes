import { describe, expect, it } from 'vitest';
import { SECTORS, dartAt, label } from '../src/board';

const at = (r: number, deg: number) => {
  const a = (deg * Math.PI) / 180;
  return label(dartAt(r * Math.sin(a), r * Math.cos(a)));
};

describe('score depuis une position en mm', () => {
  it('suit l’ordre officiel des secteurs, dans le sens horaire', () => {
    expect([...SECTORS]).toEqual([20, 1, 18, 4, 13, 6, 10, 15, 2, 17, 3, 19, 7, 16, 8, 11, 14, 9, 12, 5]);
    SECTORS.forEach((s, i) => {
      for (const off of [-8.9, 0, 8.9]) {
        expect(at(50, i * 18 + off)).toBe(`${s}`);
        expect(at(103, i * 18 + off)).toBe(`T${s}`);
        expect(at(130, i * 18 + off)).toBe(`${s}`);
        expect(at(166, i * 18 + off)).toBe(`D${s}`);
        expect(at(171, i * 18 + off)).toBe('0');
      }
    });
  });
  it('place 6 à droite, 3 en bas, 11 à gauche', () => {
    expect(label(dartAt(130, 0))).toBe('6');
    expect(label(dartAt(0, -130))).toBe('3');
    expect(label(dartAt(-130, 0))).toBe('11');
  });
  it.each([
    [0, 'BULL'], [6.3, 'BULL'], [6.4, '25'], [15.8, '25'], [16, '20'], [98.9, '20'], [99.1, 'T20'],
    [106.9, 'T20'], [107.1, '20'], [161.9, '20'], [162.1, 'D20'], [169.9, 'D20'], [170.1, '0'],
  ])('à %f mm du centre → %s', (r, expected) => expect(at(r, 0)).toBe(expected));
  it('refuse une position invalide au lieu d’inventer un score', () => expect(() => dartAt(NaN, 0)).toThrow());
});
