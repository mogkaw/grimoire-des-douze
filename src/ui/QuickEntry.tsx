// Saisie rapide : niveau, Dofus obtenus et dernière quête faite. L'appli en déduit le reste.
// Un prérequis « au choix » n'est jamais deviné : la question est posée.

import { useMemo, useState } from 'react';
import { useApp } from '../app-context';
import { GRANDES_SERIES } from '../content/series';
import { dofusGoals, goalPath, goalSource, seriesGoals } from '../logic/goals';
import { answerChoice, CharView, copyProgress, declareAlignment, declareDofus, declareDone, openQuestions, rankIn, undeclare, undeclareDofus, type DeclareResult } from '../logic/progress';
import { AddHeroForm } from './AddHero';
import { JobsBoard } from './Board';
import { Avatar, plural } from './common';

export function QuickEntry({ onDone }: { onDone: () => void }) {
  const { views, alone, setProgress, update, store, go } = useApp();
  const [id, setId] = useState(views.find((v) => !v.progress.done.length)?.hero.id ?? views[0].hero.id);
  const [msg, setMsg] = useState<string | null>(null);
  const [adding, setAdding] = useState(false);
  const view = views.find((v) => v.hero.id === id) ?? views[0];
  const done = view.progress.done.length;

  const apply = (r: DeclareResult, label: string) => {
    setProgress({ [view.hero.id]: r.progress }, label);
    setMsg(r.added.length > 1 ? `${r.added.length} quêtes marquées faites d'un coup.` : null);
  };
  const setLevel = (text: string) => {
    const level = Math.min(200, Math.max(1, Math.round(Number(text)) || 1));
    update((s) => ({ ...s, characters: s.characters.map((c) => (c.id === view.hero.id ? { ...c, stats: { ...c.stats, level } } : c)) }));
  };

  return (
    <div className="stack wide-gap narrow">
      <p className="page-sub">Indique seulement ce que tu as de plus avancé : tout ce qui est obligatoire avant est coché pour toi.</p>
      <div className="chips">
        {!alone &&
          views.map((v) => (
            <button key={v.hero.id} className={`chip hero ${v.hero.id === view.hero.id ? 'on' : ''}`} aria-pressed={v.hero.id === view.hero.id} onClick={() => (setId(v.hero.id), setMsg(null))}>
              <Avatar id={v.hero.id} />
              {v.hero.name}
              {v.progress.done.length > 0 && <span className="muted small">✓</span>}
            </button>
          ))}
        <button className="chip" aria-expanded={adding} onClick={() => setAdding(!adding)}>
          + Ajouter un personnage
        </button>
      </div>
      {adding && (
        <div className="card">
          <AddHeroForm onDone={(x) => (setAdding(false), setId(x))} />
        </div>
      )}
      <div className="entry-count">
        {done ? (
          <>
            <b>{plural(done, 'quête')}</b> {done > 1 ? 'connues comme faites' : 'connue comme faite'}
          </>
        ) : (
          'Aucune quête renseignée pour le moment'
        )}
        {alone ? '' : ` pour ${view.hero.name}`}. {msg && <span className="gold">{msg}</span>}
      </div>

      <Questions view={view} apply={apply} />

      <section className="card stack">
        <h3>1. Le personnage</h3>
        <div className="fields">
          <label className="field">
            Niveau
            <input type="number" min={1} max={200} value={store.characters.find((c) => c.id === view.hero.id)!.stats.level} onChange={(e) => setLevel(e.target.value)} />
          </label>
          <label className="field">
            Abonné ?
            <select value={view.progress.subscriber === undefined ? '' : view.progress.subscriber ? '1' : '0'} onChange={(e) => setProgress({ [view.hero.id]: { ...view.progress, subscriber: e.target.value === '' ? undefined : e.target.value === '1' } }, 'abonnement')}>
              <option value="">Non précisé</option>
              <option value="1">Oui</option>
              <option value="0">Non</option>
            </select>
          </label>
          <Alignment view={view} apply={apply} />
        </div>
      </section>

      <DofusPicker view={view} apply={apply} />
      <SeriesPicker key={view.hero.id} view={view} apply={apply} />

      <details className="card">
        <summary>4. Niveaux de métier</summary>
        <JobsBoard only={view.hero.id} />
      </details>

      <Copy view={view} />
      <div className="row">
        <button className="btn primary" onClick={() => go('session')}>
          C'est bon, passer à ma session
        </button>
        <button className="btn" onClick={onDone}>
          Voir la progression
        </button>
      </div>
    </div>
  );
}

type Apply = (r: DeclareResult, label: string) => void;

