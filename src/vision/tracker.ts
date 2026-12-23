import { type Dart, type Radii, dartAt, label, wireDistance } from '../board';
import type { P } from './geometry';

/** Case de la carte de probabilité « la pointe de la nouvelle fléchette est ici » (coordonnées 0..1). */
export interface Cell { x: number; y: number; p: number }
/** Sortie du modèle avant/après. `none` : probabilité qu'il n'y ait pas de nouvelle fléchette. */
export interface Heat { cells: Cell[]; none: number }
export interface Detection {
  x: number; y: number; dart: Dart; sure: boolean;
  /** Même position, à l'image (0..1). */ at: P;
  /** Probabilité du score retenu. */ confidence: number;
  /** Autres scores possibles, du plus au moins probable. */ others: Dart[];
}

export const LIMITS = {
  // Mesuré avec la cible qui tremble : immobile ≤ 0,0002 ; une fléchette ≥ 0,0003, 0,004 en général.
  motion: 0.0008, // au-dessus : quelque chose bouge
  settleTicks: 3, // nombre d'images calmes avant d'analyser
  restlessTicks: 14, // l'image ne se calme jamais tout à fait : on analyse quand même
  newDart: 0.00028, // plus petite surface changée par une fléchette
  tooMuch: 0.12, // main, joueur ou lumière : ce n'est pas une fléchette
  sure: 0.6, // au-dessous, le score est compté mais signalé « pas sûr »
} as const;

/** Décide quand l'image mérite une analyse. */
export class Stillness {
  private calm = 0;
  private waited = 0;

  /** motion : changement depuis l'image précédente ; change : depuis la dernière image analysée. */
  tick(motion: number, change: number): 'wait' | 'analyse' | 'blocked' {
    this.calm = motion > LIMITS.motion ? 0 : this.calm + 1;
    if (change < LIMITS.newDart) { this.waited = 0; return 'wait'; }
    this.waited++;
    if (this.calm < LIMITS.settleTicks && this.waited < LIMITS.restlessTicks) return 'wait';
    this.waited = 0;
    return change > LIMITS.tooMuch ? 'blocked' : 'analyse';
  }
}

/** Moyenne de plusieurs analyses de la même scène. */
export function average(looks: Heat[]): Heat {
  const all = new Map<string, Cell>();
  for (const { cells } of looks) {
    for (const c of cells) {
      const key = `${c.x},${c.y}`;
      const old = all.get(key);
      all.set(key, { ...c, p: (old?.p ?? 0) + c.p / looks.length });
    }
  }
  return { cells: [...all.values()], none: looks.reduce((s, l) => s + l.none, 0) / looks.length };
}

/** Carte de probabilité → position de la pointe et score le plus probable. */
export function locate({ cells }: Heat, toBoard: (p: P) => P, radii: Radii, spread = 4 / 256): Detection | null {
  let mass = 0;
  let near: Cell[] = [];
  for (const c of cells) {
    const group = cells.filter((d) => Math.abs(d.x - c.x) <= spread && Math.abs(d.y - c.y) <= spread);
    const m = group.reduce((s, d) => s + d.p, 0);
    if (m > mass) { mass = m; near = group; }
  }
  if (!mass) return null;
  const centre: P = [near.reduce((s, c) => s + c.x * c.p, 0) / mass, near.reduce((s, c) => s + c.y * c.p, 0) / mass];
  const [x, y] = toBoard(centre);
  const dart = dartAt(x, y, radii);
  // Le doute vient de deux choses : une autre pointe possible ailleurs, ou un fil tout proche.
  const chances = new Map<string, { dart: Dart; p: number }>();
  for (const c of cells) {
    const d = dartAt(...toBoard([c.x, c.y]), radii);
    const old = chances.get(label(d));
    chances.set(label(d), { dart: d, p: (old?.p ?? 0) + c.p });
  }
  const others = [...chances.values()].filter((c) => label(c.dart) !== label(dart) && c.p > 0.02).sort((a, b) => b.p - a.p);
  const wire = wireDistance(x, y, radii);
  const confidence = mass * Math.min(1, 0.5 + wire / 2);
  return { x, y, at: centre, dart, sure: confidence >= LIMITS.sure, confidence, others: others.slice(0, 2).map((c) => c.dart) };
}
