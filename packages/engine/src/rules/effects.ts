/**
 * The interpreter: executes the effects of a resolving spell or ability (CR 608.2). One
 * instruction at a time, so the engine can stop for a decision (CR 903.9b) and resume.
 *
 * It implements exactly the effect kinds in SUPPORTED_FEATURES. There is no "not implemented"
 * path: a card using any other kind is rejected by validateCard before it can be supported.
 */

import type {
  CountersAmount,
  Effect,
  EntryCounter,
  ManaAbility,
  ObjectFilter,
  ObjectRef,
  ObjectSelector,
  Trigger,
  Zone,
} from '../ast/types';
import { isManaOfTargetValue } from '../ast/validate-later';
import {
  BASIC_LAND_TYPES,
  type CardType,
  COLORS,
  type Color,
  NONBASIC_LAND_TYPES,
  PERMANENT_TYPES,
} from '../characteristics';
import { CREATURE_TYPES } from '../data/creature-types';
import { PLANESWALKER_TYPES } from '../data/planeswalker-types';
import type { ObjectId, SeatId } from '../ids';
import { shuffle } from '../rng';
import type { GameEvent } from '../state/events';
import {
  allocateTimestamp,
  getObject,
  getSeat,
  objectsInZone,
  opponentsOf,
  patchObject,
  patchSeat,
  playerToLeftOf,
  playerToRightOf,
  seatsInOrder,
  setSeat,
  turnOrderRank,
} from '../state/ops';
import type {
  AddedPhase,
  ChosenTarget,
  GameState,
  Instruction,
  PhaseId,
  ResolutionContext,
  ThisWayCounts,
  TriggeredAbility,
} from '../state/types';
import { runSplitExiled, startSplit } from './activation-exile';
import { runAmass } from './amass';
import { playerStatOf } from './amounts';
import { runAnyOpponentMay, runRevealTopAnyOpponentMay } from './any-opponent-may';
import { runArrange, runArrangeMoved, runPutOnTop } from './arrange';
import { runAssignControl } from './assign-control';
import { runAssimilate } from './assimilate';
import { attachEntered, attachObject, attachToPlayer, canEnchantPlayer, unattach } from './attach';
import {
  asksAsAttached,
  attachInstructions,
  keepAttachedChoice,
  runAttachNow,
  withAttachQuestions,
} from './attach-as-choose';
import { couldHost, runChooseAttach } from './attach-choice';
import { pickRandom, runAttackRandomOpponent } from './attack-random-opponent';
import { entryAttachment, runAuraEntry, withAsAuraEntries, withAuraEntries } from './aura-entry';
import { runBecomeAura } from './become-aura';
import { runBehold } from './behold';
import { blightCandidates } from './blight-candidates';
import { runBlight } from './blight-effect';
import { runBolster } from './bolster';
import { runBottomRevealed } from './bottom-revealed';
import { copyCardsAndCast } from './card-copy';
import { changeTargetInstructions } from './change-source';
import { runOpponentChoosesCard, startOpponentChoosesCard } from './choose-aside';
import { bakeChosenKind, bakeChosenRemoval, runChooseCounterKind } from './choose-counter-kind';
import { runChooseEach } from './choose-each';
import { runChooseNumber } from './choose-number';
import { runChooseOne } from './choose-one';
import { askBeforeEffect, opponentOf, runChooseOpponent } from './choose-opponent';
import { ownedCardNames } from './chosen';
import { newClash, runClash } from './clash';
import { flipCoinReplaced } from './coin-flip';
import { enterCombatAttacking } from './combat-enter';
import { evaluateCondition } from './conditions';
import { conniveInstruction, runConniveNext } from './connive';
import {
  runAttackOnlyNearest,
  runBecomeCopy,
  runBlockTaxThisTurn,
  runCantAttackPlaneswalkers,
  runCantBeBlockedByPlayer,
  runContinuous,
  runCreaturesCantAttackYou,
  runDoubleTokens,
  runEntersTappedGroup,
  runLimitBlockers,
  runRedirectOpponentTokens,
  runRequireAttack,
  runRequireAttackSource,
  runRequireBlockOf,
  runRequireObjectsAttackPlayer,
  runRequireObjectsAttackSource,
  runRestrictGroup,
} from './continuous';
import { controllerOf } from './control';
import { runControlBlocks } from './control-blocks';
import {
  runExchangeControl,
  runExchangeControlOfAll,
  runGainControl,
  runReturnControl,
  runRotateControl,
} from './control-effects';
import { valuesToCopy } from './copiable';
import { runCopyFromCards, startCopyFromCards } from './copy-card';
import { alsoOnFlip } from './copy-exceptions';
import { copiedSpell, copyInstructions, grantKeywordsToSpells } from './copy-source';
import { counterBonuses, counterCountOn } from './counter-bonus';
import { bakeCounterKind, counterKindScope } from './counter-kinds';
import { counterRemovalLocked } from './counter-lock';
import { runCounterPick } from './counter-pick';
import { blocks, counterBlocked, counterBlockers } from './counter-prevention';
import { putCountersOn } from './counter-put';
import { asOneEvent, putsTogether } from './counter-together';
import { creatureCardNames } from './creature-card-names';
import { runCreaturePiles, startCreaturePiles } from './creature-piles';
import {
  asking,
  runDealDamage,
  runDealDamageFromEach,
  runDealDamageToController,
  runDealDamageToSelf,
  runDealDividedDamage,
} from './damage-effects';
import { runMultiplyDamageThisTurn, runMultiplyDamageToPlayer } from './damage-multiplier';
import { runDoubleNextCombatDamage } from './damage-once';
import { askingFlow, type OrderFlow, quietFlow } from './damage-order';
import { defendingPlayerOf } from './defending';
import { derive } from './derive';
import { UNEARTH_EXILE_ABILITY } from './derive-alt';
import { commanderManaValues } from './derive-count';
import { logDestroyed } from './destroy-log';
import { settleDestruction } from './destroy-replacement';
import { runDistributeCounters } from './distribute-among';
import { runDraw } from './draw';
import { runDrawUpTo } from './draw-up-to';
import { runVenture } from './dungeon';
import {
  amountOf,
  gainLifeOf,
  hasBackFace,
  loseLifeOf,
  moveInstructions,
  moving,
  shuffleLibrary,
  tokenDefinitionOf,
  withReplacers,
} from './effect-support';
import { createEmblem, rememberInEmblems } from './emblem';
import { runEmpowerJace } from './empower';
import { requireAttackingPlayer } from './encore';
import { beginEndingCombat } from './end-combat-phase';
import { beginEndingTurn } from './end-turn';
import { runEndure } from './endure';
import { gainEnergy, loseEnergy } from './energy';
import { enterAsAura } from './enter-as-aura';
import { enterAsCreature } from './enter-as-creature';
import { runEnterAttacking } from './enter-attacking';
import { enterCombatBlocking, runEnterBlocking } from './enter-blocking';
import { auraTokenCanEnterAttached, runEnterToken } from './enter-token';
import { runGrantEntersWithCounters } from './enters-group';
import { runGainEscape, runGainEscapeFromManaCost } from './escape-grant';
import { runExchangeLifeWithPt } from './exchange-life';
import { runExchangePower } from './exchange-power';
import { runExileAnyNumber } from './exile-any-number';
import { markExileOnResolve } from './exile-on-resolve';
import { runExilePileManifest } from './exile-pile-manifest';
import { runExilePileShuffleBack } from './exile-pile-shuffle';
import { runExilePiles, startExilePiles } from './exile-piles';
import { runExileRandomFromHand } from './exile-random-hand';
import { startExileThenReveal } from './exile-reveal-until';
import { runExileTopOrTake } from './exile-top-or-take';
import { runExileUntilFound } from './exile-until-found';
import { markExiledBy } from './exiled-by';
import { runExplore } from './explore';
import { fightOnce, isFightingCreature, runFightPairs } from './fight';
import {
  runGainFlashbackFromManaCost,
  runGainFlashbackToTarget,
  runGainUnearth,
} from './flashback-grant';
import { runFlickerWithAuras } from './flicker-auras';
import { runFlip } from './flip-effect';
import { runMayCastEachType } from './free-cast-effect';
import { runEndGoad, runGoad } from './goad';
import { landCardsToGraveyard } from './graveyard-lands';
import { runGraveyardPair, startGraveyardPair } from './graveyard-pair';
import { runGraveyardUpkeep } from './graveyard-upkeep';
import { runHandCards, startHandCards } from './hand-cards';
import {
  exchangeHandWithLibraryTop,
  runExchangeTopCards,
  runOrderReturnedCards,
} from './hand-library-swap';
import { runHeldByCounter } from './held-by-counter';
import { hideawayFields, mayLookAtExiled } from './hideaway-look';
import { bakeStillExiled, runExileTop, runMayPlay } from './impulse';
import { takeInitiative } from './initiative';
import { runGrantInstantSpeedLoyalty } from './instant-loyalty';
import { runGainJumpStart } from './jump-start-grant';
import { layoutParts } from './layouts';
import { runGrantPlayFromLibraryTop } from './library-top-grant';
import {
  costWithAmounts,
  costWithHandSizeX,
  lifeAmountFor,
  millAmountFor,
  ownCountDraws,
  resolveMayPayCost,
} from './life-amounts';
import { runLookSplit } from './look-split';
import { runLookTake } from './look-take';
import { loseTheGame } from './lose-game';
import { runLoseLifeManaValue } from './lose-life-mana-value';
import { spendRestrictionOf } from './mana-outcomes';
import { manaValueOfCost } from './mana-value';
import { runManifest, runPutTopFaceDown } from './manifest';
import { unmaskBeforeTap } from './masked';
import { topCardToBin } from './may-bin';
import {
  runGainActivatedAbilitiesOf,
  runMayCast,
  runMayCastHandFree,
  runMayCastOneMilled,
  runMayCastSpells,
  runPaidReflexive,
  runReflexive,
} from './may-effects';
import { runMeld } from './meld';
import { successorsOf } from './melded';
import { millCards } from './mill';
import { millOfferImpossible } from './mill-offer';
import { runMiracleReveal } from './miracle';
import { becomeMonarch } from './monarch';
import { cardCandidates, fixedLimit, isCardZoneChoice, runChooseMove } from './move-choice';
import { runMoveCounters } from './move-counters';
import { runMyriad } from './myriad';
import { nextMainStep, nextMainStepThisTurn } from './next-main';
import { runNextSpellModifier } from './next-spell';
import { runNextSpellPayLife } from './next-spell-life';
import { runOpponentsChoose, startOpponentsChoose } from './opponents-choose';
import { sparedFromOwnTrigger } from './own-trigger-ban';
import { runArrangeOwnerPlaced, runOwnerLibraryChoice } from './owner-library-choice';
import { partyInstruction, runChooseParty } from './party-choice';
import { runPayLifeOrPutOnTop } from './pay-or-top';
import { runPermanentPiles, startPermanentPiles } from './permanent-piles';
import { phaseInObjects, phaseOut } from './phasing';
import { runPileSeparate, startMovedPileSeparate, startPileSeparate } from './pile-separate';
import { runYouCantAttackPlayers, runYouCantSacrifice } from './player-bans';
import { grantExilePlay } from './player-control';
import { giveExperienceCounters, givePoisonCounters } from './player-counters';
import { runGrantCastAsThoughFlash } from './player-flash';
import { runGrantPlayerHexproof } from './player-hexproof';
import {
  runNoMaxHandSizeUntilNextTurn,
  runPlayerCantCast,
  runPlayerCantGainLife,
  runPlayerCantLose,
  runPlayerDamageLifeFloor,
  runPlayerKeepsUnspentMana,
  runPlayerLock,
  runPlayerProtectionFromChosen,
  runPlayerProtectionFromChosenColor,
} from './player-lock';
import { runGrantPlayerManaAbility } from './player-mana';
import { runBecomePlotted } from './plot-effect';
import { runPopulate } from './populate';
import { becomePrepared, prepareCardOf } from './prepare';
import { runPreventDamage } from './prevention';
import { runProliferate } from './proliferate';
import { proliferateTimes } from './proliferate-replacement';
import {
  givesProtectionOfCardTypeChoice,
  givesProtectionOfChoice,
  runProtectionCardType,
  runProtectionColor,
} from './protection-choice';
import { runProtectionFromPlayer } from './protection-from-player';
import { gainRadCounters, loseRadCounters, radiate, radOf } from './rad';
import { runRedirectDamageTo } from './redirect-effect';
import { runRedistributeLife, startRedistribute } from './redistribute-life';
import { runRegenerate } from './regenerate';
import { runRemoveFromCombat } from './remove-from-combat';
import { runReplaceEnchant } from './replace-enchant';
import { reselectAttackInstructions, runReselectAttack } from './reselect-attack';
import { canBeCountered, hasRestriction } from './restrictions';
import { newReturnUnlessDraw, runReturnUnlessDraw } from './return-unless-draw';
import { runRevealPayLife, runRevealTopPayLife } from './reveal-pay-life';
import { runRevealRandomFromHand } from './reveal-random-hand';
import { runRevealTop } from './reveal-top';
import { runRevealTopBranches } from './reveal-top-branches';
import { runRevealTopCard } from './reveal-top-card';
import { runRevealTopDuel } from './reveal-top-duel';
import { runRevealUntil } from './reveal-until';
import { runRingTempts } from './ring';
import { rollDice, rollDie } from './roll-die';
import { runEachPlayerRollsBarHighest } from './roll-off';
import {
  controlledCandidates,
  sacrificeCandidates,
  sacrificePermanent,
  tapCandidates,
} from './sacrifice';
import { runChooseSacrifice, sacrificeInstructions } from './sacrifice-choice';
import { runDiscard, runSearch } from './search';
import { rememberSecretChoice, secretChoiceOf } from './secret-choice';
import { runSecretNumberGuess } from './secret-number';
import { runSecretNumbers, secretNumbersInstruction } from './secret-numbers';
import { runBlockSameSector } from './sector-block';
import {
  apnapOrder,
  countMatching,
  matchesFilter,
  powerOfObject,
  resolveObjects,
  resolvePlayers,
  type SelectContext,
} from './select';
import { runShareKeywords } from './share-keywords';
import { shuffleSelfAndBlocked } from './shuffle-blocked';
import { runWarpReveal, startShuffleOwned } from './shuffle-owned';
import { runShuffledRevealUntil, startShuffleOwnedUntil } from './shuffle-owned-until';
import { recordTogether } from './simultaneous';
import { runPair } from './soulbond';
import { objectOrLki, sourceInfo } from './source-info';
import { runSpare, startSpare } from './spare';
import { increaseSpeed } from './speed';
import { runPlayerSpellsCostLess } from './spell-discount';
import { runSpellEntersWithCounters } from './spell-enters-counters';
import { done, type StepOutcome } from './step-outcome';
import { runSuspect } from './suspect';
import { hasSuspendAbility } from './suspended-cards';
import { runChooseTap } from './tap-choice';
import { runExchangeTextBoxes } from './text-exchange';
import { TIME_COUNTER } from './time-counter';
import { runChangeChosenCounter, runRemoveSuspendedTime, runTimeTravel } from './time-travel';
import { makeSettled } from './token-batch';
import type { TokenBatch } from './token-replacement';
import { runTransform } from './transform';
import { addTurnControl } from './turn-control';
import { runTurnFaceDown } from './turn-face-down';
import { runTurnFaceUp } from './turn-face-up';
import { reverseTurnOrder } from './turn-order';
import { runTurnUpAttach } from './turn-up-attach';
import { runTurnUpCopy } from './turn-up-copy';
import { untapPermanent } from './untap';
import { runVillainFace, runVillainousChoice } from './villainous';
import { runVote } from './vote';
import { winTheGame } from './win-game';
import { moveObject } from './zones';

/** The counter Cumulative upkeep puts on the permanent (CR 702.24a). */
export const AGE_COUNTER = 'age';

/** The instruction offered by a `playersMay` whose effect is "do this, and if you did, ...": the first of the two, null for any other shape. */
function offerThenIfDone(effect: Effect): Effect | null {
  if (effect.kind !== 'sequence' || effect.effects.length !== 2) return null;
  const [first, second] = effect.effects;
  return second?.kind === 'conditional' && second.condition.kind === 'didPrevious'
    ? (first ?? null)
    : null;
}

/** Every instruction but the "unless pays" ones, Cascade, castExiled, copySpell and changeTarget, which the stack runs (rules/stack.ts). */
export type EffectInstruction = Exclude<
  Instruction,
  | { kind: 'counterUnlessPays' }
  | { kind: 'unlessPays' }
  | { kind: 'cascade' }
  | { kind: 'payAmount' }
  | { kind: 'payTogether' }
  | { kind: 'castExiled' }
  | { kind: 'copySpell' }
  | { kind: 'changeTarget' }
  | { kind: 'chooseNewTargets' }
  | { kind: 'castFree' }
  | { kind: 'castCard' }
  | { kind: 'chooseStandIn' }
>;

export function runInstruction(
  state: GameState,
  res: ResolutionContext,
  instruction: EffectInstruction,
  targets: readonly ChosenTarget[],
): StepOutcome {
  // D-191: the answers given so far to the replacement questions of the damage this instruction deals (rules/damage-effects.ts).
  const flow = askingFlow(res.damageAnswers);
  // CR 608.2d, 801.5b: "an opponent separates ...": with more than one opponent left, the controller is asked which one before the effect starts.
  if (instruction.kind === 'chooseOpponent') return runChooseOpponent(state, res, instruction);
  // CR 701.49, 309.5: a player ventures into a dungeon (rules/dungeon.ts).
  if (instruction.kind === 'venture') return runVenture(state, res, instruction);
  // CR 701.20a, 119.4 (Protection Racket): one turn of "repeat the following process for each opponent" (rules/reveal-pay-life.ts).
  if (instruction.kind === 'revealPayLife') return runRevealPayLife(state, res, instruction);
  if (instruction.kind === 'anyOpponentMay') return runAnyOpponentMay(state, res, instruction);
  if (instruction.kind === 'effect') {
    const asked = askBeforeEffect(state, res, instruction);
    if (asked !== null) return asked;
  }
  if (instruction.kind === 'choosePlayer') {
    // CR 608.2d, 119.1 (The Black Gate): the controller of the effect chooses among the players with the most life; with one candidate nothing is asked.
    // "Secretly choose an opponent" (Stalking Leonin): the answer is kept on the permanent, hidden from the other players (`rules/secret-choice.ts`).
    if (instruction.chosen !== null) {
      if (instruction.remember === true) {
        // CR 607.2d (Triarch Stalker): the permanent keeps the player chosen, replacing an earlier choice; one that left the battlefield keeps nothing (CR 400.7).
        const kept = state.objects[res.source];
        return kept === undefined || kept.zone !== 'battlefield'
          ? done(state)
          : done(
              patchObject(state, res.source, {
                chosen: { ...kept.chosen, player: instruction.chosen },
              }),
            );
      }
      return instruction.secret === true
        ? rememberSecretChoice(state, res, instruction.chosen)
        : done(state);
    }
    const alive = Object.keys(state.seats)
      .map(Number)
      .filter((seat) => !getSeat(state, seat).hasLost);
    // CR 102.2 (Slithermuse): "choose an opponent" is any opponent of the controller still in the game; "the most life" (The Black Gate) the players with the greatest life total.
    const top = Math.max(...alive.map((seat) => getSeat(state, seat).life));
    const candidates =
      instruction.among === 'opponent'
        ? opponentsOf(state, res.controller)
            .filter((seat) => !getSeat(state, seat).hasLost)
            // CR 608.2d (Boreas Charger): "an opponent who controls more lands than you".
            .filter(
              (seat) =>
                instruction.moreThanYou === undefined ||
                playerStatOf(state, seat, instruction.moreThanYou) >
                  playerStatOf(state, res.controller, instruction.moreThanYou),
            )
        : instruction.among === 'opponentMostLife'
          ? opponentsOf(state, res.controller)
              .filter((seat) => !getSeat(state, seat).hasLost)
              .filter(
                (seat, _, all) =>
                  getSeat(state, seat).life ===
                  Math.max(...all.map((other) => getSeat(state, other).life)),
              )
          : instruction.among === 'player'
            ? alive // "choose a player at random" (Wildfire Devils): any player still in the game, the controller too
            : alive.filter((seat) => getSeat(state, seat).life === top);
    // No opponent qualifies: nobody is chosen and the instruction is over (what reads "that player" reads nobody).
    if (candidates.length === 0) return done(state);
    const [only] = candidates;
    if (only !== undefined && candidates.length === 1) {
      return { ...done(state), front: [{ ...instruction, chosen: only }] };
    }
    // CR 701.13, 102.2 (Vial Smasher the Fierce): "choose an opponent at random": the seeded generator picks one, nobody is asked.
    if (instruction.random === true && candidates.length > 1) {
      const [picked, rng] = pickRandom(candidates, state.rng);
      return { ...done({ ...state, rng }), front: [{ ...instruction, chosen: picked }] };
    }
    const info = sourceInfo(state, res.source);
    return {
      state,
      events: [],
      front: [],
      needs: {
        kind: 'chooseOption',
        seat: res.controller,
        purpose: 'playerChoice',
        options: candidates.map((seat) => `seat:${seat}`),
        source: res.object,
        sourceName: info?.name ?? '',
        sourceOracleText: info?.oracleText ?? '',
      },
    };
  }
  if (instruction.kind === 'chooseCommanderValue') {
    // CR 903.3, 108.3, 608.2d (Stinging Study): the controller chooses one of the mana values their commanders in the zones have; with one value (or none) nothing is asked.
    if (instruction.chosen !== null) return done(state);
    const values = [...new Set(commanderManaValues(state, res.controller, instruction.zones))].sort(
      (a, b) => a - b,
    );
    const [only] = values;
    if (values.length <= 1) {
      return { ...done(state), front: [{ ...instruction, chosen: only ?? 0 }] };
    }
    const info = sourceInfo(state, res.source);
    return {
      state,
      events: [],
      front: [],
      needs: {
        kind: 'chooseOption',
        seat: res.controller,
        purpose: 'resolvingValue',
        options: values.map(String),
        source: res.object,
        sourceName: info?.name ?? '',
        sourceOracleText: info?.oracleText ?? '',
      },
    };
  }
  if (instruction.kind === 'chooseColor') {
    // CR 105.1, 608.2d (Oona, Queen of the Fae): the controller chooses one of the five colors as the effect resolves; the answer is kept for what comes after it.
    if (instruction.chosen !== null) return done(state);
    const info = sourceInfo(state, res.source);
    return {
      state,
      events: [],
      front: [],
      needs: {
        kind: 'chooseOption',
        seat: instruction.seat ?? res.controller,
        purpose: 'resolvingColor',
        options: COLORS,
        source: res.object,
        sourceName: info?.name ?? '',
        sourceOracleText: info?.oracleText ?? '',
      },
    };
  }
  if (instruction.kind === 'exileTopOrTake') return runExileTopOrTake(state, res, instruction);
  if (instruction.kind === 'exchangeTopCards') return runExchangeTopCards(state, res);
  if (instruction.kind === 'secretNumbers') return runSecretNumbers(state, res, instruction);
  if (instruction.kind === 'orderReturnedCards') {
    return runOrderReturnedCards(state, res, instruction);
  }
  if (instruction.kind === 'chooseCardName') {
    // CR 201.4, 608.2d (Predict, Conundrum Sphinx): the player names a card; the options are only suggestions, the names of the cards the chooser owns (`ownedCardNames`).
    if (instruction.chosen !== null) return done(state);
    const info = sourceInfo(state, res.source);
    return {
      state,
      events: [],
      front: [],
      needs: {
        kind: 'chooseOption',
        seat: instruction.seat,
        purpose: 'resolvingCardName',
        options:
          instruction.creature === true
            ? creatureCardNames(state, instruction.seat)
            : ownedCardNames(state, instruction.seat),
        source: res.object,
        sourceName: info?.name ?? '',
        sourceOracleText: info?.oracleText ?? '',
      },
    };
  }
  if (instruction.kind === 'chooseCounterKind') {
    // CR 122.1, 608.2d (Aven Courier, Contractual Safeguard, Crystalline Giant): the kind of counter is chosen as the effect resolves (rules/choose-counter-kind.ts).
    return runChooseCounterKind(state, res, instruction, contextOf(state, res), targets);
  }
  if (instruction.kind === 'chooseCreatureType') {
    if (instruction.chosen !== null) return done(state);
    const info = sourceInfo(state, res.source);
    return {
      state,
      events: [],
      front: [],
      needs: {
        kind: 'chooseOption',
        seat: instruction.seat ?? res.controller,
        purpose: instruction.permanentType === true ? 'resolvingCardType' : 'creatureType',
        options:
          instruction.permanentType === true
            ? PERMANENT_TYPES
            : instruction.basicLandType === true
              ? Object.keys(BASIC_LAND_TYPES)
              : instruction.landType !== undefined
                ? NONBASIC_LAND_TYPES
                : instruction.planeswalker === true
                  ? PLANESWALKER_TYPES
                  : CREATURE_TYPES,
        source: res.object,
        sourceName: info?.name ?? '',
        sourceOracleText: info?.oracleText ?? '',
      },
    };
  }
  if (instruction.kind === 'chooseObjects') {
    if (instruction.chosen !== null) return done(state);
    // CR 701.38a (`perVote`): the filter is read for the voter, who is "you" in it.
    const read =
      instruction.asVoter === undefined && instruction.asChooser !== true
        ? contextOf(state, res)
        : { ...contextOf(state, res), controller: instruction.seat ?? res.controller };
    // CR 108.3: "another creature they own": the owner the filter names is read now.
    const readFor =
      instruction.filter.owner === undefined
        ? read
        : { ...read, owners: resolvePlayers(state, instruction.filter.owner, read, []) };
    // CR 608.2c (Ripples of Potential): "permanents you control that had a counter put on them this way": only the permanents the effect before it produced (`moved`).
    // Benthic Anomaly (CR 608.2d): "one of those creatures": only the permanents an earlier choice of this resolution remembered under the id.
    const among =
      instruction.fromMoved === true
        ? new Set((res.lastMoved ?? []).filter((id) => state.objects[id]?.zone === 'battlefield'))
        : instruction.fromChosen !== undefined
          ? new Set(contextOf(state, res).chosenObjects?.[instruction.fromChosen] ?? [])
          : instruction.fromTargetObjects !== undefined
            ? // CR 608.2d (Change of Plans): "any number of them": only the targets that are still on the battlefield.
              new Set(
                instruction.fromTargetObjects.filter(
                  (id) => state.objects[id]?.zone === 'battlefield',
                ),
              )
            : null;
    // CR 609.7a (Deflecting Palm): "a source of your choice" is a permanent or a spell on the stack, the filter read in the zone each is in.
    const zones: readonly Zone[] =
      instruction.damageSource === true
        ? ['battlefield', 'stack']
        : [instruction.filter.zone ?? 'battlefield'];
    const candidates = zones
      .flatMap((zone) => objectsInZone(state, zone))
      .filter(
        (id) =>
          (among === null || among.has(id)) &&
          // CR 608.2c (Fortunate Few): "that hasn't been chosen this way".
          !(
            instruction.unchosen === true &&
            instruction.joined?.first !== true &&
            res.chosenObjects?.[instruction.id]?.includes(id) === true
          ) &&
          matchesFilter(
            state,
            getObject(state, id),
            instruction.damageSource === true
              ? { ...instruction.filter, zone: getObject(state, id).zone }
              : instruction.filter,
            readFor,
          ) &&
          // CR 101.4 (`perChoice`): only what the player who chose controls.
          (instruction.ofPlayer === undefined ||
            (instruction.ofPlayer.owned === true
              ? getObject(state, id).owner
              : controllerOf(state, getObject(state, id))) === instruction.ofPlayer.seat) &&
          (instruction.hostsSource !== true || couldHost(state, res.source, id)),
      );
    if (candidates.length === 0) return { ...done(state), front: [{ ...instruction, chosen: [] }] };
    // CR 701.13 (The Nipton Lottery): "choose a creature at random": the game's seeded generator picks, nobody is asked and nothing is targeted.
    if (instruction.atRandom === true) {
      const [shuffled, rng] = shuffle(candidates, state.rng);
      return {
        ...done({ ...state, rng }),
        front: [{ ...instruction, chosen: shuffled.slice(0, instruction.count) }],
      };
    }
    // CR 208.1, 608.2d (Sigarda's Vanguard, Celestial Judgment): "with different powers": the power of each candidate as it is now, which the answer may not repeat. With `exactly`
    // ("For each different power ... choose a creature with that power") one creature of every power the candidates have is chosen.
    const powers: Record<ObjectId, number> | null =
      instruction.differentPowers === true
        ? Object.fromEntries(
            candidates.map((id) => [id, powerOfObject(state, id) ?? Number.MIN_SAFE_INTEGER]),
          )
        : null;
    const powerKinds = powers === null ? 0 : new Set(Object.values(powers)).size;
    if (powers !== null && instruction.exactly === true && powerKinds === candidates.length) {
      // Every candidate has a power of its own: all of them are chosen, nobody is asked.
      return { ...done(state), front: [{ ...instruction, chosen: candidates }] };
    }
    const max =
      powers !== null && instruction.exactly === true
        ? powerKinds
        : instruction.anyNumber === true
          ? candidates.length
          : Math.min(instruction.count, candidates.length);
    // CR 608.2d (Kathril, Aspect Warper): a player who must choose `count` permanents and has no more than that many to choose from has no choice to make: with `automatic` the engine
    // chooses them and says so (as for a sacrifice), so that a creature chosen once for each of eleven keywords is not eleven questions with one answer.
    if (instruction.automatic === true && candidates.length <= instruction.count) {
      return {
        ...done(state, [
          {
            kind: 'permanentsChosen',
            seat: instruction.seat ?? res.controller,
            source: res.object,
            objects: candidates,
            purpose: 'effect',
            automatic: true,
          },
        ]),
        front: [{ ...instruction, chosen: candidates }],
      };
    }
    return {
      state,
      events: [],
      front: [],
      needs: {
        kind: 'choosePermanent',
        seat: instruction.seat ?? res.controller,
        source: res.object,
        purpose: 'effect',
        // The permanent being attached, for the players and the agent to read (CR 701.3).
        ...(instruction.hostsSource === true && res.source !== null ? { subject: res.source } : {}),
        min: instruction.exactly === true ? max : 0,
        max,
        legal: candidates,
        ...(powers === null ? {} : { distinctPowers: powers }),
        ...(instruction.ofPlayer?.owned === true ? { gainsControl: true as const } : {}),
        // CR 201.2 (Battle for Bretagard): "with different names": the names the answer may not repeat.
        ...(instruction.differentNames === true
          ? {
              distinctNames: Object.fromEntries(
                candidates.map((id) => [id, derive(state, getObject(state, id)).name]),
              ),
            }
          : {}),
      },
    };
  }
  if (instruction.kind === 'sacrifice') {
    // CR 701.21a: only a permanent its controller still controls can be sacrificed. One that
    // already left (an earlier instruction moved it) is skipped (CR 608.2c).
    const r = sacrificePermanent(
      state,
      instruction.object,
      instruction.seat ?? res.controller,
      instruction.lkiRecorded === true,
    );
    // CR 702.110b (Exploit): the creature exploits a creature as its controller sacrifices one; the event comes before the move, so a creature that sacrificed itself is still on the
    // battlefield when the triggers of these events are read.
    const exploited: GameEvent[] =
      r === null || instruction.exploiter === undefined
        ? []
        : [
            {
              kind: 'exploited',
              seat: instruction.seat ?? res.controller,
              creature: instruction.exploiter,
              sacrificed: instruction.object,
            },
          ];
    // D-131: "for each creature sacrificed this way" counts the permanents that were sacrificed.
    return r === null
      ? done(state)
      : {
          ...done(r.state, [...exploited, ...r.events]),
          thisWay: {
            sacrificed: 1,
            sacrificedOwn: (instruction.seat ?? res.controller) === res.controller ? 1 : 0,
            // CR 701.21a, 113.7a: the land is what it was as it was sacrificed (its last-known information), counted for the player who sacrificed it.
            ...(sacrificedLand(state, r.state, instruction.object)
              ? { sacrificedLandsBy: { [instruction.seat ?? res.controller]: 1 } }
              : {}),
            // CR 701.21, 608.2c (Eumidian Wastewaker): "for each land card put into a graveyard this way".
            ...(landCardsToGraveyard(r.state, r.events) > 0 ? { landCardsToGraveyard: 1 } : {}),
          },
          performed: 1,
          sacrificed: [instruction.object],
        };
  }
  if (instruction.kind === 'fightPairs') return runFightPairs(state, res, instruction, flow);
  if (instruction.kind === 'chooseSacrifice') return runChooseSacrifice(state, res, instruction);
  if (instruction.kind === 'chooseParty') return runChooseParty(state, res, instruction);
  if (instruction.kind === 'chooseMove') return runChooseMove(state, res, instruction);
  if (instruction.kind === 'chooseTap') return runChooseTap(state, res, instruction);
  if (instruction.kind === 'chooseAttach') return runChooseAttach(state, res, instruction);
  if (instruction.kind === 'attachNow') return runAttachNow(state, instruction);
  if (instruction.kind === 'turnUpAttach') return runTurnUpAttach(state, res, instruction);
  if (instruction.kind === 'turnUpCopy') return runTurnUpCopy(state, res, instruction);
  if (instruction.kind === 'chooseEach') return runChooseEach(state, res, instruction);
  if (instruction.kind === 'warpReveal') return runWarpReveal(state, res, instruction);
  if (instruction.kind === 'shuffledRevealUntil') {
    return runShuffledRevealUntil(state, res, instruction);
  }
  if (instruction.kind === 'proliferate') return runProliferate(state, res, instruction, flow);
  if (instruction.kind === 'timeTravel') return runTimeTravel(state, res, instruction);
  if (instruction.kind === 'removeSuspendedTime') {
    return runRemoveSuspendedTime(state, res, instruction);
  }
  if (instruction.kind === 'changeChosenCounter') {
    return runChangeChosenCounter(state, res, instruction);
  }
  if (instruction.kind === 'auraEntry') return runAuraEntry(state, res, instruction);
  if (instruction.kind === 'reselectAttack') return runReselectAttack(state, res, instruction);
  if (instruction.kind === 'assignControl') return runAssignControl(state, res, instruction);
  if (instruction.kind === 'redistributeLife') {
    return runRedistributeLife(state, res, instruction, flow);
  }
  if (instruction.kind === 'clash') return runClash(state, res, instruction);
  if (instruction.kind === 'returnUnlessDraw') return runReturnUnlessDraw(state, res, instruction);
  if (instruction.kind === 'chooseOne') return runChooseOne(state, res, instruction);
  if (instruction.kind === 'villainFace') return runVillainFace(state, instruction);
  if (instruction.kind === 'protectionColor') {
    return runProtectionColor(state, res, instruction, contextOf(state, res), targets);
  }
  if (instruction.kind === 'protectionCardType') {
    return runProtectionCardType(state, res, instruction, contextOf(state, res), targets);
  }
  if (instruction.kind === 'vote') return runVote(state, res, instruction);
  if (instruction.kind === 'secretNumberGuess') {
    return runSecretNumberGuess(state, res, instruction);
  }
  if (instruction.kind === 'ringTempts') return runRingTempts(state, res, instruction);
  if (instruction.kind === 'pair') return runPair(state, res, instruction);
  if (instruction.kind === 'empowerJace') return runEmpowerJace(state, res, instruction);
  if (instruction.kind === 'amass') return runAmass(state, res, instruction, flow);
  if (instruction.kind === 'populate') return runPopulate(state, res, instruction, flow);
  if (instruction.kind === 'bolster') return runBolster(state, res, instruction);
  if (instruction.kind === 'distributeCounters')
    return runDistributeCounters(state, res, instruction);
  if (instruction.kind === 'blight') return runBlight(state, res, instruction);
  if (instruction.kind === 'moveCounters') return runMoveCounters(state, res, instruction);
  if (instruction.kind === 'counterPick') return runCounterPick(state, res, instruction);
  if (instruction.kind === 'conniveNext') return runConniveNext(state, res, instruction);
  if (instruction.kind === 'spare') return runSpare(state, res, instruction);
  if (instruction.kind === 'splitExiled') return runSplitExiled(state, res, instruction);
  if (instruction.kind === 'graveyardPair') return runGraveyardPair(state, res, instruction);
  if (instruction.kind === 'copyFromCards') return runCopyFromCards(state, res, instruction);
  if (instruction.kind === 'search') return runSearch(state, res, instruction);
  if (instruction.kind === 'shuffle') {
    const r = shuffleLibrary(state, instruction.seat, instruction.keep);
    return done(r.state, r.events);
  }
  if (instruction.kind === 'discard') return runDiscard(state, res, instruction);
  if (instruction.kind === 'arrange') return runArrange(state, res, instruction);
  if (instruction.kind === 'arrangeMoved')
    return runArrangeMoved(state, res, instruction.position ?? 'bottom');
  if (instruction.kind === 'arrangeOwnerPlaced')
    return runArrangeOwnerPlaced(state, instruction.cards);
  if (instruction.kind === 'drawUpTo') return runDrawUpTo(state, res, instruction);
  if (instruction.kind === 'chooseNumber') return runChooseNumber(state, res, instruction);
  if (instruction.kind === 'lookTake') return runLookTake(state, res, instruction);
  if (instruction.kind === 'lookSplit') return runLookSplit(state, res, instruction);
  if (instruction.kind === 'pileSeparate') return runPileSeparate(state, res, instruction);
  if (instruction.kind === 'exilePiles') return runExilePiles(state, res, instruction);
  if (instruction.kind === 'creaturePiles') return runCreaturePiles(state, res, instruction);
  if (instruction.kind === 'permanentPiles') return runPermanentPiles(state, res, instruction);
  if (instruction.kind === 'exileAnyNumber') return runExileAnyNumber(state, res, instruction);
  if (instruction.kind === 'graveyardUpkeep') {
    return runGraveyardUpkeep(state, res, instruction);
  }
  if (instruction.kind === 'opponentsChoose') return runOpponentsChoose(state, res, instruction);
  if (instruction.kind === 'opponentChoosesCard') {
    return runOpponentChoosesCard(state, res, instruction);
  }
  if (instruction.kind === 'handCards') return runHandCards(state, res, instruction);
  if (instruction.kind === 'behold') return runBehold(state, res, instruction);
  if (instruction.kind === 'putOnTop') return runPutOnTop(state, res, instruction);
  if (instruction.kind === 'confirmOptional') {
    if (instruction.answer !== null) return done(state);
    const info = sourceInfo(state, res.source);
    return {
      state,
      events: [],
      front: [],
      needs: {
        kind: 'confirmOptional',
        seat: res.controller,
        source: res.object,
        sourceName: info?.name ?? '',
        sourceOracleText: info?.oracleText ?? '',
      },
    };
  }
  if (instruction.kind === 'playerMay') {
    // D-210 (CR 608.2d, 101.4): one player's "may" of a `playersMay` effect. The player asked answers; a player who has lost is never asked.
    // CR 101.4 (`together`): the answer is held until the last player has answered; then each accepted effect, and each "otherwise", runs in the order the players answered.
    const { together: group, as: _own, ...rest } = instruction;
    const hold = (answer: boolean | null): StepOutcome => {
      const held =
        group === undefined || answer === null
          ? (group?.held ?? [])
          : [
              ...group.held,
              {
                seat: instruction.seat,
                ...(instruction.as === undefined ? {} : { as: instruction.as }),
                answer,
              },
            ];
      const next = group?.later[0];
      if (group !== undefined && next !== undefined) {
        return done(
          state,
          [],
          [
            {
              ...rest,
              seat: next.seat,
              ...(next.as === undefined ? {} : { as: next.as }),
              answer: null,
              together: { later: group.later.slice(1), held },
            },
          ],
        );
      }
      return done(
        state,
        [],
        held.map((h) => ({
          ...rest,
          seat: h.seat,
          ...(h.as === undefined ? {} : { as: h.as }),
          answer: h.answer,
        })),
      );
    };
    if (getSeat(state, instruction.seat).hasLost) {
      return group === undefined ? done(state) : hold(null);
    }
    if (group !== undefined && instruction.answer !== null) return hold(instruction.answer);
    if (instruction.answer === null) {
      const offered = instruction.effect;
      const player = instruction.as ?? res.controller;
      // CR 701.9, 701.21 (Eumidian Wastewaker: "discard a card or sacrifice a permanent"): a player with no permanent to sacrifice cannot take the "otherwise" way, so they discard
      // without being asked (a player with no card in hand is sent to the sacrifice by the rule below).
      const alternative = instruction.otherwise;
      if (
        offered.kind === 'discard' &&
        alternative?.kind === 'sacrifice' &&
        alternative.objects.kind === 'choose' &&
        alternative.player?.kind === 'declinedPlayer' &&
        getSeat(state, player).hand.length > 0 &&
        sacrificeCandidates(
          state,
          instruction.seat,
          res.source,
          alternative.objects.filter,
          res.sacrificed,
        ).length === 0
      ) {
        if (group !== undefined) return hold(true);
        return done(state, [], [{ ...instruction, answer: true }]);
      }
      // Chain of Vapor (CR 608.2d): "may sacrifice a land. If the player does, they may copy ...": with no permanent to sacrifice the offer cannot be taken, so nobody is asked.
      const first = offerThenIfDone(offered) ?? offered;
      if (
        (first.kind === 'sacrifice' &&
          first.objects.kind === 'choose' &&
          first.player === undefined &&
          sacrificeCandidates(
            state,
            player,
            res.source,
            first.objects.filter,
            res.sacrificed,
            res.legalTargets,
            res.triggerSubject,
          ).length === 0) ||
        // CR 701.9 (Discard): a player with no card in hand cannot discard one, so they do not and the "if they don't" instruction is done for them (Professor Onyx's last
        // loyalty ability rules: an opponent with an empty hand loses the life). Nobody is asked about a discard of nothing when "if they don't" follows; without it the question is
        // asked as it always was (it is what the players who did the thing are counted from, Mog, Moogle Warrior).
        (offered.kind === 'discard' &&
          instruction.otherwise !== undefined &&
          offered.player.kind === 'you' &&
          offered.random !== true &&
          offered.hand !== true &&
          offered.anyNumber !== true &&
          getSeat(state, player).hand.length === 0)
      ) {
        // CR 101.4: with several players this player's "no" is held with the others' answers.
        if (group !== undefined) return hold(false);
        return instruction.otherwise === undefined
          ? done(state)
          : done(
              state,
              [],
              [{ kind: 'effect', effect: instruction.otherwise, declinedBy: instruction.seat }],
            );
      }
      const info = sourceInfo(state, res.source);
      return {
        state,
        events: [],
        front: [],
        needs: {
          kind: 'confirmOptional',
          seat: instruction.seat,
          ...(instruction.effect.kind === 'repeatProcess'
            ? { purpose: 'repeatProcess' as const }
            : {}),
          source: res.object,
          sourceName: info?.name ?? '',
          sourceOracleText: info?.oracleText ?? '',
        },
      };
    }
    const chosen = instruction.answer ? instruction.effect : instruction.otherwise;
    // CR 101.4, 608.2d (Tempt with Bunnies): "for each opponent who does" counts the players who accepted the offer; Step Between Worlds: "each player who does" names them.
    const accepted = instruction.answer
      ? { thisWay: { playersAccepted: 1, acceptedBy: [instruction.seat] } }
      : {};
    if (chosen === undefined) return { ...done(state), ...accepted };
    const as = instruction.answer ? instruction.as : undefined;
    return {
      // CR 608.2c: "if the player does" after the offer reads only what the accepted effect did, not what the spell did before it (the return of Chain of Vapor).
      ...(instruction.answer && offerThenIfDone(chosen) !== null ? { resetPerformed: true } : {}),
      ...done(
        state,
        [],
        [
          {
            kind: 'effect',
            // CR 118.12, 118.12a: "may discard a card. If they don't, ...": the discard is a cost.
            effect:
              instruction.answer && instruction.otherwise !== undefined && chosen.kind === 'discard'
                ? { ...chosen, asCost: true as const }
                : chosen,
            ...(as === undefined ? {} : { as }),
            ...(!instruction.answer ? { declinedBy: instruction.seat } : {}),
          },
        ],
      ),
      ...accepted,
    };
  }
  if (instruction.kind === 'mayEffect') {
    // D-111: "you may [effect]" inside an effect: the controller answers, accepting runs the effect.
    if (instruction.answer !== null) {
      return done(
        state,
        [],
        instruction.answer ? [{ kind: 'effect', effect: instruction.effect }] : [],
      );
    }
    // D-187: "you may sacrifice one or more Treasures" with no Treasure to sacrifice: there is nothing to say yes to (CR 701.21), so nothing is asked.
    const offered = instruction.effect;
    // CR 701.17b: a mill of more cards than the library holds can't be chosen.
    if (millOfferImpossible(state, res.controller, offered)) return done(state);
    if (
      offered.kind === 'sacrifice' &&
      offered.objects.kind === 'choose' &&
      offered.objects.atLeastOne === true &&
      offered.player === undefined &&
      sacrificeCandidates(state, res.controller, res.source, offered.objects.filter).length === 0
    ) {
      return done(state);
    }
    // CR 608.2d, 701.26a (Kitt Kanto, Mayhem Diva): "you may tap two untapped creatures you control" with fewer than two: the player can't do it, so nothing is asked and it was not
    // done (the "When you do" that follows reads that). One permanent is the choice of one, which a lone candidate leaves nothing to say no to either way.
    if (
      offered.kind === 'tap' &&
      offered.objects.kind === 'choose' &&
      offered.objects.anyNumber !== true &&
      typeof offered.objects.count === 'number' &&
      offered.objects.count >= 2 &&
      tapCandidates(state, res.controller, res.source, offered.objects.filter).length <
        offered.objects.count
    ) {
      return done(state);
    }
    // D-258, CR 118.12a, 608.2d: "you may return an untapped Plains you control to its owner's hand" with no such permanent: the cost cannot be paid, so nothing is
    // asked and it was not paid (the "if you don't" that follows runs).
    if (
      offered.kind === 'moveToZone' &&
      offered.objects.kind === 'choose' &&
      offered.to !== 'battlefield' &&
      !isCardZoneChoice(offered.objects.filter) &&
      controlledCandidates(state, res.controller, res.source, offered.objects.filter).length === 0
    ) {
      return done(state);
    }
    // CR 608.2d (Insatiable Frugivore): "you may exile three cards from your graveyard" with fewer than three there: the player can't do it, so there is nothing to say yes to, nothing is asked
    // and it was not done (the "if you do" that follows reads that). One card is the choice of none or one, which has always asked.
    if (
      offered.kind === 'moveToZone' &&
      offered.objects.kind === 'choose' &&
      offered.objects.filter.zone === 'graveyard' &&
      offered.objects.optional === undefined &&
      offered.objects.anyNumber === undefined &&
      offered.objects.minCardTypes === undefined &&
      offered.objects.alsoGraveyard === undefined &&
      offered.objects.fromMoved === undefined &&
      offered.objects.fromAnyGraveyard === undefined &&
      offered.objects.chosenBy === undefined &&
      offered.objects.eachGraveyard === undefined &&
      offered.objects.exceptSacrificed === undefined &&
      typeof offered.objects.count === 'number' &&
      offered.objects.count >= 2 &&
      cardCandidates(state, res.controller, res.source, offered.objects.filter).length <
        offered.objects.count
    ) {
      return done(state);
    }
    // CR 701.68b (Scuzzback Scrounger): "you may blight 1" with no creature that can take the counters: the player can't choose to blight, so nothing is asked and it was not done.
    if (offered.kind === 'blight' && blightCandidates(state, res.controller).length === 0) {
      return done(state);
    }
    const info = sourceInfo(state, res.source);
    const mayBin = topCardToBin(state, res.controller, offered);
    return {
      state,
      events: [],
      front: [],
      needs: {
        kind: 'confirmOptional',
        seat: res.controller,
        source: res.object,
        sourceName: info?.name ?? '',
        sourceOracleText: info?.oracleText ?? '',
        ...(mayBin === undefined ? {} : { mayBin }),
      },
    };
  }
  if (instruction.kind === 'enterToken') return runEnterToken(state, res, instruction, flow);
  if (instruction.kind === 'draw') return runDraw(state, instruction, res.lastMoved);
  if (instruction.kind === 'miracleReveal') return runMiracleReveal(state, res, instruction);
  if (instruction.kind === 'move') {
    // An object that already left (an earlier instruction moved it) is skipped: the spell does as
    // much as it can (CR 608.2c, 608.2b).
    const subject = state.objects[instruction.object];
    if (subject === undefined) return done(state);
    // CR 111.8: a token that has left the battlefield can't move to another zone or come back; it
    // stays where it is and ceases to exist the next time state-based actions are checked.
    if (subject.token !== null && subject.zone !== 'battlefield') return done(state);
    const result = moveObject(state, {
      object: instruction.object,
      to: instruction.to,
      position: instruction.position,
      tapped: instruction.tapped,
      commanderChoice: instruction.commanderChoice,
      ...(instruction.withCounters === undefined ? {} : { withCounters: instruction.withCounters }),
      // CR 708.3: "return it to the battlefield face down": it is turned face down before it enters.
      ...(instruction.entersFaceDown === undefined
        ? {}
        : { entersFaceDown: instruction.entersFaceDown }),
      // CR 712.14a: "return this card to the battlefield transformed".
      ...(instruction.face === undefined ? {} : { face: instruction.face }),
      // CR 712.21b (D-279): the controller of the effect is the player who exiles a melded permanent.
      by: res.controller,
      ...(instruction.alt === undefined ? {} : { alt: instruction.alt }),
      ...(instruction.replacers === undefined ? {} : { replacers: instruction.replacers }),
      // D-283 (CR 603.10a): the last-known information was recorded as the event of several leaving together began.
      ...(instruction.lkiRecorded === true ? { lkiRecorded: true as const } : {}),
      // CR 614.12, 614.12b (D-272): the cards of a `together` run enter in one event, so what the replacement effects of this one read is the battlefield without
      // the ones that entered before it in the run (`lastMoved` is the run: the pair starts it empty and every move adds the object it made).
      ...(instruction.together === true && instruction.to === 'battlefield'
        ? { alongside: res.lastMoved ?? [] }
        : {}),
      entersPaid: res.entersPaid ?? null,
      entersChosen: res.entersChosen ?? null,
      ...(res.entersCopy === undefined ? {} : { entersCopy: res.entersCopy }),
      ...(instruction.asCreature === undefined ? {} : { asCreature: instruction.asCreature }),
      ...(res.entersCopyOther === undefined ? {} : { entersCopyOther: res.entersCopyOther }),
      ...(res.entersAuraHost === undefined ? {} : { entersAuraHost: res.entersAuraHost }),
      ...(res.entersProtector === undefined ? {} : { entersProtector: res.entersProtector }),
      ...(res.entersDevour === undefined ? {} : { entersDevour: res.entersDevour }),
      ...(res.entersRemoved === undefined ? {} : { entersRemoved: res.entersRemoved }),
      ...(res.entersExiled === undefined ? {} : { entersExiled: res.entersExiled }),
      ...(res.entersDiscarded === undefined ? {} : { entersDiscarded: res.entersDiscarded }),
      ...(res.entersRiot === undefined ? {} : { entersRiot: res.entersRiot }),
      ...(res.entersRevealed === undefined ? {} : { entersRevealed: res.entersRevealed }),
      // "Under its owner's control" or "under your control" (CR 110.2): that seat takes the permanent.
      ...(instruction.controller === undefined
        ? {}
        : {
            toSeat:
              instruction.controlSeat ??
              (instruction.controller === 'owner' ? subject.owner : res.controller),
          }),
    });
    if (result.kind === 'needsDecision') {
      return { state, events: [], front: [], needs: result.decision };
    }
    // CR 400.7j: later parts of the effect can find the new object ("then return it").
    // CR 712.21c, 730.3c (D-277): a melded or merged permanent that left became more than one object, and "it" finds all of them: the same is done to each.
    const movedObjects =
      result.newObject === null ? [] : [result.newObject, ...(result.alsoNewObjects ?? [])];
    const lastMoved =
      instruction.notMoved === true
        ? (res.lastMoved ?? [])
        : [...(res.lastMoved ?? []), ...movedObjects];
    // CR 608.2h, 113.7a, 400.7: the id the object had before it moved, whose last-known information "that creature's power" reads (a token that ceased to exist has none in `lastMoved`).
    // Only an object that really left that id counts: one a replacement effect kept where it was moved nowhere.
    const lastMovedFrom =
      instruction.notMoved === true
        ? (res.lastMovedFrom ?? [])
        : result.newObject !== null || result.state.objects[subject.id] === undefined
          ? [...(res.lastMovedFrom ?? []), subject.id]
          : (res.lastMovedFrom ?? []);
    // CR 702.84a, 603.7 (D-124): unearth also creates the delayed triggered ability that exiles the permanent it
    // returned at the beginning of the next end step; it belongs to the controller of the ability (CR 603.7d) and
    // names that permanent (CR 603.7c).
    // CR 303.4f (D-149): an Aura that entered by an effect enters attached to the object its controller chose.
    // CR 400.7 (Animate Dead): the permanent it became remembers the permanent it was put onto the battlefield with.
    // CR 406.1, 608.2 (Haldan, Avid Arcanist): "cards you exiled": a card an effect exiled remembers the player who exiled it, the controller of the effect, not the card's owner.
    const exileMarked =
      instruction.to === 'exile'
        ? markExiledBy(result.state, movedObjects, res.controller)
        : result.state;
    const putWithState =
      instruction.putWith !== undefined && result.newObject !== null
        ? patchObject(exileMarked, result.newObject, { putWith: instruction.putWith })
        : exileMarked;
    // `assimilate`: the permanent the card became remembers what assimilated it (`assimilatedWithThis`).
    const remembered =
      instruction.assimilatedBy !== undefined && result.newObject !== null
        ? patchObject(putWithState, result.newObject, { assimilatedBy: instruction.assimilatedBy })
        : putWithState;
    // CR 613.1d, 613.1f (Harold and Bob): the card that enters as an Aura is one before it is attached to what it enchants (`rules/enter-as-aura.ts`).
    const asAura =
      instruction.asAura !== undefined && result.newObject !== null
        ? enterAsAura(remembered, result.newObject, instruction.asAura)
        : remembered;
    // CR 205.1b, 613.1d, 613.4b (Dance of the Manse): the card that enters as a creature is one before anything triggers from its entering.
    const asCreature =
      instruction.asCreature !== undefined && result.newObject !== null
        ? enterAsCreature(asAura, result.newObject, instruction.asCreature)
        : asAura;
    const attached =
      instruction.attachTo !== undefined && result.newObject !== null
        ? attachEntered(asCreature, result.newObject, instruction.attachTo)
        : { state: asCreature, events: [] as GameEvent[] };
    // CR 607.2d (Psychic Paper): what it chose as it became attached is kept by the permanent it became, when it did become attached.
    const attachedState =
      instruction.asAttached !== undefined &&
      result.newObject !== null &&
      attached.events.some((e) => e.kind === 'attached')
        ? keepAttachedChoice(attached.state, result.newObject, instruction.asAttached)
        : attached.state;
    // CR 603.6a (D-272): the cards of a `together` run enter as one event, which `findTriggers` reads from this mark.
    const moveEvents = [
      ...(instruction.together === true
        ? result.events.map((e) =>
            e.kind === 'zoneChanged' && e.toZone === 'battlefield'
              ? { ...e, simultaneous: true as const }
              : e,
          )
        : result.events),
      ...attached.events,
    ];
    // CR 701.8a, 614.1 (Cobra Trap): a permanent a spell or ability destroyed is logged as it really dies, as it last existed on the battlefield.
    const destroyer = instruction.destroyedBy;
    const destroyed =
      destroyer !== undefined &&
      moveEvents.some((e) => e.kind === 'died' && e.object === subject.id);
    const destroyLogged = destroyed
      ? logDestroyed(attachedState, state, subject.id, destroyer)
      : attachedState;
    // The move carries who destroyed, for "whenever a spell or ability an opponent controls destroys ..." (`destroyedByEffect`).
    const announced = destroyed
      ? moveEvents.map((e) =>
          e.kind === 'zoneChanged' && e.from === subject.id && e.toZone === 'graveyard'
            ? { ...e, destroyedBy: destroyer }
            : e,
        )
      : moveEvents;
    const created =
      instruction.alt === 'unearth' && result.newObject !== null
        ? {
            ...destroyLogged,
            delayedTriggers: [
              ...destroyLogged.delayedTriggers,
              {
                source: result.newObject,
                controller: res.controller,
                ability: UNEARTH_EXILE_ABILITY,
              },
            ],
          }
        : destroyLogged;
    // CR 610.3: "until this leaves the battlefield": the card is returned by a second one-shot effect created as the permanent leaves, which
    // `settle` runs (`rules/exile-return.ts`); it is not a delayed triggered ability.
    const untilled =
      (instruction.untilLeaves !== undefined || instruction.untilMonarch !== undefined) &&
      result.newObject !== null &&
      instruction.to === 'exile'
        ? {
            ...created,
            exileReturns: [
              ...created.exileReturns,
              ...movedObjects.map((card) => ({
                source: (instruction.untilLeaves ?? instruction.untilMonarch) as ObjectId,
                card,
                controller: res.controller,
                ...(instruction.untilMonarch !== undefined ? { untilMonarch: true as const } : {}),
                // CR 610.3: "returns the object to its previous zone": a card exiled from a hand goes back to that hand.
                ...(subject.zone === 'hand' ? { fromHand: true as const } : {}),
              })),
            ],
          }
        : created;
    // CR 607.2a (D-139): a card exiled by a linked ability is remembered by the permanent that exiled it, if it still is that permanent.
    const owner =
      instruction.linkTo === undefined ? undefined : untilled.objects[instruction.linkTo];
    const linkedOwn =
      owner?.zone === 'battlefield' && result.newObject !== null && instruction.to === 'exile'
        ? patchObject(untilled, owner.id, {
            linkedExile: [...(owner.linkedExile ?? []), ...movedObjects],
          })
        : untilled;
    // Tibalt, Cosmic Impostor (CR 607.2a, 113.7a): the emblem the permanent made as it entered remembers the cards too, whether or not the permanent is still on the battlefield.
    const linked =
      instruction.linkTo !== undefined && result.newObject !== null && instruction.to === 'exile'
        ? rememberInEmblems(linkedOwn, instruction.linkTo, movedObjects)
        : linkedOwn;
    // CR 702.75a (D-145): a card exiled face down by Hideaway is visible to the controller of the permanent that exiled it; CR 406.3: the player who looked at it and that
    // controller may go on looking at it until it leaves exile (`rules/hideaway-look.ts`).
    // CR 406.3 (D-187): a card an effect exiled face down, with no one to look at it, is only marked.
    const hidden =
      instruction.faceDown === true
        ? movedObjects.reduce(
            (acc, id) =>
              patchObject(
                acc,
                id,
                instruction.linkedLook === true && instruction.linkTo !== undefined
                  ? {
                      exiledFaceDown: true as const,
                      ...(mayLookAtExiled(linked, instruction.linkTo)
                        ? hideawayFields(linked, instruction.linkTo, undefined)
                        : {}),
                    }
                  : instruction.lookBy !== undefined
                    ? { exiledFaceDown: true as const, lookers: [instruction.lookBy] }
                    : instruction.linkTo !== undefined && instruction.unseen !== true
                      ? hideawayFields(linked, instruction.linkTo, instruction.lookedBy)
                      : { exiledFaceDown: true as const },
              ),
            linked,
          )
        : linked;
    // CR 305.1, 305.2a (D-145): a land played as an effect says counts as the player's land play for the turn.
    if (instruction.playAsLand === true && result.newObject !== null) {
      const played = patchSeat(hidden, res.controller, {
        landsPlayedThisTurn: getSeat(hidden, res.controller).landsPlayedThisTurn + 1,
      });
      return {
        ...done(played, [
          ...announced,
          {
            kind: 'landPlayed',
            seat: res.controller,
            object: result.newObject,
            ...(subject.zone === 'hand' ? {} : { fromZone: subject.zone }),
          },
        ]),
        lastMoved,
        lastMovedFrom,
        performed: 1,
      };
    }
    // D-231 (CR 603.12): a nonland card that really went to exile is counted, for "When one or more nonland cards are exiled this way".
    const countedNonland =
      instruction.countsNonland === true &&
      result.newObject !== null &&
      hidden.objects[result.newObject]?.zone === 'exile' &&
      !derive(state, subject).types.includes('land');
    // CR 608.2c: a card that really went from a graveyard onto the battlefield is counted, for "for each card returned this way".
    const countedReturned =
      instruction.countsReturned === true &&
      result.newObject !== null &&
      hidden.objects[result.newObject]?.zone === 'battlefield';
    // Oversimplify (CR 608.2h): a creature that really went to exile adds its power, as it was before any of them left, to what its controller lost "this way".
    const exiledPower =
      instruction.exiledPower !== undefined &&
      result.newObject !== null &&
      hidden.objects[result.newObject]?.zone === 'exile'
        ? instruction.exiledPower
        : undefined;
    // CR 608.2c (Winds of Change): a card of a hand that really reached the library is counted for its owner.
    const putFromHand =
      instruction.to === 'library' &&
      subject.zone === 'hand' &&
      result.newObject !== null &&
      hidden.objects[result.newObject]?.zone === 'library';
    // CR 608.2c (Grey Host Reinforcements): a creature card that really went to exile counts, "the number of creature cards exiled this way".
    const countedCreatureCard =
      instruction.countsCreatureCard === true &&
      result.newObject !== null &&
      hidden.objects[result.newObject]?.zone === 'exile';
    const countedKind =
      result.newObject !== null && hidden.objects[result.newObject]?.zone === 'exile'
        ? instruction.countsExiledKind
        : undefined;
    const countedArtifactOrLand =
      instruction.countsArtifactOrLandCard === true &&
      result.newObject !== null &&
      hidden.objects[result.newObject]?.zone === 'exile';
    // CR 608.2c (Mass Polymorph: "that many creature cards"): every creature the `exile` effect really exiled counts, a token included (it is exiled, then ceases to exist, CR 111.7).
    const exiledCreature =
      instruction.exiledPower !== undefined &&
      (result.newObject === null
        ? movedObjects.length > 0
        : hidden.objects[result.newObject]?.zone === 'exile');
    // CR 608.2c, 111.7 (The Eagles Are Coming!): an object that really went into a hand counts as returned there; a token does too (it is put there, then ceases to exist).
    const countedToHand =
      instruction.countsToHand === true &&
      instruction.to === 'hand' &&
      result.newObject !== null &&
      hidden.objects[result.newObject]?.zone === 'hand';
    // CR 608.2c (Settle the Wreckage, the 2017-09-29 ruling): a creature the `exile` moved off the battlefield counts wherever it went, a commander put into the command zone included.
    const exiledCreatureLeft = instruction.exiledPower !== undefined && movedObjects.length > 0;
    // CR 608.2c, 110.5 (Flood of Tears): of those, the nontoken permanents the controller of the effect controlled as they left the battlefield.
    const countedOwnNontokenToHand =
      countedToHand &&
      subject.zone === 'battlefield' &&
      subject.token === null &&
      controllerOf(state, subject) === res.controller;
    // CR 609.4b (Opposition Agent): the card an opponent's search found, exiled, may be played by the players the search names, for as long as it stays exiled.
    const granted =
      instruction.grantPlay !== undefined &&
      result.newObject !== null &&
      hidden.objects[result.newObject]?.zone === 'exile'
        ? grantExilePlay(hidden, [result.newObject], instruction.grantPlay.seats)
        : hidden;
    // D-135: an object that moved is something done, for "if you do".
    const exiledSeat = exiledCreatureLeft ? instruction.exiledPower?.seat : undefined;
    return {
      ...done(granted, announced),
      lastMoved,
      lastMovedFrom,
      performed: 1,
      ...(countedNonland ||
      countedReturned ||
      countedCreatureCard ||
      countedKind !== undefined ||
      countedArtifactOrLand ||
      countedToHand ||
      exiledPower !== undefined ||
      exiledCreature ||
      exiledCreatureLeft ||
      putFromHand
        ? {
            thisWay: {
              ...(countedToHand ? { returnedToHand: 1 } : {}),
              ...(countedOwnNontokenToHand ? { returnedToHandOwnNontoken: 1 } : {}),
              ...(countedNonland ? { exiledNonland: 1 } : {}),
              ...(countedReturned ? { returned: 1 } : {}),
              ...(exiledCreature ? { exiledCreatures: 1 } : {}),
              ...(exiledCreatureLeft ? { exiledCreaturesLeft: 1 } : {}),
              ...(countedCreatureCard ? { exiledCreatureCards: 1 } : {}),
              ...(putFromHand ? { handPutBy: { [subject.owner]: 1 } } : {}),
              ...(countedKind === 'land' ? { exiledTopLandCards: 1 } : {}),
              ...(countedKind === 'nonland' ? { exiledTopNonlandCards: 1 } : {}),
              ...(countedArtifactOrLand ? { exiledArtifactOrLandCards: 1 } : {}),
              ...(exiledPower === undefined
                ? {}
                : { exiledPowerBy: { [exiledPower.seat]: exiledPower.power } }),
              ...(exiledSeat === undefined ? {} : { exiledCreaturesBy: { [exiledSeat]: 1 } }),
            },
          }
        : {}),
    };
  }
  // D-210: an effect run "as" another player (the one a `playersMay` asked): that player is "you" in it, and what it queues next is run as them too.
  if (instruction.as !== undefined || instruction.declinedBy !== undefined) {
    const as = instruction.as;
    const context = {
      ...res,
      ...(as === undefined ? {} : { controller: as }),
      ...(instruction.declinedBy === undefined ? {} : { declinedPlayer: instruction.declinedBy }),
      // CR 608.2c: the objects an instruction is done for (`revealTopBranches`: the card of the branch) are what `moved` names while it runs, as the player it is run as.
      ...(instruction.kind === 'effect' && instruction.moved !== undefined
        ? { lastMoved: instruction.moved }
        : {}),
    };
    const out = runEffect(state, context, instruction.effect, targets, flow);
    return {
      ...out,
      front: out.front.map((next) =>
        // CR 110.2a (Magister of Worth: "each player returns each creature card from their graveyard to the battlefield"): a card the player asked puts onto the battlefield, one of their own,
        // enters under their control, not the controller of the ability's.
        as !== undefined &&
        next.kind === 'move' &&
        next.to === 'battlefield' &&
        next.controller === 'you' &&
        state.objects[next.object]?.owner === as
          ? { ...next, controller: 'owner' as const }
          : // CR 608.2d: the cards a player chooses to move as "you" are chosen from their own zone and by them (`seat` names the chooser, `res.controller` is the controller of the ability).
            as !== undefined && next.kind === 'chooseMove' && next.seat === undefined
            ? {
                ...next,
                seat: as,
                // CR 110.2a (Círdan the Shipwright: "each player who received no votes may put a permanent card from their hand onto the battlefield"): a player who puts a card they own
                // onto the battlefield controls it, not the controller of the ability (Infernal Offering: "that player returns a creature card from their graveyard to the battlefield", the same from a graveyard).
                ...(next.to === 'battlefield' &&
                next.controller === 'you' &&
                (next.filter.zone === 'hand' || next.filter.zone === 'graveyard')
                  ? { controller: 'owner' as const }
                  : {}),
              }
            : // CR 101.4, 608.2d (an `unlessPays` inside a `forEachPlayer` that runs as each): what it does when the player does not pay is done as that player.
              as !== undefined && next.kind === 'unlessPays' && next.as === undefined
              ? { ...next, as }
              : next.kind === 'effect'
                ? {
                    ...next,
                    ...(as === undefined || next.as !== undefined ? {} : { as }),
                    ...(instruction.declinedBy === undefined || next.declinedBy !== undefined
                      ? {}
                      : { declinedBy: instruction.declinedBy }),
                  }
                : as !== undefined &&
                    next.kind === 'chooseObjects' &&
                    next.seat === undefined &&
                    next.asVoter === undefined
                  ? // CR 608.2d, 101.4 (Agitator Ant: "each player may put two +1/+1 counters on a creature they control"): the objects a player asked chooses are chosen by them,
                    // among the permanents the filter calls theirs ("you" is the player asked).
                    { ...next, seat: as, asChooser: true as const }
                  : next,
      ),
    };
  }
  if (instruction.kind === 'effect' && instruction.moved !== undefined) {
    return runEffect(
      state,
      { ...res, lastMoved: instruction.moved },
      instruction.effect,
      targets,
      flow,
    );
  }
  return runEffect(state, res, instruction.effect, targets, flow);
}

/**
 * Runs effects that need no decision and no target right now, outside any resolving spell or
 * ability: the extra effects of a mana ability, which resolve at once with it (CR 605.3b). `source`
 * is the permanent the ability belongs to ("~ deals 1 damage to you"). Validation only lets
 * through effects that finish without a decision, so one that does not is an engine bug.
 */
export function runImmediateEffects(
  state: GameState,
  controller: SeatId,
  source: ObjectId,
  effects: readonly Effect[],
  /** The permanents a cost of the mana ability sacrificed (`sacrificedAsCost`, "you gain X life"). */
  costSacrificed?: readonly ObjectId[],
): { state: GameState; events: GameEvent[] } {
  const res: ResolutionContext = {
    object: source,
    source,
    controller,
    queue: [],
    legalTargets: [],
    ...(costSacrificed === undefined ? {} : { costSacrificed }),
  };
  let next = state;
  const events: GameEvent[] = [];
  // CR 605.3b (Selvala, issue 128): a mana ability resolves at once, so the instructions an effect leaves (the cards a reveal sends on, the draws, a branch's effect) run right after
  // it, in order, with no one asked: a draw that would ask about a commander (CR 903.9b) is answered "no". An effect that still needs a decision is an engine bug.
  const queue: Instruction[] = effects.map((effect) => ({ kind: 'effect' as const, effect }));
  while (queue.length > 0) {
    const [first, ...rest] = queue;
    if (first === undefined) break;
    const instruction: Instruction =
      first.kind === 'draw' || first.kind === 'move'
        ? { ...first, commanderChoice: first.commanderChoice ?? false }
        : first;
    const step = { ...res, queue: rest };
    const out =
      instruction.kind === 'effect'
        ? runEffect(
            next,
            instruction.as === undefined ? step : { ...step, controller: instruction.as },
            instruction.effect,
            [],
            quietFlow(),
          )
        : runInstruction(next, step, instruction as EffectInstruction, []);
    if (out.needs !== null) {
      throw new Error(`The ${instruction.kind} of a mana ability needed a decision`);
    }
    next = out.state;
    events.push(...out.events);
    queue.splice(0, queue.length, ...out.front, ...rest);
  }
  return { state: next, events };
}

/**
 * CR 400.7 (D-230): the card an object that left became in a graveyard, if it is still there; the old id when it is not (nothing is exiled then). CR 712.21c
 * (D-277): a melded permanent that died became two cards, and an effect that finds the new object finds both.
 */
function graveyardSuccessors(state: GameState, id: ObjectId): readonly ObjectId[] {
  const found = successorsOf(state, id, (o) => o.zone === 'graveyard');
  return found.length > 0 ? found : [id];
}

/** The X a resolving spell or ability reads: its own, or, for a triggered ability with none, the X of the spell that is its source (`validateCard` allows that only for "When you cast this spell"). */
/** CR 608.2h: the creatures each player controlled among `ids`, read before they moved: `{ destroyedCreaturesBy: { seat: count } }`, or nothing when there were none. */
function destroyedCreaturesByPlayer(
  state: GameState,
  ids: readonly ObjectId[],
): { readonly destroyedCreaturesBy?: Readonly<Record<number, number>> } {
  const by: Record<number, number> = {};
  for (const id of ids) {
    const obj = state.objects[id];
    if (obj === undefined || !derive(state, obj).types.includes('creature')) continue;
    const seat = controllerOf(state, obj);
    by[seat] = (by[seat] ?? 0) + 1;
  }
  return Object.keys(by).length === 0 ? {} : { destroyedCreaturesBy: by };
}

/** Whether the permanent `id` sacrificed between `before` and `after` was a land (CR 113.7a: as it last was). */
function sacrificedLand(before: GameState, after: GameState, id: ObjectId): boolean {
  const obj = before.objects[id];
  if (obj === undefined) return false;
  return (after.lki[id]?.characteristics.types ?? derive(before, obj).types).includes('land');
}

/** CR 608.2h (From the Ashes): the lands each player controlled among `ids`, read before they moved: `{ destroyedLandsBy: { seat: count } }`, or nothing when there were none. */
function destroyedLandsByPlayer(
  state: GameState,
  ids: readonly ObjectId[],
): { readonly destroyedLandsBy?: Readonly<Record<number, number>> } {
  const by: Record<number, number> = {};
  for (const id of ids) {
    const obj = state.objects[id];
    if (obj === undefined || !derive(state, obj).types.includes('land')) continue;
    const seat = controllerOf(state, obj);
    by[seat] = (by[seat] ?? 0) + 1;
  }
  return Object.keys(by).length === 0 ? {} : { destroyedLandsBy: by };
}

function abilityXOf(state: GameState, res: ResolutionContext): number {
  const own = state.objects[res.object]?.stack;
  if (res.definedX !== undefined) return res.definedX;
  if (own?.x !== undefined && own.x !== null) return own.x;
  if (own?.kind !== 'ability' || res.source === null) return 0;
  const source = state.objects[res.source] ?? state.lki[res.source]?.object;
  return source?.stack?.kind === 'spell' ? (source.stack.x ?? 0) : 0;
}

/** The context the selectors and amounts of a resolving spell or ability read: "this" is the spell, or for an ability the permanent it belongs to (which may be gone). */
function contextOf(state: GameState, res: ResolutionContext): SelectContext {
  const resolving = state.objects[res.object];
  return {
    controller: res.controller,
    source: res.source,
    ...(resolving === undefined ? {} : { resolvingSince: resolving.timestamp }),
    ...(res.chosenCreatureType === undefined &&
    res.chosenColor === undefined &&
    res.chosenCardType === undefined
      ? {}
      : {
          sourceChosen: {
            ...(res.chosenCreatureType === undefined
              ? {}
              : { creatureType: res.chosenCreatureType }),
            ...(res.chosenCreatureTypes === undefined
              ? {}
              : { creatureTypes: res.chosenCreatureTypes }),
            // CR 105.1, 608.2d: the color "Choose a color" chose as this resolved, read as "of the chosen color".
            ...(res.chosenColor === undefined ? {} : { color: res.chosenColor as Color }),
            // CR 110.4, 608.2d (Creeping Renaissance): "Choose a permanent type", read as "of the chosen type".
            ...(res.chosenCardType === undefined
              ? {}
              : { cardType: res.chosenCardType as CardType }),
          },
        }),
    ...(res.chosenObjects === undefined ? {} : { chosenObjects: res.chosenObjects }),
    // CR 201.4, 608.2d: the card names chosen as this resolved, read by `chosenName`.
    ...(res.chosenCardNames === undefined ? {} : { chosenCardNames: res.chosenCardNames }),
    ...(res.chosenNumber === undefined ? {} : { chosenNumber: res.chosenNumber }),
    ...(res.dieResult === undefined ? {} : { dieResult: res.dieResult }),
    ...(res.chosenValue === undefined ? {} : { chosenValue: res.chosenValue }),
    ...(res.chosenPlayer === undefined ? {} : { chosenPlayer: res.chosenPlayer }),
    // CR 107.3a: the X announced for the spell or ability that is resolving.
    // CR 107.3a, 601.2b: an ability that has no X of its own ("When you cast this spell, you gain half X life") reads the X of the spell it belongs to, as it is on the stack or as it last was.
    x: abilityXOf(state, res),
    thisObject: res.object,
    ...(res.lastMoved === undefined ? {} : { moved: res.lastMoved }),
    ...(res.lastMovedFrom === undefined ? {} : { movedFrom: res.lastMovedFrom }),
    ...(res.exiledThisResolution === undefined ? {} : { exiled: res.exiledThisResolution }),
    ...(res.triggerSubject === undefined ? {} : { triggerSubject: res.triggerSubject }),
    ...(res.costSacrificed === undefined ? {} : { costSacrificed: res.costSacrificed }),
    ...(res.costDiscarded === undefined ? {} : { costDiscarded: res.costDiscarded }),
    ...(res.costReturned === undefined ? {} : { costReturned: res.costReturned }),
    ...(res.costTappedPower === undefined ? {} : { costTappedPower: res.costTappedPower }),
    ...(res.costCountersRemoved === undefined
      ? {}
      : { costCountersRemoved: res.costCountersRemoved }),
    ...(res.sacrificed === undefined ? {} : { sacrificed: res.sacrificed }),
    ...(res.triggerPlayer === undefined ? {} : { triggerPlayer: res.triggerPlayer }),
    ...(res.declinedPlayer === undefined ? {} : { declinedPlayer: res.declinedPlayer }),
    ...(res.triggerDamage === undefined ? {} : { triggerDamage: res.triggerDamage }),
    ...(res.triggerDamaged === undefined ? {} : { triggerDamaged: res.triggerDamaged }),
    ...(res.triggerTargetCount === undefined ? {} : { triggerTargetCount: res.triggerTargetCount }),
    ...(res.triggerCards === undefined ? {} : { triggerCards: res.triggerCards }),
    ...(res.triggerAttacked === undefined ? {} : { triggerAttacked: res.triggerAttacked }),
    ...(res.triggerAttackers === undefined ? {} : { triggerAttackers: res.triggerAttackers }),
    ...(res.triggerCards === undefined ? {} : { triggerCards: res.triggerCards }),
    ...(res.triggerAttackedAt === undefined ? {} : { triggerAttackedAt: res.triggerAttackedAt }),
    ...(res.triggerDamagedObject === undefined
      ? {}
      : { triggerDamagedObject: res.triggerDamagedObject }),
    ...(res.lifeLost === undefined ? {} : { lifeLost: res.lifeLost }),
    ...(res.thisWay === undefined ? {} : { thisWay: res.thisWay }),
    ...(res.votes === undefined ? {} : { votes: res.votes }),
    ...(res.voteCast === undefined ? {} : { voteCast: res.voteCast }),
    ...(res.secretNumbers === undefined ? {} : { secretNumbers: res.secretNumbers }),
    ...(res.dieResult === undefined ? {} : { dieResult: res.dieResult }),
    ...(res.diceResults === undefined ? {} : { diceResults: res.diceResults }),
    ...(res.coinTally === undefined ? {} : { coinTally: res.coinTally }),
    ...(res.otherDieResult === undefined ? {} : { otherDieResult: res.otherDieResult }),
  };
}

/**
 * The `search` instructions of an effect: one per player it names; with several, the first carries the others (CR 701.23i, 101.4: they decide in APNAP order, then the cards move
 * together).
 */
function searchInstructions(
  state: GameState,
  effect: Extract<Effect, { kind: 'search' }>,
  ctx: SelectContext,
  targets: readonly ChosenTarget[],
): Instruction[] {
  // From the Ashes (CR 608.2c, 101.4): only the players who controlled a land destroyed this way search, each for up to that many cards. Winds of Abandon: the same for creatures exiled.
  const landsBy =
    effect.perExiledCreature === true
      ? (ctx.thisWay?.exiledCreaturesBy ?? {})
      : effect.perDestroyedLand === true
        ? (ctx.thisWay?.destroyedLandsBy ?? {})
        : effect.perSacrificedLand === true
          ? (ctx.thisWay?.sacrificedLandsBy ?? {})
          : null;
  const seats = resolvePlayers(state, effect.player, ctx, targets).filter(
    (seat) => landsBy === null || (landsBy[seat] ?? 0) > 0,
  );
  // CR 110.2a, 608.2b (Yavimaya Dryad): "put it onto the battlefield tapped under target player's control": the player the effect names takes the cards found; with nobody named
  // (the target is gone) nothing is searched.
  const controlSeat =
    effect.controlledBy === undefined
      ? undefined
      : resolvePlayers(state, effect.controlledBy, ctx, targets)[0];
  if (effect.controlledBy !== undefined && controlSeat === undefined) return [];
  // CR 201.2, 608.2c (Canoptek Wraith): "which have the same name as the chosen land": the name of the object, as it is or as it last was, read as the search begins.
  if (effect.sameNameAs !== undefined) {
    const [ref] = resolveObjects(state, effect.sameNameAs, ctx, targets);
    const named = ref === undefined ? undefined : objectOrLki(state, ref);
    const { sameNameAs: _ref, ...rest } = effect;
    return searchInstructions(
      state,
      {
        ...rest,
        filter: {
          ...effect.filter,
          named: named === undefined || named === null ? '' : derive(state, named).name,
        },
      },
      ctx,
      targets,
    );
  }
  // CR 608.2c (Scholarship Sponsor): "the difference" is each searching player's own, so each seat's most is worked out with that player as "you".
  const perSeat =
    landsBy !== null ||
    (typeof effect.maxAmount === 'object' && effect.maxAmount.kind === 'statGapToMost');
  const counted =
    // D-626 (CR 608.2c): "up to X" is read as the search begins.
    effect.maxAmount === undefined
      ? effect
      : { ...effect, max: Math.max(0, amountOf(state, effect.maxAmount, ctx, targets)) };
  // CR 107.3c, 202.3, 608.2h (Eldritch Evolution): "mana value X or less, where X is 2 plus the sacrificed creature's mana value": the sum is worked out as the search begins (the sacrificed
  // creature as it last was), and the decision about the cards carries the number, since it is answered after this effect has ended.
  const limit = counted.filter.manaValueAtMost;
  const search =
    typeof limit === 'object' &&
    (limit.kind === 'sum' || (limit.kind === 'manaValueOf' && limit.of.kind === 'sacrificedCost'))
      ? {
          ...counted,
          filter: {
            ...counted.filter,
            manaValueAtMost: Math.max(0, amountOf(state, limit, ctx, targets)),
          },
        }
      : counted;
  const maxBySeat: Record<number, number> = {};
  if (landsBy !== null) {
    for (const seat of seats) maxBySeat[seat] = landsBy[seat] ?? 0;
  } else if (perSeat && effect.maxAmount !== undefined) {
    for (const seat of seats) {
      maxBySeat[seat] = Math.max(
        0,
        amountOf(state, effect.maxAmount, { ...ctx, controller: seat }, targets),
      );
    }
  }
  // CR 608.2b (Gifts Ungiven): the opponent who picks among the cards found.
  const [pickSeat] =
    effect.opponentPicks === undefined
      ? []
      : resolvePlayers(state, effect.opponentPicks.chooser, ctx, targets);
  const one = (seat: SeatId) => ({
    ...(pickSeat === undefined ? {} : { pickSeat }),
    kind: 'search' as const,
    search,
    seat,
    accepted: effect.optional === true ? null : true,
    chosen: null,
    ...(perSeat ? { maxBySeat } : {}),
    ...(controlSeat === undefined ? {} : { controlSeat }),
  });
  const [first, ...later] = seats;
  if (first === undefined) return [];
  return [later.length === 0 ? one(first) : { ...one(first), together: { later, held: [] } }];
}

/** `adapt` (CR 701.46a): the counters go on through `addCounters`, so what changes counters put on a permanent applies. */
function runAdapt(
  state: GameState,
  res: ResolutionContext,
  effect: Extract<Effect, { kind: 'adapt' }>,
  targets: readonly ChosenTarget[],
  flow: Parameters<typeof runEffect>[4],
): StepOutcome {
  const self = state.objects[res.source];
  if (self?.zone !== 'battlefield') return done(state);
  const freed = state.continuousEffects.some(
    (e) => e.change.kind === 'adaptAsThoughFresh' && e.objects.includes(self.id),
  );
  if (!freed && (self.counters['+1/+1'] ?? 0) > 0) return done(state);
  // "The next time ... adapts": this adapting uses up every such effect on the permanent.
  const continuousEffects = state.continuousEffects.flatMap((e) => {
    if (e.change.kind !== 'adaptAsThoughFresh' || !e.objects.includes(self.id)) return [e];
    const objects = e.objects.filter((id) => id !== self.id);
    return objects.length === 0 ? [] : [{ ...e, objects }];
  });
  return runEffect(
    freed ? { ...state, continuousEffects } : state,
    res,
    { kind: 'addCounters', objects: { kind: 'this' }, counter: '+1/+1', count: effect.count },
    targets,
    flow,
  );
}

function runEffect(
  state: GameState,
  res: ResolutionContext,
  effect: Effect,
  targets: readonly ChosenTarget[],
  flow: OrderFlow,
): StepOutcome {
  const ctx = contextOf(state, res);
  const events: GameEvent[] = [];
  let next = state;

  // CR 122.1, 608.2c (Aven Courier, Contractual Safeguard, Crystalline Giant): "put a counter of that kind" puts the kind a `chooseCounterKind` chose earlier in this resolution.
  if (effect.kind === 'addCounters' && effect.counterKind?.kind === 'chosen') {
    const baked = bakeChosenKind(state, res, effect, ctx, targets);
    return baked === null ? done(state) : runEffect(state, res, baked, targets, flow);
  }

  // CR 122.1, 608.2d (Thrull Parasite): "remove a counter from target nonland permanent" removes a counter of the kind chosen earlier in this resolution.
  if (effect.kind === 'removeCounters' && effect.counterKind?.kind === 'chosen') {
    const baked = bakeChosenRemoval(res, effect);
    return baked === null ? done(state) : runEffect(state, res, baked, targets, flow);
  }

  switch (effect.kind) {
    case 'chooseObjects': {
      // CR 701.38a, 608.2d (Elrond of the White Council): "for each fellowship vote, the voter chooses a creature they control": one choice for each vote for the option, by the player who cast it,
      // in the order the votes were cast; the filter is read for that voter as "you" and every choice is remembered under the one id.
      if (effect.perVote !== undefined) {
        const votes = (ctx.voteCast ?? []).filter((c) => c.option === effect.perVote);
        if (effect.ownedByVoter === true) {
          // Expropriate (CR 108.3): the controller chooses, for each vote, a permanent the voter owns that no earlier vote took.
          return done(
            state,
            [],
            votes.map((c, i) => ({
              kind: 'chooseObjects' as const,
              id: effect.id,
              filter: effect.filter,
              count: effect.count,
              exactly: true as const,
              ofPlayer: { seat: c.seat, first: i === 0, owned: true as const },
              unchosen: true as const,
              chosen: null,
            })),
          );
        }
        return done(
          state,
          [],
          votes.map((c, i) => ({
            kind: 'chooseObjects' as const,
            id: effect.id,
            filter: effect.filter,
            count: effect.count,
            ...(effect.exactly === true ? { exactly: true as const } : {}),
            seat: c.seat,
            asVoter: { first: i === 0 },
            chosen: null,
          })),
        );
      }
      // CR 101.4, 608.2d (Sadistic Shell Game): "Starting with the next opponent in turn order, each player chooses a creature you don't control": one choice for each player still in the game, the
      // next opponent first and the controller last, the filter read for the controller, all remembered under the one id.
      if (effect.perPlayer === true) {
        const order = seatsInOrder(state, ctx.controller).filter(
          (seat) => !getSeat(state, seat).hasLost,
        );
        // CR 101.4 (The Horus Heresy): "starting with you" puts the controller first; otherwise the next opponent is first and the controller last.
        // CR 101.4 (Fortunate Few): "you choose, then each other player": the others follow in APNAP order, the active player first.
        const starting =
          effect.unchosen === true
            ? [
                ctx.controller,
                ...seatsInOrder(state, state.turn.activeSeat).filter(
                  (seat) => seat !== ctx.controller && !getSeat(state, seat).hasLost,
                ),
              ]
            : effect.startingWithYou === true
              ? order
              : [...order.slice(1), ...order.slice(0, 1)];
        return done(
          state,
          [],
          starting.map((seat, i) => ({
            kind: 'chooseObjects' as const,
            id: effect.id,
            filter: effect.filter,
            count: effect.count,
            ...(effect.exactly === true ? { exactly: true as const } : {}),
            seat,
            ...(effect.byChoosingPlayer === true ? { asChooser: true as const } : {}),
            ...(effect.unchosen === true ? { unchosen: true as const } : {}),
            joined: { first: i === 0 },
            chosen: null,
          })),
        );
      }
      // CR 101.4, 608.2d (Seize the Spotlight): "for each player who chose fame, gain control of a creature that player controls": one choice for each player who chose the option, by the
      // controller, among the permanents the filter matches that player controls, all remembered under the one id.
      if (effect.perChoice !== undefined) {
        const chose = (ctx.voteCast ?? []).filter(
          (c) => c.option === effect.perChoice && !getSeat(state, c.seat).hasLost,
        );
        return done(
          state,
          [],
          chose.map((c, i) => ({
            kind: 'chooseObjects' as const,
            id: effect.id,
            filter: effect.filter,
            count: effect.count,
            ...(effect.exactly === true ? { exactly: true as const } : {}),
            // Zndrsplt's Judgment (CR 101.4): "each friend ... a creature they control": the player who chose makes the choice, the filter read for them as "you".
            ...(effect.byChoosingPlayer === true ? { seat: c.seat, asChooser: true as const } : {}),
            ofPlayer: { seat: c.seat, first: i === 0 },
            chosen: null,
          })),
        );
      }
      // CR 101.4, 608.2d (Benthic Anomaly): "for each opponent, choose a creature that player controls": one choice for each opponent still in the game, in turn order from the controller,
      // by the controller, among the permanents the filter matches that opponent controls, all remembered under the one id.
      // Riches (CR 101.4, 608.2d): "each opponent chooses a creature they control": with `byChoosingPlayer` each opponent makes their own choice, the filter read for them as "you".
      if (effect.perOpponent === true) {
        const opponents = seatsInOrder(state, ctx.controller).filter(
          (seat) => seat !== ctx.controller && !getSeat(state, seat).hasLost,
        );
        return done(
          state,
          [],
          opponents.map((seat, i) => ({
            kind: 'chooseObjects' as const,
            id: effect.id,
            filter: effect.filter,
            count: effect.count,
            ...(effect.exactly === true ? { exactly: true as const } : {}),
            ...(effect.byChoosingPlayer === true ? { seat, asChooser: true as const } : {}),
            ofPlayer: { seat, first: i === 0 },
            chosen: null,
          })),
        );
      }
      // CR 608.2d (Mirkwood Trapper): "that player chooses": a player the effect names makes the choice; with none left in the game nothing is chosen.
      let chooser: SeatId | undefined;
      if (effect.chooser !== undefined) {
        [chooser] = resolvePlayers(state, effect.chooser, ctx, targets);
        if (chooser === undefined) return done(state);
      }
      // CR 208.1, 608.2c (Kamiz, Obscura Oculus): "with lesser power" than the object the reference names, read now (after the instructions before it): a power the candidates must stay under.
      let filter = effect.filter;
      if (filter.powerLessThan !== undefined) {
        const limit =
          resolveObjects(state, filter.powerLessThan, ctx, targets)
            .map((id) => powerOfObject(state, id))
            .find((p) => p !== null) ?? null;
        const { powerLessThan: _ref, ...rest } = filter;
        void _ref;
        // No power to compare with: nothing can be chosen (a limit no power is under).
        filter = {
          ...rest,
          power: { cmp: 'atMost', value: limit === null ? Number.MIN_SAFE_INTEGER : limit - 1 },
        };
      }
      return done(
        state,
        [],
        [
          {
            kind: 'chooseObjects',
            id: effect.id,
            filter,
            count: effect.count,
            ...(effect.exactly === true ? { exactly: true as const } : {}),
            ...(effect.hostsSource === true ? { hostsSource: true as const } : {}),
            ...(effect.automatic === true ? { automatic: true as const } : {}),
            ...(chooser === undefined ? {} : { seat: chooser }),
            ...(effect.anyNumber === true ? { anyNumber: true as const } : {}),
            ...(effect.differentNames === true ? { differentNames: true as const } : {}),
            ...(effect.differentPowers === true ? { differentPowers: true as const } : {}),
            ...(effect.fromMoved === true ? { fromMoved: true as const } : {}),
            ...(effect.damageSource === true ? { damageSource: true as const } : {}),
            ...(effect.fromChosen === undefined ? {} : { fromChosen: effect.fromChosen }),
            ...(effect.append === true
              ? { joined: { first: false }, unchosen: true as const }
              : {}),
            ...(effect.fromTarget === undefined
              ? {}
              : {
                  fromTargetObjects: resolveObjects(
                    state,
                    { kind: 'target', id: effect.fromTarget },
                    ctx,
                    targets,
                  ),
                }),
            ...(effect.atRandom === true ? { atRandom: true as const } : {}),
            chosen: null,
          },
        ],
      );
    }
    case 'chooseColor':
      return done(state, [], [{ kind: 'chooseColor', chosen: null }]);
    case 'chooseCardName':
      // CR 201.4, 101.4 (Predict, Conundrum Sphinx): the controller chooses, or each player the selector names, one after the other, the active player first.
      return done(
        state,
        [],
        (effect.players === undefined
          ? [res.controller]
          : apnapOrder(state, resolvePlayers(state, effect.players, ctx, targets))
        ).map((seat) => ({
          kind: 'chooseCardName' as const,
          seat,
          chosen: null,
          ...(effect.creature === true ? { creature: true as const } : {}),
          ...(effect.remember === true ? { remember: true as const } : {}),
        })),
      );
    case 'chooseCounterKind':
      return done(
        state,
        [],
        [
          {
            kind: 'chooseCounterKind',
            from: effect.from,
            random: effect.random === true,
            chosen: null,
          },
        ],
      );
    case 'chooseCommanderValue':
      return done(state, [], [{ kind: 'chooseCommanderValue', zones: effect.zones, chosen: null }]);
    case 'chooseCreatureType':
      if (effect.basicLandType === true) {
        // CR 205.3i, 305.6, 608.2d (Tideshaper Mystic): "the basic land type of your choice".
        return done(state, [], [{ kind: 'chooseCreatureType', chosen: null, basicLandType: true }]);
      }
      if (effect.landType !== undefined) {
        // CR 205.3i, 608.2d (March from Velis Vel): "Choose a nonbasic land type".
        return done(
          state,
          [],
          [{ kind: 'chooseCreatureType', chosen: null, landType: 'nonbasic' }],
        );
      }
      if (effect.planeswalker === true) {
        return done(state, [], [{ kind: 'chooseCreatureType', chosen: null, planeswalker: true }]);
      }
      if (effect.permanentType === true) {
        // CR 110.4, 608.2d (Creeping Renaissance): "Choose a permanent type".
        return done(state, [], [{ kind: 'chooseCreatureType', chosen: null, permanentType: true }]);
      }
      // CR 101.4 (Harsh Mercy): each player the selector names chooses in turn, the active player first; one question each.
      return done(
        state,
        [],
        effect.players === undefined
          ? [{ kind: 'chooseCreatureType', chosen: null }]
          : resolvePlayers(state, effect.players, ctx, targets).map((seat) => ({
              kind: 'chooseCreatureType' as const,
              chosen: null,
              seat,
            })),
      );
    case 'addManaCombination': {
      // CR 106.1b, 608.2d (Xenagos, the Reveler): the controller chooses how many of the first color; the rest are the second (rules/choose-number.ts).
      const total = amountOf(state, effect.amount, ctx, targets);
      if (total <= 0) return done(state);
      const restriction =
        effect.spendOnly === undefined
          ? null
          : spendRestrictionOf({ spendOnly: effect.spendOnly } as ManaAbility);
      return done(
        state,
        [],
        [
          {
            kind: 'chooseNumber',
            seat: res.controller,
            min: 0,
            max: total,
            amount: null,
            manaSplit: effect.colors,
            // CR 106.6 (Klauth): "Spend this mana only to cast spells".
            ...(restriction === null ? {} : { restriction }),
            ...(effect.staysUntilEndOfTurn === true ? { stays: true as const } : {}),
          },
        ],
      );
    }
    case 'chooseNumber':
      // Tibalt's Trickery ("Choose 1, 2, or 3 at random"): the seeded generator picks, and the number is public.
      if (effect.atRandom === true) {
        const [chosenNumber, rng] = pickRandom(
          Array.from({ length: effect.max - effect.min + 1 }, (_, i) => effect.min + i),
          state.rng,
        );
        return {
          ...done({ ...state, rng }, [
            {
              kind: 'optionChosen',
              seat: res.controller,
              source: res.object,
              purpose: 'randomNumber',
              option: String(chosenNumber),
            },
          ]),
          chosenNumber,
        };
      }
      // CR 608.2d (Expel the Interlopers): the controller chooses a whole number from `min` to `max`.
      return done(
        state,
        [],
        [
          {
            kind: 'chooseNumber',
            seat: res.controller,
            min: effect.min,
            max: effect.max,
            amount: null,
          },
        ],
      );
    case 'sequence':
      // CR 608.2c: one instruction after the other; each is a `step`, so the triggers of the ones before are checked before it runs (`continueResolution`).
      // CR 508.4: "put onto the battlefield tapped and attacking" is one instruction: the permanent enters attacking, so the `enterAttacking` half is no step of its own and an
      // enters trigger sees the permanent attacking ("When this creature enters from your hand, if it's attacking", Thousand-Faced Shadow; CR 603.4).
      return done(
        state,
        [],
        effect.effects.map((e) =>
          // CR 603.2c: counters put at the same time as those of the instruction before are no step, so their triggers are found with its.
          e.kind === 'enterAttacking' || putsTogether(e)
            ? { kind: 'effect' as const, effect: e }
            : { kind: 'effect' as const, effect: e, step: true as const },
        ),
      );

    case 'dealDamage':
      return runDealDamage(state, res, effect, ctx, targets, flow);

    case 'dealDividedDamage':
      return runDealDividedDamage(state, res, effect, targets, flow);

    case 'preventDividedDamage': {
      // CR 601.2d, 615.7: one shield for each target still legal, of the share the caster gave it.
      let next = state;
      for (const t of targets) {
        if (t.specId !== effect.to.id || t.share === undefined) continue;
        const made = runPreventDamage(
          next,
          {
            kind: 'preventDamage',
            scope: 'all',
            amount: t.share,
            to: effect.to,
            duration: 'untilEndOfTurn',
          },
          ctx,
          [t],
        );
        next = made.state;
      }
      return done(next);
    }

    case 'dealDamageFromEach':
      // CR 120.3 (Sarkhan the Masterless): each source deals its own damage.
      return runDealDamageFromEach(state, effect, ctx, targets, flow);

    case 'dealDamageToSelf':
      // CR 120.3 (Lorehold group 1): "Each creature deals damage to itself equal to its power."
      return runDealDamageToSelf(state, effect, ctx, targets, flow);

    case 'dealDamageToController':
      // CR 120.3, 109.4 (issue 279): "Each creature deals 1 damage to its controller."
      return runDealDamageToController(state, effect, ctx, targets, flow);

    case 'destroy': {
      // CR 701.8 (Destroy): indestructible permanents are not destroyed (CR 702.12b).
      let named = resolveObjects(state, effect.objects, ctx, targets);
      if (effect.oneAtRandomWith !== undefined) {
        // Capricious Efreet (CR 608.2b): one of the targets still legal is picked before anything else is looked at.
        const pool = [
          ...new Set([
            ...named,
            ...effect.oneAtRandomWith.flatMap((ref) => resolveObjects(state, ref, ctx, targets)),
          ]),
        ].filter((id) => state.objects[id]?.zone === 'battlefield');
        const [order, rng] = shuffle(pool, state.rng);
        // Only `next` advances: a question below runs the instruction again from `state`, and picks the same one.
        next = { ...next, rng };
        named = order.slice(0, 1);
      }
      const ids = named.filter((id) => {
        const obj = state.objects[id];
        if (obj?.zone !== 'battlefield') return false;
        return !derive(state, obj).abilities.some(
          (a) => a.kind === 'keyword' && a.keyword.kind === 'indestructible',
        );
      });
      // CR 701.19a (D-120): a regeneration shield replaces the destruction, unless it "can't be regenerated"
      // (CR 701.19c); so does the Umbra armor of an Aura on it (CR 702.89a, D-417). The shields are used as the destruction
      // happens, before anything is moved. With two or more effects the controller of the permanent chooses (CR 616.1, D-418):
      // the instruction asks and runs again from this state with the answer.
      const destroyed = new Set<ObjectId>();
      for (const id of ids) {
        const replaced = settleDestruction(
          next,
          id,
          effect.cantBeRegenerated === true,
          flow,
          'resolution',
        );
        if (replaced.kind === 'asked') return asking(state, replaced);
        if (replaced.kind === 'destroyed') {
          destroyed.add(id);
          continue;
        }
        next = replaced.state;
        events.push(...replaced.events);
        for (const other of replaced.destroyed ?? []) destroyed.add(other);
      }
      // D-131: "for each creature destroyed this way" counts the permanents the effect destroyed.
      // D-283 (CR 603.10a): they die together, so what each was is recorded before the first moves.
      // CR 701.8a, 608.2 (Cobra Trap): what this spell or ability destroyed, by whom, for "was destroyed this turn by a spell or ability an opponent controlled".
      // The moves carry who destroyed, and a permanent is logged only as it really goes to a graveyard: one a replacement sends elsewhere ("exile it instead") was not destroyed (CR 614.1).
      const together = recordTogether(
        next,
        withReplacers(
          moveInstructions(
            [...destroyed].filter((id) => next.objects[id]?.zone === 'battlefield'),
            'graveyard',
          ).map(
            (m): Instruction => (m.kind === 'move' ? { ...m, destroyedBy: res.controller } : m),
          ),
          next,
        ),
      );
      return {
        ...done(together.state, events, together.instructions),
        lastMoved: [],
        // CR 608.2c, 701.8: "you may destroy ...": doing it is destroying at least one permanent, which "if you do" reads.
        performed: destroyed.size > 0 ? 1 : 0,
        thisWay: {
          destroyed: destroyed.size,
          // CR 608.2c, 400.7: the old ids of what was destroyed, for "for each permanent put into a graveyard this way" (`ObjectRef` `putIntoGraveyardThisWay`); left out when nothing was.
          ...(destroyed.size === 0 ? {} : { destroyedObjects: [...destroyed] }),
          // CR 202.3, 608.2h: "the total mana value of permanents destroyed this way": each as it last existed on the battlefield (before it moved); a token has the value its copiable
          // mana cost gives it (a token that is no copy has none: 0).
          destroyedValue: [...destroyed].reduce((total, id) => {
            const obj = state.objects[id];
            return obj === undefined
              ? total
              : total + manaValueOfCost(derive(state, obj).manaCost, obj);
          }, 0),
          // CR 701.8, 608.2h: the creatures each player controlled that were destroyed, by player, as they were just before they died.
          ...destroyedCreaturesByPlayer(state, [...destroyed]),
          ...destroyedLandsByPlayer(state, [...destroyed]),
          // CR 701.8, 608.2h (D-230): the nontoken creatures of the controller of the effect, as they were as they were destroyed (before they moved).
          // CR 701.8, 608.2h: the nontoken creatures destroyed, whoever controlled them, as they were as they were destroyed.
          destroyedNontokenCreatures: [...destroyed].filter((id) => {
            const obj = state.objects[id];
            return (
              obj !== undefined &&
              obj.token === null &&
              derive(state, obj).types.includes('creature')
            );
          }).length,
          // CR 701.8, 608.2h (Join the Collective): the creatures destroyed that were not artifacts as they were destroyed, tokens included.
          destroyedNonartifactCreatures: [...destroyed].filter((id) => {
            const obj = state.objects[id];
            if (obj === undefined) return false;
            const types = derive(state, obj).types;
            return types.includes('creature') && !types.includes('artifact');
          }).length,
          // CR 701.8, 608.2h (Kaya's Wrath): the creatures of the controller of the effect that were destroyed, tokens included, as they were as they were destroyed.
          destroyedOwnCreatures: [...destroyed].filter((id) => {
            const obj = state.objects[id];
            return (
              obj !== undefined &&
              controllerOf(state, obj) === res.controller &&
              derive(state, obj).types.includes('creature')
            );
          }).length,
          destroyedOwnNontoken: [...destroyed].filter((id) => {
            const obj = state.objects[id];
            return (
              obj !== undefined &&
              obj.token === null &&
              controllerOf(state, obj) === res.controller &&
              derive(state, obj).types.includes('creature')
            );
          }).length,
        },
      };
    }

    case 'balance': {
      // CR 101.4, 608.2d, 701.21a, 701.9 (Magus of the Balance): every player counts what they have; each keeps the smallest number, chosen in APNAP order, and the rest go at once.
      const seats = resolvePlayers(state, { kind: 'eachPlayer' }, ctx, targets);
      const [first, ...later] = seats;
      if (first === undefined) return done(state);
      if (effect.what === 'hand') {
        const keep = Math.min(...seats.map((seat) => getSeat(state, seat).hand.length));
        return done(
          state,
          [],
          [
            {
              kind: 'discard' as const,
              seat: first,
              count: 0,
              leave: keep,
              chosen: null,
              ...(later.length === 0 ? {} : { together: { later, held: [] } }),
            },
          ],
        );
      }
      const filter: ObjectFilter =
        effect.what === 'lands' ? { types: ['land'] } : { types: ['creature'] };
      const keep = Math.min(
        ...seats.map((seat) => controlledCandidates(state, seat, res.source, filter).length),
      );
      return done(
        state,
        [],
        [
          {
            kind: 'chooseSacrifice' as const,
            filter,
            count: 0,
            keepCountExactly: keep,
            chosen: null,
            seat: first,
            ...(later.length === 0 ? {} : { together: { later, held: [] } }),
          },
        ],
      );
    }

    case 'chooseParty': {
      // CR 700.8d, 101.4 (Stick Together): every player the effect names chooses a party, the active player first; nothing is sacrificed until the last has chosen.
      const first = partyInstruction(resolvePlayers(state, effect.players, ctx, targets));
      return first === null ? done(state) : done(state, [], [first]);
    }

    case 'keepOrSacrifice': {
      // CR 101.4, 608.2d (Slaughter the Strong): every player the effect names chooses, the active player first, then nothing is sacrificed until the last has chosen.
      const seats = resolvePlayers(state, effect.players, ctx, targets);
      const [first, ...later] = seats;
      if (first === undefined) return done(state);
      return done(
        state,
        [],
        [
          {
            kind: 'chooseSacrifice' as const,
            filter: effect.filter,
            count: 0,
            ...(effect.totalPowerAtMost === undefined
              ? {}
              : { keepPowerAtMost: effect.totalPowerAtMost }),
            ...(effect.keepAtMost === undefined ? {} : { keepCountAtMost: effect.keepAtMost }),
            ...(effect.keepExactly === undefined ? {} : { keepCountExactly: effect.keepExactly }),
            chosen: null,
            seat: first,
            ...(later.length === 0 ? {} : { together: { later, held: [] } }),
          },
        ],
      );
    }

    case 'sacrifice': {
      // CR 701.21: "sacrifice a creature" is the controller's choice (CR 608.2d); "sacrifice this"
      // and "sacrifice all ..." name the permanents. Only permanents the controller controls can be
      // sacrificed (CR 701.21a), which the instruction checks as it runs.
      const what = effect.objects;
      if (what.kind === 'choose') {
        // D-110: "Defending player sacrifices two permanents": each player the effect names chooses among
        // their own permanents (CR 701.21a); without `player` the controller of the effect does.
        const sacrificers: (SeatId | undefined)[] =
          effect.player === undefined
            ? [res.controller]
            : resolvePlayers(state, effect.player, ctx, targets);
        // D-485 (CR 608.2b, 701.21a): a player named by a selector that names nobody now ("any number of target players" with none chosen, a target that has left the game)
        // sacrifices nothing; the controller of the effect does not take their place.
        if (effect.player !== undefined && sacrificers.length === 0) return done(state);
        // D-131: the number may be an amount ("each player sacrifices X creatures"), read as the effect runs.
        // D-135: "any number" is no number at all: the player chooses none to all of the candidates.
        const fraction = what.fractionOfOwn;
        const count =
          what.anyNumber === true || fraction !== undefined
            ? 0
            : amountOf(state, what.count ?? 1, ctx, targets);
        if (count <= 0 && what.anyNumber !== true && fraction === undefined) return done(state);
        const first = sacrificers[0];
        const later = sacrificers.flatMap((seat) => (seat === undefined ? [] : [seat])).slice(1);
        return done(
          state,
          [],
          [
            {
              kind: 'chooseSacrifice' as const,
              filter: what.filter,
              count,
              chosen: null,
              // CR 702.110b (Exploit): the creature whose ability this is exploits what is sacrificed.
              ...(effect.exploit === true ? { exploiter: res.source } : {}),
              ...(what.anyNumber === true ? { anyNumber: true as const } : {}),
              ...(what.atLeastOne === true ? { atLeastOne: true as const } : {}),
              ...(what.upTo === true ? { upTo: true as const } : {}),
              ...(what.greatest === undefined ? {} : { greatest: what.greatest }),
              ...(what.least === undefined ? {} : { least: what.least }),
              ...(what.fromTriggerSources === true ? { fromTriggerSources: true as const } : {}),
              ...(what.dealtCombatDamageToYou === true
                ? { dealtCombatDamageToYou: true as const }
                : {}),
              ...(fraction === undefined ? {} : { fractionOfOwn: fraction }),
              ...(first === undefined ? {} : { seat: first }),
              // CR 101.4: with several players, they all choose (active player first) before any sacrifice happens.
              ...(later.length === 0 ? {} : { together: { later, held: [] } }),
            },
          ],
        );
      }
      const ids = resolveObjects(state, what, ctx, targets);
      if (effect.byController === true) {
        // D-196: "the blocking creature's controller sacrifices it": each permanent is sacrificed by the player who controls it as this
        // resolves (CR 701.21a), the players in the order CR 101.4 gives; one that has left the battlefield is skipped.
        const seats = ids.flatMap((id) => {
          const o = state.objects[id];
          return o?.zone === 'battlefield' ? [controllerOf(state, o)] : [];
        });
        const together = recordTogether(
          state,
          apnapOrder(state, seats).flatMap((seat) =>
            sacrificeInstructions(
              ids.filter((id) => {
                const o = state.objects[id];
                return o?.zone === 'battlefield' && controllerOf(state, o) === seat;
              }),
              seat,
            ),
          ),
        );
        return done(together.state, [], together.instructions);
      }
      if (what.kind === 'each') {
        // CR 701.21a (D-139): "each player sacrifices all permanents they control that ...": every permanent the filter
        // names is sacrificed by its own controller, the players in the order CR 101.4 gives.
        const order = apnapOrder(
          state,
          ids.flatMap((id) => {
            const o = state.objects[id];
            return o === undefined ? [] : [controllerOf(state, o)];
          }),
        );
        // D-283 (CR 603.10a): sacrificed together, so what each was is recorded before the first moves.
        const together = recordTogether(
          state,
          order.flatMap((seat) =>
            sacrificeInstructions(
              ids.filter((id) => {
                const o = state.objects[id];
                return o !== undefined && controllerOf(state, o) === seat;
              }),
              seat,
            ),
          ),
        );
        return done(together.state, [], together.instructions);
      }
      // D-283 (CR 603.10a): sacrificed together, so what each was is recorded before the first moves.
      const together = recordTogether(state, sacrificeInstructions(ids));
      return done(together.state, [], together.instructions);
    }

    case 'exile': {
      const named = resolveObjects(state, effect.objects, ctx, targets)
        // CR 400.7, 603.10a (D-230): "exile it" in a trigger about a permanent that died: the permanent is gone, the card it became is the one in the graveyard.
        .flatMap((id) =>
          effect.objects.kind === 'triggerSubject' &&
          effect.fromZone === undefined &&
          state.objects[id] === undefined
            ? graveyardSuccessors(state, id)
            : [id],
        )
        // CR 400.7 (Tinybones, Bauble Burglar): "exile it from their graveyard": only an object still in that zone, never a new object it became.
        .filter(
          (id) =>
            state.objects[id] !== undefined &&
            (effect.fromZone === undefined || state.objects[id]?.zone === effect.fromZone) &&
            !sparedFromOwnTrigger(state, id),
        );
      // Issue 121 (Arcane Bombardment, CR 701.13, 701.9b analogue): "exile an instant or sorcery card at random from your graveyard": the one card is picked by the game's seeded generator.
      // Issue 97 (Kefka, CR 101.4): `perOwner`: one pick for each owner, the owners in APNAP order, each pick drawing from the generator in turn.
      let ids: readonly ObjectId[] = named;
      let drawn = state;
      if (effect.atRandom === true && effect.perOwner === true) {
        ids = [];
        for (const owner of apnapOrder(
          state,
          named.flatMap((id) => {
            const o = state.objects[id];
            return o === undefined ? [] : [o.owner];
          }),
        )) {
          const own = named.filter((id) => state.objects[id]?.owner === owner);
          if (own.length > 1) {
            const [one, rng] = pickRandom(own, drawn.rng);
            ids = [...ids, one];
            drawn = { ...drawn, rng };
          } else ids = [...ids, ...own];
        }
      } else if (effect.atRandom === true && named.length > 1) {
        const [one, rng] = pickRandom(named, state.rng);
        ids = [one];
        drawn = { ...state, rng };
      }
      // CR 610.3a, 610.3b (D-149): "until this leaves the battlefield": if it already has, as the exile would happen, nothing moves.
      if (
        effect.until === 'sourceLeaves' &&
        (res.source === null || state.objects[res.source]?.zone !== 'battlefield')
      ) {
        return done(state);
      }
      // CR 610.3a, 610.3b, 608.2b: "until target enchantment you control leaves the battlefield": the permanent is another target; if it has left or is no longer a legal target, nothing is exiled.
      const untilTarget =
        effect.until === 'targetLeaves' && effect.untilTarget !== undefined
          ? resolveObjects(state, effect.untilTarget, ctx, targets)[0]
          : undefined;
      if (
        effect.until === 'targetLeaves' &&
        (untilTarget === undefined || state.objects[untilTarget]?.zone !== 'battlefield')
      ) {
        return done(state);
      }
      // CR 610.3b (D-231): "until an opponent becomes the monarch": if an opponent did after the ability triggered (it went on the stack then), nothing is exiled.
      if (effect.until === 'opponentBecomesMonarch') {
        const since = state.objects[res.object]?.timestamp ?? 0;
        const early = Object.entries(state.monarchBecameAt ?? {}).some(
          ([seat, stamp]) => Number(seat) !== res.controller && stamp > since,
        );
        if (early) return done(state);
      }
      // CR 607.2a (D-139): "exiled with this creature": the permanent the ability belongs to remembers the cards it exiles.
      const link = {
        ...(effect.linked === true ? { linkTo: res.source } : {}),
        // CR 610.3 (D-149): the card is returned when the permanent leaves the battlefield.
        ...(effect.until === 'sourceLeaves' ? { untilLeaves: res.source } : {}),
        ...(untilTarget === undefined ? {} : { untilLeaves: untilTarget }),
        ...(effect.until === 'opponentBecomesMonarch' && res.source !== null
          ? { untilMonarch: res.source }
          : {}),
      };
      // D-283 (CR 603.10a): exiled together, so what each was is recorded before the first moves.
      const together = recordTogether(
        drawn,
        moveInstructions(ids, 'exile').map((i) => {
          if (i.kind !== 'move') return i;
          // Oversimplify (CR 608.2h): the power and the controller of each creature as it is before any of them leaves, for "the total power of creatures they controlled that were exiled this way".
          const obj = state.objects[i.object];
          const lost =
            obj !== undefined &&
            obj.zone === 'battlefield' &&
            derive(state, obj).types.includes('creature')
              ? {
                  exiledPower: {
                    seat: controllerOf(state, obj),
                    power: Math.max(0, derive(state, obj).power ?? 0),
                  },
                }
              : {};
          // CR 608.2c (Grey Host Reinforcements): a creature card, in a graveyard or anywhere else, is counted when it really goes to exile; a token is not a card.
          const creatureCard =
            obj !== undefined && obj.token === null && derive(state, obj).types.includes('creature')
              ? { countsCreatureCard: true as const }
              : {};
          // CR 608.2c (Canoptek Scarab Swarm): an artifact or land card that really goes to exile is counted too.
          const artifactOrLandCard =
            obj !== undefined &&
            obj.token === null &&
            derive(state, obj).types.some((t) => t === 'artifact' || t === 'land')
              ? { countsArtifactOrLandCard: true as const }
              : {};
          return {
            ...i,
            ...link,
            ...lost,
            ...creatureCard,
            ...artifactOrLandCard,
            // CR 406.3 (Ghastly Conscription): "in a face-down pile": exiled face down, nobody looking.
            ...(effect.faceDown === true ? { faceDown: true as const } : {}),
          };
        }),
      );
      // Spelltwine (CR 608.2c, 400.7j): "those cards" are the cards of both exiles, so the cards the exile before this one moved stay named by `moved`.
      return effect.alsoMoved === true
        ? done(together.state, [], together.instructions)
        : moving(together.state, together.instructions);
    }

    case 'moveToZone': {
      // CR 122.6, 614.1c, 608.2h (Grave Endeavor): "with a number of +1/+1 counters on it equal to that result": the amount is read once, as the instruction runs, and the permanent
      // enters with that many counters, none for 0.
      if (effect.withCountersAmount !== undefined) {
        const { withCountersAmount: entering, ...rest } = effect;
        // Chief Montgomery Scott (CR 122.6, 614.1c): one amount of counters for each kind, each limited to the card type or subtype it names as the permanent enters.
        const entries: EntryCounter[] = [];
        for (const each of Array.isArray(entering) ? entering : [entering as CountersAmount]) {
          const count = amountOf(state, each.amount, ctx, targets);
          if (count <= 0) continue;
          entries.push({
            counter: each.counter,
            count,
            ...(each.ifType === undefined ? {} : { ifType: each.ifType }),
            ...(each.ifSubtype === undefined ? {} : { ifSubtype: each.ifSubtype }),
            ...(each.ifXInManaCost === undefined ? {} : { ifXInManaCost: each.ifXInManaCost }),
          });
        }
        return runEffect(
          state,
          res,
          entries.length > 0 ? { ...rest, withCounters: entries } : rest,
          targets,
          flow,
        );
      }
      // CR 608.2d: "return a land you control to its owner's hand": the controller chooses.
      // D-139: a card chosen from the hand or the graveyard may also be put onto the battlefield.
      if (
        effect.objects.kind === 'choose' &&
        (effect.to !== 'battlefield' || isCardZoneChoice(effect.objects.filter))
      ) {
        // D-131: the number may be an amount; none to move does nothing.
        if (amountOf(state, effect.objects.count ?? 1, ctx, targets) <= 0) {
          return { ...done(state), lastMoved: [] };
        }
        const sel = effect.objects;
        // CR 608.2d, 800.4a (Neyam Shai Murad): "that player chooses": a player who is no longer in the game chooses nothing.
        if (
          sel.chosenBy === 'triggerPlayer' &&
          (ctx.triggerPlayer === undefined || getSeat(state, ctx.triggerPlayer).hasLost)
        ) {
          return { ...done(state), lastMoved: [] };
        }
        // CR 303.4f, 303.4g (Liberated Livestock): "... onto the battlefield attached to it": the object it names, which must still be on the battlefield; the cards that cannot enter attached to it
        // are not offered (`runChooseMove`). CR 301.5e, 303.4i: when that object is gone, an Aura is not offered and any other card enters unattached (`attachGone`).
        let attachedTo: ObjectId | undefined;
        let attachGone = false;
        if (effect.attachTo !== undefined && effect.to === 'battlefield') {
          [attachedTo] = resolveObjects(state, effect.attachTo, ctx, targets).filter(
            (id) => state.objects[id]?.zone === 'battlefield',
          );
          attachGone = attachedTo === undefined;
        }
        // CR 608.2d, 101.4 (Dispersal): "each opponent returns a nonland permanent they control ... to its owner's hand": each player the selector names chooses among their own
        // permanents, in APNAP order, and the permanents chosen move together once the last has chosen.
        if (sel.players !== undefined) {
          const [first, ...later] = apnapOrder(
            state,
            resolvePlayers(state, sel.players, ctx, targets),
          );
          if (first === undefined) return { ...done(state), lastMoved: [] };
          // CR 610.3a, 610.3b (Foreboding Steamboat): "until ~ leaves the battlefield": if it has left already, as the exile would happen, nothing is exiled.
          if (
            effect.until === 'sourceLeaves' &&
            (res.source === null || state.objects[res.source]?.zone !== 'battlefield')
          ) {
            return { ...done(state), lastMoved: [] };
          }
          const returning = {
            kind: 'chooseMove' as const,
            ...(effect.linked === true && res.source !== null ? { linkTo: res.source } : {}),
            ...(effect.until === 'sourceLeaves' && res.source !== null
              ? { untilLeaves: res.source }
              : {}),
            filter: sel.filter,
            count: amountOf(state, sel.count ?? 1, ctx, targets),
            to: effect.to,
            position: effect.position ?? 'top',
            ...(sel.greatest === undefined ? {} : { greatest: sel.greatest }),
            seat: first,
            chosen: null,
          };
          return {
            ...done(
              state,
              [],
              [later.length === 0 ? returning : { ...returning, together: { later, held: [] } }],
            ),
            lastMoved: [],
          };
        }
        // CR 610.3a, 610.3b (Glorious Protector): "... until this creature leaves the battlefield": if it has left already, as the exile would happen, nothing is exiled.
        if (
          effect.untilSourceLeaves === true &&
          (res.source === null || state.objects[res.source]?.zone !== 'battlefield')
        ) {
          return { ...done(state), lastMoved: [] };
        }
        // Summon: Valefor (CR 608.2d, 101.4): "Each opponent chooses a creature with the greatest mana value among creatures they control. Return those creatures ...": each player the effect names
        // chooses among their own permanents, in APNAP order, and the permanents chosen move once the last has chosen.
        const choosers =
          effect.player === undefined
            ? undefined
            : resolvePlayers(state, effect.player, ctx, targets);
        if (choosers !== undefined && choosers.length === 0)
          return { ...done(state), lastMoved: [] };
        const [firstChooser, ...laterChoosers] = choosers ?? [];
        // Cruelclaw's Heist (CR 701.20a, 402.3): "Target opponent reveals their hand": every card of that hand is shown to all players before the choice.
        // Valki, God of Lies (CR 701.20a, 608.2d): "Each opponent reveals their hand. For each opponent, exile a creature card they revealed this way": a selector that names several players
        // reveals each hand and makes one choice for each hand, the controller choosing among the cards of that hand.
        const handOwners =
          sel.fromHandOf === undefined ? [] : resolvePlayers(state, sel.fromHandOf, ctx, targets);
        const revealEvents: GameEvent[] = [];
        if (sel.revealHand === true && sel.fromHandOf !== undefined) {
          for (const owner of handOwners) {
            const shown = (state.seats[owner]?.hand ?? []).flatMap((id) => {
              const card = state.objects[id];
              return card?.card == null
                ? []
                : [{ card: card.card, name: derive(state, card).name }];
            });
            if (shown.length > 0) {
              revealEvents.push({
                kind: 'cardsRevealed',
                seat: owner,
                cards: shown.map((c) => c.card),
                names: shown.map((c) => c.name),
                from: 'hand',
              });
            }
          }
        }
        // King Narfi's Betrayal (CR 608.2d, 607.2a): "you may exile a creature or planeswalker card from each graveyard": one choice for each graveyard.
        const graveyards =
          sel.eachGraveyard === true ? seatsInOrder(state, res.controller) : [undefined];
        // One choice for each hand when the selector names several players (the hand owner of each choice); one player's hand is the one choice.
        const hands =
          sel.fromHandOf !== undefined && handOwners.length > 1 ? handOwners : [undefined];
        const allChoices = graveyards.flatMap((graveyard) =>
          hands.map((hand) => ({ graveyard, hand })),
        );
        // Ghouls' Night Out (CR 608.2d, 400.7, 603.6a): "For each player, choose a creature card in that player's graveyard. Put those cards onto the battlefield under your control": the
        // choices are made one graveyard after the other, in one chain, and the cards chosen enter as one move once the last has been chosen (`together` with `laterGraveyards`).
        const grouped = sel.eachGraveyard === true && effect.to === 'battlefield';
        const choices = grouped ? allChoices.slice(0, 1) : allChoices;
        return {
          ...done(
            state,
            revealEvents,
            choices.map(({ graveyard, hand }) => ({
              kind: 'chooseMove' as const,
              ...(graveyard === undefined ? {} : { graveyardOf: graveyard }),
              // Realmbreaker (CR 404.1, 608.2d): "a land card from their graveyard": the graveyard of the one player the selector names (nothing to choose when it names none).
              ...(sel.fromGraveyardOf === undefined
                ? {}
                : (() => {
                    const [owner] = resolvePlayers(state, sel.fromGraveyardOf, ctx, targets);
                    return owner === undefined ? { among: [] } : { graveyardOf: owner };
                  })()),
              ...(effect.linked === true && res.source !== null ? { linkTo: res.source } : {}),
              ...(effect.faceDown === true ? { faceDown: true as const } : {}),
              ...(effect.untilSourceLeaves === true && res.source !== null
                ? { untilLeaves: res.source }
                : {}),
              // CR 400.7 (Kodama of the East Tree): "put onto the battlefield with this ability": the chosen card's new permanent remembers the source.
              ...(effect.putWithSource === true &&
              effect.to === 'battlefield' &&
              res.source !== null
                ? { putWith: res.source }
                : {}),
              // CR 608.2d: "any number of non-Angel creatures you control": none up to all of the candidates.
              ...(sel.anyNumber === true && sel.minCardTypes === undefined
                ? { anyNumber: true as const }
                : {}),
              ...(firstChooser === undefined ? {} : { seat: firstChooser }),
              ...(laterChoosers.length === 0
                ? {}
                : { together: { later: laterChoosers, held: [] } }),
              ...(grouped
                ? {
                    together: {
                      distinct: true as const,
                      later: [],
                      held: [],
                      laterGraveyards: graveyards
                        .flatMap((g) => (g === undefined ? [] : [g]))
                        .slice(1),
                    },
                  }
                : {}),
              ...(sel.greatest === undefined ? {} : { greatest: sel.greatest }),
              ...(sel.least === undefined ? {} : { least: sel.least }),
              filter: fixedLimit(state, sel.filter, ctx, targets),
              // Issue 102, 509 (Tasigur): "of an opponent's choice": the opponent the controller chose (`chooseOpponent`, CR 801.5a), the only one when one is left.
              ...(sel.chosenBy === 'opponent' && opponentOf(state, res) !== undefined
                ? { decider: opponentOf(state, res) as SeatId }
                : {}),
              // CR 608.2d, 603.2 (Neyam Shai Murad): "that player chooses a permanent card in your graveyard": the player the trigger is about is asked.
              ...(sel.chosenBy === 'triggerPlayer' && ctx.triggerPlayer !== undefined
                ? { decider: ctx.triggerPlayer }
                : {}),
              count: amountOf(state, sel.count ?? 1, ctx, targets),
              to: effect.to,
              position: effect.position ?? 'top',
              ...(effect.faceDownAs === 'manifest' ? { entersFaceDown: 'manifest' as const } : {}),
              ...(sel.optional === true ? { optional: true as const } : {}),
              // CR 608.2c (Roots of Wisdom): "If you can't" reads this choice alone, not the mill before it.
              ...(sel.startsDid === true ? { startsDid: true as const } : {}),
              ...(sel.alsoGraveyard === true ? { alsoGraveyard: true as const } : {}),
              ...(sel.alsoCommand === true ? { alsoCommand: true as const } : {}),
              ...(attachedTo === undefined ? {} : { attachTo: attachedTo }),
              ...(attachGone ? { attachGone: true as const } : {}),
              // "Put a creature card from defending player's hand": the hand of the one player the selector names (nothing to choose when it names none).
              ...(sel.fromHandOf === undefined
                ? {}
                : (() => {
                    const owner = hand ?? handOwners[0];
                    return owner === undefined
                      ? { among: [] }
                      : {
                          handOf: owner,
                          ...(sel.revealHand === true ? { shown: true as const } : {}),
                        };
                  })()),
              // Duress (CR 701.9, 608.2d): "That player discards that card": the owner of the revealed hand discards what the controller chose.
              ...(effect.discard === true ? { discard: true as const } : {}),
              // Oblivion Sower (CR 108.3, 608.2d): "land cards that player owns from exile": the cards in exile the player owns, whenever they were exiled.
              ...(sel.fromExileOf === undefined
                ? {}
                : (() => {
                    const [owner] = resolvePlayers(state, sel.fromExileOf, ctx, targets);
                    return {
                      among:
                        owner === undefined
                          ? []
                          : state.exile.filter((id) => {
                              const o = state.objects[id];
                              // CR 406.3: a card exiled face down has no characteristics, so it is no card of a kind.
                              return o?.owner === owner && o.exiledFaceDown !== true;
                            }),
                    };
                  })()),
              // D-411: "from among them": only the cards the effect before it moved can be chosen (CR 608.2c).
              ...(sel.fromMoved === true ? { among: ctx.moved ?? [] } : {}),
              // CR 603.2c, 400.7 (Kaito, Dancing Shadow): "return one of them": only the creatures that dealt the combat damage of the batch, still the same permanents.
              ...(sel.fromTriggerSources === true
                ? { amongPermanents: res.triggerCards ?? [] }
                : {}),
              // CR 701.21a, 608.2c (Danse Macabre): "a creature card put into a graveyard this way": the cards the permanents sacrificed earlier in this resolution became.
              ...(sel.fromSacrificed === true
                ? {
                    among: (res.sacrificed ?? []).flatMap((old) =>
                      successorsOf(state, old, (o) => o.zone === 'graveyard'),
                    ),
                  }
                : {}),
              ...(sel.fromAnyGraveyard === true ? { anyOwner: true as const } : {}),
              // CR 205.2a: "any number of cards ... with four or more card types among them".
              ...(sel.minCardTypes === undefined
                ? {}
                : { anyNumber: true as const, minCardTypes: sel.minCardTypes }),
              // CR 201.2b (Eerie Ultimatum): "with different names": no two of the cards chosen share a name.
              ...(sel.differentNames === true ? { differentNames: true as const } : {}),
              // CR 205.2a (Grime Gorger): "up to one card of each card type": no two of the cards chosen share a card type.
              ...(sel.onePerCardType === true ? { onePerCardType: true as const } : {}),
              // CR 202.3 (Technomancer): "with total mana value 6 or less": the cards chosen together stay within the limit.
              ...(sel.totalManaValueAtMost === undefined
                ? {}
                : { totalManaValueAtMost: sel.totalManaValueAtMost }),
              // CR 208.1, 608.2d, 608.2h (Moorland Rescuer): "with total power X or less": the limit is read as the choice begins (X is the power the dying creature last had).
              ...(sel.totalPowerAtMost === undefined
                ? {}
                : {
                    totalPowerAtMost: amountOf(state, sel.totalPowerAtMost, ctx, targets),
                  }),
              ...(sel.exceptSacrificed === true
                ? {
                    among: Object.keys(state.objects).filter(
                      (id) =>
                        !(res.sacrificed ?? []).some((old) => {
                          const sacrificed = state.lki[old]?.object;
                          return (
                            sacrificed !== undefined &&
                            controllerOf(state, sacrificed) === res.controller &&
                            graveyardSuccessors(state, old).includes(id as ObjectId)
                          );
                        }),
                    ) as ObjectId[],
                  }
                : {}),
              ...(effect.to === 'battlefield'
                ? {
                    tapped: effect.tapped ?? false,
                    // CR 110.2a (Kozilek, the Broken Reality): a player who manifests a card from their own hand is the one it enters under.
                    controller:
                      effect.controller ??
                      (choosers === undefined ? ('you' as const) : ('owner' as const)),
                    ...(effect.withCounters === undefined
                      ? {}
                      : { withCounters: effect.withCounters }),
                  }
                : {}),
              chosen: null,
            })),
          ),
          lastMoved: [],
        };
      }
      // Muse Vortex (CR 701.13, 608.2c, 401.4, 400.7): "put the exiled instant and sorcery cards that weren't cast this way into your hand and the rest on the bottom of your library in a
      // random order": of the cards an earlier effect exiled, only those still in exile are split (a card cast is a new object on the stack, CR 400.7); the ones that match go to the hand,
      // each other one goes to the bottom of its owner's library in an order the seeded generator makes.
      if (effect.restToBottomRandom !== undefined) {
        const filter = effect.restToBottomRandom;
        const still = resolveObjects(state, effect.objects as ObjectSelector, ctx, targets).filter(
          (id) => state.objects[id]?.zone === 'exile',
        );
        const keep = still.filter((id) => {
          const card = state.objects[id];
          return (
            card !== undefined && matchesFilter(state, card, { ...filter, zone: 'exile' }, ctx)
          );
        });
        const [order, rng] = shuffle(
          still.filter((id) => !keep.includes(id)),
          state.rng,
        );
        return moving({ ...state, rng }, [
          ...moveInstructions(keep, 'hand').map(
            (m): Instruction => (m.kind === 'move' ? { ...m, countsToHand: true } : m),
          ),
          ...moveInstructions(order, 'library', 'bottom'),
        ]);
      }
      let ids = resolveObjects(state, effect.objects as ObjectSelector, ctx, targets).filter(
        (id) => state.objects[id] !== undefined,
      );
      // D-655 (CR 401.4): "put the rest on the bottom of your library in a random order": the order is the seeded generator's, one after the other.
      let shuffledState = state;
      // CR 701.13 (Negative Zone Portal): "return a card exiled with ~ at random": one of the objects named, picked by the seeded generator.
      if (effect.atRandom === true && ids.length > 1) {
        const [one, rng] = pickRandom(ids, state.rng);
        ids = [one];
        shuffledState = { ...state, rng };
      }
      if (effect.random === true && ids.length > 1) {
        const [order, rng] = shuffle(ids, state.rng);
        ids = order;
        shuffledState = { ...state, rng };
      }
      // CR 110.2a: an object an effect puts onto the battlefield enters under the control of the
      // player performing the effect (the controller of the spell or ability) unless the effect
      // states otherwise, so an effect with no control named means 'you', not the owner. Every
      // other zone has no controller: the card goes to its owner's zone (CR 108.3, 400.3).
      const controller = effect.to === 'battlefield' ? (effect.controller ?? 'you') : undefined;
      // CR 110.2a, 608.2b (The Beamtown Bullies): "target opponent ... puts target creature card ... onto the battlefield under their control": the player the effect names takes the
      // permanent; when that player is no longer there, nothing is put.
      const controlSeat =
        effect.controlledBy === undefined || effect.to !== 'battlefield'
          ? undefined
          : resolvePlayers(state, effect.controlledBy, ctx, targets)[0];
      if (effect.controlledBy !== undefined && controlSeat === undefined) {
        return { ...done(state), lastMoved: [] };
      }
      // CR 401.7, 706.2 (Underdark Rift): "just beneath the top X cards": below the first X cards (the top for 0); a shorter library puts it on the bottom.
      const beneath =
        effect.beneathTop === undefined
          ? undefined
          : amountOf(state, effect.beneathTop, ctx, targets);
      const plainMoves = moveInstructions(
        ids,
        effect.to,
        beneath === undefined ? (effect.position ?? 'top') : beneath <= 0 ? 'top' : beneath + 1,
        effect.tapped ?? false,
        controller,
        effect.withCounters,
      ).map(
        (m): Instruction =>
          m.kind === 'move' && controlSeat !== undefined ? { ...m, controlSeat } : m,
      );
      // CR 400.7, 303.4 (Animate Dead): "Return enchanted creature card to the battlefield ... attach this Aura to it": the permanent remembers it was put there with this Aura.
      const placed =
        effect.putWithSource === true && effect.to === 'battlefield'
          ? plainMoves.map(
              (m): Instruction => (m.kind === 'move' ? { ...m, putWith: res.source } : m),
            )
          : plainMoves;
      // CR 205.1b (Dance of the Manse): "those permanents are 4/4 creatures in addition to their other types": each card enters as that creature.
      const asCreature = effect.asCreature;
      const creatured =
        asCreature !== undefined && effect.to === 'battlefield'
          ? placed.map((m): Instruction => (m.kind === 'move' ? { ...m, asCreature } : m))
          : placed;
      // CR 708.3: "return it to the battlefield face down. It's a Forest land": each card is put onto the battlefield face down, with that status.
      const faced =
        effect.faceDownAs !== undefined && effect.to === 'battlefield'
          ? creatured.map((m): Instruction => {
              if (m.kind !== 'move') return m;
              const down = { ...m, entersFaceDown: effect.faceDownAs ?? ('forestLand' as const) };
              // CR 701.40e: several cards are manifested one at a time, not as one event; the others enter together.
              if (effect.faceDownAs !== 'manifest') return down;
              const { together: _together, ...one } = down;
              return one;
            })
          : creatured;
      // CR 712.14a: "return this card to the battlefield transformed": a card with a back face enters with it up; one with none enters as it is.
      const moves =
        effect.transformed === true && effect.to === 'battlefield'
          ? faced.map(
              (m): Instruction =>
                m.kind === 'move' && hasBackFace(state, m.object) ? { ...m, face: 1 } : m,
            )
          : faced;
      // CR 303.4f (D-149): an Aura card put onto the battlefield chooses what it enchants as it enters.
      // CR 303.4g, 303.4i (D-207): "attached to target creature ...": the effect names the object, so the Aura does not choose; it enters attached to the target
      // when that is still a legal object to enchant, and stays where it is when it is not or the target is gone.
      if (effect.attachTo !== undefined && effect.to === 'battlefield') {
        const [host] = resolveObjects(state, effect.attachTo, ctx, targets).filter(
          (id) => state.objects[id]?.zone === 'battlefield',
        );
        const hostObject = host === undefined ? undefined : state.objects[host];
        // Issue 89 (CR 301.5e, 303.4h, 303.4i): an Aura that cannot be attached to the object stays where it is; an Equipment, or any other card, enters unattached,
        // also when the object is gone (`rules/aura-entry.ts`).
        return moving(
          state,
          // CR 614.12a (Psychic Paper): a card that chooses as it becomes attached is asked before it enters.
          withAttachQuestions(
            state,
            moves.flatMap((m): Instruction[] => {
              if (m.kind !== 'move') return [m];
              const card = state.objects[m.object];
              if (card === undefined) return [m];
              const how = entryAttachment(
                state,
                card,
                hostObject,
                m.controller === 'owner' ? card.owner : res.controller,
              );
              return how === 'stay'
                ? []
                : how === 'attach' && host !== undefined
                  ? [{ ...m, attachTo: host }]
                  : [m];
            }),
            res.controller,
          ),
        );
      }
      // Harold and Bob (CR 303.4f, 613.1d, 613.1f): "It's an Aura enchantment with enchant Forest you control and ...": each card enters as an Aura, choosing what it enchants by the
      // enchant ability the effect gives it, not by the card (a creature card has none).
      if (effect.to === 'battlefield' && effect.asAura !== undefined) {
        return moving(state, withAsAuraEntries(moves, effect.asAura));
      }
      if (effect.to === 'battlefield') {
        return moving(state, withAuraEntries(state, moves, effect.hostTypes));
      }
      // D-283 (CR 603.10a): "return all creatures to their owners' hands" and the like: what each was is recorded before the first moves.
      // The Eagles Are Coming! (CR 608.2c): "for each creature returned to your hand this way": each object that really goes into a hand is counted.
      const together = recordTogether(
        shuffledState,
        effect.to === 'hand'
          ? moves.map((m): Instruction => (m.kind === 'move' ? { ...m, countsToHand: true } : m))
          : moves,
      );
      // CR 401.4 ("on the bottom of their owners' libraries"): once the cards are there, each owner of two or more of them arranges theirs (rules/arrange.ts).
      if (effect.ownersArrange === true && effect.to === 'library') {
        const top = effect.position === 'top' ? { position: 'top' as const } : {};
        return moving(together.state, [...together.instructions, { kind: 'arrangeMoved', ...top }]);
      }
      return moving(together.state, together.instructions);
    }

    case 'counter': {
      // CR 701.6 (Counter): a countered spell is put into its owner's graveyard; a countered
      // ability ceases to exist (moveObject removes non-card objects). CR 101.2: a spell that can't
      // be countered is not, and stays on the stack.
      const ids = resolveObjects(state, effect.objects, ctx, targets).filter((id) =>
        canBeCountered(state, id),
      );
      for (const id of ids) events.push({ kind: 'countered', object: id, by: res.controller });
      // CR 701.6a, 614.1a: "exile it instead of putting it into its owner's graveyard": the card exiled is `moved` for the instructions after this one.
      if (effect.exileInstead === true) {
        return { ...done(state, events, moveInstructions(ids, 'exile')), lastMoved: [] };
      }
      // CR 701.6a, 614.1a: "put it on the bottom of its owner's library instead of into that player's graveyard".
      if (effect.bottomInstead === true) {
        return done(state, events, moveInstructions(ids, 'library', 'bottom'));
      }
      // CR 701.6a, 614.1a, 608.2d (Hinder): "your choice of the top or bottom of its owner's library": the controller of this effect chooses as it resolves, one spell after
      // the other. Bottom is listed first, the usual wish against an opponent's spell.
      if (effect.topOrBottomInstead === true) {
        return counterToLibraryChoice(state, events, ids);
      }
      // CR 701.6a, 614.1a (Memory Lapse, Remand): "put it on top of its owner's library / into its owner's hand instead of into that player's graveyard".
      if (effect.topInstead === true) {
        return done(state, events, moveInstructions(ids, 'library', 'top'));
      }
      if (effect.handInstead === true) {
        return done(state, events, moveInstructions(ids, 'hand'));
      }
      // CR 113.7a, 701.6a (Green Slime): "If a permanent's ability is countered this way, destroy that permanent": the permanents on the battlefield that were the sources of the abilities
      // countered are what `moved` names afterwards. A countered spell names nothing (it is a card that goes to a graveyard, and no instruction reads it).
      const sources = ids.flatMap((id) => {
        const stack = state.objects[id]?.stack;
        const source = stack?.kind === 'ability' ? stack.source : null;
        return source !== null && state.objects[source]?.zone === 'battlefield' ? [source] : [];
      });
      if (sources.length > 0 || ids.some((id) => state.objects[id]?.stack?.kind === 'ability')) {
        return { ...done(state, events, moveInstructions(ids, 'graveyard')), lastMoved: sources };
      }
      return done(state, events, moveInstructions(ids, 'graveyard'));
    }

    case 'counterUnlessPays': {
      // CR 702.21a: the controller of each spell or ability may pay; otherwise it is countered.
      // One that already left the stack is skipped (CR 608.2b). One that can't be countered (CR
      // 101.2) is skipped too, and its controller is not asked: there is nothing to pay to avoid.
      const ids = resolveObjects(state, effect.objects, ctx, targets).filter((id) =>
        canBeCountered(state, id),
      );
      // CR 118.12a, 608.2c (Galadriel group 3): "... unless its controller pays mana equal to the greatest power among creatures you control": the generic mana is read now, as
      // this resolves. Paying {0} is paying nothing, so a spell whose controller owes none is not countered.
      const owed =
        effect.genericAmount === undefined
          ? null
          : amountOf(state, effect.genericAmount, ctx, targets);
      // CR 118.12a (Spell Stutter): "unless its controller pays {2} plus an additional {1} for each Faerie you control": the fixed generic mana of `cost` and the counted amount are
      // one payment of their sum. The validator allows only generic numeric symbols in that fixed part.
      const fixed = effect.cost.reduce(
        (sum, c) =>
          c.kind === 'mana' ? sum + c.symbols.reduce((n, sym) => n + Number(sym), 0) : sum,
        0,
      );
      const total = owed === null ? null : fixed + owed;
      if (total === 0) return done(state);
      const cost: typeof effect.cost =
        total === null ? effect.cost : [{ kind: 'mana', symbols: [String(total)] }];
      return done(
        state,
        [],
        ids.map((object) => ({
          kind: 'counterUnlessPays' as const,
          object,
          cost,
          stage: 'ask' as const,
          // Ward's trigger asks as 'ward'; a target spell ("Counter target spell unless ...") as
          // 'counterUnlessPays' (rules/pay-unless.ts).
          purpose:
            effect.objects.kind === 'target' ? ('counterUnlessPays' as const) : ('ward' as const),
          ...(effect.exileInstead === true ? { exileInstead: true as const } : {}),
        })),
      );
    }

    case 'unlessPays': {
      // CR 118.12a: each player the selector names may pay; the effect happens for each who does not.
      // Run as instructions (rules/pay-unless.ts) because the payer is asked in the middle of this.
      // CR 107.3 (Champions of Minas Tirith): "pay {X}, where X is the number of cards in their hand" is worked out for each player as they are asked; a player with no card
      // in hand has a cost of {0}, paid at once, so nothing is asked and the effect does not happen for them.
      return done(
        state,
        [],
        resolvePlayers(state, effect.player, ctx, targets).flatMap((seat) => {
          // Satya, Aetherflux Genius (CR 107.14, 608.2c): "an amount of {E} equal to its mana value" is worked out now into a plain energy cost (CR 118.5: one of 0 is still
          // asked, the player acknowledging it).
          // CR 107.3, 118.12a (Overencumbered): "pay {1} for each artifact they control" is counted for the player asked ("they" is "you" of the filter), as that player is asked;
          // with none, the cost is {0}, paid at once.
          const cost =
            effect.xIsHandSize === true
              ? costWithHandSizeX(effect.cost, state.seats[seat]?.hand.length ?? 0)
              : effect.xIsCount !== undefined
                ? costWithHandSizeX(
                    effect.cost,
                    countMatching(state, effect.xIsCount, { ...ctx, controller: seat }),
                  )
                : effect.xAmount !== undefined
                  ? costWithHandSizeX(
                      effect.cost,
                      Math.max(0, amountOf(state, effect.xAmount, ctx, targets)),
                    )
                  : costWithAmounts(state, effect.cost, ctx, targets);
          if (cost === null) return [];
          // Indulgent Tormentor (CR 118.12a): the other costs the player may pay, worked out as the first is.
          const orCosts = (effect.orCosts ?? []).map((alt) =>
            costWithAmounts(state, alt, ctx, targets),
          );
          // CR 701.21a (Enchanter's Bane): "unless that player sacrifices it" names the permanent a target chose; worked out now, as the target is now.
          const aimed = cost.find(
            (c) => c.kind === 'sacrifice' && 'kind' in c.what && c.what.kind === 'target',
          );
          const only =
            aimed?.kind === 'sacrifice' && 'kind' in aimed.what && aimed.what.kind === 'target'
              ? resolveObjects(state, aimed.what, ctx, targets)[0]
              : undefined;
          return [
            {
              kind: 'unlessPays' as const,
              seat,
              cost,
              ...(orCosts.length === 0 ? {} : { orCosts }),
              stage: 'ask' as const,
              effect: effect.effect,
              optional: effect.optional === true,
              ...(only === undefined ? {} : { sacrificeOnly: only }),
              ...(effect.upkeep === undefined ? {} : { upkeep: effect.upkeep }),
              // CR 118.12a (Crooked Scales): paying runs the whole process again, not nothing.
              ...(effect.repeat === true && res.repeatEffect !== undefined
                ? {
                    repeat: true as const,
                    whenPaid: [{ kind: 'effect' as const, effect: res.repeatEffect }],
                  }
                : {}),
            },
          ];
        }),
      );
    }

    case 'repeatProcess':
      // CR 608.2c: the whole process again.
      return res.repeatEffect === undefined
        ? done(state)
        : done(state, [], [{ kind: 'effect', effect: res.repeatEffect }]);

    case 'repeatable':
      // CR 608.2c: the process runs; an `unlessPays` with `repeat` inside it asks to run it again.
      return {
        ...done(state, [], [{ kind: 'effect', effect: effect.effect }]),
        repeatEffect: effect,
      };

    case 'cumulativeUpkeep': {
      // CR 702.24a (D-127): "if this permanent is on the battlefield" (and its controller's, as the ability is), put an
      // age counter on it; then its controller may pay the cost for each age counter on it, and if they don't,
      // sacrifice it. The whole cost is the cost repeated once for each age counter, paid or not at all (CR 702.24a:
      // partial payments aren't allowed), asked as `unlessPays` asks it (rules/pay-unless.ts).
      const source = state.objects[res.source];
      if (source?.zone !== 'battlefield' || controllerOf(state, source) !== res.controller)
        return done(state);
      // CR 122.6, 101.2 (D-380): a permanent that can't have age counters gets none; the cost is then for the age counters it already has (none: nothing to pay).
      const noAge = counterBlocked(state, source, AGE_COUNTER);
      const added = noAge ? 0 : counterCountOn(state, source, AGE_COUNTER, 1, res.controller);
      const age = (source.counters[AGE_COUNTER] ?? 0) + added;
      if (added > 0) {
        next = patchObject(next, source.id, {
          counters: { ...source.counters, [AGE_COUNTER]: age },
        });
        events.push({
          kind: 'counterAdded',
          object: source.id,
          counter: AGE_COUNTER,
          count: added,
          by: res.controller,
        });
      }
      if (age === 0) return done(next, events);
      // CR 702.24a, 705.2 (Karplusan Minotaur): "Cumulative upkeep—Flip a coin.": the controller flips a coin for each age counter, calling each (once they start they flip them all), or
      // sacrifices the permanent; the choice is the first question, the rest of the instruction is the flips or the sacrifice.
      if (effect.flipCoin === true) {
        return done(next, events, [
          {
            kind: 'effect' as const,
            effect: {
              kind: 'chooseOne',
              options: [
                {
                  label: 'Flip the coins',
                  effect: {
                    kind: 'chooseOne',
                    times: age,
                    options: [
                      { label: 'Heads', effect: { kind: 'coinFlip', call: 'heads' } },
                      { label: 'Tails', effect: { kind: 'coinFlip', call: 'tails' } },
                    ],
                  },
                },
                { label: 'Sacrifice', effect: { kind: 'sacrifice', objects: { kind: 'this' } } },
              ],
            },
          },
        ]);
      }
      // Jötun Grunt: the cost is cards of graveyards, picked in stages (rules/graveyard-upkeep.ts).
      if (effect.graveyardPairs === true) {
        return done(next, events, [
          { kind: 'graveyardUpkeep' as const, seat: res.controller, age, taken: [], chosen: null },
        ]);
      }
      return done(next, events, [
        {
          kind: 'unlessPays' as const,
          seat: res.controller,
          cost: Array.from({ length: age }, () => effect.cost).flat(),
          stage: 'ask' as const,
          effect: { kind: 'sacrifice', objects: { kind: 'this' } },
          optional: false,
          upkeep: 'cumulativeUpkeep' as const,
        },
      ]);
    }

    case 'removeTimeCounter': {
      // CR 702.62a (D-128): "remove a time counter from it", where the source is the suspended card in exile. The
      // intervening "if this card is suspended" is read again as the ability resolves (CR 603.4): a card that left
      // exile (a new object, CR 400.7) or has no counter any more is not touched.
      const card = state.objects[res.source];
      const time = card?.counters[TIME_COUNTER] ?? 0;
      if (card?.zone !== 'exile' || time < 1) return done(state);
      const { [TIME_COUNTER]: _removed, ...others } = card.counters;
      const counters = time > 1 ? { ...others, [TIME_COUNTER]: time - 1 } : others;
      next = patchObject(next, card.id, { counters });
      events.push({
        kind: 'counterRemoved',
        object: card.id,
        counter: TIME_COUNTER,
        count: 1,
        by: res.controller,
      });
      return done(next, events);
    }

    case 'copySpell': {
      // CR 707.10 (D-129): a copy of each spell the effect names. A target is still a spell on the stack when it is legal
      // (CR 608.2b); the spell whose casting caused the trigger is read from last-known information once it has left.
      const spells = resolveObjects(state, effect.spell, ctx, targets).filter(
        (id) => copiedSpell(state, id) !== null,
      );
      // D-337 (CR 707.10, 903.8): "copy it for each time you've cast your commander from the command zone this game": the count is read as this resolves; none
      // when it is zero (copyInstructions makes nothing for it).
      const copies = effect.count === undefined ? 1 : amountOf(state, effect.count, ctx, targets);
      // D-438 (CR 707.10, 707.10e): "copy that spell for each other creature you control that the spell could target": the stack finds the permanents and makes a copy for each
      // (`rules/copy-spell.ts`, which reads the legal targets of the spell); "that player copies" is the copy of the player the event is about.
      // Issue 144 (CR 707.10e): "The copy targets that token.": one copy per spell, aimed at the object the earlier instruction made (`rules/copy-spell.ts` checks that it is a legal target).
      if (effect.newTarget !== undefined) {
        const among = resolveObjects(state, effect.newTarget, ctx, targets);
        return {
          ...done(
            state,
            [],
            spells.map((id) => ({
              kind: 'copySpell' as const,
              spell: id,
              count: 0,
              newTargets: 'no' as const,
              stage: 'each' as const,
              copy: null,
              among,
            })),
          ),
          performed: spells.length,
        };
      }
      // Feather, Radiant Arbiter (CR 707.10e, 601.2h): the controller chooses which of the permanents the spell could target to copy it for, and pays for each (`rules/copy-spell.ts`).
      if (effect.chooseAndPay !== undefined) {
        return {
          ...done(
            state,
            [],
            spells.map((id) => ({
              kind: 'copySpell' as const,
              spell: id,
              count: 0,
              newTargets: 'no' as const,
              stage: 'choose' as const,
              copy: null,
              forEach: effect.chooseAndPay?.filter as ObjectFilter,
              payEach: effect.chooseAndPay?.cost ?? [],
              chosen: null,
            })),
          ),
          performed: spells.length,
        };
      }
      // Exterminator Magmarch (CR 707.10e): the controller chooses one permanent the spell could target and a copy is made that targets it (`rules/copy-spell.ts`).
      if (effect.chooseOne !== undefined) {
        return {
          ...done(
            state,
            [],
            spells.map((id) => ({
              kind: 'copySpell' as const,
              spell: id,
              count: 0,
              newTargets: 'no' as const,
              stage: 'choose' as const,
              copy: null,
              forEach: effect.chooseOne?.filter as ObjectFilter,
              pickOne: true as const,
              ...(effect.chooseOne?.exceptTargetController === true
                ? { exceptTargetController: true as const }
                : {}),
              chosen: null,
            })),
          ),
          performed: spells.length,
        };
      }
      // Radiant Performer (CR 707.10e, 115.3): a copy for each other permanent and player the spell or ability could target (`rules/copy-spell.ts` finds them).
      if (effect.forEachOtherTarget === true) {
        return {
          ...done(
            state,
            [],
            spells.map((id) => ({
              kind: 'copySpell' as const,
              spell: id,
              count: 0,
              newTargets: 'no' as const,
              stage: 'each' as const,
              copy: null,
              eachOtherTarget: true as const,
            })),
          ),
          performed: spells.length,
        };
      }
      if (effect.forEach !== undefined) {
        const copier = effect.copier === 'triggerPlayer' ? ctx.triggerPlayer : undefined;
        if (effect.copier === 'triggerPlayer' && copier === undefined) return done(state);
        return {
          ...done(
            state,
            [],
            spells.map((id) => ({
              kind: 'copySpell' as const,
              spell: id,
              count: 0,
              newTargets: 'no' as const,
              stage: 'each' as const,
              copy: null,
              forEach: effect.forEach as ObjectFilter,
              ...(copier === undefined ? {} : { controller: copier }),
            })),
          ),
          performed: spells.length,
        };
      }
      // D-665 (CR 702.144a): "choose an opponent. That player copies the spell and may choose new targets": the opponent the controller chose, or the only one left; the copy is theirs.
      // Tempt with Mayhem (CR 101.4, 707.10): inside a `playersMay` that runs as the player asked, that player ("you" in the effect) has the copy put onto the stack under their control.
      const opponent =
        effect.copier === 'opponent'
          ? opponentOf(state, res)
          : effect.copier === 'chooser'
            ? res.controller
            : undefined;
      if (effect.copier === 'opponent' && opponent === undefined) return done(state);
      // Spinerock Tyrant (CR 707.10, 613.1f): "If you do, those spells gain wither": the spell of the trigger has the keywords as the copy is made (the copy gets them as it is
      // put onto the stack, `rules/copy-spell.ts`). A spell that can't be copied is not copied, so it gains nothing.
      const gainers =
        effect.bothGain === undefined || copies <= 0
          ? []
          : spells.filter((id) => {
              const spell = copiedSpell(state, id);
              return (
                spell !== null &&
                state.objects[id]?.zone === 'stack' &&
                !hasRestriction(state, spell, 'cantBeCopied')
              );
            });
      const granted =
        effect.bothGain === undefined || gainers.length === 0
          ? state
          : grantKeywordsToSpells(state, gainers, effect.bothGain);
      return {
        ...done(
          granted,
          [],
          spells.flatMap((id) =>
            copyInstructions(
              id,
              copies,
              effect.newTargets,
              opponent,
              effect.permanentGains,
              effect.except,
              effect.bothGain,
            ),
          ),
        ),
        performed: copies > 0 ? spells.length : 0,
      };
    }

    case 'copyStackObjects': {
      // Ulalek, Fused Atrocity (CR 707.10, 707.10c, 113.7a): every spell, or every other activated or triggered ability, of the controller on the stack as this resolves, from the
      // bottom up; each copy is made as `copySpell`'s is. Mana abilities never use the stack (CR 605.3b), so they are never here.
      const objects = state.stack.filter((id) => {
        const obj = state.objects[id];
        if (obj?.stack == null || id === res.object) return false;
        if (controllerOf(state, obj) !== res.controller) return false;
        return effect.what === 'spells' ? obj.stack.kind === 'spell' : obj.stack.kind === 'ability';
      });
      return {
        ...done(
          state,
          [],
          objects.flatMap((id) => copyInstructions(id, 1, effect.newTargets)),
        ),
        performed: objects.length,
      };
    }

    case 'exileOnResolve': {
      // D-439 (CR 614.1a, 608.2n): the spell whose casting caused the trigger carries the replacement from now on (`rules/exile-on-resolve.ts`).
      const spells = resolveObjects(state, effect.spell, ctx, targets);
      return done(
        markExileOnResolve(state, spells, res.controller, res.source, effect.linked === true),
      );
    }

    case 'doubleSpellX': {
      // CR 107.3 (Unbound Flourishing): the X announced for each spell the effect names, still on the stack, becomes twice its value. A spell that left the stack, a copy
      // of an ability and a spell with no X announced are not changed. The cost paid stays what it was (CR 601.2f).
      let after = state;
      for (const id of resolveObjects(state, effect.spell, ctx, targets)) {
        const spell = after.objects[id];
        const x = spell?.stack?.x ?? null;
        if (spell?.zone !== 'stack' || spell.stack?.kind !== 'spell' || x === null) continue;
        after = patchObject(after, id, { stack: { ...spell.stack, x: x * 2 } });
      }
      return done(after);
    }

    case 'exileSpellWithTimeCounters': {
      // CR 608.2n, 122.1 (D-651): the resolving spell carries the exile until it finishes resolving (`rules/stack.ts`, `finish`).
      const spell = state.objects[res.object];
      if (spell?.zone !== 'stack' || spell.stack?.kind !== 'spell') return done(state);
      return done(
        patchObject(state, res.object, {
          stack: {
            ...spell.stack,
            exileWithTimeCounters: effect.count,
            ...(effect.counter === undefined ? {} : { exileCounter: effect.counter }),
          },
        }),
      );
    }

    case 'returnThisSpellToHand': {
      // CR 608.2n, 400.3: the resolving spell carries the return until it finishes resolving (`rules/stack.ts`, `finish`).
      const spell = state.objects[res.object];
      if (spell?.zone !== 'stack' || spell.stack?.kind !== 'spell') return done(state);
      return done(
        patchObject(state, res.object, { stack: { ...spell.stack, returnsToHand: true } }),
      );
    }

    case 'changeTarget': {
      // CR 115.7a (D-181): the target of each spell or ability the effect names changes, if it is still on the stack with a single target as this
      // resolves (CR 608.2b); the stack runs the instruction (it asks the controller, `rules/change-target.ts`).
      return done(
        state,
        [],
        changeTargetInstructions(
          state,
          resolveObjects(state, effect.object, ctx, targets),
          effect.to === undefined ? undefined : resolveObjects(state, effect.to, ctx, targets)[0],
        ),
      );
    }

    case 'chooseNewTargets': {
      // CR 115.7d (Boltbender): one question for each other spell or ability on the stack that has a target, from the top down, run by the stack (`rules/retarget.ts`).
      const named =
        effect.spell === undefined
          ? null
          : resolveObjects(state, effect.spell, ctx, targets).filter((id) =>
              state.stack.includes(id),
            );
      const objects = (
        named ??
        state.stack
          .slice()
          .reverse()
          .filter((id) => id !== res.object)
      ).filter((id) => (state.objects[id]?.stack?.chosenTargets.length ?? 0) > 0);
      // Sudden Substitution: "the spell's controller" is read now, after the exchange of control before this effect ran (effects run in order, CR 608.2c).
      return done(
        state,
        [],
        objects.map((object) => {
          const spell = state.objects[object];
          return effect.chooser === 'spellController' && spell !== undefined
            ? { kind: 'chooseNewTargets' as const, object, seat: controllerOf(state, spell) }
            : { kind: 'chooseNewTargets' as const, object };
        }),
      );
    }

    case 'revealTopHighestChangesTargets': {
      // Psychic Battle (CR 701.20a, 202.3, 115.7d): each player reveals the top card of their library; the one player whose card has the greatest mana value, when no other card
      // ties it, is asked for new targets of the spell or ability that chose them (it may keep them). Nothing is asked when it has left the stack.
      const [spell] = resolveObjects(state, effect.spell, ctx, targets).filter((id) =>
        state.stack.includes(id),
      );
      const reveals: { seat: SeatId; mv: number }[] = [];
      const events: GameEvent[] = [];
      for (const seat of seatsInOrder(state, res.controller)) {
        if (getSeat(state, seat).hasLost) continue;
        const topId = getSeat(state, seat).library[0];
        const top = topId === undefined ? undefined : state.objects[topId];
        if (top === undefined || top.card === null) continue;
        const d = derive(state, top);
        events.push({
          kind: 'cardsRevealed',
          seat,
          cards: [top.card],
          names: [d.name],
          from: 'library',
        });
        reveals.push({ seat, mv: manaValueOfCost(d.manaCost, top) });
      }
      const greatest = Math.max(...reveals.map((r) => r.mv));
      const winners = reveals.filter((r) => r.mv === greatest);
      const [winner] = winners;
      if (spell === undefined || winners.length !== 1 || winner === undefined) {
        return done(state, events);
      }
      return done(state, events, [{ kind: 'chooseNewTargets', object: spell, seat: winner.seat }]);
    }

    case 'storm': {
      // CR 702.40a (D-129): a copy for each other spell that was cast before the spell this turn, as the spell was cast
      // (`spellsCastBefore`), from its last-known information if it has left the stack; the controller may choose new
      // targets for any of them.
      const spell = copiedSpell(state, res.source);
      return done(
        state,
        [],
        copyInstructions(
          res.source,
          effect.gravestorm === true
            ? state.turnLog.died.length
            : (spell?.stack?.spellsCastBefore ?? 0),
          'may',
        ),
      );
    }

    case 'replicate': {
      // CR 702.56a (D-129): a copy for each time the replicate cost was paid, as the spell was cast, from its
      // last-known information if it has left the stack; the controller may choose new targets for any of them.
      const spell = copiedSpell(state, res.source);
      return done(state, [], copyInstructions(res.source, spell?.stack?.replicated ?? 0, 'may'));
    }

    case 'castExiled':
      // CR 702.62a, 702.35a: cast the exiled card the ability belongs to (rules/cast-exiled.ts).
      return done(
        state,
        [],
        [{ kind: 'castExiled', mode: effect.mode, stage: 'start', card: null }],
      );

    case 'forEachPlayer':
      return done(
        state,
        [],
        resolvePlayers(state, effect.players, ctx, targets).map((seat) => ({
          kind: 'effect' as const,
          effect: effect.effect,
          // CR 101.4, 608.2d ("Each player returns ..."): each player does it as themselves, in APNAP order: they are "you" in it.
          ...(effect.runsAs === 'each' ? { as: seat } : {}),
        })),
      );
    case 'coinFlipPerOpponent': {
      // CR 705.2, 101.4, 608.2c (Mutalith Vortex Beast): for each opponent still in the game, in turn order, the controller calls and flips a coin for that opponent (`chosenPlayer` is
      // that opponent for the instructions after the pre-answered choice) and the flip's result says which of the two effects is done.
      return done(
        state,
        [],
        apnapOrder(
          state,
          opponentsOf(state, res.controller).filter((seat) => !getSeat(state, seat).hasLost),
        ).flatMap((seat) => [
          { kind: 'choosePlayer' as const, among: 'opponent' as const, chosen: seat },
          {
            kind: 'effect' as const,
            effect: {
              kind: 'chooseOne' as const,
              options: [
                { label: 'Heads', effect: { kind: 'coinFlip' as const, call: 'heads' as const } },
                { label: 'Tails', effect: { kind: 'coinFlip' as const, call: 'tails' as const } },
              ],
            },
          },
          {
            kind: 'effect' as const,
            effect: {
              kind: 'conditional' as const,
              condition: { kind: 'coinFlipWon' as const },
              effect: effect.win,
              else: effect.lose,
            },
          },
        ]),
      );
    }
    case 'forEachCreatedToken': {
      // CR 608.2c, 400.7j (Liberated Livestock): "For each of those tokens, ...": the effect is done once for each object the effect before it made or moved, one after the other,
      // with `moved` naming only that object while it runs.
      // A sequence is taken apart so that each of its effects carries the token ("choose an Equipment, then attach it to the token", Goldwardens' Gambit): what a sequence queues
      // runs later, after a decision, with whatever `moved` is by then.
      const body = effect.effect.kind === 'sequence' ? effect.effect.effects : [effect.effect];
      return done(
        state,
        [],
        (res.createdTokens ?? [])
          .filter((id) => state.objects[id]?.zone === 'battlefield')
          .flatMap((id) =>
            body.map((each) => ({ kind: 'effect' as const, effect: each, moved: [id] })),
          ),
      );
    }
    case 'forEachObject': {
      // CR 608.2c, 701.3a (Inventory Management): "For each Aura and Equipment you control, ...": the objects are read as the instruction comes up, then the effect is done once for each
      // (an object that has left by then is no longer on the battlefield, so the attach does nothing), with `moved` naming only that one.
      const body = effect.effect.kind === 'sequence' ? effect.effect.effects : [effect.effect];
      return done(
        state,
        [],
        resolveObjects(state, effect.objects, ctx, targets).flatMap((id) =>
          body.map((each) => ({ kind: 'effect' as const, effect: each, moved: [id] })),
        ),
      );
    }
    case 'forEachCounterKind': {
      // CR 122.1, 608.2c (Skyship Plunderer, Bribe Taker, Exotic Pets, Denry Klin): the kinds of counter are read as this instruction comes up, then the effect is done once for each kind,
      // alphabetically, one after the other, with the kind written into a copy of it (`bakeCounterKind`).
      const scope = counterKindScope(state, effect.from, ctx, targets);
      return done(
        state,
        [],
        scope.kinds.map((kind) => ({
          kind: 'effect' as const,
          effect: bakeCounterKind(state, effect.effect, scope, kind),
        })),
      );
    }
    case 'repeat': {
      // CR 608.2c, 701.38b ("For each Redhorn Pass vote, search ..."): the number is read as this instruction comes up, then the effect is done that many times, one after the other.
      const times = amountOf(state, effect.times, ctx, targets);
      return done(
        state,
        [],
        Array.from({ length: Math.max(0, times) }, () => ({
          kind: 'effect' as const,
          effect: effect.effect,
        })),
      );
    }
    case 'copyCardAndCast': {
      // CR 707.12 (D-654): the card the effect before this exiled is copied, in exile; its controller may cast the copy without paying its mana cost as the effect goes on
      // resolving (CR 608.2g). A copy that is not cast ceases to exist at the next state-based check (CR 704.5e).
      // Issue 121 (Mizzix's Mastery, overloaded: "For each card exiled this way, copy it, and you may cast the copy"): every card the effect before exiled is copied, and the controller
      // may cast any number of the copies (a question after each cast, as `castFree` with `max` any asks it); one card is the one question of a single copy.
      const exiled = resolveObjects(state, effect.objects, ctx, targets).flatMap((id) => {
        const card = state.objects[id];
        return card === undefined || card.zone !== 'exile' || card.card === null ? [] : [card];
      });
      if (exiled.length === 0) return done(state);
      // CR 608.2d (Mysterious Stranger): "choose one of them at random": the game's seeded generator picks the card to copy.
      const [shuffled, rng] =
        effect.atRandom === true ? shuffle(exiled, state.rng) : [exiled, state.rng];
      const copied = effect.atRandom === true ? shuffled.slice(0, 1) : shuffled;
      return copyCardsAndCast(
        { ...state, rng },
        copied.flatMap((card) => (card.card === null ? [] : [card.card])),
        effect.times ?? 1,
        effect.cost,
        res.controller,
        effect.mandatory === true,
      );
    }
    case 'copyCardByIdAndCast': {
      // Paradigm: the delayed ability is about the card, and its copy is made wherever the card is now (CR 707.12, 608.2g): a card that has left exile does not stop it.
      return copyCardsAndCast(state, [effect.card], 1, undefined, res.controller);
    }
    case 'prepare': {
      let next = state;
      const events: GameEvent[] = [];
      for (const id of resolveObjects(state, effect.objects, ctx, targets)) {
        const prepared = becomePrepared(next, id);
        next = prepared.state;
        events.push(...prepared.events);
      }
      return done(next, events);
    }
    case 'delayedCombatDamage': {
      // CR 603.7c, 603.7e: one delayed ability of the controller for each permanent named now, about that object only (`watched`), whoever controls it later.
      // CR 500.1 (Tamiyo, Field Researcher): "until your next turn" ends it as the controller's next turn begins (`expireTurnStartEffects`), the turn it was made in not counted.
      const taken = state.seats[res.controller]?.turnsTaken ?? 0;
      const lasts =
        effect.until === 'yourNextTurn'
          ? { until: { seat: res.controller, turnsTaken: taken + 1 } }
          : effect.until === 'endOfTurn'
            ? // CR 514.2 (Hunter's Insight): "this turn" ends with the turn, not with the combat.
              { untilEndOfTurn: true as const }
            : { untilEndOfCombat: true as const };
      return done({
        ...state,
        delayedTriggers: [
          ...state.delayedTriggers,
          ...resolveObjects(state, effect.objects, ctx, targets).map((watched) => ({
            source: res.source,
            controller: res.controller,
            watched,
            repeat: true as const,
            ...lasts,
            // CR 510.2, 603.2c: "deals combat damage" to anything is one event for the permanent in a combat damage step, however many it damages.
            ...(effect.to === 'any' ? { oncePerEvents: true as const } : {}),
            ability: {
              kind: 'triggered' as const,
              trigger: {
                kind: 'dealsCombatDamage' as const,
                what: {},
                to: effect.to ?? ('player' as const),
              },
              effect: effect.effect,
            },
          })),
        ],
      });
    }
    case 'earthbend': {
      // Earthbend N (Avatar: The Last Airbender, rulings 2025-10-02): the land becomes a 0/0 land creature with haste, for good, in addition to its other types; N +1/+1 counters go on it;
      // and when it dies or is exiled it returns to the battlefield tapped under the controller's control. The target is fixed as the effect resolves (CR 608.2b: a land that is gone, or
      // no longer a land, is not affected). The counters are read once, now (CR 608.2h).
      const lands = resolveObjects(state, effect.objects, ctx, targets).filter((id) => {
        const obj = state.objects[id];
        return obj?.zone === 'battlefield' && derive(state, obj).types.includes('land');
      });
      if (lands.length === 0) return done(state);
      const counters = Math.max(0, amountOf(state, effect.count, ctx, targets));
      return done(
        {
          ...state,
          // CR 603.7c, 603.7e: one delayed ability of the controller for each land, about that permanent only; it has no end but the event, once.
          delayedTriggers: [
            ...state.delayedTriggers,
            ...lands.map((watched) => ({
              source: res.source,
              controller: res.controller,
              watched,
              ability: {
                kind: 'triggered' as const,
                trigger: {
                  kind: 'leavesBattlefield' as const,
                  what: {},
                  to: ['graveyard', 'exile'] as const,
                },
                effect: {
                  kind: 'moveToZone' as const,
                  objects: { kind: 'triggerCard' as const, zones: ['graveyard', 'exile'] as const },
                  to: 'battlefield' as const,
                  tapped: true,
                  controller: 'you' as const,
                },
              },
            })),
          ],
        },
        [],
        [
          {
            kind: 'effect',
            effect: {
              kind: 'setTypes',
              objects: effect.objects,
              types: ['creature'],
              additive: true,
              basePt: { power: 0, toughness: 0 },
              duration: 'permanent',
            },
          },
          {
            kind: 'effect',
            effect: {
              kind: 'grantKeyword',
              objects: effect.objects,
              keyword: { kind: 'haste' },
              duration: 'permanent',
            },
          },
          {
            kind: 'effect',
            effect: {
              kind: 'addCounters',
              objects: effect.objects,
              counter: '+1/+1',
              count: counters,
            },
          },
        ],
      );
    }

    case 'delayedDies':
      // CR 603.7, 603.7c, 603.10a, 514.2 (Together Forever): "When that creature dies this turn, return that card to its owner's hand": one delayed ability of the controller for each
      // permanent the effect names as it resolves, about that object only (`watched`), once, ended with the turn. A permanent that is not on the battlefield as it resolves makes none.
      // CR 120.3, 615.6 (Ghired's Belligerence): "a creature dealt damage this way" is only one the damage of this resolution was really dealt to; with none dealt, none is made.
      return done({
        ...state,
        delayedTriggers: [
          ...state.delayedTriggers,
          ...resolveObjects(state, effect.objects, ctx, targets)
            .filter(
              (id) =>
                state.objects[id]?.zone === 'battlefield' &&
                (effect.ifDamageDealt !== true || ctx.thisWay?.damagedObjectIds?.includes(id)),
            )
            .map((watched) => ({
              source: res.source,
              controller: res.controller,
              watched,
              untilEndOfTurn: true as const,
              ability: {
                kind: 'triggered' as const,
                trigger: { kind: 'dies' as const, what: {} },
                ...(effect.targets === undefined ? {} : { targets: effect.targets }),
                ...(effect.interveningIf === undefined
                  ? {}
                  : { interveningIf: effect.interveningIf }),
                effect: effect.effect,
              },
            })),
        ],
      });
    case 'delayedLeaves': {
      // CR 603.7, 603.7c, 603.7e, 603.6c, 400.7 (Lucius the Eternal): "When that creature leaves the battlefield, return this card from exile to the battlefield": one delayed ability of
      // the controller for each permanent the effect names as it resolves, about that object only (`watched`), once, with no end but the event. The cards the effect before it exiled are
      // bound now (`boundObjects` in exile: one that left exile since is a new object and is not found); with none exiled, or no permanent to wait for, no ability is made.
      const exiled = (res.lastMoved ?? []).filter((id) => state.objects[id]?.zone === 'exile');
      const inner = effect.effect;
      if (exiled.length === 0 || inner.kind !== 'moveToZone' || inner.objects.kind !== 'moved') {
        return done(state);
      }
      return done({
        ...state,
        delayedTriggers: [
          ...state.delayedTriggers,
          ...resolveObjects(state, effect.objects, ctx, targets)
            .filter((id) => state.objects[id]?.zone === 'battlefield')
            .map((watched) => ({
              source: res.source,
              controller: res.controller,
              watched,
              ability: {
                kind: 'triggered' as const,
                trigger: { kind: 'leavesBattlefield' as const, what: {} },
                effect: {
                  ...inner,
                  objects: { kind: 'boundObjects' as const, ids: exiled, zone: 'exile' as const },
                },
              },
            })),
        ],
      });
    }
    case 'delayedLosesControl':
      // CR 603.7, 603.7c, 603.7e (Ray of Command): one delayed ability of the controller for each permanent the effect names as it resolves, about that object only (`watched`), once.
      return done({
        ...state,
        delayedTriggers: [
          ...state.delayedTriggers,
          ...resolveObjects(state, effect.objects, ctx, targets)
            .filter((id) => state.objects[id]?.zone === 'battlefield')
            .map((watched) => ({
              source: res.source,
              controller: res.controller,
              watched,
              ability: {
                kind: 'triggered' as const,
                trigger: { kind: 'losesControlOfThis' as const },
                effect: effect.effect,
              },
            })),
        ],
      });
    case 'delayedAttacksPlayerWith':
      // CR 603.7, 603.7c, 508.1b, 514.2 (Okoye): "Whenever that creature attacks the monarch this turn, ...": one delayed ability of the controller for each permanent the effect names as it
      // resolves, about that object only (`watched`), that triggers each time it is declared as an attacker of a player who holds the designation, until the end of the turn.
      return done({
        ...state,
        delayedTriggers: [
          ...state.delayedTriggers,
          ...resolveObjects(state, effect.objects, ctx, targets)
            .filter((id) => state.objects[id]?.zone === 'battlefield')
            .map((watched) => ({
              source: res.source,
              controller: res.controller,
              watched,
              repeat: true as const,
              untilEndOfTurn: true as const,
              ability: {
                kind: 'triggered' as const,
                trigger: { kind: 'attacks' as const, what: {}, at: 'player' as const },
                triggerCondition: {
                  kind: 'attackedPlayerHasDesignation' as const,
                  designation: effect.designation,
                },
                effect: effect.effect,
              },
            })),
        ],
      });
    case 'delayedCombatDamageTurn': {
      // CR 603.7, 603.7c, 603.7d, 510.3a, 514.2 (D-662): "Whenever a creature you control deals combat damage to a player this turn, copy the exiled card": a delayed ability of the
      // controller that triggers each time such a creature damages a player until the end of the turn. The card an earlier effect of this sequence exiled is written into it as
      // it is made (CR 603.7c: nothing of the spell is left to name later); a card that left exile since is a new object and is not found (CR 400.7).
      const exiled = (res.lastMoved ?? []).filter((id) => state.objects[id]?.zone === 'exile');
      const inner = effect.effect;
      const copiesCard = inner.kind === 'copyCardAndCast' && inner.objects.kind === 'moved';
      // With no card to copy (the target was gone as the spell resolved) the ability would have nothing to do: none is made. Any other effect (Dovin, Grand Arbiter: a counter on
      // the planeswalker) reads nothing of the spell and is made as it is.
      if (copiesCard && exiled.length === 0) return done(state);
      const baked: Effect =
        inner.kind === 'copyCardAndCast' && inner.objects.kind === 'moved'
          ? {
              ...inner,
              objects: { kind: 'boundObjects', ids: exiled, zone: 'exile' },
            }
          : inner;
      return done({
        ...state,
        delayedTriggers: [
          ...state.delayedTriggers,
          {
            source: res.source,
            controller: res.controller,
            repeat: true as const,
            untilEndOfTurn: true as const,
            ability: {
              kind: 'triggered' as const,
              trigger: {
                kind: 'dealsCombatDamage' as const,
                what: effect.filter,
                // Issue 77 (Right of Vengeance, CR 510.2): combat damage dealt to the controller of the delayed ability.
                to: effect.to ?? ('player' as const),
              },
              ...(effect.targets === undefined ? {} : { targets: effect.targets }),
              effect: baked,
            },
          },
        ],
      });
    }
    case 'delayedDiesTurn':
      // CR 603.7, 603.7c, 603.10a, 700.4, 514.2 (Massacre Girl): "Whenever a creature dies this turn, ...": a delayed ability of the controller, made as the effect resolves, that
      // triggers each time a permanent the filter names dies until the end of the turn, once for each one.
      return done({
        ...state,
        delayedTriggers: [
          ...state.delayedTriggers,
          {
            source: res.source,
            controller: res.controller,
            repeat: true as const,
            untilEndOfTurn: true as const,
            ability: {
              kind: 'triggered' as const,
              trigger: { kind: 'dies' as const, what: effect.filter },
              effect: effect.effect,
            },
          },
        ],
      });
    case 'delayedAttacksTurn':
    case 'delayedBlocksTurn':
      // CR 603.7, 603.7c, 509.1g, 508.1, 514.2 (Noxious Assault, Indulge): "Whenever a creature blocks (attacks) this turn, ...": a delayed ability of the controller, made as the effect
      // resolves, that triggers each time a creature the filter names is declared as a blocker (attacker) until the end of the turn, once for each one; it is its `triggerSubject`.
      return done({
        ...state,
        delayedTriggers: [
          ...state.delayedTriggers,
          {
            source: res.source,
            controller: res.controller,
            repeat: true as const,
            untilEndOfTurn: true as const,
            ability: {
              kind: 'triggered' as const,
              trigger:
                effect.kind === 'delayedAttacksTurn'
                  ? { kind: 'attacks' as const, what: effect.filter }
                  : { kind: 'blocks' as const, what: effect.filter },
              effect: effect.effect,
            },
          },
        ],
      });
    case 'delayedLifeGainTurn':
      // CR 603.7, 603.7b, 119.9, 514.2 (Vizkopa Guildmage): a delayed ability of the controller that triggers once for each life gain of theirs until the end of the turn.
      return done({
        ...state,
        delayedTriggers: [
          ...state.delayedTriggers,
          {
            source: res.source,
            controller: res.controller,
            repeat: true as const,
            untilEndOfTurn: true as const,
            ability: {
              kind: 'triggered' as const,
              trigger: { kind: 'lifeGained' as const, who: 'you' as const },
              effect: effect.effect,
            },
          },
        ],
      });
    case 'delayedEntersTurn':
      // CR 603.7, 603.7c, 603.6a, 514.2 (Theoretical Duplication): "Whenever a nontoken creature an opponent controls enters this turn, ...": a delayed ability of the controller, made as
      // the effect resolves, that triggers each time a permanent the filter names enters until the end of the turn, once for each one; the permanent is its `triggerSubject`.
      return done({
        ...state,
        delayedTriggers: [
          ...state.delayedTriggers,
          {
            source: res.source,
            controller: res.controller,
            repeat: true as const,
            untilEndOfTurn: true as const,
            ability: {
              kind: 'triggered' as const,
              trigger: { kind: 'entersBattlefield' as const, what: effect.filter },
              effect: effect.effect,
            },
          },
        ],
      });
    case 'delayedCombatDamageBatchTurn':
      // CR 603.7, 603.7c, 603.2c, 510.2, 514.2: "Whenever one or more creatures you control deal combat damage to one or more players this turn, ...": a delayed ability of the
      // controller that triggers like the batch trigger, once for each player damaged in one combat damage event, until the end of the turn.
      return done({
        ...state,
        delayedTriggers: [
          ...state.delayedTriggers,
          {
            source: res.source,
            controller: res.controller,
            repeat: true as const,
            untilEndOfTurn: true as const,
            ability: {
              kind: 'triggered' as const,
              trigger: {
                kind: 'combatDamageBatch' as const,
                what: effect.filter,
                to: 'player' as const,
              },
              effect: effect.effect,
            },
          },
        ],
      });
    case 'delayedCombatDamageToPlayer': {
      // CR 603.7, 603.7c, 510.3a, 514.2 (issue 144): "Whenever a creature you control deals combat damage to that player this turn, create a tapped Treasure token": a delayed
      // ability of the controller, for damage to the player the spell targeted, which is fixed as it is made. A player that is not there (not a legal target any more) gets none.
      const [damaged] = resolvePlayers(state, effect.player, ctx, targets);
      if (damaged === undefined) return done(state);
      return done({
        ...state,
        delayedTriggers: [
          ...state.delayedTriggers,
          {
            source: res.source,
            controller: res.controller,
            repeat: true as const,
            untilEndOfTurn: true as const,
            damagedPlayer: damaged,
            ability: {
              kind: 'triggered' as const,
              trigger: {
                kind: 'dealsCombatDamage' as const,
                what: effect.filter,
                to: 'player' as const,
              },
              effect: effect.effect,
            },
          },
        ],
      });
    }
    case 'delayedTrigger': {
      // Nine-Lives Familiar (CR 603.7c, 603.10a, 608.2h): the counters a delayed return enters with are read now, from the creature as it last existed, not at the end step.
      const returns = effect.effect;
      if (
        returns.kind === 'moveToZone' &&
        returns.withCountersAmount !== undefined &&
        !Array.isArray(returns.withCountersAmount)
      ) {
        const { withCountersAmount: entry, ...move } = returns;
        const count = amountOf(state, (entry as CountersAmount).amount, ctx, targets);
        return runEffect(
          state,
          res,
          {
            ...effect,
            effect:
              count > 0
                ? { ...move, withCounters: { counter: (entry as CountersAmount).counter, count } }
                : move,
          },
          targets,
          flow,
        );
      }
      // CR 603.7, 603.7d, 603.7e (D-128): a delayed triggered ability, created as the spell or ability resolves. It
      // belongs to its controller and refers to the source only as the thing that created it (CR 603.7c: the source
      // may be gone by then); it triggers once, at the beginning of the next step it names, and goes on the stack
      // like any triggered ability (rules/triggers.ts, `findDelayedTriggers`).
      // D-217 (CR 603.7a, 500.1): "at the beginning of your next main phase" is the first main phase of the controller's that begins after this.
      const step =
        effect.at.step === 'nextMain'
          ? nextMainStep(state, res.controller)
          : effect.at.step === 'nextMainThisTurn'
            ? nextMainStepThisTurn(state)
            : effect.at.step;
      const trigger = {
        kind: 'step',
        step,
        whose: effect.at.whose === 'owner' ? ('each' as const) : effect.at.whose,
      } as const;
      // Scattering Stroke (CR 603.7c, 608.2h): the mana value of the spell is read now, from its last-known information if it was countered, and is what the ability adds.
      if (effect.effect.kind === 'may' && isManaOfTargetValue(effect.effect.effect)) {
        const add = effect.effect.effect as Extract<Effect, { kind: 'addMana' }>;
        const mana = add.mana as Extract<typeof add.mana, { kind: 'fixed' }>;
        const times = amountOf(state, mana.times ?? 0, ctx, targets);
        const ability: TriggeredAbility = {
          kind: 'triggered',
          trigger,
          effect: { kind: 'may', effect: { kind: 'addMana', mana: { ...mana, times } } },
        };
        return done({
          ...state,
          delayedTriggers: [
            ...state.delayedTriggers,
            { source: res.source, controller: res.controller, ability },
          ],
        });
      }
      // CR 603.7, 603.7c, 400.7j (The Eternal Wanderer): "Return that card to the battlefield under its owner's control at the beginning of that player's next end step": one delayed
      // ability for each card the exile before it moved (one that is a token has ceased to exist, CR 111.8), about that card as it is now, in exile, and waiting for the end step of its owner.
      if (
        effect.at.whose === 'owner' &&
        effect.effect.kind === 'moveToZone' &&
        effect.effect.objects.kind === 'moved'
      ) {
        const back: Effect = { ...effect.effect, objects: { kind: 'triggerSubject' } };
        const ability: TriggeredAbility = { kind: 'triggered', trigger, effect: back };
        return done({
          ...state,
          delayedTriggers: [
            ...state.delayedTriggers,
            ...(res.lastMoved ?? []).flatMap((card) => {
              const obj = state.objects[card];
              return obj === undefined || obj.zone !== 'exile' || obj.token !== null
                ? []
                : [
                    {
                      source: res.source,
                      controller: res.controller,
                      ability,
                      subject: card,
                      turnOf: obj.owner,
                    },
                  ];
            }),
          ],
        });
      }
      // D-205 (CR 603.7c, 400.7j): "Exile up to one target creature or land you control. If you do, return it to the battlefield under its owner's
      // control at the beginning of the next end step." The ability names the card the exile moved as it was made: one delayed ability for each card
      // (nothing, when nothing was exiled), whose effect moves its subject. The card is expected in exile; one that left since is a new object and is
      // not found (CR 603.7c, 400.7), and a token that was exiled has ceased to exist (CR 111.8) and was never a card to return.
      // D-284 (CR 603.7c, 400.7, 603.10a): "When this creature dies, you may return it to the battlefield under its owner's control at the beginning of your
      // next upkeep": the card is the one the dying creature became, found now (in the graveyard, where it is expected, as `triggerCard` reads it); one that
      // is gone from there when the ability triggers is a new object and is not found. A commander that went to the command zone (CR 903.9a) is not in the
      // graveyard, and a token that died has ceased to exist (CR 111.8): nothing is created for them.
      // D-459 (CR 603.7c, 400.7j): "Exile it at the beginning of the next end step", about the permanents the effect before it put onto the battlefield (`moved`): one
      // delayed ability for each, named by the permanent as it is now (the ability is about that object: once it has changed zones it is a new object and nothing happens,
      // CR 603.7c, 400.7), as Unearth's is.
      // D-643 (CR 603.7, 603.7c, 603.7e, 701.21a): "Sacrifice it / those tokens" or "Exile them at the beginning of the next end step", about the permanents the effects before it
      // made or put onto the battlefield (`moved`, only those): ONE delayed ability for the whole group, as the text says, so a player never has to order the permanents of one effect
      // (this replaces D-459's one ability for each: the ability is now the source's, CR 603.7e, not the permanent's). Its objects are bound as they are now (`boundObjects`); one that has
      // left since is a new object and nothing happens to it (CR 603.7c, 400.7). A permanent whose control changed is not sacrificed by the controller of the ability (CR 701.21a).
      // Sauron, the Necromancer (CR 701.54e, 603.7c): "At the beginning of the next end step, exile that token unless ~ is your Ring-bearer": the same bound exile, run only when the condition
      // holds as the ability resolves (the source is the permanent that made the token; `thisIsRingBearer` reads it then, as it last was when it has left).
      if (
        effect.effect.kind === 'conditional' &&
        effect.effect.else === undefined &&
        effect.effect.effect.kind === 'exile' &&
        effect.effect.effect.objects.kind === 'moved'
      ) {
        const ids = (res.lastMoved ?? []).filter((id) => state.objects[id]?.zone === 'battlefield');
        if (ids.length === 0) return done(state);
        const ability: TriggeredAbility = {
          kind: 'triggered',
          trigger,
          effect: {
            ...effect.effect,
            effect: { kind: 'exile', objects: { kind: 'boundObjects', ids } },
          },
        };
        return done({
          ...state,
          delayedTriggers: [
            ...state.delayedTriggers,
            { source: res.source, controller: res.controller, ability },
          ],
        });
      }
      // CR 603.7c, 118.12a, 701.21a (Ashling, the Limitless): "At the beginning of your next end step, sacrifice it unless you pay {W}{U}{B}{R}{G}": the same bound sacrifice of the
      // permanents the effects before it made, which the controller of the ability pays to keep (`unlessPays`, as the ability resolves).
      if (
        effect.effect.kind === 'unlessPays' &&
        effect.effect.effect.kind === 'sacrifice' &&
        effect.effect.effect.objects.kind === 'moved'
      ) {
        const ids = (res.lastMoved ?? []).filter((id) => state.objects[id]?.zone === 'battlefield');
        if (ids.length === 0) return done(state);
        const ability: TriggeredAbility = {
          kind: 'triggered',
          trigger,
          effect: {
            ...effect.effect,
            effect: { kind: 'sacrifice', objects: { kind: 'boundObjects', ids } },
          },
        };
        // Satya, Aetherflux Genius (CR 603.7c, 608.2c): "unless you pay an amount of {E} equal to its mana value": the cost reads the token as `moved`, carried to the ability.
        const readsMoved = effect.effect.cost.some((c) => c.kind === 'energyAmount');
        return done({
          ...state,
          delayedTriggers: [
            ...state.delayedTriggers,
            {
              source: res.source,
              controller: res.controller,
              ability,
              ...(readsMoved ? { movedBefore: ids } : {}),
            },
          ],
        });
      }
      // Dragon Whelp (CR 603.7c, 701.21a, 400.7): "sacrifice this creature at the beginning of the next end step": the permanent as it is now; one that has left the
      // battlefield by then is a new object and nothing happens to it.
      if (effect.effect.kind === 'sacrifice' && effect.effect.objects.kind === 'this') {
        if (res.source === null || state.objects[res.source]?.zone !== 'battlefield') {
          return done(state);
        }
        const ability: TriggeredAbility = {
          kind: 'triggered',
          trigger,
          effect: { ...effect.effect, objects: { kind: 'boundObjects', ids: [res.source] } },
        };
        return done({
          ...state,
          delayedTriggers: [
            ...state.delayedTriggers,
            { source: res.source, controller: res.controller, ability },
          ],
        });
      }
      // CR 603.7, 603.7c, 603.7e, 701.8 (Gorgon Recluse): "Whenever ~ blocks or becomes blocked by a nonblack creature, destroy that creature at end of combat": one delayed ability about
      // the creature the trigger names (`triggerSources`: the other creature of the combat; `triggerSubject`: the permanent the event is about), bound as it is now (`boundObjects`: one
      // that has left the battlefield since is a new object and is not destroyed, CR 400.7). It is the ability of the source whatever becomes of it (CR 603.7e) and does not look at the
      // creature again, so a creature that has since turned black is destroyed all the same. Ohran Viper: "Whenever ~ deals combat damage to a creature, destroy that creature at end of
      // combat": the creature the combat damage was dealt to (`triggerDamagedObject`), bound the same way.
      // Wall of Tears (CR 603.7c, 400.7, 509.3b): "Whenever ~ blocks a creature, return that creature to its owner's hand at end of combat": the same for the return to the hand of the
      // other creature of the combat (`triggerSources`) or the permanent the event is about (`triggerSubject`), bound as it is now.
      if (
        (effect.effect.kind === 'destroy' &&
          (effect.effect.objects.kind === 'triggerSources' ||
            effect.effect.objects.kind === 'triggerSubject' ||
            effect.effect.objects.kind === 'triggerDamagedObject')) ||
        (effect.effect.kind === 'moveToZone' &&
          effect.effect.to === 'hand' &&
          (effect.effect.objects.kind === 'triggerSources' ||
            effect.effect.objects.kind === 'triggerSubject'))
      ) {
        const ids = resolveObjects(state, effect.effect.objects, ctx, targets).filter(
          (id) => state.objects[id]?.zone === 'battlefield',
        );
        if (ids.length === 0) return done(state);
        const ability: TriggeredAbility = {
          kind: 'triggered',
          trigger,
          effect: { ...effect.effect, objects: { kind: 'boundObjects', ids } },
        };
        return done({
          ...state,
          delayedTriggers: [
            ...state.delayedTriggers,
            { source: res.source, controller: res.controller, ability },
          ],
        });
      }
      // CR 603.7c, 122.6 (Foe-Razer Regent): "put two +1/+1 counters on it at the beginning of the next end step", about the permanent the trigger is about, bound as it is now
      // (once it has left the battlefield it is a new object and nothing happens, CR 400.7).
      // Wicker Warcrawler, Clockwork Beetle, Mardu Blazebringer (CR 603.7c, 400.7): the same for the permanent with the ability ("put a -1/-1 counter on it", "remove a +1/+1 counter from it",
      // "sacrifice it" at end of combat): bound as it is now, a new object (and nothing) once it has left the battlefield.
      if (
        (effect.effect.kind === 'addCounters' &&
          (effect.effect.objects.kind === 'triggerSubject' ||
            effect.effect.objects.kind === 'this')) ||
        ((effect.effect.kind === 'removeCounters' || effect.effect.kind === 'sacrifice') &&
          effect.effect.objects.kind === 'this')
      ) {
        const ids = resolveObjects(state, effect.effect.objects, ctx, targets).filter(
          (id) => state.objects[id]?.zone === 'battlefield',
        );
        if (ids.length === 0) return done(state);
        const ability: TriggeredAbility = {
          kind: 'triggered',
          trigger,
          effect: { ...effect.effect, objects: { kind: 'boundObjects', ids } },
        };
        return done({
          ...state,
          delayedTriggers: [
            ...state.delayedTriggers,
            { source: res.source, controller: res.controller, ability },
          ],
        });
      }
      // CR 603.7, 603.7c, 701.27a, 701.27f (Archangel Avacyn): "transform ~ at the beginning of the next upkeep": a delayed ability of the controller about the permanent with the ability, bound
      // as it is now (once it has left the battlefield it is a new object and nothing happens, CR 400.7). Each such ability transforms it only if it has not transformed since the ability was
      // put on the stack (`runTransform`, CR 701.27f), so several of them in one upkeep turn it over once.
      if (effect.effect.kind === 'transform' && effect.effect.objects.kind === 'this') {
        if (state.objects[res.source]?.zone !== 'battlefield') return done(state);
        const ability: TriggeredAbility = {
          kind: 'triggered',
          trigger,
          effect: { kind: 'transform', objects: { kind: 'boundObjects', ids: [res.source] } },
        };
        return done({
          ...state,
          delayedTriggers: [
            ...state.delayedTriggers,
            { source: res.source, controller: res.controller, ability },
          ],
        });
      }
      // CR 603.7c, 701.21a (Depthshaker Titan): "any number of target noncreature artifacts you control become 3/3 artifact creatures. Sacrifice them at the beginning of the next end
      // step.": one delayed ability about the permanents the targets of the effect named as it was created (`boundObjects`), found later only if each is still that object on the
      // battlefield. With no target chosen there is nothing to wait for.
      // Vronos, Masked Inquisitor (CR 603.7c, 702.26a): "... phase out at the beginning of the next end step": the same, bound to the targets as they are now.
      if (
        (effect.effect.kind === 'sacrifice' || effect.effect.kind === 'phaseOut') &&
        effect.effect.objects.kind === 'target'
      ) {
        const kind = effect.effect.kind;
        const ids = resolveObjects(state, effect.effect.objects, ctx, targets).filter(
          (id) => state.objects[id]?.zone === 'battlefield',
        );
        if (ids.length === 0) return done(state);
        const ability: TriggeredAbility = {
          kind: 'triggered',
          trigger,
          effect: { kind, objects: { kind: 'boundObjects', ids } },
        };
        return done({
          ...state,
          delayedTriggers: [
            ...state.delayedTriggers,
            { source: res.source, controller: res.controller, ability },
          ],
        });
      }
      // Spinal Embrace (CR 603.7c, 701.21a, 608.2h): "At the beginning of the next end step, sacrifice it. If you do, you gain life equal to its toughness.": the same bound sacrifice of the
      // targets as they are now, then what follows it (`conditional` on `didPrevious`, reading the permanent as it last was, `sacrificed`), in one delayed ability.
      if (
        effect.effect.kind === 'sequence' &&
        effect.effect.effects[0]?.kind === 'sacrifice' &&
        effect.effect.effects[0].objects.kind === 'target'
      ) {
        const [first, ...after] = effect.effect.effects;
        if (first?.kind !== 'sacrifice' || first.objects.kind !== 'target') return done(state);
        const ids = resolveObjects(state, first.objects, ctx, targets).filter(
          (id) => state.objects[id]?.zone === 'battlefield',
        );
        if (ids.length === 0) return done(state);
        const ability: TriggeredAbility = {
          kind: 'triggered',
          trigger,
          effect: {
            kind: 'sequence',
            effects: [{ ...first, objects: { kind: 'boundObjects', ids } }, ...after],
          },
        };
        return done({
          ...state,
          delayedTriggers: [
            ...state.delayedTriggers,
            { source: res.source, controller: res.controller, ability },
          ],
        });
      }
      // Mnemonic Betrayal (CR 603.7, 603.7c, 400.7): "if any of those cards remain exiled, return them to their owners' graveyards": ONE delayed ability for all the cards the exile
      // moved, bound as they are now; one that left exile since is a new object and is not found. With none in exile there is nothing to wait for.
      if (
        effect.effect.kind === 'moveToZone' &&
        effect.effect.to === 'graveyard' &&
        effect.effect.objects.kind === 'moved'
      ) {
        const ids = (res.lastMoved ?? []).filter(
          (id) => state.objects[id]?.zone === 'exile' && state.objects[id]?.token === null,
        );
        if (ids.length === 0) return done(state);
        const ability: TriggeredAbility = {
          kind: 'triggered',
          trigger,
          effect: { ...effect.effect, objects: { kind: 'boundObjects', ids, zone: 'exile' } },
        };
        return done({
          ...state,
          delayedTriggers: [
            ...state.delayedTriggers,
            { source: res.source, controller: res.controller, ability },
          ],
        });
      }
      if (
        (effect.effect.kind === 'exile' ||
          effect.effect.kind === 'sacrifice' ||
          // Issue 103 (CR 903.9, 603.7c): "Return it to the command zone at the beginning of the next end step", bound to the permanent as it is now.
          (effect.effect.kind === 'moveToZone' && effect.effect.to === 'command') ||
          // CR 603.7c, 400.7j (Zara): "Return that creature to its owner's hand at the beginning of the next end step", bound to the permanent as it is now.
          (effect.effect.kind === 'moveToZone' && effect.effect.to === 'hand') ||
          // U.S.S. Farragut (CR 603.7c, 401.3): "put it on the bottom of your library at the beginning of the next end step", bound to the permanent as it is now.
          (effect.effect.kind === 'moveToZone' && effect.effect.to === 'library')) &&
        effect.effect.objects.kind === 'moved'
      ) {
        let ids = (res.lastMoved ?? []).filter((id) => state.objects[id]?.zone === 'battlefield');
        // Planeswalker's Mischief (CR 603.7c, 400.7j): "At the beginning of the next end step, if you haven't cast it, return it to its owner's hand": the card an effect before it exiled,
        // as it is now, in exile; once cast it is a new object and is not found.
        const inExile =
          ids.length === 0 &&
          effect.effect.kind === 'moveToZone' &&
          effect.effect.to === 'hand' &&
          (res.lastMoved ?? []).some((id) => state.objects[id]?.zone === 'exile');
        if (inExile) {
          ids = (res.lastMoved ?? []).filter(
            (id) => state.objects[id]?.zone === 'exile' && state.objects[id]?.token === null,
          );
        }
        // One delayed ability for all of them, as the text says (CR 603.7, "Exile them ..."): a player never has to order the tokens of one effect. It is the ability of the
        // source of the ability that created it (CR 603.7e), about those objects only (CR 603.7c). With none there is nothing to wait for.
        if (ids.length === 0) return done(state);
        const ability: TriggeredAbility = {
          kind: 'triggered',
          trigger,
          effect:
            effect.effect.kind === 'moveToZone'
              ? {
                  ...effect.effect,
                  objects: {
                    kind: 'boundObjects',
                    ids,
                    ...(inExile ? { zone: 'exile' as const } : {}),
                  },
                }
              : {
                  kind: effect.effect.kind,
                  objects: { kind: 'boundObjects', ids },
                  // Cauldron Dance (CR 701.21a): "its controller sacrifices it" stays with whoever controls it then.
                  ...(effect.effect.kind === 'sacrifice' && effect.effect.byController === true
                    ? { byController: true as const }
                    : {}),
                },
        };
        return done({
          ...state,
          delayedTriggers: [
            ...state.delayedTriggers,
            { source: res.source, controller: res.controller, ability },
          ],
        });
      }
      // CR 603.7, 603.7c, 400.7j (Temporal Tribulation): "Exile two target permanents you control. Return those cards to the battlefield under their owner's control at the beginning of
      // the next end step": ONE delayed ability for the whole group, as the text says, so the cards enter together. It is about the cards the exile moved as they are now, in exile
      // (`boundObjects` with `zone` 'exile': a card that left since is a new object and is not found); a token that was exiled has ceased to exist (CR 111.8). With one card (or none)
      // the ability of each card below is made, as before.
      if (
        effect.effect.kind === 'moveToZone' &&
        effect.effect.to === 'battlefield' &&
        effect.effect.objects.kind === 'moved' &&
        effect.effect.attachTo === undefined
      ) {
        const cards = (res.lastMoved ?? []).filter(
          (id) => state.objects[id]?.zone === 'exile' && state.objects[id]?.token === null,
        );
        if (cards.length > 1) {
          const ability: TriggeredAbility = {
            kind: 'triggered',
            trigger,
            effect: {
              ...effect.effect,
              objects: { kind: 'boundObjects', ids: cards, zone: 'exile' },
            },
          };
          return done({
            ...state,
            delayedTriggers: [
              ...state.delayedTriggers,
              { source: res.source, controller: res.controller, ability },
            ],
          });
        }
      }
      // The Guardian of Forever (CR 603.7c, 400.7j): "Return that card to the battlefield under its owner's control at the beginning of the next end step", about the card the cost of the
      // ability sacrificed as it is now, in its owner's graveyard (`boundObjects` with the zone): one that is not there when the ability triggers is a new object and is not found.
      if (
        effect.effect.kind === 'moveToZone' &&
        effect.effect.to === 'battlefield' &&
        effect.effect.objects.kind === 'sacrificedCostCard'
      ) {
        const ids = resolveObjects(state, effect.effect.objects, ctx, targets).filter(
          (id) => state.objects[id]?.zone === 'graveyard',
        );
        if (ids.length === 0) return done(state);
        const ability: TriggeredAbility = {
          kind: 'triggered',
          trigger,
          effect: {
            ...effect.effect,
            objects: { kind: 'boundObjects', ids, zone: 'graveyard' },
          },
        };
        return done({
          ...state,
          delayedTriggers: [
            ...state.delayedTriggers,
            { source: res.source, controller: res.controller, ability },
          ],
        });
      }
      // U.S.S. Farragut (CR 603.7c, 603.12, 401.3): "At the beginning of the next end step, put it on the bottom of your library. When you do, draw a card.": the same bound put of the
      // permanents the effect before it put onto the battlefield, then the reflexive ability (`ifMoved`) the put creates when it moved one; one that left since is a new object (CR 400.7).
      if (
        effect.effect.kind === 'sequence' &&
        effect.effect.effects[0]?.kind === 'moveToZone' &&
        effect.effect.effects[0].to === 'library' &&
        effect.effect.effects[0].objects.kind === 'moved'
      ) {
        const [put, ...after] = effect.effect.effects;
        const ids = (res.lastMoved ?? []).filter((id) => state.objects[id]?.zone === 'battlefield');
        if (put === undefined || ids.length === 0) return done(state);
        const ability: TriggeredAbility = {
          kind: 'triggered',
          trigger,
          effect: {
            kind: 'sequence',
            effects: [{ ...put, objects: { kind: 'boundObjects', ids } }, ...after],
          },
        };
        return done({
          ...state,
          delayedTriggers: [
            ...state.delayedTriggers,
            { source: res.source, controller: res.controller, ability },
          ],
        });
      }
      // Vanish into Memory (CR 603.7c, 400.7, 608.2c): "return that card to the battlefield under its owner's control. If you do, discard cards equal to that creature's toughness": one
      // ability for each card the exile before it moved, about that card as it is now (its subject); what follows the return reads the permanent it became (`moved` in the ability).
      const [firstMove, ...afterMove] =
        effect.effect.kind === 'sequence' ? effect.effect.effects : [];
      if (
        firstMove?.kind === 'moveToZone' &&
        firstMove.to === 'battlefield' &&
        firstMove.objects.kind === 'moved'
      ) {
        const ability: TriggeredAbility = {
          kind: 'triggered',
          trigger,
          effect: {
            kind: 'sequence',
            effects: [{ ...firstMove, objects: { kind: 'triggerSubject' } }, ...afterMove],
          },
        };
        return done({
          ...state,
          delayedTriggers: [
            ...state.delayedTriggers,
            ...(res.lastMoved ?? [])
              .filter((card) => state.objects[card]?.token === null)
              .map((card) => ({
                source: res.source,
                controller: res.controller,
                ability,
                subject: card,
              })),
          ],
        });
      }
      // CR 603.7c, 400.7 (Sakashima the Impostor): "Return ~ to its owner's hand at the beginning of the next end step": the delayed ability is about the source as it is now, on the
      // battlefield (`boundObjects`: once it has left it is a new object and nothing happens).
      if (
        effect.effect.kind === 'moveToZone' &&
        effect.effect.to === 'hand' &&
        effect.effect.objects.kind === 'this'
      ) {
        if (state.objects[res.source]?.zone !== 'battlefield') return done(state);
        const ability: TriggeredAbility = {
          kind: 'triggered',
          trigger,
          effect: {
            ...effect.effect,
            objects: { kind: 'boundObjects', ids: [res.source] },
          },
        };
        return done({
          ...state,
          delayedTriggers: [
            ...state.delayedTriggers,
            { source: res.source, controller: res.controller, ability },
          ],
        });
      }
      if (effect.effect.kind === 'moveToZone') {
        // Issue 89 (CR 603.7c, 400.7): "Return this card to the battlefield attached to that creature at the beginning of the next end step": the creature is the object
        // the effect before it returned, bound as it is now (`boundObjects`: found later only if it is still that object on the battlefield, else the Aura stays, CR 303.4g).
        const back: Effect = {
          ...effect.effect,
          objects: { kind: 'triggerSubject' },
          ...(effect.effect.attachTo?.kind === 'moved'
            ? { attachTo: { kind: 'boundObjects' as const, ids: res.lastMoved ?? [] } }
            : {}),
        };
        const ability: TriggeredAbility = { kind: 'triggered', trigger, effect: back };
        const cards =
          effect.effect.objects.kind === 'triggerCard' || effect.effect.objects.kind === 'thisCard'
            ? resolveObjects(state, effect.effect.objects, ctx, targets)
            : (res.lastMoved ?? []);
        return done({
          ...state,
          delayedTriggers: [
            ...state.delayedTriggers,
            ...cards
              .filter((card) => state.objects[card]?.token === null)
              .map((card) => ({
                source: res.source,
                controller: res.controller,
                ability,
                subject: card,
              })),
          ],
        });
      }
      // D-217 (CR 603.7c): the amount of mana "spent to cast that spell" and the player "its controller" are what the spell was as this resolves.
      const inner = effect.effect;
      let player: SeatId | undefined;
      let baked: Effect = bakeStillExiled(inner, res.lastMoved ?? []);
      if (
        inner.kind === 'addMana' &&
        inner.mana.kind === 'fixed' &&
        inner.mana.times !== undefined
      ) {
        baked = {
          ...inner,
          mana: { ...inner.mana, times: amountOf(state, inner.mana.times, ctx, targets) },
        };
      } else if (inner.kind === 'addManaCombination') {
        // CR 603.7c (Plasm Capture): "that spell's mana value" is what the spell was as this resolves, fixed now.
        baked = { ...inner, amount: amountOf(state, inner.amount, ctx, targets) };
      } else if (inner.kind === 'castFree' && inner.objects.kind === 'moved') {
        // CR 603.7c, 400.7, 608.2g (Power Pack): "At the beginning of your next upkeep, you may cast that card without paying its mana cost": the card the effect before it exiled, bound
        // as it is now (`boundObjects` in exile: a card that left exile since is a new object and is not found). With none in exile there is nothing to wait for.
        const ids = (res.lastMoved ?? []).filter((id) => state.objects[id]?.zone === 'exile');
        if (ids.length === 0) return done(state);
        baked = { ...inner, objects: { kind: 'boundObjects', ids, zone: 'exile' } };
      } else if (inner.kind === 'createToken') {
        // CR 603.7c, 608.2c (The Eagles Are Coming!): "At the beginning of the next upkeep, create a token for each creature returned to your hand this way": how many is what the effect
        // before it counted as it resolved (`thisWay`), fixed now, when the delayed ability is created; a token returned to the hand still counts.
        baked = bindThisWay(inner, ctx.thisWay);
      } else if (inner.kind === 'draw' && inner.player.kind !== 'you') {
        player = resolvePlayers(state, inner.player, ctx, targets)[0];
        if (player === undefined) return done(state);
        baked = { ...inner, player: { kind: 'triggerPlayer' } };
      } else if (inner.kind === 'sequence') {
        // CR 603.7c (issue 81, Synthetic Destiny): "reveal cards ... until you reveal that many creature cards" at the next end step: how many is what the effect before it did as it
        // resolved (`thisWay`), fixed now, when the delayed ability is created.
        baked = bindThisWay(inner, ctx.thisWay);
        // Issue 144 (Glimpse the Impossible, CR 603.7c, 400.7): "At the beginning of the next end step, if any of those cards remain exiled, put them into your graveyard, then create a
        // token for each card put into your graveyard this way": the cards are the ones the effect before it exiled, bound as they are now (`boundObjects` in exile: a card that left
        // exile since is a new object and is not found). With none in exile there is nothing to wait for.
        const [first, ...rest] = inner.effects;
        if (
          first?.kind === 'moveToZone' &&
          first.to === 'graveyard' &&
          first.objects.kind === 'moved'
        ) {
          const ids = (res.lastMoved ?? []).filter((id) => state.objects[id]?.zone === 'exile');
          if (ids.length === 0) return done(state);
          baked = {
            ...inner,
            effects: [{ ...first, objects: { kind: 'boundObjects', ids, zone: 'exile' } }, ...rest],
          };
        }
      }
      const ability: TriggeredAbility = { kind: 'triggered', trigger, effect: baked };
      return done({
        ...state,
        delayedTriggers: [
          ...state.delayedTriggers,
          {
            source: res.source,
            controller: res.controller,
            ability,
            ...(player === undefined ? {} : { player }),
            // CR 514.2: "the next main phase this turn" ends with the turn if no main phase of it is left.
            ...(effect.at.step === 'nextMainThisTurn' ? { untilEndOfTurn: true as const } : {}),
            // Full Throttle (CR 603.7b, 514.2): "At the beginning of each combat this turn": it triggers at every such step left in the turn, and ends with the turn.
            ...(effect.eachThisTurn === true
              ? { repeat: true as const, untilEndOfTurn: true as const }
              : {}),
          },
        ],
      });
    }

    case 'delayedCast': {
      // CR 603.7, 603.7a, 603.7b, 603.7d, 514.2 (D-336): "When you next cast an instant or sorcery spell this turn, copy that spell": a delayed triggered
      // ability of the controller of the spell or ability as it resolved, on a cast by that player of a spell the filter names. It is found after events that
      // happen after this (`findDelayedTriggers`: the cast that made it is already past), triggers once and ends with the turn.
      // CR 603.7c, 500.1, 514.2 (Nuka-Nuke Launcher): "Until the end of defending player's next turn, that player gets two rad counters whenever they cast a spell": the delayed ability
      // belongs to the controller but waits for the spells of the defending player, fixed now, at every cast until the end of that player's next turn (this turn not counted).
      if (effect.castBy === 'defendingPlayer') {
        const [defender] = resolvePlayers(state, { kind: 'defendingPlayer' }, ctx, targets);
        if (defender === undefined) return done(state);
        const watching: TriggeredAbility = {
          kind: 'triggered',
          trigger: { kind: 'castSpell', filter: effect.filter, by: 'any' },
          effect: effect.effect,
        };
        return done({
          ...state,
          delayedTriggers: [
            ...state.delayedTriggers,
            {
              source: res.source,
              controller: res.controller,
              ability: watching,
              repeat: true,
              castBy: defender,
              untilEndOfTurnOf: {
                seat: defender,
                turnsTaken: (state.seats[defender]?.turnsTaken ?? 0) + 1,
              },
            },
          ],
        });
      }
      const ability: TriggeredAbility = {
        kind: 'triggered',
        trigger: { kind: 'castSpell', filter: effect.filter, by: 'you' },
        effect: effect.effect,
        // CR 603.3d (Showdown of the Skalds): the delayed ability's own targets are chosen as it goes on the stack.
        ...(effect.targets === undefined ? {} : { targets: effect.targets }),
      };
      return done({
        ...state,
        delayedTriggers: [
          ...state.delayedTriggers,
          {
            source: res.source,
            controller: res.controller,
            ability,
            untilEndOfTurn: true,
            // CR 603.7: "Whenever you cast ... this turn" triggers at each cast, "when you next cast" at the next one only.
            ...(effect.repeat === true ? { repeat: true as const } : {}),
          },
        ],
      });
    }

    case 'delayedAttackerPump': {
      // CR 603.7, 500.1 (Jace, Architect of Thought): each creature an opponent of the controller declares as an attacker until the controller's next turn gets the change until end of turn.
      // CR 508.1b (Jace, Reality Sculptor): with `at`, each creature declared as attacking the controller or a planeswalker the controller controls, whoever controls it.
      const ability: TriggeredAbility = {
        kind: 'triggered',
        trigger:
          effect.at === undefined
            ? { kind: 'attacks', what: { controller: 'opponent', types: ['creature'] } }
            : { kind: 'attacks', what: { types: ['creature'] }, at: effect.at },
        effect: {
          kind: 'modifyPt',
          objects: { kind: 'triggerSubject' },
          power: effect.power,
          toughness: effect.toughness,
          duration: 'untilEndOfTurn',
        },
      };
      return done({
        ...state,
        delayedTriggers: [
          ...state.delayedTriggers,
          {
            source: res.source,
            controller: res.controller,
            ability,
            repeat: true,
            until: {
              seat: res.controller,
              turnsTaken: (state.seats[res.controller]?.turnsTaken ?? 0) + 1,
            },
          },
        ],
      });
    }

    case 'delayedCopy': {
      // CR 603.7, 603.7a, 603.7b, 707.10 (Jaya's Phoenix, Leori, Repeated Reverberation): a delayed ability of the controller that waits for the first cast or activation it names
      // after this, then copies that spell or ability. It is found after the events that happen after this, triggers once and ends with the turn (`repeat`: at each one).
      const triggers: Trigger[] = (effect.casts ?? []).map((filter) => ({
        kind: 'castSpell',
        filter,
        by: 'you',
      }));
      if (effect.activation !== undefined) {
        // Leori: the planeswalker type the controller chose, as it was as the ability was activated.
        let ofSource: ObjectFilter | undefined;
        if (effect.activation.ofChosenType === true) {
          const chosen = res.chosenCreatureType;
          if (chosen === undefined) return done(state);
          ofSource = { types: ['planeswalker'], subtypes: [chosen] };
        }
        triggers.push({
          kind: 'activatesAbility',
          who: 'you',
          anySource: true,
          ...(effect.activation.loyalty === true ? { loyalty: true as const } : {}),
          ...(effect.activation.xCost === true ? { xCost: true as const } : {}),
          ...(ofSource === undefined ? {} : { ofSource }),
        });
      }
      const [first, ...rest] = triggers;
      if (first === undefined) return done(state);
      const copy: Effect = {
        kind: 'copySpell',
        spell: { kind: 'triggerSubject' },
        newTargets: 'may',
        ...(effect.count === undefined ? {} : { count: effect.count }),
      };
      const ability: TriggeredAbility = { kind: 'triggered', trigger: first, effect: copy };
      return done({
        ...state,
        delayedTriggers: [
          ...state.delayedTriggers,
          {
            source: res.source,
            controller: res.controller,
            ability,
            untilEndOfTurn: true,
            ...(rest.length === 0 ? {} : { also: rest }),
            ...(effect.repeat === true ? { repeat: true as const } : {}),
          },
        ],
      });
    }

    case 'spellGainsKeyword': {
      // CR 702.44a, 702.44d: "it gains sunburst": the spell the cast trigger is about, if it is still a spell on the stack as this resolves, remembers the keyword; the permanent it
      // becomes reads it as it enters (`rules/enters-keywords.ts`), one instance for each time it was gained. A copy of a spell was not cast (CR 707.10) and is not given one.
      let next = state;
      for (const id of resolveObjects(state, effect.spell, ctx, targets)) {
        const spell = next.objects[id];
        if (
          spell === undefined ||
          spell.zone !== 'stack' ||
          spell.stack?.kind !== 'spell' ||
          spell.copyOf !== undefined
        ) {
          continue;
        }
        next = patchObject(next, id, {
          stack: {
            ...spell.stack,
            gainedKeywords: [...(spell.stack.gainedKeywords ?? []), effect.keyword],
          },
        });
      }
      return done(next);
    }

    case 'spellGainsAbility': {
      // CR 613.1f, 603.6a (Galea, Kindler of Hope): the spell the cast trigger is about, if it is still a spell on the stack as this resolves, remembers the ability; the permanent it becomes has it
      // as it enters (`permanentGains`, `rules/zones.ts`), so its own enters trigger fires, and loses it when it leaves (a new object, CR 400.7). A copy was not cast (CR 707.10).
      let next = state;
      for (const id of resolveObjects(state, effect.spell, ctx, targets)) {
        const spell = next.objects[id];
        if (
          spell === undefined ||
          spell.zone !== 'stack' ||
          spell.stack?.kind !== 'spell' ||
          spell.copyOf !== undefined
        ) {
          continue;
        }
        next = patchObject(next, id, {
          stack: {
            ...spell.stack,
            permanentGains: [...(spell.stack.permanentGains ?? []), effect.ability],
          },
        });
      }
      return done(next);
    }

    case 'createEmblem': {
      // CR 114.1, 114.2 (D-201): the controller of the effect gets the emblem, or each player the effect names ("Target opponent gets an emblem with ...": they own and control it).
      let withEmblems = state;
      const emblemEvents: GameEvent[] = [];
      const getting =
        effect.player === undefined
          ? [res.controller]
          : resolvePlayers(state, effect.player, ctx, targets);
      // What made it names its printed card ("Elspeth, Knight-Errant Emblem"), for the board.
      const source = sourceInfo(state, res.source)?.name;
      for (const seat of getting) {
        // CR 607.2d: the creature type this resolution chose stays with the emblem, whose abilities read "the chosen type".
        const r = createEmblem(
          withEmblems,
          seat,
          effect.abilities,
          effect.text,
          source,
          undefined,
          res.chosenCreatureType === undefined
            ? undefined
            : { creatureType: res.chosenCreatureType },
        );
        withEmblems = r.state;
        emblemEvents.push(...r.events);
      }
      return done(withEmblems, emblemEvents);
    }

    case 'empowerJace':
      // CR 701.71a (D-201): N is read now (CR 107.3c, 608.2h); the token, the choice and the counters come up as the instruction runs (rules/empower.ts).
      return done(
        state,
        [],
        [
          {
            kind: 'empowerJace',
            amount: Math.max(0, amountOf(state, effect.amount, ctx, targets)),
            chosen: null,
          },
        ],
      );

    case 'damageCantBePreventedThisTurn':
      // CR 615.12, 611.2a: for the rest of this turn no damage is prevented (read by `damageCantBePrevented`, `rules/global-statics.ts`).
      return done({ ...state, turn: { ...state.turn, damageUnpreventable: true } });

    case 'spellsCantBeCounteredThisTurn':
      // CR 101.2, 611.2a: for the rest of this turn the spells the filter names are not countered (read by `canBeCountered`, `rules/restrictions.ts`).
      return done({
        ...state,
        turn: {
          ...state.turn,
          uncounterableSpells: [
            ...(state.turn.uncounterableSpells ?? []),
            { seat: res.controller, spells: effect.spells },
          ],
        },
      });

    case 'additionalLandDropThisTurn':
      // CR 305.2, 305.3: only the active player plays lands, so the extra land plays count for the active player's turn only.
      return done(
        res.controller === state.turn.activeSeat
          ? {
              ...state,
              turn: {
                ...state.turn,
                // CR 107.3a: "play X additional lands": the X of the spell, read as the effect runs; none for 0 or less.
                extraLandDrops:
                  state.turn.extraLandDrops +
                  Math.max(0, amountOf(state, effect.count, ctx, targets)),
              },
            }
          : state,
      );

    case 'blight':
      // CR 701.68a (Blight): the controller chooses a creature they control and puts the counters on it as the instruction runs (rules/blight-effect.ts).
      return done(state, [], [{ kind: 'blight', count: effect.count, chosen: null }]);

    case 'loyaltyTimesThisTurn': {
      // CR 606.3, 611.2a (Kaito, Dancing Shadow): the permanent with the ability may have its loyalty abilities activated this many times this turn (`rules/loyalty.ts` reads it).
      const sourceId = ctx.source;
      if (sourceId === null || state.objects[sourceId]?.zone !== 'battlefield') return done(state);
      const [timestamp, stamped] = allocateTimestamp(state);
      return done({
        ...stamped,
        continuousEffects: [
          ...stamped.continuousEffects,
          {
            id: `ce${timestamp}`,
            timestamp,
            objects: [sourceId],
            until: 'endOfTurn',
            change: { kind: 'loyaltyTimes', times: effect.times },
          },
        ],
      });
    }

    case 'yourPlaneswalkersLoyaltyTimesThisTurn': {
      // CR 606.3, 611.2c (Urza Assembles the Titans): a rule of the game for the controller until the end of the turn, read as each planeswalker's limit is counted (`rules/loyalty.ts`),
      // so it covers a planeswalker that comes under their control later in the turn, and it lasts after its source has left the battlefield.
      const [timestamp, stamped] = allocateTimestamp(state);
      return done({
        ...stamped,
        continuousEffects: [
          ...stamped.continuousEffects,
          {
            id: `ce${timestamp}`,
            timestamp,
            objects: [],
            until: 'endOfTurn',
            change: { kind: 'loyaltyTimesOfSeat', seat: res.controller, times: effect.times },
          },
        ],
      });
    }

    case 'turnManaTrigger': {
      // CR 605.1b, 611.2a: it lasts until the cleanup step ends and follows no object (`rules/mana-triggers.ts` reads it as mana is made).
      const [timestamp, stamped] = allocateTimestamp(state);
      return done({
        ...stamped,
        continuousEffects: [
          ...stamped.continuousEffects,
          {
            id: `ce${timestamp}`,
            timestamp,
            objects: [],
            until: 'endOfTurn',
            change: { kind: 'turnManaTrigger', what: effect.what, mana: effect.mana },
          },
        ],
      });
    }

    case 'forgetLoyaltyActivations': {
      // CR 606.3 (The Chain Veil): the loyalty activations of these permanents this turn no longer count toward the limit of one.
      const ids = new Set(resolveObjects(state, effect.objects, ctx, targets));
      if (ids.size === 0) return done(state);
      return done({
        ...state,
        turnLog: {
          ...state.turnLog,
          activated: state.turnLog.activated.map((a) =>
            a.loyalty === true && ids.has(a.object) ? { ...a, forgotten: true as const } : a,
          ),
        },
      });
    }

    case 'moveCounterFromThis': {
      // CR 122.1, 122.6 (Gatewatch Beacon): the counters come off the permanent of the ability and go on the permanent the trigger is about; what the destination can't have is lost.
      const sourceId = ctx.source;
      const source = sourceId === null ? undefined : state.objects[sourceId];
      if (sourceId === null || source === undefined || source.zone !== 'battlefield') {
        return done(state);
      }
      const have = source.counters[effect.counter] ?? 0;
      const moved = Math.min(effect.count, have);
      if (moved <= 0 || counterRemovalLocked(state, source, effect.counter)) return done(state);
      const [destination] = resolveObjects(state, effect.to, ctx, targets);
      if (destination === undefined || destination === sourceId) return done(state);
      if (state.objects[destination]?.zone !== 'battlefield') return done(state);
      let next = patchObject(state, sourceId, {
        counters: { ...source.counters, [effect.counter]: have - moved },
      });
      const events: GameEvent[] = [
        { kind: 'counterRemoved', object: sourceId, counter: effect.counter, count: moved },
      ];
      const put = putCountersOn(
        state,
        next,
        destination,
        effect.counter,
        moved,
        ctx.controller,
        counterBlockers(state),
        counterBonuses(state),
      );
      next = put.state;
      events.push(...put.events);
      return done(next, events);
    }

    case 'moveCountersOnto':
      // CR 122.1 (issue 230): the counters move one at a time, each a choice of the controller, as the instruction runs (rules/move-counters.ts).
      return done(
        state,
        [],
        [{ kind: 'moveCounters', counter: effect.counter, to: effect.to, chosen: null }],
      );

    case 'copyOneOfTriggerCards':
      // CR 603.2c, 707.2 (Twilight Diviner): the permanents of the batch that are still on the battlefield, one of which the controller copies (rules/populate.ts).
      return done(
        state,
        [],
        [
          {
            kind: 'populate',
            among: (res.triggerCards ?? []).filter(
              (id) => state.objects[id]?.zone === 'battlefield',
            ),
            chosen: null,
          },
        ],
      );

    case 'copyEachOfTriggerCards': {
      // CR 603.2c, 608.2c, 707.2 (Kambal): a copy of each permanent of the batch, read as it is or as it last was (CR 608.2h), all of them one creation (CR 111.2, 616.1).
      const parts = (res.triggerCards ?? []).flatMap((id) => {
        const definition = tokenDefinitionOf(
          state,
          { kind: 'copyOf', object: { kind: 'moved' } },
          { ...ctx, moved: [id] },
          targets,
        );
        return definition === null ? [] : [{ definition, count: 1, original: true }];
      });
      if (parts.length === 0) return done(state);
      const made = makeSettled(state, res, res.controller, parts, effect.tapped === true, flow);
      if (made.kind === 'asked') return asking(state, made);
      return {
        ...done(made.state, made.events, made.front),
        lastMoved: made.created,
        createdTokens: [...(res.createdTokens ?? []), ...made.created],
        performed: made.created.length,
      };
    }

    case 'populate':
      // CR 701.36 (D-627): the choice of the creature token and its copy come up as the instruction runs (rules/populate.ts).
      return done(
        state,
        [],
        [
          {
            kind: 'populate',
            ...(effect.tapped === true ? { tapped: true as const } : {}),
            chosen: null,
          },
        ],
      );

    case 'distributeCountersAmong': {
      // CR 608.2d, 608.2h (Vastwood Hydra): the count is read now (a creature that left is read as it last existed, CR 113.7a); the objects are the ones the group names now, and the
      // division is the controller's choice as the instruction runs (rules/distribute-among.ts).
      const among = resolveObjects(state, effect.among, ctx, targets);
      const count = Math.max(0, amountOf(state, effect.count, ctx, targets));
      if (count === 0 || among.length === 0) return done(next);
      return done(
        next,
        [],
        [
          {
            kind: 'distributeCounters',
            counter: effect.counter,
            among,
            left: count,
            given: [],
            chosen: null,
          },
        ],
      );
    }

    case 'bolster':
      // CR 701.39a: N is read now (CR 608.2h); the choice among the weakest creatures and the counters come up as the instruction runs (rules/bolster.ts).
      return done(
        state,
        [],
        [
          {
            kind: 'bolster',
            amount: Math.max(0, amountOf(state, effect.count, ctx, targets)),
            chosen: null,
          },
        ],
      );

    case 'amass':
      // CR 701.47a (D-367): N is read now (CR 608.2h); the token, the choice of the Army and the counters come up as the instruction runs (rules/amass.ts).
      return done(
        state,
        [],
        [
          {
            kind: 'amass',
            subtype: effect.subtype,
            amount: Math.max(0, amountOf(state, effect.count, ctx, targets)),
            chosen: null,
          },
        ],
      );

    case 'pair':
      // CR 702.95a, 702.95c (D-286): the creature to pair with is chosen as this comes up (rules/soulbond.ts).
      return done(state, [], [{ kind: 'pair', partner: effect.partner, chosen: null }]);

    case 'ringTempts':
      // CR 701.54a (D-196): the controller's Ring-bearer is chosen as this comes up (rules/ring.ts).
      return done(state, [], [{ kind: 'ringTempts', chosen: null }]);

    case 'myriad':
      return runMyriad(
        state,
        res,
        effect,
        resolvePlayers(state, { kind: 'eachOpponent' }, ctx, targets),
        flow,
      );

    case 'delayedSacrifice': {
      // CR 603.7, 701.54c (D-196): about the creature whose event triggered the ability (the blocker): at the end of combat its controller
      // sacrifices it. The delayed ability belongs to the controller of the Ring's ability and names that creature (CR 603.7c).
      // D-478 (CR 702.147a): `of: 'this'` is the creature with the ability (Decayed): the one that attacked.
      const blocker = effect.of === 'this' ? res.source : res.triggerSubject;
      if (blocker === undefined) return done(state);
      const ability: TriggeredAbility = {
        kind: 'triggered',
        trigger: { kind: 'step', step: 'combatEnd', whose: 'each' },
        effect: { kind: 'sacrifice', objects: { kind: 'this' }, byController: true },
      };
      return done({
        ...state,
        delayedTriggers: [
          ...state.delayedTriggers,
          { source: blocker, controller: res.controller, ability },
        ],
      });
    }

    case 'exileIfDiesThisTurn': {
      // CR 614.1a, 614.6 (Chandra, Awakened Inferno): each permanent named is marked for the rest of this turn; `moveObject` exiles it when it would die.
      let next = state;
      if (effect.ifDamageDealt === true && (ctx.thisWay?.damageDealt ?? 0) < 1) return done(state);
      // "If a creature dealt damage this way would die": only the objects this resolution really dealt damage to (CR 120.3, 615.6), not each one the selector names.
      const damaged = effect.ifDamageDealt === true ? ctx.thisWay?.damagedObjectIds : undefined;
      for (const id of resolveObjects(state, effect.objects, ctx, targets)) {
        if (damaged !== undefined && !damaged.includes(id)) continue;
        if (next.objects[id]?.zone === 'battlefield') {
          next = patchObject(next, id, { exileIfDiesTurn: state.turn.number });
        }
      }
      return done(next);
    }

    case 'exileYourCardsInsteadOfGraveyardThisTurn':
      // CR 614.1a, 611.2a: for the rest of this turn, whatever made the effect has become (`rules/zones.ts`).
      return done(
        state.turn.exileCardsFor?.includes(res.controller) === true
          ? state
          : {
              ...state,
              turn: {
                ...state.turn,
                exileCardsFor: [...(state.turn.exileCardsFor ?? []), res.controller],
              },
            },
      );

    case 'shuffleEnteringFromExileThisTurn':
      return done({ ...state, turn: { ...state.turn, shuffleEnteringFromExile: true } });

    case 'exileInsteadOfGraveyardThisTurn':
      // CR 614.1a, 611.2a (Cosmic Intervention): for the rest of this turn the permanents the filter names are exiled instead of dying (`rules/turn-exile-replacement.ts`).
      return done({
        ...state,
        turn: {
          ...state.turn,
          exileInsteadOfGraveyard: [
            ...(state.turn.exileInsteadOfGraveyard ?? []),
            {
              seat: res.controller,
              source: res.source,
              what: effect.what,
              ...(effect.returnAtNextEndStep === true
                ? { returnAtNextEndStep: true as const }
                : {}),
            },
          ],
        },
      });

    case 'exileIfLeaves': {
      // CR 614.1a, 614.6 (D-459): "If it would leave the battlefield, exile it instead of putting it anywhere else": each permanent the effect before it put onto the
      // battlefield is marked; `moveObject` exiles it when it would go anywhere else. A token the effect named is marked too (it ceases to exist in exile, CR 111.8).
      let next = state;
      for (const id of resolveObjects(state, effect.objects, ctx, targets)) {
        if (next.objects[id]?.zone === 'battlefield') {
          next = patchObject(next, id, { exileIfLeaves: true });
        }
      }
      return done(next);
    }

    case 'planechase':
      // CR 701.31a, 901: a player may planeswalk only in a Planechase game, and there is no plane or planar die here, so nothing happens.
      return done(state);

    case 'becomeMonarch': {
      // CR 725.1, 725.3 (D-127): the designation moves to the one player the selector names (nobody when that
      // player is gone, e.g. the controller of a creature that is no longer known); a player already the monarch
      // stays it and nothing is emitted.
      const [seat] = resolvePlayers(state, effect.player, ctx, targets);
      if (seat === undefined) return done(state);
      const r = becomeMonarch(state, seat);
      return done(r.state, r.events);
    }

    case 'takeInitiative': {
      // CR 726.1, 726.3, 726.5: the one player the selector names takes the initiative; a player who has it takes it again (nothing changes but the venture it triggers).
      const [seat] = resolvePlayers(state, effect.player, ctx, targets);
      if (seat === undefined) return done(state);
      const r = takeInitiative(state, seat);
      return done(r.state, r.events);
    }

    case 'venture': {
      // CR 701.49, 701.49d: each player the selector names ventures, in APNAP order (CR 101.4); each moves the marker as one instruction, which asks for the room when it must.
      const named = resolvePlayers(state, effect.player, ctx, targets);
      return done(
        state,
        [],
        apnapOrder(state, named).map((seat) => ({
          kind: 'venture' as const,
          seat,
          dungeon: effect.dungeon,
          chosen: null,
        })),
      );
    }

    case 'loseLifeManaValue':
      // Issue 97 (Kefka, CR 202.3, 119.3): the owner of each spell cast this way loses life equal to its mana value.
      return runLoseLifeManaValue(state, resolveObjects(state, effect.spells, ctx, targets));

    case 'extraTurn': {
      // CR 500.7: the turn is added directly after the current one; several players are given theirs one at a time in APNAP order, and the most recently created
      // one is taken first (`rules/flow.ts` takes the last of the list).
      const named = resolvePlayers(state, effect.player, ctx, targets);
      const seats = seatsInOrder(state, state.turn.activeSeat).filter((s) => named.includes(s));
      if (seats.length === 0) return done(state);
      // Ral Zarek (CR 500.7): "an extra turn for each coin that comes up heads": the turns are given one after the other.
      const turns =
        effect.count === undefined ? 1 : Math.max(0, amountOf(state, effect.count, ctx, targets));
      const given = Array.from({ length: turns }, () => seats).flat();
      if (given.length === 0) return done(state);
      const waiting = state.extraTurns ?? [];
      const atEnd = effect.atEndStep;
      const riders =
        atEnd === undefined
          ? []
          : given.map((_, i) => ({
              index: waiting.length + i,
              source: res.source,
              controller: res.controller,
              effect: atEnd,
            }));
      return done(
        {
          ...state,
          extraTurns: [...waiting, ...given],
          ...(riders.length === 0
            ? {}
            : { extraTurnRiders: [...(state.extraTurnRiders ?? []), ...riders] }),
        },
        given.map((seat) => ({ kind: 'extraTurnAdded' as const, seat })),
      );
    }

    case 'reverseTurnOrder': // Aeon Engine (rulings of 2019-08-23, CR 103.1 for the default): the turn order goes the other way, or back to the default if it was reversed.
      {
        const reversed = reverseTurnOrder(state);
        return done(reversed.state, reversed.events);
      }

    case 'skipThisTurn': {
      // CR 614.10, 500.2 (Fatespinner): the part is recorded for the turn; the flow does not begin it (`beginStep`).
      const skips = state.turn.skips ?? [];
      if (skips.includes(effect.part)) return done(state);
      return done({ ...state, turn: { ...state.turn, skips: [...skips, effect.part] } });
    }

    case 'controlNextTurn': {
      // CR 723.1: only the decisions of the turn change hands (CR 723.3); a player who has left the game neither controls nor is controlled (CR 800.4a).
      const [seat] = resolvePlayers(state, effect.player, ctx, targets);
      const [by] =
        effect.by === undefined ? [ctx.controller] : resolvePlayers(state, effect.by, ctx, targets);
      if (seat === undefined || by === undefined) return done(state);
      if (getSeat(state, seat).hasLost || getSeat(state, by).hasLost) return done(state);
      return done(addTurnControl(state, seat, by, effect.thenExtraTurn === true), [
        { kind: 'turnControlSet', seat, by },
      ]);
    }

    case 'sacrificeRandomPile':
      return startPermanentPiles(state, ctx.controller, effect.piles);

    case 'skipNextUntapStep': {
      // CR 614.10, 614.10a: one more untap step of each named player is skipped (`rules/flow.ts`); a player who has left the game has none.
      const named = resolvePlayers(state, effect.player, ctx, targets);
      let next = state;
      for (const seat of seatsInOrder(state, state.turn.activeSeat)) {
        if (!named.includes(seat)) continue;
        next = patchSeat(next, seat, {
          untapStepsToSkip: (getSeat(next, seat).untapStepsToSkip ?? 0) + 1,
        });
      }
      return done(next);
    }

    case 'skipTurns': {
      // CR 614.10: the turns are skipped as the turn order reaches the player (`rules/flow.ts`, `rules/skip-turns.ts`); a player who has left the game has none.
      const named = resolvePlayers(state, effect.player, ctx, targets);
      const turns =
        effect.count === undefined ? 1 : Math.max(0, amountOf(state, effect.count, ctx, targets));
      const seats = seatsInOrder(state, state.turn.activeSeat).filter((s) => named.includes(s));
      if (seats.length === 0 || turns === 0) return done(state);
      let next = state;
      for (const seat of seats) {
        next = patchSeat(next, seat, {
          turnsToSkip: (getSeat(next, seat).turnsToSkip ?? 0) + turns,
        });
      }
      return done(next);
    }

    case 'may':
      // CR 608.2d (D-135): "you may [do something]": the controller is asked as this comes up, and what the doing of it counts
      // for "if you do" starts again at 0 (`resetPerformed`). Declining drops only this instruction.
      return {
        ...done(state, [], [{ kind: 'mayEffect', effect: effect.effect, answer: null }]),
        resetPerformed: true,
      };

    case 'chooseOne':
      // CR 608.2d (D-175): the controller chooses one of the offered instructions as this comes up (rules/choose-one.ts).
      return done(
        state,
        [],
        Array.from(
          { length: Math.max(0, amountOf(state, effect.times ?? 1, ctx, targets)) },
          () => ({
            kind: 'chooseOne',
            options: effect.options,
            ...(effect.optional === true ? { optional: true as const } : {}),
            chosen: null,
            // D-229: "Target player adds one mana of any color": the target player chooses.
            ...(effect.chooser === undefined
              ? {}
              : (() => {
                  const chooser = resolvePlayers(state, effect.chooser, ctx, targets)[0];
                  return chooser === undefined ? {} : { chooser };
                })()),
          }),
        ),
      );

    case 'secretNumberGuess':
      return done(
        state,
        [],
        [
          {
            kind: 'secretNumberGuess',
            min: effect.min,
            max: effect.max,
            secret: null,
            guesser: null,
            guess: null,
          },
        ],
      );
    case 'vote':
      // CR 701.38a (D-194): each player votes in turn order from the controller (rules/vote.ts).
      return done(
        state,
        [],
        [
          {
            kind: 'vote',
            options: effect.options,
            cast: [],
            ...(effect.secret === true ? { secret: true as const } : {}),
          },
        ],
      );

    case 'eachPlayerChooses':
      // CR 101.4, 608.2d (Seize the Spotlight): each player named chooses in the order of CR 101.4; not a vote (CR 701.38c), so nothing is revealed and no trigger of voting fires.
      return done(
        state,
        [],
        [
          {
            kind: 'vote',
            options: effect.options,
            cast: [],
            voters: resolvePlayers(state, effect.players, ctx, targets).filter(
              (seat) => !getSeat(state, seat).hasLost,
            ),
            ...(effect.controllerChooses === true ? { byController: true as const } : {}),
            ...(effect.secret === true ? { secret: true as const } : {}),
          },
        ],
      );

    case 'voteFor':
      // CR 701.38a, 701.38b: the same, for the players or the permanents of a filter as the choices.
      return done(
        state,
        [],
        [
          {
            kind: 'vote',
            options: [],
            cast: [],
            choices: effect.choices,
            ...(effect.secret === true ? { secret: true as const } : {}),
            ...(effect.other === true ? { other: true as const } : {}),
            ...(effect.upToOne === true ? { upToOne: true as const } : {}),
          },
        ],
      );

    case 'reflexive':
      // CR 603.12 (D-135): "When you do, ...": a triggered ability, if the `may` before it was done (rules/may-effects.ts).
      return runReflexive(state, res, effect);

    case 'exileTop':
      // D-151: "Exile the top card of your library" (rules/impulse.ts).
      return runExileTop(state, res, effect, ctx, targets);
    case 'extraCombat': {
      // CR 500.8 (D-151, D-187): one more combat phase directly after the phase that is going on (or after the one of the turn's own sequence an added
      // phase follows); the most recently created one occurs first.
      // Seize the Day (CR 505.1a): "followed by an additional main phase": a postcombat main phase after that combat, only when the phase going on is a main phase.
      // Full Throttle (CR 500.8): "After this main phase": nothing is added when the phase going on is not a main phase.
      if (
        (effect.thenMain === true || effect.afterMain === true) &&
        effect.afterSecondMain !== true &&
        state.turn.phase !== 'precombatMain' &&
        state.turn.phase !== 'postcombatMain'
      ) {
        return done(state);
      }
      // World at War (CR 500.8, 505.1a): "After the second main phase this turn": the turn's own postcombat main phase, unless it is the phase going on (or the one an added phase
      // follows); nothing is added once the turn is past it.
      const followed = state.turn.addedAfter ?? state.turn.phase;
      if (effect.afterSecondMain === true && followed === 'ending') return done(state);
      const after: PhaseId = effect.afterSecondMain === true ? 'postcombatMain' : followed;
      return done({
        ...state,
        turn: {
          ...state.turn,
          addedPhases: [
            {
              phase: 'combat',
              after,
              ...(effect.atBeginning === undefined
                ? {}
                : {
                    atBeginning: {
                      source: res.source,
                      controller: res.controller,
                      effect: effect.atBeginning,
                    },
                  }),
              // Bumi, Unleashed (CR 508.1c): "Only land creatures can attack during that combat phase", put in place as that combat begins (`rules/flow.ts`).
              ...(effect.onlyAttackers === undefined
                ? {}
                : {
                    onlyAttackers: {
                      types: effect.onlyAttackers.types,
                      controller: res.controller,
                    },
                  }),
              ...(effect.onlyChosen === undefined
                ? {}
                : {
                    onlyChosen: {
                      objects: resolveObjects(state, effect.onlyChosen, ctx, targets),
                      controller: res.controller,
                    },
                  }),
              // Illusionist's Gambit (CR 508.1c, 508.1d, 611.2c): "those creatures" are fixed now; what binds them is put in place as that combat begins (`rules/flow.ts`).
              ...(effect.those === undefined
                ? {}
                : {
                    those: {
                      objects: resolveObjects(state, effect.those.objects, ctx, targets),
                      controller: res.controller,
                      ...(effect.those.attackIfAble === true
                        ? { attackIfAble: true as const }
                        : {}),
                      ...(effect.those.cantAttackYou === true
                        ? { cantAttackYou: true as const }
                        : {}),
                    },
                  }),
            },
            ...(effect.thenMain === true ? [{ phase: 'main' as const, after }] : []),
            ...(state.turn.addedPhases ?? []),
          ],
        },
      });
    }
    case 'extraEndStep':
      // CR 500.9: only an end step can be followed by another.
      return state.turn.step === 'end'
        ? done({
            ...state,
            turn: { ...state.turn, extraEndSteps: (state.turn.extraEndSteps ?? 0) + 1 },
          })
        : done(state);
    case 'extraBeginningPhase': {
      // CR 500.8 (D-356): a whole beginning phase directly after the phase that is going on; the most recently created one occurs first, so a second
      // one added in the same step goes before the first (both happen before the end step they were added in front of).
      // CR 500.10a (Obeka): "you get" an additional upkeep step adds nothing in a turn that is not the controller's.
      const getter = effect.forPlayer === undefined ? res.controller : res.triggerPlayer;
      if (effect.upkeepOnly === true && state.turn.activeSeat !== getter) return done(state);
      const count = effect.count === undefined ? 1 : amountOf(state, effect.count, ctx, targets);
      if (count <= 0) return done(state);
      // CR 500.9 (The Ninth Doctor): "after this step", in an upkeep step, is before the draw step of the same phase.
      if (effect.afterStep === true && state.turn.step === 'upkeep') {
        const extraUpkeeps = (state.turn.extraUpkeeps ?? 0) + count;
        return done({ ...state, turn: { ...state.turn, extraUpkeeps } });
      }
      const after = state.turn.addedAfter ?? state.turn.phase;
      // CR 500.10, 500.11: an added upkeep step is a beginning phase whose untap and draw steps are skipped (`rules/flow.ts`).
      const phase: AddedPhase =
        effect.upkeepOnly === true
          ? { phase: 'beginning', after, upkeepOnly: true }
          : { phase: 'beginning', after };
      return done({
        ...state,
        turn: {
          ...state.turn,
          addedPhases: [
            ...Array.from({ length: count }, () => phase),
            ...(state.turn.addedPhases ?? []),
          ],
        },
      });
    }
    case 'enterAttacking':
      // CR 508.4 (D-151): creatures put onto the battlefield attacking (rules/enter-attacking.ts).
      return runEnterAttacking(state, res, effect, ctx, targets);
    case 'enterBlocking':
      // CR 506.3, 509.1g (Brimaz): creatures put onto the battlefield blocking (rules/enter-blocking.ts).
      return runEnterBlocking(state, res, effect, ctx, targets);
    case 'becomePlotted':
      // CR 702.170a-d (Jace Reawakened): "If you do, it becomes plotted" (rules/plot-effect.ts).
      return runBecomePlotted(state, effect, res.lastMoved ?? []);
    case 'mayPlay':
      // D-151: "You may play that card this turn" (rules/impulse.ts).
      return runMayPlay(state, res, effect, ctx);
    case 'nextSpellModifier':
      // Issue 121 (CR 601.2f, 702.40a): "the next instant or sorcery spell you cast this turn costs {X} less / has storm" (rules/next-spell.ts).
      return runNextSpellModifier(state, res, effect, ctx, targets);
    case 'playerSpellsCostLess':
      // CR 601.2f, 118.7a, 611.2a: "Until your next turn, ... spells that player casts cost {2} less to cast" (rules/spell-discount.ts).
      return runPlayerSpellsCostLess(state, effect, ctx, targets);
    case 'spellEntersWithCounters':
      // CR 614.1c, 122.6 (Yuna, Grand Summoner): the spell that was cast remembers the counters its permanent enters with (rules/spell-enters-counters.ts).
      return runSpellEntersWithCounters(state, effect, ctx, targets);
    case 'nextSpellPayLife':
      // CR 118.9, 601.2b: "Rather than pay the mana cost of the next spell you cast this turn, you may pay life equal to that spell's mana value" (rules/next-spell-life.ts).
      return runNextSpellPayLife(state, res);
    case 'mayCastEachType':
      // CR 601.2, 118.9, 611.2a: "for each nonland card type, you may cast a spell of that type from among the exiled cards without paying its mana cost" (rules/free-cast.ts).
      return runMayCastEachType(state, res, effect);
    case 'gainActivatedAbilitiesOf':
      // CR 613.1f (issue 159): "this creature gains all activated abilities of that card until end of turn" (rules/may-effects.ts).
      return runGainActivatedAbilitiesOf(state, effect, ctx, targets);
    case 'gainFlashbackFromManaCost':
      // CR 702.34a, 611.2c: "Each instant and sorcery card in your graveyard gains flashback until end of turn" (rules/flashback-grant.ts).
      return runGainFlashbackFromManaCost(state, res, effect);
    case 'gainUnearth':
      // CR 702.84a, 611.2c: "each artifact creature card in your graveyard gains unearth {3} until end of turn" (rules/flashback-grant.ts).
      return runGainUnearth(state, res, effect);
    case 'gainFlashbackToTarget':
      // CR 702.34a, 611.2c: "target instant or sorcery card in your graveyard gains flashback until end of turn" (rules/flashback-grant.ts).
      return runGainFlashbackToTarget(state, res, effect, ctx, targets);
    case 'gainJumpStart':
      // CR 702.133a, 611.2c (Filigree Racer): "target instant or sorcery card in your graveyard gains jump-start until end of turn" (rules/jump-start-grant.ts).
      return runGainJumpStart(state, res, effect, ctx, targets);
    case 'gainEscape':
      // CR 702.138a, 611.2c: "Until end of turn, each creature card in your graveyard gains escape" (rules/escape-grant.ts).
      return runGainEscape(state, res, effect);
    case 'gainEscapeFromManaCost':
      // CR 702.138a, 611.2c (Desdemona, Freedom's Edge): "target creature card in your graveyard gains escape until end of turn. The escape cost is equal to its mana cost plus exile two other cards" (rules/escape-grant.ts).
      return runGainEscapeFromManaCost(state, res, effect, ctx, targets);
    case 'mayCastOneMilled':
      // CR 601.2, 611.2a (Locke, Treasure Hunter): "you may cast a spell from among those cards" (rules/may-effects.ts).
      return runMayCastOneMilled(state, res);
    case 'multiplyDamageThisTurn':
      // CR 614.1a, 614.5, 611.2a (Isengard Unleashed): "it deals triple that damage instead", for the rest of the turn (rules/damage-multiplier.ts).
      return runMultiplyDamageThisTurn(state, effect, ctx);
    case 'multiplyDamageToPlayer':
      // CR 614.1a, 611.2a (Lightning, Army of One): until your next turn (rules/damage-multiplier.ts).
      return runMultiplyDamageToPlayer(
        state,
        effect,
        ctx,
        resolvePlayers(state, effect.player, ctx, targets),
      );
    case 'doubleNextCombatDamage':
      // CR 614.1a, 615.8, 611.2c (Impulsive Maneuvers): "the next time that creature would deal combat damage this turn, it deals double that damage instead" (rules/damage-bonus.ts).
      return runDoubleNextCombatDamage(state, effect, ctx, targets);
    case 'mayCastHandFree':
      // CR 118.9, 611.2a (Yusri, Fortune's Flame): "You may cast spells from your hand this turn without paying their mana costs" (rules/may-effects.ts).
      return runMayCastHandFree(state, res);
    case 'mayCastSpells':
      // CR 601.2, 611.2a (issue 159): "You may cast Zombie spells from your graveyard this turn" (rules/may-effects.ts).
      return runMayCastSpells(
        state,
        res,
        effect,
        effect.graveyardOf === undefined
          ? undefined
          : resolvePlayers(state, effect.graveyardOf, ctx, targets)[0],
      );
    case 'mayCast':
      // CR 608.2d, 601.2, 611.2a (Mission Briefing): "choose an instant or sorcery card in your graveyard. You may cast it this turn": the controller chooses the card as the effect
      // resolves (nothing is asked with one candidate, nothing happens with none), and the permission is then given to the card chosen, as it would be to a target.
      if (effect.objects.kind === 'choose') {
        return done(
          state,
          [],
          [
            {
              kind: 'chooseMove' as const,
              filter: effect.objects.filter,
              count: 1,
              to: 'graveyard' as const,
              position: 'top' as const,
              permit: {
                cast: {
                  ...(effect.exileInstead === true ? { exileInstead: true as const } : {}),
                },
              },
              chosen: null,
            },
          ],
        );
      }
      // CR 601.2, 611.2a (D-135): "You may cast target [card] from your graveyard this turn" (rules/may-effects.ts).
      return runMayCast(state, res, effect, ctx, targets);

    case 'mayPay': {
      // CR 702.101a (D-120): the controller may pay; the effect runs only if they do (rules/pay-unless.ts).
      // D-364 (CR 119.4, 608.2c): a payment of life by an amount ("pay that much life") is worked out now; one of 0 life is no offer.
      // Springheart Nantuko (CR 118.3, 608.2c): "If you didn't create a token this way, ...": what runs when nothing is paid, including when no offer can be made.
      const otherwise =
        effect.otherwise === undefined
          ? []
          : [{ kind: 'effect' as const, effect: effect.otherwise }];
      const cost = resolveMayPayCost(state, effect.cost, ctx, targets);
      if (cost === null) return done(state, [], otherwise);
      // Issue 101 (Gix): "its controller may pay 1 life": the player named is asked and pays, nobody when the selector names none.
      const payer =
        effect.by === undefined
          ? res.controller
          : resolvePlayers(state, effect.by, ctx, targets)[0];
      if (payer === undefined) return done(state, [], otherwise);
      // CR 118.3, 608.2c, 400.7 (Timothar, Baron of Bats): "you may pay {1} and exile it. If you do, ...": a card that cannot be exiled (it left its zone, so it is a new object) makes
      // the payment impossible: nothing is asked and nothing is paid. Paying exiles the card first; the effect then runs with it as the card `exiledThisResolution` names.
      const exiling =
        effect.exiling === undefined
          ? []
          : resolveObjects(state, effect.exiling, ctx, targets)
              .flatMap((id) =>
                state.objects[id] === undefined ? graveyardSuccessors(state, id) : [id],
              )
              .filter((id) => state.objects[id] !== undefined);
      if (effect.exiling !== undefined && exiling.length === 0) return done(state);
      return done(
        state,
        [],
        [
          {
            kind: 'unlessPays' as const,
            seat: payer,
            cost,
            stage: 'ask' as const,
            effect: effect.effect,
            ...(effect.runsAs === 'payer' ? { as: payer } : {}),
            ...(effect.exiling === undefined
              ? {}
              : {
                  whenPaid: [
                    {
                      kind: 'effect' as const,
                      effect: { kind: 'exile' as const, objects: effect.exiling },
                    },
                    { kind: 'effect' as const, effect: effect.effect },
                  ],
                }),
            optional: false,
            ifPaid: true as const,
            ...(otherwise.length === 0 ? {} : { otherwise }),
          },
        ],
      );
    }

    case 'draw': {
      // Dark Deal (CR 608.2c): "that many cards minus one" is each affected player's own number of cards discarded.
      const perSeat = ownCountDraws(effect.count, ctx);
      if (perSeat !== null) {
        return done(
          state,
          [],
          resolvePlayers(state, effect.player, ctx, targets).flatMap((seat) => {
            const n = perSeat(seat);
            return n <= 0 ? [] : [{ kind: 'draw' as const, seat, count: n, commanderChoice: null }];
          }),
        );
      }
      const count = amountOf(state, effect.count, ctx, targets);
      // D-217 (CR 121.1, 608.2d): "may draw up to two cards": the player who draws chooses how many.
      if (effect.upTo === true) {
        return done(
          state,
          [],
          count <= 0
            ? []
            : resolvePlayers(state, effect.player, ctx, targets).map((seat) => ({
                kind: 'drawUpTo' as const,
                seat,
                max: count,
                amount: null,
              })),
        );
      }
      // CR 121.2: one card at a time, so a commander drawn (CR 903.9b) can ask its owner between two
      // draws of the same instruction; the draws run as instructions (rules/draw.ts).
      return done(
        state,
        [],
        count <= 0
          ? []
          : resolvePlayers(state, effect.player, ctx, targets).map((seat) => ({
              kind: 'draw' as const,
              seat,
              count,
              commanderChoice: null,
              ...(effect.reveal === true ? { reveal: true as const } : {}),
            })),
      );
    }

    case 'mill': {
      // CR 701.17a (D-131): each player the selector names mills the amount, in the order CR 101.4 gives.
      const count = amountOf(state, effect.count, ctx, targets);
      const milling = resolvePlayers(state, effect.player, ctx, targets);
      // CR 701.17a, 107.1a (Singularity Rupture): "half their library" is each player's own library, read before anyone mills (the libraries are independent).
      const counts = milling.map((seat) =>
        millAmountFor(state, effect.count, seat, count, effect.player),
      );
      if (counts.every((n) => n <= 0)) return done(state);
      for (const [i, seat] of milling.entries()) {
        const n = counts[i] ?? 0;
        if (n <= 0) continue;
        const r = millCards(next, seat, n);
        next = r.state;
        events.push(...r.events);
      }
      // D-135: "if you do" counts the cards actually milled.
      const milled = events.reduce((n, e) => n + (e.kind === 'milled' ? e.objects.length : 0), 0);
      // D-210: "the total mana value of those cards": read from the cards as they are in the graveyard (a card's mana value does not change there).
      const value = events.reduce(
        (n, e) =>
          e.kind === 'milled'
            ? n +
              e.objects.reduce((m, id) => {
                const card = next.objects[id];
                return (
                  m + (card === undefined ? 0 : manaValueOfCost(derive(next, card).manaCost, card))
                );
              }, 0)
            : n,
        0,
      );
      // D-327 (CR 400.7j): the cards milled are what `moved` names afterwards ("Mill a card. You may play that card this turn."): new objects in the graveyard.
      const cardsMilled = events.flatMap((e) => (e.kind === 'milled' ? e.objects : []));
      // Dread Summons (CR 701.17a, 608.2c): "for each creature card put into a graveyard this way": the creature cards of the cards milled, as they are in the graveyard.
      const milledCreatures = cardsMilled.filter((id) => {
        const card = next.objects[id];
        return card !== undefined && derive(next, card).types.includes('creature');
      }).length;
      // Dune Chanter (CR 701.17a, 608.2c): "for each land card milled this way": the land cards of the cards milled, as they are in the graveyard.
      const milledLands = cardsMilled.filter((id) => {
        const card = next.objects[id];
        return card !== undefined && derive(next, card).types.includes('land');
      }).length;
      return {
        ...done(next, events),
        performed: milled,
        lastMoved: cardsMilled,
        milledCards: cardsMilled,
        ...(value > 0 || milledCreatures > 0 || milledLands > 0
          ? {
              thisWay: {
                ...(value > 0 ? { milledValue: value } : {}),
                ...(milledCreatures > 0 ? { milledCreature: milledCreatures } : {}),
                ...(milledLands > 0 ? { milledLand: milledLands } : {}),
              },
            }
          : {}),
      };
    }

    case 'manifest':
      // CR 701.40a (D-309): the top card of a library goes onto the battlefield face down as a 2/2 creature.
      return runManifest(state, effect, ctx, targets);

    case 'turnFaceUp':
      // CR 701.40g, 708.8: a face-down permanent is turned face up by the effect, at no cost.
      return runTurnFaceUp(state, effect, ctx, targets);

    case 'putTopFaceDown':
      // CR 708.3 (rules/manifest.ts).
      return runPutTopFaceDown(state, effect, ctx, targets);

    case 'turnFaceDown':
      // CR 708.2a, 708.2b: a face-up permanent becomes a face-down 2/2 creature.
      return runTurnFaceDown(state, effect, ctx, targets);

    case 'gainLife':
    case 'loseLife': {
      const everyone = amountOf(state, effect.amount, ctx, targets);
      let lost = 0;
      let gainedAny = false;
      for (const seat of resolvePlayers(state, effect.player, ctx, targets)) {
        // D-365: "the life that player lost this turn" is each player's own number, read before they lose any more.
        const amount = lifeAmountFor(
          next,
          effect.amount,
          seat,
          () => everyone,
          ctx.thisWay,
          effect.player,
        );
        const r =
          effect.kind === 'gainLife'
            ? gainLifeOf(next, seat, amount, flow, res.source)
            : loseLifeOf(next, seat, amount);
        if ('kind' in r && r.kind === 'asked') {
          return { state, events: [], front: [], needs: r.decision };
        }
        if ('kind' in r && r.kind === 'gained') {
          next = r.state;
          events.push(...r.events);
          if (r.events.length > 0) gainedAny = true;
          continue;
        }
        next = r.state;
        events.push(...r.events);
        // CR 702.101a (D-120): the life lost is remembered for "the total life lost this way": what was really lost, which a replacement effect may have changed (CR 614.1a).
        if (effect.kind === 'loseLife') lost += 'lost' in r ? r.lost : Math.max(0, amount);
      }
      // CR 608.2c: a "you may have target player lose 3 life. If you do, ..." counts as done when some life was lost (`may`, issue 102).
      return {
        ...done(next, events),
        ...(lost > 0 ? { lifeLost: lost } : {}),
        ...(effect.kind === 'loseLife' && lost > 0 ? { performed: 1 } : {}),
        // Skyfisher Spider (CR 608.2c, 119.3): "you may gain 1 life for each ... If you do, ...": life was gained when the gain happened.
        ...(effect.kind === 'gainLife' && gainedAny ? { performed: 1 } : {}),
      };
    }

    case 'meld':
      // CR 701.42a (D-278): exile the permanent and its counterpart, then meld them.
      return runMeld(state, res, effect);

    case 'loseGame': {
      // CR 104.3e (D-269): "each player this creature attacked this turn loses the game": the players the selector names lose it together.
      const lost = loseTheGame(next, resolvePlayers(state, effect.player, ctx, targets));
      return done(lost.state, [...events, ...lost.events]);
    }

    case 'winGame': {
      // CR 104.2b: "You win the game": the player the selector names wins and the game ends (CR 104.1), unless an opponent's "your opponents can't win the game" stops it.
      const [winner] = resolvePlayers(state, effect.player, ctx, targets);
      if (winner === undefined) return done(next, events);
      const won = winTheGame(next, winner);
      return done(won.state, [...events, ...won.events]);
    }

    case 'exchangeLifeWithPt':
      // CR 701.12g: the life total of a player and the power or toughness of a permanent swap.
      return runExchangeLifeWithPt(state, effect, ctx, targets, flow, res.source);

    case 'exchangeLifeTotals': {
      // CR 701.12a, 119.5, 119.7, 119.8 (Profane Transfusion): each of the two players gains or loses the life that makes their total the other's; with fewer than two players in the game
      // (or the same player twice) the exchange can't be completed and nothing happens.
      const seats = resolvePlayers(state, effect.players, ctx, targets).filter(
        (seat) => !getSeat(state, seat).hasLost,
      );
      const [first, second] = seats;
      if (first === undefined || second === undefined || first === second) return done(state);
      const lifeOf = [getSeat(state, first).life, getSeat(state, second).life] as const;
      for (const [seat, becomes] of [
        [first, lifeOf[1]],
        [second, lifeOf[0]],
      ] as const) {
        const delta = becomes - getSeat(next, seat).life;
        if (delta === 0) continue;
        const r =
          delta > 0
            ? gainLifeOf(next, seat, delta, flow, res.source)
            : loseLifeOf(next, seat, -delta);
        if ('kind' in r && r.kind === 'asked') {
          return { state, events: [], front: [], needs: r.decision };
        }
        next = r.state;
        events.push(...r.events);
      }
      return done(next, events);
    }

    case 'redistributeLifeTotals':
      // CR 119.5, 119.7, 119.8 (Reverse the Sands): the controller chooses who gets which total (`rules/redistribute-life.ts`).
      return done(state, [], [startRedistribute(state, res.controller)]);

    case 'setLifeTotal': {
      // CR 119.5 (D-201): the player gains or loses the life that takes their life total to the number; a player who has it already does neither.
      // CR 119.5: the totals change at once, so the amount is read once, before any of them changes.
      const amount = amountOf(state, effect.amount, ctx, targets);
      for (const seat of resolvePlayers(state, effect.player, ctx, targets)) {
        const delta = amount - getSeat(next, seat).life;
        if (delta === 0) continue;
        const r =
          delta > 0
            ? gainLifeOf(next, seat, delta, flow, res.source)
            : loseLifeOf(next, seat, -delta);
        if ('kind' in r && r.kind === 'asked') {
          return { state, events: [], front: [], needs: r.decision };
        }
        if ('kind' in r && r.kind === 'gained') {
          next = r.state;
          events.push(...r.events);
          continue;
        }
        next = r.state;
        events.push(...r.events);
      }
      return done(next, events);
    }

    case 'tapForEachOpponent': {
      // Nihiloor (CR 603.12, 608.2d, 102.2): one choice for each opponent still in the game, in turn order from the controller.
      const remaining = opponentsOf(state, res.controller).sort(
        (a, b) => turnOrderRank(state, res.controller, a) - turnOrderRank(state, res.controller, b),
      );
      return done(
        state,
        [],
        [
          {
            kind: 'chooseTap' as const,
            filter: effect.filter,
            count: 1,
            chosen: null,
            perOpponent: { remaining, picks: [], reflexive: effect.reflexive },
          },
        ],
      );
    }
    case 'tap':
    case 'untap': {
      const tapped = effect.kind === 'tap';
      const what = effect.objects;
      if (what.kind === 'choose') {
        // CR 701.26a, 608.2d (D-216): "Untap up to three lands": the controller chooses what to untap, none up to `count`.
        if (!tapped) {
          const most = amountOf(state, what.count ?? 1, ctx, targets);
          if (most <= 0) return done(state);
          return done(
            state,
            [],
            [
              {
                kind: 'chooseTap' as const,
                filter: what.filter,
                count: most,
                chosen: null,
                anyNumber: true as const,
                untap: true as const,
              },
            ],
          );
        }
        // CR 701.26a, 608.2d (D-139): "tap X untapped Myr you control": the controller chooses what to tap.
        const count = what.anyNumber === true ? 0 : amountOf(state, what.count ?? 1, ctx, targets);
        if (count <= 0 && what.anyNumber !== true) return done(state);
        return done(
          state,
          [],
          [
            {
              kind: 'chooseTap' as const,
              filter: what.filter,
              count,
              chosen: null,
              ...(what.anyNumber === true ? { anyNumber: true as const } : {}),
            },
          ],
        );
      }
      let changed = 0;
      let applied = 0;
      const tappedIds: ObjectId[] = [];
      for (const id of resolveObjects(state, what, ctx, targets)) {
        const obj = next.objects[id];
        if (obj?.zone !== 'battlefield') continue;
        applied += 1;
        if (obj.tapped === tapped) continue;
        if (!tapped) {
          // CR 122.1d (D-145): a permanent with a stun counter loses a counter instead of untapping.
          const r = untapPermanent(next, id);
          next = r.state;
          events.push(...r.events);
          continue;
        }
        next = unmaskBeforeTap(next, [id], events);
        next = patchObject(next, id, { tapped });
        events.push({ kind: 'tapped', object: id, by: res.controller });
        changed += 1;
        tappedIds.push(id);
      }
      // D-139: "the number tapped this way" and "if you do" read what a `tap` effect did.
      return tapped
        ? {
            ...done(next, events),
            thisWay: { tapped: changed, ...(changed === 0 ? {} : { tappedObjects: tappedIds }) },
            performed: changed,
          }
        : // CR 608.2c (issue 128, Innocuous Researcher): "you may untap all lands you control. If you do, ...": the untap was done when it applied to a permanent (one already untapped counts).
          { ...done(next, events), performed: applied };
    }

    case 'assignControlToOpponents': {
      // CR 613.1b, 611.2a (issue 81, Dack Fayden): the controller chooses a different opponent for each permanent moved, then each opponent gains control of theirs.
      const objects = resolveObjects(state, effect.objects, ctx, targets);
      const free = opponentsOf(state, res.controller);
      return done(state, [], [{ kind: 'assignControl', objects, free, pairs: [], chosen: null }]);
    }

    case 'reselectAttack': {
      // CR 508.7 (D-139): the controller of the effect reselects what each named attacking creature attacks.
      return done(
        state,
        [],
        resolveObjects(state, effect.objects, ctx, targets).map((object) => ({
          kind: 'reselectAttack' as const,
          object,
          chosen: null,
          ...(effect.playersOnly === true ? { playersOnly: true as const } : {}),
        })),
      );
    }

    case 'addMana': {
      // Spells that add mana: choice of color is not offered here; supported only for fixed mana.
      const production = effect.mana;
      if (production.kind !== 'fixed') return done(state);
      // D-229: "Target player adds one mana of any color": the pool of the player the selector names.
      const adder =
        effect.player === undefined
          ? res.controller
          : resolvePlayers(state, effect.player, ctx, targets)[0];
      if (adder === undefined) return done(state);
      const seat = getSeat(state, adder);
      // D-151: "Add {R} for each tapped land your opponents control": the mana is added once for each of the amount.
      const times =
        production.times === undefined ? 1 : amountOf(state, production.times, ctx, targets);
      // D-183: the mana carries the card types of its source, as it is now or as it last was (CR 113.7a).
      const live = res.source === null ? undefined : state.objects[res.source];
      const sourceTypes =
        res.source === null
          ? []
          : live !== undefined
            ? derive(state, live).types
            : (state.lki[res.source]?.characteristics.types ?? []);
      // Narset of the Ancient Way (CR 106.6): "Spend this mana only to cast a noncreature spell".
      const restriction =
        production.spendOnly === undefined
          ? null
          : spendRestrictionOf({ spendOnly: production.spendOnly } as ManaAbility);
      const added = Array.from({ length: Math.max(0, times) }, () =>
        production.mana.map((color) => ({
          color,
          snow: false,
          source: res.source,
          restriction,
          ...(sourceTypes.length === 0 ? {} : { sourceTypes }),
          // D-650 (CR 500.5): "you don't lose this mana as steps and phases end" until end of turn.
          ...(production.staysUntilEndOfTurn === true ? { stays: true as const } : {}),
          // CR 702.189a, 500.5a (Firebending): kept until the combat phase ends.
          ...(production.staysUntilEndOfCombat === true
            ? { staysThroughCombat: true as const }
            : {}),
        })),
      ).flat();
      if (added.length === 0) return done(state);
      next = setSeat(next, { ...seat, manaPool: [...seat.manaPool, ...added] });
      // Carpet of Flowers: an ability with "if you haven't added mana with this ability this turn" has now added mana.
      const own = state.objects[res.object]?.stack?.ability;
      if (
        res.source !== null &&
        own?.kind === 'triggered' &&
        own.interveningIf?.kind === 'notAddedManaWithThisAbility'
      ) {
        next = {
          ...next,
          turnLog: {
            ...next.turnLog,
            manaFromAbility: [...(next.turnLog.manaFromAbility ?? []), res.source],
          },
        };
      }
      return {
        ...done(next, [{ kind: 'manaAdded', seat: adder, count: added.length }]),
        performed: 1,
      };
    }

    case 'addCounters': {
      const count = effect.perObject === true ? 0 : amountOf(state, effect.count, ctx, targets);
      if (count <= 0 && effect.perController !== true && effect.perObject !== true) {
        return done(state);
      }
      const blockers = counterBlockers(state);
      const bonuses = counterBonuses(state);
      // CR 122.6: the controller of the effect puts them, unless the words say another player does (`by`).
      const putter =
        effect.counterOfTrigger === true
          ? ctx.triggerPlayer
          : effect.by === undefined
            ? undefined
            : resolvePlayers(state, effect.by, ctx, targets)[0];
      for (const id of resolveObjects(state, effect.objects, ctx, targets)) {
        // Oversimplify (CR 608.2c, 608.2h): the count is read for the player who controls each object, "the total power of creatures they controlled that were exiled this way".
        const obj = state.objects[id];
        const own =
          effect.perController === true && obj !== undefined
            ? amountOf(
                state,
                effect.count,
                {
                  ...ctx,
                  thisWay: {
                    ...ctx.thisWay,
                    exiledPowerOwn: ctx.thisWay?.exiledPowerBy?.[controllerOf(state, obj)] ?? 0,
                  },
                },
                targets,
              )
            : effect.perObject === true
              ? // Canopy Gargantuan (CR 608.2c): the count is worked out for each object, with that object as "that creature".
                amountOf(state, effect.count, { ...ctx, eachObject: id }, targets)
              : count;
        if (own <= 0) continue;
        if (effect.ifSuspend === true && (obj === undefined || !hasSuspendAbility(state, obj)))
          continue;
        const put = putCountersOn(
          state,
          next,
          id,
          effect.counter,
          own,
          // Oversimplify: "each player ... puts counters on it", the player who controls it.
          effect.perController === true && obj !== undefined
            ? controllerOf(state, obj)
            : (putter ?? ctx.controller),
          blockers,
          bonuses,
        );
        next = put.state;
        // CR 603.2c: "a +1/+1 counter and a flying counter on it" is one putting (`together`: with the instruction before).
        events.push(
          ...(effect.together === true
            ? put.events.map((e) =>
                e.kind === 'counterAdded' ? { ...e, together: true as const } : e,
              )
            : put.events),
        );
        // CR 702.100b (Evolve): the creature evolves when a +1/+1 counter was really put on it as its evolve ability resolved.
        if (
          effect.evolves === true &&
          put.events.some((e) => e.kind === 'counterAdded' && e.object === id)
        ) {
          events.push({ kind: 'evolved', seat: ctx.controller, object: id });
        }
      }
      // Federation Fleet group D (CR 122.6, 608.2c): "If you put two or more +1/+1 counters on creatures this way" counts the counters really put (a replacement or a prevention
      // may change or stop them), one `counterAdded` event for each placement.
      const putCount = events.reduce(
        (n, e) => (e.kind === 'counterAdded' && e.counter === effect.counter ? n + e.count : n),
        0,
      );
      // CR 603.12 (Auron, Venerated Guardian): "put a +1/+1 counter on it. When you do, ...": a counter really put is something done (`performed`).
      // Spectacular Showdown (CR 608.2c): "each creature that had a double strike counter put on it this way" is the objects that really got a counter, each once.
      const putOn = [
        ...new Set(
          events.flatMap((e) =>
            e.kind === 'counterAdded' && e.counter === effect.counter ? [e.object] : [],
          ),
        ),
      ];
      return {
        ...done(next, events),
        ...(putCount > 0
          ? {
              thisWay: { countersPut: putCount, countersPutOn: { [effect.counter]: putOn } },
              performed: 1,
            }
          : {}),
      };
    }

    case 'distributeCounters': {
      // CR 601.2d, 608.2b, 122.6: the counters a spell divided as it was cast go on each target of the slot that is still legal, in the share the caster gave it. Each share is
      // its own placement, so a replacement of counters put on a permanent applies to each (CR 616.1).
      const blockers = counterBlockers(state);
      const bonuses = counterBonuses(state);
      for (const t of targets) {
        if (t.specId !== effect.to.id || t.share === undefined || t.kind !== 'object') continue;
        const put = putCountersOn(
          state,
          next,
          t.id,
          effect.counter,
          t.share,
          ctx.controller,
          blockers,
          bonuses,
        );
        next = put.state;
        events.push(...put.events);
      }
      return done(next, events);
    }

    case 'endure':
      // CR 701.63 (rules/endure.ts).
      return runEndure(state, res, effect, ctx, targets);

    case 'doubleCounters': {
      // CR 701.10 (Double): "double the number of +1/+1 counters on it" puts that many more counters on each object, read as the effect
      // resolves, each its own, through the same placement as `addCounters` (counters put by the controller, CR 122.6).
      const blockers = counterBlockers(state);
      const bonuses = counterBonuses(state);
      for (const id of resolveObjects(state, effect.objects, ctx, targets)) {
        // "each kind of counter on it": the kinds it has as the effect begins for it, each doubled by its own count (CR 701.10 Double).
        const kinds =
          effect.counter === undefined
            ? Object.entries(next.objects[id]?.counters ?? {})
            : [[effect.counter, next.objects[id]?.counters[effect.counter] ?? 0] as const];
        for (const [counter, count] of kinds) {
          if (count <= 0) continue;
          const put = putCountersOn(
            state,
            next,
            id,
            counter,
            count,
            ctx.controller,
            blockers,
            bonuses,
          );
          next = put.state;
          events.push(...put.events);
        }
      }
      return done(next, asOneEvent(events));
    }

    case 'createCopies': {
      // D-213 (CR 707.2, 707.9b): a token for each permanent the group names, with the copiable values of that permanent and the abilities the exceptions add.
      // They are created together, so the replacement effects of their creation are settled once for all of them (D-221, CR 616.1).
      const wanted: TokenBatch[] = [];
      // Zndrsplt's Judgment (CR 111.2): with `eachUnderOriginalController` the controller of each token is the controller of the permanent it copies.
      const ownerOfWanted: SeatId[] = [];
      // The permanent each entry of `wanted` copies (Mirror Match: the token blocks it).
      const originals: ObjectId[] = [];
      for (const id of resolveObjects(state, effect.objects, ctx, targets)) {
        const original = state.objects[id] ?? state.lki[id]?.object;
        if (original === undefined) continue;
        ownerOfWanted.push(controllerOf(state, original));
        originals.push(id);
        // CR 707.9b, 110.5c: the exceptions are part of the copiable values of both halves of a flip card (`alsoOnFlip`).
        const values = alsoOnFlip(valuesToCopy(state, original), (half) => ({
          characteristics: {
            ...half.characteristics,
            // CR 707.9b, 205.4a: "except it isn't legendary": the copiable values of the token lack the supertypes the exception names.
            ...(effect.removeSupertypes === undefined
              ? {}
              : {
                  supertypes: half.characteristics.supertypes.filter(
                    (t) => !(effect.removeSupertypes ?? []).includes(t),
                  ),
                }),
          },
          abilities: [...half.abilities, ...(effect.abilities ?? [])],
          ...layoutParts(half),
        }));
        const prepareOf = prepareCardOf(state, original); // CR 722.2b (D-225)
        wanted.push({
          definition: {
            ...values.characteristics,
            abilities: values.abilities,
            ...(prepareOf === null ? {} : { prepareOf }),
            ...layoutParts(values),
            copy: true as const,
          },
          count: 1,
          original: true,
        });
      }
      // CR 508.4, 506.3 (Shredder, Shadow Master): "for each other opponent, create a token that's a copy of ~ tapped and attacking that player": one token for each opponent other than the
      // player the source attacks, in turn order, each entering the combat attacking its opponent (never declared as an attacker, so no attack trigger sees it).
      if (effect.attackingOtherOpponents === true) {
        const defending = defendingPlayerOf(state, res.source);
        if (state.combat === null || defending === null) return done(state);
        let next = state;
        const events: GameEvent[] = [];
        const front: Instruction[] = [];
        let created: ObjectId[] = [];
        for (const opponent of resolvePlayers(state, { kind: 'eachOpponent' }, ctx, targets)) {
          if (opponent === defending) continue;
          const made = makeSettled(next, res, res.controller, wanted, true, flow);
          if (made.kind === 'asked') return asking(state, made);
          next = enterCombatAttacking(made.state, made.created, opponent);
          events.push(...made.events);
          front.push(...made.front);
          created = [...created, ...made.created];
        }
        return { ...done(next, events, front), lastMoved: created, performed: created.length };
      }
      // CR 506.3e, 509.1h (Mirror Match): "create a token that's a copy of that creature and that's blocking that creature": the tokens of each original are made on their own, and
      // all of them (a replacement effect may add more) enter blocking that original.
      if (effect.blockingOriginals === true) {
        let next = state;
        const events: GameEvent[] = [];
        const front: Instruction[] = [];
        let created: ObjectId[] = [];
        for (const [i, batch] of wanted.entries()) {
          const original = originals[i];
          if (original === undefined) continue;
          const made = makeSettled(
            next,
            res,
            res.controller,
            [batch],
            effect.tapped === true,
            flow,
          );
          if (made.kind === 'asked') return asking(state, made);
          const entered = enterCombatBlocking(
            made.state,
            made.created.map((blocker) => ({ blocker, attacker: original })),
          );
          next = entered.state;
          events.push(...made.events, ...entered.events);
          front.push(...made.front);
          created = [...created, ...made.created];
        }
        return { ...done(next, events, front), lastMoved: created };
      }
      if (effect.eachUnderOriginalController === true) {
        // CR 101.4: each player creates their tokens in turn order starting with the active player; a group is settled together (CR 616.1).
        let next = state;
        const events: GameEvent[] = [];
        const front: Instruction[] = [];
        let created: ObjectId[] = [];
        for (const seat of seatsInOrder(state, state.turn.activeSeat)) {
          const group = wanted.filter((_, i) => ownerOfWanted[i] === seat);
          if (group.length === 0) continue;
          const made = makeSettled(next, res, seat, group, effect.tapped === true, flow);
          if (made.kind === 'asked') return asking(state, made);
          next = made.state;
          events.push(...made.events);
          front.push(...made.front);
          created = [...created, ...made.created];
        }
        return { ...done(next, events, front), lastMoved: created };
      }
      // D-639 (CR 110.5b): "create a tapped and attacking token that's a copy of that token": the tokens enter tapped.
      const made = makeSettled(state, res, res.controller, wanted, effect.tapped === true, flow);
      if (made.kind === 'asked') return asking(state, made);
      return { ...done(made.state, made.events, made.front), lastMoved: made.created };
    }

    case 'createToken': {
      // CR 111.2: the player who creates the tokens owns them and controls them: the controller of
      // the effect, or the player the effect names ("Its controller creates ...", from last-known
      // information if the target left, CR 608.2h).
      const count = amountOf(state, effect.count, ctx, targets);
      const described = tokenDefinitionOf(state, effect.token, ctx, targets);
      if (described === null) return done(state);
      // D-231 (CR 111.4): "an X/X token, where X is ...": the amount is read as the token is created.
      const definition =
        effect.token.kind === 'custom' && effect.token.ptAmount !== undefined
          ? {
              ...described,
              power: amountOf(state, effect.token.ptAmount, ctx, targets),
              toughness:
                effect.token.ptAmountIsPower === true
                  ? described.toughness
                  : amountOf(state, effect.token.ptAmount, ctx, targets),
            }
          : described;
      const creators =
        effect.controller === undefined
          ? [res.controller]
          : resolvePlayers(state, effect.controller, ctx, targets);
      // CR 614.12a (D-100): a token that asks "As this enters, choose ..." is created one at a time,
      // the resolution stopping for each answer.
      const front: Instruction[] = [];
      let created: ObjectId[] = [];
      // CR 111.2, 508.1d, 101.4 (D-652): "For each opponent, create two 3/3 tokens that attack that opponent this turn if able": the controller makes them for each opponent, in
      // turn order, the replacement effects of each creation settled for that opponent's tokens, each of which is required to attack the player it was made for.
      if (effect.forEachOpponent !== undefined) {
        for (const opponent of resolvePlayers(state, { kind: 'eachOpponent' }, ctx, targets)) {
          const made = makeSettled(
            next,
            res,
            res.controller,
            [{ definition, count, original: true }],
            effect.tapped === true,
            flow,
          );
          if (made.kind === 'asked') return asking(state, made);
          // CR 508.4 (issue 101): "for each opponent, create a token that's tapped and attacking that player": the opponent's tokens join the combat attacking that opponent.
          next =
            'attacking' in effect.forEachOpponent
              ? enterCombatAttacking(made.state, made.created, opponent)
              : requireAttackingPlayer(made.state, made.created, opponent);
          events.push(...made.events);
          front.push(...made.front);
          created = [...created, ...made.created];
        }
        return { ...done(next, events, front), lastMoved: created, performed: created.length };
      }
      // CR 303.4f, 303.4g (issue 89): "create an Aura token attached to target creature": the Aura enters attached to the object the effect names, which is not a choice of its
      // controller; when it could not legally be attached to that object (its enchant ability, protection; CR 303.4i) or the object is gone, the token is not created.
      // CR 608.2c, 608.2b (Smoke Spirits' Aid): with `attachToEachTarget`, "for each of up to X target creatures, create an Aura token attached to that creature": the targets of the slot still legal
      // are the hosts, in the order they were chosen, and each gets its own token(s); one that cannot be enchanted (protection, hexproof does not matter: the Aura is not targeted) gets none.
      let attachHosts: (ObjectId | undefined)[] = [undefined];
      if (effect.attachTo !== undefined) {
        const named = resolveObjects(state, effect.attachTo, ctx, targets);
        attachHosts = (effect.attachToEachTarget === true ? named : named.slice(0, 1)).filter(
          (host) =>
            auraTokenCanEnterAttached(state, creators[0] ?? res.controller, described, host),
        );
        if (attachHosts.length === 0) return done(state);
      }
      // CR 303.4f, 303.4g, 111.2 (Three Dog, Galaxy News DJ): "for each other attacking creature you control, create a token that's a copy of that Aura attached to that creature": one token for
      // each permanent the selector names, in that order, entering attached to it; a permanent the token could not legally be attached to gets none (CR 303.4i).
      if (effect.attachToEach !== undefined) {
        const hosts = resolveObjects(state, effect.attachToEach, ctx, targets);
        for (const host of hosts) {
          for (const seat of creators) {
            if (!auraTokenCanEnterAttached(next, seat, described, host)) continue;
            const made = makeSettled(
              next,
              res,
              seat,
              [{ definition, count, original: true }],
              effect.tapped === true,
              flow,
              false,
              host,
            );
            if (made.kind === 'asked') return asking(state, made);
            next = made.state;
            events.push(...made.events);
            front.push(...made.front);
            created = [...created, ...made.created];
          }
        }
        return {
          ...done(next, events, front),
          lastMoved: created,
          createdTokens: [...(res.createdTokens ?? []), ...created],
          performed: created.length,
        };
      }
      // CR 608.2c (The Curse of Fenric): "for each creature destroyed this way, its controller creates a token": each creator's own number.
      const ownCount =
        typeof effect.count === 'object' &&
        effect.count.kind === 'thisWay' &&
        effect.count.what === 'destroyedCreaturesOfAffected';
      for (const attachHost of attachHosts) {
        for (const seat of creators) {
          const made0 = ownCount ? (ctx.thisWay?.destroyedCreaturesBy?.[seat] ?? 0) : count;
          if (ownCount && made0 === 0) continue;
          // D-221 (CR 616.1): the replacement effects of the creation are settled with the creator's answers; then the tokens are made, those that ask (D-185:
          // a choice, riot, devour, a land copy's question) one instruction each.
          const made = makeSettled(
            next,
            res,
            seat,
            [{ definition, count: made0, original: true }],
            effect.tapped === true,
            flow,
            effect.token.kind === 'copyOf' && effect.token.embalmed === true,
            attachHost,
          );
          if (made.kind === 'asked') return asking(state, made);
          next = made.state;
          events.push(...made.events);
          front.push(...made.front);
          created = [...created, ...made.created];
        }
      }
      // CR 701.16a (issue 128): each time the keyword action "investigate" was done is an event, however the Clue made was replaced.
      if (effect.investigate === true) {
        for (const seat of creators) {
          for (let i = 0; i < count; i += 1) {
            const nth = (next.turnLog.investigated ?? []).filter((who) => who === seat).length + 1;
            next = {
              ...next,
              turnLog: {
                ...next.turnLog,
                investigated: [...(next.turnLog.investigated ?? []), seat],
              },
            };
            events.push({ kind: 'investigated', seat, nth });
          }
        }
      }
      // Arcane Artisan (CR 607.2a, 400.7): each token remembers the object whose ability made it (its id as it was, so also after it has left the battlefield).
      if (effect.linked === true && res.source !== null) {
        for (const id of created) next = patchObject(next, id, { createdWith: res.source });
      }
      // D-230 (CR 607.2a): a token that copies a creature and links the cards exiled by the effect before it remembers them.
      if (effect.token.kind === 'copyOf' && effect.token.linkExiled === true) {
        const exiled = (ctx.moved ?? []).filter((id) => next.objects[id]?.zone === 'exile');
        for (const id of created) next = patchObject(next, id, { linkedExile: exiled });
      }
      // Ugin, the Ineffable (CR 603.7, 603.7c, 603.7e, 603.6c): "When that token leaves the battlefield, put the exiled card into your hand": one delayed ability of the controller for each
      // token made, about that token only (`watched`), with no end but the event, once. The cards the effect before this one exiled are bound now (CR 603.7c: one that left exile is a new
      // object and is not found); with none exiled there is nothing to return, and no ability.
      if (effect.exiledToHandWhenLeaves === true) {
        const exiled = (ctx.moved ?? []).filter((id) => next.objects[id]?.zone === 'exile');
        const tokens = created.filter((id) => next.objects[id]?.zone === 'battlefield');
        if (exiled.length > 0 && tokens.length > 0) {
          next = {
            ...next,
            delayedTriggers: [
              ...next.delayedTriggers,
              ...tokens.map((watched) => ({
                source: res.source,
                controller: res.controller,
                watched,
                ability: {
                  kind: 'triggered' as const,
                  trigger: { kind: 'leavesBattlefield' as const, what: {} },
                  effect: {
                    kind: 'moveToZone' as const,
                    objects: { kind: 'boundObjects' as const, ids: exiled, zone: 'exile' as const },
                    to: 'hand' as const,
                  },
                },
              })),
            ],
          };
        }
      }
      // CR 508.4 (D-648): "tapped and attacking that opponent": the creature tokens just created start attacking the player the selector names, while a combat is on. They were
      // never declared as attackers.
      if (effect.attacking !== undefined && next.combat !== null && created.length > 0) {
        const [defender] = resolvePlayers(next, effect.attacking.at, ctx, targets);
        if (defender !== undefined) {
          const before = next.combat.attackers.length;
          next = enterCombatAttacking(next, created, defender);
          // CR 508.4: "tapped and attacking" without a player named: the controller chooses what each token attacks (rules/reselect-attack.ts); with one target nothing is asked.
          if (effect.attacking.controllerChooses === true) {
            const entered = (next.combat?.attackers.slice(before) ?? []).map((a) => a.object);
            // The questions run first, on `next`, when no token that asks as it enters comes before them: the targets are then computed once for the batch and a token
            // with one target is asked nothing (`reselectAttackInstructions`). Otherwise each runs as it comes.
            front.push(
              ...(front.length === 0
                ? reselectAttackInstructions(next, entered)
                : entered.map((object) => ({
                    kind: 'reselectAttack' as const,
                    object,
                    chosen: null,
                  }))),
            );
          }
        }
      }
      // D-139: "create a token, then attach this to it": the tokens just created are what `moved` ("it") names (CR 400.7j
      // reads it for a new object; here the object is new from the start).
      // Issue 89 (CR 603.12): the tokens made are something done, for "create a token. When you do, ...".
      return {
        ...done(next, events, front),
        lastMoved: created,
        createdTokens: [...(res.createdTokens ?? []), ...created],
        performed: created.length,
      };
    }

    case 'shuffle': {
      let shuffled = 0;
      // CR 701.24: a player named twice (the owner of two targets) shuffles once.
      for (const seat of new Set(resolvePlayers(state, effect.player, ctx, targets))) {
        const r = shuffleLibrary(next, seat);
        next = r.state;
        events.push(...r.events);
        shuffled += 1;
      }
      // D-216: a shuffle is something the controller did, for the `may` that offered it.
      return { ...done(next, events), performed: shuffled };
    }

    case 'exchangeHandAndLibrary': {
      // CR 701.12d, 701.12f (Exchange): every card of the library goes to the hand and every card of the hand to the library, both sets read before either moves, so no card
      // goes back; an empty zone still exchanges. The cards put into the hand are not drawn (CR 121.1). A commander leaving the hand may go to the command zone (CR 903.9a,
      // asked by the move).
      const seat = getSeat(state, res.controller);
      const toHand = seat.library.map((object) => ({
        kind: 'move' as const,
        object,
        to: 'hand' as const,
        position: 'top' as const,
        tapped: false,
        commanderChoice: null,
      }));
      const toLibrary = seat.hand.map((object) => ({
        kind: 'move' as const,
        object,
        to: 'library' as const,
        position: 'bottom' as const,
        tapped: false,
        commanderChoice: null,
      }));
      return moving(state, [...toHand, ...toLibrary]);
    }

    case 'exilePileShuffleBack':
      return runExilePileShuffleBack(state, res, effect, ctx, targets);

    case 'exilePileManifest':
      return runExilePileManifest(state, res, effect, ctx, targets);

    case 'shuffleSelfAndBlocked':
      return shuffleSelfAndBlocked(state, res);
    case 'creaturesDontUntap': {
      // CR 502.3, 611.2c (Pollen Lullaby): a rule about the untap step of the clashed opponent.
      const seat = res.clashOpponent;
      if (seat === undefined || getSeat(state, seat).hasLost) return done(state);
      return done(patchSeat(state, seat, { creaturesHeld: true }));
    }
    case 'clash': {
      // CR 701.30b: the controller clashes with an opponent, in stages (rules/clash.ts); who won is what `clashWon` reads.
      if (effect.against === undefined) return done(state, [], [newClash()]);
      // "Clash with defending player" (CR 508.5, 701.30b): the opponent is named, not chosen; with no defending player (it left combat or the game) there is no clash.
      const [against] = resolvePlayers(state, effect.against, ctx, targets);
      if (against === undefined || against === res.controller || getSeat(state, against).hasLost) {
        return { ...done(state), clashWon: false };
      }
      return done(state, [], [newClash(against)]);
    }

    case 'coinFlip': {
      // CR 705.2: the controller flips a coin with the call the option made (the `chooseOne` the player answered); they win the flip when it matches the result.
      // "That player flips a coin" (Planar Chaos): the player the selector names flips, and wins or loses.
      const flipper =
        effect.player === undefined
          ? res.controller
          : (resolvePlayers(next, effect.player, ctx, targets)[0] ?? res.controller);
      const flipped = flipCoinReplaced(next, flipper, effect.call ?? null);
      // CR 705.2 (Yusri, Ral Zarek): the tally of the flips of this resolution.
      const before = res.coinTally ?? { made: 0, won: 0, lost: 0, heads: 0 };
      const coinTally = {
        made: before.made + 1,
        won: before.won + (flipped.won ? 1 : 0),
        lost: before.lost + (effect.call !== undefined && !flipped.won ? 1 : 0),
        heads: before.heads + (flipped.heads ? 1 : 0),
      };
      return {
        ...done(flipped.state, flipped.events),
        // A flip with no call is neither won nor lost: the test "if you win the flip" does not hold for it.
        coinFlipWon: effect.call === undefined ? false : flipped.won,
        coinTally,
      };
    }

    case 'rollDie': {
      // CR 706.1, 706.2 (D-271): the controller rolls one die; the result stays for the rest of this resolution, which `dieResult` reads.
      // CR 706.1, 706.3 (Reckless Endeavor): two dice and the controller chooses one result: the choice is the next instruction (a `chooseOne` of the higher or the lower).
      if (effect.count === 2) {
        const rolled = rollDice(next, res.controller, effect.sides, 2);
        const results: readonly [number, number] = [rolled.results[0] ?? 0, rolled.results[1] ?? 0];
        const high = Math.max(...results);
        const low = Math.min(...results);
        return done(rolled.state, rolled.events, [
          {
            kind: 'chooseOne',
            options: [
              {
                label: `Choose the higher result (${high}; the other result is ${low})`,
                effect: { kind: 'pickDieResult', pick: 'higher', results },
              },
              {
                label: `Choose the lower result (${low}; the other result is ${high})`,
                effect: { kind: 'pickDieResult', pick: 'lower', results },
              },
            ],
            chosen: null,
          },
        ]);
      }
      // CR 706.1, 706.6 (Berserker's Frenzy): two dice are rolled and the lower roll is ignored, as if it never happened: the one roll kept is the result.
      if (effect.ignoreLowest === true) {
        const rolled = rollDice(next, res.controller, effect.sides, 2, 0, 1);
        return { ...done(rolled.state, rolled.events), dieResult: rolled.results[0] ?? 0 };
      }
      // CR 706.1, 706.2 (Luck Bobblehead): "Roll X six-sided dice": the amount is read as the roll starts; each die shows a result, kept for the counts that follow.
      if (effect.dice !== undefined) {
        const n = Math.max(0, amountOf(next, effect.dice, ctx, targets));
        const rolled = rollDice(next, res.controller, effect.sides, n);
        return { ...done(rolled.state, rolled.events), diceResults: rolled.results };
      }
      // CR 706.2 (Danse Macabre): the modifier is read as the die is rolled; the result is the natural one plus it.
      const modifier = effect.plus === undefined ? 0 : amountOf(next, effect.plus, ctx, targets);
      const rolled = rollDie(next, res.controller, effect.sides, modifier);
      return { ...done(rolled.state, rolled.events), dieResult: rolled.result };
    }

    case 'pickDieResult': {
      // CR 706.3: the result chosen is the higher or the lower of the two dice; the other one is "the other result".
      const [a, b] = effect.results;
      const chosen = effect.pick === 'higher' ? Math.max(a, b) : Math.min(a, b);
      return { ...done(next), dieResult: chosen, otherDieResult: a + b - chosen };
    }

    case 'controlAttacks':
      // CR 508.1 (Master Warcraft): this turn the controller of the effect declares the attackers of the active player (`turnLog.attacksChosenBy`, read as each declare attackers
      // step asks, `rules/combat-flow.ts`). The latest effect decides.
      return done({
        ...next,
        turnLog: { ...next.turnLog, attacksChosenBy: res.controller },
      });

    case 'controlBlocks':
      // CR 509.1 (Berserker's Frenzy): this turn the controller of the effect declares the blockers (`turnLog.blocksChosenBy`, read as the declare blockers step asks).
      // Odric (`duration` `combat`): the choice is kept in the combat in progress and ends with it.
      return done(runControlBlocks(next, res.controller, effect));

    case 'eachPlayerRollsBarHighest':
      // CR 706.1, 706.2, 508.1a (`rules/roll-off.ts`): everyone rolls; the creature can't attack the opponents with the highest result this combat.
      return runEachPlayerRollsBarHighest(next, effect, ctx.source, res.controller);

    case 'repeatWhile': {
      // CR 608.2c (Grist, the Hunger Tide): the effects, then the test as an instruction of its own (read after them, so `moved` is what the last of them moved); when it holds
      // `then` is done and this effect comes up again. The test is a `conditional`, so it ends the repeat when nothing was milled (the library ran out) or no card matches.
      // CR 705.2 (Yusri, Squee's Revenge): at most `limit` passes; the amount is read once, then carried down as a plain number.
      let again: Effect | null;
      if (effect.limit === undefined) {
        const next: Effect = { kind: 'sequence', effects: [...(effect.beforeAgain ?? []), effect] };
        again = {
          kind: 'conditional',
          condition: effect.condition ?? { kind: 'coinFlipWon' },
          // CR 705.2, 608.2d (Fiery Gambit): "or choose to stop flipping": after a won flip the controller is asked whether to flip again.
          effect:
            effect.mayStop === true
              ? { kind: 'playersMay', players: { kind: 'you' }, effect: next }
              : next,
        };
      } else {
        const passes = Math.floor(amountOf(state, effect.limit, ctx, targets));
        if (passes <= 0) return done(state);
        const rest: Effect = {
          kind: 'sequence',
          effects: [...(effect.beforeAgain ?? []), { ...effect, limit: passes - 1 }],
        };
        again =
          passes <= 1
            ? null
            : effect.condition === undefined
              ? rest
              : { kind: 'conditional', condition: effect.condition, effect: rest };
      }
      return done(
        state,
        [],
        [...effect.effects, ...(again === null ? [] : [again])].map((e) => ({
          kind: 'effect' as const,
          effect: e,
        })),
      );
    }

    case 'playersMay': {
      // D-210 (CR 608.2d, 101.4): each player named, in order, is asked whether to do it.
      const asked: Extract<Instruction, { kind: 'playerMay' }>[] = resolvePlayers(
        state,
        effect.players,
        ctx,
        targets,
      ).map((seat) => ({
        kind: 'playerMay' as const,
        seat,
        effect: effect.effect,
        ...(effect.runsAs === 'chooser' ? { as: seat } : {}),
        ...(effect.otherwise === undefined ? {} : { otherwise: effect.otherwise }),
        answer: null,
      }));
      // CR 101.4, 608.2d: with several players, all answer (in APNAP order) before anything happens.
      const [first, ...rest] = asked;
      if (first === undefined || rest.length === 0) return done(state, [], asked);
      return done(
        state,
        [],
        [
          {
            ...first,
            together: {
              later: rest.map((r) => ({
                seat: r.seat,
                ...(r.as === undefined ? {} : { as: r.as }),
              })),
              held: [],
            },
          },
        ],
      );
    }

    case 'noMaxHandSizeForGame': {
      // CR 402.2, 514.1: no maximum hand size for the rest of the game; the cleanup step reads it (`maximumHandSizeOf`). CR 613.7, 613.11: the effect's timestamp orders
      // it with a permanent's "Your maximum hand size is ..." (a later effect of the kind replaces an earlier one).
      const [at, stamped] = allocateTimestamp(state);
      return done(
        patchSeat(stamped, res.controller, { noMaximumHandSize: true, noMaximumHandSizeAt: at }),
      );
    }

    case 'noMaxHandSizeUntilYourNextTurn':
      // CR 402.2, 611.2a, 500.1: no maximum hand size until the controller's next turn begins (`rules/player-lock.ts`).
      return runNoMaxHandSizeUntilNextTurn(state, res.controller);

    case 'gainEnergy': {
      // CR 107.14, 122.1 (D-209): "You get {E}{E}": the player puts that many energy counters on themselves, as replacement effects change the number (`rules/energy.ts`).
      const amount = amountOf(state, effect.amount, ctx, targets);
      if (amount <= 0) return done(state);
      for (const seat of resolvePlayers(state, effect.player, ctx, targets)) {
        const got = gainEnergy(next, seat, amount, flow, res.source, res.controller);
        if (got.kind === 'asked') return { state, events: [], front: [], needs: got.decision };
        next = got.state;
        events.push(...got.events);
      }
      // Synth Eradicator (CR 107.14, 608.2c): "you may get {E}{E}. If you don't, ...": the energy was gotten, which "if you do" reads (`performed`).
      return events.length > 0 ? { ...done(next, events), performed: 1 } : done(next, events);
    }

    case 'givePoison': {
      // CR 122.1, 704.5c (Vraska, Betrayal's Sting): each player named puts that many poison counters on themselves.
      const amount = amountOf(state, effect.amount, ctx, targets);
      if (amount <= 0) return done(state);
      for (const seat of resolvePlayers(state, effect.player, ctx, targets)) {
        const gave = givePoisonCounters(next, seat, amount, res.controller);
        next = gave.state;
        events.push(...gave.events);
      }
      return done(next, events);
    }

    case 'gainExperience': {
      // CR 122.1 (Meren of Clan Nel Toth): "You get an experience counter": the player puts that many experience counters on themselves.
      const amount = amountOf(state, effect.amount, ctx, targets);
      if (amount <= 0) return done(state);
      for (const seat of resolvePlayers(state, effect.player, ctx, targets)) {
        const gave = giveExperienceCounters(next, seat, amount, res.controller);
        next = gave.state;
        events.push(...gave.events);
      }
      return done(next, events);
    }

    case 'gainRad': {
      // CR 122.1i, 728.1: "You get three rad counters": the player puts that many rad counters on themselves.
      const amount = amountOf(state, effect.amount, ctx, targets);
      if (amount <= 0) return done(state);
      for (const seat of resolvePlayers(state, effect.player, ctx, targets)) {
        const got = gainRadCounters(next, seat, amount, res.controller);
        next = got.state;
        events.push(...got.events);
      }
      return done(next, events);
    }

    case 'removeAllRadCounters': {
      // CR 122.1i, 728.1 (Survivor's Med Kit): "Target player loses all rad counters": every rad counter of each player named comes off.
      let total = 0;
      for (const seat of resolvePlayers(state, effect.player, ctx, targets)) {
        const lost = loseRadCounters(next, seat, radOf(next, seat));
        next = lost.state;
        events.push(...lost.events);
        total += lost.removed;
      }
      return {
        ...done(next, events),
        ...(total > 0 ? { thisWay: { countersRemoved: total } } : {}),
      };
    }

    case 'resolveRadiation': {
      // CR 728.1: the inherent triggered ability of rad counters.
      for (const seat of resolvePlayers(state, effect.player, ctx, targets)) {
        const r = radiate(next, seat);
        next = r.state;
        events.push(...r.events);
      }
      return done(next, events);
    }

    case 'doublePlayerCounters': {
      // CR 701.10, 122.1 (issue 105, Aetheric Amplifier): each player named puts as many counters of each kind as they have of it: poison, energy and experience. The
      // energy is gotten, so the replacement effects of `rules/energy.ts` apply to it.
      for (const seat of resolvePlayers(state, effect.player, ctx, targets)) {
        const have = getSeat(next, seat);
        const poison = have.poison;
        const experience = have.experience ?? 0;
        const rad = have.rad ?? 0;
        const got = gainEnergy(next, seat, have.energy ?? 0, flow, res.source, res.controller);
        if (got.kind === 'asked') return { state, events: [], front: [], needs: got.decision };
        // CR 614.1a (Winding Constrictor): each kind of counter the player gets is more by the extra counters of their effects, so the poison, experience and rad go through the same helpers.
        const poisoned = givePoisonCounters(got.state, seat, poison, res.controller);
        const experienced = giveExperienceCounters(
          poisoned.state,
          seat,
          experience,
          res.controller,
        );
        const radded = gainRadCounters(experienced.state, seat, rad, res.controller);
        next = radded.state;
        // CR 603.2c: the counters of every kind a player has are doubled at once.
        events.push(
          ...asOneEvent([
            ...poisoned.events,
            ...got.events,
            ...experienced.events,
            ...radded.events,
          ]),
        );
      }
      return done(next, events);
    }

    case 'increaseSpeed': {
      // CR 702.179c: no speed becomes that value; otherwise it goes up by the amount (rules/speed.ts).
      const amount = amountOf(state, effect.amount, ctx, targets);
      if (amount <= 0) return done(state);
      for (const seat of resolvePlayers(state, effect.player, ctx, targets)) {
        const raised = increaseSpeed(next, seat, amount);
        next = raised.state;
        events.push(...raised.events);
      }
      return done(next, events);
    }

    case 'connive': {
      // CR 701.50a, 701.50b, 701.50c (D-209, D-223): each permanent named connives, the players in APNAP order choosing among theirs (rules/connive.ts).
      // CR 701.50d, 701.50e: connive N draws and discards N and puts a counter for each nonland card discarded; connive 0 is no connive at all.
      const count = effect.count === undefined ? 1 : amountOf(state, effect.count, ctx, targets);
      if (count <= 0) return done(state);
      return done(
        state,
        [],
        conniveInstruction(state, resolveObjects(state, effect.objects, ctx, targets), count),
      );
    }

    case 'discard': {
      // CR 701.9: each player named discards that many cards, choosing which (CR 701.9b).
      const anyNumber = effect.anyNumber === true;
      // CR 701.9a: "discards their hand" is read for each player as their instruction runs (`runDiscard`), so there is no count here.
      // "Discard your hand" written as the number of cards in the player's own hand is the same whole-hand discard (CR 701.9a), so an empty hand still discards its hand
      // (Snort: "each opponent who discarded their hand this way").
      const ownHandCount =
        effect.player.kind === 'you' &&
        typeof effect.count === 'object' &&
        effect.count.kind === 'countOf' &&
        Object.keys(effect.count.filter).length === 2 &&
        effect.count.filter.zone === 'hand' &&
        effect.count.filter.controller === 'you';
      const wholeHand = effect.hand === true || ownHandCount;
      const count = anyNumber || wholeHand ? 0 : amountOf(state, effect.count, ctx, targets);
      if (count <= 0 && !anyNumber && !wholeHand) return done(state);
      const seats = resolvePlayers(state, effect.player, ctx, targets);
      // CR 701.9, 101.4: with several players, they choose in APNAP order, one instruction for the first that keeps the others' turns to choose, and all the chosen cards go at once
      // (Plaguecrafter's `together` is the same for every discard by several players now).
      const group = seats.length > 1 ? { later: seats.slice(1), held: [] } : undefined;
      const asked = done(
        state,
        [],
        (group === undefined ? seats : seats.slice(0, 1)).map((seat) => ({
          kind: 'discard' as const,
          seat,
          count,
          ...(effect.remember === true ? { remember: true as const } : {}),
          ...(anyNumber ? { anyNumber: true as const } : {}),
          ...(effect.cards === undefined ? {} : { cards: effect.cards }),
          ...(effect.upTo === true ? { upTo: true as const } : {}),
          ...(wholeHand ? { hand: true as const } : {}),
          ...(effect.random === true ? { random: true as const } : {}),
          ...(effect.revealsHand === true ? { revealsHand: true as const } : {}),
          ...(effect.asCost === true ? { asCost: true as const } : {}),
          ...(effect.unless === undefined ? {} : { unless: effect.unless }),
          ...(group === undefined ? {} : { together: group }),
          chosen: null,
        })),
      );
      return effect.remember === true ? { ...asked, lastMoved: [] } : asked;
    }

    case 'gainLevel': {
      // CR 716.2a (D-235): "This Class's level becomes N": the permanent the ability belongs to, if it is still on the battlefield.
      const source = res.source === null ? undefined : state.objects[res.source];
      if (source?.zone !== 'battlefield') return done(state);
      const previous = source.level ?? 1;
      return {
        ...done(patchObject(state, source.id, { level: effect.level })),
        events:
          previous === effect.level
            ? []
            : [{ kind: 'classLevelReached', object: source.id, level: effect.level }],
        performed: 1,
      };
    }

    case 'becomeForetold': {
      // CR 702.143d (Ethereal Valkyrie): each named card still in exile becomes a foretold card, castable for a foretell cost after this turn. CR 702.143c: it was not foretold by the
      // special action, so no `foretold` event and no count for "the first card you foretell".
      let next = state;
      let performed = 0;
      for (const id of resolveObjects(state, effect.objects, ctx, targets)) {
        const card = state.objects[id];
        if (card?.zone !== 'exile' || card.card === null) continue;
        next = patchObject(next, id, {
          foretoldTurn: state.turn.number,
          ...(effect.costReduction === undefined
            ? {}
            : { foretellGrant: { reduce: effect.costReduction } }),
        });
        performed += 1;
      }
      return { ...done(next), performed };
    }

    case 'solve': {
      // CR 719.3a, 719.3b: "this Case becomes solved": the permanent the ability belongs to, if it is still on the battlefield and is not solved already (it stays solved until it
      // leaves the battlefield).
      const source = res.source === null ? undefined : state.objects[res.source];
      if (source?.zone !== 'battlefield' || source.solved === true) return done(state);
      return {
        ...done(patchObject(state, source.id, { solved: true })),
        events: [{ kind: 'becameSolved', object: source.id }],
        performed: 1,
      };
    }

    case 'harness': {
      // CR 701.64a: "If this permanent isn't harnessed, it becomes harnessed": the permanent the ability belongs to, if it is still on the battlefield.
      const source = res.source === null ? undefined : state.objects[res.source];
      if (source?.zone !== 'battlefield' || source.harnessed === true) return done(state);
      return {
        ...done(patchObject(state, source.id, { harnessed: true }), [
          { kind: 'becameHarnessed', object: source.id },
        ]),
        performed: 1,
      };
    }

    case 'monstrosity': {
      // CR 701.37a (D-445): "If this permanent isn't monstrous, put N +1/+1 counters on it and it becomes monstrous": the permanent the ability belongs to, if it is still on the
      // battlefield. A permanent that can't have the counters (D-380) still becomes monstrous.
      const source = res.source === null ? undefined : state.objects[res.source];
      if (source?.zone !== 'battlefield' || source.monstrous === true) return done(state);
      const count = amountOf(state, effect.count, ctx, targets);
      let afterCounters = state;
      const monstrousEvents: GameEvent[] = [];
      if (count > 0 && !blocks(state, counterBlockers(state), source, '+1/+1')) {
        const put = counterCountOn(state, source, '+1/+1', count, ctx.controller);
        if (put > 0) {
          afterCounters = patchObject(afterCounters, source.id, {
            counters: { ...source.counters, '+1/+1': (source.counters['+1/+1'] ?? 0) + put },
          });
          monstrousEvents.push({
            kind: 'counterAdded',
            object: source.id,
            counter: '+1/+1',
            count: put,
            by: ctx.controller,
          });
        }
      }
      monstrousEvents.push({ kind: 'becameMonstrous', object: source.id });
      return {
        ...done(
          patchObject(afterCounters, source.id, { monstrous: true, monstrousX: count }),
          monstrousEvents,
        ),
        performed: 1,
      };
    }

    case 'renown': {
      // CR 702.112a, 702.112b: "If this creature isn't renowned, put N +1/+1 counters on it and it becomes renowned": the permanent the ability belongs to, if it is still on the
      // battlefield. A permanent that can't have the counters still becomes renowned.
      const source = res.source === null ? undefined : state.objects[res.source];
      if (source?.zone !== 'battlefield' || source.renowned === true) return done(state);
      const count = amountOf(state, effect.count, ctx, targets);
      let afterCounters = state;
      const renownEvents: GameEvent[] = [];
      if (count > 0 && !blocks(state, counterBlockers(state), source, '+1/+1')) {
        const put = counterCountOn(state, source, '+1/+1', count, ctx.controller);
        if (put > 0) {
          afterCounters = patchObject(afterCounters, source.id, {
            counters: { ...source.counters, '+1/+1': (source.counters['+1/+1'] ?? 0) + put },
          });
          renownEvents.push({
            kind: 'counterAdded',
            object: source.id,
            counter: '+1/+1',
            count: put,
            by: ctx.controller,
          });
        }
      }
      renownEvents.push({ kind: 'becameRenowned', object: source.id });
      return {
        ...done(patchObject(afterCounters, source.id, { renowned: true }), renownEvents),
        performed: 1,
      };
    }

    case 'saddle': {
      // CR 702.171a, 702.171b: "This permanent becomes saddled until end of turn": the permanent the ability belongs to, if it is still on the battlefield.
      const source = res.source === null ? undefined : state.objects[res.source];
      if (source?.zone !== 'battlefield') return done(state);
      return {
        ...done(patchObject(state, source.id, { saddledTurn: state.turn.number })),
        performed: 1,
      };
    }

    case 'exileRandomFromGraveyard': {
      // CR 701.13 (D-235): one card of the controller's graveyard, chosen by the game's random number generator.
      const yard = getSeat(state, res.controller).graveyard;
      if (yard.length === 0) return done(state);
      const [shuffled, rng] = shuffle(yard, state.rng);
      const [picked] = shuffled;
      if (picked === undefined) return done(state);
      return moving({ ...state, rng }, moveInstructions([picked], 'exile'));
    }

    case 'chooseRandomFromGraveyard': {
      // CR 608.2c, 400.7 (Death Toll deck group B): `count` cards of the controller's graveyard that match, picked by the game's random number generator; they are what `moved` names.
      const [owner] =
        effect.player === undefined
          ? [res.controller]
          : resolvePlayers(state, effect.player, ctx, targets);
      if (owner === undefined) return { ...done(state), lastMoved: [] };
      const candidates = getSeat(state, owner).graveyard.filter((id) => {
        const card = state.objects[id];
        return (
          card !== undefined &&
          (effect.filter === undefined ||
            matchesFilter(
              state,
              card,
              { ...effect.filter, zone: 'graveyard' },
              { controller: res.controller, source: res.source },
            ))
        );
      });
      const [shuffled, rng] = shuffle(candidates, state.rng);
      return { ...done({ ...state, rng }), lastMoved: shuffled.slice(0, effect.count) };
    }

    case 'randomSplit': {
      // CR 608.2b, 608.2c (Sinister Waltz): the targets still in a graveyard; `count` of them, picked by the game's random number generator, enter the battlefield together under the
      // controller's control (CR 110.2a); the others go to the bottom of their owner's library (CR 401.4).
      const pool = resolveObjects(state, effect.objects, ctx, targets).filter(
        (id) => state.objects[id]?.zone === 'graveyard',
      );
      const [shuffled, rng] = shuffle(pool, state.rng);
      const picked = shuffled.slice(0, effect.count);
      const rest = pool.filter((id) => !picked.includes(id));
      return done(
        { ...state, rng },
        [],
        [
          ...moveInstructions(picked, 'battlefield', 'top', false, 'you'),
          ...moveInstructions(rest, 'library', 'bottom'),
        ],
      );
    }

    case 'revealRandomFromHand':
      // CR 701.20a: a card of a hand chosen at random is revealed (rules/reveal-random-hand.ts).
      return runRevealRandomFromHand(state, res, effect, ctx, targets);

    case 'exileRandomFromHand':
      // CR 701.13 (D-393): one card of the hand of the player named, chosen by the game's random number generator (rules/exile-random-hand.ts).
      return runExileRandomFromHand(state, effect, ctx, targets);

    case 'phaseOut': {
      // CR 702.26a-g (D-234): the permanents phase out, with what is attached to them (rules/phasing.ts).
      const ids = resolveObjects(state, effect.objects, ctx, targets);
      // CR 610.3: "until this leaves the battlefield": nothing phases out when the permanent is already gone (610.3a), so it would never phase in.
      const holder = effect.until === 'sourceLeaves' ? ctx.source : null;
      if (holder !== null && state.objects[holder]?.zone !== 'battlefield') {
        return { ...done(state, []), performed: 0 };
      }
      // The Pandorica: with the permanent gone the permanents phase out anyway ("then it phases out"); only the restriction and the delayed abilities need it.
      const keeper = effect.until === 'whileSourceTapped' ? ctx.source : null;
      const keeping = keeper !== null && state.objects[keeper]?.zone === 'battlefield';
      const phased = phaseOut(
        state,
        ids,
        keeping && state.objects[keeper]?.tapped === true
          ? { source: keeper, tapped: false, whileTapped: true }
          : holder === null
            ? undefined
            : { source: holder, tapped: effect.tappedWhenPhasedIn === true },
      );
      const before = new Set(state.phased ?? []);
      const moved = (phased.phased ?? []).filter((id) => !before.has(id));
      // "For each creature that phased out this way" (Out of Time): the ones named and on the battlefield, read before they left; not what phased out with them.
      const creatures = ids.filter(
        (id) =>
          moved.includes(id) && derive(state, getObject(state, id)).types.includes('creature'),
      ).length;
      // "When ~ becomes untapped or leaves the battlefield, that permanent phases in" (CR 603.7): one delayed ability for each of the two events, about the permanent.
      const waiting =
        keeping && keeper !== null && moved.length > 0
          ? {
              ...phased,
              delayedTriggers: [
                ...phased.delayedTriggers,
                ...(['becomesUntapped', 'leavesBattlefield'] as const).map((event) => ({
                  source: res.source,
                  controller: res.controller,
                  watched: keeper,
                  ability: {
                    kind: 'triggered' as const,
                    trigger: { kind: event, what: {} },
                    effect: {
                      kind: 'phaseIn' as const,
                      objects: {
                        kind: 'boundObjects' as const,
                        ids: ids.filter((id) => moved.includes(id)),
                        zone: 'phased' as const,
                      },
                    },
                  },
                })),
              ],
            }
          : phased;
      return {
        ...done(waiting, moved.length > 0 ? [{ kind: 'phasedOut', objects: moved }] : []),
        ...(creatures === 0 ? {} : { thisWay: { phasedOutCreatures: creatures } }),
        performed: ids.length > 0 ? 1 : 0,
      };
    }

    case 'phaseIn': {
      // CR 702.26c, 603.7: the delayed ability's permanents phase in; the other delayed ability of the pair goes with it (they are one "when ... or ...").
      const ids = resolveObjects(state, effect.objects, ctx, targets);
      const same = JSON.stringify(effect);
      const next = phaseInObjects(state, ids);
      return done({
        ...next,
        delayedTriggers: next.delayedTriggers.filter(
          (d) => JSON.stringify(d.ability.kind === 'triggered' ? d.ability.effect : null) !== same,
        ),
      });
    }

    case 'becomeCopyOfCard':
      // D-232: "... become a copy of an artifact or creature card from among those cards" (rules/copy-card.ts).
      return startCopyFromCards(state, res, effect, ctx, targets);

    case 'splitCostExiled':
      // D-232: "An opponent chooses one of the exiled cards. You put that card on the bottom of your library and return the other ..." (rules/activation-exile.ts).
      return startSplit(state, res);

    case 'returnGraveyardPair':
      // D-272: "Choose a creature card in an opponent's graveyard, then that player chooses ... You may return those cards ..." (rules/graveyard-pair.ts).
      return done(state, [], [startGraveyardPair(effect.cardType)]);

    case 'sparePermanents':
      // D-231: "For each player, you choose ... Then each player sacrifices all other nonland permanents they control" (rules/spare.ts).
      // D-484: with `own` the players the selector names choose among their own permanents and sacrifice the rest, lands too.
      return done(
        state,
        [],
        [
          startSpare(
            state,
            effect.types,
            effect.own === undefined
              ? undefined
              : resolvePlayers(state, effect.own.players, ctx, targets),
            effect.own === undefined
              ? effect.typesOnly === true
                ? { typesOnly: true as const }
                : {}
              : {
                  ...(effect.own.typesOnly === true ? { typesOnly: true as const } : {}),
                  ...(effect.own.nonland === true ? { nonland: true as const } : {}),
                  ...(effect.own.counter === undefined ? {} : { counter: effect.own.counter }),
                  ...(effect.own.cantAttackYou === true ? { cantAttackYou: true as const } : {}),
                  ...(effect.own.destroy === true ? { destroy: true as const } : {}),
                },
          ),
        ],
      );

    case 'exileFromTriggerCards': {
      // CR 603.2c, 608.2d, 400.7 (Lorehold group 1): "you may exile one of them from your graveyard": the controller chooses none or one of the cards that triggered this ability
      // that are still in their graveyard, which the choice's own question offers; with none there nothing is asked and nothing is done.
      return done(
        state,
        [],
        [
          {
            kind: 'chooseMove' as const,
            filter: { zone: 'graveyard' as const },
            count: 1,
            to: 'exile' as const,
            position: 'top' as const,
            optional: true as const,
            among: res.triggerCards ?? [],
            chosen: null,
          },
        ],
      );
    }

    case 'mayPlayCounterCard': {
      // CR 608.2d, 122.1 (issue 102, Dauthi Voidwalker): the controller chooses an exiled card an opponent owns with the counter on it, and may play it this turn.
      const among = Object.values(state.objects)
        .filter(
          (o) =>
            o.zone === 'exile' &&
            o.card !== null &&
            o.owner !== res.controller &&
            (o.counters[effect.counter] ?? 0) > 0,
        )
        .map((o) => o.id);
      if (among.length === 0) return done(state);
      return done(
        state,
        [],
        [
          {
            kind: 'chooseMove' as const,
            filter: { zone: 'exile' as const },
            count: 1,
            to: 'exile' as const,
            position: 'top' as const,
            among,
            permit: effect.free === true ? { free: true as const } : {},
            chosen: null,
          },
        ],
      );
    }

    case 'putOneOfTriggerCards': {
      // CR 603.2c, 608.2d, 400.7, 110.2a (issue 102): the controller chooses one of the cards that triggered this ability that are still in a graveyard and puts it onto the battlefield
      // under their control; with one candidate nothing is asked, with none nothing is done.
      return done(
        state,
        [],
        [
          {
            kind: 'chooseMove' as const,
            filter: { zone: 'graveyard' as const },
            count: 1,
            to: 'battlefield' as const,
            position: 'top' as const,
            tapped: false,
            controller: 'you' as const,
            anyOwner: true as const,
            among: res.triggerCards ?? [],
            chosen: null,
          },
        ],
      );
    }

    case 'eachOpponentChoosesGraveyardCard': {
      // CR 101.4, 608.2d, 404.1, 110.2a (Rejoin the Fight): each opponent of the controller who is still in the game, starting with the next one in turn order, chooses a card of
      // the controller's graveyard that no one chose before; the cards chosen then enter together under the controller's control.
      // Dredge the Mire (`own`): each chooses among the cards of their own graveyard, in APNAP order (CR 101.4: the opponent whose turn it is first).
      const [first, ...later] =
        effect.own === true
          ? apnapOrder(state, seatsInOrder(state, res.controller)).filter(
              (seat) => seat !== res.controller,
            )
          : seatsInOrder(state, res.controller).filter((seat) => seat !== res.controller);
      if (first === undefined) return done(state);
      const { controller: _you, ...described } = effect.filter;
      return done(
        state,
        [],
        [
          {
            kind: 'chooseMove' as const,
            filter: described,
            count: 1,
            to: 'battlefield' as const,
            position: 'top' as const,
            tapped: false,
            controller: 'you' as const,
            seat: first,
            ...(effect.own === true
              ? { ownGraveyard: true as const }
              : { graveyardOf: res.controller }),
            together: { distinct: true as const, later, held: [] },
            chosen: null,
          },
        ],
      );
    }

    case 'exileOwnGraveyardCard': {
      // CR 701.13, 101.4 (D-231): each player named chooses a card of their own graveyard, in turn order from the active player; it is exiled.
      const seats = resolvePlayers(state, effect.players, ctx, targets);
      // CR 101.4: with several players they choose in APNAP order and the cards go together once the last has chosen.
      const exile = (seat: SeatId) => ({
        kind: 'chooseMove' as const,
        filter: { ...effect.filter, zone: 'graveyard' as const },
        count: 1,
        to: 'exile' as const,
        position: 'top' as const,
        seat,
        countsNonland: true as const,
        // CR 607.2a (S.S. Botany Bay): the permanent whose ability exiles the card remembers it.
        ...(effect.linked === true && res.source !== null ? { linkTo: res.source } : {}),
        chosen: null,
      });
      const [first, ...later] = seats;
      if (first === undefined) return done(state);
      return done(
        state,
        [],
        [later.length === 0 ? exile(first) : { ...exile(first), together: { later, held: [] } }],
      );
    }

    case 'returnUnlessDraw': {
      // CR 101.4, 608.2d, 400.3 (Decoy Gambit): the creatures the target slot named that are still legal, each opponent who controls one choosing in turn whether the controller draws or
      // the creature returns (rules/return-unless-draw.ts); nothing is asked when none is left.
      const entry = newReturnUnlessDraw(
        state,
        res,
        resolveObjects(state, effect.objects, ctx, targets),
      );
      return done(state, [], entry.entries.length === 0 ? [] : [entry]);
    }

    case 'exileOwnHandCard': {
      // CR 701.13, 402.1, 101.4 (Arcane Artisan): each player named chooses a card of their own hand, in turn order from the active player, and it is exiled; with several players the cards
      // go together once the last has chosen. A hand of one card is exiled without a choice and an empty hand exiles nothing (`runChooseMove`).
      const seats = resolvePlayers(state, effect.players, ctx, targets);
      const { controller: _own, ...filter } = effect.filter ?? { zone: 'hand' as const };
      const exile = (seat: SeatId) => ({
        kind: 'chooseMove' as const,
        filter,
        count: 1,
        to: 'exile' as const,
        position: 'top' as const,
        ...(effect.optional === true ? { optional: true as const } : {}),
        seat,
        chosen: null,
      });
      const [first, ...later] = seats;
      if (first === undefined) return done(state);
      return done(
        state,
        [],
        [later.length === 0 ? exile(first) : { ...exile(first), together: { later, held: [] } }],
      );
    }

    case 'eachPlayerMayPutFromHand': {
      // CR 101.4, 608.2d, 603.6a (Kynaios and Tiro of Meletis): each player named, in order, may choose a matching card of their own hand (nothing is asked of a player with none), and all
      // the cards chosen enter together, each under its owner's control, once the last has chosen (rules/move-choice.ts, `together` with `distinct`); the players whose card entered are kept.
      // A graveyard filter (Tempt with Immortality) offers the cards of each player's own graveyard, which everyone may see: each choice is announced as it is made.
      const [first, ...later] = resolvePlayers(state, effect.players, ctx, targets);
      if (first === undefined) return done(state);
      const { controller: _own, ...described } = effect.filter;
      return done(
        state,
        [],
        [
          {
            kind: 'chooseMove' as const,
            filter: described,
            count: 1,
            to: 'battlefield' as const,
            position: 'top' as const,
            tapped: effect.tapped === true,
            optional: true as const,
            seat: first,
            together: { distinct: true as const, recordBy: true as const, later, held: [] },
            chosen: null,
          },
        ],
      );
    }

    case 'eachPlayerReturnsFromGraveyard': {
      // CR 101.4, 608.2d (Grave Sifter): each player named, in order, chooses any number of cards of their own graveyard of the type they chose; all of them return together once the
      // last has chosen (rules/move-choice.ts, `together` with `distinct`).
      const [first, ...later] = resolvePlayers(state, effect.players, ctx, targets);
      if (first === undefined) return done(state);
      return done(
        state,
        [],
        [
          {
            kind: 'chooseMove' as const,
            filter: effect.filter,
            count: 1,
            to: 'hand' as const,
            position: 'top' as const,
            tapped: false,
            anyNumber: true as const,
            ownChosenType: true as const,
            seat: first,
            together: { distinct: true as const, later, held: [] },
            chosen: null,
          },
        ],
      );
    }

    case 'scry':
    case 'surveil': {
      // CR 701.22b, 701.25c: scry 0 and surveil 0 are no event, so nothing is queued.
      const count = amountOf(state, effect.count, ctx, targets);
      // CR 608.2c (Enlightened Confidant): a surveil starting empties `moved`; each surveil adds the cards it put into a graveyard (`runArrange`).
      const reset = effect.kind === 'surveil' ? { lastMoved: [] as const, lastMovedFrom: [] } : {};
      if (count <= 0) return { ...done(state), ...reset };
      const seats = resolvePlayers(state, effect.player ?? { kind: 'you' }, ctx, targets);
      return {
        ...done(
          state,
          [],
          seats.map((seat) => ({
            kind: 'arrange' as const,
            purpose: effect.kind,
            seat,
            count,
            arranged: null,
          })),
        ),
        ...reset,
      };
    }

    case 'lookAndSplit': {
      // D-216: "Look at the top three cards of your library. Put one of them into your hand, put one of them on the bottom of your library, and
      // exile one of them" (rules/look-split.ts).
      const count = amountOf(state, effect.count, ctx, targets);
      if (count <= 0) return done(state);
      return done(
        state,
        [],
        [
          {
            kind: 'lookSplit',
            seat: res.controller,
            count,
            hand: effect.hand,
            bottom: effect.bottom,
            exile: effect.exile,
            // "One on top of your library" (CR 608.2c): the pile left on top, chosen after the hand.
            ...(effect.top === undefined ? {} : { top: effect.top }),
            chosen: null,
          },
        ],
      );
    }

    case 'revealAndSeparate': {
      // D-303 (CR 700.3, 701.20): "Reveal the top five cards of your library. An opponent separates those cards into two piles. Put one pile into your hand and the other into your
      // graveyard" (rules/pile-separate.ts).
      return startPileSeparate(state, res, effect, amountOf(state, effect.count, ctx, targets));
    }

    case 'revealOpponentsChoose':
      // CR 701.20a, 101.4, 608.2d (Manifold Insights): the top cards are revealed and each opponent in turn order chooses a different one (rules/opponents-choose.ts).
      return startOpponentsChoose(
        state,
        res,
        effect,
        amountOf(state, effect.count, ctx, targets),
        ctx,
      );

    case 'separateMovedPiles':
      // CR 700.3, 700.3c (Boneyard Parley): an opponent separates the cards the effect before it exiled, the controller puts one pile onto the battlefield and the other into its owners' graveyards (rules/pile-separate.ts).
      return startMovedPileSeparate(state, res, effect);

    case 'lookAtTop': {
      // D-139: "look at the top six cards ... You may reveal an artifact card from among them and put it into your hand ... the rest on the
      // bottom in a random order" (rules/look-take.ts).
      const count = amountOf(state, effect.count, ctx, targets);
      if (count <= 0) return done(state);
      // Gonti (CR 608.2b): "target opponent's library": the one player the selector names; with none (the target is gone) nothing is looked at.
      let libraryOf: SeatId | undefined;
      if (effect.from !== undefined) {
        libraryOf = resolvePlayers(state, effect.from, ctx, targets)[0];
        if (libraryOf === undefined) return done(state);
      }
      const unlinked = effect.take.to === 'exileFaceDownUnlinked';
      return done(
        state,
        [],
        [
          {
            kind: 'lookTake',
            stage: 'take',
            seat: res.controller,
            ...(libraryOf === undefined ? {} : { libraryOf }),
            ...(unlinked ? { unlinked: true as const } : {}),
            count,
            filter: effect.take.filter,
            ...(effect.take.to === undefined
              ? {}
              : { to: unlinked ? ('exileFaceDown' as const) : effect.take.to }),
            // CR 701.20, 608.2c: "any number of ... cards from among them": up to every card looked at, a number known only now.
            max: effect.take.any === true ? count : effect.take.max,
            ...(effect.take.min === undefined ? {} : { min: effect.take.min }),
            ...(effect.take.tapped === true ? { tapped: true as const } : {}),
            ...(effect.take.withCounters === undefined
              ? {}
              : { withCounters: effect.take.withCounters }),
            ...(effect.take.countersIfManaValueAtMost === undefined
              ? {}
              : { countersIfManaValueAtMost: effect.take.countersIfManaValueAtMost }),
            // CR 202.3 (D-145): "with mana value less than or equal to the number of lands you control", worked out as the effect runs.
            ...(effect.take.manaValueAtMost === undefined
              ? {}
              : { manaValueAtMost: amountOf(state, effect.take.manaValueAtMost, ctx, targets) }),
            ...(effect.take.totalManaValue === undefined
              ? {}
              : { totalManaValue: effect.take.totalManaValue }),
            // CR 202.3, 608.2h (Smelting Vat): "total mana value less than or equal to the sacrificed artifact's mana value", worked out as the effect runs.
            ...(effect.take.totalManaValueAtMost === undefined
              ? {}
              : {
                  totalManaValue: Math.max(
                    0,
                    amountOf(state, effect.take.totalManaValueAtMost, ctx, targets),
                  ),
                }),
            // D-324 (CR 701.20a): "Put two of them into your hand" does not reveal them.
            ...(effect.take.hidden === true ? { hidden: true as const } : {}),
            // CR 119.4 (Moonlight Bargain): each card kept is paid for with life.
            ...(effect.take.payLife === undefined ? {} : { payLife: effect.take.payLife }),
            // CR 608.2c: "If you don't, put a card from among them into your hand."
            ...(effect.take.elseAnyToHand === true ? { elseAnyToHand: true as const } : {}),
            // CR 702.60a (Ripple): any number of the cards with the triggering spell's name.
            ...(effect.take.castAny === true ? { castAny: true as const } : {}),
            ...(effect.take.sameNameAsSubject === true ? { sameNameAsSubject: true as const } : {}),
            // CR 701.20, 608.2c: "Put all land cards from among them onto the battlefield tapped": no choice.
            ...(effect.take.all === true ? { all: true as const } : {}),
            // Bounty of Skemfar (CR 701.20, 608.2d): "... and up to one Elf card from among them into your hand".
            ...(effect.take.alsoHand === undefined ? {} : { alsoHand: effect.take.alsoHand }),
            // Harper Recruiter: one card for each of several kinds.
            ...(effect.take.kinds === undefined
              ? {}
              : { kinds: effect.take.kinds, kindAt: 0, picked: [] as ObjectId[] }),
            // Selective Adaptation (CR 608.2d): "put one of the chosen cards onto the battlefield, the other chosen cards into your hand".
            ...(effect.take.otherChosenToHand === true ? { otherChosenToHand: true as const } : {}),
            // CR 701.20a (D-396): "Reveal the top five cards of your library" shows every one of them.
            ...(effect.revealAll === true ? { revealAll: true as const } : {}),
            ...(effect.movedIsRest === true ? { movedIsRest: true as const } : {}),
            rest: effect.rest,
            chosen: null,
          },
        ],
      );
    }

    case 'castCard': {
      // CR 608.2g, 608.2b (D-350): "you may cast target [card] from a graveyard": the target, if it is still a legal one (rules/cast-card.ts).
      // A slot of several targets (one for each opponent) is asked about card by card, in the order the targets were chosen (CR 608.2g).
      // CR 701.9a, 400.7 (Oskar): "cast it from your graveyard" names the card the discard trigger is about, if it still lies in the graveyard (not in exile for madness, not moved since).
      const cards = resolveObjects(state, effect.object, ctx, targets).filter(
        (id) => effect.object.kind !== 'triggerSubject' || state.objects[id]?.zone === 'graveyard',
      );
      if (cards.length === 0) return { ...done(state), resetPerformed: true };
      // CR 608.2c: "If you don't" reads whether a spell was cast by this instruction, not what an effect before it did.
      return {
        ...done(
          state,
          [],
          cards.map((card) => ({
            kind: 'castCard' as const,
            stage: 'start' as const,
            card,
            anyManaType: effect.anyManaType === true,
            exileInstead: effect.exileInstead === true,
            ...(effect.free === true ? { free: true } : {}),
            ...(effect.remember === true ? { remember: true } : {}),
          })),
        ),
        resetPerformed: true,
      };
    }

    case 'castFree': {
      // CR 608.2g, 101.4 (issue 81, The Ur-Sphinx): "For each player, you may cast a card that player milled this way": one question for each owner of the cards just
      // moved, in turn order from the active player, over the cards that owner has among them (those in a graveyard now).
      if (effect.perOwner === true) {
        // Guff Rewrites History: with `byOwner` the cards are in exile and each owner casts their own.
        const zone: 'exile' | 'graveyard' = effect.byOwner === true ? 'exile' : 'graveyard';
        const moved = resolveObjects(state, effect.objects as ObjectRef, ctx, targets).filter(
          (id) => state.objects[id]?.zone === zone,
        );
        const asks = seatsInOrder(state, state.turn.activeSeat).flatMap((owner) => {
          const cards = moved.filter((id) => state.objects[id]?.owner === owner);
          return cards.length === 0
            ? []
            : [
                {
                  kind: 'castFree' as const,
                  objects: effect.objects,
                  play: false,
                  cards,
                  cardsZone: zone,
                  ...(effect.byOwner === true ? { seat: owner } : {}),
                  chosen: null,
                },
              ];
        });
        return done(state, [], asks);
      }
      // Tibalt's Trickery: "that card" is the one with a different name than the spell, so the name is read before the question about the card is asked.
      const castFilter =
        effect.filter === undefined ? undefined : withOtherName(state, effect.filter, ctx, targets);
      // CR 115.1, 608.2b, 608.2g (Horde of Notions): "You may play target Elemental card from your graveyard without paying its mana cost": the question is about the target
      // card, if it is still in a graveyard as the object it was targeted as (`cards`), and about nothing else.
      if (effect.objects.kind === 'target') {
        const named = resolveObjects(state, effect.objects, ctx, targets).filter(
          (id) => state.objects[id]?.zone === 'graveyard',
        );
        return done(
          state,
          [],
          [
            {
              kind: 'castFree',
              objects: effect.objects,
              play: effect.play === true,
              cards: named,
              cardsZone: 'graveyard',
              chosen: null,
            },
          ],
        );
      }
      // CR 202.3, 608.2c, 608.2h (Counterpoint): "with mana value less than or equal to that spell's mana value": the mana value of the target spell (as it last was, now that it was
      // countered) is worked out as the effect starts and the filter carries the number, because the question about the cards is asked and answered after this effect has ended.
      const limit =
        effect.objects.kind === 'choose' ? effect.objects.filter.manaValueAtMost : undefined;
      const chosenFrom: typeof effect.objects =
        effect.objects.kind === 'choose' &&
        limit !== undefined &&
        typeof limit === 'object' &&
        ((limit.kind === 'manaValueOf' && limit.of.kind === 'target') ||
          // Arcane Endeavor (CR 706.3, 608.2h): "less than or equal to the other result": the result of the roll of this resolution, fixed as the effect starts.
          limit.kind === 'dieResult' ||
          limit.kind === 'otherDieResult' ||
          // Buster Sword (CR 603.7c, 202.3): "less than or equal to that damage": the damage of the event that triggered the ability, fixed as the effect starts.
          limit.kind === 'triggerDamage')
          ? {
              ...effect.objects,
              filter: {
                ...effect.objects.filter,
                manaValueAtMost: Math.max(0, amountOf(state, limit, ctx, targets)),
              },
            }
          : effect.objects;
      // CR 608.2d, 608.2g (River Song's Diary): "choose one of them at random. You may cast it without paying its mana cost": the seeded generator picks one of the cards named that are
      // in exile, whether or not it could be cast, and the question is about that card alone (rules/cast-free.ts offers it only when it can be cast).
      if (effect.atRandom === true) {
        const exiled = resolveObjects(state, effect.objects as ObjectRef, ctx, targets).filter(
          (id) => state.objects[id]?.zone === 'exile',
        );
        if (exiled.length === 0) return done(state);
        const [one, rng] = pickRandom(exiled, state.rng);
        return done(
          { ...state, rng },
          [],
          [
            {
              kind: 'castFree',
              objects: effect.objects,
              play: false,
              cards: [one],
              cardsZone: 'exile',
              chosen: null,
            },
          ],
        );
      }
      // CR 608.2g (D-145): "You may cast a spell ... without paying its mana cost" (rules/cast-free.ts).
      // Issue 97 (Kefka): "any number of spells from among cards exiled this way", remembering each spell: the cards offered are fixed as the effect begins, because `moved` then grows with the spells cast.
      const fixed =
        effect.remember === true && effect.max !== undefined
          ? resolveObjects(state, effect.objects as ObjectRef, ctx, targets).filter(
              (id) => state.objects[id]?.zone === 'exile',
            )
          : undefined;
      if (fixed?.length === 0) return { ...done(state), resetPerformed: true };
      // "... then they may cast that card": the player the effect names, one only (worked out now: the target they are the controller of may be gone by the time they are asked).
      const [caster] =
        effect.player === undefined ? [] : resolvePlayers(state, effect.player, ctx, targets);
      if (effect.player !== undefined && caster === undefined) return done(state);
      return done(
        state,
        [],
        [
          {
            kind: 'castFree',
            objects: chosenFrom,
            play: effect.play === true,
            ...(effect.masked === true ? { masked: true as const } : {}),
            ...(effect.exileInstead === true ? { exileInstead: true as const } : {}),
            ...(effect.anyGraveyard === true ? { anyGraveyard: true as const } : {}),
            ...(caster === undefined ? {} : { seat: caster }),
            ...(castFilter === undefined ? {} : { filter: castFilter }),
            ...(effect.max === undefined ? {} : { remaining: effect.max }),
            // Rod of Absorption (CR 608.2g, 202.3, 107.3a): the total mana value the spells cast may have, the X of the ability, fixed now.
            ...(effect.totalManaValueAtMost === undefined
              ? {}
              : {
                  manaValueLeft: amountOf(state, effect.totalManaValueAtMost, ctx, targets),
                }),
            // Rashmi and Ragavan (CR 202.3): "less than N" is "at most N - 1"; nothing fits below 0 artifacts.
            ...(effect.manaValueBelow === undefined
              ? {}
              : { manaValueLeft: amountOf(state, effect.manaValueBelow, ctx, targets) - 1 }),
            ...(effect.remember === true ? { remember: true as const } : {}),
            ...(effect.paying === true ? { paying: true as const } : {}),
            ...(effect.anyManaType === true ? { anyManaType: true as const } : {}),
            ...(fixed === undefined ? {} : { cards: fixed, cardsZone: 'exile' as const }),
            ...(effect.creatureGains === undefined ? {} : { creatureGains: effect.creatureGains }),
            ...(effect.fromHand === true ? { fromHand: true as const } : {}),
            ...(effect.payInstead === undefined ? {} : { payInstead: effect.payInstead }),
            ...(effect.energyForMana === true ? { energyForMana: true as const } : {}),
            ...(effect.lifeForMana === true ? { lifeForMana: true as const } : {}),
            ...(effect.suspendCost === true ? { suspendCost: true as const } : {}),
            chosen: null,
          },
        ],
      );
    }

    case 'fight': {
      // CR 701.14 (D-145): creatures fight. The creatures are read as the effect begins.
      const fighters = resolveObjects(state, effect.fighters, ctx, targets).filter((id) =>
        isFightingCreature(state, id),
      );
      const against = resolveObjects(state, effect.against, ctx, targets).filter((id) =>
        isFightingCreature(state, id),
      );
      if (effect.pairing === 'differentChosen') {
        return done(
          state,
          [],
          [{ kind: 'fightPairs', fighters, pool: against, pairs: [], chosen: null }],
        );
      }
      const [a, b] = [fighters[0], against[0]];
      if (a === undefined || b === undefined) return done(state);
      const r = fightOnce(state, a, b, flow);
      if ('decision' in r) return { state, events: [], front: [], needs: r.decision };
      return {
        ...done(r.state, r.events),
        performed: r.fought ? 1 : 0,
        // CR 120.10, 608.2c (The Last Agni Kai): "dealt excess damage this way" reads the excess dealt to the creature the fight was against.
        ...(r.excess === undefined
          ? {}
          : { thisWay: { damageDealt: 0, excessDamageDealt: r.excess } }),
      };
    }

    case 'revealUntil':
      // CR 701.20, 401.4 (D-145): reveal until a card matches, put it somewhere, the rest on the bottom in a random order.
      // Issue 81 (Jhoira, Proteus Staff): the library may be another player's (`from`); with none to name nothing is revealed.
      // Issue 102 (Consuming Aberration): "each opponent reveals ... until they reveal a land card, then puts those cards into their graveyard": every player named reveals from their own library.
      if (effect.from !== undefined && effect.perPlayer === true) {
        const outcomes = resolvePlayers(state, effect.from, ctx, targets).map((revealer) =>
          runRevealUntil(state, res, effect, 1, revealer, targets),
        );
        const together = done(
          state,
          outcomes.flatMap((o) => o.events),
          outcomes.flatMap((o) => o.front),
        );
        // CR 701.20a (Gift of Perfection): with `put: 'none'` the cards found, of every player, are what `moved` names, and every card revealed is remembered (`bottomRevealed`).
        return effect.put === 'none'
          ? {
              ...together,
              lastMoved: outcomes.flatMap((o) => o.lastMoved ?? []),
              revealedCards: outcomes.flatMap((o) => o.revealedCards ?? []),
            }
          : together;
      }
      if (effect.from !== undefined) {
        const revealer = resolvePlayers(state, effect.from, ctx, targets)[0];
        if (revealer === undefined) return done(state);
        return runRevealUntil(
          state,
          res,
          effect,
          effect.count === undefined ? 1 : amountOf(state, effect.count, ctx, targets),
          revealer,
          targets,
        );
      }
      return runRevealUntil(
        state,
        res,
        effect,
        effect.count === undefined ? 1 : amountOf(state, effect.count, ctx, targets),
        res.controller,
        targets,
      );

    case 'assimilate':
      // Keyword action assimilate (the reminder text is the rule): a card is put onto the battlefield under the controller's control with a +1/+1 counter, a permanent is gained control of
      // and given one; either becomes a Borg artifact creature, losing its other creature types (rules/assimilate.ts).
      return runAssimilate(state, res, effect, ctx, targets);

    case 'bottomRevealed':
      // CR 401.4, 701.20a (Gift of Perfection): the other cards revealed this way go on the bottom of their libraries in a random order.
      return runBottomRevealed(state, res);

    case 'exileTopOrTake':
      // CR 701.13, 608.2d (Tainted Pact): the loop is an instruction of its own, which asks its questions (rules/exile-top-or-take.ts).
      return done(state, [], [{ kind: 'exileTopOrTake', names: [], card: null, answer: null }]);

    case 'exileUntilFound':
      // CR 701.13, 101.4 (D-660): each player exiles from the top of their library until a card matches (rules/exile-until-found.ts).
      return runExileUntilFound(
        state,
        res,
        { ...effect, filter: withOtherName(state, effect.filter, ctx, targets) },
        ctx,
        targets,
      );

    case 'handCards':
      // CR 608.2d, 402.3 (Extract Brain, Silent-Blade Oni): a player chooses cards of their hand, or the whole hand is looked at; the cards are `moved` (rules/hand-cards.ts).
      return startHandCards(state, effect, ctx, targets);

    case 'payLifeOrPutOnTop':
      // CR 118.1, 119.4, 401.4 (Sylvan Library): for each card chosen, the controller pays the life or the card goes on top of its owner's library (rules/pay-or-top.ts).
      return runPayLifeOrPutOnTop(state, effect, ctx, targets);

    case 'opponentChoosesCard':
      // CR 608.2d (D-660): an opponent chooses one of the cards moved; the others are `moved` afterwards (rules/choose-aside.ts).
      return startOpponentChoosesCard(state, res, effect, ctx);

    case 'exilePiles':
      // CR 700.3, 406.3 (D-663): a face-down pile and a face-up pile of exiled cards; an opponent chooses one (rules/exile-piles.ts).
      return startExilePiles(state, res, effect, ctx);

    case 'opponentsSacrificePile':
      // CR 700.3, 701.21 (Make an Example): each opponent separates their creatures into two piles, you choose one of each, each sacrifices the chosen pile (rules/creature-piles.ts).
      return startCreaturePiles(state, res);

    case 'exileTopAnyNumber':
      // CR 701.13, 608.2d (D-661): "As many times as you choose, you may exile the top card of your library" (rules/exile-any-number.ts).
      return moving(state, [{ kind: 'exileAnyNumber', answer: null }]);

    case 'lookAndReorder': {
      const count = amountOf(state, effect.count, ctx, targets);
      if (count <= 0) return done(state);
      // CR 401.2, 115.1 ("the top three cards of target player's library"): the library of the one player the selector names; with none (the target is gone) nothing is looked at.
      const [libraryOf] =
        effect.from === undefined ? [] : resolvePlayers(state, effect.from, ctx, targets);
      if (effect.from !== undefined && libraryOf === undefined) return done(state);
      return done(
        state,
        [],
        [
          {
            kind: 'arrange',
            purpose: 'reorder',
            seat: res.controller,
            count,
            ...(libraryOf === undefined ? {} : { libraryOf }),
            arranged: null,
          },
        ],
      );
    }

    case 'putFromHandOnTop': {
      const count = amountOf(state, effect.count, ctx, targets);
      if (count <= 0) return done(state);
      const [seat] =
        effect.player === undefined
          ? [res.controller]
          : resolvePlayers(state, effect.player, ctx, targets);
      if (seat === undefined) return done(state);
      return done(state, [], [{ kind: 'putOnTop', seat, count, chosen: null }]);
    }

    case 'putFromGraveyardOnTop': {
      // CR 401.4, 404.1, 608.2d (Stillness in Motion): the controller chooses cards of their graveyard and the order they go on top of their library in.
      const count = amountOf(state, effect.count, ctx, targets);
      if (count <= 0) return done(state);
      return done(
        state,
        [],
        [{ kind: 'putOnTop', seat: res.controller, count, fromGraveyard: true, chosen: null }],
      );
    }

    case 'secretNumbers':
      return done(state, [], [secretNumbersInstruction(state)]);

    case 'exchangeHandWithLibraryTop':
      return exchangeHandWithLibraryTop(state, res);

    case 'putFromHandOnBottom':
      // CR 401.4, 608.2d: "any number of cards from your hand on the bottom of your library": none up to the whole hand, in the order the player chooses; the cards put are what the
      // effects after it call "that many" (`moved` starts empty and each move adds its card).
      if (effect.anyNumber === true) {
        return {
          ...done(
            state,
            [],
            [
              {
                kind: 'putOnTop',
                seat: res.controller,
                count: 0,
                chosen: null,
                toBottom: true,
                anyNumber: true,
              },
            ],
          ),
          lastMoved: [],
        };
      }
      // CR 401.4 (Arjun): "the cards in your hand": every card, in the order the controller chooses; the cards put are what "that many" counts.
      if (effect.all === true) {
        const held = getSeat(state, res.controller).hand.length;
        if (held === 0) return { ...done(state), lastMoved: [] };
        return {
          ...done(
            state,
            [],
            [{ kind: 'putOnTop', seat: res.controller, count: held, chosen: null, toBottom: true }],
          ),
          lastMoved: [],
        };
      }
      // CR 401.4 (issue 81): one card of the hand goes on the bottom of the library (rules/arrange.ts); with `count` (Dream Cache), that many cards, in the order the controller
      // chooses (CR 401.4: the owner of the cards arranges them).
      {
        const count = effect.count === undefined ? 1 : amountOf(state, effect.count, ctx, targets);
        if (count <= 0) return done(state);
        return done(
          state,
          [],
          [{ kind: 'putOnTop', seat: res.controller, count, chosen: null, toBottom: true }],
        );
      }

    case 'search':
      // CR 701.23a: each player the effect names searches their own library, in turn; a "may"
      // search is asked first (accepted stays null until answered, rules/search.ts). D-177, CR 400.7j: what the search
      // finds is "it" for the instructions after it ("Then if you control four or more lands, untap that land"): `moved`
      // starts empty and each card the search puts somewhere is added as it moves.
      return {
        ...done(state, [], searchInstructions(state, effect, ctx, targets)),
        // `withMoved`: the search puts what the effect before it exiled onto the battlefield, so those stay "it".
        ...(effect.withMoved === true ? {} : { lastMoved: [] }),
      };

    case 'attach': {
      // CR 701.3: each permanent the first reference names is attached to the first the second
      // names. One that is gone, or cannot be attached there, does not move (CR 701.3b).
      const hostId = resolveObjects(state, effect.to, ctx, targets)[0];
      if (hostId === undefined) return done(state);
      const toAttach = resolveObjects(state, effect.object, ctx, targets);
      // CR 614.12, 614.12a (Sanctuary Blade, Psychic Paper): "As this Equipment becomes attached to a creature, choose ...": the controller chooses before it is attached.
      const asking = attachInstructions(state, toAttach, hostId);
      if (asksAsAttached(asking)) return done(state, [], asking);
      let attached = 0;
      for (const id of toAttach) {
        const r = attachObject(next, id, hostId);
        next = r.state;
        events.push(...r.events);
        if (r.events.some((e) => e.kind === 'attached')) attached += 1;
      }
      // D-206 (CR 701.3b): "you may attach it to target creature you control. If you do, ...": it was done when something was attached.
      return { ...done(next, events), performed: attached };
    }

    case 'attachChosen': {
      // CR 701.3, 608.2d (Cass, Hand of Vengeance): "attach any number of Equipment that were attached to it to that creature": the controller chooses, as the effect runs, among what could be attached.
      const hostId = resolveObjects(state, effect.to, ctx, targets)[0];
      const hostPlayer =
        effect.to.kind === 'target'
          ? targets.flatMap((t) =>
              t.kind === 'player' && t.specId === (effect.to as { id: string }).id ? [t.seat] : [],
            )[0]
          : undefined;
      if (hostPlayer !== undefined) {
        const instruction = {
          kind: 'chooseAttach' as const,
          filter: effect.filter,
          player: hostPlayer,
          chosen: null,
        };
        return done(state, [], [instruction]);
      }
      if (hostId === undefined || state.objects[hostId]?.zone !== 'battlefield') return done(state);
      return done(
        state,
        [],
        [{ kind: 'chooseAttach' as const, filter: effect.filter, host: hostId, chosen: null }],
      );
    }

    case 'attachToRandomOpponent': {
      // CR 701.3, 303.4m, 101.4 (Maddening Hex): the Aura goes to one opponent of the controller picked by the seeded generator among those it could enchant, other than the player
      // it enchants now when `other`. With none, nothing happens and it stays attached where it is.
      const auraId = resolveObjects(state, effect.object, ctx, targets)[0];
      const aura = auraId === undefined ? undefined : state.objects[auraId];
      if (aura?.zone !== 'battlefield') return done(state);
      const candidates = opponentsOf(state, res.controller).filter(
        (seat) =>
          canEnchantPlayer(state, aura, seat) &&
          !(effect.other === true && aura.attachedToPlayer === seat),
      );
      if (candidates.length === 0) return done(state);
      const [seat, rng] = pickRandom(candidates, state.rng);
      const moved = attachToPlayer({ ...next, rng }, aura.id, seat);
      return { ...done(moved.state, moved.events), performed: moved.events.length };
    }

    case 'attachToPlayer': {
      // CR 701.3, 303.4m (Archnemesis): the Aura goes to the player named, when it could enchant them; a player already enchanted or who cannot be enchanted leaves it where it is.
      const auraId = resolveObjects(state, effect.object, ctx, targets)[0];
      const aura = auraId === undefined ? undefined : state.objects[auraId];
      const seat = resolvePlayers(state, effect.player, ctx, targets)[0];
      if (
        aura?.zone !== 'battlefield' ||
        seat === undefined ||
        aura.attachedToPlayer === seat ||
        !canEnchantPlayer(state, aura, seat)
      ) {
        return done(state);
      }
      const moved = attachToPlayer(next, aura.id, seat);
      return { ...done(moved.state, moved.events), performed: moved.events.length };
    }

    case 'unattach': {
      // CR 701.3d, 702.151a (Reconfigure): each permanent the reference names that is on the battlefield and attached to a permanent becomes unattached and stays.
      const hosts: ObjectId[] = [];
      for (const id of resolveObjects(state, effect.object, ctx, targets)) {
        const obj = next.objects[id];
        if (obj?.zone !== 'battlefield' || obj.attachedTo === null) continue;
        const host = obj.attachedTo;
        const r = unattach(next, id, host, 'effect');
        next = r.state;
        events.push(...r.events);
        hosts.push(host);
      }
      // CR 608.2c: what was taken off, and from what, is what "if you do" and "that creature" read (`unattachedFrom`).
      return hosts.length === 0
        ? done(next, events)
        : { ...done(next, events), performed: hosts.length, thisWay: { unattachedFrom: hosts } };
    }

    case 'moveAllCounters': {
      // CR 122.1, 122.6: each counter comes off the first permanent and goes onto the second, except a kind the second can't have.
      const fromId = resolveObjects(state, effect.from, ctx, targets)[0];
      const toId = resolveObjects(state, effect.to, ctx, targets)[0];
      const from = fromId === undefined ? undefined : next.objects[fromId];
      const to = toId === undefined ? undefined : next.objects[toId];
      if (from?.zone !== 'battlefield' || to?.zone !== 'battlefield' || from.id === to.id) {
        return done(next);
      }
      let moved: GameState = next;
      const events: GameEvent[] = [];
      const fromCounters = { ...from.counters };
      let toCounters = { ...to.counters };
      for (const [counter, count] of Object.entries(from.counters)) {
        if (count <= 0 || counterBlocked(state, to, counter)) continue;
        // CR 122.1d (Fear of Sleep Paralysis): a counter that can't be removed does not move.
        if (counterRemovalLocked(state, from, counter)) continue;
        delete fromCounters[counter];
        events.push({ kind: 'counterRemoved', object: from.id, counter, count });
        // CR 122.5, 614.1a: moving a counter puts it on the second permanent, which effects that change the number put on reach.
        const put = counterCountOn(state, to, counter, count, res.controller);
        if (put === 0) continue;
        toCounters = { ...toCounters, [counter]: (toCounters[counter] ?? 0) + put };
        events.push({
          kind: 'counterAdded',
          object: to.id,
          counter,
          count: put,
          by: res.controller,
        });
      }
      if (events.length === 0) return done(next);
      moved = patchObject(moved, from.id, { counters: fromCounters });
      moved = patchObject(moved, to.id, { counters: toCounters });
      // CR 122.5, 603.2c: the counters moved are put on the second permanent at once.
      return done(moved, asOneEvent(events));
    }

    case 'putCountersOf': {
      // CR 122.1, 122.6, 113.7a, 608.2h (Zack Fair): each counter the first permanent had, as it is or as it last was on the battlefield, is put onto the second, kind by kind,
      // as any counters put on a permanent are (replacements and prevention of counters apply). Nothing is taken off the first.
      const fromId = resolveObjects(state, effect.from, ctx, targets)[0];
      const toId = resolveObjects(state, effect.to, ctx, targets)[0];
      const from = fromId === undefined ? null : objectOrLki(state, fromId);
      if (from === null || toId === undefined) return done(next);
      const blockers = counterBlockers(state);
      const bonuses = counterBonuses(state);
      for (const [counter, count] of Object.entries(from.counters)) {
        if (count <= 0) continue;
        const put = putCountersOn(
          state,
          next,
          toId,
          counter,
          count,
          ctx.controller,
          blockers,
          bonuses,
        );
        next = put.state;
        events.push(...put.events);
      }
      // CR 122.6, 603.2c: every kind is put on at once.
      return done(next, asOneEvent(events));
    }

    case 'moveCounter': {
      // CR 122.5: one counter (or, with `anyNumber`, as many as the controller likes), of a kind they choose, from the first permanent to the second (rules/counter-pick.ts).
      const toId = resolveObjects(state, effect.to, ctx, targets)[0];
      // A permanent moving a counter onto itself moves nothing (CR 122.5), so it is never one of the permanents the counters come off.
      const fromIds = resolveObjects(state, effect.from, ctx, targets).filter((id) => id !== toId);
      if (toId === undefined || fromIds.length === 0) return done(next);
      return done(
        next,
        [],
        [
          {
            kind: 'counterPick',
            mode: 'move',
            objects: fromIds,
            to: toId,
            left: effect.anyNumber === true ? null : 1,
            removed: 0,
            chosen: null,
            ...(effect.anyNumber === true ? { anyNumber: true as const } : {}),
            ...(effect.counter === undefined ? {} : { counterKind: effect.counter }),
          },
        ],
      );
    }

    case 'addChosenCounters':
      // CR 122.1, 608.2d: the controller picks a kind for each permanent they like (rules/counter-pick.ts).
      return done(
        next,
        [],
        [
          {
            kind: 'counterPick',
            mode: 'add',
            objects: resolveObjects(state, effect.objects, ctx, targets),
            to: null,
            left: null,
            removed: 0,
            chosen: null,
            added: [],
          },
        ],
      );

    case 'removeChosenCounters': {
      // CR 122.1, 608.2d: the controller takes counters off the permanents the selector names, one at a time (rules/counter-pick.ts).
      const from = resolveObjects(state, effect.objects, ctx, targets);
      // "Remove three quest counters from among permanents you control" (Overseer of Vault 76): exactly that many, or none when the permanents have fewer between them.
      if (
        effect.exactly === true &&
        from.reduce(
          (sum, id) => sum + (state.objects[id]?.counters[effect.counter ?? ''] ?? 0),
          0,
        ) < (effect.upTo ?? 0)
      ) {
        return done(next);
      }
      return done(
        next,
        [],
        [
          {
            kind: 'counterPick',
            mode: 'remove',
            objects: from,
            to: null,
            left: effect.upTo ?? null,
            removed: 0,
            chosen: null,
            ...(effect.counter === undefined ? {} : { counterKind: effect.counter }),
            ...(effect.required === true || effect.exactly === true
              ? { required: true as const }
              : {}),
          },
        ],
      );
    }

    case 'removeAllPlayerCounters': {
      const removed: GameEvent[] = [];
      // Mutated Cultist (issue 115, CR 122.1, 608.2c): "for each counter removed this way" counts a player's counters too: poison, energy, experience and rad.
      let total = 0;
      for (const id of resolvePlayers(state, effect.player, ctx, targets)) {
        const seat = getSeat(next, id);
        total += seat.poison + (seat.energy ?? 0) + (seat.experience ?? 0) + (seat.rad ?? 0);
        if (seat.poison > 0) {
          removed.push({ kind: 'poisonChanged', seat: id, from: seat.poison, to: 0 });
        }
        // CR 107.14: the energy counters removed are energy the player lost this turn.
        const lost = loseEnergy(next, id, seat.energy ?? 0);
        removed.push(...lost.events);
        if ((seat.experience ?? 0) > 0) {
          removed.push({
            kind: 'experienceChanged',
            seat: id,
            from: seat.experience ?? 0,
            to: 0,
          });
        }
        const radLost = loseRadCounters(lost.state, id, seat.rad ?? 0);
        removed.push(...radLost.events);
        next = patchSeat(radLost.state, id, { poison: 0, experience: 0 });
      }
      return {
        ...done(next, removed),
        ...(total > 0 ? { thisWay: { countersRemoved: total } } : {}),
      };
    }

    case 'removeAllCounters': {
      // CR 122.1, 122.2 (D-207): each counter of each kind comes off, one event for each kind.
      let cleared: GameState = next;
      const removed: GameEvent[] = [];
      for (const id of resolveObjects(state, effect.objects, ctx, targets)) {
        const obj = cleared.objects[id];
        if (obj?.zone !== 'battlefield') continue;
        // CR 122.1d (Fear of Sleep Paralysis): the kinds that can't be removed stay on the permanent.
        const kept: Record<string, number> = {};
        for (const [counter, count] of Object.entries(obj.counters)) {
          // Coalition Relic (issue 114, CR 122.1): "remove all charge counters": the counters of the other kinds stay.
          const other = effect.counter !== undefined && counter !== effect.counter;
          // Lily Bowen (CR 122.1): "remove all but one +1/+1 counter": that many of the kind stay, whatever the permanent has of it.
          const stays =
            other || counterRemovalLocked(cleared, obj, counter)
              ? count
              : Math.min(count, effect.keep ?? 0);
          if (stays > 0) kept[counter] = stays;
          if (count > stays) {
            removed.push({ kind: 'counterRemoved', object: id, counter, count: count - stays });
          }
        }
        if (Object.keys(obj.counters).length > 0)
          cleared = patchObject(cleared, id, { counters: kept });
      }
      // Nexus Mentality: "for each counter removed this way" counts every counter that came off.
      const total = removed.reduce((n, e) => (e.kind === 'counterRemoved' ? n + e.count : n), 0);
      return {
        ...done(cleared, removed),
        ...(total > 0 ? { thisWay: { countersRemoved: total } } : {}),
      };
    }

    case 'eachPlayerChoosesDestroy':
      // CR 101.4 (issue 105, Druid of Purification): the players choose in turn order starting with the controller (rules/choose-each.ts).
      return done(
        state,
        [],
        [
          {
            kind: 'chooseEach',
            filter: effect.filter,
            seats: seatsInOrder(state, res.controller),
            picked: [],
            chosen: null,
          },
        ],
      );

    case 'eachPlayerChoosesCounter':
      // CR 101.4 (Eye of Doom): the players choose in turn order starting with the active player (rules/choose-each.ts).
      return done(
        state,
        [],
        [
          {
            kind: 'chooseEach',
            filter: effect.filter,
            counter: effect.counter,
            takes: [],
            seats: seatsInOrder(state, state.turn.activeSeat),
            picked: [],
            chosen: null,
          },
        ],
      );

    case 'eachPlayerGainsChosenFromRight':
      // CR 101.4, 608.2d (Inniaz): the controller chooses for each player, in turn order from the controller (rules/choose-each.ts).
      return done(
        state,
        [],
        [
          {
            kind: 'chooseEach',
            filter: effect.filter,
            fromRight: true,
            takes: [],
            seats: seatsInOrder(state, res.controller),
            picked: [],
            chosen: null,
          },
        ],
      );

    case 'eachPlayerChoosesFromNext': {
      // CR 101.4, 608.2d, 613.1b (Order of Succession): from the controller around the table in the chosen direction, the next seats for `left`, the previous ones for `right`.
      // Physical seats (CR 803.1b): a reversed turn order does not change who is to the left.
      const next = effect.direction === 'left' ? playerToLeftOf : playerToRightOf;
      const seats = [res.controller];
      let seat = next(state, res.controller);
      while (seat !== null && !seats.includes(seat)) {
        seats.push(seat);
        seat = next(state, seat);
      }
      return done(
        state,
        [],
        [
          {
            kind: 'chooseEach',
            filter: effect.filter,
            fromRight: true,
            fromNext: effect.direction,
            takes: [],
            seats,
            picked: [],
            chosen: null,
          },
        ],
      );
    }

    case 'lookPayLifeRedraw':
      return done(
        state,
        [],
        [
          {
            kind: 'arrange',
            purpose: 'redraw',
            seat: res.controller,
            count: effect.count,
            life: effect.life,
            arranged: null,
          },
        ],
      );

    case 'exchangePower':
      return runExchangePower(state, effect, ctx, targets);

    case 'shuffleOwnedRevealPut':
      // CR 701.24, 701.20a (Warp World): every permanent a player owns goes into their library, then the rest in stages (rules/shuffle-owned.ts).
      return startShuffleOwned(state, effect, ctx, targets);

    case 'exileThenControllersRevealUntil':
      // CR 701.13, 701.20a, 701.24 (Divergent Transformations): exile the targets, then their controllers replace them (rules/exile-reveal-until.ts).
      return startExileThenReveal(state, effect, ctx, targets);

    case 'shuffleOwnedRevealUntil':
      // CR 701.24, 701.20a (Collision of Realms): the creatures each player owns go into their library, then each who shuffled a nontoken one reveals until a creature (rules/shuffle-owned-until.ts).
      return startShuffleOwnedUntil(state, effect, ctx, targets);

    case 'chooseOnePerOpponentDestroy':
      // CR 608.2d, 701.8 (Ultimate Magic: Meteor): the controller chooses one permanent for each opponent, in turn order (rules/choose-each.ts).
      return done(
        state,
        [],
        [
          {
            kind: 'chooseEach',
            filter: effect.filter,
            perOpponent: true,
            ...(effect.greatest === undefined ? {} : { greatest: effect.greatest }),
            ...(effect.atRandom === true ? { atRandom: true as const } : {}),
            seats: opponentsOf(state, res.controller),
            picked: [],
            chosen: null,
          },
        ],
      );

    case 'controllersMayExile': {
      // CR 608.2d, 101.4 (Disorienting Choice): each permanent of the slot that is still a legal target and on the battlefield is offered to the player who controls it, in turn order from the
      // controller of the effect; the ones they pick are exiled together at the end (rules/choose-each.ts). The permanents are remembered for "the chosen permanents ... still on the battlefield".
      const chosen = resolveObjects(state, effect.objects, ctx, targets).filter(
        (id) => state.objects[id]?.zone === 'battlefield',
      );
      const controllers = new Set(
        chosen.flatMap((id) => {
          const obj = state.objects[id];
          return obj === undefined ? [] : [controllerOf(state, obj)];
        }),
      );
      return {
        ...done(
          state,
          [],
          [
            {
              kind: 'chooseEach',
              filter: {},
              mayExile: chosen,
              seats: seatsInOrder(state, res.controller).filter((seat) => controllers.has(seat)),
              picked: [],
              chosen: null,
            },
          ],
        ),
        thisWay: { chosenPermanents: chosen },
      };
    }

    case 'timeTravel':
      // CR 701.56a: each time is its own pair of choices (rules/time-travel.ts).
      return done(
        state,
        [],
        Array.from({ length: effect.times ?? 1 }, () => ({
          kind: 'timeTravel' as const,
          remove: null,
          chosen: null,
        })),
      );

    case 'changeChosenCounter': {
      const [object] = resolveObjects(state, effect.on, ctx, targets);
      return object === undefined
        ? done(state)
        : done(state, [], [{ kind: 'changeChosenCounter', object, chosen: null }]);
    }

    case 'removeSuspendedTime': {
      const count = amountOf(state, effect.count, ctx, targets);
      return count <= 0
        ? done(state)
        : done(state, [], [{ kind: 'removeSuspendedTime', count, chosen: null }]);
    }

    case 'proliferate':
      // CR 701.34a (D-149): the controller chooses the permanents and players to give counters to (rules/proliferate.ts).
      // "Proliferate X times": each time is its own choice, read once as the effect starts.
      // CR 701.34a, 614.1a, 614.5 (Tekuthal): each `proliferateDouble` replacement of the controller doubles how many times.
      return done(
        state,
        [],
        Array.from(
          {
            length: proliferateTimes(
              state,
              ctx.controller,
              effect.times === undefined ? 1 : amountOf(state, effect.times, ctx, targets),
            ),
          },
          () => ({ kind: 'proliferate' as const, chosen: null, players: [] }),
        ),
      );

    case 'conditional': {
      // CR 608.2c: the condition is read now, as this instruction comes up, after everything
      // before it has happened. The chosen branch runs next, ahead of the rest of the queue.
      const holds = evaluateCondition(state, effect.condition, {
        ...ctx,
        targets,
        ...(res.performed === undefined ? {} : { performed: res.performed }),
        // D-271: "If the result is 1": the die the earlier instruction rolled.
        ...(res.dieResult === undefined ? {} : { dieResult: res.dieResult }),
        ...(res.diceResults === undefined ? {} : { diceResults: res.diceResults }),
        ...(res.clashWon === undefined ? {} : { clashWon: res.clashWon }),
        ...(res.coinFlipWon === undefined ? {} : { coinFlipWon: res.coinFlipWon }),
        ...(res.coinTally === undefined ? {} : { coinTally: res.coinTally }),
      });
      const chosen = holds ? effect.effect : effect.else;
      return chosen === undefined
        ? done(state)
        : done(state, [], [{ kind: 'effect', effect: chosen }]);
    }

    case 'transform':
      // CR 701.27: the other face of a double-faced permanent comes up; it stays the same object.
      return runTransform(state, res, effect, ctx, targets);

    case 'flip':
      // CR 710, 110.5: the permanent becomes flipped; its alternative half applies from now on.
      return runFlip(state, res, effect, ctx, targets);

    case 'becomeCopy':
      // CR 707.2, 613.2a: a layer 1 effect that gives the object the copiable values of another.
      return runBecomeCopy(state, effect, ctx, targets, state.objects[res.object]?.stack?.ability);

    case 'cascade':
      // CR 702.85a: exile until a cheaper nonland card, may cast it free, bottom the rest (rules/cascade.ts).
      return done(state, [], [{ kind: 'cascade', stage: 'start', exiled: [], found: null }]);

    case 'payAnyAmount':
      // D-151: asked how many times to pay, then paid, then the reflexive ability (rules/pay-amount.ts, rules/may-effects.ts).
      return effect.paid === undefined
        ? done(state, [], [{ kind: 'payAmount', seat: res.controller, effect, amount: null }])
        : runPaidReflexive(state, res, effect);

    case 'payTogether':
      // Join forces: every player is asked in turn and pays, then `after` runs with the total as X (rules/pay-together.ts).
      return done(
        state,
        [],
        [
          {
            kind: 'payTogether',
            effect,
            // Starting with the controller, in turn order; a player who has left pays nothing (CR 800.4a).
            payers: seatsInOrder(state, res.controller).filter((s) => !getSeat(state, s).hasLost),
            total: 0,
            amount: null,
          },
        ],
      );

    case 'behold':
      // CR 701.4 (D-151): reveal a card from the hand or choose a permanent that matches (rules/behold.ts).
      return done(
        state,
        [],
        [{ kind: 'behold', seat: res.controller, filter: effect.filter, chosen: null }],
      );

    case 'ownerPutsOnLibrary':
      // CR 108.3, 401.4: the owner of each permanent chooses the top or the bottom of their library (rules/owner-library-choice.ts).
      return runOwnerLibraryChoice(
        state,
        resolveObjects(state, effect.objects, ctx, targets),
        effect.nth,
      );

    case 'explore':
      // CR 701.44 (issue 81): the permanents explore one at a time (rules/explore.ts).
      return runExplore(state, resolveObjects(state, effect.objects, ctx, targets), effect);

    case 'revealTop':
      // CR 701.20 (D-151): reveal the top card, and put it onto the battlefield if it matches (rules/reveal-top.ts).
      return runRevealTop(state, res, effect, ctx, targets);

    case 'replaceEnchant':
      // CR 613.1f, 702.5a: "it loses \"enchant ...\" and gains \"enchant ...\"" (rules/replace-enchant.ts).
      return runReplaceEnchant(state, effect, ctx, targets);

    case 'becomeAura':
      // CR 303.4, 613.1d, 613.1f: "it becomes an Aura with \"enchant ...\"" (rules/become-aura.ts).
      return runBecomeAura(state, effect, ctx, targets);

    case 'revealTopBranches':
      // CR 701.20a, 608.2c: reveal the top card once and do each branch it matches (rules/reveal-top-branches.ts).
      return runRevealTopBranches(state, res, effect, ctx, targets);

    case 'revealTopCard':
      // CR 701.20a, 400.7j: reveal the top card; it is `moved` for the effects after it (rules/reveal-top-card.ts).
      return runRevealTopCard(state, effect, ctx, targets);

    case 'endTheTurn': {
      // CR 724.1 (Time Stop): rules/end-turn.ts.
      const ending = beginEndingTurn(state, ctx.controller, ctx.source);
      return {
        ...done(ending.state, [], moveInstructions(ending.stackToExile, 'exile')),
        performed: 1,
      };
    }

    case 'endCombatPhase': {
      // CR 724.2 (Merciful Mandate): rules/end-combat-phase.ts.
      const ending = beginEndingCombat(state, ctx.controller, ctx.source);
      if (ending === null) return done(state);
      return {
        ...done(ending.state, [], moveInstructions(ending.stackToExile, 'exile')),
        performed: 1,
      };
    }

    case 'shareKeywords':
      // CR 702.9, 611.2a: each creature gains the keywords one of them has (rules/share-keywords.ts).
      return runShareKeywords(state, effect, ctx, targets);

    case 'revealTopDuel':
      // CR 701.20a, 119.3: two players reveal, lose life equal to the other's card, and take their card (rules/reveal-top-duel.ts).
      return runRevealTopDuel(state, res, effect, ctx, targets);

    case 'revealTopPayLife':
      // CR 701.20a, 119.4: for each player, reveal, that player may pay life equal to the mana value (exile) or the card goes to the hand (rules/reveal-pay-life.ts).
      return runRevealTopPayLife(state, effect, ctx, targets);

    case 'revealTopAnyOpponentMay':
      // CR 701.20a, 101.4, 608.2d (Sin Prodder): reveal, the opponents in turn order may have the card put into the graveyard for damage, else it goes to the hand (rules/any-opponent-may.ts).
      return runRevealTopAnyOpponentMay(state, res);

    case 'exileUntilCast':
      // CR 701.57 (D-151): Discover and "exile until you exile a nonland card; you may cast it, else put it into your hand".
      return done(
        state,
        [],
        [
          {
            kind: 'cascade',
            stage: 'start',
            exiled: [],
            found: null,
            variant: {
              ...(effect.foundAtMost === undefined
                ? {}
                : { foundAtMost: amountOf(state, effect.foundAtMost, ctx, targets) }),
              ...(effect.castAtMost === undefined
                ? {}
                : { castAtMost: amountOf(state, effect.castAtMost, ctx, targets) }),
              ...(effect.foundBelow === undefined
                ? {}
                : { foundBelow: amountOf(state, effect.foundBelow, ctx, targets) }),
              ...(effect.filter === undefined ? {} : { filter: effect.filter }),
              rest: effect.rest,
              ...(effect.notCast === undefined ? {} : { notCast: effect.notCast }),
            },
          },
        ],
      );

    case 'revealTopCast':
      // CR 701.20a, 608.2g: reveal the top card, may cast it without paying its mana cost when its mana value is less than the limit, else put it into the hand.
      return done(
        state,
        [],
        [
          {
            kind: 'cascade',
            stage: 'start',
            exiled: [],
            found: null,
            variant: {
              rest: 'stayExiled',
              revealTop: {
                ...(effect.manaValueBelow === undefined
                  ? {}
                  : { below: amountOf(state, effect.manaValueBelow, ctx, targets) }),
                ...(effect.ifMatches === undefined ? {} : { matches: effect.ifMatches }),
                ...(effect.otherwiseTo === 'bottom' ? { bottom: true as const } : {}),
                ...(effect.otherwiseTo === 'draw' ? { draw: true as const } : {}),
                ...(effect.otherwiseTo === 'stay' ? { stay: true as const } : {}),
                ...(effect.manaValueEquals === undefined
                  ? {}
                  : { equals: amountOf(state, effect.manaValueEquals, ctx, targets) }),
                ...(effect.manaValueAtMost === undefined
                  ? {}
                  : { atMost: amountOf(state, effect.manaValueAtMost, ctx, targets) }),
                ...(effect.landEntersTapped === true ? { landTapped: true as const } : {}),
              },
            },
          },
        ],
      );

    case 'unearth': {
      // CR 702.84a (D-124): "Return this card from your graveyard to the battlefield." The card is the source of
      // the ability; if it is no longer that object in a graveyard (it left: CR 400.7) there is nothing to
      // return, and the ability does nothing. It enters under its owner's control, which is the activator's.
      const card = state.objects[res.source];
      if (card === undefined || card.zone !== 'graveyard') return done(state);
      return moving(state, [
        {
          kind: 'move',
          object: card.id,
          to: 'battlefield',
          position: 'top',
          tapped: false,
          commanderChoice: null,
          controller: 'you',
          alt: 'unearth',
        },
      ]);
    }

    case 'encore': {
      // CR 702.141a (D-185): "For each opponent, create a token that's a copy of this card ...". The card was exiled as the cost, so it is read
      // from its last-known information in the graveyard (CR 113.7a); a card that is not known has nothing to copy.
      const original = objectOrLki(state, res.source);
      if (original === null) return done(state);
      const values = valuesToCopy(state, original);
      const prepareOf = prepareCardOf(state, original); // CR 722.2b (D-225)
      const definition = {
        ...values.characteristics,
        abilities: values.abilities,
        ...(prepareOf === null ? {} : { prepareOf }),
        ...layoutParts(values),
      };
      const opponents = resolvePlayers(state, { kind: 'eachOpponent' }, ctx, targets);
      return {
        ...done(
          state,
          [],
          opponents.map((opponent) => ({
            kind: 'enterToken' as const,
            seat: res.controller,
            definition,
            chosen: null,
            encoreFor: opponent,
          })),
        ),
        lastMoved: [],
      };
    }

    case 'regenerate':
      // CR 701.19a: a regeneration shield for each permanent named (`rules/regenerate.ts`).
      return runRegenerate(state, effect, ctx, targets);

    case 'preventDamage':
      // CR 615: a prevention shield, read where damage is dealt (`rules/prevention.ts`).
      return runPreventDamage(state, effect, ctx, targets);

    case 'redirectDamageTo':
      // CR 614.9 (Gideon's Sacrifice): a redirection effect until end of turn (`rules/redirect-effect.ts`).
      return runRedirectDamageTo(state, effect, ctx, targets);

    case 'grantPlayerHexproof':
      // CR 702.11b, 611.2 (Hylda group 3): the players have hexproof until end of turn (`rules/player-hexproof.ts`).
      return runGrantPlayerHexproof(state, effect, ctx, targets);

    case 'grantCastAsThoughFlash':
      // CR 601.3b (Alchemist's Refuge): the players may cast spells as though they had flash until end of turn (`rules/player-flash.ts`).
      return runGrantCastAsThoughFlash(state, effect, ctx, targets);

    case 'grantInstantSpeedLoyalty':
      // CR 606.3 (Jace's Machinations): the players may activate loyalty abilities of the planeswalkers at instant speed until end of turn (`rules/instant-loyalty.ts`).
      return runGrantInstantSpeedLoyalty(state, effect, ctx, targets);

    case 'grantPlayFromLibraryTop':
      // CR 401.5, 305.1, 601.3, 118.9 (Gwenom, Remorseless): the players may look at and play the top card of their library until end of turn (`rules/library-top-grant.ts`).
      return runGrantPlayFromLibraryTop(state, effect, ctx, targets);

    case 'grantEntersWithCounters':
      // CR 614.1c, 614.12 (rules/enters-group.ts): the creatures the controller's permanents enter with extra counters until the duration ends.
      return runGrantEntersWithCounters(state, effect, ctx.controller);

    case 'grantPlayerManaAbility':
      // CR 605.1a, 118.3 (Channel): the players have a mana ability of their own until end of turn (`rules/player-mana.ts`).
      return runGrantPlayerManaAbility(state, effect, ctx, targets);

    case 'attackRandomOpponent':
      // CR 508.1d, 701.26a: an opponent at random that was not attacked in the last combat must be attacked this combat, or the creature is tapped (`rules/attack-random-opponent.ts`).
      return runAttackRandomOpponent(state, effect, ctx.source, res.controller);

    case 'goad':
      // CR 701.15a-d (D-639): the creatures are goaded until the controller's next turn (`rules/goad.ts`).
      return runGoad(state, effect, ctx, targets);

    case 'heldByCounter':
      // CR 611.2b (Immortal Obligation): goaded and barred from attacking and blocking for as long as the creature has the counter (`rules/held-by-counter.ts`).
      return runHeldByCounter(state, effect, ctx, targets);

    case 'suspect':
      // CR 701.60a-d: the creatures become suspected, which gives them menace and "can't block" (`rules/suspect.ts`).
      return runSuspect(state, effect, ctx, targets);
    case 'endGoad':
      // CR 701.15a (issue 128): the goads of the game on the creatures end (`rules/goad.ts`).
      return runEndGoad(state, effect, ctx, targets);

    case 'removeFromCombat':
      // CR 506.4: the creatures are taken out of the combat in progress (`rules/remove-from-combat.ts`).
      return runRemoveFromCombat(state, effect, ctx, targets);

    case 'grantPlayerProtectionEverything':
    case 'preventPlayerLifeTotalChange':
      return runPlayerLock(state, effect, ctx, targets);

    case 'grantPlayerProtectionFromChosenPlayer':
      // CR 702.16k (Guardian Archon): protection from the player the source chose secretly (`rules/player-lock.ts`).
      return runPlayerProtectionFromChosen(state, effect, ctx, targets);

    case 'grantProtectionFromPlayer':
      // CR 702.16k (Eon Frolicker): protection from the player a selector names, for the players and permanents named (`rules/protection-from-player.ts`).
      return runProtectionFromPlayer(state, effect, ctx, targets);

    case 'grantPlayerProtectionFromChosenColor':
      // CR 702.16, 608.2d (Seht's Tiger): protection from the color a `chooseColor` of this resolution chose (`rules/player-lock.ts`).
      return runPlayerProtectionFromChosenColor(state, effect, ctx, targets);

    case 'playerCantLose':
      // CR 101.2, 611.2a (Everybody Lives!): the players can't lose life, lose or win this turn (`rules/player-lock.ts`).
      return runPlayerCantLose(state, effect, ctx, targets);

    case 'playerDamageLifeFloor':
      // CR 614.1a, 120.3a, 611.2a (Angel's Grace): damage takes these players' life totals to 1 at the lowest this turn (`rules/damage.ts`).
      return runPlayerDamageLifeFloor(state, effect, ctx, targets);

    case 'playerKeepsUnspentMana':
      // CR 500.5, 106.4, 611.2a (The Last Agni Kai): read by `emptyManaPools` (`rules/mana-engine.ts`).
      return runPlayerKeepsUnspentMana(state, effect, ctx, targets);

    case 'playerCantGainLife':
      // CR 119.7, 611.2a: the players can't gain life until end of turn (`rules/player-lock.ts`).
      return runPlayerCantGainLife(state, effect, ctx, targets);

    case 'playerCantCastSpells':
      // CR 101.2, 611.2a: the players can't cast spells until end of turn (`rules/player-lock.ts`).
      return runPlayerCantCast(state, effect, ctx, targets);

    case 'requireAttack':
      // CR 508.1d, 611.2c (D-179): a requirement on a group of creatures, read when attackers are declared.
      return runRequireAttack(state, effect, ctx);

    case 'attackOnlyNearestOpponent':
      // CR 508.1a, 611.2a (Teyo, Geometric Tactician): a restriction on every creature, read when attackers are declared.
      return runAttackOnlyNearest(state, effect, ctx);

    case 'limitBlockers':
      return runLimitBlockers(state, effect, ctx, targets);
    case 'requireBlockOf':
      return runRequireBlockOf(state, effect, ctx, targets);
    case 'blockTaxThisTurn':
      // CR 509.1d, 611.2c (War Cadence): a tax on every blocker declared for the rest of the turn, read when blockers are declared.
      return runBlockTaxThisTurn(state, effect, ctx, targets);
    case 'rememberDirection': {
      // Mystic Barrier (CR 101.4, 607.2a): the permanent remembers the direction its controller chose; a permanent that left the battlefield remembers nothing (CR 400.7).
      const self = res.source === null ? undefined : state.objects[res.source];
      if (self === undefined || self.zone !== 'battlefield') return done(state);
      return done(
        patchObject(state, self.id, { chosen: { ...self.chosen, direction: effect.direction } }),
      );
    }

    case 'creaturesCantAttackYou':
      // CR 508.1a, 611.2a, 611.2c: a restriction on a group of creatures, read when attackers are declared.
      return runCreaturesCantAttackYou(state, effect, ctx, targets);

    case 'restrictGroup':
      // CR 609.4, 611.2c: a rule change on a group of creatures, read where the rule acts (attackers declared, combat damage assigned).
      return runRestrictGroup(state, effect, ctx);

    case 'villainousChoice':
      // CR 701.55 (rules/villainous.ts).
      return runVillainousChoice(state, effect, ctx, targets);

    case 'choosePlayer':
      // CR 608.2d (The Black Gate): the controller chooses a player with the most life; the answer is what "that player" means for the rest of the resolution.
      return done(
        state,
        [],
        [
          {
            kind: 'choosePlayer',
            among: effect.among,
            ...(effect.random === true ? { random: true as const } : {}),
            ...(effect.secret === true ? { secret: true as const } : {}),
            ...(effect.moreThanYou === undefined ? {} : { moreThanYou: effect.moreThanYou }),
            ...(effect.remember === true ? { remember: true as const } : {}),
            chosen: null,
          },
        ],
      );

    case 'dealDamageToChosenPlayerOrPlaneswalker': {
      // CR 120.2, 608.2d (Vial Smasher the Fierce): the player an earlier choice named, or a planeswalker they control, as the controller chooses now.
      const chosen = res.chosenPlayer;
      if (chosen === undefined || getSeat(state, chosen).hasLost) return done(state);
      const amount = amountOf(state, effect.amount, ctx, targets);
      if (amount <= 0) return done(state);
      const toPlayer: Effect = { kind: 'dealDamage', amount, to: { kind: 'chosenPlayer' } };
      const walkers = objectsInZone(state, 'battlefield').filter((id) => {
        const obj = state.objects[id];
        return (
          obj !== undefined &&
          controllerOf(state, obj) === chosen &&
          derive(state, obj).types.includes('planeswalker')
        );
      });
      if (walkers.length === 0) return done(state, [], [{ kind: 'effect', effect: toPlayer }]);
      const names = walkers.map((id) => sourceInfo(state, id)?.name ?? String(id));
      const options = [
        { label: `Player ${chosen + 1}`, effect: toPlayer },
        ...walkers.map((id, i) => ({
          label:
            names.filter((n) => n === names[i]).length > 1
              ? `${names[i]} (${id})`
              : (names[i] ?? String(id)),
          effect: {
            kind: 'dealDamage' as const,
            amount,
            to: { kind: 'boundObjects' as const, ids: [id] },
          },
        })),
      ];
      return done(state, [], [{ kind: 'chooseOne', options, chosen: null }]);
    }

    case 'cantBeBlockedByPlayer':
      // CR 509.1b, 611.2a (The Black Gate): the creatures named can't be blocked by creatures a player controls this turn.
      return runCantBeBlockedByPlayer(state, effect, ctx, targets);

    case 'youCantAttackPlayers':
      // CR 508.1a, 611.2a (Call for Aid): the controller can't attack the players named with any creature this turn.
      return runYouCantAttackPlayers(state, effect, ctx, targets);

    case 'youCantSacrifice':
      // CR 701.21a, 101.2, 611.2a (Call for Aid): the controller can't sacrifice the permanents named this turn.
      return runYouCantSacrifice(state, effect, ctx, targets);

    case 'cantAttackPlaneswalkers':
      // CR 508.1a, 611.2a (issue 81): the creatures named can't attack the controller's planeswalkers of a subtype this turn.
      return runCantAttackPlaneswalkers(state, effect, ctx, targets);

    case 'requireAttackSource':
      // CR 508.1d, 611.2c: creatures of the named player attack this permanent if able, during that player's next turn.
      return runRequireAttackSource(state, effect, ctx, targets);

    case 'requireObjectsAttackSource':
      // CR 508.1d, 611.2c: the creatures named attack this permanent if able, during their controller's next turn.
      return runRequireObjectsAttackSource(state, effect, ctx, targets);

    case 'requireObjectsAttackPlayer':
      // CR 508.1d, 611.2a: the creatures named attack that player in every combat through the end of the controller's next turn.
      return runRequireObjectsAttackPlayer(state, effect, ctx, targets);

    case 'doubleTokens':
      // CR 614.1a, 614.5 (issue 101): "until end of turn, if one or more tokens would be created under your control, twice that many are created instead".
      return runDoubleTokens(state, effect, ctx);

    case 'redirectOpponentTokens':
      // CR 614.1a, 111.2 (Crafty Cutpurse): "each token that would be created under an opponent's control this turn is created under your control instead".
      return runRedirectOpponentTokens(state, ctx);

    case 'permanentsEnterTapped':
      // CR 614.1c, 614.12 (D-519): "creatures your opponents control enter tapped", read as a permanent enters.
      return runEntersTappedGroup(state, effect, ctx);

    case 'gainControl':
      // CR 613.1b, 611.2 (D-189): a layer 2 effect (`rules/control-effects.ts`).
      return runGainControl(state, effect, ctx, targets);

    case 'returnControlToOwners':
      // CR 613.1b, 611.2a (D-628): one layer 2 effect for each owner (`rules/control-effects.ts`).
      return runReturnControl(state, effect, ctx, targets);

    case 'flickerWithAuras':
      // CR 603.7c, 303.4f (Flickerform): exile the permanent with its Auras, then one delayed ability to return them (`rules/flicker-auras.ts`).
      return runFlickerWithAuras(state, res, effect, ctx, targets);

    case 'adapt':
      return runAdapt(state, res, effect, targets, flow);

    case 'adaptAsThoughFresh': {
      const objects = resolveObjects(state, effect.objects, ctx, targets).filter(
        (id) => state.objects[id]?.zone === 'battlefield',
      );
      if (objects.length === 0) return done(state);
      const [timestamp, stamped] = allocateTimestamp(state);
      return done({
        ...stamped,
        continuousEffects: [
          ...stamped.continuousEffects,
          {
            id: `ce${timestamp}`,
            timestamp,
            objects,
            until: 'endOfTurn',
            change: { kind: 'adaptAsThoughFresh' },
          },
        ],
      });
    }

    case 'exchangeControl':
      // CR 701.12a, 701.12b (Galadriel group 3): two layer 2 effects made together, or nothing (`rules/control-effects.ts`).
      return runExchangeControl(state, effect, ctx, targets);

    case 'blockSameSector':
      // Space Beleren: until end of turn a creature in a sector can be blocked only by creatures in the same sector (`rules/combat-legality.ts`).
      return runBlockSameSector(state, ctx);

    case 'exchangeTextBoxes':
      // CR 612.5, 613.1c (Exchange of Words): two layer 3 effects made together (`rules/text-exchange.ts`).
      return runExchangeTextBoxes(state, effect, ctx, targets);

    case 'rotateControl':
      // CR 613.1b, 101.4 (Aminatou, the Fateshifter): control passes one seat around the table, all at once (`rules/control-effects.ts`).
      return runRotateControl(state, effect, ctx, targets);

    case 'exchangeControlOfAll':
      // CR 701.12a, 613.1b: the two groups change hands together (`rules/control-effects.ts`).
      return runExchangeControlOfAll(state, effect, ctx, targets);

    case 'removeCounters': {
      // CR 122.1 (Galadriel group 3): the permanent loses up to that many counters of the kind; one event for the number that came off.
      const wanted = amountOf(state, effect.count, ctx, targets);
      if (wanted <= 0) return done(state);
      let anyRemoved = false;
      let total = 0;
      for (const id of resolveObjects(state, effect.objects, ctx, targets)) {
        const obj = next.objects[id];
        // CR 122.1: counters stay on a permanent and on a card in exile (a suspended card's time counters, CR 702.62b).
        if (obj?.zone !== 'battlefield' && obj?.zone !== 'exile') continue;
        // CR 122.1d (Fear of Sleep Paralysis): a counter that can't be removed stays.
        if (counterRemovalLocked(next, obj, effect.counter)) continue;
        const had = obj.counters[effect.counter] ?? 0;
        const removed = Math.min(had, wanted);
        if (removed <= 0) continue;
        anyRemoved = true;
        total += removed;
        const left = had - removed;
        const { [effect.counter]: _gone, ...rest } = obj.counters;
        next = patchObject(next, id, {
          counters: left > 0 ? { ...obj.counters, [effect.counter]: left } : rest,
        });
        events.push({
          kind: 'counterRemoved',
          object: id,
          counter: effect.counter,
          count: removed,
        });
      }
      // CR 608.2c: removing a counter is something done, which "if you do" reads.
      // "Exile that many cards" (Chandra, Legacy of Fire; CR 608.2c): the counters really removed are what `thisWay` `countersRemoved` reads.
      return {
        ...done(next, events),
        performed: anyRemoved ? 1 : 0,
        ...(total > 0 ? { thisWay: { countersRemoved: total } } : {}),
      };
    }

    case 'modifyPt':
    case 'setPt':
    case 'switchPt':
    case 'loseAllAbilities':
    case 'loseHexproofShroud':
    case 'loseKeywordEffect':
    case 'setTypes':
    case 'setColors':
    case 'changeText':
    case 'grantAbility':
    case 'grantKeyword':
    case 'restrict':
      // CR 305.7, 608.2d (Tideshaper Mystic): "becomes the basic land type of your choice": the type `chooseCreatureType` chose earlier in this resolution is fixed into the effect (CR 611.2c).
      if (effect.kind === 'setTypes' && effect.chosenBasicLandType === true) {
        const type = ctx.sourceChosen?.creatureType;
        if (type === undefined || !(type in BASIC_LAND_TYPES)) return done(state);
        const { chosenBasicLandType: _chosen, ...fixed } = effect;
        return runContinuous(state, { ...fixed, subtypes: [type] }, ctx, targets);
      }
      // CR 205.3m, 608.2d (Mistform Stalker): "becomes the creature type of your choice": the type `chooseCreatureType` chose earlier in this resolution is fixed into the effect (CR 611.2c).
      if (effect.kind === 'setTypes' && effect.chosenCreatureType === true) {
        const type = ctx.sourceChosen?.creatureType;
        if (type === undefined) return done(state);
        const { chosenCreatureType: _chosen, ...fixed } = effect;
        return runContinuous(state, { ...fixed, subtypes: [type] }, ctx, targets);
      }
      // CR 105.1, 608.2d: "becomes the color of your choice": the color `chooseColor` chose earlier in this resolution is fixed into the effect (CR 611.2c).
      if (effect.kind === 'setColors' && effect.chosenColor === true) {
        const color = ctx.sourceChosen?.color;
        if (color === undefined) return done(state);
        const { chosenColor: _chosen, ...fixed } = effect;
        return runContinuous(state, { ...fixed, colors: [color] }, ctx, targets);
      }
      // Skrelv (CR 608.2d): "hexproof from that color" and "can't be blocked by creatures of that color": the color `chooseColor` chose is fixed into the effect (CR 611.2c).
      if (
        effect.kind === 'grantKeyword' &&
        effect.keyword.kind === 'hexproofFrom' &&
        effect.keyword.chosenColor === true
      ) {
        const color = ctx.sourceChosen?.color;
        if (color === undefined) return done(state);
        return runContinuous(
          state,
          { ...effect, keyword: { kind: 'hexproofFrom', colors: [color] } },
          ctx,
          targets,
        );
      }
      if (
        effect.kind === 'restrict' &&
        effect.blockers?.chosenColor === true &&
        ctx.sourceChosen?.color !== undefined
      ) {
        const { chosenColor: _chosen, ...blockers } = effect.blockers;
        return runContinuous(
          state,
          { ...effect, blockers: { ...blockers, colors: [ctx.sourceChosen.color] } },
          ctx,
          targets,
        );
      }
      // CR 702.16k (Guardian Archon): "gains protection from the chosen player" is protection from the player the source chose secretly, read as the effect resolves.
      if (
        effect.kind === 'grantKeyword' &&
        effect.keyword.kind === 'protection' &&
        effect.keyword.from === 'chosenPlayer'
      ) {
        const chosen = secretChoiceOf(state, ctx.source)?.player;
        if (chosen === undefined) return done(state);
        return runContinuous(
          state,
          { ...effect, keyword: { kind: 'protection', from: 'player', player: chosen } },
          ctx,
          targets,
        );
      }
      // D-451 (CR 702.16, 608.2d): "gains protection from the color of your choice": the controller chooses the color first (rules/protection-choice.ts).
      if (givesProtectionOfChoice(effect)) {
        return done(state, [], [{ kind: 'protectionColor', effect, chosen: null }]);
      }
      // D-514 (CR 702.16a, 608.2d): "gains protection from the card type of your choice": the same, with a card type.
      if (givesProtectionOfCardTypeChoice(effect)) {
        return done(state, [], [{ kind: 'protectionCardType', effect, chosen: null }]);
      }
      // CR 611.2, 613: "gets +N/+N until end of turn", "loses all abilities", "becomes a Frog" and
      // the rest are continuous effects in the game state, applied by `derive` in their layers.
      if (effect.kind === 'setTypes' && effect.remember === true) {
        // CR 608.2c (Rise and Shine): the objects are read once, before the change, and are what "that became a creature this way" means.
        const remembered = resolveObjects(state, effect.objects, ctx, targets).filter(
          (id) => state.objects[id]?.zone === 'battlefield',
        );
        return { ...runContinuous(state, effect, ctx, targets), lastMoved: remembered };
      }
      return runContinuous(state, effect, ctx, targets);

    default: {
      const unreachable: never = effect;
      return unreachable;
    }
  }
}

/** An effect with each `thisWay` amount in it replaced by the number the effects before it counted (CR 603.7c: a delayed ability is about what happened as it was created). */
function bindThisWay<T>(value: T, counts: ThisWayCounts | undefined): T {
  if (Array.isArray(value)) return value.map((item) => bindThisWay(item, counts)) as T;
  if (typeof value !== 'object' || value === null) return value;
  const record = value as Record<string, unknown>;
  if (record.kind === 'thisWay' && typeof record.what === 'string') {
    return (counts?.[record.what as keyof ThisWayCounts] ?? 0) as T;
  }
  return Object.fromEntries(
    Object.entries(record).map(([key, item]) => [key, bindThisWay(item, counts)]),
  ) as T;
}

/**
 * The countered spells that go to the top or the bottom of their owner's library (CR 701.6a, 614.1a, 401.4): a choice for each card; a copy or an ability has no card and
 * is countered as usual.
 */
function counterToLibraryChoice(
  state: GameState,
  events: GameEvent[],
  ids: readonly ObjectId[],
): StepOutcome {
  const cards = ids.filter((id) => (state.objects[id]?.card ?? null) !== null);
  const others = ids.filter((id) => !cards.includes(id));
  const choices = cards.map((id): Instruction => {
    const objects = { kind: 'boundObjects' as const, ids: [id], zone: 'stack' as const };
    const move = (position: 'top' | 'bottom'): Effect => ({
      kind: 'moveToZone',
      objects,
      to: 'library',
      position,
    });
    return {
      kind: 'effect',
      effect: {
        kind: 'chooseOne',
        options: [
          { label: "on the bottom of its owner's library", effect: move('bottom') },
          { label: "on top of its owner's library", effect: move('top') },
        ],
      },
    };
  });
  return done(state, events, [...moveInstructions(others, 'graveyard'), ...choices]);
}

/**
 * "A card with a different name than that spell" (Tibalt's Trickery; CR 201.2, 608.2h): the name of the object the filter names, as it is or (countered, it left the stack) as it last
 * was, written into the filter as `notNamed`. An object that is not found keeps the filter as it is, which matches nothing.
 */
function withOtherName(
  state: GameState,
  filter: ObjectFilter,
  ctx: SelectContext,
  targets: readonly ChosenTarget[],
): ObjectFilter {
  if (filter.differentNameFrom === undefined) return filter;
  const { differentNameFrom, ...rest } = filter;
  const [ref] = resolveObjects(state, differentNameFrom, ctx, targets);
  const named = ref === undefined ? undefined : objectOrLki(state, ref);
  if (named === undefined || named === null) return filter;
  return { ...rest, notNamed: derive(state, named).name };
}
