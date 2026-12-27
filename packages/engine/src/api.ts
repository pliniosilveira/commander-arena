/**
 * The engine's public API (SPEC 4.2): `createGame`, `applyAction`, `getLegalActions`, `getView`.
 * The UI and the AI both use exactly this, so neither can make an illegal play or see hidden
 * information.
 */

import type { Sector } from './ast/types';
import { type CardType, COLORS } from './characteristics';
import type { ObjectId, SeatId } from './ids';
import { legalActionsForDecision } from './legal-actions';
import type { ManaColor } from './mana/types';
import {
  answerBlight,
  answerCrewCost,
  answerDiscardCost,
  answerExileCost,
  answerRemoveCounters,
  answerRemoveCountersKind,
  answerReturnCommander,
  answerReturnCost,
  answerSacrificeCost,
  answerTapCost,
  answerUntapCost,
  answerWaterbend,
  beginActivate,
} from './rules/activate';
import { activationRefusal } from './rules/activate-legality';
import { isArrangement } from './rules/arrange';
import { protectorChosenEvent, setProtector } from './rules/battle-protector';
import { coversCardTypes, onePerCardType } from './rules/card-types-choice';
import { acceptCascade, declineCascade } from './rules/cascade-cast';
import {
  answerAnyManaChoice,
  answerBuyback,
  answerCastAdditionalExile,
  answerCastBehold,
  answerCastBlight,
  answerCastChooseOpponent,
  answerCastConspire,
  answerCastDiscard,
  answerCastExile,
  answerCastReturn,
  answerCastReturnCommander,
  answerCastSacrifice,
  answerCastSplice,
  answerCastTap,
  answerCostChoice,
  answerCostOpponent,
  answerGiftChoice,
  answerKicker,
  answerKicks,
  answerLifeReductionChoice,
  answerLinkedCounterPick,
  answerModes,
  answerOffspring,
  answerPayment,
  answerPayOptions,
  answerRemoveCountersChoice,
  answerRemoveCountersFrom,
  answerReplicas,
  answerSquads,
  answerTargets,
  answerWaterbendChoice,
  answerX,
  beginCast,
  cancelCast,
} from './rules/cast';
import { acceptCastCard, declineCastCard } from './rules/cast-card-answer';
import { acceptCastExiled, declineCastExiled } from './rules/cast-exiled-answer';
import { isLandCard } from './rules/cast-free';
import { acceptCastFree, declineCastFree } from './rules/cast-free-answer';
import { answerChangedTarget } from './rules/change-target-answer';
import { answerResolutionCardName } from './rules/choose-card-name';
import { chosenFromOption } from './rules/chosen';
import {
  answerAttackers,
  answerAttackPayment,
  answerBlockers,
  answerBlockPayment,
  answerCombatReplacement,
  answerDamage,
  answerEnlist,
  answerExert,
} from './rules/combat-flow';
import { answerCommanderColor } from './rules/commander-color-choice';
import { bringCompanion } from './rules/companion';
import { controllerOf } from './rules/control';
import { answerCopyTargets } from './rules/copy-spell-answer';
import { answerDestruction } from './rules/destroy-replacement';
import { parseDrawPlan } from './rules/draw-order';
import { withPlayerOption } from './rules/each-player-choice';
import {
  answerTurnFaceUpPayment,
  answerTurnFaceUpX,
  answerTurnUpChoice,
  answerTurnUpReturnCommander,
  beginTurnFaceUp,
} from './rules/face-down-actions';
import {
  afterResolution,
  answerDrawRevealArrange,
  answerDrawRevealKind,
  answerDrawStepPlan,
  answerDredgeDraw,
  answerMiracleDraw,
  answerUntapChoice,
  discardCards,
  passPriority,
  resumeDrawStep,
} from './rules/flow';
import {
  applyGraveyardRider,
  graveyardPlayPermission,
  markGraveyardPlay,
  permanentTypeUnavailable,
  riderOf,
  slotOf,
} from './rules/graveyard-play';
import { recordHarm } from './rules/harm';
import { initiativeAfterLoss } from './rules/initiative';
import { leaveGame } from './rules/leave-game';
import { goOnAfterLeaving } from './rules/leave-resume';
import { canPlayLand } from './rules/legality';
import { applyLegendRule } from './rules/legend-rule';
import { useLibraryOnce } from './rules/library-once';
import { libraryLandOnceUse, unlimitedLibraryLand } from './rules/library-play';
import { linkedExileTurnUse, markLinkedExileTurnUse } from './rules/linked-exile-play';
import {
  activateManaAbility,
  addChosenColorMana,
  namesUnlistedCombination,
} from './rules/mana-engine';
import { sameCombination } from './rules/mana-outcomes';
import { arrangeMeldedCards } from './rules/melded';
import { isLegalModeSet } from './rules/modes';
import { monarchAfterLoss } from './rules/monarch';
import {
  answerOpeningExile,
  answerOpeningHand,
  bottomCards,
  keepHand,
  takeMulligan,
} from './rules/mulligan';
import { isLegalParty } from './rules/party';
import { answerResolutionPile } from './rules/pile-answer';
import { endOneOfPermissions } from './rules/play-permission-one';
import { grantPriority } from './rules/priority';
import { fail, ok, type Result } from './rules/result';
import { answerResolutionReturnUnlessDraw } from './rules/return-unless-draw-answer';
import { matchesGroups } from './rules/sacrifice-groups';
import { evaluateGameEnd } from './rules/sba';
import { answerResolutionSecretNumber } from './rules/secret-number-answer';
import { assignSector } from './rules/sectors';
import { setPending } from './rules/set-pending';
import { sharesLandType } from './rules/share-type';
import { sourceInfo } from './rules/source-info';
import { answerSpecialPayment, answerSuspendX, beginSpecialAction } from './rules/special-actions';
import {
  answerResolutionArrange,
  answerResolutionAssign,
  answerResolutionCards,
  answerResolutionChoice,
  answerResolutionChooseOne,
  answerResolutionChooseOpponent,
  answerResolutionChoosePlayer,
  answerResolutionCipher,
  answerResolutionClash,
  answerResolutionClashOpponent,
  answerResolutionColor,
  answerResolutionCommanderChoice,
  answerResolutionCommanderValue,
  answerResolutionCounterChange,
  answerResolutionCounterKind,
  answerResolutionCounterPick,
  answerResolutionCreatureType,
  answerResolutionDevour,
  answerResolutionDrawOrder,
  answerResolutionDredge,
  answerResolutionDungeonRoom,
  answerResolutionEntersAuraHost,
  answerResolutionEntersChosen,
  answerResolutionEntersCopy,
  answerResolutionEntersDiscard,
  answerResolutionEntersExile,
  answerResolutionEntersPaid,
  answerResolutionMutate,
  answerResolutionOptional,
  answerResolutionParty,
  answerResolutionPayAmount,
  answerResolutionProtectionCardType,
  answerResolutionProtectionColor,
  answerResolutionProtector,
  answerResolutionRedistribute,
  answerResolutionRemoveCounters,
  answerResolutionReplacement,
  answerResolutionReselect,
  answerResolutionReveal,
  answerResolutionRevealKind,
  answerResolutionRiot,
  answerResolutionSearchMay,
  answerResolutionSearchPut,
  answerResolutionUnlessConfirm,
  answerResolutionUnlessPayment,
  continueResolution,
} from './rules/stack';
import { answerResolutionStandIn } from './rules/stand-in-answer';
import { withOpponentGroups } from './rules/target-choice';
import type { PutResult } from './rules/trigger-stack';
import {
  answerTriggerModes,
  answerTriggerOrder,
  answerTriggerTargets,
} from './rules/trigger-stack';
import { answerUnlockDoorPayment, beginUnlockDoor } from './rules/unlock-actions';
import { answerResolutionVote } from './rules/vote-answer';
import { moveObject } from './rules/zones';
import type { Action } from './state/actions';
import type {
  ChooseOptionDecision,
  NewDecision,
  PendingDecision,
  PriorityOption,
} from './state/decisions';
import type { GameEvent } from './state/events';
import { getObject, getSeat, patchSeat } from './state/ops';
import type { ChosenValues, GameState } from './state/types';

export { legalActionsForDecision };

export type ApplyResult = Result;

function sameColor(a: ManaColor | null, b: ManaColor | null): boolean {
  return a === b;
}

/** Two combinations of mana are the same in any order (CR 106.4); neither given is the same too. */
function sameChoice(
  a: readonly ManaColor[] | undefined,
  b: readonly ManaColor[] | undefined,
): boolean {
  if (a === undefined || b === undefined) return a === b;
  return sameCombination(a, b);
}

/** Every action `seat` may take now (SPEC 4.2). Empty when the seat is not the one deciding. */
export function getLegalActions(state: GameState, seat: SeatId): Action[] {
  const d = state.pending;
  if (state.result || d === null || d.seat !== seat) return [];
  return legalActionsForDecision(d);
}

/** The permanent type of a play from the graveyard (`playFromGraveyardEachType`): an action that names none lets the engine choose, one that names a type must be one offered. */
function sameType(offered: CardType | undefined, asked: CardType | undefined): boolean {
  return offered === undefined || asked === undefined || offered === asked;
}

/** The permanents a cost "Tap X untapped tokens you control" taps: the same list, in the same order, or neither names any. */
function sameIds(a: readonly ObjectId[] | undefined, b: readonly ObjectId[] | undefined): boolean {
  if (a === undefined || b === undefined) return a === b;
  return a.length === b.length && a.every((id, i) => id === b[i]);
}

function sameAction(a: Action, b: Action): boolean {
  return JSON.stringify(a) === JSON.stringify(b);
}

/** Whether the action is one of the priority options (activations compare by what they name). */
function isOffered(options: readonly PriorityOption[], action: Action): boolean {
  return options.some((o) => {
    if (o.kind === 'activateAbility') {
      return (
        action.kind === 'activateAbility' &&
        o.source === action.source &&
        o.abilityIndex === action.abilityIndex &&
        sameColor(o.color, action.color) &&
        sameChoice(o.combination, action.combination) &&
        sameChoice(o.extraColors, action.extraColors) &&
        o.sacrifice === action.sacrifice &&
        o.discard === action.discard &&
        o.tapped === action.tapped &&
        o.forPlayer === action.forPlayer &&
        sameIds(o.tappedMany, action.tappedMany) &&
        sameIds(o.sacrificedMany, action.sacrificedMany) &&
        (o.removed ?? 1) === (action.removed ?? 1)
      );
    }
    // A cast and a flashback cast of the same object are different plays (CR 118.9a), and so are
    // the casts of two faces of one card (CR 709.3, 712.11b, 715.3): a missing `face` is face 0.
    if (o.kind === 'castSpell') {
      return (
        action.kind === 'castSpell' &&
        o.object === action.object &&
        o.alternative === action.alternative &&
        (o.face ?? 0) === (action.face ?? 0) &&
        (o.fused === true) === (action.fused === true) &&
        sameType(o.permanentType, action.permanentType)
      );
    }
    if (o.kind === 'playLand') {
      return (
        action.kind === 'playLand' &&
        o.object === action.object &&
        (o.face ?? 0) === (action.face ?? 0)
      );
    }
    if (o.kind === 'plot') {
      return (
        action.kind === 'plot' &&
        action.object === o.object &&
        (action.byManaCost === true) === (o.byManaCost === true)
      );
    }
    if (o.kind === 'suspend' || o.kind === 'foretell' || o.kind === 'turnFaceUp') {
      return action.kind === o.kind && action.object === o.object;
    }
    if (o.kind === 'bringCompanion') return action.kind === 'bringCompanion';
    if (o.kind === 'ignoreSearchLock') {
      return action.kind === 'ignoreSearchLock' && action.object === o.object;
    }
    if (o.kind === 'unlockDoor') {
      return action.kind === 'unlockDoor' && action.object === o.object && action.door === o.door;
    }
    if (o.kind === 'activate') {
      return (
        action.kind === 'activate' &&
        o.object === action.object &&
        o.abilityIndex === action.abilityIndex
      );
    }
    return sameAction(o as Action, action);
  });
}

