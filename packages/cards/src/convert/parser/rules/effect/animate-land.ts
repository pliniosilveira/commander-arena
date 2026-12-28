/**
 * Effect rule of the Animated Army deck (issue 110, Llanowar Loamspeaker): a permanent that becomes a creature of a stated size, with a keyword, until end of turn, and is still what
 * it was.
 */
import { fail, literal, pattern, sequence } from '../../combinators';
import type {
  IrAmount,
  IrBasePt,
  IrClause,
  IrColorSpec,
  IrDuration,
  IrKeywordList,
  IrNameArg,
  IrNoun,
  IrTypeList,
} from '../../ir/types';
import { KEYWORD_WORDS } from '../keyword/list';
import { defineRule, family, spanned } from '../registry';
import { COLOR, CREATURE_TYPE_LIST, changeDuration } from './becomes';
import { type Clauses, makeClause } from './operands';

/**
 * `effect.becomes-creature-with-keywords`: "target land you control becomes a 3/3 Elemental creature with haste until end of turn. It's still a land" (CR 613.1d, 613.1f,
 * 613.4b, 205.1b, 611.2a): the target has the creature card type and the creature types as well as its own types ("It's still a land"), the base power and toughness, and the
 * keywords, for the duration. The sentence "It's still a land" is read with it and must name the card type the target is (a land), as the target says. Not read: another
 * duration, no "It's still a ...", "It's still a" a type other than the target's, a color, no creature type, "gains" in place of "with".
 */
export const EFFECT_BECOMES_CREATURE_WITH_KEYWORDS = defineRule<Clauses>({
  id: 'effect.becomes-creature-with-keywords',
  family: 'effect',
  leading: ['target', 'up'],
  cites: [
    'CR 613.1d (Interaction of Continuous Effects)',
    'CR 613.1f (Interaction of Continuous Effects)',
    'CR 613.4b (Interaction of Continuous Effects)',
    'CR 205.1b (Type Line)',
    'CR 611.2a (Continuous Effects)',
  ],
  examples: [
    "target land you control becomes a 3/3 Elemental creature with haste until end of turn. It's still a land",
    "target land you control becomes a 4/4 Elemental creature with haste and trample until end of turn. It's still a land",
    "target artifact you control becomes a 2/2 Construct creature with flying until end of turn. It's still an artifact",
    // Obuun, Mul Daya Ancestor: the target is optional.
    "up to one target land you control becomes a 3/3 Elemental creature with haste until end of turn. It's still a land",
    // Wrenn and Realmbreaker (CR 611.2a): the change lasts until your next turn.
    "up to one target land you control becomes a 3/3 Elemental creature with vigilance, hexproof, and haste until your next turn. It's still a land",
  ],
  rejects: [
    "target land you control becomes a 3/3 Elemental creature with haste until end of turn. It's still a land.",
    'target land you control becomes a 3/3 Elemental creature with haste until end of turn',
    "target land you control becomes a 3/3 Elemental creature with haste until end of turn. It's still an artifact",
    "target land you control becomes a 3/3 Elemental creature with haste until your next upkeep. It's still a land",
    "target land you control becomes a 3/3 Elemental creature until end of turn. It's still a land",
    "target land you control becomes a 3/3 green Elemental creature with haste until end of turn. It's still a land",
    "target land you control becomes a 3/3 creature with haste until end of turn. It's still a land",
    "target land you control becomes a 3/3 Elemental creature and gains haste until end of turn. It's still a land",
    "target land you control becomes a 3/3 Elemental creature with banana until end of turn. It's still a land",
    "target land you control becomes a 3/3 Elemental creature with haste and haste until end of turn. It's still a land",
  ],
  parse: (ctx, pos) => {
    const id = 'effect.becomes-creature-with-keywords';
    const r = sequence(
      family<IrNoun>('noun', { only: ['noun.target-permanent'] }),
      literal(' becomes a '),
      spanned(pattern(/(\d+)\/(\d+) /)),
      spanned(CREATURE_TYPE_LIST),
      literal(' creature with '),
      spanned(KEYWORD_WORDS),
      literal(' '),
      changeDuration(id),
      pattern(/\. It['’]s still an? (artifact|enchantment|land)(?![\p{L}\p{N}'’])/iu),
    )(ctx, pos);
    if (!r.ok) return r;
    const [subject, , pt, types, , keywords, , duration, still] = r.value;
    // CR 205.1b: "It's still a land" names a card type the target is; a target of other types would not be what the sentence says.
    const kept = still[1] ?? '';
    if (subject.filter.types?.length !== 1 || subject.filter.types[0] !== kept)
      return fail(ctx, pos);
    const basePt: IrBasePt = {
      kind: 'basePt',
      power: Number(pt.value[1]),
      toughness: Number(pt.value[2]),
      span: pt.span,
      rule: id,
    };
    const typeList: IrTypeList = {
      kind: 'typeList',
      subtypes: types.value,
      cardTypes: ['creature'],
      additive: true,
      span: types.span,
      rule: id,
    };
    const becomes: IrClause = {
      ...makeClause(id, 'becomes', { objects: subject, types: typeList, basePt }, types.span),
      duration,
      connector: 'and' as const,
    };
    const clauses: IrClause[] = [becomes];
    keywords.value.forEach((name, i, all) => {
      const grant = makeClause(
        id,
        'grantKeyword',
        { objects: subject, keyword: { kind: 'keywordName', name, span: keywords.span, rule: id } },
        keywords.span,
      );
      clauses.push({
        ...grant,
        duration,
        ...(i < all.length - 1 ? { connector: 'and' as const } : {}),
      });
    });
    return { ok: true, value: clauses, pos: r.pos };
  },
});

