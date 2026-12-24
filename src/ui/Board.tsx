// Tableau personnages × objectifs. Chaque case : faite, en cours, disponible, bloquée ou à vérifier.

import { Fragment, useMemo, useState } from 'react';
import { useApp } from '../app-context';
import { TROP_DUR } from '../content/poids-plan';
import { REPETABLES_IGNOREES } from '../content/durees';
import { questLevel } from '../logic/estimates';
import { dofusGoals, goalBlock, goalKey, goalPath, goalSource, goalStatus, seriesGoals, type CellStatus, type GoalPath, type GoalRef } from '../logic/goals';
import { declareDofus, declareDone, finishQuest, undeclareDofus, type CharView } from '../logic/progress';
import { Avatar, Empty, MissingList, plural, Status, Tabs, TravelButton } from './common';

type Section = 'dofus' | 'series' | 'donjons' | 'metiers' | 'jour' | 'cote';

interface Row {
  key: string;
  label: string;
  sub?: string;
  goal?: GoalRef;
  quest?: number;
  dungeon?: number;
}
interface Cell {
  status: CellStatus;
  text?: string;
  path?: GoalPath;
}

function cellOf(v: CharView, row: Row): Cell {
  const w = v.world;
  if (row.dungeon !== undefined) {
    const d = w.dungeons.get(row.dungeon)!;
    if (d.ach[0] !== undefined && v.achievement(d.ach[0])) return { status: 'faite' };
    return v.hero.level >= d.min ? { status: 'disponible' } : { status: 'bloquée', text: `niveau ${d.min}` };
  }
  if (row.quest !== undefined) return { status: v.status(row.quest) };
  const path = goalPath(v, row.goal!);
  const status = goalStatus(path);
  const did = path.total - path.remaining.length;
  return { status, path, text: status === 'faite' || !path.total ? undefined : `${did}/${path.total}` };
}

/** « Obtenu » pour un Dofus, « fait » pour un donjon, « faite » pour une quête ou une série. */
const doneText = (row: Row, c: Cell) => (c.status !== 'faite' ? undefined : row.goal?.kind === 'dofus' ? 'obtenu' : row.dungeon !== undefined ? 'fait' : undefined);

