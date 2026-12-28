/**
 * Noun phrases to engine selectors and target declarations (CR 115). A target noun must have been
 * numbered by the binding pass: its `ref` is the target id.
 */
import {
  type Amount,
  type AttackedBySelector,
  BASIC_LAND_TYPES,
  CARD_TYPES,
  type CardType,
  type Color,
  type Keyword,
  type NumberComparison,
  type ObjectFilter,
  type ObjectRef,
  type ObjectSelector,
  type PlayerSelector,
  SUPERTYPES,
  type Subtype,
  type Supertype,
  type TargetSpec,
  type TriggerDamagedRecipientSelector,
} from '@commander-arena/engine';
import type { IrFilter, IrNoun, IrNounList } from '../ir/types';
import { isGrantable, keywordKind } from '../rules/keyword/vocabulary';
import { type FeatureRef, missingFeatures } from './features';
import type { LowerContext, LowerFailure, LowerResult } from './types';

const COLOR_LETTERS: Readonly<Record<string, Color>> = {
  white: 'W',
  blue: 'U',
  black: 'B',
  red: 'R',
  green: 'G',
};

/** The engine color for a color word ("white" is W), or undefined for a word that is not one. */
export function colorLetter(word: string): Color | undefined {
  return COLOR_LETTERS[word];
}

/** The selector each noun kind lowers to, as the feature it needs. */
export const SELECTOR_NEEDS: Readonly<Partial<Record<IrNoun['det'], FeatureRef>>> = {
  self: 'selector:this',
  // "sacrifice a creature": the acting player chooses among the permanents that match.
  a: 'selector:choose',
  target: 'selector:target',
  each: 'selector:each',
  you: 'selector:you',
  eachPlayer: 'selector:eachPlayer',
  eachOpponent: 'selector:eachOpponent',
  controllerOf: 'selector:controllerOf',
  ownerOf: 'selector:ownerOf',
  triggerSubject: 'selector:triggerSubject',
  triggerActor: 'selector:triggerActor',
  // Stage P29 (D-133): "the sacrificed creature", what the cost of this activated ability sacrificed.
  sacrificed: 'selector:sacrificedCost',
  // Stage P28 (D-131): "you and target opponent each" (several players at once), "defending player" (CR 508.5).
  players: 'selector:all',
  defendingPlayer: 'selector:defendingPlayer',
  // "the player to your right" (Hithlain Rope).
  playerToRight: 'selector:playerToYourRight',
  // "the chosen player" of "As ~ enters, choose a player" (Stuffy Doll).
  enteredChosenPlayer: 'selector:enteredChosenPlayer',
  otherEnteredChosenPlayer: 'selector:otherEnteredChosenPlayer',
  // "enchanted player" of an Aura that enchants a player (Fraying Sanity).
  enchantedPlayer: 'selector:enchantedPlayer',
  // Stage P33 (D-150): "this card".
  thisCard: 'selector:thisCard',
  // Stage P52 (D-210): "each player who discarded a card this way".
  discardedThisWay: 'selector:discardedThisWay',
  // Chandra, Fire of Kaladesh: "each player dealt damage this way".
  damagedThisWay: 'selector:damagedThisWay',
  // CR 701.21a: "each player who can't" after a sacrifice (Plaguecrafter).
  couldntSacrificeThisWay: 'selector:couldntSacrificeThisWay',
  // CR 701.21a: "each player who sacrificed a creature this way".
  sacrificedThisWay: 'selector:sacrificedThisWay',
  // D-269: "each player ~ attacked this turn" (CR 508.6).
  attackedPlayers: 'selector:attackedPlayers',
  // CR 603.2c: "each of those opponents" of a damage batch trigger to your opponents (Breeches).
  triggerDamagedPlayers: 'selector:triggerDamagedPlayers',
  // CR 508.6, 603.2c: "those players" of an attack batch trigger with "one or more players" (Zurzoth).
  triggerAttackedPlayers: 'selector:triggerAttackedPlayers',
  // CR 120.2a: "each opponent dealt combat damage this game by a creature named ~".
  combatDamagedByNamed: 'selector:combatDamagedByNamed',
  // CR 119.3: "each opponent who lost life this turn"; CR 120.2a: "each opponent who was dealt combat damage by ~ this turn".
  lostLifeThisTurn: 'selector:lostLifeThisTurn',
  // CR 121.1: "each opponent who drew two or more cards this turn".
  playersWithTurnCount: 'selector:playersWithTurnCount',
  // CR 122.1: "each opponent who has three or more poison counters" (corrupted).
  playersWithPoison: 'selector:playersWithPoison',
  playersWithCardsInHand: 'selector:playersWithCardsInHand',
  // CR 119.1: "each opponent whose life total is less than half their starting life total".
  lifeBelowHalfStarting: 'selector:lifeBelowHalfStarting',
  combatDamagedThisTurn: 'selector:combatDamagedThisTurn',
  // CR 102.1: "each player who controls a creature with power 4 or greater".
  eachPlayerControlling: 'selector:eachPlayerControlling',
  // CR 109.4: "each opponent who controls one or more of those permanents".
  eachControllerOfThose: 'selector:eachControllerOf',
  // CR 102.1: "the number of players who control more lands than you".
  eachPlayerControllingMore: 'selector:eachPlayerControllingMore',
  // CR 102.1: "each player who controls fewer lands than the player who controls the most lands".
  eachPlayerWithFewerThanMost: 'selector:eachPlayerWithFewerThanMost',
  // CR 102.1: "each player who controls the most lands".
  eachPlayerWithMost: 'selector:eachPlayerWithMost',
};

/** Features a noun can need beyond its selector kind. */
export const NOUN_EXTRA_NEEDS: readonly FeatureRef[] = [
  'selector:chosenType',
  'selector:chosen',
  'selector:chosenColor',
  'selector:statIsChosenNumber',
  'selector:chosenPlaneswalkerType',
  'selector:thisSpell',
  'selector:anyTarget',
  'selector:anyOf',
  'selector:controllerRef',
  'selector:powerGreaterThan',
  'selector:powerLessThan',
  'selector:sameNameAs',
  'selector:eachPlus',
  'selector:bound',
  'selector:ownerRef',
  'selector:power',
  'selector:toughness',
  'selector:manaValue',
  'selector:manaCostOneOf',
  'selector:attackingYou',
  'selector:attackingOpponents',
  'selector:attackingTriggerAttacked',
  'selector:attackingOrBlocking',
  'selector:attackingChosenPlayer',
  'selector:damageSource',
  'selector:token',
  'selector:nontoken',
  'selector:notSubtypes',
  'selector:outlaw',
  'selector:notSupertypes',
  'selector:colorless',
  'selector:notColors',
  'selector:keywords',
  // Quantum Quandrix deck (Ruxa, Patient Professor): "with no abilities", the engine's `ObjectFilter.noAbilities`.
  'selector:noAbilities',
  // Vampiric Bloodline deck (Midnight Arsonist): "without mana abilities", the engine's `ObjectFilter.noManaAbilities`.
  'selector:noManaAbilities',
  // Niko Defies Destiny: "foretold card you own in exile" and "card with foretell", the engine's `ObjectFilter.foretold` and `hasForetell`.
  'selector:foretold',
  'selector:hasForetell',
  // Enhanced Evolution deck (Otrimi, the Ever-Playful): "creature card with mutate", the engine's `ObjectFilter.hasMutate`.
  'selector:hasMutate',
  'selector:hasCycling',
  // Midnight Hunt Commander deck (Moonsilver Key): "an artifact card with a mana ability", the engine's `ObjectFilter.hasManaAbility`.
  'selector:hasManaAbility',
  // Magewright's Stone: "that has an activated ability with {T} in its cost", the engine's `ObjectFilter.hasTapAbility`.
  'selector:hasTapAbility',
  'selector:triggerPlayer',
  'selector:triggerAttackedPlayer',
  'selector:triggerDamagedPlayers',
  'selector:sacrificedCost',
  'selector:discardedCost',
  'selector:thisCard',
  'selector:anyNumber',
  // Hylda group 3: "any number of target tapped creatures with different controllers" (`TargetSpec.differentControllers`).
  'selector:differentControllers',
  'selector:differentManaValues',
  // Guff Rewrites History: "for each player, choose target ... that player controls" (`TargetSpec.everyController`).
  'selector:everyController',
  // V.A.T.S.: "any number of target creatures with equal toughness" (`TargetSpec.equalToughness`).
  'selector:equalToughness',
  // Secret Tunnel: "two target creatures you control that share a creature type" (`TargetSpec.shareCreatureType`).
  'selector:shareCreatureType',
  // Rampaging Yao Guai: "any number of target artifacts and/or enchantments with total mana value X or less" (`TargetSpec.totalManaValueAtMost`).
  'selector:totalManaValueAtMost',
  // Waste Management: "up to two target cards from a single graveyard" (`TargetSpec.singleGraveyard`).
  'selector:singleGraveyard',
  // Ringsight: "a card that shares a color with a legendary creature you control" (`ObjectFilter.sharesColorWith`).
  'selector:sharesColorWith',
  // Breaking of the Fellowship: "another target creature that player controls" (`TargetSpec.sameControllerAs`).
  'selector:sameControllerAs',
  // Bladegriff Prototype: "target nonland permanent of that player's choice" (`TargetSpec.chosenBy`).
  'selector:targetChosenBy',
  // Explosion of Riches: "target opponent chosen at random from among your opponents" (`TargetSpec.random`).
  'selector:targetRandom',
  'selector:atLeastOne',
  'selector:upToThatMany',
  // D-513: "tap up to X target nonland permanents, where X is the number of cards looked at while scrying this way" (`TargetSpec.upToTriggerAmount`).
  'selector:upToTriggerAmount',
  // CR 107.3c, 603.3d: "return up to X target Zombie cards from your graveyard to the battlefield, where X is the number of opponents you have" (`TargetSpec.upToAmount`).
  'selector:upToAmount',
  // Geth's Summons: "for each opponent who has three or more poison counters as you cast ~, put up to one target creature card from that player's graveyard ..." (`TargetSpec.opponentsWithPoisonAtLeast`).
  'selector:opponentsWithPoison',
  // D-386: "X target creature cards from your graveyard" (`TargetSpec.countX`).
  'selector:countX',
  // Crackle with Power: "each of up to X targets" in a spell, any target (`TargetSpec.countX` with `min` 0 and `anyTarget`).
  'selector:countXAnyTarget',
  // Comet Storm: "choose any target, then choose another target for each time ~ was kicked" (`TargetSpec.countKicks`).
  'selector:countKicks',
  'selector:greatest',
  'selector:least',
  'selector:chooseDealtCombatDamageToYou',
  'selector:chooseFractionOfOwn',
  'selector:giftRecipient',
  'selector:attacking',
  'selector:colorCount',
  'selector:manaValueX',
  'selector:controllerDamagedBySource',
  'selector:attackedBy',
  'selector:triggerDamagedRecipient',
  'selector:hasCounter',
  'selector:nonbasicLandType',
  'selector:noCounter',
  'selector:countersAtLeast',
  'selector:commander',
  'selector:enteredThisTurn',
  'selector:notEnteredThisTurn',
  'selector:enteredUnderYourControl',
  'selector:selfOrPaired',
  'selector:dealtDamageThisTurn',
  'selector:dealtDamageBySourceThisTurn',
  'selector:dealtDamageThisTurnBy',
  'selector:turnedFaceUpThisTurn',
  'selector:attackedThisTurn',
  'selector:notAttackedThisTurn',
  'selector:dealtDamageToYouThisTurn',
  'selector:controllerDealtCombatDamageByAtLeast',
  'selector:modified',
  // CR 701.15b: "a goaded creature".
  'selector:goaded',
  // CR 701.60a: "a suspected creature", "goaded and/or suspected creatures".
  'selector:suspected',
  'selector:goadedOrSuspected',
  // CR 708.2: "a face-down permanent", "a face-up creature".
  'selector:faceDown',
  // CR 201.2 (Mocking Doppelganger): "with the same name as ~", in the subject of a static ability.
  'selector:sameNameAsSource',
  // D-426 (Danitha group 3): "Aura attached to it", "creatures that aren't enchanted", "target enchanted creature".
  'selector:attachedTo',
  'selector:enchanted',
  'selector:equipped',
  'selector:enchantedOrEquipped',
  'selector:hasAttached',
  'selector:enchantedByYou',
  'selector:enchantedByOther',
  'selector:notOwnedByYou',
  'selector:notOwnedByController',
  'selector:ownedByYou',
  'selector:hostOfSource',
  // D-437 (Feather group 3): "a spell that targets ~" and "that targets only ~" (CR 115.1, 115.9c).
  'selector:isSource',
  'selector:targetsOnly',
  // Radiant Performer (CR 115.9c): "target spell or ability that targets only a single permanent or player".
  'selector:targetsOnlyPermanentOrPlayer',
  'selector:powerAboveBase',
  'selector:toughnessAbovePower',
  'selector:powerDiffersFromBase',
  'selector:basePowerIs',
  'selector:baseToughnessIs',
  'selector:basePowerOrToughnessIs',
  'selector:basePowerOrToughnessAtMost',
  'selector:named',
  'selector:sharesCreatureTypeWith',
  'selector:sharesCreatureTypeWithSource',
  'selector:sharesCreatureTypeWithSacrificed',
  'selector:otherThanTriggerSubject',
  'selector:chooseFromTriggerSources',
  'selector:sharesCardTypeWith',
  'selector:eachOtherOpponent',
  'selector:eachPlayerExcept',
  'selector:discardedThisWay',
  'selector:damagedThisWay',
];

function failure(noun: IrNoun, needs: readonly FeatureRef[]): LowerFailure {
  return { ok: false, needs, at: noun.span, rule: noun.rule };
}

/**
 * The number of targets "where X is ..." defines (CR 107.3c, 603.3d): lowered through the definition of the sentence, with `asActivatedX` set for the number of targets of an activated
 * ability (Endurance Bobblehead, CR 602.2b), the one place an X defined "as you activate this ability" is read.
 */
function lowerDefinedX(
  defined: LowerContext['xIs'],
  ctx: LowerContext,
  noun: IrNoun,
): LowerResult<Amount> {
  if (defined?.lower === undefined) return failure(noun, []);
  ctx.asActivatedX = true;
  try {
    return defined.lower();
  } finally {
    ctx.asActivatedX = false;
  }
}

/** Checks the features of `refs`; a failure at `noun` names the missing ones. */
function gate(noun: IrNoun, refs: readonly FeatureRef[]): LowerFailure | null {
  const missing = missingFeatures(refs);
  return missing.length > 0 ? failure(noun, missing) : null;
}

/** The items of an operand: one noun, or the nouns of a list. */
export function itemsOf(operand: IrNoun | IrNounList): readonly IrNoun[] {
  return operand.kind === 'noun' ? [operand] : operand.items;
}

