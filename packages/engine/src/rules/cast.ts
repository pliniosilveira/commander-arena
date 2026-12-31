/**
 * Casting a spell (CR 601.2) as a transaction (SPEC 17.1 A3, D-003).
 *
 *   a. the card moves to the stack, with the face       beginCast
 *      chosen for a split, Adventure or modal card
 *      face up (`rules/layouts.ts`)
 *   b. modes, additional and alternative costs, X      flashback and free ("without paying its mana
 *                                                       cost") are chosen with the action; modes are
 *                                                       asked first (answerModes), then kicker as a
 *                                                       `confirmOptional` (answerKicker) and X
 *                                                       (answerX); the additional costs of the face
 *                                                       are paid at h
 *   c. targets                                          answerTargets
 *   d. divide or distribute                             a slot with a `divide` total takes a `share`
 *                                                       for each target in the same answer as the
 *                                                       targets (rules/target-choice.ts, D-145)
 *   e. legality of the proposed spell                   canCast + answerTargets
 *   f. total cost: the mana cost (X generic mana for    spellCost (rules/cast-cost.ts), toPayment
 *      each {X}), the flashback cost or nothing
 *      (free), plus commander tax, kicker and
 *      additional costs, minus reductions (D-095)
 *      Convoke, Improvise and Delve (CR 702.51a,        askPayOptions, answerPayOptions
 *      702.126a, 702.66a): the caster chooses the       (rules/pay-options.ts, D-120)
 *      creatures to tap, artifacts to tap and cards
 *      to exile for the cost, which takes the mana
 *      they pay off it, before any mana is paid
 *   g. mana abilities, h. pay: the mana, then the       answerPayment, then
 *      sacrifice and the discard of the additional      payAdditionalCosts
 *      costs (rules/cast-additional.ts)
 *   i. the spell becomes cast                           finishCast
 *
 * The whole pre-cast state is kept in the CastingContext. Cancelling restores it, which is also how
 * an illegal cast is rewound (CR 733, Handling Illegal Actions).
 */

import type { Ability, Cost, TargetSpec } from '../ast/types';
import type { CardFace } from '../cards/definition';
import { CARD_TYPES, type CardType, COLORS } from '../characteristics';
import { isHistoric } from '../data/historic';
import { isOutlaw } from '../data/outlaw';
import type { ObjectId, SeatId } from '../ids';
import type { ManaColor, ManaRider } from '../mana/types';
import type { ChosenTarget } from '../state/chosen';
import type { NewDecision } from '../state/decisions';
import type { GameEvent } from '../state/events';
import {
  definitionOf,
  getObject,
  getSeat,
  loseLifeBy,
  opponentsOf,
  patchObject,
  patchSeat,
} from '../state/ops';
import type { GameObject, GameState, PendingTrigger } from '../state/types';
import { abilitiesPayAsAnyColor, withAbilityAnyMana } from './ability-any-color';
import {
  afterManaPaid,
  payCosts,
  rememberActivationModes,
  setChosenModes,
  setX,
  toActivationTargets,
  toActivationX,
} from './activate';
import { planForActivation } from './activate-costs';
import { blitzGrantData, energyGrantFor, evokeGrantData, grantedManaOf } from './alt-cost-grant';
import {
  altExileCountOf,
  altExileOf,
  buybackCostOf,
  entwineCostOf,
  escalateCostOf,
  graveyardCountersOf,
  hasAftermath,
  hasModeCosts,
  kickerCostOf,
  kickerXNotZero,
  manaSymbolsOf,
  multikickerCostOf,
  namedAlternativeCostOf,
  squadCostOf,
} from './alt-costs';
import { amountOf } from './amounts';
import { becameTargetEvents } from './becomes-target';
import {
  answerBehold,
  answerBlightAdditional,
  answerConspireChoice,
  answerDiscard,
  answerExile,
  answerReturn,
  answerReturnCommanderCast,
  answerSacrifice,
  answerTap,
  payAdditionalCosts,
} from './cast-additional';
import { castAmountOf } from './cast-amount';
import { answerAnyMana, toAnyMana } from './cast-any-mana';
import {
  alternativeOfStack,
  type CastAlternative,
  type CostRequest,
  canPayRequest,
  canPaySpellCost,
  castAs,
  castManaPlan,
  castOrigin,
  exilableFor,
  isNamedAlternative,
  largestSpellX,
  opponentsWhoCanGain,
  replicateCostFor,
  spellCost,
  spellXCostOf,
  splicedRequest,
} from './cast-cost';
import { answerGift, toGift } from './cast-gift';
import { answerKickerAndOr, askKicker, castHasKickerAndOr } from './cast-kicker-and-or';
import { answerLifeReduction, toLifeReductions } from './cast-life-reduction';
import { answerOffspring as answerOffspringWith, toOffspring } from './cast-offspring';
import { isUnlimitedOnceCast } from './cast-once';
import {
  answerLinkedRemoveCountersPick,
  answerRemoveCountersPermanent,
  answerRemoveCountersReduction,
  toRemoveCounters,
} from './cast-remove-counters';
import { leastAllowedX } from './cast-restrictions';
import { answerSplice, askSplice } from './cast-splice';
import { answerWaterbend, toWaterbend } from './cast-waterbend';
import { commanderCreatureTypes } from './commander-identity';
import { controllerOf } from './control';
import { crimeEvents } from './crime';
import { derive } from './derive';
import { emergeCandidates, emergeOf } from './emerge';
import { loseEnergy } from './energy';
import { escapeGrantData } from './escape-grant';
import {
  faceDownByAlternative,
  faceDownSpellFields,
  isFaceDown,
  nextFaceDownNumber,
} from './face-down';
import { flashbackGrantData } from './flashback-grant';
import { freeCastSlotToUse } from './free-cast';
import { graveyardPlayPermission, markGraveyardPlay, riderOf, slotOf } from './graveyard-play';
import { graveyardPermissionAnyColor, graveyardSpellPermissionUse } from './graveyard-spell-grants';
import { harmonizeWays } from './harmonize';
import {
  canCast,
  canCastDuringResolution,
  castAtInstantSpeedRider,
  castPermissionExiles,
  castTiming,
  castZone,
  faceOf,
  hasKickedTargets,
  instantSpeedManaOf,
  instantSpeedTapOf,
  libraryCastPermission,
  libraryXAllowed,
  mayCastFromGraveyard,
  mayCastPlotted,
  mayPlayFromExile,
  onceCastUse,
  playPermissionBottoms,
  targetSpecsOf,
  targetsPossible,
} from './legality';
import { libraryOnceTriggers } from './library-once';
import { gainLife } from './life-gain';
import {
  linkedExileCounterCost,
  linkedExileTurnUse,
  markLinkedExileTurnUse,
} from './linked-exile-play';
import { applyPaymentPlan, payableSources } from './mana-engine';
import { manaValueOfCost } from './mana-value';
import { unmaskBeforeTap } from './masked';
import { mayCastHandFree } from './may-effects';
import {
  legalModeSets,
  type ModalText,
  modalOfAbility,
  modalOfSpellText,
  modesDecision,
  printedOrder,
  specModes,
} from './modes';
import { applyNextSpellEffects, nextSpellFree } from './next-spell';
import { useUpNextSpellLife } from './next-spell-life';
import { offeringCandidates, offeringOf, offeringRequired } from './offering';
import { payByTapping } from './pay-manual';
import {
  colorsOfChoice,
  PAY_MECHANISMS,
  type PayMechanism,
  type PayOptionsBase,
  payMechanismsOf,
  payOptionSources,
  payOptionsAnswerOk,
  payOptionsDecision,
  remainders,
  usePayOptions,
  waterbendAmountOf,
} from './pay-options';
import {
  playPermissionAnyColor,
  playPermissionAnyType,
  playPermissionExiles,
} from './play-permission-color';
import { playPermissionLess } from './play-permission-cost';
import { endOneOfPermissions } from './play-permission-one';
import { becomeUnprepared } from './prepare';
import { grantPriority } from './priority';
import { fail, ok, type Result } from './result';
import { returnFilterOfAlternative } from './return-cost';
import { sacrificeCandidates, tapCandidates } from './sacrifice';
import { matchesFilter, type SelectContext } from './select';
import { setPending } from './set-pending';
import { sourceInfo } from './source-info';
import { spellSpendTarget } from './spend-target';
import { striveTargetCap } from './strive';
import { targetAnswerError } from './target-answer';
import {
  maxKicksForTargets,
  maxTargetCountX,
  slotCanBeFilled,
  targetChoiceSpecs,
} from './target-choice';
import { costReadsTargets, payableXs } from './target-discount';
import { affordableChoices } from './target-payable';
import { collectTriggers } from './triggers';
import { abilityXCost, hasX, largestPayableX, xSymbolCount } from './x-value';
import { moveObject } from './zones';