/** The result of one action: the action counted, and the harm its events did recorded (`rules/harm.ts`). */
function withCount(before: GameState, result: Result): Result {
  if (!result.ok) return result;
  const after = recordHarm(before, result.state, result.events);
  return { ...result, state: { ...after, actionCount: after.actionCount + 1 } };
}

function playLand(
  state: GameState,
  seat: SeatId,
  object: ObjectId,
  entersPaid: boolean | null = null,
  face = 0,
  entersChosen: ChosenValues | null = null,
  entersRiot: readonly string[] = [],
  entersRevealed?: ObjectId,
  permanentType?: CardType,
  entersCopy?: ObjectId | null,
): Result {
  const obj = getObject(state, object);
  if (!canPlayLand(state, seat, obj, face)) return fail('That land cannot be played now');
  // D-232: a land from the graveyard uses the permission of the permanent that gives it (once each turn).
  const graveyardUse =
    obj.zone === 'graveyard'
      ? graveyardPlayPermission(state, seat, obj, true, permanentType)
      : null;
  const graveyardSlot =
    graveyardUse === null ? undefined : slotOf(state, seat, obj, graveyardUse, true, permanentType);
  // Share the Spoils (CR 607.2a, 305.1): a land from exile played with the permission of the player whose turn it is uses it for this turn.
  const linkedUse = obj.zone === 'exile' ? linkedExileTurnUse(state, seat, obj, true) : null;
  // The Fourth Doctor: a land from the top of the library uses a once-each-turn permission only when no other permission gives it.
  const libraryUse =
    obj.zone === 'library' && !unlimitedLibraryLand(state, seat, obj)
      ? libraryLandOnceUse(state, seat, obj)
      : null;
  // CR 305.1: playing a land is a special action that does not use the stack (CR 116.2a). A modal
  // double-faced card enters with the face the player chose up (CR 712.12).
  const moved = moveObject(state, {
    object,
    to: 'battlefield',
    toSeat: seat,
    entersPaid,
    entersChosen,
    face,
    ...(entersRiot.length === 0 ? {} : { entersRiot }),
    ...(entersRevealed === undefined ? {} : { entersRevealed }),
    // CR 614.12, 707.9 (Vesuva): the answer to "you may have it enter as a copy of any land", once asked.
    ...(entersCopy === undefined ? {} : { entersCopy }),
  });
  // CR 614.12, 614.12a: a land that asks "pay 2 life?" or "choose a creature type" as it enters waits for
  // the answer in the hand; the answer plays the land again with `entersPaid` or `entersChosen` set
  // (answerConfirm, answerChooseOption), and the same face.
  if (moved.kind === 'needsDecision') {
    const asked = moved.decision;
    const faced =
      (asked.kind === 'confirmOptional' ||
        asked.kind === 'chooseOption' ||
        asked.kind === 'chooseCards' ||
        asked.kind === 'choosePermanent') &&
      face !== 0
        ? { ...asked, face }
        : asked;
    return ok(setPending(state, faced), []);
  }
  if (moved.newObject === null) return fail('The land could not be played');
  let next = patchSeat(moved.state, seat, {
    landsPlayedThisTurn: getSeat(moved.state, seat).landsPlayedThisTurn + 1,
  });
  // Nashi (CR 305.1): "you may play one of those cards": playing one of them from exile ends the permissions for the others.
  if (obj.zone === 'exile') next = endOneOfPermissions(next, seat, object);
  if (linkedUse !== null) next = markLinkedExileTurnUse(next, linkedUse.object.id);
  if (libraryUse !== null) next = useLibraryOnce(next, seat, libraryUse);
  if (graveyardUse !== null) {
    // A permission that is not used up ("You may play Forests from your graveyard") is not marked.
    if (graveyardUse.unlimited !== true) {
      next = markGraveyardPlay(next, graveyardUse.object.id, graveyardSlot);
    }
    next = applyGraveyardRider(next, moved.newObject, riderOf(graveyardUse, true, graveyardSlot));
  }
  const events: GameEvent[] = [
    ...moved.events,
    {
      kind: 'landPlayed',
      seat,
      object: moved.newObject,
      ...(face === 0 ? {} : { face }),
      // CR 305.1: "Whenever you play a land from exile": the zone it was played from, when that is not the hand.
      ...(obj.zone === 'hand' ? {} : { fromZone: obj.zone }),
      ...(linkedUse === null ? {} : { viaLinkedExile: linkedUse.object.id }),
    },
  ];
  next = { ...next, pending: null, turn: { ...next.turn, passedInSuccession: [] } };
  const granted = grantPriority(next, seat, events);
  return ok(granted.state, [...events, ...granted.events]);
}

function concede(state: GameState, seat: SeatId): Result {
  let asked = state.pending;
  // CR 723.6, 800.4a: a decision asked of the controller of `seat` (or of `seat`, the controller, for another) belongs to the player it is for; the controller leaving
  // ends the control and the player is asked themselves, so their spell being cast goes on.
  let returned: PendingDecision | null = null;
  if (asked?.control === 'turn' && asked.onBehalfOf !== undefined) {
    const { onBehalfOf, control: _control, ...rest } = asked;
    const own = { ...rest, seat: onBehalfOf } as PendingDecision;
    if (seat === onBehalfOf) asked = own;
    else if (seat === asked.seat) returned = own;
  }
  if (returned !== null) return concedeControllerOf(state, seat, returned);
  // A spell being cast or a trigger being put on the stack when they left is not a question of the resolution (rules/leave-resume.ts).
  const midCast = state.casting !== null || state.triggering !== null;
  // CR 104.3a: a player can concede at any time and loses immediately.
  const next = patchSeat({ ...state, pending: null, casting: null, triggering: null }, seat, {
    hasLost: true,
  });
  const events: GameEvent[] = [
    { kind: 'conceded', seat },
    { kind: 'playerLost', seat, reason: 'concede' },
  ];
  // CR 725.4 (D-127): a monarch who concedes hands the designation on at once.
  const left = leaveGame(next, [seat]);
  events.push(...left.events);
  const monarchHanded = monarchAfterLoss(left.state);
  events.push(...monarchHanded.events);
  // CR 726.4: a player with the initiative who concedes hands it on at once (and the player who takes it ventures, CR 726.2).
  const initiative = initiativeAfterLoss(monarchHanded.state);
  events.push(...initiative.events);
  const end = evaluateGameEnd(initiative.state);
  events.push(...end.events);
  if (end.state.result) return ok(end.state, events);
  // CR 800.4: the game goes on without the seat that left, from where it asked them (CR 800.4f: a cost they were asked about is not paid; CR 800.4j: the next
  // seat in turn order gets priority).
  const resumed = goOnAfterLeaving(end.state, asked, events, midCast);
  return ok(resumed.state, [...events, ...resumed.events]);
}

/** The controller of a player leaves while asked about them: the game goes on with that player asked their own decision (CR 800.4a). */
function concedeControllerOf(state: GameState, seat: SeatId, asked: PendingDecision): Result {
  const next = patchSeat({ ...state, pending: null }, seat, { hasLost: true });
  const events: GameEvent[] = [
    { kind: 'conceded', seat },
    { kind: 'playerLost', seat, reason: 'concede' },
  ];
  const left = leaveGame(next, [seat]);
  events.push(...left.events);
  const monarchHanded = monarchAfterLoss(left.state);
  events.push(...monarchHanded.events);
  const initiative = initiativeAfterLoss(monarchHanded.state);
  events.push(...initiative.events);
  const end = evaluateGameEnd(initiative.state);
  events.push(...end.events);
  if (end.state.result) return ok(end.state, events);
  // Priority is offered afresh (the leaving player's objects are gone); any other question is asked again as it was.
  if (asked.kind === 'priority' && end.state.casting === null) {
    const granted = grantPriority(end.state, asked.seat);
    return ok(granted.state, [...events, ...granted.events]);
  }
  const { id: _id, ...again } = asked;
  return ok(setPending(end.state, again as NewDecision), events);
}

function resumeAfterSbaDecision(state: GameState, prior: readonly GameEvent[] = []): Result {
  const granted = grantPriority(
    { ...state, pending: null },
    state.turn.prioritySeat ?? state.turn.activeSeat,
    prior,
  );
  return ok(granted.state, granted.events);
}

/** The commander on top of the active player's library that the draw step is drawing (CR 903.9b). */
function isDrawStepQuestion(
  state: GameState,
  d: Extract<PendingDecision, { kind: 'commanderZone' }>,
): boolean {
  return (
    state.resolution === null &&
    state.turn.step === 'draw' &&
    state.turn.activeSeat === d.seat &&
    // CR 903.9b: the card the draw would put into the hand, or the card a replacement of it (dredge, Abundance) would.
    (state.turn.drawStepReplacement !== undefined ||
      (d.from === 'library' && state.seats[d.seat]?.library[0] === d.object))
  );
}

function answerCommanderZone(
  state: GameState,
  d: Extract<PendingDecision, { kind: 'commanderZone' }>,
  move: boolean,
): Result {
  // D-139: a commander a cost returns to its owner's hand asks while the ability is being activated; that goes on with the cost.
  if (state.casting?.bounce !== undefined) {
    const paid =
      state.casting.activation === null
        ? answerCastReturnCommander(state, d.object, move)
        : answerReturnCommander(state, d.object, move);
    if (paid !== null) return paid;
  }
  // A commander that turning a permanent face up returns to its owner's hand (CR 702.37e, 903.9b).
  if (state.turnUpReturn !== undefined) {
    const turned = answerTurnUpReturnCommander(state, d.object, move);
    if (turned !== null) return turned;
  }
  // A decision raised in the middle of a resolution (CR 903.9b) resumes that resolution.
  const resumed = answerResolutionCommanderChoice(state, d.object, move);
  if (resumed) {
    if (resumed.paused) return ok(resumed.state, resumed.events);
    const after = afterResolution(resumed.state, resumed.events);
    return ok(after.state, [...resumed.events, ...after.events]);
  }
  // The turn-based draw of the draw step (CR 504.1) asked about the commander it was drawing.
  if (isDrawStepQuestion(state, d)) {
    const r = resumeDrawStep(state, move);
    return ok(r.state, r.events);
  }
  // Otherwise it is the state-based action of CR 903.9a (704.6d).
  let next: GameState = { ...state, pending: null };
  const events: GameEvent[] = [];
  next = { ...next, commanderWatch: next.commanderWatch.filter((id) => id !== d.object) };
  if (move && next.objects[d.object]) {
    const moved = moveObject(next, { object: d.object, to: 'command' });
    if (moved.kind === 'done') {
      next = moved.state;
      events.push(...moved.events);
    }
  }
  const r = resumeAfterSbaDecision(next, events);
  return r.ok ? ok(r.state, [...events, ...r.events]) : r;
}

