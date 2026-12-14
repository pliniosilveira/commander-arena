/**
 * "For each of those cards, pay 4 life or put the card on top of your library" (Sylvan Library; CR 118.1, 119.4, 401.4, 608.2d): the `payLifeOrPutOnTop` effect.
 *
 * Each card `objects` names (`moved`, the cards a `handCards` chose) is one `unlessPays` instruction of the controller, in the order the cards were chosen: the controller is asked whether to pay the
 * life (the question and payment of "you may pay [life]", `rules/pay-unless.ts`, purpose 'mayPay', naming the card); paying leaves the card where it is, and not paying, or not being able to (the life
 * total is below the amount, CR 119.4), puts it on top of its owner's library. The cards are put as the answers come, so the last one put ends on top. A card that is no longer in the hand is a new
 * object (CR 400.7) and is skipped.
 */
import type { Effect } from '../ast/types';
import type { ChosenTarget, GameState, Instruction } from '../state/types';
import { moveInstructions } from './effect-support';
import { resolveObjects, type SelectContext } from './select';
import { done, type StepOutcome } from './step-outcome';

export function runPayLifeOrPutOnTop(
  state: GameState,
  effect: Extract<Effect, { kind: 'payLifeOrPutOnTop' }>,
  ctx: SelectContext,
  targets: readonly ChosenTarget[],
): StepOutcome {
  const cards = resolveObjects(state, effect.objects, ctx, targets).filter(
    (id) => state.objects[id]?.zone === 'hand',
  );
  const asks: Instruction[] = cards.map((card) => ({
    kind: 'unlessPays',
    seat: ctx.controller,
    cost: [{ kind: 'payLife', amount: effect.life }],
    stage: 'ask',
    effect: { kind: 'sequence', effects: [] },
    optional: false,
    ifPaid: true,
    subject: card,
    whenPaid: [],
    otherwise: moveInstructions([card], 'library', 'top'),
  }));
  return done(state, [], asks);
}