function Alignment({ view, apply }: { view: CharView; apply: Apply }) {
  const { side, level, rank } = view.progress.align;
  const ranks = view.world.data.alignRanks;
  const [text, setText] = useState<string | null>(null);
  const order = rank === undefined ? undefined : ranks[rank]?.order;
  // Les ordres du camp choisi, nommés par leur premier rang
  const orders = Object.values(ranks).filter((r) => r.min === 20 && (side === 1 ? r.order >= 2 && r.order <= 4 : side === 2 ? r.order >= 6 && r.order <= 8 : false));
  const set = (s: number | undefined, l: number | undefined, o: number | undefined) => apply(declareAlignment(view, s, s ? (l ?? 0) : undefined, s ? rankIn(view.world, o, l ?? 0) : undefined), 'alignement');
  return (
    <>
      <label className="field">
        Alignement
        <select value={side ?? ''} onChange={(e) => set(e.target.value === '' ? undefined : Number(e.target.value), level, undefined)}>
          <option value="">Non précisé</option>
          <option value="0">Neutre</option>
          <option value="1">Bonta</option>
          <option value="2">Brâkmar</option>
        </select>
      </label>
      {!!side && (
        <label className="field">
          Niveau d'alignement
          <input
            type="number"
            min={0}
            max={100}
            value={text ?? level ?? 0}
            onChange={(e) => setText(e.target.value)}
            onBlur={() => {
              if (text === null) return;
              set(side, Math.min(100, Math.max(0, Math.round(Number(text) || 0))), order);
              setText(null);
            }}
            onKeyDown={(e) => e.key === 'Enter' && e.currentTarget.blur()}
          />
        </label>
      )}
      {!!side && (level ?? 0) >= 20 && (
        <label className="field">
          Ordre
          <select value={order ?? ''} onChange={(e) => set(side, level, e.target.value === '' ? undefined : Number(e.target.value))}>
            <option value="">Non précisé</option>
            {orders.map((o) => (
              <option key={o.order} value={o.order}>
                {o.name}
              </option>
            ))}
          </select>
        </label>
      )}
    </>
  );
}

function DofusPicker({ view, apply }: { view: CharView; apply: Apply }) {
  const { world } = view;
  return (
    <section className="card stack">
      <h3>2. Les Dofus déjà obtenus</h3>
      <div className="chips">
        {dofusGoals(world).map((d) => {
          const src = goalSource(world, { kind: 'dofus', id: d.id });
          const on = goalPath(view, { kind: 'dofus', id: d.id }).done;
          return (
            <button
              key={d.id}
              className={`chip ${on ? 'on' : ''}`}
              aria-pressed={on}
              onClick={() => (on ? apply({ progress: undeclareDofus(view, d.id, src), added: [], questions: [] }, `${d.name} retiré`) : apply(declareDofus(view, d.id, src), `${d.name} obtenu`))}
            >
              {on && '✓ '}
              {d.name}
            </button>
          );
        })}
      </div>
    </section>
  );
}

function SeriesPicker({ view, apply }: { view: CharView; apply: Apply }) {
  const { world, graph } = view;
  const cats = useMemo(() => {
    const all = seriesGoals({ world, graph }).map((c) => ({
      cat: c.cat,
      items: c.items.map((i) => ({ ...i, quests: i.quests.filter((q) => !view.neverFor(q)) })).filter((i) => i.quests.length && Math.min(...i.quests.map((q) => world.quests.get(q)!.lmin)) <= view.hero.level),
    }));
    return all.filter((c) => c.items.length);
  }, [world, graph, view]);
  const rank = (c: string) => (GRANDES_SERIES.includes(c) ? GRANDES_SERIES.indexOf(c) : 99);
  const big = cats.filter((c) => rank(c.cat) < 99).sort((a, b) => rank(a.cat) - rank(b.cat));
  const small = cats.filter((c) => rank(c.cat) === 99);
  const line = (c: (typeof cats)[number]) => <Series key={c.cat} cat={c} view={view} apply={apply} />;
  return (
    <section className="card stack">
      <h3>3. La dernière quête faite dans les grandes séries</h3>
      <p className="small muted">Ouvre seulement les régions que tu as jouées.</p>
      {big.map(line)}
      {small.length > 0 && (
        <details>
          <summary>Autres régions</summary>
          <div className="stack">{small.map(line)}</div>
        </details>
      )}
    </section>
  );
}

