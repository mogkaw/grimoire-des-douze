// La base compacte : le seul fichier que l'appli télécharge.
// Elle est construite par GitHub Actions (.github/workflows/donnees.yml) et publiée dans une release à part.

import type { GameData } from '../engine/types';

/** À augmenter quand la forme de la base change : l'appli refuse une base trop récente pour elle. */
export const WORLD_FORMAT = 1;

/** Étiquette fixe de la release de données. Ce n'est jamais une version de l'appli. */
export const BASE_TAG = 'donnees';
export const BASE_URL = `https://github.com/mogkaw/grimoire-des-douze/releases/download/${BASE_TAG}`;
export const MANIFEST = 'manifest.json';

export interface BaseManifest {
  /** Format de la base : une appli trop ancienne sait qu'elle ne peut pas la lire. */
  format: number;
  gameVersion: string;
  generatedAt: string;
  file: string;
  size: number;
  sha256: string;
  /** Dernier jour d'Almanax compris dans la base. */
  almanaxUntil: string;
  /** Release d'origine et date de ses fichiers. */
  source: { tag: string; updatedAt: string };
}

export class BaseError extends Error {}

/** Vérifie la fiche publiée avant de télécharger quoi que ce soit. */
export function checkManifest(x: unknown): BaseManifest {
  const m = x as Partial<BaseManifest> | null;
  if (!m || typeof m !== 'object' || typeof m.gameVersion !== 'string' || typeof m.format !== 'number') throw new BaseError('La fiche de la base est illisible.');
  if (m.format > WORLD_FORMAT) throw new BaseError("Cette base demande une version plus récente de l'appli. Mets d'abord l'appli à jour.");
  if (typeof m.file !== 'string' || !/^base-[\w.-]+\.json\.gz$/.test(m.file) || !/^[0-9a-f]{64}$/.test(m.sha256 ?? '')) throw new BaseError('La fiche de la base est incomplète.');
  return m as BaseManifest;
}

/** Contrôle minimal d'une base : mieux vaut garder l'ancienne qu'en installer une à moitié vide. */
export function checkBase(d: unknown): GameData {
  const g = d as Partial<GameData> | null;
  const w = g?.world;
  if (!g || !Array.isArray(g.classes) || g.classes.length < 20 || !Array.isArray(g.monsters) || g.monsters.length < 4000) throw new BaseError('Il manque des classes ou des monstres dans la base.');
  if (!w || w.format !== WORLD_FORMAT || w.quests.length < 1500 || w.achievements.length < 500 || w.dungeons.length < 150) throw new BaseError('Il manque des quêtes, des succès ou des donjons dans la base.');
  if (Object.keys(w.almanax).length < 30) throw new BaseError("Il manque l'Almanax dans la base.");
  return g as GameData;
}

/** Faut-il reconstruire la base ? */
export function rebuildReason(published: BaseManifest | null, release: { version: string; updatedAt: string }): string | null {
  if (!published) return 'aucune base publiée';
  if (published.format !== WORLD_FORMAT) return `nouveau format (${published.format} → ${WORLD_FORMAT})`;
  if (published.gameVersion !== release.version) return `nouvelle version du jeu (${published.gameVersion} → ${release.version})`;
  if (published.source.updatedAt < release.updatedAt) return 'fichiers corrigés pour la même version du jeu';
  return null;
}
