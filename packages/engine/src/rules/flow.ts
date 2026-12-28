/**
 * Turn structure and priority passing (CR 500-514, 117, 405.5).
 *
 * The engine always waits on one decision. This module is what runs between decisions: turn-based
 * actions, giving priority, resolving the stack when everyone passes, ending steps and phases, and
 * the cleanup step with its "another cleanup step" repeat (CR 514.3a).
 *
 * Combat: with no attacker declared the declare blockers and combat
 * damage steps are skipped (CR 508.8) and the other combat steps still give priority (CR 508.2, 511.1).
 */
import type { ObjectId, SeatId } from '../ids';
import type { NewDecision } from '../state/decisions';
import type { GameEvent } from '../state/events';
import {
  allocateTimestamp,
  getObject,
  getSeat,
  patchObject,
  patchSeat,
  seatAfter,
  seatsInOrder,
} from '../state/ops';
import type { DelayedTrigger, ExtraTurnRider, GameState, PhaseId, StepId } from '../state/types';
import { EMPTY_TURN_LOG } from '../state/types';
import { bindThoseCreatures } from './added-combat';
import { beginCombatRecord } from './attack-random-opponent';
import { endCombat } from './combat';
import { beginCombatStep, nextCombatStep } from './combat-flow';
import {
  expireEndOfCombatEffects,
  expireEndOfTurnEffects,
  expireEndStepEffects,
  expireLeftSeatTurnStartEffects,
  expireTurnStartEffects,
  expireUntapStepEffects,
} from './continuous';
import { controllerOf } from './control';
import { settleDayNight, untapStepDayNight } from './day-night';
import { derive } from './derive';
import { performDrawExile } from './draw-exile';
import { type DrawRow, drawQuestion, drawRows } from './draw-order';
import { drawReplacementOf } from './draw-replace';
import {
  bottomRevealed,
  drawRevealKindQuestion,
  isRevealSource,
  optionalDrawCandidate,
  optionalDrawQuestion,
  performDrawReveal,
} from './draw-reveal';
import { performDredge } from './dredge';
import { drawCard } from './effect-support';
import { performStateBasedActionsOnly } from './end-combat-sba';
import { heldByLullaby, releaseHeldCreatures } from './held-creatures';
import { discardOne } from './madness';
import { emptyManaPools } from './mana-engine';
import {
  drawRevealOffer,
  miracleQuestion,
  noteMiracleReveal,
  revealMiracleEvents,
} from './miracle';
import { phaseInFor } from './phasing';
import { grantPriority, type Outcome } from './priority';
import { hasOptionalUntap, hasRestriction } from './restrictions';
import { addLoreCounters } from './saga';
import { setPending } from './set-pending';
import { settle } from './settle';
import {
  drawStepIsSkipped,
  extraTurnIsSkipped,
  skipTurnIfOwed,
  skipUntapStepIfOwed,
} from './skip-turns';
import { resolveTop } from './stack';
import { keepsDamage, maximumHandSizeOf } from './statics';
import { collectTriggers } from './triggers';
import { takeTurnControl } from './turn-control';
import { untapPermanent } from './untap';
import { untapForOthers } from './untap-others';

/** Steps in order. Declare blockers and combat damage are skipped without attackers (CR 508.8). */
const STEP_ORDER: readonly StepId[] = [
  'untap',
  'upkeep',
  'draw',
  'precombatMain',
  'beginningOfCombat',
  'declareAttackers',
  'endOfCombat',
  'postcombatMain',
  'end',
  'cleanup',
];

/** The step that ends each phase but the ending one (CR 500.1): what is left of it is done when this step ends, and an added phase may follow (CR 500.8). */
const PHASE_LAST_STEP: readonly StepId[] = [
  'draw',
  'precombatMain',
  'endOfCombat',
  'postcombatMain',
];

/** The first step of the phase that follows each phase of the turn's own sequence (CR 500.1), for the turn to go on after added phases. */
const FIRST_STEP_AFTER: Record<PhaseId, StepId> = {
  beginning: 'precombatMain',
  precombatMain: 'beginningOfCombat',
  combat: 'postcombatMain',
  postcombatMain: 'end',
  ending: 'end',
};

const PHASE_OF: Record<StepId, PhaseId> = {
  untap: 'beginning',
  upkeep: 'beginning',
  draw: 'beginning',
  precombatMain: 'precombatMain',
  beginningOfCombat: 'combat',
  declareAttackers: 'combat',
  declareBlockers: 'combat',
  firstStrikeDamage: 'combat',
  combatDamage: 'combat',
  endOfCombat: 'combat',
  postcombatMain: 'postcombatMain',
  end: 'ending',
  cleanup: 'ending',
};

function join(a: Outcome, b: Outcome): Outcome {
  return { state: b.state, events: [...a.events, ...b.events] };
}

/**
 * CR 508.6: the players the seat whose turn has just ended attacked, kept for "players who attacked you during their last turn". A seat that attacked nobody and has no earlier entry adds
 * nothing, so the state of a game where nobody ever attacked is as it was.
 */
function rolledAttackedLastTurn(state: GameState): Pick<GameState, 'attackedLastTurn'> {
  const seat = state.turn.activeSeat;
  const attacked = [...new Set(state.turnLog.attackedPlayers.map((a) => a.player))];
  const before = state.attackedLastTurn;
  if (attacked.length === 0 && before?.[seat] === undefined) {
    return before === undefined ? {} : { attackedLastTurn: before };
  }
  return { attackedLastTurn: { ...(before ?? {}), [seat]: attacked } };
}

/**
 * Begins a new turn for `seat` (CR 500.1). `extra`: the turn is an extra turn (CR 500.7) added after the turn of the player `resumeAfter`, whom the turn order goes on from
 * once the extra turns are taken.
 */
