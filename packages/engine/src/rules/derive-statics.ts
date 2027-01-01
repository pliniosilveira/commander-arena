/**
 * Continuous effects from static abilities of permanents (CR 604, 611.3), as `derive` needs them:
 * which permanents give "+N/+N" (layer 7c, CR 613.4c), keywords or mana abilities (layer 6, CR
 * 613.1f, D-099) to a given
 * permanent, and which Auras and Equipment are attached to it. A permanent that has lost all its
 * abilities (CR 613.1f, a `loseAllAbilities` effect on it) gives nothing: its printed static
 * abilities are among what it lost.
 *
 * CR 611.3a: such an effect is not locked in; it applies at any given moment to whatever its text
 * indicates. So nothing is stored: each call looks at the battlefield as it is. The abilities that
 * count are the printed ones (a card's face, or a token's), read here without `derive`, because
 * `derive` calls this and a static ability cannot grant a static ability (only keywords and mana
 * abilities are granted, which never carry a static ability).
 *
 * The scan is the same for every permanent, so it is done once per game state and kept in a
 * `WeakMap` keyed by the state's object table, checked against the battlefield, the card
 * definitions and the continuous effects (a scenario may patch those without touching the table).
 * The cache only saves work: it holds nothing that `state` does not determine.
 */
import type {
  Ability,
  Amount,
  Condition,
  Cost,
  Keyword,
  ObjectFilter,
  Restriction,
  StaticEffect,
  TokenPreset,
} from '../ast/types';
import type { Color } from '../characteristics';
import type { ObjectId, SeatId } from '../ids';
import { opponentsLifeLost } from '../state/ops';
import type { GameObject, GameState } from '../state/types';
import { colorsNotInCommanderIdentity } from './commander-colors';
import { controllerOf } from './control';
import { copiableValues } from './copiable';
import { characteristicPtOf, staticAmountOf } from './derive-count';
import {
  type AnimateStatic,
  animateAppliesTo,
  battlefieldPermanentsOf,
  delvedCardsOf,
  exiledWithCounterCardsOf,
  graveyardCardsOf,
  linkedCardOf,
  linkedCardsOf,
  outlivesLossOfAbilities,
  topCardOf,
} from './derive-group-types';
import { expandKeywords } from './derive-keywords';
import { equipmentCounterPtBonus, type StaticGrant } from './derive-layers';
import { typeViewOf } from './derive-view';
import { emblemsOf } from './emblem';
import { type FilterContext, type FilterSubject, matchesFilterWith } from './filter-match';
import { boundToGranter } from './granter';
import { intrinsicManaAbilities } from './land-types';
import { hasLostAbilities } from './lost-abilities';
import { landLostRulesText } from './lost-abilities-core';
import { isCommanderCardId } from './melded';
import { isPersonalKeyword } from './personal-keyword';
import { staticConditionHolds } from './static-conditions';
import { subjectAffects, subjectContextOf } from './static-subject';
import { textValuesOf } from './text-change';

type Modifier = Extract<
  StaticEffect,
  {
    kind:
      | 'modifyPt'
      | 'grantKeyword'
      | 'loseKeyword'
      | 'grantAbility'
      | 'restriction'
      | 'goaded'
      | 'setPt'
      | 'cantBeBlockedBy'
      | 'mustBeBlockedBy'
      | 'cantBlockCreatures'
      | 'takeFromLinkedExile'
      | 'grantActivatedAbilitiesOfTopCard'
      | 'grantActivatedAbilitiesOfLinkedExile'
      | 'grantKeywordsOfCards'
      | 'loseAllAbilities';
  }
> & {
  /**
   * "As long as ..." (D-133): the ability applies only while the condition holds for its permanent, read each time
   * the effects on a permanent are worked out (CR 611.3a).
   */
  readonly condition?: Condition;
  /** `JSON.stringify(condition)`, made once when the index is built: the key the answers are kept under. */
  readonly conditionKey?: string;
  /**
   * The static `animate` this is the layer 6 or 7b part of (CR 613.6): it applies to the permanents that effect began to apply to in layer 4 (`animateAppliesTo`), whose subject
   * and condition were read there, and it is not asked again.
   */
  readonly animate?: AnimateStatic;
};

interface ModifierSource {
  readonly object: GameObject;
  readonly modifiers: readonly Modifier[];
  /** What the filters of its abilities read of the permanent, made once with the index (`subjectContextOf`). */
  readonly context: FilterContext;
}

/** One static ability of one permanent, with what the order of applying it depends on (D-111, D-149), made once with the index. */
interface ModifierEntry {
  readonly source: ModifierSource;
  readonly mod: Modifier;
  /** Its subject compares power or toughness: it applies after the effects that change them (CR 613.8a). */
  readonly pt: boolean;
  /** Its subject names a keyword or says "with no abilities": it applies after the effects that give keywords or abilities (CR 613.8a). */
  readonly keywords: boolean;
  /** Its subject says "with no abilities" (CR 113.12, Ruxa, Patient Professor): the view it is read against also says whether the target has no abilities after the grants applied so far. */
  readonly noAbilities: boolean;
  /**
   * A "+N/+N" static ability whose subject names a keyword (D-149): layer 7c depends on layer 6 (CR 613.1f, 613.4c), so it applies
   * after every effect of layer 6 has, to the keywords the target has then.
   */
  readonly late: boolean;
  /** Its place in the order the static abilities are applied in (battlefield order). */
  readonly seq: number;
}

/**
 * The static abilities of one kind of order (see `BoardIndex.immediate`), split by whom they can affect: a "this" subject affects only its
 * own permanent and an "attached" subject only the permanent it is attached to (CR 303.4, 301.5), so those are listed under that
 * permanent and tried for it alone; the abilities with a filter subject can affect any permanent and are tried for all.
 */
interface EntryLists {
  readonly common: readonly ModifierEntry[];
  readonly byTarget: ReadonlyMap<ObjectId, readonly ModifierEntry[]>;
}

/** The abilities to try for the permanent `id`, in the order they apply in. */
function entriesFor(lists: EntryLists, id: ObjectId): readonly ModifierEntry[] {
  const own = lists.byTarget.get(id);
  if (own === undefined) return lists.common;
  return [...lists.common, ...own].sort((a, b) => a.seq - b.seq);
}

function listEntries(entries: readonly ModifierEntry[]): EntryLists {
  const common: ModifierEntry[] = [];
  const byTarget = new Map<ObjectId, ModifierEntry[]>();
  for (const entry of entries) {
    const subject = entry.mod.subject;
    const target =
      subject.kind === 'this'
        ? entry.source.object.id
        : subject.kind === 'attached' && !('andThis' in subject && subject.andThis === true)
          ? entry.source.object.attachedTo
          : undefined;
    if (target === undefined) common.push(entry);
    // An Aura or Equipment that is attached to nothing affects nothing.
    else if (target !== null) {
      const list = byTarget.get(target);
      if (list === undefined) byTarget.set(target, [entry]);
      else list.push(entry);
    }
  }
  return { common, byTarget };
}

/**
 * A static ability of a permanent that reduces what spells cost (`costReduction` with a filter,
 * D-095): read by `rules/cast-cost.ts`, not by `derive`. A permanent that lost all its abilities has
 * none (CR 613.1f).
 */
export interface CostReductionSource {
  readonly object: GameObject;
  readonly spells: ObjectFilter;
  readonly amount: Amount;
  /** A `colorCostReduction` (issue 115, CR 118.7): the colors it takes one mana of each off, colored mana only; `amount` is then 0. */
  readonly colors?: readonly Color[];
  /**
   * A `payLifeColorReduction` (the Defiler cycle, CR 118.8, 601.2b): the life of the optional additional cost; `colors` come off only the spells it was paid for
   * (`StackData.lifeReductions`, `rules/cast-life-reduction.ts`), never as a plain reduction.
   */
  readonly life?: number;
  /** A `payAnyManaForCounters` (Chorus of the Conclave, CR 118.8, 601.2b): the permanent offers the optional cost (`rules/cast-any-mana.ts`); `amount` is then 0. */
  readonly anyMana?: true;
  /** "... as long as there are three or more Lesson cards in your graveyard" (Gran-Gran, CR 601.2f, 604.2): read, as the cost is determined, for this permanent (`staticConditionHolds`). */
  readonly condition?: Condition;
  /** A `costReduction` that reduces only the cast for the named alternative cost (`forAlternative`, CR 702.152a: "Blitz costs you pay cost {1} less ..."). */
  readonly forAlternative?: 'blitz';
  /** `costReduction.perChosenColor`: `amount` once for each of the permanent's chosen colors the spell has. */
  readonly perChosenColor?: true;
}

/**
 * A static ability of a permanent that reduces what the Equip abilities its controller activates cost when they target a kind of object (`abilityCostReduction`, D-425): read
 * by `rules/activate-adjust.ts`, not by `derive`. A permanent that lost all its abilities has none (CR 613.1f).
 */
export interface AbilityReductionSource {
  readonly object: GameObject;
  /** The Equip abilities that target an object this matches (D-425); absent for a reduction of the abilities of some objects. */
  readonly targeting?: ObjectFilter;
  /** The objects whose activated abilities cost less, cards in a graveyard (D-461); absent for an Equip reduction. */
  readonly objects?: ObjectFilter;
  /** `abilityCostReduction` `minTotal` (issue 345): the mana the cost keeps at least. */
  readonly minTotal?: number;
  /** "As long as you control your commander, activated abilities of cards in your graveyard cost {2} less" (Convergence of Dominion, CR 611.3a): read as the ability is activated. */
  readonly condition?: Condition;
  /** "The first activated ability of an artifact you activate each turn costs {2} less" (Tezzeret, issue 128): see `abilityCostReduction`. */
  readonly firstOfArtifactEachTurn?: true;
  /** "The first activated ability you activate during your turn that targets a creature you control costs {2} less" (Professor Hojo): see `abilityCostReduction`. */
  readonly firstTargetingYourCreature?: true;
  /** "Equip abilities you activate cost {2} less to activate" (Fighter Class): every Equip ability, no target named. */
  readonly equip?: true;
  /** "Boast abilities you activate cost {1} less to activate for each Dragon you control" (Dragonkin Berserker, CR 702.142a): see `abilityCostReduction`. */
  readonly boast?: true;
  /** "Cycling abilities you activate cost {1} less to activate" (Fluctuator, CR 702.29a): see `abilityCostReduction`. */
  readonly cycling?: true;
  /** "Ninjutsu abilities you activate cost {1} less to activate" (Silver-Fur Master, CR 702.49a): see `abilityCostReduction`. */
  readonly ninjutsu?: true;
  /** "Unlock costs you pay cost {1} less" (Inquisitive Glimmer, CR 709.5e): see `abilityCostReduction`. */
  readonly unlock?: true;
  readonly amount: Amount;
}

/**
 * A static ability of a permanent that makes the abilities its controller's opponents activate cost more when they target a kind of object (`abilityCostIncrease`, Kopala, Warden of
 * Waves): read by `rules/activate-adjust.ts`, not by `derive`. A permanent that lost all its abilities has none (CR 613.1f).
 */
export interface AbilityIncreaseSource {
  readonly object: GameObject;
  /** Absent: every activated ability that is not a mana ability is taxed, whatever it targets (Tithe Taker). */
  readonly targeting?: ObjectFilter;
  /** Oppressive Rays: every activated ability of an object this filter matches, a mana ability included, whoever activates it. */
  readonly objects?: ObjectFilter;
  readonly amount: number;
  /** Only while it is the turn of the controller of the permanent (Tithe Taker). */
  readonly duringYourTurn?: true;
}

/**
 * A static ability of a permanent that lets its controller cast the spells `spells` names as though they had flash (`castAsThoughFlash`,
 * D-139): read by `rules/legality.ts`, not by `derive`. A permanent that lost all its abilities has none (CR 613.1f).
 */
export interface FlashPermissionSource {
  readonly object: GameObject;
  readonly spells: ObjectFilter;
  /** "Any player may cast ..." (CR 601.3b): the permission is every player's, not the controller's alone. */
  readonly anyPlayer: boolean;
  /** "During each opponent's end step, you may cast ..." (`opponentsEndStep`) or "As long as ~'s power is even, you may cast noncreature spells as though they had flash" (Kianne): read where the permission is used (`rules/legality.ts`), for the controller of the permanent. */
  readonly condition?: Condition;
}

/**
 * A static ability of a permanent that lets its controller cast spells from the top of their library (`castFromTopOfLibrary`, D-151): read by
 * `rules/legality.ts`, not by `derive`. A permanent that lost all its abilities has none (CR 613.1f).
 */
export interface LibraryCastSource {
  readonly object: GameObject;
  readonly spells: ObjectFilter;
  readonly gainsHaste: boolean;
  /** "As long as ~ is attached to a creature, you may cast spells from the top of your library": read where the permission is used. */
  readonly condition?: Condition;
  /** The permanent sacrificed as an additional cost of a spell cast this way ("by sacrificing a nonland permanent"); absent for none. */
  readonly sacrifice?: ObjectFilter;
  /** `playFromLibraryTopOnceEachTurn` (The Fourth Doctor): one use a turn (`TurnLog.oncePerTurnGrants`), and the token the use creates. */
  readonly once?: true;
  readonly createsToken?: TokenPreset;
  /** "If you cast a spell this way, you may cast it as though it had flash" (Elsha of the Infinite, CR 601.3b). */
  readonly asThoughFlash: boolean;
}

/** A static ability of a permanent that lets its controller activate the abilities of some creatures as though they had haste (`activateAsThoughHaste`, issue 345). */
export interface HasteActivationSource {
  readonly object: GameObject;
  readonly creatures: ObjectFilter;
}

