/**
 * A list of library cards named by their subtype or their keyword: "a Doctor card, a card with doctor's companion, or a Vehicle card" (CR 205.3, 702.124m).
 * It is read by `effect.reveal-until`, which stops at the first card that matches any item.
 */
import { choice, fail, map, type Parser, pattern, sequence } from '../../combinators';
import type { IrFilter, IrNoun } from '../../ir/types';
import { defineRule } from '../registry';
import { CREATURE_TYPES } from './creature-types';

const ID = 'noun.library-card-list';
const VEHICLE = 'Vehicle';

const ITEM: Parser<IrFilter> = choice<IrFilter>(
  map(pattern(/a card with doctor['’]s companion/iu), (m) => ({
    keywords: ["doctor's companion"],
    raw: m[0],
  })),
  (ctx, pos) => {
    const r = pattern(/an? (\p{Lu}[\p{L}'’-]*) card(?![\p{L}])/u)(ctx, pos);
    if (!r.ok) return r;
    const word = r.value[1] ?? '';
    if (!CREATURE_TYPES.has(word) && word !== VEHICLE) return fail(ctx, pos);
    return { ok: true, value: { subtypes: [word], raw: r.value[0] }, pos: r.pos };
  },
);

/** `noun.library-card-list`: two or three items joined by ", " and ", or" or " or ". One item alone is `noun.library-card`'s. */
export const NOUN_LIBRARY_CARD_LIST = defineRule<IrNoun>({
  id: ID,
  family: 'noun',
  leading: ['a', 'an'],
  cites: ['CR 205.3 (Subtypes)', 'CR 702.124m (Partner, Doctor’s companion)'],
  examples: [
    "a Doctor card, a card with doctor's companion, or a Vehicle card",
    "a Doctor card or a card with doctor's companion",
  ],
  rejects: ['a Doctor card', 'a Doctor card and a Vehicle card', 'a Doctor card, a Vehicle card'],
  parse: (ctx, pos) => {
    const r = sequence(
      ITEM,
      choice(
        map(sequence(pattern(/, /iu), ITEM, pattern(/, or /iu), ITEM), ([, b, , c]) => [b, c]),
        map(sequence(pattern(/ or /iu), ITEM), ([, b]) => [b]),
      ),
    )(ctx, pos);
    if (!r.ok) return r;
    const [first, rest] = r.value;
    const span = { start: pos, end: r.pos };
    return {
      ok: true,
      value: {
        kind: 'noun',
        det: 'a',
        filter: { anyOf: [first, ...rest], raw: ctx.text.slice(pos, r.pos) },
        upTo: false,
        plural: false,
        other: false,
        span,
        rule: ID,
      },
      pos: r.pos,
    };
  },
});
