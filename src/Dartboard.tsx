import { type Dart, MISS, type Multiplier, SECTORS, label } from './board';

// Cible volontairement déformée : doubles et triples élargis pour être touchés au doigt.
const RINGS: [inner: number, outer: number, mult: Multiplier][] = [[19, 44, 1], [44, 60, 3], [60, 78, 1], [78, 97, 2]];

const pt = (r: number, deg: number) => {
  const a = (deg * Math.PI) / 180;
  return `${(r * Math.sin(a)).toFixed(2)} ${(-r * Math.cos(a)).toFixed(2)}`;
};
const wedge = (r0: number, r1: number, mid: number) =>
  `M${pt(r0, mid - 9)}L${pt(r1, mid - 9)}A${r1} ${r1} 0 0 1 ${pt(r1, mid + 9)}L${pt(r0, mid + 9)}A${r0} ${r0} 0 0 0 ${pt(r0, mid - 9)}Z`;

export function Dartboard({ onPick }: { onPick: (d: Dart) => void }) {
  const zone = (d: Dart) => ({ onClick: () => onPick(d), 'data-zone': label(d) });
  return (
    <svg class="board" viewBox="-114 -114 228 228" role="group" aria-label="Cible : touche le secteur atteint">
      <circle r="113" class="z-out" {...zone(MISS)} />
      {SECTORS.flatMap((sector, i) => RINGS.map(([r0, r1, mult]) => (
        <path key={`${sector}-${r0}`} d={wedge(r0, r1, i * 18)} class={`${mult === 1 ? 's' : 'm'}${i % 2}`} {...zone({ sector, mult })} />
      )))}
      <circle r="19" class="m1" {...zone({ sector: 25, mult: 1 })} />
      <circle r="10" class="m0" {...zone({ sector: 25, mult: 2 })} />
      {SECTORS.map((s, i) => {
        const [x, y] = pt(105, i * 18).split(' ');
        return <text key={s} x={x} y={y} class="num">{s}</text>;
      })}
    </svg>
  );
}
