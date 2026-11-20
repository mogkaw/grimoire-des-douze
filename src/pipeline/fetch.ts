// Téléchargement des fichiers bruts du jeu depuis les releases GitHub de dofusdude.
// Utilisé par GitHub Actions (script fetch-raw) et par l'appli de bureau (bouton de mise à jour).

import { normalize, RAW_FILES, type RawFiles } from './normalize';
import type { GameData } from '../engine/types';

export const RELEASES_API = 'https://api.github.com/repos/dofusdude/dofus3-main/releases/latest';

export interface ReleaseInfo {
  version: string;
  assets: Record<string, string>;
}

export async function latestRelease(): Promise<ReleaseInfo> {
  const r = await fetch(RELEASES_API, { headers: { Accept: 'application/vnd.github+json', 'User-Agent': 'grimoire-des-douze' } });
  if (!r.ok) throw new Error(`GitHub a répondu ${r.status}`);
  const j = (await r.json()) as { tag_name: string; assets: { name: string; browser_download_url: string }[] };
  const assets: Record<string, string> = {};
  for (const a of j.assets) assets[a.name] = a.browser_download_url;
  return { version: j.tag_name, assets };
}

export type ProgressFn = (step: string, ratio: number) => void;

export async function downloadRaw(release: ReleaseInfo, onProgress?: ProgressFn): Promise<RawFiles> {
  const raw = {} as RawFiles;
  let i = 0;
  // Un fichier à la fois : plus sûr sur les connexions lentes (voir JOURNAL.md).
  for (const f of RAW_FILES) {
    const url = release.assets[`${f}.json`];
    if (!url) throw new Error(`Fichier ${f}.json absent de la release ${release.version}`);
    onProgress?.(`Téléchargement de ${f}.json (${i + 1}/${RAW_FILES.length})`, i / (RAW_FILES.length + 1));
    const r = await fetch(url, { headers: { 'User-Agent': 'grimoire-des-douze' } });
    if (!r.ok) throw new Error(`Téléchargement de ${f}.json : erreur ${r.status}`);
    raw[f] = JSON.parse(await r.text());
    i++;
  }
  return raw;
}

export async function fetchAndNormalize(onProgress?: ProgressFn): Promise<GameData> {
  onProgress?.('Recherche de la dernière version du jeu', 0);
  const rel = await latestRelease();
  const raw = await downloadRaw(rel, onProgress);
  onProgress?.('Construction de la base du Grimoire', RAW_FILES.length / (RAW_FILES.length + 1));
  const data = normalize(raw, { gameVersion: rel.version });
  onProgress?.('Terminé', 1);
  return data;
}
