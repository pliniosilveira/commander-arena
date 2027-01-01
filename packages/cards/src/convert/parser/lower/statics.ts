/**
 * Static abilities (CR 604): "You have no maximum hand size." and the statements that say what a
 * permanent or a group of permanents gets and has. One IR statement has one subject and several
 * effects; each effect is one engine `static` ability, in text order, as the engine's fixtures
 * write them ("gets +1/+1 and has vigilance" is a `modifyPt` and a `grantKeyword`).
 */
import {
  type Ability,
  BASIC_LAND_TYPES,
  CARD_TYPES,
  type CardType,
  type Color,
  type Condition,
  type ObjectFilter,
  type StaticEffect,
  type StaticSubject,
  SUPERTYPES,
  type Subtype,
  type Supertype,
} from '@commander-arena/engine';
import type { IrAbility, IrCondition, IrNoun, IrStaticEffect, IrStaticPart } from '../ir/types';
import { kindsOfFamilies } from '../rules/keyword/same-is-true';
import {
  AFFLICT_WORD,
  ANNIHILATOR_WORD,
  BLOODTHIRST_WORD,
  FABRICATE_WORD,
  FIREBENDING_WORD,
  grantedKeyword,
  landwalkOf,
  MOBILIZE_WORD,
  WARD_WORD,
} from '../rules/keyword/vocabulary';
import { CREATURE_TYPES } from '../rules/noun/creature-types';
import { lowerGrantedMana } from './activated';
import {
  isKeepsCounters,
  isKeepsDamage,
  lowerKeepsCounters,
  lowerKeepsDamage,
} from './adamantoise';
import { lowerAmount, lowerDefinedPt, lowerStaticAmount, lowerStaticPtStep } from './amounts';
import { isAngelStatic, lowerAngelStatic } from './angels';
import { isAnimateStatic, lowerAnimateStatic } from './animate';
import { attachedTaxNeeds, isAttachedTax, lowerAttachedTax } from './attached-taxes';
import { withoutZone } from './attachments';
import { lowerGrantedNoMaximumHandSize, lowerGrantedPrevention } from './bard-misc';
import {
  isBlitzCostReductionStatic,
  isSpellBlitzStatic,
  lowerBlitzCostReductionStatic,
  lowerSpellBlitzStatic,
} from './blitz-grant';
import {
  isCommanderCostReductionStatic,
  lowerCommanderCostReductionStatic,
} from './commander-cost';
import { lowerCondition } from './conditions';
import { lowerCost } from './costs';
import { bindAttachedIt, lowerAbilityCostReduction } from './danitha-g3';
import { isDiscardToLibraryTop, lowerDiscardToLibraryTop } from './discard-to-library-top';
import { isDragonStatic, lowerDragonStatic } from './dragons';
import { isEquipmentKitStatic, lowerEquipmentKitStatic } from './equipment-kit';
import { isHandCyclingStatic, lowerHandCyclingStatic } from './eternal-might';
import { type FeatureRef, missingFeatures } from './features';
import { lowerGraveyardAbilityCostReduction } from './gisa-g4';
import { lowerGrantedGroupStatics, lowerGrantedOwnCountStatic } from './granted-group-static';
import {
  isAttachedUntargetable,
  isGraveyardUntargetable,
  isHexproofWardStripper,
  isSourceUntargetable,
  isTypedActivationLock,
  lowerAttachedUntargetable,
  lowerGraveyardUntargetable,
  lowerHexproofWardStripper,
  lowerSourceUntargetable,
  lowerTypedActivationLock,
} from './graveyard-untargetable';
import { isGraveyardPlayStatic, lowerGraveyardPlayStatic } from './hofri';
import { isEnterAsCopyOfEnchanted, lowerEnterAsCopyOfEnchanted } from './infinite-reflection';
import { isGraveyardFlashbackStatic, lowerGraveyardFlashbackStatic } from './jeskai-flashback';
import { isKorvoldStatic, lowerKorvoldStatic } from './korvold';
import {
  isManaCostKeywordGrantStatic,
  lowerManaCostKeywordGrantStatic,
} from './mana-cost-keyword-grant';
import { colorLetter, lowerFilter } from './nouns';
import { lowerPayLifeForColoredMana } from './pay-life-for-mana';
import { lowerPermanentAbilityCostReduction } from './permanent-ability-cost';
import { isPlayRule, lowerPlayRule, PLAY_RULE_NEEDS, playRuleNeeds } from './play-rules';
import { lowerQuotedGrantedAbilities } from './quoted-ability';
import {
  isAbilityCostIncrease,
  isCostIncrease,
  lowerAbilityCostIncrease,
  lowerCostIncrease,
  lowerDuringYourTurnTax,
  lowerGrantedCostIncrease,
} from './skybonder';
import {
  isSliverLordStatic,
  lowerSliverLordStatic,
  SLIVER_LORD_NEEDS,
  sliverLordNeeds,
} from './sliver-lords';
import {
  isSpellEvokeStatic,
  isSpellKeywordStatic,
  isSpellOffspringStatic,
  isSpellReplicateStatic,
  lowerSpellEvokeStatic,
  lowerSpellKeywordStatic,
  lowerSpellOffspringStatic,
} from './spell-keyword-grant';
import type { LowerContext, LowerFailure, LowerResult } from './types';

type At = { readonly span: { start: number; end: number }; readonly rule: string };
type Static = Extract<IrAbility, { kind: 'static' }>;

function failure(node: At, needs: readonly FeatureRef[] = []): LowerFailure {
  return { ok: false, needs, at: node.span, rule: node.rule };
}

/**
 * The subject of an "enchanted" or "equipped" statement: the permanent the source is attached to.
 * "Enchanted" needs an Aura and "equipped" an Equipment (CR 303.4b, 301.5a); on any other face
 * nothing is attached to anything, so the statement is not lowered (the engine's `validateCard`
 * would refuse it too).
 */
/** "For each unity counter on ~" / "for each counter on ~" (CR 122.1): the counters of the kind on the permanent with the ability, every kind when the text names none. */
function countersOnSource(counter: string | undefined): {
  readonly kind: 'countersOnSource';
  readonly counter?: string;
} {
  return counter === undefined
    ? { kind: 'countersOnSource' }
    : { kind: 'countersOnSource', counter };
}

function attachedSubject(noun: IrNoun, ctx: LowerContext): LowerResult<StaticSubject> {
  const needed = noun.det === 'enchanted' ? 'Aura' : 'Equipment';
  if (!ctx.faceSubtypes.includes(needed)) return failure(noun);
  // The word after "enchanted" or "equipped" is the type the host must have (CR 303.4m, 301.5a):
  // an `Enchant permanent` Aura that says "Enchanted creature" gives nothing to a land.
  const types = noun.filter.types ?? [];
  const supertypes = noun.filter.supertypes ?? [];
  // "Enchanted Forest" (Harold and Bob, First Numens; CR 303.4m, 205.3i): the host must have that basic land type, and be a land.
  const subtypes = noun.filter.subtypes ?? [];
  const known =
    types.every((t) => (CARD_TYPES as readonly string[]).includes(t)) &&
    supertypes.every((t) => (SUPERTYPES as readonly string[]).includes(t)) &&
    subtypes.every((t) => Object.hasOwn(BASIC_LAND_TYPES, t));
  if (!known) return failure(noun);
  const value: StaticSubject = {
    kind: 'attached',
    ...(types.length > 0 ? { types: types as CardType[] } : {}),
    ...(supertypes.length > 0 ? { supertypes: supertypes as Supertype[] } : {}),
    ...(subtypes.length > 0 ? { subtypes: subtypes as Subtype[] } : {}),
  };
  return { ok: true, value, rule: noun.rule };
}

/** Whether the filter, or one of its `anyOf` members, says "with flying", "without flying" or "with no abilities" (a layer 6 quality, CR 613.8). */
function namesKeyword(filter: ObjectFilter): boolean {
  return (
    filter.keywords !== undefined ||
    filter.notKeywords !== undefined ||
    filter.notLandwalks !== undefined ||
    filter.noAbilities !== undefined ||
    (filter.anyOf?.some(namesKeyword) ?? false)
  );
}

/** Whether the filter, or one of its `anyOf` members, says "with no abilities" (Ruxa, Patient Professor, CR 113.12). */
function namesNoAbilities(filter: ObjectFilter): boolean {
  return filter.noAbilities !== undefined || (filter.anyOf?.some(namesNoAbilities) ?? false);
}

/** Whether a condition reads a keyword or a power or toughness, which a static ability's condition may not (CR 613.8). */
function conditionNamesLayerValue(condition: Condition): boolean {
  switch (condition.kind) {
    case 'controlsAtLeast':
    case 'thisMatches':
      return namesKeyword(condition.filter) || comparesPowerOrToughness(condition.filter);
    case 'and':
    case 'or':
      return condition.terms.some(conditionNamesLayerValue);
    case 'not':
      return conditionNamesLayerValue(condition.term);
    default:
      return false;
  }
}

/**
 * A group of permanents: the filter without a zone, and "other" on the subject, as the fixtures. With `keywords` (stage P33, D-150) the
 * filter may name a keyword ("Other creatures you control with flying have indestructible."): only a keyword grant or a "+N/+N" may,
 * which the engine reads after the effects that do not read keywords (a keyword grant again until none more applies, a "+N/+N" once
 * layer 6 is done, CR 613.8).
 */
function groupSubject(noun: IrNoun, keywords = false): LowerResult<StaticSubject> {
  const filter = lowerFilter({ ...noun, other: false, filter: withoutZone(noun.filter) });
  if (!filter.ok) return filter;
  // D-133, CR 613.8: a keyword in the subject of a static ability would depend on the layer it applies in (layer 6).
  if (namesKeyword(filter.value) && !keywords) return failure(noun);
  return {
    ok: true,
    value: { kind: 'filter', filter: filter.value, ...(noun.other ? { other: true } : {}) },
    rule: noun.rule,
  };
}

function subjectOf(noun: IrNoun, ctx: LowerContext, keywords = false): LowerResult<StaticSubject> {
  // The cards outside the battlefield that the noun also names are given types by `lowerGroupAndCardsOffBattlefield` alone; any other reading would drop them.
  if (noun.alsoCardsYouOwnOffBattlefield === true) return failure(noun);
  // The permanent spells that the noun also names are given types by `lowerPermanentsAndPermanentSpells` alone.
  if (noun.alsoPermanentSpellsYouControl === true) return failure(noun);
  // `~` is the ability's own permanent, or the spell for "This spell can't be countered".
  if (noun.det === 'self') return { ok: true, value: { kind: 'this' }, rule: noun.rule };
  if (noun.det === 'enchanted' || noun.det === 'equipped') return attachedSubject(noun, ctx);
  if (noun.det === 'each') return groupSubject(noun, keywords);
  // "~ and enchanted creature" (a bestow card, CR 702.103): the permanent itself and its host, for a "+N/+N", a keyword or a restriction only (`validateCard`).
  if (noun.det === 'selfAndEnchanted') {
    const host = attachedSubject({ ...noun, det: 'enchanted' }, ctx);
    return host.ok && host.value.kind === 'attached'
      ? { ...host, value: { ...host.value, andThis: true } }
      : host;
  }
  // "~ and land creatures you control" (CR 611.3a): the group of the filter, and this permanent whether or not it matches.
  if (noun.det === 'selfAndGroup') {
    const group = groupSubject({ ...noun, det: 'each' }, keywords);
    return group.ok && group.value.kind === 'filter'
      ? { ...group, value: { ...group.value, andThis: true } }
      : group;
  }
  // "Each of those creatures" of a soulbond card (D-286, CR 702.95b): this permanent and the creature it is paired with.
  if (noun.det === 'pair') return { ok: true, value: { kind: 'pair' }, rule: noun.rule };
  return failure(noun);
}

/** Lands told by card types and supertypes only, which is what the engine's static that sets basic land types takes. */
function isLandGroup(filter: ObjectFilter): boolean {
  return (
    filter.types?.includes('land') === true &&
    Object.keys(filter).every((k) => ['types', 'supertypes', 'notSupertypes'].includes(k))
  );
}

/**
 * The host of an Aura or Equipment as the layers of D-145 name it: the permanent it is attached to, with no host type (the Aura's own
 * Enchant ability limits what it can be attached to, CR 303.4m), which the engine's `loseAllAbilities`, `setColors` and `setTypes` take.
 */
function plainAttached(subject: StaticSubject): StaticSubject {
  return subject.kind === 'attached' ? { kind: 'attached' } : subject;
}

/**
 * `has "Whenever ~ attacks, it deals 7 damage to target creature defending player controls."` (stage P34, D-152, CR 613.1f, 603.2): an
 * activated or a triggered ability the permanent itself has. In the text of an ability that is granted `~` is the permanent that has it, which
 * is the one the static ability is on when the subject is `~`. Any other subject (an attached permanent, a group) is read and not run.
 */
function lowerGrantedAbility(
  quoted: Extract<IrStaticEffect, { kind: 'grantAbility' }>['ability'],
  subject: StaticSubject,
  at: At,
  ctx: LowerContext,
): LowerResult<Extract<Ability, { kind: 'activated' | 'triggered' }>> {
  const many = lowerGrantedAbilities(quoted, subject, at, ctx);
  if (!many.ok) return many;
  const [only, ...more] = many.value;
  return only === undefined || more.length > 0
    ? failure(at)
    : { ok: true, value: only, rule: many.rule };
}

/**
 * The abilities a quoted ability grants: one, or one for each event of a trigger that two events cause (CR 603.2c). The subjects it may be given to are those of
 * `lowerGrantedAbility`.
 */
function lowerGrantedAbilities(
  quoted: Extract<IrStaticEffect, { kind: 'grantAbility' }>['ability'],
  subject: StaticSubject,
  at: At,
  ctx: LowerContext,
): LowerResult<readonly Extract<Ability, { kind: 'activated' | 'triggered' }>[]> {
  const inner = quoted.ability;
  // A refusal points at the statement that grants, as it did when the quoted text was only text.
  if (inner.kind !== 'activated' && inner.kind !== 'triggered') return failure(at);
  // The permanent itself, or (stage P36, D-178) a group of permanents (the engine's `grantAbility` gives the ability to each permanent the subject
  // names, which has it as its own); an untyped attached subject with such an ability is read and not run. `~` is the permanent that has the ability, which
  // is not the card for a group, so a card that names itself inside a quotation is not read for one.
  // Stage P49 (D-206): the equipped or enchanted permanent too, for a triggered ability ("Equipped creature has \"Whenever this creature attacks, you gain 1 life.\"": `~` in the quotation is
  // the creature that has the ability, the same as for a group).
  // D-286 (CR 702.95b): the pair, for a triggered or activated ability ("each of those creatures has a quoted ability", Deadeye Navigator): `~` in the quotation is the creature that has it.
  // D-603: a typed attached permanent can receive an activated ability; Underworld Connections grants one to an enchanted land.
  // Issue 160 (D-628): and an enchanted creature ("Enchanted creature has \"{T}: Create a 1/1 green Elf Warrior creature token.\"": the creature that has the ability).
  // In Too Deep (CR 613.1d, 613.1f): an untyped attached permanent that the same statement made a permanent of certain card types (`ctx.attachedBecomes`) too.
  const attachedLandActivated =
    subject.kind === 'attached' &&
    (subject.types?.includes('land') === true ||
      subject.types?.includes('creature') === true ||
      subject.types?.includes('planeswalker') === true ||
      (ctx.attachedBecomes !== undefined && ctx.attachedBecomes.length > 0)) &&
    inner.kind === 'activated';
  // Bigger on the Inside (CR 613.1f): "Enchanted permanent has ..." of an ability that says nothing about the permanent that has it (mana for a target player and the next spell
  // they cast), so its types do not matter.
  const attachedAnyActivated =
    subject.kind === 'attached' &&
    subject.types === undefined &&
    inner.kind === 'activated' &&
    inner.body.sentences.every((s) =>
      s.clauses.every(
        (c) => c.verb === 'addAnyOneColorToPlayer' || c.verb === 'theirNextSpellCascade',
      ),
    );
  if (
    subject.kind !== 'this' &&
    ((subject.kind !== 'filter' &&
      !(
        // D-641 (CR 113.6g, 602.2, 613.1f): an activated ability for a creature an Aura or Equipment is attached to is read since D-628 (`attachedLandActivated`, which takes the
        // creature or land the subject names): the creature has it as its own, so its controller activates it (`scenario-xx-granted-activated.test.ts`).
        (subject.kind === 'attached' && inner.kind === 'triggered') ||
        (subject.kind === 'pair' && (inner.kind === 'triggered' || inner.kind === 'activated')) ||
        attachedLandActivated ||
        attachedAnyActivated
      )) ||
      ctx.namedInQuotes)
  ) {
    return failure(at);
  }
  // Rowan's Talent (CR 303.4b, 606.3, 613.1f): "Enchanted planeswalker has \"[+1]: ...\"" gives the enchanted planeswalker a loyalty ability of its own.
  const grantedToPlaneswalkers =
    (subject.kind === 'filter' && subject.filter.types?.includes('planeswalker') === true) ||
    (subject.kind === 'attached' && subject.types?.includes('planeswalker') === true);
  return lowerQuotedGrantedAbilities(
    quoted,
    at,
    {
      ...ctx,
      faceTypes: grantedToPlaneswalkers ? ['planeswalker'] : ctx.faceTypes,
    },
    grantedToPlaneswalkers
      ? ['planeswalker']
      : attachedLandActivated
        ? (subject.types ?? ctx.attachedBecomes ?? ctx.faceTypes)
        : ctx.faceTypes,
  );
}

