import { describe, expect, it } from 'vitest';
import { type Dart, type Multiplier } from '../src/board';
import { type Game, addDart, correctDart, aims, evaluate, type Mode, newConfig, newGame, nextPlayer, parseGame, rematch, undo, view } from '../src/game';

const d = (s: string): Dart => {
  if (s === 'BULL') return { sector: 25, mult: 2 };
  const m = /^([DT]?)(\d+)$/.exec(s)!;
  return { sector: Number(m[2]), mult: ({ '': 1, D: 2, T: 3 }[m[1]!] ?? 1) as Multiplier };
};
const ds = (s: string) => s.split(' ').filter(Boolean).map(d);
const game = (players = ['A', 'B'], doubleOut = true, start: 301 | 501 = 501) => newGame({ ...newConfig('x01', players), start, doubleOut });
const turn = (g: Game, s: string) => nextPlayer(ds(s).reduce(addDart, g));

describe('règles d’un tour', () => {
  it.each([
    ['fin sur double', 40, 'D20', true, 'win', 0],
    ['le bull 50 compte comme double', 50, 'BULL', true, 'win', 0],
    ['0 sans double = bust', 20, '20', true, 'bust', 20],
    ['0 sur triple = bust', 60, 'T20', true, 'bust', 60],
    ['0 sur 25 simple = bust', 25, '25', true, 'bust', 25],
    ['reste 1 = bust', 21, '20', true, 'bust', 21],
    ['sous 0 = bust', 10, '20', true, 'bust', 10],
    ['sous 0 sur un double = bust', 10, 'D20', true, 'bust', 10],
    ['reste 2 : on continue', 22, '20', true, 'open', 2],
    ['bust en 3e fléchette : retour au score du début du tour', 100, '20 20 T20', true, 'bust', 100],
    ['fin simple : 0 sur un simple', 20, '20', false, 'win', 0],
    ['fin simple : 0 sur un triple', 60, 'T20', false, 'win', 0],
    ['fin simple : reste 1 autorisé', 21, '20', false, 'open', 1],
    ['fin simple : sous 0 = bust', 10, '20', false, 'bust', 10],
    ['trois fléchettes hors cible', 100, '0 0 0', true, 'full', 100],
    ['victoire en 3e fléchette', 170, 'T20 T20 BULL', true, 'win', 0],
  ] as const)('%s', (_n, before, darts, dbl, outcome, after) =>
    expect(evaluate(before, ds(darts), dbl)).toMatchObject({ outcome, after }));
});

describe('déroulement', () => {
  it('fait tourner les joueurs et décompte', () => {
    let g = turn(game(['A', 'B', 'C']), 'T20 T20 T20');
    g = turn(g, '20 1 5');
    expect(view(g)).toMatchObject({ current: 2, players: [{ left: 321, count180: 1 }, { left: 475 }, { left: 501 }] });
    expect(view(turn(g, '')).current).toBe(0);
  });
  it('ignore une 4e fléchette, et toute fléchette après un bust ou une victoire', () => {
    const full = ds('20 20 20').reduce(addDart, game());
    expect(addDart(full, d('20'))).toBe(full);
    expect(evaluate(40, ds('T20 D20'), true)).toMatchObject({ outcome: 'bust', used: 1, after: 40 });
    expect(evaluate(40, ds('D20 5'), true)).toMatchObject({ outcome: 'win', used: 1, after: 0 });
  });
  it('partie 501 en 9 fléchettes', () => {
    const g = ds('T20 T19 D12').reduce(addDart, turn(turn(game(['A']), 'T20 T20 T20'), 'T20 T20 T20'));
    const v = view(g);
    expect(v.winners).toEqual([0]);
    expect(v.players[0]).toMatchObject({ left: 0, turns: 3, average: 167, best: 180, count180: 2 });
    expect(nextPlayer(g)).toBe(g);
  });
  it('compte un tour bust comme 0 dans la moyenne', () => {
    let g = turn(game(['A'], true, 301), 'T20 T20 T20'); // 121
    g = turn(g, 'T20 T20 20'); // bust
    expect(view(g).players[0]).toMatchObject({ left: 121, turns: 2, average: 90, best: 180 });
  });
  it('ne compte pas le tour en cours dans la moyenne', () => {
    const g = addDart(turn(game(['A']), '20 20 20'), d('1'));
    expect(view(g).players[0]).toMatchObject({ average: 60, turns: 1, left: 440 });
  });
  it('de 1 à 8 joueurs', () => {
    expect(() => game([])).toThrow();
    expect(() => game(Array(9).fill('x'))).toThrow();
    expect(game([' ', 'Zoé']).config.players).toEqual(['Joueur 1', 'Zoé']);
  });
});

