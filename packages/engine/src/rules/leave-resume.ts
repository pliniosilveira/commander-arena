/**
 * The game goes on after a player conceded while a decision of theirs was pending (CR 104.3a, 800.4): the process that asked them continues without
 * them, instead of being dropped. `leaveGame` has already removed them (CR 800.4a); `asked` is the decision they were answering.
 *
 * - A resolution that asked them whether to pay a cost, or for the payment ("unless that player pays", Ward, "counter it unless its controller pays"):
 *   CR 800.4f, the cost is not paid. The instruction that asked finds the payer gone and goes on as if they did not pay (`runCounterUnlessPays`),
 *   and the rest of the resolution follows at once. A resolution of an object of theirs has ended: the object left the game or ceased to exist.
 * - Their declaration of blockers, or the payment of its cost (CR 509.1d): the other defending players still declare theirs, in turn order (CR 802.4).
 * - Their choice of which creatures attack, made for the active player ("You choose which creatures attack this turn", CR 508.1): the effect ended with them, and the active player declares.
 * - Their discard to hand size in the cleanup step (CR 514.1): their hand left the game with them, and the cleanup step goes on with no priority
 *   (CR 514.3), so the turn ends.
 * - A choice that is not about a cost, asked by the resolution of a spell or ability of another player still in the game (CR 800.4g): the resolution goes on from the
 *   instruction that asked. It asks the question again: a question about what they owned finds nothing left to choose from (CR 800.4a) and is skipped, any other is
 *   made by another player the controller chooses (rules/stand-in.ts).
 * - A decision of the mulligan process (CR 103.5: whether to take a mulligan, the cards to put on the bottom) or of the opening-hand actions (CR 103.6): the other players
 *   go on with the process, then the first turn begins (CR 103.8, 800.4k: the next player in turn order takes it when the starting player has left).
 * - The color of a commander chosen before the game begins (CR 903.4b): the other players choose theirs, then the opening hands are drawn.
 * - Anything else (priority, their own spell or ability being put on the stack): the next player in turn order still in the game receives priority (CR 800.4a, 800.4j).
 */
import type { PendingDecision } from '../state/decisions';
import type { GameEvent } from '../state/events';
import { getSeat } from '../state/ops';
import type { GameState } from '../state/types';
import { resumeAttackers, resumeBlockers } from './combat-flow';
import { askCommanderColor } from './commander-color-choice';
import { afterDiscard, afterResolution } from './flow';
import { nextDeclaration, resumeOpeningHand } from './mulligan';
import { grantPriority, type Outcome } from './priority';
import { continueResolution } from './stack';
import { isCostQuestion } from './stand-in';
import { collectTriggers } from './triggers';

export function goOnAfterLeaving(
  input: GameState,
  asked: PendingDecision | null,
  prior: readonly GameEvent[],
  midCast = false,
): Outcome {
  // What the leaving triggered (an initiative handed on, CR 726.4) waits to go on the stack, as at any other point where the game goes on.
  const state = collectTriggers(input, prior);
  // CR 103.5, 103.6: the game has not begun; the others go on with the mulligans or the opening-hand actions.
  // CR 903.4b: the color of a commander, asked before the opening hands: the others are still asked theirs, then the hands are drawn.
  if (asked?.kind === 'chooseOption' && asked.purpose === 'commanderColor') {
    return { state: askCommanderColor(state), events: [] };
  }
  if (asked?.kind === 'mulligan' || asked?.kind === 'mulliganBottom') return nextDeclaration(state);
  if (
    (asked?.kind === 'confirmOptional' && asked.purpose === 'openingHand') ||
    (asked?.kind === 'chooseCards' && asked.purpose === 'openingExile')
  ) {
    return resumeOpeningHand(state, asked);
  }
  const res = state.resolution;
  const head = res?.queue[0];
  if (
    res !== null &&
    state.objects[res.object]?.zone === 'stack' &&
    (head?.kind === 'unlessPays' ||
      head?.kind === 'counterUnlessPays' ||
      // Join forces: a player who left is skipped and the others still pay.
      (head?.kind === 'payTogether' && !getSeat(state, res.controller).hasLost))
  ) {
    return goOn(state);
  }
  // CR 800.4g: a choice of the resolution of another player's spell or ability that is not about a cost.
  if (
    res !== null &&
    state.objects[res.object]?.zone === 'stack' &&
    !getSeat(state, res.controller).hasLost &&
    asked !== null &&
    asked.kind !== 'priority' &&
    !midCast &&
    !isCostQuestion(asked) &&
    head !== undefined &&
    head.kind !== 'payAmount'
  ) {
    return goOn(state);
  }
  const cleared: GameState = { ...state, resolution: null };
  if (res === null && state.casting === null && asked !== null) {
    if (
      asked.kind === 'declareBlockers' ||
      (asked.kind === 'payMana' && asked.purpose === 'blockTax')
    ) {
      return resumeBlockers(cleared);
    }
    // CR 800.4a (Master Warcraft): the player who was choosing the attackers of another player left, and the effect that gave them the choice ended with them.
    if (asked.kind === 'declareAttackers' && asked.attackingPlayer !== undefined) {
      return resumeAttackers(cleared);
    }
    if (asked.kind === 'discard' && state.turn.step === 'cleanup') return afterDiscard(cleared);
  }
  return grantPriority(cleared, asked?.seat ?? state.turn.activeSeat);
}

/** The resolution goes on from the instruction at the head of its queue, and when it is done the flow goes on as after any resolution. */
function goOn(state: GameState): Outcome {
  const out = continueResolution(state, []);
  if (out.paused) return { state: out.state, events: out.events };
  const after = afterResolution(out.state, out.events);
  return { state: after.state, events: [...out.events, ...after.events] };
}
