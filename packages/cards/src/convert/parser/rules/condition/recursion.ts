/**
 * Conditions of stage P30 (D-135, D-136): what the engine's recursion slice reads. "If it's a Zombie card" (an object an
 * earlier instruction moved or named, against a description of what it is) and "if the gift was promised" (CR 702.174k)
 * begin the sentence of a body or are the intervening "if" of a triggered ability; "an opponent controls four or more
 * nonbasic lands" is the test of a reduction of the cost of an ability (`restriction.cost-reduction`).
 */
import { BASIC_LAND_TYPES } from '@commander-arena/engine';
import {
  choice,
  fail,
  literal,
  many,
  map,
  optional,
  type Parser,
  pattern,
  quiet,
  satisfy,
  separatedBy1,
  sequence,
} from '../../combinators';
import type { IrCondition, IrFilter, IrNoun } from '../../ir/types';
import { quantity } from '../amount/index';
import {
  BOUNDARY,
  CARD_TYPES,
  type FilterParts,
  MODIFIER,
  NO_PARTS,
  PERMANENT_CARD_TYPES,
  permanentPhrase,
  SUBTYPE_WORD,
  toFilter,
  typeChoice,
  typeWords,
  withColorPrefix,
  withoutZone,
} from '../noun/phrases';
import { SUBTYPE_WORD_NUMBERED, subtypeOf } from '../noun/subtypes';
import { defineRule, spanned } from '../registry';

/** One or more singular subtype words in a row ("Zombie", "Elf Warrior"): the words of CR 205.3 the grammar knows. */
const SUBTYPE_RUN = separatedBy1(
  satisfy(SUBTYPE_WORD_NUMBERED, (word) => word.plural !== true),
  literal(' '),
);

const CARD_WORD = pattern(new RegExp(` card${BOUNDARY}`, 'iu'));

/** The filter of modifiers, subtypes and card types, with no zone: it says what an object is, not where it is. */
function whatItIs(
  modifiers: readonly ((p: FilterParts) => FilterParts)[],
  subtypes: readonly string[],
  types: readonly string[],
  raw: string,
): IrFilter {
  const parts = modifiers.reduce<FilterParts>((acc, m) => m(acc), { ...NO_PARTS, types });
  return withoutZone({
    ...toFilter('battlefield', parts, raw),
    ...(subtypes.length > 0 ? { subtypes: [...subtypes] } : {}),
  });
}

/**
 * What follows "it's a": a creature type with card types after it ("Zombie", "Zombie creature", "Angel card"), or modifiers and
 * card types ("creature card", "nonland card", "legendary creature"), each with " card" after it when the text says so.
 */
export const WHAT_IT_IS: Parser<IrFilter> = (ctx, pos) => {
  const named = map(
    sequence(
      SUBTYPE_RUN,
      optional(sequence(literal(' '), typeWords(CARD_TYPES, false)), null),
      optional(CARD_WORD, null),
    ),
    ([words, typed]) => ({
      modifiers: [] as ((p: FilterParts) => FilterParts)[],
      subtypes: words.map((word) => word.subtype),
      types: typed === null ? [] : typed[1],
    }),
  );
  const typed = map(
    sequence(many(MODIFIER), typeWords(CARD_TYPES, false), optional(CARD_WORD, null)),
    ([modifiers, types]) => ({ modifiers, subtypes: [] as string[], types }),
  );
  const modifiedCard = map(
    sequence(
      satisfy(many(MODIFIER), (modifiers) => modifiers.length > 0),
      pattern(new RegExp(`card${BOUNDARY}`, 'iu')),
    ),
    ([modifiers]) => ({ modifiers, subtypes: [] as string[], types: [] as string[] }),
  );
  // Lion Sash (CR 110.1, 108.1): "a permanent card" is a card of any permanent type (an artifact, creature, enchantment, land, planeswalker or battle card).
  const permanentCard = map(pattern(new RegExp(`permanent card${BOUNDARY}`, 'iu')), () => ({
    modifiers: [] as ((p: FilterParts) => FilterParts)[],
    subtypes: [] as string[],
    types: [] as string[],
    anyOf: true,
  }));
  // Cryptic Pursuit (CR 205.2a): "an instant or sorcery card" is a card of either type.
  const eitherSpell = map(
    pattern(new RegExp(`(instant or sorcery|sorcery or instant) card${BOUNDARY}`, 'iu')),
    () => ({
      modifiers: [] as ((p: FilterParts) => FilterParts)[],
      subtypes: [] as string[],
      types: [] as string[],
      spells: true,
    }),
  );
  // Splash Portal (CR 205.3, 608.2c): "a Bird, Frog, Otter, or Rat" is an object with any one of the subtypes ("A, B, or C"), each a singular subtype the grammar knows. Two types
  // ("was a Goblin or Orc") are `condition.that-was-either`.
  const subtypeChoice = satisfy(typeChoice(SUBTYPE_WORD, true, 'or'), (words) => {
    if (words.length < 3) return false;
    return words.every((word) => {
      const found = subtypeOf(word);
      return found !== undefined && found.plural !== true;
    });
  });
  const listed = subtypeChoice(ctx, pos);
  if (listed.ok) {
    return {
      ok: true,
      value: {
        raw: ctx.text.slice(pos, listed.pos),
        anyOf: listed.value.map((word): IrFilter => {
          const subtype = subtypeOf(word)?.subtype ?? word;
          return { subtypes: [subtype], raw: subtype };
        }),
      },
      pos: listed.pos,
    };
  }
  const r = choice(eitherSpell, permanentCard, named, typed, modifiedCard)(ctx, pos);
  if (!r.ok) return r;
  const { modifiers, subtypes, types } = r.value;
  const raw = ctx.text.slice(pos, r.pos);
  const filter = whatItIs(modifiers, subtypes, types, raw);
  if ('spells' in r.value) {
    return {
      ok: true,
      value: {
        ...filter,
        anyOf: ['instant', 'sorcery'].map((t): IrFilter => ({ types: [t], raw: t })),
      },
      pos: r.pos,
    };
  }
  return {
    ok: true,
    value:
      'anyOf' in r.value
        ? { ...filter, anyOf: PERMANENT_CARD_TYPES.map((t): IrFilter => ({ types: [t], raw: t })) }
        : filter,
    pos: r.pos,
  };
};

