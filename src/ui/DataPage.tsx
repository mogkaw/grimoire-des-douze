import { useState } from 'react';
import { useApp } from '../App';
import { APP_VERSION, isDesktop, loadGameData, saveTextFile } from '../platform';
import journal from '../../JOURNAL.md?raw';

export function DataPage() {
  const { data, setData } = useApp();
  const [latest, setLatest] = useState<string | null | undefined>();
  const [busy, setBusy] = useState(false);
  const [progress, setProgress] = useState<{ step: string; ratio: number } | null>(null);
  const [message, setMessage] = useState<string | null>(null);
  const [notes, setNotes] = useState('');
  const [patchVersion, setPatchVersion] = useState('');
  const [patchNotice, setPatchNotice] = useState<string | null>(null);
  const desktop = isDesktop();

  const check = async () => {
    setMessage(null);
    const v = await window.grimoire!.latestGameVersion();
    setLatest(v);
  };
  const doUpdate = async () => {
    setBusy(true);
    setMessage(null);
    try {
      const r = await window.grimoire!.updateData((p) => setProgress(p));
      if (r.ok) {
        setData(await loadGameData());
        setMessage(`Données mises à jour : Dofus ${r.version}.`);
      } else setMessage(`La mise à jour a échoué : ${r.error}`);
    } finally {
      setBusy(false);
      setProgress(null);
    }
  };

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
      "Claude, voici les notes de la mise à jour du jeu. Mets à jour le Grimoire des Douze : données, mécaniques de classes, combos et journal des erreurs et bonnes idées si nécessaire.",
      '',
      '## Notes de patch (copiées-collées)',
      '',
      notes.trim(),
      '',
    ].join('\n');
    const r = await saveTextFile(`grimoire-patch-${v.replace(/[^\w.-]+/g, '_')}.md`, content);
    setPatchNotice(
      r === 'saved'
        ? 'Fichier enregistré : donne-le à Claude dans une conversation.'
        : r === 'copied'
          ? 'Texte copié : colle-le dans une conversation avec Claude.'
          : "Impossible d'enregistrer ou de copier le texte.",
    );
  };

  return (
    <div className="stack" style={{ gap: 18 }}>
      <div>
        <h1 className="page-title">Données du jeu</h1>
        <p className="page-sub">
          Les sorts, monstres et donjons viennent des fichiers du jeu publiés par la communauté (projet dofusdude). Ils se mettent
          à jour en un clic après chaque patch d'Ankama.
        </p>
      </div>
      <div className="grid-2">
        <div className="card stack">
          <h3 style={{ margin: 0 }}>Version installée</h3>
          <div className="row">
            <span className="pill gold">Dofus {data.gameVersion}</span>
            <span className="pill">générée le {new Date(data.generatedAt).toLocaleDateString('fr-FR')}</span>
            <span className="pill">source : {data.source}</span>
          </div>
          {desktop ? (
            <>
              <div className="row">
                <button className="btn" onClick={check} disabled={busy}>
                  Vérifier la dernière version
                </button>
                <button className="btn primary" onClick={doUpdate} disabled={busy}>
                  {busy ? 'Mise à jour…' : 'Mettre à jour les données'}
                </button>
              </div>
              {latest !== undefined && (
                <div className="small">
                  {latest === null
                    ? 'Impossible de joindre GitHub pour le moment.'
                    : latest === data.gameVersion
                      ? `Tu es à jour (Dofus ${latest}).`
                      : `Nouvelle version disponible : Dofus ${latest}.`}
                </div>
              )}
              {progress && (
                <div className="stack" style={{ gap: 4 }}>
                  <div className="small muted">{progress.step}</div>
                  <div className="progress">
                    <div style={{ width: `${Math.round(progress.ratio * 100)}%` }} />
                  </div>
                </div>
              )}
              <div className="small muted">Téléchargement d'environ 250 Mo de fichiers bruts, transformés en une base de 8 Mo.</div>
            </>
          ) : (
            <div className="callout small">La mise à jour en un clic est disponible dans l'appli de bureau. Cette préversion utilise les données incluses.</div>
          )}
          {message && <div className="small">{message}</div>}
        </div>

        <div className="card stack">
          <h3 style={{ margin: 0 }}>Notes de patch pour Claude</h3>
          <div className="small muted">
            Après une mise à jour d'Ankama, colle les notes de patch ici. Le Grimoire prépare un fichier à donner à Claude, qui ajuste
            les mécaniques de classes et les combos.
          </div>
          <label className="field">
            Version du jeu concernée
            <input type="text" value={patchVersion} placeholder="ex. 3.8" onChange={(e) => setPatchVersion(e.target.value)} />
          </label>
          <textarea rows={8} value={notes} placeholder="Colle ici le texte des notes de patch…" onChange={(e) => setNotes(e.target.value)} />
          <div className="row">
            <button className="btn primary" disabled={!notes.trim()} onClick={patchFile}>
              Préparer le fichier pour Claude
            </button>
          </div>
          {patchNotice && <div className="small" style={{ color: 'var(--gold)' }}>{patchNotice}</div>}
        </div>
      </div>
      <div className="card">
        <h3>Journal des erreurs et bonnes idées</h3>
        <pre className="small" style={{ whiteSpace: 'pre-wrap', color: 'var(--text-2)', margin: 0, fontFamily: 'inherit', lineHeight: 1.55 }}>
          {journal}
        </pre>
      </div>
    </div>
  );
}
