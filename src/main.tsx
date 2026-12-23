import { render } from 'preact';
import { useEffect, useMemo, useRef, useState } from 'preact/hooks';
import { type Dart, MISS, dartAt, label, points, spoken } from './board';
import { checkout } from './checkout';
import { Calibrate, CameraView } from './Camera';
import { Dartboard } from './Dartboard';
import { keepAwake, speak, store } from './device';
import { type Config, type Game, addDart, correctDart, newGame, nextPlayer, parseGame, undo, view } from './game';
import { type Calibration, boardSquare } from './vision/calibration';
import { closeCamera } from './vision/camera';
import { type Detection } from './vision/tracker';
import { type WatchEvent, type Watcher, watch } from './vision/watcher';
import './style.css';

const SAVE = 'flechettes.partie';
const SETUP = 'flechettes.reglages';
const VOICE = 'flechettes.voix';
const MODE = 'flechettes.mode';

function savedSetup(): Config {
  // Mêmes règles de validation qu'une partie : on emballe les réglages dans une partie vide.
  const raw = store.get(SETUP);
  return parseGame(`{"config":${raw ?? 'null'},"turns":[[]]}`)?.config ?? { start: 501, doubleOut: true, players: ['', ''] };
}

function App() {
  const [game, setGame] = useState<Game | null>(() => parseGame(store.get(SAVE)));
  const [voice, setVoice] = useState(() => store.get(VOICE) !== 'non');
  const [saveFailed, setSaveFailed] = useState(false);
  const [auto, setAuto] = useState(() => store.get(MODE) !== 'manuel');
  const [calibration, setCalibration] = useState<Calibration | null>(null);
  const chooseMode = (camera: boolean) => {
    store.set(MODE, camera ? 'camera' : 'manuel');
    setAuto(camera);
    setCalibration(null);
    if (!camera) closeCamera();
  };
  const say = (text: string) => { if (voice) speak(text); };

  const update = (g: Game | null) => {
    setGame(g);
    if (g) setSaveFailed(!store.set(SAVE, JSON.stringify(g)));
    else { store.remove(SAVE); setCalibration(null); closeCamera(); }
  };
  const toggleVoice = () => {
    if (voice) window.speechSynthesis?.cancel(); else speak('Voix activée');
    store.set(VOICE, voice ? 'non' : 'oui');
    setVoice(!voice);
  };
  const start = (config: Config) => {
    const g = newGame(config);
    store.set(SETUP, JSON.stringify(config));
    update(g);
    say(auto ? 'Retire les fléchettes, je cherche la cible' : `${g.config.players[0]}, à toi de jouer`);
  };

  if (!game) return <Setup auto={auto} setAuto={chooseMode} initial={savedSetup()} voice={voice} toggleVoice={toggleVoice} onStart={start} />;
  if (auto && !calibration) {
    return <Calibrate onManual={() => chooseMode(false)} onDone={(c) => {
      const v = view(game);
      setCalibration(c);
      say(`${v.players[v.current]!.name}, à toi de jouer`);
    }} />;
  }
  return <Play {...{ game, update, say, voice, toggleVoice, saveFailed, calibration }}
    setAuto={chooseMode} recalibrate={() => setCalibration(null)} />;
}

