/**
 * Who attacks whom on the table (`Universe.tsx`). A red arrow from each attacking
 * creature to the life of the player it attacks (or to the planeswalker or battle), drawn over the
 * table at any zoom, as the block arrows are (`BlockArrows.tsx`). An attacker that is blocked keeps a
 * faint arrow: its blockers' arrows are the ones to read then. While the player picks attackers, each
 * pick has a thin dashed arrow until the attack is declared. Full-screen SVG that ignores the pointer.
 */
import type { AttackTarget, GameView, ObjectId } from '@commander-arena/engine';
import { useCallback, useLayoutEffect, useRef, useState } from 'react';
import { useInteraction } from '../interaction';
import { type Arrow, arrowBetween, type Box } from '../panels/arrows';
import { CAMERA_MOVE_EVENT } from './universe-camera';

interface Attack {
  readonly key: string;
  readonly attacker: string;
  /** A selector for the target: the life box of a player, or the tile of a permanent. */
  readonly target: string;
  readonly blocked: boolean;
  /** Picked in the declare attackers question, not declared yet. */
  readonly pending: boolean;
}

interface Placed {
  readonly key: string;
  readonly blocked: boolean;
  readonly pending: boolean;
  readonly arrow: Arrow;
}

const cssEscape = (value: string): string =>
  typeof CSS !== 'undefined' && typeof CSS.escape === 'function'
    ? CSS.escape(value)
    : value.replace(/["\\]/g, '\\$&');

function attack(
  attacker: ObjectId,
  target: AttackTarget,
  blocked: boolean,
  pending: boolean,
): Attack {
  return {
    key: `${attacker}>${target.kind === 'player' ? `p${target.seat}` : target.object}`,
    // On the battlefield: a commander's id is also the command zone's while it is there.
    attacker: `.u-ground .board-field [data-object-id="${cssEscape(attacker)}"]`,
    target:
      target.kind === 'player'
        ? `.u-ground .board-life[data-seat="${target.seat}"]`
        : `.u-ground .board-field [data-object-id="${cssEscape(target.object)}"]`,
    blocked,
    pending,
  };
}

/**
 * Every attack on the table, as selectors to measure: the declared ones of the combat, or, before
 * they are declared, the ones the player has picked (`pending`).
 */
export function attacksOf(
  view: GameView,
  pending: readonly { readonly attacker: ObjectId; readonly target: AttackTarget }[] = [],
): readonly Attack[] {
  if (view.combat === null || view.combat.attackers.length === 0)
    return pending.map((p) => attack(p.attacker, p.target, false, true));
  return view.combat.attackers.map((a) =>
    attack(a.object, a.target, a.blocked || a.blockedBy.length > 0, false),
  );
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
    if (arrow !== null)
      placed.push({ key: attack.key, blocked: attack.blocked, pending: attack.pending, arrow });
  }
  return placed;
}

export function AttackArrows({ view }: { view: GameView }) {
  const [placed, setPlaced] = useState<readonly Placed[]>([]);
  const last = useRef('');
  const frame = useRef(0);
  const attacks = attacksOf(view, useInteraction().pendingAttacks);
  const key = attacks.map((a) => `${a.key}:${a.blocked}:${a.pending}`).join('|');
  const latest = useRef(attacks);
  latest.current = attacks;
  const update = useCallback(() => {
    const next = measure(latest.current);
    const sig = next.map((p) => `${p.key}:${p.blocked}:${p.pending}:${p.arrow.path}`).join('|');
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
      {placed.map(({ key: attackKey, blocked, pending, arrow }) => (
        <g
          key={attackKey}
          className={`pnl-arrow attack-arrow${blocked ? ' is-blocked' : ''}${pending ? ' is-pending' : ''}`}
        >
          <path d={arrow.path} className="pnl-arrow-shaft" />
          <polygon points={arrow.headPoints} className="pnl-arrow-head" />
        </g>
      ))}
    </svg>
  );
}