export function startTurn(
  state: GameState,
  seat: SeatId,
  extra?: { readonly resumeAfter: SeatId },
): Outcome {
  const [stamp, s1] = allocateTimestamp(state);
  // CR 702.30a (D-127): the start of the seat's previous turn is kept for "since the beginning of your last upkeep".
  let next = patchSeat(s1, seat, {
    turnStartTimestamp: stamp,
    previousTurnStartTimestamp: getSeat(s1, seat).turnStartTimestamp,
    // D-149: "your first, second, or third turn of the game".
    turnsTaken: getSeat(s1, seat).turnsTaken + 1,
  });
  // CR 121.1: "each turn" counts of draws start over for every player (the `drawn` trigger's `nth`, D-111),
  // and so does the life each player lost (Spectacle, CR 702.137a, D-124) and the count of spells each cast (Storm,
  // CR 702.40a, D-129).
  // Issue 345: what each player cast in the turn that has just ended, kept for "last turn" conditions.
  next = {
    ...next,
    lastTurnSpellsCast: next.seats.map((s) => s.spellsCastThisTurn),
    // CR 502.2, 731.2: whose turn it was, for the day and night check of the untap step.
    lastTurnActiveSeat: state.turn.activeSeat,
    // CR 508.6: the players the seat whose turn has just ended attacked, kept for "players who attacked you during their last turn".
    ...rolledAttackedLastTurn(state),
  };
  for (const s of next.seats) {
    next = patchSeat(next, s.id, {
      landsPlayedThisTurn: 0,
      cardsDrawnThisTurn: 0,
      spellsCastThisTurn: 0,
      lifeLostThisTurn: 0,
    });
  }
  next = {
    ...next,
    ...(extra === undefined ? {} : { extraTurnsTaken: (state.extraTurnsTaken ?? 0) + 1 }),
    // D-139: "once each turn" and "this turn" start over.
    turnLog:
      state.monarch === null
        ? EMPTY_TURN_LOG
        : { ...EMPTY_TURN_LOG, monarchAsTurnBegan: state.monarch },
    turn: {
      number: state.turn.number + 1,
      activeSeat: seat,
      phase: 'beginning',
      step: 'untap',
      prioritySeat: null,
      passedInSuccession: [],
      extraLandDrops: 0,
      ...(extra === undefined ? {} : { extra: true as const, resumeAfter: extra.resumeAfter }),
    },
  };
  // CR 500.1, 611.2a (D-179): "until your next turn" ends as that turn begins.
  const expired = expireTurnStartEffects(next, seat);
  next = expired.state;
  // CR 723.1: another player controls this turn when an effect says so; it lasts until the next turn begins.
  const control = takeTurnControl(next, seat);
  next =
    control.by === null
      ? control.state
      : { ...control.state, turn: { ...control.state.turn, controlledBy: control.by } };
  const events: GameEvent[] = [
    {
      kind: 'turnBegan',
      seat,
      turn: next.turn.number,
      ...(extra === undefined ? {} : { extra: true as const }),
      ...(control.by === null ? {} : { controlledBy: control.by }),
    },
    ...expired.events,
  ];
  return join({ state: next, events }, beginStep(next, 'untap'));
}

/** Starts a step: its turn-based actions, then priority if the step gives it (CR 500.2). */
/** The cards in hands that were shown (`shownInHand`) are shown no more. */
function hideShownCards(state: GameState): GameState {
  const shown = state.seats.flatMap((s) =>
    s.hand.filter((id) => state.objects[id]?.shownInHand === true),
  );
  if (shown.length === 0) return state;
  const objects = { ...state.objects };
  for (const id of shown) {
    const { shownInHand: _shownInHand, ...rest } = getObject(state, id);
    objects[id] = rest;
  }
  return { ...state, objects };
}

