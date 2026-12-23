import { type Dart, type Radii, dartAt, wireDistance } from '../board';

/** Pointe proposée par le modèle, en mm. `changed` : l'image a changé à cet endroit depuis l'analyse précédente. */
export interface Tip { x: number; y: number; score: number; changed: boolean }
export interface Detection { x: number; y: number; dart: Dart; sure: boolean; confidence: number; reason: string }

// Seuils réglés sur 223 volées du jeu de données dartscribe : voir docs/mesures.md.
export const LIMITS = {
  motion: 0.0015, // au-dessus : quelque chose bouge
  settleTicks: 4, // nombre d'images calmes avant d'analyser
  newDart: 0.0004, // plus petite surface changée par une fléchette
  missed: 0.0015, // en dessous, un changement sans pointe est ignoré (reflet, bruit)
  tooMuch: 0.12, // main, joueur ou lumière : ce n'est pas une fléchette
  tip: 0.05, tipSure: 0.3, wireSure: 1, rival: 0.6,
  same: 3, // deux pointes à moins de 3 mm : la même
} as const;

export type Action = 'wait' | 'analyse' | 'blocked';

/** Décide quand analyser, puis ce que l'analyse signifie. Ne connaît ni la caméra ni le jeu. */
export class Tracker {
  /** Fléchettes physiquement dans la cible. */
  known: { x: number; y: number }[] = [];
  /** Fléchettes plantées pendant le tour en cours. */
  inTurn = 0;
  private calm = 0;
  private stillWithDarts = 0;
  private unseen = false; // quelque chose est planté sans que sa pointe ait été vue

  constructor(private radii: Radii) {}

  /** motion : changement depuis l'image précédente ; change : depuis la dernière image analysée. */
  tick(motion: number, change: number): Action {
    this.calm = motion > LIMITS.motion ? 0 : this.calm + 1;
    if (this.calm < LIMITS.settleTicks || change < LIMITS.newDart) return 'wait';
    return change > LIMITS.tooMuch ? 'blocked' : 'analyse';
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
      const cleared = fromEmpty < Math.max(LIMITS.newDart * 2, this.stillWithDarts * 0.3);
      if (cleared && (seen < this.known.length || !this.known.length)) {
        this.known = [];
        this.unseen = false;
        this.stillWithDarts = 0;
        return { ...none, takeout: true };
      }
    }
    const fresh = tips
      .filter((t) => t.score >= LIMITS.tip && t.changed && !this.known.some(near(t, LIMITS.same)))
      .sort((a, b) => b.score - a.score);
    const less = this.known.length > 0 && fromEmpty < this.stillWithDarts * 0.85;
    const best = fresh[0];
    if (!best || (less && best.score < LIMITS.tipSure)) {
      // Moins de matière qu'avant, sans nouvelle pointe : une fléchette est tombée ou est en train d'être retirée.
      if (less) return { ...none, fallen: true };
      if (change < LIMITS.missed) return none;
      this.unseen = true;
      this.stillWithDarts = fromEmpty;
      return { ...none, missed: true };
    }
    this.stillWithDarts = fromEmpty;
    this.known.push({ x: best.x, y: best.y });
    this.inTurn++;
    const wire = wireDistance(best.x, best.y, this.radii);
    const rival = fresh[1] && fresh[1].score > best.score * LIMITS.rival;
    const reason = best.score < LIMITS.tipSure ? 'pointe peu visible' : rival ? 'deux pointes possibles' : wire < LIMITS.wireSure ? 'tout près d’un fil' : '';
    return {
      ...none,
      added: [{ x: best.x, y: best.y, dart: dartAt(best.x, best.y, this.radii), sure: !reason, confidence: best.score, reason }],
    };
  }
}
