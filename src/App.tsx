import { useCallback, useEffect, useMemo, useState } from 'react';
import { AppCtx, type AppContext, type PageId } from './app-context';
import { serveur } from './content/serveurs';
import type { GameData } from './engine/types';
import { CharView, emptyProgress, parisDate, provenOpen } from './logic/progress';
import { QuestGraph } from './logic/questGraph';
import { World } from './logic/world';
import { APP_VERSION, isDesktop, loadGameData } from './platform';
import { loadStore, useStore, type Loaded } from './store';
import { SessionPage } from './ui/Session';
import { TeamPage } from './ui/Team';
import { GoalsPage } from './ui/Goals';
import { CombatTabs } from './ui/CombatTabs';
import { SettingsPage } from './ui/Settings';

const NAV: { id: PageId; label: string; alone?: string; ico: string }[] = [
  { id: 'session', label: 'Ma session', ico: '▶' },
  { id: 'equipe', label: 'Mon équipe', alone: 'Mon personnage', ico: '☺' },
  { id: 'objectifs', label: 'Objectifs', ico: '◎' },
  { id: 'combat', label: 'Combat', ico: '⚔' },
  { id: 'reglages', label: 'Réglages', ico: '⚙' },
];

export function App() {
  const [data, setData] = useState<GameData | null>(null);
  const [loaded, setLoaded] = useState<Loaded | null>(null);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    Promise.all([loadGameData(), loadStore()])
      .then(([d, s]) => {
        setData(d);
        setLoaded(s);
      })
      .catch((e) => setError(String(e?.message ?? e)));
  }, []);

  if (error)
    return (
      <div className="main">
        <h1 className="page-title">L'appli n'a pas pu démarrer</h1>
        <p className="page-sub">{error}</p>
      </div>
    );
  if (!data || !loaded)
    return (
      <div className="main opening">
        <img src="assets/icon.png" width={72} height={72} alt="" />
        <div className="muted">Ouverture du grimoire…</div>
      </div>
    );
  if (!data.world)
    return (
      <div className="main">
        <h1 className="page-title">Données du jeu trop anciennes</h1>
        <p className="page-sub">Réinstalle la dernière version de l'appli : tes personnages et ta progression seront conservés.</p>
      </div>
    );
  return <Shell data={data} setData={setData} loaded={loaded} />;
}

/** Date du jeu, qui change à minuit même si l'appli reste ouverte. */
function useGameDate(): string {
  const [date, setDate] = useState(() => parisDate());
  useEffect(() => {
    const t = setInterval(() => setDate(parisDate()), 30_000);
    return () => clearInterval(t);
  }, []);
  return date;
}

/** Version du jeu dont la base est prête en ligne, si elle est plus récente. Sans connexion, rien ne s'affiche. */
function useNewerData(data: GameData): string | null {
  const [found, setFound] = useState<{ version: string; generatedAt: string } | null>(null);
  useEffect(() => {
    if (!isDesktop()) return;
    window.grimoire!.latestData().then(
      (r) => r.ok && setFound(r),
      () => undefined,
    );
  }, []);
  return found && Date.parse(found.generatedAt) > Date.parse(data.generatedAt) ? found.version : null;
}

function Shell({ data, setData, loaded }: { data: GameData; setData: (d: GameData) => void; loaded: Loaded }) {
  const { store, update, undo, undoLabel } = useStore(loaded);
  const [where, setWhere] = useState<{ page: PageId; tab?: string; n: number }>({ page: 'session', n: 0 });
  const [notice, setNotice] = useState(loaded.notice);
  const date = useGameDate();
  const newer = useNewerData(data);
  const [later, setLater] = useState(false);
  const server = serveur(store.settings.server);

  const { world, graph } = useMemo(() => {
    const w = new World(data.world!, data);
    return { world: w, graph: new QuestGraph(w) };
  }, [data]);

  const open = useMemo(() => new Set([...store.openContent, ...provenOpen(world, Object.values(store.progress))]), [world, store.openContent, store.progress]);
  const views = useMemo(
    () =>
      store.characters.map(
        (c) => new CharView(graph, { id: c.id, name: c.name, classId: c.classId, level: c.stats.level }, store.progress[c.id] ?? emptyProgress(), { date, serverType: server?.type ?? 0, open }),
      ),
    [graph, store.characters, store.progress, date, server, open],
  );

  const go = useCallback((page: PageId, tab?: string) => {
    setWhere((w) => ({ page, tab, n: w.n + 1 }));
    document.querySelector('.main')?.scrollTo(0, 0);
  }, []);

  const ctx: AppContext = {
    data,
    setData,
    world,
    graph,
    store,
    update,
    undo,
    undoLabel,
    views,
    viewOf: (id) => views.find((v) => v.hero.id === id),
    setProgress: (changes, label) => update((s) => ({ ...s, progress: { ...s.progress, ...changes } }), label),
    date,
    mono: !!server?.mono,
    alone: store.characters.length <= 1,
    page: where.page,
    tab: where.tab,
    go,
  };

  return (
    <AppCtx.Provider value={ctx}>
      <div className="app">
        <aside className="sidebar">
          <div className="brand">
            <img src="assets/icon.png" alt="" />
            <div className="title">
              Le Grimoire des Douze
              <small>Copilote de session</small>
            </div>
          </div>
          <nav>
            {NAV.map((n) => (
              <button key={n.id} className={`nav-btn ${where.page === n.id ? 'active' : ''}`} aria-current={where.page === n.id ? 'page' : undefined} onClick={() => go(n.id)}>
                <span className="ico">{n.ico}</span>
                <span className="txt">{ctx.alone && n.alone ? n.alone : n.label}</span>
              </button>
            ))}
          </nav>
          <div className="foot">
            {undoLabel && (
              <button className="btn sm undo" onClick={undo} title={`Annuler : ${undoLabel}`}>
                ↶ Annuler : {undoLabel}
              </button>
            )}
            <div className="versions">
              Appli v{APP_VERSION}
              <br />
              Données du jeu {data.gameVersion}
              <br />
              Outil indépendant, non affilié à Ankama.
            </div>
          </div>
        </aside>
        <main className="main">
          {notice && (
            <div className="callout notice" role="status">
              <span>{notice}</span>
              <button className="btn sm" onClick={() => setNotice(undefined)}>
                Compris
              </button>
            </div>
          )}
          {newer && !later && where.page !== 'reglages' && (
            <div className="callout notice" role="status">
              <span>Les données de Dofus {newer} sont prêtes. La mise à jour prend quelques secondes.</span>
              <span className="row">
                <button className="btn sm primary" onClick={() => go('reglages', 'donnees')}>
                  Voir
                </button>
                <button className="btn sm" onClick={() => setLater(true)}>
                  Plus tard
                </button>
              </span>
            </div>
          )}
          {where.page === 'session' && <SessionPage />}
          {where.page === 'equipe' && <TeamPage key={where.n} />}
          {where.page === 'objectifs' && <GoalsPage key={where.n} />}
          {where.page === 'combat' && <CombatTabs key={where.n} />}
          {where.page === 'reglages' && <SettingsPage key={where.n} />}
        </main>
      </div>
    </AppCtx.Provider>
  );
}
