import { RADII, type Radii } from '../board';
import { type Mat3, type P, apply, homography, invert, leastSquares, mul } from './geometry';

/** h : image (carré central de la vidéo, coordonnées 0..1, y vers le bas) → cible en mm. */
export interface Calibration { h: Mat3; radii: Radii; auto: boolean }
/** Carré de l'image, dans les mêmes coordonnées ; il peut dépasser 0..1. */
export interface Zone { x: number; y: number; size: number }
export const grow = (z: Zone, k: number): Zone => ({ x: z.x - (z.size * (k - 1)) / 2, y: z.y - (z.size * (k - 1)) / 2, size: z.size * k });
/** Point trouvé par le modèle. kind : 0 bull, 1 et 2 fils du double, 3 et 4 fils du triple. */
export interface Crossing { x: number; y: number; kind: number; score: number }

const rad = (deg: number) => (deg * Math.PI) / 180;
export const polar = (r: number, deg: number): P => [r * Math.sin(rad(deg)), r * Math.cos(rad(deg))];

/** Quatre repères réglables à la main, sur le fil extérieur des doubles. */
export const HANDLES = [
  { deg: -9, name: '5 | 20' }, { deg: 81, name: '13 | 6' }, { deg: 171, name: '17 | 3' }, { deg: 261, name: '8 | 11' },
] as const;
export const handlePoints = (c: Calibration): P[] => HANDLES.map(({ deg }) => apply(invert(c.h), polar(170, deg)));

export function fromHandles(points: P[], radii: Radii): Calibration | null {
  const h = homography(points, HANDLES.map(({ deg }) => polar(170, deg)));
  return h && { h, radii, auto: false };
}

/** Fait tourner la numérotation de k secteurs dans le sens horaire. */
export function rotate(h: Mat3, k: number): Mat3 {
  const a = rad(k * 18);
  return mul([Math.cos(a), -Math.sin(a), 0, Math.sin(a), Math.cos(a), 0, 0, 0, 1], h);
}

export function defaultCalibration(): Calibration {
  return { h: [500, 0, -250, 0, -500, 250, 0, 0, 1], radii: { ...RADII }, auto: false };
}

/** Transformation approchée image → disque unité, à partir de l'ellipse des doubles et du bull. */
function roughAngles(ring: P[], bull: P): number[] | null {
  const mx = ring.reduce((s, p) => s + p[0], 0) / ring.length;
  const my = ring.reduce((s, p) => s + p[1], 0) / ring.length;
  const q = ring.map(([x, y]): P => [x - mx, y - my]);
  const e = leastSquares(q.map(([x, y]) => [x * x, x * y, y * y, x, y]), q.map(() => 1));
  if (!e) return null;
  const [A, B, C, D, E] = e as [number, number, number, number, number];
  const det = 4 * A * C - B * B;
  if (det <= 0 || A <= 0) return null;
  const cx = (B * E - 2 * C * D) / det;
  const cy = (B * D - 2 * A * E) / det;
  const k = 1 + A * cx * cx + B * cx * cy + C * cy * cy;
  if (k <= 0) return null;
  // Racine carrée symétrique de la matrice de l'ellipse : l'ellipse devient un cercle de rayon 1.
  const a = A / k;
  const b = B / 2 / k;
  const c = C / k;
  const s = Math.sqrt(a * c - b * b);
  const t = Math.sqrt(a + c + 2 * s);
  const unit = ([x, y]: P): P => [((a + s) * (x - cx) + b * (y - cy)) / t, (b * (x - cx) + (c + s) * (y - cy)) / t];
  // En perspective, le bull n'est pas au centre de l'ellipse : on l'y ramène sans déformer le cercle.
  const [ux, uy] = unit([bull[0] - mx, bull[1] - my]);
  const r = Math.hypot(ux, uy);
  if (r > 0.8) return null;
  const dx = r > 1e-6 ? ux / r : 1;
  const dy = r > 1e-6 ? uy / r : 0;
  const g = 1 / Math.sqrt(1 - r * r);
  return q.map((p) => {
    const [x, y] = unit(p);
    const u = x * dx + y * dy;
    const w = y * dx - x * dy;
    const d = g * (1 - r * u);
    const U = (g * (u - r)) / d;
    const W = w / d;
    return (Math.atan2(U * dx - W * dy, -(U * dy + W * dx)) * 180) / Math.PI;
  });
}

const median = (v: number[]) => [...v].sort((a, b) => a - b)[Math.floor(v.length / 2)]!;

