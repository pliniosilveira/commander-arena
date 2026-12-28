/**
 * Activated abilities (CR 602) and mana abilities (CR 605). An activated ability is
 * "[costs]: [effect]. [Activate only ...]"; one whose effect is only adding mana, with no target,
 * is a mana ability and never uses the stack (CR 605.1a), whatever else its costs are.
 *
 * A mana ability the engine cannot represent is reported "recognised, not runnable" and is never
 * lowered as an ordinary activated ability: that would put the mana on the stack, which is not
 * what the card does. The engine's mana ability has `also` effects of three kinds, costs of `{T}`,
 * at most one mana cost (hybrid symbols allowed, CR 107.4e), at most one payment of life and one
 * sacrifice of itself (at least `{T}` or the sacrifice), and, since stage P14, a restriction "Activate
 * only if <condition>" (CR 602.5b); anything else (`{T}: Add {G}. Draw a card.`) says which
 * `manaAlso:` or `manaCost:` feature is missing, or is dropped whole with no feature named.
 */
import {
  type Ability,
  type Amount,
  CARD_TYPES,
  type CardType,
  type Color,
  type Condition,
  type Cost,
  type Effect,
  type ManaAbility,
  type ManaProduction,
  type ObjectFilter,
  OUTLAW_CREATURE_TYPES,
} from '@commander-arena/engine';
import type {
  IrAbility,
  IrAmount,
  IrArg,
  IrClause,
  IrCondition,
  IrFilter,
  IrModes,
  IrQuotedAbility,
  IrSentence,
} from '../ir/types';
import { lowerAmount } from './amounts';
import { amountArg, operand } from './clauses';
import { lowerCondition } from './conditions';
import { lowerCost } from './costs';
import { lowerClause, lowerMana } from './effects';
import { type FeatureRef, missingFeatures } from './features';
import { lowerModes, MODAL_NEEDS, NO_EFFECT } from './modal';
import { colorLetter, lowerFilter } from './nouns';
import { kindOfNoun, lowerDelayedCast, lowerSentences } from './sentences';
import { type LowerContext, type LowerFailure, type LowerResult, newContext } from './types';

type Activated = Extract<IrAbility, { kind: 'activated' }>;
type At = { readonly span: { start: number; end: number }; readonly rule: string };

function failure(node: At, needs: readonly FeatureRef[] = []): LowerFailure {
  return { ok: false, needs, at: node.span, rule: node.rule };
}

/** Fails at `node` naming the missing features, or null when the engine runs all of them. */
function gate(node: At, needs: readonly FeatureRef[]): LowerFailure | null {
  const missing = missingFeatures(needs);
  return missing.length > 0 ? failure(node, missing) : null;
}

/** What a mana ability may do besides adding mana (CR 605.1a): damage, a life change or rad counters to you. */
type Also = Extract<
  Effect,
  {
    kind:
      | 'dealDamage'
      | 'loseLife'
      | 'gainLife'
      | 'gainRad'
      | 'conditional'
      | 'delayedCopy'
      | 'restrict';
  }
>;

function isAlso(effect: Effect): effect is Also {
  switch (effect.kind) {
    case 'dealDamage':
      return effect.to.kind === 'you';
    case 'loseLife':
    case 'gainLife':
    // Harold and Bob, First Numens (CR 122.1i, 605.3b): "You get two rad counters."
    case 'gainRad':
      return effect.player.kind === 'you';
    // Magus Lucea Kane (CR 603.7, 605.1a, 707.10): the delayed copy of the next spell or ability with {X} in its cost, made as the mana is added.
    case 'delayedCopy':
      return true;
    // Cloudcrest Lake (CR 502.3, 605.1a): "~ doesn't untap during your next untap step.", a restriction on the permanent itself, which needs no target and no decision.
    case 'restrict':
      return (
        effect.objects.kind === 'this' &&
        effect.restriction === 'doesntUntap' &&
        effect.duration === 'untilNextUntapStep'
      );
    // Altar of the Pantheon (CR 605.1a): "If you control a God, you gain 1 life.": your own life gain, only when a test on the game holds.
    // Remote Farm (CR 605.1a, 701.21a): "If there are no depletion counters on ~, sacrifice it.": the permanent itself, sacrificed in the same activation when a test on it holds.
    case 'conditional':
      return (
        effect.else === undefined &&
        ((effect.effect.kind === 'gainLife' && effect.effect.player.kind === 'you') ||
          (effect.effect.kind === 'sacrifice' &&
            effect.effect.objects.kind === 'this' &&
            effect.effect.player === undefined))
      );
    default:
      return false;
  }
}

const plainClause = (clause: IrClause) =>
  !clause.optional && clause.condition === undefined && clause.duration === undefined;

/**
 * "Spend this mana only to cast an Angel spell." (stage P33, D-150, CR 106.6): the engine's `spendOnly` of a mana ability, the card types and
 * the creature types of the spells its mana can pay for (a spell must be of one of each kind that is listed). The words name types alone: a
 * color, a quality or a mix of the two kinds in one choice says more than the engine's restriction and is not lowered.
 */
function spendOnlyOf(clause: IrClause): ManaAbility['spendOnly'] | null {
  // "Spend this mana only to cast monocolored spells of that color." (issue 144, Throne of Eldraine, CR 106.6, 105.2a): the color the permanent chose; the caller checks the mana is of it.
  const mono = clause.args.monocoloredChosen;
  if (mono?.kind === 'flag' && mono.value) {
    return plainClause(clause) ? { monocoloredChosen: true } : null;
  }
  // "This mana can't be spent to pay generic mana costs." (Jegantha, the Wellspring, CR 106.6).
  const notGeneric = clause.args.notGeneric;
  if (notGeneric?.kind === 'flag' && notGeneric.value) {
    return plainClause(clause) ? { notGeneric: true } : null;
  }
  // "Spend this mana only to cast a creature spell of the chosen type or a legendary creature spell." (The Ringhart Crest, CR 106.6, 205.4, 607.2d).
  const chosenOrLegendary = clause.args.chosenOrLegendary;
  if (chosenOrLegendary?.kind === 'flag' && chosenOrLegendary.value) {
    return plainClause(clause)
      ? { types: ['creature'], chosenType: true, orLegendary: true }
      : null;
  }
  // "Spend this mana only to turn permanents face up." (Overgrown Zealot, CR 106.6, 701.40b).
  const turnFaceUp = clause.args.turnFaceUp;
  if (turnFaceUp?.kind === 'flag' && turnFaceUp.value) {
    return plainClause(clause) ? { turnFaceUp: true } : null;
  }
  // "Spend this mana only to foretell cards or cast spells that have foretell." (Niko Defies Destiny, CR 106.6, 116.2h, 702.143a).
  const foretell = clause.args.foretell;
  if (foretell?.kind === 'flag' && foretell.value) {
    return plainClause(clause) ? { foretell: true } : null;
  }
  // "Spend this mana only to cast a spell from your graveyard." (issue 102, Lord of the Forsaken, CR 106.6, 601.2a).
  const fromGraveyard = clause.args.fromGraveyard;
  if (fromGraveyard?.kind === 'flag' && fromGraveyard.value) {
    return plainClause(clause) ? { fromGraveyard: true } : null;
  }
  // "Spend this mana only to cast spells you don't own." (Thieving Varmint, CR 106.6, 108.3).
  // "Spend this mana only to cast colorless spells." (Shrine of the Forsaken Gods, CR 106.6, 105.2c).
  const colorless = clause.args.colorless;
  if (colorless?.kind === 'flag' && colorless.value) {
    return plainClause(clause) ? { colorless: true } : null;
  }
  // "Spend this mana only to cast a spell with devoid." (issue 115, Corrupted Crossroads, CR 106.6, 702.114a).
  const devoid = clause.args.devoid;
  if (devoid?.kind === 'flag' && devoid.value) return plainClause(clause) ? { devoid: true } : null;
  // "Spend this mana only to cast a noncreature spell." (Chandra, Chill of Compliance, CR 106.6, 205.2a): a spell with no creature card type.
  const noncreature = clause.args.noncreature;
  if (noncreature?.kind === 'flag' && noncreature.value) {
    return plainClause(clause) ? { notTypes: ['creature'] } : null;
  }
  // "Spend this mana only to cast a legendary spell." (Plaza of Heroes, CR 106.6, 205.4a).
  const legendary = clause.args.legendary;
  if (legendary?.kind === 'flag' && legendary.value) {
    return plainClause(clause) ? { legendary: true } : null;
  }
  // "Spend this mana only to cast a multicolored spell." (Obsidian Obelisk, CR 106.6, 105.2b).
  const multicolored = clause.args.multicolored;
  if (multicolored?.kind === 'flag' && multicolored.value) {
    return plainClause(clause) ? { multicolored: true } : null;
  }
  // "Spend this mana only to cast your commander." (Queen's Diamond, CR 106.6, 903.3, 903.8).
  const commander = clause.args.commander;
  if (commander?.kind === 'flag' && commander.value) {
    return plainClause(clause) ? { commander: true } : null;
  }
  const notOwned = clause.args.notOwned;
  if (notOwned?.kind === 'flag' && notOwned.value) {
    return plainClause(clause) ? { notOwned: true } : null;
  }
  // "Spend this mana only on costs that contain {X}." (Quandrix Unlimited group E, CR 106.6, 107.3).
  const xCost = clause.args.xCost;
  if (xCost?.kind === 'flag' && xCost.value) return plainClause(clause) ? { xCost: true } : null;
  // "Spend this mana only to activate abilities." (issue 345, CR 106.6).
  const abilitiesOnly = clause.args.abilitiesOnly;
  if (abilitiesOnly?.kind === 'flag' && abilitiesOnly.value) {
    return plainClause(clause) ? { abilitiesOnly: true } : null;
  }
  // "Spend this mana only to cast spells with mana value 5 or greater or spells with {X} in their mana costs." (CR 106.6, 202.3, 107.3): the spell has at least one of the qualities.
  const atLeast = clause.args.manaValueAtLeast;
  const hasX = clause.args.hasX;
  if (atLeast !== undefined || hasX !== undefined) {
    if (!plainClause(clause) || clause.args.spells !== undefined) return null;
    if (atLeast !== undefined && (atLeast.kind !== 'number' || atLeast.value < 1)) return null;
    if (hasX !== undefined && !(hasX.kind === 'flag' && hasX.value)) return null;
    // Issue 1125 (Helga, Skittish Seer): "creature spells with ... or creature spells with ...": creature spells with one of the qualities.
    const creature = clause.args.creature;
    if (creature !== undefined && !(creature.kind === 'flag' && creature.value)) return null;
    return {
      ...(creature === undefined ? {} : { types: ['creature' as const] }),
      qualities: [
        ...(atLeast?.kind === 'number'
          ? [{ kind: 'manaValueAtLeast' as const, value: atLeast.value }]
          : []),
        ...(hasX === undefined ? [] : [{ kind: 'hasX' as const }]),
      ],
    };
  }
  const spells = clause.args.spells;
  if (spells?.kind !== 'noun' || !plainClause(clause)) return null;
  // Issue 115 (Eldrazi Temple, CR 105.2c): "colorless Eldrazi spells": colorless, and of the creature types the rest of the noun names (no card type).
  const { colorless: colorlessSpells, ...typed } = spells.filter;
  if (colorlessSpells === true && (typed.types !== undefined || typed.subtypes === undefined)) {
    return null;
  }
  const kinds = spellKindsOf(typed, true);
  if (kinds === null) return null;
  // "Spend this mana only to cast Dragon spells or activate abilities of Dragons." (stage P34, D-152): the abilities of the permanents that
  // are of the kinds the spells are (the engine's `alsoAbilities`), which the text says by naming the same kind.
  const abilities = clause.args.alsoAbilities;
  // Issue 151 (Secluded Courtyard): "or activate an ability of a creature source of the chosen type": the abilities of the creatures of the chosen type.
  // Issue 115 (Eldrazi Temple, CR 109.2): "or activate abilities of colorless Eldrazi": of colorless permanents on the battlefield.
  const permanents = clause.args.abilitiesOfPermanents;
  // CR 106.6: "... or activate an ability": any activated ability.
  const anyAbility = clause.args.alsoAnyAbility;
  return {
    ...kinds,
    ...(colorlessSpells === true ? { colorless: true as const } : {}),
    ...(abilities?.kind === 'flag' && abilities.value ? { alsoAbilities: true as const } : {}),
    ...(anyAbility?.kind === 'flag' && anyAbility.value ? { alsoAnyAbility: true as const } : {}),
    ...(permanents?.kind === 'flag' && permanents.value
      ? { abilitiesOfPermanents: true as const }
      : {}),
  };
}

/**
 * The card types and the creature types a noun of spells names (stage P33, D-150): a choice of types or a choice of creature types, never a
 * mix of the two, and nothing else (a color or a quality says more than the engine's restriction and its rider). Null when the words say more.
 */
