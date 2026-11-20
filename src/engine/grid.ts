// Grille de combat simplifiée.
// Les cases sont repérées dans le repère « logique » de Dofus : les lignes de lancer
// suivent les axes x et y, la distance est la distance de Manhattan. L'interface
// dessine cette grille en vue isométrique pour ressembler au jeu.

export interface Cell {
  x: number;
  y: number;
}

export type CellKind = 'floor' | 'wall' | 'hole';

export interface Board {
  width: number;
  height: number;
  /** Obstacles : 'wall' bloque la ligne de vue et le passage, 'hole' seulement le passage. */
  cells: CellKind[];
}

export function makeBoard(width = 15, height = 15): Board {
  return { width, height, cells: new Array(width * height).fill('floor') };
}

export const key = (c: Cell) => `${c.x},${c.y}`;
export const same = (a: Cell, b: Cell) => a.x === b.x && a.y === b.y;
export const dist = (a: Cell, b: Cell) => Math.abs(a.x - b.x) + Math.abs(a.y - b.y);
export const inLine = (a: Cell, b: Cell) => a.x === b.x || a.y === b.y;
export const inDiagonal = (a: Cell, b: Cell) => Math.abs(a.x - b.x) === Math.abs(a.y - b.y);

export function inside(board: Board, c: Cell) {
  return c.x >= 0 && c.y >= 0 && c.x < board.width && c.y < board.height;
}

export function kindAt(board: Board, c: Cell): CellKind {
  if (!inside(board, c)) return 'hole';
  return board.cells[c.y * board.width + c.x];
}

export function setKind(board: Board, c: Cell, k: CellKind): Board {
  if (!inside(board, c)) return board;
  const cells = board.cells.slice();
  cells[c.y * board.width + c.x] = k;
  return { ...board, cells };
}

/**
 * Ligne de vue entre deux cases. Les murs et les combattants (sauf aux extrémités)
 * bloquent la vue, comme dans le jeu. Algorithme : parcours de toutes les cases
 * traversées par le segment reliant les centres (supercover), en tolérant le passage
 * exact par un coin quand une des deux cases voisines est libre.
 */
export function hasLineOfSight(board: Board, from: Cell, to: Cell, occupied: Set<string>): boolean {
  if (same(from, to)) return true;
  const blocked = (c: Cell) => kindAt(board, c) === 'wall' || occupied.has(key(c));
  const dx = to.x - from.x;
  const dy = to.y - from.y;
  const nx = Math.abs(dx);
  const ny = Math.abs(dy);
  const sx = Math.sign(dx);
  const sy = Math.sign(dy);
  let x = from.x;
  let y = from.y;
  let ix = 0;
  let iy = 0;
  while (ix < nx || iy < ny) {
    const decision = (1 + 2 * ix) * ny - (1 + 2 * iy) * nx;
    if (decision === 0) {
      // passage exact par un coin : bloqué seulement si les deux cases voisines bloquent
      const a = { x: x + sx, y };
      const b = { x, y: y + sy };
      const aEnd = same(a, to);
      const bEnd = same(b, to);
      if (!aEnd && !bEnd && blocked(a) && blocked(b)) return false;
      x += sx;
      y += sy;
      ix++;
      iy++;
    } else if (decision < 0) {
      x += sx;
      ix++;
    } else {
      y += sy;
      iy++;
    }
    const c = { x, y };
    if (same(c, to)) break;
    if (blocked(c)) return false;
  }
  return true;
}

/** Direction cardinale (logique) de a vers b, utilisée pour orienter les zones. */
export function direction(from: Cell, to: Cell): Cell {
  const dx = to.x - from.x;
  const dy = to.y - from.y;
  if (dx === 0 && dy === 0) return { x: 1, y: 0 };
  if (Math.abs(dx) >= Math.abs(dy)) return { x: Math.sign(dx), y: 0 };
  return { x: 0, y: Math.sign(dy) };
}

/**
 * Cases touchées par une zone d'effet.
 * Codes de forme du jeu : P point, C cercle, X croix, Q croix sans centre,
 * + croix diagonale, # croix diagonale sans centre, L ligne (dans le sens du lancer),
 * l ligne depuis le lanceur, T / - ligne perpendiculaire, / ligne diagonale, G carré,
 * W carré sans diagonales, O anneau, V cône, U demi-cercle, A / a toute la carte,
 * I extérieur de cercle, D damier, R rectangle, * étoile.
 * Les formes rares sont approchées (voir JOURNAL.md).
 */
