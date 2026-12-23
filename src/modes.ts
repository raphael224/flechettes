import { type Dart, isDouble } from './board';
import { CRICKET, type Config, LAST_TARGET, type Mode, targetSector } from './game';

/** Présentation des modes de jeu. `lit` : secteurs allumés sur la petite cible du menu. */
export const MODE_INFO: Record<Mode, { name: string; short: string; rules: string; lit: (d: Dart) => boolean }> = {
  x01: {
    name: '501', short: 'Descendre à zéro',
    rules: 'Chaque fléchette se retire du score. Le premier à zéro pile gagne ; en dessous, le tour est annulé.',
    lit: (d) => d.mult === 3 || d.sector === 25,
  },
  cricket: {
    name: 'Cricket', short: 'Fermer 15 à 20 et le bull',
    rules: 'Touche 3 fois chaque secteur de 15 à 20 et le bull pour les fermer. Un secteur fermé te rapporte des points tant qu’un adversaire ne l’a pas fermé. Gagne qui a tout fermé avec le plus de points.',
    lit: (d) => CRICKET.includes(d.sector as 20),
  },
  clock: {
    name: 'Horloge', short: 'Du 1 au bull, dans l’ordre',
    rules: 'Touche les numéros dans l’ordre, de 1 à 20, puis le bull. Simple, double ou triple : tout compte.',
    lit: (d) => [20, 1, 18, 4, 13, 6].includes(d.sector), // un quart de cadran
  },
  doubles: {
    name: 'Doubles', short: 'S’entraîner à finir',
    rules: 'Touche tous les doubles dans l’ordre, du D1 au D20, puis le bull 50. Le meilleur entraînement pour finir une partie.',
    lit: isDouble,
  },
  shanghai: {
    name: 'Shanghai', short: 'Un numéro par manche',
    rules: 'À la manche 1 on vise le 1, à la manche 2 le 2, etc. Simple, double et triple du numéro dans le même tour : victoire immédiate. Sinon, le meilleur total gagne.',
    lit: (d) => d.sector === 20 || d.sector === 3,
  },
  high: {
    name: 'Score max', short: 'Le plus gros total',
    rules: 'Marque le plus de points possible en un nombre fixe de manches.',
    lit: () => true,
  },
};

export const targetName = (n: number) => (n === LAST_TARGET ? 'BULL' : String(targetSector(n)));

/** Nom complet d'une partie : « 501 · fin sur un double ». */
export function title(c: Config): string {
  if (c.mode === 'x01') return `${c.start} · ${c.doubleOut ? 'fin sur un double' : 'fin simple'}`;
  if (c.mode === 'shanghai' || c.mode === 'high') return `${MODE_INFO[c.mode].name} · ${c.rounds} manches`;
  return MODE_INFO[c.mode].name;
}
export const shortTitle = (c: Config) => (c.mode === 'x01' ? String(c.start) : MODE_INFO[c.mode].name);
