// « Ma session » : j'ai tant de temps, voici qui joue, je fais quoi ?

import { useEffect, useMemo, useState } from 'react';
import { useApp } from '../app-context';
import { SERVEURS } from '../content/serveurs';
import type { Mood } from '../content/poids-plan';
import { goalLabel } from '../logic/goals';
import { makePlan, type Atom, type Doubt, type PlanRequest } from '../logic/planner';
import { emptyProgress, type CharView } from '../logic/progress';
import { completeActivity, extendSession, newSession, putAside, refuseActivity, spentMinutes, summarize, toggleTimer, usedMinutes, type Session, type SessionActivity, type SessionSummary } from '../logic/session';
import { exampleStore, uid } from '../store';
import { Avatar, BringList, duration, Empty, Heroes, LinkButton, longDate, plural, questUrl, TravelButton } from './common';
import { AddHeroForm } from './AddHero';

const TIMES: [number, string][] = [
  [30, '30 min'],
  [60, '1 h'],
  [90, '1 h 30'],
  [120, '2 h'],
  [180, '3 h'],
  [240, '4 h'],
];
const MOODS: { id: Mood; label: string; help: string }[] = [
  { id: 'auto', label: 'Choisis pour moi', help: 'Un mélange équilibré, avec ton objectif en priorité.' },
  { id: 'objectif', label: 'Avancer vers un objectif', help: 'Surtout les quêtes du chemin de ton objectif.' },
  { id: 'donjons', label: 'Faire des donjons', help: 'Des donjons à ton niveau, dont le succès manque encore.' },
  { id: 'kamas', label: 'Gagner des kamas', help: 'Les quêtes qui donnent le plus de kamas pour le temps passé.' },
  { id: 'metier', label: 'Monter un métier', help: 'Récoltes et recettes proches de ton niveau de métier.' },
];

export function SessionPage() {
  const { store } = useApp();
  if (!store.characters.length) return <Welcome />;
  return store.session ? <Running session={store.session} /> : <Setup />;
}

// ─── Première ouverture ──────────────────────────────────────────────────────

function Welcome() {
  const { store, data, update, go } = useApp();
  return (
    <div className="stack wide-gap">
      <div>
        <h1 className="page-title">Bienvenue dans le Grimoire des Douze</h1>
        <p className="page-sub">Dis-lui de combien de temps tu disposes et qui joue : il te propose quoi faire, dans quel ordre, et ce qu'il faut préparer.</p>
      </div>
      <div className="grid-2">
        <div className="card stack">
          <h3>Pour commencer</h3>
          <ServerField />
          <AddHeroForm onDone={() => go('equipe', 'saisie')} />
        </div>
        <div className="card stack">
          <h3>Ou découvrir avec un exemple</h3>
          <p className="muted">Un Iop Eau de niveau 185 et une équipe Huppermage, Eniripsa, Sacrieur, Forgelance. Tu pourras tout supprimer ensuite.</p>
          <div>
            <button className="btn" onClick={() => update((s) => exampleStore(s, data.classes, data.monsters))}>
              Charger l'exemple
            </button>
          </div>
          <div className="callout small">
            L'appli ne touche jamais au jeu : elle ne le lit pas, n'y clique pas et n'affiche rien par-dessus. C'est toi qui lui dis où tu en es{store.characters.length ? '' : ', en quelques clics'}.
          </div>
        </div>
      </div>
    </div>
  );
}

export function ServerField() {
  const { store, update } = useApp();
  return (
    <label className="field">
      Ton serveur
      <select value={store.settings.server ?? ''} onChange={(e) => update((s) => ({ ...s, settings: { ...s.settings, server: e.target.value || undefined } }))}>
        <option value="">Choisis ton serveur…</option>
        {SERVEURS.map((s) => (
          <option key={s.id} value={s.id}>
            {s.nom}
          </option>
        ))}
      </select>
    </label>
  );
}

// ─── Préparer une session ────────────────────────────────────────────────────