/**
 * A static ability of a permanent that lets its controller pay another mana cost in place of the cost of a cycling ability they activate (`cyclingCostReplacement`, CR 702.29a, 118.9):
 * read by `rules/activate-adjust.ts`. `condition` ("As long as you have seven or more cards in hand") is read as the ability is activated.
 */
export interface CyclingReplacementSource {
  readonly object: GameObject;
  readonly cost: readonly string[];
  readonly firstEachTurn?: true;
  readonly condition?: Condition;
}

/** A static ability of a permanent that takes generic mana off the foretell action of its controller and lets them take it on any player's turn (`foretellActionBoost`, CR 702.143a). */
export interface ForetellBoostSource {
  readonly object: GameObject;
  readonly amount: number;
  readonly anyTurn: true;
}

/** A static ability of a permanent that takes generic mana off the plot cost of the cards its controller plots (`plotCostReduction`, CR 702.170a). */
export interface PlotReductionSource {
  readonly object: GameObject;
  readonly amount: number;
}

/** A static ability of a permanent that raises the number of times a turn the Boast abilities of some creatures may be activated (`boastActivationLimit`, CR 702.142a, 602.5b). */
export interface BoastLimitSource {
  readonly object: GameObject;
  readonly creatures: ObjectFilter;
  readonly timesEachTurn: number;
  readonly yourTurnsOnly: boolean;
}

/** A static ability of a permanent that raises the number of times a turn the loyalty abilities of some planeswalkers may be activated (`loyaltyActivationLimit`, CR 606.3). */
export interface LoyaltyLimitSource {
  readonly object: GameObject;
  readonly planeswalkers: ObjectFilter;
  readonly timesEachTurn: number;
}

/**
 * A static ability of a permanent that lets its controller, once during each of their turns, play a land or cast a spell from their graveyard
 * (`playFromGraveyardOnceEachTurn`, D-232): read by `rules/graveyard-play.ts`. A permanent that lost all its abilities has none (CR 613.1f).
 */
export interface GraveyardPlaySource {
  readonly object: GameObject;
  readonly cast: ObjectFilter | undefined;
  readonly land: boolean;
  readonly entersTapped: boolean;
  readonly gains: Ability | undefined;
  /** The permanent the card becomes is exiled if it would leave the battlefield (The Eighth Doctor). */
  readonly exileIfLeaves?: true;
  /** `playLandsFromGraveyard` and a `lands` of `playFromGraveyardOnceEachTurn`: the land cards that may be played (any land when absent). */
  readonly lands?: ObjectFilter;
  readonly unlimited?: true;
  /** `playFromGraveyardOnceEachTurn` with `unlimited` (the emblem of Jaya Ballard): the permission works in any turn, not only the controller's own. */
  readonly anyTurn?: true;
  /** `playFromGraveyardEachType`: one use a turn for each permanent type (`TurnLog.graveyardSlots`), the land play included. */
  readonly eachType?: true;
  /** Issue 102 (Kotis): the other cards of the graveyard a spell cast with this permission exiles as an additional cost. */
  readonly exileOthers?: number;
  /** Exploration Broodship: the permanent a spell cast with this permission sacrifices as an additional cost (CR 601.2b, 118.8). */
  readonly sacrifice?: ObjectFilter;
  /** Banon, the Returners' Leader: only a card put into the graveyard this turn from a zone other than the battlefield may be cast with this permission. */
  readonly putElsewhereThisTurn?: true;
  /** Raul, Trouble Shooter: only a card milled into the graveyard this turn may be cast with this permission. */
  readonly milledThisTurn?: true;
  /** Kess, Dissident Mage: a spell cast with this permission is exiled instead of going to a graveyard (CR 614.1a). */
  readonly exileInstead?: true;
  /** Arcade Gannon: only a card whose mana value is at most this amount (read as the spell is cast, from the permanent with the ability) may be cast with this permission (CR 202.3). */
  readonly manaValueAtMost?: Amount;
  /** `playFromGraveyardsPutFromLibraries` (Coram): one land and one spell a turn (`TurnLog.graveyardSlots`), from the graveyard of any player, a card put there from a library this turn. */
  readonly fromLibraries?: true;
  /** `playSurveiledFromGraveyard` (Eye of Duskmantle): not limited to the controller's own turn, and only for a card a surveil of the controller put into the graveyard this turn. */
  readonly surveiled?: true;
  /** `playSurveiledFromGraveyard`: a spell cast with this permission is cast for the alternative cost `lifeForMana`, never for its mana cost (CR 118.9). */
  readonly lifeForMana?: true;
}

/**
 * A static ability of a permanent that lets its controller play the cards the permanent exiled with its linked ability (`playFromLinkedExile`, Evendo Brushrazer): read by
 * `rules/linked-exile-play.ts`. A permanent that lost all its abilities has none (CR 613.1f).
 */
export interface LinkedExilePlaySource {
  readonly object: GameObject;
  /** "During your turn, as long as you've sacrificed a nontoken permanent this turn": read where the card is played, for the controller of the permanent. */
  readonly condition?: Condition;
  /** `turnPlayer` of the ability (Share the Spoils): the holder is the player whose turn it is, once a turn, and the condition is not read. */
  readonly turnPlayer?: { readonly anyManaColor?: true };
  /** `anyManaColor` of the ability (the emblem of Tibalt, Cosmic Impostor): the mana to cast a spell with this permission may be spent as though it were mana of any color. */
  readonly anyManaColor?: true;
  /** `what` of the ability (Hedonist's Trove): only the lands, or only the spells, among the cards. */
  readonly what?: 'lands' | 'spells';
  /** `onceEachTurn` of the ability (Hedonist's Trove): one spell a turn with this permission, marked in `TurnLog.linkedExileTurnPlays`. */
  readonly onceEachTurn?: true;
  /** `byExiler` of the ability (Shared Fate): each player plays the cards they exiled that the permanent remembers, whoever controls the permanent. */
  readonly byExiler?: true;
  /** `lifeForMana` of the ability (Valgavoth): a spell is cast with this permission for life equal to its mana value only. */
  readonly lifeForMana?: true;
  /** `cast` of the ability (Dawnhand Dissident): only the cards it matches may be cast with this permission. */
  readonly cast?: ObjectFilter;
  /** `ownedByYou` of the ability (Dawnhand Dissident): only the cards the holder owns. */
  readonly ownedByYou?: true;
  /** `removeCounters` of the ability (Dawnhand Dissident): the counters a spell cast with this permission removes as an additional cost. */
  readonly removeCounters?: { readonly count: number; readonly among: ObjectFilter };
}

/**
 * A static ability of a permanent that lets its controller play the lands and cast the noncreature spells among the cards in exile they exiled that have counters of one kind on them
 * (`playFromExiledByYou`, Haldan, Avid Arcanist): read by `rules/exiled-by.ts`. A permanent that lost all its abilities has none (CR 613.1f).
 */
export interface ExiledCounterPlaySource {
  readonly object: GameObject;
  /** The kind of counter the exiled card has on it ("fetch"). */
  readonly counter: string;
  /** The mana to cast a spell with this permission may be spent as though it were mana of any color (CR 609.4b). */
  readonly anyManaColor?: true;
  /** Grolnok, the Omnivore (CR 108.3): the cards in exile its controller owns, in place of those they exiled. */
  readonly owned?: true;
  /** Grolnok, the Omnivore (CR 601.2a): a creature spell may be cast with it as well. */
  readonly anySpell?: true;
  /** Tinybones, Bauble Burglar (CR 108.3): the cards in exile its controller does not own, in place of those they exiled. */
  readonly notOwned?: true;
  /** The mana to cast a spell with this permission may be of any type (CR 609.4b). */
  readonly anyManaType?: true;
  /** The condition of the static ability ("During your turn"), read where the card is played. */
  readonly condition?: Condition;
}

/**
 * A static ability of a permanent that gives the cards in its controller's hand a keyword (`grantKeywordToHandCards`, issue 104, CR 702.29a, 613.1f): read by `staticEffectsOn` for a
 * card in a hand. A permanent that lost all its abilities has none (CR 613.1f).
 */
interface HandGrantSource {
  readonly object: GameObject;
  readonly what: ObjectFilter;
  readonly keyword: Extract<Keyword, { readonly kind: 'cycling' | 'ninjutsu' }>;
  readonly condition?: Condition;
  readonly conditionKey?: string;
}

/**
 * A static ability of a permanent that gives a keyword to the spells its controller casts (`grantKeywordToSpells`, issue 145, CR 702.144a, 702.51a, 613.1f): read by `staticEffectsOn`
 * for a spell on the stack. A permanent that lost all its abilities has none (CR 613.1f).
 */
interface SpellGrantSource {
  readonly object: GameObject;
  readonly what: ObjectFilter;
  readonly keyword:
    | Extract<
        Keyword,
        {
          readonly kind:
            | 'demonstrate'
            | 'convoke'
            | 'improvise'
            | 'cascade'
            | 'storm'
            | 'offspring'
            | 'replicate'
            | 'casualty'
            | 'conspire'
            | 'splitSecond'
            | 'deathtouch';
        }
      >
    | { readonly kind: 'replicateAtManaCost' };
  /** "Spells you control" (Samut, Tyrant of Naktamun; Pestilent Spirit): a copy of a spell gets the keyword too. */
  readonly controlled?: true;
  readonly condition?: Condition;
  readonly conditionKey?: string;
}

/** A static ability of a permanent that gives Encore to the cards of its controller's graveyard (`grantEncoreToGraveyardCards`, CR 702.141a, 613.1f). */
export interface EncoreGrantSource {
  readonly object: GameObject;
  readonly what: ObjectFilter;
  /** `grantUnearthToGraveyardCards` (CR 702.84a): the fixed cost of the Unearth it gives; left out for Encore. */
  readonly unearth?: readonly Cost[];
  /** `grantEncoreToGraveyardCards` with `cost: 'manaCost'` (CR 702.141a): the encore cost is the card's mana cost. */
  readonly fromManaCost?: true;
  /** `grantScavengeToGraveyardCards` (CR 702.97a): the scavenge cost is the card's mana cost (`fromManaCost` is set too). */
  readonly scavenge?: true;
}

/** A static ability of a permanent that stops the legend rule applying to the permanents `what` names (`legendRuleDoesntApply`, CR 704.5j). */
export interface LegendExemptionSource {
  readonly object: GameObject;
  readonly what: ObjectFilter;
}

/** A static ability of a permanent that gives flashback to the cards of its controller's graveyard (`grantFlashbackToGraveyardCards`, CR 702.34a, 613.1f). */
export interface FlashbackGrantSource {
  readonly object: GameObject;
  readonly what: ObjectFilter;
  readonly condition?: Condition;
}

/** A static ability of a permanent that gives the cards of its controller's hand or graveyard a keyword whose cost is made from their mana cost (`grantKeywordFromManaCost`, CR 702.94a, 702.138a, 613.1f). */
export interface ManaCostKeywordGrantSource {
  readonly object: GameObject;
  readonly what: ObjectFilter;
  readonly grant: Extract<StaticEffect, { kind: 'grantKeywordFromManaCost' }>['grant'];
  readonly condition?: Condition;
}

/**
 * A static ability of a permanent that gives an alternative cost to the spells its controller casts from the hand (`grantAlternativeCostToSpells`, CR 702.74a, 118.9, 613.1f): read
 * where casting is decided (`rules/alt-cost-grant.ts`), never by `derive`: an alternative cost is no characteristic of the spell. A permanent that lost all its abilities has none.
 */
export interface AltCostGrantSource {
  readonly object: GameObject;
  readonly what: ObjectFilter;
  readonly alt:
    | { readonly kind: 'evoke'; readonly cost: readonly Cost[] }
    // Henzie "Toolbox" Torre: a blitz cost equal to the spell's mana cost (CR 702.152a).
    | { readonly kind: 'blitz' }
    // Fist of Suns (`grantManaAlternative`): mana rather than the mana cost.
    | { readonly kind: 'mana'; readonly symbols: readonly string[] }
    // Issue 105: energy counters rather than the mana cost.
    | {
        readonly kind: 'energy';
        readonly count: number;
        readonly from?: 'hand' | 'exile';
        readonly oncePerTurn?: true;
        readonly anySpell?: true;
      };
  readonly condition?: Condition;
}

/**
 * A static ability of a permanent that lets its controller, once during each of their turns, cast a spell for an alternative cost (`castOnceEachTurn`, CR 118.9, 601.2b): read where
 * casting is decided (`rules/cast-once.ts`). A permanent that lost all its abilities has none (CR 613.1f).
 */
export interface OnceCastSource {
  readonly object: GameObject;
  readonly spells: ObjectFilter;
  readonly from?: readonly ('hand' | 'libraryTop')[];
  readonly alternative: 'lifeForMana' | 'free';
  readonly condition?: Condition;
  /** "You may cast spells from your hand without paying their mana costs." (`castOnceEachTurn` `unlimited`): no turn or use limit. */
  readonly unlimited?: true;
}

