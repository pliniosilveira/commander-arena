/**
 * Base power and toughness both equal to one amount, set for a group or the permanent attached to (CR 613.4b: layer 7b), read as the characteristics are worked out
 * (CR 611.3a): the engine's `setPt` with `equalTo`. "Creatures you control have base power and toughness each equal to the number of creatures you control."
 * (Porcelain Gallery) and "Equipped creature has base power and toughness X/X, where X is your life total." (Aettir and Priwen, CR 119.1).
 */
import { choice, literal, map, type Parser, sequence } from '../../combinators';
import type { IrAmount, IrNoun, IrStatic } from '../../ir/types';
import { defineRule, family, quietly, spanned } from '../registry';

const ID = 'static.base-pt-equal';

const COUNT = family<IrAmount>('amount', { only: ['amount.number-of'] });

/** "your life total", the controller's (CR 119.1). */
const LIFE_TOTAL: Parser<IrAmount> = map(
  spanned(literal('your life total')),
  ({ span }): IrAmount => ({
    kind: 'lifeTotalOf',
    of: {
      kind: 'noun',
      det: 'you',
      filter: { raw: 'you' },
      upTo: false,
      plural: false,
      other: false,
      span,
      rule: ID,
    },
    span,
  }),
);

const SUBJECT = family<IrNoun>('noun', {
  only: ['noun.attached-permanent', 'noun.plain-permanents'],
});

/**
 * `static.base-pt-equal`. Not read: only power or only toughness, "X/X" with another X than your life total or a count, a condition, and a subject other than the permanent
 * attached to or a group.
 */
export const STATIC_BASE_PT_EQUAL = defineRule<IrStatic>({
  id: ID,
  family: 'static',
  leading: [],
  cites: [
    'CR 613.4b (Interaction of Continuous Effects)',
    'CR 611.3a (Continuous Effects)',
    'CR 119.1 (Life)',
  ],
  examples: [
    'Equipped creature has base power and toughness X/X, where X is your life total.',
    'Creatures you control have base power and toughness each equal to the number of creatures you control.',
  ],
  rejects: [
    'Equipped creature has base power and toughness X/X, where X is your life total',
    'Equipped creature has base power and toughness X/X.',
    'Equipped creature has base power X, where X is your life total.',
    'Creatures you control have base power and toughness each equal to your devotion to white.',
    'Creatures you control have power and toughness each equal to the number of creatures you control.',
    'Creatures you control have base power equal to the number of creatures you control.',
  ],
  parse: (ctx, pos) => {
    const r = sequence(
      SUBJECT,
      choice<IrAmount>(
        map(
          sequence(
            choice(literal(' has'), literal(' have')),
            literal(' base power and toughness x/x, where x is '),
            choice<IrAmount>(LIFE_TOTAL, COUNT),
          ),
          ([, , count]) => count,
        ),
        map(
          sequence(
            choice(literal(' has'), literal(' have')),
            literal(' base power and toughness each equal to '),
            choice<IrAmount>(LIFE_TOTAL, COUNT),
          ),
          ([, , count]) => count,
        ),
      ),
      literal('.'),
    )(ctx, pos);
    if (!r.ok) return r;
    const [subject, count] = r.value;
    return {
      ok: true,
      value: {
        kind: 'static',
        subject,
        effects: [{ kind: 'basePtEqualTo', count }],
        span: { start: pos, end: r.pos },
        rule: ID,
      },
      pos: r.pos,
    };
  },
});

export const BASE_PT_EQUAL_STATIC_RULES = [STATIC_BASE_PT_EQUAL].map(quietly);
