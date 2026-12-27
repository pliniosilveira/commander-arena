/**
 * The words of the Angels slice (D-149), composed from the engine's nodes and never from a card name: the replacements of life
 * gain and of creatures that enter with counters, the "can't" statics ("You have hexproof", "You can't lose the game", a card that
 * can't be cast in the first turns, prevention to the permanent itself, a tax on blocking), the conditions on a turn number, on
 * permanents with the same name, on whom the attackers attacked and on the permanent that triggered an ability, the effects
 * "Proliferate" and "exile until this permanent leaves the battlefield", and the restrictions of mana ("Spend this mana only
 * to cast an Angel spell").
 *
 * A shape the words do not cover gives `null` (the caller drops the whole sentence), never a guess (AGENTS.md "Honesty"). Pure.
 */
import type {
  Ability,
  Condition,
  Cost,
  Effect,
  ManaAbility,
  ObjectFilter,
  Replacement,
  SeatView,
  StaticEffect,
  TargetSpec,
} from '@commander-arena/engine';
import { amountPhrase } from './amount-text';
import { cardinalWord, ordinalWord } from './angels-conditions';
import { asCreatures } from './artifacts-text';
import { activationCostText } from './cost-text';
import { productionWords } from './dinosaurs-text';
import { spendOnDragonWords, spentRiderText } from './dragons-text';
import { spendOnEldraziWords } from './eldrazi-mana-text';
import { thingsPhrase } from './filter-text';
import { manaSpentWords } from './mana-spent-text';
import { COLOR_NAMES } from './words';

type Counted = Extract<Replacement, { kind: 'othersEnterWithCounters' }>['count'];

/** "a legendary spell" (CR 106.6, 205.4a): the restriction of mana that pays only a legendary spell. */
function legendaryWords(restriction: { readonly legendary?: true }): string | null {
  return restriction.legendary === true ? 'a legendary spell' : null;
}

/** "an additional +1/+1 counter", "2 additional -1/-1 counters". */
function counterWords(counter: string, count: number): string {
  return count === 1
    ? `an additional ${counter} counter`
    : `${count} additional ${counter} counters`;
}

/** "If you would gain life, you gain that much life plus 1 instead." (CR 119.10, D-149): the replacement of every gain of life. */
export function lifeGainBonusWording(amount: number): string {
  return `If you would gain life, you gain that much life plus ${amount} instead`;
}

/**
 * "Each other Angel you control enters with an additional +1/+1 counter on it for each Angel you already control", "Each other
 * creature you control of the chosen type enters with an additional +1/+1 counter on it" (CR 614.1c, 614.12, D-149). Null when the
 * entering permanents or the count cannot be said.
 */
export function othersEnterWithCountersWording(
  replacement: Extract<Replacement, { kind: 'othersEnterWithCounters' }>,
): string | null {
  const { what, counter, count } = replacement;
  const chosen =
    what.chosenType === true
      ? ' of the chosen type'
      : what.chosenColor === true
        ? ' of the chosen color'
        : '';
  const { chosenType: _type, chosenColor: _color, ...plain } = what;
  const group = thingsPhrase(asCreatures(plain), false)?.replace(' on the battlefield', '') ?? null;
  if (group === null) return null;
  // "Each other creature you control of the chosen type": what the permanents have comes after "you control".
  const at = group.indexOf(' you control');
  const subject =
    at < 0 || chosen === ''
      ? `${group}${chosen}`
      : `${group.slice(0, at + 12)}${chosen}${group.slice(at + 12)}`;
  const head = `Each ${subject} enters with`;
  const counters = perCounter(counter, count);
  // CR 614.1c, 205.1b (Master Biomancer): "... and as a Mutant in addition to its other types".
  const types = replacement.addSubtypes ?? [];
  const typed =
    types.length === 0
      ? ''
      : ` and as ${types.map((t) => `a ${t}`).join(' and ')} in addition to its other types`;
  return `${head} ${counters}${typed}`;
}

