/**
 * Effect rule of the Enduring Enchantments deck (issue 131, Cacophony Unleashed): a permanent that is a legendary creature of a stated size, with keywords, until end of turn, and is still
 * what it was.
 */
import { fail, literal, pattern, sequence } from '../../combinators';
import type {
  IrBasePt,
  IrClause,
  IrColorSpec,
  IrDuration,
  IrNoun,
  IrTypeList,
} from '../../ir/types';
import { KEYWORD_WORDS } from '../keyword/list';
import { defineRule, family, spanned } from '../registry';
import { CREATURE_TYPE_LIST } from './becomes';
import { COLORS } from './land-creature-unblockable';
import { type Clauses, makeClause } from './operands';

const ID = 'effect.lead-becomes-legendary-creature-keywords';

/**
 * `effect.lead-becomes-legendary-creature-keywords`: "Until end of turn, ~ becomes a legendary 6/6 Nightmare God creature with menace and deathtouch. It's still an enchantment." (CR
 * 205.4a, 205.1b, 611.2a, 613.1d, 613.1f, 613.4b): the permanent is also a creature of the creature types the text says, with the supertype legendary, the base power and toughness and the
 * keywords, for the turn, its colors unchanged. "It's still an enchantment" says its types are added to, not replaced (CR 205.1b). Only `~` itself. Not read: another duration, another
 * subject, no "legendary", a color, no number for the size, no creature type, no keyword, "that's still", a second sentence about another type, the second sentence left out.
 */
export const EFFECT_LEAD_BECOMES_LEGENDARY_CREATURE_KEYWORDS = defineRule<Clauses>({
  id: ID,
  family: 'effect',
  leading: ['until'],
  cites: [
    'CR 205.4a (Supertypes)',
    'CR 205.1b (Card Types)',
    'CR 611.2a (Continuous Effects)',
    'CR 613.1d (Interaction of Continuous Effects)',
    'CR 613.1f (Interaction of Continuous Effects)',
    'CR 613.4b (Interaction of Continuous Effects)',
  ],
  examples: [
    "until end of turn, ~ becomes a legendary 6/6 Nightmare God creature with menace and deathtouch. It's still an enchantment",
    'Until end of turn, ~ becomes a legendary 6/6 Nightmare God creature with menace and deathtouch. It’s still an enchantment',
    "Until end of turn, ~ becomes a legendary 4/4 Dragon creature with flying. It's still an artifact",
  ],
  rejects: [
    "Until end of turn, ~ becomes a legendary 6/6 Nightmare God creature with menace and deathtouch. It's still an enchantment.",
    'Until end of turn, ~ becomes a legendary 6/6 Nightmare God creature with menace and deathtouch.',
    "Until your next turn, ~ becomes a legendary 6/6 Nightmare God creature with menace and deathtouch. It's still an enchantment",
    "Until end of turn, target enchantment becomes a legendary 6/6 Nightmare God creature with menace and deathtouch. It's still an enchantment",
    "Until end of turn, ~ becomes a 6/6 Nightmare God creature with menace and deathtouch. It's still an enchantment",
    "Until end of turn, ~ becomes a legendary black 6/6 Nightmare God creature with menace and deathtouch. It's still an enchantment",
    "Until end of turn, ~ becomes a legendary Nightmare God creature with menace and deathtouch. It's still an enchantment",
    "Until end of turn, ~ becomes a legendary 6/6 creature with menace and deathtouch. It's still an enchantment",
    "Until end of turn, ~ becomes a legendary 6/6 Nightmare God creature. It's still an enchantment",
    "Until end of turn, ~ becomes a legendary 6/6 Nightmare God creature with menace and deathtouch. It's still a land",
    "Until end of turn, ~ becomes a legendary 6/6 Nightmare God creature with menace and deathtouch. It's still an enchantment and you draw a card",
  ],
  parse: (ctx, pos) => {
    const r = sequence(
      family<IrDuration>('duration'),
      literal(', '),
      family<IrNoun>('noun', { only: ['noun.self'] }),
      literal(' becomes a legendary '),
      spanned(pattern(/(\d+)\/(\d+) /)),
      spanned(CREATURE_TYPE_LIST),
      literal(' creature with '),
      spanned(KEYWORD_WORDS),
      pattern(/\. It['’]s still an? (artifact|enchantment)(?![\p{L}\p{N}'’])/iu),
    )(ctx, pos);
    if (!r.ok) return r;
    const [duration, , subject, , pt, types, , keywords] = r.value;
    const basePt: IrBasePt = {
      kind: 'basePt',
      power: Number(pt.value[1]),
      toughness: Number(pt.value[2]),
      span: pt.span,
      rule: ID,
    };
    const typeList: IrTypeList = {
      kind: 'typeList',
      subtypes: types.value,
      cardTypes: ['creature'],
      supertypes: ['legendary'],
      additive: true,
      span: types.span,
      rule: ID,
    };
    const clauses: IrClause[] = [
      {
        ...makeClause(ID, 'becomes', { objects: subject, types: typeList, basePt }, types.span),
        duration,
        connector: 'and' as const,
      },
    ];
    keywords.value.forEach((name, i) => {
      const keyword = { kind: 'keywordName' as const, name, span: keywords.span, rule: ID };
      clauses.push({
        ...makeClause(ID, 'grantKeyword', { objects: subject, keyword }, keywords.span),
        duration,
        ...(i < keywords.value.length - 1 ? { connector: 'and' as const } : {}),
      });
    });
    return { ok: true, value: clauses, pos: r.pos };
  },
});