interface BoardIndex {
  readonly battlefield: readonly ObjectId[];
  readonly definitions: GameState['definitions'];
  readonly effects: GameState['continuousEffects'];
  /** The static abilities of `sources` that do not depend on others, in battlefield order (the order they are applied in). */
  readonly immediate: EntryLists;
  /** The static abilities that depend on power, toughness or keywords, in battlefield order (applied after `immediate`). */
  readonly deferred: EntryLists;
  /** The "+N/+N" static abilities whose subject names a keyword, in battlefield order (applied after `deferred`, D-149). */
  readonly late: EntryLists;
  /** The restrictions whose subject names a goaded creature (CR 701.15b), applied last: they read who is goaded once every goad has been applied. */
  readonly afterGoad: EntryLists;
  /** The goad of a group that compares power with its source (CR 701.15a): applied once the target's power is settled, before `afterGoad`. */
  readonly powerGoad: EntryLists;
  /** Permanents with a `costReduction` static ability that names spells by a filter, in battlefield order. */
  readonly reductions: readonly CostReductionSource[];
  /** Whether any permanent has a `costIncrease` static ability, its own or one a `grantAbility` gives (D-149): only then are the derived abilities read for a tax. */
  readonly hasCostIncrease: boolean;
  /** Whether any permanent has a `grantAbility` that gives a "+N/+N" or a keyword to a group (Dancer's Chakrams): only then does `derive` make its second pass (`rules/granted-statics.ts`). */
  readonly hasStaticGrants: boolean;
  /** Permanents with an `abilityCostReduction` static ability, in battlefield order (D-425). */
  readonly abilityReductions: readonly AbilityReductionSource[];
  /** Permanents with an `abilityCostIncrease` static ability, in battlefield order. */
  readonly abilityIncreases: readonly AbilityIncreaseSource[];
  /** Permanents with a `castAsThoughFlash` static ability, in battlefield order (D-139). */
  readonly flashes: readonly FlashPermissionSource[];
  /** Permanents with a `castFromTopOfLibrary` static ability, in battlefield order (D-151). */
  readonly libraryCasts: readonly LibraryCastSource[];
  /** Permanents with an `activateAsThoughHaste` static ability, in battlefield order (issue 345). */
  readonly hasteActivations: readonly HasteActivationSource[];
  /** Permanents with a `plotCostReduction` static ability, in battlefield order. */
  readonly plotReductions: readonly PlotReductionSource[];
  /** Permanents with a `cyclingCostReplacement` static ability, in battlefield order (CR 702.29a, 118.9). */
  readonly cyclingReplacements: readonly CyclingReplacementSource[];
  /** Permanents with a `firstForetellFree` static ability, in battlefield order (CR 702.143a). */
  readonly foretellFree: readonly GameObject[];
  /** Permanents with a `foretellActionBoost` static ability, in battlefield order (CR 702.143a, 118.7a). */
  readonly foretellBoosts: readonly ForetellBoostSource[];
  /** Permanents with a `loyaltyActivationLimit` static ability, in battlefield order (CR 606.3). */
  readonly loyaltyLimits: readonly LoyaltyLimitSource[];
  /** Permanents with a `boastActivationLimit` static ability, in battlefield order (CR 702.142a). */
  readonly boastLimits: readonly BoastLimitSource[];
  /** Permanents with a `playFromGraveyardOnceEachTurn` static ability, in battlefield order (D-232). */
  readonly graveyardPlays: readonly GraveyardPlaySource[];
  /** Permanents with a `playFromLinkedExile` static ability, in battlefield order. */
  readonly linkedExilePlays: readonly LinkedExilePlaySource[];
  /** Permanents with a `playFromExiledByYou` static ability, in battlefield order. */
  readonly exiledCounterPlays: readonly ExiledCounterPlaySource[];
  /** Permanents with a `grantKeywordToHandCards` static ability, in battlefield order (issue 104). */
  readonly handGrants: readonly HandGrantSource[];
  /** Permanents with a `grantKeywordToSpells` static ability, in battlefield order (issue 145). */
  readonly spellGrants: readonly SpellGrantSource[];
  /** Permanents with a `grantEncoreToGraveyardCards` static ability, in battlefield order. */
  readonly encoreGrants: readonly EncoreGrantSource[];
  /** Permanents with a `legendRuleDoesntApply` static ability, in battlefield order. */
  readonly legendExemptions: readonly LegendExemptionSource[];
  /** Permanents with a `grantFlashbackToGraveyardCards` static ability, in battlefield order. */
  readonly flashbackGrants: readonly FlashbackGrantSource[];
  /** Permanents with a `grantKeywordFromManaCost` static ability, in battlefield order. */
  readonly manaCostKeywordGrants: readonly ManaCostKeywordGrantSource[];
  /** Permanents with a `grantAlternativeCostToSpells` static ability, in battlefield order. */
  readonly altCostGrants: readonly AltCostGrantSource[];
  /** The `castOnceEachTurn` static abilities, in battlefield order. */
  readonly onceCasts: readonly OnceCastSource[];
  /** Permanents attached to each permanent, in battlefield order. */
  readonly attachments: ReadonlyMap<ObjectId, readonly ObjectId[]>;
}

const cache = new WeakMap<object, BoardIndex>();

/** The abilities an object has before any effect but a copy effect changes them (CR 613.1, 707.2). */
export function printedAbilities(state: GameState, obj: GameObject): readonly Ability[] {
  if (obj.card === null && obj.token === null && obj.copyOf === undefined) return [];
  return textValuesOf(state, obj).abilities;
}

/** CR 602.5b (Mairsil): the ability of one card, activated once each turn and told apart from the same ability of another card (`instance`). */
function onceEachTurn(
  ability: Extract<Ability, { kind: 'activated' | 'mana' }>,
  card: ObjectId,
): Ability {
  if (ability.kind === 'mana') return { ...ability, oncePerTurn: true, instance: card };
  const { timesPerTurn: _times, ...rest } = ability;
  return { ...rest, oncePerTurn: true, instance: card };
}

/** CR 609.4b (Drana and Linvala): a copy of the ability whose mana costs take mana of any color for any color. */
function payableWithAnyColor(ability: Extract<Ability, { kind: 'activated' | 'mana' }>): Ability {
  const cost = ability.cost.map((c) =>
    c.kind === 'mana' ? { ...c, asAnyColor: true as const } : c,
  );
  return { ...ability, cost };
}

function isModifier(a: Ability): a is Extract<Ability, { kind: 'static' }> & { static: Modifier } {
  return (
    a.kind === 'static' &&
    (a.static.kind === 'modifyPt' ||
      a.static.kind === 'grantKeyword' ||
      a.static.kind === 'loseKeyword' ||
      a.static.kind === 'grantAbility' ||
      a.static.kind === 'restriction' ||
      a.static.kind === 'goaded' ||
      a.static.kind === 'setPt' ||
      a.static.kind === 'cantBeBlockedBy' ||
      a.static.kind === 'mustBeBlockedBy' ||
      a.static.kind === 'cantBlockCreatures' ||
      a.static.kind === 'takeFromLinkedExile' ||
      a.static.kind === 'grantActivatedAbilitiesOfTopCard' ||
      a.static.kind === 'grantActivatedAbilitiesOfLinkedExile' ||
      a.static.kind === 'grantKeywordsOfCards' ||
      a.static.kind === 'loseAllAbilities')
  );
}

/**
 * The static abilities that continuous effects of a permanent gave it in layer 6 and that came after the last effect that took all its abilities away (CR 613.1f, 613.7): "It's an Aura
 * enchantment with enchant Forest you control and \"Enchanted Forest has '{T}: Add three mana of any one color'\" ~ loses all other abilities" (Harold and Bob, `moveToZone.asAura`) gives the
 * permanent a static ability of the kind a printed one is, which the board index reads like a printed one. One that came before an effect that took all abilities away is gone.
 */
function givenStaticAbilities(state: GameState, id: ObjectId): readonly Ability[] {
  let lastLost = -1;
  for (const e of state.continuousEffects) {
    if (e.change.kind === 'loseAllAbilities' && e.objects.includes(id) && e.timestamp > lastLost) {
      lastLost = e.timestamp;
    }
  }
  const out: Ability[] = [];
  for (const e of state.continuousEffects) {
    if (
      e.change.kind === 'grantAbility' &&
      e.timestamp > lastLost &&
      e.objects.includes(id) &&
      isModifier(e.change.ability)
    ) {
      out.push(e.change.ability);
    }
  }
  return out;
}

const modifiersOf = {
  battlefield: new WeakMap<readonly Ability[], readonly Modifier[]>(),
  graveyard: new WeakMap<readonly Ability[], readonly Modifier[]>(),
};

/**
 * The static modifiers of an ability list that work in `zone`. The list is the printed abilities of a card face or of a token (which
 * are never changed), so the answer is made once for each list, by its identity; the entries are shared by every index built from it.
 */
function staticModifiers(
  abilities: readonly Ability[],
  zone: 'battlefield' | 'graveyard' = 'battlefield',
): readonly Modifier[] {
  const known = modifiersOf[zone].get(abilities);
  if (known !== undefined) return known;
  const made = abilities
    .filter(isModifier)
    // D-151: an ability that works from the graveyard does not work on the battlefield, and the other way round (CR 113.6b).
    .filter((a) => (a.functionsIn ?? 'battlefield') === zone)
    .map((a) =>
      a.condition === undefined
        ? a.static
        : { ...a.static, condition: a.condition, conditionKey: JSON.stringify(a.condition) },
    );
  modifiersOf[zone].set(abilities, made);
  return made;
}

const animateModifiersOf = new WeakMap<readonly Ability[], readonly Modifier[]>();
const NO_MODIFIERS: readonly Modifier[] = [];

/**
 * The parts of the static `animate` abilities of an ability list that apply in layers 6 and 7b (CR 613.1f, 613.4b): a base power and toughness, and each keyword and ability
 * given, as the modifiers the separate static abilities would be, each marked with the effect it is a part of. Made once for each list, as `staticModifiers` is.
 */
function animateModifiers(abilities: readonly Ability[]): readonly Modifier[] {
  const known = animateModifiersOf.get(abilities);
  if (known !== undefined) return known;
  const made: Modifier[] = [];
  for (const a of abilities) {
    if (a.kind !== 'static' || a.static.kind !== 'animate') continue;
    if ((a.functionsIn ?? 'battlefield') !== 'battlefield') continue;
    const animate = a.static;
    const { subject } = animate;
    for (const keyword of animate.keywords ?? []) {
      made.push({ kind: 'grantKeyword', subject, keyword, animate });
    }
    for (const ability of animate.abilities ?? []) {
      made.push({
        kind: 'grantAbility',
        subject,
        // A static one only goes with `keepPt`, which the validator checks.
        ability: ability as Extract<StaticEffect, { kind: 'grantAbility' }>['ability'],
        animate,
      });
    }
    if (animate.keepPt === true) continue;
    made.push({
      kind: 'setPt',
      subject,
      power: animate.power,
      toughness: animate.toughness,
      animate,
    });
  }
  const out = made.length === 0 ? NO_MODIFIERS : made;
  animateModifiersOf.set(abilities, out);
  return out;
}

function costReductionsOf(
  object: GameObject,
  abilities: readonly Ability[],
  /** Eminence (CR 113.6): only the reductions that also work in the command zone. */
  commandZone = false,
): CostReductionSource[] {
  const out: CostReductionSource[] = [];
  for (const a of abilities) {
    // Issue 115 (Morophon, the Boundless): a reduction of colored mana only, read with the others as the cost is determined (CR 601.2f).
    if (a.kind === 'static' && a.static.kind === 'colorCostReduction' && !commandZone) {
      out.push({ object, spells: a.static.spells, amount: 0, colors: a.static.colors });
      continue;
    }
    // Chorus of the Conclave (CR 118.8, 601.2b): an optional additional cost of any amount of mana, which reduces nothing.
    if (a.kind === 'static' && a.static.kind === 'payAnyManaForCounters' && !commandZone) {
      out.push({ object, spells: a.static.spells, amount: 0, anyMana: true });
      continue;
    }
    // The Defiler cycle (CR 118.8, 601.2b, 601.2f): an optional additional cost of life whose payment brings a reduction of colored mana.
    if (a.kind === 'static' && a.static.kind === 'payLifeColorReduction' && !commandZone) {
      out.push({
        object,
        spells: a.static.spells,
        amount: 0,
        colors: a.static.colors,
        life: a.static.life,
      });
      continue;
    }
    if (a.kind !== 'static' || a.static.kind !== 'costReduction') continue;
    if (commandZone && a.static.inCommandZone !== true) continue;
    // `this` is the spell's own ability, which works on the stack only (CR 113.6d).
    if ('kind' in a.static.spells) continue;
    out.push({
      object,
      spells: a.static.spells,
      amount: a.static.amount,
      ...(a.condition === undefined ? {} : { condition: a.condition }),
      ...(a.static.forAlternative === 'blitz' ? { forAlternative: 'blitz' as const } : {}),
      ...(a.static.perChosenColor === true ? { perChosenColor: true as const } : {}),
    });
  }
  return out;
}

function abilityReductionsOf(
  object: GameObject,
  abilities: readonly Ability[],
): AbilityReductionSource[] {
  const out: AbilityReductionSource[] = [];
  for (const a of abilities) {
    if (a.kind === 'static' && a.static.kind === 'abilityCostReduction') {
      out.push(
        a.static.abilities === 'ofObjects'
          ? {
              object,
              objects: a.static.objects,
              amount: a.static.amount,
              ...(a.static.minTotal === undefined ? {} : { minTotal: a.static.minTotal }),
              ...(a.condition === undefined ? {} : { condition: a.condition }),
              ...(a.static.firstOfArtifactEachTurn === true
                ? { firstOfArtifactEachTurn: true as const }
                : {}),
            }
          : a.static.abilities === 'firstTargetingYourCreature'
            ? { object, firstTargetingYourCreature: true, amount: a.static.amount }
            : a.static.abilities === 'boast'
              ? { object, boast: true, amount: a.static.amount }
              : a.static.abilities === 'cycling'
                ? { object, cycling: true, amount: a.static.amount }
                : a.static.abilities === 'unlock'
                  ? { object, unlock: true, amount: a.static.amount }
                  : a.static.abilities === 'ninjutsu'
                    ? { object, ninjutsu: true, amount: a.static.amount }
                    : a.static.targeting === undefined
                      ? { object, equip: true, amount: a.static.amount }
                      : { object, targeting: a.static.targeting, amount: a.static.amount },
      );
    }
  }
  return out;
}

