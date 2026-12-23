// « Mon équipe » : où en est chaque personnage, et la saisie rapide de la progression.

import { useState } from 'react';
import { useApp } from '../app-context';
import { Board } from './Board';
import { Characters } from './Characters';
import { Empty, Tabs } from './common';
import { QuickEntry } from './QuickEntry';
import { Teams } from './Teams';

type Tab = 'tableau' | 'saisie' | 'fiches' | 'equipes';

export function TeamPage() {
  const { tab, alone, store, go, mono } = useApp();
  const [cur, setCur] = useState<Tab>((['tableau', 'saisie', 'fiches', 'equipes'] as string[]).includes(tab ?? '') ? (tab as Tab) : 'tableau');
  const options: [Tab, string][] = [
    ['tableau', 'Progression'],
    ['saisie', 'Saisie rapide'],
    ['fiches', alone ? 'Ma fiche' : 'Personnages'],
  ];
  // Sans équipe possible, l'onglet n'a pas de sens
  if (!alone && !mono) options.push(['equipes', 'Équipes']);
  return (
    <div>
      <h1 className="page-title">{alone ? 'Mon personnage' : 'Mon équipe'}</h1>
      <Tabs value={cur} options={options} onChange={setCur} label="Mon équipe" page />
      {!store.characters.length && cur !== 'fiches' ? (
        <Empty title="Aucun personnage pour l'instant." action="Ajouter un personnage" onAction={() => go('session')}>
          Un nom, une classe et un niveau suffisent.
        </Empty>
      ) : (
        <>
          {cur === 'tableau' && <Board onFill={() => go('equipe', 'saisie')} />}
          {cur === 'saisie' && <QuickEntry onDone={() => go('equipe', 'tableau')} />}
          {cur === 'fiches' && <Characters />}
          {cur === 'equipes' && <Teams />}
        </>
      )}
    </div>
  );
}