/** Personnages retenus : ceux de la dernière fois, sinon l'équipe active, sinon tous. Un seul en monocompte. */
function usePlayers(): [string[], (ids: string[]) => void] {
  const { store, update, mono } = useApp();
  const all = store.characters.map((c) => c.id);
  const team = store.teams.find((t) => t.id === store.activeTeamId)?.members ?? [];
  const last = store.choices.players.filter((id) => all.includes(id));
  let ids = last.length ? last : team.filter((id) => all.includes(id));
  if (!ids.length) ids = all;
  if (mono) ids = ids.slice(0, 1);
  // Toujours dans l'ordre de la liste : mêmes choix, même plan
  ids = all.filter((id) => ids.includes(id)).slice(0, 8);
  return [ids, (next) => update((s) => ({ ...s, choices: { ...s.choices, players: next } }))];
}

function requestOf(app: ReturnType<typeof useApp>, x: { minutes: number; mood: Mood; charIds: string[]; jobId?: number }): PlanRequest {
  return {
    minutes: x.minutes,
    mood: x.mood,
    jobId: x.jobId,
    views: x.charIds.map((id) => app.viewOf(id)).filter((v): v is CharView => !!v),
    goals: app.store.goals,
    timings: app.store.timings,
    almanax: app.store.settings.almanax,
  };
}

const isBlank = (v: CharView) => !v.progress.done.length && !v.progress.dofus.length;

function Setup() {
  const app = useApp();
  const { store, update, world, mono, alone, go, date, viewOf } = app;
  const { minutes, mood, jobId } = store.choices;
  const [players, setPlayers] = usePlayers();
  const [busy, setBusy] = useState(false);
  const set = (x: Partial<typeof store.choices>) => update((s) => ({ ...s, choices: { ...s.choices, ...x } }));
  const blank = players.map(viewOf).filter((v): v is CharView => !!v && isBlank(v));
  const alm = world.almanax(date);

  const start = () => {
    setBusy(true);
    // Laisse l'écran afficher « Je prépare ton plan… » avant le calcul
    setTimeout(() => {
      const req = requestOf(app, { minutes, mood, charIds: players, jobId });
      const plan = makePlan(req);
      update((s) => ({ ...s, session: newSession(req, plan, uid(), Date.now()) }));
      setBusy(false);
    }, 30);
  };

  return (
    <div className="stack wide-gap narrow">
      <div>
        <h1 className="page-title">On joue ?</h1>
        <p className="page-sub">
          {longDate(date)}
          {alm && store.settings.almanax && <> · Almanax : {alm.n} × {world.itemName(alm.i)}</>}
        </p>
      </div>
      {!store.settings.server && (
        <div className="callout row">
          <ServerField />
          <span className="small muted grow">Certains contenus et le nombre de personnages connectés dépendent du serveur.</span>
        </div>
      )}
      <section className="stack">
        <h2 className="ask">J'ai…</h2>
        <div className="chips">
          {TIMES.map(([m, label]) => (
            <button key={m} className={`chip ${minutes === m ? 'on' : ''}`} aria-pressed={minutes === m} onClick={() => set({ minutes: m })}>
              {label}
            </button>
          ))}
        </div>
      </section>
      {!alone && (
        <section className="stack">
          <h2 className="ask">{mono ? 'Je joue avec…' : 'Qui joue ?'}</h2>
          <div className="chips">
            {store.characters.map((c) => {
              const on = players.includes(c.id);
              return (
                <button key={c.id} className={`chip hero ${on ? 'on' : ''}`} aria-pressed={on} onClick={() => setPlayers(mono ? [c.id] : on ? (players.length > 1 ? players.filter((x) => x !== c.id) : players) : [...players, c.id].slice(0, 8))}>
                  <Avatar id={c.id} />
                  {c.name}
                </button>
              );
            })}
          </div>
          {mono && <span className="small muted">Serveur monocompte : un personnage par session.</span>}
          {!mono && store.teams.length > 1 && (
            <div className="row small">
              <span className="muted">Mes équipes :</span>
              {store.teams.map((t) => (
                <button key={t.id} className="btn sm" onClick={() => setPlayers(t.members)}>
                  {t.name}
                </button>
              ))}
            </div>
          )}
        </section>
      )}
      <section className="stack">
        <h2 className="ask">J'ai envie de…</h2>
        <div className="chips">
          {MOODS.map((m) => (
            <button key={m.id} className={`chip ${mood === m.id ? 'on' : ''}`} aria-pressed={mood === m.id} onClick={() => set({ mood: m.id })}>
              {m.label}
            </button>
          ))}
        </div>
        <span className="small muted">{MOODS.find((m) => m.id === mood)!.help}</span>
        {mood === 'metier' && <JobChoice players={players} jobId={jobId} onChange={(id) => set({ jobId: id })} />}
        {mood !== 'metier' && (
          <div className="row small">
            {store.goals.length ? (
              <>
                <span className="muted">Objectif :</span>
                <b>{goalLabel(world, store.goals[0])}</b>
              </>
            ) : (
              <span className="muted">Aucun objectif choisi : l'appli en conseille un, le plus proche pour toi.</span>
            )}
            <button className="btn sm" onClick={() => go('objectifs')}>
              {store.goals.length ? 'Changer' : 'Choisir un objectif'}
            </button>
          </div>
        )}
      </section>
      {blank.length > 0 && (
        <div className="callout row">
          <span className="grow">
            {blank.length === 1 ? `L'appli ne sait pas encore où en est ${blank[0].hero.name}` : `L'appli ne sait pas encore où en sont ${blank.map((v) => v.hero.name).join(', ')}`} : le plan peut proposer des choses déjà faites.
          </span>
          <button className="btn sm" onClick={() => go('equipe', 'saisie')}>
            Remplir en 1 minute
          </button>
        </div>
      )}
      <div>
        <button className="btn primary big" onClick={start} disabled={busy || !players.length}>
          {busy ? 'Je prépare ton plan…' : 'Préparer mon plan'}
        </button>
      </div>
    </div>
  );
}

