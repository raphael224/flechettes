import { useState } from 'preact/hooks';
import { careers, clearHistory, decimal, loadHistory } from '../prefs';
import { Avatar, Confirm, Icon } from '../ui';

const day = new Intl.DateTimeFormat('fr-FR', { day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit' });

export function Stats() {
  const [history, setHistory] = useState(loadHistory);
  const [asking, setAsking] = useState(false);
  const people = careers(history);
  if (!history.length) {
    return (
      <main class="tabbed stats">
        <h1>Statistiques</h1>
        <div class="empty"><Icon name="trophy" /><p>Termine une première partie : les moyennes, les victoires et les 180 de chacun s’afficheront ici.</p></div>
      </main>
    );
  }
  return (
    <main class="tabbed stats">
      <h1>Statistiques</h1>
      <h2>Joueurs</h2>
      {people.map((p, i) => (
        <section class="card person" key={p.name}>
          <header><Avatar name={p.name} index={i} /><strong>{p.name}</strong><span class="dim">{p.games} partie{p.games > 1 ? 's' : ''}</span></header>
          <dl>
            <div><dt>Victoires</dt><dd>{p.wins}</dd></div>
            <div><dt>Moyenne</dt><dd>{p.average ? decimal(p.average) : '–'}</dd></div>
            <div><dt>Meilleur tour</dt><dd>{p.best || '–'}</dd></div>
            <div><dt>180</dt><dd>{p.count180}</dd></div>
          </dl>
        </section>
      ))}
      <p class="dim note">Moyenne par tour, meilleur tour et 180 : parties en 301, 501 et 701. Victoires : parties à plusieurs.</p>
      <h2>Dernières parties</h2>
      <ol class="card games">
        {history.slice(0, 30).map((f) => (
          <li key={f.date}>
            <span><strong>{f.title}</strong><small>{f.players.map((p) => p.name).join(', ')}</small></span>
            <span class="won">{f.players.length > 1 ? (f.winners.length > 1 ? 'Égalité' : f.winners[0]) : 'Terminée'}<small>{day.format(f.date)}</small></span>
          </li>
        ))}
      </ol>
      <button class="quiet" onClick={() => setAsking(true)}><Icon name="trash" />Effacer les statistiques</button>
      {asking && <Confirm title="Tout effacer ?" text="Les statistiques et l’historique des parties seront perdus." action="Effacer les statistiques"
        onClose={() => setAsking(false)} onYes={() => { clearHistory(); setHistory([]); }} />}
    </main>
  );
}
