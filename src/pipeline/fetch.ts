// Téléchargement des fichiers bruts du jeu depuis les releases GitHub de dofusdude.
// Utilisé SEULEMENT par GitHub Actions et par les scripts : l'appli, elle, ne télécharge que la base compacte.

import { normalize, RAW_FILES, type RawFiles } from './normalize';
import type { GameData } from '../engine/types';

const RELEASES_API = 'https://api.github.com/repos/dofusdude/dofus3-main/releases?per_page=20';

export interface ReleaseInfo {
  version: string;
  /** Date du fichier le plus récent. */
  updatedAt: string;
  assets: Record<string, string>;
}

const headers = (): Record<string, string> => {
  const token = typeof process === 'undefined' ? undefined : process.env.GITHUB_TOKEN;
  return { Accept: 'application/vnd.github+json', 'User-Agent': 'grimoire-des-douze', ...(token ? { Authorization: `Bearer ${token}` } : {}) };
};

interface ApiRelease {
  tag_name: string;
  draft: boolean;
  assets: { name: string; browser_download_url: string; updated_at: string }[];
}

/** Dernière release COMPLÈTE : certaines sont publiées avec une partie des fichiers seulement (vu sur la 3.8.3.7). */
export function pickRelease(list: ApiRelease[]): ReleaseInfo | undefined {
  for (const r of list) {
    if (r.draft) continue;
    const assets = Object.fromEntries(r.assets.map((a) => [a.name, a.browser_download_url]));
    if (!RAW_FILES.every((f) => assets[`${f}.json`])) continue;
    const used = r.assets.filter((a) => RAW_FILES.some((f) => a.name === `${f}.json`));
    return { version: r.tag_name, assets, updatedAt: used.map((a) => a.updated_at).sort().at(-1)! };
  }
  return undefined;
}

export async function latestRelease(): Promise<ReleaseInfo> {
  const r = await fetch(RELEASES_API, { headers: headers() });
  if (!r.ok) throw new Error(`GitHub a répondu ${r.status}`);
  const found = pickRelease((await r.json()) as ApiRelease[]);
  if (!found) throw new Error('Aucune release complète trouvée');
  return found;
}

export type ProgressFn = (step: string, ratio: number) => void;

async function downloadRaw(release: ReleaseInfo, onProgress?: ProgressFn): Promise<RawFiles> {
  const raw = {} as RawFiles;
  let i = 0;
  // Un fichier à la fois : plus sûr sur les connexions lentes (voir JOURNAL.md).
  for (const f of RAW_FILES) {
    onProgress?.(`Téléchargement de ${f}.json (${i + 1}/${RAW_FILES.length})`, i / (RAW_FILES.length + 1));
    const r = await fetch(release.assets[`${f}.json`], { headers: { 'User-Agent': 'grimoire-des-douze' } });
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
  const data = normalize(raw, { gameVersion: rel.version, warn: (m) => console.warn(`  ! ${m}`) });
  onProgress?.('Terminé', 1);
  return data;
}