function flashesOf(object: GameObject, abilities: readonly Ability[]): FlashPermissionSource[] {
  const out: FlashPermissionSource[] = [];
  for (const a of abilities) {
    // D-408: `spells: this` is the spell's own permission (`rules/flash-targets.ts`), not a permanent's.
    if (
      a.kind === 'static' &&
      a.static.kind === 'castAsThoughFlash' &&
      !('kind' in a.static.spells)
    ) {
      out.push({
        object,
        spells: a.static.spells,
        anyPlayer: a.static.anyPlayer === true,
        ...(a.condition === undefined ? {} : { condition: a.condition }),
      });
    }
  }
  return out;
}

function libraryCastsOf(object: GameObject, abilities: readonly Ability[]): LibraryCastSource[] {
  const out: LibraryCastSource[] = [];
  for (const a of abilities) {
    if (a.kind === 'static' && a.static.kind === 'playFromLibraryTopOnceEachTurn') {
      out.push({
        object,
        spells: a.static.spells,
        gainsHaste: false,
        asThoughFlash: false,
        once: true,
        ...(a.static.createsToken === undefined ? {} : { createsToken: a.static.createsToken }),
      });
    }
    if (a.kind === 'static' && a.static.kind === 'castFromTopOfLibrary') {
      out.push({
        object,
        spells: a.static.spells,
        gainsHaste: a.static.gainsHaste === true,
        asThoughFlash: a.static.asThoughFlash === true,
        ...(a.condition === undefined ? {} : { condition: a.condition }),
        ...(a.static.sacrifice === undefined ? {} : { sacrifice: a.static.sacrifice }),
      });
    }
  }
  return out;
}

function graveyardPlaysOf(
  object: GameObject,
  abilities: readonly Ability[],
): GraveyardPlaySource[] {
  const out: GraveyardPlaySource[] = [];
  for (const a of abilities) {
    if (a.kind === 'static' && a.static.kind === 'playFromGraveyardOnceEachTurn') {
      out.push({
        object,
        cast: a.static.cast,
        land: a.static.land === true,
        entersTapped: a.static.entersTapped === true,
        gains: a.static.gains,
        ...(a.static.lands === undefined ? {} : { lands: a.static.lands }),
        ...(a.static.exileIfLeaves === true ? { exileIfLeaves: true as const } : {}),
        ...(a.static.exileOthers === undefined ? {} : { exileOthers: a.static.exileOthers }),
        ...(a.static.sacrifice === undefined ? {} : { sacrifice: a.static.sacrifice }),
        ...(a.static.putElsewhereThisTurn === true ? { putElsewhereThisTurn: true as const } : {}),
        ...(a.static.milledThisTurn === true ? { milledThisTurn: true as const } : {}),
        ...(a.static.exileInstead === true ? { exileInstead: true as const } : {}),
        // CR 601.2a, 114.4 (Jaya Ballard's emblem): "You may cast instant and sorcery spells from your graveyard": any turn, never used up.
        ...(a.static.unlimited === true
          ? { unlimited: true as const, anyTurn: true as const }
          : {}),
        ...(a.static.manaValueAtMost === undefined
          ? {}
          : { manaValueAtMost: a.static.manaValueAtMost }),
      });
    }
    if (a.kind === 'static' && a.static.kind === 'playFromGraveyardEachType') {
      out.push({
        object,
        cast: undefined,
        land: true,
        entersTapped: false,
        gains: undefined,
        eachType: true,
      });
    }
    // CR 701.25a, 118.9 (Eye of Duskmantle): any land, and any spell cast for life, among the cards the controller surveilled into the graveyard this turn; never used up.
    if (a.kind === 'static' && a.static.kind === 'playSurveiledFromGraveyard') {
      out.push({
        object,
        cast: {},
        land: true,
        entersTapped: false,
        gains: undefined,
        unlimited: true,
        surveiled: true,
        lifeForMana: true,
      });
    }
    // CR 601.2a, 305.1 (Coram): a land and a spell a turn from any graveyard, among the cards put there from a library this turn.
    if (a.kind === 'static' && a.static.kind === 'playFromGraveyardsPutFromLibraries') {
      out.push({
        object,
        cast: {},
        land: true,
        entersTapped: false,
        gains: undefined,
        fromLibraries: true,
      });
    }
    // CR 601.2a, 305.1 (Hades, Sorcerer of Eld): "During your turn, you may play cards from your graveyard": any land and any spell, in the controller's own turn, never used up.
    if (a.kind === 'static' && a.static.kind === 'playFromGraveyardYourTurn') {
      out.push({
        object,
        cast: {},
        land: true,
        entersTapped: false,
        gains: undefined,
        unlimited: true,
      });
    }
    // CR 305.1: "You may play Forests from your graveyard.": a permission of lands only, never used up.
    if (a.kind === 'static' && a.static.kind === 'playLandsFromGraveyard') {
      out.push({
        object,
        cast: undefined,
        land: true,
        entersTapped: false,
        gains: undefined,
        unlimited: true,
        ...(a.static.lands === undefined ? {} : { lands: a.static.lands }),
      });
    }
  }
  return out;
}

function handGrantsOf(object: GameObject, abilities: readonly Ability[]): HandGrantSource[] {
  const out: HandGrantSource[] = [];
  for (const a of abilities) {
    // A static ability of a permanent works on the battlefield, unless it says otherwise (CR 113.6b).
    if (
      a.kind === 'static' &&
      a.static.kind === 'grantKeywordToHandCards' &&
      (a.functionsIn ?? 'battlefield') === 'battlefield'
    ) {
      out.push({
        object,
        what: a.static.what,
        keyword: a.static.keyword,
        ...(a.condition === undefined
          ? {}
          : { condition: a.condition, conditionKey: JSON.stringify(a.condition) }),
      });
    }
  }
  return out;
}

function encoreGrantsOf(object: GameObject, abilities: readonly Ability[]): EncoreGrantSource[] {
  const out: EncoreGrantSource[] = [];
  for (const a of abilities) {
    if (a.kind === 'static' && a.static.kind === 'grantEncoreToGraveyardCards') {
      out.push({
        object,
        what: a.static.what,
        ...(a.static.cost === 'manaCost' ? { fromManaCost: true as const } : {}),
      });
    }
    if (a.kind === 'static' && a.static.kind === 'grantUnearthToGraveyardCards') {
      out.push({ object, what: a.static.what, unearth: a.static.cost });
    }
    // CR 702.97a, 702.1a (Young Deathclaws): Scavenge with the card's mana cost.
    if (a.kind === 'static' && a.static.kind === 'grantScavengeToGraveyardCards') {
      out.push({ object, what: a.static.what, fromManaCost: true, scavenge: true });
    }
  }
  return out;
}

function legendExemptionsOf(
  object: GameObject,
  abilities: readonly Ability[],
): LegendExemptionSource[] {
  const out: LegendExemptionSource[] = [];
  for (const a of abilities) {
    if (a.kind === 'static' && a.static.kind === 'legendRuleDoesntApply') {
      out.push({ object, what: a.static.what });
    }
  }
  return out;
}

function spellGrantsOf(object: GameObject, abilities: readonly Ability[]): SpellGrantSource[] {
  const out: SpellGrantSource[] = [];
  for (const a of abilities) {
    // A static ability of a permanent works on the battlefield, unless it says otherwise (CR 113.6b).
    if (
      a.kind === 'static' &&
      a.static.kind === 'grantKeywordToSpells' &&
      (a.functionsIn ?? 'battlefield') === 'battlefield'
    ) {
      out.push({
        object,
        what: a.static.what,
        keyword: a.static.keyword,
        ...(a.static.controlled === true ? { controlled: true as const } : {}),
        ...(a.condition === undefined
          ? {}
          : { condition: a.condition, conditionKey: JSON.stringify(a.condition) }),
      });
    }
  }
  return out;
}

function flashbackGrantsOf(
  object: GameObject,
  abilities: readonly Ability[],
): FlashbackGrantSource[] {
  const out: FlashbackGrantSource[] = [];
  for (const a of abilities) {
    // A static ability of a permanent works on the battlefield, unless it says otherwise (CR 113.6b).
    if (
      a.kind === 'static' &&
      a.static.kind === 'grantFlashbackToGraveyardCards' &&
      (a.functionsIn ?? 'battlefield') === 'battlefield'
    ) {
      out.push({
        object,
        what: a.static.what,
        ...(a.condition === undefined ? {} : { condition: a.condition }),
      });
    }
  }
  return out;
}

function manaCostKeywordGrantsOf(
  object: GameObject,
  abilities: readonly Ability[],
): ManaCostKeywordGrantSource[] {
  const out: ManaCostKeywordGrantSource[] = [];
  for (const a of abilities) {
    // A static ability of a permanent works on the battlefield, unless it says otherwise (CR 113.6b).
    if (
      a.kind === 'static' &&
      a.static.kind === 'grantKeywordFromManaCost' &&
      (a.functionsIn ?? 'battlefield') === 'battlefield'
    ) {
      out.push({
        object,
        what: a.static.what,
        grant: a.static.grant,
        ...(a.condition === undefined ? {} : { condition: a.condition }),
      });
    }
  }
  return out;
}

function altCostGrantsOf(object: GameObject, abilities: readonly Ability[]): AltCostGrantSource[] {
  const out: AltCostGrantSource[] = [];
  for (const a of abilities) {
    // A static ability of a permanent works on the battlefield, unless it says otherwise (CR 113.6b).
    if (
      a.kind === 'static' &&
      a.static.kind === 'grantAlternativeCostToSpells' &&
      (a.functionsIn ?? 'battlefield') === 'battlefield'
    ) {
      out.push({
        object,
        what: a.static.what,
        alt: a.static.alt,
        ...(a.condition === undefined ? {} : { condition: a.condition }),
      });
    }
  }
  for (const a of abilities) {
    if (
      a.kind === 'static' &&
      a.static.kind === 'grantManaAlternative' &&
      (a.functionsIn ?? 'battlefield') === 'battlefield'
    ) {
      out.push({
        object,
        what: a.static.what,
        alt: { kind: 'mana', symbols: a.static.symbols },
        ...(a.condition === undefined ? {} : { condition: a.condition }),
      });
    }
  }
  for (const a of abilities) {
    if (
      a.kind === 'static' &&
      a.static.kind === 'grantEnergyAlternative' &&
      (a.functionsIn ?? 'battlefield') === 'battlefield'
    ) {
      out.push({
        object,
        what: a.static.what,
        alt: {
          kind: 'energy',
          count: a.static.energy,
          ...(a.static.from === undefined ? {} : { from: a.static.from }),
          ...(a.static.oncePerTurn === true ? { oncePerTurn: true as const } : {}),
          ...(a.static.anySpell === true ? { anySpell: true as const } : {}),
        },
        ...(a.condition === undefined ? {} : { condition: a.condition }),
      });
    }
  }
  return out;
}

