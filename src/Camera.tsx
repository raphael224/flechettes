import { useEffect, useLayoutEffect, useRef, useState } from 'preact/hooks';
import { SECTORS, label } from './board';
import {
  type Calibration, HANDLES, type Zone, boardSquare, defaultCalibration, flatness, fromHandles, grow, handlePoints, parseCalibration, polar, rotate,
} from './vision/calibration';
import { backCameras, cameraError, cameraId, cameraOpen, findBoard, FULL, margins, openCamera, squareSide, video } from './vision/camera';
import { type P, apply, invert } from './vision/geometry';
import type { Detection } from './vision/tracker';
import { store } from './device';
import { Icon } from './ui';

const SAVED = 'flechettes.calibration';
const LENS = 'flechettes.objectif';

const MAX_ZOOM = 8;
/** Garde la vue dans l'image de la caméra, y compris ses bords hors du carré central. */
function clampZone(z: Zone): Zone {
  const m = margins();
  const size = Math.min(1, Math.max(1 / MAX_ZOOM, z.size));
  const fit = (v: number, edge: number) => Math.min(1 + edge - size, Math.max(-edge, v));
  return { x: fit(z.x, m.x), y: fit(z.y, m.y), size };
}
/** Change la taille de la vue en gardant fixe le point (u, v) de l'écran, 0..1. */
const zoomAt = (z: Zone, size: number, u = 0.5, v = 0.5): Zone => {
  const s = Math.min(1, Math.max(1 / MAX_ZOOM, size));
  return clampZone({ x: z.x + u * (z.size - s), y: z.y + v * (z.size - s), size: s });
};

