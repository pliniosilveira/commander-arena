/**
 * Replacement rule of the Arcades deck (Corrupted Shapeshifter): "As this creature enters, it becomes your choice of a 3/3 creature with flying, a 2/5 creature with vigilance, or a
 * 0/12 creature with defender." (CR 614.12a: the choice is made before the permanent enters; CR 613.2a, 707.2: the chosen form is a copiable effect of layer 1a). The engine's
 * `asEntersChoose` of `option` with `becomes`: each form is an option, named by its words without the article ("3/3 creature with flying").
 */
import { fail, pattern } from '../../combinators';
import type { IrAbility, IrChoiceArg, IrClause } from '../../ir/types';
import { SIMPLE_KEYWORDS } from '../keyword/vocabulary';
import { defineRule, quietly } from '../registry';
import { replacement } from './shared';

const ID = 'replacement.as-enters-becomes-choice';

const KEYWORD_WORDS: ReadonlySet<string> = new Set(SIMPLE_KEYWORDS.map(([word]) => word));

/** One form: "a 3/3 creature with flying", "a 2/2 creature". Null when the words are not one. */
function formOf(text: string): {
  readonly name: string;
  readonly power: number;
  readonly toughness: number;
  readonly keywords: readonly string[];
} | null {
  const m = /^an? ((\d+)\/(\d+) creature(?: with ([a-z]+(?: [a-z]+)?))?)$/u.exec(text);
  if (m === null) return null;
  const keyword = m[4];
  if (keyword !== undefined && !KEYWORD_WORDS.has(keyword)) return null;
  return {
    name: m[1] ?? '',
    power: Number(m[2]),
    toughness: Number(m[3]),
    keywords: keyword === undefined ? [] : [keyword],
  };
}

/** The forms of "a A, a B, or a C" ("a A or a B" for two), none twice, or null. */
function formsOf(text: string): ReturnType<typeof formOf>[] | null {
  const parts = text.split(/, or | or |, /);
  const separators = [...text.matchAll(/, or | or |, /g)].map((m) => m[0]);
  const shaped =
    separators.length === parts.length - 1 &&
    separators.slice(0, -1).every((sep) => sep === ', ') &&
    separators[separators.length - 1] === (parts.length === 2 ? ' or ' : ', or ');
  if (!shaped || parts.length < 2) return null;
  const forms = parts.map(formOf);
  if (forms.some((f) => f === null)) return null;
  return new Set(forms.map((f) => f?.name)).size === forms.length ? forms : null;
}

/**
 * `replacement.as-enters-becomes-choice`: "As ~ enters, it becomes your choice of a 3/3 creature with flying, a 2/5 creature with vigilance, or a 0/12 creature with defender."
 * Each form is a creature with a power and toughness and at most one keyword without a parameter. Not read: "you may", a form that is not a creature or has more than one
 * keyword or another ability, a list of one, the same form twice, text after the sentence, no period.
 */
export const REPLACEMENT_AS_ENTERS_BECOMES_CHOICE = defineRule<IrAbility>({
  id: ID,
  family: 'replacement',
  leading: ['as'],
  cites: [
    'CR 614.12a (Replacement Effects)',
    'CR 613.2a (Interaction of Continuous Effects)',
    'CR 707.2 (Copying Objects)',
  ],
  examples: [
    'As ~ enters, it becomes your choice of a 3/3 creature with flying, a 2/5 creature with vigilance, or a 0/12 creature with defender.',
    'As ~ enters the battlefield, it becomes your choice of a 3/3 creature with flying, a 2/5 creature with vigilance, or a 0/12 creature with defender.',
    'As ~ enters, it becomes your choice of a 3/3 creature with first strike or a 2/2 creature.',
  ],
  rejects: [
    'As ~ enters, it becomes your choice of a 3/3 creature with flying.',
    'As ~ enters, it becomes your choice of a 3/3 creature with flying or a 3/3 creature with flying.',
    'As ~ enters, it becomes your choice of a 3/3 creature with flying, a 2/5 creature with vigilance or a 0/12 creature with defender.',
    'As ~ enters, it becomes your choice of a 3/3 creature with flying, a 2/5 creature with vigilance, or a 0/12 creature with defender',
    'As ~ enters, it becomes your choice of a 3/3 creature with flying and trample or a 2/2 creature.',
    'As ~ enters, it becomes your choice of a 3/3 artifact or a 2/2 creature.',
    'As ~ enters, it becomes your choice of a 3/3 creature with ward 2 or a 2/2 creature.',
    'As ~ enters, you may have it become your choice of a 3/3 creature with flying or a 2/2 creature.',
    'As ~ enters, it becomes your choice of a 3/3 creature with flying or a 2/2 creature. Draw a card.',
  ],
  parse: (ctx, pos) => {
    const r = pattern(
      /as ~ enters(?: the battlefield)?, it becomes your choice of ([a-z0-9/ ,]+)\./iu,
    )(ctx, pos);
    if (!r.ok) return r;
    const forms = formsOf(r.value[1] ?? '');
    if (forms === null) return fail(ctx, pos);
    const span = { start: pos, end: r.pos };
    const what: IrChoiceArg = {
      kind: 'choiceKind',
      what: 'option',
      options: forms.map((f) => f?.name ?? ''),
      becomes: forms.map((f) => ({
        power: f?.power ?? 0,
        toughness: f?.toughness ?? 0,
        keywords: f?.keywords ?? [],
      })),
      span,
      rule: ID,
    };
    const event: IrClause = {
      kind: 'clause',
      verb: 'entersChoose',
      args: { what },
      optional: false,
      span,
      rule: ID,
    };
    return { ok: true, value: replacement(ID, span, event), pos: r.pos };
  },
});

export const AS_ENTERS_BECOMES_CHOICE_REPLACEMENT_RULES = [
  quietly(REPLACEMENT_AS_ENTERS_BECOMES_CHOICE),
];