/** The clauses of a permanent that becomes a creature with colors, base power and toughness and keywords for a duration: "becomes", then one keyword grant each (CR 611.2a, 613.1d to 613.4b). */
function becomesColoredCreature(
  id: string,
  subject: IrNoun,
  duration: IrDuration,
  pt: { value: RegExpMatchArray; span: IrBasePt['span'] },
  colorWords: { value: RegExpMatchArray; span: IrBasePt['span'] },
  types: { value: string[]; span: IrBasePt['span'] },
  keywords: { value: string[]; span: IrBasePt['span'] },
  typeInfo: { cardTypes: string[]; supertypes?: string[]; additive?: true },
): IrClause[] | undefined {
  const colors = [colorWords.value[1], colorWords.value[2]]
    .filter((c): c is string => c !== undefined)
    .map((c) => c.toLowerCase());
  if (new Set(colors).size !== colors.length) return undefined;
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
    ...typeInfo,
    span: types.span,
    rule: id,
  };
  const colorSpec: IrColorSpec = { kind: 'colorSpec', colors, span: colorWords.span, rule: id };
  const clauses: IrClause[] = [
    {
      ...makeClause(
        id,
        'becomes',
        { objects: subject, types: typeList, colors: colorSpec, basePt },
        types.span,
      ),
      duration,
      connector: 'and' as const,
    },
  ];
  keywords.value.forEach((name, i) => {
    const keyword = { kind: 'keywordName' as const, name, span: keywords.span, rule: id };
    clauses.push({
      ...makeClause(id, 'grantKeyword', { objects: subject, keyword }, keywords.span),
      duration,
      ...(i < keywords.value.length - 1 ? { connector: 'and' as const } : {}),
    });
  });
  return clauses;
}

const COLORED_LEAD_ID = 'effect.lead-becomes-legendary-colored-creature-keywords';

/**
 * `effect.lead-becomes-legendary-colored-creature-keywords`: "Until end of turn, ~ becomes a legendary 4/4 red Dragon creature with flying, indestructible, and haste." (Sarkhan, the
 * Dragonspeaker; CR 205.4a, 205.1a, 611.2a, 613.1d, 613.1e, 613.1f, 613.4b): the permanent is a legendary creature of the creature types the text says, of the colors it says, with the base
 * power and toughness and the keywords, for the turn. Its card types are replaced (it is a creature and no longer a planeswalker, with its loyalty counters, CR 205.1a). Only `~`.
 * Not read: another duration, another subject, no "legendary", no number for the size, no color, no creature type, no keyword, "that's still", a second sentence.
 */
export const EFFECT_LEAD_BECOMES_LEGENDARY_COLORED_CREATURE_KEYWORDS = defineRule<Clauses>({
  id: COLORED_LEAD_ID,
  family: 'effect',
  leading: ['until'],
  cites: [
    'CR 205.4a (Supertypes)',
    'CR 205.1a (Card Types)',
    'CR 611.2a (Continuous Effects)',
    'CR 613.1d (Interaction of Continuous Effects)',
    'CR 613.1e (Interaction of Continuous Effects)',
    'CR 613.1f (Interaction of Continuous Effects)',
    'CR 613.4b (Interaction of Continuous Effects)',
  ],
  examples: [
    'Until end of turn, ~ becomes a legendary 4/4 red Dragon creature with flying, indestructible, and haste',
    'until end of turn, ~ becomes a legendary 3/3 red and green Dragon creature with flying',
  ],
  rejects: [
    'Until end of turn, ~ becomes a legendary 4/4 red Dragon creature with flying, indestructible, and haste.',
    'Until your next turn, ~ becomes a legendary 4/4 red Dragon creature with flying',
    'Until end of turn, target planeswalker becomes a legendary 4/4 red Dragon creature with flying',
    'Until end of turn, ~ becomes a 4/4 red Dragon creature with flying',
    'Until end of turn, ~ becomes a legendary red Dragon creature with flying',
    'Until end of turn, ~ becomes a legendary 4/4 Dragon creature with flying',
    'Until end of turn, ~ becomes a legendary 4/4 red creature with flying',
    'Until end of turn, ~ becomes a legendary 4/4 red Dragon creature',
    'Until end of turn, ~ becomes a legendary 4/4 red red Dragon creature with flying',
    "Until end of turn, ~ becomes a legendary 4/4 red Dragon creature with flying. It's still an artifact",
    'Until end of turn, ~ becomes a legendary 4/4 red Dragon creature with flying and you draw a card',
  ],
  parse: (ctx, pos) => {
    const r = sequence(
      family<IrDuration>('duration'),
      literal(', '),
      family<IrNoun>('noun', { only: ['noun.self'] }),
      literal(' becomes a legendary '),
      spanned(pattern(/(\d+)\/(\d+) /)),
      spanned(pattern(COLORS)),
      spanned(CREATURE_TYPE_LIST),
      literal(' creature with '),
      spanned(KEYWORD_WORDS),
    )(ctx, pos);
    if (!r.ok) return r;
    const [duration, , subject, , pt, colorWords, types, , keywords] = r.value;
    const clauses = becomesColoredCreature(
      COLORED_LEAD_ID,
      subject,
      duration,
      pt,
      colorWords,
      types,
      keywords,
      { cardTypes: ['creature'], supertypes: ['legendary'] },
    );
    return clauses === undefined ? fail(ctx, pos) : { ok: true, value: clauses, pos: r.pos };
  },
});

