import { type Dart, isDouble, isValidDart, points } from './board';

export type Mode = 'x01' | 'cricket' | 'clock' | 'doubles' | 'shanghai' | 'high';
export const MODES: readonly Mode[] = ['x01', 'cricket', 'clock', 'doubles', 'shanghai', 'high'];
export const STARTS = [301, 501, 701] as const;
/** Nombre de manches proposé par les modes qui en ont. */
export const ROUNDS = { shanghai: [7, 10, 20], high: [5, 10, 15] } as const;

export interface Config {
  mode: Mode;
  /** 301/501/701 seulement. */ start: (typeof STARTS)[number];
  /** 301/501/701 seulement. */ doubleOut: boolean;
  /** Shanghai et Score max seulement. */ rounds: number;
  players: string[];
}
/** L'état se limite aux fléchettes lancées : tout le reste (scores, bust, stats) en est recalculé. */
export interface Game { config: Config; turns: Dart[][] }

export type Outcome = 'open' | 'full' | 'bust' | 'win';
/** `scored` : points du tour ; `hits` : secteurs visés touchés (marques au cricket) ; `used` : fléchettes prises en compte. */
export interface TurnResult { before: number; after: number; scored: number; hits: number; used: number; outcome: Outcome }

export const newConfig = (mode: Mode, players: string[] = ['', '']): Config =>
  ({ mode, start: 501, doubleOut: true, rounds: mode === 'high' ? 10 : 7, players });

export function newGame(config: Config): Game {
  const players = config.players.map((p, i) => p.trim() || `Joueur ${i + 1}`);
  if (players.length < 1 || players.length > 8) throw new Error('Il faut de 1 à 8 joueurs');
  return { config: { ...config, players }, turns: [[]] };
}

/** Revanche : même partie, le joueur suivant commence. */
export const rematch = (g: Game): Game => {
  const [first, ...rest] = g.config.players;
  return newGame({ ...g.config, players: [...rest, first!] });
};

/** Évalue un tour de 301/501/701. Les fléchettes situées après un bust ou une victoire sont ignorées (used). */
export function evaluate(before: number, darts: Dart[], doubleOut: boolean): TurnResult {
  let left = before;
  for (const [i, d] of darts.entries()) {
    left -= points(d);
    const used = i + 1;
    if (left === 0 && (!doubleOut || isDouble(d))) return { before, after: 0, scored: before, hits: 0, used, outcome: 'win' };
    if (left <= 0 || (doubleOut && left === 1)) return { before, after: before, scored: 0, hits: 0, used, outcome: 'bust' };
  }
  return { before, after: left, scored: before - left, hits: 0, used: darts.length, outcome: darts.length >= 3 ? 'full' : 'open' };
}

/** Secteurs du cricket, dans l'ordre d'affichage. */
export const CRICKET = [20, 19, 18, 17, 16, 15, 25] as const;
/** Tour de l'horloge et Doubles : 21 cibles, la dernière est le bull. */
export const LAST_TARGET = 21;
/** Secteur correspondant à la cible n° 1 à 21. */
export const targetSector = (n: number) => (n === LAST_TARGET ? 25 : n);

interface State {
  /** Reste (301…), cible en cours (horloge, doubles) ou points (autres modes). */ score: number;
  /** Cricket : 0 à 3 marques par secteur. */ marks: number[];
}

/** Joue le tour du joueur `p` et met à jour son état. */
function play(states: State[], p: number, darts: Dart[], c: Config, round: number): TurnResult {
  const me = states[p]!;
  const before = me.score;
  if (c.mode === 'x01') {
    const r = evaluate(before, darts, c.doubleOut);
    me.score = r.after;
    return r;
  }
  let hits = 0;
  let used = 0;
  let won = false;
  const rings = new Set<number>(); // Shanghai : simple, double et triple du même numéro
  for (const d of darts) {
    used++;
    if (c.mode === 'high') me.score += points(d);
    else if (c.mode === 'shanghai') {
      if (d.sector === round) { me.score += points(d); hits++; rings.add(d.mult); }
      won = rings.size === 3;
    } else if (c.mode === 'cricket') {
      const k = CRICKET.indexOf(d.sector as 20);
      if (k >= 0) {
        const open = states.some((s, i) => i !== p && s.marks[k]! < 3);
        const total = me.marks[k]! + d.mult;
        const extra = Math.max(0, total - 3);
        hits += open ? d.mult : d.mult - extra;
        me.marks[k] = Math.min(3, total);
        if (open) me.score += extra * d.sector;
      }
      won = me.marks.every((m) => m === 3) && states.every((s) => s.score <= me.score);
    } else if (d.sector === targetSector(me.score) && (c.mode === 'clock' || isDouble(d))) {
      hits++;
      won = me.score === LAST_TARGET;
      if (!won) me.score++;
    }
    if (won) break;
  }
  const scored = c.mode === 'clock' || c.mode === 'doubles' ? 0 : me.score - before;
  return { before, after: me.score, scored, hits, used, outcome: won ? 'win' : darts.length >= 3 ? 'full' : 'open' };
}