const WHERE_X_ID = 'effect.becomes-creature-with-keywords-where-x';

/**
 * `effect.becomes-creature-with-keywords-where-x`: "target land you control becomes an X/X Elemental creature with trample and haste until end of turn, where X is the number of
 * enchantments you control. It's still a land" (Destiny Spinner; CR 107.3c, 613.1d, 613.1f, 613.4b, 205.1b, 611.2a, 608.2h): `effect.becomes-creature-with-keywords` with base power and
 * toughness X/X, X being the amount the text defines after the duration, worked out as the effect resolves. Not read: a number in place of X, another duration, no "where", a definition
 * `amount.where-x` does not read, no "It's still a ...", a type other than the target's, no creature type, no keyword, a color.
 */
export const EFFECT_BECOMES_CREATURE_WITH_KEYWORDS_WHERE_X = defineRule<Clauses>({
  id: WHERE_X_ID,
  family: 'effect',
  leading: ['target', 'up'],
  cites: [
    'CR 107.3c (Numbers and Symbols)',
    'CR 613.1d (Interaction of Continuous Effects)',
    'CR 613.1f (Interaction of Continuous Effects)',
    'CR 613.4b (Interaction of Continuous Effects)',
    'CR 205.1b (Type Line)',
    'CR 611.2a (Continuous Effects)',
  ],
  examples: [
    "target land you control becomes an X/X Elemental creature with trample and haste until end of turn, where X is the number of enchantments you control. It's still a land",
    "target land you control becomes an X/X Elemental creature with haste until end of turn, where X is the number of creatures you control. It's still a land",
    // Obuun, Mul Daya Ancestor: the target is optional and X is the power of the permanent itself.
    "up to one target land you control becomes an X/X Elemental creature with trample and haste until end of turn, where X is ~'s power. It's still a land",
  ],
  rejects: [
    "target land you control becomes an X/X Elemental creature with trample and haste until end of turn, where X is the number of enchantments you control. It's still a land.",
    'target land you control becomes an X/X Elemental creature with trample and haste until end of turn, where X is the number of enchantments you control',
    "target land you control becomes a 3/3 Elemental creature with trample and haste until end of turn, where X is the number of enchantments you control. It's still a land",
    "target land you control becomes an X/X Elemental creature with trample and haste until your next turn, where X is the number of enchantments you control. It's still a land",
    "target land you control becomes an X/X Elemental creature with trample and haste until end of turn. It's still a land",
    "target land you control becomes an X/X Elemental creature with trample and haste until end of turn, where X is your life. It's still a land",
    "target land you control becomes an X/X Elemental creature with trample and haste until end of turn, where X is the number of enchantments you control. It's still an artifact",
    "target land you control becomes an X/X green Elemental creature with trample and haste until end of turn, where X is the number of enchantments you control. It's still a land",
    "target land you control becomes an X/X creature with trample and haste until end of turn, where X is the number of enchantments you control. It's still a land",
    "target land you control becomes an X/X Elemental creature until end of turn, where X is the number of enchantments you control. It's still a land",
  ],
  parse: (ctx, pos) => {
    const r = sequence(
      family<IrNoun>('noun', { only: ['noun.target-permanent'] }),
      literal(' becomes an X/X '),
      spanned(CREATURE_TYPE_LIST),
      literal(' creature with '),
      spanned(KEYWORD_WORDS),
      literal(' '),
      family<IrDuration>('duration'),
      literal(', '),
      spanned(family<IrAmount>('amount', { only: ['amount.where-x'] })),
      pattern(/\. It['’]s still an? (artifact|enchantment|land)(?![\p{L}\p{N}'’])/iu),
    )(ctx, pos);
    if (!r.ok) return r;
    const [subject, , types, , keywords, , duration, , defined, still] = r.value;
    // CR 205.1b: "It's still a land" names the card type the target is.
    const kept = still[1] ?? '';
    if (subject.filter.types?.length !== 1 || subject.filter.types[0] !== kept)
      return fail(ctx, pos);
    const basePt: IrBasePt = {
      kind: 'basePt',
      power: 0,
      toughness: 0,
      amount: defined.value,
      span: defined.span,
      rule: WHERE_X_ID,
    };
    const typeList: IrTypeList = {
      kind: 'typeList',
      subtypes: types.value,
      cardTypes: ['creature'],
      additive: true,
      span: types.span,
      rule: WHERE_X_ID,
    };
    const becomes: IrClause = {
      ...makeClause(
        WHERE_X_ID,
        'becomes',
        { objects: subject, types: typeList, basePt },
        types.span,
      ),
      duration,
      connector: 'and' as const,
    };
    const clauses: IrClause[] = [becomes];
    keywords.value.forEach((name, i, all) => {
      const grant = makeClause(
        WHERE_X_ID,
        'grantKeyword',
        {
          objects: subject,
          keyword: { kind: 'keywordName', name, span: keywords.span, rule: WHERE_X_ID },
        },
        keywords.span,
      );
      clauses.push({
        ...grant,
        duration,
        ...(i < all.length - 1 ? { connector: 'and' as const } : {}),
      });
    });
    return { ok: true, value: clauses, pos: r.pos };
  },
});