function lowerFilterAt(
  filter: IrFilter,
  noun: IrNoun,
  inner: boolean,
  /** D-437: a member of a disjunction of spells (the outer filter is on the stack): it may read what the spell targets. */
  stackMember = false,
  /** D-646: the filter of what a spell targets: matched against the permanent that is the target, so "modified" may be read in it although it is not the filter of the noun itself. */
  aimed = false,
): LowerResult<ObjectFilter> {
  const rule = noun.rule;
  const bad = (needs: readonly FeatureRef[]): LowerResult<ObjectFilter> => ({
    ok: false,
    needs,
    at: noun.span,
    rule,
  });
  if (typeof filter.controller === 'object') return bad(['selector:controllerRef']);
  // CR 208.1, 608.2c: "with power greater than target creature's power" is read by the group of an effect (`selectorOf`), where the targets are known.
  if (filter.powerGreaterThanNoun !== undefined) return bad(['selector:powerGreaterThan']);
  if (filter.powerLessThanNoun !== undefined) return bad(['selector:powerLessThan']);
  if (filter.sameNameAsNoun !== undefined) return bad(['selector:sameNameAs']);
  // Reunion of the House (CR 208.1): "with total power 10 or less" is a limit on the targets of a slot together, which `declareTarget` takes off the filter first.
  if (filter.totalPowerAtMost !== undefined) return bad(['selector:totalPowerAtMost']);
  if (filter.totalManaValueAtMost !== undefined) return bad(['selector:totalManaValueAtMost']);
  // D-656: "named ~" is read by the group of an effect (`selectorOf`) with the card's own name; anywhere else there is no name to give it.
  if (filter.namedSelf === true) return bad([]);
  const types = filter.types ?? [];
  const notTypes = filter.notTypes ?? [];
  if (![...types, ...notTypes].every((t) => (CARD_TYPES as readonly string[]).includes(t))) {
    return bad([]);
  }
  const supertypes = filter.supertypes ?? [];
  if (!supertypes.every((t) => (SUPERTYPES as readonly string[]).includes(t))) return bad([]);
  const notSupertypes = filter.notSupertypes ?? [];
  if (!notSupertypes.every((t) => (SUPERTYPES as readonly string[]).includes(t))) return bad([]);
  const colors: Color[] = [];
  for (const word of filter.colors ?? []) {
    const letter = COLOR_LETTERS[word];
    if (letter === undefined) return bad([]);
    colors.push(letter);
  }
  const notColors: Color[] = [];
  for (const word of filter.notColors ?? []) {
    const letter = COLOR_LETTERS[word];
    if (letter === undefined) return bad([]);
    notColors.push(letter);
  }
  let anyOf: ObjectFilter[] | undefined;
  if (filter.anyOf !== undefined) {
    const missing = missingFeatures(['selector:anyOf']);
    if (missing.length > 0) return bad(missing);
    anyOf = [];
    for (const member of filter.anyOf) {
      const lowered = lowerFilterAt(
        member,
        noun,
        true,
        filter.zone === 'stack' || filter.stackKind !== undefined,
        noun.det === 'each' && !inner,
      );
      if (!lowered.ok) return lowered;
      anyOf.push(lowered.value);
    }
  }
  // D-100, D-566: chosen-type filters read an entry choice or a type selected as this resolves.
  let chosen:
    | { chosenType: true }
    | { chosenColor: true }
    | { chosenPlaneswalkerType: true }
    | { notChosenType: true }
    | { statIsChosenNumber: true }
    | Record<string, never> = {};
  if (filter.notChosenType === true) {
    const missing = missingFeatures(['selector:chosenType']);
    if (missing.length > 0) return bad(missing);
    chosen = { notChosenType: true };
  } else if (
    filter.chosen === 'type' &&
    filter.types?.length === 1 &&
    filter.types[0] === 'planeswalker'
  ) {
    // CR 205.3j, 607.2d: "planeswalkers you control of the chosen type" is the planeswalker type the source chose as it entered.
    const missing = missingFeatures(['selector:chosenPlaneswalkerType']);
    if (missing.length > 0) return bad(missing);
    chosen = { chosenPlaneswalkerType: true };
  } else if (filter.chosen === 'number') {
    const missing = missingFeatures(['selector:statIsChosenNumber']);
    if (missing.length > 0) return bad(missing);
    chosen = { statIsChosenNumber: true };
  } else if (filter.chosen !== undefined) {
    const feature = filter.chosen === 'type' ? 'selector:chosenType' : 'selector:chosenColor';
    const missing = missingFeatures([feature]);
    if (missing.length > 0) return bad(missing);
    chosen = filter.chosen === 'type' ? { chosenType: true } : { chosenColor: true };
  }
  // CR 607.2d: "players who chose war" reads the answers to the source's "each player chooses".
  if (filter.controllerChose !== undefined) {
    const missing = missingFeatures(['selector:controllerChose']);
    if (missing.length > 0) return bad(missing);
  }
  // D-111: "with power 4 or greater", "with mana value 3 or less": the engine's comparisons.
  const compared: Partial<Record<'power' | 'toughness' | 'manaValue', NumberComparison>> = {};
  for (const key of ['power', 'toughness', 'manaValue'] as const) {
    const comparison = filter[key];
    if (comparison === undefined) continue;
    const missing = missingFeatures([`selector:${key}`]);
    if (missing.length > 0) return bad(missing);
    compared[key] = { cmp: comparison.cmp, value: comparison.value };
  }
  // D-133 (stage P29): "nontoken" (CR 111.1), "non-Zombie" (CR 205.3d), "colorless" (CR 105.2c), "with flying".
  const parts: FeatureRef[] = [];
  if (filter.token !== undefined) parts.push(filter.token ? 'selector:token' : 'selector:nontoken');
  if (filter.notSubtypes !== undefined) parts.push('selector:notSubtypes');
  // CR 700.12: "outlaw" and "non-outlaw", the engine's `outlaw`.
  if (filter.outlaw !== undefined) parts.push('selector:outlaw');
  // D-135 (stage P30): "nonbasic land" (CR 205.4), the engine's `notSupertypes`.
  if (filter.notSupertypes !== undefined) parts.push('selector:notSupertypes');
  if (filter.colorless === true) parts.push('selector:colorless');
  // CR 105.2: "nonblack", the engine's `notColors`.
  if (notColors.length > 0) parts.push('selector:notColors');
  const keywordsOf = (words: readonly string[] | undefined): Keyword['kind'][] | null => {
    const kinds: Keyword['kind'][] = [];
    for (const word of words ?? []) {
      // Runic Repetition (CR 702.34a): "a card with flashback" is a card whose abilities have the keyword (the engine's `keywords` reads every keyword ability).
      if (
        word === 'toxic' ||
        word === 'flash' ||
        word === 'cascade' ||
        word === 'convoke' ||
        word === 'flashback'
      ) {
        kinds.push(word);
        continue;
      }
      // CR 702.124m: "a card with doctor's companion" (An Unearthly Child).
      if (word === "doctor's companion") {
        kinds.push('doctorsCompanion');
        continue;
      }
      const kind = keywordKind(word);
      if (kind === undefined || !isGrantable(kind)) return null;
      kinds.push(kind);
    }
    return kinds;
  };
  const keywords = keywordsOf(filter.keywords);
  const notKeywords = keywordsOf(filter.notKeywords);
  if (keywords === null || notKeywords === null) return bad([]);
  // CR 702.14a (Stormtide Leviathan): "without flying or islandwalk": the land types of the landwalks lacked, each a basic land type.
  const notLandwalks = filter.notLandwalks ?? [];
  if (notLandwalks.some((t) => !Object.hasOwn(BASIC_LAND_TYPES, t))) return bad([]);
  if (keywords.length > 0 || notKeywords.length > 0 || notLandwalks.length > 0) {
    parts.push('selector:keywords');
  }
  // CR 113.12 (Ruxa, Patient Professor): "with no abilities".
  if (filter.noAbilities === true) parts.push('selector:noAbilities');
  // CR 605.1 (Midnight Arsonist): "without mana abilities".
  if (filter.noManaAbilities === true) parts.push('selector:noManaAbilities');
  // CR 702.143c-d, 702.143a (Niko Defies Destiny): "foretold card", "card with foretell".
  if (filter.foretold === true) parts.push('selector:foretold');
  if (filter.hasForetell === true) parts.push('selector:hasForetell');
  // CR 702.140a (Otrimi, the Ever-Playful): "creature card with mutate".
  if (filter.hasMutate === true) parts.push('selector:hasMutate');
  if (filter.hasCycling === true) parts.push('selector:hasCycling');
  // CR 605.1 (Moonsilver Key): "with a mana ability".
  if (filter.hasManaAbility === true) parts.push('selector:hasManaAbility');
  // CR 602.1a (Magewright's Stone): "an activated ability with {T} in its cost".
  if (filter.hasTapAbility === true) parts.push('selector:hasTapAbility');
  // D-139 (stage P31): "attacking creatures" (CR 508.1k), a number of colors (CR 105.2).
  if (filter.attacking === true) parts.push('selector:attacking');
  if (filter.notAttacking === true) parts.push('selector:notAttacking');
  if (filter.blocking === true) parts.push('selector:blocking');
  if (filter.blockingAttached === true) parts.push('selector:blockingAttached');
  if (filter.blockedBySource === true) parts.push('selector:blockedBySource');
  if (filter.unblocked === true) parts.push('selector:unblocked');
  if (filter.powerLessThanSource === true) parts.push('selector:powerLessThanSource');
  if (filter.powerAtMostSource === true) parts.push('selector:powerAtMostSource');
  // "with lesser mana value" is read only by the target of a trigger (`declareTarget`), which takes the flag off; anywhere else the comparison would be dropped.
  if (filter.lesserThanTriggerSubject === true) return bad([]);
  if (filter.manaValueBelowSourcePower === true) parts.push('selector:manaValueBelow');
  if (filter.manaValueBelowRevealedCard === true)
    parts.push('selector:manaValueBelow', 'amount:revealedCard');
  if (filter.powerGreaterThanSource === true) parts.push('selector:powerGreaterThanSource');
  if (filter.sharesColorWithTriggerMana === true) {
    parts.push('selector:sharesColorWithTriggerMana');
  }
  // CR 725.1: "creatures the monarch controls" (the blockers of a `cantBeBlockedBy`).
  if (filter.controller === 'monarch') parts.push('selector:monarchController');
  // CR 607.2d (Sewer Nemesis): "cards in the chosen player's graveyard", read from what the permanent chose as it entered.
  if (filter.controller === 'chosenPlayer') parts.push('selector:chosenPlayerController');
  // CR 303.4m (Curse of Conformity): "creatures enchanted player controls", read from the Aura that enchants a player.
  if (filter.controller === 'enchantedPlayer') parts.push('selector:enchantedPlayerController');
  if (filter.colorCount !== undefined) parts.push('selector:colorCount');
  // "With mana value X" and "whose controller was dealt combat damage by ~ this turn" read the ability that resolves (its X, its
  // source): the engine reads them in the `each` selector of an effect only, so a target or a member of a choice is not lowered.
  const resolving = filter.manaValueX === true || filter.controllerDamagedBySource === true;
  // D2 group (CR 107.3a, 601.2b, 601.2c): "target creature with mana value X" reads the X announced before the targets are chosen; the engine reads it in the target
  // slot of a spell's own text (`validateCard` refuses it anywhere else).
  const aimedAtX =
    filter.manaValueX === true &&
    filter.controllerDamagedBySource !== true &&
    noun.det === 'target';
  if (resolving && (inner || (noun.det !== 'each' && !aimedAtX))) return bad([]);
  if (filter.manaValueX === true) parts.push('selector:manaValueX');
  if (filter.manaValueTriggerAmount === true) parts.push('selector:manaValueTriggerAmount');
  if (filter.controllerDamagedBySource === true) parts.push('selector:controllerDamagedBySource');
  // D-145 (stage P32): "with a counter on it" (CR 122.1) and "commander" (CR 903.3).
  if (filter.hasCounter !== undefined) parts.push('selector:hasCounter');
  if (filter.nonbasicLandType === true) parts.push('selector:nonbasicLandType');
  if (filter.noCounter !== undefined) parts.push('selector:noCounter');
  if (filter.countersAtLeast !== undefined) parts.push('selector:countersAtLeast');
  if (filter.commander !== undefined) parts.push('selector:commander');
  if (filter.notCommander === true) parts.push('selector:notCommander');
  // CR 113.6 (Animal Friend): "other than ¤", the permanent that gives the quoted ability.
  if (filter.notGranter === true) parts.push('selector:notGranter');
  if (filter.isSelf === true) parts.push('selector:isSource');
  // D-180 (stage P37): "that was put there from the battlefield this turn" (CR 700.4), a card of a graveyard (the engine reads it of the filter of
  // a target or an `each` selector, never of a member of a choice).
  if (filter.putFromBattlefieldThisTurn === true) {
    if (inner) return bad([]);
    parts.push('selector:putFromBattlefieldThisTurn');
  }
  if (filter.putIntoGraveyardThisTurn === true) {
    if (inner) return bad([]);
    parts.push('selector:putIntoGraveyardThisTurn');
  }
  if (filter.discardedOrFromLibraryThisTurn === true) {
    if (inner) return bad([]);
    parts.push('selector:discardedOrFromLibraryThisTurn');
  }
  if (filter.putFromLibraryThisTurn === true) {
    if (inner) return bad([]);
    parts.push('selector:putFromLibraryThisTurn');
  }
  if (filter.milledThisTurn === true) {
    if (inner) return bad([]);
    parts.push('selector:milledThisTurn');
  }
  // D-235: "spells you cast from anywhere other than your hand" (CR 601.2a), a spell on the stack.
  if (filter.notCastFromHand === true) {
    if (inner) return bad([]);
    parts.push('selector:notCastFromHand');
  }
  // Wash Away: "a spell that wasn't cast from its owner's hand", a spell on the stack.
  if (filter.notCastFromOwnersHand === true) {
    if (inner) return bad([]);
    parts.push('selector:notCastFromOwnersHand');
  }
  // D-638: "an instant or sorcery spell ... from your hand" (CR 601.2a), a spell on the stack.
  if (filter.castFromHand === true) {
    if (inner) return bad([]);
    parts.push('selector:castFromHand');
  }
  // Issue 102 (River Kelpie): "a spell cast from a graveyard" (CR 601.2a), a spell on the stack.
  if (filter.castFromGraveyard === true) {
    if (inner) return bad([]);
    parts.push('selector:castSpellFromGraveyard');
  }
  // Exit from Exile deck: "a spell cast from exile" (CR 601.2a), a spell on the stack.
  if (filter.castFromExile === true) {
    if (inner) return bad([]);
    parts.push('selector:castSpellFromExile');
  }
  // Melek, Izzet Paragon: "a spell you cast from your library" (CR 601.2a, 401.1), a spell on the stack.
  if (filter.castFromLibrary === true) {
    if (inner) return bad([]);
    parts.push('selector:castSpellFromLibrary');
  }
  // Emet-Selch of the Third Seat: "spells you cast from your graveyard" (CR 601.2a, 404.1), a spell on the stack.
  if (filter.castFromOwnGraveyard === true) {
    if (inner) return bad([]);
    parts.push('selector:castFromOwnGraveyard');
  }
  // Thryx, the Sudden Storm: "spells you cast ... can't be countered" (CR 601.2a, 707.10), a spell on the stack that was cast.
  if (filter.wasCast === true) {
    if (inner) return bad([]);
    parts.push('selector:wasCast');
  }
  // Doc Aurlock, Grizzled Genius: "spells you cast from your graveyard or from exile" (CR 601.2a, 404.1, 406.1), a spell on the stack.
  if (filter.castFromOwnGraveyardOrExile === true) {
    if (inner) return bad([]);
    parts.push('selector:castFromOwnGraveyardOrExile');
  }
  // Alisaie Leveilleur: "the second spell you cast each turn" (CR 601.2i), a spell on the stack.
  if (filter.nthSpellThisTurn !== undefined) {
    if (inner) return bad([]);
    parts.push('selector:nthSpellThisTurn');
  }
  // Quandrix Unlimited group E: "a spell with {X} in its mana cost" (CR 107.3), "your first such spell each turn" (CR 601.2i), a spell on the stack.
  if (filter.xInManaCost === true) {
    if (inner) return bad([]);
    parts.push('selector:xInManaCost');
  }
  // Riku of Many Paths: "a modal spell" (CR 700.2), a spell on the stack.
  if (filter.modal === true) {
    if (inner) return bad([]);
    parts.push('selector:modalSpell');
  }
  if (filter.firstXSpellThisTurn === true) {
    if (inner) return bad([]);
    parts.push('selector:firstXSpellThisTurn');
  }
  // Wild-Magic Sorcerer: "the first spell you cast from exile each turn" (CR 601.2i).
  if (filter.firstCastFromExileThisTurn === true) {
    if (inner) return bad([]);
    parts.push('selector:firstCastFromExileThisTurn');
  }
  if (filter.firstCastNotFromHandThisTurn === true) {
    if (inner) return bad([]);
    parts.push('selector:firstCastNotFromHandThisTurn');
  }
  // Rain of Riches: "the first spell you cast each turn that mana from a Treasure was spent to cast" (CR 601.2h, 601.2i), a spell on the stack.
  if (filter.manaSpentFromSubtype !== undefined) {
    if (inner) return bad([]);
    parts.push('selector:manaSpentFromSubtype');
  }
  if (filter.manaSpentFromSource === true) {
    if (inner) return bad([]);
    parts.push('selector:manaSpentFromSource');
  }
  if (filter.firstManaSpentFromSubtypeThisTurn === true) {
    if (inner) return bad([]);
    parts.push('selector:firstManaSpentFromSubtypeThisTurn');
  }
  // Artifact Class: "the first artifact spell you cast each turn" (CR 601.2i), a spell on the stack.
  if (filter.firstHistoricThisTurn === true) parts.push('selector:firstHistoricThisTurn');
  if (filter.firstOfTypeThisTurn === true) {
    if (inner) return bad([]);
    parts.push('selector:firstOfTypeThisTurn');
  }
  // Urza's Saga (CR 202.1): "with mana cost {0} or {1}", a characteristic of the card that no member of a choice carries.
  if (filter.manaCostOneOf !== undefined) {
    if (inner) return bad([]);
    parts.push('selector:manaCostOneOf');
  }
  // Desecrate Reality (CR 202.3): "with an even mana value", a characteristic of the object that no member of a choice carries.
  if (filter.manaValueParity !== undefined) {
    if (inner) return bad([]);
    parts.push('selector:manaValueParity');
  }
  // Group 4 of the Vraska deck: "that entered this turn" (CR 400.7), read where the filter is matched against the game (a target slot, an `each` selector).
  if (filter.activatedThisTurn === true) parts.push('selector:activatedThisTurn');
  if (filter.enteredThisTurn === true) {
    if (inner) return bad([]);
    parts.push('selector:enteredThisTurn');
    if (filter.enteredUnderYourControl === true) parts.push('selector:enteredUnderYourControl');
  }
  // Donna Noble: "~ or a creature it's paired with" (CR 702.95b).
  if (filter.selfOrPaired === true) {
    if (inner) return bad([]);
    parts.push('selector:selfOrPaired');
  }
  // Let the Galaxy Burn: "that didn't enter this turn" (CR 400.7), read where the filter is matched against the game.
  if (filter.notEnteredThisTurn === true) {
    if (inner) return bad([]);
    parts.push('selector:notEnteredThisTurn');
  }
  // Bitter Downfall: "that was dealt damage this turn" (CR 120.3), read where the filter is matched against the game; never a member of a choice.
  if (filter.dealtDamageThisTurn === true) {
    if (inner) return bad([]);
    parts.push('selector:dealtDamageThisTurn');
  }
  // Vampiric Dragon: "dealt damage by ~ this turn" (CR 120.3), read where the filter is matched against the game with the source; never a member of a choice.
  if (filter.dealtDamageBySourceThisTurn === true) {
    if (inner) return bad([]);
    parts.push('selector:dealtDamageBySourceThisTurn');
  }
  // Shelob, Child of Ungoliant: "dealt damage this turn by a Spider you controlled" (CR 120.3, 113.7a), read from the turn log; never a member of a choice.
  if (filter.dealtDamageThisTurnBy !== undefined) {
    if (inner) return bad([]);
    parts.push('selector:dealtDamageThisTurnBy');
  }
  // Kaust: "that was turned face up this turn" (CR 701.40b), read from the turn log; never a member of a choice.
  if (filter.turnedFaceUpThisTurn === true) {
    if (inner) return bad([]);
    parts.push('selector:turnedFaceUpThisTurn');
  }
  // Own the Day: "that attacked this turn" (CR 508.1), read from the turn log; never a member of a choice.
  if (filter.attackedThisTurn === true) {
    if (inner) return bad([]);
    parts.push('selector:attackedThisTurn');
  }
  if (filter.notAttackedThisTurn === true) {
    if (inner) return bad([]);
    parts.push('selector:notAttackedThisTurn');
  }
  // Otherworldly Escort: "that dealt damage to you this turn" (CR 120.3), read where the filter is matched against the game; never a member of a choice.
  if (filter.dealtDamageToYouThisTurn === true) {
    if (inner) return bad([]);
    parts.push('selector:dealtDamageToYouThisTurn');
  }
  // Ahoy Mateys group 7: "controlled by a player who was dealt combat damage by three or more Pirates this turn" (CR 510.2), read where the filter is matched against the game (a target slot, an `each` selector); never a member of a choice.
  if (filter.controllerDealtCombatDamageBy !== undefined) {
    if (inner) return bad([]);
    parts.push('selector:controllerDealtCombatDamageByAtLeast');
  }
  // Lorehold group 2: "target card exiled with ~" (CR 607.2a), read where the filter is matched against the game with the source (a target slot); never a member of a choice, and a card in exile.
  if (filter.exiledWithSelf === true) {
    if (inner || filter.zone !== 'exile') return bad([]);
    parts.push('selector:exiledWithSource');
  }
  // Espers to Magicite: "target creature card exiled this way" (CR 603.12), read where the filter is matched against the game with what the reflexive ability carries (a target slot); never a member of a choice, and a card in exile.
  if (filter.exiledThisWay === true) {
    if (inner || filter.zone !== 'exile') return bad([]);
    parts.push('selector:exiledThisWay');
  }
  // Grishnákh (CR 603.12, 701.47a): "power less than or equal to the amassed Army's power", read where the filter is matched against the game with what the reflexive ability carries (a target slot); never a member of a choice, and a battlefield permanent.
  if (filter.powerAtMostMoved === true) {
    if (inner || (filter.zone !== undefined && filter.zone !== 'battlefield')) return bad([]);
    parts.push('selector:powerAtMostMoved');
  }
  // Issue 89 (Animate Dead, CR 400.7): "put onto the battlefield with ~", read where the filter is matched against the game with the source (an enchant ability); never a member of a choice.
  if (filter.putWithSelf === true) {
    if (inner || (filter.zone !== undefined && filter.zone !== 'battlefield')) return bad([]);
    parts.push('selector:putWithSource');
  }
  // D-416 (CR 700.9): "modified", read where the filter is matched against the game (a target slot, an `each` selector, an enchant ability); never a member of a choice,
  // except of the choice of an `each` selector ("Auras, Equipment, and modified creatures you control"), whose members are matched against the same game.
  if (filter.modified === true) {
    if (inner && !aimed) return bad([]);
    parts.push('selector:modified');
  }
  // CR 701.15b: "goaded", read where the filter is matched against the game (a trigger's subject, a target slot, an `each` selector); never a member of a choice.
  if (filter.goaded === true) {
    if (inner) return bad([]);
    parts.push('selector:goaded');
  }
  // CR 701.60a: "suspected", and CR 701.15b, 701.60a "goaded and/or suspected", read where the filter is matched against the game; never a member of a choice.
  if (filter.suspected === true) {
    if (inner) return bad([]);
    parts.push('selector:suspected');
  }
  if (filter.goadedOrSuspected === true) {
    if (inner) return bad([]);
    parts.push('selector:goadedOrSuspected');
  }
  // CR 708.2: "face-down" and "face-up", read where the filter is matched against the game (a count, a target slot, an `each` selector); never a member of a choice.
  if (filter.facing !== undefined) {
    if (inner) return bad([]);
    parts.push('selector:faceDown');
  }
  // CR 201.2: "with the same name as ~" is read where the subject of a static ability is matched (`subjectAffects`); never a member of a choice.
  if (filter.sameNameAsSource === true) {
    if (inner) return bad([]);
    parts.push('selector:sameNameAsSource');
  }
  // D-431: "with power greater than its base power" (CR 208.4b), read from the object where the filter is matched against the game.
  if (filter.powerAboveBase === true) parts.push('selector:powerAboveBase');
  // Ghalta the Immovable (CR 208.1): "with toughness greater than its power", both as the object has them now.
  if (filter.toughnessAbovePower === true) parts.push('selector:toughnessAbovePower');
  if (filter.powerDiffersFromBase === true) parts.push('selector:powerDiffersFromBase');
  if (filter.basePowerIs !== undefined) parts.push('selector:basePowerIs');
  if (filter.baseToughnessIs !== undefined) parts.push('selector:baseToughnessIs');
  if (filter.basePowerOrToughnessIs !== undefined) parts.push('selector:basePowerOrToughnessIs');
  if (filter.basePowerOrToughnessAtMost !== undefined) {
    parts.push('selector:basePowerOrToughnessAtMost');
  }
  // Expel the Interlopers (CR 208.1, 608.2c): "with power greater than or equal to the chosen number", read where an effect's `each` selector is read (the engine checks the choice).
  if (filter.powerAtLeastChosenNumber === true) {
    if (inner) return bad([]);
    parts.push('selector:powerAtLeastChosenNumber');
  }
  // Valiant Endeavor (CR 208.1, 706.3): "with power greater than or equal to that result", read where an effect's `each` selector is read (the engine checks the roll).
  if (filter.powerAtLeastDieResult === true) {
    if (inner) return bad([]);
    parts.push('selector:powerAtLeastDieResult');
  }
  // Selective Obliteration (CR 105.2, 101.4, 608.2d): "unless it's colorless or it's only the color its controller chose", read where an effect's `each` selector is read (the engine checks the choice).
  if (filter.notColorlessNorOnlyChosenColor === true) {
    if (inner) return bad([]);
    parts.push('selector:notColorlessNorOnlyChosenColor');
  }
  // Nightmare Unmaking (CR 208.1, 402.1, 608.2c): "with power greater than the number of cards in your hand", read where an effect's `each` selector is read.
  if (filter.powerComparedToHandSize !== undefined) {
    if (inner) return bad([]);
    parts.push('selector:powerComparedToHandSize');
  }
  // Issue 114 (Localized Destruction, CR 107.3f, 208.1): "with power equal to the amount of {E} paid this way", the X of the follow-up of "you may pay one or more {E}", read where an
  // effect's `each` selector is read.
  if (filter.powerX === true) {
    if (inner || noun.det !== 'each') return bad([]);
    parts.push('selector:powerX');
  }
  // Issue 104 (CR 201.2): "a card named X" of a library search, read where the filter is matched against the game. As a member of an `anyOf` ("a basic land card or a card named
  // Starship Enterprise") it is matched the same way, and `validateCard` refuses it wherever the filter is not matched against the game (a static ability).
  if (filter.named !== undefined) parts.push('selector:named');
  // D-262: "that share a land type" is a condition on the cards found together, which a filter of one card cannot say: the search lowering takes it off first.
  if (filter.sharedLandType === true) return bad([]);
  // CR 202.3: "any number of ... with total mana value 6 or less" is also about the cards found together (the search lowering takes it off first).
  if (filter.anyNumberTotalManaValue !== undefined) return bad([]);
  // CR 701.23: "any number of creature cards" is about the cards found together as well.
  if (filter.anyNumber === true) return bad([]);
  // D-261: "that shares a creature type with it" (CR 205.3m, 603.10a): the creature a "dies" trigger is about; the engine refuses it anywhere but the filter of a `revealUntil`
  // of such a trigger (`validateCard`).
  if (filter.sharesCreatureTypeWithIt === true) parts.push('selector:sharesCreatureTypeWith');
  if (filter.otherThanIt === true) parts.push('selector:otherThanTriggerSubject');
  // CR 105.1, 109.4 (Ringsight): "that shares a color with a legendary creature you control", read where the filter is matched against the game; never a member of a choice.
  let sharesColorWith: ObjectFilter | undefined;
  if (filter.sharesColorWith !== undefined) {
    if (inner) return bad([]);
    parts.push('selector:sharesColorWith');
    const permanents = lowerFilterAt(filter.sharesColorWith, noun, false);
    if (!permanents.ok) return permanents;
    sharesColorWith = permanents.value;
  }
  // CR 205.3m, 701.21a (Descendants' Fury): "shares a creature type with the sacrificed creature", read by the engine after a sacrifice of the same text.
  if (filter.sharesCreatureTypeWithSacrificed === true) {
    parts.push('selector:sharesCreatureTypeWithSacrificed');
  }
  // CR 205.3m (Titan of Littjara): "that shares a creature type with it" of a count, the creature types of the source of the ability.
  if (filter.sharesCreatureTypeWithSource === true) {
    if (inner) return bad([]);
    parts.push('selector:sharesCreatureTypeWithSource');
  }
  // CR 205.2a, 701.21a (Braids): "shares a card type with it", the permanent an earlier sacrifice sacrificed.
  if (
    filter.sharesCardTypeWithSacrificed === true ||
    filter.sharesCardTypeWithChosen === true ||
    filter.sharesCardTypeWithTarget === true ||
    filter.sharesCardTypeWithExiled === true
  ) {
    parts.push('selector:sharesCardTypeWith');
  }
  // D-181 (stage P38): "with a single target" (CR 115.9a), a spell or ability on the stack (a target slot, never a member of a choice).
  if (filter.singleTarget === true) {
    if (inner || (filter.zone !== 'stack' && filter.stackKind === undefined)) return bad([]);
    parts.push('selector:singleTarget');
  }
  // D-206 (stage P49): "that targets a creature" (CR 115.1, 601.2c), a spell on the stack (a cast trigger's filter or a target slot).
  let targetsObject: ObjectFilter | undefined;
  const onStack = inner ? stackMember : filter.zone === 'stack' || filter.stackKind !== undefined;
  if (filter.targets !== undefined) {
    if (!onStack) return bad([]);
    parts.push('selector:targetsObject');
    const aimed = lowerFilterAt(filter.targets, noun, true, false, true);
    if (!aimed.ok) return aimed;
    // "a permanent you control" said outright is one still on the battlefield (CR 608.2b): the engine reads the live object, not its last-known information.
    targetsObject =
      filter.targets.zone === 'battlefield' ? { zone: 'battlefield', ...aimed.value } : aimed.value;
  }
  // Green Slime (CR 113.7a): "from an artifact or enchantment source", an ability on the stack.
  let abilitySource: ObjectFilter | undefined;
  if (filter.abilitySource !== undefined) {
    if (inner || filter.stackKind === undefined) return bad([]);
    parts.push('selector:abilitySource');
    const from = lowerFilterAt(filter.abilitySource, noun, true, false, false);
    if (!from.ok) return from;
    abilitySource = from.value;
  }
  // Siren Stormtamer (CR 115.1, 601.2c): "that targets you": a chosen target that is the controller of the ability, a member of the choice that also reads "a creature you control".
  let targetsPlayer: 'you' | undefined;
  if (filter.targetsYou === true) {
    if (!onStack || targetsObject !== undefined) return bad([]);
    parts.push('selector:targetsYou');
    targetsPlayer = 'you';
  }
  // D-437 (CR 115.1, 115.9c): "that targets ~" and "that targets only ~": the source of the ability is the object the spell targets, the only one for "only".
  let targetsOnly: ObjectFilter | undefined;
  // Issue 144 (CR 115.9c): "that targets only a single creature you control": the one object the spell's targets are is of this kind.
  if (filter.targetsOnly !== undefined) {
    if (!onStack || targetsObject !== undefined) return bad([]);
    parts.push('selector:targetsOnly');
    const aimed = lowerFilterAt(filter.targetsOnly, noun, true, false, true);
    if (!aimed.ok) return aimed;
    targetsOnly = aimed.value;
  }
  // Radiant Performer (CR 115.9c): "that targets only a single permanent or player", a spell or ability on the stack (a target slot, never a member of a choice).
  if (filter.targetsOnlyPermanentOrPlayer === true) {
    if (inner || !onStack || targetsObject !== undefined || targetsOnly !== undefined) {
      return bad([]);
    }
    parts.push('selector:targetsOnlyPermanentOrPlayer');
  }
  if (filter.targetsSelf === true || filter.targetsOnlySelf === true) {
    if (!onStack || targetsObject !== undefined) return bad([]);
    parts.push('selector:isSource');
    if (filter.targetsOnlySelf === true) {
      parts.push('selector:targetsOnly');
      targetsOnly = { isSource: true };
    } else {
      parts.push('selector:targetsObject');
      targetsObject = { isSource: true };
    }
  }
  // D-426 (CR 303.4, 301.5, 701.3): the permanent something is attached to, and "enchanted": a permanent on the battlefield, so no member of a choice and no other zone.
  let attachedTo: ObjectFilter['attachedTo'];
  if (filter.attachedTo !== undefined) {
    if (inner || (filter.zone !== undefined && filter.zone !== 'battlefield')) return bad([]);
    parts.push('selector:attachedTo');
    const to = filter.attachedTo;
    // The statement the count is in says what "it" is (the lowering of a static ability does); anywhere else there is no such permanent.
    if (to.kind === 'it') return bad([]);
    if (to.kind === 'type') {
      if (!to.types.every((t) => (CARD_TYPES as readonly string[]).includes(t))) return bad([]);
      attachedTo = {
        kind: 'matching',
        filter: {
          ...(to.types.length === 0 ? {} : { types: to.types as CardType[] }),
          ...(to.controller === undefined ? {} : { controller: to.controller }),
        },
      };
    } else {
      attachedTo = { kind: to.kind };
    }
  }
  if (filter.enchanted !== undefined) {
    // CR 303.4 (Kestia, the Cultivator): "an enchanted creature or enchantment creature you control": a member of an `anyOf` is matched with the same attachments, so it may say it too.
    if (filter.zone !== undefined && filter.zone !== 'battlefield') return bad([]);
    parts.push('selector:enchanted');
  }
  // CR 301.5: "equipped creature": an Equipment is attached, read where the filter is matched against the game with the permanent's attachments.
  if (filter.equipped === true) {
    if (inner || (filter.zone !== undefined && filter.zone !== 'battlefield')) return bad([]);
    parts.push('selector:equipped');
  }
  // CR 303.4, 301.5: "it was enchanted or equipped": an Aura or an Equipment is attached, read where the filter is matched against the game.
  if (filter.enchantedOrEquipped === true) {
    if (inner || (filter.zone !== undefined && filter.zone !== 'battlefield')) return bad([]);
    parts.push('selector:enchantedOrEquipped');
  }
  // CR 301.5, 303.4: "with a Communicator attached to them": a permanent of that subtype is attached, read where the filter is matched against the game.
  if (filter.hasAttached !== undefined) {
    if (inner || (filter.zone !== undefined && filter.zone !== 'battlefield')) return bad([]);
    parts.push('selector:hasAttached');
  }
  // CR 108.3: "you don't own", read where the filter is matched against an object.
  if (filter.notOwnedByYou === true) parts.push('selector:notOwnedByYou');
  if (filter.notOwnedByController === true) parts.push('selector:notOwnedByController');
  // CR 108.3: "you own", read where the filter is matched against an object.
  if (filter.ownedByYou === true) parts.push('selector:ownedByYou');
  // D-647 (CR 303.4e): "enchanted by an Aura you control", a permanent on the battlefield, read where the filter is matched against the game.
  if (filter.enchantedByYou === true) {
    if (inner || (filter.zone !== undefined && filter.zone !== 'battlefield')) return bad([]);
    parts.push('selector:enchantedByYou');
  }
  // CR 303.4a, 702.5a (Daybreak Coronet): "with another Aura attached to it", a permanent on the battlefield, read where the filter is matched against the game.
  if (filter.enchantedByOther === true) {
    if (inner || (filter.zone !== undefined && filter.zone !== 'battlefield')) return bad([]);
    parts.push('selector:enchantedByOther');
  }
  // D-426 (CR 601.2c, 303.4): "that target enchanted creature", the objects a spell targets are the permanent its source is attached to. Only a spell's filter says it
  // (a cost reduction), as `targets`: not a member of a choice, and not together with it.
  if (filter.targetsHost === true) {
    if (inner || targetsObject !== undefined) return bad([]);
    parts.push('selector:hostOfSource');
    targetsObject = { hostOfSource: true };
  }
  // D-645 (CR 601.2c, 601.2f, 115.1): what the spell a cost reduction is about targets: the filter of the spells names no zone, so it is not asked to be on the stack.
  if (filter.castTargets !== undefined) {
    if (inner || targetsObject !== undefined) return bad([]);
    parts.push('selector:targetsObject');
    const aimed = lowerFilterAt(filter.castTargets, noun, true, false, true);
    if (!aimed.ok) return aimed;
    targetsObject = aimed.value;
  }
  // D-149 (CR 601.2c, 601.2f, 113.6): "Spells your opponents cast that target ~ cost {2} more": the object the spell targets is the permanent that has the ability.
  if (filter.castTargetsSelf === true) {
    if (inner || targetsObject !== undefined) return bad([]);
    parts.push('selector:isSource', 'selector:targetsObject');
    targetsObject = { isSource: true };
  }
  const missingParts = missingFeatures(parts);
  if (missingParts.length > 0) return bad(missingParts);
  // D-131: "creatures attacking you" (CR 508.1b): the attackers whose attack target is the controller as a player.
  if (filter.attackingYou !== undefined) {
    const missing = missingFeatures(['selector:attackingYou']);
    if (missing.length > 0) return bad(missing);
  }
  if (filter.attackingOrBlocking === true) {
    const missing = missingFeatures(['selector:attackingOrBlocking']);
    if (missing.length > 0) return bad(missing);
  }
  if (filter.attackingChosenPlayer === true) {
    const missing = missingFeatures(['selector:attackingChosenPlayer']);
    if (missing.length > 0) return bad(missing);
  }
  if (filter.attackingOpponents !== undefined) {
    const missing = missingFeatures([
      filter.attackingOpponents === 'triggerAttacked'
        ? 'selector:attackingTriggerAttacked'
        : 'selector:attackingOpponents',
    ]);
    if (missing.length > 0) return bad(missing);
  }
  // "with mana value X or less" (stage P68, D-230): only a target reads it, and `declareTarget` takes the flag off once it has the amount (a filter that still has it is
  // not lowered: an `each` selector or a member would drop the limit).
  if (filter.manaValueAtMostX === true) return bad([]);
  // "with power X or less": only a target reads it, which takes the flag off and adds the engine's own.
  if (filter.powerAtMostX === true) return bad([]);
  // "with toughness X or less" (Scourge of Fleets): only the group of an effect reads it, which writes the amount (`selectorOf`); anywhere else the limit would be dropped.
  if (filter.toughnessAtMostX === true) return bad([]);
  // "historic" (stage P68, D-230, CR 700.6): an artifact, a legendary permanent or a Saga.
  let anyOfFinal = anyOf;
  if (filter.historic === true) {
    // Issue 81 (Jhoira, "a historic permanent card"): every historic object is a permanent already (an artifact, a legendary permanent, a Saga), so "permanent" adds nothing.
    const onlyPermanentTypes =
      anyOf !== undefined &&
      anyOf.every(
        (member) =>
          Object.keys(member).length === 1 &&
          member.types?.length === 1 &&
          ['artifact', 'creature', 'enchantment', 'land', 'planeswalker', 'battle'].includes(
            member.types[0] ?? '',
          ),
      );
    if (anyOf !== undefined && !onlyPermanentTypes) return bad([]);
    anyOfFinal = [{ types: ['artifact'] }, { supertypes: ['legendary'] }, { subtypes: ['Saga'] }];
  }
  // Monastery Siege (CR 601.2c, 601.2f): "that target you or a permanent you control": one of two members of a choice, on the spell a cost increase is about.
  if (filter.castTargetsYouOrYours === true) {
    if (inner || targetsObject !== undefined || anyOfFinal !== undefined) return bad([]);
    const missing = missingFeatures([
      'selector:anyOf',
      'selector:targetsYou',
      'selector:targetsObject',
    ]);
    if (missing.length > 0) return bad(missing);
    anyOfFinal = [
      { targetsPlayer: 'you' },
      { targetsObject: { zone: 'battlefield', controller: 'you' } },
    ];
  }
  const value: ObjectFilter = {
    // A member of anyOf says what the object is, not where to look (CR 115.1, 601.2c).
    ...(filter.zone !== undefined && !inner ? { zone: filter.zone } : {}),
    ...(types.length > 0 ? { types: types as CardType[] } : {}),
    ...(notTypes.length > 0 ? { notTypes: notTypes as CardType[] } : {}),
    ...(supertypes.length > 0 ? { supertypes: supertypes as Supertype[] } : {}),
    ...(notSupertypes.length > 0 ? { notSupertypes: notSupertypes as Supertype[] } : {}),
    ...(filter.subtypes !== undefined && filter.subtypes.length > 0
      ? { subtypes: [...filter.subtypes] }
      : {}),
    ...(colors.length > 0 ? { colors } : {}),
    ...(notColors.length > 0 ? { notColors } : {}),
    ...(filter.notSubtypes !== undefined && filter.notSubtypes.length > 0
      ? { notSubtypes: [...filter.notSubtypes] }
      : {}),
    ...(filter.outlaw !== undefined ? { outlaw: filter.outlaw } : {}),
    ...(filter.colorless === true ? { colorless: true as const } : {}),
    ...(filter.token !== undefined ? { token: filter.token } : {}),
    ...(keywords.length > 0 ? { keywords } : {}),
    ...(notKeywords.length > 0 ? { notKeywords } : {}),
    ...(notLandwalks.length > 0 ? { notLandwalks: notLandwalks as Subtype[] } : {}),
    ...(filter.noAbilities === true ? { noAbilities: true as const } : {}),
    ...(filter.noManaAbilities === true ? { noManaAbilities: true as const } : {}),
    ...(filter.hasManaAbility === true ? { hasManaAbility: true as const } : {}),
    ...(filter.hasTapAbility === true ? { hasTapAbility: true as const } : {}),
    ...(filter.foretold === true ? { foretold: true as const } : {}),
    ...(filter.hasForetell === true ? { hasForetell: true as const } : {}),
    ...(filter.hasMutate === true ? { hasMutate: true as const } : {}),
    ...(filter.hasCycling === true ? { hasCycling: true as const } : {}),
    // "another creature": not the source itself (CR 109.1); the noun says it, not the filter.
    ...(noun.other && !inner ? { other: true } : {}),
    // A member of an `anyOf` may leave the source out on its own ("... and other Zombies you control", stage P29).
    ...(filter.other === true && inner ? { other: true as const } : {}),
    ...(filter.controller !== undefined ? { controller: filter.controller } : {}),
    ...(filter.tapped !== undefined ? { tapped: filter.tapped } : {}),
    ...(filter.stackKind !== undefined ? { stackKind: filter.stackKind } : {}),
    ...(filter.targetCountAtLeast !== undefined
      ? { targetCountAtLeast: filter.targetCountAtLeast }
      : {}),
    ...(filter.attackingYou !== undefined && !inner ? { attackingYou: filter.attackingYou } : {}),
    ...(filter.attackingOpponents !== undefined && !inner
      ? { attackingOpponents: filter.attackingOpponents }
      : {}),
    ...(filter.attackingOrBlocking === true ? { attackingOrBlocking: true as const } : {}),
    ...(filter.attackingChosenPlayer === true && !inner
      ? { attackingChosenPlayer: true as const }
      : {}),
    ...(filter.attacking === true ? { attacking: true as const } : {}),
    ...(filter.notAttacking === true ? { notAttacking: true as const } : {}),
    ...(filter.blocking === true ? { blocking: true as const } : {}),
    ...(filter.blockingAttached === true ? { blockingAttached: true as const } : {}),
    ...(filter.blockedBySource === true ? { blockedBySource: true as const } : {}),
    ...(filter.unblocked === true ? { unblocked: true as const } : {}),
    ...(filter.powerLessThanSource === true ? { powerLessThanSource: true as const } : {}),
    ...(filter.powerAtMostSource === true ? { powerAtMostSource: true as const } : {}),
    ...(filter.manaValueBelowSourcePower === true
      ? { manaValueBelow: { kind: 'powerOf' as const, of: { kind: 'this' as const } } }
      : {}),
    ...(filter.manaValueBelowRevealedCard === true
      ? { manaValueBelow: { kind: 'revealedCard' as const, stat: 'manaValue' as const } }
      : {}),
    ...(filter.powerGreaterThanSource === true ? { powerGreaterThanSource: true as const } : {}),
    ...(filter.sharesColorWithTriggerMana === true
      ? { sharesColorWithTriggerMana: true as const }
      : {}),
    ...(filter.colorCount === undefined
      ? {}
      : { colorCount: { cmp: filter.colorCount.cmp, value: filter.colorCount.value } }),
    ...(filter.hasCounter === undefined ? {} : { hasCounter: filter.hasCounter }),
    ...(filter.nonbasicLandType === true ? { nonbasicLandType: true as const } : {}),
    ...(filter.noCounter === undefined ? {} : { noCounter: filter.noCounter }),
    ...(filter.countersAtLeast === undefined
      ? {}
      : {
          countersAtLeast: {
            counter: filter.countersAtLeast.counter,
            count: filter.countersAtLeast.count,
          },
        }),
    ...(filter.commander === undefined ? {} : { commander: filter.commander }),
    ...(filter.notCommander === true ? { notCommander: true as const } : {}),
    ...(filter.notGranter === true ? { notGranter: { kind: 'granter' as const } } : {}),
    ...(filter.anyZone === true && inner ? { anyZone: true as const } : {}),
    ...(filter.isSelf === true ? { isSource: true as const } : {}),
    ...(filter.manaValueX === true ? { manaValueX: true as const } : {}),
    ...(filter.manaValueTriggerAmount === true ? { manaValueTriggerAmount: true as const } : {}),
    ...(filter.controllerDamagedBySource === true
      ? { controllerDealtDamageBySource: true as const }
      : {}),
    ...(filter.putFromBattlefieldThisTurn === true
      ? { putFromBattlefieldThisTurn: true as const }
      : {}),
    ...(filter.putIntoGraveyardThisTurn === true
      ? { putIntoGraveyardThisTurn: true as const }
      : {}),
    ...(filter.discardedOrFromLibraryThisTurn === true
      ? { discardedOrFromLibraryThisTurn: true as const }
      : {}),
    ...(filter.putFromLibraryThisTurn === true ? { putFromLibraryThisTurn: true as const } : {}),
    ...(filter.milledThisTurn === true ? { milledThisTurn: true as const } : {}),
    ...(filter.notCastFromHand === true ? { notCastFromHand: true as const } : {}),
    ...(filter.notCastFromOwnersHand === true ? { notCastFromOwnersHand: true as const } : {}),
    ...(filter.castFromHand === true ? { castFromHand: true as const } : {}),
    ...(filter.castFromGraveyard === true ? { castFromGraveyard: true as const } : {}),
    ...(filter.castFromExile === true ? { castFromExile: true as const } : {}),
    ...(filter.castFromLibrary === true ? { castFromLibrary: true as const } : {}),
    ...(filter.castFromOwnGraveyard === true ? { castFromOwnGraveyard: true as const } : {}),
    ...(filter.wasCast === true ? { wasCast: true as const } : {}),
    ...(filter.castFromOwnGraveyardOrExile === true
      ? { castFromOwnGraveyardOrExile: true as const }
      : {}),
    ...(filter.nthSpellThisTurn === undefined ? {} : { nthSpellThisTurn: filter.nthSpellThisTurn }),
    ...(filter.xInManaCost === true ? { xInManaCost: true as const } : {}),
    ...(filter.modal === true ? { modal: true as const } : {}),
    ...(filter.firstXSpellThisTurn === true ? { firstXSpellThisTurn: true as const } : {}),
    ...(filter.firstCastNotFromHandThisTurn === true
      ? { firstCastNotFromHandThisTurn: true as const }
      : {}),
    ...(filter.firstCastFromExileThisTurn === true
      ? { firstCastFromExileThisTurn: true as const }
      : {}),
    ...(filter.manaSpentFromSubtype === undefined
      ? {}
      : { manaSpentFromSubtype: filter.manaSpentFromSubtype }),
    ...(filter.manaSpentFromSource === true ? { manaSpentFromSource: true as const } : {}),
    ...(filter.firstManaSpentFromSubtypeThisTurn === true
      ? { firstManaSpentFromSubtypeThisTurn: true as const }
      : {}),
    ...(filter.firstOfTypeThisTurn === true ? { firstOfTypeThisTurn: true as const } : {}),
    ...(filter.firstHistoricThisTurn === true ? { firstHistoricThisTurn: true as const } : {}),
    ...(filter.enteredThisTurn === true ? { enteredThisTurn: true as const } : {}),
    ...(filter.activatedThisTurn === true ? { activatedThisTurn: true as const } : {}),
    ...(filter.notEnteredThisTurn === true ? { notEnteredThisTurn: true as const } : {}),
    ...(filter.enteredUnderYourControl === true ? { enteredUnderYourControl: true as const } : {}),
    ...(filter.selfOrPaired === true ? { selfOrPaired: true as const } : {}),
    ...(filter.dealtDamageThisTurn === true ? { dealtDamageThisTurn: true as const } : {}),
    ...(filter.dealtDamageBySourceThisTurn === true
      ? { dealtDamageBySourceThisTurn: true as const }
      : {}),
    ...(filter.dealtDamageThisTurnBy === undefined
      ? {}
      : {
          dealtDamageThisTurnBy: {
            subtypes: [...filter.dealtDamageThisTurnBy.subtypes],
            controller: 'you' as const,
          },
        }),
    ...(filter.manaValueParity === undefined ? {} : { manaValueParity: filter.manaValueParity }),
    ...(filter.manaCostOneOf === undefined ? {} : { manaCostOneOf: filter.manaCostOneOf }),
    ...(filter.turnedFaceUpThisTurn === true ? { turnedFaceUpThisTurn: true as const } : {}),
    ...(filter.attackedThisTurn === true ? { attackedThisTurn: true as const } : {}),
    ...(filter.notAttackedThisTurn === true ? { notAttackedThisTurn: true as const } : {}),
    ...(filter.dealtDamageToYouThisTurn === true
      ? { dealtDamageToYouThisTurn: true as const }
      : {}),
    ...(filter.controllerDealtCombatDamageBy === undefined
      ? {}
      : {
          controllerDealtCombatDamageByAtLeast: {
            atLeast: filter.controllerDealtCombatDamageBy.atLeast,
            subtypes: [filter.controllerDealtCombatDamageBy.subtype],
          },
        }),
    ...(filter.exiledWithSelf === true ? { exiledWithSource: true as const } : {}),
    ...(filter.exiledThisWay === true ? { exiledThisWay: true as const } : {}),
    ...(filter.powerAtMostMoved === true ? { powerAtMostMoved: true as const } : {}),
    ...(filter.putWithSelf === true ? { putWithSource: true as const } : {}),
    ...(filter.modified === true ? { modified: true as const } : {}),
    ...(filter.goaded === true ? { goaded: true as const } : {}),
    ...(filter.suspected === true ? { suspected: true as const } : {}),
    ...(filter.goadedOrSuspected === true ? { goadedOrSuspected: true as const } : {}),
    ...(filter.facing === undefined ? {} : { facing: filter.facing }),
    ...(filter.sameNameAsSource === true ? { sameNameAsSource: true as const } : {}),
    ...(filter.powerAboveBase === true ? { powerAboveBase: true as const } : {}),
    ...(filter.toughnessAbovePower === true ? { toughnessAbovePower: true as const } : {}),
    ...(filter.powerDiffersFromBase === true ? { powerDiffersFromBase: true as const } : {}),
    ...(filter.basePowerIs === undefined ? {} : { basePowerIs: filter.basePowerIs }),
    ...(filter.baseToughnessIs === undefined ? {} : { baseToughnessIs: filter.baseToughnessIs }),
    ...(filter.basePowerOrToughnessIs === undefined
      ? {}
      : { basePowerOrToughnessIs: filter.basePowerOrToughnessIs }),
    ...(filter.basePowerOrToughnessAtMost === undefined
      ? {}
      : { basePowerOrToughnessAtMost: filter.basePowerOrToughnessAtMost }),
    ...(filter.powerAtLeastChosenNumber === true
      ? { powerAtLeastChosenNumber: true as const }
      : {}),
    ...(filter.powerAtLeastDieResult === true ? { powerAtLeastDieResult: true as const } : {}),
    ...(filter.powerComparedToHandSize === undefined
      ? {}
      : { powerComparedToHandSize: filter.powerComparedToHandSize }),
    ...(filter.notColorlessNorOnlyChosenColor === true
      ? { notColorlessNorOnlyChosenColor: true as const }
      : {}),
    ...(filter.powerX === true ? { powerX: true as const } : {}),
    ...(filter.named === undefined ? {} : { named: filter.named }),
    ...(filter.singleTarget === true ? { singleTarget: true as const } : {}),
    ...(filter.targetsOnlyPermanentOrPlayer === true
      ? { targetsOnlyPermanentOrPlayer: true as const }
      : {}),
    ...(filter.sharesCreatureTypeWithIt === true
      ? { sharesCreatureTypeWith: 'triggerSubject' as const }
      : {}),
    ...(filter.otherThanIt === true ? { otherThanTriggerSubject: true as const } : {}),
    ...(sharesColorWith === undefined ? {} : { sharesColorWith }),
    ...(filter.sharesCardTypeWithSacrificed === true
      ? { sharesCardTypeWith: 'sacrificed' as const }
      : {}),
    ...(filter.sharesCardTypeWithChosen === true || filter.sharesCardTypeWithTarget === true
      ? { sharesCardTypeWith: 'target' as const }
      : {}),
    ...(filter.sharesCardTypeWithExiled === true
      ? { sharesCardTypeWith: 'linkedExile' as const }
      : {}),
    ...(filter.sharesCreatureTypeWithSacrificed === true
      ? { sharesCreatureTypeWith: 'sacrificed' as const }
      : {}),
    ...(filter.sharesCreatureTypeWithSource === true
      ? { sharesCreatureTypeWith: 'source' as const }
      : {}),
    ...(targetsObject === undefined ? {} : { targetsObject }),
    ...(abilitySource === undefined ? {} : { abilitySource }),
    ...(targetsPlayer === undefined ? {} : { targetsPlayer }),
    ...(targetsOnly === undefined ? {} : { targetsOnly }),
    ...(attachedTo === undefined ? {} : { attachedTo }),
    ...(filter.enchanted === undefined ? {} : { enchanted: filter.enchanted }),
    ...(filter.equipped === true ? { equipped: true as const } : {}),
    ...(filter.enchantedOrEquipped === true ? { enchantedOrEquipped: true as const } : {}),
    ...(filter.hasAttached === undefined ? {} : { hasAttached: filter.hasAttached }),
    ...(filter.enchantedByYou === true ? { enchantedByYou: true as const } : {}),
    ...(filter.enchantedByOther === true ? { enchantedByOther: true as const } : {}),
    ...(filter.notOwnedByYou === true ? { notOwnedByYou: true as const } : {}),
    ...(filter.notOwnedByController === true ? { notOwnedByController: true as const } : {}),
    ...(filter.ownedByYou === true ? { ownedByYou: true as const } : {}),
    ...compared,
    ...chosen,
    ...(filter.controllerChose === undefined ? {} : { controllerChose: filter.controllerChose }),
    ...(anyOfFinal === undefined ? {} : { anyOf: anyOfFinal }),
  };
  return { ok: true, value, rule };
}

