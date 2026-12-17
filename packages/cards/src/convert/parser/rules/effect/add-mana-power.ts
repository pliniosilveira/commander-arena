/**
 * Effect rule of "Add an amount of {G} equal to ~'s power." (Marwyn, the Nurturer, CR 106.1, 605.1a, 208.1): the fixed mana of one symbol, as many times as the power of the
 * permanent itself. The lowering (`lowerManaAbility`) reads it only as a mana ability, the engine's `fixed` production counted `times` as it is activated.
 */
import { literal, map, pattern, satisfy, sequence } from '../../combinators';
import type { IrAmount } from '../../ir/types';
import { defineRule, family, spanned } from '../registry';
import { type Clauses, single } from './operands';

/**
 * `effect.add-mana-power`: "add an amount of {G} equal to ~'s power" (CR 208.1: the power of the permanent itself, read as the ability is activated; CR 605.3b: a mana
 * ability resolves at once). One mana symbol of one type. Not read: another object's power ("its power", "that creature's power"), another amount, several symbols, a
 * choice of colors, an amount of "mana" with no symbol, no "an amount of".
 */
export const EFFECT_ADD_MANA_POWER = defineRule<Clauses>({
  id: 'effect.add-mana-power',
  family: 'effect',
  leading: ['add'],
  cites: [
    'CR 106.1 (Mana)',
    'CR 208.1 (Power/Toughness)',
    'CR 605.1a (Mana Abilities)',
    'CR 605.3b (Mana Abilities)',
  ],
  examples: [
    "add an amount of {G} equal to ~'s power",
    "add an amount of {C} equal to ~'s power",
    "add an amount of {r} equal to ~'s power",
    // Tanuki Transplanter: "its" is the creature a trigger is about (the binding pass reads it).
    'add an amount of {G} equal to its power',
  ],
  rejects: [
    "add an amount of {G} equal to that creature's power",
    "add an amount of {G}{G} equal to ~'s power",
    "add an amount of mana equal to ~'s power",
    "add an amount of {G} equal to ~'s toughness",
    "add an amount of {G} equal to ~'s power plus 1",
    'add an amount of {G}',
    "add {G} equal to ~'s power",
    "add an amount of {G} or {U} equal to ~'s power",
  ],
  parse: single(
    'effect.add-mana-power',
    satisfy(
      sequence(
        literal('add an amount of '),
        spanned(map(pattern(/\{([WUBRGC])\}(?= equal to )/iu), (m) => (m[1] ?? '').toUpperCase())),
        literal(' '),
        family<IrAmount>('amount', { only: ['amount.power-of'] }),
      ),
      ([, , , amount]) =>
        amount.kind === 'powerOf' &&
        (amount.of.det === 'self' ||
          (amount.of.det === 'anaphor' && amount.of.filter.raw === 'it')),
    ),
    ([, symbol, , amount]) => ({
      verb: 'addMana',
      args: {
        mana: {
          kind: 'manaSpec',
          what: { kind: 'symbols', symbols: [symbol.value] },
          span: symbol.span,
          rule: 'effect.add-mana-power',
        },
        times: amount,
      },
    }),
  ),
});

export const ADD_MANA_POWER_EFFECT_RULES = [EFFECT_ADD_MANA_POWER];
