/**
 * "An opponent chooses a nonland card exiled this way." (CR 608.2d, 101.4, D-660): the `opponentChoosesCard` effect, run as one instruction that asks at most once.
 *
 * The cards are the ones the earlier effects of the resolution moved (`moved`) that the filter matches and that are face up in exile (a card nobody may look at is not a card an
 * opponent can choose by what it is). An opponent of the controller chooses one of them: the one the controller chose when more than one is left in the game
 * (`rules/choose-opponent.ts`, CR 608.2d, 801.5b), else the only one. The choice is public (the cards are public) and nothing is done to
 * the card chosen: it is only set aside, so that `moved` names the others afterwards ("the other cards exiled this way", which the next instruction reads). With one card to choose
 * nothing is asked (there is one answer); with none nothing is asked and `moved` stays as it was.
 */
import type { Effect } from '../ast/types';
import type { ObjectId } from '../ids';
import type { GameEvent } from '../state/events';
import type { GameState, Instruction, ResolutionContext } from '../state/types';
import { opponentOf } from './choose-opponent';
import { matchesFilter, resolveObjects, type SelectContext } from './select';
import { sourceInfo } from './source-info';
import { done, type StepOutcome } from './step-outcome';

type OpponentChoosesCard = Extract<Instruction, { kind: 'opponentChoosesCard' }>;

/** The effect as it starts: the cards that can be chosen, and the opponent who chooses. */
export function startOpponentChoosesCard(
  state: GameState,
  res: ResolutionContext,
  effect: Extract<Effect, { kind: 'opponentChoosesCard' }>,
  ctx: SelectContext,
): StepOutcome {
  // CR 701.20a (Gift of Perfection): the cards revealed from libraries are public as well.
  const zone = effect.zone ?? 'exile';
  // Assimilation Assessor (CR 607.2a): the cards the permanent exiled with its linked ability, which `linkedExile` names (its filter is applied there).
  const named =
    effect.objects.kind === 'linkedExile'
      ? resolveObjects(state, effect.objects, ctx, [])
      : (res.lastMoved ?? []);
  const cards = named.filter((id) => {
    const card = state.objects[id];
    return (
      card !== undefined &&
      card.zone === zone &&
      card.exiledFaceDown !== true &&
      matchesFilter(state, card, { ...effect.filter, zone }, ctx)
    );
  });
  // Tectonic Giant (CR 608.2d): the controller chooses one of the cards, and it is the card `moved` names afterwards.
  const opponent = effect.byController === true ? res.controller : opponentOf(state, res);
  if (cards.length === 0 || opponent === undefined) return done(state);
  return done(
    state,
    [],
    [
      {
        kind: 'opponentChoosesCard',
        seat: opponent,
        cards,
        chosen: null,
        ...(effect.keepChosen === true ? { keepChosen: true as const } : {}),
        ...(effect.zone === undefined ? {} : { zone: effect.zone }),
      },
    ],
  );
}

export function runOpponentChoosesCard(
  state: GameState,
  res: ResolutionContext,
  ins: OpponentChoosesCard,
): StepOutcome {
  // A card that left exile since (a new object, CR 400.7) is no longer one to choose.
  const zone = ins.zone ?? 'exile';
  const cards = ins.cards.filter((id) => state.objects[id]?.zone === zone);
  const rest = (res.lastMoved ?? []).filter((id) => !ins.cards.includes(id) || cards.includes(id));
  if (cards.length === 0) return { ...done(state), lastMoved: rest };
  const only = cards.length === 1 ? cards[0] : undefined;
  const picked: readonly ObjectId[] | null = ins.chosen ?? (only === undefined ? null : [only]);
  if (picked === null) {
    const info = sourceInfo(state, res.source);
    return {
      state,
      events: [],
      front: [],
      needs: {
        kind: 'chooseCards',
        seat: ins.seat,
        source: res.object,
        purpose: ins.keepChosen === true ? 'lookTake' : 'opponentChoice',
        zone,
        legal: cards,
        min: 1,
        max: 1,
        reveal: true,
        prompt:
          zone === 'library'
            ? `Choose one of the cards revealed by ${info?.name ?? 'this effect'}.`
            : `Choose one of the cards exiled by ${info?.name ?? 'this effect'}.`,
      },
    };
  }
  const events: GameEvent[] = [
    {
      kind: 'cardsChosen',
      seat: ins.seat,
      source: res.source,
      objects: picked,
      automatic: ins.chosen === null,
    },
  ];
  return {
    ...done(state, events),
    lastMoved: ins.keepChosen === true ? [...picked] : rest.filter((id) => !picked.includes(id)),
  };
}