export function beginCast(
  state: GameState,
  seat: SeatId,
  objectId: ObjectId,
  alternative?: CastAlternative,
  face = 0,
  /**
   * The spell is cast as the effect of a resolving ability allows (CR 608.2g, Cascade, D-120): from exile,
   * without paying its mana cost, with no timing restriction, and no player receives priority afterwards.
   */
  resolving = false,
  /** The spell is cast as the effect of its suspend ability (CR 702.62a, D-128): a creature spell gains haste. */
  suspended = false,
  /**
   * What the effect that lets the card be cast says about that one spell (D-350): `anyManaType` ("mana of any type can be spent to cast that spell", CR 609.4b) and
   * `exileInstead` ("If that spell would be put into a graveyard, exile it instead", CR 614.1a). With `resolving` and no alternative cost the spell is cast
   * paying its mana cost, from the graveyard it is in (`castCard`).
   */
  riders: {
    readonly anyManaType?: boolean;
    readonly exileInstead?: boolean;
    /** CR 118.9 (Blue Mage's Cane): with the `free` alternative, the mana paid rather than the mana cost. */
    readonly payInstead?: readonly Cost[];
    /** Strago and Relm (CR 608.2g, 613.1f): "If you cast a creature spell this way, it gains ...", kept for the permanent the spell becomes. */
    readonly creatureGains?: readonly Ability[];
    /** Silent-Blade Oni, Extract Brain (CR 608.2g, 402.3): the card is cast from a hand that is not the caster's (`castFree.fromHand`). */
    readonly fromHand?: boolean;
    /** Illusionary Mask (CR 708.4): the card is turned face down before it is put onto the stack, and is cast as the 2/2 creature spell. */
    readonly faceDownAs?: 'mask';
  } = {},
  /** The permanent type a card cast from the graveyard by `playFromGraveyardEachType` counts as (a card with several types: the player chooses one). */
  permanentType?: CardType,
  /** CR 702.102a (Fuse): both halves of the split card are cast as one spell. */
  fused = false,
): Result {
  const obj = getObject(state, objectId);
  // CR 722.3c (D-214): the copy of a prepare spell is cast as its own face.
  if (obj.prepareOf !== undefined) face = obj.face;
  if (
    resolving
      ? !canCastDuringResolution(
          state,
          seat,
          riders.faceDownAs === undefined
            ? obj
            : { ...obj, ...faceDownSpellFields(riders.faceDownAs, 1) },
          alternative === 'madness' || alternative === 'miracle'
            ? alternative
            : alternative === undefined
              ? 'normal' // D-350: cast as an effect allows, paying its mana cost
              : alternative === 'free' && obj.zone === 'graveyard'
                ? 'freeGraveyard' // CR 118.9: "cast target ... card from a graveyard without paying its mana cost"
                : 'free',
          riders.anyManaType === true,
          riders.payInstead,
          riders.fromHand === true,
          // CR 709.3: the half of a split card cast for a miracle a permanent gave it.
          alternative === 'miracle' ? face : 0,
        )
      : !canCast(state, seat, obj, alternative, face, fused)
  ) {
    return fail(
      alternative === 'flashback'
        ? 'That card cannot be cast with flashback now'
        : alternative === 'free'
          ? 'That card cannot be cast without paying its mana cost now'
          : alternative === undefined
            ? 'That spell cannot be cast now'
            : `That card cannot be cast for its ${alternative} cost now`,
    );
  }
  // D-145: a card cast as an effect allows is cast from where it is: exile (Cascade, Suspend, Madness, Hideaway) or the hand.
  const zone = resolving
    ? obj.zone === 'hand'
      ? 'hand'
      : obj.zone === 'library'
        ? 'library' // CR 608.2g: "look at the top seven cards ... you may cast a spell from among them"
        : obj.zone === 'command'
          ? 'command' // CR 903.8 (Geode Golem): "cast your commander from the command zone", with its commander tax
          : obj.zone === 'graveyard'
            ? 'graveyard' // D-350: "cast target instant or sorcery card from a graveyard"
            : 'exile'
    : castZone(state, seat, obj, alternative, face);
  if (zone === null) return fail('That card is not in a zone it can be cast from');

  // Share the Spoils (CR 607.2a, 601.2a): "cast a spell from among cards exiled with ~" at a player's turn, a permission each player uses once a turn.
  const linkedUse =
    zone === 'exile' && !resolving && alternative === undefined
      ? linkedExileTurnUse(state, seat, obj)
      : null;
  // CR 601.2a: move the card to the stack, with the chosen face up (CR 709.3, 712.11b, 715.3);
  // the caster becomes its controller.
  const graveyardUse =
    zone === 'graveyard' &&
    !resolving &&
    alternative !== 'retrace' &&
    alternative !== 'jumpStart' &&
    !mayCastFromGraveyard(state, seat, obj)
      ? graveyardPlayPermission(
          state,
          seat,
          obj,
          false,
          permanentType,
          // CR 118.9 (Eye of Duskmantle): cast for life, which only the permission that says so gives.
          alternative === 'lifeForMana',
        )
      : null;
  const graveyardSlot =
    graveyardUse === null
      ? undefined
      : slotOf(state, seat, obj, graveyardUse, false, permanentType);
  // CR 601.2, 118.9 (`mayCastEachType`): a card in exile cast for free by the permission of an effect uses up the permission of one of its types.
  const freeUse =
    !resolving && alternative === 'free' && obj.zone === 'exile' && obj.onAdventure !== true
      ? freeCastSlotToUse(state, seat, obj, face)
      : null;
  const once = resolving ? null : onceCastUse(state, seat, obj, face, alternative);
  // CR 601.2h, 118.8 (Tegwyll's Scouring): what the spell's own flash permission has the caster tap, when the permission is what lets it be cast now.
  const instantTap = resolving ? null : instantSpeedTapOf(state, seat, obj);
  // CR 601.2f (Rout): the mana the same permission has the caster pay in addition.
  const instantMana = resolving ? null : instantSpeedManaOf(state, seat, obj);
  const moved = moveObject(state, {
    object: objectId,
    to: 'stack',
    face,
    ...(fused ? { fused: true as const } : {}),
  });
  if (moved.kind !== 'done' || moved.newObject === null) return fail('The card could not move');
  const stackId = moved.newObject;
  // CR 722.3c, 601.2i (D-214): the prepared permanent loses the designation as the spell is cast (a cancelled cast restores the state before it).
  const unprepared =
    obj.prepareOf === undefined ? moved.state : becomeUnprepared(moved.state, obj.prepareOf);
  let next = patchObject(unprepared, stackId, {
    controller: seat,
    // CR 702.37c, 708.4: a card cast with its morph ability is turned face down before it is put onto the stack: the spell has the face-down characteristics, and the
    // permanent it becomes is a face-down permanent (`finish` in rules/stack.ts).
    ...((riders.faceDownAs ?? faceDownByAlternative(alternative)) !== null
      ? faceDownSpellFields(
          riders.faceDownAs ?? faceDownByAlternative(alternative) ?? 'morph',
          nextFaceDownNumber(unprepared),
        )
      : {}),
    stack: {
      kind: 'spell',
      source: null,
      abilityIndex: null,
      ability: null,
      chosenTargets: [],
      x: null,
      chosenModes: [],
      castFromCommandZone: zone === 'command',
      castFrom: zone,
      kicked: false,
      flashback: alternative === 'flashback',
      // CR 307.1, 603.7 (Necromancy): "If you cast it any time a sorcery couldn't have been cast, the controller of the permanent it becomes sacrifices it at the beginning of the
      // next cleanup step": the spell carries the fact to the permanent (`finish` in rules/stack.ts).
      ...(castAtInstantSpeedRider(
        state,
        seat,
        obj.card === null ? null : (definitionOf(state, obj.card).faces[face] ?? null),
      )
        ? { sacrificeAtCleanup: true as const }
        : {}),
      // CR 601.2h, 118.8 (Tegwyll's Scouring): cast at instant speed by the permission that has the caster tap permanents as a cost.
      ...(instantTap === null ? {} : { instantSpeedTap: instantTap }),
      ...(instantMana === null ? {} : { instantSpeedMana: instantMana }),
      // CR 702.127a (Aftermath): the half was cast from a graveyard.
      ...(zone === 'graveyard' &&
      obj.card !== null &&
      hasAftermath(definitionOf(state, obj.card).faces[face] ?? null)
        ? { aftermath: true as const }
        : {}),
      // D-667 (CR 702.81a): cast from the graveyard by its retrace ability.
      ...(alternative === 'retrace' ? { retrace: true as const } : {}),
      // CR 702.133a: cast from the graveyard by its jump-start ability.
      ...(alternative === 'jumpStart' ? { jumpStart: true as const } : {}),
      ...(alternative === 'free' ? { free: true as const } : {}),
      ...(alternative === 'free' && riders.payInstead !== undefined
        ? { payInstead: riders.payInstead }
        : {}),
      // CR 118.9: the life paid rather than the mana cost (`nextSpellPayLife`).
      ...(alternative === 'lifeForMana' ? { lifeForMana: true as const } : {}),
      // CR 701.65a: {2} rather than the mana cost.
      ...(alternative === 'airbend' ? { airbend: true as const } : {}),
      // CR 118.9, 601.2b (`castOnceEachTurn`): the permanent whose once-a-turn permission gives the alternative cost.
      ...(once === null ? {} : { castOnce: once }),
      // CR 118.9 (Fist of Suns): the mana paid rather than the mana cost (`grantManaAlternative`), kept on the spell.
      ...(alternative === 'manaGrant'
        ? {
            manaGrant: grantedManaOf(state, seat, castAs(obj, seat, face, alternative), zone) ?? [],
          }
        : {}),
      // CR 118.9, 107.14: the energy paid rather than the mana cost (`grantEnergyAlternative`).
      ...(alternative === 'energyGrant'
        ? (() => {
            const granted = energyGrantFor(state, seat, castAs(obj, seat, face, alternative), zone);
            return {
              energyGrant: granted?.count ?? 0,
              ...(granted?.once === undefined ? {} : { energyGrantOnce: granted.once }),
            };
          })()
        : {}),
      ...(isNamedAlternative(alternative) ? { alt: alternative } : {}),
      // CR 702.138a: the escape cost an effect gave the card (`gainEscape`), kept for the spell on the stack, which is a new object the effect did not name.
      ...(alternative === 'escape' ? escapeGrantData(state, obj, face) : {}),
      // CR 702.34a: the flashback cost an effect named, kept for the spell on the stack, which is a new object the effect did not name.
      ...(alternative === 'flashback' ? flashbackGrantData(state, obj) : {}),
      // CR 702.94a: the miracle cost a permanent gave the card (`grantKeywordFromManaCost`), noted on the card as it was revealed, kept for the spell on the stack.
      ...(alternative === 'miracle' &&
      obj.miracleGrant !== undefined &&
      obj.card !== null &&
      namedAlternativeCostOf(definitionOf(state, obj.card).faces[face] ?? null, 'miracle') === null
        ? { miracleGrant: obj.miracleGrant }
        : {}),
      // CR 702.143d: the foretell cost an effect gave the card as it became foretold, kept for the spell on the stack, which is a new object (CR 400.7).
      ...(alternative === 'foretell' && obj.foretellGrant !== undefined
        ? { foretellGrant: obj.foretellGrant }
        : {}),
      // CR 702.35a, 613.1f: the madness a permanent gave the card (its cost is the card's mana cost), kept for the spell on the stack, which is a new object (CR 400.7).
      ...(alternative === 'madness' &&
      obj.card !== null &&
      namedAlternativeCostOf(definitionOf(state, obj.card).faces[face] ?? null, 'madness') === null
        ? { madnessGrant: true as const }
        : {}),
      // CR 702.74a, 118.9: the evoke cost a static ability gave the spell as it was cast (`grantAlternativeCostToSpells`), kept so the permanent still has it when the source has left.
      ...(alternative === 'evoke'
        ? evokeGrantData(state, seat, castAs(obj, seat, face), zone)
        : {}),
      // CR 702.152a, 118.9: the blitz cost a static ability gave the spell as it was cast, kept so the permanent still has the blitzed permanent's abilities when the source has left.
      ...(alternative === 'blitz'
        ? blitzGrantData(state, seat, castAs(obj, seat, face), zone)
        : {}),
      ...((resolving && alternative !== 'madness' && alternative !== 'miracle') ||
      freeUse !== null ||
      // Lorehold group 2 (CR 118.9): a card in exile cast for no mana cost because an effect said "you may cast that card this turn without paying its mana cost".
      (!resolving &&
        alternative === 'free' &&
        zone === 'exile' &&
        // CR 702.170d: a plotted card is cast from exile without paying its mana cost, by the plotted status rather than by an alternative cost of the face.
        (mayPlayFromExile(state, seat, obj, false, true) || mayCastPlotted(state, seat, obj))) ||
      // CR 118.9, 611.2a (`mayCastHandFree`, Yusri): "You may cast spells from your hand this turn without paying their mana costs".
      (!resolving && alternative === 'free' && zone === 'hand' && mayCastHandFree(state, seat)) ||
      // CR 118.9 (World War Hulk): "the next red or green creature spell you cast this turn can be cast without paying its mana cost".
      (!resolving &&
        alternative === 'free' &&
        (zone === 'hand' || zone === 'command') &&
        nextSpellFree(state, seat, castAs(obj, seat, face, 'free')))
        ? { byEffect: true as const }
        : {}),
      ...(suspended ? { suspended: true as const } : {}),
      // D-350: what the effect that let the card be cast says about this spell.
      ...(riders.anyManaType === true ||
      // Hostage Taker (CR 609.4b): "mana of any type can be spent to cast that spell" of the permission the card is cast with from exile.
      (zone === 'exile' && !resolving && playPermissionAnyType(state, seat, obj.id))
        ? { anyManaType: true as const }
        : {}),
      // Strago and Relm (CR 608.2g, 613.1f): "If you cast a creature spell this way, it gains haste and ...": the spell carries it to the permanent it becomes.
      ...(riders.creatureGains === undefined ? {} : { creatureGains: riders.creatureGains }),
      // D-359: "You may cast target instant or sorcery card from your graveyard this turn. If that spell would be put into your graveyard, exile it instead."
      ...(riders.exileInstead === true ||
      (zone === 'graveyard' && !resolving && castPermissionExiles(state, seat, obj)) ||
      // Kess, Dissident Mage (CR 614.1a): "If a spell cast this way would be put into your graveyard, exile it instead", of the permission of a permanent the card is cast with.
      graveyardUse?.exileInstead === true ||
      // Dire Fleet Daredevil (CR 614.1a): "If that spell would be put into a graveyard, exile it instead" of the permission the card is cast with from exile.
      (zone === 'exile' && !resolving && playPermissionExiles(state, seat, obj.id))
        ? { exileInstead: true as const }
        : {}),
      // Urianger Augurelt (CR 601.2f): "Spells you cast this way cost {2} less to cast" of the permission the card is cast with.
      ...(zone === 'exile' && !resolving && playPermissionLess(state, seat, obj.id) > 0
        ? { lessGeneric: playPermissionLess(state, seat, obj.id) }
        : {}),
      // Issue 144 (CR 609.4b): "you may spend mana as though it were mana of any color to cast that spell" of the permission the card is cast with.
      ...((zone === 'exile' && !resolving && playPermissionAnyColor(state, seat, obj.id)) ||
      // Whispersteel Dagger (CR 609.4b): "you may spend mana as though it were mana of any color to cast that spell" of the permission the card is cast from the graveyard with.
      (zone === 'graveyard' &&
        !resolving &&
        alternative === undefined &&
        graveyardPermissionAnyColor(state, seat, obj.id))
        ? { anyManaColor: true as const }
        : {}),
      // Share the Spoils (CR 607.2a): the permanent whose linked-exile permission the spell is cast with, for "when they do" (`playsCard` with `fromLinkedExile`).
      ...(linkedUse === null ? {} : { viaLinkedExile: linkedUse.object.id }),
      // Dawnhand Dissident (CR 601.2b, 118.8): "by removing three counters from among creatures you control in addition to paying their other costs" of the permission the card is cast with.
      ...(() => {
        const counters =
          resolving || alternative !== undefined
            ? null
            : zone === 'exile'
              ? linkedExileCounterCost(state, seat, obj)
              : // Quilled Greatwurm (CR 601.2b, 118.8): the counters the card's own graveyard ability asks for.
                zone === 'graveyard' && obj.card !== null
                ? graveyardCountersOf(definitionOf(state, obj.card).faces[face] ?? null)
                : null;
        return counters === null ? {} : { linkedExileRemoveCounters: counters };
      })(),
      // Lorehold group 2 (CR 614.1a): "If that spell would be put into a graveyard, put it on the bottom of its owner's library instead" of the permission the card is cast with.
      ...(zone === 'exile' &&
      !resolving &&
      playPermissionBottoms(state, seat, obj, alternative === 'free')
        ? { bottomInstead: true as const }
        : {}),
      // D-151: "If you cast a creature spell this way, it gains haste until end of turn".
      ...(zone === 'library' && libraryCastPermission(state, seat, obj)?.gainsHaste === true
        ? { hasteUntilEnd: true as const }
        : {}),
      // CR 601.3 (Galea, Kindler of Hope): the permanent whose permission the spell is cast from the top of the library with, for "When you cast an Equipment spell this way".
      ...(zone === 'library' ? libraryViaField(state, seat, obj) : {}),
      ...(() => {
        const use =
          zone === 'library' && !resolving && alternative === undefined
            ? libraryCastPermission(state, seat, obj)?.once
            : undefined;
        return use === undefined ? {} : { libraryOnce: use };
      })(),
      // D-232: "Once during each of your turns, you may cast an artifact spell from your graveyard. If you cast a spell this way, that artifact enters tapped":
      // the card's own permission to be cast from the graveyard is used first; otherwise the permanent's, which is used up for this turn.
      ...(graveyardUse === null
        ? {}
        : { graveyardPlay: riderOf(graveyardUse, false, graveyardSlot) }),
    },
  });
  if (graveyardUse !== null) {
    next = markGraveyardPlay(next, graveyardUse.object.id, graveyardSlot);
  }
  // Share the Spoils (CR 601.2a): casting a spell uses the permission of the player whose turn it is for this turn.
  if (linkedUse !== null) next = markLinkedExileTurnUse(next, linkedUse.object.id);
  if (freeUse !== null) {
    next = {
      ...next,
      continuousEffects: next.continuousEffects.filter((e) => e.id !== freeUse.id),
    };
  }
  // Nashi (CR 601.2): "you may play one of those cards": casting one of them from exile ends the permissions for the others (a cancelled cast restores the state before it, CR 733).
  if (zone === 'exile' && !resolving) next = endOneOfPermissions(next, seat, objectId);
  // CR 601.2 (Whispersteel Dagger): "you may cast a creature spell from that player's graveyard this turn" is one spell: casting it uses up the permission it was cast with.
  if (zone === 'graveyard' && !resolving && alternative === undefined) {
    const used = graveyardSpellPermissionUse(state, seat, obj);
    if (used?.change.kind === 'castPermission' && used.change.once === true) {
      next = {
        ...next,
        continuousEffects: next.continuousEffects.filter((e) => e.id !== used.id),
      };
    }
  }
  // CR 601.2 (`mayCastOneMilled`): "you may cast a spell from among those cards" is one spell for all the cards, so casting one of them from the graveyard uses up the permissions
  // the effect made for the others.
  if (zone === 'graveyard' && !resolving && alternative === undefined) {
    const keys = new Set(
      next.continuousEffects.flatMap((e) =>
        e.change.kind === 'castPermission' &&
        e.change.seat === seat &&
        e.change.oneOf !== undefined &&
        e.objects.includes(objectId)
          ? [e.change.oneOf]
          : [],
      ),
    );
    if (keys.size > 0) {
      next = {
        ...next,
        continuousEffects: next.continuousEffects.filter(
          (e) =>
            !(
              e.change.kind === 'castPermission' &&
              e.change.oneOf !== undefined &&
              keys.has(e.change.oneOf)
            ),
        ),
      };
    }
  }
  // D-408 (CR 601.3b, 601.3d): a spell cast now only because of its own conditional flash ("if it targets a commander") needs a target that meets it.
  // Read before the spell moves: the timing is that of the state it is cast in.
  const flashIf = resolving ? null : castTiming(state, seat, castAs(obj, seat, face)).onlyIf;
  // The cost, the kicker and the legality look at the face being cast only (CR 709.3a, 712.11c).
  const { tax, taxLife } = spellCost(state, {
    seat,
    spell: castAs(obj, seat, face, alternative),
    zone,
    alternative,
    excluded: obj.id,
    kicked: false,
    ...(riders.payInstead === undefined ? {} : { payInstead: riders.payInstead }),
  });
  next = {
    ...next,
    casting: {
      seat,
      object: stackId,
      from: objectId,
      fromZone: zone,
      stage: 'modes',
      totalCost: [],
      commanderTax: tax,
      ...(taxLife === 0 ? {} : { commanderTaxLife: taxLife }),
      activation: null,
      snapshot: state,
      ...(resolving ? { duringResolution: true as const } : {}),
      ...(flashIf === null ? {} : { flashIf }),
    },
  };
  return toModes(next, [...moved.events]);
}

/**
 * CR 601.2b, 700.2a (D-114): a modal spell announces its modes first, before the kicker, X and the
 * targets. The legal sets are those whose modes all have legal targets; with exactly one the engine
 * chooses it, and `canCast` never offers a spell with none.
 */
function toModes(state: GameState, events: GameEvent[]): Result {
  const casting = state.casting;
  if (!casting) return fail('No cast in progress');
  const spell = getObject(state, casting.object);
  const modal = modalOfSpellText(faceOf(state, spell)?.spell);
  if (modal === null) return toKicker(state, events);
  // CR 601.2b, 702.33a, 700.2a: "Choose one. If this spell was kicked, choose any number instead.": how many modes may be chosen depends on whether the kicker is paid, so the intention to
  // pay it is announced first (the order the modes and the optional costs are announced in is not fixed by the rule when one depends on the other), and the modes are chosen with it known.
  if (
    casting.kickerFirst === undefined &&
    modal.choose.maxIf?.condition.kind === 'kicked' &&
    (kickerCostOf(faceOf(state, spell)) !== null ||
      multikickerCostOf(faceOf(state, spell)) !== null)
  ) {
    return toKicker({ ...state, casting: { ...casting, kickerFirst: 'pending' } }, events);
  }
  const ctx = { controller: casting.seat, source: casting.object };
  const sets = affordableModeSets(
    state,
    casting,
    withEntwinedSet(state, faceOf(state, spell), modal, ctx, legalModeSets(state, modal, ctx)),
    modal,
  );
  const only = sets[0];
  if (only === undefined) return fail('That spell has no legal choice of modes');
  if (sets.length === 1) {
    events.push({
      kind: 'modesChosen',
      seat: casting.seat,
      source: casting.object,
      modes: only,
      automatic: true,
    });
    return toKicker(withModeX(setChosenModes(state, casting.object, only), modal, only), events);
  }
  return ok(
    setPending(
      { ...state, casting: { ...casting, stage: 'modes' } },
      modesDecision(state, casting.seat, casting.object, casting.object, 'spell', modal, sets, ctx),
    ),
    events,
  );
}

/**
 * CR 702.42a (Entwine): "You may choose all modes of this spell instead of just one." The set of every mode is offered next to the sets the spell's own choice allows, when each mode
 * is possible (the sets the choice allows already hold it when it is among them). Its cost is added by the total cost (`rules/cast-cost.ts`) and tested by `affordableModeSets`.
 */
function withEntwinedSet(
  state: GameState,
  face: CardFace | null,
  modal: ModalText,
  ctx: SelectContext,
  sets: readonly (readonly number[])[],
): readonly (readonly number[])[] {
  if (entwineCostOf(face) === null) return sets;
  const count = modal.modes.length;
  if (count < 2 || sets.some((s) => s.length === count)) return sets;
  const { maxIf: _maxIf, ...choose } = modal.choose;
  const every = legalModeSets(
    state,
    { ...modal, choose: { ...choose, min: count, max: count } },
    ctx,
  );
  return [...sets, ...every.filter((e) => e.length === count)];
}

/**
 * CR 702.120a (D-145), 700.2h (D-433): with an escalate cost, or modes that have a cost of their own, a set of modes is legal only if the caster could pay the total with them (one
 * additional cost for each mode beyond the first); costs are read from the state before the cast began, as the kicker's are. Spells
 * with none of these keep every set, unless what they target changes their cost.
 */
function affordableModeSets(
  state: GameState,
  casting: NonNullable<GameState['casting']>,
  sets: readonly (readonly number[])[],
  modal: ModalText,
): readonly (readonly number[])[] {
  const before = casting.snapshot;
  const face = faceOf(before, getObject(state, casting.object));
  // CR 700.2h (D-433): the costs of the modes are additional costs too, so a set whose modes cost more than the caster has is not offered.
  const spell = castAs(
    getObject(before, casting.from),
    casting.seat,
    getObject(state, casting.object).face,
  );
  // CR 107.3, 601.2b (Doomsday Confluence): "choose X": the modes picked are X, which the cost must be paid with; without an X to pay (CR 107.3b) none is chosen.
  if (modal.choose.countIsX === true) {
    const x = spellXCostOf(
      state,
      getObject(state, casting.object),
      alternativeOfStack(getObject(state, casting.object).stack),
    );
    return sets.filter(
      (set) =>
        set.length === 0 ||
        (hasX(x) &&
          canPayRequest(before, casting.seat, spell, {
            seat: casting.seat,
            spell,
            ...castOrigin(casting),
            alternative: alternativeOfStack(getObject(state, casting.object).stack),
            excluded: casting.from,
            kicked: false,
            modes: set.length,
            modeSet: set,
            x: set.length,
          })),
    );
  }
  // CR 601.2f, 601.2h: nor is one whose targets do not give the discount the caster needs, or that has only targets taxed beyond what they can pay.
  if (
    escalateCostOf(face) === null &&
    entwineCostOf(face) === null &&
    !hasModeCosts(face) &&
    casting.flashIf === undefined &&
    !costReadsTargets(before, casting.seat, spell, face)
  ) {
    return sets;
  }
  return sets.filter((set) =>
    canPayRequest(before, casting.seat, spell, {
      seat: casting.seat,
      spell,
      ...castOrigin(casting),
      alternative: alternativeOfStack(getObject(state, casting.object).stack),
      excluded: casting.from,
      kicked: false,
      modes: set.length,
      modeSet: set,
    }),
  );
}

/** CR 601.2b (Doomsday Confluence): with `countIsX` the number of modes chosen is the X of the spell. */
function withModeX(state: GameState, modal: ModalText | null, modes: readonly number[]): GameState {
  const id = state.casting?.object;
  if (modal?.choose.countIsX !== true || id === undefined) return state;
  const stack = getObject(state, id).stack;
  return stack === null || stack === undefined
    ? state
    : patchObject(state, id, { stack: { ...stack, x: modes.length } });
}

/**
 * The answer to the modes question of a spell or an activated ability (CR 601.2b, 602.2b, 700.2a): the
 * modes are kept on the object on the stack in printed order, then the cast goes on to the kicker, X and
 * the targets, the activation to X and the targets. The caller checked the set against the decision.
 */
