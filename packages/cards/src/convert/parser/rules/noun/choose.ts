/**
 * Noun rules for objects the acting player picks among without targeting (CR 701.21a, 608.2d):
 * "~" itself, and "a creature", "another permanent", "two lands" as the object of a sacrifice.
 * Neither says where to look: the verb's own rules do (a sacrifice is of permanents you control).
 */
import {
  choice,
  fail,
  literal,
  map,
  optional,
  type Parser,
  pattern,
  satisfy,
  sequence,
} from '../../combinators';
import type { IrComparison, IrFilter, IrNoun } from '../../ir/types';
import { quantity } from '../amount/index';
import { defineRule, family, node, spanned } from '../registry';
import { BRAIDS_NOUN_RULES } from './braids';
import {
  BOUNDARY,
  graveyardPhrase,
  PLURAL_TYPE_UNION,
  permanentPhrase,
  SUBTYPE_WORD,
  typeChoice,
  withColorPrefix,
  withoutZone,
} from './phrases';

type Bare = Omit<IrNoun, 'span' | 'rule'>;

function bare(det: IrNoun['det'], filter: IrFilter, extra: Partial<Bare> = {}): Bare {
  return { kind: 'noun', det, filter, upTo: false, plural: false, other: false, ...extra };
}

/** `noun.self`: "~", the permanent or card the ability is on (CR 201.5). */
export const NOUN_SELF = defineRule<IrNoun>({
  id: 'noun.self',
  family: 'noun',
  leading: ['~'],
  cites: ['CR 201.5 (Name)'],
  examples: ['~'],
  rejects: ['~ enters', '~s', 'it', 'target creature'],
  parse: node<string, IrNoun>(
    'noun.self',
    map(literal('~'), (raw) => raw),
    (raw) => bare('self', { raw }),
  ),
});

/**
 * `noun.granter`: the card's name inside a quoted ability that also says "this creature" (normalization writes it `¤`, CR 113.6, 201.5): in "Other creatures have \"Whenever this
 * creature attacks, you may have it fight Grothama, All-Devouring.\"" the creature that has the ability is "this creature" and the name is the permanent that grants it.
 */
export const NOUN_GRANTER = defineRule<IrNoun>({
  id: 'noun.granter',
  family: 'noun',
  leading: ['¤'],
  cites: ['CR 113.6 (Abilities)', 'CR 201.5 (Name)'],
  examples: ['¤'],
  rejects: ['~', '¤s', 'it', 'target creature'],
  parse: node<string, IrNoun>(
    'noun.granter',
    map(literal('¤'), (raw) => raw),
    (raw) => bare('granter', { raw }),
  ),
});

/** A permanent phrase without a zone, and not "an opponent controls": you only have your own. */
function chosenPhrase(plural: boolean): Parser<IrFilter> {
  return satisfy(
    map(withColorPrefix(permanentPhrase(plural, 'all')), withoutZone),
    (filter) => filter.controller !== 'opponent',
  );
}

const LIST_TYPE = '(?:artifacts|creatures|enchantments|lands|planeswalkers)';

/** "artifacts, enchantments, and/or tokens" (Lich-Knights' Conquest, CR 111.1): the permanents of one of the types listed, or tokens of any type. */
const TYPES_OR_TOKENS: Parser<IrFilter> = map(
  spanned(
    pattern(
      new RegExp(`(${LIST_TYPE}(?:, ${LIST_TYPE})*),? and/or tokens(?![\\p{L}\\p{N}])`, 'iu'),
    ),
  ),
  ({ value }): IrFilter => ({
    raw: value[0],
    anyOf: [
      ...(value[1] ?? '').split(/, /u).map((word) => {
        const type = word.toLowerCase().slice(0, -1);
        return { types: [type], raw: word };
      }),
      { token: true, raw: 'tokens' },
    ],
  }),
);

