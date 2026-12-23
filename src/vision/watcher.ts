import { type Calibration, boardSquare, drift, grow } from './calibration';
import { cameraOpen, findBoard, findTips, grab, video } from './camera';
import { apply } from './geometry';
import { SIDE, changedNear, compare, toGray } from './motion';
import { type Detection, Tracker } from './tracker';

export type WatchEvent =
  | { type: 'dart'; detection: Detection }
  | { type: 'takeout'; seen: number }
  | { type: 'missed' } | { type: 'fallen' } | { type: 'moved' }
  | { type: 'status'; text: string }
  | { type: 'error'; text: string };

const TICK = 150;
const MOVED_MM = 4;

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
  let last = '';
  const status = (text: string) => { if (text !== last) { last = text; emit({ type: 'status', text }); } };
  const look = () => toGray(grab(SIDE, zone).data);

  async function hasMoved(): Promise<boolean> {
    const calibration = await findBoard([grow(zone, 1.1), grow(zone, 1.6)]);
    if (stopped || !calibration || drift(c, calibration) <= MOVED_MM) return false;
    paused = true;
    emit({ type: 'moved' });
    return true;
  }

  async function step() {
    if (document.visibilityState !== 'visible') return;
    if (!cameraOpen()) { status('⚠ Caméra arrêtée : touche « Recalibrer la caméra »'); return; }
    if (video.paused) { await video.play(); return; }
    const now = look();
    if (!previous || !reference || !empty) { previous = reference = empty = now; return; }
    const motion = compare(previous, now).ratio;
    previous = now;
    const change = compare(reference, now);
    const action = tracker.tick(motion, change.ratio);
    if (action !== 'blocked') blockedSince = 0;
    if (action === 'wait') { status(motion > 0.0015 ? 'Mouvement…' : 'Prêt'); return; }
    if (action === 'blocked') {
      status('Vue gênée ou lumière changée');
      blockedSince ||= Date.now();
      if (Date.now() - blockedSince > 5000) {
        blockedSince = 0;
        // Tout a changé mais rien ne bouge : téléphone déplacé, ou simple changement de lumière.
        if (!await hasMoved() && !tracker.known.length) reference = empty = now;
      }
      return;
    }
    status('Analyse…');
    const { tips, ms, engine } = await findTips(zone);
    if (stopped) return;
    // Si quelque chose a bougé pendant l'analyse, on ne conclut rien : on recommencera au calme.
    if (compare(now, look()).ratio > 0.003) return;
    // Bien plus de changement qu'une fléchette n'en cause : on vérifie que rien n'a bougé avant de compter.
    if (change.ratio > 0.025 && await hasMoved()) return;
    const fromEmpty = compare(empty, now).ratio;
    const result = tracker.analyse(tips.map((t) => {
      const [x, y] = apply(c.h, [zone.x + t.x * zone.size, zone.y + t.y * zone.size]);
      return { x, y, score: t.score, changed: changedNear(change.mask, t.x, t.y, near) };
    }), fromEmpty, change.ratio);
    reference = now;
    status(`Prêt (${(ms / 1000).toFixed(1).replace('.', ',')} s, ${engine === 'webgpu' ? 'puce graphique' : 'processeur'})`);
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
