import { type Dart, MISS, type Multiplier, SECTORS, label } from './board';

// Cible volontairement déformée : doubles et triples élargis pour être touchés au doigt.
const RINGS: [inner: number, outer: number, mult: Multiplier][] = [[19, 44, 1], [44, 60, 3], [60, 78, 1], [78, 97, 2]];

const pt = (r: number, deg: number) => {
  const a = (deg * Math.PI) / 180;
  return `${(r * Math.sin(a)).toFixed(2)} ${(-r * Math.cos(a)).toFixed(2)}`;
};
const wedge = (r0: number, r1: number, mid: number) =>
  `M${pt(r0, mid - 9)}L${pt(r1, mid - 9)}A${r1} ${r1} 0 0 1 ${pt(r1, mid + 9)}L${pt(r0, mid + 9)}A${r0} ${r0} 0 0 0 ${pt(r0, mid - 9)}Z`;

/** Cible à toucher du doigt. `aim` : secteurs à viser, les autres sont assombris. */
export function Dartboard({ onPick, aim = [] }: { onPick: (d: Dart) => void; aim?: Dart[] }) {
  const aimed = new Set(aim.map(label));
  const zone = (d: Dart, cls: string) => ({
    onClick: () => onPick(d), 'data-zone': label(d), class: aimed.size && !aimed.has(label(d)) ? `${cls} off` : cls,
  });
  return (
    <svg class="board" viewBox="-114 -114 228 228" role="group" aria-label="Cible : touche le secteur atteint">
      <circle r="113" {...zone(MISS, 'z-out')} />
      {SECTORS.flatMap((sector, i) => RINGS.map(([r0, r1, mult]) => (
        <path key={`${sector}-${r0}`} d={wedge(r0, r1, i * 18)} {...zone({ sector, mult }, `${mult === 1 ? 's' : 'm'}${i % 2}`)} />
      )))}
      <circle r="19" {...zone({ sector: 25, mult: 1 }, 'm1')} />
      <circle r="10" {...zone({ sector: 25, mult: 2 }, 'm0')} />
      {SECTORS.map((s, i) => {
        const [x, y] = pt(105, i * 18).split(' ');
        return <text key={s} x={x} y={y} class={aimed.size && !aim.some((d) => d.sector === s) ? 'num off' : 'num'}>{s}</text>;
      })}
    </svg>
  );
}

const MINI: [inner: number, outer: number, mult: Multiplier][] = [[15, 52, 1], [52, 63, 3], [63, 88, 1], [88, 100, 2]];
/** Petite cible décorative : seuls les secteurs importants du mode sont allumés. */
export function MiniBoard({ lit }: { lit: (d: Dart) => boolean }) {
  const cls = (d: Dart, base: string) => (lit(d) ? base : `${base} off`);
  return (
    <svg class="mini" viewBox="-101 -101 202 202" aria-hidden="true">
      {SECTORS.flatMap((sector, i) => MINI.map(([r0, r1, mult]) => (
        <path key={`${sector}-${r0}`} d={wedge(r0, r1, i * 18)} class={cls({ sector, mult }, `${mult === 1 ? 's' : 'm'}${i % 2}`)} />
      )))}
      <circle r="15" class={cls({ sector: 25, mult: 1 }, 'm1')} />
      <circle r="7" class={cls({ sector: 25, mult: 2 }, 'm0')} />
    </svg>
  );
}
