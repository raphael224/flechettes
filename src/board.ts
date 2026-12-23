/** Géométrie officielle de la cible. Origine au centre, x vers la droite, y vers le haut, en mm. */
export const SECTORS = [20, 1, 18, 4, 13, 6, 10, 15, 2, 17, 3, 19, 7, 16, 8, 11, 14, 9, 12, 5] as const;
export const RADII = { bull: 6.35, outerBull: 15.9, trebleIn: 99, trebleOut: 107, doubleIn: 162, doubleOut: 170 } as const;

export type Multiplier = 1 | 2 | 3;
/** sector 0 = hors cible ; 25 avec mult 1 = bull extérieur ; 25 avec mult 2 = bull 50. */
export interface Dart { sector: number; mult: Multiplier }

export const MISS: Dart = { sector: 0, mult: 1 };
export const points = (d: Dart): number => d.sector * d.mult;
export const isDouble = (d: Dart): boolean => d.mult === 2 && d.sector > 0;

export function isValidDart(d: unknown): d is Dart {
  if (typeof d !== 'object' || d === null) return false;
  const { sector, mult } = d as Dart;
  if (sector === 0) return mult === 1;
  if (sector === 25) return mult === 1 || mult === 2;
  return Number.isInteger(sector) && sector >= 1 && sector <= 20 && [1, 2, 3].includes(mult);
}

export function label(d: Dart): string {
  if (d.sector === 0) return '0';
  if (d.sector === 25) return d.mult === 2 ? 'BULL' : '25';
  return ['', '', 'D', 'T'][d.mult]! + d.sector;
}

/** Convertit une position de pointe (mm) en fléchette. */
export function dartAt(x: number, y: number): Dart {
  if (!Number.isFinite(x) || !Number.isFinite(y)) throw new Error('Position invalide');
  const r = Math.hypot(x, y);
  if (r <= RADII.bull) return { sector: 25, mult: 2 };
  if (r <= RADII.outerBull) return { sector: 25, mult: 1 };
  if (r > RADII.doubleOut) return MISS;
  const clockwise = (Math.atan2(x, y) * 180) / Math.PI + 360;
  const sector = SECTORS[Math.floor(((clockwise + 9) % 360) / 18)]!;
  if (r >= RADII.trebleIn && r <= RADII.trebleOut) return { sector, mult: 3 };
  if (r >= RADII.doubleIn) return { sector, mult: 2 };
  return { sector, mult: 1 };
}
