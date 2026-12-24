// PICTOGRAMMES DES CLASSES
//
// Dessins originaux, faits pour le Grimoire. Ils ne reprennent pas les logos du jeu (règle : aucune image de Dofus, CGU 5.2.8).
// Chacun montre un objet simple qui évoque la classe. Une seule couleur, lisible à 20 px, dans un carré de 24 × 24.

import type { ReactNode } from 'react';

/** Disque écrit comme un tracé, pour percer un trou dans une forme. */
const o = (x: number, y: number, r: number) => `M${x - r} ${y}a${r} ${r} 0 1 0 ${2 * r} 0a${r} ${r} 0 1 0 ${-2 * r} 0z`;
const P = ({ d, turn }: { d: string; turn?: number }) => <path d={d} fillRule="evenodd" transform={turn ? `rotate(${turn} 12 12)` : undefined} />;
const Line = ({ d, w = 2 }: { d: string; w?: number }) => <path d={d} fill="none" stroke="currentColor" strokeWidth={w} strokeLinecap="round" strokeLinejoin="round" />;
const around = (n: number, draw: (angle: number) => ReactNode) => Array.from({ length: n }, (_, i) => draw((360 / n) * i));

const DESSINS: Record<number, { objet: string; dessin: ReactNode }> = {
  1: { objet: 'bouclier', dessin: <P d="M12 1.5 3.5 4.8v6.4c0 5.4 3.6 9.3 8.5 11.3 4.9-2 8.5-5.9 8.5-11.3V4.8zM12 4.9v14.2c-3.4-1.8-5.4-4.5-5.4-7.9V7z" /> },
  2: {
    objet: 'oiseau',
    dessin: (
      <>
        <P d={`M2.5 12.5C5 13 6.500 11 6.800 9.500 7.300 6 10 3.800 13.200 3.800c3 0 5.200 1.800 5.900 4.300L23 10l-3.700 1.700c-.2 5-3.300 8-7.800 8-4.800 0-8-3-9-7.200z${o(14.8, 8.6, 1.4)}`} />
        <Line d="M10 19.500v3M13.500 19.200v3.300" w={1.6} />
      </>
    ),
  },
  3: { objet: 'pelle', dessin: <P turn={45} d="M8.300 0h7.400v2.600h-2.300v9.400h3.600v5.500c0 3-2.200 5.300-5 6.500-2.800-1.200-5-3.500-5-6.500V12h3.600V2.600H8.300z" /> },
  4: { objet: 'crâne', dessin: <P d={`M12 1.800c-5.300 0-9 3.600-9 8.400 0 2.900 1.400 5.100 3.700 6.400v3.900c0 .9.700 1.700 1.700 1.700h7.200c1 0 1.700-.8 1.700-1.700v-3.900c2.300-1.300 3.700-3.500 3.700-6.400 0-4.800-3.700-8.400-9-8.400z${o(8.3, 10.6, 2.3)}${o(15.7, 10.6, 2.3)}M12 13.600l-1.300 2.400h2.600zM9.700 18.600h1.200v3.600H9.700zM13.100 18.600h1.200v3.600h-1.200z`} /> },
  5: { objet: 'sablier', dessin: <P d="M4.500 1.500h15v2.700h-1.300c0 3.700-1.900 5.800-4.300 7.800 2.400 2 4.300 4.100 4.300 7.800h1.300v2.700h-15v-2.700h1.300c0-3.700 1.900-5.800 4.300-7.800-2.400-2-4.300-4.100-4.300-7.800H4.500zM8.200 4.200c.1 1.100.4 2 .9 2.800h5.800c.5-.8.8-1.700.9-2.800zM12 13.800c-1.800 1.500-3.200 2.800-3.700 4.700 1.100-.9 2.400-1.400 3.700-1.400s2.600.5 3.700 1.400c-.5-1.900-1.900-3.200-3.700-4.700z" /> },
  6: { objet: 'dé', dessin: <P turn={-12} d={`M6 3h12a3 3 0 0 1 3 3v12a3 3 0 0 1-3 3H6a3 3 0 0 1-3-3V6a3 3 0 0 1 3-3z${o(7.800, 7.800, 1.700)}${o(16.200, 7.800, 1.700)}${o(12, 12, 1.700)}${o(7.800, 16.200, 1.700)}${o(16.200, 16.200, 1.700)}`} /> },
  7: { objet: 'cœur de soin', dessin: <P d="M12 21.800S2 15.800 2 8.700C2 5.200 4.600 2.700 7.700 2.700c1.800 0 3.400.9 4.300 2.300.9-1.400 2.500-2.300 4.300-2.300C19.400 2.700 22 5.200 22 8.700c0 7.100-10 13.100-10 13.100zM10.700 6.900v2.800H7.900v2.600h2.800v2.800h2.600v-2.800h2.800V9.700h-2.800V6.900z" /> },
  8: { objet: 'épée', dessin: <P turn={45} d={`M12-2.500l2.400 3.700v13.300h4v2.500h-5v4.200h-2.800V17h-5v-2.500h4V1.200z${o(12, 23.200, 2)}`} /> },
  9: {
    objet: 'arc',
    dessin: (
      <>
        <Line d="M6.500 2.500C15 3 21 9 21.500 17.500" w={2.6} />
        <Line d="M6.500 2.500 21.500 17.500" w={1.1} />
        <Line d="M4 20 19 5" w={2} />
        <P d="M23 1l-1.600 6.600-5-5z" />
        <Line d="M1.800 18.500 4 16.300M5.500 22.200l2.200-2.200" w={1.8} />
      </>
    ),
  },
  10: { objet: 'feuille', dessin: <P d="M21.800 2.200C10 2 3.500 7 3.500 14.300c0 1.500.3 2.800.9 3.900L2 20.600 3.500 22l2.400-2.400c1.100.6 2.400.9 3.900.9C17 20.500 22 14 21.800 2.200zM7.300 18.200l-1.400-1.400L15 7.700l1.300 1.300z" /> },
  11: { objet: 'goutte de sang', dessin: <P d="M12 1.200S4.200 9.700 4.200 15a7.800 7.800 0 0 0 15.600 0C19.800 9.700 12 1.200 12 1.200zM7.200 15h2.200A2.600 2.600 0 0 0 12 17.600v2.200A4.800 4.800 0 0 1 7.200 15z" /> },
  12: {
    objet: 'panda',
    dessin: (
      <>
        <P d={`${o(4.800, 5.600, 3.600)}${o(19.200, 5.600, 3.600)}`} />
        <P d="M12 4.200c-5.300 0-9.300 3.600-9.300 8.700 0 5.300 4 8.900 9.300 8.900s9.300-3.600 9.300-8.900c0-5.100-4-8.700-9.300-8.700zM9.900 9.700c1 1 .8 2.900-.4 4s-2.900 1.200-3.700.3-.6-2.500.5-3.700 2.700-1.500 3.600-.6zM14.100 9.700c.9-.9 2.500-.6 3.600.6s1.300 2.800.5 3.700-2.500.8-3.700-.3-1.400-3-.4-4zM12 15.200c1.200 0 2 .5 2 1.100 0 .8-1 1.500-2 1.500s-2-.7-2-1.500c0-.6.8-1.100 2-1.100z" />
      </>
    ),
  },
  13: {
    objet: 'bombe',
    dessin: (
      <>
        <P d="M10 7.200a7.900 7.900 0 1 0 0 15.800 7.900 7.900 0 0 0 0-15.800zM5 15.100a5 5 0 0 1 5-5v2a3 3 0 0 0-3 3z" />
        <P d="M14.300 6.200l4 4-2.300 2.300-4-4z" />
        <Line d="M17 8c.8-1.400 1.500-2 2.500-2.600" w={1.6} />
        <P d="M20.500 0l1 2.500L24 3.500l-2.500 1-1 2.500-1-2.500-2.500-1 2.500-1z" />
      </>
    ),
  },
  14: { objet: 'masque', dessin: <P d="M2.500 4.300C5.500 2.900 8.700 2.200 12 2.200s6.500.7 9.500 2.100c.7 8-2.700 15.200-9.500 17.700C5.200 19.500 1.800 12.300 2.500 4.300zM5.800 8.400c.6 2.300 2 3.300 4.700 3-.3-2.300-2.200-3.500-4.700-3zM18.200 8.400c-2.500-.5-4.400.7-4.700 3 2.700.3 4.100-.7 4.700-3zM7.600 14.400c1 2.500 2.500 3.800 4.400 3.800s3.400-1.300 4.400-3.800c-1.400.8-2.900 1.200-4.400 1.200s-3-.4-4.400-1.200z" /> },
  15: {
    objet: 'engrenage',
    dessin: (
      <>
        <circle cx={12} cy={12} r={5.700} fill="none" stroke="currentColor" strokeWidth={4.200} />
        {around(8, (a) => (
          <path key={a} d="M10 1h4l.7 4.500H9.300z" transform={`rotate(${a} 12 12)`} />
        ))}
      </>
    ),
  },
  16: {
    objet: 'portail',
    dessin: (
      <g transform="rotate(18 12 12)">
        <ellipse cx={12} cy={12} rx={6.800} ry={9.800} fill="none" stroke="currentColor" strokeWidth={2.600} />
        <Line d="M12 17.200c-2.200 0-3.200-2.500-3.200-5.200S10 6.800 12.300 6.800c1.900 0 2.900 2 2.900 4.500 0 2-.8 3.500-2.200 3.500-1.200 0-1.700-1.200-1.700-2.600" w={1.700} />
      </g>
    ),
  },
  17: {
    objet: 'quatre éléments',
    dessin: around(4, (a) => <path key={a} d="M12 .8l3.600 4.700L12 10.200 8.400 5.500z" transform={`rotate(${a} 12 12)`} />),
  },
  18: { objet: 'patte', dessin: <P d="M12 11c-3.600 0-6.800 3.700-6.800 7 0 2.400 1.600 3.800 3.600 3.800 1.300 0 2-.6 3.200-.6s1.900.6 3.200.6c2 0 3.600-1.400 3.600-3.800 0-3.300-3.200-7-6.800-7zM3.500 8.300c1.500-.3 3 1 3.400 2.900s-.5 3.600-2 3.900-3-1-3.400-2.900.5-3.600 2-3.900zM20.500 8.300c1.500.3 2.400 2 2 3.900s-1.900 3.200-3.400 2.900-2.400-2-2-3.900 1.900-3.200 3.400-2.900zM8.700 2.200c1.600-.1 2.900 1.500 3 3.500s-1.100 3.800-2.700 3.900-2.900-1.500-3-3.500 1.100-3.800 2.700-3.900zM15.300 2.200c1.600.1 2.800 1.900 2.700 3.900s-1.400 3.600-3 3.500-2.800-1.900-2.700-3.900 1.400-3.600 3-3.500z" /> },
  20: { objet: 'lance', dessin: <P turn={-45} d="M12-3.500l3.800 7.500-2.300 4.600 3.700-1.300c.3 3-1.200 5-3.800 5.600V27h-2.800V12.900C8 12.300 6.500 10.300 6.800 7.300l3.700 1.300L8.200 4z" /> },
  21: { objet: 'note de musique', dessin: <P d="M8 3.900 21.500 1.200v14.600a3.900 3.300 0 1 1-2.700-3.100V7.200l-8.100 1.600v10a3.900 3.300 0 1 1-2.700-3.100z" /> },
};

