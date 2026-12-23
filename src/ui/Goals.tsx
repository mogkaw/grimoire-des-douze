// « Objectifs » : je choisis un but, l'appli montre le chemin qui reste à chaque personnage.

import { useMemo, useState } from 'react';
import { useApp } from '../app-context';
import { DOFUS_AU_LONG_COURS } from '../content/objectifs';
import { questLevel } from '../logic/estimates';
import { dofusGoals, goalBlock, goalKey, goalLabel, goalPath, seriesGoals, suggestGoal, type GoalPath, type GoalRef } from '../logic/goals';
import type { CharView } from '../logic/progress';
import { Avatar, Empty, LinkButton, MissingList, plural, questUrl, Status, Tabs, TravelButton } from './common';

export function GoalsPage() {
  const { store, world, update, views, go } = useApp();
  const [picking, setPicking] = useState(!store.goals.length);
  const [selected, setSelected] = useState(0);
  const goal = store.goals[Math.min(selected, store.goals.length - 1)];
  const suggested = useMemo(() => (store.goals.length ? undefined : suggestGoal(views)), [store.goals.length, views]);

  const add = (g: GoalRef) => {
    update((s) => ({ ...s, goals: [g, ...s.goals.filter((x) => goalKey(x) !== goalKey(g))] }), 'objectif choisi');
    setSelected(0);
    setPicking(false);
  };
  const first = (g: GoalRef) => add(g);
  const remove = (g: GoalRef) => {
    update((s) => ({ ...s, goals: s.goals.filter((x) => goalKey(x) !== goalKey(g)) }), 'objectif retiré');
    setSelected(0);
  };

  if (!views.length)
    return (
      <div>
        <h1 className="page-title">Objectifs</h1>
        <Empty title="Il faut d'abord un personnage." action="Ajouter un personnage" onAction={() => go('session')}>
          L'appli pourra alors te montrer le chemin qui reste jusqu'à un Dofus.
        </Empty>
      </div>
    );

  return (
    <div className="stack wide-gap">
      <div>
        <h1 className="page-title">Objectifs</h1>
        <p className="page-sub">Choisis un but : l'appli montre ce qui reste à faire, dans le bon ordre, et s'en sert pour tes sessions.</p>
      </div>
      {store.goals.length > 0 && (
        <div className="chips">
          {store.goals.map((g, i) => (
            <button key={goalKey(g)} className={`chip ${!picking && goalKey(g) === goalKey(goal) ? 'on' : ''}`} aria-pressed={!picking && goalKey(g) === goalKey(goal)} onClick={() => (setSelected(i), setPicking(false))}>
              {i === 0 && '★ '}
              {goalLabel(world, g)}
            </button>
          ))}
          <button className={`chip ${picking ? 'on' : ''}`} aria-expanded={picking} onClick={() => setPicking(!picking)}>
            + Autre objectif
          </button>
        </div>
      )}
      {picking || !goal ? (
        <>
          {suggested && (
            <div className="callout row">
              <span className="grow">
                Conseil : <b>{goalLabel(world, suggested)}</b>, le plus proche d'après ta progression.
              </span>
              <button className="btn sm primary" onClick={() => add(suggested)}>
                Choisir
              </button>
            </div>
          )}
          <Picker onPick={add} />
        </>
      ) : (
        <GoalView key={goalKey(goal)} goal={goal} main={goalKey(store.goals[0]) === goalKey(goal)} onMain={() => first(goal)} onRemove={() => remove(goal)} />
      )}
    </div>
  );
}

type Kind = 'dofus' | 'series' | 'donjons' | 'quetes';
const plain = (s: string) =>
  s
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase();

