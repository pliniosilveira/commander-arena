/**
 * Effect rule of the Exit from Exile deck (Xenagos, the Reveler): "Add X mana in any combination of {R} and/or {G}, where X is the number of creatures you control." (CR 106.1b, 608.2d,
 * 107.3c). The lowering is `lower/add-mana-combination.ts`.
 */
import { pattern, satisfy, sequence } from '../../combinators';
import type { IrAmount, IrManaSpec } from '../../ir/types';
import { defineRule, family } from '../registry';
import { flag } from './dragons';
import { type Clauses, single } from './operands';

const ID = 'effect.add-mana-combination-of-two-colors';

/**
 * `effect.add-mana-combination-of-two-colors`: X mana, each of the first or the second color named, the player choosing how many of each as the effect resolves (CR 106.1b: mana is of
 * a color or colorless; CR 608.2d: the player chooses as it comes up), where X is a count of what the controller has. The engine's `addManaCombination`. Not read: a mana ability (the
 * words of a mana ability are `effect.add-mana`'s), two colors that are the same, a color that is not one of the five, a number in place of X, another way to say X.
 */
export const EFFECT_ADD_MANA_COMBINATION_OF_TWO_COLORS = defineRule<Clauses>({
  id: ID,
  family: 'effect',
  leading: ['add'],
  cites: [
    'CR 106.1b (Mana)',
    'CR 608.2d (Resolving Spells and Abilities)',
    'CR 107.3c (Variables)',
  ],
  examples: [
    'add X mana in any combination of {R} and/or {G}, where X is the number of creatures you control',
  ],
  rejects: [
    'add X mana in any combination of {R} and/or {R}, where X is the number of creatures you control',
    'add X mana in any combination of {R} and/or {C}, where X is the number of creatures you control',
    'add two mana in any combination of {R} and/or {G}, where X is the number of creatures you control',
    'add X mana in any combination of {R} and/or {G}',
    'add X mana in any combination of {R}, {G}, and/or {W}, where X is the number of creatures you control',
    'add X mana in any combination of {R} or {G}, where X is the number of creatures you control',
    'add X mana in any combination of colors, where X is the number of creatures you control',
  ],
  parse: single(
    ID,
    satisfy(
      sequence(
        pattern(
          /add X mana in any combination of \{([WUBRG])\} and\/or \{([WUBRG])\}, where X is /iu,
        ),
        family<IrAmount>('amount', { only: ['amount.number-of'] }),
      ),
      ([head]) => (head[1] ?? '').toUpperCase() !== (head[2] ?? '').toUpperCase(),
    ),
    ([head, amount]) => {
      const mana: IrManaSpec = {
        kind: 'manaSpec',
        what: {
          kind: 'symbols',
          symbols: [(head[1] ?? '').toUpperCase(), (head[2] ?? '').toUpperCase()],
        },
        span: amount.span,
        rule: ID,
      };
      return { verb: 'addManaCombination', args: { mana, amount } };
    },
  ),
});

const RESTRICTED_ID = 'effect.add-mana-combination-spells-stays';

/**
 * `effect.add-mana-combination-spells-stays`: "Add X mana in any combination of colors, where X is the total power of attacking creatures. Spend this mana only to cast spells. Until end of
 * turn, you don't lose this mana as steps and phases end." (Klauth, Unrivaled Ancient; CR 106.1b: each mana is one of the five colors, chosen as the effect resolves, CR 608.2d; CR 106.6:
 * the restriction; CR 500.5, 106.4: the mana stays until the turn ends). The three sentences are one instruction (`segment.ts` keeps them together). The engine's `addManaCombination` over the
 * five colors with `spendOnly` `anySpell` and `staysUntilEndOfTurn`. Not read: another restriction ("only to cast creature spells"), another duration, either sentence missing, a number in place
 * of X, an X that is not defined by "where X is".
 */
export const EFFECT_ADD_MANA_COMBINATION_SPELLS_STAYS = defineRule<Clauses>({
  id: RESTRICTED_ID,
  family: 'effect',
  leading: ['add'],
  cites: [
    'CR 106.1b (Mana)',
    'CR 106.6 (Mana)',
    'CR 500.5 (Beginning of Turn)',
    'CR 106.4 (Mana)',
    'CR 608.2d (Resolving Spells and Abilities)',
    'CR 107.3c (Variables)',
  ],
  examples: [
    "add X mana in any combination of colors, where X is the total power of attacking creatures. Spend this mana only to cast spells. Until end of turn, you don't lose this mana as steps and phases end",
    "add X mana in any combination of colors, where X is the number of creatures you control. Spend this mana only to cast spells. Until end of turn, you don't lose this mana as steps and phases end",
  ],
  rejects: [
    "add X mana in any combination of colors, where X is the total power of attacking creatures. Until end of turn, you don't lose this mana as steps and phases end",
    'add X mana in any combination of colors, where X is the total power of attacking creatures. Spend this mana only to cast spells',
    "add X mana in any combination of colors, where X is the total power of attacking creatures. Spend this mana only to cast creature spells. Until end of turn, you don't lose this mana as steps and phases end",
    "add X mana in any combination of colors, where X is the total power of attacking creatures. Spend this mana only to cast spells. Until your next turn, you don't lose this mana as steps and phases end",
    "add three mana in any combination of colors. Spend this mana only to cast spells. Until end of turn, you don't lose this mana as steps and phases end",
    "add X mana in any combination of colors. Spend this mana only to cast spells. Until end of turn, you don't lose this mana as steps and phases end",
    "add X mana of any one color, where X is the total power of attacking creatures. Spend this mana only to cast spells. Until end of turn, you don't lose this mana as steps and phases end",
  ],
  parse: single(
    RESTRICTED_ID,
    sequence(
      pattern(/add X mana in any combination of colors, /iu),
      family<IrAmount>('amount', { only: ['amount.where-x'] }),
      pattern(
        /\. spend this mana only to cast spells\. until end of turn, you don['’]t lose this mana as steps and phases end(?![\p{L}\p{N}])/iu,
      ),
    ),
    ([, amount]) => {
      const span = amount.span;
      const mana: IrManaSpec = {
        kind: 'manaSpec',
        what: { kind: 'anyCombinationX' },
        span,
        rule: RESTRICTED_ID,
      };
      return {
        verb: 'addManaCombination',
        args: {
          mana,
          amount,
          spendOnly: flag(RESTRICTED_ID, true, span),
          stays: flag(RESTRICTED_ID, true, span),
        },
      };
    },
  ),
});

export const ADD_MANA_COMBINATION_EFFECT_RULES = [
  EFFECT_ADD_MANA_COMBINATION_OF_TWO_COLORS,
  EFFECT_ADD_MANA_COMBINATION_SPELLS_STAYS,
];