describe('corrections', () => {
  it('recalcule après correction, y compris quand un bust disparaît', () => {
    let g = turn(turn(game(['A'], true, 301), 'T20 T20 T20'), 'T20 20 0'); // 41
    g = addDart(g, d('T20'));
    expect(view(g).turn.outcome).toBe('bust');
    g = correctDart(g, 0, d('1'));
    expect(view(g)).toMatchObject({ turn: { outcome: 'open', after: 40 } });
    expect(view(addDart(g, d('D20'))).winners).toEqual([0]);
  });
  it('annule une fléchette, puis le changement de joueur', () => {
    const before = ds('20 20 20').reduce(addDart, game());
    const g = addDart(nextPlayer(before), d('5'));
    expect(undo(undo(g))).toEqual(before);
    expect(view(undo(undo(undo(g)))).darts).toHaveLength(2);
  });
  it('annule une victoire saisie par erreur', () => {
    const g = ds('T20 T20 BULL').reduce(addDart, { ...game(['A'], true, 301), turns: [ds('T20 T20 11'), []] });
    expect(view(g).winners).toEqual([0]);
    expect(view(undo(g))).toMatchObject({ winners: [], turn: { after: 50 } });
  });
  it('ne fait rien au tout début, ou sur une fléchette absente', () => {
    const g = game();
    expect(undo(g)).toBe(g);
    expect(correctDart(g, 0, d('20'))).toBe(g);
  });
});

describe('sauvegarde', () => {
  it('relit une partie à l’identique', () => {
    const g = turn(game(), 'T20 0 25');
    expect(parseGame(JSON.stringify(g))).toEqual(g);
  });
  it.each([null, '', '{', '{}', '{"config":{"start":999,"doubleOut":true,"players":["A"]},"turns":[[]]}',
    '{"config":{"start":501,"doubleOut":true,"players":["A"]},"turns":[[{"sector":25,"mult":3}]]}',
  ])('rejette une sauvegarde abîmée : %s', (s) => expect(parseGame(s)).toBeNull());
});

