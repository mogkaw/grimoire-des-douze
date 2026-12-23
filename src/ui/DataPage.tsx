// Données du jeu : version installée, mise à jour en un clic, notes de patch à transmettre à Claude.

import { useState } from 'react';
import { useApp } from '../app-context';
import { APP_VERSION, isDesktop, loadGameData, openExternal, saveTextFile } from '../platform';
import journal from '../../JOURNAL.md?raw';

/** Télécharge la dernière base publiée. En cas d'échec, l'ancienne reste en place. */
export function useBaseUpdate() {
  const { data, setData } = useApp();
  const [progress, setProgress] = useState<{ step: string; ratio: number } | null>(null);
  const [message, setMessage] = useState<string | null>(null);
  const run = async () => {
    setMessage(null);
    setProgress({ step: 'Recherche de la dernière version…', ratio: 0 });
    try {
      const r = await window.grimoire!.updateData({ gameVersion: data.gameVersion, generatedAt: data.generatedAt }, setProgress);
      if (!r.ok) setMessage(r.error);
      else if (!r.changed) setMessage(`Tu as déjà la dernière version : Dofus ${r.version}.`);
      else {
        setData(await loadGameData());
        setMessage(`Données mises à jour : Dofus ${r.version}.`);
      }
    } catch {
      setMessage("La mise à jour a échoué. L'appli garde les données actuelles.");
    } finally {
      setProgress(null);
    }
  };
  return { progress, message, run };
}

export function DataPage() {
  const { data } = useApp();
  const { progress, message, run } = useBaseUpdate();
  const [notes, setNotes] = useState('');
  const [patchVersion, setPatchVersion] = useState('');
  const [patchNotice, setPatchNotice] = useState<string | null>(null);

  const patchFile = async () => {
    const v = patchVersion.trim() || 'inconnue';
    const content = [
      `# Notes de patch Dofus ${v} — pour la mise à jour du Grimoire des Douze`,
      '',
      `- Version de l'appli : ${APP_VERSION}`,
      `- Données installées : Dofus ${data.gameVersion} (générées le ${new Date(data.generatedAt).toLocaleDateString('fr-FR')})`,
      `- Fichier préparé le : ${new Date().toLocaleString('fr-FR')}`,
      '',
      '## Demande',
      '',
      'patch : voici les notes de la mise à jour du jeu. Suis le raccourci « patch » de CLAUDE.md : données, contenu et tests, puis résume ce qui change.',
      '',
      '## Notes de patch (copiées-collées)',
      '',
      notes.trim(),
      '',
    ].join('\n');
    const r = await saveTextFile(`grimoire-patch-${v.replace(/[^\w.-]+/g, '_')}.md`, content);
    setPatchNotice(r === 'saved' ? 'Fichier enregistré : donne-le à Claude dans une conversation.' : r === 'copied' ? 'Texte copié : colle-le dans une conversation avec Claude.' : null);
  };

  return (
    <div className="stack wide-gap">
      <div className="grid-2">
        <div className="card stack">
          <h3>Version installée</h3>
          <div className="row">
            <span className="pill gold">Dofus {data.gameVersion}</span>
            <span className="small muted">préparée le {new Date(data.generatedAt).toLocaleDateString('fr-FR')}</span>
          </div>
          {isDesktop() ? (
            <>
              <div>
                <button className="btn primary" onClick={() => void run()} disabled={!!progress}>
                  {progress ? 'Mise à jour…' : 'Mettre à jour les données'}
                </button>
              </div>
              {progress && (
                <div className="stack tight">
                  <div className="small muted">{progress.step}</div>
                  <div className="progress">
                    <div style={{ width: `${Math.round(progress.ratio * 100)}%` }} />
                  </div>
                </div>
              )}
            </>
          ) : (
            <div className="callout small">La mise à jour en un clic est disponible dans l'appli de bureau.</div>
          )}
          {message && (
            <p className="small gold" role="status">
              {message}
            </p>
          )}
          <p className="small muted">
            Données préparées par la communauté :{' '}
            <button className="link" onClick={() => void openExternal('https://github.com/dofusdude')}>
              projet dofusdude
            </button>
            . Dofus, ses noms et ses textes appartiennent à Ankama.
          </p>
        </div>
        <div className="card stack">
          <h3>Notes de patch pour Claude</h3>
          <p className="small muted">Après une mise à jour d'Ankama, copie toi-même les notes de patch et colle-les ici. L'appli prépare un fichier à donner à Claude.</p>
          <label className="field">
            Version du jeu concernée
            <input type="text" value={patchVersion} placeholder="ex. 3.9" onChange={(e) => setPatchVersion(e.target.value)} />
          </label>
          <textarea rows={6} aria-label="Notes de patch" value={notes} placeholder="Colle ici le texte des notes de patch…" onChange={(e) => setNotes(e.target.value)} />
          <div>
            <button className="btn" disabled={!notes.trim()} onClick={() => void patchFile()}>
              Préparer le fichier
            </button>
          </div>
          {patchNotice && <p className="small gold">{patchNotice}</p>}
        </div>
      </div>
      <details className="card">
        <summary>Journal du projet : choix, erreurs et bonnes idées</summary>
        <pre className="journal small">{journal}</pre>
      </details>
    </div>
  );
}
