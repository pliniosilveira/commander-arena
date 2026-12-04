/**
 * Who attacks whom on the table (`Universe.tsx`). A red arrow from each attacking
 * creature to the life of the player it attacks (or to the planeswalker or battle), drawn over the
 * table at any zoom, as the block arrows are (`BlockArrows.tsx`). An attacker that is blocked keeps a
 * faint arrow: its blockers' arrows are the ones to read then. Full-screen SVG that ignores the pointer.
 */
import type { GameView } from '@commander-arena/engine';
import { useCallback, useLayoutEffect, useRef, useState } from 'react';
import { type Arrow, arrowBetween, type Box } from '../panels/arrows';
import { CAMERA_MOVE_EVENT } from './universe-camera';

interface Attack {
  readonly key: string;
  readonly attacker: string;
  /** A selector for the target: the life box of a player, or the tile of a permanent. */
  readonly target: string;
  readonly blocked: boolean;
}

interface Placed {
  readonly key: string;
  readonly blocked: boolean;
  readonly arrow: Arrow;
}

const cssEscape = (value: string): string =>
  typeof CSS !== 'undefined' && typeof CSS.escape === 'function'
    ? CSS.escape(value)
    : value.replace(/["\\]/g, '\\$&');

/** Every attack of the combat on the table, as selectors to measure. */
export function attacksOf(view: GameView): readonly Attack[] {
  if (view.combat === null) return [];
  return view.combat.attackers.map((a) => ({
    key: `${a.object}>${a.target.kind === 'player' ? `p${a.target.seat}` : a.target.object}`,
    attacker: `.u-ground [data-object-id="${cssEscape(a.object)}"]`,
    target:
      a.target.kind === 'player'
        ? `.u-ground .board-life[data-seat="${a.target.seat}"]`
        : `.u-ground [data-object-id="${cssEscape(a.target.object)}"]`,
    blocked: a.blocked || a.blockedBy.length > 0,
  }));
}

/** The seats attacked in this combat. */
export function attackedSeats(view: GameView): ReadonlySet<number> {
  const seats = new Set<number>();
  for (const a of view.combat?.attackers ?? []) {
    if (a.target.kind === 'player') seats.add(a.target.seat);
  }
  return seats;
}

function boxOf(selector: string): Box | null {
  const el = document.querySelector(selector);
  if (el === null) return null;
  const rect = el.getBoundingClientRect();
  return rect.width > 0 && rect.height > 0 ? rect : null;
}

function measure(attacks: readonly Attack[]): Placed[] {
  const placed: Placed[] = [];
  for (const attack of attacks) {
    const from = boxOf(attack.attacker);
    const to = boxOf(attack.target);
    if (from === null || to === null) continue;
    const arrow = arrowBetween(from, to, { bend: 0.12, gap: 4, headSize: 14, minLength: 3 });
    if (arrow !== null) placed.push({ key: attack.key, blocked: attack.blocked, arrow });
  }
  return placed;
}

export function AttackArrows({ view }: { view: GameView }) {
  const [placed, setPlaced] = useState<readonly Placed[]>([]);
  const last = useRef('');
  const frame = useRef(0);
  const attacks = attacksOf(view);
  const key = attacks.map((a) => `${a.key}:${a.blocked}`).join('|');
  const latest = useRef(attacks);
  latest.current = attacks;
  const update = useCallback(() => {
    const next = measure(latest.current);
    const sig = next.map((p) => `${p.key}:${p.blocked}:${p.arrow.path}`).join('|');
    if (sig === last.current) return;
    last.current = sig;
    setPlaced(next);
  }, []);

  useLayoutEffect(() => {
    update();
  });

  useLayoutEffect(() => {
    if (key === '') return;
    const schedule = () => {
      cancelAnimationFrame(frame.current);
      frame.current = requestAnimationFrame(update);
    };
    window.addEventListener('resize', schedule);
    window.addEventListener('scroll', schedule, true);
    window.addEventListener(CAMERA_MOVE_EVENT, update);
    const resize = new ResizeObserver(schedule);
    resize.observe(document.body);
    return () => {
      cancelAnimationFrame(frame.current);
      window.removeEventListener('resize', schedule);
      window.removeEventListener('scroll', schedule, true);
      window.removeEventListener(CAMERA_MOVE_EVENT, update);
      resize.disconnect();
    };
  }, [key, update]);

  if (key === '') return null;
  return (
    <svg className="pnl-arrows attack-arrows" aria-hidden="true" focusable="false">
      {placed.map(({ key: attackKey, blocked, arrow }) => (
        <g key={attackKey} className={`pnl-arrow attack-arrow${blocked ? ' is-blocked' : ''}`}>
          <path d={arrow.path} className="pnl-arrow-shaft" />
          <polygon points={arrow.headPoints} className="pnl-arrow-head" />
        </g>
      ))}
    </svg>
  );
}
