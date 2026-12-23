// GitHub Actions : faut-il reconstruire la base ? Répond « needed=true/false » à la suite du travail.
import { appendFileSync } from 'node:fs';
import { BASE_URL, MANIFEST, rebuildReason, type BaseManifest } from '../src/pipeline/base';
import { latestRelease } from '../src/pipeline/fetch';

const release = await latestRelease();
const r = await fetch(`${BASE_URL}/${MANIFEST}`, { headers: { 'User-Agent': 'grimoire-des-douze' } });
if (!r.ok && r.status !== 404) throw new Error(`Lecture de la base publiée : erreur ${r.status}`);
const published = r.ok ? ((await r.json()) as BaseManifest) : null;
const reason = process.env.FORCE === 'true' ? 'demande manuelle' : rebuildReason(published, release);
console.log(reason ? `Base à reconstruire : ${reason}.` : `Rien à faire : la base ${published!.gameVersion} est à jour.`);
if (process.env.GITHUB_OUTPUT) appendFileSync(process.env.GITHUB_OUTPUT, `needed=${!!reason}\nversion=${release.version}\nupdated=${release.updatedAt}\nreason=${reason ?? ''}\n`);