function effectOf(
  effect: IrStaticEffect,
  subject: StaticSubject,
  at: At,
  ctx: LowerContext,
): LowerResult<StaticEffect> {
  const ok = (value: StaticEffect): LowerResult<StaticEffect> => ({
    ok: true,
    value,
    rule: at.rule,
  });
  switch (effect.kind) {
    case 'pt':
      return ok({ kind: 'modifyPt', subject, power: effect.power, toughness: effect.toughness });
    case 'ptCount': {
      // D-115, CR 611.3a: a bonus per object counted, worked out each time the subject is derived.
      // D-426 (Danitha group 3): "for each Aura attached to it": "it" is the permanent the statement is about.
      const counted = bindAttachedIt(effect.count, subject);
      const power = lowerStaticPtStep(effect.power, counted, ctx, at.rule);
      if (!power.ok) return power;
      const toughness = lowerStaticPtStep(effect.toughness, counted, ctx, at.rule);
      if (!toughness.ok) return toughness;
      return ok({ kind: 'modifyPt', subject, power: power.value, toughness: toughness.value });
    }
    case 'definesPt': {
      // CR 604.3, 208.2a: the permanent's own characteristic-defining ability, layer 7a. The stat the
      // line does not define stays the number the card prints (`validateCard` pairs the `*`).
      if (subject.kind !== 'this') return failure(at);
      // CR 604.3a, 613.4b (Ms. Marvel, Kamala Khan): "~'s base power is equal to ..." is not a characteristic-defining ability; only an effect that gives it as an ability reads it
      // (`lower/granted-static.ts`, which takes the word off), never a card's own line.
      if (effect.base === true) return failure(at);
      const defined = lowerDefinedPt(effect.count, ctx, at.rule);
      if (!defined.ok) return defined;
      if (effect.toughnessPlus !== undefined) {
        // CR 208.2a (Lhurgoyf): the toughness is the same count plus a whole number (the printed `1+*`).
        const counted = defined.value;
        if (
          typeof counted !== 'object' ||
          counted === null ||
          (counted.kind !== 'countOf' && counted.kind !== 'cardTypesAmong') ||
          !Number.isSafeInteger(effect.toughnessPlus) ||
          effect.toughnessPlus < 1
        ) {
          return failure(at);
        }
        const missing = missingFeatures(['amount:sum']);
        if (missing.length > 0) return failure(at, missing);
        return ok({
          kind: 'characteristicPt',
          power: counted,
          toughness: { kind: 'sum', of: [counted, effect.toughnessPlus] },
        });
      }
      return ok({
        kind: 'characteristicPt',
        ...(effect.stats === 'toughness' ? {} : { power: defined.value }),
        ...(effect.stats === 'power' ? {} : { toughness: defined.value }),
      });
    }
    case 'grantKeyword': {
      // D-472, D-473: a keyword without parameters, "afflict 3" or a landwalk ("swampwalk"): `grantedKeyword` knows each word.
      const keyword = grantedKeyword(effect.keyword);
      if (keyword === undefined || (effect.params ?? []).length > 0) return failure(at);
      return ok({ kind: 'grantKeyword', subject, keyword });
    }
    case 'grantEquip': {
      // CR 702.6a (Puresteel Paladin): an Equip ability given to a group of Equipment, with its mana cost; the engine expands the keyword where it derives the abilities.
      const cost = lowerCost(effect.cost);
      if (!cost.ok) return cost;
      return ok({ kind: 'grantKeyword', subject, keyword: { kind: 'equip', cost: [cost.value] } });
    }
    case 'grantWard': {
      // CR 702.21a, 613.1f (Hexing Squelcher): the ward keyword with its cost, given to the subject.
      const costs = effect.cost.map((c) => lowerCost(c));
      const lowered = costs.flatMap((c) => (c.ok ? [c.value] : []));
      if (lowered.length !== costs.length) return failure(at);
      return ok({ kind: 'grantKeyword', subject, keyword: { kind: 'ward', cost: lowered } });
    }
    case 'grantCrew': {
      // CR 702.122a, 613.1f (Kotori, Pilot Prodigy; Swift Reconfiguration): a Crew ability given to the subject; the engine expands the keyword where it derives the abilities.
      return ok({ kind: 'grantKeyword', subject, keyword: { kind: 'crew', power: effect.power } });
    }
    case 'chosenNameAndType':
      // CR 612.8, 607.2d (Psychic Paper): only the permanent the Equipment is attached to is given its chosen name and type.
      return subject.kind === 'attached'
        ? ok({ kind: 'nameAndTypeAsChosen', subject })
        : failure(at);
    case 'grantUmbraArmor': {
      // CR 702.89a, 613.1f (Umbra Mystic): the engine's `grantAbility` of a replacement `umbraArmor` to a group of Auras; `validateCard` holds the subject to Auras.
      return ok({
        kind: 'grantAbility',
        subject,
        ability: { kind: 'replacement', replacement: { kind: 'umbraArmor' } },
      });
    }
    case 'loseKeyword': {
      // CR 613.1f (Colossus Hammer): a keyword without parameters; the engine takes it away in layer 6.
      const keyword = grantedKeyword(effect.keyword);
      if (keyword === undefined || Object.keys(keyword).length !== 1) return failure(at);
      return ok({
        kind: 'loseKeyword',
        subject,
        keyword,
        ...(effect.cantHave === true ? { cantHave: true as const } : {}),
      });
    }
    case 'grantProtection': {
      // CR 702.16, 903.4 (stage P70, D-259): the engine's `grantKeyword` with a protection, from the named colors or from those outside the
      // commander's color identity.
      // CR 702.16a, 607.2d (Hashaton deck group 6, D-376): or from the card type the permanent that gives it chose as it entered.
      if (effect.chosenColor === true) {
        return ok({
          kind: 'grantKeyword',
          subject,
          keyword: {
            kind: 'protection',
            from: 'chosenColor',
            ...(effect.exceptSource === true ? { exceptSource: true as const } : {}),
            ...(effect.keepsAttachedYouControl === true
              ? { keepsAttachedYouControl: true as const }
              : {}),
          },
        });
      }
      // CR 702.16k, 607.2d (True-Name Nemesis): the player the permanent chose as it entered.
      if (effect.chosenPlayer === true) {
        return ok({
          kind: 'grantKeyword',
          subject,
          keyword: { kind: 'protection', from: 'chosenPlayer' },
        });
      }
      // CR 702.16j (Vexilus Praetor): "protection from everything".
      if (effect.everything === true) {
        return ok({
          kind: 'grantKeyword',
          subject,
          keyword: { kind: 'protection', from: 'everything' },
        });
      }
      if (effect.chosenCreatureType === true) {
        return ok({
          kind: 'grantKeyword',
          subject,
          keyword: { kind: 'protection', from: 'chosenCreatureType' },
        });
      }
      if (effect.chosenCardType === true) {
        return ok({
          kind: 'grantKeyword',
          subject,
          keyword: { kind: 'protection', from: 'chosenCardType' },
        });
      }
      if (effect.commanderIdentity === true) {
        return ok({
          kind: 'grantKeyword',
          subject,
          keyword: { kind: 'protection', from: 'colorsNotInCommanderIdentity' },
        });
      }
      // CR 702.16a, 205.2a (Danitha deck group 1b, D-402): "protection from creatures", from the card types the text names.
      if (effect.cardTypes !== undefined) {
        const types = effect.cardTypes.filter((t): t is CardType =>
          (CARD_TYPES as readonly string[]).includes(t),
        );
        if (types.length === 0 || types.length !== effect.cardTypes.length) return failure(at);
        return ok({
          kind: 'grantKeyword',
          subject,
          keyword: { kind: 'protection', from: 'cardType', types },
        });
      }
      // CR 702.16a, 205.3m (Feline Sovereign): "protection from Dogs", from the creature types the text names.
      if (effect.subtypes !== undefined) {
        const subtypes = effect.subtypes.filter((t) => CREATURE_TYPES.has(t));
        if (subtypes.length === 0 || subtypes.length !== effect.subtypes.length) return failure(at);
        return ok({
          kind: 'grantKeyword',
          subject,
          keyword: { kind: 'protection', from: 'subtype', subtypes },
        });
      }
      const colors = (effect.colors ?? []).map((w) => colorLetter(w));
      if (colors.length === 0 || colors.some((c) => c === undefined)) return failure(at);
      return ok({
        kind: 'grantKeyword',
        subject,
        keyword: {
          kind: 'protection',
          from: 'color',
          colors: colors as Color[],
          ...(effect.colorsExceptSource === true ? { exceptSource: true as const } : {}),
        },
      });
    }
    case 'grantAbility': {
      // CR 613.1f: the engine gives a mana ability, and (stage P34, D-152) an activated or a triggered ability of its own kinds; the
      // quoted text was read as an ability and is lowered like the abilities of the card itself.
      const quoted = effect.ability;
      const inner = quoted.ability;
      // A loyalty ability is never a mana ability (CR 605.1a, 606.2): "Planeswalkers you control have \"[+1]: Add {R}.\"" (Way of the Pyromancer) gives an ability that uses the
      // stack, read as an ordinary granted activation (`lowerGrantedAbility`).
      const makesMana =
        inner.kind === 'activated' &&
        !inner.costs.some((c) => c.kind === 'loyalty') &&
        inner.body.sentences.some((s) => s.clauses.some((c) => c.verb === 'addMana'));
      if (makesMana) {
        // A granted mana ability that sacrifices its permanent names it `~` (stage P36, D-178): not for a group of a card that names itself in quotes.
        if (subject.kind !== 'this' && ctx.namedInQuotes) return failure(at);
        const mana = lowerGrantedMana(quoted, ctx.faceTypes);
        return mana.ok ? ok({ kind: 'grantAbility', subject, ability: mana.value }) : mana;
      }
      // D-149 (CR 604.1, 613.1f): "Creatures you control with flying have \"Spells your opponents cast that target this creature cost {2} more to cast.\"": a group has the tax as its own.
      if (inner.kind === 'static') {
        // Nerd Rage (CR 402.2, 613.1f): "Enchanted creature has \"You have no maximum hand size\"".
        const noMaximum = lowerGrantedNoMaximumHandSize(quoted, subject, at);
        if (noMaximum !== null) {
          return noMaximum.ok
            ? ok({ kind: 'grantAbility', subject, ability: noMaximum.value })
            : noMaximum;
        }
        // Caduceus, Staff of Hermes (CR 615.1): the equipped creature has "Prevent all damage that would be dealt to this creature."
        const prevention = lowerGrantedPrevention(quoted, subject, at);
        if (prevention !== null) {
          return prevention.ok
            ? ok({ kind: 'grantAbility', subject, ability: prevention.value })
            : prevention;
        }
        if (subject.kind !== 'filter' || ctx.namedInQuotes) return failure(at);
        const tax = lowerGrantedCostIncrease(quoted, at);
        return tax.ok ? ok({ kind: 'grantAbility', subject, ability: tax.value }) : tax;
      }
      const granted = lowerGrantedAbility(quoted, subject, at, ctx);
      return granted.ok ? ok({ kind: 'grantAbility', subject, ability: granted.value }) : granted;
    }
    case 'grantActivatedAbilitiesOfLinkedExile': {
      // CR 613.1f, 607.2a (issue 102, Steward of the Harvest): the abilities of the cards the permanent exiled, given to the group; the cards are read as printed (no zone or controller).
      // Dark Impostor: "~ has all activated abilities of all creature cards exiled with it" gives them to the permanent itself.
      if (subject.kind !== 'filter' && subject.kind !== 'this') return failure(at);
      const from = lowerFilter({
        kind: 'noun',
        det: 'a',
        filter: effect.from,
        upTo: false,
        plural: true,
        other: false,
        span: at.span,
        rule: at.rule,
      });
      if (!from.ok) return from;
      return ok({
        kind: 'grantActivatedAbilitiesOfLinkedExile',
        subject,
        from: from.value,
        ...(effect.yourGraveyard === true ? { yourGraveyard: true as const } : {}),
        ...(effect.allGraveyards === true ? { allGraveyards: true as const } : {}),
        ...(effect.withCounter === undefined ? {} : { withCounter: effect.withCounter }),
        ...(effect.youOwn === true ? { youOwn: true as const } : {}),
        ...(effect.oncePerTurnEach === true ? { oncePerTurnEach: true as const } : {}),
        ...(effect.onBattlefield === true ? { onBattlefield: true as const } : {}),
        ...(effect.differentName === true ? { differentName: true as const } : {}),
        ...(effect.spendAnyColor === true ? { spendAnyColor: true as const } : {}),
        ...(effect.triggered === true ? { triggered: true as const } : {}),
      });
    }
    case 'grantKeywordsOfCards': {
      // CR 613.1f, 702.66a (Cairn Wanderer, Soulflayer): said of the permanent itself; the cards are read as printed (no zone or controller).
      if (subject.kind !== 'this') return failure(at);
      const from = lowerFilter({
        kind: 'noun',
        det: 'a',
        filter: effect.from,
        upTo: false,
        plural: true,
        other: false,
        span: at.span,
        rule: at.rule,
      });
      if (!from.ok) return from;
      const keywords = kindsOfFamilies(effect.keywords);
      if (keywords === null) return failure(at);
      return ok({
        kind: 'grantKeywordsOfCards',
        subject,
        from: from.value,
        cards: effect.cards,
        ...(effect.counter === undefined ? {} : { counter: effect.counter }),
        keywords,
      });
    }
    case 'abilitiesPayAsAnyColor':
      // CR 609.4b (Manascape Refractor): said of the permanent's own abilities.
      return subject.kind === 'this' ? ok({ kind: 'abilitiesPayAsAnyColor' }) : failure(at);
    case 'cantBeSacrificed':
      // CR 701.21a, 101.2: said of the permanent itself, or (Assault Suit, CR 604.1, 613.1f) of the permanent an Aura or Equipment is attached to, which has the static ability given.
      if (subject.kind === 'attached') {
        return ok({
          kind: 'grantAbility',
          subject,
          ability: { kind: 'static', static: { kind: 'cantBeSacrificed' } },
        });
      }
      return subject.kind === 'this' ? ok({ kind: 'cantBeSacrificed' }) : failure(at);
    case 'cantAttackItsOwner':
      // CR 508.1a (Alexios, Deimos of Kosmos): said of the permanent itself; the owner is the player who owns the card, whoever controls it.
      return subject.kind === 'this' ? ok({ kind: 'cantAttackItsOwner' }) : failure(at);
    case 'allColors':
      // CR 604.3: a characteristic-defining ability, said of the permanent itself.
      return subject.kind === 'this' ? ok({ kind: 'allColors' }) : failure(at);
    case 'chosenCommanderColor':
      // CR 607.2p, 903.4b: the two linked abilities of a commander whose color is chosen before the game begins.
      return subject.kind === 'this' ? ok({ kind: 'chosenCommanderColor' }) : failure(at);
    case 'notesExiledManaValue':
      // CR 202.3 (Bell Borca, Spectral Sergeant): said of the permanent itself.
      return subject.kind === 'this' ? ok({ kind: 'notesExiledManaValue' }) : failure(at);
    case 'cantHaveCounters':
      // CR 122.6, 101.2 (Hashaton deck group 3, D-380): the permanents the subject names can't have counters of the kind put on them: a group, `~` or the attached permanent.
      return subject.kind === 'filter' || subject.kind === 'this' || subject.kind === 'attached'
        ? ok({ kind: 'cantHaveCounters', subject, counter: effect.counter })
        : failure(at);
    case 'castFromGraveyard':
      // CR 113.6b (stage P29, D-133): the ability of a card in its owner's graveyard, so its subject is `~`.
      // D-656 (Raffine's Guidance, CR 118.9): "by paying {2}{W} rather than paying its mana cost" is the ability's own alternative cost.
      return subject.kind === 'this'
        ? ok({
            kind: 'castFromGraveyard',
            ...(effect.cost === undefined
              ? {}
              : { cost: [{ kind: 'mana' as const, symbols: [...effect.cost] }] }),
            ...(effect.using === undefined ? {} : { using: effect.using }),
            ...(effect.discard === undefined ? {} : { discard: effect.discard }),
            ...(effect.exileCreatureCard === true ? { exileCreatureCard: true as const } : {}),
            ...(effect.removeCounters === undefined
              ? {}
              : { removeCounters: effect.removeCounters }),
            ...(effect.orExile === true ? { orExile: true as const } : {}),
            ...(effect.onlyFromGraveyard === true ? { onlyFromGraveyard: true as const } : {}),
          })
        : failure(at);
    case 'chosenType':
      // D-100, CR 205.1b, 613.1d: the permanent itself has the type it chose, in addition to its own
      // (layer 4). Only `~` and only the chosen creature type run; the card must ask the question.
      return subject.kind === 'this'
        ? ok({
            kind: 'setTypes',
            subject,
            chosenType: true,
            additive: true,
            ...(effect.ofLandType === true ? { ofLandType: true as const } : {}),
          })
        : failure(at);
    case 'cantBeBlockedBy': {
      // "Juggernauts you control can't be blocked by Walls" (stage P31, D-140, CR 509.1b): the blockers as they are now.
      const blockers = lowerFilter({
        kind: 'noun',
        det: 'a',
        filter: effect.blockers,
        upTo: false,
        plural: true,
        other: false,
        span: at.span,
        rule: at.rule,
      });
      return blockers.ok
        ? ok({ kind: 'cantBeBlockedBy', subject, blockers: blockers.value })
        : blockers;
    }
    case 'cantBlockCreatures': {
      // "~ can't block creatures with power 2 or greater" (Zurgo Bellstriker, CR 509.1a): the attackers as they are when blockers are declared.
      const attackers = lowerFilter({
        kind: 'noun',
        det: 'a',
        filter: effect.attackers,
        upTo: false,
        plural: true,
        other: false,
        span: at.span,
        rule: at.rule,
      });
      return attackers.ok
        ? ok({ kind: 'cantBlockCreatures', subject, attackers: attackers.value })
        : attackers;
    }
    case 'mustBeBlockedBy': {
      // "Must be blocked by a Dalek if able" (Ace's Baseball Bat, CR 509.1c).
      const blockers = lowerFilter({
        kind: 'noun',
        det: 'a',
        filter: effect.blockers,
        upTo: false,
        plural: false,
        other: false,
        span: at.span,
        rule: at.rule,
      });
      return blockers.ok
        ? ok({ kind: 'mustBeBlockedBy', subject, blockers: blockers.value })
        : blockers;
    }
    case 'basePt':
      // "Other creatures you control have base power and toughness 5/3" (stage P31, D-140, CR 613.4b): layer 7b.
      return ok({
        kind: 'setPt',
        subject: plainAttached(subject),
        power: effect.power,
        toughness: effect.toughness,
      });
    case 'basePtEqualTo': {
      // CR 613.4b (Aettir and Priwen, Porcelain Gallery): layer 7b, both numbers the same amount.
      const equal = lowerDefinedPt(effect.count, ctx, at.rule);
      if (!equal.ok) return equal;
      return ok({
        kind: 'setPt',
        subject: plainAttached(subject),
        power: 0,
        toughness: 0,
        equalTo: equal.value,
      });
    }
    case 'addTypes':
      // "... are Juggernauts in addition to their other creature types" (stage P31, D-140, CR 205.1b, 613.1d): layer 4; and, stage P33
      // (D-150), "Enchanted creature ... is an Angel in addition to its other types".
      // Burakos, Party Leader: "~ is also a Cleric, Rogue, Warrior, and Wizard", the permanent itself, creature types only.
      return subject.kind === 'filter' ||
        subject.kind === 'attached' ||
        (subject.kind === 'this' && effect.types === undefined)
        ? ok({
            kind: 'setTypes',
            subject,
            additive: true,
            ...(effect.subtypes.length === 0 ? {} : { subtypes: [...effect.subtypes] }),
            ...(effect.types === undefined ? {} : { types: effect.types as CardType[] }),
          })
        : failure(at);
    case 'addSupertypes': {
      // "Enchanted creature is legendary" (On Serra's Wings, CR 205.4a, 613.1d): supertypes added to the ones the permanent an Aura or Equipment is attached to has, in layer 4.
      const supertypes = effect.supertypes.filter((t): t is Supertype =>
        (SUPERTYPES as readonly string[]).includes(t),
      );
      if (subject.kind !== 'attached' || supertypes.length !== effect.supertypes.length) {
        return failure(at);
      }
      return ok({ kind: 'setTypes', subject, additive: true, supertypes });
    }
    case 'restrictUnless': {
      // CR 508.1a, 509.1a (stage P32, D-147): the permanent's own restriction, lifted while the condition holds for its controller
      // ("another" is every permanent but this one), read where the attack or block is declared and never in a layer.
      if (subject.kind !== 'this') return failure(at);
      const unless = lowerCondition(effect.unless, true, ctx);
      if (!unless.ok) return unless;
      return ok({
        kind: 'restrictionUnless',
        subject: { kind: 'this' },
        restrictions: [...effect.restrictions],
        unless: unless.value,
        ...(effect.defending === true ? { defending: true as const } : {}),
      });
    }
    case 'ptUnspentMana':
      // CR 106.4, 613.4c (issue 81, Omnath): +1 for each mana in the controller's pool, worked out as the characteristics are.
      return ok({
        kind: 'modifyPt',
        subject,
        power: effect.power ? { kind: 'unspentMana' } : 0,
        toughness: effect.toughness ? { kind: 'unspentMana' } : 0,
      });
    case 'ptCountersOnSource':
      // CR 122.1, 613.4c (Call for Unity): +1 for each counter of the kind on the permanent that has the ability, worked out as the characteristics are.
      return ok({
        kind: 'modifyPt',
        subject,
        power: effect.power ? countersOnSource(effect.counter) : 0,
        toughness: effect.toughness ? countersOnSource(effect.counter) : 0,
      });
    case 'ptSharedCreatureTypes':
      // CR 205.3m, 613.4c (Coat of Arms): +1 for each other creature that shares a creature type with the creature affected, as the characteristics are worked out.
      return ok({
        kind: 'modifyPt',
        subject,
        power: effect.power ? { kind: 'sharedCreatureTypes' } : 0,
        toughness: effect.toughness ? { kind: 'sharedCreatureTypes' } : 0,
      });
    case 'ptColorsOfAffected':
      // CR 105.2, 613.4c (Knight of New Alara): +1 for each color the creature affected has, worked out as the characteristics are.
      return ok({
        kind: 'modifyPt',
        subject,
        power: effect.power ? { kind: 'colorsOfAffected' } : 0,
        toughness: effect.toughness ? { kind: 'colorsOfAffected' } : 0,
      });
    case 'ptSameNameAsAffected':
      // CR 201.2, 613.4c (Mirror Box): +1/+1 for each other creature of the controller with the affected creature's name; only a group has "that creature" for each member.
      if (subject.kind !== 'filter') return failure(at);
      return ok({
        kind: 'modifyPt',
        subject,
        power: { kind: 'sameNameAsAffected' },
        toughness: { kind: 'sameNameAsAffected' },
      });
    case 'ptCountersOnAffected': {
      // CR 122.1, 613.4c (Clamavus): +1 for each counter of the kind on the creature each effect affects, worked out as the characteristics are; only a group has "it" for each member.
      if (subject.kind !== 'filter') return failure(at);
      const counters = {
        kind: 'countersOnAffected' as const,
        ...(effect.counter === undefined ? {} : { counter: effect.counter }),
        ...(effect.negative === true ? { negative: true as const } : {}),
      };
      return ok({
        kind: 'modifyPt',
        subject,
        power: effect.power ? counters : 0,
        toughness: effect.toughness ? counters : 0,
      });
    }
    case 'ptAttachedToAffected': {
      // CR 301.5, 613.4c (Bruenor Battlehammer): only a group has "it" for each member.
      if (subject.kind !== 'filter') return failure(at);
      const per = (factor: number) =>
        factor === 0 ? 0 : { kind: 'attachedToAffected' as const, subtype: effect.subtype, factor };
      return ok({
        kind: 'modifyPt',
        subject,
        power: per(effect.power),
        toughness: per(effect.toughness),
      });
    }
    case 'spellsHaveRipple':
      // Lowered as a triggered ability before this switch; next to other effects it is not read.
      return failure(at);
    case 'grantHexproofFromMonocolored':
      return ok({
        kind: 'grantKeyword',
        subject,
        keyword: { kind: 'hexproofFrom', colors: [], monocolored: true },
      });
    case 'ptTimesAttacked':
      // CR 508.1, 613.4c (stage P41, D-188): +1 for each time the creature affected has attacked this turn, read from the turn log as it is looked at.
      return ok({
        kind: 'modifyPt',
        subject,
        power: effect.power ? { kind: 'timesAttacked' } : 0,
        toughness: effect.toughness ? { kind: 'timesAttacked' } : 0,
      });
    case 'ptExiledCreatureCard': {
      // Phyrexian Ingester (CR 607.2a, 208.1, 613.4c): the cards the permanent exiled with its linked ability; the face's pass (`linkExile`) links the exile or refuses this.
      if (subject.kind !== 'this') return failure(at);
      const blocked = missingFeatures([
        'static:modifyPt',
        'amount:linkedExilePower',
        'amount:linkedExileCreaturePt',
      ]);
      if (blocked.length > 0) return failure(at, blocked);
      return ok({
        kind: 'modifyPt',
        subject,
        power: { kind: 'linkedExilePower', creatureCards: true },
        toughness: { kind: 'linkedExilePower', stat: 'toughness', creatureCards: true },
      });
    }
    case 'ptAmount': {
      // Hancock, Ghoulish Mayor (CR 122.1, 613.4c): "+X/+X, where X is the number of counters on ~": the counters on the permanent with the ability, as `ptCountersOnSource` reads them.
      if (
        effect.amount.kind === 'countersOn' &&
        effect.amount.of.det === 'self' &&
        effect.amount.kinds !== true
      ) {
        const blocked = missingFeatures(['static:modifyPt', 'amount:countersOnSource']);
        if (blocked.length > 0) return failure(at, blocked);
        const counters = countersOnSource(effect.amount.counter);
        return ok({
          kind: 'modifyPt',
          subject,
          power: effect.power ? counters : 0,
          toughness: effect.toughness ? counters : 0,
        });
      }
      // "+X/+X, where X is the greatest mana value among your commanders" (stage P32, D-147, CR 613.4c): the amount follows the board.
      const amount = lowerStaticAmount(effect.amount, ctx, at.rule);
      if (!amount.ok) return amount;
      return ok({
        kind: 'modifyPt',
        subject,
        power: effect.power ? amount.value : 0,
        toughness: effect.toughness ? amount.value : 0,
      });
    }
    case 'loseAllAbilities':
      // CR 613.1f (stage P32, D-147): the permanent the Aura or Equipment is attached to, whatever host type its text says; or (Sludge Monster, CR 613.7) a group the
      // permanent names, whose filter the engine checks (`validateCard`: no keyword or ability in it).
      if (subject.kind === 'filter') return ok({ kind: 'loseAllAbilities', subject });
      return subject.kind === 'attached'
        ? ok({ kind: 'loseAllAbilities', subject: { kind: 'attached' } })
        : failure(at);
    case 'loseCreatureTypes':
      // CR 205.3m, 613.1d (Curse of Conformity): a group the permanent names loses every creature type, in layer 4.
      return subject.kind === 'filter'
        ? ok({ kind: 'setTypes', subject, loseCreatureTypes: true })
        : failure(at);
    case 'setColors': {
      const colors: Color[] = [];
      for (const word of effect.colors) {
        const letter = colorLetter(word);
        if (letter === undefined) return failure(at);
        colors.push(letter);
      }
      return ok({ kind: 'setColors', subject: plainAttached(subject), colors });
    }
    case 'replaceTypes': {
      // CR 205.1a, 205.3d, 613.1d (stage P32, D-147): the card types and the creature types listed replace those the object has.
      let types = effect.cardTypes;
      if (!types.every((t) => (CARD_TYPES as readonly string[]).includes(t))) return failure(at);
      // "Nonbasic lands are Mountains." (CR 305.7): the basic land type alone, for a group of lands told by card types and supertypes.
      if (
        types.length === 0 &&
        effect.name === undefined &&
        subject.kind === 'filter' &&
        effect.subtypes.length > 0 &&
        effect.subtypes.every((t) => Object.hasOwn(BASIC_LAND_TYPES, t))
      ) {
        return isLandGroup(subject.filter) && subject.other !== true && subject.andThis !== true
          ? ok({ kind: 'setTypes', subject, subtypes: effect.subtypes })
          : failure(at);
      }
      // "~ is a Dragon" (stage P34, D-152, CR 205.1a, 205.3m): a creature type says the permanent is a creature, which the engine wants said as
      // the card type of the replacement; the permanent keeps its card types, so it is read only for a face that is a creature and nothing else.
      // Eye of Nidhogg (CR 205.3d): for the permanent an Aura is attached to, a creature type alone replaces its creature types and its card types stay.
      if (types.length === 0 && effect.subtypes.length > 0 && subject.kind !== 'attached') {
        const onlyCreature = ctx.faceTypes.length === 1 && ctx.faceTypes[0] === 'creature';
        if (subject.kind !== 'this' || !onlyCreature) return failure(at);
        types = ['creature'];
      }
      // Witness Protection (CR 612.8): "... named Legitimate Businessperson": the name goes with the type line it is said with; needs the card types.
      if (effect.name !== undefined) {
        if (types.length === 0) return failure(at);
        const blocked = missingFeatures(['static:setTypesName']);
        if (blocked.length > 0) return failure(at, blocked);
      }
      return ok({
        kind: 'setTypes',
        subject: plainAttached(subject),
        ...(types.length > 0 ? { types: types as CardType[] } : {}),
        ...(effect.subtypes.length > 0 ? { subtypes: [...effect.subtypes] } : {}),
        ...(effect.name === undefined ? {} : { name: effect.name }),
      });
    }
    case 'allCreatureTypes': {
      // CR 613.1d, 205.3m, 604.3 (issue 104): the creatures you control, with the creature spells and cards of the scope, which the engine's effect names itself (no other subject).
      const only =
        subject.kind === 'filter' &&
        subject.other !== true &&
        subject.filter.controller === 'you' &&
        subject.filter.types?.length === 1 &&
        subject.filter.types[0] === 'creature' &&
        Object.keys(subject.filter).length === 2;
      if (!only) return failure(at);
      return ok({ kind: 'allCreatureTypes', scope: effect.scope });
    }
    case 'loseTypes': {
      // CR 613.1d, 205.1a (stage P68, D-229): "~ isn't a creature": the permanent itself loses card types, in layer 4.
      if (subject.kind !== 'this') return failure(at);
      if (!effect.cardTypes.every((t) => (CARD_TYPES as readonly string[]).includes(t))) {
        return failure(at);
      }
      return ok({ kind: 'loseTypes', subject, types: effect.cardTypes as CardType[] });
    }
    case 'cantRemoveCounters':
      // CR 122.1d (Fear of Sleep Paralysis): a group of permanents, read for the controller of the ability as "you"; "other" is not said.
      if (subject.kind !== 'filter' || subject.other === true) return failure(at);
      return ok({
        kind: 'cantRemoveCounters',
        counter: effect.counter,
        permanents: subject.filter,
      });
    case 'cantAttackYou':
      // CR 508.1a, 303.4 (Vow of Duty): "Enchanted creature can't attack you or planeswalkers you control.": the creature the Aura is attached to, read for the Aura's controller as "you".
      if (subject.kind === 'attached') {
        return ok({
          kind: 'cantAttackYou',
          creatures: { hostOfSource: true },
          // Riders of Rohan, group E (Fealty to the Realm): "can't attack you" bars the player only.
          ...(effect.playersOnly === true ? {} : { planeswalkers: true as const }),
        });
      }
      // CR 508.1a (D-647): a group of creatures, read for the controller of the permanent as "you"; "other" is not said.
      if (subject.kind !== 'filter' || subject.other === true) return failure(at);
      // Queen Mother Ramonda: "can't attack you" bars the player only, not their planeswalkers.
      return ok({
        kind: 'cantAttackYou',
        creatures: subject.filter,
        ...(effect.playersOnly === true ? {} : { planeswalkers: true as const }),
      });
    case 'controlByMonarch': {
      // CR 613.1b, 725.1 (Fealty to the Realm): "The monarch controls enchanted creature.": only the creature an Aura is attached to, with no other modifier.
      const plain =
        subject.kind === 'attached' &&
        subject.types?.length === 1 &&
        subject.types[0] === 'creature' &&
        Object.keys(subject).length === 2;
      if (!plain) return failure(at);
      return ok({ kind: 'controlAttached', by: 'monarch' });
    }
    case 'controlByYou': {
      // CR 613.1b, 303.4e (Control Magic): "You control enchanted creature.": only the permanent an Aura is attached to, said by its type or none, with no other modifier.
      const plain =
        subject.kind === 'attached' &&
        Object.keys(subject).every((k) => k === 'kind' || k === 'types') &&
        (subject.types === undefined ||
          (subject.types.length === 1 &&
            ['creature', 'land', 'artifact'].includes(subject.types[0] ?? '')));
      if (!plain) return failure(at);
      return ok({ kind: 'controlAttached', by: 'controller' });
    }
    case 'restriction': {
      // CR 113.6g: "can't be countered" is the spell's own ability, so its subject is `~`; `~` says
      // nothing else but restrictions (the grammar reads only those of it).
      if (
        (effect.restriction === 'cantBeCountered' ||
          effect.restriction === 'cantBeCopied' ||
          effect.restriction === 'cantBeAttacked') &&
        subject.kind !== 'this'
      ) {
        return failure(at);
      }
      // CR 701.15a (issue 201): "is goaded" is the engine's static `goaded` of the permanent an Aura or Equipment is attached to.
      if (effect.restriction === 'goaded') {
        const blocked = missingFeatures(['static:goaded']);
        if (blocked.length > 0) return failure(at, blocked);
        return ok({ kind: 'goaded', subject });
      }
      return ok({ kind: 'restriction', subject, restriction: effect.restriction });
    }
    default:
      return failure(at);
  }
}