function Picker({ onPick }: { onPick: (g: GoalRef) => void }) {
  const { world, graph, views, alone } = useApp();
  const [kind, setKind] = useState<Kind>('dofus');
  const [query, setQuery] = useState('');
  const list = useMemo(() => {
    const q = plain(query.trim());
    const ok = (s: string) => !q || plain(s).includes(q);
    if (kind === 'dofus') return dofusGoals(world).filter((d) => ok(d.name)).map((d) => ({ ref: { kind: 'dofus', id: d.id } as GoalRef, label: d.name, sub: `niveau ${d.level}${DOFUS_AU_LONG_COURS[d.id] ? ' · au long cours' : ''}` }));
    if (kind === 'series') return seriesGoals({ world, graph }).flatMap((c) => c.items.filter((i) => ok(`${i.name} ${c.cat}`)).map((i) => ({ ref: { kind: 'succes', id: i.id } as GoalRef, label: i.name, sub: `${c.cat} · niveau ${i.level}` })));
    if (kind === 'donjons')
      return [...world.dungeons.values()]
        .filter((d) => d.ach.length && ok(d.name))
        .sort((a, b) => a.lvl - b.lvl || a.name.localeCompare(b.name, 'fr'))
        .map((d) => ({ ref: { kind: 'donjon', id: d.id } as GoalRef, label: d.name, sub: `niveau ${d.lvl}` }));
    if (q.length < 3) return [];
    return [...world.quests.values()]
      .filter((x) => x.rep === 0 && !x.ev && ok(x.name))
      .slice(0, 40)
      .map((x) => ({ ref: { kind: 'quete', id: x.id } as GoalRef, label: x.name, sub: `niveau ${questLevel(world, x.id)}` }));
  }, [kind, query, world, graph]);

  return (
    <section className="card stack">
      <div className="row">
        <Tabs
          value={kind}
          options={[
            ['dofus', 'Un Dofus'],
            ['series', 'Une série de quêtes'],
            ['donjons', 'Un donjon'],
            ['quetes', 'Une quête'],
          ]}
          onChange={(k) => (setKind(k), setQuery(''))}
          label="Type d'objectif"
        />
        <span className="spacer" />
        <input type="text" className="search" placeholder="Rechercher…" aria-label="Rechercher un objectif" value={query} onChange={(e) => setQuery(e.target.value)} />
      </div>
      {!list.length ? (
        <Empty title={kind === 'quetes' && query.trim().length < 3 ? 'Écris au moins 3 lettres du nom de la quête.' : 'Aucun résultat.'} />
      ) : (
        <div className="pick-grid">
          {list.map((x) => (
            <button key={goalKey(x.ref)} className="pick" onClick={() => onPick(x.ref)}>
              <b>{x.label}</b>
              <small className="muted">{x.sub}</small>
              {kind === 'dofus' && <PickState goal={x.ref} views={views} alone={alone} />}
            </button>
          ))}
        </div>
      )}
    </section>
  );
}