/** Vue carrée de la caméra avec la grille dessinée par-dessus. */
export function CameraView({ calibration, zone, tips = [], onHandles, onZone }: {
  calibration: Calibration | null; zone: Zone; tips?: Detection[];
  onHandles?: (p: P[]) => void; onZone?: (z: Zone) => void;
}) {
  const holder = useRef<HTMLDivElement>(null);
  const loupe = useRef<HTMLCanvasElement>(null);
  const fingers = useRef(new Map<number, P>());
  const [drag, setDrag] = useState<number | null>(null);
  const [, redraw] = useState(0);
  useEffect(() => {
    holder.current!.prepend(video);
    void video.play().catch(() => {});
    const resized = () => redraw((n) => n + 1);
    video.addEventListener('resize', resized);
    return () => video.removeEventListener('resize', resized);
  }, []);
  useLayoutEffect(() => {
    const m = margins();
    const pct = (n: number) => `${(n / zone.size) * 100}%`;
    Object.assign(video.style, { width: pct(1 + 2 * m.x), height: pct(1 + 2 * m.y), left: pct(-m.x - zone.x), top: pct(-m.y - zone.y) });
  });

  const inv = calibration && invert(calibration.h);
  const at = (r: number, deg: number) => apply(inv!, polar(r, deg)).map((n) => (n * 1000).toFixed(2)).join(',');
  const ring = (r: number) => Array.from({ length: 73 }, (_, i) => at(r, i * 5)).join(' ');
  const handles = calibration && onHandles ? handlePoints(calibration) : [];
  const k = zone.size; // épaisseurs et textes gardent la même taille à l'écran quel que soit le zoom

  const place = (e: PointerEvent): P => {
    const box = holder.current!.getBoundingClientRect();
    return [(e.clientX - box.left) / box.width, (e.clientY - box.top) / box.height];
  };
  const down = (e: PointerEvent) => {
    if (!onZone) return;
    holder.current!.setPointerCapture(e.pointerId);
    fingers.current.set(e.pointerId, place(e));
    if (fingers.current.size > 1) setDrag(null); // deux doigts : on zoome, on ne déplace pas un repère
  };
  const up = (e: PointerEvent) => { fingers.current.delete(e.pointerId); setDrag(null); };
  const move = (e: PointerEvent) => {
    const before = fingers.current.get(e.pointerId);
    if (!before || !onZone) return;
    const now = place(e);
    const other = [...fingers.current].find(([id]) => id !== e.pointerId)?.[1];
    fingers.current.set(e.pointerId, now);
    if (other) {
      const gap = (p: P) => Math.max(0.02, Math.hypot(p[0] - other[0], p[1] - other[1]));
      const mid = (p: P): P => [(p[0] + other[0]) / 2, (p[1] + other[1]) / 2];
      const [u, v] = mid(before);
      const z = zoomAt(zone, zone.size * (gap(before) / gap(now)), u, v);
      const [u2, v2] = mid(now);
      onZone(clampZone({ ...z, x: z.x - (u2 - u) * z.size, y: z.y - (v2 - v) * z.size }));
      return;
    }
    const dx = (now[0] - before[0]) * zone.size;
    const dy = (now[1] - before[1]) * zone.size;
    if (drag === null) { onZone(clampZone({ ...zone, x: zone.x - dx, y: zone.y - dy })); return; }
    const p: P = [handles[drag]![0] + dx, handles[drag]![1] + dy];
    onHandles!(handles.map((h, i) => (i === drag ? p : h)));
  };
  // Loupe : le doigt cache le repère, on montre donc la zone agrandie dans un coin.
  useLayoutEffect(() => {
    const p = drag !== null && handles[drag];
    const ctx = loupe.current?.getContext('2d');
    if (!p || !ctx) return;
    const s = squareSide();
    const m = margins();
    const w = s * 0.12 * k;
    ctx.fillRect(0, 0, 240, 240);
    ctx.drawImage(video, (m.x + p[0]) * s - w / 2, (m.y + p[1]) * s - w / 2, w, w, 0, 0, 240, 240);
  });
  const screen = (p: P) => [(p[0] - zone.x) / k, (p[1] - zone.y) / k];

  return (
    <div class="camera" ref={holder} style={{ touchAction: onZone ? 'none' : 'auto' }}
      onPointerDown={down} onPointerMove={move} onPointerUp={up} onPointerCancel={up}>
      <svg viewBox={[zone.x, zone.y, k, k].map((n) => n * 1000).join(' ')} style={{ '--k': k }}>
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
          return <g key={i} class={`tip ${t.sure ? '' : 'unsure'}`}><circle cx={x * 1000} cy={y * 1000} r={16 * k} /><text x={x * 1000} y={y * 1000 - 40 * k}>{label(t.dart)}</text></g>;
        })}
        {handles.map(([x, y], i) => (
          <g key={HANDLES[i]!.name} class={`handle ${drag === i ? 'held' : ''}`}>
            <circle cx={x * 1000} cy={y * 1000} r={46 * k} aria-label={`Repère ${HANDLES[i]!.name}`} onPointerDown={() => setDrag(i)} />
            <path d={`M${x * 1000 - 20 * k} ${y * 1000}h${40 * k}M${x * 1000} ${y * 1000 - 20 * k}v${40 * k}`} />
          </g>
        ))}
      </svg>
      {drag !== null && handles[drag] && (
        <div class={`loupe ${screen(handles[drag]!)[0]! < 0.5 && screen(handles[drag]!)[1]! < 0.5 ? 'right' : ''}`}>
          <canvas ref={loupe} width="240" height="240" /><span>{HANDLES[drag]!.name}</span>
        </div>
      )}
    </div>
  );
}