function spellKindsOf(
  filter: IrFilter,
  allowMix = false,
): { types?: CardType[]; subtypes?: string[]; chosenType?: true; typesOrSubtypes?: true } | null {
  const known = new Set(['types', 'subtypes', 'anyOf', 'zone', 'stackKind', 'raw', 'chosen']);
  // CR 700.12 (Discreet Retreat): "outlaw spells" are the spells of at least one of the five outlaw creature types, which is the engine's list of creature types.
  if (filter.outlaw === true) {
    const { outlaw: _outlaw, ...rest } = filter;
    if (
      Object.keys(rest).some((key) => !['zone', 'stackKind', 'raw'].includes(key)) ||
      filter.types !== undefined
    ) {
      return null;
    }
    return { subtypes: [...OUTLAW_CREATURE_TYPES] };
  }
  if (Object.keys(filter).some((key) => !known.has(key))) return null;
  // Issue 199 (CR 106.6, 607.2d): "a creature spell of the chosen type": the card types, and the creature type the permanent chose as it entered; not with named creature types.
  if (filter.chosen === 'type') {
    const only = filter.types ?? [];
    if (filter.subtypes !== undefined || filter.anyOf !== undefined) return null;
    if (!only.every((t) => (CARD_TYPES as readonly string[]).includes(t))) return null;
    // Eclipsed Realms: "a spell of the chosen type" names no card type: a spell of any card type with the creature type.
    return { ...(only.length === 0 ? {} : { types: only as CardType[] }), chosenType: true };
  }
  const types = [...(filter.types ?? [])];
  const subtypes = [...(filter.subtypes ?? [])];
  const members = filter.anyOf ?? [];
  const memberTypes = members.filter((m) => m.types !== undefined);
  const memberSubtypes = members.filter((m) => m.subtypes !== undefined);
  // A choice of types or a choice of creature types, never a mix of the two ("artifact or Angel spells" is neither of the engine's two lists), unless the caller reads a mix as the
  // engine's `typesOrSubtypes` (Séance Board, CR 106.6: a spell of one of the card types or of one of the creature types).
  const mixed = memberTypes.length > 0 && memberSubtypes.length > 0;
  if (mixed && !allowMix) return null;
  for (const member of members) {
    if (Object.keys(member).some((key) => !['types', 'subtypes', 'raw'].includes(key))) return null;
    types.push(...(member.types ?? []));
    subtypes.push(...(member.subtypes ?? []));
  }
  if (types.length === 0 && subtypes.length === 0) return null;
  if (!types.every((t) => (CARD_TYPES as readonly string[]).includes(t))) return null;
  return {
    ...(types.length > 0 ? { types: types as CardType[] } : {}),
    ...(subtypes.length > 0 ? { subtypes } : {}),
    ...(mixed ? { typesOrSubtypes: true as const } : {}),
  };
}

/**
 * "If that mana is spent on a Dragon creature spell, it gains haste until end of turn." (stage P34, D-152, CR 106.6, 702.10): the engine's
 * `spentRider` of a mana ability, the spell that mana is spent on having at least one of the card types and one of the creature types.
 */
function spentRiderOf(clause: IrClause): ManaAbility['spentRider'] | null {
  // "Spend this mana only to cast a legendary spell, and that spell can't be countered." (Delighted Halfling, Cavern of Souls, CR 101.2, 701.6a): the spell the mana is spent on (which the
  // mana's own restriction names) can't be countered.
  const uncounterable = clause.args.uncounterable;
  if (uncounterable?.kind === 'flag' && uncounterable.value) {
    if (!plainClause(clause)) return null;
    // Boseiju: "If that mana is spent on an instant or sorcery spell, ..." names the spells itself, with no restriction of what the mana pays for.
    const named = clause.args.spells;
    if (named === undefined) return { spells: {}, grants: 'uncounterable' };
    if (named.kind !== 'noun') return null;
    const of = spellKindsOf(named.filter);
    return of === null ? null : { spells: of, grants: 'uncounterable' };
  }
  // "When you spend this mana to cast your commander, scry X, where X is the number of times it's been cast from the command zone this game" (stage P68,
  // D-229, CR 903.8): the spells are the caster's commanders and the scry is as many as the times that commander was cast from the command zone.
  const byCommander = clause.args.commanderCastScry;
  if (byCommander?.kind === 'flag' && byCommander.value) {
    if (!plainClause(clause)) return null;
    return { spells: { commander: true }, grants: { scryCommanderCasts: true } };
  }
  // "If you spend this mana to cast your commander, it enters with a number of additional +1/+1 counters on it equal to the number of times it's been cast from the command
  // zone this game" (issue 241, CR 122.6, 903.8): the spells are the caster's commanders and the commander enters with that many more counters.
  const counters = clause.args.commanderCastCounters;
  if (counters?.kind === 'flag' && counters.value) {
    if (!plainClause(clause)) return null;
    return { spells: { commander: true }, grants: { countersCommanderCasts: true } };
  }
  // "If this mana is spent to cast a creature spell, that creature enters with an additional +1/+1 counter on it." (Biophagus, CR 106.6, 122.6): the spell is a creature spell.
  const creatureCounters = clause.args.creatureSpellCounters;
  if (creatureCounters?.kind === 'number') {
    if (!plainClause(clause)) return null;
    return { spells: { types: ['creature'] }, grants: { counters: creatureCounters.value } };
  }
  // "When you spend this mana to cast a spell or activate an ability, copy that spell or ability. You may choose new targets for the copy." (Sunken Palace, CR 106.6, 603.2, 707.10,
  // 707.10c): any spell, and an activated ability too; the copy may have new targets.
  const orAbility = clause.args.copyAbility;
  if (orAbility?.kind === 'flag' && orAbility.value) {
    if (!plainClause(clause)) return null;
    const newTargets = clause.args.newTargets;
    return {
      orAbility: true,
      spells: {},
      grants: { copySpell: newTargets?.kind === 'flag' && newTargets.value ? 'may' : 'no' },
    };
  }
  const spells = clause.args.spells;
  if (spells?.kind !== 'noun' || !plainClause(clause)) return null;
  // "When that mana is spent to cast a red instant or sorcery spell, copy that spell and you may choose new targets for the copy." (D-328, CR 707.10, 707.10c):
  // the spell is of one color (or any) and of a card type, and the rider copies it.
  const copy = clause.args.copy;
  if (copy?.kind === 'flag' && copy.value) {
    const { colors: words, ...rest } = spells.filter;
    const colors = (words ?? []).map((w) => colorLetter(w));
    if (colors.some((c) => c === undefined)) return null;
    const shape = spellKindsOf(rest);
    if (shape === null) return null;
    const newTargets = clause.args.newTargets;
    return {
      spells: {
        ...shape,
        ...(colors.length === 0 ? {} : { colors: colors as Color[] }),
      },
      grants: { copySpell: newTargets?.kind === 'flag' && newTargets.value ? 'may' : 'no' },
    };
  }
  // "When you spend this mana to cast an instant or sorcery spell with mana value 3 or less, you may exile that spell instead of putting it into its owner's graveyard as it resolves."
  // (issue 121, Forger's Foundry, CR 607.2a): the spells are of a card type and have a mana value no more than the number, and the rider exiles the spell with the permanent.
  const exile = clause.args.exileLinked;
  if (exile?.kind === 'flag' && exile.value) {
    const limit = clause.args.manaValueAtMost;
    const shape = spellKindsOf(spells.filter);
    if (shape === null || limit?.kind !== 'number') return null;
    return {
      spells: { ...shape, manaValueAtMost: limit.value },
      grants: { exileLinked: true },
    };
  }
  const kinds = spellKindsOf(spells.filter);
  if (kinds === null) return null;
  // "When that mana is spent to cast a creature spell that shares a creature type with your commander, scry 1." (group 4 of the Vraska deck): the
  // rider is a scry, and the spells are the ones that share a creature type with the commander.
  const scry = clause.args.scry;
  if (scry === undefined) return { spells: kinds, grants: 'haste' };
  if (scry.kind !== 'number') return null;
  const shares = clause.args.sharesCreatureTypeWithCommander;
  return {
    spells: {
      ...kinds,
      ...(shares?.kind === 'flag' && shares.value
        ? { sharesTypeWithCommander: true as const }
        : {}),
    },
    grants: { scry: scry.value },
  };
}

/**
 * The costs of an ability, lowered in text order; the first that cannot be lowered stops it. A
 * hybrid mana symbol is lowered in a mana ability (stage P14) and in an ordinary activation (stage
 * P15: the engine's planner pays it the same way there, with the pool and the sources that cost
 * nothing, CR 107.4e); a keyword's cost (Cycling, Equip) has none. An {X} or "pay X life" is
 * lowered only where `x` is set, which is the cost of an ordinary activation (stage P16, D-103): a
 * mana ability with X is not something the engine runs.
 */
function lowerCosts(ability: Activated, x = false): LowerResult<Cost[]> {
  const costs: Cost[] = [];
  for (const ir of ability.costs) {
    const lowered = lowerCost(ir, { hybrid: true, x, ordinary: x, mana: !x });
    if (!lowered.ok) return lowered;
    costs.push(lowered.value);
  }
  return { ok: true, value: costs, rule: ability.rule };
}

/** "1 plus the exiled creature's mana value" or the mana value alone (Food Chain): the number added to it, or null for any other amount. */
function exiledValuePlus(amount: IrAmount | undefined): number | null {
  const isValue = (a: IrAmount) => a.kind === 'manaValueOf' && a.of.det === 'exiledCreature';
  if (amount === undefined) return null;
  if (isValue(amount)) return 0;
  if (amount.kind !== 'sum' || amount.of.length !== 2) return null;
  const [first, second] = amount.of;
  return first?.kind === 'number' && second !== undefined && isValue(second) ? first.value : null;
}

/**
 * "for each storage counter removed this way" (Mage-Ring Network): the kind of counter a "for each" of the counters a cost removed names, or null for any other count. The cost is
 * checked against it by the caller (`lowerManaAbility`).
 */
function removedEach(times: IrArg | undefined): string | null {
  if (times?.kind !== 'thisWay' || times.what !== 'countersRemoved') return null;
  const [kind, noun] = times.words;
  return kind !== undefined && noun === 'counter' ? kind : null;
}

/**
 * The mana ability shape (CR 605.1a): a first sentence that is only "Add ...", costs of one {T}
 * and/or one sacrifice of the permanent itself, with at most one mana cost, and after the mana only
 * damage to you or a change of your life total, which the engine runs in the same activation
 * (`also`). A target after the mana makes it an ordinary activated ability (null: not this
 * shape). Anything else the engine cannot represent is reported with what is missing, never built.
 */