export function beginStep(input: GameState, step: StepId): Outcome {
  const active = input.turn.activeSeat;
  // CR 614.10, 614.10a, 504.1 (Wild Wasteland): a skipped draw step does not begin; nothing is scheduled for it, and the turn goes on as if it had ended (an added phase that follows the
  // beginning phase begins, CR 500.8).
  // CR 500.10, 500.11 (Obeka): the draw step of an added upkeep step's beginning phase is skipped, the same way.
  if (step === 'draw' && (input.turn.upkeepOnly === true || drawStepIsSkipped(input, active))) {
    return endStep({ ...input, turn: { ...input.turn, step, phase: PHASE_OF[step] } });
  }
  // CR 614.10, 614.10a, 500.11 (Brine Elemental): a skipped untap step does not begin at all; the turn goes on as if it had ended.
  if (step === 'untap') {
    const owed = skipUntapStepIfOwed(input, active);
    if (owed.skipped) {
      return endStep({ ...owed.state, turn: { ...owed.state.turn, step, phase: PHASE_OF[step] } });
    }
  }
  // CR 614.10, 500.2 (Fatespinner): a main phase, or a combat phase with all its steps, that an effect made this turn skip does not begin; the turn goes on as if it had ended.
  const skips = input.turn.skips;
  if (skips !== undefined) {
    if (step === 'draw' && skips.includes('drawStep')) {
      return endStep({ ...input, turn: { ...input.turn, step, phase: PHASE_OF[step] } });
    }
    if ((step === 'precombatMain' || step === 'postcombatMain') && skips.includes('mainPhases')) {
      return endStep({ ...input, turn: { ...input.turn, step, phase: PHASE_OF[step] } });
    }
    if (step === 'beginningOfCombat' && skips.includes('combatPhase')) {
      return endStep({ ...input, turn: { ...input.turn, step: 'endOfCombat', phase: 'combat' } });
    }
  }
  // D-379 (CR 504.1): the draws made in the step that ends are not the draws of the one that begins.
  const {
    drewInDrawStep: _drewInDrawStep,
    drawStepLeft: _drawStepLeft,
    ...turnBefore
  } = input.turn;
  let state: GameState = {
    ...input,
    turn: {
      ...turnBefore,
      step,
      phase: PHASE_OF[step],
      passedInSuccession: [],
      prioritySeat: null,
    },
  };
  const events: GameEvent[] = [{ kind: 'stepBegan', step, seat: active }];
  // CR 702.57b: a card shown by a forecast ability stays revealed only until a step or phase that is not an upkeep step begins.
  if (step !== 'upkeep') state = hideShownCards(state);

  switch (step) {
    case 'untap': {
      // CR 702.26a (D-234): the permanents that phased out under the active player's control phase in first, before anything untaps.
      state = phaseInFor(state, active);
      // CR 502.2, 731.2: second, the game checks the previous turn to see if it becomes day or night (no stack), and the permanents with daybound or nightbound transform at once.
      const changed = untapStepDayNight(state);
      if (changed !== null) {
        state = changed.state;
        events.push(...changed.events);
        const settled = settleDayNight(state);
        if (settled !== null) {
          state = settled.state;
          events.push(...settled.events);
        }
      }
      // CR 502.3: the active player untaps all their permanents, except the ones an effect keeps
      // from untapping ("doesn't untap during your untap step", D-094). No one receives priority
      // (CR 502.4).
      // CR 502.3 (D-125): a permanent that its controller may choose not to untap waits for that choice.
      const optional: ObjectId[] = [];
      for (const id of state.battlefield) {
        const obj = getObject(state, id);
        if (
          controllerOf(state, obj) !== active ||
          !obj.tapped ||
          hasRestriction(state, obj, 'doesntUntap') ||
          heldByLullaby(state, active, obj)
        ) {
          continue;
        }
        if (hasOptionalUntap(state, obj)) {
          optional.push(id);
          continue;
        }
        // CR 122.1d (D-145): a stun counter is removed instead of untapping.
        const r = untapPermanent(state, id);
        state = r.state;
        events.push(...r.events);
      }
      // CR 502.3, 611.3 (D-229): "Untap all creatures you control during each other player's untap step", together with the active player's own.
      const others = untapForOthers(state, active);
      state = others.state;
      events.push(...others.events);
      // CR 502.3, 611.2a (D-517): "doesn't untap during its controller's next untap step" ends as that step has run.
      state = expireUntapStepEffects(state, active);
      state = releaseHeldCreatures(state, active);
      const first = optional[0];
      if (first !== undefined) {
        return {
          state: setPending(state, {
            kind: 'choosePermanent',
            seat: active,
            source: first,
            purpose: 'untap',
            min: 0,
            max: optional.length,
            legal: optional,
          }),
          events,
        };
      }
      // CR 502.4, 603.2 (D-206): no player receives priority in the untap step, so what triggers in it ("whenever this becomes untapped") waits and goes on the
      // stack in the upkeep, the first step with priority. The permanents just untapped are noted now: these events are not scanned again.
      state = collectTriggers(state, events);
      return join({ state, events }, endStep(state));
    }
    case 'draw': {
      // CR 504.1; CR 103.8a: in a two-player game the starting player skips the draw step of their first turn. D-356: an additional beginning phase
      // (`addedAfter` is set while an added phase goes on) has a draw step that is not the first one of that turn, so it does draw.
      // CR 800.4j: a turn whose player has left the game goes on without an active player, so nobody draws.
      const skip =
        (state.seats.length === 2 &&
          state.turn.number === 1 &&
          state.turn.addedAfter === undefined) ||
        getSeat(state, active).hasLost;
      if (!skip) {
        // CR 702.52a, 614.1a, 616.1 (Dredge, Abundance): a card with dredge in the graveyard or a permanent that reveals instead may replace the draw; the step waits for the answer
        // (`answerDredgeDraw`), asked about each in turn so that the player chooses which applies.
        const asked = drawQuestion(state, active, drawRows(state, active, [], false));
        if (asked !== null) {
          return { state: setPending(collectTriggers(state, events), asked), events };
        }
        const r = drawStepCards(state, null);
        // CR 903.9b: a commander on top of the library asks its owner first. The turn-based action
        // waits for the answer (`resumeDrawStep`); no priority is given in the meantime.
        // What triggered so far (the step beginning) is noted now: these events are not scanned again.
        if (r.kind === 'needsDecision') {
          events.push(...r.events);
          return { state: setPending(collectTriggers(r.state, events), r.decision), events };
        }
        state = r.state;
        events.push(...r.events);
        // CR 702.94a (D-274): a card with miracle drawn as the first card of the turn may be revealed as it is drawn. The step waits for
        // the answer (`answerMiracleDraw`); the triggers so far (the step beginning, the draw) are noted now, as for the commander above.
        const offer = drawRevealOffer(state, active, r.events);
        if (offer !== null) {
          return {
            state: setPending(
              collectTriggers(state, events),
              miracleQuestion(state, active, offer),
            ),
            events,
          };
        }
      }
      break;
    }
    case 'precombatMain': {
      // CR 714.3c: the active player puts a lore counter on each Saga they control with chapter
      // abilities. A turn-based action, so no stack; the chapters it reaches trigger below.
      const lore = addLoreCounters(state, (obj) => derive(state, obj));
      state = lore.state;
      events.push(...lore.events);
      break;
    }
    case 'beginningOfCombat':
      // CR 506.1: a combat phase begins; the one before it is the "last combat" of the player who had it (`rules/attack-random-opponent.ts`).
      state = beginCombatRecord(state, active);
      break;
    case 'upkeep':
      state = {
        ...state,
        turn: { ...state.turn, upkeepsBegun: (state.turn.upkeepsBegun ?? 0) + 1 },
      };
      break;
    case 'end':
      state = {
        ...state,
        turn: { ...state.turn, endStepsBegun: (state.turn.endStepsBegun ?? 0) + 1 },
      };
      // D-151: "until your next end step": the permission ends as that step begins (nothing it allows can be done in it).
      {
        const expired = expireEndStepEffects(state);
        state = expired.state;
        events.push(...expired.events);
      }
      break;
    case 'cleanup': {
      // CR 514.3a, 603.2b: what triggers "at the beginning of the next cleanup step" (a delayed ability, Necromancy) is noted as the step begins; it goes on the stack in `afterDiscard`.
      const noted = collectTriggers(state, events);
      return join({ state: noted, events }, runCleanup(noted));
    }
    default:
      break;
  }
  // Combat steps have their own turn-based actions (CR 508.1, 509.1, 510.1).
  const combat = beginCombatStep(state, step, events);
  if (combat) return join({ state, events }, combat);
  // CR 603.2b: abilities that trigger at the beginning of the step go on the stack first.
  return join({ state, events }, grantPriority(state, active, events));
}

/** What the draws of the draw step came to: all made, or waiting for the answer to CR 903.9b about a commander on top of the library (`state` is then the state with the draws made so far). */
type DrawStepDraws =
  | { readonly kind: 'done'; readonly state: GameState; readonly events: GameEvent[] }
  | {
      readonly kind: 'needsDecision';
      readonly state: GameState;
      readonly events: GameEvent[];
      readonly decision: NewDecision;
    };

