import { render } from 'preact';
import { useEffect, useMemo, useState } from 'preact/hooks';
import { type Dart, MISS, label, points } from './board';
import { checkout } from './checkout';
import { Dartboard } from './Dartboard';
import { keepAwake, speak, store } from './device';
import { type Config, type Game, addDart, correctDart, newGame, nextPlayer, parseGame, undo, view } from './game';
import './style.css';

const SAVE = 'flechettes.partie';
const SETUP = 'flechettes.reglages';
const VOICE = 'flechettes.voix';

function savedSetup(): Config {
  // Mêmes règles de validation qu'une partie : on emballe les réglages dans une partie vide.
  const raw = store.get(SETUP);
  return parseGame(`{"config":${raw ?? 'null'},"turns":[[]]}`)?.config ?? { start: 501, doubleOut: true, players: ['', ''] };
}

function App() {
  const [game, setGame] = useState<Game | null>(() => parseGame(store.get(SAVE)));
  const [voice, setVoice] = useState(() => store.get(VOICE) !== 'non');
  const [saveFailed, setSaveFailed] = useState(false);
  const say = (text: string) => { if (voice) speak(text); };

  const update = (g: Game | null) => {
    setGame(g);
    if (g) setSaveFailed(!store.set(SAVE, JSON.stringify(g)));
    else store.remove(SAVE);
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
    say(`${g.config.players[0]}, à toi de jouer`);
  };

  if (!game) return <Setup initial={savedSetup()} voice={voice} toggleVoice={toggleVoice} onStart={start} />;
  return <Play {...{ game, update, say, voice, toggleVoice, saveFailed }} />;
}

function Setup({ initial, voice, toggleVoice, onStart }:
  { initial: Config; voice: boolean; toggleVoice: () => void; onStart: (c: Config) => void }) {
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
      <h2>Annonces</h2>
      <button aria-pressed={voice} onClick={toggleVoice}>Voix : {voice ? 'activée' : 'coupée'}</button>
      <button class="primary big" onClick={() => onStart(c)}>Commencer</button>
    </main>
  );
}

function Play({ game, update, say, voice, toggleVoice, saveFailed }: {
  game: Game; update: (g: Game | null) => void; say: (t: string) => void;
  voice: boolean; toggleVoice: () => void; saveFailed: boolean;
}) {
  const v = view(game);
  const [editing, setEditing] = useState<number | null>(null);
  const [awake, setAwake] = useState(true);
  useEffect(() => keepAwake(setAwake), []);

  const { turn, darts } = v;
  const over = turn.outcome !== 'open';
  const hint = useMemo(
    () => (over ? null : checkout(turn.after, 3 - darts.length, game.config.doubleOut)),
    [over, turn.after, darts.length, game.config.doubleOut],
  );

  const announce = (g: Game) => {
    const n = view(g);
    if (n.turn.outcome === 'bust') say('Bust');
    else if (n.turn.outcome === 'win') say(`Partie gagnée ! Bravo ${n.players[n.current]!.name}`);
    else if (n.turn.outcome === 'full') say(`${n.turn.scored}. Reste ${n.turn.after}`);
  };
  const pick = (d: Dart) => {
    if (editing === null && over) return;
    const g = editing === null ? addDart(game, d) : correctDart(game, editing, d);
    setEditing(null);
    update(g);
    announce(g);
  };
  const next = () => {
    const g = nextPlayer(game);
    setEditing(null);
    update(g);
    const n = view(g);
    say(`${n.players[n.current]!.name}, ${n.turn.before}`);
  };
  const back = () => { setEditing(null); update(undo(game)); };
  const quit = () => { if (confirm('Abandonner cette partie ? Elle sera effacée.')) update(null); };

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
        <button class="primary big" onClick={() => update(newGame(game.config))}>Rejouer</button>
        <button onClick={() => update(null)}>Changer les joueurs</button>
        <button onClick={back}>Annuler la dernière fléchette</button>
      </main>
    );
  }

  const status = editing !== null ? `Touche le bon secteur pour la fléchette ${editing + 1}`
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
        <p class={`status ${turn.outcome} ${editing !== null ? 'editing' : ''}`} role="status">{status}</p>
        {v.players.length > 1 && (
          <ol class="players">{v.players.map((p, i) => (
            <li key={i} class={i === v.current ? 'current' : ''}><span>{p.name}</span><b>{p.left}</b></li>))}
          </ol>
        )}
        {!awake && <p class="warn">L’écran peut se mettre en veille : règle le verrouillage automatique sur « Jamais ».</p>}
        {saveFailed && <p class="warn">Sauvegarde impossible : ne ferme pas l’app pendant la partie.</p>}
      </section>
      <section class="entry">
        <Dartboard onPick={pick} />
        <div class="actions">
          <button onClick={back} disabled={game.turns.length === 1 && !darts.length}>Annuler</button>
          <button onClick={() => pick(MISS)} disabled={over && editing === null}>Manqué</button>
          <button class="primary" onClick={next}>{v.players.length > 1 ? 'Joueur suivant' : 'Tour suivant'}</button>
        </div>
      </section>
    </main>
  );
}

render(<App />, document.getElementById('app')!);
