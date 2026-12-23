import { type Dart, isDouble, isValidDart, points } from './board';

export interface Config { start: 301 | 501; doubleOut: boolean; players: string[] }
/** L'état se limite aux fléchettes lancées : tout le reste (scores, bust, stats) en est recalculé. */
export interface Game { config: Config; turns: Dart[][] }

export type Outcome = 'open' | 'full' | 'bust' | 'win';
export interface TurnResult { before: number; after: number; scored: number; used: number; outcome: Outcome }

export function newGame(config: Config): Game {
  const players = config.players.map((p, i) => p.trim() || `Joueur ${i + 1}`);
  if (players.length < 1 || players.length > 8) throw new Error('Il faut de 1 à 8 joueurs');
  return { config: { ...config, players }, turns: [[]] };
}

/** Évalue un tour. Les fléchettes situées après un bust ou une victoire sont ignorées (used). */
export function evaluate(before: number, darts: Dart[], doubleOut: boolean): TurnResult {
  let left = before;
  for (const [i, d] of darts.entries()) {
    left -= points(d);
    const used = i + 1;
    if (left === 0 && (!doubleOut || isDouble(d))) return { before, after: 0, scored: before, used, outcome: 'win' };
    if (left <= 0 || (doubleOut && left === 1)) return { before, after: before, scored: 0, used, outcome: 'bust' };
  }
  return { before, after: left, scored: before - left, used: darts.length, outcome: darts.length >= 3 ? 'full' : 'open' };
}

export interface PlayerStats { name: string; left: number; turns: number; average: number; best: number; count180: number }
export interface View { current: number; turn: TurnResult; darts: Dart[]; players: PlayerStats[]; winner: number | null }

export function view(g: Game): View {
  const n = g.config.players.length;
  const left = g.config.players.map(() => g.config.start as number);
  const results: TurnResult[][] = left.map(() => []);
  let turn!: TurnResult;
  g.turns.forEach((darts, i) => {
    turn = evaluate(left[i % n]!, darts, g.config.doubleOut);
    left[i % n] = turn.after;
    // Le tour en cours ne compte dans les statistiques qu'une fois terminé.
    if (i < g.turns.length - 1 || turn.outcome !== 'open') results[i % n]!.push(turn);
  });
  const current = (g.turns.length - 1) % n;
  return {
    current, turn, darts: g.turns.at(-1)!,
    winner: turn.outcome === 'win' ? current : null,
    players: g.config.players.map((name, p) => {
      const scores = results[p]!.map((r) => r.scored);
      const total = scores.reduce((a, b) => a + b, 0);
      return {
        name, left: left[p]!, turns: scores.length,
        average: scores.length ? total / scores.length : 0,
        best: Math.max(0, ...scores),
        count180: scores.filter((s) => s === 180).length,
      };
    }),
  };
}

const withTurn = (g: Game, darts: Dart[]): Game => ({ ...g, turns: [...g.turns.slice(0, -1), darts] });

/** Ajoute une fléchette. Sans effet si le tour est déjà terminé. */
export function addDart(g: Game, d: Dart): Game {
  if (!isValidDart(d)) throw new Error('Fléchette invalide');
  const v = view(g);
  return v.turn.outcome === 'open' ? withTurn(g, [...v.darts, d]) : g;
}

/** Remplace une fléchette du tour en cours. */
export function correctDart(g: Game, index: number, d: Dart): Game {
  if (!isValidDart(d)) throw new Error('Fléchette invalide');
  const darts = g.turns.at(-1)!;
  if (!(index in darts)) return g;
  return withTurn(g, darts.map((old, i) => (i === index ? d : old)));
}

/** Passe au joueur suivant ; les fléchettes non lancées comptent 0. */
export function nextPlayer(g: Game): Game {
  return view(g).winner === null ? { ...g, turns: [...g.turns, []] } : g;
}

/** Annule la dernière action : une fléchette ou, si le tour est vide, le passage au joueur suivant. */
export function undo(g: Game): Game {
  const darts = g.turns.at(-1)!;
  if (darts.length) return withTurn(g, darts.slice(0, -1));
  return g.turns.length > 1 ? { ...g, turns: g.turns.slice(0, -1) } : g;
}

/** Relit une partie sauvegardée ; renvoie null si elle est absente ou abîmée. */
export function parseGame(json: string | null): Game | null {
  try {
    const g = JSON.parse(json ?? 'null') as Game | null;
    if (!g || ![301, 501].includes(g.config.start) || typeof g.config.doubleOut !== 'boolean') return null;
    const p = g.config.players;
    if (!Array.isArray(p) || p.length < 1 || p.length > 8 || !p.every((s) => typeof s === 'string')) return null;
    if (!Array.isArray(g.turns) || !g.turns.length) return null;
    return g.turns.every((t) => Array.isArray(t) && t.length <= 3 && t.every(isValidDart)) ? g : null;
  } catch {
    return null;
  }
}
