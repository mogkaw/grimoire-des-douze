// SERVEURS
//
// mono : une seule session de jeu à la fois. Sur ces serveurs, un plan ne concerne qu'un personnage.
// type : type de serveur du jeu (0 classique, 1 héroïque, 4 épique, 5 Temporis).
// Source des serveurs monocomptes : liste fournie par John (décembre 2026). À tenir à jour à chaque fusion ou ouverture.

export interface Serveur {
  id: string;
  nom: string;
  mono: boolean;
  type: number;
}

export const SERVEURS: Serveur[] = [
  { id: 'draconiros', nom: 'Draconiros', mono: true, type: 0 },
  { id: 'mikhal', nom: 'Mikhal', mono: true, type: 0 },
  { id: 'dakal', nom: 'Dakal', mono: true, type: 0 },
  { id: 'kourial', nom: 'Kourial', mono: true, type: 0 },
  { id: 'temporis', nom: 'Temporis', mono: true, type: 5 },
  { id: 'multi', nom: 'Autre serveur (multicompte)', mono: false, type: 0 },
  { id: 'mono', nom: 'Autre serveur (monocompte)', mono: true, type: 0 },
  { id: 'epique', nom: 'Serveur épique', mono: false, type: 4 },
];

export const serveur = (id: string | undefined): Serveur | undefined => SERVEURS.find((s) => s.id === id);
