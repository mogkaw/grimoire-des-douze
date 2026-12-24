// Mise à jour des données du jeu : l'appli télécharge une base compacte (environ 1 Mo), déjà prête.
// En cas d'échec, à n'importe quelle étape, l'ancienne base reste en place.

import { createHash } from 'node:crypto';
import { existsSync, mkdirSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { gunzipSync } from 'node:zlib';
import type { GameData } from '../src/engine/types';
import { BASE_URL, BaseError, checkBase, checkManifest, MANIFEST, type BaseManifest } from '../src/pipeline/base';
import { writeAtomic } from './saves';

type Fetch = (url: string, init?: RequestInit) => Promise<Response>;
export type Progress = (p: { step: string; ratio: number }) => void;
export type UpdateResult = { ok: true; version: string; changed: boolean } | { ok: false; error: string };

const stampOf = (text: string) => Date.parse(/"generatedAt":"([^"]+)"/.exec(text.slice(0, 600))?.[1] ?? '') || 0;

export class BaseBox {
  readonly file: string;
  constructor(
    readonly dir: string,
    /** Base livrée avec l'appli. */
    readonly bundled: string,
    /** `net.fetch` d'Electron. Jamais le `fetch` de Node, qui ignore les certificats de Windows. */
    private readonly get: Fetch,
  ) {
    mkdirSync(dir, { recursive: true });
    this.file = join(dir, 'base.json.gz');
  }

  private downloaded(): string | null {
    if (!existsSync(this.file)) return null;
    try {
      const text = gunzipSync(readFileSync(this.file)).toString('utf8');
      checkBase(JSON.parse(text));
      return text;
    } catch {
      return null;
    }
  }

  /** La base la plus récente entre celle livrée avec l'appli et celle téléchargée. */
  load(): string | null {
    const mine = this.downloaded();
    const base = existsSync(this.bundled) ? readFileSync(this.bundled, 'utf8') : null;
    if (mine && (!base || stampOf(mine) > stampOf(base))) return mine;
    return base;
  }

  async manifest(): Promise<BaseManifest> {
    let r: Response;
    try {
      r = await this.get(`${BASE_URL}/${MANIFEST}`, { cache: 'no-store', signal: AbortSignal.timeout(15_000) });
    } catch {
      throw new BaseError('Impossible de joindre GitHub. Vérifie ta connexion à Internet.');
    }
    if (r.status === 404) throw new BaseError("Aucune base n'est encore publiée en ligne.");
    if (!r.ok) throw new BaseError(`GitHub ne répond pas correctement (erreur ${r.status}). Réessaie plus tard.`);
    return checkManifest(await r.json().catch(() => null));
  }

  async update(current: { gameVersion: string; generatedAt: string }, onProgress: Progress = () => undefined): Promise<UpdateResult> {
    try {
      onProgress({ step: 'Recherche de la dernière base', ratio: 0.05 });
      const m = await this.manifest();
      if (Date.parse(m.generatedAt) <= Date.parse(current.generatedAt)) return { ok: true, version: current.gameVersion, changed: false };
      onProgress({ step: `Téléchargement de la base Dofus ${m.gameVersion}`, ratio: 0.2 });
      let gz: Buffer;
      try {
        const r = await this.get(`${BASE_URL}/${m.file}`, { signal: AbortSignal.timeout(120_000) });
        if (!r.ok) throw new Error(String(r.status));
        gz = Buffer.from(await r.arrayBuffer());
      } catch {
        throw new BaseError("Le téléchargement s'est interrompu.");
      }
      onProgress({ step: 'Vérification du fichier', ratio: 0.8 });
      if (createHash('sha256').update(gz).digest('hex') !== m.sha256) throw new BaseError('Le fichier reçu est abîmé.');
      let data: GameData;
      try {
        data = checkBase(JSON.parse(gunzipSync(gz).toString('utf8')));
      } catch (e) {
        throw e instanceof BaseError ? e : new BaseError('Le fichier reçu est illisible.');
      }
      writeAtomic(this.file, gz);
      onProgress({ step: 'Terminé', ratio: 1 });
      return { ok: true, version: data.gameVersion, changed: true };
    } catch (e) {
      const why = e instanceof BaseError ? e.message : 'Une erreur inattendue est survenue.';
      return { ok: false, error: `${why} Rien n'a changé : l'appli garde la base actuelle (Dofus ${current.gameVersion}).` };
    }
  }
}
