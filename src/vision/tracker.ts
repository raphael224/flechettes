import { type Dart, type Radii, dartAt, wireDistance } from '../board';

/** Pointe proposée par le modèle, en mm. `changed` : l'image a changé à cet endroit depuis l'analyse précédente. */
export interface Tip { x: number; y: number; score: number; changed: boolean }
export interface Detection { x: number; y: number; dart: Dart; sure: boolean; confidence: number; reason: string }

// Seuils réglés sur 223 volées du jeu de données dartscribe : voir docs/mesures.md.
export const LIMITS = {
  // Mesuré avec la cible qui tremble : immobile ≤ 0,0002 ; une fléchette ≥ 0,0003, 0,004 en général.
  motion: 0.0008, // au-dessus : quelque chose bouge
  settleTicks: 3, // nombre d'images calmes avant d'analyser
  restlessTicks: 14, // l'image ne se calme jamais tout à fait : on analyse quand même
  newDart: 0.00028, // plus petite surface changée par une fléchette
  missed: 0.0008, // en dessous, un changement sans pointe est ignoré (reflet, bruit)
  tooMuch: 0.12, // main, joueur ou lumière : ce n'est pas une fléchette
  tip: 0.05, // pointe crédible
  faint: 0.015, // pointe très peu visible : seulement s'il n'y a pas mieux
  tipSure: 0.3, wireSure: 1, rival: 0.6,
  same: 3, // deux pointes à moins de 3 mm : la même
} as const;

export type Action = 'wait' | 'analyse' | 'blocked';

/** Décide quand analyser, puis ce que l'analyse signifie. Ne connaît ni la caméra ni le jeu. */
export class Tracker {
  /** Fléchettes physiquement dans la cible. */
  known: { x: number; y: number }[] = [];
  /** Fléchettes plantées pendant le tour en cours. */
  inTurn = 0;
  /** Vieux trous pris pour des pointes sur la cible vide. */
  holes: Tip[] = [];
  private calm = 0;
  private waited = 0;
  private stillWithDarts = 0;
  private unseen = false; // quelque chose est planté sans que sa pointe ait été vue

  constructor(private radii: Radii) {}

  /** motion : changement depuis l'image précédente ; change : depuis la dernière image analysée. */
  tick(motion: number, change: number): Action {
    this.calm = motion > LIMITS.motion ? 0 : this.calm + 1;
    if (change < LIMITS.newDart) { this.waited = 0; return 'wait'; }
    this.waited++;
    if (this.calm < LIMITS.settleTicks && this.waited < LIMITS.restlessTicks) return 'wait';
    this.waited = 0;
    return change > LIMITS.tooMuch ? 'blocked' : 'analyse';
  }

  /** Meilleure nouvelle pointe et raison d'en douter ('' si elle est sûre). Ne modifie rien. */
  choose(tips: Tip[]): { best: Tip; reason: string } | null {
    const fresh = tips
      .filter((t) => t.changed && !this.known.some((k) => Math.hypot(k.x - t.x, k.y - t.y) < LIMITS.same))
      .map((t) => {
        const hole = Math.max(0, ...this.holes.filter((h) => Math.hypot(h.x - t.x, h.y - t.y) < LIMITS.same).map((h) => h.score));
        return { ...t, score: t.score - hole * 0.8 };
      })
      .filter((t) => t.score >= LIMITS.faint)
      .sort((x, y) => y.score - x.score);
    const best = fresh[0];
    if (!best) return null;
    const rival = fresh[1] && fresh[1].score > best.score * LIMITS.rival;
    const reason = best.score < LIMITS.tipSure ? 'pointe peu visible' : rival ? 'deux pointes possibles'
      : wireDistance(best.x, best.y, this.radii) < LIMITS.wireSure ? 'tout près d’un fil' : '';
    return { best, reason };
  }

  newTurn() { this.inTurn = 0; }

  /**
   * fromEmpty : différence avec la cible vide. Renvoie les nouvelles fléchettes, ou `takeout`
   * quand elles ont toutes été retirées. `missed` : quelque chose a changé mais aucune pointe n'est visible.
   */
  analyse(tips: Tip[], fromEmpty: number, change: number): { added: Detection[]; takeout: boolean; missed: boolean; fallen: boolean } {
    const near = (a: { x: number; y: number }, d: number) => (b: { x: number; y: number }) => Math.hypot(a.x - b.x, a.y - b.y) < d;
    const none = { added: [], takeout: false, missed: false, fallen: false };
    if (this.known.length || this.unseen) {
      const seen = this.known.filter((k) => tips.some((t) => t.score >= LIMITS.tip && near(k, 8)(t))).length;
      const cleared = fromEmpty < Math.max(LIMITS.newDart * 2, this.stillWithDarts * 0.3)
        || (this.known.length > 0 && !seen && fromEmpty < this.stillWithDarts * 0.6);
      if (cleared && (seen < this.known.length || !this.known.length)) {
        this.known = [];
        this.unseen = false;
        this.stillWithDarts = 0;
        return { ...none, takeout: true };
      }
    }
    const choice = this.choose(tips);
    const less = this.known.length > 0 && fromEmpty < this.stillWithDarts * 0.85;
    if (!choice || (less && choice.best.score < LIMITS.tipSure)) {
      // Moins de matière qu'avant, sans nouvelle pointe : une fléchette est tombée ou est en train d'être retirée.
      if (less) return { ...none, fallen: true };
      if (change < LIMITS.missed) return none;
      this.unseen = true;
      this.stillWithDarts = fromEmpty;
      return { ...none, missed: true };
    }
    const { best, reason } = choice;
    this.stillWithDarts = fromEmpty;
    this.known.push({ x: best.x, y: best.y });
    this.inTurn++;
    return {
      ...none,
      added: [{ x: best.x, y: best.y, dart: dartAt(best.x, best.y, this.radii), sure: !reason, confidence: best.score, reason }],
    };
  }
}

/** Réunit plusieurs analyses de la même scène : position moyenne, confiance moyenne (0 quand la pointe n'est pas vue). */
export function fuse(looks: Tip[][]): Tip[] {
  const groups: Tip[][] = [];
  for (const look of looks) {
    for (const t of look) {
      const g = groups.find((o) => Math.hypot(o[0]!.x - t.x, o[0]!.y - t.y) < 4 && !look.some((u) => u !== t && o.includes(u)));
      if (g) g.push(t); else groups.push([t]);
    }
  }
  return groups.map((g) => {
    const w = g.reduce((s, t) => s + t.score, 0);
    return {
      x: g.reduce((s, t) => s + t.x * t.score, 0) / w, y: g.reduce((s, t) => s + t.y * t.score, 0) / w,
      score: w / looks.length, changed: g.some((t) => t.changed),
    };
  });
}