/** Cale la grille sur les croisements de fils. L'orientation (où est le 20) reste à déterminer. */
export function fitBoard(points: Crossing[]): (Calibration & { matched: number; rms: number }) | null {
  const bull = points.filter((p) => p.kind === 0).sort((a, b) => b.score - a.score)[0];
  const ring = points.filter((p) => p.kind === 1).map((p): P => [p.x, p.y]);
  if (!bull || ring.length < 8) return null;
  const angles = roughAngles(ring, [bull.x, bull.y]);
  if (!angles) return null;
  // Les fils sont tous les 18° : on trouve le décalage commun, puis le numéro de chaque fil.
  const s = angles.reduce((t, a) => t + Math.sin(rad(a * 20)), 0);
  const c = angles.reduce((t, a) => t + Math.cos(rad(a * 20)), 0);
  const phase = (Math.atan2(s, c) * 180) / Math.PI / 20;
  let h = homography(ring, angles.map((a) => polar(170, Math.round((a - phase) / 18) * 18 + 9)));
  if (!h) return null;

  const radii: Radii = { ...RADII };
  const size = () => [0, radii.doubleOut, radii.doubleIn, radii.trebleOut, radii.trebleIn];
  let matched = 0;
  let rms = Infinity;
  for (const tol of [9, 5, 4, 4]) {
    const src: P[] = [];
    const dst: P[] = [];
    const found: number[][] = [[], [], [], [], []];
    let err = 0;
    for (const p of points) {
      if (p.kind === 0) continue;
      const [x, y] = apply(h, [p.x, p.y]);
      const a = Math.round(((Math.atan2(x, y) * 180) / Math.PI - 9) / 18) * 18 + 9;
      const target = polar(size()[p.kind]!, a);
      const d = Math.hypot(x - target[0], y - target[1]);
      if (d > tol) continue;
      src.push([p.x, p.y]);
      dst.push(target);
      found[p.kind]!.push(Math.hypot(x, y));
      err += d * d;
    }
    if (src.length < 16) return null;
    matched = src.length;
    rms = Math.sqrt(err / matched);
    // Mesure les anneaux de cette cible (échelle : extérieur des doubles = 170 mm), dans une plage plausible.
    const scale = found[1]!.length > 7 ? 170 / median(found[1]!) : 1;
    const measure = (kind: number, lo: number, hi: number, fallback: number) => {
      if (found[kind]!.length < 8) return fallback;
      const v = median(found[kind]!) * scale;
      return v > lo && v < hi ? v : fallback;
    };
    radii.doubleIn = measure(2, 158, 164, radii.doubleIn);
    radii.trebleOut = measure(3, 104, 109, radii.trebleOut);
    radii.trebleIn = measure(4, 94, 101, radii.trebleIn);
    h = homography(src, dst);
    if (!h) return null;
  }
  return { h, radii, auto: true, matched, rms };
}

/** Écart maximal (mm) entre deux calibrations, mesuré sur le bord de la cible. */
export function drift(a: Calibration, b: Calibration): number {
  return Math.max(...handlePoints(a).map((p, i) => {
    const [x, y] = apply(b.h, p);
    const t = polar(170, HANDLES[i]!.deg);
    return Math.hypot(x - t[0], y - t[1]);
  }));
}

/** Carré de l'image à analyser autour de la cible : centre et côté, coordonnées 0..1. */
export function boardSquare(c: Calibration): Zone {
  const inv = invert(c.h);
  const pts = Array.from({ length: 36 }, (_, i) => apply(inv, polar(170, i * 10)));
  const xs = pts.map((p) => p[0]);
  const ys = pts.map((p) => p[1]);
  const [x0, x1, y0, y1] = [Math.min(...xs), Math.max(...xs), Math.min(...ys), Math.max(...ys)];
  const size = Math.max(x1 - x0, y1 - y0) * 1.3;
  return { x: (x0 + x1) / 2 - size / 2, y: (y0 + y1) / 2 - size / 2, size };
}

export function parseCalibration(json: string | null): Calibration | null {
  try {
    const c = JSON.parse(json ?? 'null') as Calibration | null;
    const ok = c && Array.isArray(c.h) && c.h.length === 9 && c.h.every(Number.isFinite)
      && Object.keys(RADII).every((k) => Number.isFinite(c.radii[k as keyof Radii]));
    return ok ? c : null;
  } catch { return null; }
}

/** Calibration trouvée dans une zone → calibration dans le repère de l'image. */
export const fromZone = (c: Calibration, z: Zone): Calibration => (
  { ...c, h: mul(c.h, [1 / z.size, 0, -z.x / z.size, 0, 1 / z.size, -z.y / z.size, 0, 0, 1]) });

/** Aplatissement de la cible à l'image : 1 vue de face, 0,5 vue à 60° environ. */
export function flatness(c: Calibration): number {
  const inv = invert(c.h);
  const widths = Array.from({ length: 36 }, (_, i) => {
    const a = apply(inv, polar(170, i * 5));
    const b = apply(inv, polar(170, i * 5 + 180));
    return Math.hypot(a[0] - b[0], a[1] - b[1]);
  });
  return Math.min(...widths) / Math.max(...widths);
}
