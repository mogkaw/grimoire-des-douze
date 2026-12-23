// Lecture des conditions du jeu, par exemple « PL>19&Ad=250 » ou « Qf=1484|(Qa=1484&Qo>8349) ».
//
// Une condition a trois réponses possibles :
//   'oui'  la condition est remplie ;
//   'non'  elle ne l'est pas, et on sait dire ce qui manque ;
//   'voir' l'appli ne peut pas savoir : « à vérifier en jeu ». Ce n'est JAMAIS considéré comme rempli.

export type Verdict = 'oui' | 'non' | 'voir';

export interface Leaf {
  kind: 'leaf';
  /** Code à deux lettres du jeu (PL, Qf…). */
  code: string;
  /** Opérateur : = ! < > ou une lettre (POE = « équipé »). */
  op: string;
  args: string[];
  raw: string;
}
export interface Group {
  kind: 'and' | 'or';
  items: Node[];
}
export type Node = Leaf | Group;

const TRUE_NODE: Group = { kind: 'and', items: [] };
const LEAF_RE = /^([A-Za-z]{2})([=!<>~]|[A-Z])(.*)$/s;

export class CriteriaError extends Error {}

/** Lit une condition. Lève CriteriaError si l'écriture n'est pas celle attendue. */
export function parseCriteria(text: string): Node {
  const s = text.trim();
  if (!s) return TRUE_NODE;
  let i = 0;
  const or = (): Node => {
    const items = [and()];
    while (s[i] === '|') {
      i++;
      items.push(and());
    }
    return items.length === 1 ? items[0] : { kind: 'or', items };
  };
  const and = (): Node => {
    const items = [atom()];
    while (s[i] === '&') {
      i++;
      items.push(atom());
    }
    return items.length === 1 ? items[0] : { kind: 'and', items };
  };
  const atom = (): Node => {
    if (s[i] === '(') {
      i++;
      const n = or();
      if (s[i] !== ')') throw new CriteriaError(`Parenthèse non fermée : ${s}`);
      i++;
      return n;
    }
    const start = i;
    while (i < s.length && !'&|()'.includes(s[i])) i++;
    const raw = s.slice(start, i).trim();
    const m = LEAF_RE.exec(raw);
    if (!m) throw new CriteriaError(`Condition illisible « ${raw} » dans : ${s}`);
    return { kind: 'leaf', code: m[1], op: m[2], args: m[3].split(','), raw };
  };
  const node = or();
  if (i < s.length) throw new CriteriaError(`Reste non lu « ${s.slice(i)} » dans : ${s}`);
  return node;
}

export function leaves(node: Node): Leaf[] {
  return node.kind === 'leaf' ? [node] : node.items.flatMap(leaves);
}

/** Conditions qui doivent toutes être vraies : celles qui ne sont pas dans un choix « | ». */
export function mandatoryLeaves(node: Node): Leaf[] {
  if (node.kind === 'leaf') return [node];
  return node.kind === 'and' ? node.items.flatMap(mandatoryLeaves) : [];
}

/** Choix « | » de la condition, au plus haut niveau. */
export function choices(node: Node): Group[] {
  if (node.kind === 'leaf') return [];
  return node.kind === 'or' ? [node] : node.items.flatMap(choices);
}

// ─── Codes connus ────────────────────────────────────────────────────────────

/**
 * « app »  : l'appli lit la condition et peut répondre.
 * « jeu »  : l'appli lit la condition et l'explique, mais seul le jeu connaît la réponse.
 * Un code absent de cette liste est inconnu : « à vérifier en jeu », et il figure dans le rapport.
 */
