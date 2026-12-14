/**
 * Effect rule of "Add an amount of {G} equal to the greatest power among creatures you control." (Bighorner Rancher, CR 106.1, 605.1a, 208.1): the fixed mana of one symbol, as many
 * times as the greatest power of a group, read as the ability is activated. The lowering (`lowerManaAbility`) reads it only as a mana ability, the engine's `fixed` production
 * counted `times`.
 */
import { literal, map, pattern, satisfy, sequence } from '../../combinators';
import type { IrAmount } from '../../ir/types';
import { defineRule, family, spanned } from '../registry';
import { type Clauses, single } from './operands';

const RULE = 'effect.add-mana-greatest-power';

/**
 * `effect.add-mana-greatest-power`: "add an amount of {G} equal to the greatest power among creatures you control" (CR 208.1: the power of each creature, 605.3b: a mana ability resolves
 * at once, 106.1: the mana of one type). One mana symbol of one type. Not read: another stat, the total instead of the greatest, another group, several symbols, an amount of "mana" with
 * no symbol, no "an amount of".
 */
export const EFFECT_ADD_MANA_GREATEST_POWER = defineRule<Clauses>({
  id: RULE,
  family: 'effect',
  leading: ['add'],
  cites: [
    'CR 106.1 (Mana)',
    'CR 208.1 (Power/Toughness)',
    'CR 605.1a (Mana Abilities)',
    'CR 605.3b (Mana Abilities)',
  ],
  examples: [
    'add an amount of {G} equal to the greatest power among creatures you control',
    'add an amount of {R} equal to the greatest power among creatures you control',
  ],
  rejects: [
    'add an amount of {G} equal to the greatest toughness among creatures you control',
    'add an amount of {G} equal to the total power of creatures you control',
    'add an amount of {G} equal to the greatest mana value among artifacts you control',
    'add an amount of {G}{G} equal to the greatest power among creatures you control',
    'add an amount of mana equal to the greatest power among creatures you control',
    'add an amount of {G}',
    'add {G} equal to the greatest power among creatures you control',
    'add an amount of {G} or {U} equal to the greatest power among creatures you control',
    'add an amount of {G} equal to the greatest power among creatures you control plus 1',
  ],
  parse: single(
    RULE,
    satisfy(
      sequence(
        literal('add an amount of '),
        spanned(map(pattern(/\{([WUBRGC])\}(?= equal to )/iu), (m) => (m[1] ?? '').toUpperCase())),
        literal(' '),
        family<IrAmount>('amount', { only: ['amount.equal-to'] }),
      ),
      ([, , , amount]) =>
        amount.kind === 'aggregate' &&
        amount.how === 'greatest' &&
        amount.stat === 'power' &&
        amount.asCast === undefined &&
        amount.also === undefined,
    ),
    ([, symbol, , amount]) => ({
      verb: 'addMana',
      args: {
        mana: {
          kind: 'manaSpec',
          what: { kind: 'symbols', symbols: [symbol.value] },
          span: symbol.span,
          rule: RULE,
        },
        times: amount,
      },
    }),
  ),
});

export const ADD_MANA_GREATEST_POWER_EFFECT_RULES = [EFFECT_ADD_MANA_GREATEST_POWER];