/** "an additional +1/+1 counter on it", "... on it for each Angel you already control". Null for a count the words cannot say. */
function perCounter(counter: string, count: Counted): string {
  if (typeof count === 'number') return `${counterWords(counter, count)} on it`;
  // D-183 (CR 601.2h): "for each mana from an artifact source spent to cast it".
  if (count.kind === 'manaSpent') {
    return `${counterWords(counter, 1)} on it for each ${manaSpentWords(count.fromType)}`;
  }
  if (count.kind === 'enteredThisTurn' || count.kind === 'diedThisTurn') {
    return `${counterWords(counter, 1)} on it for each of ${amountPhrase(count).replace(/^the number of /, 'the ')}`;
  }
  // "a number of additional +1/+1 counters on it equal to this creature's power" (Master Biomancer, CR 614.12, 208.1).
  if (count.kind === 'powerOf' || count.kind === 'toughnessOf') {
    const stat = count.kind === 'powerOf' ? 'power' : 'toughness';
    return `a number of additional ${counter} counters on it equal to this creature's ${stat}`;
  }
  // Arwen: "equal to ~'s toughness" has no group of permanents to count; the words cannot say it.
  if (!('filter' in count)) return 'an additional counter on it';
  const things =
    thingsPhrase(asCreatures(count.filter), false)?.replace(' on the battlefield', '') ?? null;
  if (things === null) return 'an additional counter on it';
  const kind = counterWords(counter, 1);
  // "for each Angel you already control": the permanent that enters is not counted.
  const each = things.replace(' you control', ' you already control');
  return `${kind} on it for each ${each}`;
}

/** "Creatures can't block unless their controller pays {1} for each of those creatures" (CR 509.1b, 509.1d). */
function blockTaxWording(effect: Extract<StaticEffect, { kind: 'blockTax' }>): string {
  const cost = activationCostText(effect.cost);
  const tax = `creatures can't block unless their controller pays ${cost} for each of those creatures`;
  return effect.whileAttacking === true
    ? `As long as this creature is attacking, ${tax}`
    : `${tax.charAt(0).toUpperCase()}${tax.slice(1)}`;
}

/** The scope of "Prevent all combat damage that would be dealt to this creature": the words of `PreventScope`. */
const PREVENT_SCOPE: Readonly<Record<string, string>> = {
  combat: 'all combat damage',
  noncombat: 'all noncombat damage',
  all: 'all damage',
};

/**
 * The sentence of one static of the slice (no condition, no period): the protection and the "can't" statics. Null for any other
 * static, for `cantCastThis` (it needs its condition: `cantCastWording`) and for a scope the words do not know.
 */