/**
 * An IR filter as the engine's ObjectFilter. `thatPlayer` is what "that player" of the ability means (`LowerContext.thatPlayer`), given where a target slot is declared.
 */
export function lowerFilter(
  noun: IrNoun,
  thatPlayer?: PlayerSelector['kind'],
): LowerResult<ObjectFilter> {
  // D-521 (CR 603.2, 102.1): "target creature that player controls" in a trigger about a player (the active player of a step): the player the binding pass found for "that
  // player" is the player of the event (`trigActor`), which a target slot names as the engine's `controller: 'triggerPlayer'`. Any other player is not read.
  // CR 508.6, 603.2c (Karazikar, the Eye Tyrant): after "whenever you attack a player", "that player" is the player this occurrence attacked, not the attacking player
  // (the engine's `triggerPlayer`): `controller: 'triggerAttackedPlayer'`.
  const bound = noun.filter.controller;
  if (noun.det === 'target' && typeof bound === 'object') {
    // Strax: "that player" of a reflexive ability after "choose a player at random" is the chosen player (the engine's `triggerPlayer` of that ability).
    const chosenHere = bound.noun.ref === 'chosen' && thatPlayer === 'chosenPlayer';
    if (
      (bound.noun.ref !== 'trigActor' && !chosenHere) ||
      bound.orPlaneswalkerController === true
    ) {
      return failure(noun, ['selector:controllerRef']);
    }
    const { controller: _player, ...rest } = noun.filter;
    void _player;
    const controller =
      thatPlayer === 'triggerAttackedPlayer' ? 'triggerAttackedPlayer' : 'triggerPlayer';
    return lowerFilterAt({ ...rest, controller }, noun, false);
  }
  return lowerFilterAt(noun.filter, noun, false);
}