/** What each kind of effect needs from the engine, whether or not it can be lowered. */
function needsOf(effect: IrStaticEffect): FeatureRef[] {
  switch (effect.kind) {
    case 'pt':
      return ['static:modifyPt'];
    case 'ptCount':
      return effect.count.kind === 'playerCount' && effect.count.of.det === 'lifeBelowHalfStarting'
        ? ['static:modifyPt']
        : ['static:modifyPt', 'amount:countOf'];
    case 'definesPt':
      return [
        'static:characteristicPt',
        ...(effect.toughnessPlus === undefined ? [] : (['amount:sum'] as FeatureRef[])),
        effect.count.kind === 'lifeTotalOf'
          ? 'amount:lifeTotalOf'
          : effect.count.kind === 'partySize'
            ? 'amount:partySize'
            : effect.count.kind === 'experienceCounters'
              ? 'amount:experienceCounters'
              : effect.count.kind === 'greatestNoted'
                ? 'amount:greatestNoted'
                : effect.count.kind === 'cardTypesAmong'
                  ? 'amount:cardTypesAmong'
                  : 'amount:countOf',
      ];
    case 'grantKeyword':
      // D-186: riot is read by the engine from the group's static ability as a permanent enters, and listed as a keyword of its own.
      if (effect.keyword === 'riot') return ['static:grantKeyword', 'keyword:riot'];
      // CR 702.155a: read ahead is read the same way, as a Saga enters.
      if (effect.keyword === 'read ahead') return ['static:grantKeyword', 'keyword:readAhead'];
      // CR 702.98a: the same for unleash.
      if (effect.keyword === 'unleash') return ['static:grantKeyword', 'keyword:unleash'];
      // D-472, D-473: the keyword node of a granted afflict or landwalk is a kind of its own for the engine.
      if (AFFLICT_WORD.test(effect.keyword)) return ['static:grantKeyword', 'keyword:afflict'];
      if (MOBILIZE_WORD.test(effect.keyword)) return ['static:grantKeyword', 'keyword:mobilize'];
      // Issue 114 (CR 702.123a): the keyword node of a granted fabricate.
      if (FABRICATE_WORD.test(effect.keyword)) return ['static:grantKeyword', 'keyword:fabricate'];
      // D-640, D-638: the keyword node of a granted annihilator or ward is a kind of its own for the engine.
      if (ANNIHILATOR_WORD.test(effect.keyword)) {
        return ['static:grantKeyword', 'keyword:annihilator'];
      }
      // Issue 115 (CR 702.54a): the keyword node of a granted bloodthirst.
      if (BLOODTHIRST_WORD.test(effect.keyword)) {
        return ['static:grantKeyword', 'keyword:bloodthirst'];
      }
      // CR 702.189a: the keyword node of a granted firebending.
      if (FIREBENDING_WORD.test(effect.keyword)) {
        return ['static:grantKeyword', 'keyword:firebending'];
      }
      if (WARD_WORD.test(effect.keyword)) return ['static:grantKeyword', 'keyword:ward'];
      if (landwalkOf(effect.keyword) !== undefined) {
        return ['static:grantKeyword', 'keyword:landwalk'];
      }
      return ['static:grantKeyword'];
    case 'loseKeyword':
      return ['static:loseKeyword'];
    case 'grantEquip':
      return ['static:grantKeyword', 'keyword:equip'];
    case 'grantCrew':
      return ['static:grantKeyword', 'keyword:crew'];
    case 'grantWard':
      return ['static:grantKeyword', 'keyword:ward'];
    case 'grantUmbraArmor':
      return ['static:grantAbility', 'replacement:umbraArmor'];
    case 'chosenNameAndType':
      return ['static:nameAndTypeAsChosen'];
    case 'grantProtection':
      return ['static:grantKeyword', 'keyword:protection'];
    case 'grantQuoted':
      return ['static:grantAbility'];
    case 'restriction':
      return ['static:restriction'];
    case 'cantAttackYou':
      return ['static:cantAttackYou'];
    case 'cantRemoveCounters':
      return ['static:cantRemoveCounters'];
    case 'controlByMonarch':
    case 'controlByYou':
      return ['static:controlAttached'];
    case 'grantAbility':
      return ['static:grantAbility'];
    case 'noMaxHandSize':
      return ['static:noMaximumHandSize'];
    case 'maxHandSize':
      return ['static:maximumHandSize'];
    case 'opponentsMaxHandSizeReduced':
      return ['static:opponentsMaximumHandSizeReduced'];
    case 'maxHandSizeReduced':
      return ['static:maximumHandSizeReduced'];
    case 'devotionBonus':
      return ['static:devotionBonus'];
    case 'beginGameOnBattlefield':
      return ['static:beginGameOnBattlefield'];
    case 'creatureOffBattlefield':
      return ['static:creatureOffBattlefield'];
    case 'chosenType':
      return ['static:setTypes'];
    case 'castFromGraveyard':
      return ['static:castFromGraveyard'];
    case 'cantBeBlockedBy':
      return ['static:cantBeBlockedBy'];
    case 'mustBeBlockedBy':
      return ['static:mustBeBlockedBy'];
    case 'cantBlockCreatures':
      return ['static:cantBlockCreatures'];
    case 'basePt':
    case 'basePtEqualTo':
      return ['static:setPt'];
    case 'addTypes':
      return ['static:setTypes'];
    case 'addSupertypes':
      return ['static:setTypes'];
    case 'castAsThoughFlash':
      return ['static:castAsThoughFlash'];
    case 'selfFlashSacrificeAtCleanup':
      return ['static:castAsThoughFlash', 'ability:flashSacrificeRider'];
    case 'selfFlashByTapping':
      return ['static:castAsThoughFlash', 'ability:flashTapCost'];
    case 'selfFlashIfPayMore':
      return ['static:castAsThoughFlash', 'ability:flashManaCost'];
    case 'opponentsCantCastSpells':
      return ['static:opponentsCantCastSpells'];
    case 'opponentsCantAttack':
      return ['static:opponentsCantAttack'];
    case 'castLimitPerTurn':
      return ['static:castLimitPerTurn'];
    case 'playersCantCastSpells':
      return ['static:playersCantCastSpells'];
    case 'takeFromLinkedExile':
      return ['static:takeFromLinkedExile'];
    case 'grantActivatedAbilitiesOfTopCard':
      return ['static:grantActivatedAbilitiesOfTopCard'];
    case 'grantActivatedAbilitiesOfLinkedExile':
      return ['static:grantActivatedAbilitiesOfLinkedExile'];
    case 'grantKeywordsOfCards':
      return ['static:grantKeywordsOfCards'];
    case 'abilitiesPayAsAnyColor':
      return ['static:abilitiesPayAsAnyColor'];
    case 'payLifeForColoredMana':
      return ['static:payLifeForColoredMana'];
    case 'costReduction':
      return effect.colors === undefined
        ? ['static:costReduction']
        : effect.payLife !== undefined
          ? ['static:payLifeColorReduction']
          : ['static:colorCostReduction'];
    case 'costIncrease':
      return ['static:costIncrease'];
    case 'abilityCostIncrease':
      return ['static:abilityCostIncrease'];
    case 'attachedCombatTax':
    case 'attachedAbilityCostIncrease':
      return attachedTaxNeeds(effect);
    case 'duringYourTurnTax':
      return ['static:costIncrease', 'static:abilityCostIncrease'];
    case 'abilityCostReduction':
    case 'firstTargetingAbilityCostReduction':
    case 'boastAbilityCostReduction':
    case 'cyclingAbilityCostReduction':
    case 'ninjutsuAbilityCostReduction':
    case 'unlockCostReduction':
    case 'graveyardAbilityCostReduction':
    case 'permanentAbilityCostReduction':
    case 'creatureAbilityCostReductionByPower':
      return ['static:abilityCostReduction'];
    case 'costPerExtraTarget':
      return ['static:costPerExtraTarget'];
    case 'cyclingCostReplacement':
      return ['static:cyclingCostReplacement'];
    case 'plotCostReduction':
      return ['static:plotCostReduction'];
    case 'payAnyManaForCounters':
      return ['static:payAnyManaForCounters'];
    case 'topCardHasPlotOfManaCost':
      return ['static:topCardHasPlotOfManaCost'];
    case 'plotFromTopOfLibrary':
      return ['static:plotFromTopOfLibrary'];
    case 'firstForetellFree':
      return ['static:firstForetellFree'];
    case 'foretellActionBoost':
      return ['static:foretellActionBoost'];
    case 'restrictUnless':
      return ['static:restrictionUnless'];
    case 'ptAmount':
      return ['static:modifyPt', 'amount:commanderManaValue', 'amount:linkedExilePower'];
    case 'ptExiledCreatureCard':
      return ['static:modifyPt', 'amount:linkedExilePower', 'amount:linkedExileCreaturePt'];
    case 'entersAsCopyOfEnchanted':
      return ['replacement:othersEnterAsCopyOfAttached'];
    case 'ptTimesAttacked':
      return ['static:modifyPt', 'amount:timesAttacked'];
    case 'ptSharedCreatureTypes':
      return ['static:modifyPt', 'amount:sharedCreatureTypes'];
    case 'ptColorsOfAffected':
      return ['static:modifyPt', 'amount:colorsOfAffected'];
    case 'ptSameNameAsAffected':
      return ['static:modifyPt', 'amount:sameNameAsAffected'];
    case 'ptUnspentMana':
      return ['static:modifyPt', 'amount:unspentMana'];
    case 'ptCountersOnSource':
      return ['static:modifyPt', 'amount:countersOnSource'];
    case 'ptCountersOnAffected':
      return ['static:modifyPt', 'amount:countersOnAffected'];
    case 'ptAttachedToAffected':
      return ['static:modifyPt', 'amount:attachedToAffected'];
    case 'grantHexproofFromMonocolored':
      return ['static:grantKeyword', 'keyword:hexproofFrom'];
    case 'spellsHaveRipple':
      return ['ability:triggered', 'effect:lookAtTop'];
    case 'loseAllAbilities':
      return ['static:loseAllAbilities'];
    case 'loseCreatureTypes':
      return ['static:setTypes'];
    case 'setColors':
      return ['static:setColors'];
    case 'replaceTypes':
      return effect.name === undefined
        ? ['static:setTypes']
        : ['static:setTypes', 'static:setTypesName'];
    case 'loseTypes':
      return ['static:loseTypes'];
    case 'allCreatureTypes':
      return ['static:allCreatureTypes'];
    case 'handCycling':
      return ['static:grantKeywordToHandCards'];
    case 'equipmentKit':
      return ['static:setTypes', 'static:grantAbility', 'static:grantKeyword', 'keyword:equip'];
    case 'animate':
      return ['static:animate'];
    case 'graveyardFlashback':
      return ['static:grantFlashbackToGraveyardCards'];
    case 'manaCostKeywordGrant':
      return ['static:grantKeywordFromManaCost'];
    case 'spellEvoke':
      return ['static:grantAlternativeCostToSpells'];
    case 'spellBlitz':
      return ['static:grantAlternativeCostToSpells', 'castAlternative:blitz'];
    case 'blitzCostReduction':
      return ['static:costReduction', 'castAlternative:blitz'];
    case 'commanderCostReduction':
      return ['static:costReduction', 'ability:commanderCostReduction'];
    case 'energyAlternative':
      return ['static:grantEnergyAlternative'];
    case 'manaAlternativeGrant':
      return ['static:grantManaAlternative', 'castAlternative:manaGrant'];
    case 'castOnceEachTurn':
      return ['static:castOnceEachTurn', `castAlternative:${effect.alternative}`];
    case 'spellKeyword':
      return ['static:grantKeywordToSpells'];
    case 'spellOffspring':
      return ['static:grantKeywordToSpells', 'keyword:offspring'];
    case 'spellReplicate':
      return ['static:grantKeywordToSpells', 'keyword:replicate'];
    case 'tokensSafeFromOwnTriggers':
      return ['static:creatureTokensSafeFromOwnTriggers'];
    case 'legendRuleDoesntApply':
    case 'chosenTypeGroups':
    case 'creaturesAreTypesEverywhere':
    case 'graveyardEncore':
    case 'graveyardScavenge':
    case 'graveyardUnearth':
      return [...sliverLordNeeds(effect)];
    case 'additionalLandDrops':
    case 'lookAtTopOfLibrary':
    case 'revealTopOfLibrary':
    case 'drawFromBottom':
    case 'playLandsFromTopOfLibrary':
    case 'playLandsFromGraveyard':
    case 'playFromExiledByYou':
    case 'graveyardPlayEachType':
    case 'playFromTopOnce':
    case 'activateAsThoughHaste':
    case 'loyaltyActivationLimit':
    case 'boastActivationLimit':
    case 'attackTax':
    case 'optionalUntap':
    case 'revealFirstDraw':
    case 'crewSaddleBonus':
    case 'untapInOthersStep':
      return playRuleNeeds(effect);
    case 'additionalCost':
    case 'bargain':
    case 'optionalSacrificeCopies':
    case 'optionalRemoveCountersReduction':
    case 'freeCast':
    case 'lifeAlternative':
    case 'manaAlternative':
    case 'exileHandAlternative':
    case 'tapAlternative':
    case 'graveyardSacrificeAlternative':
    case 'sacrificeAlternative':
    case 'returnAlternative':
      return [];
    case 'playerHexproof':
      return ['static:playerHexproof'];
    case 'playerShroud':
      return ['static:playerShroud'];
    case 'playerProtection':
      return ['static:playerProtection'];
    case 'doubleTriggers':
      return ['static:doubleTriggers'];
    case 'cantLoseGame':
      return ['static:cantLoseGame'];
    case 'opponentsCantWin':
      return ['static:opponentsCantWin'];
    case 'cantWinGame':
      return ['static:cantWinGame'];
    case 'opponentsCantLose':
      return ['static:opponentsCantLose'];
    case 'opponentsMustAttack':
      return ['static:opponentsMustAttack'];
    case 'opponentsSkipExtraTurns':
      return ['static:opponentsSkipExtraTurns'];
    case 'playersSkipExtraTurns':
      return ['static:playersSkipExtraTurns'];
    case 'skipsDrawStep':
      return ['static:skipsDrawStep'];
    case 'radiationGainsLife':
      return ['static:radiationGainsLife'];
    case 'cantGainLife':
      return ['static:cantGainLife'];
    case 'noCreatureEntryFromGraveyardOrLibrary':
      return ['static:noCreatureEntryFromGraveyardOrLibrary'];
    case 'noCastFromGraveyardOrLibrary':
      return ['static:noCastFromGraveyardOrLibrary'];
    case 'everythingIsColorless':
      return ['static:everythingIsColorless'];
    case 'damageCantBePrevented':
      return ['static:damageCantBePrevented'];
    case 'roomAbilitiesTriggerAgain':
      return ['static:roomAbilitiesTriggerAgain'];
    case 'damageAsThoughWither':
      return ['static:damageAsThoughWither'];
    case 'creaturesEnteringDontTrigger':
    case 'permanentsEnteringDontTriggerOpponents':
      return ['static:entersDontTrigger'];
    case 'damageNoLifeLoss':
      return ['static:damageNoLifeLoss'];
    case 'cantActivateChosenName':
      return ['static:cantActivateChosenName'];
    case 'cantActivateLoyaltyAbilities':
      return ['static:cantActivateLoyaltyAbilities'];
    case 'loyaltyCostIncrease':
      return ['static:loyaltyCostIncrease'];
    case 'zeroLoyaltyKept':
      return ['static:zeroLoyaltyKept'];
    case 'instantSpeedLoyalty':
      return ['static:instantSpeedLoyalty'];
    case 'instantSpeedEquip':
      return ['static:instantSpeedEquip'];
    case 'firstEquipCostReplacement':
      return ['static:firstEquipCostReplacement'];
    case 'opponentSearchTopOnly':
      return ['static:opponentSearchTopOnly'];
    case 'cantSearchLibraries':
      return ['static:cantSearchLibraries'];
    case 'controlOpponentsSearching':
      return ['static:controlOpponentsSearching'];
    case 'opponentSearchExiles':
      return ['static:opponentSearchExiles'];
    case 'cantHaveCounters':
      return ['static:cantHaveCounters'];
    case 'cantBeSacrificed':
      return ['static:cantBeSacrificed', 'static:grantAbility'];
    case 'cantAttackItsOwner':
      return ['static:cantAttackItsOwner'];
    case 'allColors':
      return ['static:allColors'];
    case 'chosenCommanderColor':
      return ['static:chosenCommanderColor'];
    case 'notesExiledManaValue':
      return ['static:notesExiledManaValue'];
    case 'combatCreatureLimit':
      return ['static:combatCreatureLimit'];
    case 'drawLimit':
      return ['static:drawLimit'];
    case 'preventDamageAround':
      return ['static:preventDamageAround'];
    case 'preventDamageToThis':
      return ['static:preventDamageToThis'];
    case 'cantCastThis':
      if (effect.onlyDuring?.step === 'beforeAttackers') {
        return ['static:cantCastThis', 'condition:beforeAttackers', 'condition:not'];
      }
      if (effect.onlyDuring !== undefined) {
        return [
          'static:cantCastThis',
          'condition:duringStep',
          'condition:yourTurn',
          'condition:not',
          ...(effect.onlyDuring.step === 'combat' ||
          effect.onlyDuring.step === 'combatBeforeBlockers'
            ? (['condition:or'] as const)
            : []),
        ];
      }
      return effect.unlessOpponentLostLife === true
        ? ['static:cantCastThis', 'condition:aPlayerLostLifeThisTurn', 'condition:not']
        : ['static:cantCastThis', 'condition:ownTurnNumber'];
    case 'blockTax':
      return ['static:blockTax', 'cost:mana'];
    case 'othersEnterWithCounters':
      return ['replacement:othersEnterWithCounters'];
    case 'unspentManaStays':
      return ['static:unspentManaStays'];
    case 'attackOnlyNearestChosen':
      return ['static:attackOnlyNearestChosen'];
    case 'unspentManaBecomesColorless':
      return ['static:unspentManaBecomesColorless'];
    case 'surveilLookAdditional':
      return ['static:surveilLookAdditional'];
    case 'extraVote':
      return ['static:extraVote'];
    case 'extraVillainousChoice':
      return ['static:extraVillainousChoice'];
    case 'playSurveiledFromGraveyard':
      return ['static:playSurveiledFromGraveyard'];
    case 'playFromGraveyardYourTurn':
      return ['static:playFromGraveyardYourTurn'];
    case 'spaceSculptor':
      return ['static:spaceSculptor'];
    case 'playFromGraveyardsPutFromLibraries':
      return ['static:playFromGraveyardsPutFromLibraries'];
    case 'castFromTop':
      return effect.asThoughFlash === true
        ? ['static:castFromTopOfLibrary', 'ability:castFromTopAsThoughFlash']
        : ['static:castFromTopOfLibrary'];
    case 'graveyardPlay':
      return ['static:playFromGraveyardOnceEachTurn'];
    case 'linkedExilePlay':
      return ['static:playFromLinkedExile'];
    case 'linkedExilePlayEachTurn':
      return [
        'static:playFromLinkedExile',
        ...(effect.thenExileTop
          ? ([
              'ability:triggered',
              'trigger:playsCard',
              'effect:exileTop',
              'selector:triggerPlayer',
            ] as const)
          : []),
      ];
    case 'groupEntersUntapped':
    case 'groupEntersAsCreature':
      return ['replacement:groupEntersAsCreature'];
    case 'groupEntersTapped':
      return ['replacement:groupEntersUntapped'];
    case 'spendAnyColor':
      return ['static:spendManaAsAnyColor'];
    case 'opponentsCantCast':
      return effect.sorcerySpeed === true
        ? ['static:opponentsCastAtSorcerySpeed']
        : ['static:opponentsCantCastOnYourTurn'];
    case 'spellsCantBeCountered':
      return ['static:spellsCantBeCountered'];
    case 'keepsDamage':
      return ['static:keepsDamage'];
    case 'keepsCounters':
      return ['static:keepsCounters'];
    case 'discardToLibraryTop':
      return ['static:discardToLibraryTop'];
    case 'graveyardCardsCantBeTargeted':
      return ['static:graveyardCardsCantBeTargeted'];
    case 'opposingCreaturesLoseHexproofAndWard':
      return ['static:opposingCreaturesLoseHexproofAndWard'];
    case 'attachedCantBeTargetedByOpponents':
      return ['static:attachedCantBeTargetedByOpponents'];
    case 'cantBeTargetedBySources':
      return ['static:cantBeTargetedBySources'];
    case 'cantActivateTypedAbilities':
      return ['static:cantActivateTypedAbilities'];
    case 'raw':
      return [];
  }
}

