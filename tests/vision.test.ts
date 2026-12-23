import { describe, expect, it } from 'vitest';
import { RADII, dartAt, label, wireDistance } from '../src/board';
import {
  type Crossing, boardSquare, defaultCalibration, drift, fitBoard, flatness, fromHandles, fromZone, handlePoints, parseCalibration, polar, rotate,
} from '../src/vision/calibration';
import { type Mat3, apply, homography, invert, mul } from '../src/vision/geometry';
import { SIDE, compare, toGray, warp } from '../src/vision/motion';
import { Stillness, average, locate } from '../src/vision/tracker';

/** Cible vue de biais : mm → image, avec perspective. */
const view = (tilt: number, roll: number): Mat3 => {
  const a = (roll * Math.PI) / 180;
  return mul([0.0022, 0, 0.5, 0, -0.0022, 0.5, tilt, tilt / 3, 1], [Math.cos(a), -Math.sin(a), 0, Math.sin(a), Math.cos(a), 0, 0, 0, 1]);
};
const real = { ...RADII, doubleIn: 160.4, trebleOut: 106.1, trebleIn: 96.5 };
const crossings = (m: Mat3, noise = 0, skip = (_: number) => false): Crossing[] => {
  const out: Crossing[] = [{ x: apply(m, [0, 0])[0], y: apply(m, [0, 0])[1], kind: 0, score: 1 }];
  [170, real.doubleIn, real.trebleOut, real.trebleIn].forEach((r, k) => {
    for (let i = 0; i < 20; i++) {
      if (skip(i + k)) continue;
      const [x, y] = apply(m, polar(r, i * 18 + 9));
      out.push({ x: x + noise * Math.sin(i * 7 + k), y: y + noise * Math.cos(i * 5 + k), kind: k + 1, score: 0.9 });
    }
  });
  return out;
};

describe('homographie', () => {
  it('retrouve une transformation, et refuse des points alignés', () => {
    const m = view(0.0006, 4);
    const src = [[-100, 50], [120, 80], [90, -130], [-60, -110], [10, 20]].map(([x, y]) => [x!, y!] as [number, number]);
    const h = homography(src.map((p) => apply(m, p)), src)!;
    src.forEach((p) => apply(h, apply(m, p)).forEach((v, i) => expect(v).toBeCloseTo(p[i]!, 5)));
    expect(homography([[0, 0], [1, 1], [2, 2], [3, 3]], src.slice(0, 4))).toBeNull();
  });
});

describe('calibration', () => {
  it.each([[0, 0], [0.0008, 5], [-0.0012, -7], [0.0015, 3]])('cale la grille à moins de 0,5 mm (biais %f, rotation %f°)', (tilt, roll) => {
    const m = view(tilt, roll);
    const c = fitBoard(crossings(m, 0.0004, (i) => i % 6 === 0))!;
    // L'orientation est donnée au secteur près par un autre modèle : on ne compare que modulo 18°.
    const errors = Array.from({ length: 20 }, (_, k) => drift({ ...c, h: rotate(c.h, k) }, { ...c, h: invert(m) }));
    expect(Math.min(...errors)).toBeLessThan(0.5);
    expect(c.radii.trebleIn).toBeCloseTo(96.5, 0);
    expect(c.radii.doubleIn).toBeCloseTo(160.4, 0);
  });
  it('ne prétend pas avoir trouvé la cible sans assez de points', () => {
    expect(fitBoard([])).toBeNull();
    expect(fitBoard(crossings(view(0, 0)).slice(0, 7))).toBeNull();
  });
  it('tourne la numérotation d’un secteur', () => {
    const c = { ...defaultCalibration(), h: rotate(defaultCalibration().h, 1) };
    const top = apply(c.h, [0.5, 0.25]);
    expect(label(dartAt(...top))).toBe('5'); // le 20 est passé un cran à droite
  });
  it('retrouve la même grille à partir d’une zone zoomée et décentrée', () => {
    const m = view(0.0015, 3);
    const z = { x: 0.1, y: -0.05, size: 0.6 };
    const all = crossings(m);
    const zoomed = all.map((p) => ({ ...p, x: (p.x - z.x) / z.size, y: (p.y - z.y) / z.size }));
    expect(drift(fitBoard(all)!, fromZone(fitBoard(zoomed)!, z))).toBeLessThan(0.01);
  });
  it('mesure l’angle de prise de vue', () => {
    expect(flatness(defaultCalibration())).toBeCloseTo(1, 5);
    const side = { ...defaultCalibration(), h: mul([2, 0, 0, 0, 1, 0, 0, 0, 1], defaultCalibration().h) };
    expect(flatness(side)).toBeCloseTo(0.5, 2);
  });
  it('se règle avec les 4 repères et se relit après sauvegarde', () => {
    const c = { ...defaultCalibration(), h: invert(view(0.001, 5)) };
    const again = fromHandles(handlePoints(c), c.radii)!;
    expect(drift(c, again)).toBeLessThan(1e-6);
    expect(parseCalibration(JSON.stringify(c))).toEqual(c);
    expect(parseCalibration('{"h":[1]}')).toBeNull();
    expect(boardSquare(defaultCalibration()).size).toBeCloseTo(0.884, 3);
  });
});