function JobChoice({ players, jobId, onChange }: { players: string[]; jobId?: number; onChange: (id?: number) => void }) {
  const { world, viewOf } = useApp();
  const level = (j: number) => Math.max(0, ...players.map((id) => viewOf(id)?.progress.jobs[j] ?? 0));
  const jobs = world.data.jobs.filter((j) => j.gather || j.craft).map((j) => ({ ...j, level: level(j.id) }));
  return (
    <label className="field">
      Quel métier ?
      <select value={jobId ?? ''} onChange={(e) => onChange(e.target.value ? Number(e.target.value) : undefined)}>
        <option value="">Le plus avancé sous le niveau 200</option>
        {jobs.map((j) => (
          <option key={j.id} value={j.id}>
            {j.name}
            {j.level ? ` (niveau ${j.level})` : ''}
          </option>
        ))}
      </select>
    </label>
  );
}

// ─── Session en cours ────────────────────────────────────────────────────────

const REASONS = ['Il me manque un objet', 'Trop difficile pour moi', 'La quête ne se lance pas', 'Je ne trouve pas'];

function useNow(active: boolean): number {
  const [now, setNow] = useState(() => Date.now());
  useEffect(() => {
    if (!active) return;
    const t = setInterval(() => setNow(Date.now()), 1000);
    return () => clearInterval(t);
  }, [active]);
  return Math.max(now, 0);
}

