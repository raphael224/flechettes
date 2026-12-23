/** Comparaison d'images en gris, sur le carré autour de la cible. */
export const SIDE = 400;
const PIXEL = 20; // écart de gris à partir duquel un pixel a « changé »

/** RGBA → gris légèrement flouté (moyenne 3×3) pour ignorer le bruit de la caméra. */
export function toGray(rgba: Uint8ClampedArray): Float32Array {
  const g = new Float32Array(SIDE * SIDE);
  for (let i = 0, j = 0; i < g.length; i++, j += 4) g[i] = 0.299 * rgba[j]! + 0.587 * rgba[j + 1]! + 0.114 * rgba[j + 2]!;
  const out = new Float32Array(g);
  for (let y = 1; y < SIDE - 1; y++) {
    for (let x = 1; x < SIDE - 1; x++) {
      const i = y * SIDE + x;
      out[i] = (g[i - SIDE - 1]! + g[i - SIDE]! + g[i - SIDE + 1]! + g[i - 1]! + g[i]! + g[i + 1]!
        + g[i + SIDE - 1]! + g[i + SIDE]! + g[i + SIDE + 1]!) / 9;
    }
  }
  return out;
}

export interface Change { ratio: number; mask: Uint8Array }

export function compare(a: Float32Array, b: Float32Array): Change {
  // Décalage global de lumière (exposition automatique) : médiane des écarts, retirée avant comparaison.
  const hist = new Uint32Array(511);
  for (let i = 0; i < a.length; i++) hist[Math.round(b[i]! - a[i]!) + 255]!++;
  let shift = 0;
  for (let n = 0; shift < 510; shift++) { n += hist[shift]!; if (n >= a.length / 2) break; }
  shift -= 255;
  const raw = new Uint8Array(a.length);
  for (let i = 0; i < a.length; i++) if (Math.abs(b[i]! - a[i]! - shift) > PIXEL) raw[i] = 1;
  // Un pixel isolé est du bruit : on exige un petit carré 2×2 changé.
  const mask = new Uint8Array(a.length);
  let count = 0;
  for (let i = SIDE + 1; i < a.length; i++) {
    if (raw[i] && raw[i - 1] && raw[i - SIDE] && raw[i - SIDE - 1]) { mask[i] = 1; count++; }
  }
  return { ratio: count / a.length, mask };
}

/** Y a-t-il un pixel changé à moins de `radius` (fraction du carré) de ce point (0..1) ? */
export function changedNear(mask: Uint8Array, x: number, y: number, radius: number): boolean {
  const r = radius * SIDE;
  const cx = x * SIDE;
  const cy = y * SIDE;
  for (let j = Math.max(0, Math.floor(cy - r)); j <= Math.min(SIDE - 1, cy + r); j++) {
    for (let i = Math.max(0, Math.floor(cx - r)); i <= Math.min(SIDE - 1, cx + r); i++) {
      if (mask[j * SIDE + i] && Math.hypot(i - cx, j - cy) <= r) return true;
    }
  }
  return false;
}
