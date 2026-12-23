import { describe, expect, it } from 'vitest';
import type { Dart } from '../src/board';
import { addDart, newConfig, newGame, nextPlayer } from '../src/game';
import { careers, loadHistory, record } from '../src/prefs';

const saved = new Map<string, string>();
globalThis.localStorage = {
  getItem: (k: string) => saved.get(k) ?? null, setItem: (k: string, v: string) => { saved.set(k, v); }, removeItem: (k: string) => { saved.delete(k); },
} as Storage;
const T20: Dart = { sector: 20, mult: 3 };
const play = (g = newGame({ ...newConfig('x01', ['A', 'B']), start: 301, doubleOut: false }), n = 0) => {
  while (n--) g = nextPlayer([T20, T20, T20].reduce(addDart, g));
  return g;
};

describe('statistiques', () => {
  it('ne garde que les parties finies et calcule le bilan de chacun', () => {
    record(play(undefined, 2), 1);
    expect(loadHistory()).toEqual([]);
    const end = [T20, T20, { sector: 1, mult: 1 } as Dart].reduce(addDart, play(undefined, 2)); // 301 = 180 + 121
    record(end, 2);
    expect(careers(loadHistory())).toMatchObject([
      { name: 'A', games: 1, wins: 1, average: 150.5, best: 180, count180: 1 }, { name: 'B', games: 1, wins: 0, average: 180, count180: 1 }]);
  });
  it('ne mélange pas les autres modes dans la moyenne', () => {
    record(nextPlayer(newGame({ ...newConfig('high', ['A']), rounds: 1 })), 3);
    expect(careers(loadHistory())[0]).toMatchObject({ name: 'A', games: 2, wins: 1, average: 150.5 });
  });
  it('résiste à un historique abîmé', () => {
    for (const bad of ['{', '{}', '[null,{"date":1}]']) { saved.set('flechettes.historique', bad); expect(loadHistory()).toEqual([]); }
  });
});
