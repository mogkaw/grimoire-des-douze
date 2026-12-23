// Fichier de sauvegarde, dans le dossier de l'appli.
//   sauvegardes/sauvegarde.json      la sauvegarde
//   sauvegardes/copies/              5 copies de secours
//   sauvegardes/abimee-….json        une sauvegarde illisible est gardée ici, jamais effacée en silence
// L'écriture passe par un fichier temporaire puis un renommage : une coupure de courant ne peut pas couper la sauvegarde en deux.

import { closeSync, copyFileSync, existsSync, fsyncSync, mkdirSync, openSync, readdirSync, readFileSync, renameSync, rmSync, statSync, writeSync } from 'node:fs';
import { join } from 'node:path';
import { parseSave } from '../src/logic/saves';

export const COPIES = 5;
/** Délai minimal entre deux copies de secours. */
export const COPY_EVERY = 10 * 60_000;

export interface LoadedSave {
  text: string | null;
  /** Date de la copie utilisée, si la sauvegarde principale était abîmée. */
  restoredFrom?: string;
  /** « perdue » : abîmée et aucune copie lisible. « trop-recente » : écrite par une appli plus récente, l'appli n'y touche pas. */
  problem?: 'perdue' | 'trop-recente';
}
export interface CopyInfo {
  name: string;
  date: string;
  characters: number;
}

const COPY_RE = /^sauvegarde-(\d+)\.json$/;

/** Copies à garder : les 3 plus récentes, puis une par jour plus ancien, puis les suivantes. */
export function copiesToKeep(times: number[]): number[] {
  const all = [...times].sort((a, b) => b - a);
  const keep = all.slice(0, 3);
  const day = (t: number) => new Date(t).toISOString().slice(0, 10);
  const days = new Set(keep.map(day));
  for (const t of all.slice(3)) {
    if (keep.length >= COPIES) break;
    if (days.has(day(t))) continue;
    days.add(day(t));
    keep.push(t);
  }
  for (const t of all.slice(3)) if (keep.length < COPIES && !keep.includes(t)) keep.push(t);
  return keep.sort((a, b) => b - a);
}

/** Écrit un fichier entier ou rien. */
export function writeAtomic(path: string, content: string | Uint8Array): void {
  const tmp = `${path}.tmp`;
  const fd = openSync(tmp, 'w');
  try {
    const buf = typeof content === 'string' ? Buffer.from(content, 'utf8') : content;
    let at = 0;
    while (at < buf.length) at += writeSync(fd, buf, at);
    fsyncSync(fd);
  } finally {
    closeSync(fd);
  }
  renameSync(tmp, path);
}

export class SaveBox {
  readonly file: string;
  readonly copies: string;
  private locked = false;

  constructor(readonly dir: string) {
    this.file = join(dir, 'sauvegarde.json');
    this.copies = join(dir, 'copies');
    mkdirSync(this.copies, { recursive: true });
  }

  private times(): number[] {
    return readdirSync(this.copies)
      .map((n) => Number(COPY_RE.exec(n)?.[1]))
      .filter((t) => t > 0)
      .sort((a, b) => b - a);
  }
  private copyPath = (t: number) => join(this.copies, `sauvegarde-${t}.json`);

  private read(path: string): string | null {
    try {
      return readFileSync(path, 'utf8');
    } catch {
      return null;
    }
  }

  load(now = Date.now()): LoadedSave {
    const text = this.read(this.file);
    const p = parseSave(text);
    if (p.ok) {
      if (now - (this.times()[0] ?? 0) >= COPY_EVERY) this.backup(now);
      return { text };
    }
    if (p.reason === 'trop-recente') {
      this.locked = true;
      return { text: null, problem: 'trop-recente' };
    }
    const present = existsSync(this.file);
    if (present) renameSync(this.file, join(this.dir, `abimee-${now}.json`));
    for (const t of this.times()) {
      const copy = this.read(this.copyPath(t));
      if (!parseSave(copy).ok) continue;
      writeAtomic(this.file, copy!);
      return { text: copy, restoredFrom: new Date(t).toISOString() };
    }
    return present ? { text: null, problem: 'perdue' } : { text: null };
  }

  /** Enregistre. Refuse un contenu illisible : une mauvaise écriture ne remplace jamais une bonne sauvegarde. */
  save(text: string, now = Date.now()): boolean {
    if (this.locked || !parseSave(text).ok) return false;
    const last = this.times()[0] ?? 0;
    if (existsSync(this.file) && now - last >= COPY_EVERY) this.backup(now);
    writeAtomic(this.file, text);
    return true;
  }

  private backup(now: number): void {
    const text = this.read(this.file);
    if (!parseSave(text).ok) return;
    // Une copie identique à la dernière prendrait la place d'une plus ancienne, utile
    const last = this.times()[0];
    if (last && this.read(this.copyPath(last)) === text) return;
    copyFileSync(this.file, this.copyPath(now));
    const all = this.times();
    const keep = new Set(copiesToKeep(all));
    for (const t of all) if (!keep.has(t)) rmSync(this.copyPath(t), { force: true });
  }

  list(): CopyInfo[] {
    return this.times().flatMap((t) => {
      const p = parseSave(this.read(this.copyPath(t)));
      return p.ok ? [{ name: `sauvegarde-${t}.json`, date: new Date(t).toISOString(), characters: p.store.characters.length }] : [];
    });
  }

  /** Reprend une copie. L'état actuel est copié d'abord : on peut toujours revenir en arrière. */
  restore(name: string, now = Date.now()): string | null {
    if (this.locked || !COPY_RE.test(name)) return null;
    const text = this.read(join(this.copies, name));
    if (!parseSave(text).ok) return null;
    if (existsSync(this.file)) this.backup(now);
    writeAtomic(this.file, text!);
    return text;
  }

  size(): number {
    return existsSync(this.file) ? statSync(this.file).size : 0;
  }
}
