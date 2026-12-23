// Tout ce que l'appli garde d'un lancement à l'autre.

import { makeBoard, type Board, type Cell } from '../engine/grid';
import type { Character, Team } from '../engine/types';
import type { Mood } from '../content/poids-plan';
import type { Timings } from './estimates';
import type { GoalRef } from './goals';
import type { CharProgress } from './progress';
import type { Session, SessionSummary } from './session';

export interface SceneAlly {
  charId: string;
  cell: Cell;
}
export interface SceneEnemy {
  uid: string;
  monsterId: number;
  grade: number;
  cell: Cell;
}
export interface Scene {
  board: Board;
  allies: SceneAlly[];
  enemies: SceneEnemy[];
  dungeonId?: number;
}

export interface Settings {
  feedbackUrl: string;
  beamWidth: number;
  /** Serveur choisi (src/content/serveurs.ts). */
  server?: string;
  /** Proposer l'offrande d'Almanax du jour dans les plans. */
  almanax: boolean;
}

/** Derniers choix de « Ma session », pour retrouver son plan en trois clics. */
export interface SessionChoices {
  minutes: number;
  mood: Mood;
  players: string[];
  jobId?: number;
}

export interface AppStore {
  characters: Character[];
  teams: Team[];
  activeTeamId?: string;
  scene: Scene;
  settings: Settings;
  progress: Record<string, CharProgress>;
  goals: GoalRef[];
  /** Contenus du serveur que le joueur a confirmés ouverts. */
  openContent: string[];
  timings: Timings;
  choices: SessionChoices;
  session?: Session;
  /** Bilans des dernières sessions. */
  history: SessionSummary[];
}

export const defaultStore = (): AppStore => ({
  characters: [],
  teams: [],
  scene: { board: makeBoard(15, 15), allies: [], enemies: [] },
  settings: { feedbackUrl: '', beamWidth: 80, almanax: true },
  progress: {},
  goals: [],
  openContent: [],
  timings: {},
  choices: { minutes: 90, mood: 'auto', players: [] },
  history: [],
});