const FOR_GOOD_ID = 'effect.that-land-becomes-creature-for-good';

/**
 * `effect.that-land-becomes-creature-for-good`: "That land becomes a 0/0 Elemental creature with haste. It's still a land." (Waker of the Wilds, and the awaken text of CR 702.113a; CR
 * 613.1d, 613.1f, 613.4b, 205.1b, 611.2a): the land an earlier instruction named, with no duration, is a creature as well as a land, with the base power and toughness and the keywords,
 * for as long as it stays on the battlefield. The sentence "It's still a land" is read with it and must name the card type the subject is. Not read: a duration, no "It's still a ...", a
 * subject that is not "that land", "it's still" another type, a color, no creature type, no keyword, "gains" in place of "with".
 */
export const EFFECT_THAT_LAND_BECOMES_CREATURE_FOR_GOOD = defineRule<Clauses>({
  id: FOR_GOOD_ID,
  family: 'effect',
  leading: ['that'],
  cites: [
    'CR 613.1d (Interaction of Continuous Effects)',
    'CR 613.1f (Interaction of Continuous Effects)',
    'CR 613.4b (Interaction of Continuous Effects)',
    'CR 205.1b (Type Line)',
    'CR 611.2a (Continuous Effects)',
  ],
  examples: ["that land becomes a 0/0 Elemental creature with haste. It's still a land"],
  rejects: [
    "that land becomes a 0/0 Elemental creature with haste. It's still a land.",
    "that land becomes a 0/0 Elemental creature with haste until end of turn. It's still a land",
    'that land becomes a 0/0 Elemental creature with haste',
    "that land becomes a 0/0 Elemental creature with haste. It's still an artifact",
    "that creature becomes a 0/0 Elemental creature with haste. It's still a land",
    "that land becomes a 0/0 green Elemental creature with haste. It's still a land",
    "that land becomes a 0/0 creature with haste. It's still a land",
    "that land becomes a 0/0 Elemental creature and gains haste. It's still a land",
    "that land becomes a 0/0 Elemental creature. It's still a land",
  ],
  parse: (ctx, pos) => {
    const r = sequence(
      family<IrNoun>('noun', { only: ['noun.that-object'] }),
      literal(' becomes a '),
      spanned(pattern(/(\d+)\/(\d+) /)),
      spanned(CREATURE_TYPE_LIST),
      literal(' creature with '),
      spanned(KEYWORD_WORDS),
      pattern(/\. It['’]s still an? (artifact|enchantment|land)(?![\p{L}\p{N}'’])/iu),
    )(ctx, pos);
    if (!r.ok) return r;
    const [subject, , pt, types, , keywords, still] = r.value;
    // CR 205.1b: "It's still a land" names a card type the subject is; "that land" is a land.
    if ((still[1] ?? '').toLowerCase() !== 'land' || !/\bland$/iu.test(subject.filter.raw)) {
      return fail(ctx, pos);
    }
    const basePt: IrBasePt = {
      kind: 'basePt',
      power: Number(pt.value[1]),
      toughness: Number(pt.value[2]),
      span: pt.span,
      rule: FOR_GOOD_ID,
    };
    const typeList: IrTypeList = {
      kind: 'typeList',
      subtypes: types.value,
      cardTypes: ['creature'],
      additive: true,
      span: types.span,
      rule: FOR_GOOD_ID,
    };
    const becomes: IrClause = {
      ...makeClause(
        FOR_GOOD_ID,
        'becomes',
        { objects: subject, types: typeList, basePt },
        types.span,
      ),
      connector: 'and' as const,
    };
    const clauses: IrClause[] = [becomes];
    keywords.value.forEach((name, i, all) => {
      const grant = makeClause(
        FOR_GOOD_ID,
        'grantKeyword',
        {
          objects: subject,
          keyword: { kind: 'keywordName', name, span: keywords.span, rule: FOR_GOOD_ID },
          // CR 611.2a: no duration, so the keyword lasts as long as the permanent stays on the battlefield.
          forGood: { kind: 'flag', value: true, span: keywords.span, rule: FOR_GOOD_ID },
        },
        keywords.span,
      );
      clauses.push({ ...grant, ...(i < all.length - 1 ? { connector: 'and' as const } : {}) });
    });
    return { ok: true, value: clauses, pos: r.pos };
  },
});

