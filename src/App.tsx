import { createContext, useContext, useEffect, useState } from 'react';
import type { GameData } from './engine/types';
import { APP_VERSION, loadGameData } from './platform';
import { useStore, type AppStore } from './store';
import { Home } from './ui/Home';
import { Characters } from './ui/Characters';
import { Teams } from './ui/Teams';
import { CombatPage } from './ui/Combat';
import { Rotations } from './ui/Rotations';
import { Combos } from './ui/Combos';
import { DataPage } from './ui/DataPage';
import { Feedback } from './ui/Feedback';

export type PageId = 'home' | 'chars' | 'teams' | 'combat' | 'rotations' | 'combos' | 'data' | 'feedback';

interface Ctx {
  data: GameData;
  setData: (d: GameData) => void;
  store: AppStore;
  update: (fn: (s: AppStore) => AppStore) => void;
  go: (p: PageId) => void;
}

const AppCtx = createContext<Ctx | null>(null);
export const useApp = () => {
  const c = useContext(AppCtx);
  if (!c) throw new Error('Contexte manquant');
  return c;
};

const NAV: { id: PageId; label: string; ico: string }[] = [
  { id: 'home', label: 'Accueil', ico: '◆' },
  { id: 'chars', label: 'Personnages', ico: '☺' },
  { id: 'teams', label: 'Équipes', ico: '⚑' },
  { id: 'combat', label: 'Combat', ico: '⚔' },
  { id: 'rotations', label: 'Rotations', ico: '↻' },
  { id: 'combos', label: 'Combos', ico: '✦' },
  { id: 'data', label: 'Données du jeu', ico: '⟳' },
  { id: 'feedback', label: 'Retours', ico: '✉' },
];

export function App() {
  const [data, setData] = useState<GameData | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [store, update] = useStore();
  const [page, setPage] = useState<PageId>('home');

  useEffect(() => {
    loadGameData()
      .then(setData)
      .catch((e) => setError(String(e?.message ?? e)));
  }, []);

  if (error)
    return (
      <div className="main">
        <h1 className="page-title">Impossible de charger les données du jeu</h1>
        <p className="page-sub">{error}</p>
      </div>
    );
  if (!data)
    return (
      <div className="main" style={{ display: 'grid', placeItems: 'center', height: '100%' }}>
        <div className="stack" style={{ alignItems: 'center' }}>
          <img src="assets/icon.png" width={72} height={72} alt="" />
          <div className="muted">Ouverture du grimoire…</div>
        </div>
      </div>
    );

  const ctx: Ctx = { data, setData, store, update, go: setPage };
  return (
    <AppCtx.Provider value={ctx}>
      <div className="app">
        <aside className="sidebar">
          <div className="brand">
            <img src="assets/icon.png" alt="" />
            <div className="title">
              Le Grimoire des Douze
              <small>Assistant de combat</small>
            </div>
          </div>
          {NAV.map((n) => (
            <button key={n.id} className={`nav-btn ${page === n.id ? 'active' : ''}`} onClick={() => setPage(n.id)}>
              <span className="ico">{n.ico}</span>
              {n.label}
            </button>
          ))}
          <div className="foot">
            Appli v{APP_VERSION}
            <br />
            Données du jeu {data.gameVersion}
            <br />
            Outil indépendant, non affilié à Ankama.
          </div>
        </aside>
        <main className="main">
          {page === 'home' && <Home />}
          {page === 'chars' && <Characters />}
          {page === 'teams' && <Teams />}
          {page === 'combat' && <CombatPage />}
          {page === 'rotations' && <Rotations />}
          {page === 'combos' && <Combos />}
          {page === 'data' && <DataPage />}
          {page === 'feedback' && <Feedback />}
        </main>
      </div>
    </AppCtx.Provider>
  );
}