export const CONDITION_EXILED_THIS_WAY = defineRule<IrCondition>({
  id: 'condition.exiled-this-way',
  family: 'condition',
  leading: ['a', 'an', 'you'],
  cites: ['CR 608.2c (Resolving Spells and Abilities)', 'CR 400.7j (General)'],
  examples: [
    'a creature card is exiled this way',
    'an artifact card is exiled this way',
    'you exiled a land card this way',
    'you exiled a nonland card this way',
  ],
  rejects: [
    'a card is exiled this way',
    'a creature card was discarded this way',
    'a creature card is exiled',
    'a creature card is exiled this way or another way',
    'you exiled a land card',
    'you exiled a card this way',
  ],
  parse: (ctx, pos) => {
    // Bonehoard Dracosaur (CR 608.2c): "If you exiled a land card this way" asks whether any of the cards exiled is one (there can be several).
    const you = sequence(
      pattern(/you exiled a /iu),
      choice(
        map(
          pattern(/nonland card/iu),
          (): IrFilter => ({ notTypes: ['land'], raw: 'nonland card' }),
        ),
        map(pattern(/land card/iu), (): IrFilter => ({ types: ['land'], raw: 'land card' })),
      ),
      pattern(/ this way(?![\p{L}\p{N}])/iu),
    )(ctx, pos);
    if (you.ok) {
      return {
        ok: true,
        value: {
          kind: 'condition',
          test: { kind: 'exiledThisWay', filter: you.value[1], any: true },
          span: { start: pos, end: you.pos },
          rule: 'condition.exiled-this-way',
        },
        pos: you.pos,
      };
    }
    const r = sequence(
      quiet(sequence(pattern(/an? /iu), WHAT_IT_IS)),
      pattern(/ is exiled this way(?![\p{L}\p{N}])/iu),
    )(ctx, pos);
    if (!r.ok) return r;
    return {
      ok: true,
      value: {
        kind: 'condition',
        test: { kind: 'exiledThisWay', filter: r.value[0][1] },
        span: { start: pos, end: r.pos },
        rule: 'condition.exiled-this-way',
      },
      pos: r.pos,
    };
  },
});

/**
 * `condition.it-matches`: "it's a Zombie card", "it's an Angel", "it's a creature card" (CR 608.2c, 113.7a: an instruction later
 * in the text asks what an object an earlier one moved is, as it is or, once it has left, as it last was; CR 205.3 creature types,
 * 205.2 card types). "It" is an object the binding pass finds (a target of the text, `m1` and the like are refused by the lowering);
 * what it is is a filter with no zone, controller or owner. The engine's `objectMatches`, in a `conditional` effect.
 */
