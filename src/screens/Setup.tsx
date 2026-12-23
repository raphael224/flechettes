import { useState } from 'preact/hooks';
import { MiniBoard } from '../Dartboard';
import { type Config, ROUNDS, STARTS } from '../game';
import { MODE_INFO } from '../modes';
import { Avatar, Icon, Segmented } from '../ui';

export function Setup({ initial, known, camera, setCamera, onBack, onStart }: {
  initial: Config; known: string[]; camera: boolean; setCamera: (c: boolean) => void; onBack: () => void; onStart: (c: Config) => void;
}) {
  const [c, setC] = useState(initial);
  const info = MODE_INFO[c.mode];
  const players = (p: string[]) => setC({ ...c, players: p });
  const names = c.players.map((p) => p.trim().toLowerCase());
  const suggestions = known.filter((n) => !names.includes(n.toLowerCase())).slice(0, 8);
  const invite = (name: string) => {
    // Prend d'abord une place restée sans nom.
    const empty = c.players.findIndex((p) => !p.trim());
    players(empty < 0 ? [...c.players, name] : c.players.map((p, i) => (i === empty ? name : p)));
  };
  return (
    <main class="setup">
      <header class="top">
        <button class="round" aria-label="Retour" onClick={onBack}><Icon name="back" /></button>
        <h1>{c.mode === 'x01' ? c.start : info.name}</h1>
      </header>
      <div class="rules"><MiniBoard lit={info.lit} /><p>{info.rules}</p></div>

      {c.mode === 'x01' && (
        <>
          <h2>Score de départ</h2>
          <Segmented label="Score de départ" value={c.start} options={STARTS.map((n) => [n, String(n)] as const)} onChange={(start) => setC({ ...c, start })} />
          <h2>Pour finir</h2>
          <Segmented label="Pour finir" value={c.doubleOut} options={[[true, 'Sur un double'], [false, 'Fin simple']]} onChange={(doubleOut) => setC({ ...c, doubleOut })} />
        </>
      )}
      {(c.mode === 'shanghai' || c.mode === 'high') && (
        <>
          <h2>Manches</h2>
          <Segmented label="Manches" value={c.rounds} options={ROUNDS[c.mode].map((n) => [n as number, String(n)] as const)} onChange={(rounds) => setC({ ...c, rounds })} />
        </>
      )}

      <h2>Joueurs</h2>
      <div class="card">
        {c.players.map((p, i) => (
          <div class="player" key={i}>
            <Avatar name={p} index={i} />
            <input value={p} maxLength={14} placeholder={`Joueur ${i + 1}`} aria-label={`Nom du joueur ${i + 1}`} autocomplete="off"
              onInput={(e) => players(c.players.map((x, j) => (j === i ? e.currentTarget.value : x)))} />
            {c.players.length > 1 && (
              <button class="round" aria-label={`Retirer le joueur ${i + 1}`} onClick={() => players(c.players.filter((_, j) => j !== i))}><Icon name="close" /></button>
            )}
          </div>
        ))}
        {c.players.length < 8 && <button class="add" onClick={() => players([...c.players, ''])}><Icon name="plus" />Ajouter un joueur</button>}
      </div>
      {suggestions.length > 0 && (c.players.length < 8 || names.includes('')) && (
        <div class="chips">{suggestions.map((n) => <button key={n} onClick={() => invite(n)}>{n}</button>)}</div>
      )}

      <h2>Comptage</h2>
      <Segmented label="Comptage" value={camera} options={[[true, 'Avec la caméra'], [false, 'À la main']]} onChange={setCamera} />
      <button class="primary big stick" onClick={() => onStart(c)}>Commencer</button>
    </main>
  );
}