export function Board({ onFill }: { onFill: () => void }) {
  const app = useApp();
  const { views, world, graph, alone, store } = app;
  const [section, setSection] = useState<Section>('dofus');
  const [query, setQuery] = useState('');
  const [together, setTogether] = useState(false);
  const [all, setAll] = useState(false);
  const [open, setOpen] = useState<{ row: string; char: string } | null>(null);

  const aside = views.some((v) => Object.keys(v.progress.aside).length > 0);
  const options: [Section, string][] = [
    ['dofus', 'Dofus'],
    ['series', 'Séries de quêtes'],
    ['donjons', 'Donjons et succès'],
    ['metiers', 'Métiers et alignement'],
    ['jour', 'Chaque jour ou semaine'],
  ];
  if (aside) options.push(['cote', 'Mis de côté']);

  const top = Math.max(...views.map((v) => v.hero.level));
  const low = Math.min(...views.map((v) => v.hero.level));
  const rows = useMemo<Row[]>(() => {
    if (section === 'dofus') return dofusGoals(world).map((d) => ({ key: `d${d.id}`, label: d.name, sub: `niveau ${d.level}`, goal: { kind: 'dofus', id: d.id } }));
    if (section === 'series') return seriesGoals({ world, graph }).flatMap((c) => c.items.map((i) => ({ key: `s${i.id}`, label: i.name, sub: `${c.cat} · ${plural(i.quests.length, 'quête')}`, goal: { kind: 'succes' as const, id: i.id } })));
    if (section === 'donjons')
      return [...world.dungeons.values()]
        .filter((d) => d.ach.length)
        .sort((a, b) => b.lvl - a.lvl || a.name.localeCompare(b.name, 'fr'))
        .map((d) => ({ key: `j${d.id}`, label: d.name, sub: `niveau ${d.lvl}`, dungeon: d.id }));
    if (section === 'jour')
      return [...world.quests.values()]
        .filter((q) => (q.rep === 1 || q.rep === 2) && !q.ev && !REPETABLES_IGNOREES.has(q.id))
        .sort((a, b) => questLevel(world, b.id) - questLevel(world, a.id) || a.id - b.id)
        .map((q) => ({ key: `q${q.id}`, label: q.name, sub: `${q.rep === 1 ? 'chaque jour' : 'chaque semaine, dès le mardi'} · niveau ${questLevel(world, q.id)}`, quest: q.id }));
    return [];
  }, [section, world, graph]);

  const table = useMemo(
    () =>
      rows
        .filter((r) => {
          if (query.trim()) return `${r.label} ${r.sub ?? ''}`.toLowerCase().includes(query.trim().toLowerCase());
          if (all) return true;
          if (r.dungeon !== undefined) return world.dungeons.get(r.dungeon)!.lvl <= top + TROP_DUR * 2 && world.dungeons.get(r.dungeon)!.lvl >= low - 40;
          if (r.quest !== undefined) return questLevel(world, r.quest) <= top + TROP_DUR && questLevel(world, r.quest) >= low - 60;
          return true;
        })
        .map((r) => ({ row: r, cells: views.map((v) => cellOf(v, r)) }))
        .filter((r) => all || r.row.quest === undefined || r.cells.some((c) => c.status !== 'bloquée')),
    [rows, views, query, all, world, top, low],
  );
  const ready = (c: Cell) => c.status === 'disponible' || c.status === 'en cours';
  const shown = together ? table.filter((r) => r.cells.every(ready)) : table;
  const counts = views.map((_, i) => table.filter((r) => r.cells[i].status === 'faite').length);
  const best = Math.max(0, ...counts);
  // « En retard » n'aide que s'il désigne une minorité : un seul personnage en avance n'en met pas quatre en retard
  const lowest = !alone && section !== 'metiers' && section !== 'cote' && views.length > 1 ? views.filter((_, i) => counts[i] < best && counts[i] === Math.min(...counts)) : [];
  const late = lowest.length <= views.length / 2 ? lowest : [];
  const blank = views.filter((v) => !v.progress.done.length && !v.progress.dofus.length);

  return (
    <div className="stack">
      {blank.length > 0 && (
        <div className="callout row">
          <span className="grow">{alone ? "L'appli ne sait pas encore où tu en es." : `Progression à remplir : ${blank.map((v) => v.hero.name).join(', ')}.`} Une minute par personnage suffit.</span>
          <button className="btn sm primary" onClick={onFill}>
            Remplir
          </button>
        </div>
      )}
      <Tabs value={section} options={options} onChange={(s) => (setSection(s), setOpen(null), setTogether(false), setQuery(''))} label="Progression" />
      {section === 'metiers' && <JobsBoard />}
      {section === 'cote' && <AsideBoard />}
      {section !== 'metiers' && section !== 'cote' && (
        <>
          <div className="row">
            <input type="text" className="search" placeholder="Rechercher…" aria-label="Rechercher" value={query} onChange={(e) => setQuery(e.target.value)} />
            {!alone && (
              <label className="check">
                <input type="checkbox" checked={together} onChange={(e) => setTogether(e.target.checked)} /> Faisable tous ensemble
              </label>
            )}
            {(section === 'donjons' || section === 'jour') && (
              <label className="check">
                <input type="checkbox" checked={all} onChange={(e) => setAll(e.target.checked)} /> Tous les niveaux
              </label>
            )}
          </div>
          {late.length > 0 && best > 0 && (
            <p className="small">
              <span className="pill warn">en retard</span> {late.map((v) => v.hero.name).join(', ')} : {counts[views.indexOf(late[0])]} sur {best} pour le plus avancé.
            </p>
          )}
          {!shown.length ? (
            <Empty title={together ? 'Rien de faisable tous ensemble ici.' : 'Aucun résultat.'}>{together ? 'Décoche la case pour voir ce qui bloque chaque personnage.' : 'Essaie un autre mot, ou coche « Tous les niveaux ».'}</Empty>
          ) : (
            <div className="table-wrap">
              <table className="t board">
                <thead>
                  <tr>
                    <th>{alone ? '' : 'Objectif'}</th>
                    {views.map((v) => (
                      <th key={v.hero.id}>
                        {alone ? 'Où tu en es' : (
                          <span className="heroes">
                            <Avatar id={v.hero.id} size={22} /> {v.hero.name}
                          </span>
                        )}
                      </th>
                    ))}
                  </tr>
                </thead>
                <tbody>
                  {shown.map(({ row, cells }) => {
                    const isOpen = open?.row === row.key;
                    const missingOne = !alone && views.length > 1 && cells.filter((c) => c.status !== 'faite').length === 1;
                    return (
                      <Fragment key={row.key}>
                        <tr className={isOpen ? 'open' : ''}>
                          <th scope="row">
                            {row.label}
                            {row.goal && store.goals.some((g) => goalKey(g) === goalKey(row.goal!)) && <span className="pill gold">objectif</span>}
                            {!alone && cells.length > 1 && cells.every(ready) && <span className="pill ok">ensemble</span>}
                            {missingOne && <span className="pill warn">il ne manque que {views[cells.findIndex((c) => c.status !== 'faite')].hero.name}</span>}
                            <small>{row.sub}</small>
                          </th>
                          {cells.map((c, i) => (
                            <td key={views[i].hero.id}>
                              <button className="cell" aria-expanded={isOpen && open.char === views[i].hero.id} onClick={() => setOpen(isOpen && open.char === views[i].hero.id ? null : { row: row.key, char: views[i].hero.id })}>
                                <Status value={c.status} text={doneText(row, c)} />
                                {c.text && <small>{c.text}</small>}
                              </button>
                            </td>
                          ))}
                        </tr>
                        {isOpen && (
                          <tr className="detail-row">
                            <td colSpan={views.length + 1}>
                              <CellDetail row={row} view={views.find((v) => v.hero.id === open.char)!} cell={cells[views.findIndex((v) => v.hero.id === open.char)]} />
                            </td>
                          </tr>
                        )}
                      </Fragment>
                    );
                  })}
                </tbody>
              </table>
            </div>
          )}
        </>
      )}
    </div>
  );
}