function Running({ session }: { session: Session }) {
  const app = useApp();
  const { store, update, world, date, go } = app;
  const [summary, setSummary] = useState<SessionSummary | null>(null);
  const now = useNow(session.list.some((a) => a.since !== undefined));
  const views = session.charIds.map((id) => app.viewOf(id)).filter((v): v is CharView => !!v);
  const req: PlanRequest = { ...requestOf(app, session), goals: session.goals };
  const todo = session.list.filter((a) => a.state === 'todo');
  const done = session.list.filter((a) => a.state === 'done');
  const used = usedMinutes(session);
  const left = todo.reduce((n, a) => n + a.minutes, 0) + (todo.length ? session.travel : 0);
  const spare = session.minutes - used - left;

  const setSession = (fn: (s: Session) => Session, undo?: string) => update((s) => (s.session ? { ...s, session: fn(s.session) } : s), undo);

  const finish = (a: SessionActivity) => {
    const r = completeActivity(session, a.id, views, store.timings, Date.now());
    update((s) => ({ ...s, session: r.session, timings: r.timings, progress: { ...s.progress, ...r.progress } }), `${a.title}, fait`);
  };
  const refuse = (a: SessionActivity) => setSession((s) => refuseActivity(s, a.id, req), `${a.title}, pas envie`);
  const block = (a: SessionActivity, reason: string) =>
    update((s) => {
      const progress = { ...s.progress };
      for (const id of a.chars) progress[id] = putAside(progress[id] ?? emptyProgress(), a, reason, date);
      return { ...s, progress, session: s.session && refuseActivity(s.session, a.id, req) };
    }, `${a.title}, bloqué`);
  const close = () => {
    const sum = summarize(session, views, Date.now());
    setSummary(sum);
  };
  const leave = (keep?: SessionSummary) => update((s) => ({ ...s, session: undefined, history: keep && keep.activities.length ? [keep, ...s.history].slice(0, 30) : s.history }), 'fin de la session');

  if (!views.length)
    return (
      <Empty title="Les personnages de cette session n'existent plus." action="Préparer une autre session" onAction={() => leave()} />
    );
  if (summary) return <Summary summary={{ ...summary, kamas: session.kamasStart !== undefined && session.kamasEnd !== undefined ? session.kamasEnd - session.kamasStart : undefined }} onBack={() => setSummary(null)} onClose={(s) => leave(s)} />;

  return (
    <div className="stack wide-gap narrow">
      <div>
        <h1 className="page-title">Ton plan</h1>
        <p className="page-sub">
          {session.list.length ? (
            <>
              Environ {duration(used + left)} sur {duration(session.minutes)}
              {session.travel > 0 && todo.length > 0 && <>, dont {session.travel} min de trajet</>}. Les durées sont des estimations.
            </>
          ) : (
            <>Pour {duration(session.minutes)}</>
          )}
        </p>
        <div className="progress" aria-hidden>
          <div style={{ width: `${Math.min(100, (100 * used) / session.minutes)}%` }} />
        </div>
      </div>

      {session.date !== date && (
        <div className="callout row">
          <span className="grow">Cette session date du {longDate(session.date)}.</span>
          <button className="btn sm primary" onClick={close}>
            La terminer
          </button>
        </div>
      )}
      {session.suggested && !store.goals.length && (
        <div className="callout row">
          <span className="grow">
            Objectif conseillé : <b>{goalLabel(world, session.suggested)}</b>, le plus proche pour {views.length > 1 ? 'ton équipe' : 'toi'}.
          </span>
          <button className="btn sm" onClick={() => update((s) => ({ ...s, goals: [session.suggested!] }), 'objectif choisi')}>
            Garder cet objectif
          </button>
          <button className="btn sm ghost" onClick={() => go('objectifs')}>
            En choisir un autre
          </button>
        </div>
      )}

      {done.length > 0 && (
        <ul className="done-list">
          {done.map((a) => (
            <li key={a.id}>
              <span className="status done">
                <i>✓</i>
              </span>
              {a.title}
              {a.spent > 60_000 && <span className="muted small"> · {duration(a.spent / 60_000)}</span>}
            </li>
          ))}
        </ul>
      )}

      {todo.map((a, i) => (
        <ActivityCard key={a.id} activity={a} rank={done.length + i + 1} current={i === 0} now={now} onDone={() => finish(a)} onRefuse={() => refuse(a)} onBlock={(r) => block(a, r)} onTimer={() => setSession((s) => toggleTimer(s, a.id, Date.now()))} />
      ))}

      {!todo.length && (
        <Empty title={done.length ? 'Plan terminé, bien joué !' : 'Rien à te proposer pour le moment.'}>{session.notes[0] ?? 'Tu peux ajouter du temps ou regarder ton bilan.'}</Empty>
      )}

      <div className="card stack">
        <div className="row">
          {spare >= 5 && (
            <button className="btn" onClick={() => setSession((s) => extendSession(s, req), 'activités ajoutées')}>
              Il reste {duration(spare)} : compléter
            </button>
          )}
          <button className="btn" onClick={() => setSession((s) => extendSession(s, req, 30), '30 minutes ajoutées')}>
            J'ai 30 min de plus
          </button>
          <span className="spacer" />
          <button className="btn primary" onClick={close}>
            Terminer la session
          </button>
        </div>
        <KamasFields session={session} onChange={(x) => setSession((s) => ({ ...s, ...x }))} />
        {!done.length && (
          <div>
            <button className="link small" onClick={() => leave()}>
              Changer le temps, les personnages ou l'envie
            </button>
          </div>
        )}
      </div>
    </div>
  );
}