export function angelsStaticWording(effect: StaticEffect, noun: string): string | null {
  switch (effect.kind) {
    case 'playerHexproof':
      return 'You have hexproof';
    case 'cantLoseGame':
      return "You can't lose the game";
    case 'opponentsCantWin':
      return "Your opponents can't win the game";
    case 'cantWinGame':
      return "You can't win the game";
    case 'opponentsCantLose':
      return "Your opponents can't lose the game";
    case 'opponentsSkipExtraTurns':
      // CR 614.10: the opponents skip the extra turns they would begin.
      return 'If an opponent would begin an extra turn, that player skips that turn instead';
    case 'playersSkipExtraTurns':
      // CR 614.10: every player skips the extra turns they would begin.
      return 'If a player would begin an extra turn, that player skips that turn instead';
    case 'skipsDrawStep':
      // CR 614.10, 504.1: the controller skips the draw step.
      return 'Skip your draw step';
    case 'radiationGainsLife':
      // CR 728.1a: the life from radiation is gained instead of lost.
      return 'You gain life rather than lose life from radiation';
    case 'playerProtection':
      // D-376 (CR 702.16): the card type the permanent chose, or the types the effect names.
      return effect.from === 'chosenCardType'
        ? 'You have protection from the chosen card type'
        : `You have protection from ${effect.types.join(' and ')}`;
    case 'cantGainLife':
      // D-363 (CR 119.7): the opponents of the controller, or every player.
      return effect.who === 'players'
        ? "Players can't gain life"
        : "Your opponents can't gain life";
    case 'damageCantBePrevented':
      return effect.combatOnly === true
        ? "Combat damage can't be prevented"
        : "Damage can't be prevented";
    case 'noCreatureEntryFromGraveyardOrLibrary':
      return "Creature cards in graveyards and libraries can't enter the battlefield";
    case 'noCastFromGraveyardOrLibrary':
      return "Players can't cast spells from graveyards or libraries";
    case 'everythingIsColorless':
      return "All cards that aren't on the battlefield, spells, and permanents are colorless";
    case 'damageNoLifeLoss':
      return "Damage doesn't cause you to lose life";
    case 'damageAsThoughWither':
      return 'All damage is dealt as though its source had wither';
    case 'entersDontTrigger':
      return effect.filter.types?.join() === 'creature'
        ? "Creatures entering don't cause abilities to trigger"
        : null;
    case 'opponentsCantCastOnYourTurn':
      // D-179 (CR 101.2): the condition, if there is one, is said by `conditionalWording`.
      return "Your opponents can't cast spells during your turn";
    case 'preventDamageToThis': {
      const scope = PREVENT_SCOPE[effect.scope];
      if (scope === undefined) return null;
      // CR 609.7: the damage of some sources only has no plain sentence here.
      if (effect.sources !== undefined) return null;
      // CR 303.4, 301.5: an Aura or Equipment prevents the damage dealt to the permanent it is attached to.
      if (effect.subject.kind === 'attached') {
        return `Prevent ${scope} that would be dealt to the permanent this is attached to`;
      }
      // CR 615.5 (Khârn the Betrayer): the additional effect of the prevention.
      return `Prevent ${scope} that would be dealt to this ${noun}${
        effect.giveControlToOpponent === true
          ? ' and an opponent of your choice gains control of it'
          : ''
      }`;
    }
    case 'blockTax':
      return blockTaxWording(effect);
    default:
      return null;
  }
}

/**
 * "You can't cast this card during your first three turns of the game." (CR 101.2, D-149): the static of a card that can't be
 * cast while its condition holds. The condition is part of the sentence ("as long as ..." would read as a lord); only the
 * turn number is said, any other condition gives null.
 */
export function cantCastWording(ability: Extract<Ability, { kind: 'static' }>): string | null {
  if (ability.static.kind !== 'cantCastThis') return null;
  const { condition } = ability;
  const only = condition?.kind === 'not' ? castOnlyDuringWording(condition.term) : null;
  if (only !== null) return only;
  if (condition?.kind !== 'ownTurnNumber') return null;
  const { cmp, value } = condition.compare;
  if (cmp === 'atMost') {
    return value === 1
      ? "You can't cast this card during your first turn of the game"
      : `You can't cast this card during your first ${cardinalWord(value)} turns of the game`;
  }
  return cmp === 'atLeast'
    ? `You can't cast this card from your ${ordinalWord(value)} turn of the game on`
    : `You can't cast this card during your ${ordinalWord(value)} turn of the game`;
}

const STEP_NAMES: Readonly<Record<string, string>> = {
  beginningOfCombat: 'the beginning of combat step',
  declareAttackers: 'the declare attackers step',
  declareBlockers: 'the declare blockers step',
  combatDamage: 'the combat damage step',
  endOfCombat: 'the end of combat step',
};

/**
 * "Cast this spell only during the declare blockers step on an opponent's turn." (Illusionist's Gambit, CR 101.2, 601.3): the spell can't be cast unless it is that step (`duringStep`),
 * on a turn of an opponent when the condition also says `not yourTurn`. Null for any other condition.
 */