/** Continues a resolution after a decision it asked, then gives priority (CR 117.3b). */
function finishResolutionAnswer(resumed: ReturnType<typeof answerResolutionChoice>): Result {
  if (resumed === null) return fail('Nothing is waiting for that answer');
  if (resumed.paused) return ok(resumed.state, resumed.events);
  const after = afterResolution(resumed.state, resumed.events);
  return ok(after.state, [...resumed.events, ...after.events]);
}

/**
 * The answer to a confirmOptional decision. Six things ask it: the kicker question of a spell being
 * cast (CR 702.33a), the Ward question of a resolving ability (CR 702.21a), a "you may" ability on the stack
 * (CR 603.5, the head of the resolution queue is the question), a "may search" of a player an
 * effect names (CR 701.23a), a permanent entering during a
 * resolution that may pay to enter untapped (CR 614.12), and a land being played that may do so.
 */
function answerConfirm(
  state: GameState,
  seat: SeatId,
  d: Extract<PendingDecision, { kind: 'confirmOptional' }>,
  accept: boolean,
): Result {
  // CR 702.33a, 601.2b: "pay the kicker cost?" is asked while the spell is being cast.
  if (d.purpose === 'kicker') return answerKicker(state, accept);
  // CR 702.174a, 601.2b (D-135): "promise a gift to this opponent?" is asked while the spell is being cast.
  if (d.purpose === 'gift') return answerGiftChoice(state, accept);
  // CR 702.27a, 601.2b (Galadriel group 3): "pay the buyback cost?" is asked while the spell is being cast.
  if (d.purpose === 'buyback') return answerBuyback(state, accept);
  // CR 702.175a, 601.2b: "pay the offspring cost?" is asked while the spell is being cast.
  if (d.purpose === 'offspring') return answerOffspring(state, accept);
  // CR 702.78a, 601.2b: "tap two creatures to pay the conspire cost?" is asked while the spell is being cast, once the mana is paid.
  if (d.purpose === 'conspire') return answerCastConspire(state, accept);
  // CR 118.8, 601.2b: "waterbend {N}?" (the optional additional cost of a spell) is asked while the spell is being cast.
  if (d.purpose === 'waterbend') return answerWaterbendChoice(state, accept);
  // The Defiler cycle (CR 118.8, 601.2b): "pay 2 life for this spell?", the optional additional cost a permanent gives it, asked while the spell is being cast.
  if (d.purpose === 'payLifeColorReduction') return answerLifeReductionChoice(state, accept);
  // CR 118.8, 601.2b (D-181): "sacrifice an artifact or creature or pay {4}": which way, asked while the spell is being cast.
  if (d.purpose === 'costChoice') return answerCostChoice(state, accept);
  // CR 103.6: "begin the game with this card on the battlefield?", asked after the mulligans and before the first turn.
  if (d.purpose === 'openingHand') {
    const r = answerOpeningHand(state, accept);
    return r === null ? fail('The card cannot begin on the battlefield') : ok(r.state, r.events);
  }
  // CR 701.30c: "put the card you revealed on the bottom of your library?", asked of each clashing player as the clash resolves.
  if (d.purpose === 'clash') return finishResolutionAnswer(answerResolutionClash(state, accept));
  // CR 702.21a: "pay [cost] or it is countered" (Ward), asked of the spell's controller as the
  // ability resolves.
  if (
    d.purpose === 'ward' ||
    d.purpose === 'counterUnlessPays' ||
    d.purpose === 'unlessPays' ||
    d.purpose === 'mayPay'
  ) {
    return finishResolutionAnswer(answerResolutionUnlessConfirm(state, accept));
  }
  // CR 702.85a, 608.2g (D-120): Cascade's "you may cast that card without paying its mana cost".
  if (d.purpose === 'cascade') {
    if (!accept) return finishResolutionAnswer(declineCascade(state));
    const begun = acceptCascade(state);
    return begun.ok ? begun : finishResolutionAnswer(declineCascade(state));
  }
  // CR 702.94a (D-274): "you may reveal this card from your hand as you draw it": asked of the player who drew it, in the draw step (no
  // resolution) or between two draws of a resolving spell or ability.
  if (d.purpose === 'miracleReveal' || d.purpose === 'revealDrawn') {
    if (state.resolution === null && d.subject !== undefined) {
      const r = answerMiracleDraw(state, d.subject, accept);
      return ok(r.state, r.events);
    }
    return finishResolutionAnswer(answerResolutionOptional(state, accept));
  }
  // CR 702.52a (Dredge, issue 102): "you may instead mill N cards and return this card": asked in the draw step (no resolution) or by a draw of a resolving spell or ability.
  // CR 614.1a, 616.1 (Abundance): "you may instead choose land or nonland and reveal cards": asked the same way, about a permanent.
  if ((d.purpose === 'dredge' || d.purpose === 'drawReveal') && d.subject !== undefined) {
    if (state.resolution === null) {
      const r = answerDredgeDraw(state, d.subject, accept);
      return ok(r.state, r.events);
    }
    return finishResolutionAnswer(answerResolutionDredge(state, d.subject, accept));
  }
  // CR 702.62a, 702.35a, 702.94a, 608.2g (D-128, D-274): "you may play it without paying its mana cost" (Suspend), "its owner may
  // cast it by paying [cost]" (Madness) and "you may cast it by paying [its miracle cost]" (Miracle): asked while the ability resolves.
  if (d.purpose === 'suspend' || d.purpose === 'madness' || d.purpose === 'miracle') {
    if (!accept) return finishResolutionAnswer(declineCastExiled(state));
    const begun = acceptCastExiled(state);
    return begun.ok ? begun : finishResolutionAnswer(declineCastExiled(state));
  }
  // CR 608.2g (D-350): "you may cast target instant or sorcery card from a graveyard", asked while the ability resolves.
  if (d.purpose === 'castCard') {
    if (!accept) return finishResolutionAnswer(declineCastCard(state));
    const begun = acceptCastCard(state);
    return begun.ok ? begun : finishResolutionAnswer(declineCastCard(state));
  }
  // CR 608.2d, 701.23: "may search" is answered by the player who would search.
  if (d.purpose === 'search')
    return finishResolutionAnswer(answerResolutionSearchMay(state, accept));
  // CR 608.2d, 701.23 (`search.mayPut`): "you may put that card onto the battlefield", else it goes into the hand.
  if (d.purpose === 'searchPut')
    return finishResolutionAnswer(answerResolutionSearchPut(state, accept));
  const head = state.resolution?.queue[0]?.kind;
  if (
    head === 'confirmOptional' ||
    head === 'mayEffect' ||
    head === 'playerMay' ||
    head === 'anyOpponentMay' ||
    head === 'graveyardPair' ||
    head === 'exileAnyNumber' ||
    head === 'exileTopOrTake'
  ) {
    return finishResolutionAnswer(answerResolutionOptional(state, accept));
  }
  if (state.resolution !== null) {
    return finishResolutionAnswer(answerResolutionEntersPaid(state, accept));
  }
  const played = playLand(
    { ...state, pending: null },
    seat,
    d.source,
    accept,
    d.face ?? 0,
    null,
    [],
    d.entersSoFar?.revealed,
    undefined,
    d.entersSoFar?.copy,
  );
  if (!played.ok) return played;
  const answered: GameEvent = {
    kind: 'optionalAnswered',
    seat,
    source: d.source,
    accepted: accept,
  };
  return ok(played.state, [answered, ...played.events]);
}

/**
 * The answer to a chooseOption decision (CR 614.12a, D-100): "As this enters, choose a creature type /
 * a color". Asked while a permanent enters during a resolution (a spell becoming a permanent, an
 * effect putting one onto the battlefield, a token being created), or for a land being played.
 */
/**
 * The answer to the order of the cards of a melded or merged permanent that left the battlefield (CR 712.21a, 712.21b, 730.3a, 730.3b, D-279): the player asked (`d.seat`) chooses which of
 * the objects still undecided goes next, from the top of the graveyard or library (or, in exile, the latest timestamp) down; the question is asked again until one is left, which goes last.
 * State-based actions are checked again after.
 */
function answerMeldOrder(
  state: GameState,
  d: Extract<PendingDecision, { kind: 'chooseOption' }>,
  option: string,
): Result {
  const index = d.options.indexOf(option);
  const order = d.meldOrder;
  const picked = order?.objects[index];
  if (index < 0 || order === undefined || picked === undefined) {
    return fail('That is not one of the options');
  }
  const entries = state.meldOrders ?? [];
  const entry = entries.find((e) => e.zone === order.zone && e.objects.includes(picked));
  let next: GameState = { ...state, pending: null };
  if (entry === undefined) return resumeAfterSbaDecision(next);
  const remaining = order.objects.filter((id) => id !== picked);
  const chosen = [...(entry.chosen ?? []), picked];
  if (remaining.length <= 1) {
    next = { ...next, meldOrders: entries.filter((e) => e !== entry) };
    next = arrangeMeldedCards(next, order.zone, [...chosen, ...remaining]);
  } else {
    // The objects of the entry that are gone stay out of it; the rest wait for the next answer.
    const left = entry.objects.filter((id) => id !== picked && remaining.includes(id));
    next = {
      ...next,
      meldOrders: entries.map((e) => (e === entry ? { ...entry, objects: left, chosen } : e)),
    };
  }
  return resumeAfterSbaDecision(next);
}

/** What the players asked before chose ("each player chooses war or peace"): kept on the token about to be made, on the resolution, or on the question about a land. */
function priorChoices(state: GameState, d: ChooseOptionDecision): ChosenValues | null {
  const res = state.resolution;
  if (res === null) {
    const playerOptions = d.entersSoFar?.playerOptions;
    return playerOptions === undefined ? null : { playerOptions };
  }
  const head = res.queue[0];
  if (head?.kind === 'enterToken') return head.chosen;
  return res.entersChosen ?? null;
}