function CellDetail({ row, view, cell }: { row: Row; view: CharView; cell: Cell }) {
  const { world, store, update, setProgress, alone, go } = useApp();
  const id = view.hero.id;
  const who = alone ? '' : ` pour ${view.hero.name}`;
  const src = row.goal && goalSource(world, row.goal);
  const isDofus = row.goal?.kind === 'dofus';
  const dungeon = row.dungeon !== undefined ? world.dungeons.get(row.dungeon)! : undefined;

  const declare = () => {
    const label = `« ${row.label} » déclaré${who}`;
    if (dungeon) setProgress({ [id]: declareDone(view, [], [dungeon.ach[0]]).progress }, label);
    else if (row.quest !== undefined) setProgress({ [id]: finishQuest(view, row.quest).progress }, label);
    else if (isDofus) setProgress({ [id]: declareDofus(view, row.goal!.id, src).progress }, label);
    else setProgress({ [id]: declareDone(view, [], [row.goal!.id]).progress }, label);
  };
  const remove = () => {
    const label = `« ${row.label} » retiré${who}`;
    const p = view.progress;
    if (dungeon) setProgress({ [id]: { ...p, ach: p.ach.filter((a) => a !== dungeon.ach[0]) } }, label);
    else if (row.quest !== undefined) {
      const daily = { ...p.daily };
      for (const q of [row.quest, ...(view.graph.exclusive.get(row.quest) ?? [])]) delete daily[q];
      setProgress({ [id]: { ...p, daily } }, label);
    } else if (isDofus) setProgress({ [id]: undeclareDofus(view, row.goal!.id, src) }, label);
    else setProgress({ [id]: undeclareDofus(view, -1, { ach: row.goal!.id }) }, label);
  };

  const path = cell.path;
  const next = path?.remaining.find((q) => q.status === 'disponible' || q.status === 'en cours');
  const first = path?.remaining.find((q) => q.status === 'bloquée' || q.status === 'à vérifier');
  const block = path && goalBlock(view, path);
  const quest = row.quest ?? (next ? undefined : (block?.quest ?? first?.id));
  const place = row.quest !== undefined ? world.questPlace(row.quest, view.hero.classId) : dungeon ? world.dungeonPlace(dungeon.id) : next && world.questPlace(next.id, view.hero.classId);
  const extra = block && next && block.quest !== next.id ? block : undefined;
  const isGoal = row.goal && store.goals.some((g) => goalKey(g) === goalKey(row.goal!));

  return (
    <div className="stack cell-detail">
      <div className="row">
        {!alone && <Avatar id={id} />}
        <b>{row.label}</b>
        <Status value={cell.status} text={doneText(row, cell)} />
        {path && path.remaining.length > 0 && <span className="small muted">{plural(path.remaining.length, 'quête')} à faire sur {path.total}</span>}
      </div>
      {next && (
        <p>
          Prochaine quête : <b>« {world.names.quest(next.id)} »</b>
        </p>
      )}
      {cell.status !== 'faite' && quest !== undefined && (cell.status === 'bloquée' || cell.status === 'à vérifier') && (
        <div>
          <p>
            Pour commencer <b>« {world.names.quest(quest)} »</b>, il manque :
          </p>
          <MissingList items={view.questMissing(quest)} owner={`q${quest}`} chars={[id]} />
        </div>
      )}
      {extra && (
        <div>
          <p className="muted">Plus loin sur le chemin, « {world.names.quest(extra.quest)} » demandera :</p>
          <MissingList items={extra.missing} owner={`q${extra.quest}`} chars={[id]} />
        </div>
      )}
      {dungeon && cell.status === 'bloquée' && <p>Il faut être niveau {dungeon.min} pour entrer.</p>}
      {path && !path.remaining.length && path.needs.length > 0 && (
        <div>
          <p>Toutes les quêtes sont faites. Il reste à valider en jeu :</p>
          <ul className="missing">
            {path.needs.map((n) => (
              <li key={n.text}>{n.text}</li>
            ))}
          </ul>
        </div>
      )}
      {dungeon && dungeon.ach.length > 1 && (
        <div>
          <p className="small muted">Succès du donjon</p>
          <div className="row">
            {dungeon.ach.map((a) => {
              const on = view.progress.ach.includes(a);
              return (
                <button key={a} className={`chip small ${on ? 'on' : ''}`} aria-pressed={on} onClick={() => setProgress({ [id]: { ...view.progress, ach: on ? view.progress.ach.filter((x) => x !== a) : [...view.progress.ach, a].sort((x, y) => x - y) } }, 'succès modifié')}>
                  {world.names.achievement(a)}
                </button>
              );
            })}
          </div>
        </div>
      )}
      <div className="row">
        {place && cell.status !== 'faite' && (
          <>
            <TravelButton small x={place.x} y={place.y} />
            <span className="small muted">{place.label}</span>
          </>
        )}
        <span className="spacer" />
        {row.goal && cell.status !== 'faite' && !isGoal && (
          <button className="btn sm" onClick={() => (update((s) => ({ ...s, goals: [row.goal!, ...s.goals] }), 'objectif choisi'), go('objectifs'))}>
            En faire mon objectif
          </button>
        )}
        {cell.status === 'faite' ? (
          <button className="btn sm" onClick={remove}>
            {row.quest !== undefined ? 'Pas encore faite' : "Ce n'est pas encore fait"}
          </button>
        ) : (
          <button className="btn sm" onClick={declare}>
            {isDofus ? 'Je l’ai déjà' : 'Déjà fait'}
          </button>
        )}
      </div>
    </div>
  );
}

