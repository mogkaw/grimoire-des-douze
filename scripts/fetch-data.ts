// Télécharge la dernière version des données du jeu et reconstruit data/game-data.json.
// Utilisé par GitHub Actions avant chaque compilation de l'installateur.
import { writeFileSync, mkdirSync } from 'node:fs';
import { fetchAndNormalize } from '../src/pipeline/fetch';

const data = await fetchAndNormalize((step, ratio) => console.log(`[${Math.round(ratio * 100)} %] ${step}`));
mkdirSync('data', { recursive: true });
writeFileSync('data/game-data.json', JSON.stringify(data));
console.log(`Données Dofus ${data.gameVersion} : ${data.classes.length} classes, ${data.monsters.length} monstres.`);
