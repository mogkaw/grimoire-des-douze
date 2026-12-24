// Petits éléments communs à tous les écrans.

import { useState, type ReactNode } from 'react';
import { useApp } from '../app-context';
import { describeLeaf, type Missing } from '../logic/criteria';
import type { Bring } from '../logic/planner';
import type { CellStatus } from '../logic/goals';
import { emptyProgress } from '../logic/progress';
import { travelCommand } from '../logic/world';
import { copyText, openExternal } from '../platform';
import { ClassIcon, classColors, hasClassIcon } from './ClassIcon';
import { initials } from './format';

/** Pastille d'un personnage : pictogramme de sa classe, et un numéro si plusieurs personnages ont la même classe. */
export function Avatar({ id, size = 26 }: { id: string; size?: number }) {
  const { store, data } = useApp();
  const c = store.characters.find((x) => x.id === id);
  if (!c) return null;
  const same = store.characters.filter((x) => x.classId === c.classId);
  const cls = data.classes.find((x) => x.id === c.classId)?.name;
  return (
    <span className="avatar" title={cls && cls !== c.name ? `${c.name} · ${cls}` : c.name} style={{ width: size, height: size, fontSize: size * 0.4, ...classColors(c.classId) }}>
      {hasClassIcon(c.classId) ? <ClassIcon classId={c.classId} size={Math.round(size * 0.66)} /> : initials(c.name)}
      {same.length > 1 && <b className="twin">{same.indexOf(c) + 1}</b>}
    </span>
  );
}

export function Heroes({ ids }: { ids: string[] }) {
  const { store, alone } = useApp();
  if (alone) return null;
  const everyone = ids.length === store.characters.length && ids.length > 2;
  return (
    <span className="heroes">
      {ids.map((id) => (
        <Avatar key={id} id={id} />
      ))}
      <span className="small">{everyone ? 'Toute l’équipe' : ids.map((id) => store.characters.find((c) => c.id === id)?.name).join(', ')}</span>
    </span>
  );
}

/** Copie « /travel x,y ». C'est le joueur qui le colle dans le jeu. */
export function TravelButton({ x, y, small }: { x: number; y: number; small?: boolean }) {
  const [state, setState] = useState<'' | 'ok' | 'non'>('');
  const text = travelCommand({ x, y });
  return (
    <button
      className={`btn travel ${small ? 'sm' : ''}`}
      title="Copie ce texte : tu n'as plus qu'à le coller dans le chat du jeu"
      onClick={async () => {
        setState((await copyText(text)) ? 'ok' : 'non');
        setTimeout(() => setState(''), 1800);
      }}
    >
      {state === 'ok' ? 'Copié : colle-le en jeu' : state === 'non' ? 'La copie a échoué' : text}
    </button>
  );
}

export function LinkButton({ url, children }: { url: string; children: ReactNode }) {
  return (
    <button className="link" onClick={() => void openExternal(url)}>
      {children}
    </button>
  );
}

export const questUrl = (id: number) => `https://dofusdb.fr/fr/database/quest/${id}`;

export function BringList({ items, chars }: { items: Bring[]; chars: number }) {
  const { world } = useApp();
  return (
    <ul className="bring">
      {items.map((b) => (
        <li key={b.item}>
          <b>{b.total} ×</b> {world.itemName(b.item)}
          {chars > 1 && b.total !== b.each && <span className="muted"> ({b.each} par personnage)</span>}
          {b.key && <span className="muted"> ou ton trousseau de clefs</span>}
        </li>
      ))}
    </ul>
  );
}

const STATUS: Record<CellStatus, { cls: string; mark: string }> = {
  faite: { cls: 'done', mark: '✓' },
  'en cours': { cls: 'going', mark: '◐' },
  disponible: { cls: 'open', mark: '○' },
  bloquée: { cls: 'blocked', mark: '×' },
  'à vérifier': { cls: 'check', mark: '?' },
};
export function Status({ value, text }: { value: CellStatus; text?: string }) {
  const s = STATUS[value];
  return (
    <span className={`status ${s.cls}`}>
      <i>{s.mark}</i> {text ?? value}
    </span>
  );
}

/** Ce qui manque, condition par condition, avec un bouton quand seul le jeu connaît la réponse. */
export function MissingList({ items, owner, chars }: { items: Missing[]; owner: string; chars: string[] }) {
  const { world, update } = useApp();
  if (!items.length) return null;
  const confirm = (raw: string) =>
    update((s) => {
      if (raw.startsWith('Sc')) return { ...s, openContent: [...new Set([...s.openContent, raw])] };
      const progress = { ...s.progress };
      for (const id of chars) {
        const p = progress[id] ?? emptyProgress();
        progress[id] = { ...p, confirmed: [...new Set([...p.confirmed, `${owner}|${raw}`])] };
      }
      return { ...s, progress };
    }, 'condition vérifiée');
  return (
    <ul className="missing">
      {items.map((m, i) =>
        m.kind === 'choice' ? (
          <li key={i}>
            Au choix :
            {m.options.map((o, j) => (
              <div key={j} className="choice">
                {j > 0 && <em>ou</em>}
                <MissingList items={o} owner={owner} chars={chars} />
              </div>
            ))}
          </li>
        ) : (
          <li key={i}>
            {describeLeaf(m.leaf, world.names)}
            {m.verdict === 'voir' && (
              <>
                {' '}
                <span className="pill warn">à vérifier en jeu</span>{' '}
                <button className="btn sm" onClick={() => confirm(m.leaf.raw)}>
                  C'est bon chez moi
                </button>
              </>
            )}
          </li>
        ),
      )}
    </ul>
  );
}

export function Empty({ title, children, action, onAction }: { title: string; children?: ReactNode; action?: string; onAction?: () => void }) {
  return (
    <div className="empty">
      <b>{title}</b>
      {children && <p>{children}</p>}
      {action && (
        <button className="btn primary" onClick={onAction}>
          {action}
        </button>
      )}
    </div>
  );
}

/** `page` : onglets principaux d'un écran, qui repart alors du haut. */
export function Tabs<T extends string>({ value, options, onChange, label, page }: { value: T; options: [T, string][]; onChange: (v: T) => void; label: string; page?: boolean }) {
  return (
    <div className="tabs" role="tablist" aria-label={label}>
      {options.map(([id, text]) => (
        <button key={id} role="tab" aria-selected={value === id} className={`tab ${value === id ? 'on' : ''}`} onClick={() => {
            onChange(id);
            if (page) document.querySelector('.main')?.scrollTo(0, 0);
          }}
        >
          {text}
        </button>
      ))}
    </div>
  );
}

export const duration = (m: number): string => {
  const n = Math.round(m);
  if (n < 1) return "moins d'une minute";
  if (n < 60) return `${n} min`;
  return n % 60 ? `${Math.floor(n / 60)} h ${String(n % 60).padStart(2, '0')}` : `${n / 60} h`;
};
export const plural = (n: number, one: string, many = `${one}s`) => `${n.toLocaleString('fr-FR')} ${n > 1 ? many : one}`;
export const longDate = (iso: string) => new Date(`${iso.slice(0, 10)}T12:00:00`).toLocaleDateString('fr-FR', { weekday: 'long', day: 'numeric', month: 'long' });