export const CONDITION_IT_MATCHES = defineRule<IrCondition>({
  id: 'condition.it-matches',
  family: 'condition',
  leading: ['it’s', "it's", 'it', 'she', 'he', 'that', 'equipped', 'enchanted'],
  cites: [
    'CR 608.2c (Resolving Spells and Abilities)',
    'CR 113.7a (Abilities)',
    'CR 205.3 (Subtypes)',
    'CR 301.5a (Artifacts)',
    'CR 303.4b (Enchantments)',
  ],
  examples: [
    "it's a Zombie card",
    // Blade of the Bloodchief: the permanent an Equipment or Aura is attached to.
    'equipped creature is a Vampire',
    'enchanted creature is an Angel',
    'it’s a Zombie card',
    "it's an Angel",
    "it's a Zombie creature card",
    "it's a creature card",
    "it's a nonland card",
    "it's a legendary creature",
    "it's an Elf Warrior",
    // Stage P32 (D-147): the same test said in the past, of a card an earlier instruction exiled.
    'it was a creature card',
    // Lion Sash (CR 110.1): a card of any permanent type.
    'it was a permanent card',
    "it's a permanent card",
    // Cryptic Pursuit: a card of either of two spell types.
    "it's an instant or sorcery card",
    // Princess Yue: the pronoun of a named card, in the past (a creature that died).
    'she was a nonland creature',
    'he was a legendary creature',
    'it was an Angel',
    'it was a Zombie card',
    // Stage P33 (D-150): the same test said of a noun, "that land is a Plains" (the permanent whose event triggered the ability).
    'that land is a Plains',
    'that creature is an Angel',
    'that card is a creature card',
    // Ringwraiths: only a supertype or a color, with no article and no type after it.
    'that creature is legendary',
    // Coiling Rebirth (CR 205.4): the denial of the supertype alone, the object without it.
    "that creature isn't legendary",
    'that creature is not legendary',
    // Jared Carthalion (CR 105.2b): the number of colors, said of an object an earlier instruction named.
    'that card was all colors',
    'that card was multicolored',
    // Splash Portal (CR 205.3): any one of several subtypes.
    'that creature is a Bird, Frog, Otter, or Rat',
    "it's a Bird, Frog, or Rat",
    // Glorious Gale: the spell an earlier instruction countered.
    'it was a legendary spell',
    // Karametra's Blessing: a creature with an Aura attached to it, or an enchantment creature.
    "it's an enchanted creature or enchantment creature",
    // Sigil Captain (CR 208.1): the power and toughness, with no article.
    'that creature is 1/1',
  ],
  rejects: [
    "it's a card",
    "it's a Zombie cards",
    "it's Zombie",
    "it's a Banana",
    "it's a Zombie card from your graveyard",
    "it's not a Zombie card",
    "it's tapped",
    "it's a Zombie or a Goblin",
    'that creature is a Bird, Frog or Rat',
    'that creature is a Bird, Banana, or Rat',
    'that creature is a Birds or Frogs',
    'it is a Zombie card',
    'it was Zombie',
    'it was not a creature card',
    'it was a nonland permanent card',
    'it was a permanent',
    'she is a nonland creature',
    'she was nonland creature',
    "that's a Zombie card",
    'that land is Plains',
    'that land is not a Plains',
    'that land is a Plains or a Forest',
    'that is a Plains',
    'that land card is a Plains',
    "that creature isn't a legendary",
    "that creature wasn't legendary",
    "that creature isn't legendary or snow",
    'that card was all color',
    'that card was not all colors',
    'that card was all colors or multicolored',
    'that creature is',
    'that creature is 1/1/1',
    'that creature is +1/+1',
    'that creature is 1/X',
    'it is legendary',
    'equipped creature is Vampire',
    'equipped creature is not a Vampire',
    'equipped land is a Vampire',
    'equipped creature was a Vampire',
    'it was a legendary spells',
    'it was a spell',
    "it's an enchanted creature or",
    "it's an enchanted land or enchantment creature",
  ],
  parse: (ctx, pos) => {
    // "equipped creature is a Vampire" (CR 301.5a, 303.4b): the permanent the Equipment or Aura is attached to, which the lowering reads as the engine's `attached`.
    const host = spanned(pattern(/(equipped|enchanted) creature is (?:a|an) /iu))(ctx, pos);
    if (host.ok) {
      const what = WHAT_IT_IS(ctx, host.pos);
      if (!what.ok) return what;
      const det =
        (host.value.value[1] ?? '').toLowerCase() === 'equipped' ? 'equipped' : 'enchanted';
      const attached: IrNoun = {
        kind: 'noun',
        det,
        filter: { types: ['creature'], raw: `${det} creature` },
        upTo: false,
        plural: false,
        other: false,
        span: { start: pos, end: pos + `${det} creature`.length },
        rule: 'condition.it-matches',
      };
      return {
        ok: true,
        value: {
          kind: 'condition',
          test: { kind: 'objectMatches', who: attached, filter: what.value },
          span: { start: pos, end: what.pos },
          rule: 'condition.it-matches',
        },
        pos: what.pos,
      };
    }
    const lead = spanned(
      pattern(/(it(?:['’]s| was)|(?:she|he) was|that [a-z]+ (?:is|was)) (?:a|an) /iu),
    )(ctx, pos);
    // "that creature isn't legendary" (Coiling Rebirth, CR 205.4 supertypes): the denial of the adjective alone, the object without that supertype.
    const denied = lead.ok
      ? null
      : spanned(pattern(/(that [a-z]+) (?:isn['’]t|is not) (legendary|snow)(?![\p{L}\p{N}])/iu))(
          ctx,
          pos,
        );
    if (denied !== null && denied.ok) {
      const words = denied.value.value[1] ?? '';
      const supertype = (denied.value.value[2] ?? '').toLowerCase();
      const that: IrNoun = {
        kind: 'noun',
        det: 'anaphor',
        filter: { raw: words },
        upTo: false,
        plural: false,
        other: false,
        span: { start: pos, end: pos + words.length },
        rule: 'condition.it-matches',
      };
      return {
        ok: true,
        value: {
          kind: 'condition',
          test: {
            kind: 'objectMatches',
            who: that,
            filter: { notSupertypes: [supertype], raw: ctx.text.slice(pos, denied.pos) },
          },
          span: { start: pos, end: denied.pos },
          rule: 'condition.it-matches',
        },
        pos: denied.pos,
      };
    }
    // "that creature is legendary" (Ringwraiths, CR 205.4 supertypes): the adjective alone, with no article and no type after it.
    const bare = lead.ok ? lead : spanned(pattern(/(that [a-z]+ (?:is|was)) /iu))(ctx, pos);
    if (!bare.ok) return bare;
    const what = lead.ok
      ? choice(
          // Glorious Gale (CR 205.4a, 608.2h, 113.7a): "If it was a legendary spell": the supertype of the spell the text named, as it last was on the stack.
          map(
            pattern(/(legendary) spell(?![\p{L}\p{N}])/iu),
            (m): IrFilter =>
              whatItIs(
                [(p) => ({ ...p, supertypes: [...p.supertypes, (m[1] ?? '').toLowerCase()] })],
                [],
                [],
                m[0],
              ),
          ),
          // Karametra's Blessing (CR 303.4, 205.2a, 608.2c): "If it's an enchanted creature or enchantment creature": either a creature with an Aura attached to it (the engine's
          // `enchanted`) or a creature that is also an enchantment, read as the spell resolves.
          map(
            sequence(pattern(/enchanted creature or /iu), WHAT_IT_IS),
            ([m, other]): IrFilter => ({
              raw: `${m[0]}${other.raw}`,
              anyOf: [
                whatItIs(
                  [(p) => ({ ...p, enchanted: true })],
                  [],
                  ['creature'],
                  'enchanted creature',
                ),
                other,
              ],
            }),
          ),
          WHAT_IT_IS,
        )(ctx, lead.pos)
      : choice(
          // Sigil Captain (CR 603.4, 208.1, 613.4): "if that creature is 1/1": exactly this power and toughness, as the creature is now (or last was).
          map(
            pattern(/(\d+)\/(\d+)(?![\p{L}\p{N}/+*-])/iu),
            (m): IrFilter => ({
              power: { cmp: 'equal', value: Number(m[1]) },
              toughness: { cmp: 'equal', value: Number(m[2]) },
              raw: m[0],
            }),
          ),
          map(
            pattern(/(legendary|snow)(?![\p{L}\p{N}])/iu),
            (m): IrFilter =>
              whatItIs(
                [(p) => ({ ...p, supertypes: [...p.supertypes, (m[1] ?? '').toLowerCase()] })],
                [],
                [],
                m[0],
              ),
          ),
          // Jared Carthalion (CR 105.1, 105.2b): "If that card was all colors" or "multicolored", the number of colors the object has (the engine's `colorCount`).
          map(
            pattern(/(all colors|multicolored)(?![\p{L}\p{N}])/iu),
            (m): IrFilter => ({
              colorCount:
                (m[1] ?? '').toLowerCase() === 'all colors'
                  ? { cmp: 'equal', value: 5 }
                  : { cmp: 'atLeast', value: 2 },
              raw: m[0],
            }),
          ),
        )(ctx, bare.pos);
    if (!what.ok) return what;
    // The words that name the object: "it", or "that land" (stage P33); the binding pass finds what they mean.
    const words = (bare.value.value[1] ?? 'it').replace(/ (?:is|was)$/iu, '');
    // "She was a nonland creature" (Princess Yue): the pronoun of a card the text names, said of the permanent with the ability, as "it" is.
    const pronoun = /^(?:it|she|he)(?![\p{L}\p{N}])/iu.exec(words)?.[0].toLowerCase();
    const named = pronoun === undefined ? words : pronoun;
    const it: IrNoun = {
      kind: 'noun',
      det: 'anaphor',
      filter: { raw: named },
      upTo: false,
      plural: false,
      other: false,
      span: { start: pos, end: pos + named.length },
      rule: 'condition.it-matches',
    };
    return {
      ok: true,
      value: {
        kind: 'condition',
        test: { kind: 'objectMatches', who: it, filter: what.value },
        span: { start: pos, end: what.pos },
        rule: 'condition.it-matches',
      },
      pos: what.pos,
    };
  },
});

/**
 * `condition.it-isnt-a`: "it isn't a Vehicle", "it isn't a creature" (CR 608.2c, 113.7a, 205.3, 205.2: an instruction later in the text asks what an object an earlier one named is not; Tezzeret,
 * Betrayer of Flesh: "If it isn't a Vehicle, it has base power and toughness 4/4", issue 128). One subtype or one card type, in the singular. The engine's `objectMatches` of the filter
 * that leaves out that subtype or card type, in a `conditional` effect. Not read: "it's not", "is not", several words, a modifier, "card", a plural, the past tense.
 */
export const CONDITION_IT_ISNT_A = defineRule<IrCondition>({
  id: 'condition.it-isnt-a',
  family: 'condition',
  leading: ['it'],
  cites: [
    'CR 608.2c (Resolving Spells and Abilities)',
    'CR 113.7a (Abilities)',
    'CR 205.3 (Subtypes)',
  ],
  examples: [
    "it isn't a Vehicle",
    'it isn’t a Vehicle',
    "it isn't a creature",
    "it isn't an Angel",
  ],
  rejects: [
    "it isn't Vehicle",
    "it's not a Vehicle",
    'it is not a Vehicle',
    "it isn't a Vehicle card",
    "it isn't a Vehicle or a creature",
    "it isn't a legendary creature",
    "it isn't a Vehicles",
    "it wasn't a Vehicle",
    "it isn't",
  ],
  parse: (ctx, pos) => {
    const lead = spanned(pattern(/it isn['’]t (?:a|an) /iu))(ctx, pos);
    if (!lead.ok) return lead;
    const what = WHAT_IT_IS(ctx, lead.pos);
    if (!what.ok) return what;
    const { raw: _raw, subtypes, types, ...rest } = what.value;
    void _raw;
    // One word of one kind: a subtype or a card type, nothing else said (no modifier, no zone, no controller).
    const onlySubtype = (subtypes?.length ?? 0) === 1 && (types?.length ?? 0) === 0;
    const onlyType = (types?.length ?? 0) === 1 && (subtypes?.length ?? 0) === 0;
    if (Object.keys(rest).length > 0 || (!onlySubtype && !onlyType)) return fail(ctx, pos);
    const text = ctx.text.slice(lead.pos, what.pos);
    if (/ card$/iu.test(text)) return fail(ctx, pos);
    const filter: IrFilter = onlySubtype
      ? { notSubtypes: [...(subtypes ?? [])], raw: text }
      : { notTypes: [...(types ?? [])], raw: text };
    const it: IrNoun = {
      kind: 'noun',
      det: 'anaphor',
      filter: { raw: 'it' },
      upTo: false,
      plural: false,
      other: false,
      span: { start: pos, end: pos + 'it'.length },
      rule: 'condition.it-isnt-a',
    };
    return {
      ok: true,
      value: {
        kind: 'condition',
        test: { kind: 'objectMatches', who: it, filter },
        span: { start: pos, end: what.pos },
        rule: 'condition.it-isnt-a',
      },
      pos: what.pos,
    };
  },
});

/**
 * `condition.it-is-not-a-type`: "it's not a Spirit", "it is not an Elf" (Otherworldly Escort: "When this creature dies, if it's not a Spirit, ...", CR 603.4, 603.10a, 113.7a, 205.3):
 * the denial of `condition.it-matches` for a creature type, said of the object the ability is about, as it last was (the engine's `not` of `objectMatches`, which an intervening "if" of an
 * ability about itself reads as `thisMatches`). "it isn't a ..." is `condition.it-isnt-a`. Only the present tense and only a creature type with no card type or modifier after it (a token, a color or a card type is another rule).
 */
export const CONDITION_IT_IS_NOT_A_TYPE = defineRule<IrCondition>({
  id: 'condition.it-is-not-a-type',
  family: 'condition',
  leading: ['it', 'it’s', "it's"],
  cites: [
    'CR 603.4 (Handling Triggered Abilities)',
    'CR 113.7a (Abilities)',
    'CR 205.3 (Subtypes)',
  ],
  examples: ["it's not a Spirit", 'it’s not a Spirit', 'it is not an Elf Warrior'],
  rejects: [
    "it's a Spirit",
    "it's not a token",
    "it's not a Spirits",
    "it's not a creature card",
    "it's not Spirit",
    'it was not a Spirit',
    "it's not a Spirit or a Human",
    "it's not a Spirit card",
    "it's not a Banana",
    "it isn't a Spirit",
  ],
  parse: (ctx, pos) => {
    const lead = spanned(pattern(/it(?:['’]s not| is not) an? /iu))(ctx, pos);
    if (!lead.ok) return lead;
    const what = map(
      SUBTYPE_RUN,
      (words): IrFilter =>
        whatItIs(
          [],
          words.map((word) => word.subtype),
          [],
          '',
        ),
    )(ctx, lead.pos);
    if (!what.ok) return what;
    const end = pattern(/(?![\p{L}\p{N}])(?! card)/iu)(ctx, what.pos);
    if (!end.ok) return end;
    const it: IrNoun = {
      kind: 'noun',
      det: 'anaphor',
      filter: { raw: 'it' },
      upTo: false,
      plural: false,
      other: false,
      span: { start: pos, end: pos + 2 },
      rule: 'condition.it-is-not-a-type',
    };
    const span = { start: pos, end: what.pos };
    const matches: IrCondition = {
      kind: 'condition',
      test: { kind: 'objectMatches', who: it, filter: what.value },
      span,
      rule: 'condition.it-is-not-a-type',
    };
    return {
      ok: true,
      value: {
        kind: 'condition',
        test: { kind: 'not', term: matches },
        span,
        rule: 'condition.it-is-not-a-type',
      },
      pos: what.pos,
    };
  },
});

/**
 * `condition.its-mana-value`: "its mana value was 3 or less", "its mana value is 4 or greater", "its mana value was 2" (D-298, CR 202.3, 608.2c, 113.7a: an
 * instruction later in the text asks the mana value of an object an earlier one named, as it is or, once it has left, as it last was). "It" is an object
 * the binding pass finds (a target of the text; the lowering refuses what it cannot find); the number is a digit string and the direction "or less" or "or
 * greater". The engine's `objectMatches` with a mana value comparison, in a `conditional` effect. D-403 (Danitha group 1b, Cosmic Rebirth): "it has mana value 3 or less" says
 * the same, the present of "have" for a card an earlier sentence chose (CR 202.3).
 */
export const CONDITION_ITS_MANA_VALUE = defineRule<IrCondition>({
  id: 'condition.its-mana-value',
  family: 'condition',
  leading: ['its', 'it’s', 'it'],
  cites: [
    'CR 202.3 (Mana Cost and Color)',
    'CR 608.2c (Resolving Spells and Abilities)',
    'CR 113.7a (Abilities)',
  ],
  examples: [
    'its mana value was 3 or less',
    'its mana value is 4 or greater',
    'its mana value was 0',
    // D-403: the present of "have".
    'it has mana value 3 or less',
    'it has mana value 4 or greater',
    'it has mana value 0',
  ],
  rejects: [
    'it has mana value',
    'it has mana value three or less',
    'it has mana value X or less',
    'it has a mana value of 3 or less',
    'it had mana value 3 or less',
    'it has mana value 3 or more',
    'they have mana value 3 or less',
    'its mana value was',
    'its mana value was three or less',
    'its mana value was X or less',
    'its mana value was 3 or fewer',
    'its mana value was 3 or more',
    'its mana value was 3 or less or it was a land',
    'its power was 3 or less',
    'their mana value was 3 or less',
    'its mana value 3 or less',
    'its mana value was 3 or lesser',
    'it was a land',
  ],
  parse: (ctx, pos) => {
    const r = pattern(
      /(?:its mana value (?:was|is)|it has mana value) (\d+)(?: or (less|greater))?(?![\p{L}\p{N}])/iu,
    )(ctx, pos);
    if (!r.ok) return r;
    const value = Number(r.value[1]);
    if (!Number.isSafeInteger(value)) return fail(ctx, pos);
    const cmp = (r.value[2] ?? '').toLowerCase();
    // The words that name the object: "its" (the span of the old reading) or "it" of "it has".
    const named = r.value[0].toLowerCase().startsWith('its') ? 3 : 2;
    const it: IrNoun = {
      kind: 'noun',
      det: 'anaphor',
      filter: { raw: 'it' },
      upTo: false,
      plural: false,
      other: false,
      span: { start: pos, end: pos + named },
      rule: 'condition.its-mana-value',
    };
    const filter: IrFilter = {
      manaValue: {
        cmp: cmp === 'less' ? 'atMost' : cmp === 'greater' ? 'atLeast' : 'equal',
        value,
      },
      raw: r.value[0],
    };
    return {
      ok: true,
      value: {
        kind: 'condition',
        test: { kind: 'objectMatches', who: it, filter },
        span: { start: pos, end: r.pos },
        rule: 'condition.its-mana-value',
      },
      pos: r.pos,
    };
  },
});

/**
 * `condition.gift-promised`: "the gift was promised" (CR 702.174k: a spell was cast with its gift cost paid, or the permanent came
 * from such a spell; the opponent was chosen as it was cast). The engine's `giftPromised`, which needs the keyword Gift on the face. "The gift wasn't promised" (Parting Gust) is its
 * negation.
 */
export const CONDITION_GIFT_PROMISED = defineRule<IrCondition>({
  id: 'condition.gift-promised',
  family: 'condition',
  leading: ['the'],
  cites: ['CR 702.174k (Gift)', 'CR 702.174a (Gift)', 'CR 603.4 (Handling Triggered Abilities)'],
  examples: ['the gift was promised', 'The gift was promised', "the gift wasn't promised"],
  rejects: [
    'the gift was not promised',
    'the gift is promised',
    'its gift cost was paid',
    'the gift was promised to you',
    'a gift was promised',
  ],
  parse: (ctx, pos) => {
    const r = pattern(/the gift was(n['’]t)? promised(?![\p{L}\p{N}])/iu)(ctx, pos);
    if (!r.ok) return r;
    const span = { start: pos, end: r.pos };
    const promised: IrCondition = {
      kind: 'condition',
      test: { kind: 'giftPromised' },
      span,
      rule: 'condition.gift-promised',
    };
    return {
      ok: true,
      value:
        r.value[1] === undefined
          ? promised
          : { ...promised, test: { kind: 'not', term: promised } },
      pos: r.pos,
    };
  },
});

/**
 * `condition.opponent-controls-at-least`: "an opponent controls four or more nonbasic lands" (CR 109.4: the objects a player controls;
 * CR 205.4 supertypes): some one opponent of the controller controls that many permanents that match, not the opponents together. A
 * count of two or more of a plural phrase with no controller of its own. The engine's `opponentControlsAtLeast`.
 */
export const CONDITION_OPPONENT_CONTROLS_AT_LEAST = defineRule<IrCondition>({
  id: 'condition.opponent-controls-at-least',
  family: 'condition',
  leading: ['an'],
  cites: ['CR 109.4 (Objects)', 'CR 205.4 (Supertypes)', 'CR 603.4 (Handling Triggered Abilities)'],
  examples: [
    'an opponent controls four or more nonbasic lands',
    'an opponent controls two or more creatures',
    'an opponent controls three or more artifacts',
    'an opponent controls five or more Zombies',
  ],
  rejects: [
    'an opponent controls a nonbasic land',
    'an opponent controls four nonbasic lands',
    'an opponent controls four or more other nonbasic lands',
    'an opponent controls four or fewer nonbasic lands',
    'an opponent controls four or more',
    'an opponent controls four or more lands you control',
    'an opponent controls more lands than you',
    'you control four or more nonbasic lands',
    'an opponent controls four or more nonbasic land',
  ],
  parse: (ctx, pos) => {
    // Only a count of two or more reads here: a lookahead first, so that "an opponent controls a land" (another rule's, or not read)
    // stops where it always did.
    const r = sequence(
      pattern(/(?=an opponent controls [\p{L}\p{N}]+ or more )/iu),
      literal('an opponent controls '),
      spanned(satisfy(quantity, (n) => n >= 2)),
      literal(' or more '),
      satisfy(
        map(permanentPhrase(true, 'all'), withoutZone),
        (filter) => filter.controller === undefined,
      ),
    )(ctx, pos);
    if (!r.ok) return r;
    const [, , count, , filter] = r.value;
    const span = { start: pos, end: r.pos };
    const noun: IrNoun = {
      kind: 'noun',
      det: 'a',
      filter,
      upTo: false,
      plural: true,
      other: false,
      span,
      rule: 'condition.opponent-controls-at-least',
    };
    return {
      ok: true,
      value: {
        kind: 'condition',
        test: {
          kind: 'opponentControls',
          noun,
          atLeast: { kind: 'number', value: count.value, span: count.span },
        },
        span,
        rule: 'condition.opponent-controls-at-least',
      },
      pos: r.pos,
    };
  },
});

/**
 * `condition.opponent-controls-a`: "an opponent controls a black permanent" (Black Scarab), "an opponent controls an Island" (Wu Admiral), "an opponent controls a Human" (Night
 * Revelers), "an opponent controls a planeswalker" (CR 109.4: the objects a player controls; CR 105.1 colors; CR 205.3 subtypes): some one opponent of the controller controls at
 * least one permanent that matches, which with several opponents is true when any one of them does. The singular of `condition.opponent-controls-at-least` (the engine's
 * `opponentControlsAtLeast` with a count of one). The phrase takes no controller of its own. Not read: a count ("two or more", the rule above), "another", "no", "you control" too
 * ("an opponent controls a Forest and you control a Swamp", the Legates' alternative cost), "a creature with flying not named ~" (a name test), more after the phrase.
 */
export const CONDITION_OPPONENT_CONTROLS_A = defineRule<IrCondition>({
  id: 'condition.opponent-controls-a',
  family: 'condition',
  leading: ['an'],
  cites: [
    'CR 109.4 (Objects)',
    'CR 105.1 (Colors)',
    'CR 205.3 (Subtypes)',
    'CR 603.4 (Handling Triggered Abilities)',
  ],
  examples: [
    'an opponent controls a black permanent',
    'an opponent controls an Island',
    'an opponent controls a Human',
    'an opponent controls a planeswalker',
    'an opponent controls a nonbasic land',
    'an opponent controls a creature',
    'an opponent controls a black or white permanent',
    'an opponent controls a nontoken red permanent',
  ],
  rejects: [
    'an opponent controls',
    'an opponent controls a',
    'an opponent controls another creature',
    'an opponent controls no creatures',
    'an opponent controls two creatures',
    'an opponent controls two or more creatures',
    'an opponent controls a creature you control',
    "an opponent controls a creature they don't control",
    'an opponent controls a black or black permanent',
    'an opponent controls a Forest and you control a Swamp',
    'you control a creature',
  ],
  parse: (ctx, pos) => {
    const r = sequence(
      literal('an opponent controls '),
      pattern(/an? /iu),
      choice(
        satisfy(
          map(withColorPrefix(permanentPhrase(false, 'notBasicLand')), withoutZone),
          (filter) => filter.controller === undefined,
        ),
        // Wu Admiral (CR 205.3i, 305.6): "an Island", one basic land type.
        map(
          pattern(new RegExp(`(?:${Object.keys(BASIC_LAND_TYPES).join('|')})${BOUNDARY}`, 'u')),
          ([type]) => ({
            subtypes: [type],
            raw: type,
          }),
        ),
      ),
    )(ctx, pos);
    if (!r.ok) return r;
    const [, , filter] = r.value;
    const span = { start: pos, end: r.pos };
    const id = 'condition.opponent-controls-a';
    const noun: IrNoun = {
      kind: 'noun',
      det: 'a',
      filter,
      upTo: false,
      plural: false,
      other: false,
      span,
      rule: id,
    };
    return {
      ok: true,
      value: {
        kind: 'condition',
        test: {
          kind: 'opponentControls',
          noun,
          atLeast: { kind: 'number', value: 1, span },
        },
        span,
        rule: id,
      },
      pos: r.pos,
    };
  },
});

/**
 * `condition.opponent-controls-none`: "an opponent controls no basic lands" (Hagra Mauling; CR 109.4: the objects a player controls; CR 205.4 supertypes): some one opponent of
 * the controller controls none that match, which with several opponents is true when any one of them has none. A plural phrase with no controller of its own. The engine's
 * `opponentControlsNone`.
 */
export const CONDITION_OPPONENT_CONTROLS_NONE = defineRule<IrCondition>({
  id: 'condition.opponent-controls-none',
  family: 'condition',
  leading: ['an'],
  cites: ['CR 109.4 (Objects)', 'CR 205.4 (Supertypes)', 'CR 601.2f (Casting Spells)'],
  examples: [
    'an opponent controls no basic lands',
    'an opponent controls no creatures',
    'an opponent controls no artifacts',
  ],
  rejects: [
    'an opponent controls no',
    'an opponent controls no basic land',
    'an opponent controls none',
    'an opponent controls no basic lands you control',
    'you control no basic lands',
    'an opponent controls a basic land',
  ],
  parse: (ctx, pos) => {
    const r = sequence(
      literal('an opponent controls no '),
      satisfy(
        map(permanentPhrase(true, 'all'), withoutZone),
        (filter) => filter.controller === undefined,
      ),
    )(ctx, pos);
    if (!r.ok) return r;
    const span = { start: pos, end: r.pos };
    const noun: IrNoun = {
      kind: 'noun',
      det: 'a',
      filter: r.value[1],
      upTo: false,
      plural: true,
      other: false,
      span,
      rule: 'condition.opponent-controls-none',
    };
    return {
      ok: true,
      value: {
        kind: 'condition',
        test: { kind: 'opponentControlsNone', noun },
        span,
        rule: 'condition.opponent-controls-none',
      },
      pos: r.pos,
    };
  },
});

/**
 * `condition.that-spells-stat`: "that spell's power is 4 or greater", "that spell's toughness is 2 or less" (CR 208.1, 202.3,
 * 608.2c: the power, toughness or mana value of a spell as it is on the stack, which a cast trigger reads when it resolves; a spell that is not a creature spell has
 * no power or toughness and fails the comparison). "That spell" is the spell that caused a cast trigger, which the lowering reads as the engine's `objectMatches` of
 * the `triggerSubject`. Not read: an exact value, "more" and "fewer", another possessor, "was" and the lack of a number.
 */
export const CONDITION_THAT_SPELLS_STAT = defineRule<IrCondition>({
  id: 'condition.that-spells-stat',
  family: 'condition',
  leading: ['that'],
  cites: [
    'CR 208.1 (Power/Toughness)',
    'CR 202.3 (Mana Cost and Color)',
    'CR 608.2c (Resolving Spells and Abilities)',
  ],
  examples: [
    "that spell's power is 4 or greater",
    'that spell’s power is 6 or greater',
    "that spell's toughness is 2 or less",
  ],
  rejects: [
    "that spell's power is 4",
    "that spell's power is 4 or more",
    "that spell's power is 4 or fewer",
    "that spell's power was 4 or greater",
    "that spell's power is four or greater",
    "that spell's power is X or greater",
    "that creature's power is 4 or greater",
    'that spells power is 4 or greater',
    "that spell's power is 4 or greater or less",
    "that spell's mana value is 5 or greater",
    'its power is 4 or greater',
  ],
  parse: (ctx, pos) => {
    const r = pattern(
      /that spell['’]s (power|toughness) is (\d+) or (greater|less)(?![\p{L}\p{N}])/iu,
    )(ctx, pos);
    if (!r.ok) return r;
    const value = Number(r.value[2]);
    if (!Number.isSafeInteger(value)) return fail(ctx, pos);
    const stat = (r.value[1] ?? '').toLowerCase();
    const spell: IrNoun = {
      kind: 'noun',
      det: 'anaphor',
      filter: { raw: 'that spell' },
      upTo: false,
      plural: false,
      other: false,
      span: { start: pos, end: pos + 'that spell'.length },
      rule: 'condition.that-spells-stat',
    };
    const comparison = {
      cmp: (r.value[3] ?? '').toLowerCase() === 'less' ? ('atMost' as const) : ('atLeast' as const),
      value,
    };
    const filter: IrFilter = {
      ...(stat === 'power' ? { power: comparison } : {}),
      ...(stat === 'toughness' ? { toughness: comparison } : {}),
      raw: r.value[0],
    };
    return {
      ok: true,
      value: {
        kind: 'condition',
        test: { kind: 'objectMatches', who: spell, filter },
        span: { start: pos, end: r.pos },
        rule: 'condition.that-spells-stat',
      },
      pos: r.pos,
    };
  },
});

/**
 * `condition.discarded-card-matches`: "the discarded card was a creature card", "the discarded card was a land card" (Moria Scavenger, CR 602.2b, 701.9a, 608.2h: the card that
 * the cost of the activated ability discarded, as it last was). What it is is a filter with no zone, controller or owner. The engine's `discardedAsCostMatches`, in the body of an
 * activated ability whose cost discards a card.
 */
export const CONDITION_DISCARDED_CARD_MATCHES = defineRule<IrCondition>({
  id: 'condition.discarded-card-matches',
  family: 'condition',
  leading: ['the'],
  cites: [
    'CR 602.2b (Activating Activated Abilities)',
    'CR 701.9a (Discard)',
    'CR 608.2h (Resolving Spells and Abilities)',
  ],
  examples: [
    'the discarded card was a creature card',
    'the discarded card was a land card',
    'the discarded card was a nonland card',
    'the discarded card was an Elf card',
    'the discarded card was a legendary creature card',
    // Grab the Prize: the negation.
    "the discarded card wasn't a land card",
    'the discarded card wasn’t a creature card',
  ],
  rejects: [
    'the discarded card was a card',
    'the discarded card was not a creature card',
    "the discarded card wasn't creature card",
    "the discarded card wasn't a card",
    "the discarded cards weren't creature cards",
    'the discarded card was creature card',
    'the discarded cards were creature cards',
    'the discarded card',
    'the discarded card is a creature card',
    'the card was a creature card',
    'the discarded card was a creature card and',
  ],
  parse: (ctx, pos) => {
    // Grab the Prize (CR 601.2b, 701.9a): "the discarded card wasn't a land card" is the negation of "the discarded card was a land card".
    const lead = pattern(/the discarded card (was|wasn['’]t) (?:a|an) /iu)(ctx, pos);
    if (!lead.ok) return lead;
    const negated = /^wasn/iu.test(lead.value[1] ?? '');
    const what = WHAT_IT_IS(ctx, lead.pos);
    if (!what.ok) return what;
    const span = { start: pos, end: what.pos };
    const matches: IrCondition = {
      kind: 'condition',
      test: { kind: 'discardedAsCostMatches', filter: what.value },
      span,
      rule: 'condition.discarded-card-matches',
    };
    return {
      ok: true,
      value: negated
        ? {
            kind: 'condition',
            test: { kind: 'not', term: matches },
            span,
            rule: 'condition.discarded-card-matches',
          }
        : matches,
      pos: what.pos,
    };
  },
});

/**
 * `condition.returned-land-had-nonbasic-land-type`: "that land had a nonbasic land type" (Wonderscape Sage; CR 602.2b, 118.3, 205.3i, 113.7a, 608.2h): the land the cost of the
 * activated ability returned to its owner's hand, as it last was on the battlefield. The engine's `returnedAsCostMatches` with a land filter that has `nonbasicLandType`; read as an
 * "unless" after an instruction (`TRAILING_UNLESS_CONDITIONS`). Not read: "that land was nonbasic", another noun, the plural, a named land type.
 */
export const CONDITION_RETURNED_LAND_HAD_NONBASIC_LAND_TYPE = defineRule<IrCondition>({
  id: 'condition.returned-land-had-nonbasic-land-type',
  family: 'condition',
  leading: ['that'],
  cites: [
    'CR 602.2b (Activating Activated Abilities)',
    'CR 205.3i (Subtypes)',
    'CR 113.7a (Abilities)',
  ],
  examples: ['that land had a nonbasic land type'],
  rejects: [
    'that land has a nonbasic land type',
    'that land had a basic land type',
    'that land was nonbasic',
    'that lands had a nonbasic land type',
    'that creature had a nonbasic land type',
    'that land had nonbasic land type',
    'that land had a nonbasic land types',
    'that land had a nonbasic land type and',
  ],
  parse: (ctx, pos) => {
    const r = pattern(new RegExp(`that land had a nonbasic land type${BOUNDARY}`, 'iu'))(ctx, pos);
    if (!r.ok) return r;
    return {
      ok: true,
      value: {
        kind: 'condition',
        test: {
          kind: 'returnedAsCostMatches',
          filter: withoutZone({
            ...toFilter('battlefield', { ...NO_PARTS, types: ['land'] }, 'a land'),
            nonbasicLandType: true as const,
          }),
        },
        span: { start: pos, end: r.pos },
        rule: 'condition.returned-land-had-nonbasic-land-type',
      },
      pos: r.pos,
    };
  },
});

export const RECURSION_CONDITION_RULES = [
  CONDITION_RETURNED_LAND_HAD_NONBASIC_LAND_TYPE,
  CONDITION_DISCARDED_CARD_MATCHES,
  CONDITION_EXILED_THIS_WAY,
  CONDITION_IT_MATCHES,
  CONDITION_IT_ISNT_A,
  CONDITION_IT_IS_NOT_A_TYPE,
  CONDITION_ITS_MANA_VALUE,
  CONDITION_THAT_SPELLS_STAT,
  CONDITION_GIFT_PROMISED,
  CONDITION_OPPONENT_CONTROLS_AT_LEAST,
  CONDITION_OPPONENT_CONTROLS_A,
  CONDITION_OPPONENT_CONTROLS_NONE,
];