export const KNOWN_CODES: Record<string, { who: 'app' | 'jeu'; label: string }> = {
  PL: { who: 'app', label: 'niveau du personnage' },
  Qf: { who: 'app', label: 'quête finie' },
  QF: { who: 'app', label: 'nombre de fois où une quête a été finie' },
  Qa: { who: 'app', label: 'quête en cours' },
  Qc: { who: 'app', label: 'quête disponible' },
  Qo: { who: 'app', label: "étape d'une quête" },
  OA: { who: 'app', label: 'succès obtenu' },
  PG: { who: 'app', label: 'classe' },
  PJ: { who: 'app', label: 'niveau de métier' },
  Pj: { who: 'app', label: 'niveau de métier' },
  Ps: { who: 'app', label: 'alignement' },
  Pa: { who: 'app', label: "niveau d'alignement" },
  Pr: { who: 'app', label: "rang dans l'ordre" },
  Ad: { who: 'app', label: "jour de l'Almanax" },
  SC: { who: 'app', label: 'type de serveur' },
  PZ: { who: 'app', label: 'abonnement' },
  Pm: { who: 'app', label: 'lieu' },
  PO: { who: 'jeu', label: 'objet possédé' },
  DD: { who: 'jeu', label: 'délai en jours depuis un objet reçu' },
  DH: { who: 'jeu', label: 'délai en heures depuis un objet reçu' },
  DM: { who: 'jeu', label: 'délai en minutes depuis un objet reçu' },
  WE: { who: 'jeu', label: 'événement en cours' },
  ST: { who: 'jeu', label: 'saison Temporis' },
  HA: { who: 'jeu', label: 'altération active' },
  Pz: { who: 'jeu', label: 'compte en mode restreint' },
  SH: { who: 'jeu', label: 'heure du serveur' },
};

// ─── Réponse ─────────────────────────────────────────────────────────────────

export interface CriteriaContext {
  level: number;
  classId: number;
  /** État d'une quête pour ce personnage. */
  quest(id: number): 'done' | 'active' | 'none';
  /** Objectif d'une quête en cours déjà fait ? undefined : on ne sait pas. */
  objective(id: number): boolean | undefined;
  /** Quête à laquelle appartient un objectif. */
  objectiveQuest(id: number): number | undefined;
  /** La quête peut-elle être commencée ? */
  available(id: number): Verdict;
  achievement(id: number): boolean;
  /** Niveau de métier déclaré ; undefined : non renseigné. */
  job(id: number): number | undefined;
  /** Meilleur niveau de métier déclaré, tous métiers confondus. */
  bestJob?: number;
  alignSide?: number;
  alignLevel?: number;
  alignRank?: number;
  almanaxDay?: number;
  serverType?: number;
  subscriber?: boolean;
  /** Le joueur a confirmé cette condition en jeu. */
  confirmed(raw: string): boolean;
}

const yes = (b: boolean): Verdict => (b ? 'oui' : 'non');

function compare(op: string, have: number, want: number): Verdict {
  switch (op) {
    case '=':
      return yes(have === want);
    case '!':
      return yes(have !== want);
    case '>':
      return yes(have > want);
    case '<':
      return yes(have < want);
    default:
      return 'voir';
  }
}
const known = (op: string, have: number | undefined, want: number): Verdict => (have === undefined ? 'voir' : compare(op, have, want));

function leafVerdict(l: Leaf, c: CriteriaContext): Verdict {
  const n = Number(l.args[0]);
  const eq = l.op === '=';
  if (!eq && l.op !== '!' && l.op !== '<' && l.op !== '>') return 'voir';
  switch (l.code) {
    case 'PL':
      return compare(l.op, c.level, n);
    case 'PG':
      return compare(l.op, c.classId, n);
    case 'Qf':
      return eq ? yes(c.quest(n) === 'done') : l.op === '!' ? yes(c.quest(n) !== 'done') : 'voir';
    case 'QF':
      // « QF>333,0 » : finie plus de 0 fois. Au-delà, l'appli ne compte pas.
      return l.op === '>' && l.args[1] === '0' ? yes(c.quest(n) === 'done') : 'voir';
    case 'Qa':
      return eq ? yes(c.quest(n) === 'active') : l.op === '!' ? yes(c.quest(n) !== 'active') : 'voir';
    case 'Qc': {
      const v = c.available(n);
      if (eq) return v;
      return l.op === '!' ? (v === 'oui' ? 'non' : v === 'non' ? 'oui' : 'voir') : 'voir';
    }
    case 'Qo': {
      // « > » : l'étape est passée ; « = » : on est à cette étape.
      const q = c.objectiveQuest(n);
      if (q === undefined) return 'voir';
      if (c.quest(q) === 'none') return 'non';
      if (l.op === '>' && c.objective(n) === true) return 'oui';
      return 'voir';
    }
    case 'OA':
      return eq ? yes(c.achievement(n)) : l.op === '!' ? yes(!c.achievement(n)) : 'voir';
    case 'PJ':
    case 'Pj':
      // « PJ>a,199 » : un métier au choix, au-dessus du niveau 199
      return known(l.op, l.args[0] === 'a' ? c.bestJob : c.job(n), Number(l.args[1] ?? 0));
    case 'Ps':
      return known(l.op, c.alignSide, n);
    case 'Pa':
      return known(l.op, c.alignLevel, n);
    case 'Pr':
      return known(l.op, c.alignRank, n);
    case 'Ad':
      return known(l.op, c.almanaxDay, n);
    case 'SC':
      return known(l.op, c.serverType, n);
    case 'PZ':
      return c.subscriber === undefined ? 'voir' : compare(l.op, c.subscriber ? 1 : 0, n);
    case 'Pm':
      // Un lieu où se rendre : ce n'est pas un obstacle, l'appli affiche où aller.
      return eq ? 'oui' : 'voir';
    default:
      return 'voir';
  }
}

