import { describe, expect, it } from 'vitest';
import { RADII, dartAt, label, wireDistance } from '../src/board';
import {
  type Crossing, boardSquare, defaultCalibration, drift, fitBoard, flatness, fromHandles, fromZone, handlePoints, parseCalibration, polar, rotate,
} from '../src/vision/calibration';
import { type Mat3, apply, homography, invert, mul } from '../src/vision/geometry';
import { SIDE, changedNear, compare, toGray } from '../src/vision/motion';
import { Tracker, fuse } from '../src/vision/tracker';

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
    expect(compare(board(0, 0), board(1.6, -1.2)).ratio).toBeLessThan(0.0002);
  });
  it('voit un petit objet et le situe', () => {
    const c = compare(plain, image((x, y) => (x > 100 && x < 110 && y > 200 && y < 230 ? 250 : 60 + (x % 50))));
    expect(c.ratio).toBeGreaterThan(0.001);
    expect(changedNear(c.mask, 0.26, 0.54, 0.02)).toBe(true);
    expect(changedNear(c.mask, 0.7, 0.54, 0.05)).toBe(false);
  });
});

describe('suivi des fléchettes', () => {
  const tip = (x: number, y: number, score = 0.9, changed = true) => ({ x, y, score, changed });
  const T20 = polar(103, 0);
  const S5 = polar(130, -18);
  it('attend le calme avant d’analyser, et ignore une main', () => {
    const t = new Tracker(RADII);
    expect([t.tick(0.05, 0.05), t.tick(0, 0.01), t.tick(0, 0.01), t.tick(0, 0.01)]).toEqual(['wait', 'wait', 'wait', 'analyse']);
    expect(t.tick(0, 0)).toBe('wait');
    expect(t.tick(0, 0.4)).toBe('blocked');
  });
  it('finit par analyser même si l’image n’est jamais calme', () => {
    const t = new Tracker(RADII);
    const all = Array.from({ length: 14 }, () => t.tick(0.01, 0.01));
    expect(all.at(-1)).toBe('analyse');
    expect(all.slice(0, -1).every((a) => a === 'wait')).toBe(true);
  });
  it('préfère la nouvelle fléchette à un vieux trou voisin', () => {
    const t = new Tracker(RADII);
    t.holes = [tip(...S5, 0.4)];
    expect(label(t.choose([tip(...S5, 0.45), tip(...T20, 0.35)])!.best && dartAt(t.choose([tip(...S5, 0.45), tip(...T20, 0.35)])!.best.x, t.choose([tip(...S5, 0.45), tip(...T20, 0.35)])!.best.y))).toBe('T20');
  });
  it('réunit plusieurs analyses de la même scène', () => {
    const f = fuse([[tip(0, 100, 0.2), tip(50, 0, 0.3)], [tip(1, 100, 0.4)], [tip(0, 101, 0.3)]]).sort((a, b) => b.score - a.score);
    expect(f).toHaveLength(2);
    expect(f[0]!.score).toBeCloseTo(0.3, 5);
    expect(f[1]!.score).toBeCloseTo(0.1, 5);
  });
  it('ne compte chaque fléchette qu’une fois, puis voit le retrait', () => {
    const t = new Tracker(RADII);
    const a = t.analyse([tip(...T20)], 0.01, 0.01);
    expect(a.added.map((d) => [label(d.dart), d.sure])).toEqual([['T20', true]]);
    const b = t.analyse([tip(T20[0] + 1, T20[1]), tip(...S5)], 0.02, 0.01);
    expect(b.added.map((d) => label(d.dart))).toEqual(['5']);
    expect(t.inTurn).toBe(2);
    expect(t.analyse([], 0.0002, 0.02).takeout).toBe(true);
    expect(t.known).toEqual([]);
  });
  it('ignore un vieux trou : aucun changement à cet endroit', () => {
    const r = new Tracker(RADII).analyse([tip(...S5, 0.95, false), tip(...T20, 0.5)], 0.01, 0.01);
    expect(label(r.added[0]!.dart)).toBe('T20');
  });
  it('demande confirmation quand il y a un doute', () => {
    const sure = (...tips: ReturnType<typeof tip>[]) => new Tracker(RADII).analyse(tips, 0.01, 0.01).added[0]!.sure;
    expect(sure(tip(...T20, 0.15))).toBe(false);
    expect(sure(tip(...T20, 0.9), tip(...S5, 0.8))).toBe(false);
    expect(sure(tip(...polar(98.6, 0)))).toBe(false);
    expect(sure(tip(...T20, 0.9), tip(...S5, 0.2))).toBe(true);
  });
  it('signale une fléchette invisible au lieu d’inventer', () => {
    const t = new Tracker(RADII);
    expect(t.analyse([], 0.01, 0.01)).toMatchObject({ added: [], missed: true });
    expect(t.analyse([], 0.0001, 0.01).takeout).toBe(true);
    expect(new Tracker(RADII).analyse([], 0.0006, 0.0006).missed).toBe(false);
  });
  it('ne prend pas une fléchette tombée pour un retrait complet', () => {
    const t = new Tracker(RADII);
    t.analyse([tip(...T20)], 0.01, 0.01);
    t.analyse([tip(...T20), tip(...S5)], 0.02, 0.01);
    expect(t.analyse([tip(...T20)], 0.01, 0.01)).toMatchObject({ fallen: true, takeout: false });
  });
  it('mesure la distance au fil', () => {
    expect(wireDistance(0, 103)).toBeCloseTo(4, 5);
    expect(wireDistance(...polar(130, 9))).toBeCloseTo(0, 5);
  });
});
