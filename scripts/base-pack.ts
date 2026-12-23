// Usage : npx tsx scripts/base-pack.ts <dossier de sortie> <date des fichiers d'origine>
// Compresse data/game-data.json et écrit sa fiche (version, taille, empreinte SHA-256).
import { createHash } from 'node:crypto';
import { mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { gzipSync } from 'node:zlib';
import { checkBase, MANIFEST, type BaseManifest, WORLD_FORMAT } from '../src/pipeline/base';

const [out = 'out', updatedAt = new Date().toISOString()] = process.argv.slice(2);
const text = readFileSync('data/game-data.json', 'utf8');
const data = checkBase(JSON.parse(text));
const gz = gzipSync(text, { level: 9 });
const manifest: BaseManifest = {
  format: WORLD_FORMAT,
  gameVersion: data.gameVersion,
  generatedAt: data.generatedAt,
  // La date dans le nom : une base corrigée ne remplace jamais un fichier en cours de téléchargement
  file: `base-${data.gameVersion}-f${WORLD_FORMAT}-${data.generatedAt.replace(/\D/g, '').slice(0, 14)}.json.gz`,
  size: gz.length,
  sha256: createHash('sha256').update(gz).digest('hex'),
  almanaxUntil: Object.keys(data.world!.almanax).sort().at(-1)!,
  source: { tag: data.gameVersion, updatedAt },
};
mkdirSync(out, { recursive: true });
writeFileSync(join(out, manifest.file), gz);
writeFileSync(join(out, MANIFEST), `${JSON.stringify(manifest, null, 2)}\n`);
console.log(`${manifest.file} : ${(gz.length / 1e6).toFixed(2)} Mo, Almanax jusqu'au ${manifest.almanaxUntil}`);