function castOnlyDuringWording(term: Condition): string | null {
  // Berserker's Frenzy (CR 509.1): every step before blockers are declared.
  if (term.kind === 'beforeBlockers') {
    return 'Cast this spell only before combat or during combat before blockers are declared';
  }
  const terms = term.kind === 'and' ? term.terms : [term];
  const step = terms.find((t) => t.kind === 'duringStep');
  const name = step?.kind === 'duringStep' ? STEP_NAMES[step.step] : undefined;
  if (name === undefined) return null;
  const rest = terms.filter((t) => t !== step);
  if (rest.length === 0) return `Cast this spell only during ${name}`;
  // Heavy Fog (CR 508.6): the declare attackers step and a creature declared attacking the caster.
  if (rest.length === 1 && rest[0]?.kind === 'youWereAttackedThisCombat') {
    return `Cast this spell only during ${name} and only if you've been attacked this step`;
  }
  const [other, ...more] = rest;
  if (more.length > 0 || other?.kind !== 'not' || other.term.kind !== 'yourTurn') return null;
  return `Cast this spell only during ${name} on an opponent's turn`;
}

/** The sentences that join two statics of the end of the game: "You can't lose the game and your opponents can't win the game" and its mirror image. */
const GAME_END_PAIRS = [
  {
    kinds: ['cantLoseGame', 'opponentsCantWin'],
    text: "You can't lose the game and your opponents can't win the game",
  },
  {
    kinds: ['cantWinGame', 'opponentsCantLose'],
    text: "You can't win the game and your opponents can't lose the game",
  },
] as const;

/** The two statics of one sentence of `GAME_END_PAIRS`, when both are there. */
export function gameEndSentence(
  abilities: readonly Ability[],
): { readonly text: string; readonly used: ReadonlySet<Ability> } | null {
  for (const pair of GAME_END_PAIRS) {
    const found = pair.kinds.map((kind) =>
      abilities.find(
        (a) => a.kind === 'static' && a.condition === undefined && a.static.kind === kind,
      ),
    );
    const [first, second] = found;
    if (first !== undefined && second !== undefined) {
      return { text: pair.text, used: new Set<Ability>([first, second]) };
    }
  }
  return null;
}

/** "Proliferate" (CR 701.34a): the keyword action, as an instruction. */
export const PROLIFERATE_TEXT = 'Proliferate';

/** The reminder of proliferate, for the dialog that asks the question (CR 701.34a). */
export const PROLIFERATE_REMINDER =
  'Choose any number of permanents and/or players with counters on them, then give each another counter of each kind already there.';

/**
 * "Exile target creature an opponent controls until this enchantment leaves the battlefield", "For each opponent, exile up to
 * one target nonland permanent that player controls until this enchantment leaves the battlefield" (CR 610.3, D-149). `noun`
 * words the permanent with the ability. Null when the slot or the objects cannot be said.
 */
export function exileUntilText(
  effect: Extract<Effect, { kind: 'exile' }>,
  spec: TargetSpec | undefined,
  objects: string,
  self: string,
): string | null {
  if (effect.until === undefined) return null;
  const tail = `until this ${self} leaves the battlefield`;
  if (spec?.onePerOpponent === true) {
    if (spec.what.kind !== 'object') return null;
    const { filter } = spec.what;
    const noun = slotNoun(filter);
    if (noun === null) return null;
    return `For each opponent, exile up to one target ${noun} that player controls ${tail}`;
  }
  return `Exile ${objects} ${tail}`;
}

/** The noun of a slot's filter with its adjectives and what it has: "nonland permanent", "creature with power 4 or greater". */
function slotNoun(filter: ObjectFilter): string | null {
  const { controller: _controller, ...rest } = filter;
  const things = thingsPhrase({ ...rest, controller: 'you' }, false);
  return things === null ? null : things.replace(' you control', '');
}

