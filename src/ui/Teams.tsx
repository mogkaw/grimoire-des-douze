import { useState } from 'react';
import { useApp } from '../App';
import { uid } from '../store';

export function Teams() {
  const { data, store, update } = useApp();
  const [selected, setSelected] = useState<string | undefined>(store.activeTeamId ?? store.teams[0]?.id);
  const team = store.teams.find((t) => t.id === selected);
  const [confirmDel, setConfirmDel] = useState(false);

  const setTeam = (patch: Partial<NonNullable<typeof team>>) =>
    update((s) => ({ ...s, teams: s.teams.map((t) => (t.id === team?.id ? { ...t, ...patch } : t)) }));

  const add = () => {
    const t = { id: uid(), name: `Équipe ${store.teams.length + 1}`, members: [] as string[] };
    update((s) => ({ ...s, teams: [...s.teams, t], activeTeamId: t.id }));
    setSelected(t.id);
  };
  const move = (i: number, d: number) => {
    if (!team) return;
    const m = team.members.slice();
    const j = i + d;
    if (j < 0 || j >= m.length) return;
    [m[i], m[j]] = [m[j], m[i]];
    setTeam({ members: m });
  };

  return (
    <div>
      <h1 className="page-title">Équipes</h1>
      <p className="page-sub">
        Pour le multicompte : regroupe jusqu'à 8 personnages. L'ordre de la liste est l'ordre de jeu (initiative) utilisé pour
        calculer les rotations d'équipe et les combos.
      </p>
      <div style={{ display: 'grid', gridTemplateColumns: '260px 1fr', gap: 16, alignItems: 'start' }}>
        <div className="card stack">
          <button className="btn primary" onClick={add}>
            + Nouvelle équipe
          </button>
          <div className="list">
            {store.teams.length === 0 && <div className="empty">Aucune équipe.</div>}
            {store.teams.map((t) => (
              <div
                key={t.id}
                className={`list-item ${t.id === selected ? 'active' : ''}`}
                onClick={() => {
                  setSelected(t.id);
                  update((s) => ({ ...s, activeTeamId: t.id }));
                }}
              >
                <div style={{ flex: 1 }}>
                  {t.name}
                  <div className="small muted">{t.members.length} membre(s)</div>
                </div>
                {store.activeTeamId === t.id && <span className="pill gold">active</span>}
              </div>
            ))}
          </div>
        </div>
        {!team ? (
          <div className="empty">Crée une équipe pour jouer en multicompte.</div>
        ) : (
          <div className="card stack">
            <div className="row">
              <label className="field" style={{ flex: 1 }}>
                Nom de l'équipe
                <input type="text" value={team.name} onChange={(e) => setTeam({ name: e.target.value })} />
              </label>
              <button
                className="btn danger"
                style={{ alignSelf: 'flex-end' }}
                onBlur={() => setConfirmDel(false)}
                onClick={() => {
                  if (!confirmDel) {
                    setConfirmDel(true);
                    return;
                  }
                  setConfirmDel(false);
                  update((s) => ({ ...s, teams: s.teams.filter((t) => t.id !== team.id) }));
                  setSelected(undefined);
                }}
              >
                {confirmDel ? 'Confirmer la suppression' : 'Supprimer'}
              </button>
            </div>
            <h3 style={{ margin: '8px 0 0' }}>Ordre de jeu</h3>
            <div className="list">
              {team.members.length === 0 && <div className="empty">Ajoute des personnages ci-dessous.</div>}
              {team.members.map((id, i) => {
                const c = store.characters.find((x) => x.id === id);
                if (!c) return null;
                return (
                  <div key={id} className="list-item" style={{ cursor: 'default' }}>
                    <span className="pill gold">{i + 1}</span>
                    <div style={{ flex: 1 }}>
                      {c.name}
                      <span className="muted small"> · {data.classes.find((x) => x.id === c.classId)?.name}</span>
                    </div>
                    <button className="btn sm" onClick={() => move(i, -1)} disabled={i === 0} aria-label="Monter">
                      ↑
                    </button>
                    <button className="btn sm" onClick={() => move(i, 1)} disabled={i === team.members.length - 1} aria-label="Descendre">
                      ↓
                    </button>
                    <button className="btn sm danger" onClick={() => setTeam({ members: team.members.filter((m) => m !== id) })}>
                      Retirer
                    </button>
                  </div>
                );
              })}
            </div>
            <h3 style={{ margin: '8px 0 0' }}>Ajouter un personnage</h3>
            <div className="row">
              {store.characters
                .filter((c) => !team.members.includes(c.id))
                .map((c) => (
                  <button
                    key={c.id}
                    className="btn"
                    disabled={team.members.length >= 8}
                    onClick={() => setTeam({ members: [...team.members, c.id] })}
                  >
                    + {c.name}
                  </button>
                ))}
              {store.characters.length === 0 && <span className="muted">Crée d'abord des personnages.</span>}
            </div>
          </div>
        )}
      </div>
    </div>
  );
}
