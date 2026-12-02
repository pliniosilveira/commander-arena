/**
 * The Claude opponent's mulligan (issue 624): what Claude is asked at a mulligan decision of its seat, the schema of
 * its answer, and the check of the answer. The rules in the request come from the engine: the decision's
 * `bottomCount` (the cards a keep now puts on the bottom), `canMulligan`, the seat's mulligans so far, and whether
 * the game's first mulligan is free (`firstMulliganFree`, CR 103.5c), which the host reads from the game. The London
 * mulligan itself is CR 103.5: a mulligan shuffles the hand away and draws seven again, and a keep after mulligans
 * puts that many cards on the bottom.
 */
import type { GameView, MulliganDecision, ObjectView } from '@commander-arena/engine';
import { type KnownDecklist, summarizeObject } from './plan-summary';
import type { MulliganRequest } from './plan-types';

export type { MulliganReply, MulliganRequest } from './plan-types';

/** What the agent knows of the mulligan rules beyond the decision (the host reads it from the game). */
export interface MulliganRules {
  /** The game's first mulligan is free (CR 103.5c: always in multiplayer, a house rule in a two-player game). */
  readonly freeFirst: boolean;
}

/** Claude's checked answer. `bottom` holds exactly `bottomIfKeep` ids of the hand for a keep, none otherwise. */
export interface MulliganAnswer {
  readonly decision: 'keep' | 'mulligan';
  readonly bottom: readonly string[];
  readonly reason: string;
}

/** The JSON schema of the answer (structured outputs). */
export const MULLIGAN_JSON_SCHEMA = {
  type: 'object',
  additionalProperties: false,
  required: ['decision', 'bottom', 'reason'],
  properties: {
    decision: { type: 'string', enum: ['keep', 'mulligan'] },
    bottom: {
      type: 'array',
      items: { type: 'string' },
      description:
        'With keep: the ids of exactly bottomIfKeep cards of the hand to put on the bottom.',
    },
    reason: { type: 'string', description: 'One short sentence, shown in the game log.' },
  },
} as const;

/** The request of a mulligan decision of the view's seat. */
export function mulliganRequest(
  view: GameView,
  d: MulliganDecision,
  rules: MulliganRules,
  decklists: readonly KnownDecklist[],
): MulliganRequest {
  const me = view.viewer;
  const seat = view.seats.find((s) => s.id === me);
  const hand: readonly ObjectView[] = seat?.hand ?? [];
  const mulligans = seat?.mulligans ?? 0;
  const own = decklists.find((l) => l.seat === me)?.cards ?? [];
  // CR 103.5: each mulligan after the free one puts one more card on the bottom.
  const bottomAfterNext = rules.freeFirst && mulligans === 0 ? 0 : d.bottomCount + 1;
  return {
    seat: me,
    hand: hand.filter((o) => d.hand.includes(o.id)).map(summarizeObject),
    commanders: (seat?.command ?? []).filter((o) => o.isCommander).map(summarizeObject),
    decklist: own.map((c) => `${c.count} ${c.name}`),
    mulligans,
    bottomIfKeep: d.bottomCount,
    bottomAfterNext,
    canMulligan: d.canMulligan,
    freeFirstMulligan: rules.freeFirst,
    startingSeat: view.activeSeat,
  };
}

/** The answer in `raw`, checked against the decision; or why it is refused. */
export function parseMulligan(
  raw: unknown,
  d: MulliganDecision,
): { ok: true; answer: MulliganAnswer } | { ok: false; error: string } {
  if (typeof raw !== 'object' || raw === null) return { ok: false, error: 'not an object' };
  const r = raw as Record<string, unknown>;
  if (r.decision !== 'keep' && r.decision !== 'mulligan') {
    return { ok: false, error: 'the decision is neither keep nor mulligan' };
  }
  if (typeof r.reason !== 'string') return { ok: false, error: 'no reason' };
  const bottom = r.bottom ?? [];
  if (!Array.isArray(bottom) || !bottom.every((x) => typeof x === 'string')) {
    return { ok: false, error: 'bottom is not a list of ids' };
  }
  const ids = bottom as string[];
  const reason = r.reason.trim().slice(0, 400);
  if (r.decision === 'mulligan') {
    if (!d.canMulligan) return { ok: false, error: 'no further mulligan is allowed' };
    return { ok: true, answer: { decision: 'mulligan', bottom: [], reason } };
  }
  if (ids.length !== d.bottomCount) {
    return {
      ok: false,
      error: `a keep now puts ${d.bottomCount} cards on the bottom, not ${ids.length}`,
    };
  }
  if (new Set(ids).size !== ids.length) return { ok: false, error: 'a card is named twice' };
  const outside = ids.find((id) => !(d.hand as readonly string[]).includes(id));
  if (outside !== undefined) return { ok: false, error: `${outside} is not in the hand` };
  return { ok: true, answer: { decision: 'keep', bottom: ids, reason } };
}