function lowerManaAbility(
  ability: Activated,
  clauses: readonly IrClause[],
  faceTypes: readonly string[],
  /** The sentence "Choose a color." came before (`lowerChosenColorDevotion`): the only place "that color" has a color to name. */
  colorChosen = false,
): LowerResult<readonly Ability[]> | null {
  // Spectral Searchlight (CR 605.1a, 608.2d): "Choose a player. That player adds one mana of any color they choose." is one mana ability that gives its mana to a player the controller
  // chooses as it is activated: the sentence that chooses is folded into the ability.
  const choosesFirst = clauses[0]?.verb === 'chooseAPlayer';
  const [add, ...afterAdd] = choosesFirst ? clauses.slice(1) : clauses;
  if (choosesFirst && (add?.verb !== 'addMana' || add.args.afterChoice === undefined)) {
    return failure(ability);
  }
  // "That player adds ..." only after "Choose a player." (nothing else says which player).
  if (add?.args.afterChoice !== undefined && !choosesFirst) return failure(ability);
  const toChosenPlayer = add?.args.forChosenPlayer !== undefined;
  // Issue 345 (Soulbright Flamekin, CR 605.1a): an ability whose first instruction is not "Add ..." is not the mana ability shape, whatever a later instruction (a conditional "add") does.
  if (add?.verb !== 'addMana') return null;
  const spec = add?.args.mana;
  if (
    spec?.kind === 'manaSpec' &&
    (spec.what.kind === 'devotionToChosenColor' || spec.what.kind === 'thatColor') &&
    !colorChosen
  ) {
    return failure(ability);
  }
  // "Spend this mana only to cast an Angel spell." (stage P33, D-150): a sentence about the mana, not an instruction.
  const spendClauses = afterAdd.filter((c) => c.verb === 'spendOnly');
  const riderClauses = afterAdd.filter((c) => c.verb === 'spentRider');
  const rest = afterAdd.filter((c) => c.verb !== 'spendOnly' && c.verb !== 'spentRider');
  if (riderClauses.length > 1) return failure(ability);
  const [riderClause] = riderClauses;
  const spentRider = riderClause === undefined ? undefined : spentRiderOf(riderClause);
  if (riderClause !== undefined && spentRider === null) return failure(riderClause);
  if (spendClauses.length > 1) return failure(ability);
  const [spendClause] = spendClauses;
  const spendOnly = spendClause === undefined ? undefined : spendOnlyOf(spendClause);
  if (spendClause !== undefined && spendOnly === null) return failure(spendClause);
  // A definition of X after the mana would be dropped by this reading, so it is not read (stage P28). Neither is a test on a
  // sentence (stage P32): "If you control a Dragon, add {R}" is not "Add {G}", and only `lowerManaInstead` reads the one that says "instead".
  // "Add X mana of any one color, where X is this creature's power." (CR 107.3c): the one definition of X a mana ability of one sentence may have, read by that production.
  const defines =
    spec?.kind === 'manaSpec' &&
    (spec.what.kind === 'anyOneColorX' ||
      spec.what.kind === 'anyCombinationX' ||
      // Vivi Ornitier: "X mana in any combination of {U} and/or {R}, where X is ~'s power".
      (spec.what.kind === 'anyCombinationRemoved' &&
        ability.body.sentences[0]?.where !== undefined));
  // Issue 345 (Redshift): the sentence of the mana is the first, and later sentences ("Spend this mana only to activate abilities.") define nothing.
  const whereOf = ability.body.sentences[0]?.where;
  const laterWhere = ability.body.sentences.slice(1).some((s) => s.where !== undefined);
  if (
    ability.body.sentences.some((s) => s.where !== undefined) &&
    !(defines && whereOf && !laterWhere)
  ) {
    return failure(ability);
  }
  // CR 107.3, 605.3b (Hazel of the Rootbloom): "Tap X untapped tokens you control: Add X mana in any combination of colors": X is what the cost taps, so no ", where X is" defines it
  // (and with one, the mana would count two Xs: not read).
  const tapsX = ability.costs.some((c) => c.kind === 'tapPermanentsX');
  const xFromCost =
    tapsX &&
    spec?.kind === 'manaSpec' &&
    spec.what.kind === 'anyCombinationX' &&
    whereOf === undefined;
  if (tapsX && !xFromCost) return failure(ability);
  // CR 107.3, 118.3, 122.1, 605.3b (Crucible of the Spirit Dragon): "Remove X storage counters from ~: Add X mana in any combination of colors": X is the number of counters the activation
  // removes, so no ", where X is" defines it; the cost and the mana need each other.
  const removesX = ability.costs.some((c) => c.kind === 'removeCounters' && c.amount.kind === 'x');
  const xFromRemoved =
    removesX &&
    spec?.kind === 'manaSpec' &&
    (spec.what.kind === 'anyCombinationX' ||
      spec.what.kind === 'anyCombinationRemoved' ||
      // Haruspex (CR 106.1b, 107.3): "Remove X +1/+1 counters from ~: Add X mana of any one color": X is the counters the cost removes.
      spec.what.kind === 'anyOneColorX') &&
    whereOf === undefined;
  if (removesX && !xFromRemoved) return failure(ability);
  // Molten Slagheap: "X mana in any combination of {B} and/or {R}" counts the X of the cost "Remove X ... counters from ~", or (Vivi Ornitier) the X that ", where X is" defines,
  // for two colors.
  if (
    spec?.kind === 'manaSpec' &&
    spec.what.kind === 'anyCombinationRemoved' &&
    !xFromRemoved &&
    !(whereOf !== undefined && spec.what.colors.length === 2)
  ) {
    return failure(ability);
  }
  // CR 107.3, 605.3b (Springjack Pasture): "Sacrifice X Goats: Add X mana of any one color. You gain X life.": X is what the cost sacrifices, so no ", where X is" defines it.
  const xSacrifice =
    ability.costs.some(
      (c) => c.kind === 'sacrifice' && c.what.kind === 'noun' && c.what.count?.kind === 'x',
    ) &&
    spec?.kind === 'manaSpec' &&
    spec.what.kind === 'anyOneColorX' &&
    whereOf === undefined;
  if (defines && whereOf === undefined && !xFromCost && !xFromRemoved && !xSacrifice) {
    return failure(ability);
  }
  // Altar of the Pantheon (CR 605.1a, 608.2c): "{T}: Add one mana of any color. If you control a God, you gain 1 life.": a later sentence of one clause with its own condition is the
  // mana ability's extra effect made conditional (`manaAlso` `conditional`); only an instruction no sentence before it changes. Any other test on a sentence is not read.
  const conditionalSentences = new Map<IrClause, IrCondition>();
  for (const [i, s] of ability.body.sentences.entries()) {
    if (s.condition === undefined && s.instead !== true) continue;
    const [only] = s.clauses;
    if (
      i === 0 ||
      s.condition === undefined ||
      s.instead === true ||
      s.otherwise === true ||
      s.where !== undefined ||
      s.delayed !== undefined ||
      s.clauses.length !== 1 ||
      only === undefined ||
      // Remote Farm (CR 605.1a, 701.21a): "If there are no depletion counters on ~, sacrifice it." (the lowered effect must sacrifice the permanent itself, `isAlso`).
      (only.verb !== 'gainLife' && only.verb !== 'sacrifice')
    ) {
      return failure(ability);
    }
    conditionalSentences.set(only, s.condition);
  }
  // D-487 (CR 605.1a): mana added by a later instruction of an ability with a target ("Any number of target players each lose 2 life. You add {B}{B}.") is not a mana
  // ability: the ordinary reading runs it through the stack, and refuses mana added where nothing is targeted (`lowerOrdinary`).
  if (spec?.kind !== 'manaSpec' || !plainClause(add)) {
    return failure(ability);
  }
  // A trial context: a target found here means this is not a mana ability, and must not leak.
  const trial = newContext('ability', faceTypes);
  const effects: Effect[] = [];
  for (const clause of rest) {
    const lowered = lowerClause(clause, trial);
    if (!lowered.ok) return lowered;
    const test = conditionalSentences.get(clause);
    if (test === undefined) {
      effects.push(...lowered.value);
      continue;
    }
    const condition = lowerCondition(test, false, trial);
    if (!condition.ok) return condition;
    for (const effect of lowered.value) {
      effects.push({ kind: 'conditional', condition: condition.value, effect });
    }
  }
  if (trial.targets.length > 0) return null;
  if (xSacrifice) {
    for (let i = 0; i < effects.length; i += 1) {
      const effect = effects[i];
      if (
        effect?.kind === 'gainLife' &&
        typeof effect.amount === 'object' &&
        effect.amount.kind === 'x'
      ) {
        effects[i] = { ...effect, amount: { kind: 'sacrificedAsCost' } };
        trial.usesX = false;
      }
    }
  }
  // An X in a mana ability (CR 605.1a) has nothing to read it from: X is announced for a spell or
  // an activation on the stack (CR 107.3a), and a mana ability never uses the stack.
  if (trial.usesX) return failure(ability);
  const costs = lowerCosts(ability);
  if (!costs.ok) return costs;
  // CR 605.3b: "Sacrifice X ..." in a mana ability is read only with "Add X mana of any one color".
  if (!xSacrifice && costs.value.some((c) => c.kind === 'sacrifice' && c.countX === true)) {
    return failure(ability);
  }
  // "Activate only once each turn." (CR 602.5b) is the one timing a mana ability has (no "as a sorcery": CR 605.3a).
  const restrictions = restrictionsOf(ability, false, true, true);
  if (!restrictions.ok) return restrictions;
  // CR 106.1b, 605.3b: the count of mana of the one color chosen as the ability resolves, from the "for each" of the sentence or from the X its ", where X is" defines.
  let production: ManaProduction;
  if (xSacrifice) {
    production = { kind: 'anyOneColorSacrificed' };
  } else if (xFromCost) {
    production = { kind: 'anyCombinationTapped' };
  } else if (xFromRemoved) {
    const removed = costs.value.find((c) => c.kind === 'removeCountersAnyNumber');
    if (removed?.kind !== 'removeCountersAnyNumber') return failure(ability);
    // No other choice to make, and no cost that gives up a permanent or puts or takes other counters (`validateCard` refuses them too).
    if (
      costs.value.filter((c) => c.kind === 'removeCountersAnyNumber').length !== 1 ||
      costs.value.some(
        (c) =>
          c.kind === 'sacrifice' ||
          c.kind === 'tapPermanents' ||
          c.kind === 'tapPermanentsX' ||
          c.kind === 'removeCounters' ||
          c.kind === 'putCounters',
      )
    ) {
      return failure(ability);
    }
    production =
      spec?.kind === 'manaSpec' && spec.what.kind === 'anyCombinationRemoved'
        ? { kind: 'anyCombinationRemoved', counter: removed.counter, colors: spec.what.colors }
        : spec?.kind === 'manaSpec' && spec.what.kind === 'anyOneColorX'
          ? { kind: 'anyCombinationRemoved', counter: removed.counter, oneColor: true }
          : { kind: 'anyCombinationRemoved', counter: removed.counter };
  } else if (spec.what.kind === 'anyOneColorX' && exiledValuePlus(whereOf) !== null) {
    // Food Chain (CR 605.3b, 406.1): "X is 1 plus the exiled creature's mana value": the one cost that exiles a creature of the controller's.
    const [only, ...others] = costs.value.filter((c) => c.kind === 'exilePermanent');
    if (only?.kind !== 'exilePermanent' || others.length > 0) return failure(ability);
    if (only.filter.types?.join() !== 'creature') return failure(ability);
    production = { kind: 'perExiledManaValue', plus: exiledValuePlus(whereOf) ?? 0 };
  } else if (
    spec.what.kind === 'thatColor' ||
    spec.what.kind === 'anyOneColorX' ||
    spec.what.kind === 'anyCombinationX' ||
    spec.what.kind === 'anyCombinationRemoved'
  ) {
    const counted = spec.what.kind === 'thatColor' ? add.args.times : whereOf;
    if (counted === undefined || counted.kind === 'flag') return failure(ability);
    const amount = lowerAmount(counted as IrAmount, trial, spec.rule);
    if (!amount.ok) return amount;
    // The amount is counted before the costs are paid, so no cost may change what it reads (CR 605.3a, 605.3b). The one exception: giving up the permanent itself when the amount counts
    // the counters on it (Glittering Stockpile), which the sacrifice leaves as they were (CR 113.7a, last-known information).
    const ownCounters =
      amount.value !== null &&
      typeof amount.value === 'object' &&
      amount.value.kind === 'countersOn' &&
      amount.value.of.kind === 'this';
    if (
      costs.value.some(
        (c) =>
          (c.kind === 'sacrifice' &&
            !(ownCounters && 'kind' in c.what && c.what.kind === 'this')) ||
          c.kind === 'removeCounters' ||
          c.kind === 'putCounters',
      )
    ) {
      return failure(ability);
    }
    production =
      spec.what.kind === 'anyCombinationX'
        ? { kind: 'anyCombinationAmount', amount: amount.value }
        : spec.what.kind === 'anyCombinationRemoved'
          ? { kind: 'anyCombinationAmount', amount: amount.value, colors: spec.what.colors }
          : { kind: 'anyColorAmount', amount: amount.value };
  } else if (spec.what.kind === 'colorsAmongCards') {
    // "Add one mana of any color among legendary creature cards in your graveyard." (CR 106.1b, 105.2, 605.3b): the colors the cards have between them, read as the ability is
    // activated. Cards of a zone outside the library (hidden information), or the permanents of the battlefield (Plaza of Heroes: "among legendary permanents you control").
    const zone = spec.what.of.filter.zone;
    if (zone === undefined || zone === 'library') return failure(ability);
    const cards = lowerFilter(spec.what.of);
    if (!cards.ok) return cards;
    // The colors are read before the costs are paid, so a cost that gives up a permanent could change them (`validateCard` refuses it too).
    if (costs.value.some((c) => c.kind === 'sacrifice')) return failure(ability);
    production = { kind: 'anyColorAmong', filter: cards.value };
  } else {
    const plain = lowerMana(spec);
    if (plain === null) return failure(ability);
    production = plain;
  }
  // "Add {C} for each storage counter removed this way." (Mage-Ring Network, CR 106.1, 118.3, 122.1, 605.3b): the mana once for each counter the cost "Remove any number of storage counters
  // from ~" of the same ability removed, so the number the player chooses as it is activated; only with that one cost, of the kind the text names, and one mana symbol.
  const removing = costs.value.filter((c) => c.kind === 'removeCountersAnyNumber');
  const eachRemoved = removedEach(add.args.times);
  if (!xFromRemoved && (removing.length > 0 || eachRemoved !== null)) {
    const [cost] = removing;
    if (
      removing.length !== 1 ||
      cost?.kind !== 'removeCountersAnyNumber' ||
      eachRemoved !== cost.counter ||
      production.kind !== 'fixed' ||
      production.mana.length !== 1 ||
      production.times !== undefined ||
      // No other choice to make, and no cost that gives up a permanent or puts or takes other counters (`validateCard` refuses them too).
      costs.value.some(
        (c) =>
          c.kind === 'sacrifice' ||
          c.kind === 'tapPermanents' ||
          c.kind === 'tapPermanentsX' ||
          c.kind === 'removeCounters' ||
          c.kind === 'putCounters',
      ) ||
      production.staysUntilEndOfTurn !== undefined ||
      production.staysUntilEndOfCombat !== undefined
    ) {
      return failure(ability);
    }
    const [mana] = production.mana;
    if (mana === undefined) return failure(ability);
    production = { kind: 'perCounterRemoved', mana, counter: cost.counter };
  }
  // "Add an amount of {B} equal to the sacrificed creature's mana value." (Illuminor Szeras, CR 106.1, 202.3, 605.3b, 701.21a): the fixed mana of one symbol once for each point of mana
  // value of the permanent the one cost of the ability sacrifices, a kind of permanent (not the permanent itself, `validateCard` refuses that too).
  const times = add.args.times;
  const eachSacrificed =
    times?.kind === 'manaValueOf' && times.of.det === 'sacrificed' && removing.length === 0;
  if (eachSacrificed) {
    const gives = costs.value.filter((c) => c.kind === 'sacrifice');
    const [only] = gives;
    if (
      production.kind !== 'fixed' ||
      production.mana.length !== 1 ||
      production.times !== undefined ||
      production.staysUntilEndOfTurn !== undefined ||
      production.staysUntilEndOfCombat !== undefined ||
      gives.length !== 1 ||
      only?.kind !== 'sacrifice' ||
      'kind' in only.what
    ) {
      return failure(ability);
    }
    const [mana] = production.mana;
    if (mana === undefined) return failure(ability);
    production = { kind: 'perSacrificedManaValue', mana };
  }
  // "Add {C} for each charge counter on ~." (Quandrix Unlimited group E), "Add {U} for each artifact you control." (Uthros, Titanic Godcore; CR 605.1a, 106.1): the fixed mana as many
  // times as the amount says, read as the ability is activated. An amount that is not a state amount (X, a target) has nothing to read it from, and a cost that gives up a permanent or
  // takes counters off could change the count: neither is read (`validateCard` refuses them too).
  const countsOwnCounters =
    add.args.times !== undefined &&
    production.kind === 'fixed' &&
    removing.length === 0 &&
    !eachSacrificed;
  if (countsOwnCounters && production.kind === 'fixed') {
    const times = amountArg(add, 'times', trial);
    if (!times.ok) return times;
    if (
      trial.usesX ||
      costs.value.some(
        (c) => c.kind === 'sacrifice' || c.kind === 'removeCounters' || c.kind === 'putCounters',
      )
    ) {
      return failure(ability);
    }
    production = { ...production, times: times.value };
  }
  // A "for each" the production does not read would be dropped by this reading, so it is not read.
  if (
    add.args.times !== undefined &&
    production.kind !== 'fixed' &&
    production.kind !== 'anyColorAmount' &&
    production.kind !== 'perCounterRemoved' &&
    production.kind !== 'perSacrificedManaValue'
  ) {
    return failure(ability);
  }
  // Issue 144: "that color" of "monocolored spells of that color" is the chosen color, so the mana the ability adds must be of it.
  if (spendOnly?.monocoloredChosen === true && production.kind !== 'chosenColor') {
    return failure(spendClause ?? ability);
  }
  // The mana of a player of the controller's choice is plain: fixed mana or one mana of any color, with no other effect, no rule about spending it and no count (`validateCard` checks it too).
  if (
    toChosenPlayer &&
    ((production.kind !== 'fixed' && production.kind !== 'anyColor') ||
      countsOwnCounters ||
      add.args.times !== undefined ||
      effects.length > 0 ||
      (spendOnly !== undefined && spendOnly !== null) ||
      (spentRider !== undefined && spentRider !== null) ||
      costs.value.some((c) => c.kind !== 'tap' && c.kind !== 'mana'))
  ) {
    return failure(ability);
  }
  const needs: FeatureRef[] = [
    'ability:mana',
    ...(toChosenPlayer ? (['ability:manaToChosenPlayer'] as const) : []),
    ...(countsOwnCounters ? (['ability:manaCountOwnCounters'] as const) : []),
    ...(spendOnly?.xCost === true ? (['ability:manaSpendOnlyXCost'] as const) : []),
    ...(spendOnly?.abilitiesOnly === true ? (['ability:manaSpendOnlyAbilities'] as const) : []),
    ...(spendOnly?.notGeneric === true ? (['ability:manaSpendOnlyNotGeneric'] as const) : []),
    ...(spendOnly?.typesOrSubtypes === true
      ? (['ability:manaSpendOnlyTypesOrSubtypes'] as const)
      : []),
    ...costs.value.map(
      (c): FeatureRef =>
        c.kind === 'discard' && c.hand === true ? 'ability:manaDiscardHand' : `manaCost:${c.kind}`,
    ),
    'effect:addMana',
    `manaProduction:${production.kind}`,
    ...effects.map((e): FeatureRef => `manaAlso:${e.kind}`),
    ...(spendClause === undefined ? [] : (['ability:manaSpendOnly'] as const)),
    ...(restrictions.value.oncePerTurn === true ? (['ability:oncePerTurn'] as const) : []),
    ...(restrictions.value.asInstant === true ? (['ability:manaAsInstant'] as const) : []),
    ...(spendOnly?.chosenType === true ? (['ability:manaSpendOnlyChosenType'] as const) : []),
    ...(spendOnly?.orLegendary === true ? (['ability:manaSpendOnlyOrLegendary'] as const) : []),
    ...(spendOnly?.monocoloredChosen === true
      ? (['ability:manaSpendOnlyMonocolored'] as const)
      : []),
    ...(spendOnly?.fromGraveyard === true ? (['ability:manaSpendOnlyFromGraveyard'] as const) : []),
    ...(spendOnly?.colorless === true ? (['ability:manaSpendOnlyColorless'] as const) : []),
    ...(spendOnly?.devoid === true ? (['ability:manaSpendOnlyDevoid'] as const) : []),
    ...(spendOnly?.legendary === true ? (['ability:manaSpendOnlyLegendary'] as const) : []),
    ...(spendOnly?.multicolored === true ? (['ability:manaSpendOnlyMulticolored'] as const) : []),
    // Issue 115 (Eldrazi Temple): colorless spells of a subtype, and the abilities of colorless permanents of it.
    ...(spendOnly?.colorless === true && spendOnly.subtypes !== undefined
      ? (['ability:manaSpendOnlyColorlessKind'] as const)
      : []),
    ...(spendOnly?.notOwned === true ? (['ability:manaSpendOnlyNotOwned'] as const) : []),
    ...(spendOnly?.commander === true ? (['ability:manaSpendOnlyCommander'] as const) : []),
    ...(spendOnly?.turnFaceUp === true ? (['ability:manaSpendOnlyTurnFaceUp'] as const) : []),
    ...(spendOnly?.foretell === true ? (['ability:manaSpendOnlyForetell'] as const) : []),
    ...(riderClause === undefined ? [] : (['ability:manaSpentRider'] as const)),
    // D-328: the rider copies the spell the mana is spent on.
    ...(spentRider !== undefined &&
    spentRider !== null &&
    typeof spentRider.grants === 'object' &&
    'copySpell' in spentRider.grants
      ? (['ability:manaSpentRiderCopy'] as const)
      : []),
    ...(spentRider !== undefined &&
    spentRider !== null &&
    typeof spentRider.grants === 'object' &&
    ('countersCommanderCasts' in spentRider.grants || 'counters' in spentRider.grants)
      ? (['ability:manaSpentRiderCounters'] as const)
      : []),
    ...(spentRider !== undefined &&
    spentRider !== null &&
    typeof spentRider.grants === 'object' &&
    'exileLinked' in spentRider.grants
      ? (['ability:manaSpentRiderExile'] as const)
      : []),
    ...(spentRider !== undefined && spentRider !== null && spentRider.grants === 'uncounterable'
      ? (['ability:manaSpentRiderUncounterable'] as const)
      : []),
    // Sunken Palace: the rider also names the abilities the mana is spent on, and copies them.
    ...(spentRider?.orAbility === true ? (['ability:manaSpentRiderCopyAbility'] as const) : []),
    ...(production.kind === 'anyCombination' && production.distinct === true
      ? (['ability:manaDistinctColors'] as const)
      : []),
    ...(production.kind === 'anyCombination' && production.colors !== undefined
      ? (['ability:manaColorSubset'] as const)
      : []),
  ];
  const blocked = gate(ability, needs);
  if (blocked !== null) return blocked;
  const taps = costs.value.filter((c) => c.kind === 'tap').length;
  const manas = costs.value.filter((c) => c.kind === 'mana').length;
  const lives = costs.value.filter((c) => c.kind === 'payLife').length;
  const mills = costs.value.filter((c) => c.kind === 'mill').length;
  // CR 118.3, 406.1 (Sunken Palace): "Exile seven cards from your graveyard", one such cost, a fixed number of cards.
  const exiles = costs.value.filter((c) => c.kind === 'exileFromGraveyard').length;
  // CR 113.6b, 118.3 (Simian Spirit Guide): "Exile this card from your hand", the only cost of a mana ability that works from the hand.
  const handExile = costs.value.filter((c) => c.kind === 'exileThis').length;
  if (handExile > 0 && (handExile !== 1 || costs.value.length !== 1)) return failure(ability);
  // Issue 105 (Aether Hub, CR 107.14): "Pay {E}", one such cost.
  const energies = costs.value.filter((c) => c.kind === 'energy').length;
  // Issue 245 (Vivid Grove): "Remove a charge counter from ~", one such cost of the permanent itself.
  const removals = costs.value.filter((c) => c.kind === 'removeCounters').length;
  // CR 118.3, 122.1 (Wall of Roots): "Put a -0/-1 counter on ~", one such cost, the permanent itself; it pays for the ability like a counter taken off it.
  const additions = costs.value.filter((c) => c.kind === 'putCounters').length;
  // CR 701.9, 118.3 (Lion's Eye Diamond): "Discard your hand", once; or "Discard a card" (Skirge Familiar), one card of the hand, any card.
  const discards = costs.value.filter((c) => c.kind === 'discard');
  const plainCardDiscard = (c: (typeof discards)[number]): boolean =>
    c.kind === 'discard' &&
    c.count === 1 &&
    Object.keys(c).every((k) => k === 'kind' || k === 'count');
  if (discards.some((c) => c.kind !== 'discard' || (c.hand !== true && !plainCardDiscard(c)))) {
    return failure(ability);
  }
  // Issue 144 (Arena of Glory, CR 701.43a): "Exert ~", the permanent itself, once.
  const exerts = costs.value.filter((c) => c.kind === 'exert').length;
  const sacrifices = costs.value.filter((c) => c.kind === 'sacrifice');
  // D-625 (CR 118.3, 605.3b): "Tap an untapped creature you control" once, chosen as the ability is activated; never together with a sacrifice (two choices to name).
  const tapsOther = costs.value.filter((c) => c.kind === 'tapPermanents');
  // CR 107.3 (Hazel of the Rootbloom): "Tap X untapped tokens you control", once, paired with the production of X mana in any combination of colors.
  const permanentExiles = costs.value.filter((c) => c.kind === 'exilePermanent');
  const tapsXs = costs.value.filter((c) => c.kind === 'tapPermanentsX');
  // CR 605.3b, 701.21a (stage P63, D-216): the permanent itself ("Sacrifice this artifact: Add ...") or one of a kind the controller has ("Sacrifice a Spirit:
  // Add {R}."), one only: the engine chooses it as the ability is activated, or the payment names it.
  const selfOnly = sacrifices.every((c) => c.kind === 'sacrifice' && c.count === undefined);
  // `{T}`, the sacrifice of itself or a counter taken off it pays for it (a Treasure, a Gold token with no `{T}`, or "Remove a charge counter from ~": Mana Bloom).
  const shaped =
    taps <= 1 &&
    (taps === 1 ||
      sacrifices.length === 1 ||
      permanentExiles.length === 1 ||
      handExile === 1 ||
      removals === 1 ||
      // Molten Slagheap: "{1}, Remove X storage counters from ~" needs no {T}.
      removing.length === 1 ||
      additions === 1 ||
      lives === 1 ||
      energies === 1 ||
      // Relic of Legends (CR 605.3b): "Tap an untapped legendary creature you control: Add one mana of any color." needs no {T} of its own.
      tapsOther.length === 1 ||
      tapsXs.length === 1 ||
      // Skirge Familiar (CR 605.1a): "Discard a card: Add {B}." needs no {T}.
      (discards.length === 1 && discards.every(plainCardDiscard)) ||
      // Jeskai Devotee (CR 602.5b, 605.1a, 605.3a): "{1}: Add {U}, {R}, or {W}. Activate only once each turn." is paid by its mana cost alone, and the limit keeps it to one use a turn.
      (manas === 1 && restrictions.value.oncePerTurn === true)) &&
    manas <= 1 &&
    lives <= 1 &&
    mills <= 1 &&
    exiles <= 1 &&
    handExile <= 1 &&
    energies <= 1 &&
    removals <= 1 &&
    removing.length <= 1 &&
    additions <= 1 &&
    exerts <= 1 &&
    discards.length <= 1 &&
    sacrifices.length <= 1 &&
    tapsOther.length <= 1 &&
    tapsXs.length <= 1 &&
    (tapsOther.length === 0 || sacrifices.length === 0) &&
    permanentExiles.length <= 1 &&
    (permanentExiles.length === 0 || (sacrifices.length === 0 && tapsOther.length === 0)) &&
    (tapsXs.length === 0 || (sacrifices.length === 0 && tapsOther.length === 0)) &&
    selfOnly &&
    taps +
      manas +
      lives +
      mills +
      exiles +
      handExile +
      energies +
      removals +
      removing.length +
      additions +
      exerts +
      discards.length +
      sacrifices.length +
      tapsOther.length +
      tapsXs.length +
      permanentExiles.length ===
      costs.value.length &&
    effects.every(isAlso) &&
    rest.every(plainClause);
  if (!shaped) return failure(ability);
  // CR 700.5 (Devotion), 605.3b: devotion is read as the ability is activated, before its costs are paid, so a cost that can take a permanent off the battlefield
  // (a sacrifice) would leave the permanent's own symbols counted, where the ability resolves after the cost. Refused, never guessed.
  if (colorChosen && sacrifices.length > 0) return failure(ability);
  const also = effects.filter(isAlso);
  const value: ManaAbility = {
    kind: 'mana',
    cost: costs.value,
    production,
    ...(also.length > 0 ? { also } : {}),
    ...(spendOnly === undefined || spendOnly === null ? {} : { spendOnly }),
    ...(spentRider === undefined || spentRider === null ? {} : { spentRider }),
    ...(restrictions.value.activateOnlyIf === undefined
      ? {}
      : { activateOnlyIf: restrictions.value.activateOnlyIf }),
    ...(restrictions.value.oncePerTurn === true ? { oncePerTurn: true as const } : {}),
    ...(restrictions.value.asInstant === true ? { asInstant: true as const } : {}),
    ...(toChosenPlayer ? { toChosenPlayer: true as const } : {}),
    ...(handExile === 1 ? { functionsIn: 'hand' as const } : {}),
  };
  return { ok: true, value: [value], rule: 'mana.tap-add' };
}