export function zoneCells(
  board: Board,
  center: Cell,
  caster: Cell,
  shape: string,
  size: number,
  minSize: number,
): Cell[] {
  const out: Cell[] = [];
  const push = (c: Cell) => {
    if (inside(board, c)) out.push(c);
  };
  const dir = direction(caster, center);
  const perp = { x: -dir.y, y: dir.x };
  const all = () => {
    for (let y = 0; y < board.height; y++) for (let x = 0; x < board.width; x++) push({ x, y });
  };
  const s = Math.max(0, size);
  switch (shape) {
    case 'P':
    case '':
    case ';':
      push(center);
      break;
    case 'A':
    case 'a':
      all();
      break;
    case 'C':
    case 'O':
    case 'I':
    case 'D':
    case 'Z': {
      const R = shape === 'I' ? 63 : s;
      const min = shape === 'O' ? s : shape === 'I' ? s : minSize;
      for (let dy = -R; dy <= R; dy++)
        for (let dx = -R; dx <= R; dx++) {
          const d = Math.abs(dx) + Math.abs(dy);
          if (d > R || d < min) continue;
          if (shape === 'D' && d % 2 === 1) continue;
          push({ x: center.x + dx, y: center.y + dy });
        }
      break;
    }
    case 'X':
    case 'Q': {
      const min = shape === 'Q' ? Math.max(1, minSize) : minSize;
      if (min === 0) push(center);
      for (let i = Math.max(1, min); i <= s; i++) {
        push({ x: center.x + i, y: center.y });
        push({ x: center.x - i, y: center.y });
        push({ x: center.x, y: center.y + i });
        push({ x: center.x, y: center.y - i });
      }
      break;
    }
    case '+':
    case '#':
    case '*': {
      const min = shape === '#' ? Math.max(1, minSize) : minSize;
      if (min === 0) push(center);
      for (let i = Math.max(1, min); i <= s; i++) {
        push({ x: center.x + i, y: center.y + i });
        push({ x: center.x - i, y: center.y - i });
        push({ x: center.x + i, y: center.y - i });
        push({ x: center.x - i, y: center.y + i });
        if (shape === '*') {
          push({ x: center.x + i, y: center.y });
          push({ x: center.x - i, y: center.y });
          push({ x: center.x, y: center.y + i });
          push({ x: center.x, y: center.y - i });
        }
      }
      break;
    }
    case 'L':
      for (let i = 0; i <= s; i++) push({ x: center.x + dir.x * i, y: center.y + dir.y * i });
      break;
    case 'l':
      for (let i = Math.max(1, minSize); i <= s; i++) push({ x: caster.x + dir.x * i, y: caster.y + dir.y * i });
      break;
    case 'T':
    case '-':
      push(center);
      for (let i = 1; i <= s; i++) {
        push({ x: center.x + perp.x * i, y: center.y + perp.y * i });
        push({ x: center.x - perp.x * i, y: center.y - perp.y * i });
      }
      break;
    case '/':
      for (let i = 0; i <= s; i++) push({ x: center.x + i, y: center.y + i });
      break;
    case 'G':
    case 'W':
    case 'R':
      for (let dy = -s; dy <= s; dy++)
        for (let dx = -s; dx <= s; dx++) {
          if (shape === 'W' && Math.abs(dx) === s && Math.abs(dy) === s && s > 0) continue;
          push({ x: center.x + dx, y: center.y + dy });
        }
      break;
    case 'V':
      // cône qui s'ouvre dans le sens du lancer
      for (let i = 0; i <= s; i++)
        for (let j = -i; j <= i; j++)
          push({ x: center.x + dir.x * i + perp.x * j, y: center.y + dir.y * i + perp.y * j });
      break;
    case 'U':
      for (let dy = -s; dy <= s; dy++)
        for (let dx = -s; dx <= s; dx++) {
          if (Math.abs(dx) + Math.abs(dy) > s) continue;
          // demi-cercle du côté opposé au lanceur
          if (dx * dir.x + dy * dir.y < 0) continue;
          push({ x: center.x + dx, y: center.y + dy });
        }
      break;
    case 'F':
    case 'B':
      push(center);
      for (let i = 1; i <= s; i++) {
        push({ x: center.x + dir.x * i, y: center.y + dir.y * i });
        push({ x: center.x + dir.x * i + perp.x, y: center.y + dir.y * i + perp.y });
        push({ x: center.x + dir.x * i - perp.x, y: center.y + dir.y * i - perp.y });
      }
      break;
    default:
      push(center);
  }
  return out;
}

/** Distance utilisée pour la diminution des dégâts en zone. */
export function zoneDistance(center: Cell, cell: Cell, shape: string): number {
  if (shape === 'G' || shape === 'W' || shape === 'R')
    return Math.max(Math.abs(center.x - cell.x), Math.abs(center.y - cell.y));
  return dist(center, cell);
}

/** Cases atteignables à pied avec `mp` points de mouvement (sans tacle). */
export function reachable(board: Board, from: Cell, mp: number, occupied: Set<string>): Map<string, number> {
  const out = new Map<string, number>([[key(from), 0]]);
  let frontier: Cell[] = [from];
  for (let step = 1; step <= mp; step++) {
    const next: Cell[] = [];
    for (const c of frontier) {
      for (const d of [
        { x: 1, y: 0 },
        { x: -1, y: 0 },
        { x: 0, y: 1 },
        { x: 0, y: -1 },
      ]) {
        const n = { x: c.x + d.x, y: c.y + d.y };
        const k = key(n);
        if (out.has(k) || !inside(board, n) || kindAt(board, n) !== 'floor' || occupied.has(k)) continue;
        out.set(k, step);
        next.push(n);
      }
    }
    frontier = next;
  }
  return out;
}