/** The `drawExile` row that replaces the draw of the draw step of `seat` (the one its player put first, or the first that is not optional), or null when another row or none does. */
function drawStepExileRow(state: GameState, seat: SeatId): DrawRow | null {
  const rows = drawRows(state, seat, [], false).filter((r) => !r.optional);
  const row = rows.find((r) => r.key === state.turn.drawStepPlan) ?? rows[0];
  return row?.kind === 'drawExile' ? row : null;
}

/**
 * The draw of the draw step (CR 504.1), made one card at a time (CR 121.2): one card, or the `count` draws that a `drawInstead` effect with no exception replaces it by ("If you would
 * draw a card, draw two cards instead", CR 614.1a, 614.11a). The draws that are left when a commander on top of the library asks its owner (CR 903.9b) are kept in `drawStepLeft` and go
 * on with the answer (`toCommandZone`, which is the answer for the first card made). Dredge and Abundance are asked about the draw the step starts with only, not the draws that replace it
 * (`docs/ROADMAP.md`).
 */
function drawStepCards(
  input: GameState,
  toCommandZone: boolean | null,
  /** CR 614.1a (Out of the Tombs): the card of the graveyard its player chose to return in place of the first draw. */
  returned?: ObjectId,
): DrawStepDraws {
  const active = input.turn.activeSeat;
  let state = input;
  const events: GameEvent[] = [];
  let left = input.turn.drawStepLeft;
  if (left === undefined) {
    const replaced = drawReplacementOf(state, active);
    left = replaced.count;
    if (replaced.count !== 1) {
      events.push({
        kind: 'drawReplaced',
        seat: active,
        sources: replaced.sources,
        count: replaced.count,
      });
    }
  }
  let answer = toCommandZone;
  let chosenReturn = returned;
  while (left > 0) {
    // CR 614.1a, 614.11, 406.3 (Shared Fate): the draw is replaced by the exile of the top card of an opponent's library face down, the opponent being the one the player chose (`drawStepPlan`).
    const exile = drawStepExileRow(state, active);
    if (exile?.from !== undefined && exile.sources[0] !== undefined) {
      const exiled = performDrawExile(state, active, exile.sources[0], exile.from);
      state = exiled.state;
      events.push(...exiled.events);
      left -= 1;
      answer = null;
      continue;
    }
    const r = drawCard(state, active, answer, chosenReturn);
    chosenReturn = undefined;
    if (r.kind === 'needsDecision') {
      const turn = { ...state.turn, drawStepLeft: left };
      return { kind: 'needsDecision', state: { ...state, turn }, events, decision: r.decision };
    }
    // CR 614.1a, 614.11 (Out of the Tombs): the draw is replaced by returning a card its player chooses among several; the step waits for the answer (`answerDrawStepReturn`).
    if (r.kind === 'needsReturn') {
      const turn = { ...state.turn, drawStepLeft: left };
      return {
        kind: 'needsDecision',
        state: { ...state, turn },
        events,
        decision: {
          kind: 'chooseCards',
          seat: active,
          source: r.source,
          purpose: 'drawEmpty',
          zone: 'graveyard',
          legal: r.legal,
          min: 1,
          max: 1,
          reveal: true,
          prompt: 'Return a card from your graveyard to the battlefield instead of drawing',
        },
      };
    }
    state = r.state;
    events.push(...r.events);
    left -= 1;
    answer = null;
  }
  const { drawStepLeft: _left, drawStepPlan: _plan, ...turn } = state.turn;
  return { kind: 'done', state: { ...state, turn }, events };
}

/**
 * The draw of the draw step (CR 504.1) was waiting for its owner's answer to CR 903.9b (the card on
 * top of the library is a commander): `moveToCommandZone` puts it into the command zone instead of
 * the hand, `declineCommandZone` draws it. Then the step goes on: triggers, then priority.
 */
export function resumeDrawStep(
  input: GameState,
  toCommandZone: boolean | null,
  returned?: ObjectId,
): Outcome {
  const state: GameState = { ...input, pending: null };
  const active = state.turn.activeSeat;
  // CR 903.9b: the question was about the card a replacement of the draw (dredge, Abundance) puts into the hand: that replacement goes on with the answer.
  const replacement = state.turn.drawStepReplacement;
  if (replacement !== undefined) {
    const { drawStepReplacement: _replacement, ...turn } = state.turn;
    const cleared: GameState = { ...state, turn };
    return replacement.revealKind === undefined
      ? (drawStepDredge(cleared, replacement.source, toCommandZone) ??
          resumeDrawStep(cleared, null))
      : drawStepReveal(cleared, replacement.source, replacement.revealKind, toCommandZone);
  }
  const r = drawStepCards(state, toCommandZone, returned);
  // A card drawn after the one the answer was about (a replacement that makes more draws) may ask again.
  if (r.kind === 'needsDecision') {
    return { state: setPending(r.state, r.decision), events: r.events };
  }
  // CR 702.94a (D-274): a commander with miracle drawn after all is a card drawn, and may be revealed as it is drawn.
  const offer = drawRevealOffer(r.state, active, r.events);
  if (offer !== null) {
    return {
      state: setPending(
        collectTriggers(r.state, [...r.events]),
        miracleQuestion(r.state, active, offer),
      ),
      events: r.events,
    };
  }
  return join({ state: r.state, events: r.events }, grantPriority(r.state, active, r.events));
}

/** The draw of the draw step waited for the answer to the list of its replacements (`rules/draw-order.ts`, CR 616.1): its first row was applied. Then the step goes on. */
export function answerDrawStepPlan(
  input: GameState,
  optional: ObjectId | null,
  planKey?: string,
): Outcome {
  // Shared Fate: the row the player put first is the one that replaces the draw (`drawStepExileRow`).
  if (planKey !== undefined) {
    input = { ...input, turn: { ...input.turn, drawStepPlan: planKey } };
  }
  // The first row of the plan was applied (CR 616.1): an optional replacement as the plain question accepted it, anything else leaves the draw to `drawCard`, which skips it when a
  // `skipDraw` applies; when the plan names none the card is drawn.
  return optional === null ? resumeDrawStep(input, null) : answerDredgeDraw(input, optional, true);
}