/**
 * "{T}: Put a charge counter on ~. Add X mana of any one color, where X is the number of charge counters on ~." (Empowered Autogenerator; CR 605.1a, 605.3b, 122.6): a mana ability whose
 * first instruction puts counters on its own permanent, which the engine's `putCounter` does before the mana is added (the amount counts after). Exactly these two sentences, each of one
 * instruction, the first a number of counters of a named kind on `~`; the second is read as any mana ability is.
 *
 * "{T}: Add {R}. Put a stash counter on ~." (Glittering Stockpile; CR 605.1a, 605.3b, 122.6): the same two sentences in the other order. The engine puts the counters first, which no
 * one can tell from putting them after the mana when the mana does not depend on the counters, so this order is read only for mana that is a fixed amount or one color of a choice (never an
 * amount that counts something). Null when the ability is not of one of these shapes (the ordinary reading follows).
 */
function lowerCounterThenMana(
  ability: Activated,
  faceTypes: readonly string[],
): LowerResult<readonly Ability[]> | null {
  const [first, second, ...more] = ability.body.sentences;
  if (first === undefined || second === undefined || more.length > 0) return null;
  const [one, ...firstMore] = first.clauses;
  const [two, ...secondMore] = second.clauses;
  const manaFirst = one?.verb === 'addMana' && two?.verb === 'addCounters';
  const counterFirst = one?.verb === 'addCounters' && two?.verb === 'addMana';
  if (!manaFirst && !counterFirst) return null;
  const put = counterFirst ? one : two;
  const add = counterFirst ? two : one;
  const putSentence = counterFirst ? first : second;
  const addSentence = counterFirst ? second : first;
  if (put === undefined || add === undefined) return null;
  if (
    firstMore.length > 0 ||
    secondMore.length > 0 ||
    !plainClause(put) ||
    putSentence.condition !== undefined ||
    putSentence.where !== undefined ||
    putSentence.instead === true ||
    putSentence.otherwise === true ||
    putSentence.delayed !== undefined
  ) {
    return failure(ability);
  }
  const counter = put.args.counter;
  const objects = put.args.objects;
  if (counter?.kind !== 'counterSpec' || objects?.kind !== 'noun' || objects.det !== 'self') {
    return failure(ability);
  }
  const count = amountArg(put, 'count', newContext('ability', faceTypes));
  if (!count.ok) return count;
  if (typeof count.value !== 'number' || count.value < 1) return failure(ability);
  const base = lowerManaAbility(
    { ...ability, body: { ...ability.body, sentences: [addSentence] } },
    addSentence.clauses,
    faceTypes,
  );
  if (base === null || !base.ok) return base;
  const [mana] = base.value;
  if (mana?.kind !== 'mana') return failure(ability);
  if (manaFirst && !COUNTER_BLIND_PRODUCTION.has(productionShape(mana.production))) {
    return failure(ability);
  }
  const blocked = gate(ability, ['ability:manaPutCounter']);
  if (blocked !== null) return blocked;
  return {
    ok: true,
    value: [{ ...mana, putCounter: { counter: counter.name, count: count.value } }],
    rule: base.rule,
  };
}

