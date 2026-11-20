import { useMemo, useState } from 'react';
import { useApp } from '../App';
import { key, type Cell } from '../engine/grid';
import { optimizeCharacter, optimizeTeam, type Plan, type PlanStep, type TeamResult } from '../engine/optimizer';
import type { CombatState } from '../engine/sim';
import { buildCombatState, fmt } from './format';
import { IsoGrid, type Token } from './Grid';
import { initials } from './format';

type Mode = 'solo' | 'team';

const PRECISION = [
  { label: 'Rapide', beam: 40 },
  { label: 'Normal', beam: 80 },
  { label: 'Précis', beam: 160 },
];

function cellName(state: CombatState, c: Cell) {
  const f = state.fighters.find((x) => x.cell.x === c.x && x.cell.y === c.y);
  return f ? f.name : `case ${c.x},${c.y}`;
}

function explain(plan: Plan, best: Plan | undefined, state: CombatState) {
  const lines: string[] = [];
  const preps = plan.steps.filter((s) => s.kind === 'cast' && s.report && s.report.expected <= 0 && s.report.applied.length);
  if (preps.length)
    lines.push(
      `Préparation : ${preps.map((s) => `${s.report!.spellName} (${s.report!.applied.slice(0, 2).join(', ')})`).join(' ; ')}, avant les sorts de dégâts.`,
    );
  const moves = plan.steps.filter((s) => s.kind === 'move');
  if (moves.length) lines.push(`Déplacement : ${moves.map((m) => `${m.mpCost} PM vers la case ${m.to!.x},${m.to!.y}`).join(', ')} pour avoir la portée ou la ligne de vue.`);
  const byElement = new Map<string, number>();
  for (const s of plan.steps)
    for (const h of s.report?.hits ?? []) if (h.team === 'B') byElement.set(String(h.element), (byElement.get(String(h.element)) ?? 0) + h.expected);
  const total = [...byElement.values()].reduce((a, b) => a + b, 0);
  if (total > 0)
    lines.push(
      `Répartition : ${[...byElement.entries()]
        .sort((a, b) => b[1] - a[1])
        .map(([el, v]) => `${el} ${Math.round((100 * v) / total)} %`)
        .join(', ')}.`,
    );
  const delayed = plan.steps.filter((s) => s.kind === 'delayed');
  if (delayed.length) lines.push(`Effets différés déclenchés : ${delayed.map((d) => d.report!.spellName).join(', ')}.`);
  if (best && best !== plan && best.damage > 0)
    lines.push(`Écart avec la n°1 : −${fmt(best.damage - plan.damage)} (−${((100 * (best.damage - plan.damage)) / best.damage).toFixed(1)} %).`);
  // Morts
  for (const f of plan.final.fighters) {
    if (f.team !== 'B') continue;
    const init = state.fighters.find((x) => x.id === f.id);
    const taken = f.damageTaken - (init?.damageTaken ?? 0);
    if (taken >= f.maxLp) lines.push(`${f.name} (${fmt(f.maxLp)} PV) tomberait avant la fin de la rotation.`);
  }
  return lines;
}