/** How many targets a noun takes, as the TargetSpec bounds ("two target creatures"). */
function boundsOf(noun: IrNoun): { min?: number; max?: number } {
  const n = noun.count?.kind === 'number' ? noun.count.value : 1;
  // "one or two target creatures" (D-295, CR 601.2c): at least one, at most two.
  if (noun.minTargets !== undefined) return { min: noun.minTargets, max: n };
  if (noun.upTo) return { min: 0, max: n };
  return n > 1 ? { min: n, max: n } : {};
}

/**
 * Declares the one targets slot of a spell or ability that divides damage as it is cast or put on the stack (stage P32, D-147, CR 601.2d, 602.2b, 603.3d):
 * "any number of target creatures" (no fewest or most: at most as many as the total, each needing 1), "up to three target creatures" or "one or two
 * targets" (any target, at least one), with the total read once then (`divide`). The kind of permanent is an object filter; any other target is not divided.
 */
export function declareDividedTarget(
  noun: IrNoun,
  ctx: LowerContext,
  total: Amount,
  /** "Distribute up to that many ...": the controller may give out fewer than the total (CR 601.2d). */
  upTo = false,
  /** The division is of damage prevented (`preventDividedDamage`). */
  prevents = false,
): LowerResult<string> {
  const id = noun.ref;
  const divide = {
    total,
    ...(upTo ? { upTo: true as const } : {}),
    ...(prevents ? { prevents: true as const } : {}),
  };
  if (id === undefined || noun.det !== 'target' || noun.filter.player !== undefined) {
    return failure(noun, []);
  }
  if (ctx.targets.some((t) => t.id === id)) return failure(noun, []);
  // D-657 (CR 115.4, 601.2d): "divided as you choose among any number of targets": any target, none to as many as the total. "one or two targets": one to two of them.
  if (noun.filter.anyTarget === true) {
    if (noun.filter.notSubtypes !== undefined) return failure(noun, []);
    const blockedAny = missingFeatures(['selector:anyTarget']);
    if (blockedAny.length > 0) return failure(noun, blockedAny);
    if (noun.anyNumber === true) {
      ctx.targets.push({ id, what: { kind: 'anyTarget' }, divide });
    } else if (noun.minTargets !== undefined || noun.upTo) {
      // Blaster Hulk (CR 115.1, 601.2d): "up to eight targets": none to eight.
      ctx.targets.push({ id, what: { kind: 'anyTarget' }, ...boundsOf(noun), divide });
    } else {
      return failure(noun, []);
    }
    return { ok: true, value: id, rule: noun.rule };
  }
  const filter = lowerFilter(noun, ctx.thatPlayer?.selector.kind);
  if (!filter.ok) return filter;
  const bounds = noun.anyNumber === true ? {} : boundsOf(noun);
  ctx.targets.push({
    id,
    what: { kind: 'object', filter: filter.value },
    ...bounds,
    divide,
  });
  return { ok: true, value: id, rule: noun.rule };
}