/**
 * `noun.a-permanent`: "a creature", "another permanent", "two lands": the acting player chooses
 * among the permanents that match (CR 608.2d), as in "sacrifice a creature" (CR 701.21). A count
 * is two or more (and may say "other": "two other creatures", D-485); "another" means any permanent but the source (CR 109.1). "Up to one" is an
 * optional resolving choice, not a target.
 */
export const NOUN_A_PERMANENT = defineRule<IrNoun>({
  id: 'noun.a-permanent',
  family: 'noun',
  // A count can be any number word or digit, so every position is tried.
  leading: [],
  cites: ['CR 701.21a (Sacrifice)', 'CR 608.2d (Resolving Spells and Abilities)'],
  examples: [
    'another permanent',
    'a creature other than ~',
    'a creature',
    'a nontoken creature',
    'an artifact',
    'a nonland permanent',
    // Fleetfoot Panther (CR 105.1): colors joined with "or" mean at least one of them.
    'a green or white creature',
    'two green or white creatures',
    'two lands',
    'a Treasure',
    'a Dragon',
    'two Clues',
    'two other creatures',
    'three other artifacts',
  ],
  rejects: [
    'target creature',
    'a creature an opponent controls',
    'all creatures',
    'a Banana',
    'two target creatures',
    'one creature',
    'a card',
    'one other creature',
    'two other',
    'two others',
    'two other creatures an opponent controls',
    'two other target creatures',
    'a green or green creature',
    'a green or white or blue creature',
    'a green or white',
  ],
  parse: node<Bare, IrNoun>(
    'noun.a-permanent',
    choice<Bare>(
      map(
        sequence(
          spanned(satisfy(quantity, (n) => n >= 2)),
          literal(' '),
          // D-485 (Priest of Forgotten Gods): "two other creatures": all but the source of the ability (CR 109.1).
          optional(
            map(literal('other '), () => true),
            false,
          ),
          chosenPhrase(true),
        ),
        ([count, , other, filter]) =>
          bare('a', filter, {
            count: { kind: 'number', value: count.value, span: count.span },
            plural: true,
            other,
          }),
      ),
      map(sequence(literal('another '), chosenPhrase(false)), ([, filter]) =>
        bare('a', filter, { other: true }),
      ),
      // Xathrid Demon (CR 109.1): "a creature other than ~" is "another creature", said after the noun.
      map(
        sequence(
          pattern(/an? /i),
          chosenPhrase(false),
          optional(
            map(literal(' other than ~'), () => true),
            false,
          ),
        ),
        ([, filter, other]) => bare('a', filter, { other }),
      ),
    ),
    (b) => b,
  ),
});

/**
 * `noun.each-of-up-to-permanents`: "each of up to two Soldiers you control" (CR 608.2d: not a target, so the controller chooses none up to that many of their own permanents as the
 * instruction resolves). The plural kind says "you control" (a choice among another player's permanents is not read), and the count is two or more.
 */
export const NOUN_EACH_OF_UP_TO_PERMANENTS = defineRule<IrNoun>({
  id: 'noun.each-of-up-to-permanents',
  family: 'noun',
  leading: ['each'],
  cites: ['CR 608.2d (Resolving Spells and Abilities)'],
  examples: [
    'each of up to two Soldiers you control',
    'each of up to three creatures you control',
    'each of up to two other creatures you control',
  ],
  rejects: [
    'each of up to two Soldiers',
    'each of up to one Soldiers you control',
    'each of up to two target creatures',
    'each of up to two creatures an opponent controls',
    'up to two Soldiers you control',
    'each of two Soldiers you control',
    'each of up to two',
  ],
  parse: node<Bare, IrNoun>(
    'noun.each-of-up-to-permanents',
    map(
      sequence(
        literal('each of up to '),
        spanned(satisfy(quantity, (n) => n >= 2)),
        literal(' '),
        optional(
          map(literal('other '), () => true),
          false,
        ),
        satisfy(chosenPhrase(true), (filter) => filter.controller === 'you'),
      ),
      ([, count, , other, filter]) =>
        bare('a', filter, {
          count: { kind: 'number', value: count.value, span: count.span },
          plural: true,
          upTo: true,
          other,
        }),
    ),
    (b) => b,
  ),
});