function Setup({ initial, auto, setAuto, voice, toggleVoice, onStart }:
  { initial: Config; auto: boolean; setAuto: (a: boolean) => void; voice: boolean; toggleVoice: () => void; onStart: (c: Config) => void }) {
  const [c, setC] = useState(initial);
  const players = (p: string[]) => setC({ ...c, players: p });
  return (
    <main class="setup">
      <h1>Fléchettes</h1>
      <h2>Partie</h2>
      <div class="choice">
        {([301, 501] as const).map((n) => <button key={n} aria-pressed={c.start === n} onClick={() => setC({ ...c, start: n })}>{n}</button>)}
      </div>
      <h2>Fin de partie</h2>
      <div class="choice">
        <button aria-pressed={c.doubleOut} onClick={() => setC({ ...c, doubleOut: true })}>Sur un double</button>
        <button aria-pressed={!c.doubleOut} onClick={() => setC({ ...c, doubleOut: false })}>Fin simple</button>
      </div>
      <h2>Joueurs</h2>
      {c.players.map((p, i) => (
        <div class="player" key={i}>
          <input value={p} maxLength={14} placeholder={`Joueur ${i + 1}`} aria-label={`Nom du joueur ${i + 1}`} autocomplete="off"
            onInput={(e) => players(c.players.map((x, j) => (j === i ? e.currentTarget.value : x)))} />
          {c.players.length > 1 && <button aria-label={`Retirer le joueur ${i + 1}`} onClick={() => players(c.players.filter((_, j) => j !== i))}>✕</button>}
        </div>
      ))}
      {c.players.length < 8 && <button onClick={() => players([...c.players, ''])}>+ Ajouter un joueur</button>}
      <h2>Comptage</h2>
      <div class="choice">
        <button aria-pressed={auto} onClick={() => setAuto(true)}>📷 Caméra</button>
        <button aria-pressed={!auto} onClick={() => setAuto(false)}>À la main</button>
      </div>
      <h2>Annonces</h2>
      <button aria-pressed={voice} onClick={toggleVoice}>Voix : {voice ? 'activée' : 'coupée'}</button>
      <button class="primary big" onClick={() => onStart(c)}>Commencer</button>
    </main>
  );
}

/** Autres scores plausibles juste à côté de la pointe, pour corriger en un geste. */
function neighbours(d: Detection, c: Calibration): Dart[] {
  const found = new Map<string, Dart>();
  for (const r of [2, 4, 7]) {
    for (let a = 0; a < 360; a += 45) {
      const n = dartAt(d.x + r * Math.cos((a * Math.PI) / 180), d.y + r * Math.sin((a * Math.PI) / 180), c.radii);
      if (label(n) !== label(d.dart)) found.set(label(n), n);
    }
  }
  return [...found.values()].slice(0, 2);
}

