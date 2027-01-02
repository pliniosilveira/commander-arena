/**
 * What the engine can actually execute (SPEC 17.2 A7, D-007). A card is `supported` only if every
 * AST node it uses is listed here. The interpreter has no "not implemented" path: anything not in
 * this registry is rejected by validateCard before a card can be marked supported, and moves to
 * the registry only in the same change that implements and tests it.
 */
import type {
  Ability,
  Cost,
  Effect,
  Keyword,
  ManaProduction,
  Replacement,
  Restriction,
  SacrificeSelector,
  StaticSubject,
  TokenPreset,
  Trigger,
} from './types';

export interface SupportedFeatures {
  readonly abilityKinds: readonly Ability['kind'][];
  /**
   * Things an activated or mana ability may have besides its cost and effect: the restriction "Activate
   * only if <condition>" (CR 602.5b, D-099). Named `ability:<value>` in a `FeatureRef`; the condition
   * itself is a `condition:`.
   */
  readonly abilityFeatures: readonly AbilityFeatureKind[];
  readonly effectKinds: readonly Effect['kind'][];
  readonly triggerKinds: readonly Trigger['kind'][];
  /**
   * Things a triggered ability may have besides its trigger event: the intervening "if" of
   * CR 603.4. Named `trigger:<value>` in a `FeatureRef`; the condition itself is a `condition:`.
   */
  readonly triggerFeatures: readonly TriggerFeatureKind[];
  readonly keywordKinds: readonly Keyword['kind'][];
  readonly replacementKinds: readonly Replacement['kind'][];
  /** Cost kinds allowed on mana abilities (CR 605.1a abilities with costs beyond {T} need more engine work). */
  readonly manaAbilityCostKinds: readonly Cost['kind'][];
  /** What a mana ability or an `addMana` effect may produce (CR 106.1). Spell effects run `fixed` only. */
  readonly manaProductionKinds: readonly ManaProduction['kind'][];
  /** Effects a mana ability may carry besides the mana (CR 605.1a): no target, no decision. */
  readonly manaAbilityAlsoKinds: readonly Effect['kind'][];
  /** The extra effects of a mana ability whose mana is made by them (`production` `byEffects`). */
  readonly manaByEffectsAlsoKinds: readonly Effect['kind'][];
  /** What a `sacrifice` effect may sacrifice (CR 701.21): this permanent, or a chosen one. */
  readonly sacrificeSelectors: readonly SacrificeSelector['kind'][];
  /** Predefined tokens (CR 111.10) whose abilities the engine can run. */
  readonly tokenPresets: readonly TokenPreset[];
  /** Card types a created token may have. */
  readonly tokenTypes: readonly string[];
  readonly layouts: readonly string[];
  readonly cardTypes: readonly string[];
  // ---- Dimensions added for the parser's `needs` (D-068). Each lists only what the engine runs.
  /** Costs of activated abilities that are not mana abilities (CR 602.1). */
  readonly costKinds: readonly Cost['kind'][];
  /** Selectors and filter features: `target`, `each`, `choose`, `anyOf`, ... (see SELECTOR_KINDS). */
  readonly selectorKinds: readonly SelectorKind[];
  /** Conditions of replacements, `conditional` effects and the intervening "if" of a trigger. */
  readonly conditionKinds: readonly ConditionKind[];
  /** Durations of continuous effects ("until end of turn"): `modifyPt` runs until end of turn only. */
  readonly durationKinds: readonly DurationKind[];
  /** Static ability effects (CR 604, 613): "no maximum hand size", "+N/+N" and keyword grants. */
  readonly staticKinds: readonly StaticKind[];
  /** Whom a static `modifyPt` or `grantKeyword` affects (CR 611.3): the attached permanent, or a filter. */
  readonly staticSubjectKinds: readonly StaticSubjectKind[];
  /** Token sources: predefined tokens by name (the `tokenPresets` above) and `custom` definitions. */
  readonly tokenKinds: readonly TokenKind[];
  /** Amount shapes. `x` (D-103) reads the X announced as a spell is cast or an ability activated. */
  readonly amountKinds: readonly AmountKind[];
  /** Where a `search` effect may put the cards it found (CR 701.23). */
  readonly searchDestinationKinds: readonly SearchDestinationKind[];
  /**
   * Ways to cast a spell other than from the hand by its mana cost, chosen with the `castSpell`
   * action's `alternative` field (CR 118.9): Flashback, from the graveyard (CR 702.34a), and `free`,
   * "cast without paying its mana cost" (`CardFace.alternativeCosts`, D-095).
   */
  readonly castAlternatives: readonly CastAlternativeKind[];
}

export const SUPPORTED_FEATURES: SupportedFeatures = {
  abilityKinds: [
    'mana',
    'replacement',
    'keyword',
    'triggered',
    'static',
    'activated',
    'level',
    'stationLevel',
    // CR 711.2: the level symbol of a leveler card.
    'levelBand',
    // CR 702.169: "Solved -- [ability]" on a Case.
    'solved',
  ],
  // D-133: `staticCondition`, "as long as ..." on a static ability.
  abilityFeatures: [
    'activateOnlyIf',
    'xCost',
    'modal',
    'staticCondition',
    'costReducedIf',
    'ifGiftPromised',
    // D-181: a target that exists only if the spell was kicked or only if it was not (`TargetSpec.ifKicked`, `unlessKicked`), the choice between two
    // additional costs (`CardFace.additionalCostChoice`) and "this spell costs {3} less to cast if ..." (a `costReduction` of `this` with a condition).
    'ifKicked',
    // Final Fortune: what an extra turn does at its end step (`extraTurn.atEndStep`, CR 603.7).
    'extraTurnAtEndStep',
    'extraTurnAfterControlledTurn',
    // Issue 244: a target that exists only if the spell was cast during its controller's main phase (`TargetSpec.ifCastInOwnMain`).
    'ifCastInOwnMain',
    'additionalCostChoice',
    'selfCostReducedIf',
    // D-139: "this ability costs {1} less to activate for each other artifact you control".
    'costReducedBy',
    // Loreseeker's Stone (CR 601.2f, 602.2b): "This ability costs {1} more to activate for each card in your hand".
    'costIncreasedBy',
    // Wayta (CR 601.2c, 602.2b): "This ability costs {2} less to activate if it targets two creatures you control".
    'costReducedIfTargets',
    // Belt of Giant Strength (CR 601.2c, 602.2b): "costs {X} less to activate, where X is the power of the creature it targets".
    'costReducedByTargetPower',
    'costReducedByTargetColors',
    // D-139: "Activate only once each turn."
    'oncePerTurn',
    // CR 605.3a: "Activate only as an instant." of a mana ability (`ManaAbility.asInstant`).
    'manaAsInstant',
    // CR 701.9, 118.3: "Discard your hand" as a cost of a mana ability; a discard of one chosen card is `manaCost:discard`.
    'manaDiscardHand',
    // CR 702.57: a forecast ability, activated from the hand, revealing its card (`revealThis.forecast`, `GameObject.shownInHand`).
    'forecast',
    // CR 602.5b: "Activate no more than twice each turn." (`ActivatedAbility.timesPerTurn`).
    'timesPerTurn',
    // CR 107.3a, 602.2b: "X can't be 0" on an activated ability (`ActivatedAbility.xNotZero`).
    'activatedXNotZero',
    // Prototype Portal (CR 107.3a, 202.3, 607.2a): "{X}, {T}: ... X is the mana value of that card" (`ActivatedAbility.xFromLinkedExile`).
    'activatedXFromLinkedExile',
    // Issue 345 (CR 702.177a): "Exhaust — {cost}: ..." (`ActivatedAbility.exhaust`).
    'exhaust',
    // CR 602.2: "Only your opponents may activate this ability" (`ActivatedAbility.activator`).
    'activatorOpponents',
    // CR 602.2, 506.3 (Capricopian): "Only the player this creature is attacking may activate this ability" (`ActivatedAbility.activator` 'attackedPlayer').
    'activatorAttackedPlayer',
    // CR 602.2 (Xantcha, Sleeper Agent): "Any player may activate this ability" (`ActivatedAbility.activator` 'anyPlayer').
    'activatorAnyPlayer',
    // CR 113.6b (Skyblade's Boon): "Activate only if this Aura is on the battlefield or in your graveyard" (`ActivatedAbility.alsoFunctionsInGraveyard`).
    'activatedAlsoInGraveyard',
    // D-145: "If you control a creature with power 4 or greater, add two mana of any one color instead" (`ManaAbility.instead`).
    'manaInstead',
    // D-149: "Spend this mana only to cast an Angel spell." (`ManaAbility.spendOnly`)
    'manaSpendOnly',
    // Issue 199: "Spend this mana only to cast a creature spell of the chosen type." (`ManaAbility.spendOnly.chosenType`)
    'manaSpendOnlyChosenType',
    // The Ringhart Crest: "... or a legendary creature spell." (`ManaAbility.spendOnly.orLegendary`)
    'manaSpendOnlyOrLegendary',
    // Quandrix Unlimited group E: "Spend this mana only on costs that contain {X}." (`ManaAbility.spendOnly.xCost`) and "Add {C} for each charge counter on this artifact." (`times` of a fixed production).
    'manaSpendOnlyXCost',
    // Issue 345: "Spend this mana only to activate abilities." (`ManaAbility.spendOnly.abilitiesOnly`)
    'manaSpendOnlyAbilities',
    // Issue 144 (Throne of Eldraine): "Spend this mana only to cast monocolored spells of that color." (`ManaAbility.spendOnly.monocoloredChosen`) and "Spend only mana of the chosen color to activate this ability." (`Cost` `mana` with `onlyChosenColor`).
    'manaSpendOnlyMonocolored',
    // CR 106.6 (Jegantha, the Wellspring): "This mana can't be spent to pay generic mana costs." (`ManaAbility.spendOnly.notGeneric`)
    'manaSpendOnlyNotGeneric',
    // Séance Board: "Spend this mana only to cast instant, sorcery, Demon, and Spirit spells" (`spendOnly` with `typesOrSubtypes`).
    'manaSpendOnlyTypesOrSubtypes',
    // Issue 102 (Lord of the Forsaken): "Spend this mana only to cast a spell from your graveyard." (`ManaAbility.spendOnly.fromGraveyard`)
    'manaSpendOnlyFromGraveyard',
    // Thieving Varmint: "Spend this mana only to cast spells you don't own." (`ManaAbility.spendOnly.notOwned`)
    'manaSpendOnlyNotOwned',
    // CR 106.6, 903.3 (Queen's Diamond): "Spend this mana only to cast your commander." (`ManaAbility.spendOnly.commander`)
    'manaSpendOnlyCommander',
    // CR 106.6, 105.2c (Shrine of the Forsaken Gods): "Spend this mana only to cast colorless spells." (`ManaAbility.spendOnly.colorless`)
    'manaSpendOnlyColorless',
    // Issue 115 (Eldrazi Temple): "Spend this mana only to cast colorless Eldrazi spells or activate abilities of colorless Eldrazi." (`spendOnly.colorless` with `subtypes`, `abilitiesOfPermanents`)
    'manaSpendOnlyColorlessKind',
    // Issue 115 (Corrupted Crossroads): "Spend this mana only to cast a spell with devoid." (`ManaAbility.spendOnly.devoid`)
    'manaSpendOnlyDevoid',
    // Plaza of Heroes: "Spend this mana only to cast a legendary spell." (`ManaAbility.spendOnly.legendary`)
    'manaSpendOnlyLegendary',
    // CR 106.6, 105.2b (Obsidian Obelisk): "Spend this mana only to cast a multicolored spell." (`ManaAbility.spendOnly.multicolored`)
    'manaSpendOnlyMulticolored',
    // Overgrown Zealot: "Spend this mana only to turn permanents face up." (`ManaAbility.spendOnly.turnFaceUp`)
    'manaSpendOnlyTurnFaceUp',
    // Niko Defies Destiny: "Spend this mana only to foretell cards or cast spells that have foretell." (`spendOnly.foretell`)
    'manaSpendOnlyForetell',
    'spendOnlyChosenColor',
    'manaCountOwnCounters',
    // Empowered Autogenerator: "Put a charge counter on this artifact. Add X mana ..." (`ManaAbility.putCounter`).
    'manaPutCounter',
    // Moxite Refinery: "Remove X counters from an artifact or creature you control" (`removeCounters` cost with `countX`).
    'removeCountersX',
    // D-151: "As long as this card is in your graveyard ..." and "Whenever ..., return this card from your graveyard" (`functionsIn`).
    'functionsInGraveyard',
    // CR 113.6b, 702.62b (Nihilith): "Whenever ..., if this card is suspended, ..." (`functionsIn: 'exile'`).
    'functionsInExile',
    // CR 113.6b (Derevi): "{1}{G}{W}{U}: Put ~ onto the battlefield from the command zone." (`functionsIn: 'command'`).
    'functionsInCommandZone',
    // CR 113.6b (Eminence): a triggered ability of a card that also works from the command zone.
    'alsoFunctionsInCommandZone',
    // D-256: "Do this only once each turn." (`TriggeredAbility.doOnlyOnceEachTurn`, CR 603.2h)
    'doOnlyOnceEachTurn',
    // CR 305.1, 603.2c (Deep Gnome Terramancer): "Whenever one or more lands enter under an opponent's control without being played" (`entersBatch.notPlayed`).
    'entersNotPlayed',
    // D-151: "If that mana is spent on a Dragon creature spell, it gains haste" (`ManaAbility.spentRider`).
    'manaSpentRider',
    // D-319: "Add two mana of different colors." (`anyCombination` with `distinct`, CR 106.1b).
    'manaDistinctColors',
    // "Add two mana in any combination of {U}, {B}, and/or {R}." (`anyCombination` with `colors`, CR 106.1b).
    'manaColorSubset',
    // D-328: "When that mana is spent to cast a red instant or sorcery spell, copy that spell" (`spentRider` with `copySpell`, a color of the spell).
    'manaSpentRiderCopy',
    // Issue 241: "If you spend this mana to cast your commander, it enters with ... additional +1/+1 counters" (`spentRider.grants.countersCommanderCasts`).
    'manaSpentRiderCounters',
    // Issue 121: "When you spend this mana to cast an instant or sorcery spell with mana value 3 or less, you may exile that spell instead" (`spentRider.grants.exileLinked`).
    'manaSpentRiderExile',
    // Delighted Halfling, Cavern of Souls: "Spend this mana only to cast a legendary spell, and that spell can't be countered" (`spentRider.grants` of `'uncounterable'`, CR 101.2).
    'manaSpentRiderUncounterable',
    // Mistrise Village: "The next spell you cast this turn can't be countered" (`nextSpellModifier.uncounterable`, CR 101.2).
    'nextSpellUncounterable',
    // Saheeli, the Gifted: "The next spell you cast this turn has affinity for artifacts" (`nextSpellModifier.affinity`, CR 702.41a).
    'nextSpellAffinity',
    // World War Hulk: "The next red or green creature spell you cast this turn can be cast without paying its mana cost" (`nextSpellModifier.free`, CR 118.9).
    'nextSpellFree',
    // Yidris, Maelstrom Wielder: "As you cast spells from your hand this turn, they gain cascade" (`nextSpellModifier.every`, CR 702.85a, 702.85c).
    'nextSpellEvery',
    // Flockchaser Phantom, Wand of the Worldsoul: the next spell has convoke (CR 702.51a).
    // CR 605.1a, 608.2d: "{T}: A player of your choice adds {C}." (`ManaAbility.toChosenPlayer`).
    'manaToChosenPlayer',
    // Sunken Palace: "When you spend this mana to cast a spell or activate an ability, copy that spell or ability" (`spentRider.orAbility`, CR 707.10).
    'manaSpentRiderCopyAbility',
    // D-327: "Mill a card. You may play that card this turn." (`mayPlay` of the cards a `mill` put into the graveyard).
    'mayPlayFromGraveyard',
    // D-411: "Mill four cards. You may put a land card from among them into your hand." (`ChooseSelector.fromMoved`: the choice among the cards `moved` names).
    'chooseAmongMoved',
    // Undead Unleashed deck (CR 608.2c, 400.7j): "Each player mills three cards. Exile up to two creature cards put into graveyards this way." (`ChooseSelector.fromMoved` with `fromAnyGraveyard`, into exile).
    'chooseAmongMovedExile',
    // Undead Unleashed deck (CR 608.2d, 400.7): "For each player, choose a creature card in that player's graveyard. Put those cards onto the battlefield under your control." (`ChooseSelector.eachGraveyard` onto the battlefield).
    'chooseEachGraveyardBattlefield',
    // CR 701.21a (Danse Macabre): "Return a creature card put into a graveyard this way" after a sacrifice (`ChooseSelector.fromSacrificed`).
    'chooseAmongSacrificed',
    // D-544: "You may put a land card from your hand or graveyard onto the battlefield." (`ChooseSelector.alsoGraveyard`: the cards of both places are the candidates).
    'chooseAlsoGraveyard',
    // Next of Kin: "You may put a creature card you own with lesser mana value from your hand or from the command zone onto the battlefield." (`ChooseSelector.alsoCommand`: the cards of both places are the candidates).
    'chooseHandOrCommand',
    // Death Toll deck: "You may exile any number of cards from your graveyard with four or more card types among them. If you do, put a permanent card from among them onto the battlefield" (`ChooseSelector.minCardTypes`, and `fromMoved` among the cards exiled).
    'chooseMinCardTypes',
    // Eerie Ultimatum (CR 201.2b): "Return any number of permanent cards with different names from your graveyard to the battlefield" (`ChooseSelector.differentNames`).
    'chooseDifferentNames',
    // Grime Gorger (CR 205.2a, 608.2d): "Exile up to one card of each card type from defending player's graveyard" (`ChooseSelector.onePerCardType`).
    'chooseOnePerCardType',
    // Technomancer (CR 202.3, 608.2d): "Return any number of artifact creature cards with total mana value 6 or less from your graveyard to the battlefield" (`ChooseSelector.totalManaValueAtMost`).
    'chooseTotalManaValueAtMost',
    // Moorland Rescuer (CR 208.1, 608.2d, 608.2h): "Return any number of other creature cards with total power X or less from your graveyard to the battlefield, where X is this creature's power" (`ChooseSelector.totalPowerAtMost`).
    'chooseTotalPowerAtMost',
    // Glorious Protector (CR 610.3, 608.2d): "You may exile any number of non-Angel creatures you control until this creature leaves the battlefield" (`moveToZone.untilSourceLeaves` of an `anyNumber` choice of permanents).
    'chooseExileUntilLeaves',
    // Benthic Anomaly (issue 115): "for each opponent, choose a creature that player controls" and "one of those creatures" (`chooseObjects.perOpponent`, `chooseObjects.fromChosen`).
    'choosePerOpponent',
    // Benthic Anomaly (issue 115): "a copy ..., except its power is equal to the total power of those creatures" (`copyOf.ptAmounts`, `aggregate.chosen`).
    'copyPtAmounts',
    // Harper Recruiter (CR 701.20, 608.2d): "You may reveal a Cleric card, a Rogue card, ... and/or a Wizard card from among them" (`lookAtTop` `take.kinds`).
    'lookTakeKinds',
    // Selective Adaptation (CR 608.2d, 701.20a): "Choose from among them a card with flying, ... Put one of the chosen cards onto the battlefield, the other chosen cards into your hand" (`lookAtTop` `take.otherChosenToHand`).
    'lookTakeChosenSplit',
    // Gonti, Lord of Luxury (CR 401.2, 406.3): "Look at the top four cards of target opponent's library, exile one of them face down, then put the rest on the bottom of that library in a random order" (`lookAtTop.from`).
    'lookTakeFromPlayer',
    // Orcish Spy (CR 401.2, 701.20e): "Look at the top three cards of target player's library" (`lookAtTop` with `take.max` 0).
    'lookTakeNothing',
    // Dimir Charm (CR 401.2, 404.1): "Look at the top three cards of target player's library. Put one back and the rest into that player's graveyard" (`lookAtTop` with `from`, `take.to` `top`, `rest` `graveyard`).
    'lookTakePutBack',
    // The Bears of Littjara (CR 120.3, 608.2h): "Each creature with power 4 or greater you control deals damage equal to its power to that permanent" (`dealDamageFromEach` with `amount: 'power'`).
    'dealDamageFromEachPower',
    // Ravenous Gigantotherium (CR 120.3, 608.2b, 608.2h): "Each of those creatures deals damage equal to its power to this creature" (`dealDamageFromEach` with `sources` the targets of a slot).
    'dealDamageFromTargets',
    // Ravenous Gigantotherium (CR 601.2d, 603.3d, 608.2h): "it deals X damage divided as you choose among up to X target creatures, where X is its power" (`divide.total` of `powerOf` `this`).
    'divideOwnPower',
    // Realmbreaker, the Invasion Tree (CR 608.2d, 404.1): "Put a land card from their graveyard onto the battlefield tapped under your control" (`ChooseSelector.fromGraveyardOf`).
    'chooseFromGraveyardOf',
    // Fisher's Talent (CR 701.20a, 701.20b): "Look at the top card of your library. You may reveal it if it's a land card." (`lookAtTop` with `take.to` `reveal`).
    'lookTakeReveal',
    // Fisher's Talent (CR 614.1a): "If you would create a Fish token, create a 3/3 blue Shark creature token instead." (`tokensInstead` in `swap` mode).
    'tokensSwap',
    // Cruelclaw's Heist (CR 701.20a, 402.3, 608.2d): "Target opponent reveals their hand. You choose a nonland card from it. Exile that card." (`ChooseSelector.revealHand`).
    'chooseRevealedHand',
    // The Ruinous Powers (CR 701.13, 603.7): "Choose an opponent at random. Exile the top card of that player's library." (`exileTop.randomOpponent`) and "When you cast a spell this way, its owner loses life equal to its mana value" (`mayPlay.whenCast`).
    'exileTopRandomOpponent',
    // Arvinox, the Mind Flail (CR 401.1, 406.3): "Exile the bottom card of each opponent's library face down" (`exileTop.bottom`).
    'exileTopBottom',
    // Nicol Bolas, the Arisen (CR 701.13, 401.1): "Exile all but the bottom card of target player's library" (`exileTop.exceptBottom`).
    'exileTopExceptBottom',
    // Auspicious Starrix (CR 701.13, 107.3c): "Exile cards from the top of your library until you exile X permanent cards" (`exileUntilFound.count`).
    'exileUntilFoundCount',
    // Extract Power (CR 101.4, 406.3): "Look at the top card of each player's library, then exile those cards face down" (`exileTop` with `from` `eachPlayer`, `faceDown` and `lookAt`, no `linked`).
    'exileTopEachPlayerLooked',
    // Superior Foes of Spider-Man (CR 701.13, 608.2c): "you may exile the top card of your library. If you do, ..." (`may` of an `exileTop`).
    'mayExileTop',
    'mayPlayWhenCast',
    // Manifest dread (CR 701.62a): "Look at the top two cards of your library. Manifest one of them, then put the rest into your graveyard" (`lookAtTop` `take.to` `manifest`).
    'lookTakeManifest',
    // CR 401.2, 115.1: "Look at the top three cards of target player's library, then put them back in any order" (`lookAndReorder.from`).
    'lookReorderFromPlayer',
    // CR 401.2, 608.2c: "Put one of those cards into your hand, one on top of your library, and one on the bottom of your library" (`lookAndSplit.top`).
    'lookSplitTop',
    // CR 401.4, 108.3: "Put all creatures on the bottom of their owners' libraries" (`moveToZone.ownersArrange`).
    'moveOwnersArrange',
    // Muse Vortex (CR 401.4, 400.7): "put the exiled instant and sorcery cards that weren't cast this way into your hand and the rest on the bottom of your library in a random order" (`moveToZone.restToBottomRandom`).
    'moveRestToBottomRandom',
    // CR 401.7, 706.2: "Put target creature into its owner's library just beneath the top X cards of that library" (`moveToZone.beneathTop`).
    'moveBeneathTop',
    // CR 122.6, 614.1c (Grave Endeavor): "... to the battlefield with a number of +1/+1 counters on it equal to that result" (`moveToZone.withCountersAmount`).
    'moveWithCountersAmount',
    // The First Tyrannic War (CR 107.3, 614.1c): "If its mana cost contains {X}, it enters with a number of +1/+1 counters on it" (`CountersAmount.ifXInManaCost`).
    'moveWithCountersIfX',
    // Issue 103: "You may put a commander you own from the command zone onto the battlefield." (`ChooseSelector` of cards in the command zone).
    'chooseFromCommandZone',
    // Ahoy Mateys deck, group 3 (Zara): "You may put a creature card from defending player's hand onto the battlefield" (`ChooseSelector.fromHandOf`).
    'chooseFromDefendersHand',
    // Tahngarth, First Mate: "choose a player or planeswalker that opponent is attacking. ~ is attacking that player or planeswalker" (`enterAttacking.amongAttacked`, CR 508.4).
    'enterAttackingThis',
    // "{T}: You choose target creature an opponent controls, and that opponent chooses target creature" (`TargetSpec.chosenByControllerOf`, CR 601.2c, 602.2b, 109.4).
    'targetChosenByControllerOf',
    // Volcanic Offering (CR 601.2c, 115.1): "target land of an opponent's choice you don't control" (`TargetSpec.chosenByAnOpponent`).
    'targetChosenByAnOpponent',
    // Grand Larceny deck, group B (Oblivion Sower): "put any number of land cards that player owns from exile onto the battlefield under your control" (`ChooseSelector.fromExileOf`).
    'chooseFromExileOwnedBy',
    // Yedora, Grave Gardener (CR 708.2, 708.3): "return it to the battlefield face down ... It's a Forest land" (`moveToZone.faceDownAs`).
    'moveFaceDownLand',
    // CR 701.40a (Scroll of Fate): "Manifest a card from your hand" (`moveToZone.faceDownAs` `manifest` of a `choose` from the hand).
    'manifestFromHand',
    // CR 708.2a, 708.3, 702.37e (Deathmist Raptor): "return this card from your graveyard to the battlefield ... face down" as a face-down creature that morph can turn up (`moveToZone.faceDownAs` `morph`).
    'moveFaceDownMorph',
    // CR 702.37b (Megamorph): a morph cost that puts a +1/+1 counter on the permanent as it is turned face up (`AlternativeCost.megamorph`).
    'megamorph',
    // CR 702.37e, 118.3 (Gift of Doom): "Morph—Sacrifice another creature.": a morph cost that sacrifices a permanent as the permanent is turned face up (`AlternativeCost.turnUpSacrifice`).
    'morphSacrifice',
    // CR 702.37e, 118.3: "Morph—Return two Islands you control to their owner's hand." (`AlternativeCost.turnUpReturn`).
    'morphReturn',
    // Issue 103: "Reveal cards from the top of your library until you reveal a creature card for each wild vote ... then shuffle the rest into your library" (`revealUntil` with `count` and `rest`).
    'revealUntilCount',
    // Capricious Efreet: "Destroy one of them at random" (`destroy.oneAtRandomWith`).
    'destroyOneAtRandom',
    // Widespread Panic: "that player puts a card from their hand on top of their library" (`putFromHandOnTop.player`).
    'putOnTopByPlayer',
    // "Reveal cards from the top of your library until you reveal X creature cards. Put all creature cards revealed this way into your graveyard, then put the rest on the bottom" (`revealUntil` with `put: 'graveyard'`).
    'revealUntilGraveyard',
    // Treasure Hunt (CR 701.20a, 608.2c): "Reveal cards ... until you reveal a nonland card, then put all cards revealed this way into your hand" (`revealUntil` with `rest: 'hand'`).
    'revealUntilRestHand',
    // Demonic Consultation (CR 701.13, 701.20a): "... and exile all other cards revealed this way" (`revealUntil` with `rest: 'exile'`).
    'revealUntilRestExile',
    // Issue 102 (Consuming Aberration): "Each opponent reveals cards from the top of their library until they reveal a land card, then puts those cards into their graveyard" (`revealUntil` with `perPlayer`).
    'revealUntilEachPlayer',
    // CR 401.4, 608.2d: "Put any number of cards from your hand on the bottom of your library, then draw that many cards plus one" (`putFromHandOnBottom` with `anyNumber`).
    'putFromHandOnBottomAny',
    // CR 401.4 (Dream Cache): "put two cards from your hand ... on the bottom of your library" (`putFromHandOnBottom` with `count`).
    'putFromHandOnBottomCount',
    // "Put the cards in your hand on the bottom of your library in any order" (CR 401.4, Arjun): `putFromHandOnBottom.all`.
    'putFromHandOnBottomAll',
    // Nightshade Assassin (CR 701.20a, 608.2d): "you may reveal X black cards in your hand. If you do, ..." (`handCards` with `anyNumber`).
    'handCardsAnyNumber',
    // Issue 102 (Diviner of Mist): "You may cast an instant or sorcery spell from your graveyard with mana value 4 or less without paying its mana cost. If that spell would be put into your graveyard, exile it instead" (`castFree` of a `choose` from the graveyard, with `exileInstead`).
    'castFreeFromGraveyard',
    // Spectral Arcanist (issue 178, CR 608.2g, 404.1): "cast an instant or sorcery spell ... from a graveyard without paying its mana cost": a `castFree` of the cards of every graveyard (`castFree.anyGraveyard`).
    'castFreeAnyGraveyard',
    // Strago and Relm (CR 608.2g, 613.1f): "If you cast a creature spell this way, it gains haste and ..." (`castFree.creatureGains`).
    'castFreeCreatureGains',
    // The Infamous Cruelclaw (CR 118.9, 701.9a): "You may cast that card by discarding a card rather than paying its mana cost" (`castFree.payInstead`).
    'castFreeDiscardInstead',
    // The Face of Boe (CR 702.62a): `castFree.suspendCost`.
    'castSuspendCost',
    // Amped Raptor (CR 118.9, 107.14): "You may cast that card by paying an amount of {E} equal to its mana value rather than paying its mana cost" (`castFree.energyForMana`).
    'castFreeEnergyForMana',
    // Eldrazi Incursion deck (Bismuth Mindrender, CR 118.9, 119.4): "You may cast that card by paying life equal to the spell's mana value rather than paying its mana cost" (`castFree.lifeForMana`).
    'castFreeLifeForMana',
    // Rod of Absorption (CR 608.2g, 202.3): "any number of spells from among cards exiled with this artifact with total mana value X or less" (`castFree.totalManaValueAtMost`).
    'castFreeTotalManaValue',
    // Rashmi and Ragavan (CR 202.3, 608.2g): "... if it's a spell with mana value less than the number of artifacts you control" (`castFree.manaValueBelow`).
    'castFreeManaValueBelow',
    // Grand Larceny deck, group B (Nashi, Moon Sage's Scion): "you may play one of those cards. If you cast a spell this way, pay life equal to its mana value rather than paying its mana cost" (`mayPlay.oneOf`, `mayPlay.lifeForMana`).
    'mayPlayOneLifeForMana',
    // Judith deck (Flameshape, CR 601.2, 611.2b): "For as long as they remain exiled, you may play them if you control a Wizard" (`mayPlay.onlyIf`).
    'mayPlayConditional',
    // Grand Larceny deck, group B (Silent-Blade Oni, Extract Brain): "You may cast a spell from among those cards without paying its mana cost" after looking at a hand (`castFree.fromHand`).
    'castFreeFromHand',
    // Sunbird's Invocation (CR 701.20a, 608.2g): "Reveal the top X cards of your library ... You may cast a spell ... from among cards revealed this way without paying its mana cost" (`lookAtTop` with `revealAll` and `take.to` `castFree`).
    'lookRevealCastFree',
    // Nalfeshnee (CR 707.10f, 613.1f): "If it's a permanent spell, the copy gains haste and ..." (`copySpell.permanentGains`).
    'copySpellPermanentGains',
    // Donal, Herald of Wings (CR 707.9b, 707.10f): "..., except the copy is a 1/1 Spirit in addition to its other types" (`copySpell.except`).
    'copySpellExcept',
    // Spinerock Tyrant (CR 707.10, 613.1f): "you may copy it. If you do, those spells gain wither" (`copySpell.bothGain`).
    'copySpellBothGain',
    // Issue 97 (Summon: Esper Valigarmanda): "You may cast an instant or sorcery card exiled with this Saga, and mana of any type can be spent to cast that spell" as an ability resolves (`castFree` with `paying`).
    'castPayingFromLinkedExile',
    // Counterpoint (CR 608.2g, 202.3, 608.2h): "cast a spell from your graveyard with mana value less than or equal to that spell's mana value without paying its mana cost" (`castFree` of a `choose` from the graveyard whose `manaValueAtMost` reads the mana value of a target).
    'castFreeManaValueOfTarget',
    // Mission Briefing (CR 608.2d, 601.2, 611.2a): "choose an instant or sorcery card in your graveyard. You may cast it this turn" (`mayCast` of a `choose` selector of the graveyard).
    'mayCastChosenFromGraveyard',
    // Issue 102 (Tasigur): "return a nonland card of an opponent's choice from your graveyard to your hand" (`ChooseSelector.chosenBy`).
    'chosenByOpponent',
    // Neyam Shai Murad (CR 608.2d, 603.2): "that player chooses a permanent card in your graveyard" (`ChooseSelector.chosenBy` 'triggerPlayer').
    'chosenByTriggerPlayer',
    // Roots of Wisdom (CR 608.2c): "return a land card from your graveyard to your hand. If you can't, ..." (`ChooseSelector.startsDid`).
    'chooseStartsDid',
    // Bounty of Skemfar (CR 701.20, 608.2c): "You may put up to one land card from among them onto the battlefield tapped and up to one Elf card from among them into your hand" (`lookAtTop` with `take.alsoHand`).
    'lookTakeAlsoHand',
    // "X can't be greater than the number of players in the game." (`SpellText.xAtMost`, CR 107.3a, 601.2b).
    'spellXAtMost',
    // "You may have ~ enter as a copy of any creature on the battlefield, except it enters with X additional +1/+1 counters on it" (`entersAsCopy.withX`, CR 707.9b, 107.3m).
    'copyEntersWithX',
    // "You may have ~ enter as a copy of any artifact or creature on the battlefield, except it's an artifact in addition to its other types" (`entersAsCopy.addTypes`, CR 707.9b, 205.1b).
    'copyEntersAddsTypes',
    // "You may have ~ enter tapped as a copy of any land on the battlefield" (`entersAsCopy.entersTapped`, CR 614.1c, 614.12).
    'copyEntersTapped',
    // "..., except it has ~'s other abilities" (`entersAsCopy.keepsOwnAbilities`, CR 707.9a).
    'copyEntersKeepsOwn',
    // "You may have ~ enter as a copy of any creature on the battlefield with mana value less than or equal to the amount of mana spent to cast ~" (`entersAsCopy.what.manaValueAtMost` of `manaSpent`, CR 202.3, 601.2h).
    'copyEntersManaSpent',
    // Ghired, Conclave Exile (CR 110.5b): "Populate. The token enters tapped" (`populate.tapped`).
    'populateTapped',
    // "You may have ~ enter as a copy of any creature card in your graveyard that was put there from the battlefield this turn, except her name is ~ and she's a legendary Trill in addition to her other types" (`entersAsCopy.fromGraveyard`, `keepName`, `addSupertypes`, CR 614.12, 707.9, 700.4).
    'copyEntersFromGraveyard',
    // The Master, Formed Anew: `entersAsCopy.fromExile`.
    'copyEntersFromExile',
    // "~ becomes a copy of target creature card in your graveyard with mana value X, except ... it has this ability" (`becomeCopy.withThisAbility`, CR 707.9b, 707.2).
    'becomeCopyWithThisAbility',
    // "As ~ enters, you may exile two creature cards from graveyards. If you do, it enters as a copy of one of those cards with a number of additional +1/+1 counters on it equal to the power of the other card" (`entersAsCopy.exileTwoFromGraveyards`, CR 614.12, 707.9b, 122.6).
    'copyEntersExilesTwo',
    // "..., except it has \"Other creatures with the same name as this creature are goaded.\"" (`entersAsCopy.addStatics`, CR 707.9b).
    'copyEntersAddsStatics',
    // "..., except it's an Illusion in addition to its other types and it has \"When this creature becomes the target of a spell or ability, sacrifice it.\"" (`entersAsCopy.addTriggered`, CR 707.9b).
    'copyEntersAddsTriggered',
    // "..., except it's an artifact and it has \"{T}: Add {U}.\"" (`entersAsCopy.addActivated`, CR 707.9b).
    'copyEntersAddsActivated',
    // "..., except it's a Vehicle artifact with crew 3 and it loses all other card types" (`entersAsCopy.setTypes`, CR 707.9b, 205.1a).
    'copyEntersSetsTypes',
    // Elsha of the Infinite (CR 601.3b): "If you cast a spell this way, you may cast it as though it had flash." (`castFromTopOfLibrary.asThoughFlash`).
    'castFromTopAsThoughFlash',
    // Grolnok, the Omnivore (CR 108.3, 601.2a): "You may play lands and cast spells from among cards you own in exile with croak counters on them." (`playFromExiledByYou.owned`, `anySpell`).
    'playFromExiledOwned',
    // Tinybones, Bauble Burglar (CR 108.3, 609.4b, 611.3a): "During your turn, you may play cards you don't own with stash counters on them from exile, and mana of any type can be spent to cast those spells." (`playFromExiledByYou.notOwned`, `anyManaType`, the `yourTurn` condition).
    'playFromExiledNotOwned',
    // Tinybones, Bauble Burglar (CR 400.7, 701.9a): "exile it from their graveyard" (`exile.fromZone`): only the card still in the graveyard.
    'exileFromZone',
    // Divine Reckoning (CR 101.4, 701.8): "Each player chooses a creature they control. Destroy the rest." (`sparePermanents.own.destroy`).
    'spareDestroysRest',
    // Wall of Stolen Identity (CR 603.12, 707.9): "You may have ~ enter as a copy of ... When you do, tap the copied creature ..." (`entersAsCopy.whenYouDo`).
    'copyEntersWhenYouDo',
    // Vesuvan Shapeshifter (CR 708.11, 707.9, 611.2a): "As ~ enters or is turned face up, you may choose another creature on the battlefield. If you do, until ~ is turned face down, it becomes a copy of that creature, except it has \"...\"" (`entersAsCopy.orTurnedFaceUp`, `untilTurnedFaceDown`).
    'copyAsTurnedFaceUp',
    // Vesuvan Shapeshifter (CR 611.2a, 708.8): "..., until ~ is turned face down, it becomes a copy of that creature" (`entersAsCopy.untilTurnedFaceDown`).
    'copyEntersUntilFaceDown',
    // Deadpool, Trading Card (CR 612.5): "As ~ enters, you may exchange his text box and another creature's" (`entersAsCopy.exchangeTextBox`).
    'exchangeTextBoxAsEnters',
    // Sudden Substitution (CR 701.12b, 112.2, 110.2b): "Exchange control of target noncreature spell and target creature. Then the spell's controller may choose new targets for it" (`exchangeControl` with a spell side, `chooseNewTargets.chooser`).
    'exchangeControlOfSpell',
    // Gilded Drake: "This ability still resolves if its target becomes illegal." (`exchangeControl.resolvesWithIllegalTarget`).
    'resolvesWithIllegalTarget',
    // "Gain control of target spell" (CR 112.2, Aethersnatch): `gainControl` of a spell on the stack.
    'gainControlOfSpell',
    // "... and the damage can't be prevented" (CR 615.12, Urza's Rage): `dealDamage.unpreventable`.
    'dealDamageUnpreventable',
    // "A source an opponent controls deals damage to you" (CR 113.7a, Awaken the Sky Tyrant): `dealtDamageToPlayer.sourceController`.
    'dealtDamageToPlayerBySourceController',
    // Shifting Grift (CR 701.12a, 115.3): "Exchange control of two target creatures" (`exchangeControl` without `second`: one target slot of two).
    'exchangeControlOfTwoTargets',
    // Rubinia Soulsinger (CR 611.2b): `gainControl.whileTapped`, "for as long as you control ~ and ~ remains tapped".
    'gainControlWhileTapped',
    // "Reveal the top X cards of your library. Put all land cards from among them onto the battlefield tapped" (`lookAtTop` with `take.all`, CR 701.20).
    'lookTakeAll',
    // "Reveal the top X cards of your library. You may put any number of permanent cards with mana value X or less from among them onto the battlefield" (`lookAtTop` with `take.any`, CR 701.20, 202.3).
    'lookTakeAny',
    // Moonlight Bargain (CR 119.4, 701.20e): "For each card, put that card into your graveyard unless you pay 2 life. Then put the rest into your hand" (`lookAtTop` with `take.payLife`).
    'lookTakePayLife',
    // Dihada (CR 608.2c): "Create a Treasure token for each card put into your graveyard this way" after a reveal whose rest goes to the graveyard (`lookAtTop.movedIsRest`).
    'lookTakeRestMoved',
    // Smelting Vat (CR 202.3, 608.2h): "Put up to two noncreature artifact cards with total mana value less than or equal to the sacrificed artifact's mana value from among them onto the battlefield" (`lookAtTop` with `take.totalManaValueAtMost`).
    'lookTakeTotalAtMost',
    // "If any of those cards shares a card type with that spell" (`objectMatches` of `moved` with `any` and `sharesCardTypeWith`, CR 205.2a, 608.2c).
    'movedSharesTypeWithSpell',
    // Liliana, Heretical Healer (CR 608.2c, 400.7j): "Exile ~, then return her to the battlefield transformed. If you do, ..." (`objectMatches.inZone` of `battlefield`).
    'objectMatchesOnBattlefield',
    // Cryptic Pursuit (CR 603.10a, 400.7): "exile it if it's an instant or sorcery card" in a trigger about a permanent that died (`objectMatches` of `triggerCard`).
    'objectMatchesTriggerCard',
    // Emissary of Grudges (CR 115.1, 608.2b): "if it targets you or a permanent you control" of a target spell or ability, read on resolution (`objectMatches` of a target slot of the stack, its filter `targetsPlayer` and `targetsObject`).
    'objectMatchesTargetsOfStack',
    // Issue 103: "Return it to the command zone at the beginning of the next end step." (`delayedTrigger` of a `moveToZone` to the command zone).
    'delayedReturnToCommandZone',
    // Leadership Vacuum (issue 202, CR 903.9, 400.3): "Target player returns each commander they control from the battlefield to the command zone" (a `moveToZone` of an `each` commander selector to the command zone).
    'moveToCommandZone',
    // Ahoy Mateys deck, group 3 (Zara): "Return that creature to its owner's hand at the beginning of the next end step" (a delayed `moveToZone` to the hand of the `moved` objects).
    'delayedReturnToHand',
    // Merciless Rage deck, group D (Gorgon Recluse): "destroy that creature at end of combat" (a delayed `destroy` of the `triggerSources` or the `triggerSubject`).
    'delayedDestroy',
    // D-433: "Tiered", a mode with a cost listed before its effect (`SpellMode.cost`, CR 700.2h, 702.183a).
    'modeCost',
    // CR 700.2b, 700.2d: "you may choose two. Each mode must target a different player." (`ModeChoice.allOrNone`, `differentTargets`).
    'modeAllOrNone',
    'modeDifferentTargets',
    // CR 700.2: "choose one at random" (`ModeChoice.random`): a mode drawn from the seeded generator as the triggered ability goes on the stack.
    'modeRandom',
    // Typhoid Mary, Fractured: "choose one at random. If you discarded a card this turn, you choose one instead" (`ModeChoice.randomUnlessDiscarded`).
    'modeRandomUnlessDiscarded',
    // Riku of Many Paths: "choose up to X, where X is the number of times you chose a mode for that spell" (`ModeChoice.maxTriggerSpellModes`).
    'modeMaxTriggerSpellModes',
    // Counter Blitz deck, group C: "the number of opponents who control a creature with power 4 or greater" (`eachPlayerControlling.opponentsOnly`, CR 102.2).
    'opponentsControlling',
    // Counter Blitz deck, group C: "The owner of target spell, nonland permanent, or card in a graveyard puts it on their choice of the top or bottom of their library" (CR 115.1, 108.3, 401.4): a `TargetSpec` `objectOrSpell` with a `card` half, and an `ownerPutsOnLibrary` that moves a spell or a graveyard card.
    'spellPermanentOrCard',
    // Counter Blitz deck, group C: "Escalate—Tap an untapped creature you control." (CR 702.120a, 118.3): the engine's `escalate` keyword with a `tapPermanents` cost, paid once for each mode chosen beyond the first.
    'escalateTapCost',
    // Grand Larceny deck, group D1: "Kicker {X}. X can't be 0." (CR 702.33a, 107.3a): the engine's `kicker` keyword with an {X} in its cost and `xNotZero`.
    'kickerX',
    // Subjective Reality deck (issue 209): "Commander ninjutsu {U}{B}" (CR 702.49d): the engine's `ninjutsu` keyword with `commander`, which also works from the command zone.
    'commanderNinjutsu',
    // Plunder the Graves deck: "Kicker—Sacrifice a creature." (CR 702.33a, 118.8, 701.21a): the engine's `kicker` keyword with a `sacrifice` cost, paid after the mana.
    'kickerSacrifice',
    // Eldrazi Incursion deck (issue 115): "Emerge {5}{U}{U}" (CR 702.119a): the `sacrificePermanents` alternative cost with `reduceByManaValue`.
    'emerge',
    // Plunder the Graves deck: "Kicker—Sacrifice a creature." (CR 702.33a, 118.8, 701.21a): the engine's `kicker` keyword with a `sacrifice` cost, paid after the mana.
    'kickerSacrifice',
    'kickerTap',
    'additionalExileX',
    // Counter Blitz deck, group C: "Each opponent chooses a creature with the greatest mana value among creatures they control. Return those creatures to their owners' hands" (CR 608.2d, 101.4): the engine's `moveToZone` with `player`, and `greatest` or `least` on its `choose`.
    'moveChoosePlayers',
    // Counter Blitz deck, group C: "Until your next turn, creatures can't attack you unless their controller pays {2} for each of those creatures" (CR 508.1d, 508.1h): the engine's `creaturesCantAttackYou` with `tax`.
    'attackTaxUntil',
    // D-488: "{B}, Sacrifice X creatures: ..." (`Cost` `sacrifice` with `countX`, CR 107.3a, 602.2b).
    'sacrificeX',
    // Archfiend of Spite: "... unless they sacrifice that many permanents of their choice" (`Cost` `sacrifice` with `countAmount` in an `unlessPays`, CR 701.21a, 118.12a, 608.2c).
    'unlessSacrificeAmount',
    // Belisarius Cawl: "{T}, Tap X untapped creatures you control: ..." (`Cost` `tapPermanents` with `countX`, CR 107.3a, 118.3, 602.2b).
    'tapCostX',
    // Issue 102 (Necropolis Fiend): "{X}, {T}, Exile X cards from your graveyard: ..." (`Cost` `exileFromGraveyard` with `countX`, CR 107.3a, 602.2b).
    'exileFromGraveyardX',
    // CR 107.3a, 202.3 (Osgir, the Reconstructor): "{X}, {T}, Exile an artifact card with mana value X from your graveyard: ..." (`Cost` `exileFromGraveyard` whose filter says `manaValueX`, the card named by `moved` in the effect).
    'exileFromGraveyardManaValueX',
    // Night Soil (CR 118.3, 404.1): "Exile two creature cards from a single graveyard" (`Cost` `exileFromGraveyard` with `singleGraveyard`).
    'exileFromSingleGraveyard',
    // Primal Vigor (CR 614.1a, 111.2): a doubling of the tokens every player would create (`tokensInstead` with `everyPlayer`).
    'tokensInsteadEveryPlayer',
    // Issue 114 (Sphinx of the Revelation): "{W}{U}{U}, {T}, Pay X {E}: ..." (`Cost` `energy` with `countX`, CR 107.3a, 107.14, 602.2b).
    'energyCostX',
    // Issue 101: "{4}{B}{B}{B}, Discard X cards: ..." (`Cost` `discard` with `countX`, CR 107.3a, 602.2b).
    'discardCostX',
    // Kozilek, the Great Distortion: "Discard a card with mana value X: Counter target spell with mana value X" (`Cost` `discard` with `manaValueOfTarget`, CR 202.3, 602.2b).
    'discardManaValueOfTarget',
    // D-491: "As an additional cost to cast this spell, you may sacrifice one or more creatures" (`Cost` `sacrifice` with `anyNumber`, CR 118.8, 601.2b).
    'optionalSacrifice',
    // Bankrupt in Blood: "As an additional cost to cast this spell, sacrifice two creatures" (`Cost` `sacrifice` with `count` in a face's `additionalCosts`, CR 118.8, 701.21a).
    'additionalSacrificeCount',
    // "As an additional cost to cast this spell, you may blight 1" (`Cost` `blight` with `optional`, CR 118.8, 701.68a), and "Ward—Blight 2" (CR 702.21a).
    'optionalBlight',
    // Redemptor Dreadnought: "As an additional cost to cast this spell, you may exile a creature card from your graveyard" (`exileFromGraveyard` with `optional` and `linked`).
    'optionalGraveyardExile',
    // "As an additional cost to cast this spell, you may waterbend {6}" (`Cost` `waterbend` with `optional`, CR 118.8, 601.2b): asked as the spell is cast, taps artifacts and creatures for its generic mana.
    'optionalWaterbend',
    // "As an additional cost to cast this spell, you may collect evidence 8" (`Cost` `collectEvidence` with `optional`, CR 701.59a, 118.8): asked as the spell is cast, exiles cards of the graveyard with total mana value 8 or greater.
    'optionalCollectEvidence',
    // "As an additional cost to cast this spell, you may remove any number of +1/+1 counters from among creatures you control. This spell costs {2} less to cast for each counter removed this way" (`Cost` `removeCountersReduction`, CR 118.8, 601.2f, 122.1).
    'optionalRemoveCountersReduction',
    // "Waterbend {6}: Draw a card." (`Cost` `waterbend` without `optional` in an activated ability, CR 701.67a, 602.2b): asked as the ability is activated, taps artifacts and creatures for its generic mana.
    'activatedWaterbend',
    // D-583: "{T}, Sacrifice one or more artifacts: ..." (`Cost` `sacrifice` with `anyNumber` and `atLeastOne` in an activated ability, CR 602.2b, 701.21a).
    'sacrificeOneOrMore',
    // "Sacrifice a Swamp and a Forest: ..." (`Cost` `sacrifice` with `alongside`, CR 701.21a, 118.3): a different permanent for each part.
    'sacrificeEach',
    // "Sacrifice three artifact tokens with different names: ..." (`Cost` `sacrifice` with `count` and `differentNames`, CR 201.2, 701.21a): no two permanents sacrificed share a name.
    'sacrificeDifferentNames',
    // D-511: "You may pay {1}. When you do, choose one —" (a `reflexive` effect with `modes`, and with `afterPayment` inside a `mayPay`, CR 603.12, 700.2b).
    'reflexiveModal',
    'reflexivePaid',
    'reflexiveRoll',
    // Behemoth of Vault 0 (CR 603.12, 115.1): "you may pay an amount of {E} equal to target ...'s mana value. When you do, destroy that permanent" (`reflexive.carriesTarget`).
    'reflexiveCarriesTarget',
    // CR 118.3, 608.2c (Timothar, Baron of Bats): "You may pay {1} and exile it. If you do, ..." (`mayPay` with `exiling`).
    'mayPayExiling',
    // CR 107.3f, 118.3 (Taj-Nar Swordsmith): paying {X} with X 0 is paying (`payAnyAmount` with `zeroPays`).
    'payZeroPays',
    // Issue 89: "Create a token. When you do, return ... attached to that token", "Return this card to the battlefield attached to that creature at the beginning of the next end step".
    'reflexiveMoved',
    // Espers to Magicite: "Exile each opponent's graveyard. When you do, ..." (a `reflexive` effect with `ifMoved`).
    'reflexiveIfMoved',
    // Yannik, Scavenging Sentinel (CR 603.12, 608.2h): "When you do, distribute X +1/+1 counters ..., where X is the exiled creature's power" (a `reflexive` effect with `carriesMovedFrom`).
    'reflexiveMovedFrom',
    // Explosion of Riches (CR 603.12): "Whenever a card is drawn this way, ..." (a `reflexive` effect with `perThisWay`: an ability for each card counted).
    'reflexivePerThisWay',
    'attachedToMoved',
    'delayedReturnAttached',
    // Ghired's Belligerence (CR 603.7c, 120.3): "Whenever a creature dealt damage this way dies this turn, ..." (`delayedDies.ifDamageDealt`).
    'delayedDiesIfDamageDealt',
    // CR 603.12 (Valentin, Dean of the Vein): "If a creature would die, exile it instead. When you do, you may pay {2}. If you do, create a token" (`wouldDie.alsoMayPay`).
    'wouldDieMayPay',
    // CR 614.1a, 608.2h (Ravenous Slime): "instead exile it and put a number of +1/+1 counters equal to that creature's power on this creature" (`wouldDie.alsoPowerCounters`).
    'wouldDieCounters',
    // CR 903.8, 601.2f (Myth Unbound): "Your commander costs {1} less to cast for each time it's been cast from the command zone this game" (`costReduction` with `commanderCasts` of `spell`).
    'commanderCostReduction',
    // CR 712.14a (Journey to Eternity): "return this card to the battlefield transformed" (`moveToZone.transformed`).
    'enterTransformed',
    // CR 400.7, 303.4: "Return enchanted creature card to the battlefield ..., attach this Aura to it" (Animate Dead): `moveToZone.putWithSource`, the permanent remembers the Aura.
    'putWithSource',
    // CR 303.4f (Retether): "Only creatures can be enchanted this way": `moveToZone.hostTypes`.
    'moveHostTypes',
    // CR 303.4f, 613.1d, 613.1f (Harold and Bob, First Numens): "It's an Aura enchantment with enchant Forest you control and \"...\" ~ loses all other abilities": `moveToZone.asAura`.
    'moveAsAura',
    // CR 205.1b, 613.1d, 613.4b (Dance of the Manse): "those permanents are 4/4 creatures in addition to their other types": `moveToZone.asCreature`.
    'moveAsCreature',
    // CR 303.4f, 303.4g (Liberated Livestock): "you may put an Aura card from your hand and/or graveyard onto the battlefield attached to it": a chosen card with `moveToZone.attachTo`.
    'attachedCardChoice',
    // CR 110.2a (The Beamtown Bullies): "target opponent whose turn it is puts target creature card ... onto the battlefield under their control" (`moveToZone.controlledBy`).
    'moveControlledBy',
    // CR 307.1, 603.7, 514.3a: "If you cast it any time a sorcery couldn't have been cast, the controller of the permanent it becomes sacrifices it at the beginning of the next cleanup step" (Necromancy).
    'flashSacrificeRider',
    // Tegwyll's Scouring: "by tapping three untapped creatures you control with flying" (`castAsThoughFlash.instantSpeedTap`).
    'flashTapCost',
    // Rout: "You may cast this spell as though it had flash if you pay {2} more to cast it" (`castAsThoughFlash.instantSpeedMana`).
    'flashManaCost',
  ],
  effectKinds: [
    'sequence',
    // Death Toll deck, group C: "... If an Insect card was milled this way, put a loyalty counter on ~ and repeat this process." (`repeatWhile`, CR 608.2c).
    'repeatWhile',
    'chooseObjects',
    'chooseCreatureType',
    // Oona, Queen of the Fae: "Choose a color" as an effect resolves (`chooseColor`, CR 105.1, 608.2d).
    'chooseColor',
    // Predict, Conundrum Sphinx: "Choose a card name" / "each player chooses a card name" as an effect resolves (`chooseCardName`, CR 201.4, 608.2d, 101.4).
    'chooseCardName',
    // Stinging Study: "the mana value of a commander you own on the battlefield or in the command zone" chosen as an effect resolves (`chooseCommanderValue`, CR 903.3, 608.2d).
    'chooseCommanderValue',
    // Expel the Interlopers: "Choose a number between 0 and 10" (`chooseNumber`, CR 608.2d).
    'chooseNumber',
    // Exit from Exile deck (Xenagos, the Reveler): "Add X mana in any combination of {R} and/or {G}" as an effect (`addManaCombination`).
    'addManaCombination',
    'dealDamage',
    'destroy',
    'exile',
    'sacrifice',
    // Slaughter the Strong: "Each player chooses any number of creatures they control with total power 4 or less, then sacrifices all other creatures they control" (`keepOrSacrifice`).
    'keepOrSacrifice',
    // Magus of the Balance: "Each player chooses a number of lands they control equal to the number of lands controlled by the player who controls the fewest, then sacrifices the rest" (`balance`).
    'balance',
    // Stick Together: "Each player chooses a party from among creatures they control, then sacrifices the rest" (`chooseParty`, CR 700.8d).
    'chooseParty',
    'moveToZone',
    'counter',
    'draw',
    'discard',
    // D-231: "Each player exiles a card from their graveyard" (Augusta).
    'exileOwnGraveyardCard',
    // Arcane Artisan: "target player exiles a card from their hand" (CR 701.13, 402.1).
    'exileOwnHandCard',
    // Rejoin the Fight: "each opponent chooses a creature card in your graveyard that hasn't been chosen".
    'eachOpponentChoosesGraveyardCard',
    // Decoy Gambit: "return that creature to its owner's hand unless its controller has you draw a card" (CR 101.4, 608.2d).
    'returnUnlessDraw',
    // Kynaios and Tiro of Meletis: "each player may put a land card from their hand onto the battlefield".
    'eachPlayerMayPutFromHand',
    // CR 101.4, 205.3m (Grave Sifter): each player returns cards of the creature type they chose.
    'eachPlayerReturnsFromGraveyard',
    // D-231: Tragic Arrogance's choices of the permanents to keep and the sacrifice of the rest.
    'sparePermanents',
    // D-232: Coin of Fate's "An opponent chooses one of the exiled cards ...".
    'splitCostExiled',
    // D-272: Dawnbreak Reclaimer's "choose a creature card in an opponent's graveyard, then that player chooses ...".
    'returnGraveyardPair',
    // D-234: "Any number of other target creatures you control phase out." (CR 702.26).
    'phaseOut',
    'phaseIn',
    // D-235: the level bar of a Class (CR 716) and "exile a card from your graveyard at random".
    'gainLevel',
    // CR 719.3a: "this Case becomes solved".
    'solve',
    // CR 702.143d (Ethereal Valkyrie): "It becomes foretold. Its foretell cost is its mana cost reduced by {2}."
    'becomeForetold',
    // D-445: "Monstrosity N" (CR 701.37).
    'monstrosity',
    // CR 701.64: "Harness ~."
    'harness',
    'renown',
    // CR 702.171a: "This permanent becomes saddled until end of turn".
    'saddle',
    'exileRandomFromGraveyard',
    'chooseRandomFromGraveyard',
    'randomSplit',
    // D-393 (provisional): "that source's controller exiles a card from their hand at random" (CR 701.13).
    'exileRandomFromHand',
    // D-232: Spirit of Resilience's "become a copy of an artifact or creature card from among those cards".
    'becomeCopyOfCard',
    // Triumph of Saint Katherine (CR 406.3, 701.24): "exile it and the top six cards of your library in a face-down pile ... shuffle that pile and put it back on top".
    'exilePileShuffleBack',
    // Jeskai Infiltrator (CR 701.40, 701.24): "exile it and the top card of your library in a face-down pile, shuffle that pile, then manifest those cards".
    'exilePileManifest',
    // Planeswalker's Mischief (CR 701.20a): a card revealed at random from a hand, and what follows when it matches.
    'revealRandomFromHand',
    'gainLife',
    // D-201: "Target player's life total becomes N" (CR 119.5).
    'setLifeTotal',
    // CR 701.12g: "Exchange target opponent's life total with this creature's toughness".
    'exchangeLifeWithPt',
    // CR 701.12g (Serene Master): "exchange its power and the power of target creature it's blocking".
    'exchangePower',
    // CR 101.4, 613.1b (Order of Succession): "each player chooses a creature controlled by the next player in that direction".
    'eachPlayerChoosesFromNext',
    // CR 119.4, 701.24 (Lim-Dûl's Vault): look, pay life to look again, then shuffle and put the last cards on top.
    'lookPayLifeRedraw',
    // CR 701.12a: "Two target players exchange life totals".
    'exchangeLifeTotals',
    // Reverse the Sands: "Redistribute any number of players' life totals."
    'redistributeLifeTotals',
    'loseLife',
    // D-269: "Each player this creature attacked this turn loses the game." (CR 104.3e).
    'loseGame',
    // "You win the game." (CR 104.2b).
    'winGame',
    // D-278: "Exile them, then meld them into X." (CR 701.42a).
    'meld',
    'tap',
    // Nihiloor (CR 603.12, 608.2d): "For each opponent, tap up to one untapped creature you control. When you do, ..." (`tapForEachOpponent`).
    'tapForEachOpponent',
    'untap',
    'removeAllCounters',
    // Nexus Mentality: "Move all counters from target nonland permanent you control onto another target nonland permanent you control" (CR 122.1, 122.6).
    'moveAllCounters',
    // Zack Fair: "Put ~'s counters on that creature" (CR 122.1, 113.7a): the counters a permanent had, as it last was.
    'putCountersOf',
    // CR 122.5, 122.1 (Nesting Grounds, Eventide's Shadow, Glissa Sunslayer): the controller chooses which counters to move or remove.
    'moveCounter',
    'removeChosenCounters',
    'addChosenCounters',
    'removeAllPlayerCounters',
    // CR 122.1i, 728.1: "Target player loses all rad counters" (`removeAllRadCounters`), "You get three rad counters" (`gainRad`) and the effect of the inherent rad ability.
    'removeAllRadCounters',
    'gainRad',
    'resolveRadiation',
    // Galadriel group 3: "Remove a number of loyalty counters equal to that card's mana value from ~" (CR 122.1).
    'removeCounters',
    // D-209: "You get {E}{E}" (`gainEnergy`) and "connives" (`connive`).
    'gainEnergy',
    // CR 122.1: "You get an experience counter" (`gainExperience`).
    'gainExperience',
    // Issue 105: "Double the number of each kind of counter you have" (`doublePlayerCounters`).
    'doublePlayerCounters',
    // CR 122.1: "They get a number of poison counters equal to the difference" (`givePoison`).
    'givePoison',
    // CR 702.179c: "Increase your speed by 1" (`increaseSpeed`).
    'increaseSpeed',
    // "You have no maximum hand size for the rest of the game" (CR 402.2).
    'noMaxHandSizeForGame',
    // "You have no maximum hand size until your next turn" (CR 402.2, 611.2a, 500.1).
    'noMaxHandSizeUntilYourNextTurn',
    'connive',
    // D-213: "for each creature target player controls, create a token that's a copy of that creature, except ..." (`createCopies`).
    'createCopies',
    // D-210: "each player may ...", "target opponent may have you ..." (`playersMay`).
    'playersMay',
    'addMana',
    'addCounters',
    'doubleCounters',
    // CR 701.63 (Warden of the Grove).
    'endure',
    'modifyPt',
    'setPt',
    // CR 613.4d: "Switch this creature's power and toughness until end of turn" (`switchPt`).
    'switchPt',
    'loseAllAbilities',
    // D-649: "creatures your opponents control lose hexproof and shroud and can't have hexproof or shroud" (CR 702.11b, 702.18a).
    'loseHexproofShroud',
    // CR 613.1f: "Permanents your opponents control lose hexproof and indestructible until end of turn" (`loseKeywordEffect`).
    'loseKeywordEffect',
    // `setTypes` runs both the replacing form and `additive: true` (CR 205.1b, Crew's "becomes an
    // artifact creature"); `additive` is an option of the node, not a kind, so it has no `FeatureRef`.
    'setTypes',
    'setColors',
    // CR 612, 613.1c (New Blood): "Change the text of that creature by replacing all instances of one creature type with Vampire" (`changeText`, layer 3).
    'changeText',
    'grantKeyword',
    // D-230: Backup's grant of the abilities printed below it, until end of turn. D-275 (CR 611.2a): the static abilities cantLoseGame and
    // opponentsCantWin given for the rest of the game (`duration: 'permanent'`).
    'grantAbility',
    'restrict',
    // Hylda group 3 (CR 702.11b): "You gain hexproof until end of turn", a player's hexproof for the turn.
    'grantPlayerHexproof',
    // CR 601.3b (Alchemist's Refuge): "You may cast spells this turn as though they had flash."
    'grantCastAsThoughFlash',
    // CR 606.3 (Jace's Machinations): "Until end of turn, you may activate loyalty abilities of Jace planeswalkers you control ... any time you could cast an instant."
    'grantInstantSpeedLoyalty',
    // CR 401.5, 305.1, 601.3, 118.9 (Gwenom, Remorseless): "until end of turn, you may look at the top card of your library any time and you may play cards from the top of your
    // library. If you cast a spell this way, pay life equal to its mana value rather than pay its mana cost."
    'grantPlayFromLibraryTop',
    // CR 614.1c, 614.12: "Until your next turn, each creature you control enters with an additional +1/+1 counter on it."
    'grantEntersWithCounters',
    // CR 605.1a, 118.3 (Channel): "Until end of turn, any time you could activate a mana ability, you may pay 1 life. If you do, add {C}."
    'grantPlayerManaAbility',
    // D-639: "Goad target creature" (CR 701.15).
    'goad',
    // CR 611.2b (Immortal Obligation): "For as long as that creature has a duty counter on it, it is goaded, can't attack you or a permanent you control, and can't block creatures you control."
    'heldByCounter',

    // CR 701.60: "Suspect target creature."
    'suspect',
    // CR 701.15a (Serene Sleuth): "each creature you control is no longer goaded".
    'endGoad',
    // CR 506.4 (Observed Stasis): "Remove enchanted creature from combat."
    'removeFromCombat',
    'grantPlayerProtectionEverything',
    // Guardian Archon: "You ... gain protection from the chosen player until end of turn" (`grantPlayerProtectionFromChosenPlayer`, CR 702.16k).
    'grantPlayerProtectionFromChosenPlayer',
    // Eon Frolicker: "Until your next turn, you and planeswalkers you control gain protection from that player" (`grantProtectionFromPlayer`, CR 702.16k).
    'grantProtectionFromPlayer',
    // Seht's Tiger: "You gain protection from the color of your choice until end of turn" (`grantPlayerProtectionFromChosenColor`, CR 702.16).
    'grantPlayerProtectionFromChosenColor',
    'preventPlayerLifeTotalChange',
    // CR 101.2: "You can't cast additional spells this turn."
    'playerCantCastSpells',
    // CR 119.7: "Your opponents can't gain life this turn."
    'playerCantGainLife',
    // Everybody Lives!: "Players can't lose life this turn and players can't lose the game or win the game this turn."
    'playerCantLose',
    // Angel's Grace: damage takes a life total down to 1 at the lowest (CR 614.1a, 120.3a).
    'playerDamageLifeFloor',
    // The Last Agni Kai: unspent mana of a color stays in a pool for the turn (CR 500.5, 106.4).
    'playerKeepsUnspentMana',
    // D-179: "Until your next turn, creatures your opponents control attack each combat if able and attack a player other than you if able".
    'requireAttack',
    // CR 508.1d, 701.26a: "choose an opponent at random that this creature didn't attack during your last combat ... attacks that player this combat if able".
    'attackRandomOpponent',
    // "During target opponent's next turn, creatures that player controls attack this planeswalker if able" (CR 508.1d).
    'requireAttackSource',
    // Gideon, Battle-Forged: "Up to one target creature an opponent controls attacks ~ during its controller's next turn if able" (CR 508.1d).
    'requireObjectsAttackSource',
    'requireObjectsAttackPlayer',
    // "Until your next turn, creatures can't attack you." (CR 508.1a, 611.2a, Chronomantic Escape).
    'creaturesCantAttackYou',
    'attackOnlyNearestOpponent',
    // CR 509.1b (Mirri, Weatherlight Duelist): "each opponent can't block with more than one creature this combat"; CR 509.1c (Grappling Hook): "block it this turn if able".
    'limitBlockers',
    'requireBlockOf',
    // War Cadence (CR 509.1d, 611.2c): "This turn, creatures can't block unless their controller pays {X} for each blocking creature they control".
    'blockTaxThisTurn',
    'rememberDirection',
    // CR 609.4, 611.2c (Wakestone Gargoyle): "Creatures you control with defender can attack this turn as though they didn't have defender", a group effect that reaches creatures that match later.
    'restrictGroup',
    // D-519: "Until your next turn, creatures your opponents control enter tapped".
    'permanentsEnterTapped',
    // Issue 101: "Until end of turn, if one or more tokens would be created under your control, twice that many are created instead" (CR 614.1a).
    'doubleTokens',
    // Crafty Cutpurse: "Each token that would be created under an opponent's control this turn is created under your control instead" (CR 614.1a, 111.2).
    'redirectOpponentTokens',
    // D-189: "Gain control of target creature until end of turn", "... until the end of your next turn", "... for as long as you control this" (CR 613.1b).
    'gainControl',
    // Galadriel group 3: "Exchange control of this enchantment and target nonland permanent" (CR 701.12a, 701.12b).
    'exchangeControl',
    // "You and that opponent each gain control of all creatures the other controls until end of turn" (CR 701.12a, 613.1b).
    'exchangeControlOfAll',
    // Adapt (CR 701.46a) and Biomancer's Familiar's "it adapts as though it had no +1/+1 counters on it".
    'adapt',
    'adaptAsThoughFresh',
    'flickerWithAuras',
    // Exchange of Words (CR 612.5, 613.1c): "exchange the text boxes of those creatures" (`exchangeTextBoxes`, layer 3).
    'exchangeTextBoxes',
    // Space Beleren: "Creatures in each sector can be blocked this turn only by creatures in the same sector" (`blockSameSector`).
    'blockSameSector',
    // D-628: "each player gains control of all creatures they own" (CR 613.1b).
    'returnControlToOwners',
    // Aminatou, the Fateshifter (CR 613.1b, 101.4): control passes around the table in a chosen direction.
    'rotateControl',
    'shuffle',
    // Mordenkainen (CR 701.12d, 701.12f): "Exchange your hand and library".
    'exchangeHandAndLibrary',
    // D-271: "roll a four-sided die" (CR 706.1, 706.2) and, read by `dieResult`, "if the result is 1".
    'rollDie',
    // Reckless Endeavor (CR 706.3): the choice of one of two dice is the engine's own `pickDieResult`.
    'pickDieResult',
    'eachPlayerRollsBarHighest',
    // Berserker's Frenzy (CR 509.1): "You choose which creatures block this turn and how those creatures block."
    'controlBlocks',
    // Master Warcraft (CR 508.1): "You choose which creatures attack this turn."
    'controlAttacks',
    // CR 705.2: "flip a coin" (`coinFlip`, one for each call under a `chooseOne`) and "whenever you win a coin flip" (`winsCoinFlip`).
    'coinFlip',
    // "... unless you pay {3} and repeat this process" (Crooked Scales, CR 118.12a).
    'repeatable',
    // Trade Secrets (CR 608.2c): another player's "may repeat this process".
    'repeatProcess',
    // CR 701.30: "clash with an opponent" and, read by `clashWon`, "if you win".
    'clash',
    // Pollen Lullaby (CR 502.3): "creatures that player controls don't untap", the clashed player's.
    'creaturesDontUntap',
    // Gomazoa (CR 701.24): itself and the creatures it blocks into their owners' libraries.
    'shuffleSelfAndBlocked',
    'scry',
    'surveil',
    // Issue 81 (Map token, Restless Anchorage): "target creature you control explores" (CR 701.44).
    'explore',
    // Issue 81 (Plan for All Outcomes): "the owner of target permanent puts it on their choice of the top or bottom of their library".
    'ownerPutsOnLibrary',
    'lookAndReorder',
    'lookAndSplit',
    // D-303: "Reveal the top five cards of your library. An opponent separates those cards into two piles. Put one pile into your hand and the other into your graveyard." (CR 700.3).
    'revealAndSeparate',
    // Manifold Insights (CR 101.4): each opponent in turn order chooses a different card from the revealed top cards.
    'revealOpponentsChoose',
    // Boneyard Parley (CR 700.3): "An opponent separates those cards into two piles. Put all cards from the pile of your choice onto the battlefield under your control and the rest into their owners' graveyards."
    'separateMovedPiles',
    'putFromHandOnTop',
    // Sylvan Library: "For each of those cards, pay 4 life or put the card on top of your library".
    'payLifeOrPutOnTop',
    // Stillness in Motion: "put five cards from your graveyard on top of your library in any order".
    'putFromGraveyardOnTop',
    'exchangeHandWithLibraryTop',
    'secretNumbers',
    // Issue 81 (Jace, Multiverse Architect): "put a card from your hand on the bottom of your library".
    'putFromHandOnBottom',
    // Issue 81 (Jace, Multiverse Architect): "creatures they control can't attack Jaces you control this turn".
    'cantAttackPlaneswalkers',
    // Riders of Rohan deck, group B (Call for Aid): "You can't attack that player this turn", "You can't sacrifice those creatures this turn".
    'youCantAttackPlayers',
    'youCantSacrifice',
    // The Black Gate (CR 608.2d, 509.1b): "Choose a player with the most life or tied for most life" and "can't be blocked by creatures that player controls this turn".
    'choosePlayer',
    // Vial Smasher the Fierce: "choose an opponent at random" (`choosePlayer` with `random`) and damage to that player or a planeswalker they control.
    'dealDamageToChosenPlayerOrPlaneswalker',
    'cantBeBlockedByPlayer',
    'createToken',
    'search',
    'attach',
    // Cass, Hand of Vengeance (CR 701.3, 608.2d): `attachChosen`, "attach any number of Equipment that were attached to it to that creature".
    'attachChosen',
    // CR 701.3d, 702.151a (Reconfigure): `unattach`.
    'unattach',
    // Maddening Hex (CR 303.4m, 701.3): `attachToRandomOpponent`, "attach this Aura to another one of your opponents chosen at random".
    'attachToRandomOpponent',
    // Archnemesis (CR 303.4m, 701.3): `attachToPlayer`, "you may attach this Aura to that player".
    'attachToPlayer',
    'transform',
    // CR 710, 110.5 (the flip card status, not a coin flip): `flip`.
    'flip',
    'conditional',
    'counterUnlessPays',
    // D-111: "[do something] unless that player pays [cost]" (CR 118.12a).
    'unlessPays',
    'becomeCopy',
    'preventDamage',
    // CR 614.9 (Gideon's Sacrifice): "all damage that would be dealt this turn to you and permanents you control is dealt to the chosen permanent instead" (`redirectDamageTo`).
    'redirectDamageTo',
    // CR 614.1a, 614.5 (Isengard Unleashed): "if a source you control would deal damage this turn to an opponent or a permanent an opponent controls, it deals triple that damage instead" (`multiplyDamageThisTurn`).
    'multiplyDamageThisTurn',
    // CR 614.1a, 611.2a (Lightning, Army of One): double damage to one player and their permanents until your next turn.
    'multiplyDamageToPlayer',
    // D-120: regenerate (CR 701.19), "you may pay [cost]. If you do" (Extort) and Cascade (CR 702.85a).
    'regenerate',
    'mayPay',
    'cascade',
    // D-129: copying a spell (CR 707.10) and Storm (CR 702.40a), the effect of the engine's expansion of the keyword.
    'copySpell',
    // Ulalek, Fused Atrocity: "copy all spells you control, then copy all other activated and triggered abilities you control" (CR 707.10, 707.10c).
    'copyStackObjects',
    // D-439: "exile that card instead of putting it into your graveyard as it resolves. If you do, return it to your hand at the beginning of the next end step" (`exileOnResolve`).
    'exileOnResolve',
    // Unbound Flourishing: "double the value of X" (`doubleSpellX`, CR 107.3).
    'doubleSpellX',
    // D-651: "Exile this spell with three time counters on it" (CR 608.2n, 122.1).
    'exileSpellWithTimeCounters',
    // Haunting Imitation: "return ~ to its owner's hand" as a spell finishes resolving (CR 608.2n).
    'returnThisSpellToHand',
    // D-181: "Change the target of target spell or ability with a single target" (CR 115.7a).
    'changeTarget',
    // CR 115.7d: "You may choose new targets for any number of other spells and/or abilities" (Boltbender).
    'chooseNewTargets',
    // Psychic Battle (CR 115.7d, 202.3): the player with the greatest revealed mana value may change the targets.
    'revealTopHighestChangesTargets',
    'storm',
    // D-129: Replicate (CR 702.56a), the effect of the engine's expansion of the keyword.
    'replicate',
    // D-124: Unearth (CR 702.84a), the effect of the engine's expansion of the keyword.
    'unearth',
    // D-185: Encore (CR 702.141a), the effect of the engine's expansion of the keyword.
    'encore',
    // D-127: Cumulative upkeep (CR 702.24a), the effect of the engine's expansion of the keyword.
    'cumulativeUpkeep',
    // D-127: "you become the monarch" (CR 725).
    'becomeMonarch',
    // Planeswalk, chaos ensues and the planar die (CR 701.31a, 901): understood, nothing happens in a game with no planar deck.
    'planechase',
    // "You take the initiative" (CR 726) and "venture into Undercity" (CR 701.49, 309).
    'takeInitiative',
    // Avatar: "earthbend N" (a land becomes a 0/0 haste land creature with counters, returning when it dies or is exiled).
    'earthbend',
    'venture',
    // CR 500.7: "take an extra turn after this one".
    'extraTurn',
    // Aeon Engine: "reverse the game's turn order".
    'reverseTurnOrder',
    // CR 614.10: "you skip your next two turns".
    'skipTurns',
    // CR 614.10: "each opponent skips their next untap step".
    'skipNextUntapStep',
    'controlNextTurn',
    'sacrificeRandomPile',
    'skipThisTurn',
    // Issue 97 (Kefka): "each player who owns a spell you cast this way loses life equal to its mana value".
    'loseLifeManaValue',
    // D-131: "mill N cards" (CR 701.17).
    'mill',
    // D-309: "manifest the top card of your library" (CR 701.40), and the face-down permanent it makes.
    'manifest',
    // CR 701.40g, 708.8: "turn that creature face up" (`turnFaceUp`), the effect that turns a face-down permanent face up with no cost paid.
    'turnFaceUp',
    // CR 708.2a, 708.2b: "turn ~ face down" (`turnFaceDown`), the effect that turns a face-up permanent into a face-down 2/2 creature.
    'turnFaceDown',
    'putTopFaceDown',
    // D-128: an effect that creates a delayed triggered ability (CR 603.7): "at the beginning of the next turn's upkeep".
    'delayedTrigger',
    'prepare',
    // D-654: "copy it. You may cast the copy without paying its mana cost" (CR 707.12).
    'copyCardAndCast',
    // Paradigm: the copy of a card named by its card (engine-only, `rules/paradigm.ts`).
    'copyCardByIdAndCast',
    // D-660: "each player exiles cards from the top of their library until they exile a nonland card" and "an opponent chooses a nonland card exiled this way".
    'exileUntilFound',
    // Tainted Pact (CR 701.13): exile the top card, take it or go on (`exileTopOrTake`).
    'exileTopOrTake',
    'opponentChoosesCard',
    // Grand Larceny deck, group B (Extract Brain, Silent-Blade Oni): "target opponent chooses X cards from their hand" and "look at that player's hand".
    'handCards',
    // D-663: "exile the top four cards in a face-down pile, then ... in a face-up pile. An opponent chooses one of those piles" (CR 700.3).
    'exilePiles',
    'opponentsSacrificePile',
    // D-661: "as many times as you choose, you may exile the top card of your library".
    'exileTopAnyNumber',
    // D-662: "whenever a creature you control deals combat damage to a player this turn, ..." (CR 603.7).
    'delayedCombatDamageTurn',
    // Issue 144: "whenever a creature you control deals combat damage to that player this turn, ..." (CR 603.7c).
    'delayedCombatDamageToPlayer',
    // Forth Eorlingas!: "whenever one or more creatures you control deal combat damage to one or more players this turn, ..." (CR 603.7, 603.2c).
    'delayedCombatDamageBatchTurn',
    // Massacre Girl: "whenever a creature dies this turn, ..." (CR 603.7, 603.10a).
    'delayedDiesTurn',
    // Vizkopa Guildmage: "whenever you gain life this turn, ..." (CR 603.7, 119.9).
    'delayedLifeGainTurn',
    // Theoretical Duplication: "whenever a nontoken creature an opponent controls enters this turn, ..." (CR 603.7, 603.6a).
    'delayedEntersTurn',
    // Noxious Assault: "whenever a creature blocks this turn, ..." (CR 603.7, 509.1g).
    'delayedBlocksTurn',
    // Indulge: "whenever a creature you control attacks this turn, ..." (CR 603.7, 508.1).
    'delayedAttacksTurn',
    // Okoye, Mighty and Adored (CR 603.7, 603.7c, 508.1b): "Whenever that creature attacks the monarch this turn, ...".
    'delayedAttacksPlayerWith',
    'delayedCombatDamage',
    // Together Forever (CR 603.7, 603.7c): "When that creature dies this turn, return that card to its owner's hand."
    'delayedDies',
    // Lucius the Eternal (CR 603.7, 603.7c): "When that creature leaves the battlefield, return this card from exile to the battlefield."
    'delayedLeaves',
    // Ray of Command (CR 603.7, 613.1b): "When you lose control of the creature, tap it."
    'delayedLosesControl',
    'forEachPlayer',
    // CR 705.2, 101.4 (Mutalith Vortex Beast): "Flip a coin for each opponent you have. For each flip you win, ... For each flip you lose, ..."
    'coinFlipPerOpponent',
    // CR 608.2c, 701.38b: "For each Redhorn Pass vote, search your library ..." (the effect repeated a number of times).
    'repeat',
    // CR 608.2c, 400.7j: "For each of those tokens, ..." (the effect done for each token the effects before it made).
    'forEachCreatedToken',
    // CR 608.2c, 701.3a (Inventory Management): "For each Aura and Equipment you control, you may attach it to ..." (`forEachObject`).
    'forEachObject',
    // CR 122.1, 608.2c: "for each kind of counter on ..." (`forEachCounterKind`).
    'forEachCounterKind',
    // CR 122.1, 608.2d (Aven Courier, Contractual Safeguard, Crystalline Giant): "choose a kind of counter ..." (`chooseCounterKind`).
    'chooseCounterKind',
    // D-336: "when you next cast an instant or sorcery spell this turn, copy that spell" (CR 603.7).
    'delayedCast',
    // Jaya's Phoenix, Leori, Repeated Reverberation: "copy the next loyalty ability you activate this turn" (`delayedCopy`, CR 603.7, 707.10).
    'delayedCopy',
    // Jace, Architect of Thought: "until your next turn, whenever a creature an opponent controls attacks, it gets -1/-0 until end of turn" (`delayedAttackerPump`).
    'delayedAttackerPump',
    // CR 702.44a, 702.44d: "it gains sunburst" (a spell on the stack gains the keyword whose counters its permanent enters with).
    'spellGainsKeyword',
    // CR 613.1f, 603.6a (Galea, Kindler of Hope): "it gains 'When this Equipment enters, attach it to target creature you control'" (a spell gains a triggered ability).
    'spellGainsAbility',
    // D-128: the engine's own abilities of Suspend (CR 702.62a) and Madness (CR 702.35a), found from exile.
    'removeTimeCounter',
    'castExiled',
    // D-135: "you may [do something]", reflexive triggers ("when you do") and a cast permission for a card in the graveyard.
    'may',
    'reflexive',
    'mayCast',
    // Issue 159: "You may cast Zombie spells from your graveyard this turn".
    'mayCastSpells',
    // Yusri, Fortune's Flame: "You may cast spells from your hand this turn without paying their mana costs".
    'mayCastHandFree',
    // Impulsive Maneuvers: "the next time that creature would deal combat damage this turn, it deals double that damage instead" (`doubleNextCombatDamage`, CR 614.1a, 615.8, 510.2).
    'doubleNextCombatDamage',
    // Locke, Treasure Hunter: "Until end of turn, you may cast a spell from among those cards" after a mill (one spell, whoever owns the cards).
    'mayCastOneMilled',
    // Issue 159: "this creature gains all activated abilities of that card until end of turn".
    'gainActivatedAbilitiesOf',
    // "Each instant and sorcery card in your graveyard gains flashback until end of turn. The flashback cost is equal to its mana cost." (CR 702.34a).
    'gainFlashbackFromManaCost',
    // Ghost Ark (CR 702.84a): "each artifact creature card in your graveyard gains unearth {3} until end of turn".
    'gainUnearth',
    // Filigree Racer: "target instant or sorcery card in your graveyard gains jump-start until end of turn" (CR 702.133a).
    'gainJumpStart',
    // "Target instant or sorcery card in your graveyard gains flashback until end of turn. The flashback cost is equal to its mana cost." (CR 702.34a).
    'gainFlashbackToTarget',
    // Ahoy Mateys deck: "until end of turn, each creature card in your graveyard gains escape" (CR 702.138a).
    'gainEscape',
    // Desdemona, Freedom's Edge: "target creature card in your graveyard gains escape until end of turn. The escape cost is equal to its mana cost plus exile two other cards" (CR 702.138a).
    'gainEscapeFromManaCost',
    // D-139: "look at the top six cards of your library. You may reveal an artifact card from among them and put it into your hand".
    'lookAtTop',
    // D-139: "you may reselect which player or permanent target attacking creature is attacking" (CR 508.7).
    'reselectAttack',
    // Issue 81 (Dack Fayden): "choose a different opponent for each of those permanents; each opponent gains control of theirs".
    'assignControlToOpponents',
    // D-175: "create a Food token or a Treasure token": the controller chooses one of the instructions as it resolves (CR 608.2d).
    'chooseOne',
    // CR 701.55 (Face a Villainous Choice).
    'villainousChoice',
    // D-194: "starting with you, each player votes for profit or security" (CR 701.38a).
    'vote',
    'secretNumberGuess',
    // CR 701.38a, 701.38b: "each player votes for a player", "secretly votes for a creature you don't control" (Círdan the Shipwright, Trap the Trespassers).
    'voteFor',
    // CR 101.4, 608.2d: "each opponent chooses fame or fortune" (Seize the Spotlight).
    'eachPlayerChooses',
    // D-196: "The Ring tempts you" (CR 701.54a), and the engine's own sacrifice at end of combat of the Ring's third ability.
    'ringTempts',
    // D-286: "you may pair this creature with another unpaired creature you control" (CR 702.95a): the engine's effect of the two abilities soulbond stands for.
    'pair',
    // D-201: "Empower Jace N" (CR 701.71a).
    'empowerJace',
    // D-367: "amass Zombies 1" (CR 701.47a).
    'amass',
    // D-627: "Populate" (CR 701.36).
    'populate',
    // CR 701.39a: "bolster 2".
    'bolster',
    // CR 608.2d (Vastwood Hydra): "distribute a number of +1/+1 counters ... among any number of creatures you control", chosen as the effect resolves.
    'distributeCountersAmong',
    // Keyword action assimilate (the reminder text of the Star Trek Borg cards is the rule): "Assimilate that card."
    'assimilate',
    // CR 401.4, 701.20a (Gift of Perfection): "Then each opponent puts the other cards they revealed this way on the bottom of their library in a random order."
    'bottomRevealed',
    // "Blight 1" as an instruction (CR 701.68a).
    'blight',
    // Issue 208: "You may play an additional land this turn." (CR 305.2).
    'additionalLandDropThisTurn',
    // Exit from Exile deck (Stomp): "Damage can't be prevented this turn." (CR 615.12).
    'damageCantBePreventedThisTurn',
    // Domri, Anarch of Bolas: "Creature spells you cast this turn can't be countered." (CR 101.2, 701.6a).
    'spellsCantBeCounteredThisTurn',
    // Issue 230: "Move any number of +1/+1 counters from this creature onto other creatures" (CR 122.1).
    'moveCountersOnto',
    // Gatewatch Beacon: "move a loyalty counter from this artifact onto that planeswalker" (CR 122.1).
    'moveCounterFromThis',
    'forgetLoyaltyActivations',
    // Kaito, Dancing Shadow: "you may activate loyalty abilities of ~ twice this turn rather than only once" (CR 606.3).
    'loyaltyTimesThisTurn',
    // Urza Assembles the Titans: "you may activate the loyalty abilities of planeswalkers you control twice this turn rather than only once" (CR 606.3, 611.2c).
    'yourPlaneswalkersLoyaltyTimesThisTurn',
    'turnManaTrigger',
    // D-201: "You get an emblem with ..." (CR 114).
    'createEmblem',
    'delayedSacrifice',
    // CR 702.116a (Myriad): the engine's own effect of the keyword's triggered ability.
    'myriad',
    // D-459: "If it would leave the battlefield, exile it instead of putting it anywhere else" (CR 614.1a).
    'exileIfLeaves',
    // Chandra, Awakened Inferno: "If a permanent dealt damage this way would die this turn, exile it instead."
    'exileIfDiesThisTurn',
    // Cosmic Intervention: "If a permanent you control would be put into a graveyard from the battlefield this turn, exile it instead. Return it ... at the beginning of the next end step."
    'exileInsteadOfGraveyardThisTurn',
    // "If a card would be put into your graveyard from anywhere this turn, exile that card instead."
    'exileYourCardsInsteadOfGraveyardThisTurn',
    // Don't Blink: creatures that would enter from exile this turn are shuffled away instead.
    'shuffleEnteringFromExileThisTurn',
    // D-145: "reveal cards from the top of your library until you reveal a land card. Put it onto the battlefield tapped and the rest
    // on the bottom in a random order" (CR 701.20).
    'revealUntil',
    // D-145: "fights" (CR 701.14), also "each of those tokens fights a different one of those creatures".
    'fight',
    // D-145: "deals X damage divided as you choose among any number of target creatures" (CR 601.2d): with `TargetSpec.divide`.
    'dealDividedDamage',
    'preventDividedDamage',
    // Quandrix Unlimited deck, group G: "Distribute X +1/+1 counters among any number of target creatures you control" (CR 601.2d): with `TargetSpec.divide`.
    'distributeCounters',
    // Lorehold group 1: "Each creature deals damage to itself equal to its power." (CR 120.3).
    'dealDamageToSelf',
    'dealDamageFromEach',
    // Issue 279 (Rakdos Charm): "each creature deals 1 damage to its controller".
    'dealDamageToController',
    // Lorehold group 1: "you may exile one of them from your graveyard" of the cards a batch discard trigger saw (CR 603.2c).
    'exileFromTriggerCards',
    // Issue 102 (Dauthi Voidwalker): "Choose an exiled card an opponent owns with a void counter on it. You may play it this turn without paying its mana cost".
    'mayPlayCounterCard',
    // Issue 102 (Colossal Grave-Reaver): "put one of them onto the battlefield" of a batch of cards put into a graveyard.
    'putOneOfTriggerCards',
    // Twilight Diviner: "create a token that's a copy of one of them" of the permanents a batch enters trigger saw (CR 603.2c, 707.2).
    'copyOneOfTriggerCards',
    'copyEachOfTriggerCards',
    // D-145: "you may cast a spell ... from your hand without paying its mana cost", "you may play the exiled card" (CR 608.2g).
    'castFree',
    // D-350: "you may cast target instant or sorcery card from a graveyard, and mana of any type can be spent to cast that spell. If that spell would be put into a graveyard, exile it instead" (CR 608.2g, 609.4b).
    'castCard',
    // D-149: "proliferate" (CR 701.34).
    'proliferate',
    // CR 701.56a: time travel, and the suspended card time counters come off.
    'timeTravel',
    // Clockspinning (CR 122.1, 608.2d).
    'changeChosenCounter',
    'removeSuspendedTime',
    // Issue 105: "Starting with you, each player may choose an artifact or enchantment you don't control. Destroy each permanent chosen this way."
    'eachPlayerChoosesDestroy',
    // Eye of Doom (CR 101.4): each player chooses a permanent and puts a counter on it.
    'eachPlayerChoosesCounter',
    // Inniaz, the Gale Force: "Each player gains control of a nonland permanent of your choice controlled by the player to their right."
    'eachPlayerGainsChosenFromRight',
    // Ultimate Magic: Meteor: "For each opponent, choose an artifact or land that player controls. Destroy the chosen permanents."
    'chooseOnePerOpponentDestroy',
    // Warp World: "Each player shuffles all permanents they own into their library, then reveals that many cards ... "
    'shuffleOwnedRevealPut',
    // Collision of Realms: "Each player shuffles all creatures they own into their library. Each player who shuffled a nontoken creature ... reveals cards ... until ..."
    'shuffleOwnedRevealUntil',
    // Divergent Transformations: "For each of those creatures, its controller reveals cards from the top of their library until they reveal a creature card, ..."
    'exileThenControllersRevealUntil',
    // Disorienting Choice: "For each permanent chosen this way, its controller may exile it."
    'controllersMayExile',
    // D-151: "exile the top card of your library. You may play that card this turn" (CR 701.13, 601.2, 305.1).
    'exileTop',
    'mayPlay',
    // CR 702.170a-d (Jace Reawakened): "If you do, it becomes plotted."
    'becomePlotted',
    // D-151: "After this phase, there is an additional combat phase" (CR 500.8).
    'extraCombat',
    // D-356: "there is an additional beginning phase after this phase" (CR 500.8).
    'extraBeginningPhase',
    // CR 500.9 (Y'shtola Rhul).
    'extraEndStep',
    'enterAttacking',
    // CR 506.3, 509.1g (Brimaz): "create a token that's blocking that creature".
    'enterBlocking',
    // D-151: "exile cards until you exile a nonland card. You may cast it ... If you don't, put it into your hand", Discover (CR 701.57).
    'exileUntilCast',
    // "Reveal the top card of your library. You may cast it without paying its mana cost if it's a spell with lesser mana value. If you don't cast it, put it into your hand" (CR 701.20a, 608.2g).
    'revealTopCast',
    // "Until end of turn, for each nonland card type, you may cast a spell of that type from among the exiled cards without paying its mana cost" (CR 601.2, 118.9).
    'mayCastEachType',
    // Issue 121: "the next instant or sorcery spell you cast this turn costs {X} less / has storm" (CR 601.2f, 702.40a).
    'nextSpellModifier',
    // "Rather than pay the mana cost of the next spell you cast this turn, you may pay life equal to that spell's mana value" (CR 118.9, 601.2b).
    'nextSpellPayLife',
    // "Until your next turn, instant, sorcery, and planeswalker spells that player casts cost {2} less to cast" (CR 601.2f, 611.2a).
    'playerSpellsCostLess',
    // Yuna, Grand Summoner: "that creature enters with two additional +1/+1 counters on it" (CR 614.1c, 122.6), the body of a delayed cast trigger.
    'spellEntersWithCounters',
    // D-151: "reveals the top card of their library. If it's a permanent card, they put it onto the battlefield" (Chaos Warp).
    'revealTop',
    // CR 701.20a, 119.3: "you and target opponent each reveal the top card of your library. You each lose life equal to the mana value of the card revealed by the other player ...".
    'revealTopDuel',
    // CR 701.20a, 119.4: "repeat the following process for each opponent in turn order. Reveal the top card of your library. That player may pay life equal to that card's mana value. If they do, exile that card. Otherwise, put it into your hand."
    'revealTopPayLife',
    // Sin Prodder: "Any opponent may have you put that card into your graveyard. If a player does, ..." (CR 101.4, 608.2d).
    'revealTopAnyOpponentMay',
    // CR 701.20a, 400.7j: "reveal the top card of your library. Draw cards equal to that card's mana value" (the card revealed is `moved` for what follows).
    'revealTopCard',
    // Concerted Effort (CR 702.9, 611.2a): "creatures you control gain flying until end of turn if a creature you control has flying. The same is true for fear, ...".
    'shareKeywords',
    // CR 724.2: "you may end the combat phase" (Merciful Mandate).
    'endCombatPhase',
    // CR 724.1: "end the turn" (Time Stop).
    'endTheTurn',
    // CR 701.20a, 608.2c: "Reveal the top card of your library. If it's a creature card, ... If it's a land card, ..." (several branches on one revealed card).
    'revealTopBranches',
    // CR 702.5a, 613.1f: "it loses \"enchant creature card in a graveyard\" and gains \"enchant creature put onto the battlefield with this Aura\"" (Animate Dead).
    'replaceEnchant',
    // CR 303.4, 613.1d, 613.1f: "it becomes an Aura with \"enchant creature put onto the battlefield with this enchantment\"" (Necromancy).
    'becomeAura',
    // D-151: "you may behold a Dragon" (CR 701.4).
    'behold',
    // D-151: "you may pay any amount of {R}. When you do, ..." (CR 603.12).
    'payAnyAmount',
    // Join forces: "Starting with you, each player may pay any amount of mana. ..." (`payTogether`).
    'payTogether',
  ],
  triggerKinds: [
    'entersBattlefield',
    'dies',
    // CR 701.8a: "a spell or ability an opponent controls destroys a noncreature permanent you control".
    'destroyedByEffect',
    'attacks',
    'castSpell',
    'landfall',
    // CR 305.1, 601.2: "Whenever you play a card with two or more card types".
    'playsCard',
    'upkeep',
    'endStep',
    // CR 514.3a: the engine's own delayed trigger at the beginning of the next cleanup step (Necromancy).
    'cleanupStep',
    'permanentSacrificed',
    // Virtue and Valor (Siona): "Whenever an Aura you control becomes attached to a creature you control".
    'becomesAttached',
    // CR 701.3d (Grafted Exoskeleton): "Whenever this Equipment becomes unattached from a permanent".
    'becomesUnattached',
    'becomesTapped',
    'becomesUntapped',
    // CR 701.37: "When this creature becomes monstrous".
    'becomesMonstrous',
    // CR 702.112a: "When this creature becomes renowned".
    'becomesRenowned',
    // Ghost Ark (CR 702.122e): "Whenever this Vehicle becomes crewed".
    'becomesCrewed',
    // CR 701.27e: "When this creature transforms into ~".
    'transforms',
    // CR 702.140d: "Whenever this creature mutates".
    'mutates',
    // CR 714.2d (Narci, Fable Singer): "Whenever the final chapter ability of a Saga you control resolves".
    'finalChapterResolves',
    // CR 701.44a: "Whenever a creature you control explores".
    'explores',
    // CR 701.14: "Whenever a creature you control fights" (Foe-Razer Regent).
    'fights',
    // CR 701.50f: "Whenever a creature you control connives".
    'connives',
    // CR 702.100b: "Whenever ~ evolves".
    'evolves',
    // CR 701.40b, 708.8: "Whenever a permanent you control is turned face up".
    'turnedFaceUp',
    'discarded',
    // CR 702.29a, 702.29c: "Whenever you cycle a card" (`cyclesCard`).
    'cyclesCard',
    'diesBatch',
    'leavesBatch',
    'entersBatch',
    // D-229: "one or more cards leave your graveyard", "one or more cards are put into exile from your library and/or your graveyard".
    'leftGraveyard',
    'exiledFromLibraryOrGraveyard',
    // CR 903.9 (Myth Unbound): "Whenever your commander is put into the command zone from anywhere".
    'commanderToCommandZone',
    'exiledBatch',
    // The War Doctor: "whenever one or more other permanents phase out".
    'phasedOutBatch',
    // CR 603.2, 603.2c: "Whenever a land card is put into your graveyard from anywhere" (once for each card, or a batch "for the first time each turn").
    'putIntoGraveyard',
    // CR 709.5h: "When you unlock this door" (Room).
    'doorUnlocked',
    // CR 709.5i: "Whenever you fully unlock a Room".
    'roomFullyUnlocked',
    // CR 702.110b: "When this creature exploits a creature" (Exploit).
    'exploits',
    // CR 702.110b: "Whenever a creature you control exploits a creature" (Colonel Autumn).
    'creatureExploits',
    // CR 702.154a: "When you do" after Enlist's cost.
    'enlists',
    // CR 613.1b: "When you gain control of this permanent from another player" (Risky Move).
    'gainsControlOfThis',
    // CR 613.1b: "When you lose control of ~" (Khârn the Betrayer).
    'losesControlOfThis',
    'becomesTarget',
    'chapter',
    // D-111: steps and phases, draws, combat damage dealt, leaving the battlefield.
    'step',
    'drawn',
    'dealsCombatDamage',
    // CR 120.2: "Whenever enchanted creature deals damage to an opponent" (combat or not).
    'dealsDamage',
    'leavesBattlefield',
    // D-333: "Whenever a source you control deals noncombat damage to an opponent".
    'noncombatDamageDealt',
    // CR 120.2, 603.2c: "Whenever another source you control deals exactly 1 damage to a permanent or player" (Ghyrson Starn), "a red source you control deals damage to one or more permanents and/or players" (The Red Terror).
    'sourceDealsDamage',
    // CR 120.2: "Whenever you're dealt damage" (Sun Droplet).
    'dealtDamageToPlayer',
    // CR 615.6: "Whenever damage that would be dealt to you is prevented" (Selfless Squire).
    'damageToPlayerPrevented',
    // D-133: "whenever [a creature] is dealt damage".
    'dealtDamage',
    // D-120: "whenever this blocks / becomes blocked" (Bushido, CR 702.45a).
    'blocks',
    'becomesBlocked',
    // CR 509.1h: "whenever this creature attacks and isn't blocked".
    'becomesUnblocked',
    // CR 509.3d, 702.25a: "becomes blocked by a creature without flanking" (Flanking).
    'becomesBlockedBy',
    // D-139: a state trigger, "when there are four or more page counters on this artifact" (CR 603.8), and the triggered mana ability
    // "whenever you tap a permanent for {C}, add an additional {C}" (CR 605.1b).
    'state',
    'tappedForMana',
    // D-189: "Whenever an opponent taps an artifact for mana", an ordinary triggered ability (CR 106.12, 603.2).
    'tapsForMana',
    // D-139: "whenever one or more artifact creatures you control deal combat damage to a player" (CR 603.2c).
    'combatDamageBatch',
    // CR 120.2, 603.2c: "whenever one or more Pirates you control deal damage to a player" (damage of any kind).
    'damageBatch',
    // D-149: "whenever you gain life [for the first time each turn]", "whenever you put one or more +1/+1 counters on this creature",
    // "whenever you attack with two or more creatures".
    'lifeGained',
    // CR 701.16a, 603.2 (issue 128): "whenever you investigate [for the first time each turn]".
    'investigated',
    // CR 107.14, 603.2c (Brotherhood Scribe): "whenever you get one or more {E} [during your turn]".
    'energyGained',
    // CR 119.3, 603.2: "whenever you lose life [for the first time each turn]".
    'lifeLost',
    'countersAdded',
    // CR 122.6, 603.2c: "whenever you put one or more counters on a permanent or player".
    'countersPut',
    // CR 702.63a (Vanishing): "When the last time counter is removed from this permanent".
    'lastCounterRemoved',
    // CR 122.1, 603.2: "Whenever one or more time counters are removed from this enchantment".
    'countersRemoved',
    'attackBatch',
    // CR 509.1h: "Whenever one or more creatures an opponent controls attack you and aren't blocked".
    'unblockedAttackBatch',
    // D-648: "Whenever a player attacks one of your opponents" (CR 508.6).
    'playerAttacksOpponent',
    // Psychic Battle: "Whenever a player chooses one or more targets" (CR 601.2c, 603.2c).
    'choosesTargets',
    // D-179: "When you cycle this card" (CR 702.29c).
    'cycled',
    // CR 701.43d: "When you do" after "You may exert ~ as it attacks".
    'exerted',
    // "Whenever a spell or ability you control counters a spell" (CR 701.6a).
    'countersSpell',
    // D-196: "Whenever the Ring tempts you" (CR 701.54d).
    'ringTempted',
    // CR 309.7, 701.49c: "Whenever you complete a dungeon".
    'dungeonCompleted',
    // CR 700.14: "Whenever you expend N".
    'expend',
    // D-598: "When this Class becomes level N" (CR 716.2).
    'classLevel',
    // D-464, D-465: "Whenever you commit a crime" (CR 700.13), "Whenever you create a token" (CR 111.2).
    'crimeCommitted',
    'tokenCreated',
    // "Whenever you proliferate" (CR 701.34a).
    'proliferates',
    // Issue 112 (Jolly Gerbils): "Whenever you give a gift" (CR 702.174c).
    'givesGift',
    // "Whenever an opponent activates an ability of a permanent that isn't a mana ability" (CR 602.2, 603.2, 605.1a).
    'activatesAbility',
    // Aboleth Spawn: "Whenever a creature entering under an opponent's control causes a triggered ability of that creature to trigger" (CR 603.2, 603.6a).
    'entersCausesTrigger',
    // Firebender Ascension.
    'attacksCausesTrigger',
    // D-513: "Whenever you scry" (CR 701.22).
    'scries',
    // Widespread Panic (CR 701.24): a spell or ability making its controller shuffle.
    'ownShuffle',
    // Galadriel group 1: "Whenever you surveil" (CR 701.25).
    'surveils',
    'searchesLibrary',
    // CR 701.17a: "Whenever a player mills one or more creature cards".
    'milled',
    // Galadriel group 3: "Whenever you roll a die's highest natural result" (CR 706.1a, 706.2).
    'rollsHighest',
    // Mr. House: "Whenever you roll a 4 or higher" (CR 706.2).
    'rollsAtLeast',
    // Vrondiss, Barbarian Class: "Whenever you roll one or more dice" (CR 706.1, 603.2).
    'rollsDice',
    // CR 705.2 (Setzer): "Whenever you win a coin flip".
    'winsCoinFlip',
    // Watcher of Hours: "Whenever you remove a time counter from this card while it's exiled" (CR 702.62a).
    'removesCounterWhileExiled',
    // CR 701.30d (Marvo, Deep Operative): "Whenever you win a clash".
    'winsClash',
    // CR 701.20a (Inquisitor Eisenhorn): "Whenever you reveal an instant or sorcery card this way".
    'revealsDrawn',
    // CR 725.3 (Custodi Lich): "Whenever you become the monarch".
    'becomesMonarch',
    // CR 104.3 (Share the Spoils): "whenever an opponent loses the game".
    'losesGame',
    // CR 701.38a (Erestor of the Council): "Whenever players finish voting".
    'votingFinished',
  ],
  // D-110: `alone`, "attacks alone" (CR 506.5), a feature of the `attacks` trigger. D-133: `attacksAt`, "attacks you
  // or a planeswalker you control" (CR 508.1b).
  triggerFeatures: [
    'interveningIf',
    'alone',
    // CR 509.3b (Brimaz): "blocks a creature", a feature of the `blocks` trigger.
    'blocksCreature',
    'blockedFilter',
    'attacksAt',
    'entersUntapped',
    'leavesToAnyOf',
    // D-145: "attacks while you don't control another Dinosaur" (`triggerCondition`).
    'triggerCondition',
    // D-177: "becomes the target of a spell" (`becomesTarget` with `spellOnly`).
    'becomesTargetSpell',
    // Professor Hojo: "one or more creatures you control become the target of an activated ability" (`becomesTarget` with `activatedOnly` and `batch`).
    'becomesTargetActivated',
    // Unsettled Mariner: "whenever you or a permanent you control becomes the target of a spell or ability an opponent controls" (`becomesTarget` with `orYou`).
    'becomesTargetOrYou',
    // D-229: "casts their second spell each turn" (`castSpell` with `nth`).
    'castNth',
    // Issue 100: "whenever you cast your first instant or sorcery spell each turn" (`castSpell` with `firstOfKind`).
    'castFirstOfKind',
    // The Fantasticar: "your fourth noncreature spell each turn" (`castSpell` with `nthOfKind`).
    'castNthOfKind',
    // D-565: "your first spell during each opponent's turn" (`castSpell` with `duringTurn`).
    'castDuringOpponentTurn',
    // CR 603.2: "an opponent casts a spell during your turn" (`castSpell` with `duringTurn: 'you'`).
    'castDuringYourTurn',
    // Issue 102 (River Kelpie): "enters from a graveyard" (`entersBattlefield` with `fromGraveyard`).
    'entersBattlefieldFromGraveyard',
    // Revival Trance (Flayer of the Hatebound): "enters from your graveyard" (`entersBattlefield` with `fromGraveyard` and `graveyardOwner`).
    'entersBattlefieldFromYourGraveyard',
    // Exit from Exile deck (Faldorn): "a land you control enters from exile" (`entersBattlefield` with `fromExile`).
    'entersBattlefieldFromExile',
    // The Lost and the Damned (CR 603.6a): "a land you control enters from anywhere other than your hand" (`entersBattlefield` with `notFromYourHand`).
    'entersBattlefieldNotFromYourHand',
    // Thousand-Faced Shadow (CR 603.6a): "When this creature enters from your hand" (`entersBattlefield` with `fromYourHand`).
    'entersBattlefieldFromYourHand',
    // Infinite Reflection (CR 303.4, 603.6a): "When this Aura enters attached to a creature" (`entersBattlefield` with `attachedToCreature`).
    'entersBattlefieldAttachedToCreature',
    // Issue 102 (Kishla Skimmer): "Whenever a card leaves your graveyard during your turn" (`leftGraveyard` with `duringTurn`).
    'leftGraveyardDuringYourTurn',
    // CR 700.4 (Dour Port-Mage, Three Tree Scribe): "leave the battlefield without dying" (`leavesBattlefield` or `leavesBatch` with `withoutDying`).
    'leavesWithoutDying',
    // CR 603.2 (Szarel, Genesis Shepherd): "Whenever you sacrifice another nontoken permanent during your turn" (`permanentSacrificed` with `duringTurn`).
    'sacrificedDuringYourTurn',
    // CR 701.21a, 603.10a (Ordeal of Nylea): "When you sacrifice this Aura" (`permanentSacrificed` with `self`).
    'sacrificedSelf',
    // "Whenever you sacrifice one or more Foods" (`permanentSacrificed` with `batch`).
    'sacrificedBatch',
    // Desert Warfare: "a Desert card is put into your graveyard from your hand or library" (`putIntoGraveyard` with `from` `handOrLibrary`).
    'putIntoGraveyardFromHand',
    // "A permanent is put into an opponent's graveyard" (CR 404.1, 700.4): `dies` with `graveyardOwner: 'opponent'`.
    'diesToOpponentsGraveyard',
    // D-510: "Whenever you tap an untapped creature an opponent controls" (`becomesTapped` with `by`), "if it isn't being declared as an attacker"
    // (`notAsAttacker`) and "Whenever you tap one or more untapped creatures" (`batch`).
    'tappedBy',
    'notAsAttacker',
    'tapBatch',
    // Captain America, Living Legend: "Whenever a creature you control becomes tapped during your turn, if it's the first time that creature has become tapped this turn" (`becomesTapped` with `duringTurn`, `firstTimeEachTurn`).
    'becomesTappedDuringYourTurn',
    'becomesTappedFirstTime',
    // Twilight Diviner: "one or more other creatures you control enter, if they entered or were cast from a graveyard" (`entersBatch` with `fromGraveyard`).
    'entersFromGraveyard',
    // Unbound Flourishing: "activate an ability, if that ability's activation cost contains {X}" (`activatesAbility` with `xCost`, `anySource`).
    'activatesAbilityX',
    // Avalanche of Sector 7: "an opponent activates an ability of an artifact they control" (`activatesAbility` with `ofSource`).
    'activatesAbilityOfSource',
    // Ajani Unrelenting: "whenever you activate a loyalty ability" (`activatesAbility` with `loyalty`, CR 606.2).
    'activatesAbilityLoyalty',
    // Satoru Umezawa: "whenever you activate a ninjutsu ability" (`activatesAbility` with `ninjutsu`, CR 702.49a).
    'activatesAbilityNinjutsu',
    // Ashnod the Uncaring: "if one or more permanents were sacrificed to activate it" (`activatesAbility` with `sacrificedAsCost`).
    'activatesAbilitySacrificed',
    // Verrak, Warped Sengir: "if life was paid to activate it" (`activatesAbility` with `lifePaidAsCost`).
    'activatesAbilityLifePaid',
    // Way of the Mind Sculptor: "if you removed two or more loyalty counters to activate it" (`activatesAbility` with `loyaltyRemovedAsCost`).
    'activatesAbilityLoyaltyRemoved',
    // Flourishing Defenses: "Whenever a -1/-1 counter is put on a creature" (`countersAdded` with `each`).
    'countersAddedEach',
    // Invisible Woman, Sue Storm: "Whenever you put one or more +1/+1 counters on one or more other Heroes you control" (`countersAdded` with `batch`).
    'countersAddedBatch',
    // Bold Plagiarist: "Whenever an opponent puts one or more counters on a creature they control" (`countersAdded` with `by` "opponent" and `byControls`),
    'countersAddedByOpponent',
    // "Whenever one or more opponents lose life" (`lifeLost` with `batch`).
    'lifeLostBatch',
    // "Whenever an opponent loses life for the first time during each of their turns" (`lifeLost` with `duringTheirTurn`).
    'lifeLostDuringTheirTurn',
    // "Whenever an opponent loses life during your turn" (`lifeLost` with `duringTurn` "you").
    'lifeLostDuringYourTurn',
    // Whispering Snitch: "Whenever you surveil for the first time each turn" (`surveils` with `firstEachTurn`).
    'surveilsFirstEachTurn',
    // "At the beginning of the monarch's end step" (`step` with `whose: 'monarch'`).
    'stepMonarch',
    // Tenuous Truce: "At the beginning of enchanted opponent's end step" (`step` with `whose: 'enchantedPlayer'`).
    'stepEnchantedPlayer',
    // Paradox Haze: "the first upkeep each turn" (`step.firstEachTurn`).
    'stepFirstEachTurn',
    // Righteous Authority: "At the beginning of the draw step of enchanted creature's controller" (`step` with `whose: 'enchantedController'`).
    'stepEnchantedController',
    // Maddening Hex: "Whenever enchanted player casts a noncreature spell" (`castSpell` with `by: 'enchantedPlayer'`).
    'castEnchantedPlayer',
    // Curse of Fool's Wisdom: "Whenever enchanted player draws a card" (`drawn` with `who: 'enchantedPlayer'`).
    'drawEnchantedPlayer',
    // Curse of Vengeance: "When enchanted player loses the game" (`losesGame` with `who: 'enchantedPlayer'`).
    'losesGameEnchantedPlayer',
    // Tenuous Truce: "When you attack enchanted opponent or a planeswalker they control or when they attack you or a planeswalker you control" (`attackBatch` with
    // `attackedEnchantedPlayerOrPlaneswalkers`, or with `byEnchantedPlayer` and `attackedYouOrPlaneswalkers`).
    'attackBatchEnchantedPlayer',
    // Ugin's Mastery: "Whenever you attack with creatures with total power 6 or greater" (`attackBatch` with `totalPowerAtLeast`).
    'attackBatchTotalPower',
    // Love on the Battlefield: "Whenever you attack with exactly two creatures" (`attackBatch` with `exactly`).
    'attackBatchExactly',
    // Zurzoth, Chaos Rider: "Whenever one or more Devils you control attack one or more players" (`attackBatch` with `attackedPlayers`).
    'attackBatchAttackedPlayers',
    // Jolene, the Plunder Queen: "Whenever a player attacks one or more of your opponents" (`playerAttacksOpponent` with `oneOrMore`).
    'playerAttacksOpponentOneOrMore',
    // "Whenever a creature is dealt noncombat damage" (`dealtDamage` with `noncombat`).
    'dealtDamageNoncombat',
    // Fall of Cair Andros: "Whenever a creature an opponent controls is dealt excess noncombat damage" (`dealtDamage` with `excess`).
    'dealtDamageExcess',
    // Hercules, Olympian Hero: "Whenever ~ is dealt damage for the first time each turn" (`dealtDamage` with `firstTimeEachTurn`).
    'dealtDamageFirstTime',
    // Archfiend of Spite: "Whenever a source an opponent controls deals damage to ~" (`dealtDamage` with `sourceController`).
    'dealtDamageOpponentSource',
    // Veronica, Dissident Scribe: "Whenever you discard one or more nonland cards for the first time each turn" (`discarded` with `batch` and `firstTimeEachTurn`).
    'discardedFirstTime',
    // Akim, the Soaring Wind: "Whenever you create one or more tokens for the first time each turn" (`tokenCreated` with `firstTimeEachTurn`).
    'tokenCreatedFirstTime',
    // Vraska the Unseen: "whenever a creature deals combat damage to ~" (`dealtDamage` with `by`).
    'dealtDamageBySource',
    // Wiretapping: "Whenever you draw your first card during each of your draw steps" (`drawn` with `firstInDrawStep`).
    'drawnFirstInDrawStep',
    // The Council of Four: "their second card during their turn", "their second spell during their turn".
    'drawnDuringTheirTurn',
    'castSpellDuringTheirTurn',
  ],
  keywordKinds: [
    'flying',
    'firstStrike',
    'doubleStrike',
    'deathtouch',
    'defender',
    'haste',
    'indestructible',
    'lifelink',
    'menace',
    'reach',
    'trample',
    'vigilance',
    'flash',
    'hexproof',
    // CR 702.11d (Veil of Summer): hexproof from colors, given by an effect for the turn.
    'hexproofFrom',
    'shroud',
    // D-229: protection from a color (CR 702.16).
    'protection',
    'cycling',
    'enchant',
    'equip',
    // Fortify (CR 702.67a, unverified).
    'fortify',
    // Reinforce N (CR 702.77a).
    'reinforce',
    // CR 702.151a: Reconfigure.
    'reconfigure',
    // CR 702.87a: Level up.
    'levelUp',
    'kicker',
    'flashback',
    'prowess',
    'ward',
    'crew',
    'station',
    'landwalk',
    'fear',
    'intimidate',
    'shadow',
    // CR 702.31: Horsemanship.
    'horsemanship',
    // D-110: keyword batch 1.
    'changeling',
    'devoid',
    'partner',
    // D-490: "Partner with [name]" (CR 702.124j): the engine builds its enters trigger.
    'partnerWith',
    // CR 100.2a: "A deck can have up to nine cards named ~": a deck-construction line with no effect in a game.
    'deckLimit',
    'chooseBackground',
    'partnerCharacterSelect',
    'partnerFriendsForever',
    'doctorsCompanion',
    // CR 702.139a: Companion functions outside the game: a deck-construction line with no effect in a game.
    'companion',
    // D-200: "~ can be your commander".
    'canBeCommander',
    // CR 702.150a: Compleated.
    'compleated',
    // D-264: Ascend on a permanent (CR 702.131b).
    'ascend',
    // Storied: the enduring story designation (`rules/enduring-story.ts`).
    'storied',
    // CR 702.179a: Start your engines!, the speed of a player (`rules/speed.ts`).
    'startYourEngines',
    // D-286: soulbond (CR 702.95a): two triggered abilities the engine builds for a creature; printed only.
    'soulbond',
    // CR 702.145: Daybound and Nightbound (day and night, `rules/day-night.ts`).
    'daybound',
    'nightbound',
    'exalted',
    'annihilator',
    // CR 702.153: Casualty N.
    'casualty',
    // CR 702.78: Conspire (given to a spell as it is cast, or printed).
    'conspire',
    // CR 702.189: Firebending N.
    'firebending',
    // D-472: Afflict N (CR 702.130).
    'afflict',
    // Issue 102 (Life from the Loam): Dredge N (CR 702.52).
    'dredge',
    // Issue 101: Mobilize N (CR 702.181).
    'mobilize',
    // Issue 101: Fabricate N (CR 702.123).
    'fabricate',
    // CR 702.135: Afterlife N.
    'afterlife',
    // CR 702.46 (Soulshift) and CR 702.43 (Modular).
    'soulshift',
    // CR 702.59 (Recover).
    'recover',
    'modular',
    // CR 702.32 (Fading), CR 702.23 (Rampage) and CR 702.115 (Ingest).
    'fading',
    'rampage',
    'ingest',
    // CR 702.112 (Renown).
    'renown',
    // CR 702.171 (Saddle).
    'saddle',
    // CR 702.58 (Graft).
    'graft',
    // Issue 115 (CR 702.54): Bloodthirst N.
    'bloodthirst',
    // D-230: Backup N (CR 702.165).
    'backup',
    'persist',
    'undying',
    'infect',
    'wither',
    'toxic',
    'splitSecond',
    'typecycling',
    // CR 702.53a: Transmute.
    'transmute',
    // CR 702.107a: Outlast.
    'outlast',
    'ninjutsu',
    'multikicker',
    // CR 702.33b, 702.33f: "Kicker {G} and/or {1}{U}", two kicker costs (Eldrazi Incursion deck, issue 115).
    'kickerAndOr',
    // D-120: keyword batch 2.
    'skulk',
    'battleCry',
    'mentor',
    'evolve',
    'bushido',
    // CR 702.25: Flanking.
    'flanking',
    'extort',
    'affinity',
    // CR 702.48a: "Artifact offering" (Blast-Furnace Hellkite).
    'offering',
    // CR 702.125a: Undaunted.
    'undaunted',
    'convoke',
    'improvise',
    'delve',
    'cascade',
    // D-665: Demonstrate (CR 702.144a); D-667: Retrace (CR 702.81a).
    'demonstrate',
    'retrace',
    // CR 702.133a: Jump-start, cast from the graveyard by discarding a card, then exiled.
    'jumpStart',
    // CR 702.127a: Aftermath, one half of a split card cast from the graveyard.
    'aftermath',
    // CR 702.102a: Fuse, both halves of a split card cast from the hand as one spell.
    'fuse',
    // D-124: Unearth (CR 702.84a).
    'unearth',
    // D-185: Encore (CR 702.141a), Devour (CR 702.82a) and Riot (CR 702.136a).
    'encore',
    // CR 702.97a: Scavenge, an activated ability of a card in a graveyard.
    'scavenge',
    // D-384: Eternalize (CR 702.129a).
    'eternalize',
    // Embalm (CR 702.128a).
    'embalm',
    'devour',
    'riot',
    'unleash',
    // CR 702.44a: Sunburst, read from the spell a permanent entered from.
    'sunburst',
    // D-127: Echo (CR 702.30a) and Cumulative upkeep (CR 702.24a).
    'echo',
    'cumulativeUpkeep',
    // D-128: Suspend (CR 702.62a).
    'suspend',
    // CR 702.170a: Plot.
    'plot',
    // D-129: Storm (CR 702.40a) and Replicate (CR 702.56a).
    'storm',
    'replicate',
    // Galadriel group 3: Buyback (CR 702.27a).
    'buyback',
    // CR 702.175a: Offspring.
    'offspring',
    // CR 702.157a: Squad.
    'squad',
    // CR 702.47a: Splice onto Arcane.
    'splice',
    'gravestorm',
    // CR 702.88a: Rebound.
    'rebound',
    // CR 702.99: Cipher.
    'cipher',
    // Paradigm (CR number unchecked).
    'paradigm',
    // D-135: Gift (CR 702.174), "Gift a card".
    'gift',
    // D-139: Living weapon (CR 702.92).
    'livingWeapon',
    // CR 702.110: Exploit.
    'exploit',
    // CR 702.72: Champion.
    'champion',
    // CR 702.156: Ravenous.
    'ravenous',
    // D-206: Job select (CR 702.182).
    'jobSelect',
    // CR 702.163: For Mirrodin!.
    'forMirrodin',
    // D-145: Escalate (CR 702.120) and Hideaway (CR 702.75).
    'escalate',
    'entwine',
    'hideaway',
    // CR 702.63 (Vanishing).
    'vanishing',
    // D-151: Read ahead (CR 702.155), Dethrone (CR 702.105), Myriad (CR 702.116).
    'readAhead',
    'dethrone',
    'myriad',
    // Melee (CR 702.121): the keyword of Tifa, Martial Artist.
    'melee',
    // CR 702.149 (Training).
    'training',
    // CR 702.154 (Enlist).
    'enlist',
    // D-478: Decayed (CR 702.147).
    'decayed',
  ],
  // D-100: `asEntersChoose` ("As this enters, choose a creature type / a color").
  replacementKinds: [
    'entersTapped',
    'entersWithCounters',
    'entersTappedUnlessPays',
    // CR 614.1d, 122.1i (Mariposa Military Base): "You may have ~ enter tapped. If you do, you get two rad counters."
    'entersTappedMayGainRad',
    'entersTappedUnlessReveals',
    // D-214: "This creature enters prepared." (CR 722.3a).
    'entersPrepared',
    // CR 701.40b, 708.8 (Hooded Hydra): "As ~ is turned face up, put five +1/+1 counters on it."
    'asTurnedFaceUp',
    // CR 702.37e, 708.8, 303.4f (Gift of Doom): "As this Aura is turned face up, you may attach it to a creature."
    'asTurnedFaceUpAttach',
    // CR 701.27, 712.18 (Ludevic, Necrogenius): "As this creature transforms into ..., it becomes a copy of a creature card exiled with it, except ...".
    'asTransforms',
    // Sephiroth, One-Winged Angel: "As this creature transforms into ..., you get an emblem with ...".
    'asTransformsEmblem',
    'asEntersChoose',
    // CR 614.12a (Sanctuary Blade): "As this Equipment becomes attached to a creature, choose a color".
    'asAttachedChoose',
    // Sin, Unending Cataclysm: "As this enters, remove all counters from any number of artifacts, creatures, and enchantments".
    'asEntersRemoveCounters',
    // Ixidron (CR 614.12, 708.2a): "As this creature enters, turn all other nontoken creatures face down".
    'asEntersTurnFaceDown',
    // Living Lore: "As this creature enters, exile an instant or sorcery card from your graveyard".
    'asEntersExile',
    // Mox Diamond (CR 614.1a, 614.12, 701.9): "If this artifact would enter, you may discard a land card instead. If you do, put this artifact onto the battlefield. If you don't, put it into its owner's graveyard." (`asEntersDiscard`).
    'asEntersDiscard',
    // Neverwinter Hydra: "As this creature enters, roll X d6".
    'asEntersRollDice',
    // Tibalt, Cosmic Impostor: "As this planeswalker enters, you get an emblem with ...".
    'asEntersEmblem',
    // D-133: "If a nontoken creature an opponent controls would die, instead exile it and create a token".
    'wouldDie',
    // Issue 102 (Dauthi Voidwalker): "If a card would be put into an opponent's graveyard from anywhere, instead exile it with a void counter on it".
    'exileInsteadOfOpponentGraveyard',
    // Valgavoth, Terror Eater: the cards "you didn't control", exiled with the permanent.
    'exileLinkedInsteadOfOpponentGraveyard',
    // Hades, Sorcerer of Eld: "If a card or token would be put into your graveyard from anywhere, exile it instead."
    'exileInsteadOfYourGraveyard',
    // Abandoned Sarcophagus: "If a card that has a cycling ability would be put into your graveyard from anywhere and it wasn't cycled, exile it instead".
    'exileUncycledCyclingCardInsteadOfGraveyard',
    // Issue 839 (Luminous Phantom): "If ~ would be put into a graveyard from anywhere, exile it instead".
    'exileInsteadOfGraveyard',
    // Blightsteel Colossus: "If ~ would be put into a graveyard from anywhere, reveal ~ and shuffle it into its owner's library instead".
    'shuffleIntoLibraryInsteadOfGraveyard',
    // Primeval Spawn: "If ~ would enter and it wasn't cast or no mana was spent to cast it, exile it instead".
    'exileUnlessCastWithMana',
    // Containment Priest: "If a nontoken creature would enter and it wasn't cast, exile it instead".
    'exileUncastEnteringInstead',
    // D-149: "If you would gain life, you gain that much life plus 1 instead", "each other Angel you control enters with an
    // additional +1/+1 counter on it".
    'lifeGainBonus',
    'lifeGainDouble',
    // Plague Drone: "If an opponent would gain life, that player loses that much life instead".
    'lifeGainToLoss',
    // Sulfuric Vortex: "If a player would gain life, that player gains no life instead".
    'lifeGainNone',
    // Bloodletter of Aclazotz: "If an opponent would lose life during your turn, they lose twice that much life instead".
    'lifeLossDouble',
    // "If you would get one or more {E}, you get twice that many {E} instead" (Aether Refinery), "... that many plus one {E} instead" (Izzet Generatorium).
    'energyGainDouble',
    'energyGainBonus',
    // "If an opponent would mill one or more cards, they mill that many cards plus four instead" (The Water Crystal, CR 701.17a, 614.1a).
    'millPlus',
    // "If you would roll one or more dice, instead roll that many dice plus one and ignore the lowest roll" (Barbarian Class, CR 706.6).
    'rollDiceExtraIgnoreLowest',
    // Planechase replacements (CR 701.31a, 901.3): never apply without a planar deck.
    'planechaseReplacement',
    // CR 707.10, 614.1a (Twinning Staff): "If you would copy a spell one or more times, instead copy it that many times plus an additional time."
    'copySpellExtra',
    // "If you would proliferate, proliferate twice instead" (Tekuthal, CR 614.1a).
    'proliferateDouble',
    // "If you would flip a coin, instead flip two coins and ignore one" (Krark's Thumb, CR 705.3, 614.1a).
    'coinFlipTwice',
    // "If you tap a permanent for mana, it produces twice as much of that mana instead" (Mana Reflection, CR 106.12, 614.1a).
    'manaDouble',
    // "If a creature you control would explore, instead it explores, then it explores again" (Topography Tracker, CR 701.44a, 614.1a).
    'exploreAgain',
    // "If you would lose the game, instead exile ~ and your life total becomes 1" (The Golden Throne, CR 104.3, 614.1a).
    'loseGameInstead',
    // "If one or more +1/+1 counters would be put on a creature you control, that many plus one +1/+1 counters are put on it instead".
    'countersPlus',
    // "..., twice that many +1/+1 counters are put on that creature instead" (Branching Evolution).
    'countersDouble',
    // "If an opponent would put one or more counters on a permanent or player, they put half that many ..." (Vorinclex).
    'countersHalve',
    // "If you would get one or more counters, you get that many plus one of each of those kinds of counters instead" (Winding Constrictor).
    'playerCountersPlus',
    'othersEnterWithCounters',
    // D-219: "If one or more artifact tokens would be created under your control, ... are created instead".
    'tokensInstead',
    // D-179: "Lands you control enter untapped".
    'groupEntersUntapped',
    // D-602: "Creatures your opponents control enter tapped".
    'groupEntersTapped',
    // Displaced Dinosaurs: "as a historic permanent you control enters, it becomes a 7/7 Dinosaur creature".
    'groupEntersAsCreature',
    // Infinite Reflection (CR 614.12): the permanents that enter as a copy of the enchanted creature.
    'othersEnterAsCopyOfAttached',
    // D-151: "As this enters, you may have it become a copy of any creature on the battlefield until end of turn".
    'entersAsCopy',
    // D-192: "All damage that would be dealt to you and other permanents you control is dealt to this creature instead."
    'redirectDamage',
    // CR 614.1a: "If a red source you control would deal damage to an opponent or a permanent an opponent controls, it deals that much damage plus 2 instead."
    'damageBonus',
    // CR 614.1a: "If a source you control would deal damage to a permanent or player, it deals double that damage to that permanent or player instead."
    'damageDouble',
    // CR 614.1a, 120.3, 701.17a (Undead Alchemist): "If a Zombie you control would deal combat damage to a player, instead that player mills that many cards."
    'damageMill',
    // D-332: "If you would draw a card while your library has no cards in it, skip that draw instead."
    'skipDraw',
    // CR 614.1a, 614.11 (Out of the Tombs): "If you would draw a card while your library has no cards in it, instead return a creature card from your graveyard to the battlefield. If you can't, you lose the game."
    'emptyLibraryDrawReturn',
    // CR 614.1a, 614.11, 104.2b (Laboratory Maniac): "If you would draw a card while your library has no cards in it, you win the game instead."
    'winInsteadOfDraw',
    // CR 614.1a, 120.3c (Deification): "if damage dealt to a planeswalker you control would result in all loyalty counters on it being removed, instead all but one are removed".
    'keepOneLoyalty',
    // D-379 (CR 614.11): "If you would draw a card except the first one you draw in each of your draw steps, draw two cards instead."
    'drawInstead',
    // CR 614.1a, 614.11, 504.1 (Notion Thief): "If an opponent would draw a card except the first one they draw in each of their draw steps, instead that player skips that draw and you draw a card."
    'drawRedirect',
    // CR 614.1a, 614.11, 121.2 (Alms Collector): "If an opponent would draw two or more cards, instead you and that player each draw a card."
    'drawSplit',
    // CR 614.1a, 614.11, 406.3 (Shared Fate): "If a player would draw a card, that player exiles the top card of one of their opponents' libraries face down instead."
    'drawExileFromOpponent',
    // CR 614.1a, 616.1, 701.20 (Abundance): "If you would draw a card, you may instead choose land or nonland and reveal cards from the top of your library until you reveal a card of the chosen kind."
    'drawRevealUntil',
    // D-417 (CR 702.89a): "Umbra armor".
    'umbraArmor',
  ],
  // {T}, "Sacrifice this permanent" (a Treasure, CR 111.10a) and mana ({1}, {T}: a Signet). A mana
  // cost is paid from the pool, or by auto-pay from sources that have no mana cost themselves.
  // D-099: "Pay N life" too (CR 119.4, 605.3), and the mana cost may use hybrid symbols (CR 107.4e).
  // D-625: `tapPermanents` ("{T}, Tap an untapped creature you control: Add one mana of any color"), one permanent, chosen as the ability is activated.
  manaAbilityCostKinds: [
    'tap',
    // CR 701.9, 118.3 (Skirge Familiar): "Discard a card: Add {B}.", one card of the hand the player names (`Action.discard`). The payment planner never discards a card.
    'discard',
    'sacrifice',
    'mana',
    'payLife',
    'mill',
    'tapPermanents',
    // CR 107.3, 118.3 (Hazel of the Rootbloom): "{T}, Pay 2 life, Tap X untapped tokens you control: Add X mana in any combination of colors." (with `anyCombinationTapped`).
    'tapPermanentsX',
    // Issue 105 (Aether Hub): "{T}, Pay {E}: Add one mana of any color." (CR 107.14, 118.3, 605.3).
    'energy',
    // Issue 245 (Vivid Grove): "{T}, Remove a charge counter from this land: Add one mana of any color." (CR 118.3, 122.1).
    'removeCounters',
    // Issue 144 (Arena of Glory): "{R}, {T}, Exert this land: Add {R}{R}." (CR 701.43a).
    'exert',
    // "Put a -0/-1 counter on this creature: Add {G}." (CR 118.3, 122.1: Wall of Roots).
    'putCounters',
    // "{1}{U}, {T}, Exile seven cards from your graveyard: Add {U}." (Sunken Palace, CR 118.3, 406.1, 605.3b): a fixed number of cards, chosen by the player or the oldest.
    'exileFromGraveyard',
    // "{T}, Remove any number of storage counters from this land: Add {C} for each storage counter removed this way." (Mage-Ring Network, CR 118.3, 122.1, 605.3b): the number is chosen by the player.
    'removeCountersAnyNumber',
    // Food Chain (CR 605.3b, 406.1): "Exile a creature you control: Add X mana ..." (with `perExiledManaValue`).
    'exilePermanent',
    // "Exile this card from your hand: Add {R}." (Simian Spirit Guide, CR 113.6b, 118.3, 605.3): only a mana ability that works from the hand (`ManaAbility.functionsIn`).
    'exileThis',
  ],
  // D-099: `couldProduce` (CR 106.7) and `combination` ("Add {R}{R}, {R}{W}, or {W}{W}").
  manaProductionKinds: [
    'fixed',
    // Selvala, Explorer Returned (issue 128): the mana is made by the ability's own effects (`ManaAbility.also`).
    'byEffects',
    'anyColor',
    'commanderIdentity',
    'oneOf',
    'couldProduce',
    'combination',
    // D-149: "Add one mana of the chosen color."
    'chosenColor',
    // D-151: "Add two mana in any combination of colors."
    'anyCombination',
    // "Choose a color. Add an amount of mana of that color equal to your devotion to that color."
    'anyColorDevotion',
    // "Add X mana of any one color, where X is this creature's power." (`anyColorAmount`)
    'anyColorAmount',
    // "Add one mana of any color among legendary creature cards in your graveyard." (`anyColorAmong`)
    'anyColorAmong',
    // "Add X mana in any combination of colors, where X is the greatest power among creatures you control." (`anyCombinationAmount`)
    'anyCombinationAmount',
    // CR 106.1b, 107.3 (Hazel of the Rootbloom): "Add X mana in any combination of colors", X the number of permanents tapped for the cost.
    'anyCombinationTapped',
    // CR 106.1b, 122.1 (Crucible of the Spirit Dragon): "Add X mana in any combination of colors", X the number of counters removed for the cost.
    'anyCombinationRemoved',
    'anyOneColorSacrificed',
    // CR 106.1, 122.1 (Mage-Ring Network): the mana once for each counter the cost of the same ability removed (`perCounterRemoved`).
    'perCounterRemoved',
    // CR 605.3b, 202.3, 701.21a (Illuminor Szeras): the mana once for each point of mana value of the permanent the cost sacrificed (`perSacrificedManaValue`).
    'perSacrificedManaValue',
    // CR 605.3b, 202.3, 406.1 (Food Chain): one color, `plus` more than the mana value of the permanent the cost exiled (`perExiledManaValue`).
    'perExiledManaValue',
    // "For each color among permanents you control, add one mana of that color." (`eachColorAmong`)
    'eachColorAmong',
    // "Add one mana of any type that land produced." (`producedType`, a triggered mana ability)
    'producedType',
  ],
  // Quandrix Unlimited group E: `delayedCast` ("When you next cast a spell with {X} in its mana cost this turn, ...", Brass Infiniscope).
  // Harold and Bob, First Numens (CR 122.1i, 605.3b): `gainRad`, "{T}: Add three mana of any one color. You get two rad counters."
  manaAbilityAlsoKinds: [
    'dealDamage',
    'loseLife',
    'gainLife',
    'gainRad',
    'delayedCast',
    // Magus Lucea Kane (CR 603.7, 605.1a, 707.10): "When you next cast a spell with {X} in its mana cost or activate an ability with {X} in its activation cost this turn, copy that spell or ability."
    'delayedCopy',
    'conditional',
    // CR 502.3, 605.1a (Cloudcrest Lake): "{T}: Add {W} or {U}. ~ doesn't untap during your next untap step.", `restrict` of the permanent itself (`validate-mana.ts` limits it to `this`).
    'restrict',
  ],
  // Selvala, Explorer Returned (issue 128, CR 605.1a): the extra effects of a `byEffects` production only (validate-mana.ts `checkByEffectsAlso` limits them further).
  manaByEffectsAlsoKinds: ['revealTopBranches', 'draw', 'addMana', 'sequence'],
  // D-139: `each`, "each player sacrifices all permanents they control that ..." (every permanent by its own controller).
  // D-639: `moved` for "Sacrifice those tokens" (the tokens an effect before it made, CR 603.7c) in a delayed ability and after the effect that made them.
  // CR 701.21a, 603.2c (Gorbag of Minas Morgul): `triggerSubject`, "you may sacrifice it" in a trigger about a permanent its controller controls.
  // CR 701.21a (Special Move): `target`, "Then sacrifice it." after a spell's own target; a permanent its controller no longer controls is left alone.
  sacrificeSelectors: [
    'this',
    'choose',
    'each',
    'moved',
    'putWithThis',
    'triggerSubject',
    'target',
  ],
  // Treasure's mana ability, and the activated abilities of Food and Clue (CR 111.10a, b, f).
  tokenPresets: [
    'Treasure',
    'Food',
    'Clue',
    'Gold',
    'Map',
    'Gingerbrute',
    'Tarmogoyf',
    'Incubator',
    'Lander',
    'Wicked Role',
    'Virtuous Role',
    'Monster Role',
    'Royal Role',
    'Sorcerer Role',
    'Junk',
    'Mutagen',
    // CR 111.10g (Kamber, the Plunderer): "{1}, {T}, Discard a card, Sacrifice this token: Draw a card."
    'Blood',
    // Wreck Hunter (CR 111.10): "{T}: Add {C}. This mana can't be spent to cast a nonartifact spell."
    'Powerstone',
    'Vibranium',
  ],
  // D-200: a planeswalker token enters with loyalty counters (CR 306.5b).
  tokenTypes: ['artifact', 'creature', 'enchantment', 'land', 'planeswalker'],
  // CR 709 split (either half is cast), CR 715 Adventure, CR 712 modal and nonmodal double-faced, CR
  // 714 Saga (lore counters and chapter abilities; read ahead is a keyword and is not run), CR 701.42 and 712.4 meld
  // (D-277: two cards, one melded permanent), CR 710 flip. Fuse is not run (`validateCard` names the layout); Aftermath is (CR 702.127).
  layouts: [
    'normal',
    'split',
    'adventure',
    'modal_dfc',
    'transform',
    'saga',
    'class',
    // CR 719 (Case).
    'case',
    'prepare',
    'meld',
    // CR 710 (Flip Cards).
    'flip',
    // CR 711 (Leveler Cards).
    'leveler',
  ],
  cardTypes: [
    'artifact',
    'battle',
    'creature',
    'enchantment',
    'instant',
    // D-139: the Kindred type (CR 308).
    'kindred',
    'land',
    'planeswalker',
    'sorcery',
  ],
  // CR 602.2: {T}, mana, "pay N life", "sacrifice this or a permanent", "remove N counters",
  // "discard this card" (Cycling), "discard N cards" (a choice, `forCost`; also an additional cost
  // to cast and Ward's cost, D-095) and "tap untapped creatures with total power N" (Crew, alone in
  // the cost). The same kinds `sacrifice`, `discard`, `payLife` and `mana` are the additional costs
  // a card may have (`CardFace.additionalCosts`). D-103: `payXLife` ("Pay X life") and an {X} in a
  // `mana` cost, with the value announced as the spell is cast or the ability activated.
  costKinds: [
    'tap',
    // CR 107.6 (Order of Whiteclay): the untap symbol {Q}, "Untap this permanent".
    'untap',
    // CR 701.3d, 118.3 (Sunforger): "Unattach this Equipment", payable only while it is attached.
    'unattachThis',
    'mana',
    'payLife',
    'payXLife',
    // D-386 (provisional): "Discard X cards" as an additional cost to cast a spell (an activated ability's cost refuses it).
    'discardX',
    // D-575: optional exiling of any number of cards from hand as a spell's additional cost.
    'exileFromHand',
    // Undead Unleashed deck (CR 118.8, 601.2b, 607.2a): "you may exile any number of creature cards from your graveyard" as a spell's additional cost, the cards exiled with the permanent.
    'exileAnyFromGraveyard',
    'sacrifice',
    'removeCounters',
    // Geometric Nexus (CR 118.3, 122.1): "Remove all charge counters from this artifact" as a cost.
    'removeAllCounters',
    // CR 706.1, 602.2b (Clay Golem): "Roll a d8" as the cost of an activated ability, its result read by the effect as "the result".
    'rollDie',
    'discardThis',
    // D-462: "Reveal this card from your hand" as the cost of an ability that functions from the hand (CR 701.20a).
    'revealThis',
    // CR 701.20a (Stalking Leonin): "Reveal the player you chose", the player the permanent's controller chose secretly as it entered.
    'revealChosenPlayer',
    'discard',
    'tapCreatures',
    // D-133: "Tap three untapped Zombies you control".
    'tapPermanents',
    // D-407 (CR 701.68): "Blight 1" as the cost of an activated ability.
    'blight',
    // CR 118.8: "you may waterbend {6}", the optional additional cost of a spell, and CR 701.67a "Waterbend {6}" as the cost of an activated ability.
    'waterbend',
    // CR 701.59a: "you may collect evidence 8", the optional additional cost of a spell (never the cost of an ability: `supported.ts`).
    'collectEvidence',
    // CR 118.8, 601.2f: "you may remove any number of +1/+1 counters from among creatures you control. This spell costs {2} less to cast for each counter removed this way", the optional additional cost of a spell that lowers its total cost.
    'removeCountersReduction',
    // CR 701.26b: "Untap two tapped creatures you control" as the cost of an activated ability.
    'untapPermanents',
    // D-139: "Put a page counter on this artifact" and "Return an artifact you control to its owner's hand" as costs.
    'putCounters',
    'returnToHand',
    // Primordial Mist: "Exile a face-down permanent you control face up" as the cost of an activated ability.
    'exilePermanent',
    // D-185: "Exile this card from your graveyard" (the cost of Encore); D-229: "Exile this artifact" from the battlefield and "Mill a card" as costs.
    'exileThis',
    'mill',
    // D-232: "Exile two creature cards from your graveyard" as the cost of an activated ability (not an additional cost of a spell: `additionalCostIssues` refuses it).
    'exileFromGraveyard',
    // CR 118.3, 602.2b (Jhoira of the Ghitu): "Exile a nonland card from your hand" as the cost of an activated ability.
    'exileHandCards',
    // CR 607.2a, 118.3 (Shelob, Dread Weaver): "Put a creature card exiled with ~ into its owner's graveyard" as the cost of an activated ability.
    'putLinkedExileInGraveyard',
    // CR 108.3, 118.3 (Void Attendant): "Put a card an opponent owns from exile into that player's graveyard" as the cost of an activated ability.
    'putOpponentExileInGraveyard',
    // D-200: the loyalty symbol of a loyalty ability (CR 606).
    'loyalty',
    // D-209: "{E}{E}", paid by the player an `unlessPays` asks; issue 105: and the cost of an activated or a mana ability (`activationCostIssues` refuses it in a spell).
    'energy',
    // Issue 105: "an amount of {E} equal to ...", the cost of a `mayPay` only.
    'energyAmount',
  ],
  // `choose` is run by `sacrifice` and by `moveToZone` to hand, graveyard or library; `anyOf` is
  // ObjectFilter.anyOf (a disjunction of filters); `ownerRef` is ObjectFilter.owner, read in the
  // `each` selector of an effect.
  selectorKinds: [
    'this',
    'thisSpell',
    'target',
    'chosen',
    'anyTarget',
    // D-200: "target player or planeswalker".
    'playerOrObject',
    // D-270: "up to three other target creatures from the battlefield and/or creature cards from graveyards" (`exile` only).
    'objectOrGraveyardCard',
    'permanentOrSuspendedCard',
    'permanentOrSuspendedCard',
    // Issue 81 (Fatehold Charm): "target spell or creature".
    'objectOrSpell',
    'each',
    'choose',
    'you',
    'eachPlayer',
    'eachOpponent',
    'eachOtherOpponent',
    // Oft-Nabbed Goat: "each other player" besides its owner (`eachPlayerExcept`, CR 102.1).
    'eachPlayerExcept',
    // Shatter the Sky: "each player who controls a creature with power 4 or greater" (`eachPlayerControlling`, CR 102.1).
    'eachPlayerControlling',
    // Sudden Salvation (CR 109.4, 102.2): "for each opponent who controls one or more of those permanents" (`eachControllerOf`).
    'eachControllerOf',
    // Planeswalker Party deck: "the number of players who control more lands than you".
    'eachPlayerControllingMore',
    // Scholarship Sponsor: "each player who controls fewer lands than the player who controls the most lands" (`eachPlayerWithFewerThanMost`, CR 102.1).
    'eachPlayerWithFewerThanMost',
    // Tectonic Hellion: "each player who controls the most lands" (`eachPlayerWithMost`, CR 102.1).
    'eachPlayerWithMost',
    // D-269: "each player this creature attacked this turn" (`attackedPlayers`, CR 508.6).
    'attackedPlayers',
    // "Each opponent dealt combat damage this game by a creature named X" (`combatDamagedByNamed`, CR 120.2a).
    'combatDamagedByNamed',
    // "Each opponent who lost life this turn", "your opponents who were dealt combat damage by ~ or a Dragon this turn" (CR 119.3, 120.2a).
    'lostLifeThisTurn',
    'playersWithTurnCount',
    // Corrupted (CR 122.1): "each opponent who has three or more poison counters" (`playersWithPoison`).
    'playersWithPoison',
    // Tinybones, Trinket Thief (CR 402.1): "each opponent with no cards in hand" (`playersWithCardsInHand`).
    'playersWithCardsInHand',
    'lifeBelowHalfStarting',
    'combatDamagedThisTurn',
    // D-648: "that opponent" of a `playerAttacksOpponent` trigger.
    'triggerAttackedPlayer',
    'triggerAttackedPlayers',
    'triggerDamagedPlayers',
    // CR 603.2c (Nelly Borca): "the controller of those creatures" of a `combatDamageBatch` trigger (`PlayerSelector` `triggerSourceControllers`).
    'triggerSourceControllers',
    'controllerOf',
    'ownerOf',
    'anyOf',
    'ownerRef',
    // D-179: "each creature that player controls", the player a target (`ObjectFilter.controlledBy`, read in the `each` selector of an effect).
    'controllerRef',
    // D-179: "that was put there from the battlefield this turn" (`ObjectFilter.putFromBattlefieldThisTurn`).
    'putFromBattlefieldThisTurn',
    // Garna, the Bloodflame: "that were put there from anywhere this turn" (`ObjectFilter.putIntoGraveyardThisTurn`).
    'putIntoGraveyardThisTurn',
    // Ahoy Mateys deck: "that was discarded or put there from a library this turn" (`ObjectFilter.discardedOrFromLibraryThisTurn`).
    'discardedOrFromLibraryThisTurn',
    // Captain N'ghathrod: "that was put there from their library this turn" (`ObjectFilter.putFromLibraryThisTurn`).
    'putFromLibraryThisTurn',
    // Raul, Trouble Shooter: "that was milled this turn" (`ObjectFilter.milledThisTurn`).
    'milledThisTurn',
    // Sylvan Library: "cards in your hand drawn this turn" (`ObjectFilter.drawnThisTurn`).
    'drawnThisTurn',
    // D-235: "spells you cast from anywhere other than your hand" (`ObjectFilter.notCastFromHand`).
    'notCastFromHand',
    // Wash Away (`ObjectFilter.notCastFromOwnersHand`).
    'notCastFromOwnersHand',
    // D-638: "an instant or sorcery spell ... from your hand" (`ObjectFilter.castFromHand`).
    'castFromHand',
    // Issue 102 (River Kelpie): "a spell cast from a graveyard" (`ObjectFilter.castFromGraveyard`).
    'castSpellFromGraveyard',
    // Exit from Exile deck (Faldorn, Nalfeshnee): "a spell cast from exile" (`ObjectFilter.castFromExile`).
    'castSpellFromExile',
    // Arcane Maelstrom deck (Melek, Izzet Paragon): "a spell you cast from your library" (`ObjectFilter.castFromLibrary`).
    'castSpellFromLibrary',
    // Scions of Spellcraft deck (Emet-Selch of the Third Seat): "spells you cast from your graveyard" (`ObjectFilter.castFromOwnGraveyard`).
    'castFromOwnGraveyard',
    // Thryx, the Sudden Storm: "spells you cast ... can't be countered" (`ObjectFilter.wasCast`).
    'wasCast',
    // Grand Larceny deck (Doc Aurlock, Grizzled Genius): "spells you cast from your graveyard or from exile" (`ObjectFilter.castFromOwnGraveyardOrExile`).
    'castFromOwnGraveyardOrExile',
    // Quandrix Unlimited group E: "a spell with {X} in its mana cost" / "your first such spell each turn" (`ObjectFilter.xInManaCost`, `firstXSpellThisTurn`).
    'xInManaCost',
    'firstXSpellThisTurn',
    // Riku of Many Paths: "a modal spell" (`ObjectFilter.modal`).
    'modalSpell',
    // Exit from Exile deck (Wild-Magic Sorcerer): "the first spell you cast from exile each turn" (`ObjectFilter.firstCastFromExileThisTurn`).
    'firstCastFromExileThisTurn',
    'firstCastNotFromHandThisTurn',
    // Most Wanted deck (Rain of Riches): "the first spell you cast each turn that mana from a Treasure was spent to cast" (`ObjectFilter.manaSpentFromSubtype`, `firstManaSpentFromSubtypeThisTurn`).
    'manaSpentFromSubtype',
    'manaSpentFromSource',
    // Flint deck (Anje Falkenrath): "if it has madness" (`ObjectFilter.hasMadness`).
    'hasMadness',
    // CR 702.143c-d (Niko Defies Destiny): "foretold cards you own in exile" (`ObjectFilter.foretold`) and "a card with foretell" (`ObjectFilter.hasForetell`).
    'foretold',
    'hasForetell',
    // CR 702.140a (Otrimi, the Ever-Playful): "a creature card with mutate" (`ObjectFilter.hasMutate`).
    'hasMutate',
    // CR 702.29a, 702.29e (Rooting Moloch): "a card with a cycling ability" (`ObjectFilter.hasCycling`).
    'hasCycling',
    // Quantum Quandrix deck (Ruxa, Patient Professor): "creatures you control with no abilities" (`ObjectFilter.noAbilities`).
    'noAbilities',
    // Vampiric Bloodline deck (Midnight Arsonist): "artifacts without mana abilities" (`ObjectFilter.noManaAbilities`).
    'noManaAbilities',
    // Midnight Hunt Commander deck (Moonsilver Key): "an artifact card with a mana ability" (`ObjectFilter.hasManaAbility`).
    'hasManaAbility',
    // Magewright's Stone: "an activated ability with {T} in its cost" (`ObjectFilter.hasTapAbility`).
    'hasTapAbility',
    'firstManaSpentFromSubtypeThisTurn',
    // Scions of Spellcraft deck: "the second spell you cast each turn" (`ObjectFilter.nthSpellThisTurn`).
    'nthSpellThisTurn',
    // Draconic Dissent (Artifact Class): "the first artifact spell you cast each turn" (`ObjectFilter.firstOfTypeThisTurn`).
    'firstOfTypeThisTurn',
    // Ahoy Mateys group 7: "controlled by a player who was dealt combat damage by three or more Pirates this turn" (`ObjectFilter.controllerDealtCombatDamageByAtLeast`).
    'controllerDealtCombatDamageByAtLeast',
    // Group 4 of the Vraska deck: "target commander that entered this turn" (`ObjectFilter.enteredThisTurn`).
    'enteredThisTurn',
    // Let the Galaxy Burn: "each creature that didn't enter this turn" (`ObjectFilter.notEnteredThisTurn`).
    'notEnteredThisTurn',
    // Shaile: "each creature that entered the battlefield under your control this turn" (`ObjectFilter.enteredUnderYourControl`).
    'enteredUnderYourControl',
    // Donna Noble: "~ or a creature it's paired with" (`ObjectFilter.selfOrPaired`).
    'selfOrPaired',
    // Bitter Downfall: "a creature that was dealt damage this turn" (`ObjectFilter.dealtDamageThisTurn`).
    'dealtDamageThisTurn',
    // Vampiric Dragon: "a creature dealt damage by this creature this turn dies" (`ObjectFilter.dealtDamageBySourceThisTurn`).
    'dealtDamageBySourceThisTurn',
    // Shelob, Child of Ungoliant: "another creature dealt damage this turn by a Spider you controlled dies" (`ObjectFilter.dealtDamageThisTurnBy`).
    'dealtDamageThisTurnBy',
    // Kaust: "a creature you control that was turned face up this turn" (`ObjectFilter.turnedFaceUpThisTurn`).
    'turnedFaceUpThisTurn',
    // Own the Day: "untap all creatures that attacked this turn" (`ObjectFilter.attackedThisTurn`).
    'attackedThisTurn',
    // The Fifth Doctor: "each creature you control that didn't attack or enter this turn" (`ObjectFilter.notAttackedThisTurn`).
    'notAttackedThisTurn',
    // Otherworldly Escort: "target creature that dealt damage to you this turn" (`ObjectFilter.dealtDamageToYouThisTurn`).
    'dealtDamageToYouThisTurn',
    // Lorehold group 2: "target card exiled with this creature" (`ObjectFilter.exiledWithSource`).
    'exiledWithSource',
    // Espers to Magicite: "target creature card exiled this way" (`ObjectFilter.exiledThisWay`).
    'exiledThisWay',
    // Grishnákh, Brash Instigator: "target creature ... with power less than or equal to the amassed Army's power" (`ObjectFilter.powerAtMostMoved`).
    'powerAtMostMoved',
    // Animate Dead: "enchant creature put onto the battlefield with this Aura" (`ObjectFilter.putWithSource`), "that creature's controller sacrifices it" (`ObjectRef` `putWithThis`).
    'putWithSource',
    'putWithThis',
    // "The Borg assimilated with this Saga" (`ObjectRef` `assimilatedWithThis`, `GameObject.assimilatedBy`).
    'assimilatedWithThis',
    // Arcane Artisan: "all tokens created with it" (`ObjectRef` `createdWithThis`, `GameObject.createdWith`).
    'createdWithThis',
    // Faerie Artisans: "all other tokens created with it" (`createdWithThis.otherThanMoved`).
    'createdWithThisOtherThanMoved',
    // Rapid Augmenter: "if it wasn't cast" (`ObjectFilter.notCast`).
    'notCast',
    // Chainer, Nightmare Adept: "if you didn't cast it from your hand" (`ObjectFilter.wasNotCastFromHand`).
    'wasNotCastFromHand',
    // D-422: "Aura attached to it", "creatures that aren't enchanted", "enchanted creature" (`ObjectFilter.attachedTo`, `enchanted`, `hostOfSource`).
    'attachedTo',
    // Zack Fair: "an Equipment that was attached to ~" (`AttachedTo` `sacrificedCost`, last-known information, CR 113.7a).
    'attachedToSacrificedCost',
    // Cass, Hand of Vengeance: "Aura cards that were attached to it" (`AttachedTo` `triggerSubject`, last-known information, CR 603.10a).
    'attachedToTriggerSubject',
    'enchanted',
    // Limit Break deck, group 1: "equipped creature" (`ObjectFilter.equipped`).
    'equipped',
    // Dogmeat, Cass (CR 303.4, 301.5): "enchanted or equipped" (`ObjectFilter.enchantedOrEquipped`).
    'enchantedOrEquipped',
    // Starfleet Communicator: "creatures you control with a Communicator attached to them" (`ObjectFilter.hasAttached`).
    'hasAttached',
    // D-647: "each creature that's enchanted by an Aura you control" (`ObjectFilter.enchantedByYou`).
    'enchantedByYou',
    // Virtue and Valor (Daybreak Coronet): "Enchant creature with another Aura attached to it" (`ObjectFilter.enchantedByOther`).
    'enchantedByOther',
    // Don Andres: "each creature you control but don't own", "a noncreature spell you don't own" (`ObjectFilter.notOwnedByYou`).
    'notOwnedByYou',
    // Gonti, Night Minister: "a spell they don't own".
    'notOwnedByController',
    // Staff of Compleation: "target permanent you own" (`ObjectFilter.ownedByYou`).
    'ownedByYou',
    'hostOfSource',
    // D-261: "a creature card that shares a creature type with it" (`ObjectFilter.sharesCreatureTypeWith`).
    'sharesCreatureTypeWith',
    // Everything Comes to Dust: `noTypeSharedWithConvokers`.
    'noTypeSharedWithConvokers',
    // Peri Brown (CR 700.6): `firstHistoricThisTurn`.
    'firstHistoricThisTurn',
    'activatedThisTurn',
    // Joyful Stormsculptor: a battle an opponent protects (`protectedByOpponent`).
    'protectedByOpponent',
    // CR 205.3m (Titan of Littjara, Descendants' Fury): `sharesCreatureTypeWith` of the source of the ability, or of the creature an earlier sacrifice sacrificed.
    'sharesCreatureTypeWithSource',
    'sharesCreatureTypeWithSacrificed',
    // CR 205.3m (Descendants' Path): `sharesCreatureTypeWith` of a creature the controller of the ability controls.
    'sharesCreatureTypeWithControlled',
    // CR 205.3m (Shared Animosity): "each other attacking creature" besides the creature the trigger is about (`ObjectFilter.otherThanTriggerSubject`).
    'otherThanTriggerSubject',
    // CR 603.2c (Descendants' Fury): `ChooseSelector.fromTriggerSources`, "sacrifice one of them".
    'chooseFromTriggerSources',
    // CR 510.2 (Witch-king of Angmar): `ChooseSelector.dealtCombatDamageToYou`.
    'chooseDealtCombatDamageToYou',
    // CR 107.1a (Legate Lanius): `ChooseSelector.fractionOfOwn`, "a tenth of the creatures they control, rounded up".
    'chooseFractionOfOwn',
    // D-262: "up to two basic land cards that share a land type" (`search.sharedLandType`).
    'sharedLandType',
    // "Search your graveyard, hand, and/or library for a card named X" (CR 701.23a, 701.23b; `search.zones`).
    'searchZones',
    // "Search your library for any number of creature cards with total mana value 6 or less" (CR 701.23, 202.3; `search.totalManaValue`).
    'searchTotalManaValue',
    // Eldritch Evolution (CR 107.3c, 202.3, 701.23): "a creature card with mana value X or less, where X is 2 plus the sacrificed creature's mana value" (`search.filter.manaValueAtMost` of a `sum`).
    'searchManaValueAmount',
    // Canoptek Wraith (CR 201.2, 701.23): "search your library for up to two basic land cards which have the same name as the chosen land" (`search.sameNameAs`).
    'searchSameNameAs',
    // "Search your library for any number of creature cards" (CR 701.23; `search.anyNumber`).
    'searchAnyNumber',
    // "If an opponent controls more lands than you, you may put that card onto the battlefield tapped. If you don't, put it into your hand" after a search (CR 608.2d; `search.mayPut`).
    'searchMayPut',
    // "Put it into your hand or graveyard" after a search (CR 608.2d, 701.23; `search.handOrGraveyard`, Dina's Guidance).
    'searchHandOrGraveyard',
    // "If an opponent controls more lands than you, put it onto the battlefield tapped. Otherwise, put it into your hand" after a search (CR 608.2c; `search.mayPut.mandatory`).
    'searchMandatoryPut',
    // "Put it onto the battlefield tapped if it's a land card. Otherwise, put it into your hand" after a search (CR 608.2c; `search.mayPut.foundIs`, Archdruid's Charm).
    'searchFoundIsPut',
    // "If you would put one or more counters on a permanent or player, put twice that many ..." (CR 614.1a, 122.6a; `countersDouble.byYou` and `players`, Innkeeper's Talent).
    'countersDoubleYouPut',
    // "If you didn't create a token this way, ..." after a payment (CR 118.3, 608.2c; `mayPay.otherwise`, Springheart Nantuko).
    'mayPayOtherwise',
    // "Search your library for a Forest card, put it onto the battlefield tapped under target player's control" (CR 110.2a, 701.23; `search.controlledBy`).
    'searchControlledBy',
    // "Put both cards onto the battlefield under your control" after an exile and a search (CR 603.6a, 110.2a; `search.withMoved`, Sword of Hearth and Home's wording).
    'searchWithMoved',
    // D-181: "target spell or ability with a single target" (`ObjectFilter.singleTarget`).
    'singleTarget',
    'targetCountAtLeast',
    // D-206: "an instant or sorcery spell that targets a creature" (`ObjectFilter.targetsObject`).
    'targetsObject',
    // Exit from Exile deck (Green Slime): "counter target activated or triggered ability from an artifact or enchantment source" (`ObjectFilter.abilitySource`).
    'abilitySource',
    // "copy that spell if it targets a permanent or player" (`ObjectFilter.targetsPlayer`).
    'targetsPlayer',
    // "a spell or ability that targets you" (`ObjectFilter.targetsPlayer` of 'you').
    'targetsYou',
    // D-437: "a spell that targets only this creature" and "a spell that targets this creature" (`ObjectFilter.targetsOnly`, `isSource`).
    'targetsOnly',
    // Radiant Performer: "target spell or ability that targets only a single permanent or player" (`ObjectFilter.targetsOnlyPermanentOrPlayer`).
    'targetsOnlyPermanentOrPlayer',
    // Radiant Performer: "copy that spell or ability for each other permanent or player the spell or ability could target" (`copySpell.forEachOtherTarget`).
    'copyForEachOtherTarget',
    'isSource',
    // D-438: "copy that spell for each other creature you control that the spell could target" (`copySpell.forEach`, `copier`).
    'copyForEach',
    // Issue 144: "copy that spell. The copy targets that token" (`copySpell.newTarget`, CR 707.10e).
    'copyNewTarget',
    // Feather, Radiant Arbiter: "choose any number of other creatures that spell could target and pay {2} for each ... copy that spell" (`copySpell.chooseAndPay`, CR 707.10e).
    'copyChooseAndPay',
    // Tempt with Mayhem: "each opponent may copy that spell and may choose new targets for the copy they control" (`copySpell.copier` of 'chooser', CR 707.10).
    'copyChooser',
    // Exterminator Magmarch: "choose one of those permanents. Copy that spell. The copy targets the chosen permanent." (`copySpell.chooseOne`) and "if another opponent controls one or more nonland permanents that spell could target" (`spellCouldTarget`).
    'copyChooseOne',
    // D-489, D-656: "creatures named ~" (`ObjectFilter.named`).
    'named',
    // Tibalt's Trickery: "a different name than that spell" (`ObjectFilter.differentNameFrom`) and a number picked at random (`chooseNumber.atRandom`).
    'differentNameFrom',
    'chooseNumberAtRandom',
    // D-652: "for each opponent, create two 3/3 tokens that attack that opponent this turn if able" (`createToken.forEachOpponent`).
    'tokensPerOpponent',
    // Three Dog, Galaxy News DJ (CR 303.4f): "for each other attacking creature you control, create a token that's a copy of that Aura attached to that creature" (`createToken.attachToEach`).
    'tokenAttachToEach',
    // D-650: "Until end of turn, you don't lose this mana as steps and phases end" (`addMana` of a fixed production with `staysUntilEndOfTurn`).
    'manaStays',
    // CR 702.189a, 500.5a: "Until end of combat, you don't lose this mana as steps and phases end" (`addMana` of a fixed production with `staysUntilEndOfCombat`).
    'manaStaysThroughCombat',
    // CR 615.5: "For each 1 damage prevented this way, create a token" (`preventDamage.perPrevented`).
    'tokensPerPrevented',
    // CR 615.5, 122.6: "prevent that damage and put that many +1/+1 counters on it" (`preventDamage.countersPrevented`).
    'countersPerPrevented',
    // CR 615.5, 119.9: "You gain life equal to the damage prevented this way" (`preventDamage.gainPrevented`).
    'lifePerPrevented',
    // CR 615.5, 615.8: "prevent that damage. If damage is prevented this way, ~ deals that much damage to that source's controller" (`preventDamage.reflect`, `once`).
    'damageReflected',
    // CR 603.12, 615.5: "When damage is prevented this way, ..." (`preventDamage.whenPrevented`).
    'damagePreventedTrigger',
    // CR 609.7a: "a source of your choice" (`chooseObjects.damageSource`).
    'damageSourceChoice',
    'moved',
    // CR 608.2h, 113.7a (First Responder): "that creature's power" after the creature was returned to its owner's hand (`ObjectRef` `movedFrom`).
    'movedFrom',
    // CR 608.2c: "all creature cards milled this way" (`ObjectSelector` `movedMatching`).
    'movedMatching',
    // CR 603.6a (Infinite Reflection): the creature the source entered attached to (`ObjectRef` `triggerHost`).
    'triggerHost',
    // CR 608.2c: "each creature that had a double strike counter put on it this way" (`ObjectRef` `putCountersOn`).
    'putCountersOn',
    // CR 608.2c (Illusionist's Gambit): "remove all attacking creatures from combat and untap them" (`ObjectRef` `removedFromCombat`).
    'removedFromCombat',
    // CR 701.3d, 608.2c (Akiri, Fearless Voyager): "tap that creature" after unattaching (`ObjectRef` `unattachedFrom`).
    'unattachedFrom',
    // "All creatures blocking or blocked by target creature" (`ObjectRef` `combatPartners`).
    'combatPartners',
    // CR 608.2c, 701.26a (Urge to Feed): "put a +1/+1 counter on each of those Vampires" after a tap of a chosen set (`ObjectRef` `tappedThisWay`).
    'tappedThisWay',
    // CR 608.2c, 400.7: "for each permanent put into a graveyard this way, its controller creates a token" (`ObjectRef` `putIntoGraveyardThisWay`).
    'putIntoGraveyardThisWay',
    'triggerSubject',
    // D-100: `ObjectFilter.chosenType` and `chosenColor`, read relative to the source's choice.
    'chosenType',
    'notChosenType',
    'chosenColor',
    // Talion, the Kindly Lord: `ObjectFilter.statIsChosenNumber`, the number the source chose as it entered.
    'statIsChosenNumber',
    'chosenPlaneswalkerType',
    // CR 607.2d (Archangel of Strife): `ObjectFilter.controllerChose` and `asEntersChoose` of `eachPlayerOption`.
    'controllerChose',
    // CR 205.2a, 607.2d (Cloud Key): `ObjectFilter.chosenCardType` and `asEntersChoose` of `cardType` among listed `options`.
    'chosenCardType',
    // CR 201.4, 608.2d (Predict, Conundrum Sphinx): `ObjectFilter.chosenName`, the card name the player chose while the effect resolves.
    'chosenName',
    // CR 101.4 (Harsh Mercy): `chooseCreatureType.players`, "each player chooses a creature type".
    'chooseCreatureTypePlayers',
    // CR 205.3i, 608.2d (March from Velis Vel): `chooseCreatureType.landType`, "choose a nonbasic land type".
    'chooseLandType',
    // CR 110.4, 608.2d (Creeping Renaissance): `chooseCreatureType.permanentType`, "choose a permanent type".
    'choosePermanentType',
    // CR 305.7, 608.2d (Tideshaper Mystic): `chooseCreatureType.basicLandType` and `setTypes.chosenBasicLandType`, "the basic land type of your choice".
    'chooseBasicLandType',
    // CR 608.2d (Mirkwood Trapper): `chooseObjects.chooser`, "that player chooses an attacking creature".
    'chooseObjectsChooser',
    // CR 201.2, 608.2d (Battle for Bretagard): `chooseObjects.differentNames`, "any number of ... with different names".
    'chooseObjectsDifferentNames',
    // CR 208.1, 608.2d (Sigarda's Vanguard, Celestial Judgment): `chooseObjects.differentPowers`, "any number of creatures with different powers" / "a creature for each different power".
    'chooseObjectsDifferentPowers',
    // CR 701.13, 608.2d (The Nipton Lottery): `chooseObjects.atRandom`, "choose a creature at random".
    'chooseObjectsAtRandom',
    // CR 608.2d (Change of Plans): `chooseObjects.fromTarget`, "any number of them" among the targets of the spell.
    'chooseObjectsFromTarget',
    // CR 608.2d (Kathril, Aspect Warper): `chooseObjects.automatic`, a choice with no more candidates than the number to choose is made by the engine.
    'chooseObjectsAutomatic',
    // CR 701.38a, 701.38b (Vault 11: Voter's Dilemma): `voteFor.upToOne`, "each player secretly votes for up to one creature".
    'voteUpToOne',
    // Mysterious Stranger (CR 707.12, 608.2d): "choose one of them at random and copy it".
    'copyCardAtRandom',
    // D-110: "defending player" (CR 508.5) and "it" for the card the source became (CR 400.7, Persist).
    'defendingPlayer',
    // "The player to your right" (Hithlain Rope): `PlayerSelector` `playerToYourRight`.
    'playerToYourRight',
    // The Black Gate: `PlayerSelector` `chosenPlayer`, "that player" after "Choose a player ...".
    'chosenPlayer',
    // Stuffy Doll: `PlayerSelector` `enteredChosenPlayer`, "the chosen player" of "As this enters, choose a player".
    'enteredChosenPlayer',
    // Sower of Discord: `PlayerSelector` `otherEnteredChosenPlayer`, "the other chosen player" of "As this enters, choose two players".
    'otherEnteredChosenPlayer',
    // Fraying Sanity: `PlayerSelector` `enchantedPlayer`, "enchanted player" of an Aura that enchants a player.
    'enchantedPlayer',
    'thisCard',
    // D-230: "return that card" of a dies trigger; "mana value X or less, where X is ...".
    'triggerCard',
    // Issue 81 (Tamiyo): "those creatures" of a combat damage batch trigger.
    'triggerSources',
    // Hedge Shredder: "them" of a batch of cards put into a graveyard.
    'triggerCards',
    // Phage the Untouchable: "that creature" of a trigger about combat damage dealt to a creature.
    'triggerDamagedObject',
    // Champions from Beyond: "those creatures" of an attack batch trigger.
    'triggerAttackers',
    // Lethal Scheme: "each creature that convoked this spell" (`convokers`).
    'convokers',
    'manaValueAtMost',
    // "With mana value equal to that spell's mana value" (CR 202.3): `ObjectFilter.manaValueExact` beside `manaValueAtMost`.
    'manaValueExact',
    // Issue 100: "a spell with lesser mana value that shares a card type with it" (`manaValueBelow`, `sharesCardTypeWith`).
    'manaValueBelow',
    // "With mana value greater than the number of experience counters you have" (CR 202.3, 122.1): `ObjectFilter.manaValueAbove`.
    'manaValueAbove',
    'sharesCardTypeWith',
    // CR 105.1, 109.4 (Ringsight): "a card that shares a color with a legendary creature you control" (`ObjectFilter.sharesColorWith`).
    'sharesColorWith',
    // D-111: `ObjectFilter` comparisons with power, toughness and mana value, and the trigger subject
    // "equipped / enchanted creature" (`attached`).
    'power',
    'toughness',
    'manaValue',
    'attached',
    // D-120: `ObjectFilter.attacking` and `powerLessThanSource`.
    'attacking',
    'notAttacking',
    'blocking',
    // CR 509.1g, 301.5 (Plasma Caster): `ObjectFilter.blockingAttached`, a creature blocking the creature the source is attached to.
    'blockingAttached',
    // CR 509.1g (Serene Master): `ObjectFilter.blockedBySource`, "target creature it's blocking".
    'blockedBySource',
    // CR 509.1h (UNVERIFIED number; Ninjutsu): `ObjectFilter.unblocked`, an attacker no creature blocked.
    'unblocked',
    'powerLessThanSource',
    'powerAtMostSource',
    'nameChosenBySource',
    // Conformer Shuriken: `ObjectFilter.powerGreaterThanSource`, "that creature has greater power than this creature".
    'powerGreaterThanSource',
    // CR 725.1 (monarch): `ObjectFilter.controller` 'monarch', "creatures the monarch controls"; and CR 509.1b: `restrict.blockers`, "can't be blocked this turn except by Spirits".
    'monarchController',
    // CR 607.2d (Sewer Nemesis): `ObjectFilter.controller` 'chosenPlayer', "cards in the chosen player's graveyard", and the cast trigger's `by: 'chosenPlayer'`.
    'chosenPlayerController',
    // CR 303.4m (Curse of Conformity): `ObjectFilter.controller` 'enchantedPlayer', "creatures enchanted player controls".
    'enchantedPlayerController',
    'castByChosenPlayer',
    // Stalking Leonin: `choosePlayer.secret`, "secretly choose an opponent" (the choice is kept hidden on the permanent), read back as 'chosenPlayer' in an `objectMatches`.
    'choosePlayerSecret',
    'restrictBlockers',
    // D-431: "with power greater than its base power" (`ObjectFilter.powerAboveBase`).
    'powerAboveBase',
    // Ghalta the Immovable (CR 208.1): "with toughness greater than its power" (`ObjectFilter.toughnessAbovePower`).
    'toughnessAbovePower',
    // Jason Bright (CR 208.4b): "its power was different from its base power" (`ObjectFilter.powerDiffersFromBase`).
    'powerDiffersFromBase',
    // "Creatures you control with base power 0" (`ObjectFilter.basePowerIs`).
    'basePowerIs',
    // "Creatures you control with base power and toughness 2/2" (`ObjectFilter.baseToughnessIs`).
    'baseToughnessIs',
    // "Creatures you control with base power or toughness 1" (`ObjectFilter.basePowerOrToughnessIs`).
    'basePowerOrToughnessIs',
    // "Creatures each with base power or toughness 1 or less" (`ObjectFilter.basePowerOrToughnessAtMost`).
    'basePowerOrToughnessAtMost',
    // "Destroy all creatures with power greater than target creature's power" (`ObjectFilter.powerGreaterThan`).
    'powerGreaterThan',
    // Kamiz, Obscura Oculus: "choose another attacking creature with lesser power" (`ObjectFilter.powerLessThan`).
    'powerLessThan',
    // Kamiz, Obscura Oculus: "choose another attacking creature with lesser power" (`ObjectFilter.powerLessThan`).
    'powerLessThan',
    // Scourge of Fleets: "each creature ... with toughness X or less, where X is the number of Islands you control" (`ObjectFilter.toughnessAtMost`).
    'toughnessAtMost',
    // Expel the Interlopers: "with power greater than or equal to the chosen number" (`ObjectFilter.powerAtLeastChosenNumber`).
    'powerAtLeastChosenNumber',
    // Valiant Endeavor: "with power greater than or equal to that result" (`ObjectFilter.powerAtLeastDieResult`).
    'powerAtLeastDieResult',
    // "With power greater (or less) than the number of cards in your hand" (`ObjectFilter.powerComparedToHandSize`).
    'powerComparedToHandSize',
    // Selective Obliteration: "unless it's colorless or it's only the color its controller chose" (`ObjectFilter.notColorlessNorOnlyChosenColor`).
    'notColorlessNorOnlyChosenColor',
    // CR 201.2 (Echoing Return): `ObjectFilter.sameNameAs`.
    'sameNameAs',
    // CR 201.2 (Mocking Doppelganger): `ObjectFilter.sameNameAsSource`, in the subject of a static ability.
    'sameNameAsSource',
    // CR 201.2, 607.2a (Extraplanar Lens): `ObjectFilter.sameNameAsLinkedExile`.
    'sameNameAsLinkedExile',
    // CR 608.2c (Legions to Ashes): `each.plus`, the target besides the tokens with its name.
    'eachPlus',
    // Radiance (CR 105.1): `each.sharingColorWith`, the creatures sharing a color with the target.
    'eachSharingColor',
    // CR 205.3m: `each.sharingCreatureTypeWith`.
    'eachSharingCreatureType',
    // D-131: `ObjectFilter.attackingYou` ("creatures attacking you"), several players at once ("you and target
    // opponent", `all`) and a creature that deals the damage (`dealDamage.from`, a "bite").
    'attackingYou',
    // D-218: "creatures attacking your opponents and/or planeswalkers they control" (`ObjectFilter.attackingOpponents`).
    'attackingOpponents',
    // CR 508.6 (Echoing Assault): "creatures attacking that player" (`ObjectFilter.attackingOpponents: 'triggerAttacked'`).
    'attackingTriggerAttacked',
    // D-229: "attacking or blocking" (`ObjectFilter.attackingOrBlocking`).
    'attackingOrBlocking',
    // CR 508.1b, 607.2d (Triarch Stalker): "creatures attacking the last chosen player" (`ObjectFilter.attackingChosenPlayer`).
    'attackingChosenPlayer',
    'all',
    'damageSource',
    // D-133: `ObjectFilter.token` (tokens, "nontoken"), `notSubtypes` ("non-Zombie"), `colorless`, and `keywords` /
    // `notKeywords` ("with flying", "without flying").
    'token',
    'nontoken',
    'notSubtypes',
    // CR 700.12: "outlaw" / "non-outlaw" (`ObjectFilter.outlaw`).
    'outlaw',
    'colorless',
    'notColors',
    'keywords',
    // D-133: "that player", "that creature's controller" (the player the trigger's event is about).
    'triggerPlayer',
    // D-133: "the sacrificed creature" (the permanent sacrificed to pay the cost of this ability).
    'sacrificedCost',
    // CR 400.7j (The Guardian of Forever): "return that card" after a cost that sacrificed a permanent (`ObjectRef` `sacrificedCostCard`).
    'sacrificedCostCard',
    // CR 602.2b, 701.9a (Mercurial Chemister): "the discarded card's mana value" (`ObjectRef` `discardedCost`).
    'discardedCost',
    // D-177: "that creature" after a sacrifice of the same ability ("you may sacrifice another creature. When you do, ... that creature's power").
    'sacrificed',
    // CR 608.2c (Canopy Gargantuan): "that creature" in the count of counters put on each creature (`ObjectRef` `eachObject`, `addCounters.perObject`).
    'eachObject',
    // CR 701.38a, 701.38b: "each creature with one or more votes" (Trap the Trespassers), "each player who received no votes" (Círdan the Shipwright), "each opponent who voted for a
    // choice you voted for" (Erestor of the Council).
    'votedObjects',
    'mostVotedObjects',
    'eachPlayerWithoutVotes',
    'eachOpponentWhoVoted',
    // CR 101.4: "for each player who chose fame" (Seize the Spotlight).
    'eachPlayerWhoChose',
    'eachPlayerByNumber',
    // CR 701.54e (Galadriel, Elven-Queen): "your Ring-bearer" (`ObjectRef` `ringBearer`).
    'ringBearer',
    // CR 113.6, 613.1f (Grothama, All-Devouring): the permanent that grants the ability (`ObjectRef` `granter`).
    'granter',
    // CR 400.7, 608.2c (Timothar, Baron of Bats): "the exiled card" in an ability an effect gives (`ObjectRef` `exiledThisResolution`).
    'exiledThisResolution',
    // D-135: "nonbasic land" (`ObjectFilter.notSupertypes`), "any number of other permanents" and "a creature with the
    // greatest power among creatures they control" (`ChooseSelector.anyNumber` and `greatest`), "the chosen player" of a gift.
    'notSupertypes',
    'anyNumber',
    // D-216: "Untap up to three lands" (`ChooseSelector.upTo`).
    'upTo',
    // D-187: "you may sacrifice one or more Treasures" (`ChooseSelector.atLeastOne`) and "up to that many target creatures" (`TargetSpec.upToThatMany`).
    'atLeastOne',
    'upToThatMany',
    // D-513: "tap up to X target nonland permanents, where X is the number of cards looked at while scrying this way" (`TargetSpec.upToTriggerAmount`).
    'upToTriggerAmount',
    // CR 107.3c, 603.3d: "return up to X target Zombie cards from your graveyard to the battlefield, where X is the number of opponents you have" (`TargetSpec.upToAmount`).
    'upToAmount',
    // CR 122.1, 115.1 (Geth's Summons): "for each opponent who has three or more poison counters as you cast this spell, put up to one target creature card from that player's graveyard ..." (`TargetSpec.opponentsWithPoisonAtLeast`).
    'opponentsWithPoison',
    // D-386 (provisional): "Return X target creature cards from your graveyard to your hand" (`TargetSpec.countX`).
    'countX',
    // Crackle with Power (CR 115.1, 601.2b-c): "each of up to X targets", and "each of X targets" (Meteor Blast), any target, the X announced for the spell (`TargetSpec.countX` with `what` `anyTarget`, `min` 0 for "up to").
    'countXAnyTarget',
    // Comet Storm (CR 702.33c, 601.2b-c): "choose any target, then choose another target for each time this spell was kicked" (`TargetSpec.countKicks`, one target plus one for each kick).
    'countKicks',
    // Hylda group 3 (CR 115.1, 601.2c): "any number of target tapped creatures with different controllers" (`TargetSpec.differentControllers`).
    'differentControllers',
    // Agadeem's Awakening (CR 115.1, 202.3): "that each have a different mana value" (`TargetSpec.differentManaValues`).
    'differentManaValues',
    // Waste Management (CR 115.1, 404.1): "up to two target cards from a single graveyard" (`TargetSpec.singleGraveyard`).
    'singleGraveyard',
    // Guff Rewrites History (CR 115.1, 601.2c): "for each player, choose target ... that player controls" (`TargetSpec.everyController`).
    'everyController',
    // Reunion of the House (CR 115.1, 208.1): "any number of target creature cards with total power 10 or less" (`TargetSpec.totalPowerAtMost`).
    'totalPowerAtMost',
    // Rampaging Yao Guai (CR 115.1, 202.3): "any number of target artifacts and/or enchantments with total mana value X or less" (`TargetSpec.totalManaValueAtMost`).
    'totalManaValueAtMost',
    // V.A.T.S. (CR 115.1, 601.2c, 608.2b): "any number of target creatures with equal toughness" (`TargetSpec.equalToughness`).
    'equalToughness',
    // Secret Tunnel (CR 115.1, 601.2c, 205.3m): "two target creatures you control that share a creature type" (`TargetSpec.shareCreatureType`).
    'shareCreatureType',
    // CR 115.1, 608.2b: "up to three target cards from their graveyard" after "target player" (`TargetSpec.ownedByTarget`).
    'ownedByTarget',
    // CR 115.1, 109.4: "another target creature that player controls" (`TargetSpec.sameControllerAs`).
    'sameControllerAs',
    // Bladegriff Prototype (CR 603.3d): "target nonland permanent of that player's choice" (`TargetSpec.chosenBy`).
    'targetChosenBy',
    // Oath of Druids (CR 102.2, 115.1): "target player who controls more creatures than they do and is their opponent" (`PlayerFilter` `opponentOfTriggerPlayer`, `moreThanTriggerPlayer`).
    'targetOpponentOfTriggerPlayer',
    // Explosion of Riches (CR 115.1, 603.3d): "target opponent chosen at random from among your opponents" (`TargetSpec.random`).
    'targetRandom',
    'greatest',
    'least',
    'giftRecipient',
    // D-210: "each player who discarded a card this way" (`PlayerSelector` `discardedThisWay`).
    'discardedThisWay',
    // Chandra, Fire of Kaladesh: "each player dealt damage this way" (`PlayerSelector` `damagedThisWay`).
    'damagedThisWay',
    // Scythe Specter (CR 202.3, 608.2c): "each player who discarded a card with the greatest mana value among cards discarded this way" (`PlayerSelector` `discardedThisWay` with `greatest`).
    'discardedThisWayGreatest',
    // CR 701.21a (Plaguecrafter): "each player who can't" (`PlayerSelector` `couldntSacrificeThisWay`) and `discard.together`.
    'couldntSacrificeThisWay',
    // CR 701.9, 609.3 (Entropic Battlecruiser): "each opponent who can't" after a discard (`PlayerSelector` `couldntDiscardThisWay`).
    'couldntDiscardThisWay',
    // Creeping Dread (CR 205.2a): "each opponent who discarded a card that shares a card type with the card you discarded" (`PlayerSelector` `discardedThisWay` with `sharesTypeWithYours`).
    'discardedThisWaySharesType',
    // CR 701.21a (Infernal Offering): "each player who sacrificed a creature this way" (`PlayerSelector` `sacrificedThisWay`).
    'sacrificedThisWay',
    // Kwain, Itinerant Meddler; Tempt with Discovery (CR 121.1, 701.23): "each player who drew a card this way", "who searched a library this way" (`PlayerSelector` `actedThisWay`).
    'actedThisWay',
    // CR 608.2c, 122.6 (Orzhov Advokist): "if a player does" after counters were put on creatures they control (`PlayerSelector` `putCountersThisWay`).
    'putCountersThisWay',
    'discardTogether',
    // CR 701.9 (Cathartic Pyre): "discard up to two cards" (`discard.upTo`).
    'discardUpTo',
    // CR 701.20a, 701.9 (Crosis): "reveals their hand and discards all cards of that color" (`discard.revealsHand`, `discard.cards` with `hand`).
    'discardRevealsHand',
    // CR 608.2c (Fortunate Few): "that hasn't been chosen this way" (`chooseObjects.unchosen`).
    'chooseObjectsUnchosen',
    // D-139: "two or more colors" (`ObjectFilter.colorCount`).
    'colorCount',
    // Zimone's Hypothesis: "power of the chosen quality" (`ObjectFilter.powerParity`).
    'powerParity',
    // Twins of Discord (issue 115): "mana value of that quality" (`ObjectFilter.manaValueParity`).
    'manaValueParity',
    // Urza's Saga (CR 202.1): "with mana cost {0} or {1}" (`ObjectFilter.manaCostOneOf`).
    'manaCostOneOf',
    // D-139: "mana value X" and "whose controller was dealt combat damage by this creature this turn".
    'manaValueX',
    // "With mana value X" in the reflexive ability of "you may pay {X}" (`ObjectFilter.manaValueTriggerAmount`).
    'manaValueTriggerAmount',
    // "Shares a color with the mana that land produced" (`ObjectFilter.sharesColorWithTriggerMana`).
    'sharesColorWithTriggerMana',
    // Issue 114 (Localized Destruction): "with power equal to the amount of {E} paid this way" (`ObjectFilter.powerX`).
    'powerX',
    // Aryel: "with power X or less" of a target (`ObjectFilter.powerAtMostX`).
    'powerAtMostX',
    'controllerDamagedBySource',
    // D-139: "the player or planeswalker it's attacking" (`dealDamage.to` `attackedBy`).
    'attackedBy',
    // CR 120.2, 603.2: "deals 2 damage to that permanent or player" (`dealDamage.to` `triggerDamagedRecipient`).
    'triggerDamagedRecipient',
    // D-145: "with a counter on it" (`ObjectFilter.hasCounter`), "target commander" (`ObjectFilter.commander`).
    'hasCounter',
    // CR 205.3i (Wonderscape Sage): "a nonbasic land type" (`ObjectFilter.nonbasicLandType`).
    'nonbasicLandType',
    // CR 122.1 (Wave Goodbye): "without a counter on it" (`ObjectFilter.noCounter`).
    'noCounter',
    // CR 122.1 (Hadana's Climb): "three or more +1/+1 counters on it" (`ObjectFilter.countersAtLeast`).
    'countersAtLeast',
    // Puca's Covenant: "another target permanent card ... from your graveyard" of a trigger about a creature that died (`ObjectFilter.notTriggerCard`).
    'notTriggerCard',
    // Animal Friend (CR 113.6, 613.1f): "other than [the Aura that gives the ability]" (`ObjectFilter.notGranter`).
    'notGranter',
    'commander',
    // CR 903.3 (Subjugate the Hobbits): "each noncommander creature" (`ObjectFilter.notCommander`).
    'notCommander',
    // D-416 (CR 700.9): "modified creature" (`ObjectFilter.modified`).
    'modified',
    // CR 701.15b: "a goaded creature" (`ObjectFilter.goaded`).
    'goaded',
    // CR 701.60a: "a suspected creature" (`ObjectFilter.suspected`) and "goaded and/or suspected creatures" (`ObjectFilter.goadedOrSuspected`).
    'suspected',
    'goadedOrSuspected',
    // CR 708.2: "a face-down permanent", "a face-up creature" (`ObjectFilter.facing`).
    'faceDown',
  ],
  // Conditions of `entersTapped.unless` (CR 614.12), of the `conditional` effect (CR 608.2c) and of
  // the intervening "if" (CR 603.4): counts of permanents and opponents, "was kicked" (CR 702.33d),
  // combined.
  conditionKinds: [
    'controlsAtLeast',
    'opponentsAtLeast',
    // CR 104.3 (Hot Pursuit): "if two or more players have lost the game" (`playersLostAtLeast`).
    'playersLostAtLeast',
    // D-601 (CR 122.1): "an opponent has three or more poison counters".
    'opponentPoisonAtLeast',
    // Guul Draz Specter (CR 402.1): "an opponent has no cards in hand".
    'opponentCardsInHand',
    'kicked',
    // Issue 244: "If you cast this spell during your main phase" (CR 601.2, 505.1).
    'castInOwnMainPhase',
    // Issue 233: "If X is 5 or more" (CR 107.3a).
    'xAtLeast',
    // D-129: "if a replicate cost was paid for it" (CR 702.56a).
    'replicated',
    // CR 702.153a: "if a casualty cost was paid for it".
    'casualtyPaid',
    // CR 702.78a: "if its conspire cost was paid".
    'conspirePaid',
    // CR 118.8, 701.68a: "if this spell's additional cost was paid" (the optional blight).
    'additionalCostPaid',
    // Orator of Ojutai: an optional reveal, or a permanent of the kind controlled as the spell was cast.
    'revealedOrControlledAsCast',
    // D-491: "if you sacrificed one or more creatures to cast it" (`Cost` `sacrifice` with `anyNumber`).
    'sacrificedAsCost',
    'controlCommander',
    'sourceHasCounter',
    'sourceHasAnyCounter',
    // D-120: "that creature's power or toughness is greater than this creature's" (Evolve).
    'subjectGreaterPt',
    // D-229: "if that player controls more lands than you".
    'subjectControllerHasMore',
    // Auntie Ool, Massacre Girl, Lasting Tarfire: "if you control that creature", "if its toughness was less than 1", "if you put a counter on a creature this turn".
    'subjectControlledByYou',
    // Firkraag: "if that creature had to attack this combat".
    'subjectHadToAttack',
    // CR 702.154c: "if it enlisted a creature this combat" (Aradesh, the Founder).
    'subjectEnlisted',
    // Endless Evil: "if that creature was a Horror".
    'subjectMatches',
    'subjectStat',
    // Selvala: "if its power is greater than each other creature's power".
    'subjectGreaterThanEach',
    // Wakka, Shelinda: "if a counter was put on ~ this turn", "if its power is less than ~'s power".
    'counterPutOnThisThisTurn',
    'subjectPowerLessThanThis',
    // CR 201.2, 603.4 (Guardian Project): "if it doesn't have the same name as another creature you control or a creature card in your graveyard".
    'subjectSharesNameWith',
    'putCountersThisTurn',
    // Bruna deck: "if that player controls more creatures than you" in a trigger about a player.
    'triggerPlayerHasMore',
    // Aerial Surveyor: "if defending player controls more lands than you" in an attacks trigger of the creature itself.
    'defendingPlayerHasMore',
    // CR 508.5, 509.1b (Hooded Horror): "defending player controls the most creatures or is tied for the most".
    'defendingPlayerControlsMostCreatures',
    'defendingPlayerControlsAtLeast',
    // Tataru Taru: "if it isn't that player's turn" in a trigger about a player.
    'triggerPlayerTurn',
    // O-Kagachi: "if that player attacked you during their last turn" in a trigger about a player.
    'triggerPlayerAttackedYouLastTurn',
    // Fevered Visions: "if the player is your opponent and has four or more cards in hand" in the effect of a trigger about a player.
    'triggerPlayerIsOpponent',
    'triggerPlayerStat',
    // Battle Angels of Tyr: "if that player has more life than each other player".
    'triggerPlayerHasMost',
    // Crimson Honor Guard: "unless they control a commander" in the effect of a trigger about a player.
    'triggerPlayerControlsCommander',
    // Turf War: "if that player controls one or more lands with contested counters on them" in a trigger about a player.
    'triggerPlayerControlsAtLeast',
    // Overclocked Electromancer (CR 120.10): "if that creature was dealt excess damage this turn" in a trigger about combat damage to a creature.
    'damagedDealtExcessThisTurn',
    // Kianne, Corrupted Memory: "as long as ~'s power is even", read as a permission to cast is used.
    'thisPowerParity',
    // D-229: "as long as there are fewer than eight cards in your graveyard".
    'cardsInGraveyard',
    // D-331: "as long as there are no cards in your library".
    'cardsInLibrary',
    // CR 701.21a (Evendo Brushrazer): "you've sacrificed a nontoken permanent this turn".
    'sacrificedThisTurn',
    // CR 701.8a (Cobra Trap): "a noncreature permanent under your control was destroyed this turn by a spell or ability an opponent controlled".
    'destroyedThisTurn',
    // Lorehold group 3: "if a player has one or fewer cards in hand" (CR 402.1, 603.4).
    'aPlayerCardsInHand',
    // D-124: "if it escaped", "unless it escaped" (as `not`).
    'escaped',
    // CR 702.143a: "if this spell was foretold".
    'foretold',
    // CR 118.9 (Baleful Mastery): "If the {1}{B} cost was paid".
    'castForAlternative',
    // D-127: "if this permanent came under your control since the beginning of your last upkeep" (Echo).
    'cameUnderControlSinceLastUpkeep',
    // D-131: any state-reading amount compared with a number ("total power 8 or greater", "seven or more
    // creature cards in your graveyard").
    'amountIs',
    // Quandrix Unlimited deck, group G: "you control a prime number of lands".
    'amountIsPrime',
    // CR 603.4: "if the number of attacking creatures is greater than the number of quest counters on ~".
    'amountGreaterThan',
    // D-131: "if you're the monarch" (CR 725): a player has a designation.
    'playerHasDesignation',
    // CR 702.179e, 702.178a: "Max speed -- [ability]", "if you have max speed".
    'maxSpeed',
    // CR 122.1i, 728.1: "as long as defending player has a rad counter" (Nightkin Ambusher).
    'playerHasRadCounters',
    // CR 309.7, 701.49c: "Activate only if you've completed a dungeon".
    'completedDungeon',
    // D-235: "Activate only if this Class is level N".
    'classLevelIs',
    // D-133: "as long as you have 30 or more life", "as long as it's untapped" (also "if you control your commander").
    'lifeTotal',
    // CR 119.1: "as long as an opponent's life total is less than half their starting life total".
    'lifeBelowHalfStarting',
    'thisMatches',
    // D-135: "if you do" (CR 603.12), "if it's a Zombie card", "if the gift was promised", "if an opponent controls four or
    // more nonbasic lands".
    'didPrevious',
    // D-661: "if the total mana value of the cards exiled this way is 13 or less" (`movedTotalManaValue`).
    'movedTotalManaValue',
    // Mysterious Stranger (CR 608.2c): "If two or more cards are exiled this way".
    'movedAtLeast',
    // Goblin Welder (CR 608.2b): "If both targets are still legal as this ability resolves".
    'allTargetsLegal',
    // CR 205.2a: "If two cards that share all their card types were milled this way" (`movedShareAllCardTypes`).
    'movedShareAllCardTypes',
    // CR 105.1: "If two nonland cards that share a color were milled this way" (`movedShareColorNonland`).
    'movedShareColorNonland',
    // CR 202.3, 608.2c: "If that card's mana value is less than or equal to the number of experience counters you have" (`manaValueAtMostAmount`).
    'manaValueAtMostAmount',
    // CR 202.3, 608.2c: "if the exiled card's mana value is 4 or greater" (`manaValueAtLeastAmount`).
    'manaValueAtLeastAmount',
    // CR 208.1, 608.2c: "if its power is less than or equal to the revealed card's power" (`powerAtMostAmount`).
    'powerAtMostAmount',
    // D-210: "if a creature card was discarded this way" (`thisWayAtLeast`).
    'thisWayAtLeast',
    // CR 202.3, 608.2c (Cait, Cage Brawler): "if you discarded the card with the greatest mana value among those cards or tied for greatest".
    'youDiscardedGreatestThisWay',
    // CR 700.4, 608.2h (Saw in Half): "If that creature dies this way".
    'diedThisWay',
    'objectMatches',
    // CR 603.4, 707.10e (Exterminator Magmarch): "if another opponent controls one or more nonland permanents that spell could target".
    'spellCouldTarget',
    // CR 602.2b, 701.9a (Moria Scavenger): "If the discarded card was a creature card".
    'discardedAsCostMatches',
    // CR 118.8, 608.2h (Nasty End): "If the sacrificed creature was legendary".
    'sacrificedAsCostMatches',
    // CR 602.2b, 113.7a (Wonderscape Sage): "unless that land had a nonbasic land type" (`returnedAsCostMatches`, `ObjectFilter.nonbasicLandType`).
    'returnedAsCostMatches',
    'giftPromised',
    // CR 702.175a: "if its offspring cost was paid".
    'offspringPaid',
    'opponentControlsAtLeast',
    // CR 109.4 (Hagra Mauling): "if an opponent controls no basic lands".
    'opponentControlsNone',
    // CR 508.6 (Avenge): "if a player attacked you during their last turn".
    'playerAttackedYouLastTurn',
    // D-139: "if you control the artifact with the greatest mana value or tied for the greatest mana value".
    'controlsGreatest',
    // D-139: "when this artifact enters during the declare attackers step" (`duringStep`).
    'duringStep',
    // Berserker's Frenzy: "Cast this spell only before combat or during combat before blockers are declared" (`beforeBlockers`).
    'beforeBlockers',
    // Heavy Fog: "only if you've been attacked this step" (`youWereAttackedThisCombat`).
    'youWereAttackedThisCombat',
    // Loyal Retainers: "Activate only during your turn, before attackers are declared" (`beforeAttackers`).
    'beforeAttackers',
    // D-187: "if it's your main phase" (`yourMainPhase`).
    'yourMainPhase',
    // Issue 144: "If it's your combat phase" (`yourCombatPhase`).
    'yourCombatPhase',
    // Y'shtola Rhul: "if it's the first end step of the turn".
    'firstEndStep',
    // D-206: "during your turn" (`yourTurn`), "if a card left your graveyard this turn", "if at least four mana was spent to cast it", "if this spell was cast from a graveyard".
    'yourTurn',
    // CR 513.1: "during each opponent's end step" (`opponentsEndStep`), the condition of a permission to cast as though with flash.
    'opponentsEndStep',
    // CR 503.1 (Eternal Dragon): "Activate only during your upkeep" (`yourUpkeep`).
    'yourUpkeep',
    // CR 511.1, 602.5b (Desert): "Activate only during the end of combat step" (`endOfCombatStep`).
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
    // CR 603.4: "When this creature enters, if you cast it".
    'wasCast',
    // Patagia Viper (CR 601.2h, 400.7d): "unless {U} was spent to cast it".
    'manaColorSpent',
    // Adamant (CR 601.2h): "if at least three red mana was spent to cast this spell".
    'colorManaSpentAtLeast',
    // Adipose Offspring: "if this creature's emerge cost was paid".
    'emergeCostPaid',
    'spellTargets',
    // D-149: "if none of those creatures attacked you" (`not` of `attackersAttackedYou`), "during your first, second, or third turn",
    // "you control three or more lands with the same name".
    'attackersAttackedYou',
    // D-643: "if two or more of those creatures are attacking you and/or planeswalkers you control".
    'attackersAtYouAtLeast',
    // D-648: "if that opponent has more life than another of your opponents".
    'attackedHasMoreLifeThanOtherOpponent',
    // CR 508.1b (Norn's Decree): "if one or more players being attacked are poisoned".
    'attackedPlayerPoisoned',
    // Namor: "attacks a player who has more life than you" (`attackedHasMoreLifeThanYou`).
    'attackedHasMoreLifeThanYou',
    // Sword Coast Sailor: "if no opponent has more life than that player" in an attacks trigger at a player.
    'noOpponentHasMoreLifeThanAttacked',
    // The Spear of Bashenga, M'Baku: "attacks the monarch", "if that player is the monarch" (`attackedPlayerHasDesignation`).
    'attackedPlayerHasDesignation',
    // Galadriel group 1: "if this is the second time this ability has resolved this turn", "if you chose a creature other than ~ as your Ring-bearer".
    'abilityResolvedTimes',
    'abilityActivatedTimes',
    'ringBearerChosen',
    'ownTurnNumber',
    'sameNameAtLeast',
    // D-151: "two or more nonland permanents entered the battlefield under your control this turn", "an opponent was dealt 7 or more damage".
    'enteredThisTurn',
    // D-423: "as long as this Aura entered this turn".
    'thisEnteredThisTurn',
    // CR 701.37b: "as long as this creature is monstrous".
    'thisMonstrous',
    // CR 702.186b: "∞ — [ability]" is the ability as long as the permanent is harnessed.
    'thisHarnessed',
    // CR 702.112b: "as long as this creature is renowned".
    'thisRenowned',
    // CR 702.171b: "while saddled".
    'thisSaddled',
    'playerDealtDamage',
    // D-475: "if a player was dealt combat damage by a Zombie this turn".
    'combatDamagedBy',
    // D-252: "if you gained 3 or more life this turn".
    'lifeGainedThisTurn',
    'lifeGainedAndLostThisTurn',
    // CR 119.3: "if you lost 2 or more life this turn", "if you gained or lost life this turn".
    'youLostLifeThisTurn',
    // CR 119.3: "if a player lost 4 or more life this turn".
    'aPlayerLostLifeThisTurn',
    // CR 701.9: "if a player discarded a card this turn".
    'aPlayerDiscardedThisTurn',
    // Issue 159: "if you've cast a spell from a graveyard or activated an ability of a card in a graveyard this turn".
    'castFromGraveyardThisTurn',
    // D-318: "Activate only if you've cast three or more spells this turn".
    'spellsCastThisTurn',
    // CR 702.29a (Spellpyre Phoenix): "if you cycled two or more cards this turn".
    'cardsCycledThisTurn',
    // Issue 345: "if no spells were cast last turn", "if a player cast two or more spells last turn".
    'spellsCastLastTurn',
    // Issue 279: "if you attacked with three or more creatures this turn".
    'attackedWithCreaturesThisTurn',
    // The Chain Veil: "if you didn't activate a loyalty ability of a planeswalker this turn".
    'loyaltyAbilityActivatedThisTurn',
    // CR 702.142a: "Boast" ("Activate only if this creature attacked this turn").
    'thisAttackedThisTurn',
    // CR 506.4, 611.3a (Tromokratis): "unless it's attacking or blocking".
    'thisInCombat',
    // CR 506.4, 509.1g (Sting, the Glinting Dagger): "as long as it's blocking or blocked by a Goblin or Orc".
    'blockingOrBlockedBy',
    // CR 506.5 (Security Bypass): "as long as enchanted creature is attacking alone".
    'attackingAlone',
    // CR 506.5 (Thijarian Witness): "if it was attacking or blocking alone".
    'subjectWasAloneInCombat',
    // Carpet of Flowers (CR 603.4): "if you haven't added mana with this ability this turn".
    'notAddedManaWithThisAbility',
    // Ace's Baseball Bat: "as long as equipped creature is attacking".
    'attachedIsAttacking',
    // CR 303.4e, 613.1b (Dog Umbra): "as long as another player controls enchanted creature".
    'attachedControlledByAnother',
    // CR 702.187b: "Mayhem" ("As long as you discarded this card this turn").
    'thisDiscardedThisTurn',
    // Chandra, Fire of Kaladesh: "If ~ has dealt 3 or more damage this turn".
    'thisDealtDamageThisTurn',
    'yourNoncombatDamageThisTurn',
    // Wave of Rats: "if it dealt combat damage to a player this turn".
    'thisDealtCombatDamageToPlayerThisTurn',
    // Kytheon: "if ~ and at least two other creatures attacked this combat".
    'thisAndOthersAttackedThisCombat',
    // D-271: "if the result is 1" (after a die roll), "if this card is in your graveyard".
    'dieResult',
    // Sword of Hours (CR 706.2): "if the result is greater than the damage dealt".
    'dieResultAbove',
    // Luck Bobblehead (CR 706.2): "If you rolled 6 exactly seven times".
    'diceResultCount',
    // Mr. House (CR 706.2): "If you rolled 6 or higher".
    'rolledAtLeast',
    // CR 701.30d: "If you win" after a clash.
    'clashWon',
    // CR 705.2: "If you win the flip" after "flip a coin".
    'coinFlipWon',
    'chosenAtLeast',
    // CR 705.2: "If you win all the flips" (Squee's Revenge).
    'coinFlipsAllWon',
    // CR 705.2: "If you won five flips this way" (Yusri).
    'coinFlipsWonAtLeast',
    // CR 701.38a: "If time gets more votes", "if the vote is tied" after a vote.
    'voteMost',
    'voteTied',
    // CR 701.38a, 701.38b: "If no creature got votes" after a vote for permanents (Vault 11: Voter's Dilemma).
    'noObjectVotes',
    // CR 101.4: "If each opponent chose silence" after an `eachPlayerChooses`.
    'allChose',
    // CR 101.4: "If they match" after an `eachPlayerChooses` (Expert-Level Safe).
    'choicesMatch',
    // "If X is 10 or more" (CR 107.3, 608.2c).
    'thisInYourGraveyard',
    // CR 603.4 (Animate Dead): "if it's on the battlefield".
    'thisOnBattlefield',
    // CR 113.6b (Eminence): "if ~ is in the command zone or on the battlefield".
    'thisInCommandOrBattlefield',
    // CR 113.6b: "if ~ is in the command zone".
    'thisInCommandZone',
    // CR 702.62b, 603.4 (Nihilith): "if this card is suspended".
    'thisSuspended',
    // CR 113.6b, 603.4 (Cosima): "if ~ is exiled".
    'thisExiled',
    // CR 719.3a: "this Case is solved" (its negation is "and this Case is not solved").
    'thisSolved',
    // D-151: "Khans — ..." (the option the permanent chose as it entered).
    'chosenOption',
    // D-151: Dethrone ("attacking the player with the most life or tied for most life") and Pack tactics ("total power 6 or greater").
    'attackingMostLife',
    'attackersTotalPower',
    // D-196: "if you control your Ring-bearer" (CR 701.54e).
    'controlsRingBearer',
    // CR 701.54: "if this creature is your Ring-bearer", "if the Ring has tempted you two or more times this game".
    'thisIsRingBearer',
    'ringTemptedAtLeast',
    // D-278: "if you both own and control this creature and a creature named X" (CR 701.42a).
    'ownsAndControlsNamed',
    // D-286: "as long as this creature is paired with another creature" (CR 702.95b), and the engine's own intervening "if" of soulbond.
    'paired',
    'soulbondReady',
    'and',
    'or',
    'not',
  ],
  // The continuous-effect nodes (`modifyPt`, `setPt`, `loseAllAbilities`, `setTypes`, `setColors`,
  // `grantKeyword`) run until end of turn (CR 611.2a, 514.2): a `ContinuousEffect` in the game
  // state. `permanent` stays out until a supported card needs it; the interpreter would run it.
  durationKinds: [
    'untilEndOfTurn',
    'untilYourNextTurn',
    // CR 611.2a (Hildibrand Manderville): `mayCast.duration`, "until the end of your next turn".
    'untilEndOfNextTurn',
    // CR 611.2b (Minas Morgul): `setTypes.whileHasCounter`, "for as long as that creature has a shadow counter on it".
    'whileHasCounter',
    'forAsLongAsYouControlThis',
    'forAsLongAsThisRemains',
    // CR 611.2b (Immovable Rod): "for as long as this artifact remains tapped".
    'forAsLongAsThisRemainsTapped',
    // Zygon Infiltrator: `becomeCopy.duration`, "for as long as that creature remains tapped".
    'whileCopiedRemainsTapped',
    'untilNextUntapStep',
    'thisCombat',
    // CR 500.5a, 611.2a (Tahngarth, First Mate): `gainControl`, "until end of combat".
    'untilEndOfCombat',
    // CR 508.1d, 611.2a (Sizzling Soloist): "attacks during its controller's next combat phase if able".
    'untilItsControllersNextCombat',
  ],
  // CR 611.3, 613.1f, 613.4c: "+N/+N" in layer 7c and keyword grants in layer 6, from `derive`.
  // D-094: `restriction` ("can't block", "can't be blocked", "attacks each combat if able",
  // "doesn't untap", "can't be countered") from the permanent's own ability, an attached one or a filter.
  // D-095: `costReduction` ("costs {1} less to cast for each ...", "Artifact spells you cast cost {1} less").
  // D-099: `grantAbility` gives a mana ability ("Lands you control have "{T}: Add one mana of any color."").
  staticKinds: [
    'allCreatureTypes',
    // Issue 104: "Each creature card in your hand has cycling {1}{U}." (CR 702.29a).
    'grantKeywordToHandCards',
    // Issue 145: "Creature spells you cast have demonstrate." (CR 702.144a, 702.51a).
    'grantKeywordToSpells',
    // "Each instant and sorcery card in your graveyard has flashback. The flashback cost is equal to that card's mana cost." (CR 702.34a).
    'grantFlashbackToGraveyardCards',
    // "Each enchantment card in your hand has miracle. Its miracle cost is equal to its mana cost reduced by {4}." (CR 702.94a, 702.138a).
    'grantKeywordFromManaCost',
    // "Elemental permanent spells you cast from your hand gain evoke {4} as you cast them." (CR 702.74a, 118.9).
    'grantAlternativeCostToSpells',
    // Issue 105: "You may pay eight {E} rather than pay the mana cost for permanent spells you cast." (CR 118.9, 107.14).
    'grantEnergyAlternative',
    // Fist of Suns: a fixed mana cost rather than the mana cost of the spells the controller casts (`grantManaAlternative`).
    'grantManaAlternative',
    // "Once during each of your turns, you may cast a spell from your hand by paying life equal to its mana value rather than paying its mana cost." (CR 118.9, 601.2b).
    'castOnceEachTurn',
    'noMaximumHandSize',
    // Price of Knowledge: "Players have no maximum hand size." (`noMaximumHandSize.everyPlayer`, CR 402.2).
    'noMaximumHandSizeEveryPlayer',
    // Library of Leng: "If an effect causes you to discard a card, discard it, but you may put it on top of your library instead" (CR 614.1a, 701.9).
    'discardToLibraryTop',
    // Altar of the Pantheon: "Your devotion to each color and each combination of colors is increased by one." (CR 700.5).
    'devotionBonus',
    // Twenty-Toed Toad: "Your maximum hand size is twenty." (CR 402.2, 613.11).
    'maximumHandSize',
    // Jin-Gitaxias: "Each opponent's maximum hand size is reduced by seven." (CR 402.2, 613.11).
    'opponentsMaximumHandSizeReduced',
    // Thought Eater: "Your maximum hand size is reduced by three." (CR 402.2, 613.11).
    'maximumHandSizeReduced',
    // Issue 201: "Enchanted creature ... is goaded" (CR 701.15).
    'goaded',
    // Fealty to the Realm: "The monarch controls enchanted creature." (CR 613.1b, 725.1).
    'controlAttached',
    // D-125: "You may play an additional land on each of your turns."
    'additionalLandDrops',
    // D-125: "You may look at the top card of your library any time."
    'lookAtTopOfLibrary',
    // CR 401.5: "Play with the top card of your library revealed." and "You may play lands from the top of your library."
    'revealTopOfLibrary',
    'drawFromBottom',
    'playLandsFromTopOfLibrary',
    // D-125: "Creatures can't attack you unless their controller pays {M} for each creature ..."
    'attackTax',
    // CR 122.1d: "Stun counters can't be removed from permanents your opponents control."
    'cantRemoveCounters',
    // D-647: "Inklings can't attack you or planeswalkers you control."
    'cantAttackYou',
    // D-125: "You may choose not to untap ~ during your untap step."
    'optionalUntap',
    // CR 701.20a, 121.1 (Inquisitor Eisenhorn): "You may reveal the first card you draw each turn as you draw it."
    'revealFirstDraw',
    // CR 701.43d: "You may exert ~ as it attacks."
    'exertOnAttack',
    // Galadriel group 3: "This creature saddles Mounts and crews Vehicles as though its power were 2 greater." (CR 702.122a, 702.171a).
    'crewSaddleBonus',
    // D-229: "Untap all creatures you control during each other player's untap step."
    'untapInOthersUntapStep',
    'modifyPt',
    'characteristicPt',
    'grantKeyword',
    // Colossus Hammer (CR 613.1f): "Equipped creature gets +10/+10 and loses flying".
    'loseKeyword',
    'grantAbility',
    'restriction',
    'costReduction',
    // CR 105.2, 601.2f (Seal of the Guildpact): a reduction for each of the permanent's chosen colors the spell is.
    'costReductionPerChosenColor',
    // D-149: "Spells your opponents cast that target this creature cost {2} more to cast" (CR 601.2f).
    'costIncrease',
    // D-641: "Strive — ~ costs {2}{R} more to cast for each target beyond the first" (CR 601.2f).
    'costPerExtraTarget',
    // D-425: "Equip abilities you activate that target enchanted creature cost {3} less to activate".
    'abilityCostReduction',
    // CR 702.29a, 118.9 (Gavi, New Perspectives): "You may pay {1} rather than pay the cycling cost of the first card you cycle each turn".
    'cyclingCostReplacement',
    // Kopala, Warden of Waves: "Abilities your opponents activate that target a Merfolk you control cost {2} more to activate" (CR 601.2f, 602.2b).
    'abilityCostIncrease',
    'setTypes',
    // D-133: "You may cast this card from your graveyard as long as you control a Zombie."
    'castFromGraveyard',
    // D-229: "~ isn't a creature" (layer 4, with a condition that reads no characteristic).
    'loseTypes',
    // Bello, Bard of the Brambles: "each ... is a 4/4 Elemental creature in addition to its other types and has ...": one effect of layers 4, 6 and 7b (CR 613.6).
    'animate',
    // D-139: base power and toughness, "can't be blocked by Walls", "has the power, toughness and creature types of the last creature
    // card exiled with it", "You may cast artifact spells as though they had flash".
    'setPt',
    'cantBeBlockedBy',
    // Ace's Baseball Bat: "must be blocked by a Dalek if able".
    'mustBeBlockedBy',
    // Zurgo Bellstriker: "~ can't block creatures with power 2 or greater", the mirror of `cantBeBlockedBy`.
    'cantBlockCreatures',
    'takeFromLinkedExile',
    // Issue 144: "As long as the top card of your library is a Goblin card, this creature has all activated abilities of that card."
    'grantActivatedAbilitiesOfTopCard',
    // Issue 102 (Steward of the Harvest): "Creatures you control have all activated abilities of all land cards exiled with ~".
    'grantActivatedAbilitiesOfLinkedExile',
    // Cairn Wanderer, Soulflayer: "As long as a creature card with flying is in a graveyard, this creature has flying. The same is true for ..." (CR 613.1f, 702.66a).
    'grantKeywordsOfCards',
    // Manascape Refractor: "You may spend mana as though it were mana of any color to pay the activation costs of ~'s abilities."
    'abilitiesPayAsAnyColor',
    // Chromatic Orrery: "You may spend mana as though it were mana of any color." (CR 609.4b)
    'spendManaAsAnyColor',
    // K'rrik, Son of Yawgmoth: "For each {B} in a cost, you may pay 2 life rather than pay that mana." (CR 107.4f, 118.3).
    'payLifeForColoredMana',
    'castAsThoughFlash',
    // CR 103.6: "If this card is in your opening hand, you may begin the game with it on the battlefield." (`beginGameOnBattlefield`).
    'beginGameOnBattlefield',
    // Death Toll deck, group C: "As long as ~ isn't on the battlefield, it's a 1/1 Insect creature in addition to its other types." (`creatureOffBattlefield`, CR 604.3).
    'creatureOffBattlefield',
    // Painbow deck, group 1: "~ is all colors." (`allColors`, CR 604.3, 613.1e).
    'allColors',
    // "If ~ is your commander, choose a color before the game begins. ~ is the chosen color." (`chosenCommanderColor`, CR 607.2p, 903.4b).
    'chosenCommanderColor',
    // D-145: "can't attack or block unless you control another creature with power 4 or greater"; "Enchanted creature loses all
    // abilities and is a green Elk creature" (`loseAllAbilities`, `setColors`, `setTypes` without `additive`).
    'restrictionUnless',
    'loseAllAbilities',
    // CR 602.5, 607.2d (Phyrexian Revoker): "Activated abilities of sources with the chosen name can't be activated" (`cantActivateChosenName`).
    'cantActivateChosenName',
    'setColors',
    // D-149: "Prevent all combat damage that would be dealt to this creature", "You have hexproof", "You can't lose the game and your
    // opponents can't win the game" (`cantLoseGame`, `opponentsCantWin`), "You can't cast ~ during your first, second, or third turns".
    'preventDamageToThis',
    // Planeswalker Party deck: "Prevent all combat damage that would be dealt by this creature", "... to you and other permanents you control".
    'preventDamageAround',
    'playerHexproof',
    // CR 702.18b (Solitary Confinement): "You have shroud".
    'playerShroud',
    'cantLoseGame',
    'opponentsCantWin',
    // CR 104.2b, 104.3 (Abyssal Persecutor): "You can't win the game and your opponents can't lose the game."
    'cantWinGame',
    'opponentsCantLose',
    // CR 508.1d (Seeker of Slaanesh): "Each opponent must attack with at least one creature each combat if able."
    'opponentsMustAttack',
    // CR 508.1a (Elrond of the White Council): "This creature can't attack its owner."
    'cantAttackItsOwner',
    // D-363 (CR 119.7): "Your opponents can't gain life."
    'cantGainLife',
    // CR 120.3a (Archon of Coronation): "Damage doesn't cause you to lose life."
    'damageNoLifeLoss',
    // CR 606.1, 101.2 (The Immortal Sun): "Players can't activate planeswalkers' loyalty abilities."
    'cantActivateLoyaltyAbilities',
    // CR 602.5, 605.1a, 109.2 (Null Rod, Linvala, Keeper of Silence): "Activated abilities of artifacts can't be activated."
    'cantActivateTypedAbilities',
    // CR 606.4, 606.5 (Carth the Lion): "Planeswalkers' loyalty abilities you activate cost an additional [+1] to activate."
    'loyaltyCostIncrease',
    // CR 704.5i (Sanctum Lurker): "Planeswalkers you control aren't put into their owners' graveyards for having 0 loyalty."
    'zeroLoyaltyKept',
    // CR 606.3, 114.4 (Teferi, Temporal Archmage's emblem): "You may activate loyalty abilities of planeswalkers you control on any player's turn any time you could cast an instant."
    'instantSpeedLoyalty',
    // CR 702.6a, 602.5d (Leonin Shikari): "You may activate equip abilities any time you could cast an instant."
    'instantSpeedEquip',
    'firstEquipCostReplacement',
    // CR 614.10, 500.7 (Trouble in Pairs): "If an opponent would begin an extra turn, that player skips that turn instead."
    'opponentsSkipExtraTurns',
    // CR 614.10, 500.7 (Gerrard's Hourglass Pendant): "If a player would begin an extra turn, that player skips that turn instead."
    'playersSkipExtraTurns',
    // CR 614.10, 504.1 (Wild Wasteland): "Skip your draw step."
    'skipsDrawStep',
    // CR 728.1a (Strong, the Brutish Thespian): "You gain life rather than lose life from radiation."
    'radiationGainsLife',
    // Planeswalker Party deck (CR 121.2b): "Each opponent can't draw more than one card each turn."
    'drawLimit',
    // Silent Arbiter (CR 508.1c, 509.1b): "No more than one creature can attack each combat."
    'combatCreatureLimit',
    // CR 615.12, 702.80a, 120.3d: "Damage can't be prevented.", "All damage is dealt as though its source had wither."
    'damageCantBePrevented',
    'damageAsThoughWither',
    // Grafdigger's Cage (CR 101.2, 614.1d): creature cards of graveyards and libraries can't enter, and no spell is cast from there.
    'noCreatureEntryFromGraveyardOrLibrary',
    'noCastFromGraveyardOrLibrary',
    'entersDontTrigger',
    // CR 701.23, 614.1a: "If an opponent would search a library, that player searches the top four cards of that library instead."
    'opponentSearchTopOnly',
    // CR 701.23, 116.2d (Leonin Arbiter): "Players can't search libraries", with the special action that ignores it.
    'cantSearchLibraries',
    // CR 723.2, 723.5, 701.23, 609.4b (Opposition Agent): control of an opponent while they search, and the cards they find are exiled.
    'controlOpponentsSearching',
    'opponentSearchExiles',
    // D-377 (CR 702.16): "You have protection from the chosen card type."
    'playerProtection',
    // D-380 (CR 122.6, 101.2): "Creatures you control can't have -1/-1 counters put on them."
    'cantHaveCounters',
    // CR 701.21a, 101.2: "This artifact can't be sacrificed."
    'cantBeSacrificed',
    // CR 202.3 (Bell Borca, Spectral Sergeant): "Note the mana value of each card as it's put into exile."
    'notesExiledManaValue',
    // CR 603.2d, 309.4c: "Room abilities of dungeons you own trigger an additional time."
    'roomAbilitiesTriggerAgain',
    // D-220: "If a triggered ability of ... triggers, that ability triggers an additional time" (`doubleTriggers`).
    'doubleTriggers',
    'cantCastThis',
    // D-149: "As long as this creature is attacking, creatures can't block unless their controller pays {1} for each of those creatures".
    'blockTax',
    // Mystic Barrier (CR 508.1a): "Each player may attack only the nearest opponent in the last chosen direction ...".
    'attackOnlyNearestChosen',
    // D-151: "You don't lose unspent red mana as steps and phases end."
    'unspentManaStays',
    // Issue 81 (Omnath, Locus of the Void): "If you would lose unspent mana, that mana becomes colorless instead."
    'unspentManaBecomesColorless',
    // Enhanced Surveillance: "You may look at an additional two cards each time you surveil."
    'surveilLookAdditional',
    // CR 701.38d (Tivit, Seller of Secrets): "While voting, you may vote an additional time."
    'extraVote',
    'extraVillainousChoice',
    // D-151: "You may cast creature spells with power 4 or greater from the top of your library."
    'castFromTopOfLibrary',
    /** The Fourth Doctor: the engine's `playFromLibraryTopOnceEachTurn`. */
    'playFromLibraryTopOnceEachTurn',
    // D-232: "Once during each of your turns, you may play a land from your graveyard or cast a permanent spell ... from your graveyard."
    'playFromGraveyardOnceEachTurn',
    // Eye of Duskmantle: "You may play lands and cast spells from among cards in your graveyard you've surveilled this turn. ... you pay life equal to its mana value".
    'playSurveiledFromGraveyard',
    // Hades, Sorcerer of Eld: "During your turn, you may play cards from your graveyard."
    'playFromGraveyardYourTurn',
    // Coram, the Undertaker: play a land and cast a spell from the graveyards of all players among the cards put there from libraries this turn.
    'playFromGraveyardsPutFromLibraries',
    // CR 601.2a, 305.1: "During each of your turns, you may play a land and cast a permanent spell of each permanent type from your graveyard."
    'playFromGraveyardEachType',
    // CR 305.1: "You may play Forests from your graveyard."
    'playLandsFromGraveyard',
    // CR 607.2a, 601.2a (Evendo Brushrazer): "you may play cards exiled with this creature".
    'playFromLinkedExile',
    // CR 601.2a, 305.1 (Haldan, Avid Arcanist): "You may play lands and cast noncreature spells from among cards you exiled that have fetch counters on them".
    'playFromExiledByYou',
    // Issue 345 (CR 702.10b, 302.6): "You may activate abilities of creatures you control as though those creatures had haste."
    'activateAsThoughHaste',
    // CR 702.170a (Doc Aurlock, Grizzled Genius): "Plotting cards from your hand costs {2} less."
    'plotCostReduction',
    // CR 702.170a, 702.170f (Fblthp, Lost on the Range): "The top card of your library has plot. The plot cost is equal to its mana cost." and "You may plot nonland cards from the top of your library."
    'topCardHasPlotOfManaCost',
    'plotFromTopOfLibrary',
    // CR 702.143a, 116.2h (Ranar the Ever-Watchful): "The first card you foretell each turn costs {0} to foretell."
    'firstForetellFree',
    // CR 702.143a, 116.2h, 118.7a (Cosmos Charger): "Foretelling cards from your hand costs {1} less and can be done on any player's turn."
    'foretellActionBoost',
    // Issue 115 (Morophon, the Boundless, CR 601.2f, 118.7): "cost {W}{U}{B}{R}{G} less to cast. This effect reduces only the amount of colored mana you pay."
    'colorCostReduction',
    // The Defiler cycle (CR 118.8, 601.2b, 601.2f): "As an additional cost to cast blue permanent spells, you may pay 2 life. Those spells cost {U} less to cast if you paid life this way."
    'payLifeColorReduction',
    // Chorus of the Conclave (CR 118.8, 601.2b): "you may pay any amount of mana" for +1/+1 counters.
    'payAnyManaForCounters',
    // CR 606.3: "You may activate the loyalty abilities of planeswalkers you control twice each turn rather than only once."
    'loyaltyActivationLimit',
    // CR 702.142a, 602.5b (Birgi, God of Storytelling): "Creatures you control can boast twice during each of your turns rather than once."
    'boastActivationLimit',
    // D-179: "Your opponents can't cast spells during your turn."
    'opponentsCantCastOnYourTurn',
    // "Each opponent can cast spells only any time they could cast a sorcery." (CR 307.1, 101.2)
    'opponentsCastAtSorcerySpeed',
    // D-282: "Your opponents can't cast spells with mana value 3 or less."
    'opponentsCantAttack',
    'opponentsCantCastSpells',
    // CR 101.2, 607.2d (Archon of Valor's Reach): "Players can't cast spells of the chosen type."
    'playersCantCastSpells',
    // CR 101.2: "Each player can't cast more than one noncreature spell each turn."
    'castLimitPerTurn',
    // D-185: "Creature spells you control can't be countered."
    'spellsCantBeCountered',
    // D-192: "Damage isn't removed from this creature during cleanup steps."
    'keepsDamage',
    // Skullbriar, the Walking Grave (CR 122.1): "Counters remain on ~ as it moves to any zone other than a player's hand or library."
    'keepsCounters',
    // Dennick, Pious Apprentice (CR 115.1): "Cards in graveyards can't be the targets of spells or abilities."
    'graveyardCardsCantBeTargeted',
    'opposingCreaturesLoseHexproofAndWard',
    // Shielding Plax (CR 115.1, 303.4b): "Enchanted creature can't be the target of spells or abilities your opponents control."
    'attachedCantBeTargetedByOpponents',
    // CR 115.1, 105.2 (Gaea's Revenge): "~ can't be the target of nongreen spells or abilities from nongreen sources."
    'cantBeTargetedBySources',
    // "The \"legend rule\" doesn't apply to Slivers you control." (CR 704.5j).
    'legendRuleDoesntApply',
    // The Master, Multiplied.
    'creatureTokensSafeFromOwnTriggers',
    // Space Beleren (Unfinity): "Space sculptor", the sectors alpha, beta and gamma.
    'spaceSculptor',
    // "Slivers you control and nontoken creatures you control are the chosen type in addition to their other creature types." (CR 613.1d), "Each Sliver creature card in your graveyard has encore {X}" (CR 702.141a).
    'giveChosenCreatureType',
    // "Land cards you own that aren't on the battlefield are Deserts in addition to their other types." (CR 613.1d, 205.1b).
    'giveTypesToCardsOffBattlefield',
    // Mycosynth Lattice (CR 105.2, 613.1e): everything, in every zone, is colorless.
    'everythingIsColorless',
    // "Permanent spells you control are enchantments in addition to their other types." (CR 613.1d, 205.1b).
    'giveTypesToPermanentSpells',
    // "... its name and creature type are the last chosen name and creature type." (Psychic Paper, CR 612.8, 613.1d).
    'nameAndTypeAsChosen',
    'grantEncoreToGraveyardCards',
    // "Each creature card in your graveyard that's a Cleric ... has unearth {1}{B}" (CR 702.84a).
    'grantUnearthToGraveyardCards',
    // "Each creature card in your graveyard has scavenge. The scavenge cost is equal to its mana cost." (CR 702.97a).
    'grantScavengeToGraveyardCards',
    // Witness Protection: "Enchanted creature ... is a ... creature ... named Legitimate Businessperson." (CR 612.8).
    'setTypesName',
  ],
  // D-286: `pair`, "each of those creatures" of a soulbond card, for a modification of power and toughness, a granted keyword or a granted ability only.
  staticSubjectKinds: ['this', 'attached', 'filter', 'pair'],
  // D-648: `attacking`, "that's attacking that opponent" (`createToken.attacking`).
  tokenKinds: [
    'Treasure',
    'Food',
    'Clue',
    'Gold',
    'Map',
    'Gingerbrute',
    'Tarmogoyf',
    'Incubator',
    'Lander',
    'Wicked Role',
    'Virtuous Role',
    'Monster Role',
    'Royal Role',
    'Sorcerer Role',
    'Junk',
    'Mutagen',
    'Blood',
    'Powerstone',
    'Vibranium',
    'custom',
    'copyOf',
    'tapped',
    'copyExceptions',
    'attacking',
    // Issue 89: an Aura token that enters attached to a target (`createToken.attachTo`).
    'attached',
    // Smoke Spirits' Aid: "For each of up to X target creatures, create an Aura token attached to that creature" (CR 608.2c): `createToken.attachToEachTarget`.
    'attachedEach',
    // Ugin, the Ineffable: "When that token leaves the battlefield, put the exiled card into your hand" (`createToken.exiledToHandWhenLeaves`).
    'leavesReturnsExiled',
    // Arcane Artisan: "tokens created with it" (`createToken.linked`, `GameObject.createdWith`).
    'linkedTokens',
  ],
  amountKinds: [
    'number',
    'x',
    'powerOf',
    // CR 208.4b (Curie, Emergent Intelligence): "equal to its base power".
    'basePowerOf',
    'manaValueOf',
    // Issue 145 (Ancient Cornucopia): "for each of that spell's colors".
    'colorsOf',
    // D-151: "create a number of tapped Treasure tokens equal to the difference" (Discover).
    'shortfall',
    // CR 122.1, 107.1b: "equal to the difference" between nine and a player's poison counters.
    'poisonShortfall',
    'countOf',
    'timesKicked',
    // CR 702.157a: "for each time its squad cost was paid".
    'timesSquadPaid',
    // CR 702.140c, 730.2: "the number of times this creature has mutated".
    'timesMutated',
    // D-183: "the amount of mana spent to cast it".
    'manaSpent',
    'times',
    // D-120: "the total life lost this way" (Extort).
    'lifeLostThisWay',
    // D-365: "the life that player lost this turn" (CR 119.3), read for each player a `loseLife` affects.
    'lifeLostThisTurn',
    // Issue 101 (CR 508.1b): "the number of creatures attacking them", read for each player a `loseLife` affects.
    'attackersOfAffected',
    // CR 402.1: "the number of cards in that player's hand", read for each player a `dealDamage` hurts.
    'cardsInHandOfAffected',
    // "The number of nonbasic lands that player controls" (CR 109.4), read for each player a `dealDamage` hurts.
    'permanentsOfAffected',
    'lifeGainedThisTurn',
    'controllerLifeLostThisTurn',
    'opponentsLifeLostThisTurn',
    'lifeBelowStarting',
    'lifeGainedOrLostThisTurn',
    // CR 601.2i (Lifestream's Blessing): "... as you cast this spell", worked out when the spell is cast.
    'asCast',
    'enteredThisTurn',
    'diedThisTurn',
    // D-131: counts, aggregates and arithmetic.
    'toughnessOf',
    'countersOn',
    'aggregate',
    // "The greatest power among those creatures" of an attack batch trigger (CR 508.1).
    'attackersGreatestPower',
    'attackersTotalPower',
    // Shadowgrange Archfiend: "the greatest power among creatures sacrificed this way" (CR 701.21a).
    'greatestAmongSacrificed',
    'devotion',
    'commanderColors',
    // D-145: "the greatest mana value among your commanders", "double its power" (`affected`, a power or toughness of the creature affected).
    'commanderManaValue',
    // D-229: "for each time you've cast your commander from the command zone this game".
    'commanderCasts',
    'lifeTotalOf',
    'lifeTotalDifference',
    'greatestLifeTotal',
    'cardsInLibraryOf',
    // "the damage dealt to target opponent this turn" (CR 120.3): the engine's `damageDealtToThisTurn`.
    'damageDealtToThisTurn',
    // "the greatest number of artifacts an opponent controls" (CR 109.4): the engine's `greatestCountOfAnOpponent`.
    'greatestCountOfAnOpponent',
    // CR 102.1: "for each player who lost life this turn", "the number of your opponents who were dealt combat damage by ~ this turn".
    'playerCount',
    // D-179: "for each color among permanents you control" (a static ability's +N/+N, and the amount of an effect: "the number of colors among permanents you control").
    'colorsAmong',
    // CR 613.4c: "the greatest power among creature cards in your graveyard" (a static ability's +X/+0).
    'greatestPowerAmong',
    // CR 607.2a (Drach'Nyen): "the exiled card's power" (a static ability's +X/+0).
    'linkedExilePower',
    // Phyrexian Ingester (CR 208.1): the toughness, and only of creature cards.
    'linkedExileCreaturePt',
    // CR 607.2a, 202.3, 604.3 (Living Lore): "the exiled card's mana value" (a characteristic-defining ability's amount).
    'linkedExileManaValue',
    // Strata Scythe (CR 201.2, 607.2a): "for each land on the battlefield with the same name as the exiled card".
    'linkedExileNameCount',
    // CR 202.3, 613.4c: "the greatest mana value among artifacts you control" (a static ability's +X/+0).
    'greatestManaValueAmong',
    // CR 122.1, 604.3 (Toph, the Blind Bandit): "the number of +1/+1 counters on lands you control" (a characteristic-defining ability's amount).
    'countersAmong',
    // D-518: "the number of card types among cards in your graveyard" (Delirium).
    'cardTypesAmong',
    // Issue 121: "the number of different mana values among instant and sorcery cards in your graveyard" (Eris).
    'differentManaValuesAmong',
    // Issue 101: "the number of differently named tokens you control" (CR 201.2).
    'differentNamesAmong',
    // CR 208.1 (Augur of Autumn): "creatures with different powers".
    'differentPowersAmong',
    // CR 205.3m: "for each creature type among creatures you control" (Valiant Changeling).
    'creatureTypesAmong',
    // CR 205.3j: "the number of planeswalker types among planeswalkers you control" (Tam, the Possibility).
    'planeswalkerTypesAmong',
    // CR 205.3i: "for each basic land type among lands you control" (Domain; `basicLandTypesAmong`).
    'basicLandTypesAmong',
    // CR 122.1: "the number of different kinds of counters among permanents you control" (Perrie, the Pulverizer; `counterKindsAmong`).
    'counterKindsAmong',
    // CR 122.1: "the same number of each kind of counter" in the body of a `forEachCounterKind` (Denry Klin).
    'eachKindCount',
    // CR 205.3m (Skemfar Shadowsage): "the greatest number of creatures you control that have a creature type in common".
    'greatestSharedCreatureType',
    // D-187: "for each time it has attacked this turn" (a static ability's +N/+N).
    'timesAttacked',
    // CR 205.3m (Coat of Arms): "for each other creature that shares a creature type with it".
    'sharedCreatureTypes',
    // CR 105.2 (Knight of New Alara): "for each of its colors" (a static ability's +N/+N).
    'colorsOfAffected',
    // CR 201.2 (Mirror Box): "for each other creature you control with the same name as that creature" (a static ability's +N/+N).
    'sameNameAsAffected',
    // CR 402.1 (Righteous Authority): "for each card in its controller's hand" (a static ability's +N/+N).
    'affectedControllerHandSize',
    // Issue 81 (Omnath): "for each unspent mana you have" (a static ability's +N/+N).
    'unspentMana',
    // CR 122.1: "for each unity counter on this enchantment" (a static ability's +N/+N).
    'countersOnSource',
    // CR 122.1 (Clamavus): "for each +1/+1 counter on it" of each creature a group static ability affects (a static ability's +N/+N).
    'countersOnAffected',
    'attachedToAffected',
    // CR 119.1, 903.7 (Anya, Merciless Angel): "for each opponent whose life total is less than half their starting life total" (a static ability's +N/+N).
    'opponentsBelowHalfStartingLife',
    // CR 104.3, 800.4a (Rampant Frogantua): "for each player who has lost the game" (a static ability's +N/+N).
    'playersLost',
    // CR 404.1 (Master's Councillors): "for each graveyard with seven or more cards in it" (a static ability's +N/+N).
    'graveyardsWithAtLeast',
    // CR 122.1 (Mycosynth Fiend): "for each poison counter your opponents have" (a static ability's +N/+N, an effect's amount).
    'opponentsPoisonCounters',
    // CR 121.1, 614.12 (Thought Sponge): "the greatest number of cards an opponent has drawn this turn", an `entersWithCounters` count.
    'greatestCardsDrawnByAnOpponent',
    'affected',
    // CR 122.1 (Phyresis Outbreak): "for each poison counter its controller has" (a `modifyPt` effect's amount).
    'affectedControllerPoison',
    'half',
    'multiple',
    // D-321: "the number of cards in your hand minus 4".
    'minus',
    'sum',
    'extreme',
    'difference',
    // CR 107.1b (Mr. Foxglove): "... minus the number of cards in your hand".
    'subtract',
    'opponentCount',
    // CR 120.3 (Grothama, All-Devouring): "the amount of damage dealt to this creature this turn by sources they controlled".
    'damageToThisThisTurn',
    'opponentsAttackedThisCombat',
    // CR 702.154a: "where X is the tapped creature's power" (Enlist).
    'enlistedPower',
    // CR 608.2c (Valakut Exploration): "that much" after cards were put somewhere.
    'movedCount',
    // CR 208.1, 608.2c (Stitcher Geralf): "the total power of the cards exiled this way".
    'movedTotal',
    'opponentsWithMore',
    // Slithermuse: "draw cards equal to the difference" with the player chosen before it (`chosenPlayerLead`).
    'chosenPlayerLead',
    // Scholarship Sponsor: "the difference" between the player with the most of a stat and the searching player (`statGapToMost`).
    'statGapToMost',
    // Stinging Study: the value `chooseCommanderValue` chose (`chosenValue`).
    'chosenValue',
    'thisWay',
    // D-133: "that much" for the damage that caused a trigger.
    'triggerDamage',
    'triggerTargetCount',
    // Quandrix Unlimited group E: "put X counters" in a cast trigger: the X of the spell that was cast.
    'triggerSpellX',
    // Issue 81 (Shark Typhoon): the X of the cycling cost, in a "when you cycle this card" trigger.
    'triggerCycleX',
    'triggerAttackerCount',
    // CR 509.1h (She-Hulk, Wallbreaker): "for each creature blocking it" of a `becomesBlocked` trigger.
    'blockersOfTriggerSubject',
    // CR 603.2c: "for each opponent dealt damage" of a `damageBatch` trigger.
    'triggerDamagedPlayerCount',
    // CR 205.2a, 603.2c: "for each card type among those cards" of a batch trigger.
    'cardTypesAmongTriggerCards',
    // D-194: "the number of profit votes" (CR 701.38a).
    'votesFor',
    'highestSecretNumber',
    // CR 701.38a, 701.38b: "for each vote they received" (Círdan the Shipwright), "put that many stun counters on it" (Trap the Trespassers).
    'votesReceived',
    'votesForObject',
    // D-450: "for each card you've drawn this turn" (CR 121.1).
    'cardsDrawnThisTurn',
    // The Skullspore Nexus: "the total power of those creatures" of a batch of creatures that died.
    'diedBatchTotalPower',
    // CR 701.9a (Living Laser): "for each card you've discarded this turn".
    'cardsDiscardedThisTurn',
    // CR 120.3 (Impact Resonance): "the greatest amount of damage dealt by a source to a permanent or player this turn".
    'greatestDamageThisTurn',
    'creaturesAttackedThisTurn',
    'creaturesDealtCombatDamageThisTurn',
    'opponentsCombatDamagedThisTurn',
    'opponentsAttackedThisTurn',
    // CR 107.14: "for each {E} you've paid or lost this turn" (Blaster Hulk).
    'energyPaidOrLostThisTurn',
    // CR 122.1: "the number of experience counters you have".
    'experienceCounters',
    // CR 122.1i, 728.1: "for each rad counter you have", "the total number of rad counters among players".
    'radCounters',
    // CR 122.1: "each counter among players" (Lumbering Megasloth).
    'countersOnPlayers',
    // CR 107.14: "the amount of {E} you have" (Razorfield Ripper).
    'energyCounters',
    // CR 120.10: "that excess damage" of the creature a combat damage trigger is about (Overclocked Electromancer).
    'damagedExcessThisTurn',
    // CR 700.8: "the number of creatures in your party".
    'partySize',
    // CR 702.62b: the suspended cards of the controller.
    'suspendedCards',
    // Bell Borca, Spectral Sergeant: "~'s power is equal to the greatest number noted for it this turn" (CR 604.3).
    'greatestNoted',
    // D-638: "the number of instant and sorcery spells you've cast this turn" (CR 601.2i).
    'spellsCastThisTurn',
    // D-646: "the greatest mana value among instant and sorcery spells you've cast this turn" (CR 202.3, 601.2i).
    'greatestManaValueCast',
    // Call Forth the Tempest: "the total mana value of other spells you've cast this turn" (CR 202.3, 601.2i).
    'totalManaValueCast',
    // Issue 102 (Welcome the Dead): "the number of cards that were put into your graveyard from your hand or library this turn" (CR 404.1).
    'cardsToGraveyardThisTurn',
    // D-491: "for each creature sacrificed this way" for the additional cost of a spell (CR 118.8).
    'sacrificedAsCost',
    // Adipose Offspring: the toughness of the creature sacrificed for the emerge cost (CR 702.119a).
    'emergeSacrificedToughness',
    // CR 702.153a: the creatures sacrificed for the casualty of a spell.
    'casualtyPaid',
    // CR 702.78a, 702.78b: the conspire costs paid for a spell, one for each instance.
    'conspirePaid',
    // D-575: "for each card exiled this way" for a spell's additional cost.
    'exiledAsCost',
    // CR 608.2h: "the revealed card's mana value" for a spell's additional cost that reveals a card of the hand (`revealedCard`).
    'revealedCard',
    // CR 702.184a (Station): "counters equal to the tapped creature's power".
    'tappedAsCostPower',
    // CR 602.2b, 122.1 (Geometric Nexus): "the number of charge counters removed this way".
    'countersRemovedAsCost',
    // Hylda group 3 (CR 107.3m): "When this creature enters, draw X cards": the X of the spell the permanent came from.
    'enteredX',
    // CR 701.37c (Death Kiss): "goad up to X target creatures" when the permanent becomes monstrous: the X of its monstrosity.
    'monstrousX',
    // CR 702.37e, 107.3 (Bane of the Living): "When this creature is turned face up, all creatures get -X/-X": the X paid for the morph cost that turned it up.
    'turnedUpX',
    // CR 119.4, 614.12: "where X is the life paid as this artifact entered".
    'lifePaidAsEntered',
    // D-654: "for each Aura you controlled that was attached to it" (CR 603.10a, 113.7a).
    'aurasAttachedToTriggerSubject',
    // Galadriel group 3: "Scry X, where X is the result" (CR 706.2): the natural result of the die rolled earlier in the same resolution.
    'dieResult',
    // Reckless Endeavor (CR 706.3): "the other result" of two dice rolled, one result chosen.
    'otherDieResult',
    // Luck Bobblehead (CR 706.2): "for each even result" of the dice rolled together.
    'diceResultCount',
    // Mr. House (CR 602.2b): "for each mana from Treasures spent to activate this ability".
    'manaSpentOnAbility',
    // "Flip that many coins. For each flip you win, draw a card" (Yusri, CR 705.2, 608.2d): the coins flipped and won, the heads, the number chosen.
    'coinFlipsMade',
    'coinFlipsWon',
    'coinFlipsHeads',
    'coinFlipsLost',
    'chosenNumber',
  ],
  // D-405: 'library' is "then shuffle and put that card on top".
  searchDestinationKinds: [
    'battlefield',
    'hand',
    'graveyard',
    'library',
    'libraryNth',
    'withCounters',
    'exile',
    'cast',
  ],
  // D-121, D-124: the named alternative costs (Overload, Evoke, Dash, Spectacle, Escape).
  castAlternatives: [
    // Issue 105: energy rather than the mana cost, granted by a static ability of a permanent (`grantEnergyAlternative`).
    'energyGrant',
    // `grantManaAlternative`: a mana cost a permanent gives, rather than the mana cost.
    'manaGrant',
    'flashback',
    'free',
    'overload',
    'evoke',
    'dash',
    'warp',
    'bestow',
    // CR 702.140: Mutate.
    'mutate',
    'spectacle',
    'freerunning',
    'prowl',
    'escape',
    // CR 702.180: Harmonize.
    'harmonize',
    // CR 702.146: Disturb.
    'disturb',
    // Issue 81 (CR 702.176): Impending.
    'impending',
    // CR 702.152: Blitz.
    'blitz',
    // CR 702.113: Awaken.
    'awaken',
    'cleave',
    // Sneak (rule number UNVERIFIED: the CR text is not in the repository).
    'sneak',
    // CR 118.9 (Daze) and CR 702.188a (Web-slinging): a permanent the caster controls is returned to its owner's hand as part of the cost.
    'returnPermanents',
    'webSlinging',
    // D-128: Madness (CR 702.35) and Foretell (CR 702.143).
    'madness',
    // D-274: Miracle (CR 702.94).
    'miracle',
    'foretell',
    // CR 702.37 (Morph): cast face down for {3}; turned face up for the morph cost.
    'morph',
    // CR 702.168 (Disguise): cast face down for {3} as a 2/2 with ward {2}; turned face up for the disguise cost.
    'disguise',
    // D-149: "pay {W} and tap four untapped creatures you control with flying rather than pay this spell's mana cost".
    'tapPermanents',
    // D-667: Retrace (CR 702.81a), cast from the graveyard by discarding a land card as an additional cost.
    'retrace',
    // CR 702.133a: Jump-start (cast from the graveyard by discarding a card as an additional cost).
    'jumpStart',
    // Issue 159: "cast this creature from your graveyard by paying {B}{B} and sacrificing two creatures rather than paying its mana cost".
    'sacrificeFromGraveyard',
    // CR 118.9, 701.21a (Flare of Malice): "You may sacrifice a nontoken black creature rather than pay this spell's mana cost".
    'sacrificePermanents',
    // CR 118.9, 118.4 (Snuff Out): "If you control a Swamp, you may pay 4 life rather than pay this spell's mana cost".
    'payLife',
    // CR 118.9 (Baleful Mastery): "You may pay {1}{B} rather than pay this spell's mana cost".
    'payMana',
    // CR 118.9 (Demon of Fate's Design): life equal to the spell's mana value rather than its mana cost, by an effect (`nextSpellPayLife`) or a permanent's permission (`castOnceEachTurn`).
    'lifeForMana',
  ],
};

/**
 * Keywords a static ability or an effect may grant (CR 613.1f): the ones with no parameter that the engine
 * reads from a permanent's abilities. Flash, ward, protection, cycling, enchant, equip and crew are
 * excluded: they take a cost or a quality, or do nothing on the battlefield.
 */
export const GRANTABLE_KEYWORDS: readonly Keyword['kind'][] = [
  'flying',
  'trample',
  'haste',
  'vigilance',
  'lifelink',
  'deathtouch',
  'firstStrike',
  'doubleStrike',
  'menace',
  'reach',
  'hexproof',
  'shroud',
  'indestructible',
  'defender',
  'fear',
  'intimidate',
  'shadow',
  // CR 702.31: "gains horsemanship".
  'horsemanship',
  // D-149: "Clues you control have exalted": each instance granted is a triggered ability of its own (CR 702.83b), and so is prowess's.
  'exalted',
  'prowess',
  // D-110: read straight from the abilities `derive` leaves (not an expansion), so a grant works.
  'infect',
  // Skrelv: "gains toxic 1"; read straight from the derived abilities by the damage (CR 702.164c).
  'toxic',
  'wither',
  // D-120: read straight from the derived abilities by the blocker check.
  'skulk',
  // D-478: Decayed is the keyword of a token ("a 2/2 black Zombie creature token with decayed") and a keyword counter; `derive` expands a granted one (CR 702.147a).
  'decayed',
  // CR 702.155a: "Sagas you control have read ahead", read as a permanent enters, like riot.
  'readAhead',
  // D-185: Riot is read from the permanents on the battlefield as a permanent enters (`rules/enters-keywords.ts`), so only a static ability that
  // names a group can give it ("Nontoken creatures you control have riot"): an effect, an attached subject and an "enters as a copy" are refused.
  'riot',
  // CR 702.98a: Unleash is read the same way as riot, from the permanents on the battlefield as a permanent enters (`rules/enters-keywords.ts`).
  'unleash',
  // D-472: Afflict N (CR 702.130): each instance granted is a triggered ability of its own (CR 702.130b), like exalted's.
  'afflict',
  // Issue 101: Mobilize N (CR 702.181a): each instance granted is a triggered ability of its own, like afflict's.
  'mobilize',
  // D-638: ward (CR 702.21): "Enchanted creature has ward {2}"; each instance granted is a triggered ability of its own, like afflict's.
  'ward',
  // CR 702.189: firebending: "Target creature you control gains firebending 4 until end of turn"; each instance granted triggers separately.
  'firebending',
  // D-640: annihilator (CR 702.86): "Enchanted creature has annihilator 2"; each instance granted triggers separately (CR 702.86b), like afflict's.
  'annihilator',
  // Issue 115 (Twins of Discord, CR 702.54c, 614.12): "Each other colorless creature you control has bloodthirst 2"; read as the permanent enters.
  'bloodthirst',
  // Issue 114 (CR 702.123a, 702.123b, 603.6a): "Other nontoken creatures you control have fabricate 1"; a creature that enters while the grant applies has it as it enters, and each instance triggers separately.
  'fabricate',
  // CR 702.116a, 702.116b (Myriad): given to a creature by a static ability or an effect ("Creatures you control have myriad"); each instance is its own triggered ability.
  'myriad',
  // CR 702.105a, 702.105b (Dethrone): "Other creatures you control have dethrone"; each instance granted is a triggered ability of its own.
  'dethrone',
  // CR 702.121a, 702.121b (Melee): given to a creature by a static ability ("Each artifact creature you control has melee"); each instance is its own triggered ability.
  'melee',
  // CR 702.149a, 702.149b (Training): given to a creature by a static ability ("Creature tokens you control have training"); each instance is its own triggered ability.
  'training',
  // CR 702.110a (Exploit): "Other legendary creatures you control have exploit"; `derive` gives the creature the enters trigger the keyword stands for, and each instance is its own triggered ability.
  'exploit',
  // D-473: landwalk (CR 702.14): the land type is part of the keyword, and one kind twice is redundant (CR 702.14e).
  'landwalk',
  // CR 702.93a (Undying): "it and other creatures you control ... gain undying until end of turn"; `derive` gives the creature the triggered ability the keyword stands for (once, like decayed's).
  'undying',
  // CR 702.79a (Persist): "Each nontoken Vampire creature you control gains persist until end of turn"; `derive` gives the creature the triggered ability the keyword stands for (once, like undying's).
  'persist',
  // CR 702.101a, 702.101b (Extort): "Other creatures you control have extort"; each instance granted is a triggered ability of its own, like afflict's.
  'extort',
  // CR 702.100a (Evolve): "Other creatures you control have evolve"; each instance granted is a triggered ability of its own (Scryfall ruling 2022-10-07: multiple instances trigger separately).
  'evolve',
  // CR 702.134a (Mentor): "Enchanted creature gets +2/+2 and has mentor" (Nyxborn Unicorn); each instance granted is a triggered ability of its own, like evolve's.
  'mentor',
];

/** Keyword kinds an object filter can test. Toxic is parameterized but filters only on its presence. */
// CR 702.25a: "a creature without flanking" (Flanking reads the blocker's keywords, but a flanking creature is only printed with it).
export const FILTERABLE_KEYWORDS: readonly Keyword['kind'][] = [
  ...GRANTABLE_KEYWORDS,
  'toxic',
  'flanking',
  // CR 702.8a (Flash): "a card with flash" in a library search (Mystical Teachings); flash is printed, never granted, so only a filter reads it.
  'flash',
  // CR 702.85a (Cascade): "you cast a spell with cascade" (Aurora Phoenix): cascade is printed or granted by an effect that applies as the spell is cast; a filter reads its presence.
  'cascade',
  // CR 702.51a: "you cast a spell that has convoke" (Kasla): printed or given to the spell as it is cast; a filter reads its presence.
  'convoke',
  // CR 702.34a (Runic Repetition): "target exiled card with flashback": flashback is a keyword ability of the card; a filter reads its presence.
  'flashback',
  // CR 702.124m (An Unearthly Child): "a card with doctor's companion" in a reveal or a search; the ability is printed, never granted.
  'doctorsCompanion',
];

/**
 * What a `restriction` static ability may name, by the subject kinds it accepts: every restriction
 * can belong to a permanent and reach it, an attached permanent or a filter; `cantBeCountered` is a
 * spell's own ability (CR 113.6g), so only `this`.
 */
export const RESTRICTIONS: readonly Restriction[] = [
  'cantBlock',
  'cantAttack',
  'cantBeBlocked',
  // CR 509.1b: "~ can't be blocked except by three or more creatures."
  'cantBeBlockedExceptByThreeOrMore',
  // CR 509.1b: "~ can't be blocked except by six or more creatures."
  'cantBeBlockedExceptBySixOrMore',
  // CR 509.1b: "~ can't be blocked unless all creatures defending player controls block it."
  'cantBeBlockedUnlessAllDefenderCreaturesBlock',
  'cantBeBlockedUnlessAttackingOwner',
  // CR 508.1a, 506.3 (Xantcha, Sleeper Agent): "~ can't attack its owner or planeswalkers its owner controls."
  'cantAttackOwner',
  // CR 508.1a, 508.6: "~ can't attack a player it has already attacked this turn."
  'cantAttackPlayersAlreadyAttacked',
  // CR 506.5, 508.1a, 509.1a: "~ can't attack alone" and "~ can't block alone".
  'cantAttackAlone',
  'cantBlockAlone',
  // D-648: "This creature can block only creatures with flying."
  'canBlockOnlyFlying',
  // CR 609.4, 702.3b: "Creatures you control can attack as though they didn't have defender."
  'canAttackAsThoughNoDefender',
  // CR 609.4, 702.3b: "~ can attack players who attacked you during their last turn as though it didn't have defender."
  'canAttackAsThoughNoDefenderVsLastTurnAttackers',
  // CR 510.1a, 609.4: "Each creature you control assigns combat damage equal to its toughness rather than its power."
  'assignsDamageByToughness',
  // CR 510.1a, 510.1b: "... If you do, this creature assigns no combat damage this turn."
  'assignsNoCombatDamage',
  // CR 510.1b, 510.1c: "For each creature you control with no abilities, you may have that creature assign its combat damage as though it weren't blocked."
  'mayAssignDamageAsUnblocked',
  'cantBeBlockedByMoreThanOne',
  'cantBeAttacked',
  // CR 509.1a (Brave the Sands): "Each creature you control can block an additional creature each combat."
  'canBlockAdditionalCreature',
  // CR 509.1a: "can block any number of creatures."
  'canBlockAnyNumberOfCreatures',
  'attacksEachCombat',
  // CR 508.1d, 119.1 (Galactus, Devourer of Worlds): "attacks an opponent with the most life among your opponents each combat if able".
  'attacksOpponentWithMostLife',
  'mustBeBlocked',
  // CR 509.1c (Nacatl War-Pride): "This creature must be blocked by exactly one creature if able."
  'mustBeBlockedByExactlyOne',
  // CR 509.1c (Treeshaker Chimera): "All creatures able to block this creature do so."
  'mustBeBlockedByAll',
  'mustBlock',
  'doesntUntap',
  'cantBeCountered',
  // "This spell can't be copied." (Display of Power): a spell's own ability, like cantBeCountered.
  'cantBeCopied',
  // CR 602.5, 605.1a (Arrest): "Enchanted creature's activated abilities can't be activated", an Aura's static ability.
  'cantActivateAbilities',
  // CR 605.1a: "can't be activated unless they're mana abilities".
  'cantActivateNonManaAbilities',
];

/**
 * What a `restrict` effect may give (D-094): the ones that can last until end of turn. "Doesn't
 * untap" needs a duration that reaches the next untap step, and "can't be countered" belongs to a
 * spell's own text.
 */
export const RESTRICTABLE_BY_EFFECT: readonly Restriction[] = [
  'cantBlock',
  'cantAttack',
  'cantBeBlocked',
  // Issue 81 (Gingerbrute): "can't be blocked this turn except by creatures with haste".
  'cantBeBlockedExceptByHaste',
  // CR 609.4, 702.3b: "Target creature with defender can attack this turn as though it didn't have defender."
  'canAttackAsThoughNoDefender',
  // CR 510.1a, 609.4: "Until end of turn, target creature assigns combat damage equal to its toughness rather than its power."
  'assignsDamageByToughness',
  // CR 510.1a, 510.1b: "... this creature assigns no combat damage this turn."
  'assignsNoCombatDamage',
  'attacksEachCombat',
  'mustBeBlocked',
  // CR 509.1c (Taunting Challenge): "All creatures able to block target creature this turn do so."
  'mustBeBlockedByAll',
  // Galadriel group 3: "Its activated abilities can't be activated this turn."
  'cantActivateAbilities',
  'mustBlock',
];

/**
 * Trigger kinds that look back in time (CR 603.10a): they are checked against the battlefield as it
 * was before the event, not as it is after it. An intervening "if" on one of these cannot count
 * permanents yet (see `ast/supported.ts`).
 */
export const LOOK_BACK_TRIGGER_KINDS: readonly Trigger['kind'][] = [
  'dies',
  'destroyedByEffect',
  'diesBatch',
  'leavesBatch',
  'permanentSacrificed',
  'leavesBattlefield',
];

/**
 * What an activated or mana ability, or a spell, can have besides its cost and effect, as an `ability:`
 * feature value: `activateOnlyIf` (D-099) and `xCost` (D-103): an {X} in a mana cost, an activation cost
 * or "pay X life", whose value the player announces as the spell is cast or the ability activated; and
 * `modal` (D-114): "Choose one —" and the like, on a spell (`SpellText.modes`), an activated ability or a
 * triggered ability (`modes`, `chooseModes`).
 */
export const ABILITY_FEATURES = [
  'activateOnlyIf',
  'xCost',
  'modal',
  'staticCondition',
  'costReducedIf',
  'ifGiftPromised',
  /** Issue 244: `TargetSpec.ifCastInOwnMain`: a target chosen only if the spell was cast during its controller's main phase. */
  'ifCastInOwnMain',
  /** D-181: `TargetSpec.ifKicked` and `unlessKicked`: a target chosen only if the spell was kicked, or only if it was not (CR 702.33g, 601.2c). */
  'ifKicked',
  /** Final Fortune: `extraTurn.atEndStep` (CR 603.7). */
  'extraTurnAtEndStep',
  /** Emrakul, the Promised End: `controlNextTurn.thenExtraTurn` (CR 500.7). */
  'extraTurnAfterControlledTurn',
  /** D-181: `CardFace.additionalCostChoice`: "As an additional cost to cast this spell, sacrifice an artifact or creature or pay {4}" (CR 118.8, 601.2b). */
  'additionalCostChoice',
  /** D-181: "This spell costs {3} less to cast if you control a creature with power 4 or greater": a `costReduction` of `this` with a condition (CR 601.2f). */
  'selfCostReducedIf',
  'costReducedBy',
  /** Loreseeker's Stone (CR 601.2f, 602.2b): `ActivatedAbility.costIncreasedBy`, generic mana added for each of something as the ability is activated. */
  'costIncreasedBy',
  /** Wayta (CR 601.2c, 602.2b): `ActivatedAbility.costReducedIfTargets`, a reduction read once the targets are chosen. */
  'costReducedIfTargets',
  /** Belt of Giant Strength (CR 601.2c, 602.2b): `ActivatedAbility.costReducedByTargetPower`, a reduction by the power of the target. */
  'costReducedByTargetPower',
  /** Dragonfire Blade: `ActivatedAbility.costReducedByTargetColors`, a reduction by the colors of the target. */
  'costReducedByTargetColors',
  'oncePerTurn',
  /** CR 605.3a: `ManaAbility.asInstant`, a mana ability activated only with priority. */
  'manaAsInstant',
  /** CR 701.9, 118.3: a mana ability whose cost discards the whole hand (`discard` with `hand`). */
  'manaDiscardHand',
  /** CR 702.57: a forecast ability: during the owner's upkeep, once each turn, the card revealed in hand until the upkeep ends. */
  'forecast',
  /** "Activate no more than twice each turn." (CR 602.5b): `ActivatedAbility.timesPerTurn`. */
  'timesPerTurn',
  /** "{X}{G}: ... X can't be 0." (CR 107.3a, 602.2b): `ActivatedAbility.xNotZero`. */
  'activatedXNotZero',
  /** "{X}, {T}: ... X is the mana value of that card" (Prototype Portal, CR 107.3a, 202.3, 607.2a): `ActivatedAbility.xFromLinkedExile`, X the mana value of the card exiled with the permanent. */
  'activatedXFromLinkedExile',
  /** "Exhaust — {cost}: ..." (CR 702.177a, issue 345): `ActivatedAbility.exhaust`, activated only once. */
  'exhaust',
  /** "Only your opponents may activate this ability" (CR 602.2): `ActivatedAbility.activator`. */
  'activatorOpponents',
  /** "Only the player this creature is attacking may activate this ability" (CR 602.2, 506.3, Capricopian): `ActivatedAbility.activator` 'attackedPlayer'. */
  'activatorAttackedPlayer',
  /** "Any player may activate this ability" (CR 602.2, Xantcha, Sleeper Agent): `ActivatedAbility.activator` 'anyPlayer'. */
  'activatorAnyPlayer',
  /** "Activate only if this Aura is on the battlefield or in your graveyard" (CR 113.6b, Skyblade's Boon): `ActivatedAbility.alsoFunctionsInGraveyard`. */
  'activatedAlsoInGraveyard',
  'manaInstead',
  'manaSpendOnly',
  /** "Spend this mana only to cast a creature spell of the chosen type" (issue 199): `ManaAbility.spendOnly.chosenType`. */
  'manaSpendOnlyChosenType',
  /** "... or a legendary creature spell" (CR 106.6, 205.4): `ManaAbility.spendOnly.orLegendary`. */
  'manaSpendOnlyOrLegendary',
  /** "Spend this mana only on costs that contain {X}" (CR 106.6, 107.3): `ManaAbility.spendOnly.xCost`. */
  'manaSpendOnlyXCost',
  /** "Spend this mana only to activate abilities" (CR 106.6, issue 345): `ManaAbility.spendOnly.abilitiesOnly`. */
  'manaSpendOnlyAbilities',
  /** "Spend this mana only to cast monocolored spells of that color" (issue 144, CR 106.6, 105.2a): `ManaAbility.spendOnly.monocoloredChosen`. */
  'manaSpendOnlyMonocolored',
  /** "This mana can't be spent to pay generic mana costs" (CR 106.6): `ManaAbility.spendOnly.notGeneric`. */
  'manaSpendOnlyNotGeneric',
  /** "Spend this mana only to cast instant, sorcery, Demon, and Spirit spells" (CR 106.6): the engine's `spendOnly` with `typesOrSubtypes`, a spell of one of the card types or of one of the creature types. */
  'manaSpendOnlyTypesOrSubtypes',
  /** "Spend this mana only to cast a spell from your graveyard" (issue 102, CR 106.6, 601.2a): `ManaAbility.spendOnly.fromGraveyard`. */
  'manaSpendOnlyFromGraveyard',
  /** "Spend this mana only to cast spells you don't own" (CR 106.6, 108.3, Thieving Varmint): `ManaAbility.spendOnly.notOwned`. */
  'manaSpendOnlyNotOwned',
  /** "Spend this mana only to cast your commander" (CR 106.6, 903.3, Queen's Diamond): `ManaAbility.spendOnly.commander`. */
  'manaSpendOnlyCommander',
  /** "Spend this mana only to cast colorless spells" (CR 106.6, 105.2c): `ManaAbility.spendOnly.colorless`. */
  'manaSpendOnlyColorless',
  /** "Spend this mana only to cast colorless Eldrazi spells or activate abilities of colorless Eldrazi" (issue 115, CR 106.6, 105.2c, 109.2): `spendOnly.colorless` with `subtypes`, and the abilities of colorless permanents of them (`abilitiesOfPermanents`). */
  'manaSpendOnlyColorlessKind',
  /** "Spend this mana only to cast a multicolored spell" (Obsidian Obelisk, CR 106.6, 105.2b): `ManaAbility.spendOnly.multicolored`. */
  'manaSpendOnlyMulticolored',
  /** "Spend this mana only to cast a spell with devoid" (issue 115, CR 106.6, 702.114a): `ManaAbility.spendOnly.devoid`. */
  'manaSpendOnlyDevoid',
  /** "Spend this mana only to cast a legendary spell" (Plaza of Heroes, CR 106.6, 205.4a): `ManaAbility.spendOnly.legendary`. */
  'manaSpendOnlyLegendary',
  /** "Spend this mana only to turn permanents face up" (CR 106.6, 701.40b, Overgrown Zealot): `ManaAbility.spendOnly.turnFaceUp`. */
  'manaSpendOnlyTurnFaceUp',
  /** "Spend this mana only to foretell cards or cast spells that have foretell" (CR 106.6, 116.2h, 702.143a, Niko Defies Destiny): `spendOnly.foretell`. */
  'manaSpendOnlyForetell',
  /** "Spend only mana of the chosen color to activate this ability" (issue 144, CR 602.2b): the `onlyChosenColor` of the mana cost of an activated ability. */
  'spendOnlyChosenColor',
  /** "Add {C} for each charge counter on this artifact" (CR 605.1a): a fixed production of a mana ability with `times` the counters on the permanent itself. */
  'manaCountOwnCounters',
  /** "{T}: Put a charge counter on this artifact. Add X mana of any one color, where X is the number of charge counters on it" (CR 605.3b, 122.6): `ManaAbility.putCounter`, the counters put first, the amount counted after. */
  'manaPutCounter',
  /** "Remove X counters from an artifact or creature you control" (CR 107.3a, 602.2b): the `removeCounters` cost with `countX`, the X announced as the ability is activated. */
  'removeCountersX',
  /** An ability that works while its card is in the graveyard (CR 113.6b, D-151): `functionsIn: 'graveyard'` on a static or triggered ability. */
  'functionsInGraveyard',
  /** A triggered ability that works while its card is in exile (CR 113.6b, 702.62b, Nihilith): `functionsIn: 'exile'`. */
  'functionsInExile',
  /** An activated ability that works while its card is in the command zone (CR 113.6b, Derevi): `functionsIn: 'command'`. */
  'functionsInCommandZone',
  /** An Eminence triggered ability (CR 113.6b): `alsoFunctionsInCommandZone`. */
  'alsoFunctionsInCommandZone',
  /** "Do this only once each turn" (D-256): the engine's `doOnlyOnceEachTurn` of a triggered ability (CR 603.2h). */
  'doOnlyOnceEachTurn',
  /** "Whenever one or more lands enter under an opponent's control without being played" (Deep Gnome Terramancer, CR 305.1, 603.2c): the engine's `entersBatch` with `notPlayed`. */
  'entersNotPlayed',
  /** "If that mana is spent on a Dragon creature spell, it gains haste until end of turn" (D-151): the engine's `ManaAbility.spentRider`. */
  'manaSpentRider',
  /** "Add two mana of different colors" (CR 106.1b, D-319): `anyCombination` with `distinct`, the sets of different colors of the five. */
  'manaDistinctColors',
  /** "Add two mana in any combination of {U}, {B}, and/or {R}" (CR 106.1b): `anyCombination` with `colors`, a subset of the five. */
  'manaColorSubset',
  /** "When that mana is spent to cast a red instant or sorcery spell, copy that spell and you may choose new targets for the copy" (D-328): `spentRider` with `copySpell`. */
  'manaSpentRiderCopy',
  /** Issue 241: `spentRider.grants.countersCommanderCasts`: the commander cast with the mana enters with extra +1/+1 counters. */
  'manaSpentRiderCounters',
  /** Issue 121: `spentRider.grants.exileLinked`: a spell cast with the mana may be exiled as it resolves and is remembered by the permanent (Forger's Foundry). */
  'manaSpentRiderExile',
  /** CR 101.2, 106.6 (Delighted Halfling, Cavern of Souls): `spentRider.grants` of `'uncounterable'`: the spell the mana is spent on can't be countered. */
  'manaSpentRiderUncounterable',
  /** CR 101.2 (Mistrise Village): `nextSpellModifier.uncounterable`: the next spell the controller casts this turn can't be countered. */
  'nextSpellUncounterable',
  /** CR 702.41a (Saheeli, the Gifted): `nextSpellModifier.affinity`: the next spell the controller casts this turn costs {1} less for each permanent of the kind they control. */
  'nextSpellAffinity',
  /** CR 118.9 (World War Hulk): `nextSpellModifier.free`: the next spell of the kind the controller casts this turn may be cast without paying its mana cost. */
  'nextSpellFree',
  /** CR 702.85a (Yidris): `nextSpellModifier.every`: every matching spell this turn is given the keyword, not only the next. */
  'nextSpellEvery',
  /** "{T}: A player of your choice adds {C}." (Victory Chimes, CR 605.1a, 608.2d): `ManaAbility.toChosenPlayer`, the mana goes to a player the controller names as the ability is activated. */
  'manaToChosenPlayer',
  /** "Target permanent you control gains protection from each of your opponents until end of turn" (Cliffside Rescuer, CR 702.16k): the engine's `grantProtectionFromPlayer` with no `player`, the permanents of `objects` only. */
  /** Sunken Palace (CR 707.10): `spentRider.orAbility`: the rider also triggers when the mana pays for an activated ability, and copies that ability. */
  'manaSpentRiderCopyAbility',
  /** "Mill a card. You may play that card this turn" (D-327, CR 601.2, 305.1): the engine's `mayPlay` of a card a `mill` put into its owner's graveyard. */
  'mayPlayFromGraveyard',
  /** "Mill four cards. You may put a land card from among them into your hand" (D-411, CR 608.2c, 608.2d): the engine's `ChooseSelector.fromMoved` of a `moveToZone`. */
  'chooseAmongMoved',
  /** "Each player mills three cards. Exile up to two creature cards put into graveyards this way" (Undead Unleashed deck, CR 608.2c, 400.7j): the engine's `ChooseSelector.fromMoved` with `fromAnyGraveyard` of a `moveToZone` into exile. */
  'chooseAmongMovedExile',
  /** "For each player, choose a creature card in that player's graveyard. Put those cards onto the battlefield under your control" (Undead Unleashed deck, CR 608.2d, 400.7): the engine's `ChooseSelector.eachGraveyard` of a `moveToZone` onto the battlefield, the cards entering together. */
  'chooseEachGraveyardBattlefield',
  /** "Return a creature card put into a graveyard this way" after a sacrifice (Danse Macabre, CR 701.21a): the engine's `ChooseSelector.fromSacrificed` of a `moveToZone` onto the battlefield. */
  'chooseAmongSacrificed',
  /** "You may put a land card from your hand or graveyard onto the battlefield" (D-544, CR 608.2d, 110.2a): the engine's `ChooseSelector.alsoGraveyard` of a `moveToZone` onto the battlefield. */
  'chooseAlsoGraveyard',
  /** "You may put a creature card you own from your hand or from the command zone onto the battlefield" (Next of Kin, CR 903.8, 408.1, 608.2d): the engine's `ChooseSelector.alsoCommand` of a `moveToZone` onto the battlefield. */
  'chooseHandOrCommand',
  /** "You may exile any number of cards from your graveyard with four or more card types among them. If you do, put a permanent card from among them onto the battlefield" (Death Toll deck, CR 205.2a, 608.2d): the engine's `ChooseSelector.minCardTypes` of a `moveToZone` into exile, then `fromMoved` among the cards exiled. */
  'chooseMinCardTypes',
  /** "Return any number of permanent cards with different names from your graveyard to the battlefield" (Eerie Ultimatum, CR 201.2b, 608.2d): the engine's `ChooseSelector.differentNames` of a `moveToZone` of cards chosen from the graveyard. */
  'chooseDifferentNames',
  /** "Exile up to one card of each card type from defending player's graveyard" (Grime Gorger, CR 205.2a, 608.2d): the engine's `ChooseSelector.onePerCardType` of a `moveToZone` of cards chosen from a graveyard. */
  'chooseOnePerCardType',
  /** "Return any number of artifact creature cards with total mana value 6 or less from your graveyard to the battlefield" (Technomancer, CR 202.3, 608.2d): the engine's `ChooseSelector.totalManaValueAtMost` of a `moveToZone` of cards chosen from the graveyard. */
  'chooseTotalManaValueAtMost',
  /** "Return any number of other creature cards with total power X or less from your graveyard to the battlefield, where X is this creature's power" (Moorland Rescuer, CR 208.1, 608.2d, 608.2h): the engine's `ChooseSelector.totalPowerAtMost` of a `moveToZone` of cards chosen from the graveyard. */
  'chooseTotalPowerAtMost',
  /** "You may exile any number of non-Angel creatures you control until this creature leaves the battlefield" (Glorious Protector, CR 610.3, 608.2d) and "exile another creature you control until ~ leaves the battlefield" (Yannik, Scavenging Sentinel): the engine's `moveToZone` into exile with `untilSourceLeaves` of a choice among the controller's permanents. */
  'chooseExileUntilLeaves',
  /** "For each opponent, choose a creature that player controls. Create a token that's a copy of one of those creatures" (Benthic Anomaly, issue 115, CR 101.4, 608.2d): the engine's `chooseObjects` with `perOpponent`, then with `fromChosen`. */
  'choosePerOpponent',
  /** "..., except its power is equal to the total power of those creatures, its toughness is equal to the total toughness of those creatures" (Benthic Anomaly, issue 115, CR 707.9b): the engine's `copyOf.ptAmounts` of `aggregate` amounts with `chosen`. */
  'copyPtAmounts',
  /** "You may reveal a Cleric card, a Rogue card, a Warrior card, and/or a Wizard card from among them and put those cards into your hand" (Harper Recruiter, CR 608.2d): the engine's `lookAtTop` with `take.kinds`. */
  'lookTakeKinds',
  /** "Choose from among them a card with flying, a card with first strike, and so on ... Put one of the chosen cards onto the battlefield, the other chosen cards into your hand, and the rest into your graveyard" (Selective Adaptation, CR 608.2d, 701.20a): the engine's `lookAtTop` with `take.kinds` and `take.otherChosenToHand`. */
  'lookTakeChosenSplit',
  /** "Look at the top four cards of target opponent's library, exile one of them face down, then put the rest on the bottom of that library in a random order" (Gonti, CR 401.2, 406.3): the engine's `lookAtTop` with `from`. */
  'lookTakeFromPlayer',
  /** "Look at the top three cards of target player's library" (Orcish Spy, CR 401.2, 701.20e): the engine's `lookAtTop` with nothing taken (`take.max` 0, `rest` `top`). */
  'lookTakeNothing',
  /** "Look at the top three cards of target player's library. Put one back and the rest into that player's graveyard" (Dimir Charm, CR 401.2, 404.1): the engine's `lookAtTop` with `from`, one card taken to `top` and `rest` `graveyard`. */
  'lookTakePutBack',
  /** "Each creature with power 4 or greater you control deals damage equal to its power to that permanent" (The Bears of Littjara, CR 120.3, 608.2h): the engine's `dealDamageFromEach` with `amount: 'power'`. */
  'dealDamageFromEachPower',
  /** "Each of those creatures deals damage equal to its power to this creature" (Ravenous Gigantotherium, CR 120.3, 608.2b): the engine's `dealDamageFromEach` whose `sources` is a `target` slot, each target still legal dealing damage as much as its own power. */
  'dealDamageFromTargets',
  /** "~ deals X damage divided as you choose among up to X target creatures, where X is its power" (Ravenous Gigantotherium, CR 601.2d, 603.3d, 608.2h): a `divide.total` that is the `powerOf` `this`, read as the ability is put on the stack. */
  'divideOwnPower',
  /** "Put a land card from their graveyard onto the battlefield tapped under your control" (Realmbreaker, CR 608.2d, 404.1): the engine's `ChooseSelector.fromGraveyardOf` of a `moveToZone`. */
  'chooseFromGraveyardOf',
  /** "Look at the top card of your library. You may reveal it if it's a land card." (Fisher's Talent, CR 701.20a, 701.20b): the engine's `lookAtTop` with `take.to` `reveal`: the card is only shown and stays on top. */
  'lookTakeReveal',
  /** "If you would create a Fish token, create a 3/3 blue Shark creature token instead." (Fisher's Talent, CR 614.1a, 616.1f): the engine's `tokensInstead` in `swap` mode. */
  'tokensSwap',
  /** "Target opponent reveals their hand. You choose a nonland card from it. Exile that card." (Cruelclaw's Heist, CR 701.20a, 402.3): the engine's `ChooseSelector.revealHand` with `fromHandOf`. */
  'chooseRevealedHand',
  /** "Choose an opponent at random. Exile the top card of that player's library." (The Ruinous Powers, CR 701.13): the engine's `exileTop.randomOpponent`. */
  'exileTopRandomOpponent',
  /** "Exile the bottom card of each opponent's library face down" (Arvinox, the Mind Flail, CR 401.1, 406.3): the engine's `exileTop.bottom`. */
  'exileTopBottom',
  /** "Exile all but the bottom card of target player's library" (Nicol Bolas, the Arisen, CR 701.13, 401.1): the engine's `exileTop.exceptBottom`. */
  'exileTopExceptBottom',
  /** "Exile cards from the top of your library until you exile X permanent cards" (Auspicious Starrix, CR 701.13, 107.3c): the engine's `exileUntilFound.count`. */
  'exileUntilFoundCount',
  /** "Look at the top card of each player's library, then exile those cards face down" (Extract Power, CR 101.4, 406.3): the engine's `exileTop` of `eachPlayer` with `faceDown` and `lookAt`, remembered by nothing. */
  'exileTopEachPlayerLooked',
  /** "You may exile the top card of your library. If you do, ..." (Superior Foes of Spider-Man, CR 701.13, 608.2c): the engine's `may` of an `exileTop`. */
  'mayExileTop',
  /** "When you cast a spell this way, its owner loses life equal to its mana value" (The Ruinous Powers, CR 603.7): the engine's `mayPlay.whenCast`. */
  'mayPlayWhenCast',
  /** "Manifest dread" (CR 701.62a): the engine's `lookAtTop` with `take.to` `manifest`, one card of the top two put onto the battlefield face down and the rest into the graveyard. */
  'lookTakeManifest',
  /** "Look at the top three cards of target player's library, then put them back in any order" (CR 401.2, 115.1): the engine's `lookAndReorder` with `from`. */
  'lookReorderFromPlayer',
  /** "Put one of those cards into your hand, one on top of your library, and one on the bottom of your library" (CR 401.2, 608.2c): the engine's `lookAndSplit` with `top`. */
  'lookSplitTop',
  /** "Put all creatures on the bottom of their owners' libraries" (CR 401.4, 108.3): the engine's `moveToZone.ownersArrange`, each owner ordering their cards. */
  'moveOwnersArrange',
  /** "Put the exiled instant and sorcery cards that weren't cast this way into your hand and the rest on the bottom of your library in a random order" (Muse Vortex, CR 401.4): the engine's `moveToZone.restToBottomRandom`. */
  'moveRestToBottomRandom',
  /** "Put target creature into its owner's library just beneath the top X cards of that library" (CR 401.7): the engine's `moveToZone.beneathTop`, an amount of cards above it. */
  'moveBeneathTop',
  /** "Return a creature card from your graveyard to the battlefield with a number of +1/+1 counters on it equal to that result" (Grave Endeavor, CR 122.6, 614.1c): the engine's `moveToZone.withCountersAmount`. */
  'moveWithCountersAmount',
  /** "If its mana cost contains {X}, it enters with a number of +1/+1 counters on it" (The First Tyrannic War, CR 107.3, 614.1c): the engine's `CountersAmount.ifXInManaCost` of `moveToZone.withCountersAmount`. */
  'moveWithCountersIfX',
  /** "You may put a commander you own from the command zone onto the battlefield" (issue 103, CR 903.3, 608.2d): a `ChooseSelector` of the cards of the command zone of the controller. */
  'chooseFromCommandZone',
  /** "You may put a creature card from defending player's hand onto the battlefield" (Zara, CR 608.2d, 402.3): the engine's `ChooseSelector.fromHandOf` of a `moveToZone` onto the battlefield. */
  'chooseFromDefendersHand',
  /** "Choose a player or planeswalker that opponent is attacking. ~ is attacking that player or planeswalker" (Tahngarth, First Mate, CR 508.4): the engine's `enterAttacking` of the permanent with the ability, with `amongAttacked`. */
  'enterAttackingThis',
  /** "... and that opponent chooses target creature" (CR 601.2c, 602.2b, 109.4): the engine's `TargetSpec.chosenByControllerOf`. */
  'targetChosenByControllerOf',
  /** "Target nonbasic land of an opponent's choice you don't control" (Volcanic Offering, CR 601.2c, 115.1, 109.4): the engine's `TargetSpec.chosenByAnOpponent`. */
  'targetChosenByAnOpponent',
  /** "Put any number of land cards that player owns from exile onto the battlefield under your control" (Oblivion Sower, CR 608.2d, 108.3): the engine's `ChooseSelector.fromExileOf` of a `moveToZone` onto the battlefield. */
  'chooseFromExileOwnedBy',
  /** "Return it to the battlefield face down ... It's a Forest land" (Yedora, CR 708.2, 708.3, 613.2b): the engine's `moveToZone.faceDownAs`, a face-down land with the Forest subtype. */
  'moveFaceDownLand',
  /** "Manifest a card from your hand" (Scroll of Fate, CR 701.40a): the engine's `moveToZone.faceDownAs` `manifest` of a `choose` of a card of the hand. */
  'manifestFromHand',
  /** "Return this card from your graveyard to the battlefield face down" (Deathmist Raptor, CR 708.2a, 708.3, 702.37e): the engine's `moveToZone.faceDownAs` `morph`. */
  'moveFaceDownMorph',
  /** "Megamorph {4}{G}" (CR 702.37b): the engine's `megamorph` flag of the morph alternative cost, a +1/+1 counter as the permanent is turned face up for it. */
  'megamorph',
  /** "Morph—Sacrifice another creature." (Gift of Doom, CR 702.37e, 118.3): the engine's `turnUpSacrifice` of the morph alternative cost, a permanent sacrificed as the permanent is turned face up. */
  'morphSacrifice',
  /** "Morph—Return two Islands you control to their owner's hand." (CR 702.37e, 118.3): the engine's `turnUpReturn` of the morph alternative cost. */
  'morphReturn',
  /** "Reveal cards until you reveal a creature card for each wild vote. Put those creature cards onto the battlefield, then shuffle the rest into your library" (issue 103, CR 701.20, 701.24): the engine's `revealUntil` with `count` and `rest`. */
  'revealUntilCount',
  /** "Destroy one of them at random" (Capricious Efreet, CR 701.8): the engine's `destroy` with `oneAtRandomWith`. */
  'destroyOneAtRandom',
  /** "That player puts a card from their hand on top of their library" (Widespread Panic, CR 401.4): the engine's `putFromHandOnTop` with `player`. */
  'putOnTopByPlayer',
  /** "Reveal cards until you reveal X creature cards. Put all creature cards revealed this way into your graveyard, then put the rest on the bottom of your library in a random order" (Death Toll deck group B, CR 701.20, 401.4): the engine's `revealUntil` with `put: 'graveyard'`. */
  'revealUntilGraveyard',
  /** "Reveal cards from the top of your library until you reveal a nonland card, then put all cards revealed this way into your hand" (Treasure Hunt, CR 701.20a, 608.2c): the engine's `revealUntil` with `put: 'hand'` and `rest: 'hand'`. */
  'revealUntilRestHand',
  /** "Put that card into your hand and exile all other cards revealed this way" (CR 701.13, 701.20a): the engine's `revealUntil` with `put: 'hand'` and `rest: 'exile'`. */
  'revealUntilRestExile',
  /** "Each opponent reveals cards from the top of their library until they reveal a land card, then puts those cards into their graveyard" (issue 102, CR 701.20, 101.4): the engine's `revealUntil` with `perPlayer` and `rest: 'graveyard'`. */
  'revealUntilEachPlayer',
  /** "Put any number of cards from your hand on the bottom of your library, then draw that many cards plus one" (CR 401.4, 608.2d): the engine's `putFromHandOnBottom` with `anyNumber`, the cards put being `moved`. */
  'putFromHandOnBottomAny',
  /** "Put two cards from your hand ... on the bottom of your library" (Dream Cache, CR 401.4): the engine's `putFromHandOnBottom` with `count`, the controller arranging them. */
  'putFromHandOnBottomCount',
  /** "Put the cards in your hand on the bottom of your library in any order" (CR 401.4, Arjun): `putFromHandOnBottom.all`. */
  'putFromHandOnBottomAll',
  /** "You may reveal X black cards in your hand. If you do, target creature gets -X/-X until end of turn" (Nightshade Assassin, CR 701.20a, 608.2d): the engine's `handCards` with `anyNumber`, the cards named being `moved`. */
  'handCardsAnyNumber',
  /** "Cast an instant or sorcery spell from your graveyard without paying its mana cost, then exile it instead" (issue 102, CR 608.2g, 614.1a): the engine's `castFree` of a `choose` from the graveyard. */
  'castFreeFromGraveyard',
  /** "You may cast an instant or sorcery spell with mana value less than or equal to the number of Spirits you control from a graveyard without paying its mana cost" (Spectral Arcanist, issue 178, CR 608.2g, 404.1): the engine's `castFree.anyGraveyard`. */
  'castFreeAnyGraveyard',
  /** "If you cast a creature spell this way, it gains haste and \"At the beginning of the end step, sacrifice this creature.\"" (Strago and Relm, CR 608.2g, 613.1f): the engine's `castFree.creatureGains`. */
  'castFreeCreatureGains',
  /** "You may cast that card by discarding a card rather than paying its mana cost" (The Infamous Cruelclaw, CR 118.9): the engine's `castFree` with `payInstead` one discard. */
  'castFreeDiscardInstead',
  /** "You may cast a spell with suspend from your hand. If you do, pay its suspend cost rather than its mana cost." (CR 118.9, 702.62a): the engine's `castFree.suspendCost`. */
  'castSuspendCost',
  /** "You may cast that card by paying an amount of {E} equal to its mana value rather than paying its mana cost" (Amped Raptor, CR 118.9, 107.14): the engine's `castFree.energyForMana`. */
  'castFreeEnergyForMana',
  /** "You may cast that card by paying life equal to the spell's mana value rather than paying its mana cost" (Bismuth Mindrender, CR 118.9, 119.4): the engine's `castFree.lifeForMana`. */
  'castFreeLifeForMana',
  /** "You may cast any number of spells from among cards exiled with this artifact with total mana value X or less ..." (Rod of Absorption, CR 608.2g, 202.3): the engine's `castFree.totalManaValueAtMost`. */
  'castFreeTotalManaValue',
  /** "... if it's a spell with mana value less than the number of artifacts you control" (Rashmi and Ragavan, CR 202.3, 608.2g): the engine's `castFree.manaValueBelow`. */
  'castFreeManaValueBelow',
  /** "Until end of turn, you may play one of those cards. If you cast a spell this way, pay life equal to its mana value rather than paying its mana cost" (Nashi, Moon Sage's Scion, CR 118.9, 601.2): the engine's `mayPlay.oneOf` and `mayPlay.lifeForMana`. */
  'mayPlayOneLifeForMana',
  /** "For as long as they remain exiled, you may play them if you control a Wizard" (Flameshape, CR 601.2, 611.2b): the engine's `mayPlay.onlyIf`. */
  'mayPlayConditional',
  /** "You may cast a spell from among those cards without paying its mana cost" after "look at that player's hand" (Silent-Blade Oni, Extract Brain, CR 608.2g, 402.3): the engine's `castFree.fromHand`. */
  'castFreeFromHand',
  /** "Reveal the top X cards of your library. You may cast a spell with mana value X or less from among cards revealed this way without paying its mana cost" (Sunbird's Invocation, CR 701.20a, 608.2g): the engine's `lookAtTop` with `revealAll` and `take.to` `castFree`. */
  'lookRevealCastFree',
  /** "If it's a permanent spell, the copy gains haste and \"At the beginning of the end step, sacrifice this permanent.\"" (Nalfeshnee, CR 707.10f, 613.1f): the engine's `copySpell.permanentGains`. */
  'copySpellPermanentGains',
  /** "..., you may copy it, except the copy is a 1/1 Spirit in addition to its other types" (Donal, Herald of Wings, CR 707.9b, 707.10f): the engine's `copySpell.except`. */
  'copySpellExcept',
  /** "You may copy it. If you do, those spells gain wither" (Spinerock Tyrant, CR 707.10, 613.1f): the engine's `copySpell.bothGain`. */
  'copySpellBothGain',
  /** "You may cast an instant or sorcery card exiled with this Saga, and mana of any type can be spent to cast that spell" (issue 97, CR 608.2g, 609.4b): the engine's `castFree` with `paying` and `anyManaType`. */
  'castPayingFromLinkedExile',
  /** "Cast a spell from your graveyard with mana value less than or equal to that spell's mana value without paying its mana cost" (Counterpoint, CR 608.2g, 202.3, 608.2h): the engine's `castFree` of a graveyard `choose` with the mana value of a target as its limit. */
  'castFreeManaValueOfTarget',
  /** "Choose an instant or sorcery card in your graveyard. You may cast it this turn" (Mission Briefing, CR 608.2d, 601.2, 611.2a): the engine's `mayCast` of a `choose` selector of the graveyard. */
  'mayCastChosenFromGraveyard',
  /** "A card of an opponent's choice from your graveyard" (issue 102, CR 608.2d): the engine's `ChooseSelector.chosenBy`. */
  'chosenByOpponent',
  /** "That player chooses a permanent card in your graveyard" (Neyam Shai Murad, CR 608.2d): the engine's `ChooseSelector.chosenBy` 'triggerPlayer'. */
  'chosenByTriggerPlayer',
  /** "If you can't" after a return from the graveyard that must be made (Roots of Wisdom, CR 608.2c): the engine's `ChooseSelector.startsDid`. */
  'chooseStartsDid',
  /** "... and up to one Elf card from among them into your hand" (Bounty of Skemfar, CR 701.20): the engine's `lookAtTop` with `take.alsoHand`. */
  'lookTakeAlsoHand',
  /** "X can't be greater than the number of players in the game." (CR 107.3a, 601.2b): the engine's `SpellText.xAtMost`, a limit on the X announced for the spell. */
  'spellXAtMost',
  /** "..., except it enters with X additional +1/+1 counters on it" (CR 707.9b, 107.3m): the engine's `entersAsCopy.withX`. */
  'copyEntersWithX',
  /** "..., except it's an artifact in addition to its other types" (CR 707.9b, 205.1b): the engine's `entersAsCopy.addTypes`. */
  'copyEntersAddsTypes',
  /** "You may have ~ enter tapped as a copy of any land on the battlefield" (CR 614.1c, 614.12): the engine's `entersAsCopy.entersTapped`. */
  'copyEntersTapped',
  'copyEntersKeepsOwn',
  /** "... a copy of any creature on the battlefield with mana value less than or equal to the amount of mana spent to cast ~" (CR 202.3, 601.2h): the engine's `entersAsCopy` with a `manaSpent` limit. */
  'copyEntersManaSpent',
  /** "Populate. The token enters tapped" (CR 110.5b, 701.36): the engine's `populate.tapped`. */
  'populateTapped',
  /** "... enter as a copy of any creature card in your graveyard that was put there from the battlefield this turn, except her name is ~ and she's a legendary Trill in addition to her other types" (CR 614.12, 707.9, 700.4): the engine's `entersAsCopy.fromGraveyard`, `keepName` and `addSupertypes`. */
  'copyEntersFromGraveyard',
  /** "... enter as a copy of a creature card in exile with a takeover counter on it": the engine's `entersAsCopy.fromExile`. */
  'copyEntersFromExile',
  /** "... becomes a copy of target creature card in your graveyard with mana value X, except ... it has this ability" (CR 707.9b, 707.2): the engine's `becomeCopy.withThisAbility`, the ability that is resolving as one of the abilities of the copy. */
  'becomeCopyWithThisAbility',
  /** "As ~ enters, you may exile two creature cards from graveyards. If you do, it enters as a copy of one of those cards with a number of additional +1/+1 counters on it equal to the power of the other card" (CR 614.12, 707.9b, 122.6): the engine's `entersAsCopy.exileTwoFromGraveyards`. */
  'copyEntersExilesTwo',
  /** "..., except it has \"<static ability>\"" (CR 707.9b): the engine's `entersAsCopy.addStatics`. */
  'copyEntersAddsStatics',
  /** "..., except it has \"<triggered ability>\"" (CR 707.9b): the engine's `entersAsCopy.addTriggered`. */
  'copyEntersAddsTriggered',
  /** "..., except it has \"<activated or mana ability>\"" (CR 707.9b): the engine's `entersAsCopy.addActivated`. */
  'copyEntersAddsActivated',
  /** "..., except it's a Vehicle artifact ... and it loses all other card types" (CR 707.9b, 205.1a): the engine's `entersAsCopy.setTypes`. */
  'copyEntersSetsTypes',
  /** "If you cast a spell this way, you may cast it as though it had flash." (CR 601.3b): the engine's `castFromTopOfLibrary.asThoughFlash`. */
  'castFromTopAsThoughFlash',
  /** "You may play lands and cast spells from among cards you own in exile with croak counters on them." (CR 108.3, 601.2a): the engine's `playFromExiledByYou.owned` and `anySpell`. */
  'playFromExiledOwned',
  /** "During your turn, you may play cards you don't own with stash counters on them from exile, and mana of any type can be spent to cast those spells." (CR 108.3, 609.4b, 611.3a): the engine's `playFromExiledByYou.notOwned`, `anyManaType` and its `yourTurn` condition. */
  'playFromExiledNotOwned',
  /** "Exile it from their graveyard" (CR 400.7, 701.9a): the engine's `exile.fromZone`, only the object still in that zone. */
  'exileFromZone',
  /** "Each player chooses a creature they control. Destroy the rest." (CR 101.4, 701.8): the engine's `sparePermanents.own.destroy`. */
  'spareDestroysRest',
  /** "You may have ~ enter as a copy of ... When you do, ..." (CR 603.12, 707.9): the engine's `entersAsCopy.whenYouDo`, a reflexive ability made as the copy is made. */
  'copyEntersWhenYouDo',
  /** "As ~ enters or is turned face up, you may choose another creature ... until ~ is turned face down, it becomes a copy of that creature" (CR 708.11, 707.9, 611.2a): the engine's `entersAsCopy.orTurnedFaceUp` and `untilTurnedFaceDown`. */
  'copyAsTurnedFaceUp',
  /** "..., until ~ is turned face down, it becomes a copy of that creature" (CR 611.2a, 708.8): the engine's `entersAsCopy.untilTurnedFaceDown`. */
  'copyEntersUntilFaceDown',
  /** "As ~ enters, you may exchange his text box and another creature's" (CR 612.5, 614.12a): the engine's `entersAsCopy.exchangeTextBox` (`rules/text-change.ts`). */
  'exchangeTextBoxAsEnters',
  /** "Exchange control of target noncreature spell and target creature. Then the spell's controller may choose new targets for it" (CR 701.12b, 112.2, 110.2b): the engine's `exchangeControl` with a spell on the stack as a side (`rules/spell-control.ts`) and `chooseNewTargets.chooser`. */
  'exchangeControlOfSpell',
  /** "This ability still resolves if its target becomes illegal." (Gilded Drake, an exception to CR 608.2b): the engine's `exchangeControl.resolvesWithIllegalTarget`. */
  'resolvesWithIllegalTarget',
  /** "Gain control of target spell" (CR 112.2, Aethersnatch): `gainControl` of a spell on the stack. */
  'gainControlOfSpell',
  /** "... and the damage can't be prevented" (CR 615.12, Urza's Rage): `dealDamage.unpreventable`. */
  'dealDamageUnpreventable',
  /** "A source an opponent controls deals damage to you" (CR 113.7a, Awaken the Sky Tyrant): `dealtDamageToPlayer.sourceController`. */
  'dealtDamageToPlayerBySourceController',
  /** "Exchange control of two target creatures" (CR 701.12a, 115.3): the engine's `exchangeControl` without `second`, the two targets of one slot as the two sides. */
  'exchangeControlOfTwoTargets',
  /** "Gain control of target creature for as long as you control ~ and ~ remains tapped" (CR 611.2b): `gainControl.whileTapped`. */
  'gainControlWhileTapped',
  /** "Put all land cards from among them onto the battlefield tapped" (CR 701.20, 608.2c): the engine's `lookAtTop` with `take.all`, no question. */
  'lookTakeAll',
  /** "You may put any number of permanent cards with mana value X or less from among them onto the battlefield" (CR 701.20, 202.3): the engine's `lookAtTop` with `take.any`. */
  'lookTakeAny',
  /** "Look at the top five cards of your library. For each card, put that card into your graveyard unless you pay 2 life. Then put the rest into your hand" (Moonlight Bargain, CR 119.4, 701.20e): the engine's `lookAtTop` with `take.payLife`, the cards kept chosen at once and paid for one by one. */
  'lookTakePayLife',
  /** "... Create a Treasure token for each card put into your graveyard this way" (Dihada, CR 608.2c): the engine's `lookAtTop` with `movedIsRest`. */
  'lookTakeRestMoved',
  /** "... with total mana value less than or equal to the sacrificed artifact's mana value" (Smelting Vat, CR 202.3, 608.2h): the engine's `lookAtTop` with `take.totalManaValueAtMost`, a total read as the effect runs. */
  'lookTakeTotalAtMost',
  /** "If any of those cards shares a card type with that spell" (CR 205.2a, 608.2c): the engine's `objectMatches` of `moved` with `any`, its filter reading `sharesCardTypeWith` of the spell the trigger is about. */
  'movedSharesTypeWithSpell',
  /** "Exile ~, then return her to the battlefield transformed. If you do, ..." (Liliana, Heretical Healer, CR 608.2c, 400.7j): the engine's `objectMatches` with `inZone` `battlefield`. */
  'objectMatchesOnBattlefield',
  /** Cryptic Pursuit (CR 603.10a, 400.7): "exile it if it's an instant or sorcery card" in a trigger about a permanent that died (`objectMatches` of `triggerCard`). */
  'objectMatchesTriggerCard',
  /** Emissary of Grudges (CR 115.1, 608.2b): "if it targets you or a permanent you control" of a target spell or ability, read on resolution: the engine's `objectMatches` of a target slot of the stack, its filter `targetsPlayer` and `targetsObject`. */
  'objectMatchesTargetsOfStack',
  /** "Return it to the command zone at the beginning of the next end step" (issue 103, CR 603.7c, 903.9): a `delayedTrigger` of a `moveToZone` to the command zone of the `moved` commander. */
  'delayedReturnToCommandZone',
  /** "Target player returns each commander they control from the battlefield to the command zone" (Leadership Vacuum, CR 903.9, 400.3): a `moveToZone` of an `each` selector of commanders to the command zone, each going to the command zone of its owner. */
  'moveToCommandZone',
  /** "Return that creature to its owner's hand at the beginning of the next end step" (Zara, CR 603.7c, 108.3): a `delayedTrigger` of a `moveToZone` to the hand of the `moved` objects. */
  'delayedReturnToHand',
  /** "Destroy that creature at end of combat" (Gorgon Recluse, Ohran Viper, CR 603.7c, 701.8): a `delayedTrigger` of a `destroy` of the `triggerSources`, `triggerSubject` or `triggerDamagedObject` object of the trigger, bound as the ability is created. */
  'delayedDestroy',
  /** "Tiered" (D-433, CR 700.2h, 702.183a): a mode of a modal spell with a cost listed before its effect, paid as an additional cost when the mode is chosen (`SpellMode.cost`). */
  'modeCost',
  /** "At the beginning of combat on your turn, you may choose two." (CR 700.2, 700.2b): a triggered ability's `ModeChoice.allOrNone`, no mode or exactly `max` of them. */
  'modeAllOrNone',
  /** "Each mode must target a different player." (CR 700.2d): `ModeChoice.differentTargets`, no target is chosen for two of the chosen modes. */
  'modeDifferentTargets',
  /** "At the beginning of combat on your turn, choose one at random —" (CR 700.2): `ModeChoice.random`, the engine chooses the mode with the seeded generator as the ability goes on the stack. */
  'modeRandom',
  /** "Choose one at random. If you discarded a card this turn, you choose one instead." (CR 700.2, Typhoid Mary, Fractured): `ModeChoice.randomUnlessDiscarded`. */
  'modeRandomUnlessDiscarded',
  /** "Choose up to X, where X is the number of times you chose a mode for that spell" (CR 700.2, 700.2b, Riku of Many Paths): `ModeChoice.maxTriggerSpellModes`. */
  'modeMaxTriggerSpellModes',
  /** "The number of opponents who control a creature with power 4 or greater" (CR 102.2, 109.4): the engine's `eachPlayerControlling` with `opponentsOnly`. */
  /** "Until your next turn, creatures can't attack you unless their controller pays {2} for each of those creatures" (CR 508.1d, 508.1h): the engine's `creaturesCantAttackYou` with `tax`. */
  'attackTaxUntil',
  /** "Each opponent chooses a creature with the greatest mana value among creatures they control. Return those creatures to their owners' hands" (CR 608.2d, 101.4): the engine's `moveToZone` with `player`, and `greatest` or `least` on its `choose`. */
  'moveChoosePlayers',
  /** "Escalate—Tap an untapped creature you control." (CR 702.120a, 118.3): the engine's `escalate` keyword with a `tapPermanents` cost, paid once for each mode chosen beyond the first. */
  'escalateTapCost',
  /** "Kicker {X}. X can't be 0." (CR 702.33a, 107.3a, Thieving Skydiver): the engine's `kicker` keyword with an {X} in its cost and `xNotZero`. */
  'kickerX',
  /** "Commander ninjutsu {U}{B}" (CR 702.49d, Yuriko, the Tiger's Shadow): the engine's `ninjutsu` keyword with `commander`, an ability that also works from the command zone. */
  'commanderNinjutsu',
  /** "Kicker—Sacrifice a creature." (CR 702.33a, 118.8, 701.21a): the engine's `kicker` keyword with a `sacrifice` cost of one permanent chosen by a filter, paid after the mana. */
  'kickerSacrifice',
  /** "Kicker—Tap an untapped Vampire you control." (CR 702.33a, 118.3, 701.26a): the `kicker` keyword with a `tapPermanents` cost, tapped after the mana. */
  'kickerTap',
  /** "Exile X cards from your graveyard" as an additional cost of a spell (CR 107.3a, 601.2b, 406.1): `exileFromGraveyard` with `countX`, any cards. */
  'additionalExileX',
  /** "Emerge {5}{U}{U}" (CR 702.119a, 702.119c): the `sacrificePermanents` alternative cost of one creature with `reduceByManaValue`. */
  'emerge',
  /** "The owner of target spell, nonland permanent, or card in a graveyard puts it on their choice of the top or bottom of their library" (CR 115.1, 108.3, 401.4): a `TargetSpec` `objectOrSpell` with a `card` half, and an `ownerPutsOnLibrary` that moves a spell or a graveyard card. */
  'spellPermanentOrCard',
  'opponentsControlling',
  /** "{B}, Sacrifice X creatures: ..." (D-488, CR 107.3a, 602.2b, 118.3): a `sacrifice` cost with `countX`, the X announced as the ability is activated. */
  'sacrificeX',
  /** "... unless they sacrifice that many permanents of their choice" (CR 701.21a, 118.12a, 608.2c, Archfiend of Spite): a `sacrifice` cost with `countAmount` in an `unlessPays`, the amount worked out as it resolves. */
  'unlessSacrificeAmount',
  /** "Tap X untapped creatures you control" in the cost of an activated ability (Belisarius Cawl, CR 107.3a, 118.3, 602.2b): a `tapPermanents` cost with `countX`. */
  'tapCostX',
  /** "Exile X cards from your graveyard" in the cost of an activated ability (issue 102, CR 107.3a, 602.2b): an `exileFromGraveyard` cost with `countX`. */
  'exileFromGraveyardX',
  /** "Exile an artifact card with mana value X from your graveyard" in the cost of an activated ability (Osgir, CR 107.3a, 202.3, 602.2b): an `exileFromGraveyard` cost whose filter says `manaValueX`. */
  'exileFromGraveyardManaValueX',
  /** "Exile two creature cards from a single graveyard" in the cost of an activated ability (Night Soil, CR 118.3, 404.1): an `exileFromGraveyard` cost with `singleGraveyard`. */
  'exileFromSingleGraveyard',
  /** "If one or more tokens would be created, twice that many ... are created instead" (Primal Vigor, CR 614.1a, 111.2): `tokensInstead` in `double` mode with `everyPlayer`. */
  'tokensInsteadEveryPlayer',
  /** "Pay X {E}" in the cost of an activated ability (issue 114, CR 107.3a, 107.14, 118.3, 602.2b): an `energy` cost with `countX`. */
  'energyCostX',
  /** "Discard X cards" in the cost of an activated ability (issue 101, CR 107.3a, 602.2b): a `discard` cost with `countX`. */
  'discardCostX',
  /** "Discard a card with mana value X" (Kozilek, the Great Distortion, CR 202.3, 602.2b): a `discard` cost with `manaValueOfTarget`, the mana value of the spell the first target slot chose. */
  'discardManaValueOfTarget',
  /** "As an additional cost to cast this spell, you may sacrifice one or more creatures" (D-491, CR 118.8, 601.2b, 601.2h): a `sacrifice` cost with `anyNumber` in a face's `additionalCosts`, chosen as the cost is paid. */
  'optionalSacrifice',
  /** "As an additional cost to cast this spell, sacrifice two creatures" (CR 118.8, 601.2b, 701.21a): a `sacrifice` cost with `count` of 2 or more in a face's `additionalCosts`, chosen among the permanents that match as the cost is paid; what was sacrificed is what `sacrificedAsCostMatches` reads. */
  'additionalSacrificeCount',
  /** "As an additional cost to cast this spell, you may blight 1" (CR 118.8, 701.68a): a `blight` cost with `optional` in a face's `additionalCosts`, chosen as the cost is paid; `additionalCostPaid` reads it. */
  'optionalBlight',
  /** "As an additional cost to cast this spell, you may exile a creature card from your graveyard" (CR 118.8, 601.2b, 607.2a): an `exileFromGraveyard` additional cost with `optional` and `linked`. */
  'optionalGraveyardExile',
  /** "As an additional cost to cast this spell, you may waterbend {6}" (CR 118.8, 601.2b): a `waterbend` cost with `optional` in a face's `additionalCosts`, asked as the spell is cast; `additionalCostPaid` reads it. */
  'optionalWaterbend',
  /** "As an additional cost to cast this spell, you may collect evidence 8" (CR 701.59a, 118.8, 601.2b): a `collectEvidence` cost with `optional` in a face's `additionalCosts`, asked as the spell is cast; `additionalCostPaid` reads it ("if evidence was collected", CR 701.59c). */
  'optionalCollectEvidence',
  /** "As an additional cost to cast this spell, you may remove any number of +1/+1 counters from among creatures you control. This spell costs {2} less to cast for each counter removed this way" (CR 118.8, 601.2b, 601.2f, 122.1): a `removeCountersReduction` cost in a face's `additionalCosts`, announced as the spell is cast (a `chooseX` of purpose `removeCountersReduction`), each counter removed taking generic mana off the total cost. */
  'optionalRemoveCountersReduction',
  /** "Waterbend {6}: Draw a card." (CR 701.67a, 602.2b): a `waterbend` cost without `optional` in an activated ability, whose generic mana the activator may pay by tapping untapped artifacts and creatures (a `choosePermanent` of purpose `waterbendCost`). */
  'activatedWaterbend',
  /** "{T}, Sacrifice one or more artifacts: ..." (D-583, CR 602.2b, 701.21a, 118.3): a `sacrifice` cost with `anyNumber` and `atLeastOne` in an activated ability, chosen as the cost is paid; `sacrificedAsCost` counts what was sacrificed. */
  'sacrificeOneOrMore',
  /** "Sacrifice a Swamp and a Forest" (CR 701.21a, 118.3, 602.2b): a `sacrifice` cost with `alongside` in an activated ability, one different permanent for each part, chosen as the cost is paid. */
  'sacrificeEach',
  /** "Sacrifice three artifact tokens with different names" (CR 201.2, 701.21a, 118.3, 602.2b): a `sacrifice` cost with `count` and `differentNames` in an activated ability; the answer is a `choosePermanent` with `distinctNames`, and the cost can be paid only with that many different names. */
  'sacrificeDifferentNames',
  /** "When you do, choose one —" (CR 603.12, 700.2b, 603.3c, D-511): a `reflexive` effect with `modes` and `chooseModes`. */
  'reflexiveModal',
  /** "You may pay {1}. When you do, ..." (CR 603.12, 118.1, D-511): a `reflexive` effect with `afterPayment`, the `effect` of a `mayPay`. */
  'reflexivePaid',
  'reflexiveRoll',
  /** "You may pay an amount of {E} equal to target nonland permanent's mana value. When you do, destroy that permanent." (CR 603.12, 115.1, Behemoth of Vault 0): a `reflexive` effect with `carriesTarget`, after a payment, naming as `moved` the target of the ability that created it. */
  'reflexiveCarriesTarget',
  /** "You may pay {1} and exile it. If you do, ..." (CR 118.3, 608.2c, 400.7, Timothar, Baron of Bats): a `mayPay` with `exiling`, offered only when the card can be exiled. */
  'mayPayExiling',
  /** "You may pay {X}. If you do, search ... mana value X or less" (CR 107.3f, 118.3): a `payAnyAmount` with `zeroPays`, offered inside a `may`. */
  'payZeroPays',
  /** "Create a 2/1 token. When you do, ... attached to that token" (CR 603.12, 400.7j, issue 89): a `reflexive` effect with `carriesMoved` after a `createToken`. */
  'reflexiveMoved',
  /** "Exile each opponent's graveyard. When you do, ..." (CR 603.12, 400.7j, Espers to Magicite): a `reflexive` effect with `ifMoved` and `carriesMoved` after an effect that moves objects. */
  'reflexiveIfMoved',
  /** "Exile another creature you control until ~ leaves the battlefield. When you do, distribute X +1/+1 counters among any number of target creatures, where X is the exiled creature's power" (CR 603.12, 608.2h, 113.7a, Yannik, Scavenging Sentinel): a `reflexive` effect with `carriesMovedFrom` after an effect that moves objects, whose division may be of `powerOf` `movedFrom`. */
  'reflexiveMovedFrom',
  /** "Whenever a card is drawn this way, ..." (CR 603.12, Explosion of Riches): a `reflexive` effect with `perThisWay`, one ability for each card the effect before it counted. */
  'reflexivePerThisWay',
  /** "Return target Aura or Equipment card from your graveyard to the battlefield attached to that token" (CR 303.4f, 303.4g, issue 89): a `moveToZone` with `attachTo` `moved`. */
  'attachedToMoved',
  /** "Return this card to the battlefield attached to that creature at the beginning of the next end step" (CR 603.7c, 303.4f, issue 89): a delayed `moveToZone` of `thisCard` with `attachTo` `moved`. */
  'delayedReturnAttached',
  /** "Whenever a creature dealt damage this way dies this turn, populate" (CR 603.7c, 120.3, Ghired's Belligerence): `delayedDies` with `ifDamageDealt`, only the creatures really damaged. */
  'delayedDiesIfDamageDealt',
  /** "If a creature would die, exile it instead. When you do, you may pay {2}. If you do, create a token" (CR 603.12, Valentin, Dean of the Vein): `wouldDie.alsoMayPay`. */
  'wouldDieMayPay',
  /** "..., instead exile it and put a number of +1/+1 counters equal to that creature's power on this creature" (CR 614.1a, 608.2h, Ravenous Slime): `wouldDie.alsoPowerCounters`. */
  'wouldDieCounters',
  /** "Your commander costs {1} less to cast for each time it's been cast from the command zone this game" (CR 903.8, 601.2f, Myth Unbound): a `costReduction` by filter with `commanderCasts` of `spell`. */
  'commanderCostReduction',
  /** "Return this card to the battlefield transformed" (CR 712.14a, Journey to Eternity): a `moveToZone` to the battlefield with `transformed`. */
  'enterTransformed',
  /** "Return enchanted creature card to the battlefield ... attach this Aura to it" (CR 400.7, 303.4, Animate Dead): `moveToZone` with `putWithSource`. */
  'putWithSource',
  /** "Return each Aura card from your graveyard to the battlefield. Only creatures can be enchanted this way." (CR 303.4f, Retether): `moveToZone` with `hostTypes`. */
  'moveHostTypes',
  /** "Return it to the battlefield. It's an Aura enchantment with enchant Forest you control and \"...\"" (CR 303.4f, 613.1d, 613.1f, Harold and Bob, First Numens): a `moveToZone` with `asAura`. */
  'moveAsAura',
  /** "Return ... to the battlefield. If X is 6 or more, those permanents are 4/4 creatures in addition to their other types." (CR 205.1b, 613.4b, Dance of the Manse): a `moveToZone` with `asCreature`. */
  'moveAsCreature',
  /** "You may put an Aura card from your hand and/or graveyard onto the battlefield attached to it" (CR 303.4f, Liberated Livestock): a `moveToZone` choice of cards with `attachTo`. */
  'attachedCardChoice',
  /** "Target opponent whose turn it is puts target creature card from your graveyard onto the battlefield under their control" (CR 110.2a, The Beamtown Bullies): a `moveToZone` with `controlledBy`. */
  'moveControlledBy',
  /** "If you cast it any time a sorcery couldn't have been cast, the controller of the permanent it becomes sacrifices it at the beginning of the next cleanup step" (Necromancy): `castAsThoughFlash.sacrificeIfCastAtInstantSpeed`. */
  'flashSacrificeRider',
  /** "You may cast this spell as though it had flash by tapping three untapped creatures you control with flying" (Tegwyll's Scouring): `castAsThoughFlash.instantSpeedTap`. */
  'flashTapCost',
  /** "You may cast this spell as though it had flash if you pay {2} more to cast it" (Rout): `castAsThoughFlash.instantSpeedMana`. */
  'flashManaCost',
] as const;
export type AbilityFeatureKind = (typeof ABILITY_FEATURES)[number];

/** What a triggered ability can have besides its event, as a `trigger:` feature value. */
export const TRIGGER_FEATURES = [
  'interveningIf',
  'alone',
  'blocksCreature',
  'blockedFilter',
  'attacksAt',
  'entersUntapped',
  'leavesToAnyOf',
  /** "Whenever it attacks while you don't control another Dinosaur" (CR 603.2, D-145): the engine's `triggerCondition`. */
  'triggerCondition',
  /** "Whenever this creature becomes the target of a spell" (CR 603.2, D-177): the engine's `becomesTarget` with `spellOnly`. */
  'becomesTargetSpell',
  /** "Whenever one or more creatures you control become the target of an activated ability" (CR 603.2c, 602.2): the engine's `becomesTarget` with `activatedOnly` and `batch`. */
  'becomesTargetActivated',
  /** "Whenever you or a permanent you control becomes the target of a spell or ability an opponent controls" (CR 603.2, 115.1): the engine's `becomesTarget` with `orYou`. */
  'becomesTargetOrYou',
  /** "Whenever an opponent casts their second spell each turn" (CR 601.2i, D-229): the engine's `castSpell` with `nth`. */
  'castNth',
  /** "Whenever you cast your first instant or sorcery spell each turn" (CR 601.2i): the engine's `castSpell` with `firstOfKind`. */
  'castFirstOfKind',
  /** "Whenever you cast your fourth noncreature spell each turn" (CR 601.2i): the engine's `castSpell` with `nthOfKind`. */
  'castNthOfKind',
  /** "Whenever you cast your first spell during each opponent's turn" (D-565): `castSpell` with `duringTurn`. */
  'castDuringOpponentTurn',
  /** "Whenever an opponent casts a spell during your turn" (CR 603.2): `castSpell` with `duringTurn: 'you'`. */
  'castDuringYourTurn',
  /** "Whenever a card leaves your graveyard during your turn" (issue 102, CR 603.2): `leftGraveyard` with `duringTurn`. */
  'leftGraveyardDuringYourTurn',
  /** "Whenever one or more other creatures you control leave the battlefield without dying" (CR 700.4): `leavesBattlefield` or `leavesBatch` with `withoutDying`. */
  'leavesWithoutDying',
  /** "Whenever you sacrifice another nontoken permanent during your turn" (CR 603.2, Szarel): `permanentSacrificed` with `duringTurn`. */
  'sacrificedDuringYourTurn',
  /** "When you sacrifice this Aura" (CR 701.21a, 603.10a, Ordeal of Nylea): `permanentSacrificed` with `self`. */
  'sacrificedSelf',
  /** "Whenever you sacrifice one or more Foods" (CR 603.2c): the engine's `permanentSacrificed` with `batch`. */
  'sacrificedBatch',
  /** "Whenever a Desert card is put into your graveyard from your hand or library" (CR 603.2, Desert Warfare): `putIntoGraveyard` with `from` `handOrLibrary`. */
  'putIntoGraveyardFromHand',
  /** "A permanent is put into an opponent's graveyard" (CR 404.1, 700.4): `dies` with `graveyardOwner: 'opponent'`. */
  'diesToOpponentsGraveyard',
  /** "Whenever this creature or another permanent enters from a graveyard" (issue 102, CR 603.6a): `entersBattlefield` with `fromGraveyard`. */
  'entersBattlefieldFromGraveyard',
  /** "Whenever this creature or another creature enters from your graveyard" (CR 603.6a, 404.1): `entersBattlefield` with `fromGraveyard` and `graveyardOwner: 'you'`. */
  'entersBattlefieldFromYourGraveyard',
  /** "Whenever a land you control enters from exile" (CR 603.6a, 406.1): `entersBattlefield` with `fromExile`. */
  'entersBattlefieldFromExile',
  /** "Whenever a land you control enters from anywhere other than your hand" (CR 603.6a, 400.3): `entersBattlefield` with `notFromYourHand`. */
  'entersBattlefieldNotFromYourHand',
  /** "When this creature enters from your hand" (CR 603.6a, 400.3): `entersBattlefield` with `fromYourHand`. */
  'entersBattlefieldFromYourHand',
  /** "When this Aura enters attached to a creature" (CR 603.6a): `entersBattlefield` with `attachedToCreature`. */
  'entersBattlefieldAttachedToCreature',
  /** "Whenever you tap an untapped creature an opponent controls" (CR 701.26a, D-510): the engine's `becomesTapped` with `by`. */
  'tappedBy',
  /** "Whenever a creature becomes tapped, if it isn't being declared as an attacker" (CR 508.1f, D-510): the engine's `becomesTapped` with `notAsAttacker`. */
  'notAsAttacker',
  /** "Whenever you tap one or more untapped creatures" (CR 603.2c, D-510): the engine's `becomesTapped` with `batch`. */
  'tapBatch',
  /** "Whenever a creature you control becomes tapped during your turn" (CR 603.2, 500.1): the engine's `becomesTapped` with `duringTurn`. */
  'becomesTappedDuringYourTurn',
  /** "..., if it's the first time that creature has become tapped this turn" (CR 603.2, 701.26a): the engine's `becomesTapped` with `firstTimeEachTurn`. */
  'becomesTappedFirstTime',
  /** "Whenever one or more creatures enter, if they entered or were cast from a graveyard" (CR 603.4, 603.6a, 601.2a): the engine's `entersBatch` with `fromGraveyard`. */
  'entersFromGraveyard',
  /** "Whenever you activate an ability, if its activation cost contains {X}" (CR 602.2b, 603.4): the engine's `activatesAbility` with `xCost` or `anySource`. */
  'activatesAbilityX',
  /** "Whenever an opponent activates an ability of an artifact they control" (CR 602.2, 603.2): the engine's `activatesAbility` with `ofSource`. */
  'activatesAbilityOfSource',
  /** "Whenever you activate a loyalty ability" (CR 606.2, 602.2): the engine's `activatesAbility` with `loyalty`. */
  'activatesAbilityLoyalty',
  /** "Whenever you activate a ninjutsu ability" (CR 702.49a, 602.2): the engine's `activatesAbility` with `ninjutsu`. */
  'activatesAbilityNinjutsu',
  /** "Whenever you activate an ability, if one or more permanents were sacrificed to activate it" (CR 602.2b, 603.4): the engine's `activatesAbility` with `sacrificedAsCost`. */
  'activatesAbilitySacrificed',
  /** "Whenever you activate an ability, if life was paid to activate it" (CR 602.2b, 119.4, 603.4): the engine's `activatesAbility` with `lifePaidAsCost`. */
  'activatesAbilityLifePaid',
  /** "Whenever you activate a loyalty ability, if you removed two or more loyalty counters to activate it" (CR 606.4, 603.4): the engine's `activatesAbility` with `loyaltyRemovedAsCost`. */
  'activatesAbilityLoyaltyRemoved',
  /** "Whenever a -1/-1 counter is put on a creature" (CR 122.6, 603.2): the engine's `countersAdded` with `each`, once for each counter. */
  'countersAddedEach',
  /** "Whenever you put one or more +1/+1 counters on one or more other Heroes you control" (CR 603.2c, 122.6): the engine's `countersAdded` with `batch`, once for one run of events. */
  'countersAddedBatch',
  /** "Whenever an opponent puts one or more counters on a creature they control" (CR 122.6, 109.4): the engine's `countersAdded` with `by` "opponent" and `byControls`. */
  'countersAddedByOpponent',
  /** "Whenever one or more opponents lose life" (CR 603.2c, 119.3): the engine's `lifeLost` with `batch`, once for the simultaneous losses of several players. */
  'lifeLostBatch',
  /** "Whenever an opponent loses life for the first time during each of their turns" (CR 119.3, 603.2): the engine's `lifeLost` with `duringTheirTurn`. */
  'lifeLostDuringTheirTurn',
  /** "Whenever an opponent loses life during your turn" (CR 603.2): the engine's `lifeLost` with `duringTurn` "you". */
  'lifeLostDuringYourTurn',
  /** "Whenever you surveil for the first time each turn" (CR 701.25, 603.2): the engine's `surveils` with `firstEachTurn`, only the first surveil of the player in the turn. */
  'surveilsFirstEachTurn',
  /** "At the beginning of the monarch's end step" (CR 725.2, 603.2b): the engine's `step` with `whose: 'monarch'`. */
  'stepMonarch',
  /** "At the beginning of enchanted opponent's end step" (CR 303.4m, 603.2b): the engine's `step` with `whose: 'enchantedPlayer'`. */
  'stepEnchantedPlayer',
  /** "At the beginning of enchanted player's first upkeep each turn" (CR 503.1a, Paradox Haze): the engine's `step.firstEachTurn`. */
  'stepFirstEachTurn',
  /** "At the beginning of the draw step of enchanted creature's controller" (CR 303.4b, 603.2b): the engine's `step` with `whose: 'enchantedController'`. */
  'stepEnchantedController',
  /** "Whenever enchanted player casts a spell" (CR 303.4m, 601.2i, 603.2): the engine's `castSpell` trigger with `by: 'enchantedPlayer'`. */
  'castEnchantedPlayer',
  /** "Whenever enchanted player draws a card" (CR 303.4m, 121.1, 603.2): the engine's `drawn` trigger with `who: 'enchantedPlayer'`. */
  'drawEnchantedPlayer',
  /** "When enchanted player loses the game" (CR 303.4m, 104.3, Curse of Vengeance): the engine's `losesGame` trigger with `who: 'enchantedPlayer'`. */
  'losesGameEnchantedPlayer',
  /** "When you attack enchanted opponent or a planeswalker they control", "when they attack you or a planeswalker you control" (CR 303.4m, 508.1b, 508.6): the engine's `attackBatch` with `attackedEnchantedPlayerOrPlaneswalkers` or `byEnchantedPlayer`. */
  'attackBatchEnchantedPlayer',
  /** "Whenever you attack with creatures with total power 6 or greater" (CR 508.1, 208.1, 603.2c): the engine's `attackBatch` with `totalPowerAtLeast`. */
  'attackBatchTotalPower',
  /** "Whenever you attack with exactly two creatures" (CR 508.1, 603.2c): the engine's `attackBatch` with `exactly`. */
  'attackBatchExactly',
  /** "Whenever one or more Devils you control attack one or more players" (CR 508.1b, 508.6, 603.2c): the engine's `attackBatch` with `attackedPlayers`. */
  'attackBatchAttackedPlayers',
  /** "Whenever a player attacks one or more of your opponents" (CR 508.1b, 603.2c): the engine's `playerAttacksOpponent` with `oneOrMore`. */
  'playerAttacksOpponentOneOrMore',
  /** "Whenever a creature is dealt noncombat damage" (CR 120.2b, 603.2): the engine's `dealtDamage` with `noncombat`. */
  'dealtDamageNoncombat',
  /** "Whenever a creature is dealt excess damage" (CR 120.10, 603.2): the engine's `dealtDamage` with `excess`; `triggerDamage` is then the excess. */
  'dealtDamageExcess',
  /** "Whenever this creature is dealt damage for the first time each turn" (CR 120.3, 603.2, Hercules, Olympian Hero): the engine's `dealtDamage` with `firstTimeEachTurn`. */
  'dealtDamageFirstTime',
  /** "Whenever a source an opponent controls deals damage to this creature" (CR 120.3, 603.2, 113.7a, Archfiend of Spite): the engine's `dealtDamage` with `sourceController` `opponent`. */
  'dealtDamageOpponentSource',
  /** "Whenever you discard one or more nonland cards for the first time each turn" (CR 603.2c, 701.9a): the engine's `discarded` with `batch` and `firstTimeEachTurn`. */
  'discardedFirstTime',
  /** "Whenever you create one or more tokens for the first time each turn" (CR 111.2, 603.2, Akim, the Soaring Wind): the engine's `tokenCreated` with `firstTimeEachTurn`. */
  'tokenCreatedFirstTime',
  /** "Whenever a creature deals combat damage to ~" (CR 120.3, 603.2, Vraska the Unseen): the engine's `dealtDamage` with `by`; `triggerSources` is then the creature that dealt it. */
  'dealtDamageBySource',
  /** "Whenever you draw your first card during each of your draw steps" (CR 504.1, 121.1, 603.2, Wiretapping): the engine's `drawn` with `firstInDrawStep`. */
  'drawnFirstInDrawStep',
  /** "Draws their second card during their turn" (The Council of Four): the engine's `drawn` with `duringTheirTurn`. */
  'drawnDuringTheirTurn',
  /** "Casts their second spell during their turn" (The Council of Four): the engine's `castSpell` with `duringTheirTurn`. */
  'castSpellDuringTheirTurn',
] as const;
export type TriggerFeatureKind = (typeof TRIGGER_FEATURES)[number];

// ---------------------------------------------------------------- feature references (D-068)

/** Selectors and filter features a lowering may need. Superset of what is supported. */
export const SELECTOR_KINDS = [
  'this',
  'thisSpell',
  'target',
  'chosen',
  'anyTarget',
  /** "Target player or planeswalker" (D-200): the engine's `TargetSpec.what` `playerOrObject`. */
  'playerOrObject',
  /** "Up to three other target creatures from the battlefield and/or creature cards from graveyards" (D-270): `TargetSpec.what` `objectOrGraveyardCard`. */
  'objectOrGraveyardCard',
  /** "Target permanent or suspended card" (CR 115.1, 702.62b): `TargetSpec.what` `permanentOrSuspendedCard`. */
  'permanentOrSuspendedCard',
  /** "Target spell or creature" (CR 115.1, issue 81): `TargetSpec.what` `objectOrSpell`. */
  'objectOrSpell',
  'each',
  'choose',
  'you',
  'eachPlayer',
  'eachOpponent',
  /** "Each other opponent" (D-151): the opponents besides the player of the trigger's event. */
  'eachOtherOpponent',
  /** "Each other player" besides the one a selector names (CR 102.1, Oft-Nabbed Goat): the engine's `PlayerSelector` `eachPlayerExcept`. */
  'eachPlayerExcept',
  /** "Each player who controls a creature with power 4 or greater" (CR 102.1, 109.4, Shatter the Sky): the engine's `PlayerSelector` `eachPlayerControlling`. */
  'eachPlayerControlling',
  /** "You draw a card for each opponent who controls one or more of those permanents" (Sudden Salvation, CR 109.4, 102.2): the engine's `PlayerSelector` `eachControllerOf`. */
  'eachControllerOf',
  /** "The number of players who control more lands than you" (CR 102.1, Oreskos Explorer): the engine's `PlayerSelector` `eachPlayerControllingMore`. */
  'eachPlayerControllingMore',
  /** "Each player who controls fewer lands than the player who controls the most lands" (CR 102.1, Scholarship Sponsor): the engine's `PlayerSelector` `eachPlayerWithFewerThanMost`. */
  'eachPlayerWithFewerThanMost',
  /** "Each player who controls the most lands" (CR 102.1, Tectonic Hellion): the engine's `PlayerSelector` `eachPlayerWithMost`. */
  'eachPlayerWithMost',
  /** "Each player this creature attacked this turn" (D-269, CR 508.6): the players the permanent of the ability was declared attacking this turn. */
  'attackedPlayers',
  /** "Each opponent dealt combat damage this game by a creature named X" (CR 120.2a, 510.2): the opponents the game history says a creature with the name dealt combat damage to. */
  'combatDamagedByNamed',
  /** "Each opponent who lost life this turn" (CR 119.3): the players of a group who lost life this turn. */
  'lostLifeThisTurn',
  /** "Each opponent who drew two or more cards this turn", "who had two or more lands enter the battlefield under their control this turn" (CR 121.1): the players of a group with that count this turn. */
  'playersWithTurnCount',
  /** "Each opponent who has three or more poison counters" (CR 122.1): the players of a group with at least that many poison counters. */
  'playersWithPoison',
  /** "Each opponent with no cards in hand", "who has one or fewer cards in hand" (CR 402.1): the players of a group whose hand meets a comparison. */
  'playersWithCardsInHand',
  /** "Each opponent whose life total is less than half their starting life total" (CR 119.1, 903.7): the players of a group below half the starting life total. */
  'lifeBelowHalfStarting',
  /** "Each of your opponents who was dealt combat damage by ~ or a Dragon this turn" (CR 120.2a, 510.2): the players of a group the turn log says that source hurt. */
  'combatDamagedThisTurn',
  /** "That opponent" of a `playerAttacksOpponent` trigger (CR 508.6, D-648): the engine's `triggerAttackedPlayer`. */
  'triggerAttackedPlayer',
  /** "Those players" of an `attackBatch` trigger with `attackedPlayers` (Zurzoth, CR 508.6, 603.2c): the engine's `triggerAttackedPlayers`. */
  'triggerAttackedPlayers',
  /** "Each of those opponents" of a `damageBatch` trigger to your opponents (CR 603.2c): the engine's `triggerDamagedPlayers`. */
  'triggerDamagedPlayers',
  /** "The controller of those creatures" of a `combatDamageBatch` trigger (CR 603.2c): the engine's `triggerSourceControllers`. */
  'triggerSourceControllers',
  'controllerOf',
  'ownerOf',
  'anyOf',
  /** "It" for what an earlier instruction of the same resolution moved (CR 400.7j): the engine's `moved`. */
  'moved',
  /** "That creature's power" after it was returned to its owner's hand (CR 608.2h, 113.7a): the engine's `movedFrom`. */
  'movedFrom',
  /** "All creature cards milled this way" (CR 608.2c): the engine's `movedMatching`. */
  'movedMatching',
  /** "That creature" the source entered attached to (CR 603.6a, 608.2h): `ObjectRef` `triggerHost`. */
  'triggerHost',
  /** "Each creature that had a counter put on it this way" (CR 608.2c): the engine's `putCountersOn`. */
  'putCountersOn',
  /** "Remove all attacking creatures from combat and untap them" (CR 608.2c): the engine's `removedFromCombat`. */
  'removedFromCombat',
  /** "Unattach an Equipment from a creature you control. If you do, tap that creature": the engine's `unattachedFrom`. */
  'unattachedFrom',
  /** "All creatures blocking or blocked by target creature" (CR 509.1g): the engine's `combatPartners`. */
  'combatPartners',
  /** "Put a +1/+1 counter on each of those Vampires" after tapping a chosen set (CR 608.2c): the engine's `tappedThisWay`. */
  'tappedThisWay',
  /** "For each permanent put into a graveyard this way" (CR 608.2c): the engine's `putIntoGraveyardThisWay`. */
  'putIntoGraveyardThisWay',
  /** A choice of color while a spell or ability resolves: the interpreter has none, a mana ability chooses while paying. */
  'colorChoice',
  /**
   * A card filter that names its owner by reference ("target player's graveyard", CR 108.3): the
   * engine's `ObjectFilter.owner`, run where an effect's `each` selector is read.
   */
  'ownerRef',
  /**
   * "Each creature that player controls" (CR 109.4, D-179): the engine's `ObjectFilter.controlledBy`, a player the filter names by reference,
   * run where an effect's `each` selector is read, and (Hylda group 3, D-499) in a `countOf` of an effect whose player is a target.
   */
  'controllerRef',
  /** "That was put there from the battlefield this turn" (CR 700.4, D-179): the engine's `ObjectFilter.putFromBattlefieldThisTurn`. */
  'putFromBattlefieldThisTurn',
  /** "That were put there from anywhere this turn" (CR 404.1, 400.7, Garna, the Bloodflame): the engine's `ObjectFilter.putIntoGraveyardThisTurn`. */
  'putIntoGraveyardThisTurn',
  /** "Controlled by a player who was dealt combat damage by three or more Pirates this turn" (CR 510.2, Ahoy Mateys group 7): the engine's `ObjectFilter.controllerDealtCombatDamageByAtLeast`. */
  'controllerDealtCombatDamageByAtLeast',
  /** "That was discarded or put there from a library this turn" (CR 701.9, 701.17, Ahoy Mateys deck): the engine's `ObjectFilter.discardedOrFromLibraryThisTurn`. */
  'discardedOrFromLibraryThisTurn',
  /** "That was put there from their library this turn" (CR 404.1, 701.17, Captain N'ghathrod): the engine's `ObjectFilter.putFromLibraryThisTurn`. */
  'putFromLibraryThisTurn',
  /** "That was milled this turn" (CR 701.17a, 404.1, Raul, Trouble Shooter): the engine's `ObjectFilter.milledThisTurn`. */
  'milledThisTurn',
  /** "Cards in your hand drawn this turn" (CR 121.1, 400.7, Sylvan Library): the engine's `ObjectFilter.drawnThisTurn`. */
  'drawnThisTurn',
  /** "That entered this turn" (CR 400.7, group 4 of the Vraska deck): the engine's `ObjectFilter.enteredThisTurn`. */
  'enteredThisTurn',
  /** "That didn't enter this turn" (CR 400.7, Let the Galaxy Burn): the engine's `ObjectFilter.notEnteredThisTurn`. */
  'notEnteredThisTurn',
  /** "That entered the battlefield under your control this turn" (CR 400.7, Shaile): the engine's `ObjectFilter.enteredUnderYourControl`. */
  'enteredUnderYourControl',
  /** "~ or a creature it's paired with" (CR 702.95b, Donna Noble): the engine's `ObjectFilter.selfOrPaired`. */
  'selfOrPaired',
  /** "A creature that was dealt damage this turn" (CR 120.3, Bitter Downfall): the engine's `ObjectFilter.dealtDamageThisTurn`. */
  'dealtDamageThisTurn',
  /** "A creature dealt damage by this creature this turn" (CR 120.3, Vampiric Dragon): the engine's `ObjectFilter.dealtDamageBySourceThisTurn`. */
  'dealtDamageBySourceThisTurn',
  /** "Dealt damage this turn by a Spider you controlled" (CR 120.3, 113.7a, Shelob, Child of Ungoliant): the engine's `ObjectFilter.dealtDamageThisTurnBy`. */
  'dealtDamageThisTurnBy',
  /** "A creature that was turned face up this turn" (CR 701.40b, Kaust): the engine's `ObjectFilter.turnedFaceUpThisTurn`. */
  'turnedFaceUpThisTurn',
  /** "Creatures that attacked this turn" (CR 508.1, Own the Day): the engine's `ObjectFilter.attackedThisTurn`. */
  'attackedThisTurn',
  /** "That didn't attack this turn" (CR 508.1, The Fifth Doctor): the engine's `ObjectFilter.notAttackedThisTurn`. */
  'notAttackedThisTurn',
  /** "Target creature that dealt damage to you this turn" (CR 120.3, Otherworldly Escort): the engine's `ObjectFilter.dealtDamageToYouThisTurn`. */
  'dealtDamageToYouThisTurn',
  /** "Target card exiled with this creature" (CR 607.2a, Lorehold group 2): the engine's `ObjectFilter.exiledWithSource`. */
  'exiledWithSource',
  /** "Target creature card exiled this way" (CR 603.12, 400.7j, Espers to Magicite): the engine's `ObjectFilter.exiledThisWay`. */
  'exiledThisWay',
  /** "With power less than or equal to the amassed Army's power" (CR 603.12, 701.47a, Grishnákh): the engine's `ObjectFilter.powerAtMostMoved`. */
  'powerAtMostMoved',
  /** "Creature put onto the battlefield with this Aura" (CR 400.7, 303.4, Animate Dead): the engine's `ObjectFilter.putWithSource`. */
  'putWithSource',
  /** "If it wasn't cast" (CR 601.2a, 603.4, Rapid Augmenter): the engine's `ObjectFilter.notCast`. */
  'notCast',
  /** "If you didn't cast it from your hand" (CR 601.2a, 603.4, Chainer, Nightmare Adept): the engine's `ObjectFilter.wasNotCastFromHand`. */
  'wasNotCastFromHand',
  /** "That creature" for what this permanent put onto the battlefield (CR 400.7, 603.10a, Animate Dead): the engine's `ObjectRef` `putWithThis`. */
  'putWithThis',
  /** "The Borg assimilated with this Saga" (CR 607.2a, 400.7): the engine's `ObjectRef` `assimilatedWithThis`. */
  'assimilatedWithThis',
  /** "All tokens created with it" (CR 607.2a, 400.7, Arcane Artisan): the engine's `ObjectRef` `createdWithThis`. */
  'createdWithThis',
  /** "All other tokens created with it" (CR 607.2a, 608.2c, Faerie Artisans): `createdWithThis` with `otherThanMoved`. */
  'createdWithThisOtherThanMoved',
  /** "Aura attached to it", "attached to enchanted creature", "attached to a creature" (CR 303.4, 301.5, 701.3, D-422): the engine's `ObjectFilter.attachedTo`. */
  'attachedTo',
  /** "An Equipment that was attached to ~" after ~ was sacrificed to pay a cost (Zack Fair, CR 113.7a): the engine's `AttachedTo` `sacrificedCost`. */
  'attachedToSacrificedCost',
  /** "Aura cards that were attached to it" when a permanent dies (Cass, Hand of Vengeance, CR 603.10a): the engine's `AttachedTo` `triggerSubject`. */
  'attachedToTriggerSubject',
  /** "Creatures that aren't enchanted" (CR 303.4, D-422): the engine's `ObjectFilter.enchanted`. */
  'enchanted',
  /** "Equipped creature", "creatures that are equipped" (CR 301.5, Limit Break deck group 1): the engine's `ObjectFilter.equipped`. */
  'equipped',
  /** "A creature that's enchanted or equipped", "if it was enchanted or equipped" (CR 303.4, 301.5, 603.10a, Dogmeat, Ever Loyal): the engine's `ObjectFilter.enchantedOrEquipped`. */
  'enchantedOrEquipped',
  /** "Creatures with a Communicator attached to them" (CR 301.5, 303.4, 701.3, Starfleet Communicator): the engine's `ObjectFilter.hasAttached`. */
  'hasAttached',
  /** "Enchanted by an Aura you control" (CR 303.4e, D-647): the engine's `ObjectFilter.enchantedByYou`. */
  'enchantedByYou',
  /** "With another Aura attached to it" (CR 303.4a, 702.5a, Daybreak Coronet): the engine's `ObjectFilter.enchantedByOther`. */
  'enchantedByOther',
  /** "You don't own" (`ObjectFilter.notOwnedByYou`): the object's owner is not the controller of the ability reading the filter. */
  'notOwnedByYou',
  /** "They don't own": the object's owner is not its own controller. */
  'notOwnedByController',
  /** "You own" (`ObjectFilter.ownedByYou`): the object's owner is the controller of the ability reading the filter. */
  'ownedByYou',
  /** "Enchanted creature" as the object another filter describes (CR 303.4b, D-422): the engine's `ObjectFilter.hostOfSource`. */
  'hostOfSource',
  /** "That shares a creature type with it" (CR 205.3m, 603.10a, D-261): the engine's `ObjectFilter.sharesCreatureTypeWith`. */
  'sharesCreatureTypeWith',
  /** "Except those that share a creature type with a creature that convoked ~" (CR 702.51c, 205.3m): `noTypeSharedWithConvokers`. */
  'noTypeSharedWithConvokers',
  /** "The first historic spell you cast each turn" (CR 700.6, 601.2i): `firstHistoricThisTurn`. */
  'firstHistoricThisTurn',
  /** Cut Short: `activatedThisTurn`. */
  'activatedThisTurn',
  /** "Each battle they protect" (CR 310.9): `protectedByOpponent`. */
  'protectedByOpponent',
  /** "Each other creature you control that shares a creature type with it" of an ability about its own source (CR 205.3m, Titan of Littjara): `ObjectFilter.sharesCreatureTypeWith: 'source'`. */
  'sharesCreatureTypeWithSource',
  /** "A creature card that shares a creature type with the sacrificed creature" (CR 205.3m, 701.21a, Descendants' Fury): `ObjectFilter.sharesCreatureTypeWith: 'sacrificed'`. */
  'sharesCreatureTypeWithSacrificed',
  /** "A creature card that shares a creature type with a creature you control" (CR 205.3m, Descendants' Path): `ObjectFilter.sharesCreatureTypeWith: 'controlled'`. */
  'sharesCreatureTypeWithControlled',
  /** "Each other attacking creature that shares a creature type with it" (CR 205.3m, 508.1, Shared Animosity): the engine's `ObjectFilter.otherThanTriggerSubject`. */
  'otherThanTriggerSubject',
  /** "You may sacrifice one of them" after a batch of combat damage (CR 603.2c, 701.21a, Descendants' Fury): the engine's `ChooseSelector.fromTriggerSources`. */
  'chooseFromTriggerSources',
  /** "A creature that dealt combat damage to you this turn" (CR 510.2, 701.21a, Witch-king of Angmar): the engine's `ChooseSelector.dealtCombatDamageToYou`. */
  'chooseDealtCombatDamageToYou',
  /** "A tenth of the creatures they control, rounded up" (CR 107.1a, 701.21a, Legate Lanius): the engine's `ChooseSelector.fractionOfOwn`. */
  'chooseFractionOfOwn',
  /** "Up to two basic land cards that share a land type" (CR 205.3i, 701.23, D-262): the engine's `search.sharedLandType`. */
  'sharedLandType',
  /** "Search your graveyard, hand, and/or library for a card named X" (CR 701.23a, 701.23b): the engine's `search.zones`. */
  'searchZones',
  /** "Any number of creature cards with total mana value 6 or less" (CR 701.23, 202.3): the engine's `search.totalManaValue`. */
  'searchTotalManaValue',
  /** "A creature card with mana value X or less, where X is 2 plus the sacrificed creature's mana value" (Eldritch Evolution, CR 107.3c, 202.3, 701.23): the engine's `search.filter.manaValueAtMost` of a `sum`. */
  'searchManaValueAmount',
  /** "Search your library for up to two basic land cards which have the same name as the chosen land" (Canoptek Wraith, CR 201.2, 701.23): the engine's `search.sameNameAs`. */
  'searchSameNameAs',
  /** "Any number of creature cards" (CR 701.23): the engine's `search.anyNumber`. */
  'searchAnyNumber',
  /** "If an opponent controls more lands than you, you may put that card onto the battlefield tapped. If you don't, put it into your hand" (CR 608.2d): the engine's `search.mayPut`. */
  'searchMayPut',
  /** "Put it into your hand or graveyard" (CR 608.2d, 701.23): the engine's `search.handOrGraveyard`. */
  'searchHandOrGraveyard',
  /** "If an opponent controls more lands than you, put it onto the battlefield tapped. Otherwise, put it into your hand" (CR 608.2c): the engine's `search.mayPut.mandatory`. */
  'searchMandatoryPut',
  /** "Put it onto the battlefield tapped if it's a land card. Otherwise, put it into your hand" (CR 608.2c): the engine's `search.mayPut.foundIs`. */
  'searchFoundIsPut',
  /** "If you would put one or more counters on a permanent or player, put twice that many ..." (CR 614.1a, 122.6a): the engine's `countersDouble.byYou` and `players`. */
  'countersDoubleYouPut',
  /** "If you didn't create a token this way, ..." after a payment (CR 118.3, 608.2c): the engine's `mayPay.otherwise`. */
  'mayPayOtherwise',
  /** "Put it onto the battlefield tapped under target player's control" after a search (CR 110.2a, Yavimaya Dryad): the engine's `search.controlledBy`. */
  'searchControlledBy',
  /** "Put both cards onto the battlefield under your control" after an exile (CR 603.6a): the engine's `search.withMoved`. */
  'searchWithMoved',
  /** "That targets a creature" (CR 115.1, 601.2c, D-206): the engine's `ObjectFilter.targetsObject`. */
  'targetsObject',
  /** "An ability from an artifact source" (CR 113.7a): the engine's `ObjectFilter.abilitySource`. */
  'abilitySource',
  /** "That targets a player" (CR 115.1, 601.2c): the engine's `ObjectFilter.targetsPlayer`. */
  'targetsPlayer',
  /** "That targets you" (Siren Stormtamer, CR 115.1, 601.2c): the engine's `ObjectFilter.targetsPlayer` of `'you'`. */
  'targetsYou',
  /** "That targets only this creature" (CR 115.9c, D-437): the engine's `ObjectFilter.targetsOnly`. */
  'targetsOnly',
  /** "That targets only a single permanent or player" (Radiant Performer, CR 115.9c): the engine's `ObjectFilter.targetsOnlyPermanentOrPlayer`. */
  'targetsOnlyPermanentOrPlayer',
  /** "Copy that spell or ability for each other permanent or player it could target" (Radiant Performer, CR 707.10e): the engine's `copySpell.forEachOtherTarget`. */
  'copyForEachOtherTarget',
  /** "This creature" as the object a filter describes, "that targets this creature" (D-437): the engine's `ObjectFilter.isSource`. */
  'isSource',
  /** "Copy that spell for each other creature you control that the spell could target", "that player copies" (CR 707.10, 707.10e, D-438): the engine's `copySpell.forEach` and `copier`. */
  'copyForEach',
  /** "The copy targets that token" (CR 707.10e, Frontline Heroism): the engine's `copySpell.newTarget`. */
  'copyNewTarget',
  /** "Choose any number of other creatures that spell could target and pay {2} for each of those creatures. If you do, for each of those creatures, copy that spell" (CR 707.10e, Feather, Radiant Arbiter): the engine's `copySpell.chooseAndPay`. */
  'copyChooseAndPay',
  /** "Each opponent may copy that spell and may choose new targets for the copy they control" (CR 101.4, 707.10, Tempt with Mayhem): the engine's `copySpell.copier` of 'chooser'. */
  'copyChooser',
  /** "Choose one of those permanents. Copy that spell. The copy targets the chosen permanent" (CR 707.10e, Exterminator Magmarch): the engine's `copySpell.chooseOne`. */
  'copyChooseOne',
  /** "Creatures named Leitmotif Composer" (CR 201.2, D-489, D-656): the engine's `ObjectFilter.named`, the name of the objects as they are now. */
  'named',
  /** "A card with a different name than that spell" (CR 201.2, Tibalt's Trickery): the engine's `ObjectFilter.differentNameFrom`. */
  'differentNameFrom',
  /** "Choose 1, 2, or 3 at random": the engine's `chooseNumber.atRandom`. */
  'chooseNumberAtRandom',
  /** "For each opponent, create two 3/3 tokens that attack that opponent this turn if able" (CR 111.2, 508.1d, D-652): the engine's `createToken.forEachOpponent`. */
  'tokensPerOpponent',
  /** "For each other attacking creature you control, create a token that's a copy of that Aura attached to that creature" (CR 303.4f, 111.2; Three Dog, Galaxy News DJ): the engine's `createToken.attachToEach`. */
  'tokenAttachToEach',
  /** "Until end of turn, you don't lose this mana as steps and phases end" (CR 500.5, 106.4, D-650): the engine's `staysUntilEndOfTurn` of a fixed `addMana` production. */
  'manaStays',
  /** "Until end of combat, you don't lose this mana as steps and phases end" (CR 702.189a, 500.5a): the engine's `staysUntilEndOfCombat` of a fixed `addMana` production. */
  'manaStaysThroughCombat',
  /** "For each 1 damage prevented this way, create a 2/1 Inkling creature token with flying" (CR 615.5, 615.6, 111.2): the engine's `preventDamage.perPrevented`. */
  'tokensPerPrevented',
  /** "Prevent that damage and put that many +1/+1 counters on it" (CR 615.5, 122.6): the engine's `preventDamage.countersPrevented`. */
  'countersPerPrevented',
  /** "You gain life equal to the damage prevented this way" (CR 615.5, 119.9, Chant of Vitu-Ghazi): the engine's `preventDamage.gainPrevented`. */
  'lifePerPrevented',
  /** "If damage is prevented this way, ~ deals that much damage to that source's controller" (CR 615.5) and "the next time a source would deal damage" (CR 615.8): the engine's `preventDamage.reflect` and `once`. */
  'damageReflected',
  /** "When damage is prevented this way, ~ deals that much damage to that source's controller and you draw that many cards" (CR 603.12, 615.5, New Way Forward): the engine's `preventDamage.whenPrevented`. */
  'damagePreventedTrigger',
  /** "A source of your choice" (CR 609.7a): the engine's `chooseObjects.damageSource`, a permanent or a spell on the stack. */
  'damageSourceChoice',
  /** "Target spell or ability with a single target" (CR 115.9a, D-181): the engine's `ObjectFilter.singleTarget`. */
  'singleTarget',
  /** "with one or more targets" on a cast trigger (D-574). */
  'targetCountAtLeast',
  /** "Spells you cast from anywhere other than your hand" (CR 601.2a, D-235): the engine's `ObjectFilter.notCastFromHand`. */
  'notCastFromHand',
  /** "A spell you cast from your hand" (CR 601.2a, D-638): the engine's `ObjectFilter.castFromHand`. */
  /** "A spell that wasn't cast from its owner's hand" (CR 601.2a, Wash Away): the engine's `ObjectFilter.notCastFromOwnersHand`. */
  'notCastFromOwnersHand',
  'castFromHand',
  /** "A spell cast from a graveyard" (CR 601.2a, issue 102): the engine's `ObjectFilter.castFromGraveyard`. */
  'castSpellFromGraveyard',
  /** "A spell cast from exile" (CR 601.2a, 406.1): the engine's `ObjectFilter.castFromExile`. */
  'castSpellFromExile',
  /** "A spell you cast from your library" (CR 601.2a, 401.1, Melek, Izzet Paragon): the engine's `ObjectFilter.castFromLibrary`. */
  'castSpellFromLibrary',
  /** "Spells you cast from your graveyard" (CR 601.2a, 404.1, Emet-Selch of the Third Seat): the engine's `ObjectFilter.castFromOwnGraveyard`. */
  'castFromOwnGraveyard',
  /** "Spells you cast" read from a spell on the stack (CR 601.2a, 707.10, Thryx, the Sudden Storm): the engine's `ObjectFilter.wasCast`. */
  'wasCast',
  /** "Spells you cast from your graveyard or from exile" (CR 601.2a, 404.1, 406.1, Doc Aurlock, Grizzled Genius): the engine's `ObjectFilter.castFromOwnGraveyardOrExile`. */
  'castFromOwnGraveyardOrExile',
  /** "A spell with {X} in its mana cost" (CR 107.3, 601.2i): the engine's `ObjectFilter.xInManaCost`. */
  'xInManaCost',
  /** "A modal spell" (CR 700.2, 601.2i, Riku of Many Paths): the engine's `ObjectFilter.modal`. */
  'modalSpell',
  /** "Your first spell with {X} in its mana cost each turn" (CR 601.2i): the engine's `ObjectFilter.firstXSpellThisTurn`. */
  'firstXSpellThisTurn',
  /** "The first spell you cast from exile each turn" (CR 601.2i, Wild-Magic Sorcerer): the engine's `ObjectFilter.firstCastFromExileThisTurn`. */
  'firstCastFromExileThisTurn',
  /** "The first spell you cast from anywhere other than your hand each turn" (CR 601.2i, The Twelfth Doctor). */
  'firstCastNotFromHandThisTurn',
  /** "A spell that mana from a Treasure was spent to cast" (CR 601.2h, Rain of Riches): the engine's `ObjectFilter.manaSpentFromSubtype`. */
  'manaSpentFromSubtype',
  /** "A spell using mana produced by ~" (CR 601.2h): the engine's `ObjectFilter.manaSpentFromSource`. */
  'manaSpentFromSource',
  /** "If it has madness" (CR 702.35a, Anje Falkenrath): the engine's `ObjectFilter.hasMadness`. */
  'hasMadness',
  /** "Foretold cards you own in exile" (CR 702.143c-d, Niko Defies Destiny): the engine's `ObjectFilter.foretold`. */
  'foretold',
  /** "A card with foretell" (CR 702.143a, Niko Defies Destiny): the engine's `ObjectFilter.hasForetell`. */
  'hasForetell',
  /** "A creature card with mutate" (CR 702.140a, Otrimi, the Ever-Playful): the engine's `ObjectFilter.hasMutate`. */
  'hasMutate',
  /** "A card with a cycling ability" (CR 702.29a, Rooting Moloch): the engine's `ObjectFilter.hasCycling`. */
  'hasCycling',
  /** "Creatures with no abilities" (CR 113.12, Ruxa, Patient Professor): the engine's `ObjectFilter.noAbilities`. */
  'noAbilities',
  /** "Artifacts without mana abilities" (CR 605.1, Midnight Arsonist): the engine's `ObjectFilter.noManaAbilities`. */
  'noManaAbilities',
  /** "An artifact card with a mana ability" (CR 605.1, Moonsilver Key): the engine's `ObjectFilter.hasManaAbility`. */
  'hasManaAbility',
  /** "A creature that has an activated ability with {T} in its cost" (CR 602.1a, Magewright's Stone): the engine's `ObjectFilter.hasTapAbility`. */
  'hasTapAbility',
  /** "The first spell you cast each turn that mana from a Treasure was spent to cast" (CR 601.2i, Rain of Riches): the engine's `ObjectFilter.firstManaSpentFromSubtypeThisTurn`. */
  'firstManaSpentFromSubtypeThisTurn',
  /** "The second spell you cast each turn" (CR 601.2i, Alisaie Leveilleur): the engine's `ObjectFilter.nthSpellThisTurn`. */
  'nthSpellThisTurn',
  /** "The first artifact spell you cast each turn" (CR 601.2i, Artifact Class): the engine's `ObjectFilter.firstOfTypeThisTurn`. */
  'firstOfTypeThisTurn',
  'triggerSubject',
  'triggerActor',
  'bound',
  /** The chosen type/color selectors (D-100, D-566), including the inverse chosen-type filter. */
  'chosenType',
  'notChosenType',
  'chosenColor',
  /** "With mana value, power, or toughness equal to the chosen number" (Talion): `ObjectFilter.statIsChosenNumber`. */
  'statIsChosenNumber',
  'chosenPlaneswalkerType',
  /** "Creatures controlled by players who chose war" (CR 607.2d, Archangel of Strife): the engine's `ObjectFilter.controllerChose` and the per-player choice. */
  'controllerChose',
  /** "Spells you cast of the chosen type" (CR 205.2a, 607.2d, Cloud Key): the engine's `ObjectFilter.chosenCardType`, and a choice among some card types. */
  'chosenCardType',
  /** "A card with the chosen name" (CR 201.4, 608.2d, Predict, Conundrum Sphinx): the engine's `ObjectFilter.chosenName`. */
  'chosenName',
  /** "Each player chooses a creature type" (CR 101.4, Harsh Mercy): the engine's `chooseCreatureType.players`. */
  'chooseCreatureTypePlayers',
  /** "Choose a nonbasic land type" (CR 205.3i, 608.2d, March from Velis Vel): the engine's `chooseCreatureType.landType`. */
  'chooseLandType',
  /** "Choose a permanent type" (CR 110.4, 608.2d, Creeping Renaissance): the engine's `chooseCreatureType.permanentType`. */
  'choosePermanentType',
  /** "The basic land type of your choice" (CR 305.7, 608.2d, Tideshaper Mystic): the engine's `chooseCreatureType.basicLandType` and `setTypes.chosenBasicLandType`. */
  'chooseBasicLandType',
  /** "That player chooses an attacking creature" (CR 608.2d, Mirkwood Trapper): the engine's `chooseObjects.chooser`. */
  'chooseObjectsChooser',
  /** "Put a flying counter on any creature you control" for each of several keywords (CR 608.2d, Kathril, Aspect Warper): the engine's `chooseObjects.automatic`, which asks nothing when the controller has no more creatures than the one to choose. */
  'chooseObjectsAutomatic',
  /** "Choose any number of artifact tokens and/or creature tokens you control with different names" (CR 201.2, 608.2d, Battle for Bretagard): the engine's `chooseObjects.differentNames`. */
  'chooseObjectsDifferentNames',
  /** "Choose any number of creatures with different powers" (CR 208.1, 608.2d, Sigarda's Vanguard) and "choose a creature with that power" for each different power (Celestial Judgment): the engine's `chooseObjects.differentPowers`. */
  'chooseObjectsDifferentPowers',
  /** "Choose a creature at random" (CR 701.13, 608.2d, The Nipton Lottery): the engine's `chooseObjects.atRandom`. */
  'chooseObjectsAtRandom',
  /** "You may have any number of them phase out" (CR 608.2d, Change of Plans): the engine's `chooseObjects.fromTarget`, a choice among the objects a target slot named. */
  'chooseObjectsFromTarget',
  /** "Each player secretly votes for up to one creature" (CR 701.38a, Vault 11: Voter's Dilemma): the engine's `voteFor.upToOne`, a voter may vote for none. */
  'voteUpToOne',
  /** "Choose one of them at random and copy it" (Mysterious Stranger, CR 707.12, 608.2d): `copyCardAndCast` with `atRandom`. */
  'copyCardAtRandom',
  /** "Defending player" (CR 508.5, Annihilator): the engine's `PlayerSelector` `defendingPlayer`. */
  'defendingPlayer',
  /** "The player to your right" (Hithlain Rope): the engine's `PlayerSelector` `playerToYourRight`. */
  'playerToYourRight',
  /** "That player" after "Choose a player with the most life" (The Black Gate): the engine's `PlayerSelector` `chosenPlayer`. */
  'chosenPlayer',
  /** "The chosen player" of "As this creature enters, choose a player" (Stuffy Doll, CR 614.12a, 607.2d): the engine's `PlayerSelector` `enteredChosenPlayer`. */
  'enteredChosenPlayer',
  /** "The other chosen player" of "As this creature enters, choose two players" (Sower of Discord, CR 614.12a, 607.2d): the engine's `PlayerSelector` `otherEnteredChosenPlayer`. */
  'otherEnteredChosenPlayer',
  /** "Enchanted player" of an Aura that enchants a player (Fraying Sanity, CR 303.4m): the engine's `PlayerSelector` `enchantedPlayer`. */
  'enchantedPlayer',
  /** "Return it" for the card the source became in another zone (CR 400.7, Persist): the engine's `thisCard`. */
  'thisCard',
  /** "That card" of a trigger about a permanent that went to a graveyard (CR 400.7, D-230): the engine's `triggerCard`. */
  'triggerCard',
  /** "Those creatures" of a combat damage batch trigger (CR 603.2c, issue 81): the engine's `triggerSources`. */
  'triggerSources',
  /** "Them" of a trigger about cards put into a graveyard together (CR 603.2c, Hedge Shredder): the engine's `triggerCards`. */
  'triggerCards',
  /** "That creature" of a trigger about combat damage dealt to a creature (CR 510.2, 603.2, Phage the Untouchable): the engine's `triggerDamagedObject`. */
  'triggerDamagedObject',
  /** "Those creatures" of an attack batch trigger (CR 508.1, 603.2, Champions from Beyond): the engine's `triggerAttackers`. */
  'triggerAttackers',
  /** "Each creature that convoked this spell" (CR 702.51a, Lethal Scheme): the engine's `convokers`. */
  'convokers',
  /** "Mana value X or less, where X is this creature's power" (CR 202.3, D-230): the engine's `ObjectFilter.manaValueAtMost`. */
  'manaValueAtMost',
  /** "With mana value equal to that spell's mana value" (CR 202.3, 603.3d): the engine's `ObjectFilter.manaValueExact`, the limit of `manaValueAtMost` as an exact value. */
  'manaValueExact',
  /** "A spell with lesser mana value" (CR 202.3, issue 100): the engine's `ObjectFilter.manaValueBelow`. */
  'manaValueBelow',
  /** "With mana value greater than ..." (CR 202.3): the engine's `ObjectFilter.manaValueAbove`. */
  'manaValueAbove',
  /** "That shares a card type with it" (CR 205.2a, issue 100): the engine's `ObjectFilter.sharesCardTypeWith`. */
  'sharesCardTypeWith',
  /** "A card that shares a color with a legendary creature you control" (CR 105.1, 109.4, Ringsight): the engine's `ObjectFilter.sharesColorWith`. */
  'sharesColorWith',
  /** "Power 4 or greater", "toughness 2 or less", "mana value 3" (D-111): the engine's `ObjectFilter` `power`, `toughness`, `manaValue`. */
  'power',
  'toughness',
  'manaValue',
  /** "Equipped creature", "enchanted creature" as a trigger's subject (D-111): the engine's `TriggerSubject` `attached`. */
  'attached',
  /** "Attacking creature" (CR 506.4, D-120): the engine's `ObjectFilter.attacking`. */
  'attacking',
  /** "Nonattacking creatures" (CR 508.1k, D-573): the engine's `ObjectFilter.notAttacking`. */
  'notAttacking',
  /** "Blocking creatures" (CR 509.1g): the engine's `ObjectFilter.blocking`. */
  'blocking',
  /** "Creature blocking equipped creature" (Plasma Caster, CR 509.1g, 301.5): the engine's `ObjectFilter.blockingAttached`. */
  'blockingAttached',
  /** "Target creature it's blocking" (Serene Master, CR 509.1g): the engine's `ObjectFilter.blockedBySource`. */
  'blockedBySource',
  /** "Unblocked attackers" (Ninjutsu, CR 509.1h unverified): the engine's `ObjectFilter.unblocked`. */
  'unblocked',
  /** "With power less than this creature's power" (CR 702.134a, D-120): the engine's `ObjectFilter.powerLessThanSource`. */
  'powerLessThanSource',
  /** "With power less than or equal to ~'s power" (The Master, Mesmerist, CR 208.1): the engine's `ObjectFilter.powerAtMostSource`. */
  'powerAtMostSource',
  /** "Creatures with a name chosen for ~" (Day of the Moon, CR 607.2d): the engine's `ObjectFilter.nameChosenBySource`. */
  'nameChosenBySource',
  /** "That creature has greater power than this creature" (Conformer Shuriken, CR 208.1): the engine's `ObjectFilter.powerGreaterThanSource`. */
  'powerGreaterThanSource',
  /** "Creatures the monarch controls" (CR 725.1): the engine's `ObjectFilter.controller` 'monarch'. */
  'monarchController',
  /** "Cards in the chosen player's graveyard" (CR 607.2d, Sewer Nemesis): the engine's `ObjectFilter.controller` 'chosenPlayer'. */
  'chosenPlayerController',
  /** "Creatures enchanted player controls" (CR 303.4m, Curse of Conformity): the engine's `ObjectFilter.controller` 'enchantedPlayer'. */
  'enchantedPlayerController',
  /** "Whenever the chosen player casts a spell" (CR 607.2d, 603.2): the engine's `castSpell` trigger with `by: 'chosenPlayer'`. */
  'castByChosenPlayer',
  /** "Secretly choose an opponent" (Stalking Leonin): the engine's `choosePlayer` with `secret`, kept hidden on the permanent until revealed. */
  'choosePlayerSecret',
  /** "Can't be blocked this turn except by Spirits" (CR 509.1b, 611.2a): the engine's `restrict.blockers`. */
  'restrictBlockers',
  /** "With power greater than its base power" (CR 208.4b, D-431): the engine's `ObjectFilter.powerAboveBase`. */
  'powerAboveBase',
  /** "With toughness greater than its power" (CR 208.1, Ghalta the Immovable): the engine's `ObjectFilter.toughnessAbovePower`. */
  'toughnessAbovePower',
  /** "If its power was different from its base power" (CR 208.4b, Jason Bright): the engine's `ObjectFilter.powerDiffersFromBase`. */
  'powerDiffersFromBase',
  /** "With base power 0" (CR 208.4b): the engine's `ObjectFilter.basePowerIs`. */
  'basePowerIs',
  /** "With base power and toughness 2/2" (CR 208.4b): the engine's `ObjectFilter.baseToughnessIs`. */
  'baseToughnessIs',
  /** "With base power or toughness 1" (CR 208.4b): the engine's `ObjectFilter.basePowerOrToughnessIs`. */
  'basePowerOrToughnessIs',
  /** "Each with base power or toughness 1 or less" (CR 208.4b): the engine's `ObjectFilter.basePowerOrToughnessAtMost`. */
  'basePowerOrToughnessAtMost',
  /** "With power greater than target creature's power" (CR 208.1, 608.2c): the engine's `ObjectFilter.powerGreaterThan`. */
  'powerGreaterThan',
  /** "Choose another attacking creature with lesser power" (CR 208.1, 608.2c): the engine's `ObjectFilter.powerLessThan`. */
  'powerLessThan',
  /** "Each creature with toughness X or less, where X is the number of Islands you control" (CR 208.1, 107.3c, 608.2c): the engine's `ObjectFilter.toughnessAtMost`. */
  'toughnessAtMost',
  /** "With power greater than or equal to the chosen number" (CR 208.1, 608.2c, Expel the Interlopers): the engine's `ObjectFilter.powerAtLeastChosenNumber`. */
  'powerAtLeastChosenNumber',
  /** "With power greater than or equal to that result" (CR 208.1, 706.3, Valiant Endeavor): the engine's `ObjectFilter.powerAtLeastDieResult`. */
  'powerAtLeastDieResult',
  /** "With power greater (or less) than the number of cards in your hand" (CR 208.1, 402.1, 608.2c): the engine's `ObjectFilter.powerComparedToHandSize`. */
  'powerComparedToHandSize',
  /** "Unless it's colorless or it's only the color its controller chose" (CR 105.2, 101.4, 608.2d, Selective Obliteration): the engine's `ObjectFilter.notColorlessNorOnlyChosenColor`. */
  'notColorlessNorOnlyChosenColor',
  /** "All other cards with the same name as that card" (CR 201.2, 608.2c): the engine's `ObjectFilter.sameNameAs`. */
  'sameNameAs',
  /** "Other creatures with the same name as this creature" (CR 201.2): the engine's `ObjectFilter.sameNameAsSource`, in the subject of a static ability. */
  'sameNameAsSource',
  /** "With the same name as the exiled card" (CR 201.2, 607.2a): the engine's `ObjectFilter.sameNameAsLinkedExile`. */
  'sameNameAsLinkedExile',
  /** "Target permanent and all tokens ... with the same name as that permanent" (CR 608.2c): the engine's `each.plus`. */
  'eachPlus',
  /** "Target creature and each other creature that shares a color with it" (radiance, CR 105.1): the engine's `each.sharingColorWith`. */
  'eachSharingColor',
  /** "... shares a creature type with it" (CR 205.3m): the engine's `each.sharingCreatureTypeWith`. */
  'eachSharingCreatureType',
  /** "Creatures attacking you" (CR 508.1b, D-131): the engine's `ObjectFilter.attackingYou`. */
  'attackingYou',
  /** "Creatures attacking your opponents and/or planeswalkers they control" (D-218): the engine's `ObjectFilter.attackingOpponents`. */
  'attackingOpponents',
  /** "Creature that's attacking that player" of a trigger about one attacked player (CR 508.6, Echoing Assault): the engine's `ObjectFilter.attackingOpponents: 'triggerAttacked'`. */
  'attackingTriggerAttacked',
  /** "Attacking or blocking creatures" (CR 506.4, 509.1g, D-229): the engine's `ObjectFilter.attackingOrBlocking`. */
  'attackingOrBlocking',
  /** "Creatures attacking the last chosen player" (CR 508.1b, 607.2d, Triarch Stalker): the engine's `ObjectFilter.attackingChosenPlayer`. */
  'attackingChosenPlayer',
  /** "You and target opponent each ...": several players in one selector (D-131), the engine's `PlayerSelector` `all`. */
  'all',
  /** "Target creature you control deals damage equal to its power to ..." (D-131): the engine's `dealDamage.from`. */
  'damageSource',
  /** "Creature token", "nontoken creature" (CR 111.1, D-133): the engine's `ObjectFilter.token` (`true` and `false`). */
  'token',
  'nontoken',
  /** "Non-Zombie creature" (CR 205.3d, D-133): the engine's `ObjectFilter.notSubtypes`. */
  'notSubtypes',
  /** "Outlaw creature", "non-outlaw creature" (CR 700.12): the engine's `ObjectFilter.outlaw`. */
  'outlaw',
  /** "Colorless creature" (CR 105.2c, D-133): the engine's `ObjectFilter.colorless`. */
  'colorless',
  /** "Nonblack creature" (CR 105.2): the engine's `ObjectFilter.notColors`. */
  'notColors',
  /** "Creature with flying", "creature without flying" (CR 702, D-133): the engine's `ObjectFilter.keywords` and `notKeywords`. */
  'keywords',
  /** "That player", "that creature's controller" in a trigger's effect (D-133): the engine's `PlayerSelector` `triggerPlayer`. */
  'triggerPlayer',
  /** "The sacrificed creature's power" (D-133): the engine's `ObjectRef` `sacrificedCost`. */
  'sacrificedCost',
  /** "Return that card to the battlefield under its owner's control" after a cost that sacrificed a permanent (CR 400.7j, The Guardian of Forever): the engine's `ObjectRef` `sacrificedCostCard`. */
  'sacrificedCostCard',
  /** "Damage equal to the discarded card's mana value" (CR 602.2b, 701.9a, Mercurial Chemister): the engine's `ObjectRef` `discardedCost`. */
  'discardedCost',
  /** "That creature's power" after the ability sacrificed it (CR 603.12, 608.2h, D-177): the engine's `ObjectRef` `sacrificed`. */
  'sacrificed',
  /** "Put a number of +1/+1 counters on each creature equal to that creature's toughness" (CR 608.2c, Canopy Gargantuan): the engine's `ObjectRef` `eachObject` and `addCounters.perObject`. */
  'eachObject',
  /** "Each creature with one or more votes" (CR 701.38a, Trap the Trespassers): the engine's `ObjectRef` `votedObjects`. */
  'votedObjects',
  /** "Exile each permanent with the most votes or tied for most votes" (CR 701.38a, Council's Judgment): the engine's `ObjectRef` `mostVotedObjects`. */
  'mostVotedObjects',
  /** "Each player who received no votes" (CR 701.38a, Círdan the Shipwright): the engine's `eachPlayerWithoutVotes`. */
  'eachPlayerWithoutVotes',
  /** "Each opponent who voted for a choice you voted for" (CR 701.38a, Erestor of the Council): the engine's `eachOpponentWhoVoted`. */
  'eachOpponentWhoVoted',
  /** "For each player who chose fame" (CR 101.4, Seize the Spotlight): the engine's `eachPlayerWhoChose`. */
  'eachPlayerWhoChose',
  /** The players by the numbers of `secretNumbers` (Wheel of Misfortune): the engine's `eachPlayerByNumber`. */
  'eachPlayerByNumber',
  /** "Put a +1/+1 counter on your Ring-bearer" (CR 701.54e, Galadriel, Elven-Queen): the engine's `ObjectRef` `ringBearer`. */
  'ringBearer',
  /** "Other creatures have \"... fight [this card].\"" (CR 113.6, 613.1f, Grothama, All-Devouring): the engine's `ObjectRef` `granter`. */
  'granter',
  /** "...It gains \"When this token deals combat damage to a player, sacrifice it and return the exiled card to the battlefield tapped.\"" (CR 400.7, 608.2c, Timothar, Baron of Bats): the engine's `ObjectRef` `exiledThisResolution`. */
  'exiledThisResolution',
  /** "Nonbasic land" (CR 205.4, D-135): the engine's `ObjectFilter.notSupertypes`. */
  'notSupertypes',
  /** "Sacrifice any number of other permanents" (D-135): the engine's `ChooseSelector.anyNumber`. */
  'anyNumber',
  /** "Untap up to three lands" (D-216): the engine's `ChooseSelector.upTo`. */
  'upTo',
  /** "Sacrifice one or more Treasures" (D-187): the engine's `ChooseSelector.atLeastOne`, with `anyNumber`. */
  'atLeastOne',
  /** "Up to that many target creatures" after a sacrifice (CR 603.12, D-187): the engine's `TargetSpec.upToThatMany`. */
  'upToThatMany',
  /** "Up to X target nonland permanents" where X is the cards looked at while scrying (CR 603.3d, 701.22, D-513): the engine's `TargetSpec.upToTriggerAmount`. */
  'upToTriggerAmount',
  /** "Up to X target Zombie cards ..., where X is the number of opponents you have" (CR 107.3c, 603.3d): the engine's `TargetSpec.upToAmount`, read as the ability triggers. */
  'upToAmount',
  /** "For each opponent who has three or more poison counters as you cast this spell, ... up to one target creature card from that player's graveyard" (CR 122.1, 115.1): the engine's `TargetSpec.opponentsWithPoisonAtLeast`. */
  'opponentsWithPoison',
  /** "X target creature cards" (CR 601.2b, 601.2c, D-386): the engine's `TargetSpec.countX`, as many targets as the X announced. */
  'countX',
  /** "Each of up to X targets" (Crackle with Power, CR 115.1, 601.2b-c): the engine's `TargetSpec.countX` with `what` `anyTarget`, up to (`min` 0) or exactly as many targets of any kind as the X announced. */
  'countXAnyTarget',
  /** "Choose any target, then choose another target for each time this spell was kicked" (Comet Storm, CR 702.33c, 601.2b-c): the engine's `TargetSpec.countKicks`, one target plus one for each time the Multikicker cost was paid. */
  'countKicks',
  /** "Any number of target tapped creatures with different controllers" (CR 115.1, 601.2c, Hylda group 3): the engine's `TargetSpec.differentControllers`. */
  'differentControllers',
  /** "Any number of target creature cards that each have a different mana value X or less" (CR 115.1, 601.2c, Agadeem's Awakening): the engine's `TargetSpec.differentManaValues`. */
  'differentManaValues',
  /** "Up to two target cards from a single graveyard" (CR 115.1, 404.1, Waste Management): the engine's `TargetSpec.singleGraveyard`, every target is in the graveyard of one player. */
  'singleGraveyard',
  /** "For each player, choose target nonland permanent that player controls" (CR 115.1, 601.2c, Guff Rewrites History): the engine's `TargetSpec.everyController`, a target for each player who has a legal one. */
  'everyController',
  /** "Any number of target creature cards with total power 10 or less" (CR 115.1, 208.1, Reunion of the House): the engine's `TargetSpec.totalPowerAtMost`. */
  'totalPowerAtMost',
  /** "Any number of target artifacts and/or enchantments with total mana value X or less" (CR 115.1, 202.3, Rampaging Yao Guai): the engine's `TargetSpec.totalManaValueAtMost`. */
  'totalManaValueAtMost',
  /** "Any number of target creatures with equal toughness" (CR 115.1, 601.2c, 608.2b, V.A.T.S.): the engine's `TargetSpec.equalToughness`. */
  'equalToughness',
  /** "Two target creatures you control that share a creature type" (CR 115.1, 601.2c, 205.3m, Secret Tunnel): the engine's `TargetSpec.shareCreatureType`. */
  'shareCreatureType',
  /** "Target player shuffles up to three target cards from their graveyard into their library" (CR 115.1, 608.2b): the engine's `TargetSpec.ownedByTarget`. */
  'ownedByTarget',
  /** "Another target creature that player controls" (CR 115.1, 109.4, Breaking of the Fellowship): the engine's `TargetSpec.sameControllerAs`. */
  'sameControllerAs',
  /** "Target nonland permanent of that player's choice" (CR 603.3d, Bladegriff Prototype): the engine's `TargetSpec.chosenBy`. */
  'targetChosenBy',
  /** "Target player who controls more creatures than they do and is their opponent" (Oath of Druids, CR 102.2, 115.1): the engine's `opponentOfTriggerPlayer` and `moreThanTriggerPlayer`. */
  'targetOpponentOfTriggerPlayer',
  /** "Target opponent chosen at random from among your opponents" (CR 115.1, 603.3d, Explosion of Riches): the engine's `TargetSpec.random`, a slot the generator fills as the ability goes on the stack. */
  'targetRandom',
  /** "A creature with the greatest power among creatures they control" (D-135): the engine's `ChooseSelector.greatest`. */
  'greatest',
  /** "A creature with the least power among creatures they control" (CR 701.21a): the engine's `ChooseSelector.least`. */
  'least',
  /** "The chosen player" of a gift (CR 702.174a, D-135): the engine's `PlayerSelector` `giftRecipient`. */
  'giftRecipient',
  /** "Each player who discarded a card this way" (CR 701.9, D-210): the engine's `PlayerSelector` `discardedThisWay`. */
  'discardedThisWay',
  /** "Each player dealt damage this way" (Chandra, Fire of Kaladesh, CR 120.3, 608.2c): the engine's `PlayerSelector` `damagedThisWay`. */
  'damagedThisWay',
  /** "Each player who discarded a card with the greatest mana value among cards discarded this way" (Scythe Specter, CR 202.3): the engine's `PlayerSelector` `discardedThisWay` with `greatest`. */
  'discardedThisWayGreatest',
  /** "Each player who can't" after a sacrifice (CR 701.21a, Plaguecrafter): the engine's `PlayerSelector` `couldntSacrificeThisWay`. */
  'couldntSacrificeThisWay',
  /** "Each opponent who can't" after a discard (CR 701.9, 609.3, Entropic Battlecruiser): the engine's `PlayerSelector` `couldntDiscardThisWay`. */
  'couldntDiscardThisWay',
  /** "Each opponent who discarded a card that shares a card type with the card you discarded" (CR 205.2a, Creeping Dread): the engine's `PlayerSelector` `discardedThisWay` with `sharesTypeWithYours`. */
  'discardedThisWaySharesType',
  /** "Each player who sacrificed a creature this way" (CR 701.21a, Infernal Offering): the engine's `PlayerSelector` `sacrificedThisWay`. */
  'sacrificedThisWay',
  /** "Each player who drew a card this way", "each player who searched a library this way" (CR 121.1, 701.23): the engine's `PlayerSelector` `actedThisWay`. */
  'actedThisWay',
  /** "If a player does" after each player may put counters on a creature they control (CR 608.2c, 122.6): the engine's `PlayerSelector` `putCountersThisWay`. */
  'putCountersThisWay',
  /** "Each player who can't discards a card" (CR 701.9, 101.4): all the cards chosen are discarded at once, the engine's `discard.together`. */
  'discardTogether',
  /** "Discard up to two cards" (CR 701.9, 107.1c, Cathartic Pyre): the player chooses none to N, the engine's `discard.upTo`. */
  'discardUpTo',
  /** "Reveals their hand and discards all cards of that color" (CR 701.20a, 701.9): the engine's `discard.revealsHand` with `cards`. */
  'discardRevealsHand',
  /** "That hasn't been chosen this way" (CR 608.2c): the engine's `chooseObjects.unchosen`. */
  'chooseObjectsUnchosen',
  /** "Permanents that are two or more colors", "monocolored" (CR 105.2, D-139): the engine's `ObjectFilter.colorCount`. */
  'colorCount',
  /** "Each creature with an odd power" (Zimone's Hypothesis): the engine's `ObjectFilter.powerParity`. */
  'powerParity',
  /** "Creatures with mana value of that quality" (Twins of Discord, issue 115, CR 202.3): the engine's `ObjectFilter.manaValueParity`. */
  'manaValueParity',
  /** "An artifact card with mana cost {0} or {1}" (Urza's Saga, CR 202.1, 107.4a): the engine's `ObjectFilter.manaCostOneOf`. */
  'manaCostOneOf',
  /** "With mana value X" (CR 202.3, D-139): the engine's `ObjectFilter.manaValueX`. */
  'manaValueX',
  /** "With mana value X" in the reflexive ability of "you may pay {X}" (CR 107.3f, 603.12): the engine's `ObjectFilter.manaValueTriggerAmount`. */
  'manaValueTriggerAmount',
  /** "Shares a color with the mana that land produced" (C.A.M.P., CR 106.12): the engine's `ObjectFilter.sharesColorWithTriggerMana`. */
  'sharesColorWithTriggerMana',
  /** "With power equal to the amount of {E} paid this way" (CR 107.3f, 208.1, 608.2c, issue 114): the engine's `ObjectFilter.powerX`, the X of the resolving spell or ability. */
  'powerX',
  /** "With power X or less" of a target (Aryel, CR 107.3a, 208.1): the engine's `ObjectFilter.powerAtMostX`. */
  'powerAtMostX',
  /** "Whose controller was dealt combat damage by this creature this turn" (CR 510.2, D-139): the engine's `ObjectFilter.controllerDealtDamageBySource`. */
  'controllerDamagedBySource',
  /** "Deals X damage to the player or planeswalker it's attacking" (CR 508.1b, D-139): the engine's `dealDamage.to` `attackedBy`. */
  'attackedBy',
  /** "Deals 2 damage to that permanent or player" (CR 120.2, 603.2, Ghyrson Starn): the engine's `dealDamage.to` `triggerDamagedRecipient`. */
  'triggerDamagedRecipient',
  /** "A creature with a counter on it" (CR 122.1, D-145): the engine's `ObjectFilter.hasCounter`. */
  'hasCounter',
  /** "That land had a nonbasic land type" (CR 205.3i, 305.6): the engine's `ObjectFilter.nonbasicLandType`. */
  'nonbasicLandType',
  /** "A creature without a counter on it" (CR 122.1): the engine's `ObjectFilter.noCounter`. */
  'noCounter',
  /** "Three or more +1/+1 counters on it" (CR 122.1, Hadana's Climb): the engine's `ObjectFilter.countersAtLeast`. */
  'countersAtLeast',
  /** "Another target permanent card" besides the card the creature that died became (CR 400.7, 603.10a, 109.1): the engine's `ObjectFilter.notTriggerCard`. */
  'notTriggerCard',
  /** "Each Aura and Equipment attached to this creature other than [the Aura that gave the ability]" (CR 113.6, 613.1f, Animal Friend): the engine's `ObjectFilter.notGranter`. */
  'notGranter',
  /** "Target commander" (CR 903.3, D-145): the engine's `ObjectFilter.commander`. */
  'commander',
  /** "Each noncommander creature" (CR 903.3, Subjugate the Hobbits): the engine's `ObjectFilter.notCommander`. */
  'notCommander',
  /** "Modified creature" (CR 700.9, D-416): the engine's `ObjectFilter.modified`. */
  'modified',
  /** "A goaded creature" (CR 701.15b): the engine's `ObjectFilter.goaded`. */
  'goaded',
  /** "A suspected creature" (CR 701.60a): the engine's `ObjectFilter.suspected`. */
  'suspected',
  /** "Goaded and/or suspected creatures" (CR 701.15b, 701.60a): the engine's `ObjectFilter.goadedOrSuspected`. */
  'goadedOrSuspected',
  /** "A face-down permanent", "a face-up creature" (CR 708.2): the engine's `ObjectFilter.facing`. */
  'faceDown',
] as const;
export type SelectorKind = (typeof SELECTOR_KINDS)[number];

export const CONDITION_KINDS = [
  /** "If that creature dies this way" (CR 700.4, 608.2h, Saw in Half): the engine's `diedThisWay`. */
  'diedThisWay',
  /** "You control two or more basic lands" (CR 614.12): the engine's `controlsAtLeast`. */
  'controlsAtLeast',
  /** "You have two or more opponents": the engine's `opponentsAtLeast`. */
  'opponentsAtLeast',
  /** "Two or more players have lost the game" (CR 104.3, Hot Pursuit): the engine's `playersLostAtLeast`. */
  'playersLostAtLeast',
  /** "An opponent has three or more poison counters" (D-601). */
  'opponentPoisonAtLeast',
  /** "An opponent has no cards in hand" (CR 402.1, Guul Draz Specter): the engine's `opponentCardsInHand`. */
  'opponentCardsInHand',
  /** "If this spell was kicked", "if it was kicked" (CR 702.33d): the engine's `kicked`. */
  'kicked',
  /** "If you cast this spell during your main phase" (issue 244): the engine's `castInOwnMainPhase`. */
  'castInOwnMainPhase',
  /** "If X is 5 or more" (issue 233, CR 107.3a): the engine's `xAtLeast`. */
  'xAtLeast',
  /** "If a replicate cost was paid for it" (CR 702.56a): the engine's `replicated`. */
  'replicated',
  /** "If a casualty cost was paid for it" (CR 702.153a): the engine's `casualtyPaid`. */
  'casualtyPaid',
  /** "If its conspire cost was paid" (CR 702.78a): the engine's `conspirePaid`. */
  'conspirePaid',
  /** "If this spell's additional cost was paid" (CR 118.8, 701.68a): the engine's `additionalCostPaid`. */
  'additionalCostPaid',
  'revealedOrControlledAsCast',
  /** "If you sacrificed one or more creatures to cast it" (CR 118.8, D-491): the engine's `sacrificedAsCost`. */
  'sacrificedAsCost',
  /** "If this creature's emerge cost was paid" (CR 702.119a): the engine's `emergeCostPaid`. */
  'emergeCostPaid',
  /** "If you control a commander" (CR 903.3d): the engine's `controlCommander`. */
  'controlCommander',
  /** "If it had no -1/-1 counters on it" (CR 702.79a, as `not` of this): the engine's `sourceHasCounter`. */
  'sourceHasCounter',
  'sourceHasAnyCounter',
  /** "That creature's power or toughness is greater than this creature's" (CR 702.100a, D-120): the engine's `subjectGreaterPt`. */
  'subjectGreaterPt',
  /** "If that player controls more lands than you" (CR 603.4, D-229): the engine's `subjectControllerHasMore`. */
  'subjectControllerHasMore',
  /** "Draw a card if you control that creature" (CR 603.10a, 608.2h): the engine's `subjectControlledByYou`. */
  'subjectControlledByYou',
  /** "If that creature had to attack this combat" (CR 508.1d, 701.15b, Firkraag): the engine's `subjectHadToAttack`. */
  'subjectHadToAttack',
  /** "If it enlisted a creature this combat" (CR 702.154c, Aradesh): the engine's `subjectEnlisted`. */
  'subjectEnlisted',
  /** "If that creature was a Horror" (CR 603.4, 603.10a, 113.7a): the engine's `subjectMatches`. */
  'subjectMatches',
  /** "If its toughness was less than 1" (CR 603.10a, 113.7a): the engine's `subjectStat`. */
  'subjectStat',
  /** "If its power is greater than each other creature's power" (CR 603.10a, 208.1, Selvala): the engine's `subjectGreaterThanEach`. */
  'subjectGreaterThanEach',
  /** "If you put a counter on a creature this turn" (CR 122.6, 603.4): the engine's `putCountersThisTurn`. */
  'putCountersThisTurn',
  /** "If a counter was put on ~ this turn" (CR 122.6, 603.4): the engine's `counterPutOnThisThisTurn`. */
  'counterPutOnThisThisTurn',
  /** "If its power is less than ~'s power" (CR 208.1, 608.2c): the engine's `subjectPowerLessThanThis`. */
  'subjectPowerLessThanThis',
  /** "If it doesn't have the same name as another creature you control" (CR 201.2, 603.4): the engine's `subjectSharesNameWith`. */
  'subjectSharesNameWith',
  /** "If that player controls more creatures than you", the player being the one of the event (CR 603.4): the engine's `triggerPlayerHasMore`. */
  'triggerPlayerHasMore',
  /** "If defending player controls more lands than you" (CR 508.5, 603.4; Aerial Surveyor): the engine's `defendingPlayerHasMore`. */
  'defendingPlayerHasMore',
  /** "Defending player controls the most creatures or is tied for the most" (Hooded Horror, CR 508.5): the engine's `defendingPlayerControlsMostCreatures`. */
  'defendingPlayerControlsMostCreatures',
  /** "Defending player controls an artifact" (Bouncing Beebles, CR 508.5): the engine's `defendingPlayerControlsAtLeast`. */
  'defendingPlayerControlsAtLeast',
  /** "If it's that player's turn", the player being the one of the event (CR 603.4, 500.1, Tataru Taru): the engine's `triggerPlayerTurn`. */
  'triggerPlayerTurn',
  /** "If that player attacked you during their last turn", the player being the one of the event (CR 508.6, 603.4, O-Kagachi): the engine's `triggerPlayerAttackedYouLastTurn`. */
  'triggerPlayerAttackedYouLastTurn',
  /** "If the player is your opponent", the player being the one of the event (CR 603.2b, 102.2): the engine's `triggerPlayerIsOpponent`. */
  'triggerPlayerIsOpponent',
  /** "If the player has four or more cards in hand", the player being the one of the event (CR 402.1, 608.2c): the engine's `triggerPlayerStat`. */
  'triggerPlayerStat',
  'triggerPlayerHasMost',
  /** "Unless they control a commander", the player being the one of the event (CR 903.3d, 608.2c, Crimson Honor Guard): the engine's `triggerPlayerControlsCommander`. */
  'triggerPlayerControlsCommander',
  /** "If that player controls one or more lands with contested counters on them", the player being the one of the event (CR 603.4, 109.4, Turf War): the engine's `triggerPlayerControlsAtLeast`. */
  'triggerPlayerControlsAtLeast',
  /** "If that creature was dealt excess damage this turn" (CR 120.10, 603.4, Overclocked Electromancer): the engine's `damagedDealtExcessThisTurn`. */
  'damagedDealtExcessThisTurn',
  /** "If it escaped", "unless it escaped" (CR 702.138b, D-124): the engine's `escaped`. */
  'escaped',
  /** "If this spell was foretold" (CR 702.143a): the engine's `foretold`. */
  'foretold',
  /** "If the {1}{B} cost was paid" (CR 118.9, Baleful Mastery): the engine's `castForAlternative`. */
  'castForAlternative',
  /** "If this permanent came under your control since the beginning of your last upkeep" (CR 702.30a, D-127): the engine's `cameUnderControlSinceLastUpkeep`. */
  'cameUnderControlSinceLastUpkeep',
  /** "If creatures you control have total power 8 or greater", "if you have seven or more creature cards in your graveyard" (D-131): the engine's `amountIs`. */
  'amountIs',
  /** "If you control a prime number of lands" (Zimone, All-Questioning): the engine's `amountIsPrime`. */
  'amountIsPrime',
  /** "If the number of attacking creatures is greater than the number of quest counters on ~" (ED-E, CR 603.4): the engine's `amountGreaterThan`. */
  'amountGreaterThan',
  /** "If you're the monarch", "if an opponent is the monarch" (CR 725, D-131): the engine's `playerHasDesignation`. */
  'playerHasDesignation',
  /** "Max speed -- [ability]" (CR 702.178a, 702.179e): the engine's `maxSpeed`. */
  'maxSpeed',
  /** "As long as defending player has a rad counter" (CR 122.1i, 728.1, Nightkin Ambusher): the engine's `playerHasRadCounters`. */
  'playerHasRadCounters',
  /** "Activate only if you've completed a dungeon" (Sarevok's Tome, CR 309.7): the engine's `completedDungeon`. */
  'completedDungeon',
  /** "Activate only if this Class is level N" (CR 716.2a, D-235): the engine's `classLevelIs`. */
  'classLevelIs',
  /** "As long as you have 30 or more life", "7 life more than your starting life total" (CR 119.1, D-133): the engine's `lifeTotal`. */
  'lifeTotal',
  /** "As long as an opponent's life total is less than half their starting life total" (CR 119.1, 903.7): the engine's `lifeBelowHalfStarting`. */
  'lifeBelowHalfStarting',
  /** "As long as it's untapped", "if this is a Zombie" (D-133): the engine's `thisMatches`. */
  'thisMatches',
  /** "If it's a Zombie card", "if it's an Angel" (D-135): the engine's `objectMatches`. */
  'objectMatches',
  /** "If another opponent controls one or more nonland permanents that spell could target" (CR 603.4, 707.10e, Exterminator Magmarch): the engine's `spellCouldTarget`. */
  'spellCouldTarget',
  /** "If the discarded card was a creature card" (CR 602.2b, 701.9a): the engine's `discardedAsCostMatches`. */
  'discardedAsCostMatches',
  /** "If the sacrificed creature was legendary" (CR 118.8, 608.2h): the engine's `sacrificedAsCostMatches`. */
  'sacrificedAsCostMatches',
  /** "Unless that land had a nonbasic land type" (CR 602.2b, 113.7a): the engine's `returnedAsCostMatches`. */
  'returnedAsCostMatches',
  /** "If the gift was promised" (CR 702.174k, D-135): the engine's `giftPromised`. */
  'giftPromised',
  /** "If its offspring cost was paid" (CR 702.175a): the engine's `offspringPaid`. */
  'offspringPaid',
  /** "If an opponent controls four or more nonbasic lands" (D-135): the engine's `opponentControlsAtLeast`. */
  'opponentControlsAtLeast',
  /** "If an opponent controls no basic lands" (CR 109.4): the engine's `opponentControlsNone`. */
  'opponentControlsNone',
  /** "If a player attacked you during their last turn" (CR 508.6, Avenge): the engine's `playerAttackedYouLastTurn`. */
  'playerAttackedYouLastTurn',
  /** "If you do" (CR 603.12, D-135): the engine's `didPrevious`, after a `may` effect. */
  'didPrevious',
  /** "If the total mana value of the cards exiled this way is 13 or less" (CR 202.3, 608.2c, D-661): the engine's `movedTotalManaValue`. */
  'movedTotalManaValue',
  /** "If two or more cards are exiled this way" (Mysterious Stranger, CR 608.2c): the engine's `movedAtLeast`. */
  'movedAtLeast',
  /** "If both targets are still legal as this ability resolves" (Goblin Welder, CR 608.2b): the engine's `allTargetsLegal`. */
  'allTargetsLegal',
  /** "If two cards that share all their card types were milled this way" (CR 205.2a, 608.2c): the engine's `movedShareAllCardTypes`. */
  'movedShareAllCardTypes',
  /** "If two nonland cards that share a color were milled this way" (CR 105.1, 608.2c): the engine's `movedShareColorNonland`. */
  'movedShareColorNonland',
  /** "If that card's mana value is less than or equal to the number of experience counters you have" (CR 202.3, 608.2c): the engine's `manaValueAtMostAmount`. */
  'manaValueAtMostAmount',
  /** "If the exiled card's mana value is 4 or greater" (CR 202.3, 608.2c): the engine's `manaValueAtLeastAmount`. */
  'manaValueAtLeastAmount',
  /** "If its power is less than or equal to the revealed card's power" (CR 208.1, 608.2c): the engine's `powerAtMostAmount`. */
  'powerAtMostAmount',
  /** "If a creature card was discarded this way" (CR 608.2c, D-210): the engine's `thisWayAtLeast`. */
  'thisWayAtLeast',
  /** "If you discarded the card with the greatest mana value among those cards or tied for greatest" (Cait, Cage Brawler; CR 202.3, 608.2c): the engine's `youDiscardedGreatestThisWay`. */
  'youDiscardedGreatestThisWay',
  /** "If you control the artifact with the greatest mana value or tied for the greatest" (D-139): the engine's `controlsGreatest`. */
  'controlsGreatest',
  /** "If it's your main phase" (CR 505.1, D-187): the engine's `yourMainPhase`. */
  'yourMainPhase',
  /** "If it's your combat phase" (CR 506.1, issue 144): the engine's `yourCombatPhase`. */
  'yourCombatPhase',
  /** "If it's the first end step of the turn" (CR 513.1): the engine's `firstEndStep`. */
  'firstEndStep',
  /** "During your turn" (CR 611.3a, D-206): the engine's `yourTurn`. */
  'yourTurn',
  /** "During each opponent's end step" (CR 513.1): the engine's `opponentsEndStep`. */
  'opponentsEndStep',
  /** "During your upkeep" (CR 503.1, Eternal Dragon): the engine's `yourUpkeep`. */
  'yourUpkeep',
  /** "During the end of combat step" (CR 511.1, 602.5b, Desert): the engine's `endOfCombatStep`. */
  'endOfCombatStep',
  /** "If a card left your graveyard this turn" (D-206): the engine's `cardLeftYourGraveyard`. */
  'cardLeftYourGraveyard',
  /** "If you descended this turn": the engine's `descendedThisTurn`. */
  'descendedThisTurn',
  /** "If you played a land this turn" (CR 305.1): the engine's `playedLandThisTurn`. */
  'playedLandThisTurn',
  /** "If at least four mana was spent to cast it" (D-206): the engine's `manaSpentAtLeast`. */
  'manaSpentAtLeast',
  /** "If the amount of mana spent to cast it was less than its mana value" (Ancient Cellarspawn, CR 601.2h, 603.4): the engine's `manaSpentLessThanManaValue`. */
  'manaSpentLessThanManaValue',
  /** "If the amount of mana spent to cast that spell is greater than ~'s power" (CR 601.2h, 603.4): the engine's `manaSpentMoreThanSourcePower`. */
  'manaSpentMoreThanSourcePower',
  /** "If mana from a Treasure was spent to cast it" (Smaug, Wicked Worm, CR 601.2h): the engine's `manaSpentFromSubtype`. */
  'manaSpentFromSubtype',
  /** "If at least three colorless mana was spent to cast this spell" (Desecrate Reality, CR 601.2h): the engine's `colorlessManaSpentAtLeast`. */
  'colorlessManaSpentAtLeast',
  /** "If this spell was cast from a graveyard" (D-206): the engine's `castFromZone`. */
  'castFromZone',
  /** "If you've cast another spell named ~ this game" (CR 601.2i): the engine's `castAnotherSameNameThisGame`. */
  'castAnotherSameNameThisGame',
  /** "When this creature enters, if you cast it" (CR 603.4): the engine's `wasCast`. */
  'wasCast',
  /** "Unless {U} was spent to cast it" (Patagia Viper, CR 601.2h, 400.7d): the engine's `manaColorSpent`. */
  'manaColorSpent',
  /** "If at least three red mana was spent to cast this spell" (Adamant, CR 601.2h, 400.7d): the engine's `colorManaSpentAtLeast`. */
  'colorManaSpentAtLeast',
  /** "If it targets a tapped creature" (CR 601.2f, D-207): the engine's `spellTargets`. */
  'spellTargets',
  /** "During the declare attackers step" (CR 506.1, D-139): the engine's `duringStep`. */
  'duringStep',
  /** "Cast this spell only before combat or during combat before blockers are declared" (CR 509.1, Berserker's Frenzy): the engine's `beforeBlockers`. */
  'beforeBlockers',
  /** "Cast this spell only during the declare attackers step and only if you've been attacked this step" (CR 508.6, Heavy Fog): the engine's `youWereAttackedThisCombat`. */
  'youWereAttackedThisCombat',
  /** "Activate only during your turn, before attackers are declared" (CR 508.1, 602.5b, Loyal Retainers): the engine's `beforeAttackers`. */
  'beforeAttackers',
  /** "None of those creatures attacked you" (CR 508.1b, D-149): the engine's `attackersAttackedYou`. */
  'attackersAttackedYou',
  /** "If two or more of those creatures are attacking you and/or planeswalkers you control" (CR 508.1b, 603.4, D-643): the engine's `attackersAtYouAtLeast`. */
  'attackersAtYouAtLeast',
  /** "If that opponent has more life than another of your opponents" (CR 603.4, D-648): the engine's `attackedHasMoreLifeThanOtherOpponent`. */
  'attackedHasMoreLifeThanOtherOpponent',
  /** "If one or more players being attacked are poisoned" (CR 508.1b, 603.4; Norn's Decree): the engine's `attackedPlayerPoisoned`. */
  'attackedPlayerPoisoned',
  /** "Whenever ~ attacks a player who has more life than you" (CR 603.2; Namor): the engine's `attackedHasMoreLifeThanYou`. */
  'attackedHasMoreLifeThanYou',
  /** "If no opponent has more life than that player" (CR 603.4, Sword Coast Sailor): the engine's `noOpponentHasMoreLifeThanAttacked`. */
  'noOpponentHasMoreLifeThanAttacked',
  /** "Whenever equipped creature attacks the monarch", "if that player is the monarch" (CR 725.1, 603.2, 603.4; The Spear of Bashenga, M'Baku): the engine's `attackedPlayerHasDesignation`. */
  'attackedPlayerHasDesignation',
  /** "If this is the second time this ability has resolved this turn" (CR 608.2c, Galadriel group 1): the engine's `abilityResolvedTimes`. */
  'abilityResolvedTimes',
  /** "If this ability has been activated four or more times this turn" (CR 608.2c, Dragon Whelp): the engine's `abilityActivatedTimes`. */
  'abilityActivatedTimes',
  /** "If you chose a creature other than ~ as your Ring-bearer" (CR 701.54a, Galadriel group 1): the engine's `ringBearerChosen`. */
  'ringBearerChosen',
  /** "During your first, second, or third turn of the game" (CR 500.1, D-149): the engine's `ownTurnNumber`. */
  'ownTurnNumber',
  /** "You control three or more lands with the same name" (D-149): the engine's `sameNameAtLeast`. */
  'sameNameAtLeast',
  /**
   * "Two or more nonland permanents entered the battlefield under your control this turn" (D-151): the engine's `enteredThisTurn`. Also "a Bird, Frog, Otter, or Rat entered ..."
   * (Lilypad Village, CR 205.3m): `subtypesAnyOf`, one of the subtypes listed.
   */
  'enteredThisTurn',
  /** "As long as this Aura entered this turn" (CR 400.7, D-423): the engine's `thisEnteredThisTurn`. */
  'thisEnteredThisTurn',
  /** "As long as this creature is monstrous" (CR 701.37b): the engine's `thisMonstrous`. */
  'thisMonstrous',
  /** "∞ — [ability]" (CR 702.186b): the engine's `thisHarnessed`. */
  'thisHarnessed',
  /** "As long as this creature is renowned" (CR 702.112b): the engine's `thisRenowned`. */
  'thisRenowned',
  /** "While saddled" (CR 702.171b): the engine's `thisSaddled`. */
  'thisSaddled',
  /** "An opponent was dealt 7 or more damage this turn" (D-151): the engine's `playerDealtDamage`. */
  'playerDealtDamage',
  /** "If a player was dealt combat damage by a Zombie this turn" (CR 120.2a, D-475): the engine's `combatDamagedBy`. */
  'combatDamagedBy',
  /** "If you gained 3 or more life this turn" (D-252): the engine's `lifeGainedThisTurn`. */
  'lifeGainedThisTurn',
  /** "If you gained and lost life this turn" (D-593). */
  'lifeGainedAndLostThisTurn',
  /** "If you lost 2 or more life this turn", "if you gained or lost life this turn" (CR 119.3): the engine's `youLostLifeThisTurn`. */
  'youLostLifeThisTurn',
  /** "If a player lost 4 or more life this turn" (CR 119.3, 603.4): the engine's `aPlayerLostLifeThisTurn`. */
  'aPlayerLostLifeThisTurn',
  /** "If a player discarded a card this turn" (CR 701.9, 603.4): the engine's `aPlayerDiscardedThisTurn`. */
  'aPlayerDiscardedThisTurn',
  /** "If you've cast a spell from a graveyard or activated an ability of a card in a graveyard this turn" (issue 159, CR 601.2a, 602.2): the engine's `castFromGraveyardThisTurn`. */
  'castFromGraveyardThisTurn',
  /** "Activate only if you've cast three or more spells this turn" (CR 602.5b, D-318): the engine's `spellsCastThisTurn`. */
  'spellsCastThisTurn',
  /** "If you cycled two or more cards this turn" (CR 702.29a, Spellpyre Phoenix): the engine's `cardsCycledThisTurn`. */
  'cardsCycledThisTurn',
  /** "If no spells were cast last turn" (CR 601.2i, issue 345): the engine's `spellsCastLastTurn`. */
  'spellsCastLastTurn',
  /** "If you attacked with three or more creatures this turn" (CR 508.1, issue 279): the engine's `attackedWithCreaturesThisTurn`. */
  'attackedWithCreaturesThisTurn',
  /** "If you didn't activate a loyalty ability this turn" (CR 606.3, The Chain Veil): the engine's `loyaltyAbilityActivatedThisTurn`. */
  'loyaltyAbilityActivatedThisTurn',
  /** "Boast —" (CR 702.142a): "Activate only if this creature attacked this turn", the engine's `thisAttackedThisTurn`. */
  'thisAttackedThisTurn',
  /** "~ has hexproof unless it's attacking or blocking" (CR 506.4, Tromokratis): the engine's `thisInCombat`. */
  'thisInCombat',
  /** "As long as it's blocking or blocked by a Goblin or Orc" (CR 506.4, 509.1g, Sting, the Glinting Dagger): the engine's `blockingOrBlockedBy`. */
  'blockingOrBlockedBy',
  /** "As long as enchanted creature is attacking alone" (CR 506.5, Security Bypass): the engine's `attackingAlone`. */
  'attackingAlone',
  /** "If it was attacking or blocking alone" (CR 506.5, Thijarian Witness): the engine's `subjectWasAloneInCombat`. */
  'subjectWasAloneInCombat',
  /** "If you haven't added mana with this ability this turn" (Carpet of Flowers): the engine's `notAddedManaWithThisAbility`. */
  'notAddedManaWithThisAbility',
  /** "Equipped creature is attacking" (CR 508.1, Ace's Baseball Bat). */
  'attachedIsAttacking',
  /** "As long as another player controls enchanted creature" (CR 303.4e, 613.1b, Dog Umbra): the engine's `attachedControlledByAnother`. */
  'attachedControlledByAnother',
  /** "Mayhem {cost}" (CR 702.187b): "As long as you discarded this card this turn", the engine's `thisDiscardedThisTurn`. */
  'thisDiscardedThisTurn',
  /** "If ~ has dealt 3 or more damage this turn" (Chandra, Fire of Kaladesh, CR 120.3): the engine's `thisDealtDamageThisTurn`. */
  'thisDealtDamageThisTurn',
  'yourNoncombatDamageThisTurn',
  /** "If it dealt combat damage to a player this turn" (Wave of Rats, CR 510.2, 603.10a): the engine's `thisDealtCombatDamageToPlayerThisTurn`. */
  'thisDealtCombatDamageToPlayerThisTurn',
  /** "If ~ and at least two other creatures attacked this combat" (Kytheon, CR 508.1, 603.4): the engine's `thisAndOthersAttackedThisCombat`. */
  'thisAndOthersAttackedThisCombat',
  /** "If the result is 1" after a die roll (CR 706.2, D-271): the engine's `dieResult`. */
  'dieResult',
  /** "If the result is greater than the damage dealt" (Sword of Hours, CR 706.2): the engine's `dieResultAbove`. */
  'dieResultAbove',
  /** "If you rolled 6 exactly seven times" (Luck Bobblehead, CR 706.2): the engine's `diceResultCount` condition. */
  'diceResultCount',
  /** "If you rolled 6 or higher" (Mr. House, CR 706.2): the engine's `rolledAtLeast` condition. */
  'rolledAtLeast',
  /** "If you win" after a clash (CR 701.30d): the engine's `clashWon`. */
  'clashWon',
  /** "If you win the flip" after "flip a coin" (CR 705.2): the engine's `coinFlipWon`. */
  'coinFlipWon',
  /** At least this many were chosen under a choice of this resolution (Fugitive of the Judoon, CR 608.2c). */
  'chosenAtLeast',
  /** "If you win all the flips" (Squee's Revenge, CR 705.2): the engine's `coinFlipsAllWon`. */
  'coinFlipsAllWon',
  /** "If you won five flips this way" (Yusri, CR 705.2): the engine's `coinFlipsWonAtLeast`. */
  'coinFlipsWonAtLeast',
  /** "If time gets more votes" after a vote (CR 701.38a): the engine's `voteMost`. */
  'voteMost',
  /** "If the vote is tied" after a vote (CR 701.38a): the engine's `voteTied`. */
  'voteTied',
  /** "If no creature got votes" after a vote for permanents (CR 701.38a, Vault 11: Voter's Dilemma): the engine's `noObjectVotes`. */
  'noObjectVotes',
  /** "If each opponent chose silence" after a choice (CR 101.4, Prisoner's Dilemma): the engine's `allChose`. */
  'allChose',
  /** "If they match" after a choice of several players (CR 101.4, Expert-Level Safe): the engine's `choicesMatch`. */
  'choicesMatch',
  /** "If this card is in your graveyard" (CR 113.6b, D-271): the engine's `thisInYourGraveyard`. */
  'thisInYourGraveyard',
  /** "If it's on the battlefield" (CR 603.4, 400.7, Animate Dead): the engine's `thisOnBattlefield`. */
  'thisOnBattlefield',
  /** "If ~ is in the command zone or on the battlefield" (CR 113.6b, 603.4): the engine's `thisInCommandOrBattlefield`. */
  'thisInCommandOrBattlefield',
  /** "If ~ is in the command zone" (CR 113.6b, 603.4): the engine's `thisInCommandZone`. */
  'thisInCommandZone',
  /** "If this card is suspended" (CR 702.62b, 603.4, Nihilith): the engine's `thisSuspended`. */
  'thisSuspended',
  /** "If ~ is exiled" (CR 113.6b, 603.4, 400.7, Cosima): the engine's `thisExiled`. */
  'thisExiled',
  /** "And this Case is not solved" (CR 719.3a): the engine's `thisSolved`. */
  'thisSolved',
  /** "Khans — ..." (D-151): the engine's `chosenOption`, a linked ability of "choose Khans or Dragons". */
  'chosenOption',
  /** "Attacks the player with the most life or tied for most life" (D-151): the engine's `attackingMostLife`. */
  'attackingMostLife',
  /** "If you attacked with creatures with total power 6 or greater this combat" (D-151): the engine's `attackersTotalPower`. */
  'attackersTotalPower',
  /** "If you control your Ring-bearer" (CR 701.54e, D-196): the engine's `controlsRingBearer`. */
  'controlsRingBearer',
  /** "If this creature is your Ring-bearer" (CR 701.54e): the engine's `thisIsRingBearer`. */
  'thisIsRingBearer',
  /** "If the Ring has tempted you two or more times this game" (CR 701.54c): the engine's `ringTemptedAtLeast`. */
  'ringTemptedAtLeast',
  /** "If you both own and control this creature and a creature named X" (CR 701.42a, D-278): the engine's `ownsAndControlsNamed`. */
  'ownsAndControlsNamed',
  /** "As long as this creature is paired with another creature" (CR 702.95b, D-286): the engine's `paired`. */
  'paired',
  /** The intervening "if" of the two abilities soulbond stands for (CR 702.95a, D-286): the engine's `soulbondReady`; built by the engine, refused in card data. */
  'soulbondReady',
  'unlessPays',
  /** "As long as ~'s power is even" (Kianne, Corrupted Memory, CR 107.1): the engine's `thisPowerParity`. */
  'thisPowerParity',
  'cardsInGraveyard',
  /** "As long as there are no cards in your library" (CR 401.1, D-331): the engine's `cardsInLibrary`. */
  'cardsInLibrary',
  /** "As long as you've sacrificed a nontoken permanent this turn" (CR 701.21a, Evendo Brushrazer): the engine's `sacrificedThisTurn`. */
  'sacrificedThisTurn',
  /** "If a noncreature permanent under your control was destroyed this turn by a spell or ability an opponent controlled" (CR 701.8a, Cobra Trap): the engine's `destroyedThisTurn`. */
  'destroyedThisTurn',
  /** "If a player has one or fewer cards in hand" (CR 402.1, 603.4; Lorehold group 3): the engine's `aPlayerCardsInHand`. */
  'aPlayerCardsInHand',
  'and',
  'or',
  'not',
] as const;
export type ConditionKind = (typeof CONDITION_KINDS)[number];

export const DURATION_KINDS = [
  'untilEndOfTurn',
  'untilYourNextTurn',
  /** "For as long as that creature remains tapped" (CR 611.2b): `becomeCopy.duration`. */
  'whileCopiedRemainsTapped',
  /** "For as long as that creature has a shadow counter on it" (CR 611.2b): `setTypes.whileHasCounter`. */
  'whileHasCounter',
  'untilEndOfNextTurn',
  'asLongAs',
  'thisTurn',
  'permanent',
  /** "For as long as you control this Saga" (CR 611.2b, D-196): the duration of a `restrict` in an ability of a permanent (and of `gainControl`, D-189). */
  'forAsLongAsYouControlThis',
  /** "For as long as this Saga remains on the battlefield" (CR 611.2b, D-207): the duration of a `grantKeyword` and a `preventDamage` in an ability of a permanent. */
  'forAsLongAsThisRemains',
  /** "For as long as this artifact remains tapped" (CR 611.2b, Immovable Rod): the duration of a `loseAllAbilities` and a `restrict` in an ability of a permanent. */
  'forAsLongAsThisRemainsTapped',
  /** "Doesn't untap during its controller's next untap step" (CR 502.3, D-517): the duration of a `restrict` of `doesntUntap`. */
  'untilNextUntapStep',
  /** "Until end of combat" (CR 500.5a, 611.2a, Tahngarth, First Mate): the duration of a `gainControl` in a triggered ability of an attack; it ends as the combat phase does. */
  'untilEndOfCombat',
  /** "Attacks this combat if able" (CR 506.1, 508.1d, 611.2a): the duration of a `restrict` of `attacksEachCombat` that ends with the combat. */
  'thisCombat',
  /** "Attacks during its controller's next combat phase if able" (CR 508.1d, 611.2a, Sizzling Soloist): the duration of a `restrict` of `attacksEachCombat`. */
  'untilItsControllersNextCombat',
] as const;
export type DurationKind = (typeof DURATION_KINDS)[number];

export const STATIC_KINDS = [
  /** Legacy spelling kept for compatibility; the engine's kind is `modifyPt` and `pt` is never supported. */
  'pt',
  /** "Equipped creature gets +N/+N", "Creatures you control get +1/+1" (CR 613.4c). */
  'modifyPt',
  'grantKeyword',
  /** "Equipped creature loses flying" (CR 613.1f, Colossus Hammer): the engine's static `loseKeyword`. */
  'loseKeyword',
  'grantAbility',
  'cantBeBlocked',
  /** "~ can't block", "can't be blocked", "attacks each combat if able", "doesn't untap", "can't be countered" (D-094): the engine's `restriction`. */
  'restriction',
  'noMaximumHandSize',
  /** "Players have no maximum hand size." (CR 402.2): `noMaximumHandSize.everyPlayer`. */
  'noMaximumHandSizeEveryPlayer',
  /** "If an effect causes you to discard a card, discard it, but you may put it on top of your library instead" (CR 614.1a, 701.9): the engine's static `discardToLibraryTop`. */
  'discardToLibraryTop',
  /** "Your devotion to each color and each combination of colors is increased by one" (CR 700.5): the engine's static `devotionBonus`. */
  'devotionBonus',
  /** "Your maximum hand size is twenty." (CR 402.2, 613.11): the engine's static `maximumHandSize`. */
  'maximumHandSize',
  /** "Each opponent's maximum hand size is reduced by seven." (CR 402.2, 613.11): the engine's static `opponentsMaximumHandSizeReduced`. */
  'opponentsMaximumHandSizeReduced',
  /** "Your maximum hand size is reduced by three." (CR 402.2, 613.11): the engine's static `maximumHandSizeReduced`. */
  'maximumHandSizeReduced',
  /** A permanent gives creature objects every creature subtype in its stated scope (D-578). */
  'allCreatureTypes',
  /** "Each creature card in your hand has cycling {1}{U}." (CR 702.29a, issue 104). */
  'grantKeywordToHandCards',
  /** "Creature spells you cast have demonstrate." (CR 702.144a, 702.51a, issue 145). */
  'grantKeywordToSpells',
  /** "Each instant and sorcery card in your graveyard has flashback. The flashback cost is equal to that card's mana cost." (CR 702.34a). */
  'grantFlashbackToGraveyardCards',
  /** "Each enchantment card in your hand has miracle. Its miracle cost is equal to its mana cost reduced by {4}." and the escape of the cards of a graveyard (CR 702.94a, 702.138a). */
  'grantKeywordFromManaCost',
  /** "Elemental permanent spells you cast from your hand gain evoke {4} as you cast them." (CR 702.74a, 118.9). */
  'grantAlternativeCostToSpells',
  /** "You may pay eight {E} rather than pay the mana cost for permanent spells you cast." (issue 105, CR 118.9, 107.14). */
  'grantEnergyAlternative',
  'grantManaAlternative',
  /** "Once during each of your turns, you may cast a spell ... by paying life equal to its mana value rather than paying its mana cost" or "... without paying its mana cost" (CR 118.9, 601.2b). */
  'castOnceEachTurn',
  /** "Enchanted creature is goaded" (CR 701.15, issue 201). */
  'goaded',
  /** "The monarch controls enchanted creature." (CR 613.1b, 725.1): the engine's `controlAttached`. */
  'controlAttached',
  /** "You may play an additional land on each of your turns." (CR 305.2, D-125). */
  'additionalLandDrops',
  /** "You may look at the top card of your library any time." (CR 401.5, D-125). */
  'lookAtTopOfLibrary',
  /** "Play with the top card of your library revealed." (CR 401.5): the engine's `revealTopOfLibrary`. */
  'revealTopOfLibrary',
  /** "You draw cards from the bottom of your library rather than the top." (CR 121.1). */
  'drawFromBottom',
  /** "You may play lands from the top of your library." (CR 305.1, 401.5): the engine's `playLandsFromTopOfLibrary`. */
  'playLandsFromTopOfLibrary',
  /** "Creatures can't attack you unless their controller pays {M} for each creature they control that's attacking you." (CR 508.1h, D-125). */
  'attackTax',
  /** "Stun counters can't be removed from permanents your opponents control." (CR 122.1d): the engine's `cantRemoveCounters`. */
  'cantRemoveCounters',
  /** "Inklings can't attack you or planeswalkers you control." (CR 508.1a, 506.3, D-647): the engine's `cantAttackYou`. */
  'cantAttackYou',
  /** "You may choose not to untap ~ during your untap step." (CR 502.3, D-125). */
  'optionalUntap',
  /** "You may reveal the first card you draw each turn as you draw it." (CR 701.20a, 121.1). */
  'revealFirstDraw',
  /** "You may exert ~ as it attacks." (CR 701.43d, 508.1g). */
  'exertOnAttack',
  /** "This creature saddles Mounts and crews Vehicles as though its power were 2 greater." (CR 702.122a, 702.171a, Galadriel group 3). */
  'crewSaddleBonus',
  /** "Untap all creatures you control during each other player's untap step." (CR 502.3, D-229). */
  'untapInOthersUntapStep',
  /** "~ costs {1} less to cast for each ...", "Artifact spells you cast cost {1} less" (D-095): the engine's `costReduction`. */
  'costReduction',
  /** "... costs {1} less to cast for each of the chosen colors it is" (CR 105.2, 601.2f): the engine's `costReduction.perChosenColor`. */
  'costReductionPerChosenColor',
  /** "Spells your opponents cast that target this creature cost {2} more to cast." (CR 601.2f, D-149): the engine's `costIncrease`. */
  'costIncrease',
  /** "Strive — ~ costs {2}{R} more to cast for each target beyond the first" (CR 601.2f, D-641): the engine's `costPerExtraTarget`. */
  'costPerExtraTarget',
  /** "Equip abilities you activate that target enchanted creature cost {3} less to activate." (CR 601.2f, 602.2b, 702.6a, D-425): the engine's `abilityCostReduction`. */
  'abilityCostReduction',
  /** "You may pay {1} rather than pay the cycling cost of the first card you cycle each turn" (CR 702.29a, 118.9, Gavi, Nest Warden): the engine's `cyclingCostReplacement`. */
  'cyclingCostReplacement',
  /** "Abilities your opponents activate that target a Merfolk you control cost {2} more to activate." (CR 601.2f, 602.2b, Kopala, Warden of Waves): the engine's `abilityCostIncrease`. */
  'abilityCostIncrease',
  /** "~ is the chosen type in addition to its other types." (D-100): the engine's `setTypes` static, layer 4. */
  'setTypes',
  /** "~'s power and toughness are each equal to the number of ..." (CR 604.3, D-115): a characteristic-defining ability, layer 7a. */
  'characteristicPt',
  /** "You may cast this card from your graveyard [as long as ...]" (CR 113.6b, D-133): the engine's `castFromGraveyard`. */
  'castFromGraveyard',
  /** "~ isn't a creature" (CR 613.1d, 205.1a, D-229): the engine's static `loseTypes`, layer 4. */
  'loseTypes',
  /** "Each ... is a 4/4 Elemental creature in addition to its other types and has ..." (CR 613.1d, 613.1f, 613.4b, 613.6): the engine's static `animate`. */
  'animate',
  /** "Other creatures you control have base power and toughness 5/3" (CR 613.4b, D-139): the engine's static `setPt`. */
  'setPt',
  /** "Juggernauts you control can't be blocked by Walls" (CR 509.1b, D-139): the engine's `cantBeBlockedBy`. */
  'cantBeBlockedBy',
  /** "Must be blocked by a Dalek if able" (CR 509.1c, Ace's Baseball Bat). */
  'mustBeBlockedBy',
  /** "~ can't block creatures with power 2 or greater" (CR 509.1a, Zurgo Bellstriker): the engine's `cantBlockCreatures`. */
  'cantBlockCreatures',
  /** "... has the power, toughness, and creature types of the last creature card exiled with it" (CR 607.2a, D-139). */
  'takeFromLinkedExile',
  /** "As long as the top card of your library is a Goblin card, this creature has all activated abilities of that card" (CR 613.1f, issue 144): the engine's `grantActivatedAbilitiesOfTopCard`. */
  'grantActivatedAbilitiesOfTopCard',
  /** "Creatures you control have all activated abilities of all land cards exiled with this creature" (issue 102, CR 613.1f, 607.2a): the engine's `grantActivatedAbilitiesOfLinkedExile`. */
  'grantActivatedAbilitiesOfLinkedExile',
  /** "As long as a creature card with flying is in a graveyard, this creature has flying. The same is true for ..." (Cairn Wanderer, Soulflayer; CR 613.1f, 702.66a): the engine's `grantKeywordsOfCards`. */
  'grantKeywordsOfCards',
  /** "You may spend mana as though it were mana of any color to pay the activation costs of this artifact's abilities" (Manascape Refractor, CR 609.4b): the engine's `abilitiesPayAsAnyColor`. */
  'abilitiesPayAsAnyColor',
  /** "You may spend mana as though it were mana of any color" (Chromatic Orrery, CR 609.4b): the engine's `spendManaAsAnyColor`. */
  'spendManaAsAnyColor',
  /** "For each {B} in a cost, you may pay 2 life rather than pay that mana" (K'rrik, Son of Yawgmoth; CR 107.4f, 118.3): the engine's `payLifeForColoredMana`. */
  'payLifeForColoredMana',
  /** "You may cast artifact spells as though they had flash" (CR 601.3b, D-139): the engine's `castAsThoughFlash`. */
  'castAsThoughFlash',
  /** "If this card is in your opening hand, you may begin the game with it on the battlefield" (CR 103.6): the engine's `beginGameOnBattlefield`. */
  'beginGameOnBattlefield',
  /** "As long as ~ isn't on the battlefield, it's a 1/1 Insect creature in addition to its other types" (CR 604.3, 613.1d, 613.4a): the engine's `creatureOffBattlefield`. */
  'creatureOffBattlefield',
  /** "~ is all colors" (CR 105.1, 604.3, 613.1e, 613.3): the engine's `allColors`. */
  'allColors',
  /** "If ~ is your commander, choose a color before the game begins. ~ is the chosen color" (CR 604.3, 607.2p, 903.4b): the engine's `chosenCommanderColor`. */
  'chosenCommanderColor',
  /** "Can't attack or block unless you control another creature with power 4 or greater" (CR 508.1a, D-145): the engine's `restrictionUnless`. */
  'restrictionUnless',
  /** "Enchanted creature loses all abilities" (CR 613.1f, D-145): the engine's static `loseAllAbilities`. */
  'loseAllAbilities',
  /** "Activated abilities of sources with the chosen name can't be activated" (CR 602.5, 607.2d): the engine's static `cantActivateChosenName`. */
  'cantActivateChosenName',
  /** "Enchanted creature is a green Elk creature" (CR 613.1e, D-145): the engine's static `setColors`. */
  'setColors',
  /** "Prevent all combat damage that would be dealt to this creature" (CR 615.1, D-149): the engine's `preventDamageToThis`. */
  'preventDamageToThis',
  /** "Prevent all combat damage that would be dealt by ~" and "Prevent all noncombat damage that would be dealt to you and other permanents you control" (CR 615.1): `preventDamageAround`. */
  'preventDamageAround',
  /** "You have hexproof" (CR 702.11b, D-149): the engine's `playerHexproof`. */
  'playerHexproof',
  /** "You have shroud" (CR 702.18b, Solitary Confinement): the engine's `playerShroud`. */
  'playerShroud',
  /** "You can't lose the game" and "your opponents can't win the game" (CR 104.2, 104.3, D-149): `cantLoseGame` and `opponentsCantWin`. */
  'cantLoseGame',
  'opponentsCantWin',
  /** "You can't win the game and your opponents can't lose the game" (CR 104.2b, 104.3, Abyssal Persecutor). */
  'cantWinGame',
  'opponentsCantLose',
  /** "Each opponent must attack with at least one creature each combat if able" (CR 508.1d, Seeker of Slaanesh): the engine's `opponentsMustAttack`. */
  'opponentsMustAttack',
  /** "This creature can't attack its owner." (CR 508.1a, Elrond of the White Council): the engine's `cantAttackItsOwner`. */
  'cantAttackItsOwner',
  /** "Your opponents can't gain life" (CR 119.7, D-363): the engine's `cantGainLife`. */
  'cantGainLife',
  /** "Damage doesn't cause you to lose life" (CR 120.3a, Archon of Coronation): the engine's `damageNoLifeLoss`. */
  'damageNoLifeLoss',
  /** "Players can't activate planeswalkers' loyalty abilities" (CR 606.1, 101.2): the engine's `cantActivateLoyaltyAbilities`. */
  'cantActivateLoyaltyAbilities',
  /** "Activated abilities of artifacts can't be activated" (CR 602.5, 605.1a, Null Rod): the engine's `cantActivateTypedAbilities`. */
  'cantActivateTypedAbilities',
  /** "Planeswalkers' loyalty abilities you activate cost an additional [+1] to activate" (CR 606.4, 606.5, 601.2f): the engine's `loyaltyCostIncrease`. */
  'loyaltyCostIncrease',
  /** "Planeswalkers you control aren't put into their owners' graveyards for having 0 loyalty" (CR 704.5i): the engine's `zeroLoyaltyKept`. */
  'zeroLoyaltyKept',
  /** "You may activate loyalty abilities of planeswalkers you control on any player's turn any time you could cast an instant" (CR 606.3, 114.4): the engine's `instantSpeedLoyalty`. */
  'instantSpeedLoyalty',
  /** "You may activate equip abilities any time you could cast an instant" (CR 702.6a, 602.5d): the engine's `instantSpeedEquip`. */
  'instantSpeedEquip',
  /** "You may pay {0} rather than pay the equip cost of the first equip ability you activate during each of your turns" (CR 118.9): the engine's `firstEquipCostReplacement`. */
  'firstEquipCostReplacement',
  /** "If an opponent would begin an extra turn, that player skips that turn instead" (CR 614.10, 500.7): the engine's `opponentsSkipExtraTurns`. */
  'opponentsSkipExtraTurns',
  /** "If a player would begin an extra turn, that player skips that turn instead" (CR 614.10, 500.7): the engine's `playersSkipExtraTurns`. */
  'playersSkipExtraTurns',
  /** "Skip your draw step" (CR 614.10, 504.1): the engine's `skipsDrawStep`. */
  'skipsDrawStep',
  /** "You gain life rather than lose life from radiation" (CR 728.1a): the engine's `radiationGainsLife`. */
  'radiationGainsLife',
  /** "Each opponent can't draw more than one card each turn" (CR 121.2b): the engine's `drawLimit`. */
  'drawLimit',
  /** "No more than one creature can attack (or block) each combat" (CR 508.1c, 509.1b): the engine's `combatCreatureLimit`. */
  'combatCreatureLimit',
  /** "Damage can't be prevented" (CR 615.12) and "All damage is dealt as though its source had wither" (CR 702.80a): `damageCantBePrevented` and `damageAsThoughWither`. */
  'damageCantBePrevented',
  'damageAsThoughWither',
  /** "Creature cards in graveyards and libraries can't enter the battlefield" and "Players can't cast spells from graveyards or libraries" (CR 101.2). */
  'noCreatureEntryFromGraveyardOrLibrary',
  'noCastFromGraveyardOrLibrary',
  /** "Creatures entering don't cause abilities to trigger" (Hushwing Gryff, CR 603.6a): the engine's `entersDontTrigger`. */
  'entersDontTrigger',
  /** "If an opponent would search a library, that player searches the top four cards of that library instead" (Aven Mindcensor, CR 701.23): the engine's `opponentSearchTopOnly`. */
  'opponentSearchTopOnly',
  /** "Players can't search libraries. Any player may pay {2} for that player to ignore this effect until end of turn" (Leonin Arbiter, CR 701.23, 116.2d): the engine's `cantSearchLibraries`. */
  'cantSearchLibraries',
  /** "You control your opponents while they're searching their libraries" (Opposition Agent, CR 723.2, 723.5): the engine's `controlOpponentsSearching`. */
  'controlOpponentsSearching',
  /** "While an opponent is searching their library, they exile each card they find. You may play those cards ..." (Opposition Agent, CR 701.23, 609.4b): the engine's `opponentSearchExiles`. */
  'opponentSearchExiles',
  /** "You have protection from the chosen card type" (CR 702.16, D-377): the engine's `playerProtection`. */
  'playerProtection',
  /** "Creatures you control can't have -1/-1 counters put on them" (CR 122.6, 101.2, D-380): the engine's `cantHaveCounters`. */
  'cantHaveCounters',
  /** "This artifact can't be sacrificed" (CR 701.21a, 101.2): the engine's `cantBeSacrificed`. */
  'cantBeSacrificed',
  /** "Note the mana value of each card as it's put into exile" (CR 202.3, Bell Borca, Spectral Sergeant): the engine's `notesExiledManaValue`. */
  'notesExiledManaValue',
  /** "Room abilities of dungeons you own trigger an additional time" (CR 603.2d, 309.4c): the engine's `roomAbilitiesTriggerAgain`. */
  'roomAbilitiesTriggerAgain',
  /** "If a triggered ability of a Wizard you control triggers, that ability triggers an additional time" (CR 603.2d, D-220): `doubleTriggers`. */
  'doubleTriggers',
  /** "You can't cast ~ during your first, second, or third turns of the game" (CR 101.2, D-149): `cantCastThis`. */
  'cantCastThis',
  /** "Your opponents can't cast spells during your turn" (CR 101.2, D-179): the engine's `opponentsCantCastOnYourTurn`. */
  'opponentsCantCastOnYourTurn',
  /** "Each opponent can cast spells only any time they could cast a sorcery" (CR 101.2, 307.1): the engine's `opponentsCastAtSorcerySpeed`. */
  'opponentsCastAtSorcerySpeed',
  /** "Your opponents can't cast spells with mana value 3 or less" (CR 101.2, D-282): the engine's `opponentsCantCastSpells`. */
  'opponentsCantCastSpells',
  /** "Each opponent who cast a spell this turn can't attack with creatures" (CR 101.2, 508.1c, Angelic Arbiter): the engine's `opponentsCantAttack`. */
  'opponentsCantAttack',
  /** "Players can't cast spells of the chosen type" (CR 101.2, 607.2d, Archon of Valor's Reach): the engine's `playersCantCastSpells`. */
  'playersCantCastSpells',
  /** "Each player can't cast more than one noncreature spell each turn" (CR 101.2, Deafening Silence): the engine's `castLimitPerTurn`. */
  'castLimitPerTurn',
  /** "Creature spells you control can't be countered" (CR 101.2, 701.6a, D-185): the engine's `spellsCantBeCountered`. */
  'spellsCantBeCountered',
  /** "Creatures can't block unless their controller pays {1} for each of those creatures" (CR 509.1d, D-149): `blockTax`. */
  'blockTax',
  /** "Each player may attack only the nearest opponent in the last chosen direction ..." (CR 508.1a, Mystic Barrier): `attackOnlyNearestChosen`. */
  'attackOnlyNearestChosen',
  /** "You don't lose unspent red mana as steps and phases end" (CR 500.5, D-151): `unspentManaStays`. */
  'unspentManaStays',
  /** "If you would lose unspent mana, that mana becomes colorless instead" (CR 106.4, 614.1a, issue 81): `unspentManaBecomesColorless`. */
  'unspentManaBecomesColorless',
  /** "You may look at an additional two cards each time you surveil" (CR 701.25a, Enhanced Surveillance): `surveilLookAdditional`. */
  'surveilLookAdditional',
  /** "While voting, you may vote an additional time." (CR 701.38d, Tivit, Seller of Secrets): `extraVote`. */
  'extraVote',
  /** "If an opponent would face a villainous choice, they face that choice an additional time." (CR 701.55c): `extraVillainousChoice`. */
  'extraVillainousChoice',
  /** "You may cast creature spells with power 4 or greater from the top of your library" (CR 601.3, D-151): `castFromTopOfLibrary`. */
  'castFromTopOfLibrary',
  /** The Fourth Doctor: the engine's `playFromLibraryTopOnceEachTurn`. */
  'playFromLibraryTopOnceEachTurn',
  /** "Once during each of your turns, you may cast an artifact spell from your graveyard" (CR 601.2a, 305.1, D-232): `playFromGraveyardOnceEachTurn`. */
  'playFromGraveyardOnceEachTurn',
  /** "You may play lands and cast spells from among cards in your graveyard you've surveilled this turn ... you pay life equal to its mana value" (CR 701.25a, 601.2a, 118.9, Eye of Duskmantle): `playSurveiledFromGraveyard`. */
  'playSurveiledFromGraveyard',
  /** "During your turn, you may play cards from your graveyard" (CR 601.2a, 305.1, Hades, Sorcerer of Eld): `playFromGraveyardYourTurn`. */
  'playFromGraveyardYourTurn',
  /** "During each of your turns, you may play a land and cast a spell from among cards in graveyards that were put there from libraries this turn" (CR 601.2a, 305.1, 404.1, Coram, the Undertaker): `playFromGraveyardsPutFromLibraries`. */
  'playFromGraveyardsPutFromLibraries',
  /** "During each of your turns, you may play a land and cast a permanent spell of each permanent type from your graveyard" (CR 601.2a, 305.1): `playFromGraveyardEachType`. */
  'playFromGraveyardEachType',
  /** "You may play Forests from your graveyard" (CR 305.1, 604.1): `playLandsFromGraveyard`. */
  'playLandsFromGraveyard',
  /** "You may play cards exiled with this creature" (CR 607.2a, 601.2a, Evendo Brushrazer): `playFromLinkedExile`. */
  'playFromLinkedExile',
  /** "You may play lands and cast noncreature spells from among cards you exiled that have fetch counters on them" (CR 601.2a, 305.1, 609.4b, Haldan, Avid Arcanist): `playFromExiledByYou`. */
  'playFromExiledByYou',
  /** "You may activate abilities of creatures you control as though those creatures had haste" (CR 702.10b, 302.6, issue 345): `activateAsThoughHaste`. */
  'activateAsThoughHaste',
  /** "Plotting cards from your hand costs {2} less" (CR 702.170a, Doc Aurlock, Grizzled Genius): the engine's `plotCostReduction`. */
  'plotCostReduction',
  /** "The top card of your library has plot. The plot cost is equal to its mana cost." (CR 702.170a, Fblthp, Lost on the Range): the engine's `topCardHasPlotOfManaCost`. */
  'topCardHasPlotOfManaCost',
  /** "You may plot nonland cards from the top of your library." (CR 702.170f, Fblthp, Lost on the Range): the engine's `plotFromTopOfLibrary`. */
  'plotFromTopOfLibrary',
  /** "The first card you foretell each turn costs {0} to foretell" (CR 702.143a, Ranar the Ever-Watchful): the engine's `firstForetellFree`. */
  'firstForetellFree',
  /** "Foretelling cards from your hand costs {1} less and can be done on any player's turn" (CR 702.143a, 118.7a, Cosmos Charger): the engine's `foretellActionBoost`. */
  'foretellActionBoost',
  /** "Spells of the chosen type you cast cost {W}{U}{B}{R}{G} less to cast. This effect reduces only the amount of colored mana you pay." (CR 601.2f, 118.7, issue 115): the engine's `colorCostReduction`. */
  'colorCostReduction',
  /** "As an additional cost to cast blue permanent spells, you may pay 2 life. Those spells cost {U} less to cast if you paid life this way." (the Defiler cycle, CR 118.8, 601.2b, 601.2f): the engine's `payLifeColorReduction`. */
  'payLifeColorReduction',
  /** "As an additional cost to cast creature spells, you may pay any amount of mana. If you do, that creature enters with that many additional +1/+1 counters on it." (Chorus of the Conclave, CR 118.8, 601.2b, 614.1c): the engine's `payAnyManaForCounters`. */
  'payAnyManaForCounters',
  /** "You may activate the loyalty abilities of planeswalkers you control twice each turn rather than only once" (CR 606.3): the engine's `loyaltyActivationLimit`. */
  'loyaltyActivationLimit',
  /** "Creatures you control can boast twice during each of your turns rather than once" (CR 702.142a, 602.5b, Birgi, God of Storytelling): the engine's `boastActivationLimit`. */
  'boastActivationLimit',
  /** "Damage isn't removed from this creature during cleanup steps" (CR 514.2, D-192): the engine's `keepsDamage`. */
  'keepsDamage',
  /** "Counters remain on ~ as it moves to any zone other than a player's hand or library" (CR 122.1, Skullbriar): the engine's `keepsCounters`. */
  'keepsCounters',
  /** "Cards in graveyards can't be the targets of spells or abilities" (CR 115.1, Dennick, Pious Apprentice): the engine's `graveyardCardsCantBeTargeted`. */
  'graveyardCardsCantBeTargeted',
  /** Nowhere to Run (CR 702.11e, 702.21a): the engine's `opposingCreaturesLoseHexproofAndWard`. */
  'opposingCreaturesLoseHexproofAndWard',
  /** "Enchanted creature can't be the target of spells or abilities your opponents control" (CR 115.1, 303.4b, Shielding Plax): the engine's `attachedCantBeTargetedByOpponents`. */
  'attachedCantBeTargetedByOpponents',
  /** "~ can't be the target of nongreen spells or abilities from nongreen sources" (CR 115.1, 105.2, Gaea's Revenge): the engine's `cantBeTargetedBySources`. */
  'cantBeTargetedBySources',
  /** "The \"legend rule\" doesn't apply to Slivers you control" (CR 704.5j): the engine's `legendRuleDoesntApply`. */
  'legendRuleDoesntApply',
  /** "Triggered abilities you control can't cause you to sacrifice or exile creature tokens you control" (CR 101.2): the engine's `creatureTokensSafeFromOwnTriggers`. */
  'creatureTokensSafeFromOwnTriggers',
  /** "Space sculptor" (Space Beleren): the engine's `spaceSculptor`. */
  'spaceSculptor',
  /** "Slivers you control and nontoken creatures you control are the chosen type in addition to their other creature types" (CR 613.1d): the engine's `giveChosenCreatureType`. */
  'giveChosenCreatureType',
  /** "Land cards you own that aren't on the battlefield are Deserts in addition to their other types" (CR 613.1d, 205.1b, Dune Chanter): the engine's `giveTypesToCardsOffBattlefield`. */
  'giveTypesToCardsOffBattlefield',
  /** "All cards that aren't on the battlefield, spells, and permanents are colorless" (CR 105.2, 613.1e). */
  'everythingIsColorless',
  /** "Nonland permanents you control and permanent spells you control are enchantments in addition to their other types" (CR 613.1d, 205.1b, Secret Arcade): the engine's `giveTypesToPermanentSpells`. */
  'giveTypesToPermanentSpells',
  /** "Its name and creature type are the last chosen name and creature type" (CR 612.8, 613.1d, 607.2d, Psychic Paper): the engine's `nameAndTypeAsChosen`. */
  'nameAndTypeAsChosen',
  /** "Each Sliver creature card in your graveyard has encore {X}, where X is its mana value" (CR 702.141a): the engine's `grantEncoreToGraveyardCards`. */
  'grantEncoreToGraveyardCards',
  /** "Each creature card in your graveyard that's a Cleric has unearth {1}{B}" (CR 702.84a): the engine's `grantUnearthToGraveyardCards`. */
  'grantUnearthToGraveyardCards',
  /** "Each creature card in your graveyard has scavenge. The scavenge cost is equal to its mana cost" (CR 702.97a): the engine's `grantScavengeToGraveyardCards`. */
  'grantScavengeToGraveyardCards',
  /** "Enchanted creature ... is a ... creature ... named Legitimate Businessperson" (CR 612.8, Witness Protection): the engine's static `setTypes` with `name`. */
  'setTypesName',
] as const;
export type StaticKind = (typeof STATIC_KINDS)[number];

/** Whom a static ability affects: the engine's `StaticSubject` kinds. */
export const STATIC_SUBJECT_KINDS = [
  'this',
  'attached',
  'filter',
  'pair',
] as const satisfies readonly StaticSubject['kind'][];
export type StaticSubjectKind = (typeof STATIC_SUBJECT_KINDS)[number];

export const TOKEN_KINDS = [
  'Treasure',
  'Food',
  'Clue',
  'Gold',
  'Map',
  'Gingerbrute',
  'Tarmogoyf',
  'Incubator',
  'Lander',
  'Wicked Role',
  'Virtuous Role',
  'Monster Role',
  'Royal Role',
  'Sorcerer Role',
  'Junk',
  'Mutagen',
  'Blood',
  'Powerstone',
  'Vibranium',
  'custom',
  /** "A token that's a copy of target creature" (CR 707.2): the engine's `copyOf`. */
  'copyOf',
  /** "Create two tapped Treasure tokens" (CR 110.5b, D-131): the engine's `createToken.tapped`. */
  'tapped',
  /** "A token that's a copy of that card, except it's a 4/4 black Zombie" (CR 707.9b, D-382): the engine's `copyOf` with `setPt`, `setColors`, `setCreatureTypes`, `setTypes`, `setName`, `noManaCost`. */
  'copyExceptions',
  /** "Create a tapped ... token that's attacking that opponent" (CR 508.4, D-648): the engine's `createToken.attacking`. */
  'attacking',
  /** "Create a white Aura enchantment token ... attached to target creature" (CR 303.4f, 111.2): the engine's `createToken.attachTo`. */
  'attached',
  /** "For each of up to X target creatures, create a ... Aura token ... attached to that creature" (Smoke Spirits' Aid, CR 608.2c): the engine's `createToken.attachToEachTarget`. */
  'attachedEach',
  /** "Create a 2/2 ... token. When that token leaves the battlefield, put the exiled card into your hand." (CR 603.7, 603.7c): the engine's `createToken.exiledToHandWhenLeaves`. */
  'leavesReturnsExiled',
  /** "... exile all tokens created with it" (CR 607.2a, Arcane Artisan): the engine's `createToken.linked`, remembered as `GameObject.createdWith`. */
  'linkedTokens',
] as const;
export type TokenKind = (typeof TOKEN_KINDS)[number];

export const AMOUNT_KINDS = [
  'number',
  'x',
  'powerOf',
  /** "Equal to its base power" (CR 208.4b, Curie): the engine's `basePowerOf`. */
  'basePowerOf',
  'manaValueOf',
  /** "For each of that spell's colors" (CR 105.2, issue 145): the engine's `colorsOf`. */
  'colorsOf',
  /** "The difference" between a number and a mana value (D-151): the engine's `shortfall`. */
  'shortfall',
  /** "The difference" between a number and a player's poison counters (CR 122.1, 107.1b): the engine's `poisonShortfall`. */
  'poisonShortfall',
  'countOf',
  /** "For each time it was kicked" (CR 702.33c): the engine's `timesKicked`. */
  'timesKicked',
  /** "For each time its squad cost was paid" (CR 702.157a): the engine's `timesSquadPaid`. */
  'timesSquadPaid',
  /** "The number of times this creature has mutated" (CR 702.140c, 730.2): the engine's `timesMutated`. */
  'timesMutated',
  /** "The amount of mana spent to cast it", "for each mana from an artifact source spent to cast it" (CR 601.2h, D-183): the engine's `manaSpent`. */
  'manaSpent',
  /** "The total life lost this way" (CR 702.101a, D-120): the engine's `lifeLostThisWay`. */
  'lifeLostThisWay',
  /** "The life that player lost this turn" (CR 119.3, D-365): the engine's `lifeLostThisTurn`, the whole amount of a `loseLife`. */
  'lifeLostThisTurn',
  /** "The number of creatures attacking them" (issue 101, CR 508.1b): the engine's `attackersOfAffected`, the whole amount of a `loseLife`. */
  'attackersOfAffected',
  /** "The number of cards in that player's hand" (CR 402.1): the engine's `cardsInHandOfAffected`, the whole amount of a `dealDamage` to players or a `mill` of each player. */
  'cardsInHandOfAffected',
  /** "Twice the number of nonbasic lands that player controls" (CR 109.4, 120.3): the engine's `permanentsOfAffected`, the whole amount of a `dealDamage` to players. */
  'permanentsOfAffected',
  'lifeGainedThisTurn',
  /** "The amount of life you lost this turn" (Betor, CR 119.3): the engine's `controllerLifeLostThisTurn`, the controller's own life lost, valid anywhere an amount is. */
  'controllerLifeLostThisTurn',
  /** "Each 1 life your opponents have lost this turn" (Bloodsoaked Insight, CR 119.3): the engine's `opponentsLifeLostThisTurn`, the total the controller's opponents lost. */
  'opponentsLifeLostThisTurn',
  /** "Where X is the difference" between the starting life total and yours (Shadow of Mortality, CR 119.1, 903.7): the engine's `lifeBelowStarting`. */
  'lifeBelowStarting',
  /** "The amount of life you gained this turn or the amount of life you lost this turn, whichever is greater" (CR 119.3): the engine's `lifeGainedOrLostThisTurn`. */
  'lifeGainedOrLostThisTurn',
  /** "The greatest power among creatures you controlled as you cast this spell" (CR 601.2i): the engine's `asCast`, worked out when the spell is cast. */
  'asCast',
  'lifeGainedAndLostThisTurn',
  'enteredThisTurn',
  'diedThisTurn',
  /** "-X/-X", "+2/+2 for each ..." (D-115): a multiple of an amount, only as a power or toughness. */
  'times',
  /** "That creature's toughness" (D-131): the engine's `toughnessOf`. */
  'toughnessOf',
  /** "For each +1/+1 counter on it" (D-131): the engine's `countersOn`. */
  'countersOn',
  /** "The greatest power among creatures you control", "the total power of creatures you control" (D-131): the engine's `aggregate`. */
  'aggregate',
  /** "The greatest power among those creatures" of an attack batch trigger (CR 508.1): the engine's `attackersGreatestPower`. */
  'attackersGreatestPower',
  /** "Their total power" of an attack batch trigger (Vulpine Harvester, CR 508.1): the engine's amount `attackersTotalPower`. */
  'attackersTotalPower',
  /** "The greatest power among creatures sacrificed this way" (CR 701.21a, Shadowgrange Archfiend): the engine's `greatestAmongSacrificed`. */
  'greatestAmongSacrificed',
  /** "Your devotion to black" (CR 700.5, D-131): the engine's `devotion`. */
  'devotion',
  /** "The number of colors in your commander's color identity" (CR 903.4, D-131): the engine's `commanderColors`. */
  'commanderColors',
  /** "The greatest mana value among your commanders" (CR 903.3, 202.3, D-145): the engine's `commanderManaValue`. */
  'commanderManaValue',
  /** "The number of times you've cast your commander from the command zone this game" (CR 903.8, D-229): the engine's `commanderCasts`. */
  'commanderCasts',
  /** A player's current life total at resolution (CR 119.1). */
  'lifeTotalOf',
  /** "The difference between those players' life totals" (CR 119.1): the engine's `lifeTotalDifference`. */
  'lifeTotalDifference',
  /** "The highest life total among all players" (CR 119.1): the engine's `greatestLifeTotal`. */
  'greatestLifeTotal',
  /** "Half their library, rounded down" (CR 401.1, 701.17a): the engine's `cardsInLibraryOf`, the cards in a player's library. */
  'cardsInLibraryOf',
  /** "The damage dealt to target opponent this turn" (CR 120.3, 608.2c): the engine's `damageDealtToThisTurn`, from `TurnLog.damageTaken`. */
  'damageDealtToThisTurn',
  /** "The greatest number of artifacts an opponent controls" (CR 109.4, 608.2c): the engine's `greatestCountOfAnOpponent`. */
  'greatestCountOfAnOpponent',
  /** "For each player who lost life this turn" (CR 102.1, 608.2c): the engine's `playerCount` of a player selector. */
  'playerCount',
  /** "For each color among permanents you control" (CR 105.2, D-179): the engine's `colorsAmong`, a static ability's +N/+N or an effect's amount. */
  'colorsAmong',
  /** "The greatest power among creature cards in your graveyard" (CR 613.4c, 604.3): the engine's `greatestPowerAmong`, a static ability's +X/+0. */
  'greatestPowerAmong',
  /** "The exiled card's power" (CR 607.2a, 613.4c): the engine's `linkedExilePower`, a static ability's +X/+0. */
  'linkedExilePower',
  /** "The exiled creature card's power and Y is its toughness" (CR 208.1): `linkedExilePower` with `stat` and `creatureCards`. */
  'linkedExileCreaturePt',
  /** "The exiled card's mana value" (CR 607.2a, 202.3, 604.3): the engine's `linkedExileManaValue`, a characteristic-defining ability's amount. */
  'linkedExileManaValue',
  /** "For each land on the battlefield with the same name as the exiled card" (Strata Scythe, CR 201.2, 607.2a): the engine's `linkedExileNameCount`. */
  'linkedExileNameCount',
  /** "The greatest mana value among artifacts you control" (CR 202.3, 613.4c): the engine's `greatestManaValueAmong`, a static ability's +X/+0. */
  'greatestManaValueAmong',
  /** "The number of +1/+1 counters on lands you control" (CR 122.1, 604.3): the engine's `countersAmong`, a characteristic-defining ability's amount or a static ability's +N/+N. */
  'countersAmong',
  /** "The number of card types among cards in your graveyard" (CR 205.2a, D-518): the engine's `cardTypesAmong`. */
  'cardTypesAmong',
  /** "The number of different mana values among instant and sorcery cards in your graveyard" (CR 202.3, issue 121): the engine's `differentManaValuesAmong`. */
  'differentManaValuesAmong',
  /** "The number of differently named tokens you control" (CR 201.2, issue 101): the engine's `differentNamesAmong`. */
  'differentNamesAmong',
  /** "You control three or more creatures with different powers" (CR 208.1, Augur of Autumn): the engine's `differentPowersAmong`. */
  'differentPowersAmong',
  /** "For each creature type among creatures you control" (CR 205.3m): the engine's `creatureTypesAmong`. */
  'creatureTypesAmong',
  /** "The number of planeswalker types among planeswalkers you control" (CR 205.3j, Tam, the Possibility): the engine's `planeswalkerTypesAmong`. */
  'planeswalkerTypesAmong',
  /** "For each basic land type among lands you control" (CR 205.3i, Domain): the engine's `basicLandTypesAmong`. */
  'basicLandTypesAmong',
  /** "The number of different kinds of counters among permanents you control" (CR 122.1, Perrie, the Pulverizer): the engine's `counterKindsAmong`. */
  'counterKindsAmong',
  /** "The same number of each kind of counter" (CR 122.1, Denry Klin): the engine's `eachKindCount`, in the body of a `forEachCounterKind`. */
  'eachKindCount',
  /** "The greatest number of creatures you control that have a creature type in common" (CR 205.3m, Skemfar Shadowsage): the engine's `greatestSharedCreatureType`. */
  'greatestSharedCreatureType',
  /** "For each time it has attacked this turn" (CR 508.1, D-187): the engine's `timesAttacked`, a static ability's +N/+N. */
  'timesAttacked',
  /** "For each other creature on the battlefield that shares a creature type with it" (CR 205.3m, Coat of Arms): the engine's `sharedCreatureTypes`, a static ability's +N/+N. */
  'sharedCreatureTypes',
  /** "+1/+1 for each of its colors" (CR 105.2, Knight of New Alara): the engine's `colorsOfAffected`, a static ability's +N/+N. */
  'colorsOfAffected',
  /** "+1/+1 for each other creature you control with the same name as that creature" (CR 201.2, Mirror Box): the engine's `sameNameAsAffected`, a static ability's +N/+N. */
  'sameNameAsAffected',
  /** "For each card in its controller's hand" (CR 402.1, Righteous Authority): the engine's `affectedControllerHandSize`, a static ability's +N/+N. */
  'affectedControllerHandSize',
  /** "For each unspent mana you have" (CR 106.4, issue 81): the engine's `unspentMana`, a static ability's +N/+N. */
  'unspentMana',
  /** "For each unity counter on this enchantment" (CR 122.1, 613.4c): the engine's `countersOnSource`, a static ability's +N/+N. */
  'countersOnSource',
  /** "For each +1/+1 counter on it" of each creature a static ability affects (CR 122.1, 613.4c, Clamavus): the engine's `countersOnAffected`, a static ability's +N/+N. */
  'countersOnAffected',
  /** "For each Equipment attached to it" of each creature a static ability affects (CR 301.5, 613.4c, Bruenor Battlehammer): the engine's `attachedToAffected`, a static ability's +N/+N. */
  'attachedToAffected',
  /** "For each opponent whose life total is less than half their starting life total" (CR 119.1, 903.7): the engine's `opponentsBelowHalfStartingLife`, a static ability's +N/+N. */
  'opponentsBelowHalfStartingLife',
  /** "For each player who has lost the game" (CR 104.3, 800.4a): the engine's `playersLost`, a static ability's +N/+N. */
  'playersLost',
  /** "For each graveyard with seven or more cards in it" (CR 404.1, Master's Councillors): the engine's `graveyardsWithAtLeast`, a static ability's +N/+N. */
  'graveyardsWithAtLeast',
  /** "For each poison counter your opponents have" (CR 122.1, 102.2): the engine's `opponentsPoisonCounters`, a static ability's +N/+N or an effect's amount. */
  'opponentsPoisonCounters',
  /** "The greatest number of cards an opponent has drawn this turn" (CR 121.1, 614.12, Thought Sponge): the engine's `greatestCardsDrawnByAnOpponent`, an `entersWithCounters` count. */
  'greatestCardsDrawnByAnOpponent',
  /** "For each poison counter its controller has" (CR 122.1, Phyresis Outbreak): the engine's `affectedControllerPoison`, a `modifyPt` effect's amount. */
  'affectedControllerPoison',
  /** "Double the power and toughness of each creature you control" (CR 701.10, D-145): the engine's `affected` power or toughness amount. */
  'affected',
  /** "Half the number of ..., rounded down" (D-131): the engine's `half`. */
  'half',
  /** "Twice ...", "2 life for each ..." (D-131): the engine's `multiple`. */
  'multiple',
  /** "... minus 4" (CR 107.1b, D-321): the engine's `minus`, floored at 0. */
  'minus',
  /** "... plus ..." (D-131): the engine's `sum`. */
  'sum',
  /** "... or ..., whichever is greater" (CR 608.2c): the engine's `extreme`, the greater or the lesser of two or more amounts. */
  'extreme',
  /** "The difference between that creature's power and its toughness" (Jaws of Defeat, CR 608.2c): the engine's `difference`, the positive gap between two amounts. */
  'difference',
  /** "... minus the number of cards in your hand" (Mr. Foxglove, CR 107.1b): the engine's `subtract`, one amount less another, floored at 0. */
  'subtract',
  /** "The number of opponents you have" (CR 102.2): the engine's `opponentCount`. */
  'opponentCount',
  /** "The amount of damage dealt to this creature this turn by sources they controlled" (CR 120.3, Grothama, All-Devouring): the engine's `damageToThisThisTurn`. */
  'damageToThisThisTurn',
  /** "Each opponent you attacked this combat" (CR 702.121a, Melee): the engine's `opponentsAttackedThisCombat`. */
  'opponentsAttackedThisCombat',
  /** "The tapped creature's power" (CR 702.154a, Enlist): the engine's `enlistedPower`. */
  'enlistedPower',
  /** "That much" after cards were put somewhere (CR 608.2c, Valakut Exploration): the engine's `movedCount`. */
  'movedCount',
  /** "The total power of the cards exiled this way" (CR 208.1, 608.2c, Stitcher Geralf): the engine's `movedTotal`. */
  'movedTotal',
  /** "For each creature sacrificed / destroyed this way", "for each opponent who drew a card this way" (D-131): the engine's `thisWay`. */
  'thisWay',
  /** "For each opponent who has more life / cards in hand / creatures than you" (D-131): the engine's `opponentsWithMore`. */
  'opponentsWithMore',
  /** "If that player has more cards in hand than you, draw cards equal to the difference" (Slithermuse, CR 608.2c): the engine's `chosenPlayerLead`. */
  'chosenPlayerLead',
  /** "A number of basic land cards less than or equal to the difference" (Scholarship Sponsor, CR 608.2c): the engine's `statGapToMost`. */
  'statGapToMost',
  /** "X is the mana value of a commander you own on the battlefield or in the command zone" (Stinging Study, CR 903.3, 608.2d): the engine's `chosenValue`. */
  'chosenValue',
  /** "That much" for the damage that caused a trigger (D-133): the engine's `triggerDamage`. */
  'triggerDamage',
  /** Number of targets chosen for a spell in a cast trigger (D-574). */
  'triggerTargetCount',
  /** "X" in a cast trigger (CR 107.3, 113.7a): the engine's `triggerSpellX`. */
  'triggerSpellX',
  /** "X" in a "when you cycle this card" trigger (CR 702.29a, 107.3, issue 81): the engine's `triggerCycleX`. */
  'triggerCycleX',
  /** "that many" in a "whenever one or more Sphinxes attack" trigger (issue 81): the engine's `triggerAttackerCount`. */
  'triggerAttackerCount',
  /** "for each creature blocking it" in a "whenever a Hero you control becomes blocked" trigger (CR 509.1h, She-Hulk, Wallbreaker): the engine's `blockersOfTriggerSubject`. */
  'blockersOfTriggerSubject',
  /** "for each opponent dealt damage" in a "whenever one or more Pirates deal damage to your opponents" trigger: the engine's `triggerDamagedPlayerCount`. */
  'triggerDamagedPlayerCount',
  /** "For each card type among those cards" (CR 205.2a, 603.2c): the engine's `cardTypesAmongTriggerCards`, of a batch `putIntoGraveyard` trigger. */
  'cardTypesAmongTriggerCards',
  /** "The total power of those creatures" of a `diesBatch` trigger (The Skullspore Nexus): the engine's `diedBatchTotalPower`. */
  'diedBatchTotalPower',
  /** "The number of profit votes" (CR 701.38a, D-194): the engine's `votesFor`. */
  'votesFor',
  'highestSecretNumber',
  /** "For each vote they received" (CR 701.38a, Círdan the Shipwright): the engine's `votesReceived`. */
  'votesReceived',
  /** "That many stun counters" for the votes for a creature (CR 701.38a, Trap the Trespassers): the engine's `votesForObject`. */
  'votesForObject',
  /** "For each card you've drawn this turn" (CR 121.1, D-450): the engine's `cardsDrawnThisTurn`. */
  'cardsDrawnThisTurn',
  /** "For each card you've discarded this turn" (CR 701.9a, Living Laser): the engine's `cardsDiscardedThisTurn`. */
  'cardsDiscardedThisTurn',
  /** "The greatest amount of damage dealt by a source to a permanent or player this turn" (CR 120.3, Impact Resonance): the engine's `greatestDamageThisTurn`. */
  'greatestDamageThisTurn',
  /** "For each creature that attacked this turn" (CR 508.1, Rowdy Research): the engine's `creaturesAttackedThisTurn`. */
  'creaturesAttackedThisTurn',
  /** "For each creature you controlled that dealt combat damage to a player this turn" (CR 510.2, Excess): the engine's `creaturesDealtCombatDamageThisTurn`. */
  'creaturesDealtCombatDamageThisTurn',
  /** "The number of opponents that were dealt combat damage this turn" (Tymna the Weaver, CR 510.2): `opponentsCombatDamagedThisTurn`. */
  'opponentsCombatDamagedThisTurn',
  /** "The number of opponents you attacked this turn" (CR 508.1b, 508.6, Korok, Liberated Rage): the engine's `opponentsAttackedThisTurn`. */
  'opponentsAttackedThisTurn',
  /** "For each {E} you've paid or lost this turn" (CR 107.14, Blaster Hulk): the engine's `energyPaidOrLostThisTurn`. */
  'energyPaidOrLostThisTurn',
  /** "The number of experience counters you have" (CR 122.1): the engine's `experienceCounters`. */
  'experienceCounters',
  /** "For each rad counter you have", "the total number of rad counters among players" (CR 122.1i, 728.1): the engine's `radCounters`. */
  'radCounters',
  /** "For each counter among players and permanents" (CR 122.1, 601.2f, Lumbering Megasloth): the engine's `countersOnPlayers` (with an `aggregate` of counters). */
  'countersOnPlayers',
  /** "The amount of {E} you have" (CR 107.14, 122.1, Razorfield Ripper): the engine's `energyCounters`. */
  'energyCounters',
  /** "That excess damage" of the creature a combat damage trigger is about (CR 120.10, Overclocked Electromancer): the engine's `damagedExcessThisTurn`. */
  'damagedExcessThisTurn',
  /** "The number of creatures in your party" (CR 700.8): the engine's `partySize`, an effect's amount, a cost reduction's, a condition's (a full party) or a characteristic-defining ability's. */
  'partySize',
  /** "Each suspended card you own" (CR 702.62b): the engine's `suspendedCards`. */
  'suspendedCards',
  /** "~'s power is equal to the greatest number noted for it this turn" (CR 604.3, Bell Borca): the engine's `greatestNoted`, a characteristic-defining ability's. */
  'greatestNoted',
  /** "The number of instant and sorcery spells you've cast this turn" (CR 601.2i, D-638): the engine's `spellsCastThisTurn`. */
  'spellsCastThisTurn',
  /** "The greatest mana value among instant and sorcery spells you've cast this turn" (CR 202.3, 601.2i, D-646): the engine's `greatestManaValueCast`. */
  'greatestManaValueCast',
  /** "The total mana value of other spells you've cast this turn" (CR 202.3, 601.2i): the engine's `totalManaValueCast`. */
  'totalManaValueCast',
  /** "The number of cards that were put into your graveyard from your hand or library this turn" (issue 102, CR 404.1): the engine's `cardsToGraveyardThisTurn`. */
  'cardsToGraveyardThisTurn',
  /** "For each creature sacrificed this way" for the additional cost of a spell (CR 118.8, D-491) or the cost of an activated ability (CR 602.2b, D-583): the engine's `sacrificedAsCost`. */
  'sacrificedAsCost',
  /** "The sacrificed creature's toughness" of an emerge cost (CR 702.119a): the engine's `emergeSacrificedToughness`. */
  'emergeSacrificedToughness',
  /** The creatures sacrificed for the casualty cost of a spell (CR 702.153a): the engine's `casualtyPaid`. */
  'casualtyPaid',
  /** The conspire costs paid for a spell (CR 702.78a, 702.78b): the engine's `conspirePaid`. */
  'conspirePaid',
  /** "For each card exiled this way" for a spell's additional cost (D-575): the engine's `exiledAsCost`. */
  'exiledAsCost',
  /** "The revealed card's mana value" for a spell's additional cost (CR 608.2h, Calamity of the Titans): the engine's `revealedCard`. */
  'revealedCard',
  /** "Put charge counters equal to its power" (CR 702.184a, Station): the engine's `tappedAsCostPower`, the power of the creature tapped for the cost. */
  'tappedAsCostPower',
  /** "Put X +1/+1 counters on it, where X is the number of charge counters removed this way" (CR 602.2b, 122.1, Geometric Nexus): the engine's `countersRemovedAsCost`, the counters the cost took off the source. */
  'countersRemovedAsCost',
  /** "When this creature enters, draw X cards" (CR 107.3m, Hylda group 3): the engine's `enteredX`, the X of the spell the permanent came from. */
  'enteredX',
  /** "When this creature becomes monstrous, goad up to X target creatures" (CR 701.37c, Death Kiss): the engine's `monstrousX`, the X of the monstrosity that made the permanent monstrous. */
  'monstrousX',
  /** "When this creature is turned face up, all creatures get -X/-X until end of turn" (CR 702.37e, 107.3, Bane of the Living): the engine's `turnedUpX`, the X paid for the morph cost that turned the permanent face up. */
  'turnedUpX',
  /** "Where X is the life paid as this artifact entered" (CR 119.4, 614.12): the engine's `lifePaidAsEntered`, the amount a permanent paid for "pay any amount of life". */
  'lifePaidAsEntered',
  /** "For each Aura you controlled that was attached to it" (D-654, CR 603.10a): the engine's `aurasAttachedToTriggerSubject`. */
  'aurasAttachedToTriggerSubject',
  /** "Scry X, where X is the result" (CR 706.2, Galadriel group 3): the engine's `dieResult` amount, the natural result of the die rolled earlier in the resolution. */
  'dieResult',
  /** "The other result" of two dice rolled and one result chosen (Reckless Endeavor, CR 706.3): the engine's `otherDieResult` amount. */
  'otherDieResult',
  /** "For each even result" of dice rolled together (Luck Bobblehead, CR 706.2): the engine's `diceResultCount` amount. */
  'diceResultCount',
  /** "For each mana from Treasures spent to activate this ability" (Mr. House, CR 602.2b): the engine's `manaSpentOnAbility` amount. */
  'manaSpentOnAbility',
  'coinFlipsMade',
  'coinFlipsWon',
  'coinFlipsHeads',
  'coinFlipsLost',
  'chosenNumber',
  'bound',
] as const;
export type AmountKind = (typeof AMOUNT_KINDS)[number];

/** Where a searched-for card may be put: the AST's three, and the zones other cards ask for. */
export const SEARCH_DESTINATION_KINDS = [
  'battlefield',
  'hand',
  'graveyard',
  'library',
  // CR 701.24b, 401.7: the card found stays in the library and is put Nth from the top once the rest is shuffled (`SearchDestination.position`).
  'libraryNth',
  'exile',
  // CR 122.6, 614.1c: the card put onto the battlefield enters with counters on it (`SearchDestination.withCounters`, Neoform).
  'withCounters',
  // CR 608.2g, 118.9, 701.23: "cast that card without paying its mana cost" (`SearchDestination` `cast`): the card found is cast as the search resolves.
  'cast',
] as const;
export type SearchDestinationKind = (typeof SEARCH_DESTINATION_KINDS)[number];

/** The alternative ways to cast a spell the `castSpell` action names (CR 118.9, D-121). */
export const CAST_ALTERNATIVE_KINDS = [
  'flashback',
  'free',
  'overload',
  'evoke',
  'dash',
  'warp',
  'bestow',
  'mutate',
  'spectacle',
  'freerunning',
  'prowl',
  'escape',
  'harmonize',
  'disturb',
  'madness',
  'miracle',
  'foretell',
  // Airbend (CR 701.65a): {2} rather than the mana cost, of a card the permission of `mayPlay.airbend` names.
  'airbend',
  'morph',
  'disguise',
  'tapPermanents',
  'retrace',
  'jumpStart',
  'sacrificeFromGraveyard',
  'sacrificePermanents',
  'payLife',
  'payMana',
  'impending',
  'blitz',
  'awaken',
  'cleave',
  'sneak',
  'returnPermanents',
  'webSlinging',
  // "Rather than pay the mana cost of the next spell you cast this turn, you may pay life equal to that spell's mana value": granted by an effect, not listed on a face.
  'lifeForMana',
  // Issue 105 (Nissa, Worldsoul Speaker): energy rather than the mana cost, granted by a static ability of a permanent.
  'energyGrant',
  // Fist of Suns: a fixed mana cost rather than the mana cost, granted by a static ability of a permanent (`grantManaAlternative`).
  'manaGrant',
] as const;
export type CastAlternativeKind = (typeof CAST_ALTERNATIVE_KINDS)[number];

/**
 * One thing the engine may or may not run, named `<dimension>:<value>`: the unit a parser lowering
 * declares in `needs`, and the unit a "not runnable" diagnostic reports. Dimensions with a closed
 * AST type are typed by it, so a misspelt `effect:` or `keyword:` fails to compile.
 * `manaCost:` is a cost of a mana ability (CR 605.1a), `cost:` one of any other activated ability.
 */
export type FeatureRef =
  | `ability:${Ability['kind'] | AbilityFeatureKind}`
  | `effect:${Effect['kind']}`
  | `trigger:${Trigger['kind'] | TriggerFeatureKind}`
  | `keyword:${Keyword['kind']}`
  | `replacement:${Replacement['kind']}`
  | `cost:${Cost['kind']}`
  | `manaCost:${Cost['kind']}`
  | `selector:${SelectorKind}`
  | `condition:${ConditionKind}`
  | `duration:${DurationKind}`
  | `static:${StaticKind}`
  | `staticSubject:${StaticSubjectKind}`
  | `manaProduction:${ManaProduction['kind']}`
  | `manaAlso:${Effect['kind']}`
  | `token:${TokenKind}`
  | `amount:${AmountKind}`
  | `searchDestination:${SearchDestinationKind}`
  | `castAlternative:${CastAlternativeKind}`
  | `layout:${string}`;

export type FeatureDimension = FeatureRef extends `${infer D}:${string}` ? D : never;

type KindTable<T extends string> = { readonly [K in T]: true };

const ABILITY_TABLE: KindTable<Ability['kind'] | AbilityFeatureKind> = {
  level: true,
  stationLevel: true,
  levelBand: true,
  solved: true,
  staticCondition: true,
  costReducedIf: true,
  ifGiftPromised: true,
  ifKicked: true,
  extraTurnAtEndStep: true,
  extraTurnAfterControlledTurn: true,
  ifCastInOwnMain: true,
  additionalCostChoice: true,
  selfCostReducedIf: true,
  costReducedBy: true,
  costIncreasedBy: true,
  costReducedIfTargets: true,
  costReducedByTargetPower: true,
  costReducedByTargetColors: true,
  oncePerTurn: true,
  manaAsInstant: true,
  manaDiscardHand: true,
  forecast: true,
  timesPerTurn: true,
  activatedXNotZero: true,
  activatedXFromLinkedExile: true,
  exhaust: true,
  activatorOpponents: true,
  activatorAttackedPlayer: true,
  activatorAnyPlayer: true,
  activatedAlsoInGraveyard: true,
  manaInstead: true,
  manaSpendOnly: true,
  manaSpendOnlyChosenType: true,
  manaSpendOnlyOrLegendary: true,
  manaSpendOnlyXCost: true,
  manaSpendOnlyAbilities: true,
  manaSpendOnlyMonocolored: true,
  manaSpendOnlyNotGeneric: true,
  manaSpendOnlyTypesOrSubtypes: true,
  manaSpendOnlyFromGraveyard: true,
  manaSpendOnlyNotOwned: true,
  manaSpendOnlyCommander: true,
  manaSpendOnlyColorless: true,
  manaSpendOnlyColorlessKind: true,
  manaSpendOnlyDevoid: true,
  manaSpendOnlyLegendary: true,
  manaSpendOnlyMulticolored: true,
  manaSpendOnlyTurnFaceUp: true,
  manaSpendOnlyForetell: true,
  spendOnlyChosenColor: true,
  manaCountOwnCounters: true,
  manaPutCounter: true,
  removeCountersX: true,
  functionsInGraveyard: true,
  functionsInExile: true,
  functionsInCommandZone: true,
  alsoFunctionsInCommandZone: true,
  doOnlyOnceEachTurn: true,
  entersNotPlayed: true,
  manaSpentRider: true,
  manaDistinctColors: true,
  manaColorSubset: true,
  manaSpentRiderCopy: true,
  manaSpentRiderCopyAbility: true,
  manaSpentRiderCounters: true,
  manaSpentRiderExile: true,
  manaSpentRiderUncounterable: true,
  nextSpellUncounterable: true,
  nextSpellAffinity: true,
  nextSpellFree: true,
  nextSpellEvery: true,
  manaToChosenPlayer: true,
  mayPlayFromGraveyard: true,
  chooseAmongMoved: true,
  chooseAmongMovedExile: true,
  chooseEachGraveyardBattlefield: true,
  chooseAmongSacrificed: true,
  chooseAlsoGraveyard: true,
  chooseHandOrCommand: true,
  chooseMinCardTypes: true,
  chooseDifferentNames: true,
  chooseOnePerCardType: true,
  chooseTotalManaValueAtMost: true,
  chooseTotalPowerAtMost: true,
  chooseExileUntilLeaves: true,
  choosePerOpponent: true,
  copyPtAmounts: true,
  lookTakeKinds: true,
  lookTakeChosenSplit: true,
  lookTakeFromPlayer: true,
  lookTakeNothing: true,
  lookTakePutBack: true,
  dealDamageFromEachPower: true,
  dealDamageFromTargets: true,
  divideOwnPower: true,
  chooseFromGraveyardOf: true,
  lookTakeReveal: true,
  tokensSwap: true,
  chooseRevealedHand: true,
  exileTopRandomOpponent: true,
  exileTopBottom: true,
  exileTopExceptBottom: true,
  exileUntilFoundCount: true,
  exileTopEachPlayerLooked: true,
  mayExileTop: true,
  mayPlayWhenCast: true,
  lookTakeManifest: true,
  lookReorderFromPlayer: true,
  lookSplitTop: true,
  moveOwnersArrange: true,
  moveRestToBottomRandom: true,
  moveBeneathTop: true,
  moveWithCountersAmount: true,
  moveWithCountersIfX: true,
  chooseFromCommandZone: true,
  chooseFromDefendersHand: true,
  enterAttackingThis: true,
  targetChosenByControllerOf: true,
  targetChosenByAnOpponent: true,
  chooseFromExileOwnedBy: true,
  moveFaceDownLand: true,
  manifestFromHand: true,
  moveFaceDownMorph: true,
  megamorph: true,
  morphSacrifice: true,
  morphReturn: true,
  revealUntilCount: true,
  destroyOneAtRandom: true,
  putOnTopByPlayer: true,
  revealUntilGraveyard: true,
  revealUntilRestHand: true,
  revealUntilRestExile: true,
  revealUntilEachPlayer: true,
  putFromHandOnBottomAny: true,
  putFromHandOnBottomCount: true,
  putFromHandOnBottomAll: true,
  handCardsAnyNumber: true,
  castFreeFromGraveyard: true,
  castFreeAnyGraveyard: true,
  castFreeCreatureGains: true,
  castFreeDiscardInstead: true,
  castFreeEnergyForMana: true,
  castFreeLifeForMana: true,
  castSuspendCost: true,
  castFreeTotalManaValue: true,
  castFreeManaValueBelow: true,
  castFreeFromHand: true,
  lookRevealCastFree: true,
  mayPlayOneLifeForMana: true,
  mayPlayConditional: true,
  copySpellPermanentGains: true,
  copySpellExcept: true,
  copySpellBothGain: true,
  castPayingFromLinkedExile: true,
  castFreeManaValueOfTarget: true,
  mayCastChosenFromGraveyard: true,
  chosenByOpponent: true,
  chosenByTriggerPlayer: true,
  chooseStartsDid: true,
  lookTakeAlsoHand: true,
  spellXAtMost: true,
  copyEntersWithX: true,
  copyEntersAddsTypes: true,
  copyEntersTapped: true,
  copyEntersKeepsOwn: true,
  copyEntersManaSpent: true,
  populateTapped: true,
  copyEntersFromGraveyard: true,
  copyEntersFromExile: true,
  becomeCopyWithThisAbility: true,
  copyEntersExilesTwo: true,
  copyEntersAddsStatics: true,
  copyEntersAddsTriggered: true,
  copyEntersAddsActivated: true,
  copyEntersSetsTypes: true,
  castFromTopAsThoughFlash: true,
  playFromExiledOwned: true,
  playFromExiledNotOwned: true,
  exileFromZone: true,
  spareDestroysRest: true,
  copyEntersWhenYouDo: true,
  copyAsTurnedFaceUp: true,
  copyEntersUntilFaceDown: true,
  exchangeTextBoxAsEnters: true,
  exchangeControlOfSpell: true,
  resolvesWithIllegalTarget: true,
  gainControlOfSpell: true,
  dealDamageUnpreventable: true,
  dealtDamageToPlayerBySourceController: true,
  exchangeControlOfTwoTargets: true,
  gainControlWhileTapped: true,
  lookTakeAll: true,
  lookTakeAny: true,
  lookTakePayLife: true,
  lookTakeRestMoved: true,
  lookTakeTotalAtMost: true,
  movedSharesTypeWithSpell: true,
  objectMatchesOnBattlefield: true,
  objectMatchesTriggerCard: true,
  objectMatchesTargetsOfStack: true,
  delayedReturnToCommandZone: true,
  moveToCommandZone: true,
  delayedReturnToHand: true,
  delayedDestroy: true,
  modeCost: true,
  modeAllOrNone: true,
  modeDifferentTargets: true,
  modeRandom: true,
  modeRandomUnlessDiscarded: true,
  modeMaxTriggerSpellModes: true,
  opponentsControlling: true,
  spellPermanentOrCard: true,
  escalateTapCost: true,
  kickerX: true,
  commanderNinjutsu: true,
  kickerSacrifice: true,
  kickerTap: true,
  additionalExileX: true,
  emerge: true,
  moveChoosePlayers: true,
  attackTaxUntil: true,
  sacrificeX: true,
  unlessSacrificeAmount: true,
  tapCostX: true,
  exileFromGraveyardX: true,
  exileFromGraveyardManaValueX: true,
  exileFromSingleGraveyard: true,
  tokensInsteadEveryPlayer: true,
  energyCostX: true,
  discardCostX: true,
  discardManaValueOfTarget: true,
  optionalSacrifice: true,
  additionalSacrificeCount: true,
  optionalBlight: true,
  optionalGraveyardExile: true,
  optionalWaterbend: true,
  optionalCollectEvidence: true,
  optionalRemoveCountersReduction: true,
  activatedWaterbend: true,
  sacrificeOneOrMore: true,
  sacrificeEach: true,
  sacrificeDifferentNames: true,
  reflexiveModal: true,
  reflexivePaid: true,
  reflexiveRoll: true,
  reflexiveCarriesTarget: true,
  mayPayExiling: true,
  payZeroPays: true,
  reflexiveMoved: true,
  reflexiveIfMoved: true,
  reflexiveMovedFrom: true,
  reflexivePerThisWay: true,
  attachedToMoved: true,
  delayedReturnAttached: true,
  delayedDiesIfDamageDealt: true,
  wouldDieMayPay: true,
  wouldDieCounters: true,
  commanderCostReduction: true,
  enterTransformed: true,
  putWithSource: true,
  moveHostTypes: true,
  moveAsAura: true,
  moveAsCreature: true,
  attachedCardChoice: true,
  moveControlledBy: true,
  flashSacrificeRider: true,
  flashTapCost: true,
  flashManaCost: true,
  activateOnlyIf: true,
  xCost: true,
  modal: true,
  keyword: true,
  static: true,
  replacement: true,
  triggered: true,
  activated: true,
  mana: true,
};
const EFFECT_TABLE: KindTable<Effect['kind']> = {
  sequence: true,
  chooseObjects: true,
  grantPlayerHexproof: true,
  playerCantLose: true,
  playerDamageLifeFloor: true,
  playerKeepsUnspentMana: true,
  grantCastAsThoughFlash: true,
  grantInstantSpeedLoyalty: true,
  grantPlayFromLibraryTop: true,
  grantEntersWithCounters: true,
  grantPlayerManaAbility: true,
  grantPlayerProtectionEverything: true,
  grantPlayerProtectionFromChosenPlayer: true,
  grantProtectionFromPlayer: true,
  grantPlayerProtectionFromChosenColor: true,
  preventPlayerLifeTotalChange: true,
  playerCantCastSpells: true,
  playerCantGainLife: true,
  mill: true,
  manifest: true,
  turnFaceUp: true,
  turnFaceDown: true,
  putTopFaceDown: true,
  dealDamage: true,
  destroy: true,
  exile: true,
  sacrifice: true,
  keepOrSacrifice: true,
  balance: true,
  chooseParty: true,
  moveToZone: true,
  counter: true,
  draw: true,
  discard: true,
  exileOwnGraveyardCard: true,
  exileOwnHandCard: true,
  eachOpponentChoosesGraveyardCard: true,
  returnUnlessDraw: true,
  eachPlayerMayPutFromHand: true,
  eachPlayerReturnsFromGraveyard: true,
  sparePermanents: true,
  splitCostExiled: true,
  returnGraveyardPair: true,
  phaseOut: true,
  phaseIn: true,
  gainLevel: true,
  solve: true,
  becomeForetold: true,
  monstrosity: true,
  harness: true,
  renown: true,
  saddle: true,
  exileRandomFromGraveyard: true,
  chooseRandomFromGraveyard: true,
  randomSplit: true,
  exileRandomFromHand: true,
  becomeCopyOfCard: true,
  gainLife: true,
  setLifeTotal: true,
  exilePileShuffleBack: true,
  exilePileManifest: true,
  revealRandomFromHand: true,
  exchangeLifeWithPt: true,
  exchangePower: true,
  eachPlayerChoosesFromNext: true,
  lookPayLifeRedraw: true,
  exchangeLifeTotals: true,
  redistributeLifeTotals: true,
  loseLife: true,
  loseGame: true,
  winGame: true,
  meld: true,
  tap: true,
  tapForEachOpponent: true,
  untap: true,
  removeAllCounters: true,
  moveAllCounters: true,
  putCountersOf: true,
  moveCounter: true,
  removeChosenCounters: true,
  addChosenCounters: true,
  removeCounters: true,
  removeAllPlayerCounters: true,
  removeAllRadCounters: true,
  gainRad: true,
  resolveRadiation: true,
  gainEnergy: true,
  gainExperience: true,
  doublePlayerCounters: true,
  givePoison: true,
  increaseSpeed: true,
  noMaxHandSizeForGame: true,
  noMaxHandSizeUntilYourNextTurn: true,
  connive: true,
  createCopies: true,
  playersMay: true,
  repeatWhile: true,
  addMana: true,
  addCounters: true,
  doubleCounters: true,
  endure: true,
  modifyPt: true,
  setPt: true,
  switchPt: true,
  loseAllAbilities: true,
  loseHexproofShroud: true,
  loseKeywordEffect: true,
  setTypes: true,
  setColors: true,
  changeText: true,
  grantKeyword: true,
  grantAbility: true,
  restrict: true,
  goad: true,
  heldByCounter: true,

  suspect: true,
  endGoad: true,
  removeFromCombat: true,
  requireAttack: true,
  attackRandomOpponent: true,
  requireAttackSource: true,
  requireObjectsAttackSource: true,
  requireObjectsAttackPlayer: true,
  creaturesCantAttackYou: true,
  attackOnlyNearestOpponent: true,
  limitBlockers: true,
  requireBlockOf: true,
  blockTaxThisTurn: true,
  rememberDirection: true,
  restrictGroup: true,
  permanentsEnterTapped: true,
  doubleTokens: true,
  redirectOpponentTokens: true,
  gainControl: true,
  exchangeControl: true,
  exchangeControlOfAll: true,
  adapt: true,
  adaptAsThoughFresh: true,
  flickerWithAuras: true,
  exchangeTextBoxes: true,
  blockSameSector: true,
  returnControlToOwners: true,
  rotateControl: true,
  shuffle: true,
  exchangeHandAndLibrary: true,
  rollDie: true,
  pickDieResult: true,
  eachPlayerRollsBarHighest: true,
  controlBlocks: true,
  controlAttacks: true,
  coinFlip: true,
  repeatable: true,
  repeatProcess: true,
  clash: true,
  creaturesDontUntap: true,
  shuffleSelfAndBlocked: true,
  scry: true,
  surveil: true,
  explore: true,
  ownerPutsOnLibrary: true,
  lookAndReorder: true,
  lookAndSplit: true,
  revealAndSeparate: true,
  revealOpponentsChoose: true,
  separateMovedPiles: true,
  putFromHandOnTop: true,
  payLifeOrPutOnTop: true,
  putFromGraveyardOnTop: true,
  exchangeHandWithLibraryTop: true,
  secretNumbers: true,
  putFromHandOnBottom: true,
  cantAttackPlaneswalkers: true,
  youCantAttackPlayers: true,
  youCantSacrifice: true,
  choosePlayer: true,
  dealDamageToChosenPlayerOrPlaneswalker: true,
  cantBeBlockedByPlayer: true,
  createToken: true,
  search: true,
  attach: true,
  attachChosen: true,
  unattach: true,
  attachToRandomOpponent: true,
  attachToPlayer: true,
  transform: true,
  flip: true,
  conditional: true,
  counterUnlessPays: true,
  unlessPays: true,
  becomeCopy: true,
  preventDamage: true,
  redirectDamageTo: true,
  multiplyDamageThisTurn: true,
  multiplyDamageToPlayer: true,
  regenerate: true,
  mayPay: true,
  cascade: true,
  copySpell: true,
  copyStackObjects: true,
  exileOnResolve: true,
  doubleSpellX: true,
  exileSpellWithTimeCounters: true,
  returnThisSpellToHand: true,
  changeTarget: true,
  chooseNewTargets: true,
  revealTopHighestChangesTargets: true,
  storm: true,
  replicate: true,
  unearth: true,
  encore: true,
  cumulativeUpkeep: true,
  becomeMonarch: true,
  planechase: true,
  takeInitiative: true,
  earthbend: true,
  venture: true,
  extraTurn: true,
  reverseTurnOrder: true,
  skipTurns: true,
  skipNextUntapStep: true,
  controlNextTurn: true,
  sacrificeRandomPile: true,
  skipThisTurn: true,
  loseLifeManaValue: true,
  delayedTrigger: true,
  prepare: true,
  copyCardAndCast: true,
  copyCardByIdAndCast: true,
  exileUntilFound: true,
  exileTopOrTake: true,
  opponentChoosesCard: true,
  handCards: true,
  exilePiles: true,
  opponentsSacrificePile: true,
  exileTopAnyNumber: true,
  delayedCombatDamageTurn: true,
  delayedCombatDamageToPlayer: true,
  delayedCombatDamageBatchTurn: true,
  delayedDiesTurn: true,
  delayedLifeGainTurn: true,
  delayedEntersTurn: true,
  delayedBlocksTurn: true,
  delayedAttacksTurn: true,
  delayedAttacksPlayerWith: true,
  delayedCombatDamage: true,
  delayedDies: true,
  delayedLeaves: true,
  delayedLosesControl: true,
  forEachPlayer: true,
  coinFlipPerOpponent: true,
  repeat: true,
  forEachCreatedToken: true,
  forEachObject: true,
  forEachCounterKind: true,
  chooseCounterKind: true,
  delayedCast: true,
  delayedCopy: true,
  delayedAttackerPump: true,
  spellGainsKeyword: true,
  spellGainsAbility: true,
  removeTimeCounter: true,
  castExiled: true,
  may: true,
  reflexive: true,
  mayCast: true,
  mayCastSpells: true,
  mayCastHandFree: true,
  doubleNextCombatDamage: true,
  mayCastOneMilled: true,
  gainActivatedAbilitiesOf: true,
  gainFlashbackFromManaCost: true,
  gainUnearth: true,
  gainJumpStart: true,
  gainFlashbackToTarget: true,
  gainEscape: true,
  gainEscapeFromManaCost: true,
  lookAtTop: true,
  revealUntil: true,
  dealDividedDamage: true,
  preventDividedDamage: true,
  distributeCounters: true,
  dealDamageToSelf: true,
  dealDamageFromEach: true,
  dealDamageToController: true,
  exileFromTriggerCards: true,
  mayPlayCounterCard: true,
  putOneOfTriggerCards: true,
  copyOneOfTriggerCards: true,
  copyEachOfTriggerCards: true,
  fight: true,
  castFree: true,
  castCard: true,
  reselectAttack: true,
  assignControlToOpponents: true,
  villainousChoice: true,
  chooseOne: true,
  chooseCreatureType: true,
  chooseColor: true,
  chooseCardName: true,
  chooseCommanderValue: true,
  chooseNumber: true,
  addManaCombination: true,
  vote: true,
  secretNumberGuess: true,
  voteFor: true,
  eachPlayerChooses: true,
  ringTempts: true,
  pair: true,
  empowerJace: true,
  amass: true,
  populate: true,
  bolster: true,
  distributeCountersAmong: true,
  assimilate: true,
  bottomRevealed: true,
  blight: true,
  additionalLandDropThisTurn: true,
  damageCantBePreventedThisTurn: true,
  spellsCantBeCounteredThisTurn: true,
  moveCountersOnto: true,
  moveCounterFromThis: true,
  forgetLoyaltyActivations: true,
  loyaltyTimesThisTurn: true,
  yourPlaneswalkersLoyaltyTimesThisTurn: true,
  turnManaTrigger: true,
  createEmblem: true,
  delayedSacrifice: true,
  myriad: true,
  exileIfLeaves: true,
  exileIfDiesThisTurn: true,
  exileInsteadOfGraveyardThisTurn: true,
  exileYourCardsInsteadOfGraveyardThisTurn: true,
  shuffleEnteringFromExileThisTurn: true,
  proliferate: true,
  timeTravel: true,
  changeChosenCounter: true,
  removeSuspendedTime: true,
  eachPlayerChoosesDestroy: true,
  eachPlayerChoosesCounter: true,
  eachPlayerGainsChosenFromRight: true,
  chooseOnePerOpponentDestroy: true,
  shuffleOwnedRevealPut: true,
  shuffleOwnedRevealUntil: true,
  exileThenControllersRevealUntil: true,
  controllersMayExile: true,
  exileTop: true,
  mayPlay: true,
  becomePlotted: true,
  extraCombat: true,
  extraBeginningPhase: true,
  extraEndStep: true,
  enterAttacking: true,
  enterBlocking: true,
  exileUntilCast: true,
  revealTopCast: true,
  mayCastEachType: true,
  nextSpellModifier: true,
  nextSpellPayLife: true,
  playerSpellsCostLess: true,
  spellEntersWithCounters: true,
  revealTop: true,
  revealTopDuel: true,
  revealTopPayLife: true,
  revealTopAnyOpponentMay: true,
  revealTopCard: true,
  shareKeywords: true,
  endCombatPhase: true,
  endTheTurn: true,
  revealTopBranches: true,
  replaceEnchant: true,
  becomeAura: true,
  behold: true,
  payAnyAmount: true,
  payTogether: true,
};
const TRIGGER_TABLE: KindTable<Trigger['kind'] | TriggerFeatureKind> = {
  entersBattlefield: true,
  dies: true,
  destroyedByEffect: true,
  attacks: true,
  castSpell: true,
  landfall: true,
  upkeep: true,
  endStep: true,
  cleanupStep: true,
  permanentSacrificed: true,
  sacrificedSelf: true,
  sacrificedBatch: true,
  becomesAttached: true,
  becomesUnattached: true,
  becomesTapped: true,
  becomesUntapped: true,
  becomesMonstrous: true,
  becomesRenowned: true,
  becomesCrewed: true,
  transforms: true,
  mutates: true,
  finalChapterResolves: true,
  explores: true,
  fights: true,
  connives: true,
  evolves: true,
  turnedFaceUp: true,
  discarded: true,
  diesBatch: true,
  leavesBatch: true,
  entersBatch: true,
  leftGraveyard: true,
  exiledFromLibraryOrGraveyard: true,
  commanderToCommandZone: true,
  exiledBatch: true,
  phasedOutBatch: true,
  putIntoGraveyard: true,
  doorUnlocked: true,
  roomFullyUnlocked: true,
  exploits: true,
  creatureExploits: true,
  enlists: true,
  gainsControlOfThis: true,
  losesControlOfThis: true,
  becomesTarget: true,
  chapter: true,
  step: true,
  drawn: true,
  dealsCombatDamage: true,
  dealsDamage: true,
  noncombatDamageDealt: true,
  sourceDealsDamage: true,
  dealtDamageToPlayer: true,
  damageToPlayerPrevented: true,
  dealtDamage: true,
  leavesBattlefield: true,
  blocks: true,
  becomesBlocked: true,
  becomesUnblocked: true,
  becomesBlockedBy: true,
  state: true,
  tappedForMana: true,
  tapsForMana: true,
  combatDamageBatch: true,
  damageBatch: true,
  lifeGained: true,
  investigated: true,
  energyGained: true,
  lifeLost: true,
  countersAdded: true,
  lastCounterRemoved: true,
  countersRemoved: true,
  countersPut: true,
  attackBatch: true,
  unblockedAttackBatch: true,
  playerAttacksOpponent: true,
  choosesTargets: true,
  cycled: true,
  exerted: true,
  countersSpell: true,
  ringTempted: true,
  dungeonCompleted: true,
  expend: true,
  classLevel: true,
  crimeCommitted: true,
  proliferates: true,
  givesGift: true,
  tokenCreated: true,
  playsCard: true,
  activatesAbility: true,
  entersCausesTrigger: true,
  attacksCausesTrigger: true,
  scries: true,
  ownShuffle: true,
  surveils: true,
  searchesLibrary: true,
  milled: true,
  rollsHighest: true,
  rollsAtLeast: true,
  rollsDice: true,
  winsCoinFlip: true,
  removesCounterWhileExiled: true,
  winsClash: true,
  revealsDrawn: true,
  becomesMonarch: true,
  losesGame: true,
  interveningIf: true,
  alone: true,
  blocksCreature: true,
  blockedFilter: true,
  attacksAt: true,
  entersUntapped: true,
  leavesToAnyOf: true,
  triggerCondition: true,
  becomesTargetSpell: true,
  becomesTargetActivated: true,
  becomesTargetOrYou: true,
  castNth: true,
  castFirstOfKind: true,
  castNthOfKind: true,
  castDuringOpponentTurn: true,
  castDuringYourTurn: true,
  leftGraveyardDuringYourTurn: true,
  leavesWithoutDying: true,
  sacrificedDuringYourTurn: true,
  putIntoGraveyardFromHand: true,
  diesToOpponentsGraveyard: true,
  entersBattlefieldFromGraveyard: true,
  entersBattlefieldFromYourGraveyard: true,
  entersBattlefieldFromExile: true,
  entersBattlefieldNotFromYourHand: true,
  entersBattlefieldFromYourHand: true,
  entersBattlefieldAttachedToCreature: true,
  tappedBy: true,
  notAsAttacker: true,
  becomesTappedDuringYourTurn: true,
  becomesTappedFirstTime: true,
  tapBatch: true,
  entersFromGraveyard: true,
  activatesAbilityX: true,
  activatesAbilityOfSource: true,
  activatesAbilityLoyalty: true,
  activatesAbilityNinjutsu: true,
  activatesAbilitySacrificed: true,
  activatesAbilityLifePaid: true,
  activatesAbilityLoyaltyRemoved: true,
  countersAddedEach: true,
  countersAddedBatch: true,
  countersAddedByOpponent: true,
  lifeLostBatch: true,
  lifeLostDuringTheirTurn: true,
  lifeLostDuringYourTurn: true,
  surveilsFirstEachTurn: true,
  votingFinished: true,
  stepMonarch: true,
  stepEnchantedPlayer: true,
  stepFirstEachTurn: true,
  stepEnchantedController: true,
  castEnchantedPlayer: true,
  drawEnchantedPlayer: true,
  losesGameEnchantedPlayer: true,
  attackBatchEnchantedPlayer: true,
  attackBatchTotalPower: true,
  attackBatchExactly: true,
  attackBatchAttackedPlayers: true,
  playerAttacksOpponentOneOrMore: true,
  dealtDamageNoncombat: true,
  dealtDamageExcess: true,
  dealtDamageFirstTime: true,
  dealtDamageOpponentSource: true,
  discardedFirstTime: true,
  tokenCreatedFirstTime: true,
  cyclesCard: true,
  dealtDamageBySource: true,
  drawnFirstInDrawStep: true,
  drawnDuringTheirTurn: true,
  castSpellDuringTheirTurn: true,
};
const KEYWORD_TABLE: KindTable<Keyword['kind']> = {
  flying: true,
  firstStrike: true,
  doubleStrike: true,
  deathtouch: true,
  defender: true,
  haste: true,
  hexproof: true,
  hexproofFrom: true,
  shroud: true,
  indestructible: true,
  lifelink: true,
  menace: true,
  reach: true,
  trample: true,
  vigilance: true,
  flash: true,
  cycling: true,
  enchant: true,
  equip: true,
  fortify: true,
  reinforce: true,
  reconfigure: true,
  levelUp: true,
  kicker: true,
  buyback: true,
  offspring: true,
  squad: true,
  splice: true,
  flashback: true,
  prowess: true,
  ward: true,
  crew: true,
  station: true,
  protection: true,
  landwalk: true,
  fear: true,
  intimidate: true,
  shadow: true,
  horsemanship: true,
  changeling: true,
  devoid: true,
  partner: true,
  partnerWith: true,
  deckLimit: true,
  chooseBackground: true,
  partnerCharacterSelect: true,
  partnerFriendsForever: true,
  doctorsCompanion: true,
  companion: true,
  canBeCommander: true,
  compleated: true,
  ascend: true,
  storied: true,
  startYourEngines: true,
  soulbond: true,
  daybound: true,
  nightbound: true,
  exalted: true,
  annihilator: true,
  casualty: true,
  conspire: true,
  firebending: true,
  afflict: true,
  dredge: true,
  mobilize: true,
  fabricate: true,
  afterlife: true,
  soulshift: true,
  recover: true,
  modular: true,
  fading: true,
  rampage: true,
  ingest: true,
  renown: true,
  saddle: true,
  graft: true,
  bloodthirst: true,
  backup: true,
  persist: true,
  undying: true,
  infect: true,
  wither: true,
  toxic: true,
  splitSecond: true,
  typecycling: true,
  transmute: true,
  outlast: true,
  ninjutsu: true,
  multikicker: true,
  kickerAndOr: true,
  skulk: true,
  battleCry: true,
  mentor: true,
  evolve: true,
  bushido: true,
  flanking: true,
  extort: true,
  affinity: true,
  offering: true,
  undaunted: true,
  convoke: true,
  improvise: true,
  delve: true,
  cascade: true,
  demonstrate: true,
  retrace: true,
  jumpStart: true,
  aftermath: true,
  fuse: true,
  unearth: true,
  encore: true,
  scavenge: true,
  eternalize: true,
  embalm: true,
  devour: true,
  riot: true,
  unleash: true,
  sunburst: true,
  echo: true,
  cumulativeUpkeep: true,
  suspend: true,
  plot: true,
  storm: true,
  gravestorm: true,
  rebound: true,
  cipher: true,
  paradigm: true,
  replicate: true,
  gift: true,
  livingWeapon: true,
  exploit: true,
  champion: true,
  ravenous: true,
  jobSelect: true,
  forMirrodin: true,
  escalate: true,
  entwine: true,
  hideaway: true,
  vanishing: true,
  readAhead: true,
  dethrone: true,
  melee: true,
  training: true,
  enlist: true,
  myriad: true,
  decayed: true,
};
const REPLACEMENT_TABLE: KindTable<Replacement['kind']> = {
  entersTapped: true,
  entersWithCounters: true,
  entersTappedUnlessPays: true,
  entersTappedMayGainRad: true,
  entersTappedUnlessReveals: true,
  entersPrepared: true,
  asTurnedFaceUp: true,
  asTurnedFaceUpAttach: true,
  asTransforms: true,
  asTransformsEmblem: true,
  asEntersChoose: true,
  asAttachedChoose: true,
  asEntersRemoveCounters: true,
  asEntersTurnFaceDown: true,
  asEntersExile: true,
  asEntersDiscard: true,
  asEntersRollDice: true,
  asEntersEmblem: true,
  wouldDie: true,
  exileInsteadOfOpponentGraveyard: true,
  exileLinkedInsteadOfOpponentGraveyard: true,
  exileUncycledCyclingCardInsteadOfGraveyard: true,
  exileInsteadOfGraveyard: true,
  shuffleIntoLibraryInsteadOfGraveyard: true,
  exileInsteadOfYourGraveyard: true,
  exileUnlessCastWithMana: true,
  exileUncastEnteringInstead: true,
  lifeGainBonus: true,
  lifeGainDouble: true,
  lifeGainToLoss: true,
  lifeGainNone: true,
  lifeLossDouble: true,
  energyGainDouble: true,
  energyGainBonus: true,
  millPlus: true,
  rollDiceExtraIgnoreLowest: true,
  planechaseReplacement: true,
  copySpellExtra: true,
  proliferateDouble: true,
  coinFlipTwice: true,
  manaDouble: true,
  exploreAgain: true,
  loseGameInstead: true,
  countersPlus: true,
  countersDouble: true,
  countersHalve: true,
  playerCountersPlus: true,
  othersEnterWithCounters: true,
  tokensInstead: true,
  groupEntersUntapped: true,
  groupEntersTapped: true,
  groupEntersAsCreature: true,
  othersEnterAsCopyOfAttached: true,
  entersAsCopy: true,
  redirectDamage: true,
  damageBonus: true,
  damageDouble: true,
  damageMill: true,
  skipDraw: true,
  emptyLibraryDrawReturn: true,
  winInsteadOfDraw: true,
  keepOneLoyalty: true,
  drawInstead: true,
  drawRedirect: true,
  drawSplit: true,
  drawExileFromOpponent: true,
  drawRevealUntil: true,
  umbraArmor: true,
};
const MANA_PRODUCTION_TABLE: KindTable<ManaProduction['kind']> = {
  byEffects: true,
  fixed: true,
  anyColor: true,
  commanderIdentity: true,
  chosenColor: true,
  oneOf: true,
  couldProduce: true,
  combination: true,
  anyCombination: true,
  anyColorDevotion: true,
  anyColorAmount: true,
  anyColorAmong: true,
  anyCombinationAmount: true,
  anyCombinationTapped: true,
  anyCombinationRemoved: true,
  anyOneColorSacrificed: true,
  perCounterRemoved: true,
  perSacrificedManaValue: true,
  perExiledManaValue: true,
  eachColorAmong: true,
  producedType: true,
};
const COST_TABLE: KindTable<Cost['kind']> = {
  mana: true,
  tap: true,
  untap: true,
  unattachThis: true,
  exert: true,
  payLife: true,
  payXLife: true,
  discardX: true,
  exileFromHand: true,
  exileHandCards: true,
  exileAnyFromGraveyard: true,
  sacrifice: true,
  discard: true,
  behold: true,
  discardThis: true,
  revealThis: true,
  revealChosenPlayer: true,
  exileThis: true,
  tapCreatures: true,
  tapPermanents: true,
  tapPermanentsX: true,
  removeCountersAnyNumber: true,
  untapPermanents: true,
  blight: true,
  waterbend: true,
  collectEvidence: true,
  removeCountersReduction: true,
  exileFromGraveyard: true,
  putLinkedExileInGraveyard: true,
  putOpponentExileInGraveyard: true,
  removeCounters: true,
  removeAllCounters: true,
  rollDie: true,
  loyalty: true,
  putCounters: true,
  mill: true,
  energy: true,
  energyAmount: true,
  returnToHand: true,
  exilePermanent: true,
};

/**
 * Every value each dimension could ever hold, supported or not. A lowering may only name these
 * (`layout:` is open: layouts are Scryfall strings). The parser's dimension test walks its
 * lowerings against this table, so a misspelt reference fails the build.
 */
export const FEATURE_VALUES: Readonly<
  Record<Exclude<FeatureDimension, 'layout'>, readonly string[]>
> = {
  ability: Object.keys(ABILITY_TABLE),
  effect: Object.keys(EFFECT_TABLE),
  trigger: Object.keys(TRIGGER_TABLE),
  keyword: Object.keys(KEYWORD_TABLE),
  replacement: Object.keys(REPLACEMENT_TABLE),
  cost: Object.keys(COST_TABLE),
  manaCost: Object.keys(COST_TABLE),
  manaProduction: Object.keys(MANA_PRODUCTION_TABLE),
  manaAlso: Object.keys(EFFECT_TABLE),
  selector: SELECTOR_KINDS,
  condition: CONDITION_KINDS,
  duration: DURATION_KINDS,
  static: STATIC_KINDS,
  staticSubject: STATIC_SUBJECT_KINDS,
  token: TOKEN_KINDS,
  amount: AMOUNT_KINDS,
  searchDestination: SEARCH_DESTINATION_KINDS,
  castAlternative: CAST_ALTERNATIVE_KINDS,
};

function supportedList(dimension: FeatureDimension): readonly string[] {
  switch (dimension) {
    case 'ability':
      return [...SUPPORTED_FEATURES.abilityKinds, ...SUPPORTED_FEATURES.abilityFeatures];
    case 'effect':
      return SUPPORTED_FEATURES.effectKinds;
    case 'trigger':
      return [...SUPPORTED_FEATURES.triggerKinds, ...SUPPORTED_FEATURES.triggerFeatures];
    case 'keyword':
      return SUPPORTED_FEATURES.keywordKinds;
    case 'replacement':
      return SUPPORTED_FEATURES.replacementKinds;
    case 'cost':
      return SUPPORTED_FEATURES.costKinds;
    case 'manaCost':
      return SUPPORTED_FEATURES.manaAbilityCostKinds;
    case 'manaProduction':
      return SUPPORTED_FEATURES.manaProductionKinds;
    case 'manaAlso':
      return SUPPORTED_FEATURES.manaAbilityAlsoKinds;
    case 'selector':
      return SUPPORTED_FEATURES.selectorKinds;
    case 'condition':
      return SUPPORTED_FEATURES.conditionKinds;
    case 'duration':
      return SUPPORTED_FEATURES.durationKinds;
    case 'static':
      return SUPPORTED_FEATURES.staticKinds;
    case 'staticSubject':
      return SUPPORTED_FEATURES.staticSubjectKinds;
    case 'token':
      return SUPPORTED_FEATURES.tokenKinds;
    case 'amount':
      return SUPPORTED_FEATURES.amountKinds;
    case 'searchDestination':
      return SUPPORTED_FEATURES.searchDestinationKinds;
    case 'castAlternative':
      return SUPPORTED_FEATURES.castAlternatives;
    case 'layout':
      return SUPPORTED_FEATURES.layouts;
    default: {
      const unreachable: never = dimension;
      return unreachable;
    }
  }
}

/** Splits `effect:createToken` into its dimension and value. */
export function splitFeatureRef(ref: FeatureRef): { dimension: FeatureDimension; value: string } {
  const at = ref.indexOf(':');
  return { dimension: ref.slice(0, at) as FeatureDimension, value: ref.slice(at + 1) };
}

/** True when `ref` names a value its dimension could hold (a typo in a lowering is not "known"). */
export function isKnownFeature(ref: FeatureRef): boolean {
  const { dimension, value } = splitFeatureRef(ref);
  if (dimension === 'layout') return value.length > 0;
  return FEATURE_VALUES[dimension].includes(value);
}

/** True when the engine runs `ref` today, as declared in SUPPORTED_FEATURES. */
export function isFeatureSupported(ref: FeatureRef): boolean {
  const { dimension, value } = splitFeatureRef(ref);
  return supportedList(dimension).includes(value);
}