function KamasFields({ session, onChange }: { session: Session; onChange: (x: Partial<Session>) => void }) {
  const field = (key: 'kamasStart' | 'kamasEnd', label: string) => (
    <label className="field">
      {label}
      <input type="number" min={0} placeholder="facultatif" value={session[key] ?? ''} onChange={(e) => onChange({ [key]: e.target.value === '' ? undefined : Math.max(0, Number(e.target.value)) })} />
    </label>
  );
  return (
    <div className="fields">
      {field('kamasStart', 'Mes kamas au début')}
      {field('kamasEnd', 'Mes kamas à la fin')}
    </div>
  );
}

function clock(min: number) {
  const s = Math.floor(min * 60);
  return `${Math.floor(s / 60)}:${String(s % 60).padStart(2, '0')}`;
}

function ActivityCard(p: { activity: SessionActivity; rank: number; current: boolean; now: number; onDone: () => void; onRefuse: () => void; onBlock: (reason: string) => void; onTimer: () => void }) {
  const { world, store, alone, go, viewOf } = useApp();
  const a = p.activity;
  const [open, setOpen] = useState(p.current);
  const [blocking, setBlocking] = useState(false);
  const running = a.since !== undefined;
  const dungeon = a.atoms.find((x) => x.dungeon !== undefined);
  const missingSolo = a.solo && !a.solo.known;
  useEffect(() => {
    if (p.current) setOpen(true);
  }, [p.current]);

  return (
    <article className={`activity ${p.current ? 'current' : ''}`}>
      <header>
        <span className="plan-rank">{p.rank}</span>
        <div className="grow">
          <h3>{a.title}</h3>
          <p className="why">{a.why}</p>
        </div>
        <div className="time">
          <b>{running || a.spent > 0 ? clock(spentMinutes(a, Math.max(p.now, a.since ?? 0))) : `≈ ${duration(a.minutes)}`}</b>
          {(running || a.spent > 0) && <span className="small muted">sur ≈ {duration(a.minutes)}</span>}
        </div>
      </header>
      <div className="row where">
        {a.place ? (
          <>
            <TravelButton x={a.place.x} y={a.place.y} />
            <span className="small">
              {a.place.label}
              {a.place.npc && <span className="muted"> · {a.place.npc}</span>}
            </span>
          </>
        ) : (
          a.kind !== 'artisanat' && <span className="small muted">Lieu à voir en jeu</span>
        )}
        <span className="spacer" />
        <Heroes ids={a.chars} />
      </div>
      {a.doubts.length > 0 && <Doubts doubts={a.doubts} />}
      {a.bring.length > 0 && (
        <div className="need">
          <span className="small muted">À avoir sur soi</span>
          <BringList items={a.bring} chars={a.chars.length} />
        </div>
      )}
      <button className="link small" aria-expanded={open} onClick={() => setOpen(!open)}>
        {open ? 'Masquer le détail' : 'Voir le détail'}
      </button>
      {open && (
        <div className="detail">
          {a.atoms.map((x) => (
            <AtomDetail key={x.key} atom={x} titled={a.atoms.length > 1} />
          ))}
          {a.solo && a.solo.total > 0 && (
            <p className="small">
              <b>{plural(a.solo.total, 'combat')} à faire seul</b>
              {!alone && a.chars.length > 1 && <> ({a.solo.each} par personnage)</>} : compté dans la durée.
            </p>
          )}
          {missingSolo && a.solo!.total === 0 && <p className="small muted">Combats à faire seul : non renseigné pour {a.atoms.length > 1 ? 'ces quêtes' : 'cette quête'}.</p>}
          {a.kamas > 0 && <p className="small muted">Récompense de quête : environ {Math.round(a.kamas / Math.max(1, a.chars.length)).toLocaleString('fr-FR')} kamas{a.chars.length > 1 ? ' par personnage' : ''}.</p>}
        </div>
      )}
      <footer className="row">
        <button className="btn primary" onClick={p.onDone}>
          Fait
        </button>
        <button className="btn" onClick={p.onRefuse}>
          Pas envie
        </button>
        <button className="btn" onClick={() => setBlocking(!blocking)} aria-expanded={blocking}>
          Bloqué
        </button>
        <span className="spacer" />
        {dungeon && (
          <button className="btn ghost sm" onClick={() => go('combat')} title={`Simuler un combat pour ${world.dungeons.get(dungeon.dungeon!)?.name}`}>
            Ouvrir Combat
          </button>
        )}
        <button className="btn ghost sm" onClick={p.onTimer} aria-label={running ? 'Arrêter le chronomètre' : 'Lancer le chronomètre'}>
          {running ? '❚❚ Pause' : '▶ Chrono'}
        </button>
      </footer>
      {blocking && (
        <div className="blocking">
          <span className="small muted">
            Qu'est-ce qui bloque ? L'activité est mise de côté
            {a.chars.length > 1 && !alone ? ` pour ${a.chars.map((id) => viewOf(id)?.hero.name ?? store.characters.find((c) => c.id === id)?.name).join(', ')}` : ''} : tu la retrouveras dans « {alone ? 'Mon personnage' : 'Mon équipe'} ».
          </span>
          <div className="row">
            {REASONS.map((r) => (
              <button key={r} className="btn sm" onClick={() => p.onBlock(r)}>
                {r}
              </button>
            ))}
          </div>
        </div>
      )}
    </article>
  );
}

