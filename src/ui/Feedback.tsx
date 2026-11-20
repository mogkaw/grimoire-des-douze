import { useState } from 'react';
import { useApp } from '../App';
import { APP_VERSION, openExternal } from '../platform';

function copy(text: string) {
  try {
    void navigator.clipboard.writeText(text);
    return true;
  } catch {
    return false;
  }
}

export function Feedback() {
  const { data, store, update } = useApp();
  const url = store.settings.feedbackUrl;
  const [gap, setGap] = useState({ spell: '', target: '', computed: '', observed: '', crit: false, notes: '' });
  const [combo, setCombo] = useState({ classes: '', steps: '', why: '' });
  const [copied, setCopied] = useState<string | null>(null);

  const header = `Grimoire des Douze v${APP_VERSION} · données Dofus ${data.gameVersion}`;
  const gapText = [
    '[Écart de dégâts]',
    header,
    `Sort : ${gap.spell}`,
    `Cible : ${gap.target}`,
    `Dégâts calculés par le Grimoire : ${gap.computed}`,
    `Dégâts constatés en jeu : ${gap.observed}${gap.crit ? ' (coup critique)' : ''}`,
    `Remarques : ${gap.notes}`,
  ].join('\n');
  const comboText = ['[Proposition de combo]', header, `Classes : ${combo.classes}`, `Étapes : ${combo.steps}`, `Pourquoi ça marche : ${combo.why}`].join('\n');

  const doCopy = (id: string, text: string) => {
    if (copy(text)) setCopied(id);
    setTimeout(() => setCopied(null), 2500);
  };

  return (
    <div className="stack" style={{ gap: 18 }}>
      <div>
        <h1 className="page-title">Retours</h1>
        <p className="page-sub">
          Le Grimoire progresse grâce aux joueurs : signale un écart entre le calcul et le jeu, ou propose un combo. Remplis le
          champ, copie le texte, puis colle-le dans le formulaire.
        </p>
      </div>
      <div className="card row">
        <label className="field" style={{ flex: 1 }}>
          Lien du formulaire de retour (Google Form)
          <input
            type="url"
            value={url}
            placeholder="https://forms.gle/…"
            onChange={(e) => update((s) => ({ ...s, settings: { ...s.settings, feedbackUrl: e.target.value } }))}
          />
        </label>
        {/^https:\/\//.test(url) ? (
          <a
            className="btn primary"
            style={{ alignSelf: 'flex-end', textDecoration: 'none' }}
            href={url}
            target="_blank"
            rel="noopener noreferrer"
            onClick={(e) => {
              if (window.grimoire) {
                e.preventDefault();
                void openExternal(url);
              }
            }}
          >
            Ouvrir le formulaire
          </a>
        ) : (
          <button className="btn primary" style={{ alignSelf: 'flex-end' }} disabled>
            Ouvrir le formulaire
          </button>
        )}
      </div>
      <div className="grid-2">
        <div className="card stack">
          <h3 style={{ margin: 0 }}>Signaler un écart de dégâts</h3>
          <div className="fields">
            <label className="field">
              Sort
              <input type="text" value={gap.spell} onChange={(e) => setGap({ ...gap, spell: e.target.value })} />
            </label>
            <label className="field">
              Cible (monstre, grade)
              <input type="text" value={gap.target} onChange={(e) => setGap({ ...gap, target: e.target.value })} />
            </label>
            <label className="field">
              Dégâts calculés
              <input type="text" value={gap.computed} onChange={(e) => setGap({ ...gap, computed: e.target.value })} />
            </label>
            <label className="field">
              Dégâts en jeu
              <input type="text" value={gap.observed} onChange={(e) => setGap({ ...gap, observed: e.target.value })} />
            </label>
          </div>
          <label className="row small">
            <input type="checkbox" checked={gap.crit} onChange={(e) => setGap({ ...gap, crit: e.target.checked })} /> C'était un coup critique
          </label>
          <textarea rows={3} placeholder="Bonus actifs, états, placement…" value={gap.notes} onChange={(e) => setGap({ ...gap, notes: e.target.value })} />
          <button className="btn" onClick={() => doCopy('gap', gapText)}>
            {copied === 'gap' ? 'Copié !' : 'Copier le signalement'}
          </button>
        </div>
        <div className="card stack">
          <h3 style={{ margin: 0 }}>Proposer un combo</h3>
          <label className="field">
            Classes
            <input type="text" placeholder="ex. Eniripsa + Iop" value={combo.classes} onChange={(e) => setCombo({ ...combo, classes: e.target.value })} />
          </label>
          <label className="field">
            Étapes
            <textarea rows={3} placeholder="1. … 2. …" value={combo.steps} onChange={(e) => setCombo({ ...combo, steps: e.target.value })} />
          </label>
          <label className="field">
            Pourquoi ça marche
            <textarea rows={3} value={combo.why} onChange={(e) => setCombo({ ...combo, why: e.target.value })} />
          </label>
          <button className="btn" onClick={() => doCopy('combo', comboText)}>
            {copied === 'combo' ? 'Copié !' : 'Copier la proposition'}
          </button>
        </div>
      </div>
    </div>
  );
}
