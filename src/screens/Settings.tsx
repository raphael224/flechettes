import { speak } from '../device';
import { ACCENTS, type Prefs } from '../prefs';
import { Segmented, Switch } from '../ui';

export function Settings({ prefs, set }: { prefs: Prefs; set: (p: Partial<Prefs>) => void }) {
  return (
    <main class="tabbed settings">
      <h1>Réglages</h1>
      <h2>Annonces</h2>
      <div class="card">
        <Switch label="Voix" hint="Annonce les scores et le joueur suivant" value={prefs.voice}
          onChange={(voice) => { set({ voice }); if (voice) speak('Voix activée'); else window.speechSynthesis?.cancel(); }} />
        {prefs.voice && <Switch label="Chaque fléchette" hint="Sinon, seulement le total du tour" value={prefs.eachDart} onChange={(eachDart) => set({ eachDart })} />}
        <Switch label="Sons" hint="Un son quand une fléchette est comptée" value={prefs.sound} onChange={(sound) => set({ sound })} />
      </div>
      <h2>Comptage</h2>
      <Segmented label="Comptage" value={prefs.camera} options={[[true, 'Avec la caméra'], [false, 'À la main']]} onChange={(camera) => set({ camera })} />
      <h2>Couleur</h2>
      <div class="swatches" role="group" aria-label="Couleur">
        {(Object.keys(ACCENTS) as (keyof typeof ACCENTS)[]).map((a) => (
          <button key={a} data-accent={a} aria-pressed={prefs.accent === a} onClick={() => set({ accent: a })}><i />{ACCENTS[a]}</button>
        ))}
      </div>
      <h2>Bien placer le téléphone</h2>
      <ul class="card tips">
        <li>Bien fixe, sur un support : même sur le côté, il ne doit pas bouger.</li>
        <li>La cible remplit l’image, et reste entière.</li>
        <li>Une lumière régulière, sans ombre forte sur la cible.</li>
      </ul>
      <p class="dim note">
        Les images de la caméra restent sur ton téléphone. Version {__VERSION__}.<br />
        Logiciel libre (AGPL-3.0) : <a href="https://github.com/raphael224/flechettes" target="_blank" rel="noreferrer">code source et crédits</a>
      </p>
    </main>
  );
}
