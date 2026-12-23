import type { ComponentChildren } from 'preact';
import { useEffect, useRef } from 'preact/hooks';

const ICONS = {
  play: 'M7 4.5v15l12-7.5z',
  stats: 'M5 20v-7M12 20V4M19 20v-11',
  gear: 'M4 7h9M19 7h1M4 17h1M11 17h9M16 4.5v5M8 14.5v5',
  back: 'M15 5l-7 7 7 7',
  next: 'M9 5l7 7-7 7',
  menu: 'M4 7h16M4 12h16M4 17h16',
  close: 'M6 6l12 12M18 6L6 18',
  plus: 'M12 5v14M5 12h14',
  undo: 'M8 5L4 9l4 4M4 9h10a5.5 5.5 0 010 11h-3',
  sound: 'M4 9.5v5h3.5L12 18.5v-13L7.5 9.5zM15.5 9a4 4 0 010 6M18 6.5a8 8 0 010 11',
  mute: 'M4 9.5v5h3.5L12 18.5v-13L7.5 9.5zM16 9.5l5 5M21 9.5l-5 5',
  camera: 'M4 8h3.5L9 5.5h6L16.5 8H20v11H4zM12 10a3.2 3.2 0 100 6.4 3.2 3.2 0 000-6.4z',
  target: 'M12 4a8 8 0 100 16 8 8 0 000-16zM12 1.5v5M12 17.5v5M1.5 12h5M17.5 12h5',
  hand: 'M12 4a8 8 0 100 16 8 8 0 000-16zM12 9a3 3 0 100 6 3 3 0 000-6z',
  send: 'M12 15V4M8 7.5L12 4l4 3.5M5 13v6.5h14V13',
  home: 'M4 11l8-7 8 7v9h-5.5v-6h-5v6H4z',
  trash: 'M5 7h14M9.5 7V4.5h5V7M7 7l1 13h8l1-13',
  trophy: 'M8 4h8v6a4 4 0 01-8 0zM8 6H4.5v1.5A3.5 3.5 0 008 11M16 6h3.5v1.5A3.5 3.5 0 0116 11M12 14v3.5M8.5 20h7',
} as const;

export function Icon({ name }: { name: keyof typeof ICONS }) {
  return <svg class="icon" viewBox="0 0 24 24" aria-hidden="true"><path d={ICONS[name]} /></svg>;
}

/** Choix unique parmi quelques options. */
export function Segmented<T extends string | number | boolean>({ label, value, options, onChange }: {
  label: string; value: T; options: readonly (readonly [T, string])[]; onChange: (v: T) => void;
}) {
  return (
    <div class="segmented" role="group" aria-label={label}>
      {options.map(([v, text]) => <button key={text} aria-pressed={v === value} onClick={() => onChange(v)}>{text}</button>)}
    </div>
  );
}

export function Switch({ label, hint, value, onChange }: { label: string; hint?: string; value: boolean; onChange: (v: boolean) => void }) {
  return (
    <button class="row" role="switch" aria-checked={value} onClick={() => onChange(!value)}>
      <span>{label}{hint && <small>{hint}</small>}</span><i class="knob" />
    </button>
  );
}

/** Panneau qui monte du bas de l'écran. Se ferme en touchant à côté. */
export function Sheet({ title, onClose, children }: { title: string; onClose: () => void; children: ComponentChildren }) {
  const ref = useRef<HTMLDialogElement>(null);
  useEffect(() => { ref.current!.showModal(); }, []);
  return (
    <dialog class="sheet" ref={ref} aria-label={title} onCancel={(e) => { e.preventDefault(); onClose(); }}
      onClick={(e) => { if (e.target === ref.current) onClose(); }}>
      <div>
        <header><h2>{title}</h2><button class="round" aria-label="Fermer" onClick={onClose}><Icon name="close" /></button></header>
        {children}
      </div>
    </dialog>
  );
}

export function Confirm({ title, text, action, onYes, onClose }: { title: string; text: string; action: string; onYes: () => void; onClose: () => void }) {
  return (
    <Sheet title={title} onClose={onClose}>
      <p class="dim">{text}</p>
      <button class="danger big" onClick={() => { onClose(); onYes(); }}>{action}</button>
      <button class="big" onClick={onClose}>Annuler</button>
    </Sheet>
  );
}

/** Pastille d'un joueur, avec une couleur propre à sa place. */
export function Avatar({ name, index }: { name: string; index: number }) {
  const initial = /^Joueur (\d)$/.exec(name)?.[1] ?? name.trim()[0] ?? String(index + 1);
  return <span class={`avatar a${index % 8}`} aria-hidden="true">{initial.toUpperCase()}</span>;
}
