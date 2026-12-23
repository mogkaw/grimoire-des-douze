// « Combat » : placement, rotations et combos, le moteur existant.

import { useState } from 'react';
import { useApp } from '../app-context';
import { CombatPage } from './Combat';
import { Combos } from './Combos';
import { Empty, Tabs } from './common';
import { Rotations } from './Rotations';

type Tab = 'placement' | 'rotations' | 'combos';

export function CombatTabs() {
  const { tab, store, go } = useApp();
  const [cur, setCur] = useState<Tab>(tab === 'rotations' || tab === 'combos' ? tab : 'placement');
  return (
    <div>
      <h1 className="page-title">Combat</h1>
      <Tabs
        value={cur}
        options={[
          ['placement', 'Placement'],
          ['rotations', 'Rotations'],
          ['combos', 'Combos'],
        ]}
        onChange={setCur}
        label="Combat" page
      />
      {!store.characters.length ? (
        <Empty title="Il faut d'abord un personnage." action="Ajouter un personnage" onAction={() => go('session')}>
          Ses caractéristiques servent à calculer les dégâts.
        </Empty>
      ) : (
        <>
          {cur === 'placement' && <CombatPage />}
          {cur === 'rotations' && <Rotations />}
          {cur === 'combos' && <Combos />}
        </>
      )}
    </div>
  );
}