/** "an Angel spell", "an artifact or creature spell", "an Elf creature spell": the spells restricted mana may pay for. */
function spendOnWords(spend: {
  readonly types?: readonly string[];
  readonly subtypes?: readonly string[];
  readonly alsoAnyAbility?: true;
}): string | null {
  const types = spend.types ?? [];
  const subtypes = spend.subtypes ?? [];
  if (types.length === 0 && subtypes.length === 0) return null;
  // "an Elf creature spell": the pairing of a type and a subtype is read as one noun when each is single.
  if (subtypes.length > 1 && types.length > 0) return null;
  const nouns = [
    ...(subtypes.length > 0 ? [subtypes.join(' or ')] : []),
    ...[types.join(' or ')].filter((t) => t !== ''),
  ];
  const phrase = `${nouns.join(' ')} spell`;
  const spells = `${/^[aeiou]/i.test(phrase) ? 'an' : 'a'} ${phrase}`;
  // CR 106.6: "... or activate an ability".
  return spend.alsoAnyAbility === true ? `${spells} or activate an ability` : spells;
}

/**
 * "{T}: Add {W}. Spend this mana only to cast an Angel spell." and "{T}: Add one mana of the chosen color." (CR 106.6, D-149):
 * a mana ability with a restriction on how its mana is spent, or one that makes mana of the chosen color. Null for any other
 * mana ability, and for a restriction or production the words do not cover.
 */
export function manaRestrictionWording(
  ability: Pick<ManaAbility, 'cost' | 'production' | 'spendOnly' | 'spentRider'>,
): string | null {
  // D-151 (CR 106.1b, 106.6): two mana in any combination of colors, and mana that carries a rider, are said as well.
  const special =
    ability.production.kind === 'chosenColor' || ability.production.kind === 'anyCombination';
  if (ability.spendOnly === undefined && ability.spentRider === undefined && !special) return null;
  // CR 605.1a: "Add {C} for each charge counter" is counted as it is activated: no wording for it here, the card's own text says it.
  if (ability.production.kind === 'fixed' && ability.production.times !== undefined) return null;
  const made = productionWords(ability.production);
  if (made === null) return null;
  const cost: readonly Cost[] = ability.cost;
  let text = `${activationCostText(cost)}: Add ${made}`;
  if (ability.spendOnly?.xCost === true) {
    text = `${text}. Spend this mana only on costs that contain {X}`;
  } else if (ability.spendOnly?.notGeneric === true) {
    text = `${text}. This mana can't be spent to pay generic mana costs`;
  } else if (ability.spendOnly?.noSpellsWithout !== undefined) {
    // CR 106.6 (Powerstone): the mana can't be spent to cast a spell without one of the card types.
    text = `${text}. This mana can't be spent to cast a non${ability.spendOnly.noSpellsWithout.join(' or non')} spell`;
  } else if (ability.spendOnly?.turnFaceUp === true) {
    text = `${text}. Spend this mana only to turn permanents face up`;
  } else if (ability.spendOnly !== undefined) {
    // Issue 115: "colorless Eldrazi spells or activate abilities of colorless Eldrazi", "a spell with devoid".
    const spells =
      legendaryWords(ability.spendOnly) ??
      spendOnEldraziWords(ability.spendOnly) ??
      (ability.spendOnly.alsoAbilities === true
        ? spendOnDragonWords(ability.spendOnly)
        : spendOnWords(ability.spendOnly));
    if (spells === null) return null;
    text = `${text}. Spend this mana only to cast ${spells}`;
  }
  if (ability.spentRider !== undefined) {
    const rider = spentRiderText(ability.spentRider);
    if (rider === null) return null;
    text = `${text}. ${rider}`;
  }
  return text;
}

/** The sentences of the mana abilities among `abilities` that this file words, each with its period. */
export function manaRestrictionWordings(abilities: readonly Ability[]): readonly string[] {
  return abilities.flatMap((a) => {
    const text = a.kind === 'mana' ? manaRestrictionWording(a) : null;
    return text === null ? [] : [`${text}.`];
  });
}

/** A restriction on how a mana in a pool may be spent, as the view carries it. */
export type PoolRestriction = NonNullable<SeatView['manaPool'][number]['restriction']>;

