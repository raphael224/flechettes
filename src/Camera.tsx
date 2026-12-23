import { useEffect, useRef, useState } from 'preact/hooks';
import { SECTORS, label } from './board';
import {
  type Calibration, HANDLES, defaultCalibration, fromHandles, handlePoints, parseCalibration, polar, rotate,
} from './vision/calibration';
import { backCameras, cameraError, cameraId, cameraOpen, findBoard, openCamera, video } from './vision/camera';
import { type P, apply, invert } from './vision/geometry';
import type { Detection } from './vision/tracker';
import { store } from './device';

const SAVED = 'flechettes.calibration';
const LENS = 'flechettes.objectif';

/** Vue carrée de la caméra avec la grille dessinée par-dessus. */
export function CameraView({ calibration, tips = [], onHandles }: {
  calibration: Calibration | null; tips?: Detection[]; onHandles?: (p: P[]) => void;
}) {
  const holder = useRef<HTMLDivElement>(null);
  const loupe = useRef<HTMLCanvasElement>(null);
  const [drag, setDrag] = useState<number | null>(null);
  useEffect(() => {
    holder.current!.prepend(video);
    void video.play().catch(() => {});
  }, []);

  const inv = calibration && invert(calibration.h);
  const at = (r: number, deg: number) => apply(inv!, polar(r, deg)).map((n) => (n * 1000).toFixed(1)).join(',');
  const ring = (r: number) => Array.from({ length: 73 }, (_, i) => at(r, i * 5)).join(' ');
  const handles = calibration && onHandles ? handlePoints(calibration) : [];

  const move = (e: PointerEvent) => {
    if (drag === null) return;
    const box = holder.current!.getBoundingClientRect();
    const clamp = (n: number) => Math.min(1, Math.max(0, n));
    const p: P = [clamp((e.clientX - box.left) / box.width), clamp((e.clientY - box.top) / box.height)];
    onHandles!(handles.map((h, i) => (i === drag ? p : h)));
    // Loupe : le doigt cache le repère, on montre donc la zone agrandie dans un coin.
    const ctx = loupe.current?.getContext('2d');
    const s = Math.min(video.videoWidth, video.videoHeight);
    const w = s * 0.12;
    ctx?.drawImage(video, (video.videoWidth - s) / 2 + p[0] * s - w / 2, (video.videoHeight - s) / 2 + p[1] * s - w / 2, w, w, 0, 0, 240, 240);
  };

  return (
    <div class="camera" ref={holder} onPointerMove={move} onPointerUp={() => setDrag(null)} onPointerCancel={() => setDrag(null)}>
      <svg viewBox="0 0 1000 1000">
        {inv && calibration && (
          <g class="wires">
            {Object.values(calibration.radii).map((r) => <polyline key={r} points={ring(r)} />)}
            {SECTORS.map((_, i) => <polyline key={i} points={`${at(calibration.radii.outerBull, i * 18 + 9)} ${at(170, i * 18 + 9)}`} />)}
          </g>
        )}
        {inv && SECTORS.map((s, i) => {
          const [x, y] = at(190, i * 18).split(',');
          return <text key={s} x={x} y={y} class={s === 20 ? 'top' : ''}>{s}</text>;
        })}
        {inv && tips.map((t, i) => {
          const [x, y] = apply(inv, [t.x, t.y]);
          return <g key={i} class={`tip ${t.sure ? '' : 'unsure'}`}><circle cx={x * 1000} cy={y * 1000} r="16" /><text x={x * 1000} y={y * 1000 - 40}>{label(t.dart)}</text></g>;
        })}
        {handles.map(([x, y], i) => (
          <circle key={HANDLES[i]!.name} class="handle" cx={x * 1000} cy={y * 1000} r="42" aria-label={`Repère ${HANDLES[i]!.name}`}
            onPointerDown={(e) => { e.currentTarget.releasePointerCapture?.(e.pointerId); setDrag(i); }} />
        ))}
      </svg>
      {drag !== null && (
        <div class={`loupe ${handles[drag]![0] < 0.5 && handles[drag]![1] < 0.5 ? 'right' : ''}`}>
          <canvas ref={loupe} width="240" height="240" /><span>{HANDLES[drag]!.name}</span>
        </div>
      )}
    </div>
  );
}

