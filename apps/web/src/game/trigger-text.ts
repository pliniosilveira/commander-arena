/**
 * The words of a triggered ability's condition ("Whenever you draw a card", "At the beginning of
 * combat on your turn"), read from its `Trigger` AST (CR 603.1). Used wherever a trigger is named:
 * the stack panel, the target prompt of a trigger and the ability gist. Pure functions.
 *
 * Honesty (AGENTS.md): a shape the words do not cover (a filter field they cannot say, a trigger kind
 * added later) gives `null`, never a guess; the caller then names the source instead.
 */
import {
  CREATURE_TYPES,
  type Keyword,
  type NumberComparison,
  type ObjectFilter,
  type Trigger,
  type TriggerStep,
  type TriggerSubject,
  type Zone,
} from '@commander-arena/engine';
import { discardedCardWords } from './hashaton-g5-text';
import { romanNumeral } from './saga';
import { COLOR_NAMES, SMALL_COUNT_WORDS } from './words';

/** What the words need to know about the ability's source. */
export interface TriggerContext {
  /** The name of the source, for "Whenever X leaves the battlefield". */
  readonly self: string;
  /** The source's subtypes, to tell "equipped creature" (Equipment) from "enchanted ..." (Aura). */
  readonly subtypes?: readonly string[];
}

const ORDINALS = [
  'zeroth',
  'first',
  'second',
  'third',
  'fourth',
  'fifth',
  'sixth',
  'seventh',
  'eighth',
  'ninth',
  'tenth',
];

const STEP_WORDS: Readonly<Record<TriggerStep, string>> = {
  upkeep: 'upkeep',
  draw: 'draw step',
  main1: 'precombat main phase',
  beginCombat: 'combat',
  combatEnd: 'end of combat',
  main2: 'postcombat main phase',
  endStep: 'end step',
};

const withArticle = (noun: string): string => (/^[aeiou]/i.test(noun) ? `an ${noun}` : `a ${noun}`);

/** "power 4 or greater", "toughness 2 or less", "mana value 3". */
function comparisonText(what: string, c: NumberComparison): string {
  const tail = c.cmp === 'atLeast' ? ' or greater' : c.cmp === 'atMost' ? ' or less' : '';
  return `${what} ${c.value}${tail}`;
}

/** The parts of a filter the words below can say; any other field makes the phrase unknowable. */
const SAYABLE: ReadonlySet<string> = new Set([
  'types',
  'notTypes',
  'supertypes',
  'notSupertypes',
  'subtypes',
  'colors',
  'controller',
  'tapped',
  'power',
  'toughness',
  'manaValue',
  'other',
  'chosenType',
  'chosenColor',
  'anyOf',
  'stackKind',
  'zone',
  'attacking',
  'powerLessThanSource',
  'powerGreaterThanSource',
  // D-431: "with power greater than its base power".
  'powerAboveBase',
  // Ghalta the Immovable: "with toughness greater than its power".
  'toughnessAbovePower',
  // CR 120.3 (Vampiric Dragon): "dealt damage by this creature this turn", said by `withText`.
  'dealtDamageBySourceThisTurn',
  // CR 120.3, 113.7a (Shelob, Child of Ungoliant): "dealt damage this turn by a Spider you controlled", said by `withText`.
  'dealtDamageThisTurnBy',
  // D-638 (CR 601.2a): "from your hand", said by `withText`.
  'castFromHand',
  // D-133: nontoken, non-Zombie, colorless, with and without a keyword.
  'token',
  'notSubtypes',
  // CR 700.12: "outlaw" and "non-outlaw".
  'outlaw',
  'colorless',
  'notColors',
  'keywords',
  'notKeywords',
  // D-139: "with two or more colors", "with mana value X", "whose controller was dealt combat damage by this creature this turn".
  'colorCount',
  'manaValueX',
  'powerAtMostX',
  // Quandrix Unlimited group E (CR 107.3, 601.2i): "a spell with {X} in its mana cost" and "your first such spell each turn", said by `withText` and the cast trigger.
  'xInManaCost',
  // CR 115.1 (Spinerock Tyrant): "a spell with a single target", said by `withText`.
  'singleTarget',
  'firstXSpellThisTurn',
  'controllerDealtDamageBySource',
  // D-145: "a commander", "a creature with a counter on it".
  'commander',
  'hasCounter',
  'noCounter',
  // CR 708.2: "a face-down creature you control".
  'facing',
]);

/** The noun of a filter with its adjectives and no article: "nonland permanent", "red Goblin creature". */
function nounCore(filter: ObjectFilter, base: string): string | null {
  if (Object.keys(filter).some((k) => !SAYABLE.has(k))) return null;
  // A zone other than the battlefield (a spell on the stack, a card in a graveyard) is not said here.
  if (filter.zone !== undefined && filter.zone !== 'battlefield' && filter.zone !== 'stack') {
    return null;
  }
  // CR 105.1 (Sunforger): "a red or white instant card": members that only name one color each are the colors of the card, said before the card words; the card words are the filter's own.
  const colorChoice =
    filter.anyOf !== undefined &&
    filter.anyOf.length >= 2 &&
    filter.anyOf.every(
      (m) => Object.keys(m).every((k) => k === 'colors') && (m.colors ?? []).length === 1,
    )
      ? filter.anyOf.map((m) => COLOR_NAMES[m.colors?.[0] ?? ''] ?? '')
      : null;
  const members = colorChoice === null ? (filter.anyOf ?? []) : [];
  let nouns: string;
  if (members.length > 0) {
    const parts = members.map((m) => nounCore(m, base));
    if (parts.some((p) => p === null)) return null;
    nouns = [...new Set(parts)].join(' or ');
  } else {
    nouns = (filter.types ?? []).join(' ') || base;
  }
  // D-145 (CR 903.3): "commander" names the card a player designated; a type before it is a kind of commander
  // ("creature commander"), and a filter with no type is just "commander".
  if (filter.commander !== undefined) nouns = [...(filter.types ?? []), 'commander'].join(' ');
  // "a nontoken Zombie", not "a nontoken Zombie creature": a creature type names its type (CR 205.3m).
  const subtypes = filter.subtypes ?? [];
  const bare =
    members.length === 0 && subtypes.length > 0 && filter.token !== true && nouns === 'creature';
  const adjectives = [
    filter.tapped === true ? 'tapped' : filter.tapped === false ? 'untapped' : '',
    filter.attacking === true ? 'attacking' : '',
    filter.facing === 'down' ? 'face-down' : filter.facing === 'up' ? 'face-up' : '',
    filter.token === false ? 'nontoken' : '',
    (filter.notTypes ?? []).map((t) => `non${t}`).join(' '),
    // D-135 (CR 205.4): "a nonbasic land".
    (filter.notSupertypes ?? []).map((t) => `non${t}`).join(' '),
    (filter.notSubtypes ?? []).map((t) => `non-${t}`).join(' '),
    filter.outlaw === true ? 'outlaw' : filter.outlaw === false ? 'non-outlaw' : '',
    filter.colorless === true ? 'colorless' : '',
    (filter.notColors ?? []).map((c) => `non${COLOR_NAMES[c] ?? c}`).join(' '),
    (filter.colors ?? []).map((c) => COLOR_NAMES[c] ?? c).join(' and '),
    colorChoice === null ? '' : colorChoice.join(' or '),
    (filter.supertypes ?? []).join(' '),
    (bare ? subtypes.slice(0, -1) : subtypes).join(' '),
  ].filter((w) => w !== '');
  // "of the chosen type" is said after the noun, as the cards print it.
  const chosen =
    filter.chosenType === true
      ? ' of the chosen type'
      : filter.chosenColor === true
        ? ' of the chosen color'
        : '';
  // "Creature token": a token is named after what it is.
  // D-465: a token of no kind is "a token", not "a permanent token".
  const kind =
    filter.token === true
      ? members.length === 0 && (filter.types ?? []).length === 0
        ? 'token'
        : `${nouns} token`
      : bare
        ? (subtypes[subtypes.length - 1] ?? nouns)
        : nouns;
  return `${[...adjectives, kind].join(' ')}${chosen}`;
}

const COUNT_WORDS: readonly string[] = ['zero', 'one', 'two', 'three', 'four', 'five'];

/**
 * "two or more colors", "exactly one color", "colorless" (D-139, CR 105.2): the number of colors an object has. Pure.
 */
export function colorCountText(c: NumberComparison): string {
  const n = COUNT_WORDS[c.value] ?? String(c.value);
  const colors = c.value === 1 ? 'color' : 'colors';
  if (c.cmp === 'atLeast') return `${n} or more colors`;
  if (c.cmp === 'atMost') return `${n} or fewer ${colors}`;
  return c.value === 0 ? 'no colors' : `exactly ${n} ${colors}`;
}

