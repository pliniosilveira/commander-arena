/**
 * Amount rule of Dimension X Pizzasaur: "the number of counters among permanents you control" said on its own (no "equal to" before it), as the limit of "with mana value less than or
 * equal to ...".
 */
import { fail, literal, type Parser, pattern, sequence } from '../../combinators';
import type { IrAmount } from '../../ir/types';
import { defineRule, spanned } from '../registry';
import { counted } from './count';
import { COUNTERS_AMONG } from './value';

const ID = 'amount.number-of-counters-among';
const ID_EACH = 'amount.for-each-counter-among';

/**
 * `amount.number-of-counters-among`: "the number of counters among permanents you control", "the number of counters among creatures target player controls" (CR 122.1, 202.3, 608.2c: the
 * counters of every kind on the objects a group names, added together). The same amount `equal to ...` reads (the engine's `aggregate` of the stat `counters`), here bare, where the
 * mana value limit of a target reads it. Not read: "the number of counters" with no group, another word than "counters", "among" with no group.
 */
export const AMOUNT_NUMBER_OF_COUNTERS_AMONG = defineRule<IrAmount>({
  id: ID,
  family: 'amount',
  leading: ['the'],
  cites: [
    'CR 122.1 (Counters)',
    'CR 202.3 (Mana Value)',
    'CR 608.2c (Resolving Spells and Abilities)',
  ],
  examples: [
    'the number of counters among permanents you control',
    'the number of counters among creatures you control',
    'the number of counters among creatures target player controls',
  ],
  rejects: [
    'the number of counters',
    'the number of counters on permanents you control',
    'the number of counters among',
    'the number of +1/+1 counters among permanents you control',
    'the number of creatures among permanents you control',
    'equal to the number of counters among permanents you control',
  ],
  parse: COUNTERS_AMONG(ID),
});

/**
 * `amount.for-each-counter-among`: "for each +1/+1 counter among other creatures you control" (Ascendant Acolyte; CR 122.1, 614.12, 608.2c): the counters of one kind on the permanents
 * a plural group names, added together, one for each. The engine's `aggregate` of the stat `counters` with a `counter` kind. The kind is "+1/+1", "-1/-1" or a word ("charge"); a word
 * that names an object ("for each creature among ...") is no counter kind. Not read: no kind, a plural "counters", no group, "on" for "among", "for every".
 */
export const AMOUNT_FOR_EACH_COUNTER_AMONG = defineRule<IrAmount>({
  id: 'amount.for-each-counter-among',
  family: 'amount',
  leading: ['for'],
  cites: [
    'CR 122.1 (Counters)',
    'CR 614.12 (Replacement Effects)',
    'CR 608.2c (Resolving Spells and Abilities)',
  ],
  examples: [
    'for each +1/+1 counter among other creatures you control',
    'for each +1/+1 counter among creatures you control',
    'for each charge counter among artifacts you control',
  ],
  rejects: [
    'for each counter among creatures you control',
    'for each +1/+1 counters among creatures you control',
    'for each +1/+1 counter among',
    'for each +1/+1 counter on creatures you control',
    'for every +1/+1 counter among creatures you control',
    'for each creature among creatures you control',
    'for each +1/+1 counter among creature you control',
  ],
  parse: (() => {
    const group = counted(ID_EACH, true);
    const head = spanned(
      sequence(
        literal('for each '),
        pattern(/[+-]\d+\/[+-]\d+|[a-z]+/i),
        literal(' counter among '),
      ),
    );
    const parser: Parser<IrAmount> = (ctx, pos) => {
      const h = head(ctx, pos);
      if (!h.ok) return h;
      const name = h.value.value[1][0].toLowerCase();
      if (/^(?:creature|card|permanent|land|artifact|enchantment)$/.test(name)) {
        return fail(ctx, pos);
      }
      const of = group(ctx, h.pos);
      if (!of.ok) return of;
      return {
        ok: true,
        value: {
          kind: 'aggregate',
          how: 'total',
          stat: 'counters',
          counter: name,
          of: of.value,
          span: { start: pos, end: of.pos },
        },
        pos: of.pos,
      };
    };
    return parser;
  })(),
});

export const COUNTERS_AMONG_AMOUNT_RULES = [
  AMOUNT_NUMBER_OF_COUNTERS_AMONG,
  AMOUNT_FOR_EACH_COUNTER_AMONG,
];
