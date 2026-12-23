/** Géométrie projective. Une matrice 3×3 est rangée ligne par ligne. */
export type P = [number, number];
export type Mat3 = number[];

export function apply(m: Mat3, [x, y]: P): P {
  const w = m[6]! * x + m[7]! * y + m[8]!;
  return [(m[0]! * x + m[1]! * y + m[2]!) / w, (m[3]! * x + m[4]! * y + m[5]!) / w];
}

export function mul(a: Mat3, b: Mat3): Mat3 {
  return Array.from({ length: 9 }, (_, i) => {
    const r = Math.floor(i / 3) * 3;
    const c = i % 3;
    return a[r]! * b[c]! + a[r + 1]! * b[c + 3]! + a[r + 2]! * b[c + 6]!;
  });
}

export function invert(m: Mat3): Mat3 {
  const [a, b, c, d, e, f, g, h, i] = m as [number, number, number, number, number, number, number, number, number];
  const A = e * i - f * h;
  const B = f * g - d * i;
  const C = d * h - e * g;
  const det = a * A + b * B + c * C;
  if (!Number.isFinite(det) || Math.abs(det) < 1e-15) throw new Error('Matrice non inversible');
  return [A, c * h - b * i, b * f - c * e, B, a * i - c * g, c * d - a * f, C, b * g - a * h, a * e - b * d].map((v) => v / det);
}

/** Pivot de Gauss ; null si le système est dégénéré. */
export function solve(m: number[][], v: number[]): number[] | null {
  const n = v.length;
  const a = m.map((r, i) => [...r, v[i]!]);
  for (let p = 0; p < n; p++) {
    let best = p;
    for (let r = p + 1; r < n; r++) if (Math.abs(a[r]![p]!) > Math.abs(a[best]![p]!)) best = r;
    if (Math.abs(a[best]![p]!) < 1e-12) return null;
    [a[p], a[best]] = [a[best]!, a[p]!];
    for (let r = 0; r < n; r++) {
      if (r === p) continue;
      const k = a[r]![p]! / a[p]![p]!;
      for (let c = p; c <= n; c++) a[r]![c]! -= k * a[p]![c]!;
    }
  }
  return a.map((r, i) => r[n]! / r[i]!);
}

/** Moindres carrés : lignes·x = v. */
export function leastSquares(rows: number[][], v: number[]): number[] | null {
  const n = rows[0]!.length;
  const m = Array.from({ length: n }, () => new Array<number>(n).fill(0));
  const b = new Array<number>(n).fill(0);
  rows.forEach((r, k) => {
    for (let i = 0; i < n; i++) {
      b[i]! += r[i]! * v[k]!;
      for (let j = 0; j < n; j++) m[i]![j]! += r[i]! * r[j]!;
    }
  });
  return solve(m, b);
}

function normalizer(pts: P[]): Mat3 {
  const cx = pts.reduce((s, p) => s + p[0], 0) / pts.length;
  const cy = pts.reduce((s, p) => s + p[1], 0) / pts.length;
  const d = pts.reduce((s, p) => s + Math.hypot(p[0] - cx, p[1] - cy), 0) / pts.length || 1;
  return [1 / d, 0, -cx / d, 0, 1 / d, -cy / d, 0, 0, 1];
}

/** Homographie envoyant src sur dst (4 points ou plus). */
export function homography(src: P[], dst: P[]): Mat3 | null {
  if (src.length < 4) return null;
  const ns = normalizer(src);
  const nd = normalizer(dst);
  const rows: number[][] = [];
  const v: number[] = [];
  src.forEach((s, i) => {
    const [x, y] = apply(ns, s);
    const [u, w] = apply(nd, dst[i]!);
    rows.push([x, y, 1, 0, 0, 0, -u * x, -u * y], [0, 0, 0, x, y, 1, -w * x, -w * y]);
    v.push(u, w);
  });
  const h = src.length === 4 ? solve(rows, v) : leastSquares(rows, v);
  return h && mul(invert(nd), mul([...h, 1], ns));
}
