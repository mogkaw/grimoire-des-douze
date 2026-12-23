// Rapport sur la lecture des conditions et la solidité du graphe des quêtes.

import { KNOWN_CODES, leaves } from './criteria';
import type { QuestGraph } from './questGraph';
import type { World } from './world';

export interface CriteriaReport {
  quests: number;
  conditions: number;
  /** Quêtes dont la condition a été découpée sans erreur. */
  read: number;
  /** Quêtes dont tous les codes sont compris. */
  understood: number;
  /** Quêtes que l'appli peut vérifier seule, sans rien demander au joueur. */
  checkable: number;
  codes: { code: string; count: number; quests: number; who: 'app' | 'jeu' | 'inconnu'; label: string; example: string }[];
  unknown: string[];
}

export function criteriaReport(world: World): CriteriaReport {
  const codes = new Map<string, { count: number; quests: Set<number>; example: string }>();
  let conditions = 0;
  let understood = 0;
  let checkable = 0;
  for (const [id, node] of world.questCrit) {
    const ls = leaves(node);
    conditions += ls.length;
    if (ls.every((l) => KNOWN_CODES[l.code])) understood++;
    if (ls.every((l) => KNOWN_CODES[l.code]?.who === 'app')) checkable++;
    for (const l of ls) {
      const c = codes.get(l.code) ?? { count: 0, quests: new Set<number>(), example: l.raw };
      c.count++;
      c.quests.add(id);
      codes.set(l.code, c);
    }
  }
  const list = [...codes.entries()]
    .map(([code, c]) => ({
      code,
      count: c.count,
      quests: c.quests.size,
      who: (KNOWN_CODES[code]?.who ?? 'inconnu') as 'app' | 'jeu' | 'inconnu',
      label: KNOWN_CODES[code]?.label ?? 'sens non publié',
      example: c.example,
    }))
    .sort((a, b) => b.count - a.count || a.code.localeCompare(b.code));
  return {
    quests: world.quests.size,
    conditions,
    read: world.quests.size - world.unreadable.filter((u) => u.startsWith('quête')).length,
    understood,
    checkable,
    codes: list,
    unknown: list.filter((c) => c.who === 'inconnu').map((c) => c.code),
  };
}

const pct = (a: number, b: number) => `${((100 * a) / Math.max(1, b)).toFixed(1).replace('.', ',')} %`;

export function reportMarkdown(version: string, world: World, graph: QuestGraph): string {
  const r = criteriaReport(world);
  const who = { app: "l'appli répond", jeu: 'à vérifier en jeu', inconnu: 'code inconnu, à vérifier en jeu' };
  const known = r.codes.filter((c) => c.who !== 'inconnu').reduce((a, c) => a + c.count, 0);
  return [
    `# Lecture des conditions des quêtes — Dofus ${version}`,
    '',
    'Rapport produit par `npm run rapport`. Ne pas modifier à la main.',
    '',
    `- Quêtes : ${r.quests}. Conditions découpées sans erreur : **${pct(r.read, r.quests)}**.`,
    `- Conditions élémentaires : ${r.conditions}, dont **${pct(known, r.conditions)}** comprises.`,
    `- Quêtes dont toute la condition est comprise : **${pct(r.understood, r.quests)}** (${r.understood}).`,
    `- Quêtes que l'appli vérifie seule : **${pct(r.checkable, r.quests)}** (${r.checkable}).`,
    `- Codes inconnus : ${r.unknown.length ? r.unknown.map((c) => `\`${c}\``).join(', ') : 'aucun'}.`,
    '',
    "Une condition inconnue ou à vérifier s'affiche « à vérifier en jeu » et n'est jamais considérée comme remplie.",
    '',
    '| Code | Sens | Fois | Quêtes | Réponse | Exemple |',
    '|---|---|---:|---:|---|---|',
    ...r.codes.map((c) => `| \`${c.code}\` | ${c.label} | ${c.count} | ${c.quests} | ${who[c.who]} | \`${c.example}\` |`),
    '',
    '## Graphe des quêtes',
    '',
    `- Boucles : ${graph.report.loops.length || 'aucune'}.`,
    ...graph.report.loops.map((l) => `  - ${l.map((id) => `${world.names.quest(id)} (${id})`).join(' ↔ ')}`),
    `- Références à une quête, une étape ou un succès absent : ${graph.report.missing.length || 'aucune'}.`,
    ...graph.report.missing.slice(0, 40).map((m) => `  - ${m.from} → ${m.to}`),
    `- Conditions illisibles : ${graph.report.unreadable.length || 'aucune'}.`,
    ...graph.report.unreadable.slice(0, 40).map((u) => `  - ${u}`),
    '',
  ].join('\n');
}