function StepView({ step, index, state }: { step: PlanStep; index: number; state: CombatState }) {
  if (step.kind === 'move')
    return (
      <div className="step">
        <div className="num">{index}.</div>
        <div>
          <div className="name">Déplacement</div>
          <div className="detail">
            {step.mpCost} PM vers la case {step.to!.x},{step.to!.y}
          </div>
        </div>
        <div />
      </div>
    );
  const r = step.report!;
  const enemyHits = r.hits.filter((h) => h.team === 'B');
  return (
    <div className="step">
      <div className="num">{index}.</div>
      <div>
        <div className="name">
          {r.spellName} <span className="muted small">→ {cellName(state, r.target)}</span>
          {r.apCost > 0 && <span className="pill" style={{ marginLeft: 6 }}>{r.apCost} PA</span>}
          {r.critChance > 0 && <span className="pill" style={{ marginLeft: 4 }}>{Math.round(r.critChance * 100)} % crit.</span>}
        </div>
        <div className="detail">
          {r.hits.map((h, i) => (
            <div key={i}>
              <span className={`el-${h.element}`}>{h.kind === 'steal' ? 'vol ' : ''}{h.element}</span> sur {h.targetName}
              {h.team === 'A' ? ' (allié !)' : ''} : {fmt(h.normal.min)}–{fmt(h.normal.max)}
              {r.critChance > 0 && h.kind !== 'push' ? ` · critique ${fmt(h.crit.min)}–${fmt(h.crit.max)}` : ''}
            </div>
          ))}
          {r.applied.length > 0 && <div>Effets : {r.applied.join(' ; ')}</div>}
          {r.notes.map((n, i) => (
            <div className="note" key={i}>
              {n}
            </div>
          ))}
        </div>
      </div>
      <div className="dmg">
        {enemyHits.length > 0 ? (
          <>
            <b>{fmt(r.expected)}</b>
            <div className="small muted">
              {fmt(r.normalTotal)} / {fmt(r.critTotal)}
            </div>
          </>
        ) : (
          <span className="muted small">soutien</span>
        )}
      </div>
    </div>
  );
}

function PlanCard({ plan, rank, best, state, open, onToggle, title }: { plan: Plan; rank: number; best?: Plan; state: CombatState; open: boolean; onToggle: () => void; title?: string }) {
  const turns = [...new Set(plan.steps.map((s) => s.turn))].sort();
  let n = 0;
  return (
    <div className="plan">
      <div className="plan-head" onClick={onToggle}>
        <div className="plan-rank">{rank}</div>
        <div style={{ flex: 1 }}>
          {title && <div style={{ fontWeight: 600 }}>{title}</div>}
          <div className="small muted">
            {plan.steps
              .filter((s) => s.kind === 'cast')
              .map((s) => s.report!.spellName)
              .join(' › ')}
          </div>
        </div>
        <div className="kpi right">
          <span className="plan-total">{fmt(plan.damage)}</span>
          <span className="l">moyenne avec critiques</span>
        </div>
        <div className="kpi right">
          <span className="v">{fmt(plan.normal)}</span>
          <span className="l">sans critique</span>
        </div>
        <div className="kpi right">
          <span className="v">{fmt(plan.crit)}</span>
          <span className="l">tout en critique</span>
        </div>
      </div>
      {open && (
        <div className="plan-body">
          {explain(plan, best, state).map((l, i) => (
            <div key={i} className="small" style={{ color: 'var(--text-2)', marginBottom: 4 }}>
              • {l}
            </div>
          ))}
          {turns.map((t) => (
            <div key={t} style={{ marginTop: 10 }}>
              {turns.length > 1 && (
                <div className="row small muted" style={{ marginBottom: 2 }}>
                  Tour {t} <span className="pill">{fmt(plan.perTurn[t - 1] ?? 0)}</span>
                </div>
              )}
              {plan.steps
                .filter((s) => s.turn === t)
                .map((s, i) => (
                  <StepView key={i} step={s} index={++n} state={state} />
                ))}
            </div>
          ))}
        </div>
      )}
    </div>
  );
}

