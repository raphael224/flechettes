import { useEffect, useMemo, useRef, useState } from 'preact/hooks';
import { type Dart, MISS, label, points, spoken } from '../board';
import { checkout } from '../checkout';
import { CameraView } from '../Camera';
import { Dartboard } from '../Dartboard';
import { chime, keepAwake } from '../device';
import { sendEvidence } from '../evidence';
import { CRICKET, type Game, addDart, aims, correctDart, nextPlayer, undo, view } from '../game';
import { shortTitle, targetName } from '../modes';
import type { Prefs } from '../prefs';
import { Avatar, Confirm, Icon, Sheet, Switch } from '../ui';
import { type Calibration, boardSquare } from '../vision/calibration';
import type { Detection } from '../vision/tracker';
import { type WatchEvent, watch } from '../vision/watcher';

const plural = (n: number, word: string) => `${n} ${word}${n > 1 ? 's' : ''}`;

export function Play({ game, update, say, prefs, setPrefs, saveFailed, calibration, setCamera, recalibrate, onHome, onAbandon }: {
  game: Game; update: (g: Game) => void; say: (t: string) => void; prefs: Prefs; setPrefs: (p: Partial<Prefs>) => void; saveFailed: boolean;
  calibration: Calibration | null; setCamera: (a: boolean) => void; recalibrate: () => void; onHome: () => void; onAbandon: () => void;
}) {
  const v = view(game);
  const { mode, doubleOut, rounds } = game.config;
  const { turn, darts } = v;
  const me = v.players[v.current]!;
  const sequence = mode === 'clock' || mode === 'doubles';
  const [editing, setEditing] = useState<number | null>(null);
  const [adding, setAdding] = useState(false);
  const [menu, setMenu] = useState<'open' | 'abandon' | null>(null);
  const [awake, setAwake] = useState(true);
  const [doubts, setDoubts] = useState<Record<number, Detection>>({}); // fléchettes comptées au plus probable
  const [notice, setNotice] = useState('');
  const [status, setStatus] = useState('Préparation… ne lance pas encore');
  const [seen, setSeen] = useState<Record<number, Detection>>({}); // pointes repérées, par numéro de fléchette
  const [grid, setGrid] = useState(calibration); // suit le téléphone s'il bouge
  useEffect(() => keepAwake(setAwake), []);

  const over = turn.outcome !== 'open' || v.over;
  const hint = useMemo(
    () => (over || mode !== 'x01' ? null : checkout(turn.after, 3 - darts.length, doubleOut)),
    [over, mode, turn.after, darts.length, doubleOut],
  );

  /** Annonce la fléchette, puis le total si le tour est fini. */
  const announce = (g: Game, first = '') => {
    const n = view(g);
    const t = n.turn;
    const name = n.players[n.current]!.name;
    const end = t.outcome === 'bust' ? 'Bust'
      : t.outcome === 'win' ? `Partie gagnée ! Bravo ${name}`
      : t.outcome !== 'full' ? ''
      : mode === 'x01' ? `${t.scored}. Reste ${t.after}`
      : mode === 'cricket' ? (t.hits ? plural(t.hits, 'marque') : 'Rien')
      : sequence ? `Prochaine cible, ${targetName(t.after)}` : `${plural(t.scored, 'point')}`;
    if (prefs.sound) {
      if (t.outcome === 'win') chime(523, 659, 784, 1047);
      else if (t.outcome === 'bust') chime(220, 165);
      else if (first) chime(880);
    }
    const text = [prefs.eachDart ? first : '', end].filter(Boolean).join('. ');
    if (text) say(text);
  };
  const advance = (g: Game, note = '') => {
    if (view(g).over) return;
    const after = nextPlayer(g);
    const n = view(after);
    setEditing(null);
    setAdding(false);
    setDoubts({});
    setSeen({});
    setNotice(note);
    update(after);
    if (n.over) {
      if (prefs.sound) chime(523, 659, 784, 1047);
      const names = n.winners.map((i) => n.players[i]!.name);
      say(names.length > 1 ? `Égalité entre ${names.join(' et ')}` : `Partie terminée ! Bravo ${names[0]}`);
      return;
    }
    const p = n.players[n.current]!.name;
    say(mode === 'x01' ? `${p}, ${n.turn.before}` : sequence ? `${p}, vise ${targetName(n.turn.before)}` : mode === 'shanghai' ? `${p}, vise le ${n.round}` : p);
  };
  const handle = (e: WatchEvent) => {
    if (e.type === 'status') { setStatus(e.text); return; }
    if (e.type === 'error') { setNotice(`Analyse impossible : ${e.text}`); return; }
    if (e.type === 'calibration') { setGrid(e.calibration); return; }
    if (e.type === 'takeout') {
      const n = darts.length;
      const guessed = Object.values(doubts).map((d) => label(d.dart)).join(', ');
      if (n) {
        advance(game, over && !guessed ? '' : `Tour précédent : ${plural(n, 'fléchette')} comptée${n > 1 ? 's' : ''}${guessed ? ` (pas sûr : ${guessed})` : ''}. Une erreur ? Touche Annuler.`);
      }
      return;
    }
    if (over) return;
    const d = e.detection;
    const g = addDart(game, d.dart);
    setNotice('');
    setSeen({ ...seen, [darts.length]: d });
    if (!d.sure) setDoubts({ ...doubts, [darts.length]: d });
    update(g);
    announce(g, `${spoken(d.dart)}${d.sure ? '' : ', je crois'}`);
  };
  const handler = useRef(handle);
  handler.current = handle;
  useEffect(() => {
    if (!calibration) return;
    setGrid(calibration);
    const w = watch(calibration, (e) => handler.current(e));
    return () => w.stop();
  }, [calibration]);

  /** Une correction lève le doute et met à jour l'étiquette sur l'image. */
  const settled = (i: number, d?: Dart) => {
    setDoubts((all) => Object.fromEntries(Object.entries(all).filter(([k]) => +k !== i)));
    if (d && seen[i]) setSeen({ ...seen, [i]: { ...seen[i], dart: d, sure: true } });
  };
  const pick = (d: Dart) => {
    if (editing === null && over) return;
    const g = editing === null ? addDart(game, d) : correctDart(game, editing, d);
    if (editing !== null) settled(editing, d);
    setEditing(null);
    setAdding(false);
    setNotice('');
    update(g);
    announce(g);
  };
  const fix = (i: number, d: Dart | null) => {
    settled(i, d ?? doubts[i]?.dart);
    if (!d) return;
    const g = correctDart(game, i, d);
    update(g);
    announce(g, spoken(d));
  };
  const doubt = Object.keys(doubts).map(Number).filter((i) => i < darts.length).pop();
  const back = () => {
    setEditing(null);
    setNotice('');
    // Une fléchette retirée emporte son doute et son repère ; revenir au tour précédent les efface tous.
    const keep = (all: Record<number, Detection>) => Object.fromEntries(Object.entries(all).filter(([k]) => +k < darts.length - 1));
    setDoubts(keep);
    setSeen(keep);
    update(undo(game));
  };
  const manual = !calibration || editing !== null || adding;

  const headline = editing !== null ? `Touche le bon secteur pour la fléchette ${editing + 1}`
    : turn.outcome === 'bust' ? 'Bust : le tour est annulé'
    : mode === 'x01' ? (hint ? `Finir : ${hint.map(label).join('  ')}` : `Tour : ${turn.scored}`)
    : mode === 'cricket' ? `${plural(turn.hits, 'marque')}${turn.scored ? `  +${turn.scored}` : ''}`
    : sequence ? `${plural(turn.hits, 'touchée')} ce tour`
    : mode === 'shanghai' ? `Vise le ${v.round}  ·  tour : ${turn.scored}` : `Tour : ${turn.scored}`;
  const shown = (left: number) => (sequence ? targetName(left) : left);

  return (
    <main class={`play ${v.players.length > 4 ? 'many' : ''} ${mode === 'cricket' ? 'is-cricket' : ''}`}>
      <section class="info">
        <header class="bar">
          <button class="round" aria-label="Menu de la partie" onClick={() => setMenu('open')}><Icon name="menu" /></button>
          <div><strong>{me.name}</strong><small>{shortTitle(game.config)} · manche {v.round}{mode === 'shanghai' || mode === 'high' ? ` sur ${rounds}` : ''}</small></div>
          <button class="round" aria-label={prefs.voice ? 'Couper la voix' : 'Activer la voix'}
            onClick={() => { if (prefs.voice) window.speechSynthesis?.cancel(); setPrefs({ voice: !prefs.voice }); }}><Icon name={prefs.voice ? 'sound' : 'mute'} /></button>
        </header>
        {mode === 'cricket' ? <CricketTable game={game} /> : (
          <div class={`score ${turn.outcome}`}>{sequence && <small>Vise</small>}{shown(turn.after)}</div>
        )}
        <div class="darts">
          {[0, 1, 2].map((i) => {
            const d = darts[i];
            return (
              <button key={i} disabled={!d} aria-pressed={editing === i} class={`${d && i >= turn.used ? 'ignored' : ''} ${doubts[i] && d ? 'unsure' : ''}`}
                aria-label={d ? `Corriger la fléchette ${i + 1} : ${label(d)}` : `Fléchette ${i + 1} non lancée`}
                onClick={() => setEditing(editing === i ? null : i)}>
                {d ? <>{label(d)}{d.mult > 1 && <small>{points(d)}</small>}</> : <i />}
              </button>
            );
          })}
        </div>
        <p class={`status ${turn.outcome} ${editing !== null ? 'editing' : ''} ${hint ? 'finish' : ''}`} role="status">{headline}</p>
        {v.players.length > 1 && mode !== 'cricket' && (
          <ol class="players">{v.players.map((p, i) => (
            <li key={i} class={i === v.current ? 'current' : ''}><span>{p.name}</span><b>{shown(p.left)}</b></li>))}
          </ol>
        )}
        {!awake && <p class="warn">L’écran peut se mettre en veille : règle le verrouillage automatique sur « Jamais ».</p>}
        {saveFailed && <p class="warn">Sauvegarde impossible : ne ferme pas l’app pendant la partie.</p>}
      </section>
      <section class="entry">
        {manual ? <Dartboard onPick={pick} aim={editing === null ? aims(game, v) : []} /> : (
          <>
            <CameraView calibration={grid} zone={boardSquare(grid ?? calibration)} tips={Object.values(seen)} />
            {doubt !== undefined ? (
              <div class="doubt">
                <span>Pas sûr :</span>
                <button onClick={() => fix(doubt, null)}>{label(doubts[doubt]!.dart)}</button>
                {doubts[doubt]!.others.map((d) => <button key={label(d)} onClick={() => fix(doubt, d)}>{label(d)}</button>)}
                <button onClick={() => setEditing(doubt)}>Autre</button>
              </div>
            ) : status.startsWith('⚠') ? <button class="danger" onClick={recalibrate}>Caméra arrêtée : la relancer</button>
              : <p class={`live ${status.startsWith('Prêt') ? 'ready' : ''}`}>{notice || status.split(' · ')[0]}</p>}
          </>
        )}
        <div class={`actions ${calibration ? 'four' : ''}`}>
          <button onClick={back} disabled={game.turns.length === 1 && !darts.length}><Icon name="undo" />Annuler</button>
          {calibration && (manual
            ? <button onClick={() => { setAdding(false); setEditing(null); }}><Icon name="camera" />Retour</button>
            : <button onClick={() => setAdding(true)} disabled={over}><Icon name="plus" />Ajouter</button>)}
          <button onClick={() => pick(MISS)} disabled={over && editing === null}><Icon name="close" />Manqué</button>
          <button class="primary" onClick={() => advance(game)}>{v.players.length > 1 ? 'Joueur suivant' : 'Tour suivant'}</button>
        </div>
      </section>

      {menu === 'open' && (
        <Sheet title="Partie en pause" onClose={() => setMenu(null)}>
          <div class="card">
            <Switch label="Voix" value={prefs.voice} onChange={(voice) => setPrefs({ voice })} />
            <Switch label="Sons" value={prefs.sound} onChange={(sound) => setPrefs({ sound })} />
          </div>
          <div class="card menu">
            {calibration ? (
              <>
                <button onClick={recalibrate}><Icon name="target" /><span>Recalibrer la caméra<small>Analyse : {status}</small></span></button>
                <button onClick={() => setCamera(false)}><Icon name="hand" />Compter à la main</button>
                <button onClick={() => { setMenu(null); void sendEvidence().then(setNotice); }}><Icon name="send" /><span>Envoyer un exemple d’erreur<small>Partage les dernières images de la cible</small></span></button>
              </>
            ) : <button onClick={() => setCamera(true)}><Icon name="camera" />Compter avec la caméra</button>}
          </div>
          <div class="card menu">
            <button onClick={onHome}><Icon name="home" /><span>Retour à l’accueil<small>La partie est gardée</small></span></button>
            <button class="bad" onClick={() => setMenu('abandon')}><Icon name="trash" />Abandonner la partie</button>
          </div>
          <button class="primary big" onClick={() => setMenu(null)}>Reprendre</button>
        </Sheet>
      )}
      {menu === 'abandon' && <Confirm title="Abandonner la partie ?" text="Elle sera effacée et ne comptera pas dans les statistiques." action="Abandonner la partie"
        onYes={onAbandon} onClose={() => setMenu(null)} />}
    </main>
  );
}

/** Une ligne par secteur : / une marque, X deux, cercle = fermé. */
function CricketTable({ game }: { game: Game }) {
  const v = view(game);
  return (
    <table class="cricket">
      <thead><tr><th aria-label="Secteur" />{v.players.map((p, i) => (
        <th key={i} class={i === v.current ? 'current' : ''}><Avatar name={p.name} index={i} /><b>{p.left}</b></th>))}</tr></thead>
      <tbody>{CRICKET.map((s, k) => (
        <tr key={s} class={v.players.every((p) => p.marks[k] === 3) ? 'closed' : ''}>
          <th>{s === 25 ? 'Bull' : s}</th>
          {v.players.map((p, i) => (
            <td key={i} class={i === v.current ? 'current' : ''} aria-label={plural(p.marks[k]!, 'marque')}>
              <svg viewBox="0 0 24 24"><path d={`${p.marks[k]! > 0 ? 'M7 17L17 7' : ''}${p.marks[k]! > 1 ? 'M7 7l10 10' : ''}`} />{p.marks[k] === 3 && <circle cx="12" cy="12" r="10" />}</svg>
            </td>))}
        </tr>))}
      </tbody>
    </table>
  );
}
