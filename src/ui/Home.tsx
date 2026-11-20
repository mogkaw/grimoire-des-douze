import { useApp } from '../App';
import { exampleStore } from '../store';

export function Home() {
  const { store, data, go, update } = useApp();
  const ready = {
    chars: store.characters.length > 0,
    combat: store.scene.enemies.length > 0 && store.scene.allies.length > 0,
  };
  return (
    <div className="stack" style={{ gap: 24 }}>
      <div className="hero">
        <img src="assets/logo-grimoire.png" alt="Le Grimoire des Douze — assistant de combat et optimisation" />
        <div className="stack">
          <h1 className="page-title">Bienvenue dans le Grimoire</h1>
          <p className="page-sub" style={{ margin: 0 }}>
            Entre tes personnages, place le combat sur la grille et le grimoire calcule les rotations de sorts qui font le plus
            de dégâts, seul ou en équipe, avec les combos entre classes.
          </p>
          <div className="row">
            <span className="pill gold">Dofus {data.gameVersion}</span>
            <span className="pill">{data.classes.length} classes</span>
            <span className="pill">{data.monsters.length.toLocaleString('fr-FR')} monstres</span>
            <span className="pill">{data.dungeons.length} donjons</span>
          </div>
        </div>
      </div>

      <div className="grid-2">
        <div className="card">
          <h3>Pour commencer</h3>
          <ol className="steps-list">
            <li>
              <b>Crée tes personnages</b> : classe, niveau, caractéristiques de ta fiche et variantes de sorts.{' '}
              <button className="btn sm" onClick={() => go('chars')}>
                {ready.chars ? 'Voir mes personnages' : 'Créer un personnage'}
              </button>
            </li>
            <li>
              <b>Regroupe-les en équipe</b> si tu joues en multicompte, dans l'ordre d'initiative.
            </li>
            <li>
              <b>Prépare le combat</b> : choisis les monstres (ou un donjon) et place tout le monde sur la grille.{' '}
              <button className="btn sm" onClick={() => go('combat')}>
                Préparer un combat
              </button>
            </li>
            <li>
              <b>Lance le calcul</b> dans Rotations : top 3 expliqué, sur 1 à 4 tours, avec et sans coups critiques.
            </li>
            <li>
              <b>Regarde les combos</b> : quels sorts de tes alliés augmentent le plus tes dégâts.
            </li>
          </ol>
        </div>
        <div className="stack">
          {store.characters.length === 0 && (
            <div className="card">
              <h3>Découvrir avec un exemple</h3>
              <p className="small muted" style={{ marginTop: 0 }}>
                Ajoute un Iop Eau niveau 185, une équipe Huppermage, Eniripsa, Sacrieur et Forgelance, et un combat contre le Bouftou
                Royal. Les caractéristiques sont fictives : remplace-les par les tiennes.
              </p>
              <button
                className="btn primary"
                onClick={() => {
                  update((s) => exampleStore(s, data.classes, data.monsters));
                  go('rotations');
                }}
              >
                Charger l'exemple
              </button>
            </div>
          )}
          <div className="callout">
            <b>Fair-play.</b> Le Grimoire ne touche jamais au jeu : il ne lit pas la mémoire ni le réseau du client, n'affiche rien
            par-dessus le jeu et n'automatise aucune action. Tu saisis tes caractéristiques toi-même, comme sur un simulateur de
            stuff.
          </div>
          <div className="callout">
            <b>Calculs à valider.</b> La formule de dégâts est la formule communautaire de Dofus. Certaines mécaniques avancées
            (glyphes, pièges, invocations, effets déclenchés) sont signalées mais pas encore simulées. Si tu constates un écart en
            jeu, utilise la page Retours : chaque signalement améliore le Grimoire.
          </div>
        </div>
      </div>
    </div>
  );
}