/** Whether the filter, or one of its `anyOf` members, compares power or toughness. */
function comparesPowerOrToughness(filter: ObjectFilter): boolean {
  return (
    filter.power !== undefined ||
    filter.toughness !== undefined ||
    filter.toughnessAbovePower === true ||
    (filter.anyOf?.some(comparesPowerOrToughness) ?? false)
  );
}

/** Whether the filter, or one of its `anyOf` members, reads combat or the turn: attacking, a source's damage, an announced X. */
function readsCombat(filter: ObjectFilter): boolean {
  return (
    filter.manaValueX === true ||
    filter.controllerDealtDamageBySource === true ||
    // D-416 (CR 700.9): "modified" is read from the counters and attachments (`subjectAffects`, issue 345), so a subject may name it.
    (filter.anyOf?.some(readsCombat) ?? false)
  );
}

/** Whether the filter, or one of its `anyOf` members, names a goaded creature (CR 701.15b). */
function readsGoaded(filter: ObjectFilter): boolean {
  return filter.goaded === true || (filter.anyOf?.some(readsGoaded) ?? false);
}

/** "Your maximum hand size is twenty." (CR 402.2, 613.11): the controller's maximum hand size is the number. */
function lowerMaximumHandSize(ability: Static, size: number): LowerResult<readonly Ability[]> {
  const missing = missingFeatures(['ability:static', 'static:maximumHandSize']);
  if (missing.length > 0) return failure(ability, missing);
  return {
    ok: true,
    value: [{ kind: 'static', static: { kind: 'maximumHandSize', size } }],
    rule: ability.rule,
  };
}

/** "You have no maximum hand size." (CR 402.2), and "Players have ..." of every player. */
function lowerNoMaximum(ability: Static, everyPlayer: boolean): LowerResult<readonly Ability[]> {
  const missing = missingFeatures([
    'ability:static',
    'static:noMaximumHandSize',
    ...(everyPlayer ? (['static:noMaximumHandSizeEveryPlayer'] as const) : []),
  ]);
  if (missing.length > 0) return failure(ability, missing);
  return {
    ok: true,
    value: [
      {
        kind: 'static',
        static: {
          kind: 'noMaximumHandSize',
          ...(everyPlayer ? { everyPlayer: true as const } : {}),
        },
      },
    ],
    rule: ability.rule,
  };
}

/**
 * "~ costs {1} less to cast for each creature on the battlefield." and "Artifact spells you cast
 * cost {1} less to cast." (CR 118.7a, 601.2f): the engine's `costReduction`. `~` is the spell's own
 * ability (`spells: { kind: 'this' }`, CR 113.6d); any other subject is the spells described, an
 * ability of the permanent it is on (CR 604.2), whose filter says what the spell is, not where it is.
 */
function lowerCostReduction(
  ability: Static,
  amount: Extract<IrStaticEffect, { kind: 'costReduction' }>['amount'],
  ctx: LowerContext,
  inCommandZone?: true,
  thisWay?: 'flashback',
  perChosenColor?: true,
): LowerResult<readonly Ability[]> {
  const { subject } = ability.statement;
  const missing = missingFeatures([
    'ability:static',
    'static:costReduction',
    ...(perChosenColor === true ? (['static:costReductionPerChosenColor'] as const) : []),
  ]);
  // Visions of Glory (CR 702.34a): "this way" is the spell's own reduction, for its flashback cost.
  if (thisWay !== undefined && subject.det !== 'self') return failure(subject);
  if (missing.length > 0) return failure(ability, missing);
  const lowered = lowerAmount(amount, ctx, ability.rule);
  if (!lowered.ok) return lowered;
  let spells: Extract<StaticEffect, { kind: 'costReduction' }>['spells'];
  if (subject.det === 'self') {
    spells = { kind: 'this' };
  } else if (subject.det === 'each') {
    // D-426: "that target enchanted creature" is the permanent the Aura is attached to (CR 303.4b): only an Aura has one.
    if (subject.filter.targetsHost === true && !ctx.faceSubtypes.includes('Aura')) {
      return failure(subject);
    }
    const filter = lowerFilter(subject);
    if (!filter.ok) return filter;
    spells = filter.value;
  } else {
    return failure(subject);
  }
  return {
    ok: true,
    value: [
      {
        kind: 'static',
        static: {
          kind: 'costReduction',
          spells,
          amount: lowered.value,
          // Eminence (issue 81, CR 113.6): the reduction works in the command zone too.
          ...(inCommandZone === true ? { inCommandZone: true as const } : {}),
          ...(thisWay === undefined ? {} : { forAlternative: thisWay }),
          ...(perChosenColor === true ? { perChosenColor } : {}),
        },
      },
    ],
    rule: ability.rule,
  };
}

/**
 * "Spells you cast with mana value 5 or greater cost {1} less to cast and can't be countered." (Thryx, the Sudden Storm, CR 601.2f, 101.2, 701.6a): the engine's `costReduction` and
 * `spellsCantBeCountered` of the same spells. "Spells you cast" on the stack is a spell its controller cast (`wasCast`, CR 601.2a, 707.10): a copy was not cast. Only a group of spells
 * of the permanent's controller, with no condition and no other subject.
 */
function lowerReductionUncounterable(
  ability: Static,
  reduction: Extract<IrStaticEffect, { kind: 'costReduction' }>,
  ctx: LowerContext,
): LowerResult<readonly Ability[]> {
  const { subject, condition, also } = ability.statement;
  if (
    subject.det !== 'each' ||
    subject.filter.controller !== 'you' ||
    condition !== undefined ||
    also !== undefined ||
    reduction.colors !== undefined ||
    reduction.inCommandZone !== undefined ||
    reduction.thisWay !== undefined
  ) {
    return failure(ability);
  }
  const blocked = missingFeatures(['static:spellsCantBeCountered']);
  if (blocked.length > 0) return failure(ability, blocked);
  const reduced = lowerCostReduction(ability, reduction.amount, ctx);
  if (!reduced.ok) return reduced;
  const spells = lowerFilter({ ...subject, filter: { ...subject.filter, wasCast: true } });
  if (!spells.ok) return spells;
  return {
    ok: true,
    value: [
      ...reduced.value,
      { kind: 'static', static: { kind: 'spellsCantBeCountered', spells: spells.value } },
    ],
    rule: ability.rule,
  };
}

/**
 * "The first creature spell you cast each turn costs {2} less to cast and can be cast as though it had flash." (Radagast of Rhosgobel, CR 601.2f, 601.3b, 702.8a): the engine's
 * `costReduction` and `castAsThoughFlash` of the same spells, the permanent's controller's own. The permission is read as the spell is cast (`rules/legality.ts`), with the turn log
 * as it is then, so it names the same spell the reduction does. Only a group of spells of the controller, with no condition, no other subject and no other player.
 */
function lowerReductionWithFlash(
  ability: Static,
  reduction: Extract<IrStaticEffect, { kind: 'costReduction' }>,
  flash: Extract<IrStaticEffect, { kind: 'castAsThoughFlash' }>,
  ctx: LowerContext,
): LowerResult<readonly Ability[]> {
  const { subject, condition, also } = ability.statement;
  if (
    subject.det !== 'each' ||
    subject.filter.controller !== 'you' ||
    condition !== undefined ||
    also !== undefined ||
    flash.anyPlayer === true ||
    reduction.colors !== undefined ||
    reduction.inCommandZone !== undefined ||
    reduction.thisWay !== undefined
  ) {
    return failure(ability);
  }
  const blocked = missingFeatures(['static:castAsThoughFlash']);
  if (blocked.length > 0) return failure(ability, blocked);
  const reduced = lowerCostReduction(ability, reduction.amount, ctx);
  if (!reduced.ok) return reduced;
  const { zone: _zone, stackKind: _kind, ...described } = flash.spells;
  const spells = lowerFilter({ ...subject, filter: described });
  if (!spells.ok) return spells;
  return {
    ok: true,
    value: [
      ...reduced.value,
      {
        kind: 'static',
        static: { kind: 'castAsThoughFlash', spells: { ...spells.value, controller: 'you' } },
      },
    ],
    rule: ability.rule,
  };
}

/**
 * "Spells of the chosen type you cast cost {W}{U}{B}{R}{G} less to cast. This effect reduces only the amount of colored mana you pay." (Morophon, the Boundless, issue 115,
 * CR 601.2f, 118.7, 604.2): the engine's `colorCostReduction` of the spells described, a static ability of the permanent it is on. Only a group of spells, with no condition.
 */
function lowerColorCostReduction(
  ability: Static,
  colors: readonly ('W' | 'U' | 'B' | 'R' | 'G')[],
  payLife: number | undefined,
): LowerResult<readonly Ability[]> {
  const { subject, condition, also } = ability.statement;
  if (subject.det !== 'each' || condition !== undefined || also !== undefined) {
    return failure(subject);
  }
  const missing = missingFeatures([
    'ability:static',
    payLife === undefined ? 'static:colorCostReduction' : 'static:payLifeColorReduction',
  ]);
  if (missing.length > 0) return failure(ability, missing);
  const filter = lowerFilter(subject);
  if (!filter.ok) return filter;
  return {
    ok: true,
    value: [
      {
        kind: 'static',
        static:
          payLife === undefined
            ? { kind: 'colorCostReduction', spells: filter.value, colors }
            : // The Defiler cycle (CR 118.8, 601.2b, 601.2f): the optional additional cost of life and the reduction it brings.
              { kind: 'payLifeColorReduction', spells: filter.value, life: payLife, colors },
      },
    ],
    rule: ability.rule,
  };
}

/**
 * The kinds of static ability the engine reads a condition for (D-133): the ones that act in a layer (`modifyPt`,
 * `grantKeyword`, `grantAbility`), a restriction but not `cantBeCountered`, the attack tax and the cast from the graveyard.
 */
function takesCondition(effect: IrStaticEffect): boolean {
  switch (effect.kind) {
    case 'pt':
    case 'ptCount':
    case 'ptTimesAttacked':
    case 'ptSharedCreatureTypes':
    case 'ptColorsOfAffected':
    case 'ptSameNameAsAffected':
    case 'ptCountersOnSource':
    case 'grantKeyword':
    case 'grantEquip':
    case 'grantCrew':
    case 'grantWard':
    case 'grantUmbraArmor':
    case 'loseKeyword':
    case 'grantProtection':
    case 'grantAbility':
    case 'attackTax':
    // CR 508.1a (Queen Mother Ramonda): "As long as you're the monarch, creatures with power 2 or less can't attack you", read where attackers are declared.
    case 'cantAttackYou':
    case 'castFromGraveyard':
    // Stage P34 (D-152, Celebration): the layers that change types, colors and base power and toughness read a condition that names no characteristic.
    case 'replaceTypes':
    case 'loseTypes':
    case 'loseCreatureTypes':
    case 'addTypes':
    case 'basePt':
    case 'setColors':
      return true;
    case 'mustBeBlockedBy':
      return true;
    case 'restriction':
      return effect.restriction !== 'cantBeCountered' && effect.restriction !== 'cantBeCopied';
    default:
      return false;
  }
}

/** Whether the effects are the pair "you may play lands and cast spells from the top of your library" reads as (`playLandsFromTopOfLibrary`, then `castFromTop` of all spells). */
function isPlayFromTopPair(effects: readonly IrStaticEffect[]): boolean {
  const [land, cast, ...rest] = effects;
  return (
    rest.length === 0 &&
    land?.kind === 'playLandsFromTopOfLibrary' &&
    land.alsoLook === undefined &&
    cast?.kind === 'castFromTop' &&
    !cast.gainsHaste &&
    cast.sacrifice === undefined
  );
}

/**
 * CR 305.1, 601.3, 401.5 (The Reality Chip): "you may play lands and cast spells from the top of your library" while a condition holds: the engine's two permissions of the
 * top card, each with the condition the engine reads where the permission is used. The controller's own: the subject is "you" and the spells are all of them (a land is played,
 * never cast).
 */
function lowerPlayFromTop(
  ability: Static,
  part: IrStaticPart,
  condition: Condition,
): LowerResult<readonly Ability[]> {
  if (part.subject.det !== 'you') return failure(ability);
  const missing = missingFeatures([
    'ability:static',
    'ability:staticCondition',
    'static:playLandsFromTopOfLibrary',
    'static:castFromTopOfLibrary',
  ]);
  if (missing.length > 0) return failure(ability, missing);
  return {
    ok: true,
    value: [
      { kind: 'static', static: { kind: 'playLandsFromTopOfLibrary' }, condition },
      { kind: 'static', static: { kind: 'castFromTopOfLibrary', spells: {} }, condition },
    ],
    rule: ability.rule,
  };
}

/**
 * "As long as ~ is attached to a creature, you may cast creature spells from the top of your library." (Summoning Materia; CR 601.3, 401.5): the engine's `castFromTopOfLibrary` of the
 * spells the words name, with the condition the engine reads where the permission is used. The controller's own (the subject is "you"); no haste, no sacrifice.
 */
function lowerConditionalCastFromTop(
  ability: Static,
  part: IrStaticPart,
  only: Extract<IrStaticEffect, { kind: 'castFromTop' }>,
  condition: Condition,
): LowerResult<readonly Ability[]> {
  if (part.subject.det !== 'you' || only.gainsHaste || only.sacrifice !== undefined) {
    return failure(ability);
  }
  const missing = missingFeatures([
    'ability:static',
    'ability:staticCondition',
    'static:castFromTopOfLibrary',
  ]);
  if (missing.length > 0) return failure(ability, missing);
  const { zone: _zone, stackKind: _kind, ...described } = only.spells;
  const spells = lowerFilter({
    kind: 'noun',
    det: 'a',
    filter: described,
    upTo: false,
    plural: true,
    other: false,
    span: ability.span,
    rule: ability.rule,
  });
  if (!spells.ok) return spells;
  return {
    ok: true,
    value: [
      {
        kind: 'static',
        static: { kind: 'castFromTopOfLibrary', spells: spells.value },
        condition,
      },
    ],
    rule: ability.rule,
  };
}

/**
 * "As long as ~'s power is even, you may cast noncreature spells as though they had flash." (Kianne, Corrupted Memory; CR 601.3b, 702.8a): the engine's `castAsThoughFlash` of the
 * spells the words name, the controller's own, with the condition the engine reads as the spell is cast (`rules/legality.ts`). The subject is "you"; "any player" is not read here.
 */