export function answerModes(state: GameState, modes: readonly number[]): Result {
  const casting = state.casting;
  if (casting?.stage !== 'modes') return fail('No modes are being chosen');
  const chosen = printedOrder(modes);
  const spellModal =
    casting.activation === null
      ? modalOfSpellText(faceOf(state, getObject(state, casting.object))?.spell)
      : null;
  const chosenState = withModeX(
    setChosenModes({ ...state, pending: null }, casting.object, chosen),
    spellModal,
    chosen,
  );
  const modal = casting.activation === null ? null : modalOfAbility(casting.activation.ability);
  // CR 700.2d: an activated ability that says "that hasn't been chosen" remembers its modes for its source.
  const next =
    casting.activation === null || modal === null
      ? chosenState
      : rememberActivationModes(chosenState, casting.activation.source, modal, chosen);
  const events: GameEvent[] = [
    {
      kind: 'modesChosen',
      seat: casting.seat,
      source: casting.object,
      modes: chosen,
      automatic: false,
    },
  ];
  return casting.activation === null ? toKicker(next, events) : toActivationX(next, events);
}

/**
 * CR 601.2b: kicker is announced after the modes and before X and the targets. It is asked only when the
 * kicked total can be paid, so a player is never offered what the engine would then refuse. Costs are read
 * from the state before the cast began (`casting.snapshot`), with the card as it was.
 */
function toKicker(state: GameState, events: GameEvent[]): Result {
  // CR 601.2b, 702.47a: the cards the caster splices onto an Arcane spell are announced right after the modes, before the optional costs.
  return askSplice(state, events, atKicker);
}

/**
 * The answer to "which cards do you splice onto this spell?" (CR 601.2b, 702.47a): the cards chosen are revealed and kept on the spell (`rules/cast-splice.ts`), then the cast goes on to
 * the kicker. The caller checked the cards against the decision.
 */
export function answerCastSplice(state: GameState, chosen: readonly ObjectId[]): Result {
  return answerSplice(state, chosen, atKicker);
}

function atKicker(state: GameState, events: GameEvent[]): Result {
  const casting = state.casting;
  if (!casting) return fail('No cast in progress');
  // The kicker was announced before the modes (see `toModes`): the modes are chosen, the rest of the cast goes on.
  if (casting.kickerFirst === 'answered') return toReplicate(state, events);
  const { seat } = casting;
  const before = casting.snapshot;
  const obj = getObject(before, casting.from);
  const stackObject = getObject(state, casting.object);
  const stack = stackObject.stack;
  if (!stack) return fail('The spell is not on the stack');
  const alternative = alternativeOfStack(stack);
  const spell = castAs(obj, seat, stackObject.face);
  const request = {
    seat,
    spell,
    ...castOrigin(casting),
    alternative,
    excluded: obj.id,
    modes: stack.chosenModes.length,
    modeSet: stack.chosenModes,
    ...splicedRequest(stack),
  } as const;
  // CR 702.33b: "Kicker [A] and/or [B]" asks about each of its two costs (`rules/cast-kicker-and-or.ts`).
  if (castHasKickerAndOr(state)) return askKicker(state, events, 0, afterKicker);
  const kickerCost = kickerCostOf(faceOf(before, spell));
  // CR 702.33a, 107.3a ("Kicker {X}. X can't be 0."): the kicker is offered only when it can be paid with X at 1, the least a kicked spell announces.
  const kickedX = kickerXNotZero(faceOf(before, spell)) ? ({ x: 1 } as const) : {};
  let asksKicker =
    kickerCost !== null &&
    canPayRequest(before, seat, spell, { ...request, kicked: true, ...kickedX });
  // CR 702.33g, 601.2c (D-181): a spell with targets that depend on the kicker is cast the way it has what it needs: the kicked way needs its
  // targets and its total cost, the unkicked way its own targets. With both possible the caster is asked; with one the cast goes that way.
  if (kickerCost !== null && hasKickedTargets(faceOf(before, spell))) {
    const overloaded = alternative === 'overload';
    const kickedOk =
      asksKicker &&
      targetsPossible(
        before,
        seat,
        spell,
        overloaded,
        true,
        alternative === 'bestow',
        alternative === 'mutate',
        alternative === 'awaken',
      );
    const unkickedOk =
      targetsPossible(
        before,
        seat,
        spell,
        overloaded,
        false,
        alternative === 'bestow',
        alternative === 'mutate',
        alternative === 'awaken',
      ) && canPayRequest(before, seat, spell, { ...request, kicked: false });
    if (kickedOk && !unkickedOk) {
      return afterKicker(
        patchObject(state, casting.object, { stack: { ...stack, kicked: true } }),
        events,
      );
    }
    asksKicker = kickedOk && unkickedOk;
  }
  // CR 702.33c, 601.2b (D-110): Multikicker asks how many times, up to the most the whole cost could be paid.
  const multiCost = multikickerCostOf(faceOf(before, spell));
  // CR 601.2b, 601.2c, 115.3 (Comet Storm): "another target for each time this spell was kicked": no more kicks than the legal targets can take, one more for each.
  const kickTargetCap = maxKicksForTargets(state, targetSpecsOf(state, stackObject), {
    controller: seat,
    source: casting.object,
  });
  const maxKicks =
    multiCost === null
      ? 0
      : Math.min(
          kickTargetCap,
          largestPayableX((n) =>
            canPayRequest(before, seat, spell, { ...request, kicked: n > 0, kicks: n }),
          ),
        );
  const asksKicks = multiCost !== null && maxKicks >= 1;
  const next: GameState = {
    ...state,
    casting: { ...casting, stage: asksKicker || asksKicks ? 'kicker' : 'targets' },
  };
  if (asksKicker && kickerCost !== null) {
    const info = sourceInfo(next, casting.object);
    return ok(
      setPending(next, {
        kind: 'confirmOptional',
        seat,
        source: casting.object,
        sourceName: info?.name ?? '',
        sourceOracleText: info?.oracleText ?? '',
        cost: kickerCost,
        purpose: 'kicker',
      }),
      events,
    );
  }
  if (asksKicks && multiCost !== null) {
    const info = sourceInfo(next, casting.object);
    return ok(
      setPending(next, {
        kind: 'chooseX',
        seat,
        source: casting.object,
        sourceName: info?.name ?? '',
        sourceOracleText: info?.oracleText ?? '',
        purpose: 'multikicker',
        min: 0,
        max: maxKicks,
        perX: { mana: 0, life: 0 },
        cost: multiCost,
      }),
      events,
    );
  }
  return afterKicker(next, events);
}

/**
 * The cast goes on after the kicker is settled: to the modes when the kicker was announced before them (`toModes`), otherwise to Replicate.
 */
function afterKicker(state: GameState, events: GameEvent[]): Result {
  const casting = state.casting;
  if (casting?.kickerFirst === 'pending') {
    return toModes({ ...state, casting: { ...casting, kickerFirst: 'answered' } }, events);
  }
  return toReplicate(state, events);
}

/**
 * CR 702.56a, 601.2b (D-129): a spell with Replicate asks how many times its replicate cost is paid, after the kicker
 * and before X and the targets, up to the most the whole cost (with the kicker as it was answered) could be paid. Nothing
 * is asked when it cannot be paid even once. The answer is kept on the spell (`StackData.replicated`).
 */
function toReplicate(state: GameState, events: GameEvent[]): Result {
  const casting = state.casting;
  if (!casting) return fail('No cast in progress');
  const spell = getObject(state, casting.object);
  const stack = spell.stack;
  if (!stack) return fail('The spell is not on the stack');
  const cost = replicateCostFor(state, spell, faceOf(state, spell));
  if (cost === null) return toSquad(state, events);
  const before = casting.snapshot;
  const card = getObject(before, casting.from);
  const request = {
    seat: casting.seat,
    spell,
    ...castOrigin(casting),
    alternative: alternativeOfStack(stack),
    excluded: card.id,
    kicked: stack.kicked,
    modes: stack.chosenModes.length,
    modeSet: stack.chosenModes,
    ...(stack.kicks === undefined ? {} : { kicks: stack.kicks }),
    ...(stack.kickers === undefined ? {} : { kickers: stack.kickers }),
    ...splicedRequest(stack),
  } as const;
  const max = largestPayableX((n) =>
    canPayRequest(before, casting.seat, request.spell, { ...request, replicas: n }),
  );
  if (max < 1) return toSquad(state, events);
  const info = sourceInfo(state, casting.object);
  return ok(
    setPending(
      { ...state, casting: { ...casting, stage: 'kicker' } },
      {
        kind: 'chooseX',
        seat: casting.seat,
        source: casting.object,
        sourceName: info?.name ?? '',
        sourceOracleText: info?.oracleText ?? '',
        purpose: 'replicate',
        min: 0,
        max,
        perX: { mana: 0, life: 0 },
        cost,
      },
    ),
    events,
  );
}

/**
 * CR 702.157a, 601.2b (Squad): a spell with Squad asks how many times its squad cost is paid, after the kicker and replicate questions and before the buyback, the gift, X and the
 * targets, up to the most the whole cost (with the answers so far) could be paid. Nothing is asked when it cannot be paid even once. The answer is kept on the spell
 * (`StackData.squads`).
 */
function toSquad(state: GameState, events: GameEvent[]): Result {
  const casting = state.casting;
  if (!casting) return fail('No cast in progress');
  const spell = getObject(state, casting.object);
  const stack = spell.stack;
  if (!stack) return fail('The spell is not on the stack');
  const cost = squadCostOf(faceOf(state, spell));
  if (cost === null) return toBuyback(state, events);
  const before = casting.snapshot;
  const card = getObject(before, casting.from);
  const request = {
    seat: casting.seat,
    spell: castAs(card, casting.seat, spell.face),
    ...castOrigin(casting),
    alternative: alternativeOfStack(stack),
    excluded: card.id,
    kicked: stack.kicked,
    modes: stack.chosenModes.length,
    modeSet: stack.chosenModes,
    ...(stack.kicks === undefined ? {} : { kicks: stack.kicks }),
    ...(stack.kickers === undefined ? {} : { kickers: stack.kickers }),
    ...splicedRequest(stack),
    ...(stack.replicated === undefined ? {} : { replicas: stack.replicated }),
  } as const;
  const max = largestPayableX((n) =>
    canPayRequest(before, casting.seat, request.spell, { ...request, squads: n }),
  );
  if (max < 1) return toBuyback(state, events);
  const info = sourceInfo(state, casting.object);
  return ok(
    setPending(
      { ...state, casting: { ...casting, stage: 'kicker' } },
      {
        kind: 'chooseX',
        seat: casting.seat,
        source: casting.object,
        sourceName: info?.name ?? '',
        sourceOracleText: info?.oracleText ?? '',
        purpose: 'squad',
        min: 0,
        max,
        perX: { mana: 0, life: 0 },
        cost,
      },
    ),
    events,
  );
}

/**
 * CR 702.27a, 601.2b (Galadriel group 3): a spell with Buyback asks whether to pay the buyback cost, after the kicker and replicate questions and before the gift, X and the targets. It
 * is asked only when the whole cost with the buyback cost (and the kicker as it was answered) can be paid. The answer is kept on the spell (`StackData.boughtBack`).
 */
function toBuyback(state: GameState, events: GameEvent[]): Result {
  const casting = state.casting;
  if (!casting) return fail('No cast in progress');
  const spell = getObject(state, casting.object);
  const stack = spell.stack;
  if (!stack) return fail('The spell is not on the stack');
  const cost = buybackCostOf(faceOf(state, spell));
  if (cost === null) return toOffspring(state, events, afterOffspring);
  const before = casting.snapshot;
  const card = getObject(before, casting.from);
  const request = {
    seat: casting.seat,
    spell: castAs(card, casting.seat, spell.face),
    ...castOrigin(casting),
    alternative: alternativeOfStack(stack),
    excluded: card.id,
    kicked: stack.kicked,
    modes: stack.chosenModes.length,
    modeSet: stack.chosenModes,
    ...(stack.kicks === undefined ? {} : { kicks: stack.kicks }),
    ...(stack.kickers === undefined ? {} : { kickers: stack.kickers }),
    ...splicedRequest(stack),
    ...(stack.replicated === undefined ? {} : { replicas: stack.replicated }),
    ...(stack.squads === undefined ? {} : { squads: stack.squads }),
    ...(stack.anyManaPaid === undefined ? {} : { anyMana: stack.anyManaPaid }),
  } as const;
  if (!canPayRequest(before, casting.seat, request.spell, { ...request, bought: true })) {
    return toOffspring(state, events, afterOffspring);
  }
  const info = sourceInfo(state, casting.object);
  return ok(
    setPending(
      { ...state, casting: { ...casting, stage: 'kicker' } },
      {
        kind: 'confirmOptional',
        seat: casting.seat,
        source: casting.object,
        sourceName: info?.name ?? '',
        sourceOracleText: info?.oracleText ?? '',
        cost,
        purpose: 'buyback',
      },
    ),
    events,
  );
}

/**
 * The answer to "pay the buyback cost?" (CR 702.27a, 601.2b): the spell is bought back or not, then the cast goes on to the gift, X and the targets.
 * The answer has no event of its own; `spellCast` says `boughtBack`.
 */
export function answerBuyback(state: GameState, accept: boolean): Result {
  const casting = state.casting;
  const d = state.pending;
  if (casting?.stage !== 'kicker' || d?.kind !== 'confirmOptional' || d.purpose !== 'buyback') {
    return fail('No buyback cost is being asked');
  }
  const stack = getObject(state, casting.object).stack;
  if (!stack) return fail('The spell is not on the stack');
  const next = patchObject({ ...state, pending: null }, casting.object, {
    stack: accept ? { ...stack, boughtBack: true } : stack,
  });
  return toOffspring(next, [], afterOffspring);
}

/** The cast goes on after the offspring question: to the gift, the cost choice, X and the targets. */
function afterOffspring(state: GameState, events: GameEvent[]): Result {
  return toWaterbend(state, events, afterWaterbend);
}

/** The cast goes on after the waterbend question: to the optional life payments the permanents give the spell (the Defiler cycle), then the counters of the cost that lowers it. */
function afterWaterbend(state: GameState, events: GameEvent[]): Result {
  return toLifeReductions(state, events, afterLifeReductions);
}

/** The cast goes on after the optional life payments: to the mana paid for counters (CR 118.8), then the counters of the cost that lowers it, the gift, the cost choice, X and the targets. */
function afterLifeReductions(state: GameState, events: GameEvent[]): Result {
  return toAnyMana(state, events, afterAnyMana);
}

function afterAnyMana(state: GameState, events: GameEvent[]): Result {
  return toRemoveCounters(state, events, afterRemoveCounters);
}

/** The answer to "how much mana for counters?" (CR 118.8, 601.2b); `rules/cast-any-mana.ts`. */
export function answerAnyManaChoice(state: GameState, value: number): Result {
  return answerAnyMana(state, value, afterAnyMana);
}

/** The answer to "pay 2 life for this spell?" (CR 118.8, 601.2b); `rules/cast-life-reduction.ts`. */
export function answerLifeReductionChoice(state: GameState, accept: boolean): Result {
  return answerLifeReduction(state, accept, afterLifeReductions);
}

/** The cast goes on after the counters of the cost that lowers it are settled: to the gift, the cost choice, X and the targets. */
function afterRemoveCounters(state: GameState, events: GameEvent[]): Result {
  return toGift(state, events, toCostChoice);
}

/** The answer to "how many counters to remove?" (CR 118.8, 601.2b, 601.2f); `rules/cast-remove-counters.ts`. */
export function answerRemoveCountersChoice(state: GameState, count: number): Result {
  return answerRemoveCountersReduction(state, count, afterRemoveCounters);
}

/** The answer to the counter picked for the cost of a linked-exile permission (Dawnhand Dissident, CR 122.1); `rules/cast-remove-counters.ts`. */
export function answerLinkedCounterPick(state: GameState, option: string): Result {
  return answerLinkedRemoveCountersPick(state, option, afterRemoveCounters);
}

/** The answer to the permanent a counter comes off for that cost (CR 122.1); `rules/cast-remove-counters.ts`. */
export function answerRemoveCountersFrom(state: GameState, objects: readonly ObjectId[]): Result {
  return answerRemoveCountersPermanent(state, objects, afterRemoveCounters);
}

/** The answer to "waterbend {N}?" (CR 118.8, 601.2b); `rules/cast-waterbend.ts`. */
export function answerWaterbendChoice(state: GameState, accept: boolean): Result {
  return answerWaterbend(state, accept, afterWaterbend);
}

/** The answer to "pay the offspring cost?" (CR 702.175a, 601.2b); `rules/cast-offspring.ts`. */
export function answerOffspring(state: GameState, accept: boolean): Result {
  return answerOffspringWith(state, accept, afterOffspring);
}

/**
 * CR 118.8, 601.2b (D-181): "As an additional cost to cast this spell, sacrifice an artifact or creature or pay {4}": the caster announces which way
 * they pay, after the kicker, replicate and gift and before X and the targets. A way that could not be paid with the choices already made (the
 * kicker as it was answered) is not offered, and nothing is asked when only one can be paid. The answer is kept on the spell (`StackData.costOption`).
 */