export interface PlayerStats {
  name: string; left: number; marks: number[];
  /** Tours terminés. */ turns: number;
  /** Fléchettes lancées pendant ces tours. */ darts: number;
  hits: number; average: number; best: number; count180: number;
}
export interface View {
  current: number; turn: TurnResult; darts: Dart[]; players: PlayerStats[];
  /** Numéro de manche, à partir de 1. */ round: number;
  over: boolean;
  /** Gagnants ; plusieurs en cas d'égalité, vide tant que la partie n'est pas finie. */ winners: number[];
}

/** Nombre total de tours, pour les modes qui en ont un. */
const lastTurn = ({ mode, rounds, players }: Config) => (mode === 'shanghai' || mode === 'high' ? rounds * players.length : Infinity);

export function view(g: Game): View {
  const n = g.config.players.length;
  const states = g.config.players.map((): State => ({
    score: g.config.mode === 'x01' ? g.config.start : g.config.mode === 'clock' || g.config.mode === 'doubles' ? 1 : 0,
    marks: CRICKET.map(() => 0),
  }));
  const results: TurnResult[][] = states.map(() => []);
  // Après la dernière manche, un tour vide indique que la partie est validée.
  const finished = g.turns.length > lastTurn(g.config);
  const turns = finished ? g.turns.slice(0, lastTurn(g.config)) : g.turns;
  let turn!: TurnResult;
  turns.forEach((darts, i) => {
    turn = play(states, i % n, darts, g.config, Math.floor(i / n) + 1);
    // Le tour en cours ne compte dans les statistiques qu'une fois terminé.
    if (i < turns.length - 1 || turn.outcome !== 'open' || finished) results[i % n]!.push(turn);
  });
  const current = (turns.length - 1) % n;
  const top = Math.max(...states.map((s) => s.score));
  const winners = turn.outcome === 'win' ? [current]
    : finished ? states.flatMap((s, i) => (s.score === top ? [i] : [])) : [];
  return {
    current, turn, darts: turns.at(-1)!, winners, over: winners.length > 0, round: Math.floor((turns.length - 1) / n) + 1,
    players: g.config.players.map((name, p) => {
      const r = results[p]!;
      const sum = (f: (t: TurnResult) => number) => r.reduce((a, t) => a + f(t), 0);
      const win = r.at(-1)?.outcome === 'win' ? r.at(-1)!.used : 3;
      return {
        name, left: states[p]!.score, marks: states[p]!.marks, turns: r.length,
        darts: r.length ? (r.length - 1) * 3 + win : 0,
        hits: sum((t) => t.hits),
        average: r.length ? sum((t) => t.scored) / r.length : 0,
        best: Math.max(0, ...r.map((t) => t.scored)),
        count180: r.filter((t) => t.scored === 180).length,
      };
    }),
  };
}

/** Secteurs à viser maintenant, pour les montrer sur la cible. */
export function aims(g: Game, v = view(g)): Dart[] {
  const s = v.turn.after;
  const all = (sector: number) => ([1, 2, 3] as const).map((mult) => ({ sector, mult })).filter(isValidDart);
  switch (g.config.mode) {
    case 'clock': return all(targetSector(s));
    case 'doubles': return [{ sector: targetSector(s), mult: 2 }];
    case 'shanghai': return all(v.round);
    case 'cricket': return CRICKET.flatMap((sector, k) => (v.players.some((p) => p.marks[k]! < 3) ? all(sector) : []));
    default: return [];
  }
}

const withTurn = (g: Game, darts: Dart[]): Game => ({ ...g, turns: [...g.turns.slice(0, -1), darts] });

/** Ajoute une fléchette. Sans effet si le tour est déjà terminé. */
export function addDart(g: Game, d: Dart): Game {
  if (!isValidDart(d)) throw new Error('Fléchette invalide');
  const v = view(g);
  return v.turn.outcome === 'open' && !v.over ? withTurn(g, [...v.darts, d]) : g;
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
  return !view(g).over ? { ...g, turns: [...g.turns, []] } : g;
}

/** Annule la dernière action : une fléchette ou, si le tour est vide, le passage au joueur suivant. */
export function undo(g: Game): Game {
  const darts = g.turns.at(-1)!;
  if (darts.length) return withTurn(g, darts.slice(0, -1));
  return g.turns.length > 1 ? { ...g, turns: g.turns.slice(0, -1) } : g;
}

/** Relit une partie sauvegardée (y compris d'une ancienne version) ; renvoie null si elle est absente ou abîmée. */
export function parseGame(json: string | null): Game | null {
  try {
    const g = JSON.parse(json ?? 'null') as Game | null;
    if (!g) return null;
    const c = { ...newConfig(g.config.mode ?? 'x01'), ...g.config };
    if (!MODES.includes(c.mode) || !STARTS.includes(c.start) || typeof c.doubleOut !== 'boolean') return null;
    if (!Number.isInteger(c.rounds) || c.rounds < 1 || c.rounds > 20) return null;
    const p = c.players;
    if (!Array.isArray(p) || p.length < 1 || p.length > 8 || !p.every((s) => typeof s === 'string')) return null;
    if (!Array.isArray(g.turns) || !g.turns.length) return null;
    return g.turns.every((t) => Array.isArray(t) && t.length <= 3 && t.every(isValidDart)) ? { config: c, turns: g.turns } : null;
  } catch {
    return null;
  }
}
