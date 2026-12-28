/**
 * "Each player exiles cards from the top of their library until they exile a nonland card." (CR 701.13, 101.4, D-660): the `exileUntilFound` effect. Each player the selector names,
 * the active player first and then in turn order (CR 101.4), exiles cards from the top of their own library one at a time, face up, until one that the filter matches has been exiled
 * or their library is empty (a library with no such card is exiled to its end, and the player exiles nothing more: the effect does not make them lose, CR 121.4 is about drawing).
 * Every card exiled, by every player, is what `moved` names afterwards. Each move is an ordinary zone change (CR 400.7), so each card is a new object in exile and triggers what it
 * would; a commander exiled from a library may be put into the command zone at the next state-based check (CR 903.9a, as for any card exiled).
 */
import type { Effect } from '../ast/types';
import type { ObjectId } from '../ids';
import { shuffle } from '../rng';
import type { GameEvent } from '../state/events';
import { getSeat } from '../state/ops';
import type { ChosenTarget, GameState, Instruction, ResolutionContext } from '../state/types';
import { derive } from './derive';
import { amountOf, moveInstructions } from './effect-support';
import { manaValueOfCost } from './mana-value';
import { apnapOrder, matchesFilter, resolvePlayers, type SelectContext } from './select';
import { done, type StepOutcome } from './step-outcome';
import { moveObject } from './zones';

export function runExileUntilFound(
  state: GameState,
  res: ResolutionContext,
  effect: Extract<Effect, { kind: 'exileUntilFound' }>,
  ctx: SelectContext,
  targets: readonly ChosenTarget[],
): StepOutcome {
  let next = state;
  const events: GameEvent[] = [];
  const exiled: ObjectId[] = [];
  const found: ObjectId[] = [];
  const back: Instruction[] = [];
  for (const seat of apnapOrder(state, resolvePlayers(state, effect.players, ctx, targets))) {
    const rest: ObjectId[] = [];
    // CR 202.3, 701.13 (Tasha's Hideous Laughter): the mana value of the cards this player has exiled so far, for `totalManaValue`.
    let total = 0;
    // CR 701.13, 107.3c (Auspicious Starrix): "until you exile X permanent cards": the cards the filter matched so far, and how many are wanted (read once, as the effect runs).
    let matched = 0;
    const wanted = effect.count === undefined ? undefined : amountOf(next, effect.count, ctx, []);
    while (wanted === undefined || matched < wanted) {
      const top = getSeat(next, seat).library[0];
      const card = top === undefined ? undefined : next.objects[top];
      if (top === undefined || card === undefined) break;
      // The card is looked at where it is, in the library, before it moves (the filter describes cards in a library).
      if (effect.totalManaValue !== undefined)
        total += manaValueOfCost(derive(next, card).manaCost, card);
      const match =
        effect.totalManaValue !== undefined
          ? total >= effect.totalManaValue
          : matchesFilter(
              next,
              card,
              { ...effect.filter, zone: 'library' },
              { controller: seat, source: res.source },
            );
      const moved = moveObject(next, { object: top, to: 'exile' });
      // A move to exile never asks the commander question (CR 903.9b is for the hand and the library).
      if (moved.kind !== 'done') break;
      next = moved.state;
      events.push(...moved.events);
      if (moved.newObject !== null) exiled.push(moved.newObject);
      if (match) {
        found.push(...(moved.newObject === null ? [] : [moved.newObject]));
        matched += 1;
        if (wanted === undefined) break;
        continue;
      }
      rest.push(...(moved.newObject === null ? [] : [moved.newObject]));
    }
    // CR 401.4 (Guff Rewrites History): "then puts the rest on the bottom of their library in a random order": the order is the seeded generator's, nobody sees or chooses it.
    if (effect.restToBottom === true && rest.length > 0) {
      const [order, rng] = shuffle(rest, next.rng);
      next = { ...next, rng };
      for (const card of order) {
        const back = moveObject(next, { object: card, to: 'library', position: 'bottom' });
        if (back.kind !== 'done') continue;
        next = back.state;
        events.push(...back.events);
      }
    }
    // CR 701.24c, 903.9b (Wand of Wonder): "then shuffles the rest into their library": the moves go through the interpreter, which asks about a commander, and the shuffle follows
    // them whether or not there was a card to put back.
    if (effect.shuffleRest === true) {
      // `notMoved`: the cards put back are not what `moved` names (the cards found are).
      back.push(
        ...moveInstructions(rest, 'library', 'top').map((move) => ({
          ...move,
          notMoved: true as const,
        })),
        { kind: 'shuffle', seat },
      );
    }
  }
  if (effect.shuffleRest === true) return { ...done(next, events, back), lastMoved: found };
  // CR 701.13, 401.4, 110.2a (Venture Forth): the card found goes onto the battlefield, the others on the bottom of the library in a random order (the seeded generator's).
  // CR 701.13, 608.2d, 110.2a (Illuna, Apex of Wishes): the card found goes onto the battlefield or into the hand, as its controller chooses; the other cards stay exiled.
  if (effect.outcome?.found === 'battlefieldOrHand') {
    const moved = { kind: 'moved' } as const;
    const choose: Instruction[] =
      found.length === 0
        ? []
        : [
            {
              kind: 'chooseOne',
              options: [
                {
                  label: 'Put it onto the battlefield',
                  effect: {
                    kind: 'moveToZone',
                    objects: moved,
                    to: 'battlefield',
                    controller: 'you',
                  },
                },
                {
                  label: 'Put it into your hand',
                  effect: { kind: 'moveToZone', objects: moved, to: 'hand' },
                },
              ],
              chosen: null,
            },
          ];
    return { ...done(next, events, choose), lastMoved: found };
  }
  if (effect.outcome !== undefined) {
    const rest = exiled.filter((id) => !found.includes(id));
    const [order, rng] = shuffle(rest, next.rng);
    const moves = [
      ...(found.length === 0 ? [] : moveInstructions(found, 'battlefield', 'top', false, 'you')),
      ...moveInstructions(order, 'library', 'bottom'),
    ];
    return { ...done({ ...next, rng }, events, moves), lastMoved: exiled };
  }
  return {
    ...done(next, events),
    lastMoved: effect.restToBottom === true || effect.onlyFound === true ? found : exiled,
  };
}