export function Rotations() {
  const { data, store, go } = useApp();
  const scene = store.scene;
  const state = useMemo(() => buildCombatState(data, store), [data, store]);
  const allies = state.fighters.filter((f) => f.team === 'A');
  const enemies = state.fighters.filter((f) => f.team === 'B');
  const team = store.teams.find((t) => t.id === store.activeTeamId);

  const [mode, setMode] = useState<Mode>('solo');
  const [casterId, setCasterId] = useState<string | undefined>(allies[0]?.id);
  const [turns, setTurns] = useState(1);
  const [allowMove, setAllowMove] = useState(true);
  const [primary, setPrimary] = useState<string | undefined>(enemies[0]?.id);
  const [primaryOnly, setPrimaryOnly] = useState(true);
  const [canDie, setCanDie] = useState(false);
  const [precision, setPrecision] = useState(1);
  const [running, setRunning] = useState(false);
  const [progress, setProgress] = useState(0);
  const [plans, setPlans] = useState<Plan[] | null>(null);
  const [teamRes, setTeamRes] = useState<TeamResult | null>(null);
  const [open, setOpen] = useState(0);
  const [ranAt, setRanAt] = useState<CombatState | null>(null);

  const order = useMemo(() => {
    const ids = allies.map((a) => a.id);
    if (!team) return ids;
    const ordered = team.members.filter((m) => ids.includes(m));
    return [...ordered, ...ids.filter((i) => !ordered.includes(i))];
  }, [allies, team]);

  if (allies.length === 0 || enemies.length === 0)
    return (
      <div>
        <h1 className="page-title">Rotations</h1>
        <div className="empty">
          Place au moins un personnage et un monstre sur la grille avant de lancer un calcul.{' '}
          <button className="btn sm" onClick={() => go('combat')}>
            Préparer le combat
          </button>
        </div>
      </div>
    );

  const caster = casterId && allies.find((a) => a.id === casterId) ? casterId : allies[0].id;
  const target = primary && enemies.find((e) => e.id === primary) ? primary : enemies[0].id;

  const run = async () => {
    setRunning(true);
    setProgress(0);
    setPlans(null);
    setTeamRes(null);
    setOpen(0);
    const opts = {
      turns,
      allowMove,
      beamWidth: PRECISION[precision].beam,
      primaryTargetId: target,
      scoreMode: primaryOnly ? ('primary' as const) : ('total' as const),
      capAtLife: canDie,
    };
    try {
      if (mode === 'solo') setPlans(await optimizeCharacter(data, state, caster, opts, setProgress));
      else setTeamRes(await optimizeTeam(data, state, order, { ...opts, beamWidth: Math.max(30, Math.floor(opts.beamWidth / 2)) }, setProgress));
      setRanAt(state);
    } finally {
      setRunning(false);
    }
  };

  // Aperçu sur la grille du plan ouvert
  const shown: { steps: PlanStep[] } | undefined = plans?.[open] ?? (teamRes ? { steps: teamRes.turns.flatMap((t) => t.plan.steps) } : undefined);
  const tokens: Token[] = state.fighters.map((f) => ({ id: f.id, cell: f.cell, label: initials(f.name), team: f.team, title: f.name }));
  const highlights = new Map<string, string>();
  const arrows: { from: Cell; to: Cell; color: string; label?: string }[] = [];
  if (shown) {
    const pos = new Map(state.fighters.map((f) => [f.id, f.cell]));
    let i = 0;
    for (const s of shown.steps) {
      if (s.kind === 'move' && s.to) {
        arrows.push({ from: pos.get(s.casterId)!, to: s.to, color: '#5aa9ff' });
        pos.set(s.casterId, s.to);
      } else if (s.kind === 'cast' && s.report) {
        i++;
        highlights.set(key(s.report.target), '#e6b85c');
        const from = pos.get(s.casterId)!;
        if (from.x !== s.report.target.x || from.y !== s.report.target.y) arrows.push({ from, to: s.report.target, color: '#e6b85c', label: String(i) });
      }
    }
  }

  return (
    <div>
      <h1 className="page-title">Rotations</h1>
      <p className="page-sub">
        Le Grimoire teste les enchaînements possibles (portée, ligne de vue, PA, relances, lancers par tour et par cible, bonus et
        états) et garde les 3 meilleurs. Les dégâts affichés sont des moyennes : « avec critiques » tient compte de ta chance de
        coup critique.
      </p>
      <div style={{ display: 'grid', gridTemplateColumns: 'minmax(320px, 380px) 1fr', gap: 16, alignItems: 'start' }}>
        <div className="stack">
          <div className="card stack">
            <div className="tabs" style={{ margin: 0 }}>
              <button className={`tab ${mode === 'solo' ? 'on' : ''}`} onClick={() => setMode('solo')}>
                Un personnage
              </button>
              <button className={`tab ${mode === 'team' ? 'on' : ''}`} onClick={() => setMode('team')} disabled={allies.length < 2}>
                Toute l'équipe
              </button>
            </div>
            {mode === 'solo' ? (
              <label className="field">
                Personnage
                <select value={caster} onChange={(e) => setCasterId(e.target.value)}>
                  {allies.map((a) => (
                    <option key={a.id} value={a.id}>
                      {a.name}
                    </option>
                  ))}
                </select>
              </label>
            ) : (
              <div className="small muted">
                Ordre de jeu : {order.map((id) => allies.find((a) => a.id === id)?.name).join(' → ')}
              </div>
            )}
            <label className="field">
              Cible principale
              <select value={target} onChange={(e) => setPrimary(e.target.value)}>
                {enemies.map((e) => (
                  <option key={e.id} value={e.id}>
                    {e.name}
                  </option>
                ))}
              </select>
            </label>
            <label className="field">
              Nombre de tours : {turns}
              <input type="range" min={1} max={4} value={turns} onChange={(e) => setTurns(Number(e.target.value))} />
            </label>
            <label className="row small">
              <input type="checkbox" checked={allowMove} onChange={(e) => setAllowMove(e.target.checked)} /> Autoriser un déplacement par tour
            </label>
            <label className="row small">
              <input type="checkbox" checked={primaryOnly} onChange={(e) => setPrimaryOnly(e.target.checked)} /> Concentrer les dégâts sur la cible principale
            </label>
            <label className="row small">
              <input type="checkbox" checked={canDie} onChange={(e) => setCanDie(e.target.checked)} /> Les monstres peuvent mourir (sinon : dégâts bruts)
            </label>
            <label className="field">
              Précision du calcul
              <div className="tabs" style={{ margin: 0 }}>
                {PRECISION.map((p, i) => (
                  <button key={p.label} className={`tab ${precision === i ? 'on' : ''}`} onClick={() => setPrecision(i)}>
                    {p.label}
                  </button>
                ))}
              </div>
            </label>
            <button className="btn primary" onClick={run} disabled={running}>
              {running ? 'Calcul en cours…' : 'Calculer les meilleures rotations'}
            </button>
            {running && (
              <div className="progress">
                <div style={{ width: `${Math.round(progress * 100)}%` }} />
              </div>
            )}
          </div>
          <div className="board-wrap">
            <IsoGrid board={scene.board} tokens={tokens} highlights={highlights} arrows={arrows} />
          </div>
        </div>

        <div>
          {!plans && !teamRes && !running && <div className="empty">Règle les options puis lance le calcul.</div>}
          {plans && ranAt && plans.length === 0 && <div className="empty">Aucun sort de dégâts n'est lançable depuis cette position.</div>}
          {plans &&
            ranAt &&
            plans.map((p, i) => (
              <PlanCard key={i} plan={p} rank={i + 1} best={plans[0]} state={ranAt} open={open === i} onToggle={() => setOpen(open === i ? -1 : i)} />
            ))}
          {teamRes && ranAt && (
            <div className="stack">
              <div className="card row">
                <div className="kpi">
                  <span className="plan-total">{fmt(teamRes.total)}</span>
                  <span className="l">dégâts de l'équipe (moyenne avec critiques)</span>
                </div>
              </div>
              {teamRes.turns.map((t, i) => (
                <PlanCard
                  key={i}
                  plan={t.plan}
                  rank={i + 1}
                  state={ranAt}
                  open
                  onToggle={() => undefined}
                  title={`${ranAt.fighters.find((f) => f.id === t.casterId)?.name}${turns > 1 ? ` — tour ${t.turn}` : ''}`}
                />
              ))}
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
