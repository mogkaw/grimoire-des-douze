import { useMemo, useRef, useState } from 'react';
import { useApp } from '../App';
import { emptyStats, type Character, type CharacterStats, type Element } from '../engine/types';
import { levelFor } from '../engine/sim';
import { classCoverage } from '../engine/coverage';
import { exportStore, importStore, uid } from '../store';
import { saveTextFile } from '../platform';

type NumKey = { [K in keyof CharacterStats]: CharacterStats[K] extends number ? K : never }[keyof CharacterStats];

const GROUPS: { title: string; fields: [NumKey, string][] }[] = [
  {
    title: 'Général',
    fields: [
      ['level', 'Niveau'],
      ['lifePoints', 'Points de vie'],
      ['ap', 'PA'],
      ['mp', 'PM'],
      ['range', 'Portée (bonus)'],
    ],
  },
  {
    title: 'Caractéristiques',
    fields: [
      ['strength', 'Force (Terre, Neutre)'],
      ['intelligence', 'Intelligence (Feu)'],
      ['chance', 'Chance (Eau)'],
      ['agility', 'Agilité (Air)'],
      ['power', 'Puissance'],
      ['spellPower', 'Puissance sorts'],
    ],
  },
  {
    title: 'Dommages',
    fields: [
      ['damage', 'Dommages'],
      ['critChance', '% Critique'],
      ['critDamage', 'Dommages critiques'],
      ['pushDamage', 'Dommages poussée'],
      ['spellDamagePct', '% Dommages aux sorts'],
      ['meleeDamagePct', '% Dommages mêlée'],
      ['rangedDamagePct', '% Dommages distance'],
      ['finalDamagePct', '% Dommages finaux'],
    ],
  },
];

const ELEM_FIELDS: [Element, string][] = [
  ['neutre', 'Dommages Neutre'],
  ['terre', 'Dommages Terre'],
  ['feu', 'Dommages Feu'],
  ['eau', 'Dommages Eau'],
  ['air', 'Dommages Air'],
];

function newCharacter(classId: number, pairs: number): Character {
  return { id: uid(), name: 'Nouveau personnage', classId, stats: emptyStats(200), variants: new Array(pairs).fill(false) };
}