export function evalLeaf(l: Leaf, c: CriteriaContext): Verdict {
  const v = leafVerdict(l, c);
  return v === 'voir' && c.confirmed(l.raw) ? 'oui' : v;
}

export function evaluate(node: Node, c: CriteriaContext): Verdict {
  if (node.kind === 'leaf') return evalLeaf(node, c);
  let doubt = false;
  for (const it of node.items) {
    const v = evaluate(it, c);
    if (node.kind === 'and' && v === 'non') return 'non';
    if (node.kind === 'or' && v === 'oui') return 'oui';
    if (v === 'voir') doubt = true;
  }
  if (doubt) return 'voir';
  return node.kind === 'and' ? 'oui' : 'non';
}

/** Ce qui manque (ou reste à vérifier), sous une forme facile à afficher. */
export type Missing = { kind: 'leaf'; leaf: Leaf; verdict: 'non' | 'voir' } | { kind: 'choice'; options: Missing[][] };

export function missing(node: Node, c: CriteriaContext): Missing[] {
  const v = evaluate(node, c);
  if (v === 'oui') return [];
  if (node.kind === 'leaf') return [{ kind: 'leaf', leaf: node, verdict: v }];
  if (node.kind === 'and') return node.items.flatMap((n) => missing(n, c));
  // Une branche déjà impossible pour ce personnage (autre classe) n'aide pas à comprendre : on la retire.
  const open = node.items.filter((n) => !impossible(n, c));
  const options = (open.length ? open : node.items).map((n) => missing(n, c));
  if (options.length === 1) return options[0];
  return [{ kind: 'choice', options }];
}

/** Vrai si la condition ne pourra jamais être remplie par ce personnage (classe, type de serveur). */
export function impossible(node: Node, c: CriteriaContext): boolean {
  if (node.kind === 'leaf') return (node.code === 'PG' || node.code === 'SC') && evalLeaf(node, c) === 'non';
  return node.kind === 'and' ? node.items.some((n) => impossible(n, c)) : node.items.length > 0 && node.items.every((n) => impossible(n, c));
}

// ─── Textes ──────────────────────────────────────────────────────────────────

export interface CriteriaNames {
  quest(id: number): string;
  achievement(id: number): string;
  item(id: number): string;
  job(id: number): string;
  cls(id: number): string;
  rank(id: number): string;
  place(mapId: number): string;
  serverType(id: number): string;
  objective(id: number): { quest: string; text: string } | undefined;
}

const SIDES: Record<number, string> = { 0: 'neutre', 1: 'bontarien', 2: 'brâkmarien', 3: 'mercenaire' };
const plural = (n: number, w: string) => `${n} ${w}${n > 1 ? 's' : ''}`;

