import { type Calibration, type Zone, boardSquare, drift, grow } from './calibration';
import { cameraOpen, findBoard, findNew, grab, video } from './camera';
import { type Mat3, type P, apply, invert, mul } from './geometry';
import { SIDE, compare, toGray, warp } from './motion';
import { type Detection, type Heat, LIMITS, Stillness, average, locate } from './tracker';
import type { Image } from './worker';

export type WatchEvent =
  | { type: 'dart'; detection: Detection }
  | { type: 'takeout' }
  | { type: 'calibration'; calibration: Calibration }
  | { type: 'status'; text: string }
  | { type: 'error'; text: string };

const TICK = 150;
const INPUT = 512; // côté de l'image donnée au modèle
const SHIFTED = 3; // décalage, en pixels de la zone (1,1 mm chacun), au-delà duquel on recalibre
const UNIT: Mat3 = [1, 0, 0, 0, 1, 0, 0, 0, 1];

const FINE = 1280; // côté de l'image haute définition
const CLOSE = 320 / FINE; // part de la zone regardée de près

/** Une image de la zone : couleur pour le modèle, haute définition pour la pointe, gris pour la comparaison. */
interface Shot { color: Image; fine: Image; gray: Float32Array }

/** Dernières analyses, gardées en mémoire seulement, pour pouvoir envoyer un exemple d'erreur. */
export const evidence: { before: Image; after: Image; note: string }[] = [];