function Play({ game, update, say, voice, toggleVoice, saveFailed, calibration, setAuto, recalibrate }: {
  game: Game; update: (g: Game | null) => void; say: (t: string) => void;
  voice: boolean; toggleVoice: () => void; saveFailed: boolean;
  calibration: Calibration | null; setAuto: (a: boolean) => void; recalibrate: () => void;
}) {
  const v = view(game);
  const [editing, setEditing] = useState<number | null>(null);
  const [adding, setAdding] = useState(false);
  const [awake, setAwake] = useState(true);
  const [queue, setQueue] = useState<Detection[]>([]); // la première attend une confirmation
  const [leaving, setLeaving] = useState(false); // fléchettes retirées avant la confirmation
  const [notice, setNotice] = useState('');
  const [status, setStatus] = useState('Prêt');
  const [seen, setSeen] = useState<Detection[]>([]);
  const [moved, setMoved] = useState(false);
  const watcher = useRef<Watcher | null>(null);
  useEffect(() => keepAwake(setAwake), []);

  const { turn, darts } = v;
  const over = turn.outcome !== 'open';
  const hint = useMemo(
    () => (over ? null : checkout(turn.after, 3 - darts.length, game.config.doubleOut)),
    [over, turn.after, darts.length, game.config.doubleOut],
  );

  const announce = (g: Game, first = '') => {
    const n = view(g);
    const end = n.turn.outcome === 'bust' ? 'Bust'
      : n.turn.outcome === 'win' ? `Partie gagnée ! Bravo ${n.players[n.current]!.name}`
      : n.turn.outcome === 'full' ? `${n.turn.scored}. Reste ${n.turn.after}` : '';
    if (first || end) say([first, end].filter(Boolean).join('. '));
  };
  const advance = (g: Game, note = '') => {
    if (view(g).winner !== null) { update(g); return; }
    const after = nextPlayer(g);
    const n = view(after);
    setEditing(null);
    setAdding(false);
    setQueue([]);
    setLeaving(false);
    setSeen([]);
    setNotice(note);
    update(after);
    say(`${n.players[n.current]!.name}, ${n.turn.before}`);
  };
  /** Compte les fléchettes sûres en tête de file et s'arrête à la première qui demande confirmation. */
  const settle = (g: Game, list: Detection[], leave: boolean, first = '') => {
    let next = g;
    let words = first;
    let rest = list;
    while (rest[0]?.sure) {
      if (view(next).turn.outcome === 'open') {
        next = addDart(next, rest[0].dart);
        words = [words, spoken(rest[0].dart)].filter(Boolean).join('. ');
      }
      rest = rest.slice(1);
    }
    if (view(next).turn.outcome !== 'open') rest = [];
    setQueue(rest);
    setLeaving(leave && rest.length > 0);
    if (leave && !rest.length) {
      const count = view(next).darts.length;
      advance(next, view(next).turn.outcome === 'open' ? `Tour précédent : ${count} fléchette${count > 1 ? 's' : ''} comptée${count > 1 ? 's' : ''}. Une erreur ? Touche Annuler.` : '');
      return;
    }
    if (next !== game) { update(next); announce(next, words); }
    if (rest[0]) say(`${spoken(rest[0].dart)}, à confirmer`);
  };

  const handle = (e: WatchEvent) => {
    if (e.type === 'status') { setStatus(e.text); return; }
    if (e.type === 'error') { setNotice(`Analyse impossible : ${e.text}`); return; }
    if (e.type === 'moved') { setMoved(true); say('La cible ou le téléphone a bougé'); return; }
    if (e.type === 'missed') {
      if (over) return;
      setNotice('Quelque chose a changé, mais je ne vois pas de pointe. Si c’est une fléchette, touche Ajouter.');
      say('Fléchette non reconnue');
      return;
    }
    if (e.type === 'fallen') { setNotice('Une fléchette semble tombée ou retirée. Si elle est tombée, corrige-la en « Manqué ».'); return; }
    if (e.type === 'takeout') {
      if (darts.length || queue.length || e.seen) settle(game, queue, true);
      return;
    }
    if (over) return;
    setNotice('');
    setSeen((s) => [...s, e.detection]);
    if (queue.length) setQueue([...queue, e.detection]); else settle(game, [e.detection], false);
  };
  const handler = useRef(handle);
  handler.current = handle;
  const won = v.winner !== null;
  useEffect(() => {
    if (!calibration || won) return;
    const w = watch(calibration, (e) => handler.current(e));
    watcher.current = w;
    return () => { w.stop(); watcher.current = null; };
  }, [calibration, won]);

  const pick = (d: Dart) => {
    if (editing === null && queue.length) { confirmFirst(d); return; }
    if (editing === null && over) return;
    const g = editing === null ? addDart(game, d) : correctDart(game, editing, d);
    setEditing(null);
    setAdding(false);
    setNotice('');
    update(g);
    announce(g);
  };
  const confirmFirst = (d: Dart | null) => {
    setAdding(false);
    settle(d ? addDart(game, d) : game, queue.slice(1), leaving);
  };
  const next = () => { watcher.current?.newTurn(); advance(game); };
  const back = () => { setEditing(null); setQueue([]); setNotice(''); update(undo(game)); };
  const quit = () => { if (confirm('Abandonner cette partie ? Elle sera effacée.')) update(null); };
  const manual = !calibration || editing !== null || adding;

  if (v.winner !== null) {
    return (
      <main class="end">
        <h1>🏆 {v.players[v.winner]!.name}</h1>
        <table>
          <thead><tr><th>Joueur</th><th>Reste</th><th>Moy. / tour</th><th>Meilleur</th><th>180</th></tr></thead>
          <tbody>{v.players.map((p, i) => (
            <tr key={i} class={i === v.winner ? 'winner' : ''}>
              <td>{p.name}</td><td>{p.left}</td><td>{p.average.toFixed(1).replace('.', ',')}</td><td>{p.best}</td><td>{p.count180}</td>
            </tr>))}
          </tbody>
        </table>
        <button class="primary big" onClick={() => { setSeen([]); setNotice(''); recalibrate(); update(newGame(game.config)); }}>Rejouer</button>
        <button onClick={() => update(null)}>Changer les joueurs</button>
        <button onClick={back}>Annuler la dernière fléchette</button>
      </main>
    );
  }

  const headline = editing !== null ? `Touche le bon secteur pour la fléchette ${editing + 1}`
    : turn.outcome === 'bust' ? 'BUST : le tour est annulé'
    : turn.outcome === 'full' ? `Tour : ${turn.scored} points`
    : hint ? `Fin : ${hint.map(label).join('  ')}` : `Tour : ${turn.scored}`;

  return (
    <main class={`play ${v.players.length > 4 ? "many" : ""}`}>
      <section class="info">
        <header>
          <button aria-label="Abandonner la partie" onClick={quit}>✕</button>
          <strong>{v.players[v.current]!.name}</strong>
          <button aria-label={voice ? 'Couper la voix' : 'Activer la voix'} onClick={toggleVoice}>{voice ? '🔊' : '🔇'}</button>
        </header>
        <div class={`score ${turn.outcome}`}>{turn.after}</div>
        <div class="darts">
          {[0, 1, 2].map((i) => {
            const d = darts[i];
            return (
              <button key={i} disabled={!d} aria-pressed={editing === i} class={d && i >= turn.used ? 'ignored' : ''}
                aria-label={d ? `Corriger la fléchette ${i + 1} : ${label(d)}` : `Fléchette ${i + 1} non lancée`}
                onClick={() => setEditing(editing === i ? null : i)}>
                {d ? <>{label(d)}<small>{points(d)}</small></> : '–'}
              </button>
            );
          })}
        </div>
        <p class={`status ${turn.outcome} ${editing !== null ? 'editing' : ''}`} role="status">{headline}</p>
        {v.players.length > 1 && (
          <ol class="players">{v.players.map((p, i) => (
            <li key={i} class={i === v.current ? 'current' : ''}><span>{p.name}</span><b>{p.left}</b></li>))}
          </ol>
        )}
        {!awake && <p class="warn">L’écran peut se mettre en veille : règle le verrouillage automatique sur « Jamais ».</p>}
        {saveFailed && <p class="warn">Sauvegarde impossible : ne ferme pas l’app pendant la partie.</p>}
      </section>
      <section class="entry">
        {moved && calibration ? (
          <div class="ask">
            <strong>La cible ou le téléphone a bougé</strong>
            <p>Le comptage est en pause pour ne pas donner de faux scores.</p>
            <button class="primary big" onClick={() => { setMoved(false); recalibrate(); }}>Recalibrer</button>
          </div>
        ) : queue[0] && calibration && !manual ? (
          <div class="ask">
            <strong>{label(queue[0].dart)} ?</strong>
            <p>Je ne suis pas sûr : {queue[0].reason}.</p>
            <div class="answers">
              <button class="primary big" onClick={() => confirmFirst(queue[0]!.dart)}>Oui, {label(queue[0].dart)}</button>
              {neighbours(queue[0], calibration).map((d) => <button class="big" key={label(d)} onClick={() => confirmFirst(d)}>{label(d)}</button>)}
              <button onClick={() => setAdding(true)}>Autre score</button>
              <button onClick={() => confirmFirst(null)}>Pas de fléchette</button>
            </div>
          </div>
        ) : manual ? <Dartboard onPick={pick} /> : (
          <>
            <CameraView calibration={calibration} zone={boardSquare(calibration)} tips={seen} />
            <p class="live">{notice || status}</p>
          </>
        )}
        {!(calibration && (moved || (queue[0] && !manual))) && <div class={`actions ${calibration ? 'four' : ''}`}>
          <button onClick={back} disabled={game.turns.length === 1 && !darts.length}>Annuler</button>
          {calibration && (manual
            ? <button onClick={() => { setAdding(false); setEditing(null); }}>📷 Retour</button>
            : <button onClick={() => setAdding(true)} disabled={over}>Ajouter</button>)}
          <button onClick={() => pick(MISS)} disabled={over && editing === null}>Manqué</button>
          <button class="primary" onClick={next}>{v.players.length > 1 ? 'Joueur suivant' : 'Tour suivant'}</button>
        </div>}
        {calibration && (moved || queue[0]) ? null : !manual ? <button class="link" onClick={recalibrate}>Recalibrer la caméra</button>
          : !calibration && <button class="link" onClick={() => setAuto(true)}>📷 Compter avec la caméra</button>}
      </section>
    </main>
  );
}

render(<App />, document.getElementById('app')!);