/** Teinte et force de la couleur de chaque classe, proches de celles que les joueurs ont en tête. */
const COULEURS: Record<number, [number, number]> = {
  1: [43, 80],
  2: [174, 60],
  3: [34, 76],
  4: [276, 50],
  5: [226, 62],
  6: [184, 68],
  7: [2, 58],
  8: [20, 82],
  9: [98, 52],
  10: [124, 45],
  11: [80, 60],
  12: [336, 55],
  13: [190, 22],
  14: [352, 72],
  15: [44, 26],
  16: [198, 72],
  17: [51, 78],
  18: [28, 52],
  20: [24, 34],
  21: [158, 62],
};

export function classColors(classId: number): { background: string; borderColor: string } {
  const [h, s] = COULEURS[classId] ?? [(classId * 47) % 360, 45];
  return { background: `hsl(${h} ${s}% 27%)`, borderColor: `hsl(${h} ${s}% 52%)` };
}

export const hasClassIcon = (classId: number) => classId in DESSINS;

/** Pastille ronde avec le pictogramme de la classe. */
export function ClassBadge({ classId, size = 26, title }: { classId: number; size?: number; title?: string }) {
  return (
    <span className="avatar" title={title} style={{ width: size, height: size, ...classColors(classId) }}>
      <ClassIcon classId={classId} size={Math.round(size * 0.66)} />
    </span>
  );
}

/** Pictogramme d'une classe, de la couleur du texte. Rien pour une classe encore inconnue de l'appli. */
export function ClassIcon({ classId, size = 18 }: { classId: number; size?: number }) {
  const d = DESSINS[classId];
  if (!d) return null;
  return (
    <svg className="class-icon" viewBox="0 0 24 24" width={size} height={size} fill="currentColor" aria-hidden="true" focusable="false">
      {d.dessin}
    </svg>
  );
}