describe('comparaison d’images', () => {
  const image = (f: (x: number, y: number) => number) => {
    const d = new Uint8ClampedArray(SIDE * SIDE * 4);
    for (let i = 0; i < SIDE * SIDE; i++) d.fill(f(i % SIDE, Math.floor(i / SIDE)), i * 4, i * 4 + 3);
    return toGray(d);
  };
  const plain = image((x) => 60 + (x % 50));
  it('ignore un changement global de lumière', () => expect(compare(plain, image((x) => 90 + (x % 50))).ratio).toBe(0));
  it('ignore une cible qui tremble', () => {
    const board = (dx: number, dy: number) => image((x, y) => 120 + 90 * Math.sin((x + dx) / 9) * Math.sin((y + dy) / 11));
    const a = board(0, 0);
    const b = board(1.6, -1.2);
    const c = compare(a, b);
    expect(c.ratio).toBeLessThan(0.0002);
    expect(c.shift).toBeCloseTo(2, 0);
    // toB replace b sur a : les deux images se superposent (hors bords)
    const back = warp(b, SIDE, 1, c.toB);
    let worst = 0;
    for (let y = 20; y < 380; y++) for (let x = 20; x < 380; x++) worst = Math.max(worst, Math.abs(back[y * SIDE + x]! - a[y * SIDE + x]!));
    expect(worst).toBeLessThan(4);
  });
  it('voit un petit objet et le situe', () => {
    const c = compare(plain, image((x, y) => (x > 100 && x < 110 && y > 200 && y < 230 ? 250 : 60 + (x % 50))));
    expect(c.ratio).toBeGreaterThan(0.001);
    expect(c.mask[215 * SIDE + 105]).toBe(1);
    expect(c.mask[215 * SIDE + 280]).toBe(0);
  });
});

describe('suivi des fléchettes', () => {
  const T20 = polar(103, 0);
  /** Carte de probabilité centrée sur un point de la cible (mm), échelle 442 mm pour la zone. */
  const toBoard = ([x, y]: [number, number]): [number, number] => [(x - 0.5) * 442, (0.5 - y) * 442];
  const spot = ([x, y]: [number, number], p: number) => {
    const u = x / 442 + 0.5;
    const v = 0.5 - y / 442;
    const cells = [];
    for (let i = 0; i < 256; i++) for (let j = 0; j < 256; j++) {
      const cx = (i + 0.5) / 256;
      const cy = (j + 0.5) / 256;
      const w = Math.exp(-(((cx - u) * 256) ** 2 + ((cy - v) * 256) ** 2) / 1.62) / 5.09;
      if (w * p > 0.002) cells.push({ x: cx, y: cy, p: w * p });
    }
    return cells;
  };
  it('attend le calme, ignore une main, et finit par analyser une image jamais calme', () => {
    const t = new Stillness();
    expect([t.tick(0.05, 0.05), t.tick(0, 0.01), t.tick(0, 0.01), t.tick(0, 0.01)]).toEqual(['wait', 'wait', 'wait', 'analyse']);
    expect(t.tick(0, 0)).toBe('wait');
    expect(t.tick(0, 0.4)).toBe('blocked');
    const all = Array.from({ length: 14 }, () => t.tick(0.01, 0.01));
    expect(all.at(-1)).toBe('analyse');
    expect(all.slice(0, -1).every((a) => a === 'wait')).toBe(true);
  });
  it('place la pointe au dixième de millimètre près', () => {
    const d = locate({ cells: spot(T20, 0.95), none: 0 }, toBoard, RADII)!;
    expect(label(d.dart)).toBe('T20');
    expect(d.sure).toBe(true);
    expect(Math.hypot(d.x - T20[0], d.y - T20[1])).toBeLessThan(0.2);
  });
  it('choisit le plus probable et signale le doute', () => {
    const d = locate({ cells: [...spot(T20, 0.55), ...spot(polar(130, -18), 0.35)], none: 0 }, toBoard, RADII)!;
    expect(label(d.dart)).toBe('T20');
    expect(d.sure).toBe(false);
    expect(d.others.map(label)).toContain('5');
    expect(locate({ cells: [], none: 1 }, toBoard, RADII)).toBeNull();
  });
  it('signale une pointe au ras d’un fil', () => {
    const d = locate({ cells: spot(polar(107.2, 0), 0.98), none: 0 }, toBoard, RADII)!;
    expect(d.sure).toBe(false);
    expect(d.others.map(label)).toContain(label(d.dart) === 'T20' ? '20' : 'T20');
  });
  it('fait la moyenne de plusieurs analyses', () => {
    const m = average([{ cells: spot(T20, 0.8), none: 0.2 }, { cells: [], none: 1 }]);
    expect(m.none).toBeCloseTo(0.6, 5);
    expect(m.cells.reduce((s, c) => s + c.p, 0)).toBeCloseTo(0.4, 1);
  });
  it('mesure la distance au fil', () => {
    expect(wireDistance(0, 103)).toBeCloseTo(4, 5);
    expect(wireDistance(...polar(130, 9))).toBeCloseTo(0, 5);
  });
});
