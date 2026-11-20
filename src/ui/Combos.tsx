import { useMemo, useState } from 'react';
import { useApp } from '../App';
import { computeSynergies, scanSupportSpells, type Synergy } from '../engine/combos';
import { spellEfficiency } from '../engine/optimizer';
import community from '../content/combos.json';
import { buildCombatState, fmt } from './format';

interface CommunityCombo {
  id: string;
  title: string;
  classes: string[];
  steps: string[];
  explanation: string;
  author: string;
  gameVersion: string;
}

export function Combos() {
  const { data, store, go } = useApp();
  const state = useMemo(() => buildCombatState(data, store), [data, store]);
  const allies = state.fighters.filter((f) => f.team === 'A');
  const enemies = state.fighters.filter((f) => f.team === 'B');
  const team = store.teams.find((t) => t.id === store.activeTeamId);
  const memberChars = (team?.members ?? allies.map((a) => a.id)).map((id) => store.characters.find((c) => c.id === id)).filter(Boolean);
  const classIds = [...new Set(memberChars.map((c) => c!.classId))];
  const support = useMemo(() => scanSupportSpells(data, classIds), [data, classIds.join(',')]);
  const equipped = new Set(allies.flatMap((a) => Object.keys(a.spells ?? {}).map(Number)));

  const [targetId, setTargetId] = useState<string | undefined>(enemies[0]?.id);
  const [syn, setSyn] = useState<Synergy[] | null>(null);
  const [running, setRunning] = useState(false);
  const [progress, setProgress] = useState(0);
  const target = enemies.find((e) => e.id === targetId) ?? enemies[0];

  const runSyn = async () => {
    if (!target) return;
    setRunning(true);
    setProgress(0);
    try {
      setSyn(await computeSynergies(data, state, allies.map((a) => a.id), target.id, setProgress));
    } finally {
      setRunning(false);
    }
  };

  const combos = (community as { combos: CommunityCombo[] }).combos;

  return (
    <div className="stack" style={{ gap: 18 }}>
      <div>
        <h1 className="page-title">Combos</h1>
        <p className="page-sub">
          Les soutiens de ton équipe sont repérés directement dans les données du jeu. Le Grimoire mesure ensuite combien chaque
          sort de soutien ajoute aux dégâts de tes alliés, contre le monstre choisi.
        </p>
      </div>

      <div className="card">
        <div className="row" style={{ marginBottom: 10 }}>
          <h3 style={{ margin: 0 }}>Gains mesurés en combat</h3>
          <span className="spacer" />
          {enemies.length > 0 && (
            <select value={target?.id} onChange={(e) => setTargetId(e.target.value)}>
              {enemies.map((e) => (
                <option key={e.id} value={e.id}>
                  contre {e.name}
                </option>
              ))}
            </select>
          )}
          <button className="btn primary" onClick={runSyn} disabled={running || allies.length < 2 || !target}>
            {running ? 'Calcul…' : 'Mesurer les combos'}
          </button>
        </div>
        {allies.length < 2 && (
          <div className="empty">
            Place au moins deux personnages et un monstre sur la grille.{' '}
            <button className="btn sm" onClick={() => go('combat')}>
              Préparer le combat
            </button>
          </div>
        )}
        {running && (
          <div className="progress">
            <div style={{ width: `${Math.round(progress * 100)}%` }} />
          </div>
        )}
        {syn && syn.length === 0 && <div className="empty">Aucun sort de soutien équipé n'augmente les dégâts d'un allié dans cette situation.</div>}
        {syn && syn.length > 0 && (
          <table className="t">
            <thead>
              <tr>
                <th>Soutien</th>
                <th>Sort</th>
                <th>Bénéficiaire</th>
                <th className="right">Sans</th>
                <th className="right">Avec</th>
                <th className="right">Gain</th>
              </tr>
            </thead>
            <tbody>
              {syn.slice(0, 15).map((s, i) => (
                <tr key={i}>
                  <td>{s.supporterName}</td>
                  <td>
                    {s.spellName} <span className="muted small">({s.apCost} PA)</span>
                  </td>
                  <td>{s.beneficiaryName}</td>
                  <td className="right">{fmt(s.base)}</td>
                  <td className="right">{fmt(s.boosted)}</td>
                  <td className="right" style={{ color: 'var(--emerald)' }}>
                    +{fmt(s.gain)} ({s.gainPct.toFixed(0)} %)
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        )}
        <div className="small muted" style={{ marginTop: 8 }}>
          Mesure sur un tour : rotation optimale du bénéficiaire avec et sans le sort de soutien lancé juste avant. La portée du
          soutien n'est pas vérifiée.
        </div>
      </div>

      <div className="grid-2">
        <div className="card">
          <h3>Sorts de soutien de tes classes</h3>
          {classIds.length === 0 && <div className="empty">Crée une équipe ou place des personnages.</div>}
          <div className="list scroll-y">
            {support.map((s) => (
              <div key={s.spellId} className="list-item" style={{ cursor: 'default', alignItems: 'flex-start' }}>
                <div style={{ flex: 1 }}>
                  <div>
                    {s.spellName} <span className="muted small">· {s.className}</span>{' '}
                    {equipped.has(s.spellId) ? <span className="pill ok">équipé</span> : <span className="pill warn">{s.variant ? 'variante non équipée' : 'non équipé'}</span>}
                  </div>
                  <div className="small" style={{ color: 'var(--text-2)', marginTop: 3 }}>
                    {[...s.allyEffects.map((e) => `Alliés : ${e}`), ...s.enemyEffects.map((e) => `Ennemis : ${e}`)].join(' · ')}
                    {s.duration > 0 ? ` · ${s.duration} tour${s.duration > 1 ? 's' : ''}` : ''}
                  </div>
                </div>
              </div>
            ))}
          </div>
        </div>

        <div className="card">
          <h3>Meilleurs sorts par PA {target ? `contre ${target.name}` : ''}</h3>
          {!target && <div className="empty">Place un monstre pour comparer les éléments.</div>}
          {target &&
            allies.map((a) => {
              const eff = spellEfficiency(data, state, a.id, target.id).slice(0, 4);
              return (
                <div key={a.id} style={{ marginBottom: 12 }}>
                  <div style={{ fontWeight: 600, marginBottom: 4 }}>{a.name}</div>
                  {eff.length === 0 && <div className="small muted">Aucun sort de dégâts.</div>}
                  {eff.map((e) => (
                    <div key={e.spellId} className="row small" style={{ justifyContent: 'space-between' }}>
                      <span>
                        {e.name}{' '}
                        {e.elements.map((el) => (
                          <span key={el} className={`el-${el}`}>
                            {el}{' '}
                          </span>
                        ))}
                      </span>
                      <span className="muted">
                        {fmt(e.perAp)} / PA · {fmt(e.expected)} pour {e.ap} PA
                      </span>
                    </div>
                  ))}
                </div>
              );
            })}
          <div className="small muted">Calcul hors placement (sort supposé à portée), avec tes caractéristiques et les résistances du monstre.</div>
        </div>
      </div>

      <div className="card">
        <div className="row" style={{ marginBottom: 8 }}>
          <h3 style={{ margin: 0 }}>Combos de la communauté</h3>
          <span className="spacer" />
          <button className="btn" onClick={() => go('feedback')}>
            Proposer un combo
          </button>
        </div>
        {combos.length === 0 ? (
          <div className="empty">Aucun combo validé pour l'instant. Les propositions des joueurs apparaîtront ici après validation.</div>
        ) : (
          <div className="list">
            {combos.map((c) => (
              <div key={c.id} className="list-item" style={{ cursor: 'default', display: 'block' }}>
                <div style={{ fontWeight: 600 }}>{c.title}</div>
                <div className="small muted">
                  {c.classes.join(' + ')} · par {c.author} · testé en {c.gameVersion}
                </div>
                <ol className="small" style={{ margin: '6px 0' }}>
                  {c.steps.map((s, i) => (
                    <li key={i}>{s}</li>
                  ))}
                </ol>
                <div className="small" style={{ color: 'var(--text-2)' }}>
                  {c.explanation}
                </div>
              </div>
            ))}
          </div>
        )}
      </div>
    </div>
  );
}