function lowerConditionalFlash(
  ability: Static,
  part: IrStaticPart,
  only: Extract<IrStaticEffect, { kind: 'castAsThoughFlash' }>,
  condition: Condition,
): LowerResult<readonly Ability[]> {
  if (part.subject.det !== 'you' || only.anyPlayer === true) return failure(ability);
  const missing = missingFeatures([
    'ability:static',
    'ability:staticCondition',
    'static:castAsThoughFlash',
  ]);
  if (missing.length > 0) return failure(ability, missing);
  const { zone: _zone, stackKind: _kind, ...described } = only.spells;
  const spells = lowerFilter({
    kind: 'noun',
    det: 'a',
    filter: described,
    upTo: false,
    plural: true,
    other: false,
    span: ability.span,
    rule: ability.rule,
  });
  if (!spells.ok) return spells;
  return {
    ok: true,
    value: [
      {
        kind: 'static',
        static: { kind: 'castAsThoughFlash', spells: { ...spells.value, controller: 'you' } },
        condition,
      },
    ],
    rule: ability.rule,
  };
}

/**
 * Whether the permanent a static ability gives an ability to is an Equipment whenever it has it (Rune of Mortality, CR 301.5): the Aura's host, while the condition says the host is
 * one ("As long as enchanted permanent is an Equipment, it has ...").
 */
function receiverIsEquipment(subject: StaticSubject, condition: Condition | undefined): boolean {
  return (
    subject.kind === 'attached' &&
    !('andThis' in subject && subject.andThis === true) &&
    condition?.kind === 'objectMatches' &&
    condition.of.kind === 'attached' &&
    Object.keys(condition.filter).length === 1 &&
    condition.filter.subtypes?.length === 1 &&
    condition.filter.subtypes[0] === 'Equipment'
  );
}

/** One subject with what it gets or has: one engine `static` ability for each effect, with the condition when there is one. */
function lowerPart(
  part: IrStaticPart,
  ability: Static,
  condition: Condition | undefined,
  ctx: LowerContext,
): LowerResult<readonly Ability[]> {
  // Stage P33 (D-150): a subject that names a keyword is read for keyword grants and "+N/+N" effects only (the engine's `grantKeyword` and `modifyPt`).
  const subject = subjectOf(
    part.subject,
    ctx,
    // First-flight statics (D-149): a "+N/+N" (layer 7c) may name one too; `derive` applies it after layer 6 (CR 613.1f, 613.4c).
    part.effects.every(
      (e) =>
        e.kind === 'grantKeyword' ||
        e.kind === 'grantProtection' ||
        e.kind === 'pt' ||
        e.kind === 'ptCount' ||
        // CR 510.1b, 510.1c (Ruxa, Patient Professor): the combat rule of a group named by its abilities is read as damage is assigned, after the layers.
        (e.kind === 'restriction' && e.restriction === 'mayAssignDamageAsUnblocked') ||
        // CR 508.1a (Troyan deck): "Creatures with flying can't attack you or planeswalkers you control." reads the keyword as the attackers are declared, after the layers.
        e.kind === 'cantAttackYou' ||
        // CR 508.1a, 509.1b (Stormtide Leviathan): "Creatures without flying or islandwalk can't attack." is read as the attackers are declared, after the layers.
        (e.kind === 'restriction' &&
          (e.restriction === 'cantAttack' || e.restriction === 'cantBlock')) ||
        // CR 508.1a, 510.1a, 609.4 (Arcades, the Strategist): "Each creature you control with defender assigns combat damage equal to its toughness ... and can attack as though it
        // didn't have defender" is read as attackers are declared and as damage is assigned, after the layers.
        (e.kind === 'restriction' &&
          (e.restriction === 'canAttackAsThoughNoDefender' ||
            e.restriction === 'assignsDamageByToughness')) ||
        // D-149: a group named by a keyword may be given the cost increase: it gives no keyword, so it cannot change who is in the group (CR 613.8).
        (e.kind === 'grantAbility' && e.ability.ability.kind === 'static'),
    ),
  );
  if (!subject.ok) return subject;
  // CR 113.12, 613.8 (Ruxa, Patient Professor): a group named by "with no abilities" is given a "+N/+N" or a combat rule only: an ability or a keyword given to it would take
  // its creatures out of the group as it applied (`validateCard` refuses that too).
  if (
    subject.value.kind === 'filter' &&
    namesNoAbilities(subject.value.filter) &&
    !part.effects.every(
      (e) =>
        e.kind === 'pt' ||
        e.kind === 'ptCount' ||
        (e.kind === 'restriction' && e.restriction === 'mayAssignDamageAsUnblocked'),
    )
  ) {
    return failure(part.subject);
  }
  // D-286 (CR 702.95b): "each of those creatures" and "both creatures" are read only "as long as ~ is paired with another creature" (without that condition nothing is ever
  // paired), for a granted ability (Breathkeeper Seraph), a granted keyword (Wingcrafter) or a "+N/+N": the three static abilities `derive` applies to a pair (`subjectAffects`).
  if (
    subject.value.kind === 'pair' &&
    (condition?.kind !== 'paired' ||
      part.effects.some(
        (e) => e.kind !== 'grantAbility' && e.kind !== 'grantKeyword' && e.kind !== 'pt',
      ))
  ) {
    return failure(part.subject);
  }
  // D-111, CR 613.8: only a "+N/+N" effect (layer 7c) can name its subjects by power or toughness, which that layer
  // settles last, and a restriction, which is read where the rule acts, after the layers (D-133, "Each creature you
  // control with power 4 or greater can't be blocked by more than one creature"); a keyword or an ability granted in
  // layer 6 cannot, and `validateCard` would refuse it. Mana value is fixed by the card's characteristics and reads
  // everywhere.
  if (
    subject.value.kind === 'filter' &&
    comparesPowerOrToughness(subject.value.filter) &&
    part.effects.some(
      (e) =>
        e.kind !== 'pt' &&
        e.kind !== 'ptCount' &&
        e.kind !== 'restriction' &&
        // CR 509.1b, 613.11 (Sidar Kondo of Jamuraa): "can't block creatures with power 2 or less" is read where blockers are declared, after the layers.
        e.kind !== 'cantBeBlockedBy' &&
        e.kind !== 'cantBlockCreatures' &&
        // CR 508.1a (Queen Mother Ramonda): "creatures with power 2 or less can't attack you" is read where attackers are declared, after the layers.
        e.kind !== 'cantAttackYou',
    )
  ) {
    return failure(part.subject);
  }
  // Resolution-only values cannot be read by a static ability.
  if (subject.value.kind === 'filter' && readsCombat(subject.value.filter))
    return failure(part.subject);
  // CR 701.15b, 613.11 (Bothersome Quasit): "goaded creatures your opponents control can't block" is a restriction, read where the rule acts after the layers and after the
  // abilities that goad (`derive-statics.ts`); any other effect on a goaded group reads the designation before it is settled, which `validateCard` would refuse.
  if (
    subject.value.kind === 'filter' &&
    readsGoaded(subject.value.filter) &&
    part.effects.some((e) => e.kind !== 'restriction')
  ) {
    return failure(part.subject);
  }
  const needs: FeatureRef[] = ['ability:static', `staticSubject:${subject.value.kind}`];
  if (subject.value.kind === 'filter' && namesKeyword(subject.value.filter)) {
    needs.push('selector:keywords');
  }
  for (const effect of part.effects) needs.push(...needsOf(effect));
  if (condition !== undefined) needs.push('ability:staticCondition');
  const missing = missingFeatures(needs);
  if (missing.length > 0) return failure(ability, missing);
  const abilities: Ability[] = [];
  delete ctx.attachedBecomes;
  for (const effect of part.effects) {
    if (condition !== undefined && !takesCondition(effect)) return failure(ability);
    // CR 603.2c (Astrologian's Planisphere): a granted trigger of two events ("Whenever you cast ... and whenever you draw ...") is one granted ability for each event.
    if (
      effect.kind === 'grantAbility' &&
      effect.ability.ability.kind === 'triggered' &&
      effect.ability.ability.trigger.alternatives !== undefined
    ) {
      const each = lowerGrantedAbilities(effect.ability, subject.value, ability, ctx);
      if (!each.ok) return each;
      for (const granted of each.value) {
        abilities.push({
          kind: 'static',
          static: { kind: 'grantAbility', subject: subject.value, ability: granted },
          ...(condition === undefined ? {} : { condition }),
        });
      }
      continue;
    }
    // Dancer's Chakrams (CR 604.1, 613.1f): "Equipped creature has \"Other commanders you control get +2/+2 and have lifelink,\"": the quoted static ability gives a group "+N/+N" and
    // keywords; the permanent has it as its own, and each effect it has is one `grantAbility`.
    if (
      effect.kind === 'grantAbility' &&
      effect.ability.ability.kind === 'static' &&
      // Nerd Rage (CR 402.2, 613.1f): "You have no maximum hand size" is not a "+N/+N" or a keyword of a group; `effectOf` reads it.
      effect.ability.ability.statement.effects[0]?.kind !== 'noMaxHandSize' &&
      // Caduceus: the granted prevention is read by `effectOf` too.
      effect.ability.ability.statement.effects[0]?.kind !== 'preventDamageToThis' &&
      (subject.value.kind === 'attached' || subject.value.kind === 'this')
    ) {
      const each = lowerGrantedGroupStatics(
        effect.ability,
        ability,
        ctx,
        lowerStatic,
        receiverIsEquipment(subject.value, condition),
      );
      if (!each.ok) return each;
      for (const granted of each.value) {
        abilities.push({
          kind: 'static',
          static: { kind: 'grantAbility', subject: subject.value, ability: granted },
          ...(condition === undefined ? {} : { condition }),
        });
      }
      continue;
    }
    // Inspiring Leader (CR 113.10, 604.1, 613.1f, 109.5): `Commander creatures you own have "Creature tokens you control get +2/+2."`: each permanent of the group has the quoted
    // static ability as its own, so "you" in the quotes is that permanent's controller. A bonus the permanent gives itself ("This creature gets ...") is Criminal Past's, below; a
    // quoted static that is no group "+N/+N" or keyword (Jubilant Skybonder's cost tax) is read by `effectOf`. A receiver group named by a keyword is left to `effectOf` too: a keyword
    // the granted ability gave would change the group in the same layer (CR 613.8).
    if (
      effect.kind === 'grantAbility' &&
      effect.ability.ability.kind === 'static' &&
      effect.ability.ability.statement.subject.det !== 'self' &&
      subject.value.kind === 'filter' &&
      !namesKeyword(subject.value.filter)
    ) {
      const each = lowerGrantedGroupStatics(effect.ability, ability, ctx, lowerStatic);
      if (each.ok) {
        for (const granted of each.value) {
          abilities.push({
            kind: 'static',
            static: { kind: 'grantAbility', subject: subject.value, ability: granted },
            ...(condition === undefined ? {} : { condition }),
          });
        }
        continue;
      }
    }
    // Criminal Past (CR 604.1, 613.1f, 611.3a): `Commander creatures you own have "This creature gets +X/+0, where X is the number of creature cards in your graveyard."`: a counted bonus
    // each creature of the group has as its own.
    if (
      effect.kind === 'grantAbility' &&
      effect.ability.ability.kind === 'static' &&
      effect.ability.ability.statement.subject.det === 'self' &&
      subject.value.kind === 'filter'
    ) {
      const own = lowerGrantedOwnCountStatic(effect.ability, ability, ctx, lowerStatic);
      if (!own.ok) return own;
      abilities.push({
        kind: 'static',
        static: { kind: 'grantAbility', subject: subject.value, ability: own.value },
        ...(condition === undefined ? {} : { condition }),
      });
      continue;
    }
    const lowered = effectOf(effect, subject.value, ability, ctx);
    if (!lowered.ok) {
      delete ctx.attachedBecomes;
      return lowered;
    }
    // In Too Deep: what the types were replaced by is the kind of permanent an ability granted after it is given to.
    if (
      effect.kind === 'replaceTypes' &&
      subject.value.kind === 'attached' &&
      effect.cardTypes.length > 0
    ) {
      ctx.attachedBecomes = effect.cardTypes;
    }
    abilities.push({
      kind: 'static',
      static: lowered.value,
      ...(condition === undefined ? {} : { condition }),
    });
  }
  delete ctx.attachedBecomes;
  return { ok: true, value: abilities, rule: ability.rule };
}

/**
 * "You and creatures you control have protection from the chosen card type." (Hashaton deck group 6, D-377, CR 702.16): the controller of the permanent has
 * protection (the engine's `playerProtection`) and each other subject of the statement (`also`) has the keyword. The controller is "you"; the statement has no
 * condition and the effect is the player's alone, so a statement of another shape is not lowered.
 */
function lowerPlayerProtection(
  ability: Static,
  ctx: LowerContext,
): LowerResult<readonly Ability[]> {
  const { statement } = ability;
  if (
    statement.effects.length !== 1 ||
    statement.subject.det !== 'you' ||
    statement.condition !== undefined
  ) {
    return failure(ability);
  }
  const blocked = missingFeatures(['ability:static', 'static:playerProtection']);
  if (blocked.length > 0) return failure(ability, blocked);
  const abilities: Ability[] = [
    { kind: 'static', static: { kind: 'playerProtection', from: 'chosenCardType' } },
  ];
  for (const part of statement.also ?? []) {
    const done = lowerPart(part, ability, undefined, ctx);
    if (!done.ok) return done;
    abilities.push(...done.value);
  }
  return { ok: true, value: abilities, rule: ability.rule };
}

/**
 * "You, planeswalkers you control, and other creatures you control have hexproof." (issue 145, Shalai, CR 702.11b): the controller of the permanent has hexproof (the engine's
 * `playerHexproof`) and each other subject of the statement (`also`) has the keyword. The controller is "you"; the statement has no condition and the effect is the player's
 * alone, so a statement of another shape is not lowered.
 */
function lowerPlayerHexproofGroups(
  ability: Static,
  ctx: LowerContext,
): LowerResult<readonly Ability[]> {
  const { statement } = ability;
  if (
    statement.effects.length !== 1 ||
    statement.subject.det !== 'you' ||
    statement.condition !== undefined
  ) {
    return failure(ability);
  }
  const blocked = missingFeatures(['ability:static', 'static:playerHexproof']);
  if (blocked.length > 0) return failure(ability, blocked);
  const abilities: Ability[] = [{ kind: 'static', static: { kind: 'playerHexproof' } }];
  for (const part of statement.also ?? []) {
    const done = lowerPart(part, ability, undefined, ctx);
    if (!done.ok) return done;
    abilities.push(...done.value);
  }
  return { ok: true, value: abilities, rule: ability.rule };
}

/**
 * A static ability statement. It lowers only when the engine runs every effect and the subject:
 * the effects the grammar reads but the engine lacks (a granted ability in quotes) fail naming the
 * missing `static:` feature, and the statement is dropped whole. A statement that applies "as long as" a condition
 * (stage P29, D-133) gives every ability the condition, and says what the engine needs to read it; it may name more
 * than one subject ("~ gets +2/+2 and creatures you control have vigilance").
 */
export function lowerStatic(ability: Static, ctx: LowerContext): LowerResult<readonly Ability[]> {
  if (ability.statement.otherwise !== undefined) return lowerOtherwise(ability, ctx);
  const lowered = lowerStaticStatement(ability, ctx);
  const { functionsIn } = ability.statement;
  if (!lowered.ok || functionsIn === undefined) return lowered;
  // "As long as this card is in your graveyard, ..." (stage P34, D-152, CR 113.6b): the abilities work from the graveyard (the engine allows
  // it for a grant of a keyword and a change of power and toughness of a group, `validateCard`).
  const blocked = missingFeatures(['ability:functionsInGraveyard']);
  if (blocked.length > 0) return failure(ability, blocked);
  return {
    ok: true,
    value: lowered.value.map((a): Ability => ({ ...a, functionsIn }) as Ability),
    rule: lowered.rule,
  };
}

/**
 * "As long as another player controls enchanted creature, it can't attack or block. Otherwise, ~ has umbra armor." (Dog Umbra, CR 611.3a): the statement with its condition, and what
 * applies otherwise as a static ability of its own with the condition negated (the engine's `not`), each lowered as any conditional statement is.
 */
function lowerOtherwise(ability: Static, ctx: LowerContext): LowerResult<readonly Ability[]> {
  const { otherwise, condition, ...rest } = ability.statement;
  if (otherwise === undefined || condition === undefined || rest.functionsIn !== undefined) {
    return failure(ability);
  }
  const missing = missingFeatures(['condition:not']);
  if (missing.length > 0) return failure(ability, missing);
  const first = lowerStaticStatement({ ...ability, statement: { ...rest, condition } }, ctx);
  if (!first.ok) return first;
  const negated: IrCondition = {
    kind: 'condition',
    test: { kind: 'not', term: condition },
    span: condition.span,
    rule: condition.rule,
  };
  const second = lowerStaticStatement(
    {
      ...ability,
      statement: {
        kind: 'static',
        subject: otherwise.subject,
        effects: otherwise.effects,
        condition: negated,
        span: ability.statement.span,
        rule: ability.statement.rule,
      },
    },
    ctx,
  );
  if (!second.ok) return second;
  return { ok: true, value: [...first.value, ...second.value], rule: ability.rule };
}

/**
 * "Equipped creature has lifelink if you control a Cleric, deathtouch if you control a Rogue, ..." (CR 611.3a, 613.1f): one static ability for each keyword, with that keyword's
 * own condition (the same lowering as a statement with one condition, once for each effect). The conditions name no keyword and no power or toughness (CR 613.8).
 */
function lowerEffectConditions(
  ability: Static,
  ctx: LowerContext,
): LowerResult<readonly Ability[]> {
  const { statement } = ability;
  const { effectConditions = [] } = statement;
  if (
    effectConditions.length !== statement.effects.length ||
    statement.condition !== undefined ||
    statement.also !== undefined
  ) {
    return failure(ability);
  }
  const abilities: Ability[] = [];
  for (const [i, effect] of statement.effects.entries()) {
    const written = effectConditions[i];
    if (written === undefined) return failure(ability);
    let condition: Condition | undefined;
    if (written !== null) {
      ctx.staticCondition = true;
      ctx.staticSubjectIsSelf = false;
      const lowered = lowerCondition(written, true, ctx);
      ctx.staticCondition = false;
      if (!lowered.ok) return lowered;
      if (conditionNamesLayerValue(lowered.value)) return failure(ability);
      condition = lowered.value;
    }
    const done = lowerPart(
      { subject: statement.subject, effects: [effect] },
      ability,
      condition,
      ctx,
    );
    if (!done.ok) return done;
    abilities.push(...done.value);
  }
  return { ok: true, value: abilities, rule: ability.rule };
}

/**
 * "• Temur — Creatures you control get +1/+0 and have trample and haste." (CR 607.2d, 614.12; Frostcliff Siege): the changes work only while the permanent has the option
 * it chose as it entered, which the engine reads as the static condition `chosenOption` (what no layer changes).
 */
function lowerOptionStatic(ability: Static, ctx: LowerContext): LowerResult<readonly Ability[]> {
  const { statement } = ability;
  const { option } = statement;
  if (option === undefined || statement.condition !== undefined || statement.also !== undefined) {
    return failure(ability);
  }
  // Monastery Siege (CR 601.2f, 607.2d): a cost increase that works only for the option chosen.
  const [first] = statement.effects;
  if (first !== undefined && isCostIncrease(first) && statement.effects.length === 1) {
    const blocked = missingFeatures(['ability:staticCondition', 'condition:chosenOption']);
    if (blocked.length > 0) return failure(ability, blocked);
    const taxed = lowerCostIncrease(ability);
    if (!taxed.ok) return taxed;
    const chosenOption: Condition = { kind: 'chosenOption', option };
    return { ...taxed, value: taxed.value.map((a) => ({ ...a, condition: chosenOption })) };
  }
  if (!statement.effects.every((e) => e.kind === 'pt' || e.kind === 'grantKeyword')) {
    return failure(ability);
  }
  const missing = missingFeatures(['ability:staticCondition', 'condition:chosenOption']);
  if (missing.length > 0) return failure(ability, missing);
  const condition: Condition = { kind: 'chosenOption', option };
  const part: IrStaticPart = { subject: statement.subject, effects: statement.effects };
  const done = lowerPart(part, ability, condition, ctx);
  return done.ok ? { ok: true, value: done.value, rule: ability.rule } : done;
}