/**
 * The draw of the draw step (CR 504.1) was waiting for its owner's answer to the question about a replacement (dredge, CR 702.52a, issue 102; a permanent that reveals cards,
 * CR 614.1a) of `card`: accepting a card with dredge mills the cards and returns it instead of drawing, accepting a permanent asks "land or nonland" (`answerDrawRevealKind`), declining
 * asks about the next replacement and, with none left, draws. Then the step goes on: triggers, then priority.
 */
export function answerDredgeDraw(input: GameState, card: ObjectId, accept: boolean): Outcome {
  const state: GameState = { ...input, pending: null };
  const active = state.turn.activeSeat;
  if (accept) {
    if (isRevealSource(state, active, card)) {
      return { state: setPending(state, drawRevealKindQuestion(state, active, card)), events: [] };
    }
    const dredged = drawStepDredge(state, card, null);
    if (dredged !== null) return dredged;
  }
  const next = optionalDrawCandidate(state, active, card);
  if (next !== null) {
    return { state: setPending(state, optionalDrawQuestion(state, active, next)), events: [] };
  }
  return resumeDrawStep(state, null);
}

/**
 * Dredges `card` for the draw of the draw step (CR 702.52a): the cards are milled and it returns instead of the draw, or, when it is a commander, its owner is asked first (CR 903.9b,
 * `resumeDrawStep` goes on with the answer). Null when the dredge cannot be made any more (something changed): the draw goes on.
 */
function drawStepDredge(
  state: GameState,
  card: ObjectId,
  commanderChoice: boolean | null,
): Outcome | null {
  const active = state.turn.activeSeat;
  const dredged = performDredge(state, active, card, commanderChoice);
  if (dredged === null) return null;
  if (dredged.kind === 'needsDecision') {
    const turn = { ...state.turn, drawStepReplacement: { source: card } };
    return { state: setPending({ ...state, turn }, dredged.decision), events: [] };
  }
  return join(
    { state: dredged.state, events: dredged.events },
    grantPriority(dredged.state, active, dredged.events),
  );
}

/**
 * The owner of the draw of the draw step chose land or nonland for the permanent `source` (CR 614.1a): the cards are revealed and the one found goes into the hand instead of the
 * draw. The others go on the bottom, asked in which order when there are two or more (`answerDrawRevealArrange`); then the step goes on: triggers, then priority.
 */
export function answerDrawRevealKind(
  input: GameState,
  source: ObjectId,
  kind: 'land' | 'nonland',
): Outcome {
  return drawStepReveal({ ...input, pending: null }, source, kind, null);
}

/** The reveal of `source` for the draw of the draw step, with the answer to CR 903.9b about the card it found once given (`commanderChoice`; the question is asked first when it is a commander). */
function drawStepReveal(
  state: GameState,
  source: ObjectId,
  kind: 'land' | 'nonland',
  commanderChoice: boolean | null,
): Outcome {
  const active = state.turn.activeSeat;
  const revealed = performDrawReveal(state, active, source, kind, commanderChoice);
  if (revealed === null) return resumeDrawStep(state, null);
  if (revealed.kind === 'needsDecision') {
    const turn = { ...state.turn, drawStepReplacement: { source, revealKind: kind } };
    return { state: setPending({ ...state, turn }, revealed.decision), events: [] };
  }
  if (revealed.others.length >= 2) {
    return {
      state: setPending(collectTriggers(revealed.state, revealed.events), {
        kind: 'arrangeCards',
        seat: active,
        source,
        purpose: 'bottom',
        cards: revealed.others,
        piles: ['bottom'],
      }),
      events: revealed.events,
    };
  }
  const bottomed = bottomRevealed(revealed.state, active, revealed.others);
  const events = [...revealed.events, ...bottomed.events];
  return join({ state: bottomed.state, events }, grantPriority(bottomed.state, active, events));
}

/** The owner of the draw of the draw step chose the order of the revealed cards they put on the bottom of their library (CR 401.4); then the step goes on. */
export function answerDrawRevealArrange(input: GameState, order: readonly ObjectId[]): Outcome {
  const state: GameState = { ...input, pending: null };
  const active = state.turn.activeSeat;
  const bottomed = bottomRevealed(state, active, order);
  return join(
    { state: bottomed.state, events: bottomed.events },
    grantPriority(bottomed.state, active, bottomed.events),
  );
}

/**
 * The draw of the draw step (CR 504.1) drew a card with miracle as the first card of the turn, and its owner answered whether to reveal it
 * (CR 702.94a, D-274): accepting reveals it (the trigger goes on the stack with the step's other triggers), declining reveals nothing. Then
 * the step goes on: triggers, then priority.
 */
export function answerMiracleDraw(input: GameState, card: ObjectId, reveal: boolean): Outcome {
  const cleared: GameState = { ...input, pending: null };
  const active = cleared.turn.activeSeat;
  const state = reveal ? noteMiracleReveal(cleared, card) : cleared;
  const events: GameEvent[] = reveal ? revealMiracleEvents(state, active, card) : [];
  return join({ state, events }, grantPriority(state, active, events));
}

/**
 * The answer to the untap question of CR 502.3 (D-125): the chosen permanents untap, simultaneously, and the step
 * ends (no priority, CR 502.4). Null when the answer names a permanent that is not on offer or names one twice.
 */
export function answerUntapChoice(input: GameState, chosen: readonly ObjectId[]): Outcome | null {
  const d = input.pending;
  if (d?.kind !== 'choosePermanent' || d.purpose !== 'untap') return null;
  if (new Set(chosen).size !== chosen.length || chosen.some((id) => !d.legal.includes(id))) {
    return null;
  }
  let state: GameState = { ...input, pending: null };
  const events: GameEvent[] = [];
  for (const id of d.legal.filter((l) => chosen.includes(l))) {
    const r = untapPermanent(state, id);
    state = r.state;
    events.push(...r.events);
  }
  // CR 502.4 (D-206): as for the untap step, what the permanents that untapped triggered waits for the upkeep.
  state = collectTriggers(state, events);
  return join({ state, events }, endStep(state));
}

