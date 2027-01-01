/**
 * The zone-change pipeline (SPEC 17.1 A1, D-001). Every move between zones goes through
 * propose -> apply replacement effects (CR 614, 616) -> commit -> emit.
 *
 * Rules implemented here:
 * - CR 400.7 (General): the moved object is a new object with a new ObjectId; counters, damage,
 *   attachments and "until end of turn" effects do not carry over.
 * - CR 113.7a / 603.10: last-known information of the old object is recorded before it leaves.
 * - CR 702.34a (Flashback): a spell cast for its flashback cost is exiled instead of going to any
 *   other zone when it leaves the stack.
 * - CR 903.9b (Commander): a commander that would be put into its owner's hand or library may
 *   go to the command zone instead. This is the owner's choice, so the pipeline can answer
 *   `needsDecision`; the caller asks and calls again with `commanderChoice` set.
 * - CR 614.12 / 614.1c (replacement effects that modify how a permanent enters): "enters
 *   tapped" (possibly "unless ..."), "enters with counters" and "you may pay ... or it enters
 *   tapped" are applied as the object is created. The last asks its controller first, so the
 *   pipeline can answer `needsDecision`; the caller asks and calls again with `entersPaid` set.
 * - CR 614.12a (D-100): "As this enters, choose a creature type / a color" is asked before the permanent
 *   enters, whatever put it there (a resolving spell, an effect, a land played from the hand); the
 *   caller asks and calls again with `entersChosen` set, and the answer is stored on the new object.
 */

import type { Ability, EntryCounter, Zone } from '../ast/types';
import { TOKEN_PRESETS } from '../cards/tokens';
import type { CardId, ObjectId, SeatId } from '../ids';
import type {
  ChooseCardsDecision,
  ChooseOptionDecision,
  ChoosePermanentDecision,
  CommanderZoneDecision,
  ConfirmOptionalDecision,
  EntersSoFar,
} from '../state/decisions';
import type { GameEvent } from '../state/events';
import {
  addToZone,
  allocateObjectId,
  allocateTimestamp,
  definitionOf,
  getObject,
  getSeat,
  isSeatZone,
  loseLifeBy,
  patchObject,
  printedCard,
  removeFromZone,
  setObject,
} from '../state/ops';
import type {
  AsCreature,
  ChosenValues,
  FaceDownBy,
  GameObject,
  GameState,
  LastKnownInfo,
  StackData,
  TokenData,
} from '../state/types';
import { amountOf, historyCount } from './amounts';
import { attachEntered, auraTargetSpec } from './attach';
import { protectorChoices, protectorOption } from './battle-protector';
import { isAloneInCombat } from './blocked-by';
import { optionsFor } from './chosen';
import { evaluateCondition } from './conditions';
import { controllerOf } from './control';
import { copiableValues, valuesToCopy } from './copiable';
import { copyAuraHosts } from './copy-aura';
import { counterBonuses, entryCounters } from './counter-bonus';
import { counterBlockers } from './counter-prevention';
import { putCountersOn } from './counter-put';
import { asOneEvent } from './counter-together';
import { applyCreatureGains } from './creature-gains';
import { quietFlow } from './damage-order';
import { entersTransformed } from './day-night';
import { derive, oracleTextOf } from './derive';
import { permanentAlternative } from './derive-alt';
import { characteristicPtOf, commandersCastCount } from './derive-count';
import { typeViewOf } from './derive-view';
import { dieReplacementFor } from './die-replacement';
import { nextPlayerToChoose } from './each-player-choice';
import { createEmblem } from './emblem';
import {
  entersAsSaga,
  entersChoice,
  entersColorExcept,
  entersCopyOf,
  entersMayTapRad,
  entersOptions,
  entersPayment,
  entersReveal,
  entersRollSides,
  entersTapped,
  entersWithCounters,
  lifeOf,
} from './enters';
import { becomeChosenAsItEnters, becomeGroupCreatureAsItEnters } from './enters-become';
import {
  becomeCopyAsItEnters,
  copyCandidates,
  copyPairOthers,
  copySourceZone,
  vanishingException,
} from './enters-copy';
import { attachedCopySources, COPY_OF_ATTACHED } from './enters-copy-attached';
import { entersDiscardCandidates, entersDiscardDecision, entersDiscardOf } from './enters-discard';
import { entersExileCandidates, entersExileDecision, entersExileOf } from './enters-exile';
import {
  addCounterMaps,
  addEntrySubtypes,
  enteredTappedByEffect,
  groupEntersTapped,
  groupEntersUntapped,
  groupEntryCounters,
  groupEntrySubtypes,
} from './enters-group';
import {
  devourCandidates,
  devourDecision,
  devourOf,
  devourQualityOf,
  entryQuestion,
  keywordEntryCounters,
  riotGivesHaste,
  sunburstCounters,
  withGrantedReadAhead,
} from './enters-keywords';
import {
  entersRemoveCountersOf,
  removeAllCountersAsEntering,
  removeCountersCandidates,
  removeCountersDecision,
} from './enters-remove-counters';
import { canReveal, revealChoices, revealEvents, revealQuestion } from './enters-reveal';
import { withoutRun } from './enters-run';
import { entersTurnFaceDownOf, turnDownCandidates } from './enters-turn-face-down';
import { noteExiledCard } from './exile-notes';
import { faceDownEntry } from './face-down';
import { creatureCardsBarredFromEntering } from './global-statics';
import { applyGraveyardRider } from './graveyard-play';
import {
  exilesInsteadOfOwnGraveyard,
  exilesItselfInsteadOfEntering,
  exilesItselfInsteadOfGraveyard,
  exilesUncycledCyclingCard,
  linkingGraveyardReplacement,
  opponentGraveyardReplacement,
  shufflesItselfInsteadOfGraveyard,
} from './graveyard-replacement';
import { timesKickedOf } from './kicks';
import { isRoomDefinition } from './layouts';
import { gainLife } from './life-gain';
import { inSetLandGroup } from './lost-abilities-core';
import { manaSpentOf } from './mana-spent';
import { commanderCardOf, isCommanderCardId, meldPairIssue } from './melded';
import { isModified } from './modified';
import { gainRadCounters } from './player-counters';
import { lifeLossIsLocked } from './player-lock';
import { becomePrepared, dropPrepareCopy } from './prepare';
import { rollDie } from './roll-die';
import { recordSacrificed } from './sacrifice-log';
import { cantBeSacrificed } from './sacrifice-prevention';
import { countMatching } from './select';
import { shuffleLibrary } from './shuffle-library';
import { sourceInfo } from './source-info';
import { controlEffectsFor } from './spell-control';
import { keepsCounters } from './statics';
import { textValuesOf } from './text-change';
import { createTokens } from './tokens';
import { returnDelayedFor, turnExileReplacementFor } from './turn-exile-replacement';
import { turnFaceDownAll } from './turn-face-down';
import { exiledForNotBeingCast, type UncastEntry, wouldEnterAsCreature } from './uncast-entry';
import { xSymbolCount } from './x-value';

export interface MoveRequest {
  readonly object: ObjectId;
  readonly to: Zone;
  /** Seat whose zone receives it. Defaults to the owner for seat zones. */
  readonly toSeat?: SeatId;
  /** The discard that pays a cycling cost (CR 702.29c): the card is cycled, so "if it wasn't cycled, exile it instead" does not apply. */
  readonly cycled?: true;
  /**
   * A permanent spell another player gained control of becomes a permanent (CR 110.2b, 608.3a, Sudden Substitution): the spell's `StackData.gainedControl`. The new permanent is
   * controlled by the player who controls the spell (`toSeat`), but its controller by default is the player who put the spell on the stack, so its stored controller is that
   * player's and the changes of control are layer 2 effects on it, made as it is (`rules/spell-control.ts`). Only for a move to the battlefield, and not for a permanent that enters
   * under the control of a player another effect names (CR 110.2a, `entersChosen.controlOpponent`).
   */
  readonly controlFrom?: NonNullable<StackData['gainedControl']>;
  readonly position?: 'top' | 'bottom' | number;
  readonly tapped?: boolean;
  /** The owner's answer to CR 903.9b, once asked. Null or absent means "not asked yet". */
  readonly commanderChoice?: boolean | null;
  /**
   * The controller's answer to "you may pay ... or it enters tapped" (CR 614.12), once asked:
   * true pays and it enters untapped. Null or absent means "not asked yet".
   */
  readonly entersPaid?: boolean | null;
  /**
   * The controller's answer to "As this enters, choose a creature type / a color" (CR 614.12a), once
   * asked. Null or absent means "not asked yet". Ignored for a permanent that asks nothing.
   */
  readonly entersChosen?: ChosenValues | null;
  /**
   * The controller's answer to "As this enters, you may have it become a copy of any creature" (CR 707.9, D-151), once asked: the permanent it
   * copies, or null for none. Absent means "not asked yet". Ignored for a permanent that asks nothing.
   */
  readonly entersCopy?: ObjectId | null;
  /** `moveToZone.asCreature` (CR 205.1b): what the permanent is made besides its types as it is put there, read by the replacement that asks whether a creature would enter (CR 614.12). */
  readonly asCreature?: AsCreature;
  /** The answer to the second question of `entersAsCopy.exileTwoFromGraveyards` (The Mimeoplasm): the other card exiled, whose power is the number of counters. Absent means "not asked yet". */
  readonly entersCopyOther?: ObjectId;
  /** The permanent that enters as a copy of an Aura (Mirrormade, CR 303.4f) chose to enchant, once asked. Absent means "not asked yet". */
  readonly entersAuraHost?: ObjectId;
  /**
   * The controller's answer to "its controller chooses a player to be its protector" as a battle enters (CR 310.9a), once asked. Absent means "not asked yet". Ignored for a permanent
   * that is not a battle, and for a battle with one legal protector, which asks nothing.
   */
  readonly entersProtector?: SeatId;
  /**
   * The controller's answer to devour's "you may sacrifice any number of creatures" (CR 702.82a, D-185), once asked: the creatures sacrificed as
   * the permanent enters, possibly none. Absent means "not asked yet". Ignored for a permanent without devour.
   */
  readonly entersDevour?: readonly ObjectId[];
  /**
   * The controller's answer to "remove all counters from any number of artifacts, creatures, and enchantments" as the permanent enters (`asEntersRemoveCounters`, Sin, Unending Cataclysm), once
   * asked: the permanents the counters come off, possibly none. Absent means "not asked yet". Ignored for a permanent without that ability.
   */
  readonly entersRemoved?: readonly ObjectId[];
  /**
   * The controller's answer to "As this enters, exile a card from your graveyard" (`asEntersExile`, Living Lore, CR 614.12, 607.2a), once asked: the card of their graveyard exiled before the
   * permanent enters (none when no card matched). Absent means "not asked yet". Ignored for a permanent without that ability.
   */
  readonly entersExiled?: readonly ObjectId[];
  /**
   * The controller's answer to "If this artifact would enter, you may discard a land card instead" (`asEntersDiscard`, Mox Diamond, CR 614.12, 701.9), once asked: the card they discarded
   * (the discard is already done), or none, and the permanent is put into its owner's graveyard instead. Absent means "not asked yet". Ignored for a permanent without that ability.
   */
  readonly entersDiscarded?: readonly ObjectId[];
  /** Set by `moveObject` itself: the exiled cards `entersExiled` became (new objects in exile), which the permanent that enters remembers as exiled with it (`GameObject.linkedExile`). */
  readonly exiledLinked?: readonly ObjectId[];
  /**
   * The permanents the entering permanent turns face down as it enters (Ixidron, `asEntersTurnFaceDown`, CR 614.12, 708.2a): found by `moveObject` before anything moves, from the
   * battlefield without the permanents that enter with it, and turned down before the move. An empty list is done (or nothing to do).
   */
  readonly entersTurnedDown?: readonly ObjectId[];
  /** Set by `moveObject` itself: how many counters came off the permanents of `entersRemoved`, which the permanent's `countersRemovedAsEntered` counters read. */
  readonly countersRemoved?: number;
  /**
   * The controller's answers to riot (CR 702.136a, 702.136b, D-185) so far, one for each instance asked: `counter` or `haste`. The permanent is
   * asked again while there are fewer answers than instances. Ignored for a permanent without riot.
   */
  readonly entersRiot?: readonly string[];
  /**
   * The card the controller chose to reveal for "you may reveal a Mountain or Plains card from your hand" (CR 701.20a, D-225) once there was more than one,
   * after accepting. Absent means "not asked yet". Ignored for a permanent that asks nothing.
   */
  readonly entersRevealed?: ObjectId;
  /** Set by `moveObject` itself: how many creatures were sacrificed for devour, which the permanent's counters count (CR 702.82a). */
  readonly devoured?: number;
  /**
   * The permanent enters with counters on it (CR 122.6, 614.1c): "return it to the battlefield with a -1/-1
   * counter on it" (Persist). Only for a move to the battlefield; the counters are on it as it enters.
   */
  readonly withCounters?: EntryCounter | readonly EntryCounter[];
  /**
   * The face the new object has up, when it is not simply carried over: the face being cast when a
   * card moves to the stack (CR 709.3, 712.11b, 715.3), the face of a modal double-faced card played
   * as a land (CR 712.12). Without it a spell resolving onto the battlefield keeps the face it had
   * on the stack (CR 712.13) and an object going anywhere else has face 0 (CR 712.8a, 715.4).
   */
  readonly face?: number;
  /** The card is cast fused (CR 702.102a): the spell on the stack has the combined characteristics of both halves. Only for a move to the stack; any later move drops it. */
  readonly fused?: true;
  /** The card is exiled as a resolved Adventure (CR 715.3d): its owner may cast it from exile. */
  readonly onAdventure?: true;
  /**
   * For a creature put into a graveyard together with others (D-133, CR 614.12): the permanents with a "would die"
   * replacement as the event began (`replacementSources`), which still replace the death of a creature that dies with
   * them even if they have been moved already. Left out, the battlefield as it is.
   */
  readonly replacers?: readonly ObjectId[];
  /**
   * D-283 (CR 603.10a, 113.7a): the last-known information of this object was recorded when the event of several permanents leaving together
   * began (`recordLastKnown`, `rules/simultaneous.ts`), so it is not derived again here, after the others of the event left. Used only when that
   * record exists, and only for the one move that follows it: a later departure of the same object (it was regenerated, say) records anew.
   */
  readonly lkiRecorded?: true;
  /**
   * The permanent enters unearthed (CR 702.84a, D-124): it remembers it (`GameObject.alt`), so it has haste and,
   * if it would leave the battlefield, is exiled instead. Only for a move to the battlefield.
   */
  readonly alt?: 'unearth';
  /**
   * The permanents that entered the battlefield in the same event before this one (D-272, CR 603.6a, 614.12b: "return those cards to the battlefield"): the replacement
   * effects of this card that read the battlefield read it without them (`rules/enters-run.ts`). Only for a move to the battlefield; absent for a card that enters alone.
   */
  readonly alongside?: readonly ObjectId[];
  /**
   * D-277 (CR 701.42a, 712.14c): the other card of a meld pair, in the same zone as `object`: the two cards enter the battlefield as one melded permanent, with
   * their back faces up and combined (`face` is 1). `object` is the card the permanent is represented by first (`GameObject.card`); this object ceases to exist
   * as the permanent is made. The caller (`rules/meld.ts`) has checked that they can be melded (CR 701.42b). Only for a move to the battlefield.
   */
  readonly meldWith?: ObjectId;
  /**
   * The permanent enters the battlefield face down (CR 701.40a, 708.3, D-309): the card is turned face down before it enters, so none of its own enters replacement
   * effects, counters, choices or triggers apply, and the new object is a face-down permanent (`GameObject.faceDown`, labelled). What made it face down. The event
   * of the move carries no card (the card is hidden information while the permanent is face down). Only for a move to the battlefield.
   */
  readonly entersFaceDown?: FaceDownBy;
  /**
   * D-279 (CR 712.21b): the player who performs the move, when it is an effect's: the controller of the spell or ability that exiles. A player who exiles a
   * melded permanent determines the order of the two cards, whoever owns it. Absent for a move made by a rule or paid as a cost, where it is the
   * permanent's controller. Read only for a melded permanent that goes to exile.
   */
  readonly by?: SeatId;
}