/** `noun.up-to-one-permanent`: one optional resolving selection, distinct from ordinary `a creature`. */
export const NOUN_UP_TO_ONE_PERMANENT = defineRule<IrNoun>({
  id: 'noun.up-to-one-permanent',
  family: 'noun',
  leading: ['up'],
  cites: ['CR 608.2d (Resolving Spells and Abilities)'],
  examples: ['up to one creature'],
  rejects: ['up to two creatures', 'up to one target creature'],
  parse: node<Bare, IrNoun>(
    'noun.up-to-one-permanent',
    map(sequence(literal('up to one '), chosenPhrase(false)), ([, filter]) =>
      bare('a', filter, { upTo: true }),
    ),
    (b) => b,
  ),
});

/** "Up to two creature cards from your graveyard": a resolving, optional choice (CR 608.2d). */
export const NOUN_UP_TO_GRAVEYARD_CARDS = defineRule<IrNoun>({
  id: 'noun.up-to-graveyard-cards',
  family: 'noun',
  leading: ['up'],
  cites: ['CR 404.1 (Graveyard)', 'CR 608.2d (Resolving Spells and Abilities)'],
  examples: ['up to two creature cards from your graveyard'],
  rejects: ['up to two target creature cards from your graveyard'],
  parse: node<Bare, IrNoun>(
    'noun.up-to-graveyard-cards',
    map(
      sequence(
        literal('up to '),
        spanned(satisfy(quantity, (n) => n >= 2)),
        literal(' '),
        graveyardPhrase(true),
      ),
      ([, count, , filter]) =>
        bare('a', filter, {
          count: { kind: 'number', value: count.value, span: count.span },
          plural: true,
          upTo: true,
        }),
    ),
    (b) => b,
  ),
});

/**
 * `noun.any-number-permanents`: "any number of other permanents", "any number of creatures you control" (CR 701.21a, 608.2d: the
 * player chooses among the permanents they control, and "any number" lets them choose none, some or all). The permanents are
 * plural, with "other" for all but the source (CR 109.1). Stage P30, D-135: the engine's `anyNumber` choice.
 */
export const NOUN_ANY_NUMBER_PERMANENTS = defineRule<IrNoun>({
  id: 'noun.any-number-permanents',
  family: 'noun',
  leading: ['any'],
  cites: [
    'CR 701.21a (Sacrifice)',
    'CR 608.2d (Resolving Spells and Abilities)',
    'CR 109.1 (Objects)',
  ],
  examples: [
    'any number of other permanents',
    'any number of permanents',
    'any number of creatures',
    'any number of other nonland permanents',
    'any number of other artifacts',
    'any number of Zombies',
    'any number of artifacts, enchantments, and/or tokens',
    'any number of creatures and/or tokens',
    // Angelic Aberration (CR 208.4b): the base power or toughness at most the number.
    'any number of creatures each with base power or toughness 1 or less',
  ],
  rejects: [
    'any number of other permanents an opponent controls',
    'any number of creatures each with base power or toughness 1 or greater',
    'any number of creatures each with base power 1 or less',
    'any number of creature',
    'any number of',
    'any number of other',
    'any number of target creatures',
    'any number of cards',
    'a number of creatures',
    'any target',
  ],
  parse: node<{ filter: IrFilter; other: boolean }, IrNoun>(
    'noun.any-number-permanents',
    map(
      sequence(
        literal('any number of '),
        optional(
          map(literal('other '), () => true),
          false,
        ),
        choice(TYPES_OR_TOKENS, chosenPhrase(true)),
      ),
      ([, other, filter]) => ({ filter, other }),
    ),
    ({ filter, other }) => bare('a', filter, { plural: true, other, anyNumber: true }),
  ),
});

