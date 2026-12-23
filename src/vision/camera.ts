import { type Image, type RawTip, type Request, type Response } from './worker';
import type { Calibration } from './calibration';

/** Caméra arrière. Un seul élément vidéo pour toute l'app : iOS supporte mal d'en recréer. */
export const video = document.createElement('video');
video.playsInline = true;
video.muted = true;
video.setAttribute('playsinline', '');

let stream: MediaStream | null = null;
let onLost: (() => void) | null = null;

export function cameraError(e: unknown): string {
  const name = e instanceof Error ? e.name : '';
  if (name === 'NotAllowedError') return 'Accès à la caméra refusé. Autorise-la dans Réglages > Apps > Safari > Caméra, puis réessaie.';
  if (name === 'NotFoundError') return 'Aucune caméra trouvée sur cet appareil.';
  if (name === 'NotReadableError') return 'La caméra est utilisée par une autre app. Ferme-la, puis réessaie.';
  return `La caméra ne démarre pas (${name || String(e)}).`;
}

export async function openCamera(deviceId?: string, lost?: () => void): Promise<void> {
  closeCamera();
  if (!navigator.mediaDevices?.getUserMedia) throw new Error('caméra indisponible dans ce navigateur');
  const size = { width: { ideal: 1920 }, height: { ideal: 1440 }, frameRate: { ideal: 30 } };
  stream = await navigator.mediaDevices.getUserMedia({
    audio: false,
    video: deviceId ? { ...size, deviceId: { exact: deviceId } } : { ...size, facingMode: { ideal: 'environment' } },
  });
  onLost = lost ?? null;
  stream.getVideoTracks()[0]?.addEventListener('ended', () => onLost?.());
  video.srcObject = stream;
  await video.play();
  for (let i = 0; !video.videoWidth && i < 50; i++) await new Promise((r) => setTimeout(r, 100));
  if (!video.videoWidth) throw new Error('la caméra n’envoie pas d’image');
}

export function closeCamera() {
  onLost = null;
  stream?.getTracks().forEach((t) => t.stop());
  stream = null;
  video.srcObject = null;
}
export const cameraOpen = () => stream?.getVideoTracks()[0]?.readyState === 'live';
export const cameraId = () => stream?.getVideoTracks()[0]?.getSettings().deviceId;

export async function backCameras(): Promise<MediaDeviceInfo[]> {
  const all = (await navigator.mediaDevices.enumerateDevices()).filter((d) => d.kind === 'videoinput');
  return all.filter((d) => !/front|avant|facetime/i.test(d.label));
}

const canvases = new Map<number, CanvasRenderingContext2D>();

/** Copie une zone du carré central de la vidéo (coordonnées 0..1), redimensionnée. Hors image : gris. */
export function grab(side: number, zone = { x: 0, y: 0, size: 1 }): Image {
  let ctx = canvases.get(side);
  if (!ctx) {
    const c = document.createElement('canvas');
    c.width = c.height = side;
    ctx = c.getContext('2d', { willReadFrequently: true })!;
    ctx.imageSmoothingQuality = 'high';
    canvases.set(side, ctx);
  }
  const s = Math.min(video.videoWidth, video.videoHeight);
  const ox = (video.videoWidth - s) / 2;
  const oy = (video.videoHeight - s) / 2;
  const k = side / (zone.size * s); // pixels de sortie par pixel vidéo
  ctx.fillStyle = 'rgb(114,114,114)';
  ctx.fillRect(0, 0, side, side);
  ctx.drawImage(video, -(ox + zone.x * s) * k, -(oy + zone.y * s) * k, video.videoWidth * k, video.videoHeight * k);
  return { data: ctx.getImageData(0, 0, side, side).data, side };
}

let worker: Worker | null = null;
let next = 0;
const waiting = new Map<number, { ok: (r: Response) => void; ko: (e: Error) => void }>();

function ask(type: Request['type'], image: Image): Promise<Response> {
  if (!worker) {
    worker = new Worker(new URL('./worker.ts', import.meta.url), { type: 'module' });
    worker.onmessage = ({ data }: MessageEvent<Response>) => {
      const w = waiting.get(data.id);
      waiting.delete(data.id);
      if (data.error) w?.ko(new Error(data.error)); else w?.ok(data);
    };
    worker.onerror = (e) => {
      for (const w of waiting.values()) w.ko(new Error(e.message || 'analyse interrompue'));
      waiting.clear();
      worker?.terminate();
      worker = null;
    };
  }
  const id = next++;
  return new Promise((ok, ko) => {
    waiting.set(id, { ok, ko });
    worker!.postMessage({ id, type, image, base: document.baseURI } satisfies Request, [image.data.buffer]);
  });
}

export async function findBoard(): Promise<{ calibration: Calibration | null; ms: number; engine: string }> {
  const r = await ask('calibrate', grab(960));
  return { calibration: r.calibration ?? null, ms: r.ms, engine: r.engine };
}
export async function findTips(zone: { x: number; y: number; size: number }): Promise<{ tips: RawTip[]; ms: number; engine: string }> {
  const r = await ask('detect', grab(1280, zone));
  return { tips: r.tips ?? [], ms: r.ms, engine: r.engine };
}