/** Niveaux de métier et alignement, à saisir directement dans le tableau. */
export function JobsBoard({ only }: { only?: string }) {
  const { views, world, setProgress, alone } = useApp();
  const list = only ? views.filter((v) => v.hero.id === only) : views;
  const jobs = world.data.jobs.filter((j) => j.gather || j.craft);
  const setJob = (v: CharView, job: number, text: string) => {
    const next = { ...v.progress.jobs };
    const n = Math.min(200, Math.max(0, Math.round(Number(text))));
    if (!text || !n) delete next[job];
    else next[job] = n;
    setProgress({ [v.hero.id]: { ...v.progress, jobs: next } }, 'niveau de métier');
  };
  return (
    <div className="table-wrap">
      <table className="t board jobs">
        {!alone && !only && (
          <thead>
            <tr>
              <th>Métier</th>
              {list.map((v) => (
                <th key={v.hero.id}>
                  <span className="heroes">
                    <Avatar id={v.hero.id} size={22} /> {v.hero.name}
                  </span>
                </th>
              ))}
            </tr>
          </thead>
        )}
        <tbody>
          {jobs.map((j) => (
            <tr key={j.id}>
              <th scope="row">{j.name}</th>
              {list.map((v) => (
                <td key={v.hero.id}>
                  <input type="number" min={0} max={200} placeholder="–" aria-label={`${j.name}, ${v.hero.name}`} value={v.progress.jobs[j.id] ?? ''} onChange={(e) => setJob(v, j.id, e.target.value)} />
                </td>
              ))}
            </tr>
          ))}
          {!only && (
            <tr>
              <th scope="row">Alignement</th>
              {list.map((v) => (
                <td key={v.hero.id}>{alignText(v)}</td>
              ))}
            </tr>
          )}
        </tbody>
      </table>
    </div>
  );
}