function buildIndex(state: GameState): BoardIndex {
  const sources: ModifierSource[] = [];
  const reductions: CostReductionSource[] = [];
  let hasCostIncrease = false;
  let hasStaticGrants = false;
  const abilityReductions: AbilityReductionSource[] = [];
  const abilityIncreases: AbilityIncreaseSource[] = [];
  const flashes: FlashPermissionSource[] = [];
  const libraryCasts: LibraryCastSource[] = [];
  const hasteActivations: HasteActivationSource[] = [];
  const plotReductions: PlotReductionSource[] = [];
  const cyclingReplacements: CyclingReplacementSource[] = [];
  const foretellFree: GameObject[] = [];
  const foretellBoosts: ForetellBoostSource[] = [];
  const loyaltyLimits: LoyaltyLimitSource[] = [];
  const boastLimits: BoastLimitSource[] = [];
  const graveyardPlays: GraveyardPlaySource[] = [];
  const linkedExilePlays: LinkedExilePlaySource[] = [];
  const exiledCounterPlays: ExiledCounterPlaySource[] = [];
  const handGrants: HandGrantSource[] = [];
  const spellGrants: SpellGrantSource[] = [];
  const flashbackGrants: FlashbackGrantSource[] = [];
  const manaCostKeywordGrants: ManaCostKeywordGrantSource[] = [];
  const altCostGrants: AltCostGrantSource[] = [];
  const onceCasts: OnceCastSource[] = [];
  const legendExemptions: LegendExemptionSource[] = [];
  const encoreGrants: EncoreGrantSource[] = [];
  const attachments = new Map<ObjectId, ObjectId[]>();
  // A permanent whose continuous effects gave it a static ability (Harold and Bob) is read for them; most boards have no such effect.
  const hasGrantedAbilities = state.continuousEffects.some(
    (e) => e.change.kind === 'grantAbility' && isModifier(e.change.ability),
  );
  for (const id of state.battlefield) {
    const object = state.objects[id];
    if (object === undefined) continue;
    // CR 613.1f: a permanent that lost all abilities has no static ability left to apply.
    const own = printedAbilities(state, object);
    const lostAll = hasLostAbilities(state, id);
    const kept = lostAll ? [] : own;
    const given = hasGrantedAbilities ? givenStaticAbilities(state, id) : [];
    const printed = given.length === 0 ? kept : [...kept, ...given];
    // CR 613.6: a static `animate` began to apply in layer 4, so its parts in layers 6 and 7b apply whether or not the permanent lost its abilities in layer 6.
    // So does the layer 7b part of "has the power, toughness and creature types of the last creature card exiled with it", whose types are layer 4
    // (`derive-group-types.ts`, `outlivesLossOfAbilities`), unless the permanent is a land that lost its rules text in layer 4 (CR 305.7).
    const animating = animateModifiers(own);
    const persisting =
      lostAll && !landLostRulesText(state, id)
        ? staticModifiers(own).filter(
            (m) => m.kind === 'takeFromLinkedExile' && outlivesLossOfAbilities(own, m.subject),
          )
        : NO_MODIFIERS;
    const extra =
      persisting.length === 0
        ? animating
        : animating.length === 0
          ? persisting
          : [...animating, ...persisting];
    const modifiers =
      extra.length === 0 ? staticModifiers(printed) : [...staticModifiers(printed), ...extra];
    if (modifiers.length > 0)
      sources.push({ object, modifiers, context: subjectContextOf(state, object) });
    if (printed.some(givesCostIncrease)) hasCostIncrease = true;
    if (printed.some(givesGroupStatic)) hasStaticGrants = true;
    reductions.push(...costReductionsOf(object, printed));
    abilityReductions.push(...abilityReductionsOf(object, printed));
    for (const a of printed) {
      if (a.kind === 'static' && a.static.kind === 'abilityCostIncrease') {
        abilityIncreases.push({
          object,
          ...(a.static.targeting === undefined ? {} : { targeting: a.static.targeting }),
          ...(a.static.objects === undefined ? {} : { objects: a.static.objects }),
          amount: a.static.amount,
          ...(a.static.duringYourTurn === true ? { duringYourTurn: true as const } : {}),
        });
      }
    }
    flashes.push(...flashesOf(object, printed));
    libraryCasts.push(...libraryCastsOf(object, printed));
    for (const a of printed) {
      if (a.kind === 'static' && a.static.kind === 'activateAsThoughHaste') {
        hasteActivations.push({ object, creatures: a.static.creatures });
      }
      if (a.kind === 'static' && a.static.kind === 'plotCostReduction') {
        plotReductions.push({ object, amount: a.static.amount });
      }
      if (a.kind === 'static' && a.static.kind === 'cyclingCostReplacement') {
        cyclingReplacements.push({
          object,
          cost: a.static.cost,
          ...(a.static.firstEachTurn === true ? { firstEachTurn: true as const } : {}),
          ...(a.condition === undefined ? {} : { condition: a.condition }),
        });
      }
      if (a.kind === 'static' && a.static.kind === 'firstForetellFree') foretellFree.push(object);
      if (a.kind === 'static' && a.static.kind === 'foretellActionBoost') {
        foretellBoosts.push({ object, amount: a.static.amount, anyTurn: a.static.anyTurn });
      }
      if (a.kind === 'static' && a.static.kind === 'loyaltyActivationLimit') {
        loyaltyLimits.push({
          object,
          planeswalkers: a.static.planeswalkers,
          timesEachTurn: a.static.timesEachTurn,
        });
      }
      if (a.kind === 'static' && a.static.kind === 'boastActivationLimit') {
        boastLimits.push({
          object,
          creatures: a.static.creatures,
          timesEachTurn: a.static.timesEachTurn,
          yourTurnsOnly: a.static.yourTurnsOnly === true,
        });
      }
    }
    graveyardPlays.push(...graveyardPlaysOf(object, printed));
    for (const a of printed) {
      // CR 604.1, 113.6 (Haldan, Avid Arcanist): works while the permanent is on the battlefield with the ability.
      if (a.kind === 'static' && a.static.kind === 'playFromExiledByYou') {
        exiledCounterPlays.push({
          object,
          counter: a.static.counter,
          ...(a.static.anyManaColor === true ? { anyManaColor: true as const } : {}),
          ...(a.static.owned === true ? { owned: true as const } : {}),
          ...(a.static.anySpell === true ? { anySpell: true as const } : {}),
          ...(a.static.notOwned === true ? { notOwned: true as const } : {}),
          ...(a.static.anyManaType === true ? { anyManaType: true as const } : {}),
          ...(a.condition === undefined ? {} : { condition: a.condition }),
        });
      }
      if (a.kind === 'static' && a.static.kind === 'playFromLinkedExile') {
        linkedExilePlays.push({
          object,
          ...(a.condition === undefined ? {} : { condition: a.condition }),
          ...(a.static.turnPlayer === undefined ? {} : { turnPlayer: a.static.turnPlayer }),
          ...(a.static.anyManaColor === true ? { anyManaColor: true as const } : {}),
          ...(a.static.what === undefined ? {} : { what: a.static.what }),
          ...(a.static.onceEachTurn === true ? { onceEachTurn: true as const } : {}),
          ...(a.static.byExiler === true ? { byExiler: true as const } : {}),
          ...(a.static.lifeForMana === true ? { lifeForMana: true as const } : {}),
          ...(a.static.cast === undefined ? {} : { cast: a.static.cast }),
          ...(a.static.ownedByYou === true ? { ownedByYou: true as const } : {}),
          ...(a.static.removeCounters === undefined
            ? {}
            : { removeCounters: a.static.removeCounters }),
        });
      }
    }
    handGrants.push(...handGrantsOf(object, printed));
    spellGrants.push(...spellGrantsOf(object, printed));
    flashbackGrants.push(...flashbackGrantsOf(object, printed));
    manaCostKeywordGrants.push(...manaCostKeywordGrantsOf(object, printed));
    altCostGrants.push(...altCostGrantsOf(object, printed));
    for (const a of printed) {
      // A static ability of a permanent works on the battlefield, unless it says otherwise (CR 113.6b).
      if (
        a.kind === 'static' &&
        a.static.kind === 'castOnceEachTurn' &&
        (a.functionsIn ?? 'battlefield') === 'battlefield'
      ) {
        onceCasts.push(onceCastOf(object, a.static, a.condition));
      }
    }
    legendExemptions.push(...legendExemptionsOf(object, printed));
    encoreGrants.push(...encoreGrantsOf(object, printed));
    if (object.attachedTo !== null) {
      const list = attachments.get(object.attachedTo);
      if (list === undefined) attachments.set(object.attachedTo, [id]);
      else list.push(id);
    }
  }
  // CR 114.4 (D-201): the static abilities of an emblem work from the command zone, for as long as the game lasts.
  for (const id of emblemsOf(state)) {
    const object = state.objects[id];
    if (object === undefined) continue;
    const printed = printedAbilities(state, object);
    const modifiers = staticModifiers(printed);
    if (modifiers.length > 0) {
      sources.push({ object, modifiers, context: subjectContextOf(state, object) });
    }
    reductions.push(...costReductionsOf(object, printed));
    flashes.push(...flashesOf(object, printed));
    // Ral, Crackling Wit (CR 114.4): "Instant and sorcery spells you cast have storm." works from the command zone.
    spellGrants.push(...spellGrantsOf(object, printed));
    // Tibalt, Cosmic Impostor (CR 114.4, 607.2a): "You may play cards exiled with ~": the cards the emblem remembers (`GameObject.linkedExile`).
    for (const a of printed) {
      if (a.kind === 'static' && a.static.kind === 'playFromLinkedExile') {
        linkedExilePlays.push({
          object,
          ...(a.condition === undefined ? {} : { condition: a.condition }),
          ...(a.static.anyManaColor === true ? { anyManaColor: true as const } : {}),
        });
      }
    }
    // CR 114.4 (Jaya Ballard): "You may cast instant and sorcery spells from your graveyard." works from the command zone.
    graveyardPlays.push(...graveyardPlaysOf(object, printed));
    // Tamiyo, Field Researcher: "You may cast spells from your hand without paying their mana costs."
    for (const a of printed) {
      if (a.kind === 'static' && a.static.kind === 'castOnceEachTurn') {
        onceCasts.push(onceCastOf(object, a.static, a.condition));
      }
    }
  }
  // CR 113.6, 903.8 (issue 81, Eminence): a commander in the command zone has the cost reductions that say they work there.
  for (const seat of state.seats) {
    for (const id of seat.command) {
      const object = state.objects[id];
      if (object === undefined || object.emblem === true || object.zone !== 'command') continue;
      if (!isCommanderCardId(state, object.card)) continue;
      reductions.push(...costReductionsOf(object, printedAbilities(state, object), true));
    }
  }
  // CR 113.6b, 604.2 (D-151): "As long as this card is in your graveyard ...": the abilities of the cards in the graveyards that work there.
  for (const seat of state.seats) {
    for (const id of seat.graveyard) {
      const object = state.objects[id];
      if (object === undefined) continue;
      const modifiers = staticModifiers(printedAbilities(state, object), 'graveyard');
      if (modifiers.length > 0) {
        sources.push({ object, modifiers, context: subjectContextOf(state, object) });
      }
    }
  }
  const immediate: ModifierEntry[] = [];
  const deferred: ModifierEntry[] = [];
  const late: ModifierEntry[] = [];
  const afterGoad: ModifierEntry[] = [];
  const powerGoad: ModifierEntry[] = [];
  let seq = 0;
  for (const source of sources) {
    for (const mod of source.modifiers) {
      const pt = dependsOnPt(mod);
      const keywords = dependsOnKeywords(mod);
      const noAbilities = dependsOnNoAbilities(mod);
      const isLate = keywords && mod.kind === 'modifyPt';
      (dependsOnSourcePower(mod)
        ? powerGoad
        : dependsOnGoaded(mod)
          ? afterGoad
          : isLate
            ? late
            : pt || keywords
              ? deferred
              : immediate
      ).push({
        source,
        mod,
        pt,
        keywords,
        noAbilities,
        late: isLate,
        seq,
      });
      seq += 1;
    }
  }
  return {
    battlefield: state.battlefield,
    definitions: state.definitions,
    effects: state.continuousEffects,
    immediate: listEntries(immediate),
    deferred: listEntries(deferred),
    late: listEntries(late),
    afterGoad: listEntries(afterGoad),
    powerGoad: listEntries(powerGoad),
    reductions,
    hasCostIncrease,
    hasStaticGrants,
    abilityReductions,
    abilityIncreases,
    flashes,
    libraryCasts,
    hasteActivations,
    plotReductions,
    cyclingReplacements,
    foretellFree,
    foretellBoosts,
    loyaltyLimits,
    boastLimits,
    graveyardPlays,
    linkedExilePlays,
    exiledCounterPlays,
    handGrants,
    spellGrants,
    flashbackGrants,
    manaCostKeywordGrants,
    altCostGrants,
    onceCasts,
    legendExemptions,
    encoreGrants,
    attachments,
  };
}

function indexOf(state: GameState): BoardIndex {
  const hit = cache.get(state.objects);
  if (
    hit !== undefined &&
    hit.battlefield === state.battlefield &&
    hit.definitions === state.definitions &&
    hit.effects === state.continuousEffects
  ) {
    return hit;
  }
  const fresh = buildIndex(state);
  cache.set(state.objects, fresh);
  return fresh;
}

/** Whether an ability is a `costIncrease` or a static ability that gives one (D-149). */
function givesCostIncrease(a: Ability): boolean {
  return (
    a.kind === 'static' &&
    (a.static.kind === 'costIncrease' ||
      (a.static.kind === 'grantAbility' &&
        a.static.ability.kind === 'static' &&
        a.static.ability.static.kind === 'costIncrease'))
  );
}

/** Whether an ability is a static `grantAbility` that gives a "+N/+N" or a keyword to a group (Dancer's Chakrams, CR 613.1f). */
function givesGroupStatic(a: Ability): boolean {
  if (a.kind !== 'static') return false;
  // Dan Lewis: the same through the one-set effect (`animate` with `keepPt`).
  const given =
    a.static.kind === 'grantAbility'
      ? [a.static.ability]
      : a.static.kind === 'animate'
        ? (a.static.abilities ?? [])
        : [];
  return given.some(
    (g) =>
      g.kind === 'static' && (g.static.kind === 'modifyPt' || g.static.kind === 'grantKeyword'),
  );
}

/** Whether a permanent on the battlefield gives a "+N/+N" or a keyword to a group through an ability it gives to another permanent: `derive` then makes a second pass (`rules/granted-statics.ts`). */
export function hasStaticGrantSources(state: GameState): boolean {
  return indexOf(state).hasStaticGrants;
}

/** Whether a permanent on the battlefield may have a spell tax (`costIncrease`) after the layers (D-149); read before looking at any permanent's derived abilities. */
export function hasCostIncreaseSources(state: GameState): boolean {
  return indexOf(state).hasCostIncrease;
}

/** The cost-reducing static abilities of the permanents on the battlefield (D-095). */
export function costReductionSources(state: GameState): readonly CostReductionSource[] {
  return indexOf(state).reductions;
}

/** The cost-reducing static abilities of the permanents on the battlefield that name the Equip abilities a kind of object is the target of (D-425). */
export function abilityReductionSources(state: GameState): readonly AbilityReductionSource[] {
  return indexOf(state).abilityReductions;
}

/** The static abilities of the permanents on the battlefield that make the abilities of their controllers' opponents cost more by what they target (Kopala, Warden of Waves). */
export function abilityIncreaseSources(state: GameState): readonly AbilityIncreaseSource[] {
  return indexOf(state).abilityIncreases;
}