/**
 * `noun.one-or-more-permanents`: "one or more Treasures", "one or more other creatures" (CR 701.21a, 608.2d: the player chooses among the
 * permanents they control, and "one or more" lets them choose some or all, not none). Stage P41, D-188: the engine's `anyNumber` choice with
 * `atLeastOne`. The permanents are plural, with "other" for all but the source (CR 109.1).
 */
export const NOUN_ONE_OR_MORE_PERMANENTS = defineRule<IrNoun>({
  id: 'noun.one-or-more-permanents',
  family: 'noun',
  leading: ['one'],
  cites: [
    'CR 701.21a (Sacrifice)',
    'CR 608.2d (Resolving Spells and Abilities)',
    'CR 109.1 (Objects)',
  ],
  examples: [
    'one or more Treasures',
    'one or more other creatures',
    'one or more artifacts',
    'one or more other nonland permanents',
    'one or more Zombies',
  ],
  rejects: [
    'one or more Treasure',
    'one or more',
    'one or more other',
    'one or more Treasures an opponent controls',
    'one or more target creatures',
    'one or more cards',
    'one Treasure',
    'any number of Treasures',
    'two or more Treasures',
  ],
  parse: node<{ filter: IrFilter; other: boolean }, IrNoun>(
    'noun.one-or-more-permanents',
    map(
      sequence(
        literal('one or more '),
        optional(
          map(literal('other '), () => true),
          false,
        ),
        chosenPhrase(true),
      ),
      ([, other, filter]) => ({ filter, other }),
    ),
    ({ filter, other }) =>
      bare('a', filter, { plural: true, other, anyNumber: true, atLeastOne: true }),
  ),
});

/**
 * `noun.a-greatest-permanent`: "a creature with the greatest power among creatures they control" (CR 701.21a, 608.2d: the player who
 * sacrifices chooses; CR 208.1 power; CR 202.3 mana value): among the permanents of that kind that the player controls, only those
 * with the greatest value of the stat, which the player chooses among when several tie. The kind is said twice and must be the same:
 * "a creature ... among creatures they control". Stage P30, D-135: the engine's `greatest` choice.
 */
export const NOUN_A_GREATEST_PERMANENT = defineRule<IrNoun>({
  id: 'noun.a-greatest-permanent',
  family: 'noun',
  leading: ['a', 'an'],
  cites: [
    'CR 701.21a (Sacrifice)',
    'CR 608.2d (Resolving Spells and Abilities)',
    'CR 208.1 (Power/Toughness)',
    'CR 202.3 (Mana Value)',
  ],
  examples: [
    'a creature with the greatest power among creatures they control',
    'a creature with the greatest toughness among creatures they control',
    'a permanent with the greatest mana value among permanents they control',
    'an artifact with the greatest mana value among artifacts they control',
    'a nonland permanent with the greatest mana value among nonland permanents they control',
    'a creature with the greatest power among creatures that player controls',
    'a creature with the least power among creatures they control',
    'a creature or planeswalker with the greatest mana value among creatures and planeswalkers they control',
    'a permanent with the least mana value among permanents they control',
    // Riveteers Charm (CR 701.21a): the controller is said once after the kind as well: "a creature or planeswalker they control with the greatest ...".
    'a creature or planeswalker they control with the greatest mana value among creatures and planeswalkers they control',
    'a creature they control with the greatest power among creatures they control',
  ],
  rejects: [
    'a creature you control with the greatest power among creatures they control',
    'a creature they control with the greatest power among creatures you control',
    'a creature with the greatest power among creatures you control',
    'a creature with the greatest power among creatures that player',
    'a creature with the greatest power among creatures that players control',
    'a creature with the greatest power among artifacts they control',
    'a creature with the greatest power among creatures',
    'a creature with the greatest power among creature they control',
    'a creature with the least loyalty among creatures they control',
    'a creature with the greatest power',
    'a creature with the greatest loyalty among creatures they control',
    'creatures with the greatest power among creatures they control',
    'a creature an opponent controls with the greatest power among creatures they control',
  ],
  parse: node<
    { filter: IrFilter; stat: 'power' | 'toughness' | 'manaValue'; least: boolean },
    IrNoun
  >(
    'noun.a-greatest-permanent',
    (ctx, pos) => {
      const head = sequence(
        pattern(/an? /i),
        satisfy(
          map(permanentPhrase(false, 'all'), withoutZone),
          (filter) => filter.controller === undefined,
        ),
        optional(choice(literal(' they control'), literal(' that player controls')), undefined),
        pattern(/ with the (greatest|least) (power|toughness|mana value) among /i),
        satisfy(
          map(choice(PLURAL_TYPE_UNION, permanentPhrase(true, 'all')), withoutZone),
          (filter) => filter.controller === undefined,
        ),
        choice(literal(' they control'), literal(' that player controls')),
      )(ctx, pos);
      if (!head.ok) return head;
      const [, once, , words, among] = head.value;
      // The same kind of permanent, once in the singular and once in the plural.
      const kind = (filter: IrFilter) => JSON.stringify({ ...filter, raw: '' });
      if (kind(once) !== kind(among)) return fail(ctx, pos);
      const word = (words[2] ?? '').toLowerCase();
      const stat = word === 'power' ? 'power' : word === 'toughness' ? 'toughness' : 'manaValue';
      const least = (words[1] ?? '').toLowerCase() === 'least';
      return { ok: true, value: { filter: once, stat, least }, pos: head.pos };
    },
    ({ filter, stat, least }) => bare('a', filter, least ? { least: stat } : { greatest: stat }),
  ),
});