function AtomDetail({ atom, titled }: { atom: Atom; titled: boolean }) {
  const { world, viewOf } = useApp();
  const quests = [...new Set(atom.parts.map((p) => p.quest))];
  const isDungeon = atom.kind === 'donjon';
  return (
    <div className="atom">
      {titled && atom.quests[0] !== undefined && (
        <div className="row">
          <b>{isDungeon ? world.dungeons.get(atom.dungeon!)?.name : world.names.quest(atom.quests[0])}</b>
          {atom.place && <TravelButton small x={atom.place.x} y={atom.place.y} />}
          <span className="small muted">≈ {duration(atom.minutes)}</span>
        </div>
      )}
      {isDungeon && quests.length > 0 && (
        <div className="small">
          Ce passage valide :
          <ul>
            {quests.map((q) => {
              const parts = atom.parts.filter((p) => p.quest === q);
              return (
                <li key={q}>
                  « {world.names.quest(q)} »{parts.some((p) => p.finishes) ? '' : ' (une étape)'}
                  {atom.chars.length > 1 && <span className="muted"> : {parts.map((p) => viewOf(p.char)?.hero.name).join(', ')}</span>}
                </li>
              );
            })}
          </ul>
        </div>
      )}
      {atom.steps.length > 0 && (
        <ol className="steps small">
          {atom.steps.map((s, i) => (
            <li key={i}>{s}</li>
          ))}
        </ol>
      )}
      {atom.until && atom.steps.length > 0 && <p className="small muted">Arrête-toi là : la suite de la quête viendra dans une autre activité.</p>}
      {atom.until && !atom.steps.length && <p className="small">Prends seulement la quête : une autre quête en a besoin.</p>}
      {atom.kind !== 'almanax' && atom.quests.length > 0 && (
        <div className="small links">
          {atom.quests.slice(0, 4).map((q) => (
            <LinkButton key={q} url={questUrl(q)}>
              Fiche {atom.quests.length > 1 ? `« ${world.names.quest(q)} »` : 'de la quête'} (DofusDB)
            </LinkButton>
          ))}
          {atom.solo?.source.startsWith('https://') && <LinkButton url={atom.solo.source}>Guide (Dofus pour les Noobs)</LinkButton>}
        </div>
      )}
    </div>
  );
}

