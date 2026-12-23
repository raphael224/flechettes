/// <reference lib="webworker" />
import * as ort from 'onnxruntime-web/webgpu';
import wasmUrl from 'onnxruntime-web/ort-wasm-simd-threaded.asyncify.wasm?url';
import { type Calibration, type Crossing, fitBoard, rotate } from './calibration';
import { apply, invert } from './geometry';
import type { Heat } from './tracker';

ort.env.wasm.wasmPaths = { wasm: new URL(wasmUrl, self.location.href).href };
ort.env.wasm.numThreads = 1; // GitHub Pages ne permet pas les fils d'exécution multiples
ort.env.logLevel = 'error';

export interface Image { data: Uint8ClampedArray; side: number }
export type Request = { id: number; type: 'calibrate' | 'tip' | 'point'; image: Image; before?: Image; base: string };
export type Response = { id: number; error?: string; ms: number; engine: string; calibration?: Calibration | null; heat?: Heat };

type Engine = 'webgpu' | 'wasm';
let engine: Engine = 'gpu' in navigator ? 'webgpu' : 'wasm';
const verified = new Set<string>();
const sessions = new Map<string, Promise<ort.InferenceSession>>();

function session(base: string, name: string, on: Engine) {
  const key = `${name}:${on}`;
  let s = sessions.get(key);
  if (!s) {
    s = ort.InferenceSession.create(new URL(`models/${name}.onnx`, base).href, { executionProviders: [on] });
    s.catch(() => sessions.delete(key));
    sessions.set(key, s);
  }
  return s;
}

function tensor({ data, side }: Image): ort.Tensor {
  const n = side * side;
  const v = new Float32Array(3 * n);
  for (let i = 0, j = 0; i < n; i++, j += 4) {
    v[i] = data[j]! / 255;
    v[n + i] = data[j + 1]! / 255;
    v[2 * n + i] = data[j + 2]! / 255;
  }
  return new ort.Tensor('float32', v, [1, 3, side, side]);
}

/** Entrée du modèle avant/après : image actuelle puis image précédente, en bleu-vert-rouge. */
function pair(after: Image, before: Image): ort.Tensor {
  const n = after.side * after.side;
  const v = new Float32Array(6 * n);
  [after.data, before.data].forEach((data, k) => {
    for (let i = 0, j = 0; i < n; i++, j += 4) for (let c = 0; c < 3; c++) v[(k * 3 + c) * n + i] = data[j + 2 - c]! / 255;
  });
  return new ort.Tensor('float32', v, [1, 6, after.side, after.side]);
}

async function runOn(base: string, name: string, input: () => ort.Tensor, on: Engine): Promise<Float32Array> {
  const s = await session(base, name, on);
  const out = await s.run({ [s.inputNames[0]!]: input() });
  return (await out[s.outputNames[0]!]!.getData()) as Float32Array;
}

/** Le moteur graphique peut se tromper en silence sur certains téléphones : on le compare une fois au processeur, pour chaque modèle. */
async function run(base: string, name: string, input: () => ort.Tensor): Promise<Float32Array> {
  if (engine === 'wasm') return runOn(base, name, input, 'wasm');
  let fast: Float32Array;
  try {
    fast = await runOn(base, name, input, 'webgpu');
  } catch {
    engine = 'wasm';
    return runOn(base, name, input, 'wasm');
  }
  if (verified.has(name)) return fast;
  let safe: Float32Array;
  try { safe = await runOn(base, name, input, 'wasm'); } catch { verified.add(name); return fast; } // pas assez de mémoire pour vérifier
  const from = name === 'crossings' ? (safe.length / 9) * 4 : 0; // les croisements : on compare les confiances
  let worst = 0;
  for (let i = from; i < safe.length; i++) worst = Math.max(worst, Math.abs(safe[i]! - fast[i]!));
  verified.add(name);
  if (!(worst < 0.05)) { engine = 'wasm'; return safe; }
  // Vérification faite : on libère la mémoire de la copie « processeur ».
  const spare = sessions.get(`${name}:wasm`);
  sessions.delete(`${name}:wasm`);
  await (await spare)?.release();
  return fast;
}

