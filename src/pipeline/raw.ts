// Lecture des fichiers bruts : petites fonctions communes aux sorts (normalize.ts) et au monde (world.ts).

type AnyRec = Record<string, any>;

/** Les fichiers Unity rangent les objets dans references.RefIds[].data. */
export function unityObjects(raw: unknown): AnyRec[] {
  const refs = (raw as AnyRec)?.references?.RefIds;
  if (!Array.isArray(refs)) throw new Error('Format de fichier inattendu (references.RefIds absent)');
  const out: AnyRec[] = [];
  for (const r of refs) if (r && r.data) out.push(r.data);
  return out;
}

export function arr<T = any>(v: unknown): T[] {
  if (Array.isArray(v)) return v as T[];
  if (v && typeof v === 'object' && Array.isArray((v as AnyRec).Array)) return (v as AnyRec).Array as T[];
  return [];
}

/** Nettoie les balises du client (liens de sorts, icônes) dans les textes. */
export function cleanText(s: string): string {
  return s
    .replace(/\{\{spell,\d+,\d+::([^}<]*?)\s*(<[^}]*)?\}\}/g, '$1')
    .replace(/\{\{[a-z]+,\d+(?:,\d+)?::([^}]*)\}\}/gi, '$1')
    .replace(/<sprite[^>]*>/g, '')
    .replace(/\s+/g, ' ')
    .trim();
}