function lowerStaticStatement(ability: Static, ctx: LowerContext): LowerResult<readonly Ability[]> {
  const { statement } = ability;
  const [first, ...more] = statement.effects;
  if (first === undefined) return failure(ability);
  // CR 611.3a, 613.1f (Multiclass Baldric): "Equipped creature has lifelink if you control a Cleric, deathtouch if you control a Rogue, ...": each keyword with its own condition.
  if (statement.effectConditions !== undefined) return lowerEffectConditions(ability, ctx);
  if (statement.option !== undefined && first.kind !== 'doubleTriggers') {
    return lowerOptionStatic(ability, ctx);
  }
  // Stage P34 (D-152): mana that stays through steps and phases, casting spells from the top of the library.
  // A permission to cast from the top of the library that holds "as long as ..." is lowered with the other conditional statics below (Summoning Materia).
  if (
    isDragonStatic(first) &&
    !(first.kind === 'castFromTop' && statement.condition !== undefined)
  ) {
    return lowerDragonStatic(ability, ctx);
  }
  // Evendo Brushrazer (CR 607.2a, 601.2a): "During your turn, as long as ..., you may play cards exiled with ~."
  if (first.kind === 'linkedExilePlay') {
    // Tibalt, Cosmic Impostor's emblem (CR 609.4b): "You may play cards exiled with ~, and you may spend mana as though it were mana of any color to cast those spells."
    // Shared Fate (CR 607.2a, 406.3): "Each player may look at cards they exiled with ~, and they may play lands and cast spells from among those cards."
    if (first.byExiler === true) {
      if (more.length > 0 || statement.condition !== undefined || statement.also !== undefined) {
        return failure(ability);
      }
      const missing = missingFeatures(['ability:static', 'static:playFromLinkedExile']);
      if (missing.length > 0) return failure(ability, missing);
      return {
        ok: true,
        value: [{ kind: 'static', static: { kind: 'playFromLinkedExile', byExiler: true } }],
        rule: ability.rule,
      };
    }
    // Kheru Mind-Eater (CR 607.2a, 406.3): "You may look at cards exiled with ~, and you may play lands and cast spells from among those cards."
    if (first.mayLook === true) {
      if (more.length > 0 || statement.condition !== undefined || statement.also !== undefined) {
        return failure(ability);
      }
      const missing = missingFeatures(['ability:static', 'static:playFromLinkedExile']);
      if (missing.length > 0) return failure(ability, missing);
      return {
        ok: true,
        value: [{ kind: 'static', static: { kind: 'playFromLinkedExile', mayLook: true } }],
        rule: ability.rule,
      };
    }
    if (first.anyManaColor === true) {
      if (more.length > 0 || statement.condition !== undefined || statement.also !== undefined) {
        return failure(ability);
      }
      const missing = missingFeatures(['ability:static', 'static:playFromLinkedExile']);
      if (missing.length > 0) return failure(ability, missing);
      return {
        ok: true,
        value: [{ kind: 'static', static: { kind: 'playFromLinkedExile', anyManaColor: true } }],
        rule: ability.rule,
      };
    }
    // Dawnhand Dissident (CR 607.2a, 108.3, 601.2b, 118.8): "During your turn, you may cast creature spells from among cards you own exiled with ~ by removing three counters from among
    // creatures you control in addition to paying their other costs.": the creature cards the controller owns, each cast removing that many counters, during their turn.
    if (first.creatureSpellsRemovingCounters !== undefined) {
      if (
        more.length > 0 ||
        statement.condition?.test.kind !== 'yourTurn' ||
        statement.also !== undefined ||
        first.what !== 'spells'
      ) {
        return failure(ability);
      }
      const lowered = lowerCondition(statement.condition, false, ctx);
      if (!lowered.ok) return lowered;
      const missing = missingFeatures(['ability:static', 'static:playFromLinkedExile']);
      if (missing.length > 0) return failure(ability, missing);
      return {
        ok: true,
        value: [
          {
            kind: 'static',
            static: {
              kind: 'playFromLinkedExile',
              what: 'spells',
              cast: { types: ['creature'] },
              ownedByYou: true,
              removeCounters: {
                count: first.creatureSpellsRemovingCounters,
                among: { types: ['creature'], controller: 'you' },
              },
            },
            condition: lowered.value,
          },
        ],
        rule: ability.rule,
      };
    }
    // Valgavoth (CR 118.9): "During your turn ... pay life equal to its mana value rather than pay its mana cost."
    if (first.lifeForMana === true) {
      if (
        more.length > 0 ||
        statement.condition?.test.kind !== 'yourTurn' ||
        statement.also !== undefined
      ) {
        return failure(ability);
      }
      const lowered = lowerCondition(statement.condition, false, ctx);
      if (!lowered.ok) return lowered;
      const missing = missingFeatures(['ability:static', 'static:playFromLinkedExile']);
      if (missing.length > 0) return failure(ability, missing);
      return {
        ok: true,
        value: [
          {
            kind: 'static',
            static: { kind: 'playFromLinkedExile', lifeForMana: true },
            condition: lowered.value,
          },
        ],
        rule: ability.rule,
      };
    }
    // Hedonist's Trove (CR 305.1, 601.2a): "You may play lands from among cards exiled with ~." and "You may cast spells from among cards exiled with ~. You can't cast more than one spell
    // this way each turn.": the permission for the lands or for the spells, with no condition.
    if (first.what !== undefined) {
      if (more.length > 0 || statement.condition !== undefined || statement.also !== undefined) {
        return failure(ability);
      }
      if (first.onceEachTurn === true && first.what !== 'spells') return failure(ability);
      const missing = missingFeatures(['ability:static', 'static:playFromLinkedExile']);
      if (missing.length > 0) return failure(ability, missing);
      return {
        ok: true,
        value: [
          {
            kind: 'static',
            static: {
              kind: 'playFromLinkedExile',
              what: first.what,
              ...(first.onceEachTurn === true ? { onceEachTurn: true as const } : {}),
            },
          },
        ],
        rule: ability.rule,
      };
    }
    if (more.length > 0 || statement.condition === undefined || statement.also !== undefined) {
      return failure(ability);
    }
    const lowered = lowerCondition(statement.condition, false, ctx);
    if (!lowered.ok) return lowered;
    const missing = missingFeatures(['ability:static', 'static:playFromLinkedExile']);
    if (missing.length > 0) return failure(ability, missing);
    return {
      ok: true,
      value: [
        { kind: 'static', static: { kind: 'playFromLinkedExile' }, condition: lowered.value },
      ],
      rule: ability.rule,
    };
  }
  // Share the Spoils (CR 607.2a, 601.2a, 305.1, 609.4b): "During each player's turn, that player may play a land or cast a spell from among cards exiled with ~, ...": the permission of the
  // player whose turn it is, and "When they do, exile the top card of their library", a trigger of the player who played the card.
  if (first.kind === 'linkedExilePlayEachTurn') {
    if (more.length > 0 || statement.condition !== undefined || statement.also !== undefined) {
      return failure(ability);
    }
    const missing = missingFeatures(needsOf(first));
    if (missing.length > 0) return failure(ability, missing);
    return {
      ok: true,
      value: [
        {
          kind: 'static',
          static: {
            kind: 'playFromLinkedExile',
            turnPlayer: first.anyManaColor ? { anyManaColor: true } : {},
          },
        },
        ...(first.thenExileTop
          ? [
              {
                kind: 'triggered' as const,
                trigger: {
                  kind: 'playsCard' as const,
                  who: 'any' as const,
                  fromLinkedExile: true as const,
                },
                // The card this exiles is exiled with the permanent too (CR 607.2a): the one that played the card exiles from their own library.
                effect: {
                  kind: 'exileTop' as const,
                  count: 1,
                  from: { kind: 'triggerPlayer' as const },
                  linked: true as const,
                },
              },
            ]
          : []),
      ],
      rule: ability.rule,
    };
  }
  // Stage P70 (D-232): "Once during each of your turns, you may play a land from your graveyard or cast ... from your graveyard."
  if (isGraveyardPlayStatic(first)) return lowerGraveyardPlayStatic(ability, ctx);
  // Stage P37 (D-180): lands that enter untapped, opponents that can't cast spells during your turn (with a condition, perhaps).
  if (isKorvoldStatic(first)) return lowerKorvoldStatic(ability, ctx);
  // Infinite Reflection (CR 614.12): the creatures that enter as a copy of the enchanted one.
  if (isEnterAsCopyOfEnchanted(first)) return lowerEnterAsCopyOfEnchanted(ability, ctx);
  // Stage P43 (D-193): damage that stays through cleanup steps.
  if (isKeepsDamage(first)) return lowerKeepsDamage(ability);
  if (isKeepsCounters(first)) return lowerKeepsCounters(ability);
  if (isDiscardToLibraryTop(first)) return lowerDiscardToLibraryTop(ability);
  // Group E1 (Dennick, Pious Apprentice, CR 115.1): cards in graveyards can't be targeted.
  if (isGraveyardUntargetable(first)) return lowerGraveyardUntargetable(ability);
  if (isHexproofWardStripper(first)) return lowerHexproofWardStripper(ability);
  if (isAttachedUntargetable(first)) return lowerAttachedUntargetable(ability);
  if (isSourceUntargetable(first)) return lowerSourceUntargetable(ability);
  if (isTypedActivationLock(first)) return lowerTypedActivationLock(ability);
  // Issue 104 (CR 702.29a, 613.1f): "Each creature card in your hand has cycling {1}{U}."
  if (isHandCyclingStatic(first)) return lowerHandCyclingStatic(ability);
  // Issue 134 (CR 613.1d, 613.1f, 702.6a): a group that is Equipment as well, with a quoted "+N/+N" and equip abilities.
  if (isEquipmentKitStatic(first)) {
    const group = subjectOf(statement.subject, ctx);
    return group.ok ? lowerEquipmentKitStatic(ability, group.value) : group;
  }
  // Issue 110 (Bello, Bard of the Brambles; CR 613.1d, 613.1f, 613.4b, 613.6): a group that is creatures of a stated size as well, with what they have, perhaps "during your turn".
  if (isAnimateStatic(first)) {
    const group = subjectOf(statement.subject, ctx);
    if (!group.ok) return group;
    let condition: Condition | undefined;
    if (statement.condition !== undefined) {
      ctx.staticCondition = true;
      ctx.staticSubjectIsSelf = false;
      const lowered = lowerCondition(statement.condition, true, ctx);
      ctx.staticCondition = false;
      if (!lowered.ok) return lowered;
      if (conditionNamesLayerValue(lowered.value)) return failure(ability);
      condition = lowered.value;
    }
    return lowerAnimateStatic(ability, group.value, condition, (effect, subject) =>
      effectOf(effect, subject, ability, ctx),
    );
  }
  // Issue 145 (CR 702.144a, 702.51a, 613.1f): "Creature spells you cast have demonstrate."
  if (isSpellKeywordStatic(first)) return lowerSpellKeywordStatic(ability);
  // Fist of Suns (CR 118.9): "You may pay {W}{U}{B}{R}{G} rather than pay the mana cost for spells you cast."
  if (first.kind === 'manaAlternativeGrant') {
    if (
      more.length > 0 ||
      ability.statement.condition !== undefined ||
      ability.statement.also !== undefined ||
      ability.statement.functionsIn !== undefined
    ) {
      return failure(ability);
    }
    const blocked = missingFeatures([
      'ability:static',
      'static:grantManaAlternative',
      'castAlternative:manaGrant',
    ]);
    if (blocked.length > 0) return failure(ability, blocked);
    return {
      ok: true,
      value: [
        {
          kind: 'static',
          static: {
            kind: 'grantManaAlternative',
            what: { controller: 'you' },
            symbols: [...first.symbols],
          },
        },
      ],
      rule: ability.rule,
    };
  }
  // Issue 105 (Nissa, Worldsoul Speaker, CR 118.9, 107.14): "You may pay eight {E} rather than pay the mana cost for permanent spells you cast."
  if (first.kind === 'energyAlternative') {
    if (
      more.length > 0 ||
      ability.statement.condition !== undefined ||
      ability.statement.also !== undefined ||
      ability.statement.functionsIn !== undefined
    ) {
      return failure(ability);
    }
    const blocked = missingFeatures([
      'ability:static',
      'static:grantEnergyAlternative',
      'castAlternative:energyGrant',
    ]);
    if (blocked.length > 0) return failure(ability, blocked);
    return {
      ok: true,
      value: [
        {
          kind: 'static',
          static: {
            kind: 'grantEnergyAlternative',
            what: {
              controller: 'you',
              ...(first.types === undefined ? {} : { types: [...first.types] as never }),
              ...(first.subtypes === undefined ? {} : { subtypes: [...first.subtypes] as never }),
              ...(first.colorless === true ? { colorless: true as const } : {}),
              // As Foretold (CR 202.3, 122.1): the mana value of the spell is at most the counters of that kind on the permanent with the ability.
              ...(first.manaValueAtMostCounters === undefined
                ? {}
                : {
                    manaValueAtMost: {
                      kind: 'countersOn' as const,
                      of: { kind: 'this' as const },
                      counter: first.manaValueAtMostCounters,
                    },
                  }),
            },
            energy: first.count,
            ...(first.colorless === true ||
            first.manaValueAtMostCounters !== undefined ||
            first.anySpell === true
              ? { anySpell: true as const }
              : {}),
            // "from your hand" is only read for the colorless rule (Darksteel Monolith); a grant that names no zone is for any zone the spell is cast from.
            ...(first.fromExile === true ? { from: 'exile' as const } : {}),
            ...(first.colorless === true ? { from: 'hand' as const } : {}),
            ...(first.oncePerTurn === true ? { oncePerTurn: true as const } : {}),
          },
        },
      ],
      rule: ability.rule,
    };
  }
  // Issue 109 (CR 118.9, 601.2b): "Once during each of your turns, you may cast an enchantment spell by paying life equal to its mana value rather than paying its mana cost."
  if (first.kind === 'castOnceEachTurn') {
    if (
      more.length > 0 ||
      ability.statement.condition !== undefined ||
      ability.statement.also !== undefined ||
      ability.statement.functionsIn !== undefined
    ) {
      return failure(ability);
    }
    const blocked = missingFeatures([
      'ability:static',
      'static:castOnceEachTurn',
      `castAlternative:${first.alternative}`,
    ]);
    if (blocked.length > 0) return failure(ability, blocked);
    return {
      ok: true,
      value: [
        {
          kind: 'static',
          static: {
            kind: 'castOnceEachTurn',
            spells: {
              ...(first.types === undefined ? {} : { types: [...first.types] as never }),
              ...(first.subtypes === undefined ? {} : { subtypes: [...first.subtypes] }),
            },
            ...(first.from === undefined ? {} : { from: [...first.from] }),
            alternative: first.alternative,
            ...(first.unlimited === true ? { unlimited: true as const } : {}),
          },
        },
      ],
      rule: ability.rule,
    };
  }
  // CR 702.74a, 118.9: "Elemental permanent spells you cast from your hand gain evoke {4} as you cast them."

  if (isSpellEvokeStatic(first)) return lowerSpellEvokeStatic(ability);
  // CR 702.152a, 118.9: "Each creature spell you cast with mana value 4 or greater has blitz. The blitz cost is equal to its mana cost."
  if (isSpellBlitzStatic(first)) return lowerSpellBlitzStatic(ability);
  // CR 702.152a, 601.2f: "Blitz costs you pay cost {1} less for each time you've cast your commander from the command zone this game."
  if (isBlitzCostReductionStatic(first)) return lowerBlitzCostReductionStatic(ability, ctx);
  // CR 903.8, 601.2f: "Your commander costs {1} less to cast for each time it's been cast from the command zone this game."
  if (isCommanderCostReductionStatic(first)) return lowerCommanderCostReductionStatic(ability);
  // CR 702.175a, 613.1f: "Creature spells you cast gain offspring {2} as you cast them."
  if (isSpellOffspringStatic(first)) return lowerSpellOffspringStatic(ability);
  // CR 702.56a, 613.1f: "Artifact spells you cast have replicate {2}{U}."
  if (isSpellReplicateStatic(first)) return lowerSpellOffspringStatic(ability);
  // Issue 133 (CR 704.5j, 613.1d, 702.141a): the legend rule that does not apply, a chosen type for groups, Encore for the cards of a graveyard.
  if (isSliverLordStatic(first)) return lowerSliverLordStatic(ability);
  // The Master, Multiplied (CR 101.2): the creature tokens a player's own triggered abilities can't sacrifice or exile.
  if (first.kind === 'tokensSafeFromOwnTriggers') {
    return {
      ok: true,
      value: [{ kind: 'static', static: { kind: 'creatureTokensSafeFromOwnTriggers' } }],
      rule: ability.rule,
    };
  }
  // CR 702.34a, 118.9, 613.1f: "Each instant and sorcery card in your graveyard has flashback. The flashback cost is equal to that card's mana cost."
  if (isGraveyardFlashbackStatic(first)) return lowerGraveyardFlashbackStatic(ability, ctx);
  // CR 702.94a, 702.138a, 118.9: "Each enchantment card in your hand has miracle. Its miracle cost is equal to its mana cost reduced by {4}.", the escape of a graveyard.
  if (isManaCostKeywordGrantStatic(first)) return lowerManaCostKeywordGrantStatic(ability, ctx);
  // Desert Bloom deck, group G5 (Dune Chanter, CR 613.1d): "Lands you control and land cards you own that aren't on the battlefield are Deserts in addition to their other types."
  if (statement.subject.alsoCardsYouOwnOffBattlefield === true) {
    return lowerGroupAndCardsOffBattlefield(ability, ctx);
  }
  // Miracle Worker deck (Secret Arcade, CR 613.1d): "Nonland permanents you control and permanent spells you control are enchantments in addition to their other types."
  if (statement.subject.alsoPermanentSpellsYouControl === true) {
    return lowerPermanentsAndPermanentSpells(ability, ctx);
  }
  const parts: IrStaticPart[] = [
    { subject: statement.subject, effects: statement.effects },
    ...(statement.also ?? []),
  ];
  // Stage P67 (D-220, CR 603.2d): "If a triggered ability of a Shaman or another Wizard you control triggers, that ability triggers an additional time."
  if (first.kind === 'doubleTriggers') {
    // Cloud: the one doubling with a condition ("As long as ~ is equipped, ...") is that of its own abilities and its Equipment's.
    if (
      more.length > 0 ||
      (statement.condition !== undefined && first.equipmentToo !== true) ||
      statement.also !== undefined
    ) {
      return failure(ability);
    }
    const blocked = missingFeatures([
      'ability:static',
      'static:doubleTriggers',
      ...(statement.option === undefined ? [] : (['condition:chosenOption'] as const)),
    ]);
    if (blocked.length > 0) return failure(ability, blocked);
    const subject = subjectOf(statement.subject, ctx);
    if (!subject.ok) return subject;
    if (first.equipmentToo === true) {
      if (subject.value.kind !== 'this') return failure(ability);
      if (statement.condition === undefined) return failure(ability);
      const lowered = lowerCondition(statement.condition, false, ctx);
      if (!lowered.ok) return lowered;
      return {
        ok: true,
        value: [
          {
            kind: 'static',
            static: { kind: 'doubleTriggers', subject: subject.value, equipmentToo: true },
            condition: lowered.value,
          },
        ],
        rule: ability.rule,
      };
    }
    if (subject.value.kind !== 'filter' && subject.value.kind !== 'attached')
      return failure(ability);
    if (first.causeEntersOrLeaves === true) {
      return {
        ok: true,
        value: [
          {
            kind: 'static',
            static: {
              kind: 'doubleTriggers',
              subject: subject.value,
              cause: {
                kind: 'permanentEntersOrLeaves',
                supertypes: ['legendary'],
                types: ['artifact'],
              },
            },
          },
        ],
        rule: ability.rule,
      };
    }
    if (first.causeDies === true || first.spellsToo === true) {
      return {
        ok: true,
        value: [
          {
            kind: 'static',
            static: {
              kind: 'doubleTriggers',
              subject: subject.value,
              ...(first.causeDies === true ? { cause: { kind: 'creatureDies' as const } } : {}),
              ...(first.spellsToo === true ? { spellsToo: true as const } : {}),
            },
          },
        ],
        rule: ability.rule,
      };
    }
    // Stage P71 (D-339, CR 603.2d): "If you casting or copying an instant or sorcery spell causes a triggered ability of a permanent you control to trigger,
    // that ability triggers an additional time." The spell the cast or copy must name.
    // Issue 81 (Windcrag Siege, "• Mardu — ..."): linked to the option the permanent chose as it entered (CR 607.2d).
    const linked =
      statement.option === undefined
        ? {}
        : { condition: { kind: 'chosenOption' as const, option: statement.option } };
    if (first.cause !== undefined) {
      const spell = lowerFilter(first.cause);
      if (!spell.ok) return spell;
      return {
        ok: true,
        value: [
          {
            kind: 'static',
            static: {
              kind: 'doubleTriggers',
              subject: subject.value,
              cause: { kind: 'castOrCopySpell', spell: spell.value },
            },
            ...linked,
          },
        ],
        rule: ability.rule,
      };
    }
    if (first.causeEnters === true) {
      return {
        ok: true,
        value: [
          {
            kind: 'static',
            static: {
              kind: 'doubleTriggers',
              subject: subject.value,
              cause: {
                kind: 'permanentEnters',
                ...(first.causeEntersTypes === undefined
                  ? {}
                  : { entering: first.causeEntersTypes as CardType[] }),
                ...(first.causeEntersLandOr === undefined
                  ? {}
                  : {
                      matching: {
                        controller: 'you' as const,
                        anyOf: [
                          { types: ['land' as const] },
                          { subtypes: [first.causeEntersLandOr] },
                        ],
                      },
                    }),
              },
            },
            ...linked,
          },
        ],
        rule: ability.rule,
      };
    }
    if (first.causeCombatDamage === true) {
      return {
        ok: true,
        value: [
          {
            kind: 'static',
            static: {
              kind: 'doubleTriggers',
              subject: subject.value,
              cause: { kind: 'creatureDealsCombatDamageToPlayer' },
            },
            ...linked,
          },
        ],
        rule: ability.rule,
      };
    }
    if (first.causeDealtDamage === true) {
      return {
        ok: true,
        value: [
          {
            kind: 'static',
            static: {
              kind: 'doubleTriggers',
              subject: subject.value,
              cause: { kind: 'creatureDealtDamage' },
            },
            ...linked,
          },
        ],
        rule: ability.rule,
      };
    }
    if (first.causeDrawn === true) {
      return {
        ok: true,
        value: [
          {
            kind: 'static',
            static: {
              kind: 'doubleTriggers',
              subject: subject.value,
              cause: { kind: 'cardDrawn' },
            },
            ...linked,
          },
        ],
        rule: ability.rule,
      };
    }
    if (first.causeTurnedFaceUp === true) {
      return {
        ok: true,
        value: [
          {
            kind: 'static',
            static: {
              kind: 'doubleTriggers',
              subject: subject.value,
              cause: { kind: 'permanentTurnedFaceUp' },
            },
            ...linked,
          },
        ],
        rule: ability.rule,
      };
    }
    if (first.causeAttacks === true) {
      return {
        ok: true,
        value: [
          {
            kind: 'static',
            static: {
              kind: 'doubleTriggers',
              subject: subject.value,
              cause:
                first.causeAttacksYou === true
                  ? { kind: 'creatureAttacks', byYou: true }
                  : { kind: 'creatureAttacks' },
            },
            ...linked,
          },
        ],
        rule: ability.rule,
      };
    }
    return {
      ok: true,
      value: [
        {
          kind: 'static',
          static: { kind: 'doubleTriggers', subject: subject.value },
          ...linked,
        },
      ],
      rule: ability.rule,
    };
  }
  // K'rrik, Son of Yawgmoth (CR 107.4f, 118.3): "For each {B} in a cost, you may pay 2 life rather than pay that mana."
  if (first.kind === 'payLifeForColoredMana') return lowerPayLifeForColoredMana(ability, first);
  // Hashaton deck group 6 (D-377, CR 702.16): "You and creatures you control have protection from the chosen card type."
  if (first.kind === 'playerProtection') return lowerPlayerProtection(ability, ctx);
  // Issue 145 (Shalai, Voice of Plenty, CR 702.11b): "You, planeswalkers you control, and other creatures you control have hexproof."
  if (first.kind === 'playerHexproof' && statement.also !== undefined) {
    return lowerPlayerHexproofGroups(ability, ctx);
  }
  // Stage P33 (D-150): the protections of a player, damage prevented to ~, a card that can't be cast early, permanents that enter with counters.
  if (isAngelStatic(first)) return lowerAngelStatic(ability, ctx);
  // "~ costs {3} less to cast if you control a creature with power 4 or greater." (stage P38, D-182, CR 601.2f): the spell's own reduction, with
  // a condition the engine reads as the total cost is determined (not by `derive`, so it may compare a power).
  if (first.kind === 'costReduction' && statement.condition !== undefined) {
    // Gran-Gran (CR 601.2f, 604.2): "Noncreature spells you cast cost {1} less to cast as long as ...": the reduction of a permanent, its condition read as the cost is determined.
    const ofSelf = statement.subject.det === 'self';
    if (
      more.length > 0 ||
      (!ofSelf && statement.subject.det !== 'each') ||
      first.thisWay !== undefined ||
      first.colors !== undefined
    ) {
      return failure(ability);
    }
    const lowered = lowerCondition(statement.condition, false, ctx);
    if (!lowered.ok) return lowered;
    const condition = lowered.value;
    const missing = missingFeatures([
      ofSelf ? 'ability:selfCostReducedIf' : 'ability:staticCondition',
    ]);
    if (missing.length > 0) return failure(ability, missing);
    const reduction = lowerCostReduction(ability, first.amount, ctx);
    if (!reduction.ok) return reduction;
    return {
      ok: true,
      value: reduction.value.map((a): Ability => ({ ...a, condition }) as Ability),
      rule: reduction.rule,
    };
  }
  // "You may cast ~ as though it had flash. If you cast it any time a sorcery couldn't have been cast, the controller of the permanent it becomes sacrifices it at the beginning of the
  // next cleanup step." (Necromancy, CR 601.3b, 307.1, 603.7, 514.3a): the spell's own permission and its rider; no condition, nothing after it.
  if (first.kind === 'selfFlashSacrificeAtCleanup' && statement.subject.det === 'self') {
    if (more.length > 0 || statement.condition !== undefined || statement.also !== undefined) {
      return failure(ability);
    }
    const missing = missingFeatures([
      'ability:static',
      'static:castAsThoughFlash',
      'ability:flashSacrificeRider',
    ]);
    if (missing.length > 0) return failure(ability, missing);
    return {
      ok: true,
      value: [
        {
          kind: 'static',
          static: {
            kind: 'castAsThoughFlash',
            spells: { kind: 'this' },
            sacrificeIfCastAtInstantSpeed: true,
          },
        },
      ],
      rule: ability.rule,
    };
  }
  // "You may cast ~ as though it had flash by tapping three untapped creatures you control with flying in addition to paying its other costs." (Tegwyll's Scouring, CR 601.3b, 601.2h): the
  // spell's own permission and the permanents it has the caster tap; no condition, nothing after it.
  if (first.kind === 'selfFlashByTapping' && statement.subject.det === 'self') {
    if (more.length > 0 || statement.condition !== undefined || statement.also !== undefined) {
      return failure(ability);
    }
    const missing = missingFeatures([
      'ability:static',
      'static:castAsThoughFlash',
      'ability:flashTapCost',
    ]);
    if (missing.length > 0) return failure(ability, missing);
    // The tapping is read as the cost of an ordinary ability is (the permanents are the caster's own, CR 118.3).
    const cost = lowerCost(first.cost, { ordinary: true });
    if (!cost.ok) return cost;
    if (cost.value.kind !== 'tapPermanents') return failure(ability);
    return {
      ok: true,
      value: [
        {
          kind: 'static',
          static: {
            kind: 'castAsThoughFlash',
            spells: { kind: 'this' },
            instantSpeedTap: { filter: cost.value.filter, count: cost.value.count },
          },
        },
      ],
      rule: ability.rule,
    };
  }
  // "You may cast ~ as though it had flash if you pay {2} more to cast it." (Rout, CR 601.3b, 601.2f): the spell's own permission and the mana it costs; no condition, nothing after it.
  if (first.kind === 'selfFlashIfPayMore' && statement.subject.det === 'self') {
    if (more.length > 0 || statement.condition !== undefined || statement.also !== undefined) {
      return failure(ability);
    }
    const missing = missingFeatures([
      'ability:static',
      'static:castAsThoughFlash',
      'ability:flashManaCost',
    ]);
    if (missing.length > 0) return failure(ability, missing);
    return {
      ok: true,
      value: [
        {
          kind: 'static',
          static: {
            kind: 'castAsThoughFlash',
            spells: { kind: 'this' },
            instantSpeedMana: [{ kind: 'mana', symbols: first.cost }],
          },
        },
      ],
      rule: ability.rule,
    };
  }
  // "You may cast ~ as though it had flash if it targets a commander." (Danitha deck, D-408, CR 601.3b, 601.3d): the spell's own permission, with the condition
  // the engine reads as the spell is cast.
  if (first.kind === 'castAsThoughFlash' && statement.subject.det === 'self') {
    if (more.length > 0 || statement.condition === undefined) return failure(ability);
    const lowered = lowerCondition(statement.condition, false, ctx);
    if (!lowered.ok) return lowered;
    const missing = missingFeatures(['ability:static', 'static:castAsThoughFlash']);
    if (missing.length > 0) return failure(ability, missing);
    return {
      ok: true,
      value: [
        {
          kind: 'static',
          static: { kind: 'castAsThoughFlash', spells: { kind: 'this' } },
          condition: lowered.value,
        },
      ],
      rule: ability.rule,
    };
  }
  // "During each opponent's end step, you may cast spells as though they had flash." (Revenant Recon deck, CR 513.1, 601.3b): a permanent's permission with the condition
  // the engine reads where the permission is used.
  if (first.kind === 'castAsThoughFlash' && statement.condition?.test.kind === 'opponentsEndStep') {
    if (more.length > 0 || statement.also !== undefined) return failure(ability);
    return lowerOwnStatic(ability, first, ctx);
  }
  // "Activated abilities of creature cards in your graveyard cost {1} less to activate." (Gisa group 4, D-461, CR 601.2f, 118.7, 113.6b).
  if (first.kind === 'graveyardAbilityCostReduction')
    return lowerGraveyardAbilityCostReduction(ability, first, more.length, ctx);
  if (statement.condition === undefined) {
    if (parts.length > 1) return failure(ability);
  } else {
    // The text is about this permanent: "it" in "as long as it's untapped" is `~` (CR 611.3a).
    // D-287: this is the one condition `paired` is read in (`lowerCondition`).
    ctx.staticCondition = true;
    ctx.staticSubjectIsSelf = parts.every((part) => part.subject.det === 'self');
    ctx.staticSubjectIsAttached = parts.every(
      (part) => part.subject.det === 'equipped' || part.subject.det === 'enchanted',
    );
    const lowered = lowerCondition(statement.condition, true, ctx);
    ctx.staticCondition = false;
    ctx.staticSubjectIsSelf = false;
    ctx.staticSubjectIsAttached = false;
    if (!lowered.ok) return lowered;
    const condition = lowered.value;
    // D-133, CR 613.8: the condition of a static ability is read where no layer 7 effect changes it, so it names no
    // keyword (layer 6) and no power or toughness.
    if (conditionNamesLayerValue(condition)) return failure(ability);
    const missing = missingFeatures(['ability:staticCondition']);
    if (missing.length > 0) return failure(ability, missing);
    const abilities: Ability[] = [];
    for (const part of parts) {
      // The play rules that take a condition: the attack tax, read where the attack is declared, and the lands played from the top of the library, read as a land is played.
      const [only] = part.effects;
      // "As long as ~ is attached to a creature, you may play lands and cast spells from the top of your library." (The Reality Chip): both permissions, with the condition.
      if (isPlayFromTopPair(part.effects)) {
        const both = lowerPlayFromTop(ability, part, condition);
        if (!both.ok) return both;
        abilities.push(...both.value);
        continue;
      }
      // "As long as ~ is attached to a creature, you may cast creature spells from the top of your library." (Summoning Materia).
      if (only?.kind === 'castFromTop' && part.effects.length === 1) {
        const cast = lowerConditionalCastFromTop(ability, part, only, condition);
        if (!cast.ok) return cast;
        abilities.push(...cast.value);
        continue;
      }
      // "As long as you have seven or more cards in hand, you may pay {0} rather than pay cycling costs." (New Perspectives): read as the cycling ability is activated.
      if (only?.kind === 'cyclingCostReplacement' && part.effects.length === 1) {
        const blocked = missingFeatures(['static:cyclingCostReplacement']);
        if (blocked.length > 0) return failure(ability, blocked);
        abilities.push({
          kind: 'static',
          static: {
            kind: 'cyclingCostReplacement',
            cost: only.cost,
            ...(only.firstEachTurn === true ? { firstEachTurn: true as const } : {}),
          },
          condition,
        });
        continue;
      }
      // "As long as ~'s power is even, you may cast noncreature spells as though they had flash." (Kianne, Corrupted Memory).
      if (only?.kind === 'castAsThoughFlash' && part.effects.length === 1) {
        const flash = lowerConditionalFlash(ability, part, only, condition);
        if (!flash.ok) return flash;
        abilities.push(...flash.value);
        continue;
      }
      if (only !== undefined && isPlayRule(only)) {
        if (
          part.effects.length > 1 ||
          (only.kind !== 'attackTax' &&
            only.kind !== 'playLandsFromTopOfLibrary' &&
            // Tinybones, Bauble Burglar (CR 611.3a): "During your turn, you may play cards you don't own with stash counters on them from exile, ...", read where the card is played.
            !(only.kind === 'playFromExiledByYou' && only.notOwned === true))
        )
          return failure(ability);
        const lowered = lowerPlayRule(ability, only, ctx);
        if (!lowered.ok) return lowered;
        abilities.push(...lowered.value.map((a): Ability => ({ ...a, condition }) as Ability));
        continue;
      }
      const done = lowerPart(part, ability, condition, ctx);
      if (!done.ok) return done;
      abilities.push(...done.value);
    }
    return { ok: true, value: abilities, rule: ability.rule };
  }
  // "Spells your opponents cast that target ~ cost {2} more to cast." (First Flight deck, D-149, CR 601.2f).
  if (isCostIncrease(first)) return more.length > 0 ? failure(ability) : lowerCostIncrease(ability);
  // "Abilities your opponents activate that target a Merfolk you control cost {2} more to activate." (Kopala, Warden of Waves, CR 601.2f, 602.2b).
  if (isAbilityCostIncrease(first)) {
    return more.length > 0 ? failure(ability) : lowerAbilityCostIncrease(ability);
  }
  // "During your turn, spells your opponents cast cost {1} more to cast and abilities your opponents activate cost {1} more to activate unless they're mana abilities." (Tithe Taker).
  if (first.kind === 'duringYourTurnTax') return lowerDuringYourTurnTax(ability, first.amount);
  if (first.kind === 'costReduction') {
    // Thryx, the Sudden Storm: "... cost {1} less to cast and can't be countered." (CR 101.2, 701.6a).
    if (more.length === 1 && more[0]?.kind === 'spellsCantBeCountered') {
      return lowerReductionUncounterable(ability, first, ctx);
    }
    // Radagast of Rhosgobel: "... costs {2} less to cast and can be cast as though it had flash." (CR 601.3b, 702.8a).
    if (more.length === 1 && more[0]?.kind === 'castAsThoughFlash') {
      return lowerReductionWithFlash(ability, first, more[0], ctx);
    }
    if (more.length > 0) return failure(ability);
    if (first.colors !== undefined) {
      return lowerColorCostReduction(ability, first.colors, first.payLife);
    }
    return lowerCostReduction(
      ability,
      first.amount,
      ctx,
      first.inCommandZone,
      first.thisWay,
      first.perChosenColor,
    );
  }
  // "Equip abilities you activate that target enchanted creature cost {3} less to activate." (Danitha group 3, D-428, CR 601.2f, 602.2b, 702.6a).
  // "Spells you cast have ripple 4." (Thrumming Stone, CR 702.60a): ripple is a trigger of casting a spell, so the permanent has that trigger.
  if (first.kind === 'spellsHaveRipple') {
    const { statement } = ability;
    if (more.length > 0 || statement.condition !== undefined || statement.also !== undefined) {
      return failure(ability);
    }
    const blocked = missingFeatures(['ability:triggered', 'effect:lookAtTop']);
    if (blocked.length > 0) return failure(ability, blocked);
    return {
      ok: true,
      value: [
        {
          kind: 'triggered',
          trigger: { kind: 'castSpell', filter: { stackKind: 'spell' }, by: 'you' },
          optional: true,
          effect: {
            kind: 'lookAtTop',
            count: first.count,
            revealAll: true,
            take: {
              filter: {},
              max: 1,
              to: 'castFree',
              castAny: true,
              sameNameAsSubject: true,
            },
            rest: 'bottomChosen',
          },
        },
      ],
      rule: ability.rule,
    };
  }
  if (first.kind === 'abilityCostReduction')
    return lowerAbilityCostReduction(ability, first, more.length, ctx);
  // "Boast abilities you activate cost {1} less to activate for each Dragon you control." (Draconic Destruction group 4, Dragonkin Berserker, CR 702.142a, 601.2f, 602.2b).
  if (first.kind === 'boastAbilityCostReduction') {
    const { statement } = ability;
    if (more.length > 0 || statement.condition !== undefined || statement.also !== undefined) {
      return failure(ability);
    }
    const blocked = missingFeatures(['ability:static', 'static:abilityCostReduction']);
    if (blocked.length > 0) return failure(ability, blocked);
    const amount = lowerAmount(first.amount, ctx, ability.rule);
    if (!amount.ok) return amount;
    return {
      ok: true,
      value: [
        {
          kind: 'static',
          static: { kind: 'abilityCostReduction', abilities: 'boast', amount: amount.value },
        },
      ],
      rule: ability.rule,
    };
  }
  // "Cycling abilities you activate cost {1} less to activate." (Timeless Wisdom deck, Fluctuator, CR 702.29a, 601.2f, 602.2b).
  if (first.kind === 'cyclingAbilityCostReduction') {
    const { statement } = ability;
    if (more.length > 0 || statement.condition !== undefined || statement.also !== undefined) {
      return failure(ability);
    }
    const blocked = missingFeatures(['ability:static', 'static:abilityCostReduction']);
    if (blocked.length > 0) return failure(ability, blocked);
    return {
      ok: true,
      value: [
        {
          kind: 'static',
          static: { kind: 'abilityCostReduction', abilities: 'cycling', amount: first.amount },
        },
      ],
      rule: ability.rule,
    };
  }
  // "Ninjutsu abilities you activate cost {1} less to activate." (Silver-Fur Master, CR 702.49a, 601.2f, 602.2b).
  if (first.kind === 'ninjutsuAbilityCostReduction') {
    const { statement } = ability;
    if (more.length > 0 || statement.condition !== undefined || statement.also !== undefined) {
      return failure(ability);
    }
    const blocked = missingFeatures(['ability:static', 'static:abilityCostReduction']);
    if (blocked.length > 0) return failure(ability, blocked);
    return {
      ok: true,
      value: [
        {
          kind: 'static',
          static: { kind: 'abilityCostReduction', abilities: 'ninjutsu', amount: first.amount },
        },
      ],
      rule: ability.rule,
    };
  }
  // "Unlock costs you pay cost {1} less." (Inquisitive Glimmer, CR 709.5e, 601.2f).
  if (first.kind === 'unlockCostReduction') {
    const { statement } = ability;
    if (more.length > 0 || statement.condition !== undefined || statement.also !== undefined) {
      return failure(ability);
    }
    const blocked = missingFeatures(['ability:static', 'static:abilityCostReduction']);
    if (blocked.length > 0) return failure(ability, blocked);
    return {
      ok: true,
      value: [
        {
          kind: 'static',
          static: { kind: 'abilityCostReduction', abilities: 'unlock', amount: first.amount },
        },
      ],
      rule: ability.rule,
    };
  }
  // "You may pay {1} rather than pay the cycling cost of the first card you cycle each turn." (Timeless Wisdom deck, Gavi, Nest Warden, CR 702.29a, 118.9).
  if (first.kind === 'cyclingCostReplacement') {
    const { statement } = ability;
    if (more.length > 0 || statement.condition !== undefined || statement.also !== undefined) {
      return failure(ability);
    }
    const blocked = missingFeatures(['ability:static', 'static:cyclingCostReplacement']);
    if (blocked.length > 0) return failure(ability, blocked);
    return {
      ok: true,
      value: [
        {
          kind: 'static',
          static: {
            kind: 'cyclingCostReplacement',
            cost: first.cost,
            ...(first.firstEachTurn === true ? { firstEachTurn: true as const } : {}),
          },
        },
      ],
      rule: ability.rule,
    };
  }
  // "The first activated ability you activate during your turn that targets a creature you control costs {2} less to activate." (Limit Break deck, Professor Hojo, CR 601.2f, 602.2b).
  if (first.kind === 'firstTargetingAbilityCostReduction') {
    const { statement } = ability;
    if (more.length > 0 || statement.condition !== undefined || statement.also !== undefined) {
      return failure(ability);
    }
    const blocked = missingFeatures(['ability:static', 'static:abilityCostReduction']);
    if (blocked.length > 0) return failure(ability, blocked);
    return {
      ok: true,
      value: [
        {
          kind: 'static',
          static: {
            kind: 'abilityCostReduction',
            abilities: 'firstTargetingYourCreature',
            amount: first.amount,
          },
        },
      ],
      rule: ability.rule,
    };
  }
  // "Plotting cards from your hand costs {2} less." (Doc Aurlock, Grizzled Genius, CR 702.170a).
  if (first.kind === 'payAnyManaForCounters') {
    // Chorus of the Conclave (CR 118.8, 601.2b): the optional cost for the creature spells of the controller.
    if (more.length > 0 || statement.condition !== undefined || statement.also !== undefined) {
      return failure(ability);
    }
    const blocked = missingFeatures(['ability:static', 'static:payAnyManaForCounters']);
    if (blocked.length > 0) return failure(ability, blocked);
    const spells = lowerFilter(statement.subject);
    if (!spells.ok) return spells;
    return {
      ok: true,
      value: [{ kind: 'static', static: { kind: 'payAnyManaForCounters', spells: spells.value } }],
      rule: ability.rule,
    };
  }
  if (first.kind === 'plotCostReduction') {
    const { statement } = ability;
    if (more.length > 0 || statement.condition !== undefined || statement.also !== undefined) {
      return failure(ability);
    }
    const blocked = missingFeatures(['ability:static', 'static:plotCostReduction']);
    if (blocked.length > 0) return failure(ability, blocked);
    return {
      ok: true,
      value: [{ kind: 'static', static: { kind: 'plotCostReduction', amount: first.amount } }],
      rule: ability.rule,
    };
  }
  // "The top card of your library has plot. ..." and "You may plot nonland cards from the top of your library." (Fblthp, Lost on the Range, CR 702.170a, 702.170f).
  if (first.kind === 'topCardHasPlotOfManaCost' || first.kind === 'plotFromTopOfLibrary') {
    const { statement } = ability;
    if (more.length > 0 || statement.condition !== undefined || statement.also !== undefined) {
      return failure(ability);
    }
    const blocked = missingFeatures(['ability:static', `static:${first.kind}`]);
    if (blocked.length > 0) return failure(ability, blocked);
    return {
      ok: true,
      value: [{ kind: 'static', static: { kind: first.kind } }],
      rule: ability.rule,
    };
  }
  // "The first card you foretell each turn costs {0} to foretell." (Ranar the Ever-Watchful, CR 702.143a, 116.2h).
  if (first.kind === 'firstForetellFree') {
    const { statement } = ability;
    if (more.length > 0 || statement.condition !== undefined || statement.also !== undefined) {
      return failure(ability);
    }
    const blocked = missingFeatures(['ability:static', 'static:firstForetellFree']);
    if (blocked.length > 0) return failure(ability, blocked);
    return {
      ok: true,
      value: [{ kind: 'static', static: { kind: 'firstForetellFree' } }],
      rule: ability.rule,
    };
  }
  // "Foretelling cards from your hand costs {1} less and can be done on any player's turn." (Cosmos Charger, CR 702.143a, 118.7a).
  if (first.kind === 'foretellActionBoost') {
    const { statement } = ability;
    if (more.length > 0 || statement.condition !== undefined || statement.also !== undefined) {
      return failure(ability);
    }
    const blocked = missingFeatures(['ability:static', 'static:foretellActionBoost']);
    if (blocked.length > 0) return failure(ability, blocked);
    return {
      ok: true,
      value: [
        {
          kind: 'static',
          static: { kind: 'foretellActionBoost', amount: first.amount, anyTurn: true },
        },
      ],
      rule: ability.rule,
    };
  }
  // "Enchanted creature can't attack or block unless its controller pays {3}." and "Activated abilities of enchanted creature cost {3} more to activate." (Oppressive Rays, issue 1165).
  if (isAttachedTax(first)) return lowerAttachedTax(ability, first, more.length);
  // "Activated abilities of Foods you control cost {1} less to activate." (Food and Fellowship deck, group B, CR 601.2f, 602.2b, 118.7).
  if (first.kind === 'permanentAbilityCostReduction')
    return lowerPermanentAbilityCostReduction(ability, first, more.length);
  // "Activated abilities of creatures you control cost {X} less to activate, where X is ~'s power. ..." (issue 345, Agatha of the Vile Cauldron, CR 601.2f, 118.7).
  if (first.kind === 'creatureAbilityCostReductionByPower') {
    const { statement } = ability;
    if (more.length > 0 || statement.condition !== undefined || statement.also !== undefined) {
      return failure(ability);
    }
    const blocked = missingFeatures(['ability:static', 'static:abilityCostReduction']);
    if (blocked.length > 0) return failure(ability, blocked);
    return {
      ok: true,
      value: [
        {
          kind: 'static',
          static: {
            kind: 'abilityCostReduction',
            abilities: 'ofObjects',
            objects: { zone: 'battlefield', types: ['creature'], controller: 'you' },
            amount: { kind: 'powerOf', of: { kind: 'this' } },
            minTotal: 1,
          },
        },
      ],
      rule: ability.rule,
    };
  }
  // "Strive — ~ costs {2}{R} more to cast for each target beyond the first." (Prismari group 1, D-641, CR 601.2f).
  if (first.kind === 'costPerExtraTarget') {
    if (
      more.length > 0 ||
      statement.condition !== undefined ||
      statement.also !== undefined ||
      statement.subject.det !== 'self'
    ) {
      return failure(ability);
    }
    const blocked = missingFeatures(['ability:static', 'static:costPerExtraTarget']);
    if (blocked.length > 0) return failure(ability, blocked);
    return {
      ok: true,
      value: [
        {
          kind: 'static',
          static: {
            kind: 'costPerExtraTarget',
            cost: [{ kind: 'mana', symbols: [...first.cost] }],
          },
        },
      ],
      rule: ability.rule,
    };
  }
  if (
    first.kind === 'additionalCost' ||
    first.kind === 'freeCast' ||
    first.kind === 'lifeAlternative' ||
    first.kind === 'exileHandAlternative' ||
    first.kind === 'manaAlternative'
  ) {
    return failure(ability);
  }
  if (
    first.kind === 'castAsThoughFlash' ||
    first.kind === 'takeFromLinkedExile' ||
    first.kind === 'grantActivatedAbilitiesOfTopCard' ||
    first.kind === 'opponentsCantCastSpells' ||
    first.kind === 'playersCantCastSpells' ||
    first.kind === 'opponentsCantAttack' ||
    first.kind === 'castLimitPerTurn'
  ) {
    if (more.length > 0) return failure(ability);
    return lowerOwnStatic(ability, first, ctx);
  }
  // "As long as ~ isn't on the battlefield, it's a 1/1 Insect creature in addition to its other types." (Death Toll deck, group C, Grist, the Hunger Tide; CR 604.3).
  if (first.kind === 'creatureOffBattlefield') {
    if (more.length > 0 || statement.subject.det !== 'self' || statement.condition !== undefined) {
      return failure(ability);
    }
    const missing = missingFeatures(['ability:static', ...needsOf(first)]);
    if (missing.length > 0) return failure(ability, missing);
    // The creature types are the CR 205.3m list: a word that is none is not read.
    if (first.subtypes.some((type) => !CREATURE_TYPES.has(type))) return failure(ability);
    return {
      ok: true,
      value: [
        {
          kind: 'static',
          static: {
            kind: 'creatureOffBattlefield',
            power: first.power,
            toughness: first.toughness,
            subtypes: [...first.subtypes],
          },
        },
      ],
      rule: ability.rule,
    };
  }
  // "If this card is in your opening hand, you may begin the game with it on the battlefield." (CR 103.6): the card's own pregame option.
  if (first.kind === 'beginGameOnBattlefield') {
    if (more.length > 0 || statement.subject.det !== 'self' || statement.condition !== undefined) {
      return failure(ability);
    }
    const missing = missingFeatures(['ability:static', ...needsOf(first)]);
    if (missing.length > 0) return failure(ability, missing);
    return {
      ok: true,
      value: [
        {
          kind: 'static',
          static: {
            kind: 'beginGameOnBattlefield',
            ...(first.notStartingPlayer === true ? { notStartingPlayer: true as const } : {}),
            ...(first.counter === undefined
              ? {}
              : { counter: { counter: first.counter, count: 1 } }),
            ...(first.exileFromHand === true ? { exileFromHand: true as const } : {}),
          },
        },
      ],
      rule: ability.rule,
    };
  }
  if (first.kind === 'noMaxHandSize') {
    const { det } = statement.subject;
    if (more.length > 0 || (det !== 'you' && det !== 'eachPlayer')) return failure(ability);
    return lowerNoMaximum(ability, det === 'eachPlayer');
  }
  if (first.kind === 'maxHandSize') {
    if (more.length > 0 || statement.subject.det !== 'you') return failure(ability);
    return lowerMaximumHandSize(ability, first.size);
  }
  if (first.kind === 'maxHandSizeReduced') {
    if (more.length > 0 || statement.condition !== undefined || statement.subject.det !== 'you') {
      return failure(ability);
    }
    const missing = missingFeatures(['ability:static', ...needsOf(first)]);
    if (missing.length > 0) return failure(ability, missing);
    return {
      ok: true,
      value: [{ kind: 'static', static: { kind: 'maximumHandSizeReduced', amount: first.amount } }],
      rule: ability.rule,
    };
  }
  if (first.kind === 'opponentsMaxHandSizeReduced') {
    if (more.length > 0 || statement.condition !== undefined) return failure(ability);
    const missing = missingFeatures(['ability:static', ...needsOf(first)]);
    if (missing.length > 0) return failure(ability, missing);
    return {
      ok: true,
      value: [
        {
          kind: 'static',
          static: { kind: 'opponentsMaximumHandSizeReduced', amount: first.amount },
        },
      ],
      rule: ability.rule,
    };
  }
  // "Your devotion to each color and each combination of colors is increased by one." (Altar of the Pantheon, CR 700.5): the controller's own devotion.
  if (first.kind === 'devotionBonus') {
    if (more.length > 0 || statement.subject.det !== 'you' || statement.condition !== undefined) {
      return failure(ability);
    }
    const missing = missingFeatures(['ability:static', ...needsOf(first)]);
    if (missing.length > 0) return failure(ability, missing);
    return {
      ok: true,
      value: [{ kind: 'static', static: { kind: 'devotionBonus', amount: first.amount } }],
      rule: ability.rule,
    };
  }
  if (isPlayRule(first)) {
    // Stage P24, D-125: a statement of one effect whose subject is the rule's own (a player, `~`, creatures).
    if (more.length > 0) return failure(ability);
    return lowerPlayRule(ability, first, ctx);
  }
  return lowerPart(parts[0] as IrStaticPart, ability, undefined, ctx);
}

