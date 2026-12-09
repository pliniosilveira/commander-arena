/**
 * "Each player shuffles all permanents they own into their library, then reveals that many cards from the top of their library. Each player puts all artifact, creature, and land cards
 * revealed this way onto the battlefield, then does the same for enchantment cards, then puts all cards revealed this way that weren't put onto the battlefield on the bottom of their
 * library." (Warp World; CR 701.24 Shuffle, 701.20a Reveal, 101.4, 110.2a, 303.4f, 401.4, 608.2c): the `shuffleOwnedRevealPut` effect, run in stages as instructions.
 *
 * 1. `startShuffleOwned` counts the permanents each player owns on the battlefield (a token counts, and so does a commander that its owner then puts into the command zone, 903.9b),
 *    moves them all to the top of their owners' libraries together (a token ceases to exist there, CR 111.7), shuffles each of those libraries and goes on to the reveal.
 * 2. `warpReveal` (stage `reveal`) reveals the top `count` cards of each library, in turn order from the active player (a library with fewer cards reveals all of them).
 * 3. `warpReveal` (stage `put`, one for each filter of `stages`) puts every card revealed that is still in a library and that the filter matches onto the battlefield under its owner's
 *    control, the cards of all the players together. An Aura chooses what it enchants among the permanents that were on the battlefield before this stage (it enters at the same time as
 *    the others, CR 303.4f), and stays in the library when it cannot enchant anything (CR 303.4g).
 * 4. The cards revealed that are still in a library then go on the bottom of their owners' libraries, each owner choosing the order (CR 401.4, `ownersArrange`).
 */
import type { Effect } from '../ast/types';
import type { ObjectId } from '../ids';
import type { GameEvent } from '../state/events';
import { getSeat } from '../state/ops';
import type { ChosenTarget, GameState, Instruction, ResolutionContext } from '../state/types';
import { withAuraEntries } from './aura-entry';
import { derive } from './derive';
import { moveInstructions } from './effect-support';
import { apnapOrder, matchesFilter, resolvePlayers, type SelectContext } from './select';
import { recordTogether } from './simultaneous';
import { done, type StepOutcome } from './step-outcome';

type WarpReveal = Extract<Instruction, { kind: 'warpReveal' }>;

/** The effect as it starts: every permanent the players own goes into their libraries, which are then shuffled and revealed from. */
export function startShuffleOwned(
  state: GameState,
  effect: Extract<Effect, { kind: 'shuffleOwnedRevealPut' }>,
  ctx: SelectContext,
  targets: readonly ChosenTarget[],
): StepOutcome {
  const seats = apnapOrder(
    state,
    resolvePlayers(state, effect.players, ctx, targets).filter(
      (seat) => !getSeat(state, seat).hasLost,
    ),
  );
  const counts = seats.map((seat) => ({
    seat,
    owned: state.battlefield.filter((id) => state.objects[id]?.owner === seat),
  }));
  const moves = moveInstructions(
    counts.flatMap((c) => c.owned),
    'library',
    'top',
  );
  const together = recordTogether(state, moves);
  return done(
    together.state,
    [],
    [
      ...together.instructions,
      ...counts.map((c): Instruction => ({ kind: 'shuffle', seat: c.seat })),
      {
        kind: 'warpReveal',
        stage: 'reveal',
        counts: counts.map((c) => ({ seat: c.seat, count: c.owned.length })),
        stages: effect.stages,
        revealed: [],
        index: 0,
      },
    ],
  );
}

export function runWarpReveal(
  state: GameState,
  res: ResolutionContext,
  ins: WarpReveal,
): StepOutcome {
  if (ins.stage === 'reveal') {
    const events: GameEvent[] = [];
    const revealed: ObjectId[] = [];
    for (const { seat, count } of ins.counts) {
      const top = getSeat(state, seat).library.slice(0, Math.max(0, count));
      const cards = top.flatMap((id) => {
        const obj = state.objects[id];
        return obj === undefined || obj.card === null ? [] : [{ id, obj }];
      });
      if (cards.length === 0) continue;
      events.push({
        kind: 'cardsRevealed',
        seat,
        cards: cards.map((c) => c.obj.card as NonNullable<typeof c.obj.card>),
        names: cards.map((c) => derive(state, c.obj).name),
        from: 'library',
      });
      revealed.push(...cards.map((c) => c.id));
    }
    return done(state, events, [{ ...ins, stage: 'put', revealed, index: 0 }]);
  }
  const stillThere = ins.revealed.filter((id) => state.objects[id]?.zone === 'library');
  const stage = ins.stages[ins.index];
  if (stage === undefined) {
    // CR 401.4: "puts all cards revealed this way that weren't put onto the battlefield on the bottom of their library": each owner arranges theirs.
    if (stillThere.length === 0) return done(state);
    return done(
      state,
      [],
      [
        {
          kind: 'effect',
          effect: {
            kind: 'moveToZone',
            objects: { kind: 'boundObjects', ids: stillThere, zone: 'library' },
            to: 'library',
            position: 'bottom',
            ownersArrange: true,
          },
        },
      ],
    );
  }
  const matching = stillThere.filter((id) => {
    const card = state.objects[id];
    return (
      card !== undefined &&
      matchesFilter(
        state,
        card,
        { ...stage, zone: 'library' },
        { controller: card.owner, source: res.source },
      )
    );
  });
  // CR 110.2a, 303.4f: each card enters under its owner's control; an Aura enchants a permanent already there before this stage.
  const entering = withAuraEntries(
    state,
    moveInstructions(matching, 'battlefield', 'top', false, 'owner'),
    undefined,
    [...state.battlefield],
  );
  return done(state, [], [...entering, { ...ins, index: ins.index + 1 }]);
}
