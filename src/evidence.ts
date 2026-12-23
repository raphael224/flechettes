import { evidence } from './vision/watcher';

/** Partage les dernières images analysées, seulement si la personne le demande. Renvoie le message à afficher. */
export async function sendEvidence(): Promise<string> {
  if (!evidence.length) return 'Aucune analyse à envoyer : lance d’abord une fléchette.';
  const last = evidence.slice(-4);
  const side = last[0]!.after.side;
  const c = document.createElement('canvas');
  c.width = side * 2;
  c.height = (side + 28) * last.length;
  const ctx = c.getContext('2d')!;
  ctx.fillStyle = '#fff';
  ctx.font = '20px sans-serif';
  last.forEach((e, i) => {
    const y = i * (side + 28);
    ctx.putImageData(new ImageData(new Uint8ClampedArray(e.before.data), side, side), 0, y + 28);
    ctx.putImageData(new ImageData(new Uint8ClampedArray(e.after.data), side, side), side, y + 28);
    ctx.fillText(`avant | après : ${e.note}`, 8, y + 21);
  });
  const blob = await new Promise<Blob | null>((ok) => { c.toBlob(ok, 'image/jpeg', 0.95); });
  if (!blob) return 'Image impossible à créer.';
  const file = new File([blob], 'flechettes-analyse.jpg', { type: 'image/jpeg' });
  try {
    if (navigator.canShare?.({ files: [file] })) { await navigator.share({ files: [file] }); return 'Merci ! Image partagée.'; }
    const a = document.createElement('a');
    a.href = URL.createObjectURL(file);
    a.download = file.name;
    a.click();
    return 'Image enregistrée.';
  } catch (e) {
    return e instanceof Error && e.name === 'AbortError' ? 'Envoi annulé.' : 'Le partage n’a pas marché. Fais une capture d’écran.';
  }
}