function answerChooseOption(
  state: GameState,
  seat: SeatId,
  d: Extract<PendingDecision, { kind: 'chooseOption' }>,
  option: string,
): Result {
  if (d.purpose === 'replacement') return answerReplacement(state, d, option);
  if (d.purpose === 'manaColor') {
    // CR 106.1b, 605.1a (Spectral Searchlight): the color the player chose for the mana they get; the activator has priority again afterwards.
    if (!d.options.includes(option)) return fail('That is not one of the options');
    const added = addChosenColorMana({ ...state, pending: null }, seat, d.source, option);
    if (added === null) return fail('That is not one of the options');
    const activator = controllerOf(state, getObject(state, d.source));
    const granted = grantPriority(added.state, activator, added.events);
    return ok(granted.state, [...added.events, ...granted.events]);
  }
  if (d.purpose === 'commanderColor') {
    // CR 903.4b: the color of a commander, chosen before the opening hands are drawn.
    const r = answerCommanderColor(state, d, option);
    return r === null ? fail('That is not one of the options') : ok(r.state, r.events);
  }
  if (d.purpose === 'meldOrder') return answerMeldOrder(state, d, option);
  // CR 702.140c: over or under the creature a mutating creature spell merges with.
  if (d.purpose === 'mutatePosition') {
    return finishResolutionAnswer(answerResolutionMutate(state, option));
  }
  if (d.purpose === 'attackTarget') {
    // CR 508.7 (D-139): the attack target a creature is reselected to.
    if (!d.options.includes(option)) return fail('That is not one of the options');
    return finishResolutionAnswer(answerResolutionReselect(state, option));
  }
  if (d.purpose === 'clashOpponent') {
    // CR 701.30b: the opponent the controller chose to clash with.
    if (!d.options.includes(option)) return fail('That is not one of the options');
    return finishResolutionAnswer(answerResolutionClashOpponent(state, option));
  }
  if (d.purpose === 'returnUnlessDraw') {
    // CR 101.4, 608.2d: an opponent chose whether the controller draws a card or their creature returns.
    if (!d.options.includes(option)) return fail('That is not one of the options');
    return finishResolutionAnswer(answerResolutionReturnUnlessDraw(state, option));
  }
  if (d.purpose === 'standIn') {
    // CR 800.4g: the player the controller chose to make the choice of a player who has left the game.
    if (!d.options.includes(option)) return fail('That is not one of the options');
    return finishResolutionAnswer(answerResolutionStandIn(state, option));
  }
  if (d.purpose === 'secretNumber' || d.purpose === 'numberGuess') {
    // The Toymaker's Trap: the number chosen secretly, then the opponent's guess.
    if (!d.options.includes(option)) return fail('That is not one of the options');
    return finishResolutionAnswer(answerResolutionSecretNumber(state, option));
  }
  if (d.purpose === 'chooseOpponent') {
    // CR 608.2d, 801.5b: the opponent the controller chose for "an opponent separates / chooses / copies ...".
    if (!d.options.includes(option)) return fail('That is not one of the options');
    // CR 601.2c, 109.4 (Magus of the Arena): an activation waiting for the opponent who chooses a target.
    if (state.casting?.targetsSoFar !== undefined) return answerCastChooseOpponent(state, option);
    // CR 118.9 (Invigorate): a cast waiting for the opponent who gains life for its alternative cost.
    if (state.casting?.stage === 'costOpponent') return answerCostOpponent(state, option);
    return finishResolutionAnswer(answerResolutionChooseOpponent(state, option));
  }
  if (d.purpose === 'dungeonRoom' || d.purpose === 'dungeon') {
    // CR 701.49b, 309.5a: the room a player venturing chose among the arrows leaving their room; CR 701.49a, 701.49c: the dungeon a player venturing into the dungeon chose to enter.
    if (!d.options.includes(option)) return fail('That is not one of the options');
    return finishResolutionAnswer(answerResolutionDungeonRoom(state, option));
  }
  if (d.purpose === 'sector') {
    // Space Beleren: the sector the controller of a creature in none assigned it to (a state-based action).
    if (!d.options.includes(option) || state.objects[d.source]?.zone !== 'battlefield') {
      return fail('That is not one of the options');
    }
    const event: GameEvent = {
      kind: 'optionChosen',
      seat: d.seat,
      source: d.source,
      purpose: 'sector',
      option,
    };
    const resumed = resumeAfterSbaDecision(
      assignSector({ ...state, pending: null }, d.source, option as Sector),
      [event],
    );
    return resumed.ok ? ok(resumed.state, [event, ...resumed.events]) : resumed;
  }
  if (d.purpose === 'protector') {
    // CR 310.9a, 310.12a: the protector the controller of a battle chose as it entered.
    if (!d.options.includes(option)) return fail('That is not one of the options');
    // CR 704.5y: or, for a battle already on the battlefield, the new protector the state-based actions asked for.
    if (state.objects[d.source]?.zone === 'battlefield') {
      const event = protectorChosenEvent(d, option);
      const resumed = resumeAfterSbaDecision(
        setProtector({ ...state, pending: null }, d.source, Number(option.slice('seat:'.length))),
        [event],
      );
      return resumed.ok ? ok(resumed.state, [event, ...resumed.events]) : resumed;
    }
    return finishResolutionAnswer(answerResolutionProtector(state, option));
  }
  if (d.purpose === 'playerChoice') {
    // CR 608.2d (The Black Gate): the player the controller chose among those with the most life.
    if (!d.options.includes(option)) return fail('That is not one of the options');
    return finishResolutionAnswer(answerResolutionChoosePlayer(state, option));
  }
  if (d.purpose === 'assignOpponent') {
    // Issue 81 (Dack Fayden): the opponent the controller chose for a permanent.
    if (!d.options.includes(option)) return fail('That is not one of the options');
    return finishResolutionAnswer(answerResolutionAssign(state, option));
  }
  if (d.purpose === 'redistributeLife') {
    // Reverse the Sands: the life total the controller chose for a player.
    if (!d.options.includes(option)) return fail('That is not one of the options');
    return finishResolutionAnswer(answerResolutionRedistribute(state, option));
  }
  if (d.purpose === 'effect' || d.purpose === 'villainousChoice') {
    // CR 608.2d (D-175): the instruction of a resolving effect that the controller chose among the ones it offered.
    if (!d.options.includes(option)) return fail('That is not one of the options');
    return finishResolutionAnswer(answerResolutionChooseOne(state, option));
  }
  if (d.purpose === 'creatureType' && state.resolution?.queue[0]?.kind === 'chooseCreatureType') {
    if (!d.options.includes(option)) return fail('That is not one of the options');
    return finishResolutionAnswer(answerResolutionCreatureType(state, option));
  }
  if (d.purpose === 'resolvingCardType') {
    // CR 110.4, 608.2d (Creeping Renaissance): the permanent type the controller chose for "Choose a permanent type".
    if (!d.options.includes(option)) return fail('That is not one of the options');
    return finishResolutionAnswer(answerResolutionCreatureType(state, option));
  }
  if (d.purpose === 'drawRevealKind') {
    // CR 614.1a (Abundance): "choose land or nonland", asked in the draw step (no resolution) or by a draw of a resolving spell or ability.
    if (option !== 'land' && option !== 'nonland') return fail('That is not one of the options');
    if (state.resolution === null) {
      const r = answerDrawRevealKind(state, d.source, option);
      return ok(r.state, r.events);
    }
    return finishResolutionAnswer(answerResolutionRevealKind(state, option));
  }
  if (d.purpose === 'resolvingCardName') {
    // CR 201.4, 608.2d (Predict, Conundrum Sphinx): the card name the player typed or picked from the suggestions.
    if (chosenFromOption('cardName', option) === null) return fail('That is not a card name');
    return finishResolutionAnswer(answerResolutionCardName(state, option));
  }
  if (d.purpose === 'resolvingColor') {
    // CR 105.1, 608.2d (Oona): the color the controller chose for "Choose a color".
    if (!d.options.includes(option)) return fail('That is not one of the options');
    return finishResolutionAnswer(answerResolutionColor(state, option));
  }
  if (d.purpose === 'resolvingCounterKind') {
    // CR 122.1, 608.2d (Aven Courier): the kind of counter the controller chose for "Choose a kind of counter ...".
    if (!d.options.includes(option)) return fail('That is not one of the options');
    return finishResolutionAnswer(answerResolutionCounterKind(state, option));
  }
  if (d.purpose === 'resolvingCounterChange') {
    // CR 122.1, 608.2d (Clockspinning): remove a counter of the target or put another.
    if (!d.options.includes(option)) return fail('That is not one of the options');
    return finishResolutionAnswer(answerResolutionCounterChange(state, option));
  }
  if (d.purpose === 'resolvingValue') {
    // CR 903.3, 608.2d (Stinging Study): the commander mana value the controller chose.
    if (!d.options.includes(option)) return fail('That is not one of the options');
    return finishResolutionAnswer(answerResolutionCommanderValue(state, option));
  }
  if (d.purpose === 'protectionColor') {
    // CR 702.16, 608.2d (D-451): the color the controller chose for "gains protection from the color of your choice".
    if (!d.options.includes(option)) return fail('That is not one of the options');
    return finishResolutionAnswer(answerResolutionProtectionColor(state, option));
  }
  if (d.purpose === 'protectionCardType') {
    // CR 702.16a, 608.2d (D-514): the card type the controller chose for "gains protection from the card type of your choice".
    if (!d.options.includes(option)) return fail('That is not one of the options');
    return finishResolutionAnswer(answerResolutionProtectionCardType(state, option));
  }
  if (d.purpose === 'counterPick' && d.forCost === true) {
    // CR 118.3, 122.1, 602.2b: the counter the activating player picks to remove for the cost of an ability.
    // Dawnhand Dissident (CR 601.2b): or for the cost of a spell cast with a linked-exile permission.
    if (!d.options.includes(option)) return fail('That is not one of the options');
    if (state.casting?.activation == null) return answerLinkedCounterPick(state, option);
    return answerRemoveCountersKind(state, option);
  }
  if (d.purpose === 'counterPick') {
    // CR 122.1, 122.5, 608.2d: the counter the controller takes (or "Done") for "remove any number of counters" and "move a counter".
    if (!d.options.includes(option)) return fail('That is not one of the options');
    return finishResolutionAnswer(answerResolutionCounterPick(state, option));
  }
  if (d.purpose === 'pile') {
    // CR 700.3 (D-303): the pile the chooser picked.
    if (!d.options.includes(option)) return fail('That is not one of the options');
    return finishResolutionAnswer(answerResolutionPile(state, option));
  }
  if (d.purpose === 'vote') {
    // CR 701.38a (D-194): the vote of the player the decision is for.
    if (!d.options.includes(option)) return fail('That is not one of the options');
    return finishResolutionAnswer(answerResolutionVote(state, option));
  }
  if (d.purpose === 'riot' || d.purpose === 'unleash') {
    // CR 702.136a (D-185), 702.98a: the counter or haste for an instance of riot, the counter or none for one of unleash, as the permanent enters.
    if (!d.options.includes(option)) return fail('That is not one of the options');
    if (state.resolution !== null)
      return finishResolutionAnswer(answerResolutionRiot(state, option));
    // A land played from the hand (a creature land that has riot) waits in the hand: it is played again with the answers.
    const played = playLand({ ...state, pending: null }, seat, d.source, null, d.face ?? 0, null, [
      ...(d.riotSoFar ?? []),
      option,
    ]);
    if (!played.ok) return played;
    const answered: GameEvent = {
      kind: 'optionChosen',
      seat,
      source: d.source,
      purpose: d.purpose,
      option,
    };
    return ok(played.state, [answered, ...played.events]);
  }
  const chosen = chosenFromOption(d.purpose, option, d.options);
  // CR 201.2: a card name is typed, so the options of that question are only suggestions; every other choice is one of the options.
  if (chosen === null || (d.purpose !== 'cardName' && !d.options.includes(option))) {
    return fail('That is not one of the options');
  }
  // "Each player chooses war or peace": this answer is added to those of the players asked before.
  const answeredSoFar =
    d.purpose === 'eachPlayerOption'
      ? withPlayerOption(priorChoices(state, d), d.seat, option)
      : chosen;
  if (state.resolution !== null) {
    return finishResolutionAnswer(answerResolutionEntersChosen(state, option, answeredSoFar));
  }
  // The player of the land: with "each player chooses", the one asked is not the one playing it (CR 305.1: the active player).
  const lander = d.purpose === 'eachPlayerOption' ? state.turn.activeSeat : seat;
  const played = playLand(
    { ...state, pending: null },
    lander,
    d.source,
    d.entersSoFar?.paid ?? null,
    d.face ?? 0,
    answeredSoFar,
    [],
    d.entersSoFar?.revealed,
    undefined,
    d.entersSoFar?.copy,
  );
  if (!played.ok) return played;
  // CR 614.12a (Guardian Archon): a secretly chosen opponent is not logged.
  if (d.purpose === 'secretOpponent') return ok(played.state, played.events);
  const answered: GameEvent = {
    kind: 'optionChosen',
    seat,
    source: d.source,
    purpose: d.purpose,
    option,
  };
  return ok(played.state, [answered, ...played.events]);
}

