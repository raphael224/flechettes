import { MiniBoard } from '../Dartboard';
import { type Game, MODES, type Mode, view } from '../game';
import { MODE_INFO, shortTitle, targetName } from '../modes';
import { Icon } from '../ui';

export function Home({ saved, onResume, onMode }: { saved: Game | null; onResume: () => void; onMode: (m: Mode) => void }) {
  const v = saved && view(saved);
  const [first, ...others] = MODES;
  const aim = saved?.config.mode === 'clock' || saved?.config.mode === 'doubles';
  return (
    <main class="home tabbed">
      <h1 class="brand">Fléchettes</h1>
      {saved && v && (
        <button class="resume" onClick={onResume}>
          <span class="tag">Partie en cours</span>
          <strong>{shortTitle(saved.config)}</strong>
          <span class="dim">{v.players.map((p) => `${p.name} ${aim ? targetName(p.left) : p.left}`).join('  ·  ')}</span>
          <span class="go"><Icon name="play" /></span>
        </button>
      )}
      <button class="mode hero" onClick={() => onMode(first!)}>
        <MiniBoard lit={MODE_INFO.x01.lit} />
        <strong>501</strong>
        <span>{MODE_INFO.x01.short}<small>aussi en 301 et 701</small></span>
      </button>
      <div class="modes">
        {others.map((m) => (
          <button key={m} class="mode" onClick={() => onMode(m)}>
            <MiniBoard lit={MODE_INFO[m].lit} />
            <strong>{MODE_INFO[m].name}</strong>
            <span>{MODE_INFO[m].short}</span>
          </button>
        ))}
      </div>
    </main>
  );
}
