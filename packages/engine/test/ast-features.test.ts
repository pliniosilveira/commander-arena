// Feature references (D-068): `<dimension>:<value>` names what the engine runs, for the parser's
// "recognised but not runnable" diagnostics. Nothing may be claimed that SUPPORTED_FEATURES lacks.
import { describe, expect, test } from 'vitest';
import {
  FEATURE_VALUES,
  type FeatureRef,
  isFeatureSupported,
  isKnownFeature,
  SUPPORTED_FEATURES,
  splitFeatureRef,
} from '../src/ast/features';

describe('the dimensions', () => {
  test('every supported value is a value its dimension could hold', () => {
    const lists: Record<keyof typeof FEATURE_VALUES, readonly string[]> = {
      ability: SUPPORTED_FEATURES.abilityKinds,
      effect: SUPPORTED_FEATURES.effectKinds,
      trigger: SUPPORTED_FEATURES.triggerKinds,
      keyword: SUPPORTED_FEATURES.keywordKinds,
      replacement: SUPPORTED_FEATURES.replacementKinds,
      cost: SUPPORTED_FEATURES.costKinds,
      manaCost: SUPPORTED_FEATURES.manaAbilityCostKinds,
      manaProduction: SUPPORTED_FEATURES.manaProductionKinds,
      manaAlso: SUPPORTED_FEATURES.manaAbilityAlsoKinds,
      selector: SUPPORTED_FEATURES.selectorKinds,
      condition: SUPPORTED_FEATURES.conditionKinds,
      duration: SUPPORTED_FEATURES.durationKinds,
      static: SUPPORTED_FEATURES.staticKinds,
      staticSubject: SUPPORTED_FEATURES.staticSubjectKinds,
      token: SUPPORTED_FEATURES.tokenKinds,
      amount: SUPPORTED_FEATURES.amountKinds,
      searchDestination: SUPPORTED_FEATURES.searchDestinationKinds,
      castAlternative: SUPPORTED_FEATURES.castAlternatives,
    };
    for (const [dimension, supported] of Object.entries(lists)) {
      const known = FEATURE_VALUES[dimension as keyof typeof FEATURE_VALUES];
      for (const value of supported) {
        expect(known, `${dimension}:${value}`).toContain(value);
      }
    }
  });

  test('the predefined tokens the engine runs are also token kinds', () => {
    for (const preset of SUPPORTED_FEATURES.tokenPresets) {
      expect(SUPPORTED_FEATURES.tokenKinds).toContain(preset);
    }
  });

  test('what the engine does not run yet is empty, not guessed', () => {
    // The costs and durations the engine pays and ends (scenario-xx-activated-*, -pump-*).
    expect(SUPPORTED_FEATURES.costKinds).toEqual([
      'tap',
      // CR 107.6: the untap symbol {Q}.
      'untap',
      // CR 701.3d, 118.3 (Sunforger): "Unattach this Equipment".
      'unattachThis',
      'mana',
      'payLife',
      'payXLife',
      // D-386: "Discard X cards" as an additional cost to cast a spell.
      'discardX',
      // D-575: an optional exile of any number of cards from hand as a spell cost.
      'exileFromHand',
      'exileAnyFromGraveyard',
      'sacrifice',
      'removeCounters',
      'removeAllCounters',
      // CR 602.2b, 706.1: a die rolled as a cost (Clay Golem); the effect reads its result.
      'rollDie',
      'discardThis',
      'revealThis',
      'revealChosenPlayer',
      'discard',
      'tapCreatures',
      'tapPermanents',
      // D-407: "Blight 1" as the cost of an activated ability.
      'blight',
      // CR 118.8: "you may waterbend {6}", the optional additional cost of a spell.
      'waterbend',
      'collectEvidence',
      'removeCountersReduction',
      'untapPermanents',
      // D-139: "Put a page counter on this artifact", "Return an artifact you control to its owner's hand".
      'putCounters',
      'returnToHand',
      // Primordial Mist: "Exile a face-down permanent you control face up".
      'exilePermanent',
      // D-185: "Exile this card from your graveyard" (the cost of Encore).
      'exileThis',
      // D-229: "Mill a card" as the cost of an ordinary ability.
      'mill',
      // D-232: "Exile two creature cards from your graveyard" as the cost of an activated ability.
      'exileFromGraveyard',
      // CR 118.3, 602.2b (Jhoira of the Ghitu): "Exile a nonland card from your hand".
      'exileHandCards',
      'putLinkedExileInGraveyard',
      'putOpponentExileInGraveyard',
      // D-200: the loyalty symbol of a loyalty ability.
      'loyalty',
      // D-209: "{E}{E}", paid in an `unlessPays`; issue 105: and as the cost of an activated ability.
      'energy',
      // Issue 105: "an amount of {E} equal to ...", the cost of a `mayPay`.
      'energyAmount',
    ]);
    expect(SUPPORTED_FEATURES.durationKinds).toEqual([
      'untilEndOfTurn',
      'untilYourNextTurn',
      // CR 611.2a (Hildibrand Manderville): `mayCast.duration`, "until the end of your next turn".
      'untilEndOfNextTurn',
      'whileHasCounter',
      'forAsLongAsYouControlThis',
      // D-207: "for as long as this Saga remains on the battlefield".
      'forAsLongAsThisRemains',
      // Immovable Rod (CR 611.2b): "for as long as this artifact remains tapped".
      'forAsLongAsThisRemainsTapped',
      // Zygon Infiltrator (CR 611.2b): "for as long as that creature remains tapped", `becomeCopy.duration`.
      'whileCopiedRemainsTapped',
      // D-517: "doesn't untap during its controller's next untap step".
      'untilNextUntapStep',
      'thisCombat',
      'untilEndOfCombat',
      'untilItsControllersNextCombat',
    ]);
    // Only what the interpreter runs: replacement and `conditional` conditions, and "was kicked".
    expect(SUPPORTED_FEATURES.conditionKinds).toEqual([
      'controlsAtLeast',
      'opponentsAtLeast',
      'playersLostAtLeast',
      // D-599: corrupted checks an opponent's poison counters.
      'opponentPoisonAtLeast',
      // Guul Draz Specter (CR 402.1): an opponent's hand.
      'opponentCardsInHand',
      'kicked',
      // Issue 244: "If you cast this spell during your main phase".
      'castInOwnMainPhase',
      // Issue 233: "If X is 5 or more".
      'xAtLeast',
      'replicated',
      'casualtyPaid',
      'conspirePaid',
      // CR 118.8, 701.68a: "if this spell's additional cost was paid" (the optional blight).
      'additionalCostPaid',
      // Orator of Ojutai: a card revealed or a permanent controlled as the spell was cast.
      'revealedOrControlledAsCast',
      'sacrificedAsCost',
      'controlCommander',
      'sourceHasCounter',
      'sourceHasAnyCounter',
      'subjectGreaterPt',
      'subjectControllerHasMore',
      // Auntie Ool, Massacre Girl, Lasting Tarfire.
      'subjectControlledByYou',
      'subjectHadToAttack',
      'subjectEnlisted',
      'subjectMatches',
      'subjectStat',
      'subjectGreaterThanEach',
      'counterPutOnThisThisTurn',
      'subjectPowerLessThanThis',
      'subjectSharesNameWith',
      'putCountersThisTurn',
      'triggerPlayerHasMore',
      'defendingPlayerHasMore',
      // CR 508.5 (Hooded Horror): the defending player has the most creatures or ties for it.
      'defendingPlayerControlsMostCreatures',
      'defendingPlayerControlsAtLeast',
      'triggerPlayerTurn',
      'triggerPlayerAttackedYouLastTurn',
      'triggerPlayerIsOpponent',
      'triggerPlayerStat',
      'triggerPlayerHasMost',
      'triggerPlayerControlsCommander',
      'triggerPlayerControlsAtLeast',
      // Overclocked Electromancer (CR 120.10): "if that creature was dealt excess damage this turn".
      'damagedDealtExcessThisTurn',
      'thisPowerParity',
      'cardsInGraveyard',
      // D-331: "as long as there are no cards in your library".
      'cardsInLibrary',
      'sacrificedThisTurn',
      // CR 701.8a (Cobra Trap).
      'destroyedThisTurn',
      // Lorehold group 3: "if a player has one or fewer cards in hand".
      'aPlayerCardsInHand',
      'escaped',
      // CR 702.143a: "if this spell was foretold".
      'foretold',
      'castForAlternative',
      'cameUnderControlSinceLastUpkeep',
      'amountIs',
      'amountIsPrime',
      'amountGreaterThan',
      'playerHasDesignation',
      'maxSpeed',
      'playerHasRadCounters',
      'completedDungeon',
      // D-235: "Activate only if this Class is level N".
      'classLevelIs',
      'lifeTotal',
      // CR 119.1: "as long as an opponent's life total is less than half their starting life total".
      'lifeBelowHalfStarting',
      'thisMatches',
      'didPrevious',
      'movedTotalManaValue',
      'movedAtLeast',
      'allTargetsLegal',
      'movedShareAllCardTypes',
      'movedShareColorNonland',
      // CR 202.3, 608.2c: "If that card's mana value is less than or equal to the number of experience counters you have".
      'manaValueAtMostAmount',
      'manaValueAtLeastAmount',
      'powerAtMostAmount',
      // D-210: "if a creature card was discarded this way".
      'thisWayAtLeast',
      // CR 202.3, 608.2c (Cait, Cage Brawler): "if you discarded the card with the greatest mana value among those cards or tied for greatest".
      'youDiscardedGreatestThisWay',
      'diedThisWay',
      'objectMatches',
      'spellCouldTarget',
      'discardedAsCostMatches',
      'sacrificedAsCostMatches',
      'returnedAsCostMatches',
      'giftPromised',
      // CR 702.175a: "if its offspring cost was paid".
      'offspringPaid',
      'opponentControlsAtLeast',
      'opponentControlsNone',
      // CR 508.6 (Avenge): "if a player attacked you during their last turn".
      'playerAttackedYouLastTurn',
      // D-139: "if you control the artifact with the greatest mana value or tied".
      'controlsGreatest',
      'duringStep',
      // Berserker's Frenzy: "Cast this spell only before combat or during combat before blockers are declared".
      'beforeBlockers',
      'youWereAttackedThisCombat',
      'beforeAttackers',
      'yourMainPhase',
      'yourCombatPhase',
      'firstEndStep',
      // D-206: during your turn, a card left your graveyard this turn, mana spent, cast from a zone.
      'yourTurn',
      'opponentsEndStep',
      // Eternal Dragon (CR 503.1): "Activate only during your upkeep".
      'yourUpkeep',
      // CR 511.1, 602.5b (Desert): "Activate only during the end of combat step".
      'endOfCombatStep',
      'cardLeftYourGraveyard',
      'descendedThisTurn',
      'playedLandThisTurn',
      'manaSpentAtLeast',
      'manaSpentLessThanManaValue',
      'manaSpentMoreThanSourcePower',
      'manaSpentFromSubtype',
      'colorlessManaSpentAtLeast',
      'castFromZone',
      // CR 601.2i: "if you've cast another spell named ~ this game".
      'castAnotherSameNameThisGame',
      // Issue 100: "When this creature enters, if you cast it".
      'wasCast',
      // Patagia Viper (CR 601.2h, 400.7d): "unless {U} was spent to cast it".
      'manaColorSpent',
      // Adamant (CR 601.2h, 400.7d): "if at least three red mana was spent to cast this spell".
      'colorManaSpentAtLeast',
      'emergeCostPaid',
      // D-207: "if it targets a tapped creature".
      'spellTargets',
      'attackersAttackedYou',
      // D-643: "if two or more of those creatures are attacking you and/or planeswalkers you control".
      'attackersAtYouAtLeast',
      // D-648: "if that opponent has more life than another of your opponents".
      'attackedHasMoreLifeThanOtherOpponent',
      // CR 508.1b (Norn's Decree): "if one or more players being attacked are poisoned".
      'attackedPlayerPoisoned',
      'attackedHasMoreLifeThanYou',
      'noOpponentHasMoreLifeThanAttacked',
      'attackedPlayerHasDesignation',
      // Galadriel group 1: "if this is the second time this ability has resolved this turn", "if you chose a creature other than ~ as your Ring-bearer".
      'abilityResolvedTimes',
      'abilityActivatedTimes',
      'ringBearerChosen',
      'ownTurnNumber',
      'sameNameAtLeast',
      // D-151: what entered this turn, damage dealt this turn.
      'enteredThisTurn',
      // D-423: "as long as this Aura entered this turn".
      'thisEnteredThisTurn',
      'thisMonstrous',
      // CR 702.186b: "∞ — [ability]" is the ability while the permanent is harnessed.
      'thisHarnessed',
      'thisRenowned',
      // CR 702.171b: "while saddled".
      'thisSaddled',
      'playerDealtDamage',
      'combatDamagedBy',
      // D-252: "if you gained 3 or more life this turn".
      'lifeGainedThisTurn',
      // D-591: life gain and life loss are both recorded this turn.
      'lifeGainedAndLostThisTurn',
      'youLostLifeThisTurn',
      // CR 119.3: "if a player lost 4 or more life this turn".
      'aPlayerLostLifeThisTurn',
      // CR 701.9: "if a player discarded a card this turn".
      'aPlayerDiscardedThisTurn',
      // Issue 159: "if you've cast a spell from a graveyard or activated an ability of a card in a graveyard this turn".
      'castFromGraveyardThisTurn',
      // D-318: "Activate only if you've cast three or more spells this turn".
      'spellsCastThisTurn',
      'cardsCycledThisTurn',
      // Issue 345: "if no spells were cast last turn".
      'spellsCastLastTurn',
      // Issue 279: "if you attacked with three or more creatures this turn".
      'attackedWithCreaturesThisTurn',
      'loyaltyAbilityActivatedThisTurn',
      'thisAttackedThisTurn',
      'thisInCombat',
      'blockingOrBlockedBy',
      'attackingAlone',
      'subjectWasAloneInCombat',
      'notAddedManaWithThisAbility',
      'attachedIsAttacking',
      // CR 303.4e, 613.1b (Dog Umbra): "as long as another player controls enchanted creature".
      'attachedControlledByAnother',
      'thisDiscardedThisTurn',
      'thisDealtDamageThisTurn',
      'yourNoncombatDamageThisTurn',
      'thisDealtCombatDamageToPlayerThisTurn',
      'thisAndOthersAttackedThisCombat',
      'dieResult',
      // Sword of Hours: "if the result is greater than the damage dealt".
      'dieResultAbove',
      // Luck Bobblehead, Mr. House: "if you rolled 6 exactly seven times", "if you rolled 6 or higher".
      'diceResultCount',
      'rolledAtLeast',
      // CR 701.30d: "If you win" after a clash.
      'clashWon',
      'coinFlipWon',
      'chosenAtLeast',
      'coinFlipsAllWon',
      'coinFlipsWonAtLeast',
      'voteMost',
      'voteTied',
      // Vault 11: "If no creature got votes".
      'noObjectVotes',
      'allChose',
      'choicesMatch',
      // CR 107.3: "If X is 10 or more".
      'thisInYourGraveyard',
      'thisOnBattlefield',
      // CR 113.6b (Eminence): "if ~ is in the command zone or on the battlefield".
      'thisInCommandOrBattlefield',
      // CR 113.6b (Oloro): a card that works only from the command zone.
      'thisInCommandZone',
      'thisSuspended',
      'thisExiled',
      'thisSolved',
      'chosenOption',
      // D-151: Dethrone's "attacking the player with the most life", Pack tactics' total power.
      'attackingMostLife',
      'attackersTotalPower',
      // D-196: "if you control your Ring-bearer".
      'controlsRingBearer',
      'thisIsRingBearer',
      'ringTemptedAtLeast',
      'ownsAndControlsNamed',
      // D-286: "as long as this creature is paired with another creature", and the engine's own intervening "if" of soulbond.
      'paired',
      'soulbondReady',
      'and',
      'or',
      'not',
    ]);
    expect(SUPPORTED_FEATURES.staticKinds).toEqual([
      'allCreatureTypes',
      // Issue 104: "Each creature card in your hand has cycling {1}{U}."
      'grantKeywordToHandCards',
      // Issue 145: "Creature spells you cast have demonstrate."
      'grantKeywordToSpells',
      // "Each instant and sorcery card in your graveyard has flashback. The flashback cost is equal to that card's mana cost." (CR 702.34a).
      'grantFlashbackToGraveyardCards',
      // "Each enchantment card in your hand has miracle." and the escape of a graveyard (CR 702.94a, 702.138a).
      'grantKeywordFromManaCost',
      // "Elemental permanent spells you cast from your hand gain evoke {4} as you cast them." (CR 702.74a, 118.9).
      'grantAlternativeCostToSpells',
      // Issue 105: "You may pay eight {E} rather than pay the mana cost for permanent spells you cast."
      'grantEnergyAlternative',
      // Fist of Suns: a mana cost rather than the mana cost of spells.
      'grantManaAlternative',
      // "Once during each of your turns, you may cast a spell ... for an alternative cost" (CR 118.9, 601.2b).
      'castOnceEachTurn',
      'noMaximumHandSize',
      // Price of Knowledge (CR 402.2): every player has none.
      'noMaximumHandSizeEveryPlayer',
      // Library of Leng: "you may put it on top of your library instead of into your graveyard" (CR 614.1a, 701.9).
      'discardToLibraryTop',
      // Altar of the Pantheon: "Your devotion to each color and each combination of colors is increased by one." (CR 700.5).
      'devotionBonus',
      // Twenty-Toed Toad: "Your maximum hand size is twenty." (CR 402.2, 613.11).
      'maximumHandSize',
      // Jin-Gitaxias: "Each opponent's maximum hand size is reduced by seven."
      'opponentsMaximumHandSizeReduced',
      // Thought Eater: "Your maximum hand size is reduced by three."
      'maximumHandSizeReduced',
      // Issue 201: "Enchanted creature ... is goaded".
      'goaded',
      // "The monarch controls enchanted creature." (CR 613.1b, 725.1).
      'controlAttached',
      'additionalLandDrops',
      'lookAtTopOfLibrary',
      'revealTopOfLibrary',
      'drawFromBottom',
      'playLandsFromTopOfLibrary',
      'attackTax',
      'cantRemoveCounters',
      // D-647: "Inklings can't attack you or planeswalkers you control."
      'cantAttackYou',
      'optionalUntap',
      'revealFirstDraw',
      'exertOnAttack',
      'crewSaddleBonus',
      'untapInOthersUntapStep',
      'modifyPt',
      'characteristicPt',
      'grantKeyword',
      // Colossus Hammer (CR 613.1f): "Equipped creature gets +10/+10 and loses flying".
      'loseKeyword',
      'grantAbility',
      'restriction',
      'costReduction',
      'costReductionPerChosenColor',
      'costIncrease',
      // D-641 (CR 601.2f): strive, "costs {2}{R} more to cast for each target beyond the first".
      'costPerExtraTarget',
      // D-425: "Equip abilities you activate that target enchanted creature cost {3} less to activate".
      'abilityCostReduction',
      'cyclingCostReplacement',
      'abilityCostIncrease',
      'setTypes',
      'castFromGraveyard',
      // D-139: base power and toughness, "can't be blocked by Walls", "exiled with", "as though they had flash".
      'loseTypes',
      // Bello, Bard of the Brambles: layers 4, 6 and 7b in one effect (CR 613.6).
      'animate',
      'setPt',
      'cantBeBlockedBy',
      'mustBeBlockedBy',
      'cantBlockCreatures',
      'takeFromLinkedExile',
      // Issue 144: "As long as the top card of your library is a Goblin card, this creature has all activated abilities of that card."
      'grantActivatedAbilitiesOfTopCard',
      // Issue 102 (Steward of the Harvest): the same for the cards exiled with the permanent.
      'grantActivatedAbilitiesOfLinkedExile',
      // Cairn Wanderer, Soulflayer: "As long as a creature card with flying is in a graveyard, this creature has flying. The same is true for ..." (CR 613.1f, 702.66a).
      'grantKeywordsOfCards',
      // Manascape Refractor: "You may spend mana as though it were mana of any color to pay the activation costs of ~'s abilities."
      'abilitiesPayAsAnyColor',
      'spendManaAsAnyColor',
      // K'rrik, Son of Yawgmoth: "For each {B} in a cost, you may pay 2 life rather than pay that mana."
      'payLifeForColoredMana',
      'castAsThoughFlash',
      'beginGameOnBattlefield',
      // Death Toll deck, group C: "As long as ~ isn't on the battlefield, it's a 1/1 Insect creature in addition to its other types."
      'creatureOffBattlefield',
      // Painbow deck, group 1: "~ is all colors."
      'allColors',
      // "If ~ is your commander, choose a color before the game begins. ~ is the chosen color."
      'chosenCommanderColor',
      // D-145: "can't attack or block unless ...", "loses all abilities", "is a green ..." (colors).
      'restrictionUnless',
      'loseAllAbilities',
      // CR 602.5, 607.2d (Phyrexian Revoker): "Activated abilities of sources with the chosen name can't be activated."
      'cantActivateChosenName',
      'setColors',
      // D-149: prevention to this, a player's hexproof, can't lose, opponents can't win, can't cast this.
      'preventDamageToThis',
      'preventDamageAround',
      'playerHexproof',
      'playerShroud',
      'cantLoseGame',
      'opponentsCantWin',
      // CR 104.2b, 104.3 (Abyssal Persecutor).
      'cantWinGame',
      'opponentsCantLose',
      'opponentsMustAttack',
      'cantAttackItsOwner',
      'cantGainLife',
      'damageNoLifeLoss',
      'cantActivateLoyaltyAbilities',
      'cantActivateTypedAbilities',
      // CR 606.4, 606.5 (Carth the Lion): an additional [+1] to loyalty abilities.
      'loyaltyCostIncrease',
      // CR 704.5i (Sanctum Lurker): planeswalkers kept at 0 loyalty.
      'zeroLoyaltyKept',
      // CR 606.3, 114.4 (Teferi, Temporal Archmage's emblem): loyalty abilities at instant speed.
      'instantSpeedLoyalty',
      // Leonin Shikari (CR 602.5d): equip abilities at instant speed.
      'instantSpeedEquip',
      'firstEquipCostReplacement',
      // CR 614.10: "If an opponent would begin an extra turn, that player skips that turn instead."
      'opponentsSkipExtraTurns',
      // CR 614.10 (Gerrard's Hourglass Pendant): "If a player would begin an extra turn, that player skips that turn instead."
      'playersSkipExtraTurns',
      'skipsDrawStep',
      'radiationGainsLife',
      'drawLimit',
      'combatCreatureLimit',
      'damageCantBePrevented',
      'damageAsThoughWither',
      // Grafdigger's Cage (CR 101.2).
      'noCreatureEntryFromGraveyardOrLibrary',
      'noCastFromGraveyardOrLibrary',
      // Hushwing Gryff (CR 603.6a): creatures entering cause no ability to trigger.
      'entersDontTrigger',
      'opponentSearchTopOnly',
      'cantSearchLibraries',
      'controlOpponentsSearching',
      'opponentSearchExiles',
      'playerProtection',
      'cantHaveCounters',
      'cantBeSacrificed',
      'notesExiledManaValue',
      'roomAbilitiesTriggerAgain',
      'doubleTriggers',
      'cantCastThis',
      'blockTax',
      // Mystic Barrier (CR 508.1a): attack only the nearest opponent in the last chosen direction.
      'attackOnlyNearestChosen',
      // D-151: unspent mana that stays, casting from the top of the library.
      'unspentManaStays',
      // Issue 81: "If you would lose unspent mana, that mana becomes colorless instead."
      'unspentManaBecomesColorless',
      // Enhanced Surveillance: "You may look at an additional two cards each time you surveil."
      'surveilLookAdditional',
      'extraVote',
      // CR 701.55c (The Valeyard): a villainous choice is faced an additional time.
      'extraVillainousChoice',
      'castFromTopOfLibrary',
      'playFromLibraryTopOnceEachTurn',
      'playFromGraveyardOnceEachTurn',
      // Eye of Duskmantle: play lands and cast spells from among the cards you surveilled this turn, for life.
      'playSurveiledFromGraveyard',
      // Hades, Sorcerer of Eld (CR 305.1, 601.2a): "During your turn, you may play cards from your graveyard."
      'playFromGraveyardYourTurn',
      'playFromGraveyardsPutFromLibraries',
      'playFromGraveyardEachType',
      // CR 305.1: "You may play Forests from your graveyard."
      'playLandsFromGraveyard',
      'playFromLinkedExile',
      // CR 601.2a, 305.1 (Haldan, Avid Arcanist): "You may play lands and cast noncreature spells from among cards you exiled that have fetch counters on them".
      'playFromExiledByYou',
      // Issue 345 (CR 702.10b, 302.6): "You may activate abilities of creatures you control as though those creatures had haste."
      'activateAsThoughHaste',
      'plotCostReduction',
      // CR 702.170a, 702.170f (Fblthp, Lost on the Range): the top card of the library has plot, and may be plotted from there.
      'topCardHasPlotOfManaCost',
      'plotFromTopOfLibrary',
      // CR 702.143a, 116.2h (Ranar the Ever-Watchful): "The first card you foretell each turn costs {0} to foretell."
      'firstForetellFree',
      // CR 702.143a, 118.7a (Cosmos Charger): "Foretelling cards from your hand costs {1} less and can be done on any player's turn."
      'foretellActionBoost',
      'colorCostReduction',
      // The Defiler cycle (CR 118.8, 601.2b, 601.2f): an optional additional cost of life and the colored reduction it brings.
      'payLifeColorReduction',
      'payAnyManaForCounters',
      // CR 606.3: "You may activate the loyalty abilities of planeswalkers you control twice each turn rather than only once."
      'loyaltyActivationLimit',
      // CR 702.142a, 602.5b (Birgi, God of Storytelling): "Creatures you control can boast twice during each of your turns rather than once."
      'boastActivationLimit',
      // D-179: "Your opponents can't cast spells during your turn."
      'opponentsCantCastOnYourTurn',
      'opponentsCastAtSorcerySpeed',
      // D-282: "Your opponents can't cast spells with mana value 3 or less."
      'opponentsCantAttack',
      'opponentsCantCastSpells',
      'playersCantCastSpells',
      'castLimitPerTurn',
      // D-185: "Creature spells you control can't be countered."
      'spellsCantBeCountered',
      // D-192: "Damage isn't removed from this creature during cleanup steps."
      'keepsDamage',
      'keepsCounters',
      'graveyardCardsCantBeTargeted',
      'opposingCreaturesLoseHexproofAndWard',
      'attachedCantBeTargetedByOpponents',
      'cantBeTargetedBySources',
      // "The \"legend rule\" doesn't apply to Slivers you control." (CR 704.5j).
      'legendRuleDoesntApply',
      // The Master, Multiplied (CR 101.2): the creature tokens its own triggered abilities may not sacrifice or exile.
      'creatureTokensSafeFromOwnTriggers',
      'spaceSculptor',
      'giveChosenCreatureType',
      'giveTypesToCardsOffBattlefield',
      // Mycosynth Lattice (CR 105.2).
      'everythingIsColorless',
      'giveTypesToPermanentSpells',
      'nameAndTypeAsChosen',
      'grantEncoreToGraveyardCards',
      'grantUnearthToGraveyardCards',
      'grantScavengeToGraveyardCards',
      'setTypesName',
    ]);
    expect(SUPPORTED_FEATURES.staticSubjectKinds).toEqual(['this', 'attached', 'filter', 'pair']);
    // D-103: X in costs is announced as a spell is cast or an ability activated, and read by `x`.
    expect(SUPPORTED_FEATURES.amountKinds).toContain('x');
    expect(SUPPORTED_FEATURES.costKinds).toContain('payXLife');
    expect(SUPPORTED_FEATURES.abilityFeatures).toContain('xCost');
  });
});