function PickState({ goal, views, alone }: { goal: GoalRef; views: CharView[]; alone: boolean }) {
  const paths = useMemo(() => views.map((v) => goalPath(v, goal)), [views, goal]);
  const left = paths.filter((p) => !p.done).map((p) => p.remaining.length);
  if (!left.length) return <span className="small ok-text">✓ obtenu</span>;
  const max = Math.max(...left);
  return (
    <span className="small">
      {max ? `${plural(max, 'quête')} restante${max > 1 ? 's' : ''}` : 'à valider en jeu'}
      {!alone && left.length < views.length && <span className="muted"> · {views.length - left.length}/{views.length} l'ont</span>}
    </span>
  );
}

function GoalView({ goal, main, onMain, onRemove }: { goal: GoalRef; main: boolean; onMain: () => void; onRemove: () => void }) {
  const { world, graph, views, alone, go, store, update } = useApp();
  const [all, setAll] = useState(false);
  const paths = useMemo(() => views.map((v) => ({ v, p: goalPath(v, goal) })), [views, goal]);
  const todo = paths.filter((x) => !x.p.done);
  const union = useMemo(() => {
    const ids = new Set(todo.flatMap((x) => x.p.remaining.map((q) => q.id)));
    return graph.ordered([...ids]);
  }, [todo, graph]);
  const shown = all ? union : union.slice(0, 12);

  const play = () => {
    update((s) => ({ ...s, goals: [goal, ...s.goals.filter((g) => goalKey(g) !== goalKey(goal))], choices: { ...s.choices, mood: 'objectif' } }));
    go('session');
  };

  return (
    <div className="stack wide-gap">
      <div className="row">
        <h2 className="ask grow">{goalLabel(world, goal)}</h2>
        {!main && (
          <button className="btn sm" onClick={onMain}>
            En faire l'objectif principal
          </button>
        )}
        <button className="btn sm ghost" onClick={onRemove}>
          Retirer
        </button>
        {!store.session && todo.length > 0 && goal.kind !== 'donjon' && (
          <button className="btn primary" onClick={play}>
            Avancer dessus maintenant
          </button>
        )}
      </div>

      <div className="progress-grid">
        {paths.map(({ v, p }) => (
          <Progress key={v.hero.id} view={v} path={p} />
        ))}
      </div>

      {goal.kind === 'donjon' && todo.length > 0 && <DungeonGoal id={goal.id} />}

      {union.length > 0 && (
        <section className="card stack">
          <h3>Le chemin, dans l'ordre</h3>
          <ol className="path">
            {shown.map((id) => (
              <li key={id}>
                <div className="grow">
                  <LinkButton url={questUrl(id)}>{world.names.quest(id)}</LinkButton>
                  <small className="muted"> niveau {questLevel(world, id)}</small>
                </div>
                <PathStates id={id} paths={todo} alone={alone} />
              </li>
            ))}
          </ol>
          {union.length > shown.length && (
            <button className="btn sm" onClick={() => setAll(true)}>
              Voir les {union.length - shown.length} quêtes suivantes
            </button>
          )}
          <p className="small muted">Les noms ouvrent la fiche de la quête sur DofusDB.</p>
        </section>
      )}

      <div className="grid-2">
        <Ahead paths={todo} />
        <Items paths={todo} />
      </div>
      <Dungeons paths={todo} />
      <Choices paths={todo} />
    </div>
  );
}

function PathStates({ id, paths, alone }: { id: number; paths: { v: CharView; p: GoalPath }[]; alone: boolean }) {
  const states = paths.map(({ v, p }) => ({ v, s: p.remaining.find((q) => q.id === id)?.status }));
  if (alone) return states[0]?.s ? <Status value={states[0].s} /> : null;
  return (
    <span className="path-states">
      {states.map(({ v, s }) =>
        s ? (
          <span key={v.hero.id} className="path-state" title={`${v.hero.name} : ${s}`}>
            <Avatar id={v.hero.id} size={20} />
            <Status value={s} text="" />
          </span>
        ) : null,
      )}
    </span>
  );
}

function Progress({ view, path }: { view: CharView; path: GoalPath }) {
  const { world, alone } = useApp();
  const did = Math.max(0, path.total - path.remaining.length);
  const next = path.remaining.find((q) => q.status === 'disponible' || q.status === 'en cours');
  const block = path.done ? undefined : goalBlock(view, path);
  const place = next && world.questPlace(next.id, view.hero.classId);
  return (
    <div className="card stack">
      <div className="row">
        {!alone && <Avatar id={view.hero.id} />}
        <b className="grow">{alone ? 'Ta progression' : view.hero.name}</b>
        <span className="small muted">{path.done ? '✓ fait' : path.total ? `${did}/${path.total}` : ''}</span>
      </div>
      {path.total > 0 && (
        <div className="progress" aria-hidden>
          <div style={{ width: `${path.done ? 100 : (100 * did) / path.total}%` }} />
        </div>
      )}
      {next && (
        <div className="small stack tight">
          <span>
            Prochaine quête : <b>{world.names.quest(next.id)}</b>
          </span>
          {place && (
            <span className="row">
              <TravelButton small x={place.x} y={place.y} />
              <span className="muted">{place.label}</span>
            </span>
          )}
        </div>
      )}
      {block && (
        <div className="small">
          <span className="muted">Il manque pour « {world.names.quest(block.quest)} » :</span>
          <MissingList items={block.missing} owner={`q${block.quest}`} chars={[view.hero.id]} />
        </div>
      )}
      {!path.done && path.needs.length > 0 && (
        <details className="small">
          <summary>{plural(path.needs.length, 'point')} à valider en jeu</summary>
          <ul className="missing">
            {path.needs.map((n) => (
              <li key={n.text}>{n.text}</li>
            ))}
          </ul>
        </details>
      )}
    </div>
  );
}

function DungeonGoal({ id }: { id: number }) {
  const { world } = useApp();
  const d = world.dungeons.get(id)!;
  const place = world.dungeonPlace(id);
  return (
    <section className="card stack">
      <h3>Le donjon</h3>
      <div className="row">
        {place && <TravelButton x={place.x} y={place.y} />}
        <span>
          Niveau conseillé {d.lvl}, accessible dès le niveau {d.min}.
        </span>
      </div>
      <ul className="plain small">
        {d.ach.map((a) => (
          <li key={a}>{world.names.achievement(a)}</li>
        ))}
      </ul>
    </section>
  );
}

function Ahead({ paths }: { paths: { v: CharView; p: GoalPath }[] }) {
  const { world, alone } = useApp();
  const jobs = new Map<number, { level: number; who: CharView[] }>();
  const levels = paths.filter(({ v, p }) => p.level > v.hero.level);
  for (const { v, p } of paths)
    for (const j of p.jobs) {
      if (j.ok) continue;
      const cur = jobs.get(j.id) ?? { level: 0, who: [] };
      jobs.set(j.id, { level: Math.max(cur.level, j.level), who: [...cur.who, v] });
    }
  const align = paths.filter(({ p }) => p.align && !p.align.ok);
  const names = (l: CharView[]) => (alone ? '' : ` : ${l.map((v) => v.hero.name).join(', ')}`);
  return (
    <section className="card">
      <h3>À anticiper</h3>
      {!levels.length && !jobs.size && !align.length ? (
        <p className="muted">Aucun métier, alignement ou niveau à préparer.</p>
      ) : (
        <ul className="plain">
          {levels.length > 0 && (
            <li>
              Niveau {Math.max(...levels.map((x) => x.p.level))} demandé plus loin{names(levels.map((x) => x.v))}
            </li>
          )}
          {[...jobs].map(([id, j]) => (
            <li key={id}>
              {id === 0 ? 'Un métier au choix' : (world.data.jobs.find((x) => x.id === id)?.name ?? 'Métier')} niveau {j.level}
              {names(j.who)}
            </li>
          ))}
          {align.map(({ v, p }) => (
            <li key={v.hero.id}>
              {p.align!.side === 1 ? 'Bonta' : p.align!.side === 2 ? 'Brâkmar' : 'Alignement'} niveau {p.align!.level}
              {names([v])}
              {p.align!.quests.length > 0 && <span className="muted"> ({plural(p.align!.quests.length, "quête d'alignement", "quêtes d'alignement")})</span>}
            </li>
          ))}
        </ul>
      )}
    </section>
  );
}

function Items({ paths }: { paths: { v: CharView; p: GoalPath }[] }) {
  const { world } = useApp();
  const [all, setAll] = useState(false);
  const total = new Map<number, number>();
  for (const { p } of paths) for (const i of p.items) total.set(i.id, (total.get(i.id) ?? 0) + i.n);
  const list = [...total].sort((a, b) => world.itemName(a[0]).localeCompare(world.itemName(b[0]), 'fr'));
  const shown = all ? list : list.slice(0, 14);
  return (
    <section className="card">
      <h3>Ressources à prévoir{paths.length > 1 ? ' pour toute l’équipe' : ''}</h3>
      {!list.length ? (
        <p className="muted">Rien à acheter ou à fabriquer d'après les données du jeu.</p>
      ) : (
        <>
          <ul className="bring">
            {shown.map(([id, n]) => (
              <li key={id}>
                <b>{n} ×</b> {world.itemName(id)}
              </li>
            ))}
          </ul>
          {list.length > shown.length && (
            <button className="btn sm" onClick={() => setAll(true)}>
              Voir les {list.length - shown.length} autres
            </button>
          )}
        </>
      )}
    </section>
  );
}

function Dungeons({ paths }: { paths: { v: CharView; p: GoalPath }[] }) {
  const { world, alone } = useApp();
  const m = new Map<number, { quests: Set<number>; who: Set<string> }>();
  for (const { v, p } of paths)
    for (const d of p.dungeons) {
      const cur = m.get(d.id) ?? { quests: new Set<number>(), who: new Set<string>() };
      d.quests.forEach((q) => cur.quests.add(q));
      cur.who.add(v.hero.id);
      m.set(d.id, cur);
    }
  if (!m.size) return null;
  const list = [...m].sort((a, b) => b[1].quests.size - a[1].quests.size || b[1].who.size - a[1].who.size || a[0] - b[0]);
  return (
    <section className="card">
      <h3>Donjons du chemin</h3>
      <p className="small muted">Avant d'entrer, avance toutes ces quêtes jusqu'au donjon : un seul passage les valide ensemble.</p>
      <div className="list">
        {list.map(([id, x]) => {
          const place = world.dungeonPlace(id);
          return (
            <div key={id} className="list-item static">
              <div className="grow">
                {world.dungeons.get(id)?.name}
                <div className="small muted">
                  {plural(x.quests.size, 'quête')} : {[...x.quests].slice(0, 4).map((q) => world.names.quest(q)).join(', ')}
                  {x.quests.size > 4 ? '…' : ''}
                </div>
              </div>
              {!alone && (
                <span className="heroes">
                  {[...x.who].map((w) => (
                    <Avatar key={w} id={w} size={20} />
                  ))}
                </span>
              )}
              {place && <TravelButton small x={place.x} y={place.y} />}
            </div>
          );
        })}
      </div>
    </section>
  );
}

function Choices({ paths }: { paths: { v: CharView; p: GoalPath }[] }) {
  const list = new Map(paths.flatMap(({ p }) => p.choices).map((c) => [c.options.join('|'), c]));
  if (!list.size) return null;
  return (
    <section className="card">
      <h3>Au choix sur ce chemin</h3>
      <ul className="plain small">
        {[...list.values()].map((c) => (
          <li key={c.options.join('|')}>
            {c.options.map((o, i) => (
              <span key={o}>
                {i > 0 && <em className="muted"> ou </em>}
                {i === c.picked ? <b>{o}</b> : o}
              </span>
            ))}
          </li>
        ))}
      </ul>
      <p className="small muted">En gras : la possibilité la plus courte, retenue pour le calcul.</p>
    </section>
  );
}