function Series({ cat, view, apply }: { cat: { cat: string; items: { id: number; name: string; level: number; quests: number[] }[] }; view: CharView; apply: Apply }) {
  const { world } = view;
  const [ask, setAsk] = useState<{ serie: number; quests: number[] } | null>(null);
  const isDone = (q: number) => view.quest(q) === 'done';
  const quests = [...new Set(cat.items.flatMap((i) => i.quests))];
  const n = quests.filter(isDone).length;

  const choose = (serie: (typeof cat.items)[number], value: string) => {
    if (value === 'rien') {
      let v = view;
      for (const q of serie.quests) v = new CharView(v.graph, v.hero, undeclare(v, q), v.opts);
      setAsk(null);
      return apply({ progress: v.progress, added: [], questions: [] }, `« ${serie.name} » effacée`);
    }
    if (value === 'tout') {
      setAsk(null);
      return apply(declareDone(view, serie.quests), `« ${serie.name} » finie`);
    }
    const last = Number(value);
    const r = declareDone(view, [last]);
    apply(r, `« ${world.names.quest(last)} » faite`);
    // Les quêtes placées avant dans la liste mais pas obligatoires : on demande, on ne devine pas
    const others = serie.quests.slice(0, serie.quests.indexOf(last)).filter((q) => !r.progress.done.includes(q));
    setAsk(others.length ? { serie: serie.id, quests: others } : null);
  };

  return (
    <details className="series">
      <summary>
        <span className="grow">{cat.cat}</span>
        <span className="small muted">
          {n}/{quests.length}
        </span>
      </summary>
      <div className="stack">
        {cat.items.map((s) => {
          const last = [...s.quests].reverse().find(isDone);
          const complete = s.quests.every(isDone);
          return (
            <div key={s.id}>
              <label className="field series-line">
                <span>
                  {s.name} <span className="muted">· niveau {s.level}</span>
                </span>
                <select value={complete ? 'tout' : (last ?? '')} onChange={(e) => choose(s, e.target.value)}>
                  <option value="" disabled>
                    Dernière quête faite…
                  </option>
                  {last !== undefined && <option value="rien">Aucune (effacer)</option>}
                  {s.quests.map((q) => (
                    <option key={q} value={q}>
                      {world.names.quest(q)}
                    </option>
                  ))}
                  <option value="tout">Toute la série</option>
                </select>
              </label>
              {ask?.serie === s.id && (
                <div className="callout row small">
                  <span className="grow">
                    {ask.quests.length === 1 ? `« ${world.names.quest(ask.quests[0])} » n'est pas obligatoire avant celle-ci. Faite aussi ?` : `${ask.quests.length} quêtes placées avant ne sont pas obligatoires. Faites aussi ?`}
                  </span>
                  <button className="btn sm" onClick={() => (apply(declareDone(view, ask.quests), 'quêtes précédentes'), setAsk(null))}>
                    Oui
                  </button>
                  <button className="btn sm" onClick={() => setAsk(null)}>
                    Non
                  </button>
                </div>
              )}
            </div>
          );
        })}
      </div>
    </details>
  );
}

function Questions({ view, apply }: { view: CharView; apply: Apply }) {
  const list = useMemo(() => openQuestions(view), [view]);
  if (!list.length) return null;
  const q = list[0];
  return (
    <section className="card stack question">
      <div className="row">
        <h3 className="grow">{list.length > 1 ? `${list.length} questions` : 'Une question'}</h3>
        {list.length > 1 && <span className="small muted">1 sur {list.length}</span>}
      </div>
      <p>
        Pour faire <b>« {q.owner} »</b>, {q.only ? 'il fallait ceci. Tu confirmes ?' : 'il fallait une de ces quêtes. Laquelle as-tu faite ?'}
      </p>
      <div className="stack">
        {q.options.map((o) => (
          <button key={o.label} className={`btn answer ${q.only ? 'primary' : ''}`} onClick={() => apply(answerChoice(view, q, o), 'réponse')}>
            {o.label}
          </button>
        ))}
        <button className="btn answer ghost" onClick={() => apply(answerChoice(view, q, null), 'réponse')}>
          Je ne sais plus
        </button>
      </div>
    </section>
  );
}

function Copy({ view }: { view: CharView }) {
  const { views, setProgress, alone } = useApp();
  const others = views.filter((v) => v.hero.id !== view.hero.id);
  const [picked, setPicked] = useState<string[] | null>(null);
  const [result, setResult] = useState<string | null>(null);
  if (alone || !others.length || !view.progress.done.length) return null;
  const chosen = (picked ?? others.filter((v) => !v.progress.done.length).map((v) => v.hero.id)).filter((x) => x !== view.hero.id);
  const copy = () => {
    const changes: Record<string, CharView['progress']> = {};
    let skipped = 0;
    for (const v of others.filter((x) => chosen.includes(x.hero.id))) {
      const r = copyProgress(view, v);
      changes[v.hero.id] = r.progress;
      skipped = Math.max(skipped, r.skipped);
    }
    setProgress(changes, `copie de ${view.hero.name}`);
    setResult(`Copié vers ${plural(chosen.length, 'personnage')}.${skipped ? ` ${plural(skipped, 'quête')} laissée${skipped > 1 ? 's' : ''} de côté : autre classe, autre camp ou niveau trop bas.` : ''}`);
  };
  return (
    <section className="card stack">
      <h3>5. Copier cette progression vers mes autres personnages</h3>
      <div className="chips">
        {others.map((v) => {
          const on = chosen.includes(v.hero.id);
          return (
            <button key={v.hero.id} className={`chip hero ${on ? 'on' : ''}`} aria-pressed={on} onClick={() => setPicked(on ? chosen.filter((x) => x !== v.hero.id) : [...chosen, v.hero.id])}>
              <Avatar id={v.hero.id} />
              {v.hero.name}
            </button>
          );
        })}
      </div>
      <div className="row">
        <button className="btn" disabled={!chosen.length} onClick={copy}>
          Copier vers {plural(chosen.length, 'personnage')}
        </button>
        {result && <span className="small gold">{result}</span>}
      </div>
    </section>
  );
}
