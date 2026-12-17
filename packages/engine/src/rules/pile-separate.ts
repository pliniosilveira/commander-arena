/**
 * "Reveal the top five cards of your library. An opponent separates those cards into two piles. Put one pile into your hand and the other into your graveyard." (Fact or Fiction,
 * D-303, D-579): the `revealAndSeparate` effect, run as one instruction that asks twice at most.
 *
 * In face-down mode, the separator looks privately, pile 1 stays hidden from the chooser, and public events report only pile 2's names and pile 1's size.
 * CR 700.3 (General): objects grouped into piles stay where they are (700.3c: the cards are still in the library while they are sorted), each is in exactly one pile (700.3a) and a
 * pile may hold no card (700.3d). CR 701.20 (Reveal): the cards are shown to every player (`cardsRevealed`, public) and do not move (701.20b).
 *
 *  1. The controller reveals the top `count` cards of their library (fewer when it holds fewer; none ends the effect).
 *  2. The separator chooses the cards of pile 1 (a `chooseCards` decision of purpose `separate`, `min` 0, the rest is pile 2). With fewer than two cards there is nothing to choose:
 *     every split of one card is the same choice for the other player, so all of it is pile 1 and the question is not asked.
 *  3. The chooser decides which pile goes where (a `chooseOption` decision of purpose `pile`, options `pile1` and `pile2`, the piles in `piles`); it is asked even when a pile is empty,
 *     because sending a pile to the hand or to the graveyard is a real choice.
 *  4. The chosen pile moves to `chosenTo` and the other to `otherTo`, as ordinary zone changes: the chosen pile first, then the other, each from the top of the library down (nothing in
 *     the CR orders cards put into a hand; CR 404.3 lets the owner arrange cards put into a graveyard together, which the engine does not offer for any effect). A commander asks its
 *     owner as it does for any move (CR 903.9b).
 *
 * "An opponent" is the one the controller chose when more than one is left in the game (`rules/choose-opponent.ts`, CR 608.2d, 801.5b), else the only one.
 *
 * `separateMovedPiles` (Boneyard Parley: "Exile up to five target creature cards from graveyards. An opponent separates those cards into two piles. Put all cards from the pile of your
 * choice onto the battlefield under your control and the rest into their owners' graveyards.") runs the same steps on the cards the effect before it exiled (`moved`), which stay in exile
 * while they are sorted (CR 700.3c) and are public already, so nothing is revealed. The pile chosen enters the battlefield together under the controller's control; the other goes to
 * its owners' graveyards.
 */
import type { Effect } from '../ast/types';
import type { ObjectId } from '../ids';
import type { GameEvent } from '../state/events';
import { getSeat } from '../state/ops';
import type { GameState, Instruction, ResolutionContext } from '../state/types';
import { opponentOf } from './choose-opponent';
import { derive } from './derive';
import { moveInstructions } from './effect-support';
import { sourceInfo } from './source-info';
import { done, type StepOutcome } from './step-outcome';

type PileSeparate = Extract<Instruction, { kind: 'pileSeparate' }>;
type RevealAndSeparate = Extract<Effect, { kind: 'revealAndSeparate' }>;
type SeparateMovedPiles = Extract<Effect, { kind: 'separateMovedPiles' }>;

/** The names of the cards, in the order given. A card with no definition (never the case for a card of a library) has no name. */
function namesOf(state: GameState, ids: readonly ObjectId[]): string[] {
  return ids.flatMap((id) => {
    const obj = state.objects[id];
    return obj === undefined ? [] : [derive(state, obj).name];
  });
}

/** The effect as it starts: reveals the top `count` cards and queues the instruction that sorts them. */
export function startPileSeparate(
  state: GameState,
  res: ResolutionContext,
  effect: RevealAndSeparate,
  count: number,
): StepOutcome {
  const cards = getSeat(state, res.controller).library.slice(0, Math.max(count, 0));
  if (cards.length === 0) return done(state);
  const opponent = opponentOf(state, res);
  if (opponent === undefined) return done(state);
  const byOpponent = effect.separator === 'opponent';
  const separator = byOpponent ? opponent : res.controller;
  const events: GameEvent[] =
    effect.faceDownPile === true
      ? [{ kind: 'topCardsLooked', seat: separator, count: cards.length }]
      : [
          {
            kind: 'cardsRevealed',
            seat: res.controller,
            cards: cards.flatMap((id) => {
              const card = state.objects[id]?.card;
              return card == null ? [] : [card];
            }),
            names: namesOf(state, cards),
            from: 'library',
          },
        ];
  return done(state, events, [
    {
      kind: 'pileSeparate',
      seat: res.controller,
      separator,
      chooser: byOpponent ? res.controller : opponent,
      cards,
      chosenTo: effect.chosenTo,
      otherTo: effect.otherTo,
      ...(effect.faceDownPile === true ? { faceDownPile: true as const } : {}),
      chosen: null,
    },
  ]);
}