/**
 * " with power 4 or greater and toughness 2 or less", or ''. D-139 adds "with mana value X", "with two or more colors"
 * and, after them, "whose controller was dealt combat damage by this creature this turn".
 */
export function withText(filter: ObjectFilter): string {
  const parts = [
    filter.power === undefined ? '' : comparisonText('power', filter.power),
    filter.toughness === undefined ? '' : comparisonText('toughness', filter.toughness),
    filter.manaValue === undefined ? '' : comparisonText('mana value', filter.manaValue),
    filter.manaValueX === true ? 'mana value X' : '',
    filter.powerAtMostX === true ? 'power X or less' : '',
    filter.xInManaCost === true ? '{X} in its mana cost' : '',
    filter.singleTarget === true ? 'a single target' : '',
    filter.colorCount === undefined ? '' : colorCountText(filter.colorCount),
    // D-145 (CR 122.1): "with a counter on it", "with a stun counter on it".
    filter.hasCounter === undefined ? '' : counterOnIt(filter.hasCounter),
    // Mentor (CR 702.134a): "target attacking creature with power less than this creature's power".
    filter.powerLessThanSource === true ? "power less than this creature's power" : '',
    filter.powerGreaterThanSource === true ? "power greater than this creature's power" : '',
    // CR 208.4b (D-431): the power it has now is more than the base power it has before counters and effects that only modify it.
    filter.powerAboveBase === true ? 'power greater than its base power' : '',
    // CR 208.1 (Ghalta the Immovable): its toughness now is more than its power now.
    filter.toughnessAbovePower === true ? 'toughness greater than its power' : '',
    (filter.keywords ?? []).map(keywordWords).join(' and '),
  ].filter((p) => p !== '');
  const without = [
    ...(filter.noCounter === undefined ? [] : [counterOnIt(filter.noCounter)]),
    ...(filter.notKeywords ?? []).map(keywordWords),
  ].join(' or ');
  // CR 510.2 (D-139): the players this creature dealt combat damage to this turn.
  const whose =
    filter.controllerDealtDamageBySource === true
      ? ' whose controller was dealt combat damage by this creature this turn'
      : '';
  // CR 601.2a (D-638): "an instant or sorcery spell with mana value 5 or greater from your hand".
  const hand = filter.castFromHand === true ? ' from your hand' : '';
  // CR 120.3: "a creature dealt damage by this creature this turn".
  const damagedBy =
    filter.dealtDamageBySourceThisTurn === true ? ' dealt damage by this creature this turn' : '';
  // CR 120.3, 113.7a: "another creature dealt damage this turn by a Spider you controlled".
  const by = filter.dealtDamageThisTurnBy;
  const kind = by?.subtypes.join(' ') ?? '';
  const damagedByKind =
    by === undefined
      ? ''
      : ` dealt damage this turn by ${/^[AEIOU]/u.test(kind) ? 'an' : 'a'} ${kind} you controlled`;
  return `${parts.length === 0 ? '' : ` with ${parts.join(' and ')}`}${without === '' ? '' : ` without ${without}`}${whose}${hand}${damagedBy}${damagedByKind}`;
}

/** "a counter on it" for any counter, "a stun counter on it" for a named kind (D-145, CR 122.1). */
function counterOnIt(counter: true | string): string {
  return counter === true ? 'a counter on it' : `a ${counter} counter on it`;
}

/** "first strike" for `firstStrike`: a keyword as the cards print it, lower case. */
export const keywordWords = (kind: string): string => kind.replace(/([A-Z])/g, ' $1').toLowerCase();

/**
 * A keyword a static ability or an effect gives, as the cards print it (D-472, D-473): "swampwalk" and "nonbasic landwalk" carry their land type, "afflict 3" its number
 * (CR 702.14a, 702.130a); any other is `keywordWords` of its kind.
 */
export function grantedKeywordWords(keyword: Keyword): string {
  if (keyword.kind === 'landwalk') {
    return keyword.landType === 'nonbasic'
      ? 'nonbasic landwalk'
      : `${keyword.landType.toLowerCase()}walk`;
  }
  if (keyword.kind === 'afflict') return `afflict ${keyword.count}`;
  if (keyword.kind === 'firebending') return `firebending ${keyword.count}`;
  if (keyword.kind === 'mobilize') {
    return keyword.count === 'power'
      ? 'mobilize X, where X is its power'
      : `mobilize ${keyword.count}`;
  }
  return keywordWords(keyword.kind);
}

/** " you control" / " an opponent controls", or ''. */
function controlText(filter: ObjectFilter): string {
  switch (filter.controller) {
    case 'you':
      return ' you control';
    case 'opponent':
      return ' an opponent controls';
    case 'triggerPlayer':
      // D-151 (Parapet Thrasher): "target artifact that opponent controls", the player the event is about.
      return ' that opponent controls';
    case 'defendingPlayer':
      // D-151: "target creature defending player controls", read from the combat the source is in.
      return ' defending player controls';
    default:
      return '';
  }
}

const CREATURE_TYPE_SET: ReadonlySet<string> = new Set(CREATURE_TYPES);

/** True for a filter that names creature types and no card type (and no union of kinds): its objects are creatures (CR 205.3m). */
function onlyCreatureTypes(filter: ObjectFilter): boolean {
  const subtypes = filter.subtypes ?? [];
  return (
    filter.types === undefined &&
    filter.anyOf === undefined &&
    subtypes.length > 0 &&
    subtypes.every((t) => CREATURE_TYPE_SET.has(t))
  );
}

/**
 * A filter as a noun phrase with its article: "a creature you control", "another creature",
 * "a creature with power 4 or greater", "a noncreature spell". `base` is the noun when the filter
 * names no type ("permanent", or "spell" for a cast trigger). Null when a field cannot be said.
 */
export function filterPhrase(
  given: ObjectFilter,
  base = 'permanent',
  self?: string,
): string | null {
  // D-437 (CR 115.1): "an Equipment spell or a spell that targets a creature you control": a disjunction with a member that says what the spell targets is said member by member.
  if (
    given.anyOf?.some(
      (m) =>
        m.targetsObject !== undefined ||
        m.targetsOnly !== undefined ||
        m.targetsPlayer !== undefined,
    )
  ) {
    const { anyOf, ...outer } = given;
    const parts = anyOf.map((member) => filterPhrase({ ...outer, ...member }, base, self));
    return parts.includes(null) ? null : parts.join(' or ');
  }
  // CR 115.1, 601.2c: "a spell that targets a player".
  if (given.targetsPlayer !== undefined) {
    const { targetsPlayer: _aimedAtPlayer, ...rest } = given;
    const spell = filterPhrase(rest, base, self);
    return spell === null ? null : `${spell} that targets a player`;
  }
  // D-206, D-400, D-437 (CR 115.1, 115.9c, 601.2c): "a spell that targets a creature you control", "a spell that targets only this creature": what the spell targets is a phrase of its own.
  if (given.targetsObject !== undefined || given.targetsOnly !== undefined) {
    const { targetsObject, targetsOnly, ...rest } = given;
    const aim = targetsObject ?? targetsOnly;
    if (aim === undefined) return null;
    const spell = filterPhrase(rest, base, self);
    // The permanent with the ability: its name when the words have it, otherwise "this permanent".
    const aimed =
      aim.isSource === undefined
        ? filterPhrase(aim)
        : Object.keys(aim).length === 1
          ? (self ?? 'this permanent')
          : null;
    return spell === null || aimed === null
      ? null
      : `${spell} that targets ${targetsOnly === undefined ? '' : 'only '}${aimed}`;
  }
  // D-151: "a Dragon you control enters": a creature type and no card type names creatures, not "Dragon permanents".
  const filter =
    base === 'permanent' && onlyCreatureTypes(given)
      ? { ...given, types: ['creature' as const] }
      : given;
  const core = nounCore(filter, base);
  if (core === null) return null;
  // D-149 (CR 903.3): "your commander" is the card the player owns and designated: "Whenever your commander enters or attacks".
  if (filter.commander === 'yours') return `your ${core}${withText(filter)}`;
  const noun = filter.other === true ? `another ${core}` : withArticle(core);
  // "a creature you control with power 4 or greater": whose, then what it has.
  return `${noun}${controlText(filter)}${withText(filter)}`;
}

