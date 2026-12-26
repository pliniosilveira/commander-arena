/**
 * The question of "If ~ is your commander, choose a color before the game begins." (CR 103.2c, 607.2p, 903.4b): each player with such a commander chooses one of the five colors, in turn
 * order from the starting player, before the opening hands are drawn (CR 103.5). A game without such a commander asks nothing and goes straight to the hands.
 *
 * CR 903.4b has the choice apply during deck construction, so the color offered is one with which the deck is legal (CR 903.5c); the choice itself is revealed as the commander is put into the
 * command zone (CR 103.2c), which comes before the libraries are shuffled (CR 103.3). `createGame` shuffles first and asks after: nobody has seen a card yet, so nothing is given away.
 */
import type { Color } from '../characteristics';
import { COLORS } from '../characteristics';
import type { CardId, SeatId } from '../ids';
import type { ChooseOptionDecision } from '../state/decisions';
import { definitionOf, getObject, getSeat, seatsInOrder } from '../state/ops';
import type { GameState } from '../state/types';
import { choosesCommanderColor } from './commander-chosen-color';
import { commanderIdentity } from './commander-colors';
import { dealOpeningHands } from './mulligan';
import type { Outcome } from './priority';
import { setPending } from './set-pending';

/** The commanders of the seat whose color is still to be chosen, in order. */
function unchosen(state: GameState, seat: SeatId): CardId[] {
  return getSeat(state, seat).commanders.filter(
    (card) =>
      state.cards[card]?.chosenColor === undefined &&
      choosesCommanderColor(definitionOf(state, card).faces[0]?.abilities ?? []),
  );
}

/** How many cards of the seat's deck, its commanders left out and its companion included, have each color in their color identity (CR 903.4). */
function deckColors(state: GameState, seat: SeatId): Record<Color, number> {
  const counts: Record<Color, number> = { W: 0, U: 0, B: 0, R: 0, G: 0 };
  const companion = getSeat(state, seat).companion;
  const definitions = [
    ...Object.values(state.cards)
      .filter((c) => c.owner === seat && !c.isCommander)
      .map((c) => c.definition),
    ...(companion === undefined || companion.brought ? [] : [companion.definition]),
  ];
  for (const index of definitions) {
    for (const color of new Set(state.definitions[index]?.colorIdentity ?? [])) counts[color] += 1;
  }
  return counts;
}

/**
 * The colors that keep the deck legal (CR 903.4b, 903.5c): with the color, every color a card of the deck has is in the commanders' identity, or can still be given by another commander
 * whose color is chosen next. When no color does that (the deck was not checked, or is not a legal one) the engine has nothing to go by and offers all five.
 */
function legalColors(
  state: GameState,
  seat: SeatId,
  counts: Readonly<Record<Color, number>>,
): readonly Color[] {
  const identity = commanderIdentity(state, seat);
  const missing = COLORS.filter((c) => counts[c] > 0 && !identity.includes(c));
  const later = unchosen(state, seat).length - 1;
  const legal = COLORS.filter((c) => missing.filter((m) => m !== c).length <= later);
  return legal.length === 0 ? COLORS : legal;
}

/** The next color to choose before the game begins, or, when none is left, the opening hands and the first mulligan decision. */
export function askCommanderColor(state: GameState): GameState {
  for (const seat of seatsInOrder(state, state.turn.activeSeat)) {
    const card = unchosen(state, seat)[0];
    if (card === undefined) continue;
    const source = getSeat(state, seat).command.find((id) => getObject(state, id).card === card);
    if (source === undefined) continue;
    const def = definitionOf(state, card);
    const counts = deckColors(state, seat);
    return setPending(
      // The round of mulligans has not begun: nobody has kept or declared, and no hand is dealt.
      { ...state, mulliganRound: { kept: [], declared: [] } },
      {
        kind: 'chooseOption',
        purpose: 'commanderColor',
        seat,
        source,
        sourceName: def.name,
        sourceOracleText: def.faces[0]?.oracleText ?? '',
        options: legalColors(state, seat, counts),
        deckColors: counts,
      },
    );
  }
  return dealOpeningHands(state);
}

/** The answer: the color stays with the card for the whole game (CR 607.2p, 903.4b). Null when it is not one of the colors offered. */
export function answerCommanderColor(
  state: GameState,
  d: ChooseOptionDecision,
  option: string,
): Outcome | null {
  const color = COLORS.find((c) => c === option);
  const card = getObject(state, d.source).card;
  const instance = card === null ? undefined : state.cards[card];
  if (color === undefined || !d.options.includes(option) || instance === undefined) return null;
  return {
    state: askCommanderColor({
      ...state,
      pending: null,
      cards: { ...state.cards, [instance.id]: { ...instance, chosenColor: color } },
    }),
    events: [
      { kind: 'optionChosen', seat: d.seat, source: d.source, purpose: 'commanderColor', option },
    ],
  };
}
