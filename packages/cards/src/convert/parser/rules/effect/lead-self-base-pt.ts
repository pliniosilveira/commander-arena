/**
 * Effect rule of Moon Girl and Devil Dinosaur: "Until end of turn, ~'s base power and toughness become 6/6 and they gain trample." The duration first, then the source's own
 * base power and toughness (CR 613.4b, layer 7b) and the keywords it gains (CR 613.1f), all for the same duration (CR 611.2a). Lowers through `setPt` and `grantKeyword`.
 */
import { literal, map, pattern, sequence } from '../../combinators';
import type { IrBasePt, IrClause, IrDuration, IrNoun } from '../../ir/types';
import { KEYWORD_WORDS } from '../keyword/list';
import { defineRule, family, spanned } from '../registry';
import { type Clauses, makeClause } from './operands';

const ID = 'effect.lead-self-base-pt';

/**
 * `effect.lead-self-base-pt`: "until end of turn, ~'s base power and toughness become 6/6 and they gain trample" (CR 613.4b, 613.1f, 611.2a): the base power and toughness of the
 * source become the two numbers for the duration, and it gains each keyword for the same duration. The keywords are optional; the pronoun is "they" or "it" (the names of some cards
 * are plural). Not read: a duration after the words, "gain" with no keyword, a subject other than `~`, a power and toughness that is not two numbers ("X/X", "+2/+2"), "have".
 */
export const EFFECT_LEAD_SELF_BASE_PT = defineRule<Clauses>({
  id: ID,
  family: 'effect',
  leading: ['until'],
  cites: [
    'CR 613.4b (Interaction of Continuous Effects)',
    'CR 613.1f (Interaction of Continuous Effects)',
    'CR 611.2a (Continuous Effects)',
  ],
  examples: [
    "until end of turn, ~'s base power and toughness become 6/6 and they gain trample",
    'until end of turn, ~’s base power and toughness become 5/5 and it gains flying and trample',
    "until end of turn, ~'s base power and toughness become 4/4",
  ],
  rejects: [
    "until end of turn, ~'s base power and toughness become 6/6 and they gain trample until end of turn",
    "until end of turn, ~'s base power and toughness become X/X and they gain trample",
    "until end of turn, ~'s base power and toughness become +2/+2 and they gain trample",
    "until end of turn, ~'s base power and toughness become 6/6 and they have trample",
    "until end of turn, ~'s base power and toughness become 6/6 and they gain",
    "until end of turn, target creature's base power and toughness become 6/6 and they gain trample",
    "until your next turn, ~'s base power and toughness become 6/6 and they gain trample",
    "until end of turn ~'s base power and toughness become 6/6 and they gain trample",
    "until end of turn, ~'s power and toughness become 6/6 and they gain trample",
  ],
  parse: (ctx, pos) => {
    const r = sequence(
      family<IrDuration>('duration'),
      literal(', '),
      // Read here and not as `noun.self`: the rules of the noun family are found by the word they start with, and "~'s" is not "~".
      map(
        spanned(literal('~')),
        ({ span }): IrNoun => ({
          kind: 'noun',
          det: 'self',
          filter: { raw: '~' },
          upTo: false,
          plural: false,
          other: false,
          span,
          rule: ID,
        }),
      ),
      pattern(/['’]s base power and toughness become (\d+)\/(\d+)(?![\p{L}\p{N}/+-])/iu),
      // "and they gain trample": the names of some cards are plural ("Moon Girl and Devil Dinosaur"), and the pronoun says so.
      pattern(/(?: and (?:they|it) gains?(?= ))?/iu),
    )(ctx, pos);
    if (!r.ok) return r;
    const [duration, , subject, pt, joined] = r.value;
    const basePt: IrBasePt = {
      kind: 'basePt',
      power: Number(pt[1]),
      toughness: Number(pt[2]),
      span: { start: subject.span.end, end: r.pos },
      rule: ID,
    };
    const gainsKeywords = joined[0] !== '';
    const setPt = makeClause(ID, 'setPt', { objects: subject, basePt }, basePt.span);
    if (!gainsKeywords) return { ok: true, value: [{ ...setPt, duration }], pos: r.pos };
    const words = sequence(literal(' '), spanned(KEYWORD_WORDS))(ctx, r.pos);
    if (!words.ok) return words;
    const [, keywords] = words.value;
    const clauses: IrClause[] = [{ ...setPt, duration, connector: 'and' }];
    keywords.value.forEach((name, i, all) => {
      const keyword = { kind: 'keywordName' as const, name, span: keywords.span, rule: ID };
      const grant = makeClause(ID, 'grantKeyword', { objects: subject, keyword }, keywords.span);
      clauses.push({ ...grant, duration, ...(i < all.length - 1 ? { connector: 'and' } : {}) });
    });
    return { ok: true, value: clauses, pos: words.pos };
  },
});

export const LEAD_SELF_BASE_PT_RULES = [EFFECT_LEAD_SELF_BASE_PT];
