/**
 * The answer to "Choose a card name" / "each player chooses a card name" asked as an effect resolves (CR 201.4, 608.2d, 101.4; Predict, Conundrum Sphinx): the `chooseCardName`
 * instruction at the head of the resolution records the name under the player who chose it (`ResolutionContext.chosenCardNames`), which the filter `chosenName` reads.
 */
import type { GameEvent } from '../state/events';
import { patchObject } from '../state/ops';
import type { GameState, Instruction } from '../state/types';
import { withAttachAnswer } from './attach-answers';
import { chosenFromOption } from './chosen';
import { continueResolution, type ResolveOutcome } from './stack';

/** Records the card name chosen for a resolving `chooseCardName` and continues the resolution; null when no such question is waiting or the answer is no card name. */
export function answerResolutionCardName(state: GameState, option: string): ResolveOutcome | null {
  const res = state.resolution;
  const head = res?.queue[0];
  const d = state.pending;
  if (
    !res ||
    head?.kind !== 'chooseCardName' ||
    head.chosen !== null ||
    d?.kind !== 'chooseOption' ||
    d.purpose !== 'resolvingCardName' ||
    d.seat !== head.seat ||
    // CR 201.4: a card name is typed, so the options are only suggestions; the text must still be a name (one non-empty line).
    chosenFromOption('cardName', option) === null
  ) {
    return null;
  }
  const updated: Instruction = { ...head, chosen: option };
  const event: GameEvent = {
    kind: 'optionChosen',
    seat: d.seat,
    source: d.source,
    purpose: d.purpose,
    option,
  };
  // Psychic Paper: the name of the choice an Equipment makes as it becomes attached goes on the instruction that attaches it, not to the rest of the resolution.
  if (head.forAttach !== undefined) {
    const queue = withAttachAnswer(res.queue.slice(1), head.forAttach, { cardName: option });
    return continueResolution(
      { ...state, pending: null, resolution: { ...res, queue: [updated, ...queue] } },
      [event],
    );
  }
  const source = state.objects[res.source];
  const remembered =
    head.remember === true && source?.zone === 'battlefield'
      ? patchObject(state, res.source, {
          chosen: {
            ...source.chosen,
            cardNames: [...(source.chosen?.cardNames ?? []), option],
          },
        })
      : state;
  return continueResolution(
    {
      ...remembered,
      pending: null,
      resolution: {
        ...res,
        chosenCardNames: [...(res.chosenCardNames ?? []), { seat: head.seat, name: option }],
        queue: [updated, ...res.queue.slice(1)],
      },
    },
    [event],
  );
}