/**
 * The answer to a replacement question (CR 616.1, D-191): the affected player chose which of several effects to apply first to a damage
 * event. The key must be one of the options. For damage dealt as a spell or ability resolves the instruction runs again with the answer; for
 * combat damage the batch carried by the decision is dealt again, and then priority goes to the active player (CR 510.3).
 */
function answerReplacement(
  state: GameState,
  d: Extract<PendingDecision, { kind: 'chooseOption' }>,
  option: string,
): Result {
  if (d.replacement !== undefined && 'draw' in d.replacement)
    return answerDrawList(state, d, option);
  const choice = d.replacement?.choices.find((c) => c.option === option);
  if (d.replacement === undefined || choice === undefined || !d.options.includes(option)) {
    return fail('Choose one of the effects');
  }
  const chosen: GameEvent = {
    kind: 'replacementChosen',
    seat: d.seat,
    source: d.source,
    option,
    text: choice.text,
  };
  if (d.replacement.resume !== undefined) {
    const dealt = answerCombatReplacement(state, d.replacement.resume, option, chosen);
    return ok(dealt.state, dealt.events);
  }
  if (d.replacement.destroy?.during === 'sba') {
    // CR 616.1, 704.5g (D-418): the effect chosen replaces the destruction found by the state-based actions; they are checked again.
    const applied = answerDestruction(state, d.replacement.destroy.object, option);
    if (applied === null) return fail('Choose one of the effects');
    const prior = [chosen, ...applied.events];
    const resumed = resumeAfterSbaDecision(applied.state, prior);
    return resumed.ok ? ok(resumed.state, [...prior, ...resumed.events]) : resumed;
  }
  return finishResolutionAnswer(answerResolutionReplacement(state, option, chosen));
}

/**
 * The answer to the list of the replacement effects of a draw (CR 616.1, `rules/draw-order.ts`): the plan names the rows applied, in order, and its first row is applied to the draw; the
 * draw it was asked for is the instruction `draw` of a resolving spell or ability, or the draw of the draw step (CR 504.1).
 */
function answerDrawList(
  state: GameState,
  d: Extract<PendingDecision, { kind: 'chooseOption' }>,
  option: string,
): Result {
  const question = d.replacement;
  if (question === undefined || !('draw' in question)) return fail('Choose one of the effects');
  const plan = parseDrawPlan(option, question.choices);
  if (plan === null) return fail('Choose the effects to apply, in order');
  const first = question.choices.find((c) => c.option === plan[0]);
  const chosen: GameEvent = {
    kind: 'replacementChosen',
    seat: d.seat,
    source: first?.object ?? d.source,
    option,
    text: first === undefined ? 'None of the effects is applied' : first.text,
  };
  const optional = first?.optional === true ? (first.object ?? null) : null;
  if (state.resolution?.queue[0]?.kind === 'draw') {
    return finishResolutionAnswer(
      answerResolutionDrawOrder(state, plan[0] ?? '', optional, chosen),
    );
  }
  const r = answerDrawStepPlan(state, optional, plan[0]);
  return ok(r.state, [chosen, ...r.events]);
}

/** The answer to the mana payment of a Ward cost, then the rest of the resolution and priority. */
function answerWardPayment(state: GameState, action: Action): Result {
  if (action.kind !== 'payAuto' && action.kind !== 'payManual' && action.kind !== 'cancel') {
    return fail('Pay the cost or cancel');
  }
  const out = answerResolutionUnlessPayment(state, action);
  if (out !== null && 'error' in out) return fail(out.error);
  return finishResolutionAnswer(out);
}

/** CR 704.5j: the player keeps one; the others go to their graveyards, then state-based actions go on. */
function answerLegendRule(
  state: GameState,
  d: Extract<PendingDecision, { kind: 'choosePermanent' }>,
  chosen: readonly ObjectId[],
): Result {
  const keep = chosen[0];
  const applied = keep === undefined ? null : applyLegendRule(state, d, keep);
  if (applied === null) return fail('That is not a legal choice');
  const r = resumeAfterSbaDecision(applied.state, applied.events);
  return r.ok ? ok(r.state, [...applied.events, ...r.events]) : r;
}

/** CR 707.10c (D-129): the answer to the `targets` decision of the copy of a spell, then the rest of the resolution. */
function answerCopyTargetChoice(state: GameState, action: Action): Result {
  if (action.kind !== 'chooseTargets') return fail('Choose targets for the copy');
  const answered = answerCopyTargets(state, action.targets);
  if (answered === null) return fail('Nothing is waiting for that answer');
  if ('error' in answered) return fail(answered.error);
  return finishResolutionAnswer(answered);
}

/** CR 115.7a (D-181): the answer to the `targets` decision of a "change the target" effect, then the rest of the resolution. */
function answerChangeTargetChoice(state: GameState, action: Action): Result {
  if (action.kind !== 'chooseTargets') return fail('Choose the new target');
  const answered = answerChangedTarget(state, action.targets);
  if (answered === null) return fail('Nothing is waiting for that answer');
  if ('error' in answered) return fail(answered.error);
  return finishResolutionAnswer(answered);
}

/** CR 603.3b: the answer to an orderTriggers decision, then the rest of the triggers, then priority. */
function answerOrderTriggers(state: GameState, seat: SeatId, order: readonly number[]): Result {
  const put = answerTriggerOrder(state, seat, order);
  if (put === null) return fail('Order every trigger exactly once');
  return afterPutting(put);
}

/**
 * CR 603.3d: the answer to the `targets` decision of a triggered ability being put on the stack,
 * then the rest of the triggers, then priority. There is no cancel: it is not optional.
 */
function answerTriggerTargetChoice(state: GameState, action: Action): Result {
  if (action.kind !== 'chooseTargets') return fail('Choose targets for the triggered ability');
  const put = answerTriggerTargets(state, action.targets);
  if ('error' in put) return fail(put.error);
  return afterPutting(put);
}

/**
 * CR 603.3c, 700.2b: the answer to the `chooseModes` decision of a modal triggered ability being put on the
 * stack, then its targets, the rest of the triggers and priority. There is no cancel: it is not optional.
 */
function answerTriggerModeChoice(state: GameState, modes: readonly number[]): Result {
  const put = answerTriggerModes(state, modes);
  if ('error' in put) return fail(put.error);
  return afterPutting(put);
}

/** After triggers went on the stack: the next decision they need, or priority (CR 603.3b). */
function afterPutting(put: PutResult): Result {
  if (put.decision) return ok(setPending(put.state, put.decision), put.events);
  const granted = grantPriority(
    put.state,
    put.state.turn.prioritySeat ?? put.state.turn.activeSeat,
  );
  return ok(granted.state, [...put.events, ...granted.events]);
}

/** CR 608.2d: the chosen permanents must be legal and as many as the decision asks. */
function validPermanentChoice(
  chosen: readonly ObjectId[],
  d: Extract<PendingDecision, { kind: 'choosePermanent' }>,
): boolean {
  return (
    chosen.length >= d.min &&
    chosen.length <= d.max &&
    new Set(chosen).size === chosen.length &&
    chosen.every((id) => d.legal.includes(id)) &&
    // CR 701.21a: a cost that sacrifices a permanent for each of several parts takes one different permanent for each.
    (d.groups === undefined || matchesGroups(chosen, d.groups)) &&
    // CR 201.2 (Battle for Bretagard): "with different names": no two permanents chosen share a name.
    (d.distinctNames === undefined ||
      new Set(chosen.map((id) => d.distinctNames?.[id])).size === chosen.length) &&
    // CR 208.1 (Sigarda's Vanguard): "with different powers": no two permanents chosen share a power.
    (d.distinctPowers === undefined ||
      new Set(chosen.map((id) => d.distinctPowers?.[id])).size === chosen.length) &&
    // CR 208.1, 608.2d (Slaughter the Strong): the permanents kept have total power of at most the limit (a negative power subtracts).
    (d.maxTotalPower === undefined ||
      chosen.reduce((sum, id) => sum + (d.powers?.[id] ?? 0), 0) <= d.maxTotalPower)
  );
}