/** The productions that read nothing of the game, so the counters may be put before them (`lowerCounterThenMana`). */
const COUNTER_BLIND_PRODUCTION: ReadonlySet<string> = new Set([
  'fixed',
  'anyColor',
  'oneOf',
  'anyCombination',
  'combination',
]);

/** The kind of a production, `fixed-times` for a fixed one that counts something. */
function productionShape(production: ManaProduction): string {
  return production.kind === 'fixed' && production.times !== undefined
    ? 'fixed-times'
    : production.kind;
}

/**
 * "{2}, {T}: Choose a color. Add an amount of mana of that color equal to your devotion to that color." (Nykthos, Shrine to Nyx; CR 605.3b, 700.5): the mana ability of the
 * second sentence with the engine's `anyColorDevotion`, whose color the player chooses as it resolves (the first sentence says so, and makes no instruction of its own).
 * Exactly these two sentences, each of one instruction. Null when the ability is not of this shape (the ordinary reading follows, which refuses "that color" with no color
 * chosen before it).
 */
function lowerChosenColorDevotion(
  ability: Activated,
  faceTypes: readonly string[],
): LowerResult<readonly Ability[]> | null {
  const [first, second, ...more] = ability.body.sentences;
  if (first === undefined || second === undefined || more.length > 1) return null;
  // Queen's Diamond (CR 106.6): a third sentence "Spend this mana only to ..." is about the mana the second one adds; the ordinary lowering reads it.
  const [third] = more;
  if (
    third !== undefined &&
    (third.clauses.length !== 1 || third.clauses[0]?.verb !== 'spendOnly')
  ) {
    return null;
  }
  const [choose, ...firstMore] = first.clauses;
  const [add, ...secondMore] = second.clauses;
  if (
    choose === undefined ||
    add === undefined ||
    firstMore.length > 0 ||
    secondMore.length > 0 ||
    choose.verb !== 'chooseColor' ||
    add.verb !== 'addMana' ||
    add.args.mana?.kind !== 'manaSpec' ||
    (add.args.mana.what.kind !== 'devotionToChosenColor' &&
      add.args.mana.what.kind !== 'thatColor') ||
    !plainClause(choose) ||
    !plainClause(add) ||
    first.condition !== undefined ||
    first.where !== undefined ||
    first.instead === true
  ) {
    return null;
  }
  return lowerManaAbility(
    {
      ...ability,
      body: { ...ability.body, sentences: third === undefined ? [second] : [second, third] },
    },
    third === undefined ? [add] : [add, ...third.clauses],
    faceTypes,
    true,
  );
}

/**
 * "{T}: Add one mana of any color. If you control a creature with power 4 or greater, add two mana of any one color instead." (stage P32,
 * D-147, CR 605.3b, 608.2c, 614.1a): the mana ability of the first sentence with the engine's `instead`, the production the second
 * sentence says while its condition holds. Exactly these two sentences, each one instruction that adds mana and nothing else; the
 * condition is read for the controller as the ability is activated and wherever the engine asks what the source can make. Null when
 * the ability is not of this shape (the ordinary reading follows).
 */
function lowerManaInstead(
  ability: Activated,
  faceTypes: readonly string[],
): LowerResult<readonly Ability[]> | null {
  const [first, second, ...more] = ability.body.sentences;
  if (first === undefined || second === undefined || more.length > 0) return null;
  if (second.instead !== true || second.condition === undefined) return null;
  const [one, ...firstMore] = first.clauses;
  const [other, ...secondMore] = second.clauses;
  const spec = other?.args.mana;
  if (
    one === undefined ||
    other === undefined ||
    firstMore.length > 0 ||
    secondMore.length > 0 ||
    one.verb !== 'addMana' ||
    other.verb !== 'addMana' ||
    spec?.kind !== 'manaSpec' ||
    spec.what.kind === 'devotionToChosenColor' ||
    !plainClause(other) ||
    first.condition !== undefined ||
    first.where !== undefined ||
    second.where !== undefined ||
    one.args.additional !== undefined ||
    other.args.additional !== undefined
  ) {
    return null;
  }
  // The ability of the first sentence alone, as any mana ability is read.
  const base = lowerManaAbility(
    { ...ability, body: { ...ability.body, sentences: [first] } },
    [one],
    faceTypes,
  );
  if (base === null || !base.ok) return base;
  const [mana] = base.value;
  if (mana?.kind !== 'mana') return failure(ability);
  // "If a card is exiled with ~" (Ugin's Labyrinth, CR 607.2a): a test of the linked cards, read as the mana is asked for, not only as an intervening "if".
  const test = second.condition.test;
  const asked =
    test.kind === 'cardsExiledWithSelf'
      ? { ...second.condition, test: { ...test, anyUse: true as const } }
      : second.condition;
  const condition = lowerCondition(asked, false, newContext('ability', faceTypes));
  if (!condition.ok) return condition;
  // "add three mana of that type instead" (Incubation Druid, CR 106.7, 605.3b): the first sentence's "could produce" production, with all `count` mana of the type chosen.
  const production =
    spec.what.kind === 'couldProduceThatType'
      ? mana.production.kind === 'couldProduce' && mana.production.count === undefined
        ? { ...mana.production, count: spec.what.count }
        : null
      : lowerMana(spec);
  if (production === null) return failure(ability);
  const blocked = gate(ability, [
    'ability:manaInstead',
    `manaProduction:${production.kind}`,
    ...(production.kind === 'anyCombination' && production.distinct === true
      ? (['ability:manaDistinctColors'] as const)
      : []),
    ...(production.kind === 'anyCombination' && production.colors !== undefined
      ? (['ability:manaColorSubset'] as const)
      : []),
  ]);
  if (blocked !== null) return blocked;
  return {
    ok: true,
    value: [{ ...mana, instead: { condition: condition.value, production } }],
    rule: 'mana.tap-add',
  };
}

/**
 * The mana ability a static ability gives: `Lands you control have "{T}: Add one mana of any
 * color."` (CR 613.1f, 605.1a). The quoted text is read as an activated ability, and only what lowers
 * to a mana ability is given: the engine's `grantAbility` takes no other kind.
 */
export function lowerGrantedMana(
  quoted: IrQuotedAbility,
  faceTypes: readonly string[],
): LowerResult<ManaAbility> {
  const { ability } = quoted;
  if (ability.kind !== 'activated') return failure(quoted);
  const clauses = ability.body.sentences.flatMap((s) => s.clauses);
  const lowered = lowerManaAbility(ability, clauses, faceTypes);
  if (lowered === null) return failure(quoted);
  if (!lowered.ok) return lowered;
  const [only] = lowered.value;
  return only?.kind === 'mana' ? { ok: true, value: only, rule: lowered.rule } : failure(quoted);
}

/** What the "Activate only ..." sentences of an ability say, lowered. */
interface Restrictions {
  readonly timing?: 'sorcery';
  readonly activateOnlyIf?: Condition;
  /** "This ability costs {4} less to activate if ..." (stage P30, D-135, CR 601.2f). */
  readonly costReducedIf?: { readonly generic: number; readonly condition: Condition };
  /** "This ability costs {2} less to activate if it targets two creatures you control." (Wayta, CR 601.2f, 602.2b): read once the targets are chosen. */
  readonly costReducedIfTargets?: {
    readonly generic: number;
    readonly filter: ObjectFilter;
    readonly count?: number;
  };
  /** "This ability costs {1} less to activate for each other artifact you control." (stage P31, D-140, CR 601.2f). */
  readonly costReducedBy?: { readonly amount: Amount };
  /** "This ability costs {1} more to activate for each card in your hand." (Loreseeker's Stone, CR 601.2f). */
  readonly costIncreasedBy?: { readonly amount: Amount };
  /** "Activate only once each turn." (stage P31, D-140, CR 602.5b). */
  readonly oncePerTurn?: true;
  /** "Activate only as an instant." (CR 605.3a): a mana ability's. */
  readonly asInstant?: true;
  /** "Boast — [Cost]: [Effect]" (CR 702.142a): the ability is a Boast ability, which "Boast abilities you activate cost {1} less" names. */
  readonly boast?: true;
  /** "Activate no more than twice each turn." (CR 602.5b): at most this many activations a turn, 2 or more. */
  readonly timesPerTurn?: number;
  /** "Activate only once." (Stalking Leonin): once in the life of the object, the engine's `exhaust` count. */
  readonly once?: true;
  /** "Activate only if ~ is on the battlefield or in your graveyard." (Skyblade's Boon, CR 113.6b): the engine's `alsoFunctionsInGraveyard`. */
  readonly alsoInGraveyard?: true;
  /** "Only your opponents may activate this ability" (CR 602.2); "Only the player ~ is attacking may activate this ability" (Capricopian). */
  readonly activator?: 'opponents' | 'attackedPlayer' | 'anyPlayer';
  /** "X can't be 0." (Lair of the Hydra, CR 107.3a, 602.2b): the X announced is at least 1. */
  readonly xNotZero?: true;
}

/**
 * "Activate only as a sorcery" (CR 602.5d) and "Activate only if <condition>" (CR 602.5b) are the
 * restrictions read. Each at most once: two of the same kind are not Oracle text, and the engine
 * has one slot for each. A mana ability has no timing (`allowTiming` false); a condition needs
 * the engine's `ability:activateOnlyIf`.
 */