/**
 * " that are one or more colors", " that are two or more colors", " that are exactly one color" (stage P31, CR 105.1, 105.2): how many
 * colors each of the permanents has, compared with a whole number (CR 105.2c: a colorless object has none).
 */
const COLOR_COUNT_SUFFIX: Parser<IrComparison> = choice(
  map(
    sequence(
      literal(' that are '),
      satisfy(quantity, (n) => n >= 1),
      pattern(/ or more colors(?![\p{L}\p{N}])/iu),
    ),
    ([, value]): IrComparison => ({ cmp: 'atLeast', value }),
  ),
  map(
    sequence(
      literal(' that are exactly '),
      satisfy(quantity, (n) => n >= 1),
      pattern(/ colors?(?![\p{L}\p{N}])/iu),
    ),
    ([, value]): IrComparison => ({ cmp: 'equal', value }),
  ),
);

/**
 * "artifacts, enchantments, and nonbasic lands" (Wave of Vitriol, CR 205.4a): a list of plural card types one of which is "nonbasic lands"; a permanent that is any of them.
 */
const NONBASIC_LAND_UNION: Parser<IrFilter> = (ctx, pos) => {
  const r = typeChoice(
    '(?:nonbasic lands|artifacts|creatures|enchantments|planeswalkers)',
    false,
    'and',
  )(ctx, pos);
  if (!r.ok) return r;
  if (r.value.length < 2 || !r.value.includes('nonbasic lands')) return fail(ctx, pos);
  return {
    ok: true,
    value: {
      zone: 'battlefield',
      raw: ctx.text.slice(pos, r.pos),
      anyOf: r.value.map((word): IrFilter => {
        if (word === 'nonbasic lands') {
          return { types: ['land'], notSupertypes: ['basic'], raw: word };
        }
        return { types: [word.slice(0, -1)], raw: word.slice(0, -1) };
      }),
    },
    pos: r.pos,
  };
};

/**
 * `noun.all-they-control`: "all permanents they control that are one or more colors", "all creatures they control", "all artifacts and
 * enchantments they control" (stage P31, D-140, CR 701.21a): every permanent of the kind that each player the sentence names controls,
 * as the object of "each player sacrifices": nobody chooses, each permanent goes with its own controller. The kind names no controller
 * of its own ("they" is the player), and a color count may follow (CR 105.2).
 */