/** CR 701.23b, 701.9: distinct cards from the decision's list, between `min` and `max` of them. */
function validCardsChoice(
  chosen: readonly ObjectId[],
  d: Extract<PendingDecision, { kind: 'chooseCards' }>,
): boolean {
  // D-139: "discard two cards unless you discard an artifact card": exactly `max` cards, or one card of the list that alone will do.
  if (d.orSingle !== undefined && chosen.length !== d.max) {
    const [only] = chosen;
    if (chosen.length !== 1 || only === undefined || !d.orSingle.includes(only)) return false;
  }
  // CR 702.47a, 601.2f: the cards spliced are exactly those of one set whose splice costs can be paid (in any order, the order is the order of their text).
  if (
    d.payableSets !== undefined &&
    chosen.length > 0 &&
    !d.payableSets.some(
      (set) => set.length === chosen.length && set.every((id) => chosen.includes(id)),
    )
  ) {
    return false;
  }
  // CR 205.3i (D-262): "that share a land type": two or more cards need a land type that all of them have.
  if (d.shareLandType !== undefined && !sharesLandType(chosen, d.shareLandType)) return false;
  // CR 404.1: "from a single graveyard": the cards chosen are all in the same player's graveyard.
  if (
    d.sameGraveyard !== undefined &&
    new Set(chosen.map((id) => d.sameGraveyard?.[id])).size > 1
  ) {
    return false;
  }
  // CR 205.2a: "with four or more card types among them": the cards chosen together have that many different card types, or none are chosen.
  if (d.minCardTypes !== undefined && !coversCardTypes(chosen, d.minCardTypes)) return false;
  // CR 205.2a (Grime Gorger): "up to one card of each card type": no two cards chosen share a card type.
  if (d.onePerCardType !== undefined && !onePerCardType(chosen, d.onePerCardType)) return false;
  // CR 202.3 (Technomancer): "with total mana value 6 or less": the cards chosen together stay within the limit.
  if (
    d.maxTotalManaValue !== undefined &&
    chosen.reduce((sum, id) => sum + (d.maxTotalManaValue?.values[id] ?? 0), 0) >
      d.maxTotalManaValue.limit
  ) {
    return false;
  }
  // CR 208.1 (Moorland Rescuer): "with total power X or less": the cards chosen together stay within the limit.
  if (
    d.maxTotalPower !== undefined &&
    chosen.reduce((sum, id) => sum + (d.maxTotalPower?.values[id] ?? 0), 0) > d.maxTotalPower.limit
  ) {
    return false;
  }
  // CR 201.2b (Eerie Ultimatum): "with different names": no two cards chosen share a name.
  if (
    d.distinctNames !== undefined &&
    new Set(chosen.map((id) => d.distinctNames?.[id])).size !== chosen.length
  ) {
    return false;
  }
  // CR 202.3 (D-230): "with total mana value 4 or less": the mana values of the cards chosen add up to no more than the limit.
  if (
    d.totalManaValue !== undefined &&
    chosen.reduce((n, id) => n + (d.totalManaValue?.values[id] ?? 0), 0) > d.totalManaValue.limit
  ) {
    return false;
  }
  // CR 701.59a (collect evidence): the cards exiled together have total mana value at least the amount, or none are (the player declines).
  if (
    d.minTotalManaValue !== undefined &&
    chosen.length > 0 &&
    chosen.reduce((n, id) => n + (d.minTotalManaValue?.values[id] ?? 0), 0) <
      d.minTotalManaValue.amount
  ) {
    return false;
  }
  return (
    chosen.length >= d.min &&
    chosen.length <= d.max &&
    new Set(chosen).size === chosen.length &&
    chosen.every((id) => d.legal.includes(id))
  );
}

export function applyAction(state: GameState, seat: SeatId, action: Action): ApplyResult {
  if (state.result) return fail('The game is over');
  const d = state.pending;
  if (d === null) return fail('The engine is not waiting for a decision');
  // CR 723.6: a player another controls may concede while their decision is asked of the controller.
  if (action.kind === 'concede' && d.control === 'turn' && d.onBehalfOf === seat) {
    return withCount(state, concede(state, seat));
  }
  if (d.seat !== seat) return fail('It is not your decision');
  if (action.kind === 'concede') return withCount(state, concede(state, seat));
  // CR 800.4g, 800.4i: a stand-in makes the choice of a player who has left the game; the answer is taken as theirs, so the question is answered as it was asked of them.
  if (d.onBehalfOf !== undefined) {
    const { onBehalfOf: left, control: _control, ...rest } = d;
    const asked = { ...rest, seat: left } as PendingDecision;
    return withCount(
      state,
      resumeResolution(dispatch({ ...state, pending: asked }, left, asked, action)),
    );
  }

  const result = dispatch(state, seat, d, action);
  return withCount(state, resumeResolution(result));
}

/**
 * A spell cast as the effect of a resolving ability allows (CR 608.2g, Cascade, D-120) is cast without any
 * player receiving priority: once its last cost is paid the transaction is over and the resolution is still
 * there, with nothing pending. The resolution goes on, and only when it is over does a player receive priority,
 * with what the cast triggered on the stack (CR 603.3).
 */
function resumeResolution(result: Result): Result {
  if (!result.ok) return result;
  const s = result.state;
  if (s.resolution === null || s.casting !== null || s.pending !== null || s.result) return result;
  const out = continueResolution(s, [...result.events]);
  if (out.paused) return ok(out.state, out.events);
  const after = afterResolution(out.state, out.events);
  return ok(after.state, [...out.events, ...after.events]);
}