function restrictionsOf(
  ability: Activated,
  allowTiming: boolean,
  allowOnce = allowTiming,
  /** A mana ability only: "Activate only as an instant." (CR 605.3a). */
  allowInstant = false,
): LowerResult<Restrictions> {
  let timing: 'sorcery' | undefined;
  let activateOnlyIf: Condition | undefined;
  let costReducedIf: Restrictions['costReducedIf'];
  let costReducedBy: Restrictions['costReducedBy'];
  let costIncreasedBy: Restrictions['costIncreasedBy'];
  let costReducedIfTargets: Restrictions['costReducedIfTargets'];
  let oncePerTurn = false;
  let timesPerTurn: number | undefined;
  let once = false;
  let alsoInGraveyard = false;
  let activator: 'opponents' | 'attackedPlayer' | 'anyPlayer' | undefined;
  let xNotZero = false;
  let asInstant = false;
  // CR 702.142a (Boast): "Boast — [Cost]: [Effect]" means "[Cost]: [Effect]. Activate only if this creature attacked this turn and only once each turn."
  if (ability.boast === true) {
    if (!allowOnce) return failure(ability);
    const blocked = gate(ability, [
      'ability:oncePerTurn',
      'ability:activateOnlyIf',
      'condition:thisAttackedThisTurn',
    ]);
    if (blocked !== null) return blocked;
    activateOnlyIf = { kind: 'thisAttackedThisTurn' };
    oncePerTurn = true;
  }
  // CR 702.57b (Forecast): activated only during the upkeep of the card's owner (who has it in hand) and only once each turn. A restriction of its own is not read, and neither
  // is a mana ability.
  if (ability.forecast === true) {
    if (!allowTiming || ability.boast === true || ability.restrictions.length > 0) {
      return failure(ability);
    }
    const blocked = gate(ability, [
      'ability:forecast',
      'ability:oncePerTurn',
      'ability:activateOnlyIf',
      'condition:yourUpkeep',
    ]);
    if (blocked !== null) return blocked;
    activateOnlyIf = { kind: 'yourUpkeep' };
    oncePerTurn = true;
  }
  for (const restriction of ability.restrictions) {
    // "Activate only as an instant." (CR 605.3a): a mana ability that is activated only with priority; said once, alone in its sentence.
    if (restriction.timing === 'instant') {
      if (!allowInstant || asInstant || restriction.condition !== undefined) {
        return failure(restriction);
      }
      const blocked = gate(restriction, ['ability:manaAsInstant']);
      if (blocked !== null) return blocked;
      asInstant = true;
      continue;
    }
    // "This ability costs {1} less to activate for each other artifact you control." (stage P31, D-140, CR 601.2f): an amount read as
    // the ability is activated, for its controller, off the generic part of an ordinary activation's mana cost.
    if (restriction.costReducedBy !== undefined) {
      if (!allowTiming || costReducedBy !== undefined) return failure(restriction);
      const blocked = gate(restriction, ['ability:costReducedBy']);
      if (blocked !== null) return blocked;
      const amount = lowerAmount(
        restriction.costReducedBy,
        newContext('ability', []),
        restriction.rule,
      );
      if (!amount.ok) return amount;
      // A plain number is not "for each" anything: the reading always counts.
      if (typeof amount.value === 'number') return failure(restriction);
      costReducedBy = { amount: amount.value };
      continue;
    }
    // "This ability costs {1} more to activate for each card in your hand." (Loreseeker's Stone, CR 601.2f): the same reading, added.
    if (restriction.costIncreasedBy !== undefined) {
      if (!allowTiming || costIncreasedBy !== undefined) return failure(restriction);
      const blocked = gate(restriction, ['ability:costIncreasedBy']);
      if (blocked !== null) return blocked;
      const amount = lowerAmount(
        restriction.costIncreasedBy,
        newContext('ability', []),
        restriction.rule,
      );
      if (!amount.ok) return amount;
      if (typeof amount.value === 'number') return failure(restriction);
      costIncreasedBy = { amount: amount.value };
      continue;
    }
    // "Activate only once each turn." (stage P31, D-140, CR 602.5b): an ordinary activation's own count; a mana ability has none.
    if (restriction.perTurn !== undefined && restriction.perTurn >= 2) {
      // "Activate no more than twice each turn." (CR 602.5b): an ordinary activation only, not with another per-turn limit, a timing or a test.
      if (!allowTiming || timesPerTurn !== undefined || oncePerTurn) return failure(restriction);
      if (restriction.condition !== undefined || restriction.timing !== undefined) {
        return failure(restriction);
      }
      const blocked = gate(restriction, ['ability:timesPerTurn']);
      if (blocked !== null) return blocked;
      timesPerTurn = restriction.perTurn;
      continue;
    }
    if (restriction.perTurn !== undefined) {
      if (!allowOnce || oncePerTurn || restriction.perTurn !== 1) return failure(restriction);
      // Licia (CR 602.5b): "Activate only during your turn and only once each turn." carries the turn test too, on an ordinary activation only.
      if (restriction.condition !== undefined) {
        // A mana ability (`allowInstant`) reads only the turn test (Vivi Ornitier): "Activate only during your turn and only once each turn."
        const turnTest = allowInstant && restriction.condition.test.kind === 'yourTurn';
        if ((!allowTiming && !turnTest) || activateOnlyIf !== undefined) {
          return failure(restriction);
        }
        const testBlocked = gate(restriction, ['ability:activateOnlyIf']);
        if (testBlocked !== null) return testBlocked;
        const condition = lowerCondition(restriction.condition);
        if (!condition.ok) return condition;
        activateOnlyIf = condition.value;
      }
      // Issue 345 (Invigorating Hot Spring): "Activate only as a sorcery and only once each turn." says both in one sentence.
      if (restriction.timing !== undefined) {
        if (!allowTiming || timing !== undefined) return failure(restriction);
        timing = 'sorcery';
      }
      const blocked = gate(restriction, ['ability:oncePerTurn']);
      if (blocked !== null) return blocked;
      oncePerTurn = true;
      continue;
    }
    // "Activate only once." (Stalking Leonin): the ability of this object may be activated once, whenever; the engine counts it as it counts Exhaust (CR 702.177a). An ordinary activation only.
    if (restriction.once !== undefined) {
      if (!allowTiming || once) return failure(restriction);
      const blocked = gate(restriction, ['ability:exhaust']);
      if (blocked !== null) return blocked;
      once = true;
      continue;
    }
    // "Activate only if ~ is on the battlefield or in your graveyard." (Skyblade's Boon, CR 113.6b): the zones the ability works from, an ordinary activation only.
    if (restriction.alsoInGraveyard === true) {
      if (!allowTiming || alsoInGraveyard) return failure(restriction);
      const blocked = gate(restriction, ['ability:activatedAlsoInGraveyard']);
      if (blocked !== null) return blocked;
      alsoInGraveyard = true;
      continue;
    }
    // "This ability costs {4} less to activate if an opponent controls four or more nonbasic lands." (stage P30, CR 601.2f): the
    // engine takes the generic mana off the cost of an ordinary activation when the condition holds as it is activated.
    if (restriction.costReduction !== undefined) {
      const { amount, condition } = restriction.costReduction;
      if (
        !allowTiming ||
        costReducedIf !== undefined ||
        costReducedIfTargets !== undefined ||
        amount.kind !== 'number'
      ) {
        return failure(restriction);
      }
      // Wayta (CR 601.2c, 601.2f, 602.2b): a reduction by what the ability targets is worked out once the targets are chosen, not as it is activated.
      if (condition.test.kind === 'spellTargets') {
        const blocked = gate(restriction, ['ability:costReducedIfTargets']);
        if (blocked !== null) return blocked;
        const filter = lowerFilter(condition.test.noun);
        if (!filter.ok) return filter;
        costReducedIfTargets = {
          generic: amount.value,
          filter: filter.value,
          ...(condition.test.count === undefined ? {} : { count: condition.test.count }),
        };
        continue;
      }
      const blocked = gate(restriction, ['ability:costReducedIf']);
      if (blocked !== null) return blocked;
      const lowered = lowerCondition(condition);
      if (!lowered.ok) return lowered;
      costReducedIf = { generic: amount.value, condition: lowered.value };
      continue;
    }
    // "X can't be 0." (CR 107.3a, 602.2b): an ordinary activation only; `prepare` checks that its cost has an {X}.
    if (restriction.xNotZero === true) {
      if (!allowTiming || xNotZero) return failure(restriction);
      const blocked = gate(restriction, ['ability:activatedXNotZero']);
      if (blocked !== null) return blocked;
      xNotZero = true;
      continue;
    }
    // "Only your opponents may activate this ability [and only as a sorcery]." (CR 602.2): who may activate; an ordinary activation only.
    if (restriction.activator !== undefined) {
      if (!allowTiming || activator !== undefined || restriction.condition !== undefined) {
        return failure(restriction);
      }
      const blocked = gate(restriction, [
        restriction.activator === 'opponents'
          ? 'ability:activatorOpponents'
          : restriction.activator === 'anyPlayer'
            ? 'ability:activatorAnyPlayer'
            : 'ability:activatorAttackedPlayer',
      ]);
      if (blocked !== null) return blocked;
      activator = restriction.activator;
      // "... and only during the declare attackers step." (Capricopian, CR 602.5b): the engine's `duringStep` as the test of the activation.
      if (restriction.duringStep !== undefined) {
        if (activateOnlyIf !== undefined) return failure(restriction);
        const stepBlocked = gate(restriction, ['ability:activateOnlyIf', 'condition:duringStep']);
        if (stepBlocked !== null) return stepBlocked;
        activateOnlyIf = { kind: 'duringStep', step: restriction.duringStep };
      }
      if (restriction.timing === 'sorcery') {
        if (timing !== undefined) return failure(restriction);
        timing = 'sorcery';
      }
      continue;
    }
    // One sentence may say both ("Activate only if you control a Swamp and only as a sorcery.", stage P29).
    if (restriction.timing === undefined && restriction.condition === undefined) {
      return failure(restriction);
    }
    if (restriction.timing === 'sorcery') {
      if (!allowTiming || timing !== undefined) return failure(restriction);
      timing = 'sorcery';
    }
    if (restriction.condition !== undefined) {
      if (activateOnlyIf !== undefined) return failure(restriction);
      const blocked = gate(restriction, ['ability:activateOnlyIf']);
      if (blocked !== null) return blocked;
      const condition = lowerCondition(restriction.condition);
      if (!condition.ok) return condition;
      activateOnlyIf = condition.value;
    }
  }
  const value: Restrictions = {
    ...(timing === undefined ? {} : { timing }),
    ...(activateOnlyIf === undefined ? {} : { activateOnlyIf }),
    ...(costReducedIf === undefined ? {} : { costReducedIf }),
    ...(costReducedBy === undefined ? {} : { costReducedBy }),
    ...(costIncreasedBy === undefined ? {} : { costIncreasedBy }),
    ...(costReducedIfTargets === undefined ? {} : { costReducedIfTargets }),
    ...(oncePerTurn ? { oncePerTurn: true as const } : {}),
    ...(ability.boast === true ? { boast: true as const } : {}),
    ...(timesPerTurn === undefined ? {} : { timesPerTurn }),
    ...(once ? { once: true as const } : {}),
    ...(alsoInGraveyard ? { alsoInGraveyard: true as const } : {}),
    ...(activator === undefined ? {} : { activator }),
    ...(xNotZero ? { xNotZero: true as const } : {}),
    ...(asInstant ? { asInstant: true as const } : {}),
  };
  return { ok: true, value, rule: ability.rule };
}

/**
 * The costs, the restrictions and the gate that an ordinary activation and a modal one share
 * (CR 602.2): what is paid, what the engine pays, and when the ability may be activated.
 */
interface Prepared {
  readonly costs: readonly Cost[];
  readonly hasX: boolean;
  readonly restrictions: Restrictions;
}

function prepare(
  ability: Activated,
  ctx: LowerContext,
  extra: readonly FeatureRef[],
): LowerResult<Prepared> {
  const costs = lowerCosts(ability, true);
  if (!costs.ok) return costs;
  const hasX = costs.value.some(
    (c) =>
      c.kind === 'payXLife' ||
      (c.kind === 'mana' && c.symbols.includes('X')) ||
      // "−X" of a loyalty ability (stage P47, D-202): X is announced as the ability is activated.
      (c.kind === 'loyalty' && c.change === 'x') ||
      // "Sacrifice X creatures" (D-488, CR 107.3a): the X is announced as the ability is activated.
      (c.kind === 'sacrifice' && c.countX === true) ||
      // Issue 101 (CR 107.3a): "Discard X cards".
      (c.kind === 'discard' && c.countX === true) ||
      // Moxite Refinery (CR 107.3a, 602.2b): "Remove X counters from an artifact or creature you control".
      (c.kind === 'removeCounters' && c.countX === true) ||
      // Issue 114 (Sphinx of the Revelation, CR 107.3a): "Pay X {E}".
      (c.kind === 'energy' && c.countX === true) ||
      // Belisarius Cawl (CR 107.3a): "Tap X untapped creatures you control".
      (c.kind === 'tapPermanents' && c.countX === true) ||
      // Taigam, Sidisi's Hand (CR 107.3a): "Exile X cards from your graveyard" with no {X} in the mana cost.
      (c.kind === 'exileFromGraveyard' && c.countX === true),
  );
  // CR 606.2 (stage P47, D-202): a loyalty symbol is the cost of an ability of a planeswalker, once, and nothing else is paid with it
  // that the rules of 606 do not know (a loyalty ability has no "Activate only" restriction of its own, CR 606.3).
  const loyaltyCosts = costs.value.filter((c) => c.kind === 'loyalty').length;
  if (loyaltyCosts > 0) {
    if (!ctx.faceTypes.includes('planeswalker') || loyaltyCosts > 1 || costs.value.length > 1) {
      return failure(ability);
    }
    // CR 602.5b, 606.3 (Jace, Reality Sculptor): "Activate only if <condition>" restricts a loyalty ability besides CR 606.3's own limit; no other restriction is read on one.
    if (
      ability.restrictions.some(
        (r) => r.rule !== 'restriction.if' || r.timing !== undefined || r.condition === undefined,
      )
    ) {
      return failure(ability);
    }
  }
  const blocked = gate(ability, [
    'ability:activated',
    ...extra,
    ...costs.value.map((c): FeatureRef => `cost:${c.kind}`),
    ...(hasX ? (['ability:xCost'] as const) : []),
    ...(costs.value.some((c) => c.kind === 'sacrifice' && c.countX === true)
      ? (['ability:sacrificeX'] as const)
      : []),
    ...(costs.value.some((c) => c.kind === 'discard' && c.countX === true)
      ? (['ability:discardCostX'] as const)
      : []),
    // Kozilek, the Great Distortion: "Discard a card with mana value X".
    ...(costs.value.some((c) => c.kind === 'discard' && c.manaValueOfTarget === true)
      ? (['ability:discardManaValueOfTarget'] as const)
      : []),
    // Moxite Refinery: "Remove X counters from an artifact or creature you control".
    ...(costs.value.some((c) => c.kind === 'removeCounters' && c.countX === true)
      ? (['ability:removeCountersX'] as const)
      : []),
    // Belisarius Cawl: "Tap X untapped creatures you control".
    ...(costs.value.some((c) => c.kind === 'tapPermanents' && c.countX === true)
      ? (['ability:tapCostX'] as const)
      : []),
    // Issue 102 (Necropolis Fiend): "Exile X cards from your graveyard".
    ...(costs.value.some((c) => c.kind === 'exileFromGraveyard' && c.countX === true)
      ? (['ability:exileFromGraveyardX'] as const)
      : []),
    // CR 107.3a, 202.3 (Osgir, the Reconstructor): "Exile an artifact card with mana value X from your graveyard".
    ...(costs.value.some((c) => c.kind === 'exileFromGraveyard' && c.filter.manaValueX === true)
      ? (['ability:exileFromGraveyardManaValueX'] as const)
      : []),
    // Issue 114 (Sphinx of the Revelation): "Pay X {E}".
    ...(costs.value.some((c) => c.kind === 'energy' && c.countX === true)
      ? (['ability:energyCostX'] as const)
      : []),
    // D-583: "Sacrifice one or more artifacts".
    ...(costs.value.some((c) => c.kind === 'sacrifice' && c.atLeastOne === true)
      ? (['ability:sacrificeOneOrMore'] as const)
      : []),
    // CR 701.21a: "Sacrifice a Swamp and a Forest".
    ...(costs.value.some((c) => c.kind === 'sacrifice' && c.alongside !== undefined)
      ? (['ability:sacrificeEach'] as const)
      : []),
    // CR 201.2, 701.21a (Transmutation Font): "Sacrifice three artifact tokens with different names".
    ...(costs.value.some((c) => c.kind === 'sacrifice' && c.differentNames === true)
      ? (['ability:sacrificeDifferentNames'] as const)
      : []),
  ]);
  if (blocked !== null) return blocked;
  // D-625: a cost that taps permanents may come with a mana cost and {T} (the permanents are chosen before the mana is paid); the engine still
  // refuses a second one and Crew (`activationCostIssues`).
  // The engine pays one sacrifice and one discard (`breakDown` in the engine's
  // rules/activate-costs.ts): an ability with two of either is never offered.
  if (costs.value.filter((c) => c.kind === 'sacrifice').length > 1) return failure(ability);
  if (costs.value.filter((c) => c.kind === 'discard').length > 1) return failure(ability);
  const restrictions = restrictionsOf(ability, true);
  if (!restrictions.ok) return restrictions;
  // CR 107.3a: "X can't be 0" says something only of an X the engine announces: an {X} of the mana cost, or "Sacrifice X artifacts".
  if (
    restrictions.value.xNotZero === true &&
    !costs.value.some(
      (c) =>
        (c.kind === 'mana' && c.symbols.includes('X')) ||
        (c.kind === 'sacrifice' && c.countX === true),
    )
  ) {
    return failure(ability);
  }
  // A cost that sacrifices `~` leaves nothing for the effect to act on.
  ctx.selfGone = costs.value.some((c) => c.kind === 'sacrifice' && 'kind' in c.what);
  // D-583 (CR 602.2b, 701.21a): "for each artifact sacrificed this way" counts what a cost of "Sacrifice one or more artifacts" sacrificed.
  const oneOrMore = ability.costs.find(
    (c) => c.kind === 'sacrifice' && c.what.anyNumber === true && c.what.atLeastOne === true,
  );
  ctx.costSacrifice = oneOrMore?.kind === 'sacrifice' ? kindOfNoun(oneOrMore.what) : null;
  const removedAll = ability.costs.find((c) => c.kind === 'removeAllCounters');
  ctx.costRemovedAll = removedAll?.kind === 'removeAllCounters' ? removedAll.counter : null;
  ctx.costDiscardsByTargetManaValue = costs.value.some(
    (c) => c.kind === 'discard' && c.manaValueOfTarget === true,
  );
  // Kozilek, the Great Distortion (CR 202.3, 602.2b): "Discard a card with mana value X" means something only with the effect "Counter target spell with mana value X", the one clause.
  if (ctx.costDiscardsByTargetManaValue) {
    const effect = ability.body.sentences.flatMap((s) => s.clauses);
    const only = effect.length === 1 ? effect[0] : undefined;
    const spell = only === undefined ? undefined : operand(only, 'objects');
    if (
      only?.verb !== 'counter' ||
      spell?.kind !== 'noun' ||
      spell.filter.manaValueOfDiscarded !== true
    ) {
      return failure(ability);
    }
  }
  // Clay Golem (CR 706.2, 602.2b): "where X is the result" reads the die the cost rolled; a roll in the effect as well would leave "the result" naming one of two, and is refused (`lower.roll-die`).
  const rolled = ability.costs.find((c) => c.kind === 'rollDie');
  if (rolled?.kind === 'rollDie') ctx.dieSides = rolled.sides;
  return {
    ok: true,
    value: { costs: costs.value, hasX, restrictions: restrictions.value },
    rule: ability.rule,
  };
}

