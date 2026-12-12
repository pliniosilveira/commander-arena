/**
 * Effect rule of "Add an amount of {B} equal to the sacrificed creature's mana value." (Illuminor Szeras, CR 106.1, 605.1a, 605.3b, 202.3, 701.21a): the fixed mana of one symbol, as many
 * times as the mana value of the permanent the cost of the ability sacrificed. The lowering (`lowerManaAbility`) reads it only as a mana ability whose cost sacrifices a kind of
 * permanent, the engine's `perSacrificedManaValue` production.
 */
import { literal, map, pattern, satisfy, sequence } from '../../combinators';
import type { IrAmount } from '../../ir/types';
import { defineRule, family, spanned } from '../registry';
import { type Clauses, single } from './operands';

const ID = 'effect.add-mana-sacrificed-mana-value';

/**
 * `effect.add-mana-sacrificed-mana-value`: "add an amount of {B} equal to the sacrificed creature's mana value" (CR 202.3: the mana value of the permanent as it was on the
 * battlefield, CR 113.7a; CR 605.3b: a mana ability resolves at once). One mana symbol of one type. Not read: another object's mana value ("its mana value", "that creature's"),
 * another amount, several symbols, a choice of colors, an amount of "mana" with no symbol, no "an amount of".
 */
export const EFFECT_ADD_MANA_SACRIFICED_MANA_VALUE = defineRule<Clauses>({
  id: ID,
  family: 'effect',
  leading: ['add'],
  cites: [
    'CR 106.1 (Mana)',
    'CR 202.3 (Mana Value)',
    'CR 605.3b (Mana Abilities)',
    'CR 701.21a (Sacrifice)',
    'CR 113.7a (Abilities)',
  ],
  examples: [
    "add an amount of {B} equal to the sacrificed creature's mana value",
    'add an amount of {G} equal to the mana value of the sacrificed permanent',
  ],
  rejects: [
    'add an amount of {B} equal to its mana value',
    "add an amount of {B} equal to that creature's mana value",
    "add an amount of {B}{B} equal to the sacrificed creature's mana value",
    "add an amount of mana equal to the sacrificed creature's mana value",
    "add an amount of {B} equal to the sacrificed creature's power",
    "add an amount of {B} equal to the sacrificed creature's mana value plus 1",
    "add {B} equal to the sacrificed creature's mana value",
    "add an amount of {B} or {R} equal to the sacrificed creature's mana value",
  ],
  parse: single(
    ID,
    satisfy(
      sequence(
        literal('add an amount of '),
        spanned(map(pattern(/\{([WUBRGC])\}(?= equal to )/iu), (m) => (m[1] ?? '').toUpperCase())),
        literal(' '),
        family<IrAmount>('amount', { only: ['amount.equal-to'] }),
      ),
      ([, , , amount]) => amount.kind === 'manaValueOf' && amount.of.det === 'sacrificed',
    ),
    ([, symbol, , amount]) => ({
      verb: 'addMana',
      args: {
        mana: {
          kind: 'manaSpec',
          what: { kind: 'symbols', symbols: [symbol.value] },
          span: symbol.span,
          rule: ID,
        },
        times: amount,
      },
    }),
  ),
});

export const ADD_MANA_SACRIFICED_VALUE_EFFECT_RULES = [EFFECT_ADD_MANA_SACRIFICED_MANA_VALUE];
