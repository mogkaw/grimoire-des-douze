import { createHash } from 'node:crypto';
import { mkdtempSync, readFileSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { gzipSync } from 'node:zlib';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { BaseBox } from '../electron/base-update';
import { BASE_TAG, BASE_URL, checkBase, checkManifest, rebuildReason, WORLD_FORMAT, type BaseManifest } from '../src/pipeline/base';
import { pickRelease } from '../src/pipeline/fetch';
import { RAW_FILES } from '../src/pipeline/normalize';
import { D } from './aide';

const BUNDLED = 'data/game-data.json';
const current = { gameVersion: D.gameVersion, generatedAt: D.generatedAt };
const fresh = { ...D, gameVersion: '9.9.9.9', generatedAt: new Date(Date.parse(D.generatedAt) + 86_400_000).toISOString() };
const gz = gzipSync(JSON.stringify(fresh), { level: 1 });
const manifest = (more: Partial<BaseManifest> = {}): BaseManifest => ({
  format: WORLD_FORMAT,
  gameVersion: '9.9.9.9',
  generatedAt: fresh.generatedAt,
  file: 'base-9.9.9.9-f1.json.gz',
  size: gz.length,
  sha256: createHash('sha256').update(gz).digest('hex'),
  almanaxUntil: '2027-12-31',
  source: { tag: '9.9.9.9', updatedAt: fresh.generatedAt },
  ...more,
});
const net = (m: unknown, body: Uint8Array | number = gz) => async (url: string) => {
  if (url.endsWith('manifest.json')) return typeof m === 'number' ? new Response('', { status: m }) : new Response(JSON.stringify(m));
  return typeof body === 'number' ? new Response('', { status: body }) : new Response(body as BodyInit);
};

let dir: string;
beforeEach(() => (dir = mkdtempSync(join(tmpdir(), 'grimoire-base-'))));
afterEach(() => rmSync(dir, { recursive: true, force: true }));

describe('mise à jour des données', () => {
  it("télécharge et utilise la nouvelle base", async () => {
    const box = new BaseBox(dir, BUNDLED, net(manifest()));
    expect(await box.update(current)).toEqual({ ok: true, version: '9.9.9.9', changed: true });
    expect(JSON.parse(box.load()!).gameVersion).toBe('9.9.9.9');
  });

  it("en cas d'échec, garde l'ancienne base et affiche un message clair", async () => {
    const cases: [string, unknown, (Uint8Array | number)?][] = [
      ['pas encore publiée', 404],
      ['panne de GitHub', 503],
      ['fiche illisible', { a: 1 }],
      ['fichier absent', manifest(), 404],
      ['fichier abîmé', manifest({ sha256: '0'.repeat(64) })],
      ['base à moitié vide', manifest({ sha256: createHash('sha256').update(gzipSync('{"classes":[]}')).digest('hex') }), gzipSync('{"classes":[]}')],
      ['base trop récente pour cette appli', manifest({ format: WORLD_FORMAT + 1 })],
    ];
    for (const [name, m, body] of cases) {
      const box = new BaseBox(dir, BUNDLED, net(m, body ?? gz));
      const r = await box.update(current);
      expect(r.ok, name).toBe(false);
      if (!r.ok) expect(r.error, name).toContain("l'appli garde la base actuelle");
      expect(JSON.parse(box.load()!).gameVersion, name).toBe(D.gameVersion);
    }
    const off = new BaseBox(dir, BUNDLED, async () => Promise.reject(new Error('hors ligne')));
    expect(await off.update(current)).toMatchObject({ ok: false, error: expect.stringContaining('connexion') });
  });

  it('ne retélécharge pas une base déjà installée', async () => {
    const box = new BaseBox(dir, BUNDLED, net(manifest({ generatedAt: D.generatedAt }), 500));
    expect(await box.update(current)).toMatchObject({ ok: true, changed: false });
  });
});

describe('construction dans GitHub Actions', () => {
  it('la base livrée est complète', () => expect(() => checkBase(D)).not.toThrow());

  it("reconstruit seulement quand il le faut", () => {
    const m = manifest();
    const rel = { version: m.source.tag, updatedAt: m.source.updatedAt };
    expect(rebuildReason(m, rel)).toBeNull();
    expect(rebuildReason(null, rel)).toBeTruthy();
    expect(rebuildReason(m, { ...rel, version: '10.0.0.0' })).toContain('nouvelle version');
    expect(rebuildReason(m, { ...rel, updatedAt: '2099-01-01T00:00:00Z' })).toContain('corrigés');
    expect(() => checkManifest(m)).not.toThrow();
  });

  it('ignore une release du jeu incomplète', () => {
    const rel = (tag: string, files: readonly string[]) => ({ tag_name: tag, draft: false, assets: files.map((f) => ({ name: `${f}.json`, browser_download_url: `https://x/${tag}/${f}`, updated_at: '2026-12-15T00:00:00Z' })) });
    expect(pickRelease([rel('3.8.5', RAW_FILES.slice(0, 15)), rel('3.8.4', RAW_FILES)])?.version).toBe('3.8.4');
    expect(pickRelease([rel('3.8.5', [])])).toBeUndefined();
  });

  it("la release de données n'est jamais « latest », sinon l'appli la prendrait pour une mise à jour", () => {
    const yml = readFileSync('.github/workflows/donnees.yml', 'utf8');
    expect(BASE_URL.endsWith(`/${BASE_TAG}`)).toBe(true);
    expect(yml).toContain('--latest=false');
    expect(yml).toContain('--prerelease');
    expect(/^v\d/.test(BASE_TAG)).toBe(false);
  });
});
