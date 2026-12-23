// Ce que chaque écran peut lire et modifier.

import { createContext, useContext } from 'react';
import type { GameData } from './engine/types';
import type { CharProgress } from './logic/progress';
import type { CharView } from './logic/progress';
import type { QuestGraph } from './logic/questGraph';
import type { World } from './logic/world';
import type { AppStore } from './store';

export type PageId = 'session' | 'equipe' | 'objectifs' | 'combat' | 'reglages';

export interface AppContext {
  data: GameData;
  setData: (d: GameData) => void;
  world: World;
  graph: QuestGraph;
  store: AppStore;
  update: (fn: (s: AppStore) => AppStore, undo?: string) => void;
  undo: () => void;
  undoLabel?: string;
  /** Personnages avec leur progression, prêts à être interrogés. */
  views: CharView[];
  viewOf: (id: string) => CharView | undefined;
  setProgress: (changes: Record<string, CharProgress>, undo: string) => void;
  /** Date du jour du jeu (Paris), AAAA-MM-JJ. */
  date: string;
  /** Serveur monocompte : une session ne concerne qu'un personnage. */
  mono: boolean;
  /** Un seul personnage : tout ce qui parle d'équipe est masqué. */
  alone: boolean;
  page: PageId;
  tab?: string;
  go: (p: PageId, tab?: string) => void;
}

export const AppCtx = createContext<AppContext | null>(null);
export const useApp = (): AppContext => {
  const c = useContext(AppCtx);
  if (!c) throw new Error('Contexte manquant');
  return c;
};