/**
 * "You may cast artifact spells as though they had flash." (stage P31, D-140, CR 601.3b): the controller's permission, the spells named
 * as they are cast (their card types, colors, ...; `controller: 'you'`, the permission is the controller's). "As long as a card exiled
 * with ~ is a creature card, ~ has the power, toughness, and creature types of the last creature card exiled with it." (CR 607.2a): the
 * permanent's own, reading what its linked ability exiled (the face's exile is marked `linked` by `parseFaceText`).
 */
function lowerOwnStatic(
  ability: Static,
  effect: Extract<
    IrStaticEffect,
    {
      kind:
        | 'castAsThoughFlash'
        | 'takeFromLinkedExile'
        | 'grantActivatedAbilitiesOfTopCard'
        | 'opponentsCantCastSpells'
        | 'playersCantCastSpells'
        | 'opponentsCantAttack'
        | 'castLimitPerTurn';
    }
  >,
  ctx: LowerContext,
): LowerResult<readonly Ability[]> {
  const { subject } = ability.statement;
  const missing = missingFeatures(['ability:static', ...needsOf(effect)]);
  if (missing.length > 0) return failure(ability, missing);
  const noun = (filter: IrNoun['filter']): IrNoun => ({
    kind: 'noun',
    det: 'a',
    filter,
    upTo: false,
    plural: false,
    other: false,
    span: ability.span,
    rule: ability.rule,
  });
  if (effect.kind === 'opponentsCantCastSpells') {
    // D-282: "Your opponents can't cast spells with mana value 3 or less": the engine reads the filter against the spell on the stack, so it names no zone.
    if (subject.det !== 'you' || ability.statement.condition !== undefined) return failure(ability);
    const { zone, stackKind, ...described } = effect.spells;
    void zone;
    void stackKind;
    const spells = lowerFilter(noun(described));
    if (!spells.ok) return spells;
    return {
      ok: true,
      value: [
        {
          kind: 'static',
          static: {
            kind: 'opponentsCantCastSpells',
            spells: spells.value,
            ...(effect.during === undefined ? {} : { during: effect.during }),
            ...(effect.casters === undefined ? {} : { casters: effect.casters }),
            ...(effect.fromOutsideOwnHand === true ? { fromOutsideOwnHand: true } : {}),
          },
        },
      ],
      rule: ability.rule,
    };
  }
  if (effect.kind === 'opponentsCantAttack') {
    // CR 101.2, 508.1c (Angelic Arbiter): a rule of the game about the opponents of the controller.
    if (subject.det !== 'you' || ability.statement.condition !== undefined) return failure(ability);
    return {
      ok: true,
      value: [{ kind: 'static', static: { kind: 'opponentsCantAttack', who: effect.who } }],
      rule: ability.rule,
    };
  }
  if (effect.kind === 'playersCantCastSpells') {
    // CR 101.2, 607.2d (Archon of Valor's Reach): "Players can't cast spells of the chosen type": every player, the controller too; the type is the one the permanent chose.
    if (subject.det !== 'each' || ability.statement.condition !== undefined) {
      return failure(ability);
    }
    return {
      ok: true,
      value: [
        {
          kind: 'static',
          static:
            'during' in effect
              ? { kind: 'playersCantCastSpells', spells: {}, during: effect.during }
              : { kind: 'playersCantCastSpells', spells: { chosenCardType: true } },
        },
      ],
      rule: ability.rule,
    };
  }
  if (effect.kind === 'castLimitPerTurn') {
    // CR 101.2 (Deafening Silence): "Each player can't cast more than one noncreature spell each turn": every player, each on their own count.
    // CR 303.4m (Curse of Exhaustion): "Enchanted player can't ...": only the player an Aura enchants, so only on an Aura.
    const enchanted = subject.det === 'enchantedPlayer';
    if (
      (subject.det !== 'each' && !enchanted) ||
      (enchanted && !ctx.faceSubtypes.includes('Aura')) ||
      ability.statement.condition !== undefined
    ) {
      return failure(ability);
    }
    return {
      ok: true,
      value: [
        {
          kind: 'static',
          static: {
            kind: 'castLimitPerTurn',
            ...(effect.notOfTypes === undefined ? {} : { notOfTypes: effect.notOfTypes }),
            max: effect.max,
            ...(enchanted ? { players: 'enchantedPlayer' as const } : {}),
          },
        },
      ],
      rule: ability.rule,
    };
  }
  if (effect.kind === 'castAsThoughFlash') {
    if (subject.det !== 'you') return failure(ability);
    const { zone, stackKind, ...described } = effect.spells;
    void zone;
    void stackKind;
    const spells = lowerFilter(noun(described));
    if (!spells.ok) return spells;
    // "During each opponent's end step, you may cast ..." (CR 513.1): the permission works while the condition holds, read where it is used; no other condition is read.
    let condition: Condition | undefined;
    if (ability.statement.condition !== undefined) {
      if (ability.statement.condition.test.kind !== 'opponentsEndStep') return failure(ability);
      const lowered = lowerCondition(ability.statement.condition, false, ctx);
      if (!lowered.ok) return lowered;
      const blocked = missingFeatures(['ability:staticCondition']);
      if (blocked.length > 0) return failure(ability, blocked);
      condition = lowered.value;
    }
    // "Any player may cast ..." (CR 601.3b): every player may, so no controller is named; "You may cast ..." names the controller.
    return {
      ok: true,
      value: [
        {
          kind: 'static',
          static:
            effect.anyPlayer === true
              ? { kind: 'castAsThoughFlash', spells: spells.value, anyPlayer: true }
              : { kind: 'castAsThoughFlash', spells: { ...spells.value, controller: 'you' } },
          ...(condition === undefined ? {} : { condition }),
        },
      ],
      rule: ability.rule,
    };
  }
  if (effect.kind === 'grantActivatedAbilitiesOfTopCard') {
    // Issue 144 (CR 613.1f, 401.5): the permanent's own ability; "as long as" is the effect itself, so a condition of the statement is not read.
    if (subject.det !== 'self' || ability.statement.condition !== undefined)
      return failure(ability);
    const card = lowerFilter(noun(effect.card));
    if (!card.ok) return card;
    return {
      ok: true,
      value: [
        {
          kind: 'static',
          static: {
            kind: 'grantActivatedAbilitiesOfTopCard',
            subject: { kind: 'this' },
            card: card.value,
          },
        },
      ],
      rule: ability.rule,
    };
  }
  if (subject.det !== 'self') return failure(ability);
  const from = lowerFilter(noun(effect.from));
  if (!from.ok) return from;
  return {
    ok: true,
    value: [
      {
        kind: 'static',
        static: {
          kind: 'takeFromLinkedExile',
          subject: { kind: 'this' },
          from: from.value,
          ...(effect.alsoSubtypes.length > 0 ? { alsoSubtypes: [...effect.alsoSubtypes] } : {}),
        },
      },
    ],
    rule: ability.rule,
  };
}