/** Declares the target of a bound target noun once, and returns its id. */
function declareTarget(noun: IrNoun, ctx: LowerContext): LowerResult<string> {
  const id = noun.ref;
  if (id === undefined) return failure(noun, []);
  // Rekindling Phoenix (CR 201.2): "target card named ~ from your graveyard", the tilde the card's whole name (a text that may name a shorter one is refused).
  if (noun.filter.namedSelf === true && noun.det === 'target') {
    if (!ctx.namedWholeName || ctx.cardName === '') return failure(noun, []);
    const { namedSelf: _named, ...rest } = noun.filter;
    return declareTarget({ ...noun, filter: { ...rest, named: ctx.cardName } }, ctx);
  }
  // CR 508.6 (Echoing Assault): "attacking that player" is the one player a trigger with an occurrence for each player attacked is about; anywhere else the words name no player.
  if (noun.filter.attackingOpponents === 'triggerAttacked' && ctx.eachAttackedPlayer === null) {
    return failure(noun, []);
  }
  // Strax: after "choose a player at random", "another target creature that player controls" names that player (CR 109.4), and there is no target before it: "another" is not the source.
  if (
    noun.sameControllerAsPrevious === true &&
    ctx.targets.length === 0 &&
    ctx.thatPlayer?.selector.kind === 'chosenPlayer'
  ) {
    const { otherTarget: _other, sameControllerAsPrevious: _same, ...rest } = noun;
    const player: IrNoun = {
      kind: 'noun',
      det: 'anaphor',
      filter: { raw: 'that player' },
      ref: 'chosen',
      upTo: false,
      plural: false,
      other: false,
      span: noun.span,
      rule: noun.rule,
    };
    return declareTarget(
      { ...rest, other: true, filter: { ...noun.filter, controller: { noun: player } } },
      ctx,
    );
  }
  // Issue 81 (Plan for All Outcomes): "up to one other target nonland permanent" as the first target of an ability of a permanent: there is no slot before it to be different
  // from, so "other" is the permanent with the ability (CR 115.1, 109.1), as in "another target ...".
  if (noun.otherTarget === true && ctx.targets.length === 0 && ctx.owner === 'ability') {
    const { otherTarget: _apart, ...rest } = noun;
    return declareTarget({ ...rest, other: true }, ctx);
  }
  // "Any number of target creatures" has no bounds of its own: a divided damage reads it (`declareDividedTarget`), and an effect that takes any number of
  // targets (stage P74, D-234: "any number of other target creatures you control phase out") has the slot `anyNumber`.
  const anyNumberTarget = noun.anyNumber === true && noun.det === 'target';
  // D-486 (CR 115.1): "any number of target players" is a player slot of the engine's `anyNumber`; other player forms ("or planeswalker") are not read.
  if (anyNumberTarget && noun.filter.player !== undefined && noun.filter.orPlaneswalker === true) {
    return failure(noun, []);
  }
  // "Return X target creature cards from your graveyard to your hand" (Hashaton group 10, D-386, CR 601.2b-c): as many targets as the X announced, of a spell's own
  // text and of objects (cards or permanents); the one place the engine's `countX` is read. Anything else about the noun that sets a count refuses it.
  // "up to X target Zombie cards from your graveyard to the battlefield, where X is the number of opponents you have" (CR 107.3c, 603.3d): when the sentence defines X, the number of
  // targets is that amount, read as the ability triggers (the engine's `upToAmount`); only in a triggered ability, where the ability is put on the stack with it.
  const upToDefinedX =
    noun.det === 'target' &&
    noun.count?.kind === 'x' &&
    noun.upTo === true &&
    // Midnight Arsonist (CR 107.3c, 603.3d): "destroy up to X target artifacts without mana abilities, where X is the number of Vampires you control", targets on the battlefield too.
    (noun.rule === 'noun.up-to-x-target-graveyard-cards' ||
      noun.rule === 'noun.target-permanent' ||
      // Batroc the Leaper (CR 107.3c, 603.3d): "each of up to X targets, where X is the number of times he was kicked", any target.
      noun.rule === 'noun.each-of-up-to-x-targets') &&
    ctx.xIs !== null &&
    ctx.owner === 'ability' &&
    // Endurance Bobblehead (CR 602.2b, 107.3c): "up to X target creatures you control, where X is the number of Bobbleheads you control as you activate this ability": in an activated
    // ability, and only with that wording (an X read as the ability resolves is not the number of targets of an activated ability, which announces its X).
    (ctx.xIs.amount.kind === 'asActivated'
      ? !ctx.triggeredBody
      : ctx.triggeredBody ||
        // Vile Requiem (CR 601.2c, 602.2b, 113.7a): "up to X target ..., where X is the number of verse counters on ~" in an activated ability: the number of targets is read as it is
        // activated, before the costs are paid, so the permanent the cost sacrifices still has its counters.
        (ctx.xIs.amount.kind === 'countersOn' && ctx.xIs.amount.of.det === 'self'));
  // CR 107.3m (Blitzball Stadium: "When this artifact enters, support X"): in the enters trigger of the permanent itself, up to as many targets as the X of the spell it came from.
  const upToEnteredX =
    noun.det === 'target' &&
    noun.count?.kind === 'x' &&
    noun.upTo === true &&
    noun.rule === 'effect.support' &&
    ctx.entersX &&
    ctx.owner === 'ability' &&
    ctx.triggeredBody;
  // CR 701.37c (Death Kiss: "When this creature becomes monstrous, goad up to X target creatures your opponents control"): in the becomes monstrous trigger of the permanent itself, up to
  // as many targets as the X of its monstrosity.
  const upToMonstrousX =
    noun.det === 'target' &&
    noun.count?.kind === 'x' &&
    noun.upTo === true &&
    ctx.monstrousX &&
    ctx.owner === 'ability' &&
    ctx.triggeredBody &&
    ctx.xIs === null &&
    noun.rule !== 'noun.up-to-x-target-graveyard-cards';
  // Heroic Feast (CR 119.9, 603.3d): "Whenever you gain life, choose up to that many target creatures you control": in the body of a life gain trigger, "that many" is the life the event
  // gained, which it carries as its number, so the slot is the engine's `upToTriggerAmount` (fixed as the ability triggers), not the count of a sacrifice before a reflexive ability.
  const upToLifeGained =
    noun.det === 'target' &&
    noun.upToThatMany === true &&
    noun.upTo === true &&
    noun.count === undefined &&
    ctx.lifeGainTrigger &&
    ctx.owner === 'ability' &&
    ctx.triggeredBody &&
    !ctx.payReflexive &&
    !ctx.payXReflexive;
  // "When you cycle this card, destroy up to X target artifacts" (Rampaging War Mammoth, CR 702.29a, 107.3, 603.3d): X is the X announced for the cycling cost, which the cycled
  // event carries as its number, so the slot is the engine's `upToTriggerAmount`; only the body of a cycling trigger reads it.
  const upToCycleX =
    noun.det === 'target' &&
    noun.count?.kind === 'x' &&
    noun.upTo === true &&
    ctx.cycleTriggerX &&
    ctx.owner === 'ability' &&
    ctx.triggeredBody &&
    ctx.xIs === null &&
    noun.rule !== 'noun.up-to-x-target-graveyard-cards';
  const countX =
    noun.det === 'target' &&
    noun.count?.kind === 'x' &&
    !upToDefinedX &&
    !upToEnteredX &&
    !upToMonstrousX &&
    !upToCycleX;
  // The new graveyard noun rule reads "up to X" only where the sentence defines X for a triggered ability; elsewhere (a spell's "up to X", an activated ability's) the
  // announced X is exactly X, never up to it (D-386), so that wording is not read. Every other noun is lowered as it always was.
  // Dance of the Manse (CR 107.3a, 601.2b-c): in a spell whose X is announced ("up to X target ... cards", nothing defining X), the slot is the engine's `countX` with `min` 0.
  if (
    noun.rule === 'noun.up-to-x-target-graveyard-cards' &&
    !upToDefinedX &&
    !(ctx.owner === 'spell' && ctx.xIs === null)
  ) {
    return failure(noun, []);
  }
  // Crackle with Power (CR 115.1, 601.2b-c): "each of up to X targets" in a spell with an X of its own is the engine's `countX` with `min` 0 of any target; an ability or a
  // spell that defines X in its own sentence ("where X is ...") is the `upToAmount` of a trigger above.
  const eachOfUpToX =
    countX &&
    noun.rule === 'noun.each-of-up-to-x-targets' &&
    noun.upTo === true &&
    ctx.owner === 'spell';
  // Meteor Blast (CR 115.1, 107.3a, 601.2b-c): "each of X targets" in a spell with an X of its own is the engine's `countX` with no `min`: exactly X targets of any kind.
  const eachOfX =
    countX && noun.rule === 'noun.each-of-x-targets' && ctx.owner === 'spell' && ctx.xIs === null;
  if (countX) {
    if (
      // Issue 345 (Magus of the Candelabra, CR 602.2b): an activated ability announces its X before the targets too; a triggered ability has no X to announce.
      (ctx.owner !== 'spell' && (ctx.owner !== 'ability' || ctx.triggeredBody)) ||
      noun.filter.player !== undefined ||
      (noun.filter.anyTarget === true && !eachOfUpToX && !eachOfX) ||
      noun.orCard !== undefined ||
      noun.minTargets !== undefined ||
      anyNumberTarget ||
      noun.perOpponent === true ||
      noun.otherTarget === true ||
      noun.upToThatMany === true
    ) {
      return failure(noun, []);
    }
  }
  if (upToDefinedX || upToEnteredX || upToCycleX || upToMonstrousX) {
    if (
      noun.filter.player !== undefined ||
      (noun.filter.anyTarget === true && noun.rule !== 'noun.each-of-up-to-x-targets') ||
      noun.orCard !== undefined ||
      noun.minTargets !== undefined ||
      anyNumberTarget ||
      noun.perOpponent === true ||
      noun.otherTarget === true ||
      noun.upToThatMany === true
    ) {
      return failure(noun, []);
    }
  }
  // Comet Storm (CR 702.33c, 601.2b-c): "choose any target, then choose another target for each time ~ was kicked" is the engine's `countKicks` of any target, in a spell's own text
  // (the kicks of an ability are not announced for it). Nothing else about the noun may set a count.
  if (
    noun.countKicks === true &&
    (ctx.owner !== 'spell' ||
      ctx.triggeredBody ||
      noun.det !== 'target' ||
      noun.count !== undefined ||
      noun.upTo === true ||
      noun.minTargets !== undefined ||
      anyNumberTarget ||
      noun.perOpponent === true ||
      noun.otherTarget === true ||
      noun.chosenByOpponent === true ||
      noun.upToThatMany === true ||
      // Strength of the Tajuru: the other form of the slot is a plain creature ("choose target creature, then choose another target creature for each time ~ was kicked").
      (noun.filter.anyTarget !== true &&
        (noun.other ||
          noun.filter.player !== undefined ||
          noun.orSpell !== undefined ||
          noun.orCard !== undefined ||
          noun.filter.raw !== 'creature')))
  ) {
    return failure(noun, []);
  }
  if (!ctx.targets.some((t) => t.id === id)) {
    let spec: TargetSpec;
    if (noun.filter.anyTarget === true) {
      if (noun.chosenByOpponent === true) {
        const blocked = missingFeatures(['selector:targetChosenBy']);
        if (blocked.length > 0) return failure(noun, blocked);
      }
      // "each of up to two other targets" (stage P34, D-152, CR 115.3): none of them a target of the slot of this ability before it.
      let differentFrom: string | undefined;
      if (noun.otherTarget === true) {
        differentFrom = ctx.targets[ctx.targets.length - 1]?.id;
        if (differentFrom === undefined) return failure(noun, []);
      }
      // Batroc the Leaper (CR 107.3c, 603.3d): "each of up to X targets, where X is the number of times he was kicked": as many targets as that amount is as the ability goes on the stack.
      let anyUpToAmount: Amount | undefined;
      if (upToDefinedX) {
        const blocked = missingFeatures(['selector:upToAmount']);
        if (blocked.length > 0) return failure(noun, blocked);
        const defined = ctx.xIs;
        const lowered = lowerDefinedX(defined, ctx, noun);
        if (!lowered.ok) return lowered;
        if (defined !== null) defined.used = true;
        anyUpToAmount = lowered.value;
      }
      if (noun.countKicks === true) {
        const blocked = missingFeatures(['selector:countKicks']);
        if (blocked.length > 0) return failure(noun, blocked);
      }
      if (eachOfUpToX || eachOfX) {
        const blocked = missingFeatures(['selector:countX', 'selector:countXAnyTarget']);
        if (blocked.length > 0) return failure(noun, blocked);
        // The X is read by the spell: the face announces it (`SpellText.x`).
        ctx.usesX = true;
      }
      spec = {
        id,
        what: {
          kind: 'anyTarget',
          // Red Hulk (CR 115.1, 109.1): "any other target" as the first target of an ability of a permanent: not that permanent.
          ...(noun.other === true ? { other: true as const } : {}),
          // Wrathful Raptors (CR 115.1): "any target that isn't a Dinosaur".
          ...(noun.filter.notSubtypes === undefined
            ? {}
            : { excluding: { subtypes: noun.filter.notSubtypes } }),
        },
        // Fireball (CR 115.4, 601.2c): "any number of targets", none at least and as many as there are legal ones at most.
        ...(anyNumberTarget
          ? { anyNumber: true as const }
          : noun.countKicks === true
            ? { countKicks: true as const }
            : eachOfUpToX
              ? { countX: true as const, min: 0 }
              : eachOfX
                ? { countX: true as const }
                : anyUpToAmount === undefined
                  ? boundsOf(noun)
                  : { upToAmount: anyUpToAmount }),
        ...(differentFrom === undefined ? {} : { differentFrom }),
        ...(noun.chosenByOpponent === true ? { chosenBy: 'opponent' as const } : {}),
      };
    } else if (noun.filter.player !== undefined && noun.filter.orPermanent === true) {
      // "target permanent or opponent" (Mutated Cultist, issue 115, CR 115.1): the engine's `playerOrObject` with an empty filter, any permanent.
      const blocked = missingFeatures(['selector:playerOrObject']);
      if (blocked.length > 0) return failure(noun, blocked);
      spec = {
        id,
        what: { kind: 'playerOrObject', player: noun.filter.player, filter: {} },
        ...boundsOf(noun),
      };
    } else if (
      noun.filter.player !== undefined &&
      noun.filter.orTheirCreatureOrPlaneswalker === true
    ) {
      // All Will Be One (CR 115.1): an opponent, or a creature or planeswalker an opponent controls.
      const blocked = missingFeatures(['selector:playerOrObject', 'selector:anyOf']);
      if (blocked.length > 0) return failure(noun, blocked);
      spec = {
        id,
        what: {
          kind: 'playerOrObject',
          player: noun.filter.player,
          filter: {
            anyOf: [{ types: ['creature'] }, { types: ['planeswalker'] }],
            controller: 'opponent',
          },
        },
        ...boundsOf(noun),
      };
    } else if (noun.filter.player !== undefined && noun.filter.orPlaneswalker === true) {
      // "target player or planeswalker" (stage P47, D-200, CR 115.1): the engine's `playerOrObject`.
      const blocked = missingFeatures(['selector:playerOrObject']);
      if (blocked.length > 0) return failure(noun, blocked);
      spec = {
        id,
        what: {
          kind: 'playerOrObject',
          player: noun.filter.player,
          filter: { types: ['planeswalker'] },
        },
        ...boundsOf(noun),
      };
    } else if (noun.filter.player !== undefined) {
      // "with different controllers" is said of permanents, never of players.
      if (noun.differentControllers === true) return failure(noun, []);
      if (anyNumberTarget) {
        const blocked = missingFeatures(['selector:anyNumber']);
        if (blocked.length > 0) return failure(noun, blocked);
      }
      // Explosion of Riches (CR 115.1, 603.3d): "target opponent chosen at random from among your opponents": the engine picks the one target as the ability goes on the stack.
      if (noun.randomTarget === true) {
        const blocked = missingFeatures(['selector:targetRandom']);
        if (blocked.length > 0) return failure(noun, blocked);
        if (anyNumberTarget || noun.filter.player !== 'opponent') return failure(noun, []);
      }
      // Cybernetica Datasmith (CR 115.1, 115.3): "Target player draws a card. Another target player creates a token.": the word "another" makes the second player a
      // different one from the player target before it (the engine's `differentFrom`); a trigger about a player (The Lord of Pain) has no earlier slot, so keeps its meaning.
      const earlier = ctx.targets[ctx.targets.length - 1];
      const anotherPlayer =
        noun.filter.player === 'otherThanTriggerPlayer' &&
        earlier?.what.kind === 'player' &&
        !anyNumberTarget &&
        noun.randomTarget !== true
          ? earlier.id
          : undefined;
      // Outside a trigger about a player, "another target player" with no player target before it names nothing to be different from.
      if (
        noun.filter.player === 'otherThanTriggerPlayer' &&
        anotherPlayer === undefined &&
        !ctx.triggeredBody
      ) {
        return failure(noun, []);
      }
      spec = anotherPlayer
        ? {
            id,
            what: { kind: 'player', filter: 'any' },
            ...boundsOf(noun),
            differentFrom: anotherPlayer,
          }
        : anyNumberTarget
          ? { id, what: { kind: 'player', filter: noun.filter.player }, anyNumber: true }
          : {
              id,
              what: { kind: 'player', filter: noun.filter.player },
              ...boundsOf(noun),
              ...(noun.randomTarget === true ? { random: true as const } : {}),
            };
    } else if (noun.orSpell !== undefined) {
      // "target spell or creature" (issue 81, Fatehold Charm, CR 115.1): the engine's slot of a permanent or a spell; one target, nothing else about the noun.
      if (
        noun.upTo === true ||
        noun.other ||
        noun.otherTarget === true ||
        anyNumberTarget ||
        noun.perOpponent === true ||
        noun.upToThatMany === true ||
        noun.count !== undefined
      ) {
        return failure(noun, []);
      }
      const blocked = missingFeatures([
        'selector:objectOrSpell',
        // Endless Detour (CR 115.1, 404.1): "target spell, nonland permanent, or card in a graveyard": the third half, a card of any graveyard.
        ...(noun.orCard === undefined ? [] : (['ability:spellPermanentOrCard'] as const)),
      ]);
      if (blocked.length > 0) return failure(noun, blocked);
      const permanents = lowerFilter(noun, ctx.thatPlayer?.selector.kind);
      if (!permanents.ok) return permanents;
      const spells = lowerFilterAt(noun.orSpell, { ...noun, other: false }, false);
      if (!spells.ok) return spells;
      const cards =
        noun.orCard === undefined
          ? undefined
          : lowerFilterAt(noun.orCard, { ...noun, other: false }, false);
      if (cards !== undefined && !cards.ok) return cards;
      spec = {
        id,
        what: {
          kind: 'objectOrSpell',
          filter: permanents.value,
          spell: spells.value,
          ...(cards === undefined ? {} : { card: cards.value }),
        },
        ...boundsOf(noun),
      };
    } else if (noun.orCard !== undefined) {
      // "up to three other target creatures from the battlefield and/or creature cards from graveyards" (D-270, CR 115.1): the engine's slot of two zones. The text of a
      // spell has no such slot (the engine reads it in a triggered ability only), and nothing else about the noun may be set that the slot does not say.
      if (ctx.owner === 'spell') return failure(noun, []);
      if (
        noun.upToThatMany === true ||
        anyNumberTarget ||
        noun.perOpponent === true ||
        noun.otherTarget === true ||
        noun.atLeastOne === true ||
        noun.greatest !== undefined ||
        noun.least !== undefined ||
        noun.dealtCombatDamageToYou === true ||
        noun.filter.manaValueAtMostX === true ||
        noun.filter.manaValueAtMostAmount !== undefined ||
        noun.upTo !== true
      ) {
        return failure(noun, []);
      }
      const blocked = missingFeatures(['selector:objectOrGraveyardCard']);
      if (blocked.length > 0) return failure(noun, blocked);
      const permanents = lowerFilter(noun, ctx.thatPlayer?.selector.kind);
      if (!permanents.ok) return permanents;
      const cards = lowerFilterAt(noun.orCard, { ...noun, other: false }, false);
      if (!cards.ok) return cards;
      spec = {
        id,
        what: { kind: 'objectOrGraveyardCard', filter: permanents.value, card: cards.value },
        ...boundsOf(noun),
      };
    } else {
      // "return target nonland permanent card with mana value X or less from your graveyard ..., where X is ~'s power" (stage P68, D-230, CR 202.3, 601.2c):
      // the X the sentence defines becomes the limit of the filter, read as the targets are chosen.
      let atMost: ObjectFilter['manaValueAtMost'];
      let exact = false;
      let subject: IrNoun = noun;
      if (noun.filter.manaValueAtMostAmount !== undefined) {
        const missing = missingFeatures(['selector:manaValueAtMost']);
        if (missing.length > 0) return failure(noun, missing);
        const dynamic = noun.filter.manaValueAtMostAmount;
        if (dynamic.kind === 'manaValueOf') {
          // "with mana value less than or equal to that spell's mana value" (CR 202.3, 603.3d): the spell that caused a cast trigger, read as the targets are
          // chosen and again as the ability resolves (the engine's `manaValueOf` of the `triggerSubject`). No other object is the limit of a filter.
          if (!ctx.castTrigger) return failure(noun, []);
          const limit = objectRefOf(dynamic.of, ctx, { triggerSubject: true });
          if (!limit.ok) return limit;
          if (limit.value.kind !== 'triggerSubject') return failure(noun, []);
          atMost = { kind: 'manaValueOf', of: limit.value };
        } else if (dynamic.kind === 'controllerLifeLostThisTurn') {
          // "with mana value less than or equal to the amount of life you lost this turn" (Betor, CR 119.3, 202.3): the controller's own, read as the targets are chosen and again as it resolves.
          const blockedLife = missingFeatures(['amount:controllerLifeLostThisTurn']);
          if (blockedLife.length > 0) return failure(noun, blockedLife);
          atMost = { kind: 'controllerLifeLostThisTurn' };
        } else if (dynamic.kind === 'powerOf') {
          // "with mana value less than or equal to ~'s power" (Carmen, Cruel Skymarcher, CR 202.3, 208.1, 113.7a): the power of the permanent with the ability, as it is now or as it last
          // was, read as the targets are chosen and again as the ability resolves (the engine's `powerOf` of `this`).
          if (dynamic.of.det !== 'self') return failure(noun, []);
          const blockedPower = missingFeatures(['amount:powerOf']);
          if (blockedPower.length > 0) return failure(noun, blockedPower);
          atMost = { kind: 'powerOf', of: { kind: 'this' } };
        } else if (dynamic.kind === 'countersOn') {
          // "with mana value less than or equal to the number of counters on that creature" (Puca's Covenant, CR 202.3, 122.1, 603.10a): the counters of the permanent the trigger
          // is about, as it last was, read as the targets are chosen and again as the ability resolves (the engine's `countersOn` of the `triggerSubject`).
          const blockedCounters = missingFeatures(['amount:countersOn']);
          if (blockedCounters.length > 0) return failure(noun, blockedCounters);
          const limit = objectRefOf(dynamic.of, ctx, { triggerSubject: true });
          if (!limit.ok) return limit;
          if (limit.value.kind !== 'triggerSubject') return failure(noun, []);
          atMost = {
            kind: 'countersOn',
            of: limit.value,
            ...(dynamic.counter === undefined ? {} : { counter: dynamic.counter }),
          };
        } else if (dynamic.kind === 'aggregate' && dynamic.stat === 'counters') {
          // "with mana value less than or equal to the number of counters among permanents you control" (Dimension X Pizzasaur, CR 122.1, 202.3): the total of the counters of every kind
          // on the permanents the group names, read as the targets are chosen and again as the ability resolves (the engine's `aggregate`). The group names no target.
          const blockedAmong = missingFeatures(['amount:aggregate']);
          if (blockedAmong.length > 0) return failure(noun, blockedAmong);
          if (
            dynamic.how !== 'total' ||
            dynamic.asCast === true ||
            typeof dynamic.of.filter.controller === 'object'
          ) {
            return failure(noun, []);
          }
          const group = lowerFilter(dynamic.of);
          if (!group.ok) return group;
          atMost = {
            kind: 'aggregate',
            how: dynamic.how,
            stat: 'counters',
            filter: group.value,
          };
        } else if (dynamic.kind === 'countOf' && dynamic.of.filter.controller === 'you') {
          // "with mana value less than or equal to the number of lands you control" (Anticausal Vestige, CR 202.3, 608.2h): the permanents of the controller of the effect, counted as it resolves.
          const blockedCount = missingFeatures(['amount:countOf']);
          if (blockedCount.length > 0) return failure(noun, blockedCount);
          const counted = lowerFilter(dynamic.of);
          if (!counted.ok) return counted;
          atMost = { kind: 'countOf', filter: counted.value };
        } else {
          if (dynamic.kind !== 'countOf' || typeof dynamic.of.filter.controller !== 'object') {
            return failure(noun, []);
          }
          const ownerNoun = dynamic.of.filter.controller.noun;
          if (ownerNoun.det !== 'controllerOf' || ownerNoun.of?.ref !== noun.ref) {
            return failure(noun, []);
          }
          const owner = playerSelectorOf(ownerNoun, ctx);
          if (!owner.ok) return owner;
          const { controller: _controller, ...countFilter } = dynamic.of.filter;
          void _controller;
          const counted = lowerFilter({ ...dynamic.of, filter: countFilter });
          if (!counted.ok) return counted;
          atMost = { kind: 'countOf', filter: { ...counted.value, owner: owner.value } };
        }
        const { manaValueAtMostAmount: _amount, manaValueExact: _exact, ...rest } = noun.filter;
        void _amount;
        void _exact;
        // "with mana value equal to that spell's mana value" (CR 202.3): the exact value, not at most it.
        if (noun.filter.manaValueExact === true) {
          const exactBlocked = missingFeatures(['selector:manaValueExact']);
          if (exactBlocked.length > 0) return failure(noun, exactBlocked);
          exact = true;
        }
        subject = { ...noun, filter: rest };
      }
      if (noun.filter.manaValueAtMostX === true && ctx.xIs === null && ctx.entersX) {
        // CR 107.3m (D2 group, Kinetic Ooze): "destroy up to one target artifact or enchantment with mana value X or less" in the enters trigger of the permanent itself: the X of the
        // spell it came from.
        const missing = missingFeatures(['selector:manaValueAtMost', 'amount:enteredX']);
        if (missing.length > 0) return failure(noun, missing);
        atMost = { kind: 'enteredX' };
        const { manaValueAtMostX: _x, ...rest } = noun.filter;
        void _x;
        subject = { ...noun, filter: rest };
      } else if (noun.filter.manaValueAtMostX === true) {
        const defined = ctx.xIs;
        const missing = missingFeatures(['selector:manaValueAtMost']);
        if (missing.length > 0) return failure(noun, missing);
        if (defined === null) {
          // "return target creature card with mana value X or less from your graveyard" (Profane Command, CR 107.3a, 202.3, 601.2b-c): no sentence defines X, so it is the X
          // announced for the spell (or activated ability) before its targets are chosen; a triggered ability announces none.
          if (ctx.triggeredBody) return failure(noun, []);
          ctx.usesX = true;
          atMost = { kind: 'x' };
        } else {
          defined.used = true;
          const amount = defined.lower === undefined ? failure(noun, []) : defined.lower();
          if (!amount.ok) return amount;
          atMost = amount.value;
        }
        const { manaValueAtMostX: _x, ...rest } = noun.filter;
        void _x;
        subject = { ...noun, filter: rest };
      }
      // "return another target permanent card ... from your graveyard" in the trigger of a creature that died (Puca's Covenant, CR 400.7, 603.10a, 109.1): "another" is besides the card
      // that creature became, which the permanent with the ability is not (it is no card in a graveyard).
      const exceptDying =
        ctx.deathOfOther &&
        subject.other &&
        subject.otherTarget !== true &&
        subject.filter.zone === 'graveyard';
      if (exceptDying) {
        const blockedExcept = missingFeatures(['selector:notTriggerCard']);
        if (blockedExcept.length > 0) return failure(noun, blockedExcept);
        subject = { ...subject, other: false };
      }
      // Scrap Trawler (CR 202.3, 603.10a, 608.2h): "target artifact card in your graveyard with lesser mana value" in the trigger of a death: less than the mana value of the permanent that
      // died (the trigger's subject, as it last was on the battlefield), read as the targets are chosen and again as the ability resolves (`manaValueBelow` of the `triggerSubject`).
      let lesserThanSubject = false;
      if (noun.filter.lesserThanTriggerSubject === true) {
        const blockedLesser = missingFeatures([
          'selector:manaValueBelow',
          'selector:triggerSubject',
          'amount:manaValueOf',
        ]);
        if (blockedLesser.length > 0) return failure(noun, blockedLesser);
        // Clement, the Worrywort (CR 202.3, 603.2, 608.2h): "return up to one target creature you control with lesser mana value" in the trigger of a permanent entering: less than the
        // mana value of the permanent that entered, as it is (or as it last was, once it has left).
        const ofDeath = ctx.diesTrigger && noun.filter.zone === 'graveyard';
        const ofEntering =
          ctx.entersTrigger && (noun.filter.zone ?? 'battlefield') === 'battlefield';
        if ((!ofDeath && !ofEntering) || atMost !== undefined) {
          return failure(noun, []);
        }
        const { lesserThanTriggerSubject: _lesser, ...rest } = subject.filter;
        void _lesser;
        subject = { ...subject, filter: rest };
        lesserThanSubject = true;
      }
      // Jailbreak (CR 202.3, 603.12): "target permanent card with equal or lesser mana value from your graveyard" in the reflexive ability of the permanent an instruction before it put onto the
      // battlefield: at most its mana value, as it is or as it last was (`manaValueAtMost` of `moved`, which the ability carries).
      if (noun.filter.manaValueAtMostMoved === true) {
        const blockedMoved = missingFeatures(['selector:manaValueAtMost', 'amount:manaValueOf']);
        if (blockedMoved.length > 0) return failure(noun, blockedMoved);
        if (!ctx.afterMoved || noun.filter.zone !== 'graveyard' || atMost !== undefined) {
          return failure(noun, []);
        }
        const { manaValueAtMostMoved: _moved, ...rest } = subject.filter;
        void _moved;
        subject = { ...subject, filter: rest };
        atMost = { kind: 'manaValueOf', of: { kind: 'moved' } };
      }
      // Reunion of the House (CR 115.1, 208.1): "any number of target creature cards with total power 10 or less": the limit is the slot's, not the filter's.
      let totalPower: number | undefined;
      if (noun.filter.totalPowerAtMost !== undefined) {
        const blockedTotal = missingFeatures(['selector:totalPowerAtMost']);
        if (blockedTotal.length > 0) return failure(noun, blockedTotal);
        if (!anyNumberTarget) return failure(noun, []);
        totalPower = noun.filter.totalPowerAtMost;
        const { totalPowerAtMost: _limit, ...rest } = subject.filter;
        void _limit;
        subject = { ...subject, filter: rest };
      }
      // The War in Heaven (CR 115.1, 202.3): "up to three target creature cards with total mana value 8 or less in your graveyard": the limit is the slot's, of up to a number of targets.
      let totalManaUpTo: number | undefined;
      if (noun.filter.totalManaValueAtMost !== undefined) {
        const blockedTotal = missingFeatures(['selector:totalManaValueAtMost']);
        if (blockedTotal.length > 0) return failure(noun, blockedTotal);
        if (
          anyNumberTarget ||
          !noun.upTo ||
          noun.count?.kind !== 'number' ||
          noun.det !== 'target'
        ) {
          return failure(noun, []);
        }
        totalManaUpTo = noun.filter.totalManaValueAtMost;
        const { totalManaValueAtMost: _limitMana, ...rest } = subject.filter;
        void _limitMana;
        subject = { ...subject, filter: rest };
      }
      // "Destroy target creature with power X or less" (Aryel, CR 107.3a, 602.2b): the X the ability announces (its cost taps X permanents), read as the target is chosen; only in an activated ability, whose
      // values of X the engine narrows to those that leave a target; not a spell or a trigger, or a sentence that defines X itself.
      let powerAtMostX = false;
      if (subject.filter.powerAtMostX === true) {
        const blockedPower = missingFeatures(['selector:powerAtMostX']);
        if (blockedPower.length > 0) return failure(noun, blockedPower);
        if (!ctx.activatedBody || ctx.xIs !== null) return failure(noun, []);
        ctx.usesX = true;
        const { powerAtMostX: _p, ...rest } = subject.filter;
        void _p;
        subject = { ...subject, filter: rest };
        powerAtMostX = true;
      }
      const loweredFilter = lowerFilter(subject, ctx.thatPlayer?.selector.kind);
      if (!loweredFilter.ok) return loweredFilter;
      const lowered = powerAtMostX
        ? { ...loweredFilter, value: { ...loweredFilter.value, powerAtMostX: true as const } }
        : loweredFilter;
      const withExcept = exceptDying
        ? { ...lowered, value: { ...lowered.value, notTriggerCard: true as const } }
        : lowered;
      const filter = lesserThanSubject
        ? {
            ...withExcept,
            value: {
              ...withExcept.value,
              manaValueBelow: {
                kind: 'manaValueOf' as const,
                of: { kind: 'triggerSubject' as const },
              },
            },
          }
        : atMost === undefined
          ? withExcept
          : {
              ...withExcept,
              value: {
                ...withExcept.value,
                manaValueAtMost: atMost,
                ...(exact ? { manaValueExact: true as const } : {}),
              },
            };
      // "target creature with mana value X" (CR 107.3a, 601.2b): the spell announces the X its target is read against (`SpellText.x`).
      if (filter.value.manaValueX === true) ctx.usesX = true;
      // "for each opponent, exile up to one target ... that player controls" (stage P33, D-150, CR 115.1, 601.2c): one slot with at most one
      // target of each opponent, whose bounds are those of the slot ("up to one" for each).
      // "up to that many target creatures" (stage P41, D-188, CR 603.12): as many targets, at most, as the permanents the resolution that created
      // the reflexive ability sacrificed.
      if (noun.upToThatMany === true) {
        const blocked = missingFeatures([
          upToLifeGained ? 'selector:upToTriggerAmount' : 'selector:upToThatMany',
        ]);
        if (blocked.length > 0) return failure(noun, blocked);
      }
      // "tap up to X target nonland permanents, where X is the number of cards looked at while scrying this way" (D-513, CR 603.3d, 701.22): the number of the scry event, so
      // only the body of a trigger of a scry reads it, and the noun has no other count.
      if (noun.upToTriggerAmount === true) {
        const blocked = missingFeatures(['selector:upToTriggerAmount']);
        if (blocked.length > 0) return failure(noun, blocked);
        // Froghemoth (CR 510.2, 603.3d): "up to that many target cards" in the body of "Whenever ~ deals combat damage to a player" is the damage that event carries.
        const carriesNumber =
          ctx.scryTrigger ||
          (ctx.combatDamageToPlayerTrigger &&
            noun.rule === 'noun.up-to-that-many-target-graveyard-cards');
        if (!carriesNumber || noun.det !== 'target') return failure(noun, []);
      }
      if (upToCycleX) {
        const blocked = missingFeatures(['selector:upToTriggerAmount']);
        if (blocked.length > 0) return failure(noun, blocked);
      }
      // "another target artifact or creature you control" after a first target (stage P64, D-217, CR 115.3): not the target of the slot before it.
      const apart = noun.otherTarget === true ? ctx.targets[ctx.targets.length - 1]?.id : undefined;
      if (noun.otherTarget === true && apart === undefined) return failure(noun, []);
      // "another target creature that player controls" (Breaking of the Fellowship, CR 115.3, 109.4): controlled by the controller of the target of the slot before it, which is an object.
      let sameController: string | undefined;
      if (noun.sameControllerAsPrevious === true) {
        const blocked = missingFeatures(['selector:sameControllerAs']);
        if (blocked.length > 0) return failure(noun, blocked);
        const before = ctx.targets[ctx.targets.length - 1];
        if (apart === undefined || before?.what.kind !== 'object') return failure(noun, []);
        sameController = before.id;
      }
      if (anyNumberTarget) {
        const blocked = missingFeatures(['selector:anyNumber']);
        if (blocked.length > 0) return failure(noun, blocked);
      }
      // Bladegriff Prototype (CR 603.3d): "target nonland permanent of that player's choice": the player of the event chooses the target.
      if (noun.chosenByTriggerPlayer === true) {
        const blocked = missingFeatures(['selector:targetChosenBy']);
        if (blocked.length > 0) return failure(noun, blocked);
      }
      if (noun.differentControllers === true) {
        const blocked = missingFeatures(['selector:differentControllers']);
        if (blocked.length > 0) return failure(noun, blocked);
        // Only a slot of any number of objects, or of up to a number of them ("up to two target artifacts and/or enchantments controlled by different players"), says it.
        // Run Away Together: "two target creatures controlled by different players" is exactly that many (`boundsOf` gives the fewest and the most).
        if (
          !anyNumberTarget &&
          !(noun.count?.kind === 'number' && (noun.upTo || noun.count.value >= 2))
        ) {
          return failure(noun, []);
        }
      }
      if (noun.differentManaValues === true) {
        const blocked = missingFeatures(['selector:differentManaValues']);
        if (blocked.length > 0) return failure(noun, blocked);
        if (!anyNumberTarget) return failure(noun, []);
      }
      if (noun.equalToughness === true) {
        const blocked = missingFeatures(['selector:equalToughness']);
        if (blocked.length > 0) return failure(noun, blocked);
        // Only a slot of any number of objects says it.
        if (!anyNumberTarget) return failure(noun, []);
      }
      // Rampaging Yao Guai (CR 115.1, 202.3, 107.3m): "any number of target artifacts and/or enchantments with total mana value X or less": the limit is the slot's. X is the
      // X of the spell it is read in, or, in the enters trigger of the permanent itself, the X of the spell the permanent came from.
      let totalMana: Amount | undefined;
      if (noun.totalManaValueAtMost !== undefined) {
        const blocked = missingFeatures(['selector:totalManaValueAtMost']);
        if (blocked.length > 0) return failure(noun, blocked);
        if (!anyNumberTarget) return failure(noun, []);
        if (noun.totalManaValueAtMost === 'x' && ctx.xIs?.amount.kind === 'dieResult') {
          // Ancient Brass Dragon (CR 706.2): "... total mana value X or less ..., where X is the result": the roll before it in the same text.
          if (ctx.dieSides === null) return failure(noun, []);
          ctx.xIs.used = true;
          totalMana = { kind: 'dieResult' };
        } else if (noun.totalManaValueAtMost === 'x') {
          // Any other sentence that defines X ("where X is ...") is not read here.
          if (ctx.xIs !== null) return failure(noun, []);
          if (ctx.triggeredBody) {
            if (!ctx.entersX) return failure(noun, []);
            const blockedEntered = missingFeatures(['amount:enteredX']);
            if (blockedEntered.length > 0) return failure(noun, blockedEntered);
            totalMana = { kind: 'enteredX' };
          } else {
            ctx.usesX = true;
            totalMana = { kind: 'x' };
          }
        } else {
          totalMana = noun.totalManaValueAtMost;
        }
      }
      if (noun.perOpponentPoisonAtLeast !== undefined) {
        const blocked = missingFeatures(['selector:opponentsWithPoison']);
        if (blocked.length > 0) return failure(noun, blocked);
        if (noun.perOpponent !== true) return failure(noun, []);
      }
      if (noun.singleGraveyard === true) {
        const blocked = missingFeatures(['selector:singleGraveyard']);
        if (blocked.length > 0) return failure(noun, blocked);
        // The engine's `singleGraveyard` is the plain slot of a count: not any number, not a number of each opponent.
        if (anyNumberTarget || noun.perOpponent === true) return failure(noun, []);
      }
      if (noun.everyController === true) {
        const blocked = missingFeatures(['selector:everyController']);
        if (blocked.length > 0) return failure(noun, blocked);
        if (noun.perOpponent !== true && (!anyNumberTarget || noun.differentControllers !== true))
          return failure(noun, []);
      }
      let upToAmount: Amount | undefined;
      let upToMilledAmount = false;
      if (upToEnteredX) {
        const blocked = missingFeatures(['selector:upToAmount', 'amount:enteredX']);
        if (blocked.length > 0) return failure(noun, blocked);
        upToAmount = { kind: 'enteredX' };
      }
      if (upToMonstrousX) {
        const blocked = missingFeatures(['selector:upToAmount', 'amount:monstrousX']);
        if (blocked.length > 0) return failure(noun, blocked);
        upToAmount = { kind: 'monstrousX' };
      }
      if (upToDefinedX) {
        const blocked = missingFeatures(['selector:upToAmount']);
        if (blocked.length > 0) return failure(noun, blocked);
        const defined = ctx.xIs;
        const lowered = lowerDefinedX(defined, ctx, noun);
        if (!lowered.ok) return lowered;
        if (defined !== null) defined.used = true;
        upToAmount = lowered.value;
        // The Wise Mothman (CR 603.3d, 701.17a): "up to X target creatures, where X is the number of nonland cards milled this way" is the number the milled event carries, as it is
        // for a scry: the slot takes up to as many targets as that.
        if (
          typeof lowered.value === 'object' &&
          lowered.value.kind === 'triggerDamage' &&
          ctx.milledTrigger !== null
        ) {
          const blocked = missingFeatures(['selector:upToTriggerAmount']);
          if (blocked.length > 0) return failure(noun, blocked);
          upToAmount = undefined;
          upToMilledAmount = true;
        }
      }
      if (countX) {
        const blocked = missingFeatures(['selector:countX']);
        if (blocked.length > 0) return failure(noun, blocked);
        // The X is read by the spell: the face announces it (`SpellText.x`).
        ctx.usesX = true;
      }
      // Power Pack (CR 115.1, 603.3d): "target ... card from your graveyard chosen at random": the engine picks the one target as the ability goes on the stack.
      if (noun.randomTarget === true) {
        const blocked = missingFeatures(['selector:targetRandom']);
        if (blocked.length > 0) return failure(noun, blocked);
        if (!ctx.triggeredBody || countX || anyNumberTarget || noun.perOpponent === true) {
          return failure(noun, []);
        }
      }
      if (noun.countKicks === true) {
        const blocked = missingFeatures(['selector:countKicks']);
        if (blocked.length > 0) return failure(noun, blocked);
      }
      spec = countX
        ? {
            id,
            what: { kind: 'object', filter: filter.value },
            countX: true,
            ...(noun.upTo ? { min: 0 } : {}),
          }
        : noun.countKicks === true
          ? { id, what: { kind: 'object', filter: filter.value }, countKicks: true as const }
          : anyNumberTarget
            ? {
                id,
                what: { kind: 'object', filter: filter.value },
                anyNumber: true,
                ...(totalPower === undefined ? {} : { totalPowerAtMost: totalPower }),
                ...(totalMana === undefined ? {} : { totalManaValueAtMost: totalMana }),
                ...(noun.differentControllers === true
                  ? { differentControllers: true as const }
                  : {}),
                ...(noun.everyController === true ? { everyController: true as const } : {}),
                ...(noun.equalToughness === true ? { equalToughness: true as const } : {}),
                ...(noun.differentManaValues === true
                  ? { differentManaValues: true as const }
                  : {}),
              }
            : noun.perOpponent === true
              ? {
                  id,
                  what: { kind: 'object', filter: filter.value },
                  onePerOpponent: true,
                  ...(noun.everyController === true ? { everyController: true as const } : {}),
                  ...(noun.perOpponentPoisonAtLeast === undefined
                    ? {}
                    : { opponentsWithPoisonAtLeast: noun.perOpponentPoisonAtLeast }),
                }
              : upToAmount !== undefined
                ? { id, what: { kind: 'object', filter: filter.value }, upToAmount }
                : noun.upToTriggerAmount === true ||
                    upToCycleX ||
                    upToMilledAmount ||
                    upToLifeGained
                  ? { id, what: { kind: 'object', filter: filter.value }, upToTriggerAmount: true }
                  : noun.upToThatMany === true
                    ? {
                        id,
                        what: { kind: 'object', filter: filter.value },
                        // Loamcrafter Faun (CR 603.12): after "discard one or more land cards", "that many" is the cards discarded.
                        upToThatMany: ctx.thisWay === 'discarded' ? ('discarded' as const) : true,
                      }
                    : {
                        id,
                        what: { kind: 'object', filter: filter.value },
                        ...boundsOf(noun),
                        ...(totalManaUpTo === undefined
                          ? {}
                          : { totalManaValueAtMost: totalManaUpTo }),
                        ...(noun.randomTarget === true ? { random: true as const } : {}),
                        ...(noun.differentControllers === true
                          ? { differentControllers: true as const }
                          : {}),
                        ...(noun.singleGraveyard === true
                          ? { singleGraveyard: true as const }
                          : {}),
                        ...(apart === undefined ? {} : { differentFrom: apart }),
                        ...(sameController === undefined
                          ? {}
                          : { sameControllerAs: sameController }),
                        ...(noun.chosenByTriggerPlayer === true
                          ? { chosenBy: 'triggerPlayer' as const }
                          : {}),
                        // "a third target creature" (CR 115.3): also none of the targets of the slots before the nearest one.
                        ...(apart === undefined ||
                        noun.otherTargetAll !== true ||
                        ctx.targets.length < 2
                          ? {}
                          : { alsoDifferentFrom: ctx.targets.slice(0, -1).map((t) => t.id) }),
                      };
    }
    // Secret Tunnel (CR 115.1, 601.2c, 205.3m): "two target creatures you control that share a creature type": a slot of two or more objects (exactly that many).
    if (noun.shareCreatureType === true) {
      const blocked = missingFeatures(['selector:shareCreatureType']);
      if (blocked.length > 0) return failure(noun, blocked);
      if (
        spec.what.kind !== 'object' ||
        noun.upTo ||
        noun.count?.kind !== 'number' ||
        noun.count.value < 2 ||
        spec.min !== noun.count.value ||
        spec.max !== noun.count.value
      ) {
        return failure(noun, []);
      }
      spec = { ...spec, shareCreatureType: true };
    }
    ctx.targets.push(spec);
  }
  return { ok: true, value: id, rule: noun.rule };
}