/** The permission "You may cast creature spells ... from the top of your library" of the permanents on the battlefield (D-151). */
/** The permanents whose static ability raises the loyalty activation limit of some planeswalkers (CR 606.3). */
export function loyaltyLimitSources(state: GameState): readonly LoyaltyLimitSource[] {
  return indexOf(state).loyaltyLimits;
}

/** The permanents whose static ability raises the Boast activation limit of some creatures (CR 702.142a, 602.5b). */
export function boastLimitSources(state: GameState): readonly BoastLimitSource[] {
  return indexOf(state).boastLimits;
}

/** The permanents whose static ability lets their controller pay another cost in place of a cycling cost (CR 702.29a, 118.9). */
export function cyclingReplacementSources(state: GameState): readonly CyclingReplacementSource[] {
  return indexOf(state).cyclingReplacements;
}

/** The permanents whose static ability takes generic mana off the plot cost of the cards their controller plots (CR 702.170a). */
export function plotReductionSources(state: GameState): readonly PlotReductionSource[] {
  return indexOf(state).plotReductions;
}

/** The permanents whose static ability makes the first card their controller foretells each turn cost nothing to foretell (CR 702.143a, Ranar the Ever-Watchful). */
export function foretellFreeSources(state: GameState): readonly GameObject[] {
  return indexOf(state).foretellFree;
}

/** The permanents whose static ability makes foretelling cheaper and possible on any turn for their controller (CR 702.143a, 118.7a, Cosmos Charger). */
export function foretellBoostSources(state: GameState): readonly ForetellBoostSource[] {
  return indexOf(state).foretellBoosts;
}

/** The permanents whose static ability lets their controller activate abilities of some creatures as though they had haste (issue 345). */
export function hasteActivationSources(state: GameState): readonly HasteActivationSource[] {
  return indexOf(state).hasteActivations;
}

export function libraryCastSources(state: GameState): readonly LibraryCastSource[] {
  return indexOf(state).libraryCasts;
}

/** The permanents whose `playFromExiledByYou` static ability is on (Haldan, Avid Arcanist), in battlefield order. */
export function exiledCounterPlaySources(state: GameState): readonly ExiledCounterPlaySource[] {
  return indexOf(state).exiledCounterPlays;
}

/** The permanents whose static ability lets their controller play the cards they exiled with their linked ability (Evendo Brushrazer). */
export function linkedExilePlaySources(state: GameState): readonly LinkedExilePlaySource[] {
  return indexOf(state).linkedExilePlays;
}

/** The permission "Once during each of your turns, you may play a land or cast a spell from your graveyard" of the permanents on the battlefield (D-232). */
export function graveyardPlaySources(state: GameState): readonly GraveyardPlaySource[] {
  return indexOf(state).graveyardPlays;
}

/** The permanents on the battlefield that give Encore to the cards of their controller's graveyard (CR 702.141a). */
export function encoreGrantSources(state: GameState): readonly EncoreGrantSource[] {
  return indexOf(state).encoreGrants;
}

/** The static abilities of the permanents on the battlefield that stop the legend rule applying to permanents (CR 704.5j). */
export function legendExemptionSources(state: GameState): readonly LegendExemptionSource[] {
  return indexOf(state).legendExemptions;
}

/** The static abilities of the permanents on the battlefield that give flashback to the cards of their controller's graveyard (CR 702.34a). */
export function flashbackGrantSources(state: GameState): readonly FlashbackGrantSource[] {
  return indexOf(state).flashbackGrants;
}

/** The static abilities of the permanents on the battlefield that give the cards of their controller's hand or graveyard a keyword whose cost is made from their mana cost (CR 702.94a, 702.138a). */
export function manaCostKeywordGrantSources(
  state: GameState,
): readonly ManaCostKeywordGrantSource[] {
  return indexOf(state).manaCostKeywordGrants;
}

/** The static abilities of the permanents on the battlefield that give an alternative cost to the spells their controller casts from the hand (CR 702.74a, 118.9). */
export function altCostGrantSources(state: GameState): readonly AltCostGrantSource[] {
  return indexOf(state).altCostGrants;
}

/** The `castOnceEachTurn` static ability `ability` of `object`, as `rules/cast-once.ts` reads it. */
function onceCastOf(
  object: GameObject,
  ability: Extract<StaticEffect, { kind: 'castOnceEachTurn' }>,
  condition: Condition | undefined,
): OnceCastSource {
  return {
    object,
    spells: ability.spells,
    alternative: ability.alternative,
    ...(ability.from === undefined ? {} : { from: ability.from }),
    ...(condition === undefined ? {} : { condition }),
    ...(ability.unlimited === true ? { unlimited: true as const } : {}),
  };
}

/** The static abilities of the permanents on the battlefield (and of the emblems, CR 114.4) that let their controller cast spells for an alternative cost (`castOnceEachTurn`, CR 118.9). */
export function onceCastSources(state: GameState): readonly OnceCastSource[] {
  return indexOf(state).onceCasts;
}

/** The permission "You may cast artifact spells as though they had flash" of the permanents on the battlefield (D-139). */
export function flashPermissionSources(state: GameState): readonly FlashPermissionSource[] {
  return indexOf(state).flashes;
}

/** A static "has base power and toughness N/N" (layer 7b, D-139) with the timestamp of the permanent that has it. */
export interface StaticSet {
  readonly timestamp: number;
  readonly power: number | null;
  readonly toughness: number;
}

/** "Can't be blocked by Walls" (D-139): the blockers a filter names, relative to the controller of the permanent with the ability. */
export interface BlockLimit {
  readonly filter: ObjectFilter;
  readonly controller: GameObject['controller'];
  readonly source: GameObject['id'];
}

/** What the static abilities of the battlefield do to one permanent, and what is attached to it. */
export interface StaticEffects {
  /**
   * Keywords granted in layer 6 (CR 613.1f), in battlefield order, each with the timestamp of the
   * permanent whose static ability grants it (CR 613.7a), which orders it among the continuous
   * effects of layer 6.
   */
  readonly grants: readonly StaticGrant[];
  /** The sum of the "+N/+N" effects in layer 7c (CR 613.4c). */
  readonly power: number;
  readonly toughness: number;
  /** The "base power and toughness N/N" effects (layer 7b, CR 613.4b, D-139), in battlefield order. */
  readonly sets: readonly StaticSet[];
  /** The creatures this one can't be blocked by (CR 509.1b, D-139). */
  readonly blockLimits: readonly BlockLimit[];
  /** The creatures that must block it if able (`mustBeBlockedBy`, CR 509.1c): one requirement each. */
  readonly blockNeeds: readonly BlockLimit[];
  /** The attackers this creature can't block (`cantBlockCreatures`, CR 509.1a): the filters each name the attackers barred, read as blockers are declared. */
  readonly blockBars: readonly BlockLimit[];
  /**
   * The restrictions its static abilities, and those of the permanents that affect it, give it
   * (D-094; `derive` adds the ones continuous effects give). Read where the rule acts, not in a layer.
   */
  readonly restrictions: readonly Restriction[];
  /** The players that goad this permanent (issue 201, CR 701.15): the controllers of the permanents whose `goaded` static ability applies to it. */
  readonly goadedBy: readonly SeatId[];
  /**
   * The other permanents with a static ability that applies to this one now (CR 604.1, 611.3a), in the order they first applied: the lord that
   * gives it +1/+1, the permanent that gives it an ability or a restriction. For the view, which says where what a permanent has comes from.
   */
  readonly affectedBy: readonly ObjectId[];
  /** Permanents on the battlefield attached to this one. */
  readonly attachments: readonly ObjectId[];
  /** The permanent this one is attached to, when it is still on the battlefield. */
  readonly attachedTo: ObjectId | null;
}

const NONE: readonly ObjectId[] = [];

/**
 * What `staticEffectsOn` knows of the target before static abilities change its power and toughness:
 * `ptWith` gives the target's own power and toughness after its effects of resolved spells and its
 * counters, with the given sums of "+N/+N" static abilities added (layers 7a to 7c, CR 613.4).
 */
export interface StaticBase extends FilterSubject {
  /**
   * The keywords without parameters the target has after layer 6 with the given grants of static abilities applied (D-149): what
   * a static ability reads that grants a keyword to "creatures you control with flying" (CR 613.8a, 613.8b).
   */
  readonly keywordsWith: (grants: readonly StaticGrant[]) => readonly Keyword['kind'][];
  /** The land types of the landwalk abilities the target has after layer 6 with the given grants applied: what a subject that says "without islandwalk" reads. */
  readonly landwalksWith: (grants: readonly StaticGrant[]) => readonly string[];
  /** Whether the target has no abilities at all after layer 6 with the given grants of static abilities applied (CR 113.12): what a static ability for "creatures you control with no abilities" reads. */
  readonly noAbilitiesWith: (grants: readonly StaticGrant[]) => boolean;
  /**
   * The keywords without parameters another object has after layer 6 (D-149): what a "+N/+N for each other creature you control with
   * flying" counts (CR 613.4c reads layer 6, 613.8). Left out where no count names a keyword.
   */
  readonly keywordsOf?: (other: GameObject) => readonly Keyword['kind'][];
  /**
   * The abilities another permanent has after layer 6 (CR 613.1f): what "has all activated abilities of all lands on the battlefield" copies (Manascape Refractor). Left out where
   * no ability reads it.
   */
  readonly abilitiesOf?: (other: GameObject) => readonly Ability[];
  /**
   * Set while only layer 6 is wanted (`keywordsAfterLayer6`): the "+N/+N" static abilities (layer 7c) are not applied, which is what
   * keeps a count of keywords from reading itself.
   */
  readonly layer6Only?: boolean;
  /**
   * Set while the power of a source of a group goad is being read (`powerBeforeGoad`): the goad of a group that compares power with its source is not applied, which is
   * what keeps two such sources from reading each other (goad changes no power).
   */
  readonly skipPowerGoad?: boolean;
  /** The power of another object after layer 7, before the goad of a group that compares power with its source (CR 613.4); left out where no such goad is read. */
  readonly powerBeforeGoadOf?: (other: GameObject) => number | null;
  /**
   * `grants` are the layer 6 grants of static abilities found so far: with them the target's abilities are worked out, to know whether it still has a power and toughness
   * ability a resolved effect gave it (layer 7b, CR 604.3a, 613.4b).
   */
  readonly ptWith: (
    power: number,
    toughness: number,
    sets?: readonly StaticSet[],
    grants?: readonly StaticGrant[],
  ) => { readonly power: number | null; readonly toughness: number | null };
}

/** Whether a filter, or a member of its `anyOf`, reads what `test` looks for. */
function filterReads(f: ObjectFilter, test: (f: ObjectFilter) => boolean): boolean {
  return test(f) || (f.anyOf?.some((m) => filterReads(m, test)) ?? false);
}

/** Whether a static ability's subject compares power or toughness (D-111). */
function dependsOnPt(mod: Modifier): boolean {
  return (
    mod.subject.kind === 'filter' &&
    filterReads(
      mod.subject.filter,
      (f) => f.power !== undefined || f.toughness !== undefined || f.toughnessAbovePower === true,
    )
  );
}

/** Whether a static ability's subject compares power with its source (CR 701.15a, Baeloth Barrityl): only a `goaded` static ability may (the validator). */
function dependsOnSourcePower(mod: Modifier): boolean {
  return (
    mod.subject.kind === 'filter' &&
    filterReads(mod.subject.filter, (f) => f.powerLessThanSource === true)
  );
}

/** Whether a static ability's subject names a goaded creature (CR 701.15b): it applies after the abilities that goad (`afterGoad`). */
function dependsOnGoaded(mod: Modifier): boolean {
  return (
    mod.subject.kind === 'filter' && filterReads(mod.subject.filter, (f) => f.goaded !== undefined)
  );
}

/**
 * Whether a static ability's subject names a keyword the target has or lacks (D-149, "creatures you control with flying"): it depends
 * on the effects that give keywords (CR 613.8a), so it applies after the ones that do not.
 */
function dependsOnKeywords(mod: Modifier): boolean {
  return (
    mod.subject.kind === 'filter' &&
    filterReads(
      mod.subject.filter,
      (f) =>
        f.keywords !== undefined ||
        f.notKeywords !== undefined ||
        f.notLandwalks !== undefined ||
        f.noAbilities !== undefined,
    )
  );
}

/**
 * Whether a static ability's subject says "with no abilities" (CR 113.12, Ruxa): it depends on the effects that give abilities, so it is read like a keyword (`dependsOnKeywords`), against
 * whether the target has any ability after the grants applied so far. The validator lets only a "+N/+N" and a combat rule name it, so none of them changes what it reads.
 */
function dependsOnNoAbilities(mod: Modifier): boolean {
  return (
    mod.subject.kind === 'filter' &&
    filterReads(mod.subject.filter, (f) => f.noAbilities !== undefined)
  );
}

/**
 * Conditions are read many times while one state is looked at (once for each permanent derived, for each conditional
 * ability): the answers are kept for that state. A state is never changed in place, so they cannot go stale.
 */
const conditionAnswers = new WeakMap<object, Map<string, boolean>>();

function conditionHolds(
  state: GameState,
  condition: Condition,
  conditionKey: string,
  source: GameObject,
): boolean {
  let answers = conditionAnswers.get(state);
  if (answers === undefined) {
    answers = new Map();
    conditionAnswers.set(state, answers);
  }
  const key = `${source.id}#${conditionKey}`;
  const known = answers.get(key);
  if (known !== undefined) return known;
  const holds = staticConditionHolds(state, condition, source);
  answers.set(key, holds);
  return holds;
}