const SEARCHED_ID = 'effect.untap-searched-become-creatures';

/** The basic land types, as Oracle text says them in the plural ("Forests"), with the singular the engine's subtype is. */
const BASIC_LAND_PLURALS: Readonly<Record<string, string>> = {
  plains: 'Plains',
  islands: 'Island',
  swamps: 'Swamp',
  mountains: 'Mountain',
  forests: 'Forest',
};

/**
 * `effect.untap-searched-become-creatures`: "untap all Forests put onto the battlefield this way. They become 3/3 green creatures with haste that are still lands" (Hunting Wilds; CR 701.26a,
 * 608.2c, 613.1d, 613.1e, 613.4b, 611.2a, 205.1b): the lands of one basic land type that the search before it put onto the battlefield untap, and those lands are creatures as well as lands,
 * of the color and the base power and toughness stated and with the keywords, with no duration (for as long as they stay on the battlefield). The two sentences are kept together by the
 * segmenter, so that the condition in front of the first ("If ~ was kicked") covers both. The lowering reads the lands from that search (the engine's `moved`) and refuses the clause after
 * any other instruction, or after a search for another land type. Not read: a duration, "it becomes", "target", a color left out, a creature type, no keyword, "gains" in place of "with",
 * "still a land" (singular), another card type kept, a land type other than a basic one.
 */
