/**
 * The clause IR (D-063, `docs/proposals/parser-architecture.md` section 3.3): what an ability's
 * text says, between the words and the engine AST. It says what the text says, never how the
 * engine runs it (no `TargetSpec`, no `ObjectRef`); every node has a span and the id of the phrase
 * rule that produced it. `raw` variants exist only so a piece that was recognised but not
 * understood can be reported precisely, and lowering always rejects them.
 *
 * Differences from the proposal's sketch, all additive:
 * - D-063 amendments: `IrCondition.test` has `and`/`or`/`not`, `IrFilter` has `anyOf`.
 * - the types the sketch names but does not define (`IrCounterSpec`, `IrManaSpec`, `IrZoneSpec`,
 *   `IrDestinationList`) are defined here, and `IrNounList` is added for "A, B and C" operands;
 * - `IrFilter.player` and `IrFilter.anyTarget` say that a target noun is a player or "any target"
 *   (CR 115.4), which the sketch's filter fields cannot;
 * - `IrAbility` `replacement` has an optional `instead`: "~ enters tapped" has no second part;
 * - stage P1: `IrManaSpec` has `oneOf`, `IrCondition` has `opponentsAtLeast`. A replacement's
 *   event clause carries its "unless X" as `condition: not(X)`: the replacement applies when X is
 *   false, so one polarity serves "if" and "unless" and lowering strips the `not`.
 * - stage P2: `IrPtChange` ("+1/+1") and `IrFlag` ("reveal", "then shuffle") are clause arguments,
 *   `IrZoneSpec` has a `count` (the cards a search puts there) and `IrKeyword` a `cost`
 *   (Cycling {2}).
 * - stage P3: `IrStaticEffect` has `grantQuoted` (a granted ability in quotes, recognised and
 *   not read); `IrNoun` has the `enchanted` and `equipped` determiners, read since then.
 * - stage P4: `IrCondition` has `kicked` ("~ was kicked", "it was kicked", CR 702.33d);
 *   `IrSentence` has `condition` ("If ~ was kicked, draw a card.") and `instead` (a sentence that
 *   ends "... instead"), both set only where a lowering handles them; an `IrNoun` for an attached
 *   permanent carries its type and supertype words in its filter ("enchanted legendary creature").
 * - stage P5: clause arguments for the continuous effects of a resolving spell or ability:
 *   `IrKeywordArg` ("gains flying"), `IrColorSpec` and `IrTypeList` ("becomes a blue Frog") and
 *   `IrBasePt` ("with base power and toughness 1/1"). The pronoun "it" is a noun (`det` `anaphor`,
 *   read by `noun.it`); the one place a pronoun is read inside a rule instead of being left to the
 *   binding pass is the flicker sentence (`effect.flicker`), as for the search rule.
 * - stage P6: `IrToken.copyOf` ("a token that's a copy of target creature", the noun bound like any
 *   other, CR 707.2), `IrTypeList.cardTypes` and `additive` ("becomes an artifact creature",
 *   CR 205.1b), `IrKeyword` params for the number of Crew, and a `zoneSpec` that names the control
 *   of a return to the battlefield (`whose`, CR 110.2a).
 * - stage P7a: `IrDamageScope`, the damage a prevention covers ("all combat damage", "the next 3
 *   damage", CR 615), as the clause argument `scope`; the duration "this turn" is the existing
 *   `thisTurn` scope.
 * - stage P11: `IrAmount` `manaValueOf` ("equal to that card's mana value"), `IrCostList` (the cost
 *   of "unless its controller pays {3}") and `IrNoun.of` on a graveyard ("target player's
 *   graveyard": det `each`, `of` the player, whose cards are selected by owner).
 * - stage P13: `IrCost` `discard` is "Discard a card" (a count), `IrCondition` has `controlCommander`
 *   and `IrStaticEffect` has `costReduction`, `additionalCost` and `freeCast`: the three statements
 *   about what a spell costs, which lower to the face's `additionalCosts` and `alternativeCosts` and
 *   to a `costReduction` static ability. `IrAmount` `countOf` is read ("for each creature you
 *   control", "equal to the number of lands you control") since then.
 * - stage P14: `IrManaSpec` has `combination` and `couldProduce`, `IrRestriction` has a `condition`
 *   ("Activate only if you control a Swamp."), and a granted ability in quotes that is a mana ability
 *   is read as `grantAbility` (an `IrQuotedAbility`), not kept as text; the hybrid mana cost is the
 *   rule `cost.mana-hybrid`, whose `IrCost` is a `mana` cost with symbols such as `R/W`.
 * - stage P15: `IrToken.keywords` ("a 1/1 white Spirit creature token with flying"), and an `IrNoun` may
 *   be "another target ..." (`other` on a target) and carry subtypes in its filter ("Plant creature",
 *   "Equipment"); a trigger's `sacrifice` actor may be `eachPlayer` ("a player sacrifices"); the choice
 *   of D-100 is `IrChoiceArg` (the replacement "As ~ enters, choose a creature type"), `IrFilter.chosen`
 *   ("of the chosen type") and the static effect `chosenType`.
 * - stage P16: X (D-103, D-107): `IrCost` `payXLife` ("Pay X life") and a `mana` cost whose symbols
 *   include `X` (the rule `cost.mana-x`); `IrAmount` `x` is read as the count of counters, tokens,
 *   scry and surveil, and in "enters with X +1/+1 counters on it".
 * - stage P17: `IrKeyword` carries the keywords of the engine's keyword batch 1: the ones without a
 *   parameter by name, "Toxic N" and "Annihilator N" with the number in `params`, and the typecycling
 *   words ("basic landcycling", "islandcycling") with the cost; `IrAmount` `timesKicked` is "for each
 *   time it was kicked".
 * - stage P18 (D-108, D-111): `IrFilter` `power`, `toughness` and `manaValue` (`IrComparison`, in place
 *   of the unread `powerAtLeast`); `IrTrigger` has `step` (the beginning of a step or phase other than
 *   upkeep and end step), `nth` (the nth card drawn each turn), `damaged` and `recipient` (what a
 *   creature dealt combat damage to); the determiners `enchanted` and `equipped` are subjects of a
 *   trigger; a clause's `condition` of kind `unlessPays` is "unless that player pays {1}" (the player
 *   a noun, the cost the mana the text names).
 * - stage P19 (D-105, D-114): modal spells and abilities. `IrModeHeader` and `IrModeChoice` are the lead
 *   line ("Choose one —", the commander widening), `IrModes` the choice and one body per bullet, a
 *   `modal` ability is a spell, and a triggered or activated ability may carry `modal` in place of a body.
 * - stage P20 (D-109, D-115): `IrPtChange` terms may be X ("+X/+0", "-X/-X": `IrPtTerm`), and
 *   `IrStaticEffect` has `ptCount` ("gets +1/+1 for each artifact you control") and `definesPt` ("~'s power
 *   and toughness are each equal to the number of cards in your hand").
 * - stage P21 (D-116, D-120): keyword batch 2. `IrKeyword` carries the new keywords by name, "Bushido N"
 *   with the number and "Affinity for artifacts" with the noun it counts; the clause verbs `regenerate`,
 *   `cantBeRegenerated` (a sentence the lowering attaches to the destroy before it) and `pay` (the offer of
 *   "You may pay {4}. If you do, ..."; its `cost` is a `costList`), the condition `didPrevious` is read
 *   ("If you do,", `condition.if-you-do`) at the start of a sentence of a triggered ability, `IrAmount`
 *   `lifeLostThisWay`, and the trigger events `blocks` and `becomesBlocked`.
 * - stage P23 (D-117, D-124): `IrKeyword` carries Spectacle, Unearth and Escape by name (Escape with the number of
 *   cards exiled in `params` and its mana cost in `cost`); `IrCondition` has `escaped` ("unless it escaped",
 *   `condition.unless-escaped`: the clause's `condition` is `not escaped`, which the lowering of a triggered
 *   ability moves to its intervening "if", CR 603.4).
 * - stage P24 (D-125): `IrStaticEffect` has `additionalLandDrops`, `lookAtTopOfLibrary`, `attackTax` and `optionalUntap`:
 *   the four static abilities that change what a player may do in a turn (rules `static.additional-land`,
 *   `static.look-at-top`, `static.attack-tax`, `static.optional-untap`).
 * - stage P28 (D-131): `IrAmount` has the amounts that read the game (`toughnessOf`, `countersOn`, `aggregate`,
 *   `devotion`, `commanderColors`, `half`, `multiple`, `sum`, `opponentsWithMore`, `thisWay`); `IrSentence.where` is
 *   "..., where X is <amount>" (CR 107.3c: X is the amount wherever the sentence reads it); `IrFilter.attackingYou`;
 *   `IrToken.tapped`; `IrNoun` `det` `players` ("you and target opponent each", with `members`) and
 *   `defendingPlayer`; `IrCondition` `amountIs` and `designation`.
 * - stage P29 (D-133, D-134): `IrFilter` has `notSubtypes`, `colorless`, `keywords`, `notKeywords` and the member `other`
 *   (`token` is "nontoken"); `IrTrigger` has `at` ("attacks you or a planeswalker you control") and the `dealtDamage`
 *   event; `IrAmount` `triggerDamage` ("that much"); `IrNoun` det `sacrificed`; `IrCondition` `lifeTotal`, `thisMatches`
 *   and `controlCommander` "yours"; `IrCost` `tapPermanents` and `sacrifice.count`; `IrStaticEffect` `castFromGraveyard`
 *   and the restriction `cantBeBlockedByMoreThanOne`; `IrStatic.also` (several subjects in one statement) and the
 *   `condition` of a static.
 * - stage P30 (D-135, D-136): `IrFilter.notSupertypes` ("nonbasic"); `IrNoun.anyNumber` ("any number of other permanents");
 *   `IrAmount` `thisWay.thatMany` ("that many"); `IrZoneSpec` `position` a number ("third from the top"), `counters`
 *   ("with a +1/+1 counter on it") and `from` ("from your graveyard", the zone an ability of the card itself works from);
 *   `IrTrigger.entersTapped` ("enters untapped") and `to` ("dies or is put into exile from the battlefield");
 *   `IrCondition` `objectMatches` ("if it's a Zombie card"), `giftPromised` and `opponentControls`; `IrRestriction.costReduction`
 *   ("This ability costs {4} less to activate if ..."); `IrSentence.reflexive` ("When you do, ..."); the keyword Gift.
 * - stage P33 (D-149, D-150): `IrFilter.commander` may be `'yours'` ("your commander"); `IrNoun.perOpponent` ("for each opponent, exile up
 *   to one target ... that player controls") and the determiner `thisCard`; `IrCondition` `hadCounters`, `attackersAttackedYou` and
 *   `sameName`; `IrManaSpec` `chosenColor`; `IrTrigger` `firstEachTurn`, `counter` and `by` (the events `lifeGained`, `countersAdded` and
 *   `attackBatch`); `IrStaticEffect` `playerHexproof`, `cantLoseGame`, `opponentsCantWin`, `preventDamageToThis`, `cantCastThis`,
 *   `blockTax`, `othersEnterWithCounters` and `tapAlternative`.
 */
import type { RuleFamily } from '../../../types';

export type { RuleFamily };

/** Character offsets into the normalized ability text. Every node carries one for diagnostics. */
export interface Span {
  readonly start: number;
  readonly end: number;
}

export interface IrNode {
  readonly span: Span;
  /** The stable id of the phrase rule that produced this node ('effect.draw'). */
  readonly rule: string;
}

/** A noun phrase, before engine resolution: who or what a clause acts on. */
export interface IrNoun extends IrNode {
  readonly kind: 'noun';
  readonly det:
    | 'self' // ~
    | 'target' // target creature, up to two target lands, target player
    | 'each' // each creature, all creatures
    | 'a' // a creature (the acting player chooses: "sacrifice a creature")
    | 'anaphor' // it, that creature, that player, those cards, them, the other
    | 'you'
    | 'eachPlayer'
    | 'eachOpponent'
    | 'controllerOf'
    | 'ownerOf' // its controller, that card's owner (with `of`)
    | 'enchanted'
    | 'equipped' // enchanted creature, equipped creature
    | 'triggerSubject'
    | 'triggerActor' // filled by bind for "it" inside a trigger
    | 'players' // "you and target opponent each": several player nouns acting at once (`members`)
    | 'defendingPlayer' // "defending player" (CR 508.5) body
    | 'playerToRight' // "the player to your right" (Hithlain Rope)
    | 'enteredChosenPlayer' // "the chosen player" of "As ~ enters, choose a player" (Stuffy Doll)
    | 'otherEnteredChosenPlayer' // "the other chosen player" of "As ~ enters, choose two players" (Sower of Discord): the one the trigger is not about
    | 'enchantedPlayer' // "enchanted player" of an Aura that enchants a player (Fraying Sanity)
    | 'sacrificed' // "the sacrificed creature": what the cost of the ability sacrificed (stage P29, D-133)
    | 'discardedCost' // "the discarded card": what the cost of the ability discarded (Mercurial Chemister, CR 602.2b)
    | 'attackedBy' // "the player or planeswalker it's attacking" (stage P31, D-140): what the creature `of` attacks
    | 'triggerDamagedRecipient' // "that permanent or player" (Ghyrson Starn, CR 120.2): what the damage that caused a `sourceDealsDamage` trigger went to
    | 'exiledCreature' // "the exiled creature" (Yannik, CR 608.2h, 113.7a): the permanent the exile before the reflexive ability it is read in chose, as it last was on the battlefield
    | 'linkedExile' // "the exiled card" (stage P32, D-147, CR 607.2a): what the linked ability of this permanent exiled
    | 'damagedThisWay' // "each player dealt damage this way" (Chandra, Fire of Kaladesh, CR 120.3): the players the damage before it was dealt to
    | 'discardedThisWay' // "each player who discarded a card this way" (stage P52, D-210): the players of the discard before it
    | 'sacrificedThisWay' // "each player who sacrificed a creature this way" (CR 701.21a): the players the sacrifice before it took a permanent from
    | 'couldntSacrificeThisWay' // "each player who can't" after a sacrifice (CR 701.21a): the players the sacrifice before it found nothing for
    | 'triggerAttackedPlayers' // "those players" (Zurzoth, CR 508.6, 603.2c): the players the creatures an attack batch trigger counted attack
    | 'triggerDamagedPlayers' // "each of those opponents" (CR 603.2c): the opponents a damage batch trigger to your opponents hurt
    | 'attackedPlayers' // "each player ~ attacked this turn" (D-269, CR 508.6): the players this permanent was declared attacking
    | 'combatDamagedByNamed' // "each opponent dealt combat damage this game by a creature named ~" (CR 120.2a): the opponents a creature of the permanent's name hurt in combat
    | 'lostLifeThisTurn' // "each opponent who lost life this turn" (CR 119.3): the players of the group `whoGroup` who lost life this turn
    | 'lifeBelowHalfStarting' // "each opponent whose life total is less than half their starting life total" (CR 119.1): the players of the group `whoGroup` below half the starting life total
    | 'playersWithTurnCount' // "each opponent who drew two or more cards this turn" (CR 121.1): the players of the group `whoGroup` whose count `turnCount` reaches the number this turn
    | 'playersWithCardsInHand' // "each opponent with no cards in hand" (CR 402.1): the players of the group `whoGroup` whose hand meets `handSize`
    | 'playersWithPoison' // "each opponent who has three or more poison counters" (CR 122.1): the players of the group `whoGroup` with at least `poisonAtLeast` poison counters
    | 'combatDamagedThisTurn' // "your opponents who were dealt combat damage by ~ or a Dragon this turn" (CR 120.2a): the players of the group `whoGroup` that source hurt
    | 'eachPlayerControllingMore' // "the number of players who control more lands than you" (CR 102.1): the other players with more battlefield permanents like `of` than the controller
    | 'eachPlayerWithFewerThanMost' // "each player who controls fewer lands than the player who controls the most lands" (CR 102.1): the players with fewer permanents like `of` than the player with the most
    | 'eachPlayerWithMost' // "each player who controls the most lands" (CR 102.1): the players with as many permanents like `of` as the player with the most (ties included)
    | 'eachControllerOfThose' // "each opponent who controls one or more of those permanents" (Sudden Salvation, CR 109.4): the players who control one of the permanents the effect before it moved
    | 'eachPlayerControlling' // "each player who controls a creature with power 4 or greater" (CR 102.1): the players with a battlefield permanent like `of`
    | 'selfAndEnchanted' // "~ and enchanted creature" (a bestow card, CR 702.103): the permanent and the creature it is attached to
    | 'targetAndColorSharers' // "target creature and each other creature that shares a color with it" (radiance, CR 105.1)
    | 'targetAndTypeSharers' // "target creature and each other creature that shares a creature type with it" (CR 205.3m)
    | 'selfAndGroup' // "~ and land creatures you control" (Sylvan Advocate, CR 611.3a): the permanent itself and the group the filter names
    | 'pair' // "each of those creatures" (D-286, CR 702.95b): the permanent and the creature it is paired with
    | 'graveyardedThisWay' // "each permanent put into a graveyard this way" (Terastodon, CR 608.2c): what the destroy effects before it put into graveyards
    | 'creaturesDestroyedThisWay' // "each creature destroyed this way" (The Curse of Fenric, CR 608.2c): read per player, as the number each controlled
    | 'resolutionExiled' // "the exiled card" in a quoted ability an effect gives (Timothar, Baron of Bats, CR 400.7, 608.2c): the card the resolution that gave the ability exiled
    | 'granter' // the card's name inside a quoted ability that says "this creature" (Grothama, All-Devouring, CR 113.6): the permanent that grants the ability
    | 'exiledAsCost' // "the exiled card" of an ability whose cost exiled a card from a graveyard (Osgir, CR 400.7): the card the cost exiled, as it is in exile (the engine's `moved`)
    | 'amassedArmy' // "the amassed Army", "the Army you amassed" (CR 701.47a, 701.47b): the Army the amass just before it chose (the engine's `moved`)
    | 'thisCard'; // "this card" (stage P33, D-150, CR 400.7): the card of the ability's source, wherever it is (an Aura in the graveyard)
  readonly filter: IrFilter;
  /** "That permanent's controller or that player" (Acorn Catapult, CR 608.2h): `controllerOf` of a target that may be a player, which then stands for that player itself. */
  readonly orThatPlayer?: true;
  /** "up to two", "X", "one or more"; for `target`, how many targets the phrase takes. */
  readonly count?: IrAmount;
  /** `eachPlayerControllingMore`, "at least two more lands than you": the excess each player needs. */
  readonly moreBy?: number;
  readonly upTo: boolean;
  readonly plural: boolean;
  /** another, other than ~ */
  readonly other: boolean;
  /**
   * "lands you control and land cards you own that aren't on the battlefield" (Dune Chanter, CR 613.1d): the group is `filter` (the permanents of a type you control) and also the cards of that type you own outside the
   * battlefield. Only a static "are Deserts in addition to their other types" reads it; every other lowering refuses a noun that has it.
   */
  readonly alsoCardsYouOwnOffBattlefield?: true;
  /**
   * "nonland permanents you control and permanent spells you control" (Secret Arcade, CR 613.1d): the group is `filter` (the nonland permanents you control) and also the permanent spells you control on
   * the stack. Only a static "are enchantments in addition to their other types" reads it; every other lowering refuses a noun that has it.
   */
  readonly alsoPermanentSpellsYouControl?: true;
  /**
   * "each of up to two other targets" (stage P34, D-152, CR 115.3): the targets of this slot are none of the targets of the slot of the same
   * ability before it, which a target noun without it may share.
   */
  readonly otherTarget?: true;
  /**
   * "another target creature that player controls" after "target creature an opponent controls" (Breaking of the Fellowship, CR 115.1, 115.3): with `otherTarget`, the target is controlled by the
   * controller of the target of the slot just before it (the engine's `TargetSpec.sameControllerAs`). On an `each` noun ("each other creature with the same controller", Fear, Fire, Foes!): the
   * group is controlled by the controller of that target and leaves it out (the engine's `each` with `controlledBy` and `except`).
   */
  readonly sameControllerAsPrevious?: true;
  /**
   * "target nonland permanent of that player's choice that one of your opponents controls" (Bladegriff Prototype, CR 603.3d): the player the event of the trigger is about chooses the target
   * (the engine's `TargetSpec.chosenBy` 'triggerPlayer').
   */
  readonly chosenByTriggerPlayer?: true;
  /** "any target of an opponent's choice" (Karplusan Minotaur, CR 115.1, 603.3d): the engine's `TargetSpec.chosenBy: 'opponent'`. */
  readonly chosenByOpponent?: true;
  /**
   * "target opponent chosen at random from among your opponents" (Explosion of Riches, CR 115.1, 603.3d): nobody chooses the target; the engine picks it with its seeded generator as the
   * ability goes on the stack (the engine's `TargetSpec.random`).
   */
  readonly randomTarget?: true;
  /**
   * "a third target creature" after "target creature" and "another target creature" (Incremental Blight, CR 115.3): with `otherTarget`, none of the targets of any slot before
   * this one, not only the slot just before it.
   */
  readonly otherTargetAll?: true;
  /**
   * "attach ~ to it" (CR 701.3, 603.2): the word was "it", which names the token the sentence made and, where it made none, the object the trigger is about (Hero's
   * Blade: "Whenever a legendary creature you control enters, you may attach ~ to it").
   */
  readonly itWord?: true;
  /**
   * "one or two target creatures", "each of one or two targets" (D-295, CR 115.1, 601.2c): at least this many targets, at most `count`. A target noun
   * without it takes none (`upTo`) or exactly `count`.
   */
  readonly minTargets?: number;
  /** "any number of other permanents" (stage P30, CR 701.21): the player chooses none, some or all of them. */
  readonly anyNumber?: true;
  /** "any number of target tapped creatures with different controllers" (Hylda group 3, CR 115.1, 601.2c): with `anyNumber` on a target, no two of them have the same controller. */
  readonly differentControllers?: true;
  /** "any number of target creature cards that each have a different mana value X or less" (Agadeem's Awakening, CR 115.1, 202.3): with `anyNumber` on a target (the engine's `TargetSpec.differentManaValues`). */
  readonly differentManaValues?: true;
  /** "any number of target creatures with equal toughness" (V.A.T.S., CR 115.1, 601.2c): with `anyNumber` on a target, all of them have the same toughness. */
  readonly equalToughness?: true;
  /** "Two target creatures you control that share a creature type" (Secret Tunnel, CR 115.1, 205.3m): the targets have a creature type in common (the engine's `shareCreatureType`). */
  readonly shareCreatureType?: true;
  /** "any number of target artifacts and/or enchantments with total mana value X or less" (Rampaging Yao Guai, CR 115.1, 202.3): with `anyNumber` on a target, their mana values add up to at most this number, or X (the engine's `TargetSpec.totalManaValueAtMost`). */
  readonly totalManaValueAtMost?: number | 'x';
  /** "up to two target cards from a single graveyard" (Waste Management, CR 115.1, 404.1): every card of the slot is in the graveyard of one player. */
  readonly singleGraveyard?: true;
  /** "For each player, choose target nonland permanent that player controls" (Guff Rewrites History, CR 115.1, 601.2c): with `differentControllers`, a target for each player who has a legal one. */
  readonly everyController?: true;
  /** "one or more Treasures" (stage P41, D-188, CR 701.21): with `anyNumber`, the player chooses at least one of them. */
  readonly atLeastOne?: true;
  /**
   * "up to that many target creatures" (stage P41, D-188, CR 603.12): a target noun of a reflexive ability with as many targets, at most, as the
   * resolution that created it sacrificed permanents (the engine's `upToThatMany`); it has no count of its own.
   */
  readonly upToThatMany?: true;
  /**
   * "tap up to X target nonland permanents, where X is the number of cards looked at while scrying this way" (Hylda deck group 1, D-513, CR 603.3d): a target noun of a
   * triggered ability with as many targets, at most, as the number its event carries (the engine's `upToTriggerAmount`); it has no count of its own.
   */
  readonly upToTriggerAmount?: true;
  /**
   * "a creature with the greatest power among creatures they control" (stage P30, D-135): the player chooses among the permanents
   * of the filter that have the greatest value of this stat among them.
   */
  readonly greatest?: 'power' | 'toughness' | 'manaValue';
  /** "a creature with the least power among creatures they control" (CR 701.21a): as `greatest`, the permanents with the smallest value of the stat. */
  readonly least?: 'power' | 'toughness' | 'manaValue';
  /**
   * "a creature of their choice that dealt combat damage to you this turn" (Witch-king of Angmar, CR 510.2, 701.21a): the chosen permanent is among those that dealt combat damage this turn
   * to the controller of the ability (the engine's `ChooseSelector.dealtCombatDamageToYou`).
   */
  readonly dealtCombatDamageToYou?: true;
  /**
   * "a tenth of the creatures they control of their choice, rounded up" (Legate Lanius, CR 107.1a, 701.21a): the number of permanents the player chooses is this fraction of the
   * permanents of the filter they control (the engine's `ChooseSelector.fractionOfOwn`).
   */
  readonly fractionOfOwn?: { readonly divisor: number; readonly round: 'up' | 'down' };
  /** "target player's graveyard" has `of` = target player. */
  readonly of?: IrNoun;
  /** `det` `playersWithTurnCount`: what is counted this turn, cards drawn or lands that entered under the player's control, and the least number that counts (CR 121.1, 400.7). */
  readonly turnCount?: { readonly what: 'cardsDrawn' | 'landsEntered'; readonly atLeast: number };
  /** `det` `playersWithPoison`: the least number of poison counters that counts (CR 122.1). */
  readonly poisonAtLeast?: number;
  /** `det` `playersWithCardsInHand`: the size of the hand that counts (CR 402.1). */
  readonly handSize?: IrComparison;
  /** `det` `lostLifeThisTurn`, `playersWithTurnCount`, `playersWithPoison` and `combatDamagedThisTurn`: the group the players are of, every player or every opponent (CR 102.1, 102.2). */
  readonly whoGroup?: 'eachPlayer' | 'eachOpponent';
  /** `det` `discardedThisWay`: "who discarded their hand this way" (CR 701.9a): the players whose discard of their hand ran, an empty hand included; `whoGroup` narrows them. */
  readonly discardedHand?: true;
  /** `det` `discardedThisWay`: "who discarded a card with the greatest mana value among cards discarded this way" (Scythe Specter, CR 202.3): only the players of the greatest card. */
  readonly discardedGreatest?: true;
  /** `det` `discardedThisWay`: "who discarded a card that shares a card type with the card you discarded" (Creeping Dread, CR 205.2a): only the players whose card has a type the controller's has. */
  readonly discardedSharesType?: true;
  /** `det` `combatDamagedThisTurn`: the damage was dealt by the permanent of the ability ("by ~ or a Dragon"). */
  readonly damagedByThis?: true;
  /** `det` `combatDamagedThisTurn`: the damage was dealt by a source of this kind ("by ~ or a Dragon": a noun of subtype Dragon), read as the engine's turn log keeps it. */
  readonly damageSource?: IrNoun;
  /**
   * "up to three other target creatures from the battlefield and/or creature cards from graveyards" (D-270, CR 115.1): a target noun whose targets are `filter`
   * (permanents on the battlefield) or this filter (cards of any graveyard). The engine's slot of two zones (`objectOrGraveyardCard`); only `exile` takes it.
   */
  readonly orCard?: IrFilter;
  /**
   * "target spell or creature" (issue 81, Fatehold Charm, CR 115.1): a target noun whose targets are `filter` (permanents on the battlefield) or this filter (spells on the stack). The engine's
   * slot of a permanent or a spell (`objectOrSpell`).
   */
  readonly orSpell?: IrFilter;
  /** `det` `players`: the player nouns that act together, in text order ("you", "target opponent"). */
  readonly members?: readonly IrNoun[];
  /**
   * "for each opponent, exile up to one target nonland permanent that player controls" (stage P33, D-150, CR 115.1, 601.2c): the target phrase takes at
   * most one target controlled by each opponent; the filter's controller is `opponent`.
   */
  readonly perOpponent?: true;
  /**
   * "choose any target, then choose another target for each time ~ was kicked" (Comet Storm, CR 702.33c, 601.2b-c): a target noun of any target (or, Strength of the Tajuru, of plain
   * creatures) whose number is one plus the times the spell was kicked. The engine's `TargetSpec.countKicks`; only a spell's own text reads it.
   */
  readonly countKicks?: true;
  /**
   * "for each opponent who has three or more poison counters as you cast ~, put up to one target creature card from that player's graveyard onto the battlefield under your control"
   * (Geth's Summons, CR 122.1, 115.1): with `perOpponent`, only the opponents with at least this many poison counters as the targets are chosen have a target.
   */
  readonly perOpponentPoisonAtLeast?: number;
  /** Set by bind(): 't1' for targets, 'b1' for bound results, 'trig' for the trigger subject. */
  readonly ref?: string;
}

/** A comparison with a whole number (stage P18): "4 or greater" is `atLeast`, "2 or less" `atMost`, "3" `equal`. */
export interface IrComparison {
  readonly cmp: 'atLeast' | 'atMost' | 'equal';
  readonly value: number;
}

export interface IrFilter {
  readonly types?: readonly string[];
  readonly notTypes?: readonly string[];
  readonly supertypes?: readonly string[];
  /** "nonbasic" (stage P30, CR 205.4): none of these supertypes. */
  readonly notSupertypes?: readonly string[];
  readonly subtypes?: readonly string[];
  /** "non-Zombie" (stage P29, CR 205.3d): none of these subtypes. */
  readonly notSubtypes?: readonly string[];
  readonly colors?: readonly string[];
  /** "nonblack" (CR 105.2, 205.4): none of these colors, as color words. */
  readonly notColors?: readonly string[];
  /** "outlaw" (true), "non-outlaw" (false) (CR 700.12): at least one of the Assassin, Mercenary, Pirate, Rogue and Warlock creature types, or none of them. */
  readonly outlaw?: boolean;
  /** "colorless" (stage P29, CR 105.2c). */
  readonly colorless?: true;
  /** "with flying" and "without flying" (stage P29): keywords without parameters, as the words spell them (lowercase). */
  readonly keywords?: readonly string[];
  readonly notKeywords?: readonly string[];
  /** "without flying or islandwalk" (Stormtide Leviathan, CR 702.14): the land types of the landwalks the object lacks, as the land type words ("Island"); the engine's `ObjectFilter.notLandwalks`. */
  readonly notLandwalks?: readonly string[];
  /** "with no abilities" (Ruxa, Patient Professor, CR 113.12): the object has no rules text at all; the engine's `ObjectFilter.noAbilities`. */
  readonly noAbilities?: true;
  /** "without mana abilities" (Midnight Arsonist, CR 605.1): the object has no mana ability; the engine's `ObjectFilter.noManaAbilities`. */
  readonly noManaAbilities?: true;
  /** "an artifact card with a mana ability" (Moonsilver Key, CR 605.1): the object has a mana ability; the engine's `ObjectFilter.hasManaAbility`. */
  readonly hasManaAbility?: true;
  /** "that has an activated ability with {T} in its cost" (Magewright's Stone, CR 602.1a): the engine's `ObjectFilter.hasTapAbility`. */
  readonly hasTapAbility?: true;
  /** "foretold card you own in exile" (Niko Defies Destiny, CR 702.143c-d): a card in exile that became foretold; the engine's `ObjectFilter.foretold`. */
  readonly foretold?: true;
  /** "card with foretell" (Niko Defies Destiny, CR 702.143a): the card lists a foretell cost; the engine's `ObjectFilter.hasForetell`. */
  readonly hasForetell?: true;
  /** "creature card with mutate" (Otrimi, the Ever-Playful, CR 702.140a): the card lists a mutate cost; the engine's `ObjectFilter.hasMutate`. */
  readonly hasMutate?: true;
  /** "card with a cycling ability" (Rooting Moloch, CR 702.29a): the card has Cycling or typecycling; the engine's `ObjectFilter.hasCycling`. */
  readonly hasCycling?: true;
  /** For cards outside the battlefield this reads as the owner (CR 400.3, 404.1). */
  readonly controller?:
    | 'you'
    | 'opponent'
    | 'any'
    // "that opponent controls" (stage P34, D-152, CR 603.2): the player the event of the trigger is about
    | 'triggerPlayer'
    // "defending player controls" (stage P34, D-152, CR 508.5): the player the source attacks
    | 'defendingPlayer'
    // "creatures the monarch controls" (CR 725.1): only the blockers of "can't be blocked by creatures the monarch controls"
    | 'monarch'
    // "cards in the chosen player's graveyard" (Sewer Nemesis, CR 607.2d): the player the permanent chose as it entered, as owner of the cards
    | 'chosenPlayer'
    // "target creature that player controls" after "whenever you attack a player" (Karazikar, CR 508.6): the player this occurrence of the trigger attacked
    | 'triggerAttackedPlayer'
    // "creatures enchanted player controls" (Curse of Conformity, CR 303.4m): the player the Aura with the ability enchants
    | 'enchantedPlayer'
    // `orPlaneswalkerController`: "that player or that planeswalker's controller controls" (stage P47, D-200): the controller of the planeswalker the target is, too
    | { readonly noun: IrNoun; readonly orPlaneswalkerController?: true };
  readonly zone?: 'battlefield' | 'graveyard' | 'library' | 'hand' | 'exile' | 'stack';
  /** "land card" (in a non-battlefield zone) versus "land". */
  readonly card?: boolean;
  /** A member of `anyOf` that leaves the source out: "Skeletons you control and other Zombies you control" (stage P29). */
  readonly other?: true;
  /** "nontoken" is `false` (stage P29, CR 111.1); "token" is `true`. */
  readonly token?: boolean;
  readonly tapped?: boolean;
  /**
   * "with power 4 or greater", "with toughness 2 or less", "with mana value 3" (stage P18, D-111,
   * CR 202.3, 208.1): a comparison of the object's power, toughness or mana value with a number.
   */
  readonly power?: IrComparison;
  readonly toughness?: IrComparison;
  readonly manaValue?: IrComparison;
  /**
   * "of the chosen type" / "of the chosen color" (stage P15, D-100, CR 607.2d): the object has the
   * creature type or the color that the source of the ability chose as it entered.
   */
  readonly chosen?: 'type' | 'color' | 'number';
  /** "Controlled by players who chose war" (CR 607.2d, Archangel of Strife). */
  readonly controllerChose?: string;
  /** "aren't of the chosen type" after a resolving creature-type choice (D-566). */
  readonly notChosenType?: true;
  readonly stackKind?:
    | 'spell'
    | 'ability'
    | 'triggeredAbility'
    | 'activatedAbility'
    | 'loyaltyAbility';
  /** A cast trigger that counts any chosen targets (D-574). */
  readonly targetCountAtLeast?: number;
  /** "with a single target" (stage P38, D-182, CR 115.9a): a spell or ability that was put on the stack with exactly one target. */
  readonly singleTarget?: true;
  /** "that targets a creature" (stage P49, D-206, CR 115.1, 601.2c): a spell with a chosen target that is an object of this kind (a card type). */
  readonly targets?: IrFilter;
  /** "from an artifact or enchantment source" (Green Slime, CR 113.7a): the source of the ability on the stack the filter names is an object this filter matches (the engine's `abilitySource`). */
  readonly abilitySource?: IrFilter;
  /** "from another legendary source" (The Peregrine Dynamo, CR 113.7a): inside an `abilitySource`, the source is read in whatever zone it is (the engine's `anyZone`). */
  readonly anyZone?: true;
  /** "that targets only a single creature you control" (issue 144, CR 115.9c): a spell whose chosen targets are one object of this kind, however many times it was chosen. */
  readonly targetsOnly?: IrFilter;
  /** "that targets only a single permanent or player" (Radiant Performer, CR 115.9c): a spell or ability whose chosen targets are one permanent or one player, however many times it was chosen. */
  readonly targetsOnlyPermanentOrPlayer?: true;
  /** "that targets you" (Siren Stormtamer, CR 115.1, 601.2c): a spell or ability with a chosen target that is the player the filter is read for ("you"). Only a member of a choice on the stack. */
  readonly targetsYou?: true;
  /** "that targets ~" (Feather group 3, D-437, CR 115.1): a spell with a chosen target that is the source of the ability. */
  readonly targetsSelf?: true;
  /** "that targets only ~" (Feather group 3, D-437, CR 115.9c): a spell whose chosen targets are all the source of the ability. */
  readonly targetsOnlySelf?: true;
  /** "creatures attacking you" (stage P28, CR 508.1b): attackers whose attack target is the controller as a player. */
  readonly attackingYou?: true | 'orPlaneswalkers';
  /** "creatures attacking your opponents and/or planeswalkers they control" (stage P65, D-218, CR 508.1b, 506.3): attackers of an opponent or of a permanent of an opponent. */
  readonly attackingOpponents?: true | 'players' | 'triggerAttacked';
  /** "creatures attacking the last chosen player" (Triarch Stalker, CR 508.1b, 607.2d): attackers whose attack target is the player the source chose. */
  readonly attackingChosenPlayer?: true;
  /** "attacking or blocking creatures" (stage P68, D-229, CR 506.4, 509.1g): creatures declared as attackers or as blockers that are still in combat. */
  readonly attackingOrBlocking?: true;
  /** "attacking creatures" (stage P31, CR 508.1k): creatures that are attacking, whoever they attack. */
  readonly attacking?: true;
  /** "nonattacking creatures" (D-573): battlefield creatures not declared as attackers now. */
  readonly notAttacking?: true;
  /** "blocking creatures" (CR 509.1g): creatures declared as blockers that are still in combat. */
  readonly blocking?: true;
  /** "creature that's blocking equipped creature" (Plasma Caster, CR 509.1g, 301.5): a creature blocking the creature the source Equipment or Aura is attached to. */
  readonly blockingAttached?: true;
  /** "target creature it's blocking" (Serene Master, CR 509.1g): a creature the source is declared as a blocker of. */
  readonly blockedBySource?: true;
  /** "unblocked creatures" (Inkfathom Witch, CR 509.1h): attackers no creature blocked, once the blockers are declared. */
  readonly unblocked?: true;
  /**
   * "monocolored", "multicolored", "that are one or more colors" (stage P31, CR 105.2): the number of colors the object has, compared
   * with a whole number.
   */
  readonly colorCount?: IrComparison;
  /** "with mana value X" (stage P31, CR 107.3a, 202.3): the mana value is the X announced for the ability. */
  readonly manaValueX?: true;
  /** "with mana value X or less" (stage P68, D-230, CR 202.3): at most the X the sentence defines ("..., where X is this creature's power"). Only a target reads it. */
  readonly manaValueAtMostX?: true;
  /** "with power X or less" of a target (Aryel, CR 107.3a): the X the ability announced; only a target keeps it. */
  readonly powerAtMostX?: true;
  /** "each creature your opponents control with toughness X or less" (Scourge of Fleets, CR 208.1, 107.3c): at most the X the sentence defines ("..., where X is the number of Islands you control"). Only the group of an effect reads it. */
  readonly toughnessAtMostX?: true;
  /** "with mana value equal to the result" (Bag of Tricks, CR 706.2, 202.3): exactly the result of the die the text rolled before. Only the cards a reveal looks for read it. */
  readonly manaValueIsDieResult?: true;
  /**
   * "a spell with lesser mana value that shares a card type with it" (issue 100, Baral and Kari Zev, CR 202.3, 205.2a, 603.3d): the spell a cast trigger is about is "it": the card
   * has a mana value less than its and a card type it has. Read in the filter of a `castFree` from the hand in the effect of such a trigger only.
   */
  readonly lesserSharingTypeWithTriggerSpell?: true;
  /**
   * "a permanent spell with equal or lesser mana value" (Kellan, the Kid, issue 1148, CR 202.3, 603.3d): the card's mana value is at most the mana value of the spell a cast trigger is about.
   * Read in the filter of a `castFree` from the hand in the effect of such a trigger only.
   */
  readonly atMostTriggerSpellManaValue?: true;
  /**
   * "target artifact card in your graveyard with lesser mana value" (Scrap Trawler, CR 202.3, 603.10a): the permanent the trigger is about is the object compared with: the card's mana
   * value is less than the one that permanent had on the battlefield (its last-known information, once it has left). Read in the target of the effect of a dies trigger only, and (Clement,
   * the Worrywort, CR 603.2) in the target permanent of the effect of a trigger about a permanent entering.
   */
  readonly lesserThanTriggerSubject?: true;
  /**
   * "target permanent card with equal or lesser mana value from your graveyard" (Jailbreak, CR 202.3, 603.12): the card's mana value is at most that of the permanent the instruction before
   * the reflexive ability put onto the battlefield (the engine's `manaValueAtMost` of the `moved` object). Read in the target of that reflexive ability only.
   */
  readonly manaValueAtMostMoved?: true;
  /** A target's mana value is at most an amount read as the spell resolves (Drown in the Loch, CR 202.3). */
  readonly manaValueAtMostAmount?: IrAmount;
  /** "with mana value equal to that spell's mana value" (Krile Baldesion, CR 202.3): with `manaValueAtMostAmount`, the mana value is exactly the amount (the engine's `manaValueExact`). */
  readonly manaValueExact?: true;
  /** "historic" (stage P68, D-230, CR 700.6): an artifact, a legendary permanent or a Saga. */
  readonly historic?: true;
  /** "modified" (D-416, CR 700.9): a permanent with a counter, an Equipment or an Aura its controller controls (the engine's `modified`). */
  readonly modified?: true;
  /** "goaded" (CR 701.15b): a creature some player's goad effect still holds (the engine's `goaded`). */
  readonly goaded?: true;
  /** "suspected" (CR 701.60a): a creature with the suspected designation (the engine's `suspected`). */
  readonly suspected?: true;
  /** "goaded and/or suspected" (Hot Pursuit, CR 701.15b, 701.60a): goaded, suspected or both (the engine's `goadedOrSuspected`). */
  readonly goadedOrSuspected?: true;
  /** "face-down" or "face-up" (CR 708.2): the status the permanent has now (the engine's `facing`). */
  readonly facing?: 'down' | 'up';
  /** "with the same name as ~" (Mocking Doppelganger, CR 201.2): the creature has the name of the permanent with the static ability (the engine's `sameNameAsSource`), read in the subject of a static ability only. */
  readonly sameNameAsSource?: true;
  /**
   * "that shares a creature type with it" (D-261, CR 205.3m, 603.10a): the card has a creature type the creature of the trigger had (the one that died), as it last was
   * (CR 113.7a). Read in the filter of a library search `revealUntil` only; the engine's `sharesCreatureTypeWith`.
   */
  readonly sharesCreatureTypeWithIt?: true;
  /**
   * "that shares a color with a legendary creature you control" (Ringsight, CR 105.1, 109.4): the card has a color that a permanent this filter describes has (the engine's
   * `sharesColorWith`). The filter is a permanent phrase that says "you control".
   */
  readonly sharesColorWith?: IrFilter;
  /**
   * "each other attacking creature that shares a creature type with it" (Shared Animosity, CR 508.1, 205.3m): the count leaves out the creature the trigger is about, with
   * `sharesCreatureTypeWithIt`. The engine's `otherThanTriggerSubject`.
   */
  readonly otherThanIt?: true;
  /**
   * "a creature card that shares a creature type with the sacrificed creature" (Descendants' Fury, CR 205.3m, 701.21a, 113.7a): the card has a creature type the permanent an earlier
   * sacrifice of the same text sacrificed had, as it last was. Read in the filter of a library search `revealUntil`; the engine's `sharesCreatureTypeWith: 'sacrificed'`.
   */
  readonly sharesCreatureTypeWithSacrificed?: true;
  /**
   * "each other creature you control that shares a creature type with it" (Titan of Littjara, CR 205.3m, 702.73a): the permanent has a creature type the source of the ability has. "It" is the
   * source only in a trigger about the card itself entering or attacking, which the lowering of the ability checks (`usesSharesWithSource`); the engine's `sharesCreatureTypeWith: 'source'`.
   */
  readonly sharesCreatureTypeWithSource?: true;
  /**
   * "a permanent of their choice that shares a card type with it" (Braids, CR 205.2a, 701.21a, 113.7a): the permanent has a card type the permanent an earlier sacrifice of the same
   * text sacrificed had, as it last was. Read in the filter of a sacrifice only; the engine's `sharesCardTypeWith: 'sacrificed'`.
   */
  readonly sharesCardTypeWithSacrificed?: true;
  /**
   * "a permanent that shares a card type with the chosen card" (Spirit-Sister's Call, CR 205.2a, 608.2c): the permanent has a card type the card an earlier "choose target ... card in your
   * graveyard" chose as a target has. Read in the filter of a sacrifice; the engine's `sharesCardTypeWith: 'target'`.
   */
  readonly sharesCardTypeWithChosen?: true;
  /**
   * "a card that shares a card type with that permanent" (Reality Scramble, CR 205.2a, 608.2h): the card has a card type the one target of the text had, as it last existed on the
   * battlefield when an earlier instruction put it away. Read in the filter of a reveal only; the engine's `sharesCardTypeWith: 'target'`, which the lowering allows with one target.
   */
  readonly sharesCardTypeWithTarget?: true;
  /** "spells you cast that share a card type with the exiled card" (Semblance Anvil, CR 205.2a, 607.2a): the engine's `sharesCardTypeWith: 'linkedExile'`. */
  readonly sharesCardTypeWithExiled?: true;
  /**
   * "up to two basic land cards that share a land type" (D-262, CR 205.3i, 701.23): the cards found share a land type among them, which is a condition on the whole
   * choice and not on a card. A filter that still has it is not lowered; the search lowering takes it off (the engine's `search.sharedLandType`).
   */
  readonly sharedLandType?: true;
  /**
   * "any number of creature cards with total mana value 6 or less" (CR 701.23, 202.3): any number of the cards of a library search, with mana values that add up to at most this.
   * Like `sharedLandType` it is about the cards found together; the search lowering takes it off (the engine's `search.totalManaValue`), any other filter that has it is not lowered.
   */
  readonly anyNumberTotalManaValue?: number;
  /**
   * "any number of creature cards" (CR 701.23, 701.23b; Bilbo, Birthday Celebrant): any number of the cards of a library search, none included, with no limit but the library. Like
   * `anyNumberTotalManaValue` it is about the cards found together; the search lowering takes it off (the engine's `search.anyNumber`), any other filter that has it is not lowered.
   */
  readonly anyNumber?: true;
  /**
   * "with a counter on it", "with a +1/+1 counter on it" (stage P32, D-147, CR 122.1): the object has a counter, of any kind (`true`) or
   * of the kind named ("+1/+1", "stun").
   */
  readonly hasCounter?: true | string;
  /** "had a nonbasic land type" (Wonderscape Sage, CR 205.3i): the object has a land type that is not a basic land type (the engine's `ObjectFilter.nonbasicLandType`). */
  readonly nonbasicLandType?: true;
  /** "without a counter on it", "without a +1/+1 counter on it" (CR 122.1; Wave Goodbye): the engine's `noCounter`, the same values as `hasCounter`. */
  readonly noCounter?: true | string;
  /** "has three or more +1/+1 counters on it" (Hadana's Climb, CR 122.1): the engine's `ObjectFilter.countersAtLeast`. */
  readonly countersAtLeast?: { readonly counter: string; readonly count: number };
  /**
   * "commander" (stage P32, D-147, CR 903.3): the object is a card a player designated as a commander, wherever it is; stage P33 (D-150):
   * `'yours'` is "your commander", a commander its owner designated and that owner is the player who controls the ability.
   */
  readonly commander?: true | 'yours';
  /** "noncommander creature" (Subjugate the Hobbits, CR 903.3): the object is not a card a player designated as a commander. */
  readonly notCommander?: true;
  /** "~" as one member of a disjunction (issue 101, "attack with ~ and/or your commander", CR 508.1): the object is the source of the ability itself. */
  readonly isSelf?: true;
  /**
   * "whose controller was dealt combat damage by ~ this turn" (stage P31, CR 510.2): the object's controller was dealt combat damage
   * this turn by the source of the ability.
   */
  readonly controllerDamagedBySource?: true;
  /**
   * A disjunction of filters (D-063): "artifact or enchantment", "creature or planeswalker". The
   * filter matches the fields above AND at least one member.
   */
  readonly anyOf?: readonly IrFilter[];
  /** The noun names a player, not an object: "target player", "target opponent". */
  readonly player?:
    | 'any'
    | 'opponent'
    | 'opponentWhoseTurn'
    | 'otherThanTriggerPlayer'
    | 'otherThanSourceOwner';
  /** "the chosen player casts a spell" (Sewer Nemesis, CR 607.2d): the player noun of a cast trigger is the player the permanent chose as it entered (the engine's `by: 'chosenPlayer'`). */
  readonly chosenPlayer?: true;
  /** "enchanted player casts a noncreature spell" (Maddening Hex, CR 303.4m): the player noun of a cast trigger is the player the Aura is attached to (the engine's `by: 'enchantedPlayer'`). */
  readonly enchantedPlayer?: true;
  /**
   * "target player or planeswalker" (stage P37, D-180, CR 306.1; stage P47, D-200): the words "or planeswalker" of a player noun, which the engine's
   * target `playerOrObject` reads: a player, or a planeswalker (`noun.player-or-planeswalker`).
   */
  readonly orPlaneswalker?: true;
  /** `player` `opponent`: "target opponent, creature an opponent controls, or planeswalker an opponent controls" (All Will Be One). */
  readonly orTheirCreatureOrPlaneswalker?: true;
  /**
   * "target permanent or opponent" (Mutated Cultist, issue 115, CR 115.1): the words "permanent or" before a player noun, which the engine's target `playerOrObject` reads with an
   * empty filter: a player, or any permanent (`noun.permanent-or-opponent`).
   */
  readonly orPermanent?: true;
  /**
   * "that was put there from the battlefield this turn" (stage P37, D-180, CR 700.4): a card in a graveyard that went there from the battlefield
   * during this turn (the engine's `putFromBattlefieldThisTurn`).
   */
  readonly putFromBattlefieldThisTurn?: true;
  /** "that were put there from anywhere this turn" (Garna, the Bloodflame, CR 404.1, 400.7): the engine's `putIntoGraveyardThisTurn`. */
  readonly putIntoGraveyardThisTurn?: true;
  /** "that was discarded or put there from a library this turn" (Ahoy Mateys deck, CR 701.9, 701.17): the engine's `discardedOrFromLibraryThisTurn`. */
  readonly discardedOrFromLibraryThisTurn?: true;
  /** "that was put there from their library this turn" (Captain N'ghathrod, CR 404.1, 701.17): the engine's `putFromLibraryThisTurn`. */
  readonly putFromLibraryThisTurn?: true;
  /** "that was milled this turn" (Raul, Trouble Shooter, CR 701.17a, 404.1): the engine's `milledThisTurn`. */
  readonly milledThisTurn?: true;
  /** "from anywhere other than your hand" (stage P75, D-235, CR 601.2a): a spell that was cast from a zone other than the hand (the engine's `notCastFromHand`). */
  readonly notCastFromHand?: true;
  /** "that wasn't cast from its owner's hand" (Wash Away): a spell not cast from a hand, a copy among them (the engine's `notCastFromOwnersHand`). */
  readonly notCastFromOwnersHand?: true;
  /** "from your hand" (Prismari deck group 1, D-638, CR 601.2a): a spell that was cast from the hand (the engine's `castFromHand`). */
  readonly castFromHand?: true;
  /** "from a graveyard" (issue 102, River Kelpie, CR 601.2a): a spell that was cast from a graveyard (the engine's `castFromGraveyard`). */
  readonly castFromGraveyard?: true;
  /** "from exile" (Exit from Exile deck, CR 601.2a): a spell that was cast from exile (the engine's `castFromExile`). */
  readonly castFromExile?: true;
  /** "from your library" (Melek, Izzet Paragon, CR 601.2a, 401.1): a spell its caster cast from their own library (the engine's `castFromLibrary`). */
  readonly castFromLibrary?: true;
  /** "from your graveyard" (Emet-Selch of the Third Seat, CR 601.2a, 404.1): a spell its caster cast from their own graveyard (the engine's `castFromOwnGraveyard`). */
  readonly castFromOwnGraveyard?: true;
  /** "Spells you cast" read from a spell on the stack (Thryx, the Sudden Storm, CR 601.2a, 707.10): the spell was cast, not a copy (the engine's `wasCast`). */
  readonly wasCast?: true;
  /** "from your graveyard or from exile" (Doc Aurlock, Grizzled Genius, CR 601.2a, 404.1, 406.1): a spell cast from exile or from its caster's own graveyard (the engine's `castFromOwnGraveyardOrExile`). */
  readonly castFromOwnGraveyardOrExile?: true;
  /** "of an opponent's choice" (issue 102, Tasigur, CR 608.2d): an opponent chooses the card; the engine's `ChooseSelector.chosenBy`. */
  readonly chosenByOpponent?: true;
  /** "with {X} in its mana cost" (Quandrix Unlimited deck group E, CR 107.3, 202.1): a spell whose mana cost has an {X} (the engine's `xInManaCost`). */
  readonly xInManaCost?: true;
  /** "a modal spell" (Riku of Many Paths, CR 700.2): a spell whose face has bulleted modes (the engine's `modal`). */
  readonly modal?: true;
  /** "your first spell with {X} in its mana cost each turn" (Quandrix Unlimited deck group E, CR 601.2i): the first such spell the caster cast this turn (the engine's `firstXSpellThisTurn`). */
  readonly firstXSpellThisTurn?: true;
  /** "the first spell you cast from exile each turn" (Wild-Magic Sorcerer, CR 601.2i): the first spell the caster cast from exile this turn (the engine's `firstCastFromExileThisTurn`). */
  readonly firstCastFromExileThisTurn?: true;
  /** "the first spell you cast from anywhere other than your hand each turn" (The Twelfth Doctor). */
  readonly firstCastNotFromHandThisTurn?: true;
  /** "that mana from a Treasure was spent to cast" (Rain of Riches, CR 601.2h): the spell was paid in part with mana made by a source of this subtype (the engine's `manaSpentFromSubtype`). */
  readonly manaSpentFromSubtype?: string;
  /** "using mana produced by ~" (Tecutlan, CR 601.2h): the engine's `manaSpentFromSource`. */
  readonly manaSpentFromSource?: true;
  /** "the first spell you cast each turn that mana from a Treasure was spent to cast" (Rain of Riches, CR 601.2i): the first such spell the caster cast this turn (the engine's `firstManaSpentFromSubtypeThisTurn`). */
  readonly firstManaSpentFromSubtypeThisTurn?: true;
  /** "the second spell you cast each turn" (Alisaie Leveilleur, CR 601.2i), "the first" (Maelstrom Nexus): the spell is the nth (1 or more) its caster cast this turn (the engine's `nthSpellThisTurn`). */
  readonly nthSpellThisTurn?: number;
  /** "the first artifact spell you cast each turn" (Artifact Class, CR 601.2i): the spell is the first of its caster's this turn that has one of `types` (the engine's `firstOfTypeThisTurn`). */
  readonly firstOfTypeThisTurn?: true;
  /** "The first historic spell you cast each turn" (Peri Brown, CR 700.6, 601.2i): with `historic`, no earlier historic spell this turn (the engine's `firstHistoricThisTurn`). */
  readonly firstHistoricThisTurn?: true;
  /** "A planeswalker that was activated this turn" (Cut Short): one of its abilities was activated this turn (the engine's `activatedThisTurn`). */
  readonly activatedThisTurn?: true;
  /** "target spell with mana value X" (Kozilek, the Great Distortion): X is the mana value of the card the cost of the same ability discards; the lowering of the counter reads it only with that cost. */
  readonly manaValueOfDiscarded?: true;
  /** "with mana cost {0} or {1}" (Urza's Saga, CR 202.1, 107.4a): the card's mana cost is one of these, symbol for symbol, so a card with no mana cost is none of them (the engine's `manaCostOneOf`). */
  readonly manaCostOneOf?: readonly (readonly string[])[];
  /** "with an even mana value" (Desecrate Reality, CR 202.3): the mana value is odd or even (the engine's `manaValueParity`; zero is even). */
  readonly manaValueParity?: 'odd' | 'even';
  /** "that entered this turn" (group 4 of the Vraska deck, CR 400.7): a permanent that entered the battlefield during this turn (the engine's `enteredThisTurn`). */
  readonly enteredThisTurn?: true;
  /** "that didn't enter this turn" (Let the Galaxy Burn, CR 400.7): a permanent that did not enter the battlefield during this turn (the engine's `notEnteredThisTurn`). */
  readonly notEnteredThisTurn?: true;
  /** "that entered the battlefield under your control this turn" (Shaile, CR 400.7): with `enteredThisTurn`, it came in under the ability's controller (the engine's `enteredUnderYourControl`). */
  readonly enteredUnderYourControl?: true;
  /** "~ or a creature it's paired with" (Donna Noble, CR 702.95b): the engine's `selfOrPaired`. */
  readonly selfOrPaired?: true;
  /** "that was dealt damage this turn" (Bitter Downfall, CR 120.3): the permanent has been dealt damage this turn (the engine's `dealtDamageThisTurn`). */
  readonly dealtDamageThisTurn?: true;
  /** "a creature dealt damage by ~ this turn" (Vampiric Dragon, CR 120.3): the permanent was dealt damage this turn by the source of the ability (the engine's `dealtDamageBySourceThisTurn`). */
  readonly dealtDamageBySourceThisTurn?: true;
  /**
   * "another creature dealt damage this turn by a Spider you controlled" (Shelob, Child of Ungoliant, CR 120.3, 113.7a): the permanent was dealt damage this turn by a source with these
   * subtypes that the controller of the ability controlled as it dealt it (the engine's `dealtDamageThisTurnBy`).
   */
  readonly dealtDamageThisTurnBy?: { readonly subtypes: readonly string[] };
  /** "that was turned face up this turn" (Kaust, Eyes of the Glade, CR 701.40b): the permanent was turned face up this turn (the engine's `turnedFaceUpThisTurn`). */
  readonly turnedFaceUpThisTurn?: true;
  /** "that attacked this turn" (Own the Day, CR 508.1): the creature was declared as an attacker this turn (the engine's `attackedThisTurn`). */
  readonly attackedThisTurn?: true;
  /** "that didn't attack or enter this turn" (The Fifth Doctor): with `notEnteredThisTurn` (CR 508.1). */
  readonly notAttackedThisTurn?: true;
  /** "target creature that dealt damage to you this turn" (Otherworldly Escort, CR 120.3): the permanent dealt damage to the controller this turn (the engine's `dealtDamageToYouThisTurn`). */
  readonly dealtDamageToYouThisTurn?: true;
  /** "controlled by a player who was dealt combat damage by three or more Pirates this turn" (Ahoy Mateys deck group 7, CR 510.2): the engine's `controllerDealtCombatDamageByAtLeast`. */
  readonly controllerDealtCombatDamageBy?: { readonly atLeast: number; readonly subtype: string };
  /** "target card exiled with ~" (Lorehold group 2, CR 607.2a): a card in exile that the permanent exiled with its linked ability (the engine's `exiledWithSource`). */
  readonly exiledWithSelf?: true;
  /** "target creature card exiled this way" (Espers to Magicite, CR 603.12): a card in exile that the resolution before the reflexive ability exiled (the engine's `exiledThisWay`). */
  readonly exiledThisWay?: true;
  /** "with power less than or equal to the amassed Army's power" (Grishnákh, CR 603.12, 701.47a): the engine's `powerAtMostMoved`, read in the reflexive ability after an amass. */
  readonly powerAtMostMoved?: true;
  /** "creature put onto the battlefield with ~" (issue 89, Animate Dead, CR 400.7): a permanent that an effect of this permanent put onto the battlefield (the engine's `putWithSource`). */
  readonly putWithSelf?: true;
  /**
   * "attached to it", "attached to enchanted creature", "that's attached to a creature" (Danitha deck group 3, D-426, CR 303.4, 301.5, 701.3): the object is a permanent attached to
   * another one. `it` is the permanent the statement is about (the lowering of a static ability reads it as the source or, for "enchanted creature gets ...", the permanent the
   * source is attached to); `type` a permanent of these card types.
   */
  readonly attachedTo?:
    | { readonly kind: 'it' }
    // the two things the lowering of a static ability makes of `it` (the source, or the permanent the source is attached to)
    | { readonly kind: 'source' }
    | { readonly kind: 'host' }
    // `controller` ("permanents you control", Umbra Mystic): who controls the permanent it is attached to, with no type
    | {
        readonly kind: 'type';
        readonly types: readonly string[];
        readonly controller?: 'you' | 'opponent';
      };
  /** "other than ¤" (Animal Friend, CR 113.6, 109.1): not the permanent that gives the quoted ability the count is in (the engine's `notGranter`). */
  readonly notGranter?: true;
  /** "that aren't enchanted" (`false`), "that are enchanted" (`true`) (D-426, CR 303.4): the permanent has no Aura attached to it (or has one). */
  readonly enchanted?: boolean;
  /** "equipped creature", "equipped attacking creature you control" (Limit Break deck group 1, CR 301.5): the permanent has an Equipment attached to it (the engine's `equipped`). */
  readonly equipped?: true;
  /** "creatures you control with a Communicator attached to them" (Starfleet Communicator, CR 301.5, 303.4): the permanent has a permanent of this subtype attached to it (the engine's `hasAttached`). */
  readonly hasAttached?: string;
  /** "it was enchanted or equipped" (Cass, Hand of Vengeance, CR 303.4, 301.5): the engine's `enchantedOrEquipped`. */
  readonly enchantedOrEquipped?: true;
  /** "enchanted by an Aura you control" (D-647, CR 303.4e): the engine's `enchantedByYou`. */
  readonly enchantedByYou?: true;
  /** "with another Aura attached to it" (Daybreak Coronet, CR 303.4a, 702.5a): the engine's `enchantedByOther`. */
  readonly enchantedByOther?: true;
  /** "but don't own", "you don't own" (CR 108.3): the engine's `notOwnedByYou`. */
  readonly notOwnedByYou?: true;
  /** "they don't own" of the player who casts (CR 108.3): the engine's `notOwnedByController`. */
  readonly notOwnedByController?: true;
  /** "you own" (CR 108.3): the engine's `ownedByYou`. */
  readonly ownedByYou?: true;
  /** "that target enchanted creature" (D-426, CR 601.2c, 303.4): of a spell, that it targets the permanent the source is attached to. Read in the filter of a cost reduction only. */
  readonly targetsHost?: true;
  /** D-645 (Killian, Ink Duelist): "Spells you cast that target a creature cost {2} less": what the spell a cost reduction is about targets, read from the spell as it is cast (never a member of a choice). */
  readonly castTargets?: IrFilter;
  /** D-149 (First Flight, Jubilant Skybonder): "Spells your opponents cast that target ~ cost {2} more": the spell a cost increase is about targets the object that has the ability (CR 601.2c, 113.6), read from the spell as it is cast. */
  readonly castTargetsSelf?: true;
  /** "Spells your opponents cast that target you or a permanent you control" (Monastery Siege, CR 601.2c, 601.2f): the player the ability belongs to or a permanent they control is a target. */
  readonly castTargetsYouOrYours?: true;
  /** "with power greater than its base power" (D-431, CR 208.4b): the engine's `powerAboveBase`. */
  readonly powerAboveBase?: true;
  /** "with toughness greater than its power" (Ghalta the Immovable, CR 208.1): the engine's `toughnessAbovePower`. */
  readonly toughnessAbovePower?: true;
  /** "if its power was different from its base power" (Jason Bright, CR 208.4b): the engine's `powerDiffersFromBase`. */
  readonly powerDiffersFromBase?: true;
  /** "with base power 0" (CR 208.4b): the engine's `basePowerIs`. */
  readonly basePowerIs?: number;
  /** "with base power and toughness 2/2" (CR 208.4b): the engine's `baseToughnessIs`, beside `basePowerIs`. */
  readonly baseToughnessIs?: number;
  /** "with base power or toughness 1" (CR 208.4b): the engine's `basePowerOrToughnessIs`. */
  readonly basePowerOrToughnessIs?: number;
  /** "each with base power or toughness 1 or less" (Angelic Aberration, CR 208.4b): the engine's `basePowerOrToughnessAtMost`. */
  readonly basePowerOrToughnessAtMost?: number;
  /**
   * "any number of target creature cards with total power 10 or less from your graveyard" (Reunion of the House, CR 115.1, 208.1): the powers of the targets of the slot add up to at
   * most this number; the engine's `TargetSpec.totalPowerAtMost`. Read only by the target slot of a noun of any number of targets (`declareTarget`).
   */
  readonly totalPowerAtMost?: number;
  /** "up to three target creature cards with total mana value 8 or less in your graveyard" (The War in Heaven, CR 115.1, 202.3): the engine's `TargetSpec.totalManaValueAtMost`, read by the target slot of a noun of up to a number of targets (`declareTarget`). */
  readonly totalManaValueAtMost?: number;
  /** "with power greater than or equal to the chosen number" (Expel the Interlopers, CR 208.1, 608.2c): the engine's `powerAtLeastChosenNumber`, read by the group of an effect. */
  readonly powerAtLeastChosenNumber?: true;
  /** "with power greater than or equal to that result" (Valiant Endeavor, CR 208.1, 706.3): the engine's `powerAtLeastDieResult`, read by the group of an effect after a die roll. */
  readonly powerAtLeastDieResult?: true;
  /** "with power greater (less) than the number of cards in your hand" (Nightmare Unmaking, CR 208.1, 402.1, 608.2c): the engine's `powerComparedToHandSize`, read by the group of an effect. */
  readonly powerComparedToHandSize?: 'greater' | 'less';
  /** "unless it's colorless or it's only the color its controller chose" (Selective Obliteration, CR 105.2, 101.4, 608.2d): the engine's `notColorlessNorOnlyChosenColor`, read by the group of an effect. */
  readonly notColorlessNorOnlyChosenColor?: true;
  /** "with mana value X" in the reflexive ability of "you may pay {X}" (Halo Forager, CR 107.3f, 603.12): the engine's `manaValueTriggerAmount`. Set by the lowering of the payment, never by a rule. */
  readonly manaValueTriggerAmount?: true;
  /** "with power equal to the amount of {E} paid this way" (Localized Destruction, issue 114; CR 107.3f, 208.1): the engine's `powerX`, read by the group of the follow-up of an energy offer. */
  readonly powerX?: true;
  /**
   * "with power greater than target creature's power" (CR 208.1, 608.2c): the engine's `powerGreaterThan` of the target this noun is. A target noun of its own, numbered with
   * the other targets of the text (the binding pass walks it, as it walks the controller of the filter); only the group of an effect reads it (`selectorOf`).
   */
  readonly powerGreaterThanNoun?: IrNoun;
  /**
   * "with power less than that creature's power" (Mandate of Abaddon, CR 208.1, 608.2c): the engine's `powerLessThan` of the object this noun is ("that creature", the antecedent of an
   * earlier sentence, or a target of its own); the binding pass walks it as it walks `powerGreaterThanNoun`.
   */
  readonly powerLessThanNoun?: IrNoun;
  /**
   * "all other cards with the same name as that card" (Echoing Return, CR 201.2, 608.2c): the engine's `sameNameAs` of the target this noun is. A target noun of its own, numbered with the
   * other targets of the text; the binding pass walks it as it walks `powerGreaterThanNoun`.
   */
  readonly sameNameAsNoun?: IrNoun;
  /**
   * "target nonland permanent an opponent controls and all tokens that player controls with the same name as that permanent" (Legions to Ashes, CR 608.2c): with `sameNameAsNoun`, the
   * target it is is selected too (the engine's `each.plus`), and `controllerOfNamed`: the objects are controlled by the controller of that target (the engine's `controlledBy`).
   */
  readonly withNamedTarget?: true;
  readonly controllerOfNamed?: true;
  /** "with power less than ~'s power" (issue 160, D-628, CR 208.1): the engine's `powerLessThanSource`. */
  readonly powerLessThanSource?: true;
  /** "with power less than or equal to ~'s power" (The Master, Mesmerist): the engine's `powerAtMostSource`. */
  readonly powerAtMostSource?: true;
  /** "with mana value less than ~'s power" (Pollywog Prodigy, CR 202.3, 208.1): the engine's `manaValueBelow` of the power of the permanent with the ability, as it is when the spell is cast. */
  readonly manaValueBelowSourcePower?: true;
  /** "with mana value less than the revealed card's mana value" (Calamity of the Titans, CR 202.3, 608.2h): the engine's `manaValueBelow` of the amount `revealedCard`. */
  readonly manaValueBelowRevealedCard?: true;
  /** "that creature has greater power than ~" (Conformer Shuriken, CR 208.1): the engine's `powerGreaterThanSource`. */
  readonly powerGreaterThanSource?: true;
  /** "that creature shares a color with the mana that land produced" (C.A.M.P., CR 106.12): the engine's `sharesColorWithTriggerMana`. */
  readonly sharesColorWithTriggerMana?: true;
  /** "any target": a creature, player, planeswalker or battle (CR 115.4). */
  readonly anyTarget?: boolean;
  /**
   * "creatures named ~" (Prismari deck group 2, D-656, CR 201.2): the objects have the name of the card the text is on (the tilde). Only the group noun of an effect (`selector:named`)
   * reads it, with the card's own name; any other noun that carries it is refused, so it is never dropped.
   */
  readonly namedSelf?: true;
  /** "a card named God-Pharaoh's Gift" (issue 104, CR 201.2): the object's name is exactly this text (the engine's `named`). Read only after a card of a library search. */
  readonly named?: string;
  /** The words the filter was read from, for diagnostics and templateOf. */
  readonly raw: string;
}

export type IrAmount =
  | { readonly kind: 'number'; readonly value: number; readonly span: Span }
  | {
      readonly kind: 'x';
      readonly span: Span /** "twice X": X multiplied by this (an integer of 2 or more). */;
      readonly times?: number;
    }
  // "for each creature you control"
  | { readonly kind: 'countOf'; readonly of: IrNoun; readonly span: Span }
  | {
      readonly kind: 'powerOf';
      readonly of: IrNoun;
      readonly span: Span;
      /** "equal to its base power" (Curie, CR 208.4b): the power before counters and effects that only modify it; the engine's `basePowerOf`. */
      readonly base?: true;
    }
  // "equal to that card's mana value" (CR 202.3), stage P11
  | {
      readonly kind: 'manaValueOf';
      readonly of: IrNoun;
      readonly span: Span;
      readonly total?: true;
    }
  // "for each of that spell's colors" (issue 145, CR 105.2): how many colors the object has
  | { readonly kind: 'colorsOf'; readonly of: IrNoun; readonly span: Span }
  // "for each color among permanents you control" (stage P37, D-180, CR 105.2): the colors the permanents have between them, each once
  // `andSpellsCast` (First Family): "... and spells you've cast this turn", the colors of the spells cast this turn count too
  | {
      readonly kind: 'colorsAmong';
      readonly of: IrNoun;
      readonly andSpellsCast?: true;
      readonly span: Span;
    }
  // "the number of card types among cards in your graveyard" (Hylda deck group 2, D-518, CR 205.2a): the card types the cards of the group have between them, each once
  // `also` (Happily Ever After): "... among permanents you control and/or cards in your graveyard", the second group whose types are counted with the first
  | {
      readonly kind: 'cardTypesAmong';
      readonly of: IrNoun;
      readonly also?: IrNoun;
      /** "permanent types among cards in your graveyard" (Matzalantli, CR 110.4a): only the permanent card types are counted. */
      readonly permanentOnly?: true;
      readonly span: Span;
    }
  // "for each creature type among creatures you control" (Valiant Changeling, CR 205.3m): the creature types the permanents of the group have between them, each once
  | { readonly kind: 'creatureTypesAmong'; readonly of: IrNoun; readonly span: Span }
  | { readonly kind: 'basicLandTypesAmong'; readonly of: IrNoun; readonly span: Span }
  // "the number of planeswalker types among planeswalkers you control" (Tam, the Possibility, CR 205.3j): the planeswalker types the permanents of the group have between them, each once
  | { readonly kind: 'planeswalkerTypesAmong'; readonly of: IrNoun; readonly span: Span }
  // "the number of different kinds of counters among permanents you control" (Perrie, the Pulverizer, CR 122.1): the kinds of counter the permanents of the group have between them, each once
  | { readonly kind: 'counterKindsAmong'; readonly of: IrNoun; readonly span: Span }
  | { readonly kind: 'greatestSharedCreatureType'; readonly of: IrNoun; readonly span: Span }
  // "for each different mana value among instant and sorcery cards in your graveyard" (Eris, issue 121, CR 202.3): the distinct mana values the cards of the group have, each once
  | { readonly kind: 'differentManaValuesAmong'; readonly of: IrNoun; readonly span: Span }
  // "equal to the number of differently named tokens you control" (Neriv, issue 101, CR 201.2): the distinct names the permanents of the group have, each once
  | { readonly kind: 'differentNamesAmong'; readonly of: IrNoun; readonly span: Span }
  // "you control three or more creatures with different powers" (Augur of Autumn, CR 208.1): the distinct powers the permanents of the group have, each once
  | { readonly kind: 'differentPowersAmong'; readonly of: IrNoun; readonly span: Span }
  // "for each time it was kicked" (CR 702.33c), stage P17; `who` is the word that says which object
  | { readonly kind: 'timesKicked'; readonly who: 'self' | 'it'; readonly span: Span }
  // "where X is the number of times ~ has mutated" (Insatiable Hemophage, CR 702.140c, 730.2): the times a mutating creature spell merged with the permanent of the ability
  | { readonly kind: 'timesMutated'; readonly span: Span }
  // "equal to the total life lost this way" (CR 702.101a), stage P21: what an earlier loss of life in the same text lost
  | { readonly kind: 'lifeLostThisWay'; readonly span: Span }
  // "equal to the life that player lost this turn" (Hashaton deck group 2, D-365, CR 119.3): the life the player the instruction affects lost this turn
  | { readonly kind: 'lifeLostThisTurn'; readonly span: Span }
  // "equal to the number of creatures attacking them" (issue 101, CR 508.1b): each player the life loss affects loses their own number
  | { readonly kind: 'attackersOfAffected'; readonly span: Span }
  // "equal to the number of cards in that player's hand" (CR 402.1): each player the damage is dealt to is hurt for their own hand size
  | { readonly kind: 'cardsInHandOfAffected'; readonly span: Span }
  | { readonly kind: 'lifeGainedThisTurn'; readonly span: Span }
  // "the amount of life you lost this turn" (Betor, CR 119.3): the controller's own, valid anywhere an amount is
  | { readonly kind: 'controllerLifeLostThisTurn'; readonly span: Span }
  | { readonly kind: 'opponentsLifeLostThisTurn'; readonly span: Span }
  // "where X is the difference" between the starting life total and yours (Shadow of Mortality, CR 119.1, 903.7): never below 0
  | { readonly kind: 'lifeBelowStarting'; readonly span: Span }
  | { readonly kind: 'lifeGainedOrLostThisTurn'; readonly span: Span }
  | {
      readonly kind: 'enteredThisTurn';
      readonly types?: readonly string[];
      readonly token?: boolean;
      readonly controller: 'you' | 'any';
      readonly span: Span;
    }
  | {
      readonly kind: 'diedThisTurn';
      readonly types?: readonly string[];
      readonly token?: boolean;
      readonly controller: 'you' | 'any';
      /** "A modified creature died under your control this turn" (CR 700.9): only the permanents that were modified as they died. */
      readonly modified?: true;
      /** "Another Human died under your control this turn" (CR 700.4, 205.3): only the permanents that had this subtype as they died. */
      readonly subtype?: string;
      /** "A non-Skeleton creature died under your control this turn" (Cult Conscript, CR 700.4, 205.3): only the permanents that did not have this subtype as they died. */
      readonly notSubtype?: string;
      /** "A permanent left the battlefield under your control this turn" (Revolt, CR 207.2c): every permanent that left it, for any zone. */
      readonly leftBattlefield?: true;
      /** "Put into your graveyard from the battlefield this turn" (Caller of the Claw, CR 400.3): only the permanents the controller owned, whoever controlled them. */
      readonly intoYourGraveyard?: true;
      readonly span: Span;
    }
  // "for each card you've drawn this turn" (Feather deck group 1, D-450, CR 121.1): the cards the controller has drawn so far this turn
  | { readonly kind: 'cardsDrawnThisTurn'; readonly span: Span }
  | { readonly kind: 'diedBatchTotalPower'; readonly span: Span }
  // "the greatest number of cards an opponent has drawn this turn" (Thought Sponge, CR 121.1): the most any one other player has drawn so far this turn
  | { readonly kind: 'greatestCardsDrawnByAnOpponent'; readonly span: Span }
  // "for each card you've discarded this turn" (Living Laser, CR 701.9a): the cards the controller has discarded so far this turn
  | { readonly kind: 'cardsDiscardedThisTurn'; readonly span: Span }
  // "the greatest amount of damage dealt by a source to a permanent or player this turn" (Impact Resonance, CR 120.3): the most one source has dealt one permanent or player this turn
  | { readonly kind: 'greatestDamageThisTurn'; readonly span: Span }
  // "for each creature that attacked this turn" (Rowdy Research, CR 508.1): the different creatures declared as attackers this turn
  | { readonly kind: 'creaturesAttackedThisTurn'; readonly span: Span }
  // "for each creature you controlled that dealt combat damage to a player this turn" (Excess, CR 510.2): the different creatures the controller controlled as they dealt it
  | { readonly kind: 'creaturesDealtCombatDamageThisTurn'; readonly span: Span }
  // "the number of opponents you attacked this turn" (Korok, Liberated Rage, CR 508.1b, 508.6): the different opponents attacked as players this turn
  | { readonly kind: 'opponentsAttackedThisTurn'; readonly span: Span }
  // "the number of opponents that were dealt combat damage this turn" (Tymna the Weaver, CR 510.2)
  | { readonly kind: 'opponentsCombatDamagedThisTurn'; readonly span: Span }
  // "for each {E} you've paid or lost this turn" (Blaster Hulk, CR 107.14): the energy the controller paid or lost this turn
  // "the revealed card's mana value / power" (Disaster Radius, CR 608.2h): the card the spell's additional cost revealed from the hand, the engine's `revealedCard`.
  | { readonly kind: 'revealedCard'; readonly stat: 'manaValue' | 'power'; readonly span: Span }
  | { readonly kind: 'energyPaidOrLostThisTurn'; readonly span: Span }
  // "the number of experience counters you have" (Meren of Clan Nel Toth, CR 122.1): the experience counters the controller has now
  | { readonly kind: 'experienceCounters'; readonly span: Span }
  // "the damage dealt to your opponents this turn" (Notorious Throng, CR 120.3, 102.2): all the damage dealt to the opponents of the controller so far this turn
  | {
      readonly kind: 'damageDealtToOpponentsThisTurn';
      /** "the total amount of noncombat damage ..." (Chandra's Incinerator, CR 120.2b). */
      readonly noncombat?: true;
      readonly span: Span;
    }
  // "for each rad counter you have", "the total number of rad counters among players" (Mariposa Military Base, Vault 12: The Necropolis, CR 122.1i, 728.1): the rad counters of the controller or of every player
  | { readonly kind: 'radCounters'; readonly players: 'you' | 'eachPlayer'; readonly span: Span }
  // "for each counter among players and permanents" (Lumbering Megasloth, CR 122.1): the counters on the battlefield permanents plus those the players have
  | { readonly kind: 'countersAmongPlayersAndPermanents'; readonly span: Span }
  // "the amount of {E} you have" (Razorfield Ripper, CR 107.14, 122.1): the energy counters the controller has now
  | { readonly kind: 'energyCounters'; readonly span: Span }
  // "the number of creatures in your party" (CR 700.8): the party of the controller, up to one each of Cleric, Rogue, Warrior and Wizard
  | { readonly kind: 'partySize'; readonly span: Span }
  // "the greatest number noted for it this turn" (Bell Borca, Spectral Sergeant, CR 604.3): the greatest of the numbers the permanent's own noting ability kept this turn
  | { readonly kind: 'greatestNoted'; readonly span: Span }
  // "the number of instant and sorcery spells you've cast this turn" (Prismari deck group 1, D-638, CR 601.2i): the spells the controller has cast so far this turn, of the card types named.
  | {
      readonly kind: 'spellsCastThisTurn';
      readonly ofTypes?: readonly string[];
      // "for each other instant and sorcery spell you've cast this turn" (Lock and Load, issue 121): the spell that is resolving is not counted.
      readonly otherThanThis?: true;
      // "for each spell you've cast this turn from anywhere other than your hand" (Surge of Brilliance, CR 601.2a): only the spells cast from another zone.
      readonly notFromHand?: true;
      // "the number of spells cast this turn" (Magus of the Mind): every player's spells.
      readonly everySeat?: true;
      readonly span: Span;
    }
  // "the greatest mana value among instant and sorcery spells you've cast this turn" (Prismari deck group 2, D-646, CR 202.3, 601.2i): the largest mana value of the spells the controller
  // has cast so far this turn, of the card types named.
  | {
      readonly kind: 'greatestManaValueCast';
      readonly ofTypes?: readonly string[];
      readonly span: Span;
    }
  // "the total mana value of other spells you've cast this turn" (Call Forth the Tempest, CR 202.3, 601.2i).
  | { readonly kind: 'totalManaValueCast'; readonly otherThanThis?: true; readonly span: Span }
  // "the number of cards that were put into your graveyard from your hand or library this turn" (issue 102, Welcome the Dead, CR 404.1): the cards the controller owns that went to a graveyard
  // from the zones named this turn.
  | {
      readonly kind: 'cardsToGraveyardThisTurn';
      readonly from: readonly ('hand' | 'library')[];
      /** "their graveyard from anywhere" (Fraying Sanity): every zone, the enchanted player's cards. */
      readonly anywhere?: 'enchantedPlayer';
      /** "put into target player's graveyard from their library" (Cruel Calculations): the player whose graveyard it is; absent for "your graveyard". */
      readonly of?: IrNoun;
      readonly span: Span;
    }
  // Stage P28 (D-131): "equal to that creature's toughness", "for each +1/+1 counter on ~"
  | { readonly kind: 'toughnessOf'; readonly of: IrNoun; readonly span: Span }
  | {
      readonly kind: 'countersOn';
      readonly of: IrNoun;
      /** The kind of counter; left out for "the number of counters on that creature" (every kind added together). */
      readonly counter?: string;
      /** "for each kind of counter on it" (Blitzball Stadium, CR 122.1): the number of different kinds of counter, not of counters. Never with `counter`. */
      readonly kinds?: true;
      readonly span: Span;
    }
  // "the number of +1/+1 counters on lands you control" (Toph, the Blind Bandit, CR 122.1): the counters of one kind on the permanents of a group, added together
  | {
      readonly kind: 'countersOnGroup';
      readonly of: IrNoun;
      readonly counter: string;
      readonly span: Span;
    }
  // "the greatest power among creatures you control", "the total power of creatures you control"
  | {
      readonly kind: 'aggregate';
      readonly how: 'greatest' | 'total';
      readonly stat: 'power' | 'toughness' | 'manaValue' | 'counters';
      /** "for each +1/+1 counter among other creatures you control" (Ascendant Acolyte, CR 122.1): with the stat `counters`, only the counters of this kind. */
      readonly counter?: string;
      readonly of: IrNoun;
      /** "the greatest mana value among noncreature permanents you control and noncreature cards in your graveyard" (Dragon Man, CR 202.3): the second group, of cards in another zone. */
      readonly also?: IrNoun;
      /** "... as you cast this spell" (stage P32, D-147, CR 601.2d): read once, as the spell is cast, not as it resolves. */
      readonly asCast?: true;
      readonly span: Span;
    }
  // "the greatest power among those creatures" of an attack batch trigger (CR 508.1): the creatures the declaration of the trigger held
  | { readonly kind: 'attackersGreatestPower'; readonly span: Span }
  // "the greatest power among creatures sacrificed this way" (Shadowgrange Archfiend, CR 701.21a): over everything the sacrifices earlier in the text sacrificed
  | {
      readonly kind: 'greatestAmongSacrificed';
      readonly stat: 'power' | 'toughness';
      /** "the total power of the creatures sacrificed this way": the sum, not the greatest (Reign of the Pit). */
      readonly total?: true;
      readonly span: Span;
    }
  // "the greatest mana value among your commanders" (stage P32, D-147, CR 903.3, 202.3)
  /** `zones`: "a commander you own on the battlefield or in the command zone" (Visions of Glory, CR 903.3, 108.3): only the commanders in these zones. */
  | {
      readonly kind: 'commanderManaValue';
      readonly zones?: readonly ('battlefield' | 'command')[];
      /** "the greatest mana value among commanders you control" (Command Chair, CR 903.3): the commanders of any player that are permanents the controller controls. */
      readonly controlled?: true;
      /** "the mana value of a commander you own on ..." (Stinging Study, CR 903.3, 608.2d): the controller chooses one commander's value, not the greatest. */
      readonly chosen?: true;
      /** "a commander they own on ..." (Imposing Grandeur, CR 101.4): the player a "may" sentence asked, who acts as "you"; refused anywhere else. */
      readonly theirs?: true;
      readonly span: Span;
    }
  // "for each time you've cast your commander from the command zone this game" (stage P68, D-229, CR 903.8)
  | {
      readonly kind: 'commanderCasts';
      readonly player?: IrNoun;
      /** "two +1/+1 counters on it for each time you've cast your commander" (The Swarmlord): the count multiplied, 2 or more. */
      readonly times?: number;
      readonly span: Span;
    }
  // "your life total" or the life total of the player this effect names (CR 119.1)
  | { readonly kind: 'lifeTotalOf'; readonly of: IrNoun; readonly span: Span }
  // "the highest life total among all players" (Arbiter of Knollridge, CR 119.1)
  | { readonly kind: 'greatestLifeTotal'; readonly span: Span }
  // "half their library, rounded down" (Singularity Rupture, CR 401.1, 701.17a): the number of cards in the library of the player this effect names
  | { readonly kind: 'cardsInLibraryOf'; readonly of: IrNoun; readonly span: Span }
  // "the damage dealt to target opponent this turn" (CR 120.3): all the damage dealt to the player so far this turn
  | { readonly kind: 'damageDealtToThisTurn'; readonly of: IrNoun; readonly span: Span }
  // "the amount of damage dealt to ~ this turn by sources they controlled" (Grothama, All-Devouring, CR 120.3): what sources of each player dealt to the permanent of the ability
  | { readonly kind: 'damageToThisThisTurn'; readonly span: Span }
  // "the greatest number of artifacts an opponent controls" (CR 109.4): the most of those objects any one opponent controls
  | {
      readonly kind: 'greatestCountOfAnOpponent';
      readonly of: IrNoun;
      readonly span: Span;
      /** "the greatest number of creatures a player controls" (Investigator's Journal, CR 109.4): every player, the controller too. */
      readonly anyPlayer?: true;
    }
  // "the number of profit votes" (stage P44, D-195, CR 701.38a): the votes for one option of a vote earlier in the text, the option as the card writes it
  | { readonly kind: 'votesFor'; readonly option: string; readonly span: Span }
  // "your devotion to black" (CR 700.5), "the number of colors in your commanders' color identity" (CR 903.4)
  | { readonly kind: 'devotion'; readonly colors: readonly string[]; readonly span: Span }
  | { readonly kind: 'commanderColors'; readonly span: Span }
  // "the number of opponents you have" (CR 102.2)
  | { readonly kind: 'opponentCount'; readonly span: Span }
  // "for each player who has lost the game" (CR 104.3, 800.4a): the players, the controller included, who have lost; read by a static ability's +N/+N only
  | { readonly kind: 'playersLost'; readonly span: Span }
  /** "For each land on the battlefield with the same name as the exiled card" (Strata Scythe, CR 201.2, 607.2a). */
  | { readonly kind: 'linkedExileNameCount'; readonly cardType: 'land'; readonly span: Span }
  // "for each graveyard with seven or more cards in it" (Master's Councillors, CR 404.1): the graveyards of all players that hold that many cards; read by a static ability's +N/+N only
  | { readonly kind: 'graveyardsWithAtLeast'; readonly atLeast: number; readonly span: Span }
  // "for every seven cards in your graveyard" (Dark Matter Manipulator, CR 107.1a): the whole groups of `per` objects `of` counts; read by a static ability's +N/+N only
  | { readonly kind: 'perEvery'; readonly per: number; readonly of: IrAmount; readonly span: Span }
  // "for each poison counter your opponents have" (CR 122.1, 102.2): the poison counters the opponents have between them
  | { readonly kind: 'opponentsPoison'; readonly span: Span }
  // "for each poison counter its controller has" (Phyresis Outbreak, CR 122.1): the controller's poison counters, for each creature a pump affects
  | { readonly kind: 'affectedControllerPoison'; readonly span: Span }
  // "for each player who lost life this turn", "the number of your opponents who were dealt combat damage by ~ this turn" (CR 102.1): the players the noun names
  | { readonly kind: 'playerCount'; readonly of: IrNoun; readonly span: Span }
  // "where X is the number of Bobbleheads you control as you activate this ability" (Endurance Bobblehead, CR 602.2b, 107.3c): the amount is read as the ability is activated, which only the
  // number of targets of an activated ability ("up to X target creatures") reads; every other reading refuses it
  | { readonly kind: 'asActivated'; readonly of: IrAmount; readonly span: Span }
  // "half the number of Zombies you control, rounded down" (CR 107.1a: the rounding is stated)
  | {
      readonly kind: 'half';
      readonly of: IrAmount;
      readonly round: 'down' | 'up';
      /** "a third of their life, rounded up" (CR 107.1a): divided by 3 instead of 2. */
      readonly divisor?: 3;
      readonly span: Span;
    }
  // "twice the number of ...", "2 life for each ...": a whole number of 2 or more times an amount
  | {
      readonly kind: 'multiple';
      readonly factor: number;
      readonly of: IrAmount;
      readonly span: Span;
    }
  // "the number of cards in your hand minus 4" (D-321, CR 107.1b: a negative result counts as 0): a whole number of 1 or more taken away
  | { readonly kind: 'minus'; readonly of: IrAmount; readonly by: number; readonly span: Span }
  // "the number of Zombies on the battlefield plus the number of Zombie cards in all graveyards"
  | { readonly kind: 'sum'; readonly of: readonly IrAmount[]; readonly span: Span }
  // "the number of Zombies you control or the number of Zombie cards in your graveyard, whichever is greater" (CR 608.2c)
  | {
      readonly kind: 'extreme';
      readonly pick: 'greater' | 'lesser';
      readonly of: readonly IrAmount[];
      readonly span: Span;
    }
  // "the difference between that creature's power and its toughness" (Jaws of Defeat, CR 608.2c): the positive gap between two amounts
  | {
      readonly kind: 'difference';
      readonly of: readonly IrAmount[];
      /** "<amount> minus <amount>" (Mr. Foxglove, CR 107.1b): the first less the second, floored at 0, not the positive gap between them. */
      readonly ordered?: true;
      readonly span: Span;
    }
  // "If that player has more cards in hand than you", "draw cards equal to the difference" (Slithermuse, CR 608.2c): how much more of `stat` the player chosen before has than you; the
  // words "the difference" name no stat, so it is absent there and the lowering takes the one the condition before it compared
  | {
      readonly kind: 'chosenPlayerLead';
      readonly stat?: 'life' | 'cardsInHand';
      readonly span: Span;
    }
  // "searches their library for a number of basic land cards less than or equal to the difference" (Scholarship Sponsor, CR 608.2c): how much more the player with the most has than the searching
  // player; no stat in the words, the lowering takes the one the subject ("each player who controls fewer lands than ...") compared
  | { readonly kind: 'statGapToMost'; readonly span: Span }
  // "for each opponent who has more cards in hand than you"
  | {
      readonly kind: 'opponentsWithMore';

      readonly stat: 'life' | 'cardsInHand' | 'creatures' | 'lands';
      readonly fewer?: true;
      // "at least two more lands than you" (Isolated Watchtower, CR 602.5b): the least margin, from 2.
      readonly by?: number;
      readonly span: Span;
    }
  // "for each creature sacrificed this way", "for each opponent who drew a card this way": what an earlier
  // instruction of the same text did; `words` are the type words the text names (the lowering checks them
  // against that instruction), `who` which players the wording names ("opponent", "player" or none)
  | {
      readonly kind: 'thisWay';
      readonly what:
        | 'sacrificed'
        | 'destroyed'
        // Out of Time (CR 702.26a): "for each creature that phased out this way".
        | 'phasedOutCreatures'
        | 'destroyedOwnNontoken'
        | 'destroyedOwnCreatures'
        | 'destroyedNontokenCreatures'
        | 'destroyedNonartifactCreatures'
        | 'destroyedCreaturesOfAffected'
        | 'destroyedValue'
        | 'goadedPower'
        | 'goadedCount'
        | 'playersDrew'
        | 'cardsDrawn'
        | 'cardsRevealed'
        | 'tapped'
        | 'discarded'
        | 'milledValue'
        | 'milledCreature'
        | 'milledLand'
        | 'landCardsToGraveyard'
        | 'discardedMost'
        | 'discardedGreatest'
        | 'discardedTypeCount'
        | 'exiledCreatures'
        | 'exiledCreatureCards'
        | 'exiledArtifactOrLandCards'
        | 'damageDealt'
        | 'objectsDamaged'
        | 'excessDamageDealt'
        | 'countersRemoved'
        | 'returnedToHand'
        | 'returned';
      readonly words: readonly string[];
      readonly who?: 'opponent' | 'player';
      /** "that many" (stage P30): the number of whatever the instruction before it did, whichever words the text uses. */
      readonly thatMany?: true;
      readonly span: Span;
    }
  // Stage P29 (D-133): "you gain that much life": the damage of the event that caused the trigger
  // `life`: "where X is the amount of life you gained" (Field-Tested Frying Pan), read only where the trigger is life being gained.
  // `scry`: "where X is the number of cards looked at while scrying this way" (Elminster), read only where the trigger is a scry.
  | {
      readonly kind: 'triggerDamage';
      readonly life?: true;
      readonly scry?: true;
      /**
       * "where X is the number of nonland cards milled this way" (The Wise Mothman, CR 701.17a): the cards of the kind (`nonland`, `creature`, `` for any card) the instruction that
       * caused a "cards are milled" trigger milled, read only where the trigger is of the same kind.
       */
      readonly milled?: string;
      /** "where X is that excess damage" (Fall of Cair Andros, CR 120.10): the excess of the damage of a "dealt excess damage" trigger, read only in the body of such a trigger. */
      readonly excess?: true;
      /** "create that many ... tokens": after an instruction that moved cards, the cards it moved (CR 608.2c); in a damage trigger, the event's amount. */
      readonly thatMany?: true;
      readonly span: Span;
    }
  // Galadriel deck, group 3 (CR 706.2): "Scry X, where X is the result": the natural result of the die rolled earlier in the text
  | { readonly kind: 'dieResult'; readonly span: Span }
  // Reckless Endeavor (CR 706.3): "the other result" of two dice rolled and one result chosen
  | { readonly kind: 'otherDieResult'; readonly span: Span }
  // Danse Macabre (CR 701.21a, 113.7a): "the toughness of the creature you sacrificed this way": the toughness the creature the controller sacrificed earlier in the text had (0 when none)
  | { readonly kind: 'sacrificedToughness'; readonly span: Span }
  // Surrounded by Orcs (CR 701.47a, 701.47b, 208.1): "where X is the amassed Army's power": the power of the Army the amass before it chose, read as the effect runs
  | { readonly kind: 'amassedArmyPower'; readonly span: Span }
  // Phyrexian Processor (CR 119.4, 614.12): "where X is the life paid as ~ entered": what the permanent paid for "As ~ enters, pay any amount of life"
  | { readonly kind: 'lifePaidAsEntered'; readonly span: Span }
  // Geometric Nexus (CR 602.2b, 122.1): "where X is the number of charge counters removed this way": the counters of the kind the cost "Remove all charge counters from ~" took off
  | { readonly kind: 'countersRemovedAsCost'; readonly counter: string; readonly span: Span }
  | { readonly kind: 'triggerTargetCount'; readonly span: Span }
  // Issue 81 (The Ur-Sphinx): "that many" in a "whenever one or more Sphinxes attack" trigger: the creatures of the declaration the trigger counted
  | { readonly kind: 'triggerAttackerCount'; readonly span: Span }
  // She-Hulk, Wallbreaker (CR 509.1h): "for each creature blocking it": the creatures blocking the attacker a `becomesBlocked` trigger is about
  | { readonly kind: 'blockersOfTriggerSubject'; readonly span: Span }
  // Ahoy Mateys deck, Malcolm: "for each opponent dealt damage": the opponents the group of sources of a damage batch trigger damaged
  | { readonly kind: 'triggerDamagedPlayerCount'; readonly span: Span }
  // Death Toll deck, Polluted Cistern (CR 205.2a, 603.2c): "for each card type among those cards", the card types of the cards a batch trigger saw, each once
  | { readonly kind: 'cardTypesAmongThoseCards'; readonly span: Span }
  // Stage P34 (D-152, CR 701.57): "a number of tapped Treasure tokens equal to the difference" between 10 and the mana value of the card discovered
  | { readonly kind: 'shortfall'; readonly limit: number; readonly span: Span }
  // Stage P39 (D-184, CR 601.2h): "the amount of mana spent to cast it", "for each mana from an artifact source spent to cast it"; `fromType` is the
  // card type of the source ("artifact"), `who` the word for the spell
  | {
      readonly kind: 'manaSpent';
      readonly fromType?: string;
      /** "for each {S} spent to cast ~" (D-260, CR 107.4h): only the mana of snow sources. */
      readonly snow?: true;
      /** "the number of colors of mana spent to cast ~" (Converge, issue 310, CR 105.1): how many of the five colors the mana spent had. */
      readonly colors?: true;
      readonly who: 'self' | 'it' | 'thatSpell';
      readonly span: Span;
    }
  // Stage P34 (D-152, CR 400.7): "for each of those cards that are still exiled", the cards an earlier instruction of the same text exiled
  | { readonly kind: 'exiledStillThere'; readonly span: Span }
  // Issue 144 (CR 608.2c): "for each card put into your graveyard this way", the cards the instruction before it moved
  | { readonly kind: 'movedCount'; readonly span: Span }
  // Stitcher Geralf (CR 208.1, 608.2c): "the total power of the cards exiled this way", the stat of the cards the instruction before it moved, added
  | {
      readonly kind: 'movedTotal';
      readonly stat: 'power' | 'toughness' | 'manaValue';
      readonly span: Span;
    }
  // CR 705.2 (Mirror March): "for each flip you won", the coins the text flipped before it that the controller won
  | { readonly kind: 'coinFlipsWon'; readonly span: Span }
  // Oona, Queen of the Fae (issue 138, CR 608.2c, 105.1): "for each card of the chosen color exiled this way", the cards the instruction before it exiled that have the color a "Choose a color" chose
  | { readonly kind: 'exiledOfChosenColor'; readonly span: Span }
  // Pako, Arcane Retriever (CR 608.2c, 205.2): "for each noncreature card exiled this way", the cards the instruction before it exiled that are not of the card type
  | { readonly kind: 'exiledNonType'; readonly type: string; readonly span: Span }
  // Vault 21: House Gambit (CR 202.3, 608.2c): "for each of those cards that has the same mana value as another card revealed this way"
  | { readonly kind: 'sharingManaValueRevealed'; readonly span: Span }
  // D-654 (CR 603.10a, 113.7a): "for each Aura you controlled that was attached to it": the Auras of the controller that were attached to the permanent the trigger is about
  | { readonly kind: 'aurasAttachedToIt'; readonly span: Span }
  /** Number of cards selected for the spell's optional additional exile cost (D-575). */
  | { readonly kind: 'exiledAsCost'; readonly span: Span };

export interface IrDuration extends IrNode {
  readonly kind: 'duration';
  readonly scope:
    | 'untilEndOfTurn'
    // "until end of combat" (Tahngarth, First Mate, CR 500.5a): the effect ends as the combat phase ends
    | 'untilEndOfCombat'
    | 'untilYourNextTurn'
    | 'untilEndOfNextTurn'
    // "until your next end step" (stage P34, D-152, CR 611.2a): it ends as the next end step of the controller begins
    | 'untilYourNextEndStep'
    // "for as long as they remain exiled" (stage P41, D-188, CR 406.3): the permission of the cards an effect exiled, which ends only as they leave exile
    | 'whileExiled'
    // "until you exile another card with ~" (Furious Rise, CR 607.2a, 611.2a): the permission of the card a linked ability exiled ends as that permanent exiles another one
    | 'untilYouExileAnotherWithSelf'
    // "for as long as you control ~" (stage P42, D-190, CR 611.2b): the control an effect gave ends as the permanent with the ability leaves or changes controller
    | 'whileYouControlSelf'
    // "for as long as you control ~ and ~ remains tapped" (CR 611.2b): as above, also ending as the permanent untaps
    | 'whileYouControlSelfAndTapped'
    // "for as long as ~ remains on the battlefield" (stage P50, D-207, CR 611.2b): the effect of an ability of a permanent ends as that permanent leaves
    | 'whileSelfRemains'
    // "for as long as ~ remains tapped" (Immovable Rod, CR 611.2b): the effect of an ability of a permanent ends as that permanent untaps or leaves
    | 'whileSelfTapped'
    | 'asLongAs'
    | 'thisTurn'
    // "attacks this combat if able" (issue 144, CR 506.1, 508.1d, 611.2a): the requirement ends with the combat phase
    | 'thisCombat'
    // "that creature attacks during its controller's next combat phase if able" (Sizzling Soloist, CR 508.1d, 611.2a): the requirement lasts until the next combat of the creature's controller ends
    | 'untilItsControllersNextCombat';
  /** "for as long as you control a Dragon" */
  readonly condition?: IrCondition;
}

export interface IrCondition extends IrNode {
  readonly kind: 'condition';
  readonly test: // if you control six or more lands
    | { readonly kind: 'control'; readonly noun: IrNoun; readonly atLeast?: IrAmount }
    // if you do
    | { readonly kind: 'didPrevious' }
    // "If you cast a spell this way," (Helmut Zemo, Mastermind, CR 608.2c, 608.2g): the cast the sentence before it offered was made
    | { readonly kind: 'castThisWay' }
    // "If the player doesn't" (stage P52, D-210): the player an earlier "may have you" sentence asked said no
    | { readonly kind: 'declined' }
    // "If you don't put it onto the battlefield, ..." (Danitha deck group 1b, D-403, CR 608.2c): the card the sentence before it offered to put onto the battlefield did not enter it
    | { readonly kind: 'notPutOntoBattlefield' }
    // "If a creature card was discarded this way", "if a noncreature card was discarded this way" (stage P52, D-210, CR 608.2c), "if a land card is discarded this way" (Lord Windgrace)
    | {
        readonly kind: 'discardedThisWay';
        readonly card: 'creature' | 'noncreature' | 'land' | 'artifact';
      }
    // "If you discarded an instant or sorcery card this way" (D-358, CR 608.2c, 701.9): what a discard before it in the same text did
    | { readonly kind: 'discardedSpellThisWay' }
    // "If you discarded the card with the greatest mana value among those cards or tied for greatest" (Cait, Cage Brawler, CR 202.3, 608.2c): what the discards before it in the same text did
    | { readonly kind: 'discardedGreatestThisWay' }
    // "If it has greater power than ~" (Federation Fleet deck, group D, CR 208.1, 603.4): the power of the creature the trigger is about against the power of the permanent with the ability
    | { readonly kind: 'subjectGreaterPower' }
    // "If you put two or more +1/+1 counters on creatures this way" (Federation Fleet deck, group D, CR 122.6, 608.2c): what the counters an instruction before it in the same text put on creatures were
    | {
        readonly kind: 'putCountersThisWay';
        readonly counter: string;
        readonly atLeast: number;
      }
    // "If you return four or more nontoken permanents you control this way" (Flood of Tears, CR 608.2c, 110.5): the nontoken permanents of the controller a return before it in the same text put into a hand
    | { readonly kind: 'returnedOwnNontokenThisWay'; readonly atLeast: number }
    // "If you search your library this way" (Lorehold group 1, CR 608.2c, 701.23): what a search before it in the same text did
    | { readonly kind: 'searchedThisWay' }
    // "If excess damage was dealt this way" (Bolg of the North, CR 120.10, 608.2c): the damage of a `dealDamage` before it in the same text was more than lethal damage to a permanent
    | { readonly kind: 'excessDamageThisWay' }
    // "If you didn't draw cards this way" (Mr. Foxglove, CR 608.2c, 121.1): no card was drawn by a draw of the controller before it in the same text
    | { readonly kind: 'notDrewThisWay' }
    // "If no counters were removed this way" (Bounty of the Luxa, CR 608.2c, 122.1): no counter came off a permanent by a removal before it in the same text
    | { readonly kind: 'noCountersRemovedThisWay' }
    // "If time gets more votes", "if the vote is tied" (issue 17, CR 701.38a): the tally of the vote before it in the same text; the option as the card words it
    | { readonly kind: 'voteMost'; readonly option: string }
    | { readonly kind: 'voteTied' }
    // "If each opponent chose silence" (Prisoner's Dilemma, CR 101.4): the tally of the choice before it in the same text; the word as the card words it
    | { readonly kind: 'allChose'; readonly option: string }
    // "If they match" (Expert-Level Safe, CR 101.4): the choices of the players of the choice before it in the same text were all the same
    | { readonly kind: 'choicesMatch' }
    // "If a creature is destroyed this way" (Death Toll deck, CR 608.2c, 701.8): what a destroy before it in the same text did
    // `type`: the card type the text names when it is not "creature" ("If an artifact is destroyed this way", Acolyte Hybrid): the lowering checks that the targets of the text are all of it
    | { readonly kind: 'destroyedThisWay'; readonly type?: 'artifact' }
    // "If that creature dies this way" (Saw in Half, CR 700.4, 608.2c): the creature a destroy before it in the same text named went to a graveyard; `who` is that creature
    | { readonly kind: 'diesThisWay'; readonly who: IrNoun }
    | {
        readonly kind: 'unlessPays';
        readonly who: IrNoun;
        readonly cost: readonly IrCost[];
        /** "... unless you pay {3} and repeat this process" (Crooked Scales, CR 118.12a): the engine's `unlessPays.repeat`. */
        readonly repeat?: true;
        /** "... or pays 3 life" (Indulgent Tormentor, CR 118.12a): the other cost the player may pay instead of `cost`. */
        readonly orCost?: readonly IrCost[];
        /** "... pays {X}, where X is ~'s power" (Esper Sentinel, CR 107.3, 118.12a): the {X} of the cost is the power of the source; the engine's `unlessPays.xAmount`. */
        readonly xIsSourcePower?: true;
      }
    // Craig Boone (CR 608.2d): "unless that creature's controller has ~ deal that much damage to them"; `who` is the player asked
    | { readonly kind: 'unlessDealsDamage'; readonly who: IrNoun }
    // D-258 (the Bruna deck, CR 118.12a): "unless you return an untapped Plains you control to its owner's hand": the `return` clause of one permanent the controller chooses
    | { readonly kind: 'unlessReturn'; readonly clause: IrClause }
    // "you have two or more opponents" (CR 102.1: the players you play against)
    | { readonly kind: 'opponentsAtLeast'; readonly atLeast: IrAmount }
    | { readonly kind: 'opponentPoisonAtLeast'; readonly atLeast: IrAmount }
    // "an opponent has no cards in hand" (CR 402.1, 102.2): some opponent's hand meets the comparison
    | { readonly kind: 'opponentCardsInHand'; readonly compare: IrComparison }
    // "two or more players have lost the game" (CR 104.3)
    | { readonly kind: 'playersLostAtLeast'; readonly atLeast: IrAmount }
    // "~ was kicked", "it was kicked" (CR 702.33d); `who` is the word the text used for the object
    // "it was kicked with its {G} kicker" (CR 702.33f): `withKicker` the mana symbols of the kicker cost named
    | {
        readonly kind: 'kicked';
        readonly who: 'self' | 'it';
        readonly withKicker?: readonly string[];
      }
    // "~ was foretold" (CR 702.143a): the spell was cast for its foretell cost
    | { readonly kind: 'foretold' }
    // "the {1}{B} cost was paid" (Baleful Mastery, CR 118.9): the spell was cast for its alternative cost of mana `cost`
    | { readonly kind: 'altCostPaid'; readonly cost: readonly string[] }
    // "~'s madness cost was paid" (`self`, a spell: Avacyn's Judgment) and "its madness cost was paid" (`it`, the permanent of its enters trigger: Grave Scrabbler) (CR 702.35a)
    | { readonly kind: 'madnessCostPaid'; readonly who: 'self' | 'it' }
    // "its prowl cost was paid" (`it`, the permanent of the ability) and "~'s prowl cost was paid" (`self`, a spell) (CR 702.76a)
    | { readonly kind: 'prowlCostPaid'; readonly who: 'self' | 'it' }
    // "you cast ~ during your main phase" (issue 244, CR 601.2, 505.1)
    | { readonly kind: 'castInOwnMainPhase' }
    | { readonly kind: 'additionalCostPaid' }
    // "you revealed a Dragon card or controlled a Dragon as you cast ~" (Orator of Ojutai, CR 601.2b, 603.4)
    | { readonly kind: 'revealedOrControlledAsCast'; readonly subtype: string }
    // "X is 5 or more" (issue 233, CR 107.3a): the X announced for the spell
    | { readonly kind: 'xAtLeast'; readonly atLeast: number }
    // "X is 3" (Multiple Choice, CR 107.3a): the X announced for the spell is that number
    | { readonly kind: 'xExactly'; readonly value: number }
    // "this is the second time this ability has resolved this turn" (Galadriel deck group 1, CR 608.2c): the resolutions of the triggered ability, this one included
    | { readonly kind: 'abilityResolvedTimes'; readonly times: number }
    // "this ability has been activated four or more times this turn" (Dragon Whelp, CR 602.2, 608.2c)
    | { readonly kind: 'abilityActivatedTimes'; readonly atLeast: number }
    // "you chose a creature other than ~ as your Ring-bearer" (Galadriel deck group 1, CR 701.54a): the creature the Ring tempted the controller to choose, not the permanent itself
    | { readonly kind: 'ringBearerChosen' }
    // "it isn't being declared as an attacker" (Hylda deck group 1, D-510, CR 508.1f): part of the event of "becomes tapped", read by the trigger's lowering
    | { readonly kind: 'notDeclaredAttacker' }
    // "it's the first time that creature has become tapped this turn" (Captain America, Living Legend, CR 701.26a, 603.4): part of the event of "becomes tapped", read by the trigger's lowering
    | { readonly kind: 'firstTimeBecameTapped' }
    // "~ dealt damage to it this turn" (Hawkeye, Avenging Archer, CR 120.3, 603.4): part of the subject of a "dies" trigger, read by the trigger's lowering
    | { readonly kind: 'sourceDealtDamageToIt' }
    /** "you activated a loyalty ability of a planeswalker this turn" (The Chain Veil; CR 606.3): "you didn't" is `not` of this. */
    | { readonly kind: 'loyaltyActivatedThisTurn' }
    /** "it's your first, second, or third turn of the game" (Starting Town; CR 500.1): it is the controller's turn, one of their first `turns` turns. */
    | { readonly kind: 'ownEarlyTurn'; readonly turns: number }
    // "if any of that damage was dealt by a Warrior" (issue 101, Mindblade Render, CR 510.2, 603.4): a part of the filter of the sources of a combat damage batch trigger
    | { readonly kind: 'damageDealtByType'; readonly subtype: string }
    // "they entered or were cast from a graveyard" (Twilight Diviner, CR 603.4, 603.6a): part of the event of "one or more creatures enter", read by the trigger's lowering
    | { readonly kind: 'enteredFromGraveyard' }
    // "it wasn't put onto the battlefield with this ability" (Kodama of the East Tree, CR 603.4, 400.7): the intervening "if" of a trigger about a permanent that enters
    | { readonly kind: 'notPutWithThisAbility' }
    // "it wasn't cast" (Rapid Augmenter, CR 601.2a, 603.4): the intervening "if" of a trigger about another permanent that enters
    | { readonly kind: 'notCast' }
    // "you haven't added mana with this ability this turn" (Carpet of Flowers).
    | { readonly kind: 'notAddedManaWithThisAbility' }
    // "it was attacking or blocking alone" (Thijarian Witness, CR 506.5).
    | { readonly kind: 'wasAloneInCombat' }
    // "it was enchanted or equipped" (Cass, Hand of Vengeance, CR 303.4, 301.5, 603.4): the intervening "if" of a trigger about a permanent that left the battlefield
    | { readonly kind: 'wasAttached'; readonly enchanted: boolean; readonly equipped: boolean }
    // "if that spell's mana cost or that ability's activation cost contains {X}" (Quandrix Unlimited deck group I, CR 107.3, 603.4): part of the events of the cast-or-activate trigger, read by its lowering
    | { readonly kind: 'costContainsX' }
    // "if one or more permanents were sacrificed to activate it" (Ashnod the Uncaring, CR 602.2b, 603.4): part of the event of the activation trigger, read by its lowering
    | { readonly kind: 'sacrificedToActivate' }
    // "if life was paid to activate it" (Verrak, Warped Sengir, CR 602.2b, 119.4, 603.4): part of the event of the activation trigger, read by its lowering
    | { readonly kind: 'lifePaidToActivate' }
    // "if you removed two or more loyalty counters to activate it" (Way of the Mind Sculptor, CR 606.4, 603.4): part of the event of the loyalty activation trigger, read by its lowering
    | { readonly kind: 'loyaltyRemovedToActivate'; readonly atLeast: number }
    // "you control a commander" (CR 903.3d), stage P13; stage P29: "you control your commander" (`yours`, CR 903.3)
    | { readonly kind: 'controlCommander'; readonly yours?: true }
    // Stage P29 (D-133): "you have 30 or more life", "you have at least 7 life more than your starting life total"
    // (`aboveStarting`, CR 119.1, 903.7)
    | {
        readonly kind: 'lifeTotal';
        readonly compare: IrComparison;
        readonly aboveStarting?: true;
        readonly player?: 'opponent' | 'any';
      }
    // D-252 (the Bruna deck): "you gained 3 or more life this turn" (CR 119.3)
    | { readonly kind: 'lifeGainedThisTurn'; readonly atLeast: number }
    // "you've cast a spell from a graveyard or activated an ability of a card in a graveyard this turn" (issue 159, CR 601.2a, 602.2): read from the turn log
    | { readonly kind: 'castFromGraveyardThisTurn' }
    | { readonly kind: 'lifeGainedAndLostThisTurn' }
    // "if you lost 2 or more life this turn", "if you gained or lost life this turn" (CR 119.3): `orGained` is the "gained or lost" of a single life.
    | { readonly kind: 'youLostLifeThisTurn'; readonly atLeast: number; readonly orGained?: true }
    // "an opponent's life total is less than half their starting life total" (Anya, Merciless Angel, CR 119.1, 903.7)
    | {
        readonly kind: 'lifeBelowHalfStarting';
        readonly player?: 'opponent' | 'any';
        readonly orEqual?: true;
      }
    // "a player lost 4 or more life this turn" (CR 119.3, 603.4): some player, any player
    | {
        readonly kind: 'aPlayerLostLifeThisTurn';
        readonly atLeast: number;
        readonly opponent?: true;
      }
    // "a player discarded a card this turn", "an opponent discarded a card this turn" (CR 701.9, 603.4)
    | { readonly kind: 'aPlayerDiscardedThisTurn'; readonly opponent?: true }
    // D-318 (the Niv-Mizzet deck): "you've cast three or more spells this turn" (CR 601.2i)
    // D-444 (Feather): "you've cast an instant or sorcery spell this turn": only the spells of these card types count.
    | {
        readonly kind: 'spellsCastThisTurn';
        readonly atLeast: number;
        readonly ofTypes?: readonly string[];
        // Lyse Hext: "two or more noncreature spells": only the spells with none of these card types count
        readonly notOfTypes?: readonly string[];
        // Captain Mar-Vell (CR 102.2): "an opponent has cast a spell this turn": one opponent of the controller, not the controller
        readonly opponent?: true;
        // Veil of Summer (CR 105.2): "a blue or black spell": only the spells of one of these colors count
        readonly ofColors?: readonly string[];
        // Focus the Mind, Sage of the Skies (CR 601.2i): "another spell": the source spell itself is not counted
        readonly otherThanThis?: true;
        // Wrangler of the Damned (CR 601.2a): "a spell from your hand": only the spells cast from their caster's hand count
        readonly fromHand?: true;
      }
    // Spellpyre Phoenix (CR 702.29a): "you cycled two or more cards this turn"
    | { readonly kind: 'cardsCycledThisTurn'; readonly atLeast: number }
    // Issue 345 (CR 601.2i): "no spells were cast last turn" (`none`), "a player cast two or more spells last turn" (`aPlayerAtLeast`)
    | {
        readonly kind: 'spellsCastLastTurn';
        readonly mode: 'none' | 'aPlayerAtLeast';
        readonly atLeast?: number;
      }
    // Issue 279 (CR 508.1): "you attacked with three or more creatures this turn"
    | { readonly kind: 'attackedWithCreaturesThisTurn'; readonly atLeast: number }
    // Kytheon (CR 508.1): "~ and at least two other creatures attacked this combat"
    | { readonly kind: 'thisAndOthersAttackedThisCombat'; readonly others: number }
    // Chandra, Fire of Kaladesh (CR 120.3): "~ has dealt 3 or more damage this turn"
    | { readonly kind: 'thisDealtDamageThisTurn'; readonly atLeast: number }
    // Temple of Power (CR 120.2b): "red sources you controlled dealt 4 or more noncombat damage this turn".
    | {
        readonly kind: 'yourNoncombatDamageThisTurn';
        readonly color: 'W' | 'U' | 'B' | 'R' | 'G';
        readonly atLeast: number;
      }
    // Wave of Rats (CR 510.2, 603.10a): "it dealt combat damage to a player this turn": the permanent the ability belongs to
    | { readonly kind: 'thisDealtCombatDamageToPlayerThisTurn'; readonly itWritten?: true }
    // Agent Frank Horrigan (CR 508.1): "it attacked this turn", the permanent itself was declared as an attacker this turn
    | { readonly kind: 'thisAttackedThisTurn' }
    // Tromokratis (CR 506.4): "it's attacking or blocking", the permanent itself in the combat in progress
    | { readonly kind: 'thisInCombat' }
    // D-271 (CR 706.2, 706.3a): "the result is 1", "the result is 4 or more": the die the roll before it in the same text rolled
    | { readonly kind: 'dieResult'; readonly compare: IrComparison }
    // CR 706.2 (Sword of Hours): "the result is greater than the damage dealt": the die the roll before it rolled, against an amount
    | { readonly kind: 'dieResultAbove'; readonly than: IrAmount }
    // CR 701.30d: "you win", the controller won the clash the text made before it
    | { readonly kind: 'clashWon' }
    // CR 705.2: "you win the flip" / "you lose the flip", the controller's call against the coin the text flipped before it
    // `they`: "If they lose the flip" (Planar Chaos): the flip of another player ("that player flips a coin") the text made before it.
    | { readonly kind: 'coinFlipWon'; readonly they?: true }
    | { readonly kind: 'coinFlipLost'; readonly they?: true }
    // "If you win all the flips" (Squee's Revenge, CR 705.2)
    | { readonly kind: 'coinFlipsAllWon' }
    // "If you won five flips this way" (Yusri, CR 705.2): at least that many coins won
    | { readonly kind: 'coinFlipsWonAtLeast'; readonly count: number }
    // "If X is 10 or more" (CR 107.3, 608.2c): the X announced for the spell, against a number
    // D-271 (CR 113.6b, 603.4): "~ is in your graveyard": the card itself, in its owner's graveyard
    | { readonly kind: 'thisInYourGraveyard' }
    // CR 702.62b, 603.4 (Nihilith): "this card is suspended": the card itself, in exile with Suspend and a time counter
    | { readonly kind: 'thisSuspended' }
    // CR 113.6b, 603.4 (Cosima): "~ is exiled": the card itself, in exile
    | { readonly kind: 'thisExiled'; readonly counter?: string }
    // Issue 89 (CR 603.4, Animate Dead): "it's on the battlefield": the permanent the trigger is about, which is the source, is still on the battlefield
    | { readonly kind: 'thisOnBattlefield' }
    // Eminence (CR 113.6b): "~ is in the command zone or on the battlefield".
    | { readonly kind: 'thisInCommandOrBattlefield' }
    // "~ is in the command zone" (CR 113.6b): an ability that works only there.
    | { readonly kind: 'thisInCommandZone' }
    // CR 400.7 (Frenetic Sliver): "~ is on the battlefield" read as a leading condition of an effect
    | { readonly kind: 'selfOnBattlefield' }
    // Valakut Exploration (CR 603.4, 607.2a): "there are cards exiled with ~": at least one card the permanent exiled with its linked ability is still in exile
    // `atLeast` (Colfenor's Urn, "if three or more cards have been exiled with ~"): at least that many of them; left out, one.
    // `viaIt` (Evercoat Ursine, "if there are cards exiled with it"): the permanent is named by the pronoun "it", which the lowering reads only where "it" is the subject of the trigger, `~`.
    // `anyUse` ("a card is exiled with ~", Ugin's Labyrinth): a test read wherever a condition is, not only as the intervening "if" of a trigger.
    | {
        readonly kind: 'cardsExiledWithSelf';
        readonly atLeast?: number;
        readonly viaIt?: true;
        readonly anyUse?: true;
      }
    /** "cards with five or more different mana values are exiled with ~" (Azor's Gateway, CR 202.3, 607.2a): the engine's `amountIs` of `differentManaValuesAmong` the cards `exiledWithSource`. */
    | { readonly kind: 'differentManaValuesExiledWithSelf'; readonly atLeast: number }
    // D-278 (CR 701.42a, 712.4a): "you both own and control ~ and a creature named Bruna, the Fading Light": the card itself and a permanent of the type with that name
    | { readonly kind: 'ownsAndControlsNamed'; readonly name: string; readonly type: string }
    // "you control a creature named X" (Galactus, CR 201.2)
    | { readonly kind: 'controlsNamed'; readonly name: string; readonly type: string }
    // "there are fewer than eight cards in your graveyard" (stage P68, D-229, CR 404.1): the cards in the graveyard of the controller
    | {
        readonly kind: 'cardsInGraveyard';
        readonly compare: IrComparison;
        // "an opponent has seven or more cards in their graveyard" (Into the Story, CR 404.1, 102.2): some opponent's graveyard instead of the controller's
        readonly player?: 'anOpponent';
        // "there are at least three Zombie creature cards in your graveyard" (Tomb Tyrant, CR 404.1, 205.3m): only the cards of a kind
        readonly noun?: IrNoun;
      }
    // "there are no cards in your library", "your library has no cards in it" (issue 25, D-331, CR 401.1): the cards in the library of the controller
    | { readonly kind: 'cardsInLibrary'; readonly compare: IrComparison }
    // "~'s power is even", "~'s power is odd" (Kianne, Corrupted Memory, CR 107.1): the power of the permanent itself
    | { readonly kind: 'thisPowerParity'; readonly parity: 'even' | 'odd' }
    // "a player has one or fewer cards in hand" (Lorehold group 3, CR 402.1, 603.4): some player in the game has a hand of that size
    | { readonly kind: 'aPlayerCardsInHand'; readonly compare: IrComparison }
    // "the player is your opponent and has four or more cards in hand" (Fevered Visions, CR 603.2b, 102.2, 402.1): the player the event of the trigger is about is an
    // opponent of the controller (`opponent`) and has a hand of that size (`cardsInHand`); at least one of the two
    | {
        readonly kind: 'thePlayerIs';
        readonly opponent?: true;
        readonly cardsInHand?: IrComparison;
        /** "they control a commander" (Crimson Honor Guard, CR 903.3d): the player controls a permanent that is a commander. */
        readonly controlsCommander?: true;
        /** "they don't have any rad counters" (Vexing Radgull, CR 122.1i, 728.1): the player has this many rad counters, compared. */
        readonly radCounters?: IrComparison;
      }
    // "defending player has a rad counter" (Nightkin Ambusher, CR 122.1i, 728.1, 508.5): the player has one or more rad counters
    | { readonly kind: 'hasRadCounter'; readonly who: IrNoun }
    // "that player controls more lands than you" (stage P68, D-229, CR 603.4): the controller of the permanent the event is about has more of the stat; with a
    // trigger about a player (a step of an opponent's turn) the lowering reads it of that player instead (`triggerPlayerHasMore`)
    | { readonly kind: 'itHadNoCounters' }
    // Phelia: read from the text, and what the binding pass makes of it once it sits after the return that puts the card back.
    | { readonly kind: 'itEnteredUnderYourControl' }
    | { readonly kind: 'movedEnteredUnderYourControl' }
    | { readonly kind: 'subjectControllerHasMore'; readonly stat: 'lands' | 'creatures' }
    | { readonly kind: 'thatPlayerHasMost'; readonly stat: 'cardsInHand' | 'lands' | 'life' }
    // "that player controls one or more lands with contested counters on them" (Turf War, CR 603.4, 109.4): the player the event of the trigger is about controls at least `count`
    // permanents of the kind `of` names (a plural noun with no controller of its own)
    | { readonly kind: 'thatPlayerControlsAtLeast'; readonly of: IrNoun; readonly count: number }
    // "defending player controls more lands than you" (Aerial Surveyor, CR 508.5, 603.4): the defending player of the attacking creature the ability belongs to
    | { readonly kind: 'defendingPlayerHasMore'; readonly stat: 'lands' | 'creatures' }
    // CR 508.5 (Hooded Horror): "defending player controls the most creatures or is tied for the most".
    | { readonly kind: 'defendingPlayerControlsMostCreatures' }
    // "defending player controls an artifact" (Bouncing Beebles, CR 508.5, 509.1b): the player the permanent with the static ability attacks controls at least `count` permanents of the kind `of` names
    | {
        readonly kind: 'defendingPlayerControlsAtLeast';
        readonly of: IrNoun;
        readonly count: number;
      }
    // "it isn't that player's turn" (Tataru Taru, CR 603.4, 500.1): the player the event of a trigger is about is (or, negated, is not) the active player
    | { readonly kind: 'thatPlayersTurn'; readonly negated: boolean }
    // "that player attacked you during their last turn" (O-Kagachi, CR 508.6, 603.4): the player the event of a trigger is about declared attackers at the controller in their last turn
    | { readonly kind: 'thatPlayerAttackedYouLastTurn'; readonly negated: boolean }
    // "that creature was dealt excess damage this turn" (Overclocked Electromancer, CR 120.10, 603.4): the creature the combat damage of the trigger was dealt to
    | { readonly kind: 'damagedDealtExcessThisTurn' }
    // "~ is paired with another creature" (D-286, CR 702.95b): the permanent the ability is on is paired
    // (`who` is the word the text used for the permanent: `~`, or "it", which is the source only in an ability about it)
    | { readonly kind: 'paired'; readonly who: 'self' | 'it' }
    // "it's blocking or blocked by a Goblin or Orc" (Sting, the Glinting Dagger, CR 506.4, 509.1g): the creature the text names (`who`: `~` or "it", which is the permanent the statement
    // is about) is blocking a creature that `filter` describes, or is blocked by one
    | {
        readonly kind: 'blockingOrBlockedBy';
        readonly who: 'self' | 'it';
        readonly filter: IrFilter;
      }
    // "enchanted creature is attacking alone" (Security Bypass, CR 506.5): the creature the text names (`who`: `~`, "it", or the permanent an Aura or an Equipment is attached to, whose
    // word is `via`) is attacking and no other creature is
    | {
        readonly kind: 'attackingAlone';
        readonly who: 'self' | 'it' | 'host';
        readonly via?: 'enchanted' | 'equipped';
      }
    // "equipped creature is attacking" (Ace's Baseball Bat, CR 508.1)
    | { readonly kind: 'hostAttacking'; readonly via: 'enchanted' | 'equipped' }
    // "another player controls enchanted creature" (Dog Umbra, CR 303.4e, 613.1b): the permanent the Aura or Equipment is attached to (`via` its word) is controlled by another player
    | { readonly kind: 'attachedControlledByAnother'; readonly via: 'enchanted' | 'equipped' }
    // "~ is attached to a creature" (stage P37, D-180, CR 301.5, 303.4): the permanent this one is attached to, against a filter (`creature`); D-427 (Danitha group 3):
    // "enchanted creature is green" says the same of the permanent an Aura enchants (`via`: the word, "enchanted" for an Aura, "equipped" for an Equipment)
    | {
        readonly kind: 'attachedTo';
        readonly filter: IrFilter;
        readonly via?: 'enchanted' | 'equipped';
      }
    // "another Aura is attached to enchanted creature" (D-427, CR 303.4, 301.5): at least one other permanent of the kind is attached to the permanent the source is attached to
    | {
        readonly kind: 'otherAttachedToHost';
        readonly attachment: IrFilter;
        readonly via: 'enchanted' | 'equipped';
      }
    // "~ is enchanted by exactly one Aura", "~ is enchanted by three or more Auras" (Timber Paladin, CR 303.4): the number of permanents of the kind attached to the source, against a comparison
    | {
        readonly kind: 'attachedCount';
        readonly attachment: IrFilter;
        readonly compare: IrComparison;
        /** "two or more Equipment are attached to it" (Brass Knuckles, CR 301.5): the count is of what is attached to the permanent this one is attached to, this one included. */
        readonly onHost?: true;
      }
    // "~ entered this turn" (D-427, CR 400.7): the permanent itself entered the battlefield this turn
    | { readonly kind: 'thisEnteredThisTurn' }
    // "~ is monstrous" (Fleecemane Lion, CR 701.37b): the permanent itself has the monstrous designation
    | { readonly kind: 'thisMonstrous' }
    // "~ is renowned" (CR 702.112b): the creature itself has the renowned designation
    | { readonly kind: 'thisRenowned' }
    // "attacks while saddled" (CR 702.171b): the creature itself has the saddled designation
    | { readonly kind: 'thisSaddled' }
    // "it's untapped", "~ is untapped": this permanent against a filter (stage P29, D-133)
    // (`who` is the word the text used for the permanent: `~`, or "it", which is the source only in an ability about it)
    | { readonly kind: 'thisMatches'; readonly filter: IrFilter; readonly who?: 'self' | 'it' }
    // Stage P30 (D-135): "if it's a Zombie card", "if it's an Angel" (CR 608.2c): an object an earlier instruction of the
    // text moved or named, against a filter that says what it is (never where it is: no zone, controller or owner)
    | { readonly kind: 'objectMatches'; readonly who: IrNoun; readonly filter: IrFilter }
    // "the discarded card was a creature card" (Moria Scavenger, CR 602.2b, 701.9a): the card the cost of the activated ability discarded, against a filter that says what it is
    | { readonly kind: 'discardedAsCostMatches'; readonly filter: IrFilter }
    // "the sacrificed creature was legendary" (Nasty End, CR 118.8, 608.2h): the permanent the additional cost of the spell sacrificed, as it last was, against a filter that says what it is
    | { readonly kind: 'sacrificedAsCostMatches'; readonly filter: IrFilter }
    // "that land had a nonbasic land type" (Wonderscape Sage, CR 602.2b, 113.7a): the permanent the cost of the activated ability returned to its owner's hand, as it last was
    | { readonly kind: 'returnedAsCostMatches'; readonly filter: IrFilter }
    // "that card's mana value is less than or equal to the number of experience counters you have" (Meren of Clan Nel Toth, CR 202.3, 608.2c): the mana value of the object an earlier instruction named, against an amount
    | { readonly kind: 'manaValueAtMostAmount'; readonly who: IrNoun; readonly amount: IrAmount }
    // "the exiled card's mana value is 4 or greater" (Summoner's Sending, CR 202.3, 608.2c): the same object, against an amount it must reach
    | { readonly kind: 'manaValueAtLeastAmount'; readonly who: IrNoun; readonly amount: IrAmount }
    // "you put a Cave onto the battlefield this way" (stage P37, D-180, CR 608.2c): what the instruction before it put onto the battlefield is, against
    // a filter that says what it is (no zone, controller or owner)
    // `zone` 'hand' (Danitha deck group 2, D-412): "you put a Town card into your hand this way" says where the card went; absent for the battlefield. 'graveyard' (Chandra, Chill of
    // Compliance): "you put a noncreature, nonland card into your graveyard this way" after a surveil.
    | {
        readonly kind: 'putThisWay';
        readonly filter: IrFilter;
        readonly zone?: 'hand' | 'graveyard';
        /** "another Desert was returned this way" (Arid Archway): not the source's own card. */
        readonly another?: true;
      }
    | { readonly kind: 'exiledThisWay'; readonly filter: IrFilter; readonly any?: true }
    // "a Dinosaur is dealt damage this way" (Marauding Raptor, CR 608.2c, 120.3): the object the instruction before it dealt damage to, against a filter that says what it is
    | { readonly kind: 'dealtDamageThisWay'; readonly filter: IrFilter }
    // "at least one Zombie card is milled this way" (issue 159, CR 608.2c, 701.17a): any card the mill before it put into the graveyard is described by the filter.
    // "a card with the chosen name was milled this way" (Predict, CR 201.4): `chosenName`, the name chosen earlier in the same resolution.
    | {
        readonly kind: 'milledThisWay';
        readonly filter: IrFilter;
        readonly byTriggerPlayer?: true;
        readonly chosenName?: true;
      }
    // "If you don't, put a +1/+1 counter on ~" (Danitha deck group 2, D-411, CR 608.2c): the player did not put a card from among the cards the sentence before it milled into their hand
    | { readonly kind: 'youDont' }
    // "If you can't, sacrifice ~" (Eldrazi Monument, CR 608.2c, 701.21a): the sacrifice the sentence before it asks for sacrificed nothing
    // `thePlayer`: "If the player can't, ..." (Wasitora), said of the player an earlier sacrifice asked
    | { readonly kind: 'youCant'; readonly thePlayer?: true; readonly creature?: true }
    // "if the gift was promised" (CR 702.174k, stage P30)
    | { readonly kind: 'giftPromised' }
    // "if you cast it" (CR 601.2a, 603.4): the permanent the trigger is about came from a spell that was cast
    // "if you cast it from your hand" (Amped Raptor, CR 601.2a, 608.2c): `from` the hand
    // "if you didn't cast it" / "if you didn't cast it from your hand" (Phage the Untouchable, CR 601.2a, 603.4): `negated`, the other way round
    | { readonly kind: 'wasCast'; readonly from?: 'hand'; readonly negated?: true }
    // "an opponent controls four or more nonbasic lands" (stage P30): some one opponent controls that many
    | { readonly kind: 'opponentControls'; readonly noun: IrNoun; readonly atLeast: IrAmount }
    // "an opponent controls no basic lands" (Hagra Mauling, CR 109.4): some one opponent controls none that match
    | { readonly kind: 'opponentControlsNone'; readonly noun: IrNoun }
    // "a player attacked you during their last turn" (Avenge, CR 508.6): some other player attacked the controller as a player in the last turn they took
    | { readonly kind: 'playerAttackedYouLastTurn' }
    // "it escaped" (CR 702.138b), stage P23: the permanent was cast with its escape cost; the rule that reads
    // it is the "unless" of a sacrifice (`condition.unless-escaped`), which wraps it in `not`
    | { readonly kind: 'escaped' }
    // "{U} was spent to cast it" (Patagia Viper, CR 601.2h, 400.7d): mana of the color was spent on the spell the permanent came from; the rule that reads it is the "unless" of a
    // sacrifice (`condition.unless-mana-color-spent`), which wraps it in `not`
    | { readonly kind: 'manaColorSpent'; readonly color: 'W' | 'U' | 'B' | 'R' | 'G' }
    // Stage P28 (D-131): "if creatures you control have total power 8 or greater", "if you have seven or more
    // creature cards in your graveyard", "if an opponent controls more creatures than you": any amount of the
    // game compared with a number
    | {
        readonly kind: 'amountIs';
        readonly amount: IrAmount;
        readonly compare: IrComparison;
        /** "you have fewer than seven cards in hand" (Kozilek, the Great Distortion): the number the hand is below, which "equal to the difference" after it is of. */
        readonly fewerThan?: number;
      }
    /** "you control a prime number of lands" (Zimone, All-Questioning): the engine's `amountIsPrime`. */
    | { readonly kind: 'amountIsPrime'; readonly amount: IrAmount }
    /** "the number of attacking creatures is greater than the number of quest counters on ~" (ED-E, Lonesome Eyebot): the engine's `amountGreaterThan`. */
    | { readonly kind: 'amountGreaterThan'; readonly amount: IrAmount; readonly than: IrAmount }
    // "if you're the monarch", "if an opponent is the monarch" (CR 725.1: a designation); `not` for the negative
    | {
        readonly kind: 'designation';
        readonly who: IrNoun;
        readonly designation: 'monarch' | 'citysBlessing' | 'initiative' | 'enduringStory';
        /** "as the turn began" (Knights of the Black Rose). */
        readonly asTurnBegan?: true;
      }
    // Sarevok's Tome (CR 309.7, 701.49c): "you've completed a dungeon"
    | { readonly kind: 'completedDungeon'; readonly who: IrNoun }
    // Nezumi Graverobber (CR 404.1): "no cards are in that graveyard", the graveyard the earlier sentence exiled a card from
    | { readonly kind: 'noCardsInThatGraveyard' }
    // Stage P31 (D-140): "you control the artifact with the greatest mana value or tied for the greatest mana value" (CR 603.4): one of
    // the permanents of the kind, whoever controls them, with the greatest value of the stat, a tie counting for each tied one
    | {
        readonly kind: 'controlsGreatest';
        readonly noun: IrNoun;
        readonly stat: 'power' | 'toughness' | 'manaValue';
      }
    // Stage P33 (D-150): "if it had counters on it" (CR 603.10a): the permanent that left the battlefield had a counter (of the kind named,
    // when the text names one), as it last was; the lowering folds it into the filter of the trigger about the permanent
    // `oneOrMore` (Oft-Nabbed Goat): "it had one or more -1/-1 counters on it", whose number "that many" and "that much" of the body then name
    | { readonly kind: 'hadCounters'; readonly counter?: string; readonly oneOrMore?: true }
    // Auntie Ool, Cursewretch (CR 603.10a, 608.2h): "you control that creature", "you don't control it" (`not` of this): the permanent the text means by `who`, which the binding pass names
    | { readonly kind: 'controlsThat'; readonly who: IrNoun; readonly negated?: true }
    // Massacre Girl, Known Killer (CR 603.10a, 113.7a, 208.1): "its toughness was less than 1": the power or toughness of the permanent the trigger is about, as it is or as it last was
    | {
        readonly kind: 'subjectStat';
        readonly stat: 'power' | 'toughness';
        readonly compare: IrComparison;
      }
    // Selvala, Heart of the Wilds (CR 603.10a, 208.1, 608.2c): "its power is greater than each other creature's power": the stat of the permanent the trigger is about against every other permanent of the types
    | {
        readonly kind: 'subjectGreaterThanEach';
        readonly stat: 'power' | 'toughness';
        readonly types: readonly string[];
      }
    // Wakka, Devoted Guardian (CR 122.6, 603.4): "a counter was put on ~ this turn": a counter (of the kind, when named) put on the permanent with the ability this turn by anyone
    // Beast, Erudite Aerialist (CR 122.6, 611.3a): `byYou` is "you've put one or more +1/+1 counters on ~ this turn": only the counters the controller put.
    | { readonly kind: 'counterPutOnSelf'; readonly counter?: string; readonly byYou?: true }
    // Shelinda, Yevon Acolyte (CR 208.1, 608.2c): "its power is less than ~'s power": the power of the permanent the trigger is about against the permanent with the ability
    | { readonly kind: 'subjectPowerLessThanSelf' }
    // "it doesn't have the same name as another creature you control or a creature card in your graveyard" (Guardian Project, CR 201.2): the permanent the trigger is about has the name of another
    // permanent of the type `onBattlefield` its controller controls, or of a card of the type `inGraveyard` in its controller's graveyard
    | {
        readonly kind: 'subjectSharesName';
        readonly onBattlefield: string;
        readonly inGraveyard?: string;
        readonly negated?: true;
      }
    // Lasting Tarfire (CR 122.6, 603.4): "you put a counter on a creature this turn": a counter the controller put on a permanent (of the card type, when named) this turn
    | {
        readonly kind: 'putCountersThisTurn';
        readonly counter?: string;
        readonly onType?: string;
      }
    // Stage P33 (D-150): "none of those creatures attacked you" is `not` of this (CR 508.1b): at least one creature of the attackers that
    // triggered the ability was declared as attacking its controller as a player
    | { readonly kind: 'attackersAttackedYou' }
    // Firkraag (CR 508.1d, 701.15b): "that creature had to attack this combat", the intervening "if" of a trigger about a creature
    | { readonly kind: 'subjectHadToAttack' }
    // Aradesh (CR 702.154c): "if it enlisted a creature this combat", about the creature the trigger is about
    | { readonly kind: 'subjectEnlisted' }
    // D-643 (CR 508.1b): "if two or more of those creatures are attacking you and/or planeswalkers you control": at least that many of the attackers that triggered the ability were
    // declared attacking its controller or a planeswalker its controller controlled
    | { readonly kind: 'attackersAtYou'; readonly atLeast: number }
    /** "you're the defending player" (Kazuul, CR 508.5): the intervening "if" of an `attacks` trigger, which the lowering folds into the event (`at: 'defendingYou'`). */
    | { readonly kind: 'youAreDefendingPlayer' }
    /** "that opponent has more life than another of your opponents" (D-653, CR 603.4): the player a `playerAttacksOpponent` trigger is about. */
    | { readonly kind: 'attackedHasMoreLife' }
    /** "attacks a player who has more life than you" (Namor, CR 603.2): the player the attack was declared at has more life than the controller; read once, as the attack happens. */
    | { readonly kind: 'attackedHasMoreLifeThanYou' }
    // "no opponent has more life than that player" (Sword Coast Sailor, CR 603.4): the player an attack at a player was declared at has the most life among the controller's opponents
    | { readonly kind: 'noOpponentHasMoreLifeThanAttacked' }
    /** "that player is the monarch" (M'Baku, CR 725.1, 603.4) and "attacks the monarch" (The Spear of Bashenga, CR 603.2): the player the attack was declared at is the monarch. */
    | { readonly kind: 'attackedIsMonarch' }
    | { readonly kind: 'attackedPlayerPoisoned' } // "one or more players being attacked are poisoned" (Norn's Decree, CR 508.1b)
    /** "another opponent controls one or more nonland permanents that spell could target" (Exterminator Magmarch, CR 603.4, 707.10e): the engine's `spellCouldTarget` with `exceptTargetController`. */
    | { readonly kind: 'spellCouldTargetOtherOpponent' }
    // Stage P33 (D-150): "you control three or more lands with the same name": some name is shared by at least that many of the permanents
    // that match (CR 201.2: two objects have the same name when their names are identical)
    | { readonly kind: 'sameName'; readonly noun: IrNoun; readonly atLeast: number }
    // Stage P34 (D-152): "it's attacking the player with the most life or tied for most life" (CR 702.105a), "you attacked with creatures with
    // total power 6 or greater this combat" (CR 508.1), "an opponent was dealt 7 or more damage this turn" (CR 120.3) and "two or more
    // nonland permanents entered the battlefield under your control this turn" (CR 400.7: the turn log)
    | { readonly kind: 'attackingMostLife' }
    | { readonly kind: 'attackersTotalPower'; readonly atLeast: number }
    // Stage P41 (D-188): "it's your main phase" (CR 505.1): the precombat or the postcombat main phase of a turn of the controller
    | { readonly kind: 'yourMainPhase' }
    // Issue 144 (CR 506.1): "it's your combat phase"
    // `first` (Limit Break deck, Tifa, Martial Artist): "it's the first combat phase of your turn"
    | { readonly kind: 'firstEndStep' }
    | { readonly kind: 'yourCombatPhase'; readonly first?: true; readonly anyTurn?: true }
    // Stage P49 (D-206): "during your turn" (CR 611.3a)
    | { readonly kind: 'yourTurn' }
    // Revenant Recon deck (Final-Word Phantom, CR 513.1): "during each opponent's end step"
    | { readonly kind: 'opponentsEndStep' }
    // Eternal Dragon (CR 503.1): "during your upkeep"
    | { readonly kind: 'yourUpkeep' }
    // Loyal Retainers (CR 508.1): "before attackers are declared"
    | { readonly kind: 'beforeAttackers' }
    // Desert (CR 511.1): "during the end of combat step"
    | { readonly kind: 'endOfCombatStep' }
    // Evendo Brushrazer (CR 701.21a): "you've sacrificed a nontoken permanent this turn": `types` the card types the permanent had, `token` false for "nontoken"
    | {
        readonly kind: 'sacrificedThisTurn';
        readonly types?: readonly string[];
        readonly token?: boolean;
      }
    // Cobra Trap (CR 701.8a): "a noncreature permanent under your control was destroyed this turn by a spell or ability an opponent controlled": `types` and `notTypes` the card types
    // the permanent had and had not
    | {
        readonly kind: 'destroyedThisTurn';
        readonly types?: readonly string[];
        readonly notTypes?: readonly string[];
      }
    // Stage P49 (D-206): "at least four mana was spent to cast it" (CR 601.2h), "a card left your graveyard this turn" (CR 400.7), "~ was cast from a graveyard" (CR 601.2a)
    // `ofTriggerSpell` (issue 25): said as "that spell" ("five or more mana was spent to cast that spell"); lowered in a trigger about a spell that was cast only.
    // Issue 1125 (Inga and Esika): `fromType`, "mana from creatures": only the mana of sources of that card type.
    | {
        readonly kind: 'manaSpentAtLeast';
        readonly count: number;
        readonly ofTriggerSpell?: true;
        readonly fromType?: 'creature' | 'artifact';
      }
    // Ancient Cellarspawn (CR 601.2h, 202.3): "the amount of mana spent to cast it was less than its mana value": the spell that caused a cast trigger; lowered in such a trigger only.
    | { readonly kind: 'manaSpentLessThanManaValue' }
    // Liberator, Urza's Battlethopter (CR 601.2h): the mana spent on "that spell" against ~'s power.
    | { readonly kind: 'manaSpentMoreThanSourcePower' }
    // Prismari deck, group 2 (D-646, CR 202.3, 608.2h): "that spell's mana value is 5 or greater": the mana value of the spell that caused a cast trigger; lowered in such a trigger only.
    | { readonly kind: 'triggerSpellManaValue'; readonly atLeast: number }
    // Flint deck (issue 685, CR 601.2h): "mana from a Treasure was spent to cast it": the spell of a cast trigger was paid in part with mana a source of this subtype made.
    | { readonly kind: 'manaSpentFromSubtype'; readonly subtype: string }
    // Eldrazi Unbound deck, group B (Desecrate Reality, CR 106.1, 601.2h): "at least three colorless mana was spent to cast ~": the spell the text belongs to; lowered in the effect of a spell only.
    | { readonly kind: 'colorlessManaSpentAtLeast'; readonly count: number }
    | {
        readonly kind: 'colorManaSpentAtLeast';
        readonly color: 'W' | 'U' | 'B' | 'R' | 'G';
        readonly count: number;
      }
    // Flint deck (issue 685, Anje Falkenrath, CR 603.4, 702.35): "if it has madness": the card a discard trigger is about has the keyword; a part of the filter of that trigger.
    | { readonly kind: 'discardedCardHasKeyword'; readonly keyword: string }
    // Prismari deck, group 3 (D-661, CR 202.3, 608.2c): "the total mana value of the cards exiled this way is 13 or less": the cards the instructions before it exiled, added up; lowered
    // only after an instruction that exiled cards.
    | { readonly kind: 'movedTotalManaValue'; readonly atMost: number }
    // Death Toll deck, group B (CR 205.2a, 608.2c): "two cards that share all their card types were milled this way": the cards the instruction before it milled; lowered only after a mill.
    | { readonly kind: 'movedShareAllCardTypes' }
    // Sphinx's Tutelage (CR 105.1, 608.2c): "two nonland cards that share a color were milled this way"; lowered only after a mill.
    | { readonly kind: 'movedShareColorNonland' }
    | { readonly kind: 'cardLeftYourGraveyard'; readonly types?: readonly string[] }
    // Ahoy Mateys deck, group 5: "you descended this turn". Judith deck (issue 1137, Raphael, Fiendish Savior): "a creature card was put into your graveyard from anywhere this turn",
    // with `types` the card types one of which the card has instead of a permanent type.
    | { readonly kind: 'descendedThisTurn'; readonly types?: readonly string[] }
    // Mind Flayarrrs deck (River of Tears): "you played a land this turn" (CR 305.1).
    | { readonly kind: 'playedLandThisTurn' }
    // Stage P50 (D-207): "it targets a tapped creature" (CR 601.2c, 601.2f)
    // Wayta: `count` is "two creatures you control", at least that many of the targets.
    | { readonly kind: 'spellTargets'; readonly noun: IrNoun; readonly count?: number }
    | { readonly kind: 'castFromZone'; readonly zone: 'graveyard' | 'hand' | 'exile' }
    // CR 601.2i (Approach of the Second Sun): "you've cast another spell named ~ this game"
    | { readonly kind: 'castAnotherSameNameThisGame' }
    // Stage P45 (D-197): "you control your Ring-bearer" (CR 701.54e)
    | { readonly kind: 'controlsRingBearer' }
    // Frodo, Adventurous Hobbit (CR 701.54e, 701.54c): "~ is your Ring-bearer", "the Ring has tempted you two or more times this game"
    | { readonly kind: 'thisIsRingBearer' }
    | { readonly kind: 'ringTemptedAtLeast'; readonly times: number }
    | {
        readonly kind: 'playerDealtDamage';
        readonly who: 'you' | 'opponent';
        readonly atLeast: number;
      }
    // Issue 41 (D-475): "a player was dealt combat damage by a Zombie this turn" (CR 120.2a): the kind of source, as the turn log keeps it.
    | { readonly kind: 'combatDamagedBy'; readonly noun: IrNoun }
    | {
        readonly kind: 'enteredThisTurn';
        readonly count: number;
        readonly types?: readonly string[];
        readonly notTypes?: readonly string[];
        readonly subtypes?: readonly string[];
        /** "a Bird, Frog, Otter, or Rat entered the battlefield under your control this turn" (Lilypad Village, CR 205.3m): at least one of these creature types. */
        readonly subtypesAnyOf?: readonly string[];
        readonly token?: boolean;
        /** "another Elf entered the battlefield under your control this turn" (issue 17, CR 400.7): the permanent with the condition does not count. */
        readonly other?: true;
        /** "a creature entered the battlefield under an opponent's control this turn" (Lictor, CR 400.7): it came in under a player other than the controller. */
        readonly opponent?: true;
        /** "an opponent had two or more creatures enter the battlefield under their control this turn" (Whiplash Trap, CR 102.2, 400.7): with `opponent`, the count is of one opponent alone. */
        readonly perOpponent?: true;
      }
    // D-063: "if A and B", "if A or B", "if not A"
    | { readonly kind: 'and' | 'or'; readonly terms: readonly IrCondition[] }
    | { readonly kind: 'not'; readonly term: IrCondition }
    // recognised as a condition, not understood
    | { readonly kind: 'raw'; readonly text: string };
}

export type IrCost = IrNode &
  (
    | { readonly kind: 'mana'; readonly symbols: readonly string[] }
    | { readonly kind: 'tap' }
    | { readonly kind: 'untap' }
    // "Forage" (CR 701.61a): exile three cards from your graveyard or sacrifice a Food; only the cost of an activated ability, lowered as one ability for each way.
    | { readonly kind: 'forage' }
    // `count` is "Sacrifice two artifacts" (stage P29, D-133): 2 or more, a plural noun
    // `also` is "Sacrifice a Swamp and a Forest" (CR 701.21a): the other parts, each a noun of "a ..."
    | {
        readonly kind: 'sacrifice';
        readonly what: IrNoun;
        readonly count?: number;
        readonly also?: readonly IrNoun[];
        /** "Sacrifice three artifact tokens with different names" (Transmutation Font, CR 201.2): no two of the sacrificed permanents have the same name. */
        readonly differentNames?: true;
        /** "... unless they sacrifice that many permanents of their choice" (Archfiend of Spite, CR 701.21a, 608.2c): as many as the damage that caused the trigger; `what` is the plural kind and carries no count. */
        readonly thatMany?: true;
      }
    // "Tap three untapped Zombies you control" (stage P29, D-133, CR 118.3): `filter` of the permanents, `count` how many
    | {
        readonly kind: 'tapPermanents';
        readonly what: IrNoun;
        readonly count: number;
      }
    // "Tap X untapped tokens you control" (Hazel of the Rootbloom, CR 118.3, 107.3): `what` the permanents; X is how many the player taps
    | { readonly kind: 'tapPermanentsX'; readonly what: IrNoun }
    // "Exile a face-down permanent you control face up" (Primordial Mist, CR 118.3, 406.3, 708.9): `what` the permanent
    | { readonly kind: 'exilePermanent'; readonly what: IrNoun }
    // "Untap two tapped creatures you control" (Hatsune Miku deck, CR 701.26b, 118.3): `what` the permanents, `count` how many
    | {
        readonly kind: 'untapPermanents';
        readonly what: IrNoun;
        readonly count: number;
      }
    // "Remove two +1/+1 counters from among creatures you control" (Federation Fleet deck, group D, CR 118.3, 122.1): `count` counters of the kind off the permanents `what` names
    | {
        readonly kind: 'removeCountersAmong';
        readonly counter: string;
        readonly count: number;
        readonly what: IrNoun;
        /** "Remove a counter from a nonland permanent you control" (CR 118.3, 122.1): a counter of any kind; `counter` is empty and `count` 1. */
        readonly anyKind?: true;
      }
    // "Remove a counter from ~", "Remove three counters from among other artifacts, creatures, and planeswalkers you control", "Remove X counters from an artifact or creature you control"
    // (Counter Intelligence deck, group 2, CR 118.3, 122.1, 602.2b): counters of any kind, the player choosing which. `count` how many (1 for `x`, the X announced); `what` the permanents
    // they come off (null: the permanent with the ability); `fromOne` all of them off one permanent ("from an artifact or creature", not "from among ...").
    | {
        readonly kind: 'removeAnyCounters';
        readonly count: number;
        readonly x: boolean;
        readonly what: IrNoun | null;
        readonly fromOne: boolean;
        /** "Remove a +1/+1 counter or a charge counter from a permanent you control": only these kinds may come off. */
        readonly kinds?: readonly string[];
      }
    | { readonly kind: 'payLife'; readonly amount: IrAmount; readonly definesX?: true }
    // Blight 1 (Danitha deck, D-407, CR 701.68a): `count` -1/-1 counters on a creature the player controls
    | { readonly kind: 'blight'; readonly count: number }
    // "Waterbend {6}": `amount` generic mana, each payable by tapping an untapped artifact or creature; an additional cost of a spell
    | { readonly kind: 'waterbend'; readonly amount: number }
    // "Collect evidence 8" (CR 701.59a): exile cards with total mana value `amount` or greater from the graveyard; an additional cost of a spell
    | { readonly kind: 'collectEvidence'; readonly amount: number }
    // "Pay X life" (stage P16): the amount is announced as X (CR 107.3a), not a number
    | { readonly kind: 'payXLife' }
    // "Discard X cards" (Hashaton group 10, D-386, CR 107.3a, 701.9): as many cards as the X announced; an additional cost of a spell
    | { readonly kind: 'discardX' }
    // "Discard a card", "Discard two cards" (stage P13): the player chooses, so only a count
    // `filter` and `named` (stage P50, D-207): "Discard a legendary card", "Discard another card named ~": the cards the cost may discard, by a supertype or a card
    // type, or by the name of the permanent with the ability
    | {
        readonly kind: 'discard';
        readonly amount: IrAmount;
        readonly filter?: IrFilter;
        readonly named?: true;
        // Key to the Side-Door (CR 201.2): "with the same name as a legendary permanent you control": the engine's `sameNameAsControlled` of legendary permanents.
        readonly sameNameAsControlledLegendary?: true;
        // Kozilek, the Great Distortion (CR 202.3, 602.2b): "Discard a card with mana value X": the mana value of the spell the first target of the ability chose (the engine's `manaValueOfTarget`).
        readonly manaValueOfTarget?: true;
        // Balduvian Horde (CR 701.9b): "unless you discard a card at random": the engine's `random`, the cost of an `unlessPays`.
        readonly random?: true;
      }
    // "Exile two creature cards from a single graveyard" (Night Soil, CR 404.1): the cards of any one player's graveyard.
    | { readonly kind: 'exile'; readonly what: IrNoun; readonly singleGraveyard?: true }
    // "Put a creature card exiled with ~ into its owner's graveyard" (Shelob, Dread Weaver, CR 607.2a, 118.3): one card of the kind `what` names that the permanent exiled with its linked ability
    | { readonly kind: 'putLinkedExile'; readonly what: IrNoun }
    // "Put a card an opponent owns from exile into that player's graveyard" (Void Attendant, CR 108.3, 118.3): one face-up card in exile of the kind `what` names that an opponent owns
    // Ulamog's Nullifier (CR 608.2d): "two cards your opponents own from exile into their owners' graveyards", the offer of a "you may": `count` cards (left out, one)
    | { readonly kind: 'putOpponentExile'; readonly what: IrNoun; readonly count?: number }
    | { readonly kind: 'exileFromHand'; readonly what: IrNoun }
    // "Exile any number of creature cards from your graveyard" (Gorex, the Tombshell, CR 118.8, 601.2b): as an additional cost of a spell, any number of cards of the kind (none too), chosen as it is cast; the engine's `exileAnyFromGraveyard`
    | { readonly kind: 'exileAnyFromGraveyard'; readonly what: IrNoun }
    // "Discard this card" (stage P68, D-229, CR 701.9, 113.6b): the card itself, from the hand; "Exile ~" (CR 118.1): the permanent itself
    | { readonly kind: 'discardThis' }
    // "Discard your hand" (issue 160, D-626, CR 701.9): every card of the hand, none chosen
    | { readonly kind: 'discardHand' }
    // "Reveal this card from your hand" (Gisa deck, group 4, D-462, CR 701.20a, 113.6b): the card itself is shown, from the hand
    | { readonly kind: 'revealThis' }
    // "Reveal the player you chose" (Stalking Leonin, CR 701.20a, 602.2b): the player the permanent's controller chose secretly as it entered, shown to every player
    | { readonly kind: 'revealChosenPlayer' }
    | { readonly kind: 'exileThis' }
    // "Exile this card from your graveyard" marks the activated ability as functioning there.
    | { readonly kind: 'exileThisFromGraveyard' }
    // "Exile this card from your hand" (Simian Spirit Guide, CR 113.6b, 118.3): the cost of a mana ability that works from the hand
    | { readonly kind: 'exileThisFromHand' }
    // "Behold a Jace" (CR 701.4, D-151): as an additional cost of a spell, reveal a matching hand card or choose a matching permanent.
    // `handOnly` ("reveal a colorless creature card from your hand", Calamity of the Titans, CR 701.20a): a card of the hand only, remembered by the spell.
    | { readonly kind: 'behold'; readonly what: IrNoun; readonly handOnly?: true }
    // "Mill a card" (stage P51, D-208, CR 701.17): the cost of a mana ability
    | { readonly kind: 'mill'; readonly amount: IrAmount }
    // "{E}{E}" (stage P51, D-209, CR 107.14): energy counters paid by the player that an "unless you pay" asks
    // Issue 114 (Sphinx of the Revelation): "Pay X {E}", `x` with a count of 1: the X announced for an activated ability (CR 107.3a, 602.2b)
    | { readonly kind: 'energy'; readonly count: number; readonly x?: true }
    // Issue 105 (Confiscation Coup): "an amount of {E} equal to that permanent's mana value".
    | { readonly kind: 'energyAmount'; readonly amount: IrAmount }
    | { readonly kind: 'removeCounters'; readonly counter: string; readonly amount: IrAmount }
    // "Remove all charge counters from ~" (Geometric Nexus, CR 118.3, 122.1): every counter of the kind off the permanent itself
    | { readonly kind: 'removeAllCounters'; readonly counter: string }
    // "Remove any number of storage counters from ~" (Mage-Ring Network, CR 118.3, 122.1, 605.3b): the number is chosen as the mana ability is activated
    | { readonly kind: 'removeCountersAnyNumber'; readonly counter: string }
    // "Roll a d8" (Clay Golem, CR 706.1, 602.2b): one die of `sides` sides rolled as the ability is activated, whose result the effect reads
    | { readonly kind: 'rollDie'; readonly sides: number }
    // "Exert ~" (issue 144, CR 701.43a): the permanent itself, as a cost
    | { readonly kind: 'exert' }
    // "Unattach ~" (Sunforger, CR 701.3d, 118.3): the Aura or Equipment itself, as a cost
    | { readonly kind: 'unattachThis' }
    // "Put a page counter on ~" (stage P31, CR 118.3, 122.1): counters put on the permanent itself as a cost
    | { readonly kind: 'putCounters'; readonly counter: string; readonly count: number }
    // "Return an artifact you control to its owner's hand", "Return ~ to its owner's hand" (stage P31, CR 118.3): `count` of them
    | { readonly kind: 'returnToHand'; readonly what: IrNoun; readonly count: number }
    // "Put ~ on the bottom of its owner's library" (CR 118.3, 401.4): the permanent itself
    | { readonly kind: 'putThisOnLibraryBottom' }
    // The loyalty symbol of a loyalty ability, "+1", "−2", "0", "−X" (stage P47, D-202, CR 606.4, 606.5): a change, or 'x' for "−X"
    | { readonly kind: 'loyalty'; readonly change: number | 'x' }
  );

/** "A, B and C" as the operands of one verb: lowered to one effect per item, in order. */
export interface IrNounList extends IrNode {
  readonly kind: 'nounList';
  readonly items: readonly IrNoun[];
}

/** A counter by name: "+1/+1", "-1/-1", "charge". */
export interface IrCounterSpec extends IrNode {
  readonly kind: 'counterSpec';
  readonly name: string;
}

/** Mana a clause adds: the symbols as written ({G}{G}), or a choice. */
export interface IrManaSpec extends IrNode {
  readonly kind: 'manaSpec';
  readonly what:
    | { readonly kind: 'symbols'; readonly symbols: readonly string[] }
    // "{U} or {B}", "{R}, {G}, or {W}": one mana of a color chosen from at least two (CR 106.1b)
    | { readonly kind: 'oneOf'; readonly colors: readonly string[] }
    // "one mana of any color"; stage P32 (D-147): "two mana of any one color" has `count` 2 (CR 106.1b: every mana the same color)
    | { readonly kind: 'anyColor'; readonly count?: number }
    // one mana of any color in your commander's color identity (CR 903.4)
    | { readonly kind: 'commanderIdentity' }
    // "one mana of any color among legendary creature cards in your graveyard" (CR 106.1b, 105.2): a color the cards `of` names have between them; the noun is a plural group of cards
    | { readonly kind: 'colorsAmongCards'; readonly of: IrNoun }
    // "one mana of the chosen color" (stage P33, D-150, CR 106.1b, 607.2d): the color the permanent chose as it entered
    // issue 144 (Throne of Eldraine): "four mana of the chosen color" has `count` 4
    | {
        readonly kind: 'chosenColor';
        readonly or?: 'W' | 'U' | 'B' | 'R' | 'G';
        readonly count?: number;
      }
    // "two mana in any combination of colors" (stage P34, D-152, CR 106.1b, 605.3b): `count` mana, each of a color chosen on its own
    // stage P34; issue 25 (D-319): "two mana of different colors" is `distinct` (no color twice)
    | {
        readonly kind: 'anyCombination';
        readonly count: number;
        readonly distinct?: true;
        // "two mana in any combination of {U}, {B}, and/or {R}" (CR 106.1b): each mana one of these colors
        readonly colors?: readonly ('W' | 'U' | 'B' | 'R' | 'G')[];
      }
    // "an amount of mana of that color equal to your devotion to that color" (CR 605.3b, 700.5): the color of the sentence "Choose a color." before it
    | { readonly kind: 'devotionToChosenColor' }
    // "one mana of that color for each charge counter on ~" (CR 605.3b, 106.1b): after "Choose a color.", as many mana of it as the `times` amount of the clause
    | { readonly kind: 'thatColor' }
    // "X mana of any one color, where X is ~'s power" (CR 106.1b, 107.3c): `count` mana of one color chosen as the ability resolves, X what the sentence defines
    | { readonly kind: 'anyOneColorX' }
    // "that much mana of any one color" (Photon, Mighty Marvel, CR 106.1b, 120.3): as many mana as the damage of the event that caused the trigger, all of the one color the player chooses
    | { readonly kind: 'anyOneColorThatMuch'; readonly amount: IrAmount }
    // "X mana in any combination of colors, where X is the greatest power among creatures you control" (Selvala, CR 106.1b, 107.3c): `count` mana, each of a color chosen on its own, X what the sentence defines
    | { readonly kind: 'anyCombinationX' }
    // "X mana in any combination of {B} and/or {R}" (Molten Slagheap, CR 106.1b, 107.3, 605.3b): each mana one of the `colors` (two to four different ones), X the counters the cost "Remove X ... counters from ~" of the same ability removes
    | {
        readonly kind: 'anyCombinationRemoved';
        readonly colors: readonly ('W' | 'U' | 'B' | 'R' | 'G')[];
      }
    // "For each color among permanents you control, add one mana of that color" (Faeburrow Elder, CR 105.2, 605.3b): one mana of each color the permanents `of` names have between them
    | { readonly kind: 'eachColorAmong'; readonly of: IrNoun }
    // "{R}{R}, {R}{W}, or {W}{W}" (stage P14): exactly one of the listed combinations, each a run of
    // symbols as written
    | { readonly kind: 'combination'; readonly options: readonly (readonly string[])[] }
    // "one mana of any type that land produced" (CR 106.12a, 605.4a): a type the permanent tapped for mana produced; `noun` is the permanent word the text used
    | { readonly kind: 'producedType'; readonly noun: string }
    /**
     * "one mana of any color that a land an opponent controls could produce" (stage P14, CR 106.7):
     * one mana of a type that a land `whose` could produce; `anyType` says "any type", which keeps
     * colorless, instead of "any color".
     */
    | {
        readonly kind: 'couldProduce';
        readonly whose: 'you' | 'opponent';
        readonly anyType: boolean;
        /** "a Gate you control could produce": only the lands of this land subtype; left out for "a land". */
        readonly subtype?: string;
      }
    /**
     * "three mana of that type" (Incubation Druid, CR 106.7, 605.3b): `count` mana of the one type the sentence before chose ("one mana of any type that a land you control could
     * produce"); lowered only as the second sentence of a mana ability that says "instead", where it gives that ability's production a `count`.
     */
    | { readonly kind: 'couldProduceThatType'; readonly count: number };
}

/**
 * One half of a power and toughness change: a number ("+1", "-2", "+0") or X with its sign (stage P20,
 * D-115: "+X" is `{ kind: 'x', sign: 1 }`, "-X" `{ kind: 'x', sign: -1 }`).
 */
export type IrPtTerm =
  | number
  // `factor` 2: "twice -X/-X" (Nuclear Fallout, CR 107.3a), twice the X of the term.
  | { readonly kind: 'x'; readonly sign: 1 | -1; readonly factor?: 2 };

/** A power and toughness change as written: "+1/+1", "-2/-2", "+3/-1", "+X/+0", "-X/-X" (CR 613.4c). */
export interface IrPtChange extends IrNode {
  readonly kind: 'ptChange';
  readonly power: IrPtTerm;
  readonly toughness: IrPtTerm;
}

/** A name the text gives (D-278, CR 201.2): "meld them into Brisela, Voice of Nightmares". */
export interface IrNameArg extends IrNode {
  readonly kind: 'name';
  readonly name: string;
}

/** A yes or no a phrase says by being there or not: "reveal it", ", then shuffle". */
export interface IrFlag extends IrNode {
  readonly kind: 'flag';
  readonly value: boolean;
  /** Tomb of Horrors Adventurer (CR 608.2c, 707.10): "If you've completed a dungeon, copy that spell twice instead", the condition the flag's words are said under. */
  readonly condition?: IrCondition;
}

/** Where something goes: "to its owner's hand", "to the battlefield tapped". */
export interface IrZoneSpec extends IrNode {
  readonly kind: 'zoneSpec';
  /** "... put one of them onto the battlefield tapped and the rest into your hand" (Boreas Charger, CR 701.23): the place that takes the cards the ones before it left, in a search for a number of cards. */
  readonly rest?: true;
  /** "... put it into your hand or graveyard" (Dina's Guidance, CR 701.23, 608.2d): `zone` is `hand`, and the searching player may send the card found to the graveyard instead. */
  readonly orGraveyard?: true;
  /** `cast` is only a place a search sends its card ("Search your library for ... and cast that card without paying its mana cost", Sunforger, CR 608.2g, 118.9): the engine's search destination `cast`. */
  readonly zone: 'hand' | 'battlefield' | 'graveyard' | 'library' | 'exile' | 'cast';
  /**
   * The zone the card comes from when the text says it, for an ability of the card itself: "Return this card from your
   * graveyard to the battlefield" (stage P30, CR 113.6b).
   */
  readonly from?: 'graveyard';
  /** "with a +1/+1 counter on it" (stage P30, CR 122.6): the card enters the battlefield with these counters. */
  readonly counters?: {
    readonly counter: string;
    readonly count: number;
    /** "with a vigilance counter and a lifelink counter on it" (Gilraen, CR 122.6): the further kinds of counter it enters with. */
    readonly also?: readonly { readonly counter: string; readonly count: number }[];
  };
  /** "with a number of +1/+1 counters on it equal to that result" (Grave Endeavor, CR 122.6, 608.2h): the card enters with as many counters of the kind as the amount, read as it runs. */
  readonly countersAmount?: { readonly counter: string; readonly amount: IrAmount };
  /**
   * Whose zone, when the text says: "your hand", "its owner's hand". For the battlefield, who
   * controls what enters: "under your control", "under its owner's control" (CR 110.2a); absent when
   * the text says nothing, which means the player performing the effect.
   */
  readonly whose?: 'you' | 'owner';
  /** "return it ... under its owner's control at the beginning of that player's next end step" (The Eternal Wanderer, CR 603.7): the delayed return waits for the end step of the card's owner. */
  readonly endStepOf?: 'owner';
  readonly tapped?: boolean;
  /** "to the battlefield face up or face down" (Deathmist Raptor, CR 708.2a, 708.3): the controller chooses as the effect resolves whether the card enters face up or face down. */
  readonly faceChoice?: true;
  /** "return this card to the battlefield transformed" (Journey to Eternity, CR 712.14a): the card enters with its back face up (`moveToZone.transformed`). */
  readonly transformed?: true;
  /** "return it to the battlefield face down under your control" (Ashcloud Phoenix, CR 708.2a, 708.3): the card enters face down, as a morph does (`faceDownAs` `morph`). With `zone` `exile`, "... exile it face down" of a search (CR 406.3). */
  readonly faceDown?: true;
  /** "onto the battlefield tapped and attacking" (stage P34, D-152, CR 508.4): the permanent enters attacking, never declared as an attacker. */
  readonly attacking?: true;
  /** `top`, `bottom`, or "third from the top" as 3 (stage P30, CR 401.7): a number of 2 or more. */
  readonly position?: 'top' | 'bottom' | number;
  /** "just beneath the top X cards of that library" (Underdark Rift, CR 401.7): the amount of cards above the permanent; the engine's `beneathTop`. Not with `position`. */
  readonly beneath?: IrAmount;
  /** "on the bottom of their owners' libraries" (CR 401.4): a group of permanents goes to several libraries, and each owner arranges the cards that reach theirs. */
  readonly owners?: true;
  /** "Put up to four target cards from your graveyard on the bottom of your library in any order" (Bow of Nylea, CR 401.4): the owner arranges the cards that reach the bottom. */
  readonly anyOrder?: true;
  /** How many of the cards a search found go here: "put one onto ... and the other into ...". */
  readonly count?: number;
}

/** A keyword the clause grants, as the words spell it: "flying", "first strike" (CR 613.1f). */
export interface IrKeywordArg extends IrNode {
  readonly kind: 'keywordName';
  readonly name: string;
  /**
   * Feather deck group 1 (D-451, D-452, CR 702.16): the quality of a protection the clause grants ("gains protection from red", "gains protection from the color
   * of your choice"): the color words, lowercase, or `choice` for the color the controller chooses as the effect resolves, or (`cardTypes`) the card types named. `name` is then `protection`.
   */
  readonly protection?:
    | { readonly colors: readonly string[] }
    | { readonly choice: 'color' | 'cardType' | 'colorlessOrColor' }
    /** "gains protection from creatures until end of turn" (Seasoned Dungeoneer, CR 702.16a, 205.2a): the card types named, as the engine's card type words. */
    | { readonly cardTypes: readonly string[] };
  /**
   * "hexproof from blue and from black" (Veil of Summer, CR 702.11d, 702.11f): the color words, lowercase. `name` is then `hexproof from`, which no lowering that reads a keyword
   * by its name knows, so only the one that reads this field gives it.
   */
  readonly hexproofFrom?: readonly string[];
}

/** Keywords as the words spell them ("haste", "first strike"), the grant of "except it has haste" (stage P34, D-152, CR 707.9b). */
export interface IrKeywordList extends IrNode {
  readonly kind: 'keywordList';
  readonly names: readonly string[];
}

/** The colors an object becomes, as color words ("blue"); empty for "colorless" (CR 105.3). */
export interface IrColorSpec extends IrNode {
  readonly kind: 'colorSpec';
  readonly colors: readonly string[];
  /** "... a red Dragon in addition to its other colors and types" (Shadow Puppeteers, CR 105.3, 613.1e): the colors are added to the ones the object has. */
  readonly additive?: true;
}

/**
 * The types an object becomes: creature types ("Frog", "Elk Wizard", CR 205.3m) and, since stage P6,
 * card types ("artifact creature", CR 205.1b). `additive` says that the object keeps every type it
 * had: the text says "in addition to its other types", or says "artifact creature" (CR 205.1b).
 */
export interface IrTypeList extends IrNode {
  readonly kind: 'typeList';
  readonly subtypes: readonly string[];
  readonly cardTypes?: readonly string[];
  readonly additive?: boolean;
  /** "Then each creature you control becomes a Phyrexian in addition to its other types" (Breach the Multiverse, CR 611.2a): no duration, so the change lasts as long as the permanents stay on the battlefield (the engine's `permanent`). */
  readonly lasting?: boolean;
  /** "becomes a Golem artifact creature" (CR 205.1b): the card types are added, and the creature types listed replace the ones it has. */
  readonly replacesCreatureTypes?: boolean;
  /** "becomes a 2/2 creature with all creature types" (CR 205.3m, 702.73a): every creature type is added (the engine's `setTypes` `allCreatureTypes`), besides the types listed. */
  readonly allCreatureTypes?: boolean;
  /** "becomes a legendary 6/6 Nightmare God creature" (Cacophony Unleashed, CR 205.4a): the supertypes the object also has, as names ("legendary"). */
  readonly supertypes?: readonly string[];
  /** "It's a black Zombie in addition to its other colors and types" (issue 159, CR 105.3): the color letters the object also has, as names ("black"). */
  readonly colors?: readonly string[];
}

/** "base power and toughness 1/1": the numbers as written, not a change (CR 613.4b). */
export interface IrBasePt extends IrNode {
  readonly kind: 'basePt';
  readonly power: number;
  readonly toughness: number;
  /** "base power and toughness X/X" (CR 107.3, 613.4b): the X of the ability; `power` and `toughness` are 0 and are not read. */
  readonly x?: true;
  /** "becomes an X/X ... creature, where X is the greatest mana value among your commanders" (CR 107.3c, 613.4b): the amount the text defines X as, written inside the clause; `power` and `toughness` are 0 and are not read. */
  readonly amount?: IrAmount;
  /** "with power and toughness each equal to its mana value" (CR 202.3, 613.4b): the mana value of the object that becomes a creature, as the effect resolves; `power` and `toughness` are 0 and are not read. */
  readonly ownManaValue?: true;
  /** "become equal to ~'s power and toughness" (CR 613.4b, 611.2c): the source's power and toughness as the effect resolves; `power` and `toughness` are 0 and are not read. */
  readonly fromSource?: true;
  /** "base power becomes equal to the number of Towns you control" (CR 613.4b): only the base power, the `amount`; `power` and `toughness` are 0 and are not read. */
  readonly powerOnly?: true;
}

/**
 * The damage a prevention effect covers (CR 615): "all damage", "all combat damage", "all noncombat
 * damage" (`amount` `'all'`), or "the next 3 damage" and "the next 2 combat damage" (a number,
 * CR 615.7). `scope` is the kind of damage named, `'all'` when the text names none.
 */
export interface IrDamageScope extends IrNode {
  readonly kind: 'damageScope';
  readonly scope: 'all' | 'combat' | 'noncombat';
  readonly amount: 'all' | number;
}

export interface IrDestinationList extends IrNode {
  readonly kind: 'destinations';
  readonly items: readonly IrZoneSpec[];
}

/** A nested ability in quotes, parsed by the same pipeline (Goldspan's grant, token abilities). */
export interface IrQuotedAbility extends IrNode {
  readonly kind: 'quoted';
  readonly ability: IrAbility;
  /** The text inside the quotes as written, for what shows it (an emblem's rules text, stage P47). */
  readonly text?: string;
}

export interface IrToken extends IrNode {
  readonly kind: 'token';
  // CR 111.10
  readonly predefined?:
    | 'Treasure'
    | 'Food'
    | 'Clue'
    | 'Gold'
    | 'Map'
    | 'Gingerbrute'
    | 'Tarmogoyf'
    | 'Lander'
    | 'Wicked Role'
    | 'Virtuous Role'
    | 'Monster Role'
    | 'Royal Role'
    | 'Sorcerer Role'
    | 'Junk'
    | 'Mutagen'
    | 'Blood'
    | 'Powerstone'
    | 'Vibranium';
  /** The Clue is made by the keyword action "investigate" (CR 701.16a, issue 128), not by "create a Clue token": the engine's `createToken` `investigate`. */
  readonly investigate?: true;
  readonly power?: number;
  readonly toughness?: number;
  /** "X/X creature token": use the X value bound by the enclosing ability's where-X clause. With `toughness`, "X/1": the value is the power only. */
  readonly ptAmount?: true;
  /** "... with base power and toughness each equal to <amount>" (The Skullspore Nexus): the amount both numbers are set to as the token is created. */
  readonly ptFrom?: IrAmount;
  readonly colors?: readonly string[];
  readonly types?: readonly string[];
  readonly subtypes?: readonly string[];
  // 'with "..."'
  readonly abilities?: readonly IrQuotedAbility[];
  /** "with flying", "with flying and vigilance" (stage P15): the keywords as written, lowercase. */
  readonly keywords?: readonly string[];
  /** "named Kobolds of Kher Keep" (stage P39, D-184, CR 111.4): the name the token is given, as written; left out the name is its creature types. */
  readonly named?: string;
  /** "... token with flying that's attacking that opponent" (D-648, CR 508.4): the token is created attacking the player a trigger about a player attacking one of your opponents attacked. */
  readonly attackingThatOpponent?: true;
  /** "a colorless snow artifact token named Icy Manalith" (issue 345, CR 205.4, 111.4): the token has the supertype snow. */
  readonly snow?: true;
  /**
   * "... token that's tapped and attacking" (CR 508.4, 110.5b): the token enters tapped and attacking a player the declaration of an attack batch trigger attacked, never declared as
   * an attacker. Only in the effect of "whenever one or more ... you control attack".
   */
  readonly tappedAndAttacking?: true;
  /** "... token with vigilance that's attacking" (Brimaz, CR 508.4): the token enters untapped and attacking whom the source attacks, never declared as an attacker. Only in the effect of "whenever ~ attacks". */
  readonly attackingPlain?: true;
  /** "... token with vigilance that's blocking that creature" (Brimaz, CR 506.3e, 509.1g): the token enters blocking the creature the trigger's creature blocked, never declared as a blocker. Only in the effect of "whenever ~ blocks a creature". */
  readonly blockingThatCreature?: true;
  /**
   * "... token that's tapped and attacking that player" (CR 508.4, 508.6): the token enters tapped and attacking the one player the trigger is about ("Whenever you attack a
   * player"), never declared as an attacker. Written by `effect.create-token`, in place of `tappedAndAttacking`.
   */
  readonly tappedAttackingThatPlayer?: true;
  /** "Smaug, a legendary 6/6 red Dragon creature token" (stage P45, D-197, CR 205.4): the token has the supertype legendary. */
  readonly legendary?: true;
  /** "a token that's a copy of target creature" (CR 707.2): the permanent copied. */
  readonly copyOf?: IrNoun;
  /**
   * "..., except their power is half that creature's power and their toughness is half that creature's toughness. Round up each time." (Saw in Half, CR 707.9b, 107.1a): with `copyOf`, the
   * copy has half the power and toughness the original had, rounded up (the engine's `copyOf.halfPt`).
   */
  readonly copyHalfPt?: true;
  /**
   * "..., except it's a 4/4 black Zombie" (Hashaton deck group 5, D-382, CR 707.9b): what the copy is instead of what it copies, with `copyOf`: its power and toughness, its colors
   * (as color words; empty for colorless) and its creature types (instead of its own, CR 205.3d).
   */
  readonly copyExcept?: {
    readonly power: number;
    readonly toughness: number;
    readonly colors: readonly string[];
    readonly subtypes: readonly string[];
    /** "..., except it's a 3/3 black Wraith with menace" (Sauron, the Necromancer, CR 707.9b, 707.9a): the keywords (as written, lowercase) the copy has besides its abilities. */
    readonly keywords?: readonly string[];
  };
  /**
   * "..., except it's a 4/4 Dragon creature with flying in addition to its other types" (Will of the Temur, issue 103, CR 707.9b): with `copyOf`, the copy has this power and toughness,
   * these creature types and card types besides the ones it copies, and these keywords (as written, lowercase) besides its abilities.
   */
  readonly copyExceptAdditive?: {
    readonly power: number;
    readonly toughness: number;
    readonly subtypes: readonly string[];
    readonly cardTypes: readonly string[];
    readonly keywords: readonly string[];
    /** "..., except it's a 3/3 black Zombie creature in addition to its other types" (Anikthea, CR 707.9b): the copy is exactly these colors, instead of the ones it copies. */
    readonly colors?: readonly string[];
    /** "... in addition to its other colors and types" (Ratadrabik of Urborg, CR 707.9b): these colors besides the ones copied. */
    readonly addColors?: readonly string[];
  };
  /**
   * "..., except it's not legendary and its starting loyalty is 1" (Galadriel deck group 3, CR 707.9b, 205.4a, 306.5b): with `copyOf`, the copy has no legendary supertype
   * (`copyNotLegendary`) and the loyalty it enters with (`copyStartingLoyalty`, a copiable value of a planeswalker).
   */
  readonly copyNotLegendary?: true;
  /** "..., except it's legendary" (Adagia, CR 707.9b, 205.4a): with `copyOf`, the copy also has the supertype legendary (the engine's `copyOf.legendary`). */
  readonly copyIsLegendary?: true;
  /**
   * "..., except it isn't legendary, it's an Illusion artifact in addition to its other types, and it has haste" (Reg Barclay, Fidgety Fantasist, CR 707.9b, 205.4a): with `copyOf`
   * and `copyNotLegendary`, the copy has these creature types and card types besides the ones it copies, with no power and toughness of its own, and these keywords (as
   * written, lowercase) besides its abilities.
   */
  readonly copyAddsTypes?: {
    readonly subtypes: readonly string[];
    readonly cardTypes: readonly string[];
    readonly keywords: readonly string[];
  };
  readonly copyStartingLoyalty?: number;
  /**
   * "..., except it enters with an additional +1/+1 counter on it" (Littjara Mirrorlake, CR 707.9b, 614.1c, 122.6): with `copyOf`, the counters the token enters with besides its own
   * (the engine's `copyOf.entersWithCounters`).
   */
  readonly copyEntersWithCounters?: { readonly counter: string; readonly count: number };
  /**
   * "..., except its name is ~'s Warform and it's a 4/4 Construct artifact creature in addition to its other types" (Mishra, Eminent One, CR 707.9a, 707.9b): with `copyOf`, the name the
   * copy has instead of the name of the original, as written, `~` for the card's own name (the engine's `copyOf.setName`, the tilde written back from the short name the text gave).
   */
  readonly copyName?: string;
  /**
   * "..., except it's a legendary Alien named Prisoner Zero" (The Eleventh Hour, CR 707.9b): with `copyOf` and `copyName`, the copy is legendary and has exactly this subtype
   * (the engine's `copyOf.legendary` and `copyOf.setSubtypes`).
   */
  readonly copyLegendaryOnly?: string;
  /**
   * "..., except they have \"When ~ enters, it fights up to one target creature you don't control.\"" (Aggressive Biomancy, CR 707.9b): with `copyOf`, the abilities in quotes the
   * copies have besides the ones they copy, part of their copiable values (the engine's `copyOf.abilities`).
   */
  readonly copyAbilities?: readonly IrQuotedAbility[];
  /**
   * "..., except it's an artifact and it loses all other card types" (Espers to Magicite, CR 707.9b): with `copyOf`, the copy has exactly these card types (as written, lowercase),
   * instead of the ones it copies (the engine's `copyOf.setTypes`).
   */
  readonly copySetTypes?: readonly string[];
  /** "..., except the token is 1/1" (Endless Evil, CR 707.9b): with `copyOf`, the copy has this power and toughness and keeps its colors, types and abilities (the engine's `copyOf.setPt`). */
  readonly copySetPt?: { readonly power: number; readonly toughness: number };
  /**
   * "..., except it's 1/1 and it's a Nightmare in addition to its other types" (Nightmare Shepherd, CR 707.9b): with `copyOf`, the creature types the copy has besides the ones it
   * copies, as written (the engine's `copyOf.addSubtypes`); the power and toughness of the same words are `copySetPt`.
   */
  readonly copyAddsSubtypes?: readonly string[];
  /** "create two tapped Treasure tokens" (stage P28, CR 110.5b): the tokens enter tapped. */
  readonly tapped?: true;
  /** "create a tapped and attacking X/X ... creature token" (CR 508.4): the tokens enter tapped and attacking, never declared as attackers; with `tapped`. */
  readonly attacking?: true;
  /** "The token has enchant creature" (issue 89, CR 702.5a): an Aura token that enchants a creature. */
  readonly enchantsCreature?: true;
  /** The Aura token enchants a land (Preston Garvey: "It has enchant land and ..."), CR 303.4a. */
  readonly enchantsLand?: true;
  /** The Aura token enchants any permanent (Estrid, the Masked: "The token has enchant permanent and umbra armor"), CR 303.4a. */
  readonly enchantsPermanent?: true;
  /** The Aura token has umbra armor (Estrid, the Masked: "The token has enchant permanent and umbra armor"), CR 702.89a. */
  readonly umbraArmor?: true;
  readonly count: IrAmount;
  /**
   * Set by bind() on a token made one at a time ("create a 2/2 red Dwarf creature token"; stage P48, D-205): the name later words use for it ("that token",
   * "attach ~ to it"), which the lowering reads as the engine's `moved` after the instruction.
   */
  readonly ref?: string;
}

/** The costs a clause names: "unless its controller pays {3}" (CR 118.12), stage P11. */
export interface IrCostList extends IrNode {
  readonly kind: 'costList';
  readonly costs: readonly IrCost[];
}

/** The restriction a `restrict` clause gives its object (stage P12), as the clause argument. */
export interface IrRestrictionArg extends IrNode {
  readonly kind: 'restrictionKind';
  readonly restriction: IrRestrictionKind;
  /** "can't be blocked this turn except by Spirits" (CR 509.1b): the creatures that can't block, only with `cantBeBlocked`. */
  readonly blockers?: IrFilter;
}

/** What an "As ~ enters, choose ..." replacement asks (stage P15, D-100): a creature type or a color. */
export interface IrChoiceArg extends IrNode {
  readonly kind: 'choiceKind';
  /** `cardType` (Hashaton deck group 6, D-376, CR 205.2a): "As this creature enters, choose a card type." */
  readonly what:
    | 'creatureType'
    | 'color'
    | 'option'
    | 'eachPlayerOption'
    | 'cardType'
    | 'planeswalkerType'
    | 'basicLandType'
    // "choose a creature card name and a creature type" as an Equipment becomes attached (Psychic Paper).
    | 'cardNameAndType'
    | 'lifePaid'
    // CR 614.12a, 607.2d (Sewer Nemesis, Phyrexian Revoker): "As this creature enters, choose a player" and "choose a nonland card name".
    | 'player'
    | 'cardName'
    // CR 614.12a (Guardian Archon): "As this creature enters, secretly choose an opponent."
    | 'secretOpponent'
    | 'opponentControl'
    // CR 614.12a, 101.4 (Pramikon, Sky Rampart): "As ~ enters, choose left or right."
    | 'direction'
    // CR 614.12a, 607.2d (Bitter Feud): "As ~ enters, choose two players."
    | 'twoPlayers'
    | 'twoColors';
  /** `option` (stage P34, D-152, CR 614.12, 607.2d): "As ~ enters, choose Khans or Dragons", the names the card gives, as it writes them. */
  readonly options?: readonly string[];
  /** `color` (issue 184, Thriving Isle): "choose a color other than blue", the color that cannot be chosen, as its letter. */
  readonly except?: 'W' | 'U' | 'B' | 'R' | 'G';
  /**
   * `option` (Corrupted Shapeshifter, CR 614.12a, 613.2a): "it becomes your choice of a 3/3 creature with flying, ...", what each option of `options` makes the permanent, in the
   * same order: the power, the toughness and the keyword words (`SIMPLE_KEYWORDS`).
   */
  readonly becomes?: readonly {
    readonly power: number;
    readonly toughness: number;
    readonly keywords: readonly string[];
  }[];
}

/**
 * What "As ~ enters, you may reveal a Mountain or Plains card from your hand" or "you may behold a Jace" asks (stage P51, D-208, CR 701.20, 701.4): the words
 * for the dialog, the subtypes of the cards (one or two) and whether it is a behold.
 */
export interface IrRevealSpec extends IrNode {
  readonly kind: 'revealSpec';
  readonly words: string;
  readonly types: readonly string[];
  readonly behold: boolean;
}

export type IrArg =
  | IrNoun
  | IrRevealSpec
  | IrNounList
  | IrAmount
  | IrToken
  | IrCounterSpec
  | IrManaSpec
  | IrZoneSpec
  | IrPtChange
  | IrKeywordArg
  | IrKeywordList
  | IrColorSpec
  | IrTypeList
  | IrBasePt
  | IrDamageScope
  | IrFlag
  | IrNameArg
  | IrQuotedAbility
  | IrDestinationList
  | IrCostList
  | IrRestrictionArg
  | IrChoiceArg
  | IrVillain;

/** What one option of a villainous choice does (CR 701.55a): the wordings the rule `effect.villainous-choice` reads. */
export type IrVillainAct =
  | { readonly kind: 'sacrificeCreature' }
  | { readonly kind: 'createToken'; readonly clauses: readonly IrClause[] }
  | { readonly kind: 'youDraw' }
  | { readonly kind: 'theyDiscard'; readonly count: number }
  | { readonly kind: 'discardHandDrawLess' }
  | { readonly kind: 'damageHandSize' }
  | { readonly kind: 'castFromHand' }
  | { readonly kind: 'destroyAllOfType'; readonly subtype: string; readonly drain: boolean }
  | { readonly kind: 'destroyAllNotOfType'; readonly subtype: string }
  | { readonly kind: 'exileUntilNonlandMayCast' }
  | { readonly kind: 'exileTopDamageManaValue'; readonly count: number }
  | { readonly kind: 'gainControlAttacking' }
  | { readonly kind: 'loseLife'; readonly count: number }
  | { readonly kind: 'shuffleAnotherCreature' }
  | { readonly kind: 'becomesHuman' }
  | { readonly kind: 'copyToken' }
  | { readonly kind: 'artifactCreaturesDamage' }
  | { readonly kind: 'youDrawChaos' };

/** The two options of "faces a villainous choice — A, or B": the words of each (the label shown) and what it does. */
export interface IrVillain extends IrNode {
  readonly kind: 'villain';
  readonly options: readonly { readonly label: string; readonly act: IrVillainAct }[];
  /** Davros: "each opponent who lost N or more life this turn". */
  readonly lostAtLeast?: number;
  /** "For each of them, that creature's controller": once for each target creature. */
  readonly perTarget?: true;
  /** "Choose an opponent with the most life among your opponents. That player": the player is chosen first. */
  readonly chooseMostLife?: true;
}

/** One instruction: a verb with named arguments, plus the modifiers that apply to any verb. */
export interface IrClause extends IrNode {
  readonly kind: 'clause';
  /** 'draw' | 'destroy' | 'exile' | 'createToken' | 'search' | 'dealDamage' | 'addCounters' | ... */
  readonly verb: string;
  readonly args: Readonly<Record<string, IrArg>>;
  /** "you may" */
  readonly optional: boolean;
  /** "if you control ...", "if you do", "unless ..." */
  readonly condition?: IrCondition;
  /** "until end of turn" */
  readonly duration?: IrDuration;
  /** How it joins the next clause. */
  readonly connector?: 'and' | 'then';
}

export interface IrSentence extends IrNode {
  readonly kind: 'sentence';
  readonly clauses: readonly IrClause[];
  /**
   * "If ~ was kicked, ...": the whole sentence is followed only when the condition holds, as its
   * instruction comes up (CR 608.2c). Read only in the body of a spell or a triggered ability.
   */
  readonly condition?: IrCondition;
  /**
   * The sentence ends "... instead": when its condition holds it replaces the sentence before it
   * (CR 614.1a). Only with `condition`.
   */
  readonly instead?: boolean;
  /**
   * The sentence starts "Otherwise, " (D-253, CR 608.2c): what the sentence before it, a conditional instruction, does when its condition does not hold. It has no
   * condition of its own.
   */
  readonly otherwise?: true;
  /**
   * "..., where X is the number of Zombies you control." (stage P28, CR 107.3c): what X is wherever the clauses of this
   * sentence read it. The lowering writes the amount into each slot that says X; nothing is stored.
   */
  readonly where?: IrAmount;
  /**
   * "At the beginning of your next end step, ~ deals 2 damage to each opponent ..." (stage P34, D-152, CR 603.7): the sentence is what a delayed
   * triggered ability does, created as the sentence is read, at the next time the step begins (`whose` the player whose step it is).
   */
  readonly delayed?: {
    /**
     * `thatCombat` (stage P41, D-188, CR 603.7, 500.8): "At the beginning of that combat, untap all creatures you control": the combat phase the
     * sentence before it added, which the lowering folds into the engine's `extraCombat` as what happens at its beginning.
     */
    readonly step:
      | 'endStep'
      // Vanish into Memory (CR 603.7, 603.7c): "At the beginning of your next upkeep, ": the controller's next upkeep.
      | 'upkeep'
      // Vivien's Stampede (CR 603.7, 603.7a, 500.1): "At the beginning of the next main phase this turn, ": the first main phase of this turn that has not begun.
      | 'nextMainThisTurn'
      | 'thatCombat'
      // Full Throttle (CR 603.7, 603.7b, 514.2): "At the beginning of each combat this turn, ": a delayed ability that triggers at every beginning of combat step left in the turn.
      | 'eachCombatThisTurn'
      | 'nextCast'
      | 'combatDamageToThatPlayer'
      | 'combatDamageBatch'
      | 'creatureDies'
      // T'Pring, Never Parted (CR 701.14, 603.7, 603.10a): "Whenever a creature that fought this way dies this turn, ": the creatures an optional fight before it made fight.
      | 'fightersDie'
      // Ghired's Belligerence (CR 603.7, 603.7c, 120.3): "Whenever a creature dealt damage this way dies this turn, ": the creatures a damage effect before it really damaged.
      | 'damagedDie'
      | 'permanentEnters'
      // Vizkopa Guildmage (CR 603.7, 119.9): "Whenever you gain life this turn, ": a delayed ability for the turn, for each life gain of the controller.
      | 'lifeGainThisTurn'
      | 'creatureBlocks'
      | 'creatureAttacks'
      | 'combatDamageUntilNextTurn'
      | 'combatDamageThatCreatureTurn'
      // Human Torch (CR 603.7, 603.7c, 510.2, 514.2): "Until end of turn, whenever ~ deals combat damage to an opponent, ": the creature with the ability, for the rest of the turn.
      | 'combatDamageSelfOpponentTurn'
      | 'combatDamageThoseAttackers'
      // Okoye, Mighty and Adored (CR 603.7, 603.7c, 508.1b, 514.2): "Whenever that creature attacks the monarch this turn, ": the creature a target before it named, for the turn.
      | 'thatCreatureAttacksMonarchTurn'
      // Fight for the Throne (CR 603.7, 603.7c, 603.4, 514.2): "When the creature an opponent controls dies this turn, if you control your commander, ": the creature the opponent's target slot
      // before it named, once, with the test of the lead (`interveningIf`) read as it dies.
      | 'thatCreatureDiesTurn'
      // Kelsien, the Plague (CR 603.7, 603.7c, 700.4, 514.2): "When that creature dies this turn, ": the creature the one target slot before it chose, once, with nothing to test.
      | 'targetCreatureDiesTurn'
      // Lyra, Tolarian Archangel (CR 603.7, 603.7c, 510.2, 514.2): "Until end of turn, whenever ~ deals combat damage to a player, ": the permanent with the ability, for the rest of the turn.
      | 'combatDamageSelfPlayerTurn'
      // Dovin, Grand Arbiter (CR 603.7, 603.2c, 510.3a, 514.2): "Until end of turn, whenever a creature you control deals combat damage to a player, ": each creature of the controller, for the rest of the turn.
      | 'combatDamageCreaturePlayerTurn'
      // Right of Vengeance (issue 77, CR 603.7, 603.7c, 510.2, 514.2): "Until end of turn, whenever a creature deals combat damage to you, ": any player's creature, for the rest of the turn.
      | 'combatDamageToYouTurn';
    /**
     * `thatCreatureDiesTurn`: the intervening "if" of the lead ("if you control your commander,", CR 603.4), read as the permanent dies and again as the ability resolves.
     */
    readonly interveningIf?: IrCondition;
    /**
     * `combatDamageUntilNextTurn` (Tamiyo, Field Researcher; CR 603.7, 603.7c, 510.2, 500.1): "Until your next turn, whenever either of those creatures deals combat damage, you draw a
     * card": a delayed ability for each creature the target slot before it chose, until the next turn of the controller. `those` is `several` for "either of those creatures" and `one` for
     * "that creature": the lowering finds the target slot it names, of up to that many creatures.
     */
    readonly those?: 'one' | 'several' | 'perOpponent';
    /**
     * `combatDamageThatCreatureTurn` (Hunter's Insight; CR 603.7, 603.7c, 514.2): "Choose target creature you control. Whenever that creature deals combat damage to a player or planeswalker this
     * turn, draw that many cards.": a delayed ability for the turn about the creature the one target slot before it chose.
     */
    /**
     * `combatDamageToThatPlayer` (issue 144, CR 603.7, 603.7c, 510.3a): "Whenever a creature you control deals combat damage to that player this turn, create a tapped
     * Treasure token": a delayed ability for the turn, about the one player the spell's target named before it (the lowering finds that target).
     */
    readonly whose: 'you' | 'each';
    /**
     * `creatureDies` (Massacre Girl, CR 603.7, 603.10a, 700.4): "Whenever a creature dies this turn, each creature other than ~ gets -1/-1 until end of turn": a delayed ability for the
     * turn that triggers for each creature that dies. With `spell` (Infested Thrinax, "Until end of turn, whenever a nontoken creature you control dies, ..."): only for the permanents that noun
     * describes, and the permanent that died is the subject (`triggerSubject`) of what the sentence does.
     */
    /**
     * `combatDamageBatch` (Forth Eorlingas!, CR 603.7, 603.2c, 510.2): "Whenever one or more creatures you control deal combat damage to one or more players this turn, you become
     * the monarch": a delayed ability for the turn that triggers once for the creatures that dealt the damage of one combat damage event.
     */
    /**
     * `nextCast` (D-336, CR 603.7, 603.7a): "When you next cast an instant or sorcery spell this turn, copy that spell": the spell the delayed trigger waits for,
     * described by a filter of spells, and the subject (`triggerSubject`) of what the sentence does (the binding pass seeds it as the first antecedent).
     */
    readonly spell?: IrNoun;
    /**
     * `permanentEnters` (Theoretical Duplication, CR 603.7, 603.6a): "Whenever a nontoken creature an opponent controls enters this turn, create a token that's a copy of that creature": a
     * delayed ability for the turn that triggers for each permanent the noun `spell` (named so for the other steps) describes that enters; it is the subject of what the sentence does.
     */
    /**
     * `nextCast` with `repeat` (CR 603.7): "Whenever you cast a noncreature spell this turn, ..." triggers at every such cast until the end of the turn, where "When you next cast"
     * triggers once.
     */
    readonly repeat?: true;
  };
  /**
   * "When you do, ..." (stage P30, CR 603.12): a reflexive triggered ability, created by the "you may" sentence before it
   * when the player did what it offered. Read only in the body of a triggered ability.
   */
  readonly reflexive?: true;
  /**
   * "When they do, ..." (Yes Man, Personal Securitron, CR 603.12): `reflexive`, said of the player an instruction acted on ("Target opponent gains control of ~.") instead of "you". The lowering
   * reads it only after an instruction whose player is that one (a gain of control), and refuses it anywhere else. `sacrificedAura` ("When you sacrifice an Aura this way, ..." after "you may pay {2} and
   * sacrifice an Aura attached to ~", Three Dog, Galaxy News DJ): the lowering reads it only after an offer whose cost sacrifices an Aura.
   */
  readonly reflexiveBy?: 'they' | 'sacrificedAura';
  /**
   * "When you discard a nonland card this way, ..." (Federation Fleet deck, group D, CR 603.12, 608.2c): a reflexive triggered ability created when the discards of the instructions before it
   * in the same text discarded a card of the kind. Not `reflexive` ("When you do" asks whether a "you may" offer was taken): the lowering reads it alone, and refuses it where no discard came before.
   */
  readonly afterDiscard?: 'nonland' | 'any';
  /**
   * "When you sacrifice one or more Zombies this way, ..." (Ravenous Rotbelly, CR 603.12, 701.21a): a reflexive triggered ability created when the "you may sacrifice ..." sentence before it sacrificed
   * at least one permanent; the noun is the kind the sentence names, which the lowering checks against what that sentence sacrificed. Not `reflexive` ("When you do" asks whether a "you may" offer
   * was taken): the lowering reads it alone, and refuses it where no such sacrifice came before.
   */
  readonly afterSacrifice?: IrNoun;
  /**
   * "When you exile a card this way, ..." (Cait Sith, Fortune Teller, CR 603.12, 701.13): a reflexive triggered ability created when the exile of the instructions before it in the same text
   * exiled a card. Not `reflexive` ("When you do" asks whether a "you may" offer was taken): the lowering reads it alone, and refuses it where no exile of the top card came before.
   */
  readonly afterExile?: true;
  /**
   * "When that permanent enters, ..." (Jailbreak, CR 603.12, 400.7): a reflexive triggered ability created when the permanent put onto the battlefield by the instruction before it in the same
   * text entered, carrying it. Not `reflexive`: the lowering reads it alone, and refuses it where no such instruction came before.
   */
  readonly afterEnters?: true;
  /**
   * "When you reveal a creature card this way, ..." (Yuna's Whistle, CR 603.12, 701.20): a reflexive triggered ability created when the "reveal cards until" instruction before it found a card of
   * the card type the words name (kept here in lower case). Not `reflexive`: the lowering reads it alone, and refuses it where no such reveal came before.
   */
  readonly afterReveal?: string;
  /**
   * "Whenever a card is drawn this way, ..." (Explosion of Riches, CR 603.12): a reflexive triggered ability created for each card the "may draw" instruction before it in the same text drew
   * (the engine's `reflexive` with `perThisWay`). Not `reflexive`: the lowering reads it alone, and refuses it where no such instruction came before.
   */
  readonly afterDraw?: true;
  /**
   * "When you do, if it has four or more quest counters on it, ..." (Earthbender Ascension, CR 603.12, 603.4, 122.1): a reflexive triggered ability created when the counter put by the instruction
   * before it was put, with the intervening "if" about the counters of the kind on the source ("it" is the permanent the ability is on). Not `reflexive`: the lowering reads it alone, and
   * refuses it where no counter of the kind was put on the source before.
   */
  readonly afterCounters?: { readonly counter: string; readonly atLeast: number };
  /**
   * "Each player may discard a card." and "Target opponent may have you draw three cards." (stage P52, D-210, CR 608.2d, 101.4): the players the sentence asks
   * whether to do its clauses. `haveYou` says that the clauses are done by the controller ("may have you draw"), otherwise by the player asked. The clauses are
   * not `optional`: the question is this node's. Only in the body of a triggered ability.
   */
  readonly mayBy?: { readonly who: IrNoun; readonly haveYou: boolean };
  /**
   * "1—9 | Tap all creatures your opponents control." (D-525, CR 706.3a): the sentence starts a row of the results table of the die roll before it, for the results from `from` to
   * `to` (a single number has both the same). The sentences after it, up to the next sentence with a `dieRow`, belong to the row. Read only in the text of a spell.
   */
  readonly dieRow?: { readonly from: number; readonly to: number; readonly open?: true };
  /**
   * "That player faces a villainous choice — They sacrifice a nontoken creature of their choice, or they lose 2 life and you draw two cards." (Damocles Base, CR 701.55a): the player
   * of the trigger ("that player") chooses between the two `options`, each a sentence read on its own, and all actions of the chosen one are performed. The sentence has no clauses.
   * Lowered to the engine's `chooseOne` with that player as the chooser.
   */
  readonly villainous?: {
    readonly options: readonly [IrSentence, IrSentence];
    /** The words of each option as the card prints them, for the choice the player is shown. */
    readonly labels: readonly [string, string];
  };
}
export interface IrBody extends IrNode {
  readonly kind: 'body';
  readonly sentences: readonly IrSentence[];
}

export interface IrTrigger extends IrNode {
  readonly kind: 'trigger';
  /** 'enters' | 'dies' | 'attacks' | 'sacrifice' | 'landfall' | 'upkeep' | 'cast' | 'becomesTarget' | 'chapter' */
  readonly event: string;
  /** What enters, dies, attacks ("~", "another creature you control"). */
  readonly subject?: IrNoun;
  /** 'cast' (Mizzix of the Izmagnus, CR 202.3, 122.1): "with mana value greater than the number of experience counters you have". */
  readonly manaValueAboveExperience?: true;
  /** 'dies' (One with the Kami, CR 603.2c): "enchanted creature or another modified creature you control dies": a second subject, any one of which dying triggers the ability once. */
  readonly alsoSubject?: IrNoun;
  /** Who does it ("you sacrifice", "a player sacrifices"). */
  readonly actor?: IrNoun;
  /** 'becomesAttached' (Siona, CR 701.3): the permanent the subject became attached to. */
  readonly host?: IrNoun;
  readonly args: Readonly<Record<string, IrArg>>;
  /** "whenever you lose a coin flip" (Karplusan Minotaur, CR 705.2): the engine's `winsCoinFlip` with `lost`. */
  readonly lost?: true;
  /** "enters or attacks": one ability, two events (CR 603.2c). */
  readonly alternatives?: readonly IrTrigger[];
  /** 'step': which step or phase the trigger is at the beginning of (stage P18, CR 500.2). */
  /** "each of your main phases" (Frontier Siege): the postcombat main phase too, besides the step. */
  readonly alsoStep?: 'main2';
  readonly step?: 'draw' | 'main1' | 'beginCombat' | 'combatEnd' | 'main2' | 'upkeep' | 'endStep';
  /** 'drawn': the nth card the player draws each turn ("your second card each turn", CR 121.1). */
  readonly nth?: number;
  /** "... draws a card except the first one they draw in each of their draw steps" (CR 504.1): the engine's `drawn` trigger `exceptFirstInDrawStep`. */
  readonly exceptFirstInDrawStep?: true;
  /** "... draws your first card during each of your draw steps" (CR 504.1, Wiretapping): the engine's `drawn` trigger `firstInDrawStep`. */
  readonly firstInDrawStep?: true;
  /** 'becomesUntapped' (The Ninth Doctor, CR 502.3): "during your untap step". */
  readonly untapStep?: true;
  /** 'drawn', 'lifeGained' (Wedding Ring): "who controls an artifact named ~ ... during their turn". */
  readonly actorControlsNamedSelf?: true;
  /** 'exiledBatch' (The War Doctor, CR 406.1): any other card put into exile from anywhere. */
  readonly otherCards?: true;
  /** 'cast': only the first spell of the kind the subject names that the actor casts each turn ("your first instant or sorcery spell each turn", CR 601.2i). */
  readonly firstOfKind?: true;
  /** 'cast': only the nth (2 or more) spell of the kind the subject names that the actor casts each turn ("your fourth noncreature spell each turn", CR 601.2i). */
  readonly nthOfKind?: number;
  /** 'expend': the N of "you expend N" (CR 700.14). */
  readonly expend?: number;
  /** 'classLevel': the level a Class became (CR 716.2). */
  readonly level?: number;
  /** 'cast', 'sacrifice' (the latter only `you`) and 'leavesBatch' (only `you`): only while the active player is an opponent of this ability's controller (`opponent`) or is the controller (`you`, "during your turn"). */
  readonly duringTurn?: 'you' | 'opponent';
  /** 'sacrifice' (Ordeal of Nylea, CR 701.21a, 603.10a): "When you sacrifice this Aura", the permanent with the ability is the one sacrificed: the engine's `permanentSacrificed` with `self`. */
  readonly selfSacrificed?: true;
  /** 'milled' (Glowing One, CR 603.2c): "whenever a player mills a nonland card", once for each card milled that the kind names: the engine's `milled` trigger with `perCard`. */
  readonly perCard?: true;
  /** 'milled' (Mirelurk Queen, CR 603.2c): "whenever one or more nonland cards are milled", the cards every player milled together: the engine's `milled` trigger with `together`. */
  readonly together?: true;
  /** 'enters' (issue 102, River Kelpie, CR 603.6a): "enters from a graveyard", the permanent came from a graveyard. */
  readonly fromGraveyard?: true;
  /** 'dies' (Boneyard Scourge, CR 113.6b): "... dies while this card is in your graveyard", the ability works from the graveyard. */
  readonly whileInGraveyard?: true;
  /** 'enters' with `fromGraveyard`: "enters from your graveyard", the graveyard is the controller's (CR 404.1). */
  readonly yourGraveyard?: true;
  /** 'explores' (CR 701.44a): "explores a land card" / "explores a nonland card", the card the permanent revealed. */
  readonly revealed?: 'land' | 'nonland';
  /** 'attacks' alone (stage P21, CR 506.5): it triggers only when the creature is the only one declared as an attacker. */
  readonly alone?: true;
  /** 'blocks' (Brimaz, CR 509.3b): "blocks a creature", once for each attacking creature the subject blocks; "that creature" of the body is the one blocked. */
  readonly blocksCreature?: true;
  /** 'blocks' with `blocksCreature` (CR 702.9a): "blocks a creature with flying" or "without flying", the creature blocked has or lacks the keyword. */
  readonly blockedKeyword?: { readonly keyword: 'flying'; readonly without: boolean };
  /**
   * 'blocks' with `blocksCreature` (Gorgon Recluse, CR 509.3b): "blocks or becomes blocked by a nonblack creature", the creature blocked is one this noun describes (the engine's
   * `blockedFilter`). Said only as the second event of the trigger whose first event is 'blockedBy' with the same noun, so "that creature" of the body is the other creature of the combat.
   */
  readonly blockedCreature?: IrNoun;
  /** 'becomesTarget' (stage P36, D-178, CR 603.2): "becomes the target of a spell", only a spell triggers it, not an ability. */
  readonly spellOnly?: true;
  /** 'becomesTarget' (Limit Break deck, Professor Hojo, CR 602.2): only an activated ability triggers it. */
  readonly activatedOnly?: true;
  /** 'becomesTarget' (Unsettled Mariner, CR 603.2, 115.1): "you or a permanent you control becomes the target": the controller of the ability as a player triggers it too. */
  readonly orYou?: true;
  /**
   * 'dealsCombatDamage': what the damage went to (stage P18, CR 120.2a); none is "any". 'noncombatDamageDealt' (issue 25, D-333, CR 120.2b): the player
   * damaged, `player` or `opponent` (never a creature). `playerOrPlaneswalker` (D-373): "to a player or planeswalker".
   */
  readonly damaged?:
    | 'player'
    | 'opponent'
    | 'opponents'
    | 'players' // 'combatDamageBatch' "to one or more players" (Contaminant Grafter, CR 603.2c): one trigger for the whole event
    | 'creature'
    | 'playerOrPlaneswalker'
    | 'playerOrBattle' // Furnace Reins: "to a player or battle"
    | 'owner' // The Beast: "to its owner" (CR 108.3)
    | 'you'
    // 'dealsDamage' (Hellish Rebuke, CR 603.2): "deals damage to the player who cast ¤", the player who cast the spell that gave the ability.
    | 'spellCaster'
    // 'playerDealtDamage' (Sower of Discord, CR 607.2d): "damage is dealt to one of the chosen players" of "As ~ enters, choose two players".
    | 'enteredChosenPlayers';
  /** 'endStep' "At the beginning of the monarch's end step" (CR 725.2, 603.2b): the turn of the player who is the monarch; `actor` is `eachPlayer`. */
  readonly monarchTurn?: true;
  /** 'endStep' "At the beginning of enchanted opponent's end step" (Tenuous Truce, CR 303.4m, 603.2b): the turn of the player the Aura is attached to; `actor` is `eachPlayer`. */
  readonly enchantedPlayerTurn?: true;
  /** 'step' "At the beginning of the draw step of enchanted creature's controller" (Righteous Authority, CR 303.4b, 603.2b): the turn of the controller of the permanent the Aura is attached to; `actor` is `eachPlayer`. */
  readonly enchantedControllerTurn?: true;
  /** 'combatDamageBatch' and 'tappedForMana' "... while you're the monarch" (issue 81, CR 725.2): the controller was the monarch as the damage was dealt. */
  readonly whileMonarch?: true;
  /** 'discarded': "another card" (D-374), a card other than the one with the ability. */
  readonly another?: true;
  /** 'dealsCombatDamage' to a player: the player, so that "that player" has an antecedent. */
  readonly recipient?: IrNoun;
  /**
   * 'attacks' at someone (stage P29, D-133, CR 508.1b): "attacks you" (`you`) or "attacks you or a planeswalker you control"
   * (`youOrPlaneswalkers`); left out, an attack at anyone. `defendingYou`: "..., if you're the defending player" (CR 508.5). `yourOpponents`: "attacks one of your opponents" (CR 508.5).
   */
  readonly at?:
    | 'you'
    | 'youOrPlaneswalkers'
    | 'defendingYou'
    | 'opponent'
    | 'opponentOrPlaneswalkers'
    | 'player'
    | 'enchantedPlayer';
  /** 'dealtDamage': "is dealt combat damage" rather than "is dealt damage" (stage P29, D-133). */
  readonly combat?: true;
  /** 'dealtDamage': "is dealt noncombat damage" (CR 120.2b, 603.2). */
  readonly noncombat?: true;
  /** 'dealtDamage': "a source an opponent controls deals damage to ~" (Archfiend of Spite, CR 120.3, 603.2): only a source a player other than the controller of the ability controls. */
  readonly opponentSource?: true;
  /** 'dealtDamage': "is dealt excess damage" (CR 120.10, 603.2): only damage that was more than lethal, its excess being the amount of the event. */
  readonly excess?: true;
  /** 'enters': "enters untapped" (`false`) or "enters tapped" (`true`), how the permanent entered (stage P30, CR 603.6a). */
  readonly entersTapped?: boolean;
  /**
   * 'leavesBattlefield': the zones it went to when the text says them: "dies or is put into exile from the battlefield" is
   * graveyard and exile, "is put into exile from the battlefield" exile alone (stage P30, CR 700.4); "dies or is put into the command zone" is graveyard and command
   * (Reyhan, CR 903.9: a commander leaves the battlefield for the command zone by the owner's choice).
   */
  readonly to?: readonly ('graveyard' | 'exile' | 'command')[];
  /** 'leavesBattlefield', 'leavesBatch': "leave(s) the battlefield without dying" (CR 700.4): to any zone but a graveyard. */
  readonly withoutDying?: true;
  /** 'chapter': the chapter numbers of the symbol, as written ("I, II" is [1, 2]; CR 714.2a, 714.2c). */
  readonly chapters?: readonly number[];
  /** 'state': "there are four or more page counters on ~" (stage P31, CR 603.8), the game state that triggers it. */
  readonly condition?: IrCondition;
  /** 'enters': "enters during the declare attackers step" (stage P31, CR 506.1): the combat step it must enter in. */
  readonly during?:
    | 'beginningOfCombat'
    | 'declareAttackers'
    | 'declareBlockers'
    | 'combatDamage'
    | 'endOfCombat';
  /** 'tappedForMana': "for {C}" (stage P31, CR 106.12): the type of mana the tapped permanent made; left out for "for mana". */
  readonly mana?: string;
  /** 'tappedForMana' "a land's ability causes you to add one or more mana of the chosen color" (Caged Sun, CR 106.12, 607.2d): the mana made includes the color the source chose. */
  readonly chosenColor?: true;
  /**
   * 'combatDamageBatch': "two or more ..." (stage P31, CR 603.2c): the fewest sources; left out for "one or more". 'attackBatch' (stage
   * P33, D-150, CR 508.1): the fewest attackers declared that match `subject` (all of them when it is left out). 'playsCard' (Death Toll deck, group D, CR 205.2a): the fewest card
   * types the card played has ("a card with two or more card types").
   */
  readonly atLeast?: number;
  /** 'attackBatch' "Whenever you attack with exactly two creatures" (Love on the Battlefield, CR 508.1, 603.2c): the creatures declared that match are exactly `atLeast`, no more and no fewer. */
  readonly exactly?: true;
  /** 'enters' (Faldorn, CR 603.6a): "enters from exile", the permanent came from exile. 'playsCard' (Urianger Augurelt, CR 305.1, 601.2a): "you play a land from exile or cast a spell from exile", only a card played or cast from exile. */
  readonly fromExile?: true;
  /** 'enters' (The Lost and the Damned, CR 603.6a): "enters from anywhere other than your hand", the permanent did not come from the hand of the controller of the ability. */
  readonly notFromYourHand?: true;
  /** 'enters' (Thousand-Faced Shadow, CR 603.6a): "enters from your hand", the permanent came from the hand of the controller of the ability. */
  readonly fromYourHand?: true;
  /** 'enters' (Infinite Reflection, CR 303.4, 603.6a): "~ enters attached to a creature"; "that creature" is the one it entered attached to. */
  readonly attachedToCreature?: true;
  /** 'playsCard' (Shanid, Sleepers' Scourge, CR 205.4a): "you play a legendary land or cast a legendary spell", only a card that is legendary as it is played or cast. */
  readonly legendary?: true;
  /**
   * 'tappedForMana' "Whenever enchanted land is tapped for mana" (CR 106.12, 605.1b, 303.4): the permanent the Aura is attached to (the `subject` says its kind) is tapped for mana by whoever
   * controls it, and the mana is theirs: the engine's `tappedForMana` with `by: 'tapper'` and `hostOfSource`.
   */
  readonly enchantedTapped?: true;
  /** "a land with the same name as the exiled card is tapped for mana" (Extraplanar Lens, CR 607.2a): whoever taps it, for the lands named like the card the permanent exiled. */
  readonly linkedNameTapped?: true;
  /** "A basic land is tapped for mana of the chosen color" (Gauntlet of Power): whoever taps it gets the mana. */
  readonly anyTapper?: true;
  /**
   * 'tapsForMana' "Whenever fortified land is tapped for mana" (C.A.M.P., CR 106.12, 603.2): the permanent the Fortification is attached to (the `subject` says its kind) is tapped for mana by
   * whoever controls it: the engine's `tapsForMana` of any player with `hostOfSource`.
   */
  readonly fortifiedTapped?: true;
  /** 'attackBatch' "Whenever enchanted player is attacked" (issue 160, D-629, CR 303.4m, 508.1b): the player the Aura enchants was declared as attacked. */
  readonly attackedEnchantedPlayer?: true;
  /** 'attackBatch' "When you attack enchanted opponent or a planeswalker they control" (Tenuous Truce, CR 303.4m, 508.1b, 508.6): that player or one of their planeswalkers was declared as attacked. */
  readonly attackedEnchantedPlayerOrPlaneswalkers?: true;
  /** 'attackBatch' "when they attack you" after "enchanted opponent" (Tenuous Truce, CR 303.4m, 508.1): the player the Aura enchants declared the attackers. */
  readonly byEnchantedPlayer?: true;
  /** 'attackBatch' "Whenever an opponent attacks you" (CR 508.1b): the controller of the ability was declared as attacked as a player. */
  readonly attackedYou?: true;
  /** 'attackBatch' "Whenever an opponent attacks you and/or one or more planeswalkers you control" (Cunning Rhetoric, CR 508.1b, 508.6): the controller of the ability or a planeswalker they control was declared as attacked. */
  readonly attackedYouOrPlaneswalkers?: true;
  /** 'attackBatch' "Whenever an opponent attacks one or more planeswalkers you control" (Mila, Crafty Companion, CR 508.1b, 508.6, unchecked): a planeswalker of the controller was declared as attacked. */
  readonly attackedPlaneswalkers?: true;
  /** 'attackBatch' "Whenever you attack the player who has the initiative" (Loot Dispute, CR 726.1, 508.1b): the player who has the initiative was declared as attacked as a player. */
  readonly attackedInitiativeHolder?: true;
  /** 'attackBatch' "Whenever an opponent attacks another one of your opponents" (Karazikar, CR 508.1b, 508.6): an opponent of the controller other than the attacker was declared as attacked as a player. */
  readonly attackedOtherOpponent?: true;
  /** 'playerAttacksOpponent' "Whenever a player attacks one or more of your opponents" (Jolene, CR 508.1b, 603.2c): once for the declaration, whichever opponents of the controller it attacks. */
  readonly oneOrMore?: true;
  /** 'exerted' "If ~ hasn't been exerted this turn, you may exert it as it attacks" (Combat Celebrant, CR 701.43b): the exert is offered only to a creature not yet exerted this turn. */
  readonly unlessExertedThisTurn?: true;
  /** 'attackBatch' "Whenever ~ and at least two other creatures attack" (Frontline Medic, CR 508.1): the permanent with the ability is one of the attackers counted. */
  readonly includesSource?: true;
  /** 'attackBatch' "Whenever equipped creature and at least one other creature attack" (Glimmer Lens, CR 508.1, 301.5a): the creature the permanent with the ability is attached to is one of the attackers counted. */
  readonly includesEquipped?: true;
  /** 'attackBatch' "Whenever one or more creatures attack one of your opponents or a planeswalker they control" (Frontier Warmonger, CR 508.1b, 506.3): only those creatures count. */
  readonly attackingYourOpponents?: true;
  /**
   * 'lifeGained' and 'lifeLost': "for the first time each turn" (stage P33, D-150, CR 119.9): only the first gain of the player in the turn. Stage P34 (D-152,
   * CR 508.1, 500.8): 'attacks' "for the first time each turn", only the first time the creature was declared as an attacker this turn. 'dealtDamage' "is dealt damage for the first time
   * each turn" (Hercules, Olympian Hero; CR 120.3, 603.2): only the first damage the permanent is dealt in the turn. 'becomesTarget' "for the first time each turn" (CR 603.2, 115.1): the
   * first time the permanent is targeted in the turn by the spells and abilities the trigger names, which the engine's `oncePerTurn` of the ability says.
   */
  readonly firstEachTurn?: true;
  /** 'lifeLost' "for the first time during each of their turns" (Valgavoth; CR 119.3, 603.2): only a loss in a turn of the player who lost the life; with `firstEachTurn`. */
  readonly duringTheirTurn?: true;
  /**
   * 'countersRemoved' "Whenever you remove a time counter from this card while it's exiled" (Watcher of Hours, CR 122.1, 702.62a): the player removes a counter of the kind `counter` from the
   * card with the ability while it is in exile; the card is the subject (`~`).
   */
  readonly whileExiled?: true;
  /** 'countersRemoved' with `whileExiled`, "a time counter is removed from this card" (Aeon Chronicler): whoever removes it. */
  readonly byAnyone?: true;
  /** 'playsCard' (Burgeoning, CR 305.1): "plays a land", only a land play. */
  readonly landsOnly?: true;
  /** 'playsCard' with `landsOnly` ("you play another land"): the permanent itself does not count. */
  readonly other?: true;
  /**
   * 'countersAdded': the kind of counter ("+1/+1", "page"), none for "counters" of any kind (stage P33, D-150, CR 122.6); `by` is who put
   * them: `you` ("Whenever you put one or more +1/+1 counters on ~") or `any` ("Whenever one or more +1/+1 counters are put on ~").
   * 'noncombatDamageDealt' (issue 25, D-333): whose source dealt the damage, `you` ("a source you control") or `any` ("a source").
   */
  readonly counter?: string;
  readonly by?: 'you' | 'opponent' | 'any';
  /** 'noncombatDamageDealt' (Dragonborn Champion): damage of any kind, combat too, of at least `damageAtLeast` from one source in one event. */
  readonly anyDamage?: true;
  readonly damageAtLeast?: number;
  /**
   * 'sourceDealsDamage' (Ghyrson Starn, The Red Terror, CR 120.2, 603.2c): "a red source you control deals damage ..." (`sourceColor` the color word, "another source" is `another`,
   * "exactly 1 damage" is `damageExactly`; "to one or more permanents and/or players" is `batch`).
   */
  readonly sourceColor?: string;
  readonly damageExactly?: number;
  /** 'countersAdded' "an opponent puts one or more counters on a creature they control" (Bold Plagiarist, CR 122.6, 109.4): the creature is controlled by the player who put them. */
  readonly byControls?: true;
  /** 'countersAdded' "the twelfth hour counter is put on ~" (Midnight Clock, issue 121): the number of counters of the kind the putting reaches. */
  readonly reaches?: number;
  /** 'countersAdded' "a -1/-1 counter is put on a creature" (Flourishing Defenses, CR 122.6): the singular wording, once for each counter put on. */
  readonly perCounter?: true;
  /**
   * 'attacks' "while you don't control another Dinosaur" (stage P32, D-147, CR 603.2): a condition that is part of the event itself,
   * read once as it happens (not an intervening "if", CR 603.4, which is read again as the ability resolves).
   */
  readonly whileCondition?: IrCondition;
  /**
   * 'becomesTapped' (Hylda deck group 1, D-510, CR 603.2c): "Whenever you tap one or more untapped creatures your opponents control": one trigger for the permanents
   * tapped together, whatever their number. The player who taps is the `actor` ("you tap"). 'lifeLost' "Whenever one or more opponents lose life" (CR 603.2c, 119.3): one
   * trigger for the simultaneous losses of several players; the `actor` is "each opponent". 'countersAdded' "Whenever you put one or more +1/+1 counters on one or more other
   * Heroes you control" (Invisible Woman, Sue Storm; CR 603.2c): one trigger for the counters one run of events put on any number of the permanents.
   */
  readonly batch?: true;
  /** 'putIntoGraveyard' (Death Toll deck group B, CR 603.2): "from your library" (the cards came from the library), not "from anywhere". */
  readonly fromLibrary?: true;
  /** 'putIntoGraveyard' "from your hand or library" (Desert Warfare, CR 603.2): the card came from the hand (discarded) or the library (milled), and from no other zone. */
  readonly fromHandOrLibrary?: true;
  /**
   * 'putIntoGraveyard' "a creature card is put into a graveyard from anywhere other than the battlefield" (CR 603.2, 700.4): the graveyard of any player, and any zone but the
   * battlefield.
   */
  readonly fromNotBattlefield?: true;
  /** 'putIntoGraveyard' with `fromNotBattlefield`, "put into your graveyard from anywhere other than the battlefield" (Disa the Restless, CR 603.2, 404.1): only the graveyard of the controller of the ability. */
  readonly ownGraveyard?: true;
  /** 'putIntoGraveyard' "a card is put into an opponent's graveyard from anywhere" (CR 603.2, 404.1): the graveyard of a player other than the controller of the ability. */
  readonly opponentGraveyard?: true;
  /** 'putIntoGraveyard' "a land card is put into a graveyard from anywhere" (Centaur Vinecrasher, CR 603.2, 404.1): the graveyard of any player, from any zone (the battlefield too). */
  readonly anyGraveyard?: true;
  /** 'leftGraveyard' "a creature card leaves your graveyard" (CR 603.2, 400.7): once for each card, not one trigger for the cards that leave together. */
  readonly each?: true;
  /** 'attackBatch' "Whenever one or more Demons you control attack a player" (Death Toll deck group B, CR 508.1b, 508.6): once for each player attacked as a player, with the creatures that attack them. */
  readonly eachAttackedPlayer?: true;
  /** 'attackBatch' "Whenever one or more Dragons you control attack an opponent" (Firkraag, CR 508.1b, 508.6): once for each opponent attacked, "that player" being that opponent. */
  readonly eachAttackedOpponent?: true;
  /** 'attackBatch' "Whenever one or more Devils you control attack one or more players" (Zurzoth, Chaos Rider, CR 508.1b, 508.6): once for the declaration, counting the creatures that attack a player; "those players" are the players attacked. */
  readonly attackedPlayers?: true;
  /** 'attackBatch' "Whenever you attack with creatures with total power 6 or greater" (Ugin's Mastery, CR 508.1, 208.1): the creatures declared must have this much power together. */
  readonly totalPowerAtLeast?: number;
}

export interface IrRestriction extends IrNode {
  readonly kind: 'restriction';
  /** Activate only as a sorcery. */
  /** `instant`: "Activate only as an instant.", read for a mana ability only (CR 605.3a). */
  readonly timing?: 'sorcery' | 'instant';
  /** Activate only once each turn. */
  readonly perTurn?: number;
  /** "Activate only once." (Stalking Leonin): once in the life of the object. */
  readonly once?: true;
  /** "Activate only if ~ is on the battlefield or in your graveyard." (Skyblade's Boon, CR 113.6b): the ability also works from its owner's graveyard. */
  readonly alsoInGraveyard?: true;
  /** "Only your opponents may activate this ability." (CR 602.2): who may activate it. `attackedPlayer`: "Only the player ~ is attacking may activate this ability." (Capricopian). `anyPlayer`: "Any player may activate this ability." (Xantcha). */
  readonly activator?: 'opponents' | 'attackedPlayer' | 'anyPlayer';
  /** "... and only during the declare attackers step." (Capricopian, CR 602.5b, 506.1): the step of the combat phase the ability can be activated in. */
  readonly duringStep?: 'declareAttackers';
  /** "X can't be 0." (Lair of the Hydra, CR 107.3a, 602.2b): the X announced for the activation is at least 1. */
  readonly xNotZero?: true;
  /** "Activate only if you control a Swamp." (stage P14, CR 602.5b): the test, read like any other. */
  readonly condition?: IrCondition;
  /**
   * "This ability costs {4} less to activate if an opponent controls four or more nonbasic lands." (stage P30, CR 601.2f,
   * 602.2b): `amount` generic mana less when the condition holds as the ability is activated.
   */
  readonly costReduction?: { readonly amount: IrAmount; readonly condition: IrCondition };
  /**
   * "This ability costs {1} less to activate for each other artifact you control." (stage P31, CR 601.2f, 602.2b): generic mana less by
   * an amount that reads the game as the ability is activated (a count, or a multiple of one for "{2} less for each").
   */
  readonly costReducedBy?: IrAmount;
  /**
   * "This ability costs {1} more to activate for each card in your hand." (Loreseeker's Stone, CR 601.2f, 602.2b): generic mana more by an
   * amount that reads the game as the ability is activated.
   */
  readonly costIncreasedBy?: IrAmount;
}

/** What a static ability or a `restrict` clause says its subject can't or must do (D-094). */
export type IrRestrictionKind =
  | 'cantBlock'
  // "Enchanted creature can't attack or block" (Danitha deck, D-407, CR 508.1a): only of the permanent an Aura or Equipment is attached to.
  | 'cantAttack'
  | 'cantBeBlocked'
  | 'attacksEachCombat'
  // "~ attacks an opponent with the most life among your opponents each combat if able" (Galactus, CR 508.1d): only of `~` itself, behind "unless".
  | 'attacksOpponentWithMostLife'
  | 'doesntUntap'
  // "Enchanted creature's ... its activated abilities can't be activated" (Arrest, CR 602.5, 605.1a): only of the permanent an Aura is attached to.
  | 'cantActivateAbilities'
  // "... can't be activated unless they're mana abilities" (Faith's Fetters, CR 605.1a).
  | 'cantActivateNonManaAbilities'
  | 'cantBeCountered'
  // "This spell can't be copied" (Display of Power): the spell's own ability, like cantBeCountered.
  | 'cantBeCopied'
  // "can't be blocked by more than one creature" (stage P29, D-133, CR 509.1b)
  | 'cantBeBlockedByMoreThanOne'
  // "~ can't be attacked" (The Aetherspark): only of `~` itself.
  | 'cantBeAttacked'
  // "~ can't be blocked except by three or more creatures" (Hosts of Mordor deck, CR 509.1b): like menace, with three blockers.
  | 'cantBeBlockedExceptByThreeOrMore'
  // "~ can't be blocked except by six or more creatures" (Hexmark Destroyer, CR 509.1b).
  | 'cantBeBlockedExceptBySixOrMore'
  // "~ can't be blocked unless all creatures defending player controls block it" (Tromokratis, CR 509.1b).
  | 'cantBeBlockedUnlessAllDefenderCreaturesBlock'
  | 'cantBeBlockedUnlessAttackingOwner'
  | 'mustBeBlocked'
  // "~ must be blocked by exactly one creature if able" (Nacatl War-Pride, CR 509.1c): only of `~` itself.
  | 'mustBeBlockedByExactlyOne'
  // "All creatures able to block ~ do so." (Treeshaker Chimera, CR 509.1c): only of `~` itself.
  | 'mustBeBlockedByAll'
  | 'mustBlock'
  // "Enchanted creature ... is goaded" (issue 201, CR 701.15): only of the permanent an Aura or Equipment is attached to.
  | 'goaded'
  // "~ can block only creatures with flying" (Prismari deck group 2, D-648, CR 509.1b): only of `~` itself.
  | 'canBlockOnlyFlying'
  // "~ can't attack its owner or planeswalkers its owner controls" (Xantcha, Sleeper Agent, CR 508.1a, 506.3): only of `~` itself.
  | 'cantAttackOwner'
  // "~ can't attack a player it has already attacked this turn" (Ahoy Mateys deck, group 6, CR 508.1a, 508.6): only of `~` itself.
  | 'cantAttackPlayersAlreadyAttacked'
  // "~ can't attack alone" and "~ can't block alone" (Mogg Flunkies, CR 506.5, 508.1a, 509.1a): only of `~` itself.
  | 'cantAttackAlone'
  | 'cantBlockAlone'
  // "Creatures you control can attack as though they didn't have defender" (CR 609.4, 702.3b): a static ability of a group or of `~`, and "target creature can attack this turn as though it didn't have defender".
  | 'canAttackAsThoughNoDefender'
  // "~ can attack players who attacked you during their last turn as though it didn't have defender" (CR 609.4, 702.3b): only of `~` itself.
  | 'canAttackAsThoughNoDefenderVsLastTurnAttackers'
  // "Each creature you control assigns combat damage equal to its toughness rather than its power" (CR 510.1a, 609.4), and the same until end of turn for a target.
  | 'assignsDamageByToughness'
  // "~ assigns no combat damage this turn" (Ophidian, CR 510.1a): until end of turn, of `~` itself.
  | 'assignsNoCombatDamage'
  // "For each creature you control with no abilities, you may have that creature assign its combat damage as though it weren't blocked" (Ruxa, Patient Professor, CR 510.1b, 510.1c): a static ability of a group.
  | 'mayAssignDamageAsUnblocked'
  // "Each creature you control can block an additional creature each combat" (Brave the Sands, CR 509.1a): a static ability of `~` or a group; "two additional creatures" is two of them.
  | 'canBlockAdditionalCreature'
  // "~ can block any number of creatures" (CR 509.1a).
  | 'canBlockAnyNumberOfCreatures';

export type IrStaticEffect =
  // "its name and creature type are the last chosen name and creature type" (Psychic Paper, CR 612.8, 607.2d).
  | { readonly kind: 'chosenNameAndType' }
  | { readonly kind: 'pt'; readonly power: number; readonly toughness: number }
  /**
   * "gets +1/+1 for each artifact you control", "get -1/-1 for each ..." (stage P20, D-115, CR 611.3a):
   * the numbers are the change for each object counted (a step of 0 leaves that stat alone), `count`
   * what is counted (`amount.for-each`).
   */
  | {
      readonly kind: 'ptCount';
      readonly power: number;
      readonly toughness: number;
      readonly count: IrAmount;
    }
  /**
   * "Each creature you control gets +1/+0 for each time it has attacked this turn" (stage P41, D-188, CR 508.1, 611.3a): +1 to each stat whose flag is
   * set, for each time the creature the effect affects was declared as an attacker this turn (the engine's `timesAttacked`).
   */
  | { readonly kind: 'ptTimesAttacked'; readonly power: boolean; readonly toughness: boolean }
  /**
   * "Each creature gets +1/+1 for each other creature on the battlefield that shares at least one creature type with it" (Coat of Arms, CR 205.3m, 613.4c): +1 to each stat whose flag is
   * set, for each other creature that has a creature type the creature the effect affects has (the engine's `sharedCreatureTypes`).
   */
  | { readonly kind: 'ptSharedCreatureTypes'; readonly power: boolean; readonly toughness: boolean }
  /**
   * "Each other multicolored creature you control gets +1/+1 for each of its colors" (Knight of New Alara, CR 105.2, 613.4c): +1 to each stat whose flag is set, for each color the
   * creature the effect affects has (the engine's `colorsOfAffected`).
   */
  | { readonly kind: 'ptColorsOfAffected'; readonly power: boolean; readonly toughness: boolean }
  /** "+1/+1 for each other creature you control with the same name as that creature" (Mirror Box, CR 201.2). */
  | { readonly kind: 'ptSameNameAsAffected' }
  /**
   * "Each creature you control gets +1/+1 for each +1/+1 counter on it." (Clamavus, CR 122.1, 613.4c): +1 to each stat whose flag is set, for each counter of the kind `counter` (any kind when
   * left out) on the creature the effect affects, each its own (the engine's `countersOnAffected`).
   */
  | {
      readonly kind: 'ptCountersOnAffected';
      readonly power: boolean;
      readonly toughness: boolean;
      readonly counter?: string;
      /** Toxrill: "gets -1/-1 for each slime counter on it": each counter takes 1 away. */
      readonly negative?: boolean;
    }
  /** "+2/+0 for each Equipment attached to it" (Bruenor Battlehammer, CR 301.5): `power` and `toughness` per attached permanent of the subtype (the engine's `attachedToAffected`). */
  | {
      readonly kind: 'ptAttachedToAffected';
      readonly power: number;
      readonly toughness: number;
      readonly subtype: 'Equipment' | 'Aura';
    }
  /**
   * "~'s power and toughness are each equal to the number of cards in your hand", "~'s power is equal to
   * ..." (stage P20, CR 604.3, 208.2a): a characteristic-defining ability; `stats` is what the text
   * defines and `count` the number it is equal to (`amount.number-of`).
   */
  | {
      readonly kind: 'definesPt';
      /** Ms. Marvel, Kamala Khan: "~'s base power is equal to ..." (CR 613.4b): said of the base value, which only an ability a resolving effect gives may say (layer 7b); a card's own is not read. */
      readonly base?: true;
      readonly stats: 'both' | 'power' | 'toughness';
      readonly count: IrAmount;
      /** Lhurgoyf: "... and its toughness is equal to that number plus 1": the whole number the toughness adds to the same count (stats is then 'power'). */
      readonly toughnessPlus?: number;
    }
  | { readonly kind: 'grantKeyword'; readonly keyword: string; readonly params?: readonly IrArg[] }
  // Colossus Hammer (CR 613.1f): "loses flying": a keyword without parameters the subject no longer has (the engine's `loseKeyword`).
  // Fear of Sleep Paralysis (CR 122.1d): "Stun counters can't be removed from permanents your opponents control": the subject is the group of permanents (the engine's `cantRemoveCounters`).
  | { readonly kind: 'cantRemoveCounters'; readonly counter: string }
  // Archetype of Imagination: `cantHave` is "and can't have or gain" the same keyword (it also stops later effects from giving it).
  | { readonly kind: 'loseKeyword'; readonly keyword: string; readonly cantHave?: true }
  // Puresteel Paladin (CR 702.6a): "have equip {0}": the Equip ability a group of Equipment is given, with a plain mana cost (the engine's `grantKeyword` of `equip`).
  | { readonly kind: 'grantEquip'; readonly cost: IrCost }
  // Kotori, Pilot Prodigy (CR 702.122a, 613.1f): "have crew 2": the Crew ability a group of Vehicles is given (the engine's `grantKeyword` of `crew`).
  | { readonly kind: 'grantCrew'; readonly power: number }
  // Hexing Squelcher (CR 702.21a, 613.1f): `have "Ward—Pay 2 life."`: the ward keyword a group is given, with its cost (the engine's `grantKeyword` of `ward`).
  | { readonly kind: 'grantWard'; readonly cost: readonly IrCost[] }
  // Umbra Mystic (CR 702.89a, 613.1f): "Auras attached to permanents you control have umbra armor": the engine's `grantAbility` of the replacement `umbraArmor` to a group of Auras.
  | { readonly kind: 'grantUmbraArmor' }
  /**
   * `has protection from red and from blue` (stage P70, D-259, CR 702.16): protection from the colors the statement names (`colors`, color words as
   * written, lowercase) or, when `commanderIdentity` is set, "each color that's not in your commander's color identity" (CR 903.4, 903.4f). One of the two.
   */
  | {
      readonly kind: 'grantProtection';
      readonly colors?: readonly string[];
      /** "protection from black. This effect doesn't remove ~." (Black Ward, CR 702.16d): the colors named, and the source stays attached. */
      readonly colorsExceptSource?: true;
      readonly commanderIdentity?: true;
      /** "protection from creatures" (Danitha deck group 1b, D-402, CR 702.16a, 205.2a): the card types named, as the engine's card type words (`creature`). */
      readonly cardTypes?: readonly string[];
      /** "protection from Dogs" (Feline Sovereign, CR 702.16a, 205.3m): the creature types named, singular, as the engine's creature type words. */
      readonly subtypes?: readonly string[];
      /** "protection from the chosen card type" (Hashaton deck group 6, D-376, CR 702.16a): the card type the source of the ability chose as it entered. */
      readonly chosenCardType?: true;
      /** "protection from creatures of the chosen type" (Riders of Gavony, CR 702.16a, 607.2d): the creature type the source of the ability chose as it entered. */
      readonly chosenCreatureType?: true;
      /** "protection from the chosen color" (Flickering Ward, D-652, CR 702.16a): the color the source chose as it entered; `exceptSource`: "This effect doesn't remove ~." */
      readonly chosenColor?: true;
      readonly exceptSource?: true;
      /** "This effect doesn't remove Auras and Equipment you control that are already attached to it." (Benevolent Blessing, issue 1129, CR 702.16c, 702.16d). */
      readonly keepsAttachedYouControl?: true;
      /** "protection from the chosen player" (True-Name Nemesis, CR 702.16k, 607.2d): the player the source chose as it entered. */
      readonly chosenPlayer?: true;
      /** "protection from everything" (Vexilus Praetor, CR 702.16j): protection from each object. */
      readonly everything?: true;
    }
  /** `has "{T}: Add {G}."` (stage P14): a quoted mana ability, read as an activated ability. */
  | { readonly kind: 'grantAbility'; readonly ability: IrQuotedAbility }
  /**
   * `has "Sacrifice ~: Draw a card."`: a quoted ability that is not a mana ability is recognised as
   * granted but its text is not read (stage P3), and lowering never runs it.
   */
  | { readonly kind: 'grantQuoted'; readonly text: string }
  /**
   * "can't block", "can't be blocked", "attacks each combat if able", "doesn't untap during ...",
   * "can't be countered" (stage P12): the subject has the restriction while the ability applies.
   */
  | { readonly kind: 'restriction'; readonly restriction: IrRestrictionKind }
  // D-647 (CR 508.1a): "Inklings can't attack you or planeswalkers you control": the creatures the subject names cannot be declared attacking the controller or their planeswalkers
  // Riders of Rohan deck, group E (CR 508.1a): "Enchanted creature can't attack you.": the players only, no planeswalkers (`playersOnly`).
  | { readonly kind: 'cantAttackYou'; readonly playersOnly?: true }
  // Fealty to the Realm (CR 613.1b, 725.1): "The monarch controls enchanted creature.": the engine's `controlAttached` by the monarch.
  | { readonly kind: 'controlByMonarch' }
  // Control Magic (CR 613.1b, 303.4e): "You control enchanted creature.": the engine's `controlAttached` by the controller of the Aura.
  | { readonly kind: 'controlByYou' }
  | { readonly kind: 'noMaxHandSize' }
  /** "Your maximum hand size is twenty." (Twenty-Toed Toad, CR 402.2, 613.11): the engine's `maximumHandSize` of the controller. */
  | { readonly kind: 'maxHandSize'; readonly size: number }
  /** "Each opponent's maximum hand size is reduced by seven." (CR 402.2, 613.11): the engine's `opponentsMaximumHandSizeReduced`. */
  | { readonly kind: 'opponentsMaxHandSizeReduced'; readonly amount: number }
  /** "Your maximum hand size is reduced by three." (Thought Eater, CR 402.2, 613.11): the engine's `maximumHandSizeReduced`. */
  | { readonly kind: 'maxHandSizeReduced'; readonly amount: number }
  /** "Your devotion to each color and each combination of colors is increased by one." (Altar of the Pantheon, CR 700.5): the engine's `devotionBonus` of the controller. */
  | { readonly kind: 'devotionBonus'; readonly amount: number }
  /** "If this card is in your opening hand, you may begin the game with it on the battlefield." (CR 103.6): the engine's `beginGameOnBattlefield` of the card itself. */
  | {
      readonly kind: 'beginGameOnBattlefield';
      /** "and you're not the starting player". */
      readonly notStartingPlayer?: true;
      /** "with a luck counter on it". */
      readonly counter?: string;
      /** "If you do, exile a card from your hand." */
      readonly exileFromHand?: true;
    }
  /**
   * "As long as ~ isn't on the battlefield, it's a 1/1 Insect creature in addition to its other types." (Death Toll deck, group C, Grist, the Hunger Tide; CR 604.3): the engine's
   * `creatureOffBattlefield` of the card itself. `subtypes` are the creature types as written (capitalised).
   */
  | {
      readonly kind: 'creatureOffBattlefield';
      readonly power: number;
      readonly toughness: number;
      readonly subtypes: readonly string[];
    }
  /** "~ is the chosen type in addition to its other types." (stage P15, D-100, CR 205.1b, 613.1d). */
  | { readonly kind: 'chosenType'; readonly ofLandType?: true }
  /**
   * "~ costs {1} less to cast for each creature on the battlefield", "Artifact spells you cast cost
   * {1} less to cast" (stage P13, CR 118.7, 601.2f): `amount` generic mana less. The statement's
   * subject is `~` (the spell itself) or the spells described (`det` `each`, `controller` you).
   */
  | {
      readonly kind: 'costReduction';
      readonly amount: IrAmount;
      /**
       * "cost {W}{U}{B}{R}{G} less to cast. This effect reduces only the amount of colored mana you pay." (Morophon, the Boundless, issue 115, CR 118.7): the colors taken
       * off, one mana each, colored mana only; `amount` is then 0. The engine's `colorCostReduction`.
       */
      readonly colors?: readonly ('W' | 'U' | 'B' | 'R' | 'G')[];
      /**
       * "As an additional cost to cast blue permanent spells, you may pay 2 life. Those spells cost {U} less to cast if you paid life this way." (the Defiler cycle, CR 118.8, 601.2b,
       * 601.2f): the life of the optional additional cost; `colors` come off only the spells it was paid for. Only with `colors`. The engine's `payLifeColorReduction`.
       */
      readonly payLife?: number;
      readonly inCommandZone?: true;
      /** "~ costs {X} less to cast this way" (Visions of Glory, CR 702.34a): the reduction is for the flashback cost only. */
      readonly thisWay?: 'flashback';
      /** "costs {1} less to cast for each of the chosen colors it is" (Seal of the Guildpact, CR 105.2, 601.2f, 607.2d): `amount` once for each color the permanent's controller chose that the spell has. The engine's `perChosenColor`. */
      readonly perChosenColor?: true;
    }
  /** D-149 (CR 601.2f): "Spells your opponents cast that target ~ cost {2} more to cast.": the engine's `costIncrease`, generic mana only. */
  // Terror of the Peaks: "cost an additional 3 life to cast" (`life`: the amount is life, not generic mana).
  | {
      readonly kind: 'costIncrease';
      /** "... spells your opponents cast from graveyards or from exile ..." (Aven Interrupter): only a spell cast from a graveyard or from exile is taxed. */
      readonly fromGraveyardOrExile?: true;
      readonly amount: number;
      readonly life?: true;
      /** "except during its controller's turn" (Defense Grid). */
      readonly exceptOnCastersTurn?: true;
    }
  /** Kopala, Warden of Waves (CR 601.2f, 602.2b): "Abilities your opponents activate that target a Merfolk you control cost {2} more to activate.": the engine's `abilityCostIncrease`; `targeting` is the permanent the activation targets (the filter of its kind, with `controller: 'you'`). */
  | { readonly kind: 'abilityCostIncrease'; readonly amount: number; readonly targeting: IrFilter }
  /** Tithe Taker (CR 601.2f, 602.2b): "During your turn, spells your opponents cast cost {1} more to cast and abilities your opponents activate cost {1} more to activate unless they're mana abilities.": the engine's `costIncrease` and `abilityCostIncrease` of every activated ability, both only during the turn of the controller. */
  | { readonly kind: 'duringYourTurnTax'; readonly amount: number }
  // "Equip abilities you activate that target enchanted creature cost {3} less to activate." (D-428, CR 601.2f, 602.2b, 702.6a): the generic mana taken off
  // Helitrooper: "that target ~" (`targetsSelf`): the creature with the ability, not the permanent an Aura enchants.
  | {
      readonly kind: 'abilityCostReduction';
      readonly amount: number;
      readonly targetsSelf?: true;
      /** Fighter Class: every Equip ability, no target named. */
      readonly all?: true;
    }
  // "Boast abilities you activate cost {1} less to activate for each Dragon you control." (Draconic Destruction deck, group 4, Dragonkin Berserker, CR 702.142a, 601.2f, 602.2b): the amount of generic mana taken off.
  | { readonly kind: 'boastAbilityCostReduction'; readonly amount: IrAmount }
  /** "Cycling abilities you activate cost {1} less to activate." (Fluctuator, CR 702.29a, 601.2f, 602.2b): the generic mana taken off a cycling cost; the engine's `abilityCostReduction` of `cycling`. */
  | { readonly kind: 'cyclingAbilityCostReduction'; readonly amount: number }
  /** "Ninjutsu abilities you activate cost {1} less to activate." (Silver-Fur Master, CR 702.49a, 601.2f, 602.2b): the engine's `abilityCostReduction` of `ninjutsu`. */
  | { readonly kind: 'ninjutsuAbilityCostReduction'; readonly amount: number }
  // "Unlock costs you pay cost {1} less." (Inquisitive Glimmer, CR 709.5e, 601.2f).
  | { readonly kind: 'unlockCostReduction'; readonly amount: number }
  /** "You may pay {1} rather than pay the cycling cost of the first card you cycle each turn." (Gavi, Nest Warden), "you may pay {0} rather than pay cycling costs" (New Perspectives; CR 702.29a, 118.9): the engine's `cyclingCostReplacement`. */
  | {
      readonly kind: 'cyclingCostReplacement';
      readonly cost: readonly string[];
      readonly firstEachTurn?: true;
    }
  // "The first activated ability you activate during your turn that targets a creature you control costs {2} less to activate." (Limit Break deck, Professor Hojo, CR 601.2f, 602.2b)
  | { readonly kind: 'firstTargetingAbilityCostReduction'; readonly amount: number }
  /** "As an additional cost to cast creature spells, you may pay any amount of mana. If you do, that creature enters with that many additional +1/+1 counters on it." (Chorus of the Conclave, CR 118.8): the statement's subject is the spells; the engine's `payAnyManaForCounters`. */
  | { readonly kind: 'payAnyManaForCounters' }
  /** "Plotting cards from your hand costs {2} less." (Doc Aurlock, Grizzled Genius, CR 702.170a): the engine's `plotCostReduction`, generic mana only. */
  | { readonly kind: 'plotCostReduction'; readonly amount: number }
  /** "The top card of your library has plot. The plot cost is equal to its mana cost." and "You may plot nonland cards from the top of your library." (Fblthp, Lost on the Range, CR 702.170a, 702.170f). */
  | { readonly kind: 'topCardHasPlotOfManaCost' }
  | { readonly kind: 'plotFromTopOfLibrary' }
  /** "The first card you foretell each turn costs {0} to foretell." (Ranar the Ever-Watchful, CR 702.143a, 116.2h): the engine's `firstForetellFree`. */
  | { readonly kind: 'firstForetellFree' }
  /** "Foretelling cards from your hand costs {1} less and can be done on any player's turn." (Cosmos Charger, CR 702.143a, 118.7a): the engine's `foretellActionBoost`. */
  | { readonly kind: 'foretellActionBoost'; readonly amount: number }
  // "Strive — ~ costs {2}{R} more to cast for each target beyond the first." (Prismari deck, group 1, D-641, CR 601.2f): the mana symbols added once for each target beyond the first.
  | { readonly kind: 'costPerExtraTarget'; readonly cost: readonly string[] }
  // "Activated abilities of creature cards in your graveyard cost {1} less to activate." (Gisa deck, group 4, D-461, CR 601.2f, 118.7, 113.6b): the generic mana taken off
  // the abilities of the cards of these card types in the graveyard of the controller
  | {
      readonly kind: 'graveyardAbilityCostReduction';
      readonly amount: number;
      /** No card type: the abilities of every card of the graveyard (Convergence of Dominion). */
      readonly types: readonly string[];
      /** "This effect can't reduce the mana in that ability's activation cost to less than one mana": the mana left in the cost. */
      readonly minTotal?: number;
    }
  // "Activated abilities of Foods you control cost {1} less to activate." (Food and Fellowship deck, group B, CR 601.2f, 602.2b, 118.7): the generic mana taken off the
  // abilities of the permanents `objects` names (a plural noun with no determiner), whoever activates them.
  | {
      readonly kind: 'permanentAbilityCostReduction';
      readonly amount: number;
      readonly objects: IrNoun;
      /** "The first activated ability of an artifact you activate each turn costs {2} less to activate." (Tezzeret, Betrayer of Flesh, issue 128, CR 602.2b, 605.1a): only the first activation of the turn. */
      readonly firstEachTurn?: true;
      /** "This effect can't reduce the mana in that cost to less than one mana." (Training Grounds, CR 601.2f, 118.7): the mana the cost keeps at least. */
      readonly minTotal?: number;
    }
  /**
   * "Enchanted creature can't attack or block unless its controller pays {3}." (Oppressive Rays; CR 508.1d, 508.1h, 509.1c, 509.1d): the creature the subject names (the host of the
   * Aura or Equipment) pays `amount` generic mana to attack anything (`attack`) or to block (`block`). The subject is `noun.attached-permanent`.
   */
  | {
      readonly kind: 'attachedCombatTax';
      readonly amount: number;
      readonly attack: boolean;
      readonly block: boolean;
    }
  /**
   * "Activated abilities of enchanted creature cost {3} more to activate." (Oppressive Rays; CR 601.2f, 602.2b, 605.1a): every activated ability of the host, a mana ability included,
   * costs `amount` more, whoever activates it. The subject is `noun.attached-permanent`.
   */
  | { readonly kind: 'attachedAbilityCostIncrease'; readonly amount: number }
  // "Activated abilities of creatures you control cost {X} less to activate, where X is ~'s power. This effect can't reduce the mana in that cost to less than one mana." (Agatha of the
  // Vile Cauldron, issue 345, CR 601.2f, 118.7): the power of the permanent itself taken off the generic mana, leaving at least one mana.
  | { readonly kind: 'creatureAbilityCostReductionByPower' }
  /** "Bargain" (CR 702.166a): the optional sacrifice of an artifact, enchantment or token as ~ is cast. The statement's subject is `~`. */
  | { readonly kind: 'bargain' }
  /**
   * "As an additional cost to cast ~, sacrifice a creature." (stage P13, CR 118.8): costs paid with
   * the spell's total cost. The statement's subject is `~`.
   */
  | {
      readonly kind: 'additionalCost';
      readonly costs: readonly IrCost[];
      readonly optional?: true;
      /**
       * "..., sacrifice an artifact or creature or pay {4}." (stage P38, D-182, CR 118.8, 601.2b): the second way the cost is paid, when the line
       * says two ("A or B"); `costs` is then the first way, of one cost.
       */
      readonly orCosts?: readonly IrCost[];
    }
  /**
   * "As an additional cost to cast ~, you may sacrifice one or more creatures. When you do, copy ~ for each creature sacrificed this way." (D-492, CR 118.8, 601.2b,
   * 603.12, 707.10): the cost is any number of the permanents `what` names, and the spell is copied for each. The statement's subject is `~`.
   */
  | { readonly kind: 'optionalSacrificeCopies'; readonly what: IrNoun }
  /**
   * "As an additional cost to cast ~, you may remove any number of +1/+1 counters from among creatures you control. ~ costs {2} less to cast for each counter removed this way." (Hierophant
   * Bio-Titan, CR 118.8, 601.2b, 601.2f, 122.1): `counter` the kind, `what` the permanents they come off, `reduction` the generic mana each takes off the cost. The statement's subject is `~`.
   */
  | {
      readonly kind: 'optionalRemoveCountersReduction';
      readonly counter: string;
      readonly what: IrNoun;
      readonly reduction: number;
    }
  /**
   * "If you control a commander, you may cast ~ without paying its mana cost." (stage P13, CR
   * 118.9): an alternative cost of the card itself. The statement's subject is `~`.
   */
  | { readonly kind: 'freeCast'; readonly condition?: IrCondition }
  /**
   * "If you control a Swamp, you may pay 4 life rather than pay ~'s mana cost." (Snuff Out, CR 118.9, 118.4, 601.2b): an alternative cost of the face that pays no mana and `life` life,
   * when the `condition` (read for the caster as the spell is cast) holds. The subject is `~`.
   */
  // `opponentGains`: "you may have an opponent gain 3 life rather than pay ~'s mana cost" (Invigorate), `life` is what that opponent gains.
  | {
      readonly kind: 'lifeAlternative';
      readonly life: number;
      readonly opponentGains?: true;
      readonly condition?: IrCondition;
    }
  // Force of Will, Force of Negation (CR 118.9, 118.3, 601.2b): "You may pay 1 life and exile a blue card from your hand rather than pay ~'s mana cost", "If it's not your turn, you may exile a blue card from your hand rather than ...": the color of the card exiled from the hand, the life paid with it and whether the cost is only open on a turn that is not the caster's.
  | {
      readonly kind: 'exileHandAlternative';
      readonly color: string;
      /** "exile two blue cards" (Commandeer); absent, one. Not with `life`. */
      readonly count?: 2;
      readonly life?: number;
      readonly notYourTurn?: true;
    }
  /**
   * "You may pay {1}{B} rather than pay ~'s mana cost." (Baleful Mastery, CR 118.9, 601.2b): an alternative cost of the face that pays the mana `cost` (symbols without braces) instead of the
   * mana cost. The subject is `~`.
   */
  | {
      readonly kind: 'manaAlternative';
      readonly cost: readonly string[];
      /** "If an opponent had two or more creatures enter the battlefield under their control this turn, you may pay {U} rather than pay ~'s mana cost." (Whiplash Trap, CR 118.9, 601.2b): read for the caster as the spell is cast. */
      readonly condition?: IrCondition;
    }
  /**
   * "You may play an additional land on each of your turns." and the forms with a number ("two additional lands")
   * and with "Each player ... on each of their turns" (stage P24, D-125, CR 305.2). The statement's subject is the
   * player (`you` or `eachPlayer`); `count` is the number of extra land plays.
   */
  | {
      readonly kind: 'additionalLandDrops';
      readonly count: number;
      readonly eachPlayer?: true;
    }
  /** "You may look at the top card of your library any time." (stage P24, D-125, CR 401.5). The subject is `you`. */
  | { readonly kind: 'lookAtTopOfLibrary' }
  /** "Play with the top card of your library revealed." (CR 401.5, Oracle of Mul Daya). The subject is `you`. */
  | { readonly kind: 'revealTopOfLibrary' }
  | { readonly kind: 'drawFromBottom' }
  /**
   * "You may play lands from the top of your library." (CR 305.1, 401.5, Oracle of Mul Daya). The subject is `you`. `alsoLook` is the sentence "You may look at the top card of
   * your library any time, and you may play lands from the top of your library.", which is both abilities (issue 345).
   */
  | {
      readonly kind: 'playLandsFromTopOfLibrary';
      readonly alsoLook?: true;
      /** "You may play lands and cast spells from the top of your library." (One with the Multiverse, CR 305.1, 601.3): also the permission to cast every spell from there. */
      readonly alsoCast?: true;
      /**
       * "You may play lands and cast spells with mana value 4 or greater from the top of your library." (Glarb, Calamity's Augur, CR 202.3, 601.3): with `alsoCast`, the spells that may
       * be cast from there (a comparison of their mana value); the lands are any land. Absent for every spell.
       */
      readonly castSpells?: IrFilter;
      /** "you may play historic lands" (Crystal Skull, Isu Spyglass, CR 700.6): only the lands this matches. Absent for every land. */
      readonly lands?: IrFilter;
      /**
       * "You may play lands and cast spells from the top of your library. If you cast a spell this way, pay life equal to its mana value rather than pay its mana cost." (Bolas's
       * Citadel, CR 305.1, 601.3, 118.9, 119.4): also the permission to cast every spell from there, for that alternative cost only.
       */
      readonly alsoCastForLife?: true;
    }
  /** "You may play Forests from your graveyard.", "You may play lands from your graveyard." (Death Toll deck, group D, CR 305.1): `landType` is the basic land type named, none for any land. The subject is `you`. */
  // `alsoCastPermanents`: "... and cast permanent spells from your graveyard" (the emblem of Wrenn and Realmbreaker).
  | {
      readonly kind: 'playLandsFromGraveyard';
      readonly landType?: string;
      readonly alsoCastPermanents?: true;
    }
  /**
   * "You may play lands and cast noncreature spells from among cards you exiled that have fetch counters on them, and you may spend mana as though it were mana of any color to cast those spells."
   * (Haldan, Avid Arcanist; CR 601.2a, 305.1, 609.4b, 122.1): `counter` is the kind named ("fetch"). The subject is `you`.
   */
  | {
      readonly kind: 'playFromExiledByYou';
      readonly counter: string;
      /**
       * "You may play lands and cast spells from among cards you own in exile with croak counters on them." (Grolnok, the Omnivore; CR 601.2a, 305.1, 108.3, 122.1): the cards in
       * exile the controller owns, whoever exiled them, and every spell among them (a creature spell too), with no mana rider.
       */
      readonly owned?: true;
      /**
       * "During your turn, you may play cards you don't own with stash counters on them from exile, and mana of any type can be spent to cast those spells." (Tinybones, Bauble Burglar;
       * CR 108.3, 609.4b): the cards in exile the controller does not own, whoever exiled them, every spell among them, mana of any type. The statement's condition is "During your turn".
       */
      readonly notOwned?: true;
    }
  /** "During each of your turns, you may play a land and cast a permanent spell of each permanent type from your graveyard." (CR 601.2a, 305.1): the subject is `you`. */
  | { readonly kind: 'graveyardPlayEachType' }
  /** "You may activate abilities of creatures you control as though those creatures had haste." (issue 345, CR 702.10b, 302.6): the subject is `you`. */
  | { readonly kind: 'activateAsThoughHaste' }
  /** "You may activate the loyalty abilities of planeswalkers you control twice each turn rather than only once." (CR 606.3). The subject is `you`. */
  | { readonly kind: 'loyaltyActivationLimit'; readonly timesEachTurn: number }
  /** "Creatures you control can boast twice during each of your turns rather than once." (Birgi, God of Storytelling; CR 702.142a, 602.5b). The subject is the creatures of `you`. */
  | { readonly kind: 'boastActivationLimit'; readonly timesEachTurn: number }
  /**
   * "Creatures can't attack you unless their controller pays {2} for each creature they control that's attacking
   * you." and "Creatures can't attack you or planeswalkers you control unless their controller pays {W/P} for each of
   * those creatures." (stage P24, D-125, CR 508.1d, 508.1h): the `cost` one attacker pays, a mana cost whose symbols
   * are plain, hybrid or Phyrexian (never X), and whether the planeswalkers of the controller are covered too.
   */
  | {
      readonly kind: 'attackTax';
      readonly cost: IrCost;
      readonly planeswalkers?: true;
      /** "Creatures can't attack planeswalkers you control unless ...": only the planeswalkers, not the controller (engine `planeswalkersOnly`). */
      readonly planeswalkersOnly?: true;
      /** "unless its controller pays {X}, where X is the number of counters on that creature": only creatures with counters, `cost` once for each counter. */
      readonly perCounter?: true;
      /** "pays {X} for each of those creatures, where X is the number of enchantments you control": `cost` ({1}) once for each of the amount, read as the attackers are declared (engine `times`). */
      readonly times?: IrAmount;
    }
  /** "You may choose not to untap ~ during your untap step." (stage P24, D-125, CR 502.3). The subject is `~`. */
  | { readonly kind: 'optionalUntap' }
  /** "You may reveal the first card you draw each turn as you draw it." (Inquisitor Eisenhorn, CR 701.20a, 121.1). The subject is `you`. */
  | { readonly kind: 'revealFirstDraw' }
  /** "~ saddles Mounts and crews Vehicles as though its power were 2 greater." (Galadriel deck group 3, CR 702.122a, 702.171a). The subject is `~`. */
  | { readonly kind: 'crewSaddleBonus'; readonly amount: number }
  /**
   * "Untap all creatures you control during each other player's untap step." (stage P68, D-229, CR 502.3); `permanents` is "all permanents you control". The subject is `you`; with `self` (D-320,
   * "Untap ~ during each other player's untap step.") the permanent itself untaps and the subject is `~`.
   */
  | {
      readonly kind: 'untapInOthersStep';
      readonly self?: true;
      /** "Untap all permanents you control during each other player's untap step." (Seedborn Muse): every permanent of the controller, not only the creatures. */
      readonly permanents?: true;
      /** "Untap all artifacts you control during each other player's untap step." (Unwinding Clock): the artifacts of the controller. */
      readonly artifacts?: true;
      /** "Untap all green and/or blue creatures you control during each other player's untap step." (Murkfiend Liege): the creatures of the controller that have at least one of these colors, as engine color letters. */
      readonly colors?: readonly ('W' | 'U' | 'B' | 'R' | 'G')[];
    }
  /** "You may cast this card from your graveyard." (stage P29, D-133, CR 113.6b). The subject is `~`; a condition makes it "as long as ...". */
  | {
      readonly kind: 'castFromGraveyard';
      readonly cost?: readonly string[];
      /** "... using its blitz ability" (CR 702.152a): the permission is for the blitz cost only. */
      readonly using?: 'blitz';
      /** "... by discarding a card in addition to paying its other costs" (Dragon Man, CR 601.2b): the cards of the hand discarded as an additional cost. */
      readonly discard?: number;
      /** "... by exiling another creature card from your graveyard in addition to paying its other costs" (Helbrute, CR 601.2b): one other creature card of the graveyard exiled as an additional cost. */
      readonly exileCreatureCard?: true;
      /** "... by removing six counters from among creatures you control in addition to paying its other costs" (Quilled Greatwurm, CR 601.2b). */
      readonly removeCounters?: number;
      /** "... from your graveyard or from exile" (Squee, the Immortal): the permission works in exile too. */
      readonly orExile?: true;
      /** "..., but not from anywhere else" (Haakon, Stromgald Scourge). */
      readonly onlyFromGraveyard?: true;
    }
  /** "can't be blocked by Walls", "can't be blocked by creatures with power 2 or less" (stage P31, CR 509.1b): the blockers excluded. */
  | { readonly kind: 'cantBeBlockedBy'; readonly blockers: IrFilter }
  /** "can't block creatures with power 2 or greater" (Zurgo Bellstriker, CR 509.1a): the attackers the subject can't block, the mirror of `cantBeBlockedBy`. */
  | { readonly kind: 'cantBlockCreatures'; readonly attackers: IrFilter }
  /** "must be blocked by a Dalek if able" (Ace's Baseball Bat, CR 509.1c): a creature of the kind must block the subject when one can. */
  | { readonly kind: 'mustBeBlockedBy'; readonly blockers: IrFilter }
  /** "have base power and toughness 5/3" (stage P31, CR 613.4b): the subject's power and toughness are set in layer 7b. */
  | { readonly kind: 'basePt'; readonly power: number | null; readonly toughness: number }
  /** "have base power and toughness each equal to <amount>" (CR 613.4b): both set to the amount as the characteristics are worked out. */
  | { readonly kind: 'basePtEqualTo'; readonly count: IrAmount }
  /**
   * "are Juggernauts in addition to their other creature types" (stage P31, CR 205.1b, 613.1d): creature types added in layer 4. `types`
   * (Galadriel deck, group 2, D-541, "Nontoken creatures you control are Forest lands in addition to their other types"): card types added with them.
   */
  | {
      readonly kind: 'addTypes';
      readonly subtypes: readonly string[];
      readonly types?: readonly string[];
    }
  /**
   * "Enchanted creature is legendary" (On Serra's Wings, CR 205.4a, 613.1d): the supertypes the subject has in addition to its own, in layer 4 (the engine's `setTypes` with `supertypes`).
   * Said of the permanent an Aura or Equipment is attached to.
   */
  | { readonly kind: 'addSupertypes'; readonly supertypes: readonly string[] }
  /** "You may cast artifact spells as though they had flash." (stage P31, CR 601.3b, 702.8a). The subject is `you`. */
  | { readonly kind: 'castAsThoughFlash'; readonly spells: IrFilter; readonly anyPlayer?: true }
  /**
   * "You may cast ~ as though it had flash. If you cast it any time a sorcery couldn't have been cast, the controller of the permanent it becomes sacrifices it at the beginning of the next
   * cleanup step." (Necromancy, CR 601.3b, 307.1, 603.7, 514.3a): the spell's own permission with its rider, one whole line. The subject is `~`.
   */
  | { readonly kind: 'selfFlashSacrificeAtCleanup' }
  /**
   * "You may cast ~ as though it had flash by tapping three untapped creatures you control with flying in addition to paying its other costs." (Tegwyll's Scouring, CR 601.3b, 601.2h,
   * 118.8): the spell's own permission, which costs the tapping of the permanents `cost` (a `tapPermanents`) names. The subject is `~`.
   */
  | { readonly kind: 'selfFlashByTapping'; readonly cost: IrCost }
  /**
   * "You may cast ~ as though it had flash if you pay {2} more to cast it." (Rout, CR 601.3b, 601.2f, 118.8): the spell's own permission, which costs the plain mana symbols `cost`
   * (without braces) in addition to the other costs. The subject is `~`.
   */
  | { readonly kind: 'selfFlashIfPayMore'; readonly cost: readonly string[] }
  /** "Your opponents can't cast spells with mana value 3 or less." (stage P70, D-282, CR 101.2, 601.2). The subject is `you`. */
  | {
      readonly kind: 'opponentsCantCastSpells';
      readonly spells: IrFilter;
      /** "during combat" (Marisi, Breaker of the Coil, CR 500.1): only in the combat phase of any turn. */
      readonly during?: 'combat';
      /** "Each opponent who attacked with a creature this turn" (Angelic Arbiter, CR 508.1): only those opponents. */
      readonly casters?: 'attackedThisTurn';
      /** "from anywhere other than their hands" (Drannith Magistrate, CR 601.2a). */
      readonly fromOutsideOwnHand?: true;
    }
  /** "Each opponent who cast a spell this turn can't attack with creatures." (Angelic Arbiter, CR 101.2, 508.1c). The subject is `you`. */
  | { readonly kind: 'opponentsCantAttack'; readonly who: 'castSpellThisTurn' }
  /**
   * "Players can't cast spells of the chosen type." (Archon of Valor's Reach, CR 101.2, 601.2, 607.2d). The subject is `each player`. `chosenCardType`: the spells are those of the card type
   * the permanent chose as it entered (`asEntersChoose` of `cardType`); no other description of the spells is read.
   */
  | { readonly kind: 'playersCantCastSpells'; readonly chosenCardType: true }
  /** "Players can't cast spells during combat." (Basandra, Battle Seraph, CR 500.1, 506.1): every spell, in the combat phase of any turn. */
  | { readonly kind: 'playersCantCastSpells'; readonly during: 'combat' }
  /**
   * "Each player can't cast more than one noncreature spell each turn." (Deafening Silence, CR 101.2, 601.2). The subject is `each player`. `notOfTypes` are the card types the
   * limited spells do not have ("noncreature"), `max` the number of them a player may cast in a turn.
   */
  | {
      readonly kind: 'castLimitPerTurn';
      readonly notOfTypes?: readonly (
        | 'creature'
        | 'instant'
        | 'sorcery'
        | 'land'
        | 'artifact'
        | 'enchantment'
        | 'planeswalker'
        | 'battle'
      )[];
      readonly max: number;
    }
  /**
   * "As long as a card exiled with ~ is a creature card, ~ has the power, toughness, and creature types of the last creature card
   * exiled with it. It's still a Shapeshifter." (stage P31, CR 607.2a, 613.4b, 205.1a): what the card the linked ability exiled gives.
   * The subject is `~`.
   */
  | {
      readonly kind: 'takeFromLinkedExile';
      readonly from: IrFilter;
      readonly alsoSubtypes: readonly string[];
    }
  /**
   * "As long as the top card of your library is a Goblin card, ~ has all activated abilities of that card." (issue 144, CR 613.1f, 401.5): the activated abilities of the card on top of the
   * library, while it is `card`. The subject is `~`.
   */
  | { readonly kind: 'grantActivatedAbilitiesOfTopCard'; readonly card: IrFilter }
  /**
   * "Creatures you control have all activated abilities of all land cards exiled with ~." (issue 102, Steward of the Harvest, CR 613.1f, 607.2a): the activated abilities of the cards
   * the permanent exiled with its linked ability, given to the subject group.
   */
  | {
      readonly kind: 'grantActivatedAbilitiesOfLinkedExile';
      /** "has all activated and triggered abilities of the exiled card" (Idris, CR 613.1f). */
      readonly triggered?: true;
      readonly from: IrFilter;
      /** Trazyn the Infinite: the cards are those of the controller's graveyard, not the exiled ones. */
      readonly yourGraveyard?: true;
      /** Necrotic Ooze: the cards of every graveyard. */
      readonly allGraveyards?: true;
      /** Rex, Cyber-Hound: every card in exile with a counter of this kind on it (the name of the counter as the engine writes it). */
      readonly withCounter?: string;
      /** Mairsil: only the cards you own (CR 108.3). */
      readonly youOwn?: true;
      /** Mairsil: each of those abilities once each turn (CR 602.5b). */
      readonly oncePerTurnEach?: true;
      /** Manascape Refractor: "~ has all activated abilities of all lands on the battlefield": the permanents on the battlefield that `from` matches (CR 613.1f). */
      readonly onBattlefield?: true;
      /** Marvin: "... that don't have the same name as ~" (CR 201.2). */
      readonly differentName?: true;
      /** Drana and Linvala: "You may spend mana as though it were mana of any color to activate those abilities" (CR 609.4b). */
      readonly spendAnyColor?: true;
    }
  /**
   * "As long as a creature card with flying is in a graveyard, ~ has flying. The same is true for fear, ..." (Cairn Wanderer) and "If a creature card with flying was exiled with ~'s delve
   * ability, ~ has flying. The same is true for ..." (Soulflayer; CR 613.1f, 702.66a): the keywords of the creature cards of the graveyards, or of those the permanent delved. `keywords` are the
   * family words in Oracle spelling ("first strike", "landwalk"), the first keyword first. The subject is `~`.
   */
  | {
      readonly kind: 'grantKeywordsOfCards';
      readonly from: IrFilter;
      readonly cards: 'allGraveyards' | 'delved' | 'exiledWithCounter';
      /** With `exiledWithCounter` (Rayami, First of the Fallen: "an exiled creature card with a blood counter on it"): the counter's name as the engine writes it. */
      readonly counter?: string;
      readonly keywords: readonly string[];
    }
  /**
   * "You may spend mana as though it were mana of any color to pay the activation costs of ~'s abilities." (Manascape Refractor, CR 609.4b, 602.2b): the permanent's own permission.
   * The subject is `~`.
   */
  | { readonly kind: 'abilitiesPayAsAnyColor' }
  /**
   * "For each {B} in a cost, you may pay 2 life rather than pay that mana." (K'rrik, Son of Yawgmoth, CR 107.4f, 118.3): the controller of the permanent may pay 2 life for each symbol of the
   * color in any cost they pay. The subject is "you".
   */
  | { readonly kind: 'payLifeForColoredMana'; readonly color: 'W' | 'U' | 'B' | 'R' | 'G' }
  /**
   * "~ can't attack or block unless you control another creature with power 4 or greater" (stage P32, D-147, CR 508.1a, 509.1a): the
   * restrictions (`cantAttack`, `cantBlock` or both) that hold unless the condition does. The subject is `~`.
   */
  | {
      readonly kind: 'restrictUnless';
      readonly restrictions: readonly ('cantAttack' | 'cantBlock')[];
      readonly unless: IrCondition;
      /** "unless defending player controls an Island" (CR 508.5): the condition is read for the player attacked, as "you". */
      readonly defending?: true;
    }
  /**
   * "Equipped creature gets +X/+X, where X is the greatest mana value among your commanders" (stage P32, D-147, CR 613.4c): the stats named
   * get the amount, the others nothing; the amount follows the board (CR 611.3a).
   */
  | {
      readonly kind: 'ptAmount';
      readonly power: boolean;
      readonly toughness: boolean;
      readonly amount: IrAmount;
    }
  /** "~ gets +X/+Y, where X is the exiled creature card's power and Y is its toughness." (Phyrexian Ingester, CR 607.2a, 613.4c). */
  | { readonly kind: 'ptExiledCreatureCard' }
  /** "Nontoken creatures you control enter as a copy of enchanted creature." (Infinite Reflection, CR 614.12): the subject is the group that enters. */
  | { readonly kind: 'entersAsCopyOfEnchanted' }
  /** "Enchanted creature loses all abilities" (stage P32, D-147, CR 613.1f). The subject is the attached permanent. */
  | { readonly kind: 'loseAllAbilities' }
  /** "Nonlegendary creatures enchanted player controls ... lose all creature types" (Curse of Conformity, CR 205.3m, 613.1d): the group loses every creature type. */
  | { readonly kind: 'loseCreatureTypes' }
  /** "... is a green Elk creature": the colors are replaced (CR 105.3, 613.1e); an empty list is colorless. */
  | { readonly kind: 'setColors'; readonly colors: readonly string[] }
  /** "... is a green Elk creature": the card types and the creature types are replaced (CR 205.1a, 205.3d, 613.1d). */
  | {
      readonly kind: 'replaceTypes';
      readonly cardTypes: readonly string[];
      readonly subtypes: readonly string[];
      /** "... named Legitimate Businessperson" (Witness Protection, CR 612.8): the name the object has instead of its own; only with card types. */
      readonly name?: string;
    }
  /**
   * "Creatures you control are every creature type. The same is true for creature spells you control and creature cards you own that aren't on the battlefield." (issue 104, CR 205.3m,
   * 613.1d, 604.3): the group the scope names has every creature type. One effect for each scope the statement names: `youControl` (the creatures you control, on the battlefield or as spells)
   * and `youOwn` (the creature cards you own outside the battlefield).
   */
  | { readonly kind: 'allCreatureTypes'; readonly scope: 'youControl' | 'youOwn' }
  /**
   * "Creature spells you cast have demonstrate." (issue 145, CR 702.144a, 702.51a, 613.1f): the spells the controller casts that the subject names (a noun with `det: 'each'` and the
   * controller `you`) have the keyword `keyword`, a keyword with no parameter.
   */
  | {
      readonly kind: 'spellKeyword';
      readonly keyword:
        | 'demonstrate'
        | 'convoke'
        | 'improvise'
        | 'cascade'
        | 'storm'
        | 'replicateAtManaCost'
        | 'casualty'
        | 'conspire'
        | 'splitSecond'
        | 'deathtouch';
      /**
       * "Instant and sorcery spells you control have split second." (Samut, Tyrant of Naktamun, CR 702.61a, 707.10): the spells the controller controls, copies too; only with `splitSecond`
       * or `deathtouch` ("Instant and sorcery spells you control have deathtouch.", Pestilent Spirit, CR 702.2b).
       */
      readonly controlled?: true;
      /** "The first instant or sorcery spell you cast each turn has casualty 2." (Anhelo, CR 702.153a): the number after the keyword, a positive whole number; only with `casualty`. */
      readonly count?: number;
      /** "Cascade, cascade." (Zhulodok, CR 702.85a): the keyword is given this many times (2), each an instance that triggers by itself; left out, once. */
      readonly times?: number;
      /** "with mana value X or less, where X is the total amount of life your opponents have lost this turn" (Abaddon the Despoiler, CR 202.3, 119.3): the limit on the mana value of the spells, read as each is cast. */
      readonly manaValueAtMost?: 'opponentsLifeLostThisTurn';
    }
  /**
   * "Elemental permanent spells you cast from your hand gain evoke {4} as you cast them." (CR 702.74a, 118.9, 601.2b): the permanent spells the subject names (a noun with the controller
   * `you`), cast from the hand, are given an evoke cost `cost` (a mana cost) as they are cast.
   */
  | { readonly kind: 'spellEvoke'; readonly cost: IrCost }
  /**
   * "Each creature spell you cast with mana value 4 or greater has blitz. The blitz cost is equal to its mana cost." (Henzie "Toolbox" Torre, CR 702.152a, 118.9, 613.1f): the creature spells
   * the subject names (a noun with the controller `you`, and a mana value comparison) may be cast for a blitz cost equal to their mana cost.
   */
  | { readonly kind: 'spellBlitz' }
  /**
   * "Blitz costs you pay cost {1} less for each time you've cast your commander from the command zone this game." (Henzie "Toolbox" Torre, CR 702.152a, 601.2f, 118.7): `amount` generic mana
   * less on the blitz costs the controller pays, whatever spell they are for. The statement's subject is `~` (the permanent with the ability).
   */
  | { readonly kind: 'blitzCostReduction'; readonly amount: IrAmount }
  /**
   * "Your commander costs {1} less to cast for each time it's been cast from the command zone this game." (Myth Unbound, CR 903.8, 601.2f, 118.7): one generic mana less on each commander
   * of the controller being cast, for each time that commander was cast from the command zone. The statement's subject is `~` (the permanent with the ability).
   */
  | { readonly kind: 'commanderCostReduction' }
  /**
   * "Creature spells you cast gain offspring {2} as you cast them." (Zinnia, Valley's Voice; CR 702.175a, 601.2b, 613.1f): the spells the subject names (a noun with the controller `you`)
   * are given an offspring cost `cost` (a mana cost) as they are cast.
   */
  | { readonly kind: 'spellOffspring'; readonly cost: IrCost }
  /**
   * "Artifact spells you cast have replicate {2}{U}." (Hugh, First of Many; CR 702.56a, 601.2b, 613.1f): the spells the subject names (a noun with the controller `you`) have a Replicate
   * ability with `cost` (a mana cost) as they are cast.
   */
  | { readonly kind: 'spellReplicate'; readonly cost: IrCost }
  /**
   * "Each creature card in your hand has cycling {1}{U}." (issue 104, CR 702.29a, 613.1f): the cards of the card types in the hand of the controller have a cycling ability with
   * `cost` (a mana cost). The subject of the statement is `you`.
   */
  | {
      readonly kind: 'handCycling';
      readonly cardTypes: readonly string[];
      /** "Each historic card in your hand" (Jo Grant, CR 700.6): artifacts, legendary cards and Sagas; `cardTypes` is then empty. */
      readonly historic?: true;
      readonly cost: IrCost;
      /** "Each creature card in your hand has ninjutsu {2}{U}{B}." (Satoru Umezawa, CR 702.49a): the keyword given is Ninjutsu, not Cycling. */
      readonly keyword?: 'ninjutsu';
    }
  /**
   * "is a 4/4 Elemental creature in addition to its other types and has indestructible, haste, and "Whenever ~ deals combat damage to a player, draw a card."" (Bello, Bard of
   * the Brambles; CR 613.1d, 613.1f, 613.4b, 613.6): the group of the statement has the card types and creature types as well as its own, the base power and toughness, and
   * what `grants` gives (keywords and quoted abilities), as one effect.
   */
  | {
      readonly kind: 'animate';
      readonly power: number;
      readonly toughness: number;
      /** "has base power and base toughness each equal to its mana value" (Starfield of Nyx): `power` and `toughness` are 0 and not read. */
      readonly baseFromManaValue?: true;
      readonly cardTypes: readonly string[];
      readonly subtypes: readonly string[];
      readonly grants: readonly IrStaticEffect[];
    }
  /**
   * `are Equipment in addition to their other types and have "Equipped creature gets +2/+0," equip Pirate {1}, and equip {3}` (CR 613.1d, 613.1f, 702.6a, 702.6c): the group of
   * the statement is Equipment as well, has the quoted "+N/+N" for the creature it equips and each equip ability (`subtype`: the creature type an "equip [type]" may target).
   */
  | {
      readonly kind: 'equipmentKit';
      readonly power: number;
      readonly toughness: number;
      readonly equips: readonly { readonly cost: IrCost; readonly subtype?: string }[];
    }
  /**
   * "Each instant and sorcery card in your graveyard has flashback. The flashback cost is equal to that card's mana cost." (CR 702.34a, 118.9, 613.1f): the cards of the graveyard of the
   * controller that `cards` names (a noun with no zone and no controller). The subject of the statement is `you`.
   */
  | { readonly kind: 'graveyardFlashback'; readonly cards: IrNoun }
  /**
   * "Each enchantment card in your hand has miracle. Its miracle cost is equal to its mana cost reduced by {4}." and "Each enchantment card in your graveyard has escape. The escape cost is
   * equal to the card's mana cost plus exile three other cards from your graveyard." (CR 702.94a, 702.138a, 118.9, 613.1f): the cards `cards` names (no zone, no controller) of the hand
   * (miracle, with the generic mana of the cost reduced by `reduce`) or the graveyard (escape, with `exile` other cards exiled) of the controller. The subject is `you`.
   */
  | {
      readonly kind: 'manaCostKeywordGrant';
      readonly cards: IrNoun;
      readonly keyword: 'miracle' | 'escape' | 'retrace' | 'madness';
      readonly reduce: number;
      readonly exile: number;
      /** "Nonland cards in your hand have miracle {0}." (Molecule Man, CR 702.94a): a miracle cost of its own, as mana symbols; `reduce` is then 0. */
      readonly cost?: readonly string[];
    }
  /** "You may pay eight {E} rather than pay the mana cost for permanent spells you cast." (issue 105, CR 118.9, 107.14): the permanent spells of the controller may be cast for `count` energy counters. The subject is `you`. */
  /** "You may pay {W}{U}{B}{R}{G} rather than pay the mana cost for spells you cast." (Fist of Suns, CR 118.9): the spells of the controller may be cast for these mana symbols. The subject is `you`. */
  | { readonly kind: 'manaAlternativeGrant'; readonly symbols: readonly string[] }
  | {
      readonly kind: 'energyAlternative';
      readonly count: number;
      /** Tlincalli Hunter (CR 118.9, 601.2b): "Once each turn, you may pay {0} rather than pay the mana cost for a creature spell you cast from exile": the spells are cast from exile, one each turn. */
      readonly fromExile?: true;
      readonly oncePerTurn?: true;
      /** The card types of the spells the grant is for ("a creature spell"); left out for permanent spells. */
      readonly types?: readonly string[];
      /** The creature types of the spells ("Zombie creature spells", CR 205.3m); left out for any. */
      readonly subtypes?: readonly string[];
      /** Darksteel Monolith (CR 118.9, 601.2b): "... for a colorless spell you cast from your hand": the spells are colorless ones of any kind, not only permanent spells. */
      readonly colorless?: true;
      /** "... for a spell you cast from exile" (Warped Space): spells of any kind, not only permanent spells. */
      readonly anySpell?: true;
      /**
       * As Foretold (CR 118.9, 202.3, 122.1): "... for a spell you cast with mana value X or less, where X is the number of time counters on ~": a spell of any kind whose mana value is at
       * most the counters of this kind on the permanent. Only with `oncePerTurn` and a count of 0.
       */
      readonly manaValueAtMostCounters?: string;
    }
  /**
   * "Once during each of your turns, you may cast an enchantment spell by paying life equal to its mana value rather than paying its mana cost." (issue 109, CR 118.9, 601.2b): one
   * spell in each turn of the controller for the alternative cost `alternative`; `types` is the card type the spell must have (any spell when left out), `from` the zones the words
   * name (none: wherever the spell is cast from). The subject is `you`.
   */
  | {
      readonly kind: 'castOnceEachTurn';
      readonly alternative: 'lifeForMana' | 'free';
      readonly types?: readonly string[];
      /** "You may cast Dragon spells without paying their mana costs." (Dracogenesis): the creature type the spell must have. */
      readonly subtypes?: readonly string[];
      readonly from?: readonly ('hand' | 'libraryTop')[];
      /** "You may cast spells from your hand without paying their mana costs." (Tamiyo, Field Researcher's emblem, CR 118.9): every spell, in any turn. */
      readonly unlimited?: true;
    }
  /** "~ isn't a creature" (stage P68, D-229, CR 613.1d, 205.1a): the card types the subject loses. */
  | { readonly kind: 'loseTypes'; readonly cardTypes: readonly string[] }
  /** "If a triggered ability of ... triggers, that ability triggers an additional time." (stage P67, D-220, CR 603.2d). The subject is the permanents named. `cause` (stage P71, D-339): "If you casting or copying an instant or sorcery spell causes a triggered ability of a permanent you control to trigger, ..." names the spell whose cast or copy must cause the trigger. */
  | {
      readonly kind: 'doubleTriggers';
      readonly cause?: IrNoun;
      /** Issue 81 (Windcrag Siege): "If a creature attacking causes a triggered ability ... to trigger". */
      readonly causeAttacks?: true;
      /** Wulfgar of Icewind Dale, with `causeAttacks`: "If a creature you control attacking causes ...". */
      readonly causeAttacksYou?: true;
      /** Felix Five-Boots: "If a creature you control dealing combat damage to a player causes a triggered ability ... to trigger". */
      readonly causeCombatDamage?: true;
      /** Wayta, Trainer Prodigy: "If a creature you control being dealt damage causes a triggered ability ... to trigger". */
      readonly causeDealtDamage?: true;
      /** Panoptic Projektor: "If turning a face-down permanent face up causes a triggered ability ... to trigger". */
      readonly causeTurnedFaceUp?: true;
      /** Krang, the All-Powerful: "If a player drawing a card causes a triggered ability ... to trigger". */
      readonly causeDrawn?: true;
      /** Yarok, the Desecrated: "If a permanent entering causes a triggered ability ... to trigger". */
      readonly causeEnters?: true;
      /** Teysa Karlov: "If a creature dying causes a triggered ability ... to trigger". */
      readonly causeDies?: true;
      /** Gandalf the White: "If a legendary permanent or an artifact entering or leaving the battlefield causes ...". */
      readonly causeEntersOrLeaves?: true;
      /** Echoes of Eternity: the permanents named and the spells on the stack. */
      readonly spellsToo?: true;
      /** Cloud: "~ or an Equipment attached to it". */
      readonly equipmentToo?: true;
      /** Issue 105 (Panharmonicon): with `causeEnters`, only a permanent that is one of these card types as it enters. */
      readonly causeEntersTypes?: readonly string[];
      /** Traveling Chocobo: with `causeEnters`, only a permanent of the controller that is a land or has this creature type as it enters. */
      readonly causeEntersLandOr?: string;
    }
  /** "You have hexproof." (stage P33, D-150, CR 702.11b): the controller can't be the target of spells or abilities their opponents control. */
  | { readonly kind: 'playerHexproof' }
  /** "You have shroud." (Solitary Confinement, CR 702.18b): no spell or ability can target the controller. */
  | { readonly kind: 'playerShroud' }
  /** "You can't lose the game" (stage P33, D-150, CR 104.3b). The subject is `you`. */
  | { readonly kind: 'cantLoseGame' }
  /** "your opponents can't win the game" (stage P33, D-150, CR 104.2). The subject is `you`. */
  | { readonly kind: 'opponentsCantWin' }
  /** "You can't win the game" (CR 104.2b). The subject is `you`. */
  | { readonly kind: 'cantWinGame' }
  /** "your opponents can't lose the game" (CR 104.3). The subject is `you`, the controller of the permanent. */
  | { readonly kind: 'opponentsCantLose' }
  /** "Each opponent must attack with at least one creature each combat if able." (Seeker of Slaanesh, CR 508.1d): the subject is `you`, the controller of the permanent. */
  | { readonly kind: 'opponentsMustAttack' }
  /** "If an opponent would begin an extra turn, that player skips that turn instead." (Trouble in Pairs, CR 614.10, 500.7). The subject is `you`, the controller of the permanent. */
  | { readonly kind: 'opponentsSkipExtraTurns' }
  /** "If a player would begin an extra turn, that player skips that turn instead." (Gerrard's Hourglass Pendant, CR 614.10, 500.7). The subject is `you`, the controller of the permanent. */
  | { readonly kind: 'playersSkipExtraTurns' }
  /** "Skip your draw step." (Wild Wasteland, CR 614.10, 504.1). The subject is `you`, the controller of the permanent. */
  | { readonly kind: 'skipsDrawStep' }
  /** "You gain life rather than lose life from radiation." (Strong, the Brutish Thespian, CR 728.1a). The subject is `you`, the controller of the permanent. */
  | { readonly kind: 'radiationGainsLife' }
  /**
   * "You have protection from the chosen card type." (Hashaton deck group 6, D-377, CR 702.16a, 702.16b, 702.16e): the controller of the permanent has
   * protection from the card type it chose as it entered. The subject is `you`; the statement's `also` gives the same to "creatures you control".
   */
  | { readonly kind: 'playerProtection'; readonly quality: 'chosenCardType' }
  /** "Your opponents can't gain life." (Hashaton deck group 2, D-363, CR 119.7). The subject is `you`, the controller of the permanent; "Players can't gain life." is said of `players`. */
  | { readonly kind: 'cantGainLife'; readonly who: 'opponents' | 'players' }
  /** "Damage can't be prevented." (CR 615.12): the permanent changes a rule of the game. `combatOnly`: "Combat damage can't be prevented." */
  /** `ofYourCreatures`: "... that would be dealt by creatures you control ...". */
  | {
      readonly kind: 'damageCantBePrevented';
      readonly combatOnly?: true;
      readonly ofYourCreatures?: true;
    }
  | { readonly kind: 'everythingIsColorless' }
  | { readonly kind: 'noCreatureEntryFromGraveyardOrLibrary' }
  | { readonly kind: 'noCastFromGraveyardOrLibrary' }
  /** "All damage is dealt as though its source had wither." (CR 702.80a, 120.3d): the permanent changes a rule of the game. */
  | { readonly kind: 'damageAsThoughWither' }
  /** "Creatures entering don't cause abilities to trigger." (Hushwing Gryff, CR 603.6a): the engine's `entersDontTrigger` of creatures. */
  | { readonly kind: 'creaturesEnteringDontTrigger' }
  /** "Permanents entering don't cause abilities of permanents your opponents control to trigger." (CR 603.6a): `entersDontTrigger` with `abilitiesOfOpponents`. */
  | { readonly kind: 'permanentsEnteringDontTriggerOpponents' }
  /** "Damage doesn't cause you to lose life." (Archon of Coronation, CR 120.3a). The subject is `you`, the controller of the permanent. */
  | { readonly kind: 'damageNoLifeLoss' }
  /** "Activated abilities of sources with the chosen name can't be activated." (Phyrexian Revoker, CR 602.5, 607.2d): the permanent changes a rule of the game, for the name it chose as it entered. */
  | { readonly kind: 'cantActivateChosenName' }
  | { readonly kind: 'cantActivateLoyaltyAbilities' }
  /** "Planeswalkers' loyalty abilities you activate cost an additional [+1] to activate." (Carth the Lion, CR 606.4, 606.5): the additional [+N]. */
  | { readonly kind: 'loyaltyCostIncrease'; readonly amount: number }
  /** "Planeswalkers you control aren't put into their owners' graveyards for having 0 loyalty." (Sanctum Lurker, CR 704.5i): the planeswalkers of the controller of the permanent. */
  | { readonly kind: 'zeroLoyaltyKept' }
  /**
   * "You may activate loyalty abilities of planeswalkers you control on any player's turn any time you could cast an instant." (Teferi, Temporal Archmage's emblem, CR 606.3): the
   * planeswalkers of the controller of the object, of the planeswalker type `subtype` when the line names one.
   */
  | { readonly kind: 'instantSpeedLoyalty'; readonly subtype?: string; readonly self?: true }
  /** "You may activate equip abilities any time you could cast an instant." (Leonin Shikari, CR 702.6a, 602.5d). */
  // `yourTurn` (Forge Anew): "During your turn, you may activate ...".
  | { readonly kind: 'instantSpeedEquip'; readonly yourTurn?: true }
  // Forge Anew (CR 118.9): {0} in place of the equip cost of the first equip ability of each of your turns.
  | { readonly kind: 'firstEquipCostReplacement'; readonly everyTurn?: true }
  /** "Equipped creature has hexproof from monocolored." (Dragonfire Blade, CR 702.11d). */
  | { readonly kind: 'grantHexproofFromMonocolored' }
  /** "Spells you cast have ripple 4." (Thrumming Stone, CR 702.60a). */
  | { readonly kind: 'spellsHaveRipple'; readonly count: number }
  /** "If an opponent would search a library, that player searches the top four cards of that library instead." (Aven Mindcensor, CR 701.23): the number of cards. */
  | { readonly kind: 'opponentSearchTopOnly'; readonly count: number }
  /** "Players can't search libraries. Any player may pay {2} for that player to ignore this effect until end of turn." (Leonin Arbiter, CR 116.2d): `ignore` is the mana symbols, absent with no such sentence. */
  | {
      readonly kind: 'cantSearchLibraries';
      readonly ignore?: readonly string[];
      /** "Your opponents can't search libraries." (Stranglehold): only the opponents of the controller. */
      readonly opponents?: true;
      /** "... can't cause their controller to search their library." (Ashiok, Dream Render): only searches of their own library by their own spells and abilities. */
      readonly ownEffects?: true;
    }
  /** "You control your opponents while they're searching their libraries." (Opposition Agent, CR 723.2, 723.5). */
  | { readonly kind: 'controlOpponentsSearching' }
  /** "While an opponent is searching their library, they exile each card they find. You may play those cards for as long as they remain exiled, and you may spend mana as though it were mana of any color to cast them." (Opposition Agent, CR 701.23, 609.4b). */
  | { readonly kind: 'opponentSearchExiles' }
  /**
   * "Creatures you control can't have -1/-1 counters put on them." (Hashaton deck group 3, D-380, CR 122.6, 101.2): no counter of the kind named (a power and
   * toughness counter, "+1/+1" or "-1/-1") is put on the permanents the subject names. The subject is a group, `~` or the attached permanent.
   */
  | { readonly kind: 'cantHaveCounters'; readonly counter: string }
  /** "This artifact can't be sacrificed." (CR 701.21a, 101.2; Hithlain Rope). The subject is `~`. */
  | { readonly kind: 'cantBeSacrificed' }
  /** "~ can't attack its owner." (Alexios, Deimos of Kosmos; CR 508.1a): the player who owns it, not the planeswalkers that player controls. The subject is `~`. */
  | { readonly kind: 'cantAttackItsOwner' }
  /** "~ is all colors." (Transguild Courier; CR 105.1, 604.3, 613.1e): a characteristic-defining ability of the permanent itself, the engine's `allColors`. The subject is `~`. */
  | { readonly kind: 'allColors' }
  /** "If ~ is your commander, choose a color before the game begins. ~ is the chosen color." (CR 604.3, 607.2p, 903.4b): said of the card itself, the engine's `chosenCommanderColor`. */
  | { readonly kind: 'chosenCommanderColor' }
  /** "Note the mana value of each card as it's put into exile." (Bell Borca, Spectral Sergeant; CR 202.3, 604.1). The subject is `~`. */
  | { readonly kind: 'notesExiledManaValue' }
  /** "Room abilities of dungeons you own trigger an additional time." (Hama Pashar, Ruin Seeker; CR 603.2d, 309.4c). The subject is "room abilities", read only for its span. */
  | { readonly kind: 'roomAbilitiesTriggerAgain' }
  /**
   * "Prevent all combat damage that would be dealt to ~." (stage P33, D-150, CR 615.1): the damage of the kind named that would be dealt to
   * the permanent is prevented. The subject is `~`.
   */
  | {
      readonly kind: 'preventDamageToThis';
      readonly scope: 'all' | 'combat' | 'noncombat';
      /** "..., prevent that damage and remove a +1/+1 counter from it." (issue 159): the counter removed for each damage event prevented. */
      readonly removeCounter?: string;
      /** "..., remove that many +1/+1 counters from it" (Bloatfly Swarm): as many counters as the damage prevented. With `removeCounter`. */
      readonly removeThatMany?: true;
      /** "... while it has a +1/+1 counter on it" (Bloatfly Swarm): the prevention works only while the permanent has a counter of the `removeCounter` kind. */
      readonly whileHasCounter?: true;
      /** "..., then give each player a rad counter for each +1/+1 counter removed this way" (Bloatfly Swarm). With `removeThatMany`. */
      readonly giveEachPlayerPerRemoved?: 'rad';
      /** "..., prevent that damage and put that many +1/+1 counters on it." (Panther Habit): the counter put on the permanent for the damage prevented. */
      readonly countersPrevented?: string;
      /** "..., prevent that damage and an opponent of your choice gains control of it." (Khârn the Betrayer): the permanent is given to an opponent the controller chooses. */
      readonly giveControlToOpponent?: true;
      /** "... dealt to ~ by creatures." (Champion Lancer): only the damage of these sources is prevented. */
      readonly sources?: IrFilter;
    }
  /**
   * "Prevent all combat damage that would be dealt by ~." and "Prevent all noncombat damage that would be dealt to you and other permanents you control." (Planeswalker
   * Party deck, CR 615.1): the engine's `preventDamageAround`. The subject is `~`.
   */
  | {
      readonly kind: 'preventDamageAround';
      readonly scope: 'all' | 'combat' | 'noncombat';
      /** Weeping Angel: the damaged creature's owner shuffles it into their library. */
      readonly shuffleRecipient?: true;
      readonly events:
        | 'dealtByThis'
        | 'dealtByThisToCreatures'
        | 'dealtByAttached'
        | 'dealtToYouAndYourOtherPermanents'
        | 'dealtToYouAndYourPlaneswalkers'
        | 'dealtToYouAndYourPermanents'
        | 'dealtToYourOther'
        | 'dealtToYour'
        | 'dealtToYouOnly'
        | 'dealtByYourSpellsToOpponents'
        | 'dealtByYourSourcesToOpponents';
      /** "... and each opponent mills that many cards" (The Mindskinner). */
      readonly millOpponents?: true;
      /** "Create a ... token for each 1 damage prevented this way" (Hostility): the token made for each point. */
      readonly perPrevented?: IrToken;
      /** `dealtToYour` (Losheel, "attacking artifact creatures you control": this permanent too) and `dealtToYourOther` (Temple Altisaur, "another Dinosaur you control"): what the other permanent is, with no zone, controller or owner. */
      readonly recipients?: IrFilter;
      /** "Prevent all but 1 of that damage" (Ajani Steadfast's emblem): the damage left. */
      readonly keep?: number;
      /** "Prevent 1 of that damage" (Heart-Shaped Herb): at most this much of the damage is prevented. */
      readonly prevent?: number;
      /** "If a source an opponent controls would deal damage to you" (Heart-Shaped Herb): the filter the source of the damage matches. */
      readonly sources?: IrFilter;
      /** "Prevent half that damage, rounded up" (Gisela, Blade of Goldnight). */
      readonly half?: true;
      /** "Put a +1/+1 counter on that creature for each 1 damage prevented this way" (Vigor): the counter put on the recipient. */
      readonly countersPrevented?: string;
    }
  /**
   * "Each opponent can't draw more than one card each turn." (Narset, Parter of Veils, CR 121.2b): the engine's `drawLimit`. The subject is `~`.
   */
  | {
      readonly kind: 'combatCreatureLimit';
      readonly what: 'attack' | 'block';
      readonly max: number;
      /** "No more than one creature can attack ~ each combat" (The Eternal Wanderer): only the attackers of this permanent count; "... attack you ..." (Mirri), only those of the controller. */
      readonly against?: 'this' | 'you' | 'yourPlaneswalkers';
    }
  | { readonly kind: 'drawLimit'; readonly who: 'opponents' | 'players'; readonly max: number }
  /**
   * "You can't cast ~ during your first, second, or third turns of the game." (stage P33, D-150, CR 101.2): the card can't be cast during
   * the first `turns` turns the player takes. The subject is `~`.
   */
  | {
      readonly kind: 'cantCastThis';
      readonly turns?: number;
      /** "You can't cast ~ unless an opponent lost life this turn." (Rakdos, Lord of Riots; CR 101.2, 119.3): the card can be cast only when an opponent has lost life this turn. */
      readonly unlessOpponentLostLife?: true;
      /** "Cast ~ only if you control two or more Doctors." (Twice Upon a Time; CR 101.2, 601.3): the card can be cast only while the condition holds for the player who would cast it. */
      readonly onlyIf?: IrCondition;
      /**
       * "Cast ~ only during the declare blockers step on an opponent's turn." (Illusionist's Gambit; CR 101.2, 601.3): the card can be cast only during `step` and, with `opponentsTurn`,
       * only on a turn of an opponent.
       */
      readonly onlyDuring?: {
        readonly step:
          | 'declareAttackers'
          | 'declareBlockers'
          | 'combat'
          | 'beforeBlockers'
          | 'beforeAttackers'
          | 'combatBeforeBlockers';
        readonly opponentsTurn?: true;
        /** "... on your turn" (Savage Beating): only on the caster's own turn. */
        readonly yourTurn?: true;
        /** "... and only if you've been attacked this step" (Heavy Fog; CR 508.1, 508.6): also only when a creature was declared attacking the caster as a player. */
        readonly attacked?: true;
      };
    }
  /**
   * "Creatures can't block unless their controller pays {1} for each of those creatures." (stage P33, D-150, CR 509.1b, 509.1d): `cost` is
   * what each blocker costs its controller; `whileAttacking` is "As long as ~ is attacking," before it. The subject is `creatures`.
   */
  | { readonly kind: 'blockTax'; readonly cost: IrCost; readonly whileAttacking?: true }
  /**
   * "Each other Angel you control enters with an additional +1/+1 counter on it [for each Angel you already control]." (stage P33, D-150,
   * CR 614.1c, 614.12): the permanents that enter and that the subject describes (the subject's `other` leaves this permanent out) get
   * `count` counters of the kind named, `count` a number or counted for the controller of this permanent without the entering one.
   */
  | {
      readonly kind: 'othersEnterWithCounters';
      readonly counter: string;
      readonly count: IrAmount;
      /** "... and as a Mutant in addition to its other types" (Master Biomancer, CR 614.1c, 205.1b): the creature type the permanents also enter as. */
      readonly addSubtype?: string;
    }
  /**
   * "You may pay {W} and tap four untapped creatures you control with flying rather than pay ~'s mana cost." (stage P33, D-150, CR 118.9, 118.3):
   * an alternative cost of the face that pays `cost` (mana) and taps `count` untapped permanents `what` describes. The subject is `~`.
   */
  | {
      readonly kind: 'tapAlternative';
      readonly cost: IrCost;
      readonly what: IrNoun;
      readonly count: number;
    }
  /**
   * "You may cast ~ from your graveyard by paying {B}{B} and sacrificing two creatures rather than paying its mana cost." (issue 159, CR 118.9, 601.2h, 701.21a): an alternative
   * cost of the face, cast from the owner's graveyard, that pays `cost` (mana) and sacrifices `count` permanents `what` describes. The subject is `~`.
   */
  | {
      readonly kind: 'graveyardSacrificeAlternative';
      readonly cost: IrCost;
      readonly what: IrNoun;
      readonly count: number;
    }
  /**
   * "You may sacrifice a nontoken black creature rather than pay ~'s mana cost." (Flare of Malice, CR 118.9, 601.2h, 701.21a): an alternative cost of the face that pays no mana and sacrifices
   * `count` permanents `what` describes. The subject is `~`.
   */
  | {
      readonly kind: 'sacrificeAlternative';
      readonly what: IrNoun;
      readonly count: number;
    }
  /**
   * "You may return an Island you control to its owner's hand rather than pay ~'s mana cost." (Daze, CR 118.9, 118.3, 601.2h): an alternative cost of the face that pays no mana and returns one
   * permanent `what` describes to its owner's hand. The subject is `~`.
   */
  | { readonly kind: 'returnAlternative'; readonly what: IrNoun }
  /**
   * "You don't lose unspent red mana as steps and phases end." (stage P34, D-152, CR 500.5, 106.4): mana of these colors (letters, `C` colorless) in
   * the controller's pool does not empty as a step or a phase ends. The subject is `you`.
   */
  | { readonly kind: 'unspentManaStays'; readonly colors: readonly string[] }
  /** "Each player may attack only the nearest opponent in the last chosen direction and planeswalkers controlled by that opponent." (Mystic Barrier, CR 508.1a): the subject is `you` (the rule of the game it states binds every player). */
  | { readonly kind: 'attackOnlyNearestChosen' }
  /** "If you would lose unspent mana, that mana becomes colorless instead." (issue 81, Omnath, CR 106.4, 614.1a): the mana in the controller's pool is made colorless instead of lost. The subject is `you`. */
  | { readonly kind: 'unspentManaBecomesColorless' }
  /** "You may look at an additional two cards each time you surveil." (Enhanced Surveillance, CR 701.25a): each surveil of the controller looks at `count` more cards. The subject is `you`. */
  | { readonly kind: 'surveilLookAdditional'; readonly count: number }
  /** "While voting, you may vote an additional time." (Tivit, Seller of Secrets, CR 701.38d): the controller casts one more vote in each vote. The subject is `you`. */
  | { readonly kind: 'extraVote' }
  | { readonly kind: 'extraVillainousChoice' }
  /**
   * "You may play lands and cast spells from among cards in your graveyard you've surveilled this turn. If you cast a spell this way, you pay life equal to its mana value rather than paying
   * its mana cost." (Eye of Duskmantle, CR 701.25a, 601.2a, 118.9): the controller plays and casts the cards a surveil of theirs put into the graveyard this turn, paying life for the spells.
   * The subject is `you`.
   */
  | { readonly kind: 'playSurveiledFromGraveyard' }
  /** "During your turn, you may play cards from your graveyard." (Hades, Sorcerer of Eld, CR 601.2a, 305.1): the engine's `playFromGraveyardYourTurn`. The subject is `you`. */
  | { readonly kind: 'playFromGraveyardYourTurn' }
  /** "Space sculptor" (Space Beleren; the line reads `~ sculptor`, the card's first word being its name): the engine's `spaceSculptor`. The subject is `you`. */
  | { readonly kind: 'spaceSculptor' }
  /** "During each of your turns, you may play a land and cast a spell from among cards in graveyards that were put there from libraries this turn." (Coram, the Undertaker, CR 601.2a, 305.1, 404.1): the engine's `playFromGraveyardsPutFromLibraries`. The subject is `you`. */
  | { readonly kind: 'playFromGraveyardsPutFromLibraries' }
  /**
   * "~ gets +1/+1 for each unspent mana you have." (issue 81, Omnath, CR 106.4, 613.4c): +1 to each stat whose flag is set, for each mana in the controller's pool (the engine's `unspentMana`).
   */
  | { readonly kind: 'ptUnspentMana'; readonly power: boolean; readonly toughness: boolean }
  /**
   * "Creatures you control get +1/+1 for each unity counter on ~." (CR 122.1, 613.4c): +1 to each stat whose flag is set, for each counter of the kind `counter` (any kind when left out) on
   * the permanent with the ability (the engine's `countersOnSource`).
   */
  | {
      readonly kind: 'ptCountersOnSource';
      readonly power: boolean;
      readonly toughness: boolean;
      /** The kind of counter; left out for "for each counter on ~" (every kind added together, Gavel of the Righteous). */
      readonly counter?: string;
    }
  /**
   * "You may cast creature spells with power 4 or greater from the top of your library. If you cast a creature spell this way, it gains haste until end
   * of turn." (stage P34, D-152, CR 601.3, 401.5, 702.10): the controller may cast the top card of their library when it is a spell `spells`
   * describes (as the card it is); `gainsHaste` is the second sentence. The subject is `you`.
   */
  /** "Once each turn, you may play a historic land or cast a historic spell from the top of your library. When you do, create a Food token." (The Fourth Doctor) */
  | {
      readonly kind: 'playFromTopOnce';
      readonly createsToken: 'Food';
    }
  | {
      readonly kind: 'castFromTop';
      readonly spells: IrFilter;
      readonly gainsHaste: boolean;
      /** "... by sacrificing a nonland permanent in addition to paying their other costs" (Death Toll deck, group D, CR 601.2b, 118.8): the permanent each such spell sacrifices. */
      readonly sacrifice?: IrFilter;
      /**
       * "When you cast an Equipment spell this way, it gains \"When ~ enters, attach it to target creature you control.\"" (Galea, Kindler of Hope, CR 603.2, 613.1f): the ability the
       * spells of that subtype cast with this permission gain, read as a triggered ability of the permanent of its own.
       */
      readonly onCast?: { readonly subtype: string; readonly quoted: IrQuotedAbility };
      /** "If you cast a spell this way, you may cast it as though it had flash." (Elsha of the Infinite, CR 601.3b): the timing of an instant for the spells cast this way. */
      readonly asThoughFlash?: true;
    }
  /**
   * "Once during each of your turns, you may play a land from your graveyard or cast a permanent spell with mana value 3 or less from your graveyard. If you do, it
   * gains "When this permanent is put into a graveyard from the battlefield, exile it and you gain 2 life."" and "... you may cast an artifact spell from your graveyard.
   * If you cast a spell this way, that artifact enters tapped." (stage P70, D-232, CR 601.2a, 305.1): `cast` describes the spells, `land` says a land may be played,
   * `entersTapped` and `gains` are what the permanent becomes has because of it. The subject is `you`.
   */
  | {
      readonly kind: 'graveyardPlay';
      /** "a historic land" (The Eighth Doctor): the lands that may be played. */
      readonly lands?: IrFilter;
      /** The permanent gains "exile it instead" of leaving the battlefield (The Eighth Doctor). */
      readonly exileIfLeaves?: true;
      readonly cast?: IrFilter;
      readonly land: boolean;
      readonly entersTapped: boolean;
      readonly gains?: IrQuotedAbility;
      /** "by exiling three other cards from your graveyard in addition to paying its other costs" (issue 102, Kotis, CR 601.2f): the other cards of the graveyard exiled as the cost. */
      readonly exileOthers?: number;
      /** "by sacrificing a land in addition to paying its other costs" (Exploration Broodship, CR 601.2b, 118.8): the permanent a spell cast this way sacrifices. */
      readonly sacrifice?: IrFilter;
      /** "from among cards in your graveyard that were put there from anywhere other than the battlefield this turn" (Banon, CR 404.1): the engine's `putElsewhereThisTurn`. */
      readonly putElsewhereThisTurn?: true;
      /** "from among cards in your graveyard that were milled this turn" (Raul, Trouble Shooter, CR 701.17a): the engine's `milledThisTurn`. */
      readonly milledThisTurn?: true;
      /** "If a spell cast this way would be put into your graveyard, exile it instead." (Kess, Dissident Mage, CR 614.1a): the engine's `exileInstead`. */
      readonly exileInstead?: true;
      /** "You may cast instant and sorcery spells from your graveyard." (the emblem of Jaya Ballard, CR 601.2a): the engine's `unlimited`, with no "once during each of your turns". */
      readonly unlimited?: true;
      /** "with mana value less than or equal to the number of quest counters on ~" (Arcade Gannon, CR 202.3, 122.1): the engine's `manaValueAtMost`. */
      readonly manaValueAtMost?: IrAmount;
    }
  /**
   * "During your turn, as long as you've sacrificed a nontoken permanent this turn, you may play cards exiled with ~." (Evendo Brushrazer, CR 607.2a, 601.2a, 305.1): the controller may
   * play the cards the permanent exiled with its linked ability, while the statement's condition holds. The subject is `you`.
   */
  | {
      readonly kind: 'linkedExilePlay';
      /** "If you cast a spell this way, pay life equal to its mana value rather than pay its mana cost." (Valgavoth, CR 118.9), with "During your turn". */
      readonly lifeForMana?: true;
      /**
       * "You may play cards exiled with ~, and you may spend mana as though it were mana of any color to cast those spells." (the emblem of Tibalt, Cosmic Impostor, CR 609.4b): the mana rider
       * is written, and the statement has no condition.
       */
      readonly anyManaColor?: true;
      /**
       * "You may play lands from among cards exiled with ~." and "You may cast spells from among cards exiled with ~." (Hedonist's Trove, CR 305.1, 601.2a): the permission is for the lands
       * or for the spells among the cards, the engine's `what`; the statement has no condition. `onceEachTurn`: "You can't cast more than one spell this way each turn." follows (spells only).
       */
      readonly what?: 'lands' | 'spells';
      readonly onceEachTurn?: true;
      /**
       * "Each player may look at cards they exiled with ~, and they may play lands and cast spells from among those cards." (Shared Fate, CR 607.2a, 406.3): each player plays the cards they
       * exiled, whoever controls the permanent; the engine's `byExiler`. The statement has no condition.
       */
      readonly byExiler?: true;
      /**
       * "You may look at cards exiled with ~, and you may play lands and cast spells from among those cards." (Kheru Mind-Eater, CR 607.2a, 406.3): the engine's `mayLook`. The statement has no
       * condition.
       */
      readonly mayLook?: true;
      /**
       * "During your turn, you may cast creature spells from among cards you own exiled with ~ by removing three counters from among creatures you control in addition to paying their
       * other costs." (Dawnhand Dissident, CR 607.2a, 108.3, 601.2b, 118.8): the creature spells only (`what` is `spells`), of the cards the controller owns, each cast removing
       * `removeCounters` counters of any kind from among the creatures the controller controls; the statement's condition is "during your turn". The engine's `cast`, `ownedByYou` and
       * `removeCounters`.
       */
      readonly creatureSpellsRemovingCounters?: number;
    }
  /**
   * "During each player's turn, that player may play a land or cast a spell from among cards exiled with ~, and they may spend mana as though it were mana of any color to cast that spell.
   * When they do, exile the top card of their library." (Share the Spoils, CR 607.2a, 601.2a, 305.1, 609.4b): the player whose turn it is holds the permission, once a turn. `anyManaColor`: the
   * mana rider is written; `thenExileTop`: the reflexive sentence is written. The statement has no subject condition.
   */
  | {
      readonly kind: 'linkedExilePlayEachTurn';
      readonly anyManaColor: boolean;
      readonly thenExileTop: boolean;
    }
  /**
   * "Lands you control enter untapped." (stage P37, D-180, CR 614.1c, 614.12): the permanents that enter under the controller's control and that
   * the subject describes (a plural group of the controller's own) enter untapped. The subject is the group.
   */
  | { readonly kind: 'groupEntersUntapped' }
  | { readonly kind: 'groupEntersTapped' }
  /** "As a historic permanent you control enters, it becomes a 7/7 Dinosaur creature in addition to its other types." (CR 614.1c, 613.2a) */
  | {
      readonly kind: 'groupEntersAsCreature';
      readonly power: number;
      readonly toughness: number;
      readonly subtypes: readonly string[];
    }
  /**
   * "Your opponents can't cast spells during your turn." (stage P37, D-180, CR 101.2, 604.1): no opponent of the controller of the permanent casts a
   * spell in a turn of that controller. The subject is `you`; a condition ("As long as ~ is attached to a creature") may go with it.
   */
  // Grand Abolisher (CR 101.2, 602.5, 605.1a): `activateAbilitiesOf` lists the card types whose abilities the opponents can't activate either ("or activate abilities of artifacts, creatures, or enchantments").
  // Teferi, Time Raveler: `sorcerySpeed` is "each opponent can cast spells only any time they could cast a sorcery".
  | {
      readonly kind: 'opponentsCantCast';
      readonly activateAbilitiesOf?: readonly string[];
      readonly sorcerySpeed?: true;
    }
  /**
   * "Creature spells you control can't be countered." (stage P40, D-186, CR 101.2, 604.1): the spells of the controller that the subject describes
   * ("Creature spells you control", "Spells you control") are not countered while the permanent has the ability. The subject is the group of spells.
   */
  // Chromatic Orrery (CR 609.4b): "you may spend mana as though it were mana of any color".
  // `abilitiesOf` (Agatha's Soul Cauldron): "... to activate abilities of creatures you control".
  | { readonly kind: 'spendAnyColor'; readonly abilitiesOf?: IrNoun; readonly players?: true }
  | { readonly kind: 'spellsCantBeCountered' }
  /**
   * "Damage isn't removed from ~ during cleanup steps." (stage P43, D-193, CR 514.2): the damage marked on the permanent stays through cleanup. The
   * subject is `~`.
   */
  | { readonly kind: 'keepsDamage' }
  /** "Counters remain on ~ as it moves to any zone other than a player's hand or library." (Skullbriar, CR 122.1): the subject is `~`. */
  | { readonly kind: 'keepsCounters' }
  /** "If an effect causes you to discard a card, discard it, but you may put it on top of your library instead of into your graveyard." (Library of Leng): the subject is a placeholder (`~`). */
  | { readonly kind: 'discardToLibraryTop' }
  /**
   * "Cards in graveyards can't be the targets of spells or abilities." (Dennick, Pious Apprentice; CR 115.1, 604.1): no card in any graveyard can be targeted while the permanent has the
   * ability. The subject is a placeholder (`~`); the engine's `graveyardCardsCantBeTargeted`.
   */
  | { readonly kind: 'graveyardCardsCantBeTargeted' }
  // Nowhere to Run (CR 702.11e, 702.21a): no hexproof and no ward for the opponents' creatures.
  | { readonly kind: 'opposingCreaturesLoseHexproofAndWard' }
  /** "Enchanted creature can't be the target of spells or abilities your opponents control." (Shielding Plax, CR 115.1, 303.4b): the engine's `attachedCantBeTargetedByOpponents`; the subject is a placeholder (`~`). */
  | { readonly kind: 'attachedCantBeTargetedByOpponents' }
  /** "~ can't be the target of nongreen spells or abilities from nongreen sources." (Gaea's Revenge, CR 115.1, 105.2): the engine's `cantBeTargetedBySources`; the subject is the permanent itself. */
  /** "Activated abilities of artifacts can't be activated." (Null Rod, CR 602.5, 605.1a): the engine's `cantActivateTypedAbilities`; the card types as words. */
  | {
      readonly kind: 'cantActivateTypedAbilities';
      readonly types: readonly string[];
      readonly opponentsOnly?: true;
    }
  | {
      readonly kind: 'cantBeTargetedBySources';
      readonly spells?: IrSourceQuality;
      readonly abilities?: IrSourceQuality;
      readonly opponentsOnly?: true;
    }
  /**
   * "The "legend rule" doesn't apply to Slivers you control." (issue 133, CR 704.5j, 604.1): the permanents of the controller the subject names (a noun with `det: 'each'` and the
   * controller `you`) are not subject to the legend rule while the permanent has the ability.
   */
  | { readonly kind: 'legendRuleDoesntApply' }
  | { readonly kind: 'tokensSafeFromOwnTriggers' }
  /**
   * "Slivers you control and nontoken creatures you control are the chosen type in addition to their other creature types. The same is true for creature spells you control and creature
   * cards you own that aren't on the battlefield." (issue 133, CR 613.1d, 607.2d): the subject is the group of permanents (a noun whose filter is the choice of the two groups); the
   * creature spells and cards outside the battlefield are named by the second sentence.
   */
  | { readonly kind: 'chosenTypeGroups' }
  /**
   * "Creatures you control are artifacts in addition to their other types. The same is true for creature spells you control and creature cards you own that aren't on the battlefield."
   * (Biotransference, CR 613.1d, 205.1b, 604.3): the subject is the creatures of the controller; `types` are the card types they gain, and the creature spells and cards outside the
   * battlefield are named by the second sentence.
   */
  | { readonly kind: 'creaturesAreTypesEverywhere'; readonly types: readonly string[] }
  /**
   * "Each Sliver creature card in your graveyard has encore {X}, where X is its mana value." (issue 133, CR 702.141a, 613.1f): the creature cards of `cards` in the graveyard of the controller
   * (the statement's subject, `you`) have Encore with the cost the mana value of the card.
   */
  | { readonly kind: 'graveyardEncore'; readonly cards: IrNoun; readonly cost?: 'manaCost' }
  /**
   * "Each creature card in your graveyard has scavenge. The scavenge cost is equal to its mana cost." (Young Deathclaws, CR 702.97a, 702.1a, 613.1f): the cards of `cards` in the graveyard of
   * the controller (the statement's subject, `you`) have Scavenge with the cost the card's own mana cost.
   */
  | { readonly kind: 'graveyardScavenge'; readonly cards: IrNoun }
  /**
   * "Each creature card in your graveyard that's a Cleric, Rogue, Warrior, and/or Wizard has unearth {1}{B}." (Solemn Doomguide, CR 702.84a, 613.1f): the cards of `cards` in the graveyard of
   * the controller (the statement's subject, `you`) have Unearth with the plain mana cost `cost`.
   */
  | { readonly kind: 'graveyardUnearth'; readonly cards: IrNoun; readonly cost: IrCost }
  | { readonly kind: 'raw'; readonly text: string };

/** One more subject of a statement and what it gets or has: "~ gets +2/+2 and creatures you control have vigilance". */
export interface IrStaticPart {
  readonly subject: IrNoun;
  readonly effects: readonly IrStaticEffect[];
}

export interface IrStatic extends IrNode {
  readonly kind: 'static';
  /** enchanted creature, creatures you control, Treasures you control */
  readonly subject: IrNoun;
  readonly effects: readonly IrStaticEffect[];
  /**
   * as long as ... (stage P29, D-133, CR 611.3a): the condition applies to every effect of the statement, and of `also`.
   */
  readonly condition?: IrCondition;
  /**
   * "Equipped creature has lifelink if you control a Cleric, deathtouch if you control a Rogue, ..." (Multiclass Baldric, CR 611.3a, 613.1f): one condition for each effect,
   * in the order of `effects` (the same length), each effect applying only while its own condition holds (`null`: an effect with none, Radiant Destiny's "+1/+1" before "as long as you have the city's blessing, they also have vigilance"). Set instead of `condition`, only by the rule that reads the list.
   */
  readonly effectConditions?: readonly (IrCondition | null)[];
  /**
   * "As long as this card is in your graveyard, ..." (stage P34, D-152, CR 113.6b, 604.2): the ability works while its card is in its owner's
   * graveyard, and not on the battlefield; the words are no condition of the engine, they say where the ability works.
   */
  readonly functionsIn?: 'graveyard';
  /** Issue 81 (Windcrag Siege, "• Mardu — ...", CR 607.2d): the ability works while the permanent has this option, chosen as it entered. Only an additional trigger carries it. */
  readonly option?: string;
  /** Stage P29: the other subjects the statement names after the first ("~ gets +2/+2 and creatures you control have vigilance"). */
  readonly also?: readonly IrStaticPart[];
  /**
   * "As long as C, A. Otherwise, B." (Dog Umbra, CR 611.3a): what applies while the `condition` does not hold, a static ability of its own with the condition negated. Only with a
   * `condition`.
   */
  readonly otherwise?: IrStaticPart;
}

/** One keyword: `name` is the words as written, lowercased ("first strike"). */
export interface IrKeyword extends IrNode {
  readonly kind: 'keyword';
  readonly name: string;
  readonly params: readonly IrArg[];
  /** What Gift gives when its line names the gift (CR 702.174e to 702.174i). */
  readonly gift?: 'card' | 'food' | 'tappedFish' | 'extraTurn' | 'octopus';
  /** The cost of a keyword that has one: "Cycling {2}" (CR 702.29a). */
  readonly cost?: readonly IrCost[];
  /** "If ~ was kicked, it has split second." (Molten Disaster, CR 702.61a, 702.33d). */
  readonly onlyKicked?: true;
  /** "Cumulative upkeep—Flip a coin." (Karplusan Minotaur, CR 702.24a): the engine's `flipCoin` of the keyword; `cost` is empty. */
  readonly flipCoin?: true;
  /** "Cumulative upkeep—Put two cards from a single graveyard on the bottom of their owner's library." (Jötun Grunt): the engine's `graveyardPairs`; `cost` is empty. */
  readonly graveyardPairs?: true;
  /** "Kicker {X}. X can't be 0." (Thieving Skydiver, CR 702.33a, 107.3a): the kicker cost is {X}, announced as at least 1. */
  readonly xNotZero?: true;
  /** "Equip—Pay {3} or remove a counter from ~" (Gavel of the Righteous, CR 702.6a, 118.3), "Reconfigure—Pay {2} or {E}{E}{E}" (Razorfield Ripper, CR 702.151a, 601.2b): the other way to pay, which `cost` is the first of. */
  readonly orCost?: readonly IrCost[];
  /** "Equip Wizard {1}" (stage P67, D-220, CR 702.6c): the creature type of the creature the equip ability attaches to. */
  readonly quality?: string;
  /** "Escape—{4}{G}{U}, Exile a land you control, Exile five other cards from your graveyard." (Lunar Hatchling): the escape cost also exiles a land the caster controls. */
  readonly exilesLand?: true;
  /** "Equip commander {3}" (stage P70, D-259, CR 702.6c, 903.3): the equip ability attaches only to a creature that is a commander. */
  readonly commanderOnly?: true;
  /** "Equip legendary creature {3}" (issue 345, CR 702.6c, 205.4): the equip ability attaches only to a legendary creature. */
  readonly legendaryOnly?: true;
  /** "Protection from red and from blue" (stage P68, D-229, CR 702.16): the color words, as written, lowercase. */
  readonly colors?: readonly string[];
  /** "Protection from creatures" (Teysa, Envoy of Ghosts, CR 702.16a, 205.2a): the card types of a printed protection, as the engine's card type words. */
  readonly cardTypes?: readonly string[];
  /** "Protection from Robots" (Cybernetica Datasmith, CR 702.16a, 205.3m): the creature types of a printed protection, singular, as the engine's creature type words. */
  readonly subtypes?: readonly string[];
  /** "Protection from mana value 3 or greater" (Mistmeadow Skulk, CR 702.16a, 202.3): the comparison and the number of the quality. */
  readonly manaValue?: { readonly cmp: 'atLeast' | 'atMost' | 'equal'; readonly value: number };
  /** "Equip {2}. This ability costs {2} less to activate if you have one or fewer cards in hand." (Ahoy Mateys group 10, CR 601.2f, 602.2b): the reduction of the equip ability, as that of `IrRestriction.costReduction`. */
  readonly costReducedIf?: { readonly amount: IrAmount; readonly condition: IrCondition };
  /** "Equip {10}. This ability costs {X} less to activate, where X is the power of the creature it targets." (Belt of Giant Strength, CR 601.2f, 602.2b): the engine's `costReducedByTargetPower`. */
  readonly costReducedByTargetPower?: true;
  /** "... costs {1} less to activate for each color of the creature it targets." (Dragonfire Blade). */
  readonly costReducedByTargetColors?: true;
}

/**
 * How many modes a modal spell or ability has its controller choose (stage P19, CR 700.2): "choose one" is
 * 1 to 1, "choose two" 2 to 2, "choose one or both" 1 to 2 of exactly two modes, "choose one or more" 1 to
 * all of them (`'all'`). `widen` is "If you control a commander as you cast ~, you may choose both
 * instead": with the condition true, both of the two modes may be chosen.
 */
export interface IrModeChoice {
  readonly min: number;
  readonly max: number | 'all';
  /** "Choose X" (Doomsday Confluence, CR 107.3): the engine's `ModeChoice.countIsX`. */
  readonly countIsX?: true;
  /** "Choose up to five {P} worth of modes" (CR 700.2i): `max` counts pawprints; the pawprints of each bullet are its `IrModes.costs`. */
  readonly pawprints?: true;
  /** The wording only fits this many modes ("both"): any other number of bullets is not read. */
  readonly exactly?: number;
  readonly widen?: IrCondition;
  /** "you may choose two instead" (D-297, CR 700.2): the widened maximum, when the wording says a number; without it, every mode ("both"). */
  readonly widenTo?: number;
  /** "Choose one that hasn't been chosen this turn" (stage P34, D-152, CR 700.2): a mode this permanent chose earlier this turn is not offered. */
  readonly notRepeatedThisTurn?: true;
  /** "Choose one that hasn't been chosen": a mode this permanent chose while it was the same object is not offered. */
  readonly notRepeatedBySource?: true;
  /**
   * "Choose three. You may choose the same mode more than once." (D-344, CR 700.2d): the same mode may be chosen more than once; `max` may be more than the number
   * of bullets, and `min` is 0 for "Choose up to three. You may choose the same mode more than once.".
   */
  readonly repeatable?: true;
  /** "you may choose two" (CR 700.2b): no mode or exactly `max` of them, `min` is 0; the engine's `ModeChoice.allOrNone`. Only a triggered ability. */
  readonly allOrNone?: true;
  /** "Each mode must target a different player." (CR 700.2d): the engine's `ModeChoice.differentTargets`. */
  readonly differentTargets?: true;
  /** "Choose one at random —" (CR 700.2): the engine's `ModeChoice.random`, the mode is drawn from the seeded generator as the triggered ability goes on the stack. */
  readonly random?: true;
  /** "If you discarded a card this turn, you choose one instead." (Typhoid Mary, Fractured): the engine's `ModeChoice.randomUnlessDiscarded`, only with `random`. */
  readonly randomUnlessDiscarded?: true;
  /** "choose up to X, where X is the number of times you chose a mode for that spell" (Riku of Many Paths, CR 700.2): the engine's `ModeChoice.maxTriggerSpellModes`. */
  readonly maxTriggerSpellModes?: true;
}

/** The header line of a modal spell or ability ("Choose one —"), read by the `modal` rules. */
export interface IrModeHeader extends IrNode {
  readonly kind: 'modeHeader';
  readonly choose: IrModeChoice;
  /**
   * "Tiered" (D-433, CR 702.183a, 700.2h): every bullet starts with a name and the cost of the mode, "Cure — {0} — Target permanent gains ...": the
   * cost is paid as an additional cost when the mode is chosen. The modal reading takes the name and the cost off each bullet (`IrModes.costs`).
   */
  readonly costed?: true;
}

/**
 * The modes of a modal spell or ability (stage P19, CR 700.2): the header's choice and one body per
 * bullet, in printed order, with the bullet's text as written (`~` for the card). The span is the
 * whole modal text (header and bullets) and the rule the header rule's id.
 */
export interface IrModes extends IrNode {
  readonly choose: IrModeChoice;
  readonly modes: readonly IrBody[];
  readonly texts: readonly string[];
  /** Tiered (D-433, CR 702.183a): the mana symbols of each mode's cost, in the order of the bullets, from "Cure — {0} — ...". Absent for a modal text without costs. */
  readonly costs?: readonly (readonly string[])[];
}

export type IrAbility =
  | IrKeyword
  | (IrNode & {
      readonly kind: 'triggered';
      readonly trigger: IrTrigger;
      readonly interveningIf?: IrCondition;
      /** Empty (no sentences) when the ability is modal: its effects are in `modal`. */
      readonly body: IrBody;
      /** "When ~ enters, choose one —" and its bullets (stage P19, CR 700.2b). */
      readonly modal?: IrModes;
      /**
       * "..., you may pay {1}. When you do, choose one —" and its bullets (Hylda deck group 1, D-511, CR 603.12, 700.2b): the body is the sentences before "When you do" (the
       * offer to pay) and these are the modes of the reflexive ability the payment creates.
       */
      readonly reflexiveModal?: IrModes;
      /**
       * "• Khans — At the beginning of your upkeep, ..." (stage P34, D-152, CR 607.2d): the name of the option of the choice "As ~ enters,
       * choose Khans or Dragons" that the ability is linked to; it works only while the permanent has that option chosen.
       */
      readonly option?: string;
    })
  | (IrNode & {
      readonly kind: 'activated';
      readonly costs: readonly IrCost[];
      /** Empty (no sentences) when the ability is modal: its effects are in `modal`. */
      readonly body: IrBody;
      readonly restrictions: readonly IrRestriction[];
      /** "Boast — {cost}: ..." (CR 702.142a): activate only if this creature attacked this turn, and only once each turn. */
      readonly boast?: true;
      /** "Forecast — {cost}, Reveal this card from your hand: ..." (CR 702.57b): only during your upkeep and only once each turn; the card stays revealed. */
      readonly forecast?: true;
      /** "{2}, {T}: Choose one —" and its bullets (stage P19, CR 700.2a). */
      readonly modal?: IrModes;
    })
  | (IrNode & { readonly kind: 'static'; readonly statement: IrStatic })
  // "If ~ would ..., instead ..."; `instead` is absent for "~ enters tapped" (CR 614.1c, 614.1d)
  | (IrNode & {
      readonly kind: 'replacement';
      readonly event: IrClause;
      readonly instead?: IrBody;
    })
  | (IrNode & { readonly kind: 'spell'; readonly body: IrBody })
  // A modal spell: an instant or sorcery whose text is "Choose one —" and its bullets (stage P19).
  | (IrModes & { readonly kind: 'modal' });

/** Every `IrAmount` kind, as the words the `kind` field takes. */
const AMOUNT_KINDS: ReadonlySet<string> = new Set([
  'number',
  'x',
  'countOf',
  'powerOf',
  'manaValueOf',
  'colorsOf',
  'colorsAmong',
  'cardTypesAmong',
  'creatureTypesAmong',
  'basicLandTypesAmong',
  'planeswalkerTypesAmong',
  'counterKindsAmong',
  'greatestSharedCreatureType',
  'differentNamesAmong',
  'greatestLifeTotal',
  'differentPowersAmong',
  'timesKicked',
  'timesMutated',
  'lifeLostThisWay',
  'lifeLostThisTurn',
  'attackersOfAffected',
  'cardsInHandOfAffected',
  'lifeGainedThisTurn',
  'controllerLifeLostThisTurn',
  'opponentsLifeLostThisTurn',
  'lifeBelowStarting',
  'lifeGainedOrLostThisTurn',
  'enteredThisTurn',
  'diedThisTurn',
  'cardsDrawnThisTurn',
  'greatestCardsDrawnByAnOpponent',
  'cardsDiscardedThisTurn',
  'greatestDamageThisTurn',
  'creaturesAttackedThisTurn',
  'creaturesDealtCombatDamageThisTurn',
  'opponentsAttackedThisTurn',
  'opponentsCombatDamagedThisTurn',
  'energyPaidOrLostThisTurn',
  'revealedCard',
  'experienceCounters',
  'damageDealtToOpponentsThisTurn',
  'radCounters',
  'countersAmongPlayersAndPermanents',
  'energyCounters',
  'partySize',
  'greatestNoted',
  'spellsCastThisTurn',
  'greatestManaValueCast',
  'totalManaValueCast',
  'cardsToGraveyardThisTurn',
  'toughnessOf',
  'countersOn',
  'countersOnGroup',
  'aggregate',
  'attackersGreatestPower',
  'greatestAmongSacrificed',
  'devotion',
  'commanderColors',
  'opponentCount',
  'playersLost',
  'linkedExileNameCount',
  'graveyardsWithAtLeast',
  'perEvery',
  'opponentsPoison',
  'affectedControllerPoison',
  'playerCount',
  'commanderManaValue',
  'commanderCasts',
  'damageDealtToThisTurn',
  'damageToThisThisTurn',
  'greatestCountOfAnOpponent',
  'half',
  'multiple',
  'minus',
  'sum',
  'extreme',
  'difference',
  'opponentsWithMore',
  'chosenPlayerLead',
  'statGapToMost',
  'thisWay',
  'triggerDamage',
  'dieResult',
  'otherDieResult',
  'sacrificedToughness',
  'amassedArmyPower',
  'lifePaidAsEntered',
  'countersRemovedAsCost',
  'triggerTargetCount',
  'triggerAttackerCount',
  'blockersOfTriggerSubject',
  'triggerDamagedPlayerCount',
  'cardTypesAmongThoseCards',
  'shortfall',
  'exiledStillThere',
  'movedCount',
  'movedTotal',
  // Grime Gorger (CR 608.2c): "for each card exiled this way" in an effect; `lowerClauses` refuses it unless the instruction before it exiled cards.
  'exiledAsCost',
  'exiledNonType',
  'coinFlipsWon',
  'aurasAttachedToIt',
  'manaSpent',
  'votesFor',
]);

/** Whether a clause argument is an amount (stage P28: every kind of `IrAmount`). */
export function isIrAmount(arg: IrArg): arg is IrAmount {
  return AMOUNT_KINDS.has(arg.kind);
}

/** The nouns an amount names, in text order: what it counts or reads, and what its parts name. */
export function nounsOfAmount(amount: IrAmount): IrNoun[] {
  switch (amount.kind) {
    case 'countOf':
    case 'powerOf':
    case 'manaValueOf':
    case 'toughnessOf':
    case 'countersOn':
    case 'countersOnGroup':
    case 'aggregate':
    case 'colorsAmong':
    case 'creatureTypesAmong':
    case 'basicLandTypesAmong':
    case 'planeswalkerTypesAmong':
    case 'counterKindsAmong':
    case 'greatestSharedCreatureType':
    case 'differentPowersAmong':
      return [amount.of];
    case 'cardTypesAmong':
      return amount.also === undefined ? [amount.of] : [amount.of, amount.also];
    case 'half':
    case 'multiple':
    case 'minus':
    case 'perEvery':
      return nounsOfAmount(amount.of);
    case 'difference':
    case 'extreme':
    case 'sum':
      return amount.of.flatMap(nounsOfAmount);
    default:
      return [];
  }
}

/** Every noun of a clause, in text order: the arguments, lists and `of` links, not nested quotes. */
export function nounsOfClause(clause: IrClause): IrNoun[] {
  const out: IrNoun[] = [];
  const visit = (noun: IrNoun) => {
    out.push(noun);
    if (noun.of !== undefined) visit(noun.of);
    for (const member of noun.members ?? []) visit(member);
    const c = noun.filter.controller;
    if (typeof c === 'object') visit(c.noun);
  };
  for (const arg of Object.values(clause.args)) {
    if (arg.kind === 'noun') visit(arg);
    else if (arg.kind === 'nounList') for (const item of arg.items) visit(item);
    else if (isIrAmount(arg)) for (const noun of nounsOfAmount(arg)) visit(noun);
  }
  // "unless that player pays {1}": the player who pays.
  if (clause.condition?.test.kind === 'unlessPays') visit(clause.condition.test.who);
  if (clause.condition?.test.kind === 'unlessDealsDamage') visit(clause.condition.test.who);
  return out.sort((a, b) => a.span.start - b.span.start);
}

/** What a source must be for `cantBeTargetedBySources` to stop it: the engine's `SourceQuality`, with the colors and card types as words. */
export interface IrSourceQuality {
  readonly colors?: readonly string[];
  readonly notColors?: readonly string[];
  readonly types?: readonly string[];
}