/** What the static abilities do to an object that is not a permanent: nothing but the keywords given to a card in a hand (`handGrantsOn`). */
function otherZoneEffects(grants: readonly StaticGrant[]): StaticEffects {
  return {
    grants,
    power: 0,
    toughness: 0,
    sets: [],
    blockLimits: [],
    blockNeeds: [],
    blockBars: [],
    restrictions: [],
    goadedBy: [],
    affectedBy: NONE,
    attachments: NONE,
    attachedTo: null,
  };
}

/**
 * The keywords the static abilities of the permanents on the battlefield give to `target`, a card in a hand (issue 104, `grantKeywordToHandCards`, CR 702.29a, 613.1f): "Each creature
 * card in your hand has cycling {1}{U}." The hand is the one of the permanent's controller, and `what` is read against the card as it is after layers 4 and 5 (`base`).
 */
function handGrantsOn(state: GameState, target: GameObject, base: StaticBase): StaticGrant[] {
  const grants: StaticGrant[] = [];
  for (const source of indexOf(state).handGrants) {
    if (target.owner !== controllerOf(state, source.object)) continue;
    if (
      source.condition !== undefined &&
      !conditionHolds(state, source.condition, source.conditionKey ?? '', source.object)
    ) {
      continue;
    }
    const filter: ObjectFilter = { ...source.what, zone: 'hand' };
    if (
      !matchesFilterWith(state, target, () => base, filter, subjectContextOf(state, source.object))
    ) {
      continue;
    }
    grants.push({
      ability: { kind: 'keyword', keyword: source.keyword },
      timestamp: source.object.timestamp,
    });
  }
  return grants;
}

/**
 * The Encore the static abilities of the permanents on the battlefield give to `target`, a card in a graveyard (`grantEncoreToGraveyardCards`, CR 702.141a, 613.1f): "Each Sliver
 * creature card in your graveyard has encore {X}, where X is its mana value." The graveyard is the one of the permanent's controller, `what` is read against the card as it is after
 * layers 4 and 5 (`base`), and the cost is the generic mana of its mana value (CR 202.3: an {X} in its mana cost counts as 0 away from the stack, which `base.manaValue` is).
 */
function graveyardGrantsOn(state: GameState, target: GameObject, base: StaticBase): StaticGrant[] {
  const sources = indexOf(state).encoreGrants;
  const grants: StaticGrant[] = [];
  // CR 702.84a, 611.2c (Ghost Ark): "each artifact creature card in your graveyard gains unearth {3} until end of turn": the cards the effect named as it resolved.
  for (const e of state.continuousEffects) {
    if (e.change.kind === 'grantUnearth' && e.objects.includes(target.id)) {
      grants.push({
        ability: { kind: 'keyword', keyword: { kind: 'unearth', cost: e.change.cost } },
        timestamp: e.timestamp,
      });
    }
  }
  if (sources.length === 0) return grants;
  for (const source of sources) {
    if (target.owner !== controllerOf(state, source.object)) continue;
    const filter: ObjectFilter = { ...source.what, zone: 'graveyard' };
    if (
      !matchesFilterWith(state, target, () => base, filter, subjectContextOf(state, source.object))
    ) {
      continue;
    }
    // CR 702.84a: Unearth with the cost the permanent states.
    if (source.unearth !== undefined) {
      grants.push({
        ability: { kind: 'keyword', keyword: { kind: 'unearth', cost: source.unearth } },
        timestamp: source.object.timestamp,
      });
      continue;
    }
    // "Its encore cost is equal to its mana cost" (Wire Surgeons, CR 702.141a, 118.9; Young Deathclaws, CR 702.97a: "The scavenge cost is equal to its mana cost"): the symbols of the card's mana cost, an {X} counting as 0 (CR 202.3); no mana cost, no Encore (CR 118.6).
    if (source.fromManaCost === true) {
      const symbols = (base.manaCost ?? []).filter((s) => s !== 'X');
      if (base.manaCost === undefined || base.manaCost === null || base.manaCost.length === 0) {
        continue;
      }
      grants.push({
        ability: {
          kind: 'keyword',
          keyword: {
            // CR 702.97a (Young Deathclaws), 702.141a (Wire Surgeons): the same cost, for the keyword the permanent gives.
            kind: source.scavenge === true ? 'scavenge' : 'encore',
            cost: [{ kind: 'mana', symbols: symbols.length === 0 ? ['0'] : symbols }],
          },
        },
        timestamp: source.object.timestamp,
      });
      continue;
    }
    const value = base.manaValue ?? 0;
    grants.push({
      ability: {
        kind: 'keyword',
        keyword: { kind: 'encore', cost: [{ kind: 'mana', symbols: [String(value)] }] },
      },
      timestamp: source.object.timestamp,
    });
  }
  return grants;
}

/**
 * The keywords the static abilities of the permanents on the battlefield give to `target`, a spell on the stack (issue 145, `grantKeywordToSpells`, CR 702.144a, 702.51a, 613.1f):
 * "Creature spells you cast have demonstrate." The spell is the one its controller cast, so `what` is read with the permanent's controller as "you" against the spell as it is after
 * layers 4 and 5 (`base`). A copy of a spell is not cast (CR 707.10) and an ability on the stack is no spell: neither gets a keyword, but a copy does get the keyword of a grant to the
 * spells "you control" (`controlled`). The object may be the card as it is cast
 * (`castAs`, no stack data yet), which is how the cost of a spell and the question whether it can be paid see a granted Convoke.
 */
function spellGrantsOn(state: GameState, target: GameObject, base: StaticBase): StaticGrant[] {
  const sources = indexOf(state).spellGrants;
  if (sources.length === 0) return [];
  if (target.stack !== null && target.stack.kind !== 'spell') return [];
  const grants: StaticGrant[] = [];
  for (const source of sources) {
    // CR 707.10: a copy of a spell is not cast, so only a grant to the spells "you control" reaches it (Samut, Tyrant of Naktamun).
    if (target.copyOf !== undefined && source.controlled !== true) continue;
    if (
      source.condition !== undefined &&
      !conditionHolds(state, source.condition, source.conditionKey ?? '', source.object)
    ) {
      continue;
    }
    const filter: ObjectFilter = { ...source.what, zone: 'stack' };
    // "You" is the permanent's controller, read against the controller of the spell.
    const context = subjectContextOf(state, source.object);
    // CR 202.3, 119.3 (Abaddon the Despoiler): "with mana value X or less, where X is the total amount of life your opponents have lost this turn", read as the spell is looked at.
    const limit = filter.manaValueAtMost;
    const limited: FilterContext =
      limit === undefined
        ? context
        : {
            ...context,
            manaValueLimit:
              typeof limit === 'number'
                ? limit
                : limit.kind === 'opponentsLifeLostThisTurn'
                  ? opponentsLifeLost(state, context.controller)
                  : 0,
          };
    if (!matchesFilterWith(state, target, () => base, filter, limited)) {
      continue;
    }
    let keyword: Keyword;
    if (source.keyword.kind === 'replicateAtManaCost') {
      // CR 702.56a, 118.9: a Replicate cost equal to the mana cost of the spell as it is on the stack. Nothing to pay for a spell with no mana cost; {X} is announced later than
      // the replicate count is asked (CR 601.2b), so a cost with {X} is not given one.
      const symbols = base.manaCost;
      if (symbols === undefined || symbols === null || symbols.length === 0) continue;
      if (symbols.includes('X')) continue;
      keyword = { kind: 'replicate', cost: [{ kind: 'mana', symbols: [...symbols] }] };
    } else {
      keyword = source.keyword;
    }
    grants.push({ ability: { kind: 'keyword', keyword }, timestamp: source.object.timestamp });
  }
  return grants;
}

/**
 * The static effects on `target`, whose characteristics after layers 4 and 5 are `base`. Only a permanent
 * on the battlefield is affected (CR 611.3b: a static ability of a permanent works there); for any
 * other object the result is empty, but for the keywords a permanent gives to the cards of its controller's hand
 * (issue 104, CR 702.29a).
 */