export function Calibrate({ onDone, onManual }: { onDone: (c: Calibration) => void; onManual: () => void }) {
  const [calibration, setCalibration] = useState<Calibration | null>(null);
  const [message, setMessage] = useState('Ouverture de la caméra…');
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);
  const [lenses, setLenses] = useState<MediaDeviceInfo[]>([]);
  const alive = useRef(true);

  const search = async () => {
    setBusy(true);
    setCalibration(null);
    setError('');
    setMessage('Je cherche la cible… La première fois, le téléchargement peut prendre une minute.');
    try {
      let found: Calibration | null = null;
      for (let i = 0; i < 4 && !found && alive.current; i++) {
        found = (await findBoard()).calibration;
        if (!found) await new Promise((r) => setTimeout(r, 500));
      }
      if (!alive.current) return;
      if (found) {
        setCalibration(found);
        setMessage('Cible trouvée. Vérifie que la grille suit les fils et que le 20 jaune est sur le vrai 20.');
      } else {
        setCalibration(parseCalibration(store.get(SAVED)) ?? defaultCalibration());
        setMessage('Cible non trouvée. Montre-la en entier et réessaie, ou place les 4 repères à la main.');
      }
    } catch (e) {
      if (!alive.current) return;
      setCalibration(parseCalibration(store.get(SAVED)) ?? defaultCalibration());
      setMessage('');
      setError(`L’analyse n’a pas pu démarrer : ${e instanceof Error ? e.message : e}`);
    } finally { if (alive.current) setBusy(false); }
  };
  const start = async (lens?: string) => {
    setError('');
    setCalibration(null);
    setMessage('Ouverture de la caméra…');
    try {
      await openCamera(lens, () => { if (alive.current) setError('La caméra s’est arrêtée. Touche Réessayer.'); });
      if (!alive.current) return;
      setLenses(await backCameras());
      await search();
    } catch (e) {
      if (alive.current) { setMessage(''); setError(cameraError(e)); }
    }
  };
  useEffect(() => {
    alive.current = true;
    if (cameraOpen()) { void backCameras().then(setLenses); void search(); } else {
      // L'objectif mémorisé peut avoir disparu : on retombe alors sur la caméra arrière par défaut.
      const lens = store.get(LENS) ?? undefined;
      void navigator.mediaDevices?.enumerateDevices().then((d) => start(d.some((x) => x.deviceId === lens) ? lens : undefined), () => start());
      if (!navigator.mediaDevices) void start();
    }
    return () => { alive.current = false; };
  }, []);

  const changeLens = () => {
    const i = lenses.findIndex((l) => l.deviceId === cameraId());
    const lens = lenses[(i + 1) % lenses.length]!.deviceId;
    store.set(LENS, lens);
    void start(lens);
  };
  const turn = (k: number) => setCalibration((c) => c && { ...c, h: rotate(c.h, k) });
  const done = () => {
    store.set(SAVED, JSON.stringify(calibration));
    onDone(calibration!);
  };

  return (
    <main class="calibrate">
      <h1>Calibrage</h1>
      <p>Retire toutes les fléchettes. La cible doit être entière dans le carré et le téléphone bien fixe.</p>
      <CameraView calibration={calibration} onHandles={(p) => {
        const c = fromHandles(p, calibration!.radii);
        if (c && c.h.every(Number.isFinite)) setCalibration(c);
      }} />
      {message && <p class="message" role="status">{message}</p>}
      {error && <p class="warn" role="alert">{error}</p>}
      <div class="choice">
        <button disabled={busy || !calibration} onClick={() => turn(-1)}>⟲ Tourner le 20</button>
        <button disabled={busy || !calibration} onClick={() => turn(1)}>Tourner le 20 ⟳</button>
        <button disabled={busy && !error} onClick={() => (cameraOpen() ? search() : start())}>Réessayer</button>
        {lenses.length > 1 && <button disabled={busy} onClick={changeLens}>Changer d’objectif</button>}
      </div>
      <button class="primary big" disabled={busy || !calibration || !cameraOpen()} onClick={done}>La grille est alignée, jouer</button>
      <button class="link" onClick={onManual}>Compter à la main</button>
    </main>
  );
}