const alignText = (v: CharView) => {
  const { side, level, rank } = v.progress.align;
  if (side === undefined) return <span className="muted">non renseigné</span>;
  const name = ['Neutre', 'Bonta', 'Brâkmar', 'Mercenaire'][side];
  return (
    <>
      {name}
      {level !== undefined && side ? ` ${level}` : ''}
      {rank !== undefined && <small className="muted"> {v.world.names.rank(rank)}</small>}
    </>
  );
};

function AsideBoard() {
  const { views, world, setProgress, alone } = useApp();
  const name = (key: string) => {
    const [kind, id] = key.split(':');
    if (kind === 'quete') return `Quête « ${world.names.quest(Number(id))} »`;
    if (kind === 'donjon') return `Donjon : ${world.dungeons.get(Number(id))?.name ?? ''}`;
    if (kind === 'almanax') return `Almanax du ${id}`;
    return 'Récolte ou fabrication';
  };
  const keys = [...new Set(views.flatMap((v) => Object.keys(v.progress.aside)))];
  if (!keys.length) return <Empty title="Rien de côté.">Les activités marquées « Bloqué » arrivent ici.</Empty>;
  return (
    <div className="list">
      {keys.map((k) => {
        const who = views.filter((v) => v.progress.aside[k]);
        return (
          <div key={k} className="list-item static">
            <div className="grow">
              {name(k)}
              <div className="small muted">
                {who[0].progress.aside[k].reason}
                {!alone && <> · {who.map((v) => v.hero.name).join(', ')}</>}
              </div>
            </div>
            <button
              className="btn sm"
              onClick={() =>
                setProgress(
                  Object.fromEntries(
                    who.map((v) => {
                      const aside = { ...v.progress.aside };
                      delete aside[k];
                      return [v.hero.id, { ...v.progress, aside }];
                    }),
                  ),
                  'activité reprise',
                )
              }
            >
              C'est débloqué
            </button>
          </div>
        );
      })}
    </div>
  );
}