/**
 * What a bound pronoun stands for: a target (`t1`: "Destroy target creature. Tap it."), the
 * object itself (`self`), the trigger's subject or actor, or a noun mentioned earlier (`m1`, `b1`,
 * `t1.2`), which the engine cannot refer back to yet (`selector:bound`).
 */
function followed(noun: IrNoun): { target: string } | { self: true } | { needs: FeatureRef } {
  const ref = noun.ref ?? '';
  if (noun.det === 'triggerSubject') return { needs: 'selector:triggerSubject' };
  if (noun.det === 'triggerActor') return { needs: 'selector:triggerActor' };
  if (ref === 'self') return { self: true };
  if (/^t\d+$/.test(ref)) return { target: ref };
  return { needs: 'selector:bound' };
}

/**
 * `this`, `thisSpell` or a declared target: something an effect can name directly. With `triggerSubject`, also the
 * object whose event caused the trigger ("it" in "Whenever a creature you control enters, it deals damage ...",
 * stage P28, D-131): the amounts and the damage source read it; every other caller leaves it unread.
 */
export interface RefOptions {
  readonly triggerSubject?: boolean;
  /**
   * "It" may be the card the permanent became (stage P30, D-135, CR 400.7, 603.10a): in a trigger of `~` dying or leaving the
   * battlefield (`ctx.itIsCard`), the engine's `thisCard`, for the effects that move that card ("exile it", "put it into its
   * owner's library").
   */
  readonly thisCard?: boolean;
  /**
   * "It" may be the object that the last move put onto the battlefield (stage P30, D-135, CR 400.7): the engine's `moved`, for the
   * effects that act on it afterwards ("If it's an Angel, put two +1/+1 counters on it"). Amounts read a target as it was.
   */
  readonly moved?: boolean;
  /**
   * "That token" and "it" may be the token the instruction before made (stage P48, D-205, CR 111.2, 400.7j): the engine's `moved`, for the effects that act on
   * it afterwards ("That token gains haste until end of turn", "then attach ~ to it").
   */
  readonly token?: boolean;
  /**
   * "That creature" may be the permanent a sacrifice of the same text sacrificed (stage P36, D-178, CR 603.12, 608.2h): the engine's `sacrificed`,
   * read in an amount ("deals damage equal to that creature's power").
   */
  readonly sacrificed?: boolean;
  /**
   * "That creature" may be the permanent an offered return of the same text returned (First Responder, CR 608.2h, 113.7a, 400.7): the engine's `movedFrom`, read in an amount ("counters
   * equal to that creature's power") as the permanent last was on the battlefield.
   */
  readonly movedFrom?: boolean;
  /**
   * "Those creatures" may be a group of "each" an earlier clause of the text named (D-517, CR 608.2c): the selector that clause lowered, read again as this effect runs (the
   * same group, since nothing between them changes who is in it). Only for the clauses that say it ("those creatures don't untap during ...").
   */
  readonly eachMention?: boolean;
}

export function objectRefOf(
  noun: IrNoun,
  ctx: LowerContext,
  options: RefOptions = {},
): LowerResult<ObjectRef> {
  // CR 509.3b: "that creature" of "Whenever ~ blocks a creature, ..." is the creature blocked (the engine's `triggerSources`), but the binding pass finds only `~` before it and would name the
  // permanent with the ability: refused rather than run on the wrong permanent. The pronoun that means a target or a token of the body has its own reference and is not this.
  if (
    ctx.blocksCreatureTrigger &&
    noun.rule === 'noun.that-object' &&
    noun.ref === 'self' &&
    /^that creature$/iu.test(noun.filter.raw.trim())
  ) {
    return failure(noun, []);
  }
  // CR 510.2, 603.2 (Phage the Untouchable, Ohran Viper): "that creature" of "Whenever ~ deals combat damage to a creature, ..." is the creature the damage was dealt to (the engine's
  // `triggerDamagedObject`), never the source the binding pass would find before it. Only where the caller reads the object of the trigger; refused anywhere else.
  if (
    ctx.combatDamageToCreatureTrigger &&
    (noun.det === 'anaphor' || noun.det === 'triggerSubject') &&
    /^that creature$/iu.test(noun.filter.raw.trim())
  ) {
    if (options.triggerSubject !== true) return failure(noun, []);
    return (
      gate(noun, ['selector:triggerDamagedObject']) ?? {
        ok: true,
        value: { kind: 'triggerDamagedObject' },
        rule: noun.rule,
      }
    );
  }
  if (options.thisCard === true && ctx.itIsCard && noun.det === 'triggerSubject') {
    return (
      gate(noun, ['selector:thisCard']) ?? {
        ok: true,
        value: { kind: 'thisCard' },
        rule: noun.rule,
      }
    );
  }
  // Experimental Lab (CR 701.62a, 608.2c, 400.7j): "that creature" after "manifest dread" is the creature it manifested, the engine's `moved`. Cloudform (CR 701.40a, 701.3): so is "it"
  // of "manifest the top card of your library and attach ~ to it" (the attach's own "it", `itWord`).
  if (
    options.moved === true &&
    ctx.manifestedCreature &&
    (noun.rule === 'noun.that-object' ||
      noun.rule === 'noun.it' ||
      (noun.itWord === true && noun.ref === 'moved')) &&
    (noun.det === 'anaphor' || noun.det === 'triggerSubject')
  ) {
    return (
      gate(noun, ['selector:moved']) ?? { ok: true, value: { kind: 'moved' }, rule: noun.rule }
    );
  }
  // "When ~ dies, return it to the battlefield under its owner's control and suspect it." (Presumed Dead, CR 400.7j, 701.60a): "it" after the one return is the object that return put onto
  // the battlefield, the engine's `moved`, not the card that died.
  if (options.moved === true && noun.rule === 'noun.it' && ctx.returnedToBattlefield) {
    return (
      gate(noun, ['selector:moved']) ?? { ok: true, value: { kind: 'moved' }, rule: noun.rule }
    );
  }
  // "Then if you control four or more lands, untap that land." (stage P36, D-178, CR 400.7j): the card a search found, the engine's `moved`.
  if (
    options.moved === true &&
    noun.det === 'anaphor' &&
    ctx.searched !== null &&
    noun.ref === ctx.searched
  ) {
    return (
      gate(noun, ['selector:moved']) ?? { ok: true, value: { kind: 'moved' }, rule: noun.rule }
    );
  }
  // "... on each other creature you control equal to that creature's toughness" (Canopy Gargantuan, CR 608.2c): the object of the group each placement is worked out for.
  if (noun.det === 'anaphor' && ctx.eachRef !== null && noun.ref === ctx.eachRef) {
    return (
      gate(noun, ['selector:eachObject']) ?? {
        ok: true,
        value: { kind: 'eachObject' },
        rule: noun.rule,
      }
    );
  }
  if (
    options.movedFrom === true &&
    noun.det === 'anaphor' &&
    ctx.movedFromRef !== null &&
    noun.ref === ctx.movedFromRef
  ) {
    return (
      gate(noun, ['selector:movedFrom']) ?? {
        ok: true,
        value: { kind: 'movedFrom' },
        rule: noun.rule,
      }
    );
  }
  if (
    options.sacrificed === true &&
    noun.det === 'anaphor' &&
    ctx.sacrificedRef !== null &&
    noun.ref === ctx.sacrificedRef
  ) {
    return (
      gate(noun, ['selector:sacrificed']) ?? {
        ok: true,
        value: { kind: 'sacrificed' },
        rule: noun.rule,
      }
    );
  }
  // "That token gains haste until end of turn", "then attach ~ to it" (stage P48, D-205, CR 400.7j): the token the instruction before made, the engine's `moved`.
  if (
    options.token === true &&
    noun.det === 'anaphor' &&
    ctx.madeToken !== null &&
    noun.ref === ctx.madeToken
  ) {
    return (
      gate(noun, ['selector:moved']) ?? { ok: true, value: { kind: 'moved' }, rule: noun.rule }
    );
  }
  // Pako, Arcane Retriever (CR 608.2c, 401): "exile the top card of each player's library and put a fetch counter on each of them": the cards the exile from every library moved, the engine's
  // `moved`, right after it (any other instruction in between moves other objects).
  if (
    options.moved === true &&
    noun.det === 'anaphor' &&
    noun.plural &&
    noun.ref === 'moved' &&
    ctx.lastExiledEachLibrary
  ) {
    return (
      gate(noun, ['selector:moved']) ?? { ok: true, value: { kind: 'moved' }, rule: noun.rule }
    );
  }
  // Urge to Feed (CR 608.2c, 701.26a): "each of those Vampires" after "tap any number of untapped Vampire creatures you control": the permanents that tap tapped, the engine's `tappedThisWay`.
  if (noun.det === 'anaphor' && ctx.tappedRef !== null && noun.ref === ctx.tappedRef) {
    return (
      gate(noun, ['selector:tappedThisWay']) ?? {
        ok: true,
        value: { kind: 'tappedThisWay' },
        rule: noun.rule,
      }
    );
  }
  // Terastodon (CR 608.2c, 400.7): "each permanent put into a graveyard this way", the permanents the destroy effects before it put there.
  if (noun.det === 'graveyardedThisWay') {
    return (
      gate(noun, ['selector:putIntoGraveyardThisWay']) ?? {
        ok: true,
        value: { kind: 'putIntoGraveyardThisWay' },
        rule: noun.rule,
      }
    );
  }
  if (noun.det === 'anaphor' || noun.det === 'triggerSubject') {
    if (noun.det === 'anaphor' && noun.ref !== undefined && ctx.chosenObjectRefs.has(noun.ref)) {
      return (
        gate(noun, ['selector:chosen']) ?? {
          ok: true,
          value: { kind: 'chosen', id: noun.ref },
          rule: noun.rule,
        }
      );
    }
    // Hidden Gibbons (CR 603.4): "..., if ~ is an enchantment, it becomes a 4/4 Ape creature": "it" is the permanent the condition is about.
    if (ctx.itIsConditionSubject && noun.rule === 'noun.it')
      return objectRefOf({ ...noun, det: 'self' }, ctx);
    const to = followed(noun);
    if ('needs' in to) {
      if (options.triggerSubject === true && noun.det === 'triggerSubject') {
        return (
          gate(noun, [to.needs]) ?? { ok: true, value: { kind: 'triggerSubject' }, rule: noun.rule }
        );
      }
      return gate(noun, [to.needs]) ?? failure(noun, []);
    }
    if ('self' in to) return objectRefOf({ ...noun, det: 'self' }, ctx);
    const blocked = gate(noun, ['selector:target']);
    if (blocked !== null) return blocked;
    // D-270: "them" of a slot of targets in two zones names permanents and cards of graveyards, which the engine moves only in the exile that names the slot.
    if (ctx.targets.some((t) => t.id === to.target && t.what.kind === 'objectOrGraveyardCard')) {
      return failure(noun, []);
    }
    // After an instruction that put this target onto the battlefield "it" is the new object (CR 400.7): the engine's `moved`.
    if (options.moved === true && ctx.movedOnto === to.target)
      return { ok: true, value: { kind: 'moved' }, rule: noun.rule };
    return { ok: true, value: { kind: 'target', id: to.target }, rule: noun.rule };
  }
  // "Tap enchanted creature", "unless that player is the monarch" (stage P31, D-139, CR 303.4b, 301.5a): the permanent the Aura or
  // Equipment with the ability is attached to, the engine's `attached`. Only on a face of that kind, and only a creature host.
  if (noun.det === 'enchanted' || noun.det === 'equipped') {
    const needed = noun.det === 'enchanted' ? 'Aura' : 'Equipment';
    const types = noun.filter.types ?? [];
    if (
      !ctx.faceSubtypes.includes(needed) ||
      // Frenzied Fugue (CR 303.4b): "enchanted permanent" says no type, the host is whatever the Aura is attached to.
      (types.length === 0 ? noun.det !== 'enchanted' : types.length !== 1) ||
      // Issue 128 (Mechanized Production): the host of an Aura with "Enchant artifact" may be an artifact too.
      // Teferi's Talent (CR 303.4b): the host of an Aura with "Enchant planeswalker" is a planeswalker.
      (types.length === 1 &&
        types[0] !== 'creature' &&
        !((types[0] === 'artifact' || types[0] === 'planeswalker') && noun.det === 'enchanted')) ||
      (noun.filter.supertypes?.length ?? 0) > 0
    ) {
      return failure(noun, []);
    }
    return (
      gate(noun, ['selector:attached']) ?? {
        ok: true,
        value: { kind: 'attached' },
        rule: noun.rule,
      }
    );
  }
  // "The exiled creature" (Yannik, Scavenging Sentinel; CR 603.12, 608.2h, 113.7a): the permanent the exile before the reflexive ability chose, the engine's `movedFrom` (as it last was on
  // the battlefield), read in an amount of that reflexive ability only.
  if (noun.det === 'exiledCreature') {
    if (options.movedFrom !== true || !ctx.exiledCreature) return failure(noun, []);
    return (
      gate(noun, ['selector:movedFrom']) ?? {
        ok: true,
        value: { kind: 'movedFrom' },
        rule: noun.rule,
      }
    );
  }
  // "The exiled card" (stage P32, D-147, CR 607.2a): what the linked ability of this permanent exiled (Hideaway), the engine's `linkedExile`.
  if (noun.det === 'linkedExile') {
    return { ok: true, value: { kind: 'linkedExile' }, rule: noun.rule };
  }
  if (noun.det === 'sacrificed') {
    // Tip the Scales (CR 701.21, 603.12, 608.2h): after a sacrifice of one permanent in the same text, "the sacrificed creature" is that permanent (the engine's `sacrificed`), not a cost's.
    if (ctx.sacrificedRef !== null) {
      return (
        gate(noun, ['selector:sacrificed']) ?? {
          ok: true,
          value: { kind: 'sacrificed' },
          rule: noun.rule,
        }
      );
    }
    return (
      gate(noun, ['selector:sacrificedCost']) ?? {
        ok: true,
        value: { kind: 'sacrificedCost' },
        rule: noun.rule,
      }
    );
  }
  // Mercurial Chemister (CR 602.2b, 701.9a): "the discarded card" of an activated ability whose cost discards a card, the engine's `discardedCost` (`validateCard` refuses it elsewhere).
  if (noun.det === 'discardedCost') {
    return (
      gate(noun, ['selector:discardedCost']) ?? {
        ok: true,
        value: { kind: 'discardedCost' },
        rule: noun.rule,
      }
    );
  }
  // Osgir, the Reconstructor (CR 400.7, 602.2b): "the exiled card" of an ability whose cost exiled a card from the graveyard, the engine's `moved` (`validateCard` refuses it elsewhere).
  if (noun.det === 'exiledAsCost') {
    // Prototype Portal (CR 607.2a, 707.2): in an ability whose cost exiles nothing, "the exiled card" is the card the permanent exiled with its linked ability.
    if (ctx.activatedBody && !ctx.costExiles) {
      return { ok: true, value: { kind: 'linkedExile' }, rule: noun.rule };
    }
    return (
      gate(noun, ['selector:moved']) ?? { ok: true, value: { kind: 'moved' }, rule: noun.rule }
    );
  }
  // Goblin Plate Mail, Widespread Brutality (CR 701.47a, 701.47b): "the amassed Army" is the Army the amass just before it chose, which the engine's `amass` leaves as what the resolution
  // moved (`moved`), or the Army a reflexive ability of the amass carries. Refused anywhere else: no other instruction names an Army.
  if (noun.det === 'amassedArmy') {
    if (ctx.lastEffectKind !== 'amass' && !ctx.amassReflexive) return failure(noun, []);
    return (
      gate(noun, ['selector:moved']) ?? { ok: true, value: { kind: 'moved' }, rule: noun.rule }
    );
  }
  // "Return this card to its owner's hand" (stage P33, D-150, CR 400.7): the card of the source of the ability, wherever it is.
  if (noun.det === 'thisCard') {
    return (
      gate(noun, ['selector:thisCard']) ?? {
        ok: true,
        value: { kind: 'thisCard' },
        rule: noun.rule,
      }
    );
  }
  // CR 400.7, 608.2c (Timothar, Baron of Bats): "return the exiled card" in an ability the effect gives: the card that resolution exiled (`validateCard` refuses it anywhere else).
  if (noun.det === 'resolutionExiled') {
    return (
      gate(noun, ['selector:exiledThisResolution']) ?? {
        ok: true,
        value: { kind: 'exiledThisResolution' },
        rule: noun.rule,
      }
    );
  }
  if (noun.det === 'granter') {
    // CR 113.6: only inside the ability a static ability gives (`validateCard` refuses it anywhere else).
    return (
      gate(noun, ['selector:granter']) ?? { ok: true, value: { kind: 'granter' }, rule: noun.rule }
    );
  }
  if (noun.det === 'self') {
    const kind = ctx.owner === 'spell' ? 'thisSpell' : 'this';
    return gate(noun, [`selector:${kind}`]) ?? { ok: true, value: { kind }, rule: noun.rule };
  }
  if (noun.det === 'target' && noun.filter.player === undefined) {
    const need = noun.filter.anyTarget === true ? 'selector:anyTarget' : 'selector:target';
    const blocked = gate(noun, [need]);
    if (blocked !== null) return blocked;
    const id = declareTarget(noun, ctx);
    return id.ok ? { ok: true, value: { kind: 'target', id: id.value }, rule: noun.rule } : id;
  }
  return failure(noun, []);
}

