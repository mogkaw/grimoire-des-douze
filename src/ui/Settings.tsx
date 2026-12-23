// « Réglages » : serveur, données du jeu, sauvegardes et retours.

import { useEffect, useRef, useState } from 'react';
import { useApp } from '../app-context';
import { isDesktop, saveTextFile, type CopyInfo } from '../platform';
import { parseSave } from '../logic/saves';
import { exportStore, importStore } from '../store';
import { plural, Tabs } from './common';
import { DataPage } from './DataPage';
import { Feedback } from './Feedback';
import { ServerField } from './Session';

type Tab = 'general' | 'sauvegarde' | 'donnees' | 'retours';

export function SettingsPage() {
  const { tab } = useApp();
  const [cur, setCur] = useState<Tab>((['general', 'sauvegarde', 'donnees', 'retours'] as string[]).includes(tab ?? '') ? (tab as Tab) : 'general');
  return (
    <div>
      <h1 className="page-title">Réglages</h1>
      <Tabs
        value={cur}
        options={[
          ['general', 'Jeu'],
          ['sauvegarde', 'Sauvegarde'],
          ['donnees', 'Données du jeu'],
          ['retours', 'Retours'],
        ]}
        onChange={setCur}
        label="Réglages" page
      />
      {cur === 'general' && <General />}
      {cur === 'sauvegarde' && <Saves />}
      {cur === 'donnees' && <DataPage />}
      {cur === 'retours' && <Feedback />}
    </div>
  );
}

function General() {
  const { store, update, mono } = useApp();
  return (
    <div className="stack narrow">
      <div className="card stack">
        <h3>Ton serveur</h3>
        <ServerField />
        <p className="small muted">{mono ? 'Serveur monocompte : chaque session concerne un seul personnage.' : 'Sur un serveur monocompte, chaque session concerne un seul personnage.'}</p>
      </div>
      <div className="card stack">
        <h3>Plans de session</h3>
        <label className="check">
          <input type="checkbox" checked={store.settings.almanax} onChange={(e) => update((s) => ({ ...s, settings: { ...s.settings, almanax: e.target.checked } }))} />
          Proposer l'offrande de l'Almanax du jour
        </label>
        {store.openContent.length > 0 && (
          <div className="row small">
            <span className="grow">{plural(store.openContent.length, 'contenu')} du serveur marqué{store.openContent.length > 1 ? 's' : ''} « C'est bon chez moi ».</span>
            <button className="btn sm" onClick={() => update((s) => ({ ...s, openContent: [] }), 'contenus du serveur')}>
              Tout revérifier
            </button>
          </div>
        )}
        {Object.keys(store.timings).length > 0 && (
          <div className="row small">
            <span className="grow">Les durées sont corrigées d'après ton chronomètre.</span>
            <button className="btn sm" onClick={() => update((s) => ({ ...s, timings: {} }), 'durées mesurées')}>
              Revenir aux durées de départ
            </button>
          </div>
        )}
      </div>
    </div>
  );
}

function Saves() {
  const { store, update } = useApp();
  const [copies, setCopies] = useState<CopyInfo[]>([]);
  const [msg, setMsg] = useState<string | null>(null);
  const [confirm, setConfirm] = useState<string | null>(null);
  const file = useRef<HTMLInputElement>(null);
  useEffect(() => {
    void window.grimoire?.listCopies().then(setCopies);
  }, []);

  const doExport = async () => {
    const r = await saveTextFile(`grimoire-sauvegarde-${new Date().toISOString().slice(0, 10)}.json`, exportStore(store));
    setMsg(r === 'saved' ? 'Fichier enregistré.' : r === 'copied' ? 'Sauvegarde copiée : colle-la dans un fichier texte.' : null);
  };
  const doImport = async (f: File) => {
    try {
      const text = await f.text();
      const { store: next, added } = importStore(store, text);
      update(() => next);
      setMsg(added ? `${plural(added, 'personnage')} ajouté${added > 1 ? 's' : ''}, avec leur progression.` : 'Ces personnages étaient déjà là : seules les informations manquantes ont été ajoutées.');
    } catch (e) {
      setMsg((e as Error).message);
    }
  };
  const restore = async (c: CopyInfo) => {
    if (confirm !== c.name) return setConfirm(c.name);
    setConfirm(null);
    const p = parseSave(await window.grimoire!.restoreCopy(c.name));
    if (!p.ok) return setMsg("Cette copie n'a pas pu être lue. Rien n'a changé.");
    update(() => p.store);
    setMsg('Copie restaurée. Ce que tu avais juste avant a été gardé dans une autre copie.');
    setCopies(await window.grimoire!.listCopies());
  };

  return (
    <div className="stack narrow">
      <div className="card stack">
        <h3>Ta sauvegarde</h3>
        <p className="muted">
          Personnages, équipes, progression et objectifs sont enregistrés tout seuls sur ton ordinateur{isDesktop() ? ', avec 5 copies de secours' : ''}. Rien n'est envoyé sur Internet.
        </p>
        <div className="row">
          <button className="btn" onClick={doExport}>
            Exporter tout dans un fichier
          </button>
          <button className="btn" onClick={() => file.current?.click()}>
            Importer un fichier
          </button>
          {isDesktop() && (
            <button className="btn ghost" onClick={() => void window.grimoire!.openSaveFolder()}>
              Ouvrir le dossier
            </button>
          )}
          <input
            ref={file}
            type="file"
            accept=".json"
            hidden
            onChange={(e) => {
              const f = e.target.files?.[0];
              if (f) void doImport(f);
              e.target.value = '';
            }}
          />
        </div>
        {msg && (
          <p className="small gold" role="status">
            {msg}
          </p>
        )}
      </div>
      {isDesktop() && (
        <div className="card stack">
          <h3>Copies de secours</h3>
          {!copies.length ? (
            <p className="muted">La première copie sera faite dans quelques minutes.</p>
          ) : (
            <div className="list">
              {copies.map((c) => (
                <div key={c.name} className="list-item static">
                  <div className="grow">
                    {new Date(c.date).toLocaleString('fr-FR', { dateStyle: 'long', timeStyle: 'short' })}
                    <div className="small muted">{plural(c.characters, 'personnage')}</div>
                  </div>
                  <button className="btn sm" onClick={() => void restore(c)} onBlur={() => setConfirm(null)}>
                    {confirm === c.name ? 'Confirmer : revenir à cette copie' : 'Restaurer'}
                  </button>
                </div>
              ))}
            </div>
          )}
        </div>
      )}
    </div>
  );
}