export function staticEffectsOn(
  state: GameState,
  target: GameObject,
  base: StaticBase,
): StaticEffects {
  if (target.zone === 'hand') return otherZoneEffects(handGrantsOn(state, target, base));
  if (target.zone === 'stack') return otherZoneEffects(spellGrantsOn(state, target, base));
  if (target.zone === 'graveyard') return otherZoneEffects(graveyardGrantsOn(state, target, base));
  if (target.zone !== 'battlefield') return otherZoneEffects([]);
  const index = indexOf(state);
  const grants: StaticGrant[] = [];
  let power = 0;
  let toughness = 0;
  const restrictions: Restriction[] = [];
  const goadedBy: SeatId[] = [];
  const affectedBy: ObjectId[] = [];
  const sets: StaticSet[] = [];
  const blockLimits: BlockLimit[] = [];
  const blockNeeds: BlockLimit[] = [];
  const blockBars: BlockLimit[] = [];
  const apply = (source: ModifierSource, mod: Modifier, view: FilterSubject): boolean => {
    if (mod.animate !== undefined) {
      // CR 613.6: the same set of objects as in layer 4, which the type line of the target settled (asked first, so the answer is there).
      typeViewOf(state, target);
      if (!animateAppliesTo(state, source.object.id, target.id, mod.animate)) return false;
    } else if (!subjectAffects(state, source.object, mod.subject, target, view, source.context))
      return false;
    // D-133: "as long as ...": the permanent's condition, read as the effects are looked at (CR 611.3a, 613.8).
    if (
      mod.animate === undefined &&
      mod.condition !== undefined &&
      !conditionHolds(state, mod.condition, mod.conditionKey ?? '', source.object)
    ) {
      return false;
    }
    if (source.object.id !== target.id && !affectedBy.includes(source.object.id))
      affectedBy.push(source.object.id);
    if (mod.kind === 'grantKeyword') {
      let keyword: Keyword = mod.keyword;
      if (keyword.kind === 'protection' && keyword.from === 'colorsNotInCommanderIdentity') {
        // CR 903.4, 903.4f (D-259): "your" is the controller of the ability that gives it; no commander, or a commander of every color: nothing to give.
        const colors = colorsNotInCommanderIdentity(state, controllerOf(state, source.object));
        if (colors.length === 0) return true;
        keyword = { kind: 'protection', from: 'color', colors };
      } else if (keyword.kind === 'protection' && keyword.from === 'chosenColor') {
        // CR 702.16a, 607.2d (D-652): "the chosen color" is the choice of the permanent that gives the keyword; it chose none: nothing to give.
        const chosen = source.object.chosen?.color;
        if (chosen === undefined) return true;
        keyword = {
          kind: 'protection',
          from: 'color',
          colors: [chosen],
          ...(keyword.exceptSource === true ? { exceptSource: source.object.id } : {}),
          // Benevolent Blessing (CR 613.7e): "already attached" is attached since no later than the timestamp of the permanent that gives the keyword.
          ...(keyword.keepsAttachedYouControl === true
            ? {
                keepsAttached: {
                  controller: controllerOf(state, source.object),
                  before: source.object.timestamp,
                },
              }
            : {}),
        };
      } else if (keyword.kind === 'protection' && keyword.from === 'chosenPlayer') {
        // CR 702.16k, 607.2d (True-Name Nemesis): the player the permanent that gives the keyword chose as it entered; none chosen: nothing to give.
        const chosen = source.object.chosen?.player;
        if (chosen === undefined) return true;
        keyword = { kind: 'protection', from: 'player', player: chosen };
      } else if (keyword.kind === 'protection' && keyword.from === 'chosenCreatureType') {
        // CR 702.16a, 205.3m, 607.2d (Riders of Gavony): "the chosen type" is the choice of the permanent that gives the keyword; it chose none: nothing to give.
        const chosen = source.object.chosen?.creatureType;
        if (chosen === undefined) return true;
        keyword = { kind: 'protection', from: 'subtype', subtypes: [chosen] };
      } else if (
        keyword.kind === 'protection' &&
        keyword.from === 'color' &&
        keyword.exceptSource === true
      ) {
        // CR 702.16d (Black Ward): "This effect doesn't remove this Aura": the exception is the permanent that gives the keyword.
        keyword = { ...keyword, exceptSource: source.object.id };
      } else if (keyword.kind === 'protection' && keyword.from === 'chosenCardType') {
        // CR 702.16a, 607.2d (D-376): "the chosen card type" is the choice of the permanent that gives the keyword; it chose none: nothing to give.
        const chosen = source.object.chosen?.cardType;
        if (chosen === undefined) return true;
        keyword = { kind: 'protection', from: 'cardType', types: [chosen] };
      }
      grants.push({
        ability: { kind: 'keyword', keyword },
        timestamp: source.object.timestamp,
      });
    } else if (mod.kind === 'loseKeyword') {
      // CR 613.1f (Colossus Hammer): "Equipped creature loses flying", layer 6, with the Equipment's timestamp.
      grants.push({
        ability: null,
        loses: mod.keyword.kind,
        ...(mod.cantHave === true ? { cantHave: true as const } : {}),
        timestamp: source.object.timestamp,
      });
    } else if (mod.kind === 'loseAllAbilities') {
      // CR 613.1f (D-145): "Enchanted creature loses all abilities", layer 6, with the Aura's timestamp.
      grants.push({ ability: null, timestamp: source.object.timestamp });
    } else if (mod.kind === 'grantAbility') {
      // D-099: a mana ability given to the subject, in layer 6 like a keyword.
      // CR 113.6 (`granter`): the instance this permanent gets names the permanent that gives it.
      grants.push({
        ability: boundToGranter(mod.ability, source.object.id),
        timestamp: source.object.timestamp,
      });
    } else if (mod.kind === 'restriction') {
      // CR 613.11: a rules-modifying effect, read where the rule acts (no layer, no timestamp).
      // CR 509.1a: each source of "can block an additional creature" adds one, so it is listed once for each.
      if (
        mod.restriction === 'canBlockAdditionalCreature' ||
        !restrictions.includes(mod.restriction)
      )
        restrictions.push(mod.restriction);
    } else if (mod.kind === 'goaded') {
      // CR 701.15a (issue 201): goaded by the controller of the permanent with the ability: it attacks each combat if able and attacks a player other than them if able.
      if (!restrictions.includes('attacksEachCombat')) restrictions.push('attacksEachCombat');
      const goader = controllerOf(state, source.object);
      if (!goadedBy.includes(goader)) goadedBy.push(goader);
    } else if (mod.kind === 'setPt') {
      // CR 613.4b (D-139): "base power and toughness 5/3", layer 7b, with the permanent's timestamp.
      // CR 613.4b, 202.3 (Starfield of Nyx): "base power and base toughness each equal to its mana value": the mana value of the permanent it applies to.
      // CR 613.4b, 611.3a (Porcelain Gallery): or the one amount both are equal to, as the board is now.
      const equalTo = mod.kind === 'setPt' && 'equalTo' in mod ? mod.equalTo : undefined;
      const value =
        mod.animate?.baseFromManaValue === true
          ? (typeViewOf(state, target).manaValue ?? 0)
          : equalTo === undefined
            ? null
            : staticAmountOf(state, equalTo, source.object, target, base.keywordsOf);
      sets.push({
        timestamp: source.object.timestamp,
        power: value ?? mod.power,
        toughness: value ?? mod.toughness,
      });
    } else if (mod.kind === 'mustBeBlockedBy') {
      // CR 509.1c (Ace's Baseball Bat): read where blockers are declared, not in a layer.
      blockNeeds.push({
        filter: mod.blockers,
        controller: controllerOf(state, source.object),
        source: source.object.id,
      });
    } else if (mod.kind === 'cantBlockCreatures') {
      // CR 509.1a, 613.11: the attackers it can't block, read where blockers are declared, not in a layer.
      blockBars.push({
        filter: mod.attackers,
        controller: controllerOf(state, source.object),
        source: source.object.id,
      });
    } else if (mod.kind === 'cantBeBlockedBy') {
      // CR 509.1b (D-139): read where blockers are declared, not in a layer.
      blockLimits.push({
        filter: mod.blockers,
        controller: controllerOf(state, source.object),
        source: source.object.id,
      });
    } else if (mod.kind === 'grantActivatedAbilitiesOfTopCard') {
      // CR 613.1f, 401.5 (issue 144): the activated and mana abilities of the top card of the controller's library, while it matches the filter, given in layer 6 with the
      // permanent's timestamp (read from the card as printed: it is in a library, so no layer but a copy effect changes it).
      const card = topCardOf(state, source.object, mod.card);
      if (card !== null) {
        for (const ability of printedAbilities(state, card)) {
          if (ability.kind === 'activated' || ability.kind === 'mana') {
            grants.push({ ability, timestamp: source.object.timestamp });
          }
        }
      }
    } else if (mod.kind === 'grantActivatedAbilitiesOfLinkedExile') {
      // CR 613.1f, 607.2a (issue 102): the activated and mana abilities of each card the permanent exiled with its linked ability that the filter names, given in layer 6 with the
      // permanent's timestamp (read from the cards as printed: in exile no layer but a copy effect changes them).
      // Trazyn the Infinite (CR 613.1f, 404.1): "has all activated abilities of all artifact cards in your graveyard", the cards of the controller's graveyard instead of the linked exile.
      if (mod.onBattlefield === true) {
        // CR 613.1f, 305.6 (Manascape Refractor): "all activated abilities of all lands on the battlefield": the activated and mana abilities each of those permanents has after layer 6 (an
        // intrinsic mana ability of a basic land type included), given in layer 6 with the permanent's timestamp. Triggered abilities are not given (ruling 2020-04-17).
        // Marvin (CR 201.2): "that don't have the same name as this creature".
        const ownName = mod.differentName === true ? typeViewOf(state, source.object).name : '';
        for (const permanent of battlefieldPermanentsOf(state, source.object, mod.from, (p) =>
          typeViewOf(state, p),
        )) {
          if (
            ownName !== undefined &&
            ownName !== '' &&
            typeViewOf(state, permanent).name === ownName
          ) {
            continue;
          }
          for (const ability of base.abilitiesOf?.(permanent) ?? []) {
            if (ability.kind === 'activated' || ability.kind === 'mana') {
              grants.push({
                ability: mod.spendAnyColor === true ? payableWithAnyColor(ability) : ability,
                timestamp: source.object.timestamp,
              });
            }
          }
        }
        return true;
      }
      const cards =
        mod.yourGraveyard === true || mod.allGraveyards === true
          ? graveyardCardsOf(state, source.object, mod.from, mod.allGraveyards === true)
          : mod.withCounter !== undefined
            ? exiledWithCounterCardsOf(
                state,
                source.object,
                mod.withCounter,
                mod.from,
                mod.youOwn === true,
              )
            : linkedCardsOf(state, source.object, mod.from);
      for (const card of cards) {
        // CR 305.6: a basic land type is the ability "{T}: Add {C}", which the card has too.
        const printed = copiableValues(state, card).characteristics;
        // CR 602.1, 702: a keyword that is an activated ability (equip, crew) is one of them.
        const abilities = [
          ...expandKeywords(printedAbilities(state, card)),
          ...intrinsicManaAbilities(printed.types, printed.subtypes),
        ];
        for (const ability of abilities) {
          if (
            ability.kind !== 'activated' &&
            ability.kind !== 'mana' &&
            !(mod.triggered === true && ability.kind === 'triggered')
          ) {
            continue;
          }
          grants.push({
            ability:
              mod.oncePerTurnEach === true && ability.kind !== 'triggered'
                ? onceEachTurn(ability, card.id)
                : ability,
            timestamp: source.object.timestamp,
          });
        }
      }
    } else if (mod.kind === 'grantKeywordsOfCards') {
      // CR 613.1f, 404.1, 702.66a, 607.2a (Cairn Wanderer, Soulflayer): each keyword of the listed kinds that a card the filter names has as printed, given in layer 6 with the permanent's
      // timestamp; the cards are those of every graveyard, or those exiled with the permanent's Delve. Only the keyword abilities the card prints count (a creature card whose own static
      // ability gives it the keyword has none, ruling 2014-11-24), and the abilities other effects gave the cards are not read (no loop). A landwalk or protection is taken as it is
      // (swampwalk, protection from red): CR 702.14e, 702.16 say different variants are different abilities, and one variant found on several cards is one instance.
      // CR 122.1 (Rayami, First of the Fallen): or every card in exile, whoever owns it, with a counter of that kind on it.
      const cards =
        mod.cards === 'delved'
          ? delvedCardsOf(state, source.object, mod.from)
          : mod.cards === 'exiledWithCounter'
            ? exiledWithCounterCardsOf(state, source.object, mod.counter ?? '', mod.from)
            : graveyardCardsOf(state, source.object, mod.from, true);
      const given = new Set<string>();
      for (const card of cards) {
        for (const ability of printedAbilities(state, card)) {
          if (ability.kind !== 'keyword' || !mod.keywords.includes(ability.keyword.kind)) continue;
          if (isPersonalKeyword(ability.keyword)) continue;
          const key = JSON.stringify(ability.keyword);
          if (given.has(key)) continue;
          given.add(key);
          grants.push({
            ability: { kind: 'keyword', keyword: ability.keyword },
            timestamp: source.object.timestamp,
          });
        }
      }
    } else if (mod.kind === 'takeFromLinkedExile') {
      // CR 607.2a, 613.4b (D-139): the power and toughness of the last card exiled with it that the filter names (its types are
      // layer 4: `derive-group-types.ts`), a characteristic-defining '*' read as that card has it in exile.
      const card = linkedCardOf(state, source.object, mod.from);
      if (card !== null) {
        const printed = printedAbilities(state, card);
        const defined = characteristicPtOf(state, card, printed);
        const c = copiableValues(state, card).characteristics;
        const number = (value: number | '*' | null, own: number | null | undefined) =>
          value === '*' ? (own ?? 0) : (value ?? 0);
        sets.push({
          timestamp: source.object.timestamp,
          power: number(c.power, defined?.power),
          toughness: number(c.toughness, defined?.toughness),
        });
      }
    } else if (base.layer6Only === true) {
      // D-149: only layer 6 is wanted: no layer 7c effect is applied (see `StaticBase.layer6Only`).
      return true;
    } else {
      // CR 613.4c: sublayer 7c holds only additions, which commute, so the timestamp order that
      // CR 613.7 gives (an Aura's or Equipment's own timestamp) does not change the sum. A counted amount
      // is worked out now, from the board as it is (CR 611.3a, D-115).
      power += staticAmountOf(state, mod.power, source.object, target, base.keywordsOf);
      toughness += staticAmountOf(state, mod.toughness, source.object, target, base.keywordsOf);
    }
    return true;
  };
  // D-111, CR 613.8a: an effect whose subject compares power or toughness depends on the effects that
  // change them, so it applies after the ones that do not; among themselves they go in battlefield order
  // (timestamp order, CR 613.8b), each reading the target's power with what the ones before it added.
  // D-149 (CR 613.8a): the same for a subject that names a keyword ("creatures you control with flying"): it reads the keywords the
  // target has with what the effects before it granted. Effects that depend on one another are not put in dependency order: the
  // ones that did not apply are looked at again after the others, until none more applies, so a grant of flying that comes later on
  // the battlefield still reaches an effect that reads flying (a loop of dependencies, CR 613.8b, is not told apart; docs/ROADMAP.md).
  for (const { source, mod } of entriesFor(index.immediate, target.id)) apply(source, mod, base);
  let waiting = entriesFor(index.deferred, target.id);
  for (let progress = true; progress && waiting.length > 0; ) {
    const unapplied: ModifierEntry[] = [];
    for (const entry of waiting) {
      const { source, mod, pt, keywords, noAbilities } = entry;
      const applied = apply(source, mod, {
        ...base,
        ...(pt ? base.ptWith(power, toughness, sets, grants) : {}),
        ...(keywords
          ? { keywords: base.keywordsWith(grants), landwalks: base.landwalksWith(grants) }
          : {}),
        ...(noAbilities ? { noAbilities: base.noAbilitiesWith(grants) } : {}),
      });
      if (!applied) unapplied.push(entry);
    }
    progress = unapplied.length < waiting.length;
    waiting = unapplied;
  }
  // D-149 (CR 613.1f, 613.4c): a "+N/+N" whose subject names a keyword applies once layer 6 is done: it reads the keywords the target
  // has then, whatever the order on the battlefield. Layer 7c effects commute (CR 613.4c), so the order among them does not matter.
  if (base.layer6Only !== true) {
    const keywordsNow = base.keywordsWith(grants);
    const landwalksNow = base.landwalksWith(grants);
    for (const { source, mod, pt, noAbilities } of entriesFor(index.late, target.id)) {
      apply(source, mod, {
        ...base,
        ...(pt ? base.ptWith(power, toughness, sets, grants) : {}),
        keywords: keywordsNow,
        landwalks: landwalksNow,
        ...(noAbilities ? { noAbilities: base.noAbilitiesWith(grants) } : {}),
      });
    }
  }
  // CR 701.15a (Baeloth Barrityl): "creatures ... with power less than ~'s power are goaded": the target's power as layer 7 leaves it, against the power of the source read
  // without any such goad (goad changes no power, so two sources cannot loop). Applied before the restrictions that read who is goaded.
  if (base.layer6Only !== true && base.skipPowerGoad !== true) {
    for (const { source, mod } of entriesFor(index.powerGoad, target.id)) {
      const sourcePower = base.powerBeforeGoadOf?.(source.object) ?? null;
      apply({ ...source, context: { ...source.context, sourcePower } }, mod, {
        ...base,
        ...base.ptWith(power, toughness, sets, grants),
      });
    }
  }
  // CR 701.15b: "goaded creatures ... can't block" reads whether the target is goaded now: by a goad effect, or by a static ability that goads (applied above).
  if (base.layer6Only !== true) {
    const goaded =
      goadedBy.length > 0 ||
      state.continuousEffects.some(
        (e) => e.change.kind === 'goaded' && e.objects.includes(target.id),
      );
    for (const { source, mod } of entriesFor(index.afterGoad, target.id)) {
      apply(source, mod, { ...base, goaded });
    }
  }
  // Layer 7c (CR 613.4c): counters on an Equipment that give its creature a bonus (hone). The effect comes from the counter, not an ability, so it
  // works whatever the Equipment's abilities, and only while the Equipment is attached to the target.
  if (base.layer6Only !== true) {
    for (const id of index.attachments.get(target.id) ?? NONE) {
      const attached = state.objects[id];
      if (attached === undefined || attached.zone !== 'battlefield') continue;
      if (!copiableValues(state, attached).characteristics.subtypes.includes('Equipment')) continue;
      const bonus = equipmentCounterPtBonus(attached.counters);
      power += bonus.power;
      toughness += bonus.toughness;
    }
  }
  const host = target.attachedTo === null ? undefined : state.objects[target.attachedTo];
  return {
    grants,
    power,
    toughness,
    sets,
    blockLimits,
    blockNeeds,
    blockBars,
    restrictions,
    goadedBy,
    affectedBy,
    attachments: index.attachments.get(target.id) ?? NONE,
    attachedTo: host?.zone === 'battlefield' ? host.id : null,
  };
}
