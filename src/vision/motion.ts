import { type Mat3, solve } from './geometry';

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

/**
 * shift : décalage d'ensemble entre les deux images, en pixels ; Infinity si elles ne se superposent pas.
 * toB : position dans a → position dans b (coordonnées 0..1).
 */
export interface Change { ratio: number; mask: Uint8Array; shift: number; toB: Mat3 }

/**
 * Recale b sur a : petit déplacement, léger changement d'échelle (mise au point) et de lumière.
 * Un téléphone sur pied vibre toujours un peu ; sans ce recalage, chaque fil de la cible semblerait bouger.
 */
function align(a: Float32Array, b: Float32Array): { image: Float32Array; shift: number; toB: Mat3 } {
  const half = SIDE / 2;
  const q = [0, 0, 0, 0, 0, 0]; // dx, dy, échelle, rotation, gain, décalage de lumière
  let out = b;
  for (let turn = 0; turn < 4; turn++) {
    const n = 6;
    const m = Array.from({ length: n }, () => new Array<number>(n).fill(0));
    const v = new Array<number>(n).fill(0);
    const limit = [90, 45, 30, 25][turn]!; // les gros écarts sont des objets, pas un décalage
    for (let y = 6; y < SIDE - 6; y += 3) {
      for (let x = 6 + (y % 2); x < SIDE - 6; x += 3) {
        const i = y * SIDE + x;
        const e = out[i]! - a[i]!;
        if (Math.abs(e) > limit) continue;
        const gx = (a[i + 1]! - a[i - 1]!) / 2;
        const gy = (a[i + SIDE]! - a[i - SIDE]!) / 2;
        const X = (x - half) / half;
        const Y = (y - half) / half;
        const r = [gx, gy, gx * X + gy * Y, gy * X - gx * Y, a[i]! / 128, 1];
        for (let j = 0; j < n; j++) { v[j]! += r[j]! * e; for (let k = j; k < n; k++) m[j]![k]! += r[j]! * r[k]!; }
      }
    }
    for (let j = 0; j < n; j++) { m[j]![j]! += 1e-3; for (let k = 0; k < j; k++) m[j]![k] = m[k]![j]!; }
    const d = solve(m, v);
    if (!d) break;
    d.forEach((k, j) => { q[j]! += k; });
    if (Math.abs(q[0]!) > 8 || Math.abs(q[1]!) > 8 || Math.abs(q[2]!) > 8 || Math.abs(q[3]!) > 8 || Math.abs(q[4]!) > 60) return { image: b, shift: Infinity, toB: [1, 0, 0, 0, 1, 0, 0, 0, 1] };
    const [dx, dy, s, w, gain, light] = q as [number, number, number, number, number, number];
    out = new Float32Array(b.length);
    for (let y = 0; y < SIDE; y++) {
      for (let x = 0; x < SIDE; x++) {
        const X = (x - half) / half;
        const Y = (y - half) / half;
        const u = Math.min(SIDE - 1.001, Math.max(0, x - dx - s * X + w * Y));
        const t = Math.min(SIDE - 1.001, Math.max(0, y - dy - s * Y - w * X));
        const x0 = Math.floor(u);
        const y0 = Math.floor(t);
        const fx = u - x0;
        const fy = t - y0;
        const i = y0 * SIDE + x0;
        const value = (b[i]! * (1 - fx) + b[i + 1]! * fx) * (1 - fy) + (b[i + SIDE]! * (1 - fx) + b[i + SIDE + 1]! * fx) * fy;
        out[y * SIDE + x] = (value - light) / (1 + gain / 128);
      }
    }
  }
  const [dx, dy, s, w] = q as [number, number, number, number, number, number];
  const k = 1 / half; // x' = x − dx − s·(x−½côté)/½côté + w·(y−½côté)/½côté, ramené à 0..1
  const toB = [1 - s * k, w * k, (-dx + s - w) / SIDE, -w * k, 1 - s * k, (-dy + s + w) / SIDE, 0, 0, 1];
  return { image: out, toB, shift: Math.hypot(q[0]!, q[1]!) + Math.hypot(q[2]!, q[3]!) };
}

export function compare(a: Float32Array, b: Float32Array): Change {
  const { image: c, shift, toB } = align(a, b);
  const raw = new Uint8Array(a.length);
  for (let y = 2; y < SIDE - 2; y++) {
    for (let x = 2; x < SIDE - 2; x++) {
      const i = y * SIDE + x;
      if (Math.abs(c[i]! - a[i]!) <= PIXEL) continue;
      // Tolérance d'un pixel : un bord qui a glissé n'est pas un objet nouveau.
      let lo = Infinity;
      let hi = -Infinity;
      for (let j = -SIDE; j <= SIDE; j += SIDE) for (let k = -1; k <= 1; k++) { const g = a[i + j + k]!; if (g < lo) lo = g; if (g > hi) hi = g; }
      if (c[i]! > hi + PIXEL / 2 || c[i]! < lo - PIXEL / 2) raw[i] = 1;
    }
  }
  // Un pixel isolé est du bruit : on exige un petit carré 2×2 changé.
  const mask = new Uint8Array(a.length);
  let count = 0;
  for (let i = SIDE + 1; i < a.length; i++) {
    if (raw[i] && raw[i - 1] && raw[i - SIDE] && raw[i - SIDE - 1]) { mask[i] = 1; count++; }
  }
  return { ratio: count / a.length, mask, shift, toB };
}

/**
 * Redessine une image à `channels` canaux. `from` : position voulue → position dans l'image d'origine (0..1) ;
 * `size` : côté du résultat.
 */
export function warp<T extends Float32Array | Uint8ClampedArray>(src: T, side: number, channels: number, from: Mat3, size = side): T {
  const out = new (src.constructor as new (n: number) => T)(size * size * channels);
  for (let y = 0; y < size; y++) {
    for (let x = 0; x < size; x++) {
      const a = (x + 0.5) / size;
      const b = (y + 0.5) / size;
      const w = from[6]! * a + from[7]! * b + from[8]!;
      const u = Math.min(side - 1.001, Math.max(0, ((from[0]! * a + from[1]! * b + from[2]!) / w) * side - 0.5));
      const v = Math.min(side - 1.001, Math.max(0, ((from[3]! * a + from[4]! * b + from[5]!) / w) * side - 0.5));
      const x0 = Math.floor(u);
      const y0 = Math.floor(v);
      const fx = u - x0;
      const fy = v - y0;
      const i = (y0 * side + x0) * channels;
      const down = side * channels;
      for (let c = 0; c < channels; c++) {
        out[(y * size + x) * channels + c] = (src[i + c]! * (1 - fx) + src[i + channels + c]! * fx) * (1 - fy)
          + (src[i + down + c]! * (1 - fx) + src[i + down + channels + c]! * fx) * fy;
      }
    }
  }
  return out;
}