/**
 * "Spend only to cast an Angel spell": what restricted mana in a pool can pay for (CR 106.6, D-149), for the tooltip of its symbol.
 * `spellMatch` is a spell of one of the types and of one of the subtypes; `spellTypes` a spell of one of the types; `abilitiesOnly`
 * an activated ability.
 */
export function restrictionWords(restriction: PoolRestriction): string {
  switch (restriction.kind) {
    case 'abilitiesOnly':
      return 'Spend only to activate abilities';
    case 'notGeneric':
      // CR 106.6 (Jegantha, the Wellspring): a colored symbol of a cost, never generic mana.
      return "Can't be spent to pay generic mana costs";
    case 'noSpellsWithout':
      // CR 106.6 (Powerstone): a spell only with one of the card types.
      return `Can't be spent to cast a non${restriction.types.join(' or non')} spell`;
    case 'turnFaceUp':
      // CR 106.6, 701.40b (Overgrown Zealot): the cost of turning a face-down permanent face up.
      return 'Spend only to turn permanents face up';
    case 'xCost':
      // CR 106.6, 107.3 (Elementalist's Palette): a spell or an ability whose cost contains {X}.
      return 'Spend only on costs that contain {X}';
    case 'foretell':
      // CR 702.143a, 116.2h (Niko Defies Destiny): foretelling a card, or casting a spell that has foretell.
      return 'Spend only to foretell cards or cast spells that have foretell';
    case 'spellTypes':
      return `Spend only to cast ${restriction.types.join(' or ')} spells`;
    case 'spellMatch': {
      // D-151: "Spend only to cast Dragon spells or activate abilities of Dragons".
      // Issue 115: "colorless Eldrazi spells or activate abilities of colorless Eldrazi", "a spell with devoid".
      const spells =
        legendaryWords(restriction) ??
        spendOnEldraziWords(restriction) ??
        (restriction.alsoAbilities === true
          ? spendOnDragonWords(restriction)
          : spendOnWords(restriction));
      return spells === null ? 'Spend only on certain spells' : `Spend only to cast ${spells}`;
    }
  }
}

/** A rider that mana in a pool carries, as the view carries it (D-151). */
export type PoolRider = NonNullable<SeatView['manaPool'][number]['rider']>;

/** "If spent on a Dragon creature spell, it gains haste until end of turn": what mana in a pool does when it is spent (CR 106.6). */
export function riderWords(rider: PoolRider): string {
  const nouns = [...(rider.subtypes ?? []), ...(rider.types ?? [])];
  if (rider.kind === 'copy') {
    // D-328: "When spent to cast a red instant or sorcery spell, copy that spell and you may choose new targets for the copy".
    const colors = (rider.colors ?? []).map((c) => COLOR_NAMES[c] ?? c);
    const spell = [...colors, ...(rider.types === undefined ? [] : [rider.types.join(' or ')])];
    const phrase = `${spell.length === 0 ? '' : `${spell.join(' ')} `}spell`;
    const article = /^[aeiou]/i.test(phrase) ? 'an' : 'a';
    return `When spent to cast ${article} ${phrase}, copy that spell${rider.newTargets === 'may' ? ' and you may choose new targets for the copy' : ''}`;
  }
  if (rider.kind === 'scry') {
    // Group 4 of the Vraska deck (CR 603.2, 701.22a): the scry of the mana a Path of Ancestry makes.
    const shares = rider.sharesTypeWithCommander === true;
    const spell = `${nouns.length === 0 ? '' : `${nouns.join(' ')} `}spell`;
    return `When spent to cast a ${spell}${shares ? ' that shares a creature type with your commander' : ''}, scry ${rider.count ?? 1}`;
  }
  if (nouns.length === 0) return 'It gains haste until end of turn if spent on a spell';
  const phrase = `${nouns.join(' ')} spell`;
  return `If spent on ${/^[aeiou]/i.test(phrase) ? 'an' : 'a'} ${phrase}, it gains haste until end of turn`;
}