/** The objects a noun names: an `ObjectRef`, or "each" of a filter. */
export function objectSelectorOf(
  noun: IrNoun,
  ctx: LowerContext,
  options: RefOptions = {},
): LowerResult<ObjectSelector> {
  // D-517: "those creatures" after "tap all creatures target player controls": the group the text named, as it was lowered.
  // Only the plural pronoun ("those creatures") names the group back: "it" after "each creature" is one of them, which the engine cannot name (issue 160, D-627).
  if (options.eachMention === true && noun.det === 'anaphor' && noun.plural) {
    const mentioned = noun.ref === undefined ? undefined : ctx.eachMentions.get(noun.ref);
    if (mentioned !== undefined) return { ok: true, value: mentioned, rule: noun.rule };
  }
  const selector = selectorOf(noun, ctx, options);
  if (selector.ok && noun.det === 'each' && noun.ref !== undefined) {
    ctx.eachMentions.set(noun.ref, selector.value);
  }
  return selector;
}

function selectorOf(
  noun: IrNoun,
  ctx: LowerContext,
  options: RefOptions = {},
): LowerResult<ObjectSelector> {
  // Radiance (CR 105.1, 115.1, 608.2c): the one target and each other creature sharing a color with it: the engine's `each` of the creatures, `sharingColorWith` and `plus` the target.
  if (noun.det === 'targetAndColorSharers' || noun.det === 'targetAndTypeSharers') {
    const byType = noun.det === 'targetAndTypeSharers';
    const blocked = gate(noun, [
      'selector:each',
      'selector:eachPlus',
      byType ? 'selector:eachSharingCreatureType' : 'selector:eachSharingColor',
    ]);
    if (blocked !== null) return blocked;
    const target = selectorOf({ ...noun, det: 'target', plural: false }, ctx, options);
    if (!target.ok) return target;
    if (target.value.kind !== 'target') return failure(noun, []);
    const filter = lowerFilterAt(noun.filter, noun, false);
    if (!filter.ok) return filter;
    return {
      ok: true,
      value: {
        kind: 'each',
        filter: filter.value,
        ...(byType
          ? { sharingCreatureTypeWith: target.value }
          : { sharingColorWith: target.value }),
        plus: target.value,
      },
      rule: noun.rule,
    };
  }
  // CR 611.2c, 608.2c (issue 128, Alandra, Sky Dreamer: "~ and Drakes you control each get +X/+X until end of turn"): the group the filter names, and the permanent itself too (the
  // engine's `plus`), selected together as the effect resolves.
  if (noun.det === 'selfAndGroup') {
    const blocked = gate(noun, ['selector:eachPlus']);
    if (blocked !== null) return blocked;
    const group = selectorOf({ ...noun, det: 'each' }, ctx, options);
    return group.ok && group.value.kind === 'each' && group.value.plus === undefined
      ? { ...group, value: { ...group.value, plus: { kind: 'this' } } }
      : group.ok
        ? failure(noun, [])
        : group;
  }
  if (noun.det === 'each') {
    const blocked = gate(noun, ['selector:each']);
    if (blocked !== null) return blocked;
    // "Each creature that player controls" (stage P37, D-180, CR 109.4): the filter names the player by reference, the engine's `controlledBy`, read
    // here where the targets are known (`lowerFilter` alone refuses it).
    // "Each creature with power greater than target creature's power" (CR 208.1, 608.2c): the filter names the target by reference, the engine's `powerGreaterThan`.
    const powerNoun = noun.filter.powerGreaterThanNoun;
    if (powerNoun !== undefined) {
      const refused = gate(noun, ['selector:powerGreaterThan']);
      if (refused !== null) return refused;
      if (typeof noun.filter.controller === 'object') return failure(noun, []);
      const named = selectorOf(powerNoun, ctx);
      if (!named.ok) return named;
      if (named.value.kind !== 'target') return failure(powerNoun, []);
      const { powerGreaterThanNoun: _bound, ...rest } = noun.filter;
      const plain = lowerFilterAt(rest, noun, false);
      if (!plain.ok) return plain;
      return {
        ok: true,
        value: { kind: 'each', filter: { ...plain.value, powerGreaterThan: named.value } },
        rule: noun.rule,
      };
    }
    // "Each creature with power less than that creature's power" (Mandate of Abaddon, CR 208.1, 608.2c): as above, the engine's `powerLessThan` of the creature.
    const lessNoun = noun.filter.powerLessThanNoun;
    if (lessNoun !== undefined) {
      const refused = gate(noun, ['selector:powerLessThan']);
      if (refused !== null) return refused;
      const named = selectorOf(lessNoun, ctx);
      if (!named.ok) return named;
      if (named.value.kind !== 'target') return failure(lessNoun, []);
      const { powerLessThanNoun: _bound, ...rest } = noun.filter;
      const plain = lowerFilterAt(rest, noun, false);
      if (!plain.ok) return plain;
      return {
        ok: true,
        value: { kind: 'each', filter: { ...plain.value, powerLessThan: named.value } },
        rule: noun.rule,
      };
    }
    // "Target creature card and all other cards with the same name as that card" (Echoing Return, CR 201.2, 608.2c): the filter names the target by reference, the engine's `sameNameAs`.
    const nameNoun = noun.filter.sameNameAsNoun;
    if (nameNoun !== undefined) {
      const refused = gate(noun, ['selector:sameNameAs']);
      if (refused !== null) return refused;
      if (typeof noun.filter.controller === 'object') return failure(noun, []);
      const named = selectorOf(nameNoun, ctx);
      if (!named.ok) return named;
      if (named.value.kind !== 'target') return failure(nameNoun, []);
      const { sameNameAsNoun: _bound, withNamedTarget, controllerOfNamed, ...rest } = noun.filter;
      const plain = lowerFilterAt(rest, noun, false);
      if (!plain.ok) return plain;
      // "... and all tokens that player controls with the same name as that permanent" (Legions to Ashes, CR 608.2c): the tokens its controller controls, and the target too.
      if (withNamedTarget === true || controllerOfNamed === true) {
        const refusedPlus = gate(noun, ['selector:eachPlus']);
        if (refusedPlus !== null) return refusedPlus;
      }
      return {
        ok: true,
        value: {
          kind: 'each',
          filter: {
            ...plain.value,
            sameNameAs: named.value,
            ...(controllerOfNamed === true
              ? { controlledBy: { kind: 'controllerOf', of: named.value } as const }
              : {}),
          },
          ...(withNamedTarget === true ? { plus: named.value } : {}),
        },
        rule: noun.rule,
      };
    }
    // "1 damage to each other creature with the same controller" (Fear, Fire, Foes!, CR 109.4, 608.2c): the creatures controlled by the controller of the object target of the slot before,
    // that target left out, read as the effect resolves (the engine's `each` with `controlledBy` the `controllerOf` the target, and `except`).
    if (noun.sameControllerAsPrevious === true) {
      const refused = gate(noun, ['selector:controllerRef', 'selector:controllerOf']);
      if (refused !== null) return refused;
      const before = ctx.targets[ctx.targets.length - 1];
      if (before?.what.kind !== 'object' || noun.filter.controller !== undefined) {
        return failure(noun, []);
      }
      const plain = lowerFilterAt(noun.filter, noun, false);
      if (!plain.ok) return plain;
      const target = { kind: 'target', id: before.id } as const;
      return {
        ok: true,
        value: {
          kind: 'each',
          filter: { ...plain.value, controlledBy: { kind: 'controllerOf', of: target } },
          except: target,
        },
        rule: noun.rule,
      };
    }
    const controller = noun.filter.controller;
    if (typeof controller === 'object') {
      const refused = gate(noun, ['selector:controllerRef']);
      if (refused !== null) return refused;
      const named = playerSelectorOf(controller.noun, ctx);
      if (!named.ok) return named;
      // "that player or that planeswalker's controller" (stage P47, D-200): the player the target is, or the controller of the planeswalker it is.
      const player: LowerResult<PlayerSelector> =
        controller.orPlaneswalkerController === true && named.value.kind === 'target'
          ? {
              ok: true,
              value: {
                kind: 'all',
                of: [
                  named.value,
                  { kind: 'controllerOf', of: { kind: 'target', id: named.value.id } },
                ],
              },
              rule: named.rule,
            }
          : named;
      const { controller: _bound, ...rest } = noun.filter;
      const plain = lowerFilterAt(rest, noun, false);
      if (!plain.ok) return plain;
      return {
        ok: true,
        value: { kind: 'each', filter: { ...plain.value, controlledBy: player.value } },
        rule: noun.rule,
      };
    }
    // "Creatures named ~" (Prismari deck group 2, D-656, CR 201.2): every creature with the card's own name, whoever controls it, as the effect begins.
    if (noun.filter.namedSelf === true) {
      const blockedName = gate(noun, ['selector:named']);
      if (blockedName !== null) return blockedName;
      // The tilde is the card's whole name only when the card has no shorter name for it (a legendary "Rootha" is `~` as well): a text that may name either is refused.
      if (ctx.selfName === '' || ctx.selfName !== ctx.cardName || noun.of !== undefined) {
        return failure(noun, []);
      }
      const { namedSelf: _named, ...rest } = noun.filter;
      const plain = lowerFilterAt(rest, noun, false);
      if (!plain.ok) return plain;
      return {
        ok: true,
        value: { kind: 'each', filter: { ...plain.value, named: ctx.selfName } },
        rule: noun.rule,
      };
    }
    // Issue 114 (Localized Destruction, CR 107.3f): "with power equal to the amount of {E} paid this way" is read only in the follow-up of "you may pay one or more {E}", whose X is
    // the number paid; it uses that X.
    if (noun.filter.powerX === true) {
      if (!ctx.payEnergyX) return failure(noun, []);
      ctx.usesX = true;
    }
    // "Destroy each nonland permanent with mana value X or less" (CR 107.3a, 202.3): the limit is the X announced for the spell (or the X the sentence defines), read as the
    // effect resolves; the flag is replaced by the engine's `manaValueAtMost`.
    let eachLimit: ObjectFilter['manaValueAtMost'];
    let eachNoun = noun;
    if (noun.filter.manaValueAtMostX === true) {
      const refused = gate(noun, ['selector:manaValueAtMost']);
      if (refused !== null) return refused;
      const defined = ctx.xIs;
      if (defined === null) {
        ctx.usesX = true;
        eachLimit = { kind: 'x' };
      } else {
        defined.used = true;
        const amount = defined.lower === undefined ? failure(noun, []) : defined.lower();
        if (!amount.ok) return amount;
        eachLimit = amount.value;
      }
      const { manaValueAtMostX: _x, ...rest } = noun.filter;
      void _x;
      eachNoun = { ...noun, filter: rest };
    }
    // "Return each creature your opponents control with toughness X or less to its owner's hand, where X is the number of Islands you control" (Scourge of Fleets, CR 208.1,
    // 107.3c, 608.2c): the X the sentence defines, read once as the group is selected (the engine's `toughnessAtMost`). With no definition of X there is nothing to read.
    let eachToughness: ObjectFilter['toughnessAtMost'];
    if (eachNoun.filter.toughnessAtMostX === true) {
      const refused = gate(noun, ['selector:toughnessAtMost']);
      if (refused !== null) return refused;
      const defined = ctx.xIs;
      if (defined === null || defined.lower === undefined) return failure(noun, []);
      defined.used = true;
      const amount = defined.lower();
      if (!amount.ok) return amount;
      eachToughness = amount.value;
      const { toughnessAtMostX: _t, ...rest } = eachNoun.filter;
      void _t;
      eachNoun = { ...eachNoun, filter: rest };
    }
    // "Destroy each nonland permanent with mana value (less than or) equal to the number of charge counters on ~" (Blast Zone, The Moment, CR 202.3, 122.1, 113.7a): the mana value is compared with the counters of that
    // kind on the permanent with the ability, as it is or as it last was (it is sacrificed as a cost); no other amount is the limit of a group.
    let eachExact = false;
    const eachAmount = noun.filter.manaValueAtMostAmount;
    if (eachAmount !== undefined) {
      const refused = gate(noun, [
        'selector:manaValueAtMost',
        'selector:manaValueExact',
        'amount:countersOn',
      ]);
      if (refused !== null) return refused;
      if (
        eachAmount.kind !== 'countersOn' ||
        eachAmount.of.det !== 'self' ||
        eachAmount.counter === undefined ||
        eachLimit !== undefined
      ) {
        return failure(noun, []);
      }
      eachLimit = { kind: 'countersOn', of: { kind: 'this' }, counter: eachAmount.counter };
      eachExact = noun.filter.manaValueExact === true;
      const { manaValueAtMostAmount: _amount, manaValueExact: _exact, ...rest } = eachNoun.filter;
      void _amount;
      void _exact;
      eachNoun = { ...eachNoun, filter: rest };
    }
    const lowered = lowerFilter(eachNoun);
    if (!lowered.ok) return lowered;
    const limited =
      eachLimit === undefined
        ? lowered
        : {
            ...lowered,
            value: {
              ...lowered.value,
              manaValueAtMost: eachLimit,
              ...(eachExact ? { manaValueExact: true as const } : {}),
            },
          };
    const filter =
      eachToughness === undefined
        ? limited
        : { ...limited, value: { ...limited.value, toughnessAtMost: eachToughness } };
    // "Target player's graveyard": the cards in it, selected by their owner (CR 108.3, 404.1).
    if (noun.of !== undefined) {
      const owned = gate(noun, ['selector:ownerRef']);
      if (owned !== null) return owned;
      const owner = playerSelectorOf(noun.of, ctx);
      if (!owner.ok) return owner;
      return {
        ok: true,
        value: { kind: 'each', filter: { ...filter.value, owner: owner.value } },
        rule: noun.rule,
      };
    }
    // Issue 77 (The Promise of Kahless, CR 701.21a, 400.7): "You may sacrifice a Klingon or Warrior. If you do, return all other Klingon and Warrior creature cards from your
    // graveyard": "other" is the card the sacrificed permanent became, not the source of the spell.
    if (noun.other && noun.filter.zone === 'graveyard') {
      if (!ctx.sacrificedEarlier) return failure(noun, []);
      const { other: _source, ...rest } = filter.value;
      void _source;
      return {
        ok: true,
        value: { kind: 'each', filter: rest, except: { kind: 'sacrificed' } },
        rule: noun.rule,
      };
    }
    // D-650 (CR 508.1b): "each other creature that's attacking one of your opponents" in an ability that triggers on a creature: the other is the creature the trigger is
    // about (the one enchanted, for an Aura), not the source of the ability.
    if (noun.other && noun.filter.attackingOpponents === 'players' && options.triggerSubject) {
      const { other: _source, ...rest } = filter.value;
      return {
        ok: true,
        value: { kind: 'each', filter: rest, except: { kind: 'triggerSubject' } },
        rule: noun.rule,
      };
    }
    return { ok: true, value: { kind: 'each', filter: filter.value }, rule: noun.rule };
  }
  // CR 509.3d (Extraction Integrant): "that creature" of "Whenever a creature blocks ~" is the creature that blocked, the engine's `triggerSources` (its `triggerSubject` is `~`).
  if (ctx.blockerTrigger && noun.det === 'triggerSubject') {
    if (options.triggerSubject !== true) return failure(noun, []);
    return (
      gate(noun, ['selector:triggerSources']) ?? {
        ok: true,
        value: { kind: 'triggerSources' },
        rule: noun.rule,
      }
    );
  }
  // CR 509.3b (Wall of Frost): "that creature" of "Whenever ~ blocks a creature, ..." is the creature blocked, the engine's `triggerSources`, where the caller reads the object of the
  // trigger (`objectRefOf` refuses it anywhere else, since the binding pass names `~`).
  if (
    ctx.blocksCreatureTrigger &&
    options.triggerSubject === true &&
    noun.rule === 'noun.that-object' &&
    noun.ref === 'self' &&
    /^that creature$/iu.test(noun.filter.raw.trim())
  ) {
    return (
      gate(noun, ['selector:triggerSources']) ?? {
        ok: true,
        value: { kind: 'triggerSources' },
        rule: noun.rule,
      }
    );
  }
  // CR 603.2c, 510.2 (Heroes in a Half Shell): "those creatures" of "Whenever one or more Mutants you control deal combat damage to a player" are the creatures that dealt the damage,
  // the engine's `triggerSources`; the `triggerSubject` of such a trigger names no one object.
  // Vrestin, Menoptra Leader (CR 508.1, 603.2c): "each of them" of "Whenever you attack with one or more Insects" are the Insects the declaration counted, the engine's
  // `triggerSources` of an `attackBatch` trigger.
  if (
    (ctx.damageBatchTrigger || ctx.attackBatchKind) &&
    noun.det === 'triggerSubject' &&
    noun.plural
  ) {
    if (options.triggerSubject !== true) return failure(noun, []);
    return (
      gate(noun, ['selector:triggerSources']) ?? {
        ok: true,
        value: { kind: 'triggerSources' },
        rule: noun.rule,
      }
    );
  }
  return objectRefOf(noun, ctx, options);
}