export const NOUN_ALL_THEY_CONTROL = defineRule<IrNoun>({
  id: 'noun.all-they-control',
  family: 'noun',
  leading: ['all'],
  cites: ['CR 701.21a (Sacrifice)', 'CR 105.2 (Color)', 'CR 110.1 (Permanents)'],
  examples: [
    'all permanents they control that are one or more colors',
    'all permanents they control that are two or more colors',
    'all permanents they control that are exactly one color',
    'all creatures they control',
    'all artifacts and enchantments they control',
    'all artifacts, enchantments, and nonbasic lands they control',
  ],
  rejects: [
    'all creatures you control they control',
    'all permanents they control that are zero or more colors',
    'all permanents they control that are one or more color',
    'all creatures',
    'all permanent they control',
  ],
  parse: node<IrFilter, IrNoun>(
    'noun.all-they-control',
    (ctx, pos) => {
      const r = sequence(
        literal('all '),
        satisfy(
          choice(NONBASIC_LAND_UNION, PLURAL_TYPE_UNION, permanentPhrase(true, 'all')),
          (filter) =>
            filter.controller === undefined &&
            !(filter.notTypes?.includes('land') && filter.raw === 'nonland permanents'),
        ),
        literal(' they control'),
        optional(COLOR_COUNT_SUFFIX, undefined),
      )(ctx, pos);
      if (!r.ok) return r;
      const [, filter, , colorCount] = r.value;
      if (colorCount !== undefined && filter.colorCount !== undefined) return fail(ctx, pos);
      const raw = ctx.text.slice(pos, r.pos);
      return {
        ok: true,
        value: { ...filter, ...(colorCount === undefined ? {} : { colorCount }), raw },
        pos: r.pos,
      };
    },
    (filter) => bare('each', filter, { plural: true }),
  ),
});

/** The nonland phasing instruction binds its singular "they" to the earlier chosen player. */
export const NOUN_ALL_NONLAND_THEY_CONTROL = defineRule<IrNoun>({
  id: 'noun.all-nonland-they-control',
  family: 'noun',
  leading: ['all'],
  cites: ['CR 109.4 (Objects)', 'CR 110.1 (Permanents)', 'CR 702.26 (Phasing)'],
  examples: ['all nonland permanents they control'],
  rejects: ['all lands they control', 'all nonland permanent they control'],
  parse: (ctx, pos) => {
    const r = sequence(
      literal('all nonland permanents '),
      family<IrNoun>('noun', { only: ['noun.they'] }),
      literal(' control'),
    )(ctx, pos);
    if (!r.ok) return r;
    const [, player] = r.value;
    return {
      ok: true,
      value: {
        kind: 'noun',
        det: 'each',
        filter: {
          notTypes: ['land'],
          zone: 'battlefield',
          controller: { noun: player },
          raw: ctx.text.slice(pos, r.pos),
        },
        upTo: false,
        plural: true,
        other: false,
        span: { start: pos, end: r.pos },
        rule: 'noun.all-nonland-they-control',
      },
      pos: r.pos,
    };
  },
});

/**
 * `noun.each-permanent-they-control`: "each creature they control", "each artifact they control" (CR 109.4, 110.1, 608.2c): every permanent of the kind that the player the
 * sentence names controls ("they" is the last player the text names, as for `noun.all-nonland-they-control`; the engine's `controlledBy` of that player). Not read: "all", "other",
 * a plural, a controller said twice ("each creature you control they control").
 */
