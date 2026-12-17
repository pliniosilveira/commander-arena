/**
 * "Target opponent reveals a card at random from their hand. If it's an instant or sorcery card, exile it. ..." (Planeswalker's Mischief; CR 701.20a Reveal, 406.3): the
 * `revealRandomFromHand` effect.
 *
 * The player the selector names reveals one card of their own hand, chosen by the game's random number generator (the seeded generator stored in the state, so a game replays move
 * for move): a `cardsRevealed` event, public, and the card stays in the hand. When `ifMatches` describes it, `onMatch` runs as the controller of the effect ("you" is whoever
 * controls the ability, not the player who revealed), with the card revealed as what `moved` names; otherwise nothing more happens. An empty hand reveals nothing.
 */
import type { Effect } from '../ast/types';
import type { ObjectId } from '../ids';
import { shuffle } from '../rng';
import { getSeat } from '../state/ops';
import type { ChosenTarget, GameState, Instruction, ResolutionContext } from '../state/types';
import { derive } from './derive';
import { matchesFilter, resolvePlayers, type SelectContext } from './select';
import { done, type StepOutcome } from './step-outcome';

/**
 * What `onMatch` does, as instructions: the card revealed is `moved` for the first one; each later one reads what the one before it moved (CR 608.2c: the instructions of a
 * sequence are followed in order, and "it" is the card the one before moved, e.g. the card as it is now in exile).
 */
function onMatchInstructions(onMatch: Effect, revealed: ObjectId): Instruction[] {
  const effects = onMatch.kind === 'sequence' ? onMatch.effects : [onMatch];
  return effects.map((e, i) => ({
    kind: 'effect' as const,
    effect: e,
    ...(i === 0 ? { moved: [revealed] } : { step: true as const }),
  }));
}

export function runRevealRandomFromHand(
  state: GameState,
  res: ResolutionContext,
  effect: Extract<Effect, { kind: 'revealRandomFromHand' }>,
  ctx: SelectContext,
  targets: readonly ChosenTarget[],
): StepOutcome {
  const [seat] = resolvePlayers(state, effect.player, ctx, targets);
  const hand = seat === undefined ? [] : getSeat(state, seat).hand;
  if (seat === undefined || hand.length === 0) return done(state);
  const [shuffled, rng] = shuffle(hand, state.rng);
  const [picked] = shuffled;
  const card = picked === undefined ? undefined : state.objects[picked];
  const next = { ...state, rng };
  if (picked === undefined || card === undefined || card.card === null) return done(next);
  const events = [
    {
      kind: 'cardsRevealed' as const,
      seat,
      cards: [card.card],
      names: [derive(next, card).name],
      from: 'hand' as const,
    },
  ];
  const matches = matchesFilter(
    next,
    card,
    { ...effect.ifMatches, zone: 'hand' },
    { controller: seat, source: res.source },
  );
  return done(next, events, matches ? onMatchInstructions(effect.onMatch, picked) : []);
}