/** Ends the current step: mana empties (CR 500.5), then the next step or turn begins. */
export function endStep(input: GameState): Outcome {
  const emptied = emptyManaPools(input);
  let state = emptied.state;
  const events = emptied.events;
  const step = state.turn.step;
  if (step === 'endOfCombat' && state.delayedTriggers.some((d) => d.untilEndOfCombat === true)) {
    state = {
      ...state,
      delayedTriggers: state.delayedTriggers.filter((d) => d.untilEndOfCombat !== true),
    };
  }
  if (step === 'cleanup') {
    // Priority was given during cleanup, so another cleanup step begins (CR 514.3a).
    return join({ state, events }, beginStep(state, 'cleanup'));
  }
  // CR 500.9 (The Ninth Doctor): an upkeep step added "after this step" begins as this one ends.
  if (step === 'upkeep' && state.turn.extraUpkeeps !== undefined) {
    const { extraUpkeeps, ...turn } = state.turn;
    state = {
      ...state,
      turn: extraUpkeeps > 1 ? { ...turn, extraUpkeeps: extraUpkeeps - 1 } : turn,
    };
    return join({ state, events }, beginStep(state, 'upkeep'));
  }
  // CR 500.9 (Y'shtola Rhul): an end step added "after this step" begins as this one ends.
  if (step === 'end' && state.turn.extraEndSteps !== undefined) {
    const { extraEndSteps, ...turn } = state.turn;
    state = {
      ...state,
      turn: extraEndSteps > 1 ? { ...turn, extraEndSteps: extraEndSteps - 1 } : turn,
    };
    return join({ state, events }, beginStep(state, 'end'));
  }
  // The combat phase ends with its end step: everything is removed from combat (CR 511.3).
  if (step === 'endOfCombat') {
    state = endCombat(state);
    // CR 506.1, 611.2a: "this combat" ends with the combat phase.
    const expired = expireEndOfCombatEffects(state);
    state = expired.state;
    events.push(...expired.events);
  }
  // CR 500.8 (D-151, D-187): when a phase ends, the phase an effect added directly after it begins; an added phase that ends is followed by the next
  // one added, or else by the phase of the turn's own sequence that comes after the one the added phases follow.
  if (PHASE_LAST_STEP.includes(step)) {
    const added = state.turn.addedPhases ?? [];
    // An added phase follows the phase it was added after (World at War, "after the second main phase this turn", is added in the first main phase and waits for it): the first
    // one added after the phase that is ending now (this one, or the phase of the turn's own sequence an added phase follows).
    const ending = state.turn.addedAfter ?? PHASE_OF[step];
    const dueAt = added.findIndex((a) => a.after === ending);
    const next = dueAt < 0 ? undefined : added[dueAt];
    const rest = added.filter((_, i) => i !== dueAt);
    if (next !== undefined) {
      const { addedPhases: _taken, upkeepOnly: _upkeep, ...turn } = state.turn;
      state = {
        ...state,
        turn: {
          ...turn,
          ...(rest.length === 0 ? {} : { addedPhases: rest }),
          addedAfter: next.after,
          ...(next.upkeepOnly === true ? { upkeepOnly: true as const } : {}),
        },
        // CR 603.7 (D-187): "at the beginning of that combat": triggers as the beginning of combat step of this phase begins.
        delayedTriggers:
          next.atBeginning === undefined
            ? state.delayedTriggers
            : [
                ...state.delayedTriggers,
                {
                  source: next.atBeginning.source,
                  controller: next.atBeginning.controller,
                  ability: {
                    kind: 'triggered',
                    trigger: { kind: 'step', step: 'beginCombat', whose: 'you' },
                    effect: next.atBeginning.effect,
                  },
                },
              ],
      };
      // Illusionist's Gambit (CR 508.1c, 508.1d): what binds "those creatures" for that combat is put in place as it begins.
      state = bindThoseCreatures(state, next);
      // CR 500.8, 500.10 (D-356): an added beginning phase has all of its steps, from the untap step; an added combat phase begins with its first step.
      // CR 500.10, 500.11 (Obeka): the untap step of an added upkeep step's beginning phase is skipped, so it begins with the upkeep step.
      return join(
        { state, events },
        beginStep(
          state,
          next.phase === 'beginning'
            ? next.upkeepOnly === true
              ? 'upkeep'
              : 'untap'
            : next.phase === 'main'
              ? 'postcombatMain' // CR 505.1a: an additional main phase is a postcombat main phase
              : 'beginningOfCombat',
        ),
      );
    }
    const resumeAfter = state.turn.addedAfter;
    if (resumeAfter !== undefined) {
      const { addedAfter: _done, upkeepOnly: _upkeep, ...turn } = state.turn;
      state = { ...state, turn };
      return join({ state, events }, beginStep(state, FIRST_STEP_AFTER[resumeAfter]));
    }
  }
  const nextStep = nextCombatStep(state, step) ?? STEP_ORDER[STEP_ORDER.indexOf(step) + 1];
  if (nextStep === undefined) throw new Error(`No step after ${step}`);
  return join({ state, events }, beginStep(state, nextStep));
}

/** CR 514 (Cleanup Step). */
export function runCleanup(input: GameState): Outcome {
  const active = input.turn.activeSeat;
  const seat = getSeat(input, active);
  // CR 514.1: discard down to maximum hand size, unless an effect says there is none (CR 402.2, 613.11).
  const max = maximumHandSizeOf(input, active);
  const excess = max === null ? 0 : seat.hand.length - max;
  if (excess > 0) {
    return {
      state: setPending(input, { kind: 'discard', seat: active, count: excess, hand: seat.hand }),
      events: [],
    };
  }
  return afterDiscard(input);
}