describe('feature references', () => {
  test('a reference splits at the first colon', () => {
    expect(splitFeatureRef('effect:createToken')).toEqual({
      dimension: 'effect',
      value: 'createToken',
    });
  });

  test('supported follows SUPPORTED_FEATURES, per dimension', () => {
    expect(isFeatureSupported('effect:draw')).toBe(true);
    expect(isFeatureSupported('effect:search')).toBe(true);
    expect(isFeatureSupported('effect:discard')).toBe(true);
    expect(isFeatureSupported('searchDestination:battlefield')).toBe(true);
    expect(isFeatureSupported('searchDestination:hand')).toBe(true);
    expect(isFeatureSupported('searchDestination:graveyard')).toBe(true);
    expect(isFeatureSupported('searchDestination:library')).toBe(true);
    expect(isFeatureSupported('searchDestination:exile')).toBe(true);
    expect(isFeatureSupported('effect:modifyPt')).toBe(true);
    expect(isFeatureSupported('duration:untilEndOfTurn')).toBe(true);
    expect(isFeatureSupported('duration:permanent')).toBe(false);
    expect(isFeatureSupported('keyword:cycling')).toBe(true);
    expect(isFeatureSupported('keyword:flash')).toBe(true);
    expect(isFeatureSupported('keyword:ward')).toBe(true);
    expect(isFeatureSupported('keyword:protection')).toBe(true); // D-229: protection from a color
    expect(isFeatureSupported('trigger:becomesTarget')).toBe(true);
    expect(isFeatureSupported('effect:counterUnlessPays')).toBe(true);
    expect(isFeatureSupported('effect:becomeCopy')).toBe(true);
    expect(isFeatureSupported('selector:triggerSubject')).toBe(true);
    expect(isFeatureSupported('token:copyOf')).toBe(true);
    expect(isFeatureSupported('ability:mana')).toBe(true);
    expect(isFeatureSupported('ability:activated')).toBe(true);
    expect(isFeatureSupported('manaCost:tap')).toBe(true);
    expect(isFeatureSupported('manaCost:mana')).toBe(true);
    expect(isFeatureSupported('manaCost:discard')).toBe(true);
    expect(isFeatureSupported('manaCost:exileHandCards')).toBe(false);
    expect(isFeatureSupported('manaProduction:oneOf')).toBe(true);
    expect(isFeatureSupported('manaAlso:dealDamage')).toBe(true);
    expect(isFeatureSupported('manaAlso:draw')).toBe(false);
    expect(isFeatureSupported('static:noMaximumHandSize')).toBe(true);
    expect(isFeatureSupported('static:additionalLandDrops')).toBe(true);
    expect(isFeatureSupported('static:lookAtTopOfLibrary')).toBe(true);
    expect(isFeatureSupported('static:attackTax')).toBe(true);
    expect(isFeatureSupported('static:optionalUntap')).toBe(true);
    expect(isFeatureSupported('static:modifyPt')).toBe(true);
    expect(isFeatureSupported('static:grantKeyword')).toBe(true);
    // `pt` is the old spelling of `modifyPt`: kept as a known value, never supported.
    expect(isFeatureSupported('static:pt')).toBe(false);
    expect(isFeatureSupported('static:grantAbility')).toBe(true);
    expect(isFeatureSupported('staticSubject:attached')).toBe(true);
    expect(isFeatureSupported('staticSubject:filter')).toBe(true);
    expect(isFeatureSupported('keyword:enchant')).toBe(true);
    expect(isFeatureSupported('keyword:equip')).toBe(true);
    expect(isFeatureSupported('effect:attach')).toBe(true);
    expect(isFeatureSupported('condition:controlsAtLeast')).toBe(true);
    expect(isFeatureSupported('replacement:entersTappedUnlessPays')).toBe(true);
    expect(isFeatureSupported('cost:tap')).toBe(true);
    expect(isFeatureSupported('cost:discardThis')).toBe(true);
    // D-095: "discard N cards" is a cost with a choice (`forCost`): activations, Ward, additional costs.
    expect(isFeatureSupported('cost:discard')).toBe(true);
    expect(isFeatureSupported('amount:countOf')).toBe(true);
    expect(isFeatureSupported('static:costReduction')).toBe(true);
    expect(isFeatureSupported('condition:controlCommander')).toBe(true);
    expect(isFeatureSupported('cost:untap')).toBe(true);
    // D-232: the cost of an activated ability (Coin of Fate); an additional cost of a spell refuses it.
    expect(isFeatureSupported('cost:exileFromGraveyard')).toBe(true);
    expect(isFeatureSupported('selector:anyOf')).toBe(true);
    expect(isFeatureSupported('selector:colorChoice')).toBe(false);
    expect(isFeatureSupported('token:Treasure')).toBe(true);
    // Food and Clue run their activated abilities through the ordinary activation path (CR 111.10).
    expect(isFeatureSupported('token:Food')).toBe(true);
    expect(isFeatureSupported('token:Clue')).toBe(true);
    expect(isFeatureSupported('token:Map')).toBe(true); // issue 81: the Map token and explore
    expect(isFeatureSupported('token:Blood')).toBe(true); // CR 111.10g: the Blood token and its discard cost
    // The intervening "if" (CR 603.4) is a `trigger:` feature; the condition is a `condition:`.
    expect(isFeatureSupported('trigger:interveningIf')).toBe(true);
    expect(isFeatureSupported('condition:kicked')).toBe(true);
    // D-135: "if you do" after a "you may" effect.
    expect(isFeatureSupported('condition:didPrevious')).toBe(true);
    expect(isFeatureSupported('condition:cardsInGraveyard')).toBe(true); // D-229
    expect(isFeatureSupported('layout:normal')).toBe(true);
    expect(isFeatureSupported('layout:split')).toBe(true);
    expect(isFeatureSupported('layout:transform')).toBe(true);
    expect(isFeatureSupported('layout:saga')).toBe(true);
    expect(isFeatureSupported('trigger:chapter')).toBe(true);
    expect(isFeatureSupported('layout:meld')).toBe(true); // D-277
    expect(isFeatureSupported('layout:flip')).toBe(true); // CR 710
    expect(isFeatureSupported('layout:fuse')).toBe(false);
  });

  test('a value outside the universe is not known', () => {
    expect(isKnownFeature('effect:draw')).toBe(true);
    expect(isKnownFeature('layout:split')).toBe(true);
    expect(isKnownFeature('trigger:interveningIf')).toBe(true);
    expect(isKnownFeature('trigger:delayed' as FeatureRef)).toBe(false);
    expect(isKnownFeature('effect:drawCard' as FeatureRef)).toBe(false);
    expect(isKnownFeature('selector:colourChoice' as FeatureRef)).toBe(false);
  });
});