export type MoveResult =
  | {
      readonly kind: 'done';
      readonly state: GameState;
      readonly events: readonly GameEvent[];
      /** The new object, or null if the object ceased to exist (an ability leaving the stack). */
      readonly newObject: ObjectId | null;
      /**
       * D-277, CR 712.21, 712.21c, 730.3c: a melded or merged permanent that left the battlefield became more than one object; `newObject` is the first card's (the commander's, when it
       * went to the command zone) and these are the others, in order. An effect that follows "the new object" does the same to each. Absent for everything else.
       */
      readonly alsoNewObjects?: readonly ObjectId[];
    }
  | {
      readonly kind: 'needsDecision';
      readonly decision:
        | Omit<CommanderZoneDecision, 'id'>
        | Omit<ConfirmOptionalDecision, 'id'>
        | Omit<ChooseOptionDecision, 'id'>
        | Omit<ChooseCardsDecision, 'id'>
        | Omit<ChoosePermanentDecision, 'id'>;
    };

/**
 * Records what the object looks like now as its last-known information (CR 113.7a, 603.10a). `rules/simultaneous.ts` calls it for every permanent
 * of an event in which several leave together, against the state as the event began (D-283).
 */
/** The power a creature that died had as it left (CR 208.1), for the turn log; nothing for another permanent. */
function diedPower(
  state: GameState,
  obj: GameObject,
  last: { readonly types: readonly string[]; readonly power?: unknown } | undefined,
): { power?: number } {
  const look = last ?? derive(state, obj);
  if (!look.types.includes('creature') || typeof look.power !== 'number') return {};
  return { power: look.power };
}

export function recordLastKnown(
  state: GameState,
  obj: GameObject,
  departedTogether?: readonly ObjectId[],
): GameState {
  return recordLki(state, obj, departedTogether);
}

/** Records what the object looked like just before it left (CR 113.7a, 603.10). */
function recordLki(
  state: GameState,
  obj: GameObject,
  departedTogether?: readonly ObjectId[],
): GameState {
  const d = derive(state, obj);
  // CR 113.7a, 303.4e (D-654): the Auras attached to it now, as the state-based action that puts them into the graveyard has not yet run.
  const auras = state.battlefield.flatMap((id) => {
    const attachment = state.objects[id];
    return attachment?.attachedTo === obj.id && derive(state, attachment).subtypes.includes('Aura')
      ? [{ id, controller: controllerOf(state, attachment) }]
      : [];
  });
  // CR 113.7a, 301.5: whatever is attached to it now (an Equipment too), for "an Equipment that was attached to it".
  const attachments = state.battlefield.flatMap((id) => {
    const attachment = state.objects[id];
    return attachment?.attachedTo === obj.id
      ? [{ id, controller: controllerOf(state, attachment) }]
      : [];
  });
  // CR 113.7a, 301.5, 603.10a: the Equipment attached to it now, for "if it was equipped".
  const equipment = state.battlefield.flatMap((id) => {
    const attachment = state.objects[id];
    return attachment?.attachedTo === obj.id &&
      derive(state, attachment).subtypes.includes('Equipment')
      ? [{ id, controller: controllerOf(state, attachment) }]
      : [];
  });
  const info: LastKnownInfo = {
    ...(departedTogether === undefined ? {} : { departedTogether }),
    ...(auras.length === 0 ? {} : { auras }),
    ...(equipment.length === 0 ? {} : { equipment }),
    ...(attachments.length === 0 ? {} : { attachments }),
    // CR 700.9, 113.7a (One with the Kami: "another modified creature you control dies"): whether it was modified, read while its counters and attachments are still there.
    ...(isModified(state, obj) ? { modified: true as const } : {}),
    ...(isAloneInCombat(state, obj.id) ? { aloneInCombat: true as const } : {}),
    // CR 113.7a: what it was just before it left, including who controlled it then (a control-changing effect, CR 613.1b, is not kept).
    object: { ...obj, controller: controllerOf(state, obj) },
    characteristics: {
      name: d.name,
      manaCost: d.manaCost,
      supertypes: d.supertypes,
      types: d.types,
      subtypes: d.subtypes,
      colors: d.colors,
      power: d.power,
      toughness: d.toughness,
      loyalty: d.loyalty,
      defense: null,
      oracleText: oracleTextOf(state, obj),
    },
    abilities: d.abilities,
    power: d.power,
    toughness: d.toughness,
    basePower: d.basePower,
    baseToughness: d.baseToughness,
  };
  return { ...state, lki: { ...state.lki, [obj.id]: info } };
}

/** Whether the face of `old` that enters is a battle. */
function entersAsBattle(state: GameState, old: GameObject, faceIndex: number): boolean {
  const card = printedCard(old);
  if (card === null) return false;
  return definitionOf(state, card).faces[faceIndex]?.types.includes('battle') === true;
}

/**
 * The protector of a battle entering the battlefield, or null for any other object (CR 310.9a). `chosen` is the answer of the controller when there was more than one legal
 * player; with one the player is not asked, and an answer that is not legal is not used.
 */
function protectorFor(
  state: GameState,
  old: GameObject,
  controller: SeatId,
  faceIndex: number,
  chosen: SeatId | undefined,
): SeatId | null {
  if (!entersAsBattle(state, old, faceIndex)) return null;
  const legal = protectorChoices(state, controller);
  return chosen !== undefined && legal.includes(chosen) ? chosen : (legal[0] ?? null);
}

/** The abilities of the face that enters. */
function enteringFace(
  state: GameState,
  old: GameObject,
  faceIndex: number,
): { readonly abilities: readonly Ability[] } | null {
  const card = printedCard(old);
  if (card === null) return null;
  const face = definitionOf(state, card).faces[faceIndex];
  if (face === undefined) return null;
  // CR 614.12, 305.7: a land whose basic land types a static ability would set as it is on the battlefield ("Nonbasic lands are Mountains.") has none of its rules text as it enters.
  if (face.types.includes('land') && inSetLandGroup(state, face.types, face.supertypes)) {
    return { abilities: [] };
  }
  return { abilities: face.abilities };
}

/**
 * The face the object has after the move: the one asked for; else a spell that becomes a permanent
 * keeps the face it had on the stack (CR 712.13); else the front face (CR 712.8a, 712.14, 715.4), but a daybound card enters with its back face up at night (CR 702.145b).
 */
function faceAfter(state: GameState, old: GameObject, request: MoveRequest): number {
  const face =
    request.face !== undefined
      ? request.face
      : old.zone === 'stack' && request.to === 'battlefield'
        ? old.face
        : 0;
  // CR 702.145b, 712.14a: a daybound card enters transformed at night.
  return face === 0 &&
    request.to === 'battlefield' &&
    request.entersFaceDown === undefined &&
    old.card !== null &&
    entersTransformed(state, definitionOf(state, old.card))
    ? 1
    : face;
}

/** CR 903.3, 903.3b: the object is a commander card, or a melded permanent one of whose two cards is a commander card. */
export function isCommanderCard(state: GameState, obj: GameObject): boolean {
  return commanderCardOf(state, obj) !== null;
}

/**
 * What a land played from the hand has been asked and answered so far (`PendingDecision.entersSoFar`), carried by the next question it asks so that playing it again with the answer does not ask the
 * first question twice. Absent when nothing was answered.
 */
function enteredSoFar(request: MoveRequest): EntersSoFar | undefined {
  const paid = request.entersPaid ?? null;
  const copy = request.entersCopy;
  if (paid === null && copy === undefined) return undefined;
  return {
    ...(paid === null ? {} : { paid }),
    ...(request.entersRevealed === undefined ? {} : { revealed: request.entersRevealed }),
    ...(copy === undefined ? {} : { copy }),
  };
}

/**
 * Moves one object (see the file comment). CR 702.82a (Devour, D-185): the creatures its controller chose to sacrifice as the permanent enters
 * are sacrificed first, before it is on the battlefield; the move itself then counts them. The devour question is the last one a permanent asks,
 * so by the time it is answered nothing else can need a decision and the sacrifices are never done twice.
 */
export function moveObject(state: GameState, request: MoveRequest): MoveResult {
  // Living Lore (CR 614.12, 607.2a, 406.3): "As this creature enters, exile an instant or sorcery card from your graveyard": the card is exiled before the permanent is on the battlefield, and
  // the permanent that enters remembers it. The answer is the card chosen; a card that has left the graveyard since is not exiled.
  if (
    request.to === 'battlefield' &&
    request.entersExiled !== undefined &&
    request.exiledLinked === undefined
  ) {
    let exiledState = state;
    const exiledEvents: GameEvent[] = [];
    const linked: ObjectId[] = [];
    for (const id of request.entersExiled) {
      if (exiledState.objects[id]?.zone !== 'graveyard') continue;
      const exiled = moveOne(exiledState, { object: id, to: 'exile' });
      if (exiled.kind !== 'done') continue;
      exiledState = exiled.state;
      exiledEvents.push(...exiled.events);
      if (exiled.newObject !== null && exiledState.objects[exiled.newObject]?.zone === 'exile') {
        linked.push(exiled.newObject);
      }
    }
    const moved = moveObject(exiledState, { ...request, exiledLinked: linked });
    if (moved.kind !== 'done') return moved;
    return { ...moved, events: [...exiledEvents, ...moved.events] };
  }
  // Sin, Unending Cataclysm (CR 614.12, 122.1): "As this enters, remove all counters from any number of ...": the counters come off before the permanent is on the battlefield, and the
  // move then counts them. Asked after devour, so nothing else is left to ask by now. None chosen is still an answer: the move counts 0.
  if (
    request.to === 'battlefield' &&
    request.entersRemoved !== undefined &&
    request.countersRemoved === undefined
  ) {
    const removed = removeAllCountersAsEntering(state, request.entersRemoved);
    const moved = moveObject(removed.state, { ...request, countersRemoved: removed.count });
    if (moved.kind !== 'done') return moved;
    return { ...moved, events: [...removed.events, ...moved.events] };
  }
  // Ixidron (CR 614.12, 708.2a): "As this creature enters, turn all other nontoken creatures face down": they are face down before the permanent is on the battlefield.
  if (
    request.to === 'battlefield' &&
    request.entersTurnedDown !== undefined &&
    request.entersTurnedDown.length > 0
  ) {
    const turned = turnFaceDownAll(state, request.entersTurnedDown);
    const moved = moveObject(turned.state, { ...request, entersTurnedDown: [] });
    if (moved.kind !== 'done') return moved;
    return { ...moved, events: [...turned.events, ...moved.events] };
  }
  const chosen = request.entersDevour ?? [];
  if (request.to !== 'battlefield' || chosen.length === 0 || request.devoured !== undefined) {
    return moveOne(state, request);
  }
  const owner = request.toSeat ?? controllerOf(state, getObject(state, request.object));
  const sacrificed = sacrificeForDevour(state, chosen, owner);
  const moved = moveOne(sacrificed.state, { ...request, devoured: sacrificed.count });
  if (moved.kind !== 'done') return moved;
  return { ...moved, events: [...sacrificed.events, ...moved.events] };
}

/** Sacrifices the creatures `ids` that `seat` still controls (CR 701.21a), as devour does (CR 702.82a): each goes to its owner's graveyard. */
export function sacrificeForDevour(
  input: GameState,
  ids: readonly ObjectId[],
  seat: SeatId,
): { state: GameState; events: GameEvent[]; count: number } {
  let state = input;
  const events: GameEvent[] = [];
  let count = 0;
  // D-283 (CR 603.10a): the creatures sacrificed together keep the last-known information recorded before the first leaves.
  const going = ids.filter((id) => {
    const obj = input.objects[id];
    return (
      obj?.zone === 'battlefield' &&
      controllerOf(input, obj) === seat &&
      !cantBeSacrificed(input, id)
    );
  });
  if (going.length > 1) {
    for (const id of going) {
      const obj = input.objects[id];
      if (obj !== undefined) state = recordLastKnown(state, obj, going);
    }
  }
  for (const id of ids) {
    const obj = state.objects[id];
    if (obj?.zone !== 'battlefield' || controllerOf(state, obj) !== seat) continue;
    // CR 701.21a, 101.2: a permanent that can't be sacrificed stays.
    if (cantBeSacrificed(state, id)) continue;
    const moved = moveOne(state, {
      object: id,
      to: 'graveyard',
      ...(going.length > 1 ? { lkiRecorded: true as const } : {}),
    });
    if (moved.kind !== 'done') continue;
    state = recordSacrificed(state, moved.state, obj, seat);
    events.push(...moved.events, { kind: 'sacrificed', permanent: id, controller: seat });
    count += 1;
  }
  return { state, events, count };
}

