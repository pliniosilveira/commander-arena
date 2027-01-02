/**
 * Building blocks of AST validation (SPEC 17.2 A7, D-007): filters, target declarations,
 * selectors, amounts, costs and effects. `validate.ts` composes these for abilities, spells and
 * cards. Nothing here mutates its input; every function appends to an issue list.
 */
import { TOKEN_PRESETS } from '../cards/tokens';
import {
  BASIC_LAND_TYPES,
  CARD_TYPES,
  type CardType,
  COLORS,
  isNonCreatureSubtype,
  isPermanentType,
  LAND_TYPES,
  SUPERTYPES,
} from '../characteristics';
import { FILTERABLE_KEYWORDS, GRANTABLE_KEYWORDS } from './features';

const BASIC_LAND_TYPE_NAMES: readonly string[] = Object.keys(BASIC_LAND_TYPES);

import { isValidManaSymbol } from './symbols';
import type {
  Ability,
  Amount,
  AttachedTo,
  AttackedBySelector,
  ChooseSelector,
  Condition,
  Cost,
  CountersAmount,
  Effect,
  EntryCounter,
  ModeChoice,
  ObjectFilter,
  ObjectRef,
  ObjectSelector,
  PlayerSelector,
  PtAmount,
  SacrificeSelector,
  SpellMode,
  TargetSpec,
  ThisWayKind,
  TokenDefinition,
  TokenPreset,
  TriggerDamagedRecipientSelector,
} from './types';
import { COMBAT_STEPS, ZONES } from './types';
import { type AstIssue, isCount, isOneOf, issue, kindOf, type Out } from './validate-base';
import { chosenIssues } from './validate-chosen';
import { checkDelayedTrigger, checkEngineOnlyEffect } from './validate-later';
import { checkManaAbilityAlso, checkManaProduction, checkManaSymbols } from './validate-mana';

export {
  type AstIssue,
  checkManaAbilityAlso,
  checkManaProduction,
  checkManaSymbols,
  isCount,
  issue,
};

export type TargetKind = TargetSpec['what']['kind'];

/** What a selector may refer to at one point in the tree. */
export interface Scope {
  /** Inside a `repeatable` effect (Crooked Scales): an `unlessPays` may repeat it. */
  readonly repeatable?: true;
  /** 'this' is legal only in abilities; 'thisSpell' only in spell text. */
  readonly owner: 'ability' | 'spell';
  /** Target specs declared on the same ability or spell mode, by id. */
  readonly targets: ReadonlyMap<string, TargetKind>;
  /** The ids of the target slots of this ability or spell that name a spell or ability on the stack: an `objectMatches` of one reads what it targets (`stackTargetIds`). */
  readonly stackTargets?: ReadonlySet<string>;
  /** The ids of the target slots that name a permanent on the battlefield: an `objectMatches` of one may ask who controls it (`battlefieldTargetIds`, Dreamdew Entrancer). */
  readonly battlefieldTargets?: ReadonlySet<string>;
  /** Resolving choices already made earlier in a sequence. */
  readonly chosenObjects?: ReadonlySet<string>;
  /** The `otherwise` branch of a playersMay can refer to the player whose choice was declined. */
  readonly declinedPlayer?: boolean;
  /** The players a gainLife/loseLife names: "a third of their life" may read the life of exactly these, each as it applies (issue 497). */
  readonly lifeAffected?: PlayerSelector;
  /** The players a mill names: "half their library" may read the library of exactly these, each as they mill (Singularity Rupture). */
  readonly millAffected?: PlayerSelector;
  /** Whether the kind 'x' amount has an X to read (an X in the cost or a spell with X). */
  readonly xAllowed: boolean;
  /** Validates an ability nested in the tree, such as one a token carries (set by validate.ts). */
  readonly checkAbility: (a: Ability, path: string, out: AstIssue[]) => void;
  /** Validates a continuous-effect node (validate-continuous.ts, set by validate.ts). */
  readonly checkContinuous: (
    e: Extract<
      Effect,
      {
        kind:
          | 'modifyPt'
          | 'setPt'
          | 'switchPt'
          | 'loseAllAbilities'
          | 'loseHexproofShroud'
          | 'loseKeywordEffect'
          | 'setTypes'
          | 'setColors'
          | 'changeText'
          | 'grantKeyword'
          | 'grantAbility'
          | 'restrict'
          | 'preventDamage';
      }
    >,
    path: string,
    scope: Scope,
    out: AstIssue[],
  ) => void;
  /** Validates the effect kinds of the Dragons slice (D-151, `validate-dragons.ts`, set by validate.ts); true when it knew the kind. */
  readonly checkEffectExt: (e: Effect, path: string, scope: Scope, out: AstIssue[]) => boolean;
  /** Validates the modes of a modal reflexive ability (D-511, `validate-modes.ts`, set by validate.ts); absent where no ability of the engine has one. */
  readonly checkModes?: (
    modes: readonly SpellMode[] | undefined,
    choose: ModeChoice | undefined,
    path: string,
    scopeOf: (targets: Scope['targets']) => Scope,
    out: AstIssue[],
  ) => void;
  /** True in the `effect` of a `mayPay`: the cost has been paid, which `reflexive` with `afterPayment` reads (D-511, CR 603.12). */
  readonly paidAvailable?: boolean;
  /**
   * True after an effect that moves objects (`exile`, `destroy`, `moveToZone`) in the same
   * sequence: the `moved` reference has something to mean (CR 400.7j).
   */
  readonly movedAvailable?: boolean;
  /**
   * True right after an `exileTop` of the controller's own library in the same sequence, until another effect moves objects: what `moved` names is the cards it exiled
   * (`createToken.exiledToHandWhenLeaves`, Ugin, the Ineffable).
   */
  readonly ownTopExiled?: boolean;
  /**
   * True after an effect that makes players lose life (`loseLife`) in the same sequence: the amount
   * `lifeLostThisWay` has something to read (CR 702.101a, D-120).
   */
  readonly lossAvailable?: boolean;
  /**
   * Which `thisWay` amounts have something to read (D-131): after an effect of the matching kind in the same sequence,
   * `sacrificed` after a `sacrifice`, `destroyed` after a `destroy` and `playersDrew` after a `draw`.
   */
  readonly thisWay?: readonly ThisWayKind[];
  /** The options of the latest `vote` earlier in the same sequence: the amount `votesFor` reads a tally of one of them (CR 701.38a, D-194). */
  readonly voteOptions?: readonly string[];
  /** What the latest vote earlier in the same sequence is for (CR 701.38b): `players` or `objects` for a `voteFor`, `words` for a `vote`. The votes of players and of permanents are read only after the matching one. */
  readonly voteChoices?: 'words' | 'players' | 'objects';
  /** The options of the latest `eachPlayerChooses` earlier in the same sequence: `eachPlayerWhoChose` and `chooseObjects.perChoice` read who chose one of them (CR 101.4). */
  readonly choiceOptions?: readonly string[];
  /** A `secretNumbers` earlier in the same sequence: `highestSecretNumber` and `eachPlayerByNumber` read its numbers. */
  readonly secretNumbers?: true;
  /** True in an ability whose trigger is `votingFinished`: it reads the record of the vote that finished (CR 701.38a), whatever the vote was for. */
  readonly voteTrigger?: boolean;
  /** True in the ability "When you cast this spell" (`castSpell` with `self`), the only place `cascade` may stand. */
  readonly selfCast?: boolean;
  /** True in the effect of a `dies` trigger: the creature that died is what the trigger is about, and `sharesCreatureTypeWith` reads its creature types (D-261). */
  readonly diesTrigger?: boolean;
  /**
   * True in the effect of a `permanentSacrificed` trigger or of a `putIntoGraveyard` trigger for one card (Desert Warfare, CR 603.7c, 400.7): the card the permanent became, or the card put
   * into the graveyard (`triggerCard`), may be put onto the battlefield by a delayed ability, if it is still in the graveyard then.
   */
  readonly graveyardCardTrigger?: boolean;
  /** True in the effect of the trigger "when enchanted creature dies" of an Aura: the card of the Aura itself (`thisCard`) may be returned by a delayed ability (D-657). */
  readonly auraDiesTrigger?: boolean;
  /** True in an activated ability that functions from the graveyard, the only place `unearth` may stand (D-124). */
  readonly fromGraveyard?: boolean;
  /**
   * What `triggerSubject` is in the triggered ability being checked, from its trigger: 'permanent'
   * for enters, dies, attacks, tapped, landfall and sacrificed triggers, 'stack' for the spell or
   * ability of a cast or becomes-the-target trigger. Left out where there is none (an upkeep
   * trigger, a spell, an activated ability).
   */
  readonly triggerSubject?: 'permanent' | 'stack';
  /** True in the effect of a `tappedForMana` triggered ability, the only place `producedType` mana may stand (CR 605.1b). */
  readonly triggeredMana?: boolean;
  /** True in the effect of an activated ability whose cost sacrifices something (`sacrificedCost`, D-133). */
  readonly sacrificedCost?: boolean;
  /** True in the effect of an activated ability whose cost discards cards from the hand (`discardedCost`, CR 602.2b). */
  readonly discardedCost?: boolean;
  /** True in the count of an `addCounters` with `perObject`: `eachObject` names the object the counters go on (Canopy Gargantuan). */
  readonly eachObject?: boolean;
  /** True in the body of a `forEachCounterKind`: `counterKind` of an `addCounters` and the amount `eachKindCount` name the kind the body is done for. */
  readonly eachKind?: boolean;
  /** True after a `chooseCounterKind` in the same sequence: `counterKind` `chosen` of an `addCounters` names the kind it chose. */
  readonly chosenKind?: boolean;
  /** True in the effect of an activated ability whose cost taps permanents (`tappedAsCostPower`, CR 702.184a). */
  readonly tappedCost?: boolean;
  /** True in the effect of an activated ability whose cost removes all the counters of a kind from its source (`countersRemovedAsCost`, CR 602.2b). */
  readonly removedCost?: boolean;
  /** True in the effect of a triggered ability of a `combatDamageBatch` trigger: `triggerSources` names the creatures that dealt the damage. */
  readonly triggerSources?: boolean;
  /** True in the effect of an "enters" ability: `convokers` reads the creatures that convoked the spell the permanent came from. */
  readonly convokers?: boolean;
  /** True in the effect of a triggered ability about the cards that left a graveyard (`becomeCopyOfCard`, D-232). */
  readonly triggerCards?: boolean;
  /** The effect is that of a `diesBatch` trigger (`diedBatchTotalPower`). */
  readonly diedBatch?: boolean;
  /** True in the effect of an activated ability whose cost exiles cards from the graveyard (`splitCostExiled`, D-232). */
  readonly exiledCost?: boolean;
  /**
   * True after a `sacrifice` effect (or the `may` of one) in the same sequence, and in the `reflexive` ability that follows it: the object
   * reference `sacrificed` has a permanent to read (D-177).
   */
  readonly sacrificedEarlier?: boolean;
  /** True after a `revealUntil` effect in the same sequence: `bottomRevealed` has revealed cards to put on the bottom (Gift of Perfection). */
  readonly revealedEarlier?: boolean;
  /** True after a `chooseCardName` effect in the same sequence: `chosenName` of a `revealUntil` has a name to read (Demonic Consultation). */
  readonly choseCardName?: boolean;
  /** True after a `chooseNumber` effect in the same sequence: `powerAtLeastChosenNumber` has a number to read (Expel the Interlopers). */
  readonly chosenNumber?: boolean;
  /** True after a `chooseCommanderValue` effect in the same sequence: the amount `chosenValue` has a value to read (Stinging Study). */
  readonly chosenValue?: boolean;
  /** True after an `eachPlayerChooses` effect in the same sequence: `notColorlessNorOnlyChosenColor` has the choices to read (Selective Obliteration). */
  readonly playersChose?: boolean;
  /** True in the effect of the triggered ability "When this permanent enters": `enteredX` reads the X of the spell it came from (CR 107.3m, Hylda group 3). */
  readonly entersX?: boolean;
  /** True in the effect (and the target counts) of the triggered ability "When this permanent becomes monstrous": `monstrousX` reads the X of its monstrosity (CR 701.37c). */
  readonly monstrousX?: boolean;
  /** True in the effect (and the target counts) of the triggered ability "When this permanent is turned face up": `turnedUpX` reads the X paid for its morph cost (CR 702.37e, 107.3). */
  readonly turnedUpX?: boolean;
  /** True in the effect of a triggered ability whose trigger has a player (`triggerPlayer`, D-133). */
  readonly triggerPlayer?: boolean;
  /** True in the effect of a `sourceDealsDamage` trigger that is not a batch: `triggerDamagedRecipient` names the permanent or player the damage went to (CR 120.2). */
  readonly triggerDamagedRecipient?: boolean;
  /** True in the effect of a triggered ability whose trigger deals damage (`triggerDamage`, D-133). */
  readonly triggerDamage?: boolean;
  /** True in the effect of a `cycled` trigger: `triggerCycleX` reads the X of the cycling cost (issue 81, Shark Typhoon). */
  readonly triggerCycleX?: boolean;
  /** True in the effect of an `attackBatch` trigger: `triggerAttackerCount` reads the creatures of the declaration that matched (issue 81, The Ur-Sphinx). */
  readonly triggerAttackerCount?: boolean;
  /** True in the effect of a `becomesBlocked` or `becomesBlockedBy` trigger: `blockersOfTriggerSubject` counts the creatures blocking the attacker (CR 509.1h, She-Hulk, Wallbreaker). */
  readonly blockedTriggerSubject?: boolean;
  /** True in the effect of a `damageBatch` trigger to opponents: `triggerDamagedPlayerCount` reads the opponents dealt damage (CR 603.2c). */
  readonly triggerDamagedPlayerCount?: boolean;
  /** True in the effect of a `damageBatch` trigger to opponents: `triggerDamagedPlayers` names the opponents dealt damage (CR 603.2c). */
  readonly triggerDamagedPlayers?: boolean;
  /** True in the effect of an `attackBatch` trigger with `attackedPlayers`: `triggerAttackedPlayers` names the players the counted creatures attack (CR 508.6, Zurzoth). */
  readonly triggerAttackedPlayers?: boolean;
  /** True in the effect of a `dealsCombatDamage` trigger to a creature: `damagedExcessThisTurn` reads the creature damaged (CR 120.10). */
  readonly triggerDamagedObject?: boolean;
  /** True in the effect of a cast trigger that requires targets (`triggerTargetCount`, D-574). */
  readonly triggerTargetCount?: boolean;
  /** True in the effect of a triggered ability whose trigger is a batch of attackers (`attackersAttackedYou`, D-149). */
  readonly triggerAttacked?: boolean;
  /** True when the trigger is about exactly one attacked player (`playerAttacksOpponent`, or an `attackBatch` with `eachAttackedPlayer`): only then "that opponent" names one player (CR 508.6). */
  readonly triggerAttackedSingle?: boolean;
  /** True in the effect of any triggered ability: `abilityResolvedTimes` counts the resolutions of the ability it belongs to (Galadriel group 1). */
  readonly triggeredAbility?: boolean;
  /** True in the effect of an activated ability too (issue 345, CR 608.2c): `abilityResolvedTimes` counts the resolutions of a triggered or an activated ability. */
  readonly activatedAbility?: boolean;
  /** True in the effect of a triggered ability of an attack (`attacks`): an `extraCombat` has a combat phase to follow (D-151). */
  readonly attackTrigger?: boolean;
  /** A "whenever ~ becomes blocked" triggered ability (CR 509.3c): the combat phase it happens in. */
  readonly blockedTrigger?: boolean;
  /** True in the effect of "When this creature enters, if it's attacking" (Thousand-Faced Shadow, CR 603.4, 508.4): the source is an attacker as it resolves, so a creature may enter attacking. */
  readonly attackingSourceTrigger?: boolean;
  /** True in the effect of a triggered ability of exerting a creature as it attacks (`exerted`): that happens as attackers are declared, in a combat phase an `extraCombat` can follow. */
  readonly exertTrigger?: boolean;
  /** True in the effect of a triggered ability of combat damage (`dealsCombatDamage`): combat damage is dealt in the combat phase, so an `extraCombat` has one to follow (CR 500.8, Port Razer). */
  readonly combatDamageTrigger?: boolean;
  /** True in the effect of a triggered ability of an attack batch (`attackBatch`): a creature can enter attacking (`enterAttacking`, CR 508.4) as the declaration has just been made. */
  readonly attackBatchTrigger?: boolean;
  /** True in the effect of a triggered ability whose intervening "if" is `yourMainPhase`: an `extraCombat` follows a main phase (D-187). */
  readonly mainPhaseTrigger?: boolean;
  /** True in the effect of a `conditional` whose condition is `yourCombatPhase` or `yourMainPhase`: an `extraCombat` follows the combat or main phase that is going on (issue 144; CR 505.1, 506.1). */
  readonly combatPhaseCondition?: boolean;
  /**
   * True in the effect of a spell that can be cast only during a step of combat (Illusionist's Gambit: "Cast this spell only during the declare blockers step on an opponent's turn",
   * a `cantCastThis` whose condition is the negation of one that needs `duringStep`): it resolves in that step (the stack empties before a step ends, CR 500.2), so an
   * `extraCombat` follows the combat phase that is going on.
   */
  readonly combatStepSpell?: boolean;
  /**
   * True in the text of a sorcery (cast in a main phase) or of an ability activated only as a sorcery (Aggravated Assault, CR 602.5d): an `extraCombat` with `thenMain` follows the
   * main phase it resolves in (Seize the Day, CR 505.1a).
   */
  readonly mainPhaseSpell?: boolean;
  /** True after a `removeFromCombat` in the same sequence: the `removedFromCombat` reference has something to mean (CR 608.2c). */
  readonly removedAvailable?: boolean;
  /** True in the effect of a triggered ability of "the beginning of your postcombat main phase" (`step: 'main2'`): an `extraBeginningPhase` follows that phase (D-356). */
  readonly postcombatMainTrigger?: boolean;
  /** True after a `may` effect in the same sequence: `didPrevious` and `reflexive` have something to read (D-135). */
  readonly mayAvailable?: boolean;
  /** The number of sides of the latest `rollDie` earlier in the same sequence: the condition `dieResult` reads its result (CR 706.2, D-271). */
  readonly dieSides?: number;
  /** A reflexive ability made after a roll: the amount `dieResult` is written into it as a number (CR 603.12). */
  readonly fixedDie?: boolean;
  /** True after a `rollDie` of two dice earlier in the same sequence: the amount `otherDieResult` reads the result not chosen (CR 706.3, Reckless Endeavor). */
  readonly otherDie?: boolean;
  /** True after a `rollDie` of several dice (`dice`) earlier in the same sequence: `diceResultCount` counts their results (CR 706.1, Luck Bobblehead). */
  readonly diceRolled?: boolean;
  /** True after a `clash` earlier in the same sequence: the condition `clashWon` reads who won it (CR 701.30d). */
  readonly clashed?: boolean;
  /** True after a coin flip earlier in the same sequence: the condition `coinFlipWon` reads whether the call won (CR 705.2). */
  readonly flipped?: boolean;
  /** True in the effect of a delayed trigger whose creating sequence exiled cards before it: `exiledStillThere` has cards to count (D-151). */
  readonly exiledStillThere?: boolean;
}

// ---- Filters

/** The exceptions of a copy that give colors and a size (CR 707.9b, Ludevic, Necrogenius): `addColors` and `setPt` of a `becomeCopy` or an `asTransforms`. */
/** CR 402.1: a hand's number of cards against a whole number of 0 or more (`atMost` 0 is "no cards"). */
function checkHandComparison(compare: unknown, path: string, out: Out): void {
  const c = compare as { readonly cmp?: unknown; readonly value?: unknown } | undefined;
  if (!isOneOf(c?.cmp, ['atLeast', 'atMost', 'equal'])) {
    issue(out, `${path}.cmp`, `unknown comparison ${JSON.stringify(c?.cmp)}`);
  }
  if (!isCount(c?.value))
    issue(out, `${path}.value`, 'a card count is compared with a whole number');
}

export function checkCopyColorsAndSize(
  e: {
    readonly addColors?: readonly unknown[];
    readonly setPt?: { readonly power?: unknown; readonly toughness?: unknown };
  },
  path: string,
  out: Out,
): void {
  checkEnumList(out, `${path}.addColors`, e.addColors, COLORS, 'color');
  if (e.setPt !== undefined) {
    const { power, toughness } = e.setPt;
    if (
      typeof power !== 'number' ||
      typeof toughness !== 'number' ||
      !Number.isInteger(power) ||
      !Number.isInteger(toughness) ||
      power < 0 ||
      toughness < 0
    ) {
      issue(out, `${path}.setPt`, 'setPt is a power and a toughness, whole numbers from 0');
    }
  }
}

export function checkEnumList(
  out: Out,
  path: string,
  list: readonly unknown[] | undefined,
  allowed: readonly string[],
  what: string,
): void {
  if (list === undefined) return;
  if (!Array.isArray(list) || list.length === 0) {
    issue(out, path, `${what} must be a non-empty list when present`);
    return;
  }
  list.forEach((v, i) => {
    if (!isOneOf(v, allowed)) issue(out, `${path}[${i}]`, `unknown ${what} ${JSON.stringify(v)}`);
  });
}

/**
 * `ownerScope` is given only where the filter is an effect's `each` selector, the one place that
 * reads `owner` (it knows the effect's targets); anywhere else `owner` is refused.
 */
export function checkFilter(
  f: ObjectFilter,
  path: string,
  out: Out,
  ownerScope?: Scope,
  sharesWith?: boolean,
  where: FilterWhere = {},
): void {
  if (f.controlledBy !== undefined) {
    if (ownerScope === undefined) {
      issue(
        out,
        `${path}.controlledBy`,
        "controlledBy is only read in the 'each' selector of an effect (not in a target slot, trigger, condition, static ability, search or cost)",
      );
    } else {
      checkPlayerSelector(f.controlledBy, `${path}.controlledBy`, ownerScope, out);
      if (f.controller !== undefined) {
        issue(out, `${path}.controller`, 'controlledBy replaces controller: set one of them');
      }
    }
  }
  // CR 208.1, 608.2c: "power greater than target creature's power" names an object the effect knows, so only an `each` selector reads it.
  if (f.powerGreaterThan !== undefined) {
    if (ownerScope === undefined) {
      issue(
        out,
        `${path}.powerGreaterThan`,
        "powerGreaterThan is only read in the 'each' selector of an effect (not in a target slot, trigger, condition, static ability, search or cost)",
      );
    } else {
      checkRef(f.powerGreaterThan, 'object', `${path}.powerGreaterThan`, ownerScope, out);
    }
  }
  // CR 208.1, 608.2c (Kamiz, Obscura Oculus, Mandate of Abaddon): "with lesser power" names an object the effect knows and is read where a `chooseObjects` chooses or an `each` selector selects (`where.powerLessThanOk`).
  if (f.powerLessThan !== undefined) {
    if (ownerScope === undefined || where.powerLessThanOk !== true) {
      issue(
        out,
        `${path}.powerLessThan`,
        "powerLessThan is only read in the filter of a chooseObjects effect or in the 'each' selector of an effect",
      );
    } else {
      checkRef(f.powerLessThan, 'object', `${path}.powerLessThan`, ownerScope, out);
    }
    if (f.power !== undefined) {
      issue(out, `${path}.power`, 'powerLessThan replaces power: set one of them');
    }
  }
  // CR 208.1, 107.3c, 608.2c (Scourge of Fleets): "with toughness X or less, where X is ..." is read once as an `each` selector selects (`where.toughnessLimitOk`): a number, or a count of the game.
  if (f.toughnessAtMost !== undefined) {
    const a = f.toughnessAtMost as { kind?: string };
    if (ownerScope === undefined || where.toughnessLimitOk !== true) {
      issue(
        out,
        `${path}.toughnessAtMost`,
        "toughnessAtMost is only read in the 'each' selector of an effect",
      );
    } else if (!(typeof a === 'number' || (a?.kind === 'countOf' && countReadsOnlyTheGame(a)))) {
      issue(
        out,
        `${path}.toughnessAtMost`,
        'the limit is a number or a count of the objects a filter names (no target, no X)',
      );
    }
    if (f.toughness !== undefined) {
      issue(out, `${path}.toughness`, 'toughnessAtMost replaces toughness: set one of them');
    }
  }
  // CR 208.1, 608.2c (Expel the Interlopers): "with power greater than or equal to the chosen number" reads the number an earlier `chooseNumber` of the same sequence chose.
  if (f.powerAtLeastChosenNumber !== undefined) {
    if (f.powerAtLeastChosenNumber !== true) {
      issue(
        out,
        `${path}.powerAtLeastChosenNumber`,
        'powerAtLeastChosenNumber must be true when present',
      );
    } else if (ownerScope === undefined || ownerScope.chosenNumber !== true) {
      issue(
        out,
        `${path}.powerAtLeastChosenNumber`,
        "powerAtLeastChosenNumber is only read in the 'each' selector of an effect after a chooseNumber effect of the same sequence",
      );
    }
  }
  // CR 208.1, 706.3, 608.2c (Valiant Endeavor): "with power greater than or equal to that result" reads the result of a `rollDie` earlier in the same sequence.
  if (f.powerAtLeastDieResult !== undefined) {
    if (f.powerAtLeastDieResult !== true) {
      issue(
        out,
        `${path}.powerAtLeastDieResult`,
        'powerAtLeastDieResult must be true when present',
      );
    } else if (ownerScope === undefined || ownerScope.dieSides === undefined) {
      issue(
        out,
        `${path}.powerAtLeastDieResult`,
        "powerAtLeastDieResult is only read in the 'each' selector of an effect after a rollDie of the same sequence",
      );
    }
  }
  // CR 208.1, 402.1, 608.2c (Nightmare Unmaking): "with power greater than the number of cards in your hand" reads the hand of the controller of the effect, so only an `each` selector reads it.
  if (f.powerComparedToHandSize !== undefined) {
    if (f.powerComparedToHandSize !== 'greater' && f.powerComparedToHandSize !== 'less') {
      issue(
        out,
        `${path}.powerComparedToHandSize`,
        'powerComparedToHandSize must be greater or less',
      );
    } else if (ownerScope === undefined) {
      issue(
        out,
        `${path}.powerComparedToHandSize`,
        "powerComparedToHandSize is only read in the 'each' selector of an effect (not in a target slot, trigger, condition, static ability, search or cost)",
      );
    }
  }
  // CR 105.2, 101.4, 608.2d (Selective Obliteration): "unless it's colorless or it's only the color its controller chose" reads the choices of an earlier `eachPlayerChooses`.
  if (f.notColorlessNorOnlyChosenColor !== undefined) {
    if (f.notColorlessNorOnlyChosenColor !== true) {
      issue(
        out,
        `${path}.notColorlessNorOnlyChosenColor`,
        'notColorlessNorOnlyChosenColor must be true when present',
      );
    } else if (ownerScope === undefined || ownerScope.playersChose !== true) {
      issue(
        out,
        `${path}.notColorlessNorOnlyChosenColor`,
        "notColorlessNorOnlyChosenColor is only read in the 'each' selector of an effect after an eachPlayerChooses effect of the same sequence",
      );
    }
  }
  // CR 201.2, 608.2c: "with the same name as that card" names an object the effect knows, so only an `each` selector reads it.
  if (f.sameNameAs !== undefined) {
    if (ownerScope === undefined) {
      issue(
        out,
        `${path}.sameNameAs`,
        "sameNameAs is only read in the 'each' selector of an effect (not in a target slot, trigger, condition, static ability, search or cost)",
      );
    } else {
      checkRef(f.sameNameAs, 'object', `${path}.sameNameAs`, ownerScope, out);
    }
  }
  if (f.owner !== undefined) {
    if (ownerScope === undefined) {
      issue(
        out,
        `${path}.owner`,
        "owner is only read in the 'each' selector of an effect (not in a target slot, trigger, condition, static ability, search or cost)",
      );
    } else {
      checkPlayerSelector(f.owner, `${path}.owner`, ownerScope, out);
    }
  }
  if (f.zone !== undefined && !isOneOf(f.zone, ZONES)) {
    issue(out, `${path}.zone`, `unknown zone ${JSON.stringify(f.zone)}`);
  }
  checkEnumList(out, `${path}.types`, f.types, CARD_TYPES, 'card type');
  checkEnumList(out, `${path}.notTypes`, f.notTypes, CARD_TYPES, 'card type');
  checkEnumList(out, `${path}.supertypes`, f.supertypes, SUPERTYPES, 'supertype');
  checkEnumList(out, `${path}.notSupertypes`, f.notSupertypes, SUPERTYPES, 'supertype');
  checkEnumList(out, `${path}.colors`, f.colors, COLORS, 'color');
  checkEnumList(out, `${path}.notColors`, f.notColors, COLORS, 'color');
  if (f.subtypes !== undefined) {
    if (!Array.isArray(f.subtypes) || f.subtypes.length === 0) {
      issue(out, `${path}.subtypes`, 'subtypes must be a non-empty list when present');
    } else {
      f.subtypes.forEach((s, i) => {
        if (typeof s !== 'string' || s === '')
          issue(out, `${path}.subtypes[${i}]`, 'empty subtype');
      });
    }
  }
  if (f.notSubtypes !== undefined) {
    if (!Array.isArray(f.notSubtypes) || f.notSubtypes.length === 0) {
      issue(out, `${path}.notSubtypes`, 'notSubtypes must be a non-empty list when present');
    } else {
      f.notSubtypes.forEach((s, i) => {
        if (typeof s !== 'string' || s === '')
          issue(out, `${path}.notSubtypes[${i}]`, 'empty subtype');
      });
    }
  }
  // D-133: "colorless" is a flag, "token" / "nontoken" a boolean, keywords are the ones without parameters.
  if (f.colorless !== undefined && f.colorless !== true) {
    issue(out, `${path}.colorless`, 'colorless must be true');
  }
  if (f.outlaw !== undefined && typeof f.outlaw !== 'boolean') {
    issue(
      out,
      `${path}.outlaw`,
      'outlaw must be a boolean (true: outlaws only, false: non-outlaws only)',
    );
  }
  if (f.token !== undefined && typeof f.token !== 'boolean') {
    issue(
      out,
      `${path}.token`,
      'token must be a boolean (true: tokens only, false: nontokens only)',
    );
  }
  checkEnumList(out, `${path}.keywords`, f.keywords, FILTERABLE_KEYWORDS, 'keyword');
  checkEnumList(out, `${path}.notKeywords`, f.notKeywords, FILTERABLE_KEYWORDS, 'keyword');
  // CR 702.14a: a landwalk names a basic land type.
  checkEnumList(out, `${path}.notLandwalks`, f.notLandwalks, BASIC_LAND_TYPE_NAMES, 'land type');
  if (
    f.controller !== undefined &&
    !isOneOf(f.controller, [
      'you',
      'opponent',
      'any',
      'triggerPlayer',
      'defendingPlayer',
      'monarch',
      'chosenPlayer',
      'triggerAttackedPlayer',
      'enchantedPlayer',
    ])
  ) {
    issue(out, `${path}.controller`, `unknown controller filter ${JSON.stringify(f.controller)}`);
  }
  if (f.stackKind !== undefined) {
    if (
      !isOneOf(f.stackKind, [
        'spell',
        'ability',
        'triggeredAbility',
        'activatedAbility',
        'loyaltyAbility',
      ])
    ) {
      issue(out, `${path}.stackKind`, `unknown stack kind ${JSON.stringify(f.stackKind)}`);
    } else if (f.zone !== undefined && f.zone !== 'stack') {
      issue(out, `${path}.stackKind`, 'stackKind only applies to the stack zone');
    }
  }
  for (const key of ['tapped', 'other'] as const) {
    if (f[key] !== undefined && typeof f[key] !== 'boolean') {
      issue(out, `${path}.${key}`, `${key} must be a boolean`);
    }
  }
  // D-145: "with a counter on it" is true (any kind) or the name of a counter; "commander" is a flag.
  if (
    f.hasCounter !== undefined &&
    f.hasCounter !== true &&
    (typeof f.hasCounter !== 'string' || f.hasCounter === '')
  ) {
    issue(out, `${path}.hasCounter`, 'hasCounter must be true or the name of a counter');
  }
  // CR 122.1 (Hadana's Climb): "three or more +1/+1 counters on it" names the kind of counter and a count from 1.
  if (f.countersAtLeast !== undefined) {
    const c = f.countersAtLeast;
    if (typeof c?.counter !== 'string' || c.counter === '') {
      issue(out, `${path}.countersAtLeast.counter`, 'countersAtLeast names the kind of counter');
    }
    if (!Number.isSafeInteger(c?.count) || (c?.count ?? 0) < 1) {
      issue(out, `${path}.countersAtLeast.count`, 'count must be a positive integer');
    }
  }
  if (f.nonbasicLandType !== undefined && f.nonbasicLandType !== true) {
    issue(out, `${path}.nonbasicLandType`, 'nonbasicLandType must be true');
  }
  if (
    f.noCounter !== undefined &&
    f.noCounter !== true &&
    (typeof f.noCounter !== 'string' || f.noCounter === '')
  ) {
    issue(out, `${path}.noCounter`, 'noCounter must be true or the name of a counter');
  }
  if (f.otherThanTriggerSubject !== undefined) {
    if (f.otherThanTriggerSubject !== true) {
      issue(
        out,
        `${path}.otherThanTriggerSubject`,
        'otherThanTriggerSubject must be true when present',
      );
    } else if (sharesWith !== true) {
      issue(
        out,
        `${path}.otherThanTriggerSubject`,
        'otherThanTriggerSubject is read in a count of a trigger about a permanent (the creature the trigger is about is left out)',
      );
    }
  }
  if (f.notTriggerCard !== undefined && f.notTriggerCard !== true) {
    issue(out, `${path}.notTriggerCard`, 'notTriggerCard must be true when present');
  }
  if (f.commander !== undefined && f.commander !== true && f.commander !== 'yours') {
    issue(out, `${path}.commander`, "commander must be true or 'yours'");
  }
  if (f.notCommander !== undefined && f.notCommander !== true) {
    issue(out, `${path}.notCommander`, 'notCommander must be true when present');
  }
  // D-489 (CR 201.2): "a card named X" is the text of a name.
  if (f.named !== undefined && (typeof f.named !== 'string' || f.named === '')) {
    issue(out, `${path}.named`, 'named must be the name of a card');
  }
  // Tibalt's Trickery (CR 201.2): "a different name than that spell" names an object; `notNamed` is the name once read ('' for none).
  if (f.differentNameFrom !== undefined && typeof f.differentNameFrom?.kind !== 'string') {
    issue(out, `${path}.differentNameFrom`, 'differentNameFrom must name an object');
  }
  if (f.notNamed !== undefined && typeof f.notNamed !== 'string') {
    issue(out, `${path}.notNamed`, 'notNamed must be text');
  }
  // D-120: "attacking" and "power less than this creature's power" are flags; D-179: so is "put there from the battlefield this turn", a graveyard card's.
  for (const key of [
    'attacking',
    'attackingOrBlocking',
    'attackingChosenPlayer',
    'blocking',
    'unblocked',
    'powerLessThanSource',
    'powerAtMostSource',
    'powerGreaterThanSource',
    'nameChosenBySource',
    'sharesColorWithTriggerMana',
    'powerAboveBase',
    'sameNameAsLinkedExile',
    'manaSpentFromSource',
    'toughnessAbovePower',
    'powerDiffersFromBase',
    'putFromBattlefieldThisTurn',
    'putIntoGraveyardThisTurn',
    'discardedOrFromLibraryThisTurn',
    'putFromLibraryThisTurn',
    'milledThisTurn',
    'drawnThisTurn',
    'notCastFromHand',
    'notCastFromOwnersHand',
    'castFromHand',
    'castFromGraveyard',
    'castFromExile',
    'castFromLibrary',
    'castFromOwnGraveyard',
    'wasCast',
    'castFromOwnGraveyardOrExile',
    'xInManaCost',
    'modal',
    'firstXSpellThisTurn',
    'firstCastFromExileThisTurn',
    'firstCastNotFromHandThisTurn',
    'firstManaSpentFromSubtypeThisTurn',
    'firstOfTypeThisTurn',
    'enteredThisTurn',
    'notEnteredThisTurn',
    'dealtDamageThisTurn',
    'dealtDamageBySourceThisTurn',
    'turnedFaceUpThisTurn',
    'attackedThisTurn',
    'notAttackedThisTurn',
    'dealtDamageToYouThisTurn',
    'exiledWithSource',
    'exiledThisWay',
    'powerAtMostMoved',
    'putWithSource',
    'notCast',
    'wasNotCastFromHand',
    'singleTarget',
    'modified',
    'goaded',
    'suspected',
    'goadedOrSuspected',
  ] as const) {
    if (f[key] !== undefined && f[key] !== true)
      issue(out, `${path}.${key}`, `${key} must be true`);
  }
  // CR 601.2i: "the first spell you cast each turn" (Maelstrom Nexus) is the 1st, "the second spell" the 2nd or a later one: a whole number of 1 or more.
  if (
    f.nthSpellThisTurn !== undefined &&
    (!Number.isInteger(f.nthSpellThisTurn) || f.nthSpellThisTurn < 1)
  ) {
    issue(out, `${path}.nthSpellThisTurn`, 'nthSpellThisTurn must be a whole number of 1 or more');
  }
  // CR 601.2h (Rain of Riches): "a spell that mana from a Treasure was spent to cast" names a subtype; "the first such spell each turn" needs it.
  if (
    f.manaSpentFromSubtype !== undefined &&
    (typeof f.manaSpentFromSubtype !== 'string' || f.manaSpentFromSubtype === '')
  ) {
    issue(out, `${path}.manaSpentFromSubtype`, 'manaSpentFromSubtype must be a subtype name');
  }
  if (f.noAbilities !== undefined && f.noAbilities !== true) {
    issue(out, `${path}.noAbilities`, 'noAbilities must be true when present');
  }
  if (f.noManaAbilities !== undefined && f.noManaAbilities !== true) {
    issue(out, `${path}.noManaAbilities`, 'noManaAbilities must be true when present');
  }
  if (f.hasTapAbility !== undefined && f.hasTapAbility !== true) {
    issue(out, `${path}.hasTapAbility`, 'hasTapAbility must be true when present');
  }
  if (f.hasManaAbility !== undefined && f.hasManaAbility !== true) {
    issue(out, `${path}.hasManaAbility`, 'hasManaAbility must be true when present');
  }
  if (f.hasMadness !== undefined && f.hasMadness !== true) {
    issue(out, `${path}.hasMadness`, 'hasMadness must be true when present');
  }
  if (f.foretold !== undefined && f.foretold !== true) {
    issue(out, `${path}.foretold`, 'foretold must be true when present');
  }
  if (f.hasForetell !== undefined && f.hasForetell !== true) {
    issue(out, `${path}.hasForetell`, 'hasForetell must be true when present');
  }
  if (f.hasMutate !== undefined && f.hasMutate !== true) {
    issue(out, `${path}.hasMutate`, 'hasMutate must be true when present');
  }
  if (f.hasCycling !== undefined && f.hasCycling !== true) {
    issue(out, `${path}.hasCycling`, 'hasCycling must be true when present');
  }
  if (f.firstManaSpentFromSubtypeThisTurn === true && f.manaSpentFromSubtype === undefined) {
    issue(
      out,
      `${path}.firstManaSpentFromSubtypeThisTurn`,
      'firstManaSpentFromSubtypeThisTurn needs manaSpentFromSubtype',
    );
  }
  // CR 601.2i: "the first artifact spell you cast each turn" is the first of the card types the filter names.
  if (
    f.firstOfTypeThisTurn === true &&
    (f.types?.length ?? 0) === 0 &&
    !(f.anyOf ?? []).some((member) => (member.types?.length ?? 0) > 0)
  ) {
    issue(out, `${path}.firstOfTypeThisTurn`, 'firstOfTypeThisTurn needs types');
  }
  // CR 208.4b: "with base power 0" is a whole number of power.
  if (f.basePowerIs !== undefined && !Number.isInteger(f.basePowerIs)) {
    issue(out, `${path}.basePowerIs`, 'basePowerIs must be a whole number');
  }
  if (f.baseToughnessIs !== undefined && !Number.isInteger(f.baseToughnessIs)) {
    issue(out, `${path}.baseToughnessIs`, 'baseToughnessIs must be a whole number');
  }
  // CR 208.4b: "with base power or toughness 1" is a whole number.
  if (f.basePowerOrToughnessIs !== undefined && !Number.isInteger(f.basePowerOrToughnessIs)) {
    issue(out, `${path}.basePowerOrToughnessIs`, 'basePowerOrToughnessIs must be a whole number');
  }
  if (
    f.basePowerOrToughnessAtMost !== undefined &&
    !Number.isInteger(f.basePowerOrToughnessAtMost)
  ) {
    issue(
      out,
      `${path}.basePowerOrToughnessAtMost`,
      'basePowerOrToughnessAtMost must be a whole number',
    );
  }
  // D-131, CR 508.1b: "attacking you" is a flag; 'orPlaneswalkers' is "attacking you or a planeswalker you control".
  if (
    f.attackingYou !== undefined &&
    f.attackingYou !== true &&
    f.attackingYou !== 'orPlaneswalkers'
  ) {
    issue(out, `${path}.attackingYou`, "attackingYou must be true or 'orPlaneswalkers'");
  }
  // D-218, D-650: "attacking your opponents and/or planeswalkers they control" is a flag; `'players'` is "attacking one of your opponents".
  if (
    f.attackingOpponents !== undefined &&
    f.attackingOpponents !== true &&
    f.attackingOpponents !== 'players' &&
    f.attackingOpponents !== 'triggerAttacked'
  ) {
    issue(
      out,
      `${path}.attackingOpponents`,
      "attackingOpponents must be true, 'players' or 'triggerAttacked'",
    );
  }
  // D-422: attachments: "attached to it", "that isn't enchanted", "enchanted creature" (of the source).
  if (f.attachedTo !== undefined) {
    checkAttachedTo(
      f.attachedTo,
      `${path}.attachedTo`,
      out,
      ownerScope ??
        (where.triggerSubject === undefined ? undefined : { triggerSubject: where.triggerSubject }),
    );
  }
  if (f.enchanted !== undefined && typeof f.enchanted !== 'boolean') {
    issue(
      out,
      `${path}.enchanted`,
      'enchanted must be a boolean (true: has an Aura, false: has none)',
    );
  }
  if (f.equipped !== undefined && typeof f.equipped !== 'boolean') {
    issue(
      out,
      `${path}.equipped`,
      'equipped must be a boolean (true: has an Equipment, false: has none)',
    );
  }
  if (f.enchantedOrEquipped !== undefined && f.enchantedOrEquipped !== true) {
    issue(out, `${path}.enchantedOrEquipped`, 'enchantedOrEquipped must be true when present');
  }
  if (f.enchantedOrEquipped === true && (f.enchanted === false || f.equipped === false)) {
    issue(
      out,
      `${path}.enchantedOrEquipped`,
      'a permanent that is enchanted or equipped has something attached: enchanted and equipped are not false',
    );
  }
  if (f.hasAttached !== undefined && (typeof f.hasAttached !== 'string' || f.hasAttached === '')) {
    issue(out, `${path}.hasAttached`, 'hasAttached must be the subtype of the attached permanent');
  }
  if (f.notOwnedByController !== undefined && f.notOwnedByController !== true) {
    issue(out, `${path}.notOwnedByController`, 'notOwnedByController must be true');
  }
  if (f.notOwnedByYou !== undefined && f.notOwnedByYou !== true) {
    issue(out, `${path}.notOwnedByYou`, 'notOwnedByYou must be true');
  }
  if (f.ownedByYou !== undefined && f.ownedByYou !== true) {
    issue(out, `${path}.ownedByYou`, 'ownedByYou must be true');
  }
  if (f.enchantedByYou !== undefined && f.enchantedByYou !== true) {
    issue(out, `${path}.enchantedByYou`, 'enchantedByYou must be true');
  }
  if (f.enchantedByYou === true && f.enchanted === false) {
    issue(
      out,
      `${path}.enchantedByYou`,
      'a permanent enchanted by an Aura you control is enchanted: enchanted is not false',
    );
  }
  if (f.enchantedByOther !== undefined && f.enchantedByOther !== true) {
    issue(out, `${path}.enchantedByOther`, 'enchantedByOther must be true');
  }
  if (f.enchantedByOther === true && f.enchanted === false) {
    issue(
      out,
      `${path}.enchantedByOther`,
      'a permanent with another Aura attached is enchanted: enchanted is not false',
    );
  }
  if (f.hostOfSource !== undefined && f.hostOfSource !== true) {
    issue(out, `${path}.hostOfSource`, 'hostOfSource must be true');
  }
  if (
    (f.attachedTo !== undefined ||
      f.enchanted !== undefined ||
      f.equipped !== undefined ||
      f.enchantedOrEquipped === true ||
      f.hasAttached !== undefined ||
      f.enchantedByYou === true ||
      f.enchantedByOther === true ||
      f.hostOfSource === true) &&
    f.zone !== undefined &&
    f.zone !== 'battlefield' &&
    // CR 603.10a (Cass, Hand of Vengeance): the Aura cards that were attached to a permanent that died are in a graveyard.
    f.attachedTo?.kind !== 'triggerSubject'
  ) {
    issue(
      out,
      `${path}.attachedTo`,
      'only a permanent on the battlefield is attached to, or has something attached: the filter has no other zone',
    );
  }
  // D-230: "mana value X or less, where X is ...": an amount that reads no target and no earlier instruction.
  for (const limitKey of ['manaValueAtMost', 'manaValueBelow'] as const) {
    if (f[limitKey] === undefined) continue;
    const a = f[limitKey] as { kind?: string };
    if (!manaValueLimitOk(f[limitKey], limitKey, where)) {
      issue(
        out,
        `${path}.${limitKey}`,
        'the limit is a number, the power of this or of the permanent that triggered the ability, the damage that triggered it, the X of this spell, the mana value of the spell that triggered it, the counters on the permanent that triggered it, the counters on this permanent, the counters among a group of permanents, a result of a die, the greatest or total stat of a group, or a sum of these',
      );
    }
    // CR 107.3a: "each nonland permanent with mana value X or less" reads the X announced for the spell or ability that has the selector.
    if (a?.kind === 'x' && ownerScope !== undefined && !ownerScope.xAllowed) {
      issue(
        out,
        `${path}.${limitKey}`,
        'the X of the limit is used but nothing in this ability or spell has an X',
      );
    }
    if (f.manaValue !== undefined) {
      issue(
        out,
        `${path}.${limitKey}`,
        'a filter has one mana value limit: manaValue, manaValueAtMost or manaValueBelow',
      );
    }
  }
  if (
    (f.attacking === true ||
      f.notAttacking === true ||
      f.blocking === true ||
      f.blockingAttached === true ||
      f.blockedBySource === true ||
      f.unblocked === true ||
      f.attackingYou !== undefined ||
      f.attackingOpponents !== undefined ||
      f.attackingChosenPlayer === true ||
      f.attackingOrBlocking === true) &&
    f.zone !== undefined &&
    f.zone !== 'battlefield'
  ) {
    issue(
      out,
      `${path}.attacking`,
      'attacking status only applies to a permanent on the battlefield',
    );
  }
  // CR 700.9 (D-416): only a permanent is modified.
  if (f.modified === true && f.zone !== undefined && f.zone !== 'battlefield') {
    issue(out, `${path}.modified`, 'only a permanent on the battlefield can be modified');
  }
  // CR 701.15b: only a permanent is goaded.
  if (f.goaded === true && f.zone !== undefined && f.zone !== 'battlefield') {
    issue(out, `${path}.goaded`, 'only a permanent on the battlefield can be goaded');
  }
  // CR 701.60b: only a permanent is suspected.
  for (const key of ['suspected', 'goadedOrSuspected'] as const) {
    if (f[key] === true && f.zone !== undefined && f.zone !== 'battlefield') {
      issue(
        out,
        `${path}.${key}`,
        'only a permanent on the battlefield can be suspected or goaded',
      );
    }
  }
  // CR 708.2: only a permanent is face down or face up.
  if (f.facing !== undefined) {
    if (f.facing !== 'down' && f.facing !== 'up') {
      issue(out, `${path}.facing`, "facing must be 'down' or 'up'");
    } else if (
      f.zone !== undefined &&
      f.zone !== 'battlefield' &&
      f.zone !== 'stack' &&
      f.zone !== 'exile'
    ) {
      issue(
        out,
        `${path}.facing`,
        'only a permanent on the battlefield, a spell on the stack or a card in exile is face down or face up',
      );
    }
  }
  if (f.putFromBattlefieldThisTurn === true && f.zone !== 'graveyard') {
    issue(
      out,
      `${path}.putFromBattlefieldThisTurn`,
      "only a card in a graveyard was put there: the filter's zone is 'graveyard'",
    );
  }
  if (f.putIntoGraveyardThisTurn === true && f.zone !== 'graveyard') {
    issue(
      out,
      `${path}.putIntoGraveyardThisTurn`,
      "only a card in a graveyard was put there: the filter's zone is 'graveyard'",
    );
  }
  if (f.discardedOrFromLibraryThisTurn === true && f.zone !== 'graveyard') {
    issue(
      out,
      `${path}.discardedOrFromLibraryThisTurn`,
      "only a card in a graveyard was put there: the filter's zone is 'graveyard'",
    );
  }
  if (f.putFromLibraryThisTurn === true && f.zone !== 'graveyard') {
    issue(
      out,
      `${path}.putFromLibraryThisTurn`,
      "only a card in a graveyard was put there: the filter's zone is 'graveyard'",
    );
  }
  if (f.milledThisTurn === true && f.zone !== 'graveyard') {
    issue(
      out,
      `${path}.milledThisTurn`,
      "only a card in a graveyard was milled: the filter's zone is 'graveyard'",
    );
  }
  if (f.drawnThisTurn === true && f.zone !== 'hand') {
    issue(
      out,
      `${path}.drawnThisTurn`,
      "only a card in a hand was drawn: the filter's zone is 'hand'",
    );
  }
  // CR 607.2a (Lorehold group 2): "card exiled with this creature" is a card in exile.
  if (f.exiledWithSource === true && f.zone !== 'exile') {
    issue(
      out,
      `${path}.exiledWithSource`,
      "only a card in exile was exiled with a permanent: the filter's zone is 'exile'",
    );
  }
  // CR 603.12 (Espers to Magicite): "card exiled this way" is a card in exile.
  if (f.exiledThisWay === true && f.zone !== 'exile') {
    issue(
      out,
      `${path}.exiledThisWay`,
      "only a card in exile was exiled this way: the filter's zone is 'exile'",
    );
  }
  // CR 400.7 (Animate Dead): "put onto the battlefield with this Aura" is a permanent.
  if (f.putWithSource === true && f.zone !== undefined && f.zone !== 'battlefield') {
    issue(
      out,
      `${path}.putWithSource`,
      'only a permanent on the battlefield was put onto the battlefield with another',
    );
  }
  if (f.controllerDealtCombatDamageByAtLeast !== undefined) {
    const spec = f.controllerDealtCombatDamageByAtLeast;
    if (
      !Number.isInteger(spec.atLeast) ||
      spec.atLeast < 1 ||
      !Array.isArray(spec.subtypes) ||
      spec.subtypes.length === 0
    ) {
      issue(
        out,
        `${path}.controllerDealtCombatDamageByAtLeast`,
        'a count of one or more and at least one subtype',
      );
    }
    if (f.zone !== undefined && f.zone !== 'battlefield') {
      issue(
        out,
        `${path}.controllerDealtCombatDamageByAtLeast`,
        'only a permanent on the battlefield has a controller to ask',
      );
    }
  }
  if (f.dealtDamageThisTurn === true && f.zone !== undefined && f.zone !== 'battlefield') {
    issue(
      out,
      `${path}.dealtDamageThisTurn`,
      'only a permanent on the battlefield was dealt damage this turn',
    );
  }
  // CR 120.3, 113.7a (Shelob, Child of Ungoliant): "dealt damage this turn by a Spider you controlled".
  if (f.dealtDamageThisTurnBy !== undefined) {
    const spec = f.dealtDamageThisTurnBy;
    if (
      typeof spec !== 'object' ||
      spec === null ||
      spec.controller !== 'you' ||
      !Array.isArray(spec.subtypes) ||
      spec.subtypes.length === 0 ||
      spec.subtypes.some((t) => typeof t !== 'string' || t === '')
    ) {
      issue(
        out,
        `${path}.dealtDamageThisTurnBy`,
        'at least one subtype of a source the controller of the ability controlled',
      );
    }
    if (f.zone !== undefined && f.zone !== 'battlefield') {
      issue(
        out,
        `${path}.dealtDamageThisTurnBy`,
        'only a permanent on the battlefield was dealt damage by a source this turn',
      );
    }
  }
  if (f.dealtDamageBySourceThisTurn === true && f.zone !== undefined && f.zone !== 'battlefield') {
    issue(
      out,
      `${path}.dealtDamageBySourceThisTurn`,
      'only a permanent on the battlefield was dealt damage by a source this turn',
    );
  }
  if (f.turnedFaceUpThisTurn === true && f.zone !== undefined && f.zone !== 'battlefield') {
    issue(
      out,
      `${path}.turnedFaceUpThisTurn`,
      'only a permanent on the battlefield was turned face up this turn',
    );
  }
  if (f.notAttackedThisTurn === true && f.zone !== undefined && f.zone !== 'battlefield') {
    issue(
      out,
      `${path}.notAttackedThisTurn`,
      'only a permanent on the battlefield did not attack this turn',
    );
  }
  if (f.attackedThisTurn === true && f.zone !== undefined && f.zone !== 'battlefield') {
    issue(
      out,
      `${path}.attackedThisTurn`,
      'only a permanent on the battlefield attacked this turn',
    );
  }
  if (f.dealtDamageToYouThisTurn === true && f.zone !== undefined && f.zone !== 'battlefield') {
    issue(
      out,
      `${path}.dealtDamageToYouThisTurn`,
      'only a permanent on the battlefield dealt damage to a player this turn',
    );
  }
  if (f.enteredThisTurn === true && f.zone !== undefined && f.zone !== 'battlefield') {
    issue(
      out,
      `${path}.enteredThisTurn`,
      'only a permanent on the battlefield entered it this turn',
    );
  }
  if (f.notEnteredThisTurn === true && f.zone !== undefined && f.zone !== 'battlefield') {
    issue(
      out,
      `${path}.notEnteredThisTurn`,
      'only a permanent on the battlefield did not enter it this turn',
    );
  }
  if (f.notEnteredThisTurn === true && f.enteredThisTurn === true) {
    issue(out, `${path}.notEnteredThisTurn`, 'cannot be said with enteredThisTurn');
  }
  if (f.enteredUnderYourControl === true && f.enteredThisTurn !== true) {
    issue(out, `${path}.enteredUnderYourControl`, 'needs enteredThisTurn');
  }
  // CR 115.9a (D-181): "with a single target" is about a spell or ability on the stack.
  if (f.singleTarget === true && f.zone !== 'stack' && f.stackKind === undefined) {
    issue(
      out,
      `${path}.singleTarget`,
      "only a spell or ability on the stack has targets chosen: the filter's zone is 'stack'",
    );
  }
  if (f.targetCountAtLeast !== undefined) {
    if (!Number.isInteger(f.targetCountAtLeast) || f.targetCountAtLeast < 1) {
      issue(out, `${path}.targetCountAtLeast`, 'target count must be a positive integer');
    }
    if (f.zone !== 'stack' && f.stackKind === undefined && where.onStack !== true) {
      issue(out, `${path}.targetCountAtLeast`, "target count requires a stack object's filter");
    }
  }
  // CR 115.1 (D-206): "that targets a creature" is about a spell or ability on the stack, and its filter describes a permanent or an object it targets.
  // D-437: "a spell that targets only this creature" (CR 115.9c) is read as `targetsObject` is; a member of a disjunction of such a filter is read with the outer filter's stack.
  for (const key of ['targetsObject', 'targetsOnly'] as const) {
    const aimed = f[key];
    if (aimed === undefined) continue;
    if (f.zone !== 'stack' && f.stackKind === undefined && where.onStack !== true) {
      issue(
        out,
        `${path}.${key}`,
        "only a spell or ability on the stack has targets chosen: the filter's zone is 'stack' or it has a stackKind",
      );
    }
    if (key === 'targetsOnly' && f.targetsObject !== undefined) {
      issue(out, `${path}.targetsOnly`, 'targetsObject and targetsOnly are not read together');
    }
    checkFilter(aimed, `${path}.${key}`, out, undefined, undefined, { inTargets: true });
  }
  // CR 113.7a (Green Slime): "from an artifact or enchantment source": an ability on the stack, whose source is a permanent the inner filter describes.
  if (f.abilitySource !== undefined) {
    if (f.stackKind === undefined || f.stackKind === 'spell') {
      issue(
        out,
        `${path}.abilitySource`,
        'the source of an ability is read for a filter with a stackKind of an ability',
      );
    }
    if (
      filterSome(f.abilitySource, (m) => m.zone !== undefined && m.zone !== 'battlefield') ||
      filterSome(f.abilitySource, (m) => m.stackKind !== undefined)
    ) {
      issue(
        out,
        `${path}.abilitySource`,
        'the source of an ability is a permanent on the battlefield: no zone or stackKind',
      );
    }
    if (f.abilitySource.anyZone === true && f.abilitySource.zone !== undefined) {
      issue(out, `${path}.abilitySource`, 'anyZone names no zone: the source is read where it is');
    }
    checkFilter(f.abilitySource, `${path}.abilitySource`, out);
  }
  // CR 115.1: "that targets a player" is about a spell or ability on the stack, as `targetsObject` is.
  if (f.targetsPlayer !== undefined) {
    if (f.targetsPlayer !== true && f.targetsPlayer !== 'you') {
      issue(out, `${path}.targetsPlayer`, "targetsPlayer must be true or 'you'");
    }
    if (f.zone !== 'stack' && f.stackKind === undefined && where.onStack !== true) {
      issue(
        out,
        `${path}.targetsPlayer`,
        "only a spell or ability on the stack has targets chosen: the filter's zone is 'stack' or it has a stackKind",
      );
    }
  }
  // CR 115.9c (Radiant Performer): "that targets only a single permanent or player" is about a spell or ability on the stack, as `targetsObject` is.
  if (f.targetsOnlyPermanentOrPlayer !== undefined) {
    if (f.targetsOnlyPermanentOrPlayer !== true) {
      issue(
        out,
        `${path}.targetsOnlyPermanentOrPlayer`,
        'targetsOnlyPermanentOrPlayer must be true',
      );
    }
    if (f.zone !== 'stack' && f.stackKind === undefined && where.onStack !== true) {
      issue(
        out,
        `${path}.targetsOnlyPermanentOrPlayer`,
        "only a spell or ability on the stack has targets chosen: the filter's zone is 'stack' or it has a stackKind",
      );
    }
  }
  // D-437: "this creature" is the object a spell targets, in the filter of `targetsObject` or `targetsOnly`: the permanent that has the ability.
  if (f.isSource !== undefined) {
    if (f.isSource !== true) issue(out, `${path}.isSource`, 'isSource must be true');
    else if (where.inTargets !== true && where.sourceOk !== true) {
      issue(
        out,
        `${path}.isSource`,
        'isSource is read in the filter of what a spell targets (targetsObject, targetsOnly) or of the creatures an attackBatch trigger counts',
      );
    }
  }
  // D-139: "mana value X" and "whose controller was dealt combat damage by this creature this turn" are flags read in an
  // effect's `each` selector (the one place with an X and a source ability).
  // Issue 114 (Localized Destruction): "with power equal to the amount of {E} paid this way" reads the X the same way.
  if (f.powerAtMostX !== undefined) {
    if (f.powerAtMostX !== true) issue(out, `${path}.powerAtMostX`, 'powerAtMostX must be true');
    else if (ownerScope !== undefined || where.xTarget !== true) {
      issue(
        out,
        `${path}.powerAtMostX`,
        'powerAtMostX is only read in the filter of a target of a spell or ability that announces an X',
      );
    }
  }
  for (const key of ['manaValueX', 'powerX', 'controllerDealtDamageBySource'] as const) {
    if (f[key] === undefined) continue;
    if (f[key] !== true) issue(out, `${path}.${key}`, `${key} must be true`);
    else if (ownerScope === undefined && key === 'manaValueX' && where.xTarget === true) {
      // The X of the spell is announced before its targets are chosen (CR 601.2b, 601.2c); the spell checks that it has one.
    } else if (ownerScope === undefined) {
      issue(out, `${path}.${key}`, `${key} is only read in the 'each' selector of an effect`);
    } else if ((key === 'manaValueX' || key === 'powerX') && !ownerScope.xAllowed) {
      issue(
        out,
        `${path}.${key}`,
        key === 'manaValueX'
          ? 'mana value X is used but nothing in this ability has an X'
          : 'power X is used but nothing in this ability has an X',
      );
    } else if (key === 'controllerDealtDamageBySource' && ownerScope.owner !== 'ability') {
      issue(out, `${path}.${key}`, 'only an ability has a creature that dealt the damage');
    }
  }
  // Halo Forager (CR 107.3f, 603.12): "with mana value X" in the reflexive ability of "you may pay {X}" is a flag; where there is no amount paid it matches nothing.
  if (f.manaValueTriggerAmount !== undefined && f.manaValueTriggerAmount !== true) {
    issue(out, `${path}.manaValueTriggerAmount`, 'manaValueTriggerAmount must be true');
  }
  if (f.powerParity !== undefined && !isOneOf(f.powerParity, ['odd', 'even'])) {
    issue(out, `${path}.powerParity`, "powerParity must be 'odd' or 'even'");
  }
  if (f.manaValueParity !== undefined && !isOneOf(f.manaValueParity, ['odd', 'even'])) {
    issue(out, `${path}.manaValueParity`, "manaValueParity must be 'odd' or 'even'");
  }
  // Urza's Saga (CR 202.1, 107.4a): "with mana cost {0} or {1}": costs of valid mana symbols, none empty.
  if (f.manaCostOneOf !== undefined) {
    if (!Array.isArray(f.manaCostOneOf) || f.manaCostOneOf.length === 0) {
      issue(out, `${path}.manaCostOneOf`, 'manaCostOneOf lists at least one mana cost');
    } else {
      f.manaCostOneOf.forEach((cost, i) => {
        if (!Array.isArray(cost) || cost.length === 0) {
          issue(out, `${path}.manaCostOneOf[${i}]`, 'a mana cost has at least one symbol');
        } else {
          cost.forEach((symbol, j) => {
            if (!isValidManaSymbol(symbol)) {
              issue(out, `${path}.manaCostOneOf[${i}][${j}]`, `unknown mana symbol ${symbol}`);
            }
          });
        }
      });
    }
  }
  // D-111: power, toughness and mana value comparisons.
  for (const key of ['power', 'toughness', 'manaValue', 'colorCount'] as const) {
    const c = f[key];
    if (c === undefined) continue;
    if (!isOneOf(c.cmp, ['atLeast', 'atMost', 'equal'])) {
      issue(out, `${path}.${key}.cmp`, `unknown comparison ${JSON.stringify(c.cmp)}`);
    }
    if (typeof c.value !== 'number' || !Number.isInteger(c.value)) {
      issue(out, `${path}.${key}.value`, `${key} must be compared with a whole number`);
    } else if ((key === 'manaValue' || key === 'colorCount') && c.value < 0) {
      issue(
        out,
        `${path}.${key}.value`,
        `a ${key === 'manaValue' ? 'mana value' : 'number of colors'} is never negative`,
      );
    }
  }
  // D-261: "that shares a creature type with it" names the creature a "dies" trigger is about, which only the filter of a `revealUntil` in its effect reads.
  if (f.sharesCreatureTypeWith !== undefined) {
    if (
      !isOneOf(f.sharesCreatureTypeWith, ['triggerSubject', 'source', 'sacrificed', 'controlled'])
    ) {
      issue(
        out,
        `${path}.sharesCreatureTypeWith`,
        "sharesCreatureTypeWith is 'triggerSubject', 'source', 'sacrificed' or 'controlled'",
      );
    } else if (f.sharesCreatureTypeWith === 'sacrificed') {
      if (where.afterSacrifice !== true) {
        issue(
          out,
          `${path}.sharesCreatureTypeWith`,
          "sharesCreatureTypeWith 'sacrificed' is read in the filter of a revealUntil that follows a sacrifice (or the offer of one) in the same sequence",
        );
      }
    } else if (f.sharesCreatureTypeWith === 'triggerSubject' && sharesWith !== true) {
      issue(
        out,
        `${path}.sharesCreatureTypeWith`,
        'sharesCreatureTypeWith is read in the filter of a revealUntil in the effect of a "dies" trigger or of a lookAtTop in a trigger about a permanent, where that permanent is what the trigger is about',
      );
    }
  }
  if (f.noTypeSharedWithConvokers !== undefined && ownerScope?.owner === 'ability') {
    issue(
      out,
      `${path}.noTypeSharedWithConvokers`,
      'noTypeSharedWithConvokers reads the creatures that convoked a spell, in its effect',
    );
  }
  // CR 205.2a, 603.3d: "that shares a card type with it" names the spell a cast trigger is about.
  if (
    f.sharesCardTypeWith !== undefined &&
    f.sharesCardTypeWith !== 'triggerSubject' &&
    f.sharesCardTypeWith !== 'sacrificed' &&
    f.sharesCardTypeWith !== 'target' &&
    f.sharesCardTypeWith !== 'linkedExile'
  ) {
    issue(
      out,
      `${path}.sharesCardTypeWith`,
      "sharesCardTypeWith is 'triggerSubject', 'sacrificed', 'target' or 'linkedExile'",
    );
  } else if (f.sharesCardTypeWith === 'sacrificed' && where.afterSacrifice !== true) {
    issue(
      out,
      `${path}.sharesCardTypeWith`,
      "sharesCardTypeWith 'sacrificed' is read in the filter of a sacrifice that follows another sacrifice (or the offer of one) in the same sequence",
    );
  }
  if (f.sharesPermanentTypeWith !== undefined && f.sharesPermanentTypeWith !== 'triggerSubject') {
    issue(out, `${path}.sharesPermanentTypeWith`, "sharesPermanentTypeWith is 'triggerSubject'");
  }
  // CR 105.1 (Ringsight): "shares a color with a legendary creature you control": a filter of permanents on the battlefield, with no such filter of its own.
  if (f.sharesColorWith !== undefined) {
    const inner = f.sharesColorWith;
    if (
      typeof inner !== 'object' ||
      inner === null ||
      (inner.zone !== undefined && inner.zone !== 'battlefield') ||
      inner.sharesColorWith !== undefined
    ) {
      issue(
        out,
        `${path}.sharesColorWith`,
        'sharesColorWith is a filter of permanents on the battlefield without a sharesColorWith of its own',
      );
    } else {
      checkFilter(inner, `${path}.sharesColorWith`, out);
    }
  }
  const above = f.manaValueAbove as { kind?: string; factor?: unknown } | number | undefined;
  if (
    above !== undefined &&
    !(typeof above === 'number'
      ? Number.isSafeInteger(above) && above >= 0
      : above.kind === 'experienceCounters' && above.factor === undefined)
  ) {
    issue(
      out,
      `${path}.manaValueAbove`,
      'manaValueAbove is a whole number or the experience counters of the controller',
    );
  }
  if (f.manaValueExact === true && f.manaValueAtMost === undefined) {
    issue(out, `${path}.manaValueExact`, 'manaValueExact needs the manaValueAtMost it makes exact');
  }
  if (f.manaValueAtMost !== undefined && f.manaValueBelow !== undefined) {
    issue(out, `${path}.manaValueBelow`, 'a filter has one mana value limit');
  }
  // D-100: "of the chosen type" / "of the chosen color" are flags; the card must ask for the choice.
  for (const key of [
    'chosenType',
    'chosenColor',
    'notChosenType',
    'chosenPlaneswalkerType',
    'chosenCardType',
    'chosenName',
  ] as const) {
    if (f[key] !== undefined && f[key] !== true)
      issue(out, `${path}.${key}`, `${key} must be true`);
  }
  if (
    f.controllerChose !== undefined &&
    (typeof f.controllerChose !== 'string' || f.controllerChose === '')
  ) {
    issue(out, `${path}.controllerChose`, 'controllerChose is the name a player chose');
  }
  if (f.anyOf !== undefined) {
    if (!Array.isArray(f.anyOf) || f.anyOf.length === 0) {
      // An empty disjunction matches nothing, so a target slot that uses it could never be filled.
      issue(out, `${path}.anyOf`, 'anyOf must be a non-empty list when present');
      return;
    }
    f.anyOf.forEach((member, i) => {
      const p = `${path}.anyOf[${i}]`;
      checkFilter(member, p, out, undefined, sharesWith, {
        onStack: f.zone === 'stack' || f.stackKind !== undefined || where.onStack === true,
        ...(where.inTargets === true ? { inTargets: true } : {}),
        ...(where.sourceOk === true ? { sourceOk: true } : {}),
        ...(where.afterSacrifice === true ? { afterSacrifice: true } : {}),
      });
      // Where to look (CR 115.1, 601.2c) is the outer filter's business.
      // D-207: a member may say what kind of stack object it is when the outer filter, on the stack, does not ("triggered ability or colorless spell").
      if (member.zone !== undefined) {
        issue(out, `${p}.zone`, 'zone is set on the outer filter, not on an anyOf member');
      }
      if (member.stackKind !== undefined && (f.stackKind !== undefined || f.zone !== 'stack')) {
        issue(
          out,
          `${p}.stackKind`,
          "stackKind is set on the outer filter, or on the members of a filter whose zone is 'stack' and that has none",
        );
      }
    });
  }
}

/**
 * CR 107.3c, 202.3, 608.2h (Eldritch Evolution): the amounts a search reads as its mana value limit as it begins (`searchInstructions` works them out and the decision carries the number):
 * a sum, or the mana value of the creature the cost sacrificed.
 */
export function isSearchLimitAmount(a: unknown): boolean {
  const amount = a as { kind?: string; of?: { kind?: string } } | undefined;
  return (
    amount?.kind === 'sum' ||
    (amount?.kind === 'manaValueOf' && amount.of?.kind === 'sacrificedCost')
  );
}

/** Where a filter is read (D-437): on the stack (a member of a disjunction of the outer filter's spells), or as the object a spell targets. */
interface FilterWhere {
  readonly onStack?: boolean;
  readonly inTargets?: boolean;
  /** Issue 101 (CR 508.1): the filter of the creatures an `attackBatch` trigger counts, where "this creature" (`isSource`) is the permanent that has the ability. */
  readonly sourceOk?: boolean;
  /** CR 107.3a, 202.3: the filter of a target slot of a spell with an {X} in its text: "target creature with mana value X" reads the X announced (D2 group). */
  readonly xTarget?: boolean;
  /** CR 701.21a (Braids): the filter of a `sacrifice` choice that follows a sacrifice of the same resolution, so `sharesCardTypeWith: 'sacrificed'` has a permanent to read. */
  readonly afterSacrifice?: boolean;
  /** CR 208.1, 608.2c (Kamiz, Obscura Oculus): the filter of a `chooseObjects`, which reads `powerLessThan` as it runs. */
  readonly powerLessThanOk?: boolean;
  /** CR 208.1, 608.2c (Scourge of Fleets): the filter of an `each` selector, which reads `toughnessAtMost` as it selects. */
  readonly toughnessLimitOk?: boolean;
  /** CR 603.10a (Cass, Hand of Vengeance): what the trigger of the ability is about, for `attachedTo` `triggerSubject` in a choice of the effect. */
  readonly triggerSubject?: 'permanent' | 'stack';
  /** CR 107.3c, 202.3 (Eldritch Evolution): the filter of a `search`, which reads a `sum` as its `manaValueAtMost` as the search begins. */
  readonly searchLimitOk?: boolean;
  /** CR 202.3, 601.2h (Mockingbird): the `what` of an `entersAsCopy` of a permanent on the battlefield, which reads the mana spent on the spell the entering permanent came from. */
  readonly manaSpentLimitOk?: boolean;
}

/** The parts of a filter a host named by `attachedTo` may have (D-422): what layers 1, 4 and 5 give it, and its controller; nothing of layers 6 and 7, nothing of the game. */
const HOST_FILTER_KEYS: readonly string[] = [
  'types',
  'notTypes',
  'supertypes',
  'notSupertypes',
  'subtypes',
  'notSubtypes',
  'outlaw',
  'colors',
  'notColors',
  'colorless',
  'controller',
];

/** D-422: what an `attachedTo` filter names: the source, its host, or a permanent a plain filter describes. */
function checkAttachedTo(
  a: AttachedTo,
  path: string,
  out: Out,
  scope?: Pick<Scope, 'triggerSubject' | 'sacrificedCost'>,
): void {
  switch (a?.kind) {
    case 'source':
    case 'host':
      return;
    case 'sacrificedCost':
      // CR 113.7a (Zack Fair): read from the last-known information of what the cost of the ability that is resolving sacrificed.
      if (scope?.sacrificedCost !== true) {
        issue(
          out,
          path,
          "attachedTo 'sacrificedCost' needs an activated ability whose cost sacrifices a permanent, read as it resolves",
        );
      }
      return;
    case 'triggerSubject':
      // CR 113.7a, 603.10a (Cass, Hand of Vengeance): read from the last-known information of the permanent the trigger is about.
      if (scope?.triggerSubject !== 'permanent') {
        issue(
          out,
          path,
          "attachedTo 'triggerSubject' needs a triggered ability whose trigger is about a permanent",
        );
      }
      return;
    case 'matching': {
      const inner = a.filter;
      if (inner === undefined || inner === null || typeof inner !== 'object') {
        issue(out, `${path}.filter`, 'a matching host needs a filter');
        return;
      }
      checkFilter(inner, `${path}.filter`, out);
      for (const key of Object.keys(inner)) {
        if (!HOST_FILTER_KEYS.includes(key)) {
          issue(
            out,
            `${path}.filter.${key}`,
            'the permanent something is attached to is described by types, subtypes, colors, supertypes and its controller only',
          );
        }
      }
      if (
        inner.controller !== undefined &&
        inner.controller !== 'you' &&
        inner.controller !== 'opponent' &&
        inner.controller !== 'any'
      ) {
        issue(out, `${path}.filter.controller`, "the host's controller is you, opponent or any");
      }
      return;
    }
    default:
      issue(
        out,
        path,
        `attachedTo is source, host, matching, triggerSubject or sacrificedCost, not ${kindOf(a)}`,
      );
  }
}

/** True when the filter or any anyOf member satisfies `test`. */
/** True for a filter that reads the combat or the source's power, which `derive` cannot (D-120, D-131). */
export const readsCombatOrSource = (f: ObjectFilter): boolean =>
  readsCombatOrSourceBesidesCommander(f) ||
  f.commander !== undefined ||
  f.notCommander !== undefined;

/**
 * `readsCombatOrSource` without `basePowerOrToughnessIs` and `basePowerIs`: the count of a "+N/+N" static ability reads the base power and toughness of what it counts
 * (`derive-count.ts`), which is the one thing of this kind `derive` can match without a loop.
 */
export const readsCombatOrSourceBesidesBasePt = (f: ObjectFilter): boolean => {
  const { basePowerOrToughnessIs: _base, basePowerIs: _basePower, ...rest } = f;
  return readsCombatOrSource(rest);
};

/** `readsCombatOrSource` without the base power and toughness tests (`basePowerIs`, `baseToughnessIs`, `basePowerOrToughnessIs`), which `derive` reads for a permanent that entered (Bess, Soul Nourisher). */
export const readsCombatOrSourceBesidesBaseValues = (f: ObjectFilter): boolean => {
  const { basePowerIs: _p, baseToughnessIs: _t, basePowerOrToughnessIs: _o, ...rest } = f;
  return readsCombatOrSource(rest);
};

/** `readsCombatOrSource` without `named`: the name of a card is read from the card (CR 201.2), which a library holds as well as the battlefield (Mirror-Mad Phantasm: "until a card named ~ is revealed"). */
export const readsCombatOrSourceBesidesNamed = (f: ObjectFilter): boolean => {
  const { named: _named, ...rest } = f;
  return readsCombatOrSource(rest);
};

/** `readsCombatOrSource` without `commander`: what the quality of an equip ability may not read ("Equip commander" reads it, D-259). */
export const readsCombatOrSourceBesidesCommander = (f: ObjectFilter): boolean =>
  f.attacking !== undefined ||
  f.attackingYou !== undefined ||
  f.attackingOpponents !== undefined ||
  f.attackingChosenPlayer !== undefined ||
  f.attackingOrBlocking !== undefined ||
  f.blocking !== undefined ||
  f.blockingAttached !== undefined ||
  f.blockedBySource !== undefined ||
  f.unblocked !== undefined ||
  f.powerLessThanSource === true ||
  f.powerAtMostSource === true ||
  f.powerGreaterThanSource === true ||
  f.sharesColorWithTriggerMana === true ||
  f.powerAboveBase === true ||
  f.powerDiffersFromBase === true ||
  f.basePowerIs !== undefined ||
  f.baseToughnessIs !== undefined ||
  f.basePowerOrToughnessIs !== undefined ||
  f.basePowerOrToughnessAtMost !== undefined ||
  f.powerGreaterThan !== undefined ||
  f.powerLessThan !== undefined ||
  f.powerComparedToHandSize !== undefined ||
  f.sameNameAs !== undefined ||
  f.manaValueX !== undefined ||
  f.manaValueTriggerAmount !== undefined ||
  f.powerX !== undefined ||
  f.powerAtMostX !== undefined ||
  f.controllerDealtDamageBySource !== undefined ||
  f.controllerDealtCombatDamageByAtLeast !== undefined ||
  f.putFromBattlefieldThisTurn !== undefined ||
  f.putIntoGraveyardThisTurn !== undefined ||
  f.discardedOrFromLibraryThisTurn !== undefined ||
  f.putFromLibraryThisTurn !== undefined ||
  f.milledThisTurn !== undefined ||
  f.drawnThisTurn !== undefined ||
  f.enteredThisTurn !== undefined ||
  f.notEnteredThisTurn !== undefined ||
  f.dealtDamageThisTurn !== undefined ||
  f.dealtDamageBySourceThisTurn !== undefined ||
  f.dealtDamageThisTurnBy !== undefined ||
  f.turnedFaceUpThisTurn !== undefined ||
  f.attackedThisTurn !== undefined ||
  f.notAttackedThisTurn !== undefined ||
  f.dealtDamageToYouThisTurn !== undefined ||
  f.exiledWithSource !== undefined ||
  f.exiledThisWay !== undefined ||
  f.powerAtMostMoved !== undefined ||
  f.putWithSource !== undefined ||
  f.singleTarget !== undefined ||
  f.modified !== undefined ||
  f.goaded !== undefined ||
  f.suspected !== undefined ||
  f.goadedOrSuspected !== undefined ||
  f.named !== undefined ||
  f.differentNameFrom !== undefined ||
  f.notNamed !== undefined ||
  f.targetsObject !== undefined ||
  f.abilitySource !== undefined ||
  f.targetsOnlyPermanentOrPlayer !== undefined ||
  f.targetsPlayer !== undefined;

/**
 * True for a filter that names keywords (D-133): `derive` matches the subject of a static ability, and the objects a
 * count in a static ability counts, before the abilities are settled (layer 6 itself would depend on them, CR 613.8).
 */
export const readsKeywords = (f: ObjectFilter): boolean =>
  f.keywords !== undefined ||
  f.notKeywords !== undefined ||
  f.notLandwalks !== undefined ||
  f.noAbilities !== undefined ||
  f.noManaAbilities !== undefined ||
  f.hasManaAbility !== undefined ||
  f.hasTapAbility !== undefined;

/** `diceResultCount` counts the dice whose result is even, or exactly a die result from 1. */
/** A `countOf` that reads only the game as the effect runs: its filter has no target, no moved object, no trigger subject and no X (the shape `manaValueAtMost` takes, D-230). */
/**
 * D-230: the amounts the limit of `manaValueAtMost` or `manaValueBelow` may be (`manaValueLimitOf` reads them): one that reads no target and no earlier instruction. In Search of Greatness
 * (CR 202.3, 608.2h): "1 plus the greatest mana value among other permanents you control" is a sum of such amounts, and the greatest or total stat of a group that names only the game.
 */
function manaValueLimitOk(
  limit: unknown,
  limitKey: 'manaValueAtMost' | 'manaValueBelow',
  where?: FilterWhere,
): boolean {
  const a = limit as {
    kind?: string;
    stat?: string;
    of?: { kind?: string } | readonly unknown[];
    filter?: ObjectFilter;
  };
  const of = Array.isArray(a?.of) ? undefined : (a?.of as { kind?: string } | undefined);
  const countOfTargetControllerGraveyard =
    a?.kind === 'countOf' &&
    a.filter?.zone === 'graveyard' &&
    a.filter.owner?.kind === 'controllerOf' &&
    kindOf(a.filter.owner.of) === 'target';
  // CR 107.3c, 202.3, 608.2h (Eldritch Evolution): "mana value X or less, where X is 2 plus the sacrificed creature's mana value", in the filter of a search: a sum read as the search begins
  // (`checkSearch` checks its parts).
  if (limitKey === 'manaValueAtMost' && where?.searchLimitOk === true && isSearchLimitAmount(a)) {
    return true;
  }
  // CR 202.3, 601.2h (Mockingbird): "mana value less than or equal to the amount of mana spent to cast ~", in what a permanent entering may copy: the total mana spent on its spell.
  if (
    limitKey === 'manaValueAtMost' &&
    where?.manaSpentLimitOk === true &&
    a?.kind === 'manaSpent' &&
    Object.keys(a).length === 1
  ) {
    return true;
  }
  if (a?.kind === 'sum') {
    return (
      Array.isArray(a.of) &&
      a.of.length >= 2 &&
      a.of.every((part) => manaValueLimitOk(part, limitKey, where))
    );
  }
  // In Search of Greatness: "the greatest mana value among other permanents you control", a stat of a group read as the effect runs, the group naming nothing chosen or moved.
  if (
    a?.kind === 'aggregate' &&
    a.stat !== 'counters' &&
    (a as { chosen?: string }).chosen === undefined &&
    (a as { targets?: string }).targets === undefined &&
    countReadsOnlyTheGame(a)
  ) {
    return true;
  }
  return (
    typeof a === 'number' ||
    (a?.kind === 'powerOf' && of?.kind === 'this') ||
    // CR 208.1, 608.2h (Minn, Wily Illusionist): "with mana value less than or equal to that creature's power": the permanent the trigger is about, as it last was.
    (a?.kind === 'powerOf' && of?.kind === 'triggerSubject') ||
    a?.kind === 'triggerDamage' ||
    // CR 608.2h (Calamity of the Titans): "with mana value less than the revealed card's mana value" (`validateCard` checks the face lists the cost).
    (a?.kind === 'revealedCard' && a.stat === 'manaValue') ||
    // CR 107.3a: "a spell with mana value X or less from your hand" (castFree), the X announced for the spell that is resolving.
    a?.kind === 'x' ||
    // CR 603.3d: "with mana value less than or equal to that spell's mana value" (a cast trigger; `validateCard` checks the trigger).
    (a?.kind === 'manaValueOf' && of?.kind === 'triggerSubject') ||
    // CR 603.12, 202.3 (Jailbreak): "with equal or lesser mana value" than the permanent the effect before a reflexive ability moved (`reflexive.carriesMoved` checks it).
    (a?.kind === 'manaValueOf' && of?.kind === 'moved') ||
    a?.kind === 'lifeGainedThisTurn' ||
    a?.kind === 'controllerLifeLostThisTurn' ||
    // CR 119.3, 202.3 (Abaddon the Despoiler): "mana value X or less, where X is the total amount of life your opponents have lost this turn".
    a?.kind === 'opponentsLifeLostThisTurn' ||
    // CR 107.3m: "with mana value X or less" in the enters trigger of the permanent itself: the X of the spell it came from (`validateCard` checks the trigger and the cost).
    a?.kind === 'enteredX' ||
    // CR 122.1, 603.10a (Puca's Covenant): "with mana value less than or equal to the number of counters on that creature": the permanent the trigger is about, as it last was.
    (a?.kind === 'countersOn' && of?.kind === 'triggerSubject') ||
    // CR 122.1, 113.7a (Blast Zone): "with mana value equal to the number of charge counters on ~", the permanent with the ability as it is or as it last was.
    (a?.kind === 'countersOn' && of?.kind === 'this') ||
    // CR 122.1, 202.3 (Dimension X Pizzasaur): "with mana value less than or equal to the number of counters among permanents you control": the total of the counters of every kind on the
    // permanents a filter names, which names no target.
    (a?.kind === 'aggregate' &&
      a.stat === 'counters' &&
      (a as { how?: string }).how === 'total' &&
      (a as { chosen?: string }).chosen === undefined) ||
    // Arcane Endeavor (CR 706.3): "less than or equal to the other result", a result of the dice rolled earlier in the resolution (the castFree check reads the roll before it).
    (limitKey === 'manaValueAtMost' && (a?.kind === 'dieResult' || a?.kind === 'otherDieResult')) ||
    countOfTargetControllerGraveyard ||
    // CR 608.2h (Epistolary Librarian): "mana value X or less, where X is the number of attacking creatures": a count of the objects a filter names as the effect resolves, the
    // filter naming no target, no object an earlier instruction moved, no trigger subject and no X.
    (limitKey === 'manaValueAtMost' && a?.kind === 'countOf' && countReadsOnlyTheGame(a))
  );
}

function countReadsOnlyTheGame(amount: unknown): boolean {
  return !/"kind":"(target|moved|triggerSubject|x|thisWay|chosen)"/u.test(JSON.stringify(amount));
}

function diceMatchOk(m: unknown): boolean {
  if (typeof m !== 'object' || m === null) return false;
  const r = m as { even?: unknown; equals?: unknown };
  return r.even === true ? r.equals === undefined : isCount(r.equals) && r.equals >= 1;
}

export function filterSome(f: ObjectFilter, test: (f: ObjectFilter) => boolean): boolean {
  return test(f) || (Array.isArray(f.anyOf) && f.anyOf.some((m) => filterSome(m, test)));
}

// ---- Target declarations (CR 115)

/** Amount kinds that read an object or a target, which the number of targets of a slot (read before any is chosen) cannot. */
const READS_NO_OBJECT: ReadonlySet<string> = new Set([
  'x',
  'enteredX',
  'monstrousX',
  'turnedUpX',
  'lifePaidAsEntered',
  'powerOf',
  'basePowerOf',
  'manaValueOf',
  'toughnessOf',
  'countersOn',
  'thisWay',
  'triggerDamage',
  'triggerTargetCount',
  'triggerSpellX',
  'triggerCycleX',
  'triggerAttackerCount',
  'blockersOfTriggerSubject',
  'triggerDamagedPlayerCount',
  'cardTypesAmongTriggerCards',
  'diedBatchTotalPower',
  'dieResult',
  'otherDieResult',
  'votesFor',
  'exiledStillThere',
  'cardsStillExiled',
  'shortfall',
  'lifeLostThisWay',
]);

/**
 * The ids of the slots that name a spell or ability on the stack (the filter's zone is 'stack' or it has a stackKind): a condition on resolution may ask what such a target
 * targets (Emissary of Grudges, CR 115.1, 608.2b), which a permanent does not have.
 */
export function stackTargetIds(specs: readonly TargetSpec[] | undefined): ReadonlySet<string> {
  const ids = new Set<string>();
  for (const spec of specs ?? []) {
    if (
      spec?.what?.kind === 'object' &&
      (spec.what.filter?.zone === 'stack' || spec.what.filter?.stackKind !== undefined)
    ) {
      ids.add(spec.id);
    }
  }
  return ids;
}

/** The ids of the target slots that name a permanent on the battlefield (CR 108.4: only a permanent has a controller; a card in a graveyard has none). */
export function battlefieldTargetIds(
  specs: readonly TargetSpec[] | undefined,
): ReadonlySet<string> {
  const ids = new Set<string>();
  for (const spec of specs ?? []) {
    if (spec?.what?.kind === 'object' && spec.what.filter?.zone === 'battlefield') ids.add(spec.id);
  }
  return ids;
}

/** Validates a list of target specs and returns the ids they declare. */
export function declareTargets(
  specs: readonly TargetSpec[] | undefined,
  path: string,
  out: Out,
  /** D-145: only the targets of a spell's own text, an activated ability or a triggered ability, a reflexive one included (not a mode), can divide something among them (CR 601.2d). */
  /** `'paid'` (Numa, Joraga Chieftain): the reflexive ability of a `payAnyAmount`, whose division may also be of the number paid (`triggerDamage`, "distribute X +1/+1 counters ..." after "pay {X}{X}"). `'moved'` (Yannik): the reflexive ability that carries what the effect before it moved (`carriesMovedFrom`), whose division may also be of the power of the object moved (`powerOf` `movedFrom`). */
  divideAllowed: boolean | 'paid' | 'moved' = false,
  /** D-187: only the targets of a reflexive ability after a sacrifice can be "up to that many" (CR 603.12); `'discarded'`: after a discard, in a reflexive ability that counts the cards discarded (`ifThisWay`). */
  thatManyAllowed: boolean | 'discarded' = false,
  /** D-270: only the slot of a triggered ability can name objects of two zones (the one place the engine reads it). */
  crossZoneAllowed = false,
  /** D-386: only the targets of a spell's own text can take as many targets as the X announced (CR 601.2b, 601.2c). */
  /** `'slot'` (issue 345): only a slot of as many targets as the X announced (an activated ability whose cost has an X); `true` is a spell's own text, which also lets a division and a filter read X. */
  countXAllowed: boolean | 'slot' = false,
  /** D-513: only the targets of a triggered ability whose event carries a number (a scry, the X of a cycling cost) can take up to as many targets as it (CR 603.3d). */
  triggerAmountAllowed = false,
  /** Only the targets of a triggered ability (as it triggers, CR 603.3d) or of an activated ability (as it is activated, CR 602.2b) can take up to as many targets as an amount read then. */
  upToAmountAllowed = false,
  /** CR 107.3a, 602.2b: the targets of an activated ability whose cost has an {X} can name "mana value X": the X is announced before the targets are chosen. */
  xFilterAllowed = false,
  /** CR 107.3m (Blitzball Stadium: "When this artifact enters, support X"): the enters trigger of the permanent itself can take up to as many targets as the X of the spell it came from. */
  upToEntersX = false,
  /** CR 701.37c (Death Kiss: "When this creature becomes monstrous, goad up to X target creatures"): the becomes monstrous trigger of the permanent itself can take up to as many targets as the X of its monstrosity. */
  upToMonstrousX = false,
  /** Bladegriff Prototype (CR 603.3d): only the one target slot of a triggered ability with no modes whose event is about a player can be chosen by that player. */
  chosenByAllowed = false,
  /** Explosion of Riches (CR 115.1, 603.3d): only the one player slot of a reflexive ability can be filled at random as the ability goes on the stack; `'object'` (Power Pack): the one object slot of a triggered ability with no modes; `'triggered'` (Knight Rampager): that object slot, or the one "target opponent" slot. */
  randomAllowed: boolean | 'object' | 'triggered' = false,
  /** Karplusan Minotaur (CR 603.3d): the one target slot of a triggered ability with no modes can be chosen by an opponent of the controller. */
  chosenByOpponentAllowed = false,
  /** Mogg Assassin (CR 602.2b): only the slot of an activated ability can be chosen by the controller of an earlier slot's target. */
  controllerChoiceAllowed = false,
): Map<string, TargetKind> {
  const declared = new Map<string, TargetKind>();
  if (specs === undefined) return declared;
  specs.forEach((spec, i) => {
    const p = `${path}[${i}]`;
    if (spec.random !== undefined) {
      if (
        spec.random !== true ||
        !randomAllowed ||
        specs.length !== 1 ||
        (randomAllowed === 'object'
          ? spec.what?.kind !== 'object'
          : randomAllowed === 'triggered'
            ? spec.what?.kind !== 'object' &&
              (spec.what?.kind !== 'player' || spec.what.filter !== 'opponent')
            : spec.what?.kind !== 'player' || spec.what.filter !== 'opponent') ||
        spec.min !== undefined ||
        spec.max !== undefined ||
        spec.chosenBy !== undefined
      ) {
        issue(
          out,
          `${p}.random`,
          'random is true, for the one "target opponent" slot of a reflexive ability or the one object slot of a triggered ability, with no min or max',
        );
      }
    }
    if (spec.chosenBy !== undefined) {
      if (
        (spec.chosenBy !== 'triggerPlayer' && spec.chosenBy !== 'opponent') ||
        (spec.chosenBy === 'triggerPlayer' &&
          (!chosenByAllowed || (spec.what?.kind !== 'object' && spec.what?.kind !== 'player'))) ||
        (spec.chosenBy === 'opponent' && !chosenByOpponentAllowed) ||
        specs.length !== 1
      ) {
        issue(
          out,
          `${p}.chosenBy`,
          'chosenBy is "triggerPlayer", for the one object or player target of a triggered ability with no modes whose event is about a player, or "opponent", for the one target of a triggered ability with no modes',
        );
      }
    }
    if (typeof spec.id !== 'string' || spec.id === '') {
      issue(out, `${p}.id`, 'target id must be a non-empty string');
    } else if (declared.has(spec.id)) {
      issue(out, `${p}.id`, `duplicate target id "${spec.id}"`);
    }
    const what = spec.what;
    switch (what?.kind) {
      case 'object':
        checkFilter(
          what.filter,
          `${p}.what.filter`,
          out,
          undefined,
          undefined,
          countXAllowed === true || xFilterAllowed ? { xTarget: true } : {},
        );
        if (
          what.filter.manaValueAtMost !== undefined &&
          typeof what.filter.manaValueAtMost === 'object' &&
          what.filter.manaValueAtMost.kind === 'countOf' &&
          what.filter.manaValueAtMost.filter.owner !== undefined
        ) {
          const owner = what.filter.manaValueAtMost.filter.owner;
          if (
            owner.kind !== 'controllerOf' ||
            owner.of.kind !== 'target' ||
            owner.of.id !== spec.id
          ) {
            issue(
              out,
              `${p}.what.filter.manaValueAtMost`,
              'the graveyard count must use the controller of this target',
            );
          }
        }
        break;
      case 'player':
        if (
          !isOneOf(what.filter, [
            'any',
            'opponent',
            'opponentWhoseTurn',
            'otherThanTriggerPlayer',
            'otherThanSourceOwner',
            'opponentOfTriggerPlayer',
          ])
        ) {
          issue(out, `${p}.what.filter`, `unknown player filter ${JSON.stringify(what.filter)}`);
        }
        // Oath of Druids (CR 115.1, 102.2): both read the player the trigger's event is about, who must exist.
        if (what.filter === 'opponentOfTriggerPlayer' && !chosenByAllowed) {
          issue(
            out,
            `${p}.what.filter`,
            'opponentOfTriggerPlayer needs a triggered ability with no modes whose event is about a player',
          );
        }
        if (
          what.moreThanTriggerPlayer !== undefined &&
          (what.filter !== 'opponentOfTriggerPlayer' ||
            !isOneOf(what.moreThanTriggerPlayer, PLAYER_STATS))
        ) {
          issue(
            out,
            `${p}.what.moreThanTriggerPlayer`,
            'moreThanTriggerPlayer is a player stat, with the filter opponentOfTriggerPlayer',
          );
        }
        break;
      case 'anyTarget':
        if (what.other !== undefined && what.other !== true) {
          issue(out, `${p}.what.other`, 'other must be true when present');
        }
        // Wrathful Raptors (CR 115.1): "any target that isn't a Dinosaur": a filter of permanents with no zone, controller or owner.
        if (what.excluding !== undefined) {
          checkFilter(what.excluding, `${p}.what.excluding`, out);
          if (
            filterSome(
              what.excluding,
              (f) => f.zone !== undefined || f.controller !== undefined || f.owner !== undefined,
            )
          ) {
            issue(
              out,
              `${p}.what.excluding`,
              'the excluded permanents have no zone, controller or owner',
            );
          }
        }
        break;
      case 'playerOrObject': {
        // D-200: "target player or planeswalker": a player, or a planeswalker or battle (nothing else). Mutated Cultist (issue 115, CR 115.1): "target permanent or opponent": a player,
        // or any permanent, an empty filter.
        if (!isOneOf(what.player, ['any', 'opponent'])) {
          issue(out, `${p}.what.player`, `unknown player filter ${JSON.stringify(what.player)}`);
        }
        checkFilter(what.filter, `${p}.what.filter`, out);
        // All Will Be One: "target opponent, creature an opponent controls, or planeswalker an opponent controls": `anyOf` the two types, controlled by an opponent.
        const theirs =
          what.filter?.controller === 'opponent' &&
          JSON.stringify(what.filter.anyOf) ===
            '[{"types":["creature"]},{"types":["planeswalker"]}]' &&
          Object.keys(what.filter).length === 2;
        const anyPermanent =
          typeof what.filter === 'object' &&
          what.filter !== null &&
          Object.keys(what.filter).length === 0;
        if (
          !anyPermanent &&
          !theirs &&
          (!Array.isArray(what.filter?.types) ||
            what.filter.types.length === 0 ||
            what.filter.types.some((t) => t !== 'planeswalker' && t !== 'battle') ||
            what.filter.anyOf !== undefined)
        ) {
          issue(
            out,
            `${p}.what.filter.types`,
            'a target "player or ..." names planeswalkers, battles or both, any permanent (an empty filter), or an opponent\'s creatures and planeswalkers, and nothing else',
          );
        }
        break;
      }
      case 'permanentOrSuspendedCard':
        break;
      case 'objectOrGraveyardCard': {
        // D-270 (CR 115.1, 115.2): "target creatures from the battlefield and/or creature cards from graveyards": a permanent or a card of any graveyard.
        if (!crossZoneAllowed) {
          issue(
            out,
            `${p}.what`,
            'a target of two zones (the battlefield and graveyards) is read only in a triggered ability of a permanent',
          );
        }
        checkFilter(what.filter, `${p}.what.filter`, out);
        checkFilter(what.card, `${p}.what.card`, out);
        if (
          filterSome(
            what.filter,
            (f) =>
              (f.zone !== undefined && f.zone !== 'battlefield') ||
              f.stackKind !== undefined ||
              f.owner !== undefined,
          )
        ) {
          issue(
            out,
            `${p}.what.filter`,
            'the permanent half is on the battlefield: no other zone, owner or stackKind',
          );
        }
        if (
          what.card?.zone !== 'graveyard' ||
          what.card.other !== undefined ||
          what.card.controller !== undefined ||
          what.card.owner !== undefined ||
          what.card.stackKind !== undefined ||
          (what.card.anyOf?.some(
            (f) =>
              f.zone !== undefined ||
              f.other !== undefined ||
              f.controller !== undefined ||
              f.owner !== undefined,
          ) ??
            false)
        ) {
          issue(
            out,
            `${p}.what.card`,
            'the card half is a card of any graveyard: zone "graveyard" and no other, controller, owner or stackKind',
          );
        }
        if (
          spec.onePerOpponent !== undefined ||
          spec.divide !== undefined ||
          spec.upToThatMany !== undefined ||
          spec.anyNumber !== undefined
        ) {
          issue(
            out,
            p,
            'a target of two zones takes a count (min and max), not onePerOpponent, divide, upToThatMany or anyNumber',
          );
        }
        break;
      }
      case 'objectOrSpell':
        // CR 115.1 (issue 81, Fatehold Charm): "target spell or creature": a permanent the filter matches or a spell the spell filter matches.
        checkFilter(what.filter, `${p}.what.filter`, out);
        checkFilter(what.spell, `${p}.what.spell`, out);
        if (
          filterSome(
            what.filter,
            (f) =>
              (f.zone !== undefined && f.zone !== 'battlefield') ||
              f.stackKind !== undefined ||
              f.owner !== undefined,
          )
        ) {
          issue(
            out,
            `${p}.what.filter`,
            'the permanent half is on the battlefield: no other zone, owner or stackKind',
          );
        }
        if (
          what.spell?.stackKind !== 'spell' ||
          (what.spell.zone !== undefined && what.spell.zone !== 'stack') ||
          what.spell.owner !== undefined
        ) {
          issue(
            out,
            `${p}.what.spell`,
            'the spell half is a spell on the stack: stackKind "spell", no zone or owner',
          );
        }
        // CR 115.1, 404.1 (Endless Detour): "or card in a graveyard": the card half is a card of any graveyard.
        if (what.card !== undefined) {
          checkFilter(what.card, `${p}.what.card`, out);
          if (
            what.card.zone !== 'graveyard' ||
            what.card.other !== undefined ||
            what.card.controller !== undefined ||
            what.card.owner !== undefined ||
            what.card.stackKind !== undefined
          ) {
            issue(
              out,
              `${p}.what.card`,
              'the card half is a card of any graveyard: zone "graveyard" and no other, controller, owner or stackKind',
            );
          }
        }
        if (
          spec.onePerOpponent !== undefined ||
          spec.divide !== undefined ||
          spec.upToThatMany !== undefined ||
          spec.anyNumber !== undefined
        ) {
          issue(
            out,
            p,
            'a target of a permanent or a spell takes one target, not onePerOpponent, divide, upToThatMany or anyNumber',
          );
        }
        break;
      default:
        issue(out, `${p}.what`, `unknown target kind ${kindOf(what)}`);
    }
    if (spec.ifGiftPromised !== undefined && typeof spec.ifGiftPromised !== 'boolean') {
      issue(out, `${p}.ifGiftPromised`, 'ifGiftPromised must be boolean when present');
    }
    // D-181, CR 702.33g, 601.2c: a slot chosen only if the spell was kicked, or only if it was not.
    // Issue 244, CR 601.2c: a slot chosen only if the spell was cast during its controller's main phase.
    if (spec.ifCastInOwnMain !== undefined && spec.ifCastInOwnMain !== true) {
      issue(out, `${p}.ifCastInOwnMain`, 'ifCastInOwnMain must be true when present');
    }
    for (const key of ['ifKicked', 'unlessKicked'] as const) {
      if (spec[key] !== undefined && spec[key] !== true) {
        issue(out, `${p}.${key}`, `${key} must be true when present`);
      }
    }
    if (spec.ifKicked === true && spec.unlessKicked === true) {
      issue(
        out,
        p,
        'a slot is chosen only if the spell was kicked or only if it was not, not both',
      );
    }
    if (spec.upToThatMany !== undefined) {
      // D-187, CR 603.12: "up to that many target creatures" after "you may sacrifice one or more ...".
      if (spec.upToThatMany !== true && spec.upToThatMany !== 'discarded') {
        issue(out, `${p}.upToThatMany`, "upToThatMany must be true or 'discarded' when present");
      } else if (spec.upToThatMany === 'discarded' && thatManyAllowed !== 'discarded') {
        issue(
          out,
          `${p}.upToThatMany`,
          'only a slot of a reflexive ability that counts the cards discarded (ifThisWay discarded) takes up to as many targets as were discarded',
        );
      } else if (spec.upToThatMany === true && thatManyAllowed !== true) {
        issue(
          out,
          `${p}.upToThatMany`,
          'only a slot of a reflexive ability after a sacrifice takes up to as many targets as were sacrificed',
        );
      } else if (spec.min !== undefined || spec.max !== undefined || spec.divide !== undefined) {
        issue(out, p, 'up to that many targets has no min, max or divide');
      } else if (spec.onePerOpponent !== undefined) {
        issue(out, p, 'up to that many targets is not one for each opponent');
      }
    }
    if (spec.upToTriggerAmount !== undefined) {
      // D-513, CR 603.3d, 701.22: "tap up to X target nonland permanents, where X is the number of cards looked at while scrying this way".
      if (spec.upToTriggerAmount !== true) {
        issue(out, `${p}.upToTriggerAmount`, 'upToTriggerAmount must be true when present');
      } else if (!triggerAmountAllowed) {
        issue(
          out,
          `${p}.upToTriggerAmount`,
          'only a slot of a triggered ability whose event carries a number (whenever you scry, when you cycle this card, whenever this deals combat damage to a player) takes up to as many targets as that number',
        );
      } else if (
        spec.min !== undefined ||
        spec.max !== undefined ||
        spec.divide !== undefined ||
        spec.onePerOpponent !== undefined ||
        spec.upToThatMany !== undefined ||
        spec.anyNumber !== undefined ||
        spec.countX !== undefined
      ) {
        issue(out, p, 'up to as many targets as the trigger says has no min, max or other count');
      }
    }
    if (spec.upToAmount !== undefined) {
      // CR 107.3c, 603.3d: "up to X target Zombie cards ..., where X is the number of opponents you have".
      if (!upToAmountAllowed) {
        issue(
          out,
          `${p}.upToAmount`,
          'only a slot of a triggered or activated ability takes up to as many targets as an amount read as it triggers or is activated',
        );
      } else if (
        spec.min !== undefined ||
        spec.max !== undefined ||
        spec.divide !== undefined ||
        spec.onePerOpponent !== undefined ||
        spec.upToThatMany !== undefined ||
        spec.upToTriggerAmount !== undefined ||
        spec.anyNumber !== undefined ||
        spec.countX !== undefined
      ) {
        issue(out, p, 'up to as many targets as an amount has no min, max or other count');
      } else {
        checkAmount(
          spec.upToAmount,
          `${p}.upToAmount`,
          upToEntersX
            ? { ...NO_SCOPE, entersX: true }
            : upToMonstrousX
              ? { ...NO_SCOPE, monstrousX: true }
              : NO_SCOPE,
          out,
        );
        if (
          typeof spec.upToAmount === 'object' &&
          READS_NO_OBJECT.has(spec.upToAmount.kind) &&
          !(upToEntersX && spec.upToAmount.kind === 'enteredX') &&
          !(upToMonstrousX && spec.upToAmount.kind === 'monstrousX') &&
          // CR 602.2b, 113.7a (Vile Requiem): the counters on the source, read as the ability is activated, before its costs are paid.
          !(spec.upToAmount.kind === 'countersOn' && spec.upToAmount.of.kind === 'this')
        ) {
          issue(out, `${p}.upToAmount`, 'the number of targets reads the game, not an object');
        }
      }
    }
    if (spec.countX !== undefined) {
      // D-386, CR 107.3a, 601.2b, 601.2c: "X target creature cards": exactly as many targets as the X announced for the spell.
      if (spec.countX !== true) {
        issue(out, `${p}.countX`, 'countX must be true when present');
      } else if (!countXAllowed) {
        issue(
          out,
          `${p}.countX`,
          "only a slot of a spell's own text or of a mode of a spell with an X (not an ability) takes as many targets as the X announced",
        );
      } else if (
        (spec.min !== undefined && spec.min !== 0) ||
        spec.max !== undefined ||
        spec.divide !== undefined ||
        spec.onePerOpponent !== undefined ||
        spec.upToThatMany !== undefined ||
        spec.upToTriggerAmount !== undefined ||
        spec.anyNumber !== undefined ||
        spec.ifKicked !== undefined ||
        spec.unlessKicked !== undefined ||
        spec.ifGiftPromised !== undefined
      ) {
        issue(
          out,
          p,
          'X targets have no min, max, divide, onePerOpponent, upToThatMany, anyNumber or kicker or gift condition',
        );
      } else if (what?.kind !== 'object' && what?.kind !== 'anyTarget') {
        // Crackle with Power and Meteor Blast (CR 115.1, 601.2c): "each of up to X targets" (`min` 0) and "each of X targets" (no `min`) may be any target, a player too.
        issue(out, `${p}.what`, 'X targets are objects or any target, not another kind');
      }
    }
    if (spec.countKicks !== undefined) {
      // Comet Storm, CR 702.33c, 601.2b, 601.2c: one target and one more for each time the spell was kicked. Whether the face can be kicked more than once, and that the slot is of
      // the spell's own text (not an ability or a mode), is checked with the face (`checkCastFace`).
      if (spec.countKicks !== true) {
        issue(out, `${p}.countKicks`, 'countKicks must be true when present');
      } else if (
        spec.min !== undefined ||
        spec.max !== undefined ||
        spec.divide !== undefined ||
        spec.onePerOpponent !== undefined ||
        spec.upToThatMany !== undefined ||
        spec.upToTriggerAmount !== undefined ||
        spec.upToAmount !== undefined ||
        spec.anyNumber !== undefined ||
        spec.countX !== undefined ||
        spec.ifKicked !== undefined ||
        spec.unlessKicked !== undefined ||
        spec.ifGiftPromised !== undefined
      ) {
        issue(
          out,
          p,
          'targets counted by the kicks have no min, max, divide, onePerOpponent, upToThatMany, anyNumber, countX or kicker or gift condition',
        );
      }
    }
    if (spec.anyNumber !== undefined) {
      // CR 115.1 (D-234): "any number of target ...": none at least, every legal target at most.
      if (spec.anyNumber !== true) {
        issue(out, `${p}.anyNumber`, 'anyNumber must be true when present');
      } else if (
        spec.min !== undefined ||
        spec.max !== undefined ||
        spec.divide !== undefined ||
        spec.onePerOpponent !== undefined ||
        spec.upToThatMany !== undefined ||
        spec.upToTriggerAmount !== undefined
      ) {
        issue(
          out,
          p,
          'any number of targets has no min, max, divide, onePerOpponent or upToThatMany',
        );
      }
    }
    if (spec.min !== undefined && !isCount(spec.min)) {
      issue(out, `${p}.min`, 'min must be a non-negative integer');
    }
    if (spec.max !== undefined && (!isCount(spec.max) || spec.max < 1)) {
      issue(out, `${p}.max`, 'max must be a positive integer');
    }
    if (isCount(spec.min) && isCount(spec.max) && spec.min > spec.max) {
      issue(out, p, `min ${spec.min} is greater than max ${spec.max}`);
    }
    if (spec.onePerOpponent !== undefined) {
      // D-149: "for each opponent, up to one target ... that player controls".
      if (spec.onePerOpponent !== true) {
        issue(out, `${p}.onePerOpponent`, 'onePerOpponent must be true when present');
      }
      if (
        what?.kind !== 'object' ||
        !filterSome(what.filter, (f) => f.controller === 'opponent') ||
        (what.filter.anyOf !== undefined && what.filter.controller !== 'opponent')
      ) {
        issue(
          out,
          `${p}.what`,
          'a slot with one target for each opponent names permanents that opponent controls (controller "opponent" on the filter)',
        );
      }
      if (spec.divide !== undefined) {
        issue(
          out,
          `${p}.onePerOpponent`,
          'a slot cannot divide and take one target for each opponent',
        );
      }
      if (isCount(spec.min) && spec.min > 0) {
        issue(out, `${p}.min`, '"up to one for each opponent" has no minimum');
      }
    }
    if (spec.opponentsWithPoisonAtLeast !== undefined) {
      // CR 122.1 (Geth's Summons): only the opponents with at least this many poison counters as the targets are chosen.
      if (spec.onePerOpponent !== true) {
        issue(out, `${p}.opponentsWithPoisonAtLeast`, 'it goes with onePerOpponent');
      }
      if (
        !Number.isInteger(spec.opponentsWithPoisonAtLeast) ||
        spec.opponentsWithPoisonAtLeast < 1
      ) {
        issue(
          out,
          `${p}.opponentsWithPoisonAtLeast`,
          'opponentsWithPoisonAtLeast is a whole number of 1 or more',
        );
      }
    }
    if (spec.totalPowerAtMost !== undefined) {
      // Reunion of the House (CR 115.1, 208.1): "any number of target creature cards with total power 10 or less".
      if (!Number.isInteger(spec.totalPowerAtMost) || spec.totalPowerAtMost < 0) {
        issue(out, `${p}.totalPowerAtMost`, 'totalPowerAtMost must be a whole number, 0 or more');
      }
      if (what?.kind !== 'object') {
        issue(out, `${p}.what`, 'a total power limit is for objects (cards or permanents)');
      }
      if (
        spec.anyNumber !== true ||
        spec.divide !== undefined ||
        spec.countX !== undefined ||
        spec.onePerOpponent !== undefined ||
        spec.differentControllers !== undefined ||
        spec.totalManaValueAtMost !== undefined ||
        spec.upToThatMany !== undefined
      ) {
        issue(
          out,
          `${p}.totalPowerAtMost`,
          'a total power limit goes with any number of targets, and not with divide, countX, onePerOpponent, differentControllers or upToThatMany',
        );
      }
    }
    if (spec.totalManaValueAtMost !== undefined) {
      // Rampaging Yao Guai (CR 115.1, 202.3): "any number of target artifacts and/or enchantments with total mana value X or less".
      const limit = spec.totalManaValueAtMost as { kind?: string } | number;
      if (typeof limit === 'number') {
        if (!Number.isInteger(limit) || limit < 0) {
          issue(
            out,
            `${p}.totalManaValueAtMost`,
            'totalManaValueAtMost must be a whole number, 0 or more',
          );
        }
      } else if (limit?.kind === 'enteredX') {
        // CR 107.3m: the X of the spell the permanent came from, in its own enters trigger.
        if (!upToEntersX) {
          issue(
            out,
            `${p}.totalManaValueAtMost`,
            "'enteredX' needs a triggered ability whose trigger is this permanent entering the battlefield",
          );
        }
      } else if (limit?.kind === 'x') {
        // CR 107.3a: the X announced for the spell or the ability (checked with the face).
        if (countXAllowed !== true && !xFilterAllowed) {
          issue(
            out,
            `${p}.totalManaValueAtMost`,
            'the X of the limit is read only by a spell or an activated ability that announces an X',
          );
        }
      } else {
        issue(
          out,
          `${p}.totalManaValueAtMost`,
          'the limit is a whole number, the X of the spell or ability or the X of the spell this permanent came from',
        );
      }
      if (what?.kind !== 'object') {
        issue(out, `${p}.what`, 'a total mana value limit is for objects (cards or permanents)');
      }
      // The War in Heaven (CR 115.1, 202.3): "up to three target creature cards with total mana value 8 or less" is a slot of 0 to 3 targets.
      const upToN = spec.min === 0 && spec.max !== undefined && spec.max >= 1;
      if (
        (spec.anyNumber !== true && !upToN) ||
        spec.divide !== undefined ||
        spec.countX !== undefined ||
        spec.onePerOpponent !== undefined ||
        spec.differentControllers !== undefined ||
        spec.totalPowerAtMost !== undefined ||
        spec.upToThatMany !== undefined
      ) {
        issue(
          out,
          `${p}.totalManaValueAtMost`,
          'a total mana value limit goes with any number of targets or up to a number of them, and not with divide, countX, onePerOpponent, differentControllers, totalPowerAtMost or upToThatMany',
        );
      }
    }
    if (spec.shareCreatureType !== undefined) {
      // Secret Tunnel (CR 115.1, 601.2c, 205.3m): "two target creatures you control that share a creature type": two or more objects, a fixed number or any number of them.
      if (spec.shareCreatureType !== true) {
        issue(out, `${p}.shareCreatureType`, 'shareCreatureType must be true when present');
      }
      if (what?.kind !== 'object') {
        issue(out, `${p}.what`, 'targets that share a creature type are objects, not players');
      }
      if (
        (spec.anyNumber !== true && (spec.min ?? 1) < 2) ||
        spec.divide !== undefined ||
        spec.countX !== undefined ||
        spec.onePerOpponent !== undefined ||
        spec.differentControllers !== undefined ||
        spec.upToThatMany !== undefined ||
        spec.equalToughness !== undefined
      ) {
        issue(
          out,
          `${p}.shareCreatureType`,
          'a slot of targets that share a creature type takes two or more targets (or any number), and not divide, countX, onePerOpponent, differentControllers, upToThatMany or equalToughness',
        );
      }
    }
    if (spec.equalToughness !== undefined) {
      // V.A.T.S. (CR 115.1, 601.2c, 608.2b): "any number of target creatures with equal toughness".
      if (spec.equalToughness !== true) {
        issue(out, `${p}.equalToughness`, 'equalToughness must be true when present');
      }
      if (what?.kind !== 'object') {
        issue(
          out,
          `${p}.what`,
          'a slot of equal toughness names objects (permanents), not players',
        );
      }
      if (
        spec.anyNumber !== true ||
        spec.divide !== undefined ||
        spec.countX !== undefined ||
        spec.onePerOpponent !== undefined ||
        spec.differentControllers !== undefined ||
        spec.totalPowerAtMost !== undefined ||
        spec.upToThatMany !== undefined
      ) {
        issue(
          out,
          `${p}.equalToughness`,
          'equal toughness goes with any number of targets, and not with divide, countX, onePerOpponent, differentControllers, totalPowerAtMost or upToThatMany',
        );
      }
    }
    // Agadeem's Awakening (CR 115.1, 601.2c, 202.3): a rule of the whole choice, of a slot of any number of objects with no other such rule.
    if (
      spec.differentManaValues !== undefined &&
      (spec.differentManaValues !== true ||
        spec.anyNumber !== true ||
        what?.kind !== 'object' ||
        spec.differentControllers !== undefined ||
        spec.onePerOpponent !== undefined ||
        spec.totalPowerAtMost !== undefined ||
        spec.totalManaValueAtMost !== undefined ||
        spec.equalToughness !== undefined ||
        spec.shareCreatureType !== undefined ||
        spec.divide !== undefined)
    ) {
      issue(
        out,
        `${p}.differentManaValues`,
        'different mana values go with any number of objects and no other rule on the choice',
      );
    }
    if (spec.differentControllers !== undefined) {
      // Hylda group 3 (CR 115.1, 601.2c): "any number of target tapped creatures with different controllers".
      if (spec.differentControllers !== true) {
        issue(out, `${p}.differentControllers`, 'differentControllers must be true when present');
      }
      if (what?.kind !== 'object') {
        issue(
          out,
          `${p}.what`,
          'a slot of targets with different controllers names objects (permanents), not players',
        );
      } else if (
        (what.filter.zone ?? 'battlefield') !== 'battlefield' &&
        // Issue 102 (Afterlife from the Loam): "For each player, choose up to one target creature card in that player's graveyard": cards of graveyards, one for each owner.
        what.filter.zone !== 'graveyard'
      ) {
        issue(
          out,
          `${p}.what`,
          'targets with different controllers are permanents on the battlefield, or cards in graveyards (one for each owner)',
        );
      }
      if (
        spec.onePerOpponent !== undefined ||
        spec.divide !== undefined ||
        spec.countX !== undefined ||
        spec.upToThatMany !== undefined
      ) {
        issue(
          out,
          p,
          'targets with different controllers have no onePerOpponent, divide, countX or upToThatMany',
        );
      }
    }
    if (spec.singleGraveyard !== undefined) {
      // CR 115.1, 404.1 (Waste Management): "up to two target cards from a single graveyard".
      if (spec.singleGraveyard !== true) {
        issue(out, `${p}.singleGraveyard`, 'singleGraveyard must be true when present');
      }
      if (what?.kind !== 'object' || what.filter.zone !== 'graveyard') {
        issue(out, `${p}.what`, 'targets from a single graveyard are cards in graveyards');
      }
      if (
        spec.onePerOpponent !== undefined ||
        spec.differentControllers !== undefined ||
        spec.ownedByTarget !== undefined ||
        spec.divide !== undefined ||
        spec.countX !== undefined ||
        spec.totalPowerAtMost !== undefined
      ) {
        issue(
          out,
          p,
          'targets from a single graveyard have no onePerOpponent, differentControllers, ownedByTarget, divide, countX or totalPowerAtMost',
        );
      }
    }
    if (spec.everyController !== undefined) {
      // CR 115.1, 601.2c (Guff Rewrites History): "for each player, choose target ... that player controls".
      if (spec.everyController !== true) {
        issue(out, `${p}.everyController`, 'everyController must be true when present');
      }
      if (
        (spec.differentControllers !== true || spec.anyNumber !== true) &&
        spec.onePerOpponent !== true
      ) {
        issue(
          out,
          p,
          'everyController goes with differentControllers and anyNumber, or onePerOpponent',
        );
      }
    }
    if (spec.differentFrom !== undefined) {
      // CR 115.3 (D-151): "other targets": an earlier slot of the ability, not this one.
      if (typeof spec.differentFrom !== 'string' || !declared.has(spec.differentFrom)) {
        issue(
          out,
          `${p}.differentFrom`,
          'differentFrom names an earlier target slot of the same ability',
        );
      }
    }
    if (spec.chosenByControllerOf !== undefined) {
      // CR 601.2c, 602.2b, 109.4 (Mogg Assassin): "that opponent chooses target creature": one object target of an activated ability, after an earlier object slot whose target's controller chooses it.
      if (
        !controllerChoiceAllowed ||
        typeof spec.chosenByControllerOf !== 'string' ||
        declared.get(spec.chosenByControllerOf) !== 'object' ||
        what?.kind !== 'object' ||
        (spec.min ?? 1) !== 1 ||
        (spec.max ?? 1) !== 1 ||
        spec.anyNumber === true ||
        spec.countX === true ||
        spec.divide !== undefined
      ) {
        issue(
          out,
          `${p}.chosenByControllerOf`,
          'chosenByControllerOf names an earlier object target slot of the same activated ability; the slot is one object target',
        );
      }
    }
    if (spec.chosenByOpponentControlling !== undefined) {
      // CR 601.2c, 602.2b, 109.4 (Magus of the Arena): "target creature of an opponent's choice they control": one object target of an activated ability, among an opponent's permanents.
      if (
        spec.chosenByOpponentControlling !== true ||
        !controllerChoiceAllowed ||
        what?.kind !== 'object' ||
        what.filter?.controller !== 'opponent' ||
        (spec.min ?? 1) !== 1 ||
        (spec.max ?? 1) !== 1 ||
        spec.anyNumber === true ||
        spec.countX === true ||
        spec.divide !== undefined ||
        spec.chosenByControllerOf !== undefined ||
        spec.chosenBy !== undefined
      ) {
        issue(
          out,
          `${p}.chosenByOpponentControlling`,
          'chosenByOpponentControlling is one object target of an activated ability whose filter names an opponent as its controller',
        );
      }
    }
    if (spec.chosenByAnOpponent !== undefined) {
      // CR 601.2c, 115.1 (Volcanic Offering): "target land of an opponent's choice you don't control": one object target of a spell's own text.
      if (
        spec.chosenByAnOpponent !== true ||
        countXAllowed !== true ||
        what?.kind !== 'object' ||
        (spec.min ?? 1) !== 1 ||
        (spec.max ?? 1) !== 1 ||
        spec.anyNumber === true ||
        spec.countX === true ||
        spec.divide !== undefined ||
        spec.chosenByControllerOf !== undefined ||
        spec.chosenByOpponentControlling !== undefined ||
        spec.chosenBy !== undefined
      ) {
        issue(
          out,
          `${p}.chosenByAnOpponent`,
          "chosenByAnOpponent is one object target of a spell's own text",
        );
      }
    }
    if (spec.sameControllerAs !== undefined) {
      // CR 115.1, 109.4: "another target creature that player controls": an earlier object slot of the ability, and permanents on the battlefield.
      if (
        typeof spec.sameControllerAs !== 'string' ||
        declared.get(spec.sameControllerAs) !== 'object' ||
        what?.kind !== 'object'
      ) {
        issue(
          out,
          `${p}.sameControllerAs`,
          'sameControllerAs names an earlier object target slot of the same ability',
        );
      }
    }
    if (spec.alsoDifferentFrom !== undefined) {
      // CR 115.3: more earlier slots of the same ability the targets of this one differ from; a nearest slot (`differentFrom`) goes with them.
      if (
        spec.differentFrom === undefined ||
        !Array.isArray(spec.alsoDifferentFrom) ||
        spec.alsoDifferentFrom.length === 0 ||
        spec.alsoDifferentFrom.some((id) => typeof id !== 'string' || !declared.has(id))
      ) {
        issue(
          out,
          `${p}.alsoDifferentFrom`,
          'alsoDifferentFrom names earlier target slots of the same ability, with differentFrom',
        );
      }
    }
    if (spec.ownedByTarget !== undefined) {
      // CR 115.1, 608.2b: cards in the graveyard of the player an earlier slot of the ability targets.
      if (typeof spec.ownedByTarget !== 'string' || declared.get(spec.ownedByTarget) !== 'player') {
        issue(out, `${p}.ownedByTarget`, 'ownedByTarget names an earlier player target slot');
      }
      if (what?.kind !== 'object' || what.filter.zone !== 'graveyard') {
        issue(out, `${p}.what`, 'ownedByTarget is said of cards in a graveyard');
      }
    }
    if (spec.divide !== undefined) {
      // CR 601.2d (D-145): the division is announced as the spell is cast, so the total is an amount that reads the game then.
      if (!divideAllowed) {
        issue(
          out,
          `${p}.divide`,
          "only the targets of a spell's own text, an activated ability or a triggered ability (not a mode) can have a division",
        );
      }
      if (kindOf(spec.divide.total) === 'x') {
        // CR 107.3a, 601.2b, 601.2d: "Distribute X +1/+1 counters among ...": the X is announced before the targets are chosen and the division, so the total is read as the X
        // announced for the spell (`validateSpell` checks that the spell announces one). Only a spell's own text announces an X before its targets.
        if (countXAllowed !== true) {
          issue(
            out,
            `${p}.divide.total`,
            "only a slot of a spell's own text (not an ability or a mode) divides the X announced for the spell",
          );
        }
      } else if (kindOf(spec.divide.total) === 'enteredX') {
        // CR 107.3m, 601.2d, 603.3d (Broodlord): "When this creature enters, distribute X +1/+1 counters among ...": the X of the spell the permanent came from, read as the trigger goes on the stack.
        if (!upToEntersX) {
          issue(
            out,
            `${p}.divide.total`,
            "'enteredX' needs a triggered ability whose trigger is this permanent entering the battlefield",
          );
        }
      } else if (kindOf(spec.divide.total) === 'triggerDamage') {
        // CR 603.12, 603.3d: the number paid for a `payAnyAmount` is what its reflexive ability divides.
        if (divideAllowed !== 'paid') {
          issue(
            out,
            `${p}.divide.total`,
            'only the reflexive ability of a payAnyAmount divides the number paid',
          );
        }
      } else if (kindOf(spec.divide.total) === 'powerOf') {
        // CR 601.2d, 603.3d, 608.2h (a creature with "it deals X damage divided as you choose among up to X target creatures, where X is its power"): the power of the permanent
        // with the ability, read as the ability is put on the stack. An object that is chosen or moved is not known yet at that point, so only `this` is read.
        const of = (spec.divide.total as { of?: unknown }).of;
        // Yannik, Scavenging Sentinel (CR 603.12, 608.2h, 113.7a): "where X is the exiled creature's power" of the reflexive ability that carries the object the effect before it moved, as it last was.
        const movedOk = divideAllowed === 'moved' && kindOf(of) === 'movedFrom';
        if (kindOf(of) !== 'this' && !movedOk) {
          issue(
            out,
            `${p}.divide.total`,
            'a division reads the power of the permanent with the ability (this), or in a reflexive ability that carries what the effect before it moved (carriesMovedFrom) the power of the object moved (movedFrom), not of another object',
          );
        }
      } else {
        checkStateAmount(spec.divide.total, `${p}.divide.total`, out, 'a division');
      }
      const alt = spec.divide.ifCastFor;
      if (alt !== undefined) {
        if (alt.alternative !== 'madness') {
          issue(out, `${p}.divide.ifCastFor.alternative`, 'ifCastFor names the madness cost');
        }
        if (kindOf(alt.total) === 'x') {
          if (countXAllowed !== true) {
            issue(
              out,
              `${p}.divide.ifCastFor.total`,
              "only a slot of a spell's own text divides the X announced for the spell",
            );
          }
        } else {
          checkStateAmount(alt.total, `${p}.divide.ifCastFor.total`, out, 'a division');
        }
      }
      const atLeast = spec.divide.ifXAtLeast;
      if (atLeast !== undefined) {
        if (!Number.isSafeInteger(atLeast.value) || atLeast.value < 1) {
          issue(out, `${p}.divide.ifXAtLeast.value`, 'the X needed is a whole number of 1 or more');
        }
        const total = atLeast.total as { kind?: unknown; factor?: unknown; of?: unknown };
        if (
          total?.kind !== 'multiple' ||
          !Number.isSafeInteger(total.factor) ||
          (total.factor as number) < 2 ||
          kindOf(total.of) !== 'x'
        ) {
          issue(
            out,
            `${p}.divide.ifXAtLeast.total`,
            'the division of a large X is a multiple of X',
          );
        }
        if (countXAllowed !== true || kindOf(spec.divide.total) !== 'x') {
          issue(out, `${p}.divide.ifXAtLeast`, 'only a spell that divides the X announced for it');
        }
      }
    }
    if (typeof spec.id === 'string' && spec.id !== '' && what !== undefined) {
      if (!declared.has(spec.id)) declared.set(spec.id, what.kind);
    }
  });
  return declared;
}

// ---- Selectors

function checkTargetRef(
  id: string,
  expect: 'object' | 'player' | 'any',
  path: string,
  scope: Scope,
  out: Out,
): void {
  const kind = scope.targets.get(id);
  if (kind === undefined) {
    issue(out, path, `target "${id}" is not declared on this ability or spell mode`);
    return;
  }
  if (expect === 'object' && kind === 'player') {
    issue(out, path, `target "${id}" is a player but an object is required here`);
  } else if (
    expect === 'player' &&
    (kind === 'object' || kind === 'objectOrGraveyardCard' || kind === 'permanentOrSuspendedCard')
  ) {
    issue(out, path, `target "${id}" is an object but a player is required here`);
  }
}

export function checkRef(
  ref: ObjectRef,
  expect: 'object' | 'player' | 'any',
  path: string,
  scope: Scope,
  out: Out,
): void {
  switch (ref?.kind) {
    case 'this':
      if (scope.owner === 'spell') {
        issue(out, path, "'this' is only valid in abilities; spell text uses 'thisSpell'");
      }
      break;
    case 'thisSpell':
      if (scope.owner === 'ability') {
        issue(out, path, "'thisSpell' is only valid in spell text; abilities use 'this'");
      }
      break;
    case 'target':
      checkTargetRef(ref.id, expect, path, scope, out);
      break;
    case 'chosen':
      if (!scope.chosenObjects?.has(ref.id))
        issue(out, path, "'chosen' needs an earlier chooseObjects instruction");
      break;
    case 'boundObjects':
      issue(
        out,
        path,
        "'boundObjects' is the engine's own form of 'moved' in a delayed ability and is never written in a card",
      );
      break;
    case 'moved':
      if (scope.movedAvailable !== true) {
        issue(
          out,
          path,
          "'moved' needs an exile, destroy or moveToZone effect before it in the sequence",
        );
      }
      break;
    case 'putCountersOn':
      // CR 608.2c: the objects the `addCounters` effects before it in the resolution put counters on; empty when there were none.
      break;
    case 'combatPartners':
      // CR 509.1g, 509.1h: the creature the partners are read from is a target of the effect.
      {
        const of = (ref as Extract<ObjectSelector, { kind: 'combatPartners' }>).of;
        if (of?.kind !== 'target') {
          issue(out, `${path}.of`, "'combatPartners' is read for a target creature");
        } else {
          checkObjectSelector(of, `${path}.of`, scope, out);
        }
      }
      break;
    case 'unattachedFrom':
      break;
    case 'removedFromCombat':
      // CR 608.2c (Illusionist's Gambit): the creatures the `removeFromCombat` effects before it in the sequence took out of combat.
      if (scope.removedAvailable !== true) {
        issue(
          out,
          path,
          "'removedFromCombat' needs a removeFromCombat effect before it in the sequence",
        );
      }
      break;
    case 'triggerHost':
      // The trigger's `attachedToCreature` is checked with the triggered ability (validate.ts).
      if (scope.owner === 'spell') {
        issue(out, path, "'triggerHost' is only valid in an ability");
      }
      break;
    case 'tappedThisWay':
      // CR 608.2c, 701.26a (Urge to Feed): the permanents the `tap` effects before it in the sequence tapped; empty when there were none.
      if (!(scope.thisWay ?? []).includes('tapped')) {
        issue(out, path, "'tappedThisWay' needs a tap effect before it in the sequence");
      }
      break;
    case 'putIntoGraveyardThisWay':
      // CR 608.2c: the permanents the `destroy` effects before it in the resolution put into graveyards; empty when there were none.
      if (!(scope.thisWay ?? []).includes('destroyed')) {
        issue(
          out,
          path,
          "'putIntoGraveyardThisWay' needs a destroy effect before it in the sequence",
        );
      }
      break;
    case 'triggerSubject':
      // The engine reads it only where a node says so (`checkSubjectRef`), not in any selector.
      issue(
        out,
        path,
        "'triggerSubject' is only valid as the object of counterUnlessPays or as the source of a copy",
      );
      break;
    case 'movedFrom':
      // CR 608.2h, 113.7a: objects that are gone, so only a value of them (an amount's object, `checkAmountObject`) can be read, never an effect's object.
      issue(
        out,
        path,
        "'movedFrom' is only valid as the object of an amount (a power, a toughness)",
      );
      break;
    case 'thisCard':
      // Read only where a node says so: the object of a moveToZone in an ability (Persist's "return it").
      issue(out, path, "'thisCard' is only valid as the object of moveToZone in an ability");
      break;
    case 'convokers':
      // Lethal Scheme: the creatures that convoked the spell, read in the effect of a spell.
      if (scope.owner !== 'spell' && scope.convokers !== true) {
        issue(
          out,
          path,
          "'convokers' is only valid in the effect of a spell or of an enters ability",
        );
      }
      break;
    case 'triggerSources':
      // Tamiyo, Upriser Crowned: the creatures of the batch of combat damage that triggered the ability.
      if (scope.triggerSources !== true) {
        issue(
          out,
          path,
          "'triggerSources' needs a triggered ability of a combatDamageBatch, becomesBlockedBy, dealtDamage (by) or blocks (blocksCreature) trigger",
        );
      }
      break;
    case 'triggerCards':
      // Hedge Shredder: the cards a batch `putIntoGraveyard` trigger saw.
      if (scope.triggerCards !== true) {
        issue(
          out,
          path,
          "'triggerCards' needs a trigger about a batch of cards (a batch putIntoGraveyard trigger)",
        );
      }
      break;
    case 'triggerDamagedObject':
      // Phage the Untouchable (CR 510.2): the creature the combat damage of a `dealsCombatDamage` trigger with `to: 'creature'` was dealt to.
      if (scope.triggerDamagedObject !== true) {
        issue(
          out,
          path,
          "'triggerDamagedObject' needs a triggered ability of a dealsCombatDamage trigger with to: 'creature'",
        );
      }
      break;
    case 'triggerAttackers':
      // Champions from Beyond: the creatures of the attack event of an `attackBatch` trigger (`scope.triggerAttackerCount` is set only there).
      if (scope.triggerAttackerCount !== true) {
        issue(out, path, "'triggerAttackers' needs a triggered ability of an attackBatch trigger");
      }
      break;
    case 'triggerCard':
      // D-230: read only where a node says so: the object of a moveToZone or an exile in a triggered ability.
      issue(
        out,
        path,
        "'triggerCard' is only valid as the object of moveToZone or exile in a triggered ability",
      );
      break;
    case 'attached':
      // D-139: "enchanted creature", "equipped creature": the permanent this Aura or Equipment is attached to (an ability's).
      if (scope.owner === 'spell') {
        issue(out, path, "'attached' is only valid in abilities of an Aura or an Equipment");
      }
      break;
    case 'votedObjects':
      // CR 701.38a, 701.38b (Trap the Trespassers): the permanents with votes, after a vote for permanents (or in the ability a vote triggered).
      if (expect === 'player')
        issue(out, path, "'votedObjects' is a set of permanents, not a player");
      else if (scope.voteChoices !== 'objects' && scope.voteTrigger !== true) {
        issue(
          out,
          path,
          "'votedObjects' needs a vote for permanents before it in the same sequence",
        );
      }
      break;
    case 'mostVotedObjects':
      // CR 701.38a, 701.38b (Council's Judgment): the permanents with the most votes, after a vote for permanents in the same sequence.
      if (expect === 'player')
        issue(out, path, "'mostVotedObjects' is a set of permanents, not a player");
      else if (scope.voteChoices !== 'objects') {
        issue(
          out,
          path,
          "'mostVotedObjects' needs a vote for permanents before it in the same sequence",
        );
      }
      break;
    case 'sacrificedCostCard':
      // CR 400.7j (The Guardian of Forever): the card the cost of the activated ability sacrificed; read as the object of a move, never as a player.
      if (expect === 'player') issue(out, path, "'sacrificedCostCard' is a card, not a player");
      if (scope.sacrificedCost !== true) {
        issue(
          out,
          path,
          "'sacrificedCostCard' needs an activated ability whose cost sacrifices a permanent",
        );
      }
      break;
    case 'exiledThisResolution':
      // CR 400.7, 608.2c: the card the resolution that gave the ability exiled; where it may be written is checked for the whole face (`validate-exiled-ref.ts`).
      if (expect === 'player') {
        issue(out, path, "'exiledThisResolution' is a card, not a player");
      }
      break;
    case 'granter':
      // CR 113.6, 613.1f: the permanent that grants the ability; where it may be written is checked for the whole face (`validate-granter.ts`).
      if (expect === 'player') issue(out, path, "'granter' is a permanent, not a player");
      break;
    case 'ringBearer':
      // CR 701.54e (Galadriel, Elven-Queen): "your Ring-bearer" is a creature, never a player.
      if (expect === 'player') issue(out, path, "'ringBearer' is a creature, not a player");
      break;
    case 'putWithThis':
      // CR 400.7 (Animate Dead): "that creature", what the permanent put onto the battlefield with `moveToZone.putWithSource`: the permanent's own, so an ability's.
      if (scope.owner === 'spell') {
        issue(out, path, "'putWithThis' is only valid in abilities of a permanent");
      }
      break;
    case 'assimilatedWithThis':
      // CR 607.2a (`assimilate`): "the Borg assimilated with this Saga", what an ability of this permanent assimilated: the permanent's own, so an ability's.
      if (scope.owner === 'spell') {
        issue(out, path, "'assimilatedWithThis' is only valid in abilities of a permanent");
      }
      if (expect === 'player')
        issue(out, path, "'assimilatedWithThis' is a permanent, not a player");
      break;
    case 'createdWithThis':
      // CR 607.2a, 400.7 (Arcane Artisan): "all tokens created with it", what an ability of this permanent created with `createToken.linked`: the permanent's own, so an ability's.
      if (scope.owner === 'spell') {
        issue(out, path, "'createdWithThis' is only valid in abilities of a permanent");
      }
      if (expect === 'player') issue(out, path, "'createdWithThis' is a permanent, not a player");
      if (ref.otherThanMoved !== undefined && ref.otherThanMoved !== true) {
        issue(out, `${path}.otherThanMoved`, 'otherThanMoved is true when present');
      }
      break;
    case 'linkedExile':
      // D-145: "the exiled card" of a linked ability: the permanent's own, so an ability's (the face needs the ability that exiles it).
      if (scope.owner === 'spell') {
        issue(
          out,
          path,
          "'linkedExile' is only valid in abilities of a permanent with a linked exile",
        );
      }
      // D-460: "each creature card exiled with this artifact": the cards of the link a filter of cards in exile describes.
      if (ref.filter !== undefined) {
        checkFilter(ref.filter, `${path}.filter`, out, scope);
        if (
          filterSome(
            ref.filter,
            (f) =>
              f.zone !== undefined ||
              f.controller !== undefined ||
              // S.S. Botany Bay (CR 108.3): "each creature card you own exiled with it": the owner is the controller of the ability, and no one else.
              (f.owner !== undefined && kindOf(f.owner) !== 'you') ||
              f.stackKind !== undefined,
          )
        ) {
          issue(
            out,
            `${path}.filter`,
            'the cards exiled with a permanent are described by what they are: no zone, controller, owner other than you, or stackKind',
          );
        }
      }
      break;
    default:
      issue(out, path, `unknown object reference ${kindOf(ref)}`);
  }
}

/**
 * The objects a continuous effect or a counter effect acts on (D-133): a selector, or "it", the permanent a trigger is
 * about ("it gains haste until end of turn", "put a +1/+1 counter on it").
 */
export function checkAffectedObjects(
  sel: ObjectSelector,
  path: string,
  scope: Scope,
  out: Out,
): void {
  if (kindOf(sel) === 'triggerSubject')
    checkSubjectRef(sel as ObjectRef, 'permanent', path, scope, out);
  else checkObjectSelector(sel, path, scope, out);
}

export function checkObjectSelector(
  sel: ObjectSelector,
  path: string,
  scope: Scope,
  out: Out,
  expect: 'object' | 'any' = 'object',
): void {
  if (kindOf(sel) === 'movedMatching') {
    const { filter } = sel as Extract<ObjectSelector, { kind: 'movedMatching' }>;
    if (scope.movedAvailable !== true) {
      issue(out, path, "'movedMatching' is only valid after an effect that moves objects");
    }
    checkFilter(filter, `${path}.filter`, out, scope);
    return;
  }
  if (kindOf(sel) === 'each') {
    const each = sel as Extract<ObjectSelector, { kind: 'each' }>;
    checkFilter(each.filter, `${path}.filter`, out, scope, undefined, {
      powerLessThanOk: true,
      toughnessLimitOk: true,
    });
    // D-151: "each other creature" besides the one an effect names.
    // D-650: "each other creature that's attacking ..." of an Aura's attack trigger: besides the creature the trigger is about.
    if (each.except?.kind === 'triggerSubject') {
      checkSubjectRef(each.except, 'permanent', `${path}.except`, scope, out);
    } else if (each.except?.kind === 'sacrificed') {
      // Issue 77 (The Promise of Kahless, CR 701.21a, 400.7): "all other ... cards from your graveyard" after a sacrifice: the cards the sacrificed permanents became are left out.
      if (each.except.byController !== undefined) {
        issue(out, `${path}.except`, 'leaving out the sacrificed permanents names no controller');
      }
      if (each.filter.zone !== 'graveyard') {
        issue(out, `${path}.except`, 'leaving out the sacrificed permanents is for a graveyard');
      }
      checkSacrificedEarlier(`${path}.except`, scope, out);
    } else if (each.except !== undefined) {
      checkRef(each.except, 'object', `${path}.except`, scope, out);
    }
    // CR 608.2c: "the target and all tokens ... with the same name": the object the effect names besides the filter's.
    if (each.plus !== undefined) checkRef(each.plus, 'object', `${path}.plus`, scope, out);
    // Radiance (CR 105.1): the object whose colors are shared is named by the effect, a target or an object of the resolution.
    if (each.sharingColorWith !== undefined) {
      checkRef(each.sharingColorWith, 'object', `${path}.sharingColorWith`, scope, out);
    }
    // CR 205.3m: likewise for the creature types shared.
    if (each.sharingCreatureTypeWith !== undefined) {
      checkRef(
        each.sharingCreatureTypeWith,
        'object',
        `${path}.sharingCreatureTypeWith`,
        scope,
        out,
      );
    }
    return;
  }
  checkRef(sel as ObjectRef, expect, path, scope, out);
}

/**
 * CR 120.2a, 510.2: the kind of source of combat damage a turn-log read names (`combatDamagedBy`, `combatDamagedThisTurn`): the turn log keeps only the card types, the subtypes and who
 * controlled the source, so the filter names those and nothing else, and at least the types or the subtypes.
 */
function checkCombatDamageSourceKind(f: unknown, path: string, what: string, out: Out): void {
  if (f === undefined || f === null || typeof f !== 'object') {
    issue(out, path, `${what} needs a filter of the damage source`);
    return;
  }
  const g = f as {
    types?: unknown;
    subtypes?: unknown;
    controller?: unknown;
  };
  checkEnumList(
    out,
    `${path}.types`,
    g.types as readonly unknown[] | undefined,
    CARD_TYPES,
    'card type',
  );
  if (g.subtypes !== undefined && (!Array.isArray(g.subtypes) || g.subtypes.length === 0)) {
    issue(out, `${path}.subtypes`, 'subtypes must be a non-empty list when present');
  }
  if (g.controller !== undefined && !isOneOf(g.controller, ['you', 'opponent', 'any'])) {
    issue(out, `${path}.controller`, 'the controller is you, opponent or any');
  }
  const extra = Object.keys(g).filter(
    (k) => k !== 'types' && k !== 'subtypes' && k !== 'controller',
  );
  if (extra.length > 0) {
    issue(
      out,
      path,
      `the turn log keeps only the types, subtypes and controller of the source: not ${extra.join(', ')}`,
    );
  }
  if (g.types === undefined && g.subtypes === undefined) {
    issue(out, path, 'name the card types or the subtypes of the source');
  }
}

/**
 * Selectors that can name more than one player (CR 101.4, 800.4): an operand that reads one player ("its life total", "that player adds", "reveals") would read the first
 * of them and ignore the rest with 3 or 4 seats. `eachOpponent` is one player only in a 1v1 game.
 */
export function selectsSeveralPlayers(sel: PlayerSelector | undefined): boolean {
  switch (sel?.kind) {
    case 'eachPlayer':
    case 'eachOpponent':
    case 'eachOtherOpponent':
    case 'eachPlayerExcept':
    case 'eachPlayerControlling':
    case 'eachControllerOf':
    case 'eachPlayerControllingMore':
    case 'eachPlayerWithFewerThanMost':
    case 'eachPlayerWithMost':
    case 'attackedPlayers':
    case 'triggerDamagedPlayers':
    case 'triggerAttackedPlayers':
    case 'triggerSourceControllers':
    case 'combatDamagedByNamed':
    case 'lostLifeThisTurn':
    case 'playersWithTurnCount':
    case 'playersWithPoison':
    case 'playersWithCardsInHand':
    case 'lifeBelowHalfStarting':
    case 'combatDamagedThisTurn':
    case 'discardedThisWay':
    case 'damagedThisWay':
    case 'actedThisWay':
    case 'sacrificedThisWay':
    case 'couldntDiscardThisWay':
    case 'putCountersThisWay':
    case 'opponentsAttackingTriggerPlayer':
    case 'eachPlayerWithoutVotes':
    case 'eachOpponentWhoVoted':
    case 'eachPlayerWhoChose':
    case 'eachPlayerByNumber':
      return true;
    case 'all':
      // "That player or that permanent's controller": a target is a player or an object, never both, so this names at most one.
      return !namesTargetOrItsController(sel.of);
    default:
      return false;
  }
}

/** Whether the two selectors are one target read as a player and as the controller of an object. */
function namesTargetOrItsController(of: readonly PlayerSelector[]): boolean {
  const [player, controller, ...more] = Array.isArray(of) ? of : [];
  return (
    more.length === 0 &&
    player?.kind === 'target' &&
    controller?.kind === 'controllerOf' &&
    controller.of?.kind === 'target' &&
    controller.of.id === player.id
  );
}

function checkSinglePlayer(sel: PlayerSelector | undefined, path: string, what: string, out: Out) {
  if (selectsSeveralPlayers(sel)) {
    issue(out, path, `${what} reads one player: name a single player (a target, 'you', ...)`);
  }
}

type Act = Extract<PlayerSelector, { kind: 'actedThisWay' }>['act'];
/** The tally of this resolution an `actedThisWay` reads, which an effect before it in the same sequence must keep. */
const ACTED_TALLY: Readonly<Record<Act, ThisWayKind>> = {
  drew: 'playersDrew',
  searched: 'searched',
  put: 'playersPut',
  accepted: 'playersAccepted',
};
/** The effect that keeps each tally, for the message. */
const ACTED_EFFECT: Readonly<Record<Act, string>> = {
  drew: 'draw',
  searched: 'search',
  put: 'eachPlayerMayPutFromHand',
  accepted: 'playersMay',
};

export function checkPlayerSelector(sel: PlayerSelector, path: string, scope: Scope, out: Out) {
  switch (sel?.kind) {
    case 'you':
    case 'eachPlayer':
    case 'eachOpponent':
    case 'defendingPlayer':
    case 'playerToYourRight':
    case 'chosenPlayer':
    case 'enteredChosenPlayer':
    case 'enchantedPlayer':
      break;
    case 'otherEnteredChosenPlayer':
      // Sower of Discord: "the other chosen player" is the other one of the player the event is about, so the trigger must have one.
      if (scope.triggerPlayer !== true) {
        issue(
          out,
          path,
          "'otherEnteredChosenPlayer' needs a triggered ability whose event is about a player",
        );
      }
      break;
    case 'eachOtherOpponent':
      // D-151: "each other opponent": besides the player the event is about, so the trigger must have one.
      if (scope.triggerPlayer !== true) {
        issue(
          out,
          path,
          "'eachOtherOpponent' needs a triggered ability whose event is about a player",
        );
      }
      break;
    case 'eachPlayerControlling':
    case 'eachPlayerControllingMore':
      if (
        sel.kind === 'eachPlayerControllingMore' &&
        sel.atLeast !== undefined &&
        !(Number.isInteger(sel.atLeast) && sel.atLeast >= 2)
      ) {
        issue(out, `${path}.atLeast`, 'the excess a player needs is a whole number of 2 or more');
      }
      // CR 102.1, 109.4 (Shatter the Sky): "each player who controls a creature with power 4 or greater": the filter reads battlefield permanents, each player as "you".
      checkFilter(sel.filter, `${path}.filter`, out);
      if (sel.filter?.zone !== undefined && sel.filter.zone !== 'battlefield') {
        issue(out, `${path}.filter.zone`, 'only permanents on the battlefield can be counted');
      }
      if (sel.filter?.controller !== undefined) {
        issue(
          out,
          `${path}.filter.controller`,
          "'each player who controls' names the controller itself",
        );
      }
      if (
        sel.kind === 'eachPlayerControlling' &&
        sel.opponentsOnly !== undefined &&
        sel.opponentsOnly !== true
      ) {
        issue(out, `${path}.opponentsOnly`, 'opponentsOnly is true or absent');
      }
      break;
    case 'eachPlayerWithFewerThanMost':
    case 'eachPlayerWithMost':
      if (!isOneOf(sel.stat, PLAYER_STATS)) {
        issue(out, `${path}.stat`, `unknown player stat ${JSON.stringify(sel.stat)}`);
      }
      break;
    case 'eachPlayerExcept':
      // CR 102.1 (Oft-Nabbed Goat): "each other player": the players the `except` selector does not name.
      checkPlayerSelector(sel.except, `${path}.except`, scope, out);
      break;
    case 'triggerPlayer':
      // D-133: "that player": only a trigger whose event is about a player has one.
      if (scope.triggerPlayer !== true) {
        issue(
          out,
          path,
          "'triggerPlayer' needs a triggered ability whose event is about a player (a draw, a cast, an attack, damage to a player, becoming a target, a sacrifice)",
        );
      }
      break;
    case 'triggerAttackedPlayer':
      // D-648: "that opponent": the player a `playerAttacksOpponent` trigger is about.
      // CR 508.6: an attack batch of a whole declaration may attack several players, so "that opponent" is one player only with `eachAttackedPlayer`.
      if (scope.triggerAttackedSingle !== true) {
        issue(
          out,
          path,
          "'triggerAttackedPlayer' is only valid in a triggered ability about one attacked player: a player attacking one of your opponents, or an attack batch with eachAttackedPlayer",
        );
      }
      break;
    case 'opponentsAttackingTriggerPlayer':
      // Issue 159 (CR 508.6): "each opponent attacking that player": the trigger is about an attacked player.
      if (scope.triggerPlayer !== true) {
        issue(
          out,
          path,
          "'opponentsAttackingTriggerPlayer' needs the effect of a trigger about an attacked player (attackBatch)",
        );
      }
      break;
    case 'triggerAttackedPlayers':
      // CR 508.6, 603.2c (Zurzoth): "those players": the players the creatures an attack batch trigger counted attack.
      if (scope.triggerAttackedPlayers !== true) {
        issue(
          out,
          path,
          "'triggerAttackedPlayers' needs the effect of an attackBatch trigger with attackedPlayers ('attack one or more players')",
        );
      }
      break;
    case 'triggerDamagedPlayers':
      // CR 603.2c: "each of those opponents": the opponents a batch of sources damaged in one event.
      if (scope.triggerDamagedPlayers !== true) {
        issue(
          out,
          path,
          "'triggerDamagedPlayers' needs the effect of a trigger of damage dealt to your opponents by a group of sources (damageBatch to 'opponents')",
        );
      }
      break;
    case 'triggerSourceControllers':
      // CR 603.2c: "the controller of those creatures": the controllers of the sources of a batch of combat damage.
      if (scope.triggerSources !== true) {
        issue(
          out,
          path,
          "'triggerSourceControllers' needs the effect of a combatDamageBatch trigger: the controllers of the creatures that dealt the damage",
        );
      }
      break;
    case 'declinedPlayer':
      if (scope.declinedPlayer !== true) {
        issue(out, path, "'declinedPlayer' is only valid in a playersMay 'otherwise' effect");
      }
      break;
    case 'giftRecipient':
      // D-135: "the chosen player" of a gift: the face must have the Gift keyword (`checkCastFace`).
      break;
    case 'attackedPlayers':
      // D-269 (CR 508.6): "each player this creature attacked this turn": the permanent of an ability, never a spell (a spell attacks nothing).
      if (kindOf(sel.of) !== 'this') {
        issue(out, `${path}.of`, "'attackedPlayers' reads the attacks of this permanent ('this')");
      } else if (scope.owner !== 'ability') {
        issue(out, path, "'attackedPlayers' needs an ability of a permanent, not a spell");
      }
      break;
    case 'combatDamagedByNamed':
      // CR 120.2a: "each opponent dealt combat damage this game by a creature named X": a non-empty name, read from the game history anywhere.
      if (typeof sel.name !== 'string' || sel.name === '') {
        issue(out, `${path}.name`, "'combatDamagedByNamed' needs the name of the creature");
      }
      break;
    case 'lifeBelowHalfStarting':
      // CR 119.1, 903.7: the players of a group (every player or every opponent) below half the starting life total.
      if (kindOf(sel.of) !== 'eachPlayer' && kindOf(sel.of) !== 'eachOpponent') {
        issue(
          out,
          `${path}.of`,
          "'lifeBelowHalfStarting' reads the group 'eachPlayer' or 'eachOpponent'",
        );
      }
      break;
    case 'playersWithTurnCount':
      // CR 121.1, 400.7: the players of a group (every player or every opponent) with at least a whole number of cards drawn, or lands entered under their control, this turn.
      if (kindOf(sel.of) !== 'eachPlayer' && kindOf(sel.of) !== 'eachOpponent') {
        issue(
          out,
          `${path}.of`,
          "'playersWithTurnCount' reads the group 'eachPlayer' or 'eachOpponent'",
        );
      }
      if (sel.what !== 'cardsDrawn' && sel.what !== 'landsEntered') {
        issue(out, `${path}.what`, "'playersWithTurnCount' counts 'cardsDrawn' or 'landsEntered'");
      }
      if (!Number.isInteger(sel.atLeast) || sel.atLeast < 1) {
        issue(out, `${path}.atLeast`, 'atLeast is a whole number of 1 or more');
      }
      break;
    case 'playersWithCardsInHand':
      // CR 402.1: the players of a group (every player or every opponent) whose hand meets a comparison with a whole number.
      if (kindOf(sel.of) !== 'eachPlayer' && kindOf(sel.of) !== 'eachOpponent') {
        issue(
          out,
          `${path}.of`,
          "'playersWithCardsInHand' reads the group 'eachPlayer' or 'eachOpponent'",
        );
      }
      checkHandComparison(sel.compare, `${path}.compare`, out);
      break;
    case 'playersWithPoison':
      // CR 122.1: the players of a group (every player or every opponent) with at least a whole number of poison counters.
      if (kindOf(sel.of) !== 'eachPlayer' && kindOf(sel.of) !== 'eachOpponent') {
        issue(
          out,
          `${path}.of`,
          "'playersWithPoison' reads the group 'eachPlayer' or 'eachOpponent'",
        );
      }
      if (!Number.isInteger(sel.atLeast) || sel.atLeast < 1) {
        issue(out, `${path}.atLeast`, 'atLeast is a whole number of 1 or more');
      }
      break;
    case 'lostLifeThisTurn':
    case 'combatDamagedThisTurn':
      // CR 119.3, 120.2a: the players of a group (every player or every opponent) the turn log says lost life, or were dealt combat damage by the sources named.
      if (kindOf(sel.of) !== 'eachPlayer' && kindOf(sel.of) !== 'eachOpponent') {
        issue(out, `${path}.of`, `'${sel.kind}' reads the group 'eachPlayer' or 'eachOpponent'`);
      }
      if (
        sel.kind === 'lostLifeThisTurn' &&
        sel.atLeast !== undefined &&
        (!Number.isSafeInteger(sel.atLeast) || sel.atLeast < 1)
      ) {
        issue(out, `${path}.atLeast`, 'atLeast is a whole number of at least 1');
      }
      if (sel.kind === 'combatDamagedThisTurn') {
        if (sel.byThis !== undefined && sel.byThis !== true) {
          issue(out, `${path}.byThis`, 'byThis is true when present');
        }
        if (sel.byThis === undefined && sel.by === undefined) {
          issue(out, path, "'combatDamagedThisTurn' names the source: byThis, by, or both");
        } else if (sel.by !== undefined) {
          checkCombatDamageSourceKind(sel.by, `${path}.by`, 'combatDamagedThisTurn', out);
        }
        if (sel.byThis === true && scope.owner !== 'ability') {
          issue(out, path, "'byThis' needs an ability of a permanent, not a spell");
        }
      }
      break;
    case 'damagedThisWay':
      // CR 120.3, 608.2c (Chandra, Fire of Kaladesh): "each player dealt damage this way": a damage effect before it in the same sequence.
      if (!(scope.thisWay ?? []).includes('damageDealt')) {
        issue(
          out,
          path,
          "'damagedThisWay' needs a dealDamage effect before it in the same sequence",
        );
      }
      break;
    case 'discardedThisWay':
      // D-210: "each player who discarded a card this way": a discard before it in the same sequence.
      if (!(scope.thisWay ?? []).includes('discarded')) {
        issue(
          out,
          path,
          "'discardedThisWay' needs a discard effect before it in the same sequence",
        );
      }
      // CR 202.3 (Scythe Specter): the greatest mana value is among cards, which a discarded hand with no card does not give.
      if (sel.greatest !== undefined && (sel.greatest !== true || sel.hand === true)) {
        issue(out, `${path}.greatest`, "'greatest' is true and does not go with 'hand'");
      }
      // CR 205.2a (Creeping Dread): the card types are those of cards discarded, so not with a discarded hand or the greatest mana value.
      if (
        sel.sharesTypeWithYours !== undefined &&
        (sel.sharesTypeWithYours !== true || sel.hand === true || sel.greatest === true)
      ) {
        issue(
          out,
          `${path}.sharesTypeWithYours`,
          "'sharesTypeWithYours' is true and goes with neither 'hand' nor 'greatest'",
        );
      }
      // CR 101.4, 102.2 (Snort): `of` names the group the players are of.
      if (
        sel.of !== undefined &&
        kindOf(sel.of) !== 'eachPlayer' &&
        kindOf(sel.of) !== 'eachOpponent'
      ) {
        issue(
          out,
          `${path}.of`,
          "'discardedThisWay' reads the group 'eachPlayer' or 'eachOpponent'",
        );
      }
      break;
    case 'eachPlayerWithoutVotes':
      // CR 701.38a (Círdan the Shipwright): "each player who received no votes": a vote for players before it in the same sequence, or the vote that triggered the ability.
      if (scope.voteChoices !== 'players' && scope.voteTrigger !== true) {
        issue(
          out,
          path,
          "'eachPlayerWithoutVotes' needs a vote for players before it in the same sequence",
        );
      }
      break;
    case 'eachPlayerByNumber':
      if (scope.secretNumbers !== true) {
        issue(
          out,
          path,
          "'eachPlayerByNumber' needs a secretNumbers effect before it in the same sequence",
        );
      }
      break;
    case 'eachPlayerWhoChose':
      // CR 101.4, 608.2d (Seize the Spotlight): who chose an option of an `eachPlayerChooses` earlier in the same sequence.
      if (typeof sel.option !== 'string' || sel.option.trim() === '') {
        issue(out, `${path}.option`, "'eachPlayerWhoChose' names the option that was chosen");
      } else if (scope.choiceOptions === undefined) {
        issue(
          out,
          path,
          "'eachPlayerWhoChose' needs an eachPlayerChooses effect before it in the same sequence",
        );
      } else if (!scope.choiceOptions.includes(sel.option)) {
        issue(
          out,
          `${path}.option`,
          `"${sel.option}" is not an option of the choice (${scope.choiceOptions.join(', ')})`,
        );
      }
      break;
    case 'eachOpponentWhoVoted':
      // CR 701.38a (Erestor of the Council): who voted for what, in a vote earlier in the same sequence or the one that triggered the ability.
      if (scope.voteChoices === undefined && scope.voteTrigger !== true) {
        issue(
          out,
          path,
          "'eachOpponentWhoVoted' needs a vote before it in the same sequence or a votingFinished ability",
        );
      }
      if (sel.choice !== 'same' && sel.choice !== 'different') {
        issue(out, `${path}.choice`, "'eachOpponentWhoVoted' reads 'same' or 'different'");
      }
      break;
    case 'actedThisWay':
      // Kwain, Itinerant Meddler; Tempt with Discovery (CR 121.1, 701.23): a draw (`drew`) or a search (`searched`) before it in the same sequence.
      // Step Between Worlds (CR 101.4, 608.2d): `accepted` reads the players who accepted a `playersMay` before it.
      if (!isOneOf(sel.act, ['drew', 'searched', 'put', 'accepted'])) {
        issue(out, `${path}.act`, "'actedThisWay' reads 'drew', 'searched', 'put' or 'accepted'");
      } else if (!(scope.thisWay ?? []).includes(ACTED_TALLY[sel.act])) {
        issue(
          out,
          path,
          `'actedThisWay' needs a ${ACTED_EFFECT[sel.act]} effect before it in the same sequence`,
        );
      }
      // Kynaios and Tiro of Meletis (CR 608.2d): "each opponent who didn't" names the group it is told from.
      if (sel.didnt !== undefined && (sel.didnt !== true || sel.of === undefined)) {
        issue(out, `${path}.didnt`, "'didnt' is true and names the group in 'of'");
      }
      if (
        sel.of !== undefined &&
        kindOf(sel.of) !== 'eachPlayer' &&
        kindOf(sel.of) !== 'eachOpponent'
      ) {
        issue(out, `${path}.of`, "'actedThisWay' reads the group 'eachPlayer' or 'eachOpponent'");
      }
      break;
    case 'putCountersThisWay':
      // CR 608.2c, 122.6 (Orzhov Advokist): "if a player does": an addCounters effect before it in the same sequence.
      if (!(scope.thisWay ?? []).includes('countersPut')) {
        issue(
          out,
          path,
          "'putCountersThisWay' needs an addCounters effect before it in the same sequence",
        );
      }
      if (sel.counter !== undefined && (typeof sel.counter !== 'string' || sel.counter === '')) {
        issue(out, `${path}.counter`, 'a counter kind is a non-empty name');
      }
      break;
    case 'sacrificedThisWay':
      // CR 701.21a (Infernal Offering): "each player who sacrificed a creature this way": a sacrifice before it in the same sequence.
      if (!(scope.thisWay ?? []).includes('sacrificed')) {
        issue(
          out,
          path,
          "'sacrificedThisWay' needs a sacrifice effect before it in the same sequence",
        );
      }
      break;
    case 'couldntDiscardThisWay':
      // CR 701.9, 609.3 (Entropic Battlecruiser): "each opponent who can't": a discard before it in the same sequence.
      if (!(scope.thisWay ?? []).includes('discarded')) {
        issue(
          out,
          path,
          "'couldntDiscardThisWay' needs a discard effect before it in the same sequence",
        );
      }
      if (
        sel.of !== undefined &&
        kindOf(sel.of) !== 'eachPlayer' &&
        kindOf(sel.of) !== 'eachOpponent'
      ) {
        issue(
          out,
          `${path}.of`,
          "'couldntDiscardThisWay' reads the group 'eachPlayer' or 'eachOpponent'",
        );
      }
      break;
    case 'couldntSacrificeThisWay':
      // CR 701.21a (Plaguecrafter): "each player who can't": a sacrifice before it in the same sequence.
      if (!(scope.thisWay ?? []).includes('sacrificed')) {
        issue(
          out,
          path,
          "'couldntSacrificeThisWay' needs a sacrifice effect before it in the same sequence",
        );
      }
      // Skull Storm: "each opponent who can't" narrows the players to a group.
      if (
        sel.of !== undefined &&
        kindOf(sel.of) !== 'eachPlayer' &&
        kindOf(sel.of) !== 'eachOpponent'
      ) {
        issue(
          out,
          `${path}.of`,
          "'couldntSacrificeThisWay' reads the group 'eachPlayer' or 'eachOpponent'",
        );
      }
      break;
    case 'all':
      // D-131: "you and target opponent": two or more selectors, each a selector of its own (not another `all`).
      if (!Array.isArray(sel.of) || sel.of.length < 2) {
        issue(out, `${path}.of`, 'all names at least two player selectors');
      } else {
        sel.of.forEach((member, i) => {
          if (kindOf(member) === 'all') {
            issue(
              out,
              `${path}.of[${i}]`,
              'a list of players does not nest: list the members once',
            );
          } else {
            checkPlayerSelector(member, `${path}.of[${i}]`, scope, out);
          }
        });
      }
      break;
    case 'eachControllerOf':
      // Sudden Salvation (CR 109.4): the controllers of the permanents an earlier effect of the sequence moved.
      if (
        kindOf(sel.of) !== 'moved' ||
        (sel.opponentsOnly !== undefined && sel.opponentsOnly !== true)
      ) {
        issue(
          out,
          path,
          "eachControllerOf names the permanents just moved ('moved'), opponentsOnly is true when present",
        );
      } else {
        checkRef(sel.of, 'object', `${path}.of`, scope, out);
      }
      break;
    case 'controllerOf':
    case 'ownerOf':
      if (kindOf(sel.of) === 'triggerSubject') {
        // D-111: "that spell's controller", "that player": the object whose event caused the trigger,
        // a spell or ability or a permanent (last-known information once it is gone, CR 608.2h).
        if (scope.triggerSubject === undefined) {
          issue(
            out,
            `${path}.of`,
            "'triggerSubject' needs a triggered ability whose trigger has a subject",
          );
        }
      } else {
        checkRef(sel.of, 'object', `${path}.of`, scope, out);
      }
      break;
    case 'target':
      checkTargetRef(sel.id, 'player', path, scope, out);
      break;
    default:
      issue(out, path, `unknown player selector ${kindOf(sel)}`);
  }
}

export const PLAYER_ONLY = [
  'you',
  'eachPlayer',
  'eachOpponent',
  'eachOtherOpponent',
  'eachPlayerExcept',
  'eachPlayerControlling',
  'eachPlayerControllingMore',
  'eachPlayerWithFewerThanMost',
  'eachPlayerWithMost',
  'all',
  'controllerOf',
  'eachControllerOf',
  'ownerOf',
  'defendingPlayer',
  'playerToYourRight',
  'chosenPlayer',
  'enteredChosenPlayer',
  'otherEnteredChosenPlayer',
  'enchantedPlayer',
  'triggerPlayer',
  'declinedPlayer',
  'triggerDamagedPlayers',
  'triggerAttackedPlayers',
  'triggerSourceControllers',
  'attackedPlayers',
  'combatDamagedByNamed',
  'lostLifeThisTurn',
  'playersWithTurnCount',
  'playersWithPoison',
  'playersWithCardsInHand',
  'lifeBelowHalfStarting',
  'combatDamagedThisTurn',
  'discardedThisWay',
  'damagedThisWay',
  'actedThisWay',
  'putCountersThisWay',
  'eachPlayerWithoutVotes',
  'eachOpponentWhoVoted',
  'eachPlayerWhoChose',
  'eachPlayerByNumber',
];

export function checkDamageRecipient(
  to: ObjectSelector | PlayerSelector | AttackedBySelector | TriggerDamagedRecipientSelector,
  path: string,
  scope: Scope,
  out: Out,
): void {
  if (kindOf(to) === 'triggerDamagedRecipient') {
    // CR 120.2, 603.2 (Ghyrson Starn): "that permanent or player": the recipient of the damage event of a `sourceDealsDamage` trigger that is not a batch.
    if (scope.triggerDamagedRecipient !== true) {
      issue(
        out,
        path,
        "'triggerDamagedRecipient' needs a triggered ability whose trigger is sourceDealsDamage and not a batch",
      );
    }
    return;
  }
  if (kindOf(to) === 'attackedBy') {
    // CR 508.1b (D-139): "the player or planeswalker it's attacking": the attacker is this permanent or the permanent a trigger is about.
    checkDamageSource((to as AttackedBySelector).of, `${path}.of`, scope, out);
    return;
  }
  if (kindOf(to) === 'triggerSubject') {
    // CR 120.2, 603.2 (Marauding Raptor): "~ deals 2 damage to it": the permanent the trigger is about.
    checkSubjectRef(to as ObjectRef, 'permanent', path, scope, out);
  } else if (PLAYER_ONLY.includes(kindOf(to))) {
    checkPlayerSelector(to as PlayerSelector, path, scope, out);
  } else {
    // Damage may go to a creature, planeswalker, battle or player (CR 120.2): any target kind.
    checkObjectSelector(to as ObjectSelector, path, scope, out, 'any');
  }
}

/**
 * The creature that deals the damage of a `dealDamage` with `from` (D-131): a target of the spell or ability (a
 * creature slot), this permanent, or the permanent a trigger is about. A spell has no "this" permanent that deals
 * damage as a creature, so `thisSpell` is not a source here.
 */
function checkDamageSource(ref: ObjectRef, path: string, scope: Scope, out: Out): void {
  switch (kindOf(ref)) {
    case 'triggerSubject':
      checkSubjectRef(ref, 'permanent', path, scope, out);
      break;
    case 'this':
    case 'target':
    case 'moved':
    // Pain for All (CR 303.4b, 120.3): the creature an Aura or Equipment is attached to.
    case 'attached':
      checkRef(ref, 'object', path, scope, out);
      break;
    default:
      issue(
        out,
        path,
        'damage is dealt by a target creature, a creature a library reveal moved, this permanent or the permanent the trigger is about',
      );
  }
}

// ---- Amounts

/** The effect each `thisWay` count is made of (D-131). */
const THIS_WAY_SOURCES: Readonly<Record<ThisWayKind, string>> = {
  sacrificed: 'a sacrifice effect',
  sacrificedOwn: 'a sacrifice effect',
  destroyed: 'a destroy effect',
  phasedOutCreatures: 'a phaseOut effect',
  destroyedOwnNontoken: 'a destroy effect',
  destroyedOwnCreatures: 'a destroy effect',
  destroyedNontokenCreatures: 'a destroy effect',
  destroyedNonartifactCreatures: 'a destroy effect',
  destroyedValue: 'a destroy effect',
  exiledNonland: 'an exileOwnGraveyardCard effect',
  returned: 'a moveToZone effect that chooses cards of a graveyard',
  playersDrew: 'a draw effect',
  playersPut: 'an eachPlayerMayPutFromHand effect',
  cardsDrawn: 'a draw effect',
  cardsRevealed: 'a revealUntil effect',
  tapped: 'a tap effect',
  discarded: 'a discard effect',
  milledValue: 'a mill effect',
  milledCreature: 'a mill effect',
  milledLand: 'a mill effect',
  landCardsToGraveyard: 'a discard or sacrifice effect',
  discardedCreature: 'a discard effect',
  discardedNoncreature: 'a discard effect',
  discardedNonland: 'a discard effect',
  discardedLand: 'a discard effect',
  discardedArtifact: 'a discard effect',
  discardedValue: 'a discard effect',
  countersPut: 'an addCounters effect',
  discardedInstantOrSorcery: 'a discard effect',
  discardedMost: 'a discard effect',
  discardedByAffected: 'a discard effect',
  handPutByAffected: 'a moveToZone effect from a hand to a library',
  discardedGreatest: 'a discard effect',
  damageDealt: 'a dealDamage effect',
  objectsDamaged: 'a dealDamage effect',
  excessDamageDealt: 'a dealDamage effect',
  countersRemoved: 'a removeAllCounters, removeChosenCounters or removeCounters effect',
  searched: 'a search effect',
  playersAccepted: 'a playersMay effect',
  exiledPowerOwn: 'an exile effect',
  destroyedCreaturesOfAffected: 'a destroy effect',
  exiledCreatures: 'an exile effect',
  exiledCreaturesLeft: 'an exile effect',
  returnedToHand: 'a moveToZone effect to a hand',
  returnedToHandOwnNontoken: 'a moveToZone effect to a hand',
  exiledCreatureCards: 'an exile effect',
  exiledTopLandCards: 'an exileTop effect',
  exiledTopNonlandCards: 'an exileTop effect',
  exiledArtifactOrLandCards: 'an exile effect',
  discardedTypeCount: 'a discard effect',
  chosenStillOnBattlefield: 'a controllersMayExile effect',
  goadedPower: 'a goad effect',
  goadedCount: 'a goad effect',
  revealedGreatest: 'a revealTopCard effect',
};

/** Every `thisWay` count, one source of truth for the validator (the conditions and the amounts both read them from `ThisWayCounts`, D-131, D-210, D-358). */
const THIS_WAY_KINDS = Object.keys(THIS_WAY_SOURCES);

/** A draw's count that is each player's own discard of the resolution, alone or less a whole number of 1 or more. */
function isDiscardedByAffected(count: unknown): boolean {
  const c = count as { kind?: unknown; what?: unknown; of?: unknown; by?: unknown };
  if (c?.kind === 'minus') {
    return typeof c.by === 'number' && c.by >= 1 && isDiscardedByAffected(c.of);
  }
  return c?.kind === 'thisWay' && c.what === 'discardedByAffected';
}

/** As `isDiscardedByAffected`, for each player's own cards put from their hand into their library (Winds of Change). */
function isHandPutByAffected(count: unknown): boolean {
  const c = count as { kind?: unknown; what?: unknown; of?: unknown; by?: unknown };
  if (c?.kind === 'minus') {
    return typeof c.by === 'number' && c.by >= 1 && isHandPutByAffected(c.of);
  }
  return c?.kind === 'thisWay' && c.what === 'handPutByAffected';
}

/** The `thisWay` counts an effect always produces (a `conditional` may not run, so it does not count). */
function thisWayProduced(e: Effect): ThisWayKind[] {
  if (e?.kind === 'sequence')
    return Array.isArray(e.effects) ? e.effects.flatMap(thisWayProduced) : [];
  // Waste Management (CR 608.2c): "If this spell was kicked, instead exile target player's graveyard" then "for each creature card exiled this way": whichever branch runs, both do the
  // same kind of thing, so what both produce is always produced.
  if (e?.kind === 'conditional' && e.else !== undefined) {
    const other = new Set(thisWayProduced(e.else));
    return thisWayProduced(e.effect).filter((k) => other.has(k));
  }
  // Kathril, Aspect Warper (CR 122.6, 608.2c): "for each counter put on a creature this way" after instructions that each put a counter only if their condition holds: a count of the counters
  // really put is 0 when none did (`thisWayCount` reads an absent count as 0), so it is readable whether or not the conditional runs.
  if (e?.kind === 'conditional')
    return thisWayProduced(e.effect).filter((k) => k === 'countersPut');
  if (e?.kind === 'sacrifice') return ['sacrificed', 'sacrificedOwn', 'landCardsToGraveyard'];
  if (e?.kind === 'destroy')
    return [
      'destroyed',
      'destroyedOwnNontoken',
      'destroyedOwnCreatures',
      'destroyedNontokenCreatures',
      'destroyedNonartifactCreatures',
      'destroyedValue',
      'destroyedCreaturesOfAffected',
    ];
  // Winds of Change: each player in turn moves their hand into their library.
  if (e?.kind === 'forEachPlayer')
    return thisWayProduced(e.effect).filter((k) => k === 'handPutByAffected');
  if (
    e?.kind === 'moveToZone' &&
    e.to === 'library' &&
    e.objects?.kind === 'each' &&
    e.objects.filter?.zone === 'hand'
  ) {
    return ['handPutByAffected'];
  }
  if (e?.kind === 'exileOwnGraveyardCard') return ['exiledNonland'];
  if (e?.kind === 'phaseOut') return ['phasedOutCreatures'];
  if (e?.kind === 'eachPlayerMayPutFromHand') return ['playersPut'];
  if (
    e?.kind === 'moveToZone' &&
    e.to === 'battlefield' &&
    e.objects?.kind === 'choose' &&
    e.objects.filter?.zone === 'graveyard'
  ) {
    return ['returned'];
  }
  // The Eagles Are Coming! (CR 608.2c): "for each creature returned to your hand this way": what a `moveToZone` of objects to a hand put there.
  // Only objects named by a selector are counted, not a card the controller chooses (`chooseMove` does not count them).
  if (e?.kind === 'moveToZone' && e.to === 'hand' && e.objects?.kind !== 'choose') {
    return ['returnedToHand', 'returnedToHandOwnNontoken'];
  }
  if (e?.kind === 'draw') return ['playersDrew', 'cardsDrawn'];
  if (e?.kind === 'tap') return ['tapped'];
  // Audacious Reshapers (CR 701.20a): the cards a `revealUntil` revealed.
  if (e?.kind === 'revealUntil') return ['cardsRevealed'];
  if (e?.kind === 'discard')
    return [
      'discarded',
      'discardedCreature',
      'discardedNoncreature',
      'discardedNonland',
      'discardedLand',
      'discardedArtifact',
      'discardedValue',
      'discardedInstantOrSorcery',
      'discardedMost',
      'discardedByAffected',
      'discardedGreatest',
      'discardedTypeCount',
      'landCardsToGraveyard',
    ];
  if (e?.kind === 'mill') return ['milledValue', 'milledCreature', 'milledLand'];
  if (e?.kind === 'dealDamage') return ['damageDealt', 'excessDamageDealt', 'objectsDamaged'];
  // CR 120.10 (The Last Agni Kai): one fight produces the excess damage dealt to the creature it was against.
  if (e?.kind === 'fight' && e.pairing === undefined) return ['excessDamageDealt'];
  // Federation Fleet group D (CR 122.6, 608.2c): "If you put two or more +1/+1 counters on creatures this way".
  if (e?.kind === 'addCounters') return ['countersPut'];
  // "You may reveal the top card of your library. Draw a card if it's an artifact card": what the effect done for a card of the kind produced.
  if (e?.kind === 'revealTop' && e.onMatch !== undefined) return thisWayProduced(e.onMatch);
  if (
    e?.kind === 'removeAllCounters' ||
    e?.kind === 'removeChosenCounters' ||
    e?.kind === 'removeCounters'
  ) {
    return ['countersRemoved'];
  }
  // Oversimplify: the creatures an exile really exiled, by controller.
  if (e?.kind === 'exile')
    return [
      'exiledPowerOwn',
      'exiledCreatures',
      'exiledCreaturesLeft',
      'exiledCreatureCards',
      'exiledArtifactOrLandCards',
    ];
  // Journey to the Lost City (CR 608.2c): the creature cards `exileTop` exiled from a library are "creature cards among those cards".
  if (e?.kind === 'exileTop') {
    return ['exiledCreatureCards', 'exiledTopLandCards', 'exiledTopNonlandCards'];
  }
  // Lorehold group 1: "If you search your library this way, shuffle."
  if (e?.kind === 'search') return ['searched'];
  // Disorienting Choice: "if one or more of the chosen permanents are still on the battlefield".
  if (e?.kind === 'controllersMayExile') return ['chosenStillOnBattlefield'];
  // Havoc Eater (CR 701.15a): "the total power of creatures goaded this way".
  if (e?.kind === 'goad') return ['goadedPower', 'goadedCount'];
  // Alexander, Ship's Fool (CR 701.20a): "the greatest mana value among cards revealed this way".
  if (e?.kind === 'revealTopCard') return ['revealedGreatest'];
  // D-210: what the players asked do is counted whether or not anyone accepts (the counts are 0 then).
  // "Discard a card or sacrifice a permanent" (Eumidian Wastewaker): what the declined (otherwise) effect does is counted too.
  if (e?.kind === 'playersMay') {
    return [
      // Tempt with Bunnies (CR 101.4): "for each opponent who does": the players who accepted.
      'playersAccepted',
      ...thisWayProduced(e.effect),
      ...(e.otherwise === undefined ? [] : thisWayProduced(e.otherwise)),
    ];
  }
  // CR 608.2c (Travel Through Caradhras): "For each Redhorn Pass vote, search ...": what the repeated effect does is counted each time it is done (0 for a number of 0).
  if (e?.kind === 'repeat') return thisWayProduced(e.effect);
  // "You may discard all the cards in your hand. If you do, draw that many cards": a declined offer counts 0.
  if (e?.kind === 'may') return thisWayProduced(e.effect);
  return [];
}

export const PLAYER_STATS = ['life', 'cardsInHand', 'creatures', 'lands', 'radCounters'];

/** The scope of an amount that reads the game only (a condition, a cost reduction): no target, no X, the permanent's own `this`. */
const NO_SCOPE: Scope = {
  owner: 'ability',
  targets: new Map(),
  xAllowed: false,
  checkAbility: () => undefined,
  checkContinuous: () => undefined,
  checkEffectExt: () => false,
};

/**
 * The object an amount reads a value of (a power, a toughness, counters): a selector reference, or the permanent a
 * trigger is about ("that creature's toughness", D-131; last-known information once it has left, CR 113.7a).
 */
function checkAmountObject(
  ref: ObjectRef,
  path: string,
  scope: Scope,
  out: Out,
  /** D-179: a mana value is the one stat a spell has (CR 202.3), so `manaValueOf` may read the spell that caused a cast trigger. */
  spellSubject = false,
): void {
  if (kindOf(ref) === 'triggerSubject') {
    checkSubjectRef(
      ref,
      spellSubject && scope.triggerSubject === 'stack' ? 'stack' : 'permanent',
      path,
      scope,
      out,
    );
  } else if (kindOf(ref) === 'eachObject') {
    if (scope.eachObject !== true) {
      issue(out, path, "'eachObject' is only read in the count of an addCounters with perObject");
    }
  } else if (kindOf(ref) === 'sacrificedCost') checkSacrificedCost(path, scope, out);
  else if (kindOf(ref) === 'discardedCost') {
    // CR 602.2b, 701.9a (Mercurial Chemister): the card the cost of the activated ability discarded, read in an amount.
    if (scope.discardedCost !== true) {
      issue(
        out,
        path,
        "'discardedCost' needs an activated ability whose cost discards cards from the hand (and is read only in an amount)",
      );
    }
  } else if (kindOf(ref) === 'sacrificed') checkSacrificedEarlier(path, scope, out);
  else if (kindOf(ref) === 'movedFrom') {
    // CR 608.2h, 113.7a (First Responder): the objects an effect before it moved, as they last were where they were.
    if (scope.movedAvailable !== true) {
      issue(
        out,
        path,
        "'movedFrom' needs an exile, destroy or moveToZone effect before it in the sequence (and is read only in an amount)",
      );
    }
  } else checkRef(ref, 'object', path, scope, out);
}

/** "That creature", the permanent an earlier sacrifice of the same resolution sacrificed (D-177): read in an amount, after the `sacrifice` or in the reflexive ability after it. */
function checkSacrificedEarlier(path: string, scope: Scope, out: Out): void {
  if (scope.sacrificedEarlier !== true) {
    issue(
      out,
      path,
      "'sacrificed' needs a sacrifice effect before it in the sequence, or before the reflexive trigger it is in (and is read only in an amount)",
    );
  }
}

/** "The sacrificed creature" (D-133): read in the effect of an activated ability whose cost sacrifices something, or of a spell whose additional cost sacrifices a permanent (CR 118.8). */
function checkSacrificedCost(path: string, scope: Scope, out: Out): void {
  if (scope.sacrificedCost !== true) {
    issue(
      out,
      path,
      "'sacrificedCost' needs an activated ability whose cost sacrifices a permanent, or a spell whose additional cost does (and is read only in an amount)",
    );
  }
}

/**
 * The amounts a condition or a cost reduction may read (D-131): what the game says right now with no target, X,
 * trigger subject or earlier instruction to read. Counts of objects, aggregates, devotion, the colors of the
 * commanders, the counters on this very permanent, opponents with more of something, and arithmetic on those.
 */
export function checkStateAmount(a: Amount, path: string, out: Out, label: string): void {
  if (typeof a === 'number') {
    if (!isCount(a)) issue(out, path, `amount ${a} must be a non-negative integer`);
    return;
  }
  switch (a?.kind) {
    case 'countOf':
    case 'greatestCountOfAnOpponent':
    case 'greatestCardsDrawnByAnOpponent':
    case 'aggregate':
    case 'devotion':
    case 'commanderColors':
    case 'commanderManaValue':
    case 'commanderCasts':
    case 'partySize':
    case 'suspendedCards':
    case 'opponentsPoisonCounters':
    case 'radCounters':
    // CR 122.1: the experience counters of the controller, read as the amount is.
    case 'experienceCounters':
    case 'countersOnPlayers':
    case 'cardTypesAmong':
    case 'differentManaValuesAmong':
    case 'differentNamesAmong':
    case 'differentPowersAmong':
    case 'creatureTypesAmong':
    case 'planeswalkerTypesAmong':
    case 'basicLandTypesAmong':
    case 'greatestSharedCreatureType':
    case 'colorsAmong':
    case 'opponentsWithMore':
    case 'chosenPlayerLead':
    case 'statGapToMost':
    case 'opponentCount':
    case 'opponentsAttackedThisCombat':
    case 'enlistedPower':
    case 'creaturesAttackedThisTurn':
    case 'creaturesDealtCombatDamageThisTurn':
    case 'opponentsAttackedThisTurn':
    case 'opponentsCombatDamagedThisTurn':
    case 'energyPaidOrLostThisTurn':
    case 'lifeGainedThisTurn':
    case 'controllerLifeLostThisTurn':
    case 'opponentsLifeLostThisTurn':
    case 'lifeBelowStarting':
    case 'lifeGainedOrLostThisTurn':
    case 'enteredThisTurn':
    case 'diedThisTurn':
    // CR 120.3 (Impact Resonance): the damage of the turn so far, read when the amount is.
    case 'greatestDamageThisTurn':
    // CR 120.3 (Chandra's Incinerator): the damage dealt to the players so far this turn.
    case 'damageDealtToThisTurn':
    case 'timesSquadPaid':
    // CR 702.140c, 730.2: the permanent's own merges, read as the condition is checked.
    case 'timesMutated':
    // CR 121.1, 603.4 (Lyra, Tolarian Archangel): "if you've drawn three or more cards this turn": the controller's own count, read as the ability triggers and resolves.
    case 'cardsDrawnThisTurn':
      checkAmount(a, path, NO_SCOPE, out);
      break;
    case 'countersOn':
      if (kindOf(a.of) !== 'this') {
        issue(out, `${path}.of`, `${label} reads the counters on this permanent only`);
      }
      checkAmount(a, path, NO_SCOPE, out);
      break;
    case 'asCast':
      checkAmount(a, path, NO_SCOPE, out);
      break;
    case 'half':
    case 'multiple':
      checkAmount({ ...a, of: 0 }, path, NO_SCOPE, out);
      checkStateAmount(a.of, `${path}.of`, out, label);
      break;
    case 'extreme':
      // CR 608.2c (Valiant Changeling: "can't reduce ... by more than {5}"): the lesser or the greater of amounts that each read the game as it is now.
      checkAmount({ ...a, of: [0, 0] }, path, NO_SCOPE, out);
      if (Array.isArray(a.of)) {
        a.of.forEach((part, i) => {
          checkStateAmount(part, `${path}.of[${i}]`, out, label);
        });
      }
      break;
    case 'sum':
      checkAmount({ ...a, of: [0, 0] }, path, NO_SCOPE, out);
      if (Array.isArray(a.of)) {
        a.of.forEach((part, i) => {
          checkStateAmount(part, `${path}.of[${i}]`, out, label);
        });
      }
      break;
    default:
      issue(
        out,
        path,
        `${label} reads what the game says now (a count, a greatest or total, devotion, ...), not ${kindOf(a)}`,
      );
  }
}

/** D-183: the card type of the source of the mana an amount counts, when it names one: a card type of CR 205.2a, in lower case. */
export function checkManaSpentType(
  type: string | undefined,
  path: string,
  out: Out,
  snow?: unknown,
): void {
  // Cataclysmic Prospecting (CR 205.3i): "for each mana from a Desert": or a land type, the source being that land.
  if (type !== undefined && !isOneOf(type, CARD_TYPES) && !isOneOf(type, LAND_TYPES)) {
    issue(out, path, `fromType is a card type or a land type, not ${JSON.stringify(type)}`);
  }
  // D-260: "for each {S} spent" is the mana of snow sources, a different cut of the mana spent than a card type of the source.
  if (snow !== undefined && (snow !== true || type !== undefined)) {
    issue(out, path, 'snow is true and is not given with fromType');
  }
}

export function checkAmount(a: Amount, path: string, scope: Scope, out: Out): void {
  if (typeof a === 'number') {
    if (!isCount(a)) issue(out, path, `amount ${a} must be a non-negative integer`);
    return;
  }
  switch (a?.kind) {
    case 'tappedAsCostPower':
      // CR 702.184a (Station): the power of the creature tapped for the cost, read when the ability resolves.
      if (scope.tappedCost !== true) {
        issue(
          out,
          path,
          "'tappedAsCostPower' needs an activated ability whose cost taps permanents (a tapPermanents cost)",
        );
      }
      break;
    case 'countersRemovedAsCost':
      // CR 602.2b (Geometric Nexus): the counters the cost took off the source, read when the ability resolves.
      if (scope.removedCost !== true) {
        issue(
          out,
          path,
          "'countersRemovedAsCost' needs an activated ability whose cost removes all the counters of a kind (a removeAllCounters cost)",
        );
      }
      break;
    case 'x':
      if (!scope.xAllowed)
        issue(out, path, 'X is used but nothing in this ability or spell has an X');
      break;
    case 'coinFlipsMade':
    case 'coinFlipsWon':
    case 'coinFlipsHeads':
    case 'coinFlipsLost':
    case 'chosenNumber':
      // CR 705.2, 608.2d (Yusri, Squee's Revenge, Ral Zarek): read from the flips and the choice of this resolution, 0 where there were none.
      break;
    case 'dieResult':
      // CR 706.2 (Galadriel group 3): "Scry X, where X is the result": the die rolled earlier in the same sequence (`scope.dieSides` is set after a `rollDie`).
      if (scope.dieSides === undefined && scope.fixedDie !== true) {
        issue(
          out,
          path,
          'dieResult needs a rollDie before it in the same sequence (the result of the roll is what it reads)',
        );
      }
      break;
    case 'manaSpentOnAbility':
      // CR 601.2h, 602.2b (Mr. House): the mana spent to activate the ability that resolves; a spell reads `manaSpent`.
      if (scope.owner !== 'ability') {
        issue(out, path, 'manaSpentOnAbility is read in the effect of an ability');
      }
      if (a.fromType !== undefined && (typeof a.fromType !== 'string' || a.fromType === '')) {
        issue(out, `${path}.fromType`, 'fromType is a card type or subtype');
      }
      break;
    case 'diceResultCount':
      // CR 706.1 (Luck Bobblehead): the dice rolled together earlier in the same sequence.
      if (scope.diceRolled !== true) {
        issue(
          out,
          path,
          'diceResultCount needs a rollDie with dice before it in the same sequence',
        );
      }
      if (!diceMatchOk(a.match)) {
        issue(out, `${path}.match`, 'match is even: true, or equals a die result from 1');
      }
      break;
    case 'otherDieResult':
      // CR 706.3 (Reckless Endeavor): "the other result" of the two dice rolled earlier in the same sequence.
      if (scope.otherDie !== true) {
        issue(
          out,
          path,
          'otherDieResult needs a rollDie of two dice before it in the same sequence (the result not chosen)',
        );
      }
      break;
    case 'aurasAttachedToTriggerSubject':
      // CR 603.10a, 113.7a (D-654): the Auras that were attached to the permanent the trigger is about as it left.
      if (scope.triggerSubject !== 'permanent') {
        issue(
          out,
          path,
          "'aurasAttachedToTriggerSubject' needs a trigger whose subject is a permanent",
        );
      }
      if (a.controlledBy !== 'you')
        issue(out, `${path}.controlledBy`, "controlledBy must be 'you'");
      break;
    case 'enteredX':
      // CR 107.3m (Hylda group 3): only the enters trigger of the permanent itself reads the X of the spell it came from (the card's {X} is checked with the face).
      if (scope.entersX !== true) {
        issue(
          out,
          path,
          "'enteredX' needs a triggered ability whose trigger is this permanent entering the battlefield",
        );
      }
      break;
    case 'monstrousX':
      // CR 701.37c: only the becomes monstrous trigger of the permanent itself reads the X of its monstrosity (the face must have a `monstrosity` effect: checked with the face).
      if (scope.monstrousX !== true) {
        issue(
          out,
          path,
          "'monstrousX' needs a triggered ability whose trigger is this permanent becoming monstrous",
        );
      }
      break;
    case 'turnedUpX':
      // CR 702.37e, 107.3: only the turned face up trigger of the permanent itself reads the X of its morph cost (the face must have a morph cost with an {X}: checked with the face).
      if (scope.turnedUpX !== true) {
        issue(
          out,
          path,
          "'turnedUpX' needs a triggered ability whose trigger is this permanent being turned face up",
        );
      }
      break;
    case 'lifePaidAsEntered':
      // CR 119.4, 614.12: the face must pay life as it enters (`chosenIssues` checks it with the other entry-time choices).
      break;
    case 'attackersGreatestPower':
    case 'attackersTotalPower':
      // CR 508.1: the creatures of the attack event of an `attackBatch` trigger (`scope.triggerAttacked` is set only there).
      if (scope.triggerAttacked !== true) {
        issue(
          out,
          path,
          `${a.kind} reads the creatures of an attackBatch trigger: it is only valid in the effect of one`,
        );
      }
      break;
    case 'greatestAmongSacrificed':
      // CR 701.21a: the permanents an earlier `sacrifice` of the same resolution made players sacrifice.
      if (a.stat !== 'power' && a.stat !== 'toughness') {
        issue(out, `${path}.stat`, "greatestAmongSacrificed reads 'power' or 'toughness'");
      }
      if (scope.sacrificedEarlier !== true) {
        issue(
          out,
          path,
          "'greatestAmongSacrificed' needs a sacrifice effect before it in the sequence, or before the reflexive trigger it is in",
        );
      }
      break;
    case 'manaValueOf':
    case 'colorsOf':
      checkAmountObject(a.of, `${path}.of`, scope, out, true);
      if (a.kind === 'manaValueOf' && a.total !== undefined && a.total !== true) {
        issue(out, `${path}.total`, 'total must be true when present');
      }
      break;
    case 'shortfall':
      // D-151: a positive whole number less the mana value of what an earlier effect moved or the like.
      if (!isCount(a.limit) || a.limit < 1) {
        issue(out, `${path}.limit`, 'limit must be a positive integer');
      }
      checkAmountObject(a.of, `${path}.of`, scope, out);
      break;
    case 'powerOf':
    case 'basePowerOf':
    case 'toughnessOf':
    case 'countersOn':
      checkAmountObject(a.of, `${path}.of`, scope, out);
      if (
        a.kind === 'countersOn' &&
        a.counter !== undefined &&
        (typeof a.counter !== 'string' || a.counter === '')
      ) {
        issue(out, `${path}.counter`, 'counter name must be non-empty');
      }
      if (
        a.kind === 'countersOn' &&
        a.kinds !== undefined &&
        (a.kinds !== true || a.counter !== undefined)
      ) {
        issue(out, `${path}.kinds`, 'kinds is true and goes without a counter kind');
      }
      if (
        a.kind === 'countersOn' &&
        a.minus !== undefined &&
        (a.kinds !== undefined || !isCount(a.minus) || a.minus < 1)
      ) {
        issue(out, `${path}.minus`, 'minus is a positive whole number and goes without kinds');
      }
      break;
    case 'aggregate':
      // D-131: the greatest or the total of a stat over the objects a filter matches.
      if (!isOneOf(a.how, ['greatest', 'total'])) {
        issue(
          out,
          `${path}.how`,
          `an aggregate is "greatest" or "total", not ${JSON.stringify(a.how)}`,
        );
      }
      if (!isOneOf(a.stat, ['power', 'toughness', 'manaValue', 'counters'])) {
        issue(out, `${path}.stat`, `unknown stat ${JSON.stringify(a.stat)}`);
      }
      // CR 122.1: a counter kind narrows the stat `counters` only.
      if (
        a.counter !== undefined &&
        (a.stat !== 'counters' || typeof a.counter !== 'string' || a.counter === '')
      ) {
        issue(
          out,
          `${path}.counter`,
          'a counter kind goes with the stat "counters" and is a counter name',
        );
      }
      if (a.filter === undefined || a.filter === null) {
        issue(out, `${path}.filter`, 'an aggregate needs a filter');
      } else if (a.filter.controlledBy !== undefined) {
        // Death Toll deck, group D (CR 109.4, 608.2c): "the greatest power among creatures they control": the player is a target the effect declared, read as the amount
        // is worked out (with the targets), as a count's is; a player named any other way is not read here.
        const { controlledBy, ...rest } = a.filter;
        if (kindOf(controlledBy) !== 'target') {
          issue(
            out,
            `${path}.filter.controlledBy`,
            'an aggregate names the player whose objects it reads by a target of the ability or spell (controlledBy: target)',
          );
        } else {
          checkPlayerSelector(controlledBy, `${path}.filter.controlledBy`, scope, out);
        }
        if (rest.controller !== undefined) {
          issue(
            out,
            `${path}.filter.controller`,
            'controlledBy replaces controller: set one of them',
          );
        }
        checkFilter(rest, `${path}.filter`, out);
      } else {
        checkFilter(a.filter, `${path}.filter`, out);
      }
      // Benthic Anomaly (CR 608.2c): "the total power of those creatures": the permanents an earlier `chooseObjects` remembered; the filter is then empty.
      if (a.chosen !== undefined) {
        if (typeof a.chosen !== 'string' || !scope.chosenObjects?.has(a.chosen)) {
          issue(out, `${path}.chosen`, "'chosen' needs an earlier chooseObjects instruction");
        }
        if (
          a.filter !== undefined &&
          a.filter !== null &&
          Object.keys(a.filter as object).length > 0
        ) {
          issue(out, `${path}.filter`, 'an aggregate of the chosen objects has an empty filter');
        }
      }
      // Command the Dreadhorde (CR 202.3, 608.2b): "the total mana value of those cards": the targets of one slot of the ability or spell; the filter is then empty.
      if (a.targets !== undefined) {
        if (typeof a.targets !== 'string') {
          issue(out, `${path}.targets`, "'targets' names a target slot of the ability or spell");
        } else {
          checkRef({ kind: 'target', id: a.targets }, 'object', `${path}.targets`, scope, out);
        }
        if (a.chosen !== undefined) {
          issue(
            out,
            `${path}.targets`,
            'an aggregate reads the chosen objects or the targets of a slot, not both',
          );
        }
        if (
          a.filter !== undefined &&
          a.filter !== null &&
          Object.keys(a.filter as object).length > 0
        ) {
          issue(out, `${path}.filter`, 'an aggregate of the targets of a slot has an empty filter');
        }
      }
      break;
    case 'cardTypesAmong':
      // D-518: the distinct card types among the cards a filter matches in a zone outside the battlefield and the stack.
      if (a.filter === undefined || a.filter === null) {
        issue(out, `${path}.filter`, 'cardTypesAmong needs a filter');
      } else {
        checkFilter(a.filter, `${path}.filter`, out);
        if (
          filterSome(
            a.filter,
            (f) => f.zone === undefined || f.zone === 'battlefield' || f.zone === 'stack',
          )
        ) {
          issue(
            out,
            `${path}.filter.zone`,
            'cardTypesAmong counts the card types of cards in a zone (a graveyard, exile, the hand or the library)',
          );
        }
        if (
          filterSome(
            a.filter,
            (f) => readsCombatOrSource(f) || f.power !== undefined || f.toughness !== undefined,
          )
        ) {
          issue(
            out,
            `${path}.filter`,
            'cardTypesAmong cannot read the combat, the source power, power or toughness',
          );
        }
      }
      // Matzalantli: "permanent types among cards": only the permanent card types are counted.
      if (a.permanentOnly !== undefined && a.permanentOnly !== true) {
        issue(out, `${path}.permanentOnly`, 'permanentOnly is true or left out');
      }
      // Happily Ever After: a second filter, of a zone it names itself (the battlefield too), whose types are counted with the first one's.
      if (a.also !== undefined) {
        if (a.also === null) {
          issue(out, `${path}.also`, 'also is a filter');
        } else {
          checkFilter(a.also, `${path}.also`, out);
          if (filterSome(a.also, (f) => f.zone === undefined || f.zone === 'stack')) {
            issue(out, `${path}.also.zone`, 'also names a zone, not the stack');
          }
          if (
            filterSome(
              a.also,
              (f) => readsCombatOrSource(f) || f.power !== undefined || f.toughness !== undefined,
            )
          ) {
            issue(
              out,
              `${path}.also`,
              'cardTypesAmong cannot read the combat, the source power, power or toughness',
            );
          }
        }
      }
      break;
    case 'creatureTypesAmong':
      // CR 205.3m (Valiant Changeling): the distinct creature types among the battlefield permanents a filter matches; no combat, source power, power or toughness is read.
      if (a.filter === undefined || a.filter === null) {
        issue(out, `${path}.filter`, 'creatureTypesAmong needs a filter');
      } else {
        checkFilter(a.filter, `${path}.filter`, out);
        if (filterSome(a.filter, (f) => f.zone !== undefined && f.zone !== 'battlefield')) {
          issue(
            out,
            `${path}.filter.zone`,
            'creatureTypesAmong counts the creature types of permanents on the battlefield',
          );
        }
        if (
          filterSome(
            a.filter,
            (f) => readsCombatOrSource(f) || f.power !== undefined || f.toughness !== undefined,
          )
        ) {
          issue(
            out,
            `${path}.filter`,
            'creatureTypesAmong cannot read the combat, the source power, power or toughness',
          );
        }
      }
      break;
    case 'planeswalkerTypesAmong':
      // CR 205.3j (Tam, the Possibility): the distinct planeswalker types among the battlefield permanents a filter matches; no combat, source power, power or toughness is read.
      if (a.filter === undefined || a.filter === null) {
        issue(out, `${path}.filter`, 'planeswalkerTypesAmong needs a filter');
      } else {
        checkFilter(a.filter, `${path}.filter`, out);
        if (filterSome(a.filter, (f) => f.zone !== undefined && f.zone !== 'battlefield')) {
          issue(
            out,
            `${path}.filter.zone`,
            'planeswalkerTypesAmong counts the planeswalker types of permanents on the battlefield',
          );
        }
        if (
          filterSome(
            a.filter,
            (f) => readsCombatOrSource(f) || f.power !== undefined || f.toughness !== undefined,
          )
        ) {
          issue(
            out,
            `${path}.filter`,
            'planeswalkerTypesAmong cannot read the combat, the source power, power or toughness',
          );
        }
      }
      break;
    case 'basicLandTypesAmong':
      // CR 205.3i (Domain): the distinct basic land types among the battlefield permanents a filter matches; no combat, source power, power or toughness is read.
      if (a.filter === undefined || a.filter === null) {
        issue(out, `${path}.filter`, 'basicLandTypesAmong needs a filter');
      } else {
        checkFilter(a.filter, `${path}.filter`, out);
        if (filterSome(a.filter, (f) => f.zone !== undefined && f.zone !== 'battlefield')) {
          issue(
            out,
            `${path}.filter.zone`,
            'basicLandTypesAmong counts the basic land types of permanents on the battlefield',
          );
        }
        if (
          filterSome(
            a.filter,
            (f) => readsCombatOrSource(f) || f.power !== undefined || f.toughness !== undefined,
          )
        ) {
          issue(
            out,
            `${path}.filter`,
            'basicLandTypesAmong cannot read the combat, the source power, power or toughness',
          );
        }
      }
      break;
    case 'counterKindsAmong':
      // CR 122.1 (Perrie, the Pulverizer): the distinct kinds of counter among the battlefield permanents a filter matches; no combat, source power, power or toughness is read.
      if (a.filter === undefined || a.filter === null) {
        issue(out, `${path}.filter`, 'counterKindsAmong needs a filter');
      } else {
        checkFilter(a.filter, `${path}.filter`, out);
        if (filterSome(a.filter, (f) => f.zone !== undefined && f.zone !== 'battlefield')) {
          issue(
            out,
            `${path}.filter.zone`,
            'counterKindsAmong counts the kinds of counter of permanents on the battlefield',
          );
        }
        if (
          filterSome(
            a.filter,
            (f) => readsCombatOrSource(f) || f.power !== undefined || f.toughness !== undefined,
          )
        ) {
          issue(
            out,
            `${path}.filter`,
            'counterKindsAmong cannot read the combat, the source power, power or toughness',
          );
        }
      }
      break;
    case 'eachKindCount':
      // CR 122.1 (Denry Klin): the number of counters of the kind a `forEachCounterKind` is going through, read only in its body.
      if (scope.eachKind !== true) {
        issue(out, path, "'eachKindCount' is only read in the body of a forEachCounterKind");
      }
      break;
    case 'greatestSharedCreatureType':
      // CR 205.3m (Skemfar Shadowsage): the most creatures sharing a creature type among the battlefield permanents a filter matches; no combat, source power, power or toughness is read.
      if (a.filter === undefined || a.filter === null) {
        issue(out, `${path}.filter`, 'greatestSharedCreatureType needs a filter');
      } else {
        checkFilter(a.filter, `${path}.filter`, out);
        if (filterSome(a.filter, (f) => f.zone !== undefined && f.zone !== 'battlefield')) {
          issue(
            out,
            `${path}.filter.zone`,
            'greatestSharedCreatureType counts the creatures on the battlefield',
          );
        }
        if (
          filterSome(
            a.filter,
            (f) => readsCombatOrSource(f) || f.power !== undefined || f.toughness !== undefined,
          )
        ) {
          issue(
            out,
            `${path}.filter`,
            'greatestSharedCreatureType cannot read the combat, the source power, power or toughness',
          );
        }
      }
      break;
    case 'differentNamesAmong':
      // Issue 101 (CR 201.2): the distinct names among the battlefield permanents a filter matches; no combat, source power, power or toughness is read.
      if (a.filter === undefined || a.filter === null) {
        issue(out, `${path}.filter`, 'differentNamesAmong needs a filter');
      } else {
        checkFilter(a.filter, `${path}.filter`, out);
        if (filterSome(a.filter, (f) => f.zone !== undefined && f.zone !== 'battlefield')) {
          issue(
            out,
            `${path}.filter.zone`,
            'differentNamesAmong counts the names of permanents on the battlefield',
          );
        }
        if (
          filterSome(
            a.filter,
            (f) => readsCombatOrSource(f) || f.power !== undefined || f.toughness !== undefined,
          )
        ) {
          issue(
            out,
            `${path}.filter`,
            'differentNamesAmong cannot read the combat, the source power, power or toughness',
          );
        }
      }
      break;
    case 'differentPowersAmong':
      // CR 208.1 (Augur of Autumn): the distinct powers among the battlefield permanents a filter matches; no combat, source power, power or toughness filter is read.
      if (a.filter === undefined || a.filter === null) {
        issue(out, `${path}.filter`, 'differentPowersAmong needs a filter');
      } else {
        checkFilter(a.filter, `${path}.filter`, out);
        if (filterSome(a.filter, (f) => f.zone !== undefined && f.zone !== 'battlefield')) {
          issue(
            out,
            `${path}.filter.zone`,
            'differentPowersAmong counts the powers of permanents on the battlefield',
          );
        }
        if (
          filterSome(
            a.filter,
            (f) => readsCombatOrSource(f) || f.power !== undefined || f.toughness !== undefined,
          )
        ) {
          issue(
            out,
            `${path}.filter`,
            'differentPowersAmong cannot read the combat, the source power, power or toughness',
          );
        }
      }
      break;
    case 'colorsAmong':
      // CR 105.2 (Vivid): the colors among the battlefield permanents a filter matches; no combat, source power, power or toughness is read.
      if (a.filter === undefined || a.filter === null) {
        issue(out, `${path}.filter`, 'colorsAmong needs a filter');
      } else {
        checkFilter(a.filter, `${path}.filter`, out);
        if (filterSome(a.filter, (f) => f.zone !== undefined && f.zone !== 'battlefield')) {
          issue(
            out,
            `${path}.filter.zone`,
            'only permanents on the battlefield have their colors counted',
          );
        }
        if (
          filterSome(
            a.filter,
            (f) => readsCombatOrSource(f) || f.power !== undefined || f.toughness !== undefined,
          )
        ) {
          issue(
            out,
            `${path}.filter`,
            'colorsAmong cannot read the combat, the source power, power or toughness',
          );
        }
      }
      break;
    case 'differentManaValuesAmong':
      // Issue 121 (CR 202.3): the distinct mana values among the cards a filter matches in a zone outside the battlefield and the stack.
      if (a.filter === undefined || a.filter === null) {
        issue(out, `${path}.filter`, 'differentManaValuesAmong needs a filter');
      } else {
        checkFilter(a.filter, `${path}.filter`, out);
        if (
          a.filter.zone === undefined ||
          filterSome(a.filter, (f) => f.zone === 'battlefield' || f.zone === 'stack')
        ) {
          issue(
            out,
            `${path}.filter.zone`,
            'differentManaValuesAmong counts the mana values of cards in a zone (a graveyard, exile, the hand or the library)',
          );
        }
        if (
          filterSome(
            a.filter,
            // CR 607.2a (Azor's Gateway): "cards exiled with ~" reads the cards the source remembers, which the context of the ability carries.
            (f) => {
              const { exiledWithSource: _linked, ...rest } = f;
              return (
                readsCombatOrSource(rest) || f.power !== undefined || f.toughness !== undefined
              );
            },
          )
        ) {
          issue(
            out,
            `${path}.filter`,
            'differentManaValuesAmong cannot read the combat, the source power, power or toughness',
          );
        }
      }
      break;
    case 'devotion':
      // CR 700.5: devotion to one or more of the five colors (colorless mana symbols are not a color).
      checkEnumList(out, `${path}.colors`, a.colors, COLORS, 'color');
      if (a.colors === undefined) issue(out, `${path}.colors`, 'devotion needs at least one color');
      break;
    case 'commanderColors':
      break;
    case 'chosenValue':
      // CR 608.2d (Stinging Study): only after a `chooseCommanderValue` of the same sequence.
      if (scope.chosenValue !== true) {
        issue(
          out,
          path,
          'chosenValue is only read after a chooseCommanderValue effect of the same sequence',
        );
      }
      break;
    case 'commanderManaValue':
      // CR 903.3, 108.3 (Visions of Glory): the zones the commanders must be in: the battlefield and/or the command zone.
      if (
        a.zones !== undefined &&
        (!Array.isArray(a.zones) ||
          a.zones.length === 0 ||
          a.zones.some((z) => z !== 'battlefield' && z !== 'command'))
      ) {
        issue(
          out,
          `${path}.zones`,
          'the zones of a commander are the battlefield and the command zone',
        );
      }
      // CR 903.3 (Command Chair): the commanders the controller controls are permanents, so no zone is named beside it.
      if (a.controlled !== undefined && (a.controlled !== true || a.zones !== undefined)) {
        issue(out, `${path}.controlled`, 'controlled is true and names no zones');
      }
      break;
    case 'commanderCasts':
      // CR 903.8, 601.2f (Myth Unbound): `of: 'spell'` belongs to the amount of a cost reduction by a filter, which `checkCostReduction` allows before it gets here.
      if (a.of === 'spell')
        issue(out, `${path}.of`, "of 'spell' is read only in a cost reduction of other spells");
      // CR 903.8: "they've cast": the player a selector names, which may be a target of the effect.
      if (a.player !== undefined) {
        if (a.of !== undefined) issue(out, `${path}.player`, 'player and of are two readings');
        checkPlayerSelector(a.player, `${path}.player`, scope, out);
        checkSinglePlayer(a.player, `${path}.player`, 'commanderCasts', out);
      }
      break;
    case 'lifeTotalOf':
      // Issue 497: several players only where the amount is read per affected player ("a third of their life", Dire Fleet Ravager: the same selector as the gainLife/loseLife, `life-amounts.ts`).
      checkPlayerSelector(a.player, `${path}.player`, scope, out);
      if (
        selectsSeveralPlayers(a.player) &&
        JSON.stringify(a.player) !== JSON.stringify(scope.lifeAffected)
      ) {
        checkSinglePlayer(a.player, `${path}.player`, 'lifeTotalOf', out);
      }
      break;
    case 'greatestLifeTotal':
    case 'lifeTotalDifference':
      checkPlayerSelector(a.players, `${path}.players`, scope, out);
      break;
    case 'cardsInLibraryOf':
      // CR 401.1, 701.17a: several players only where the amount is read per player a `mill` affects ("half their library", Singularity Rupture).
      checkPlayerSelector(a.player, `${path}.player`, scope, out);
      if (
        selectsSeveralPlayers(a.player) &&
        JSON.stringify(a.player) !== JSON.stringify(scope.millAffected)
      ) {
        checkSinglePlayer(a.player, `${path}.player`, 'cardsInLibraryOf', out);
      }
      break;
    case 'radCounters':
      // CR 122.1i, 728.1: the rad counters of the players a selector names, read as the amount is (a static ability's power or toughness refuses it, `checkStateAmount`).
      checkPlayerSelector(a.players, `${path}.players`, scope, out);
      break;
    case 'greatestCountOfAnOpponent':
      // CR 109.4: the objects each opponent controls, one opponent at a time: the filter names no player and no zone but the battlefield.
      if (a.filter === undefined || a.filter === null) {
        issue(out, `${path}.filter`, 'greatestCountOfAnOpponent needs a filter');
      } else {
        if (
          a.filter.controller !== undefined ||
          a.filter.controlledBy !== undefined ||
          a.filter.owner !== undefined
        ) {
          issue(
            out,
            `${path}.filter`,
            'the controller of a greatest count among opponents is each opponent in turn: the filter names none',
          );
        }
        if (a.filter.zone !== undefined && a.filter.zone !== 'battlefield') {
          issue(out, `${path}.filter.zone`, 'only permanents have a controller');
        }
        checkFilter(a.filter, `${path}.filter`, out);
      }
      if (a.anyPlayer !== undefined && a.anyPlayer !== true) {
        issue(out, `${path}.anyPlayer`, 'anyPlayer is true or absent');
      }
      break;
    case 'damageDealtToThisTurn':
      checkPlayerSelector(a.player, `${path}.player`, scope, out);
      break;
    case 'playerCount':
      // CR 102.1: the number of players a selector names, read as the amount is read.
      checkPlayerSelector(a.of, `${path}.of`, scope, out);
      break;
    case 'poisonShortfall':
      // CR 122.1, 107.1b: a positive whole number less a player's poison counters, read as the instruction runs.
      if (!isCount(a.limit) || a.limit < 1) {
        issue(out, `${path}.limit`, 'limit must be a positive integer');
      }
      checkPlayerSelector(a.player, `${path}.player`, scope, out);
      checkSinglePlayer(a.player, `${path}.player`, 'poisonShortfall', out);
      break;
    case 'partySize':
      // CR 700.8 (Archpriest of Iona): the controller's own party now; valid wherever an amount of an effect is.
      break;
    case 'suspendedCards':
      // CR 702.62b: the controller's suspended cards now.
      break;
    case 'experienceCounters':
      // CR 122.1 (Meren of Clan Nel Toth): the controller's own experience counters now; valid wherever an amount of an effect is (statics refuse it in `checkStateAmount`).
      break;
    case 'countersOnPlayers':
      // CR 122.1 (Lumbering Megasloth): every player's counters now; valid wherever an amount of an effect is.
      break;
    case 'energyCounters':
      // CR 107.14, 122.1 (Razorfield Ripper): the controller's own energy counters now, as `experienceCounters` is.
      break;
    case 'greatestDamageThisTurn':
      // CR 120.3 (Impact Resonance): a total of the turn so far; valid wherever an amount of an effect is.
      break;
    case 'cardsDiscardedThisTurn':
      // CR 701.9a (Living Laser): the controller's own count this turn; valid wherever an amount of an effect is (statics refuse it in `checkStateAmount`).
      break;
    case 'cardsDrawnThisTurn':
      // D-450 (CR 121.1): the controller's own count this turn; valid wherever an amount of an effect is (statics refuse it in `checkStateAmount`).
      break;
    case 'cardsToGraveyardThisTurn':
      // Issue 102 (CR 404.1): the controller's own cards put into a graveyard this turn from the hand and/or the library (statics refuse it in `checkStateAmount`).
      if (a.anywhere !== undefined) {
        // Fraying Sanity: every zone, the enchanted player's cards.
        if (a.anywhere !== 'enchantedPlayer')
          issue(out, `${path}.anywhere`, 'anywhere names the enchanted player');
        if (!Array.isArray(a.from) || a.from.length !== 0) {
          issue(out, `${path}.from`, 'from is empty when the cards come from anywhere');
        }
      } else if (
        !Array.isArray(a.from) ||
        a.from.length === 0 ||
        a.from.some((z) => z !== 'hand' && z !== 'library')
      ) {
        issue(out, `${path}.from`, 'from names the hand and/or the library');
      }
      if (a.player !== undefined) {
        // Cruel Calculations (CR 404.1): the player whose graveyard it is, one player (a target, 'you', ...).
        checkPlayerSelector(a.player, `${path}.player`, scope, out);
        checkSinglePlayer(a.player, `${path}.player`, 'cardsToGraveyardThisTurn', out);
      }
      for (const key of Object.keys(a)) {
        if (key !== 'kind' && key !== 'from' && key !== 'anywhere' && key !== 'player') {
          issue(
            out,
            `${path}.${key}`,
            'cards put into a graveyard this turn reads only the zones and the player',
          );
        }
      }
      break;
    case 'totalManaValueCast':
      // CR 601.2i: the sum over the controller's spells of the turn; `otherThanThis` is a flag.
      if ('otherThanThis' in a && a.otherThanThis !== true) {
        issue(out, `${path}.otherThanThis`, 'otherThanThis is true or absent');
      }
      for (const key of Object.keys(a)) {
        if (key !== 'kind' && key !== 'otherThanThis') {
          issue(
            out,
            `${path}.${key}`,
            'the total mana value cast reads only whether to leave out this spell',
          );
        }
      }
      break;
    case 'greatestManaValueCast':
    case 'spellsCastThisTurn':
      // D-638 (CR 601.2i): the controller's own count of the spells cast this turn, by card type when `ofTypes` names some (statics refuse it in `checkStateAmount`).
      // D-646 (CR 202.3): and the greatest mana value among them, read the same way.
      checkEnumList(out, `${path}.ofTypes`, a.ofTypes, CARD_TYPES, 'card type');
      for (const key of Object.keys(a)) {
        if (
          key !== 'kind' &&
          key !== 'ofTypes' &&
          key !== 'otherThanThis' &&
          !(key === 'notFromHand' && a.kind === 'spellsCastThisTurn') &&
          !(key === 'everySeat' && a.kind === 'spellsCastThisTurn') &&
          !(key === 'beforeSubject' && a.kind === 'spellsCastThisTurn')
        ) {
          issue(
            out,
            `${path}.${key}`,
            'spells cast this turn reads only the controller, the card types, whether to leave out this spell and (a count) whether to leave out the spells cast from the hand',
          );
        }
      }
      // CR 601.2a (Surge of Brilliance): "from anywhere other than your hand" is a flag.
      if ('beforeSubject' in a && a.beforeSubject !== true) {
        issue(out, `${path}.beforeSubject`, 'beforeSubject is true or absent');
      }
      if ('notFromHand' in a && a.notFromHand !== true) {
        issue(out, `${path}.notFromHand`, 'notFromHand is true or absent');
      }
      if ('everySeat' in a) {
        if (a.everySeat !== true) issue(out, `${path}.everySeat`, 'everySeat is true or absent');
        if ('otherThanThis' in a || 'notFromHand' in a) {
          issue(out, `${path}.everySeat`, 'everySeat is read only with the card types');
        }
      }
      break;
    case 'lifeGainedThisTurn':
    case 'controllerLifeLostThisTurn':
    case 'opponentsLifeLostThisTurn':
    case 'lifeBelowStarting':
    case 'lifeGainedOrLostThisTurn':
      if (Object.keys(a).some((key) => key !== 'kind')) {
        issue(out, path, 'life gained this turn reads only the controller; no extra fields');
      }
      break;
    case 'enteredThisTurn':
    case 'diedThisTurn':
      checkEnumList(out, `${path}.types`, a.types, CARD_TYPES, 'card type');
      if (!isOneOf(a.controller, ['you', 'any'])) {
        issue(out, `${path}.controller`, 'history controller is you or any');
      }
      if (
        'stat' in a &&
        (a.kind !== 'diedThisTurn' || a.stat !== 'power' || a.leftBattlefield === true)
      ) {
        issue(out, `${path}.stat`, "stat is 'power', not with leftBattlefield");
      }
      if (a.token !== undefined && typeof a.token !== 'boolean') {
        issue(out, `${path}.token`, 'history token filter is a boolean');
      }
      if (a.kind === 'diedThisTurn' && a.modified !== undefined && a.modified !== true) {
        issue(out, `${path}.modified`, 'history modified filter must be true when present');
      }
      if (a.kind === 'diedThisTurn' && a.leftBattlefield !== undefined) {
        if (a.leftBattlefield !== true) {
          issue(
            out,
            `${path}.leftBattlefield`,
            'history leftBattlefield filter must be true when present',
          );
        } else if (a.modified !== undefined) {
          issue(
            out,
            `${path}.modified`,
            'a permanent that left the battlefield is not read as modified',
          );
        }
      }
      if (a.kind === 'diedThisTurn' && a.intoYourGraveyard !== undefined) {
        // CR 400.3, 108.3 (Caller of the Claw): the deaths record the owner; whoever controlled the permanent.
        if (a.intoYourGraveyard !== true) {
          issue(
            out,
            `${path}.intoYourGraveyard`,
            'history intoYourGraveyard filter must be true when present',
          );
        } else if (a.controller !== 'any' || a.leftBattlefield !== undefined) {
          issue(
            out,
            `${path}.intoYourGraveyard`,
            'a count of your graveyard reads every controller and only the permanents put into a graveyard',
          );
        }
      }
      if (a.kind === 'diedThisTurn' && a.subtype !== undefined) {
        if (typeof a.subtype !== 'string' || a.subtype === '') {
          issue(out, `${path}.subtype`, 'history subtype filter is a subtype name');
        } else if (a.leftBattlefield !== undefined) {
          issue(
            out,
            `${path}.subtype`,
            'a permanent that left the battlefield records no subtypes',
          );
        }
      }
      if (a.kind === 'diedThisTurn' && a.notSubtype !== undefined) {
        if (typeof a.notSubtype !== 'string' || a.notSubtype === '') {
          issue(out, `${path}.notSubtype`, 'history notSubtype filter is a subtype name');
        } else if (a.leftBattlefield !== undefined || a.subtype !== undefined) {
          issue(
            out,
            `${path}.notSubtype`,
            'a subtype left out is read only from deaths, and not with a subtype asked for',
          );
        }
      }
      for (const key of Object.keys(a)) {
        if (
          ![
            'kind',
            'types',
            'controller',
            'token',
            'modified',
            'leftBattlefield',
            'subtype',
            'notSubtype',
            'intoYourGraveyard',
            'stat',
          ].includes(key)
        ) {
          issue(out, `${path}.${key}`, 'history does not record this property');
        }
      }
      break;
    case 'revealedCard':
      // CR 608.2h (Calamity of the Titans): what the spell's additional cost revealed; the face is checked as a whole (`checkRevealedCard`).
      if (!isOneOf(a.stat, ['manaValue', 'power'])) {
        issue(out, `${path}.stat`, "revealedCard reads the 'manaValue' or the 'power'");
      }
      break;
    case 'casualtyPaid':
      // CR 702.153a (Casualty): the creatures sacrificed for the casualty of the spell; the keyword expands to the ability that reads it.
      break;
    case 'conspirePaid':
      // CR 702.78a (Conspire): the conspire costs paid for the spell; the keyword expands to the ability that reads it.
      break;
    case 'emergeSacrificedToughness':
      // CR 702.119a (Adipose Offspring): no extra fields.
      break;
    case 'sacrificedAsCost':
      // D-491 (CR 118.8): what the spell sacrificed for its additional cost; the face is checked as a whole (`checkSacrificedAsCost`: only a spell's own cast trigger and text).
      break;
    case 'asCast':
      // CR 601.2i: worked out once, as the spell is cast: an amount that reads the game then (no target, no X, nothing an earlier instruction made).
      checkStateAmount(a.of, `${path}.of`, out, 'asCast');
      break;
    case 'half':
      if (!isOneOf(a.round, ['down', 'up'])) {
        issue(out, `${path}.round`, 'half is rounded "down" or "up" (CR 107.1a)');
      }
      if (a.divisor !== undefined && a.divisor !== 3) {
        issue(out, `${path}.divisor`, 'divisor is 3 ("a third of"), or absent for half');
      }
      checkAmount(a.of, `${path}.of`, scope, out);
      break;
    case 'minus':
      // D-321, CR 107.1b: `of` less a whole number of 1 or more, floored at 0.
      if (!Number.isSafeInteger(a.by) || a.by < 1) {
        issue(out, `${path}.by`, 'a minus needs a whole number of 1 or more to take away');
      }
      checkAmount(a.of, `${path}.of`, scope, out);
      break;
    case 'multiple':
      if (!Number.isSafeInteger(a.factor) || a.factor < 2) {
        issue(out, `${path}.factor`, 'a multiple needs a whole factor of 2 or more');
      }
      checkAmount(a.of, `${path}.of`, scope, out);
      break;
    case 'sum':
      if (!Array.isArray(a.of) || a.of.length < 2) {
        issue(out, `${path}.of`, 'a sum needs at least two amounts');
      } else {
        a.of.forEach((part, i) => {
          checkAmount(part, `${path}.of[${i}]`, scope, out);
        });
      }
      break;
    case 'difference':
    case 'subtract':
      if (!Array.isArray(a.of) || a.of.length !== 2) {
        issue(out, `${path}.of`, `a ${a.kind} needs exactly two amounts`);
      } else {
        a.of.forEach((part, i) => {
          checkAmount(part, `${path}.of[${i}]`, scope, out);
        });
      }
      break;
    case 'extreme':
      if (a.pick !== 'greater' && a.pick !== 'lesser') {
        issue(out, `${path}.pick`, 'an extreme amount picks the greater or the lesser');
      }
      if (!Array.isArray(a.of) || a.of.length < 2) {
        issue(out, `${path}.of`, 'an extreme amount needs at least two amounts');
      } else {
        a.of.forEach((part, i) => {
          checkAmount(part, `${path}.of[${i}]`, scope, out);
        });
      }
      break;
    case 'opponentsWithMore':
      if (!isOneOf(a.stat, PLAYER_STATS)) {
        issue(out, `${path}.stat`, `unknown player stat ${JSON.stringify(a.stat)}`);
      }
      if (a.fewer !== undefined && a.fewer !== true) {
        issue(out, `${path}.fewer`, 'fewer is true when present');
      }
      if (a.by !== undefined && (!Number.isSafeInteger(a.by) || a.by < 2)) {
        issue(out, `${path}.by`, 'by is a whole number from 2 when present');
      }
      break;
    case 'chosenPlayerLead':
    case 'statGapToMost':
      if (!isOneOf(a.stat, PLAYER_STATS)) {
        issue(out, `${path}.stat`, `unknown player stat ${JSON.stringify(a.stat)}`);
      }
      break;
    case 'opponentCount':
    case 'opponentsPoisonCounters':
    case 'greatestCardsDrawnByAnOpponent':
    case 'opponentsAttackedThisCombat':
    case 'enlistedPower':
    case 'creaturesAttackedThisTurn':
    case 'creaturesDealtCombatDamageThisTurn':
    case 'opponentsAttackedThisTurn':
    case 'opponentsCombatDamagedThisTurn':
    case 'energyPaidOrLostThisTurn':
      break;
    case 'damageToThisThisTurn':
      // CR 120.3: the damage the permanent of the ability was dealt, by the sources of the player who is "you" as it is read.
      if (a.by !== 'you') issue(out, `${path}.by`, "by is 'you'");
      if (scope.owner === 'spell') {
        issue(out, path, "'damageToThisThisTurn' is only valid in abilities of a permanent");
      }
      break;
    case 'movedCount':
      // CR 608.2c: what the instruction before it moved (`moved`): a trailing amount of the same resolution, never a number a static ability reads.
      break;
    case 'movedTotal':
      // CR 208.1, 608.2c: the stat of what the instruction before it moved (`moved`), added: a trailing amount of the same resolution, never a number a static ability reads.
      if (a.stat !== 'power' && a.stat !== 'toughness' && a.stat !== 'manaValue') {
        issue(out, `${path}.stat`, "stat is 'power', 'toughness' or 'manaValue'");
      }
      break;
    case 'timesKicked':
      // D-110: the card must have a kicker or multikicker (`checkCastFace`).
      break;
    case 'timesSquadPaid':
      // CR 702.157a: the count of the squad cost of the source, 0 when it has none.
      break;
    case 'timesMutated':
      // CR 702.140c, 730.2: the components of the source beyond the first, 0 when it is not a merged permanent.
      break;
    case 'manaSpent':
      // D-183: the spell that is the source of "When you cast this spell" paid for itself; nothing else has mana spent to cast it to read.
      if (a.of !== undefined) {
        // D-217 (CR 113.7a): the mana spent on a spell this ability targets ("that spell", Mana Sculpt).
        // D-646 (CR 601.2h): or the spell that caused a "whenever you cast" trigger.
        if (a.of.kind === 'triggerSubject') {
          if (scope.triggerSubject !== 'stack') {
            issue(
              out,
              `${path}.of`,
              'the spell that was cast is read only in a trigger about a spell being cast',
            );
          }
        } else if (a.of.kind !== 'target') {
          issue(
            out,
            `${path}.of`,
            'the spell is a target of the ability or the spell that was cast',
          );
        } else checkRef(a.of, 'object', `${path}.of`, scope, out);
      } else if (
        scope.selfCast !== true &&
        scope.owner !== 'spell' &&
        // CR 400.7d, 601.2h (Jeleva): the permanent's own enters trigger reads the total spent on the spell it came from; only the total is kept.
        !(
          scope.entersX === true &&
          a.fromType === undefined &&
          a.snow === undefined &&
          a.colors === undefined
        )
      ) {
        // D-260: the effect of the spell itself reads what was spent to cast it ("You gain 1 life for each {S} spent to cast this spell").
        issue(
          out,
          path,
          'manaSpent is read in the effect of a spell, or of a "when you cast this spell" ability, where the spell is the source',
        );
      }
      checkManaSpentType(a.fromType, `${path}.fromType`, out, a.snow);
      if (a.colors !== undefined) {
        if (a.colors !== true) issue(out, `${path}.colors`, 'colors must be true');
        if (a.fromType !== undefined || a.snow !== undefined) {
          issue(
            out,
            `${path}.colors`,
            'the colors of the mana spent are not read with fromType or snow',
          );
        }
      }
      break;
    case 'exiledStillThere':
      // D-151: only the effect of a delayed trigger created after an effect that exiled cards (`checkDelayedTrigger`).
      if (scope.exiledStillThere !== true) {
        issue(
          out,
          path,
          "'exiledStillThere' needs the effect of a delayed trigger that follows an exile effect in the same sequence",
        );
      }
      break;
    case 'cardsStillExiled':
      issue(
        out,
        path,
        "'cardsStillExiled' is the engine's own form of 'exiledStillThere' and is never written in a card",
      );
      break;
    case 'thisWay':
      // D-131: what an earlier effect of this same sequence did.
      if (!isOneOf(a.what, THIS_WAY_KINDS)) {
        issue(out, `${path}.what`, `unknown thisWay count ${JSON.stringify(a.what)}`);
      } else if (!(scope.thisWay ?? []).includes(a.what)) {
        issue(
          out,
          path,
          `thisWay "${a.what}" needs ${THIS_WAY_SOURCES[a.what]} before it in the same sequence`,
        );
      } else if (a.what === 'destroyedCreaturesOfAffected') {
        // Only as the whole amount of a `loseLife` (checked with the effect), where it is read for each player the effect affects.
        issue(
          out,
          path,
          'destroyedCreaturesOfAffected is the whole amount of a loseLife effect, not part of another amount',
        );
      } else if (a.what === 'handPutByAffected') {
        issue(
          out,
          path,
          'handPutByAffected is the whole count of a draw effect (alone or less a number), not part of another amount',
        );
      } else if (a.what === 'discardedByAffected') {
        // Only as the whole count of a `draw`, alone or less a number (checked with the effect), where it is read for each player who draws.
        issue(
          out,
          path,
          'discardedByAffected is the whole count of a draw effect (alone or less a number), not part of another amount',
        );
      }
      break;
    case 'highestSecretNumber':
      if (scope.secretNumbers !== true) {
        issue(
          out,
          path,
          "'highestSecretNumber' needs a secretNumbers effect before it in the same sequence",
        );
      }
      break;
    case 'votesFor':
      // D-194 (CR 701.38a): the votes for one option of the vote that ran earlier in this same sequence.
      if (typeof a.option !== 'string' || a.option.trim() === '') {
        issue(out, `${path}.option`, 'votesFor names the option whose votes it counts');
      } else if (scope.voteOptions === undefined) {
        issue(out, path, 'votesFor needs a vote effect before it in the same sequence');
      } else if (!scope.voteOptions.includes(a.option)) {
        issue(
          out,
          `${path}.option`,
          `"${a.option}" is not an option of the vote (${scope.voteOptions.join(', ')})`,
        );
      }
      break;
    case 'votesReceived':
      // CR 701.38a, 701.38b (Círdan the Shipwright): the votes for the player who is "you" here, in a vote for players earlier in the sequence or the vote that triggered the ability.
      if (scope.voteChoices !== 'players' && scope.voteTrigger !== true) {
        issue(out, path, 'votesReceived needs a vote for players before it in the same sequence');
      }
      break;
    case 'votesForObject':
      // CR 701.38a, 701.38b (Trap the Trespassers): the votes for one permanent, in a vote for permanents earlier in the sequence or the vote that triggered the ability.
      if (scope.voteChoices !== 'objects' && scope.voteTrigger !== true) {
        issue(
          out,
          path,
          'votesForObject needs a vote for permanents before it in the same sequence',
        );
      }
      checkAmountObject(a.of, `${path}.of`, scope, out);
      break;
    case 'triggerDamage':
      // D-133: "that much": the damage that caused the trigger.
      if (scope.triggerDamage !== true) {
        issue(
          out,
          path,
          "'triggerDamage' needs a triggered ability whose trigger is damage being dealt (dealtDamage, dealsCombatDamage, dealsDamage or noncombatDamageDealt) or life being gained (lifeGained)",
        );
      }
      break;
    case 'triggerSpellX':
      // CR 107.3 (Quandrix Unlimited group E): the X of the spell a "whenever you cast" trigger is about.
      if (scope.triggerSubject !== 'stack') {
        issue(out, path, "'triggerSpellX' needs a trigger about a spell being cast");
      }
      break;
    case 'triggerCycleX':
      // CR 702.29a (issue 81, Shark Typhoon): the X of the cycling cost of the card that was cycled.
      if (scope.triggerCycleX !== true) {
        issue(
          out,
          path,
          "'triggerCycleX' needs a triggered ability whose trigger is cycling this card",
        );
      }
      break;
    case 'triggerAttackerCount':
      // CR 508.1 (issue 81): the creatures of the declaration the trigger counted.
      if (scope.triggerAttackerCount !== true) {
        issue(
          out,
          path,
          "'triggerAttackerCount' needs a triggered ability whose trigger is a batch of attackers",
        );
      }
      break;
    case 'blockersOfTriggerSubject':
      // CR 509.1h (She-Hulk, Wallbreaker): the creatures blocking the attacker the trigger is about.
      if (scope.blockedTriggerSubject !== true) {
        issue(
          out,
          path,
          "'blockersOfTriggerSubject' needs a triggered ability whose trigger is an attacking creature becoming blocked",
        );
      }
      break;
    case 'damagedExcessThisTurn':
      // CR 120.10 (Overclocked Electromancer): the creature the trigger's combat damage was dealt to.
      if (scope.triggerDamagedObject !== true) {
        issue(
          out,
          path,
          "'damagedExcessThisTurn' needs a triggered ability whose trigger is combat damage dealt to a creature",
        );
      }
      break;
    case 'triggerDamagedPlayerCount':
      // CR 603.2c: the opponents the sources of the batch dealt damage to.
      if (scope.triggerDamagedPlayerCount !== true) {
        issue(
          out,
          path,
          "'triggerDamagedPlayerCount' needs a triggered ability whose trigger is damage dealt to your opponents by a group of sources",
        );
      }
      break;
    case 'cardTypesAmongTriggerCards':
      // CR 603.2c: the cards a batch trigger saw put into a graveyard.
      if (scope.triggerCards !== true) {
        issue(
          out,
          path,
          "'cardTypesAmongTriggerCards' needs a trigger about a batch of cards (a batch putIntoGraveyard, leftGraveyard or batch discarded trigger)",
        );
      }
      break;
    case 'diedBatchTotalPower':
      // CR 603.10a: the creatures of the batch that died.
      if (scope.diedBatch !== true) {
        issue(out, path, "'diedBatchTotalPower' needs a diesBatch trigger");
      }
      break;
    case 'triggerTargetCount':
      if (scope.triggerTargetCount !== true) {
        issue(
          out,
          path,
          "'triggerTargetCount' needs a cast trigger whose filter requires one or more targets",
        );
      }
      break;
    case 'cardsInHandOfAffected':
      // CR 402.1: only as the whole amount of a `dealDamage` to players (checked with the effect), where it is read for each player hurt.
      issue(
        out,
        path,
        'cardsInHandOfAffected is the whole amount of a dealDamage to players, not part of another amount',
      );
      break;
    case 'permanentsOfAffected':
      issue(
        out,
        path,
        'permanentsOfAffected is the whole amount of a dealDamage to players, not part of another amount',
      );
      break;
    case 'attackersOfAffected':
      // Issue 101: only as the whole amount of a `loseLife` (checked with the effect).
      issue(
        out,
        path,
        'attackersOfAffected is the whole amount of a loseLife effect, not part of another amount',
      );
      break;
    case 'lifeLostThisTurn':
      // D-365: only as the whole amount of a `loseLife` (checked with the effect), where it is read for each player the effect affects.
      issue(
        out,
        path,
        'lifeLostThisTurn is the whole amount of a loseLife effect, not part of another amount',
      );
      break;
    case 'lifeLostThisWay':
      // D-120: the total of the life lost by an earlier `loseLife` of the same sequence.
      if (scope.lossAvailable !== true) {
        issue(out, path, 'lifeLostThisWay needs a loseLife effect before it in the same sequence');
      }
      break;
    case 'countOf':
      // D-095: a count of the objects the filter matches; `owner` is not read here (checkFilter).
      if (a.filter === undefined || a.filter === null) {
        issue(out, `${path}.filter`, 'countOf needs a filter');
      } else if (
        a.filter.owner !== undefined &&
        (kindOf(a.filter.owner) === 'target' ||
          kindOf(a.filter.owner) === 'defendingPlayer' ||
          kindOf(a.filter.owner) === 'triggerPlayer') &&
        a.filter.zone !== undefined &&
        a.filter.zone !== 'battlefield'
      ) {
        // D-649 (CR 108.3, 400.1, 608.2c): "for each card in target opponent's hand": the cards of a zone outside the battlefield that a player the effect targets owns, counted as
        // the amount is read, with the targets. CR 508.5 (Guiltfeeder): "defending player loses 1 life for each card in their graveyard": the one player the attacking source attacks.
        // CR 603.2, 402.1 (Dreamborn Muse): "that player mills X cards, where X is the number of cards in their hand": the player the trigger is about.
        const { owner, ...rest } = a.filter;
        checkPlayerSelector(owner, `${path}.filter.owner`, scope, out);
        if (rest.controller !== undefined || rest.controlledBy !== undefined) {
          issue(
            out,
            `${path}.filter`,
            'a count of the cards a targeted player owns sets owner alone, not controller or controlledBy',
          );
        }
        checkFilter(rest, `${path}.filter`, out);
      } else if (a.filter.owner !== undefined) {
        const { owner: _owner, ...rest } = a.filter;
        void _owner;
        issue(
          out,
          `${path}.filter.owner`,
          "owner is only read in an effect's each selector, except for a target mana-value limit and the cards of a zone outside the battlefield that a target player, the trigger's player or the defending player owns",
        );
        if (rest.controlledBy !== undefined) {
          issue(out, `${path}.filter.controlledBy`, 'owner and controlledBy cannot both be set');
        }
        checkFilter(rest, `${path}.filter`, out);
      } else if (a.filter.controlledBy !== undefined) {
        // Hylda group 3 (CR 109.4, 608.2c): "for each tapped creature target opponent controls": the player is a target the effect declared, read as the amount is
        // counted (with the targets); a player named any other way is not read here, and the other fields are those of any count.
        const { controlledBy, ...rest } = a.filter;
        // CR 109.4, 608.2c (Observed Stasis): "for each tapped creature its controller controls": `controllerOf` of the permanent an Aura is attached to, counted the same way.
        // CR 603.2c (Cavern-Hoard Dragon): "for each artifact that player controls": the player the trigger is about (`triggerPlayer`, valid only where the trigger has one).
        // CR 608.2d (Benevolent Offering): "for each creature that player controls" after "Choose an opponent": the player a `choosePlayer` before it chose (`chosenPlayer`).
        if (
          kindOf(controlledBy) !== 'target' &&
          kindOf(controlledBy) !== 'controllerOf' &&
          kindOf(controlledBy) !== 'triggerPlayer' &&
          kindOf(controlledBy) !== 'chosenPlayer'
        ) {
          issue(
            out,
            `${path}.filter.controlledBy`,
            'a count names the player whose objects it counts by a target of the ability or spell, the controller of an object, or the player the trigger is about (controlledBy: target, controllerOf, triggerPlayer or chosenPlayer)',
          );
        } else {
          checkPlayerSelector(controlledBy, `${path}.filter.controlledBy`, scope, out);
        }
        if (rest.controller !== undefined) {
          issue(
            out,
            `${path}.filter.controller`,
            'controlledBy replaces controller: set one of them',
          );
        }
        checkFilter(rest, `${path}.filter`, out);
      } else {
        // CR 603.10a, 205.3m (Shared Animosity): "shares a creature type with it" in a count of a trigger about a permanent reads that permanent (`triggerSubject`).
        checkFilter(
          a.filter,
          `${path}.filter`,
          out,
          undefined,
          scope.triggerSubject === 'permanent',
        );
      }
      break;
    default:
      issue(out, path, `unknown amount ${kindOf(a)}`);
  }
}

/**
 * The amount of a power or toughness change or setting (D-115): an integer (negative allowed), any
 * `Amount`, or a multiple of one. `x` follows the same rule as everywhere (an X in the cost of the spell or
 * ability). A multiple has a whole non-zero factor.
 */
export function checkPtAmount(
  a: PtAmount,
  path: string,
  scope: Scope,
  out: Out,
  label: string,
  /** "Double its power" (D-145): only a `modifyPt` effect reads the power or toughness of what it affects. */
  allowAffected = false,
): void {
  if (typeof a === 'number') {
    if (!Number.isSafeInteger(a)) issue(out, path, `${label} must be an integer`);
    return;
  }
  if (a?.kind === 'affected') {
    if (!allowAffected) {
      issue(
        out,
        path,
        `${label} cannot read the power or toughness of what it affects: only a modifyPt effect can`,
      );
    }
    if (!isOneOf(a.stat, ['power', 'toughness'])) {
      issue(out, `${path}.stat`, `unknown stat ${JSON.stringify(a.stat)}`);
    }
    return;
  }
  // CR 122.1 (Phyresis Outbreak): the poison of the controller of what the effect affects: only a `modifyPt` effect reads it, as `affected`.
  if (a?.kind === 'affectedControllerPoison') {
    if (!allowAffected) {
      issue(
        out,
        path,
        `${label} cannot read the poison counters of the controller of what it affects: only a modifyPt effect can`,
      );
    }
    if (a.factor !== undefined && (!Number.isSafeInteger(a.factor) || a.factor === 0)) {
      issue(out, `${path}.factor`, 'factor is a whole number other than 0');
    }
    return;
  }
  if (a?.kind === 'times') {
    if (!Number.isSafeInteger(a.factor) || a.factor === 0) {
      issue(out, `${path}.factor`, 'a multiple needs a whole factor other than 0');
    }
    checkAmount(a.of, `${path}.of`, scope, out);
    return;
  }
  checkAmount(a, path, scope, out);
}

/**
 * A count a static ability or a characteristic-defining ability reads (D-115): `countOf` over objects
 * by their types, colors, subtypes, controller, tapped status, zone and mana value. It never compares a
 * power or toughness (CR 613.8: the layer would depend on itself).
 */
function checkCountOnly(
  a: unknown,
  path: string,
  out: Out,
  /** D-179: the amount that reads colors (`colorsAmong`) is checked the same way, as it reads the same objects. */
  kind:
    | 'countOf'
    | 'colorsAmong'
    | 'greatestPowerAmong'
    | 'greatestManaValueAmong'
    | 'cardTypesAmong'
    | 'countersAmong'
    | 'differentNamesAmong' = 'countOf',
  /** D-149: a "+N/+N" count (layer 7c) may name a keyword, read after layer 6; a characteristic-defining ability (layer 7a) may not. */
  allowKeywords = false,
): void {
  const amount = a as { kind?: string; filter?: ObjectFilter; also?: ObjectFilter };
  if (amount?.kind === 'cardTypesAmong' && amount.also !== undefined) {
    issue(
      out,
      `${path}.also`,
      "a static ability's count cannot add the card types of a second filter (CR 613.8)",
    );
  }
  if (amount?.kind !== kind) {
    issue(
      out,
      path,
      `a static ability's power or toughness counts objects (countOf), not ${kindOf(a)}: an X, kicks or another object's power are not read there (D-115, CR 107.3j, 613.8)`,
    );
    return;
  }
  if (amount.filter === undefined || amount.filter === null) {
    issue(out, `${path}.filter`, `${kind} needs a filter`);
    return;
  }
  checkFilter(amount.filter, `${path}.filter`, out);
  if (
    (kind === 'colorsAmong' ||
      kind === 'greatestManaValueAmong' ||
      kind === 'differentNamesAmong') &&
    filterSome(amount.filter, (f) => f.zone !== undefined && f.zone !== 'battlefield')
  ) {
    issue(
      out,
      `${path}.filter.zone`,
      kind === 'colorsAmong'
        ? 'only permanents on the battlefield have their colors counted'
        : kind === 'differentNamesAmong'
          ? 'only permanents on the battlefield have their names counted'
          : 'only the mana value of permanents on the battlefield is read (CR 613.8)',
    );
  }
  if (
    (kind === 'greatestPowerAmong' || kind === 'cardTypesAmong') &&
    filterSome(
      amount.filter,
      (f) => f.zone === undefined || f.zone === 'battlefield' || f.zone === 'stack',
    )
  ) {
    issue(
      out,
      `${path}.filter.zone`,
      kind === 'cardTypesAmong'
        ? 'only the card types of cards outside the battlefield and the stack are counted (CR 613.8)'
        : 'only the printed power of cards outside the battlefield and the stack is read (CR 613.8)',
    );
  }
  if (filterSome(amount.filter, readsCombatOrSourceBesidesBasePt)) {
    issue(
      out,
      `${path}.filter`,
      'a count in a static ability cannot read the combat or the source power (D-120)',
    );
  }
  // CR 208.4b, 613.8: the base power or toughness of the objects counted is read without their own static abilities, in a "+N/+N" count (layer 7c) only.
  if (
    !allowKeywords &&
    filterSome(
      amount.filter,
      (f) => f.basePowerOrToughnessIs !== undefined || f.basePowerIs !== undefined,
    )
  ) {
    issue(
      out,
      `${path}.filter`,
      'a count in a characteristic-defining ability cannot read a base power or toughness: it would depend on layer 7a itself (CR 613.8)',
    );
  }
  if (!allowKeywords && filterSome(amount.filter, readsKeywords)) {
    issue(
      out,
      `${path}.filter`,
      'a count in a characteristic-defining ability cannot name a keyword: it would depend on layer 6 (CR 613.8)',
    );
  }
  if (filterSome(amount.filter, (f) => f.power !== undefined || f.toughness !== undefined)) {
    issue(
      out,
      `${path}.filter`,
      'a count in a static ability cannot compare power or toughness: it would depend on the layer it is in (CR 613.8)',
    );
  }
}

/** The effects that may come before the offer that ends a repeated process: none of them puts a card into a graveyard (`repeatWhile`). */
const REPEATABLE_BEFORE_OFFER: readonly (string | undefined)[] = [
  'createToken',
  'gainLife',
  'draw',
];

/**
 * The power or toughness amount of a static ability (D-115, `plain`: "+N/+N", an integer, negative
 * allowed) or of a characteristic-defining ability (not `plain`: a count, or a positive multiple of one,
 * CR 604.3a).
 */
export function checkStaticPtAmount(a: unknown, path: string, plain: boolean, out: Out): void {
  if (typeof a === 'number') {
    if (!plain) {
      issue(
        out,
        path,
        'a characteristic-defining ability counts something: a number is not a count',
      );
    } else if (!Number.isSafeInteger(a)) {
      issue(out, path, `amount ${a} must be an integer`);
    }
    return;
  }
  const amount = a as { kind?: string; factor?: number; of?: unknown; per?: number };
  if (amount?.kind === 'devotion') {
    if (plain)
      issue(out, path, 'devotion is not supported as a plain static power/toughness modifier');
    return;
  }
  // Issue 145 (Soul of Eternity, CR 604.3): "equal to your life total": a characteristic-defining ability only, of the controller.
  if (amount?.kind === 'lifeTotalOf') {
    const player = (a as { player?: { kind?: string } }).player;
    if (plain) {
      issue(
        out,
        path,
        'a life total is the amount of a characteristic-defining ability, not a plain static power/toughness modifier',
      );
    } else if (player?.kind !== 'you') {
      issue(out, `${path}.player`, 'a characteristic-defining ability reads the life total of you');
    }
    return;
  }
  // CR 607.2a, 202.3 (Living Lore's characteristic-defining ability, and Idris's "+X/+X, where X is the exiled card's mana value").
  if (amount?.kind === 'linkedExileManaValue') {
    return;
  }
  // CR 607.2a, 613.4c (Drach'Nyen): "the exiled card's power": plain (+X/+X) only.
  if (amount?.kind === 'linkedExilePower') {
    const { stat, creatureCards } = amount as { stat?: unknown; creatureCards?: unknown };
    if (stat !== undefined && stat !== 'toughness') {
      issue(out, `${path}.stat`, "stat is 'toughness' or absent");
    }
    if (creatureCards !== undefined && creatureCards !== true) {
      issue(out, `${path}.creatureCards`, 'creatureCards must be true when present');
    }
    if (!plain) {
      issue(
        out,
        path,
        'a characteristic-defining ability counts objects, not a linked exile power',
      );
    }
    return;
  }
  // CR 607.2a, 201.2 (Strata Scythe): "for each land ... with the same name as the exiled card": plain (+N/+N) only.
  if (amount?.kind === 'linkedExileNameCount') {
    if (!plain) {
      issue(out, path, 'a characteristic-defining ability counts objects, not an exiled name');
    }
    if (!isPermanentType((amount as { cardType?: unknown }).cardType as CardType)) {
      issue(out, `${path}.cardType`, 'cardType is a permanent card type');
    }
    return;
  }
  // CR 402.1 (Righteous Authority): "for each card in its controller's hand": plain (+N/+N) only, the hand of the controller of the permanent each effect affects.
  if (amount?.kind === 'affectedControllerHandSize') {
    if (!plain) {
      issue(out, path, 'a characteristic-defining ability counts objects, not a hand size');
    }
    const factor = (amount as { factor?: unknown }).factor;
    if (factor !== undefined && (!Number.isSafeInteger(factor) || factor === 0)) {
      issue(out, `${path}.factor`, 'factor is a whole number other than 0');
    }
    return;
  }
  // D-145: "where X is the greatest mana value among your commanders": plain (+X/+X) only, a mana value is never negative.
  // Issue 81 (Omnath, CR 106.4): "for each unspent mana you have": plain (+N/+N) only.
  if (amount?.kind === 'unspentMana') {
    if (!plain) {
      issue(out, path, 'a characteristic-defining ability counts objects, not unspent mana');
    }
    return;
  }
  // CR 119.1, 903.7 (Anya, Merciless Angel): "for each opponent whose life total is less than half their starting life total": plain (+N/+N) only.
  if (amount?.kind === 'opponentsBelowHalfStartingLife') {
    if (!plain) {
      issue(out, path, 'a characteristic-defining ability counts objects, not opponents');
    }
    const factor = (a as { factor?: unknown }).factor;
    if (factor !== undefined && (!Number.isSafeInteger(factor) || factor === 0)) {
      issue(out, `${path}.factor`, 'factor is a whole number other than 0');
    }
    return;
  }
  // CR 102.2, 102.3 (Blazing Sunsteel): "for each opponent you have": plain (+N/+N) only.
  if (amount?.kind === 'opponentCount') {
    if (!plain) {
      issue(out, path, 'a characteristic-defining ability counts objects, not opponents');
    }
    const factor = (a as { factor?: unknown }).factor;
    if (factor !== undefined && (!Number.isSafeInteger(factor) || factor === 0)) {
      issue(out, `${path}.factor`, 'factor is a whole number other than 0');
    }
    return;
  }
  // CR 122.1, 102.2 (Mycosynth Fiend): "for each poison counter your opponents have": plain (+N/+N) only.
  if (amount?.kind === 'opponentsPoisonCounters') {
    if (!plain) {
      issue(out, path, 'a characteristic-defining ability counts objects, not poison counters');
    }
    const factor = (a as { factor?: unknown }).factor;
    if (factor !== undefined && (!Number.isSafeInteger(factor) || factor === 0)) {
      issue(out, `${path}.factor`, 'factor is a whole number other than 0');
    }
    return;
  }
  // CR 122.1: "for each experience counter you have" (Kelsien, the Plague; +N/+N) and "equal to the number of experience counters you have" (a characteristic-defining
  // ability, which has no factor: CR 604.3).
  if (amount?.kind === 'experienceCounters') {
    const factor = (a as { factor?: unknown }).factor;
    if (!plain && factor !== undefined) {
      issue(out, `${path}.factor`, 'a characteristic-defining ability has no factor');
      return;
    }
    if (factor !== undefined && (!Number.isSafeInteger(factor) || factor === 0)) {
      issue(out, `${path}.factor`, 'factor is a whole number other than 0');
    }
    return;
  }
  // CR 104.3, 800.4a (Rampant Frogantua): "for each player who has lost the game": plain (+N/+N) only.
  if (amount?.kind === 'playersLost') {
    if (!plain) {
      issue(out, path, 'a characteristic-defining ability counts objects, not players');
    }
    const factor = (a as { factor?: unknown }).factor;
    if (factor !== undefined && (!Number.isSafeInteger(factor) || factor === 0)) {
      issue(out, `${path}.factor`, 'factor is a whole number other than 0');
    }
    return;
  }
  // CR 404.1 (Master's Councillors): "for each graveyard with seven or more cards in it": plain (+N/+N) only.
  if (amount?.kind === 'graveyardsWithAtLeast') {
    if (!plain) {
      issue(out, path, 'a characteristic-defining ability counts objects, not graveyards');
    }
    const atLeast = (a as { atLeast?: unknown }).atLeast;
    if (typeof atLeast !== 'number' || !Number.isSafeInteger(atLeast) || atLeast < 1) {
      issue(out, `${path}.atLeast`, 'atLeast is a whole number of 1 or more');
    }
    const factor = (a as { factor?: unknown }).factor;
    if (factor !== undefined && (!Number.isSafeInteger(factor) || factor === 0)) {
      issue(out, `${path}.factor`, 'factor is a whole number other than 0');
    }
    return;
  }
  // Issue 128 (Knowledge Is Power, CR 121.1): "the number of cards you've drawn this turn": plain (+N/+N) only, the controller's own count now.
  if (amount?.kind === 'cardsDrawnThisTurn') {
    if (!plain) {
      issue(out, path, 'a characteristic-defining ability counts objects, not cards drawn');
    }
    return;
  }
  // Kinbinding (CR 400.7, 110.2): "the number of creatures that entered the battlefield under your control this turn": plain (+N/+N) only, the controller's own count now.
  if (amount?.kind === 'enteredThisTurn') {
    if (!plain) {
      issue(out, path, 'a characteristic-defining ability counts objects, not entries of the turn');
    }
    const e = a as { controller?: unknown; types?: unknown; token?: unknown };
    if (e.controller !== 'you') {
      issue(out, `${path}.controller`, 'a static power or toughness counts your own entries');
    }
    if (
      e.types !== undefined &&
      (!Array.isArray(e.types) ||
        e.types.length === 0 ||
        !e.types.every((t) => isOneOf(t, CARD_TYPES)))
    ) {
      issue(out, `${path}.types`, 'types is a non-empty list of card types');
    }
    if (e.token !== undefined && typeof e.token !== 'boolean') {
      issue(out, `${path}.token`, 'token is true or false');
    }
    return;
  }
  // Greven, Predator Captain (CR 119.3): "the amount of life you've lost this turn": plain (+N/+N) only, the controller's own count now.
  if (amount?.kind === 'controllerLifeLostThisTurn') {
    if (!plain) {
      issue(out, path, 'a characteristic-defining ability counts objects, not life lost');
    }
    return;
  }
  // CR 122.1 (Call for Unity): "for each unity counter on this enchantment": plain (+N/+N) only, the counters of one kind on the permanent that has the ability.
  if (amount?.kind === 'countersOnSource') {
    if (!plain) {
      issue(out, path, 'a characteristic-defining ability counts objects, not counters');
    }
    const counter = (a as { counter?: unknown }).counter;
    if (counter !== undefined && (typeof counter !== 'string' || counter.length === 0)) {
      issue(
        out,
        `${path}.counter`,
        'countersOnSource names a kind of counter, or none for every kind',
      );
    }
    return;
  }
  // CR 122.1, 613.4c (Clamavus): "for each +1/+1 counter on it": plain (+N/+N) only, the counters of one kind (or every kind) on the creature each effect affects.
  if (amount?.kind === 'countersOnAffected') {
    if (!plain) {
      issue(out, path, 'a characteristic-defining ability counts objects, not counters');
    }
    const counter = (a as { counter?: unknown }).counter;
    if (counter !== undefined && (typeof counter !== 'string' || counter.length === 0)) {
      issue(
        out,
        `${path}.counter`,
        'countersOnAffected names a kind of counter, or none for every kind',
      );
    }
    const negative = (a as { negative?: unknown }).negative;
    if (negative !== undefined && negative !== true) {
      issue(out, `${path}.negative`, 'countersOnAffected negative is true or left out');
    }
    return;
  }
  // CR 301.5, 303.4 (Bruenor Battlehammer): "for each Equipment attached to it": plain (+N/+N) only.
  if (amount?.kind === 'attachedToAffected') {
    if (!plain) issue(out, path, 'attachedToAffected is a +N/+N of a static ability');
    const { subtype, factor } = a as { subtype?: unknown; factor?: unknown };
    if (subtype !== 'Equipment' && subtype !== 'Aura') {
      issue(out, `${path}.subtype`, "attachedToAffected counts 'Equipment' or 'Aura'");
    }
    if (factor !== undefined && (!Number.isInteger(factor) || (factor as number) < 1)) {
      issue(out, `${path}.factor`, 'attachedToAffected factor is a whole number of 1 or more');
    }
    return;
  }
  if (amount?.kind === 'commanderManaValue' || amount?.kind === 'commanderCasts') {
    if ((amount as { zones?: unknown }).zones !== undefined) {
      issue(out, path, 'a static power or toughness reads every commander, not those in a zone');
    }
    if ((amount as { controlled?: unknown }).controlled !== undefined) {
      issue(out, path, 'a static power or toughness does not read the commanders it controls');
    }
    if (!plain) {
      issue(out, path, 'a characteristic-defining ability counts objects, not a commander');
    }
    return;
  }
  // D-187: "for each time it has attacked this turn": plain (+N/+N) only; a characteristic-defining ability counts objects.
  if (amount?.kind === 'timesAttacked') {
    if (!plain) {
      issue(out, path, 'a characteristic-defining ability counts objects, not attacks');
    }
    return;
  }
  // CR 205.3m (Coat of Arms): "for each other creature that shares a creature type with it": plain (+N/+N) only, read for the creature each effect affects.
  if (amount?.kind === 'sharedCreatureTypes') {
    if (!plain) {
      issue(out, path, 'a characteristic-defining ability counts objects, not shared types');
    }
    return;
  }
  // CR 201.2 (Mirror Box): "for each other creature you control with the same name as that creature": plain (+N/+N) only, read for the creature each effect affects.
  if (amount?.kind === 'sameNameAsAffected') {
    if (!plain) {
      issue(out, path, 'a characteristic-defining ability counts objects, not names of the object');
    }
    return;
  }
  // CR 105.2 (Knight of New Alara): "for each of its colors": plain (+N/+N) only, read for the creature each effect affects.
  if (amount?.kind === 'colorsOfAffected') {
    if (!plain) {
      issue(
        out,
        path,
        'a characteristic-defining ability counts objects, not colors of the object',
      );
    }
    return;
  }
  // D-179: "for each color among permanents you control": plain (+N/+N) only, as it is not a count of objects a characteristic-defining ability sets.
  if (amount?.kind === 'colorsAmong') {
    if (!plain) {
      issue(out, path, 'a characteristic-defining ability counts objects, not colors');
    }
    checkCountOnly(amount, path, out, 'colorsAmong', false);
    return;
  }
  // CR 122.1, 604.3, 613.4c (Toph, the Blind Bandit; Moira Brown): "the number of +1/+1 counters on lands you control", "+1/+1 for each quest counter among permanents you control": a
  // characteristic-defining ability or a plain modifier (counters are no layer 7 value, so the count cannot loop).
  if (amount?.kind === 'countersAmong') {
    const counter = (amount as { counter?: unknown }).counter;
    if (counter !== undefined && (typeof counter !== 'string' || counter === '')) {
      issue(out, `${path}.counter`, 'counter is the name of a kind of counter');
    }
    checkCountOnly(amount, path, out, 'countersAmong', false);
    return;
  }
  // CR 201.2, 604.3 (Lt. Arex): "the number of differently named lands you control": a characteristic-defining ability only, of permanents on the battlefield.
  if (amount?.kind === 'differentNamesAmong') {
    if (plain) {
      issue(
        out,
        path,
        'a count of names is the amount of a characteristic-defining ability, not a plain static power/toughness modifier',
      );
    }
    checkCountOnly(amount, path, out, 'differentNamesAmong', false);
    return;
  }
  // CR 202.3, 613.4c (Glint Raker): "the greatest mana value among artifacts you control": plain (+X/+X) only, of permanents on the battlefield.
  if (amount?.kind === 'greatestManaValueAmong') {
    checkCountOnly(amount, path, out, 'greatestManaValueAmong', false);
    // CR 202.3, 604.3 (Dragon Man): "and noncreature cards in your graveyard": the cards of a zone besides the battlefield and the stack, matched by what they are (never a power, a keyword
    // or the combat, as every filter of a count here).
    const also = (amount as { also?: ObjectFilter }).also;
    if (also !== undefined) {
      checkFilter(also, `${path}.also`, out);
      if (
        filterSome(
          also,
          (f) =>
            f.zone === undefined ||
            f.zone === 'battlefield' ||
            f.zone === 'stack' ||
            readsCombatOrSource(f) ||
            readsKeywords(f) ||
            f.power !== undefined ||
            f.toughness !== undefined,
        )
      ) {
        issue(
          out,
          `${path}.also`,
          'the cards of also are in a zone besides the battlefield and the stack, and are matched by what they are (no power, keyword or combat)',
        );
      }
    }
    return;
  }
  // CR 613.4c: "the greatest power among creature cards in your graveyard": plain (+X/+X) only, of cards outside the battlefield.
  if (amount?.kind === 'greatestPowerAmong') {
    if (!plain) {
      issue(out, path, 'a characteristic-defining ability counts objects, not a greatest power');
    }
    checkCountOnly(amount, path, out, 'greatestPowerAmong', false);
    return;
  }
  // CR 700.8 (Archpriest of Iona): "equal to the number of creatures in your party": a characteristic-defining ability only.
  if (amount?.kind === 'partySize') {
    if (plain) {
      issue(
        out,
        path,
        'a party size is the amount of a characteristic-defining ability, not a plain static power/toughness modifier',
      );
    }
    return;
  }
  // CR 604.3 (Bell Borca, Spectral Sergeant): "equal to the greatest number noted for it this turn": a characteristic-defining ability only.
  if (amount?.kind === 'greatestNoted') {
    if (plain) {
      issue(
        out,
        path,
        'a noted number is the amount of a characteristic-defining ability, not a plain static power/toughness modifier',
      );
    }
    return;
  }
  if (amount?.kind === 'sum') {
    // D-131: "the number of Zombies on the battlefield plus the number of Zombie cards in all graveyards".
    if (!Array.isArray(amount.of) || amount.of.length < 2) {
      issue(out, `${path}.of`, 'a sum needs at least two counts');
    } else {
      amount.of.forEach((part, i) => {
        // CR 604.3, 208.2a ("1 plus the number of ..."): a characteristic-defining ability's sum may also have a whole number and a count of card types among the cards of a zone.
        if (!plain && typeof part === 'number') {
          if (!Number.isSafeInteger(part) || part < 1) {
            issue(out, `${path}.of[${i}]`, 'a number in a sum is a whole number of 1 or more');
          }
          return;
        }
        checkCountOnly(
          part,
          `${path}.of[${i}]`,
          out,
          !plain && (part as { kind?: string })?.kind === 'cardTypesAmong'
            ? 'cardTypesAmong'
            : 'countOf',
          plain,
        );
      });
      if (!plain && !amount.of.some((part) => typeof part !== 'number')) {
        issue(out, `${path}.of`, 'a sum counts something besides numbers');
      }
    }
    return;
  }
  // CR 205.2a, 604.3 (Nighthawk Scavenger): "equal to the number of card types among cards in your opponents' graveyards": a characteristic-defining ability only.
  if (amount?.kind === 'cardTypesAmong') {
    if (plain) {
      issue(out, path, 'a card type count is the amount of a characteristic-defining ability');
    } else {
      checkCountOnly(a, path, out, 'cardTypesAmong', false);
    }
    return;
  }
  if (amount?.kind === 'times') {
    if (!Number.isSafeInteger(amount.factor) || amount.factor === 0) {
      issue(out, `${path}.factor`, 'a multiple needs a whole factor other than 0');
    } else if (!plain && (amount.factor ?? 0) < 0) {
      issue(
        out,
        `${path}.factor`,
        'a characteristic-defining ability sets a count or a positive multiple of one',
      );
    }
    // CR 107.1a, 613.4c (Dark Matter Manipulator): "for every seven cards", whole groups of a number of 2 or more; a +N/+N only.
    if (amount.per !== undefined) {
      if (!Number.isSafeInteger(amount.per) || amount.per < 2) {
        issue(out, `${path}.per`, 'a group size is a whole number of 2 or more');
      } else if (!plain) {
        issue(out, `${path}.per`, 'a count in groups is the amount of a +N/+N only');
      }
    }
    checkCountOnly(amount.of, `${path}.of`, out, 'countOf', plain);
    return;
  }
  checkCountOnly(a, path, out, 'countOf', plain);
}

// ---- Costs (CR 118)

export function checkCost(
  cost: Cost,
  path: string,
  out: Out,
  allowTarget = false,
  /** The ability has an {X} to announce (an X in its mana cost, or another cost of X): "with mana value X" of a card exiled from the graveyard reads it. */
  costHasX = false,
): void {
  switch (cost?.kind) {
    case 'mana':
      checkManaSymbols(cost.symbols, `${path}.symbols`, out);
      if (cost.onlyChosenColor !== undefined && cost.onlyChosenColor !== true) {
        issue(out, `${path}.onlyChosenColor`, 'onlyChosenColor must be true when present');
      }
      if (cost.asAnyColor !== undefined) {
        issue(
          out,
          `${path}.asAnyColor`,
          'asAnyColor is given by a static ability to the abilities it grants, a card does not write it',
        );
      }
      if (cost.blueAsAnyColor !== undefined) {
        issue(
          out,
          `${path}.blueAsAnyColor`,
          'blueAsAnyColor is given by an effect to the abilities it grants, a card does not write it',
        );
      }
      break;
    case 'tap':
    case 'untap':
    case 'unattachThis':
    case 'exert':
    case 'payXLife':
    case 'discardX':
      break;
    case 'exileFromHand':
      checkFilter(cost.filter, `${path}.filter`, out);
      if (cost.filter.zone !== 'hand') {
        issue(out, `${path}.filter.zone`, 'an additional exile cost selects cards from hand');
      }
      break;
    case 'exileAnyFromGraveyard':
      // CR 118.8 (Gorex, the Tombshell): an additional cost of a spell only (`checkAdditionalCosts` reads the rest).
      checkFilter(cost.filter, `${path}.filter`, out);
      break;
    case 'payLife':
      // D-135: a number, or an amount that reads the game as the ability is activated (only an activated ability's cost
      // takes the latter: `unsupportedFeatureIssues`).
      if (typeof cost.amount === 'number') {
        if (!isCount(cost.amount))
          issue(out, `${path}.amount`, 'life paid must be a non-negative integer');
      } else {
        checkStateAmount(cost.amount, `${path}.amount`, out, 'a life payment');
      }
      break;
    case 'tapPermanents':
      // D-133: "Tap three untapped Zombies you control": a count of 1 or more, permanents the player controls, on the
      // battlefield, that are untapped (the engine adds that itself).
      checkFilter(cost.filter, `${path}.filter`, out);
      if (cost.countX === true) {
        // CR 107.3a: the number is the X announced, so no number of its own.
        if (cost.count !== 0) {
          issue(out, `${path}.count`, 'a cost that taps X permanents has a count of 0');
        }
      } else if (!isCount(cost.count) || cost.count < 1) {
        issue(out, `${path}.count`, 'the number of permanents to tap must be a positive integer');
      }
      if (filterSome(cost.filter, (f) => f.controller === 'opponent')) {
        issue(
          out,
          `${path}.filter.controller`,
          'only permanents you control can be tapped for a cost',
        );
      }
      if (filterSome(cost.filter, (f) => f.tapped !== undefined)) {
        issue(
          out,
          `${path}.filter.tapped`,
          'the permanents tapped for a cost are untapped: the filter does not say so',
        );
      }
      if (filterSome(cost.filter, (f) => f.zone !== undefined && f.zone !== 'battlefield')) {
        issue(out, `${path}.filter.zone`, 'only permanents on the battlefield can be tapped');
      }
      if (filterSome(cost.filter, (f) => f.stackKind !== undefined || f.owner !== undefined)) {
        issue(
          out,
          `${path}.filter`,
          'a tap cost names permanents by type, subtype, color and the like: no stackKind or owner',
        );
      }
      break;
    case 'removeCountersAnyNumber':
      // CR 118.3, 122.1 (Mage-Ring Network): "Remove any number of storage counters from this land": counters of one named kind, the number chosen as the ability is activated.
      if (typeof cost.counter !== 'string' || cost.counter === '') {
        issue(out, `${path}.counter`, 'counter name must be non-empty');
      }
      break;
    case 'tapPermanentsX':
      // CR 107.3, 118.3 (Hazel of the Rootbloom): "Tap X untapped tokens you control": any number of permanents the player controls, on the battlefield, that are untapped (the
      // engine adds that itself); it has no count, the player's list is X.
      checkFilter(cost.filter, `${path}.filter`, out);
      if (filterSome(cost.filter, (f) => f.controller === 'opponent')) {
        issue(
          out,
          `${path}.filter.controller`,
          'only permanents you control can be tapped for a cost',
        );
      }
      if (filterSome(cost.filter, (f) => f.tapped !== undefined)) {
        issue(
          out,
          `${path}.filter.tapped`,
          'the permanents tapped for a cost are untapped: the filter does not say so',
        );
      }
      if (filterSome(cost.filter, (f) => f.zone !== undefined && f.zone !== 'battlefield')) {
        issue(out, `${path}.filter.zone`, 'only permanents on the battlefield can be tapped');
      }
      if (filterSome(cost.filter, (f) => f.stackKind !== undefined || f.owner !== undefined)) {
        issue(
          out,
          `${path}.filter`,
          'a tap cost names permanents by type, subtype, color and the like: no stackKind or owner',
        );
      }
      break;
    case 'untapPermanents':
      // CR 701.26b, 118.3: "Untap two tapped creatures you control": a count of 1 or more, permanents the player controls, on the battlefield, that are
      // tapped (the engine adds that itself).
      checkFilter(cost.filter, `${path}.filter`, out);
      if (!isCount(cost.count) || cost.count < 1) {
        issue(out, `${path}.count`, 'the number of permanents to untap must be a positive integer');
      }
      if (filterSome(cost.filter, (f) => f.controller === 'opponent')) {
        issue(
          out,
          `${path}.filter.controller`,
          'only permanents you control can be untapped for a cost',
        );
      }
      if (filterSome(cost.filter, (f) => f.tapped !== undefined)) {
        issue(
          out,
          `${path}.filter.tapped`,
          'the permanents untapped for a cost are tapped: the filter does not say so',
        );
      }
      if (filterSome(cost.filter, (f) => f.zone !== undefined && f.zone !== 'battlefield')) {
        issue(out, `${path}.filter.zone`, 'only permanents on the battlefield can be untapped');
      }
      if (filterSome(cost.filter, (f) => f.stackKind !== undefined || f.owner !== undefined)) {
        issue(
          out,
          `${path}.filter`,
          'an untap cost names permanents by type, subtype, color and the like: no stackKind or owner',
        );
      }
      break;
    case 'collectEvidence':
      // CR 701.59a: "collect evidence 8": a positive whole number for the total mana value.
      if (!isCount(cost.amount) || cost.amount < 1) {
        issue(
          out,
          `${path}.amount`,
          'the total mana value of collect evidence must be a positive integer',
        );
      }
      break;
    case 'removeCountersReduction':
      // CR 118.8, 601.2f, 122.1: "you may remove any number of +1/+1 counters from among creatures you control. This spell costs {2} less ...": a kind of counter, the player's own
      // permanents on the battlefield, and a positive whole number of generic mana for each counter.
      if (typeof cost.counter !== 'string' || cost.counter === '') {
        issue(out, `${path}.counter`, 'the kind of counter removed must be named');
      }
      if (!isCount(cost.reduction) || cost.reduction < 1) {
        issue(
          out,
          `${path}.reduction`,
          'the generic mana each counter takes off the cost must be a positive integer',
        );
      }
      checkFilter(cost.among, `${path}.among`, out);
      if (filterSome(cost.among, (f) => f.controller !== undefined && f.controller !== 'you')) {
        issue(
          out,
          `${path}.among`,
          'counters are removed only from permanents you control (CR 118.8)',
        );
      }
      if (filterSome(cost.among, (f) => f.zone !== undefined && f.zone !== 'battlefield')) {
        issue(out, `${path}.among`, 'counters are removed only from permanents on the battlefield');
      }
      if (filterSome(cost.among, (f) => f.stackKind !== undefined || f.owner !== undefined)) {
        issue(
          out,
          `${path}.among`,
          'the permanents are named by type, subtype, color and the like: no stackKind or owner',
        );
      }
      break;
    case 'waterbend':
      // CR 118.8: "you may waterbend {6}": a positive number of generic mana.
      if (!isCount(cost.amount) || cost.amount < 1) {
        issue(out, `${path}.amount`, 'the generic mana of a waterbend must be a positive integer');
      }
      break;
    case 'blight':
      // D-407 (CR 701.68a): "Blight 1": a positive number of -1/-1 counters.
      if (!isCount(cost.count) || cost.count < 1) {
        issue(
          out,
          `${path}.count`,
          'the number of -1/-1 counters of a blight must be a positive integer',
        );
      }
      if (cost.optional !== undefined && cost.optional !== true) {
        issue(out, `${path}.optional`, 'optional must be true when present');
      }
      break;
    case 'sacrifice':
      if (cost.countAmount !== undefined) {
        // CR 701.21a, 118.12a, 608.2c (Archfiend of Spite): "unless they sacrifice that many permanents": the damage that caused the trigger, as the number of permanents of a filter
        // the payer of an `unlessPays` chooses; the `unlessPays` checks the trigger it reads.
        if (!allowTarget) {
          issue(
            out,
            `${path}.countAmount`,
            'an amount of permanents sacrificed is read only in the cost of an unlessPays',
          );
        } else if (kindOf(cost.countAmount) !== 'triggerDamage') {
          issue(
            out,
            `${path}.countAmount`,
            "countAmount is the damage of the trigger ('triggerDamage')",
          );
        }
        if (
          cost.count !== undefined ||
          cost.countX !== undefined ||
          cost.anyNumber !== undefined ||
          cost.alongside !== undefined ||
          cost.differentNames !== undefined ||
          kindOf(cost.what) === 'this' ||
          kindOf(cost.what) === 'target'
        ) {
          issue(
            out,
            `${path}.countAmount`,
            'an amount of permanents is of a filter: no count, X, any number, alongside, different names, this permanent or target',
          );
        }
      }
      if (cost.countX !== undefined) {
        // D-488 (CR 107.3a): "Sacrifice X creatures": the X announced for the ability, of permanents chosen among those that match; no fixed count and not the permanent itself.
        if (cost.countX !== true) {
          issue(out, `${path}.countX`, 'countX must be true when present');
        } else if (cost.count !== undefined) {
          issue(out, `${path}.countX`, 'the number sacrificed is X or a count, not both');
        } else if (kindOf(cost.what) === 'this') {
          issue(out, `${path}.countX`, 'this permanent is sacrificed once: no X');
        }
      }
      if (cost.anyNumber !== undefined) {
        // D-491 (CR 118.8, 701.21a): "you may sacrifice one or more creatures": any number of the permanents that match; only an additional cost of a spell, checked where it stands.
        if (cost.anyNumber !== true) {
          issue(out, `${path}.anyNumber`, 'anyNumber must be true when present');
        } else if (cost.count !== undefined || cost.countX !== undefined) {
          issue(out, `${path}.anyNumber`, 'any number of permanents is no count and no X');
        } else if (kindOf(cost.what) === 'this') {
          issue(out, `${path}.anyNumber`, 'this permanent is sacrificed once: no "any number"');
        }
      }
      if (cost.atLeastOne !== undefined) {
        // D-583 (CR 602.2b, 701.21a): "Sacrifice one or more artifacts": at least one of the permanents that match, so it goes with `anyNumber`; where it may stand is checked there.
        if (cost.atLeastOne !== true || cost.anyNumber !== true) {
          issue(out, `${path}.atLeastOne`, 'atLeastOne is true and goes with anyNumber');
        }
      }
      if (cost.alongside !== undefined) {
        // CR 701.21a, 118.3: "Sacrifice a Swamp and a Forest": one different permanent for `what` and for each filter of `alongside`; an ability's cost only (checked where it stands).
        if (!Array.isArray(cost.alongside) || cost.alongside.length < 1) {
          issue(out, `${path}.alongside`, 'alongside lists at least one more filter');
        } else {
          // "Sacrifice ~ and a legendary artifact" (Mount Doom, CR 701.21a, 118.3): `this` is the first part and `alongside` names the others.
          if (
            cost.count !== undefined ||
            cost.countX !== undefined ||
            cost.anyNumber !== undefined
          ) {
            issue(
              out,
              `${path}.alongside`,
              'a sacrifice of several different permanents names each part by a filter (or the first by this): no count, X or any number',
            );
          }
          cost.alongside.forEach((filter, j) => {
            checkFilter(filter, `${path}.alongside[${j}]`, out);
            if (filterSome(filter, (f) => f.controller === 'opponent')) {
              issue(
                out,
                `${path}.alongside[${j}].controller`,
                'a player can only sacrifice permanents they control',
              );
            }
            if (filter.zone !== undefined && filter.zone !== 'battlefield') {
              issue(
                out,
                `${path}.alongside[${j}].zone`,
                'only permanents on the battlefield can be sacrificed',
              );
            }
          });
        }
      }
      if (cost.differentNames !== undefined) {
        // CR 201.2, 701.21a (Transmutation Font): "Sacrifice three artifact tokens with different names": a count of 2 or more of the permanents a filter matches, no two sharing a name.
        if (cost.differentNames !== true) {
          issue(out, `${path}.differentNames`, 'differentNames must be true when present');
        } else if (
          cost.count === undefined ||
          kindOf(cost.what) === 'this' ||
          kindOf(cost.what) === 'target' ||
          cost.countX !== undefined ||
          cost.anyNumber !== undefined ||
          cost.alongside !== undefined
        ) {
          issue(
            out,
            `${path}.differentNames`,
            'different names go with a count of 2 or more of the permanents a filter matches: not the permanent itself, a target, X, any number or alongside',
          );
        }
      }
      if (cost.count !== undefined) {
        // D-133: "Sacrifice two artifacts": 2 or more, of permanents chosen among those that match.
        if (!isCount(cost.count) || cost.count < 2) {
          issue(
            out,
            `${path}.count`,
            'a sacrifice count is a whole number of 2 or more (one is the default)',
          );
        } else if (kindOf(cost.what) === 'this') {
          issue(out, `${path}.count`, 'this permanent is sacrificed once: no count');
        }
      }
      if (kindOf(cost.what) === 'target') {
        // Enchanter's Bane (CR 701.21a): "unless that player sacrifices it", the permanent a target names; `unlessPays` checks the target and where the cost stands.
        if (!allowTarget) {
          issue(
            out,
            `${path}.what`,
            'a sacrifice of a target is read only in the cost of an unlessPays',
          );
        }
        const ref = cost.what as { readonly id?: unknown };
        if (typeof ref.id !== 'string' || ref.id === '') {
          issue(out, `${path}.what.id`, 'a sacrifice of a target names the target by its id');
        }
        if (
          cost.count !== undefined ||
          cost.countX !== undefined ||
          cost.anyNumber !== undefined ||
          cost.alongside !== undefined
        ) {
          issue(
            out,
            `${path}`,
            'a sacrifice of a target is one permanent: no count, X, any number or alongside',
          );
        }
      } else if (kindOf(cost.what) !== 'this') {
        const what = cost.what as ObjectFilter;
        checkFilter(what, `${path}.what`, out);
        // CR 701.21a: a player can only sacrifice permanents they control, on the battlefield.
        if (filterSome(what, (f) => f.controller === 'opponent')) {
          issue(
            out,
            `${path}.what.controller`,
            'a player can only sacrifice permanents they control',
          );
        }
        if (what.zone !== undefined && what.zone !== 'battlefield') {
          issue(out, `${path}.what.zone`, 'only permanents on the battlefield can be sacrificed');
        }
      }
      break;
    case 'behold':
      if (cost.handOnly !== undefined && cost.handOnly !== true) {
        issue(out, `${path}.handOnly`, 'handOnly must be true when present');
      }
      if (cost.optional !== undefined && cost.optional !== true) {
        issue(out, `${path}.optional`, 'optional must be true when present');
      }
      // CR 701.4 (D-151): the filter is a quality shared by hand cards and permanents, not a zone or controller restriction.
      checkFilter(cost.filter, `${path}.filter`, out);
      if (
        filterSome(
          cost.filter,
          (f) =>
            f.zone !== undefined ||
            f.controller !== undefined ||
            f.owner !== undefined ||
            f.controlledBy !== undefined ||
            f.stackKind !== undefined ||
            f.other !== undefined ||
            f.tapped !== undefined ||
            f.attacking !== undefined ||
            readsCombatOrSource(f),
        )
      ) {
        issue(
          out,
          `${path}.filter`,
          'the quality of a card or permanent: no zone, controller, owner, stackKind, other, or game state',
        );
      }
      break;
    case 'exileThis':
      // D-185: no operand; where it may stand is checked with the ability (`checkActivationCosts`).
      break;
    case 'revealThis':
      // D-462 (CR 701.20a): paid from the hand (`checkActivationCosts`).
      if (cost.forecast !== undefined && cost.forecast !== true) {
        issue(out, `${path}.forecast`, 'forecast must be true when present');
      }
      break;
    case 'revealChosenPlayer':
      // CR 701.20a (Stalking Leonin): no operand; the choice it reveals is the one `choosePlayer.secret` of the same permanent made.
      break;
    case 'discardThis':
      // D-179: the engine marks the cost of a cycling ability itself; a card does not say that its own discard is a cycling.
      if (cost.cycling !== undefined) {
        issue(
          out,
          `${path}.cycling`,
          'cycling is written by the engine for Cycling and typecycling',
        );
      }
      break;
    case 'tapCreatures':
      // CR 702.122a: "total power N or greater" with N a positive integer.
      if (!Number.isSafeInteger(cost.totalPower) || cost.totalPower < 1) {
        issue(out, `${path}.totalPower`, 'total power to tap must be a positive integer');
      }
      break;
    case 'mill':
      // D-208 (CR 701.17): a whole number of one or more cards, the cost of a mana ability.
      if (!isCount(cost.count) || cost.count < 1) {
        issue(out, `${path}.count`, 'mill count must be a positive integer');
      }
      break;
    case 'energyAmount':
      // Issue 105 (CR 107.14, 608.2c): the amount is read as the `mayPay` resolves (the checks of the effect hold it to what it may read).
      if (cost.amount === undefined) issue(out, `${path}.amount`, 'energyAmount needs an amount');
      break;
    case 'energy':
      // D-209 (CR 107.14): a whole number of one or more energy counters, paid by the player an `unlessPays` names.
      if (!isCount(cost.count) || cost.count < 1) {
        issue(out, `${path}.count`, 'energy count must be a positive integer');
      }
      // Issue 114 (CR 107.3a): "Pay X {E}": the X announced for the ability, with a count of 1 that is not read.
      if (cost.countX !== undefined && (cost.countX !== true || cost.count !== 1)) {
        issue(out, `${path}.countX`, 'countX is true, with a count of 1');
      }
      break;
    case 'discard':
      // Issue 101: "Discard X cards": the X announced for the ability, with a count of 0 and nothing that narrows the cards.
      if (cost.countX !== undefined) {
        if (
          cost.countX !== true ||
          cost.count !== 0 ||
          cost.hand !== undefined ||
          cost.filter !== undefined ||
          cost.named !== undefined
        ) {
          issue(
            out,
            `${path}.countX`,
            'countX is true, with a count of 0 and no filter, name or hand',
          );
        }
        break;
      }
      if (cost.hand !== undefined) {
        // D-626: "Discard your hand": the whole hand, so no count, filter or name narrows it.
        if (
          cost.hand !== true ||
          cost.count !== 0 ||
          cost.filter !== undefined ||
          cost.named !== undefined
        ) {
          issue(out, `${path}.hand`, 'hand is true, with a count of 0 and no filter or name');
        }
        break;
      }
      if (!isCount(cost.count) || cost.count < 1) {
        issue(out, `${path}.count`, 'discard count must be a positive integer');
      }
      // Key to the Side-Door (CR 201.2): "with the same name as a legendary permanent you control": one card, a permanent of the payer's that the filter matches.
      if (cost.sameNameAsControlled !== undefined) {
        checkFilter(cost.sameNameAsControlled, `${path}.sameNameAsControlled`, out);
        if (
          cost.count !== 1 ||
          cost.named !== undefined ||
          cost.manaValueOfTarget !== undefined ||
          filterSome(
            cost.sameNameAsControlled,
            (f) => f.zone !== undefined || f.controller !== undefined,
          )
        ) {
          issue(
            out,
            `${path}.sameNameAsControlled`,
            'the same name as a permanent you control: one card, no name or mana value of a target, and a filter with no zone or controller',
          );
        }
      }
      // D-207: "Discard a legendary card", "Discard another card named ~".
      if (cost.filter !== undefined) {
        checkFilter(cost.filter, `${path}.filter`, out);
        if (filterSome(cost.filter, (f) => f.zone !== undefined || f.controller !== undefined)) {
          issue(
            out,
            `${path}.filter`,
            'the cards discarded are in the hand: no zone, no controller',
          );
        }
      }
      if (cost.named !== undefined && cost.named !== true) {
        issue(out, `${path}.named`, 'named must be true when present');
      }
      // Balduvian Horde (CR 701.9b): "discard a card at random" is true or absent, and with no filter (the random pick reads the whole hand).
      if (
        cost.random !== undefined &&
        (cost.random !== true ||
          !allowTarget ||
          cost.filter !== undefined ||
          cost.named !== undefined)
      ) {
        issue(
          out,
          `${path}.random`,
          'random is true, only in the cost of an unlessPays, with no filter or name',
        );
      }
      // Kozilek, the Great Distortion (CR 202.3, 602.2b): the card has the mana value of the spell the first target slot chose; one card, nothing else narrows it.
      if (
        cost.manaValueOfTarget !== undefined &&
        (cost.manaValueOfTarget !== true ||
          cost.count !== 1 ||
          cost.filter !== undefined ||
          cost.named !== undefined)
      ) {
        issue(
          out,
          `${path}.manaValueOfTarget`,
          'manaValueOfTarget is true, with a count of 1 and no filter or name',
        );
      }
      break;
    case 'exileFromGraveyard': {
      // CR 107.3a, 202.3, 602.2b (Osgir, the Reconstructor): "Exile an artifact card with mana value X from your graveyard" reads the X announced for the ability, which it needs.
      const { manaValueX: costX, ...rest } = cost.filter ?? {};
      if (costX !== undefined) {
        if (costX !== true) issue(out, `${path}.filter.manaValueX`, 'manaValueX must be true');
        else if (!costHasX || cost.countX === true) {
          issue(
            out,
            `${path}.filter.manaValueX`,
            'mana value X of the card exiled needs an {X} in the cost of the ability, which does not also set the number of cards',
          );
        }
      }
      checkFilter(cost.filter === undefined ? cost.filter : rest, `${path}.filter`, out);
      if (!isCount(cost.count) || cost.count < 1) {
        issue(out, `${path}.count`, 'count must be a positive integer');
      }
      // Issue 102 (Necropolis Fiend): "Exile X cards from your graveyard" has the count 1 and `countX`.
      if (cost.countX !== undefined && (cost.countX !== true || cost.count !== 1)) {
        issue(out, `${path}.countX`, 'countX must be true, with a count of 1');
      }
      // CR 607.2a (Ludevic, Necrogenius): the cards exiled are remembered by the permanent the ability belongs to.
      if (cost.linked !== undefined && cost.linked !== true) {
        issue(out, `${path}.linked`, 'linked must be true when present');
      }
      // CR 118.3, 404.1: "from a single graveyard" is a fixed number of two or more cards of one graveyard.
      if (
        cost.singleGraveyard !== undefined &&
        (cost.singleGraveyard !== true ||
          cost.countX !== undefined ||
          cost.linked !== undefined ||
          cost.optional !== undefined ||
          costX !== undefined ||
          cost.count < 2)
      ) {
        issue(
          out,
          `${path}.singleGraveyard`,
          'singleGraveyard is true, with a fixed count of 2 or more and nothing else',
        );
      }
      break;
    }
    case 'exileHandCards':
      // CR 118.3, 602.2b (Jhoira of the Ghitu): cards of the player's own hand, described by what they are.
      checkFilter(cost.filter, `${path}.filter`, out);
      if (
        filterSome(
          cost.filter,
          (f) => f.controller !== undefined || f.owner !== undefined || readsCombatOrSource(f),
        )
      ) {
        issue(
          out,
          `${path}.filter`,
          'the cards of the hand are named by what they are: no controller, owner or combat',
        );
      }
      if (!isCount(cost.count) || cost.count < 1) {
        issue(out, `${path}.count`, 'count must be a positive integer');
      }
      break;
    case 'putLinkedExileInGraveyard':
      // CR 607.2a (Shelob, Dread Weaver): a card the permanent exiled with its linked ability, so the filter describes a card in exile.
      checkFilter(cost.filter, `${path}.filter`, out);
      if (cost.filter?.zone !== undefined || cost.filter?.controller !== undefined) {
        issue(
          out,
          `${path}.filter`,
          'the card is one exiled with the permanent: no zone, no controller',
        );
      }
      break;
    case 'putOpponentExileInGraveyard':
      // CR 108.3, 118.3 (Void Attendant): a card in exile an opponent owns, so the filter describes a card in exile with no zone, controller or owner of its own.
      checkFilter(cost.filter, `${path}.filter`, out);
      if (
        cost.filter?.zone !== undefined ||
        cost.filter?.controller !== undefined ||
        cost.filter?.owner !== undefined ||
        cost.filter?.ownedByYou !== undefined ||
        cost.filter?.notOwnedByYou !== undefined
      ) {
        issue(
          out,
          `${path}.filter`,
          'the card is one an opponent owns in exile: no zone, controller or owner',
        );
      }
      // Ulamog's Nullifier (CR 608.2d): "two cards your opponents own".
      if (cost.count !== undefined && (!Number.isSafeInteger(cost.count) || cost.count < 1)) {
        issue(out, `${path}.count`, 'the number of cards is a positive whole number');
      }
      break;
    case 'loyalty':
      // CR 606.4, 606.5 (D-200): [+N], [-N], [0] or [-X].
      if (cost.change !== 'x' && !Number.isSafeInteger(cost.change)) {
        issue(out, `${path}.change`, "a loyalty cost is a whole number or 'x' (for [-X])");
      }
      // CR 606.4, 601.2f: an additional [+N] is worked out by the engine as the ability is activated (`loyaltyCostIncrease`), never written in card data.
      if (cost.increase !== undefined) {
        issue(
          out,
          `${path}.increase`,
          'increase is worked out as the ability is activated, never in card data',
        );
      }
      break;
    case 'removeAllCounters':
      if (typeof cost.counter !== 'string' || cost.counter === '') {
        issue(out, `${path}.counter`, 'counter name must be non-empty');
      }
      break;
    case 'rollDie':
      // CR 706.1a (Clay Golem): a die has at least two sides, each one draw of the seeded generator (which takes a bound up to 2^32).
      if (!isCount(cost.sides) || cost.sides < 2 || cost.sides > 4294967296) {
        issue(out, `${path}.sides`, 'a die has a whole number of sides, from 2 to 2^32');
      }
      break;
    case 'removeCounters':
    case 'putCounters':
      // Gavel of the Righteous, Moxite Refinery: a cost that removes counters may name no kind (counters of any kind, chosen by the player).
      if (
        (typeof cost.counter !== 'string' || cost.counter === '') &&
        !(cost.kind === 'removeCounters' && cost.counter === undefined)
      ) {
        issue(out, `${path}.counter`, 'counter name must be non-empty');
      }
      if (!isCount(cost.count) || cost.count < 1) {
        issue(out, `${path}.count`, 'count must be a positive integer');
      }
      if (cost.kind === 'removeCounters' && cost.countX !== undefined) {
        // Moxite Refinery (CR 107.3a, 602.2b): "Remove X counters": the number is the X announced, so the cost counts one.
        if (cost.countX !== true || cost.count !== 1) {
          issue(out, `${path}.countX`, 'countX must be true, with a count of 1');
        }
      }
      if (cost.kind === 'removeCounters' && cost.fromOne !== undefined) {
        if (cost.fromOne !== true || cost.among === undefined) {
          issue(out, `${path}.fromOne`, 'fromOne must be true, with among naming the permanents');
        }
      }
      if (cost.kind === 'removeCounters' && cost.kinds !== undefined) {
        // Ion Storm: one counter of one of the kinds, off one permanent.
        const kinds: unknown = cost.kinds;
        if (
          !Array.isArray(kinds) ||
          kinds.length < 2 ||
          kinds.some((k) => typeof k !== 'string' || k === '') ||
          new Set(kinds).size !== kinds.length
        ) {
          issue(out, `${path}.kinds`, 'kinds must be two or more different counter names');
        }
        if (cost.counter !== undefined || cost.count !== 1 || cost.countX !== undefined) {
          issue(
            out,
            `${path}.kinds`,
            'a cost that names kinds removes one counter and no kind of its own',
          );
        }
        if (cost.among === undefined || cost.fromOne !== true) {
          issue(
            out,
            `${path}.kinds`,
            'a cost that names kinds takes the counter from one permanent among',
          );
        }
      }
      if (cost.kind === 'removeCounters' && cost.among !== undefined) {
        // Federation Fleet group D (CR 118.3, 122.1): "Remove two +1/+1 counters from among creatures you control": permanents the player controls, on the battlefield.
        checkFilter(cost.among, `${path}.among`, out);
        if (filterSome(cost.among, (f) => f.controller === 'opponent')) {
          issue(
            out,
            `${path}.among.controller`,
            'counters are removed for a cost only from permanents you control',
          );
        }
        if (filterSome(cost.among, (f) => f.zone !== undefined && f.zone !== 'battlefield')) {
          issue(out, `${path}.among.zone`, 'only permanents on the battlefield give up counters');
        }
        if (filterSome(cost.among, (f) => f.stackKind !== undefined || f.owner !== undefined)) {
          issue(
            out,
            `${path}.among`,
            'a remove-counters cost names permanents by type, subtype, color and the like: no stackKind or owner',
          );
        }
      }
      break;
    case 'returnToHand':
      // D-139: "Return an artifact you control to its owner's hand": this permanent, or a choice among the player's own.
      if (cost.toLibraryBottom !== undefined) {
        // CR 401.4: "put this creature on the bottom of its owner's library": one card, so no order to choose.
        if (cost.toLibraryBottom !== true) {
          issue(out, `${path}.toLibraryBottom`, 'it is true or left out');
        } else if (kindOf(cost.what) !== 'this') {
          issue(
            out,
            `${path}.toLibraryBottom`,
            'only this permanent is put on the bottom of its owner’s library',
          );
        }
      }
      if (cost.count !== undefined) {
        if (!isCount(cost.count) || cost.count < 2) {
          issue(
            out,
            `${path}.count`,
            'a return count is a whole number of 2 or more (one is the default)',
          );
        } else if (kindOf(cost.what) === 'this') {
          issue(out, `${path}.count`, 'this permanent is returned once: no count');
        }
      }
      if (kindOf(cost.what) !== 'this') {
        const what = cost.what as ObjectFilter;
        checkFilter(what, `${path}.what`, out);
        if (filterSome(what, (f) => f.controller === 'opponent')) {
          issue(
            out,
            `${path}.what.controller`,
            'only permanents you control can be returned for a cost',
          );
        }
        if (what.zone !== undefined && what.zone !== 'battlefield') {
          issue(out, `${path}.what.zone`, 'only permanents on the battlefield can be returned');
        }
        if (filterSome(what, (f) => f.owner !== undefined || f.stackKind !== undefined)) {
          issue(
            out,
            `${path}.what`,
            'a cost names permanents by type and the like: no owner or stackKind',
          );
        }
      }
      break;
    case 'exilePermanent': {
      // Primordial Mist: "Exile a face-down permanent you control face up": a choice among the player's own permanents on the battlefield.
      const what = cost.filter as ObjectFilter;
      checkFilter(what, `${path}.filter`, out);
      if (filterSome(what, (f) => f.controller === 'opponent')) {
        issue(
          out,
          `${path}.filter.controller`,
          'only permanents you control can be exiled for a cost',
        );
      }
      if (what.zone !== undefined && what.zone !== 'battlefield') {
        issue(out, `${path}.filter.zone`, 'only permanents on the battlefield can be exiled');
      }
      if (filterSome(what, (f) => f.owner !== undefined || f.stackKind !== undefined)) {
        issue(
          out,
          `${path}.filter`,
          'a cost names permanents by type and the like: no owner or stackKind',
        );
      }
      break;
    }
    default:
      issue(out, path, `unknown cost ${kindOf(cost)}`);
  }
}

export function checkCosts(
  costs: readonly Cost[],
  path: string,
  out: Out,
  allowTarget = false,
  costHasX = false,
): void {
  if (!Array.isArray(costs) || costs.length === 0) {
    issue(out, path, 'cost list is empty (an ability with no cost must say {0}, CR 602.1)');
    return;
  }
  costs.forEach((c, i) => {
    checkCost(c, `${path}[${i}]`, out, allowTarget, costHasX);
  });
}

/** Abilities of a face or token that are not a planeswalker's have no loyalty symbol (CR 606.2: a planeswalker's abilities). */
export function loyaltyOffPlaneswalkerIssues(
  types: readonly string[],
  abilities: readonly Ability[],
  path: string,
  out: Out,
): void {
  if (types.includes('planeswalker')) return;
  abilities.forEach((a, i) => {
    if (
      a?.kind === 'activated' &&
      Array.isArray(a.cost) &&
      a.cost.some((c) => c?.kind === 'loyalty')
    ) {
      issue(
        out,
        `${path}.abilities[${i}].cost`,
        'a loyalty ability belongs to a planeswalker (CR 606.2)',
      );
    }
  });
}

/** Whether a player selector can name more than one player (the effects of one player, as the designations, refuse it). */
function namesSeveralPlayers(player: PlayerSelector | undefined): boolean {
  return (
    player?.kind === 'eachPlayer' ||
    player?.kind === 'eachOpponent' ||
    player?.kind === 'eachOtherOpponent' ||
    player?.kind === 'eachPlayerExcept' ||
    player?.kind === 'attackedPlayers' ||
    player?.kind === 'triggerDamagedPlayers' ||
    player?.kind === 'triggerAttackedPlayers' ||
    player?.kind === 'triggerSourceControllers' ||
    player?.kind === 'combatDamagedByNamed' ||
    player?.kind === 'all'
  );
}

export const DESIGNATIONS = ['monarch', 'citysBlessing', 'initiative', 'enduringStory'];

/** The players a condition names: no target and no trigger subject to read there (D-131). */
function checkConditionPlayers(sel: PlayerSelector, path: string, out: Out): void {
  switch (sel?.kind) {
    case 'you':
    case 'eachPlayer':
    case 'eachOpponent':
    case 'defendingPlayer':
    case 'playerToYourRight':
    case 'chosenPlayer':
    case 'enteredChosenPlayer':
    case 'enchantedPlayer':
      break;
    case 'all':
      if (!Array.isArray(sel.of) || sel.of.length < 2) {
        issue(out, `${path}.of`, 'all names at least two player selectors');
      } else {
        sel.of.forEach((member, i) => {
          checkConditionPlayers(member, `${path}.of[${i}]`, out);
        });
      }
      break;
    case 'controllerOf':
    case 'ownerOf':
      // D-139: this permanent, or the permanent it is attached to ("unless that player is the monarch", that player being the
      // controller of the enchanted creature).
      if (kindOf(sel.of) !== 'this' && kindOf(sel.of) !== 'attached') {
        issue(
          out,
          `${path}.of`,
          'a condition names the controller or owner of this permanent or of the one it is attached to, not of a target or the trigger subject',
        );
      }
      break;
    default:
      issue(
        out,
        path,
        `a condition names its players by you, each player, each opponent, defending player or this permanent's controller, not ${kindOf(sel)}`,
      );
  }
}

// ---- Effects

/** The count of `triggerPlayerControlsAtLeast` (CR 603.4, 109.4): permanents on the battlefield the filter matches, of the player of the event, so the filter names no controller and no other zone. */
function checkTriggerPlayerControls(
  c: Extract<Condition, { readonly kind: 'triggerPlayerControlsAtLeast' }>,
  path: string,
  out: Out,
): void {
  checkFilter(c.filter, `${path}.filter`, out);
  if (c.filter?.zone !== undefined && c.filter.zone !== 'battlefield') {
    issue(out, `${path}.filter.zone`, 'only permanents on the battlefield can be counted');
  }
  if (c.filter?.controller !== undefined) {
    issue(
      out,
      `${path}.filter.controller`,
      'the player of the event is the one whose permanents are counted',
    );
  }
  if (!isCount(c.count) || c.count < 1) {
    issue(out, `${path}.count`, 'count must be a positive integer');
  }
}

/** A condition (see `Condition`): a count of permanents or opponents, or a combination. */
/**
 * `triggerPlayer`: the condition is the intervening "if" of a triggered ability whose event is about a player (CR 603.4), which `triggerPlayerStat` may read
 * (the player stays on the stack with the ability, so it is read again as the ability resolves).
 */
export interface ConditionScope {
  readonly triggerPlayer?: boolean;
  /** The intervening "if" of a `dealsCombatDamage` trigger to a creature: `damagedDealtExcessThisTurn` reads the creature damaged (CR 120.10, 603.4). */
  readonly triggerDamagedObject?: boolean;
}

export function checkCondition(
  c: Condition,
  path: string,
  out: Out,
  scope: ConditionScope = {},
): void {
  const positive = (n: unknown): boolean => isCount(n) && n >= 1;
  switch (c?.kind) {
    case 'revealedOrControlledAsCast': // the face must list the same optional reveal (`checkRevealedOrControlled`)
      checkFilter(c.filter, `${path}.filter`, out);
      break;
    case 'controlsAtLeast':
      checkFilter(c.filter, `${path}.filter`, out);
      // "You control" counts the condition's controller's battlefield permanents.
      if (c.filter?.zone !== undefined && c.filter.zone !== 'battlefield') {
        issue(out, `${path}.filter.zone`, 'only permanents on the battlefield can be counted');
      }
      if (c.filter?.controller !== undefined && c.filter.controller !== 'you') {
        issue(out, `${path}.filter.controller`, "'you control' counts the permanents you control");
      }
      if (!positive(c.count)) issue(out, `${path}.count`, 'count must be a positive integer');
      break;
    case 'defendingPlayerControlsAtLeast':
      // CR 508.5 (Bouncing Beebles): the battlefield permanents of the defending player, so the filter names no controller of its own.
      checkFilter(c.filter, `${path}.filter`, out);
      if (c.filter?.zone !== undefined && c.filter.zone !== 'battlefield') {
        issue(out, `${path}.filter.zone`, 'only permanents on the battlefield can be counted');
      }
      if (c.filter?.controller !== undefined) {
        issue(
          out,
          `${path}.filter.controller`,
          "the permanents are the defending player's: no controller",
        );
      }
      if (!positive(c.count)) issue(out, `${path}.count`, 'count must be a positive integer');
      break;
    case 'thisPowerParity':
      if (c.parity !== 'even' && c.parity !== 'odd') {
        issue(out, `${path}.parity`, 'parity is even or odd');
      }
      break;
    case 'opponentsAtLeast':
    case 'playersLostAtLeast':
      if (!positive(c.count)) issue(out, `${path}.count`, 'count must be a positive integer');
      break;
    case 'opponentPoisonAtLeast':
      if (!positive(c.count)) issue(out, `${path}.count`, 'count must be a positive integer');
      break;
    case 'opponentCardsInHand':
      // CR 402.1: the number of cards in an opponent's hand against a whole number.
      checkHandComparison(c.compare, `${path}.compare`, out);
      break;
    case 'opponentControlsNone':
      // CR 109.4 (Hagra Mauling): the same filter rules as `opponentControlsAtLeast`.
      checkFilter(c.filter, `${path}.filter`, out);
      if (filterSome(c.filter, (f) => f.zone !== undefined && f.zone !== 'battlefield')) {
        issue(out, `${path}.filter.zone`, 'only permanents on the battlefield can be counted');
      }
      if (filterSome(c.filter, (f) => f.controller !== undefined)) {
        issue(
          out,
          `${path}.filter.controller`,
          'the opponent is named by the condition: the filter sets no controller',
        );
      }
      break;
    case 'opponentControlsAtLeast':
      // D-135: some one opponent's battlefield permanents that match the filter; whose they are and where they are are the condition's.
      checkFilter(c.filter, `${path}.filter`, out);
      if (filterSome(c.filter, (f) => f.zone !== undefined && f.zone !== 'battlefield')) {
        issue(out, `${path}.filter.zone`, 'only permanents on the battlefield can be counted');
      }
      if (filterSome(c.filter, (f) => f.controller !== undefined)) {
        issue(
          out,
          `${path}.filter.controller`,
          'the opponent is named by the condition: the filter sets no controller',
        );
      }
      if (!positive(c.count)) issue(out, `${path}.count`, 'count must be a positive integer');
      break;
    case 'duringStep':
      if (!isOneOf(c.step, COMBAT_STEPS)) {
        issue(out, `${path}.step`, `unknown combat step ${JSON.stringify(c.step)}`);
      }
      break;
    case 'classLevelIs':
      // CR 716.2a (D-235): the level the Class is at, a whole number from 1.
      if (!Number.isSafeInteger(c.level) || c.level < 1) {
        issue(out, `${path}.level`, 'a class level is a whole number from 1');
      }
      break;
    case 'descendedThisTurn':
      // Raphael, Fiendish Savior (CR 404.1): the card types of the card put into the graveyard, when given.
      if (c.types !== undefined) {
        checkEnumList(out, `${path}.types`, c.types, CARD_TYPES, 'card type');
        if (c.types.length === 0) issue(out, `${path}.types`, 'types names at least one card type');
      }
      break;
    case 'playerAttackedYouLastTurn':
    case 'cardLeftYourGraveyard':
    case 'playedLandThisTurn':
    case 'yourMainPhase':
    case 'beforeBlockers':
    case 'youWereAttackedThisCombat':
    case 'beforeAttackers':
    case 'yourTurn':
    case 'opponentsEndStep':
    case 'yourUpkeep':
    case 'endOfCombatStep':
      // D-187, D-206: no parameters.
      break;
    case 'sacrificedThisTurn':
      // CR 701.21a (Evendo Brushrazer): the card types the permanent had and whether it is a token, both optional.
      if (c.token !== undefined && typeof c.token !== 'boolean') {
        issue(out, `${path}.token`, 'token must be a boolean when present');
      }
      if (c.types !== undefined) {
        for (const [i, t] of (Array.isArray(c.types) ? c.types : []).entries()) {
          if (!CARD_TYPES.includes(t))
            issue(out, `${path}.types[${i}]`, `unknown card type ${String(t)}`);
        }
        if (!Array.isArray(c.types)) issue(out, `${path}.types`, 'types is a list of card types');
      }
      break;
    case 'destroyedThisTurn':
      // CR 701.8a (Cobra Trap): the card types the permanent had and had not as it was destroyed, both optional.
      checkEnumList(out, `${path}.types`, c.types, CARD_TYPES, 'card type');
      checkEnumList(out, `${path}.notTypes`, c.notTypes, CARD_TYPES, 'card type');
      for (const key of Object.keys(c)) {
        if (!['kind', 'types', 'notTypes'].includes(key)) {
          issue(
            out,
            `${path}.${key}`,
            'the destroyed permanents record only their controller and card types',
          );
        }
      }
      break;
    case 'firstEndStep':
      break;
    case 'yourCombatPhase':
      // Issue 144: no parameters but `first` (Tifa, Martial Artist).
      if (c.first !== undefined && c.first !== true)
        issue(out, `${path}.first`, 'first is true or absent');
      if (c.anyTurn !== undefined && c.anyTurn !== true)
        issue(out, `${path}.anyTurn`, 'anyTurn is true or absent');
      break;
    case 'controlsGreatest':
      // D-139: the permanent with the greatest stat among those the filter matches; whose they are is the condition's business.
      checkFilter(c.filter, `${path}.filter`, out);
      if (!isOneOf(c.stat, ['power', 'toughness', 'manaValue'])) {
        issue(out, `${path}.stat`, `unknown stat ${JSON.stringify(c.stat)}`);
      }
      if (filterSome(c.filter, (f) => f.zone !== undefined && f.zone !== 'battlefield')) {
        issue(out, `${path}.filter.zone`, 'only permanents on the battlefield can be compared');
      }
      if (filterSome(c.filter, (f) => f.controller !== undefined)) {
        issue(
          out,
          `${path}.filter.controller`,
          "the permanents compared are everyone's: the filter sets no controller",
        );
      }
      break;
    case 'spellCouldTarget':
      // CR 603.4, 707.10e (Exterminator Magmarch): the spell of a castSpell trigger (checked with the trigger, validate.ts) and the permanents it could be aimed at.
      if (kindOf(c.spell) !== 'triggerSubject') {
        issue(
          out,
          `${path}.spell`,
          'spellCouldTarget reads the spell the trigger is about (triggerSubject)',
        );
      }
      checkFilter(c.filter, `${path}.filter`, out);
      if (filterSome(c.filter, (f) => f.zone !== undefined && f.zone !== 'battlefield')) {
        issue(
          out,
          `${path}.filter`,
          'the objects a copy of a spell is aimed at are permanents on the battlefield',
        );
      }
      break;
    case 'attackedPlayerPoisoned':
    case 'attackedHasMoreLifeThanYou':
    case 'attackedHasMoreLifeThanOtherOpponent':
    case 'noOpponentHasMoreLifeThanAttacked':
      // D-648: no parameters; where it may stand (the intervening "if" of a playerAttacksOpponent trigger) is checked with the trigger (validate.ts).
      break;
    case 'attackedPlayerHasDesignation':
      // CR 725.1: a designation a player has; where it may stand (an `attacks` trigger at a player) is checked with the trigger (validate.ts).
      if (!isOneOf(c.designation, DESIGNATIONS)) {
        issue(out, `${path}.designation`, `unknown designation ${JSON.stringify(c.designation)}`);
      }
      break;
    case 'attackersAtYouAtLeast':
      // D-643: read from the declaration of the attack event; where it may stand (the intervening "if" of an attackBatch trigger) is checked with the trigger (validate.ts).
      if (!isCount(c.count) || c.count < 1) {
        issue(out, `${path}.count`, 'count must be a positive integer');
      }
      break;
    case 'attackersAttackedYou':
      // D-149: read from the declaration of the attack event. Only a conditional effect of an attackBatch trigger has it (the conditional effect check below), or, CR 603.4 (Mirkwood
      // Trapper: "if they aren't attacking you"), the intervening "if" of one, which `validateCard` checks with the trigger (validate.ts).
      if (!path.endsWith('interveningIf') && !path.includes('interveningIf.')) {
        issue(
          out,
          path,
          'attackersAttackedYou is only valid in a conditional effect or the intervening "if" of an attackBatch trigger (D-149)',
        );
      }
      break;
    case 'didPrevious':
    case 'thisWayAtLeast':
    case 'youDiscardedGreatestThisWay':
    case 'movedTotalManaValue':
    case 'movedAtLeast':
    case 'allTargetsLegal':
    case 'movedShareAllCardTypes':
    case 'movedShareColorNonland':
    case 'manaValueAtMostAmount':
    case 'manaValueAtLeastAmount':
    case 'powerAtMostAmount':
    case 'objectMatches':
    case 'discardedAsCostMatches':
    case 'sacrificedAsCostMatches':
    case 'returnedAsCostMatches':
      // D-135: these read what a resolving effect knows (what it did, the object it names), so only a `conditional` effect has them.
      issue(out, path, `${c.kind} is only valid in a conditional effect (D-135)`);
      break;
    case 'giftPromised': // D-135: the face must have the Gift keyword (`checkCastFace`)
    case 'offspringPaid': // CR 702.175a: the face must have the Offspring keyword (`checkCastFace`)
      break;
    case 'lifeTotal':
      if (c.player !== undefined && c.player !== 'opponent' && c.player !== 'any') {
        issue(out, `${path}.player`, 'player must be opponent or any when present');
      }
      // D-133, CR 119.1: a life total (or how far it is above the starting life total) against a whole number.
      if (!isOneOf(c.compare?.cmp, ['atLeast', 'atMost', 'equal'])) {
        issue(out, `${path}.compare.cmp`, `unknown comparison ${JSON.stringify(c.compare?.cmp)}`);
      }
      if (c.aboveStarting !== undefined && c.aboveStarting !== true) {
        issue(out, `${path}.aboveStarting`, 'aboveStarting must be true when present');
      }
      if (!Number.isSafeInteger(c.compare?.value)) {
        issue(out, `${path}.compare.value`, 'a life total is compared with a whole number');
      } else if (c.aboveStarting !== true && (c.compare?.value ?? 0) < 0) {
        issue(
          out,
          `${path}.compare.value`,
          'a life total is compared with a non-negative number (only the difference from the starting life total may be negative)',
        );
      }
      break;
    case 'thisMatches':
      // D-133: the permanent this condition belongs to, against a filter; where it is and whose it is are the permanent's.
      checkFilter(c.filter, `${path}.filter`, out);
      if (filterSome(c.filter, (f) => f.zone !== undefined || f.stackKind !== undefined)) {
        issue(
          out,
          `${path}.filter`,
          'thisMatches looks at this permanent where it is: no zone or stackKind',
        );
      }
      if (filterSome(c.filter, (f) => f.controller !== undefined && f.controller !== 'you')) {
        issue(out, `${path}.filter`, "thisMatches may only name its own controller ('you')");
      }
      break;
    case 'ownTurnNumber':
      // D-149: the player's own turn, and how many turns they have had.
      if (!isOneOf(c.compare?.cmp, ['atLeast', 'atMost', 'equal'])) {
        issue(out, `${path}.compare.cmp`, `unknown comparison ${JSON.stringify(c.compare?.cmp)}`);
      }
      if (!isCount(c.compare?.value) || (c.compare?.value ?? 0) < 1) {
        issue(out, `${path}.compare.value`, 'turns are counted from 1: a positive whole number');
      }
      break;
    case 'manaSpentAtLeast':
      // D-206: the mana spent on the spell that caused a cast trigger.
      if (!isCount(c.count) || c.count < 1) {
        issue(out, `${path}.count`, 'the mana spent is a whole number of 1 or more');
      }
      // Issue 1125 (Inga and Esika): "mana from creatures": a card type of the sources.
      if (c.fromType !== undefined && !(CARD_TYPES as readonly string[]).includes(c.fromType)) {
        issue(out, `${path}.fromType`, `unknown card type ${JSON.stringify(c.fromType)}`);
      }
      break;
    case 'colorlessManaSpentAtLeast':
      // CR 601.2h (Desecrate Reality): the colorless mana spent on the source spell.
      if (!isCount(c.count) || c.count < 1) {
        issue(out, `${path}.count`, 'the colorless mana spent is a whole number of 1 or more');
      }
      break;
    case 'manaSpentMoreThanSourcePower': // CR 601.2h (Liberator): no field, as the next.
    case 'manaSpentLessThanManaValue':
      // CR 601.2h, 202.3 (Ancient Cellarspawn): no field; the spell that caused a cast trigger.
      break;
    case 'manaSpentFromSubtype':
      // CR 601.2h (Smaug, Wicked Worm): the mana of a source of this subtype spent on the spell that caused a cast trigger.
      if (typeof c.subtype !== 'string' || c.subtype === '') {
        issue(
          out,
          `${path}.subtype`,
          'the subtype of the source of the mana must be a non-empty string',
        );
      }
      break;
    case 'spellTargets':
      // D-207: a filter of the objects the spell targets (battlefield permanents).
      checkFilter(c.filter, `${path}.filter`, out);
      break;
    case 'castFromZone':
      // D-206: the zone the source spell was cast from.
      if (!isOneOf(c.zone, ZONES))
        issue(out, `${path}.zone`, `unknown zone ${JSON.stringify(c.zone)}`);
      break;
    case 'castAnotherSameNameThisGame':
      if (Object.keys(c).some((key) => key !== 'kind')) {
        issue(out, path, 'the cast-another-spell-of-the-same-name condition has no extra fields');
      }
      break;
    case 'emergeCostPaid':
      // Adipose Offspring (CR 702.119a): no extra fields.
      break;
    case 'manaColorSpent':
      // Patagia Viper (CR 601.2h): one of the five colors.
      if (!isOneOf(c.color, COLORS)) {
        issue(out, `${path}.color`, `unknown color ${JSON.stringify(c.color)}`);
      }
      break;
    case 'colorManaSpentAtLeast':
      // Adamant (CR 601.2h): one of the five colors, and a whole number of 1 or more.
      if (!isOneOf(c.color, COLORS)) {
        issue(out, `${path}.color`, `unknown color ${JSON.stringify(c.color)}`);
      }
      if (!isCount(c.count) || c.count < 1) {
        issue(out, `${path}.count`, 'the mana of a color spent is a whole number of 1 or more');
      }
      break;
    case 'wasCast':
      // Amped Raptor (CR 601.2a): "if you cast it from your hand" names the hand only.
      if (c.from !== undefined && c.from !== 'hand') {
        issue(out, `${path}.from`, 'wasCast names the hand only');
      }
      break;
    case 'sameNameAtLeast':
      // D-149: some name shared by `count` of the controller's permanents that match; whose they are is the condition's.
      checkFilter(c.filter, `${path}.filter`, out);
      if (filterSome(c.filter, (f) => f.zone !== undefined && f.zone !== 'battlefield')) {
        issue(out, `${path}.filter.zone`, 'only permanents on the battlefield can be counted');
      }
      if (filterSome(c.filter, (f) => f.controller !== undefined)) {
        issue(
          out,
          `${path}.filter.controller`,
          "the permanents counted are the controller's: the filter sets no controller",
        );
      }
      if (!isCount(c.count) || c.count < 2) {
        issue(out, `${path}.count`, 'count is a whole number of 2 or more');
      }
      break;
    case 'controlCommander':
      if (c.yours !== undefined && c.yours !== true) {
        issue(out, `${path}.yours`, 'yours must be true when present');
      }
      break;
    case 'chosenOption':
      // D-151: a linked ability of "choose Khans or Dragons" (`checkChosen`: the face must ask for it and name the option).
      if (typeof c.option !== 'string' || c.option === '') {
        issue(out, `${path}.option`, 'an option is a non-empty name');
      }
      break;
    case 'controlsRingBearer':
      // CR 701.54e (D-196): read from the permanents of the controller; no operand.
      break;
    case 'thisIsRingBearer':
      // CR 701.54e: the permanent the condition belongs to is its controller's Ring-bearer; no operand.
      break;
    case 'ringTemptedAtLeast':
      // CR 701.54c: the times the Ring has tempted the controller, a whole number of 1 or more.
      if (!isCount(c.times) || c.times < 1) {
        issue(out, `${path}.times`, 'ringTemptedAtLeast times is a whole number of 1 or more');
      }
      break;
    case 'thisHarnessed':
      // CR 701.64b: the permanent the condition belongs to is harnessed; no operand.
      break;
    case 'thisMonstrous':
      // CR 701.37b: the permanent the condition belongs to is monstrous; no operand.
      break;
    case 'thisRenowned':
      // CR 702.112b: the permanent the condition belongs to is renowned; no operand.
      break;
    case 'thisSaddled':
      // CR 702.171b: the permanent the condition belongs to is saddled; no operand.
      break;
    case 'thisEnteredThisTurn':
      // D-423 (CR 400.7): the permanent the condition belongs to entered this turn; no operand.
      break;
    case 'paired':
      // CR 702.95b (D-286): the permanent the condition belongs to is paired with a creature; no operand. Where it may stand (a static ability that
      // `derive` reads, an intervening "if") is checked with the ability.
      break;
    case 'soulbondReady':
      issue(
        out,
        path,
        "soulbondReady is the intervening 'if' of the abilities the engine builds for soulbond (CR 702.95a); a card writes the keyword",
      );
      break;
    case 'subjectControllerHasMore':
      // D-229: where it may stand (an intervening "if" of a trigger with a permanent as its subject) is checked with the trigger (validate.ts).
      if (!isOneOf(c.stat, PLAYER_STATS))
        issue(out, `${path}.stat`, `unknown stat ${String(c.stat)}`);
      break;
    case 'subjectGreaterThanEach':
      // CR 603.10a, 208.1 (Selvala): the filter describes the other permanents on the battlefield, whoever controls them.
      checkFilter(c.filter, `${path}.filter`, out);
      if (
        c.filter !== undefined &&
        (c.filter.zone !== undefined ||
          c.filter.controller !== undefined ||
          c.filter.owner !== undefined)
      ) {
        issue(out, `${path}.filter`, 'the filter names no zone, controller or owner');
      }
      if (!isOneOf(c.stat, ['power', 'toughness'])) {
        issue(out, `${path}.stat`, `unknown stat ${String(c.stat)}: power or toughness`);
      }
      break;
    case 'subjectMatches':
      // CR 603.10a (Endless Evil): the filter describes the permanent the event is about; where it may stand is checked with the trigger (validate.ts).
      checkFilter(c.filter, `${path}.filter`, out);
      if (
        c.filter !== undefined &&
        (c.filter.zone !== undefined ||
          c.filter.controller !== undefined ||
          c.filter.owner !== undefined)
      ) {
        issue(out, `${path}.filter`, 'the filter names no zone, controller or owner');
      }
      break;
    case 'subjectControlledByYou':
    case 'subjectHadToAttack':
    case 'subjectEnlisted':
    case 'subjectWasAloneInCombat':
    case 'notAddedManaWithThisAbility':
      // Where it may stand (the intervening "if" of a trigger about a permanent, or a conditional effect of one) is checked with the trigger (validate.ts, `checkEffectCondition`).
      break;
    case 'subjectStat':
      if (!isOneOf(c.stat, ['power', 'toughness'])) {
        issue(out, `${path}.stat`, `unknown stat ${String(c.stat)}: power or toughness`);
      }
      if (!isOneOf(c.compare?.cmp, ['atLeast', 'atMost', 'equal'])) {
        issue(out, `${path}.compare.cmp`, `unknown comparison ${JSON.stringify(c.compare?.cmp)}`);
      }
      if (!Number.isSafeInteger(c.compare?.value)) {
        issue(out, `${path}.compare.value`, 'a power or toughness is compared with a whole number');
      }
      break;
    case 'putCountersThisTurn':
      // CR 122.6 (Lasting Tarfire): the turn log of the controller of the ability; no parameter is needed.
      if (c.counter !== undefined && (typeof c.counter !== 'string' || c.counter === '')) {
        issue(out, `${path}.counter`, 'counter name must be non-empty when present');
      }
      if (c.onType !== undefined && !(CARD_TYPES as readonly string[]).includes(c.onType)) {
        issue(out, `${path}.onType`, `unknown card type ${String(c.onType)}`);
      }
      break;
    case 'defendingPlayerHasMore':
    case 'triggerPlayerHasMore':
      // Where it may stand (an intervening "if" of a trigger whose event is about a player) is checked with the trigger (validate.ts).
      if (!isOneOf(c.stat, PLAYER_STATS))
        issue(out, `${path}.stat`, `unknown stat ${String(c.stat)}`);
      break;
    case 'damagedDealtExcessThisTurn':
      // CR 120.10, 603.4 (Overclocked Electromancer): the creature the combat damage of the trigger was dealt to; only the intervening "if" of such a trigger.
      if (scope.triggerDamagedObject !== true) {
        issue(
          out,
          path,
          'damagedDealtExcessThisTurn reads the creature a combat damage trigger is about: it is only valid in the intervening "if" of a trigger about combat damage to a creature',
        );
      }
      break;
    case 'triggerPlayerTurn':
    case 'triggerPlayerAttackedYouLastTurn':
      // Where it may stand (an intervening "if" of a trigger whose event is about a player) is checked with the trigger (validate.ts).
      break;
    case 'triggerPlayerControlsAtLeast':
      // CR 603.4, 109.4 (Turf War): "if that player controls one or more lands with contested counters on them", the intervening "if" of a trigger about a player.
      if (scope.triggerPlayer === true) {
        checkTriggerPlayerControls(c, path, out);
        break;
      }
      issue(
        out,
        path,
        'triggerPlayerControlsAtLeast reads the player the event of a trigger is about: it is only valid in a conditional effect or the intervening "if" of such a trigger, not as a static condition or the condition of another trigger',
      );
      break;
    case 'triggerPlayerHasMost':
      // Battle Angels of Tyr: only in a conditional effect of a trigger about a player (`checkEffectCondition`).
      issue(
        out,
        path,
        'triggerPlayerHasMost is only valid in a conditional effect of a triggered ability whose event is about a player',
      );
      break;
    case 'triggerPlayerStat':
      // CR 603.4, 402.1 (Ghirapur Orrery): "if that player has no cards in hand", the intervening "if" of a trigger about a player, read as the ability triggers and as it resolves.
      if (scope.triggerPlayer === true) {
        if (!isOneOf(c.stat, PLAYER_STATS))
          issue(out, `${path}.stat`, `unknown stat ${String(c.stat)}`);
        if (!isOneOf(c.compare?.cmp, ['atLeast', 'atMost', 'equal'])) {
          issue(out, `${path}.compare.cmp`, `unknown comparison ${JSON.stringify(c.compare?.cmp)}`);
        }
        if (!Number.isSafeInteger(c.compare?.value)) {
          issue(out, `${path}.compare.value`, 'a player stat is compared with a whole number');
        }
        break;
      }
      issue(
        out,
        path,
        'triggerPlayerStat reads the player the event of a trigger is about: it is only valid in a conditional effect or the intervening "if" of such a trigger, not as a static condition or the condition of another trigger',
      );
      break;
    case 'triggerPlayerIsOpponent':
    case 'triggerPlayerControlsCommander':
      // CR 603.2b, 608.2c: read as the instruction comes up, from the player the event is about: only in a conditional effect of a trigger about a player (`checkEffectCondition`).
      issue(
        out,
        path,
        `${c.kind} reads the player the event of a trigger is about as an instruction comes up: it is only valid in a conditional effect of such a trigger, not as an intervening "if" or a static condition`,
      );
      break;
    case 'attackingMostLife':
      // D-151 (Dethrone): read from the combat of the source, which must be an attacking creature.
      break;
    case 'attackersTotalPower':
      if (!isCount(c.atLeast) || c.atLeast < 1) {
        issue(out, `${path}.atLeast`, 'atLeast must be a positive integer');
      }
      break;
    case 'enteredThisTurn':
      // D-151 (Celebration): permanents that entered under the controller's control this turn, by card type and by token or card.
      if (!isCount(c.count) || c.count < 1) {
        issue(out, `${path}.count`, 'count must be a positive integer');
      }
      checkEnumList(out, `${path}.types`, c.types, CARD_TYPES, 'card type');
      checkEnumList(out, `${path}.notTypes`, c.notTypes, CARD_TYPES, 'card type');
      if (
        c.subtypes !== undefined &&
        (!Array.isArray(c.subtypes) ||
          c.subtypes.length === 0 ||
          c.subtypes.some((s) => typeof s !== 'string' || s === ''))
      ) {
        issue(out, `${path}.subtypes`, 'subtypes must be a non-empty list of names when present');
      }
      // Lilypad Village (CR 205.3m): one of two or more subtypes.
      if (
        c.subtypesAnyOf !== undefined &&
        (!Array.isArray(c.subtypesAnyOf) ||
          c.subtypesAnyOf.length < 2 ||
          c.subtypesAnyOf.some((s) => typeof s !== 'string' || s === ''))
      ) {
        issue(
          out,
          `${path}.subtypesAnyOf`,
          'subtypesAnyOf must be a list of two or more names when present',
        );
      }
      if (c.token !== undefined && typeof c.token !== 'boolean') {
        issue(out, `${path}.token`, 'token must be a boolean when present');
      }
      if (c.other !== undefined && c.other !== true) {
        issue(out, `${path}.other`, 'other is true when present');
      }
      if (c.opponent !== undefined && c.opponent !== true) {
        issue(out, `${path}.opponent`, 'opponent is true when present');
      }
      // CR 400.7, 110.2: "another" leaves out the permanent with the condition, which never came in under an opponent.
      if (c.other === true && c.opponent === true) {
        issue(out, `${path}.other`, 'other cannot be said with opponent');
      }
      // CR 102.2 (Whiplash Trap): the count of one opponent alone, so there must be opponents' entries to count.
      if (c.perOpponent !== undefined && c.perOpponent !== true) {
        issue(out, `${path}.perOpponent`, 'perOpponent is true when present');
      }
      if (c.perOpponent === true && c.opponent !== true) {
        issue(out, `${path}.perOpponent`, 'perOpponent needs opponent');
      }
      break;
    case 'aPlayerCardsInHand': // Lorehold group 3, CR 402.1: the same shape, for the hands of the players
    case 'cardsInLibrary': // D-331, CR 401.1: the same shape, for the library
    case 'cardsInGraveyard':
      // D-229, CR 404.1: the number of cards in the controller's graveyard against a whole number.
      if (!isOneOf(c.compare?.cmp, ['atLeast', 'atMost', 'equal'])) {
        issue(out, `${path}.compare.cmp`, `unknown comparison ${JSON.stringify(c.compare?.cmp)}`);
      }
      if (!Number.isSafeInteger(c.compare?.value)) {
        issue(out, `${path}.compare.value`, 'a card count is compared with a whole number');
      }
      // CR 404.1, 102.2 (Into the Story): only a graveyard condition names whose graveyard: an opponent's.
      if (
        (c as { readonly player?: unknown }).player !== undefined &&
        !(c.kind === 'cardsInGraveyard' && c.player === 'anOpponent')
      ) {
        issue(out, `${path}.player`, 'only cardsInGraveyard names a player, and only anOpponent');
      }
      // CR 404.1, 205.3m (Tomb Tyrant): a kind of card counted in the controller's graveyard; no zone, controller or owner of its own, and not with an opponent's graveyard.
      if (c.kind === 'cardsInGraveyard' && c.filter !== undefined) {
        checkFilter(c.filter, `${path}.filter`, out);
        if (c.player !== undefined) {
          issue(
            out,
            `${path}.filter`,
            'a filter counts the controller’s graveyard: not with player',
          );
        }
        for (const key of ['zone', 'controller'] as const) {
          if (c.filter[key] !== undefined) {
            issue(
              out,
              `${path}.filter.${key}`,
              `the cards counted are in the graveyard: no ${key}`,
            );
          }
        }
      }
      break;
    case 'playerDealtDamage':
      // D-151, CR 120.3: damage dealt to the controller or to an opponent this turn.
      if (!isOneOf(c.player, ['you', 'opponent'])) {
        issue(out, `${path}.player`, `unknown player ${JSON.stringify(c.player)}`);
      }
      if (!isCount(c.atLeast) || c.atLeast < 1) {
        issue(out, `${path}.atLeast`, 'atLeast must be a positive integer');
      }
      break;
    case 'combatDamagedBy':
      // D-475, CR 120.2a: the kind of source: card types, subtypes and (relative to the controller) who controlled it, nothing else.
      checkCombatDamageSourceKind(c.filter, `${path}.filter`, 'combatDamagedBy', out);
      break;
    case 'ownsAndControlsNamed':
      // D-278, CR 701.42a: the permanent the ability belongs to and a permanent of a card type with a name.
      if (typeof c.name !== 'string' || c.name === '') {
        issue(out, `${path}.name`, 'the name of the other permanent must be a non-empty string');
      }
      if (!isOneOf(c.type, CARD_TYPES)) {
        issue(out, `${path}.type`, `unknown card type ${JSON.stringify(c.type)}`);
      }
      break;
    case 'lifeGainedThisTurn':
      // D-252, CR 119.3: the life the controller has gained this turn.
      if (!isCount(c.atLeast) || c.atLeast < 1) {
        issue(out, `${path}.atLeast`, 'atLeast must be a positive integer');
      }
      break;
    case 'castFromGraveyardThisTurn':
      if (Object.keys(c).some((key) => key !== 'kind')) {
        issue(out, path, 'the cast-from-a-graveyard condition has no extra fields');
      }
      break;
    case 'aPlayerLostLifeThisTurn':
      // CR 119.3: some player lost at least this much life this turn.
      if (!isCount(c.atLeast) || c.atLeast < 1) {
        issue(out, `${path}.atLeast`, 'atLeast must be a positive integer');
      }
      if (c.opponent !== undefined && c.opponent !== true) {
        issue(out, `${path}.opponent`, 'opponent, when given, must be true');
      }
      break;
    case 'aPlayerDiscardedThisTurn':
      // CR 701.9: some player, or some opponent, discarded a card this turn.
      if (Object.keys(c).some((key) => key !== 'kind' && key !== 'opponent')) {
        issue(out, path, 'the discarded-this-turn condition has only an opponent field');
      }
      if (c.opponent !== undefined && c.opponent !== true) {
        issue(out, `${path}.opponent`, 'opponent, when given, must be true');
      }
      break;
    case 'lifeBelowHalfStarting':
      // CR 119.1, 903.7: "an opponent's life total is less than half their starting life total".
      if (c.player !== undefined && c.player !== 'opponent' && c.player !== 'any') {
        issue(out, `${path}.player`, 'player must be opponent or any when present');
      }
      if (c.orEqual !== undefined && c.orEqual !== true) {
        issue(out, `${path}.orEqual`, 'orEqual, when given, must be true');
      }
      break;
    case 'lifeGainedAndLostThisTurn':
      if (Object.keys(c).some((key) => key !== 'kind')) {
        issue(out, path, 'the gained-and-lost-life condition has no extra fields');
      }
      break;
    case 'youLostLifeThisTurn':
      // CR 119.3 (Starlit Soothsayer, The Book of Vile Darkness): at least `atLeast` life lost this turn; `orGained` ("gained or lost life") asks for exactly one life.
      if (!isCount(c.atLeast) || c.atLeast < 1) {
        issue(out, `${path}.atLeast`, 'atLeast must be a positive integer');
      }
      if (c.orGained !== undefined && c.orGained !== true) {
        issue(out, `${path}.orGained`, 'orGained must be true when present');
      } else if (c.orGained === true && c.atLeast !== 1) {
        issue(out, `${path}.orGained`, 'gained or lost life is read with atLeast 1');
      }
      break;
    case 'spellsCastLastTurn':
      // Issue 345 (CR 601.2i): `none`, or `aPlayerAtLeast` with a positive count.
      if (c.mode !== 'none' && c.mode !== 'aPlayerAtLeast') {
        issue(out, `${path}.mode`, 'mode is none or aPlayerAtLeast');
      } else if (c.mode === 'none' && c.atLeast !== undefined) {
        issue(out, `${path}.atLeast`, 'none takes no count');
      } else if (c.mode === 'aPlayerAtLeast' && (!isCount(c.atLeast) || c.atLeast < 1)) {
        issue(out, `${path}.atLeast`, 'atLeast must be a positive integer');
      }
      break;
    case 'spellsCastThisTurn':
      // D-318, CR 601.2i: the spells the controller has cast this turn.
      if (!isCount(c.atLeast) || c.atLeast < 1) {
        issue(out, `${path}.atLeast`, 'atLeast must be a positive integer');
      }
      // D-444: only the spells of these card types count; at least one, each a card type.
      if (c.ofTypes !== undefined) {
        if (!Array.isArray(c.ofTypes) || c.ofTypes.length === 0) {
          issue(out, `${path}.ofTypes`, 'ofTypes names at least one card type');
        } else {
          checkEnumList(out, `${path}.ofTypes`, c.ofTypes, CARD_TYPES, 'card type');
        }
      }
      // CR 205.2a (Lyse Hext): "noncreature spells": the spells with none of these card types; not with `ofTypes`.
      if (c.notOfTypes !== undefined) {
        if (!Array.isArray(c.notOfTypes) || c.notOfTypes.length === 0) {
          issue(out, `${path}.notOfTypes`, 'notOfTypes names at least one card type');
        } else {
          checkEnumList(out, `${path}.notOfTypes`, c.notOfTypes, CARD_TYPES, 'card type');
        }
        if (c.ofTypes !== undefined) {
          issue(out, `${path}.notOfTypes`, 'ofTypes and notOfTypes are not read together');
        }
      }
      // CR 105.2 (Veil of Summer): "a blue or black spell": at least one color.
      if (c.ofColors !== undefined) {
        if (!Array.isArray(c.ofColors) || c.ofColors.length === 0) {
          issue(out, `${path}.ofColors`, 'ofColors names at least one color');
        } else {
          checkEnumList(out, `${path}.ofColors`, c.ofColors, COLORS, 'color');
        }
      }
      // CR 601.2a (Wrangler of the Damned): "a spell from your hand"; the controller's own spells.
      if (c.fromHand !== undefined) {
        if (c.fromHand !== true) {
          issue(out, `${path}.fromHand`, 'fromHand must be true when present');
        } else if (c.opponent === true) {
          issue(out, `${path}.fromHand`, 'fromHand is not read with opponent');
        }
      }
      // CR 102.2 (Captain Mar-Vell): "an opponent has cast a spell this turn".
      if (c.opponent !== undefined && c.opponent !== true) {
        issue(out, `${path}.opponent`, 'opponent must be true when present');
      }
      // CR 601.2i (Focus the Mind): "another spell": the source spell is not counted; the controller's own spells only.
      if (c.otherThanThis !== undefined) {
        if (c.otherThanThis !== true) {
          issue(out, `${path}.otherThanThis`, 'otherThanThis must be true when present');
        } else if (c.opponent === true) {
          issue(out, `${path}.otherThanThis`, 'otherThanThis is not read with opponent');
        }
      }
      break;
    case 'cardsCycledThisTurn':
      // CR 702.29a (Spellpyre Phoenix): the cards the controller cycled this turn.
      if (!isCount(c.atLeast) || c.atLeast < 1) {
        issue(out, `${path}.atLeast`, 'atLeast must be a positive integer');
      }
      break;
    case 'loyaltyAbilityActivatedThisTurn':
      break;
    case 'attackedWithCreaturesThisTurn':
      // Issue 279, CR 508.1: the different creatures the controller attacked with this turn.
      if (!isCount(c.atLeast) || c.atLeast < 1) {
        issue(out, `${path}.atLeast`, 'atLeast must be a positive integer');
      }
      break;
    case 'chosenAtLeast':
      issue(
        out,
        path,
        'chosenAtLeast reads a choice earlier in the same resolution: it is only valid in a conditional effect after it',
      );
      break;
    case 'coinFlipsAllWon':
    case 'coinFlipsWonAtLeast':
    case 'coinFlipWon':
      // CR 705.2: who won a flip is read in the `conditional` after the flip (`checkEffectCondition`), nowhere else.
      issue(
        out,
        path,
        'coinFlipWon reads the coin flipped earlier in the same resolution: it is only valid in a conditional effect after a coin flip of the same sequence',
      );
      break;
    case 'clashWon':
      // CR 701.30d: who won a clash is read in the `conditional` or `repeatWhile` after the clash (`checkEffectCondition`), nowhere else.
      issue(
        out,
        path,
        'clashWon reads the clash earlier in the same resolution: it is only valid in a conditional effect after a clash of the same sequence',
      );
      break;
    case 'allChose':
    case 'choicesMatch':
    case 'voteMost':
    case 'noObjectVotes':
    case 'voteTied':
      // CR 701.38a: the tally of a vote is read in the `conditional` effect after the vote (`checkEffectCondition`), nowhere else.
      issue(
        out,
        path,
        `${c.kind} reads the vote earlier in the same resolution: it is only valid in a conditional effect after a vote of the same sequence`,
      );
      break;
    case 'rolledAtLeast':
    case 'diceResultCount':
    case 'dieResultAbove':
    case 'dieResult':
      // D-271, CR 706.2: the result of a die is read in the `conditional` effect after the roll (`checkEffectCondition`), nowhere else.
      issue(
        out,
        path,
        `${c.kind} reads the die rolled earlier in the same resolution: it is only valid in a conditional effect after a rollDie of the same sequence`,
      );
      break;
    case 'thisDealtCombatDamageToPlayerThisTurn':
      // CR 510.2, 603.10a: the permanent the ability belongs to dealt combat damage to a player this turn; nothing to check.
      break;
    case 'thisDealtDamageThisTurn':
      // CR 120.3 (Chandra, Fire of Kaladesh): the damage the permanent the ability belongs to has dealt this turn.
      if (!isCount(c.atLeast) || c.atLeast < 1) {
        issue(out, `${path}.atLeast`, 'atLeast must be a positive integer');
      }
      break;
    case 'yourNoncombatDamageThisTurn':
      // CR 120.3 (Temple of Power): the turn's noncombat damage of your sources of one color.
      if (!['W', 'U', 'B', 'R', 'G'].includes(c.color)) {
        issue(out, `${path}.color`, 'color is one of the five');
      }
      if (!isCount(c.atLeast) || c.atLeast < 1) {
        issue(out, `${path}.atLeast`, 'atLeast must be a positive integer');
      }
      break;
    case 'thisAndOthersAttackedThisCombat':
      // CR 508.1 (Kytheon): the permanent the ability belongs to and `others` more of the combat's attackers.
      if (!isCount(c.others) || c.others < 1) {
        issue(out, `${path}.others`, 'others must be a positive integer');
      }
      break;
    case 'thisAttackedThisTurn':
    case 'thisInCombat':
      // CR 702.142a (Boast): no parameters; the permanent the ability belongs to.
      break;
    case 'defendingPlayerControlsMostCreatures':
      // Hooded Horror: no parameters; read against the combat in progress.
      break;
    case 'blockingOrBlockedBy':
      // CR 506.4, 509.1g (Sting, the Glinting Dagger): the creature `of` names against the creatures that block it or that it blocks, which `filter` describes.
      if (kindOf(c.of) !== 'this' && kindOf(c.of) !== 'attached') {
        issue(
          out,
          `${path}.of`,
          'blockingOrBlockedBy reads this permanent or the one it is attached to',
        );
      }
      checkFilter(c.filter, `${path}.filter`, out);
      break;
    case 'attachedControlledByAnother': // CR 303.4e, 613.1b (Dog Umbra): no fields
      break;
    case 'attachedIsAttacking': // CR 508.1 (Ace's Baseball Bat): no fields
      break;
    case 'attackingAlone':
      // CR 506.5 (Security Bypass): the creature `of` names against the other attackers of the combat.
      if (kindOf(c.of) !== 'this' && kindOf(c.of) !== 'attached') {
        issue(
          out,
          `${path}.of`,
          'attackingAlone reads this permanent or the one it is attached to',
        );
      }
      break;
    case 'thisDiscardedThisTurn':
      // CR 702.187b (Mayhem): no parameters; the card the ability belongs to.
      break;
    case 'thisInYourGraveyard':
      // D-271, CR 113.6b: no parameters; where it may stand is checked with the trigger (validate.ts).
      break;
    case 'thisSolved':
      // CR 719.3a: no parameters; the permanent the ability belongs to.
      break;
    case 'thisSuspended':
      // CR 702.62b: no parameters; where it may stand is checked with the trigger (validate.ts).
      break;
    case 'thisExiled':
      // CR 113.6b: no parameters; where it may stand is checked with the trigger (validate.ts).
      break;
    case 'thisInCommandOrBattlefield':
    case 'thisInCommandZone':
      // CR 113.6b (Eminence): no parameters; where it may stand is checked with the trigger (validate.ts).
      break;
    case 'thisOnBattlefield':
      // CR 603.4 (Animate Dead): no parameters; the permanent the ability belongs to.
      break;
    case 'xAtLeast': // issue 233: the X of the spell is at least a whole number of 1 or more
      if (!Number.isSafeInteger(c.value) || c.value < 1) {
        issue(out, `${path}.value`, 'xAtLeast names a whole number of at least 1');
      }
      break;
    case 'kicked':
      // CR 702.33f: "kicked with its [A] kicker" names the mana of one kicker cost (`checkCastFace` matches it with the face's "Kicker [A] and/or [B]").
      if (
        c.withKicker !== undefined &&
        (!Array.isArray(c.withKicker) ||
          c.withKicker.length === 0 ||
          !c.withKicker.every((s) => typeof s === 'string'))
      ) {
        issue(out, `${path}.withKicker`, 'withKicker names the mana symbols of a kicker cost');
      }
      break;
    case 'castInOwnMainPhase': // issue 244: no parameters; it reads the spell it is asked of
    case 'sacrificedAsCost': // D-491: the face must list a cost that sacrifices any number of permanents (`checkSacrificedAsCost`)
    case 'additionalCostPaid': // CR 118.8, 701.68a: the face must list an optional blight additional cost (`checkAdditionalCostPaid`)
    case 'replicated': // D-129: the face must list a replicate cost (`checkCastFace`)
    case 'casualtyPaid': // CR 702.153a: the one the keyword expands to
    case 'conspirePaid': // CR 702.78a: the one the keyword expands to
    case 'cameUnderControlSinceLastUpkeep': // D-127: where it may stand is checked with the trigger (validate.ts)
    case 'escaped': // D-124: the face must list an escape cost (`checkCastFace`)
    case 'foretold': // CR 702.143a: the face must list a foretell cost (`checkCastFace`)
      break;
    case 'castForAlternative': // CR 118.9 (Baleful Mastery): the face must list the alternative cost (`checkCastFace`)
      if (c.alternative !== 'payMana' && c.alternative !== 'madness' && c.alternative !== 'prowl') {
        issue(
          out,
          `${path}.alternative`,
          'castForAlternative names the payMana, madness or prowl alternative cost',
        );
      }
      break;
    case 'counterPutOnThisThisTurn': // Wakka (CR 122.6): the permanent with the ability; an optional kind of counter
      if (c.counter !== undefined && (typeof c.counter !== 'string' || c.counter === '')) {
        issue(out, `${path}.counter`, 'counter must be a non-empty string when present');
      }
      if (c.by !== undefined && c.by !== 'you') {
        issue(out, `${path}.by`, "by is 'you' when present");
      }
      break;
    case 'subjectPowerLessThanThis': // Shelinda (CR 208.1): where it may stand is checked with the trigger (validate.ts)
      break;
    case 'subjectSharesNameWith':
      // CR 201.2 (Guardian Project): a list of filters, each with the zone it looks in; where it may stand is checked with the trigger (validate.ts).
      if (!Array.isArray(c.among) || c.among.length === 0) {
        issue(out, `${path}.among`, 'among is a non-empty list of filters');
        break;
      }
      c.among.forEach((filter, i) => {
        checkFilter(filter, `${path}.among[${i}]`, out);
        if (filter !== undefined && filter.zone !== 'battlefield' && filter.zone !== 'graveyard') {
          issue(
            out,
            `${path}.among[${i}].zone`,
            'each filter looks in the battlefield or a graveyard',
          );
        }
      });
      break;
    case 'subjectGreaterPt': // D-120: where it may stand is checked with the trigger (validate.ts)
      // Federation Fleet group D: "if it has greater power than ~" compares the power alone.
      if (c.onlyPower !== undefined && c.onlyPower !== true) {
        issue(out, `${path}.onlyPower`, 'onlyPower must be true when present');
      }
      break;
    case 'ringBearerChosen':
      // Galadriel group 1 (CR 701.54a): the creature chosen by the tempting of this trigger; where it may stand is checked with the trigger (validate.ts).
      if (c.other !== undefined && c.other !== true) {
        issue(out, `${path}.other`, 'other must be true when present');
      }
      break;
    case 'abilityActivatedTimes':
      issue(
        out,
        path,
        'abilityActivatedTimes counts the activations of an activated ability: it is only valid in a conditional effect of one',
      );
      break;
    case 'abilityResolvedTimes':
      issue(
        out,
        path,
        'abilityResolvedTimes reads the resolution of a triggered ability: it is only valid in a conditional effect of one',
      );
      break;
    case 'amountIs':
      // D-131: an amount that reads the game now, compared with a whole number.
      checkStateAmount(c.amount, `${path}.amount`, out, 'a condition');
      if (!isOneOf(c.compare?.cmp, ['atLeast', 'atMost', 'equal'])) {
        issue(out, `${path}.compare.cmp`, `unknown comparison ${JSON.stringify(c.compare?.cmp)}`);
      }
      if (!isCount(c.compare?.value)) {
        issue(out, `${path}.compare.value`, 'a count is compared with a non-negative whole number');
      }
      break;
    case 'amountIsPrime':
      // Zimone, All-Questioning: an amount that reads the game now, which is or is not a prime number.
      checkStateAmount(c.amount, `${path}.amount`, out, 'a condition');
      break;
    case 'amountGreaterThan':
      // CR 603.4, 608.2c: two amounts that read the game now, the first strictly greater than the second.
      checkStateAmount(c.amount, `${path}.amount`, out, 'a condition');
      checkStateAmount(c.than, `${path}.than`, out, 'a condition');
      break;
    case 'completedDungeon':
      // CR 309.7: whether one of the players the selector names has completed a dungeon.
      checkConditionPlayers(c.player, `${path}.player`, out);
      break;
    case 'playerHasRadCounters':
      // CR 122.1i, 728.1: whether one of the players the selector names has a rad counter. A condition has no targets and reads no trigger subject.
      checkConditionPlayers(c.player, `${path}.player`, out);
      break;
    case 'maxSpeed':
      // CR 702.179e: whether one of the players the selector names has speed 4. A condition has no targets and reads no trigger subject.
      checkConditionPlayers(c.player, `${path}.player`, out);
      break;
    case 'playerHasDesignation':
      // D-131: whether the designation's holder is one of the players the selector names (so "an opponent is the
      // monarch" is `eachOpponent`). A condition has no targets and reads no trigger subject.
      if (!isOneOf(c.designation, DESIGNATIONS)) {
        issue(out, `${path}.designation`, `unknown designation ${JSON.stringify(c.designation)}`);
      }
      if (c.asTurnBegan !== undefined && (c.asTurnBegan !== true || c.designation !== 'monarch')) {
        issue(out, `${path}.asTurnBegan`, 'asTurnBegan is true and of the monarch');
      }
      checkConditionPlayers(c.player, `${path}.player`, out);
      break;
    case 'sourceHasAnyCounter':
      break;
    case 'sourceHasCounter':
      if (typeof c.counter !== 'string' || c.counter === '') {
        issue(out, `${path}.counter`, 'counter name must be non-empty');
      }
      if (c.atLeast !== undefined && (!Number.isInteger(c.atLeast) || c.atLeast < 1)) {
        issue(out, `${path}.atLeast`, 'atLeast is a whole number of 1 or more');
      }
      break;
    case 'and':
    case 'or':
      if (!Array.isArray(c.terms) || c.terms.length === 0) {
        issue(out, `${path}.terms`, `${c.kind} needs at least one term`);
      } else {
        c.terms.forEach((t, i) => {
          checkCondition(t, `${path}.terms[${i}]`, out, scope);
        });
      }
      break;
    case 'not':
      checkCondition(c.term, `${path}.term`, out, scope);
      break;
    default:
      issue(out, path, `unknown condition ${kindOf(c)}`);
  }
}

/**
 * Whether the effect always moves objects, so that the `moved` reference of a later effect has
 * something to mean: an `exile`, `destroy` or `moveToZone`, or a sequence containing one. A
 * `conditional` may not run its branch, so it does not count.
 */
function movesObjects(e: Effect): boolean {
  if (e?.kind === 'sequence') return Array.isArray(e.effects) && e.effects.some(movesObjects);
  // Lorehold group 1: "you may exile that card from your graveyard. If you do, you may play that card this turn": the card a declined `may` did not exile is no card (`moved` is empty).
  if (e?.kind === 'may') return movesObjects(e.effect);
  // CR 608.2c: "If you do, put a +1/+1 counter on this creature and exile the top card of your library. You may play that card this turn.": the cards the branch that ran moved are "that card"; when the condition fails nothing moved and `moved` is empty (`lastMoved` outlives the queued branch).
  if (e?.kind === 'conditional') {
    return movesObjects(e.effect) || (e.else !== undefined && movesObjects(e.else));
  }
  // D-139: a `createToken` produces objects `moved` names too ("create a token, then attach this to it").
  return (
    // Rise and Shine: a `setTypes` with `remember` names what it changed ("that became a creature this way").
    (e?.kind === 'setTypes' && 'remember' in e && e.remember === true) ||
    e?.kind === 'exile' ||
    e?.kind === 'destroy' ||
    e?.kind === 'moveToZone' ||
    // Call for Aid (CR 611.2c): "Untap those creatures. They gain haste": the permanents a `gainControl` took are "those creatures".
    e?.kind === 'gainControl' ||
    // CR 701.12a: the permanents an `exchangeControlOfAll` exchanged are "those creatures".
    e?.kind === 'exchangeControlOfAll' ||
    // CR 701.6a, 614.1a: the spell a `counter` with `exileInstead` exiled is "it" ("then you may cast it without paying its mana cost").
    // CR 113.7a (Green Slime): the permanents whose abilities a `counter` countered are "that permanent" ("If a permanent's ability is countered this way, destroy that permanent").
    e?.kind === 'counter' ||
    e?.kind === 'createToken' ||
    // Cloudform (CR 701.40a, 400.7j): the face-down creature a `manifest` made is "it" ("manifest the top card of your library and attach ~ to it").
    e?.kind === 'manifest' ||
    // D-639: the tokens `createCopies` and `populate` made are "they" / "it" / "those tokens" ("Exile those tokens at the beginning of the next end step").
    e?.kind === 'createCopies' ||
    // Wildfire Devils (CR 701.13): the card a player exiled from their graveyard is "that card" (`copyCardAndCast` of `moved`).
    e?.kind === 'exileOwnGraveyardCard' ||
    // Malcolm: a `discard` with `remember` names the card discarded.
    (e?.kind === 'discard' && e.remember === true) ||
    // Arcane Artisan (CR 400.7j): the card a player exiled from their hand is "that card" (a token that's a copy of it, "if a creature card is exiled this way").
    e?.kind === 'exileOwnHandCard' ||
    e?.kind === 'populate' ||
    // CR 701.47a (Grishnákh): the Army an `amass` chose is "the amassed Army" of the reflexive ability that follows it.
    e?.kind === 'amass' ||
    // Twilight Diviner: the token `copyOneOfTriggerCards` made is "it".
    e?.kind === 'copyOneOfTriggerCards' ||
    e?.kind === 'copyEachOfTriggerCards' ||
    // D-145: the card found by a `revealUntil` is "it".
    e?.kind === 'revealUntil' ||
    // D-151: the cards `exileTop` exiled are "those cards", and the card Discover found is "the discovered card".
    e?.kind === 'exileTop' ||
    // Gonti: the card `lookAtTop` exiled face down from another player's library is "that card" (`take.to` `exileFaceDownUnlinked`).
    (e?.kind === 'lookAtTop' &&
      (e.take?.to === 'exileFaceDownUnlinked' ||
        e.take?.to === 'exile' ||
        // CR 701.62a: "that creature" after manifest dread is the creature it manifested (the cards put into the graveyard are not it).
        e.take?.to === 'manifest')) ||
    // CR 701.20a, 400.7j: the card `revealTopCard` revealed is "that card" ("Reveal the top card of your library. Draw cards equal to that card's mana value").
    e?.kind === 'revealTopCard' ||
    // D-235: the card `exileRandomFromGraveyard` exiled is "the exiled card".
    e?.kind === 'exileRandomFromGraveyard' ||
    // Death Toll deck group B: the cards `chooseRandomFromGraveyard` picked are "it" ("If it's a creature card, put it onto the battlefield").
    e?.kind === 'chooseRandomFromGraveyard' ||
    // D-393: the card `exileRandomFromHand` exiled is "it" ("If it's a land card, you may put it onto the battlefield").
    e?.kind === 'exileRandomFromHand' ||
    e?.kind === 'exileUntilCast' ||
    // Ripples of Potential (CR 701.34a): the permanents a `proliferate` put a counter on are "those permanents that had a counter put on them this way".
    e?.kind === 'proliferate' ||
    // D-660, D-661, D-663: the cards exiled by `exileUntilFound`, `exileTopAnyNumber` and `exilePiles` are "the cards exiled this way" (`opponentChoosesCard` keeps the others).
    e?.kind === 'exileUntilFound' ||
    e?.kind === 'opponentChoosesCard' ||
    // The objects `assimilate` assimilated are "it" ("Assimilate that card. ...").
    e?.kind === 'assimilate' ||
    e?.kind === 'handCards' ||
    e?.kind === 'exileTopAnyNumber' ||
    e?.kind === 'exilePiles' ||
    // D-177: the cards a `search` found and put somewhere are "it" and "that land" ("Then if you control four or more lands, untap that land").
    e?.kind === 'search' ||
    // D-216: the card a `lookAndSplit` exiled is "the exiled card" ("You may play the exiled card this turn").
    (e?.kind === 'lookAndSplit' && e.exile > 0) ||
    // D-658: the card a `lookAtTop` put onto the battlefield is "it" ("If an Equipment is put onto the battlefield this way, you may attach it to a creature you control").
    (e?.kind === 'lookAtTop' && e.take?.to === 'battlefield') ||
    // Chrome Courier (CR 608.2c): "If you put an artifact card into your hand this way" after "Put one of them into your hand and the other into your graveyard": the card taken (one,
    // `min` and `max` of 1) and the one that went to the graveyard are what `moved` names, read with `objectMatches` `inZone` `hand`.
    (e?.kind === 'lookAtTop' &&
      (e.take?.to === undefined || e.take.to === 'hand') &&
      e.take?.min === 1 &&
      e.take.max === 1) ||
    // D-327: the cards a `mill` put into a graveyard are "that card" ("Mill a card. You may play that card this turn.").
    e?.kind === 'mill' ||
    // Enlightened Confidant (CR 701.25a, 608.2c): the cards a `surveil` put into the graveyard are "that card" ("If you put a card ... into your graveyard this way, put that card into your hand").
    e?.kind === 'surveil' ||
    // Lorehold group 1: the card `exileFromTriggerCards` exiled is "it" ("If you do, you may cast it this turn").
    e?.kind === 'exileFromTriggerCards' ||
    // Issue 121 (Finale of Promise): the spells a `castCard` with `remember` cast are "those spells" ("If X is 10 or more, copy each of those spells twice").
    (e?.kind === 'castCard' && e.remember === true) ||
    // Cmdr. Troi (CR 608.2g, 707.10): the spell a `castFree` with `remember` cast is "that spell" ("If they do, you copy that spell").
    (e?.kind === 'castFree' && e.remember === true) ||
    // Galadriel group 3: the card a `draw` with `reveal` drew is "that card" ("Draw a card and reveal it. ... that card's mana value").
    (e?.kind === 'draw' && e.reveal === true)
  );
}

const TOKEN_PRESET_NAMES: readonly TokenPreset[] = [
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
];

/** The player selectors that name one player: what an effect with a single "it" (`exileRandomFromHand`) takes. */
const SINGLE_PLAYER_KINDS: readonly (string | undefined)[] = [
  'you',
  'controllerOf',
  'ownerOf',
  'target',
  'defendingPlayer',
  'playerToYourRight',
  'chosenPlayer',
  'enteredChosenPlayer',
  'otherEnteredChosenPlayer',
  'enchantedPlayer',
  'triggerPlayer',
];

function checkSacrificeSelector(
  sel: SacrificeSelector,
  path: string,
  scope: Scope,
  out: Out,
): void {
  // CR 701.21a, 603.2c (Gorbag of Minas Morgul): "you may sacrifice it" in a trigger about a permanent: the engine sacrifices the permanent the event is about if its controller
  // (the controller of the ability) still controls it.
  if (kindOf(sel) === 'triggerSubject') {
    checkSubjectRef(sel as ObjectRef, 'permanent', path, scope, out);
    return;
  }
  if (kindOf(sel) !== 'choose') {
    checkObjectSelector(sel as ObjectSelector, path, scope, out);
    return;
  }
  const choose = sel as ChooseSelector;
  // CR 603.2c (Descendants' Fury): "sacrifice one of them" names the creatures that dealt the combat damage of the batch trigger.
  if (choose.fromTriggerSources !== undefined) {
    if (choose.fromTriggerSources !== true) {
      issue(out, `${path}.fromTriggerSources`, 'fromTriggerSources must be true when present');
    } else if (scope.triggerSources !== true) {
      issue(
        out,
        `${path}.fromTriggerSources`,
        "fromTriggerSources needs a triggered ability of a combatDamageBatch trigger: 'them' are the creatures that dealt the damage",
      );
    }
  }
  if (choose.dealtCombatDamageToYou !== undefined && choose.dealtCombatDamageToYou !== true) {
    issue(
      out,
      `${path}.dealtCombatDamageToYou`,
      'dealtCombatDamageToYou must be true when present',
    );
  }
  checkFilter(choose.filter, `${path}.filter`, out, undefined, undefined, {
    ...(scope.sacrificedEarlier === true ? { afterSacrifice: true } : {}),
  });
  // CR 701.21a: a player can only sacrifice their own permanents, so the filter may not name others.
  if (filterSome(choose.filter, (f) => f.controller === 'opponent')) {
    issue(out, `${path}.filter.controller`, 'a player can only sacrifice permanents they control');
  }
  if (choose.filter.zone !== undefined && choose.filter.zone !== 'battlefield') {
    issue(out, `${path}.filter.zone`, 'only permanents on the battlefield can be sacrificed');
  }
  // D-135: "any number of other permanents" (no count) and "the greatest power among" (a stat).
  if (choose.anyNumber !== undefined && choose.anyNumber !== true) {
    issue(out, `${path}.anyNumber`, 'anyNumber must be true when present');
  }
  if (choose.anyNumber === true && choose.count !== undefined) {
    issue(out, `${path}.count`, 'any number of permanents has no count');
  }
  // CR 701.21a, 608.2d (Ravenous Rotbelly): "sacrifice up to three Zombies": none up to a count, so it needs a count and is not "any number".
  if (choose.upTo !== undefined) {
    if (choose.upTo !== true) {
      issue(out, `${path}.upTo`, 'upTo must be true when present');
    } else if (choose.count === undefined || choose.anyNumber === true) {
      issue(out, `${path}.upTo`, 'up to a number of permanents needs a count and is not anyNumber');
    }
  }
  // D-187: "one or more": at least one of any number.
  if (
    choose.atLeastOne !== undefined &&
    (choose.atLeastOne !== true || choose.anyNumber !== true)
  ) {
    issue(out, `${path}.atLeastOne`, 'atLeastOne is true and goes with anyNumber');
  }
  if (
    choose.greatest !== undefined &&
    !isOneOf(choose.greatest, ['power', 'toughness', 'manaValue'])
  ) {
    issue(out, `${path}.greatest`, `unknown stat ${JSON.stringify(choose.greatest)}`);
  }
  if (choose.least !== undefined && !isOneOf(choose.least, ['power', 'toughness', 'manaValue'])) {
    issue(out, `${path}.least`, `unknown stat ${JSON.stringify(choose.least)}`);
  }
  if (choose.least !== undefined && choose.greatest !== undefined) {
    issue(out, `${path}.least`, 'a choice is of the greatest or of the least, not both');
  }
  // D-131: a number, or an amount read as the effect runs ("each player sacrifices X creatures").
  if (choose.count !== undefined) {
    if (typeof choose.count === 'number' && (!isCount(choose.count) || choose.count < 1)) {
      issue(out, `${path}.count`, 'count must be a positive integer');
    } else if (typeof choose.count !== 'number') {
      checkAmount(choose.count, `${path}.count`, scope, out);
    }
  }
}

/**
 * The `choose` selector of `turnFaceUp` ("you may turn a permanent you control face up", CR 608.2d): the controller chooses one of the face-down permanents they control that match; the
 * other fields of a choice are for other effects.
 */
function checkChooseTurnUp(sel: ChooseSelector, path: string, out: Out): void {
  checkFilter(sel.filter, `${path}.filter`, out);
  if (sel.filter?.controller !== 'you') {
    issue(
      out,
      `${path}.filter.controller`,
      "a choice of what to turn face up is among the permanents you control: set controller to 'you'",
    );
  }
  if (sel.filter?.zone !== undefined && sel.filter.zone !== 'battlefield') {
    issue(out, `${path}.filter.zone`, 'only permanents on the battlefield are face down');
  }
  if (
    sel.count !== undefined ||
    sel.anyNumber !== undefined ||
    sel.upTo !== undefined ||
    sel.greatest !== undefined ||
    sel.least !== undefined ||
    sel.chosenBy !== undefined
  ) {
    issue(
      out,
      path,
      'a turn-face-up choice picks one permanent: only filter and optional belong to it',
    );
  }
}

/**
 * The `choose` selector of `tap` ("tap X untapped Myr you control", D-139): the controller chooses among the untapped permanents on the
 * battlefield they control that match (CR 608.2d), none to all (`anyNumber`) or `count` of them.
 */
function checkChooseTap(sel: ChooseSelector, path: string, scope: Scope, out: Out): void {
  checkFilter(sel.filter, `${path}.filter`, out);
  if (
    sel.greatest !== undefined ||
    sel.least !== undefined ||
    sel.dealtCombatDamageToYou !== undefined ||
    sel.fractionOfOwn !== undefined ||
    sel.optional !== undefined
  ) {
    issue(out, path, 'greatest, least and optional do not belong to a tap choice');
  }
  if (sel.filter?.controller !== 'you') {
    issue(
      out,
      `${path}.filter.controller`,
      "a choice of what to tap is among the permanents you control: set controller to 'you'",
    );
  }
  if (sel.filter?.zone !== undefined && sel.filter.zone !== 'battlefield') {
    issue(out, `${path}.filter.zone`, 'only permanents on the battlefield can be tapped');
  }
  if (sel.filter?.tapped !== undefined) {
    issue(
      out,
      `${path}.filter.tapped`,
      'a tap choice is among untapped permanents: leave tapped out',
    );
  }
  if (sel.anyNumber !== undefined && sel.anyNumber !== true) {
    issue(out, `${path}.anyNumber`, 'anyNumber must be true when present');
  }
  if (sel.anyNumber === true && sel.count !== undefined) {
    issue(out, `${path}.count`, 'any number of permanents has no count');
  }
  if (sel.atLeastOne !== undefined) {
    issue(out, `${path}.atLeastOne`, 'atLeastOne belongs to a sacrifice choice (D-187)');
  }
  // Issue 102 (Tasigur): "of an opponent's choice": an opponent picks among the controller's own cards of a graveyard; not an offer, not a choice among cards moved.
  if (sel.chosenBy !== undefined) {
    if (
      sel.chosenBy !== 'opponent' ||
      sel.filter?.zone !== 'graveyard' ||
      sel.filter?.controller !== 'you' ||
      sel.optional !== undefined ||
      sel.fromMoved !== undefined ||
      sel.alsoGraveyard !== undefined ||
      sel.anyNumber !== undefined
    ) {
      issue(
        out,
        `${path}.chosenBy`,
        "chosenBy is 'opponent', for a card of the controller's graveyard, with no optional, fromMoved, alsoGraveyard or anyNumber",
      );
    }
  }
  if (sel.count !== undefined) {
    if (typeof sel.count === 'number' && (!isCount(sel.count) || sel.count < 1)) {
      issue(out, `${path}.count`, 'count must be a positive integer');
    } else if (typeof sel.count !== 'number') {
      checkAmount(sel.count, `${path}.count`, scope, out);
    }
  }
}

/**
 * The `choose` selector of `untap` ("Untap up to three lands", D-216, CR 701.26a): none up to `count` of the tapped permanents on the battlefield that the
 * filter matches, whoever controls them.
 */
function checkChooseUntap(sel: ChooseSelector, path: string, scope: Scope, out: Out): void {
  checkFilter(sel.filter, `${path}.filter`, out);
  if (sel.upTo !== true) issue(out, `${path}.upTo`, 'a choice of what to untap is "up to" a count');
  if (sel.count === undefined) {
    issue(
      out,
      `${path}.count`,
      'the number of permanents to untap is a positive integer or an amount',
    );
  } else if (typeof sel.count === 'number') {
    if (!isCount(sel.count) || sel.count < 1) {
      issue(out, `${path}.count`, 'the number of permanents to untap is a positive integer');
    }
  } else {
    // "Untap up to X lands, where X is the greatest power among those creatures": an amount read as the effect runs (0 untaps nothing).
    checkAmount(sel.count, `${path}.count`, scope, out);
  }
  if (
    sel.anyNumber !== undefined ||
    sel.atLeastOne !== undefined ||
    sel.greatest !== undefined ||
    sel.least !== undefined ||
    sel.dealtCombatDamageToYou !== undefined ||
    sel.fractionOfOwn !== undefined ||
    sel.optional !== undefined
  ) {
    issue(
      out,
      path,
      'anyNumber, atLeastOne, greatest and optional do not belong to an untap choice',
    );
  }
  if (sel.filter?.zone !== undefined && sel.filter.zone !== 'battlefield') {
    issue(out, `${path}.filter.zone`, 'only permanents on the battlefield can be untapped');
  }
  if (sel.filter?.tapped !== undefined) {
    issue(
      out,
      `${path}.filter.tapped`,
      'an untap choice is among tapped permanents: leave tapped out',
    );
  }
  void scope;
}

/**
 * The `choose` selector of `moveToZone` ("return a land you control to its owner's hand"): the
 * controller of the effect chooses among the permanents they control (CR 608.2d), so the filter
 * says "you control" and looks at the battlefield. Choosing among other players' permanents, or
 * among cards in other zones, is not run (docs/ROADMAP.md).
 */
function checkChooseMove(
  sel: ChooseSelector,
  path: string,
  scope: Scope,
  out: Out,
  /** "Each opponent chooses a creature with the greatest mana value among creatures they control. Return those creatures ..." (`moveToZone.player`): the `greatest` and `least` of the choice are allowed. */
  perPlayer = false,
): void {
  checkFilter(sel.filter, `${path}.filter`, out, undefined, undefined, {
    ...(scope.triggerSubject === undefined ? {} : { triggerSubject: scope.triggerSubject }),
  });
  // CR 107.3a: "mana value X or less" of a card chosen reads the X of the spell or ability that has one.
  if (
    (sel.filter?.manaValueAtMost as { kind?: string } | undefined)?.kind === 'x' &&
    !scope.xAllowed
  ) {
    issue(
      out,
      `${path}.filter.manaValueAtMost`,
      'the X of the limit is used but nothing in this ability or spell has an X',
    );
  }
  if (sel.atLeastOne !== undefined) {
    issue(out, `${path}.atLeastOne`, 'atLeastOne belongs to a sacrifice choice (D-187)');
  }
  // CR 608.2d, 603.2 (Neyam Shai Murad): "that player chooses a permanent card in your graveyard": the player the trigger is about chooses among the controller's own graveyard cards.
  if (sel.chosenBy === 'triggerPlayer') {
    if (
      scope.triggerPlayer !== true ||
      sel.filter?.zone !== 'graveyard' ||
      sel.filter?.controller !== 'you' ||
      sel.optional !== undefined ||
      sel.fromMoved !== undefined ||
      sel.alsoGraveyard !== undefined ||
      sel.anyNumber !== undefined ||
      sel.players !== undefined
    ) {
      issue(
        out,
        `${path}.chosenBy`,
        "chosenBy 'triggerPlayer' is for a card of the controller's graveyard in a triggered ability whose event is about a player, with no optional, fromMoved, alsoGraveyard, anyNumber or players",
      );
    }
  }
  // CR 608.2d (Dispersal): a choice with `players` is made by each player the selector names, among their own permanents, and may be limited to the ties for the greatest value.
  if (sel.players !== undefined) {
    checkPlayerSelector(sel.players, `${path}.players`, scope, out);
    if (
      (sel.filter?.zone !== undefined && sel.filter.zone !== 'battlefield') ||
      sel.optional !== undefined ||
      sel.anyNumber !== undefined ||
      sel.fromMoved !== undefined ||
      sel.fromHandOf !== undefined ||
      sel.alsoGraveyard !== undefined ||
      sel.eachGraveyard !== undefined ||
      sel.chosenBy !== undefined ||
      sel.minCardTypes !== undefined
    ) {
      issue(
        out,
        `${path}.players`,
        'a choice by each player is among the permanents on the battlefield they control, with no other option than count and greatest',
      );
    }
  }
  if (
    // CR 608.2d, 208.1 (Desecrator Hag): "the creature card in your graveyard with the greatest power": the controller chooses among the cards tied for it.
    (!perPlayer &&
      sel.players === undefined &&
      sel.greatest !== undefined &&
      !(sel.filter?.zone === 'graveyard' && sel.filter.controller === 'you')) ||
    (!perPlayer && sel.least !== undefined) ||
    sel.dealtCombatDamageToYou !== undefined ||
    sel.fractionOfOwn !== undefined ||
    sel.fractionOfOwn !== undefined ||
    // Glorious Protector (CR 608.2d, 610.3): "exile any number of ... creatures you control until ~ leaves the battlefield" is the one other place an `anyNumber` choice goes, among
    // the permanents on the battlefield (`moveToZone.until`, checked with the move).
    // Xenagos, the Reveler (CR 608.2d): "put any number of creature and/or land cards from among them onto the battlefield": among the cards the effect before it moved (`fromMoved`).
    (sel.anyNumber !== undefined &&
      sel.minCardTypes === undefined &&
      sel.differentNames === undefined &&
      sel.onePerCardType === undefined &&
      sel.totalManaValueAtMost === undefined &&
      sel.totalPowerAtMost === undefined &&
      sel.fromMoved !== true &&
      sel.fromExileOf === undefined &&
      // CR 608.2d, 303.4f (Cass, Hand of Vengeance): "return any number of Aura cards that were attached to it from your graveyard to the battlefield attached to target creature":
      // none to all of the cards of the controller's graveyard that the filter matches.
      !(sel.filter?.zone === 'graveyard' && sel.filter.attachedTo?.kind === 'triggerSubject') &&
      // CR 608.2d, 303.4f (Bruna, Light of Alabaster): "put onto the battlefield attached to it any number of Aura cards ... from your graveyard and/or hand": none to all of the
      // matching cards of the controller's hand and graveyard together (`alsoGraveyard`).
      !(sel.alsoGraveyard === true && sel.filter?.zone === 'hand') &&
      (sel.filter?.zone ?? 'battlefield') !== 'battlefield')
  ) {
    issue(
      out,
      path,
      'anyNumber and greatest belong to a sacrifice choice (D-135), and so does least (a move has them only when players choose, `moveToZone.player`)',
    );
  }
  if (sel.anyNumber !== undefined && sel.minCardTypes === undefined) {
    if (sel.anyNumber !== true || sel.optional !== true || sel.count !== undefined) {
      issue(
        out,
        `${path}.anyNumber`,
        'anyNumber of a move choice is true, with optional and no count (the player may choose none)',
      );
    }
  }
  if (sel.greatest !== undefined && sel.least !== undefined) {
    issue(out, path, 'greatest and least exclude each other');
  }
  // CR 205.2a: "you may exile any number of cards from your graveyard with four or more card types among them": a number of card types for the cards chosen together.
  if (sel.minCardTypes !== undefined) {
    if (!isCount(sel.minCardTypes) || sel.minCardTypes < 2 || sel.minCardTypes > 8) {
      issue(out, `${path}.minCardTypes`, 'minCardTypes is a whole number of card types, 2 to 8');
    }
    if (
      sel.anyNumber !== true ||
      sel.optional !== true ||
      sel.count !== undefined ||
      sel.filter?.zone !== 'graveyard' ||
      sel.fromMoved !== undefined ||
      sel.alsoGraveyard !== undefined
    ) {
      issue(
        out,
        `${path}.minCardTypes`,
        "minCardTypes goes with anyNumber and optional, with no count, for cards chosen from the graveyard (zone 'graveyard') and not from among moved cards",
      );
    }
  }
  // CR 201.2b, 608.2d (Eerie Ultimatum): "any number of permanent cards with different names from your graveyard": no two of the cards chosen share a name.
  if (sel.differentNames !== undefined) {
    if (
      sel.differentNames !== true ||
      sel.anyNumber !== true ||
      sel.optional !== true ||
      sel.count !== undefined ||
      sel.filter?.zone !== 'graveyard' ||
      sel.minCardTypes !== undefined ||
      sel.fromMoved !== undefined ||
      sel.fromSacrificed !== undefined ||
      sel.fromAnyGraveyard !== undefined ||
      sel.alsoGraveyard !== undefined ||
      sel.eachGraveyard !== undefined ||
      sel.chosenBy !== undefined ||
      sel.players !== undefined
    ) {
      issue(
        out,
        `${path}.differentNames`,
        "differentNames is true, with anyNumber and optional, no count, for cards chosen from the controller's graveyard (zone 'graveyard') and none of minCardTypes, fromMoved, fromSacrificed, fromAnyGraveyard, alsoGraveyard, eachGraveyard, chosenBy or players",
      );
    }
  }
  // CR 205.2a, 608.2d (Grime Gorger): "up to one card of each card type from defending player's graveyard": no two of the cards chosen share a card type.
  if (sel.onePerCardType !== undefined) {
    if (
      sel.onePerCardType !== true ||
      sel.anyNumber !== true ||
      sel.optional !== true ||
      sel.count !== undefined ||
      sel.filter?.zone !== 'graveyard' ||
      sel.minCardTypes !== undefined ||
      sel.differentNames !== undefined ||
      sel.fromMoved !== undefined ||
      sel.fromSacrificed !== undefined ||
      sel.fromAnyGraveyard !== undefined ||
      sel.alsoGraveyard !== undefined ||
      sel.eachGraveyard !== undefined ||
      sel.chosenBy !== undefined ||
      sel.players !== undefined
    ) {
      issue(
        out,
        `${path}.onePerCardType`,
        "onePerCardType is true, with anyNumber and optional, no count, for cards chosen from one graveyard (zone 'graveyard') and none of minCardTypes, differentNames, fromMoved, fromSacrificed, fromAnyGraveyard, alsoGraveyard, eachGraveyard, chosenBy or players",
      );
    }
  }
  // CR 202.3, 608.2d (Technomancer): "any number of artifact creature cards with total mana value 6 or less from your graveyard": the cards chosen together stay within the limit.
  if (sel.totalManaValueAtMost !== undefined) {
    if (
      !Number.isInteger(sel.totalManaValueAtMost) ||
      sel.totalManaValueAtMost < 0 ||
      sel.optional !== true ||
      // "any number of" (no count), or "up to N" (Lively Dirge: a count of at least 1, no anyNumber).
      (sel.anyNumber === true
        ? sel.count !== undefined
        : typeof sel.count !== 'number' || !Number.isInteger(sel.count) || sel.count < 1) ||
      sel.filter?.zone !== 'graveyard' ||
      sel.minCardTypes !== undefined ||
      sel.differentNames !== undefined ||
      sel.onePerCardType !== undefined ||
      sel.fromMoved !== undefined ||
      sel.fromSacrificed !== undefined ||
      sel.fromAnyGraveyard !== undefined ||
      sel.alsoGraveyard !== undefined ||
      sel.eachGraveyard !== undefined ||
      sel.chosenBy !== undefined ||
      sel.players !== undefined
    ) {
      issue(
        out,
        `${path}.totalManaValueAtMost`,
        "totalManaValueAtMost is a whole number of at least 0, with optional and either anyNumber (no count) or a count of at least 1, for cards chosen from one graveyard (zone 'graveyard') and none of minCardTypes, differentNames, onePerCardType, fromMoved, fromSacrificed, fromAnyGraveyard, alsoGraveyard, eachGraveyard, chosenBy or players",
      );
    }
  }
  // CR 208.1, 608.2d, 608.2h (Moorland Rescuer): "any number of other creature cards with total power X or less from your graveyard": the cards chosen together stay within the limit.
  if (sel.totalPowerAtMost !== undefined) {
    checkAmount(sel.totalPowerAtMost, `${path}.totalPowerAtMost`, scope, out);
    if (
      sel.anyNumber !== true ||
      sel.optional !== true ||
      sel.count !== undefined ||
      sel.filter?.zone !== 'graveyard' ||
      sel.totalManaValueAtMost !== undefined ||
      sel.minCardTypes !== undefined ||
      sel.differentNames !== undefined ||
      sel.onePerCardType !== undefined ||
      sel.fromMoved !== undefined ||
      sel.fromSacrificed !== undefined ||
      sel.fromAnyGraveyard !== undefined ||
      sel.alsoGraveyard !== undefined ||
      sel.eachGraveyard !== undefined ||
      sel.chosenBy !== undefined ||
      sel.players !== undefined
    ) {
      issue(
        out,
        `${path}.totalPowerAtMost`,
        "totalPowerAtMost is an amount, with anyNumber and optional, no count, for cards chosen from one graveyard (zone 'graveyard') and none of totalManaValueAtMost, minCardTypes, differentNames, onePerCardType, fromMoved, fromSacrificed, fromAnyGraveyard, alsoGraveyard, eachGraveyard, chosenBy or players",
      );
    }
  }
  // CR 108.3 (Phenomenon Investigators): "a nonland permanent you own": among the permanents the controller owns, whoever controls them; no controller is then said.
  const owned =
    sel.filter?.ownedByYou === true &&
    sel.filter.controller === undefined &&
    (sel.filter.zone === undefined || sel.filter.zone === 'battlefield') &&
    sel.players === undefined;
  if (sel.filter?.controller !== 'you' && !owned) {
    issue(
      out,
      `${path}.filter.controller`,
      "a choice of what to move is among the permanents you control: set controller to 'you'",
    );
  }
  if (
    sel.filter?.zone !== undefined &&
    !isOneOf(sel.filter.zone, ['battlefield', 'hand', 'graveyard', 'exile', 'command'])
  ) {
    issue(
      out,
      `${path}.filter.zone`,
      'only permanents on the battlefield, or cards in your hand or graveyard (D-139) or exiled with this permanent (D-207), can be chosen to move',
    );
  }
  // D-207, CR 607.2a: "a card exiled with this artifact": the permanent's own linked exile, so an ability's.
  if (
    sel.filter?.zone === 'exile' &&
    scope.owner !== 'ability' &&
    sel.fromMoved !== true &&
    sel.fromExileOf === undefined
  ) {
    issue(
      out,
      `${path}.filter.zone`,
      'the cards exiled with a permanent are chosen by an ability of it',
    );
  }
  if (sel.optional !== undefined && sel.optional !== true) {
    issue(out, `${path}.optional`, 'optional must be true when present');
  }
  if (sel.exceptSacrificed !== undefined) {
    if (sel.exceptSacrificed !== true || sel.fromMoved === true) {
      issue(
        out,
        `${path}.exceptSacrificed`,
        'exceptSacrificed must be true and not combined with fromMoved',
      );
    }
    if (sel.filter?.zone !== 'graveyard' || !(scope.thisWay ?? []).includes('sacrificed')) {
      issue(
        out,
        `${path}.exceptSacrificed`,
        'excluding sacrificed cards needs a prior sacrifice and a graveyard choice',
      );
    }
  }
  // CR 608.2c (Roots of Wisdom): "return a land card from your graveyard to your hand. If you can't, ...": a choice that must be made among the controller's own graveyard.
  if (sel.startsDid !== undefined) {
    if (
      sel.startsDid !== true ||
      sel.filter?.zone !== 'graveyard' ||
      sel.optional !== undefined ||
      sel.fromMoved !== undefined ||
      sel.chosenBy !== undefined ||
      sel.alsoGraveyard !== undefined ||
      sel.anyNumber !== undefined ||
      sel.fromAnyGraveyard !== undefined ||
      sel.fromSacrificed !== undefined ||
      sel.players !== undefined
    ) {
      issue(
        out,
        `${path}.startsDid`,
        "startsDid is true, for a choice that must be made among the cards of the controller's graveyard, with no optional, fromMoved, chosenBy, alsoGraveyard, anyNumber, fromAnyGraveyard, fromSacrificed or players",
      );
    }
  }
  // D-411: "You may put a land card from among them into your hand": only the cards the effect before it moved (`moved`) are the candidates.
  if (sel.fromMoved !== undefined) {
    if (sel.fromMoved !== true)
      issue(out, `${path}.fromMoved`, 'fromMoved must be true when present');
    // Death Toll deck: "exile any number of cards ... If you do, put a permanent card from among them onto the battlefield": the cards the effect before it exiled.
    if (sel.filter?.zone !== 'graveyard' && sel.filter?.zone !== 'exile') {
      issue(
        out,
        `${path}.filter.zone`,
        "a choice among the cards an earlier effect moved is among cards in your graveyard (D-411) or exile: set zone to 'graveyard' or 'exile'",
      );
    }
    if (scope.movedAvailable !== true) {
      issue(
        out,
        `${path}.fromMoved`,
        'fromMoved ("from among them") needs an effect before it in the sequence that moved cards (a mill)',
      );
    }
  }
  // CR 701.21a (Danse Macabre): among the cards the permanents sacrificed earlier in this resolution became, in any graveyard, onto the battlefield.
  if (sel.fromSacrificed !== undefined) {
    if (
      sel.fromSacrificed !== true ||
      sel.fromMoved !== undefined ||
      sel.fromAnyGraveyard !== true ||
      sel.filter?.zone !== 'graveyard' ||
      !(scope.thisWay ?? []).includes('sacrificed')
    ) {
      issue(
        out,
        `${path}.fromSacrificed`,
        'fromSacrificed is true, among the cards of every graveyard (fromAnyGraveyard, zone graveyard), after a sacrifice of the same sequence, and not with fromMoved',
      );
    }
  }
  // Issue 159: among the moved cards of any graveyard. Extract from Darkness (CR 404.1, 608.2d): "a creature card from a graveyard", every graveyard, without fromMoved: onto the battlefield only.
  if (sel.fromAnyGraveyard !== undefined) {
    if (sel.fromAnyGraveyard !== true) {
      issue(out, `${path}.fromAnyGraveyard`, 'fromAnyGraveyard must be true when present');
    } else if (sel.fromMoved !== true && sel.fromSacrificed !== true) {
      if (
        sel.filter?.zone !== 'graveyard' ||
        sel.alsoGraveyard !== undefined ||
        sel.fromHandOf !== undefined ||
        sel.eachGraveyard !== undefined ||
        sel.chosenBy !== undefined ||
        sel.minCardTypes !== undefined ||
        sel.exceptSacrificed !== undefined
      ) {
        issue(
          out,
          `${path}.fromAnyGraveyard`,
          'a choice from every graveyard names the graveyard as its zone and is not combined with alsoGraveyard, fromHandOf, eachGraveyard, chosenBy, minCardTypes or exceptSacrificed',
        );
      }
    }
  }
  // D-544: "from your hand or graveyard": the graveyard is added to a choice among the cards of the hand; the destination (the battlefield) is checked with the move.
  if (sel.alsoGraveyard !== undefined) {
    if (sel.alsoGraveyard !== true) {
      issue(out, `${path}.alsoGraveyard`, 'alsoGraveyard must be true when present');
    }
    if (sel.filter?.zone !== 'hand' || sel.fromMoved === true) {
      issue(
        out,
        `${path}.alsoGraveyard`,
        'a choice from the hand or the graveyard (D-544) names the hand as its zone and is not a choice among moved cards',
      );
    }
  }
  // CR 903.8, 408.1 (Next of Kin): "from your hand or from the command zone": the command zone is added to a choice among the cards of the hand; the destination is checked with the move.
  if (sel.alsoCommand !== undefined) {
    if (sel.alsoCommand !== true) {
      issue(out, `${path}.alsoCommand`, 'alsoCommand must be true when present');
    }
    if (
      sel.filter?.zone !== 'hand' ||
      sel.fromMoved === true ||
      sel.alsoGraveyard !== undefined ||
      sel.fromHandOf !== undefined
    ) {
      issue(
        out,
        `${path}.alsoCommand`,
        'a choice from the hand or the command zone names the hand as its zone and is not a choice among moved cards, from the graveyard or from another hand',
      );
    }
  }
  // "Put a creature card from defending player's hand onto the battlefield": the hand of one named player, the chooser choosing.
  if (sel.fromHandOf !== undefined) {
    checkPlayerSelector(sel.fromHandOf, `${path}.fromHandOf`, scope, out);
    if (
      sel.filter?.zone !== 'hand' ||
      sel.fromMoved === true ||
      sel.alsoGraveyard !== undefined ||
      // Zara's choice is optional ("you may put"); Cruelclaw's Heist's is not ("You choose a nonland card from it"), and then the hand is revealed.
      (sel.optional !== true && sel.revealHand !== true)
    ) {
      issue(
        out,
        `${path}.fromHandOf`,
        'a choice from the hand of another player names the hand as its zone, is optional (or reveals the hand) and is not a choice among moved cards or from the graveyard',
      );
    }
    if (sel.fromHandOf.kind !== 'defendingPlayer' && sel.revealHand !== true) {
      issue(out, `${path}.fromHandOf`, "only the defending player's hand is read");
    }
  }
  if (sel.revealHand !== undefined && (sel.revealHand !== true || sel.fromHandOf === undefined)) {
    issue(out, `${path}.revealHand`, 'revealHand is true and needs fromHandOf');
  }
  // Realmbreaker: "a land card from their graveyard": the cards in the graveyard of one named player, the chooser choosing.
  if (sel.fromGraveyardOf !== undefined) {
    checkPlayerSelector(sel.fromGraveyardOf, `${path}.fromGraveyardOf`, scope, out);
    if (
      sel.filter?.zone !== 'graveyard' ||
      sel.fromMoved === true ||
      sel.fromAnyGraveyard !== undefined ||
      sel.fromHandOf !== undefined ||
      sel.alsoGraveyard !== undefined ||
      sel.eachGraveyard !== undefined ||
      sel.chosenBy !== undefined ||
      sel.fromSacrificed !== undefined ||
      sel.exceptSacrificed !== undefined
    ) {
      issue(
        out,
        `${path}.fromGraveyardOf`,
        'a choice among the cards in the graveyard of one player names the graveyard as its zone and is not a choice among moved cards, from every graveyard, a hand, each graveyard or an opponent’s choice',
      );
    }
  }
  // Oblivion Sower: "land cards that player owns from exile": the cards in exile of one named player, the chooser choosing.
  if (sel.fromExileOf !== undefined) {
    checkPlayerSelector(sel.fromExileOf, `${path}.fromExileOf`, scope, out);
    if (
      sel.filter?.zone !== 'exile' ||
      sel.fromMoved === true ||
      sel.fromHandOf !== undefined ||
      sel.alsoGraveyard !== undefined ||
      sel.fromAnyGraveyard !== undefined
    ) {
      issue(
        out,
        `${path}.fromExileOf`,
        'a choice among the cards in exile of one player names exile as its zone and is not a choice among moved cards, from a hand or from a graveyard',
      );
    }
  }
  if (sel.count !== undefined) {
    if (typeof sel.count === 'number' && (!isCount(sel.count) || sel.count < 1)) {
      issue(out, `${path}.count`, 'count must be a positive integer');
    } else if (typeof sel.count !== 'number') {
      checkAmount(sel.count, `${path}.count`, scope, out);
    }
  }
}

/**
 * CR 208.2, 208.2a, 604.3: a card prints `'*'` for the power or toughness a characteristic-defining
 * ability defines, and for nothing else. So a printed star needs the ability (without it nothing says what
 * the star is) and the ability needs the star (otherwise it would silently override a number the card
 * prints), and each of the two is defined once. `print` is the face's or the token's printed power and
 * toughness.
 */
/**
 * CR 208.2b (Corrupted Shapeshifter): a printed '*' that an "as ... enters" replacement sets (`asEntersChoose` with `becomes`) needs no characteristic-defining ability: it is 0 in
 * every zone but the battlefield, where the choice gives it a value.
 */
export function becomesAsEnters(abilities: readonly Ability[]): boolean {
  return abilities.some(
    (a) =>
      a?.kind === 'replacement' &&
      a.replacement?.kind === 'asEntersChoose' &&
      a.replacement.becomes !== undefined,
  );
}

export function checkStarPairing(
  print: { readonly power: unknown; readonly toughness: unknown },
  abilities: readonly Ability[],
  path: string,
  out: Out,
): void {
  for (const key of ['power', 'toughness'] as const) {
    const defining = abilities.filter(
      (a) =>
        a?.kind === 'static' &&
        a.static?.kind === 'characteristicPt' &&
        a.static[key] !== undefined,
    ).length;
    if (print[key] === '*' && defining === 0 && !becomesAsEnters(abilities)) {
      issue(
        out,
        `${path}.${key}`,
        `a printed '*' ${key} needs a characteristic-defining ability that defines it (CR 208.2a, 604.3)`,
      );
    }
    if (print[key] !== '*' && defining > 0) {
      issue(
        out,
        `${path}.${key}`,
        `a characteristic-defining ability defines the ${key}, which the card must print as '*' (CR 208.2)`,
      );
    }
    if (defining > 1) {
      issue(out, `${path}.abilities`, `the ${key} is defined by more than one ability (CR 604.3)`);
    }
  }
}

function checkTokenDefinition(def: TokenDefinition, path: string, scope: Scope, out: Out): void {
  if (typeof def.name !== 'string' || def.name === '') issue(out, `${path}.name`, 'name is empty');
  if (!Array.isArray(def.types) || def.types.length === 0) {
    issue(out, `${path}.types`, 'a token needs at least one card type');
  } else {
    def.types.forEach((t, i) => {
      if (!isOneOf(t, CARD_TYPES)) issue(out, `${path}.types[${i}]`, `unknown card type ${t}`);
    });
  }
  (def.supertypes ?? []).forEach((t, i) => {
    if (!isOneOf(t, SUPERTYPES)) issue(out, `${path}.supertypes[${i}]`, `unknown supertype ${t}`);
  });
  (def.colors ?? []).forEach((c, i) => {
    if (!isOneOf(c, COLORS)) issue(out, `${path}.colors[${i}]`, `unknown color ${c}`);
  });
  for (const key of ['power', 'toughness'] as const) {
    const v = def[key];
    if (def.types?.includes('creature')) {
      // D-543 (CR 208.2a, 604.3): a '*' is the power or toughness its own characteristic-defining ability sets (`checkStarPairing` below pairs the two).
      if (v !== '*' && (typeof v !== 'number' || !Number.isSafeInteger(v))) {
        issue(out, `${path}.${key}`, `a creature token needs a numeric ${key}`);
      }
    } else if (v !== null) {
      // Issue 105 (CR 301.7, 302.1): a Vehicle token is an artifact with a power and a toughness that becomes a creature when it is crewed.
      const vehicle = def.types?.includes('artifact') === true && def.subtypes?.includes('Vehicle');
      if (!vehicle || typeof v !== 'number' || !Number.isSafeInteger(v)) {
        issue(out, `${path}.${key}`, `only a creature token has ${key}`);
      }
    }
  }
  // CR 306.5b, 310.4b (D-200): a planeswalker token enters with loyalty counters equal to its loyalty, a battle token with defense counters.
  for (const [key, type] of [
    ['loyalty', 'planeswalker'],
    ['defense', 'battle'],
  ] as const) {
    const v = def[key];
    if (def.types?.includes(type)) {
      if (typeof v !== 'number' || !Number.isSafeInteger(v) || v < 0) {
        issue(out, `${path}.${key}`, `a ${type} token needs a non-negative ${key}`);
      }
    } else if (v !== null && v !== undefined) {
      issue(out, `${path}.${key}`, `only a ${type} token has ${key}`);
    }
  }
  if (!Array.isArray(def.abilities)) {
    issue(out, `${path}.abilities`, 'abilities must be a list');
  } else {
    def.abilities.forEach((a, i) => {
      scope.checkAbility(a, `${path}.abilities[${i}]`, out);
    });
    checkStarPairing(def, def.abilities, path, out);
    loyaltyOffPlaneswalkerIssues(def.types ?? [], def.abilities, path, out);
    // D-185: one devour ability on a token (CR 702.82a: the engine reads the first).
    if (
      def.abilities.filter((a) => a?.kind === 'keyword' && a.keyword?.kind === 'devour').length > 1
    ) {
      issue(out, `${path}.abilities`, 'more than one devour ability on a token is not supported');
    }
    // CR 702.95a (D-286): soulbond pairs creatures, so on a token that is not a creature it would be accepted and do nothing (the same refusal as for a card face).
    if (!def.types?.includes('creature')) {
      def.abilities.forEach((a, i) => {
        if (a?.kind === 'keyword' && a.keyword?.kind === 'soulbond') {
          issue(
            out,
            `${path}.abilities[${i}]`,
            'Soulbond is an ability of creatures (CR 702.95a): a token that is not a creature cannot have it',
          );
        }
      });
    }
    // D-100: a token that refers to "the chosen type" asks for it as it is created.
    chosenIssues(def.abilities, [], path, true, out);
  }
}

/**
 * The `triggerSubject` reference where the engine reads it: `expect` says what kind of object the
 * node needs ('stack': a spell or ability, 'permanent': a permanent). Anything else is reported.
 */
export function checkSubjectRef(
  ref: ObjectRef,
  expect: 'permanent' | 'stack',
  path: string,
  scope: Scope,
  out: Out,
): void {
  if (scope.triggerSubject === undefined) {
    issue(out, path, "'triggerSubject' needs a triggered ability whose trigger has a subject");
  } else if (scope.triggerSubject !== expect) {
    issue(
      out,
      path,
      expect === 'stack'
        ? 'the triggering object is a permanent here, not a spell or ability'
        : 'the triggering object is a spell or ability here, not a permanent',
    );
  } else if (ref?.kind !== 'triggerSubject') {
    issue(out, path, 'expected the triggerSubject reference');
  }
}

/** What a copy is made from (CR 707.2): this permanent, a target, or the triggering permanent. */
function checkCopySource(ref: ObjectRef, path: string, scope: Scope, out: Out): void {
  switch (ref?.kind) {
    case 'triggerSubject':
      checkSubjectRef(ref, 'permanent', path, scope, out);
      break;
    case 'this':
    case 'target':
      checkRef(ref, 'object', path, scope, out);
      break;
    case 'attached':
      // CR 707.2, 303.4b (Endless Evil, Helm of the Host): "a token that's a copy of enchanted creature": the permanent the Aura or Equipment is attached to.
      checkRef(ref, 'object', path, scope, out);
      break;
    case 'chosen':
      // D-642 (CR 608.2d): "each other token you control becomes a copy of that token": the one an earlier `chooseObjects` of the same sequence chose.
      checkRef(ref, 'object', path, scope, out);
      break;
    case 'moved':
      // CR 707.2, 400.7j: "you may exile a creature card from your graveyard. If you do, create a token that's a copy of that card": the card the effect before it moved.
      checkRef(ref, 'object', path, scope, out);
      break;
    case 'sacrificed':
      // CR 707.2, 113.7a, 701.21a (Three Dog, Galaxy News DJ): "sacrifice an Aura attached to ~. When you sacrifice an Aura this way, ... create a token that's a copy of that Aura": the permanent the
      // payment sacrificed, as it last existed on the battlefield.
      if ((ref as { byController?: unknown }).byController !== undefined) {
        issue(out, path, 'a copy of the sacrificed permanent names no controller');
      }
      checkSacrificedEarlier(path, scope, out);
      break;
    case 'sacrificedCost':
      // CR 707.2, 113.7a, 602.2b, 601.2h (Cleaver Skaab): "create two tokens that are copies of the sacrificed creature": the permanent the cost of the activated ability sacrificed (or the additional
      // cost of the spell), as it last existed on the battlefield: a token copy of it has its copiable values, not its counters or the effects that changed it.
      checkSacrificedCost(path, scope, out);
      break;
    case 'movedFrom':
      // CR 707.2, 608.2h, 113.7a (Curie, Emergent Intelligence): "becomes a copy of the exiled creature": the permanent a cost or an effect before it moved, as it last existed where it was
      // (its last-known information, which keeps what it was copying), by the id it had there.
      if (scope.movedAvailable !== true) {
        issue(
          out,
          path,
          "'movedFrom' needs an exile, destroy or moveToZone effect, or an exile cost, before it",
        );
      }
      break;
    case 'triggerHost':
      // CR 603.6a, 608.2h (Infinite Reflection): the creature the source entered attached to; its trigger is checked with the ability (validate.ts).
      break;
    case 'linkedExile':
      // CR 707.2, 607.2a (Phantom Steed): "create a token that's a copy of the exiled card": the card the permanent exiled with its linked ability; the face's check that such an
      // ability exists is the one of every `linkedExile`.
      if (ref.filter !== undefined) issue(out, path, 'a copy of the exiled card names no filter');
      break;
    default:
      issue(
        out,
        path,
        'a copy is made from this permanent, a target, the permanent chosen, the one sacrificed or the triggering permanent',
      );
  }
}

/** The exceptions of a copy that change a characteristic (D-382, CR 707.9b, 707.9d): creature types, colors, power and toughness, no mana cost. */
function checkCopyExceptions(
  spec: Extract<Extract<Effect, { kind: 'createToken' }>['token'], { kind: 'copyOf' }>,
  path: string,
  out: Out,
): void {
  if (spec.setCreatureTypes !== undefined) {
    if (!Array.isArray(spec.setCreatureTypes) || spec.setCreatureTypes.length === 0) {
      issue(
        out,
        `${path}.setCreatureTypes`,
        'setCreatureTypes is a non-empty list of creature types',
      );
    } else if (
      spec.setCreatureTypes.some((t) => typeof t !== 'string' || isNonCreatureSubtype(t))
    ) {
      issue(out, `${path}.setCreatureTypes`, 'setCreatureTypes names creature types only');
    }
    if (spec.addSubtypes !== undefined) {
      issue(
        out,
        path,
        'a copy is given creature types instead of its own (setCreatureTypes) or in addition to them (addSubtypes), not both',
      );
    }
  }
  if (spec.addTypes !== undefined) {
    if (!Array.isArray(spec.addTypes) || spec.addTypes.length === 0) {
      issue(out, `${path}.addTypes`, 'addTypes is a non-empty list of card types');
    } else {
      checkEnumList(out, `${path}.addTypes`, spec.addTypes, CARD_TYPES, 'card type');
    }
  }
  // CR 707.9b (Espers to Magicite): "except it's an artifact and it loses all other card types".
  if (spec.setTypes !== undefined) {
    if (!Array.isArray(spec.setTypes) || spec.setTypes.length === 0) {
      issue(out, `${path}.setTypes`, 'setTypes is a non-empty list of card types');
    } else {
      checkEnumList(out, `${path}.setTypes`, spec.setTypes, CARD_TYPES, 'card type');
    }
    if (spec.addTypes !== undefined) {
      issue(
        out,
        path,
        'a copy is given card types instead of its own (setTypes) or in addition to them (addTypes), not both',
      );
    }
  }
  if (spec.setColors !== undefined) {
    if (!Array.isArray(spec.setColors) || spec.setColors.some((c) => !isOneOf(c, COLORS))) {
      issue(out, `${path}.setColors`, 'setColors is a list of colors');
    } else if (new Set(spec.setColors).size !== spec.setColors.length) {
      issue(out, `${path}.setColors`, 'duplicate color');
    }
  }
  if (spec.addColors !== undefined) {
    if (
      !Array.isArray(spec.addColors) ||
      spec.addColors.length === 0 ||
      spec.addColors.some((c) => !isOneOf(c, COLORS)) ||
      new Set(spec.addColors).size !== spec.addColors.length
    ) {
      issue(out, `${path}.addColors`, 'addColors is a non-empty list of different colors');
    } else if (spec.setColors !== undefined) {
      issue(
        out,
        `${path}.addColors`,
        'a copy is given colors instead of its own (setColors) or in addition to them (addColors), not both',
      );
    }
  }
  if (spec.setPt !== undefined) {
    const { power, toughness } = spec.setPt;
    if (!Number.isSafeInteger(power) || !Number.isSafeInteger(toughness)) {
      issue(out, `${path}.setPt`, 'setPt is a whole power and a whole toughness');
    }
  }
  // CR 707.9b, 107.1a (Saw in Half): "except their power is half that creature's power and their toughness is half ... Round up each time".
  if (spec.halfPt !== undefined) {
    if (spec.halfPt !== true) issue(out, `${path}.halfPt`, 'halfPt must be true when present');
    if (spec.setPt !== undefined) {
      issue(out, `${path}.halfPt`, 'halfPt and setPt both give the power and toughness: only one');
    }
  }
  if (spec.noManaCost !== undefined && spec.noManaCost !== true) {
    issue(out, `${path}.noManaCost`, 'noManaCost must be true when present');
  }
  // The Eleventh Hour: "except it's a legendary Alien": exactly these subtypes, and the supertype.
  if (spec.setSubtypes !== undefined) {
    if (!Array.isArray(spec.setSubtypes) || spec.setSubtypes.length === 0) {
      issue(out, `${path}.setSubtypes`, 'setSubtypes is a non-empty list of subtypes');
    }
    if (spec.addSubtypes !== undefined || spec.setCreatureTypes !== undefined) {
      issue(
        out,
        `${path}.setSubtypes`,
        'setSubtypes gives all the subtypes, with no other change of them',
      );
    }
  }
  if (spec.legendary !== undefined && (spec.legendary !== true || spec.notLegendary === true)) {
    issue(out, `${path}.legendary`, 'legendary must be true when present, without notLegendary');
  }
  // Galadriel group 3: "except it's not legendary and its starting loyalty is 1".
  if (spec.notLegendary !== undefined && spec.notLegendary !== true) {
    issue(out, `${path}.notLegendary`, 'notLegendary must be true when present');
  }
  if (spec.startingLoyalty !== undefined && !isCount(spec.startingLoyalty)) {
    issue(out, `${path}.startingLoyalty`, 'startingLoyalty is a whole number from 0');
  }
  // CR 614.1c, 122.6 (Littjara Mirrorlake): "except it enters with an additional +1/+1 counter on it".
  if (spec.entersWithCounters !== undefined) {
    const { counter, count } = spec.entersWithCounters;
    if (typeof counter !== 'string' || counter === '' || !isCount(count) || count < 1) {
      issue(
        out,
        `${path}.entersWithCounters`,
        'entersWithCounters is a counter kind and a count of at least 1',
      );
    }
  }
  // CR 707.9a, 707.9b (Mishra, Eminent One): "except its name is ...".
  if (spec.setName !== undefined && (typeof spec.setName !== 'string' || spec.setName === '')) {
    issue(out, `${path}.setName`, 'setName is a non-empty name');
  }
}

/**
 * CR 303.4f, 303.4g, 701.3 (issue 89): `createToken.attachTo` names the target an Aura token is attached to as it is created. An Aura token (a custom token with the Aura subtype)
 * has one, and a token with one is a custom Aura token with an "enchant" ability that is not "enchant player" (a player is not a permanent a target can name here).
 */
function checkAuraTokenAttachment(
  e: Extract<Effect, { kind: 'createToken' }>,
  path: string,
  scope: Scope,
  out: Out,
): void {
  // A predefined Role token (CR 111.10, 303.7) is an Aura token too: it is created attached to its host like a custom one.
  const definition =
    e.token?.kind === 'custom'
      ? e.token.definition
      : e.token?.kind === 'preset'
        ? TOKEN_PRESETS[e.token.preset]
        : undefined;
  const isAura = definition?.subtypes?.includes('Aura') === true;
  if (
    e.attachToEachTarget !== undefined &&
    (e.attachToEachTarget !== true || e.attachTo?.kind !== 'target')
  ) {
    issue(
      out,
      `${path}.attachToEachTarget`,
      'attachToEachTarget goes with an attachTo that is a target',
    );
  }
  if (e.attachTo === undefined) {
    if (isAura) {
      issue(out, `${path}.attachTo`, 'an Aura token is created attached to a target: name it');
    }
    return;
  }
  if (e.attachTo?.kind === 'triggerSubject') {
    checkSubjectRef(e.attachTo, 'permanent', `${path}.attachTo`, scope, out);
  } else if (e.attachTo?.kind === 'moved') {
    checkRef(e.attachTo, 'object', `${path}.attachTo`, scope, out);
  } else if (e.attachTo?.kind !== 'target') {
    issue(
      out,
      `${path}.attachTo`,
      'the object an Aura token is attached to is a target, the permanent that triggered the ability or the object an earlier effect moved',
    );
  } else {
    checkRef(e.attachTo, 'object', `${path}.attachTo`, scope, out);
  }
  const enchants = (definition?.abilities ?? []).some(
    (a) => a?.kind === 'keyword' && a.keyword?.kind === 'enchant' && a.keyword.player !== true,
  );
  if (
    !isAura ||
    definition?.types?.includes('enchantment') !== true ||
    !enchants ||
    e.attacking !== undefined ||
    e.forEachOpponent !== undefined
  ) {
    issue(
      out,
      `${path}.attachTo`,
      'only a custom Aura enchantment token with an enchant ability is created attached',
    );
  }
}

function checkTokenSpec(
  spec: Extract<Effect, { kind: 'createToken' }>['token'],
  path: string,
  scope: Scope,
  out: Out,
): void {
  switch (spec?.kind) {
    case 'preset':
      if (!isOneOf(spec.preset, TOKEN_PRESET_NAMES)) {
        issue(out, `${path}.preset`, `unknown predefined token ${JSON.stringify(spec.preset)}`);
      }
      break;
    case 'custom':
      checkTokenDefinition(spec.definition, `${path}.definition`, scope, out);
      if (spec.ptAmount !== undefined) checkAmount(spec.ptAmount, `${path}.ptAmount`, scope, out);
      if (
        spec.ptAmountIsPower !== undefined &&
        (spec.ptAmountIsPower !== true || spec.ptAmount === undefined)
      ) {
        issue(out, `${path}.ptAmountIsPower`, 'ptAmountIsPower is true, with a ptAmount');
      }
      break;
    case 'copyOf':
      checkCopySource(spec.object, `${path}.object`, scope, out);
      // D-230: the exceptions of a copy: creature types and abilities it has besides what it copies; `linkExiled` after an exile in the same sequence.
      if (
        spec.addSubtypes !== undefined &&
        (!Array.isArray(spec.addSubtypes) || spec.addSubtypes.length === 0)
      ) {
        issue(out, `${path}.addSubtypes`, 'addSubtypes is a non-empty list of creature types');
      }
      checkCopyExceptions(spec, path, out);
      // Benthic Anomaly (CR 707.9b, 608.2h): power and toughness that are amounts read as the token is created.
      if (spec.ptAmounts !== undefined) {
        if (spec.ptAmounts === null || typeof spec.ptAmounts !== 'object') {
          issue(out, `${path}.ptAmounts`, 'ptAmounts is a power and a toughness');
        } else {
          checkAmount(spec.ptAmounts.power, `${path}.ptAmounts.power`, scope, out);
          checkAmount(spec.ptAmounts.toughness, `${path}.ptAmounts.toughness`, scope, out);
        }
        if (spec.setPt !== undefined || spec.halfPt !== undefined) {
          issue(
            out,
            `${path}.ptAmounts`,
            'ptAmounts, setPt and halfPt all give the power and toughness: only one',
          );
        }
      }
      if (spec.abilities !== undefined) {
        if (!Array.isArray(spec.abilities))
          issue(out, `${path}.abilities`, 'abilities must be a list');
        else
          spec.abilities.forEach((a, i) => {
            scope.checkAbility(a, `${path}.abilities[${i}]`, out);
          });
      }
      if (spec.embalmed !== undefined && spec.embalmed !== true) {
        issue(out, `${path}.embalmed`, 'embalmed must be true when present');
      }
      if (spec.linkExiled !== undefined && spec.linkExiled !== true) {
        issue(out, `${path}.linkExiled`, 'linkExiled must be true when present');
      }
      break;
    default:
      issue(out, path, `unknown token specification ${kindOf(spec)}`);
  }
}

/** The token a replacement effect creates (D-133): a predefined or a described one, no reference to another object. */
export function checkReplacementToken(spec: unknown, path: string, out: Out): void {
  const kind = kindOf(spec);
  if (kind !== 'preset' && kind !== 'custom') {
    issue(out, path, `a replacement creates a predefined or a described token, not ${kind}`);
    return;
  }
  checkTokenSpec(spec as Extract<Effect, { kind: 'createToken' }>['token'], path, NO_SCOPE, out);
  // D-185: the token a replacement effect creates is made as the creature dies, with no question asked; a token with devour or riot would
  // skip its choice.
  const abilities =
    kind === 'custom'
      ? (spec as { definition?: { abilities?: unknown } }).definition?.abilities
      : undefined;
  if (
    Array.isArray(abilities) &&
    abilities.some(
      (a) =>
        a?.kind === 'keyword' &&
        (a.keyword?.kind === 'devour' ||
          a.keyword?.kind === 'riot' ||
          a.keyword?.kind === 'unleash'),
    )
  ) {
    issue(
      out,
      path,
      'a token a replacement creates asks no question as it enters: no devour, riot or unleash',
    );
  }
}

const SEARCH_ZONES = ['battlefield', 'hand', 'graveyard', 'library', 'exile', 'cast'];

/** CR 701.23 (Search): the filter, the number of cards and where the cards found go. */
function checkSearch(
  e: Extract<Effect, { kind: 'search' }>,
  path: string,
  scope: Scope,
  out: Out,
): void {
  // Any player a selector names may search (CR 701.23a): the decisions go to that player.
  checkPlayerSelector(e.player, `${path}.player`, scope, out);
  if (e.optional !== undefined && e.optional !== true) {
    issue(out, `${path}.optional`, 'optional must be true when present');
  }
  const filter = e.filter;
  if (filter === undefined || filter === null || typeof filter !== 'object') {
    issue(out, `${path}.filter`, 'a search needs a filter (use {} for "a card")');
  } else {
    checkFilter(filter, `${path}.filter`, out, undefined, undefined, { searchLimitOk: true });
    // CR 107.3c, 608.2h (Eldritch Evolution): the sum a search reads as its limit, with parts any amount of the effect may read.
    if (isSearchLimitAmount(filter.manaValueAtMost)) {
      checkAmount(filter.manaValueAtMost as Amount, `${path}.filter.manaValueAtMost`, scope, out);
    }
    // CR 107.3a: "a creature card with mana value X or less" reads the X announced for the spell that is resolving.
    if (
      (filter.manaValueAtMost as { kind?: string } | undefined)?.kind === 'x' &&
      !scope.xAllowed
    ) {
      issue(
        out,
        `${path}.filter.manaValueAtMost`,
        'the X of the limit is used but nothing in this ability or spell has an X',
      );
    }
    // The searched zone is the searcher's own library; naming another zone or controller is wrong.
    if (filterSome(filter, (f) => f.zone !== undefined)) {
      issue(out, `${path}.filter.zone`, "a search looks in the searcher's library: leave zone out");
    }
    if (filterSome(filter, (f) => f.controller !== undefined)) {
      issue(
        out,
        `${path}.filter.controller`,
        'cards in a library have no controller: leave it out',
      );
    }
    if (filterSome(filter, (f) => f.tapped !== undefined || f.other === true)) {
      issue(out, `${path}.filter`, 'tapped and other do not apply to cards in a library');
    }
  }
  if (!isCount(e.max) || e.max < 1) {
    issue(out, `${path}.max`, 'max must be a positive integer');
  }
  // CR 201.2 (Canoptek Wraith): "which have the same name as the chosen land": the name of an object an earlier instruction of the sequence chose.
  if (e.sameNameAs !== undefined)
    checkRef(e.sameNameAs, 'object', `${path}.sameNameAs`, scope, out);
  // D-626: "up to X": an amount read as the search begins; the cards found all go to one place.
  if (e.maxAmount !== undefined) {
    checkAmount(e.maxAmount, `${path}.maxAmount`, scope, out);
    // CR 701.23 (Boreas Charger): one card to a place and "the rest" to another is the destinations of any search: a count first, then 'rest'.
    const dests = e.destinations ?? [];
    const last = dests[dests.length - 1];
    if (
      e.max !== 1 ||
      e.sharedLandType !== undefined ||
      dests.length < 1 ||
      last?.count !== 'rest' ||
      dests.slice(0, -1).some((d) => d.count === 'rest')
    ) {
      issue(
        out,
        `${path}.maxAmount`,
        "a search for up to an amount has a max of 1 (unread), destinations ending in 'rest' and no shared land type",
      );
    }
  }
  // CR 202.3: "any number of ... cards with total mana value N or less": a positive limit; one 'rest' destination, nothing else that changes how many are found.
  if (e.totalManaValue !== undefined) {
    if (!isCount(e.totalManaValue) || e.totalManaValue < 1) {
      issue(out, `${path}.totalManaValue`, 'totalManaValue is a positive integer');
    }
    if (
      e.max !== 1 ||
      e.sharedLandType !== undefined ||
      e.maxAmount !== undefined ||
      e.zones !== undefined ||
      e.destinations?.length !== 1 ||
      e.destinations[0]?.count !== 'rest'
    ) {
      issue(
        out,
        `${path}.totalManaValue`,
        "a search with a total mana value has a max of 1 (unread), one destination of 'rest', and no shared land type, zones or maxAmount",
      );
    }
  }
  // CR 701.23: "any number of creature cards": no limit but the library; one 'rest' destination, nothing else that changes how many are found.
  if (e.anyNumber !== undefined) {
    if (e.anyNumber !== true) {
      issue(out, `${path}.anyNumber`, 'anyNumber must be true when present');
    }
    if (
      e.max !== 1 ||
      e.sharedLandType !== undefined ||
      e.maxAmount !== undefined ||
      e.totalManaValue !== undefined ||
      e.zones !== undefined ||
      e.destinations?.length !== 1 ||
      e.destinations[0]?.count !== 'rest'
    ) {
      issue(
        out,
        `${path}.anyNumber`,
        "a search for any number of cards has a max of 1 (unread), one destination of 'rest', and no shared land type, zones, maxAmount or totalManaValue",
      );
    }
  }
  // D-262: "that share a land type" is about two or more land cards found together.
  if (e.sharedLandType !== undefined) {
    if (e.sharedLandType !== true) {
      issue(out, `${path}.sharedLandType`, 'sharedLandType must be true when present');
    } else if (!isCount(e.max) || e.max < 2) {
      issue(
        out,
        `${path}.sharedLandType`,
        'cards share a land type only when two or more are found',
      );
    } else if (!(filter?.types ?? []).includes('land')) {
      issue(
        out,
        `${path}.sharedLandType`,
        "the cards found are land cards: the filter's types include 'land'",
      );
    }
  }
  // CR 701.23a: "your graveyard, hand, and/or library": two or more different zones of the searcher; nothing else of the search is built with them.
  if (e.zones !== undefined) {
    if (
      !Array.isArray(e.zones) ||
      e.zones.length < 2 ||
      new Set(e.zones).size !== e.zones.length ||
      !e.zones.every((z) => isOneOf(z, ['graveyard', 'hand', 'library']))
    ) {
      issue(
        out,
        `${path}.zones`,
        'zones are two or more different ones of graveyard, hand and library',
      );
    }
    if (e.shuffle === true || e.sharedLandType !== undefined) {
      issue(
        out,
        `${path}.zones`,
        'a search of several zones has no shuffle or shared land type: shuffle with a "searched this way" condition',
      );
    }
    if (e.maxAmount !== undefined) {
      issue(out, `${path}.zones`, 'a search of several zones has no maxAmount');
    }
  }
  for (const key of ['reveal', 'shuffle'] as const) {
    if (typeof e[key] !== 'boolean') issue(out, `${path}.${key}`, `${key} must be a boolean`);
  }
  if (e.withMoved !== undefined) {
    const only = e.destinations?.length === 1 ? e.destinations[0] : undefined;
    if (
      e.withMoved !== true ||
      e.player?.kind !== 'you' ||
      e.optional !== undefined ||
      e.zones !== undefined ||
      e.mayPut !== undefined ||
      e.byController !== undefined ||
      e.controlledBy !== undefined ||
      only?.zone !== 'battlefield'
    ) {
      issue(
        out,
        `${path}.withMoved`,
        'cards moved before enter with the card found only in your own search of your library, with one destination, the battlefield',
      );
    }
  }
  // CR 608.2c, 608.2d: "If <condition>, you may put that card onto the battlefield. If you don't, put it into your hand": one card found by you, which goes into the hand unless it is put.
  if (e.mayPut !== undefined) {
    const put = e.mayPut as {
      condition?: Condition;
      foundIs?: ObjectFilter;
      tapped?: unknown;
      mandatory?: unknown;
    };
    if (put.condition === undefined && put.foundIs === undefined) {
      issue(out, `${path}.mayPut.condition`, 'mayPut needs a condition or a quality of the card');
    } else if (put.condition !== undefined) {
      if (typeof put.condition !== 'object') {
        issue(out, `${path}.mayPut.condition`, 'mayPut.condition must be a condition');
      } else {
        checkCondition(put.condition, `${path}.mayPut.condition`, out);
      }
    }
    // CR 608.2c (Archdruid's Charm): "if it's a land card": qualities of the card found, never where it is or whose.
    if (put.foundIs !== undefined) {
      checkFilter(put.foundIs, `${path}.mayPut.foundIs`, out);
      if (
        filterSome(
          put.foundIs,
          (f) => f.zone !== undefined || f.controller !== undefined || f.owner !== undefined,
        )
      ) {
        issue(
          out,
          `${path}.mayPut.foundIs`,
          'the qualities of the card found: no zone, controller or owner',
        );
      }
    }
    if (put.tapped !== undefined && put.tapped !== true) {
      issue(out, `${path}.mayPut.tapped`, 'tapped must be true when present');
    }
    if (put.mandatory !== undefined && put.mandatory !== true) {
      issue(out, `${path}.mayPut.mandatory`, 'mandatory must be true when present');
    }
    const only = e.destinations?.length === 1 ? e.destinations[0] : undefined;
    if (
      e.player?.kind !== 'you' ||
      e.max !== 1 ||
      e.optional !== undefined ||
      e.sharedLandType !== undefined ||
      e.zones !== undefined ||
      e.maxAmount !== undefined ||
      e.totalManaValue !== undefined ||
      e.anyNumber !== undefined ||
      only?.zone !== 'hand' ||
      only.count !== 1
    ) {
      issue(
        out,
        `${path}.mayPut`,
        'a search that may put its card onto the battlefield is yours, finds one card, has one destination, the hand, and no optional, shared land type, zones, amount, total or any-number',
      );
    }
  }
  // CR 608.2d, 701.23 (Dina's Guidance): "put it into your hand or graveyard": one card found by you, whose one destination is the hand and which the player may send to the graveyard instead.
  if (e.handOrGraveyard !== undefined) {
    if (e.handOrGraveyard !== true) {
      issue(out, `${path}.handOrGraveyard`, 'handOrGraveyard must be true when present');
    }
    const only = e.destinations?.length === 1 ? e.destinations[0] : undefined;
    if (
      e.player?.kind !== 'you' ||
      e.max !== 1 ||
      e.optional !== undefined ||
      e.mayPut !== undefined ||
      e.sharedLandType !== undefined ||
      e.zones !== undefined ||
      e.maxAmount !== undefined ||
      e.totalManaValue !== undefined ||
      e.anyNumber !== undefined ||
      e.sameNameAs !== undefined ||
      e.byController !== undefined ||
      only?.zone !== 'hand' ||
      only.count !== 1
    ) {
      issue(
        out,
        `${path}.handOrGraveyard`,
        'a search that puts its card into the hand or the graveyard is yours, finds one card, has one destination, the hand, and no optional, mayPut, shared land type, zones, amount, total, any-number, same name or byController',
      );
    }
  }
  if (!Array.isArray(e.destinations) || e.destinations.length === 0) {
    issue(out, `${path}.destinations`, 'a search needs at least one destination');
    return;
  }
  // CR 607.2a: a linked destination is an exile.
  if (
    e.destinations.some((d) => d?.linked !== undefined && (d.linked !== true || d.zone !== 'exile'))
  ) {
    issue(out, `${path}.destinations`, 'linked is true, on an exile destination');
  }
  // CR 406.3: a face-down destination is an exile, and no linked one.
  if (
    e.destinations.some(
      (d) =>
        d?.unrevealed !== undefined &&
        (d.unrevealed !== true || d.zone !== 'exile' || d.linked !== undefined),
    )
  ) {
    issue(out, `${path}.destinations`, 'unrevealed is true, on an exile destination not linked');
  }
  // CR 122.6, 614.1c: entering counters belong to a card put onto the battlefield.
  if (
    e.destinations.some(
      (d) =>
        d?.withCounters !== undefined &&
        (d.zone !== 'battlefield' ||
          typeof d.withCounters.counter !== 'string' ||
          d.withCounters.counter === '' ||
          !Number.isInteger(d.withCounters.count) ||
          d.withCounters.count < 1),
    )
  ) {
    issue(
      out,
      `${path}.destinations`,
      'withCounters is a positive number of a kind, on a battlefield destination',
    );
  }
  // CR 701.23a (Jace, Architect of Thought): the controller searches the library of each player named and exiles the cards found. CR 110.2a (Inevitable Betrayal): or puts the card
  // found onto the battlefield under their own control.
  if (e.byController !== undefined) {
    const zone = e.destinations[0]?.zone;
    if (
      e.byController !== true ||
      e.optional !== undefined ||
      e.zones !== undefined ||
      e.mayPut !== undefined ||
      e.reveal === true ||
      (zone !== 'exile' && zone !== 'battlefield') ||
      e.destinations.some((d) => d?.zone !== zone || d.tapped !== undefined) ||
      e.max !== 1
    ) {
      issue(
        out,
        `${path}.byController`,
        'byController is true, for one card exiled or put onto the battlefield untapped, with no optional, zones, mayPut or reveal',
      );
    }
  }
  // CR 110.2a (Yavimaya Dryad): "put it onto the battlefield tapped under target player's control": a player the ability names takes the cards you found in your own library.
  if (e.controlledBy !== undefined) {
    checkPlayerSelector(e.controlledBy, `${path}.controlledBy`, scope, out);
    if (
      e.player?.kind !== 'you' ||
      e.byController !== undefined ||
      e.mayPut !== undefined ||
      e.zones !== undefined ||
      e.destinations.some((d) => d?.zone !== 'battlefield')
    ) {
      issue(
        out,
        `${path}.controlledBy`,
        'controlledBy is for a search of yours whose destinations are all the battlefield, with no byController, mayPut or zones',
      );
    }
  }
  // CR 607.2a (Strata Scythe): or a search of your own whose exile is `linked`: the permanent remembers the one card it exiled.
  if (
    e.destinations.some((d) => d?.zone === 'exile' && d.linked !== true && d.unrevealed !== true) &&
    e.byController !== true &&
    !(e.anyNumber === true && e.player?.kind === 'you')
  ) {
    issue(
      out,
      `${path}.destinations`,
      'a search exiles the card only when the controller searches (byController), the exile is linked or any number of your own are exiled',
    );
  }
  if (
    e.destinations.some((d) => d?.linked === true) &&
    (e.player?.kind !== 'you' ||
      e.byController !== undefined ||
      e.destinations.length !== 1 ||
      e.max !== 1)
  ) {
    issue(out, `${path}.destinations`, 'a linked search exiles one card of your own');
  }
  // CR 608.2g, 118.9 (Sunforger): "cast that card without paying its mana cost" casts the one card the controller found in their own library, as the search resolves.
  if (e.destinations.some((d) => d?.zone === 'cast')) {
    const only = e.destinations.length === 1 ? e.destinations[0] : undefined;
    if (
      only?.zone !== 'cast' ||
      only.count !== 1 ||
      e.max !== 1 ||
      e.player?.kind !== 'you' ||
      e.optional !== undefined ||
      e.reveal === true ||
      e.zones !== undefined ||
      e.sharedLandType !== undefined ||
      e.maxAmount !== undefined ||
      e.totalManaValue !== undefined ||
      e.anyNumber !== undefined ||
      e.mayPut !== undefined ||
      e.byController !== undefined
    ) {
      issue(
        out,
        `${path}.destinations`,
        'a search that casts its card is yours, finds one card of your library, has one destination of one card, cast, and no optional, reveal, zones, shared land type, amount, total, any-number, mayPut or byController',
      );
    }
  }
  let fixed = 0;
  let hasRest = false;
  e.destinations.forEach((d, i) => {
    const p = `${path}.destinations[${i}]`;
    if (!isOneOf(d?.zone, SEARCH_ZONES)) {
      issue(out, `${p}.zone`, `cards found cannot go to zone ${JSON.stringify(d?.zone)}`);
    }
    if (d?.tapped !== undefined && (d.zone !== 'battlefield' || typeof d.tapped !== 'boolean')) {
      issue(out, `${p}.tapped`, 'tapped is only valid, as a boolean, for the battlefield');
    }
    // CR 401.7, 701.24b (Long-Term Plans): "third from the top" is a number of 2 or more, and only for a card that stays in the library.
    if (
      d?.position !== undefined &&
      (d.zone !== 'library' ||
        typeof d.position !== 'number' ||
        !Number.isSafeInteger(d.position) ||
        d.position < 2)
    ) {
      issue(
        out,
        `${p}.position`,
        'position is only valid, as a number of 2 or more, for the library (Nth from the top)',
      );
    }
    if (d?.count === 'rest') {
      if (i !== e.destinations.length - 1) {
        issue(out, `${p}.count`, "'rest' is only valid on the last destination");
      }
      hasRest = true;
    } else if (!isCount(d?.count) || d.count < 1) {
      issue(out, `${p}.count`, "count must be a positive integer or 'rest'");
    } else {
      fixed += d.count;
    }
  });
  // Every card found needs a destination, and none may be left without cards to take.
  // CR 701.23 (Boreas Charger): with `maxAmount` the number found is read as the search begins, so `max` (1, unread) says nothing about the counts.
  if (isCount(e.max) && e.maxAmount === undefined) {
    if (hasRest && fixed >= e.max) {
      issue(out, `${path}.destinations`, "'rest' needs fewer fixed cards than max");
    }
    if (!hasRest && fixed !== e.max) {
      issue(
        out,
        `${path}.destinations`,
        'the destination counts must add up to max (or end in rest)',
      );
    }
  }
}

/**
 * D-660: the filter of an effect that picks cards among those in a library or in exile ("a nonland card"): it describes the card (types, supertypes, subtypes, colors, mana
 * value), and says no zone, controller, owner or stackKind, nor anything read from the game.
 */
function checkLibraryFilter(
  f: ObjectFilter,
  path: string,
  out: Out,
  scope: Scope,
  /** The scope that defines an X, for a filter that reads it (`manaValueX`, Valki: "a creature card exiled with ~ with mana value X"). */
  xScope?: Scope,
): void {
  checkFilter(f, path, out, xScope, scope.diesTrigger === true);
  if (
    filterSome(
      f,
      (g) =>
        g.zone !== undefined ||
        g.controller !== undefined ||
        g.owner !== undefined ||
        g.stackKind !== undefined ||
        g.other !== undefined ||
        // The X an ability announced is read from the game too, where the scope defines one.
        readsCombatOrSource(xScope === undefined ? g : (({ manaValueX: _x, ...rest }) => rest)(g)),
    )
  ) {
    issue(
      out,
      path,
      'the cards are in a library or in exile: no zone, controller, owner, stackKind, other, or anything read from the game',
    );
  }
}

/** The effects a `may` effect wraps: each one tells the engine whether it did something (`StepOutcome.performed`, D-135). */
export const MAY_EFFECT_KINDS = [
  // S.S. Botany Bay (CR 701.13, 608.2d): "You may exile a card from your graveyard."
  'exileOwnGraveyardCard',
  // T'Pring, Never Parted (CR 701.14, 608.2c): "you may have the chosen creatures fight each other": a fight that happened is something done (`performed`).
  'fight',
  // D-206 (CR 701.3): "you may attach it to target creature you control. If you do, ...".
  'attach',
  'discard',
  'sacrifice',
  'exile',
  // CR 701.12a, 608.2c (Volatile Stormdrake): "exchange control of ... If you do, ...": the exchange reports whether it happened.
  'exchangeControl',
  'moveToZone',
  'draw',
  'mill',
  // Generous Plunderer (CR 603.12, 111.2): "you may create a Treasure token. When you do, ...": the tokens made are something done (`performed`).
  // Firebender Ascension (CR 707.10): a copy of a triggered ability is made or not.
  'copySpell',
  'createToken',
  'tap',
  // CR 701.26a, 608.2c (issue 128, Innocuous Researcher): "you may untap all lands you control. If you do, ...".
  'untap',
  // D-151: "you may behold a Dragon. If you do, ...".
  'behold',
  // D-212: "you may have ~ become a copy of another target creature you control until end of turn. If you do, ...".
  'becomeCopy',
  // D-216 (CR 701.24): Ponder's "You may shuffle."
  'shuffle',
  // D-230 (CR 707.10): "you may copy this spell and may choose a new target for the copy".
  'copySpell',
  // D-232: "you may have this creature become a copy of an artifact or creature card from among those cards".
  'becomeCopyOfCard',
  // Galadriel group 1: "you may reveal the top card of your library. If a land card is revealed this way, ...".
  'revealTop',
  // Ingenious Prodigy (Quandrix Unlimited deck, group G): "you may remove a +1/+1 counter from ~. If you do, draw a card." (CR 122.1, 608.2c).
  'removeCounters',
  // Mari, the Killing Quill (CR 122.1, 608.2c): "you may remove a hit counter from a card that player owns in exile. If you do, ...": a removal that took a counter is something done.
  'removeChosenCounters',
  // Death Toll deck, group D (CR 701.8, 608.2c): "you may destroy another target creature. If a creature is destroyed this way, ...".
  'destroy',
  // Issue 345 (Soulbright Flamekin, CR 608.2c): "If this is the third time this ability has resolved this turn, you may add {R}{R}...".
  'addMana',
  // Issue 102 (Ob Nixilis, the Fallen, CR 119.3, 608.2c): "you may have target player lose 3 life. If you do, put three +1/+1 counters on ~": life was lost when the amount was above 0.
  'loseLife',
  // Skyfisher Spider (CR 608.2c, 119.3): "you may gain 1 life for each creature card in your graveyard. If you do, exile this card from your graveyard."
  'gainLife',
  // Synth Eradicator (CR 107.14, 608.2c): "You may get {E}{E}. If you don't, you may play that card this turn.": energy was gotten when the amount was above 0.
  'gainEnergy',
  // Sephiroth, Fallen Hero (CR 608.2d, 122.6): "you may put a cell counter on target creature. Until end of turn, ...": the counters are the one instruction the question is about.
  'addCounters',
  // Search for Azcanta (CR 701.27, 608.2d): "you may transform ~": a permanent turned over is something done (`performed`).
  'transform',
  // Workshop Elders (CR 608.2c, 613.1d): "you may have target noncreature artifact you control become a 0/0 artifact creature. If you do, put four +1/+1 counters on it.": a permanent that became it is something done.
  'setTypes',
  // Superior Foes of Spider-Man (CR 701.13, 608.2c): "you may exile the top card of your library. If you do, you may play that card until ...": a card really exiled is something done (`performed`).
  'exileTop',
  // Yes Man, Personal Securitron (CR 603.12, 613.1b): "Target opponent gains control of ~. When they do, ...": a permanent that really changed hands is something done (`performed`).
  'gainControl',
  // Multiple Choice (CR 608.2d, 102.1): "you may choose a player. They return a creature they control ...": the player is what "they" reads; no "if you do" is read after it (it counts nothing done).
  'choosePlayer',
  // Merciful Mandate (CR 724.2, 608.2d): "you may end the combat phase": a phase that was ended is something done (`performed`).
  'endCombatPhase',
  // Capricopian (CR 508.7, 608.2d): "then you may reselect which player ~ is attacking": the question is the instruction; no "if you do" is read after it (choosing the player already attacked changes nothing).
  'reselectAttack', // Scuzzback Scrounger (CR 701.68a, 608.2c): "you may blight 1. If you do, create a Treasure token.": counters really put on a creature are something done (`performed`).
  'blight',
  // Laccolith Whelp (CR 120.3, 608.2c): "you may have it deal damage equal to its power to target creature. If you do, ...": damage is done when it had a recipient, prevented or not (`performed`).
  'dealDamage',
];

/**
 * The condition of a `conditional` effect (D-135): the conditions that read the effect's own resolution (`objectMatches`: an
 * object a reference names, `didPrevious`: the `may` before it was done) are checked here, where the scope knows the targets and
 * what was moved; the rest are the plain conditions of `checkCondition`.
 */
/**
 * CR 108.3, 608.2h: "no cards are in that graveyard" (Nezumi Graverobber): a count of the cards of a zone that the owner of a targeted card owns, which only the targets of the
 * effect say. False when the condition is not one.
 */
function checkOwnerOfTargetCount(c: Condition, path: string, scope: Scope, out: Out): boolean {
  if (c.kind !== 'amountIs' || typeof c.amount !== 'object' || c.amount.kind !== 'countOf') {
    return false;
  }
  const { owner, ...rest } = c.amount.filter;
  if (owner === undefined || owner.kind !== 'ownerOf' || owner.of.kind !== 'target') return false;
  checkRef(owner.of, 'object', `${path}.amount.filter.owner.of`, scope, out);
  if (
    rest.zone !== 'graveyard' ||
    rest.controller !== undefined ||
    rest.controlledBy !== undefined
  ) {
    issue(out, `${path}.amount.filter`, "a count of a target's owner's cards is of a graveyard");
  }
  checkFilter(rest, `${path}.amount.filter`, out);
  checkCondition({ ...c, amount: { kind: 'countOf', filter: rest } }, path, out);
  return true;
}

function checkEffectCondition(c: Condition, path: string, scope: Scope, out: Out): void {
  if (checkOwnerOfTargetCount(c, path, scope, out)) return;
  switch (c?.kind) {
    case 'objectMatches': {
      const ofKind = kindOf(c.of);
      if (
        ofKind !== 'target' &&
        ofKind !== 'moved' &&
        ofKind !== 'triggerSubject' &&
        ofKind !== 'triggerCard' &&
        ofKind !== 'attached'
      ) {
        issue(
          out,
          `${path}.of`,
          'objectMatches reads a target, the object that was moved, the object that caused the trigger, the card a dying permanent became or the permanent this Aura or Equipment is attached to',
        );
      } else if (ofKind === 'triggerCard') {
        // Cryptic Pursuit (CR 603.10a, 400.7): "if it's an instant or sorcery card" of the card a permanent that died became, in a trigger about a permanent.
        if (scope.triggerSubject !== 'permanent') {
          issue(out, `${path}.of`, "'triggerCard' needs a trigger about a permanent");
        }
      } else if (ofKind === 'triggerSubject') {
        // D-149: "If that land is a Plains": the permanent whose event caused the trigger.
        // D-646 (CR 202.3, 608.2h): or the spell that was cast ("If that spell's mana value is 5 or greater"), read from the spell on the stack or from its last-known information.
        if (scope.triggerSubject !== 'permanent' && scope.triggerSubject !== 'stack') {
          issue(
            out,
            `${path}.of`,
            'triggerSubject is only read where the trigger names a permanent (enters, dies, attacks, ...) or a spell that was cast',
          );
        }
      } else {
        checkRef(c.of, 'object', `${path}.of`, scope, out);
      }
      // CR 115.1 (Shiko and Narset, Unified: "if it targets a permanent or player"): the spell the trigger is about is on the stack, so its filter may say what it targets.
      checkFilter(
        c.filter,
        `${path}.filter`,
        out,
        undefined,
        undefined,
        (ofKind === 'triggerSubject' && scope.triggerSubject === 'stack') ||
          (c.of.kind === 'target' && scope.stackTargets?.has(c.of.id) === true)
          ? { onStack: true }
          : {},
      );
      // Stalking Leonin ("if it's controlled by the chosen player"): the one controller an `objectMatches` may name is the player the permanent chose secretly. Dreamdew Entrancer
      // (CR 608.2c, 608.2h, "if you control that creature"): or "you", of a target, read from the permanent as it is now or as it last was.
      if (
        filterSome(
          c.filter,
          (f) =>
            f.zone !== undefined ||
            f.stackKind !== undefined ||
            (f.controller !== undefined &&
              f.controller !== 'chosenPlayer' &&
              !(
                f.controller === 'you' &&
                ((c.of.kind === 'target' && scope.battlefieldTargets?.has(c.of.id) === true) ||
                  // Springheart Nantuko (CR 303.4b, 608.2h): "if ~ is attached to a creature you control": the permanent it is attached to, as it is or as it last was.
                  c.of.kind === 'attached')
              )) ||
            f.owner !== undefined,
        )
      ) {
        issue(
          out,
          `${path}.filter`,
          "objectMatches describes the object (type, subtype, color, ...): no zone, owner or stackKind, and no controller but 'chosenPlayer' (or 'you' of a target on the battlefield or of the attached permanent)",
        );
      }
      if (c.notSourceCard !== undefined && (c.notSourceCard !== true || ofKind !== 'moved')) {
        issue(
          out,
          `${path}.notSourceCard`,
          'notSourceCard is true when present, with a moved reference',
        );
      }
      // D-412: "If you put a Town card into your hand this way": the card is where the earlier instruction put it.
      if (
        c.inZone !== undefined &&
        c.inZone !== 'hand' &&
        c.inZone !== 'exile' &&
        c.inZone !== 'battlefield' &&
        c.inZone !== 'graveyard'
      ) {
        issue(
          out,
          `${path}.inZone`,
          "inZone is only 'hand', 'exile', 'battlefield' or 'graveyard'",
        );
      }
      // Issue 159: "If at least one Zombie card is milled this way": any of the objects that were moved.
      if (c.any !== undefined && (c.any !== true || ofKind !== 'moved')) {
        issue(out, `${path}.any`, 'any is true, and only with the moved reference');
      }
      break;
    }
    case 'sacrificedAsCostMatches':
    case 'discardedAsCostMatches':
      // CR 602.2b, 701.9a, 118.8: the card the cost discarded or the permanent it sacrificed; the face is checked as a whole (`checkDiscardedAsCost`: only an activated ability whose cost discards from the hand).
      checkFilter(c.filter, `${path}.filter`, out);
      if (
        filterSome(
          c.filter,
          (f) =>
            f.zone !== undefined ||
            f.stackKind !== undefined ||
            f.controller !== undefined ||
            f.owner !== undefined,
        )
      ) {
        issue(
          out,
          `${path}.filter`,
          `${c.kind} describes the object (type, subtype, color, ...): no zone, controller, owner or stackKind`,
        );
      }
      break;
    case 'returnedAsCostMatches':
      // CR 602.2b, 118.3: the permanent the cost returned; the face is checked as a whole (`checkReturnedAsCost`: only an activated ability whose cost returns a permanent).
      checkFilter(c.filter, `${path}.filter`, out);
      if (
        filterSome(
          c.filter,
          (f) =>
            f.zone !== undefined ||
            f.stackKind !== undefined ||
            f.controller !== undefined ||
            f.owner !== undefined,
        )
      ) {
        issue(
          out,
          `${path}.filter`,
          'returnedAsCostMatches describes the permanent (type, subtype, ...): no zone, controller, owner or stackKind',
        );
      }
      break;
    case 'movedAtLeast':
      // CR 608.2c (Mysterious Stranger): the cards an earlier moving effect of the sequence moved, counted.
      checkRef({ kind: 'moved' }, 'object', `${path}`, scope, out);
      if (!isCount(c.count) || c.count < 1) {
        issue(out, `${path}.count`, 'count is a whole number from 1');
      }
      break;
    case 'movedTotalManaValue':
      // D-661 (CR 202.3): the cards an earlier moving effect of the sequence moved, added up, against a whole number.
      checkRef({ kind: 'moved' }, 'object', `${path}`, scope, out);
      if (!isOneOf(c.compare?.cmp, ['atLeast', 'atMost', 'equal'])) {
        issue(out, `${path}.compare.cmp`, `unknown comparison ${JSON.stringify(c.compare?.cmp)}`);
      }
      if (!isCount(c.compare?.value)) {
        issue(out, `${path}.compare.value`, 'a total mana value is compared with a whole number');
      }
      break;
    case 'powerAtMostAmount':
    case 'manaValueAtLeastAmount':
    case 'manaValueAtMostAmount': {
      // CR 202.3, 608.2c (Meren of Clan Nel Toth): the mana value of a target, the object that was moved or the one that caused the trigger, against an amount read now.
      const ofKind = kindOf(c.of);
      if (ofKind !== 'target' && ofKind !== 'moved' && ofKind !== 'triggerSubject') {
        issue(
          out,
          `${path}.of`,
          `${c.kind} reads a target, the object that was moved or the object that caused the trigger`,
        );
      } else if (ofKind === 'triggerSubject') {
        if (scope.triggerSubject !== 'permanent' && scope.triggerSubject !== 'stack') {
          issue(
            out,
            `${path}.of`,
            'triggerSubject is only read where the trigger names a permanent or a spell that was cast',
          );
        }
      } else {
        checkRef(c.of, 'object', `${path}.of`, scope, out);
      }
      checkAmount(c.amount, `${path}.amount`, scope, out);
      break;
    }
    case 'movedShareAllCardTypes':
    case 'movedShareColorNonland':
      // CR 205.2a (Demonic Covenant), CR 105.1 (Sphinx's Tutelage): the cards an earlier moving effect of the sequence moved, compared by their card types.
      checkRef({ kind: 'moved' }, 'object', `${path}`, scope, out);
      break;
    case 'ringBearerChosen':
      issue(
        out,
        path,
        'ringBearerChosen is the intervening "if" of a ringTempted trigger, read as it triggers and again as it resolves',
      );
      break;
    case 'subjectControlledByYou':
    case 'subjectHadToAttack':
    case 'subjectEnlisted':
    case 'subjectWasAloneInCombat':
    case 'subjectMatches':
    case 'subjectStat':
    case 'subjectPowerLessThanThis':
    case 'subjectSharesNameWith':
    case 'subjectGreaterThanEach':
      // CR 603.10a: "if you control that creature": the permanent whose event caused the trigger.
      if (scope.triggerSubject !== 'permanent') {
        issue(
          out,
          path,
          `${c.kind} reads the permanent the trigger is about: it is only valid in the effect of a trigger about a permanent`,
        );
      }
      checkCondition(c, path, out);
      break;
    case 'abilityActivatedTimes':
      if (scope.activatedAbility !== true) {
        issue(
          out,
          path,
          'abilityActivatedTimes is only valid in the effect of an activated ability',
        );
      }
      if (!isCount(c.atLeast) || c.atLeast < 1) {
        issue(out, `${path}.atLeast`, 'atLeast is a whole number from 1');
      }
      break;
    case 'abilityResolvedTimes':
      // Galadriel group 1 (CR 608.2c): "if this is the second time this ability has resolved this turn": a whole number from 1, in the effect of a triggered ability.
      if (scope.triggeredAbility !== true && scope.activatedAbility !== true) {
        issue(
          out,
          path,
          'abilityResolvedTimes counts the resolutions of a triggered or an activated ability: it is only valid in the effect of one',
        );
      }
      if (!isCount(c.times) || c.times < 1) {
        issue(out, `${path}.times`, 'times is a whole number from 1');
      }
      break;
    case 'attackersAttackedYou':
      if (scope.triggerAttacked !== true) {
        issue(
          out,
          path,
          'attackersAttackedYou reads the creatures of an attackBatch trigger: it is only valid in the effect of one',
        );
      }
      break;
    case 'thisWayAtLeast':
      // D-210: "if a creature card was discarded this way": what an earlier effect of this same sequence did.
      // D-358: any count an earlier effect of the sequence makes ("If you do" after a mandatory sacrifice reads `sacrificed`, Victimize).
      if (!isOneOf(c.what, THIS_WAY_KINDS)) {
        issue(out, `${path}.what`, `unknown thisWay count ${JSON.stringify(c.what)}`);
      } else if (!(scope.thisWay ?? []).includes(c.what)) {
        issue(
          out,
          path,
          `thisWay "${c.what}" needs ${THIS_WAY_SOURCES[c.what]} before it in the same sequence`,
        );
      }
      if (!isCount(c.count) || c.count < 1) {
        issue(out, `${path}.count`, 'a count of one or more');
      }
      break;
    case 'youDiscardedGreatestThisWay':
      // CR 701.9, 202.3 (Cait, Cage Brawler): what a discard earlier in the same sequence did.
      if (!(scope.thisWay ?? []).includes('discardedGreatest')) {
        issue(
          out,
          path,
          "'youDiscardedGreatestThisWay' needs a discard effect before it in the same sequence",
        );
      }
      break;
    case 'diedThisWay':
      // CR 700.4, 608.2h (Saw in Half): the creature a reference names went to a graveyard because of a `destroy` earlier in the same sequence.
      checkRef(c.of, 'object', `${path}.of`, scope, out);
      if (!(scope.thisWay ?? []).includes('destroyed')) {
        issue(out, path, 'diedThisWay needs a destroy before it in the same sequence');
      }
      break;
    case 'chosenAtLeast':
      if (!(scope.chosenObjects?.has(c.id) ?? false) || !isCount(c.count) || c.count < 1) {
        issue(out, path, 'chosenAtLeast needs the choice it names before it in the same sequence');
      }
      break;
    case 'coinFlipsAllWon':
    case 'coinFlipsWonAtLeast':
    case 'coinFlipWon':
      // CR 705.2: "If you win the flip": the coin flipped earlier in the same sequence.
      if (scope.flipped !== true) {
        issue(out, path, 'coinFlipWon needs a coin flip before it in the same sequence');
      }
      break;
    case 'clashWon':
      // CR 701.30d: "If you win": the clash earlier in the same sequence.
      if (scope.clashed !== true) {
        issue(out, path, 'clashWon needs a clash before it in the same sequence');
      }
      break;
    case 'voteMost':
      // CR 701.38a: "If time gets more votes": an option of the vote earlier in the same sequence.
      if (typeof c.option !== 'string' || c.option.trim() === '') {
        issue(out, `${path}.option`, 'voteMost names the option that gets more votes');
      } else if (scope.voteOptions === undefined) {
        issue(out, path, 'voteMost needs a vote effect before it in the same sequence');
      } else if (!scope.voteOptions.includes(c.option)) {
        issue(
          out,
          `${path}.option`,
          `"${c.option}" is not an option of the vote (${scope.voteOptions.join(', ')})`,
        );
      }
      break;
    case 'choicesMatch':
      // CR 101.4 (Expert-Level Safe): "If they match": needs the choice of several players before it in the same sequence.
      if (scope.choiceOptions === undefined) {
        issue(
          out,
          path,
          'choicesMatch needs an eachPlayerChooses effect before it in the same sequence',
        );
      }
      break;
    case 'allChose':
      // CR 101.4: "If each opponent chose silence": an option of the `eachPlayerChooses` earlier in the same sequence.
      if (typeof c.option !== 'string' || c.option.trim() === '') {
        issue(out, `${path}.option`, 'allChose names the option that was chosen');
      } else if (scope.choiceOptions === undefined) {
        issue(
          out,
          path,
          'allChose needs an eachPlayerChooses effect before it in the same sequence',
        );
      } else if (!scope.choiceOptions.includes(c.option)) {
        issue(
          out,
          `${path}.option`,
          `"${c.option}" is not an option of the choice (${scope.choiceOptions.join(', ')})`,
        );
      }
      break;
    case 'noObjectVotes':
      // CR 701.38a (Vault 11: Voter's Dilemma): "If no creature got votes": the vote for permanents earlier in the same sequence.
      if (scope.voteChoices !== 'objects') {
        issue(
          out,
          path,
          'noObjectVotes needs a vote for permanents before it in the same sequence',
        );
      }
      break;
    case 'voteTied':
      // CR 701.38a: "If the vote is tied": the vote earlier in the same sequence.
      if (scope.voteOptions === undefined) {
        issue(out, path, 'voteTied needs a vote effect before it in the same sequence');
      }
      break;
    case 'rolledAtLeast':
      // CR 706.2 (Mr. House): the die that caused the trigger; its result is `triggerDamage`.
      if (scope.triggerDamage !== true) {
        issue(
          out,
          path,
          'rolledAtLeast needs a triggered ability whose trigger is a roll (rollsAtLeast)',
        );
      }
      if (!isCount(c.value) || c.value < 1) {
        issue(out, `${path}.value`, 'a die result is a whole number from 1');
      }
      break;
    case 'diceResultCount': {
      // CR 706.2 (Luck Bobblehead): "If you rolled 6 exactly seven times": the dice rolled together earlier in the same sequence.
      if (scope.diceRolled !== true) {
        issue(
          out,
          path,
          'diceResultCount needs a rollDie with dice before it in the same sequence',
        );
      }
      if (!diceMatchOk(c.match)) {
        issue(out, `${path}.match`, 'match is even: true, or equals a die result from 1');
      }
      if (!isOneOf(c.compare?.cmp, ['atLeast', 'atMost', 'equal'])) {
        issue(out, `${path}.compare.cmp`, `unknown comparison ${JSON.stringify(c.compare?.cmp)}`);
      }
      if (!isCount(c.compare?.value)) {
        issue(out, `${path}.compare.value`, 'a number of dice is a whole number');
      }
      break;
    }
    case 'dieResult': {
      // D-271, CR 706.2, 706.3a: "If the result is 1", "if the result is 4 or more": a number a die of the roll can show.
      const sides = scope.dieSides;
      if (sides === undefined) {
        issue(
          out,
          path,
          'dieResult needs a rollDie before it in the same sequence (the result of the roll is what it reads)',
        );
      }
      if (!isOneOf(c.compare?.cmp, ['atLeast', 'atMost', 'equal'])) {
        issue(out, `${path}.compare.cmp`, `unknown comparison ${JSON.stringify(c.compare?.cmp)}`);
      }
      const value = c.compare?.value;
      if (!isCount(value) || value < 1 || (sides !== undefined && value > sides)) {
        issue(
          out,
          `${path}.compare.value`,
          sides === undefined
            ? 'a die result is a whole number from 1'
            : `a die result is a whole number from 1 to ${sides} (the sides of the roll)`,
        );
      }
      break;
    }
    case 'dieResultAbove':
      // CR 706.2, 706.3b (Sword of Hours): "if the result is greater than the damage dealt": the die rolled earlier in the same sequence against an amount.
      if (scope.dieSides === undefined) {
        issue(
          out,
          path,
          'dieResultAbove needs a rollDie before it in the same sequence (the result of the roll is what it reads)',
        );
      }
      checkAmount(c.than, `${path}.than`, scope, out);
      break;
    case 'paired':
      // D-286 (CR 702.95b): the permanent the ability belongs to is paired; a spell is not a permanent, so it never is.
      if (scope.owner !== 'ability') {
        issue(
          out,
          path,
          "'paired' reads the pair of a permanent: it is only valid in an ability of one",
        );
      }
      break;
    case 'didPrevious':
      if (scope.mayAvailable !== true) {
        issue(
          out,
          path,
          'didPrevious ("if you do") needs a "may" effect before it in the sequence (or an effect whose doing it can tell: discard, sacrifice, exile, move, draw, mill)',
        );
      }
      break;
    case 'triggerPlayerControlsAtLeast':
      // CR 603.2b, 603.4, 109.4 (Turf War): the player the event is about.
      if (scope.triggerPlayer !== true) {
        issue(
          out,
          path,
          `${c.kind} reads the player the event is about: it needs a triggered ability whose event is about a player`,
        );
      } else {
        checkTriggerPlayerControls(c, path, out);
      }
      break;
    case 'triggerPlayerIsOpponent':
    case 'triggerPlayerControlsCommander':
    case 'triggerPlayerStat':
    case 'triggerPlayerHasMost':
      // CR 603.2b, 402.1, 608.2c (Fevered Visions): "if the player is your opponent and has four or more cards in hand": the player the event is about.
      if (scope.triggerPlayer !== true) {
        issue(
          out,
          path,
          `${c.kind} reads the player the event is about: it needs a triggered ability whose event is about a player`,
        );
      }
      if (c.kind === 'triggerPlayerHasMost' && !isOneOf(c.stat, PLAYER_STATS)) {
        issue(out, `${path}.stat`, `unknown stat ${String(c.stat)}`);
      }
      if (c.kind === 'triggerPlayerStat') {
        if (!isOneOf(c.stat, PLAYER_STATS))
          issue(out, `${path}.stat`, `unknown stat ${String(c.stat)}`);
        if (!isOneOf(c.compare?.cmp, ['atLeast', 'atMost', 'equal'])) {
          issue(out, `${path}.compare.cmp`, `unknown comparison ${JSON.stringify(c.compare?.cmp)}`);
        }
        if (!Number.isSafeInteger(c.compare?.value)) {
          issue(out, `${path}.compare.value`, 'a player stat is compared with a whole number');
        }
      }
      break;
    case 'and':
    case 'or':
      if (!Array.isArray(c.terms) || c.terms.length === 0) {
        issue(out, `${path}.terms`, `${c.kind} needs at least one term`);
      } else {
        c.terms.forEach((t, i) => {
          checkEffectCondition(t, `${path}.terms[${i}]`, scope, out);
        });
      }
      break;
    case 'not':
      checkEffectCondition(c.term, `${path}.term`, scope, out);
      break;
    case 'allTargetsLegal':
      // CR 608.2b (Goblin Welder): "if both targets are still legal": the spell or ability has targets.
      if (scope.targets.size === 0) {
        issue(out, path, 'allTargetsLegal reads the targets: the spell or ability must have some');
      }
      break;
    default:
      checkCondition(c, path, out);
  }
}

/**
 * What a delayed cast trigger may do (CR 603.7c: nothing of the spell or ability that created it is left to name, so it does something to the spell that was cast, or something
 * only the controller does): copy the spell that was cast (D-336), or draw cards and gain life, alone or in a sequence (Quandrix Unlimited group E, Brass Infiniscope).
 */
function isDelayedCastBody(e: Effect | undefined, targeted = false): boolean {
  if (e === undefined || e === null) return false;
  // CR 603.3d, 122.1 (Showdown of the Skalds): counters on the object a target of the delayed ability itself names.
  if (e.kind === 'addCounters') return targeted && kindOf(e.objects) === 'target';
  // CR 603.3d, 611.2a (Rediscover the Way): a keyword until end of turn for the object a target of the delayed ability itself names.
  if (e.kind === 'grantKeyword') {
    return targeted && kindOf(e.objects) === 'target' && e.duration === 'untilEndOfTurn';
  }
  if (e.kind === 'copySpell') return kindOf(e.spell) === 'triggerSubject';
  // CR 614.1c, 122.6 (Yuna, Grand Summoner): the spell that was cast enters with counters.
  if (e.kind === 'spellEntersWithCounters') return true;
  // CR 702.44a, 603.7c (Solar Array): "When you next cast an artifact spell this turn, that spell gains sunburst."
  if (e.kind === 'spellGainsKeyword') return kindOf(e.spell) === 'triggerSubject';
  // CR 613.1f (Galea): "it gains 'When this Equipment enters, ...'" in a `castSpell` trigger.
  if (e.kind === 'spellGainsAbility') return kindOf(e.spell) === 'triggerSubject';
  if (e.kind === 'draw') return kindOf(e.player) === 'you';
  if (e.kind === 'gainLife') return kindOf(e.player) === 'you';
  // CR 608.2d, 707.2 (Summon: Good King Mog XII): "create a token that's a copy of a non-Saga token you control": the permanent is chosen as the ability resolves, then copied.
  if (e.kind === 'chooseObjects') return true;
  if (e.kind === 'createToken') {
    return e.token?.kind === 'copyOf' && kindOf(e.token.object) === 'chosen';
  }
  if (e.kind === 'sequence') {
    return (
      Array.isArray(e.effects) &&
      e.effects.length > 0 &&
      e.effects.every((x) => isDelayedCastBody(x, targeted))
    );
  }
  return false;
}

/**
 * The effect `delayedCopy` (CR 603.7, 707.10): a delayed ability that copies the next spell or ability the controller casts or activates. Shared by a spell or ability and by the extra
 * effects of a mana ability (Magus Lucea Kane).
 */
export function checkDelayedCopy(
  e: Extract<Effect, { readonly kind: 'delayedCopy' }>,
  path: string,
  out: Out,
): void {
  // CR 603.7, 707.10 (Jaya's Phoenix, Leori, Repeated Reverberation): the spells it waits for are cast spells; an activation, a loyalty one or one of a planeswalker of the chosen type.
  const casts = e.casts ?? [];
  if (casts.length === 0 && e.activation === undefined) {
    issue(out, path, 'a delayed copy waits for a cast or an activation');
  }
  casts.forEach((filter, i) => {
    checkFilter(filter, `${path}.casts[${i}]`, out);
    if (filter?.stackKind !== 'spell') {
      issue(out, `${path}.casts[${i}]`, 'a delayed copy waits for spells (stackKind "spell")');
    }
  });
  if (e.activation !== undefined) {
    if (
      (e.activation.loyalty !== undefined && e.activation.loyalty !== true) ||
      (e.activation.ofChosenType !== undefined && e.activation.ofChosenType !== true) ||
      (e.activation.xCost !== undefined && e.activation.xCost !== true)
    ) {
      issue(out, `${path}.activation`, 'loyalty, ofChosenType and xCost are true when present');
    }
    if (
      [e.activation.loyalty, e.activation.ofChosenType, e.activation.xCost].filter(
        (flag) => flag === true,
      ).length > 1
    ) {
      issue(
        out,
        `${path}.activation`,
        'a delayed copy names a loyalty ability, a type or an {X} cost, not two of them',
      );
    }
  }
  if (e.count !== undefined && (!Number.isInteger(e.count) || e.count < 1)) {
    issue(out, `${path}.count`, 'count is a whole number of 1 or more');
  }
  if (e.repeat !== undefined && e.repeat !== true) {
    issue(out, `${path}.repeat`, 'repeat must be true when present');
  }
}

/**
 * The effect `delayedCast` (CR 603.7, D-336): creates a delayed triggered ability on the controller's next cast of a spell the filter names. Shared by a spell or ability and by the
 * extra effects of a mana ability (Brass Infiniscope).
 */
export function checkDelayedCast(
  e: Extract<Effect, { readonly kind: 'delayedCast' }>,
  path: string,
  scope: Scope,
  out: Out,
): void {
  checkFilter(e.filter, `${path}.filter`, out);
  if (e.filter?.stackKind !== 'spell') {
    issue(
      out,
      `${path}.filter`,
      'the filter of a delayed cast trigger is one of spells (stackKind "spell")',
    );
  }
  if (e.repeat !== undefined && e.repeat !== true) {
    issue(out, `${path}.repeat`, 'repeat must be true when present');
  }
  const own = (e.targets ?? []).length > 0;
  // CR 603.7c, 514.2 (Nuka-Nuke Launcher): "Until the end of defending player's next turn, that player gets two rad counters whenever they cast a spell": the spells of the defending
  // player at every cast, and what it does is the one thing the player who cast gets.
  if (e.castBy !== undefined) {
    if (e.castBy !== 'defendingPlayer') {
      issue(out, `${path}.castBy`, "castBy is 'defendingPlayer' when present");
    }
    if (e.repeat !== true || own) {
      issue(
        out,
        `${path}`,
        'a delayed cast trigger of the defending player repeats and has no targets',
      );
    }
    const body = e.effect;
    if (
      body?.kind !== 'gainRad' ||
      kindOf(body.player) !== 'triggerPlayer' ||
      typeof body.amount !== 'number'
    ) {
      issue(
        out,
        `${path}.effect`,
        'a delayed cast trigger of the defending player gives the player who cast a fixed number of rad counters (gainRad of triggerPlayer)',
      );
      return;
    }
  } else if (!isDelayedCastBody(e.effect, own)) {
    issue(
      out,
      `${path}.effect`,
      'a delayed cast trigger copies the spell that was cast or gives it sunburst, copies a permanent it chooses, puts counters on or gives a keyword until end of turn to a target of its own, or its controller draws cards and gains life',
    );
    return;
  }
  checkEffect(
    e.effect,
    `${path}.effect`,
    {
      owner: 'ability',
      // CR 603.3d (Showdown of the Skalds): the targets of the delayed ability itself, chosen as it goes on the stack.
      targets: declareTargets(e.targets, `${path}.targets`, out),
      xAllowed: false,
      triggerSubject: 'stack',
      triggerPlayer: true,
      checkAbility: scope.checkAbility,
      checkContinuous: scope.checkContinuous,
      checkEffectExt: scope.checkEffectExt,
    },
    out,
  );
}

export function checkEffect(e: Effect, path: string, scope: Scope, out: Out): void {
  if (
    e !== undefined &&
    'objects' in e &&
    e.objects?.kind === 'choose' &&
    e.objects.exceptSacrificed !== undefined &&
    e.kind !== 'moveToZone'
  ) {
    issue(
      out,
      `${path}.objects.exceptSacrificed`,
      'excluding sacrificed cards is only read by a moveToZone choice',
    );
  }
  switch (e?.kind) {
    case 'chooseObjects':
      if (typeof e.id !== 'string' || e.id.length === 0)
        issue(out, `${path}.id`, 'chooseObjects needs an id');
      // CR 701.13 (The Nipton Lottery): "choose a creature at random".
      if (e.atRandom !== undefined) {
        if (
          e.atRandom !== true ||
          e.chooser !== undefined ||
          e.perVote !== undefined ||
          e.perChoice !== undefined ||
          e.perPlayer !== undefined ||
          e.perOpponent !== undefined ||
          e.anyNumber !== undefined ||
          e.differentNames !== undefined ||
          e.fromMoved !== undefined ||
          e.fromChosen !== undefined ||
          e.damageSource !== undefined
        ) {
          issue(
            out,
            `${path}.atRandom`,
            'atRandom is true, with no chooser, perVote, perChoice, perPlayer, perOpponent, anyNumber, differentNames, fromMoved, fromChosen or damageSource',
          );
        }
      }
      if (!Number.isInteger(e.count) || e.count < 1)
        issue(out, `${path}.count`, 'chooseObjects count must be positive');
      if (e.exactly !== undefined && e.exactly !== true)
        issue(out, `${path}.exactly`, 'exactly must be true when present');
      if (
        e.hostsSource !== undefined &&
        (e.hostsSource !== true ||
          (e.filter?.zone !== undefined && e.filter.zone !== 'battlefield') ||
          e.chooser !== undefined ||
          e.perVote !== undefined ||
          e.perChoice !== undefined ||
          e.perPlayer !== undefined ||
          e.perOpponent !== undefined ||
          e.anyNumber !== undefined ||
          e.damageSource !== undefined)
      )
        issue(
          out,
          `${path}.hostsSource`,
          'hostsSource is true, for one choice of the controller among permanents on the battlefield',
        );
      // CR 608.2d (Kathril, Aspect Warper): the engine makes a choice that has no alternative; a plain "choose exactly this many".
      if (e.automatic !== undefined) {
        if (
          e.automatic !== true ||
          e.exactly !== true ||
          e.chooser !== undefined ||
          e.perVote !== undefined ||
          e.perChoice !== undefined ||
          e.perPlayer !== undefined ||
          e.perOpponent !== undefined ||
          e.anyNumber !== undefined ||
          e.differentNames !== undefined ||
          e.differentPowers !== undefined ||
          e.fromMoved !== undefined ||
          e.fromChosen !== undefined ||
          e.fromTarget !== undefined ||
          e.damageSource !== undefined ||
          e.atRandom !== undefined
        ) {
          issue(
            out,
            `${path}.automatic`,
            'automatic is true, with exactly and no chooser, perVote, perChoice, perPlayer, perOpponent, anyNumber, differentNames, differentPowers, fromMoved, fromChosen, fromTarget, damageSource or atRandom',
          );
        }
      }
      // Expropriate: the controller chooses among what each voter of the option owns.
      if (
        e.ownedByVoter !== undefined &&
        (e.ownedByVoter !== true || e.perVote === undefined || e.exactly !== true)
      ) {
        issue(out, `${path}.ownedByVoter`, 'ownedByVoter is true, with perVote and exactly');
      }
      // Ripples of Potential: any number of the permanents the effect before it produced.
      if (e.anyNumber !== undefined && (e.anyNumber !== true || e.exactly === true)) {
        issue(out, `${path}.anyNumber`, 'anyNumber must be true, and is not with exactly');
      }
      // CR 201.2, 608.2d (Battle for Bretagard): "any number of ... with different names".
      if (e.differentNames !== undefined) {
        if (
          e.differentNames !== true ||
          e.anyNumber !== true ||
          e.chooser !== undefined ||
          e.perVote !== undefined ||
          e.perChoice !== undefined ||
          e.perPlayer !== undefined ||
          e.damageSource !== undefined
        ) {
          issue(
            out,
            `${path}.differentNames`,
            'differentNames is true, with anyNumber and no chooser, perVote, perChoice, perPlayer or damageSource',
          );
        }
      }
      // CR 208.1, 608.2d (Sigarda's Vanguard, Celestial Judgment): "with different powers", any number or one of each power.
      if (e.differentPowers !== undefined) {
        if (
          e.differentPowers !== true ||
          (e.anyNumber !== true && e.exactly !== true) ||
          (e.anyNumber === true && e.exactly === true) ||
          e.differentNames !== undefined ||
          e.chooser !== undefined ||
          e.perVote !== undefined ||
          e.perChoice !== undefined ||
          e.perPlayer !== undefined ||
          e.perOpponent !== undefined ||
          e.damageSource !== undefined ||
          e.atRandom !== undefined
        ) {
          issue(
            out,
            `${path}.differentPowers`,
            'differentPowers is true, with anyNumber or exactly (not both) and no differentNames, chooser, perVote, perChoice, perPlayer, perOpponent, damageSource or atRandom',
          );
        }
      }
      if (e.fromMoved !== undefined) {
        if (e.fromMoved !== true)
          issue(out, `${path}.fromMoved`, 'fromMoved must be true when present');
        else if (scope.movedAvailable !== true) {
          issue(
            out,
            `${path}.fromMoved`,
            'fromMoved needs an effect before it that produced objects (moved)',
          );
        }
      }
      if (e.filter.zone !== undefined && e.filter.zone !== 'battlefield') {
        issue(out, `${path}.filter.zone`, 'chooseObjects selects permanents on the battlefield');
      }
      // CR 609.7a (Deflecting Palm): "a source of your choice": a permanent or a spell on the stack, whoever controls it; the filter names no zone.
      if (e.damageSource !== undefined) {
        if (
          e.damageSource !== true ||
          e.filter.zone !== undefined ||
          e.chooser !== undefined ||
          e.perVote !== undefined ||
          e.perChoice !== undefined ||
          e.perPlayer !== undefined ||
          e.anyNumber !== undefined ||
          e.fromMoved !== undefined
        ) {
          issue(
            out,
            `${path}.damageSource`,
            'damageSource is true, with a filter that names no zone and no chooser, perVote, perChoice, perPlayer, anyNumber or fromMoved',
          );
        }
      }
      // CR 608.2d (Mirkwood Trapper): "that player chooses": a player other than the controller makes the choice; the permanents are not limited to the controller's.
      if (e.chooser !== undefined) checkPlayerSelector(e.chooser, `${path}.chooser`, scope, out);
      // A permanent of any player may be chosen only when the choice is not forced ("You may put a +1/+1 counter on a creature": none is a way to decline); `exactly` is for the
      // controller's own permanents.
      // Zack Fair (CR 113.7a): "attach an Equipment that was attached to ~" is a forced choice among the objects that were attached to the sacrificed permanent, whoever controls them.
      if (
        e.chooser === undefined &&
        e.perChoice === undefined &&
        e.perPlayer === undefined &&
        e.perOpponent === undefined &&
        e.fromChosen === undefined &&
        e.fromTarget === undefined &&
        e.damageSource !== true &&
        // Expropriate: the controller chooses among what a voter owns.
        e.ownedByVoter !== true &&
        // Kamiz (CR 608.2d): "choose another attacking creature with lesser power" is forced, among the attackers of any player.
        !(e.filter.controller === undefined && e.filter.attacking === true) &&
        e.filter.controller !== 'you' &&
        // "A creature of your choice that player controls" (CR 608.2d), said of the defending player.
        e.filter.controller !== 'defendingPlayer' &&
        !(
          e.filter.controller === undefined &&
          (e.exactly !== true || e.differentPowers === true)
        ) &&
        !(e.filter.controller === undefined && e.filter.attachedTo?.kind === 'sacrificedCost')
      ) {
        issue(
          out,
          `${path}.filter.controller`,
          'chooseObjects must select permanents the controller controls (or, with no controller said, any permanent when the choice is not exactly)',
        );
      }
      checkFilter(e.filter, `${path}.filter`, out, scope, undefined, { powerLessThanOk: true });
      // CR 101.4, 608.2d (Sadistic Shell Game): each player chooses in turn, the filter read for the controller.
      if (e.startingWithYou !== undefined) {
        if (e.startingWithYou !== true)
          issue(out, `${path}.startingWithYou`, 'startingWithYou must be true when present');
        if (e.perPlayer !== true) {
          issue(out, `${path}.startingWithYou`, 'startingWithYou goes with perPlayer');
        }
      }
      if (
        e.unchosen !== undefined &&
        (e.unchosen !== true || e.perPlayer !== true || e.startingWithYou !== true)
      ) {
        issue(
          out,
          `${path}.unchosen`,
          'unchosen is true, and goes with perPlayer and startingWithYou',
        );
      }
      if (e.perPlayer !== undefined) {
        if (e.perPlayer !== true)
          issue(out, `${path}.perPlayer`, 'perPlayer must be true when present');
        if (
          e.chooser !== undefined ||
          e.perVote !== undefined ||
          e.perChoice !== undefined ||
          e.anyNumber !== undefined ||
          e.fromMoved !== undefined
        ) {
          issue(
            out,
            `${path}.perPlayer`,
            'perPlayer goes with no chooser, perVote, perChoice, anyNumber or fromMoved',
          );
        }
      }
      // CR 101.4, 608.2d (Benthic Anomaly): "for each opponent, choose a creature that player controls": the controller chooses among the permanents of each opponent.
      if (e.perOpponent !== undefined) {
        if (e.perOpponent !== true)
          issue(out, `${path}.perOpponent`, 'perOpponent must be true when present');
        if (
          e.chooser !== undefined ||
          e.perVote !== undefined ||
          e.perChoice !== undefined ||
          e.perPlayer !== undefined ||
          e.anyNumber !== undefined ||
          e.fromMoved !== undefined ||
          e.fromChosen !== undefined ||
          e.damageSource !== undefined
        ) {
          issue(
            out,
            `${path}.perOpponent`,
            'perOpponent goes with no chooser, perVote, perChoice, perPlayer, anyNumber, fromMoved, fromChosen or damageSource',
          );
        }
        if (e.filter.controller !== undefined) {
          issue(
            out,
            `${path}.filter.controller`,
            'perOpponent reads the permanents of each opponent: the filter names no controller',
          );
        }
      }
      // Benthic Anomaly (CR 608.2d): "one of those creatures": among the permanents an earlier choice of the resolution remembered.
      if (e.fromChosen !== undefined) {
        if (typeof e.fromChosen !== 'string' || !scope.chosenObjects?.has(e.fromChosen)) {
          issue(out, `${path}.fromChosen`, 'fromChosen needs an earlier chooseObjects instruction');
        }
        if (
          e.chooser !== undefined ||
          e.perVote !== undefined ||
          e.perChoice !== undefined ||
          e.perPlayer !== undefined ||
          e.fromMoved !== undefined ||
          e.damageSource !== undefined
        ) {
          issue(
            out,
            `${path}.fromChosen`,
            'fromChosen goes with no chooser, perVote, perChoice, perPlayer, fromMoved or damageSource',
          );
        }
      }
      // CR 608.2d (Change of Plans): "any number of them": among the objects a target slot of this spell or ability named.
      if (e.fromTarget !== undefined) {
        if (typeof e.fromTarget !== 'string')
          issue(out, `${path}.fromTarget`, 'fromTarget is a target id');
        else checkTargetRef(e.fromTarget, 'object', `${path}.fromTarget`, scope, out);
        if (
          e.chooser !== undefined ||
          e.perVote !== undefined ||
          e.perChoice !== undefined ||
          e.perPlayer !== undefined ||
          e.perOpponent !== undefined ||
          e.fromMoved !== undefined ||
          e.fromChosen !== undefined ||
          e.damageSource !== undefined
        ) {
          issue(
            out,
            `${path}.fromTarget`,
            'fromTarget goes with no chooser, perVote, perChoice, perPlayer, perOpponent, fromMoved, fromChosen or damageSource',
          );
        }
      }
      // CR 101.4, 608.2d (Seize the Spotlight): "for each player who chose fame, gain control of a creature that player controls": the controller chooses among the permanents of each player who chose.
      if (
        e.byChoosingPlayer !== undefined &&
        (e.byChoosingPlayer !== true ||
          (e.perChoice === undefined && e.perOpponent !== true && e.perPlayer !== true))
      ) {
        issue(
          out,
          `${path}.byChoosingPlayer`,
          'byChoosingPlayer is true, and goes with perChoice, perOpponent or perPlayer',
        );
      }
      if (e.perChoice !== undefined) {
        if (e.chooser !== undefined || e.perVote !== undefined) {
          issue(out, `${path}.perChoice`, 'perChoice has no chooser and no perVote');
        }
        if (e.filter.controller !== undefined) {
          issue(
            out,
            `${path}.filter.controller`,
            'perChoice reads the permanents of each player who chose: the filter names no controller',
          );
        }
        if (typeof e.perChoice !== 'string' || e.perChoice.trim() === '') {
          issue(out, `${path}.perChoice`, 'perChoice names the option whose choosers are read');
        } else if (scope.choiceOptions === undefined) {
          issue(
            out,
            `${path}.perChoice`,
            'perChoice needs an eachPlayerChooses effect before it in the same sequence',
          );
        } else if (!scope.choiceOptions.includes(e.perChoice)) {
          issue(
            out,
            `${path}.perChoice`,
            `"${e.perChoice}" is not an option of the choice (${scope.choiceOptions.join(', ')})`,
          );
        }
      }
      // CR 701.38a (Elrond of the White Council): "for each fellowship vote, the voter chooses": a vote for that option before it in the same sequence or the one that triggered the ability.
      if (e.perVote !== undefined) {
        if (e.chooser !== undefined) {
          issue(out, `${path}.perVote`, 'each voter chooses: no chooser of its own');
        }
        if (typeof e.perVote !== 'string' || e.perVote.trim() === '') {
          issue(out, `${path}.perVote`, 'perVote names the option whose voters choose');
        } else if (scope.voteTrigger !== true) {
          if (scope.voteOptions === undefined) {
            issue(out, `${path}.perVote`, 'perVote needs a vote before it in the same sequence');
          } else if (!scope.voteOptions.includes(e.perVote)) {
            issue(
              out,
              `${path}.perVote`,
              `"${e.perVote}" is not an option of the vote (${scope.voteOptions.join(', ')})`,
            );
          }
        }
      }
      break;
    case 'chooseColor':
      break;
    case 'chooseCardName':
      // CR 201.4, 101.4: the controller chooses, or each player the selector names.
      if (e.players !== undefined) checkPlayerSelector(e.players, `${path}.players`, scope, out);
      break;
    case 'chooseCommanderValue':
      // CR 903.3, 108.3 (Stinging Study): the zones a commander of the controller counts in.
      if (
        !Array.isArray(e.zones) ||
        e.zones.length === 0 ||
        e.zones.some((z) => z !== 'battlefield' && z !== 'command')
      ) {
        issue(
          out,
          `${path}.zones`,
          "chooseCommanderValue names the zones 'battlefield' and 'command'",
        );
      }
      break;
    case 'chooseCreatureType':
      // CR 101.4 (Harsh Mercy): "each player chooses a creature type" names the players who choose.
      if (e.players !== undefined) checkPlayerSelector(e.players, `${path}.players`, scope, out);
      if (e.planeswalker !== undefined && (e.planeswalker !== true || e.players !== undefined)) {
        issue(out, `${path}.planeswalker`, 'planeswalker is true, and has no players');
      }
      // CR 205.3i (March from Velis Vel): "Choose a nonbasic land type" has no chooser list and is not a planeswalker type choice.
      if (
        e.landType !== undefined &&
        (e.landType !== 'nonbasic' || e.players !== undefined || e.planeswalker !== undefined)
      ) {
        issue(
          out,
          `${path}.landType`,
          "landType is 'nonbasic', and has no players or planeswalker",
        );
      }
      // CR 110.4 (Creeping Renaissance): "Choose a permanent type" is one choice of the controller among the permanent types.
      if (
        e.permanentType !== undefined &&
        (e.permanentType !== true ||
          e.players !== undefined ||
          e.planeswalker !== undefined ||
          e.landType !== undefined)
      ) {
        issue(
          out,
          `${path}.permanentType`,
          'permanentType is true, and has no players, planeswalker or landType',
        );
      }
      // CR 205.3i, 305.6 (Tideshaper Mystic): "the basic land type of your choice" is one choice of the controller among the five basic land types.
      if (
        e.basicLandType !== undefined &&
        (e.basicLandType !== true ||
          e.players !== undefined ||
          e.planeswalker !== undefined ||
          e.landType !== undefined ||
          e.permanentType !== undefined)
      ) {
        issue(
          out,
          `${path}.basicLandType`,
          'basicLandType is true, and has no players, planeswalker, landType or permanentType',
        );
      }
      break;
    case 'addManaCombination':
      // CR 106.1b (Xenagos): two different colors of the five, and an amount read as the effect runs.
      if (
        !Array.isArray(e.colors) ||
        e.colors.length < 2 ||
        e.colors.length > 5 ||
        new Set(e.colors).size !== e.colors.length ||
        e.colors.some((c) => !['W', 'U', 'B', 'R', 'G'].includes(c))
      ) {
        issue(
          out,
          `${path}.colors`,
          'addManaCombination names two to five different colors of the five',
        );
      }
      checkAmount(e.amount, `${path}.amount`, scope, out);
      // Klauth, Unrivaled Ancient (CR 106.6): "Spend this mana only to cast spells": a spell of any kind, or the card types it must not have, and nothing else.
      if (e.spendOnly !== undefined) {
        const only = e.spendOnly;
        const anySpell = Object.keys(only).length === 1 && only.anySpell === true;
        const notTypes =
          Object.keys(only).length === 1 &&
          Array.isArray(only.notTypes) &&
          only.notTypes.length > 0;
        if (!anySpell && !notTypes) {
          issue(
            out,
            `${path}.spendOnly`,
            'an effect restricts its mana to spells (anySpell) or by the card types the spell must not have (notTypes)',
          );
        } else if (notTypes) {
          checkEnumList(
            out,
            `${path}.spendOnly.notTypes`,
            only.notTypes ?? [],
            CARD_TYPES,
            'card type',
          );
        }
      }
      if (e.staysUntilEndOfTurn !== undefined && e.staysUntilEndOfTurn !== true) {
        issue(out, `${path}.staysUntilEndOfTurn`, 'staysUntilEndOfTurn is true or absent');
      }
      break;
    case 'chooseNumber':
      // CR 608.2d (Expel the Interlopers): "Choose a number between 0 and 10": whole numbers, the least first.
      if (!Number.isInteger(e.min) || !Number.isInteger(e.max) || e.min < 0 || e.max < e.min) {
        issue(out, path, 'chooseNumber needs whole numbers 0 <= min <= max');
      }
      if (e.atRandom !== undefined && e.atRandom !== true) {
        issue(out, `${path}.atRandom`, 'atRandom must be true when present');
      }
      break;
    case 'sequence':
      if (!Array.isArray(e.effects) || e.effects.length === 0) {
        issue(out, `${path}.effects`, 'a sequence needs at least one effect');
      } else {
        // CR 400.7j: from the first moving effect on, `moved` means what that effect produced.
        let after = scope;
        e.effects.forEach((child, i) => {
          checkEffect(child, `${path}.effects[${i}]`, after, out);
          if (movesObjects(child) && after.movedAvailable !== true) {
            after = { ...after, movedAvailable: true };
          }
          // Ugin, the Ineffable: the cards of the controller's own library an `exileTop` exiled are `moved` until another effect moves something.
          if (
            child?.kind === 'exileTop' &&
            child.from === undefined &&
            child.randomOpponent === undefined &&
            child.bottom === undefined
          ) {
            after = { ...after, ownTopExiled: true };
          } else if (movesObjects(child) && after.ownTopExiled === true) {
            after = { ...after, ownTopExiled: false };
          }
          if (child?.kind === 'chooseObjects') {
            after = {
              ...after,
              chosenObjects: new Set([...(after.chosenObjects ?? []), child.id]),
            };
          }
          if (child?.kind === 'chooseCounterKind' && after.chosenKind !== true) {
            after = { ...after, chosenKind: true };
          }
          if (child?.kind === 'chooseCommanderValue' && after.chosenValue !== true) {
            after = { ...after, chosenValue: true };
          }
          if (child?.kind === 'chooseNumber' && after.chosenNumber !== true) {
            after = { ...after, chosenNumber: true };
          }
          if (child?.kind === 'eachPlayerChooses' && after.playersChose !== true) {
            after = { ...after, playersChose: true };
          }
          // D-120: after a `loseLife`, "the total life lost this way" can be read.
          if (child?.kind === 'loseLife' && after.lossAvailable !== true) {
            after = { ...after, lossAvailable: true };
          }
          // D-135: after a `may` effect, "if you do" and "when you do" can be used. D-139: also after an effect whose doing the
          // engine can tell (the kinds a `may` wraps: "exile it. If you do, you gain 4 life", CR 608.2c).
          if (
            (child?.kind === 'may' ||
              MAY_EFFECT_KINDS.includes(child?.kind) ||
              // D-231: "each player exiles a card from their graveyard. When one or more nonland cards are exiled this way, ...".
              child?.kind === 'exileOwnGraveyardCard' ||
              // Lorehold group 1: "you may exile one of them from your graveyard. If you do, ...".
              child?.kind === 'exileFromTriggerCards' ||
              // Issue 100 (CR 608.2g): "you may cast a spell ... without paying its mana cost. If you don't, ...": whether a spell was cast is something done (`performed`).
              (child?.kind === 'castFree' && child.max === undefined) ||
              // CR 608.2c, 608.2g: "you may cast that card. If you do, ...": the card was cast when the question of `castCard` was accepted (`performed`).
              child?.kind === 'castCard' ||
              // Issue 89 (CR 603.12): "Create a 2/1 token. When you do, ...": the tokens made are something done (`performed`).
              child?.kind === 'createToken' ||
              child?.kind === 'surveil' ||
              // CR 603.12 (Auron, Venerated Guardian): "Put a +1/+1 counter on it. When you do, ...": a counter put is something done (`performed`).
              child?.kind === 'addCounters' ||
              // Earth Rumble: "Earthbend 2. When you do, ...": the counters put on the land are something done (`performed`).
              child?.kind === 'earthbend' ||
              // Fisher's Talent (CR 701.20a, 608.2c): "You may reveal it if it's a land card. Create a 1/1 blue Fish creature token if you revealed it this way.": the reveal is something done (`performed`).
              (child?.kind === 'lookAtTop' && child.take?.to === 'reveal') ||
              // Nightshade Assassin (CR 701.20a, 608.2c): "you may reveal X black cards in your hand. If you do, ...": naming at least one card is something done (`performed`).
              (child?.kind === 'handCards' && (child.anyNumber === true || child.upTo === true))) &&
            after.mayAvailable !== true
          ) {
            after = { ...after, mayAvailable: true };
          }
          // D-135: a reflexive trigger is created when the sequence reaches it and ends the sequence.
          if (child?.kind === 'reflexive' && i !== (e.effects?.length ?? 0) - 1) {
            issue(
              out,
              `${path}.effects[${i}]`,
              'a reflexive trigger is the last effect of its sequence',
            );
          }
          // D-177: after a sacrifice (or the offer of one), "that creature's power" reads the permanent that was sacrificed.
          if (
            (child?.kind === 'sacrifice' ||
              (child?.kind === 'may' && child.effect?.kind === 'sacrifice')) &&
            after.sacrificedEarlier !== true
          ) {
            after = { ...after, sacrificedEarlier: true };
          }
          // D-271: after a die is rolled, the condition `dieResult` can read its result (a later roll replaces it).
          if (child?.kind === 'rollDie' && isCount(child.sides)) {
            // CR 706.2: with a modifier (`plus`) the result can be above the sides of the die, so a table of results has no last number.
            after = {
              ...after,
              dieSides: child.plus === undefined ? child.sides : Number.POSITIVE_INFINITY,
              ...(child.count === 2 ? { otherDie: true } : {}),
            };
          }
          // CR 706.1 (Luck Bobblehead): after "roll X dice", the amount and the condition `diceResultCount` count the results.
          if (child?.kind === 'rollDie' && child.dice !== undefined) {
            after = { ...after, diceRolled: true };
          }
          if (child?.kind === 'chooseCardName') after = { ...after, choseCardName: true };
          // CR 701.20a: after a reveal until, `bottomRevealed` has revealed cards to move.
          if (child?.kind === 'revealUntil' && after.revealedEarlier !== true) {
            after = { ...after, revealedEarlier: true };
          }
          // CR 701.30d: after a clash, the condition `clashWon` can read who won it.
          if (child?.kind === 'clash') after = { ...after, clashed: true };
          // CR 705.2: after "flip a coin" (a choice of one `coinFlip` for each call), the condition `coinFlipWon` can read whether the flip was won.
          // A conditional whose branch is the flip ("If ~ is on the battlefield, flip a coin.", Frenetic Sliver) also counts: the flip happens in the branch that runs.
          const flipChild = child?.kind === 'conditional' ? child.effect : child;
          if (
            flipChild?.kind === 'chooseOne' &&
            Array.isArray(flipChild.options) &&
            flipChild.options.length > 0 &&
            flipChild.options.every(
              (o: { readonly effect?: { readonly kind?: string } }) =>
                o?.effect?.kind === 'coinFlip',
            )
          ) {
            after = { ...after, flipped: true };
          }
          // CR 705.2 (Squee's Revenge): after a bounded process of calls the last flip is the one "if you win the flip" reads.
          // (Fiery Gambit) The same after flips repeated while they are won.
          if (
            child?.kind === 'repeatWhile' &&
            (child.limit !== undefined || child.condition?.kind === 'coinFlipWon')
          ) {
            after = { ...after, flipped: true };
          }
          // CR 608.2c (Illusionist's Gambit): after a removal from combat, "them" can name the creatures removed.
          if (child?.kind === 'removeFromCombat') after = { ...after, removedAvailable: true };
          // D-194: after a vote, the amount `votesFor` can read the tally of its options.
          if (child?.kind === 'vote' && Array.isArray(child.options)) {
            after = { ...after, voteOptions: child.options, voteChoices: 'words' };
          }
          // CR 101.4: after "each player chooses A or B", `eachPlayerWhoChose` and `perChoice` can read who chose which.
          if (child?.kind === 'eachPlayerChooses' && Array.isArray(child.options)) {
            after = { ...after, choiceOptions: child.options };
          }
          if (child?.kind === 'secretNumbers') after = { ...after, secretNumbers: true };
          // CR 701.38b: after a vote for players or permanents, the votes for each can be read; no option word is named.
          if (child?.kind === 'voteFor') {
            after = {
              ...after,
              voteOptions: [],
              voteChoices: child.choices?.kind === 'objects' ? 'objects' : 'players',
            };
          }
          // D-131: after a sacrifice, a destroy or a draw, "for each ... this way" can be read.
          const produced = thisWayProduced(child).filter((k) => !(after.thisWay ?? []).includes(k));
          if (produced.length > 0)
            after = { ...after, thisWay: [...(after.thisWay ?? []), ...produced] };
        });
      }
      break;
    case 'dealDamage':
      // CR 402.1: "the number of cards in that player's hand" is the whole amount of damage dealt to players, read for each of them (`rules/damage-effects.ts`).
      if (kindOf(e.amount) === 'cardsInHandOfAffected') {
        // Runeflare Trap (CR 402.1, 115.1): "~ deals damage to target player equal to the number of cards in that player's hand": the target is a player slot.
        const toPlayerTarget =
          kindOf(e.to) === 'target' &&
          scope.targets.get(String((e.to as { id?: unknown }).id)) === 'player';
        if (!PLAYER_ONLY.includes(kindOf(e.to)) && !toPlayerTarget) {
          issue(
            out,
            `${path}.amount`,
            'cardsInHandOfAffected is the amount of a dealDamage to players',
          );
        }
      } else if (kindOf(e.amount) === 'permanentsOfAffected') {
        // CR 109.4: the player each count is of is the recipient, so the filter states no controller.
        const amount = e.amount as {
          filter?: { controller?: unknown; zone?: unknown };
          factor?: unknown;
        };
        if (!PLAYER_ONLY.includes(kindOf(e.to))) {
          issue(
            out,
            `${path}.amount`,
            'permanentsOfAffected is the amount of a dealDamage to players',
          );
        }
        if (amount.filter === undefined || amount.filter.controller !== undefined) {
          issue(out, `${path}.amount.filter`, 'needs a filter with no controller');
        }
        if (amount.factor !== undefined && !Number.isInteger(amount.factor)) {
          issue(out, `${path}.amount.factor`, 'factor must be a whole number');
        }
      } else {
        checkAmount(e.amount, `${path}.amount`, scope, out);
      }
      checkDamageRecipient(e.to, `${path}.to`, scope, out);
      if (e.from !== undefined) checkDamageSource(e.from, `${path}.from`, scope, out);
      if (e.randomOpponent !== undefined) {
        if (e.randomOpponent !== true)
          issue(out, `${path}.randomOpponent`, 'randomOpponent must be true when present');
        if (
          kindOf(e.to) !== 'eachOpponent' ||
          e.from !== undefined ||
          e.trampleExcess !== undefined
        ) {
          issue(
            out,
            `${path}.randomOpponent`,
            'randomOpponent picks one of the opponents: it needs to eachOpponent, and no from or trampleExcess',
          );
        }
      }
      if (e.unpreventable !== undefined && e.unpreventable !== true) {
        issue(out, `${path}.unpreventable`, 'unpreventable must be true when present');
      }
      // Fireball (CR 608.2b): divided evenly among the targets still legal as it resolves.
      if (e.dividedEvenly !== undefined) {
        if (e.dividedEvenly !== true)
          issue(out, `${path}.dividedEvenly`, 'dividedEvenly must be true when present');
        if (
          kindOf(e.to) !== 'target' ||
          e.from !== undefined ||
          e.trampleExcess !== undefined ||
          e.randomOpponent !== undefined
        ) {
          issue(
            out,
            `${path}.dividedEvenly`,
            'dividedEvenly divides among the targets of a slot: it needs to target, and no from, trampleExcess or randomOpponent',
          );
        }
      }
      // D-145: "if it has trample, excess damage is dealt to that creature's controller instead": a creature deals the damage to creatures.
      if (e.trampleExcess !== undefined) {
        if (e.trampleExcess !== true)
          issue(out, `${path}.trampleExcess`, 'trampleExcess must be true when present');
        if (e.from === undefined) {
          issue(
            out,
            `${path}.trampleExcess`,
            'trampleExcess is about the creature that deals the damage: it needs from',
          );
        }
        const to = kindOf(e.to);
        if (
          PLAYER_ONLY.includes(to) ||
          to === 'giftRecipient' ||
          to === 'attackedBy' ||
          to === 'triggerDamagedRecipient'
        ) {
          issue(
            out,
            `${path}.trampleExcess`,
            'trampleExcess is about the creatures the damage is dealt to: the recipient names permanents',
          );
        }
      }
      break;
    case 'dealDamageFromEach':
      // CR 120.3 (Sarkhan the Masterless): a group of sources, the object each deals damage to, and a positive whole number.
      if (kindOf(e.sources) !== 'each' && kindOf(e.sources) !== 'target') {
        issue(
          out,
          `${path}.sources`,
          'dealDamageFromEach names its sources as a group (each) or as the targets of a slot (target)',
        );
      } else {
        checkObjectSelector(e.sources, `${path}.sources`, scope, out);
      }
      if (kindOf(e.to) === 'triggerSubject') {
        checkSubjectRef(e.to as ObjectRef, 'permanent', `${path}.to`, scope, out);
      } else if (kindOf(e.to) === 'chosenPlayer') {
        checkPlayerSelector(e.to as PlayerSelector, `${path}.to`, scope, out);
      } else {
        checkObjectSelector(e.to as ObjectSelector, `${path}.to`, scope, out);
      }
      if (e.amount !== 'power' && (!isCount(e.amount) || e.amount < 1)) {
        issue(
          out,
          `${path}.amount`,
          "dealDamageFromEach deals a positive whole number of damage, or 'power'",
        );
      }
      break;
    case 'dealDamageToSelf':
      // CR 120.3 (Lorehold group 1): each object the selector names deals damage to itself equal to its power: a group or a reference, never a choice.
      if (kindOf(e.objects) === 'choose') {
        issue(out, `${path}.objects`, 'dealDamageToSelf names the objects: each or a reference');
      } else {
        checkObjectSelector(e.objects, `${path}.objects`, scope, out);
      }
      break;
    case 'dealDamageToController':
      // CR 120.3 (issue 279): each object the selector names deals the damage to its controller: a group or a reference, never a choice.
      if (kindOf(e.objects) === 'choose') {
        issue(
          out,
          `${path}.objects`,
          'dealDamageToController names the objects: each or a reference',
        );
      } else {
        checkObjectSelector(e.objects, `${path}.objects`, scope, out);
      }
      checkAmount(e.amount, `${path}.amount`, scope, out);
      break;
    case 'exileFromTriggerCards':
      // CR 603.2c (Lorehold group 1): the cards a batch `discarded` trigger saw discarded, one of which is exiled.
      if (scope.triggerCards !== true) {
        issue(
          out,
          path,
          'exileFromTriggerCards needs a trigger about a batch of cards (a batch discarded trigger)',
        );
      }
      break;
    case 'mayPlayCounterCard':
      // CR 122.1 (issue 102, Dauthi Voidwalker): the kind of counter the exiled card has, and whether it is played without paying its mana cost.
      if (typeof e.counter !== 'string' || e.counter === '') {
        issue(out, `${path}.counter`, 'counter names a kind of counter');
      }
      if (e.free !== undefined && e.free !== true) {
        issue(out, `${path}.free`, 'free must be true when present');
      }
      break;
    case 'putOneOfTriggerCards':
      // CR 603.2c (issue 102, Colossal Grave-Reaver): the cards a batch `putIntoGraveyard` trigger saw put into a graveyard, one of which is put onto the battlefield.
      if (scope.triggerCards !== true) {
        issue(
          out,
          path,
          'putOneOfTriggerCards needs a trigger about a batch of cards (a batch putIntoGraveyard trigger)',
        );
      }
      break;
    case 'copyOneOfTriggerCards':
      // CR 603.2c, 707.2 (Twilight Diviner): the permanents a batch `entersBatch` trigger saw enter, one of which is copied.
      if (scope.triggerCards !== true) {
        issue(
          out,
          path,
          'copyOneOfTriggerCards needs a trigger about a batch of permanents (an entersBatch trigger)',
        );
      }
      break;
    case 'copyEachOfTriggerCards':
      // CR 603.2c, 707.2 (Kambal): a copy of each permanent a batch `entersBatch` trigger saw enter.
      if (scope.triggerCards !== true) {
        issue(
          out,
          path,
          'copyEachOfTriggerCards needs a trigger about a batch of permanents (an entersBatch trigger)',
        );
      }
      if (e.tapped !== undefined && e.tapped !== true) {
        issue(out, `${path}.tapped`, 'tapped must be true when present');
      }
      break;
    case 'preventDividedDamage':
    case 'dealDividedDamage':
      // CR 601.2d (D-145): the slot the effect names divides the damage; `checkDinosaursFace` checks that it has a `divide`.
      if (kindOf(e.to) !== 'target') {
        issue(out, `${path}.to`, `${e.kind} acts on the targets of a slot: a target reference`);
      } else {
        checkRef(e.to, 'any', `${path}.to`, scope, out);
      }
      break;
    case 'mill':
      // CR 701.17: each player the selector names mills the amount.
      checkPlayerSelector(e.player, `${path}.player`, scope, out);
      // CR 402.1 (Folio of Fancies): each milling player's own hand, the whole count of a mill of several players.
      if (kindOf(e.count) === 'cardsInHandOfAffected') {
        if (kindOf(e.player) !== 'eachPlayer' && kindOf(e.player) !== 'eachOpponent') {
          issue(
            out,
            `${path}.count`,
            'cardsInHandOfAffected is the count of a mill of each player',
          );
        }
      } else {
        checkAmount(e.count, `${path}.count`, { ...scope, millAffected: e.player }, out);
      }
      break;
    case 'manifest':
      // CR 701.40a (D-309): each player the selector names manifests the top card of a library, theirs or `fromLibraryOf`'s.
      checkPlayerSelector(e.player, `${path}.player`, scope, out);
      if (e.fromLibraryOf !== undefined) {
        checkPlayerSelector(e.fromLibraryOf, `${path}.fromLibraryOf`, scope, out);
      }
      if (e.cloak === true && e.fromLibraryOf !== undefined) {
        issue(
          out,
          `${path}.cloak`,
          "cloak takes the top card of the cloaking player's own library",
        );
      }
      break;
    case 'turnFaceUp':
      // CR 701.40g, 708.8: the permanents turned face up: a selector, or the permanent a trigger is about ("turn that creature face up").
      if (kindOf(e.objects) === 'choose') {
        checkChooseTurnUp(e.objects as ChooseSelector, `${path}.objects`, out);
      } else {
        checkAffectedObjects(e.objects as ObjectSelector, `${path}.objects`, scope, out);
      }
      break;
    case 'balance':
      // CR 101.4, 701.21a, 701.9 (Magus of the Balance): every player keeps the smallest number of lands, cards in hand or creatures.
      if (!isOneOf(e.what, ['lands', 'hand', 'creatures'])) {
        issue(out, `${path}.what`, "balance is about 'lands', 'hand' or 'creatures'");
      }
      break;
    case 'chooseParty':
      // CR 700.8d, 701.21a (Stick Together): each player the selector names chooses a party among the creatures they control and sacrifices the rest.
      checkPlayerSelector(e.players, `${path}.players`, scope, out);
      break;
    case 'keepOrSacrifice':
      // CR 608.2d, 701.21a (Slaughter the Strong): each player the selector names keeps a set of their own permanents with total power at most the limit, and sacrifices the rest.
      checkPlayerSelector(e.players, `${path}.players`, scope, out);
      checkFilter(e.filter, `${path}.filter`, out);
      if (e.filter?.controller !== undefined) {
        issue(
          out,
          `${path}.filter.controller`,
          'each player chooses among the permanents they control: leave controller out',
        );
      }
      if (e.filter?.zone !== undefined && e.filter.zone !== 'battlefield') {
        issue(out, `${path}.filter.zone`, 'only permanents on the battlefield can be sacrificed');
      }
      if (
        [e.totalPowerAtMost, e.keepAtMost, e.keepExactly].filter((n) => n !== undefined).length !==
        1
      ) {
        issue(out, path, 'name exactly one of totalPowerAtMost, keepAtMost and keepExactly');
      }
      for (const key of ['totalPowerAtMost', 'keepAtMost', 'keepExactly'] as const) {
        const limit = e[key];
        if (limit !== undefined && (!Number.isInteger(limit) || limit < 0)) {
          issue(out, `${path}.${key}`, `${key} must be a whole number, 0 or more`);
        }
      }
      break;
    case 'sacrifice':
      checkSacrificeSelector(e.objects, `${path}.objects`, scope, out);
      if (e.player !== undefined) {
        checkPlayerSelector(e.player, `${path}.player`, scope, out);
        // CR 701.21a: another player sacrifices a permanent of their choice, never a named one.
        if (kindOf(e.objects) !== 'choose') {
          issue(
            out,
            `${path}.player`,
            'another player can sacrifice only permanents they choose: use a choose selector',
          );
        }
      }
      if (e.exploit !== undefined) {
        // CR 702.110b: the sacrifice of the engine's own Exploit ability; a card writes the keyword.
        issue(
          out,
          `${path}.exploit`,
          "exploit is the sacrifice of the engine's Exploit ability (CR 702.110a); a card writes the keyword",
        );
      }
      if (e.byController !== undefined) {
        // D-196: "its controller sacrifices it": a named permanent, sacrificed by whoever controls it; no player and no choice.
        if (e.byController !== true)
          issue(out, `${path}.byController`, 'byController must be true when present');
        if (kindOf(e.objects) === 'choose' || e.player !== undefined) {
          issue(
            out,
            `${path}.byController`,
            'byController is for named permanents, with no player and no choose selector',
          );
        }
      }
      break;
    case 'createCopies': {
      // D-213: a group of permanents named by an `each` selector, and the abilities the copies have besides their own.
      // D-639 (CR 601.2c, 608.2c): "Choose any number of target creatures you control. For each of them, create a token that's a copy of that creature": the permanents a target slot named.
      // CR 608.2d (Battle for Bretagard): "Choose any number of artifact tokens ... you control with different names. For each of them, create a token that's a copy of it": the permanents an
      // earlier `chooseObjects` of the sequence chose.
      if (
        kindOf(e.objects) !== 'each' &&
        kindOf(e.objects) !== 'target' &&
        kindOf(e.objects) !== 'chosen' &&
        !(e.attackingOtherOpponents === true && kindOf(e.objects) === 'this')
      ) {
        issue(
          out,
          `${path}.objects`,
          'createCopies copies each permanent a group, a target or an earlier choice names',
        );
      } else {
        checkObjectSelector(e.objects, `${path}.objects`, scope, out);
      }
      if (e.tapped !== undefined && e.tapped !== true) {
        issue(out, `${path}.tapped`, 'tapped must be true when present');
      }
      if (
        e.eachUnderOriginalController !== undefined &&
        (e.eachUnderOriginalController !== true || e.attackingOtherOpponents === true)
      ) {
        issue(
          out,
          `${path}.eachUnderOriginalController`,
          'eachUnderOriginalController is true, and not with attackingOtherOpponents',
        );
      }
      if (
        e.removeSupertypes !== undefined &&
        (!Array.isArray(e.removeSupertypes) || e.removeSupertypes.length === 0)
      ) {
        issue(out, `${path}.removeSupertypes`, 'removeSupertypes must be a non-empty list');
      }
      if (e.attackingOtherOpponents !== undefined) {
        if (
          e.attackingOtherOpponents !== true ||
          e.tapped !== true ||
          kindOf(e.objects) !== 'this'
        ) {
          issue(
            out,
            `${path}.attackingOtherOpponents`,
            'attackingOtherOpponents is true, with tapped, and copies this permanent',
          );
        }
      }
      if (e.blockingOriginals !== undefined) {
        // CR 506.3e (Mirror Match): each token blocks the permanent of the group it copies.
        if (
          e.blockingOriginals !== true ||
          kindOf(e.objects) !== 'each' ||
          e.eachUnderOriginalController === true ||
          e.attackingOtherOpponents === true
        ) {
          issue(
            out,
            `${path}.blockingOriginals`,
            'blockingOriginals is true, copies an each group, and not with eachUnderOriginalController or attackingOtherOpponents',
          );
        }
      }
      if (e.abilities !== undefined) {
        if (!Array.isArray(e.abilities))
          issue(out, `${path}.abilities`, 'abilities must be a list');
        else
          e.abilities.forEach((a, i) => {
            scope.checkAbility(a, `${path}.abilities[${i}]`, out);
          });
      }
      break;
    }
    case 'createToken':
      checkTokenSpec(e.token, `${path}.token`, scope, out);
      // The Curse of Fenric (CR 608.2c): "for each creature destroyed this way, its controller creates a token": the whole amount, read for each player `controller` names.
      if (
        kindOf(e.count) === 'thisWay' &&
        (e.count as { what?: unknown }).what === 'destroyedCreaturesOfAffected'
      ) {
        if (e.controller === undefined) {
          issue(out, `${path}.count`, 'destroyedCreaturesOfAffected needs the players who create');
        } else if (!(scope.thisWay ?? []).includes('destroyedCreaturesOfAffected')) {
          issue(
            out,
            `${path}.count`,
            'destroyedCreaturesOfAffected needs a destroy effect before it',
          );
        }
      } else {
        checkAmount(e.count, `${path}.count`, scope, out);
      }
      // CR 111.2: the player who creates a token owns it and controls it.
      if (e.controller !== undefined) {
        checkPlayerSelector(e.controller, `${path}.controller`, scope, out);
      }
      // D-131: "tapped" is a flag.
      if (e.tapped !== undefined && e.tapped !== true) {
        issue(out, `${path}.tapped`, 'tapped must be true when present');
      }
      // CR 701.16a (issue 128): the keyword action "investigate" makes a Clue.
      if (
        e.investigate !== undefined &&
        (e.investigate !== true || e.token?.kind !== 'preset' || e.token.preset !== 'Clue')
      ) {
        issue(out, `${path}.investigate`, 'investigate is true on the preset Clue token');
      }
      // D-648 (CR 508.4): "that's attacking that opponent": the player the tokens attack.
      if (e.attacking !== undefined) {
        // CR 508.4: with `controllerChooses` the first player an attack batch attacked is only where the token enters; its controller then chooses what it attacks, so a batch that
        // attacked several players is fine there.
        checkPlayerSelector(
          e.attacking.at,
          `${path}.attacking.at`,
          e.attacking.controllerChooses === true && scope.triggerAttacked === true
            ? { ...scope, triggerAttackedSingle: true }
            : scope,
          out,
        );
      }
      // CR 303.4f, 303.4g, 701.3 (issue 89): an Aura token is created attached to a target of the ability (its host is named by the effect, never chosen), and only an Aura token is.
      checkAuraTokenAttachment(e, path, scope, out);
      // CR 303.4f, 303.4g (Three Dog, Galaxy News DJ): "for each other attacking creature you control, create a token that's a copy of that Aura attached to that creature".
      if (e.attachToEach !== undefined) {
        checkObjectSelector(e.attachToEach, `${path}.attachToEach`, scope, out);
        if (
          e.token?.kind !== 'copyOf' ||
          e.attachTo !== undefined ||
          e.attacking !== undefined ||
          e.forEachOpponent !== undefined ||
          e.controller !== undefined ||
          e.tapped !== undefined
        ) {
          issue(
            out,
            `${path}.attachToEach`,
            'a token made for each permanent is a copy of an Aura, created attached to it, with no attachTo, attacking, forEachOpponent, controller or tapped',
          );
        }
      }
      // Arcane Artisan (CR 607.2a): "exile all tokens created with it": the tokens are remembered by the permanent whose ability creates them.
      if (e.linked !== undefined) {
        if (e.linked !== true) issue(out, `${path}.linked`, 'linked must be true when present');
        if (scope.owner !== 'ability') {
          issue(
            out,
            `${path}.linked`,
            'tokens created with this permanent: an ability of a permanent',
          );
        }
      }
      // Ugin, the Ineffable (CR 603.7, 603.7c): "When that token leaves the battlefield, put the exiled card into your hand": the cards an earlier effect of the sequence exiled
      // (`moved`, the scope's `ownTopExiled`), the tokens the controller's own.
      if (e.exiledToHandWhenLeaves !== undefined) {
        if (e.exiledToHandWhenLeaves !== true) {
          issue(out, `${path}.exiledToHandWhenLeaves`, 'exiledToHandWhenLeaves must be true');
        }
        if (scope.ownTopExiled !== true) {
          issue(
            out,
            `${path}.exiledToHandWhenLeaves`,
            'the exiled card is put into the hand only right after an exileTop of the controller’s own library in the same sequence',
          );
        }
        if (e.controller !== undefined || e.forEachOpponent !== undefined) {
          issue(
            out,
            `${path}.exiledToHandWhenLeaves`,
            'the tokens whose leaving returns the exiled card are the controller’s own',
          );
        }
      }
      // D-652 (CR 508.1d, 101.4): "for each opponent, create ... tokens that attack that opponent this turn if able": the controller of the effect makes them for each opponent;
      // the tokens are plain (keywords only), so nothing is asked as they enter and each opponent's tokens are known.
      if (e.forEachOpponent !== undefined) {
        const each = e.forEachOpponent as { mustAttack?: unknown; attacking?: unknown };
        if ((each?.mustAttack === true) === (each?.attacking === true)) {
          issue(
            out,
            `${path}.forEachOpponent`,
            'forEachOpponent is { mustAttack: true } or { attacking: true }',
          );
        }
        if (each?.attacking === true && e.attacking !== undefined) {
          issue(out, `${path}.attacking`, 'the tokens made for each opponent attack that opponent');
        }
        if (e.controller !== undefined) {
          issue(
            out,
            `${path}.controller`,
            'the tokens made for each opponent are the controller’s own',
          );
        }
        if (
          e.token?.kind !== 'custom' ||
          !(e.token.definition?.abilities ?? []).every((a) => a?.kind === 'keyword')
        ) {
          issue(
            out,
            `${path}.token`,
            'tokens made for each opponent are a custom token with keyword abilities only',
          );
        }
      }
      break;
    case 'counterUnlessPays':
      // CR 702.21a, 701.6: "counter that spell or ability" of a trigger about a spell or ability,
      // or "counter target spell unless its controller pays": a target slot of the spell or ability.
      if (kindOf(e.objects) === 'target') {
        checkRef(e.objects as ObjectRef, 'object', `${path}.objects`, scope, out);
      } else if (kindOf(e.objects) === 'triggerSubject') {
        checkSubjectRef(e.objects as ObjectRef, 'stack', `${path}.objects`, scope, out);
      } else {
        issue(
          out,
          `${path}.objects`,
          'counterUnlessPays names a target spell or ability, or the triggering one (triggerSubject)',
        );
      }
      // Spell Shrivel (CR 701.6a, 614.1a): the spell that is not paid for is exiled; a target spell only.
      if (
        e.exileInstead !== undefined &&
        (e.exileInstead !== true || kindOf(e.objects) !== 'target')
      ) {
        issue(out, `${path}.exileInstead`, 'exileInstead is true, and of a target spell');
      }
      if (e.genericAmount !== undefined) {
        // Galadriel group 3 (CR 118.12a): "unless its controller pays mana equal to ...": the whole cost is that much generic mana, of a target spell.
        if (kindOf(e.objects) !== 'target') {
          issue(out, `${path}.genericAmount`, 'a generic amount to pay is for a target spell');
        }
        // Spell Stutter: the cost is empty, or one mana cost of generic numbers only ("{2} plus an additional {1} for each Faerie you control"); both are one generic payment.
        const fixed = Array.isArray(e.cost) ? (e.cost as readonly Cost[]) : [];
        if (
          !Array.isArray(e.cost) ||
          fixed.length > 1 ||
          fixed.some((c) => c.kind !== 'mana' || c.symbols.some((sym) => !/^\d+$/.test(sym)))
        ) {
          issue(
            out,
            `${path}.cost`,
            'the cost is empty, or one generic mana cost, when the amount to pay is generic',
          );
        }
        checkAmount(e.genericAmount, `${path}.genericAmount`, scope, out);
      } else {
        checkCosts(e.cost, `${path}.cost`, out);
      }
      break;
    case 'repeatWhile': {
      // CR 608.2c (Grist, the Hunger Tide): the effects, then `then` and the effects again while the test holds. The last effect is a mill, so each pass takes cards out of a
      // library and the repeat ends; the test reads the cards that mill moved.
      if (!Array.isArray(e.effects) || e.effects.length === 0) {
        issue(out, `${path}.effects`, 'a repeated process needs at least one effect');
        break;
      }
      // CR 701.30d (Hoarder's Greed): or a process that draws cards and ends in a clash, repeated while the controller wins it; each pass draws, so the repeat ends when a library does.
      const clashes =
        e.effects[e.effects.length - 1]?.kind === 'clash' &&
        e.effects.some((child) => child?.kind === 'draw');
      // CR 608.2c, 608.2d (Insatiable Frugivore): or a process that ends with "you may exile three cards from your graveyard", repeated while the player did: each pass takes a fixed number of
      // cards out of the graveyard, and what comes before it (a token, life, cards drawn) puts none into it, so the repeat ends when the graveyard has too few cards (the offer is not made).
      const last = e.effects[e.effects.length - 1];
      // CR 705.2 (Okaun, Eye of Chaos): or "flip a coin until you lose a flip": the flip (a choice of one `coinFlip` for each call) repeated while it is won. It ends when a flip is lost, which
      // happens with probability 1 (each flip is a fair coin of the seeded generator) and is the same on every replay of the same seed.
      const flipsUntilLose =
        e.effects.length === 1 &&
        e.condition?.kind === 'coinFlipWon' &&
        last?.kind === 'chooseOne' &&
        Array.isArray(last.options) &&
        last.options.length > 0 &&
        last.options.every(
          (o: { readonly effect?: { readonly kind?: string } }) => o?.effect?.kind === 'coinFlip',
        );
      const exileOffer =
        last?.kind === 'may' &&
        last.effect?.kind === 'moveToZone' &&
        last.effect.to === 'exile' &&
        last.effect.objects?.kind === 'choose' &&
        last.effect.objects.filter?.zone === 'graveyard' &&
        last.effect.objects.filter.controller === 'you' &&
        last.effect.objects.anyNumber === undefined &&
        last.effect.objects.optional === undefined &&
        typeof last.effect.objects.count === 'number' &&
        last.effect.objects.count >= 1 &&
        e.effects.slice(0, -1).every((child) => REPEATABLE_BEFORE_OFFER.includes(child?.kind));
      // Cultivator Colossus (CR 608.2c): or one "you may put a land card from your hand onto the battlefield", repeated while the player did: each pass takes a land card out of the hand.
      const offered = last?.kind === 'may' ? last.effect : last;
      const landOffer =
        e.effects.length === 1 &&
        offered?.kind === 'moveToZone' &&
        offered.to === 'battlefield' &&
        offered.objects?.kind === 'choose' &&
        offered.objects.filter?.zone === 'hand' &&
        offered.objects.filter.controller === 'you' &&
        offered.objects.filter.types?.join() === 'land' &&
        offered.objects.anyNumber === undefined &&
        offered.objects.count === undefined &&
        (last?.kind === 'may' || offered.objects.optional === true);
      // CR 705.2 (Yusri, Squee's Revenge): or a bounded process of coin flips, run at most `limit` times, stopping earlier when the flip is lost if the test says so.
      const boundedFlips =
        e.limit !== undefined &&
        e.effects.length === 1 &&
        // "Flip five coins" (Ral Zarek): a flip with no call, which is not won or lost.
        ((last?.kind === 'coinFlip' && last.call === undefined && e.condition === undefined) ||
          (last?.kind === 'chooseOne' &&
            Array.isArray(last.options) &&
            last.options.length > 0 &&
            last.options.every(
              (o: { readonly effect?: { readonly kind?: string } }) =>
                o?.effect?.kind === 'coinFlip',
            ) &&
            (e.condition === undefined || e.condition.kind === 'coinFlipWon')));
      if (
        e.mayStop !== undefined &&
        (e.mayStop !== true || !flipsUntilLose || e.limit !== undefined)
      ) {
        issue(
          out,
          `${path}.mayStop`,
          'mayStop is true, only on coin flips repeated while they are won, with no limit',
        );
      }
      if (e.limit !== undefined) {
        checkAmount(e.limit, `${path}.limit`, scope, out);
        if (!boundedFlips) {
          issue(
            out,
            `${path}.limit`,
            'a limit bounds a process of coin flips (a chooseOne of coinFlip)',
          );
        }
      } else if (e.condition === undefined) {
        issue(out, `${path}.condition`, 'a repeated process without a limit needs a test');
      }
      if (
        last?.kind !== 'mill' &&
        !clashes &&
        !exileOffer &&
        !landOffer &&
        !flipsUntilLose &&
        !boundedFlips
      ) {
        issue(
          out,
          `${path}.effects`,
          'the repeated process ends with a mill (each pass takes cards out of a library, so the repeat ends), or draws cards and ends with a clash',
        );
      }
      checkEffect({ kind: 'sequence', effects: e.effects }, `${path}.effects`, scope, out);
      const after = {
        ...scope,
        movedAvailable: true,
        ...(clashes ? { clashed: true } : {}),
        ...(flipsUntilLose || boundedFlips ? { flipped: true } : {}),
        ...(exileOffer || landOffer ? { mayAvailable: true } : {}),
      };
      if (e.condition !== undefined) {
        checkEffectCondition(e.condition, `${path}.condition`, after, out);
      }
      if (boundedFlips) {
        // The bound and the test were checked above.
      } else if (exileOffer || landOffer) {
        if (e.condition?.kind !== 'didPrevious') {
          issue(
            out,
            `${path}.condition`,
            'the test of a repeated offer reads whether the offer was taken (didPrevious)',
          );
        }
      } else if (flipsUntilLose) {
        // The test was checked with the flip in `flipsUntilLose`: nothing more to read.
      } else if (clashes) {
        if (e.condition?.kind !== 'clashWon') {
          issue(
            out,
            `${path}.condition`,
            'the test of a repeated clash reads who won it (clashWon)',
          );
        }
      } else if (
        e.condition?.kind !== 'movedShareColorNonland' &&
        (e.condition?.kind !== 'objectMatches' || kindOf(e.condition.of) !== 'moved')
      ) {
        issue(
          out,
          `${path}.condition`,
          'the test of a repeated process reads the cards the mill moved (objectMatches of moved)',
        );
      }
      if (e.beforeAgain !== undefined) {
        if (!Array.isArray(e.beforeAgain) || e.beforeAgain.length === 0) {
          issue(
            out,
            `${path}.beforeAgain`,
            'beforeAgain is a list of at least one effect when present',
          );
        } else {
          checkEffect(
            { kind: 'sequence', effects: e.beforeAgain },
            `${path}.beforeAgain`,
            after,
            out,
          );
        }
      }
      break;
    }
    case 'playersMay': {
      // D-210 (CR 608.2d): each player named is asked whether to do the effect; the effect and what is done otherwise are ordinary effects.
      checkPlayerSelector(e.players, `${path}.players`, scope, out);
      if (e.runsAs !== undefined && e.runsAs !== 'chooser') {
        issue(out, `${path}.runsAs`, "runsAs is 'chooser' when present");
      }
      checkEffect(e.effect, `${path}.effect`, scope, out);
      if (e.otherwise !== undefined) {
        checkEffect(e.otherwise, `${path}.otherwise`, { ...scope, declinedPlayer: true }, out);
      }
      break;
    }
    case 'repeatable':
      // CR 118.12a, 608.2c (Crooked Scales): the process that an `unlessPays` with `repeat` runs again.
      checkEffect(e.effect, `${path}.effect`, { ...scope, repeatable: true }, out);
      break;
    case 'repeatProcess':
      if (scope.repeatable !== true)
        issue(out, path, 'repeatProcess is only inside a repeatable process');
      break;
    case 'unlessPays':
      // CR 118.12a: "[do something] unless [a player] pays [cost]".
      if (e.repeat !== undefined && (e.repeat !== true || scope.repeatable !== true)) {
        issue(out, `${path}.repeat`, 'repeat is true, and only inside a repeatable process');
      }
      checkPlayerSelector(e.player, `${path}.player`, scope, out);
      checkCosts(e.cost, `${path}.cost`, out, true);
      if (e.orCosts !== undefined) {
        // Indulgent Tormentor (CR 118.12a): the other costs the payer may pay; each is a whole cost, none the sacrifice of a target.
        if (!Array.isArray(e.orCosts) || e.orCosts.length === 0 || e.xIsHandSize !== undefined) {
          issue(
            out,
            `${path}.orCosts`,
            'orCosts is a non-empty list of costs, and not with xIsHandSize',
          );
        } else {
          e.orCosts.forEach((alt, i) => {
            checkCosts(alt, `${path}.orCosts[${i}]`, out, true);
            if (
              Array.isArray(alt) &&
              alt.some((c) => c?.kind === 'sacrifice' && kindOf(c.what) === 'target')
            ) {
              issue(
                out,
                `${path}.orCosts[${i}]`,
                'an alternative cost does not sacrifice a target',
              );
            }
          });
        }
      }
      // Archfiend of Spite (CR 608.2c): "that many permanents" reads the damage of the trigger, which the trigger of this ability must have.
      e.cost.forEach((c, i) => {
        if (c?.kind === 'sacrifice' && c.countAmount !== undefined) {
          checkAmount(c.countAmount, `${path}.cost[${i}].countAmount`, scope, out);
        }
      });
      // Enchanter's Bane (CR 701.21a): a sacrifice of a target names a target of this ability, and is the only cost.
      e.cost.forEach((c, i) => {
        if (c?.kind === 'sacrifice' && kindOf(c.what) === 'target') {
          checkTargetRef(
            (c.what as { id: string }).id,
            'object',
            `${path}.cost[${i}].what`,
            scope,
            out,
          );
          if (e.cost.length !== 1) {
            issue(out, `${path}.cost`, 'a sacrifice of a target is the whole cost');
          }
        }
      });
      checkEffect(e.effect, `${path}.effect`, scope, out);
      if (e.optional !== undefined && e.optional !== true) {
        issue(out, `${path}.optional`, 'optional must be true when present');
      }
      if (e.xIsCount !== undefined) {
        // Overencumbered (CR 107.3, 118.12a): "pay {1} for each artifact they control": {X} is a count of the battlefield for the player asked.
        checkFilter(e.xIsCount, `${path}.xIsCount`, out);
        if (
          e.xIsHandSize !== undefined ||
          e.orCosts !== undefined ||
          filterSome(
            e.xIsCount,
            (f) =>
              f.zone !== undefined ||
              f.stackKind !== undefined ||
              f.owner !== undefined ||
              readsCombatOrSource(f) ||
              f.controller === 'triggerPlayer' ||
              f.controller === 'defendingPlayer',
          )
        ) {
          issue(
            out,
            `${path}.xIsCount`,
            'xIsCount counts permanents (no zone, owner, stackKind, combat or trigger player) and is not with xIsHandSize or orCosts',
          );
        }
      }
      if (e.xAmount !== undefined) {
        // Esper Sentinel (CR 107.3, 118.12a): "pay {X}, where X is this creature's power": the amount is worked out as the instruction resolves.
        checkAmount(e.xAmount, `${path}.xAmount`, scope, out);
        if (e.xIsHandSize !== undefined || e.xIsCount !== undefined || e.orCosts !== undefined) {
          issue(out, `${path}.xAmount`, 'xAmount is not with xIsHandSize, xIsCount or orCosts');
        }
      }
      if (e.xIsHandSize !== undefined || e.xIsCount !== undefined || e.xAmount !== undefined) {
        if (e.xIsHandSize !== undefined && e.xIsHandSize !== true)
          issue(out, `${path}.xIsHandSize`, 'xIsHandSize is true when present');
        if (!e.cost.every((c) => c.kind === 'mana' && c.symbols.every((s) => s === 'X'))) {
          issue(
            out,
            `${path}.cost`,
            'a cost with the {X} of a hand size or a count is a mana cost of {X} symbols only',
          );
        }
      }
      break;
    case 'grantPlayerHexproof': {
      // CR 702.11b (Hylda group 3): players named by a selector ("you", "each opponent", a target player), until end of turn.
      checkPlayerSelector(e.player, `${path}.player`, scope, out);
      if (e.duration !== 'untilEndOfTurn') {
        issue(out, `${path}.duration`, 'a player has hexproof until end of turn only');
      }
      // CR 702.11d (Veil of Summer): hexproof from colors, at least one.
      if (e.from !== undefined) {
        if (!Array.isArray(e.from) || e.from.length === 0) {
          issue(out, `${path}.from`, 'hexproof from needs at least one color');
        } else {
          checkEnumList(out, `${path}.from`, e.from, COLORS, 'color');
        }
      }
      break;
    }
    case 'grantCastAsThoughFlash': {
      // CR 601.3b: players named by a selector, until end of turn.
      checkPlayerSelector(e.player, `${path}.player`, scope, out);
      if (e.duration !== 'untilEndOfTurn' && e.duration !== 'untilYourNextTurn') {
        issue(
          out,
          `${path}.duration`,
          'the permission to cast as though with flash lasts until end of turn or until your next turn',
        );
      }
      if (e.spells !== undefined) checkFilter(e.spells, `${path}.spells`, out);
      break;
    }
    case 'grantInstantSpeedLoyalty': {
      // CR 606.3: players named by a selector, a group of permanents read for each of them, until end of turn.
      checkPlayerSelector(e.player, `${path}.player`, scope, out);
      checkFilter(e.planeswalkers, `${path}.planeswalkers`, out);
      if (e.duration !== 'untilEndOfTurn') {
        issue(
          out,
          `${path}.duration`,
          'the permission to activate loyalty abilities at instant speed lasts until end of turn',
        );
      }
      break;
    }
    case 'grantPlayFromLibraryTop': {
      // CR 305.1, 601.3, 118.9, 611.2a: players named by a selector, the life-for-mana cast only, until end of turn.
      checkPlayerSelector(e.player, `${path}.player`, scope, out);
      if (e.lifeForMana !== true) {
        issue(
          out,
          `${path}.lifeForMana`,
          'only the cast for life equal to the mana value is built',
        );
      }
      if (e.duration !== 'untilEndOfTurn') {
        issue(
          out,
          `${path}.duration`,
          'the permission to play the top card of the library lasts until end of turn',
        );
      }
      break;
    }
    case 'grantEntersWithCounters': {
      // CR 614.1c, 614.12: a group of permanents, one kind of counter, a whole number of them from 1, for a duration.
      checkFilter(e.what, `${path}.what`, out);
      if (!Number.isInteger(e.count) || e.count < 1) {
        issue(out, `${path}.count`, 'the permanents enter with a whole number of counters from 1');
      }
      if (e.duration !== 'untilEndOfTurn' && e.duration !== 'untilYourNextTurn') {
        issue(
          out,
          `${path}.duration`,
          'the effect lasts until end of turn or until your next turn',
        );
      }
      break;
    }
    case 'grantPlayerManaAbility': {
      // CR 118.3, 605.1a: a life cost of a whole number from 1, one mana of a color or {C}, until end of turn.
      checkPlayerSelector(e.player, `${path}.player`, scope, out);
      if (!Number.isInteger(e.life) || e.life < 1) {
        issue(out, `${path}.life`, 'the life paid for the mana is a whole number from 1');
      }
      if (!['W', 'U', 'B', 'R', 'G', 'C'].includes(e.mana)) {
        issue(out, `${path}.mana`, 'the mana is W, U, B, R, G or C');
      }
      if (e.duration !== 'untilEndOfTurn') {
        issue(out, `${path}.duration`, 'the mana ability of a player lasts until end of turn');
      }
      break;
    }
    case 'grantPlayerProtectionFromChosenPlayer':
    case 'grantPlayerProtectionFromChosenColor':
      checkPlayerSelector(e.player, `${path}.player`, scope, out);
      if (e.duration !== 'untilEndOfTurn') {
        issue(out, `${path}.duration`, 'this player protection lasts until end of turn');
      }
      break;
    case 'grantProtectionFromPlayer':
      // CR 702.16k, 611.2c: who gets it, the permanents it reaches (optional) and the player it is from.
      if (e.player !== undefined) checkPlayerSelector(e.player, `${path}.player`, scope, out);
      checkPlayerSelector(e.from, `${path}.from`, scope, out);
      if (e.objects !== undefined) checkObjectSelector(e.objects, `${path}.objects`, scope, out);
      if (e.player === undefined && e.objects === undefined) {
        issue(out, path, 'this protection names the players or the permanents that get it');
      }
      if (e.duration !== 'untilEndOfTurn' && e.duration !== 'untilYourNextTurn') {
        issue(
          out,
          `${path}.duration`,
          'this protection lasts until end of turn or until the next turn of its controller',
        );
      }
      break;
    case 'grantPlayerProtectionEverything':
    case 'preventPlayerLifeTotalChange':
      checkPlayerSelector(e.player, `${path}.player`, scope, out);
      // The life-total lock also lasts until end of turn (Flare of Fortitude); the protection only until the next turn.
      if (
        e.duration !== 'untilNextTurn' &&
        !(e.kind === 'preventPlayerLifeTotalChange' && e.duration === 'untilEndOfTurn')
      ) {
        issue(
          out,
          `${path}.duration`,
          e.kind === 'preventPlayerLifeTotalChange'
            ? "this player effect lasts until end of turn or until the named player's next turn"
            : "this player effect lasts until the named player's next turn",
        );
      }
      break;
    case 'playerCantLose': {
      // CR 101.2 (Everybody Lives!): players named by a selector, one or more of life, game and win, until end of turn.
      checkPlayerSelector(e.player, `${path}.player`, scope, out);
      if (e.duration !== 'untilEndOfTurn') {
        issue(out, `${path}.duration`, 'a player is restricted until end of turn only');
      }
      if (!Array.isArray(e.what) || e.what.length === 0) {
        issue(out, `${path}.what`, 'needs at least one of life, game and win');
      } else {
        checkEnumList(out, `${path}.what`, e.what, ['life', 'game', 'win'], 'restriction');
      }
      break;
    }
    case 'playerKeepsUnspentMana':
      // CR 500.5, 106.4: players named by a selector keep mana of the colors named until end of turn.
      checkPlayerSelector(e.player, `${path}.player`, scope, out);
      if (e.duration !== 'untilEndOfTurn') {
        issue(out, `${path}.duration`, 'this player effect lasts until end of turn');
      }
      if (!Array.isArray(e.colors) || e.colors.length === 0) {
        issue(out, `${path}.colors`, 'needs at least one color');
      } else {
        checkEnumList(out, `${path}.colors`, e.colors, ['W', 'U', 'B', 'R', 'G', 'C'], 'color');
      }
      break;
    case 'playerDamageLifeFloor':
      // CR 614.1a, 120.3a: players named by a selector, until end of turn.
      checkPlayerSelector(e.player, `${path}.player`, scope, out);
      if (e.duration !== 'untilEndOfTurn') {
        issue(out, `${path}.duration`, 'this player effect lasts until end of turn');
      }
      break;
    case 'playerCantGainLife':
      // CR 119.7: the players named can't gain life for the rest of the turn.
      checkPlayerSelector(e.player, `${path}.player`, scope, out);
      if (e.duration !== 'untilEndOfTurn') {
        issue(out, `${path}.duration`, 'this player effect lasts until end of turn');
      }
      break;
    case 'playerCantCastSpells':
      // CR 101.2, 601.2: the players named can't cast spells for the rest of the turn.
      checkPlayerSelector(e.player, `${path}.player`, scope, out);
      if (
        e.duration !== 'untilEndOfTurn' &&
        e.duration !== 'untilYourNextTurn' &&
        e.duration !== 'untilEndOfYourNextTurn'
      ) {
        issue(
          out,
          `${path}.duration`,
          "this player effect lasts until end of turn, until the controller's next turn or through the end of it",
        );
      }
      // CR 101.2 (Single Combat, Ranger-Captain of Eos): the card types of the spells that can't be cast, or of those that still can, one or more.
      for (const key of ['spellTypes', 'notOfTypes'] as const) {
        const list = e[key];
        if (list === undefined) continue;
        if (!Array.isArray(list) || list.length === 0) {
          issue(out, `${path}.${key}`, `${key} is a list of one or more card types`);
        } else {
          for (const [i, t] of list.entries()) {
            if (!CARD_TYPES.includes(t)) {
              issue(out, `${path}.${key}[${i}]`, `unknown card type ${String(t)}`);
            }
          }
        }
      }
      if (
        e.fromOutsideOwnHand !== undefined &&
        (e.fromOutsideOwnHand !== true || e.spellTypes !== undefined || e.notOfTypes !== undefined)
      ) {
        issue(out, `${path}.fromOutsideOwnHand`, 'fromOutsideOwnHand is true, with no card types');
      }
      if (e.spellTypes !== undefined && e.notOfTypes !== undefined) {
        issue(out, `${path}.notOfTypes`, 'spellTypes and notOfTypes are not written together');
      }
      break;
    case 'requireObjectsAttackSource':
      // CR 508.1d: each creature named attacks the permanent with the ability during its controller's next turn.
      checkObjectSelector(e.objects, `${path}.objects`, scope, out);
      if (e.duration !== 'untilEndOfTheirNextTurn') {
        issue(out, `${path}.duration`, "this lasts through the end of its controller's next turn");
      }
      break;
    case 'requireObjectsAttackPlayer':
      // CR 508.1d, 611.2a: each creature named attacks the player named in every combat through the end of the next turn of the controller of the effect.
      checkObjectSelector(e.objects, `${path}.objects`, scope, out);
      checkPlayerSelector(e.player, `${path}.player`, scope, out);
      if (e.duration !== 'untilEndOfYourNextTurn' && e.duration !== 'untilEndOfTurn') {
        issue(
          out,
          `${path}.duration`,
          'this lasts through the end of your next turn or through the end of this turn',
        );
      }
      break;
    case 'requireAttackSource':
      // CR 508.1d: creatures of the named player (a target player, an opponent) attack the permanent with the ability, during that player's next turn.
      checkPlayerSelector(e.player, `${path}.player`, scope, out);
      if (e.duration !== 'untilEndOfTheirNextTurn') {
        issue(out, `${path}.duration`, "this lasts through the end of the player's next turn");
      }
      if (e.anything !== undefined && e.anything !== true) {
        issue(out, `${path}.anything`, 'anything is true when present');
      }
      break;
    case 'gainControl': {
      // CR 613.1b (D-189): a layer 2 effect for the named permanents: a target, a group (`each`) or the permanent that caused the trigger.
      const named = kindOf(e.objects);
      if (named === 'triggerSubject')
        checkSubjectRef(e.objects as ObjectRef, 'permanent', `${path}.objects`, scope, out);
      else if (named === 'target' || named === 'chosen')
        checkObjectSelector(e.objects, `${path}.objects`, scope, out);
      else if (named === 'attached') {
        // CR 613.1b, 611.2c, 301.5a (Assault Suit): "have that player gain control of equipped creature": the permanent the Equipment is attached to, fixed as the effect begins.
        checkObjectSelector(e.objects, `${path}.objects`, scope, out);
      } else if (named === 'each') {
        // CR 613.1b, 611.2c: "gain control of all artifacts that player controls": the group is fixed as the effect begins.
        checkObjectSelector(e.objects, `${path}.objects`, scope, out);
      } else if (named === 'this' && scope.owner === 'ability') {
        // CR 613.1b: "that player gains control of this artifact" (the one player `player` names) or "gain control of ~" (the controller of the ability): the permanent with the ability.
        checkObjectSelector(e.objects, `${path}.objects`, scope, out);
      } else
        issue(
          out,
          `${path}.objects`,
          'gainControl names a target, the permanents chosen earlier, a group, the permanent that caused the trigger, the permanent the source is attached to, or the permanent with the ability',
        );
      if (e.player !== undefined) {
        checkPlayerSelector(e.player, `${path}.player`, scope, out);
        if (!SINGLE_PLAYER_KINDS.includes(e.player.kind)) {
          issue(out, `${path}.player`, 'gainControl names one player who gains control');
        }
      }
      // CR 112.2 (Aethersnatch): control of a spell on the stack is given for good, to the controller of the effect.
      if (
        named === 'target' &&
        scope.stackTargets?.has((e.objects as { id: string }).id) === true &&
        (e.duration !== 'permanent' ||
          e.player !== undefined ||
          e.whileTapped !== undefined ||
          e.whileHasCounter !== undefined)
      ) {
        issue(out, path, 'gainControl of a spell is for good, by the controller of the effect');
      }
      if (
        !isOneOf(e.duration, [
          'untilEndOfTurn',
          'untilEndOfCombat',
          'untilEndOfYourNextTurn',
          'forAsLongAsYouControlThis',
          'forAsLongAsThisRemains',
          'permanent',
        ])
      ) {
        issue(out, `${path}.duration`, `unknown duration ${JSON.stringify(e.duration)}`);
      }
      // CR 500.5a (Tahngarth, First Mate): the effect ends as the combat phase ends, so it is begun in a combat phase: the effect of a triggered ability of an attack.
      if (
        e.duration === 'untilEndOfCombat' &&
        scope.attackTrigger !== true &&
        scope.attackBatchTrigger !== true
      ) {
        issue(
          out,
          `${path}.duration`,
          '"until end of combat" is the effect of a triggered ability of an attack',
        );
      }
      if (e.duration === 'forAsLongAsThisRemains' && scope.owner !== 'ability') {
        issue(
          out,
          `${path}.duration`,
          '"for as long as this remains on the battlefield" is the effect of an ability of a permanent',
        );
      }
      if (e.duration === 'forAsLongAsYouControlThis' && scope.owner !== 'ability') {
        issue(
          out,
          `${path}.duration`,
          '"for as long as you control this" is the effect of an ability of a permanent',
        );
      }
      // CR 611.2b (Rubinia Soulsinger): "and ~ remains tapped" goes with "for as long as you control this".
      if (
        e.whileTapped !== undefined &&
        (e.whileTapped !== true || e.duration !== 'forAsLongAsYouControlThis')
      ) {
        issue(out, `${path}.whileTapped`, 'whileTapped goes with forAsLongAsYouControlThis');
      }
      // CR 611.2b (Shield Broker): "for as long as it has a shield counter on it": a counter kind, for good (`permanent`).
      if (e.whileHasCounter !== undefined) {
        if (typeof e.whileHasCounter !== 'string' || e.whileHasCounter === '') {
          issue(out, `${path}.whileHasCounter`, 'whileHasCounter names a kind of counter');
        }
        if (e.duration !== 'permanent') {
          issue(out, `${path}.duration`, 'whileHasCounter goes with the duration permanent');
        }
      }
      break;
    }
    case 'rotateControl':
      // CR 613.1b (Aminatou): a group of permanents, and one of the two directions.
      checkObjectSelector(e.objects, `${path}.objects`, scope, out);
      if (e.direction !== 'left' && e.direction !== 'right') {
        issue(out, `${path}.direction`, "the direction is 'left' or 'right'");
      }
      break;
    case 'returnControlToOwners':
      // CR 613.1b (D-628): a group, a target or the permanent with the ability.
      checkObjectSelector(e.objects, `${path}.objects`, scope, out);
      break;
    case 'flickerWithAuras':
      // CR 303.4f (Flickerform): "enchanted creature", in an ability of an Aura; `hostCards` is the engine's own.
      if (e.object?.kind !== 'attached' || scope.owner !== 'ability') {
        issue(
          out,
          `${path}.object`,
          'flickerWithAuras names what the permanent with the ability is attached to',
        );
      }
      if (e.hostCards !== undefined) {
        issue(out, `${path}.hostCards`, 'hostCards is written by the engine only');
      }
      break;
    case 'exchangeControl': {
      // CR 701.12a (Galadriel group 3): two permanents, each the permanent with the ability or a target; never the same one twice.
      if (e.second === undefined) {
        // Shifting Grift (CR 115.3): one target slot whose two targets are the two sides.
        if (kindOf(e.first) === 'target') checkObjectSelector(e.first, `${path}.first`, scope, out);
        else
          issue(out, `${path}.first`, 'exchangeControl without second names a target slot of two');
        break;
      }
      const sides = [
        ['first', e.first],
        ['second', e.second],
      ] as const;
      for (const [name, selector] of sides) {
        const named = kindOf(selector);
        if (named === 'target' || named === 'this') {
          checkObjectSelector(selector, `${path}.${name}`, scope, out);
        } else {
          issue(
            out,
            `${path}.${name}`,
            'exchangeControl names the permanent with the ability (this) or a target',
          );
        }
      }
      if (kindOf(e.first) === kindOf(e.second) && kindOf(e.first) === 'this') {
        issue(out, path, 'exchangeControl names two different permanents');
      }
      if (
        kindOf(e.first) === 'target' &&
        kindOf(e.second) === 'target' &&
        (e.first as { id?: string }).id === (e.second as { id?: string }).id
      ) {
        issue(out, path, 'exchangeControl names two different permanents');
      }
      break;
    }
    case 'blockSameSector':
      // Space Beleren: no parameters.
      break;
    case 'adapt':
      checkAmount(e.count, `${path}.count`, scope, out);
      break;
    case 'adaptAsThoughFresh':
      checkAffectedObjects(e.objects, `${path}.objects`, scope, out);
      break;
    case 'exchangeTextBoxes':
      // CR 612.5 (Exchange of Words): the two permanents are the targets of a slot of two.
      if (kindOf(e.objects) !== 'target') {
        issue(out, `${path}.objects`, 'exchangeTextBoxes names its two permanents as a target');
      } else {
        checkObjectSelector(e.objects, `${path}.objects`, scope, out);
      }
      break;
    case 'exchangeControlOfAll':
      // CR 701.12a: a group of permanents and the one other player it is exchanged with.
      if (kindOf(e.objects) !== 'each') {
        issue(out, `${path}.objects`, 'exchangeControlOfAll names a group (each)');
      } else {
        checkObjectSelector(e.objects, `${path}.objects`, scope, out);
      }
      checkPlayerSelector(e.player, `${path}.player`, scope, out);
      if (!isOneOf(e.duration, ['untilEndOfTurn', 'permanent'])) {
        issue(out, `${path}.duration`, `unknown duration ${JSON.stringify(e.duration)}`);
      }
      break;
    case 'removeCounters':
      // CR 122.1 (Galadriel group 3): counters of one kind come off the permanents the selector names, a number read as the effect resolves.
      checkAffectedObjects(e.objects, `${path}.objects`, scope, out);
      if (e.counterKind !== undefined) {
        // CR 122.1, 608.2d (Thrull Parasite): the kind a `chooseCounterKind` earlier in the same sequence chose; the card leaves `counter` empty.
        if (kindOf(e.counterKind) !== 'chosen') {
          issue(out, `${path}.counterKind`, "counterKind is { kind: 'chosen' }");
        } else if (scope.chosenKind !== true) {
          issue(
            out,
            `${path}.counterKind`,
            'counterKind chosen is read only after a chooseCounterKind in the same sequence',
          );
        }
        if (e.counter !== '') issue(out, `${path}.counter`, 'counterKind leaves counter empty');
      } else if (typeof e.counter !== 'string' || e.counter === '') {
        issue(out, `${path}.counter`, 'counter name must be non-empty');
      }
      checkAmount(e.count, `${path}.count`, scope, out);
      break;
    case 'becomeCopy':
      checkObjectSelector(e.objects, `${path}.objects`, scope, out);
      checkCopySource(e.of, `${path}.of`, scope, out);
      if (
        !isOneOf(e.duration, [
          'untilEndOfTurn',
          'untilYourNextTurn',
          'permanent',
          'whileCopiedRemainsTapped',
        ])
      ) {
        issue(out, `${path}.duration`, `unknown duration ${JSON.stringify(e.duration)}`);
      }
      if (e.keepName !== undefined && e.keepName !== true) {
        issue(out, `${path}.keepName`, 'keepName is true when present');
      }
      if (e.addTypes !== undefined) {
        if (!Array.isArray(e.addTypes) || e.addTypes.length === 0) {
          issue(out, `${path}.addTypes`, 'addTypes is a non-empty list when present');
        } else {
          checkEnumList(out, `${path}.addTypes`, e.addTypes, CARD_TYPES, 'card type');
        }
      }
      if (e.addSupertypes !== undefined) {
        if (!Array.isArray(e.addSupertypes) || e.addSupertypes.length === 0) {
          issue(out, `${path}.addSupertypes`, 'addSupertypes is a non-empty list when present');
        } else {
          checkEnumList(out, `${path}.addSupertypes`, e.addSupertypes, SUPERTYPES, 'supertype');
        }
      }
      if (e.removeSupertypes !== undefined) {
        if (!Array.isArray(e.removeSupertypes) || e.removeSupertypes.length === 0) {
          issue(
            out,
            `${path}.removeSupertypes`,
            'removeSupertypes is a non-empty list when present',
          );
        } else {
          checkEnumList(
            out,
            `${path}.removeSupertypes`,
            e.removeSupertypes,
            SUPERTYPES,
            'supertype',
          );
        }
      }
      if (
        e.addSubtypes !== undefined &&
        (!Array.isArray(e.addSubtypes) ||
          e.addSubtypes.length === 0 ||
          e.addSubtypes.some((t) => typeof t !== 'string' || t === ''))
      ) {
        issue(
          out,
          `${path}.addSubtypes`,
          'addSubtypes is a non-empty list of subtypes when present',
        );
      }
      checkCopyColorsAndSize(e, path, out);
      // CR 707.9b (Kimahri, Valiant Guardian): "... and this ability": the ability that resolves is one of the copy's.
      if (e.withThisAbility !== undefined) {
        if (e.withThisAbility !== true)
          issue(out, `${path}.withThisAbility`, 'withThisAbility is true when present');
        if (scope.owner !== 'ability') {
          issue(
            out,
            `${path}.withThisAbility`,
            'the ability a copy keeps is the one that resolves: an ability of a permanent',
          );
        }
      }
      // D-640 (CR 707.9b): "..., except it has myriad": the abilities the copy has besides the ones it copies.
      if (e.abilities !== undefined) {
        if (!Array.isArray(e.abilities) || e.abilities.length === 0) {
          issue(out, `${path}.abilities`, 'abilities is a non-empty list when present');
        } else {
          e.abilities.forEach((a, i) => {
            scope.checkAbility(a, `${path}.abilities[${i}]`, out);
          });
        }
      }
      break;
    case 'destroy':
      // CR 603.7c, 608.2c (Teysa, Envoy of Ghosts): "destroy that creature" is the creature whose combat damage caused the trigger.
      if (kindOf(e.objects) === 'triggerSubject')
        checkSubjectRef(e.objects as ObjectRef, 'permanent', `${path}.objects`, scope, out);
      else checkObjectSelector(e.objects, `${path}.objects`, scope, out);
      // D-120: "It can't be regenerated" is a flag (CR 701.19c).
      if (e.cantBeRegenerated !== undefined && e.cantBeRegenerated !== true) {
        issue(out, `${path}.cantBeRegenerated`, 'cantBeRegenerated must be true when present');
      }
      if (e.oneAtRandomWith !== undefined) {
        if (!Array.isArray(e.oneAtRandomWith) || e.oneAtRandomWith.length === 0) {
          issue(out, `${path}.oneAtRandomWith`, 'oneAtRandomWith is a non-empty list of targets');
        } else {
          e.oneAtRandomWith.forEach((ref: ObjectRef, i: number) => {
            checkRef(ref, 'object', `${path}.oneAtRandomWith[${i}]`, scope, out);
          });
        }
      }
      break;
    case 'attackRandomOpponent':
      // CR 508.1d: the creature of the ability, which is a permanent: not a spell.
      if (e.creature.kind !== 'this') {
        issue(
          out,
          `${path}.creature`,
          "'attackRandomOpponent' names the creature of the ability ('this')",
        );
      }
      if (scope.owner !== 'ability') {
        issue(out, path, "'attackRandomOpponent' needs an ability of a permanent, not a spell");
      }
      break;
    case 'assignControlToOpponents':
      // Issue 81 (Dack Fayden): the permanents an earlier effect moved.
      checkObjectSelector(e.objects, `${path}.objects`, scope, out);
      if (kindOf(e.objects) !== 'moved') {
        issue(
          out,
          `${path}.objects`,
          "the permanents are the ones an effect before moved ('moved')",
        );
      }
      break;
    case 'goad':
      // D-639 (CR 701.15a): each creature the selector names is goaded by the controller of the effect; "goad that creature" may be the creature the trigger is about (Kros, Defense Contractor).
      checkAffectedObjects(e.objects, `${path}.objects`, scope, out);
      if (e.forever !== undefined && e.forever !== true) {
        issue(out, `${path}.forever`, 'forever must be true when present');
      }
      // CR 611.2b (Hot Pursuit): "as long as this enchantment remains on the battlefield" is the effect of an ability of a permanent, and replaces the end at the next turn.
      if (e.whileSourceRemains !== undefined) {
        if (e.whileSourceRemains !== true) {
          issue(out, `${path}.whileSourceRemains`, 'whileSourceRemains must be true when present');
        }
        if (scope.owner !== 'ability') {
          issue(
            out,
            `${path}.whileSourceRemains`,
            '"as long as this remains on the battlefield" is the effect of an ability of a permanent',
          );
        }
        if (e.forever === true) {
          issue(
            out,
            `${path}.whileSourceRemains`,
            'a goad has one end: forever or while the source remains',
          );
        }
      }
      // CR 611.2b (Kang): "for as long as you control ~", an ability of a permanent, and the one end of the goad.
      if (e.whileYouControlSource !== undefined) {
        if (e.whileYouControlSource !== true) {
          issue(
            out,
            `${path}.whileYouControlSource`,
            'whileYouControlSource must be true when present',
          );
        }
        if (scope.owner !== 'ability') {
          issue(
            out,
            `${path}.whileYouControlSource`,
            '"for as long as you control this" is the effect of an ability of a permanent',
          );
        }
        if (e.forever === true || e.whileSourceRemains === true) {
          issue(out, `${path}.whileYouControlSource`, 'a goad has one end');
        }
      }
      // CR 611.2b (Vislor Turlough): "for as long as they control it", the one end of the goad.
      if (e.whileControllerKeeps !== undefined) {
        if (e.whileControllerKeeps !== true) {
          issue(
            out,
            `${path}.whileControllerKeeps`,
            'whileControllerKeeps must be true when present',
          );
        }
        if (
          e.forever === true ||
          e.whileSourceRemains === true ||
          e.whileYouControlSource === true
        ) {
          issue(out, `${path}.whileControllerKeeps`, 'a goad has one end');
        }
      }
      break;
    case 'suspect':
      // CR 701.60a: each creature the selector names becomes suspected.
      checkObjectSelector(e.objects, `${path}.objects`, scope, out);
      break;
    case 'heldByCounter':
      // CR 611.2b (Immortal Obligation): the creatures the selector names, a counter kind, and at least one of the three things they get.
      checkObjectSelector(e.objects, `${path}.objects`, scope, out);
      if (typeof e.counter !== 'string' || e.counter === '') {
        issue(out, `${path}.counter`, 'heldByCounter names a kind of counter');
      }
      for (const flag of ['goaded', 'cantAttackYou', 'cantBlockYours'] as const) {
        if (e[flag] !== undefined && e[flag] !== true) {
          issue(out, `${path}.${flag}`, `${flag} must be true when present`);
        }
      }
      if (e.goaded !== true && e.cantAttackYou !== true && e.cantBlockYours !== true) {
        issue(out, path, 'heldByCounter gives the creature at least one of the three');
      }
      break;
    case 'endGoad':
      // Issue 128 (CR 701.15a): each creature the selector names is no longer goaded.
      checkObjectSelector(e.objects, `${path}.objects`, scope, out);
      break;
    case 'removeFromCombat':
      // CR 506.4: each creature the selector names is taken out of the combat in progress.
      checkObjectSelector(e.objects, `${path}.objects`, scope, out);
      break;
    case 'regenerate':
      // CR 701.19a: a shield for each permanent the selector names, until end of turn.
      checkObjectSelector(e.objects, `${path}.objects`, scope, out);
      if (e.duration !== 'untilEndOfTurn') {
        issue(out, `${path}.duration`, 'a regeneration shield lasts until end of turn');
      }
      break;
    case 'mayPay': {
      // CR 702.101a: "you may pay [cost]. If you do, [effect]".
      // Issue 101: the player who pays is named by `by` ("its controller"), a player selector of the ability.
      if (e.by !== undefined) {
        checkPlayerSelector(e.by, `${path}.by`, scope, out);
        checkSinglePlayer(e.by, `${path}.by`, 'mayPay', out);
        if (e.effect?.kind === 'reflexive') {
          issue(out, `${path}.by`, 'a payment by another player has no reflexive ability');
        }
      }
      if (e.runsAs !== undefined && (e.runsAs !== 'payer' || e.by === undefined)) {
        issue(out, `${path}.runsAs`, "runsAs is 'payer', and only with `by`");
      }
      // D-364 (CR 119.4): the life paid may be the life that caused the trigger (`triggerDamage`, "pay that much life"), which the amount checks against
      // the trigger of the ability; any other amount is held to what a payment of life reads (`checkCost`).
      // CR 202.3, 603.3d (G'raha Tia): "you may pay X life, where X is that spell's mana value": the amount `manaValueOf` the `triggerSubject` is read the same way, as the
      // ability resolves, and `checkAmount` holds it to a trigger that has a spell.
      const readsTrigger = (a: Amount): boolean =>
        kindOf(a) === 'triggerDamage' ||
        (kindOf(a) === 'manaValueOf' && kindOf((a as { of?: unknown }).of) === 'triggerSubject') ||
        // CR 208.1, 603.10a (Mask of Griselbrand): "you may pay X life, where X is its power": the power of the creature that died, as it last was, read as the ability resolves.
        (kindOf(a) === 'powerOf' && kindOf((a as { of?: unknown }).of) === 'triggerSubject');
      if (Array.isArray(e.cost)) {
        e.cost.forEach((c, i) => {
          if (c?.kind === 'payLife' && readsTrigger(c.amount)) {
            checkAmount(c.amount, `${path}.cost[${i}].amount`, scope, out);
          }
        });
      }
      checkCosts(
        Array.isArray(e.cost)
          ? e.cost.map((c) =>
              c?.kind === 'payLife' && readsTrigger(c.amount) ? { ...c, amount: 1 } : c,
            )
          : e.cost,
        `${path}.cost`,
        out,
      );
      // CR 118.3, 608.2c (Timothar, Baron of Bats): "you may pay {1} and exile it": the card a dying permanent became, exiled as part of paying.
      if (e.exiling !== undefined) {
        if (e.exiling.kind !== 'triggerSubject') {
          issue(out, `${path}.exiling`, "mayPay exiles the 'triggerSubject' card only");
        }
        checkSubjectRef(e.exiling, 'permanent', `${path}.exiling`, scope, out);
      }
      // D-511 (CR 603.12): "you may pay {1}. When you do, ...": the effect runs when the payment was made.
      // CR 701.21a, 603.12 (Three Dog, Galaxy News DJ): a payment that sacrifices a permanent makes it the permanent "that Aura", "that creature" of the effect after it reads.
      checkEffect(
        e.effect,
        `${path}.effect`,
        {
          ...scope,
          paidAvailable: true,
          ...(Array.isArray(e.cost) && e.cost.some((c) => c?.kind === 'sacrifice')
            ? { sacrificedEarlier: true }
            : {}),
        },
        out,
      );
      // Springheart Nantuko (CR 118.3, 608.2c): what runs when nothing is paid; the payer is the controller and nothing is exiled.
      if (e.otherwise !== undefined) {
        if (e.by !== undefined || e.exiling !== undefined) {
          issue(out, `${path}.otherwise`, 'an otherwise of a payment has no by and no exiling');
        }
        checkEffect(e.otherwise, `${path}.otherwise`, scope, out);
      }
      break;
    }
    case 'cumulativeUpkeep':
      // CR 702.24a (D-127): the cost for each age counter; the effect of an ability of a permanent, never a spell.
      if (e.flipCoin !== true) checkCosts(e.cost, `${path}.cost`, out);
      if (e.flipCoin !== undefined && e.flipCoin !== true) {
        issue(out, `${path}.flipCoin`, 'flipCoin must be true when present');
      }
      if (Array.isArray(e.cost) && e.flipCoin === true && e.cost.length > 0) {
        issue(out, `${path}.cost`, 'a coin flip is the whole cost: cost is empty with flipCoin');
      } else if (Array.isArray(e.cost) && e.flipCoin !== true && e.cost.length === 0) {
        issue(out, `${path}.cost`, 'cumulativeUpkeep needs a cost to pay');
      }
      if (scope.owner !== 'ability') {
        issue(out, path, 'cumulativeUpkeep is the effect of an ability of a permanent only');
      }
      break;
    case 'copyCardByIdAndCast':
      issue(
        out,
        path,
        "copyCardByIdAndCast is part of the engine's Paradigm ability; a card writes the keyword",
      );
      break;
    case 'removeTimeCounter':
    case 'castExiled':
      checkEngineOnlyEffect(e.kind, path, out);
      break;
    case 'pair':
      // CR 702.95a (D-286): the effect of the two abilities soulbond stands for, built by the engine.
      issue(
        out,
        path,
        'pair is the effect of the abilities the engine builds for soulbond (CR 702.95a); a card writes the keyword',
      );
      break;
    case 'delayedTrigger':
      // Full Throttle (CR 603.7, 603.7b, 514.2): "At the beginning of each combat this turn, untap all creatures that attacked this turn": a group untap at every beginning of combat
      // step left in the turn, with no target and nothing read from the spell that made it (CR 603.7c).
      if (e.eachThisTurn !== undefined) {
        if (
          e.eachThisTurn !== true ||
          e.at?.step !== 'beginCombat' ||
          e.at.whose !== 'each' ||
          e.effect?.kind !== 'untap' ||
          kindOf(e.effect.objects) !== 'each'
        ) {
          issue(
            out,
            `${path}.eachThisTurn`,
            'a delayed trigger of each combat this turn untaps a group at the beginning of each combat',
          );
          break;
        }
        checkEffect(e.effect, `${path}.effect`, { ...scope, targets: new Map() }, out);
        break;
      }
      // CR 603.7 (D-128): an effect that creates a delayed triggered ability.
      if (e.effect?.kind === 'unlessPays') checkCosts(e.effect.cost, `${path}.effect.cost`, out);
      // The delayed draw of another player ("its controller draws a card") is bound to one player as the ability is made (CR 603.7c).
      if (e.effect?.kind === 'draw') {
        checkSinglePlayer(e.effect.player, `${path}.effect.player`, 'a delayed draw', out);
      }
      checkDelayedTrigger(
        e,
        path,
        out,
        scope.movedAvailable === true,
        scope.diesTrigger === true,
        scope.auraDiesTrigger === true,
        scope.thisWay?.includes('exiledCreatures') === true,
        scope.graveyardCardTrigger === true,
        scope.thisWay?.includes('returnedToHand') === true,
      );
      // The Guardian of Forever (CR 400.7j, 603.7c): the delayed return of the card the cost sacrificed names a cost that sacrificed something.
      if (e.effect?.kind === 'moveToZone' && kindOf(e.effect.objects) === 'sacrificedCostCard') {
        checkObjectSelector(e.effect.objects as ObjectRef, `${path}.effect.objects`, scope, out);
      }
      // Gorgon Recluse (CR 603.7c): the delayed destroy of "that creature" names what the trigger names: the other creature of a combat or the permanent the event is about.
      if (
        e.effect?.kind === 'destroy' &&
        (kindOf(e.effect.objects) === 'triggerSources' ||
          kindOf(e.effect.objects) === 'triggerDamagedObject')
      ) {
        checkObjectSelector(e.effect.objects as ObjectRef, `${path}.effect.objects`, scope, out);
      }
      if (e.effect?.kind === 'destroy' && kindOf(e.effect.objects) === 'triggerSubject') {
        checkSubjectRef(
          e.effect.objects as ObjectRef,
          'permanent',
          `${path}.effect.objects`,
          scope,
          out,
        );
      }
      // Foe-Razer Regent (CR 603.7c): the permanent the trigger is about exists only in an ability with such a subject.
      if (e.effect?.kind === 'addCounters' && kindOf(e.effect.objects) === 'triggerSubject') {
        checkSubjectRef(
          e.effect.objects as ObjectRef,
          'permanent',
          `${path}.effect.objects`,
          scope,
          out,
        );
      }
      // Arcane Artisan (CR 603.7, 607.2a): the delayed exile of the tokens the permanent created with its linked ability, found as the delayed ability resolves.
      if (e.effect?.kind === 'exile' && kindOf(e.effect.objects) === 'createdWithThis') {
        checkObjectSelector(e.effect.objects as ObjectRef, `${path}.effect.objects`, scope, out);
      }
      // Depthshaker Titan (CR 603.7c): the delayed sacrifice of the targets of the ability names a target slot the ability declares.
      if (
        (e.effect?.kind === 'sacrifice' || e.effect?.kind === 'phaseOut') &&
        kindOf(e.effect.objects) === 'target'
      ) {
        checkObjectSelector(
          e.effect.objects as Extract<ObjectSelector, { kind: 'target' }>,
          `${path}.effect.objects`,
          scope,
          out,
        );
      }
      break;
    case 'prepare':
      checkObjectSelector(e.objects, `${path}.objects`, scope, out);
      break;
    case 'forEachPlayer':
      checkPlayerSelector(e.players, `${path}.players`, scope, out);
      if (e.runsAs !== undefined && e.runsAs !== 'each') {
        issue(out, `${path}.runsAs`, "runsAs is 'each' when present");
      }
      checkEffect(e.effect, `${path}.effect`, scope, out);
      break;
    case 'forEachCounterKind': {
      // CR 122.1, 608.2c: the kinds of counter of the source, one at a time; the body names the kind with `counterKind` `iterated` and `eachKindCount`.
      const from = e.from as
        | { kind?: string; filter?: ObjectFilter; objects?: ObjectSelector; id?: string }
        | undefined;
      if (from?.kind === 'among') {
        if (from.filter === undefined || from.filter === null) {
          issue(out, `${path}.from.filter`, 'among needs a filter');
        } else {
          checkFilter(from.filter, `${path}.from.filter`, out);
          if (filterSome(from.filter, (f) => f.zone !== undefined && f.zone !== 'battlefield')) {
            issue(out, `${path}.from.filter.zone`, 'among reads the permanents on the battlefield');
          }
        }
      } else if (from?.kind === 'on') {
        checkObjectSelector(from.objects as ObjectSelector, `${path}.from.objects`, scope, out);
      } else if (from?.kind === 'onTarget') {
        const slot = scope.targets.get(String(from.id));
        if (slot !== 'playerOrObject' && slot !== 'object' && slot !== 'anyTarget') {
          issue(
            out,
            `${path}.from.id`,
            'onTarget names a target slot of a permanent, or of a permanent or a player',
          );
        }
      } else {
        issue(out, `${path}.from`, "from is 'among', 'on' or 'onTarget'");
      }
      checkEffect(e.effect, `${path}.effect`, { ...scope, eachKind: true }, out);
      break;
    }
    case 'chooseCounterKind': {
      // CR 122.1, 608.2d: the kind of counter chosen from those `from` names; `random` is the seeded generator's pick.
      const from = e.from as
        | {
            kind?: string;
            filter?: ObjectFilter;
            objects?: ObjectSelector;
            missingOn?: ObjectSelector;
            kinds?: unknown;
          }
        | undefined;
      if (from?.kind === 'among') {
        if (from.filter === undefined || from.filter === null) {
          issue(out, `${path}.from.filter`, 'among needs a filter');
        } else {
          checkFilter(from.filter, `${path}.from.filter`, out);
          if (filterSome(from.filter, (f) => f.zone !== undefined && f.zone !== 'battlefield')) {
            issue(out, `${path}.from.filter.zone`, 'among reads the permanents on the battlefield');
          }
        }
      } else if (from?.kind === 'on') {
        checkObjectSelector(from.objects as ObjectSelector, `${path}.from.objects`, scope, out);
      } else if (from?.kind === 'listed') {
        if (
          !Array.isArray(from.kinds) ||
          from.kinds.length === 0 ||
          from.kinds.some((k) => typeof k !== 'string' || k === '')
        ) {
          issue(out, `${path}.from.kinds`, 'listed names kinds of counter');
        }
        checkObjectSelector(from.missingOn as ObjectSelector, `${path}.from.missingOn`, scope, out);
      } else {
        issue(out, `${path}.from`, "from is 'among', 'on' or 'listed'");
      }
      if (e.random !== undefined && e.random !== true) {
        issue(out, `${path}.random`, 'random is true when present');
      }
      break;
    }
    case 'coinFlipPerOpponent':
      // CR 705.2, 101.4: the flip for each opponent; "that player" (`chosenPlayer`) is that opponent in both branches.
      checkEffect(e.win, `${path}.win`, scope, out);
      checkEffect(e.lose, `${path}.lose`, scope, out);
      break;
    case 'forEachCreatedToken':
      // CR 608.2c, 400.7j: the objects an effect before it made or moved, one at a time; `moved` inside names that one.
      checkRef({ kind: 'moved' }, 'object', `${path}`, scope, out);
      checkEffect(e.effect, `${path}.effect`, scope, out);
      break;
    case 'forEachObject':
      // CR 608.2c, 701.3a: the objects the selector names, one at a time; `moved` inside names that one.
      checkObjectSelector(e.objects, `${path}.objects`, scope, out);
      checkEffect(e.effect, `${path}.effect`, { ...scope, movedAvailable: true }, out);
      break;
    case 'repeat':
      // CR 608.2c, 701.38b: the number is read as the effect runs, in the scope of the effects before it (a `votesFor` reads the vote earlier in the sequence).
      checkAmount(e.times, `${path}.times`, scope, out);
      checkEffect(e.effect, `${path}.effect`, scope, out);
      break;
    case 'exileUntilFound':
      // D-660 (CR 701.13, 101.4): each player the selector names exiles from their own library until a card the filter describes (a card in a library).
      checkPlayerSelector(e.players, `${path}.players`, scope, out);
      // Tibalt's Trickery: the name of another object (`differentNameFrom`) is the one thing it may read from the game; the engine works it out as the effect starts.
      {
        const { differentNameFrom, ...own } = e.filter;
        checkLibraryFilter(own, `${path}.filter`, out, scope);
        if (differentNameFrom !== undefined) {
          checkRef(differentNameFrom, 'object', `${path}.filter.differentNameFrom`, scope, out);
        }
      }
      // Tasha's Hideous Laughter (CR 701.13, 202.3): until the cards exiled add up to a mana value; every card counts, so the filter is empty and nothing else changes the cards kept.
      if (e.totalManaValue !== undefined) {
        if (!Number.isInteger(e.totalManaValue) || e.totalManaValue < 1) {
          issue(out, `${path}.totalManaValue`, 'totalManaValue is a positive whole number');
        }
        if (
          Object.keys(e.filter).length > 0 ||
          e.outcome !== undefined ||
          e.restToBottom === true ||
          e.onlyFound === true
        ) {
          issue(
            out,
            `${path}.totalManaValue`,
            'totalManaValue counts every card: no filter, outcome, restToBottom or onlyFound',
          );
        }
      }
      // Wand of Wonder (CR 701.24): the rest goes back into the library, which is then shuffled, so nothing else decides where it goes.
      if (
        e.shuffleRest !== undefined &&
        (e.shuffleRest !== true ||
          e.outcome !== undefined ||
          e.restToBottom !== undefined ||
          e.onlyFound !== undefined ||
          e.count !== undefined ||
          e.totalManaValue !== undefined)
      ) {
        issue(
          out,
          `${path}.shuffleRest`,
          'shuffleRest is true and does not go with outcome, restToBottom, onlyFound, count or totalManaValue',
        );
      }
      // Venture Forth (CR 701.13, 401.4): the card found goes onto the battlefield, the rest to the bottom of the library; the library is the controller's own.
      if (e.outcome !== undefined) {
        const battlefield = e.outcome.found === 'battlefield' && e.outcome.rest === 'bottomRandom';
        // Illuna, Apex of Wishes: the card found goes onto the battlefield or into the hand of the controller's choice, the rest stays exiled.
        const either = e.outcome.found === 'battlefieldOrHand' && e.outcome.rest === 'exile';
        if (!battlefield && !either) {
          issue(
            out,
            `${path}.outcome`,
            'then puts the card found onto the battlefield and the rest on the bottom in a random order, or the card found onto the battlefield or into the hand and the rest stays exiled',
          );
        }
        if (kindOf(e.players) !== 'you') {
          issue(
            out,
            `${path}.outcome`,
            'outcome is for the controller of the effect: players is you',
          );
        }
      }
      // Auspicious Starrix (CR 701.13, 107.3c): until this many cards the filter describes are exiled; only those cards are `moved`, and nothing else decides where the others go.
      if (e.count !== undefined) {
        checkAmount(e.count, `${path}.count`, scope, out);
        if (
          e.onlyFound !== true ||
          e.outcome !== undefined ||
          e.restToBottom !== undefined ||
          e.totalManaValue !== undefined
        ) {
          issue(
            out,
            `${path}.count`,
            'count needs onlyFound and does not go with outcome, restToBottom or totalManaValue',
          );
        }
      }
      // Kang Prime (CR 701.13, 608.2c): only the card found is "that card"; the others stay exiled, so it cannot also send them to the library.
      if (
        e.onlyFound !== undefined &&
        (e.onlyFound !== true || e.outcome !== undefined || e.restToBottom !== undefined)
      ) {
        issue(
          out,
          `${path}.onlyFound`,
          'onlyFound is true and does not go with outcome or restToBottom',
        );
      }
      break;
    case 'opponentChoosesCard':
      // D-660 (CR 608.2d): an opponent chooses among the cards an earlier effect moved, which a filter describes (cards in exile: no zone, controller or owner).
      if (kindOf(e.objects) !== 'moved' && kindOf(e.objects) !== 'linkedExile') {
        issue(
          out,
          `${path}.objects`,
          "an opponent chooses among the cards an effect before moved ('moved') or the cards exiled with this permanent ('linkedExile')",
        );
      } else {
        checkRef(e.objects as ObjectRef, 'object', `${path}.objects`, scope, out);
        if (
          kindOf(e.objects) === 'linkedExile' &&
          (e.byController !== true || e.zone !== undefined)
        ) {
          issue(
            out,
            `${path}.objects`,
            'the cards exiled with this permanent are chosen by the controller (byController, keepChosen), in exile',
          );
        }
      }
      checkLibraryFilter(
        e.filter,
        `${path}.filter`,
        out,
        scope,
        // Valki, God of Lies (CR 107.3a, 202.3): "a creature card exiled with ~ with mana value X" reads the X the ability announced.
        kindOf(e.objects) === 'linkedExile' ? scope : undefined,
      );
      if (e.byController !== undefined && e.byController !== true) {
        issue(out, `${path}.byController`, 'byController must be true when present');
      }
      if (e.keepChosen !== undefined && e.keepChosen !== true) {
        issue(out, `${path}.keepChosen`, 'keepChosen must be true when present');
      }
      if ((e.byController === true) !== (e.keepChosen === true)) {
        issue(
          out,
          `${path}.byController`,
          'byController and keepChosen are said together: the controller chooses the card that is kept',
        );
      }
      // Gift of Perfection (CR 701.20a): the cards are revealed cards in libraries, chosen by the controller.
      if (e.zone !== undefined && (e.zone !== 'library' || e.byController !== true)) {
        issue(out, `${path}.zone`, 'zone is library, and only with byController and keepChosen');
      }
      break;
    case 'assimilate':
      // The reminder text of the Borg cards is the rule: the objects assimilated, a card in a zone or a permanent.
      checkRef(e.what as ObjectRef, 'object', `${path}.what`, scope, out);
      break;
    case 'exileTopOrTake':
      // Tainted Pact: the controller's own library, no parameters (rules/exile-top-or-take.ts).
      break;
    case 'bottomRevealed':
      // CR 701.20a, 608.2c (Gift of Perfection): the cards a `revealUntil` of the same sequence revealed.
      if (scope.revealedEarlier !== true) {
        issue(out, path, 'bottomRevealed needs a revealUntil before it in the same sequence');
      }
      break;
    case 'handCards':
      // Extract Brain, Silent-Blade Oni (CR 608.2d, 402.3): one player, and the number of cards that player chooses from their hand (the whole hand when it is left out).
      checkPlayerSelector(e.player, `${path}.player`, scope, out);
      if (e.count !== undefined) checkAmount(e.count, `${path}.count`, scope, out);
      // Sylvan Library (CR 608.2d, 121.1): "cards in your hand drawn this turn": only cards of a hand, read for the controller of the effect.
      if (e.filter !== undefined) {
        checkFilter(e.filter, `${path}.filter`, out, scope);
        if (e.filter.zone !== 'hand') {
          issue(
            out,
            `${path}.filter.zone`,
            "the cards are chosen from a hand: the filter's zone is 'hand'",
          );
        }
        if (e.filter.controller !== undefined && e.filter.controller !== 'you') {
          issue(
            out,
            `${path}.filter.controller`,
            'the cards are those of the hand of the player: controller is left out or you',
          );
        }
      }
      // Urza's Bauble: a card looked at at random is picked by the game and only looked at.
      if (
        e.atRandom !== undefined &&
        (e.atRandom !== true ||
          e.count !== undefined ||
          e.filter !== undefined ||
          e.upTo !== undefined ||
          e.anyNumber !== undefined ||
          e.reveal !== undefined)
      ) {
        issue(out, `${path}.atRandom`, 'atRandom is true and is the only option of its handCards');
      }
      // Vault 21: House Gambit: "up to" needs a number of cards to name.
      if (e.upTo === true && e.count === undefined) {
        issue(out, `${path}.upTo`, 'upTo needs a count');
      }
      // Nightshade Assassin (CR 701.20a, 608.2d): "any number of" the cards of the controller's own hand, shown to everyone, with no number of its own.
      if (e.anyNumber === true) {
        if (e.count !== undefined || e.upTo === true) {
          issue(out, `${path}.anyNumber`, 'anyNumber is the number of cards: no count or upTo');
        }
        if (e.reveal !== true) issue(out, `${path}.anyNumber`, 'anyNumber needs reveal');
        if (e.player.kind !== 'you') {
          issue(
            out,
            `${path}.player`,
            'anyNumber names cards of the hand of the controller: player is you',
          );
        }
      }
      break;
    case 'payLifeOrPutOnTop':
      // Sylvan Library (CR 118.1, 119.4, 401.4): the cards the effect before it (a `handCards`) chose, and a whole number of life to pay for each.
      checkRef(e.objects as ObjectRef, 'object', `${path}.objects`, scope, out);
      if (!Number.isInteger(e.life) || e.life < 1) {
        issue(out, `${path}.life`, 'life is a whole number of life, one or more');
      }
      break;
    case 'exilePiles':
      // D-663 (CR 700.3, 406.3): the number of cards of each pile; the chosen pile goes to the graveyard.
      checkAmount(e.count, `${path}.count`, scope, out);
      if (e.chosenTo !== 'graveyard') {
        issue(out, `${path}.chosenTo`, 'the chosen pile is put into the graveyard');
      }
      break;
    case 'revealOpponentsChoose':
      // Manifold Insights (CR 101.4, 608.2d): the top cards of the controller's library, chosen from by each opponent; a filter on cards in a library.
      checkAmount(e.count, `${path}.count`, scope, out);
      checkLibraryFilter(e.filter, `${path}.filter`, out, scope);
      if (
        (e.picker !== undefined || e.chosenTo !== undefined || e.restTo !== undefined) &&
        (e.picker !== 'oneOpponent' || e.chosenTo !== 'graveyard' || e.restTo !== 'hand')
      ) {
        issue(
          out,
          `${path}.picker`,
          "with 'oneOpponent', 'chosenTo' is graveyard and 'restTo' is hand",
        );
      }
      break;
    case 'separateMovedPiles':
      // Boneyard Parley (CR 700.3, 608.2d): the cards an effect before it moved (exiled) are separated; the pile chosen enters under the controller's control, the other goes to the graveyards.
      if (kindOf(e.objects) !== 'moved') {
        issue(
          out,
          `${path}.objects`,
          "the cards separated are the ones an effect before moved ('moved')",
        );
      } else {
        checkRef(e.objects as ObjectRef, 'object', `${path}.objects`, scope, out);
      }
      break;
    case 'opponentsSacrificePile':
      // CR 700.3, 701.21 (Make an Example): no parameter; the opponents separate, the controller chooses.
      break;
    case 'exileTopAnyNumber':
      // D-661 (CR 701.13, 608.2d): no parameter; the player decides how many times.
      break;
    case 'delayedCombatDamageTurn': {
      // D-662 (CR 603.7, 510.3a): a delayed ability that triggers on combat damage to a player by a source the filter names, until end of turn; what it does is about the card an
      // earlier effect of the same sequence exiled, the only thing it can name (CR 603.7c).
      checkFilter(e.filter, `${path}.filter`, out);
      if (e.anySource !== undefined) {
        // The Sea Devils (CR 603.7, 603.3d): the delayed ability is validated as the triggered ability it becomes, with its own targets.
        if (e.anySource !== true || e.to !== undefined || e.filter?.zone !== undefined) {
          issue(
            out,
            `${path}.anySource`,
            'anySource is true, with no `to` and no zone in the filter',
          );
          break;
        }
        scope.checkAbility(
          {
            kind: 'triggered',
            trigger: { kind: 'dealsCombatDamage', what: e.filter, to: 'player' },
            ...(e.targets === undefined ? {} : { targets: e.targets }),
            effect: e.effect,
          },
          `${path}.ability`,
          out,
        );
        break;
      }
      if (e.targets !== undefined) {
        issue(out, `${path}.targets`, 'targets only with anySource');
      }
      if (e.to !== undefined) {
        // Issue 77 (Right of Vengeance, CR 603.7c, 510.2): combat damage dealt to the controller, by a source of any player, which what the ability does may name (`triggerSubject`).
        if (e.to !== 'you') issue(out, `${path}.to`, "to is 'you' when present");
        if (e.filter?.zone !== undefined || e.filter?.controller !== undefined) {
          issue(
            out,
            `${path}.filter`,
            'the sources that damage the controller are read as they are on the battlefield, whoever controls them: no zone and no controller',
          );
        }
        checkEffect(
          e.effect,
          `${path}.effect`,
          { ...scope, targets: new Map(), triggerSubject: 'permanent' },
          out,
        );
        break;
      }
      if (e.filter?.controller !== 'you' || e.filter?.zone !== undefined) {
        issue(
          out,
          `${path}.filter`,
          "the sources are creatures the controller controls (controller 'you'), as they are on the battlefield",
        );
      }
      // Dovin, Grand Arbiter (issue 178): any other effect names no target and reads nothing of the spell (CR 603.7c), as the batch form's does.
      if (e.effect?.kind !== 'copyCardAndCast') {
        checkEffect(e.effect, `${path}.effect`, { ...scope, targets: new Map() }, out);
        break;
      }
      if (kindOf(e.effect.objects) !== 'moved') {
        issue(
          out,
          `${path}.effect`,
          "a delayed combat damage trigger that copies a card copies the card an earlier effect moved (copyCardAndCast of 'moved')",
        );
        break;
      }
      checkEffect(e.effect, `${path}.effect`, scope, out);
      break;
    }
    case 'delayedCombatDamageBatchTurn': {
      // CR 603.7c, 510.2: the sources are creatures the controller controls; what the ability does names no target and reads nothing of the spell.
      checkFilter(e.filter, `${path}.filter`, out);
      if (e.filter?.controller !== 'you' || e.filter?.zone !== undefined) {
        issue(
          out,
          `${path}.filter`,
          "the sources are creatures the controller controls (controller 'you'), as they are on the battlefield",
        );
      }
      checkEffect(e.effect, `${path}.effect`, { ...scope, targets: new Map() }, out);
      break;
    }
    case 'delayedDiesTurn': {
      // CR 603.7c, 603.10a, 700.4 (Massacre Girl): the permanents that die are named by a filter of the battlefield (any controller); what the ability does names no target and reads
      // nothing of the spell.
      checkFilter(e.filter, `${path}.filter`, out);
      if (e.filter?.zone !== undefined) {
        issue(
          out,
          `${path}.filter`,
          'the permanents that die are read as they were on the battlefield: no zone',
        );
      }
      // Infested Thrinax: what the ability does may name the permanent that died (`triggerSubject`), as it last existed on the battlefield (CR 603.10a), and no target.
      checkEffect(
        e.effect,
        `${path}.effect`,
        { ...scope, targets: new Map(), triggerSubject: 'permanent' },
        out,
      );
      break;
    }
    case 'delayedAttacksTurn':
    case 'delayedBlocksTurn': {
      // CR 603.7c, 509.1g, 508.1 (Noxious Assault, Indulge): the blockers or attackers are named by a filter of the battlefield, relative to the controller; what the ability does may name the creature that
      // blocked (`triggerSubject`) and no target.
      checkFilter(e.filter, `${path}.filter`, out);
      if (e.filter?.zone !== undefined) {
        issue(
          out,
          `${path}.filter`,
          'the creatures that block or attack are read as they are on the battlefield: no zone',
        );
      }
      checkEffect(
        e.effect,
        `${path}.effect`,
        {
          ...scope,
          targets: new Map(),
          triggerSubject: 'permanent',
          // Indulge: a token created tapped and attacking enters the combat the attacker is in (CR 508.4).
          ...(e.kind === 'delayedAttacksTurn' ? { attackTrigger: true } : {}),
        },
        out,
      );
      break;
    }
    case 'delayedLifeGainTurn':
      // CR 603.7c, 119.9 (Vizkopa Guildmage): what the ability does may name the life gained (`triggerDamage`) and no target.
      checkEffect(
        e.effect,
        `${path}.effect`,
        { ...scope, targets: new Map(), triggerDamage: true },
        out,
      );
      break;
    case 'delayedEntersTurn': {
      // CR 603.7c, 603.6a (Theoretical Duplication): the permanents that enter are named by a filter of the battlefield, relative to the controller; what the ability does may
      // name the permanent that entered (`triggerSubject`) and no target.
      checkFilter(e.filter, `${path}.filter`, out);
      if (e.filter?.zone !== undefined) {
        issue(
          out,
          `${path}.filter`,
          'the permanents that enter are read as they are on the battlefield: no zone',
        );
      }
      checkEffect(
        e.effect,
        `${path}.effect`,
        { ...scope, targets: new Map(), triggerSubject: 'permanent' },
        out,
      );
      break;
    }
    case 'delayedCombatDamageToPlayer': {
      // Issue 144 (CR 603.7c, 510.3a): the sources are creatures the controller controls; the player is a target of the spell or ability; what the ability does names no target and
      // reads nothing of the spell (nothing of it is left when the ability triggers).
      checkFilter(e.filter, `${path}.filter`, out);
      if (e.filter?.controller !== 'you' || e.filter?.zone !== undefined) {
        issue(
          out,
          `${path}.filter`,
          "the sources are creatures the controller controls (controller 'you'), as they are on the battlefield",
        );
      }
      checkPlayerSelector(e.player, `${path}.player`, scope, out);
      checkSinglePlayer(e.player, `${path}.player`, 'delayedCombatDamageToPlayer', out);
      checkEffect(e.effect, `${path}.effect`, { ...scope, targets: new Map() }, out);
      break;
    }
    case 'delayedDies':
      // CR 603.7, 603.10a (Together Forever): the permanents are named as the effect resolves; what the delayed ability does reads the card each one became.
      checkObjectSelector(e.objects, `${path}.objects`, scope, out);
      if (e.ifDamageDealt !== undefined && e.ifDamageDealt !== true) {
        issue(out, `${path}.ifDamageDealt`, 'ifDamageDealt must be true when present');
      }
      if (e.targets !== undefined) {
        // Heroic Sacrifice (CR 603.7, 603.3d): a delayed ability with targets of its own, chosen as it goes on the stack, whose effect reads the permanent that died as `triggerSubject`.
        const own = declareTargets(e.targets, `${path}.targets`, out);
        checkEffect(
          e.effect,
          `${path}.effect`,
          {
            owner: 'ability',
            targets: own,
            xAllowed: false,
            triggerSubject: 'permanent',
            checkAbility: scope.checkAbility,
            checkContinuous: scope.checkContinuous,
            checkEffectExt: scope.checkEffectExt,
          },
          out,
        );
      } else if (
        e.effect?.kind !== 'moveToZone' ||
        // Cryptek (CR 603.7c): the card may also return to the battlefield.
        (e.effect.to !== 'hand' && e.effect.to !== 'battlefield') ||
        kindOf(e.effect.objects) !== 'triggerCard'
      ) {
        // Fight for the Throne, Kelsien (CR 603.4, 603.7): without targets, any effect that names none and reads at most the permanent that died (`triggerSubject`), with or without the
        // intervening "if" the ability checks as it triggers and as it resolves ("..., you get an experience counter.").
        checkEffect(
          e.effect,
          `${path}.effect`,
          { ...scope, targets: new Map(), triggerSubject: 'permanent' },
          out,
        );
      }
      if (e.interveningIf !== undefined) {
        checkCondition(e.interveningIf, `${path}.interveningIf`, out);
      }
      break;
    case 'delayedLeaves': {
      // CR 603.7, 603.7c (Lucius the Eternal): the permanents are named as the effect resolves; what the delayed ability does is the return of the cards an effect before it exiled.
      checkObjectSelector(e.objects, `${path}.objects`, scope, out);
      const back = e.effect as Extract<Effect, { kind: 'moveToZone' }> | undefined;
      if (
        back?.kind !== 'moveToZone' ||
        back.to !== 'battlefield' ||
        kindOf(back.objects) !== 'moved' ||
        scope.movedAvailable !== true ||
        back.attachTo !== undefined
      ) {
        issue(
          out,
          `${path}.effect`,
          "a delayedLeaves returns the cards an effect before it exiled to the battlefield: a moveToZone of 'moved' to 'battlefield'",
        );
      }
      break;
    }
    case 'delayedLosesControl':
      // CR 603.7, 603.7c (Ray of Command): the permanents are named as the effect resolves; what the delayed ability does names no target and may name the permanent.
      checkObjectSelector(e.objects, `${path}.objects`, scope, out);
      checkEffect(
        e.effect,
        `${path}.effect`,
        { ...scope, targets: new Map(), triggerSubject: 'permanent' },
        out,
      );
      break;
    case 'delayedAttacksPlayerWith':
      // CR 603.7, 603.7c, 508.1b (Okoye): the creature is named as the effect resolves; what the delayed ability does names no target and may name the creature that attacked.
      checkObjectSelector(e.objects, `${path}.objects`, scope, out);
      if (!isOneOf(e.designation, DESIGNATIONS)) {
        issue(out, `${path}.designation`, `designation is one of ${DESIGNATIONS.join(', ')}`);
      }
      checkEffect(
        e.effect,
        `${path}.effect`,
        { ...scope, targets: new Map(), triggerSubject: 'permanent' },
        out,
      );
      break;
    case 'delayedCombatDamage':
      checkObjectSelector(e.objects, `${path}.objects`, scope, out);
      if (e.to !== undefined && !isOneOf(e.to, ['any', 'playerOrPlaneswalker', 'opponent'])) {
        issue(out, `${path}.to`, "to is 'any', 'playerOrPlaneswalker' or 'opponent' when present");
      }
      // The delayed ability triggers when the permanent deals combat damage: its `triggerSubject` is that permanent (the one the effect says "it" of).
      // CR 510.2 (Hunter's Insight): with `to` `playerOrPlaneswalker` the ability reads the combat damage it triggered for ("draw that many cards", `triggerDamage`).
      checkEffect(
        e.effect,
        `${path}.effect`,
        {
          ...scope,
          targets: new Map(),
          triggerSubject: 'permanent',
          ...(e.to === 'playerOrPlaneswalker' ? { triggerDamage: true } : {}),
          // Human Torch (CR 510.2): damage to an opponent names that player and the damage, for "each other opponent" and "that much".
          ...(e.to === 'opponent' ? { triggerDamage: true, triggerPlayer: true } : {}),
        },
        out,
      );
      break;
    case 'delayedCast':
      checkDelayedCast(e, path, scope, out);
      break;
    case 'delayedAttackerPump':
      // CR 603.7 (Jace, Architect of Thought): whole numbers for the change to the attacking creature.
      if (!Number.isInteger(e.power) || !Number.isInteger(e.toughness)) {
        issue(out, path, 'a delayed attacker change gives whole numbers of power and toughness');
      }
      break;
    case 'delayedCopy':
      checkDelayedCopy(e, path, out);
      break;
    case 'spellGainsKeyword':
      // CR 702.44a, 702.44d: the spell whose casting caused the trigger (a `castSpell` trigger or a `delayedCast`) gains Sunburst, and nothing else.
      if (kindOf(e.spell) === 'triggerSubject') {
        checkSubjectRef(e.spell, 'stack', `${path}.spell`, scope, out);
      } else {
        issue(
          out,
          `${path}.spell`,
          'spellGainsKeyword names the spell that was cast (triggerSubject)',
        );
      }
      if (e.keyword?.kind === 'bloodthirst') {
        // CR 702.54a: "Bloodthirst N", N a whole number of 1 or more.
        if (!Number.isInteger(e.keyword.count) || e.keyword.count < 1) {
          issue(out, `${path}.keyword.count`, 'bloodthirst needs a positive integer');
        }
      } else if (e.keyword?.kind !== 'sunburst' && e.keyword?.kind !== 'rebound') {
        issue(
          out,
          `${path}.keyword`,
          'only sunburst, bloodthirst or rebound can be gained by a spell',
        );
      }
      break;
    case 'spellGainsAbility':
      // CR 613.1f, 603.6a (Galea): the spell whose casting caused the trigger gains a triggered ability of its own enters.
      if (kindOf(e.spell) === 'triggerSubject') {
        checkSubjectRef(e.spell, 'stack', `${path}.spell`, scope, out);
      } else {
        issue(
          out,
          `${path}.spell`,
          'spellGainsAbility names the spell that was cast (triggerSubject)',
        );
      }
      if (
        e.ability?.kind !== 'triggered' ||
        e.ability.trigger.kind !== 'entersBattlefield' ||
        !('kind' in e.ability.trigger.what && e.ability.trigger.what.kind === 'this')
      ) {
        issue(
          out,
          `${path}.ability`,
          'a spell gains a triggered ability that triggers when it (this) enters',
        );
      } else {
        scope.checkAbility(e.ability, `${path}.ability`, out);
      }
      break;
    case 'loseLifeManaValue':
      // Issue 97 (Kefka): the spells an earlier `castFree` with `remember` cast.
      if (kindOf(e.spells) !== 'moved') {
        issue(out, `${path}.spells`, "the spells are those an effect before moved ('moved')");
      }
      break;
    case 'extraTurn':
      // CR 500.7: each player the selector names takes an extra turn.
      checkPlayerSelector(e.player, `${path}.player`, scope, out);
      // CR 603.7: the one thing a turn does at its end step that is run: its controller loses the game (Final Fortune).
      if (
        e.atEndStep !== undefined &&
        (e.atEndStep.kind !== 'loseGame' || e.atEndStep.player.kind !== 'you')
      ) {
        issue(out, `${path}.atEndStep`, 'the controller of the effect loses the game');
      }
      break;
    case 'reverseTurnOrder':
      // Aeon Engine: no operands.
      break;
    case 'skipThisTurn':
      if (e.part !== 'drawStep' && e.part !== 'mainPhases' && e.part !== 'combatPhase') {
        issue(out, `${path}.part`, 'part is drawStep, mainPhases or combatPhase');
      }
      break;
    case 'skipNextUntapStep':
    case 'skipTurns':
      // CR 614.10: each player the selector names skips their next turns, or their next untap step.
      checkPlayerSelector(e.player, `${path}.player`, scope, out);
      break;
    case 'controlNextTurn':
      // CR 723.1: one player is controlled, and one player controls them.
      checkPlayerSelector(e.player, `${path}.player`, scope, out);
      checkSinglePlayer(e.player, `${path}.player`, 'controlled player', out);
      if (e.thenExtraTurn !== undefined && e.thenExtraTurn !== true) {
        issue(out, `${path}.thenExtraTurn`, 'thenExtraTurn is true or absent');
      }
      if (e.by !== undefined) {
        checkPlayerSelector(e.by, `${path}.by`, scope, out);
        checkSinglePlayer(e.by, `${path}.by`, 'controlling player', out);
      }
      break;
    case 'sacrificeRandomPile':
      // CR 700.3: at least two piles.
      if (!Number.isInteger(e.piles) || e.piles < 2)
        issue(out, `${path}.piles`, 'at least two piles');
      break;
    case 'planechase':
      if (!['planeswalk', 'chaosEnsues', 'rollPlanarDie'].includes(e.action))
        issue(out, `${path}.action`, 'unknown Planechase action');
      break;
    case 'becomeMonarch':
      // CR 725.3 (D-127): one player becomes the monarch, so the selector names exactly one.
      checkPlayerSelector(e.player, `${path}.player`, scope, out);
      if (namesSeveralPlayers(e.player)) {
        issue(out, `${path}.player`, 'only one player can be the monarch (CR 725.3)');
      }
      break;
    case 'takeInitiative':
      // CR 726.3: one player takes the initiative, so the selector names exactly one.
      checkPlayerSelector(e.player, `${path}.player`, scope, out);
      if (namesSeveralPlayers(e.player)) {
        issue(out, `${path}.player`, 'only one player can have the initiative (CR 726.3)');
      }
      break;
    case 'venture':
      // CR 701.49: any number of players may venture (in APNAP order), into Undercity (CR 701.49d) or into the dungeon they choose (CR 701.49a).
      checkPlayerSelector(e.player, `${path}.player`, scope, out);
      if (e.dungeon !== 'undercity' && e.dungeon !== 'any') {
        issue(out, `${path}.dungeon`, 'the dungeon is undercity or any');
      }
      break;
    case 'cascade':
      // CR 702.85a: no operand; it is the effect of "When you cast this spell" and stands nowhere else.
      if (scope.selfCast !== true) {
        issue(out, path, 'cascade is the effect of a "when you cast this spell" ability only');
      }
      break;
    case 'storm':
      // CR 702.40a (D-129): no operand; it is the effect of "When you cast this spell" and stands nowhere else.
      if (scope.selfCast !== true) {
        issue(out, path, 'storm is the effect of a "when you cast this spell" ability only');
      }
      break;
    case 'replicate':
      // CR 702.56a (D-129): the same, and the card needs a replicate cost (`checkCastFace`).
      if (scope.selfCast !== true) {
        issue(out, path, 'replicate is the effect of a "when you cast this spell" ability only');
      }
      break;
    case 'changeTarget':
      // CR 115.7a (D-181): a target spell or ability on the stack (`supported.ts` wants its slot to say "single target").
      if (kindOf(e.object) === 'target') {
        checkRef(e.object, 'object', `${path}.object`, scope, out);
      } else {
        issue(out, `${path}.object`, 'changeTarget names a target spell or ability');
      }
      // CR 115.7b: the named new target is the ability's source.
      if (e.to !== undefined && kindOf(e.to) !== 'this') {
        issue(out, `${path}.to`, 'changeTarget changes a target to the source of the ability');
      }
      break;
    case 'chooseNewTargets':
      // CR 115.7d: the objects are those on the stack as it resolves, or the target spell `spell` names.
      if (e.spell !== undefined) checkRef(e.spell, 'object', `${path}.spell`, scope, out);
      // Sudden Substitution: "the spell's controller may choose new targets" names the spell the effect asks about.
      if (e.chooser !== undefined) {
        if (e.chooser !== 'spellController') {
          issue(out, `${path}.chooser`, `unknown chooser ${JSON.stringify(e.chooser)}`);
        } else if (e.spell === undefined) {
          issue(out, `${path}.chooser`, 'chooser spellController needs the spell it names');
        }
      }
      break;
    case 'revealTopHighestChangesTargets':
      // Psychic Battle (CR 115.7d): the spell or ability that caused the trigger.
      if (kindOf(e.spell) === 'triggerSubject') {
        checkSubjectRef(e.spell, 'stack', `${path}.spell`, scope, out);
      } else {
        issue(out, `${path}.spell`, 'the spell or ability that chose the targets (triggerSubject)');
      }
      break;
    case 'copySpell':
      // CR 707.10 (D-129): a target spell, or the spell whose casting caused the trigger.
      if (kindOf(e.spell) === 'triggerSubject') {
        checkSubjectRef(e.spell, 'stack', `${path}.spell`, scope, out);
      } else if (kindOf(e.spell) === 'target') {
        checkRef(e.spell, 'object', `${path}.spell`, scope, out);
      } else if (kindOf(e.spell) === 'moved') {
        // Issue 121 (Finale of Promise): "copy each of those spells": the spells a `castCard` with `remember` cast.
        checkRef(e.spell, 'object', `${path}.spell`, scope, out);
      } else if (kindOf(e.spell) === 'thisSpell') {
        // D-230: "you may copy this spell" (Sevinne's Reclamation): the spell that is resolving, so a spell's own text.
        if (scope.owner !== 'spell') {
          issue(
            out,
            `${path}.spell`,
            "'thisSpell' is the spell that is resolving: a spell's own text",
          );
        }
      } else {
        issue(
          out,
          `${path}.spell`,
          'copySpell names a target spell, or the spell that was cast (triggerSubject)',
        );
      }
      if (!isOneOf(e.newTargets, ['may', 'no'])) {
        issue(out, `${path}.newTargets`, 'newTargets is "may" or "no"');
      }
      // D-337 (CR 707.10): how many copies, an amount of the game as the effect resolves (zero makes none).
      if (e.count !== undefined) checkAmount(e.count, `${path}.count`, scope, out);
      // D-438 (CR 707.10, 707.10e): "for each other creature you control that the spell could target", each copy aimed at one of them; nobody chooses, and a count says nothing then.
      if (e.forEach !== undefined) {
        checkFilter(e.forEach, `${path}.forEach`, out);
        if (e.newTargets !== 'no') {
          issue(
            out,
            `${path}.newTargets`,
            'a copy for each object has the target the effect gives it: newTargets is "no"',
          );
        }
        if (e.count !== undefined) {
          issue(out, `${path}.count`, 'a copy for each object has no count of its own');
        }
        if (
          scope.triggerPlayer !== true &&
          filterSome(e.forEach, (f) => f.controller === 'triggerPlayer')
        ) {
          issue(
            out,
            `${path}.forEach`,
            "'triggerPlayer' needs a trigger whose event is about a player",
          );
        }
        if (filterSome(e.forEach, (f) => f.zone !== undefined && f.zone !== 'battlefield')) {
          issue(
            out,
            `${path}.forEach`,
            'the objects a copy of a spell is aimed at are permanents on the battlefield',
          );
        }
      }
      // Radiant Performer (CR 707.10e, 115.3): a copy for each other permanent and player the target spell or ability could target; nobody chooses.
      if (e.forEachOtherTarget !== undefined) {
        if (
          e.forEachOtherTarget !== true ||
          kindOf(e.spell) !== 'target' ||
          e.newTargets !== 'no' ||
          e.count !== undefined ||
          e.forEach !== undefined ||
          e.copier !== undefined ||
          e.newTarget !== undefined ||
          e.chooseAndPay !== undefined ||
          e.chooseOne !== undefined ||
          e.permanentGains !== undefined ||
          e.except !== undefined ||
          e.bothGain !== undefined
        ) {
          issue(
            out,
            `${path}.forEachOtherTarget`,
            'a copy for each other permanent and player is made for a target spell or ability, newTargets "no", with no count, forEach, copier, newTarget, chooseAndPay, chooseOne, permanentGains, except or bothGain',
          );
        }
      }
      // Feather, Radiant Arbiter (CR 707.10e, 601.2h): the controller chooses which permanents the spell of the trigger could target and pays the mana of `cost` for each, then a copy is made for each.
      if (e.chooseAndPay !== undefined) {
        const pay = e.chooseAndPay;
        checkFilter(pay.filter, `${path}.chooseAndPay.filter`, out);
        if (filterSome(pay.filter, (f) => f.zone !== undefined && f.zone !== 'battlefield')) {
          issue(
            out,
            `${path}.chooseAndPay.filter`,
            'the objects a copy of a spell is aimed at are permanents on the battlefield',
          );
        }
        if (
          !Array.isArray(pay.cost) ||
          pay.cost.length === 0 ||
          pay.cost.some((s) => typeof s !== 'string' || !/^(?:\d+|[WUBRGC])$/u.test(s))
        ) {
          issue(
            out,
            `${path}.chooseAndPay.cost`,
            'cost is the mana symbols of one payment: numbers and colors',
          );
        }
        if (
          e.newTargets !== 'no' ||
          e.count !== undefined ||
          e.forEach !== undefined ||
          e.copier !== undefined ||
          e.newTarget !== undefined ||
          e.permanentGains !== undefined ||
          kindOf(e.spell) !== 'triggerSubject'
        ) {
          issue(
            out,
            `${path}.chooseAndPay`,
            'a copy for each chosen object is made for the spell of the trigger (triggerSubject), newTargets "no", with no count, forEach, copier, newTarget or permanentGains',
          );
        }
      }
      // Exterminator Magmarch (CR 707.10e): the controller chooses one permanent the spell of the trigger could target, and one copy is made for it.
      if (e.chooseOne !== undefined) {
        checkFilter(e.chooseOne.filter, `${path}.chooseOne.filter`, out);
        if (
          filterSome(e.chooseOne.filter, (f) => f.zone !== undefined && f.zone !== 'battlefield')
        ) {
          issue(
            out,
            `${path}.chooseOne.filter`,
            'the objects a copy of a spell is aimed at are permanents on the battlefield',
          );
        }
        if (
          e.newTargets !== 'no' ||
          e.count !== undefined ||
          e.forEach !== undefined ||
          e.copier !== undefined ||
          e.newTarget !== undefined ||
          e.permanentGains !== undefined ||
          e.chooseAndPay !== undefined ||
          kindOf(e.spell) !== 'triggerSubject'
        ) {
          issue(
            out,
            `${path}.chooseOne`,
            'a copy for the one chosen object is made for the spell of the trigger (triggerSubject), newTargets "no", with no count, forEach, copier, newTarget, permanentGains or chooseAndPay',
          );
        }
      }
      // Issue 144 (CR 707.10e): "The copy targets that token.": one copy of the spell of the trigger, aimed at what the effect before it made.
      if (e.newTarget !== undefined) {
        if (kindOf(e.newTarget) !== 'moved') {
          issue(
            out,
            `${path}.newTarget`,
            "the object the copy targets is the 'moved' of an earlier effect",
          );
        } else {
          checkRef(e.newTarget, 'object', `${path}.newTarget`, scope, out);
        }
        if (
          e.newTargets !== 'no' ||
          e.count !== undefined ||
          e.forEach !== undefined ||
          e.copier !== undefined ||
          kindOf(e.spell) !== 'triggerSubject'
        ) {
          issue(
            out,
            `${path}.newTarget`,
            'a copy that targets an object is one copy of the spell of the trigger (triggerSubject), newTargets "no", with no count, forEach or copier',
          );
        }
      }
      // Nalfeshnee (CR 707.10f, 613.1f): what the token a copy of a permanent spell becomes has; one copy of the spell of the trigger.
      if (e.permanentGains !== undefined) {
        if (
          !Array.isArray(e.permanentGains) ||
          e.permanentGains.length === 0 ||
          e.count !== undefined ||
          e.forEach !== undefined ||
          e.copier !== undefined ||
          e.newTarget !== undefined ||
          (kindOf(e.spell) !== 'triggerSubject' && kindOf(e.spell) !== 'target')
        ) {
          issue(
            out,
            `${path}.permanentGains`,
            'permanentGains is a list of abilities of the one copy of the spell of the trigger (triggerSubject) or of a target spell, with no count, forEach, copier or newTarget',
          );
        } else {
          e.permanentGains.forEach((a, i) => {
            scope.checkAbility(a, `${path}.permanentGains[${i}]`, out);
          });
        }
      }
      // Donal, Herald of Wings (CR 707.9b, 707.10): exceptions to the copiable values of the one copy of the spell of the trigger.
      if (e.except !== undefined) {
        const ex = e.except as {
          setPt?: { power?: unknown; toughness?: unknown };
          addSubtypes?: unknown;
          notLegendary?: unknown;
        };
        if (
          typeof ex !== 'object' ||
          ex === null ||
          (ex.setPt === undefined &&
            ex.addSubtypes === undefined &&
            ex.notLegendary === undefined) ||
          e.count !== undefined ||
          e.forEach !== undefined ||
          e.copier !== undefined ||
          e.newTarget !== undefined ||
          e.chooseAndPay !== undefined ||
          e.chooseOne !== undefined ||
          kindOf(e.spell) !== 'triggerSubject'
        ) {
          issue(
            out,
            `${path}.except`,
            'except is a non-empty set of exceptions of the one copy of the spell of the trigger (triggerSubject), with no count, forEach, copier, newTarget, chooseAndPay or chooseOne',
          );
        } else {
          if (
            ex.setPt !== undefined &&
            (!Number.isInteger(ex.setPt.power) || !Number.isInteger(ex.setPt.toughness))
          ) {
            issue(out, `${path}.except.setPt`, 'setPt is a whole power and a whole toughness');
          }
          if (
            ex.addSubtypes !== undefined &&
            (!Array.isArray(ex.addSubtypes) ||
              ex.addSubtypes.length === 0 ||
              ex.addSubtypes.some((t) => typeof t !== 'string'))
          ) {
            issue(out, `${path}.except.addSubtypes`, 'addSubtypes is a non-empty list of subtypes');
          }
          if (ex.notLegendary !== undefined && ex.notLegendary !== true) {
            issue(out, `${path}.except.notLegendary`, 'notLegendary is true or absent');
          }
        }
      }
      // Spinerock Tyrant (CR 707.10, 613.1f): the keywords the spell of the trigger and its one copy gain.
      if (e.bothGain !== undefined) {
        if (
          !Array.isArray(e.bothGain) ||
          e.bothGain.length === 0 ||
          e.bothGain.some((k) => !GRANTABLE_KEYWORDS.includes(k?.kind)) ||
          e.forEach !== undefined ||
          e.copier !== undefined ||
          e.newTarget !== undefined ||
          e.chooseAndPay !== undefined ||
          e.chooseOne !== undefined ||
          kindOf(e.spell) !== 'triggerSubject'
        ) {
          issue(
            out,
            `${path}.bothGain`,
            'bothGain is a list of keywords without parameters for the spell of the trigger (triggerSubject) and its copy, with no forEach, copier, newTarget, chooseAndPay or chooseOne',
          );
        }
      }
      if (
        e.copier !== undefined &&
        e.copier !== 'triggerPlayer' &&
        e.copier !== 'opponent' &&
        e.copier !== 'chooser'
      ) {
        issue(out, `${path}.copier`, 'copier is "triggerPlayer", "opponent" or "chooser"');
      } else if (e.copier === 'chooser') {
        // CR 101.4, 707.10 (Tempt with Mayhem): the copy of a spell (a target, or the one the trigger is about) belongs to the player a `playersMay` asked; no group of copies.
        if (e.forEach !== undefined) {
          issue(out, `${path}.copier`, 'the player asked copies the spell, with no forEach');
        }
      } else if (e.copier === 'opponent') {
        // D-665 (CR 702.144a): "choose an opponent. That player copies the spell": one copy of the spell of the trigger, with no group of copies.
        if (e.forEach !== undefined || kindOf(e.spell) !== 'triggerSubject') {
          issue(
            out,
            `${path}.copier`,
            'an opponent copies the spell of the trigger (triggerSubject), one copy, with no forEach',
          );
        }
      } else if (e.copier !== undefined && kindOf(e.spell) !== 'triggerSubject') {
        issue(
          out,
          `${path}.copier`,
          'the player a copy belongs to is the one who cast the spell of the trigger (triggerSubject)',
        );
      }
      break;
    case 'exileOnResolve':
      // D-439 (CR 614.1a, 608.2n): the spell whose casting caused the trigger.
      if (kindOf(e.spell) === 'triggerSubject') {
        checkSubjectRef(e.spell, 'stack', `${path}.spell`, scope, out);
      } else {
        issue(
          out,
          `${path}.spell`,
          'exileOnResolve names the spell that was cast (triggerSubject)',
        );
      }
      // Issue 121: "exiled with this artifact": only an ability of a permanent remembers what it exiles.
      if (e.linked !== undefined) {
        if (e.linked !== true) issue(out, `${path}.linked`, 'linked must be true when present');
        if (scope.owner !== 'ability') {
          issue(
            out,
            `${path}.linked`,
            'only an ability of a permanent can link what it exiles to it',
          );
        }
      }
      break;
    case 'doubleSpellX':
      // CR 107.3 (Unbound Flourishing): the spell whose casting caused the trigger.
      if (kindOf(e.spell) === 'triggerSubject') {
        checkSubjectRef(e.spell, 'stack', `${path}.spell`, scope, out);
      } else {
        issue(out, `${path}.spell`, 'doubleSpellX names the spell that was cast (triggerSubject)');
      }
      break;
    case 'returnThisSpellToHand':
      // CR 608.2n: the spell's own text, the card that finishes resolving goes to its owner's hand.
      if (scope.owner !== 'spell') {
        issue(
          out,
          path,
          "returnThisSpellToHand is only valid in spell text (it returns 'this spell')",
        );
      }
      break;
    case 'exileSpellWithTimeCounters':
      // D-651 (CR 608.2n, 122.1): the spell's own text; a whole number of counters of 1 or more.
      if (scope.owner !== 'spell') {
        issue(
          out,
          path,
          "exileSpellWithTimeCounters is only valid in spell text (it exiles 'this spell')",
        );
      }
      if (!Number.isSafeInteger(e.count) || e.count < 1) {
        issue(out, `${path}.count`, 'the number of time counters is a positive whole number');
      }
      if (e.counter !== undefined && (typeof e.counter !== 'string' || e.counter === '')) {
        issue(out, `${path}.counter`, 'the kind of counter is a name');
      }
      break;
    case 'copyStackObjects':
      // Ulalek, Fused Atrocity (CR 707.10, 707.10c): the spells, or the other abilities, of the controller on the stack.
      if (!isOneOf(e.what, ['spells', 'abilities'])) {
        issue(out, `${path}.what`, 'what is "spells" or "abilities"');
      }
      if (!isOneOf(e.newTargets, ['may', 'no'])) {
        issue(out, `${path}.newTargets`, 'newTargets is "may" or "no"');
      }
      break;
    case 'unearth':
      // CR 702.84a: no operand; it is the effect of an ability that functions from the graveyard and stands nowhere else.
      if (scope.fromGraveyard !== true) {
        issue(
          out,
          path,
          'unearth is the effect of an ability that functions from the graveyard only',
        );
      }
      break;
    case 'ringTempts':
      // CR 701.54a (D-196): no operand; the Ring tempts the controller of the effect.
      break;
    case 'createEmblem':
      // CR 114.1, 114.4 (D-201): an emblem can have static, triggered or activated abilities that work from the command zone: at least one, and no other kind.
      if (!Array.isArray(e.abilities) || e.abilities.length === 0) {
        issue(out, `${path}.abilities`, 'an emblem has at least one ability');
      } else {
        e.abilities.forEach((a, i) => {
          if (a?.kind !== 'static' && a?.kind !== 'triggered' && a?.kind !== 'activated') {
            issue(
              out,
              `${path}.abilities[${i}]`,
              `an emblem has static, triggered and activated abilities, not ${kindOf(a)}`,
            );
          } else {
            scope.checkAbility(a, `${path}.abilities[${i}]`, out);
          }
        });
      }
      if (e.player !== undefined) checkPlayerSelector(e.player, `${path}.player`, scope, out);
      if (typeof e.text !== 'string') issue(out, `${path}.text`, 'the emblem needs its text');
      break;
    case 'empowerJace':
      // CR 701.71a (D-201): N loyalty counters, a positive whole number, or an amount read as the effect resolves (CR 107.3c, 608.2h).
      if (typeof e.amount !== 'number') {
        checkAmount(e.amount, `${path}.amount`, scope, out);
      } else if (!isCount(e.amount) || e.amount < 1) {
        issue(
          out,
          `${path}.amount`,
          'Empower Jace puts a positive whole number of loyalty counters',
        );
      }
      break;
    case 'populate':
      // CR 701.36 (D-627), 110.5b: `tapped` is true or left out.
      if (e.tapped !== undefined && e.tapped !== true) {
        issue(out, `${path}.tapped`, 'tapped is true or left out');
      }
      break;
    case 'bolster':
      // CR 701.39a: N +1/+1 counters.
      checkAmount(e.count, `${path}.count`, scope, out);
      break;
    case 'distributeCountersAmong':
      // CR 608.2d: counters of a kind among a group of objects the player chooses among as the effect resolves.
      if (typeof e.counter !== 'string' || e.counter.length === 0) {
        issue(out, `${path}.counter`, 'distributeCountersAmong names a kind of counter');
      }
      checkAmount(e.count, `${path}.count`, scope, out);
      if (kindOf(e.among) !== 'each') {
        issue(out, `${path}.among`, 'distributeCountersAmong names a group (each)');
      } else {
        checkObjectSelector(e.among, `${path}.among`, scope, out);
      }
      break;
    case 'blight':
      // CR 701.68a: "Blight 1" as an instruction: a positive number of -1/-1 counters.
      if (!isCount(e.count) || e.count < 1) {
        issue(out, `${path}.count`, 'blight puts a positive whole number of -1/-1 counters');
      }
      break;
    case 'loyaltyTimesThisTurn':
      // CR 606.3 (Kaito, Dancing Shadow): a number of activations of 2 or more, for the permanent with the ability.
      if (!isCount(e.times) || e.times < 2) {
        issue(out, `${path}.times`, 'times is a whole number of 2 or more');
      }
      if (scope.owner !== 'ability') {
        issue(out, path, 'loyaltyTimesThisTurn is the effect of an ability of a permanent');
      }
      break;
    case 'yourPlaneswalkersLoyaltyTimesThisTurn':
      // CR 606.3 (Urza Assembles the Titans): a number of activations of 2 or more, for each planeswalker the controller controls.
      if (!isCount(e.times) || e.times < 2) {
        issue(out, `${path}.times`, 'times is a whole number of 2 or more');
      }
      break;
    case 'turnManaTrigger': {
      // CR 605.1b: mana of fixed types for whoever taps a permanent of the battlefield that matches.
      if (
        !Array.isArray(e.mana) ||
        e.mana.length === 0 ||
        !e.mana.every((m) => ['W', 'U', 'B', 'R', 'G', 'C'].includes(m))
      ) {
        issue(out, `${path}.mana`, 'turnManaTrigger adds one or more mana of fixed types');
      }
      checkFilter(e.what, `${path}.what`, out);
      break;
    }
    case 'forgetLoyaltyActivations':
      if (kindOf(e.objects) !== 'each') {
        issue(out, `${path}.objects`, 'forgetLoyaltyActivations names a group (each)');
      } else {
        checkObjectSelector(e.objects, `${path}.objects`, scope, out);
      }
      break;
    case 'moveCounterFromThis':
      // CR 122.1: a kind of counter, a positive whole number of them, and the permanent they go on.
      if (typeof e.counter !== 'string' || e.counter === '') {
        issue(out, `${path}.counter`, 'moveCounterFromThis names a kind of counter');
      }
      if (!isCount(e.count) || e.count < 1) {
        issue(
          out,
          `${path}.count`,
          'moveCounterFromThis moves a positive whole number of counters',
        );
      }
      // The permanent the counters go on: the one the trigger is about (the engine reads `triggerSubject` only where a node says so) or a target.
      if (kindOf(e.to) === 'triggerSubject') {
        checkSubjectRef(e.to as ObjectRef, 'permanent', `${path}.to`, scope, out);
      } else {
        checkObjectSelector(e.to, `${path}.to`, scope, out);
      }
      break;
    case 'moveCountersOnto':
      // CR 122.1 (issue 230): a kind of counter and the permanents it moves onto.
      if (typeof e.counter !== 'string' || e.counter === '') {
        issue(out, `${path}.counter`, 'moveCountersOnto names a kind of counter');
      }
      checkFilter(e.to, `${path}.to`, out);
      break;
    case 'damageCantBePreventedThisTurn':
      // CR 615.12: no parameters.
      break;
    case 'spellsCantBeCounteredThisTurn':
      // CR 101.2: the filter of the spells, as they are on the stack.
      if (e.spells === undefined) {
        issue(out, `${path}.spells`, 'spellsCantBeCounteredThisTurn needs a filter of the spells');
      } else {
        checkFilter(e.spells, `${path}.spells`, out);
      }
      break;
    case 'additionalLandDropThisTurn':
      // CR 305.2: a positive whole number of additional land plays.
      if (typeof e.count === 'number' ? !isCount(e.count) || e.count < 1 : e.count === undefined) {
        issue(
          out,
          `${path}.count`,
          'additionalLandDropThisTurn adds a positive whole number of land plays',
        );
      } else if (typeof e.count !== 'number') {
        // CR 107.3a: "play X additional lands": an amount read as the effect runs.
        checkAmount(e.count, `${path}.count`, scope, out);
      }
      break;
    case 'amass':
      // CR 701.47a (D-367): N +1/+1 counters and the creature type of the token and of the change; the type is a creature type (an Army is a creature).
      checkAmount(e.count, `${path}.count`, scope, out);
      if (typeof e.subtype !== 'string' || e.subtype === '') {
        issue(out, `${path}.subtype`, 'amass names a creature type');
      } else if (isNonCreatureSubtype(e.subtype)) {
        issue(
          out,
          `${path}.subtype`,
          `${e.subtype} is not a creature type, which is all an Army can be`,
        );
      }
      break;
    case 'exileIfDiesThisTurn':
      checkObjectSelector(e.objects, `${path}.objects`, scope, out);
      if (e.ifDamageDealt !== undefined && e.ifDamageDealt !== true) {
        issue(out, `${path}.ifDamageDealt`, 'ifDamageDealt must be true when present');
      }
      break;
    case 'shuffleEnteringFromExileThisTurn':
      // CR 614.1a: no operand.
      break;
    case 'exileYourCardsInsteadOfGraveyardThisTurn':
      // CR 614.1a: no operand; the cards of the controller of the effect.
      break;
    case 'exileInsteadOfGraveyardThisTurn':
      // CR 614.1a: the permanents the replacement covers, read as they are on the battlefield: the filter names no zone.
      if (e.what === undefined) {
        issue(
          out,
          `${path}.what`,
          'exileInsteadOfGraveyardThisTurn needs a filter of the permanents',
        );
      } else {
        checkFilter(e.what, `${path}.what`, out);
        if (e.what.zone !== undefined) {
          issue(out, `${path}.what.zone`, 'exileInsteadOfGraveyardThisTurn names no zone');
        }
      }
      if (e.returnAtNextEndStep !== undefined && e.returnAtNextEndStep !== true) {
        issue(out, `${path}.returnAtNextEndStep`, 'returnAtNextEndStep must be true when present');
      }
      break;
    case 'exileIfLeaves':
      // CR 614.1a (D-459): the object is what the effect before it put onto the battlefield.
      if (kindOf(e.objects) !== 'moved') {
        issue(
          out,
          `${path}.objects`,
          "exileIfLeaves names the objects an earlier effect moved ('moved')",
        );
      } else {
        checkRef(e.objects, 'object', `${path}.objects`, scope, out);
      }
      break;
    case 'myriad':
      // CR 702.116a: the effect of the triggered ability the keyword stands for, which the engine writes; a card says "Myriad".
      issue(out, path, "myriad is the engine's own effect for the keyword Myriad");
      break;
    case 'delayedSacrifice':
      // CR 701.54c (D-196): the effect of the third ability of the Ring, which the engine writes; a card says "the Ring tempts you".
      issue(out, path, "delayedSacrifice is part of the engine's own abilities of the Ring");
      break;
    case 'encore':
      // CR 702.141a (D-185): no operand; it is the effect of an ability that functions from the graveyard (the card is its source) and stands nowhere else.
      if (scope.fromGraveyard !== true) {
        issue(
          out,
          path,
          'encore is the effect of an ability that functions from the graveyard only',
        );
      }
      break;
    case 'exile':
      // D-135: "you may exile it": the card the source became (as `moveToZone` reads it).
      if (kindOf(e.objects) === 'thisCard') {
        if (scope.owner !== 'ability') {
          issue(out, `${path}.objects`, "'thisCard' is only valid in abilities");
        }
      } else if (kindOf(e.objects) === 'triggerCard') {
        // D-230: "exile it" of a dies trigger: the card the permanent became in the graveyard.
        if (scope.triggerSubject !== 'permanent') {
          issue(out, `${path}.objects`, "'triggerCard' needs a trigger about a permanent");
        }
      } else if (kindOf(e.objects) === 'triggerSubject') {
        // D-206 (CR 701.9a): "Whenever you discard a card, you may exile that card from your graveyard": the card the trigger is about. Lady Loki (CR 601.2i, 406.1): "whenever you cast
        // your first instant, sorcery, or Villain spell each turn, exile it": the spell the trigger is about, which is on the stack.
        checkSubjectRef(
          e.objects as ObjectRef,
          scope.triggerSubject === 'stack' ? 'stack' : 'permanent',
          `${path}.objects`,
          scope,
          out,
        );
      } else {
        checkObjectSelector(e.objects, `${path}.objects`, scope, out);
      }
      if (e.alsoMoved !== undefined && e.alsoMoved !== true) {
        issue(out, `${path}.alsoMoved`, 'alsoMoved must be true when present');
      }
      // Ghastly Conscription (CR 406.3): "in a face-down pile".
      if (e.faceDown !== undefined) {
        if (
          e.faceDown !== true ||
          e.linked !== undefined ||
          e.until !== undefined ||
          e.atRandom !== undefined ||
          e.alsoMoved !== undefined
        ) {
          issue(
            out,
            `${path}.faceDown`,
            'faceDown is true, with no linked, until, atRandom or alsoMoved',
          );
        }
      }
      // D-139, CR 607.2a: "exiled with this creature": only an ability of a permanent remembers what it exiles.
      if (e.linked !== undefined) {
        if (e.linked !== true) issue(out, `${path}.linked`, 'linked must be true when present');
        if (scope.owner !== 'ability') {
          issue(
            out,
            `${path}.linked`,
            'only an ability of a permanent can link what it exiles to it',
          );
        }
      }
      // Issue 121: "at random": one card of an `each` selector.
      if (e.atRandom !== undefined) {
        if (e.atRandom !== true)
          issue(out, `${path}.atRandom`, 'atRandom must be true when present');
        if (kindOf(e.objects) !== 'each') {
          issue(
            out,
            `${path}.objects`,
            "an exile at random picks one of an 'each' selector's objects",
          );
        }
      }
      // Tinybones, Bauble Burglar (CR 400.7): "exile it from their graveyard".
      if (e.fromZone !== undefined && e.fromZone !== 'graveyard') {
        issue(out, `${path}.fromZone`, "fromZone is 'graveyard' when present");
      }
      // Issue 97 (Kefka): one pick for each owner of the objects.
      if (e.perOwner !== undefined && (e.perOwner !== true || e.atRandom !== true)) {
        issue(out, `${path}.perOwner`, 'perOwner is true, only with atRandom');
      }
      // D-149, CR 610.3: "until this enchantment leaves the battlefield": only an ability of a permanent can leave it.
      if (e.until !== undefined) {
        if (
          e.until !== 'sourceLeaves' &&
          e.until !== 'opponentBecomesMonarch' &&
          e.until !== 'targetLeaves'
        ) {
          issue(out, `${path}.until`, `unknown end ${JSON.stringify(e.until)}`);
        }
        if (e.until === 'targetLeaves') {
          // CR 610.3, 115.1: the permanent the exile lasts for is another target of the spell or ability.
          if (e.untilTarget === undefined || kindOf(e.untilTarget) !== 'target') {
            issue(
              out,
              `${path}.untilTarget`,
              "'targetLeaves' names a target of the spell or ability",
            );
          } else {
            checkRef(e.untilTarget, 'object', `${path}.untilTarget`, scope, out);
          }
        } else if (e.untilTarget !== undefined) {
          issue(out, `${path}.untilTarget`, "untilTarget is only for until 'targetLeaves'");
        }
        if (scope.owner !== 'ability' && e.until !== 'targetLeaves') {
          issue(
            out,
            `${path}.until`,
            'only an ability of a permanent can last until it leaves the battlefield',
          );
        }
        if (kindOf(e.objects) === 'thisCard') {
          issue(out, `${path}.objects`, "'thisCard' is not exiled until the permanent leaves");
        }
      }
      break;
    case 'tapForEachOpponent': {
      // Nihiloor (CR 603.12, 608.2d): the permanents tapped are the controller's own, chosen as the effect resolves; each makes one reflexive ability that carries it.
      checkFilter(e.filter, `${path}.filter`, out);
      const r = e.reflexive;
      if (
        r?.kind !== 'reflexive' ||
        r.carriesMoved !== true ||
        r.ifMoved !== undefined ||
        r.ifThisWay !== undefined ||
        r.afterPayment !== undefined ||
        r.modes !== undefined ||
        r.interveningIf !== undefined
      ) {
        issue(
          out,
          `${path}.reflexive`,
          'the reflexive ability of each permanent tapped carries it (carriesMoved) and has no other option',
        );
        break;
      }
      checkEffect(
        r,
        `${path}.reflexive`,
        { ...scope, mayAvailable: true, movedAvailable: true },
        out,
      );
      break;
    }
    case 'tap':
      if (kindOf(e.objects) === 'choose') {
        checkChooseTap(e.objects as ChooseSelector, `${path}.objects`, scope, out);
      } else {
        // Charismatic Conqueror: "they may tap that permanent" names the permanent whose entering caused the trigger (CR 603.2).
        checkAffectedObjects(e.objects as ObjectSelector, `${path}.objects`, scope, out);
      }
      break;
    case 'untap':
      if (kindOf(e.objects) === 'choose') {
        checkChooseUntap(e.objects as ChooseSelector, `${path}.objects`, scope, out);
      } else {
        // CR 701.26a (Captain America, Living Legend: "untap it") and Tiller Engine (CR 603.2): the permanent a trigger is about, besides a selector.
        checkAffectedObjects(e.objects as ObjectSelector, `${path}.objects`, scope, out);
      }
      break;
    case 'removeAllPlayerCounters':
    case 'removeAllRadCounters':
    case 'resolveRadiation':
      checkPlayerSelector(e.player, `${path}.player`, scope, out);
      break;
    case 'moveCounter':
      // CR 122.5: both permanents are targets of the ability (or the permanent with it), as for `moveAllCounters`; the first may be several (`each`).
      checkObjectSelector(e.from, `${path}.from`, scope, out);
      // CR 122.5, 603.2 (Agent's Toolkit): "onto that creature" of "whenever a creature you control enters" is the permanent the trigger is about.
      if (kindOf(e.to) === 'triggerSubject')
        checkSubjectRef(e.to, 'permanent', `${path}.to`, scope, out);
      else checkRef(e.to, 'object', `${path}.to`, scope, out);
      if (e.anyNumber !== undefined && e.anyNumber !== true) {
        issue(out, `${path}.anyNumber`, 'anyNumber must be true');
      }
      if (e.counter !== undefined && (typeof e.counter !== 'string' || e.counter === '')) {
        issue(out, `${path}.counter`, 'moveCounter names a kind of counter');
      }
      break;
    case 'addChosenCounters':
      checkObjectSelector(e.objects, `${path}.objects`, scope, out);
      break;
    case 'removeChosenCounters':
      // CR 122.1, 608.2d: the permanents the counters may come off, and at most `upTo` of them.
      checkObjectSelector(e.objects, `${path}.objects`, scope, out);
      if (e.upTo !== undefined && (!isCount(e.upTo) || e.upTo < 1)) {
        issue(out, `${path}.upTo`, 'upTo must be a positive integer');
      }
      if (e.counter !== undefined && (typeof e.counter !== 'string' || e.counter === '')) {
        issue(out, `${path}.counter`, 'removeChosenCounters names a kind of counter');
      }
      if (e.required !== undefined && (e.required !== true || e.upTo === undefined)) {
        issue(out, `${path}.required`, 'required must be true, and needs upTo');
      }
      if (
        e.exactly !== undefined &&
        (e.exactly !== true || e.upTo === undefined || e.counter === undefined)
      ) {
        issue(out, `${path}.exactly`, 'exactly must be true, and needs upTo and counter');
      }
      break;
    case 'moveAllCounters':
      // CR 122.1: both permanents are targets of the ability (or the triggering permanent), as for a copy that names its original.
      checkRef(e.from, 'object', `${path}.from`, scope, out);
      checkRef(e.to, 'object', `${path}.to`, scope, out);
      break;
    case 'putCountersOf':
      // CR 122.1, 113.7a (Zack Fair): the permanent whose counters are copied is `this` or the permanent the cost sacrificed, last-known information once it is gone.
      if (kindOf(e.from) === 'sacrificedCost') checkSacrificedCost(`${path}.from`, scope, out);
      else if (kindOf(e.from) === 'triggerSubject') {
        // CR 603.10a, 113.7a (Resourceful Defense): the permanent a leaves-the-battlefield trigger is about, as it last was.
        checkSubjectRef(e.from, 'permanent', `${path}.from`, scope, out);
      } else if (kindOf(e.from) !== 'this') {
        issue(
          out,
          `${path}.from`,
          "putCountersOf takes the counters of 'this', 'sacrificedCost' or 'triggerSubject'",
        );
      }
      checkRef(e.to, 'object', `${path}.to`, scope, out);
      break;
    case 'removeAllCounters':
      checkObjectSelector(e.objects, `${path}.objects`, scope, out);
      // Coalition Relic (issue 114, CR 122.1): "remove all charge counters": the kind, a non-empty name, when the effect names one.
      if (e.counter !== undefined && (typeof e.counter !== 'string' || e.counter === '')) {
        issue(out, `${path}.counter`, 'counter name must be non-empty');
      }
      // Lily Bowen: "remove all but one +1/+1 counter": how many stay, a whole number of 1 or more.
      if (e.keep !== undefined && (!isCount(e.keep) || e.keep < 1)) {
        issue(out, `${path}.keep`, 'keep is a whole number of 1 or more');
      }
      break;
    case 'counter':
      // CR 701.6 (Planar Chaos): "counter that spell" of a trigger about a spell: the triggering spell (`triggerSubject`); anything else is a selector.
      if (kindOf(e.objects) === 'triggerSubject') {
        checkSubjectRef(e.objects as ObjectRef, 'stack', `${path}.objects`, scope, out);
      } else {
        checkObjectSelector(e.objects, `${path}.objects`, scope, out);
      }
      if (
        e.bottomInstead !== undefined &&
        (e.bottomInstead !== true || e.exileInstead !== undefined)
      ) {
        issue(out, `${path}.bottomInstead`, 'bottomInstead is true, and not with exileInstead');
      }
      if (
        e.topOrBottomInstead !== undefined &&
        (e.topOrBottomInstead !== true ||
          e.exileInstead !== undefined ||
          e.bottomInstead !== undefined)
      ) {
        issue(
          out,
          `${path}.topOrBottomInstead`,
          'topOrBottomInstead is true, and not with exileInstead or bottomInstead',
        );
      }
      // Memory Lapse, Remand (CR 701.6a, 614.1a): where the spell goes instead of the graveyard, one place only.
      for (const key of ['topInstead', 'handInstead'] as const) {
        if (e[key] === undefined) continue;
        const others = [
          'exileInstead',
          'bottomInstead',
          'topOrBottomInstead',
          key === 'topInstead' ? 'handInstead' : 'topInstead',
        ] as const;
        if (e[key] !== true || others.some((other) => e[other] !== undefined)) {
          issue(out, `${path}.${key}`, `${key} is true, and the spell goes to one place only`);
        }
      }
      break;
    case 'putTopFaceDown':
      // CR 708.3: a positive whole number of cards, turned face down as Cybermen.
      checkPlayerSelector(e.player, `${path}.player`, scope, out);
      if (!Number.isSafeInteger(e.count) || e.count < 1) {
        issue(out, `${path}.count`, 'count is a whole number of at least 1');
      }
      if (e.as !== 'cyberman') issue(out, `${path}.as`, "as is 'cyberman'");
      break;
    case 'turnFaceDown':
      if (e.as !== undefined && e.as !== 'cyberman') {
        issue(out, `${path}.as`, "as is 'cyberman' when present");
      }
      checkObjectSelector(e.objects, `${path}.objects`, scope, out);
      break;
    case 'reselectAttack':
    case 'transform':
      checkObjectSelector(e.objects, `${path}.objects`, scope, out);
      break;
    case 'moveToZone': {
      // CR 701.13 (Negative Zone Portal): "at random" picks one of the objects a plain selector names.
      if (
        e.atRandom !== undefined &&
        (e.atRandom !== true ||
          e.objects.kind === 'choose' ||
          e.random !== undefined ||
          e.player !== undefined)
      ) {
        issue(
          out,
          `${path}.atRandom`,
          'atRandom is true, with no choose selector, no random and no player',
        );
      }
      // CR 110.2a (The Beamtown Bullies): "under their control": one player takes the permanents put onto the battlefield, instead of the controller or the owner.
      if (e.controlledBy !== undefined) {
        checkPlayerSelector(e.controlledBy, `${path}.controlledBy`, scope, out);
        checkSinglePlayer(
          e.controlledBy,
          `${path}.controlledBy`,
          'the player who controls it',
          out,
        );
        if (e.to !== 'battlefield' || e.objects.kind === 'choose' || e.controller !== undefined) {
          issue(
            out,
            `${path}.controlledBy`,
            'controlledBy is for a selector that is not choose put onto the battlefield, with no controller',
          );
        }
      }
      // D-655 (CR 401.4): "in a random order" is for several cards put at the bottom of a library at once.
      // Ghastly Conscription (CR 701.24, 701.40e): "shuffle that pile, then manifest those cards": the same, for cards put onto the battlefield as manifested creatures.
      if (
        e.random !== undefined &&
        (e.random !== true ||
          !(
            (e.to === 'library' && e.position === 'bottom') ||
            (e.to === 'battlefield' && e.faceDownAs === 'manifest')
          ))
      ) {
        issue(
          out,
          `${path}.random`,
          "random is true, with to 'library' and position 'bottom', or with to 'battlefield' and faceDownAs 'manifest'",
        );
      }
      // Muse Vortex (CR 401.4, 400.7): "put the exiled instant and sorcery cards ... into your hand and the rest on the bottom of your library in a random order": a split of the cards an
      // earlier effect moved, still in exile.
      if (e.restToBottomRandom !== undefined) {
        if (
          e.to !== 'hand' ||
          kindOf(e.objects) !== 'moved' ||
          e.random !== undefined ||
          e.position !== undefined ||
          e.atRandom !== undefined ||
          e.ownersArrange !== undefined ||
          e.beneathTop !== undefined ||
          e.tapped !== undefined ||
          e.player !== undefined ||
          e.restToBottomRandom.zone !== undefined
        ) {
          issue(
            out,
            `${path}.restToBottomRandom`,
            "restToBottomRandom splits the cards an effect before moved ('moved') into the hand, with a filter that names no zone and no other option",
          );
        }
        checkFilter(e.restToBottomRandom, `${path}.restToBottomRandom`, out);
      }
      // CR 401.4: "on the bottom of their owners' libraries": each owner arranges the cards that reach the bottom of their library.
      if (
        e.ownersArrange !== undefined &&
        (e.ownersArrange !== true ||
          e.to !== 'library' ||
          (e.position !== 'bottom' && e.position !== 'top') ||
          e.random !== undefined ||
          e.objects.kind === 'choose')
      ) {
        issue(
          out,
          `${path}.ownersArrange`,
          "ownersArrange is true, with to 'library', position 'top' or 'bottom', no random and no choose selector",
        );
      }
      // CR 610.3 (Foreboding Steamboat): "exile them until ~ leaves the battlefield": the permanent chosen by each player, exiled by an ability of a permanent.
      if (e.until !== undefined) {
        if (e.until !== 'sourceLeaves') {
          issue(out, `${path}.until`, `unknown end ${JSON.stringify(e.until)}`);
        }
        if (
          e.to !== 'exile' ||
          kindOf(e.objects) !== 'choose' ||
          (e.objects as ChooseSelector).players === undefined
        ) {
          issue(
            out,
            `${path}.until`,
            "until is only for a choice by each player (players) exiled ('exile')",
          );
        }
        if (scope.owner !== 'ability') {
          issue(
            out,
            `${path}.until`,
            'only an ability of a permanent can last until it leaves the battlefield',
          );
        }
      }
      if (kindOf(e.objects) === 'triggerCard') {
        // D-230: "return that card to the battlefield" of a dies trigger.
        if (scope.triggerSubject !== 'permanent') {
          issue(out, `${path}.objects`, "'triggerCard' needs a trigger about a permanent");
        }
      } else if (kindOf(e.objects) === 'triggerSubject') {
        // CR 603.2, 400.3 ("Whenever a creature you control becomes blocked, you may return it to its owner's hand"): the permanent the trigger is about, still on the battlefield,
        // goes to a zone that is not the battlefield (a permanent put onto the battlefield would be a new object, CR 400.7).
        // CR 400.3, 608.2c (Krark, the Thumbless): "return that spell to its owner's hand": the spell a cast trigger is about leaves the stack for its owner's hand.
        if (scope.triggerSubject === 'stack') {
          checkSubjectRef(e.objects as ObjectRef, 'stack', `${path}.objects`, scope, out);
          if (e.to !== 'hand') {
            issue(
              out,
              `${path}.to`,
              "the spell a trigger is about is returned to its owner's hand",
            );
          }
        } else {
          checkSubjectRef(e.objects as ObjectRef, 'permanent', `${path}.objects`, scope, out);
        }
        if (e.to === 'battlefield') {
          issue(
            out,
            `${path}.to`,
            'the permanent a trigger is about is not put onto the battlefield',
          );
        }
      } else if (kindOf(e.objects) === 'thisCard') {
        // D-110: the card the source became, in an ability; it can be put onto the battlefield only.
        if (scope.owner !== 'ability') {
          issue(out, `${path}.objects`, "'thisCard' is only valid in abilities");
        }
      } else if (kindOf(e.objects) === 'choose') {
        checkChooseMove(
          e.objects as ChooseSelector,
          `${path}.objects`,
          scope,
          out,
          e.player !== undefined,
        );
        // Counter Blitz deck, group C (Summon: Valefor): "Each opponent chooses a creature ... Return those creatures to their owners' hands": each player the selector names chooses among the
        // permanents they control (CR 608.2d, 101.4); the permanents chosen are put into the hand, the library, the graveyard or exile together.
        if (e.player !== undefined) {
          checkPlayerSelector(e.player, `${path}.player`, scope, out);
          const sel = e.objects as ChooseSelector;
          // Fiend of the Shadows (CR 608.2d, 701.13, 402.3): "that player exiles a card from their hand": the one card zone a choosing player may choose from is their own hand, and the cards go to exile.
          const handToExile = sel.filter?.zone === 'hand' && e.to === 'exile';
          // Kozilek, the Broken Reality (CR 701.40a, 608.2d): "target players each manifest two cards from their hands": each chooses their own cards, which enter face down.
          const handToManifest =
            sel.filter?.zone === 'hand' && e.to === 'battlefield' && e.faceDownAs === 'manifest';
          if (
            (sel.filter?.zone !== undefined &&
              sel.filter.zone !== 'battlefield' &&
              !handToExile &&
              !handToManifest) ||
            (e.to === 'battlefield' && !handToManifest) ||
            e.to === 'command' ||
            sel.optional !== undefined ||
            sel.chosenBy !== undefined ||
            sel.fromMoved !== undefined ||
            sel.eachGraveyard !== undefined ||
            sel.fromHandOf !== undefined ||
            sel.alsoGraveyard !== undefined ||
            (e.linked !== undefined && !handToExile)
          ) {
            issue(
              out,
              `${path}.player`,
              'players who choose what to move choose permanents they control on the battlefield, to the hand, the library, the graveyard or exile, with no option',
            );
          }
        }
        if (
          (e.objects as ChooseSelector).players !== undefined &&
          e.to !== 'hand' &&
          e.to !== 'exile'
        ) {
          issue(
            out,
            `${path}.to`,
            "a choice by each player is put into the hand ('hand') or exiled ('exile')",
          );
        }
        // A chosen permanent would enter under a control the choice does not settle: only a card chosen from the hand or the
        // graveyard (D-139) is put onto the battlefield, by the controller of the effect. A card that could be an Aura would need to
        // choose what to enchant (CR 303.4f): not run (`ast/supported.ts`).
        const zone = (e.objects as ChooseSelector).filter?.zone;
        // Issue 103 (Hellkite Courser): "a commander you own from the command zone" is a card chosen from the command zone, only to put onto the battlefield.
        const fromCards = zone === 'hand' || zone === 'graveyard' || zone === 'command';
        // Federation Fleet group F (Command Beacon): or into the hand ("Put your commander into your hand from the command zone").
        if (zone === 'command' && e.to !== 'battlefield' && e.to !== 'hand') {
          issue(
            out,
            `${path}.to`,
            'a commander chosen from the command zone is put onto the battlefield or into the hand',
          );
        }
        if (
          zone === 'exile' &&
          e.to === 'battlefield' &&
          (e.objects as ChooseSelector).fromMoved !== true &&
          (e.objects as ChooseSelector).fromExileOf === undefined &&
          // Vault 13: Dweller's Journey (CR 607.2a, 110.2a): "Return two cards exiled with this Saga to the battlefield under their owners' control": the control is the owner's.
          e.controller !== 'owner'
        ) {
          issue(
            out,
            `${path}.to`,
            "a card exiled with this permanent is put onto the battlefield only under its owner's control (D-207)",
          );
        }
        if (e.to === 'battlefield' && !fromCards && zone !== 'exile') {
          issue(out, `${path}.to`, 'a chosen permanent cannot be moved onto the battlefield');
        }
        if (fromCards && e.to === zone) {
          issue(out, `${path}.to`, `the cards chosen are already in the ${zone}`);
        }
        if (
          (e.objects as ChooseSelector).fromHandOf !== undefined &&
          e.to !== 'battlefield' &&
          !(
            (e.objects as ChooseSelector).revealHand === true &&
            (e.to === 'exile' || (e.to === 'graveyard' && e.discard === true))
          )
        ) {
          issue(
            out,
            `${path}.to`,
            "a card chosen from another player's hand is put onto the battlefield (or, with the hand revealed, into exile or discarded)",
          );
        }
        // CR 701.9 (Duress): `discard` is the owner of a revealed hand discarding the card chosen from it, and nothing else.
        if (
          e.discard !== undefined &&
          (e.discard !== true ||
            e.to !== 'graveyard' ||
            kindOf(e.objects) !== 'choose' ||
            (e.objects as ChooseSelector).fromHandOf === undefined ||
            (e.objects as ChooseSelector).revealHand !== true)
        ) {
          issue(
            out,
            `${path}.discard`,
            'discard is true, goes to the graveyard and needs a choice from a revealed hand (fromHandOf with revealHand)',
          );
        }
        if ((e.objects as ChooseSelector).alsoCommand === true && e.to !== 'battlefield') {
          issue(
            out,
            `${path}.to`,
            'a card chosen from the hand or the command zone is put onto the battlefield (CR 903.8)',
          );
        }
        if (
          (e.objects as ChooseSelector).alsoGraveyard === true &&
          e.to !== 'battlefield' &&
          e.to !== 'exile'
        ) {
          issue(
            out,
            `${path}.to`,
            'a card chosen from the hand or the graveyard is put onto the battlefield or exiled (D-544)',
          );
        }
        // King Narfi's Betrayal (CR 608.2d, 607.2a): "you may exile a creature or planeswalker card from each graveyard", the cards exiled with this permanent.
        const eachGy = e.objects as ChooseSelector;
        if (eachGy.eachGraveyard !== undefined) {
          // Ghouls' Night Out (CR 608.2d, 400.7, 110.2a): "For each player, choose a creature card in that player's graveyard. Put those cards onto the battlefield under your control": one card
          // from each graveyard is required (no `optional`), and the cards chosen enter together (the engine's `together` of the choice).
          const toBattlefield = e.to === 'battlefield';
          if (
            eachGy.eachGraveyard !== true ||
            (e.to !== 'exile' && !toBattlefield) ||
            zone !== 'graveyard' ||
            (eachGy.optional !== undefined && (eachGy.optional !== true || toBattlefield)) ||
            (eachGy.count !== undefined && eachGy.count !== 1) ||
            eachGy.fromMoved !== undefined ||
            eachGy.alsoGraveyard !== undefined ||
            eachGy.minCardTypes !== undefined ||
            (toBattlefield && (e.linked !== undefined || eachGy.anyNumber !== undefined))
          ) {
            issue(
              out,
              `${path}.objects.eachGraveyard`,
              "eachGraveyard is true, with a choice (optional or not) of one card from the graveyard, to 'exile', or a required choice of one card from each graveyard put onto the battlefield (not linked)",
            );
          }
        }
        if (e.linked !== undefined) {
          if (e.linked !== true || e.to !== 'exile') {
            issue(out, `${path}.linked`, "linked is true, with to 'exile'");
          }
          if (scope.owner !== 'ability') {
            issue(
              out,
              `${path}.linked`,
              'cards exiled with this permanent: an ability of a permanent',
            );
          }
        }
        // D-411: "You may put a land card from among them into your hand" is the one place a choice among moved cards goes (the hand); onto the battlefield from exile too.
        const among = e.objects as ChooseSelector;
        if (
          among.fromMoved === true &&
          e.to !== 'hand' &&
          !(e.to === 'battlefield' && among.fromAnyGraveyard === true) &&
          // CR 608.2c, 400.7j (Stitcher Geralf, Shadow Kin): "Each player mills three cards. Exile up to two creature cards put into graveyards this way": into exile, from every graveyard.
          !(e.to === 'exile' && among.fromAnyGraveyard === true && zone === 'graveyard') &&
          // CR 608.2c, 608.2d (Rampant Frogantua): "Mill that many cards. Put any number of land cards from among them onto the battlefield tapped": the controller's own graveyard.
          !(e.to === 'battlefield' && zone === 'graveyard') &&
          !(e.to === 'battlefield' && zone === 'exile')
        ) {
          issue(
            out,
            `${path}.to`,
            'a choice among the cards an earlier effect moved is put into the hand (D-411), into exile from any graveyard, or onto the battlefield from a graveyard (issue 159) or exile',
          );
        }
      } else {
        checkObjectSelector(e.objects as ObjectSelector, `${path}.objects`, scope, out);
        if (e.player !== undefined) {
          issue(out, `${path}.player`, "player goes with a 'choose' of what to move");
        }
      }
      if (e.withCounters !== undefined) {
        if (e.to !== 'battlefield') {
          issue(out, `${path}.withCounters`, 'counters on entering are only for the battlefield');
        }
        const list: readonly EntryCounter[] = Array.isArray(e.withCounters)
          ? e.withCounters
          : [e.withCounters as EntryCounter];
        if (list.length === 0) issue(out, `${path}.withCounters`, 'at least one kind of counter');
        list.forEach((w, i) => {
          const at = Array.isArray(e.withCounters)
            ? `${path}.withCounters[${i}]`
            : `${path}.withCounters`;
          if (typeof w?.counter !== 'string' || w.counter === '') {
            issue(out, `${at}.counter`, 'counter name must be non-empty');
          }
          if (!isCount(w?.count) || w.count < 1) {
            issue(out, `${at}.count`, 'counter count must be a positive integer');
          }
          if (w?.ifType !== undefined && !isOneOf(w.ifType, ['creature', 'planeswalker'])) {
            issue(out, `${at}.ifType`, 'ifType is creature or planeswalker');
          }
          // Heroic Return (CR 205.3m): "If a Hero enters this way": a creature type, in place of a card type.
          if (w?.ifSubtype !== undefined) {
            if (typeof w.ifSubtype !== 'string' || w.ifSubtype === '') {
              issue(out, `${at}.ifSubtype`, 'ifSubtype is a creature type');
            }
            if (w.ifType !== undefined) {
              issue(out, `${at}.ifSubtype`, 'ifSubtype does not go with ifType');
            }
          }
          // The First Tyrannic War (CR 107.3, 614.1c): "if its mana cost contains {X}".
          if (w?.ifXInManaCost !== undefined) {
            if (w.ifXInManaCost !== true)
              issue(out, `${at}.ifXInManaCost`, 'ifXInManaCost must be true');
            if (w.ifType !== undefined || w.ifSubtype !== undefined) {
              issue(
                out,
                `${at}.ifXInManaCost`,
                'ifXInManaCost does not go with ifType or ifSubtype',
              );
            }
          }
          // Gilraen (CR 122.6): more kinds of counter it enters with, each named once and not the first kind.
          const names = [w?.counter, ...(w?.also ?? []).map((a) => a?.counter)];
          (w?.also ?? []).forEach((a, j) => {
            if (typeof a?.counter !== 'string' || a.counter === '') {
              issue(out, `${at}.also[${j}].counter`, 'counter name must be non-empty');
            }
            if (!isCount(a?.count) || a.count < 1) {
              issue(out, `${at}.also[${j}].count`, 'counter count must be a positive integer');
            }
          });
          if (new Set(names).size !== names.length) {
            issue(out, `${at}.also`, 'each kind of counter is named once');
          }
        });
      }
      if (e.to === 'command') {
        // Issue 103: 'command' is also the return of a delayed trigger (`checkDelayedTrigger`). Leadership Vacuum (issue 202, CR 903.9, 400.3): "Target player returns each commander they
        // control from the battlefield to the command zone": every commander on the battlefield that the filter matches (`controlledBy` names the player), each to the command zone of its owner,
        // and nothing else about the move (no position, controller, counters or choice).
        const sel = e.objects as ObjectSelector;
        const extra = Object.keys(e).filter((k) => k !== 'kind' && k !== 'objects' && k !== 'to');
        if (
          kindOf(sel) !== 'each' ||
          (sel as Extract<ObjectSelector, { kind: 'each' }>).filter.commander !== true ||
          ((sel as Extract<ObjectSelector, { kind: 'each' }>).filter.zone ?? 'battlefield') !==
            'battlefield' ||
          extra.length > 0
        ) {
          issue(
            out,
            `${path}.to`,
            "moveToZone puts into the command zone each commander on the battlefield that an 'each' selector with the commander filter matches, with no other field",
          );
        }
      } else if (!isOneOf(e.to, ['hand', 'graveyard', 'library', 'battlefield', 'exile'])) {
        issue(out, `${path}.to`, `cannot move to zone ${JSON.stringify(e.to)}`);
      }
      // CR 406.1, 608.2d: a card chosen from the hand or the graveyard can be exiled by the choice itself; every other exile is the `exile` effect.
      if (e.to === 'exile') {
        const chosen = kindOf(e.objects) === 'choose' ? (e.objects as ChooseSelector) : null;
        // Glorious Protector (CR 610.3): permanents of the controller chosen and exiled until the permanent with the ability leaves the battlefield. Yannik, Scavenging Sentinel (CR 608.2d):
        // "exile another creature you control until ~ leaves the battlefield": the same with a choice of a number of them, not "any number".
        const untilExile =
          e.untilSourceLeaves === true &&
          chosen !== null &&
          (((chosen.filter?.zone ?? 'battlefield') === 'battlefield' &&
            chosen.players === undefined &&
            chosen.fromHandOf === undefined) ||
            // Valki, God of Lies (CR 610.3, 701.20a): "exile a creature card they revealed this way until ~ leaves the battlefield": a card chosen from a revealed hand.
            (chosen.fromHandOf !== undefined && chosen.revealHand === true));
        if (
          !untilExile &&
          (chosen === null ||
            // CR 101.4, 608.2d (Foreboding Steamboat): "each player chooses two creatures they control. Exile them ...": each player's choice among the permanents they control.
            // CR 508.5, 608.2d (Bane of Bala Ged): "defending player exiles two permanents they control": the player the effect names (`player`) chooses among their own permanents.
            (chosen.players === undefined &&
              e.player === undefined &&
              chosen.filter?.zone !== 'hand' &&
              chosen.filter?.zone !== 'graveyard'))
        ) {
          issue(
            out,
            `${path}.to`,
            "moveToZone puts into exile only a choice of cards in the hand or the graveyard, or the permanents each player chooses; exile anything else with the 'exile' effect",
          );
        }
      }
      // Glorious Protector (CR 610.3): "until this creature leaves the battlefield" is for a choice of permanents exiled by an ability of a permanent.
      if (e.untilSourceLeaves !== undefined) {
        if (
          e.untilSourceLeaves !== true ||
          e.to !== 'exile' ||
          scope.owner !== 'ability' ||
          kindOf(e.objects) !== 'choose' ||
          (((e.objects as ChooseSelector).players !== undefined ||
            (e.objects as ChooseSelector).fromHandOf !== undefined ||
            ((e.objects as ChooseSelector).filter?.zone ?? 'battlefield') !== 'battlefield') &&
            !(
              (e.objects as ChooseSelector).fromHandOf !== undefined &&
              (e.objects as ChooseSelector).revealHand === true
            ))
        ) {
          issue(
            out,
            `${path}.untilSourceLeaves`,
            "untilSourceLeaves is true, with to 'exile' and a choice of permanents on the battlefield or a choice from a revealed hand, in an ability of a permanent",
          );
        }
      }
      // CR 202.3, 603.2c (Kodama of the East Tree): "a permanent card with equal or lesser mana value": the limit is the mana value of the permanent the trigger is about.
      if (kindOf(e.objects) === 'choose') {
        const limit = (e.objects as ChooseSelector).filter?.manaValueAtMost;
        if (
          typeof limit === 'object' &&
          limit.kind === 'manaValueOf' &&
          kindOf(limit.of) === 'triggerSubject' &&
          scope.triggerSubject !== 'permanent'
        ) {
          issue(
            out,
            `${path}.objects.filter.manaValueAtMost`,
            'the mana value of the permanent the trigger is about is a limit only in an ability triggered by a permanent',
          );
        }
      }
      // CR 400.7 (Animate Dead): the permanent put onto the battlefield remembers the permanent whose ability put it there.
      if (e.putWithSource !== undefined) {
        if (e.putWithSource !== true) {
          issue(out, `${path}.putWithSource`, 'putWithSource must be true when present');
        }
        if (e.to !== 'battlefield' || scope.owner !== 'ability') {
          issue(
            out,
            `${path}.putWithSource`,
            'only an ability of a permanent that puts a card onto the battlefield remembers it',
          );
        }
        // CR 400.7 (Kodama of the East Tree): a card chosen from the hand or the graveyard as the effect runs is remembered too; a permanent chosen on the battlefield is not put there.
        if (
          kindOf(e.objects) === 'choose' &&
          (e.objects as ChooseSelector).filter?.zone !== 'hand' &&
          (e.objects as ChooseSelector).filter?.zone !== 'graveyard'
        ) {
          issue(
            out,
            `${path}.putWithSource`,
            'a choice remembered is of a card of the hand or the graveyard',
          );
        }
      }
      // CR 708.2, 708.3: "return it to the battlefield face down ... It's a Forest land": the one kind of face-down permanent a card can put onto the battlefield this way.
      // CR 406.3 (Kheru Mind-Eater): a card chosen and exiled face down.
      if (e.faceDown !== undefined) {
        if (
          e.faceDown !== true ||
          e.to !== 'exile' ||
          e.objects.kind !== 'choose' ||
          e.objects.players !== undefined ||
          e.until !== undefined ||
          e.untilSourceLeaves !== undefined
        ) {
          issue(
            out,
            `${path}.faceDown`,
            'faceDown is true, with to exile and a choice of cards, and no players or until',
          );
        }
      }
      if (e.faceDownAs !== undefined) {
        if (
          e.faceDownAs !== 'forestLand' &&
          e.faceDownAs !== 'manifest' &&
          e.faceDownAs !== 'morph' &&
          e.faceDownAs !== 'cyberman'
        ) {
          issue(
            out,
            `${path}.faceDownAs`,
            "faceDownAs must be 'forestLand', 'manifest', 'morph' or 'cyberman' when present",
          );
        }
        if (e.to !== 'battlefield') {
          issue(out, `${path}.faceDownAs`, 'only a card put onto the battlefield enters face down');
        }
        // CR 701.40a: a card the player chooses in their hand is manifested; no other card chosen as the effect runs enters face down.
        if (kindOf(e.objects) === 'choose') {
          const chosenFrom = (e.objects as { filter?: { zone?: string } }).filter?.zone;
          if (e.faceDownAs !== 'manifest' || chosenFrom !== 'hand') {
            issue(
              out,
              `${path}.faceDownAs`,
              'only a card chosen from the hand is manifested as the effect runs',
            );
          }
        } else if (e.faceDownAs === 'manifest' && kindOf(e.objects) !== 'moved') {
          issue(
            out,
            `${path}.faceDownAs`,
            'manifest puts a card chosen from the hand, or the cards an earlier effect moved',
          );
        }
      }
      // CR 712.14a (Journey to Eternity): "return this card to the battlefield transformed".
      if (e.transformed !== undefined) {
        if (
          e.transformed !== true ||
          e.to !== 'battlefield' ||
          e.faceDownAs !== undefined ||
          e.attachTo !== undefined ||
          kindOf(e.objects) === 'choose'
        ) {
          issue(
            out,
            `${path}.transformed`,
            "transformed is true, with to 'battlefield', a selector that is no choose, and no faceDownAs or attachTo",
          );
        }
      }
      // Retether (CR 303.4f): "Only creatures can be enchanted this way": the types the host of an Aura entering must have, when the Aura chooses its host.
      if (e.hostTypes !== undefined) {
        if (
          e.to !== 'battlefield' ||
          e.attachTo !== undefined ||
          !Array.isArray(e.hostTypes) ||
          e.hostTypes.length === 0
        ) {
          issue(
            out,
            `${path}.hostTypes`,
            "hostTypes is a non-empty list of types, with to 'battlefield' and no attachTo",
          );
        }
      }
      // Harold and Bob, First Numens (CR 303.4f, 613.1d, 613.1f): "It's an Aura enchantment with enchant Forest you control and \"...\" ~ loses all other abilities": the card enters as an Aura.
      if (e.asAura !== undefined) {
        if (
          e.to !== 'battlefield' ||
          e.attachTo !== undefined ||
          e.hostTypes !== undefined ||
          e.faceDownAs !== undefined ||
          e.transformed !== undefined ||
          e.putWithSource !== undefined ||
          kindOf(e.objects) === 'choose' ||
          kindOf(e.asAura.enchant) !== 'enchant' ||
          e.asAura.enchant.player === true ||
          !Array.isArray(e.asAura.abilities)
        ) {
          issue(
            out,
            `${path}.asAura`,
            "asAura is an enchant keyword (of permanents) and a list of abilities, with to 'battlefield', a selector that is no choose, and no attachTo, hostTypes, faceDownAs, transformed or putWithSource",
          );
        } else {
          scope.checkAbility(
            { kind: 'keyword', keyword: e.asAura.enchant },
            `${path}.asAura.enchant`,
            out,
          );
          e.asAura.abilities.forEach((a, i) => {
            scope.checkAbility(a, `${path}.asAura.abilities[${i}]`, out);
          });
        }
      }
      // Dance of the Manse (CR 205.1b, 613.4b): "those permanents are 4/4 creatures in addition to their other types": the cards enter as creatures of this power and toughness.
      if (e.asCreature !== undefined) {
        if (
          e.to !== 'battlefield' ||
          e.asAura !== undefined ||
          e.attachTo !== undefined ||
          e.faceDownAs !== undefined ||
          e.transformed !== undefined ||
          kindOf(e.objects) === 'choose' ||
          !Number.isInteger(e.asCreature.power) ||
          !Number.isInteger(e.asCreature.toughness)
        ) {
          issue(
            out,
            `${path}.asCreature`,
            "asCreature is a whole power and toughness, with to 'battlefield', a selector that is no choose, and no asAura, attachTo, faceDownAs or transformed",
          );
        }
      }
      // D-207 (CR 303.4g): "attached to target creature ...": an Aura card entering the battlefield, attached to a target of this ability.
      if (e.attachTo !== undefined) {
        if (e.to !== 'battlefield') {
          issue(
            out,
            `${path}.attachTo`,
            'only a card put onto the battlefield is attached as it enters',
          );
        }
        if (e.attachTo?.kind === 'attached') {
          // CR 303.4b: "attached to enchanted creature": the permanent the source is attached to, said by an ability of an Aura or an Equipment.
          checkRef(e.attachTo as ObjectRef, 'object', `${path}.attachTo`, scope, out);
        } else if (e.attachTo?.kind === 'this') {
          // Bruna, Light of Alabaster (CR 303.4f): "attached to it": the permanent with the ability, which only an ability of a permanent has.
          checkRef(e.attachTo as ObjectRef, 'object', `${path}.attachTo`, scope, out);
        } else if (e.attachTo?.kind === 'triggerSubject') {
          // Smoke Shroud (CR 303.4f, 603.2): "attached to that creature": the permanent that caused the trigger.
          checkSubjectRef(e.attachTo as ObjectRef, 'permanent', `${path}.attachTo`, scope, out);
        } else if (e.attachTo?.kind === 'moved') {
          // Issue 89 (CR 400.7j): "attached to that token", "attached to that creature": the object an effect before it made or moved, or the one a reflexive ability carries.
          checkRef(e.attachTo as ObjectRef, 'object', `${path}.attachTo`, scope, out);
          // Liberated Livestock (CR 303.4f): a card chosen from the hand or the graveyard may be put onto the battlefield attached to the object `moved` names.
          const chosen = e.objects as ChooseSelector;
          if (
            kindOf(e.objects) === 'choose' &&
            chosen.filter?.zone !== 'hand' &&
            chosen.filter?.zone !== 'graveyard'
          ) {
            issue(
              out,
              `${path}.attachTo`,
              'a card chosen as the effect runs is attached to the object it names only when it is chosen from the hand or the graveyard',
            );
          }
        } else if (e.attachTo?.kind !== 'target') {
          issue(
            out,
            `${path}.attachTo`,
            'the object it enters attached to is a target, or the object an effect before it made',
          );
        } else {
          checkRef(e.attachTo, 'object', `${path}.attachTo`, scope, out);
        }
      }
      if (e.position !== undefined) {
        // D-135, CR 401.7: 'top', 'bottom' or "Nth from the top" (2 or more) of a library.
        const nth =
          typeof e.position === 'number' && Number.isSafeInteger(e.position) && e.position >= 2;
        if (e.to !== 'library' || !(isOneOf(e.position, ['top', 'bottom']) || nth)) {
          issue(
            out,
            `${path}.position`,
            "position is only valid for 'top', 'bottom' or a number of 2 or more (Nth from the top) of a library",
          );
        }
      }
      // CR 401.7: "just beneath the top X cards": an amount of cards above the object, in a library, instead of a `position`.
      if (e.beneathTop !== undefined) {
        if (e.to !== 'library' || e.position !== undefined || e.objects.kind === 'choose') {
          issue(
            out,
            `${path}.beneathTop`,
            'beneathTop is only valid with to library, no position and a selector that is not a choose',
          );
        }
        checkAmount(e.beneathTop, `${path}.beneathTop`, scope, out);
      }
      // CR 122.6, 614.1c (Grave Endeavor): "with a number of +1/+1 counters on it equal to that result": an amount of counters of one kind, onto the battlefield, instead of `withCounters`.
      if (e.withCountersAmount !== undefined) {
        if (e.to !== 'battlefield' || e.withCounters !== undefined) {
          issue(
            out,
            `${path}.withCountersAmount`,
            'withCountersAmount is only valid with to battlefield and no withCounters',
          );
        }
        const amounts: readonly CountersAmount[] = Array.isArray(e.withCountersAmount)
          ? e.withCountersAmount
          : [e.withCountersAmount as CountersAmount];
        amounts.forEach((each, k) => {
          const at = Array.isArray(e.withCountersAmount)
            ? `${path}.withCountersAmount[${k}]`
            : `${path}.withCountersAmount`;
          if (typeof each?.counter !== 'string' || each.counter === '') {
            issue(out, `${at}.counter`, 'counter name must be non-empty');
          }
          checkAmount(each?.amount, `${at}.amount`, scope, out);
          if (each?.ifType !== undefined && !isOneOf(each.ifType, ['creature', 'planeswalker'])) {
            issue(out, `${at}.ifType`, 'ifType is creature or planeswalker');
          }
          if (each?.ifSubtype !== undefined) {
            if (typeof each.ifSubtype !== 'string' || each.ifSubtype === '') {
              issue(out, `${at}.ifSubtype`, 'ifSubtype is a subtype');
            }
            if (each.ifType !== undefined) {
              issue(out, `${at}.ifSubtype`, 'ifSubtype does not go with ifType');
            }
          }
          // The First Tyrannic War (CR 107.3, 614.1c): "if its mana cost contains {X}", in place of a card type or a subtype.
          if (each?.ifXInManaCost !== undefined) {
            if (each.ifXInManaCost !== true)
              issue(out, `${at}.ifXInManaCost`, 'ifXInManaCost must be true');
            if (each.ifType !== undefined || each.ifSubtype !== undefined) {
              issue(
                out,
                `${at}.ifXInManaCost`,
                'ifXInManaCost does not go with ifType or ifSubtype',
              );
            }
          }
        });
      }
      if (e.tapped !== undefined && (e.to !== 'battlefield' || typeof e.tapped !== 'boolean')) {
        issue(
          out,
          `${path}.tapped`,
          'tapped is only valid, as a boolean, when moving to the battlefield',
        );
      }
      if (
        e.controller !== undefined &&
        (e.to !== 'battlefield' || !isOneOf(e.controller, ['owner', 'you']))
      ) {
        issue(
          out,
          `${path}.controller`,
          "controller is only valid, as 'owner' or 'you', for the battlefield",
        );
      }
      break;
    }
    case 'lookAtTop': {
      // D-139: look at the top N cards of the controller's library and take some that match.
      checkAmount(e.count, `${path}.count`, scope, out);
      // Conjurer's Mantle: a card that shares a creature type with the permanent the trigger is about.
      checkFilter(
        e.take?.filter,
        `${path}.take.filter`,
        out,
        undefined,
        scope.triggerSubject === 'permanent',
      );
      if (
        filterSome(
          e.take?.filter,
          (f) =>
            f.zone !== undefined ||
            f.controller !== undefined ||
            f.owner !== undefined ||
            f.stackKind !== undefined,
        )
      ) {
        issue(
          out,
          `${path}.take.filter`,
          'the cards are in the library: no zone, controller, owner or stackKind',
        );
      }
      // Orcish Spy (CR 701.20e, 401.2): "Look at the top three cards of target player's library": cards are looked at and none may be taken (`max` 0), so they all stay on top.
      const lookOnly = e.take?.max === 0 && e.rest === 'top';
      if (!isCount(e.take?.max) || (e.take.max < 1 && !lookOnly)) {
        issue(out, `${path}.take.max`, 'max must be a positive integer');
      }
      if (
        lookOnly &&
        (e.take?.to !== undefined ||
          e.take?.min !== undefined ||
          e.take?.kinds !== undefined ||
          e.take?.hidden !== undefined ||
          e.take?.all !== undefined ||
          e.take?.any !== undefined ||
          e.revealAll !== undefined)
      ) {
        issue(
          out,
          `${path}.take`,
          'a look at cards with nothing taken (max 0) has no destination, min, kinds, hidden, all, any or revealAll',
        );
      }
      // Gonti (CR 406.3, 608.2d): the library of one other player, one card of it exiled face down and remembered by nobody; the rest on the bottom of that library in a random order.
      if (e.from !== undefined) {
        checkPlayerSelector(e.from, `${path}.from`, scope, out);
      }
      // Lonis, Cryptozoologist (CR 701.20a, 110.2, 401.4): "Target opponent reveals the top X cards of their library. You may put a nonland permanent card with mana value X or less from among
      // them onto the battlefield under your control. That player puts the rest on the bottom of their library in a random order.": the cards of another player's library are revealed, one
      // may be put onto the battlefield under the control of the controller of the effect, and the rest go to the bottom of that library in a random order.
      const revealedPut =
        e.take?.to === 'battlefield' &&
        e.revealAll === true &&
        e.rest === 'bottomRandom' &&
        e.take.max === 1 &&
        e.take.min === undefined &&
        e.take.kinds === undefined &&
        e.take.hidden === undefined &&
        e.take.all === undefined;
      // Dimir Charm (CR 401.2, 404.1): "Look at the top three cards of target player's library. Put one back and the rest into that player's graveyard.": one card stays on top (the
      // `to: 'top'` shape checked below), the rest go to the graveyard of the owner of the library.
      const putBack = e.take?.to === 'top' && e.rest === 'graveyard';
      if (
        e.from !== undefined &&
        e.take?.to !== 'exileFaceDownUnlinked' &&
        !lookOnly &&
        !revealedPut &&
        !putBack
      ) {
        issue(
          out,
          `${path}.from`,
          "from (another player's library) needs take.to 'exileFaceDownUnlinked', a look with nothing taken (max 0), one card put back on top with the rest in the graveyard (take.to 'top', rest 'graveyard'), or revealed cards of which one is put onto the battlefield (revealAll, take.to 'battlefield', max 1, rest 'bottomRandom')",
        );
      }
      if (
        e.take?.to === 'exileFaceDownUnlinked' &&
        (e.take.min !== e.take.max ||
          // Black Cat, Cunning Thief (CR 406.3, 701.20): "exile two of them face down": a fixed number of cards, taken without a choice to stop.
          (e.from === undefined && e.take.max !== 1) ||
          e.take.kinds !== undefined ||
          e.take.hidden !== undefined ||
          e.take.tapped !== undefined ||
          e.take.all !== undefined ||
          e.take.totalManaValue !== undefined ||
          e.take.manaValueAtMost !== undefined ||
          e.take.elseAnyToHand !== undefined ||
          e.revealAll !== undefined ||
          (e.rest !== 'bottomRandom' &&
            // Thief of Sanity (CR 701.20, 404.1): "then put the rest into their graveyard": the cards looked at and not taken go to their owner's graveyard.
            (e.rest !== 'graveyard' || e.from === undefined) &&
            (e.from !== undefined || e.rest !== 'bottomChosen')))
      ) {
        issue(
          out,
          `${path}.take`,
          "cards exiled face down from another player's library are a fixed number of cards (min equal to max) of any kind, with nothing revealed, and the rest go to the bottom in a random order (or into the graveyard)",
        );
      }
      // Harper Recruiter: one card for each of several kinds, put into the hand.
      if (e.take?.kinds !== undefined) {
        const kinds = e.take.kinds;
        if (!Array.isArray(kinds) || kinds.length < 2) {
          issue(out, `${path}.take.kinds`, 'kinds is a list of two or more filters');
        } else {
          for (const [i, k] of kinds.entries()) checkFilter(k, `${path}.take.kinds[${i}]`, out);
          if (e.take.max !== kinds.length) {
            issue(out, `${path}.take.max`, 'max is the number of kinds');
          }
        }
        // Selective Adaptation (CR 608.2d): a card is chosen for each kind when one can be (`min` 1), one of them is put onto the battlefield and the others into the hand, the rest
        // into the graveyard.
        const split = e.take.otherChosenToHand === true;
        if (split && (e.take.to !== 'battlefield' || e.take.min !== 1 || e.rest !== 'graveyard')) {
          issue(
            out,
            `${path}.take.otherChosenToHand`,
            "the chosen cards are split between the battlefield and the hand with take.to 'battlefield', a min of 1 and the rest in the graveyard",
          );
        }
        // Ojer Kaslem (CR 608.2d): "a creature card and/or a land card from among them onto the battlefield", of a reveal whose rest goes to the bottom in a random order.
        const ontoRevealed =
          e.take.to === 'battlefield' && e.revealAll === true && e.rest === 'bottomRandom';
        if (
          (e.take.to !== undefined && e.take.to !== 'hand' && !split && !ontoRevealed) ||
          (e.take.min !== undefined && !split) ||
          e.take.hidden !== undefined ||
          e.take.all !== undefined ||
          e.take.tapped !== undefined ||
          e.take.totalManaValue !== undefined ||
          e.take.manaValueAtMost !== undefined ||
          e.take.elseAnyToHand !== undefined ||
          Object.keys(e.take.filter ?? {}).length > 0
        ) {
          issue(
            out,
            `${path}.take`,
            'a take of one card for each kind goes into the hand (or onto the battlefield from a reveal), with an empty filter and no min, hidden, all, tapped, totalManaValue, manaValueAtMost or elseAnyToHand',
          );
        }
      }
      if (
        e.take?.otherChosenToHand !== undefined &&
        (e.take.otherChosenToHand !== true || e.take.kinds === undefined)
      ) {
        issue(
          out,
          `${path}.take.otherChosenToHand`,
          'otherChosenToHand is true and goes with kinds',
        );
      }
      // D-145: the cards taken go into the hand (default) or onto the battlefield, with an optional mana value limit.
      if (
        e.take?.to !== undefined &&
        !isOneOf(e.take.to, [
          'hand',
          'battlefield',
          'exileFaceDown',
          'exileFaceDownUnlinked',
          'exile',
          'castFree',
          'top',
          'manifest',
          'reveal',
        ])
      ) {
        issue(
          out,
          `${path}.take.to`,
          `the cards taken go to the hand, the battlefield or exile face down, are cast, or stay on top, not ${JSON.stringify(e.take.to)}`,
        );
      }
      // CR 701.62a (Manifest dread): one card of those looked at, unrevealed, put onto the battlefield face down; the rest go into the graveyard.
      if (
        e.take?.to === 'manifest' &&
        (e.take.max !== 1 ||
          e.take.min !== 1 ||
          e.take.hidden !== true ||
          e.take.tapped !== undefined ||
          e.take.totalManaValue !== undefined ||
          e.take.all !== undefined ||
          e.take.kinds !== undefined ||
          e.take.elseAnyToHand !== undefined ||
          e.revealAll !== undefined ||
          e.from !== undefined ||
          e.rest !== 'graveyard')
      ) {
        issue(
          out,
          `${path}.take`,
          'manifesting one of the cards looked at takes one card (min and max 1, hidden) of any kind, with the rest in the graveyard and nothing revealed',
        );
      }
      // CR 401.2, 401.4: "Put one of those cards on top of your library and the rest on the bottom": one card, unrevealed, left in the library; the rest goes to the bottom or the graveyard.
      if (
        e.take?.to === 'top' &&
        (e.take.max !== 1 ||
          (e.take.min !== 1 && e.take.min !== undefined) ||
          e.take.hidden !== true ||
          e.take.tapped !== undefined ||
          e.take.totalManaValue !== undefined ||
          e.take.all !== undefined ||
          e.take.elseAnyToHand !== undefined ||
          e.revealAll !== undefined ||
          !isOneOf(e.rest, ['bottomRandom', 'bottomChosen', 'graveyard']))
      ) {
        issue(
          out,
          `${path}.take`,
          'a card put on top is one card (max 1, min 1, or no min for "up to one"), hidden, with no tapped, totalManaValue, all, elseAnyToHand or revealAll, and the rest goes to the bottom or the graveyard',
        );
      }
      // CR 701.20a, 701.20b (Fisher's Talent): "You may reveal it if it's a land card": at most one card, only revealed, so it stays where it is with what was not taken.
      if (
        e.take?.to === 'reveal' &&
        (e.take.max !== 1 ||
          e.take.min !== undefined ||
          e.take.hidden !== undefined ||
          e.take.tapped !== undefined ||
          e.take.totalManaValue !== undefined ||
          e.take.all !== undefined ||
          e.take.any !== undefined ||
          e.take.kinds !== undefined ||
          e.take.elseAnyToHand !== undefined ||
          e.take.withCounters !== undefined ||
          e.revealAll !== undefined ||
          e.from !== undefined ||
          e.rest !== 'top')
      ) {
        issue(
          out,
          `${path}.take`,
          'a card that is only revealed is one card at most (max 1, no min), shown to all, and every card looked at stays on top',
        );
      }
      // CR 608.2g: "You may cast ... from among them without paying its mana cost": one spell, chosen from those that match.
      if (
        e.take?.to === 'castFree' &&
        (e.take.max !== 1 ||
          e.take.min !== undefined ||
          e.take.tapped !== undefined ||
          e.take.totalManaValue !== undefined ||
          e.take.hidden !== undefined ||
          (e.revealAll !== undefined && e.revealAll !== true))
      ) {
        issue(
          out,
          `${path}.take`,
          'a spell cast from among the cards looked at or revealed is one card (max 1), with no min, tapped, totalManaValue or hidden',
        );
      }
      // Ripple (CR 702.60a): the two fields belong to a cast from among the cards revealed.
      for (const field of ['castAny', 'sameNameAsSubject'] as const) {
        const value = e.take?.[field];
        if (value !== undefined && (value !== true || e.take?.to !== 'castFree')) {
          issue(out, `${path}.take.${field}`, `${field} is true, with to 'castFree'`);
        }
      }
      if (
        e.take?.min !== undefined &&
        (!isCount(e.take.min) || e.take.min < 1 || e.take.min > e.take.max)
      ) {
        issue(out, `${path}.take.min`, 'min is a positive integer, at most max');
      }
      if (e.take?.tapped !== undefined && (e.take.tapped !== true || e.take.to !== 'battlefield')) {
        issue(
          out,
          `${path}.take.tapped`,
          'tapped is true, and only for cards put onto the battlefield',
        );
      }
      if (e.take?.manaValueAtMost !== undefined) {
        const limit = e.take.manaValueAtMost;
        if (typeof limit === 'object' && limit?.kind === 'powerOf') {
          // CR 202.3 (Velomachus Lorehold shape): "mana value less than or equal to this creature's power", read as the effect runs.
          if (kindOf(limit.of) !== 'this') {
            issue(
              out,
              `${path}.take.manaValueAtMost.of`,
              'a mana value limit reads the power of this creature only',
            );
          }
          checkAmount(limit, `${path}.take.manaValueAtMost`, NO_SCOPE, out);
        } else if (
          typeof limit === 'object' &&
          limit?.kind === 'manaValueOf' &&
          kindOf(limit.of) === 'triggerSubject'
        ) {
          // CR 202.3, 603.3d (Sunbird's Invocation): "mana value X or less, where X is that spell's mana value": the spell of a cast trigger, read as the effect runs.
          checkAmount(limit, `${path}.take.manaValueAtMost`, scope, out);
        } else if (
          typeof limit === 'object' &&
          (limit?.kind === 'x' || limit?.kind === 'enteredX')
        ) {
          // CR 107.3a, 107.3m, 202.3 (Genesis Wave, Knickknack Ouphe): "mana value X or less", the X announced for the spell, or the one the permanent's ability reads (`enteredX`).
          checkAmount(limit, `${path}.take.manaValueAtMost`, scope, out);
        } else {
          checkStateAmount(limit, `${path}.take.manaValueAtMost`, out, 'a mana value limit');
        }
      }
      if (e.take?.totalManaValueAtMost !== undefined) {
        // CR 202.3 (Smelting Vat): a total mana value read as the effect runs, with the cards put onto the battlefield and no fixed total.
        if (e.take.to !== 'battlefield' || e.take.totalManaValue !== undefined) {
          issue(
            out,
            `${path}.take.totalManaValueAtMost`,
            'totalManaValueAtMost is for cards put onto the battlefield, and has no totalManaValue',
          );
        }
        checkAmount(e.take.totalManaValueAtMost, `${path}.take.totalManaValueAtMost`, scope, out);
      }
      if (e.take?.totalManaValue !== undefined) {
        // D-230: a whole number, with the cards put onto the battlefield.
        if (
          !isCount(e.take.totalManaValue) ||
          e.take.totalManaValue < 1 ||
          e.take.to !== 'battlefield'
        ) {
          issue(
            out,
            `${path}.take.totalManaValue`,
            'totalManaValue is a positive integer, for cards put onto the battlefield',
          );
        }
      }
      if (
        e.take?.hidden !== undefined &&
        (e.take.hidden !== true || (e.take.to === 'battlefield' && e.take.elseAnyToHand !== true))
      ) {
        issue(
          out,
          `${path}.take.hidden`,
          'hidden is true, and only for cards put into the hand, or onto the battlefield with elseAnyToHand (a card put onto the battlefield is public, but it is not revealed)',
        );
      }
      // CR 608.2c: "If you don't, put a card from among them into your hand": after a take onto the battlefield that reveals nothing, of at most one card the player may decline.
      if (
        e.take?.elseAnyToHand !== undefined &&
        (e.take.elseAnyToHand !== true ||
          e.take.to !== 'battlefield' ||
          e.take.hidden !== true ||
          e.take.max !== 1 ||
          e.take.min !== undefined ||
          e.take.totalManaValue !== undefined)
      ) {
        issue(
          out,
          `${path}.take.elseAnyToHand`,
          'elseAnyToHand is true, for one optional card taken onto the battlefield unrevealed (to battlefield, hidden, max 1, no min or totalManaValue)',
        );
      }
      // CR 122.6, 614.1c: "onto the battlefield with three +1/+1 counters on it": the counters the cards put onto the battlefield enter with.
      if (e.take?.withCounters !== undefined) {
        const w = e.take.withCounters;
        if (e.take.to !== 'battlefield') {
          issue(
            out,
            `${path}.take.withCounters`,
            'counters on entering are only for the battlefield',
          );
        }
        if (typeof w?.counter !== 'string' || w.counter === '') {
          issue(out, `${path}.take.withCounters.counter`, 'counter name must be non-empty');
        }
        if (!isCount(w?.count) || w.count < 1) {
          issue(out, `${path}.take.withCounters.count`, 'counter count must be a positive integer');
        }
        if (w?.also !== undefined) {
          issue(out, `${path}.take.withCounters.also`, 'one kind of counter is put on');
        }
      }
      if (
        e.take?.countersIfManaValueAtMost !== undefined &&
        (!isCount(e.take.countersIfManaValueAtMost) || e.take.withCounters === undefined)
      ) {
        issue(
          out,
          `${path}.take.countersIfManaValueAtMost`,
          'a mana value limit on the counters is a count, with withCounters',
        );
      }
      // CR 701.20, 608.2c: "any number of permanent cards from among them onto the battlefield": the cards revealed, a number the player chooses up to all of them.
      if (
        e.take?.any !== undefined &&
        (e.take.any !== true ||
          (e.revealAll !== true && e.rest !== 'hand') ||
          (e.take.to !== 'battlefield' && e.take.to !== 'hand') ||
          e.take.max !== 1 ||
          e.take.all !== undefined ||
          e.take.min !== undefined ||
          e.take.totalManaValue !== undefined ||
          e.take.hidden !== undefined ||
          e.take.elseAnyToHand !== undefined)
      ) {
        issue(
          out,
          `${path}.take.any`,
          'any is true, and only for a reveal of the top (revealAll), or a look whose rest goes into the hand, whose cards go onto the battlefield or into the hand, with max 1 and no all, min, totalManaValue, hidden or elseAnyToHand',
        );
      }
      // Moonlight Bargain (CR 119.4, 701.20e, 608.2c): "For each card, put that card into your graveyard unless you pay 2 life. Then put the rest into your hand": the cards looked at, the
      // ones kept paid for with life one by one, and the others put into the graveyard.
      if (
        e.take?.payLife !== undefined &&
        (!isCount(e.take.payLife) ||
          e.take.payLife < 1 ||
          (e.take.to !== undefined && e.take.to !== 'hand') ||
          e.take.hidden !== true ||
          e.rest !== 'graveyard' ||
          e.take.min !== undefined ||
          e.take.all !== undefined ||
          e.take.any !== undefined ||
          e.take.kinds !== undefined ||
          e.take.tapped !== undefined ||
          e.take.totalManaValue !== undefined ||
          e.take.totalManaValueAtMost !== undefined ||
          e.take.manaValueAtMost !== undefined ||
          e.take.elseAnyToHand !== undefined ||
          e.take.alsoHand !== undefined ||
          e.take.otherChosenToHand !== undefined ||
          e.take.withCounters !== undefined ||
          e.revealAll !== undefined ||
          e.from !== undefined ||
          typeof e.count !== 'number' ||
          e.take.max < e.count)
      ) {
        issue(
          out,
          `${path}.take.payLife`,
          'payLife is a whole number of life, one or more, for a fixed number of cards looked at (count) and a max of at least that many; the cards are looked at (hidden) and put into the hand while the rest go into the graveyard, with no min, all, any, kinds, tapped, totalManaValue, manaValueAtMost, elseAnyToHand, alsoHand, otherChosenToHand, withCounters, revealAll or from',
        );
      }
      // Dihada (CR 608.2c): `moved` names the cards put into the graveyard, so there is a rest and it goes there.
      if (e.movedIsRest !== undefined && (e.movedIsRest !== true || e.rest !== 'graveyard')) {
        issue(out, `${path}.movedIsRest`, 'movedIsRest is true, and only with rest graveyard');
      }
      // Bounty of Skemfar (CR 701.20, 608.2d): "up to one land card ... onto the battlefield tapped and up to one Elf card ... into your hand": a second take of the revealed cards.
      if (e.take?.alsoHand !== undefined) {
        checkFilter(e.take.alsoHand, `${path}.take.alsoHand`, out);
        if (
          e.revealAll !== true ||
          e.take.to !== 'battlefield' ||
          e.take.max !== 1 ||
          e.take.all !== undefined ||
          e.take.any !== undefined ||
          e.take.min !== undefined ||
          e.take.kinds !== undefined ||
          e.take.hidden !== undefined ||
          e.take.totalManaValue !== undefined ||
          e.take.manaValueAtMost !== undefined ||
          e.take.elseAnyToHand !== undefined ||
          e.from !== undefined
        ) {
          issue(
            out,
            `${path}.take.alsoHand`,
            'alsoHand is a filter, only for a reveal of the top (revealAll) whose card goes onto the battlefield, with max 1 and no all, any, min, kinds, hidden, totalManaValue, manaValueAtMost, elseAnyToHand or from',
          );
        }
      }
      // D-396 (CR 701.20a): "Reveal the top five cards": every card is shown, so nothing about the take can be hidden from anyone.
      if (
        e.revealAll !== undefined &&
        (e.revealAll !== true || e.take?.hidden === true || e.take?.to === 'exileFaceDown')
      ) {
        issue(
          out,
          `${path}.revealAll`,
          'revealAll is true, and not with cards taken unrevealed (take.hidden) or exiled face down',
        );
      }
      if (
        !isOneOf(e.rest, [
          'bottomRandom',
          'graveyard',
          'mayGraveyard',
          'top',
          'bottomChosen',
          'topChosen',
          'hand',
        ])
      ) {
        issue(out, `${path}.rest`, `unknown place for the rest ${JSON.stringify(e.rest)}`);
      }
      // CR 608.2d: "you may put it into your graveyard" is said of the one card looked at and not taken into the hand.
      if (
        e.rest === 'mayGraveyard' &&
        (e.count !== 1 || e.take?.max !== 1 || e.take?.to !== undefined || e.from !== undefined)
      ) {
        issue(
          out,
          `${path}.rest`,
          'mayGraveyard is for one card looked at and taken into the hand',
        );
      }
      // CR 701.20, 608.2c: "Put all land cards from among them onto the battlefield" and "Put all land cards revealed this way into your hand": every matching card goes, in a reveal of the top.
      if (
        e.take?.all !== undefined &&
        (e.take.all !== true ||
          e.revealAll !== true ||
          (e.take.to !== 'battlefield' && e.take.to !== 'hand') ||
          e.take.min !== undefined ||
          e.take.totalManaValue !== undefined)
      ) {
        issue(
          out,
          `${path}.take.all`,
          'all is true, and only for a reveal of the top (revealAll) whose cards go onto the battlefield or into the hand, with no min or total mana value',
        );
      }
      break;
    }
    case 'copyCardAndCast':
      // D-654 (CR 707.12): the card an earlier effect of the same sequence exiled ("copy it"), as it is in exile.
      // Issue 121 (Arcane Bombardment): or the cards the permanent exiled with its linked ability ("copy each card exiled with this enchantment").
      if (kindOf(e.objects) !== 'moved' && kindOf(e.objects) !== 'linkedExile') {
        issue(
          out,
          `${path}.objects`,
          "copyCardAndCast copies the card an effect before it exiled (objects: 'moved') or the cards exiled with this permanent ('linkedExile')",
        );
      } else {
        checkRef(e.objects as ObjectRef, 'object', `${path}.objects`, scope, out);
      }
      if (e.times !== undefined && !(Number.isSafeInteger(e.times) && e.times >= 2)) {
        issue(out, `${path}.times`, 'times is a whole number of 2 or more when present');
      }
      if (e.mandatory !== undefined && e.mandatory !== true) {
        issue(out, `${path}.mandatory`, 'mandatory is true when present');
      }
      // CR 608.2d (Mysterious Stranger): "choose one of them at random": one card, so one copy.
      if (e.atRandom !== undefined && (e.atRandom !== true || e.times !== undefined)) {
        issue(out, `${path}.atRandom`, 'atRandom is true and goes without times');
      }
      // Blue Mage's Cane (CR 118.9, 601.2f): "by paying {3} rather than paying its mana cost": mana only, at least one symbol.
      if (e.cost !== undefined) {
        const costs = e.cost as readonly { kind?: unknown; symbols?: unknown }[];
        if (
          !Array.isArray(costs) ||
          costs.length === 0 ||
          costs.some(
            (c) => c.kind !== 'mana' || !Array.isArray(c.symbols) || c.symbols.length === 0,
          )
        ) {
          issue(out, `${path}.cost`, 'the cost a copy is cast for is mana only');
        }
      }
      break;
    case 'castFree': {
      // CR 608.2g (D-145): a card chosen from the hand, or the card an earlier effect or a linked exile names; `play` also allows a land.
      if (e.play !== undefined && e.play !== true)
        issue(out, `${path}.play`, 'play must be true when present');
      // Illusionary Mask: a creature card of the hand, cast face down (CR 708.4), and nothing else about the cast.
      if (e.masked !== undefined) {
        const filter =
          kindOf(e.objects) === 'choose' ? (e.objects as ChooseSelector).filter : undefined;
        const others = Object.keys(e).filter(
          (k) => k !== 'kind' && k !== 'objects' && k !== 'masked',
        );
        if (
          e.masked !== true ||
          others.length > 0 ||
          filter?.zone !== 'hand' ||
          filter.types?.length !== 1 ||
          filter.types[0] !== 'creature'
        ) {
          issue(
            out,
            `${path}.masked`,
            'masked casts a creature card of the hand face down, with no other rider',
          );
        }
      }
      // D-660 (CR 608.2g): "up to two spells", "any number of spells": the cards an earlier effect moved, spells only (a land is played, one at a time).
      if (e.max !== undefined) {
        if (e.max !== 'any' && !(Number.isSafeInteger(e.max) && e.max >= 2)) {
          issue(out, `${path}.max`, "max is a whole number of 2 or more, or 'any'");
        }
        // Issue 121 (Forger's Foundry): or the cards the permanent exiled with its linked ability ("from among cards exiled with this artifact").
        // Issue 105 (Aetherflux Conduit): or the spells in the controller's hand ("any number of spells from your hand").
        const fromHand =
          kindOf(e.objects) === 'choose' && (e.objects as ChooseSelector).filter?.zone === 'hand';
        if (kindOf(e.objects) !== 'moved' && kindOf(e.objects) !== 'linkedExile' && !fromHand) {
          issue(
            out,
            `${path}.max`,
            "several spells are cast from the cards an effect before moved ('moved'), the cards exiled with this permanent ('linkedExile') or the spells in the hand",
          );
        }
        if (e.play === true) {
          issue(out, `${path}.max`, 'several cards are cast, not played (no play)');
        }
      }
      // Rod of Absorption (CR 608.2g, 202.3): "with total mana value X or less": any number of the cards exiled with this permanent.
      if (e.totalManaValueAtMost !== undefined) {
        if (
          e.max !== 'any' ||
          (kindOf(e.objects) !== 'linkedExile' && kindOf(e.objects) !== 'moved')
        ) {
          issue(
            out,
            `${path}.totalManaValueAtMost`,
            "a total mana value limits any number of spells cast from the cards exiled with this permanent ('linkedExile') or the cards an effect before moved ('moved'), max 'any'",
          );
        }
        checkAmount(e.totalManaValueAtMost, `${path}.totalManaValueAtMost`, scope, out);
      }
      // Rashmi and Ragavan (CR 202.3): a mana value bound under an amount read now.
      if (e.manaValueBelow !== undefined) {
        if (kindOf(e.objects) !== 'moved' || e.totalManaValueAtMost !== undefined) {
          issue(
            out,
            `${path}.manaValueBelow`,
            "manaValueBelow bounds a card an effect before moved ('moved'), not with totalManaValueAtMost",
          );
        }
        checkAmount(e.manaValueBelow, `${path}.manaValueBelow`, scope, out);
      }
      // CR 608.2g, 101.4 (issue 81): one question for each owner of the cards an earlier effect moved: nothing else about who casts or how many.
      if (e.perOwner !== undefined) {
        if (
          e.perOwner !== true ||
          kindOf(e.objects) !== 'moved' ||
          e.play !== undefined ||
          e.max !== undefined ||
          e.filter !== undefined ||
          e.player !== undefined
        ) {
          issue(
            out,
            `${path}.perOwner`,
            "perOwner is true, on the cards an effect before moved ('moved'), with no play, max, filter or player",
          );
        }
      }
      if (e.byOwner !== undefined && (e.byOwner !== true || e.perOwner !== true)) {
        issue(out, `${path}.byOwner`, 'byOwner is true, only with perOwner');
      }
      const objects = e.objects as ChooseSelector | ObjectRef;
      // Arcane Endeavor (CR 202.3, 706.3): "with mana value less than or equal to the other result": a result of the dice rolled earlier in the same sequence.
      const dieLimit =
        kindOf(objects) === 'choose'
          ? kindOf((objects as ChooseSelector).filter?.manaValueAtMost)
          : undefined;
      if (
        (dieLimit === 'dieResult' && scope.dieSides === undefined) ||
        (dieLimit === 'otherDieResult' && scope.otherDie !== true)
      ) {
        issue(
          out,
          `${path}.objects.filter.manaValueAtMost`,
          'a limit that is the result of a die needs a rollDie before it in the same sequence (of two dice for the other result)',
        );
      }
      // CR 510.2, 202.3 (Buster Sword): "with mana value less than or equal to that damage": the damage of the event that caused the trigger, which only such a trigger has.
      if (dieLimit === 'triggerDamage' && scope.triggerDamage !== true) {
        issue(
          out,
          `${path}.objects.filter.manaValueAtMost`,
          "'triggerDamage' needs a triggered ability whose trigger is damage being dealt (dealtDamage, dealsCombatDamage, dealsDamage or noncombatDamageDealt) or life being gained (lifeGained)",
        );
      }
      // CR 608.2g: "then they may cast that card": another player casts the cards an earlier effect exiled.
      if (e.player !== undefined) {
        checkPlayerSelector(e.player, `${path}.player`, scope, out);
        // Cmdr. Troi: or a spell of their own hand ("target opponent may cast a spell from their hand without paying its mana cost").
        if ((kindOf(objects) !== 'moved' && kindOf(objects) !== 'choose') || e.play === true) {
          issue(
            out,
            `${path}.player`,
            "another player casts the cards an effect before moved ('moved') or a spell of their own hand, and does not play them",
          );
        }
      }
      // Cmdr. Troi (CR 608.2g, 707.10): the spell cast is what `moved` names afterwards; one spell only.
      if (e.remember !== undefined) {
        if (e.remember !== true || e.perOwner !== undefined) {
          issue(out, `${path}.remember`, 'remember is true, with no perOwner');
        }
        // Issue 97 (Kefka): several spells are remembered only from the cards an earlier effect moved.
        if (e.max !== undefined && kindOf(e.objects) !== 'moved') {
          issue(
            out,
            `${path}.remember`,
            "remember with max reads the cards an effect before moved ('moved')",
          );
        }
      }
      // Strago and Relm (CR 608.2g, 613.1f): "If you cast a creature spell this way, it gains ...": the abilities of the permanent, for one spell cast from the cards an effect before moved.
      if (e.creatureGains !== undefined) {
        if (
          !Array.isArray(e.creatureGains) ||
          e.creatureGains.length === 0 ||
          kindOf(e.objects) !== 'moved' ||
          e.max !== undefined ||
          e.perOwner !== undefined ||
          e.play !== undefined
        ) {
          issue(
            out,
            `${path}.creatureGains`,
            "creatureGains is a list of abilities, on the cards an effect before moved ('moved'), with no max, perOwner or play",
          );
        } else {
          e.creatureGains.forEach((a, i) => {
            scope.checkAbility(a, `${path}.creatureGains[${i}]`, out);
          });
        }
      }
      // Summon: Esper Valigarmanda (CR 608.2g, 609.4b): the card exiled with this permanent is cast paying its mana cost, with any mana when the effect says so.
      if (e.paying !== undefined || e.anyManaType !== undefined) {
        if (
          (e.paying !== undefined && e.paying !== true) ||
          (e.anyManaType !== undefined && (e.anyManaType !== true || e.paying !== true)) ||
          e.paying !== true ||
          (kindOf(e.objects) !== 'linkedExile' && kindOf(e.objects) !== 'moved') ||
          e.play !== undefined ||
          e.max !== undefined ||
          e.perOwner !== undefined ||
          e.player !== undefined ||
          e.remember !== undefined ||
          e.exileInstead !== undefined
        ) {
          issue(
            out,
            `${path}.paying`,
            "paying is true, on the cards exiled with this permanent ('linkedExile') or the cards an effect before moved ('moved'), with no play, max, perOwner, player, remember or exileInstead; anyManaType needs paying",
          );
        }
      }
      // Silent-Blade Oni, Extract Brain (CR 608.2g, 402.3): the cards a `handCards` named, cast from the hand they are in.
      if (e.fromHand !== undefined) {
        if (
          e.fromHand !== true ||
          kindOf(objects) !== 'moved' ||
          e.play !== undefined ||
          e.max !== undefined ||
          e.perOwner !== undefined ||
          e.player !== undefined ||
          e.remember !== undefined ||
          e.paying !== undefined ||
          e.creatureGains !== undefined
        ) {
          issue(
            out,
            `${path}.fromHand`,
            "fromHand is true, on the cards an effect before moved ('moved'), with no play, max, perOwner, player, remember, paying or creatureGains",
          );
        }
      }
      // River Song's Diary (CR 608.2d, 608.2g): "choose one of them at random. You may cast it": one card picked from the exiled cards, cast for free if it can be.
      if (e.atRandom !== undefined) {
        if (
          e.atRandom !== true ||
          (kindOf(objects) !== 'linkedExile' && kindOf(objects) !== 'moved') ||
          e.play !== undefined ||
          e.max !== undefined ||
          e.perOwner !== undefined ||
          e.player !== undefined ||
          e.remember !== undefined ||
          e.paying !== undefined ||
          e.fromHand !== undefined ||
          e.filter !== undefined ||
          e.payInstead !== undefined ||
          e.energyForMana !== undefined ||
          e.lifeForMana !== undefined
        ) {
          issue(
            out,
            `${path}.atRandom`,
            "atRandom is true, on the cards exiled with this permanent ('linkedExile') or the cards an effect before moved ('moved'), with no play, max, perOwner, player, remember, paying, fromHand, filter, payInstead, energyForMana or lifeForMana",
          );
        }
      }
      // The Face of Boe (CR 118.9, 702.62a): "pay its suspend cost rather than its mana cost", for one card of the hand.
      if (e.suspendCost !== undefined) {
        const chosen = objects as ChooseSelector;
        const others = [
          e.play,
          e.max,
          e.perOwner,
          e.player,
          e.remember,
          e.paying,
          e.fromHand,
          e.payInstead,
          e.energyForMana,
          e.lifeForMana,
          e.creatureGains,
          e.atRandom,
        ];
        if (
          e.suspendCost !== true ||
          kindOf(objects) !== 'choose' ||
          chosen.filter?.zone !== 'hand' ||
          chosen.alsoGraveyard !== undefined ||
          others.some((o) => o !== undefined)
        ) {
          issue(
            out,
            `${path}.suspendCost`,
            'suspendCost is true, on a card chosen from the hand, with no other rider',
          );
        }
      }
      // The Infamous Cruelclaw (CR 118.9, 701.9a): "by discarding a card rather than paying its mana cost": one discard of one card, for the card an effect before moved.
      if (e.payInstead !== undefined) {
        const only = e.payInstead;
        if (
          !Array.isArray(only) ||
          only.length !== 1 ||
          only[0]?.kind !== 'discard' ||
          only[0].count !== 1 ||
          only[0].filter !== undefined ||
          kindOf(objects) !== 'moved' ||
          e.play !== undefined ||
          e.max !== undefined ||
          e.perOwner !== undefined ||
          e.player !== undefined ||
          e.remember !== undefined ||
          e.paying !== undefined ||
          e.fromHand !== undefined ||
          e.creatureGains !== undefined
        ) {
          issue(
            out,
            `${path}.payInstead`,
            "payInstead is one discard of one card, on the cards an effect before moved ('moved'), with no play, max, perOwner, player, remember, paying, fromHand or creatureGains",
          );
        }
      }
      // Amped Raptor (CR 118.9, 107.14): "by paying an amount of {E} equal to its mana value rather than paying its mana cost", for the card an effect before moved.
      if (e.energyForMana !== undefined) {
        if (
          e.energyForMana !== true ||
          kindOf(objects) !== 'moved' ||
          e.payInstead !== undefined ||
          e.play !== undefined ||
          e.max !== undefined ||
          e.perOwner !== undefined ||
          e.player !== undefined ||
          e.remember !== undefined ||
          e.paying !== undefined ||
          e.fromHand !== undefined ||
          e.creatureGains !== undefined
        ) {
          issue(
            out,
            `${path}.energyForMana`,
            "energyForMana is true, on the cards an effect before moved ('moved'), with no payInstead, play, max, perOwner, player, remember, paying, fromHand or creatureGains",
          );
        }
      }
      // Bismuth Mindrender (CR 118.9, 119.4): "by paying life equal to the spell's mana value rather than paying its mana cost", for the card an effect before moved.
      if (e.lifeForMana !== undefined) {
        if (
          e.lifeForMana !== true ||
          (kindOf(objects) !== 'moved' &&
            // Anrakyr the Traveller: "an artifact spell from your hand or graveyard by paying life equal to its mana value".
            !(
              kindOf(objects) === 'choose' &&
              (objects as ChooseSelector).filter?.zone === 'hand' &&
              (objects as ChooseSelector).alsoGraveyard === true
            )) ||
          e.energyForMana !== undefined ||
          e.payInstead !== undefined ||
          e.play !== undefined ||
          e.max !== undefined ||
          e.perOwner !== undefined ||
          e.player !== undefined ||
          e.remember !== undefined ||
          e.paying !== undefined ||
          e.fromHand !== undefined ||
          e.creatureGains !== undefined
        ) {
          issue(
            out,
            `${path}.lifeForMana`,
            "lifeForMana is true, on the cards an effect before moved ('moved'), with no energyForMana, payInstead, play, max, perOwner, player, remember, paying, fromHand or creatureGains",
          );
        }
      }
      // D-655: "an Aura spell from among them": a filter for the cards a reference names; a choice from the hand has its own.
      if (e.filter !== undefined) {
        if (kindOf(objects) === 'choose') {
          issue(out, `${path}.filter`, 'a choice from the hand has its own filter');
        } else {
          checkFilter(e.filter, `${path}.filter`, out);
        }
      }
      // Spectral Arcanist (issue 178): "from a graveyard": a card chosen from the graveyards of every player.
      if (
        e.anyGraveyard !== undefined &&
        (e.anyGraveyard !== true ||
          kindOf(objects) !== 'choose' ||
          (objects as ChooseSelector).filter?.zone !== 'graveyard')
      ) {
        issue(
          out,
          `${path}.anyGraveyard`,
          'anyGraveyard is true, only for a card chosen from the graveyard',
        );
      }
      if (e.exileInstead !== undefined && kindOf(objects) !== 'choose') {
        issue(out, `${path}.exileInstead`, 'exileInstead is for a card chosen from the graveyard');
      }
      if (kindOf(objects) === 'choose') {
        const choose = objects as ChooseSelector;
        // Counterpoint (CR 608.2g, 202.3, 608.2h): "with mana value less than or equal to that spell's mana value": the limit is the mana value of a target of this spell, worked out as the effect
        // starts (`rules/effects.ts`), so the rest of the filter is checked without it.
        const limit = choose.filter?.manaValueAtMost;
        if (
          limit !== undefined &&
          typeof limit === 'object' &&
          limit.kind === 'manaValueOf' &&
          kindOf(limit.of) === 'target'
        ) {
          const { manaValueAtMost: _limit, ...rest } = choose.filter;
          void _limit;
          // Reinterpret: "cast a spell with equal or lesser mana value from your hand" than the countered spell: or from the hand.
          if (choose.filter.zone !== 'graveyard' && choose.filter.zone !== 'hand') {
            issue(
              out,
              `${path}.objects.filter.manaValueAtMost`,
              'the mana value of a target is the limit only of a card chosen from the graveyard or the hand',
            );
          }
          checkAmount(limit, `${path}.objects.filter.manaValueAtMost`, scope, out);
          checkFilter(rest, `${path}.objects.filter`, out);
        } else {
          checkFilter(choose.filter, `${path}.objects.filter`, out);
        }
        // Issue 102 (Diviner of Mist): or from the controller's graveyard, with the rider that exiles the spell.
        if (
          choose.filter?.zone !== 'hand' &&
          choose.filter?.zone !== 'graveyard' &&
          choose.filter?.zone !== 'command'
        ) {
          issue(
            out,
            `${path}.objects.filter.zone`,
            'the card is chosen from the hand, the graveyard or the command zone: the filter says zone "hand", "graveyard" or "command"',
          );
        }
        // Geode Golem (CR 903.8, 608.2g): "cast your commander from the command zone": the commander of the controller, nothing else about the card.
        if (
          choose.filter?.zone === 'command' &&
          (e.play !== undefined ||
            e.max !== undefined ||
            e.exileInstead !== undefined ||
            choose.filter.commander !== 'yours')
        ) {
          issue(
            out,
            `${path}.objects.filter`,
            'a card chosen from the command zone is the commander of the controller (commander "yours"), cast, with no play, max or exileInstead',
          );
        }
        if (
          e.exileInstead !== undefined &&
          (e.exileInstead !== true || choose.filter?.zone !== 'graveyard')
        ) {
          issue(
            out,
            `${path}.exileInstead`,
            'exileInstead is true, only for a card chosen from the graveyard',
          );
        }
        if (
          choose.count !== undefined ||
          choose.anyNumber !== undefined ||
          choose.atLeastOne !== undefined ||
          choose.greatest !== undefined ||
          choose.least !== undefined ||
          choose.dealtCombatDamageToYou !== undefined ||
          choose.fractionOfOwn !== undefined ||
          choose.optional !== undefined
        ) {
          issue(
            out,
            `${path}.objects`,
            'one card is chosen: no count, anyNumber, greatest or optional',
          );
        }
        if (filterSome(choose.filter, (f) => f.owner !== undefined || f.stackKind !== undefined)) {
          issue(
            out,
            `${path}.objects.filter`,
            "the cards are in the controller's hand: no owner or stackKind",
          );
        }
      } else if (
        kindOf(objects) === 'moved' ||
        kindOf(objects) === 'linkedExile' ||
        kindOf(objects) === 'target'
      ) {
        checkRef(objects as ObjectRef, 'object', `${path}.objects`, scope, out);
        // CR 115.1, 608.2b: a target card of a graveyard: one card, cast or played, with none of the several-card or other-player forms.
        if (
          kindOf(objects) === 'target' &&
          (e.max !== undefined ||
            e.perOwner !== undefined ||
            e.player !== undefined ||
            e.remember !== undefined ||
            e.filter !== undefined)
        ) {
          issue(
            out,
            `${path}.objects`,
            'a target card has no max, perOwner, player, remember or filter',
          );
        }
      } else {
        issue(
          out,
          `${path}.objects`,
          "the card is chosen from the hand, or is 'moved', 'linkedExile' or a target",
        );
      }
      break;
    }
    case 'castCard':
      // CR 608.2g (D-350): "you may cast target [card] from a graveyard": the card is a target of the ability (a card in a graveyard when the ability resolves).
      if (kindOf(e.object) === 'this') {
        // CR 113.6b (Sproutback Trudge): the card itself, which only an ability that works from its graveyard can name there (`validateCard` checks `functionsIn`).
        if (scope.owner !== 'ability') {
          issue(out, `${path}.object`, 'casting this card is the effect of an ability');
        }
      } else if (kindOf(e.object) === 'moved') {
        // CR 608.2g (Chandra, Torch of Defiance): "Exile the top card of your library. You may cast that card": the card an earlier effect of the sequence exiled, cast as the effect resolves.
        checkRef(e.object as ObjectRef, 'object', `${path}.object`, scope, out);
      } else if (kindOf(e.object) === 'triggerSubject') {
        // CR 701.9a (Oskar, Rubbish Reclaimer): "Whenever you discard a nonland card, you may cast it from your graveyard": the card the trigger is about.
        checkSubjectRef(e.object as ObjectRef, 'permanent', `${path}.object`, scope, out);
      } else if (kindOf(e.object) !== 'target') {
        issue(
          out,
          `${path}.object`,
          'the card to cast is a target, this card, the card an earlier effect moved or the card a trigger is about',
        );
      } else {
        checkRef(e.object as ObjectRef, 'object', `${path}.object`, scope, out);
      }
      if (e.anyManaType !== undefined && e.anyManaType !== true) {
        issue(out, `${path}.anyManaType`, 'anyManaType must be true when present');
      }
      if (e.exileInstead !== undefined && e.exileInstead !== true) {
        issue(out, `${path}.exileInstead`, 'exileInstead must be true when present');
      }
      if (e.free !== undefined && e.free !== true) {
        issue(out, `${path}.free`, 'free must be true when present');
      }
      if (e.free === true && e.anyManaType === true) {
        issue(
          out,
          `${path}.free`,
          'a spell cast without paying its mana cost has no mana to spend',
        );
      }
      if (e.remember !== undefined && e.remember !== true) {
        issue(out, `${path}.remember`, 'remember must be true when present');
      }
      break;
    case 'fight':
      // CR 701.14 (D-145): creatures fight. Without a pairing each side is one creature; with `differentChosen` the group on the
      // other side is a selector the controller pairs the fighters with.
      checkAffectedObjects(e.fighters, `${path}.fighters`, scope, out);
      checkAffectedObjects(e.against, `${path}.against`, scope, out);
      if (e.pairing !== undefined && e.pairing !== 'differentChosen') {
        issue(out, `${path}.pairing`, `unknown pairing ${JSON.stringify(e.pairing)}`);
      }
      if (e.pairing === undefined) {
        for (const key of ['fighters', 'against'] as const) {
          if (kindOf(e[key]) === 'each') {
            issue(
              out,
              `${path}.${key}`,
              'a plain fight names one creature on each side: name a group only with a pairing',
            );
          }
        }
      } else if (kindOf(e.against) !== 'each') {
        issue(
          out,
          `${path}.against`,
          'with a pairing the creatures to fight are a group (an each selector)',
        );
      }
      break;
    case 'revealUntil':
      if (e.from !== undefined) {
        checkPlayerSelector(e.from, `${path}.from`, scope, out);
        // `perPlayer`: every player named reveals from their own library (Consuming Aberration).
        if (e.perPlayer !== true) checkSinglePlayer(e.from, `${path}.from`, 'revealUntil', out);
      }
      // D-145: "reveal cards until you reveal a land card": a filter of cards in the library, and where the card found goes.
      // CR 701.21a (Descendants' Fury): after a sacrifice (or the offer of one) in the same sequence the cards may share a creature type with what was sacrificed.
      checkFilter(e.filter, `${path}.filter`, out, undefined, scope.diesTrigger === true, {
        ...(scope.sacrificedEarlier === true ? { afterSacrifice: true } : {}),
      });
      if (
        filterSome(
          e.filter,
          (f) =>
            f.zone !== undefined ||
            f.controller !== undefined ||
            f.owner !== undefined ||
            f.stackKind !== undefined ||
            f.other !== undefined ||
            readsCombatOrSourceBesidesNamed(f),
        )
      ) {
        issue(
          out,
          `${path}.filter`,
          'the cards are in the library: no zone, controller, owner, stackKind, other, or anything read from the game',
        );
      }
      // CR 205.2a, 608.2h (Reality Scramble): "shares a card type with that permanent" reads the target of the spell or ability, which must have one.
      if (
        filterSome(e.filter, (f) => f.sharesCardTypeWith === 'target') &&
        ![...scope.targets.values()].includes('object')
      ) {
        issue(
          out,
          `${path}.filter.sharesCardTypeWith`,
          "sharesCardTypeWith 'target' in a revealUntil needs an object target slot of the spell or ability",
        );
      }
      // Bag of Tricks (CR 706.2, 202.3): "a creature card with mana value equal to the result": the die rolled earlier in the same sequence.
      if (kindOf(e.filter?.manaValueAtMost) === 'dieResult' && scope.dieSides === undefined) {
        issue(
          out,
          `${path}.filter.manaValueAtMost`,
          'dieResult needs a rollDie before it in the same sequence (the result of the roll is what it reads)',
        );
      }
      if (!isOneOf(e.put, ['battlefield', 'hand', 'exile', 'graveyard', 'none'])) {
        issue(
          out,
          `${path}.put`,
          `a revealed card is put onto the battlefield, into the hand, into the graveyard, into exile or (the card found stays, for the effects after it) nowhere, not ${JSON.stringify(e.put)}`,
        );
      }
      if (e.tapped !== undefined && (e.tapped !== true || e.put !== 'battlefield')) {
        issue(
          out,
          `${path}.tapped`,
          'tapped is true, and only for a card put onto the battlefield',
        );
      }
      // Issue 103 (CR 701.20, 701.24): "until you reveal a creature card for each wild vote", then the rest is shuffled in by the effect after it.
      if (e.count !== undefined) {
        if (e.put === 'none') {
          issue(out, `${path}.count`, 'a count of cards found does not go with put none');
        }
        if (typeof e.count === 'number' && (!isCount(e.count) || e.count < 1)) {
          issue(out, `${path}.count`, 'a number of cards to find is a whole number from 1');
        } else if (typeof e.count !== 'number') {
          checkAmount(e.count, `${path}.count`, scope, out);
        }
      }
      if (
        e.rest !== undefined &&
        e.rest !== 'stay' &&
        e.rest !== 'bottomChosen' &&
        e.rest !== 'graveyard' &&
        e.rest !== 'hand' &&
        e.rest !== 'exile'
      ) {
        issue(
          out,
          `${path}.rest`,
          'rest is stay, bottomChosen, graveyard, hand or exile when present',
        );
      }
      // Demonic Consultation (CR 701.13): "exile all other cards revealed this way" goes with a card found put into the hand, from your own library.
      if (e.rest === 'exile' && (e.put !== 'hand' || e.from !== undefined)) {
        issue(
          out,
          `${path}.rest`,
          'rest exile goes with a card found put into the hand, from your own library',
        );
      }
      // CR 201.4, 608.2d: "with the chosen name" reads a name a `chooseCardName` of the same resolution chose; with none it would match nothing.
      if (e.filter.chosenName === true && scope.choseCardName !== true) {
        issue(
          out,
          `${path}.filter.chosenName`,
          'chosenName needs a chooseCardName before it in the same sequence',
        );
      }
      // Treasure Hunt (CR 701.20a, 608.2c): "then put all cards revealed this way into your hand": the card found goes into the hand too, from the controller's own library.
      if (e.rest === 'hand' && (e.put !== 'hand' || e.from !== undefined)) {
        issue(
          out,
          `${path}.rest`,
          'rest hand goes with a card found put into the hand, from your own library',
        );
      }
      // Issue 102 (Consuming Aberration): "then puts those cards into their graveyard": the cards found and the rest both go to the graveyard.
      // Curse of Unbinding (CR 701.20a, 404.1): or the card found is put onto the battlefield (or into the hand) and the others go to the graveyard. Not with `put: 'none'`, where the card
      // found stays in the library for the effects after it.
      if (e.rest === 'graveyard' && e.put === 'none') {
        issue(out, `${path}.rest`, 'rest graveyard goes with a card found that is put somewhere');
      }
      if (
        e.perPlayer !== undefined &&
        (e.perPlayer !== true ||
          e.from === undefined ||
          !(
            (e.put === 'graveyard' && e.rest === 'graveyard') ||
            // Gift of Perfection (CR 701.20a): each player reveals, nothing is moved; the cards found are `moved` and the cards revealed go on the bottom later (`bottomRevealed`).
            (e.put === 'none' && e.rest === 'stay')
          ) ||
          e.count !== undefined)
      ) {
        issue(
          out,
          `${path}.perPlayer`,
          'perPlayer is true, only with from, put graveyard with rest graveyard (or put none with rest stay) and no count',
        );
      }
      // Issue 81 (Jhoira, Proteus Staff): whose library is revealed, and who controls the card put onto the battlefield.
      if (e.from !== undefined) {
        checkPlayerSelector(e.from, `${path}.from`, scope, out);
      }
      if (
        e.putUnder !== undefined &&
        (e.putUnder !== 'revealer' || e.from === undefined || e.put !== 'battlefield')
      ) {
        issue(
          out,
          `${path}.putUnder`,
          'putUnder is revealer, only with from and a card put onto the battlefield',
        );
      }
      break;
    case 'gainLevel':
      // CR 716.2a (D-235): the level the Class gains is 2 or more (level 1 is the one it has).
      if (!Number.isSafeInteger(e.level) || e.level < 2) {
        issue(out, `${path}.level`, 'the level a Class gains is a whole number from 2');
      }
      if (scope.owner !== 'ability') {
        issue(out, path, 'only an ability of a permanent gains a level');
      }
      break;
    case 'becomeForetold':
      // CR 702.143d (Ethereal Valkyrie): the cards an earlier instruction moved; a foretell cost of its own is a whole number of generic mana off the mana cost.
      checkObjectSelector(e.objects, `${path}.objects`, scope, out);
      if (e.costReduction !== undefined && !isCount(e.costReduction)) {
        issue(out, `${path}.costReduction`, 'costReduction must be a whole number of at least 0');
      }
      break;
    case 'flip':
      // CR 710, 110.5: "flip this creature": the permanent the ability belongs to; the only form the engine runs. A spell has no permanent of its own to flip.
      if (e.objects.kind !== 'this') {
        issue(out, `${path}.objects`, 'flip is for "this" only (CR 710)');
      } else if (scope.owner !== 'ability') {
        issue(out, path, 'only an ability of a permanent flips it');
      }
      break;
    case 'solve':
      // CR 719.3a: no fields; the permanent the ability belongs to.
      if (scope.owner !== 'ability') {
        issue(out, path, 'only an ability of a permanent becomes solved');
      }
      break;
    case 'harness':
      // CR 701.64a: no fields; the permanent the ability belongs to.
      if (scope.owner !== 'ability') {
        issue(out, path, 'only an ability of a permanent becomes harnessed');
      }
      break;
    case 'monstrosity':
      // CR 701.37a (D-445): N counters on the permanent the ability belongs to; an amount that is a whole number of one or more, or a count the game reads.
      checkAmount(e.count, `${path}.count`, scope, out);
      if (typeof e.count === 'number' && !(Number.isSafeInteger(e.count) && e.count >= 1)) {
        issue(out, `${path}.count`, 'monstrosity puts one or more counters');
      }
      if (scope.owner !== 'ability') {
        issue(out, path, 'only an ability of a permanent becomes monstrous');
      }
      break;
    case 'renown':
      // CR 702.112a: N counters on the permanent the ability belongs to; an amount that is a whole number of one or more, or a count the game reads.
      checkAmount(e.count, `${path}.count`, scope, out);
      if (typeof e.count === 'number' && !(Number.isSafeInteger(e.count) && e.count >= 1)) {
        issue(out, `${path}.count`, 'renown puts one or more counters');
      }
      if (scope.owner !== 'ability') {
        issue(out, path, 'only an ability of a permanent becomes renowned');
      }
      break;
    case 'saddle':
      // CR 702.171a: no fields; the permanent the ability belongs to becomes saddled.
      if (scope.owner !== 'ability') {
        issue(out, path, 'only an ability of a permanent becomes saddled');
      }
      break;
    case 'exileRandomFromGraveyard':
      // CR 701.13 (D-235): no fields.
      break;
    case 'chooseRandomFromGraveyard':
      // CR 608.2c (Death Toll deck group B): one or more cards of the controller's graveyard, described by a filter of cards.
      if (!Number.isSafeInteger(e.count) || e.count < 1) {
        issue(out, `${path}.count`, 'count is a whole number of one or more');
      }
      if (e.player !== undefined) {
        if (kindOf(e.player) !== 'target') {
          issue(out, `${path}.player`, "the graveyard is a target player's: 'target'");
        } else {
          checkPlayerSelector(e.player, `${path}.player`, scope, out);
        }
      }
      if (e.filter !== undefined) {
        checkFilter(e.filter, `${path}.filter`, out);
        if (
          filterSome(
            e.filter,
            (f) =>
              f.zone !== undefined ||
              f.controller !== undefined ||
              f.owner !== undefined ||
              f.stackKind !== undefined ||
              readsCombatOrSource(f),
          )
        ) {
          issue(
            out,
            `${path}.filter`,
            'the cards are in your graveyard: no zone, controller, owner, stackKind, or anything read from the game',
          );
        }
      }
      break;
    case 'randomSplit':
      // CR 608.2c (Sinister Waltz): `count` of the objects named come back at random, the others go to the bottom of the library.
      checkObjectSelector(e.objects, `${path}.objects`, scope, out);
      if (e.objects?.kind !== 'target') {
        issue(
          out,
          `${path}.objects`,
          'randomSplit picks among the targets of the spell or ability',
        );
      }
      if (!Number.isSafeInteger(e.count) || e.count < 1) {
        issue(out, `${path}.count`, 'count is a whole number of one or more');
      }
      if (e.picked !== 'battlefield' || e.rest !== 'libraryBottom') {
        issue(
          out,
          path,
          'randomSplit puts the picked cards onto the battlefield and the rest on the bottom of the library',
        );
      }
      break;
    case 'exileRandomFromHand':
      // CR 701.13 (D-393): one player exiles one card of their own hand at random, and `moved` names it, so the selector names one player.
      checkPlayerSelector(e.player, `${path}.player`, scope, out);
      if (!SINGLE_PLAYER_KINDS.includes(e.player?.kind)) {
        issue(
          out,
          `${path}.player`,
          'exileRandomFromHand names one player (you, a target, the controller or owner of an object, the trigger player or the defending player): "moved" is the one card',
        );
      }
      break;
    case 'revealRandomFromHand':
      // CR 701.20a (Planeswalker's Mischief): one player reveals a card of their own hand at random; what matches is run with that card as `moved`.
      checkPlayerSelector(e.player, `${path}.player`, scope, out);
      if (!SINGLE_PLAYER_KINDS.includes(e.player?.kind)) {
        issue(out, `${path}.player`, 'revealRandomFromHand names one player');
      }
      checkFilter(e.ifMatches, `${path}.ifMatches`, out);
      checkEffect(
        e.onMatch,
        `${path}.onMatch`,
        { ...scope, xAllowed: false, movedAvailable: true },
        out,
      );
      break;
    case 'phaseOut':
      // CR 702.26 (D-234): the permanents an object selector names phase out.
      checkObjectSelector(e.objects, `${path}.objects`, scope, out);
      if (
        e.until !== undefined &&
        ((e.until !== 'sourceLeaves' && e.until !== 'whileSourceTapped') ||
          scope.owner !== 'ability')
      ) {
        issue(
          out,
          `${path}.until`,
          "until is 'sourceLeaves' or 'whileSourceTapped' in an ability of a permanent",
        );
      }
      if (
        e.tappedWhenPhasedIn !== undefined &&
        (e.tappedWhenPhasedIn !== true || e.until === undefined)
      ) {
        issue(out, `${path}.tappedWhenPhasedIn`, 'tappedWhenPhasedIn is true, with until');
      }
      break;
    case 'phaseIn':
      // The Pandorica (CR 702.26c): the permanents a delayed ability was made about.
      checkObjectSelector(e.objects, `${path}.objects`, scope, out);
      break;
    case 'becomeCopyOfCard':
      // D-232: the cards a `leftGraveyard` trigger is about, one of which the permanents become a copy of until end of turn.
      if (scope.triggerCards !== true) {
        issue(out, path, 'becomeCopyOfCard needs a trigger about the cards that left a graveyard');
      }
      checkObjectSelector(e.objects, `${path}.objects`, scope, out);
      if (!Array.isArray(e.types) || e.types.length === 0) {
        issue(out, `${path}.types`, 'becomeCopyOfCard names the card types it may copy');
      } else {
        checkEnumList(out, `${path}.types`, e.types, CARD_TYPES, 'card type');
      }
      if (e.duration !== 'untilEndOfTurn') {
        issue(out, `${path}.duration`, 'the copy lasts until end of turn');
      }
      break;
    case 'splitCostExiled':
      // D-232: only the activated ability whose cost exiles cards from the graveyard has cards to split (checked with the ability, `checkActivated`).
      if (scope.exiledCost !== true) {
        issue(
          out,
          path,
          'splitCostExiled needs an activated ability whose cost exiles cards from the graveyard',
        );
      }
      if (e.chosenTo !== 'libraryBottom' || e.otherTo !== 'battlefieldTapped') {
        issue(
          out,
          path,
          'splitCostExiled puts the chosen card on the bottom of the library and returns the other tapped',
        );
      }
      break;
    case 'returnGraveyardPair':
      // D-272: the one card type both chosen cards must have ("a creature card"); the rest of the wording is fixed by the effect.
      if (!(CARD_TYPES as readonly string[]).includes(e.cardType)) {
        issue(out, `${path}.cardType`, 'returnGraveyardPair names one card type');
      }
      // CR 304.4, 307.4: an instant or a sorcery would stay in the graveyard, and the engine does not apply that to this return.
      if (e.cardType === 'instant' || e.cardType === 'sorcery') {
        issue(out, `${path}.cardType`, 'returnGraveyardPair cannot return an instant or a sorcery');
      }
      break;
    case 'sparePermanents':
      // D-231: the card types the controller chooses a permanent of, for each player.
      if (!Array.isArray(e.types) || e.types.length === 0) {
        issue(out, `${path}.types`, 'sparePermanents needs the list of card types to choose');
      } else {
        checkEnumList(out, `${path}.types`, e.types, CARD_TYPES, 'card type');
      }
      if (e.typesOnly !== undefined && (e.typesOnly !== true || e.own !== undefined)) {
        issue(out, `${path}.typesOnly`, 'typesOnly is true or absent, and not with own');
      }
      // D-484: "Each opponent chooses a permanent they control of each permanent type and sacrifices the rest": the players choose for themselves.
      if (e.own !== undefined) {
        checkPlayerSelector(e.own.players, `${path}.own.players`, scope, out);
        if (e.own.players?.kind !== 'eachPlayer' && e.own.players?.kind !== 'eachOpponent') {
          issue(
            out,
            `${path}.own.players`,
            'the players who choose for themselves are each player or each opponent',
          );
        }
        if (e.own.typesOnly !== undefined && e.own.typesOnly !== true) {
          issue(out, `${path}.own.typesOnly`, 'typesOnly is true or absent');
        }
        // Cataclysmic Gearhulk (CR 701.21a): lands are neither chosen nor sacrificed; with `typesOnly` only the named types are sacrificed already.
        if (e.own.nonland !== undefined && (e.own.nonland !== true || e.own.typesOnly === true)) {
          issue(out, `${path}.own.nonland`, 'nonland is true or absent, and not with typesOnly');
        }
        if (
          e.own.counter !== undefined &&
          (typeof e.own.counter !== 'string' || e.own.counter === '')
        ) {
          issue(out, `${path}.own.counter`, 'counter names the kind of counter put on each kept');
        }
        // Divine Reckoning (CR 701.8): the permanents of the named types that are not kept are destroyed.
        if (
          e.own.destroy !== undefined &&
          (e.own.destroy !== true || e.own.typesOnly !== true || e.own.counter !== undefined)
        ) {
          issue(
            out,
            `${path}.own.destroy`,
            'destroy is true or absent, with typesOnly, without counter',
          );
        }
        if (e.own.cantAttackYou !== undefined) {
          if (e.own.cantAttackYou !== true) {
            issue(out, `${path}.own.cantAttackYou`, 'cantAttackYou is true or absent');
          }
          if (e.own.counter === undefined) {
            issue(
              out,
              `${path}.own.cantAttackYou`,
              'cantAttackYou lasts while the counter does: it needs counter',
            );
          }
        }
      }
      break;
    case 'eachOpponentChoosesGraveyardCard':
      if (e.own !== undefined && e.own !== true)
        issue(out, `${path}.own`, 'own is true when present');
      // CR 404.1: the cards are in the controller's graveyard (with `own`, each opponent's): a filter of that zone with no owner or controller of its own.
      checkFilter(e.filter, `${path}.filter`, out, scope);
      if (
        e.filter.zone !== 'graveyard' ||
        e.filter.controller !== undefined ||
        e.filter.owner !== undefined
      ) {
        issue(
          out,
          `${path}.filter`,
          'the cards each opponent chooses are in the graveyard of the controller: zone "graveyard", no controller or owner',
        );
      }
      break;
    case 'returnUnlessDraw':
      // CR 101.4, 608.2d (Decoy Gambit): the creatures named by a target slot of the spell or ability (one for each opponent): the opponents who control them choose.
      if (kindOf(e.objects) !== 'target') {
        issue(out, `${path}.objects`, 'returnUnlessDraw names the creatures of a target slot');
      } else {
        checkRef(e.objects as ObjectRef, 'object', `${path}.objects`, scope, out);
      }
      break;
    case 'exileOwnHandCard':
      // CR 701.13, 402.1 (Arcane Artisan): "target player exiles a card from their hand": the players of the selector, each choosing among their own cards.
      checkPlayerSelector(e.players, `${path}.players`, scope, out);
      if (e.optional !== undefined && e.optional !== true) {
        issue(out, `${path}.optional`, 'optional must be true when present');
      }
      if (e.filter !== undefined) {
        checkFilter(e.filter, `${path}.filter`, out);
        if (
          e.filter.zone !== 'hand' ||
          (e.filter.controller !== undefined && e.filter.controller !== 'you')
        ) {
          issue(out, `${path}.filter`, 'the filter must describe cards in the hand');
        }
      }
      break;
    case 'timeTravel':
      // CR 701.56a: `times` repeats the action.
      if (e.times !== undefined && !(Number.isInteger(e.times) && e.times > 0)) {
        issue(out, `${path}.times`, 'times must be a positive whole number');
      }
      break;
    case 'changeChosenCounter':
      checkRef(e.on, 'object', `${path}.on`, scope, out);
      break;
    case 'removeSuspendedTime':
      checkAmount(e.count, `${path}.count`, scope, out);
      break;
    case 'exileOwnGraveyardCard':
      // D-231: "each player exiles a card from their graveyard": the players of the selector, each choosing among their own cards.
      checkPlayerSelector(e.players, `${path}.players`, scope, out);
      // CR 607.2a (S.S. Botany Bay): the cards are remembered by the permanent whose ability exiles them.
      if (e.linked !== undefined) {
        if (e.linked !== true) issue(out, `${path}.linked`, 'linked must be true when present');
        if (scope.owner !== 'ability') {
          issue(
            out,
            `${path}.linked`,
            'cards exiled with this permanent: an ability of a permanent',
          );
        }
      }
      if (
        e.filter !== undefined &&
        (e.filter.zone !== 'graveyard' ||
          e.filter.controller !== undefined ||
          e.filter.owner !== undefined)
      ) {
        issue(
          out,
          `${path}.filter`,
          'the cards a player exiles are their own in the graveyard: zone "graveyard", no controller or owner',
        );
      }
      break;
    case 'eachPlayerMayPutFromHand':
      // Kynaios and Tiro of Meletis (CR 101.4, 608.2d): each player of the selector chooses among the cards of their own hand (or, for Tempt with Immortality, graveyard); a controller
      // of `you` only says "their".
      checkPlayerSelector(e.players, `${path}.players`, scope, out);
      checkFilter(e.filter, `${path}.filter`, out, scope);
      if (
        (e.filter.zone !== 'hand' && e.filter.zone !== 'graveyard') ||
        e.filter.owner !== undefined ||
        (e.filter.controller !== undefined && e.filter.controller !== 'you')
      ) {
        issue(
          out,
          `${path}.filter`,
          'the cards each player chooses are in their own hand or graveyard: zone "hand" or "graveyard", no owner, a controller only of "you"',
        );
      }
      break;
    case 'eachPlayerReturnsFromGraveyard':
      // CR 101.4, 205.3m, 608.2d: each player chooses among the cards of their own graveyard of the type they chose.
      checkPlayerSelector(e.players, `${path}.players`, scope, out);
      checkFilter(e.filter, `${path}.filter`, out, scope);
      if (
        e.filter.zone !== 'graveyard' ||
        e.filter.chosenType !== true ||
        e.filter.owner !== undefined ||
        e.filter.controller !== undefined
      ) {
        issue(
          out,
          `${path}.filter`,
          'the cards each player returns are of the type they chose, in their own graveyard: zone "graveyard", chosenType, no owner or controller',
        );
      }
      break;
    case 'draw':
    case 'discard':
      checkPlayerSelector(e.player, `${path}.player`, scope, out);
      // Dark Deal: "that many cards minus one", each player's own discard.
      if (e.kind === 'draw' && isDiscardedByAffected(e.count)) {
        if (!(scope.thisWay ?? []).includes('discardedByAffected')) {
          issue(out, `${path}.count`, 'discardedByAffected needs a discard effect before it');
        }
      } else if (e.kind === 'draw' && isHandPutByAffected(e.count)) {
        if (!(scope.thisWay ?? []).includes('handPutByAffected')) {
          issue(
            out,
            `${path}.count`,
            'handPutByAffected needs a move from a hand to a library before it',
          );
        }
      } else {
        checkAmount(e.count, `${path}.count`, scope, out);
      }
      // Galadriel group 3: "Draw a card and reveal it"; Mad Wizard's Lair: "Draw three cards and reveal them": a number of cards, drawn (not "up to"); `moved` names them afterwards.
      if (e.kind === 'draw' && e.reveal !== undefined) {
        if (
          e.reveal !== true ||
          typeof e.count !== 'number' ||
          e.count < 1 ||
          e.upTo !== undefined
        ) {
          issue(out, `${path}.reveal`, 'reveal is true, with a number of cards and no "up to"');
        }
      }
      // D-151: "Discard any number of cards": the player chooses how many, so `count` is 0 and nothing else narrows the choice.
      // Lorehold group 3: "Each player discards their hand": the hand as the instruction comes up, so `count` is 0 and nothing else narrows or chooses.
      if (e.kind === 'discard' && e.hand !== undefined) {
        if (
          e.hand !== true ||
          e.count !== 0 ||
          e.anyNumber !== undefined ||
          e.unless !== undefined ||
          e.random !== undefined
        ) {
          issue(
            out,
            `${path}.hand`,
            'hand is true, with a count of 0 and no "any number", "unless you discard" or "at random"',
          );
        }
      }
      if (e.kind === 'discard' && e.anyNumber !== undefined) {
        if (e.anyNumber !== true || e.count !== 0 || e.unless !== undefined) {
          issue(
            out,
            `${path}.anyNumber`,
            'anyNumber is true, with a count of 0 and no "unless you discard"',
          );
        }
      }
      // CR 701.9 (Nantuko Cultivator): "Discard any number of land cards": a filter of the cards in the hand, for a discard of any number; or (Dokuchi Silencer) "discard a creature
      // card", a whole number of cards of the kind.
      if (e.kind === 'discard' && e.cards !== undefined) {
        checkFilter(e.cards, `${path}.cards`, out);
        const counted =
          typeof e.count === 'number' &&
          e.count >= 1 &&
          e.hand === undefined &&
          e.random === undefined &&
          e.unless === undefined &&
          e.upTo === undefined;
        if (e.anyNumber !== true && !counted && e.hand !== true) {
          issue(
            out,
            `${path}.cards`,
            'the kind of card goes with anyNumber or hand, or with a whole count of at least 1 and none of hand, random, unless or upTo',
          );
        }
        if (
          filterSome(
            e.cards,
            (f) =>
              f.zone !== undefined ||
              f.controller !== undefined ||
              f.owner !== undefined ||
              f.stackKind !== undefined,
          )
        ) {
          issue(
            out,
            `${path}.cards`,
            'the card described is one in the hand: no zone, controller, owner or stackKind',
          );
        }
      }
      if (e.kind === 'discard' && e.revealsHand !== undefined) {
        if (e.revealsHand !== true || e.hand !== true) {
          issue(out, `${path}.revealsHand`, 'revealsHand is true, and goes with hand');
        }
      }
      // CR 701.9, 107.1c: "Discard up to N cards": the player chooses how many, up to `count`, so no other way of choosing goes with it.
      if (e.kind === 'discard' && e.upTo !== undefined) {
        if (
          e.upTo !== true ||
          e.anyNumber !== undefined ||
          e.hand !== undefined ||
          e.random !== undefined ||
          e.unless !== undefined ||
          e.together !== undefined
        ) {
          issue(
            out,
            `${path}.upTo`,
            'upTo is true, and goes with none of anyNumber, hand, random, unless or together',
          );
        }
      }
      // D-139: "discard N cards unless you discard an artifact card": a filter of the cards in the hand.
      if (e.kind === 'discard' && e.unless !== undefined) {
        checkFilter(e.unless, `${path}.unless`, out);
        if (
          filterSome(
            e.unless,
            (f) =>
              f.zone !== undefined ||
              f.controller !== undefined ||
              f.owner !== undefined ||
              f.stackKind !== undefined,
          )
        ) {
          issue(
            out,
            `${path}.unless`,
            'the card described is one in the hand: no zone, controller, owner or stackKind',
          );
        }
      }
      // D-209: "Discard a card at random": nobody chooses, so neither "any number" nor "unless you discard" goes with it.
      if (e.kind === 'discard' && e.random !== undefined) {
        if (e.random !== true || e.anyNumber !== undefined || e.unless !== undefined) {
          issue(
            out,
            `${path}.random`,
            'random is true, and goes with neither anyNumber nor "unless you discard"',
          );
        }
      }
      // CR 701.9, 101.4 (Plaguecrafter): the players choose in turn and all the chosen cards go together; nobody chooses a random or a whole-hand discard.
      if (e.kind === 'discard' && e.together !== undefined) {
        if (e.together !== true || e.random !== undefined || e.hand !== undefined) {
          issue(out, `${path}.together`, 'together is true, and goes with neither random nor hand');
        }
      }
      if (e.kind === 'draw' && (e as { unless?: unknown }).unless !== undefined) {
        issue(out, `${path}.unless`, 'only a discard has an "unless you discard" alternative');
      }
      break;
    case 'doublePlayerCounters':
      // Issue 105 (CR 701.10, 122.1): each player the selector names doubles their own counters.
      checkPlayerSelector(e.player, `${path}.player`, scope, out);
      break;
    case 'gainLife':
    case 'loseLife':
    case 'gainEnergy':
    case 'gainExperience':
    case 'gainRad':
    case 'givePoison':
    case 'increaseSpeed':
      checkPlayerSelector(e.player, `${path}.player`, scope, out);
      // D-365: "the life that player lost this turn" is the whole amount of a `loseLife`, read for each player it affects (`rules/life-amounts.ts`).
      if (kindOf(e.amount) === 'lifeLostThisTurn' || kindOf(e.amount) === 'attackersOfAffected') {
        if (e.kind !== 'loseLife') {
          issue(out, `${path}.amount`, `${kindOf(e.amount)} is the amount of a loseLife effect`);
        }
      } else if (
        kindOf(e.amount) === 'thisWay' &&
        (e.amount as { what?: unknown }).what === 'destroyedCreaturesOfAffected'
      ) {
        // CR 608.2c: "each player loses life equal to the number of creatures they controlled that were destroyed this way": each player's own number.
        if (e.kind !== 'loseLife') {
          issue(
            out,
            `${path}.amount`,
            'destroyedCreaturesOfAffected is the amount of a loseLife effect',
          );
        } else if (!(scope.thisWay ?? []).includes('destroyedCreaturesOfAffected')) {
          issue(
            out,
            `${path}.amount`,
            'destroyedCreaturesOfAffected needs a destroy effect before it',
          );
        }
      } else {
        const lifeEffect = e.kind === 'gainLife' || e.kind === 'loseLife';
        checkAmount(
          e.amount,
          `${path}.amount`,
          lifeEffect ? { ...scope, lifeAffected: e.player } : scope,
          out,
        );
      }
      break;
    case 'meld':
      // CR 701.42a (D-278): the creature named `partner` and the name of the combined face the two become; `validateCard` checks them against the card.
      if (typeof e.partner !== 'string' || e.partner === '') {
        issue(
          out,
          `${path}.partner`,
          'the name of the card to meld with must be a non-empty string',
        );
      }
      if (typeof e.result !== 'string' || e.result === '') {
        issue(out, `${path}.result`, 'the name of the melded face must be a non-empty string');
      }
      break;
    case 'loseGame':
      // CR 104.3e (D-269): the players the selector names lose the game; no other operand.
      checkPlayerSelector(e.player, `${path}.player`, scope, out);
      break;
    case 'winGame':
      // CR 104.2b: one player wins the game; a selector that names several players has no meaning ("each opponent wins").
      checkPlayerSelector(e.player, `${path}.player`, scope, out);
      if (
        e.player?.kind === 'eachPlayer' ||
        e.player?.kind === 'eachOpponent' ||
        e.player?.kind === 'eachOtherOpponent' ||
        e.player?.kind === 'eachPlayerExcept' ||
        e.player?.kind === 'all'
      ) {
        issue(out, `${path}.player`, 'only one player wins the game: name a single player');
      }
      break;
    case 'exchangeLifeWithPt':
      // CR 701.12g: one player and one permanent swap their values.
      checkPlayerSelector(e.player, `${path}.player`, scope, out);
      if (
        e.player.kind === 'eachOpponent' ||
        e.player.kind === 'eachOtherOpponent' ||
        e.player.kind === 'eachPlayerExcept' ||
        e.player.kind === 'all'
      ) {
        issue(out, `${path}.player`, 'an exchange is made by one player: name a single player');
      }
      break;
    case 'exchangePower':
      // CR 701.12a, 701.12g (Serene Master): two named permanents swap power.
      checkRef(e.first, 'object', `${path}.first`, scope, out);
      checkRef(e.second, 'object', `${path}.second`, scope, out);
      if (e.duration !== 'thisCombat' && e.duration !== 'untilEndOfTurn') {
        issue(out, `${path}.duration`, 'the exchange lasts this combat or until end of turn');
      }
      break;
    case 'lookPayLifeRedraw':
      // CR 119.4 (Lim-Dûl's Vault): a number of cards and of life, both positive.
      if (!Number.isInteger(e.count) || e.count < 1) {
        issue(out, `${path}.count`, 'the cards looked at are a whole number of 1 or more');
      }
      if (!Number.isInteger(e.life) || e.life < 1) {
        issue(out, `${path}.life`, 'the life paid is a whole number of 1 or more');
      }
      break;
    case 'exchangeLifeTotals':
      // CR 701.12a: two players swap their life totals; the selector names both (one slot of two targets).
      checkPlayerSelector(e.players, `${path}.players`, scope, out);
      break;
    case 'setLifeTotal':
      // CR 119.5 (D-201): a whole number, 0 or more.
      checkPlayerSelector(e.player, `${path}.player`, scope, out);
      checkAmount(e.amount, `${path}.amount`, scope, out);
      break;
    case 'addMana':
      checkManaProduction(e.mana, `${path}.mana`, out);
      // CR 106.12a, 605.1b: "add one mana of any type that land produced" reads the mana ability that triggered it: only a triggered mana ability has one.
      if (e.mana?.kind === 'producedType' && scope.triggeredMana !== true) {
        issue(
          out,
          `${path}.mana`,
          'one mana of a type the tapped permanent produced is only the effect of a "tapped for mana" triggered mana ability',
        );
      }
      if (e.mana?.kind === 'anyColorAmount' || e.mana?.kind === 'anyCombinationAmount') {
        issue(
          out,
          `${path}.mana`,
          'only a mana ability can ask for the color of an amount of mana',
        );
      }
      if (e.mana?.kind === 'eachColorAmong') {
        issue(
          out,
          `${path}.mana`,
          'only a mana ability adds a mana of each color among permanents',
        );
      }
      if (e.player !== undefined) {
        // D-229: the pool of one player a selector names; a fixed production only.
        checkPlayerSelector(e.player, `${path}.player`, scope, out);
        checkSinglePlayer(e.player, `${path}.player`, 'addMana', out);
        if (e.mana?.kind !== 'fixed')
          issue(out, `${path}.player`, 'only fixed mana is added to another player');
      }
      // D-151: "Add {R} for each tapped land your opponents control": an amount read as the effect runs.
      if (e.mana?.kind === 'fixed' && e.mana.times !== undefined) {
        checkAmount(e.mana.times, `${path}.mana.times`, scope, out);
      }
      // Narset of the Ancient Way (CR 106.6, 205.2a): "Spend this mana only to cast a noncreature spell": the card types the spell must not have. Jaya Ballard: "Spend this mana only to
      // cast instant or sorcery spells": the card types the spell must have one of. One list, not both.
      if (e.mana?.kind === 'fixed' && e.mana.spendOnly !== undefined) {
        const only = e.mana.spendOnly;
        const list = only.notTypes ?? only.types ?? only.noSpellsWithout;
        // CR 106.6, 702.143a (Niko Defies Destiny): "Spend this mana only to foretell cards or cast spells that have foretell": the one restriction with no card type.
        if (Object.keys(only).length === 1 && only.foretell === true) {
          // valid as it stands
        } else if (
          list === undefined ||
          Object.keys(only).length !== 1 ||
          !Array.isArray(list) ||
          list.length === 0
        ) {
          issue(
            out,
            `${path}.mana.spendOnly`,
            'an effect restricts its mana by card types: notTypes, types or noSpellsWithout',
          );
        } else {
          checkEnumList(
            out,
            `${path}.mana.spendOnly.${Object.keys(only)[0]}`,
            list,
            CARD_TYPES,
            'card type',
          );
        }
      }
      break;
    case 'addCounters':
      checkAffectedObjects(e.objects, `${path}.objects`, scope, out);
      if (e.counterOfTrigger === true) {
        // CR 122.6, 603.3d (Bold Plagiarist): the kind is written in as the trigger goes on the stack; the card leaves it empty and counts with `triggerDamage`.
        if (e.counter !== '')
          issue(out, `${path}.counter`, 'counterOfTrigger leaves counter empty');
        if (kindOf(e.count) !== 'triggerDamage') {
          issue(
            out,
            `${path}.count`,
            "counterOfTrigger counts 'triggerDamage', the counters put on",
          );
        }
      } else if (e.counterOfTrigger !== undefined) {
        issue(out, `${path}.counterOfTrigger`, 'counterOfTrigger is true when present');
      } else if (e.counterKind !== undefined) {
        // CR 122.1 (Exotic Pets): the kind is the one a `forEachCounterKind` around the effect is going through; the card leaves `counter` empty.
        const refKind = kindOf(e.counterKind);
        if (refKind !== 'iterated' && refKind !== 'chosen') {
          issue(out, `${path}.counterKind`, "counterKind is { kind: 'iterated' } or 'chosen'");
        }
        if (refKind === 'iterated' && scope.eachKind !== true) {
          issue(
            out,
            `${path}.counterKind`,
            'counterKind iterated is read only in the body of a forEachCounterKind',
          );
        }
        if (refKind === 'chosen' && scope.chosenKind !== true) {
          issue(
            out,
            `${path}.counterKind`,
            'counterKind chosen is read only after a chooseCounterKind in the same sequence',
          );
        }
        if (e.ifLacking !== undefined && (e.ifLacking !== true || refKind !== 'chosen')) {
          issue(out, `${path}.ifLacking`, 'ifLacking is true, with a counterKind chosen');
        }
        if (e.counter !== '') issue(out, `${path}.counter`, 'counterKind leaves counter empty');
      } else if (typeof e.counter !== 'string' || e.counter === '') {
        issue(out, `${path}.counter`, 'counter name must be non-empty');
      }
      if (e.ifLacking !== undefined && e.counterKind === undefined) {
        issue(out, `${path}.ifLacking`, 'ifLacking goes with a counterKind chosen');
      }
      if (e.perObject !== undefined && e.perObject !== true) {
        issue(out, `${path}.perObject`, 'perObject is true when present');
      }
      if (e.perObject === true && e.perController === true) {
        issue(out, `${path}.perObject`, 'perObject and perController cannot both be set');
      }
      checkAmount(
        e.count,
        `${path}.count`,
        e.perObject === true ? { ...scope, eachObject: true } : scope,
        out,
      );
      // Oversimplify: only an `addCounters` that reads its count for the controller of each object can read one player's total.
      if (e.perController !== undefined && e.perController !== true) {
        issue(out, `${path}.perController`, 'perController is true when present');
      }
      if (e.perController !== true && JSON.stringify(e.count).includes('exiledPowerOwn')) {
        issue(
          out,
          `${path}.count`,
          'exiledPowerOwn is read only by an addCounters with perController',
        );
      }
      break;
    case 'modifyPt':
    case 'setPt':
    case 'switchPt':
    case 'loseAllAbilities':
    case 'loseHexproofShroud':
    case 'loseKeywordEffect':
    case 'setTypes':
    case 'setColors':
    case 'changeText':
    case 'grantKeyword':
    case 'grantAbility':
    case 'restrict':
    case 'preventDamage':
      scope.checkContinuous(e, path, scope, out);
      break;
    case 'redirectDamageTo':
      // CR 614.9 (Gideon's Sacrifice): the permanent an earlier `chooseObjects` chose, for the rest of the turn.
      if (e.duration !== 'untilEndOfTurn') {
        issue(out, `${path}.duration`, "a redirection effect lasts 'untilEndOfTurn' (CR 514.2)");
      }
      // Saving Grace (CR 614.9, 303.4): "is dealt to enchanted creature instead", the permanent the Aura is attached to as the ability resolves.
      if (kindOf(e.to) === 'attached') {
        // nothing to check: the selector names the host, read as the effect is made
      } else if (kindOf(e.to) !== 'chosen' && kindOf(e.to) !== 'target') {
        issue(
          out,
          `${path}.to`,
          "the permanent the damage is redirected to is a 'chosen', a 'target' or an 'attached' reference",
        );
      } else {
        checkRef(e.to, 'object', `${path}.to`, scope, out);
      }
      // Heroic Sacrifice (CR 614.9): "you and creatures you control": the permanents covered besides the player, the controller's own, read as the damage would be dealt.
      if (e.permanents !== undefined) {
        checkFilter(e.permanents, `${path}.permanents`, out);
        if (e.permanents.controller !== 'you') {
          issue(
            out,
            `${path}.permanents.controller`,
            'the permanents a redirection covers are the controller\'s own: controller must be "you"',
          );
        }
        if (
          filterSome(
            e.permanents,
            (f) =>
              f.zone !== undefined ||
              f.owner !== undefined ||
              f.stackKind !== undefined ||
              f.manaValueX !== undefined ||
              f.powerX !== undefined ||
              f.powerAtMostX !== undefined ||
              f.enteredThisTurn !== undefined ||
              f.notEnteredThisTurn !== undefined ||
              f.dealtDamageThisTurn !== undefined,
          )
        ) {
          issue(
            out,
            `${path}.permanents`,
            'the recipients are permanents on the battlefield: no zone, owner, stackKind, X or "this turn" reading',
          );
        }
      }
      break;
    case 'doubleTokens':
      // Issue 101: the tokens as they would be on the battlefield, read for the controller: no zone, owner, stack kind, combat, tapped state or trigger player.
      checkFilter(e.tokens, `${path}.tokens`, out);
      if (
        filterSome(
          e.tokens,
          (f) =>
            f.zone !== undefined ||
            f.stackKind !== undefined ||
            f.owner !== undefined ||
            f.controlledBy !== undefined ||
            f.tapped !== undefined ||
            readsCombatOrSource(f) ||
            f.controller === 'triggerPlayer' ||
            f.controller === 'defendingPlayer',
        )
      ) {
        issue(
          out,
          `${path}.tokens`,
          'the tokens that are created twice over are named by type, color, controller and the like: no zone, owner, stackKind, tapped, combat or trigger player',
        );
      }
      break;
    case 'redistributeLifeTotals':
      // Reverse the Sands: the controller chooses as it resolves; there is nothing to name.
      break;
    case 'redirectOpponentTokens':
      // Crafty Cutpurse: a replacement effect of the game with nothing to name (every token an opponent would create, until the turn ends).
      break;
    case 'permanentsEnterTapped':
      // D-519: a replacement of the game read as a permanent enters: a filter relative to the controller, with no zone, owner, stack kind, combat or trigger player.
      checkFilter(e.permanents, `${path}.permanents`, out);
      if (
        filterSome(
          e.permanents,
          (f) =>
            f.zone !== undefined ||
            f.stackKind !== undefined ||
            f.owner !== undefined ||
            f.controlledBy !== undefined ||
            readsCombatOrSource(f) ||
            f.controller === 'triggerPlayer' ||
            f.controller === 'defendingPlayer',
        )
      ) {
        issue(
          out,
          `${path}.permanents`,
          'a permanent that enters tapped is named by type, color, controller and the like: no zone, owner, stackKind, combat or trigger player',
        );
      }
      if (!isOneOf(e.duration, ['untilEndOfTurn', 'untilYourNextTurn'])) {
        issue(
          out,
          `${path}.duration`,
          `enters tapped lasts until end of turn or until your next turn, not ${JSON.stringify(e.duration)}`,
        );
      }
      break;
    case 'requireAttack':
      // D-179: a group requirement read when attackers are declared: a filter of creatures, relative to the controller, with no zone and nothing
      // that needs a target, an X, a trigger or the combat.
      checkFilter(e.creatures, `${path}.creatures`, out);
      if (
        filterSome(
          e.creatures,
          (f) =>
            f.zone !== undefined ||
            f.stackKind !== undefined ||
            f.owner !== undefined ||
            readsCombatOrSource(f) ||
            f.controller === 'triggerPlayer' ||
            f.controller === 'defendingPlayer',
        )
      ) {
        issue(
          out,
          `${path}.creatures`,
          'a requirement names creatures by type, color, controller and the like (the battlefield, as they are when attackers are declared): no zone, owner, stackKind, combat or trigger player',
        );
      }
      if (!isOneOf(e.duration, ['untilEndOfTurn', 'untilYourNextTurn'])) {
        issue(
          out,
          `${path}.duration`,
          `a requirement lasts until end of turn or until your next turn, not ${JSON.stringify(e.duration)}`,
        );
      }
      if (e.awayFromYou !== undefined && e.awayFromYou !== true) {
        issue(out, `${path}.awayFromYou`, 'awayFromYou is true when present');
      }
      break;
    case 'limitBlockers':
      checkPlayerSelector(e.players, `${path}.players`, scope, out);
      if (typeof e.max !== 'number' || !Number.isInteger(e.max) || e.max < 1) {
        issue(out, `${path}.max`, 'the limit is a positive number of creatures');
      }
      if (e.duration !== 'thisCombat') {
        issue(out, `${path}.duration`, 'a blocker limit lasts for this combat');
      }
      break;
    case 'requireBlockOf':
      checkObjectSelector(e.objects, `${path}.objects`, scope, out);
      // CR 603.10a: "it" is the creature the trigger is about (Grappling Hook), or a creature named.
      if (e.attacker?.kind === 'triggerSubject') {
        checkSubjectRef(e.attacker, 'permanent', `${path}.attacker`, scope, out);
      } else {
        checkRef(e.attacker, 'object', `${path}.attacker`, scope, out);
      }
      if (e.duration !== 'untilEndOfTurn' && e.duration !== 'thisCombat') {
        issue(
          out,
          `${path}.duration`,
          'a block requirement lasts until end of turn or this combat',
        );
      }
      break;
    case 'blockTaxThisTurn':
      // CR 509.1d (War Cadence): a mana cost, its {X} that of the ability.
      checkCosts(e.cost, `${path}.cost`, out);
      if (
        !Array.isArray(e.cost) ||
        e.cost.length !== 1 ||
        e.cost.some((c: { kind?: unknown }) => c?.kind !== 'mana')
      ) {
        issue(out, `${path}.cost`, 'a block tax is one mana cost');
      }
      break;
    case 'rememberDirection':
      // Mystic Barrier (CR 101.4): left or right.
      if (e.direction !== 'left' && e.direction !== 'right') {
        issue(out, `${path}.direction`, 'the direction is left or right');
      }
      break;
    case 'attackOnlyNearestOpponent':
      // CR 508.1a, 611.2a (Teyo, Geometric Tactician): a direction and the one duration.
      if (e.direction !== 'left' && e.direction !== 'right') {
        issue(out, `${path}.direction`, 'the direction is left or right');
      }
      if (e.duration !== 'untilYourNextTurn') {
        issue(out, `${path}.duration`, 'attackOnlyNearestOpponent lasts until your next turn');
      }
      break;
    case 'creaturesCantAttackYou':
      // CR 508.1a, 611.2c: a group restriction read when attackers are declared: a filter of creatures, as for `requireAttack`.
      checkFilter(e.creatures, `${path}.creatures`, out);
      if (
        filterSome(
          e.creatures,
          (f) =>
            f.zone !== undefined ||
            f.stackKind !== undefined ||
            f.owner !== undefined ||
            readsCombatOrSource(f) ||
            f.controller === 'triggerPlayer' ||
            f.controller === 'defendingPlayer',
        )
      ) {
        issue(
          out,
          `${path}.creatures`,
          'a restriction names creatures by type, color, controller and the like (the battlefield, as they are when attackers are declared): no zone, owner, stackKind, combat or trigger player',
        );
      }
      if (
        e.duration !== 'untilYourNextTurn' &&
        e.duration !== 'thisCombat' &&
        e.duration !== 'duringTheirNextTurn'
      ) {
        issue(
          out,
          `${path}.duration`,
          'the restriction lasts until your next turn, this combat or during their next turn',
        );
      }
      if (
        e.duration === 'duringTheirNextTurn' &&
        (e.players === undefined || e.tax !== undefined)
      ) {
        issue(
          out,
          `${path}.duration`,
          'during their next turn goes with players, and not with tax',
        );
      }
      if (e.permanents !== undefined && (e.permanents !== true || e.tax !== undefined)) {
        issue(out, `${path}.permanents`, 'permanents is true, and does not go with tax');
      }
      if (e.player !== undefined) {
        checkPlayerSelector(e.player, `${path}.player`, scope, out);
        checkSinglePlayer(e.player, `${path}.player`, 'creaturesCantAttackYou', out);
      }
      // Orzhov Advokist (CR 508.1a, 608.2c): one restriction for each player the selector names; the bar is the player's own creatures, so not with `player` (one player) or `tax`.
      if (e.players !== undefined) {
        checkPlayerSelector(e.players, `${path}.players`, scope, out);
        if (e.player !== undefined || e.tax !== undefined) {
          issue(out, `${path}.players`, 'players does not go with player or tax');
        }
      }
      if (e.planeswalkers !== undefined && (e.planeswalkers !== true || e.tax !== undefined)) {
        issue(out, `${path}.planeswalkers`, 'planeswalkers is true, and does not go with tax');
      }
      // CR 508.1d, 508.1h (Summon: Yojimbo): "... unless their controller pays {2} for each of those creatures": a mana cost of at least one symbol, no X.
      if (e.tax !== undefined) {
        if (!Array.isArray(e.tax) || e.tax.length === 0) {
          issue(out, `${path}.tax`, 'a tax needs a cost to pay');
        } else {
          let symbols = 0;
          e.tax.forEach((c, i) => {
            if (c?.kind !== 'mana') {
              issue(out, `${path}.tax[${i}]`, 'an attack tax may be mana only in this engine');
            } else if (Array.isArray(c.symbols)) {
              symbols += c.symbols.length;
              if (c.symbols.includes('X')) {
                issue(out, `${path}.tax[${i}]`, 'X in an attack tax is not supported');
              }
            }
          });
          if (symbols === 0)
            issue(out, `${path}.tax`, 'an attack tax needs at least one mana symbol');
        }
      }
      break;
    case 'restrictGroup':
      // CR 609.4, 611.2c: a group rule change read where the rule acts: a filter of creatures, as for `requireAttack`.
      checkFilter(e.creatures, `${path}.creatures`, out);
      if (
        filterSome(
          e.creatures,
          (f) =>
            f.zone !== undefined ||
            f.stackKind !== undefined ||
            f.owner !== undefined ||
            readsCombatOrSource(f) ||
            f.controller === 'triggerPlayer' ||
            f.controller === 'defendingPlayer',
        )
      ) {
        issue(
          out,
          `${path}.creatures`,
          'a group rule change names creatures by type, color, keyword, controller and the like (the battlefield, as they are when the rule acts): no zone, owner, stackKind, combat or trigger player',
        );
      }
      if (
        !isOneOf(e.restriction, [
          'canAttackAsThoughNoDefender',
          'assignsDamageByToughness',
          // Twins of Discord (issue 115, CR 509.1a, 611.2c): "Creatures with mana value of that quality can't block this turn."
          'cantBlock',
          // Overencumbered (CR 508.1a, 611.2c): "Creatures can't attack this combat."
          'cantAttack',
          // Brutal Hordechief (CR 509.1c, 611.2c): "Creatures your opponents control block this turn if able."
          'mustBlock',
        ])
      ) {
        issue(
          out,
          `${path}.restriction`,
          `a group rule change gives canAttackAsThoughNoDefender, assignsDamageByToughness, cantBlock or cantAttack, not ${JSON.stringify(e.restriction)}`,
        );
      }
      if (e.duration !== 'untilEndOfTurn' && e.duration !== 'thisCombat') {
        issue(
          out,
          `${path}.duration`,
          'a group rule change lasts until end of turn or this combat',
        );
      }
      break;
    case 'attach':
      // CR 701.3: `to` is one object named by reference; `object` is one, or `each` of the permanents a filter describes.
      // D-660 (Ajani's Chosen): "If that enchantment is an Aura, you may attach it to the token": the Aura or Equipment the trigger is about.
      if (kindOf(e.object) === 'triggerSubject')
        checkSubjectRef(e.object as ObjectRef, 'permanent', `${path}.object`, scope, out);
      else if (kindOf(e.object) === 'each') {
        checkObjectSelector(e.object, `${path}.object`, scope, out);
        const zone = (e.object as { filter?: ObjectFilter }).filter?.zone;
        if (zone !== undefined && zone !== 'battlefield')
          issue(out, `${path}.object`, 'attach moves permanents on the battlefield');
      } else checkRef(e.object as ObjectRef, 'object', `${path}.object`, scope, out);
      // D-406: "Whenever a creature enters, you may attach this Aura to that creature": the permanent the trigger is about.
      if (kindOf(e.to) === 'triggerSubject')
        checkSubjectRef(e.to, 'permanent', `${path}.to`, scope, out);
      else checkRef(e.to, 'object', `${path}.to`, scope, out);
      break;
    case 'attachChosen':
      // CR 701.3, 608.2d (Cass, Hand of Vengeance): the permanents are chosen on resolution among the battlefield objects the filter names.
      checkFilter(e.filter, `${path}.filter`, out, undefined, undefined, {
        ...(scope.triggerSubject === undefined ? {} : { triggerSubject: scope.triggerSubject }),
      });
      if (e.filter.zone !== undefined && e.filter.zone !== 'battlefield')
        issue(out, `${path}.filter`, 'attachChosen chooses among permanents on the battlefield');
      // Ardenn: a target may be a permanent or a player (CR 303.4c), so only a reference that is not a target must be an object.
      checkRef(e.to, kindOf(e.to) === 'target' ? 'any' : 'object', `${path}.to`, scope, out);
      break;
    case 'attachToRandomOpponent':
      // CR 701.3, 303.4m (Maddening Hex): the Aura is named by reference ("this"); `other` is true when present.
      checkRef(e.object, 'object', `${path}.object`, scope, out);
      if (e.other !== undefined && e.other !== true)
        issue(out, `${path}.other`, 'other is true when present');
      break;
    case 'attachToPlayer':
      // CR 701.3, 303.4m (Archnemesis): the Aura is named by reference ("this"), the player by a selector ("that player").
      checkRef(e.object, 'object', `${path}.object`, scope, out);
      checkPlayerSelector(e.player, `${path}.player`, scope, out);
      break;
    case 'unattach':
      // CR 701.3d: the permanent to unattach is named by reference ("this").
      checkRef(e.object, 'object', `${path}.object`, scope, out);
      break;
    case 'conditional':
      // CR 608.2c: "If [condition], [effect]. Otherwise, [else]." Both branches see the same
      // targets and X as the rest of the spell or ability.
      checkEffectCondition(e.condition, `${path}.condition`, scope, out);
      checkEffect(
        e.effect,
        `${path}.effect`,
        e.condition.kind === 'yourCombatPhase' || e.condition.kind === 'yourMainPhase'
          ? { ...scope, combatPhaseCondition: true }
          : scope,
        out,
      );
      if (e.else !== undefined) checkEffect(e.else, `${path}.else`, scope, out);
      break;
    case 'may': {
      // D-135: "you may [do something]": only what the engine can tell was done (`didPrevious` reads it).
      // CR 611.2a, 613.1d (Ebony Fly): "Until end of turn, you may have ~ become an X/X Insect artifact creature with flying": the offer is a sequence of the continuous effects that make the
      // permanent such a creature (`setTypes`, `setPt`, `grantKeyword`). No "if you do" can read it (it is no kind of `MAY_EFFECT_KINDS`).
      const continuousOffer =
        e.effect?.kind === 'sequence' &&
        e.effect.effects.length > 0 &&
        e.effect.effects.every(
          (child) =>
            child.kind === 'setTypes' || child.kind === 'setPt' || child.kind === 'grantKeyword',
        );
      // CR 107.3f, 118.3 (Taj-Nar Swordsmith): "you may pay {X}. If you do, ..." with a payment of {0} is a question of its own, before the number (no "if you do" reads this offer).
      const zeroPayOffer =
        e.effect?.kind === 'payAnyAmount' && (e.effect as { zeroPays?: unknown }).zeroPays === true;
      // "You may have target creature block it this turn if able" (Grappling Hook, CR 608.2d): the offer is one requirement on a block; nothing is "done" for an "if you do" to read.
      const requirementOffer = e.effect?.kind === 'requireBlockOf';
      // Fugitive of the Judoon (CR 608.2d): "you may exile a Human you control and an artifact you control. If you do, ...": the choices, then what happens only if both were made. No
      // "if you do" reads this offer.
      const choiceOffer =
        e.effect?.kind === 'sequence' &&
        e.effect.effects.length > 1 &&
        e.effect.effects.slice(0, -1).every((child) => child.kind === 'chooseObjects') &&
        e.effect.effects.at(-1)?.kind === 'conditional' &&
        (e.effect.effects.at(-1) as { condition?: { kind?: string } }).condition?.kind ===
          'chosenAtLeast';
      // Primal Amulet (CR 608.2d, 122.1, 701.27a): "you may remove those counters and transform it": the permanent's counters come off and it transforms, or neither. No "if you do" reads this offer.
      const shedAndTransformOffer =
        e.effect?.kind === 'sequence' &&
        e.effect.effects.length === 2 &&
        e.effect.effects[0]?.kind === 'removeCounters' &&
        e.effect.effects[1]?.kind === 'transform';
      if (
        !choiceOffer &&
        !shedAndTransformOffer &&
        !continuousOffer &&
        !zeroPayOffer &&
        !requirementOffer &&
        !isOneOf(kindOf(e.effect), MAY_EFFECT_KINDS)
      ) {
        issue(
          out,
          `${path}.effect`,
          `"you may" is run for ${MAY_EFFECT_KINDS.join(', ')}: "if you do" could not tell whether ${kindOf(e.effect)} was done`,
        );
      }
      // CR 701.26a (issue 128): an untap of objects the player chooses as it resolves is asked after this instruction, so what it did is not known to "if you do".
      if (e.effect?.kind === 'untap' && kindOf(e.effect.objects) === 'choose') {
        issue(
          out,
          `${path}.effect`,
          '"you may untap" of permanents the player chooses is not run: "if you do" could not tell whether anything was untapped',
        );
      }
      checkEffect(e.effect, `${path}.effect`, scope, out);
      break;
    }
    case 'chooseOne': {
      if (e.times !== undefined) checkAmount(e.times, `${path}.times`, scope, out);
      if (e.chooser !== undefined) {
        checkPlayerSelector(e.chooser, `${path}.chooser`, scope, out);
        checkSinglePlayer(e.chooser, `${path}.chooser`, 'chooseOne chooser', out);
      }
      if (e.optional !== undefined && e.optional !== true) {
        issue(out, `${path}.optional`, 'optional must be true when present');
      }
      // CR 608.2d (D-175): two to eight offered instructions, each with the words the player is shown (distinct, so the answer names one).
      const options = Array.isArray(e.options) ? e.options : [];
      if (!Array.isArray(e.options) || options.length < 2 || options.length > 8) {
        issue(out, `${path}.options`, 'a choice offers two to eight instructions (CR 608.2d)');
      }
      const labels = new Set<string>();
      options.forEach((option, i) => {
        const at = `${path}.options[${i}]`;
        if (typeof option?.label !== 'string' || option.label.trim() === '') {
          issue(out, `${at}.label`, 'an offered instruction needs the words shown to the player');
        } else if (labels.has(option.label)) {
          issue(out, `${at}.label`, `two offered instructions are both called "${option.label}"`);
        } else {
          labels.add(option.label);
        }
        checkEffect(option?.effect, `${at}.effect`, scope, out);
      });
      break;
    }
    case 'villainousChoice': {
      // CR 701.55a, 701.55d: the facing players, or the objects whose controllers face it, and two offered instructions.
      if ((e.players === undefined) === (e.forEach === undefined)) {
        issue(
          out,
          path,
          'a villainous choice names the players, or the objects, not both or neither',
        );
      }
      if (e.players !== undefined) checkPlayerSelector(e.players, `${path}.players`, scope, out);
      if (e.forEach !== undefined) checkObjectSelector(e.forEach, `${path}.forEach`, scope, out);
      const options = Array.isArray(e.options) ? e.options : [];
      if (options.length !== 2) {
        issue(out, `${path}.options`, 'a villainous choice lists two options (CR 701.55a)');
      }
      if (new Set(options.map((o) => o?.label)).size !== options.length) {
        issue(out, `${path}.options`, 'the two options need different words');
      }
      options.forEach((option, i) => {
        const at = `${path}.options[${i}]`;
        if (typeof option?.label !== 'string' || option.label.trim() === '') {
          issue(out, `${at}.label`, 'an offered instruction needs the words shown to the player');
        }
        checkEffect(
          option?.effect,
          `${at}.effect`,
          e.forEach === undefined ? scope : { ...scope, movedAvailable: true },
          out,
        );
      });
      break;
    }
    case 'secretNumberGuess':
      if (!Number.isInteger(e.min) || !Number.isInteger(e.max) || e.min < 0 || e.max <= e.min) {
        issue(out, path, 'secretNumberGuess needs whole numbers 0 <= min < max');
      }
      break;
    case 'vote': {
      // CR 701.38a, 701.38b (D-194): two to eight options, each a word with no rules meaning, distinct; the voting starts with the controller.
      const options = Array.isArray(e.options) ? e.options : [];
      if (!Array.isArray(e.options) || options.length < 2 || options.length > 8) {
        issue(out, `${path}.options`, 'a vote offers two to eight options (CR 701.38a)');
      }
      const seen = new Set<string>();
      options.forEach((option, i) => {
        if (typeof option !== 'string' || option.trim() === '') {
          issue(out, `${path}.options[${i}]`, 'a vote option needs its words');
        } else if (seen.has(option)) {
          issue(out, `${path}.options[${i}]`, `two options of the vote are both "${option}"`);
        } else {
          seen.add(option);
        }
      });
      if (e.startingWith !== 'you') {
        issue(out, `${path}.startingWith`, 'a vote starts with "you", the controller (CR 701.38a)');
      }
      if (e.secret !== undefined && e.secret !== true) {
        issue(out, `${path}.secret`, 'secret must be true when present');
      }
      break;
    }
    case 'eachPlayerChooses': {
      // CR 101.4, 608.2d (Seize the Spotlight): each player the selector names chooses one of two to eight distinct words.
      checkPlayerSelector(e.players, `${path}.players`, scope, out);
      const options = Array.isArray(e.options) ? e.options : [];
      if (!Array.isArray(e.options) || options.length < 2 || options.length > 8) {
        issue(out, `${path}.options`, 'a choice offers two to eight options');
      }
      if (
        e.controllerChooses !== undefined &&
        (e.controllerChooses !== true || e.secret === true)
      ) {
        issue(out, `${path}.controllerChooses`, 'controllerChooses is true, and not with secret');
      }
      const seen = new Set<string>();
      options.forEach((option, i) => {
        if (typeof option !== 'string' || option.trim() === '') {
          issue(out, `${path}.options[${i}]`, 'a choice option needs its words');
        } else if (seen.has(option)) {
          issue(out, `${path}.options[${i}]`, `two options of the choice are both "${option}"`);
        } else {
          seen.add(option);
        }
      });
      break;
    }
    case 'voteFor': {
      // CR 701.38a, 701.38b: the choices are the players or the permanents a filter names; the voting starts with the controller.
      const choices = e.choices;
      if (choices?.kind === 'objects') {
        checkFilter(choices.filter, `${path}.choices.filter`, out, scope);
        // CR 701.38b (Custodi Squire: "votes for a creature card in your graveyard"): the choices are the permanents of the battlefield or the cards of a graveyard.
        if (
          choices.filter.zone !== undefined &&
          choices.filter.zone !== 'battlefield' &&
          choices.filter.zone !== 'graveyard'
        ) {
          issue(
            out,
            `${path}.choices.filter.zone`,
            'a vote for objects is among the battlefield or a graveyard',
          );
        }
      } else if (choices?.kind !== 'players') {
        issue(out, `${path}.choices`, 'a vote is for players or for permanents a filter names');
      }
      if (e.startingWith !== 'you') {
        issue(out, `${path}.startingWith`, 'a vote starts with "you", the controller (CR 701.38a)');
      }
      if (e.secret !== undefined && e.secret !== true) {
        issue(out, `${path}.secret`, 'secret must be true when present');
      }
      if (e.upToOne !== undefined && (e.upToOne !== true || choices?.kind !== 'objects')) {
        issue(out, `${path}.upToOne`, 'upToOne is true, and only for a vote for permanents');
      }
      break;
    }
    case 'reflexive': {
      // CR 603.12 (D-135): a triggered ability of its own: its targets are its own, and it knows nothing of what the
      // resolution that created it chose or moved (the source is the same, "it" the card the source became).
      if (e.ifMovedMatches !== undefined && e.ifMoved !== true) {
        issue(out, `${path}.ifMovedMatches`, 'ifMovedMatches goes with ifMoved');
      }
      if (e.afterPayment !== undefined) {
        // D-511 (CR 603.12): "you may pay {1}. When you do, ...": the payment of the `mayPay` this is the effect of.
        if (e.afterPayment !== true)
          issue(out, `${path}.afterPayment`, 'afterPayment must be true when present');
        if (scope.paidAvailable !== true) {
          issue(
            out,
            `${path}.afterPayment`,
            'a reflexive trigger after a payment is the effect of a mayPay',
          );
        }
        if (e.ifThisWay !== undefined) {
          issue(out, `${path}.afterPayment`, 'what triggers it is the payment: no ifThisWay');
        }
      } else if (e.ifMoved !== undefined) {
        // CR 603.12 (Cait Sith): "When you exile a card this way": made when the effect before it moved a card, which the ability then carries.
        if (e.ifMoved !== true) issue(out, `${path}.ifMoved`, 'ifMoved must be true when present');
        if (e.carriesMoved !== true || scope.movedAvailable !== true) {
          issue(
            out,
            `${path}.ifMoved`,
            'a reflexive ability after a move carries the objects an effect before it moved: carriesMoved, after an effect that moves objects',
          );
        }
        if (e.ifThisWay !== undefined) {
          issue(out, `${path}.ifMoved`, 'what triggers it is the move: no ifThisWay');
        }
        if (e.ifMovedMatches !== undefined) {
          checkFilter(e.ifMovedMatches, `${path}.ifMovedMatches`, out);
        }
      } else if (e.afterRoll !== undefined) {
        // CR 603.12, 706.2: "Roll a d20. When you do, ...": the roll of the same sequence is what makes the ability.
        if (e.afterRoll !== true)
          issue(out, `${path}.afterRoll`, 'afterRoll must be true when present');
        if (scope.dieSides === undefined) {
          issue(
            out,
            `${path}.afterRoll`,
            'a reflexive trigger after a roll needs a rollDie before it',
          );
        }
      } else if (scope.mayAvailable !== true && e.perThisWay !== true) {
        issue(
          out,
          path,
          'a reflexive trigger ("when you do") needs a "may" effect before it in the sequence',
        );
      }
      // CR 603.12, 400.7j: a slot for "card exiled this way" reads the objects the reflexive ability carries.
      if (
        e.carriesMoved !== true &&
        (JSON.stringify(e.targets ?? null).includes('"exiledThisWay":true') ||
          JSON.stringify(e.targets ?? null).includes('"powerAtMostMoved":true') ||
          JSON.stringify(e.targets ?? null).includes(
            '"manaValueAtMost":{"kind":"manaValueOf","of":{"kind":"moved"}',
          ))
      ) {
        issue(
          out,
          `${path}.targets`,
          'a card exiled this way is named by a reflexive ability that carries what the effect before it moved (carriesMoved)',
        );
      }
      if (e.ifThisWay !== undefined) {
        if (
          e.ifThisWay !== 'exiledNonland' &&
          e.ifThisWay !== 'discardedNonland' &&
          e.ifThisWay !== 'discarded' &&
          e.ifThisWay !== 'countersPut' &&
          e.ifThisWay !== 'cardsDrawn' &&
          // CR 603.12, 701.21a (Ravenous Rotbelly): "When you sacrifice one or more Zombies this way": made when the sacrifice before it took at least one permanent.
          e.ifThisWay !== 'sacrificed' &&
          // CR 603.12 (Agatha's Soul Cauldron): "When a creature card is exiled this way".
          e.ifThisWay !== 'exiledCreatureCards'
        ) {
          issue(out, `${path}.ifThisWay`, `unknown count ${JSON.stringify(e.ifThisWay)}`);
        } else if (!(scope.thisWay ?? []).includes(e.ifThisWay)) {
          issue(
            out,
            `${path}.ifThisWay`,
            'ifThisWay needs the effect that counts it before the reflexive trigger in the same sequence',
          );
        }
      }
      // CR 603.12 (Explosion of Riches): one ability for each card drawn this way, so it counts the cards drawn.
      if (e.perThisWay !== undefined) {
        if (e.perThisWay !== true)
          issue(out, `${path}.perThisWay`, 'perThisWay must be true when present');
        if (e.ifThisWay !== 'cardsDrawn') {
          issue(
            out,
            `${path}.perThisWay`,
            'one ability for each card drawn this way counts the cards drawn (ifThisWay cardsDrawn)',
          );
        }
      }
      // CR 603.4: the intervening "if" of the reflexive ability, read as it is created and as it resolves, about its source.
      if (e.interveningIf !== undefined)
        checkCondition(e.interveningIf, `${path}.interveningIf`, out);
      // CR 603.12, 603.3d, 601.2d (Blaster Hulk): a reflexive ability is put on the stack as a triggered ability is, announcing a division with its targets.
      // The limit that reads the roll is fixed to a number as the ability is created (`rules/may-effects.ts`): validated as that number.
      const declared =
        e.afterRoll === true
          ? e.targets?.map((t: TargetSpec) =>
              kindOf(t.totalManaValueAtMost) === 'dieResult'
                ? { ...t, totalManaValueAtMost: 0 }
                : t,
            )
          : e.targets;
      const own = declareTargets(
        declared,
        `${path}.targets`,
        out,
        e.carriesMovedFrom === true ? 'moved' : true,
        scope.sacrificedEarlier === true ? true : e.ifThisWay === 'discarded' ? 'discarded' : false,
        false,
        false,
        false,
        // CR 107.3c, 603.3d, 603.12 (Glissa's Retriever): "up to X target cards ..., where X is the number of opponents who have three or more poison counters": read as the reflexive ability is created.
        true,
        false,
        false,
        false,
        false,
        e.perThisWay === true,
      );
      // Behemoth of Vault 0 (CR 603.12, 115.1): "you may pay an amount of {E} equal to target ...'s mana value. When you do, destroy that permanent": the ability carries the permanents the creating
      // ability's targets named, which is what its `moved` names.
      // Strax (CR 603.12, 701.13): the player a `choosePlayer` at random named is the player of the reflexive ability, so only an ability with targets of its own reads it.
      if (e.chosenAsTriggerPlayer !== undefined && e.chosenAsTriggerPlayer !== true) {
        issue(
          out,
          `${path}.chosenAsTriggerPlayer`,
          'chosenAsTriggerPlayer must be true when present',
        );
      }
      if (e.carriesTarget !== undefined) {
        if (e.carriesTarget !== true) {
          issue(out, `${path}.carriesTarget`, 'carriesTarget must be true when present');
        } else if (e.afterPayment !== true || scope.targets.size === 0) {
          issue(
            out,
            `${path}.carriesTarget`,
            'a reflexive ability carries a target of the ability that created it after a payment: afterPayment, and a target declared on that ability',
          );
        } else if (e.carriesMoved !== undefined || e.ifMoved !== undefined) {
          issue(out, `${path}.carriesTarget`, 'carriesTarget does not go with carriesMoved');
        }
      }
      // Issue 89 (CR 603.12, 400.7j): "Create a token. When you do, return ... attached to that token": the ability carries the objects the resolution before it made.
      if (e.carriesMoved !== undefined) {
        if (e.carriesMoved !== true) {
          issue(out, `${path}.carriesMoved`, 'carriesMoved must be true when present');
        } else if (scope.movedAvailable !== true || e.afterPayment !== undefined) {
          issue(
            out,
            `${path}.carriesMoved`,
            'a reflexive ability carries the objects an effect before it made or moved, not those of a payment',
          );
        }
      }
      // Yannik, Scavenging Sentinel (CR 603.12, 608.2h): "Exile another creature you control until ~ leaves the battlefield. When you do, ... where X is the exiled creature's power": the ability
      // carries the ids of what the effect before it moved, which `movedFrom` names in it.
      if (e.carriesMovedFrom !== undefined) {
        if (e.carriesMovedFrom !== true) {
          issue(out, `${path}.carriesMovedFrom`, 'carriesMovedFrom must be true when present');
        } else if (
          scope.movedAvailable !== true ||
          e.afterPayment !== undefined ||
          e.carriesTarget !== undefined
        ) {
          issue(
            out,
            `${path}.carriesMovedFrom`,
            'a reflexive ability carries what an effect before it moved (an exile, a destroy or a moveToZone), not the objects of a payment or of a target',
          );
        }
      }
      const innerOf = (declared: Scope['targets']): Scope => ({
        owner: scope.owner,
        targets: declared,
        xAllowed: false,
        ...(e.carriesMoved === true || e.carriesTarget === true || e.carriesMovedFrom === true
          ? { movedAvailable: true }
          : {}),
        // D-177: the reflexive ability reads the permanent the resolution that created it sacrificed.
        ...(scope.sacrificedEarlier === true ? { sacrificedEarlier: true } : {}),
        // CR 603.12, 608.2h (Biting-Palm Ninja): "that player" of the creating ability is the player of its event, which the reflexive ability reads too (`rules/may-effects.ts`).
        ...(scope.triggerPlayer === true ? { triggerPlayer: true } : {}),
        // CR 603.12, 706.2: after "Roll a d20. When you do," the reflexive ability reads the result, fixed as it is created (`rules/may-effects.ts`).
        ...(e.afterRoll === true ? { fixedDie: true } : {}),
        // D-231: and the count the `ifThisWay` names.
        // Summon: Kujata: a reflexive ability of the cards discarded also reads their total mana value ("that card's mana value", `discardedValue`), counted with them.
        ...(e.ifThisWay === undefined
          ? {}
          : {
              thisWay:
                e.ifThisWay === 'discarded' || e.ifThisWay === 'discardedNonland'
                  ? [e.ifThisWay, 'discardedValue']
                  : [e.ifThisWay],
            }),
        checkAbility: scope.checkAbility,
        checkContinuous: scope.checkContinuous,
        checkEffectExt: scope.checkEffectExt,
        ...(scope.checkModes === undefined ? {} : { checkModes: scope.checkModes }),
      });
      if (e.modes !== undefined || e.chooseModes !== undefined) {
        // D-511 (CR 603.12, 700.2b): "When you do, choose one —": a modal reflexive ability keeps its effects in the modes.
        if (e.effect?.kind !== 'sequence' || e.effect.effects.length !== 0) {
          issue(
            out,
            `${path}.effect`,
            'a modal reflexive ability puts its effects in the modes: effect is the empty sequence',
          );
        }
        if (e.targets !== undefined && e.targets.length > 0) {
          issue(out, `${path}.targets`, 'a modal reflexive ability declares targets on each mode');
        }
        if (scope.checkModes === undefined) {
          issue(out, path, 'a modal reflexive ability is not supported here');
        } else {
          scope.checkModes(e.modes, e.chooseModes, path, innerOf, out);
        }
      } else {
        checkEffect(e.effect, `${path}.effect`, innerOf(own), out);
      }
      break;
    }
    case 'mayCast':
      // D-135: "you may cast target [card] from your graveyard this turn".
      // Hildibrand Manderville (issue 98, CR 603.10a, 715.3): "When ~ dies, you may cast it from your graveyard as an Adventure until the end of your next turn": the card the
      // permanent became, named by `thisCard` (an ability of the permanent that dies) or `triggerCard` (a trigger about a permanent that died).
      if (e.adventure === true && kindOf(e.objects) === 'thisCard') {
        if (scope.owner !== 'ability') {
          issue(out, `${path}.objects`, "'thisCard' is only valid in abilities");
        }
      } else if (e.adventure === true && kindOf(e.objects) === 'triggerCard') {
        if (scope.triggerSubject !== 'permanent') {
          issue(out, `${path}.objects`, "'triggerCard' needs a trigger about a permanent");
        }
      } else if (kindOf(e.objects) === 'this') {
        // Skyclave Shade (CR 113.6b, 611.2a): "you may cast it from your graveyard this turn": the card with the ability, in the graveyard its triggered ability works from (`validateCard`
        // checks `functionsIn`), for the rest of this turn.
        if (scope.owner !== 'ability') {
          issue(out, `${path}.objects`, "'this' is only valid in abilities");
        }
        if (
          e.adventure !== undefined ||
          e.from !== undefined ||
          e.anyGraveyard !== undefined ||
          e.whenCast !== undefined
        ) {
          issue(
            out,
            `${path}.objects`,
            'a permission to cast this card has no adventure, from, anyGraveyard or whenCast',
          );
        }
      } else if (kindOf(e.objects) === 'choose') {
        // Mission Briefing (CR 608.2d): "choose an instant or sorcery card in your graveyard. You may cast it this turn": one card of the controller's graveyard, chosen as the effect resolves.
        const choose = e.objects as ChooseSelector;
        checkFilter(choose.filter, `${path}.objects.filter`, out);
        if (
          choose.filter?.zone !== 'graveyard' ||
          e.from !== undefined ||
          e.adventure !== undefined ||
          e.anyGraveyard !== undefined ||
          e.whenCast !== undefined
        ) {
          issue(
            out,
            `${path}.objects`,
            'a card chosen for a cast permission is one of the controller\'s graveyard: the filter says zone "graveyard", and the permission has no from, adventure, anyGraveyard or whenCast',
          );
        }
        if (
          choose.count !== undefined ||
          choose.anyNumber !== undefined ||
          choose.optional !== undefined ||
          choose.atLeastOne !== undefined ||
          choose.greatest !== undefined ||
          choose.least !== undefined ||
          choose.chosenBy !== undefined ||
          choose.alsoGraveyard !== undefined ||
          choose.alsoCommand !== undefined ||
          filterSome(choose.filter, (f) => f.owner !== undefined || f.stackKind !== undefined)
        ) {
          issue(
            out,
            `${path}.objects`,
            'one card is chosen: no count, anyNumber, optional, greatest, least, chosenBy, alsoGraveyard, alsoCommand, owner or stackKind',
          );
        }
      } else if (kindOf(e.objects) !== 'target') {
        issue(out, `${path}.objects`, 'a cast permission names a target card or a chosen card');
      } else {
        checkRef(e.objects as ObjectRef, 'object', `${path}.objects`, scope, out);
      }
      if (e.duration !== 'untilEndOfTurn' && e.duration !== 'untilEndOfNextTurn') {
        issue(
          out,
          `${path}.duration`,
          'a cast permission lasts until end of turn or until the end of your next turn',
        );
      }
      if (e.adventure !== undefined && e.adventure !== true) {
        issue(out, `${path}.adventure`, 'adventure must be true when present');
      }
      if (e.adventure === true) {
        for (const key of ['exileInstead', 'anyGraveyard', 'free', 'bottomInstead'] as const) {
          if (e[key] !== undefined) {
            issue(out, `${path}.${key}`, `${key} is not for a permission to cast as an Adventure`);
          }
        }
        if (e.from !== undefined) {
          issue(
            out,
            `${path}.from`,
            'a permission to cast as an Adventure is for a graveyard card',
          );
        }
        if (e.whenCast !== undefined) {
          issue(out, `${path}.whenCast`, 'a permission to cast as an Adventure has no cast rider');
        }
      } else if (e.duration === 'untilEndOfNextTurn') {
        issue(
          out,
          `${path}.duration`,
          'until the end of your next turn is only for a permission to cast as an Adventure',
        );
      }
      if (e.exileInstead !== undefined && e.exileInstead !== true) {
        issue(out, `${path}.exileInstead`, 'exileInstead must be true when present');
      }
      // Lorehold group 2 (CR 118.9, 614.1a): "without paying its mana cost" and the library rider, of a card in exile.
      if (e.from !== undefined && e.from !== 'exile') {
        issue(
          out,
          `${path}.from`,
          "a cast permission is of a graveyard card or, with from, 'exile'",
        );
      }
      for (const key of ['free', 'bottomInstead'] as const) {
        if (e[key] !== undefined && e[key] !== true) {
          issue(out, `${path}.${key}`, `${key} must be true when present`);
        } else if (e[key] === true && e.from !== 'exile') {
          issue(out, `${path}.${key}`, `${key} is only for a card in exile (from: 'exile')`);
        }
      }
      if (e.from === 'exile' && e.exileInstead === true) {
        issue(
          out,
          `${path}.exileInstead`,
          'a card cast from exile has bottomInstead, not exileInstead',
        );
      }
      if (e.anyGraveyard !== undefined && e.anyGraveyard !== true) {
        issue(out, `${path}.anyGraveyard`, 'anyGraveyard must be true when present');
      }
      // Issue 159: "When you cast it this turn, this creature gains all activated abilities of that card": a delayed trigger of the cast of that card, which does
      // something to the permanent with the ability (`this`) with the spell cast (`triggerSubject`), and nothing of the ability that made it is left to name (CR 603.7c).
      if (e.whenCast !== undefined) {
        const inner = e.whenCast;
        if (
          inner?.kind !== 'gainActivatedAbilitiesOf' ||
          kindOf(inner.from) !== 'triggerSubject' ||
          kindOf(inner.to) !== 'this'
        ) {
          issue(
            out,
            `${path}.whenCast`,
            'a cast rider gives the permanent with the ability the abilities of the spell cast (gainActivatedAbilitiesOf from triggerSubject to this)',
          );
        } else {
          checkEffect(
            inner,
            `${path}.whenCast`,
            {
              owner: 'ability',
              targets: new Map(),
              xAllowed: false,
              triggerSubject: 'stack',
              triggerPlayer: true,
              checkAbility: scope.checkAbility,
              checkContinuous: scope.checkContinuous,
              checkEffectExt: scope.checkEffectExt,
            },
            out,
          );
        }
      }
      break;
    case 'gainActivatedAbilitiesOf':
      // Issue 159: the abilities of the spell cast (`triggerSubject`, only where a cast trigger names it) or of an object a reference names, given to the permanent that has this effect.
      if (e.blueAsAnyColor !== undefined && e.blueAsAnyColor !== true) {
        issue(out, `${path}.blueAsAnyColor`, 'blueAsAnyColor must be true when present');
      }
      if (kindOf(e.from) === 'target') {
        // Grell Philosopher (CR 611.2c, 613.1f): "each Horror you control gains all activated abilities of target artifact": a group, fixed as the effect resolves, gets those of a target.
        checkRef(e.from, 'object', `${path}.from`, scope, out);
        if (kindOf(e.to) === 'each') {
          checkObjectSelector(e.to, `${path}.to`, scope, out);
        } else {
          issue(
            out,
            `${path}.to`,
            'the abilities of a target go to a group (each) the effect names',
          );
        }
        break;
      }
      if (kindOf(e.to) !== 'this') {
        issue(out, `${path}.to`, 'the abilities go to the permanent with the ability (this)');
      }
      if (kindOf(e.from) !== 'triggerSubject') {
        issue(out, `${path}.from`, 'the abilities are those of the spell cast (triggerSubject)');
      } else {
        checkSubjectRef(e.from as ObjectRef, 'stack', `${path}.from`, scope, out);
      }
      if (e.blueAsAnyColor !== undefined) {
        issue(
          out,
          `${path}.blueAsAnyColor`,
          'blue mana is spent as any color only for the abilities of a target',
        );
      }
      if (e.duration !== 'untilEndOfTurn') {
        issue(out, `${path}.duration`, 'the abilities are gained until end of turn');
      }
      break;
    case 'gainEscape':
      // CR 702.138a: "each creature card in your graveyard gains escape until end of turn": a filter of the cards, the cost (mana only) and how many other cards are exiled.
      checkFilter(e.what, `${path}.what`, out);
      if (
        e.what?.zone !== undefined ||
        e.what?.controller !== undefined ||
        e.what?.owner !== undefined
      ) {
        issue(
          out,
          `${path}.what`,
          'the cards name no zone, controller or owner (they are cards of your graveyard)',
        );
      }
      if (
        !Array.isArray(e.cost) ||
        e.cost.length === 0 ||
        !e.cost.every((c) => c.kind === 'mana')
      ) {
        issue(out, `${path}.cost`, 'the escape cost is paid with mana only');
      }
      if (!Number.isInteger(e.exile) || e.exile < 1) {
        issue(out, `${path}.exile`, 'escape exiles at least one other card');
      }
      if (e.duration !== 'untilEndOfTurn') {
        issue(out, `${path}.duration`, 'the escape is gained until end of turn');
      }
      break;
    case 'gainEscapeFromManaCost':
      // CR 702.138a, 611.2a (Desdemona, Freedom's Edge): a target card of the graveyard gains escape, for its mana cost and `exile` other cards, until end of turn.
      if (kindOf(e.objects) !== 'target') {
        issue(out, `${path}.objects`, 'escape is given to a target card');
      } else {
        checkRef(e.objects as ObjectRef, 'object', `${path}.objects`, scope, out);
      }
      if (!Number.isInteger(e.exile) || e.exile < 1) {
        issue(out, `${path}.exile`, 'escape exiles at least one other card');
      }
      if (e.duration !== 'untilEndOfTurn') {
        issue(out, `${path}.duration`, 'the escape is gained until end of turn');
      }
      break;
    case 'gainFlashbackToTarget':
      // CR 702.34a, 611.2a: "target instant or sorcery card in your graveyard gains flashback until end of turn": a target card, for the rest of the turn.
      if (kindOf(e.objects) !== 'target') {
        issue(out, `${path}.objects`, 'flashback is given to a target card');
      } else {
        checkRef(e.objects as ObjectRef, 'object', `${path}.objects`, scope, out);
      }
      if (e.duration !== 'untilEndOfTurn') {
        issue(out, `${path}.duration`, 'the flashback is gained until end of turn');
      }
      if (
        e.cost !== undefined &&
        (!Array.isArray(e.cost) ||
          e.cost.length === 0 ||
          e.cost.some((c) => c.kind !== 'mana' || c.symbols.includes('X')))
      ) {
        issue(out, `${path}.cost`, 'a named flashback cost is mana with no {X}');
      }
      break;
    case 'gainJumpStart':
      // CR 702.133a, 611.2a (Filigree Racer): "target instant or sorcery card in your graveyard gains jump-start until end of turn": a target card, for the rest of the turn.
      if (kindOf(e.objects) !== 'target') {
        issue(out, `${path}.objects`, 'jump-start is given to a target card');
      } else {
        checkRef(e.objects as ObjectRef, 'object', `${path}.objects`, scope, out);
      }
      if (e.duration !== 'untilEndOfTurn') {
        issue(out, `${path}.duration`, 'jump-start is gained until end of turn');
      }
      break;
    case 'gainUnearth':
      // CR 702.84a: "each artifact creature card in your graveyard gains unearth {3} until end of turn": a filter of the cards and a cost, for the rest of the turn.
      checkFilter(e.what, `${path}.what`, out);
      if (
        e.what?.zone !== undefined ||
        e.what?.controller !== undefined ||
        e.what?.owner !== undefined
      ) {
        issue(
          out,
          `${path}.what`,
          "what names no zone, controller or owner: it is the controller's graveyard",
        );
      }
      if (e.duration !== 'untilEndOfTurn') {
        issue(out, `${path}.duration`, 'unearth is gained until end of turn');
      }
      if (!Array.isArray(e.cost) || e.cost.length === 0 || e.cost.some((c) => c.kind !== 'mana')) {
        issue(out, `${path}.cost`, 'the unearth cost is mana only');
      }
      break;
    case 'gainFlashbackFromManaCost':
      // CR 702.34a: "each instant and sorcery card in your graveyard gains flashback until end of turn": a filter of the cards, for the rest of the turn.
      checkFilter(e.what, `${path}.what`, out);
      if (
        e.what?.zone !== undefined ||
        e.what?.controller !== undefined ||
        e.what?.owner !== undefined
      ) {
        issue(
          out,
          `${path}.what`,
          'the cards name no zone, controller or owner (they are cards of your graveyard)',
        );
      }
      if (e.duration !== 'untilEndOfTurn') {
        issue(out, `${path}.duration`, 'the flashback is gained until end of turn');
      }
      break;
    case 'mayCastOneMilled':
      // Locke, Treasure Hunter: "you may cast a spell from among those cards": the cards a mill of the resolution milled, for the rest of the turn.
      if (e.duration !== 'untilEndOfTurn') {
        issue(out, `${path}.duration`, 'a cast permission lasts until end of turn');
      }
      break;
    case 'multiplyDamageThisTurn':
      // Isengard Unleashed (CR 614.1a): the sources are the controller's own; the multiplier makes more damage; until end of turn.
      if (e.duration !== 'untilEndOfTurn') {
        issue(out, `${path}.duration`, "a damage multiplier lasts 'untilEndOfTurn' (CR 514.2)");
      }
      if (!Number.isInteger(e.multiplier) || e.multiplier < 2) {
        issue(out, `${path}.multiplier`, 'the multiplier is an integer of at least 2');
      }
      checkFilter(e.sources, `${path}.sources`, out);
      if (e.sources.controller !== 'you') {
        issue(out, `${path}.sources.controller`, "the sources are the controller's own ('you')");
      }
      break;
    case 'multiplyDamageToPlayer':
      if (e.duration !== 'untilYourNextTurn') {
        issue(out, `${path}.duration`, "this damage multiplier lasts 'untilYourNextTurn'");
      }
      if (!Number.isInteger(e.multiplier) || e.multiplier < 2) {
        issue(out, `${path}.multiplier`, 'the multiplier is an integer of at least 2');
      }
      checkPlayerSelector(e.player, `${path}.player`, scope, out);
      checkSinglePlayer(e.player, `${path}.player`, 'multiplyDamageToPlayer', out);
      break;
    case 'doubleNextCombatDamage':
      // Impulsive Maneuvers: the creature whose next combat damage is doubled, one object; until end of turn.
      if (kindOf(e.by) === 'each') {
        issue(
          out,
          `${path}.by`,
          "'by' names one creature ('this', a target or the trigger subject)",
        );
      } else if (kindOf(e.by) === 'triggerSubject') {
        checkSubjectRef(e.by, 'permanent', `${path}.by`, scope, out);
      } else {
        checkRef(e.by, 'object', `${path}.by`, scope, out);
      }
      if (e.duration !== 'untilEndOfTurn') {
        issue(out, `${path}.duration`, 'a one-shot damage effect lasts until end of turn');
      }
      break;
    case 'mayCastHandFree':
      // Yusri, Fortune's Flame: a permission to cast spells from the hand without paying their mana costs, for the rest of the turn.
      if (e.duration !== 'untilEndOfTurn') {
        issue(out, `${path}.duration`, 'a cast permission lasts until end of turn');
      }
      break;
    case 'mayCastSpells':
      // Issue 159: "you may cast Zombie spells from your graveyard this turn": a filter of the spells, for the rest of the turn.
      checkFilter(e.spells, `${path}.spells`, out);
      if (
        e.spells?.zone !== undefined ||
        e.spells?.controller !== undefined ||
        e.spells?.owner !== undefined
      ) {
        issue(
          out,
          `${path}.spells`,
          'the spells name no zone, controller or owner (they are cards of your graveyard)',
        );
      }
      if (e.duration !== 'untilEndOfTurn') {
        issue(out, `${path}.duration`, 'a cast permission lasts until end of turn');
      }
      // Whispersteel Dagger (CR 601.2, 609.4b): the graveyard of the player the trigger is about, any color of mana, one spell.
      for (const flag of ['anyGraveyard', 'exileInstead'] as const) {
        if (e[flag] !== undefined && e[flag] !== true) {
          issue(out, `${path}.${flag}`, `${flag} must be true when present`);
        }
      }
      if (e.anyGraveyard !== undefined && (e.graveyardOf !== undefined || e.lands !== undefined)) {
        issue(out, `${path}.anyGraveyard`, 'anyGraveyard goes with no graveyardOf or lands');
      }
      if (e.graveyardOf !== undefined) {
        if (e.graveyardOf.kind !== 'triggerPlayer') {
          issue(
            out,
            `${path}.graveyardOf`,
            'graveyardOf is the player of the trigger (triggerPlayer)',
          );
        }
        checkPlayerSelector(e.graveyardOf, `${path}.graveyardOf`, scope, out);
      }
      if (e.anyManaColor !== undefined && e.anyManaColor !== true) {
        issue(out, `${path}.anyManaColor`, 'anyManaColor must be true when present');
      }
      if (e.once !== undefined && e.once !== true) {
        issue(out, `${path}.once`, 'once must be true when present');
      }
      if (e.lands !== undefined) {
        if (e.lands !== true) issue(out, `${path}.lands`, 'lands must be true when present');
        if (e.graveyardOf !== undefined || e.once !== undefined || e.anyManaColor !== undefined) {
          issue(out, `${path}.lands`, 'lands goes with no graveyardOf, once or anyManaColor');
        }
      }
      break;
    case 'shuffle':
      checkPlayerSelector(e.player, `${path}.player`, scope, out);
      break;
    case 'exchangeHandAndLibrary':
      // CR 701.12d: no operand; the controller of the effect exchanges their own hand and library.
      break;
    case 'exilePileShuffleBack':
      // Triumph of Saint Katherine (CR 406.3, 701.24): the card the ability's permanent became in the graveyard, and the top cards of the controller's library.
      if (kindOf(e.objects) !== 'thisCard' || scope.owner !== 'ability') {
        issue(out, `${path}.objects`, "only 'thisCard' in an ability is exiled with the pile");
      }
      if (!isCount(e.count) || e.count < 1) {
        issue(out, `${path}.count`, 'the cards of the pile are a positive whole number');
      }
      break;
    case 'exilePileManifest':
      // Jeskai Infiltrator (CR 701.40): the permanent the ability is on, and the top card of the controller's library.
      if (kindOf(e.objects) !== 'this' || scope.owner !== 'ability') {
        issue(out, `${path}.objects`, "only 'this' in an ability is exiled with the pile");
      }
      break;
    case 'noMaxHandSizeUntilYourNextTurn':
    case 'noMaxHandSizeForGame':
      // CR 402.2: no parameters; it is the controller's.
      break;
    case 'shuffleSelfAndBlocked':
      break;
    case 'creaturesDontUntap':
      if (e.player !== 'clashOpponent') issue(out, `${path}.player`, "must be 'clashOpponent'");
      break;
    case 'clash':
      // CR 701.30b: the controller clashes with an opponent; `against` (CR 508.5) names the defending player of an attacking creature's ability instead.
      if (e.against !== undefined) {
        if (e.against.kind !== 'defendingPlayer') {
          issue(out, `${path}.against`, "clash is against 'defendingPlayer' or a chosen opponent");
        } else {
          checkPlayerSelector(e.against, `${path}.against`, scope, out);
        }
      }
      break;
    case 'coinFlip':
      // CR 705.2: the call is heads or tails; the flip is a `chooseOne` option (the player calls as it resolves), so it is checked in the option (`chooseOne`).
      if (e.call !== undefined && e.call !== 'heads' && e.call !== 'tails') {
        issue(out, `${path}.call`, 'a coin flip is called heads or tails');
      }
      if (e.player !== undefined) checkPlayerSelector(e.player, `${path}.player`, scope, out);
      break;
    case 'rollDie':
      // CR 706.1a (D-271): a die has N equally likely outcomes numbered 1 to N; the engine draws from the generator with `nextInt`, which takes up to 2^32.
      if (!isCount(e.sides) || e.sides < 2 || e.sides > 4294967296) {
        issue(out, `${path}.sides`, 'a die has a whole number of sides from 2 to 4294967296');
      }
      // CR 706.2 (Danse Macabre): "roll a d20 and add the toughness of ...": an amount read as the die is rolled.
      if (e.plus !== undefined) {
        if (e.count !== undefined) {
          issue(out, `${path}.plus`, 'a roll of two dice has no modifier');
        }
        checkAmount(e.plus, `${path}.plus`, scope, out);
      }
      // CR 706.1, 706.3 (Reckless Endeavor): "roll two d12 and choose one result".
      if (e.count !== undefined && e.count !== 2) {
        issue(out, `${path}.count`, 'count is 2 (two dice, one result chosen) when present');
      }
      // CR 706.1 (Luck Bobblehead): "Roll X six-sided dice": the number is an amount read as the roll starts, and the roll has no modifier, no choice and no ignored die.
      if (e.dice !== undefined) {
        if (e.plus !== undefined || e.count !== undefined || e.ignoreLowest !== undefined) {
          issue(out, `${path}.dice`, 'dice goes with none of plus, count and ignoreLowest');
        }
        checkAmount(e.dice, `${path}.dice`, scope, out);
      }
      // CR 706.1, 706.6 (Berserker's Frenzy): "roll two d20 and ignore the lower roll": the instruction itself fixes the two dice, so it has neither a modifier nor a choice.
      if (
        e.ignoreLowest !== undefined &&
        (e.ignoreLowest !== true || e.count !== undefined || e.plus !== undefined)
      ) {
        issue(
          out,
          `${path}.ignoreLowest`,
          'ignoreLowest is true and goes with neither count nor plus',
        );
      }
      break;
    case 'controlAttacks':
      // CR 508.1 (Master Warcraft): no parameters; the controller of the effect declares the attackers of the turn.
      break;
    case 'controlBlocks':
      // CR 509.1 (Berserker's Frenzy, Odric): the controller of the effect declares the blockers of the turn, or of this combat with `duration` `combat`.
      if (e.duration !== undefined && e.duration !== 'combat') {
        issue(out, `${path}.duration`, "controlBlocks duration can only be 'combat'");
      }
      if (e.defenders !== undefined && (e.defenders !== 'opponents' || e.duration !== undefined)) {
        issue(out, `${path}.defenders`, "defenders can only be 'opponents', for the whole turn");
      }
      break;
    case 'pickDieResult':
      // The choice of one of two dice belongs to the engine (`rollDie` with `count` 2); a card writes the roll.
      issue(
        out,
        path,
        "pickDieResult is the engine's own choice of one of two dice (CR 706.3); a card writes the roll of two dice",
      );
      break;
    case 'eachPlayerRollsBarHighest':
      // CR 706.1a, 508.1a: a die of N sides; the creature of the ability, which is a permanent.
      if (!isCount(e.sides) || e.sides < 2 || e.sides > 4294967296) {
        issue(out, `${path}.sides`, 'a die has a whole number of sides from 2 to 4294967296');
      }
      if (e.creature.kind !== 'this') {
        issue(
          out,
          `${path}.creature`,
          "'eachPlayerRollsBarHighest' names the creature of the ability ('this')",
        );
      }
      if (scope.owner !== 'ability') {
        issue(
          out,
          path,
          "'eachPlayerRollsBarHighest' needs an ability of a permanent, not a spell",
        );
      }
      break;
    case 'eachPlayerChoosesDestroy':
      // CR 101.4, 608.2d (issue 105): the permanents the players may choose are a filter of the battlefield, read from the controller of the effect.
      checkFilter(e.filter, `${path}.filter`, out);
      if (e.filter?.zone !== undefined && e.filter.zone !== 'battlefield') {
        issue(out, `${path}.filter.zone`, 'the permanents are on the battlefield');
      }
      break;
    case 'eachPlayerChoosesCounter':
      // CR 101.4, 122.1 (Eye of Doom): the permanents are on the battlefield and the counter has a name.
      checkFilter(e.filter, `${path}.filter`, out);
      if (e.filter?.zone !== undefined && e.filter.zone !== 'battlefield') {
        issue(out, `${path}.filter.zone`, 'the permanents are on the battlefield');
      }
      if (typeof e.counter !== 'string' || e.counter === '') {
        issue(out, `${path}.counter`, 'the counter needs a name');
      }
      break;
    case 'eachPlayerChoosesFromNext':
    case 'eachPlayerGainsChosenFromRight':
      // CR 101.4, 608.2d (Inniaz): the permanents are on the battlefield; whose they are is the player to the right of each player, so the filter names no controller.
      checkFilter(e.filter, `${path}.filter`, out);
      if (e.filter?.zone !== undefined && e.filter.zone !== 'battlefield') {
        issue(out, `${path}.filter.zone`, 'the permanents are on the battlefield');
      }
      if (e.filter?.controller !== undefined) {
        issue(out, `${path}.filter.controller`, 'the controller is the player to the right');
      }
      break;
    case 'shuffleOwnedRevealPut':
      // CR 701.24, 701.20a, 110.2a (Warp World): the players, and for each stage a filter of the cards revealed from a library.
      checkPlayerSelector(e.players, `${path}.players`, scope, out);
      if (!Array.isArray(e.stages) || e.stages.length === 0) {
        issue(out, `${path}.stages`, 'a shuffleOwnedRevealPut has at least one stage');
        break;
      }
      for (const [i, stage] of e.stages.entries()) {
        checkFilter(stage, `${path}.stages[${i}]`, out);
        if (
          filterSome(
            stage,
            (f) =>
              f.zone !== undefined ||
              f.controller !== undefined ||
              f.owner !== undefined ||
              f.stackKind !== undefined ||
              f.other !== undefined ||
              readsCombatOrSource(f),
          )
        ) {
          issue(
            out,
            `${path}.stages[${i}]`,
            'the cards are in a library: no zone, controller, owner, stackKind, other, or anything read from the game',
          );
        }
      }
      break;
    case 'exileThenControllersRevealUntil': {
      // CR 701.13, 701.20a (Divergent Transformations): the permanents exiled, and the cards revealed from a library (no zone, controller or owner).
      checkObjectSelector(e.objects, `${path}.objects`, scope, out);
      checkFilter(e.reveal, `${path}.reveal`, out);
      if (
        filterSome(
          e.reveal,
          (g) =>
            g.zone !== undefined ||
            g.controller !== undefined ||
            g.owner !== undefined ||
            g.stackKind !== undefined ||
            g.other !== undefined ||
            readsCombatOrSource(g),
        )
      ) {
        issue(
          out,
          `${path}.reveal`,
          'no zone, controller, owner, stackKind, other, or anything read from the game',
        );
      }
      break;
    }
    case 'shuffleOwnedRevealUntil': {
      // CR 701.24, 701.20a, 110.2a (Collision of Realms): the players, the permanents they own that are shuffled in (`what`, `ifShuffled`: filters of the battlefield, whose owner is the
      // player; no zone, controller or owner of their own) and the cards revealed from a library (no zone, controller or owner either).
      checkPlayerSelector(e.players, `${path}.players`, scope, out);
      for (const key of ['what', 'ifShuffled', 'reveal'] as const) {
        const f = e[key];
        checkFilter(f, `${path}.${key}`, out);
        if (
          filterSome(
            f,
            (g) =>
              g.zone !== undefined ||
              g.controller !== undefined ||
              g.owner !== undefined ||
              g.stackKind !== undefined ||
              g.other !== undefined ||
              readsCombatOrSource(g),
          )
        ) {
          issue(
            out,
            `${path}.${key}`,
            'no zone, controller, owner, stackKind, other, or anything read from the game',
          );
        }
      }
      // A token does not exist in a library to be found again (CR 111.7): the permanents that make a player reveal are nontoken ones ("who shuffled a nontoken creature").
      if (e.ifShuffled?.token !== false) {
        issue(out, `${path}.ifShuffled`, 'ifShuffled names nontoken permanents (token: false)');
      }
      break;
    }
    case 'chooseOnePerOpponentDestroy':
      // CR 608.2d (Ultimate Magic: Meteor): the permanents are a filter of the battlefield with no controller (each opponent's own permanents are the candidates for that opponent).
      checkFilter(e.filter, `${path}.filter`, out);
      if (e.greatest !== undefined && !isOneOf(e.greatest, ['power', 'toughness', 'manaValue'])) {
        issue(out, `${path}.greatest`, 'greatest is power, toughness or manaValue');
      }
      if (e.atRandom !== undefined && e.atRandom !== true) {
        issue(out, `${path}.atRandom`, 'atRandom is true when present');
      }
      if (e.filter?.zone !== undefined && e.filter.zone !== 'battlefield') {
        issue(out, `${path}.filter.zone`, 'the permanents are on the battlefield');
      }
      if (e.filter?.controller !== undefined) {
        issue(
          out,
          `${path}.filter.controller`,
          'the opponent is the player each choice is for: the filter names no controller',
        );
      }
      break;
    case 'controllersMayExile':
      // CR 608.2d (Disorienting Choice): the permanents are the targets of a slot of the spell or ability; each is offered to the player who controls it.
      if (kindOf(e.objects) !== 'target') {
        issue(out, `${path}.objects`, 'controllersMayExile names the permanents of a target slot');
      } else {
        checkRef(e.objects, 'object', `${path}.objects`, scope, out);
      }
      break;
    case 'proliferate':
      // CR 701.34a (D-149): the controller chooses what to give counters to as it resolves; `times` repeats it.
      if (e.times !== undefined) checkAmount(e.times, `${path}.times`, scope, out);
      break;
    case 'distributeCounters':
      // CR 601.2d: the slot the effect names divides the counters; `checkDinosaursFace` checks that it has a `divide`.
      if (kindOf(e.to) !== 'target') {
        issue(
          out,
          `${path}.to`,
          'distributeCounters puts the counters on the targets of a slot: a target reference',
        );
      } else {
        checkRef(e.to, 'any', `${path}.to`, scope, out);
      }
      if (typeof e.counter !== 'string' || e.counter === '') {
        issue(out, `${path}.counter`, 'counter name must be non-empty');
      }
      break;
    case 'earthbend':
      // "Earthbend N": the land the objects name (a target land the controller controls, or "it") and a count.
      checkAffectedObjects(e.objects, `${path}.objects`, scope, out);
      checkAmount(e.count, `${path}.count`, scope, out);
      break;
    case 'endure':
      // CR 701.63a: a permanent and an amount.
      checkAffectedObjects(e.objects, `${path}.objects`, scope, out);
      checkAmount(e.amount, `${path}.amount`, scope, out);
      break;
    case 'extraEndStep':
      break;
    case 'doubleCounters':
      checkAffectedObjects(e.objects, `${path}.objects`, scope, out);
      if (e.counter !== undefined && (typeof e.counter !== 'string' || e.counter === '')) {
        issue(out, `${path}.counter`, 'counter name must be non-empty');
      }
      break;
    case 'ownerPutsOnLibrary':
      // CR 108.3 (issue 81): the permanents named are put into their owners' libraries; they are a selector of permanents.
      checkObjectSelector(e.objects, `${path}.objects`, scope, out);
      if (e.nth !== undefined && (!Number.isInteger(e.nth) || e.nth < 2)) {
        issue(out, `${path}.nth`, 'the place from the top is a whole number of 2 or more');
      }
      break;
    case 'spellEntersWithCounters':
      // CR 614.1c, 122.6 (Yuna, Grand Summoner): a counter kind and a positive whole number; the effect is only the body of a delayed cast trigger (`isDelayedCastBody`).
      if (typeof e.counter !== 'string' || e.counter === '') {
        issue(out, `${path}.counter`, 'counter name must be non-empty');
      }
      if (typeof e.count === 'number') {
        if (!Number.isInteger(e.count) || e.count < 1) {
          issue(out, `${path}.count`, 'count must be a positive whole number');
        }
      } else {
        // Communal Brewing (CR 608.2h): an amount read as the ability resolves.
        checkAmount(e.count, `${path}.count`, scope, out);
      }
      if (scope.triggerSubject !== 'stack') {
        issue(out, path, 'spellEntersWithCounters names the spell a cast trigger is about');
      }
      break;
    case 'explore':
      // CR 701.44a (issue 81): the permanents named explore; they are a selector of permanents, or the permanent a trigger is about ("it explores").
      checkAffectedObjects(e.objects, `${path}.objects`, scope, out);
      break;
    case 'connive':
      // CR 701.50a: the permanents named connive; they are a selector of permanents, or the permanent a trigger is about ("it connives", Baron Strucker).
      checkAffectedObjects(e.objects, `${path}.objects`, scope, out);
      // CR 701.50d (Mask of the Schemer): "connives X", an amount read as the effect runs.
      if (e.count !== undefined) checkAmount(e.count, `${path}.count`, scope, out);
      break;
    case 'scry':
    case 'surveil':
      // CR 701.22a, 701.25a: the player looks at their own library, which is hidden from everyone
      // else. A scry may be a target player's ("target player scries X"); a surveil is only the controller's (another player's is not built).
      if (e.player !== undefined) {
        checkPlayerSelector(e.player, `${path}.player`, scope, out);
        const asked = kindOf(e.player);
        if (asked !== 'you' && !(e.kind === 'scry' && asked === 'target')) {
          issue(
            out,
            `${path}.player`,
            `only the controller of the effect can ${e.kind} in this engine`,
          );
        }
      }
      checkAmount(e.count, `${path}.count`, scope, out);
      break;
    case 'lookAndReorder':
      checkAmount(e.count, `${path}.count`, scope, out);
      // CR 401.2, 115.1: "the top three cards of target player's library": the one player whose library it is.
      if (e.from !== undefined) checkPlayerSelector(e.from, `${path}.from`, scope, out);
      break;
    case 'putFromHandOnTop':
      checkAmount(e.count, `${path}.count`, scope, out);
      if (e.player !== undefined) checkPlayerSelector(e.player, `${path}.player`, scope, out);
      break;
    case 'putFromGraveyardOnTop':
      checkAmount(e.count, `${path}.count`, scope, out);
      break;
    case 'exchangeHandWithLibraryTop':
    case 'secretNumbers':
      break;
    case 'putFromHandOnBottom':
      if (e.anyNumber !== undefined && e.anyNumber !== true) {
        issue(out, `${path}.anyNumber`, 'anyNumber is true when present');
      }
      if (e.count !== undefined) {
        if (e.anyNumber === true) issue(out, `${path}.count`, 'count is not read with anyNumber');
        checkAmount(e.count, `${path}.count`, scope, out);
      }
      if (
        e.all !== undefined &&
        (e.all !== true || e.anyNumber === true || e.count !== undefined)
      ) {
        issue(out, `${path}.all`, 'all is true when present, and not with anyNumber or count');
      }
      break;
    case 'choosePlayer':
      // CR 608.2d: the players to choose among are those with the most life (The Black Gate) or the opponents (Slithermuse).
      if (
        e.among !== 'mostLife' &&
        e.among !== 'opponent' &&
        e.among !== 'opponentMostLife' &&
        e.among !== 'player'
      ) {
        issue(out, `${path}.among`, `unknown rule for choosing a player ${String(e.among)}`);
      }
      if (
        e.random !== undefined &&
        (e.random !== true || (e.among !== 'opponent' && e.among !== 'player'))
      ) {
        issue(
          out,
          `${path}.random`,
          'random is true and only for choosing among the opponents or the players',
        );
      }
      // Stalking Leonin: a secret choice is of an opponent, made by the controller (nobody is picked at random).
      if (
        e.secret !== undefined &&
        (e.secret !== true || e.among !== 'opponent' || e.random === true)
      ) {
        issue(
          out,
          `${path}.secret`,
          'secret is true and only for choosing an opponent, not at random',
        );
      }
      // Boreas Charger: "an opponent who controls more lands than you".
      if (
        e.moreThanYou !== undefined &&
        (!isOneOf(e.moreThanYou, ['life', 'cardsInHand', 'creatures', 'lands']) ||
          e.among !== 'opponent' ||
          e.random === true ||
          e.secret === true)
      ) {
        issue(
          out,
          `${path}.moreThanYou`,
          'moreThanYou is a player stat, only for choosing an opponent, not at random or secretly',
        );
      }
      // Triarch Stalker: the permanent keeps the opponent it chose.
      if (
        e.remember !== undefined &&
        (e.remember !== true || e.among !== 'opponent' || e.random === true || e.secret === true)
      ) {
        issue(
          out,
          `${path}.remember`,
          'remember is true and only for choosing an opponent, not at random or secretly',
        );
      }
      break;
    case 'dealDamageToChosenPlayerOrPlaneswalker':
      // Vial Smasher the Fierce: the damage of an amount, to the player an earlier choosePlayer chose or a planeswalker they control.
      checkAmount(e.amount, `${path}.amount`, scope, out);
      break;
    case 'cantBeBlockedByPlayer':
      checkAffectedObjects(e.objects, `${path}.objects`, scope, out);
      checkPlayerSelector(e.player, `${path}.player`, scope, out);
      break;
    case 'youCantAttackPlayers':
      checkPlayerSelector(e.players, `${path}.players`, scope, out);
      if (e.duration !== 'untilEndOfTurn') {
        issue(out, `${path}.duration`, "'youCantAttackPlayers' lasts until end of turn");
      }
      break;
    case 'youCantSacrifice':
      checkObjectSelector(e.objects, `${path}.objects`, scope, out);
      if (e.duration !== 'untilEndOfTurn') {
        issue(out, `${path}.duration`, "'youCantSacrifice' lasts until end of turn");
      }
      break;
    case 'cantAttackPlaneswalkers':
      checkObjectSelector(e.objects, `${path}.objects`, scope, out);
      if (typeof e.subtype !== 'string' || e.subtype === '') {
        issue(out, `${path}.subtype`, 'a planeswalker subtype is a non-empty string');
      }
      break;
    case 'lookAndSplit':
      // D-216: the piles are whole numbers, and with a fixed count they add up to it (the cards looked at are all placed).
      checkAmount(e.count, `${path}.count`, scope, out);
      for (const pile of ['hand', 'bottom', 'exile'] as const) {
        if (!isCount(e[pile]))
          issue(out, `${path}.${pile}`, `${pile} must be a non-negative integer`);
      }
      // "One on top of your library, and one on the bottom of your library" (CR 401.2, 608.2c): one card stays on top and at most one goes to the bottom, so no order is
      // asked (CR 401.4 is about two or more cards); nothing is exiled.
      if (e.top !== undefined && (e.top !== 1 || e.bottom > 1 || e.exile !== 0)) {
        issue(out, `${path}.top`, 'top is 1, with bottom 0 or 1 and exile 0');
      }
      if (typeof e.count === 'number' && e.count !== e.hand + e.bottom + e.exile + (e.top ?? 0)) {
        issue(
          out,
          `${path}.count`,
          'the cards looked at are all placed: count is hand + top + bottom + exile',
        );
      }
      break;
    case 'revealAndSeparate':
      // D-303 (CR 700.3): who makes the piles is one of two players, and the two piles go to two different places of the controller.
      checkAmount(e.count, `${path}.count`, scope, out);
      if (e.faceDownPile !== undefined && e.faceDownPile !== true) {
        issue(out, `${path}.faceDownPile`, 'faceDownPile is true or absent');
      }
      if (e.separator !== 'opponent' && e.separator !== 'you') {
        issue(out, `${path}.separator`, 'the piles are separated by an opponent or by you');
      }
      for (const field of ['chosenTo', 'otherTo'] as const) {
        if (
          e[field] !== 'hand' &&
          e[field] !== 'graveyard' &&
          !(field === 'otherTo' && e[field] === 'libraryBottom')
        ) {
          issue(out, `${path}.${field}`, 'a pile goes into the hand or the graveyard');
        }
      }
      if (e.otherTo === 'libraryBottom' && e.chosenTo !== 'hand') {
        issue(
          out,
          `${path}.otherTo`,
          'the pile on the bottom of the library goes with a chosen pile in the hand',
        );
      }
      if (e.chosenTo === e.otherTo) {
        issue(out, path, 'the two piles go to different places');
      }
      break;
    case 'search':
      checkSearch(e, path, scope, out);
      if (e.opponentPicks !== undefined) {
        checkPlayerSelector(e.opponentPicks.chooser, `${path}.opponentPicks.chooser`, scope, out);
        if (e.player.kind !== 'you' || typeof e.destinations[0]?.count !== 'number' || !e.reveal) {
          issue(
            out,
            `${path}.opponentPicks`,
            'an opponent picks among the revealed cards you found, for a numbered first destination',
          );
        }
      }
      // Winds of Abandon (CR 608.2c): the controller of each creature exiled this way searches, once for each; not a "may".
      if (e.perExiledCreature !== undefined) {
        if (
          e.perExiledCreature !== true ||
          e.perDestroyedLand !== undefined ||
          e.perSacrificedLand !== undefined ||
          kindOf(e.player) !== 'eachPlayer' ||
          e.optional !== undefined ||
          e.max !== 1 ||
          e.maxAmount !== undefined ||
          e.anyNumber !== undefined ||
          e.totalManaValue !== undefined ||
          e.zones !== undefined ||
          e.byController !== undefined ||
          e.controlledBy !== undefined
        ) {
          issue(
            out,
            `${path}.perExiledCreature`,
            'a search for each creature exiled is a search of each player for one card a creature, with nothing else that sets how many',
          );
        }
      }
      // From the Ashes (CR 608.2c): each player who controlled a destroyed land may search, once for each. The same for lands sacrificed (`perSacrificedLand`).
      if (e.perDestroyedLand !== undefined || e.perSacrificedLand !== undefined) {
        if (
          (e.perDestroyedLand ?? e.perSacrificedLand) !== true ||
          (e.perDestroyedLand !== undefined && e.perSacrificedLand !== undefined) ||
          kindOf(e.player) !== 'eachPlayer' ||
          e.optional !== true ||
          e.max !== 1 ||
          e.maxAmount !== undefined ||
          e.anyNumber !== undefined ||
          e.totalManaValue !== undefined ||
          e.zones !== undefined ||
          e.byController !== undefined ||
          e.controlledBy !== undefined
        ) {
          issue(
            out,
            `${path}.perDestroyedLand`,
            'a search for each land is a may search of each player for one card a land, with nothing else that sets how many',
          );
        }
      }
      break;
    default:
      // D-151: the effects of the Dragons slice are checked in `validate-dragons.ts`.
      if (!scope.checkEffectExt(e, path, scope, out))
        issue(out, path, `unknown effect ${kindOf(e)}`);
  }
}
