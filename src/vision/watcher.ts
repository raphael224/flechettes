import { type Calibration, boardSquare, drift, grow } from './calibration';
import { cameraOpen, findBoard, findTips, grab, video } from './camera';
import { apply } from './geometry';
import { SIDE, changedNear, compare, toGray } from './motion';
import { type Detection, LIMITS, type Tip, Tracker, fuse } from './tracker';

export type WatchEvent =
  | { type: 'dart'; detection: Detection }
  | { type: 'takeout'; seen: number }
  | { type: 'missed' } | { type: 'fallen' } | { type: 'moved' }
  | { type: 'status'; text: string }
  | { type: 'error'; text: string };

const TICK = 150;
const MOVED_MM = 4;
const SHIFTED = 2; // décalage durable, en pixels de la zone (1,1 mm chacun), qui mérite une vérification

/** Surveille la cible en direct et signale ce qui s'y passe. Suppose une cible vide au démarrage. */
export function watch(c: Calibration, emit: (e: WatchEvent) => void) {
  const zone = boardSquare(c);
  const tracker = new Tracker(c.radii);
  const near = 20 / (340 * 1.3); // 20 mm, en fraction de la zone
  let previous: Float32Array | null = null;
  let reference: Float32Array | null = null; // dernière image analysée
  let empty: Float32Array | null = null;
  let busy = false;
  let stopped = false;
  let paused = false;
  let blockedSince = 0;
  let retries = 0;
  let last = '';
  let speed = '';
  const status = (text: string) => { if (text !== last) { last = text; emit({ type: 'status', text }); } };
  const look = () => toGray(grab(SIDE, zone).data);

  /** Analyse l'image actuelle ; `mask` dit où l'image a changé. */
  async function tipsNow(mask?: Uint8Array): Promise<Tip[]> {
    const { tips, ms, engine } = await findTips(zone);
    speed = `analyse ${(ms / 1000).toFixed(1).replace('.', ',')} s, ${engine === 'webgpu' ? 'puce graphique' : 'processeur'}`;
    return tips.map((t) => {
      const [x, y] = apply(c.h, [zone.x + t.x * zone.size, zone.y + t.y * zone.size]);
      return { x, y, score: t.score, changed: !mask || changedNear(mask, t.x, t.y, near) };
    });
  }

  /** Alerte seulement si deux mesures de suite donnent la même nouvelle position : une main peut fausser une mesure. */
  async function hasMoved(): Promise<boolean> {
    const measure = () => findBoard([grow(zone, 1.1), grow(zone, 1.6)]);
    const one = await measure();
    if (stopped || !one || drift(c, one) <= MOVED_MM) return false;
    await new Promise((r) => setTimeout(r, 700));
    const two = await measure();
    if (stopped || !two || drift(c, two) <= MOVED_MM || drift(one, two) > MOVED_MM / 2) return false;
    paused = true;
    emit({ type: 'moved' });
    return true;
  }
  /** Une main ou une autre fléchette est arrivée pendant l'analyse : on recommencera avec l'image suivante. */
  const disturbed = (now: Float32Array) => compare(now, look()).ratio > LIMITS.newDart * 2 && retries++ < 4;

  async function step() {
    if (document.visibilityState !== 'visible') return;
    if (!cameraOpen()) { status('⚠ Caméra arrêtée : touche « Recalibrer la caméra »'); return; }
    if (video.paused) { await video.play(); return; }
    if (!previous || !reference || !empty) {
      // Charge le modèle avant la première fléchette et repère les vieux trous qui ressemblent à des pointes.
      status('Préparation… ne lance pas encore');
      const start = look();
      tracker.holes = await tipsNow();
      previous = reference = empty = start; // prise avant l'analyse : une fléchette lancée trop tôt sera vue ensuite
      return;
    }
    const now = look();
    const motion = compare(previous, now).ratio;
    previous = now;
    const change = compare(reference, now);
    let action = tracker.tick(motion, change.ratio);
    if (action === 'wait') { status(motion > LIMITS.motion ? `Mouvement… (${(motion * 100).toFixed(1).replace('.', ',')} %)` : `Prêt · ${speed}`); return; }
    if (action === 'blocked') {
      status('Vue gênée ou lumière changée');
      blockedSince ||= Date.now();
      if (Date.now() - blockedSince > 5000) {
        blockedSince = 0;
        // Tout a changé mais rien ne bouge : téléphone déplacé, ou changement de lumière.
        if (await hasMoved()) return;
        if (tracker.known.length) action = 'analyse'; else reference = empty = now;
      }
      if (action === 'blocked') return;
    }
    blockedSince = 0;
    status('Analyse…');
    let tips = await tipsNow(change.mask);
    if (stopped || disturbed(now)) return;
    const sinceEmpty = compare(empty, now);
    if ((change.ratio > 0.025 || sinceEmpty.shift > SHIFTED) && await hasMoved()) return;
    const first = tracker.choose(tips);
    if (first ? first.reason : change.ratio > LIMITS.missed) {
      // Un doute : on regarde deux images de plus avant de trancher.
      status('Je vérifie…');
      tips = fuse([tips, await tipsNow(change.mask), await tipsNow(change.mask)]);
      if (stopped || disturbed(now)) return;
    }
    retries = 0;
    const result = tracker.analyse(tips, sinceEmpty.ratio, change.ratio);
    reference = now;
    status(`Prêt · ${speed}`);
    for (const detection of result.added) emit({ type: 'dart', detection });
    if (result.missed && !await hasMoved()) emit({ type: 'missed' });
    if (result.fallen) emit({ type: 'fallen' });
    if (result.takeout) {
      empty = now;
      emit({ type: 'takeout', seen: tracker.inTurn });
      tracker.newTurn();
      await hasMoved();
    }
  }

  const timer = setInterval(() => {
    if (busy || paused || stopped) return;
    busy = true;
    step().catch((e: unknown) => emit({ type: 'error', text: e instanceof Error ? e.message : String(e) })).finally(() => { busy = false; });
  }, TICK);

  return {
    stop() { stopped = true; clearInterval(timer); },
    /** Le joueur a changé à la main : les fléchettes encore plantées ne comptent plus pour le tour. */
    newTurn() { tracker.newTurn(); },
  };
}
export type Watcher = ReturnType<typeof watch>;