describe('autres modes', () => {
  const start = (mode: Mode, players = ['A', 'B'], rounds = 7) => newGame({ ...newConfig(mode, players), rounds });

  it('cricket : fermer, marquer, puis plus de points quand tout le monde a fermé', () => {
    let g = turn(start('cricket'), 'T20 20 5'); // A ferme le 20 et marque 20
    expect(view(g).players[0]).toMatchObject({ left: 20, hits: 4, marks: [3, 0, 0, 0, 0, 0, 0] });
    g = turn(turn(g, 'T20 0 0'), 'T20 0 0'); // B ferme, A ne marque plus
    expect(view(g).players.map((p) => p.left)).toEqual([20, 0]);
  });
  it('cricket : il faut tout fermer et avoir au moins autant de points', () => {
    const all = (g: Game) => turn(turn(turn(turn(turn(g, 'T20 T19 T18'), ''), 'T17 T16 T15'), ''), 'BULL 25 0');
    expect(view(all(start('cricket'))).winners).toEqual([0]);
    let g = turn(turn(start('cricket'), ''), 'T20 T20 0'); // B a 60 points
    g = turn(turn(turn(turn(g, 'T20 T19 T18'), ''), 'T17 T16 T15'), '');
    g = ds('BULL 25').reduce(addDart, g);
    expect(view(g).winners).toEqual([]);
    g = turn(turn(turn(nextPlayer(g), ''), 'T19 0 0'), ''); // 57 : pas encore
    expect(view(g).winners).toEqual([]);
    expect(view(addDart(g, d('19')))).toMatchObject({ winners: [0], over: true });
  });
  it('cricket seul : la partie finit quand tout est fermé, sans points', () => {
    const g = ds('BULL 25').reduce(addDart, turn(turn(start('cricket', ['A']), 'T20 T20 T19'), 'T18 T17 T16'));
    expect(view(addDart(nextPlayer(g), d('T15')))).toMatchObject({ winners: [0], players: [{ left: 0 }] });
  });
  it('tour de l’horloge : dans l’ordre, du 1 au bull', () => {
    let g = turn(start('clock', ['A']), '1 3 D2');
    expect(view(g).players[0]).toMatchObject({ left: 3, hits: 2 });
    expect(aims(g).map((x) => x.sector)).toEqual([3, 3, 3]);
    for (let n = 3; n <= 20; n += 3) g = turn(g, `${n} ${n + 1} ${n + 2}`);
    expect(view(g)).toMatchObject({ winners: [], players: [{ left: 21 }] });
    expect(view(addDart(g, d('25'))).winners).toEqual([0]);
  });
  it('doubles : seuls les doubles comptent, et le bull 50 pour finir', () => {
    const g = turn(start('doubles', ['A']), '1 D1 T2');
    expect(view(g).players[0]).toMatchObject({ left: 2, hits: 1 });
    expect(aims({ ...g, turns: [...Array.from({ length: 6 }, (_, i) => ds(`D${3 * i + 1} D${3 * i + 2} D${3 * i + 3}`)), ds('D19 D20')] })).toEqual([d('BULL')]);
  });
  it('shanghai : seul le numéro de la manche compte', () => {
    const g = turn(turn(start('shanghai'), '1 T1 5'), '0 0 0');
    expect(view(g)).toMatchObject({ round: 2, players: [{ left: 4 }, { left: 0 }] });
    expect(view(ds('D2 2 T2').reduce(addDart, g)).winners).toEqual([0]);
    expect(view(ds('2 2 T2').reduce(addDart, g)).winners).toEqual([]);
  });
  it('score max : le meilleur total gagne une fois le dernier tour validé, égalité possible', () => {
    const last = ds('20 20 20').reduce(addDart, turn(start('high', ['A', 'B'], 1), 'T20 0 0'));
    expect(view(last).over).toBe(false);
    const end = nextPlayer(last);
    expect(view(end)).toMatchObject({ winners: [0, 1], over: true, current: 1, round: 1, players: [{ left: 60 }, { left: 60, turns: 1 }] });
    expect(addDart(end, d('20'))).toBe(end);
    expect(nextPlayer(end)).toBe(end);
    expect(undo(end)).toEqual(last);
  });
  it('la revanche change qui commence, et chaque mode se relit à l’identique', () => {
    expect(rematch(game(['A', 'B', 'C'])).config.players).toEqual(['B', 'C', 'A']);
    for (const m of ['cricket', 'clock', 'doubles', 'shanghai', 'high'] as const) {
      const g = turn(start(m), 'T20 1 D1');
      expect(parseGame(JSON.stringify(g))).toEqual(g);
    }
  });
  it('reprend une partie de l’ancienne version', () => {
    expect(parseGame('{"config":{"start":301,"doubleOut":false,"players":["A"]},"turns":[[]]}')?.config).toMatchObject({ mode: 'x01', start: 301, doubleOut: false });
  });
});