/** The permanent a trigger is about, as the words name it. Null when it cannot be said. */
function subjectPhrase(what: TriggerSubject, ctx: TriggerContext): string | null {
  if ('kind' in what) {
    if (what.kind === 'this') return ctx.self;
    const subtypes = ctx.subtypes ?? [];
    if (subtypes.includes('Equipment')) return 'equipped creature';
    if (subtypes.includes('Aura')) return 'enchanted permanent';
    return 'the permanent this is attached to';
  }
  // CR 701.40 (Kaust): "a creature you control that was turned face up this turn".
  if (what.turnedFaceUpThisTurn === true) {
    const { turnedFaceUpThisTurn: _turnedUp, ...rest } = what;
    const base = filterPhrase(rest);
    return base === null ? null : `${base} that was turned face up this turn`;
  }
  return filterPhrase(what);
}

/** The card nouns whose plural is the noun and an "s": the only ones a batch of tapped permanents is worded for (D-510). */
const REGULAR_NOUNS = new Set([
  'creature',
  'artifact',
  'enchantment',
  'land',
  'planeswalker',
  'permanent',
  'battle',
]);

/** "creature an opponent controls" or, plural, "creatures an opponent controls": the permanents a tap trigger is about, without the article (D-510). */
function tappedThings(filter: ObjectFilter, plural: boolean): string | null {
  const phrase = filterPhrase(filter);
  if (phrase === null) return null;
  const body = phrase.replace(/^(?:an?|the) /, '');
  if (!plural) return body;
  const [noun = '', ...rest] = body.split(' ');
  return REGULAR_NOUNS.has(noun) ? [`${noun}s`, ...rest].join(' ') : null;
}

type StepOwner = Extract<Trigger, { kind: 'step' }>['whose'];

const WHOSE_STEP: Readonly<Record<StepOwner, string>> = {
  you: 'your',
  monarch: "the monarch's",
  each: "each player's",
  opponent: "each opponent's",
  // Tenuous Truce (CR 303.4m): the player the Aura is attached to.
  enchantedPlayer: "enchanted player's",
  // Righteous Authority (CR 303.4b): the controller of the permanent the Aura is attached to.
  enchantedController: "enchanted creature's controller's",
};

/** "At the beginning of combat on your turn", "At the beginning of each opponent's upkeep". */
function stepWording(step: TriggerStep, whose: StepOwner): string {
  // The two steps that are not "<player>'s <step>" read "on <player's> turn".
  if (step === 'beginCombat' || step === 'combatEnd') {
    const word = step === 'beginCombat' ? 'combat' : 'the end of combat';
    if (whose === 'each') {
      return `At the beginning of each ${step === 'beginCombat' ? 'combat' : 'end of combat'}`;
    }
    return `At the beginning of ${word} on ${WHOSE_STEP[whose]} turn`;
  }
  const w = STEP_WORDS[step];
  if (whose === 'each') return `At the beginning of each ${w}`;
  return `At the beginning of ${WHOSE_STEP[whose]} ${w}`;
}

const ZONE_WORDS: Readonly<Partial<Record<Zone, string>>> = {
  graveyard: 'is put into a graveyard',
  exile: 'is put into exile',
  hand: "is put into its owner's hand",
  library: "is put into its owner's library",
  command: 'is put into the command zone',
};

const BY_WORDS = { you: 'you', opponent: 'an opponent', any: 'a player' } as const;

/**
 * The condition of a triggered ability as a sentence start, capitalised: "Whenever you draw a card".
 * Null for a shape the words do not cover.
 */
