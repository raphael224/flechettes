import { render } from 'preact';
import { useEffect, useState } from 'preact/hooks';
import { Calibrate } from './Camera';
import { speak, store, unlockSound } from './device';
import { type Config, type Game, type Mode, newConfig, newGame, parseGame, rematch, undo, view } from './game';
import { type Prefs, careers, loadHistory, loadPrefs, record, savePrefs } from './prefs';
import { End } from './screens/End';
import { Home } from './screens/Home';
import { Play } from './screens/Play';
import { Settings } from './screens/Settings';
import { Setup } from './screens/Setup';
import { Stats } from './screens/Stats';
import { Confirm, Icon } from './ui';
import type { Calibration } from './vision/calibration';
import { closeCamera } from './vision/camera';
import './style.css';

const SAVE = 'flechettes.partie';
const SETUP = 'flechettes.reglages';

/** Derniers réglages de ce mode, avec les derniers joueurs. */
function lastConfig(mode: Mode): Config {
  // Mêmes règles de validation qu'une partie : on emballe les réglages dans une partie vide.
  const last = parseGame(`{"config":${store.get(SETUP) ?? 'null'},"turns":[[]]}`)?.config;
  return last?.mode === mode ? last : newConfig(mode, last?.players);
}
const knownPlayers = () => careers(loadHistory()).map((p) => p.name).filter((n) => !/^Joueur \d$/.test(n));

const TABS = [['home', 'play', 'Jouer'], ['stats', 'stats', 'Statistiques'], ['settings', 'gear', 'Réglages']] as const;

function App() {
  const [screen, setScreen] = useState<'home' | 'stats' | 'settings' | 'game' | { setup: Mode }>('home');
  const [game, setGame] = useState<Game | null>(() => parseGame(store.get(SAVE)));
  const [prefs, setAll] = useState(loadPrefs);
  const [saveFailed, setSaveFailed] = useState(false);
  const [calibration, setCalibration] = useState<Calibration | null>(null);
  const [replacing, setReplacing] = useState<Config | null>(null);
  const setPrefs = (p: Partial<Prefs>) => setAll((old) => { const all = { ...old, ...p }; savePrefs(all); return all; });
  useEffect(() => { document.documentElement.dataset.accent = prefs.accent; }, [prefs.accent]);
  useEffect(() => { window.scrollTo(0, 0); }, [screen]);
  const say = (text: string) => { if (prefs.voice) speak(text); };

  const update = (g: Game | null) => {
    setGame(g);
    if (g) setSaveFailed(!store.set(SAVE, JSON.stringify(g)));
    else store.remove(SAVE);
  };
  const leave = () => { setCalibration(null); closeCamera(); setScreen('home'); };
  const setCamera = (camera: boolean) => {
    setPrefs({ camera });
    setCalibration(null);
    if (!camera) closeCamera();
  };
  const begin = (g: Game) => {
    unlockSound();
    setCalibration(null);
    update(g);
    setScreen('game');
    say(prefs.camera ? 'Retire les fléchettes, je cherche la cible' : `${g.config.players[0]}, à toi de jouer`);
  };
  const start = (config: Config) => { store.set(SETUP, JSON.stringify(config)); begin(newGame(config)); };

  if (screen === 'game' && game) {
    const v = view(game);
    if (v.over) {
      // La partie n'entre dans les statistiques qu'en quittant cet écran : « Annuler » ne la compte pas deux fois.
      return <End game={game} onUndo={() => { setCalibration(null); update(undo(game)); }}
        onAgain={() => { record(game); begin(rematch(game)); }}
        onHome={() => { record(game); update(null); leave(); }} />;
    }
    if (prefs.camera && !calibration) {
      return <Calibrate onBack={leave} onManual={() => setCamera(false)} onDone={(c) => {
        setCalibration(c);
        say(`${v.players[v.current]!.name}, à toi de jouer`);
      }} />;
    }
    return <Play {...{ game, update, say, prefs, setPrefs, saveFailed, setCamera }} calibration={calibration}
      recalibrate={() => setCalibration(null)} onHome={leave} onAbandon={() => { update(null); leave(); }} />;
  }
  if (typeof screen === 'object') {
    return (
      <>
        <Setup initial={lastConfig(screen.setup)} known={knownPlayers()} camera={prefs.camera} setCamera={(camera) => setPrefs({ camera })}
          onBack={() => setScreen('home')} onStart={(c) => (game?.turns[0]!.length ? setReplacing(c) : start(c))} />
        {replacing && <Confirm title="Remplacer la partie en cours ?" text="La partie commencée sera effacée." action="Commencer la nouvelle partie"
          onYes={() => start(replacing)} onClose={() => setReplacing(null)} />}
      </>
    );
  }
  return (
    <>
      {screen === 'stats' ? <Stats /> : screen === 'settings' ? <Settings prefs={prefs} set={setPrefs} />
        : <Home saved={game} onResume={() => { unlockSound(); say('On reprend'); setScreen('game'); }} onMode={(setup) => setScreen({ setup })} />}
      <nav class="tabs">
        {TABS.map(([id, icon, text]) => (
          <button key={id} aria-current={screen === id || (id === 'home' && screen === 'game') ? 'page' : undefined} onClick={() => setScreen(id)}><Icon name={icon} />{text}</button>
        ))}
      </nav>
    </>
  );
}

render(<App />, document.getElementById('app')!);
