import { useMemo, useState } from 'react';
import { useApp } from '../App';
import { key, makeBoard, setKind, type Cell } from '../engine/grid';
import type { MonsterDef } from '../engine/types';
import { uid, type Scene } from '../store';
import { IsoGrid, type Token } from './Grid';
import { ELEMENT_LABELS, initials } from './format';

type Tool = 'place' | 'wall' | 'hole';

function freeCell(scene: Scene, side: 'A' | 'B'): Cell {
  const used = new Set([...scene.allies.map((a) => key(a.cell)), ...scene.enemies.map((e) => key(e.cell))]);
  const { width, height } = scene.board;
  const xs = side === 'A' ? [3, 2, 4, 1, 5] : [width - 5, width - 4, width - 6, width - 3, width - 7];
  const mid = Math.floor(height / 2);
  for (const x of xs) for (let d = 0; d < height; d++) {
    const y = mid + (d % 2 ? -Math.ceil(d / 2) : Math.ceil(d / 2));
    if (y < 0 || y >= height) continue;
    const c = { x, y };
    if (!used.has(key(c)) && scene.board.cells[y * width + x] === 'floor') return c;
  }
  return { x: 0, y: 0 };
}

export function CombatPage() {
  const { data, store, update } = useApp();
  const scene = store.scene;
  const [tool, setTool] = useState<Tool>('place');
  const [selected, setSelected] = useState<string | undefined>();
  const [query, setQuery] = useState('');
  const [grade, setGrade] = useState(5);
  const setScene = (fn: (s: Scene) => Scene) => update((st) => ({ ...st, scene: fn(st.scene) }));

  const monsterById = useMemo(() => new Map(data.monsters.map((m) => [m.id, m])), [data]);
  const results = useMemo(() => {
    const q = query.trim().toLowerCase();
    if (q.length < 2) return [] as MonsterDef[];
    return data.monsters.filter((m) => m.name.toLowerCase().includes(q)).slice(0, 30);
  }, [data, query]);

  const team = store.teams.find((t) => t.id === store.activeTeamId);

  const tokens: Token[] = [
    ...scene.allies
      .map((a) => {
        const c = store.characters.find((x) => x.id === a.charId);
        return c ? { id: `A:${a.charId}`, cell: a.cell, label: initials(c.name), team: 'A' as const, title: c.name } : null;
      })
      .filter((t): t is NonNullable<typeof t> => !!t),
    ...scene.enemies.map((e) => {
      const m = monsterById.get(e.monsterId);
      return { id: `B:${e.uid}`, cell: e.cell, label: initials(m?.name ?? '?'), team: 'B' as const, title: `${m?.name} (grade ${e.grade})` };
    }),
  ];

  const onCell = (c: Cell) => {
    if (tool !== 'place') {
      setScene((s) => {
        const cur = s.board.cells[c.y * s.board.width + c.x];
        const occupied = tokens.some((t) => t.cell.x === c.x && t.cell.y === c.y);
        if (occupied) return s;
        return { ...s, board: setKind(s.board, c, cur === tool ? 'floor' : tool) };
      });
      return;
    }
    const tok = tokens.find((t) => t.cell.x === c.x && t.cell.y === c.y);
    if (tok) {
      setSelected(tok.id === selected ? undefined : tok.id);
      return;
    }
    if (!selected || scene.board.cells[c.y * scene.board.width + c.x] !== 'floor') return;
    setScene((s) => ({
      ...s,
      allies: s.allies.map((a) => (`A:${a.charId}` === selected ? { ...a, cell: c } : a)),
      enemies: s.enemies.map((e) => (`B:${e.uid}` === selected ? { ...e, cell: c } : e)),
    }));
    setSelected(undefined);
  };

  const addAlly = (charId: string) =>
    setScene((s) => (s.allies.some((a) => a.charId === charId) ? s : { ...s, allies: [...s.allies, { charId, cell: freeCell(s, 'A') }] }));
  const addEnemy = (m: MonsterDef, g = grade) =>
    setScene((s) => {
      const gr = Math.min(g, m.grades.length);
      return { ...s, enemies: [...s.enemies, { uid: uid(), monsterId: m.id, grade: gr, cell: freeCell(s, 'B') }] };
    });

  return (
    <div>
      <h1 className="page-title">Combat</h1>
      <p className="page-sub">
        Choisis les monstres et place tout le monde sur la grille : la portée, le lancer en ligne, la ligne de vue (murs et
        combattants la bloquent) et les zones d'effet en dépendent. Clique sur un pion puis sur une case pour le déplacer.
      </p>
      <div style={{ display: 'grid', gridTemplateColumns: 'minmax(520px, 1.5fr) minmax(320px, 1fr)', gap: 16, alignItems: 'start' }}>
        <div className="stack">
          <div className="row">
            <div className="tabs" style={{ margin: 0 }}>
              <button className={`tab ${tool === 'place' ? 'on' : ''}`} onClick={() => setTool('place')}>
                Déplacer les pions
              </button>
              <button className={`tab ${tool === 'wall' ? 'on' : ''}`} onClick={() => setTool('wall')}>
                Murs (bloquent la vue)
              </button>
              <button className={`tab ${tool === 'hole' ? 'on' : ''}`} onClick={() => setTool('hole')}>
                Trous
              </button>
            </div>
            <span className="spacer" />
            <button className="btn sm" onClick={() => setScene((s) => ({ ...s, board: makeBoard(s.board.width, s.board.height) }))}>
              Effacer les obstacles
            </button>
          </div>
          <div className="board-wrap">
            <IsoGrid board={scene.board} tokens={tokens} selectedId={selected} onCellClick={onCell} />
          </div>
          <div className="small muted">
            Pions bleus : ton équipe. Pions rouges : les monstres. {selected ? 'Clique sur une case libre pour déplacer le pion sélectionné.' : ''}
          </div>
        </div>

        <div className="stack">
          <div className="card">
            <h3>Ton équipe</h3>
            {team && (
              <button className="btn sm" style={{ marginBottom: 8 }} onClick={() => team.members.forEach(addAlly)}>
                Placer l'équipe « {team.name} »
              </button>
            )}
            <div className="list">
              {store.characters.map((c) => {
                const placed = scene.allies.some((a) => a.charId === c.id);
                return (
                  <div key={c.id} className="list-item" style={{ cursor: 'default' }}>
                    <span style={{ flex: 1 }}>
                      {c.name} <span className="muted small">· {data.classes.find((x) => x.id === c.classId)?.name}</span>
                    </span>
                    {placed ? (
                      <button className="btn sm danger" onClick={() => setScene((s) => ({ ...s, allies: s.allies.filter((a) => a.charId !== c.id) }))}>
                        Retirer
                      </button>
                    ) : (
                      <button className="btn sm" onClick={() => addAlly(c.id)}>
                        Placer
                      </button>
                    )}
                  </div>
                );
              })}
              {store.characters.length === 0 && <div className="empty">Crée d'abord un personnage.</div>}
            </div>
          </div>

          <div className="card">
            <h3>Monstres</h3>
            <div className="row" style={{ marginBottom: 8 }}>
              <label className="field" style={{ flex: 1 }}>
                Donjon
                <select
                  value={scene.dungeonId ?? ''}
                  onChange={(e) => {
                    const id = Number(e.target.value) || undefined;
                    setScene((s) => ({ ...s, dungeonId: id }));
                    const d = data.dungeons.find((x) => x.id === id);
                    d?.bosses.forEach((b) => {
                      const m = monsterById.get(b);
                      if (m) addEnemy(m);
                    });
                  }}
                >
                  <option value="">Choisir un donjon (ajoute le boss)…</option>
                  {data.dungeons.map((d) => (
                    <option key={d.id} value={d.id}>
                      {d.name} (niv. {d.lvl})
                    </option>
                  ))}
                </select>
              </label>
            </div>
            <div className="row">
              <label className="field" style={{ flex: 1 }}>
                Chercher un monstre
                <input type="text" value={query} placeholder="ex. Bouftou Royal" onChange={(e) => setQuery(e.target.value)} />
              </label>
              <label className="field" style={{ width: 80 }}>
                Grade
                <select value={grade} onChange={(e) => setGrade(Number(e.target.value))}>
                  {[1, 2, 3, 4, 5].map((g) => (
                    <option key={g}>{g}</option>
                  ))}
                </select>
              </label>
            </div>
            {results.length > 0 && (
              <div className="list scroll-y" style={{ marginTop: 8, maxHeight: 220 }}>
                {results.map((m) => {
                  const g = m.grades[Math.min(grade, m.grades.length) - 1];
                  return (
                    <div key={m.id} className="list-item" onClick={() => addEnemy(m)}>
                      <span style={{ flex: 1 }}>
                        {m.name} {m.boss && <span className="pill gold">boss</span>}
                        <div className="small muted">
                          {data.races[m.race] ?? ''} · niv. {g?.lvl} · {g?.lp?.toLocaleString('fr-FR')} PV
                        </div>
                      </span>
                      <span className="btn sm">Ajouter</span>
                    </div>
                  );
                })}
              </div>
            )}
            <div className="list" style={{ marginTop: 12 }}>
              {scene.enemies.map((e) => {
                const m = monsterById.get(e.monsterId);
                const g = m?.grades[e.grade - 1];
                return (
                  <div key={e.uid} className={`list-item ${selected === `B:${e.uid}` ? 'active' : ''}`} style={{ cursor: 'default' }}>
                    <div style={{ flex: 1 }}>
                      {m?.name} <span className="muted small">grade {e.grade} · niv. {g?.lvl} · {g?.lp?.toLocaleString('fr-FR')} PV</span>
                      {g && (
                        <div className="small" style={{ marginTop: 3 }}>
                          {g.res.map((r, i) => (
                            <span key={i} className={`el-${ELEMENT_LABELS[i].key}`} style={{ marginRight: 8 }}>
                              {ELEMENT_LABELS[i].short} {r}%{g.fix[i] ? ` (+${g.fix[i]})` : ''}
                            </span>
                          ))}
                        </div>
                      )}
                    </div>
                    <select
                      value={e.grade}
                      onChange={(ev) => setScene((s) => ({ ...s, enemies: s.enemies.map((x) => (x.uid === e.uid ? { ...x, grade: Number(ev.target.value) } : x)) }))}
                    >
                      {m?.grades.map((gg) => (
                        <option key={gg.g} value={gg.g}>
                          G{gg.g}
                        </option>
                      ))}
                    </select>
                    <button className="btn sm danger" onClick={() => setScene((s) => ({ ...s, enemies: s.enemies.filter((x) => x.uid !== e.uid) }))}>
                      ✕
                    </button>
                  </div>
                );
              })}
              {scene.enemies.length === 0 && <div className="empty">Aucun monstre placé.</div>}
            </div>
          </div>
        </div>
      </div>
    </div>
  );
}