export const NOUN_EACH_PERMANENT_THEY_CONTROL = defineRule<IrNoun>({
  id: 'noun.each-permanent-they-control',
  family: 'noun',
  leading: ['each'],
  cites: [
    'CR 109.4 (Objects)',
    'CR 110.1 (Permanents)',
    'CR 608.2c (Resolving Spells and Abilities)',
  ],
  examples: ['each creature they control', 'each artifact they control'],
  rejects: [
    'each creature',
    'each creature you control',
    'each creatures they control',
    'all creatures they control',
    'each other creature they control',
    'each creature you control they control',
    'each creature that player controls',
  ],
  parse: (ctx, pos) => {
    const r = sequence(
      literal('each '),
      permanentPhrase(false, 'all'),
      literal(' '),
      family<IrNoun>('noun', { only: ['noun.they'] }),
      literal(' control'),
    )(ctx, pos);
    if (!r.ok) return r;
    const [, filter, , player] = r.value;
    if (filter.controller !== undefined) return fail(ctx, pos);
    return {
      ok: true,
      value: {
        kind: 'noun',
        det: 'each',
        filter: { ...filter, controller: { noun: player }, raw: ctx.text.slice(pos, r.pos) },
        upTo: false,
        plural: false,
        other: false,
        span: { start: pos, end: r.pos },
        rule: 'noun.each-permanent-they-control',
      },
      pos: r.pos,
    };
  },
});

/**
 * `noun.a-permanent-they-control`: "a creature they control" (Agitator Ant, CR 608.2d, 101.4): one permanent of the kind that the player asked chooses among those they control, as
 * the instruction of "each player may put ... on a creature they control" resolves. The controller is the player the sentence names ("they"; the lowering reads it only where
 * the asked player acts as "you", never for another sentence). Not read: a count, "another", "other", a controller said twice, "an opponent controls".
 */
export const NOUN_A_PERMANENT_THEY_CONTROL = defineRule<IrNoun>({
  id: 'noun.a-permanent-they-control',
  family: 'noun',
  leading: ['a', 'an'],
  cites: ['CR 608.2d (Resolving Spells and Abilities)', 'CR 101.4 (Players)'],
  examples: ['a creature they control', 'an artifact they control'],
  rejects: [
    'a creature',
    'a creature you control',
    'a creature they control they control',
    'two creatures they control',
    'another creature they control',
    'a creature an opponent controls',
    'a creature that player controls',
  ],
  parse: (ctx, pos) => {
    const r = sequence(
      pattern(/an? /iu),
      permanentPhrase(false, 'all'),
      literal(' '),
      family<IrNoun>('noun', { only: ['noun.they'] }),
      pattern(new RegExp(` control${BOUNDARY}`, 'iu')),
    )(ctx, pos);
    if (!r.ok) return r;
    const [, filter, , player] = r.value;
    if (filter.controller !== undefined) return fail(ctx, pos);
    return {
      ok: true,
      value: {
        kind: 'noun',
        det: 'a',
        filter: withoutZone({
          ...filter,
          controller: { noun: player },
          raw: ctx.text.slice(pos, r.pos),
        }),
        upTo: false,
        plural: false,
        other: false,
        span: { start: pos, end: r.pos },
        rule: 'noun.a-permanent-they-control',
      },
      pos: r.pos,
    };
  },
});

/**
 * `noun.a-token`: "a token", "another token", "two tokens": the acting player chooses among the tokens they control (CR 111.1, 701.21a), as in
 * "Sacrifice a token". A token of any kind: no type word, so `noun.a-permanent` (which wants one) does not read it.
 */