export function Calibrate({ onDone, onManual, onBack }: { onDone: (c: Calibration) => void; onManual: () => void; onBack: () => void }) {
  const [calibration, setCalibration] = useState<Calibration | null>(null);
  const [message, setMessage] = useState('Ouverture de la caméra…');
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);
  const [zone, setZone] = useState<Zone>(FULL);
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
        // D'abord ce que montre l'écran, puis toute l'image : la cible peut être décentrée.
        const m = Math.max(margins().x, margins().y);
        found = await findBoard([zone, grow(FULL, 1 + 2 * m)]);
        if (!found) await new Promise((r) => setTimeout(r, 500));
      }
      if (!alive.current) return;
      if (found) {
        setCalibration(found);
        setZone(clampZone(grow(boardSquare(found), 1.05)));
        setMessage('Cible trouvée. Zoome pour vérifier que la grille suit les fils et que le 20 jaune est sur le vrai 20.');
      } else {
        setCalibration(parseCalibration(store.get(SAVED)) ?? defaultCalibration());
        setMessage('Cible non trouvée, ou téléphone encore en mouvement. Zoome dessus en la gardant entière et réessaie, ou place les 4 repères à la main.');
      }
    } catch (e) {
      if (!alive.current) return;
      setCalibration(parseCalibration(store.get(SAVED)) ?? defaultCalibration());
      setMessage('');
      setError(`L’analyse n’a pas pu démarrer : ${e instanceof Error ? e.message : e}`);
    } finally { if (alive.current) setBusy(false); }
  };
  const start = async (lens?: string) => {
    setZone(FULL);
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
  const pixels = calibration ? boardSquare(calibration).size * squareSide() : Infinity;
  const advice = !calibration || busy ? '' : flatness(calibration) < 0.52
    ? 'Le téléphone est très de côté : je n’ai rien mesuré au-delà de cet angle. Rapproche-le un peu de la face.'
    : pixels < 750 ? 'La cible est petite à l’image : rapproche le téléphone pour mieux voir les pointes.' : '';
  const turn = (k: number) => setCalibration((c) => c && { ...c, h: rotate(c.h, k) });
  const done = () => {
    store.set(SAVED, JSON.stringify(calibration));
    onDone(calibration!);
  };

  return (
    <main class="calibrate">
      <header class="top">
        <button class="round" aria-label="Retour" onClick={onBack}><Icon name="back" /></button>
        <h1>Calibrage</h1>
      </header>
      <p>Retire toutes les fléchettes. Le téléphone peut être sur le côté, bien fixe, avec la cible entière à l’image.</p>
      <CameraView calibration={calibration} zone={zone} onZone={setZone} onHandles={(p) => {
        const c = fromHandles(p, calibration!.radii);
        if (c && c.h.every(Number.isFinite)) setCalibration(c);
      }} />
      <div class="zoom">
        <button aria-label="Dézoomer" onClick={() => setZone((z) => zoomAt(z, z.size * 1.4))}>−</button>
        <input type="range" aria-label="Zoom" min="0" max="3" step="0.02" value={-Math.log2(zone.size)}
          onInput={(e) => { const v = +e.currentTarget.value; setZone((z) => zoomAt(z, 2 ** -v)); }} />
        <button aria-label="Zoomer" onClick={() => setZone((z) => zoomAt(z, z.size / 1.4))}>+</button>
      </div>
      <p class="live">Zoom ×{(1 / zone.size).toFixed(1).replace('.', ',')} · deux doigts pour zoomer, un doigt pour déplacer</p>
      {advice && <p class="warn">{advice}</p>}
      {message && <p class="message" role="status">{message}</p>}
      {error && <p class="warn" role="alert">{error}</p>}
      <div class="choice">
        <button disabled={busy || !calibration} onClick={() => turn(-1)}>⟲ Tourner le 20</button>
        <button disabled={busy || !calibration} onClick={() => turn(1)}>Tourner le 20 ⟳</button>
        <button disabled={busy && !error} onClick={() => (cameraOpen() ? search() : start())}>Réessayer</button>
        {lenses.length > 1 && <button disabled={busy} onClick={changeLens}>Changer d’objectif</button>}
      </div>
      <button class="primary big stick" disabled={busy || !calibration || !cameraOpen()} onClick={done}>La grille est alignée, jouer</button>
      <button class="link" onClick={onManual}>Compter à la main</button>
    </main>
  );
}
