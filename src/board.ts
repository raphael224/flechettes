/** Géométrie officielle de la cible. Origine au centre, x vers la droite, y vers le haut, en mm. */
export const SECTORS = [20, 1, 18, 4, 13, 6, 10, 15, 2, 17, 3, 19, 7, 16, 8, 11, 14, 9, 12, 5] as const;
export const RADII = { bull: 6.35, outerBull: 15.9, trebleIn: 99, trebleOut: 107, doubleIn: 162, doubleOut: 170 } as const;

/** Rayons (mm) des fils de cette cible. L'extérieur des doubles sert d'échelle : toujours 170. */
export interface Radii { bull: number; outerBull: number; trebleIn: number; trebleOut: number; doubleIn: number; doubleOut: number }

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

/** Convertit une position de pointe (mm) en fléchette, avec les dimensions officielles par défaut. */
export function dartAt(x: number, y: number, radii: Radii = RADII): Dart {
  if (!Number.isFinite(x) || !Number.isFinite(y)) throw new Error('Position invalide');
  const r = Math.hypot(x, y);
  if (r <= radii.bull) return { sector: 25, mult: 2 };
  if (r <= radii.outerBull) return { sector: 25, mult: 1 };
  if (r > radii.doubleOut) return MISS;
  const clockwise = (Math.atan2(x, y) * 180) / Math.PI + 360;
  const sector = SECTORS[Math.floor(((clockwise + 9) % 360) / 18)]!;
  if (r >= radii.trebleIn && r <= radii.trebleOut) return { sector, mult: 3 };
  if (r >= radii.doubleIn) return { sector, mult: 2 };
  return { sector, mult: 1 };
}

/** Distance (mm) au fil le plus proche : sert à juger si le score est sûr. */
export function wireDistance(x: number, y: number, radii: Radii = RADII): number {
  const r = Math.hypot(x, y);
  const rings = Object.values(radii).map((w) => Math.abs(r - w));
  if (r > radii.outerBull && r < radii.doubleOut) {
    const a = ((((Math.atan2(x, y) * 180) / Math.PI + 369) % 18) * Math.PI) / 180;
    rings.push(r * Math.sin(Math.min(a, Math.PI / 10 - a)));
  }
  return Math.min(...rings);
}

/** Texte lu par la voix. */
export function spoken(d: Dart): string {
  if (d.sector === 0) return 'zéro';
  if (d.sector === 25) return d.mult === 2 ? 'bull' : '25';
  return ['', '', 'double ', 'triple '][d.mult]! + d.sector;
}