function toCostChoice(state: GameState, events: GameEvent[]): Result {
  const casting = state.casting;
  if (!casting) return fail('No cast in progress');
  const spell = getObject(state, casting.object);
  const stack = spell.stack;
  if (!stack) return fail('The spell is not on the stack');
  const face = faceOf(state, spell);
  const optionalExile = face?.additionalCosts?.find((cost) => cost.kind === 'exileFromHand');
  // CR 702.74a, 118.9 ("Evoke—Exile a red card from your hand"): the exile is part of the alternative cost, so one card must be chosen.
  const castAlternative = alternativeOfStack(stack);
  const evokeExile =
    castAlternative === 'evoke' || castAlternative === 'payLife' || castAlternative === 'payMana'
      ? altExileOf(face, castAlternative)
      : undefined;
  const exileFilter =
    evokeExile ?? (optionalExile?.kind === 'exileFromHand' ? optionalExile.filter : undefined);
  if (exileFilter !== undefined && stack.exiledAsCost === undefined) {
    const legal = Object.values(state.objects)
      .filter(
        (object) =>
          object.zone === 'hand' &&
          object.owner === casting.seat &&
          object.card !== null &&
          object.id !== casting.object &&
          matchesFilter(state, object, exileFilter, {
            controller: casting.seat,
            source: casting.object,
          }),
      )
      .map((object) => object.id);
    // CR 118.9: the alternative cost may name more than one card (Commandeer).
    const needed =
      evokeExile === undefined
        ? 0
        : altExileCountOf(face, castAlternative as 'evoke' | 'payLife' | 'payMana');
    if (evokeExile !== undefined && legal.length < needed) {
      return fail('There is no card in your hand to exile for the alternative cost');
    }
    if (legal.length > 0) {
      return ok(
        setPending(
          { ...state, casting: { ...casting, stage: 'additionalExile' } },
          {
            kind: 'chooseCards',
            seat: casting.seat,
            source: casting.object,
            purpose: 'additionalExile',
            zone: 'hand',
            legal,
            min: needed,
            max: evokeExile === undefined ? legal.length : needed,
            reveal: true,
            prompt:
              evokeExile === undefined
                ? 'You may exile any number of cards from your hand'
                : needed === 1
                  ? 'Exile a card from your hand to pay the alternative cost'
                  : `Exile ${needed} cards from your hand to pay the alternative cost`,
            forCost: true,
          },
        ),
        events,
      );
    }
    return toCostChoice(
      patchObject(state, casting.object, { stack: { ...stack, exiledAsCost: [] } }),
      events,
    );
  }
  // CR 118.8, 601.2b, 601.2f (Gorex, the Tombshell): "you may exile any number of creature cards from your graveyard": the cards are chosen here, before the cost is worked out, so that
  // "costs {2} less to cast for each card exiled this way" can read how many; they are exiled as the cost is paid.
  const graveyardExile = face?.additionalCosts?.find(
    (cost) => cost.kind === 'exileAnyFromGraveyard',
  );
  if (graveyardExile?.kind === 'exileAnyFromGraveyard' && stack.exiledAsCost === undefined) {
    const legal = exilableFor(state, casting.seat, casting.object, graveyardExile.filter);
    if (legal.length > 0) {
      // CR 601.2b, 601.2h: each card exiled takes {2} off the cost, so choosing too few leaves a cost that cannot be paid, and the cast would have to be taken back. Like X and the kicks of a
      // Multikicker, the choice is limited to what can be paid: no fewer cards than the fewest that leave a cost the mana can pay (the spell was offered counting all of them).
      const card = getObject(casting.snapshot, casting.from);
      const costRequest = {
        seat: casting.seat,
        spell: castAs(card, casting.seat, spell.face),
        ...castOrigin(casting),
        alternative: alternativeOfStack(stack),
        excluded: card.id,
        kicked: stack.kicked,
        modes: stack.chosenModes.length,
        modeSet: stack.chosenModes,
        ...(stack.kicks === undefined ? {} : { kicks: stack.kicks }),
        ...(stack.kickers === undefined ? {} : { kickers: stack.kickers }),
        ...splicedRequest(stack),
        ...(stack.replicated === undefined ? {} : { replicas: stack.replicated }),
        ...(stack.squads === undefined ? {} : { squads: stack.squads }),
        ...(stack.anyManaPaid === undefined ? {} : { anyMana: stack.anyManaPaid }),
        ...(stack.countersRemoved === undefined ? {} : { countersRemoved: stack.countersRemoved }),
        offspring: stack.offspringPaid === true,
      } as const;
      let fewest = 0;
      while (
        fewest < legal.length &&
        !canPayRequest(state, casting.seat, costRequest.spell, {
          ...costRequest,
          exiledCount: fewest,
        })
      ) {
        fewest += 1;
      }
      return ok(
        setPending(
          { ...state, casting: { ...casting, stage: 'additionalExile' } },
          {
            kind: 'chooseCards',
            seat: casting.seat,
            source: casting.object,
            purpose: 'additionalExile',
            zone: 'graveyard',
            legal,
            min: fewest,
            max: legal.length,
            reveal: true,
            prompt:
              `You may exile any number of ${(graveyardExile.filter.types ?? []).join(' or ')} cards from your graveyard`.replace(
                '  ',
                ' ',
              ),
            forCost: true,
          },
        ),
        events,
      );
    }
    return toCostChoice(
      patchObject(state, casting.object, { stack: { ...stack, exiledAsCost: [] } }),
      events,
    );
  }
  const choice = face?.additionalCostChoice;
  if (choice === undefined) return toHarmonize(state, events);
  const card = getObject(casting.snapshot, casting.from);
  const request = {
    seat: casting.seat,
    spell: castAs(card, casting.seat, spell.face),
    ...castOrigin(casting),
    alternative: alternativeOfStack(stack),
    excluded: card.id,
    kicked: stack.kicked,
    modes: stack.chosenModes.length,
    modeSet: stack.chosenModes,
    ...(stack.kicks === undefined ? {} : { kicks: stack.kicks }),
    ...(stack.kickers === undefined ? {} : { kickers: stack.kickers }),
    ...splicedRequest(stack),
    ...(stack.replicated === undefined ? {} : { replicas: stack.replicated }),
    ...(stack.squads === undefined ? {} : { squads: stack.squads }),
    ...(stack.anyManaPaid === undefined ? {} : { anyMana: stack.anyManaPaid }),
    ...(stack.countersRemoved === undefined ? {} : { countersRemoved: stack.countersRemoved }),
    offspring: stack.offspringPaid === true,
  } as const;
  const payable = choice
    .map((_, option) => option)
    .filter((option) =>
      canPaySpellCost(
        state,
        casting.seat,
        request.spell,
        spellCost(state, { ...request, costOption: option }),
      ),
    );
  if (payable.length < 2) {
    const only = payable[0] ?? 0;
    return toHarmonize(
      patchObject(state, casting.object, { stack: { ...stack, costOption: only } }),
      events,
    );
  }
  return ok(
    setPending(
      { ...state, casting: { ...casting, stage: 'kicker' } },
      costChoiceDecision(state, casting.seat, casting.object, choice, payable),
    ),
    events,
  );
}

/**
 * The question of the additional cost choice (CR 118.8, 601.2b, D-181) between the ways `ways` (indexes into the face's choice, at least two): accepting pays the first, declining the
 * second; with three ways declining asks again between the other two (`costWays`), so every way has a yes-or-no question of its own to answer.
 */
function costChoiceDecision(
  state: GameState,
  seat: SeatId,
  object: ObjectId,
  choice: readonly (readonly Cost[])[],
  ways: readonly number[],
): NewDecision {
  const info = sourceInfo(state, object);
  return {
    kind: 'confirmOptional',
    seat,
    source: object,
    sourceName: info?.name ?? '',
    sourceOracleText: info?.oracleText ?? '',
    purpose: 'costChoice',
    cost: choice[ways[0] ?? 0] ?? [],
    otherCost: choice[ways[1] ?? 1] ?? [],
    costWays: ways,
    ...(ways.length > 2 ? { moreCost: choice[ways[2] ?? 2] ?? [] } : {}),
  };
}

/** The choice is recorded before X so the spell can use the number exiled to determine its cost. */
export function answerCastAdditionalExile(state: GameState, chosen: readonly ObjectId[]): Result {
  const casting = state.casting;
  if (casting?.stage !== 'additionalExile' || casting.activation !== null) {
    return fail('No hand cards are being chosen for an additional cost');
  }
  const spell = getObject(state, casting.object);
  if (!spell.stack) return fail('The spell is not on the stack');
  const next = patchObject({ ...state, pending: null }, casting.object, {
    stack: { ...spell.stack, exiledAsCost: chosen },
  });
  return toCostChoice(next, []);
}

/**
 * The answer to "pay the first additional cost, or the second?" (CR 118.8, 601.2b, D-181): accepting pays the first, declining the second; the cast
 * goes on to X and the targets.
 */
export function answerCostChoice(state: GameState, first: boolean): Result {
  const casting = state.casting;
  const d = state.pending;
  if (casting?.stage !== 'kicker' || d?.kind !== 'confirmOptional' || d.purpose !== 'costChoice') {
    return fail('No additional cost is being chosen');
  }
  const stack = getObject(state, casting.object).stack;
  if (!stack) return fail('The spell is not on the stack');
  const ways = d.costWays ?? [0, 1];
  if (!first && ways.length > 2) {
    // CR 601.2b: the other two ways are asked between next.
    const face = faceOf(state, getObject(state, casting.object));
    const choice = face?.additionalCostChoice;
    if (choice === undefined) return fail('The spell has no additional cost choice');
    return ok(
      setPending(
        state,
        costChoiceDecision(state, casting.seat, casting.object, choice, ways.slice(1)),
      ),
      [],
    );
  }
  const option = first ? ways[0] : ways[1];
  const next = patchObject({ ...state, pending: null }, casting.object, {
    stack: { ...stack, costOption: option ?? 0 },
  });
  return toHarmonize(next, []);
}

/**
 * "X can't be greater than the number of players in the game." (CR 107.3a, 601.2b): the most X the face's spell text lets the caster announce; unlimited when it says nothing.
 */
function xLimitOf(state: GameState, spell: GameObject, seat: SeatId, source: ObjectId): number {
  const limit = faceOf(state, spell)?.spell?.xAtMost;
  return limit === undefined
    ? Number.MAX_SAFE_INTEGER
    : Math.max(0, amountOf(state, limit, { controller: seat, source }, []));
}

/**
 * CR 601.2b, 107.3a (D-103): a spell with an {X} in its mana cost or "pay X life" announces X, after the
 * kicker and before the targets. The decision offers every value up to the largest the caster could pay
 * for the whole cost; when that is 0, or the spell has no X to announce (CR 107.3b: cast without paying
 * its mana cost, X is 0), nothing is asked.
 */
function toX(state: GameState, events: GameEvent[]): Result {
  const casting = state.casting;
  if (!casting) return fail('No cast in progress');
  const spell = getObject(state, casting.object);
  const stack = spell.stack;
  if (!stack) return fail('The spell is not on the stack');
  const alternative = alternativeOfStack(stack);
  const perX = spellXCostOf(state, spell, alternative);
  if (!hasX(perX)) return toTargets(state, events);
  // CR 601.2b (Doomsday Confluence): the modes picked announced X already.
  if (modalOfSpellText(faceOf(state, spell)?.spell)?.choose.countIsX === true && stack.x !== null) {
    return toTargets(state, events);
  }
  // D-386 (CR 601.2b-c): X is announced before the targets, so a slot of "X target ..." offers no X larger than the legal targets it has.
  const targetCap = maxTargetCountX(state, targetSpecsOf(state, spell), {
    controller: casting.seat,
    source: casting.object,
  });
  const specs = targetSpecsOf(state, spell);
  const request: CostRequest = {
    seat: casting.seat,
    spell,
    ...castOrigin(casting),
    alternative,
    kicked: stack.kicked,
    ...(stack.kicks === undefined ? {} : { kicks: stack.kicks }),
    ...(stack.kickers === undefined ? {} : { kickers: stack.kickers }),
    ...splicedRequest(stack),
    ...(stack.replicated === undefined ? {} : { replicas: stack.replicated }),
    ...(stack.squads === undefined ? {} : { squads: stack.squads }),
    ...(stack.anyManaPaid === undefined ? {} : { anyMana: stack.anyManaPaid }),
  };
  // CR 601.2f: "X target creatures" with a discount or a tax by the target: each X is looked at with the targets it can have.
  const readsTargets =
    casting.flashIf !== undefined ||
    costReadsTargets(state, casting.seat, spell, faceOf(state, spell));
  const xs = payableXs(
    state,
    specs,
    { controller: casting.seat, source: casting.object },
    readsTargets,
    0,
    (x) => canPayRequest(state, casting.seat, spell, { ...request, x }),
  );
  const paidX = xs === null ? undefined : [...xs];
  const max = Math.min(
    targetCap,
    // CR 107.3a, 601.2b: "X can't be greater than the number of players in the game."
    xLimitOf(state, spell, casting.seat, casting.object),
    paidX === undefined ? largestSpellX(state, request) : Math.max(0, ...paidX),
  );
  // CR 601.2b, 601.2c: "target creature with mana value X": X is announced first, and the spell needs a legal target for it, so only those values are offered.
  const readsX = specs.some(
    (spec) =>
      spec.what.kind === 'object' &&
      (JSON.stringify(spec.what.filter).includes('"manaValueX"') ||
        // CR 202.3 (Profane Command): "target creature card with mana value X or less": only the values of X that leave a legal target are offered.
        JSON.stringify(spec.what.filter).includes('"manaValueAtMost":{"kind":"x"}')),
  );
  // CR 702.33a, 107.3a: "Kicker {X}. X can't be 0." a kicked spell announces at least 1.
  const leastKicked =
    stack.kicked === true && kickerXNotZero(faceOf(state, spell))
      ? Math.max(1, leastAllowedX(state, casting.seat, spell, true) ?? 1)
      : (leastAllowedX(state, casting.seat, spell, true) ?? 0);
  const least = Math.min(leastKicked, max);
  const targetable = (x: number): boolean => {
    const aimed = patchObject(state, casting.object, { stack: { ...stack, x } });
    return specs.every((spec) =>
      slotCanBeFilled(aimed, spec, { controller: casting.seat, source: casting.object }),
    );
  };
  // CR 601.3, 202.3e (Glarb, Calamity's Augur): a spell cast from the top of the library with "spells with mana value 4 or greater" announces an X that makes it one.
  const fromLibrary = libraryXAllowed(casting, alternative);
  let libraryLimits = false;
  if (fromLibrary !== null) {
    for (let x = least; x <= max && !libraryLimits; x += 1) libraryLimits = !fromLibrary(x);
  }
  const values: number[] = [];
  const listed = readsX || paidX !== undefined || libraryLimits;
  if (listed) {
    for (let x = least; x <= max; x += 1) {
      if (targetable(x) && paidX?.includes(x) !== false && fromLibrary?.(x) !== false) {
        values.push(x);
      }
    }
    if (values.length === 0) return fail('No X leaves legal targets and a cost that can be paid');
  }
  if (max === 0) {
    const zero = patchObject(state, casting.object, { stack: { ...stack, x: 0 } });
    return toTargets(zero, events);
  }
  const info = sourceInfo(state, casting.object);
  return ok(
    setPending(
      { ...state, casting: { ...casting, stage: 'x' } },
      {
        kind: 'chooseX',
        seat: casting.seat,
        source: casting.object,
        sourceName: info?.name ?? '',
        sourceOracleText: info?.oracleText ?? '',
        purpose: 'spell',
        // D-282 (CR 202.3e): "Your opponents can't cast spells with mana value 3 or less" takes the X that leaves the spell inside it out of the offer.
        min: libraryLimits ? (values[0] ?? least) : least,
        max,
        ...(listed ? { values } : {}),
        perX,
      },
    ),
    events,
  );
}

/**
 * The answer to the X question of a spell or an activated ability (CR 601.2b, 602.2b): the value is
 * kept on the object on the stack (`StackData.x`), then the targets are chosen. The caller checked
 * the value against the decision's range.
 */
export function answerX(state: GameState, value: number): Result {
  const casting = state.casting;
  if (casting?.stage !== 'x') return fail('No X is being announced');
  const cleared: GameState = { ...state, pending: null };
  if (casting.activation !== null) return toActivationTargets(setX(cleared, value));
  const stack = getObject(state, casting.object).stack;
  if (!stack) return fail('The spell is not on the stack');
  return toTargets(patchObject(cleared, casting.object, { stack: { ...stack, x: value } }), []);
}

/** CR 601.2c: choose targets, if the spell has any; otherwise on to the cost. */
function toTargets(state: GameState, events: GameEvent[]): Result {
  const casting = state.casting;
  if (!casting) return fail('No cast in progress');
  const seat = casting.seat;
  const object = getObject(state, casting.object);
  const x = object.stack?.x ?? 0;
  // D-386: a slot of "X target ..." with X = 0 has no target to choose; the spell is cast with none for it.
  const all = targetSpecsOf(state, object).filter((spec) => spec.countX !== true || x > 0);
  if (all.length === 0) return toPayment(state, events);
  // CR 601.2c (Volcanic Offering): a slot an opponent chooses is asked after the caster has chosen the others (`answerTargets`).
  const specs = all.filter((spec) => spec.chosenByAnOpponent !== true);
  if (specs.length === 0) {
    return answerTargets(
      { ...state, casting: { ...casting, stage: 'targets' }, pending: null },
      [],
      true,
    );
  }
  const ctx = { controller: seat, source: casting.object };
  const modal = modalOfSpellText(faceOf(state, object)?.spell);
  return ok(
    setPending(
      { ...state, casting: { ...casting, stage: 'targets' } },
      {
        kind: 'targets',
        seat,
        source: casting.object,
        // D-424, D-149: a cost that depends on the targets: only the targets, and the choices of them, that can be paid for.
        ...affordableChoices(
          state,
          casting,
          targetChoiceSpecs(
            state,
            specs,
            ctx,
            modal === null ? undefined : specModes(modal, object.stack?.chosenModes ?? []),
            x,
            null,
            // D-641: "costs {2}{R} more to cast for each target beyond the first": no more targets than the cost can be paid for.
            striveTargetCap(state, casting, specs, ctx),
          ),
        ),
      },
    ),
    events,
  );
}

/**
 * The answer to "pay the kicker cost?" (CR 702.33a, 601.2b): the spell is kicked or not, then the
 * cast goes on to its targets. The answer has no event of its own; `spellCast` says `kicked`.
 */
export function answerKicker(state: GameState, kicked: boolean): Result {
  const casting = state.casting;
  if (casting?.stage !== 'kicker') return fail('No kicker cost is being asked');
  // CR 702.33b: one of the two questions of "Kicker [A] and/or [B]".
  if (castHasKickerAndOr(state)) return answerKickerAndOr(state, kicked, afterKicker);
  const stack = getObject(state, casting.object).stack;
  if (!stack) return fail('The spell is not on the stack');
  const next = patchObject({ ...state, pending: null }, casting.object, {
    stack: { ...stack, kicked },
  });
  return afterKicker(next, []);
}

/**
 * The answer to "how many times to pay the multikicker cost?" (CR 702.33c, 601.2b): the count is kept on
 * the spell (`StackData.kicks`, and `kicked` for one or more), then the cast goes on to X and the targets.
 * The caller checked the value against the decision's range.
 */