export const EFFECT_UNTAP_SEARCHED_BECOME_CREATURES = defineRule<Clauses>({
  id: SEARCHED_ID,
  family: 'effect',
  leading: ['untap'],
  cites: [
    'CR 701.26a (Tap and Untap)',
    'CR 608.2c (Resolving Spells and Abilities)',
    'CR 613.1d (Interaction of Continuous Effects)',
    'CR 613.1e (Interaction of Continuous Effects)',
    'CR 613.4b (Interaction of Continuous Effects)',
    'CR 611.2a (Continuous Effects)',
    'CR 205.1b (Type Line)',
  ],
  examples: [
    'untap all Forests put onto the battlefield this way. They become 3/3 green creatures with haste that are still lands',
    'untap all Islands put onto the battlefield this way. They become 2/2 blue creatures with flying and vigilance that are still lands',
  ],
  rejects: [
    'untap all Forests put onto the battlefield this way',
    'untap all Forests put onto the battlefield this way. They become 3/3 green creatures with haste that are still lands.',
    'untap all Forests put onto the battlefield this way. They become 3/3 green creatures with haste until end of turn that are still lands',
    'untap all Forests put onto the battlefield this way. They become 3/3 green creatures with haste that are still artifacts',
    'untap all Forests put onto the battlefield this way. They become 3/3 green Elemental creatures with haste that are still lands',
    'untap all Forests put onto the battlefield this way. They become 3/3 creatures with haste that are still lands',
    'untap all Forests put onto the battlefield this way. They become 3/3 green creatures that are still lands',
    'untap all Forests put onto the battlefield this way. It becomes a 3/3 green creature with haste that is still a land',
    'untap all Forests put onto the battlefield this way. They become 3/3 green creatures and gain haste that are still lands',
    'untap all Elves put onto the battlefield this way. They become 3/3 green creatures with haste that are still lands',
    'untap all lands put onto the battlefield this way. They become 3/3 green creatures with haste that are still lands',
    'untap target Forest put onto the battlefield this way. They become 3/3 green creatures with haste that are still lands',
  ],
  parse: (ctx, pos) => {
    const r = sequence(
      pattern(
        /untap all (plains|islands|swamps|mountains|forests) put onto the battlefield this way\. they become /iu,
      ),
      spanned(pattern(/(\d+)\/(\d+) /)),
      spanned(COLOR),
      literal(' creatures with '),
      spanned(KEYWORD_WORDS),
      pattern(/ that are still lands(?![\p{L}\p{N}'’])/iu),
    )(ctx, pos);
    if (!r.ok) return r;
    const [head, pt, color, , keywords] = r.value;
    const subtype = BASIC_LAND_PLURALS[(head[1] ?? '').toLowerCase()];
    // CR 205.1b: a color word names the color; "colorless" (an empty list) is not what the text says.
    if (subtype === undefined || color.value.length === 0) return fail(ctx, pos);
    const span = { start: pos, end: r.pos };
    const land: IrNameArg = { kind: 'name', name: subtype, span, rule: SEARCHED_ID };
    const basePt: IrBasePt = {
      kind: 'basePt',
      power: Number(pt.value[1]),
      toughness: Number(pt.value[2]),
      span: pt.span,
      rule: SEARCHED_ID,
    };
    const colors: IrColorSpec = {
      kind: 'colorSpec',
      colors: color.value,
      span: color.span,
      rule: SEARCHED_ID,
    };
    const list: IrKeywordList = {
      kind: 'keywordList',
      names: keywords.value,
      span: keywords.span,
      rule: SEARCHED_ID,
    };
    return {
      ok: true,
      value: [
        makeClause(
          SEARCHED_ID,
          'untapSearchedBecomeCreatures',
          { land, basePt, colors, keywords: list },
          span,
        ),
      ],
      pos: r.pos,
    };
  },
});

export const ANIMATE_LAND_EFFECT_RULES = [
  EFFECT_BECOMES_CREATURE_WITH_KEYWORDS,
  EFFECT_BECOMES_CREATURE_WITH_KEYWORDS_WHERE_X,
  EFFECT_THAT_LAND_BECOMES_CREATURE_FOR_GOOD,
  EFFECT_UNTAP_SEARCHED_BECOME_CREATURES,
];
