/**
 * Static abilities that say what a permanent, or a group of permanents, gets and has (CR 604.1,
 * 611.3, 613): "Enchanted creature gets +2/+2.", "Equipped creature has flying and trample.",
 * "Other creatures you control get +1/+1 and have vigilance." One statement is one subject and what
 * it gets or has; each thing it gets or has is one effect of the IR, and lowering makes one engine
 * ability of each. The words are the Oracle ones: a singular subject "gets" and "has", a plural one
 * "get" and "have", and the sentence ends at its period, so "until end of turn" (a duration, which a
 * static ability never has: CR 611.2a is for a resolving effect) is not read.
 */

import { BASIC_LAND_TYPES, CREATURE_TYPES, LAND_TYPES } from '@commander-arena/engine';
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
import type { IrClause, IrCost, IrNoun, IrStatic, IrStaticEffect } from '../../ir/types';
import { KEYWORD_WORD, KEYWORD_WORDS, keywordWordsOf } from '../keyword/list';
import {
  PROTECTION_CARD_TYPES,
  PROTECTION_CARD_TYPES_AND_COLORS,
  PROTECTION_COLORS,
  PROTECTION_CREATURE_TYPES,
  PROTECTION_EVERYTHING,
  PROTECTION_OUTSIDE_COMMANDER_IDENTITY,
} from '../keyword/protection';
import { SUBTYPE_WORD_NUMBERED } from '../noun/subtypes';
import { defineRule, family } from '../registry';
import { QUOTED_GROUP_STATIC } from './granted-group-static';
import { QUOTED_NO_MAX_HAND_SIZE } from './granted-no-max-hand-size';
import { QUOTED_ABILITY, QUOTED_PREVENTION } from './quoted';
import {
  AND_RESTRICTION,
  AND_THEY_RESTRICTION,
  type RestrictionSubject,
  restrictionEffects,
} from './restriction-words';
import { QUOTED_COST_INCREASE } from './skybonder';

type Effects = readonly IrStaticEffect[];

/** "+2/+2", "-1/-1", "+3/-1": a change of power and toughness (CR 613.4c), never "+X/+X". */
const PT: Parser<IrStaticEffect> = map(
  pattern(/([+-]\d+)\/([+-]\d+)(?![\p{L}\p{N}/])/u),
  // `+ 0`: "-2/-0" is a change of 0, not the negative zero `Number('-0')` gives (`toEqual` and `Object.is` tell them apart).
  (m): IrStaticEffect => ({ kind: 'pt', power: Number(m[1]) + 0, toughness: Number(m[2]) + 0 }),
);

const PERIOD = pattern(/\./);

/** "flying", "first strike and trample", ...: the keywords of a grant, one effect each. */
const KEYWORD_LIST: Parser<Effects> = map(
  KEYWORD_WORDS,
  (words): Effects => words.map((keyword): IrStaticEffect => ({ kind: 'grantKeyword', keyword })),
);

/**
 * `"{T}: Add {G}."`: a granted mana ability in quotes (stage P14, CR 605.1a, 613.1f): costs, a colon
 * and "Add ..." with its period inside the quotes. It is read as an activated ability of the IR
 * (costs and a body of one clause), which the lowering turns into the engine's mana ability, the only
 * kind a static ability can give. The same phrase rules as the ability's own text read each part.
 */
export const QUOTED_MANA: Parser<Effects> = (ctx, pos) => quotedMana(true)(ctx, pos);

/**
 * `QUOTED_MANA`, with or without the period inside the quotes: the Oracle text of Toxicrene ends the granted ability with none ("{T}: Add one mana of any color" and lose all other
 * abilities). Without it, the ability is one sentence only.
 */