/**
 * "Lands you control and land cards you own that aren't on the battlefield are Deserts in addition to their other types." (Dune Chanter, CR 613.1d, 205.1b): two static abilities in layer 4,
 * the engine's `setTypes` for the permanents and `giveTypesToCardsOffBattlefield` for the cards of the same kind its controller owns anywhere else. Only the one effect "are [types] in addition
 * to their other types", with no condition and no other subject: the cards outside the battlefield take no other effect (a keyword or a bonus would have nothing to work on there).
 */
function lowerGroupAndCardsOffBattlefield(
  ability: Static,
  ctx: LowerContext,
): LowerResult<readonly Ability[]> {
  const { statement } = ability;
  const [only, ...more] = statement.effects;
  if (
    only?.kind !== 'addTypes' ||
    more.length > 0 ||
    statement.condition !== undefined ||
    statement.also !== undefined
  ) {
    return failure(ability);
  }
  const { alsoCardsYouOwnOffBattlefield: _also, ...plain } = statement.subject;
  const group = subjectOf(plain, ctx);
  if (!group.ok) return group;
  if (group.value.kind !== 'filter' || group.value.other === true) return failure(ability);
  const missing = missingFeatures([
    'ability:static',
    'staticSubject:filter',
    'static:setTypes',
    'static:giveTypesToCardsOffBattlefield',
  ]);
  if (missing.length > 0) return failure(ability, missing);
  const battlefield = effectOf(only, group.value, ability, ctx);
  if (!battlefield.ok) return battlefield;
  const { controller: _you, ...what } = group.value.filter;
  return {
    ok: true,
    value: [
      { kind: 'static', static: battlefield.value },
      {
        kind: 'static',
        static: {
          kind: 'giveTypesToCardsOffBattlefield',
          what: { ...what, controller: 'you' },
          subtypes: [...only.subtypes],
          ...(only.types === undefined ? {} : { types: only.types as CardType[] }),
        },
      },
    ],
    rule: ability.rule,
  };
}

/**
 * "Nonland permanents you control and permanent spells you control are enchantments in addition to their other types." (Secret Arcade, CR 613.1d, 205.1b, 110.4a): two static abilities in
 * layer 4, the engine's `setTypes` for the permanents and `giveTypesToPermanentSpells` for the permanent spells its controller controls on the stack. Only the one effect "are [card
 * types] in addition to their other types", with no condition, no subtype and no other subject: a spell takes no other effect of a group (a bonus would have nothing to work on there).
 */
function lowerPermanentsAndPermanentSpells(
  ability: Static,
  ctx: LowerContext,
): LowerResult<readonly Ability[]> {
  const { statement } = ability;
  const [only, ...more] = statement.effects;
  if (
    only?.kind !== 'addTypes' ||
    more.length > 0 ||
    statement.condition !== undefined ||
    statement.also !== undefined ||
    only.subtypes.length > 0 ||
    only.types === undefined ||
    only.types.length === 0
  ) {
    return failure(ability);
  }
  const { alsoPermanentSpellsYouControl: _also, ...plain } = statement.subject;
  const group = subjectOf(plain, ctx);
  if (!group.ok) return group;
  if (group.value.kind !== 'filter' || group.value.other === true) return failure(ability);
  const missing = missingFeatures([
    'ability:static',
    'staticSubject:filter',
    'static:setTypes',
    'static:giveTypesToPermanentSpells',
  ]);
  if (missing.length > 0) return failure(ability, missing);
  const permanents = effectOf(only, group.value, ability, ctx);
  if (!permanents.ok) return permanents;
  return {
    ok: true,
    value: [
      { kind: 'static', static: permanents.value },
      {
        kind: 'static',
        static: { kind: 'giveTypesToPermanentSpells', types: only.types as CardType[] },
      },
    ],
    rule: ability.rule,
  };
}

/** Features the static lowerings can name, for the dimension test. */
export const STATIC_NEEDS: readonly FeatureRef[] = [
  'ability:static',
  'static:noMaximumHandSize',
  'static:discardToLibraryTop',
  'static:maximumHandSize',
  'static:devotionBonus',
  'static:creatureOffBattlefield',
  'static:beginGameOnBattlefield',
  'static:modifyPt',
  'static:characteristicPt',
  'static:grantKeyword',
  'static:loseKeyword',
  'static:grantAbility',
  'static:restriction',
  'static:costReduction',
  'static:costIncrease',
  'static:abilityCostIncrease',
  'static:plotCostReduction',
  'static:payAnyManaForCounters',
  'static:topCardHasPlotOfManaCost',
  'static:plotFromTopOfLibrary',
  'static:firstForetellFree',
  'static:foretellActionBoost',
  // Issue 115 (Morophon, the Boundless): "cost {W}{U}{B}{R}{G} less to cast. This effect reduces only the amount of colored mana you pay."
  'static:colorCostReduction',
  // The Defiler cycle: "As an additional cost to cast blue permanent spells, you may pay 2 life. Those spells cost {U} less to cast if you paid life this way."
  'static:payLifeColorReduction',
  // D-428 (Danitha group 3): "Equip abilities you activate that target enchanted creature cost {3} less to activate."
  'static:abilityCostReduction',
  'static:setTypes',
  'static:loseTypes',
  'static:allCreatureTypes',
  'static:giveTypesToCardsOffBattlefield',
  'static:giveTypesToPermanentSpells',
  'static:grantKeywordToHandCards',
  'static:grantFlashbackToGraveyardCards',
  'static:grantKeywordFromManaCost',
  'static:grantAlternativeCostToSpells',
  ...SLIVER_LORD_NEEDS,
  'static:castFromGraveyard',
  'static:cantBeBlockedBy',
  'static:mustBeBlockedBy',
  'static:cantBlockCreatures',
  'static:setPt',
  'static:castAsThoughFlash',
  'static:opponentsCantCastSpells',
  'static:opponentsCantAttack',
  'static:playersCantCastSpells',
  'static:castLimitPerTurn',
  'static:takeFromLinkedExile',
  'static:grantActivatedAbilitiesOfTopCard',
  'static:grantActivatedAbilitiesOfLinkedExile',
  'static:grantKeywordsOfCards',
  'static:abilitiesPayAsAnyColor',
  'static:payLifeForColoredMana',
  'static:restrictionUnless',
  'static:loseAllAbilities',
  'static:setColors',
  'static:unspentManaStays',
  'static:attackOnlyNearestChosen',
  'static:castFromTopOfLibrary',
  'static:playFromGraveyardOnceEachTurn',
  // Hashaton deck group 6 (D-377, CR 702.16): "You have protection from the chosen card type."
  'static:playerProtection',
  'static:cantHaveCounters',
  'static:cantBeSacrificed',
  'static:cantAttackItsOwner',
  'static:allColors',
  'static:chosenCommanderColor',
  'static:notesExiledManaValue',
  'ability:functionsInGraveyard',
  'ability:staticCondition',
  'staticSubject:this',
  'staticSubject:attached',
  'staticSubject:filter',
  'staticSubject:pair',
  ...PLAY_RULE_NEEDS,
];
