/**
 * The optional additional costs of life that `payLifeColorReduction` abilities of permanents give a spell (the Defiler cycle: "As an additional cost to cast blue permanent spells, you
 * may pay 2 life. Those spells cost {U} less to cast if you paid life this way. This effect reduces only the amount of blue mana you pay."; CR 118.8, 118.8b, 601.2b, 601.2f).
 *
 * The caster announces each as the spell is cast, after the waterbend question and before the gift, X and the targets (CR 601.2b puts the choices of additional costs there): a
 * `confirmOptional` decision of purpose `payLifeColorReduction` for each permanent whose filter describes the spell, in battlefield order, `subject` the permanent. Each is asked once
 * (CR 118.8a: the controller announces their intentions to pay any or all of the additional costs), and only when the whole cost with it can be paid (CR 119.4: the life too), so a
 * player is never offered what the engine would then refuse. When the spell could not be paid without it, it is recorded without a question: the only way on (the life is paid with the
 * rest of the cost at CR 601.2g-h, and `cancel` at the payment still rewinds the cast). The answers are kept on the spell (`StackData.lifeReductions`), and the total cost adds the
 * life and takes the colors off (`rules/cast-cost.ts`, CR 601.2f).
 */
import type { GameEvent } from '../state/events';
import { getObject, patchObject } from '../state/ops';
import type { GameState, LifeColorReduction } from '../state/types';
import { alternativeOfStack, canPayRequest, castAs, castOrigin, splicedRequest } from './cast-cost';
import { lifeReductionOffers } from './color-reduction';
import { fail, ok, type Result } from './result';
import { setPending } from './set-pending';
import { sourceInfo } from './source-info';

/** The step the cast goes on to once every such cost is settled. */
export type AfterLifeReductions = (state: GameState, events: GameEvent[]) => Result;

/** Asks about the next permanent's optional life payment, or goes on when none is left. */
export function toLifeReductions(
  state: GameState,
  events: GameEvent[],
  after: AfterLifeReductions,
): Result {
  const casting = state.casting;
  if (!casting) return fail('No cast in progress');
  const spell = getObject(state, casting.object);
  const stack = spell.stack;
  if (!stack) return fail('The spell is not on the stack');
  // A copy is not cast (CR 707.10): it pays no cost.
  if (spell.copyOf !== undefined) return after(state, events);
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
    ...(stack.waterbent === true ? { waterbent: true } : {}),
  } as const;
  const asked = casting.lifeReductionsAsked ?? [];
  const offers = lifeReductionOffers(before, request.spell, card.id, request.zone).filter(
    (offer) => !asked.includes(offer.source),
  );
  const paid = stack.lifeReductions ?? [];
  const next = offers[0];
  // Nothing (more) to ask: a spell no permanent offers a payment to keeps no record at all.
  if (next === undefined) return after(state, events);
  const rest = offers.slice(1);
  // Whether the cost can be paid with these payments made, the later ones paid or not.
  const payableWith = (made: readonly LifeColorReduction[]): boolean =>
    canPayRequest(before, casting.seat, request.spell, {
      ...request,
      lifeReductions: [...made, ...rest],
    }) || canPayRequest(before, casting.seat, request.spell, { ...request, lifeReductions: made });
  const settled = (accept: boolean): GameState => record(state, next, accept);
  if (!payableWith([...paid, next])) return toLifeReductions(settled(false), events, after);
  if (!payableWith(paid)) return toLifeReductions(settled(true), events, after);
  const info = sourceInfo(state, casting.object);
  return ok(
    setPending(
      // The question shares the stage of the kicker question: it is answered before X and the targets.
      { ...state, casting: { ...casting, stage: 'kicker' } },
      {
        kind: 'confirmOptional',
        seat: casting.seat,
        source: casting.object,
        subject: next.source,
        sourceName: info?.name ?? '',
        sourceOracleText: info?.oracleText ?? '',
        cost: [{ kind: 'payLife', amount: next.life }],
        purpose: 'payLifeColorReduction',
      },
    ),
    events,
  );
}

/** The spell with the permanent's payment made or not, and the permanent marked as asked. */
function record(state: GameState, offer: LifeColorReduction, accept: boolean): GameState {
  const casting = state.casting;
  if (!casting) return state;
  const stack = getObject(state, casting.object).stack;
  if (!stack) return state;
  const paid = stack.lifeReductions ?? [];
  const marked: GameState = {
    ...state,
    casting: {
      ...casting,
      lifeReductionsAsked: [...(casting.lifeReductionsAsked ?? []), offer.source],
    },
  };
  return patchObject(marked, casting.object, {
    stack: { ...stack, lifeReductions: accept ? [...paid, offer] : paid },
  });
}

/**
 * The answer to "pay 2 life for this spell?" (CR 118.8, 601.2b): the spell remembers the payment or not, then the next permanent is asked, and with none left the cast goes on. The
 * answer has no event of its own; the life is paid with the rest of the cost (CR 601.2h).
 */
export function answerLifeReduction(
  state: GameState,
  accept: boolean,
  after: AfterLifeReductions,
): Result {
  const casting = state.casting;
  const d = state.pending;
  if (
    casting?.stage !== 'kicker' ||
    d?.kind !== 'confirmOptional' ||
    d.purpose !== 'payLifeColorReduction' ||
    d.subject === undefined
  ) {
    return fail('No life payment is being asked');
  }
  const spell = getObject(state, casting.object);
  if (!spell.stack) return fail('The spell is not on the stack');
  const offer = lifeReductionOffers(
    casting.snapshot,
    castAs(getObject(casting.snapshot, casting.from), casting.seat, spell.face),
    casting.from,
    castOrigin(casting).zone,
  ).find((o) => o.source === d.subject);
  if (offer === undefined) return fail('No life payment is being asked');
  return toLifeReductions(record({ ...state, pending: null }, offer, accept), [], after);
}