export const quotedMana =
  (periodInside: boolean): Parser<Effects> =>
  (ctx, pos) => {
    const r = sequence(
      pattern(/["“]/u),
      separatedBy1(family<IrCost>('cost'), literal(', ')),
      literal(': '),
      family<readonly IrClause[]>('effect', { only: ['effect.add-mana'] }),
      periodInside ? literal('.') : optional(literal('.'), null),
      // Prismari deck, group 2 (D-658, CR 106.6, 613.1f): "Spend this mana only to cast an instant or sorcery spell." is the second sentence of the granted mana ability, which the engine's
      // `spendOnly` of the mana ability says (the lowering of a mana ability reads it as it does for the ability of a card).
      optional(
        sequence(
          literal(' '),
          family<readonly IrClause[]>('effect', {
            only: ['effect.spend-only', 'effect.spend-only-x-cost'],
          }),
          literal('.'),
        ),
        null,
      ),
      // Harold and Bob, First Numens (CR 122.1i, 605.3b): "{T}: Add three mana of any one color. You get two rad counters.": the mana ability's extra effect on you is its own sentence.
      optional(
        sequence(
          literal(' '),
          family<readonly IrClause[]>('effect', { only: ['effect.player'] }),
          literal('.'),
        ),
        null,
      ),
      pattern(/["”]/u),
    )(ctx, pos);
    if (!r.ok) return r;
    // The normalizer writes both "this land" and the card's own name as `~`, so inside the quotes `~` is the granted permanent or the card that
    // grants ("Sacrifice ~"). Stage P36 (D-178): it is read as the permanent that has the ability, and the lowering refuses a group when the
    // card names itself inside a quotation, where `~` could be the card (`LowerContext.namedInQuotes`).
    const [, costs, , clauses, , spend, also] = r.value;
    const span = { start: pos + 1, end: r.pos - 1 };
    const sentence = { kind: 'sentence' as const, clauses, span, rule: 'body.sentence' };
    const spendSentence =
      spend === null
        ? []
        : [{ kind: 'sentence' as const, clauses: spend[1], span, rule: 'body.sentence' }];
    const alsoSentence =
      also === null
        ? []
        : [{ kind: 'sentence' as const, clauses: also[1], span, rule: 'body.sentence' }];
    const ability = {
      kind: 'activated' as const,
      costs,
      body: {
        kind: 'body' as const,
        sentences: [sentence, ...spendSentence, ...alsoSentence],
        span,
        rule: 'body',
      },
      restrictions: [],
      span,
      rule: 'ability.activated',
    };
    const quoted = { kind: 'quoted' as const, ability, span, rule: 'static.quoted-ability' };
    return { ok: true, value: [{ kind: 'grantAbility', ability: quoted }], pos: r.pos };
  };

/** `"Sacrifice ~: Draw a card."`: any other granted ability in quotes, kept as its text (not read). */
const QUOTED: Parser<Effects> = map(
  pattern(/(?:"[^"]+"|“[^”]+”)/u),
  (m): Effects => [{ kind: 'grantQuoted', text: m[0].slice(1, -1) }],
);

/** "base power and toughness 5/3" (stage P31, D-140, CR 613.4b): what the subject's power and toughness are set to. */
const BASE_PT: Parser<Effects> = map(
  pattern(/base power and toughness (\d+)\/(\d+)(?![\p{L}\p{N}/])/iu),
  (m): Effects => [{ kind: 'basePt', power: Number(m[1]), toughness: Number(m[2]) }],
);

/** "base toughness 1" (CR 613.4b): the base toughness alone; the base power stays. */
const BASE_TOUGHNESS: Parser<Effects> = map(
  pattern(/base toughness (\d+)(?![\p{L}\p{N}/])/iu),
  (m): Effects => [{ kind: 'basePt', power: null, toughness: Number(m[1]) }],
);

/**
 * "base power and toughness 5/5 and vigilance", "base power and toughness 10/10, vigilance, and trample" (Timber Paladin, CR 613.4b, 613.1f): the numbers and then the keywords
 * the same statement gives, the list's own "A and B" or "A, B, and C" shape with the numbers as its first member. Fails when no keyword follows, so the plain `BASE_PT` reads it.
 */
const BASE_PT_AND_KEYWORDS: Parser<Effects> = (ctx, pos) => {
  // The numbers are the first member of the list, so the separators are checked the way the list checks them (CR 613.1f; Oracle shape "A and B", "A, B, and C").
  const pt = pattern(/base power and toughness (\d+)\/(\d+)(?![\p{L}\p{N}/])(?= and |, )/iu);
  const words = keywordWordsOf(
    choice(
      map(pt, (m) => `pt ${m[1]}/${m[2]}`),
      KEYWORD_WORD,
    ),
  )(ctx, pos);
  if (!words.ok) return words;
  const [first, ...rest] = words.value;
  const numbers = /^pt (\d+)\/(\d+)$/u.exec(first ?? '');
  if (numbers === null || rest.length === 0 || rest.some((w) => w.startsWith('pt '))) {
    return fail(ctx, pos);
  }
  return {
    ok: true,
    value: [
      { kind: 'basePt', power: Number(numbers[1]), toughness: Number(numbers[2]) },
      ...rest.map((keyword): IrStaticEffect => ({ kind: 'grantKeyword', keyword })),
    ],
    pos: words.pos,
  };
};

/**
 * "protection from red and from blue", "protection from each color that's not in your commander's color identity" (stage P70, D-259, CR 702.16, 903.4):
 * one protection a static ability gives, with the colors it names or the colors outside the commander's color identity.
 */
const PROTECTION: Parser<Effects> = choice(
  // D-652 (Flickering Ward, CR 702.16a, 607.2d): "protection from the chosen color", and the sentence that follows it on that Aura, "This effect doesn't remove ~."
  // (the Aura of the chosen color stays attached, CR 702.16d, 704.5m).
  map(
    sequence(
      pattern(/protection from the (?:last )?chosen color(?![\p{L}\p{N}])/iu),
      optional(
        choice(
          map(
            pattern(/\. This effect doesn['\u2019]t remove ~(?![\p{L}\p{N}])/iu),
            () => 'source' as const,
          ),
          // Benevolent Blessing (issue 1129, CR 702.16c, 702.16d, 613.7e): the Auras and Equipment of the controller attached when the effect began stay attached.
          map(
            pattern(
              /\. This effect doesn['\u2019]t remove Auras and Equipment you control that are already attached to it(?![\p{L}\p{N}])/iu,
            ),
            () => 'yours' as const,
          ),
        ),
        null,
      ),
    ),
    ([, tail]): Effects => [
      {
        kind: 'grantProtection',
        chosenColor: true,
        ...(tail === 'source' ? { exceptSource: true } : {}),
        ...(tail === 'yours' ? { keepsAttachedYouControl: true } : {}),
      },
    ],
  ),
  map(
    PROTECTION_OUTSIDE_COMMANDER_IDENTITY,
    (): Effects => [{ kind: 'grantProtection', commanderIdentity: true }],
  ),
  // Black Ward (CR 702.16d): "Enchanted creature has protection from black. This effect doesn't remove ~." (the Aura stays attached even when it is of that color).
  map(
    sequence(
      (ctx, pos) => PROTECTION_COLORS(ctx, pos),
      pattern(/\. This effect doesn['\u2019]t remove ~(?![\p{L}\p{N}])/iu),
    ),
    ([colors]): Effects => [{ kind: 'grantProtection', colors, colorsExceptSource: true }],
  ),
  map(
    (ctx, pos) => PROTECTION_COLORS(ctx, pos),
    (colors): Effects => [{ kind: 'grantProtection', colors }],
  ),
  // Vexilus Praetor (CR 702.16j): "protection from everything".
  map(
    (ctx, pos) => PROTECTION_EVERYTHING(ctx, pos),
    (): Effects => [{ kind: 'grantProtection', everything: true }],
  ),
  // Riders of Gavony (CR 702.16a, 205.3m, 607.2d): "protection from creatures of the chosen type", the creature type the source chose as it entered.
  map(
    pattern(/protection from creatures of the chosen type(?![\p{L}\p{N}])/iu),
    (): Effects => [{ kind: 'grantProtection', chosenCreatureType: true }],
  ),
  // Feline Sovereign (CR 702.16a, 205.3m): "protection from Dogs".
  map(
    (ctx, pos) => PROTECTION_CREATURE_TYPES(ctx, pos),
    (subtypes): Effects => [{ kind: 'grantProtection', subtypes }],
  ),
  // Pristine Angel (CR 702.16g, 702.16h): "protection from artifacts and from each color", two protections; before the card types alone, whose phrase is a prefix of it.
  map(
    (ctx, pos) => PROTECTION_CARD_TYPES_AND_COLORS(ctx, pos),
    ({ cardTypes, colors }): Effects => [
      { kind: 'grantProtection', cardTypes },
      { kind: 'grantProtection', colors },
    ],
  ),
  // D-402 (Danitha group 1b, CR 702.16a): "protection from creatures".
  map(
    (ctx, pos) => PROTECTION_CARD_TYPES(ctx, pos),
    (cardTypes): Effects => [{ kind: 'grantProtection', cardTypes }],
  ),
);

/**
 * "equip {0}", "equip {2}" (Puresteel Paladin, CR 702.6a): the Equip ability a group of Equipment has, with a cost of plain mana (generic or colored symbols, {0} included); one ability
 * only. Not read: "equip Pirate {1}", an equip cost that is not mana, {X}.
 */
const EQUIP_GRANT: Parser<Effects> = (ctx, pos) => {
  const head = pattern(/equip (?=\{)/iu)(ctx, pos);
  if (!head.ok) return head;
  const cost = family<IrCost>('cost', { only: ['cost.mana'] })(ctx, head.pos);
  if (!cost.ok) return cost;
  if (cost.value.kind !== 'mana' || cost.value.symbols.some((s) => !/^(\d+|[WUBRGC])$/u.test(s))) {
    return fail(ctx, pos);
  }
  return { ok: true, value: [{ kind: 'grantEquip', cost: cost.value }], pos: cost.pos };
};

/**
 * "crew 2" (Kotori, Pilot Prodigy, CR 702.122a): the Crew ability a group of Vehicles has, with its power as a number in digits (1 or more); one ability only. Not read: "crew {2}",
 * a number in words, "crew 0", other words after the number.
 */
const CREW_GRANT: Parser<Effects> = map(
  pattern(/crew ([1-9]\d*)(?![\p{L}\p{N}])/iu),
  (m): Effects => [{ kind: 'grantCrew', power: Number(m[1]) }],
);

/**
 * `"Ward—Pay 2 life."` and `"Ward {2}."` in quotes (Hexing Squelcher, CR 702.21a): the ward keyword a group is given, with its cost, read as `have ward {2}` is.
 */
const QUOTED_WARD: Parser<Effects> = (ctx, pos) => {
  const r = quiet(
    sequence(
      pattern(/["“]/u),
      choice(
        map(
          sequence(pattern(/ward—/iu), family<IrCost>('cost', { only: ['cost.pay-life'] })),
          ([, cost]) => cost,
        ),
        map(
          sequence(pattern(/ward /iu), family<IrCost>('cost', { only: ['cost.mana'] })),
          ([, cost]) => cost,
        ),
      ),
      optional(literal('.'), null),
      pattern(/["”]/u),
    ),
  )(ctx, pos);
  if (!r.ok) return r;
  return { ok: true, value: [{ kind: 'grantWard', cost: [r.value[1]] }], pos: r.pos };
};

/**
 * "flying, first strike, vigilance, trample, haste, and protection from black and from red" (Akroma's Memorial, CR 702.16a, 613.1f): keywords, then a protection as the last item of the
 * list, each a grant of its own.
 */
const KEYWORDS_AND_PROTECTION: Parser<Effects> = map(
  sequence(KEYWORD_LIST, pattern(/,? and (?=protection )/iu), PROTECTION),
  ([keywords, , protection]): Effects => [...keywords, ...protection],
);

/** "hexproof from monocolored" (Dragonfire Blade, CR 702.11d, 105.2a). */
const HEXPROOF_FROM_MONOCOLORED: Parser<Effects> = map(
  pattern(/hexproof from monocolored(?![\p{L}\p{N}])/iu),
  (): Effects => [{ kind: 'grantHexproofFromMonocolored' }],
);

/** What a subject has: keywords it can be granted, one ability in quotes, a protection (stage P70) or (stage P31) a base power and toughness. */
export const HAS_WHAT: Parser<Effects> = choice(
  KEYWORDS_AND_PROTECTION,
  QUOTED_WARD,
  QUOTED_MANA,
  QUOTED_ABILITY,
  QUOTED_PREVENTION,
  QUOTED_COST_INCREASE,
  QUOTED_GROUP_STATIC,
  QUOTED_NO_MAX_HAND_SIZE,
  QUOTED,
  BASE_PT_AND_KEYWORDS,
  BASE_PT,
  BASE_TOUGHNESS,
  PROTECTION,
  HEXPROOF_FROM_MONOCOLORED,
  KEYWORD_LIST,
);

/**
 * "every basic land type", "every nonbasic land type", "every land type" (CR 205.3i, 305.6): the land types the engine lists (`LAND_TYPES`), the five basic ones being `BASIC_LAND_TYPES`.
 * Dryad of the Ilysian Grove, Planar Nexus, Omo, Queen of Vesuva.
 */
export const EVERY_LAND_TYPE: Parser<readonly string[]> = map(
  pattern(/every (basic land|nonbasic land|land) type(?![\p{L}\p{N}])/u),
  (m): readonly string[] => {
    const basic = Object.keys(BASIC_LAND_TYPES);
    if (m[1] === 'basic land') return basic;
    return m[1] === 'nonbasic land'
      ? LAND_TYPES.filter((t) => !basic.includes(t))
      : [...LAND_TYPES];
  },
);

/**
 * "are Juggernauts in addition to their other creature types" (stage P31, D-140, CR 205.1b, 613.1d): one creature type of the table, in
 * the plural, that a group has as well as its own. Stage P33 (D-150): "is an Angel in addition to its other types", the singular of the
 * same, said of a permanent an Aura or an Equipment is attached to.
 */
export function areTypes(plural: boolean): Parser<Effects> {
  const typeEffect = (word: { subtype: string }): Effects => [
    { kind: 'addTypes', subtypes: [word.subtype] },
  ];
  // Tricky Terrain deck (Dryad of the Ilysian Grove, Omo, CR 205.3i, 305.6, 613.1d): "are every basic land type in addition to their other types", "is every land type in
  // addition to its other types": the land types the engine lists, added in layer 4.
  const everyLandType: Parser<Effects> = map(
    sequence(
      literal(plural ? 'are ' : 'is '),
      EVERY_LAND_TYPE,
      pattern(
        plural
          ? / in addition to their other types(?![\p{L}\p{N}])/iu
          : / in addition to its other types(?![\p{L}\p{N}])/iu,
      ),
    ),
    ([, subtypes]): Effects => [{ kind: 'addTypes', subtypes }],
  );
  // Omo, Queen of Vesuva (CR 205.3m, 702.73a, 613.1d): "is every creature type": every creature type of the rules, in layer 4 (as Changeling does, an addition and a setting give the same
  // creature types: they are all of them).
  const everyCreatureType: Parser<Effects> = map(
    pattern(
      plural
        ? /are every creature type(?![\p{L}\p{N}])/iu
        : /is every creature type(?![\p{L}\p{N}])/iu,
    ),
    (): Effects => [{ kind: 'addTypes', subtypes: [...CREATURE_TYPES] }],
  );
  if (plural) {
    return choice(
      everyLandType,
      everyCreatureType,
      map(
        sequence(
          literal('are '),
          satisfy(SUBTYPE_WORD_NUMBERED, (w) => w.plural !== false),
          pattern(/ in addition to their other (?:creature )?types(?![\p{L}\p{N}])/iu),
        ),
        ([, word]) => typeEffect(word),
      ),
      // D-541 (CR 205.1b, 305.6, 613.1d): "are Forest lands in addition to their other types": the land card type and a basic land type, added in layer 4.
      map(
        sequence(
          literal('are '),
          pattern(new RegExp(`(${Object.keys(BASIC_LAND_TYPES).join('|')}) lands`, 'u')),
          pattern(/ in addition to their other types(?![\p{L}\p{N}])/iu),
        ),
        ([, land]): Effects => [{ kind: 'addTypes', subtypes: [land[1] ?? ''], types: ['land'] }],
      ),
      // Ygra, Eater of All (CR 205.1b, 205.3g, 613.1d): "are Food artifacts in addition to their other types": the card type and an artifact type, added in layer 4.
      map(
        sequence(
          literal('are '),
          pattern(/(Food|Treasure|Clue|Blood) artifacts/u),
          pattern(/ in addition to their other types(?![\p{L}\p{N}])/iu),
        ),
        ([, subtype]): Effects => [
          { kind: 'addTypes', subtypes: [subtype[1] ?? ''], types: ['artifact'] },
        ],
      ),
      // Miracle Worker deck (Secret Arcade, CR 205.1b, 613.1d): "are enchantments in addition to their other types": a card type added in layer 4.
      map(
        sequence(
          literal('are '),
          pattern(/(artifact|enchantment)s/u),
          pattern(/ in addition to their other types(?![\p{L}\p{N}])/iu),
        ),
        ([, type]): Effects => [{ kind: 'addTypes', subtypes: [], types: [type[1] ?? ''] }],
      ),
    );
  }
  return choice(
    everyLandType,
    everyCreatureType,
    map(
      sequence(
        literal('is '),
        pattern(/an? /iu),
        satisfy(SUBTYPE_WORD_NUMBERED, (w) => w.plural !== true),
        pattern(/ in addition to its other (?:creature |land )?types(?![\p{L}\p{N}])/iu),
      ),
      ([, , word]) => typeEffect(word),
    ),
  );
}

/**
 * "gets +1/+1", "gets +1/+1 and has flying", "has flying and trample", "can't be blocked", "can't
 * be blocked and has shroud", with the verb forms of an attached permanent (singular) or a group
 * (plural), or `~` (only restrictions). Each thing the subject gets, has or can't do is one effect. A restriction and a grant
 * join with " and " in either order; the engine runs each as its own static ability.
 */
export function predicate(mode: RestrictionSubject): Parser<Effects> {
  const plural = mode === 'plural';
  const gets = plural ? 'get ' : 'gets ';
  const has = plural ? 'have ' : 'has ';
  const restriction = map(restrictionEffects(mode), (effects): Effects => [...effects]);
  // ", has flying and first strike, and is an Angel ...": the things a subject gets and has are joined by "and" or by commas.
  const andHas = map(
    sequence(pattern(new RegExp(`(?: and |, and |, )${has}`, 'i')), HAS_WHAT),
    ([, what]) => what,
  );
  const andRestriction = map(
    sequence(
      pattern(
        plural
          ? new RegExp(`${AND_RESTRICTION.source}|${AND_THEY_RESTRICTION.source}`, 'i')
          : AND_RESTRICTION,
      ),
      restriction,
    ),
    ([, what]) => what,
  );
  // "... and are Juggernauts in addition to their other creature types" (stage P31), "..., and is an Angel in addition to its other
  // types" (stage P33): said of a group (plural) or of the permanent an Aura or Equipment is attached to.
  // Hero of Bretagard (CR 205.1b, 613.1d): "As long as ~ has five or more counters on it, it has flying and is an Angel in addition to its other types": `~` itself, once a
  // condition names it (`selfGrant`), is a type in addition to its own, in layer 4.
  const andAre =
    mode === 'self'
      ? (_ctx: Parameters<Parser<Effects>>[0], pos: number) => fail(_ctx, pos)
      : quiet(
          map(sequence(pattern(/(?: and |, and |, )/iu), areTypes(plural)), ([, what]) => what),
        );
  // Possessed Aven (CR 105.3, 613.1e): "As long as ..., ~ gets +1/+1, is black, and has ...": the color the permanent itself is, which replaces the colors it has, in layer 5.
  const andIsColor =
    mode === 'selfGrant'
      ? quiet(
          map(
            pattern(
              /(?:, and |, | and )is (white|blue|black|red|green)(?![\p{L}\p{N}'’]| (?:or|and) (?:white|blue|black|red|green))/iu,
            ),
            (m): Effects => [{ kind: 'setColors', colors: [(m[1] ?? '').toLowerCase()] }],
          ),
        )
      : (_ctx: Parameters<Parser<Effects>>[0], pos: number) => fail(_ctx, pos);
  // On Serra's Wings (CR 205.4a, 613.1d): "Enchanted creature is legendary, gets +1/+1, and has flying, vigilance, and lifelink.": the supertype an Aura or Equipment gives
  // the permanent it is attached to, in addition to its own. Only that permanent: a supertype of `~` or of a group is not read.
  const legendary: Parser<Effects> = map(
    pattern(/is legendary(?![\p{L}\p{N}])/iu),
    (): Effects => [{ kind: 'addSupertypes', supertypes: ['legendary'] }],
  );
  const andLegendary =
    mode === 'attached'
      ? quiet(map(sequence(pattern(/(?: and |, and |, )/iu), legendary), ([, what]) => what))
      : (_ctx: Parameters<Parser<Effects>>[0], pos: number) => fail(_ctx, pos);
  // D-639 (CR 701.15b): "..., has deathtouch, and is goaded": the comma list of an Aura that gives keywords and goads, read as the restriction `is goaded` of issue 201.
  // Issue 77 (Koloth, Tribble Hunter, CR 701.15a, 701.15b): "All Tribbles get +1/+0 and are goaded": a group, goaded by the controller of the permanent for as long as the ability applies.
  const andGoaded =
    mode === 'attached'
      ? map(
          pattern(/(?:, and |, )is goaded(?![\p{L}\p{N}'’])/iu),
          (): Effects => [{ kind: 'restriction', restriction: 'goaded' }],
        )
      : mode === 'plural'
        ? map(
            pattern(/ and are goaded(?![\p{L}\p{N}'’])/iu),
            (): Effects => [{ kind: 'restriction', restriction: 'goaded' }],
          )
        : (_ctx: Parameters<Parser<Effects>>[0], pos: number) => fail(_ctx, pos);
  // D-641 (CR 613.1f): "has flying and "Sacrifice a creature: ~ gets +2/+1 until end of turn."": an ability in quotes after what the subject has, joined with "and" or a comma.
  const andQuoted =
    mode === 'self' || mode === 'selfGrant'
      ? (_ctx: Parameters<Parser<Effects>>[0], pos: number) => fail(_ctx, pos)
      : quiet(
          map(
            sequence(
              pattern(/(?: and |, and |, )/iu),
              choice(
                QUOTED_MANA,
                QUOTED_ABILITY,
                QUOTED_PREVENTION,
                QUOTED_COST_INCREASE,
                QUOTED_GROUP_STATIC,
                QUOTED_NO_MAX_HAND_SIZE,
                QUOTED,
              ),
            ),
            ([, what]) => what,
          ),
        );
  // CR 613.1f (Colossus Hammer): "gets +10/+10 and loses flying", "has haste and loses flying": the keywords the subject no longer has.
  const loses = plural ? 'lose ' : 'loses ';
  const loseWords = sequence(
    pattern(new RegExp(`${loses}`, 'i')),
    KEYWORD_WORDS,
    // CR 613.1f, 613.7 (Archetype of Imagination): "lose flying and can't have or gain flying": the same keyword, kept off whatever gives it later.
    optional(sequence(pattern(/ and can['’]t have or gain /iu), KEYWORD_WORDS), null),
  );
  const loseWhat: Parser<Effects> = (ctx, pos) => {
    const r = loseWords(ctx, pos);
    if (!r.ok) return r;
    const [, words, never] = r.value;
    // The prohibition names the keyword that is lost and no other: anything else is not read.
    const same =
      never !== null && words.length === 1 && never[1].length === 1 && never[1][0] === words[0];
    if (never !== null && !same) return fail(ctx, pos);
    return {
      ok: true,
      value: words.map(
        (keyword): IrStaticEffect => ({
          kind: 'loseKeyword',
          keyword,
          ...(same ? { cantHave: true as const } : {}),
        }),
      ),
      pos: r.pos,
    };
  };
  const andLoses =
    mode === 'self' || mode === 'selfGrant'
      ? (_ctx: Parameters<Parser<Effects>>[0], pos: number) => fail(_ctx, pos)
      : quiet(map(sequence(pattern(/(?: and |, and |, )/iu), loseWhat), ([, what]) => what));
  const more = map(
    many(
      choice(
        andHas,
        andRestriction,
        andAre,
        andIsColor,
        andLegendary,
        andGoaded,
        andQuoted,
        andLoses,
      ),
    ),
    (groups): Effects => groups.flat(),
  );
  const getsPt = map(
    // "gets an additional +1/+0" (Silver-Inlaid Dagger, CR 613.4c): the same change, which adds to the one another ability gives.
    sequence(pattern(new RegExp(`${gets}(?:an additional )?`, 'i')), PT, more),
    ([, pt, rest]): Effects => [pt, ...rest],
  );
  // Puresteel Paladin (CR 702.6a): a group of Equipment "have equip {0}"; Kotori (CR 702.122a): a group of Vehicles "have crew 2".
  const hasChoices = plural ? choice(EQUIP_GRANT, CREW_GRANT, HAS_WHAT) : HAS_WHAT;
  const hasWhat = map(
    sequence(pattern(new RegExp(has, 'i')), hasChoices, more),
    ([, what, rest]): Effects => [...what, ...rest],
  );
  const restricted = map(
    sequence(restriction, more),
    ([first, rest]): Effects => [...first, ...rest],
  );
  // `~` itself says only what it can't or must do; what it gets or has is not a static ability of
  // this grammar's (a keyword line says it).
  const areTypesRead = map(
    sequence(areTypes(plural), more),
    ([first, rest]): Effects => [...first, ...rest],
  );
  // Stage P33: for a permanent an Aura or Equipment is attached to the same words are tried quietly, so a line about what it "is" that
  // `static.attached-becomes` reads keeps the diagnostics it had.
  const areTypesFirst = plural ? areTypesRead : quiet(areTypesRead);
  const losesOnly = map(sequence(loseWhat, more), ([first, rest]): Effects => [...first, ...rest]);
  // "is legendary, gets +1/+1, and has ...": what the permanent is comes first and what it gets after (`getsPt` already reads "gets +1/+1 and has ...").
  const legendaryFirst: Parser<Effects> =
    mode === 'attached'
      ? map(
          sequence(
            legendary,
            choice(
              map(
                sequence(
                  pattern(/(?:, and |, | and )/iu),
                  pattern(new RegExp(gets, 'i')),
                  PT,
                  more,
                ),
                ([, , pt, rest]): Effects => [pt, ...rest],
              ),
              more,
            ),
          ),
          ([first, rest]): Effects => [...first, ...rest],
        )
      : (_ctx: Parameters<Parser<Effects>>[0], pos: number) => fail(_ctx, pos);
  const body =
    mode === 'self'
      ? restricted
      : mode === 'selfGrant'
        ? choice(getsPt, hasWhat, restricted)
        : choice(getsPt, hasWhat, legendaryFirst, areTypesFirst, losesOnly, restricted);
  return map(sequence(pattern(/ /), body), ([, effects]) => effects);
}

/** A subject and what it gets or has: one statement without its period (stage P29: a condition may follow it). */
export interface StaticUnit {
  readonly noun: IrNoun;
  readonly effects: Effects;
}

/**
 * The words of one statement before its period: a subject noun rule from `only` and the predicate of `mode`. A statement
 * that says the same thing twice ("can't be blocked and can't be blocked") is not Oracle text.
 */
export function unit(only: readonly string[], mode: RestrictionSubject): Parser<StaticUnit> {
  const subject = quiet(family<IrNoun>('noun', { only }));
  const body = sequence(subject, predicate(mode));
  return (ctx, pos) => {
    const r = body(ctx, pos);
    if (!r.ok) return r;
    const [noun, effects] = r.value;
    // CR 509.1a: "can block two additional creatures each combat" is the same effect twice, one for each additional creature.
    const keys = effects
      .filter((e) => !(e.kind === 'restriction' && e.restriction === 'canBlockAdditionalCreature'))
      .map((e) => JSON.stringify(e));
    if (keys.some((k, i) => keys.indexOf(k) !== i)) return fail(ctx, r.pos);
    return { ok: true, value: { noun, effects }, pos: r.pos };
  };
}

/** Whether the statement ends with a quoted ability, whose own period is inside the quote (Oracle text adds no second). */
export function endsInQuote(effects: Effects): boolean {
  const last = effects[effects.length - 1]?.kind;
  return last === 'grantQuoted' || last === 'grantAbility' || last === 'grantWard';
}

/**
 * One statement: a subject noun rule from `only`, the predicate, and the period. A statement
 * that ends in a quoted ability ends with the quote, whose own period is inside it (Oracle text
 * never adds a second one).
 */
export function statement(
  id: string,
  only: readonly string[],
  mode: RestrictionSubject,
): Parser<IrStatic> {
  const read = unit(only, mode);
  return (ctx, pos) => {
    const r = read(ctx, pos);
    if (!r.ok) return r;
    const { noun, effects } = r.value;
    const end = endsInQuote(effects) ? { ok: true as const, pos: r.pos } : PERIOD(ctx, r.pos);
    if (!end.ok) return end;
    return {
      ok: true,
      value: {
        kind: 'static',
        subject: noun,
        effects,
        span: { start: pos, end: end.pos },
        rule: id,
      },
      pos: end.pos,
    };
  };
}

/**
 * `static.attached`: what an Aura or Equipment gives the permanent it is attached to (CR 604.4,
 * 303.4b, 301.5a): "Enchanted creature gets +2/+2.", "Equipped creature has hexproof and haste.",
 * "Enchanted creature gets +1/+1 and has vigilance.", "Equipped creature has "{T}: Add {G}."" (a
 * granted mana ability, stage P14; any other quoted ability is read as text and dropped whole by the
 * lowering), "Equipped creature can't be blocked." and, since the Danitha deck (D-407), "Enchanted creature can't attack or block." (CR 508.1a, 509.1a: two restrictions,
 * each its own static ability). Not read: "can't attack or block alone", "gets +X/+X", "for each", "as long as", ward and landwalk. Protection from colors, or from each color outside the commander's color identity
 * (stage P70, D-259), is read after "has". "Enchanted creature is legendary" (On Serra's Wings, CR 205.4a) is the supertype it has in addition to its own, first or after what it gets.
 */
export const STATIC_ATTACHED = defineRule<IrStatic>({
  id: 'static.attached',
  family: 'static',
  leading: ['enchanted', 'equipped'],
  cites: [
    'CR 604.4 (Handling Static Abilities)',
    'CR 613.4c (Interaction of Continuous Effects)',
    'CR 613.1f (Interaction of Continuous Effects)',
  ],
  examples: [
    'Enchanted creature gets +2/+2.',
    'Equipped creature gets +1/-1.',
    'Enchanted creature gets -2/-2.',
    'Enchanted creature gets +0/+2 and has flying.',
    'Equipped creature gets +1/+1 and has first strike and trample.',
    'Equipped creature has hexproof.',
    'Equipped creature gets +2/+2 and has hexproof from monocolored.',
    'Equipped creature has flying, first strike, and vigilance.',
    'Enchanted land has hexproof.',
    'Enchanted permanent gets +1/+1.',
    'Equipped creature has "{T}: Add {G}."',
    'Enchanted land has "{T}, Pay 1 life: Draw a card."',
    // Rowan's Talent (CR 606.3, 613.1f): a loyalty ability the enchanted planeswalker has as its own.
    'Enchanted planeswalker has "[+1]: Up to one target creature gets +2/+0 and gains first strike and trample until end of turn."',
    // Harold and Bob, First Numens (CR 303.4m, 205.3i, 122.1i, 605.3b): the host named by a basic land type, and a mana ability with an effect on you of its own sentence.
    'Enchanted Forest has "{T}: Add {G}{G}."',
    'Enchanted Forest has "{T}: Add three mana of any one color. You get two rad counters."',
    "Equipped creature can't be blocked.",
    // Danitha deck (D-407, CR 508.1a, 509.1a): two restrictions at once, and one alone.
    "Enchanted creature can't attack or block.",
    "Enchanted creature can't attack.",
    "Equipped creature has flying and can't attack.",
    // Arrest (CR 602.5, 605.1a): the activated abilities of the permanent are locked too.
    "Enchanted creature can't attack or block, and its activated abilities can't be activated.",
    "Enchanted creature can't block, and its activated abilities can't be activated.",
    "Enchanted permanent doesn't untap during its controller's untap step and its activated abilities can't be activated.",
    // Stage P33 (D-150): a creature type the permanent is in addition to its own.
    'Enchanted creature is an Angel in addition to its other types.',
    // Stage P70 (D-259, CR 702.16, 903.4): protection a static ability gives.
    'Enchanted creature has protection from red.',
    // CR 702.16j: protection from each object.
    'Enchanted creature has protection from everything.',
    'Equipped creature gets +1/+1 and has protection from black and from green.',
    "Equipped creature gets +3/+3 and has protection from each color that's not in your commander's color identity.",
    'Enchanted creature gets +4/+4, has flying and first strike, and is an Angel in addition to its other types.',
    'Enchanted creature gets +2/+2, has flying, and is a Zombie in addition to its other types.',
    // Colossus Hammer (CR 613.1f): a keyword the permanent loses.
    'Equipped creature gets +10/+10 and loses flying.',
    'Enchanted creature loses flying.',
    'Enchanted creature gets +1/+1 and loses flying.',
    'Equipped creature has haste and loses flying and trample.',
    // Issue 89 (D-639, CR 701.15b): the creature is goaded by the controller of the Aura.
    'Enchanted creature gets +1/+1 and is goaded.',
    'Enchanted creature has indestructible and is goaded.',
    'Enchanted creature gets +1/+1, has deathtouch, and is goaded.',
    // CR 509.1c (Predatory Impetus): the defending player must block the creature if able.
    'Enchanted creature must be blocked if able.',
    'Enchanted creature gets +3/+3, must be blocked if able, and is goaded.',
    'Enchanted creature has trample and must be blocked if able.',
    // Issue 89 (D-638, CR 702.21a): ward a static ability gives, with a mana cost.
    'Enchanted creature has ward {2}.',
    'Enchanted creature gets +1/+0 and has lifelink and ward {2}.',
    // CR 508.1a, 506.3 (Vow of Duty): the creature may not attack the Aura's controller or the planeswalkers they control.
    "Enchanted creature can't attack you or planeswalkers you control.",
    "Enchanted creature gets +2/+2, has vigilance, and can't attack you or planeswalkers you control.",
    // Iona's Blessing (CR 509.1a): what the creature can block, last in the list.
    'Enchanted creature gets +2/+2, has vigilance, and can block an additional creature each combat.',
    'Enchanted creature has reach and can block an additional creature each combat.',
    // Dancer's Chakrams (CR 604.1, 613.1f): a static ability the creature is given, that gives "+N/+N" and a keyword to a group.
    'Equipped creature has "Other commanders you control get +2/+2 and have lifelink."',
    'Equipped creature gets +2/+2, has lifelink and "Other commanders you control get +2/+2 and have lifelink," and is a Performer in addition to its other types.',
    // On Serra's Wings (CR 205.4a, 613.1d): a supertype the permanent has in addition to its own, first, last or alone.
    'Enchanted creature is legendary, gets +1/+1, and has flying, vigilance, and lifelink.',
    'Enchanted creature is legendary and has flying.',
    'Equipped creature gets +1/+1 and is legendary.',
    'Equipped creature is legendary.',
  ],
  rejects: [
    'Enchanted creature gets +2/+2',
    'Enchanted creature get +2/+2.',
    'Enchanted creature gets +2/+2 until end of turn.',
    'Enchanted creature gets +X/+X.',
    'Enchanted creature gets +1/+1 for each creature you control.',
    'Enchanted creature has flash.',
    'Enchanted creature must be blocked.',
    'Enchanted creature gets +3/+3, must be blocked if able, and is goaded twice.',
    'Enchanted creature has ward.',
    'Enchanted creature has ward 2.',
    // Stage P70 (D-259): protection from a quality that is not a color, a list that is not Oracle's, and the identity wording changed.
    'Enchanted creature has protection from each colors.',
    'Enchanted creature has protection from red and blue.',
    'Enchanted creature has protection from red and from red.',
    'Enchanted creature has protection from red',
    "Equipped creature has protection from each color that's not in their commander's color identity.",
    "Equipped creature has protection from each color that's in your commander's color identity.",
    'Enchanted creature has flying and flying.',
    'Enchanted creature is an Angel.',
    'Enchanted creature is Angel in addition to its other types.',
    'Enchanted creature is an Angels in addition to its other types.',
    'Enchanted creature is an Angel in addition to its other types and gets +1/+1.',
    'Enchanted creature has flying, first strike and vigilance.',
    "Enchanted creature can't attack or block alone.",
    "Enchanted creature can't attack or block, and its activated abilities can't be activated unless they're loyalty abilities.",
    "Enchanted creature can't attack you or planeswalkers.",
    "Enchanted creature gets +2/+2, has vigilance, and can't attack your opponents.",
    'Enchanted creature gets +2/+2, has vigilance, and can block an additional creature.',
    'Enchanted creature loses flying and flying.',
    'Enchanted creature loses.',
    "Enchanted creature can attack as though it didn't have defender.",
    'Equipped land has hexproof.',
    'Equipped creature has "{T}: Add {G}.".',
    'Equipped creature has "{T}: Add {G}." and flying.',
    'Creatures you control get +1/+1.',
    'Enchanted creature is legendary, gets +1/+1, and has flying, vigilance, and lifelink',
    'Enchanted creature is legendary and legendary.',
    'Enchanted creature is legendary in addition to its other types.',
    'Enchanted creature are legendary.',
    'Creatures you control are legendary.',
  ],
  parse: statement('static.attached', ['noun.attached-permanent'], 'attached'),
});

/**
 * `static.permanents`: what a group of permanents gets and has while the source is on the
 * battlefield (CR 611.3a): "Creatures you control get +1/+1.", "Other creatures you control have
 * vigilance.", "Creatures your opponents control get -1/-1.", "Other Elves you control get +1/+1."
 * The group is `noun.plain-permanents`, `noun.other-permanents`, `noun.other-subtype-permanents` or,
 * for every permanent of a kind whoever controls it (stage P15), `noun.all-permanents`: "All creatures
 * have haste.", "All Slivers have flying.".
 */
/**
 * Elminster deck (issue 870, Tomik, Orzhov Lawmage): `Planeswalkers you control have "No more than one creature can attack ~ each combat."` is read by `static.combat-creature-limit-planeswalkers`;
 * this rule would take it as a grant of quoted text it cannot run, so it leaves that wording alone.
 */
function refusingQuotedLimit(inner: Parser<IrStatic>): Parser<IrStatic> {
  return (ctx, pos) =>
    /^planeswalkers you control have ["“]no more than/iu.test(ctx.text.slice(pos))
      ? fail(ctx, pos)
      : inner(ctx, pos);
}

export const STATIC_PERMANENTS = defineRule<IrStatic>({
  id: 'static.permanents',
  family: 'static',
  leading: [],
  cites: [
    'CR 611.3a (Continuous Effects)',
    'CR 613.4c (Interaction of Continuous Effects)',
    'CR 613.1f (Interaction of Continuous Effects)',
  ],
  examples: [
    'Creatures you control get +1/+1.',
    // Maha (CR 613.4b): the base toughness alone.
    'Creatures your opponents control have base toughness 1.',
    'Other creatures you control get +1/+1.',
    'Creatures you control have vigilance.',
    // Archetype of Imagination (CR 613.1f, 613.7): lose a keyword and can't have or gain it.
    "Creatures your opponents control lose flying and can't have or gain flying.",
    // Issue 77 (Koloth, Tribble Hunter, CR 701.15a): a group that gets a change and is goaded.
    'All Tribbles get +1/+0 and are goaded.',
    'Creatures you control lose flying.',
    'Other creatures you control get +1/+1 and have flying.',
    'Other Elves you control get +1/+1.',
    // Feline Sovereign (CR 702.16a, 205.3m): protection from a creature type.
    'Other Cats you control get +1/+1 and have protection from Dogs.',
    'Other Cats you control have protection from Dogs and from Wolves.',
    // Riders of Gavony (CR 702.16a, 607.2d): the creature type the permanent chose.
    'Human creatures you control have protection from creatures of the chosen type.',
    'Other Wolves and Werewolves you control have trample.',
    'Creatures your opponents control get -1/-1.',
    'Legendary creatures you control get +1/+1.',
    'Elves you control get +1/+1.',
    'Plant creatures you control have haste.',
    'All creatures have haste.',
    'All Slivers have flying.',
    // Criminal Past (CR 604.1, 613.1f, 611.3a): a group is given a counted +X/+0 of its own.
    'Commander creatures you own have menace and "~ gets +X/+0, where X is the number of creature cards in your graveyard."',
    'Lands you control have "{T}: Add {G}."',
    // Hexing Squelcher (CR 702.21a, 613.1f): the ward keyword in quotes, with its cost.
    'Other creatures you control have "Ward—Pay 2 life."',
    'Other creatures you control have "Ward {2}."',
    // Nexos (CR 106.6, 107.3, 613.1f): the granted mana can be spent only on costs with {X}.
    'Basic lands you control have "{T}: Add {C}{C}. Spend this mana only on costs that contain {X}."',
    // Desert Bloom deck, group G5 (Dune Chanter, CR 613.1d): the cards you own outside the battlefield too.
    "Lands you control and land cards you own that aren't on the battlefield are Deserts in addition to their other types.",
    // Miracle Worker deck (Secret Arcade, CR 613.1d, 205.1b): the permanent spells you control too.
    'Nonland permanents you control and permanent spells you control are enchantments in addition to their other types.',
    'Other creatures you control have base power and toughness 5/3 and are Juggernauts in addition to their other creature types.',
    "Juggernauts you control can't be blocked by Walls.",
    // Issue 133 (Shifting Sliver, CR 509.1b): the blockers are the creatures that are not of the type.
    "Slivers can't be blocked except by Slivers.",
    // Silhana Ledgewalker (CR 509.1b, 702.9b): the blockers are the creatures that do not have flying.
    "Slivers can't be blocked except by creatures with flying.",
    // Midnight Pathlighter (CR 509.1b, 205.4d): the blockers are the creatures that are not legendary.
    "Creatures you control can't be blocked except by legendary creatures.",
    'Creatures you control are Zombies in addition to their other creature types.',
    "Creatures you control but don't own are Mercenaries in addition to their other types.",
    'Nontoken creatures you control are Forest lands in addition to their other types.',
    // Ygra, Eater of All: an artifact type and an ability given to every other creature.
    'Other creatures are Food artifacts in addition to their other types and have "{2}, {T}, Sacrifice ~: You gain 3 life."',
    'Commanders you control have hexproof.',
    // CR 702.101b (Extort): a keyword whose instances each trigger, given to a group.
    'Other creatures you control have extort.',
    // Issue 114 (Cayth, Famed Mechanist, CR 702.123a): a keyword with a number, given to a group.
    'Other nontoken creatures you control have fabricate 1.',
    'Other commanders you control get +2/+2 and have lifelink.',
    'Creature tokens you control have haste.',
    'Zombie tokens you control have hexproof and menace.',
    'Zombie tokens you control get +1/+1.',
    'Creatures you control that are Zombies and/or tokens get +1/+1 and have flying.',
    // Long-Lost Lances (CR 301.5, 611.3a): the creatures of the group that have an Equipment attached.
    'Creatures you control that are equipped have first strike and vigilance.',
    // CR 609.4, 702.3b (Felothar the Steadfast): a permission of the group.
    "Creatures you control can attack as though they didn't have defender.",
    "Creatures you control with defender can attack as though they didn't have defender.",
    'Creatures you control assign combat damage equal to their toughness rather than their power.',
    // Tetsuko Umezawa, Fugitive (CR 509.1b, 208.1): a group named by its power or its toughness, a restriction read after the layers.
    "Creatures you control with power or toughness 1 or less can't be blocked.",
    // Rite of the Raging Storm (CR 508.1a, 201.2): the creatures with a name.
    "Creatures named Lightning Rager can't attack you or planeswalkers you control.",
    // Exquisite Invention deck (Varchild, Betrayer of Kjeldor, CR 508.1a, 509.1a): two restrictions of a group, the second said with "they".
    "Survivors your opponents control can't block, and they can't attack you or planeswalkers you control.",
    // Ruxa, Patient Professor (CR 113.12, 613.8): the creatures with no rules text at all.
    'Creatures you control with no abilities get +1/+1.',
    // Tricky Terrain deck (Dryad of the Ilysian Grove, CR 205.3i, 305.6, 613.1d): every basic land type added to a group of lands.
    'Lands you control are every basic land type in addition to their other types.',
    // Blast-Furnace Hellkite (CR 508.1b, 506.3, 702.4b): the attackers of an opponent as a player, whoever controls them.
    'Creatures attacking your opponents have double strike.',
  ],
  rejects: [
    'Creatures attacking your opponents and/or planeswalkers they control have double strike.',
    'Lands you control are every basic land type.',
    'Lands you control are every basic land types in addition to their other types.',
    'Lands you control are every basic land type in addition to its other types.',
    'Lands you control are every basic land type in addition to their other types',
    'Lands you control is every basic land type in addition to their other types.',
    "Creatures you control with power or toughness 1 or less can't be blocked",
    "Creatures you control with power or toughness or less can't be blocked.",
    "Creatures you control can attack as though it didn't have defender.",
    "Creatures you control can attack as though they didn't have flying.",
    'Creatures you control assigns combat damage equal to their toughness rather than their power.',
    'Creatures you control assign combat damage equal to their power rather than their toughness.',
    "Slivers can't be blocked except by Slivers you control.",
    "Creatures you control can't be blocked except by legendary Slivers.",
    'Zombie tokens you control have flash.',
    'Other Cats you control have protection from Dog.',
    'Other Cats you control have protection from Dogs and from Dogs.',
    'Other Cats you control have protection from Banana.',
    'Other Cats you control have protection from Dogs and Wolves.',
    'Human creatures you control have protection from creatures of the chosen type',
    'Human creatures you control have protection from creatures of the chosen types.',
    'Human creatures you control have protection from the chosen type.',
    'Other nontoken creatures you control have fabricate 0.',
    'Other nontoken creatures you control have fabricate X.',
    'Zombie token you control has haste.',
    'Treasure tokens you control have haste.',
    'Creatures you control gets +1/+1.',
    'Creatures you control get +1/+1',
    'Creatures you control get +1/+1 until end of turn.',
    'Creatures you control have flash.',
    'All creature have haste.',
    'Creatures you control have flying and flying.',
    "Creatures your opponents control lose flying and can't have or gain trample.",
    "Creatures your opponents control lose flying and can't have or gain flying and trample.",
    "Creatures your opponents control lose flying and can't have flying.",
    "Creatures your opponents control lose flying and can't have or gain flying",
    'Creature tokens you control have flash.',
    'Other creature you control gets +1/+1.',
    'Elf you control gets +1/+1.',
    'Enchanted creature gets +1/+1.',
    'Creatures you control get +1/+1 and have trample until end of turn.',
    'Creatures you control are Zombie in addition to their other creature types.',
    'Creatures you control are Zombies.',
    'Nontoken creatures you control are Forest lands.',
    'Nontoken creatures you control are Forest lands in addition to their other creature types.',
    'Nontoken creatures you control are forest lands in addition to their other types.',
    'Nontoken creatures you control are Desert lands in addition to their other types.',
    'Nontoken creatures you control are Forest land in addition to their other types.',
    'Creatures you control that are Zombies or tokens get +1/+1.',
    "Lands you control and land cards you own that aren't on the battlefield are Deserts.",
    'Nonland permanents you control and permanent spells you control are enchantments.',
    'Creatures you control with no abilities get +1/+1',
    'Creatures you control with no ability get +1/+1.',
    'Creatures you control with no abilities and no counters get +1/+1.',
  ],
  parse: refusingQuotedLimit(
    statement(
      'static.permanents',
      [
        // Blame Game deck (Rite of the Raging Storm): before `noun.plain-permanents`, which would stop after "creatures".
        'noun.creatures-named',
        // Archangel of Strife: "creatures controlled by players who chose war", before `noun.plain-permanents`, which would stop after "creatures".
        'noun.creatures-of-players-who-chose',
        // Desert Bloom deck, group G5 (Dune Chanter): before `noun.plain-permanents`, which would stop after "lands you control".
        'noun.permanents-and-cards-off-battlefield',
        // Mishra's Burnished Banner deck, group D (Blast-Furnace Hellkite): before `noun.plain-permanents`, which would stop after "creatures".
        'noun.attacking-opponent-players',
        // Triarch Stalker: "creatures attacking the last chosen player", before `noun.plain-permanents`, which would stop after "creatures".
        'noun.attacking-chosen-player',
        // Miracle Worker deck (Secret Arcade): before `noun.plain-permanents`, which would stop after "nonland permanents you control".
        'noun.nonland-permanents-and-permanent-spells',
        // Long-Lost Lances: before `noun.plain-permanents`, which would stop after "creatures you control".
        'noun.creatures-that-are-equipped',
        // Deathleaper, Terror Weapon: "Creatures you control that entered this turn have double strike."
        'noun.permanents-entered-this-turn',
        'noun.plain-permanents',
        // Issue 345 (Tavern Brawler): "Commander creatures you own have ...".
        'noun.commander-creatures-you-own',
        'noun.other-permanents',
        'noun.other-subtype-permanents',
        'noun.subtype-union',
        // Issue 345 (Hound Tamer // Untamed Pup): "Other Wolves and Werewolves you control have trample."
        'noun.other-subtype-pair',
        // D-468 (Gisa deck, group 2): "Skeletons and Zombies you control get +1/+1 and have menace."
        'noun.subtype-pair',
        // Issue 104 (Eternal Might deck): "Creatures you control that are Zombies and/or tokens get +1/+1 and have flying."
        'noun.creatures-subtype-and-or-tokens',
        'noun.all-permanents',
        // Quandrix Unlimited deck, group G: "Commanders you control have hexproof."
        'noun.commanders-you-control',
        // Stage P64 (D-217): "Creature tokens you control have haste."
        'noun.token-permanents',
        // D-369: "Zombie tokens you control have hexproof and menace."
        'noun.subtype-token-permanents',
        // Dancer's Chakrams (CR 903.3): "Other commanders you control get +2/+2 and have lifelink." (the ability that card gives, read as its own).
        'noun.other-commanders-you-control',
        // Laughing Jasper Flint (issue 685): "Creatures you control but don't own are Mercenaries in addition to their other types."
        'noun.creatures-you-control-but-dont-own',
      ],
      'plural',
    ),
  ),
});

/**
 * `static.each`: what each permanent of a kind has or can't do, in the singular of "each" (stage P29, D-133, CR 611.3a, 509.1b):
 * "Each creature you control with power 4 or greater can't be blocked by more than one creature.", "Each creature you
 * control gets +1/+1." The set is whatever matches at any moment, as for a group in the plural (`static.permanents`).
 */
export const STATIC_EACH = defineRule<IrStatic>({
  id: 'static.each',
  family: 'static',
  leading: ['each'],
  cites: [
    'CR 611.3a (Continuous Effects)',
    'CR 509.1b (Declare Blockers Step)',
    'CR 613.4c (Interaction of Continuous Effects)',
  ],
  examples: [
    "Each creature you control with power 4 or greater can't be blocked by more than one creature.",
    "Each creature you control can't be blocked by more than one creature.",
    'Each creature you control gets +1/+1.',
    'Each Zombie you control has deathtouch.',
    'Each creature you control gets +1/+1 and has trample.',
    "Each other creature you control that's a Skeleton or Pirate gets +1/+1.",
    // Brenard, Ginger Sculptor (CR 205.3g, 205.3m): an artifact type and a creature type.
    "Each creature you control that's a Food or a Golem gets +2/+2 and has trample.",
    "Each creature you control but don't own gets +2/+2, has menace and deathtouch, and is a Pirate in addition to its other types.",
    // CR 510.1a, 609.4 (Felothar the Steadfast, Assault Formation): what each creature assigns.
    'Each creature you control assigns combat damage equal to its toughness rather than its power.',
    "Each creature you control can attack as though it didn't have defender.",
    // Issue 1126 (Arcades, the Strategist; Ghalta the Immovable; CR 510.1a, 609.4, 208.1): the two rule changes together, and the creatures whose toughness is more than their power.
    "Each creature you control with defender assigns combat damage equal to its toughness rather than its power and can attack as though it didn't have defender.",
    'Each creature you control with toughness greater than its power assigns combat damage equal to its toughness rather than its power.',
    // CR 509.1a (Brave the Sands): what each creature may block; each additional creature is one more block.
    'Each creature you control can block an additional creature each combat.',
    'Each creature you control can block two additional creatures each combat.',
    'Each creature you control can block any number of creatures.',
    // Issue 110 (Brightcap Badger, CR 613.1f, 605.1a): two kinds of permanent under one "each".
    'Each Fungus and Saproling you control has "{T}: Add {G}."',
    'Each Fungus and Saproling you control gets +1/+1.',
    // Tricky Terrain deck (Yavimaya, Cradle of Growth, CR 205.3i, 305.6, 613.1d): a land type added to every land.
    'Each land is a Forest in addition to its other land types.',
    // Omo, Queen of Vesuva (CR 205.3i, 205.3m, 613.1d): every land type, or every creature type, for the permanents that have a counter.
    'Each land with an everything counter on it is every land type in addition to its other types.',
    'Each nonland creature with an everything counter on it is every creature type.',
  ],
  rejects: [
    'Each land with an everything counter on it is every land type.',
    'Each land with an everything counter on it is every land type in addition to their other types.',
    'Each nonland creature with an everything counter on it is every creature types.',
    'Each nonland creature with an everything counter on it is every creature type',
    'Each creatures you control is every creature type.',
    'Each land is a Forest.',
    'Each land is a Forest in addition to its other land types',
    'Each land is a forest in addition to its other land types.',
    'Each land is Forests in addition to its other land types.',
    'Each creature you control assign combat damage equal to its toughness rather than its power.',
    'Each creature you control assigns combat damage equal to its toughness rather than its power',
    'Each creature you control assigns combat damage equal to its power rather than its toughness.',
    "Each creature you control with defender assigns combat damage equal to its toughness rather than its power and can attack as though they didn't have defender.",
    'Each creature you control with toughness greater than its toughness assigns combat damage equal to its toughness rather than its power.',
    'Each creature you control with toughness greater than power assigns combat damage equal to its toughness rather than its power.',
    "Each creature you control with power 4 or greater can't be blocked by more than one creature",
    "Each creature you control can't be blocked by more than two creatures.",
    'Each creature you control can block an additional creature.',
    'Each creature you control can block one additional creatures each combat.',
    'Each creature you control can block two additional creature each combat.',
    'Each creature you control can block ten additional creatures each combat.',
    'Each creature you control get +1/+1.',
    "Each creature you control can't be blocked by more than one creature until end of turn.",
    'Each creature gets +1/+1 until end of turn.',
    "Each creatures you control can't be blocked by more than one creature.",
    'Each Fungus and Saproling you control have "{T}: Add {G}."',
  ],
  parse: statement(
    'static.each',
    // D-647: "Each creature that's enchanted by an Aura you control can't attack you or planeswalkers you control."
    [
      // Issue 110 (Brightcap Badger): "Each Fungus and Saproling you control has "{T}: Add {G}."", read before `noun.each-permanent` by the order of the noun rules.
      'noun.each-pair',
      'noun.each-permanent',
      'noun.each-creature-enchanted-by-you',
      // Ahoy Mateys deck, group 4: "Each other creature you control that's a Skeleton or Pirate gets +1/+1." and "Each creature you control but don't own gets +2/+2".
      'noun.each-creature-that-is-subtype-or-subtype',
      'noun.each-creature-you-control-but-dont-own',
    ],
    'each',
  ),
});

export const GRANT_STATIC_RULES = [STATIC_ATTACHED, STATIC_PERMANENTS, STATIC_EACH];
