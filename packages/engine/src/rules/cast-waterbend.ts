/**
 * The optional waterbend cost of a spell's additional cost (CR 118.8, 601.2b): "As an additional cost to cast this spell, you may waterbend {6}." The caster announces it as the spell is
 * cast, after the offspring question and before the gift, X and the targets (where CR 601.2b puts the choices of additional costs): a `confirmOptional` decision of purpose `waterbend`.
 * It is asked only when the whole cost with it (and the choices made so far) can be paid, so a player is never offered what the engine would then refuse. The answer is kept on the spell
 * (`StackData.waterbent`): the cost of the spell then includes the generic mana of the waterbend cost (`rules/cast-cost.ts`), the caster may tap artifacts and creatures for up to that many of
 * them as the payment options are asked (`rules/pay-options.ts`, mechanism `waterbend`), and the condition `additionalCostPaid` reads it.
 * CR 701.67a and 701.67b (Waterbend) give the behavior: up to the generic mana of the waterbend cost may be tapped.
 */
import type { GameEvent } from '../state/events';
import { getObject, patchObject } from '../state/ops';
import type { GameState } from '../state/types';
import { alternativeOfStack, canPayRequest, castAs, castOrigin, splicedRequest } from './cast-cost';
import { faceOf } from './legality';
import { waterbendAmountOf } from './pay-options';
import { fail, ok, type Result } from './result';
import { setPending } from './set-pending';
import { sourceInfo } from './source-info';

/** The step the cast goes on to once the waterbend cost is settled: the gift, the cost choice, X, then the targets. */
export type AfterWaterbend = (state: GameState, events: GameEvent[]) => Result;

/** After the offspring question: asks about the waterbend cost, when the spell has one that could be paid. */
export function toWaterbend(state: GameState, events: GameEvent[], after: AfterWaterbend): Result {
  const casting = state.casting;
  if (!casting) return fail('No cast in progress');
  const spell = getObject(state, casting.object);
  const stack = spell.stack;
  if (!stack) return fail('The spell is not on the stack');
  const amount = waterbendAmountOf(faceOf(state, spell));
  if (amount === null) return after(state, events);
  // Costs are read from the state before the cast began (`casting.snapshot`), with the card as it was.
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
    ...(stack.anyManaPaid === undefined ? {} : { anyMana: stack.anyManaPaid }),
    ...(stack.boughtBack === true ? { bought: true } : {}),
    ...(stack.offspringPaid === true ? { offspring: true } : {}),
    waterbent: true,
  } as const;
  if (!canPayRequest(before, casting.seat, request.spell, request)) return after(state, events);
  const info = sourceInfo(state, casting.object);
  return ok(
    setPending(
      // The question shares the stage of the kicker question: it is answered before X and the targets.
      { ...state, casting: { ...casting, stage: 'kicker' } },
      {
        kind: 'confirmOptional',
        seat: casting.seat,
        source: casting.object,
        sourceName: info?.name ?? '',
        sourceOracleText: info?.oracleText ?? '',
        cost: [{ kind: 'waterbend', amount, optional: true }],
        purpose: 'waterbend',
      },
    ),
    events,
  );
}

/** The answer to "waterbend {N}?" (CR 118.8, 601.2b): the spell remembers that it is paid or stays as it is, then the cast goes on. The answer has no event of its own. */
export function answerWaterbend(state: GameState, accept: boolean, after: AfterWaterbend): Result {
  const casting = state.casting;
  const d = state.pending;
  if (casting?.stage !== 'kicker' || d?.kind !== 'confirmOptional' || d.purpose !== 'waterbend') {
    return fail('No waterbend cost is being asked');
  }
  const stack = getObject(state, casting.object).stack;
  if (!stack) return fail('The spell is not on the stack');
  const next = patchObject({ ...state, pending: null }, casting.object, {
    stack: accept ? { ...stack, waterbent: true } : stack,
  });
  return after(next, []);
}