/** The players a noun names. */
export function playerSelectorOf(noun: IrNoun, ctx: LowerContext): LowerResult<PlayerSelector> {
  const ok = (value: PlayerSelector): LowerResult<PlayerSelector> => ({
    ok: true,
    value,
    rule: noun.rule,
  });
  const need = SELECTOR_NEEDS[noun.det];
  switch (noun.det) {
    case 'you':
    case 'eachPlayer':
    case 'eachOpponent': {
      // "its owner draws that many cards and each other player loses that much life" (Oft-Nabbed Goat, CR 102.1): every player but the one the instruction before it was said of, when that
      // is a player the text names by an object or a target (after "you", "each other player" is "each opponent").
      if (
        noun.det === 'eachOpponent' &&
        /^each other player$/iu.test(noun.filter.raw.trim()) &&
        (ctx.lastPlayer?.kind === 'ownerOf' ||
          ctx.lastPlayer?.kind === 'controllerOf' ||
          ctx.lastPlayer?.kind === 'target')
      ) {
        const blockedExcept = gate(noun, ['selector:eachPlayerExcept']);
        return blockedExcept ?? ok({ kind: 'eachPlayerExcept', except: ctx.lastPlayer });
      }
      // Zenith Chronicler (CR 102.1, 603.2): "a player casts ..., each other player draws a card": in a trigger about another player's event, "other" is besides that player.
      if (
        noun.det === 'eachOpponent' &&
        /^each other player$/iu.test(noun.filter.raw.trim()) &&
        ctx.lastPlayer === null &&
        // The player of the event: a trigger's "that player", or the caster of the spell (`controllerOf` the trigger's subject).
        (ctx.thatPlayer?.selector.kind === 'triggerPlayer' ||
          (ctx.thatPlayer?.selector.kind === 'controllerOf' &&
            ctx.thatPlayer.selector.of.kind === 'triggerSubject'))
      ) {
        const blockedExcept = gate(noun, ['selector:eachPlayerExcept', ...ctx.thatPlayer.needs]);
        return blockedExcept ?? ok({ kind: 'eachPlayerExcept', except: ctx.thatPlayer.selector });
      }
      // "Each player other than its controller" (Fractured Identity, CR 102.1, 109.4): every player but the controller of the object the pronoun stands for, read from
      // its last-known information when it has left (CR 608.2h).
      if (noun.det === 'eachPlayer' && noun.of !== undefined) {
        const except = playerSelectorOf(noun.of, ctx);
        if (!except.ok) return except;
        const blockedExcept = gate(noun, ['selector:eachPlayerExcept']);
        return blockedExcept ?? ok({ kind: 'eachPlayerExcept', except: except.value });
      }
      // "Each other opponent" (stage P34, D-152, CR 102.2): the opponents but the player the event of the trigger is about.
      if (noun.det === 'eachOpponent' && noun.other) {
        const blockedOther = gate(noun, ['selector:eachOtherOpponent']);
        return blockedOther ?? ok({ kind: 'eachOtherOpponent' });
      }
      const blocked = gate(noun, need === undefined ? [] : [need]);
      return blocked ?? ok({ kind: noun.det });
    }
    case 'target': {
      if (noun.filter.player === undefined) return failure(noun, []);
      const blocked = gate(noun, ['selector:target']);
      if (blocked !== null) return blocked;
      const id = declareTarget(noun, ctx);
      return id.ok ? ok({ kind: 'target', id: id.value }) : id;
    }
    case 'defendingPlayer': {
      const blocked = gate(noun, need === undefined ? [] : [need]);
      return blocked ?? ok({ kind: 'defendingPlayer' });
    }
    case 'playerToRight': {
      const blocked = gate(noun, need === undefined ? [] : [need]);
      return blocked ?? ok({ kind: 'playerToYourRight' });
    }
    case 'enteredChosenPlayer': {
      // The Lord of Pain (CR 115.1): "Choose another target player. ~ deals damage ... to the chosen player.": the player the instruction before named as a target of the ability,
      // when it declared exactly one player target and the permanent chose nothing as it entered.
      const chosen = ctx.targets.filter((t) => t.what.kind === 'player');
      if (chosen.length === 1 && chosen[0] !== undefined) {
        const blockedTarget = gate(noun, ['selector:target']);
        return blockedTarget ?? ok({ kind: 'target', id: chosen[0].id });
      }
      const blocked = gate(noun, need === undefined ? [] : [need]);
      return blocked ?? ok({ kind: 'enteredChosenPlayer' });
    }
    case 'otherEnteredChosenPlayer': {
      // Sower of Discord (CR 614.12a, 607.2d): the other one of the two players the permanent chose as it entered.
      const blocked = gate(noun, need === undefined ? [] : [need]);
      return blocked ?? ok({ kind: 'otherEnteredChosenPlayer' });
    }
    case 'enchantedPlayer': {
      // Fraying Sanity (CR 303.4m): the player the Aura with the ability is attached to; only an Aura can enchant a player.
      if (!(ctx.faceSubtypes ?? []).includes('Aura')) return failure(noun, []);
      const blocked = gate(noun, need === undefined ? [] : [need]);
      return blocked ?? ok({ kind: 'enchantedPlayer' });
    }
    case 'damagedThisWay': {
      // CR 120.3, 608.2c (Chandra, Fire of Kaladesh): the players the `dealDamage` of the same text really dealt damage to; `validateCard` refuses it with no damage before it.
      const blocked = gate(noun, need === undefined ? [] : [need]);
      return blocked ?? ok({ kind: 'damagedThisWay' });
    }
    case 'discardedThisWay': {
      const blocked = gate(
        noun,
        [...(need === undefined ? [] : [need])].concat(
          noun.discardedGreatest === true ? ['selector:discardedThisWayGreatest' as const] : [],
          noun.discardedSharesType === true ? ['selector:discardedThisWaySharesType' as const] : [],
        ),
      );
      return (
        blocked ??
        ok({
          kind: 'discardedThisWay',
          ...(noun.discardedHand === true ? { hand: true as const } : {}),
          ...(noun.discardedGreatest === true ? { greatest: true as const } : {}),
          ...(noun.discardedSharesType === true ? { sharesTypeWithYours: true as const } : {}),
          ...(noun.whoGroup === undefined ? {} : { of: { kind: noun.whoGroup } }),
        })
      );
    }
    case 'sacrificedThisWay': {
      // CR 701.21a: only after a sacrifice of the same text, whose players it names.
      if (ctx.thisWay !== 'sacrificed') return failure(noun, []);
      const blocked = gate(noun, need === undefined ? [] : [need]);
      return blocked ?? ok({ kind: 'sacrificedThisWay' });
    }
    case 'couldntSacrificeThisWay': {
      // CR 701.9, 609.3 (Entropic Battlecruiser): after a discard of the same text, the players it found no card for.
      if (ctx.couldntAfter === 'discard') {
        const blocked = gate(noun, ['selector:couldntDiscardThisWay']);
        return (
          blocked ??
          ok({
            kind: 'couldntDiscardThisWay',
            ...(noun.whoGroup === undefined ? {} : { of: { kind: noun.whoGroup } }),
          })
        );
      }
      // CR 701.21a: only after a sacrifice of the same text, whose players it names.
      if (ctx.thisWay !== 'sacrificed') return failure(noun, []);
      const blocked = gate(noun, need === undefined ? [] : [need]);
      return (
        blocked ??
        ok({
          kind: 'couldntSacrificeThisWay',
          ...(noun.whoGroup === undefined ? {} : { of: { kind: noun.whoGroup } }),
        })
      );
    }
    case 'attackedPlayers': {
      // D-269 (CR 508.6): the permanent of the ability, which `~` is: only an ability of a permanent has attacked.
      if (ctx.owner !== 'ability') return failure(noun, []);
      const blocked = gate(noun, need === undefined ? [] : [need]);
      return blocked ?? ok({ kind: 'attackedPlayers', of: { kind: 'this' } });
    }
    case 'triggerAttackedPlayers': {
      // CR 508.6, 603.2c (Zurzoth): "those players", the players an "attack one or more players" trigger counted; only in the body of such a trigger.
      if (!ctx.attackedPlayersTrigger) return failure(noun, []);
      const blocked = gate(noun, need === undefined ? [] : [need]);
      return blocked ?? ok({ kind: 'triggerAttackedPlayers' });
    }
    case 'triggerDamagedPlayers': {
      // CR 603.2c: the opponents a batch trigger damaged; `validateCard` refuses it in any other ability.
      const blocked = gate(noun, need === undefined ? [] : [need]);
      return blocked ?? ok({ kind: 'triggerDamagedPlayers' });
    }
    case 'eachControllerOfThose': {
      // CR 109.4, 102.2 (Sudden Salvation): the opponents who control at least one permanent the effect before this moved onto the battlefield.
      const blocked = gate(noun, need === undefined ? [] : [need]);
      return (
        blocked ?? ok({ kind: 'eachControllerOf', of: { kind: 'moved' }, opponentsOnly: true })
      );
    }
    case 'eachPlayerControlling': {
      // CR 102.1, 109.4: the players who control a battlefield permanent like the noun after "who controls"; the filter names no controller (each player is "you" in turn).
      if (noun.of === undefined) return failure(noun, []);
      // CR 201.2 (Bonder's Ornament): "a permanent named ~", the tilde the card's whole name only when the card has no shorter name for it (a text that may name either is refused).
      let kind = noun.of;
      let named: string | undefined;
      if (kind.filter.namedSelf === true) {
        if (ctx.selfName === '' || ctx.selfName !== ctx.cardName) return failure(noun, []);
        const { namedSelf: _named, ...rest } = kind.filter;
        kind = { ...kind, filter: rest };
        named = ctx.selfName;
      }
      const lowered = lowerFilter(kind);
      if (!lowered.ok) return lowered;
      const filter =
        named === undefined ? lowered : { ...lowered, value: { ...lowered.value, named } };
      if (filter.value.controller !== undefined || filter.value.zone !== undefined) {
        return failure(noun, []);
      }
      // CR 102.2 (Summon: Yojimbo): "the number of opponents who control a creature with power 4 or greater" counts only the opponents of the controller.
      const opponents = noun.whoGroup === 'eachOpponent';
      const blocked = gate(noun, [
        ...(need === undefined ? [] : [need]),
        ...(opponents ? (['ability:opponentsControlling'] as const) : []),
        ...(named === undefined ? [] : (['selector:named'] as const)),
      ]);
      return (
        blocked ??
        ok({
          kind: 'eachPlayerControlling',
          filter: filter.value,
          ...(opponents ? { opponentsOnly: true as const } : {}),
        })
      );
    }
    case 'eachPlayerControllingMore': {
      // CR 102.1, 109.4: the other players who control more battlefield permanents like the noun than the controller; the filter names no controller (each player is "you" in turn).
      if (noun.of === undefined) return failure(noun, []);
      const filter = lowerFilter(noun.of);
      if (!filter.ok) return filter;
      if (filter.value.controller !== undefined || filter.value.zone !== undefined) {
        return failure(noun, []);
      }
      const blocked = gate(noun, need === undefined ? [] : [need]);
      return (
        blocked ??
        ok({
          kind: 'eachPlayerControllingMore',
          filter: filter.value,
          ...(noun.moreBy === undefined ? {} : { atLeast: noun.moreBy }),
        })
      );
    }
    case 'eachPlayerWithFewerThanMost': {
      // CR 102.1, 109.4: the players with fewer lands (or creatures) than the player with the most; the kind is the whole of the noun after "fewer" and names no controller.
      const kind = noun.of === undefined ? undefined : lowerFilter(noun.of);
      if (kind === undefined || !kind.ok) return kind ?? failure(noun, []);
      const only = kind.value.types;
      const stat =
        only?.length === 1 && Object.keys(kind.value).length === 1
          ? only[0] === 'land'
            ? ('lands' as const)
            : only[0] === 'creature'
              ? ('creatures' as const)
              : null
          : null;
      if (stat === null) return failure(noun, []);
      ctx.comparedStat = stat;
      const blocked = gate(noun, need === undefined ? [] : [need]);
      return blocked ?? ok({ kind: 'eachPlayerWithFewerThanMost', stat });
    }
    case 'eachPlayerWithMost': {
      // CR 102.1, 109.4 (Tectonic Hellion): the players with as many lands (or creatures) as the player with the most; the kind is the whole of the noun after "the most" and names no controller.
      const kind = noun.of === undefined ? undefined : lowerFilter(noun.of);
      if (kind === undefined || !kind.ok) return kind ?? failure(noun, []);
      const only = kind.value.types;
      const stat =
        only?.length === 1 && Object.keys(kind.value).length === 1
          ? only[0] === 'land'
            ? ('lands' as const)
            : only[0] === 'creature'
              ? ('creatures' as const)
              : null
          : null;
      if (stat === null) return failure(noun, []);
      const blocked = gate(noun, need === undefined ? [] : [need]);
      return blocked ?? ok({ kind: 'eachPlayerWithMost', stat });
    }
    case 'lostLifeThisTurn': {
      // CR 119.3, 102.1, 102.2: the players of the group (every player or every opponent) who lost life this turn.
      if (noun.whoGroup === undefined) return failure(noun, []);
      const blocked = gate(noun, need === undefined ? [] : [need]);
      return blocked ?? ok({ kind: 'lostLifeThisTurn', of: { kind: noun.whoGroup } });
    }
    case 'lifeBelowHalfStarting': {
      // CR 119.1, 102.2, 903.7: the players of the group (every player or every opponent) whose life total is below half the starting one.
      if (noun.whoGroup === undefined) return failure(noun, []);
      const blocked = gate(noun, need === undefined ? [] : [need]);
      return blocked ?? ok({ kind: 'lifeBelowHalfStarting', of: { kind: noun.whoGroup } });
    }
    case 'playersWithTurnCount': {
      // CR 121.1, 400.7, 102.2: the players of the group (every player or every opponent) with at least a number of cards drawn, or lands that entered under their control, this turn.
      if (noun.whoGroup === undefined || noun.turnCount === undefined) return failure(noun, []);
      const blocked = gate(noun, need === undefined ? [] : [need]);
      return (
        blocked ??
        ok({
          kind: 'playersWithTurnCount',
          of: { kind: noun.whoGroup },
          what: noun.turnCount.what,
          atLeast: noun.turnCount.atLeast,
        })
      );
    }
    case 'playersWithPoison': {
      // CR 122.1, 102.2: the players of the group (every player or every opponent) with at least a number of poison counters.
      if (noun.whoGroup === undefined || noun.poisonAtLeast === undefined) return failure(noun, []);
      const blocked = gate(noun, need === undefined ? [] : [need]);
      return (
        blocked ??
        ok({ kind: 'playersWithPoison', of: { kind: noun.whoGroup }, atLeast: noun.poisonAtLeast })
      );
    }
    case 'playersWithCardsInHand': {
      // CR 402.1, 102.2: the players of the group (every player or every opponent) whose hand meets a comparison.
      if (noun.whoGroup === undefined || noun.handSize === undefined) return failure(noun, []);
      const blocked = gate(noun, need === undefined ? [] : [need]);
      return (
        blocked ??
        ok({
          kind: 'playersWithCardsInHand',
          of: { kind: noun.whoGroup },
          compare: { cmp: noun.handSize.cmp, value: noun.handSize.value },
        })
      );
    }
    case 'combatDamagedThisTurn': {
      // CR 120.2a, 510.2: the players of the group dealt combat damage this turn by the permanent of the ability (an ability of a permanent: a spell is no source of combat damage it
      // could name) or by a source of a kind, which the turn log keeps as card types, subtypes and controller.
      if (noun.whoGroup === undefined) return failure(noun, []);
      if (noun.damagedByThis !== true && noun.damageSource === undefined) return failure(noun, []);
      if (noun.damagedByThis === true && ctx.owner !== 'ability') return failure(noun, []);
      let by: ObjectFilter | undefined;
      if (noun.damageSource !== undefined) {
        const filter = lowerFilter(noun.damageSource);
        if (!filter.ok) return filter;
        const { types, subtypes, controller, ...rest } = filter.value;
        if (Object.keys(rest).length > 0) return failure(noun, []);
        by = {
          ...(types === undefined ? {} : { types }),
          ...(subtypes === undefined ? {} : { subtypes }),
          ...(controller === undefined ? {} : { controller }),
        };
      }
      const blocked = gate(noun, need === undefined ? [] : [need]);
      return (
        blocked ??
        ok({
          kind: 'combatDamagedThisTurn',
          of: { kind: noun.whoGroup },
          ...(noun.damagedByThis === true ? { byThis: true as const } : {}),
          ...(by === undefined ? {} : { by }),
        })
      );
    }
    case 'combatDamagedByNamed': {
      // CR 120.2a, 510.2: the creature is named like the card of the ability (`~`), so the name is the one the text is of.
      // The tilde is the name the text wrote: the short name it used, or the whole name when it said "named" and then that (a card with a short name too, "Gollum, Obsessed Stalker").
      const name = ctx.selfName !== '' ? ctx.selfName : ctx.namedWholeName ? ctx.cardName : '';
      if (name === '') return failure(noun, []);
      const blocked = gate(noun, need === undefined ? [] : [need]);
      return blocked ?? ok({ kind: 'combatDamagedByNamed', name });
    }
    case 'players': {
      // D-131: "you and target opponent each draw two cards": several players at once, each acting once, in the
      // order of CR 101.4. The members are player nouns of their own.
      const blocked = gate(noun, need === undefined ? [] : [need]);
      if (blocked !== null) return blocked;
      const of: PlayerSelector[] = [];
      for (const member of noun.members ?? []) {
        const selector = playerSelectorOf(member, ctx);
        if (!selector.ok) return selector;
        of.push(selector.value);
      }
      // D-269: a list that names the same player twice is not "you and that player" ("that player" of your own end step is you): refused, not read as one.
      if (new Set(of.map((selector) => JSON.stringify(selector))).size < of.length) {
        return failure(noun, []);
      }
      return of.length < 2 ? failure(noun, []) : ok({ kind: 'all', of });
    }
    case 'controllerOf':
    case 'ownerOf': {
      // "Its controller": the controller of the object the pronoun stands for (CR 109.4), read
      // from its last known information when it has left (CR 608.2h).
      if (noun.of === undefined) return failure(noun, []);
      const blocked = gate(
        noun,
        noun.det === 'controllerOf'
          ? [
              ...(need === undefined ? [] : [need]),
              'selector:controllerOf',
              'selector:controllerRef',
            ]
          : need === undefined
            ? []
            : [need],
      );
      if (blocked !== null) return blocked;
      // D-111: "its controller", "that creature's owner" in a trigger: the object whose event caused it,
      // read from last-known information when it is gone (CR 608.2h).
      if (noun.of.det === 'triggerSubject') {
        const subject = gate(noun.of, ['selector:triggerSubject']);
        return subject ?? ok({ kind: noun.det, of: { kind: 'triggerSubject' } });
      }
      const of = objectRefOf(noun.of, ctx);
      if (!of.ok) return of;
      if (noun.orThatPlayer !== true) return ok({ kind: noun.det, of: of.value });
      // Acorn Catapult (CR 120.2, 109.4): the target of the damage is a permanent or a player, so both readings of the one target together name exactly one player.
      if (noun.det !== 'controllerOf' || of.value.kind !== 'target') return failure(noun, []);
      const player = gate(noun, ['selector:target']);
      return (
        player ??
        ok({
          kind: 'all',
          of: [
            { kind: 'target', id: of.value.id },
            { kind: 'controllerOf', of: of.value },
          ],
        })
      );
    }
    case 'anaphor':
    case 'triggerActor': {
      // Death Toll deck, group C: "If they don't, they lose 3 life" after "Each opponent may discard a card": the player who declined.
      if (
        noun.det === 'anaphor' &&
        ctx.declinedPlayer &&
        /^(?:they|that player)$/iu.test(noun.filter.raw.trim())
      ) {
        return ok({ kind: 'declinedPlayer' });
      }
      // CR 608.2d (Sylvan Offering): "that player" after "Choose an opponent": the player the `choosePlayer` before it chose.
      if (noun.ref === 'chosen') {
        if (!ctx.choseAPlayer) return failure(noun, []);
        return gate(noun, ['selector:chosenPlayer']) ?? ok({ kind: 'chosenPlayer' });
      }
      // Jolene: "that opponent" after "attacks one or more of your opponents" names no one player: not read.
      if (/^that opponent$/iu.test(noun.filter.raw.trim()) && ctx.noThatOpponent) {
        return failure(noun, []);
      }
      // D-648: "that opponent" of a trigger about a player attacking one of your opponents is the player attacked (any other trigger: the player the trigger names, below).
      if (/^that opponent$/iu.test(noun.filter.raw.trim()) && ctx.attackedPlayer !== null) {
        return gate(noun, ctx.attackedPlayer.needs) ?? ok(ctx.attackedPlayer.selector);
      }
      // Norn's Decree (CR 603.2c): "that opponent" of a trigger about the combat damage creatures an opponent controls dealt to you is the controller of those creatures.
      if (/^that opponent$/iu.test(noun.filter.raw.trim()) && ctx.opponentCreaturesDamagedYou) {
        return (
          gate(noun, ['selector:triggerSourceControllers']) ??
          ok({ kind: 'triggerSourceControllers' })
        );
      }
      // "That player" in a trigger about a player's action (stage P18): the player the trigger names.
      if (noun.det === 'triggerActor' || noun.ref === 'trigActor') {
        if (ctx.thatPlayer === null)
          return gate(noun, ['selector:triggerActor']) ?? failure(noun, []);
        const blocked = gate(noun, ctx.thatPlayer.needs);
        return blocked ?? ok(ctx.thatPlayer.selector);
      }
      // Enchanter's Bane (CR 109.4, 118.12a): "... deals damage equal to its mana value to its controller unless that player sacrifices it": "that player" is the controller of the
      // object the instruction before it named, the player the instruction was said of.
      if (
        noun.det === 'anaphor' &&
        (noun.ref === undefined || /^m\d+$/u.test(noun.ref)) &&
        /^(?:that player|they)$/iu.test(noun.filter.raw.trim()) &&
        (ctx.lastPlayer?.kind === 'controllerOf' || ctx.lastPlayer?.kind === 'ownerOf')
      ) {
        return ok(ctx.lastPlayer);
      }
      const to = followed(noun);
      if ('needs' in to) return gate(noun, [to.needs]) ?? failure(noun, []);
      if ('target' in to && /^t\d+$/.test(to.target)) {
        const known = ctx.targets.find((t) => t.id === to.target);
        // "that player" can only mean a player the ability already targets.
        if (known?.what.kind !== 'player' && known?.what.kind !== 'playerOrObject') {
          return failure(noun, []);
        }
        const blocked = gate(noun, ['selector:target']);
        return blocked ?? ok({ kind: 'target', id: to.target });
      }
      return failure(noun, []);
    }
    default:
      return failure(noun, []);
  }
}

/** Damage may go to an object or a player (CR 120.2): "any target" is both. */
export function recipientOf(
  noun: IrNoun,
  ctx: LowerContext,
  options: RefOptions = {},
): LowerResult<ObjectSelector | PlayerSelector> {
  const asPlayer =
    noun.det === 'you' ||
    noun.det === 'eachPlayer' ||
    noun.det === 'eachOpponent' ||
    noun.det === 'triggerActor' ||
    noun.det === 'controllerOf' ||
    // Snort: "deals 5 damage to each opponent who discarded their hand this way" (CR 701.9a).
    (noun.det === 'discardedThisWay' && noun.discardedHand === true) ||
    // Barret Wallace (CR 508.5): "it deals damage equal to ... to defending player".
    noun.det === 'defendingPlayer' ||
    // Stuffy Doll (CR 614.12a): "it deals that much damage to the chosen player".
    noun.det === 'enteredChosenPlayer' ||
    noun.det === 'otherEnteredChosenPlayer' ||
    // Fraying Sanity (CR 303.4m): "enchanted player mills X cards".
    noun.det === 'enchantedPlayer' ||
    (noun.det === 'anaphor' && /^that (?:player|opponent)$/iu.test(noun.filter.raw)) ||
    // Davriel, Rogue Shadowmage (CR 102.1): "them", the player the text has just named.
    (noun.det === 'anaphor' && noun.rule === 'effect.damage-them') ||
    (noun.det === 'target' && noun.filter.player !== undefined);
  if (asPlayer) return playerSelectorOf(noun, ctx);
  return objectSelectorOf(noun, ctx, options);
}

/**
 * "That permanent or player" (Ghyrson Starn, CR 120.2, 603.2): the recipient of the damage that caused a `sourceDealsDamage` trigger, the engine's `triggerDamagedRecipient`.
 */
export function triggerDamagedRecipientOf(
  noun: IrNoun,
  ctx: LowerContext,
): LowerResult<TriggerDamagedRecipientSelector> {
  if (noun.det !== 'triggerDamagedRecipient' || !ctx.damagedRecipient) return failure(noun, []);
  const blocked = gate(noun, ['selector:triggerDamagedRecipient']);
  if (blocked !== null) return blocked;
  return { ok: true, value: { kind: 'triggerDamagedRecipient' }, rule: noun.rule };
}

/**
 * "The player or planeswalker it's attacking" (stage P31, D-140, CR 508.1b): what the creature "it" names attacks, the engine's
 * `attackedBy`. "It" is the permanent the ability belongs to (a pronoun the binding pass made `~`).
 */
export function attackedByOf(noun: IrNoun, ctx: LowerContext): LowerResult<AttackedBySelector> {
  if (noun.det !== 'attackedBy' || noun.of === undefined) return failure(noun, []);
  const blocked = gate(noun, ['selector:attackedBy']);
  if (blocked !== null) return blocked;
  const of = objectRefOf(noun.of, ctx);
  if (!of.ok) return of;
  // Mage Slayer (CR 508.1b, 603.2): "Whenever equipped creature attacks, it deals damage ... to the player or planeswalker it's attacking": "it" is the creature the trigger is about.
  const attacker: ObjectRef | undefined =
    of.value.kind === 'attached' && ctx.attachedTrigger
      ? { kind: 'triggerSubject' }
      : of.value.kind === 'this' || of.value.kind === 'triggerSubject'
        ? of.value
        : undefined;
  if (attacker === undefined) return failure(noun, []);
  return { ok: true, value: { kind: 'attackedBy', of: attacker }, rule: noun.rule };
}