/** The effect as it starts: the cards the effect before it exiled that are still in exile are sorted by an opponent, and the controller chooses the pile that enters. */
export function startMovedPileSeparate(
  state: GameState,
  res: ResolutionContext,
  _effect: SeparateMovedPiles,
): StepOutcome {
  const cards = (res.lastMoved ?? []).filter((id) => state.objects[id]?.zone === 'exile');
  if (cards.length === 0) return done(state);
  const opponent = opponentOf(state, res);
  if (opponent === undefined) return done(state);
  return done(
    state,
    [],
    [
      {
        kind: 'pileSeparate',
        seat: res.controller,
        separator: opponent,
        chooser: res.controller,
        cards,
        chosenTo: 'battlefield',
        otherTo: 'graveyard',
        zone: 'exile',
        chosen: null,
      },
    ],
  );
}

export function runPileSeparate(
  state: GameState,
  res: ResolutionContext,
  ins: PileSeparate,
): StepOutcome {
  const zone = ins.zone ?? 'library';
  const cards = ins.cards.filter((id) => state.objects[id]?.zone === zone);
  if (cards.length === 0) return done(state);
  const info = sourceInfo(state, res.source);

  // Step 2: the separator makes pile 1.
  if (ins.first === undefined) {
    if (
      ins.chosen === null &&
      (cards.length >= 2 || (ins.faceDownPile === true && cards.length === 1))
    ) {
      return {
        state,
        events: [],
        front: [],
        needs: {
          kind: 'chooseCards',
          seat: ins.separator,
          source: res.object,
          purpose: 'separate',
          zone,
          legal: cards,
          min: 0,
          max: cards.length,
          reveal: true,
          prompt: `Separate the ${zone === 'exile' ? 'exiled' : 'revealed'} cards into two piles: choose the cards of pile 1; the other cards are pile 2.`,
        },
      };
    }
    const chosen = ins.chosen;
    const first =
      (cards.length < 2 && ins.faceDownPile !== true) || chosen === null
        ? cards
        : cards.filter((id) => chosen.includes(id));
    const second = cards.filter((id) => !first.includes(id));
    const event: GameEvent =
      ins.faceDownPile === true
        ? {
            kind: 'faceDownPileSeparated',
            seat: ins.separator,
            faceUp: namesOf(state, second),
            faceDownCount: first.length,
          }
        : {
            kind: 'pilesSeparated',
            seat: ins.separator,
            ...(zone === 'exile' ? { exiled: true as const } : {}),
            first: namesOf(state, first),
            second: namesOf(state, second),
          };
    return done(state, [event], [{ ...ins, cards, first, chosen: null }]);
  }

  const first = ins.first.filter((id) => cards.includes(id));
  const second = cards.filter((id) => !first.includes(id));

  // Step 3: the chooser picks a pile.
  if (ins.pick === undefined) {
    return {
      state,
      events: [],
      front: [],
      needs: {
        kind: 'chooseOption',
        seat: ins.chooser,
        purpose: 'pile',
        options: ['pile1', 'pile2'],
        piles: {
          first,
          second,
          chosenTo: ins.chosenTo,
          otherTo: ins.otherTo,
          separator: ins.separator,
          receiver: ins.seat,
          ...(ins.faceDownPile === true
            ? { faceDownPile: 1 as const, faceDownCount: first.length }
            : {}),
          ...(ins.zone === undefined ? {} : { zone: ins.zone }),
        },
        source: res.object,
        sourceName: info?.name ?? '',
        sourceOracleText: info?.oracleText ?? '',
      },
    };
  }

  // Step 4: the chosen pile moves first, then the other.
  const chosenPile = ins.pick === 1 ? first : second;
  const otherPile = ins.pick === 1 ? second : first;
  const event: GameEvent = {
    kind: 'pileChosen',
    seat: ins.chooser,
    pile: ins.pick,
    names: ins.faceDownPile === true && ins.pick === 1 ? [] : namesOf(state, chosenPile),
    ...(ins.faceDownPile === true && ins.pick === 1 ? { faceDown: true as const } : {}),
  };
  // CR 401.4 (Jace, Architect of Thought): "the other on the bottom of your library in any order": the controller arranges the pile, which stays in the library meanwhile (rules/arrange.ts).
  const rest: Instruction[] =
    ins.otherTo === 'libraryBottom'
      ? otherPile.length === 0
        ? []
        : [
            {
              kind: 'arrange',
              purpose: 'bottom',
              seat: ins.seat,
              count: otherPile.length,
              cards: otherPile,
              arranged: null,
            },
          ]
      : moveInstructions(otherPile, ins.otherTo);
  // CR 110.2a, 608.2d (Boneyard Parley): the pile put onto the battlefield enters under the control of the player who put it there.
  const chosenMoves =
    ins.chosenTo === 'battlefield'
      ? moveInstructions(chosenPile, 'battlefield', 'top', false, 'you')
      : moveInstructions(chosenPile, ins.chosenTo);
  return done(state, [event], [...chosenMoves, ...rest]);
}
