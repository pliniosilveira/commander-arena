/**
 * "Kicker [A] and/or [B]" (CR 702.33b: the same as "Kicker [A], kicker [B]"): two kicker costs, each paid or not. The caster announces them as the spell is cast, where the kicker
 * is announced (CR 601.2b, after the modes and before X and the targets): first "pay [A]?", then "pay [B]?", each a `confirmOptional` decision of purpose `kicker`. Each is asked
 * only when the whole cost with it (and the first as it was answered) can be paid, so a player is never offered what the engine would then refuse. The spell is kicked when either
 * was paid (CR 702.33d); which ones were is kept on the spell (`StackData.kickers`), which the permanent it becomes remembers (`GameObject.kickers`, `rules/zones.ts`) and "if it was
 * kicked with its [A] kicker" reads (CR 702.33f, the `kicked` condition's `withKicker`).
 */
import type { GameEvent } from '../state/events';
import { getObject, patchObject } from '../state/ops';
import type { CastingContext, GameState, StackData } from '../state/types';
import { kickerAndOrCostsOf } from './alt-costs';
import { alternativeOfStack, canPayRequest, castAs, castOrigin, splicedRequest } from './cast-cost';
import { faceOf } from './legality';
import { fail, ok, type Result } from './result';
import { setPending } from './set-pending';
import { sourceInfo } from './source-info';

/** The step the cast goes on to once both kicker questions are settled. */
export type AfterKickers = (state: GameState, events: GameEvent[]) => Result;

/** Whether the spell being cast has "Kicker [A] and/or [B]". */
export function castHasKickerAndOr(state: GameState): boolean {
  const casting = state.casting;
  if (!casting) return false;
  return kickerAndOrCostsOf(faceOf(state, getObject(state, casting.object))) !== null;
}

function withoutSecond(casting: CastingContext): CastingContext {
  const { kickerSecond: _second, ...rest } = casting;
  return rest;
}

/** The spell with the kicker costs paid so far: kicked when at least one was (CR 702.33d). */
function withKickers(stack: StackData, kickers: readonly number[]): StackData {
  const { kickers: _old, ...rest } = stack;
  return { ...rest, kicked: kickers.length > 0, ...(kickers.length > 0 ? { kickers } : {}) };
}

/** Asks about the kicker cost `which` (0 the first, 1 the second), or goes on when it cannot be paid. */
export function askKicker(
  state: GameState,
  events: GameEvent[],
  which: 0 | 1,
  after: AfterKickers,
): Result {
  const casting = state.casting;
  if (!casting) return fail('No cast in progress');
  const stackObject = getObject(state, casting.object);
  const stack = stackObject.stack;
  if (!stack) return fail('The spell is not on the stack');
  // Costs are read from the state before the cast began (`casting.snapshot`), with the card as it was.
  const before = casting.snapshot;
  const card = getObject(before, casting.from);
  const spell = castAs(card, casting.seat, stackObject.face);
  const cost = kickerAndOrCostsOf(faceOf(before, spell))?.[which];
  const done = () => after({ ...state, casting: withoutSecond(casting) }, events);
  if (cost === undefined) return done();
  const request = {
    seat: casting.seat,
    spell,
    ...castOrigin(casting),
    alternative: alternativeOfStack(stack),
    excluded: card.id,
    modes: stack.chosenModes.length,
    modeSet: stack.chosenModes,
    kicked: true,
    kickers: [...(stack.kickers ?? []), which],
    ...splicedRequest(stack),
  } as const;
  if (!canPayRequest(before, casting.seat, spell, request)) {
    return which === 0 ? askKicker(state, events, 1, after) : done();
  }
  const info = sourceInfo(state, casting.object);
  const next: GameState = {
    ...state,
    casting: {
      ...withoutSecond(casting),
      stage: 'kicker',
      ...(which === 1 ? { kickerSecond: true as const } : {}),
    },
  };
  return ok(
    setPending(next, {
      kind: 'confirmOptional',
      seat: casting.seat,
      source: casting.object,
      sourceName: info?.name ?? '',
      sourceOracleText: info?.oracleText ?? '',
      cost,
      purpose: 'kicker',
    }),
    events,
  );
}

/**
 * The answer to "pay this kicker cost?" for a spell with "Kicker [A] and/or [B]" (CR 702.33b, 601.2b): the cost joins the ones paid when accepted; after the first question the
 * second is asked, after the second the cast goes on. The answer has no event of its own; `spellCast` says `kicked`.
 */
export function answerKickerAndOr(state: GameState, accept: boolean, after: AfterKickers): Result {
  const casting = state.casting;
  if (casting?.stage !== 'kicker') return fail('No kicker cost is being asked');
  const stack = getObject(state, casting.object).stack;
  if (!stack) return fail('The spell is not on the stack');
  const second = casting.kickerSecond === true;
  const kickers = [...(stack.kickers ?? []), ...(accept ? [second ? 1 : 0] : [])];
  const next = patchObject({ ...state, pending: null }, casting.object, {
    stack: withKickers(stack, kickers),
  });
  if (!second) return askKicker(next, [], 1, after);
  return after({ ...next, casting: withoutSecond(casting) }, []);
}