/** Surveille la cible en direct et signale ce qui s'y passe. Suppose une cible vide au démarrage. */
export function watch(start: Calibration, emit: (e: WatchEvent) => void) {
  let board = start; // valable pour l'image `empty`
  let zone = boardSquare(board);
  const still = new Stillness();
  let previous: Float32Array | null = null;
  let reference: Shot | null = null; // dernière image analysée
  let empty: Shot | null = null; // cible sans fléchette
  let occupied = false; // quelque chose est planté dans la cible, reconnu ou non
  let busy = false;
  let stopped = false;
  let blockedSince = 0;
  let retries = 0;
  let last = '';
  let speed = '';
  const status = (text: string) => { if (text !== last) { last = text; emit({ type: 'status', text }); } };
  const glance = () => toGray(grab(SIDE, zone).data);
  const shoot = (gray = glance()): Shot => ({ color: grab(INPUT, zone), fine: grab(FINE, zone), gray });

  /** Place une image ancienne exactement sur l'image actuelle. from : position actuelle → position ancienne. */
  const laid = (s: Shot, from: Mat3): Shot => ({
    color: { side: INPUT, data: warp(s.color.data, INPUT, 4, from) },
    fine: { side: FINE, data: warp(s.fine.data, FINE, 4, from) },
    gray: warp(s.gray, SIDE, 1, from),
  });

  async function look(after: Shot, before: Shot): Promise<Heat> {
    // toB : position dans `after` → dans `before`. Superposer les deux images aide beaucoup le modèle.
    const { toB, shift } = compare(after.gray, before.gray);
    const old = shift > 0.3 && shift < Infinity ? warp(before.color.data, INPUT, 4, toB) : before.color.data;
    const { heat, ms, engine } = await findNew('tip', after.color, { side: INPUT, data: old });
    speed = `${(ms / 1000).toFixed(1).replace('.', ',')} s, ${engine === 'webgpu' ? 'puce graphique' : 'processeur'}`;
    return heat;
  }

  /** Regarde de près autour de `centre` ; renvoie la carte dans les coordonnées de la zone. */
  async function lookClose(after: Shot, before: Shot, centre: P): Promise<Heat> {
    const { toB, shift } = compare(after.gray, before.gray);
    const corner = centre.map((v) => v - CLOSE / 2) as P;
    const part: Mat3 = [CLOSE, 0, corner[0], 0, CLOSE, corner[1], 0, 0, 1];
    const cut = (s: Shot, from: Mat3): Image => ({ side: 320, data: warp(s.fine.data, FINE, 4, from, 320) });
    const { heat } = await findNew('point', cut(after, part), cut(before, shift < Infinity ? mul(toB, part) : part));
    return { ...heat, cells: heat.cells.map((c) => ({ x: corner[0] + c.x * CLOSE, y: corner[1] + c.y * CLOSE, p: c.p })) };
  }

  const unitToZone = (z: Zone): Mat3 => [z.size, 0, z.x, 0, z.size, z.y, 0, 0, 1];
  /** Le téléphone ou la cible a bougé : retrouve la grille sans déranger les joueurs. */
  async function follow(): Promise<boolean> {
    const wide = [grow(zone, 1.1), grow(zone, 1.6), { x: -0.17, y: -0.17, size: 1.34 }];
    const found = await findBoard(wide);
    if (stopped || !found || !reference || !empty || drift(board, found) < 1.5) return false;
    const old = mul(board.h, unitToZone(zone));
    board = { ...found, radii: board.radii };
    const next = boardSquare(board);
    // position dans la nouvelle zone → mm → position dans l'ancienne zone
    const from = mul(invert(old), mul(board.h, unitToZone(next)));
    zone = next;
    reference = laid(reference, from);
    empty = laid(empty, from);
    previous = null;
    emit({ type: 'calibration', calibration: board });
    return true;
  }

  async function step() {
    if (document.visibilityState !== 'visible') return;
    if (!cameraOpen()) { status('⚠ Caméra arrêtée'); return; }
    if (video.paused) { await video.play(); return; }
    if (!reference || !empty) {
      status('Préparation… ne lance pas encore');
      const first = shoot();
      // Charge les modèles avant la première fléchette.
      await look(first, first);
      await lookClose(first, first, [0.5, 0.5]);
      reference = empty = first;
      previous = first.gray;
      return;
    }
    const gray = glance();
    const motion = previous ? compare(previous, gray).ratio : 1;
    previous = gray;
    const change = compare(reference.gray, gray);
    let action = still.tick(motion, change.ratio);
    if (action === 'wait') {
      blockedSince = 0;
      status(motion > LIMITS.motion ? `Mouvement… (${(motion * 100).toFixed(1).replace('.', ',')} %)` : `Prêt · ${speed}`);
      return;
    }
    if (action === 'blocked') {
      status('Quelqu’un est devant la cible');
      blockedSince ||= Date.now();
      if (Date.now() - blockedSince < 2500) return;
      // Tout a changé et plus rien ne bouge : l'image a glissé, ou la lumière a changé.
      blockedSince = 0;
      if (await follow()) return;
      action = 'analyse';
    }
    status('Analyse…');
    const now = shoot(gray);
    const sinceEmpty = compare(empty.gray, now.gray);
    if (sinceEmpty.shift > SHIFTED && retries++ < 2 && await follow()) return;

    // Plus rien par rapport à la cible vide : les fléchettes ont été retirées. À vérifier d'abord,
    // car un retrait change l'image au même endroit qu'une fléchette qui arrive.
    const bare = (await look(now, empty)).none > 0.5;
    const disturbed = (later: Float32Array) => compare(now.gray, later).ratio > LIMITS.newDart * 2 && retries++ < 4;
    // Quelque chose est arrivé pendant l'analyse : on recommence avec l'image suivante.
    if (stopped || disturbed(glance())) return;
    const record = (note: string) => {
      evidence.push({ before: reference!.color, after: now.color, note });
      if (evidence.length > 6) evidence.shift();
      reference = now;
    };
    if (bare) {
      retries = 0;
      record('cible vide');
      if (Number.isFinite(sinceEmpty.shift)) {
        // La calibration suit la nouvelle image vide.
        const z = unitToZone(zone);
        board = { ...board, h: mul(board.h, mul(z, mul(invert(sinceEmpty.toB), invert(z)))) };
      }
      empty = now;
      if (occupied) {
        occupied = false;
        emit({ type: 'takeout' });
        // Cible vide et immobile : bon moment pour vérifier la grille en silence.
        const check = await findBoard([grow(zone, 1.1)]);
        if (check && !stopped && drift(board, check) > 2.5) await follow();
      }
      status(`Prêt · ${speed}`);
      return;
    }
    occupied = true;
    const toBoard = ([x, y]: P): P => {
      const back = Number.isFinite(sinceEmpty.shift) ? invert(sinceEmpty.toB) : UNIT;
      const [u, v] = apply(back, [x, y]);
      return apply(board.h, [zone.x + u * zone.size, zone.y + v * zone.size]);
    };
    // 1. Sur toute la cible : y a-t-il une nouvelle fléchette, et où à peu près ?
    let heat = await look(now, reference);
    if (Math.max(heat.none, 1 - heat.none) < 0.9) {
      const again = shoot();
      if (stopped || disturbed(again.gray)) return;
      heat = average([heat, await look(again, reference)]);
    }
    const rough = heat.none < 0.5 ? locate(heat, toBoard, board.radii) : null;
    let found = rough;
    if (rough) {
      // 2. De près, en haute définition : où est exactement la pointe ?
      const looks = [await lookClose(now, reference, rough.at)];
      const precise = () => locate(average(looks), toBoard, board.radii, (6 / 160) * CLOSE);
      found = precise();
      if (!found?.sure) {
        // Un doute : deux images de plus, recentrées sur la pointe.
        for (let i = 0; i < 2; i++) looks.push(await lookClose(shoot(), reference, found?.at ?? rough.at));
        found = precise();
      }
      if (stopped || disturbed(glance())) return;
      if (!found || average(looks).none > 0.5) found = { ...rough, sure: false };
    }
    retries = 0;
    const fresh = found;
    record(fresh ? `${JSON.stringify(fresh.dart)} ${fresh.confidence.toFixed(2)}` : `rien ${heat.none.toFixed(2)}`);
    if (fresh) emit({ type: 'dart', detection: fresh });
    status(`Prêt · ${speed}`);
  }

  const timer = setInterval(() => {
    if (busy || stopped) return;
    busy = true;
    step().catch((e: unknown) => emit({ type: 'error', text: e instanceof Error ? e.message : String(e) })).finally(() => { busy = false; });
  }, TICK);

  return { stop() { stopped = true; clearInterval(timer); } };
}
export type Watcher = ReturnType<typeof watch>;