export function answerKicks(state: GameState, value: number): Result {
  const casting = state.casting;
  if (casting?.stage !== 'kicker') return fail('No kicker count is being asked');
  const stack = getObject(state, casting.object).stack;
  if (!stack) return fail('The spell is not on the stack');
  const next = patchObject({ ...state, pending: null }, casting.object, {
    stack: { ...stack, kicked: value > 0, ...(value > 0 ? { kicks: value } : {}) },
  });
  return afterKicker(next, []);
}

/**
 * The answer to "how many times to pay the replicate cost?" (CR 702.56a, 601.2b): the count is kept on the spell
 * (`StackData.replicated`, absent for none), then the cast goes on to X and the targets. The caller checked the value
 * against the decision's range.
 */
export function answerReplicas(state: GameState, value: number): Result {
  const casting = state.casting;
  if (casting?.stage !== 'kicker') return fail('No replicate count is being asked');
  const stack = getObject(state, casting.object).stack;
  if (!stack) return fail('The spell is not on the stack');
  const next = patchObject({ ...state, pending: null }, casting.object, {
    stack: { ...stack, ...(value > 0 ? { replicated: value } : {}) },
  });
  return toSquad(next, []);
}

/**
 * The answer to "how many times to pay the squad cost?" (CR 702.157a, 601.2b): the count is kept on the spell (`StackData.squads`, absent for none), then the cast goes on to the
 * buyback, X and the targets. The caller checked the value against the decision's range.
 */
export function answerSquads(state: GameState, value: number): Result {
  const casting = state.casting;
  if (casting?.stage !== 'kicker') return fail('No squad count is being asked');
  const stack = getObject(state, casting.object).stack;
  if (!stack) return fail('The spell is not on the stack');
  const next = patchObject({ ...state, pending: null }, casting.object, {
    stack: { ...stack, ...(value > 0 ? { squads: value } : {}) },
  });
  return toBuyback(next, []);
}

/**
 * The answer to "promise a gift to this opponent?" (CR 702.174a, 601.2b, D-135): the opponent is kept on the spell, or the next
 * opponent is offered, then the cast goes on to X and the targets (`rules/cast-gift.ts`).
 */
export function answerGiftChoice(state: GameState, accept: boolean): Result {
  return answerGift(state, accept, toCostChoice);
}

/** The answer to "which opponent gains life?" (CR 118.9, Invigorate): kept on the spell, and the cost is worked out again and paid. */
export function answerCostOpponent(state: GameState, option: string): Result {
  const casting = state.casting;
  const d = state.pending;
  if (
    casting?.stage !== 'costOpponent' ||
    d?.kind !== 'chooseOption' ||
    d.purpose !== 'chooseOpponent' ||
    !d.options.includes(option)
  ) {
    return fail('No opponent is being chosen');
  }
  const stack = getObject(state, casting.object).stack;
  if (!stack) return fail('The spell is not on the stack');
  const next = patchObject({ ...state, pending: null }, casting.object, {
    stack: { ...stack, costOpponent: Number(option.slice('seat:'.length)) },
  });
  return toPayment(next, [
    { kind: 'optionChosen', seat: d.seat, source: d.source, purpose: d.purpose, option },
  ]);
}

/**
 * CR 601.2f: determine the total cost and lock it in, then ask for payment (CR 601.2g-h). The total
 * is the mana cost, the flashback cost instead of it (CR 118.9, 702.34a) or nothing (the `free`
 * alternative cost), plus commander tax, the kicker cost of a kicked spell (CR 702.33a) and the
 * additional costs of the face, minus the cost reductions (rules/cast-cost.ts, D-095). Life paid
 * (the kicker's, an additional `payLife`) is paid here (CR 119.4); the snapshot restores it if the
 * cast is cancelled. The sacrifice and the discard of the additional costs are paid after the mana
 * (`payAdditionalCosts`).
 */
function toPayment(state: GameState, events: GameEvent[]): Result {
  const casting = state.casting;
  if (!casting) return fail('No cast in progress');
  const spell = getObject(state, casting.object);
  const stack = spell.stack;
  // CR 118.9, 118.3: the permanent an alternative cost returns (sneak, web-slinging, Daze).
  const alternativeReturn = returnFilterOfAlternative(
    faceOf(state, spell),
    alternativeOfStack(stack),
  );
  const cost = spellCost(state, {
    seat: casting.seat,
    spell,
    ...castOrigin(casting),
    alternative: alternativeOfStack(stack),
    kicked: stack?.kicked === true,
    ...(stack?.kicks === undefined ? {} : { kicks: stack.kicks }),
    ...(stack?.kickers === undefined ? {} : { kickers: stack.kickers }),
    ...splicedRequest(stack),
    ...(stack?.replicated === undefined ? {} : { replicas: stack.replicated }),
    ...(stack?.squads === undefined ? {} : { squads: stack?.squads }),
    ...(stack?.anyManaPaid === undefined ? {} : { anyMana: stack?.anyManaPaid }),
    // CR 601.2f: the X announced at 601.2b is part of the cost determined here (D-103).
    x: stack?.x ?? 0,
  });
  // CR 118.9, 601.2h (Invigorate): the caster names the opponent who gains the life when more than one can, before anything is paid.
  const gainers =
    cost.opponentGainsLife === undefined ? [] : opponentsWhoCanGain(state, casting.seat);
  if (gainers.length > 1 && stack?.costOpponent === undefined) {
    return ok(
      setPending(
        { ...state, casting: { ...casting, stage: 'costOpponent' } },
        {
          kind: 'chooseOption',
          seat: casting.seat,
          source: casting.object,
          purpose: 'chooseOpponent',
          options: gainers.map((who) => `seat:${who}`),
          sourceName: sourceInfo(state, casting.object)?.name ?? '',
          sourceOracleText: sourceInfo(state, casting.object)?.oracleText ?? '',
        },
      ),
      events,
    );
  }
  const symbols = cost.symbols;
  let next: GameState = {
    ...state,
    casting: {
      ...casting,
      stage: 'payment',
      totalCost: symbols,
      ...(cost.life === 0 ? {} : { lifePaid: cost.life }),
      extra: {
        sacrifice: cost.sacrifice,
        ...(cost.sacrificeCount === undefined ? {} : { sacrificeCount: cost.sacrificeCount }),
        ...(cost.sacrificeAny === undefined ? {} : { sacrificeAny: cost.sacrificeAny }),
        ...(cost.bargain === undefined ? {} : { bargain: cost.bargain }),
        ...(cost.casualty === undefined ? {} : { casualty: cost.casualty }),
        ...(cost.conspire === undefined ? {} : { conspire: cost.conspire }),
        discard: cost.discard,
        ...(cost.discardFilter === undefined ? {} : { discardFilter: cost.discardFilter }),
        behold: cost.behold,
        ...(cost.beholdHandOnly === true ? { beholdHandOnly: true as const } : {}),
        ...(cost.beholdOptional === true ? { beholdOptional: true as const } : {}),
        exile: cost.exile,
        ...(cost.exileGraveyard === undefined ? {} : { exileGraveyard: cost.exileGraveyard }),
        ...(cost.exileFromHand === null ? {} : { exileFromHand: [...(stack?.exiledAsCost ?? [])] }),
        ...(cost.exileAnyGraveyard === undefined
          ? {}
          : {
              exileAnyGraveyard: {
                cards: [...(stack?.exiledAsCost ?? [])],
                ...(cost.exileAnyGraveyard.linked === true ? { linked: true as const } : {}),
              },
            }),
        tap: cost.tap,
        ...(alternativeReturn !== null
          ? { returnToHand: alternativeReturn }
          : cost.returnToHand === undefined
            ? {}
            : { returnToHand: cost.returnToHand }),
        ...(cost.returnExiles === true ? { returnExiles: true as const } : {}),
        ...(cost.blight === undefined ? {} : { blight: cost.blight }),
        ...(cost.collectEvidence === undefined ? {} : { collectEvidence: cost.collectEvidence }),
      },
    },
  };
  if (cost.energy > 0) {
    // CR 107.14, 118.3: the energy counters are removed as the cost is paid.
    const paid = loseEnergy(next, casting.seat, cost.energy);
    next = paid.state;
    events.push(...paid.events);
  }
  if (cost.life > 0) {
    const life = getSeat(next, casting.seat).life;
    next = loseLifeBy(next, casting.seat, cost.life);
    events.push({ kind: 'lifeChanged', seat: casting.seat, from: life, to: life - cost.life });
  }
  if (cost.opponentGainsLife !== undefined) {
    const who = stack?.costOpponent ?? gainers[0];
    if (who === undefined) return fail('No opponent can gain life to pay for the spell');
    // Replacement effects on the gain are applied in turn; nothing is asked while a cost is paid (`docs/ROADMAP.md`).
    const gained = gainLife(
      next,
      who,
      cost.opponentGainsLife,
      { ask: false, answers: [], used: 0 },
      casting.object,
    );
    if (gained.kind !== 'gained') return fail('The life cannot be gained');
    next = gained.state;
    events.push(...gained.events);
  }
  // CR 702.51b, 702.126b, 702.66b: Convoke, Improvise and Delve apply after the total cost is determined.
  return askPayOptions(
    next,
    events,
    payMechanismsOf(next, spell, faceOf(next, spell), casting.seat),
  );
}

/**
 * CR 601.2f-h, 702.51a, 702.126a, 702.66a (D-120): the cost-payment keywords the spell has are asked one at a
 * time (convoke, improvise, delve), each only when something could be used for what is left of the cost; then
 * the mana is paid. What the creatures, artifacts and cards chosen did is taken off `casting.totalCost`
 * (`answerPayOptions`), so the mana payment that follows is for what is left.
 */
function askPayOptions(
  state: GameState,
  events: GameEvent[],
  left: readonly PayMechanism[],
): Result {
  const casting = state.casting;
  if (!casting) return fail('No cast in progress');
  for (const [i, mechanism] of left.entries()) {
    const base = payOptionsDecision(
      state,
      casting.seat,
      casting.object,
      mechanism,
      casting.totalCost,
      mechanism === 'waterbend'
        ? (waterbendAmountOf(faceOf(state, getObject(state, casting.object))) ?? 0)
        : undefined,
    );
    if (base === null) continue;
    const after = left.slice(i + 1);
    const asking = {
      ...state,
      casting: { ...casting, stage: 'payOptions' as const, optionsLeft: after },
    };
    const decision = withSuggestions(asking, base, after);
    // What the costs paid so far triggered (a creature tapped) goes on the stack once the spell is cast.
    return ok(setPending(collectTriggers(asking, events), decision), events);
  }
  return toMana(state, events);
}

/** What choosing `objects` does: the state after, the events, and the cost left; null if it cannot be done. */
function settlePayOptions(
  state: GameState,
  base: PayOptionsBase,
  objects: readonly ObjectId[],
  after: readonly PayMechanism[],
): { state: GameState; events: GameEvent[]; cost: string[] } | null {
  const casting = state.casting;
  if (!casting || !payOptionsAnswerOk(base, objects)) return null;
  const used =
    objects.length === 0 ? { state, events: [] } : usePayOptions(state, base.mechanism, objects);
  if (used === null) return null;
  const spell = getObject(used.state, casting.object);
  const options =
    objects.length === 0 ? [[...base.cost]] : remainders(base.cost, colorsOfChoice(base, objects));
  const sacrifice = casting.extra?.sacrifice ?? null;
  const more = payOptionSources(used.state, casting.seat, after);
  const extra = more.length === 0 ? undefined : more;
  // The first way the chosen resources can pay (colors first) that leaves a cost the other sources can pay.
  const cost = options.find(
    (o) =>
      castManaPlan(
        used.state,
        casting.seat,
        spell,
        o,
        sacrifice,
        extra,
        casting.extra?.tap,
        undefined,
        casting.extra?.sacrificeCount ?? 1,
      ) !== null,
  );
  return cost === undefined ? null : { state: used.state, events: used.events, cost };
}

/** How many sets near the suggested one are tried for the legal list (each asks the payment planner). */
const CHOICES_TRIED = 40;

/**
 * The decision with the answers an agent can rely on (`suggested`, `choices`): what the payment planner itself
 * would tap (the fewest resources, lands first), and sets near it, each leaving a cost the rest can pay. The
 * question is asked only when the cost could be paid, so there is always one.
 */
function withSuggestions(
  state: GameState,
  base: PayOptionsBase,
  after: readonly PayMechanism[],
): NewDecision {
  const casting = state.casting;
  const spell = casting === null ? null : getObject(state, casting.object);
  if (casting === null || spell === null) return { ...base, suggested: [], choices: [[]] };
  const index = -1 - PAY_MECHANISMS.indexOf(base.mechanism);
  const plan = castManaPlan(
    state,
    casting.seat,
    spell,
    base.cost,
    casting.extra?.sacrifice ?? null,
    payOptionSources(state, casting.seat, [base.mechanism, ...after]),
    casting.extra?.tap,
    undefined,
    casting.extra?.sacrificeCount ?? 1,
  );
  const planned = new Set(
    (plan?.taps ?? []).filter((t) => t.abilityIndex === index).map((t) => t.object),
  );
  // Always in the order the candidates are listed in, so the same sets are the same lists.
  const ordered = (set: readonly ObjectId[]): ObjectId[] =>
    base.candidates.filter((c) => set.includes(c));
  const works = (set: readonly ObjectId[]): boolean =>
    settlePayOptions(state, base, set, after) !== null;
  const seen = new Set<string>();
  const choices: ObjectId[][] = [];
  let tries = CHOICES_TRIED;
  const consider = (set: readonly ObjectId[]): boolean => {
    const sorted = ordered(set);
    const key = sorted.join(',');
    if (seen.has(key) || tries <= 0) return false;
    seen.add(key);
    tries -= 1;
    if (!works(sorted)) return false;
    choices.push(sorted);
    return true;
  };
  // Everything in mana first when that pays, then what the planner would tap, then its neighbours.
  consider([]);
  let suggested: ObjectId[] = ordered([...planned]);
  if (!consider(suggested) && !seen.has(suggested.join(','))) suggested = [];
  else if (!works(suggested)) suggested = [];
  if (choices.length === 0 || !choices.some((c) => c.join(',') === suggested.join(','))) {
    // The planner's set did not settle as expected: fall back to the first set that does.
    const first = choices[0];
    suggested = first === undefined ? [] : [...first];
  }
  for (const c of suggested) consider(suggested.filter((x) => x !== c));
  const others = base.candidates.filter((c) => !suggested.includes(c));
  for (const c of others) consider([...suggested, c]);
  for (const out of suggested)
    for (const inn of others) consider([...suggested.filter((x) => x !== out), inn]);
  return { ...base, suggested, choices };
}

/** The mana of what is left of the total cost (CR 601.2g-h): asked of the caster, or nothing to pay. */
function toMana(state: GameState, events: GameEvent[]): Result {
  const casting = state.casting;
  if (!casting) return fail('No cast in progress');
  const { optionsLeft: _left, ...rest } = casting;
  const next: GameState = { ...state, casting: { ...rest, stage: 'payment' } };
  if (casting.totalCost.length === 0) return afterMana(next, events);
  return ok(
    setPending(collectTriggers(next, events), {
      kind: 'payMana',
      seat: casting.seat,
      source: casting.object,
      totalCost: casting.totalCost,
      ...(casting.lifePaid === undefined ? {} : { lifePaid: casting.lifePaid }),
      manaSources: payableSources(next, casting.seat),
    }),
    events,
  );
}

/**
 * The answer to a choosePayOptions decision (CR 601.2f-h): the chosen creatures or artifacts are tapped, or the
 * chosen cards exiled, and what they paid is taken off the cost. Which mana each creature paid is the way, among
 * those that pay every chosen resource, that covers the most colored mana and leaves a cost the mana payment can
 * pay (`remainders`). A choice that leaves a cost nothing can pay is refused: the cast could not be finished.
 */
export function answerPayOptions(state: GameState, objects: readonly ObjectId[]): Result {
  const casting = state.casting;
  const d = state.pending;
  if (casting?.stage !== 'payOptions' || d?.kind !== 'choosePayOptions') {
    return fail('Nothing is being tapped or exiled for the cost');
  }
  if (!payOptionsAnswerOk(d, objects)) return fail('Those cannot pay for that cost');
  const cleared: GameState = { ...state, pending: null };
  const left = casting.optionsLeft ?? [];
  const settled = settlePayOptions(cleared, d, objects, left);
  if (settled === null) return fail('That would leave a cost you cannot pay');
  const withCasting: GameState = {
    ...settled.state,
    casting: { ...casting, totalCost: settled.cost },
  };
  // CR 702.51a: the creatures tapped for Convoke are remembered for "each creature that convoked this spell".
  const stack = state.objects[casting.object]?.stack ?? null;
  const next: GameState =
    d.mechanism === 'convoke' && objects.length > 0 && stack !== null
      ? patchObject(withCasting, casting.object, {
          stack: { ...stack, convokedBy: [...(stack.convokedBy ?? []), ...objects] },
        })
      : withCasting;
  return askPayOptions(next, settled.events, left);
}

/** The mana is paid (CR 601.2h): the sacrifice and the discard come next, then the spell is cast. */
function afterMana(state: GameState, events: GameEvent[]): Result {
  return payAdditionalCosts(state, events, finishCast);
}

/**
 * The answer to the sacrifice question of a spell's additional cost, and to its discard question:
 * the caller checked them against the decision. The rest of the costs, then the cast, follow.
 */
export function answerCastSacrifice(state: GameState, chosen: readonly ObjectId[]): Result {
  if (state.casting?.stage === 'emerge') return answerEmerge(state, chosen);
  if (state.casting?.stage === 'offering') return answerOffering(state, chosen);
  return answerSacrifice(state, chosen, finishCast);
}

/**
 * CR 702.119a, 702.119c, 601.2b (Emerge): a spell cast for its emerge cost asks which creature the caster will sacrifice, as the cost is announced (after the choices of
 * additional costs and before X, so the X offered counts the reduction). A creature is offered only if the cast can be paid with its mana value off the cost (it stays on the
 * battlefield, and may pay mana, until the cost is paid). One must be chosen; the cast is taken back with `cancel` (CR 733). With one candidate it is chosen at once.
 */
