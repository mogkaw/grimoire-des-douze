// Ajouter un personnage : trois champs suffisent pour les plans. Les caractéristiques servent à l'onglet Combat.

import { useMemo, useState } from 'react';
import { useApp } from '../app-context';
import { emptyStats } from '../engine/types';
import { uid } from '../store';
import { ClassBadge } from './ClassIcon';

export function AddHeroForm({ onDone }: { onDone?: (id: string) => void }) {
  const { data, update } = useApp();
  const classes = useMemo(() => [...data.classes].sort((a, b) => a.name.localeCompare(b.name, 'fr')), [data]);
  const [name, setName] = useState('');
  const [classId, setClassId] = useState<number | ''>('');
  const [level, setLevel] = useState('');
  const lvl = Math.min(200, Math.max(1, Math.round(Number(level))));
  const ok = classId !== '' && Number(level) >= 1;
  const add = () => {
    if (!ok) return;
    const cls = data.classes.find((c) => c.id === classId)!;
    const id = uid();
    update((s) => ({
      ...s,
      characters: [...s.characters, { id, name: name.trim() || cls.name, classId: cls.id, stats: emptyStats(lvl), variants: new Array(cls.pairs.length).fill(false) }],
      // Un nouveau personnage joue par défaut
      choices: { ...s.choices, players: s.choices.players.length ? [...s.choices.players, id] : [] },
    }));
    setName('');
    setClassId('');
    setLevel('');
    onDone?.(id);
  };
  return (
    <form
      className="stack"
      onSubmit={(e) => {
        e.preventDefault();
        add();
      }}
    >
      <div className="fields">
        <label className="field">
          Nom (facultatif)
          <input type="text" value={name} maxLength={40} onChange={(e) => setName(e.target.value)} />
        </label>
        <label className="field">
          Niveau
          <input type="number" min={1} max={200} value={level} onChange={(e) => setLevel(e.target.value)} />
        </label>
      </div>
      <div className="field" role="group" aria-label="Classe">
        Classe
        <div className="class-pick">
          {classes.map((c) => (
            <button key={c.id} type="button" className={c.id === classId ? 'on' : ''} aria-pressed={c.id === classId} onClick={() => setClassId(c.id)}>
              <ClassBadge classId={c.id} size={34} />
              {c.name}
            </button>
          ))}
        </div>
      </div>
      <div>
        <button className="btn primary" type="submit" disabled={!ok}>
          Ajouter ce personnage
        </button>
      </div>
    </form>
  );
}
