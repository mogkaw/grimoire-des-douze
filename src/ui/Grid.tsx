import type { Board, Cell } from '../engine/grid';
import { key } from '../engine/grid';
import { ClassIcon, hasClassIcon } from './ClassIcon';

export interface Token {
  id: string;
  cell: Cell;
  label: string;
  team: 'A' | 'B';
  title?: string;
  /** Affiche le pictogramme de la classe à la place des lettres. */
  classId?: number;
}

interface Props {
  board: Board;
  tokens: Token[];
  highlights?: Map<string, string>;
  selectedId?: string;
  onCellClick?: (c: Cell) => void;
  arrows?: { from: Cell; to: Cell; color: string; label?: string }[];
}

const W = 52;
const H = 26;

export function cellCenter(board: Board, c: Cell) {
  const ox = board.height * (W / 2);
  return { x: ox + (c.x - c.y) * (W / 2), y: H / 2 + (c.x + c.y) * (H / 2) + 6 };
}

export function IsoGrid({ board, tokens, highlights, selectedId, onCellClick, arrows }: Props) {
  const width = (board.width + board.height) * (W / 2);
  const height = (board.width + board.height) * (H / 2) + 30;
  const cells: JSX.Element[] = [];
  for (let y = 0; y < board.height; y++) {
    for (let x = 0; x < board.width; x++) {
      const c = { x, y };
      const p = cellCenter(board, c);
      const kind = board.cells[y * board.width + x];
      const hl = highlights?.get(key(c));
      const fill = kind === 'wall' ? '#3a3f5c' : kind === 'hole' ? '#06070d' : (x + y) % 2 ? '#1a1f33' : '#1d2338';
      cells.push(
        <polygon
          key={`${x},${y}`}
          points={`${p.x},${p.y - H / 2} ${p.x + W / 2},${p.y} ${p.x},${p.y + H / 2} ${p.x - W / 2},${p.y}`}
          fill={hl ?? fill}
          fillOpacity={hl ? 0.55 : 1}
          stroke={kind === 'wall' ? '#596089' : '#2a3050'}
          strokeWidth={1}
          onClick={() => onCellClick?.(c)}
          style={{ cursor: onCellClick ? 'pointer' : 'default' }}
        >
          <title>{`Case ${x},${y}${kind !== 'floor' ? (kind === 'wall' ? ' · mur' : ' · trou') : ''}`}</title>
        </polygon>,
      );
      if (kind === 'wall')
        cells.push(
          <polygon
            key={`w${x},${y}`}
            points={`${p.x - W / 2},${p.y} ${p.x},${p.y + H / 2} ${p.x},${p.y + H / 2 - 12} ${p.x - W / 2},${p.y - 12}`}
            fill="#2c3150"
            pointerEvents="none"
          />,
        );
    }
  }
  const sorted = [...tokens].sort((a, b) => a.cell.x + a.cell.y - (b.cell.x + b.cell.y));
  return (
    <svg viewBox={`0 0 ${width} ${height}`} role="img" aria-label="Grille de combat">
      <defs>
        <marker id="arrow" viewBox="0 0 10 10" refX="8" refY="5" markerWidth="6" markerHeight="6" orient="auto-start-reverse">
          <path d="M0 0 L10 5 L0 10 z" fill="#e6b85c" />
        </marker>
      </defs>
      {cells}
      {arrows?.map((a, i) => {
        const p = cellCenter(board, a.from);
        const q = cellCenter(board, a.to);
        return (
          <g key={i} pointerEvents="none">
            <line x1={p.x} y1={p.y - 10} x2={q.x} y2={q.y - 10} stroke={a.color} strokeWidth={2} strokeDasharray="5 4" markerEnd="url(#arrow)" />
            {a.label && (
              <text x={(p.x + q.x) / 2} y={(p.y + q.y) / 2 - 16} fill={a.color} fontSize={12} textAnchor="middle" fontWeight={700}>
                {a.label}
              </text>
            )}
          </g>
        );
      })}
      {sorted.map((t) => {
        const p = cellCenter(board, t.cell);
        const col = t.team === 'A' ? '#5aa9ff' : '#ff7a6b';
        const sel = t.id === selectedId;
        return (
          <g key={t.id} onClick={() => onCellClick?.(t.cell)} style={{ cursor: onCellClick ? 'pointer' : 'default' }}>
            <ellipse cx={p.x} cy={p.y} rx={16} ry={7} fill="#000" opacity={0.35} />
            <circle cx={p.x} cy={p.y - 12} r={13} fill={sel ? '#e6b85c' : col} stroke="#0f1220" strokeWidth={2} />
            {t.classId !== undefined && hasClassIcon(t.classId) ? (
              <g transform={`translate(${p.x - 9} ${p.y - 21})`} color="#0f1220">
                <ClassIcon classId={t.classId} size={18} />
              </g>
            ) : (
              <text x={p.x} y={p.y - 8} textAnchor="middle" fontSize={11} fontWeight={700} fill="#0f1220">
                {t.label}
              </text>
            )}
            <title>{t.title ?? t.label}</title>
          </g>
        );
      })}
    </svg>
  );
}