export const NOUN_A_TOKEN = defineRule<IrNoun>({
  id: 'noun.a-token',
  family: 'noun',
  leading: [],
  cites: ['CR 111.1 (Tokens)', 'CR 701.21a (Sacrifice)'],
  examples: [
    'a token',
    'another token',
    'two tokens',
    'two artifact tokens',
    'an artifact token',
    'a creature token',
    // Glass-Cast Heart (CR 111.1, 205.3m): a token of a subtype, one or a count of two or more.
    'a Blood token',
    'thirteen Blood tokens',
    'two Vampire tokens',
  ],
  rejects: [
    'a Blood tokens',
    'two artifact token',
    'two artifacts tokens',
    'two nonartifact tokens',
    'one artifact tokens',
    'one Blood token',
    'two Blood token',
    'a Bloodtoken',
    'a Blood Treasure token',
    'target Blood token',
    'target token',
    'a token an opponent controls',
    'tokens',
    'one token',
    'a tokens',
    'a nonartifact token',
    'an artifacts token',
  ],
  parse: node<Bare, IrNoun>(
    'noun.a-token',
    choice<Bare>(
      map(
        sequence(
          spanned(satisfy(quantity, (n) => n >= 2)),
          pattern(new RegExp(` tokens${BOUNDARY}`, 'iu')),
        ),
        ([count]) =>
          bare(
            'a',
            { token: true, raw: 'tokens' },
            {
              count: { kind: 'number', value: count.value, span: count.span },
              plural: true,
            },
          ),
      ),
      // Tawnos, Solemn Survivor (CR 111.1, 205.2a, 701.21a): "two artifact tokens": a count of tokens with that card type.
      map(
        sequence(
          spanned(satisfy(quantity, (n) => n >= 2)),
          pattern(new RegExp(` (artifact|creature|enchantment|land) tokens${BOUNDARY}`, 'iu')),
        ),
        ([count, m]) =>
          bare(
            'a',
            { token: true, types: [(m[1] ?? '').toLowerCase()], raw: 'tokens' },
            {
              count: { kind: 'number', value: count.value, span: count.span },
              plural: true,
            },
          ),
      ),
      map(pattern(new RegExp(`another token${BOUNDARY}`, 'iu')), () =>
        bare('a', { token: true, raw: 'token' }, { other: true }),
      ),
      // CR 111.1, 205.2a (issue 128, Sophia, Dogged Detective): "an artifact token", "a creature token": a token with that card type.
      map(
        pattern(new RegExp(`an? (artifact|creature|enchantment|land) token${BOUNDARY}`, 'iu')),
        (m) => bare('a', { token: true, types: [(m[1] ?? '').toLowerCase()], raw: 'token' }),
      ),
      map(pattern(new RegExp(`an? token${BOUNDARY}`, 'iu')), () =>
        bare('a', { token: true, raw: 'token' }),
      ),
      // Glass-Cast Heart (CR 111.1, 205.3m): "a Blood token", "thirteen Blood tokens": a token with that subtype (a capitalized word, as CR 205.3 writes subtypes).
      map(
        sequence(
          spanned(satisfy(quantity, (n) => n >= 2)),
          pattern(new RegExp(` (${SUBTYPE_WORD}) tokens${BOUNDARY}`, 'u')),
        ),
        ([count, m]) =>
          bare(
            'a',
            { token: true, subtypes: [m[1] ?? ''], raw: 'tokens' },
            {
              count: { kind: 'number', value: count.value, span: count.span },
              plural: true,
            },
          ),
      ),
      map(pattern(new RegExp(`an? (${SUBTYPE_WORD}) token${BOUNDARY}`, 'u')), (m) =>
        bare('a', { token: true, subtypes: [m[1] ?? ''], raw: 'token' }),
      ),
    ),
    (b) => b,
  ),
});

export const CHOOSE_NOUN_RULES = [
  NOUN_SELF,
  NOUN_GRANTER,
  NOUN_A_GREATEST_PERMANENT,
  // Meren deck, Braids: "a permanent of their choice that shares a card type with it", before the plain "a permanent" that would read its first words.
  ...BRAIDS_NOUN_RULES,
  // Before the plain "a creature", which would stop at "they control" (Agitator Ant).
  NOUN_A_PERMANENT_THEY_CONTROL,
  // Before the plain "an artifact", which would stop before " token" (Sophia, Dogged Detective).
  NOUN_A_TOKEN,
  NOUN_A_PERMANENT,
  NOUN_EACH_OF_UP_TO_PERMANENTS,
  NOUN_ANY_NUMBER_PERMANENTS,
  NOUN_ONE_OR_MORE_PERMANENTS,
  NOUN_ALL_NONLAND_THEY_CONTROL,
  NOUN_ALL_THEY_CONTROL,
  NOUN_EACH_PERMANENT_THEY_CONTROL,
];