function toEmerge(state: GameState, events: GameEvent[]): Result {
  const casting = state.casting;
  if (!casting) return fail('No cast in progress');
  const spell = getObject(state, casting.object);
  const stack = spell.stack;
  if (!stack) return fail('The spell is not on the stack');
  const before = casting.snapshot;
  const card = getObject(before, casting.from);
  const request = {
    seat: casting.seat,
    spell: castAs(card, casting.seat, spell.face),
    ...castOrigin(casting),
    alternative: 'sacrificePermanents',
    excluded: card.id,
    kicked: stack.kicked,
    modes: stack.chosenModes.length,
    modeSet: stack.chosenModes,
    ...(stack.kicks === undefined ? {} : { kicks: stack.kicks }),
    ...(stack.kickers === undefined ? {} : { kickers: stack.kickers }),
    ...splicedRequest(stack),
    ...(stack.replicated === undefined ? {} : { replicas: stack.replicated }),
    ...(stack.squads === undefined ? {} : { squads: stack.squads }),
    ...(stack.anyManaPaid === undefined ? {} : { anyMana: stack.anyManaPaid }),
    ...(stack.costOption === undefined ? {} : { costOption: stack.costOption }),
  } as const;
  const legal = emergeCandidates(state, casting.seat, casting.object, faceOf(state, spell)).filter(
    (id) => canPayRequest(before, casting.seat, request.spell, { ...request, emergeSacrifice: id }),
  );
  if (legal.length === 0) return fail('No creature can be sacrificed for the emerge cost');
  if (legal.length === 1 && legal[0] !== undefined) {
    return emergeChosen(state, events, legal[0], true);
  }
  return ok(
    setPending(
      { ...state, casting: { ...casting, stage: 'emerge' } },
      {
        kind: 'choosePermanent',
        seat: casting.seat,
        source: casting.object,
        purpose: 'sacrifice',
        min: 1,
        max: 1,
        legal,
        forCost: true,
      },
    ),
    events,
  );
}

/**
 * CR 702.48a, 702.48b, 601.2b (Offering): a spell with offering asks which permanent of its quality the caster sacrifices, if any, as the cost is announced (after the choices of
 * additional costs and before X, so the X offered counts the reduction). A permanent is offered only if the cast can be paid with its mana cost off the total. When the spell could not
 * be cast now without the offering, or its cost could not be paid without it, the choice is not optional. With nothing to offer nothing is asked.
 */
function toOffering(state: GameState, events: GameEvent[]): Result {
  const casting = state.casting;
  if (!casting) return fail('No cast in progress');
  const spell = getObject(state, casting.object);
  const stack = spell.stack;
  if (!stack) return fail('The spell is not on the stack');
  const before = casting.snapshot;
  const card = getObject(before, casting.from);
  const request = {
    seat: casting.seat,
    spell: castAs(card, casting.seat, spell.face),
    ...castOrigin(casting),
    alternative: undefined,
    excluded: card.id,
    kicked: stack.kicked,
    modes: stack.chosenModes.length,
    modeSet: stack.chosenModes,
    ...(stack.kicks === undefined ? {} : { kicks: stack.kicks }),
    ...(stack.kickers === undefined ? {} : { kickers: stack.kickers }),
    ...splicedRequest(stack),
    ...(stack.replicated === undefined ? {} : { replicas: stack.replicated }),
    ...(stack.squads === undefined ? {} : { squads: stack.squads }),
    ...(stack.anyManaPaid === undefined ? {} : { anyMana: stack.anyManaPaid }),
    ...(stack.costOption === undefined ? {} : { costOption: stack.costOption }),
  } as const;
  const legal = offeringCandidates(
    state,
    casting.seat,
    casting.object,
    faceOf(state, spell),
  ).filter((id) =>
    canPayRequest(before, casting.seat, request.spell, { ...request, offeringSacrifice: id }),
  );
  // Not optional when the cast needs it: to be cast at this time (CR 702.48a), or because the total cost cannot be paid without the reduction (CR 601.2h).
  const timingRequires = offeringRequired(before, casting.seat, request.spell);
  if (legal.length === 0) {
    if (timingRequires) return fail('No permanent can be sacrificed for the offering');
    return toX({ ...state, casting: { ...casting, offeringAsked: true, stage: 'x' } }, events);
  }
  const required = timingRequires || !canPayRequest(before, casting.seat, request.spell, request);
  if (required && legal.length === 1 && legal[0] !== undefined) {
    return offeringChosen(state, events, legal[0], true);
  }
  return ok(
    setPending(
      { ...state, casting: { ...casting, offeringAsked: true, stage: 'offering' } },
      {
        kind: 'choosePermanent',
        seat: casting.seat,
        source: casting.object,
        purpose: 'sacrifice',
        min: required ? 1 : 0,
        max: 1,
        legal,
        forCost: true,
      },
    ),
    events,
  );
}

/** The permanent chosen for the offering is kept on the spell (CR 702.48b); it is sacrificed as the total cost is paid (CR 601.2h). */
function offeringChosen(
  state: GameState,
  events: GameEvent[],
  permanent: ObjectId,
  automatic: boolean,
): Result {
  const casting = state.casting;
  if (!casting) return fail('No cast in progress');
  const stack = getObject(state, casting.object).stack;
  if (!stack) return fail('The spell is not on the stack');
  events.push({
    kind: 'permanentsChosen',
    seat: casting.seat,
    source: casting.object,
    objects: [permanent],
    purpose: 'sacrifice',
    automatic,
  });
  return toX(
    patchObject({ ...state, pending: null, casting: { ...casting, stage: 'x' } }, casting.object, {
      stack: { ...stack, offeringSacrifice: permanent },
    }),
    events,
  );
}

/** The answer to the offering question (CR 702.48b); none is allowed when the spell could be cast without it. */
function answerOffering(state: GameState, chosen: readonly ObjectId[]): Result {
  const casting = state.casting;
  if (casting?.stage !== 'offering') return fail('No permanent is being chosen for the offering');
  const [permanent] = chosen;
  if (permanent === undefined)
    return toX({ ...state, pending: null, casting: { ...casting, stage: 'x' } }, []);
  return offeringChosen({ ...state, pending: null }, [], permanent, false);
}

/** The creature chosen for the emerge cost is kept on the spell (CR 702.119c); it is sacrificed as the total cost is paid (CR 601.2h). */
function emergeChosen(
  state: GameState,
  events: GameEvent[],
  creature: ObjectId,
  automatic: boolean,
): Result {
  const casting = state.casting;
  if (!casting) return fail('No cast in progress');
  const stack = getObject(state, casting.object).stack;
  if (!stack) return fail('The spell is not on the stack');
  events.push({
    kind: 'permanentsChosen',
    seat: casting.seat,
    source: casting.object,
    objects: [creature],
    purpose: 'sacrifice',
    automatic,
  });
  return toX(
    patchObject({ ...state, pending: null, casting: { ...casting, stage: 'x' } }, casting.object, {
      stack: { ...stack, emergeSacrifice: creature },
    }),
    events,
  );
}

/** The answer to the emerge question (CR 702.119c); the caller checked it against the decision. */
function answerEmerge(state: GameState, chosen: readonly ObjectId[]): Result {
  if (state.casting?.stage !== 'emerge') return fail('No creature is being chosen for emerge');
  const [creature] = chosen;
  if (creature === undefined) return fail('Choose a creature to sacrifice for the emerge cost');
  return emergeChosen(state, [], creature, false);
}

/** The answer to the question of the unblocked attacker a sneak cost returns; the caller checked it against the decision. */
export function answerCastReturn(state: GameState, chosen: readonly ObjectId[]): Result {
  return answerReturn(state, chosen, finishCast);
}

/** The owner's answer to CR 903.9b for a commander that a sneak cost returns; null when no such question is pending. */
export function answerCastReturnCommander(
  state: GameState,
  object: ObjectId,
  toCommandZone: boolean,
): Result | null {
  return answerReturnCommanderCast(state, object, toCommandZone, finishCast);
}

/** The answer to "tap two creatures to pay the conspire cost?" (CR 702.78a, 601.2b); `rules/cast-conspire.ts`. */
export function answerCastConspire(state: GameState, accept: boolean): Result {
  return answerConspireChoice(state, accept, finishCast);
}

/**
 * The answer to the question of which permanents a `tapPermanents` alternative cost taps (D-149), or of which creature a harmonize cost taps (CR 702.180b).
 */
export function answerCastTap(state: GameState, chosen: readonly ObjectId[]): Result {
  if (state.casting?.stage === 'harmonize') return answerHarmonize(state, chosen);
  return answerTap(state, chosen, finishCast);
}

/**
 * CR 702.180a, 702.180b, 601.2b (Harmonize): a spell cast for its harmonize cost asks which untapped creature, if any, the caster taps to reduce the cost by its
 * power, after the choices of additional costs and before X, so the X offered counts the reduction. Nothing is asked when the cost has no generic mana to
 * reduce (no {X}, no numeric symbol: the reduction would change nothing) or no creature qualifies. A creature is offered only if the cast can still
 * be paid with it tapped. The question can be answered with none (`min` 0) and the cast taken back with `cancel` (CR 733).
 */
function toHarmonize(state: GameState, events: GameEvent[]): Result {
  const casting = state.casting;
  if (!casting) return fail('No cast in progress');
  const spell = getObject(state, casting.object);
  const stack = spell.stack;
  if (!stack) return fail('The spell is not on the stack');
  if (
    alternativeOfStack(stack) === 'sacrificePermanents' &&
    emergeOf(faceOf(state, spell)) !== null
  ) {
    return toEmerge(state, events);
  }
  // CR 702.48a, 702.48b, 601.2b (Offering): the optional sacrifice is chosen as the cost is announced, before X and the targets.
  if (
    alternativeOfStack(stack) === undefined &&
    stack.offeringSacrifice === undefined &&
    state.casting?.offeringAsked !== true &&
    offeringOf(faceOf(state, spell)) !== null
  ) {
    return toOffering(state, events);
  }
  if (alternativeOfStack(stack) !== 'harmonize') return toX(state, events);
  const face = faceOf(state, spell);
  const cost = namedAlternativeCostOf(face, 'harmonize') ?? [];
  const hasGeneric = manaSymbolsOf(cost).some((s) => s === 'X' || /^[1-9][0-9]*$/.test(s));
  const request = {
    seat: casting.seat,
    ...castOrigin(casting),
    alternative: 'harmonize',
    kicked: stack.kicked,
    modes: stack.chosenModes.length,
    modeSet: stack.chosenModes,
    ...(stack.kicks === undefined ? {} : { kicks: stack.kicks }),
    ...(stack.kickers === undefined ? {} : { kickers: stack.kickers }),
    ...splicedRequest(stack),
    ...(stack.replicated === undefined ? {} : { replicas: stack.replicated }),
    ...(stack.squads === undefined ? {} : { squads: stack.squads }),
    ...(stack.anyManaPaid === undefined ? {} : { anyMana: stack.anyManaPaid }),
    ...(stack.costOption === undefined ? {} : { costOption: stack.costOption }),
  } as const;
  // Tapped, a creature can no longer pay mana: the rest of the cost must still be payable.
  const legal = hasGeneric
    ? harmonizeWays(state, casting.seat).flatMap((way) =>
        way.tap !== null &&
        canPayRequest(way.state, casting.seat, spell, { ...request, spell, harmonizeTap: way.tap })
          ? [way.tap]
          : [],
      )
    : [];
  if (legal.length === 0) {
    return toX(
      patchObject(state, casting.object, { stack: { ...stack, harmonizeTap: null } }),
      events,
    );
  }
  return ok(
    setPending(
      { ...state, casting: { ...casting, stage: 'harmonize' } },
      {
        kind: 'choosePermanent',
        seat: casting.seat,
        source: casting.object,
        purpose: 'tap',
        min: 0,
        max: 1,
        legal,
        forCost: true,
      },
    ),
    events,
  );
}

/** The answer to the harmonize question (CR 702.180b): the creature is tapped as part of the cost and its power is kept on the spell; none taps nothing. */
function answerHarmonize(state: GameState, chosen: readonly ObjectId[]): Result {
  const casting = state.casting;
  if (casting?.stage !== 'harmonize') return fail('No creature is being tapped for harmonize');
  const stack = getObject(state, casting.object).stack;
  if (!stack) return fail('The spell is not on the stack');
  const creature = chosen[0] ?? null;
  const events: GameEvent[] = [];
  let next: GameState = { ...state, pending: null };
  if (creature !== null) {
    events.push({
      kind: 'permanentsChosen',
      seat: casting.seat,
      source: casting.object,
      objects: [creature],
      purpose: 'tap',
      automatic: false,
    });
    next = unmaskBeforeTap(next, [creature], events);
    next = patchObject(next, creature, { tapped: true });
    events.push({ kind: 'tapped', object: creature, by: casting.seat });
  }
  return toX(
    patchObject(next, casting.object, { stack: { ...stack, harmonizeTap: creature } }),
    events,
  );
}

export function answerCastDiscard(state: GameState, chosen: readonly ObjectId[]): Result {
  return answerDiscard(state, chosen, finishCast);
}

/** The answer to Behold as an additional cost of a spell. */
export function answerCastBehold(state: GameState, chosen: readonly ObjectId[]): Result {
  return answerBehold(state, chosen, finishCast);
}

/** The answer to the question of which other cards an escape cost exiles (CR 702.138a, D-124). */
export function answerCastExile(state: GameState, chosen: readonly ObjectId[]): Result {
  return answerExile(state, chosen, finishCast);
}

/** The answer to the question of the optional blight of a spell's additional cost (CR 118.8, 701.68a); the caller checked it against the decision. */
export function answerCastBlight(state: GameState, chosen: readonly ObjectId[]): Result {
  return answerBlightAdditional(state, chosen, finishCast);
}

/** Pays the optional hand-exile additional cost after the mana payment. */
export function answerCastAdditionalExilePayment(state: GameState): Result {
  return payAdditionalCosts(state, [], finishCast);
}

/** The slots of the ability being activated that another player chooses (`TargetSpec.chosenByControllerOf`, Mogg Assassin; `chosenByOpponentControlling`, Magus of the Arena), in order. */
function deferredTargetSpecs(state: GameState, obj: GameObject): TargetSpec[] {
  return targetSpecsOf(state, obj).filter(
    (spec) => spec.chosenByControllerOf !== undefined || spec.chosenByOpponentControlling === true,
  );
}

/**
 * Asks `chooser` for the deferred slots of the activation (CR 601.2c, 602.2b). For a slot chosen by an opponent among their own permanents (Magus of the Arena), only the permanents
 * `chooser` controls are offered, each with its `group`.
 */
function askDeferredTargets(
  state: GameState,
  casting: NonNullable<GameState['casting']>,
  deferred: readonly TargetSpec[],
  chooser: SeatId,
  chosen: readonly ChosenTarget[],
): GameState {
  const specs = targetChoiceSpecs(state, deferred, {
    controller: casting.seat,
    source: casting.activation?.source ?? casting.object,
    stackObject: casting.object,
  }).map((choice) => {
    const spec = deferred.find((s) => s.id === choice.specId);
    if (spec?.chosenByOpponentControlling !== true) return choice;
    const theirs = choice.legal.flatMap((t) => {
      if (t.kind !== 'object') return [];
      const obj = state.objects[t.id];
      return obj !== undefined && controllerOf(state, obj) === chooser
        ? [{ ...t, group: chooser }]
        : [];
    });
    return { ...choice, legal: theirs };
  });
  return setPending(
    { ...state, casting: { ...casting, targetsSoFar: chosen } },
    { kind: 'targets', seat: chooser, source: casting.object, forActivator: casting.seat, specs },
  );
}

/**
 * The opponent the activator chose to choose the target of a `chosenByOpponentControlling` slot (CR 601.2c, 109.4; Magus of the Arena's ruling: the choice of opponent can't be changed),
 * asked while the activation waits with the activator's own targets (`targetsSoFar`).
 */
export function answerCastChooseOpponent(state: GameState, option: string): Result {
  const casting = state.casting;
  const d = state.pending;
  if (
    !casting ||
    casting.targetsSoFar === undefined ||
    d?.kind !== 'chooseOption' ||
    d.purpose !== 'chooseOpponent' ||
    !d.options.includes(option)
  ) {
    return fail('No opponent is being chosen');
  }
  const obj = getObject(state, casting.object);
  const soFar = casting.targetsSoFar;
  // Volcanic Offering (CR 601.2c): a spell's slot of an opponent's choice, the first one not chosen yet.
  const deferred =
    casting.activation === null
      ? targetSpecsOf(state, obj)
          .filter((s) => s.chosenByAnOpponent === true && !soFar.some((t) => t.specId === s.id))
          .slice(0, 1)
      : deferredTargetSpecs(state, obj);
  const chooser = Number(option.slice('seat:'.length));
  const event: GameEvent = {
    kind: 'optionChosen',
    seat: d.seat,
    source: d.source,
    purpose: d.purpose,
    option,
  };
  return ok(
    askDeferredTargets(
      { ...state, pending: null },
      casting,
      deferred,
      chooser,
      casting.targetsSoFar,
    ),
    [event],
  );
}

/**
 * The player who chooses the deferred slots: the controller of the object the activator chose for the slot they name (CR 109.4), as it is now. When it is gone from the battlefield or
 * its controller has left the game, the activator chooses (nothing it can be, CR 608.2b would find the target illegal anyway).
 */
function deferredChooser(
  state: GameState,
  deferred: readonly TargetSpec[],
  chosen: readonly ChosenTarget[],
): SeatId {
  const named = chosen.find((t) => t.specId === deferred[0]?.chosenByControllerOf);
  const casting = state.casting;
  const fallback = casting?.seat ?? 0;
  if (named === undefined || named.kind !== 'object') return fallback;
  const obj = state.objects[named.id];
  if (obj === undefined) return fallback;
  const who = controllerOf(state, obj);
  return getSeat(state, who).hasLost ? fallback : who;
}

