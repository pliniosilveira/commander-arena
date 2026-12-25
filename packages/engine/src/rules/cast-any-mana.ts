/**
 * "As an additional cost to cast creature spells, you may pay any amount of mana. If you do, that creature enters with that many additional +1/+1 counters on it." (Chorus of the
 * Conclave; CR 118.8, 118.8b, 601.2b, 601.2f, 614.1c).
 *
 * The caster announces the amount as the spell is cast, with the other additional costs (CR 601.2b), before X and the targets: a `chooseX` decision of purpose `anyMana`, the most
 * being the generic mana the whole cost could still be paid with. One question covers all the permanents that offer it (two of them take two amounts that add up, and each mana gives
 * one counter either way). The mana is part of the total cost (CR 601.2f), so Convoke and the like may pay it. The answer is kept on the spell (`StackData.anyManaPaid`), and the
 * counters are what the permanent enters with (`StackData.entersWithCounters`), even when the permanent that offered it has left by then: the cost was paid for them.
 */
import type { GameEvent } from '../state/events';
import { getObject, patchObject } from '../state/ops';
import type { GameState } from '../state/types';
import { alternativeOfStack, canPayRequest, castAs, castOrigin, splicedRequest } from './cast-cost';
import { offersAnyMana } from './color-reduction';
import { fail, ok, type Result } from './result';
import { setPending } from './set-pending';
import { sourceInfo } from './source-info';
import { largestPayableX } from './x-value';

/** The step the cast goes on to once the amount is settled. */
export type AfterAnyMana = (state: GameState, events: GameEvent[]) => Result;

/** Asks how much mana to pay for counters, or goes on when nothing offers it or not one mana can be paid. */
export function toAnyMana(state: GameState, events: GameEvent[], after: AfterAnyMana): Result {
  const casting = state.casting;
  if (!casting) return fail('No cast in progress');
  const spell = getObject(state, casting.object);
  const stack = spell.stack;
  if (!stack) return fail('The spell is not on the stack');
  // A copy is not cast (CR 707.10): it pays no cost.
  if (spell.copyOf !== undefined) return after(state, events);
  const before = casting.snapshot;
  const card = getObject(before, casting.from);
  const request = {
    seat: casting.seat,
    spell: castAs(card, casting.seat, spell.face),
    ...castOrigin(casting),
    alternative: alternativeOfStack(stack),
    excluded: card.id,
    kicked: stack.kicked,
    modes: stack.chosenModes.length,
    modeSet: stack.chosenModes,
    ...(stack.kicks === undefined ? {} : { kicks: stack.kicks }),
    ...(stack.kickers === undefined ? {} : { kickers: stack.kickers }),
    ...splicedRequest(stack),
    ...(stack.replicated === undefined ? {} : { replicas: stack.replicated }),
    ...(stack.squads === undefined ? {} : { squads: stack.squads }),
    ...(stack.boughtBack === true ? { bought: true } : {}),
    ...(stack.offspringPaid === true ? { offspring: true } : {}),
    ...(stack.waterbent === true ? { waterbent: true } : {}),
    ...(stack.lifeReductions === undefined ? {} : { lifeReductions: stack.lifeReductions }),
  } as const;
  if (!offersAnyMana(before, request.spell, card.id, request.zone)) return after(state, events);
  const max = largestPayableX((n) =>
    canPayRequest(before, casting.seat, request.spell, { ...request, anyMana: n }),
  );
  if (max < 1) return after(state, events);
  const info = sourceInfo(state, casting.object);
  return ok(
    setPending(
      // The question shares the stage of the kicker question: it is answered before X and the targets.
      { ...state, casting: { ...casting, stage: 'kicker' } },
      {
        kind: 'chooseX',
        seat: casting.seat,
        source: casting.object,
        sourceName: info?.name ?? '',
        sourceOracleText: info?.oracleText ?? '',
        purpose: 'anyMana',
        min: 0,
        max,
        perX: { mana: 0, life: 0 },
        cost: [{ kind: 'mana', symbols: ['1'] }],
      },
    ),
    events,
  );
}

/** The answer: the amount is kept on the spell, with the counters its permanent will enter with, then the cast goes on. The caller checked it against the decision's range. */
export function answerAnyMana(state: GameState, value: number, after: AfterAnyMana): Result {
  const casting = state.casting;
  if (casting?.stage !== 'kicker') return fail('No amount of mana is being asked');
  const stack = getObject(state, casting.object).stack;
  if (!stack) return fail('The spell is not on the stack');
  const counters = stack.entersWithCounters;
  const next = patchObject({ ...state, pending: null }, casting.object, {
    stack: {
      ...stack,
      ...(value > 0
        ? {
            anyManaPaid: value,
            entersWithCounters: {
              ...counters,
              '+1/+1': (counters?.['+1/+1'] ?? 0) + value,
            },
          }
        : {}),
    },
  });
  return after(next, []);
}
