import { type Dart, type Multiplier, isDouble, points } from './board';

const NICE_DOUBLES = [20, 16, 8, 12, 10, 18, 4, 14, 6, 2]; // doubles les plus appréciés des joueurs
const ALL: Dart[] = [];
for (let sector = 20; sector >= 1; sector--) for (const mult of [1, 2, 3] as Multiplier[]) ALL.push({ sector, mult });
ALL.push({ sector: 25, mult: 1 }, { sector: 25, mult: 2 });

/** Difficulté approximative : chaque fléchette coûte, un simple est plus facile qu'un triple. */
function cost(d: Dart, last: boolean): number {
  if (d.sector === 25) return d.mult === 1 ? 5 : last ? 8 : 7;
  const small = (20 - d.sector) / 100;
  if (d.mult === 1) return 3 + small / 10; // le choix du bon double compte plus que celui du simple
  if (d.mult === 3) return 5 + small;
  if (!last) return 6 + small;
  const rank = NICE_DOUBLES.indexOf(d.sector);
  return 4 + (rank < 0 ? 0.9 + small : rank * 0.05);
}

/** Combinaison de fin la plus simple, ou null si c'est impossible avec ce nombre de fléchettes. */
export function checkout(left: number, dartsLeft: number, doubleOut: boolean): Dart[] | null {
  let best: Dart[] | null = null;
  let bestCost = Infinity;
  const search = (rest: number, n: number, path: Dart[], c: number) => {
    if (rest > n * 60) return;
    for (const d of ALL) {
      const r = rest - points(d);
      if (r === 0 && (!doubleOut || isDouble(d))) {
        const total = c + cost(d, true);
        if (total < bestCost) { bestCost = total; best = [...path, d]; }
      } else if (r > 0 && n > 1) {
        const total = c + cost(d, false);
        if (total < bestCost) search(r, n - 1, [...path, d], total);
      }
    }
  };
  if (left > 0 && dartsLeft > 0) search(left, dartsLeft, [], 0);
  return best;
}