/**
 * The next slot of a spell that an opponent chooses (`TargetSpec.chosenByAnOpponent`, Volcanic Offering, CR 601.2c, 109.4) once `soFar` holds the targets chosen until now: the caster
 * chooses which opponent when more than one is left, then that opponent chooses the target. Null when every such slot has its target.
 */
function askOpponentSlot(
  state: GameState,
  casting: NonNullable<GameState['casting']>,
  obj: GameObject,
  soFar: readonly ChosenTarget[],
): GameState | null {
  const next = targetSpecsOf(state, obj).find(
    (s) => s.chosenByAnOpponent === true && !soFar.some((t) => t.specId === s.id),
  );
  if (next === undefined) return null;
  const opponents = opponentsOf(state, casting.seat).filter((s) => !getSeat(state, s).hasLost);
  if (opponents.length > 1) {
    const info = sourceInfo(state, casting.object);
    return setPending(
      { ...state, pending: null, casting: { ...casting, targetsSoFar: soFar } },
      {
        kind: 'chooseOption',
        seat: casting.seat,
        source: casting.object,
        purpose: 'chooseOpponent',
        options: opponents.map((s) => `seat:${s}`),
        sourceName: info?.name ?? '',
        sourceOracleText: info?.oracleText ?? '',
      },
    );
  }
  return askDeferredTargets(
    { ...state, pending: null },
    casting,
    [next],
    opponents[0] ?? casting.seat,
    soFar,
  );
}

export function answerTargets(
  state: GameState,
  chosen: readonly ChosenTarget[],
  /** Volcanic Offering (CR 601.2c): the spell has no slot of the caster's own, so nothing was asked and the opponents' slots come next. */
  noneAsked = false,
): Result {
  const casting = state.casting;
  const pending = state.pending;
  if (!casting || (pending?.kind !== 'targets' && !noneAsked)) {
    return fail('No targets are being chosen');
  }
  if (pending?.kind === 'targets') {
    const refused = targetAnswerError(pending, chosen);
    if (refused !== null) return fail(refused);
  }
  const obj = getObject(state, casting.object);
  const stack = obj.stack;
  if (!stack) return fail('The spell is not on the stack');
  // CR 601.2c, 109.4 (Volcanic Offering): "target ... of an opponent's choice": after the caster's own slots, each such slot is chosen by an opponent the caster names, one after the other.
  if (casting.activation === null) {
    const soFar = [...(casting.targetsSoFar ?? []), ...chosen];
    const asked = askOpponentSlot(state, casting, obj, soFar);
    if (asked !== null) return ok(asked, []);
  }
  // CR 601.2c, 602.2b, 109.4 (Mogg Assassin): "You choose target creature an opponent controls, and that opponent chooses target creature": once the activator has chosen the other
  // slots, the controller of the object chosen for the slot a deferred slot names chooses the target of that slot.
  const deferred = casting.activation === null ? [] : deferredTargetSpecs(state, obj);
  if (deferred.length > 0 && casting.targetsSoFar === undefined) {
    // Magus of the Arena (CR 601.2c, 109.4, 801.5b): "of an opponent's choice": the activator chooses which opponent when more than one is left.
    if (deferred.some((s) => s.chosenByOpponentControlling === true)) {
      const opponents = opponentsOf(state, casting.seat).filter((s) => !getSeat(state, s).hasLost);
      if (opponents.length > 1) {
        const info = sourceInfo(state, casting.activation?.source ?? casting.object);
        return ok(
          setPending(
            { ...state, casting: { ...casting, targetsSoFar: chosen } },
            {
              kind: 'chooseOption',
              seat: casting.seat,
              source: casting.object,
              purpose: 'chooseOpponent',
              options: opponents.map((s) => `seat:${s}`),
              sourceName: info?.name ?? '',
              sourceOracleText: info?.oracleText ?? '',
            },
          ),
          [],
        );
      }
      return ok(
        askDeferredTargets(state, casting, deferred, opponents[0] ?? casting.seat, chosen),
        [],
      );
    }
    const chooser = deferredChooser(state, deferred, chosen);
    return ok(askDeferredTargets(state, casting, deferred, chooser, chosen), []);
  }
  // The targets chosen by an opponent among their own permanents remember that opponent (`group`): only their permanents stay legal (CR 608.2b).
  const answeredBy = pending?.kind === 'targets' ? pending : null;
  const theirs =
    answeredBy?.forActivator !== undefined
      ? chosen.map((t) => {
          const spec = targetSpecsOf(state, obj).find((s) => s.id === t.specId);
          return spec?.chosenByOpponentControlling === true && t.kind === 'object'
            ? { ...t, group: answeredBy.seat }
            : t;
        })
      : chosen;
  const all = casting.targetsSoFar === undefined ? theirs : [...casting.targetsSoFar, ...theirs];
  const { targetsSoFar: _kept, ...castingNow } = casting;
  const next = patchObject({ ...state, pending: null, casting: castingNow }, casting.object, {
    stack: { ...stack, chosenTargets: all },
  });
  // CR 602.2b: an activation goes on from the targets to its costs, a spell to its total cost.
  return casting.activation ? payCosts(next, []) : toPayment(next, []);
}

export function answerPayment(
  state: GameState,
  action:
    | { kind: 'payAuto' }
    | {
        kind: 'payManual';
        taps: readonly { object: ObjectId; abilityIndex: number; color?: ManaColor | null }[];
      },
): Result {
  const casting = state.casting;
  if (!casting || state.pending?.kind !== 'payMana') return fail('No payment is being made');
  const seat = casting.seat;
  const spellObject = getObject(state, casting.object);
  const derivedSpell = derive(state, spellObject);
  const cleared: GameState = { ...state, pending: null };
  const activation = casting.activation;
  // An ability's cost is paid like a spell's, but restricted mana that may not pay for abilities
  // does not count (CR 106.6, 605.3a), and `finish` goes on to the rest of the cost.
  const spell = activation
    ? abilitySpend(
        state,
        activation.source,
        hasX(abilityXCost(activation.ability.cost)),
        activation.ability.cost.some((c) => c.kind === 'mana' && c.onlyChosenColor === true),
        activation.ability.cost.some((c) => c.kind === 'mana' && c.blueAsAnyColor === true),
        seat,
        activation.ability.cost.some((c) => c.kind === 'mana' && c.asAnyColor === true),
      )
    : // D-351 (CR 609.4b): "mana of any type can be spent to cast that spell".
      spellSpendTarget(state, spellObject, spellObject.stack?.anyManaType === true);
  const sacrifice = casting.extra?.sacrifice ?? null;
  const tap = casting.extra?.tap;
  const finish = (s: GameState, events: GameEvent[]): Result => {
    if (activation) return afterManaPaid(s, events);
    // A payment by hand may have sacrificed the only permanent the additional cost could sacrifice
    // (a Treasure tapped for mana): the cast would be stuck, so the payment is refused.
    if (
      sacrifice !== null &&
      sacrificeCandidates(s, seat, casting.object, sacrifice).length <
        (casting.extra?.sacrificeCount ?? 1)
    ) {
      return fail('That payment would leave nothing to sacrifice for the additional cost');
    }
    // D-149: nor may it tap the permanents the alternative cost still has to tap.
    if (tap != null && tapCandidates(s, seat, casting.object, tap.filter).length < tap.count) {
      return fail('That payment would leave too few permanents to tap for the cost');
    }
    return afterMana(s, events);
  };

  if (action.kind === 'payAuto') {
    // Keep colors other cards in hand need available (SPEC 10): reserve the colors of the hand.
    const plan = activation
      ? planForActivation(cleared, seat, activation)
      : castManaPlan(
          cleared,
          seat,
          spellObject,
          casting.totalCost,
          sacrifice,
          undefined,
          casting.extra?.tap,
          undefined,
          casting.extra?.sacrificeCount ?? 1,
        );
    if (plan === null) return fail('You cannot pay that cost');
    const applied = applyPaymentPlan(cleared, seat, plan, plan.lifePaid);
    return finish(
      withPhyrexianLife(
        withManaSpent(
          withSpentRiders(applied.state, casting, derivedSpell, applied.riders),
          casting,
          applied.spent,
          applied.spentSnow,
          applied.spentColors,
          applied.spentSnowUnits,
          applied.spentSources,
        ),
        casting,
        plan.lifePaid - (plan.permissionLifePaid ?? 0),
      ),
      applied.events,
    );
  }

  // Manual: activate the chosen mana abilities (CR 605.3b), then pay from the pool alone.
  const paid = payByTapping(cleared, seat, casting.totalCost, spell, action.taps);
  if ('error' in paid) return fail(paid.error);
  return finish(
    withPhyrexianLife(
      withManaSpent(
        withSpentRiders(paid.state, casting, derivedSpell, paid.riders),
        casting,
        paid.spent,
        paid.spentSnow,
        paid.spentColors,
        paid.spentSnowUnits,
        paid.spentSources,
      ),
      casting,
      paid.phyrexianLifePaid,
    ),
    paid.events,
  );
}

/**
 * What mana may be spent on when it pays for an ability of `source` (CR 106.6, 605.3a; D-151: "... or activate abilities of Dragons" reads the card types and
 * subtypes of the permanent the ability belongs to). The permanent may have left while the cost was paid: then it names none.
 */
function abilitySpend(
  state: GameState,
  source: ObjectId,
  costHasX = false,
  onlyChosenColor = false,
  blueAsAnyColor = false,
  seat: SeatId | null = null,
  asAnyColor = false,
) {
  const obj = state.objects[source];
  const x = costHasX ? ({ hasX: true } as const) : {};
  // Issue 144 (CR 602.2b): "Spend only mana of the chosen color to activate this ability".
  const only = onlyChosenColor ? ({ onlyColor: obj?.chosen?.color ?? null } as const) : {};
  // Grell Philosopher (CR 609.4b): blue mana may pay any color of the cost.
  const blue = blueAsAnyColor ? ({ blueAsAnyColor: true } as const) : {};
  if (obj === undefined) return { ability: true, ...x, ...only, ...blue } as const;
  const d = derive(state, obj);
  // Manascape Refractor (CR 609.4b): the permanent's own permission to spend mana as though it were mana of any color on its abilities.
  const anyColor = {
    ...(asAnyColor || abilitiesPayAsAnyColor(state, obj) ? ({ anyColor: true } as const) : {}),
    ...(seat === null ? {} : withAbilityAnyMana(state, seat, obj)),
  };
  return {
    ability: true,
    ...x,
    ...only,
    ...blue,
    ...anyColor,
    // Issue 115 (CR 105.2, 109.2): the colors of the source and whether it is a permanent, which "abilities of colorless Eldrazi" reads.
    source: {
      types: d.types,
      subtypes: d.subtypes,
      colors: d.colors,
      onBattlefield: obj.zone === 'battlefield',
    },
  } as const;
}

/**
 * D-151: mana that carries a haste rider was spent on this spell: if the spell matches what the rider names, the permanent it becomes has haste until
 * end of turn (the spell remembers it). For an ability, only the copy rider that also names abilities (Sunken Palace, "When you spend this mana to cast a spell or
 * activate an ability, copy that spell or ability", CR 707.10) triggers: a triggered ability of the permanent that made the mana, which copies the ability on the stack.
 */
function withSpentRiders(
  state: GameState,
  casting: NonNullable<GameState['casting']>,
  spell: {
    readonly types: readonly string[];
    readonly subtypes: readonly string[];
    readonly colors: readonly string[];
  },
  riders: readonly ManaRider[],
): GameState {
  if (casting.activation !== null) return withSpentAbilityRiders(state, casting, riders);
  const matches = (r: ManaRider): boolean => {
    if (r.types !== undefined && !spell.types.some((t) => r.types?.includes(t) === true)) {
      return false;
    }
    if (r.subtypes !== undefined && !spell.subtypes.some((t) => r.subtypes?.includes(t) === true)) {
      return false;
    }
    // D-328: "a red instant or sorcery spell": the spell is of one of the colors (CR 105.2: a colorless spell is of none).
    if (r.colors !== undefined && !spell.colors.some((c) => r.colors?.includes(c) === true)) {
      return false;
    }
    // Issue 121 (CR 202.3e): "with mana value 3 or less": the value the spell has on the stack, with the X announced.
    if (r.manaValueAtMost !== undefined) {
      const onStack = state.objects[casting.object];
      if (
        onStack === undefined ||
        manaValueOfCost(derive(state, onStack).manaCost, onStack) > r.manaValueAtMost
      ) {
        return false;
      }
    }
    if (r.commander === true) {
      // CR 903.3 (D-229): the spell is a card its caster owns and designated as a commander.
      const card = state.objects[casting.object]?.card;
      const instance = card === null || card === undefined ? undefined : state.cards[card];
      if (instance === undefined || !instance.isCommander || instance.owner !== casting.seat) {
        return false;
      }
    }
    if (r.sharesTypeWithCommander === true) {
      // CR 205.3m: a creature type is shared when both have it; only a creature (or kindred) spell has creature types.
      const theirs = commanderCreatureTypes(state, casting.seat);
      return spell.subtypes.some((t) => theirs.has(t));
    }
    return true;
  };
  const stack = state.objects[casting.object]?.stack;
  let next = state;
  if (
    stack !== null &&
    stack !== undefined &&
    riders.some((r) => r.kind === 'haste' && matches(r))
  ) {
    next = patchObject(next, casting.object, { stack: { ...stack, hasteUntilEnd: true } });
  }
  // CR 101.2, 701.6a (Delighted Halfling, Cavern of Souls): "and that spell can't be countered": the spell the mana was spent on is not countered.
  const spellOnStack = next.objects[casting.object]?.stack;
  if (
    spellOnStack !== null &&
    spellOnStack !== undefined &&
    riders.some((r) => r.kind === 'uncounterable' && matches(r))
  ) {
    next = patchObject(next, casting.object, { stack: { ...spellOnStack, uncounterable: true } });
  }
  // Issue 241: "it enters with a number of additional +1/+1 counters on it equal to the number of times it's been cast from the command zone": the spell remembers how
  // many such mana were spent on it; the counters are put on as it enters.
  const counterMana = riders.filter(
    (r) => r.kind === 'counters' && r.count === undefined && matches(r),
  ).length;
  // Biophagus (CR 122.6): mana with a fixed number of counters; each mana spent adds its own.
  const fixedCounters = riders
    .filter((r) => r.kind === 'counters' && r.count !== undefined && matches(r))
    .reduce((sum, r) => sum + (r.count ?? 0), 0);
  const withCounters = state.objects[casting.object]?.stack;
  if (
    (counterMana > 0 || fixedCounters > 0) &&
    withCounters !== null &&
    withCounters !== undefined
  ) {
    next = patchObject(next, casting.object, {
      stack: {
        ...withCounters,
        ...(counterMana > 0 ? { commanderCastCounters: counterMana } : {}),
        ...(fixedCounters > 0 ? { manaRiderCounters: fixedCounters } : {}),
      },
    });
  }
  // Group 4 of the Vraska deck (CR 603.2, 701.22): "When that mana is spent to cast a creature spell that shares a creature type with your commander,
  // scry 1." is a triggered ability of the permanent that made the mana, for each mana spent; it waits to go on the stack above the spell.
  const scries: PendingTrigger[] = [];
  for (const r of riders) {
    if (
      r.kind !== 'scry' ||
      (r.count === undefined && r.countCommanderCasts !== true) ||
      r.source === undefined ||
      !matches(r)
    )
      continue;
    scries.push({
      source: r.source,
      controller: casting.seat,
      abilityIndex: -1,
      ability: {
        kind: 'triggered',
        trigger: { kind: 'step', step: 'endStep', whose: 'you' },
        effect: {
          kind: 'scry',
          // D-229: "scry X, where X is the number of times it's been cast from the command zone": read as the scry resolves, for the spell.
          count:
            r.countCommanderCasts === true
              ? { kind: 'commanderCasts', of: 'triggerSubject' }
              : (r.count ?? 0),
        },
      },
      subject: r.countCommanderCasts === true ? casting.object : null,
    });
  }
  // D-328 (CR 106.6, 603.2, 603.7a, 707.10): "When that mana is spent to cast a red instant or sorcery spell, copy that spell": a triggered ability of the
  // permanent that made the mana, for each mana spent, which waits to go on the stack above the spell. The spell it copies is its subject (the spell
  // the mana was spent on, read from last-known information if it has left the stack, CR 113.7a), so the copy is put on the stack above the original.
  const copies: PendingTrigger[] = [];
  for (const r of riders) {
    if (r.kind !== 'copy' || r.source === undefined || !matches(r)) continue;
    copies.push({
      source: r.source,
      controller: casting.seat,
      abilityIndex: -1,
      ability: {
        kind: 'triggered',
        trigger: { kind: 'step', step: 'endStep', whose: 'you' },
        effect: {
          kind: 'copySpell',
          spell: { kind: 'triggerSubject' },
          newTargets: r.newTargets ?? 'may',
        },
      },
      subject: casting.object,
    });
  }
  // Issue 121 (Forger's Foundry, CR 106.6, 603.2, 607.2a): "When you spend this mana to cast an instant or sorcery spell with mana value 3 or less, you may exile that spell instead of
  // putting it into its owner's graveyard as it resolves": a triggered ability of the permanent that made the mana, for each mana spent, waiting to go on the stack above the spell.
  const exiles: PendingTrigger[] = [];
  for (const r of riders) {
    if (r.kind !== 'exileLinked' || r.source === undefined || !matches(r)) continue;
    exiles.push({
      source: r.source,
      controller: casting.seat,
      abilityIndex: -1,
      ability: {
        kind: 'triggered',
        trigger: { kind: 'step', step: 'endStep', whose: 'you' },
        optional: true,
        effect: { kind: 'exileOnResolve', spell: { kind: 'triggerSubject' }, linked: true },
      },
      subject: casting.object,
    });
  }
  const triggers = [...scries, ...copies, ...exiles];
  return triggers.length === 0
    ? next
    : { ...next, pendingTriggers: [...next.pendingTriggers, ...triggers] };
}

