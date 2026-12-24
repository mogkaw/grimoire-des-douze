import { describe, expect, it } from 'vitest';
import { classColors, hasClassIcon } from '../src/ui/ClassIcon';
import { D } from './aide';

describe('pictogrammes des classes', () => {
  it('chaque classe du jeu a son dessin et sa couleur (échoue si Ankama ajoute une classe)', () => {
    for (const c of D.classes) expect(hasClassIcon(c.id), c.name).toBe(true);
    expect(new Set(D.classes.map((c) => classColors(c.id).background)).size).toBe(D.classes.length);
  });

  it('une classe inconnue garde ses deux lettres', () => expect(hasClassIcon(999)).toBe(false));
});