export function Characters() {
  const { data, store, update } = useApp();
  const [selected, setSelected] = useState<string | undefined>(store.characters[0]?.id);
  const [confirmDel, setConfirmDel] = useState(false);
  const [notice, setNotice] = useState<string | null>(null);
  const fileRef = useRef<HTMLInputElement>(null);
  const ch = store.characters.find((c) => c.id === selected);
  const cls = ch ? data.classes.find((c) => c.id === ch.classId) : undefined;

  const set = (patch: Partial<Character>) =>
    update((s) => ({ ...s, characters: s.characters.map((c) => (c.id === ch?.id ? { ...c, ...patch } : c)) }));
  const setStat = (k: NumKey, v: number) => ch && set({ stats: { ...ch.stats, [k]: v } });
  const setElem = (k: Element, v: number) => ch && set({ stats: { ...ch.stats, elemDamage: { ...ch.stats.elemDamage, [k]: v } } });

  const add = () => {
    const c0 = data.classes.find((c) => c.name === 'Iop') ?? data.classes[0];
    const c = newCharacter(c0.id, c0.pairs.length);
    update((s) => ({ ...s, characters: [...s.characters, c] }));
    setSelected(c.id);
  };
  const duplicate = () => {
    if (!ch) return;
    const c = { ...structuredClone(ch), id: uid(), name: `${ch.name} (copie)` };
    update((s) => ({ ...s, characters: [...s.characters, c] }));
    setSelected(c.id);
  };
  const remove = () => {
    if (!ch) return;
    if (!confirmDel) {
      setConfirmDel(true);
      return;
    }
    setConfirmDel(false);
    update((s) => ({
      ...s,
      characters: s.characters.filter((c) => c.id !== ch.id),
      teams: s.teams.map((t) => ({ ...t, members: t.members.filter((m) => m !== ch.id) })),
      scene: { ...s.scene, allies: s.scene.allies.filter((a) => a.charId !== ch.id) },
    }));
    setSelected(undefined);
  };
  const changeClass = (id: number) => {
    const c = data.classes.find((x) => x.id === id)!;
    set({ classId: id, variants: new Array(c.pairs.length).fill(false) });
  };

  const sortedClasses = useMemo(() => [...data.classes].sort((a, b) => a.name.localeCompare(b.name, 'fr')), [data]);
  const coverage = useMemo(() => (ch ? classCoverage(data, ch.classId) : null), [data, ch?.classId]);

  return (
    <div>
      <h1 className="page-title">Personnages</h1>
      <p className="page-sub">
        Recopie les caractéristiques finales de ta fiche en jeu (équipements, forgemagie et bonus inclus). Choisis ensuite la
        variante de chaque sort, comme dans ton grimoire.
      </p>
      <div style={{ display: 'grid', gridTemplateColumns: '260px 1fr', gap: 16, alignItems: 'start' }}>
        <div className="card stack">
          <div className="row">
            <button className="btn primary" onClick={add}>
              + Nouveau
            </button>
            <span className="spacer" />
            <button className="btn sm ghost" title="Exporter tous les personnages" onClick={async () => {
                const r = await saveTextFile('grimoire-personnages.json', exportStore(store));
                setNotice(r === 'copied' ? 'Personnages copiés : colle le texte dans un fichier .json.' : r === 'saved' ? 'Fichier enregistré.' : "L'export a échoué.");
              }}>
              Exporter
            </button>
            <button className="btn sm ghost" title="Importer des personnages" onClick={() => fileRef.current?.click()}>
              Importer
            </button>
            <input
              ref={fileRef}
              type="file"
              accept=".json"
              hidden
              onChange={async (e) => {
                const f = e.target.files?.[0];
                if (!f) return;
                try {
                  const text = await f.text();
                  update((s) => importStore(s, text));
                  setNotice('Personnages importés.');
                } catch (err) {
                  setNotice(String((err as Error).message));
                }
                e.target.value = '';
              }}
            />
          </div>
          {notice && <div className="small" style={{ color: 'var(--gold)' }}>{notice}</div>}
          <div className="list">
            {store.characters.length === 0 && <div className="empty">Aucun personnage pour l'instant.</div>}
            {store.characters.map((c) => (
              <div
                key={c.id}
                className={`list-item ${c.id === selected ? 'active' : ''}`}
                onClick={() => {
                  setSelected(c.id);
                  setConfirmDel(false);
                }}
              >
                <div style={{ flex: 1 }}>
                  <div>{c.name}</div>
                  <div className="small muted">
                    {data.classes.find((x) => x.id === c.classId)?.name} · niv. {c.stats.level}
                  </div>
                </div>
              </div>
            ))}
          </div>
        </div>

        {!ch || !cls ? (
          <div className="empty">Sélectionne ou crée un personnage.</div>
        ) : (
          <div className="stack">
            <div className="card">
              <div className="row" style={{ marginBottom: 12 }}>
                <label className="field" style={{ flex: 2 }}>
                  Nom
                  <input type="text" value={ch.name} onChange={(e) => set({ name: e.target.value })} />
                </label>
                <label className="field" style={{ flex: 1 }}>
                  Classe
                  <select value={ch.classId} onChange={(e) => changeClass(Number(e.target.value))}>
                    {sortedClasses.map((c) => (
                      <option key={c.id} value={c.id}>
                        {c.name}
                      </option>
                    ))}
                  </select>
                </label>
                <div className="row" style={{ alignSelf: 'flex-end' }}>
                  <button className="btn" onClick={duplicate}>
                    Dupliquer
                  </button>
                  <button className="btn danger" onClick={remove} onBlur={() => setConfirmDel(false)}>
                    {confirmDel ? 'Confirmer la suppression' : 'Supprimer'}
                  </button>
                </div>
              </div>
              {coverage && (
                <div className="callout small" style={{ marginBottom: 14 }}>
                  Simulation des sorts de {cls.name} :{' '}
                  <b style={{ color: coverage.ratio >= 0.8 ? 'var(--emerald)' : coverage.ratio >= 0.65 ? 'var(--gold)' : 'var(--danger)' }}>
                    {Math.round(coverage.ratio * 100)} % des effets pris en compte
                  </b>
                  {coverage.examples.length > 0 && <> · pas encore simulé : {coverage.examples.join(', ').replace(/#/g, 'X')}</>}
                </div>
              )}
              {GROUPS.map((g) => (
                <div key={g.title} style={{ marginBottom: 14 }}>
                  <div className="small muted" style={{ marginBottom: 6 }}>
                    {g.title}
                  </div>
                  <div className="fields">
                    {g.fields.map(([k, label]) => (
                      <label key={k} className="field">
                        {label}
                        <input
                          type="number"
                          value={ch.stats[k]}
                          onChange={(e) => setStat(k, Number(e.target.value) || 0)}
                          min={k === 'level' ? 1 : undefined}
                          max={k === 'level' ? 200 : undefined}
                        />
                      </label>
                    ))}
                  </div>
                </div>
              ))}
              <div className="small muted" style={{ marginBottom: 6 }}>
                Dommages élémentaires
              </div>
              <div className="fields">
                {ELEM_FIELDS.map(([k, label]) => (
                  <label key={k} className={`field el-${k}`}>
                    {label}
                    <input type="number" value={ch.stats.elemDamage[k]} onChange={(e) => setElem(k, Number(e.target.value) || 0)} />
                  </label>
                ))}
              </div>
            </div>

            <div className="card">
              <div className="row" style={{ marginBottom: 10 }}>
                <h3 style={{ margin: 0 }}>Sorts et variantes</h3>
                <span className="spacer" />
                <span className="small muted">Clique sur un sort pour l'équiper. Les sorts grisés ne sont pas encore débloqués à ce niveau.</span>
              </div>
              <div className="variants">
                {cls.pairs.map((pair, i) => (
                  <div className="variant" key={pair.join('-')}>
                    {pair.map((sid, vi) => {
                      const sp = data.spells[sid];
                      const lv = sp ? levelFor(sp, ch.stats.level) : undefined;
                      const minLvl = sp?.levels[0]?.lvl ?? 1;
                      const on = !!ch.variants[i] === (vi === 1);
                      return (
                        <button
                          key={sid}
                          className={on ? 'on' : ''}
                          style={{ opacity: lv ? 1 : 0.45 }}
                          onClick={() => {
                            const v = ch.variants.slice();
                            v[i] = vi === 1;
                            set({ variants: v });
                          }}
                          title={lv ? `${lv.ap} PA · portée ${lv.minR}-${lv.maxR}` : `Débloqué au niveau ${minLvl}`}
                        >
                          {sp?.name ?? sid}
                          <span className="lv">{lv ? `${lv.ap} PA · ${lv.minR}-${lv.maxR} PO` : `niv. ${minLvl}`}</span>
                        </button>
                      );
                    })}
                  </div>
                ))}
              </div>
            </div>
          </div>
        )}
      </div>
    </div>
  );
}