/**
 * Sunken Palace (CR 106.6, 603.2, 603.7a, 707.10): "When you spend this mana to cast a spell or activate an ability, copy that spell or ability": for each such mana spent on the cost
 * of an activated ability, a triggered ability of the permanent that made the mana waits to go on the stack above the ability, and copies it (its subject is the ability on the stack, so
 * the copy goes on the stack above the original, CR 707.10). The mana abilities that pay for the cost are not on the stack and are never copied (CR 605.3b, 707.10).
 */
function withSpentAbilityRiders(
  state: GameState,
  casting: NonNullable<GameState['casting']>,
  riders: readonly ManaRider[],
): GameState {
  const copies: PendingTrigger[] = [];
  for (const r of riders) {
    if (r.kind !== 'copy' || r.orAbility !== true || r.source === undefined) continue;
    copies.push({
      source: r.source,
      controller: casting.seat,
      abilityIndex: -1,
      ability: {
        kind: 'triggered',
        trigger: { kind: 'step', step: 'endStep', whose: 'you' },
        effect: {
          kind: 'copySpell',
          spell: { kind: 'triggerSubject' },
          newTargets: r.newTargets ?? 'may',
        },
      },
      subject: casting.object,
    });
  }
  return copies.length === 0
    ? state
    : { ...state, pendingTriggers: [...state.pendingTriggers, ...copies] };
}

/**
 * CR 107.4f, 601.2h, 702.150a: the spell remembers the life paid for the Phyrexian mana symbols of its cost (2 life for each symbol paid that way), which Compleated reads as the
 * permanent enters. Nothing for an ability, and nothing when no Phyrexian symbol was paid with life.
 */
function withPhyrexianLife(
  state: GameState,
  casting: NonNullable<GameState['casting']>,
  life: number,
): GameState {
  const stack = state.objects[casting.object]?.stack;
  if (casting.activation !== null || life <= 0 || stack === null || stack === undefined) {
    return state;
  }
  return patchObject(state, casting.object, { stack: { ...stack, phyrexianLifePaid: life } });
}

/** Whether the permanent has a triggered ability about spells cast with its mana (`ObjectFilter.manaSpentFromSource`). */
function asksForItsMana(state: GameState, id: ObjectId): boolean {
  const obj = state.objects[id];
  return (
    obj?.zone === 'battlefield' &&
    derive(state, obj).abilities.some(
      (a) =>
        a.kind === 'triggered' && JSON.stringify(a.trigger).includes('"manaSpentFromSource":true'),
    )
  );
}

/**
 * CR 601.2h (D-183): the spell remembers the mana spent to cast it, in all and by the card types of the sources that made it ("the amount of mana
 * spent to cast it", "for each mana from an artifact source spent to cast it", D-260: "for each {S} spent to cast this spell"). `spent` has one entry for each
 * mana, the source's card types; `spentSnow` is how many of them a snow source made.
 * Nothing when no mana was spent. An activated ability keeps it too (CR 602.2b), for `manaSpentOnAbility`.
 */
function withManaSpent(
  state: GameState,
  casting: NonNullable<GameState['casting']>,
  spent: readonly (readonly string[])[],
  spentSnow: number,
  spentColors: readonly ManaColor[],
  spentSnowUnits: readonly boolean[],
  spentSources: readonly ObjectId[],
): GameState {
  const stack = state.objects[casting.object]?.stack;
  // CR 601.2h, 602.2b (Mr. House): the ability on the stack remembers the mana spent to activate it as a spell does.
  if (spent.length === 0 || stack === null || stack === undefined) {
    return state;
  }
  const fromTypes: Record<string, number> = {};
  // Cataclysmic Prospecting (CR 205.3i): "for each mana from a Desert": the source's subtypes come with its card types, and are kept apart.
  const fromSubtypes: Record<string, number> = {};
  for (const types of spent) {
    for (const type of new Set(types)) {
      const into = (CARD_TYPES as readonly string[]).includes(type) ? fromTypes : fromSubtypes;
      into[type] = (into[type] ?? 0) + 1;
    }
  }
  // "Mana produced by ~" (Tecutlan, the Searing Rift; CR 601.2h): only the sources with an ability that asks are remembered.
  const fromSources = spentSources.filter((id) => asksForItsMana(state, id));
  return patchObject(state, casting.object, {
    stack: {
      ...stack,
      manaSpent: {
        ...(fromSources.length > 0 ? { fromSources } : {}),
        total: spent.length,
        // Illusionary Mask (CR 107.3a): the mana spent on the {X} of an activated ability, one unit each, to tell which card it could pay for.
        ...(casting.activation !== null && stack.x !== null
          ? {
              units: spentColors.map((color, i) => ({ color, snow: spentSnowUnits[i] === true })),
            }
          : {}),
        fromTypes,
        ...(Object.keys(fromSubtypes).length === 0 ? {} : { fromSubtypes }),
        // D-260: the mana from a snow source (CR 107.4h); left out when there was none, so a spell that was paid without snow keeps its shape.
        ...(spentSnow > 0 ? { snow: spentSnow } : {}),
        // Issue 310 (Converge, CR 105.1): the colors of the five that the mana spent had; colorless is no color.
        colors: COLORS.filter((color) => spentColors.includes(color)),
        // CR 106.1, 601.2h (Adamant): how much mana of each of the five colors was spent; a color with none is left out, and so is the field when no colored mana was spent.
        ...(COLORS.some((color) => spentColors.includes(color))
          ? {
              byColor: Object.fromEntries(
                COLORS.map((color) => [
                  color,
                  spentColors.filter((c) => c === color).length,
                ]).filter(([, n]) => n !== 0),
              ),
            }
          : {}),
        // CR 106.1, 601.2h (Desecrate Reality): the colorless mana spent; left out when there was none, so a spell that was paid with colors only keeps its shape.
        ...(spentColors.some((color) => color === 'C')
          ? { colorless: spentColors.filter((color) => color === 'C').length }
          : {}),
      },
    },
  });
}

/** Sets `StackData.controlledAsCast` when the caster controls a permanent the filter of the face's optional reveal cost matches. */
function rememberControlledAsCast(state: GameState, seat: SeatId, id: ObjectId): GameState {
  const spell = getObject(state, id);
  if (spell.stack?.kind !== 'spell' || spell.card === null) return state;
  const reveal = faceOf(state, spell)?.additionalCosts?.find(
    (c) => c.kind === 'behold' && c.handOnly === true && c.optional === true,
  );
  if (reveal?.kind !== 'behold') return state;
  const controls = state.battlefield.some((other) => {
    const obj = getObject(state, other);
    return (
      controllerOf(state, obj) === seat &&
      matchesFilter(
        state,
        obj,
        { ...reveal.filter, zone: 'battlefield' },
        {
          controller: seat,
          source: id,
        },
      )
    );
  });
  return controls
    ? patchObject(state, id, { stack: { ...spell.stack, controlledAsCast: true } })
    : state;
}

/** CR 601.2i: the spell becomes cast; the caster receives priority (CR 117.3c). */
function finishCast(state: GameState, events: GameEvent[]): Result {
  const casting = state.casting;
  if (!casting) return fail('No cast in progress');
  // CR 601.2i, 601.2b (Orator of Ojutai): "or controlled a Dragon as you cast this spell" is read now, as the spell becomes cast, for a face with an optional reveal.
  const read = rememberControlledAsCast(state, casting.seat, casting.object);
  const obj = getObject(read, casting.object);
  let next: GameState = { ...read, casting: null, pending: null };
  // CR 700.14 (Expend), 601.2h: the mana spent on this spell joins what its caster spent on spells this turn. Only a spell: mana spent on an ability is not counted.
  const spentOnSpell = casting.activation === null ? (obj.stack?.manaSpent?.total ?? 0) : 0;
  const spentBefore = next.turnLog.manaSpentOnSpells?.[casting.seat] ?? 0;
  if (spentOnSpell > 0) {
    next = {
      ...next,
      turnLog: {
        ...next.turnLog,
        manaSpentOnSpells: {
          ...next.turnLog.manaSpentOnSpells,
          [casting.seat]: spentBefore + spentOnSpell,
        },
      },
    };
  }
  // CR 702.40a (D-129): the spell remembers how many spells were cast this turn before it (Storm counts them),
  // and now it is one of them. A copy of a spell is not cast and is not counted (CR 707.10).
  if (obj.stack !== null) {
    const before = next.seats.reduce((n, s) => n + s.spellsCastThisTurn, 0);
    // CR 601.2i (Lifestream's Blessing): "... as you cast this spell" is worked out now, as the spell becomes cast.
    const castAmount = castAmountOf(next, getObject(next, casting.object), casting.seat);
    next = patchObject(next, casting.object, {
      stack: {
        ...obj.stack,
        spellsCastBefore: before,
        ...(castAmount === undefined ? {} : { castAmount }),
      },
    });
    next = patchSeat(next, casting.seat, {
      spellsCastThisTurn: getSeat(next, casting.seat).spellsCastThisTurn + 1,
    });
    // CR 601.2i, 400.7: the record of the game's spells by name, for "if you've cast another spell named ~ this game".
    next = {
      ...next,
      spellsCastThisGame: [
        ...(next.spellsCastThisGame ?? []),
        {
          seat: casting.seat,
          name: derive(next, getObject(next, casting.object)).name,
          object: casting.object,
        },
      ],
    };
    const onceUsed =
      obj.stack.castOnce !== undefined && !isUnlimitedOnceCast(next, obj.stack.castOnce)
        ? obj.stack.castOnce
        : undefined;
    // D-444 (CR 601.2i): the card types it was cast with, for "you've cast an instant or sorcery spell this turn".
    next = {
      ...next,
      turnLog: {
        ...next.turnLog,
        // CR 601.2b (Tlincalli Hunter): "once each turn": the permanent whose alternative cost this spell was cast for has been used.
        // CR 601.2b, 601.2i (`castOnceEachTurn`): and the permanent whose "once during each of your turns, you may cast ..." this spell was cast with.
        // CR 118.9 (Tamiyo, Field Researcher's emblem): a permission with no limit records no use.
        ...(obj.stack.energyGrantOnce === undefined &&
        onceUsed === undefined &&
        obj.stack.libraryOnce === undefined
          ? {}
          : {
              oncePerTurnGrants: [
                ...(next.turnLog.oncePerTurnGrants ?? []),
                ...(obj.stack.energyGrantOnce === undefined ? [] : [obj.stack.energyGrantOnce]),
                ...(onceUsed === undefined ? [] : [onceUsed]),
                ...(obj.stack.libraryOnce === undefined ? [] : [obj.stack.libraryOnce.source]),
              ],
            }),
        castSpells: [
          ...next.turnLog.castSpells,
          {
            seat: casting.seat,
            types: derive(next, getObject(next, casting.object)).types,
            // D-646 (CR 202.3e): the mana value the spell has on the stack, with the X announced.
            manaValue: manaValueOfCost(
              derive(next, getObject(next, casting.object)).manaCost,
              getObject(next, casting.object),
            ),
            object: casting.object,
            // Quandrix Unlimited group E: the spell has an {X} in its mana cost (CR 107.3).
            ...(xSymbolCount(derive(next, getObject(next, casting.object)).manaCost ?? []) > 0
              ? { hasX: true as const }
              : {}),
            // CR 105.2, 601.2i (Zenith Chronicler): "their first multicolored spell each turn".
            ...(derive(next, getObject(next, casting.object)).colors.length > 0
              ? { colorCount: derive(next, getObject(next, casting.object)).colors.length }
              : {}),
            // CR 205.3, 601.2i (Lady Loki): "your first instant, sorcery, or Villain spell each turn".
            ...(derive(next, getObject(next, casting.object)).subtypes.length > 0
              ? { subtypes: [...derive(next, getObject(next, casting.object)).subtypes] }
              : {}),
            // CR 708.4, 601.2i (Kadena, Slinking Sorcerer): "the first face-down creature spell you cast each turn".
            ...(isFaceDown(getObject(next, casting.object)) ? { faceDown: true as const } : {}),
            // CR 700.6, 601.2i (Peri Brown): "your first historic spell each turn".
            ...(isHistoric(derive(next, getObject(next, casting.object)))
              ? { historic: true as const }
              : {}),
            // CR 700.12 (Discreet Retreat): "your first outlaw spell each turn".
            ...(isOutlaw(derive(next, getObject(next, casting.object)).subtypes)
              ? { outlaw: true as const }
              : {}),
            // Issue 159: "if you've cast a spell from a graveyard this turn".
            ...(obj.stack.castFrom === 'graveyard' ? { fromGraveyard: true as const } : {}),
            // CR 404.1, 108.3 (Sevinne, the Chronoclasm): "your first instant or sorcery spell from your graveyard each turn": a graveyard of the caster's own.
            ...(obj.stack.castFrom === 'graveyard' && obj.owner === casting.seat
              ? { fromOwnGraveyard: true as const }
              : {}),
            // Ashad, the Lone Cyberman: "the first nonlegendary artifact spell you cast each turn".
            ...(derive(next, getObject(next, casting.object)).supertypes.includes('legendary')
              ? { legendary: true as const }
              : {}),
            // Wild-Magic Sorcerer: "the first spell you cast from exile each turn".
            ...(obj.stack.castFrom === 'exile' ? { fromExile: true as const } : {}),
            // CR 601.2a (Surge of Brilliance): "from anywhere other than your hand" counts the spells without it.
            ...(obj.stack.castFrom === 'hand' ? { fromHand: true as const } : {}),
            // CR 105.2, 601.2i (First Family): the colors the spell has as it is cast.
            ...(derive(next, getObject(next, casting.object)).colors.length > 0
              ? { colors: [...derive(next, getObject(next, casting.object)).colors] }
              : {}),
            // Rain of Riches (CR 601.2h): the subtypes of the sources whose mana paid for the spell.
            ...(obj.stack.manaSpent?.fromSubtypes === undefined
              ? {}
              : { manaSubtypes: Object.keys(obj.stack.manaSpent.fromSubtypes) }),
          },
        ],
      },
    };
  }
  if (obj.stack?.castFromCommandZone && obj.card !== null) {
    const card = obj.card;
    next = {
      ...next,
      commanderCasts: { ...next.commanderCasts, [card]: (next.commanderCasts[card] ?? 0) + 1 },
    };
  }
  // Issue 121 (CR 601.2f, 702.40a, 702.85a): the effects that name this spell, "the next instant or sorcery spell you cast this turn", are used up and give it their keyword.
  next = applyNextSpellEffects(next, casting.seat, casting.object);
  // CR 118.9, 601.2i: the next spell the caster casts uses up "you may pay life rather than pay its mana cost", whether or not they paid that way.
  next = useUpNextSpellLife(next, casting.seat);
  // CR 601.2c: the spell's targets became targets as they were chosen; Ward and the like see it now.
  events.push(...becameTargetEvents(next, casting.object, casting.seat));
  // CR 700.13 (D-464): casting a spell that targets an opponent, what they control or a card in their graveyard is committing a crime.
  events.push(...crimeEvents(next, casting.object, casting.seat));
  const cast = alternativeOfStack(obj.stack);
  events.push({
    kind: 'spellCast',
    seat: casting.seat,
    object: casting.object,
    fromZone: casting.fromZone,
    commanderTax: casting.commanderTax,
    ...(casting.commanderTaxLife === undefined
      ? {}
      : { commanderTaxLife: casting.commanderTaxLife }),
    nth: getSeat(next, casting.seat).spellsCastThisTurn,
    targetCount: obj.stack?.chosenTargets.length ?? 0,
    ...(obj.stack?.viaLinkedExile === undefined
      ? {}
      : { viaLinkedExile: obj.stack.viaLinkedExile }),
    ...(obj.stack?.viaLibrary === undefined ? {} : { viaLibrary: obj.stack.viaLibrary }),
    ...(obj.stack?.kicked ? { kicked: true as const } : {}),
    ...(obj.stack?.kicks === undefined ? {} : { kicks: obj.stack.kicks }),
    ...(obj.stack?.replicated === undefined ? {} : { replicas: obj.stack.replicated }),
    ...(obj.stack?.boughtBack === true ? { boughtBack: true as const } : {}),
    ...(obj.stack?.offspringPaid === true ? { offspring: true as const } : {}),
    ...(obj.stack?.giftTo === undefined ? {} : { gift: obj.stack.giftTo }),
    ...(cast === undefined ? {} : { alternative: cast }),
    ...(obj.face !== 0 ? { face: obj.face } : {}),
    ...(obj.stack?.x == null ? {} : { x: obj.stack.x }),
    ...(obj.stack?.suspended === true ? { suspended: true as const } : {}),
    ...(spentOnSpell > 0
      ? { expend: { before: spentBefore, after: spentBefore + spentOnSpell } }
      : {}),
  });
  // CR 603.12 (The Fourth Doctor): "When you do, create a Food token", on top of the spell.
  if (obj.stack?.libraryOnce !== undefined) {
    next = libraryOnceTriggers(next, casting.seat, obj.stack.libraryOnce);
  }
  next = { ...next, turn: { ...next.turn, passedInSuccession: [] } };
  // CR 608.2g: a spell cast during resolution is the topmost object of the stack and no player receives
  // priority: the resolution goes on (rules/cascade-cast.ts hands it back), and what this cast triggered goes
  // on the stack once the resolution is over (CR 603.3).
  if (casting.duringResolution === true) return ok(next, events);
  const granted = grantPriority(next, casting.seat, events);
  return ok(granted.state, [...events, ...granted.events]);
}

/** Cancelling before payment completes restores the state from before the cast (A3, CR 733). */
export function cancelCast(state: GameState): Result {
  const casting = state.casting;
  if (!casting) return fail('No cast to cancel');
  // The snapshot restores the game, not the action log: the casting actions and this cancel were
  // all applied, so `actionCount` (the length of the log) keeps counting them.
  return ok({ ...casting.snapshot, actionCount: state.actionCount });
}

/** CR 601.3 (Galea, Kindler of Hope): the `viaLibrary` field of a spell cast from the top of the library: the permanent whose permission it is cast with. */
function libraryViaField(
  state: GameState,
  seat: SeatId,
  obj: GameObject,
): { readonly viaLibrary: ObjectId } | Record<string, never> {
  const permission = libraryCastPermission(state, seat, obj);
  return permission === null ? {} : { viaLibrary: permission.source };
}