/** The timing and "activate only if" fields of an activated ability, when it has them. */
function restrictionFields(restrictions: Restrictions) {
  return {
    ...(restrictions.timing === undefined ? {} : { timing: restrictions.timing }),
    ...(restrictions.activateOnlyIf === undefined
      ? {}
      : { activateOnlyIf: restrictions.activateOnlyIf }),
    ...(restrictions.costReducedIf === undefined
      ? {}
      : { costReducedIf: restrictions.costReducedIf }),
    ...(restrictions.costReducedBy === undefined
      ? {}
      : { costReducedBy: restrictions.costReducedBy }),
    ...(restrictions.costIncreasedBy === undefined
      ? {}
      : { costIncreasedBy: restrictions.costIncreasedBy }),
    ...(restrictions.costReducedIfTargets === undefined
      ? {}
      : { costReducedIfTargets: restrictions.costReducedIfTargets }),
    ...(restrictions.oncePerTurn === true ? { oncePerTurn: true as const } : {}),
    ...(restrictions.boast === true ? { boast: true as const } : {}),
    ...(restrictions.timesPerTurn === undefined ? {} : { timesPerTurn: restrictions.timesPerTurn }),
    ...(restrictions.once === true ? { exhaust: true as const } : {}),
    ...(restrictions.alsoInGraveyard === true ? { alsoFunctionsInGraveyard: true as const } : {}),
    ...(restrictions.activator === undefined ? {} : { activator: restrictions.activator }),
    ...(restrictions.xNotZero === true ? { xNotZero: true as const } : {}),
  };
}

/**
 * The ability without its last sentence when that sentence is "Spend only mana of the chosen color to activate this ability." (issue 144), and whether it had it. The sentence is read
 * nowhere else: any other place it stands in is left for the sentence lowering, which refuses it.
 */
function withoutChosenColorOnly(ability: Activated): [Activated, boolean] {
  const sentences = ability.body.sentences;
  const last = sentences[sentences.length - 1];
  const only = last?.clauses[0];
  if (
    sentences.length < 2 ||
    last === undefined ||
    last.clauses.length !== 1 ||
    only?.verb !== 'spendOnlyChosenColor' ||
    !plainClause(only) ||
    last.condition !== undefined
  ) {
    return [ability, false];
  }
  return [{ ...ability, body: { ...ability.body, sentences: sentences.slice(0, -1) } }, true];
}

/**
 * The ability without its last sentence when that sentence is "X is the mana value of that card." (Prototype Portal, CR 107.3a, 202.3, 607.2a), and whether it had it. The sentence says what
 * the {X} of the cost is, which the engine's `xFromLinkedExile` carries; it is read nowhere else (the clause is refused by the sentence lowering anywhere else).
 */
function withoutXDefinition(ability: Activated): [Activated, boolean] {
  const sentences = ability.body.sentences;
  const last = sentences[sentences.length - 1];
  const only = last?.clauses[0];
  if (
    sentences.length < 2 ||
    last === undefined ||
    last.clauses.length !== 1 ||
    only?.verb !== 'xIsLinkedExileManaValue' ||
    !plainClause(only) ||
    last.condition !== undefined
  ) {
    return [ability, false];
  }
  return [{ ...ability, body: { ...ability.body, sentences: sentences.slice(0, -1) } }, true];
}

/**
 * Whether lowered effects name the source itself (`{ kind: 'this' }`). An ability that works from the graveyard may have several sentences ("Choose target creature. Put ... counters on
 * that creature.") as long as no later sentence reads the card the cost exiled (CR 113.7a, 400.7): one that does is refused, not guessed.
 */
function refersToThis(effects: readonly Effect[]): boolean {
  return JSON.stringify(effects).includes('"kind":"this"');
}

/** An ordinary activated ability: costs, then an effect on the stack (CR 602.2). */
function lowerOrdinary(written: Activated, ctx: LowerContext): LowerResult<readonly Ability[]> {
  // Issue 144 (Throne of Eldraine, CR 602.2b): the last sentence "Spend only mana of the chosen color to activate this ability." restricts the mana cost, not the effect.
  const [chosenColored, onlyChosenColor] = withoutChosenColorOnly(written);
  // Prototype Portal (CR 107.3a, 202.3, 607.2a): "X is the mana value of that card." defines the {X} of the cost as the mana value of the card the permanent exiled.
  const [ability, xFromLinkedExile] = withoutXDefinition(chosenColored);
  const prepared = prepare(ability, ctx, [
    ...(onlyChosenColor ? (['ability:spendOnlyChosenColor'] as const) : []),
    ...(xFromLinkedExile ? (['ability:activatedXFromLinkedExile'] as const) : []),
  ]);
  if (!prepared.ok) return prepared;
  const { hasX, restrictions } = prepared.value;
  // The {X} the sentence defines is the one of the mana cost, and it is not also "X can't be 0" or defined by the text of the effect.
  if (
    xFromLinkedExile &&
    (restrictions.xNotZero === true ||
      !prepared.value.costs.some((c) => c.kind === 'mana' && c.symbols.includes('X')))
  ) {
    return failure(written);
  }
  if (onlyChosenColor && !prepared.value.costs.some((c) => c.kind === 'mana')) {
    return failure(written);
  }
  const printed = onlyChosenColor
    ? prepared.value.costs.map(
        (c): Cost => (c.kind === 'mana' ? { ...c, onlyChosenColor: true } : c),
      )
    : prepared.value.costs;
  // CR 702.57a-b: a forecast ability is paid from the hand by revealing the card, which then stays revealed.
  const forecast = ability.forecast === true;
  if (forecast && !printed.some((c) => c.kind === 'revealThis')) return failure(ability);
  const costs = forecast
    ? printed.map((c): Cost => (c.kind === 'revealThis' ? { ...c, forecast: true } : c))
    : printed;
  const previousHandSource = ctx.usedHandSource;
  ctx.usedHandSource = false;
  const previousCommandSource = ctx.usedCommandSource;
  ctx.usedCommandSource = false;
  const previousGraveyardSource = ctx.usedGraveyardSource;
  if (ability.costs.some((cost) => cost.kind === 'exileThisFromGraveyard')) {
    ctx.usedGraveyardSource = true;
  }
  // "Return this card from your graveyard to the battlefield" (stage P30, D-135, CR 113.6b): an ability of the card itself that works
  // from the graveyard, which only an ordinary activation can be.
  ctx.graveyardSource = true;
  ctx.discardsSelf = costs.some((c) => c.kind === 'discardThis');
  // The sentences are lowered as the body of any other ability is, so an X that a sentence defines ("..., where X is
  // the number of creatures you control", stage P28) and what "this way" counts are read as they are everywhere.
  ctx.activatedBody = true;
  ctx.costExiles = costs.some((c) => c.kind.startsWith('exile'));
  // Primordial Mist (CR 400.7): the cost exiled a permanent, so "that card" of the effect is the card it became in exile.
  const previousExiled = ctx.exiled;
  if (costs.some((c) => c.kind === 'exilePermanent')) ctx.exiled = 'cards';
  const sentenced = lowerSentencesWithSpendOnly(ability.body.sentences, ctx);
  ctx.exiled = previousExiled;
  ctx.activatedBody = false;
  ctx.costExiles = false;
  ctx.graveyardSource = false;
  ctx.discardsSelf = false;
  const functionsInGraveyard = ctx.usedGraveyardSource;
  const functionsInHand = ctx.usedHandSource;
  ctx.usedHandSource = previousHandSource;
  const functionsInCommand = ctx.usedCommandSource;
  ctx.usedCommandSource = previousCommandSource;
  ctx.usedGraveyardSource = previousGraveyardSource;
  if (!sentenced.ok) return sentenced;
  // An ability that works from the graveyard is one sentence and costs only mana or exiles itself: nothing of the
  // battlefield (tapping, a sacrifice) can be paid from there (`validateCard`, D-124 Unearth). D-540 (CR 602.2): returning other
  // permanents you control to their owner's hand is also paid wherever the ability works ("Return two lands you control to their
  // owner's hand: Return this card from your graveyard to your hand").
  if (
    functionsInGraveyard &&
    ((ability.body.sentences.length !== 1 && refersToThis(sentenced.value)) ||
      !costs.every(
        (c) =>
          c.kind === 'mana' ||
          c.kind === 'exileThis' ||
          // CR 118.3, 602.2 (Otharri, Suns' Glory): "Tap an untapped Rebel you control" taps other permanents, paid wherever the ability works.
          c.kind === 'tapPermanents' ||
          // CR 701.68a (Evershrike's Gift): "Blight 2" puts -1/-1 counters on a creature you control, paid wherever the ability works.
          c.kind === 'blight' ||
          // CR 701.21a (Jarad, Golgari Lich Lord): permanents you control are sacrificed wherever the ability works ("Sacrifice a Swamp and a Forest: Return this card from your graveyard to your hand"); the card itself is not.
          (c.kind === 'sacrifice' && !('kind' in c.what)) ||
          (c.kind === 'returnToHand' && typeof c.what === 'object' && !('kind' in c.what)),
      ))
  ) {
    return failure(ability);
  }
  // "{4}: Put this card from your hand onto the battlefield." (CR 113.6b, 602.2): works from the hand, one sentence, paid with mana only (nothing of the battlefield can be paid from there).
  if (
    functionsInHand &&
    (ability.body.sentences.length !== 1 || !costs.every((c) => c.kind === 'mana'))
  ) {
    return failure(ability);
  }
  // CR 113.6b (Derevi): an ability that works from the command zone is one sentence and costs only mana.
  if (
    functionsInCommand &&
    (ability.body.sentences.length !== 1 || !costs.every((c) => c.kind === 'mana'))
  ) {
    return failure(ability);
  }
  const effects: Effect[] = [...sentenced.value];
  // CR 107.3: the {X} of the cost is chosen, and the text cannot also define it: refused, not guessed.
  if (hasX && ctx.xDefined) return failure(ability);
  // CR 107.3a, 107.3j: X is announced for this activation (an {X} or "pay X life" in its cost); an
  // ability whose cost has none has no X to read (`validateCard` refuses it too).
  if (ctx.usesX && !hasX) return failure(ability);
  // Mana added with no target is a mana ability (CR 605.1a): one that did not fit the engine's
  // mana ability above is not run through the stack instead. A loyalty ability is never a mana ability (CR 606.2): "+1: Add {R}{R}."
  // uses the stack.
  if (
    effects.some((e) => e.kind === 'addMana') &&
    ctx.targets.length === 0 &&
    !costs.some((c) => c.kind === 'loyalty')
  ) {
    return failure(ability);
  }
  const [only] = effects;
  if (only === undefined) return failure(ability);
  const whole: Effect = effects.length === 1 ? only : { kind: 'sequence', effects };
  // "... unless you pay {3} and repeat this process" (Crooked Scales, CR 118.12a): the process that is repeated is the whole ability.
  const effect: Effect = JSON.stringify(whole).includes('"repeat":true')
    ? { kind: 'repeatable', effect: whole }
    : whole;
  // CR 113.6b (Skyblade's Boon): an ability of the battlefield that also works from the graveyard is paid with mana alone, which either zone can pay.
  if (
    restrictions.alsoInGraveyard === true &&
    (functionsInGraveyard || functionsInHand || !costs.every((c) => c.kind === 'mana'))
  ) {
    return failure(ability);
  }
  const value: Ability = {
    kind: 'activated',
    cost: [...costs],
    ...(ctx.targets.length > 0 ? { targets: [...ctx.targets] } : {}),
    effect,
    ...(functionsInCommand
      ? { functionsIn: 'command' as const }
      : JSON.stringify(restrictions.activateOnlyIf ?? null).includes('"thisSuspended"')
        ? // CR 113.6b, 702.62b (Greater Gargadon): "Activate only if this card is suspended": the card is in exile, so that is where the ability works from.
          { functionsIn: 'exile' as const }
        : functionsInGraveyard
          ? { functionsIn: 'graveyard' as const }
          : // CR 113.6b (stage P68, D-229): "Discard this card" is paid from the hand, so the ability works from there; so does one that puts the card itself onto the battlefield from there.
            functionsInHand ||
              costs.some((c) => c.kind === 'discardThis' || c.kind === 'revealThis')
            ? { functionsIn: 'hand' as const }
            : {}),
    ...restrictionFields(restrictions),
    ...(xFromLinkedExile ? { xFromLinkedExile: true as const } : {}),
  };
  return { ok: true, value: [value], rule: ability.rule };
}

