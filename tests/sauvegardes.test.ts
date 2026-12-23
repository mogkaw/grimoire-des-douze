import { mkdtempSync, readdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import v1Text from './fixtures/sauvegarde-v0.1.0.json?raw';
import { copiesToKeep, SaveBox } from '../electron/saves';
import { emptyProgress } from '../src/logic/progress';
import { mergeImport, parseSave, SAVE_VERSION, writeSave } from '../src/logic/saves';
import { defaultStore, type AppStore } from '../src/logic/state';

const MIN = 60_000;
const T0 = Date.parse('2026-12-20T10:00:00Z');
const NOW = new Date('2026-12-24T12:00:00Z');
const v1 = JSON.parse(v1Text);
const full = (): AppStore => {
  const p = parseSave(v1Text);
  if (!p.ok) throw new Error('v1');
  const id = p.store.characters[0].id;
  return { ...p.store, progress: { [id]: { ...emptyProgress(), done: [1, 2, 3], dofus: [737], jobs: { 2: 60 } } }, goals: [{ kind: 'dofus', id: 694 }], openContent: ['Sc=842'] };
};

let dir: string;
beforeEach(() => (dir = mkdtempSync(join(tmpdir(), 'grimoire-'))));
afterEach(() => rmSync(dir, { recursive: true, force: true }));

describe('reprise de la v0.1.0', () => {
  it("ouvre une vraie sauvegarde de la v0.1.0 sans perte", () => {
    const p = parseSave(v1Text);
    expect(p.ok).toBe(true);
    if (!p.ok) return;
    expect(p.store.characters).toEqual(v1.characters);
    expect(p.store.teams).toEqual(v1.teams);
    expect(p.store.scene).toEqual(v1.scene);
    expect(p.store.activeTeamId).toBe(v1.activeTeamId);
    expect(p.store.settings).toMatchObject(v1.settings);
  });

  it("ouvre aussi un fichier exporté par la v0.1.0", () => {
    const p = parseSave(JSON.stringify({ format: 'grimoire-des-douze', version: 1, characters: v1.characters, teams: v1.teams }));
    expect(p.ok && p.store.characters).toEqual(v1.characters);
  });
});

describe('format de sauvegarde', () => {
  it("l'export contient toute la progression et se réimporte à l'identique", () => {
    const s = full();
    const text = writeSave(s, '0.2.0', NOW);
    expect(JSON.parse(text).version).toBe(SAVE_VERSION);
    const p = parseSave(text);
    expect(p.ok && p.store).toEqual(s);
    const m = mergeImport(defaultStore(), text);
    expect(m.added).toBe(s.characters.length);
    expect(m.store.progress).toEqual(s.progress);
    expect(m.store.goals).toEqual(s.goals);
  });

  it('un import n’écrase jamais un personnage déjà là', () => {
    const s = full();
    const id = s.characters[0].id;
    const newer = { ...s, progress: { ...s.progress, [id]: { ...s.progress[id], done: [1, 2, 3, 4] } } };
    expect(mergeImport(newer, writeSave(s, '0.2.0', NOW)).store.progress[id].done).toEqual([1, 2, 3, 4]);
  });

  it('refuse un fichier étranger, abîmé ou trop récent', () => {
    expect(parseSave('{"a":1}')).toMatchObject({ ok: false });
    expect(parseSave('{"format":"grimoire')).toMatchObject({ ok: false, reason: 'abimee' });
    expect(parseSave(writeSave(full(), '9', NOW).replace(`"version":${SAVE_VERSION}`, '"version":99'))).toMatchObject({ ok: false, reason: 'trop-recente' });
  });
});

describe('fichier de sauvegarde', () => {
  const text = (n: number) => writeSave({ ...full(), choices: { ...defaultStore().choices, minutes: n } }, '0.2.0', NOW);

  it('une sauvegarde abîmée est restaurée depuis une copie, et le fichier abîmé est gardé', () => {
    const box = new SaveBox(dir);
    box.save(text(30), T0);
    box.save(text(60), T0 + 11 * MIN); // copie de « 30 »
    box.save(text(90), T0 + 22 * MIN); // copie de « 60 »
    writeFileSync(box.file, text(90).slice(0, 200)); // coupure de courant
    const r = new SaveBox(dir).load(T0 + 30 * MIN);
    expect(r.restoredFrom).toBeDefined();
    const p = parseSave(r.text);
    expect(p.ok && p.store.choices.minutes).toBe(60);
    expect(p.ok && p.store.progress).toEqual(full().progress);
    expect(readdirSync(dir).some((f) => f.startsWith('abimee-'))).toBe(true);
    expect(parseSave(readFileSync(box.file, 'utf8')).ok).toBe(true);
  });

  it('saute une copie abîmée et prend la suivante', () => {
    const box = new SaveBox(dir);
    box.save(text(30), T0);
    box.save(text(60), T0 + 11 * MIN);
    box.save(text(90), T0 + 22 * MIN);
    writeFileSync(box.file, '');
    writeFileSync(join(box.copies, box.list()[0].name), 'xxx');
    const p = parseSave(new SaveBox(dir).load(T0 + 30 * MIN).text);
    expect(p.ok && p.store.choices.minutes).toBe(30);
  });

  it('sans copie lisible, le dit au lieu de repartir de zéro en silence', () => {
    const box = new SaveBox(dir);
    writeFileSync(box.file, 'illisible');
    expect(new SaveBox(dir).load(T0)).toEqual({ text: null, problem: 'perdue' });
  });

  it("n'écrit jamais un contenu illisible et ne laisse pas de fichier temporaire", () => {
    const box = new SaveBox(dir);
    expect(box.save(text(30), T0)).toBe(true);
    expect(box.save('n’importe quoi', T0 + 1)).toBe(false);
    expect(parseSave(readFileSync(box.file, 'utf8')).ok).toBe(true);
    expect(readdirSync(dir).sort()).toEqual(['copies', 'sauvegarde.json']);
  });

  it('ne garde pas deux fois la même copie après une reprise', () => {
    const box = new SaveBox(dir);
    box.save(text(30), T0);
    box.save(text(60), T0 + 11 * MIN);
    writeFileSync(box.file, 'abîmé');
    const again = new SaveBox(dir);
    again.load(T0 + 30 * MIN);
    again.save(text(90), T0 + 31 * MIN);
    expect(again.list()).toHaveLength(1);
  });

  it('garde au plus 5 copies, dont des jours précédents', () => {
    const box = new SaveBox(dir);
    for (let d = 0; d < 6; d++) for (let i = 0; i < 6; i++) box.save(text(30 + i), T0 + d * 1440 * MIN + i * 15 * MIN);
    const l = box.list();
    expect(l.length).toBe(5);
    expect(new Set(l.map((c) => c.date.slice(0, 10))).size).toBeGreaterThanOrEqual(3);
    expect(copiesToKeep([]).length).toBe(0);
  });

  it("restaurer une copie garde d'abord l'état actuel", () => {
    const box = new SaveBox(dir);
    box.save(text(30), T0);
    box.save(text(60), T0 + 11 * MIN);
    const back = parseSave(box.restore(box.list()[0].name, T0 + 12 * MIN));
    expect(back.ok && back.store.choices.minutes).toBe(30);
    const kept = parseSave(readFileSync(join(box.copies, box.list()[0].name), 'utf8'));
    expect(kept.ok && kept.store.choices.minutes).toBe(60);
    expect(box.restore('../sauvegarde.json')).toBeNull();
  });

  it("ne touche pas à la sauvegarde d'une version plus récente", () => {
    const box = new SaveBox(dir);
    const recent = text(30).replace(`"version":${SAVE_VERSION}`, '"version":99');
    writeFileSync(box.file, recent);
    const again = new SaveBox(dir);
    expect(again.load(T0).problem).toBe('trop-recente');
    expect(again.save(text(60), T0)).toBe(false);
    expect(readFileSync(box.file, 'utf8')).toBe(recent);
  });
});