function moveOne(state: GameState, request: MoveRequest): MoveResult {
  const old = getObject(state, request.object);
  // D-277 (CR 701.42a, 712.14c): the other card of a meld pair that enters the battlefield with this one as one melded permanent.
  const partner =
    request.meldWith !== undefined && request.to === 'battlefield'
      ? getObject(state, request.meldWith)
      : undefined;
  if (partner !== undefined) {
    const issue = meldPairIssue(state, old, partner);
    if (issue !== null) throw new Error(`moveObject: can not meld: ${issue}`);
  }
  let to = request.to;
  let toSeat: SeatId | null = isSeatZone(to) ? (request.toSeat ?? old.owner) : null;

  // --- Replacement effects (CR 614, 616).
  // CR 702.34a (Flashback): a spell cast for its flashback cost is exiled instead of going anywhere
  // else when it leaves the stack (resolving, being countered, fizzling). It applies before the
  // commander replacement below, whose zones it removes (hand and library).
  // CR 702.127a (Aftermath), 702.180a (Harmonize): the same for a half cast from a graveyard with Aftermath and a spell cast for its harmonize cost.
  if (
    old.zone === 'stack' &&
    (old.stack?.flashback === true ||
      old.stack?.jumpStart === true ||
      old.stack?.aftermath === true ||
      old.stack?.alt === 'harmonize') &&
    to !== 'exile'
  ) {
    to = 'exile';
    toSeat = null;
  }
  // CR 702.146a (Disturb; rules text unchecked): "If a spell cast using its disturb ability would be put into a graveyard from the stack, exile it instead": it still enters the battlefield.
  if (old.zone === 'stack' && old.stack?.alt === 'disturb' && to === 'graveyard') {
    to = 'exile';
    toSeat = null;
  }
  // CR 614.1a, 614.6 (D-352): "If that spell would be put into a graveyard, exile it instead": a spell an effect let be cast with that rider goes to exile, not to a
  // graveyard, whatever puts it there (resolving, being countered, fizzling). It belongs to the spell, not to an ability of the card (CR 614.6), so it holds
  // whatever the card says; it comes before the commander replacement below, whose zones (hand, library) it does not touch.
  if (old.zone === 'stack' && old.stack?.exileInstead === true && to === 'graveyard') {
    to = 'exile';
    toSeat = null;
  }
  // CR 614.1a, 614.6 (Lorehold group 2): "If that spell would be put into a graveyard, put it on the bottom of its owner's library instead": a spell an effect let be cast with
  // that rider goes to the bottom of its owner's library, not to a graveyard, whatever puts it there (resolving, being countered, fizzling). It belongs to the spell, as the exile of
  // the one above does. It comes before the commander replacement below, which may then send a commander to the command zone instead (CR 903.9b).
  let position = request.position;
  if (old.zone === 'stack' && old.stack?.bottomInstead === true && to === 'graveyard') {
    to = 'library';
    toSeat = old.owner;
    position = 'bottom';
  }
  // CR 101.2 (Grafdigger's Cage): a creature card of a graveyard or a library can't enter the battlefield: it stays where it is. Nor can any card of those zones enter face down
  // (manifest, cloak): it would enter as a creature (CR 701.40f, 708.3).
  if (
    to === 'battlefield' &&
    (old.zone === 'graveyard' || old.zone === 'library') &&
    creatureCardsBarredFromEntering(state) &&
    (request.entersFaceDown !== undefined || derive(state, old).types.includes('creature'))
  ) {
    return { kind: 'done', state, events: [], newObject: null };
  }
  // CR 702.84a (Unearth, D-124): "If it would leave the battlefield, exile it instead of putting it anywhere
  // else." It belongs to the unearthed object, not to its abilities, so it holds when it lost them (CR 614.6).
  // It comes before the commander replacement below, whose zones (hand, library) it removes.
  // CR 614.1a, 614.6 (D-459): the same replacement for a permanent an effect marked `exileIfLeaves` ("If it would leave the battlefield, exile it instead of
  // putting it anywhere else", Whip of Erebos).
  if (
    old.zone === 'battlefield' &&
    (old.alt === 'unearth' || old.exileIfLeaves === true) &&
    to !== 'exile'
  ) {
    to = 'exile';
    toSeat = null;
  }
  // CR 614.1a, 614.6 (Chandra, Awakened Inferno): "If a permanent dealt damage this way would die this turn, exile it instead": the permanent the effect marked this turn.
  if (
    old.zone === 'battlefield' &&
    to === 'graveyard' &&
    old.exileIfDiesTurn !== undefined &&
    old.exileIfDiesTurn === state.turn.number
  ) {
    to = 'exile';
    toSeat = null;
  }
  // CR 122.1h (D-230): "If this permanent would be put into a graveyard from the battlefield, exile it instead": the replacement effect that one or more
  // finality counters create (Excava, the Risen Past). It belongs to the object, not to an ability, so it holds when the permanent lost its abilities.
  if (old.zone === 'battlefield' && to === 'graveyard' && (old.counters.finality ?? 0) > 0) {
    to = 'exile';
    toSeat = null;
  }
  // CR 614.1a, 614.6 (Luminous Phantom): "If ~ would be put into a graveyard from anywhere, exile it instead": the replacement effect of the object itself, while the face it has up
  // (the battlefield, the stack) has the ability. It comes before the die replacement and the commander replacement below, whose zones it leaves untouched or removes.
  if (to === 'graveyard' && exilesItselfInsteadOfGraveyard(state, old)) {
    to = 'exile';
    toSeat = null;
  }
  // CR 614.1a, 614.6, 701.24 (Blightsteel Colossus): "If ~ would be put into a graveyard from anywhere, reveal ~ and shuffle it into its owner's library instead": the same replacement
  // effect of the object itself, with another destination: its owner's library, which is shuffled once it is there (below). A commander that goes to its owner's library may still go to
  // the command zone instead (CR 903.9b, below), and then nothing is shuffled.
  let shuffleAfter = false;
  if (to === 'graveyard' && shufflesItselfInsteadOfGraveyard(state, old)) {
    to = 'library';
    toSeat = old.owner;
    position = 'top';
    shuffleAfter = true;
  }
  // CR 614.1a, 700.4 (D-133): "If a creature would die, instead exile it (and create a token)": a creature that would be
  // put into a graveyard from the battlefield is exiled, so it never dies. It comes after Unearth's exile (it no longer
  // would die) and before the commander replacement below, whose zones (hand, library) it removes.
  const dying =
    old.zone === 'battlefield' &&
    to === 'graveyard' &&
    derive(state, old).types.includes('creature');
  const dieInstead = dying ? dieReplacementFor(state, old, request.replacers) : null;
  if (dieInstead !== null) {
    to = 'exile';
    toSeat = null;
  }
  // CR 614.1a, 611.2a (Cosmic Intervention): "If a permanent you control would be put into a graveyard from the battlefield this turn, exile it instead": the replacement
  // effect an effect made for this turn. It applies to what is still going to a graveyard after the replacements above.
  const turnExile =
    old.zone === 'battlefield' && to === 'graveyard' ? turnExileReplacementFor(state, old) : null;
  if (turnExile !== null) {
    to = 'exile';
    toSeat = null;
  }
  // CR 614.1a, 614.12, 601.2h (Primeval Spawn): "If ~ would enter and it wasn't cast or no mana was spent to cast it, exile it instead."
  if (
    to === 'battlefield' &&
    exilesItselfInsteadOfEntering(state, old, faceAfter(state, old, request))
  ) {
    to = 'exile';
    toSeat = null;
  }
  // CR 614.1a, 122.1 (issue 102, Dauthi Voidwalker): "If a card would be put into an opponent's graveyard from anywhere, instead exile it with a void counter on it."
  const voidCounter = to === 'graveyard' ? opponentGraveyardReplacement(state, old) : null;
  if (voidCounter !== null) {
    to = 'exile';
    toSeat = null;
  }
  // CR 614.1a, 607.2a (Valgavoth): a card its controller did not control is exiled with the permanent instead of going to an opponent's graveyard.
  const linkingSource =
    to === 'graveyard' ? linkingGraveyardReplacement(state, old, request.replacers) : null;
  if (linkingSource !== null) {
    to = 'exile';
    toSeat = null;
  }
  // CR 614.1a, 614.12 (Hades, Sorcerer of Eld): "If a card or token would be put into your graveyard from anywhere, exile it instead": a card or token of the controller of the permanent.
  if (to === 'graveyard' && exilesInsteadOfOwnGraveyard(state, old, request.replacers)) {
    to = 'exile';
    toSeat = null;
  }
  // CR 614.1a, 611.2a, 111.1: "If a card would be put into your graveyard from anywhere this turn, exile that card instead": a card (never a token) of a player an effect of this turn covers.
  if (
    to === 'graveyard' &&
    old.token === null &&
    state.turn.exileCardsFor?.includes(old.owner) === true
  ) {
    to = 'exile';
    toSeat = null;
  }
  // CR 614.1a, 702.29c (Abandoned Sarcophagus): a card with a cycling ability that would go to its owner's graveyard and was not cycled is exiled instead.
  if (to === 'graveyard' && exilesUncycledCyclingCard(state, old, request.cycled === true)) {
    to = 'exile';
    toSeat = null;
  }
  // CR 712.21d, 903.9c (D-277): what the second card of a melded permanent does when the permanent leaves. A replacement effect applied to one of the two
  // cards affects both, so it goes where the permanent goes; only a commander can be exempt (CR 903.9b-c), going to the command zone while the other card
  // goes on to the zone the permanent would have been put into, which is the zone as it is here, after the replacements above.
  const companion = old.meldedWith;
  const companionTo = to;
  const companionToSeat = toSeat;
  // CR 903.9b (Commander): hand or library, from anywhere, becomes command zone at the owner's choice.
  // Command Beacon ("Put your commander into your hand from the command zone"): a commander that is already in the command zone is not asked: the replacement would put it where it is,
  // and the effect that moves it exists to take it out of that zone.
  if (
    isCommanderCard(state, old) &&
    old.zone !== 'command' &&
    (to === 'hand' || to === 'library')
  ) {
    if (request.commanderChoice === undefined || request.commanderChoice === null) {
      const from = old.zone;
      return {
        kind: 'needsDecision',
        decision: {
          kind: 'commanderZone',
          seat: old.owner,
          card: (commanderCardOf(state, old) ?? old.card) as NonNullable<typeof old.card>,
          object: old.id,
          from: from === 'graveyard' || from === 'exile' || from === 'library' ? from : 'hand',
        },
      };
    }
    if (request.commanderChoice) {
      to = 'command';
      toSeat = old.owner;
    }
  }

  // CR 614.1c, 614.12: "As this enters, you may pay 2 life. If you don't, it enters tapped."
  // The question comes before anything moves. Nothing is asked when it would enter tapped anyway
  // or when the controller has too little life to pay (CR 119.4).
  // CR 614.12a, 110.2 (Pendant of Prosperity): "enters under the control of an opponent of your choice": the opponent chosen as it enters.
  const enterController =
    request.entersChosen?.controlOpponent ?? request.toSeat ?? controllerOf(state, old);
  // CR 614.12, 614.12b (D-272): what the replacement effects of the entering card read is the battlefield without the cards that enter with it (`rules/enters-run.ts`).
  const before = withoutRun(state, request.alongside);
  const faceIndex = faceAfter(state, old, request);
  // CR 708.3 (D-309): a permanent that enters face down is turned face down before it enters, so the face of the card is not looked at: no enters replacement effect, counter
  // or choice of the card applies. What it is as it enters is the face-down status (`downEntry`), which the readers below see on the object they ask about.
  const downEntry = to === 'battlefield' ? faceDownEntry(state, request.entersFaceDown) : {};
  const entersDown = to === 'battlefield' && request.entersFaceDown !== undefined;
  const ownEntering =
    to === 'battlefield' && printedCard(old) !== null && !entersDown
      ? enteringFace(before, old, faceIndex)
      : null;
  // CR 707.9, 614.12 (D-151): "As this enters, you may have it become a copy of any creature on the battlefield". Nothing has moved yet. It is asked first: what the permanent
  // is as it enters decides what else it asks (CR 614.12a, 707.9: "as this enters" and "enters with" abilities of what it copies work).
  const soFar = enteredSoFar(request);
  const ownRule = ownEntering === null ? null : entersCopyOf(ownEntering.abilities);
  // CR 614.12, 616.1c (Infinite Reflection): an Aura on the battlefield may have the permanent enter as a copy of the creature it enchants, instead of any copy of its own.
  let attachedSources: ObjectId[] = [];
  if (ownEntering !== null) {
    const asEntering: GameObject = {
      ...old,
      zone: 'battlefield',
      zoneOwner: null,
      controller: enterController,
      face: faceIndex,
    };
    attachedSources = attachedCopySources(before, asEntering);
    // CR 616.1: a permanent that is no creature itself may become one with its own copy effect, which that of the Aura then replaces.
    const chosen =
      attachedSources.length > 0 || ownRule === null || request.entersCopy == null
        ? undefined
        : state.objects[request.entersCopy];
    if (chosen !== undefined) {
      const types = valuesToCopy(state, chosen).characteristics.types;
      attachedSources = attachedCopySources(before, asEntering, types);
    }
  }
  const copyRule = attachedSources.length > 0 ? COPY_OF_ATTACHED : ownRule;
  // With one such creature nothing is asked; with several, the controller of the permanent chooses whose copy applies last.
  const [onlySource, ...moreSources] = attachedSources;
  let entersCopy = request.entersCopy;
  if (onlySource !== undefined && moreSources.length === 0) entersCopy = onlySource;
  else if (onlySource !== undefined && !attachedSources.some((id) => id === entersCopy)) {
    return {
      kind: 'needsDecision',
      decision: {
        kind: 'choosePermanent',
        seat: enterController,
        source: old.id,
        subject: old.id,
        purpose: 'entersCopy',
        min: 1,
        max: 1,
        legal: attachedSources,
        ...(soFar === undefined ? {} : { entersSoFar: soFar }),
      },
    };
  }
  if (copyRule !== null && entersCopy === undefined) {
    const legal = copyCandidates(before, enterController, copyRule, old.id);
    if (legal.length > 0) {
      return {
        kind: 'needsDecision',
        decision: {
          kind: 'choosePermanent',
          seat: enterController,
          source: old.id,
          subject: old.id,
          purpose: 'entersCopy',
          ...(copyRule.exchangeTextBox === true ? { exchangeText: true as const } : {}),
          min: copyRule.optional === true ? 0 : 1,
          max: 1,
          legal,
          ...(soFar === undefined ? {} : { entersSoFar: soFar }),
        },
      };
    }
  }
  // The permanent it copies (still where it was), and what it is as it enters: the copiable values of it with the abilities the exception adds (CR 707.9b).
  const copiedNow = copyRule === null || entersCopy == null ? undefined : state.objects[entersCopy];
  const copiedEntry =
    copyRule !== null && copiedNow !== undefined && copiedNow.zone === copySourceZone(copyRule)
      ? copyRule.exchangeTextBox === true
        ? // CR 612.5, 614.12: the permanent keeps its own characteristics and enters with the other's rules text, so its "enters" abilities come from it.
          { ...copiableValues(state, old), abilities: textValuesOf(state, copiedNow).abilities }
        : valuesToCopy(state, copiedNow)
      : null;
  const copyAbilities: readonly Ability[] | null =
    copyRule === null || copiedEntry === null
      ? null
      : [
          ...copiedEntry.abilities,
          ...(copyRule.gains ?? []).map((keyword) => ({ kind: 'keyword' as const, keyword })),
          ...(copyRule.addStatics ?? []),
          ...(copyRule.addActivated ?? []),
          ...(copyRule.addTriggered ?? []),
          ...(copiedNow === undefined ? [] : vanishingException(state, copyRule, copiedNow)),
        ];
  const baseEntering = copyAbilities === null ? ownEntering : { abilities: copyAbilities };
  // CR 702.155a, 614.12: read ahead another permanent gives ("Sagas you control have read ahead") is applied as this one enters.
  const readAheadView: GameObject = {
    ...old,
    zone: 'battlefield',
    zoneOwner: null,
    controller: enterController,
    face: faceIndex,
  };
  const entering =
    baseEntering === null || to !== 'battlefield'
      ? baseEntering
      : { abilities: withGrantedReadAhead(before, baseEntering.abilities, readAheadView) };
  // CR 614.12: the permanent as it would be on the battlefield, for the replacement effects that read it there.
  const entryLook = (): UncastEntry => ({
    entering: {
      ...old,
      ...downEntry,
      zone: 'battlefield',
      zoneOwner: null,
      controller: enterController,
      face: faceIndex,
    },
    ...(copyRule === null || copiedEntry === null || entersCopy == null
      ? {}
      : { copy: { rule: copyRule, copied: entersCopy, controller: enterController } }),
    ...(request.asCreature === undefined ? {} : { asCreature: request.asCreature }),
  });
  // CR 614.1a, 601.2a, 701.24 (Don't Blink): a creature entering from exile, or from a spell that was cast from exile, is shuffled into its owner's library instead.
  if (
    to === 'battlefield' &&
    state.turn.shuffleEnteringFromExile === true &&
    old.card !== null &&
    (old.zone === 'exile' || (old.zone === 'stack' && old.stack?.castFrom === 'exile')) &&
    wouldEnterAsCreature(before, entryLook())
  ) {
    const moved = moveOne(state, { object: old.id, to: 'library', toSeat: old.owner });
    if (moved.kind !== 'done') return moved;
    const shuffled = shuffleLibrary(moved.state, old.owner);
    return { ...moved, state: shuffled.state, events: [...moved.events, ...shuffled.events] };
  }
  // CR 614.1a, 614.12, 616.1c (Containment Priest): "If a nontoken creature would enter and it wasn't cast, exile it instead", once what it enters as is known.
  if (
    to === 'battlefield' &&
    old.card !== null &&
    old.copyOf === undefined &&
    !(old.zone === 'stack' && old.stack?.kind === 'spell') &&
    exiledForNotBeingCast(before, entryLook())
  ) {
    // A card already in exile that would leave it becomes a new exiled object (CR 406.7).
    return moveOne(state, { object: old.id, to: 'exile' });
  }
  // CR 303.4f, 303.4g (Mirrormade): a permanent that enters as a copy of an Aura chooses what it enchants as it enters; with nothing to enchant it does not enter (a spell is put
  // into its owner's graveyard). An Aura card is not asked here: its spell had a target, or an effect gave the host (`aura-entry.ts`).
  const copyHosts =
    copyRule !== null && copiedEntry !== null && entersCopy != null && ownEntering !== null
      ? auraTargetSpec(
          definitionOf(state, printedCard(old) ?? ('' as never)).faces[faceIndex] ?? null,
        ) === null
        ? copyAuraHosts(state, old.id, copyRule, entersCopy, enterController)
        : null
      : null;
  if (copyHosts !== null) {
    if (copyHosts.length === 0) {
      if (old.zone !== 'stack') return { kind: 'done', state, events: [], newObject: null };
      return moveObject(state, { object: old.id, to: 'graveyard', toSeat: old.owner });
    }
    if (request.entersAuraHost === undefined && copyHosts.length > 1) {
      return {
        kind: 'needsDecision',
        decision: {
          kind: 'choosePermanent',
          seat: enterController,
          source: old.id,
          subject: old.id,
          purpose: 'auraHost',
          min: 1,
          max: 1,
          legal: copyHosts,
        },
      };
    }
  }
  const auraHost = copyHosts === null ? undefined : (request.entersAuraHost ?? copyHosts[0]);
  const payment = entering === null ? null : entersPayment(entering.abilities);
  const enterCtx = { controller: enterController, source: old.id };
  // CR 614.1c, 614.12, 616.1 (D-179): "Lands you control enter untapped": the permanent enters untapped whatever else would have it enter tapped
  // (the controller would choose that order), so a question about paying life to avoid entering tapped is moot and is not asked.
  const untappedByEffect =
    entering !== null &&
    groupEntersUntapped(before, {
      ...old,
      ...downEntry,
      zone: 'battlefield',
      controller: enterController,
      face: faceIndex,
    });
  // CR 614.12 (Vesuva): "enter tapped as a copy of any land": a land that enters as the copy enters tapped, so what would let it enter untapped is not asked.
  const tappedByCopy = copiedEntry !== null && copyRule?.entersTapped === true;
  const mayPay =
    payment !== null &&
    entering !== null &&
    !untappedByEffect &&
    !tappedByCopy &&
    request.tapped !== true &&
    !entersTapped(before, entering.abilities, enterCtx) &&
    (lifeOf(payment) <= 0 ||
      (!lifeLossIsLocked(state, enterController) &&
        getSeat(state, enterController).life >= lifeOf(payment)));
  // D-208 (CR 614.12, 701.20, 701.4): "you may reveal a Mountain or Plains card from your hand. If you don't, it enters tapped": the same question as a shock
  // land's, with nothing to pay. Nothing is asked when it enters tapped anyway or when no card (or permanent) qualifies.
  const revealRule = revealQuestion(
    before,
    enterController,
    entering === null ? null : entersReveal(entering.abilities),
    old.id,
  );
  const mayReveal =
    revealRule !== null &&
    entering !== null &&
    !untappedByEffect &&
    !tappedByCopy &&
    request.tapped !== true &&
    !entersTapped(before, entering.abilities, enterCtx) &&
    canReveal(before, enterController, revealRule, old.id);
  if (mayReveal && revealRule !== null && (request.entersPaid ?? null) === null) {
    const info = sourceInfo(state, old.id);
    return {
      kind: 'needsDecision',
      decision: {
        kind: 'confirmOptional',
        seat: enterController,
        source: old.id,
        sourceName: info?.name ?? '',
        sourceOracleText: info?.oracleText ?? '',
        reveal: {
          words: revealRule.words,
          ...(revealRule.fromBattlefield === true ? { behold: true as const } : {}),
        },
        ...(soFar === undefined ? {} : { entersSoFar: soFar }),
      },
    };
  }
  // D-225 (CR 701.20a): the player who revealed chooses which card, when there is more than one.
  if (mayReveal && revealRule !== null && request.entersPaid === true) {
    const choices = revealChoices(before, enterController, revealRule, old.id);
    if (choices.length > 1 && request.entersRevealed === undefined) {
      const info = sourceInfo(state, old.id);
      return {
        kind: 'needsDecision',
        decision: {
          kind: 'chooseCards',
          seat: enterController,
          source: old.id,
          purpose: 'reveal',
          zone: 'hand',
          legal: [...choices],
          min: 1,
          max: 1,
          reveal: true,
          prompt: `Reveal ${revealRule.words} from your hand${info === null ? '' : ` for ${info.name}`}.`,
          ...(soFar === undefined ? {} : { entersSoFar: soFar }),
        },
      };
    }
  }
  // CR 614.1d, 614.12, 122.1i: "You may have ~ enter tapped. If you do, you get two rad counters": asked before it enters, unless it enters tapped anyway or
  // untapped whatever its controller chooses.
  const tapRad = entering === null ? null : entersMayTapRad(entering.abilities);
  const mayTap =
    tapRad !== null &&
    entering !== null &&
    !untappedByEffect &&
    !tappedByCopy &&
    request.tapped !== true &&
    !entersTapped(before, entering.abilities, enterCtx);
  if (mayTap && tapRad !== null && (request.entersPaid ?? null) === null) {
    const info = sourceInfo(state, old.id);
    return {
      kind: 'needsDecision',
      decision: {
        kind: 'confirmOptional',
        seat: enterController,
        source: old.id,
        sourceName: info?.name ?? '',
        sourceOracleText: info?.oracleText ?? '',
        mayTapForRad: { rad: tapRad },
        ...(soFar === undefined ? {} : { entersSoFar: soFar }),
      },
    };
  }
  if (mayPay && payment !== null && (request.entersPaid ?? null) === null) {
    const info = sourceInfo(state, old.id);
    return {
      kind: 'needsDecision',
      decision: {
        kind: 'confirmOptional',
        seat: enterController,
        source: old.id,
        sourceName: info?.name ?? '',
        sourceOracleText: info?.oracleText ?? '',
        cost: payment,
        ...(soFar === undefined ? {} : { entersSoFar: soFar }),
      },
    };
  }

  // CR 614.12a: a choice that a replacement effect of the entering permanent needs is made before it
  // enters. Nothing has moved yet, so the object the question is about is still where it was.
  const choice = entering === null ? null : entersChoice(entering.abilities);
  // "Each player chooses war or peace" (CR 614.12a, 101.4): one question for each player, in turn order from the active player, before anything moves.
  const chooser =
    choice === 'eachPlayerOption' ? nextPlayerToChoose(before, request.entersChosen) : undefined;
  if (
    choice !== null &&
    (choice === 'eachPlayerOption'
      ? chooser !== undefined
      : (request.entersChosen ?? null) === null)
  ) {
    const asked = chooser ?? enterController;
    const gathered =
      request.entersChosen?.playerOptions === undefined
        ? soFar
        : { ...soFar, playerOptions: request.entersChosen.playerOptions };
    const info = sourceInfo(state, old.id);
    return {
      kind: 'needsDecision',
      decision: {
        kind: 'chooseOption',
        seat: asked,
        purpose: choice,
        options: optionsFor(
          choice,
          entering === null ? [] : entersOptions(entering.abilities),
          entering === null ? undefined : entersColorExcept(entering.abilities),
          // CR 119.4, 119.8: a player whose life total cannot change can pay only 0.
          lifeLossIsLocked(before, enterController) ? 0 : getSeat(before, enterController).life,
          { state: before, seat: asked },
        ),
        source: old.id,
        sourceName: info?.name ?? '',
        sourceOracleText: info?.oracleText ?? '',
        ...(gathered === undefined ? {} : { entersSoFar: gathered }),
      },
    };
  }

  // CR 614.12, 707.9b (The Mimeoplasm): "you may exile two creature cards from graveyards. If you do, it enters as a copy of one of those cards": after the card to copy, the other one,
  // whose power gives the counters. Asked only when more than one card is left to choose (with one left it is that one). Nothing has moved yet.
  if (
    copyRule?.exileTwoFromGraveyards !== undefined &&
    entersCopy != null &&
    request.entersCopyOther === undefined
  ) {
    const others = copyPairOthers(before, enterController, copyRule, entersCopy, old.id);
    if (others.length > 1) {
      return {
        kind: 'needsDecision',
        decision: {
          kind: 'choosePermanent',
          seat: enterController,
          source: old.id,
          subject: old.id,
          purpose: 'entersCopyOther',
          min: 1,
          max: 1,
          legal: others,
        },
      };
    }
  }

  // CR 310.9a, 310.12a: "As a battle enters the battlefield, its controller chooses a player to be its protector": asked of the controller, among their opponents still in the game,
  // unless there is only one. Nothing has moved yet.
  if (
    to === 'battlefield' &&
    !entersDown &&
    request.entersProtector === undefined &&
    entersAsBattle(before, old, faceIndex)
  ) {
    const legal = protectorChoices(before, enterController);
    if (legal.length > 1) {
      const info = sourceInfo(state, old.id);
      return {
        kind: 'needsDecision',
        decision: {
          kind: 'chooseOption',
          seat: enterController,
          purpose: 'protector',
          options: legal.map(protectorOption),
          source: old.id,
          sourceName: info?.name ?? '',
          sourceOracleText: info?.oracleText ?? '',
        },
      };
    }
  }

  // CR 702.136a, 702.136b (D-185), CR 702.98a: riot and unleash ask once for each instance (riot's first): the counter or haste, the counter or none.
  const faceAbilities = entering === null ? [] : entering.abilities;
  const riotAnswers = request.entersRiot ?? [];
  const entryAsk =
    entering === null
      ? null
      : entryQuestion(
          before,
          faceAbilities,
          { ...old, zone: 'battlefield', controller: enterController, face: faceIndex },
          {
            seat: enterController,
            source: old.id,
            name: sourceInfo(state, old.id)?.name ?? '',
            text: sourceInfo(state, old.id)?.oracleText ?? '',
          },
          riotAnswers,
        );
  if (entryAsk !== null) return { kind: 'needsDecision', decision: entryAsk };
  // CR 702.82a (D-185): "As this object enters, you may sacrifice any number of creatures": the last question, asked only when there is a creature to
  // sacrifice (the permanent is not on the battlefield, so it is not one).
  if (devourOf(faceAbilities) > 0 && request.entersDevour === undefined) {
    const quality = devourQualityOf(faceAbilities);
    const legal = devourCandidates(before, enterController, quality);
    if (legal.length > 0) {
      return {
        kind: 'needsDecision',
        decision: devourDecision(enterController, old.id, legal, quality),
      };
    }
  }

  // Sin, Unending Cataclysm (CR 614.12, 122.1): "As this creature enters, remove all counters from any number of artifacts, creatures, and enchantments": the last question, asked only
  // when there is a permanent with a counter that matches (the permanent is not on the battlefield, so it is not one of them).
  const removeRule = entersRemoveCountersOf(faceAbilities);
  if (removeRule !== null && to === 'battlefield' && request.entersRemoved === undefined) {
    const legal = removeCountersCandidates(before, enterController, removeRule.filter, old.id);
    // Thief of Blood (CR 614.12, 122.1): "remove all counters from all permanents" asks nothing; every permanent with a counter loses them, as if all had been chosen.
    if (removeRule.all) return moveObject(state, { ...request, entersRemoved: legal });
    if (legal.length > 0) {
      return {
        kind: 'needsDecision',
        decision: removeCountersDecision(enterController, old.id, legal),
      };
    }
  }

  // Ixidron (CR 614.12, 708.2a): "As this creature enters, turn all other nontoken creatures face down": nothing is asked; the permanents on the battlefield now (without those that
  // enter in the same event, which are not there yet) are the ones turned down.
  const turnDownFilter = entersTurnFaceDownOf(faceAbilities);
  if (turnDownFilter !== null && to === 'battlefield' && request.entersTurnedDown === undefined) {
    return moveObject(state, {
      ...request,
      entersTurnedDown: turnDownCandidates(before, enterController, turnDownFilter, old.id),
    });
  }

  // Living Lore (CR 614.12, 607.2a): "As this creature enters, exile an instant or sorcery card from your graveyard": the controller chooses the card before the permanent is on the
  // battlefield. Nothing is asked when no card matches (nothing is exiled) or one does (it is the only choice).
  const exileFilter = entersExileOf(faceAbilities);
  if (exileFilter !== null && to === 'battlefield' && request.entersExiled === undefined) {
    const legal = entersExileCandidates(before, enterController, exileFilter, old.id);
    const [only] = legal;
    if (legal.length === 0 || only === undefined) {
      return moveObject(state, { ...request, entersExiled: [] });
    }
    if (legal.length === 1) return moveObject(state, { ...request, entersExiled: [only] });
    return {
      kind: 'needsDecision',
      decision: entersExileDecision(
        enterController,
        old.id,
        legal,
        sourceInfo(state, old.id)?.name ?? '',
      ),
    };
  }

  // Mox Diamond (CR 614.1a, 614.12, 701.9): "If this artifact would enter, you may discard a land card instead. If you do, put this artifact onto the battlefield. If you don't, put it
  // into its owner's graveyard.": the controller chooses before the permanent is on the battlefield, so the question is asked while it is still where it was. With no card to discard it goes
  // to the graveyard without a question; the discard itself was done as the answer was taken.
  const discardFilter = entersDiscardOf(faceAbilities);
  if (discardFilter !== null && to === 'battlefield') {
    if (request.entersDiscarded === undefined) {
      const legal = entersDiscardCandidates(before, enterController, discardFilter, old.id);
      if (legal.length === 0) return moveObject(state, { ...request, entersDiscarded: [] });
      return {
        kind: 'needsDecision',
        decision: entersDiscardDecision(
          enterController,
          old.id,
          legal,
          sourceInfo(state, old.id)?.name ?? '',
        ),
      };
    }
    if (request.entersDiscarded.length === 0) {
      return moveObject(state, { object: old.id, to: 'graveyard', toSeat: old.owner });
    }
  }

  // --- Commit.
  // The old object ceases to exist (CR 400.7). Its last-known information is kept in `lki`.
  // D-283: a permanent of an event of several leaving together has its record from before the first of them moved (CR 603.10a).
  let next =
    request.lkiRecorded === true && state.lki[old.id] !== undefined ? state : recordLki(state, old);
  next = removeFromZone(next, old);
  {
    const { [old.id]: _gone, ...rest } = next.objects;
    next = { ...next, objects: rest };
  }
  // CR 701.42a, 712.14c (D-277): the second card of the pair is one object with the first from now on, so its own object ceases to exist.
  if (partner !== undefined) {
    next = recordLki(next, partner);
    next = removeFromZone(next, partner);
    const { [partner.id]: _partnerGone, ...rest } = next.objects;
    next = { ...next, objects: rest };
  }
  // CR 722.3c (D-214): the copy of a prepare spell stays in exile only while its permanent stays on the battlefield and prepared.
  if (old.prepareCopy !== undefined) next = dropPrepareCopy(next, old.prepareCopy);

  const events: GameEvent[] = [];
  // CR 707.10f, 608.3f (D-129): a copy of a permanent spell that resolves becomes a token permanent, with the
  // copiable values of the spell. A copy of a spell anywhere else (countered, resolved as an instant or sorcery)
  // ceases to exist (CR 707.10a, 704.5e), and so does an ability leaving the stack (CR 608.2n).
  const becomesToken = old.copyOf !== undefined && to === 'battlefield';
  // CR 722.3c (D-214): the copy of a prepare spell in exile is cast: it goes to the stack, still a copy of a spell.
  // D-654 (CR 707.12): so is the copy of a card made in exile to be cast as an effect resolves.
  const castPrepareCopy = (old.prepareOf !== undefined || old.cardCopy === true) && to === 'stack';
  if (old.card === null && old.token === null && !becomesToken && !castPrepareCopy) {
    return { kind: 'done', state: next, events, newObject: null };
  }

  const [newId, s1] = allocateObjectId(next);
  const [timestamp, s2] = allocateTimestamp(s1);
  next = s2;

  // CR 614.12 (D-272): the same battlefield, once the old object has left its zone: without the permanents that enter in the same event.
  const nextBefore = withoutRun(next, request.alongside);
  let tapped = request.tapped ?? false;
  let counters: Record<string, number> = {};
  // CR 122.1 (Skullbriar): counters that remain on the object as it moves. Not put again: added after every effect that changes counters entering, and no event.
  const retained: Readonly<Record<string, number>> =
    to !== 'hand' &&
    to !== 'library' &&
    Object.keys(old.counters).length > 0 &&
    keepsCounters(state, old)
      ? old.counters
      : {};
  const printed = printedCard(old);
  if (to === 'battlefield' && printed !== null && !entersDown) {
    // CR 614.1c / 614.12: replacement effects of the entering object itself.
    const face = definitionOf(next, printed).faces[faceIndex];
    // CR 306.5b: a planeswalker enters with loyalty counters equal to its printed loyalty.
    if (face?.types.includes('planeswalker') && face.loyalty !== null) {
      counters = { ...counters, loyalty: face.loyalty };
      // CR 702.150a (Compleated), 107.4f: if life was paid for Phyrexian mana symbols of its cost, it enters with two fewer loyalty counters for each of them (2 life each).
      const phyrexianLife = old.zone === 'stack' ? (old.stack?.phyrexianLifePaid ?? 0) : 0;
      if (
        phyrexianLife > 0 &&
        face.abilities.some((a) => a.kind === 'keyword' && a.keyword.kind === 'compleated')
      ) {
        counters = { ...counters, loyalty: Math.max(0, face.loyalty - phyrexianLife) };
      }
    }
    // CR 310.4b: a battle enters with defense counters equal to its printed defense.
    if (face?.types.includes('battle') && face.defense !== null) {
      counters = { ...counters, defense: face.defense };
    }
    // CR 707.9, 614.12a: a permanent that enters as a copy has the abilities of what it copies as it enters: its "enters tapped" and "enters with counters" apply.
    const abilities = withGrantedReadAhead(
      nextBefore,
      copyAbilities ?? enteringFace(nextBefore, old, faceIndex)?.abilities ?? [],
      readAheadView,
    );
    // CR 614.12: its conditions look at the battlefield without it, which is what `next` is.
    if (entersTapped(nextBefore, abilities, enterCtx)) tapped = true;
    // CR 614.1c, 614.12 (Vesuva): "enter tapped as a copy of any land": tapped only when it did enter as a copy.
    if (copyAbilities !== null && copyRule?.entersTapped === true) tapped = true;
    // CR 107.3m: "enters with X counters" reads the X of the spell it resolved from, which only a
    // spell on the stack has (D-103); a card put onto the battlefield from another zone has X = 0.
    const castX = old.zone === 'stack' && old.stack?.kind === 'spell' ? (old.stack.x ?? 0) : 0;
    // CR 702.138b, 702.138c (D-124): "escapes with" counters only for a spell cast for its escape cost.
    const escaped = old.zone === 'stack' && old.stack?.alt === 'escape';
    // CR 702.176a (issue 81): a permanent whose spell was cast for its impending cost enters with that many time counters.
    if (old.zone === 'stack' && old.stack?.kind === 'spell' && old.stack.alt === 'impending') {
      const impending = face?.alternativeCosts?.find((a) => a.kind === 'impending');
      if (impending?.kind === 'impending') {
        counters = { ...counters, time: (counters.time ?? 0) + impending.counters };
      }
    }
    // D-131: "a +1/+1 counter on it for each Zombie card in your graveyard" counts as it enters, for the player who
    // controls it, looking at the game without it (the card has already left its old zone).
    // D-254, CR 702.33c: "for each time it was kicked" reads the kicks of the spell it resolved from (0 for a card put onto the battlefield by an effect).
    const kicks = old.zone === 'stack' && old.stack?.kind === 'spell' ? timesKickedOf(old) : 0;
    // CR 614.12, 706.1, 706.2 (Neverwinter Hydra): "As this enters, roll X d6": the dice are rolled before it is on the battlefield, one after the other, X being the X of its spell
    // (0 for a permanent that was not cast, CR 107.3g); the total of the results is what its counters read.
    const rollSides = entersRollSides(abilities);
    let diceTotal = 0;
    if (rollSides !== null) {
      for (let i = 0; i < castX; i += 1) {
        const rolled = rollDie(next, enterController, rollSides);
        next = rolled.state;
        events.push(...rolled.events);
        diceTotal += rolled.result;
      }
    }
    counters = entersWithCounters(
      abilities,
      counters,
      castX,
      escaped,
      (a) =>
        a.kind === 'manaSpent'
          ? // Converge (CR 105.1, 601.2h, 614.12): the mana spent on the spell this permanent came from; nothing for a card that was not cast.
            manaSpentOf(old, a.fromType, a.snow === true, a.colors === true)
          : a.kind === 'diedThisTurn'
            ? historyCount(nextBefore, a, enterController)
            : a.kind === 'aggregate' ||
                a.kind === 'greatestCountOfAnOpponent' ||
                a.kind === 'greatestCardsDrawnByAnOpponent'
              ? // CR 614.12 (Towering Titan): the total of a stat over the permanents on the battlefield without this one, read as it enters.
                amountOf(nextBefore, a, { controller: enterController, source: newId }, [])
              : countMatching(nextBefore, a.filter, { controller: enterController, source: newId }),
      kicks,
      request.countersRemoved ?? 0,
      diceTotal,
      request.entersChosen?.option ?? null,
      commandersCastCount(nextBefore, enterController),
      // Epochrasite (CR 601.2a): the spell it came from was cast from a hand.
      old.zone === 'stack' && old.stack?.kind === 'spell' && old.stack.castFrom === 'hand',
      // CR 614.12: an "if" of its counters looks at the battlefield without it.
      (condition) => evaluateCondition(nextBefore, condition, enterCtx),
    );
    // CR 614.1c, 122.6 (Yuna, Grand Summoner): "that creature enters with two additional +1/+1 counters on it", from the effect the spell used up as it was cast.
    if (old.zone === 'stack' && old.stack?.entersWithCounters !== undefined) {
      counters = addCounterMaps(counters, old.stack.entersWithCounters);
    }
    // CR 714.3a: a Saga enters with a lore counter.
    counters = entersAsSaga(
      copiedEntry?.characteristics.subtypes ?? face?.subtypes ?? [],
      counters,
      abilities,
      request.entersChosen ?? null,
    );
    if (request.withCounters !== undefined) {
      // Semester's End: an entry with `ifType` counts only when the permanent has the type as it enters (its card's types: a copy or an effect is not on it yet).
      const entering = definitionOf(state, old.card ?? ('' as never)).faces[faceIndex];
      const arrived = new Set(entering?.types ?? []);
      for (const entry of Array.isArray(request.withCounters)
        ? request.withCounters
        : [request.withCounters as EntryCounter]) {
        if (entry.ifType !== undefined && !arrived.has(entry.ifType)) continue;
        // Heroic Return (CR 205.3m, 614.1c): "If a Hero enters this way": the creature types the card has as it enters, a changeling's included.
        if (
          entry.ifSubtype !== undefined &&
          !typeViewOf(state, old).subtypes.includes(entry.ifSubtype)
        ) {
          continue;
        }
        // The First Tyrannic War (CR 107.3, 202.1, 707.9b): "if its mana cost contains {X}": the mana cost of the permanent as it enters, that of what it copies when it enters as a copy.
        if (
          entry.ifXInManaCost === true &&
          xSymbolCount(copiedEntry?.characteristics.manaCost ?? entering?.manaCost ?? []) === 0
        ) {
          continue;
        }
        // Gilraen (CR 122.6): `also` are more kinds of counter it enters with.
        for (const each of [
          { counter: entry.counter, count: entry.count },
          ...(entry.also ?? []),
        ]) {
          counters = { ...counters, [each.counter]: (counters[each.counter] ?? 0) + each.count };
        }
      }
    }
    // Issue 241 (CR 903.8, 122.6): mana spent on this commander spell with "it enters with ... +1/+1 counters equal to the number of times it's been cast from the command
    // zone this game": that many for each such mana, this cast included (`commanderCasts` already counts it).
    const manaCounters = old.zone === 'stack' ? (old.stack?.commanderCastCounters ?? 0) : 0;
    if (manaCounters > 0 && old.card !== null) {
      const extra = manaCounters * (state.commanderCasts[old.card] ?? 0);
      if (extra > 0) counters = { ...counters, '+1/+1': (counters['+1/+1'] ?? 0) + extra };
    }
    const fixedManaCounters = old.zone === 'stack' ? (old.stack?.manaRiderCounters ?? 0) : 0;
    if (fixedManaCounters > 0) {
      counters = { ...counters, '+1/+1': (counters['+1/+1'] ?? 0) + fixedManaCounters };
    }
    // CR 702.82a, 702.136a (D-185): the counters of devour and of the riot instances that chose the counter.
    counters = addCounterMaps(
      counters,
      keywordEntryCounters(abilities, riotAnswers, request.devoured ?? 0),
    );
    // CR 702.44a, 702.44b (Sunburst): counters for the colors of the mana spent on the spell this permanent came from; a creature gets +1/+1 counters, any other permanent charge counters.
    counters = addCounterMaps(
      counters,
      sunburstCounters(abilities, old, face?.types.includes('creature') === true),
    );
    if (revealRule !== null && !tapped && !untappedByEffect) {
      if (mayReveal && request.entersPaid === true) {
        // CR 701.20a, 701.4a: the card of the hand is revealed (a permanent is only chosen).
        events.push(
          ...revealEvents(before, enterController, revealRule, old.id, request.entersRevealed),
        );
      } else {
        tapped = true; // "If you don't, it enters tapped."
      }
    }
    if (mayTap && tapRad !== null && request.entersPaid === true) {
      // CR 614.1d, 122.1i: "If you do, you get two rad counters": the controller chose to have it enter tapped.
      tapped = true;
      const got = gainRadCounters(next, enterController, tapRad, enterController);
      next = got.state;
      events.push(...got.events);
    }
    // CR 119.4, 614.12 (pay any amount of life): the life the controller chose to pay is lost as the permanent enters, whatever else the replacement effects of entering do.
    const lifePaid = request.entersChosen?.lifePaid ?? 0;
    if (lifePaid > 0 && entersChoice(abilities) === 'lifePaid') {
      const seat = getSeat(next, enterController);
      next = loseLifeBy(next, enterController, lifePaid);
      events.push({
        kind: 'lifeChanged',
        seat: enterController,
        from: seat.life,
        to: seat.life - lifePaid,
      });
    }
    if (payment !== null && !tapped && !untappedByEffect) {
      if (mayPay && request.entersPaid === true) {
        // CR 119.4: paying life is losing that much life.
        const seat = getSeat(next, enterController);
        const paid = lifeOf(payment);
        next = loseLifeBy(next, enterController, paid);
        events.push({
          kind: 'lifeChanged',
          seat: enterController,
          from: seat.life,
          to: seat.life - paid,
        });
      } else {
        tapped = true; // "If you don't, it enters tapped."
      }
    }
  }

  // CR 614.1c, 614.12 (D-519): "Until your next turn, creatures your opponents control enter tapped".
  if (
    to === 'battlefield' &&
    !tapped &&
    groupEntersTapped(before, {
      ...old,
      ...downEntry,
      zone: 'battlefield',
      controller: enterController,
      face: faceIndex,
    })
  ) {
    tapped = true;
  }
  if (
    to === 'battlefield' &&
    !tapped &&
    enteredTappedByEffect(before, {
      ...old,
      ...downEntry,
      zone: 'battlefield',
      controller: enterController,
      face: faceIndex,
    })
  ) {
    tapped = true;
  }
  // CR 614.12, 616.1 (D-179): "Lands you control enter untapped" beats an "enters tapped" and a "put onto the battlefield tapped".
  if (untappedByEffect) tapped = false;
  const controller = to === 'battlefield' ? enterController : old.owner;
  if (to === 'battlefield' && becomesToken) {
    // CR 306.5b, 310.4b, 707.10f (D-200): a copy of a planeswalker or battle spell that resolves is a token that enters with loyalty or
    // defense counters equal to the loyalty or defense it copied.
    const copied = copiableValues(state, old).characteristics;
    if (copied.types.includes('planeswalker') && copied.loyalty !== null) {
      counters = { ...counters, loyalty: copied.loyalty };
    }
    if (copied.types.includes('battle') && copied.defense !== null) {
      counters = { ...counters, defense: copied.defense };
    }
  }
  // CR 702.62a (D-128): "If you cast a creature spell this way, it gains haste until you lose control of the spell
  // or the permanent it becomes": the permanent remembers it came from a suspended creature spell.
  const enteredAlt =
    permanentAlternative(old.stack?.alt) ??
    (to === 'battlefield' &&
    old.zone === 'stack' &&
    old.stack?.suspended === true &&
    derive(state, old).types.includes('creature')
      ? ('suspend' as const)
      : undefined);
  const castDoor =
    to === 'battlefield' &&
    !becomesToken &&
    !entersDown &&
    old.zone === 'stack' &&
    old.stack?.kind === 'spell' &&
    old.card !== null &&
    isRoomDefinition(definitionOf(state, old.card))
      ? faceIndex
      : null;
  // CR 903.9c, 730.3: a merged permanent that leaves is one permanent and each component becomes an object. The first is the top component's, except that when the owner of a commander
  // that is a component chooses the command zone, the commander card is the one that goes there and the others (the top one too) go where the permanent would have.
  const leaving = old.merged;
  const commanderGoesAlone = leaving !== undefined && to === 'command' && old.zone !== 'command';
  const mainIndex = commanderGoesAlone
    ? Math.max(
        0,
        leaving.findIndex((part) => isCommanderCardId(state, part.card)),
      )
    : 0;
  const mainPart = leaving === undefined ? undefined : leaving[mainIndex];
  const movedCard = mainPart === undefined ? old.card : mainPart.card;
  // CR 110.2b, 608.3a: the permanent a spell another player gained control of becomes is controlled by that player, and by default by the player who put the spell on the stack.
  const controlFromSpell =
    to === 'battlefield' && request.entersChosen?.controlOpponent === undefined
      ? request.controlFrom
      : undefined;
  const created: GameObject = {
    id: newId,
    card: becomesToken ? null : movedCard,
    ...(castPrepareCopy ? { copyOf: old.copyOf } : {}),
    zone: to,
    zoneOwner: toSeat,
    owner: old.owner,
    controller: controlFromSpell === undefined ? controller : controlFromSpell.default,
    // Only a spell on the stack and a permanent have a face other than the front one.
    face: !becomesToken && (to === 'stack' || to === 'battlefield') ? faceIndex : 0,
    // CR 702.102a: a fused split spell exists only on the stack.
    ...(to === 'stack' && request.fused === true ? { fused: true as const } : {}),
    // CR 701.42a, 712.4a (D-277): the second card of the melded permanent.
    ...(partner?.card != null ? { meldedWith: partner.card } : {}),
    tapped,
    // A permanent gets the retained counters once the ones it enters with are settled (below), so no effect changes them.
    counters: to === 'battlefield' ? counters : addCounterMaps(counters, retained),
    damage: 0,
    damagedByDeathtouch: false,
    timestamp,
    // CR 707.10f: the token has the copiable values of the spell it was a copy of; it is no longer a copy of a spell.
    token: becomesToken
      ? { ...valuesToCopy(state, old), copy: true as const }
      : mainPart === undefined
        ? old.token
        : mainPart.token,
    attachedTo: null,
    protector:
      to === 'battlefield' && !entersDown
        ? protectorFor(next, old, controller, faceIndex, request.entersProtector)
        : null,
    // CR 708.2a, 708.6 (D-308): a permanent that enters face down.
    ...downEntry,
    stack: null,
    // CR 702.33d: a permanent that came from a kicked spell remembers it ("if it was kicked").
    ...(to === 'battlefield' && old.stack?.kicked === true ? { kicked: true as const } : {}),
    ...(to === 'battlefield' && old.stack?.kicks !== undefined ? { kicks: old.stack.kicks } : {}),
    // CR 702.33f: and which kicker costs of a "Kicker [A] and/or [B]" it was kicked with.
    ...(to === 'battlefield' && old.stack?.kickers !== undefined
      ? { kickers: old.stack.kickers }
      : {}),
    // CR 107.3m (Hylda group 3): an enters-the-battlefield trigger that refers to X reads the X of the spell the permanent resolved from.
    ...(to === 'battlefield' && old.stack?.kind === 'spell' && (old.stack.x ?? 0) > 0
      ? { castX: old.stack.x ?? 0 }
      : {}),
    // CR 702.119a, 608.2h (Adipose Offspring): "if this creature's emerge cost was paid".
    ...(to === 'battlefield' &&
    old.stack?.kind === 'spell' &&
    old.stack.emergeToughness !== undefined
      ? { emergeToughness: old.stack.emergeToughness }
      : {}),
    // CR 400.7d, 601.2h (Patagia Viper): "unless {U} was spent to cast it": a permanent remembers the colors of the mana spent on the spell it came from.
    ...(to === 'battlefield' &&
    old.stack?.kind === 'spell' &&
    (old.stack.manaSpent?.colors?.length ?? 0) > 0
      ? { castManaColors: old.stack.manaSpent?.colors ?? [] }
      : {}),
    // CR 400.7d, 601.2h (Adamant): "if at least three red mana was spent to cast this spell": how much mana of each color was spent on the spell the permanent came from.
    ...(to === 'battlefield' &&
    old.stack?.kind === 'spell' &&
    old.stack.manaSpent?.byColor !== undefined
      ? { castManaByColor: old.stack.manaSpent.byColor }
      : {}),
    // CR 400.7d, 601.2h (Jeleva): "where X is the amount of mana spent to cast it": the total of the spell the permanent came from.
    ...(to === 'battlefield' && old.stack?.kind === 'spell' && (old.stack.manaSpent?.total ?? 0) > 0
      ? { castManaSpent: old.stack.manaSpent?.total ?? 0 }
      : {}),
    // CR 601.2a, 603.4: "if you cast it": a permanent remembers that it was cast, and from where.
    ...(to === 'battlefield' && old.stack?.kind === 'spell' && old.stack.castFrom !== undefined
      ? { castFrom: old.stack.castFrom }
      : {}),
    // CR 702.157a: a permanent that came from a spell whose squad cost was paid remembers how many times ("for each time its squad cost was paid").
    ...(to === 'battlefield' && (old.stack?.squads ?? 0) > 0
      ? { squads: old.stack?.squads ?? 0 }
      : {}),
    // CR 702.51c, 400.7d: a permanent remembers the creatures that convoked the spell it came from.
    ...(to === 'battlefield' && old.stack?.convokedBy !== undefined
      ? { convokedBy: old.stack.convokedBy }
      : {}),
    // CR 702.175a: a permanent that came from a spell whose offspring cost was paid remembers it ("if its offspring cost was paid").
    ...(to === 'battlefield' && old.stack?.offspringPaid === true
      ? { offspringPaid: true as const }
      : {}),
    // CR 603.4 (Orator of Ojutai): "if you revealed a Dragon card or controlled a Dragon as you cast this spell".
    ...(to === 'battlefield' && (old.stack?.beheld === true || old.stack?.controlledAsCast === true)
      ? { revealedOrControlled: true as const }
      : {}),
    // CR 702.175a, 613.1f: the offspring cost was one a static ability gave the spell, so the permanent's face has no trigger for it.
    ...(to === 'battlefield' && old.stack?.offspringGranted === true
      ? { offspringGranted: true as const }
      : {}),
    // CR 702.174 (D-135): a permanent remembers the opponent its spell's gift was promised to.
    ...(to === 'battlefield' && old.stack?.giftTo !== undefined
      ? { giftTo: old.stack.giftTo }
      : {}),
    // CR 702.74a, 702.109a (D-121): a permanent remembers that its evoke or dash cost was paid.
    ...(to === 'battlefield' && enteredAlt !== undefined ? { alt: enteredAlt } : {}),
    // CR 702.138a: the permanent whose spell was cast for an escape cost an effect gave its card remembers that the cost is not on its face.
    ...(to === 'battlefield' && old.stack?.escapeGrant !== undefined
      ? { escapeGranted: true as const }
      : {}),
    // CR 607.2a, 702.138a: the cards exiled to pay the escape cost are exiled with the permanent ("cards exiled with this creature"); a new object each time it escapes, so only the last.
    ...(to === 'battlefield' && (old.stack?.escapeExiled?.length ?? 0) > 0
      ? { linkedExile: [...(old.stack?.escapeExiled ?? [])] }
      : {}),
    // CR 607.2a, 702.66a: the cards exiled to pay for Delve are exiled with the permanent the spell becomes ("exiled with this creature's delve ability").
    ...(to === 'battlefield' && (old.stack?.delveExiled?.length ?? 0) > 0
      ? {
          delveExiled: [...(old.stack?.delveExiled ?? [])],
          // The same cards are also what "exiled with this creature" names (Ethereal Forager), with those an escape cost exiled.
          linkedExile: [...(old.stack?.escapeExiled ?? []), ...(old.stack?.delveExiled ?? [])],
        }
      : {}),
    // CR 607.2a, 614.12 (Living Lore): the card exiled as the permanent entered is exiled with it.
    ...(to === 'battlefield' && (request.exiledLinked?.length ?? 0) > 0
      ? { linkedExile: [...(request.exiledLinked ?? [])] }
      : {}),
    // CR 702.74a: the permanent whose spell was cast for an evoke cost a static ability gave it remembers that the cost is not on its face.
    ...(to === 'battlefield' && old.stack?.evokeGrant !== undefined
      ? { evokeGranted: true as const }
      : {}),
    // CR 702.152a: the permanent whose spell was cast for a blitz cost a static ability gave it remembers that the cost is not on its face.
    ...(to === 'battlefield' && old.stack?.blitzGrant === true
      ? { blitzGranted: true as const }
      : {}),
    // CR 702.35a, 613.1f: the permanent whose spell was cast for a madness cost a permanent gave its card remembers that the cost is not on its face.
    ...(to === 'battlefield' && old.stack?.madnessGrant === true
      ? { madnessGranted: true as const }
      : {}),
    // CR 702.84a (D-124): a permanent returned by unearth remembers it.
    ...(to === 'battlefield' && request.alt !== undefined ? { alt: request.alt } : {}),
    // CR 702.84a, 613.1f: the Unearth was one a static ability gave the card in the graveyard, which its face does not have.
    ...(to === 'battlefield' &&
    request.alt === 'unearth' &&
    printed !== null &&
    definitionOf(next, printed).faces[faceIndex]?.abilities.some(
      (a) => a.kind === 'keyword' && a.keyword.kind === 'unearth',
    ) !== true
      ? { unearthGranted: true as const }
      : {}),
    // CR 702.136a (D-185): an instance of riot that chose haste ("If you don't, it gains haste").
    ...(to === 'battlefield' && riotGivesHaste(riotAnswers) ? { riotHaste: true as const } : {}),
    // CR 715.3d: an Adventure that resolved is exiled, and its owner may cast the card from there.
    ...(to === 'exile' && request.onAdventure === true ? { onAdventure: true as const } : {}),
    // CR 715.3d (D-187): the Adventure's controller may play the card, which is not their own when they took it from another player's library.
    ...(to === 'exile' &&
    request.onAdventure === true &&
    request.toSeat !== undefined &&
    request.toSeat !== old.owner
      ? { adventureBy: request.toSeat }
      : {}),
    // CR 709.5d (Room): a permanent with a shared type line is given the unlocked designation of the half that was cast as it enters; one that was not cast enters with neither.
    ...(castDoor === null ? {} : { unlockedDoors: [castDoor] }),
    // CR 614.12a, 607.2d: what the controller chose as it entered (D-100), the new object's own.
    ...(to === 'battlefield' &&
    choice !== null &&
    request.entersChosen != null &&
    request.entersChosen.secretOpponent === undefined &&
    request.entersChosen.controlOpponent === undefined
      ? { chosen: request.entersChosen }
      : {}),
    // CR 614.12a (Guardian Archon): "secretly choose an opponent" is kept on the permanent as its own secret choice, made by the player who controls it as it enters.
    ...(to === 'battlefield' && request.entersChosen?.secretOpponent !== undefined
      ? { secretChoice: { player: request.entersChosen.secretOpponent, by: enterController } }
      : {}),
  };
  next = setObject(next, created);
  next = addToZone(next, to, toSeat, newId, position ?? 'top');
  if (controlFromSpell !== undefined) {
    next = {
      ...next,
      continuousEffects: [...next.continuousEffects, ...controlEffectsFor(controlFromSpell, newId)],
    };
  }
  // CR 712.21, 730.3 (D-277): a melded permanent that leaves the battlefield is one permanent that leaves and two cards that are put into the zone, a merged permanent one permanent
  // and one object for each of its components: the others become objects of their own, with their own new ids and timestamps, in the zone their owner's card goes to (the command
  // zone is the commander card's alone, CR 903.9c). The first object is made above, so what is shared (the replacement effects, the moment) is decided once for all (CR 712.21d, 730.3d).
  const also: GameObject[] = [];
  const others: readonly { readonly card: CardId | null; readonly token: TokenData | null }[] =
    leaving !== undefined
      ? leaving.filter((_, index) => index !== mainIndex)
      : companion !== undefined
        ? [{ card: companion, token: null }]
        : [];
  if (others.length > 0 && to !== 'battlefield' && to !== 'stack') {
    const goesOn = to === 'command' && old.zone !== 'command' ? companionTo : to;
    const goesOnSeat = to === 'command' && old.zone !== 'command' ? companionToSeat : toSeat;
    for (const other of others) {
      const [alsoId, s3] = allocateObjectId(next);
      const [alsoStamp, s4] = allocateTimestamp(s3);
      next = s4;
      const part: GameObject = {
        id: alsoId,
        card: other.card,
        zone: goesOn,
        zoneOwner: goesOnSeat,
        owner: old.owner,
        controller: old.owner,
        face: 0,
        tapped: false,
        counters: {},
        damage: 0,
        damagedByDeathtouch: false,
        timestamp: alsoStamp,
        token: other.token,
        attachedTo: null,
        protector: null,
        stack: null,
      };
      also.push(part);
      next = setObject(next, part);
      next = addToZone(next, goesOn, goesOnSeat, alsoId, request.position ?? 'top');
    }
  }
  const copyEvents: GameEvent[] = [];
  // CR 722.3a, 722.3c (D-214): "This creature enters prepared."
  if (
    to === 'battlefield' &&
    printed !== null &&
    !entersDown &&
    (definitionOf(next, printed).faces[faceIndex]?.abilities ?? []).some(
      (a) => a.kind === 'replacement' && a.replacement.kind === 'entersPrepared',
    )
  ) {
    const prepared = becomePrepared(next, newId);
    next = prepared.state;
    copyEvents.push(...prepared.events);
  }
  // CR 114.1, 114.2, 614.12 (Tibalt, Cosmic Impostor): "As this enters, you get an emblem with ...": made as the permanent enters, before anything can trigger or be played, and linked to
  // the permanent (`emblemSource`) so that "exiled with ~" in the emblem reads the cards it exiles with its linked abilities.
  if (to === 'battlefield' && printed !== null && !entersDown && !becomesToken) {
    for (const a of definitionOf(next, printed).faces[faceIndex]?.abilities ?? []) {
      if (a.kind !== 'replacement' || a.replacement.kind !== 'asEntersEmblem') continue;
      const made = createEmblem(
        next,
        controller,
        a.replacement.abilities,
        a.replacement.text,
        sourceInfo(next, newId)?.name,
        newId,
      );
      next = made.state;
      copyEvents.push(...made.events);
    }
  }
  // CR 707.9, 614.12 (D-151): "As this enters, you may have it become a copy of any creature ... except it has haste": it enters as a copy, so the
  // abilities that trigger as it enters see the copy. The values are the original's as they are now (CR 707.2), with what the exception adds.
  const copiedObject =
    copyRule === null || entersCopy == null ? undefined : next.objects[entersCopy];
  if (
    to === 'battlefield' &&
    copyRule !== null &&
    copiedObject !== undefined &&
    copiedObject.zone === copySourceZone(copyRule)
  ) {
    // CR 707.2, 707.9b: the values of the card are taken as it is in the graveyard, before the cards are exiled.
    const pairOther =
      copyRule.exileTwoFromGraveyards === undefined
        ? undefined
        : (request.entersCopyOther ??
          copyPairOthers(before, controller, copyRule, copiedObject.id, old.id)[0]);
    // CR 208.2, 604.3: the power of the card in the graveyard: the printed one, or what its characteristic-defining ability gives a `*` (it works in every zone).
    const otherValues =
      pairOther === undefined ? undefined : copiableValues(next, getObject(next, pairOther));
    const printedPower = otherValues?.characteristics.power ?? 0;
    let otherPower = 0;
    if (printedPower !== '*') otherPower = printedPower;
    else if (pairOther !== undefined && otherValues !== undefined) {
      otherPower =
        characteristicPtOf(next, getObject(next, pairOther), otherValues.abilities)?.power ?? 0;
    }
    const became = becomeCopyAsItEnters(next, newId, copyRule, copiedObject.id, controller);
    next = became.state;
    events.push(...became.events);
    // CR 303.4f (Mirrormade): it enters attached to the permanent its controller chose, which the Aura copy it became enchants.
    if (auraHost !== undefined) {
      const attached = attachEntered(next, newId, auraHost);
      next = attached.state;
      events.push(...attached.events);
    }
    copyEvents.push(...became.counterEvents);
    // CR 614.12, 707.9b, 122.6 (The Mimeoplasm): both cards are exiled as it enters, and it enters with as many counters as the power of the other one.
    if (copyRule.exileTwoFromGraveyards !== undefined && pairOther !== undefined) {
      for (const card of [copiedObject.id, pairOther]) {
        if (next.objects[card]?.zone !== 'graveyard') continue;
        const exiled = moveObject(next, { object: card, to: 'exile', commanderChoice: false });
        if (exiled.kind !== 'done') continue;
        next = exiled.state;
        events.push(...exiled.events);
      }
      if (otherPower > 0) {
        const kind = copyRule.exileTwoFromGraveyards.counter;
        counters = { ...counters, [kind]: (counters[kind] ?? 0) + otherPower };
        const copy = getObject(next, newId);
        next = setObject(next, {
          ...copy,
          counters: { ...copy.counters, [kind]: (copy.counters[kind] ?? 0) + otherPower },
        });
      }
    }
    // CR 707.9b, 107.3m: "except it enters with X additional +1/+1 counters": the X of the spell it came from, 0 for a permanent that was not cast.
    if (copyRule.withX !== undefined) {
      const castX = old.zone === 'stack' && old.stack?.kind === 'spell' ? (old.stack.x ?? 0) : 0;
      if (castX > 0) {
        const kind = copyRule.withX.counter;
        counters = { ...counters, [kind]: (counters[kind] ?? 0) + castX };
        const copy = getObject(next, newId);
        next = setObject(next, {
          ...copy,
          counters: { ...copy.counters, [kind]: (copy.counters[kind] ?? 0) + castX },
        });
      }
    }
  }
  // CR 614.12a, 613.2a, 707.2 (Corrupted Shapeshifter): "As this creature enters, it becomes your choice of a 3/3 creature with flying, ...": after the copy effect it may enter with.
  if (to === 'battlefield') next = becomeChosenAsItEnters(next, newId);
  // CR 614.12, 613.2a (Displaced Dinosaurs): a historic permanent its controller has enter is a 7/7 Dinosaur creature too.
  if (to === 'battlefield') next = becomeGroupCreatureAsItEnters(next, newId);
  // CR 707.9b, 614.12, 122.6 (Spark Double): "except it enters with an additional +1/+1 counter on it if it's a creature, ... an additional loyalty counter on it if it's a planeswalker".
  if (to === 'battlefield' && copyRule?.extraCounters !== undefined && copiedObject !== undefined) {
    const types = derive(next, getObject(next, newId)).types;
    for (const extra of copyRule.extraCounters) {
      if (!types.includes(extra.type)) continue;
      const more = extra.count ?? 1;
      counters = { ...counters, [extra.counter]: (counters[extra.counter] ?? 0) + more };
      const copy = getObject(next, newId);
      next = setObject(next, {
        ...copy,
        counters: {
          ...copy.counters,
          [extra.counter]: (copy.counters[extra.counter] ?? 0) + more,
        },
      });
    }
  }
  if (to === 'battlefield') {
    // CR 614.12, 122.6 (D-149): apply entry counters to the characteristics after an as-entry copy, without the entering group on the battlefield.
    const entering = getObject(next, newId);
    const beforeEntry = withoutRun(next, [...(request.alongside ?? []), newId]);
    const added = groupEntryCounters(beforeEntry, { ...entering, stack: old.stack });
    counters = addCounterMaps(counters, added);
    // D-380 (CR 122.6, 101.2): counter prohibitions apply to the permanent as it would enter too.
    const finalCounters = entryCounters(
      beforeEntry,
      { ...entering, counters: addCounterMaps(entering.counters, added) },
      addCounterMaps(entering.counters, added),
      enterController,
    );
    next = setObject(next, { ...entering, counters: addCounterMaps(finalCounters, retained) });
    counters = entryCounters(beforeEntry, entering, counters, enterController);
    // CR 614.1c, 205.1b (Master Biomancer): "... and as a Mutant in addition to its other types".
    next = addEntrySubtypes(
      next,
      newId,
      groupEntrySubtypes(beforeEntry, { ...entering, stack: old.stack }),
    );
  }
  // D-151 (CR 702.10): "If that mana is spent on a Dragon creature spell, it gains haste until end of turn": the permanent a spell with that mark becomes
  // has haste until the end of the turn.
  if (
    to === 'battlefield' &&
    old.zone === 'stack' &&
    old.stack?.hasteUntilEnd === true &&
    derive(state, old).types.includes('creature')
  ) {
    const [stamp, stamped] = allocateTimestamp(next);
    next = {
      ...stamped,
      continuousEffects: [
        ...stamped.continuousEffects,
        {
          id: `ce${stamp}`,
          timestamp: stamp,
          objects: [newId],
          until: 'endOfTurn',
          change: { kind: 'grantKeyword', keyword: { kind: 'haste' } },
        },
      ],
    };
  }
  // CR 400.7a (Eight-and-a-Half-Tails): an effect that changed the color of a permanent spell on the stack goes on applying to the permanent the spell becomes.
  if (to === 'battlefield' && old.zone === 'stack') {
    next = {
      ...next,
      continuousEffects: next.continuousEffects.map((e) =>
        e.change.kind === 'setColors' && e.objects.includes(old.id)
          ? { ...e, objects: [...e.objects, newId] }
          : e,
      ),
    };
  }
  // Strago and Relm (CR 608.2g, 613.1f): "If you cast a creature spell this way, it gains haste and ...": the permanent a creature spell with that rider becomes has the abilities.
  if (
    to === 'battlefield' &&
    old.zone === 'stack' &&
    old.stack?.creatureGains !== undefined &&
    derive(state, old).types.includes('creature')
  ) {
    next = applyCreatureGains(next, newId, old.stack.creatureGains);
  }
  // Nalfeshnee (CR 707.10f, 613.1f): the token a copy of a permanent spell becomes has the abilities the copy carried.
  if (to === 'battlefield' && old.zone === 'stack' && old.stack?.permanentGains !== undefined) {
    next = applyCreatureGains(next, newId, old.stack.permanentGains);
  }
  // D-232: "If you cast a spell this way, that artifact enters tapped" / "If you do, it gains ...": what the permission of a permanent gives the permanent.
  if (to === 'battlefield' && old.zone === 'stack' && old.stack?.graveyardPlay !== undefined) {
    next = applyGraveyardRider(next, newId, old.stack.graveyardPlay);
  }
  // D-151: a permanent that entered this turn (Celebration), under whose control and as which types.
  if (to === 'battlefield') {
    const entered = derive(next, getObject(next, newId));
    next = {
      ...next,
      turnLog: {
        ...next.turnLog,
        entered: [
          ...next.turnLog.entered,
          {
            object: newId,
            controller,
            types: entered.types,
            subtypes: entered.subtypes,
            token: created.token !== null,
          },
        ],
      },
    };
  }
  // CR 400.7, 207.2c (Revolt): a permanent that left the battlefield this turn for any zone, under the control it had as it left.
  if (old.zone === 'battlefield') {
    next = {
      ...next,
      turnLog: {
        ...next.turnLog,
        left: [
          ...(next.turnLog.left ?? []),
          {
            controller: sourceInfo(next, old.id)?.controller ?? controllerOf(state, old),
            types: next.lki[old.id]?.characteristics.types ?? derive(state, old).types,
            token: old.token !== null,
          },
        ],
      },
    };
  }
  // CR 700.4 (D-179): a card put into a graveyard from the battlefield this turn ("that was put there from the battlefield this turn").
  if (old.zone === 'battlefield' && to === 'graveyard') {
    const last = next.lki[old.id];
    const diedUnder = sourceInfo(next, old.id)?.controller ?? controllerOf(state, old);
    next = {
      ...next,
      turnLog: {
        ...next.turnLog,
        died: [
          ...next.turnLog.died,
          {
            controller: diedUnder,
            types: last?.characteristics.types ?? derive(state, old).types,
            token: old.token !== null,
            // CR 700.9, 603.10a: modified as it left (`state` is still the battlefield with its counters and attachments).
            modified: isModified(state, old),
            subtypes: last?.characteristics.subtypes ?? derive(state, old).subtypes,
            ...diedPower(state, old, last?.characteristics),
            // CR 108.3, 400.3: the graveyard it went to is its owner's; kept only when that is not the player who controlled it.
            ...(old.owner === diedUnder ? {} : { owner: old.owner }),
          },
        ],
      },
    };
  }
  if (old.zone === 'battlefield' && to === 'graveyard' && created.card !== null) {
    next = {
      ...next,
      turnLog: { ...next.turnLog, graveyarded: [...next.turnLog.graveyarded, newId] },
    };
  }
  // CR 712.21, 730.3 (D-277): the other cards of a melded or merged permanent are cards put into a graveyard from the battlefield too.
  const alsoGraveyarded = also.filter((part) => part.zone === 'graveyard' && part.card !== null);
  if (old.zone === 'battlefield' && alsoGraveyarded.length > 0) {
    next = {
      ...next,
      turnLog: {
        ...next.turnLog,
        graveyarded: [...next.turnLog.graveyarded, ...alsoGraveyarded.map((part) => part.id)],
      },
    };
  }
  // The card exiled instead has the counter (CR 122.1): a void counter (Dauthi Voidwalker), or a blood counter when the creature's death was replaced by Rayami's ability. A token is
  // no card (CR 111.1) and has none.
  const exileCounter = voidCounter ?? dieInstead?.counter ?? null;
  if (
    exileCounter !== null &&
    to === 'exile' &&
    created.card !== null &&
    next.objects[newId] !== undefined
  ) {
    const exiled = getObject(next, newId);
    next = patchObject(next, newId, { counters: { ...exiled.counters, [exileCounter]: 1 } });
  }
  // CR 202.3, 400.7 (Bell Borca, Spectral Sergeant): "Note the mana value of each card as it's put into exile."
  if (to === 'exile' && created.card !== null && next.objects[newId] !== undefined) {
    next = noteExiledCard(next, newId);
  }
  // CR 603.2, 404.1: a card put into a graveyard from anywhere ("whenever a land card is put into your graveyard ... for the first time each turn").
  if (to === 'graveyard' && created.card !== null) {
    next = {
      ...next,
      turnLog: {
        ...next.turnLog,
        graveyardEntries: [
          ...next.turnLog.graveyardEntries,
          {
            seat: old.owner,
            types: derive(next, getObject(next, newId)).types,
            from: old.zone,
          },
        ],
      },
    };
  }
  // CR 404.1, 400.7: a card put into a graveyard from anywhere but the battlefield ("put there from anywhere other than the battlefield this turn").
  if (to === 'graveyard' && old.zone !== 'battlefield' && created.card !== null) {
    next = {
      ...next,
      turnLog: {
        ...next.turnLog,
        graveyardedElsewhere: [...(next.turnLog.graveyardedElsewhere ?? []), newId],
      },
    };
  }
  // CR 701.9, 701.17, 404.1: a card put into a graveyard from a library ("that was discarded or put there from a library this turn"); a discard is recorded by `discardOne`.
  if (old.zone === 'library' && to === 'graveyard' && created.card !== null) {
    next = {
      ...next,
      turnLog: {
        ...next.turnLog,
        discardedOrFromLibrary: [...(next.turnLog.discardedOrFromLibrary ?? []), newId],
        graveyardedFromLibrary: [...(next.turnLog.graveyardedFromLibrary ?? []), newId],
      },
    };
  }
  // CR 400.7 (D-206): a card that left a graveyard ("if a card left your graveyard this turn").
  if (old.zone === 'graveyard' && to !== 'graveyard' && old.card !== null) {
    next = {
      ...next,
      turnLog: {
        ...next.turnLog,
        leftGraveyard: [...next.turnLog.leftGraveyard, old.owner],
        leftGraveyardCards: [
          ...(next.turnLog.leftGraveyardCards ?? []),
          { seat: old.owner, types: derive(state, old).types },
        ],
      },
    };
  }
  // CR 400.7: what the old object became, for "return it" of an ability whose source left (`thisCard`).
  const left = next.lki[old.id];
  if (left !== undefined)
    next = {
      ...next,
      lki: {
        ...next.lki,
        [old.id]: {
          ...left,
          successor: newId,
          // CR 712.21c, 730.3c (D-277): an effect that finds the new object of a melded or merged permanent finds all its cards.
          ...(also.length === 0
            ? {}
            : leaving === undefined
              ? { companionSuccessor: also[0]?.id as ObjectId }
              : { componentSuccessors: also.map((part) => part.id) }),
        },
      },
    };
  // CR 701.42a (D-277): the exile object of the other card became the melded permanent, as the first card's did.
  const partnerLeft = partner === undefined ? undefined : next.lki[partner.id];
  if (partner !== undefined && partnerLeft !== undefined)
    next = { ...next, lki: { ...next.lki, [partner.id]: { ...partnerLeft, successor: newId } } };

  // CR 701.20a (Blightsteel Colossus): the controller of the object reveals it as it is put into the library.
  if (shuffleAfter && to === 'library' && movedCard !== null && !entersDown) {
    events.push({
      kind: 'cardsRevealed',
      seat: controllerOf(state, old),
      cards: [movedCard],
      names: [derive(state, old).name],
      from: old.zone,
    });
  }
  events.push({
    kind: 'zoneChanged',
    // CR 708.9 (D-312): the card of a permanent that enters face down is hidden information, so the event does not name it.
    card: entersDown ? null : movedCard,
    from: old.id,
    to: newId,
    fromZone: old.zone,
    toZone: to,
  });
  // CR 701.42a, 712.21 (D-277): the second card moves too; its event is flagged so the permanent is not counted twice.
  if (partner !== undefined && partner.card !== null) {
    events.push({
      kind: 'zoneChanged',
      card: partner.card,
      from: partner.id,
      to: newId,
      fromZone: partner.zone,
      toZone: 'battlefield',
      component: true,
    });
    events.push({
      kind: 'melded',
      permanent: newId,
      cards: [old.card as NonNullable<typeof old.card>, partner.card],
      from: [old.id, partner.id],
    });
  }
  for (const part of also) {
    events.push({
      kind: 'zoneChanged',
      card: part.card,
      from: old.id,
      to: part.id,
      fromZone: old.zone,
      toZone: part.zone,
      component: true,
    });
  }
  events.push(...copyEvents);
  // CR 709.5h: a half unlocked as the permanent enters counts as unlocked, for the abilities that trigger when a door is.
  if (castDoor !== null) {
    events.push({
      kind: 'doorUnlocked',
      seat: controller,
      object: newId,
      door: castDoor,
      cost: [],
    });
  }
  for (const [counter, count] of Object.entries(counters)) {
    // CR 122.6a (D-149): the player who controls the object puts the counters it enters with.
    events.push({
      kind: 'counterAdded',
      object: newId,
      counter,
      count,
      by: controllerOf(state, created),
    });
  }
  // CR 700.4: "dies" means "is put into a graveyard from the battlefield": any permanent, not only a creature (an Aura or an artifact "dies"
  // too). A trigger for "a creature" asks the last-known information of the permanent for its types (D-175).
  if (old.zone === 'battlefield' && to === 'graveyard') {
    events.push({
      kind: 'died',
      object: old.id,
      card: old.card,
      ...(old.damagedByDeathtouch ? { deathtouch: true } : {}),
    });
  }
  // D-133: the tokens the replacement creates, for the controller of the permanent with it, as the creature is exiled.
  if (dieInstead?.alsoCreate !== undefined) {
    const { token, count } = dieInstead.alsoCreate;
    const definition = token.kind === 'preset' ? TOKEN_PRESETS[token.preset] : token.definition;
    const made = createTokens(next, dieInstead.controller, definition, count);
    next = made.state;
    events.push(...made.events);
  }
  // The Darkness Crystal (CR 614.1a, 119.1): "instead exile it and you gain 2 life": the controller of the permanent with the replacement gains the life as the creature is exiled.
  if (dieInstead?.alsoGainLife !== undefined) {
    const gained = gainLife(
      next,
      dieInstead.controller,
      dieInstead.alsoGainLife,
      quietFlow(),
      dieInstead.source,
    );
    if (gained.kind === 'gained') {
      next = gained.state;
      events.push(...gained.events);
    }
  }
  // CR 614.1a, 608.2h, 122.1 (Ravenous Slime): "instead exile it and put a number of +1/+1 counters equal to that creature's power on this creature": the power the exiled creature had as
  // it last existed on the battlefield (`old` is read before it moves); the permanent with the replacement gets them if it is still on the battlefield.
  if (dieInstead?.alsoPowerCounters !== undefined) {
    const power = derive(state, old).power ?? 0;
    const receiver = next.objects[dieInstead.source];
    if (power > 0 && receiver?.zone === 'battlefield') {
      const put = putCountersOn(
        next,
        next,
        receiver.id,
        dieInstead.alsoPowerCounters,
        power,
        dieInstead.controller,
        counterBlockers(next),
        counterBonuses(next),
      );
      next = put.state;
      events.push(...put.events);
    }
  }
  // CR 603.12, 614.1a (Valentin, Dean of the Vein): "exile it instead. When you do, you may pay {2}. If you do, create a token": a reflexive ability of the permanent with the replacement,
  // for its controller, goes on the stack the next time a player would receive priority; its effect is that controller's offer.
  if (dieInstead?.alsoMayPay !== undefined) {
    const paid = dieInstead.alsoMayPay;
    next = {
      ...next,
      pendingTriggers: [
        ...next.pendingTriggers,
        {
          source: dieInstead.source,
          controller: dieInstead.controller,
          abilityIndex: -1,
          ability: {
            kind: 'triggered',
            // The step is only a placeholder: a reflexive ability is put on the stack as it is, never matched against an event (`rules/may-effects.ts`).
            trigger: { kind: 'step', step: 'endStep', whose: 'you' },
            effect: {
              kind: 'mayPay',
              cost: paid.cost,
              effect: { kind: 'createToken', token: paid.token, count: paid.count },
            },
          },
          subject: null,
        },
      ],
    };
  }
  // CR 603.7, 603.7c (Cosmic Intervention): "Return it to the battlefield under its owner's control at the beginning of the next end step": a delayed ability for each card exiled.
  if (turnExile !== null && to === 'exile') {
    next = {
      ...next,
      delayedTriggers: [...next.delayedTriggers, ...returnDelayedFor(next, turnExile, newId)],
    };
  }
  // CR 607.2a (Valgavoth): the permanent remembers the card while it is on the battlefield.
  if (linkingSource !== null && to === 'exile') {
    const owner = next.objects[linkingSource];
    if (owner?.zone === 'battlefield') {
      next = patchObject(next, owner.id, { linkedExile: [...(owner.linkedExile ?? []), newId] });
    }
  }
  // CR 607.2a: the permanent with the replacement remembers the card it exiled ("exiled with ~"), when another ability of it reads that link.
  if (dieInstead?.linkExiled === true && to === 'exile') {
    const owner = next.objects[dieInstead.source];
    if (owner?.zone === 'battlefield') {
      next = patchObject(next, owner.id, { linkedExile: [...(owner.linkedExile ?? []), newId] });
    }
  }
  if ((to === 'graveyard' || to === 'exile') && isCommanderCardId(state, movedCard)) {
    // CR 903.9a: the owner may move it to the command zone the next time state-based actions run.
    next = { ...next, commanderWatch: [...next.commanderWatch, newId] };
  }
  // CR 712.21a, 712.21b, 730.3a, 730.3b (D-279): the owner arranges the cards of a melded or merged permanent that went to a graveyard or a library, and the player who exiled it
  // chooses which was exiled last; asked as state-based actions are next checked, which is when the objects are in their zone.
  const together = [newId, ...also.map((part) => part.id)].filter(
    (id) => id === newId || getObject(next, id).zone === to,
  );
  if (
    also.length > 0 &&
    together.length > 1 &&
    (to === 'graveyard' || to === 'library' || to === 'exile')
  ) {
    next = {
      ...next,
      meldOrders: [
        ...(next.meldOrders ?? []),
        {
          // CR 712.21a: the owner arranges a graveyard or a library; CR 712.21b: the player who exiles the permanent orders the cards in exile.
          seat: to === 'exile' ? (request.by ?? controllerOf(state, old)) : old.owner,
          objects: together,
          zone: to,
        },
      ],
    };
  }
  // CR 903.9a, 712.21, 730.3 (D-277): the other cards of a melded or merged permanent are commander objects of their own in a graveyard or exile, if they are commander cards.
  for (const part of also) {
    if (
      (part.zone === 'graveyard' || part.zone === 'exile') &&
      isCommanderCardId(state, part.card)
    ) {
      next = { ...next, commanderWatch: [...next.commanderWatch, part.id] };
    }
  }
  if (to === 'command' && old.zone !== 'command') {
    if (movedCard !== null)
      events.push({ kind: 'commanderMovedToCommandZone', card: movedCard, from: old.zone });
  }
  // CR 701.24a (Blightsteel Colossus): the library the card was put into is shuffled, with the card in it.
  if (shuffleAfter && to === 'library' && toSeat !== null) {
    // The shuffle is the doing of the object's own replacement ability, so of its controller (CR 614.1a).
    const shuffled = shuffleLibrary(next, toSeat, [], controllerOf(state, old));
    next = shuffled.state;
    events.push(...shuffled.events);
  }
  return {
    kind: 'done',
    state: next,
    // CR 614.1c, 603.2c: a permanent's counters as it enters, whatever their kinds, are put at once.
    events: asOneEvent(events),
    newObject: newId,
    ...(also.length === 0 ? {} : { alsoNewObjects: also.map((part) => part.id) }),
  };
}