/** Phrase courte, avec le vocabulaire du jeu. */
export function describeLeaf(l: Leaf, names: CriteriaNames): string {
  const n = Number(l.args[0]);
  const n2 = Number(l.args[1] ?? 0);
  const no = l.op === '!';
  switch (l.code) {
    case 'PL':
      return l.op === '>' ? `Être niveau ${n + 1} minimum` : l.op === '<' ? `Être niveau ${n - 1} maximum` : `Être niveau ${n}`;
    case 'Qf':
    case 'QF':
      return no ? `Ne pas avoir fini la quête « ${names.quest(n)} »` : `Avoir fini la quête « ${names.quest(n)} »`;
    case 'Qa':
      return no ? `Ne pas avoir la quête « ${names.quest(n)} » en cours` : `Avoir la quête « ${names.quest(n)} » en cours`;
    case 'Qc':
      return no ? `La quête « ${names.quest(n)} » ne doit pas être disponible` : `La quête « ${names.quest(n)} » doit être disponible`;
    case 'Qo': {
      const o = names.objective(n);
      if (!o) return "Être à une étape précise d'une quête";
      return l.op === '>' ? `Avoir passé l'étape « ${o.text} » de la quête « ${o.quest} »` : `Être à l'étape « ${o.text} » de la quête « ${o.quest} »`;
    }
    case 'OA':
      return no ? `Ne pas avoir le succès « ${names.achievement(n)} »` : `Avoir le succès « ${names.achievement(n)} »`;
    case 'PG':
      return no ? `Ne pas être ${names.cls(n)}` : `Être ${names.cls(n)}`;
    case 'PJ':
    case 'Pj':
      if (l.args[0] === 'a') return `Un métier au choix niveau ${n2 + 1} minimum`;
      return l.op === '>' ? `Métier ${names.job(n)} niveau ${n2 + 1} minimum` : l.op === '<' ? `Métier ${names.job(n)} sous le niveau ${n2}` : `Métier ${names.job(n)} niveau ${n2}`;
    case 'Ps':
      return no ? `Ne pas être ${SIDES[n] ?? 'de cet alignement'}` : `Être ${SIDES[n] ?? 'du bon alignement'}`;
    case 'Pa':
      return l.op === '>' ? `Alignement niveau ${n + 1} minimum` : l.op === '<' ? `Alignement sous le niveau ${n}` : `Alignement niveau ${n} exactement`;
    case 'Pr':
      return no ? `Ne pas avoir le rang « ${names.rank(n)} »` : `Avoir le rang « ${names.rank(n)} »`;
    case 'Ad':
      return `Jour ${n} de l'Almanax`;
    case 'SC':
      return `${no ? 'Ne pas jouer' : 'Jouer'} sur un serveur ${names.serverType(n)}`;
    case 'PZ':
      return n === 1 ? 'Être abonné' : 'Ne pas être abonné';
    case 'Pm':
      return `Se rendre à ${names.place(n)}`;
    case 'PO':
      if (l.op === 'E') return `Porter l'objet « ${names.item(n)} »`;
      if (l.op === '>') return `Avoir au moins ${n2 + 1} « ${names.item(n)} »`;
      if (l.op === '<') return `Avoir moins de ${n2} « ${names.item(n)} »`;
      return no ? `Ne pas avoir « ${names.item(n)} » sur soi` : `Avoir « ${names.item(n)} » sur soi`;
    case 'DD':
      return `Attendre ${plural(n + 1, 'jour')} après avoir reçu « ${names.item(n2)} »`;
    case 'DH':
      return `Attendre ${plural(n + 1, 'heure')} après avoir reçu « ${names.item(n2)} »`;
    case 'DM':
      return `Attendre ${plural(n + 1, 'minute')} après avoir reçu « ${names.item(n2)} »`;
    case 'WE':
      return 'Seulement pendant un événement précis';
    case 'ST':
      return `Seulement pendant la saison ${n} de Temporis`;
    case 'HA':
      return 'Avoir une altération précise active';
    case 'Pz':
      return 'Ne pas avoir un compte en mode restreint';
    case 'SH':
      return 'Seulement à certaines heures';
    case 'Sc':
      return 'Contenu ouvert ou non selon le serveur';
    default:
      return 'Condition que le jeu ne détaille pas';
  }
}
