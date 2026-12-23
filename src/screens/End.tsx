import { type Game, view } from '../game';
import { targetName, title } from '../modes';
import { decimal } from '../prefs';
import { Avatar, Icon } from '../ui';

export function End({ game, onAgain, onHome, onUndo }: { game: Game; onAgain: () => void; onHome: () => void; onUndo: () => void }) {
  const v = view(game);
  const { mode } = game.config;
  const names = v.winners.map((i) => v.players[i]!.name);
  type P = (typeof v.players)[number];
  const columns: [string, (p: P) => string | number][] = mode === 'x01'
    ? [['Reste', (p) => p.left], ['Moyenne', (p) => decimal(p.average)], ['Meilleur', (p) => p.best], ['180', (p) => p.count180]]
    : mode === 'cricket' ? [['Points', (p) => p.left], ['Marques', (p) => p.hits], ['Marques / tour', (p) => decimal(p.turns ? p.hits / p.turns : 0)]]
    : mode === 'clock' || mode === 'doubles'
      ? [['Cible', (p) => (v.winners.includes(v.players.indexOf(p)) ? 'Fini' : targetName(p.left))], ['Fléchettes', (p) => p.darts], ['Réussite', (p) => `${Math.round(p.darts ? (100 * p.hits) / p.darts : 0)} %`]]
    : [['Points', (p) => p.left], ['Moyenne', (p) => decimal(p.average)], ['Meilleur', (p) => p.best]];
  return (
    <main class="end">
      <div class="podium">
        <Icon name="trophy" />
        <p>{names.length > 1 ? 'Égalité' : v.players.length > 1 ? 'Victoire' : 'Terminé'}</p>
        <h1>{names.join(' et ')}</h1>
        <span class="dim">{title(game.config)}</span>
      </div>
      <div class="card">
        <table>
          <thead><tr><th>Joueur</th>{columns.map(([h]) => <th key={h}>{h}</th>)}</tr></thead>
          <tbody>{v.players.map((p, i) => (
            <tr key={i} class={v.winners.includes(i) ? 'winner' : ''}>
              <td><Avatar name={p.name} index={i} />{p.name}</td>{columns.map(([h, f]) => <td key={h}>{f(p)}</td>)}
            </tr>))}
          </tbody>
        </table>
      </div>
      <button class="primary big" onClick={onAgain}>{v.players.length > 1 ? 'Revanche' : 'Rejouer'}</button>
      <button class="big" onClick={onHome}>Retour à l’accueil</button>
      <button class="quiet" onClick={onUndo}><Icon name="undo" />Annuler la dernière fléchette</button>
    </main>
  );
}
