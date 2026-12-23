// Lance l'appli avec un profil d'essai (dossier .profil-test), jamais avec les vraies sauvegardes.
import { spawn } from 'node:child_process';
import { mkdirSync } from 'node:fs';
import { resolve } from 'node:path';
import electron from 'electron';

const dir = resolve(process.env.GRIMOIRE_PROFIL ?? '.profil-test');
mkdirSync(dir, { recursive: true });
console.log(`Profil d'essai : ${dir}`);
// --user-data-dir vaut avant même que l'appli démarre : une appli qui plante au lancement ne touche pas aux vraies sauvegardes
spawn(electron, ['.', `--user-data-dir=${dir}`, ...process.argv.slice(2)], { stdio: 'inherit', env: { ...process.env, GRIMOIRE_PROFIL: dir } }).on('exit', (c) => process.exit(c ?? 0));