function Doubts({ doubts }: { doubts: Doubt[] }) {
  const { update } = useApp();
  const list = useMemo(() => {
    const m = new Map<string, Doubt[]>();
    for (const d of doubts) m.set(d.server ? d.raw : `${d.owner}|${d.raw}`, [...(m.get(d.server ? d.raw : `${d.owner}|${d.raw}`) ?? []), d]);
    return [...m.values()];
  }, [doubts]);
  return (
    <div className="doubts">
      {list.map((g) => {
        const d = g[0];
        return (
          <div key={d.owner + d.raw} className="row small">
            <span className="pill warn">à vérifier en jeu</span>
            <span className="grow">{d.text}</span>
            <button
              className="btn sm"
              onClick={() =>
                update((s) => {
                  // La réponse vaut aussi pour l'affichage du plan en cours
                  const list = s.session?.list.map((a) => ({ ...a, doubts: a.doubts.filter((x) => (d.server ? x.raw !== d.raw : x.raw !== d.raw || x.owner !== d.owner)) }));
                  const session = s.session && list ? { ...s.session, list } : s.session;
                  if (d.server) return { ...s, session, openContent: [...new Set([...s.openContent, d.raw])] };
                  const progress = { ...s.progress };
                  for (const id of g.flatMap((x) => x.chars)) {
                    const p = progress[id] ?? emptyProgress();
                    progress[id] = { ...p, confirmed: [...new Set([...p.confirmed, `${d.owner}|${d.raw}`])] };
                  }
                  return { ...s, session, progress };
                }, 'condition vérifiée')
              }
            >
              C'est bon chez moi
            </button>
          </div>
        );
      })}
    </div>
  );
}

// ─── Bilan ───────────────────────────────────────────────────────────────────

function Summary({ summary, onBack, onClose }: { summary: SessionSummary; onBack: () => void; onClose: (s: SessionSummary) => void }) {
  const { world, store, alone, update } = useApp();
  const session = store.session!;
  const names = (ids: string[]) => ids.map((id) => store.characters.find((c) => c.id === id)?.name).join(', ');
  return (
    <div className="stack wide-gap narrow">
      <div>
        <h1 className="page-title">Bilan de la session</h1>
        <p className="page-sub">{summary.activities.length ? `${plural(summary.activities.length, 'activité')} en ${summary.minutes ? 'environ ' : ''}${duration(summary.minutes)}.` : "Aucune activité n'a été marquée « Fait »."}</p>
      </div>
      {summary.dofus.map((d) => (
        <div key={d.id} className="callout gold">
          <b>{world.itemName(d.id)}</b> : toutes les quêtes sont faites{alone ? '' : ` pour ${names(d.chars)}`} !
        </div>
      ))}
      <div className="grid-2">
        <div className="card">
          <h3>Ce qui a avancé</h3>
          {summary.quests.length || summary.dungeons.length ? (
            <ul className="plain">
              {summary.quests.slice(0, 12).map((q) => (
                <li key={q.id}>
                  {world.names.quest(q.id)}
                  {!alone && summary.chars.length > 1 && <span className="muted small"> · {plural(q.chars, 'personnage')}</span>}
                </li>
              ))}
              {summary.quests.length > 12 && <li className="muted">et {summary.quests.length - 12} autres quêtes</li>}
              {summary.dungeons.map((d) => (
                <li key={`d${d}`}>Donjon : {world.dungeons.get(d)?.name}</li>
              ))}
            </ul>
          ) : (
            <p className="muted">Rien pour cette fois.</p>
          )}
        </div>
        <div className="card">
          <h3>Ce qui est débloqué</h3>
          {summary.unlocked.length ? (
            <ul className="plain">
              {summary.unlocked.slice(0, 12).map((q) => (
                <li key={q}>{world.names.quest(q)}</li>
              ))}
              {summary.unlocked.length > 12 && <li className="muted">et {summary.unlocked.length - 12} autres quêtes</li>}
            </ul>
          ) : (
            <p className="muted">Pas de nouvelle quête.</p>
          )}
        </div>
      </div>
      <div className="card stack">
        <KamasFields session={session} onChange={(x) => update((s) => (s.session ? { ...s, session: { ...s.session, ...x } } : s))} />
        {summary.kamas !== undefined && (
          <p>
            {summary.kamas >= 0 ? 'Kamas gagnés' : 'Kamas dépensés'} : <b>{Math.abs(summary.kamas).toLocaleString('fr-FR')}</b>
          </p>
        )}
      </div>
      <div className="row">
        <button className="btn primary" onClick={() => onClose(summary)}>
          Terminer
        </button>
        <button className="btn" onClick={onBack}>
          Revenir au plan
        </button>
      </div>
    </div>
  );
}