function dispatch(state: GameState, seat: SeatId, d: PendingDecision, action: Action): Result {
  switch (d.kind) {
    case 'priority': {
      if (
        !isOffered(d.options, action) &&
        !(
          action.kind === 'activateAbility' &&
          namesUnlistedCombination(state, action.source, action.abilityIndex, action.combination)
        )
      ) {
        // An activation that is not on offer says why (a cost it cannot pay, the wrong timing).
        if (action.kind === 'activate') {
          const obj = state.objects[action.object];
          const why = obj
            ? activationRefusal(state, seat, obj, action.abilityIndex)
            : 'That object is not in the game';
          return fail(`That is not a legal play now. ${why ?? ''}`.trim());
        }
        // A mana ability that is not on offer says why (a color it cannot make, a cost the pool
        // cannot pay); activating it does not change `state`.
        if (action.kind === 'activateAbility') {
          const why = activateManaAbility(
            state,
            seat,
            action.source,
            action.abilityIndex,
            action.color,
            action.combination ?? null,
            action.sacrifice,
            action.tapped,
            action.extraColors ?? null,
            action.tappedMany,
            action.exiled,
            action.removed,
            action.forPlayer,
            action.sacrificedMany,
            action.discard,
          );
          if ('error' in why) return fail(`That is not a legal play now. ${why.error}`);
        }
        return fail('That is not a legal play now');
      }
      switch (action.kind) {
        case 'pass': {
          const r = passPriority(state, seat);
          return ok(r.state, r.events);
        }
        case 'playLand':
          if (
            permanentTypeUnavailable(
              state,
              seat,
              getObject(state, action.object),
              true,
              action.permanentType,
            )
          ) {
            return fail('That card cannot be played from the graveyard as that permanent type');
          }
          return playLand(
            state,
            seat,
            action.object,
            null,
            action.face ?? 0,
            null,
            [],
            undefined,
            action.permanentType,
          );
        case 'castSpell':
          if (
            permanentTypeUnavailable(
              state,
              seat,
              getObject(state, action.object),
              false,
              action.permanentType,
            )
          ) {
            return fail('That card cannot be cast from the graveyard as that permanent type');
          }
          return beginCast(
            state,
            seat,
            action.object,
            action.alternative,
            action.face ?? 0,
            false,
            false,
            {},
            action.permanentType,
            action.fused === true,
          );
        case 'suspend':
        case 'foretell':
          // CR 116.2f, 116.2h (D-128): a special action; it asks for its payment, then exiles the card.
          return beginSpecialAction(state, seat, action.kind, action.object);
        case 'plot':
          // CR 116.2k, 702.170a-b: the same, with the plot cost the action names (CR 702.170f: the top card of the library too).
          return beginSpecialAction(state, seat, 'plot', action.object, action.byManaCost === true);
        case 'bringCompanion':
          // CR 116.2g, 702.139a: a special action; it pays {3} and puts the companion into the hand at once.
          return bringCompanion(state, seat);
        case 'ignoreSearchLock':
          // CR 116.2d: a special action; it asks for its payment, then the player ignores the lock until end of turn.
          return beginSpecialAction(state, seat, 'ignoreSearchLock', action.object);
        case 'turnFaceUp':
          // CR 116.2b, 701.40b (D-310): a special action; it asks for its payment, then turns the permanent face up.
          return beginTurnFaceUp(state, seat, action.object);
        case 'unlockDoor':
          // CR 709.5e (Room): a special action; it asks for its payment, then gives the permanent the unlocked designation.
          return beginUnlockDoor(state, seat, action.object, action.door);
        case 'activate':
          return beginActivate(state, seat, action.object, action.abilityIndex);
        case 'activateAbility': {
          const r = activateManaAbility(
            state,
            seat,
            action.source,
            action.abilityIndex,
            action.color,
            action.combination ?? null,
            action.sacrifice,
            action.tapped,
            action.extraColors ?? null,
            action.tappedMany,
            action.exiled,
            action.removed,
            action.forPlayer,
            action.sacrificedMany,
            action.discard,
          );
          if ('error' in r) return fail(r.error);
          const next = {
            ...r.state,
            pending: null,
            turn: { ...r.state.turn, passedInSuccession: [] },
          };
          // CR 106.1b (Spectral Searchlight): the player the mana is for chooses its color; priority comes back to the activator after they do.
          if (r.askColor !== undefined) {
            const info = sourceInfo(next, action.source);
            return ok(
              setPending(next, {
                kind: 'chooseOption',
                seat: r.askColor,
                purpose: 'manaColor',
                options: [...COLORS],
                source: action.source,
                sourceName: info?.name ?? '',
                sourceOracleText: info?.oracleText ?? '',
              }),
              r.events,
            );
          }
          const granted = grantPriority(next, seat, r.events);
          return ok(granted.state, [...r.events, ...granted.events]);
        }
        default:
          return fail('That is not a priority action');
      }
    }
    case 'mulligan': {
      if (action.kind === 'keepHand') {
        const r = keepHand(state, seat);
        return ok(r.state, r.events);
      }
      if (action.kind === 'takeMulligan' && d.canMulligan) {
        const r = takeMulligan(state, seat);
        return ok(r.state, r.events);
      }
      return fail('Keep or take a mulligan');
    }
    case 'mulliganBottom': {
      if (action.kind !== 'chooseCards') return fail('Choose cards to put on the bottom');
      if (!validCardChoice(action.objects, d.hand, d.count))
        return fail('Choose exactly the number of cards asked');
      const r = bottomCards(state, seat, action.objects);
      return ok(r.state, r.events);
    }
    case 'discard': {
      if (action.kind !== 'chooseCards') return fail('Choose cards to discard');
      if (!validCardChoice(action.objects, d.hand, d.count))
        return fail('Choose exactly the number of cards asked');
      const r = discardCards({ ...state, pending: null }, seat, action.objects);
      return ok(r.state, r.events);
    }
    case 'targets': {
      // CR 707.10c (D-129): new targets for the copy of a spell a resolving spell or ability made; there is no cancel.
      if (d.forCopy === true) return answerCopyTargetChoice(state, action);
      // CR 115.7a (D-181): the new target of a spell or ability a resolving effect changes the target of; there is no cancel.
      if (d.forChange === true) return answerChangeTargetChoice(state, action);
      // CR 608.2b (Decoy Gambit): the targets of a slot with one for each opponent remember whose they were.
      const grouped =
        action.kind === 'chooseTargets'
          ? { ...action, targets: withOpponentGroups(d, action.targets) }
          : action;
      if (state.triggering !== null) return answerTriggerTargetChoice(state, grouped);
      // Mogg Assassin (CR 602.2b): the player who chooses the slot the activator left to them cannot take the activation back.
      if (action.kind === 'cancel') {
        return d.forActivator === undefined ? cancelCast(state) : fail('Choose the target');
      }
      if (action.kind !== 'chooseTargets') return fail('Choose targets or cancel');
      return answerTargets(state, withOpponentGroups(d, action.targets));
    }
    case 'payMana': {
      // CR 508.1h (D-125): the cost of attacking is paid before the attackers are declared; `cancel` takes the
      // declaration back.
      if (d.purpose === 'attackTax' && d.attacks !== undefined) {
        if (action.kind !== 'payAuto' && action.kind !== 'payManual' && action.kind !== 'cancel') {
          return fail('Pay the cost or cancel');
        }
        return answerAttackPayment(state, seat, d.attacks, action);
      }
      // CR 509.1d (D-149): the cost of blocking is paid before the blockers are declared; `cancel` takes the declaration back.
      if (d.purpose === 'blockTax' && d.blocks !== undefined) {
        if (action.kind !== 'payAuto' && action.kind !== 'payManual' && action.kind !== 'cancel') {
          return fail('Pay the cost or cancel');
        }
        return answerBlockPayment(state, seat, d.blocks, action);
      }
      // CR 702.62a, 702.143a (D-128): the cost of a special action, paid before the card is exiled.
      if (
        d.purpose === 'suspend' ||
        d.purpose === 'foretell' ||
        d.purpose === 'plot' ||
        d.purpose === 'ignoreSearchLock'
      ) {
        if (action.kind !== 'payAuto' && action.kind !== 'payManual' && action.kind !== 'cancel') {
          return fail('Pay the cost or cancel');
        }
        return answerSpecialPayment(state, seat, { ...d, purpose: d.purpose }, action);
      }
      // CR 709.5e: the unlock cost of a half of a Room.
      if (d.purpose === 'unlockDoor') {
        if (action.kind !== 'payAuto' && action.kind !== 'payManual' && action.kind !== 'cancel') {
          return fail('Pay the cost or cancel');
        }
        return answerUnlockDoorPayment(state, seat, d, action);
      }
      // CR 701.40b (D-310): the cost of turning a face-down permanent face up.
      if (d.purpose === 'turnFaceUp') {
        if (action.kind !== 'payAuto' && action.kind !== 'payManual' && action.kind !== 'cancel') {
          return fail('Pay the cost or cancel');
        }
        return answerTurnFaceUpPayment(state, seat, d, action);
      }
      // CR 702.21a: the mana of a Ward cost is paid while the ability resolves, not in a cast; there
      // `cancel` means "do not pay", which counters the spell or ability.
      if (
        d.purpose === 'ward' ||
        d.purpose === 'counterUnlessPays' ||
        d.purpose === 'unlessPays' ||
        d.purpose === 'mayPay'
      ) {
        return answerWardPayment(state, action);
      }
      if (action.kind === 'cancel') return cancelCast(state);
      if (action.kind === 'payAuto' || action.kind === 'payManual')
        return answerPayment(state, action);
      return fail('Pay the cost or cancel');
    }
    case 'commanderZone': {
      if (action.kind === 'moveToCommandZone') return answerCommanderZone(state, d, true);
      if (action.kind === 'declineCommandZone') return answerCommanderZone(state, d, false);
      return fail('Choose whether the commander goes to the command zone');
    }
    case 'choosePermanent': {
      // CR 702.154a, 508.1g: "which creature does this attacker enlist?" can be taken back, which asks for the attackers again (CR 733).
      if (d.purpose === 'enlist') {
        if (action.kind === 'cancel') return answerEnlist(state, seat, d, 'cancel');
        if (action.kind !== 'choosePermanents')
          return fail('Choose a creature to enlist or cancel');
        if (!validPermanentChoice(action.objects, d)) return fail('That is not a legal choice');
        return answerEnlist(state, seat, d, action.objects);
      }
      // CR 116.2b, 702.37e: the permanent a morph cost sacrifices, and the creature an Aura is attached to as it is turned face up (Gift of Doom); no spell or ability is involved.
      if (d.turnUp === true) {
        if (action.kind === 'cancel' && (d.purpose === 'sacrifice' || d.purpose === 'bounce')) {
          return answerTurnUpChoice(state, seat, d, action);
        }
        if (action.kind !== 'choosePermanents') return fail('Choose permanents');
        if (!validPermanentChoice(action.objects, d)) return fail('That is not a legal choice');
        return answerTurnUpChoice(state, seat, d, action);
      }
      // A sacrifice that is a cost of an activation can be taken back (CR 733) with `cancel`.
      if (d.forCost && action.kind === 'cancel') return cancelCast(state);
      if (action.kind !== 'choosePermanents') return fail('Choose permanents');
      if (!validPermanentChoice(action.objects, d)) return fail('That is not a legal choice');
      // CR 701.34a (D-149): the players proliferated are among those the decision lists; no other choice names players.
      const players = action.players ?? [];
      if (
        players.length > 0 &&
        (d.purpose !== 'proliferate' ||
          new Set(players).size !== players.length ||
          !players.every((p) => d.players?.includes(p)))
      ) {
        return fail('That is not a legal choice');
      }
      // CR 502.3 (D-125): which of the permanents that may stay tapped untap, as the untap step begins.
      if (d.purpose === 'untap') {
        const out = answerUntapChoice(state, action.objects);
        return out === null ? fail('That is not a legal choice') : ok(out.state, out.events);
      }
      // CR 704.5j: the legend rule is a state-based action: no spell or ability is resolving.
      if (d.purpose === 'legendRule') return answerLegendRule(state, d, action.objects);
      // CR 702.122a: creatures tapped to pay a crew cost, with enough total power.
      if (d.purpose === 'crew') return answerCrewCost(state, action.objects);
      // D-133: the permanents tapped to pay "Tap three untapped Zombies you control".
      if (d.purpose === 'tap') {
        // D-149: the permanents a `tapPermanents` alternative cost of a spell taps are chosen as the spell is cast.
        return state.casting?.activation == null
          ? answerCastTap(state, action.objects)
          : answerTapCost(state, action.objects);
      }
      // D-407 (CR 701.68a): the creature that gets the -1/-1 counters of a blight cost.
      // CR 118.8, 701.68a: or the optional blight of a spell's additional cost (asked once the mana is paid).
      if (d.purpose === 'blight' && d.forCost === true) {
        return state.casting?.activation == null
          ? answerCastBlight(state, action.objects)
          : answerBlight(state, action.objects);
      }
      // CR 118.3, 122.1: the permanent a counter is removed from to pay "Remove two +1/+1 counters from among creatures you control".
      // CR 118.8, 601.2f: or the permanent a counter comes off for a spell's additional cost that lowers its cost (asked as the spell is cast).
      if (d.purpose === 'removeCountersCost') {
        return state.casting?.activation == null
          ? answerRemoveCountersFrom(state, action.objects)
          : answerRemoveCounters(state, action.objects);
      }
      // CR 701.67a: the artifacts and creatures tapped for the generic mana of a waterbend cost.
      if (d.purpose === 'waterbendCost' && state.casting !== null) {
        return answerWaterbend(state, action.objects);
      }
      // CR 701.26b: the permanents untapped to pay "Untap two tapped creatures you control".
      if (d.purpose === 'untapCost') return answerUntapCost(state, action.objects);
      // D-139: the permanents returned to their owners' hands to pay "Return an artifact you control to its owner's hand".
      if (d.purpose === 'bounce' || d.purpose === 'exileCost') {
        // Sneak: the unblocked attacker a spell's cost returns is chosen as the spell is cast.
        return state.casting?.activation == null
          ? answerCastReturn(state, action.objects)
          : answerReturnCost(state, action.objects);
      }
      if (d.forCost) {
        // The sacrifice of a cost: of an ability being activated, or an additional cost of a spell.
        return state.casting?.activation == null
          ? answerCastSacrifice(state, action.objects)
          : answerSacrificeCost(state, action.objects);
      }
      // CR 614.1c / 707.9 (D-151): the creature an artifact enters as a copy of.
      if (d.purpose === 'cipher')
        return finishResolutionAnswer(answerResolutionCipher(state, action.objects));
      // CR 614.12, 707.9 (Vesuva): a land played from the hand waits in the hand: it is played again with the answer.
      if (d.purpose === 'entersCopy' && state.resolution === null) {
        const played = playLand(
          { ...state, pending: null },
          seat,
          d.source,
          d.entersSoFar?.paid ?? null,
          d.face ?? 0,
          null,
          [],
          d.entersSoFar?.revealed,
          undefined,
          action.objects[0] ?? null,
        );
        if (!played.ok) return played;
        const answered: GameEvent = {
          kind: 'optionalAnswered',
          seat,
          source: d.source,
          accepted: action.objects.length > 0,
        };
        return ok(played.state, [answered, ...played.events]);
      }
      if (d.purpose === 'entersCopy' || d.purpose === 'entersCopyOther')
        return finishResolutionAnswer(answerResolutionEntersCopy(state, action.objects));
      // CR 303.4f (Mirrormade): the permanent a permanent entering as a copy of an Aura enchants (the question is about the permanent that asks it).
      if (d.purpose === 'auraHost' && d.subject === d.source) {
        const hosted = answerResolutionEntersAuraHost(state, action.objects);
        if (hosted !== null) return finishResolutionAnswer(hosted);
      }
      // CR 614.12, 122.1 (Sin, Unending Cataclysm): the permanents whose counters are removed as a permanent enters.
      if (d.purpose === 'entersRemoveCounters')
        return finishResolutionAnswer(answerResolutionRemoveCounters(state, action.objects));
      // CR 702.82a (D-185): the creatures sacrificed as a permanent with devour enters.
      if (d.purpose === 'devour')
        return finishResolutionAnswer(answerResolutionDevour(state, action.objects));
      return finishResolutionAnswer(answerResolutionChoice(state, action.objects, players));
    }
    case 'chooseCards': {
      // A discard paid as a cost can be taken back (CR 733) with `cancel`, like a sacrifice.
      if (d.forCost === true && action.kind === 'cancel') return cancelCast(state);
      if (action.kind !== 'chooseCards') return fail('Choose cards');
      if (!validCardsChoice(action.objects, d)) return fail('That is not a legal choice');
      if (d.forCost === true) {
        // CR 601.2b, 702.47a: the cards revealed to splice onto the spell being cast.
        if (d.purpose === 'splice') return answerCastSplice(state, action.objects);
        if (d.purpose === 'behold') return answerCastBehold(state, action.objects);
        if (d.purpose === 'additionalExile')
          return answerCastAdditionalExile(state, action.objects);
        // CR 702.138a (D-124): the other cards an escape cost exiles are chosen as the spell is cast.
        if (d.purpose === 'exile') {
          // D-232: "Exile two creature cards from your graveyard" as the cost of an activated ability.
          return state.casting?.activation == null
            ? answerCastExile(state, action.objects)
            : answerExileCost(state, action.objects);
        }
        return state.casting?.activation == null
          ? answerCastDiscard(state, action.objects)
          : answerDiscardCost(state, action.objects);
      }
      // CR 614.1a (Out of the Tombs): the draw step has no resolution; the card chosen returns in place of the draw and the step goes on.
      if (d.purpose === 'drawEmpty' && state.resolution === null) {
        const [card] = action.objects;
        if (card === undefined) return fail('Choose a card to return');
        const r = resumeDrawStep({ ...state, pending: null }, null, card);
        return ok(r.state, r.events);
      }
      // CR 103.6 (Gemstone Caverns): the card exiled from the hand after beginning the game with the land on the battlefield.
      if (d.purpose === 'openingExile') {
        const r = answerOpeningExile(state, action.objects);
        return r === null ? fail('Choose a card to exile') : ok(r.state, r.events);
      }
      // CR 608.2g (D-145): "You may cast a spell ... without paying its mana cost", "You may play the exiled card": none or one card.
      if (d.purpose === 'cast') {
        const [card] = action.objects;
        if (card === undefined) return finishResolutionAnswer(declineCastFree(state));
        // A land is played by the instruction; a spell is cast by the answer, as no player receives priority (CR 608.2g).
        if (isLandCard(state, card)) {
          return finishResolutionAnswer(answerResolutionCards(state, action.objects));
        }
        return acceptCastFree(state, card);
      }
      // CR 614.12, 607.2a (Living Lore): the card of the graveyard exiled as a permanent enters.
      if (d.purpose === 'entersExile')
        return finishResolutionAnswer(answerResolutionEntersExile(state, action.objects));
      // CR 614.12, 701.9 (Mox Diamond): the card discarded as a permanent would enter, or none.
      if (d.purpose === 'entersDiscard')
        return finishResolutionAnswer(answerResolutionEntersDiscard(state, action.objects));
      // CR 701.20a (D-225): the card revealed for a land's "you may reveal a Mountain or Plains card from your hand", chosen among several.
      if (d.purpose === 'reveal') {
        if (state.resolution !== null) {
          return finishResolutionAnswer(answerResolutionReveal(state, action.objects));
        }
        const [card] = action.objects;
        const played = playLand(
          { ...state, pending: null },
          seat,
          d.source,
          true,
          d.face ?? 0,
          null,
          [],
          card,
          undefined,
          d.entersSoFar?.copy,
        );
        return played;
      }
      // Ward's discard (D-095) is chosen by the payer while the ward ability resolves.
      return finishResolutionAnswer(answerResolutionCards(state, action.objects));
    }
    case 'arrangeCards': {
      if (action.kind !== 'arrangeCards') return fail('Arrange the cards');
      // CR 701.22a, 701.25a: every card looked at is placed exactly once, and only in a pile the
      // decision has (a reorder has no second pile).
      if (!isArrangement(d.cards, d.piles, action.top, action.other)) {
        return fail('Place every card exactly once');
      }
      if (d.purpose === 'redraw' && action.top.length > 0 && action.other.length > 0) {
        return fail('Keep all the cards on top, or put all of them on the bottom');
      }
      // CR 614.1a, 401.4 (Abundance): in the draw step there is no resolution; the cards revealed but not taken go on the bottom in the order given.
      if (state.resolution === null && d.purpose === 'bottom') {
        const r = answerDrawRevealArrange(state, action.other);
        return ok(r.state, r.events);
      }
      return finishResolutionAnswer(answerResolutionArrange(state, action.top, action.other));
    }
    case 'orderTriggers': {
      if (action.kind !== 'orderTriggers') return fail('Order the triggers');
      return answerOrderTriggers(state, seat, action.order);
    }
    case 'confirmOptional': {
      // The kicker question can be taken back, which rewinds the cast (CR 733).
      if (
        (d.purpose === 'kicker' ||
          d.purpose === 'gift' ||
          d.purpose === 'costChoice' ||
          d.purpose === 'buyback' ||
          d.purpose === 'offspring' ||
          d.purpose === 'conspire' ||
          d.purpose === 'waterbend' ||
          d.purpose === 'payLifeColorReduction') &&
        action.kind === 'cancel'
      ) {
        return cancelCast(state);
      }
      // CR 701.43d, 508.1g: "exert this creature as it attacks?" can be taken back, which asks for the attackers again (CR 733).
      if (d.purpose === 'exert') {
        if (action.kind === 'cancel') return answerExert(state, seat, d, 'cancel');
        if (action.kind === 'acceptOptional') return answerExert(state, seat, d, true);
        if (action.kind === 'declineOptional') return answerExert(state, seat, d, false);
        return fail('Accept, decline or cancel');
      }
      if (action.kind === 'acceptOptional') return answerConfirm(state, seat, d, true);
      if (action.kind === 'declineOptional') return answerConfirm(state, seat, d, false);
      return fail('Accept or decline');
    }
    case 'chooseOption': {
      // CR 733: the counters removed to pay a cost can be taken back with `cancel`, which rewinds the activation.
      if (d.forCost === true && action.kind === 'cancel') return cancelCast(state);
      if (action.kind !== 'chooseOption') return fail('Choose one of the options');
      return answerChooseOption(state, seat, d, action.option);
    }
    case 'chooseX': {
      // CR 107.3a, 601.2b, 602.2b (D-103): X is announced as the spell is cast or the ability
      // activated; the announcement can be taken back, which rewinds it (CR 733).
      // D-151: "pay any amount of {R}" is asked while an ability resolves: there is no cast to take back.
      if (
        (d.purpose === 'payAnyAmount' ||
          d.purpose === 'drawUpTo' ||
          d.purpose === 'chooseNumber') &&
        action.kind !== 'chooseX'
      ) {
        return fail('Choose how many');
      }
      // CR 702.37e, 107.3 (Bane of the Living): the X of a morph cost, asked as a special action begins: `cancel` takes the special action back (nothing was paid).
      if (d.purpose === 'turnFaceUp' && action.kind === 'cancel') {
        return answerTurnFaceUpX(state, seat, d, action);
      }
      // CR 107.3d: the X of a suspend cost, asked the same way.
      if (d.purpose === 'suspend' && action.kind === 'cancel') {
        return answerSuspendX(state, seat, d, action);
      }
      if (action.kind === 'cancel') return cancelCast(state);
      if (action.kind !== 'chooseX') return fail('Choose the value of X or cancel');
      if (!Number.isInteger(action.value) || action.value < d.min || action.value > d.max) {
        return fail(`X must be a whole number from ${d.min} to ${d.max}`);
      }
      if (d.purpose === 'turnFaceUp') return answerTurnFaceUpX(state, seat, d, action);
      if (d.purpose === 'suspend') return answerSuspendX(state, seat, d, action);
      if (d.values !== undefined && !d.values.includes(action.value)) {
        return fail('No legal target has that mana value: choose another X');
      }
      // D-151: how many times to pay in "You may pay any amount of {R}".
      if (
        d.purpose === 'payAnyAmount' ||
        d.purpose === 'drawUpTo' ||
        d.purpose === 'chooseNumber'
      ) {
        // CR 608.2d: the number a "choose a number" effect asks for is recorded the same way. D-217: how many cards "may draw up to two cards" draws.
        return finishResolutionAnswer(answerResolutionPayAmount(state, action.value));
      }
      // CR 702.33c (D-110): the count of Multikicker is the same question with another answer.
      if (d.purpose === 'multikicker') return answerKicks(state, action.value);
      // CR 702.56a (D-129): the count of Replicate is asked the same way.
      if (d.purpose === 'replicate') return answerReplicas(state, action.value);
      // CR 702.157a: the count of Squad is asked the same way.
      if (d.purpose === 'squad') return answerSquads(state, action.value);
      // CR 118.8, 601.2b (Chorus of the Conclave): the mana paid for counters.
      if (d.purpose === 'anyMana') return answerAnyManaChoice(state, action.value);
      // CR 118.8, 601.2f: how many counters to remove to lower the cost of the spell.
      if (d.purpose === 'removeCountersReduction') {
        return answerRemoveCountersChoice(state, action.value);
      }
      return answerX(state, action.value);
    }
    case 'chooseModes': {
      // CR 601.2b, 602.2b, 700.2a (D-114): the modes are announced as the spell is cast or the ability
      // activated, and can be taken back (CR 733); a triggered ability's cannot (CR 603.3c).
      if (d.forTrigger !== true && action.kind === 'cancel') return cancelCast(state);
      if (action.kind !== 'chooseModes') return fail('Choose modes');
      if (!isLegalModeSet(d.sets, action.modes)) return fail('That is not a legal choice of modes');
      if (d.forTrigger === true) return answerTriggerModeChoice(state, action.modes);
      return answerModes(state, action.modes);
    }
    case 'chooseParty': {
      // CR 700.8d, 101.4 (Stick Together): the party the player chose among the creatures they control.
      if (action.kind !== 'chooseParty') return fail('Choose a party');
      if (!isLegalParty(d.slots, action.party)) return fail('That is not a legal party');
      return finishResolutionAnswer(answerResolutionParty(state, action.party));
    }
    case 'choosePayOptions': {
      // CR 601.2f-h, 702.51a, 702.126a, 702.66a (D-120): what is tapped or exiled for the cost of a spell being
      // cast; the choice can be taken back, which rewinds the cast (CR 733).
      if (action.kind === 'cancel') return cancelCast(state);
      if (action.kind !== 'choosePayOptions') return fail('Choose what to tap or exile, or cancel');
      return answerPayOptions(state, action.objects);
    }
    case 'declareAttackers': {
      if (action.kind !== 'declareAttackers') return fail('Declare attackers');
      // CR 508.1 (Master Warcraft): when another player chooses the attackers, `seat` is that player and the creatures are those of the player the decision names.
      return answerAttackers(state, d.attackingPlayer ?? seat, action.attacks, d);
    }
    case 'declareBlockers': {
      if (action.kind !== 'declareBlockers') return fail('Declare blockers');
      // CR 509.1a (Berserker's Frenzy): when another player chooses the blocks, `seat` is that player and the blocks are those of the defender the decision names.
      return answerBlockers(state, d.defender ?? seat, action.blocks);
    }
    case 'assignDamage': {
      if (action.kind !== 'assignDamage') return fail('Assign combat damage');
      return answerDamage(state, d.step, action.assignments, d);
    }
    default: {
      const unreachable: never = d;
      return unreachable;
    }
  }
}

function validCardChoice(
  chosen: readonly ObjectId[],
  hand: readonly ObjectId[],
  count: number,
): boolean {
  return (
    chosen.length === count &&
    new Set(chosen).size === count &&
    chosen.every((id) => hand.includes(id))
  );
}