/** CR 514.2 and 514.3, run once the discard (if any) is done. */
export function afterDiscard(input: GameState, prior: readonly GameEvent[] = []): Outcome {
  let state: GameState = { ...input, pending: null };
  // CR 514.2: all damage marked on permanents is removed (and "until end of turn" effects end). D-192: not on a permanent whose static ability
  // says damage isn't removed from it during cleanup steps (it keeps what a source with deathtouch dealt it too, which goes with the damage).
  for (const id of state.battlefield) {
    const obj = getObject(state, id);
    if ((obj.damage !== 0 || obj.damagedByDeathtouch) && !keepsDamage(state, obj)) {
      state = patchObject(state, id, { damage: 0, damagedByDeathtouch: false });
    }
  }
  // CR 514.2: phased-out permanents included. CR 702.26b: a phased-out permanent's own abilities do nothing meanwhile, so none of them keeps its damage.
  for (const id of state.phased ?? []) {
    const obj = getObject(state, id);
    if (obj.damage !== 0 || obj.damagedByDeathtouch) {
      state = patchObject(state, id, { damage: 0, damagedByDeathtouch: false });
    }
  }
  const expired = expireEndOfTurnEffects(state);
  state = expired.state;
  // CR 514.2, 116.2d: "until end of turn" a player ignores a search lock they paid for.
  if (state.turnLog.searchLockIgnored !== undefined) {
    const { searchLockIgnored: _paid, ...turnLog } = state.turnLog;
    state = { ...state, turnLog };
  }
  // CR 514.2, 603.7 (D-336): a delayed triggered ability of "this turn" ("when you next cast an instant or sorcery spell this turn") ends with the turn.
  if (state.delayedTriggers.some((d) => d.untilEndOfTurn === true)) {
    state = {
      ...state,
      delayedTriggers: state.delayedTriggers.filter((d) => d.untilEndOfTurn !== true),
    };
  }
  // CR 514.2, 603.7 (Nuka-Nuke Launcher): a delayed triggered ability that lasts "until the end of defending player's next turn" ends with that turn.
  const activeSeat = state.turn.activeSeat;
  const activeTaken = state.seats[activeSeat]?.turnsTaken ?? 0;
  const endsNow = (d: DelayedTrigger): boolean =>
    d.untilEndOfTurnOf?.seat === activeSeat && d.untilEndOfTurnOf.turnsTaken <= activeTaken;
  if (state.delayedTriggers.some(endsNow)) {
    state = { ...state, delayedTriggers: state.delayedTriggers.filter((d) => !endsNow(d)) };
  }
  // CR 514.3a: if state-based actions or triggers need handling, players get priority and another
  // cleanup step follows. Otherwise the turn ends (CR 514.3).
  const settled = settle(state, [...prior, ...expired.events]);
  if (settled.state.result || settled.paused) {
    return { state: settled.state, events: [...expired.events, ...settled.events] };
  }
  if (settled.performed || settled.decision) {
    const granted = grantPriority(settled.state, settled.state.turn.activeSeat);
    return {
      state: granted.state,
      events: [...expired.events, ...settled.events, ...granted.events],
    };
  }
  // CR 500.5, 514.2 (D-650): the cleanup step ends and the turn with it: the mana an effect kept "until end of turn" empties now (a turn whose cleanup step gave nobody priority
  // does not go through `endStep`).
  const emptied = emptyManaPools(settled.state, true);
  return join(
    { state: emptied.state, events: [...expired.events, ...settled.events, ...emptied.events] },
    startNextTurn(emptied.state),
  );
}

/** The rider of the extra turn at `index` of the waiting ones, taken off the list. */
function takeExtraTurnRider(
  state: GameState,
  index: number,
): { readonly state: GameState; readonly rider: ExtraTurnRider | undefined } {
  const riders = state.extraTurnRiders ?? [];
  const rider = riders.find((r) => r.index === index);
  if (rider === undefined) return { state, rider };
  const left = riders.filter((r) => r !== rider);
  const { extraTurnRiders: _riders, ...rest } = state;
  return { state: left.length === 0 ? rest : { ...rest, extraTurnRiders: left }, rider };
}

/**
 * CR 603.7 (Final Fortune): as the extra turn begins, the delayed triggered ability "at the beginning of that turn's end step" is created. It ends with the turn, so a turn whose end step
 * never comes does nothing later.
 */
function withEndStepRider(state: GameState, rider: ExtraTurnRider | undefined): GameState {
  if (rider === undefined) return state;
  return {
    ...state,
    delayedTriggers: [
      ...state.delayedTriggers,
      {
        source: rider.source,
        controller: rider.controller,
        ability: {
          kind: 'triggered',
          trigger: { kind: 'step', step: 'endStep', whose: 'each' },
          effect: rider.effect,
        },
        untilEndOfTurn: true,
      },
    ],
  };
}

function startNextTurn(input: GameState): Outcome {
  // CR 500.7: the turn order goes on from the player whose turn the extra turns were added after.
  const resumeAfter = input.turn.resumeAfter ?? input.turn.activeSeat;
  // CR 500.7: extra turns are added directly after the current turn, and the most recently created one is taken first. A turn of a player who has left the game is
  // not taken (CR 800.4a: nothing of that player goes on).
  let waiting = input.extraTurns ?? [];
  let state = input;
  const skipped: GameEvent[] = [];
  while (waiting.length > 0) {
    const seat = waiting[waiting.length - 1];
    waiting = waiting.slice(0, -1);
    const { extraTurns: _taken, ...rest } = state;
    state = waiting.length === 0 ? rest : { ...rest, extraTurns: waiting };
    // CR 603.7: what this turn does at its end step leaves the list with it.
    const taken = takeExtraTurnRider(state, waiting.length);
    state = taken.state;
    if (seat !== undefined && seatsInOrder(state, seat).includes(seat)) {
      // CR 614.10: "If an opponent would begin an extra turn, that player skips that turn instead": the turn is taken off the waiting ones and does not begin.
      if (extraTurnIsSkipped(state, seat)) {
        skipped.push({ kind: 'turnSkipped', seat });
        continue;
      }
      // CR 614.10 ("You skip your next two turns"): the player still owes a skipped turn, and this one is it.
      const owed = skipTurnIfOwed(state, seat);
      if (owed.skipped) {
        state = owed.state;
        skipped.push({ kind: 'turnSkipped', seat });
        continue;
      }
      const begun = withEndStepRider(state, taken.rider);
      return join({ state: begun, events: skipped }, startTurn(begun, seat, { resumeAfter }));
    }
  }
  // Aeon Engine (rulings of 2019-08-23): the next normal turn is the next player's in the turn order as it is now, counted from the last player who took a normal turn.
  const first = seatAfter(state, resumeAfter);
  // CR 614.10: a player who still owes a skipped turn is passed over and the turn order goes on with the next player (a skip is counted off each time, so this ends).
  let next = seatsInOrder(state, first)[0];
  while (next !== undefined) {
    const owed = skipTurnIfOwed(state, next);
    if (!owed.skipped) break;
    state = owed.state;
    skipped.push({ kind: 'turnSkipped', seat: next });
    next = seatsInOrder(state, seatAfter(state, next))[0];
  }
  if (next === undefined) return { state, events: skipped };
  // CR 800.4m (issue 507): the seats passed over on the way to `next` have left the game, and the turn each would have had begins now, so what lasted until it ends.
  const remaining = seatsInOrder(state, first);
  const passedOver: SeatId[] = [];
  for (let passed = first, i = 0; i < state.seats.length && passed !== next; i += 1) {
    if (!remaining.includes(passed)) passedOver.push(passed);
    passed = seatAfter(state, passed);
  }
  const expired = expireLeftSeatTurnStartEffects(state, passedOver);
  return join(
    { state: expired.state, events: [...skipped, ...expired.events] },
    startTurn(expired.state, next),
  );
}

