/**
 * "Reveal the top ten cards of your library. Starting with the next opponent in turn order, each opponent chooses a different nonland card from among them. Put the chosen cards into
 * your hand and the rest on the bottom of your library in a random order." (Manifold Insights, CR 701.20a, 101.4, 608.2d, 401.4): the `revealOpponentsChoose` effect, run as one
 * instruction that asks each opponent in turn.
 *
 *  1. The controller reveals the top `count` cards of their library (`cardsRevealed`, public; they stay in the library, CR 701.20b). The cards the filter matches may be chosen.
 *  2. Each opponent still in the game, in turn order starting with the one after the controller (CR 101.4), chooses one card that no opponent before them chose. With one such card
 *     nothing is asked; with none the opponent chooses nothing and is not asked.
 *  3. The chosen cards go into the controller's hand (in the order chosen) and the cards left go to the bottom of the controller's library in an order from the seeded generator.
 *
 * The decision is a `chooseCards` of purpose `opponentChoice` in the library, with `receiver` the controller, who is given the card (an agent chooses the card worst for the receiver).
 */
import type { Effect } from '../ast/types';
import type { ObjectId } from '../ids';
import type { GameEvent } from '../state/events';
import { getSeat, opponentsOf, turnOrderRank } from '../state/ops';
import type { GameState, Instruction, ResolutionContext } from '../state/types';
import { opponentOf } from './choose-opponent';
import { derive } from './derive';
import { moveInstructions } from './effect-support';
import { bottomInRandomOrder } from './look-take';
import { matchesFilter, type SelectContext } from './select';
import { sourceInfo } from './source-info';
import { done, type StepOutcome } from './step-outcome';

type OpponentsChoose = Extract<Instruction, { kind: 'opponentsChoose' }>;

/** The effect as it starts: reveals the top `count` cards and queues the instruction that has each opponent choose. */
export function startOpponentsChoose(
  state: GameState,
  res: ResolutionContext,
  effect: Extract<Effect, { kind: 'revealOpponentsChoose' }>,
  count: number,
  ctx: SelectContext,
): StepOutcome {
  const cards = getSeat(state, res.controller).library.slice(0, Math.max(count, 0));
  if (cards.length === 0) return done(state);
  const eligible = cards.filter((id) => {
    const card = state.objects[id];
    return (
      card !== undefined && matchesFilter(state, card, { ...effect.filter, zone: 'library' }, ctx)
    );
  });
  // CR 101.4: the opponents choose in turn order starting with the player after the controller. "An opponent chooses one of them" is the one the controller chose (CR 608.2d).
  const one = effect.picker === 'oneOpponent' ? opponentOf(state, res) : undefined;
  const opponents =
    effect.picker === 'oneOpponent'
      ? one === undefined
        ? []
        : [one]
      : opponentsOf(state, res.controller).sort(
          (a, b) =>
            turnOrderRank(state, res.controller, a) - turnOrderRank(state, res.controller, b),
        );
  const event: GameEvent = {
    kind: 'cardsRevealed',
    seat: res.controller,
    cards: cards.flatMap((id) => {
      const card = state.objects[id]?.card;
      return card == null ? [] : [card];
    }),
    names: cards.flatMap((id) => {
      const obj = state.objects[id];
      return obj === undefined ? [] : [derive(state, obj).name];
    }),
    from: 'library',
  };
  return done(
    state,
    [event],
    [
      {
        kind: 'opponentsChoose',
        ...(effect.chosenTo === 'graveyard' ? { toGraveyard: true as const } : {}),
        cards,
        eligible,
        opponents,
        taken: [],
        chosen: null,
      },
    ],
  );
}

export function runOpponentsChoose(
  state: GameState,
  res: ResolutionContext,
  ins: OpponentsChoose,
): StepOutcome {
  // A card that left the library since is a new object (CR 400.7) and is no longer one of the revealed cards.
  const inLibrary = (id: ObjectId): boolean => state.objects[id]?.zone === 'library';
  const cards = ins.cards.filter(inLibrary);
  const left = ins.eligible.filter((id) => inLibrary(id) && !ins.taken.includes(id));
  const [opponent, ...later] = ins.opponents.filter((s) => !getSeat(state, s).hasLost);
  if (opponent === undefined || left.length === 0) {
    // Step 3: the cards chosen go into the hand, the rest to the bottom in a random order.
    const taken = ins.taken.filter(inLibrary);
    const rest = cards.filter((id) => !taken.includes(id));
    if (ins.toGraveyard === true) {
      return done(
        state,
        [],
        [...moveInstructions(taken, 'graveyard'), ...moveInstructions(rest, 'hand')],
      );
    }
    const bottomed = bottomInRandomOrder(state, res.controller, rest);
    return done(bottomed.state, bottomed.events, [
      ...moveInstructions(taken, 'hand'),
      ...bottomed.front,
    ]);
  }
  const only = left.length === 1 ? left[0] : undefined;
  const picked: readonly ObjectId[] | null = ins.chosen ?? (only === undefined ? null : [only]);
  if (picked === null) {
    const info = sourceInfo(state, res.source);
    return {
      state,
      events: [],
      front: [],
      needs: {
        kind: 'chooseCards',
        seat: opponent,
        source: res.object,
        purpose: 'opponentChoice',
        zone: 'library',
        legal: left,
        min: 1,
        max: 1,
        reveal: true,
        // The receiver is who is given the card; with the card going to the graveyard nobody is, and the chooser takes away the best one.
        ...(ins.toGraveyard === true ? {} : { receiver: res.controller }),
        prompt: `Choose a card revealed by ${info?.name ?? 'this effect'}; its controller puts it into their ${ins.toGraveyard === true ? 'graveyard' : 'hand'}.`,
      },
    };
  }
  const events: GameEvent[] = [
    {
      kind: 'cardsChosen',
      seat: opponent,
      source: res.source,
      objects: picked,
      automatic: ins.chosen === null,
    },
  ];
  const next: OpponentsChoose = {
    ...ins,
    cards,
    opponents: later,
    taken: [...ins.taken, ...picked],
    chosen: null,
  };
  return done(state, events, [next]);
}