/**
 * "{2}, {T}: Choose one —" and its bullets (stage P19, CR 700.2a, 602.2b): the engine's modal activated
 * ability. The modes are chosen as the ability is activated, then X, the targets and the costs; the
 * effects and targets are in the modes and `effect` is the empty sequence. An ability that could add
 * mana is a mana ability (CR 605.1a) and cannot have modes, so a mode that adds mana is not lowered.
 */
function lowerModalActivated(
  ability: Activated,
  modal: IrModes,
  ctx: LowerContext,
): LowerResult<readonly Ability[]> {
  // A modal forecast ability is not read.
  if (ability.forecast === true) return failure(ability);
  const prepared = prepare(ability, ctx, MODAL_NEEDS);
  if (!prepared.ok) return prepared;
  const { costs, hasX, restrictions } = prepared.value;
  const lowered = lowerModes(modal, ctx);
  if (!lowered.ok) return lowered;
  const { modes, chooseModes, usesX } = lowered.value;
  // An X in a mode is the activation's own X (an {X} or "pay X life" in the cost), as for any ability.
  if (usesX && !hasX) return failure(ability);
  if (modes.some((m) => m.effect.kind === 'addMana')) return failure(ability);
  const value: Ability = {
    kind: 'activated',
    cost: [...costs],
    effect: NO_EFFECT,
    modes: [...modes],
    chooseModes,
    ...restrictionFields(restrictions),
  };
  return { ok: true, value: [value], rule: ability.rule };
}

/**
 * "Add {R}{R}{R}. Spend this mana only to cast instant or sorcery spells." in an ability that uses the stack (Jaya Ballard's +1; CR 106.6, 605.1a: a loyalty ability is no mana
 * ability, so its mana is an effect): the sentence after the `addMana` one restricts the mana that sentence added, so it becomes the `spendOnly` of that effect's fixed production
 * (`ManaProduction.spendOnly`). Only a restriction to spells of some card types is read, which is what the engine's effect carries; anything else says more than that and the
 * sentence stays unrun. No such pair: the sentences are lowered as they are.
 */
export function lowerSentencesWithSpendOnly(
  sentences: readonly IrSentence[],
  ctx: LowerContext,
): LowerResult<readonly Effect[]> {
  const at = sentences.findIndex((s) => s.clauses.some((c) => c.verb === 'spendOnly'));
  if (at <= 0) return lowerSentences(sentences, ctx);
  const sentence = sentences[at];
  const added = sentences[at - 1];
  const [spendClause] = sentence?.clauses ?? [];
  const [addClause] = added?.clauses ?? [];
  if (
    sentence === undefined ||
    spendClause === undefined ||
    addClause === undefined ||
    sentence.clauses.length !== 1 ||
    added?.clauses.length !== 1 ||
    addClause.verb !== 'addMana' ||
    sentences.filter((s) => s.clauses.some((c) => c.verb === 'spendOnly')).length !== 1
  ) {
    return lowerSentences(sentences, ctx);
  }
  const only = spendOnlyOf(spendClause);
  const keys = Object.keys(only ?? {});
  const restriction =
    only?.types !== undefined && keys.length === 1
      ? { types: only.types }
      : only?.foretell === true && keys.length === 1
        ? { foretell: true as const }
        : // Chandra, Chill of Compliance (CR 106.6, 205.2a): "Add {U}. Spend this mana only to cast a noncreature spell."
          only?.notTypes !== undefined && keys.length === 1
          ? { notTypes: only.notTypes }
          : null;
  if (restriction === null) return lowerSentences(sentences, ctx);
  const rest = sentences.filter((_, i) => i !== at);
  const lowered = lowerSentences(rest, ctx);
  if (!lowered.ok) return lowered;
  const mana = lowered.value.filter(
    (e) => e.kind === 'addMana' && e.mana.kind === 'fixed' && e.mana.spendOnly === undefined,
  );
  if (mana.length !== 1) return failure(spendClause);
  return {
    ...lowered,
    value: lowered.value.map((e) =>
      e === mana[0] && e.kind === 'addMana' && e.mana.kind === 'fixed'
        ? { ...e, mana: { ...e.mana, spendOnly: restriction } }
        : e,
    ),
  };
}

/** An ability with costs and a body: a mana ability when it has that shape, else an activation. */
export function lowerActivated(
  ability: Activated,
  ctx: LowerContext,
): LowerResult<readonly Ability[]> {
  if (ability.modal !== undefined) return lowerModalActivated(ability, ability.modal, ctx);
  const clauses = ability.body.sentences.flatMap((s) => s.clauses);
  // "Parley — {T}: Each player reveals the top card of their library. For each nonland card revealed this way, add {G} and you gain 1 life. Then each player draws a card." (Selvala,
  // Explorer Returned, issue 128, CR 605.1a): a mana ability that makes its mana by its effects.
  if (clauses.length === 1 && clauses[0]?.verb === 'revealEachManaLifeThenDraw') {
    const parley = lowerParleyMana(ability, ctx);
    if (parley !== null) return parley;
  }
  if (
    clauses.some((c) => c.verb === 'addMana') &&
    !ability.costs.some((c) => c.kind === 'loyalty')
  ) {
    const counterFirst = lowerCounterThenMana(ability, ctx.faceTypes);
    if (counterFirst !== null) return counterFirst;
    const chosen = lowerChosenColorDevotion(ability, ctx.faceTypes);
    if (chosen !== null) return chosen;
    const instead = lowerManaInstead(ability, ctx.faceTypes);
    if (instead !== null) return instead;
    // "{T}: Add {C}{C}. When you next cast a spell with {X} in its mana cost this turn, you draw a card and gain half X life, rounded down." (Quandrix Unlimited group E, CR 603.7,
    // 605.1a): the mana ability, and the delayed trigger it creates as its extra effect (`also`).
    const delayed = lowerManaWithDelayedCast(ability, ctx);
    if (delayed !== null) return delayed;
    const mana = lowerManaAbility(ability, clauses, ctx.faceTypes);
    if (mana !== null) return mana;
  }
  if (ability.costs.some((c) => c.kind === 'forage')) return lowerForage(ability, ctx);
  return lowerOrdinary(ability, ctx);
}

/**
 * "{2}, Forage: ..." (Camellia, the Seedmiser; CR 701.61a: to forage means "Exile three cards from your graveyard or sacrifice a Food", a choice of the cost): two activated
 * abilities with the same effect, one paid by each way, so both choices are offered where abilities are chosen. Only one "forage" beside other costs that are no sacrifice and no
 * exile, and an ability with no target and no modes.
 */
function lowerForage(ability: Activated, ctx: LowerContext): LowerResult<readonly Ability[]> {
  const rest = ability.costs.filter((c) => c.kind !== 'forage');
  if (
    rest.length !== ability.costs.length - 1 ||
    rest.some((c) => c.kind !== 'mana' && c.kind !== 'tap')
  ) {
    return failure(ability);
  }
  const blocked = missingFeatures(['cost:exileFromGraveyard', 'cost:sacrifice']);
  if (blocked.length > 0) return failure(ability, blocked);
  const plain = lowerOrdinary({ ...ability, costs: rest }, ctx);
  if (!plain.ok) return plain;
  const [only] = plain.value;
  if (plain.value.length !== 1 || only?.kind !== 'activated' || only.targets !== undefined) {
    return failure(ability);
  }
  const ways: readonly Cost[] = [
    { kind: 'exileFromGraveyard', filter: {}, count: 3 },
    { kind: 'sacrifice', what: { subtypes: ['Food'] } },
  ];
  return { ...plain, value: ways.map((way) => ({ ...only, cost: [...only.cost, way] })) };
}

/**
 * Selvala's parley mana ability (issue 128): "{T}: Each player reveals the top card of their library. For each nonland card revealed this way, add {G} and you gain 1 life. Then each player
 * draws a card." It adds mana, has no target and is no loyalty ability, so it is a mana ability (CR 605.1a): it does not use the stack (CR 605.3b). The effects are the ordinary reading of the
 * sentences (`lower.reveal-each-mana-life-then-draw`), kept as the `also` effects of a mana ability whose mana is made by them (`production` `byEffects`). Null when the ability is not that
 * one (the ordinary reading stands).
 */
function lowerParleyMana(
  ability: Activated,
  ctx: LowerContext,
): LowerResult<readonly Ability[]> | null {
  if (ability.costs.length !== 1 || ability.costs[0]?.kind !== 'tap') return null;
  const ordinary = lowerOrdinary(ability, ctx);
  if (!ordinary.ok) return ordinary;
  const [only] = ordinary.value;
  if (ordinary.value.length !== 1 || only?.kind !== 'activated') return null;
  const body = only.effect;
  if (body.kind !== 'sequence' || body.effects.length !== 2) return null;
  const [reveal, draw] = body.effects;
  if (reveal?.kind !== 'revealTopBranches' || draw?.kind !== 'draw') return null;
  if (Object.keys(only).some((k) => k !== 'kind' && k !== 'cost' && k !== 'effect')) return null;
  const mana: ManaAbility = {
    kind: 'mana',
    cost: only.cost,
    production: { kind: 'byEffects' },
    also: [reveal, draw],
  };
  return { ok: true, value: [mana], rule: ordinary.rule };
}

/**
 * A mana ability whose last sentence is a "When you next cast ..." delayed trigger: the sentence is the `also` effect `delayedCast` (the engine runs it in the same activation, as
 * the mana is added), the rest is read as any mana ability. Null when the ability has no such sentence.
 */
function lowerManaWithDelayedCast(
  ability: Activated,
  ctx: LowerContext,
): LowerResult<readonly Ability[]> | null {
  const sentences = ability.body.sentences;
  const at = sentences.findIndex((s) => s.delayed?.step === 'nextCast');
  const sentence = sentences[at];
  if (at < 1 || at !== sentences.length - 1 || sentence === undefined) return null;
  const spell = sentence.delayed?.spell;
  const without = { ...ability, body: { ...ability.body, sentences: sentences.slice(0, at) } };
  const base = lowerManaAbility(
    without,
    without.body.sentences.flatMap((s) => s.clauses),
    ctx.faceTypes,
  );
  if (base === null) return null;
  if (!base.ok) return base;
  const [mana] = base.value;
  if (mana?.kind !== 'mana' || spell === undefined) return failure(ability);
  const blocked = gate(ability, ['manaAlso:delayedCast', 'effect:delayedCast']);
  if (blocked !== null) return blocked;
  const lowered = lowerDelayedCast(sentence, spell, newContext('ability', ctx.faceTypes));
  if (!lowered.ok) return lowered;
  return {
    ok: true,
    value: [{ ...mana, also: [...(mana.also ?? []), lowered.value] }],
    rule: base.rule,
  };
}

/** Features the activated and mana ability lowerings can name, for the dimension test. */
export const ACTIVATED_NEEDS: readonly FeatureRef[] = [
  'ability:mana',
  'manaCost:exert',
  'ability:manaSpendOnlyMonocolored',
  'ability:manaSpendOnlyNotGeneric',
  'ability:manaSpendOnlyTypesOrSubtypes',
  'ability:manaSpendOnlyFromGraveyard',
  'ability:manaSpendOnlyOrLegendary',
  'ability:manaSpendOnlyNotOwned',
  'ability:manaSpendOnlyCommander',
  'ability:manaSpendOnlyColorlessKind',
  'ability:manaSpendOnlyDevoid',
  'ability:manaSpendOnlyLegendary',
  'ability:manaSpendOnlyMulticolored',
  'ability:manaSpendOnlyTurnFaceUp',
  'ability:manaSpendOnlyForetell',
  'ability:spendOnlyChosenColor',
  'manaCost:tap',
  'manaCost:mana',
  'manaCost:discard',
  'manaCost:sacrifice',
  'manaCost:payLife',
  'manaCost:removeCounters',
  'effect:addMana',
  'manaProduction:fixed',
  'manaProduction:oneOf',
  'manaProduction:anyColor',
  'manaProduction:commanderIdentity',
  'manaProduction:couldProduce',
  'manaProduction:combination',
  'manaProduction:chosenColor',
  'ability:manaSpendOnlyChosenType',
  'ability:manaSpendOnlyXCost',
  'ability:manaCountOwnCounters',
  'ability:manaPutCounter',
  'ability:removeCountersX',
  'ability:manaSpendOnlyChosenType',
  'ability:manaSpentRider',
  'ability:manaDistinctColors',
  'ability:manaColorSubset',
  'ability:manaSpentRiderCopy',
  'ability:manaSpentRiderCounters',
  'ability:manaSpentRiderExile',
  'ability:manaToChosenPlayer',
  'manaProduction:anyCombination',
  'manaProduction:anyColorDevotion',
  'manaProduction:anyColorAmount',
  'manaProduction:anyColorAmong',
  'manaProduction:anyCombinationAmount',
  'manaProduction:anyCombinationTapped',
  'manaProduction:anyCombinationRemoved',
  'manaProduction:anyOneColorSacrificed',
  'ability:activateOnlyIf',
  'ability:costReducedIf',
  'ability:costReducedBy',
  'ability:costIncreasedBy',
  'ability:costReducedIfTargets',
  'ability:costReducedByTargetPower',
  'ability:costReducedByTargetColors',
  'ability:oncePerTurn',
  'ability:activatedXNotZero',
  'ability:activatedXFromLinkedExile',
  'ability:activatorOpponents',
  'ability:activatorAttackedPlayer',
  'ability:activatorAnyPlayer',
  'ability:activatedAlsoInGraveyard',
  'ability:manaInstead',
  'manaAlso:dealDamage',
  'manaAlso:loseLife',
  'manaAlso:gainLife',
  'manaAlso:gainRad',
  'manaAlso:draw',
  'ability:activated',
  'ability:xCost',
  'ability:sacrificeX',
  'ability:tapCostX',
  'ability:discardCostX',
  'ability:discardManaValueOfTarget',
  'ability:exileFromGraveyardX',
  'ability:exileFromGraveyardManaValueX',
  'ability:energyCostX',
  'ability:sacrificeOneOrMore',
  'ability:sacrificeEach',
  'ability:sacrificeDifferentNames',
];