/** Décode une sortie YOLO [4 + classes, N] et supprime les doublons. */
function decode(out: Float32Array, classes: number, side: number, min: number, apart: number): Crossing[] {
  const n = out.length / (4 + classes);
  const all: Crossing[] = [];
  for (let i = 0; i < n; i++) {
    let kind = 0;
    for (let c = 1; c < classes; c++) if (out[(4 + c) * n + i]! > out[(4 + kind) * n + i]!) kind = c;
    const score = out[(4 + kind) * n + i]!;
    if (score >= min) all.push({ x: out[i]! / side, y: out[n + i]! / side, kind, score });
  }
  all.sort((a, b) => b.score - a.score);
  const kept: Crossing[] = [];
  for (const p of all) if (!kept.some((q) => q.kind === p.kind && Math.hypot(p.x - q.x, p.y - q.y) < apart)) kept.push(p);
  return kept;
}

/** Redresse la cible vue de face, pour le modèle qui cherche le 20. */
function straighten(image: Image, c: Calibration): Image {
  const side = 512;
  const inv = invert(c.h);
  const data = new Uint8ClampedArray(side * side * 4);
  const mm = (170 * 1.6 * 2) / side;
  for (let y = 0; y < side; y++) {
    for (let x = 0; x < side; x++) {
      const [u, v] = apply(inv, [(x - side / 2) * mm, (side / 2 - y) * mm]);
      const px = u * image.side - 0.5;
      const py = v * image.side - 0.5;
      const x0 = Math.floor(px);
      const y0 = Math.floor(py);
      if (x0 < 0 || y0 < 0 || x0 >= image.side - 1 || y0 >= image.side - 1) continue;
      const fx = px - x0;
      const fy = py - y0;
      const i = (y0 * image.side + x0) * 4;
      const down = image.side * 4;
      for (let k = 0; k < 3; k++) {
        data[(y * side + x) * 4 + k] = (image.data[i + k]! * (1 - fx) + image.data[i + 4 + k]! * fx) * (1 - fy)
          + (image.data[i + down + k]! * (1 - fx) + image.data[i + down + 4 + k]! * fx) * fy;
      }
    }
  }
  return { data, side };
}

// 0,75 et non 0,5 : pendant l'apprentissage, les positions sont comptées depuis le centre du premier pixel.
/** Sortie [grille × grille + 1] : probabilités par case, puis « rien de nouveau ». */
function heat(out: Float32Array): Heat {
  const n = out.length - 1;
  const grid = Math.sqrt(n);
  const cells: Heat['cells'] = [];
  for (let i = 0; i < n; i++) if (out[i]! > 0.002) cells.push({ x: ((i % grid) + 0.75) / grid, y: (Math.floor(i / grid) + 0.75) / grid, p: out[i]! });
  return { cells, none: out[n]! };
}

async function calibrate(base: string, image: Image): Promise<Calibration | null> {
  const fit = fitBoard(decode(await run(base, 'crossings', () => tensor(image)), 5, image.side, 0.25, 0.012));
  if (!fit) return null;
  const straight = straighten(image, fit);
  const scores = await run(base, 'orientation', () => tensor(straight));
  const k = scores.indexOf(Math.max(...scores));
  return { h: rotate(fit.h, k), radii: fit.radii, auto: true };
}

self.onmessage = async ({ data }: MessageEvent<Request>) => {
  const t = performance.now();
  const reply: Response = { id: data.id, ms: 0, engine };
  try {
    if (data.type === 'calibrate') reply.calibration = await calibrate(data.base, data.image);
    else reply.heat = heat(await run(data.base, data.type, () => pair(data.image, data.before!)));
  } catch (e) {
    reply.error = e instanceof Error ? e.message : String(e);
  }
  reply.ms = Math.round(performance.now() - t);
  reply.engine = engine;
  self.postMessage(reply);
};