/** The seat holding priority passes (CR 117.3d, 117.4). */
export function passPriority(input: GameState, seat: SeatId): Outcome {
  const alive = seatsInOrder(input, seat);
  const passed = [...input.turn.passedInSuccession, seat];
  const events: GameEvent[] = [{ kind: 'priorityPassed', seat }];
  const state: GameState = {
    ...input,
    pending: null,
    turn: { ...input.turn, passedInSuccession: passed },
  };
  const everyonePassed = alive.every((s) => passed.includes(s));
  if (!everyonePassed) {
    // The next seat in turn order who has not passed receives priority (CR 117.3d).
    const next = alive.find((s) => s !== seat && !passed.includes(s)) ?? alive[0];
    if (next === undefined) return { state, events };
    return join({ state, events }, grantPriority(state, next));
  }
  if (state.stack.length > 0) {
    // CR 405.5 / 117.4: the top object resolves, then the active player gets priority (CR 117.3b).
    const resolved = resolveTop(state);
    if (resolved.paused) return { state: resolved.state, events: [...events, ...resolved.events] };
    return join(
      { state: resolved.state, events: [...events, ...resolved.events] },
      afterResolution(resolved.state, resolved.events),
    );
  }
  return join({ state, events }, endStep(state));
}

/**
 * After a resolution the active player receives priority (CR 117.3b). The resolution's events (`prior`) were checked for triggers as it went
 * (`continueResolution`), so they are not checked again here.
 */
export function afterResolution(state: GameState, prior: readonly GameEvent[] = []): Outcome {
  // CR 724.2c to 724.2f: an effect ended the combat phase: state-based actions with no priority, then the next phase.
  if (state.turn.endingCombat === true) return endCombatPhaseNow(state, prior);
  // CR 724.1c to 724.1f: an effect ended the turn: state-based actions with no priority, then the cleanup step.
  if (state.turn.endingTurn === true) return endTurnNow(state, prior);
  const cleared: GameState = {
    ...state,
    turn: { ...state.turn, passedInSuccession: [] },
  };
  return grantPriority(cleared, cleared.turn.activeSeat);
}

/** CR 724.2c to 724.2f: ends the combat phase an effect ended, skipping the end of combat step; what triggered since waits for the next phase. */
function endCombatPhaseNow(input: GameState, prior: readonly GameEvent[]): Outcome {
  const { endingCombat: _done, ...turn } = input.turn;
  const sba = performStateBasedActionsOnly({ ...input, turn, pending: null });
  if (sba.state.result) return { state: sba.state, events: [...prior, ...sba.events] };
  const skipped: GameState = {
    ...sba.state,
    turn: { ...sba.state.turn, step: 'endOfCombat', prioritySeat: null, passedInSuccession: [] },
  };
  return join({ state: skipped, events: [...prior, ...sba.events] }, endStep(skipped));
}

/**
 * CR 724.1c to 724.1f: ends the turn an effect ended. State-based actions are checked with no priority given; the current phase and step end (everything is removed from combat, CR 724.1d)
 * and the game skips to the cleanup step, with no end step (CR 724.1e), so no phase an effect added is begun. What triggered since the process began goes on the stack in the cleanup step
 * (CR 724.1f, `runCleanup`). Ended during the cleanup step, a new cleanup step begins.
 */
function endTurnNow(input: GameState, prior: readonly GameEvent[]): Outcome {
  const {
    endingTurn: _done,
    addedPhases: _added,
    addedAfter: _after,
    upkeepOnly: _upkeep,
    extraEndSteps: _endSteps,
    ...turn
  } = input.turn;
  const sba = performStateBasedActionsOnly({ ...input, turn, pending: null });
  if (sba.state.result) return { state: sba.state, events: [...prior, ...sba.events] };
  let state: GameState = {
    ...sba.state,
    turn: { ...sba.state.turn, prioritySeat: null, passedInSuccession: [] },
  };
  const events = [...prior, ...sba.events];
  if (state.turn.phase === 'combat') {
    state = endCombat(state);
    const expired = expireEndOfCombatEffects(state);
    state = expired.state;
    events.push(...expired.events);
  }
  // The step before the cleanup step ends without beginning the end step: `endStep` goes on to the next step, the cleanup step (a cleanup step that is going on is followed by a new one).
  const ended: GameState = {
    ...state,
    turn: { ...state.turn, step: state.turn.step === 'cleanup' ? 'cleanup' : 'end' },
  };
  return join({ state: ended, events }, endStep(ended));
}

/** CR 514.1: the chosen cards are discarded, then cleanup continues. */
export function discardCards(
  state: GameState,
  seat: SeatId,
  objects: readonly ObjectId[],
): Outcome {
  let next = state;
  const events: GameEvent[] = [];
  for (const id of objects) {
    const discarded = discardOne(next, seat, id); // CR 702.35a: madness exiles it instead
    if (discarded === null) throw new Error('A discard asked for a decision');
    next = discarded.state;
    events.push(...discarded.events);
  }
  return join({ state: next, events }, afterDiscard(next, events));
}
