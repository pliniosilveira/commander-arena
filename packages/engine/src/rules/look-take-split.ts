/**
 * "Reveal the top seven cards of your library. Choose from among them a card with flying, a card with first strike, and so on for ... Put one of the chosen cards onto the battlefield, the
 * other chosen cards into your hand, and the rest into your graveyard." (Selective Adaptation, CR 701.20a, 608.2d, 401.2, 404.1): the second half of `lookAtTop` with `take.kinds` and
 * `take.otherChosenToHand`. Once a card is chosen for every kind (`rules/look-take.ts` asks for them one by one), the controller chooses which of the chosen cards enters the battlefield (a
 * `chooseCards` decision of purpose `lookTake`, asked only when more than one card was chosen), the other chosen cards go into the hand, and the cards not chosen go where `rest` says.
 */
import type { ObjectId } from '../ids';
import type { ChooseCardsDecision } from '../state/decisions';
import type { GameState, Instruction, ResolutionContext } from '../state/types';
import { withAuraEntries } from './aura-entry';
import { moveInstructions } from './effect-support';
import { done, type StepOutcome } from './step-outcome';

type LookTake = Extract<Instruction, { kind: 'lookTake' }>;

/** The words of the question for the card of one kind: "Choose a card with flying", from the keywords the kind's filter names. */
export function kindPrompt(ins: LookTake, looked: number): string {
  const at = ins.kindAt ?? 0;
  const filter = ins.kinds?.[at];
  const keywords = filter?.keywords ?? [];
  const what =
    keywords.length > 0
      ? `a card with ${keywords.join(' and ')}`
      : (filter?.types?.length ?? 0) > 0
        ? `a ${filter?.types?.join(' ')} card`
        : 'a card that matches';
  const must = (ins.min ?? 0) > 0;
  // CR 608.2d (Ojer Kaslem): "a creature card and/or a land card": every card chosen goes onto the battlefield.
  if (ins.otherChosenToHand !== true) {
    return `Reveal the top ${looked} card${looked === 1 ? '' : 's'} of your library. ${
      must ? 'Choose' : 'You may choose'
    } ${what} from among them (${at + 1} of ${ins.kinds?.length ?? 1}); the cards chosen are put onto the battlefield, the rest on the bottom of your library in a random order`;
  }
  return `Reveal the top ${looked} card${looked === 1 ? '' : 's'} of your library. ${
    must ? 'Choose' : 'You may choose'
  } ${what} from among them (${at + 1} of ${ins.kinds?.length ?? 1}); the cards chosen are put onto the battlefield (one) and into your hand (the others), the rest into your graveyard`;
}

/**
 * The cards chosen for the kinds are `ins.splitFrom` (at least two). One enters the battlefield, the controller's choice (an Aura chooses what it enchants as it enters and stays where it is
 * when it cannot, CR 303.4f, 303.4g: `withAuraEntries`), and the other chosen cards go into the hand. With `chosen` null the question is asked.
 */
export function runSplit(
  state: GameState,
  res: ResolutionContext,
  ins: LookTake,
  looked: readonly ObjectId[],
): StepOutcome {
  const from = (ins.splitFrom ?? []).filter((id) => state.objects[id]?.zone === 'library');
  const chosenNow = ins.chosen ?? (from.length <= 1 ? from : null);
  if (chosenNow === null) {
    const decision: Omit<ChooseCardsDecision, 'id'> = {
      kind: 'chooseCards',
      seat: ins.seat,
      source: res.object,
      purpose: 'lookTake',
      zone: 'library',
      legal: from,
      looked,
      min: 1,
      max: 1,
      reveal: true,
      prompt: `Put one of the chosen cards onto the battlefield; the other chosen cards go into your hand, the rest into your graveyard`,
    };
    return { state, events: [], front: [], needs: decision };
  }
  const toHand = from.filter((id) => !chosenNow.includes(id));
  // CR 303.4f: an Aura chooses what it enchants as it enters (`rules/aura-entry.ts`).
  const enter = withAuraEntries(
    state,
    moveInstructions(chosenNow, 'battlefield', 'top', false, 'you', ins.withCounters),
  );
  return done(
    state,
    [],
    [
      ...enter,
      ...moveInstructions(toHand, 'hand'),
      { ...ins, stage: 'rest', chosen: from, left: looked.filter((id) => !from.includes(id)) },
    ],
  );
}
