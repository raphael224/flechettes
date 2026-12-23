import { type Game, MODES, type Mode, type PlayerStats, view } from './game';
import { title } from './modes';
import { store } from './device';

export const ACCENTS = { red: 'Rouge', green: 'Vert', gold: 'Or' } as const;
export interface Prefs {
  voice: boolean;
  /** Annoncer chaque fléchette, ou seulement la fin du tour. */ eachDart: boolean;
  sound: boolean;
  camera: boolean;
  accent: keyof typeof ACCENTS;
}
const PREFS = 'flechettes.preferences';
const HISTORY = 'flechettes.historique';
const DEFAULTS: Prefs = { voice: true, eachDart: true, sound: true, camera: true, accent: 'red' };

function read<T>(key: string): T | null {
  try { return JSON.parse(store.get(key) ?? 'null') as T | null; } catch { return null; }
}

export function loadPrefs(): Prefs {
  const p = { ...DEFAULTS, ...read<Partial<Prefs>>(PREFS) };
  return p.accent in ACCENTS ? p : { ...p, accent: DEFAULTS.accent };
}
export const savePrefs = (p: Prefs) => store.set(PREFS, JSON.stringify(p));

/** Résumé d'une partie terminée. */
export interface Finished { date: number; mode: Mode; title: string; winners: string[]; players: Omit<PlayerStats, 'marks'>[] }

const valid = (f: Finished) => typeof f?.date === 'number' && MODES.includes(f.mode) && typeof f.title === 'string'
  && Array.isArray(f.winners) && Array.isArray(f.players) && f.players.every((p) => typeof p.name === 'string' && typeof p.average === 'number');

/** Parties terminées, la plus récente d'abord. */
export function loadHistory(): Finished[] {
  const all = read<Finished[]>(HISTORY);
  return Array.isArray(all) ? all.filter(valid) : [];
}
export function record(g: Game, date = Date.now()) {
  const v = view(g);
  if (!v.over) return;
  const done: Finished = {
    date, mode: g.config.mode, title: title(g.config), winners: v.winners.map((i) => v.players[i]!.name),
    players: v.players.map(({ marks: _, ...p }) => p),
  };
  store.set(HISTORY, JSON.stringify([done, ...loadHistory()].slice(0, 200)));
}
export const clearHistory = () => store.remove(HISTORY);

export interface Career { name: string; games: number; wins: number; average: number; best: number; count180: number }
/** Bilan par joueur. Moyenne, meilleur tour et 180 ne concernent que les parties en 301/501/701. */
export function careers(history: Finished[]): Career[] {
  const all = new Map<string, Career & { turns: number; total: number }>();
  for (const f of history) {
    for (const p of f.players) {
      const c = all.get(p.name) ?? { name: p.name, games: 0, wins: 0, average: 0, best: 0, count180: 0, turns: 0, total: 0 };
      c.games++;
      // Une partie seul n'est pas une victoire contre quelqu'un.
      if (f.players.length > 1 && f.winners.includes(p.name)) c.wins++;
      if (f.mode === 'x01') {
        c.turns += p.turns;
        c.total += p.average * p.turns;
        c.best = Math.max(c.best, p.best);
        c.count180 += p.count180;
      }
      all.set(p.name, c);
    }
  }
  return [...all.values()].map(({ turns, total, ...c }) => ({ ...c, average: turns ? total / turns : 0 }))
    .sort((a, b) => b.games - a.games || b.wins - a.wins);
}

export const decimal = (n: number) => n.toFixed(1).replace('.', ',');
