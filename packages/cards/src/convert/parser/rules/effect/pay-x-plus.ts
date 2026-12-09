/**
 * Effect rule of Flameblast Dragon (deck support issue 157): the offer "you may pay {X}{R}" whose "If you do, ..." after it reads X.
 *
 * - `effect.pay-x-plus`: "pay {X}{R}" (CR 107.3f, 118.1, 608.2c): an offer of a payment of any number of generic mana, the number being X, and one fixed mana cost besides it. The lowering
 *   of the sentences reads the offer and the "If you do" after it as one engine `payAnyAmount` with `plus`; anywhere else it is read and not run.
 */
import { pattern } from '../../combinators';
import { BOUNDARY } from '../noun/phrases';
import { defineRule, quietly, spanned } from '../registry';
import { type Clauses, makeClause } from './operands';

const ID = 'effect.pay-x-plus';

/** `effect.pay-x-plus`: "pay {X}" followed by numbers and colors, with nothing after the cost. */
export const EFFECT_PAY_X_PLUS = defineRule<Clauses>({
  id: ID,
  family: 'effect',
  leading: ['pay'],
  cites: [
    'CR 107.3f (Numbers and Symbols)',
    'CR 118.1 (Costs)',
    'CR 608.2c (Resolving Spells and Abilities)',
  ],
  examples: ['pay {X}{R}', 'Pay {X}{R}', 'pay {X}{2}{G}', 'pay {X}{U}{U}'],
  rejects: [
    'pay {X}',
    'pay {X}{X}{R}',
    'pay {X}{X}',
    'pay {R}{X}',
    'pay {X}{R/G}',
    'pay {X}{R} and draw a card',
    'pay {X}{R}, where X is the number of Dragons you control',
    'pay X{R}',
    'pay {X} {R}',
    'pay {X}{R}.',
  ],
  parse: (ctx, pos) => {
    const r = spanned(
      pattern(
        new RegExp(`pay \\{X\\}((?:\\{(?:\\d+|[WUBRGC])\\})+)${BOUNDARY}(?!\\{|,| and\\b)`, 'iu'),
      ),
    )(ctx, pos);
    if (!r.ok) return r;
    const { span } = r.value;
    const symbols = [...(r.value.value[1] ?? '').matchAll(/\{([^}]+)\}/gu)].map((m) => m[1] ?? '');
    return {
      ok: true,
      value: [
        makeClause(
          ID,
          'payXPlus',
          { mana: { kind: 'manaSpec', what: { kind: 'symbols', symbols }, span, rule: ID } },
          span,
        ),
      ],
      pos: r.pos,
    };
  },
});

export const PAY_X_PLUS_EFFECT_RULES = [EFFECT_PAY_X_PLUS].map(quietly);
