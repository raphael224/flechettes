/** Voix, veille de l'écran et sauvegarde. Aucune de ces fonctions ne doit bloquer la partie. */
export const store = {
  get(key: string): string | null { try { return localStorage.getItem(key); } catch { return null; } },
  set(key: string, value: string): boolean { try { localStorage.setItem(key, value); return true; } catch { return false; } },
  remove(key: string) { try { localStorage.removeItem(key); } catch { /* rien à effacer */ } },
};

export function speak(text: string) {
  if (!('speechSynthesis' in window)) return;
  speechSynthesis.cancel();
  const u = new SpeechSynthesisUtterance(text);
  u.lang = 'fr-FR';
  const voice = speechSynthesis.getVoices().find((v) => v.lang.replace('_', '-') === 'fr-FR');
  if (voice) u.voice = voice;
  speechSynthesis.speak(u);
}

/** Garde l'écran allumé ; à redemander quand l'app revient au premier plan. Renvoie la fonction d'arrêt. */
export function keepAwake(onStatus: (ok: boolean) => void): () => void {
  let lock: WakeLockSentinel | null = null;
  let stopped = false;
  const request = async () => {
    if (stopped || document.visibilityState !== 'visible' || (lock && !lock.released)) return;
    try {
      const l = await navigator.wakeLock.request('screen');
      if (stopped) { void l.release(); return; }
      lock = l;
      onStatus(true);
    } catch { if (!stopped) onStatus(false); }
  };
  void request();
  document.addEventListener('visibilitychange', request);
  document.addEventListener('click', request); // iOS peut exiger un geste
  return () => {
    stopped = true;
    document.removeEventListener('visibilitychange', request);
    document.removeEventListener('click', request);
    void lock?.release();
  };
}

let audio: AudioContext | null = null;
/** iOS n'autorise le son qu'après un geste : à appeler au toucher qui lance la partie. */
export function unlockSound() {
  try { audio ??= new AudioContext(); void audio.resume(); } catch { /* pas de son */ }
}
/** Petit son : une note par fréquence, à la suite. */
export function chime(...notes: number[]) {
  if (!audio || audio.state !== 'running') return;
  notes.forEach((f, i) => {
    const at = audio!.currentTime + i * 0.09;
    const osc = audio!.createOscillator();
    const gain = audio!.createGain();
    osc.type = 'triangle';
    osc.frequency.value = f;
    gain.gain.setValueAtTime(0.0001, at);
    gain.gain.exponentialRampToValueAtTime(0.25, at + 0.01);
    gain.gain.exponentialRampToValueAtTime(0.0001, at + 0.22);
    osc.connect(gain).connect(audio!.destination);
    osc.start(at);
    osc.stop(at + 0.25);
  });
}
