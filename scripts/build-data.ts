// Usage : npm run data -- <dossier des fichiers bruts> <version du jeu>
// Les fichiers bruts viennent de https://github.com/dofusdude/dofus3-main/releases
import { readFileSync, writeFileSync, mkdirSync } from 'node:fs';
import { join } from 'node:path';
import { normalize, RAW_FILES, type RawFiles } from '../src/pipeline/normalize';

const [rawDir = 'raw', version = 'inconnue'] = process.argv.slice(2);
const raw = {} as RawFiles;
for (const f of RAW_FILES) {
  process.stdout.write(`Lecture de ${f}.json… `);
  raw[f] = JSON.parse(readFileSync(join(rawDir, `${f}.json`), 'utf8'));
  console.log('ok');
}
const data = normalize(raw, { gameVersion: version, warn: (m) => console.warn(`  ! ${m}`) });
mkdirSync('data', { recursive: true });
const json = JSON.stringify(data);
writeFileSync('data/game-data.json', json);
console.log(
  `Écrit data/game-data.json (${(json.length / 1e6).toFixed(1)} Mo) : ${data.classes.length} classes, ` +
    `${Object.keys(data.spells).length} sorts, ${data.monsters.length} monstres, ${data.dungeons.length} donjons, ${data.world!.quests.length} quêtes, ${data.world!.achievements.length} succès`,
);