const ARTIFACT_TRAILING_ID = 'effect.becomes-artifact-creature-keywords';

/**
 * `effect.becomes-artifact-creature-keywords`: "~ becomes a 4/4 red and green Dragon artifact creature with flying until end of turn." (Atarka Monument; CR 205.1b, 611.2a, 613.1d,
 * 613.1e, 613.1f, 613.4b): the artifact is also a creature for the duration, with the colors, creature types, base power and toughness and keywords the text says. Only `~`.
 * Not read: another subject, no number for the size, no color, no creature type, no "artifact", no keyword, no duration, a longer list of actions.
 */
export const EFFECT_BECOMES_ARTIFACT_CREATURE_KEYWORDS = defineRule<Clauses>({
  id: ARTIFACT_TRAILING_ID,
  family: 'effect',
  leading: ['~'],
  cites: [
    'CR 205.1b (Card Types)',
    'CR 611.2a (Continuous Effects)',
    'CR 613.1d (Interaction of Continuous Effects)',
    'CR 613.1e (Interaction of Continuous Effects)',
    'CR 613.1f (Interaction of Continuous Effects)',
    'CR 613.4b (Interaction of Continuous Effects)',
  ],
  examples: [
    '~ becomes a 4/4 red and green Dragon artifact creature with flying until end of turn',
    '~ becomes a 3/3 red Golem artifact creature with flying and trample until end of turn',
  ],
  rejects: [
    '~ becomes a 4/4 red and green Dragon artifact creature with flying',
    '~ becomes a 4/4 red and green Dragon artifact creature until end of turn',
    'target artifact becomes a 4/4 red and green Dragon artifact creature with flying until end of turn',
    '~ becomes a red and green Dragon artifact creature with flying until end of turn',
    '~ becomes a 4/4 Dragon artifact creature with flying until end of turn',
    '~ becomes a 4/4 red and green artifact creature with flying until end of turn',
    '~ becomes a 4/4 red and green Dragon creature with flying until end of turn',
    '~ becomes a 4/4 red and red Dragon artifact creature with flying until end of turn',
    '~ becomes a 4/4 red and green Dragon artifact creature with flying until end of turn and you draw a card',
  ],
  parse: (ctx, pos) => {
    const r = sequence(
      family<IrNoun>('noun', { only: ['noun.self'] }),
      literal(' becomes a '),
      spanned(pattern(/(\d+)\/(\d+) /)),
      spanned(pattern(COLORS)),
      spanned(CREATURE_TYPE_LIST),
      literal(' artifact creature with '),
      spanned(KEYWORD_WORDS),
      literal(' '),
      family<IrDuration>('duration'),
    )(ctx, pos);
    if (!r.ok) return r;
    const [subject, , pt, colorWords, types, , keywords, , duration] = r.value;
    const clauses = becomesColoredCreature(
      ARTIFACT_TRAILING_ID,
      subject,
      duration,
      pt,
      colorWords,
      types,
      keywords,
      { cardTypes: ['artifact', 'creature'], additive: true },
    );
    return clauses === undefined ? fail(ctx, pos) : { ok: true, value: clauses, pos: r.pos };
  },
});

export const BECOMES_LEGENDARY_CREATURE_EFFECT_RULES = [
  EFFECT_LEAD_BECOMES_LEGENDARY_CREATURE_KEYWORDS,
  EFFECT_LEAD_BECOMES_LEGENDARY_COLORED_CREATURE_KEYWORDS,
  EFFECT_BECOMES_ARTIFACT_CREATURE_KEYWORDS,
];