export function triggerWording(trigger: Trigger, ctx: TriggerContext): string | null {
  switch (trigger.kind) {
    case 'step':
      return stepWording(trigger.step, trigger.whose);
    case 'upkeep':
      return stepWording('upkeep', trigger.whose);
    case 'endStep':
      return stepWording('endStep', trigger.whose);
    case 'cleanupStep':
      // CR 514.3a (Necromancy): the engine's own delayed trigger.
      return 'At the beginning of the next cleanup step';
    case 'drawn': {
      const nth = trigger.nth;
      // CR 303.4m (Curse of Fool's Wisdom): "enchanted player" is the player the Aura is attached to.
      const who = trigger.who === 'enchantedPlayer' ? 'enchanted player' : BY_WORDS[trigger.who];
      if (nth === undefined) {
        return `Whenever ${trigger.who === 'you' ? 'you draw' : `${who} draws`} a card`;
      }
      const card = `${ORDINALS[nth] ?? `${nth}th`} card each turn`;
      if (trigger.who === 'you') return `Whenever you draw your ${card}`;
      return `Whenever ${who} draws their ${card}`;
    }
    case 'entersBattlefield': {
      const what = subjectPhrase(trigger.what, ctx);
      if (what === null) return null;
      // D-135 (CR 603.6a): "enters untapped" / "enters tapped", how it came in.
      const state = trigger.tapped === undefined ? '' : trigger.tapped ? ' tapped' : ' untapped';
      return `Whenever ${what} enters${state}`;
    }
    case 'dies': {
      const what = subjectPhrase(trigger.what, ctx);
      return what === null ? null : `Whenever ${what} dies`;
    }
    case 'countersSpell':
      // CR 701.6a (Baral, Chief of Compliance).
      return 'Whenever a spell or ability you control counters a spell';
    case 'destroyedByEffect': {
      // CR 701.8a: the spell or ability of that player destroyed it.
      const what = subjectPhrase(trigger.what, ctx);
      if (what === null) return null;
      const whose =
        trigger.by === 'you'
          ? 'a spell or ability you control'
          : trigger.by === 'opponent'
            ? 'a spell or ability an opponent controls'
            : 'a spell or ability';
      return `Whenever ${whose} destroys ${what}`;
    }
    case 'attacks': {
      const what = subjectPhrase(trigger.what, ctx);
      if (what === null) return null;
      // D-133 (CR 508.1b): whom it is aimed at.
      const aim =
        trigger.at === 'you'
          ? ' you'
          : trigger.at === 'youOrPlaneswalkers'
            ? ' you or a planeswalker you control'
            : // Gahiji, Honored One (CR 508.1b, 508.6): an opponent, or a planeswalker an opponent controls.
              trigger.at === 'opponentOrPlaneswalkers'
              ? ' one of your opponents or a planeswalker an opponent controls'
              : // Curse of Predation (CR 303.4m, 508.1b).
                trigger.at === 'enchantedPlayer'
                ? ' enchanted player'
                : '';
      // D-151 (CR 500.8): "attacks for the first time each turn", not again in an additional combat phase.
      const first = trigger.firstTimeEachTurn === true ? ' for the first time each turn' : '';
      // CR 508.5: "..., if you're the defending player".
      const defending = trigger.at === 'defendingYou' ? ", if you're the defending player" : '';
      return `Whenever ${what} attacks${aim}${trigger.alone ? ' alone' : ''}${first}${defending}`;
    }
    case 'dealtDamage': {
      // D-133 (CR 120.3): once for each source that damages the permanent.
      const what = subjectPhrase(trigger.what, ctx);
      if (what === null) return null;
      // CR 120.3 (Archfiend of Spite): only a source an opponent controls.
      if (trigger.sourceController === 'opponent') {
        return `Whenever a source an opponent controls deals ${trigger.combat === true ? 'combat ' : ''}damage to ${what}`;
      }
      return `Whenever ${what} is dealt ${trigger.combat === true ? 'combat ' : ''}damage`;
    }
    case 'blocks': {
      // CR 509.1g (D-120): once for each creature declared as a blocker.
      const what = subjectPhrase(trigger.what, ctx);
      // CR 509.3b (Brimaz): "blocks a creature", once for each attacking creature blocked.
      return what === null
        ? null
        : `Whenever ${what} blocks${trigger.blocksCreature === true ? ' a creature' : ''}`;
    }
    case 'becomesBlocked': {
      // CR 509.1h (D-120): once for each attacking creature that has a blocker.
      const what = subjectPhrase(trigger.what, ctx);
      return what === null ? null : `Whenever ${what} becomes blocked`;
    }
    case 'becomesUnblocked': {
      // CR 509.1h: each attacking creature that no creature blocks.
      const what = subjectPhrase(trigger.what, ctx);
      return what === null ? null : `Whenever ${what} attacks and isn't blocked`;
    }
    case 'becomesBlockedBy': {
      // CR 509.3d, 702.25a (Flanking): once for each creature that blocks it; only the creature without flanking has words.
      const what = subjectPhrase(trigger.what, ctx);
      const { types, notKeywords, ...rest } = trigger.by;
      const flankless =
        types?.length === 1 &&
        types[0] === 'creature' &&
        notKeywords?.length === 1 &&
        notKeywords[0] === 'flanking' &&
        Object.keys(rest).length === 0;
      return what === null || !flankless
        ? null
        : `Whenever ${what} becomes blocked by a creature without flanking`;
    }
    case 'becomesTapped': {
      // D-510 (CR 701.26a, 603.2c): "Whenever you tap an untapped creature an opponent controls", "Whenever you tap one or more untapped creatures ...".
      if (trigger.by !== undefined || trigger.batch === true) {
        if ('kind' in trigger.what) return null;
        const things = tappedThings(trigger.what, trigger.batch === true);
        if (things === null) return null;
        const who = trigger.by === 'opponent' ? 'an opponent taps' : 'you tap';
        const kind = trigger.batch === true ? 'one or more untapped' : 'an untapped';
        return `Whenever ${who} ${kind} ${things}`;
      }
      const what = subjectPhrase(trigger.what, ctx);
      if (what === null) return null;
      // D-510 (CR 508.1f): "if it isn't being declared as an attacker" is part of the event.
      // Captain America, Living Legend (CR 701.26a, 603.4): "during your turn", and "if it's the first time that creature has become tapped this turn".
      const during = trigger.duringTurn === 'you' ? ' during your turn' : '';
      const first =
        trigger.firstTimeEachTurn === true
          ? ", if it's the first time that creature has become tapped this turn"
          : '';
      return trigger.notAsAttacker === true
        ? `Whenever ${what} becomes tapped${during}, if it isn't being declared as an attacker${first}`
        : `Whenever ${what} becomes tapped${during}${first}`;
    }
    case 'becomesAttached': {
      // CR 701.3 (Siona): "Whenever an Aura you control becomes attached to a creature you control".
      const what = filterPhrase(trigger.what);
      const to = filterPhrase(trigger.to);
      return what === null || to === null ? null : `Whenever ${what} becomes attached to ${to}`;
    }
    case 'becomesUnattached':
      // CR 701.3d (Grafted Exoskeleton): the Equipment with the ability stops being attached to a permanent.
      return 'Whenever this permanent becomes unattached from a permanent';
    case 'scries':
      // D-513 (CR 701.22): once each time the player scries.
      return `Whenever ${trigger.who === 'you' ? 'you scry' : `${BY_WORDS[trigger.who]} scries`}`;
    case 'ownShuffle':
      // CR 701.24 (Widespread Panic).
      return 'Whenever a spell or ability causes its controller to shuffle their library';
    case 'searchesLibrary':
      return `Whenever ${trigger.who === 'you' ? 'you search your library' : `${BY_WORDS[trigger.who]} searches their library`}`;
    case 'surveils':
      // CR 701.25 (Galadriel group 1): once each time the player surveils.
      return `Whenever ${trigger.who === 'you' ? 'you surveil' : `${BY_WORDS[trigger.who]} surveils`}${trigger.firstEachTurn === true ? ' for the first time each turn' : ''}`;
    case 'removesCounterWhileExiled':
      // CR 122.1, 702.62a (Watcher of Hours): the card's own ability, from exile.
      return trigger.byAnyone === true
        ? `Whenever a ${trigger.counter} counter is removed from this card while it's exiled`
        : `Whenever you remove a ${trigger.counter} counter from this card while it's exiled`;
    case 'votingFinished':
      // CR 701.38a (Erestor of the Council): once each time every player has voted in a vote.
      return 'Whenever players finish voting';
    case 'winsCoinFlip':
      // CR 705.2 (Setzer): once each time the player wins a coin flip.
      return `Whenever ${trigger.who === 'you' ? 'you win' : `${BY_WORDS[trigger.who]} wins`} a coin flip`;
    case 'becomesMonarch':
      // CR 725.3 (Custodi Lich): once each time the designation moves to the player.
      return `Whenever ${trigger.who === 'you' ? 'you become' : `${BY_WORDS[trigger.who]} becomes`} the monarch`;
    case 'revealsDrawn': {
      // CR 701.20a (Inquisitor Eisenhorn): once each time the player reveals a card as they draw it; a filter the words do not cover leaves the trigger unsaid.
      const who =
        trigger.who === 'you' ? 'you' : trigger.who === 'opponent' ? 'an opponent' : 'a player';
      const { types, anyOf, ...rest } = trigger.filter ?? {};
      if (Object.keys(rest).length > 0) return null;
      // "an instant or sorcery card": a disjunction of single card types; one type is its own words.
      const alternatives = anyOf?.map((member) => {
        const { types: only, ...others } = member;
        return Object.keys(others).length === 0 && only?.length === 1 ? only[0] : undefined;
      });
      if (alternatives?.includes(undefined) === true) return null;
      if (types !== undefined && anyOf !== undefined) return null;
      const kinds = (alternatives ?? types ?? []).join(' or ');
      const article = /^[aeiou]/u.test(kinds === '' ? 'card' : kinds) ? 'an' : 'a';
      return `Whenever ${who} reveal${trigger.who === 'you' ? '' : 's'} ${article} ${kinds === '' ? '' : `${kinds} `}card this way`;
    }
    case 'winsClash':
      // CR 701.30d (Marvo, Deep Operative): once each time the player wins a clash.
      return `Whenever ${trigger.who === 'you' ? 'you win' : `${BY_WORDS[trigger.who]} wins`} a clash`;
    case 'rollsDice':
      // CR 706.1, 603.2 (Vrondiss, Barbarian Class): once for each roll of one or more dice by the player.
      return `Whenever ${trigger.who === 'you' ? 'you roll' : `${BY_WORDS[trigger.who]} rolls`} one or more dice`;
    case 'rollsAtLeast':
      // CR 706.2 (Mr. House): once for each die the player rolls whose natural result is at least the number.
      return `Whenever ${trigger.who === 'you' ? 'you roll' : `${BY_WORDS[trigger.who]} rolls`} a ${trigger.min} or higher`;
    case 'rollsHighest':
      // CR 706.1a, 706.2 (Galadriel group 3): once for each die the player rolls whose natural result is the most it can show.
      return `Whenever ${trigger.who === 'you' ? 'you roll' : `${BY_WORDS[trigger.who]} rolls`} a die's highest natural result`;
    case 'becomesUntapped': {
      // D-206 (CR 701.26a): "Whenever this artifact becomes untapped".
      const what = subjectPhrase(trigger.what, ctx);
      return what === null ? null : `Whenever ${what} becomes untapped`;
    }
    case 'transforms': {
      // CR 701.27e: "When this creature transforms".
      const what = subjectPhrase(trigger.what, ctx);
      return what === null ? null : `Whenever ${what} transforms`;
    }
    case 'mutates': {
      // CR 702.140d: "Whenever this creature mutates".
      const what = subjectPhrase(trigger.what, ctx);
      return what === null ? null : `Whenever ${what} mutates`;
    }
    case 'becomesMonstrous': {
      // CR 701.37a, 701.37b: "Whenever this creature becomes monstrous".
      const what = subjectPhrase(trigger.what, ctx);
      return what === null ? null : `Whenever ${what} becomes monstrous`;
    }
    case 'becomesRenowned': {
      // CR 702.112a, 702.112b: "Whenever this creature becomes renowned".
      const what = subjectPhrase(trigger.what, ctx);
      return what === null ? null : `Whenever ${what} becomes renowned`;
    }
    case 'becomesCrewed': {
      // CR 702.122e: "Whenever this Vehicle becomes crewed".
      const what = subjectPhrase(trigger.what, ctx);
      return what === null ? null : `Whenever ${what} becomes crewed`;
    }
    case 'finalChapterResolves': {
      // CR 714.2d (Narci, Fable Singer): "Whenever the final chapter ability of a Saga you control resolves".
      const what = subjectPhrase(trigger.what, ctx);
      if (what === null) return null;
      return `Whenever the final chapter ability of ${what} resolves`;
    }
    case 'fights': {
      // CR 701.14: "Whenever a creature you control fights".
      const what = subjectPhrase(trigger.what, ctx);
      return what === null ? null : `Whenever ${what} fights`;
    }
    case 'explores': {
      // CR 701.44a: "Whenever a creature you control explores a land card".
      const what = subjectPhrase(trigger.what, ctx);
      if (what === null) return null;
      const card =
        trigger.revealed === 'land'
          ? ' a land card'
          : trigger.revealed === 'nonland'
            ? ' a nonland card'
            : '';
      return `Whenever ${what} explores${card}`;
    }
    case 'connives': {
      // CR 701.50f: "Whenever a creature you control connives".
      const what = subjectPhrase(trigger.what, ctx);
      if (what === null) return null;
      return `Whenever ${what} connives`;
    }
    case 'evolves': {
      // CR 702.100b: "Whenever a creature you control evolves".
      const what = subjectPhrase(trigger.what, ctx);
      if (what === null) return null;
      return `Whenever ${what} evolves`;
    }
    case 'turnedFaceUp': {
      // CR 701.40b, 708.8: "Whenever this creature is turned face up", "Whenever you turn a permanent face up".
      const what = subjectPhrase(trigger.what, ctx);
      if (what === null) return null;
      return trigger.by === 'you'
        ? `Whenever you turn ${what} face up`
        : `Whenever ${what} is turned face up`;
    }
    case 'milled': {
      // CR 701.17a, 603.2c: "Whenever a player mills one or more creature cards"; a filter the words do not cover leaves the trigger unsaid.
      const who =
        trigger.who === 'you' ? 'you' : trigger.who === 'opponent' ? 'an opponent' : 'a player';
      const base = discardedCardWords(trigger.filter);
      if (base === null) return null;
      const said = base.replace(/^an? /u, 'one or more ').replace(/ card$/u, ' cards');
      return `Whenever ${who} mill${trigger.who === 'you' ? '' : 's'} ${said}`;
    }
    case 'cyclesCard': {
      // CR 702.29a, 702.29c: "Whenever you cycle a card".
      const who =
        trigger.who === 'you' ? 'you' : trigger.who === 'opponent' ? 'an opponent' : 'a player';
      const card = trigger.another === true ? 'another card' : 'a card';
      const first = trigger.firstTimeEachTurn === true ? ' for the first time each turn' : '';
      return `Whenever ${who} cycle${trigger.who === 'you' ? '' : 's'} ${card}${first}`;
    }
    case 'discarded': {
      // D-206 (CR 701.9a): "Whenever you discard a card".
      const who =
        trigger.who === 'you' ? 'you' : trigger.who === 'opponent' ? 'an opponent' : 'a player';
      // D-374 (CR 702.29a: cycling is discarding): "another card" leaves out the card with the ability.
      // D-383: "Whenever you discard a creature card"; a filter the words do not cover leaves the trigger unsaid.
      const base = discardedCardWords(trigger.filter);
      if (base === null) return null;
      const card = trigger.another === true ? base.replace(/^an? /u, 'another ') : base;
      // CR 603.2c (Lorehold group 1): "Whenever you discard one or more nonland cards": one trigger for the cards discarded together.
      const said =
        trigger.batch === true
          ? base.replace(/^an? /u, 'one or more ').replace(/ card$/u, ' cards')
          : card;
      return `Whenever ${who} discard${trigger.who === 'you' ? '' : 's'} ${said}`;
    }
    case 'diesBatch': {
      // D-206 (CR 603.2c): "Whenever one or more other creatures and/or artifacts you control die".
      const core = nounCore(trigger.what, 'permanent');
      if (core === null) return null;
      const things = `${core.endsWith('s') ? core : `${core}s`}${controlText(trigger.what)}${withText(trigger.what)}`;
      return `Whenever one or more ${trigger.what.other === true ? 'other ' : ''}${things} die`;
    }
    case 'leavesBatch': {
      // CR 603.10a, 603.2c: "Whenever one or more artifacts you control are put into a graveyard from the battlefield".
      const core = nounCore(trigger.what, 'permanent');
      if (core === null) return null;
      const things = `${core.endsWith('s') ? core : `${core}s`}${controlText(trigger.what)}${withText(trigger.what)}`;
      const turn = trigger.duringTurn === 'you' ? ' during your turn' : '';
      return `Whenever one or more ${trigger.what.other === true ? 'other ' : ''}${things} leave the battlefield${turn}`;
    }
    case 'doorUnlocked':
      // CR 709.5h (Room): the half whose text has the ability.
      return 'When you unlock this door';
    case 'roomFullyUnlocked':
      // CR 709.5i (Room): any Room whose second half the controller unlocks.
      return 'Whenever you fully unlock a Room';
    case 'creatureExploits':
      // CR 702.110b (Exploit): any creature of the controller.
      return 'Whenever a creature you control exploits a creature';
    case 'exploits':
      // CR 702.110b (Exploit): the creature with the ability.
      return 'When this creature exploits a creature';
    case 'gainsControlOfThis':
      // CR 613.1b (Risky Move): the permanent with the ability changed hands to its controller.
      return 'When you gain control of this permanent from another player';
    case 'losesControlOfThis':
      // CR 613.1b (Khârn the Betrayer): the permanent with the ability changed hands away from its controller.
      return 'When you lose control of this permanent';
    case 'leftGraveyard': {
      // D-229 (CR 400.7, 603.2c): "one or more cards leave your graveyard", "a creature card leaves your graveyard".
      const base = trigger.filter === undefined ? 'a card' : discardedCardWords(trigger.filter);
      if (base === null) return null;
      return trigger.each === true
        ? `Whenever ${base} leaves your graveyard`
        : `Whenever ${base.replace(/^an? /u, 'one or more ').replace(/ card$/u, ' cards')} leave your graveyard`;
    }
    case 'commanderToCommandZone':
      // CR 903.9 (Myth Unbound).
      return 'Whenever your commander is put into the command zone from anywhere';
    case 'exiledFromLibraryOrGraveyard':
      // D-229 (CR 400.7, 603.2c).
      return 'Whenever one or more cards are put into exile from your library and/or your graveyard';
    case 'exiledBatch':
      // CR 603.2c, 406.1 (Hero of Bretagard, Ranar the Ever-Watchful).
      if (trigger.otherCards === true) {
        return 'Whenever one or more other cards are put into exile from anywhere';
      }
      return trigger.fromYourHand === true && trigger.permanentsByYou === true
        ? 'Whenever one or more cards are put into exile from your hand or a spell or ability you control exiles one or more permanents from the battlefield'
        : trigger.fromYourHand === true
          ? 'Whenever one or more cards are put into exile from your hand'
          : 'Whenever a spell or ability you control exiles one or more permanents from the battlefield';
    case 'phasedOutBatch':
      // CR 702.26 (The War Doctor).
      return 'Whenever one or more other permanents phase out';
    case 'putIntoGraveyard': {
      // CR 603.2, 603.2c: "Whenever a land card is put into your graveyard from anywhere", "one or more land cards ... for the first time each turn".
      const base = discardedCardWords(trigger.filter);
      if (base === null) return null;
      const cards =
        trigger.batch === true
          ? base.replace(/^an? /u, 'one or more ').replace(/ card$/u, ' cards')
          : base;
      const verb = trigger.batch === true ? 'are' : 'is';
      const place =
        trigger.from === 'library'
          ? 'from your library'
          : trigger.from === 'handOrLibrary'
            ? 'from your hand or library'
            : trigger.from === 'notBattlefield'
              ? 'from anywhere other than the battlefield'
              : 'from anywhere';
      const graveyard = trigger.who === 'any' ? 'a graveyard' : 'your graveyard';
      return `Whenever ${cards} ${verb} put into ${graveyard} ${place}${
        trigger.firstTimeEachTurn === true ? ' for the first time each turn' : ''
      }`;
    }
    case 'entersBatch': {
      // D-218 (CR 603.2c): "Whenever one or more tokens you control enter".
      const core = nounCore(trigger.what, 'permanent');
      const tokens = trigger.what.token === true;
      // A group of tokens: "tokens" or "creature tokens" (the type word of the filter, when there is one).
      const kind = trigger.what.types?.length === 1 ? trigger.what.types[0] : null;
      const base = tokens ? `${kind === null ? '' : `${kind} `}tokens` : core;
      if (base === null) return null;
      const things = `${base.endsWith('s') ? base : `${base}s`}${controlText(trigger.what)}${withText(trigger.what)}`;
      // Twilight Diviner (CR 603.4): "..., if they entered or were cast from a graveyard".
      return `Whenever one or more ${trigger.what.other === true ? 'other ' : ''}${things} enter${
        trigger.fromGraveyard === true ? ', if they entered or were cast from a graveyard' : ''
      }`;
    }
    case 'becomesTarget': {
      const what = subjectPhrase(trigger.what, ctx);
      if (what === null) return null;
      const by =
        trigger.by === 'you'
          ? ' you control'
          : trigger.by === 'opponent'
            ? ' an opponent controls'
            : '';
      // D-177 (CR 603.2): "of a spell" is only a spell, not an ability.
      return `Whenever ${what} becomes the target of a spell${trigger.spellOnly === true ? '' : ' or ability'}${by}`;
    }
    case 'leavesBattlefield': {
      const what = subjectPhrase(trigger.what, ctx);
      if (what === null) return null;
      // D-135: one zone, or several, which read as one clause: "dies or is put into exile from the battlefield".
      if (typeof trigger.to === 'object') {
        // "Dies" (the graveyard) comes first, as the cards print it.
        const zones = [...trigger.to].sort(
          (a, b) => Number(b === 'graveyard') - Number(a === 'graveyard'),
        );
        const words = zones.map((zone) => (zone === 'graveyard' ? 'dies' : ZONE_WORDS[zone]));
        if (words.some((word) => word === undefined)) return null;
        return `Whenever ${what} ${words.join(' or ')} from the battlefield`;
      }
      const to = trigger.to === undefined ? undefined : ZONE_WORDS[trigger.to];
      if (trigger.to !== undefined && to === undefined) return null;
      return `Whenever ${what} leaves the battlefield${to === undefined ? '' : ` and ${to}`}`;
    }
    case 'dealsCombatDamage': {
      const what = subjectPhrase(trigger.what, ctx);
      if (what === null) return null;
      const head = `Whenever ${what} deals combat damage`;
      if (trigger.to === 'any') return head;
      if (trigger.to === 'player') return `${head} to a player`;
      if (trigger.to === 'opponent') return `${head} to an opponent`;
      // D-373 (CR 120.2a): a player, or a planeswalker.
      if (trigger.to === 'playerOrPlaneswalker') return `${head} to a player or planeswalker`;
      if (trigger.to === 'playerOrBattle') return `${head} to a player or battle`;
      const victim =
        trigger.filter === undefined ? 'a creature' : filterPhrase(trigger.filter, 'creature');
      return victim === null ? null : `${head} to ${victim}`;
    }
    case 'dealsDamage': {
      // CR 120.2: damage of any kind, to an opponent or a player.
      const what = subjectPhrase(trigger.what, ctx);
      if (what === null) return null;
      if (trigger.to === 'any') return `Whenever ${what} deals damage`;
      return `Whenever ${what} deals damage to ${trigger.to === 'opponent' ? 'an opponent' : 'a player'}`;
    }
    case 'dealtDamageToPlayer':
      // CR 120.2 (Sun Droplet): "Whenever you're dealt damage". Sower of Discord: "Whenever damage is dealt to one of the chosen players".
      if (trigger.who === 'enteredChosenPlayers') {
        return 'Whenever damage is dealt to one of the chosen players';
      }
      return trigger.who === 'you'
        ? "Whenever you're dealt damage"
        : `Whenever ${trigger.who === 'opponent' ? 'an opponent' : 'a player'} is dealt damage`;
    case 'noncombatDamageDealt': {
      // D-333 (CR 120.2b, 603.2c): "Whenever a source you control deals noncombat damage to an opponent".
      const source = trigger.by === 'you' ? 'a source you control' : 'a source';
      // Dragonborn Champion: "deals 5 or more damage to a player".
      if (trigger.anyDamage === true) {
        const amount = trigger.atLeast === undefined ? '' : `${trigger.atLeast} or more `;
        return `Whenever ${source} deals ${amount}damage to ${trigger.to === 'opponent' ? 'an opponent' : 'a player'}`;
      }
      return `Whenever ${source} deals noncombat damage to ${trigger.to === 'opponent' ? 'an opponent' : 'a player'}`;
    }
    case 'sourceDealsDamage': {
      // CR 120.2, 603.2c (Ghyrson Starn, The Red Terror): "Whenever another source you control deals exactly 1 damage to a permanent or player".
      const color =
        trigger.colors?.length === 1 ? (COLOR_NAMES[trigger.colors[0] ?? ''] ?? null) : null;
      if (trigger.colors !== undefined && color === null) return null;
      const source = `${trigger.another === true ? 'another' : 'a'} ${color === null ? '' : `${color} `}source you control`;
      if (trigger.batch === true) {
        return `Whenever ${source} deals damage to one or more permanents and/or players`;
      }
      const amount = trigger.exactly === undefined ? '' : `exactly ${trigger.exactly} `;
      return `Whenever ${source} deals ${amount}damage to a permanent or player`;
    }
    case 'castSpell': {
      // CR 601.2i, 603.2 (D-183): the spell's own ability, "When you cast this spell".
      if (trigger.self === true) return 'When you cast this spell';
      // CR 607.2d (Sewer Nemesis): "the chosen player" is a choice the card made as it entered; the card's own text says it.
      if (trigger.by === 'chosenPlayer') return null;
      // CR 303.4m (Maddening Hex): "enchanted player" is the player the Aura is attached to; the card's own text says it.
      if (trigger.by === 'enchantedPlayer') return null;
      // Quandrix Unlimited group E (CR 601.2i): "your first spell with {X} in its mana cost each turn" says nothing else about the spell; with more words it cannot be said here.
      if (trigger.filter.firstXSpellThisTurn === true) {
        const { firstXSpellThisTurn: _first, ...rest } = trigger.filter;
        const onlyX = Object.keys(rest).every((k) => k === 'stackKind' || k === 'xInManaCost');
        if (!onlyX || rest.xInManaCost !== true || trigger.nth !== undefined) return null;
        const caster =
          trigger.by === 'you' ? 'you cast your' : `${BY_WORDS[trigger.by]} casts their`;
        return `Whenever ${caster} first spell with {X} in its mana cost each turn`;
      }
      // CR 601.2i, 603.2 (Ghostly Pilferer): "casts a spell from anywhere other than their hand" says nothing else about the spell; with more words it cannot be said here.
      if (trigger.filter.notCastFromHand === true) {
        const { notCastFromHand: _notHand, ...rest } = trigger.filter;
        if (!Object.keys(rest).every((k) => k === 'stackKind') || trigger.nth !== undefined) {
          return null;
        }
        const caster = trigger.by === 'you' ? 'you cast' : `${BY_WORDS[trigger.by]} casts`;
        return `Whenever ${caster} a spell from anywhere other than ${trigger.by === 'you' ? 'your' : 'their'} hand`;
      }
      const spell = filterPhrase(trigger.filter, 'spell', ctx.self);
      if (spell === null) return null;
      // D-218 (CR 707.10): Magecraft's "cast or copy".
      const who = trigger.by === 'you' ? 'you cast' : `${BY_WORDS[trigger.by]} casts`;
      // D-229 (CR 601.2i): "their second spell each turn".
      if (trigger.nth !== undefined) {
        const ordinal =
          ['', 'first', 'second', 'third', 'fourth'][trigger.nth] ?? `${trigger.nth}th`;
        return `Whenever ${who} ${trigger.by === 'you' ? 'your' : 'their'} ${ordinal} spell each turn`;
      }
      return `Whenever ${trigger.orCopy === true ? who.replace(/casts?$/, (m) => `${m} or cop${m === 'cast' ? 'y' : 'ies'}`) : who} ${spell}`;
    }
    case 'landfall':
      return 'Whenever a land enters under your control';
    case 'playsCard': {
      // CR 305.1, 601.2 (Death Toll deck, group D): a land played or a spell cast, with at least this many card types.
      // Share the Spoils (CR 607.2a): by any player or an opponent, with a card from among the cards the permanent exiled.
      const who =
        trigger.who === 'any'
          ? 'a player plays'
          : trigger.who === 'opponent'
            ? 'an opponent plays'
            : 'you play';
      const from =
        trigger.fromLinkedExile === true ? ' from among the cards exiled with this permanent' : '';
      if (trigger.landsOnly === true) return `Whenever ${who} a land${from}`;
      return trigger.minCardTypes === undefined || trigger.minCardTypes <= 1
        ? `Whenever ${who} a card${from}`
        : `Whenever ${who} a card with ${trigger.minCardTypes} or more card types${from}`;
    }
    case 'losesGame':
      // CR 104.3 (Share the Spoils): once each time the player loses the game.
      if (trigger.who === 'enchantedPlayer') return 'When enchanted player loses the game';
      return `Whenever ${trigger.who === 'you' ? 'you lose' : `${BY_WORDS[trigger.who]} loses`} the game`;
    case 'cycled':
      // D-179 (CR 702.29c): the card that was cycled.
      return 'When you cycle this card';
    case 'exerted':
      // CR 701.43d, 607.2h: "You may exert ~ as it attacks. When you do, ...": the creature was exerted.
      return 'When you exert this creature as it attacks';
    case 'enlists':
      // CR 702.154a: the creature enlisted another creature as it attacked.
      return 'When this creature enlists a creature';
    case 'expend':
      // CR 700.14: the mana you spent to cast spells this turn reaches this amount.
      return `Whenever you expend ${trigger.amount}`;
    case 'dungeonCompleted':
      // CR 309.7, 701.49c: each time your dungeon is completed.
      return 'Whenever you complete a dungeon';
    case 'ringTempted':
      // D-196 (CR 701.54d): each time the Ring tempts you, whatever you could choose.
      return 'Whenever the Ring tempts you';
    case 'crimeCommitted':
      // D-464 (CR 700.13): a spell or ability of the player that targets an opponent, what an opponent controls or a card in an opponent's graveyard.
      return `Whenever ${trigger.who === 'you' ? 'you commit' : `${BY_WORDS[trigger.who]} commits`} a crime`;
    case 'proliferates':
      // CR 701.34a: whatever was chosen.
      return `Whenever ${trigger.who === 'you' ? 'you proliferate' : `${BY_WORDS[trigger.who]} proliferates`}`;
    case 'givesGift':
      // CR 702.174c: an instant or sorcery of the player whose gift cost was paid resolves, or the gift ability of their permanent resolves.
      return `Whenever ${trigger.who === 'you' ? 'you give' : `${BY_WORDS[trigger.who]} gives`} a gift`;
    case 'activatesAbility':
      // CR 602.2, 605.1a: an activated ability of a permanent that is not a mana ability.
      return `Whenever ${trigger.who === 'you' ? 'you activate' : `${BY_WORDS[trigger.who]} activates`} an ability${trigger.anySource === true ? '' : " of a permanent that isn't a mana ability"}${trigger.xCost === true ? ', if its activation cost contains {X}' : ''}`;
    case 'attacksCausesTrigger':
      // CR 508.1m (Firebender Ascension).
      return `Whenever a creature ${trigger.who === 'you' ? 'you control' : trigger.who === 'opponent' ? 'an opponent controls' : 'a player controls'} attacking causes a triggered ability of that creature to trigger`;
    case 'entersCausesTrigger': {
      // CR 603.2, 603.6a (Aboleth Spawn): the creature's own enters ability, as it triggers.
      const what = filterPhrase(trigger.what);
      if (what === null) return null;
      const whose =
        trigger.who === 'you'
          ? 'your'
          : trigger.who === 'opponent'
            ? "an opponent's"
            : "a player's";
      return `Whenever ${what} entering under ${whose} control causes a triggered ability of that creature to trigger`;
    }
    case 'tokenCreated':
      // D-465 (CR 111.2): once for each token the player creates.
      return trigger.firstTimeEachTurn === true
        ? `Whenever ${trigger.who === 'you' ? 'you create' : `${BY_WORDS[trigger.who]} creates`} one or more tokens for the first time each turn`
        : `Whenever ${trigger.who === 'you' ? 'you create' : `${BY_WORDS[trigger.who]} creates`} a token`;
    case 'permanentSacrificed': {
      // CR 603.2c (Camellia, the Seedmiser): "one or more Foods", one trigger for those sacrificed together.
      if (trigger.batch === true) {
        // One subtype is said in the plural ("Foods"); any other kind is left to the card's own text.
        const { subtypes, ...rest } = trigger.filter ?? {};
        return subtypes?.length === 1 && Object.keys(rest).length === 0
          ? `Whenever you sacrifice one or more ${subtypes[0]}s`
          : null;
      }
      const what = trigger.filter === undefined ? 'a permanent' : filterPhrase(trigger.filter);
      if (what === null) return null;
      return `Whenever ${trigger.by === 'you' ? 'you sacrifice' : 'a player sacrifices'} ${what}`;
    }
    case 'lifeGained': {
      // D-149 (CR 119.9): "Whenever you gain life", once for each gain; with "for the first time each turn" only the first.
      const who = trigger.who === 'you' ? 'you gain' : `${BY_WORDS[trigger.who]} gains`;
      return `Whenever ${who} life${trigger.firstEachTurn === true ? ' for the first time each turn' : ''}`;
    }
    case 'investigated': {
      // CR 701.16a (issue 128): "Whenever you investigate", once for each time; with "for the first time each turn" only the first.
      const who =
        trigger.who === 'you' ? 'you investigate' : `${BY_WORDS[trigger.who]} investigates`;
      return `Whenever ${who}${trigger.firstEachTurn === true ? ' for the first time each turn' : ''}`;
    }
    case 'energyGained': {
      // CR 107.14, 603.2c: "Whenever you get one or more {E}", once for each getting; "during your turn" is a turn of the controller.
      const who = trigger.who === 'you' ? 'you get' : `${BY_WORDS[trigger.who]} gets`;
      return `Whenever ${who} one or more {E}${trigger.duringTurn === 'you' ? ' during your turn' : ''}`;
    }
    case 'lifeLost': {
      // CR 119.3: "Whenever you lose life", once for each loss; with "for the first time each turn" only the first.
      const who = trigger.who === 'you' ? 'you lose' : `${BY_WORDS[trigger.who]} loses`;
      // CR 603.2: "during your turn" (Kefka, Ruler of Ruin).
      const during = trigger.duringTurn === 'you' ? ' during your turn' : '';
      return `Whenever ${who} life${trigger.firstEachTurn === true ? ' for the first time each turn' : ''}${during}`;
    }
    case 'countersPut':
      // CR 122.6, 603.2c: once for each permanent or player the counters were put on.
      return 'Whenever you put one or more counters on a permanent or player';
    case 'countersAdded': {
      // D-149 (CR 122.6): "Whenever you put one or more +1/+1 counters on this creature".
      const what = subjectPhrase(trigger.what, ctx);
      if (what === null) return null;
      const kind = trigger.counter === undefined ? '' : `${trigger.counter} `;
      return trigger.by === 'you'
        ? `Whenever you put one or more ${kind}counters on ${what}`
        : `Whenever one or more ${kind}counters are put on ${what}`;
    }
    case 'countersRemoved':
      // CR 122.1: counters come off this permanent.
      return `Whenever one or more ${trigger.counter === undefined ? '' : `${trigger.counter} `}counters are removed from this permanent`;
    case 'lastCounterRemoved':
      // CR 702.63a (Vanishing): the last counter of a kind comes off this permanent.
      return `When the last ${trigger.counter} counter is removed from this permanent`;
    case 'damageToPlayerPrevented': {
      // CR 615.6: "Whenever damage that would be dealt to you is prevented".
      const to = { you: 'you', opponent: 'an opponent', player: 'a player' }[trigger.who];
      return `Whenever damage that would be dealt to ${to} is prevented`;
    }
    case 'unblockedAttackBatch':
      // CR 509.1h, 508.1b: the creatures of an opponent that attack you and have no blocker.
      return "Whenever one or more creatures an opponent controls attack you and aren't blocked";
    case 'choosesTargets':
      // Psychic Battle (CR 601.2c, 603.2c): once for each spell or ability that goes on the stack with targets.
      return 'Whenever a player chooses one or more targets';
    case 'playerAttacksOpponent':
      // D-648 (CR 508.1, 508.6): once for each opponent of the controller that the declaration attacks.
      return trigger.oneOrMore === true
        ? 'Whenever a player attacks one or more of your opponents'
        : 'Whenever a player attacks one of your opponents';
    case 'attackBatch': {
      // D-149 (CR 508.1): "Whenever you attack with two or more creatures", "Whenever another player attacks with two or more creatures".
      const core = trigger.what === undefined ? 'creature' : nounCore(trigger.what, 'creature');
      if (core === null) return null;
      const things =
        trigger.what === undefined
          ? 'creatures'
          : `${core.endsWith('s') ? core : `${core}s`}${withText(trigger.what)}`;
      // Death Toll deck group B (CR 508.1b, 508.6): "Whenever one or more Demons you control attack a player", once for each player attacked.
      // Karazikar, the Eye Tyrant (CR 508.1, 508.6): with no kind of creature named it is "Whenever you attack a player".
      if (trigger.eachAttackedPlayer === true) {
        if (trigger.who !== 'you' || trigger.atLeast !== 1) return null;
        return trigger.what === undefined
          ? 'Whenever you attack a player'
          : `Whenever one or more ${things} you control attack a player`;
      }
      // Zurzoth, Chaos Rider (CR 508.1b, 508.6, 603.2c): "Whenever one or more Devils you control attack one or more players", once for the declaration.
      if (trigger.attackedPlayers === true) {
        return trigger.who === 'you' && trigger.atLeast === 1 && trigger.what !== undefined
          ? `Whenever one or more ${things} you control attack one or more players`
          : null;
      }
      // CR 508.1b (Lulu, Stern Guardian; Mirkwood Trapper): "Whenever an opponent attacks you", "Whenever a player attacks you".
      if (trigger.attackedYou === true) {
        if (trigger.atLeast === 1 && trigger.what === undefined) {
          if (trigger.who === 'opponent') return 'Whenever an opponent attacks you';
          if (trigger.who === 'any') return 'Whenever a player attacks you';
        }
        return null;
      }
      // Tenuous Truce (CR 303.4m, 508.1b, 508.6): the attacks between the Aura's controller and the player it enchants.
      if (trigger.attackedEnchantedPlayerOrPlaneswalkers === true) {
        return trigger.who === 'you' && trigger.atLeast === 1 && trigger.what === undefined
          ? 'Whenever you attack enchanted player or a planeswalker they control'
          : null;
      }
      if (trigger.byEnchantedPlayer === true) {
        return trigger.attackedYouOrPlaneswalkers === true &&
          trigger.atLeast === 1 &&
          trigger.what === undefined
          ? 'Whenever enchanted player attacks you or a planeswalker you control'
          : null;
      }
      // Loot Dispute (CR 726.1, 508.1b): "Whenever you attack the player who has the initiative".
      if (trigger.attackedInitiativeHolder === true) {
        return trigger.who === 'you' && trigger.atLeast === 1 && trigger.what === undefined
          ? 'Whenever you attack the player who has the initiative'
          : null;
      }
      // Karazikar (CR 508.1b, 508.6): "Whenever an opponent attacks another one of your opponents".
      if (trigger.attackedOtherOpponent === true) {
        return trigger.who === 'opponent' && trigger.atLeast === 1 && trigger.what === undefined
          ? 'Whenever an opponent attacks another one of your opponents'
          : null;
      }
      // Frontline Medic (CR 508.1): "Whenever this creature and at least two other creatures attack".
      if (trigger.includesSource === true) {
        const others = trigger.atLeast - 1;
        return `Whenever this creature and at least ${SMALL_COUNT_WORDS[others] ?? String(others)} other creatures attack`;
      }
      // Glimmer Lens (CR 508.1, 301.5a): "Whenever equipped creature and at least one other creature attack".
      if (trigger.includesEquipped === true) {
        const others = trigger.atLeast - 1;
        return others === 1
          ? 'Whenever equipped creature and at least one other creature attack'
          : `Whenever equipped creature and at least ${SMALL_COUNT_WORDS[others] ?? String(others)} other creatures attack`;
      }
      // Frontier Warmonger (CR 508.1b, 506.3): only the creatures attacking one of your opponents or a planeswalker they control.
      if (trigger.attackingYourOpponents === true) {
        return trigger.atLeast === 1 && trigger.what === undefined
          ? 'Whenever one or more creatures attack one of your opponents or a planeswalker they control'
          : null;
      }
      // Love on the Battlefield (CR 508.1): "Whenever you attack with exactly two creatures".
      if (trigger.exactly === true) {
        return trigger.who === 'you' && trigger.what === undefined
          ? `Whenever you attack with exactly ${SMALL_COUNT_WORDS[trigger.atLeast] ?? String(trigger.atLeast)} creatures`
          : null;
      }
      // D-187: "Whenever you attack" is one creature or more, said without the count.
      // D-218: "Whenever one or more creatures attack" (any player).
      if (trigger.who === 'any') return `Whenever one or more ${things} attack`;
      if (trigger.atLeast === 1 && trigger.what === undefined) {
        return `Whenever ${trigger.who === 'you' ? 'you attack' : 'another player attacks'}`;
      }
      const words = SMALL_COUNT_WORDS[trigger.atLeast] ?? String(trigger.atLeast);
      return `Whenever ${trigger.who === 'you' ? 'you attack' : 'another player attacks'} with ${words} or more ${things}`;
    }
    case 'combatDamageBatch': {
      // D-139 (CR 603.2c): "Whenever one or more creatures you control deal combat damage to a player".
      const core = nounCore(trigger.what, 'creature');
      if (core === null) return null;
      const things = `${core.endsWith('s') ? core : `${core}s`}${controlText(trigger.what)}${withText(trigger.what)}`;
      const words = SMALL_COUNT_WORDS[trigger.atLeast ?? 1] ?? String(trigger.atLeast);
      const whom =
        trigger.to === 'opponents'
          ? 'your opponents'
          : trigger.to === 'players'
            ? 'one or more players'
            : trigger.to === 'opponent'
              ? 'an opponent'
              : 'a player';
      return `Whenever ${words} or more ${things} deal combat damage to ${whom}`;
    }
    case 'damageBatch': {
      // CR 120.2, 603.2c: "Whenever one or more Pirates you control deal damage to a player | to your opponents".
      const core = nounCore(trigger.what, 'creature');
      if (core === null) return null;
      const things = `${core.endsWith('s') ? core : `${core}s`}${controlText(trigger.what)}${withText(trigger.what)}`;
      const words = SMALL_COUNT_WORDS[trigger.atLeast ?? 1] ?? String(trigger.atLeast);
      return `Whenever ${words} or more ${things} deal damage to ${trigger.to === 'opponents' ? 'your opponents' : 'a player'}`;
    }
    case 'tappedForMana': {
      // CR 106.12, 605.1b, 303.4: "Whenever enchanted land is tapped for mana", for whoever taps the land the Aura is attached to; any other permanent a player may tap has no words yet.
      if (trigger.by === 'tapper') {
        if (trigger.mana !== undefined) return null;
        if (trigger.what.hostOfSource !== true) {
          // "Whenever a player taps a land for mana": any player who taps the permanent, whoever controls it.
          const any = filterPhrase(trigger.what);
          return any === null ? null : `Whenever a player taps ${any} for mana`;
        }
        const { hostOfSource: _host, ...kind } = trigger.what;
        const core = nounCore(kind, 'permanent');
        return core === null ? null : `Whenever enchanted ${core} is tapped for mana`;
      }
      // D-139 (CR 605.1b): "Whenever you tap a creature for mana".
      // "a Forest", not "a Forest land": a land type names its type (CR 205.3i), as on the cards. `nounCore`
      // leaves the type noun out after a subtype for a creature only, so the land's subtype is worded as one.
      const { types, subtypes, ...rest } = trigger.what;
      const landType =
        types?.length === 1 && types[0] === 'land' && subtypes !== undefined && subtypes.length > 0
          ? filterPhrase({ ...rest, types: ['creature'], subtypes })
          : null;
      const what = landType ?? filterPhrase(trigger.what);
      if (what === null) return null;
      return `Whenever you tap ${what} for ${trigger.mana === undefined ? 'mana' : `{${trigger.mana}}`}${trigger.whileMonarch === true ? " while you're the monarch" : ''}`;
    }
    case 'tapsForMana': {
      // CR 106.12, 603.2: "Whenever fortified land is tapped for mana", for any player tapping the land this Fortification is attached to.
      if (trigger.who === 'any' && trigger.what.hostOfSource === true) {
        const { hostOfSource: _host, ...kind } = trigger.what;
        const core = nounCore(kind, 'permanent');
        return core === null ? null : `Whenever fortified ${core} is tapped for mana`;
      }
      // D-189 (CR 106.12, 603.2): "Whenever an opponent taps an artifact for mana".
      const { types, subtypes, ...rest } = trigger.what;
      const landType =
        types?.length === 1 && types[0] === 'land' && subtypes !== undefined && subtypes.length > 0
          ? filterPhrase({ ...rest, types: ['creature'], subtypes })
          : null;
      const what = landType ?? filterPhrase(trigger.what);
      if (what === null) return null;
      const who =
        trigger.who === 'you'
          ? 'you tap'
          : trigger.who === 'opponent'
            ? 'an opponent taps'
            : 'a player taps';
      return `Whenever ${who} ${what} for mana`;
    }
    case 'state':
      // D-139 (CR 603.8): the condition itself is worded by `condition-text.ts`, which this module cannot import (it imports this one).
      return 'When a condition this permanent watches for becomes true';
    case 'classLevel':
      // D-598 (CR 716.2): a Class ability triggers when its level increases to this number.
      return `When this Class becomes level ${trigger.level}`;
    case 'chapter': {
      const chapters: string[] = [];
      for (let n = trigger.from; n <= trigger.to; n += 1) chapters.push(romanNumeral(n));
      return `${chapters.length === 1 ? 'Chapter' : 'Chapters'} ${chapters.join(', ')}`;
    }
    default:
      return null;
  }
}

/** The same words with a lower-case first letter, for the middle of a sentence. */
export function triggerWordingInline(trigger: Trigger, ctx: TriggerContext): string | null {
  const text = triggerWording(trigger, ctx);
  return text === null ? null : `${text.charAt(0).toLowerCase()}${text.slice(1)}`;
}
