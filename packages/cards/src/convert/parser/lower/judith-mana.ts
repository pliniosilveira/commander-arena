/**
 * "Spells you cast this turn that are black and/or red cost {X} less to cast, where X is the amount of life you lost this turn." (Rowan, Scion of War; CR 601.2f, 118.7a, 611.2a, 514.2):
 * the engine's `playerSpellsCostLess` for the controller of the ability until end of turn, a spell of any of the colors listed, the amount read once as the effect resolves.
 */
import type { Color, Effect, ObjectFilter } from '@commander-arena/engine';
import { type IrClause, isIrAmount } from '../ir/types';
import { lowerAmount } from './amounts';
import { arg, type Effects, failure } from './clauses';
import { missingFeatures } from './features';
import type { Lowering } from './types';

const LETTERS: Readonly<Record<string, Color>> = {
  white: 'W',
  blue: 'U',
  black: 'B',
  red: 'R',
  green: 'G',
};

const COLORED_SPELLS_COST_LESS_THIS_TURN: Lowering<IrClause, Effects> = {
  head: 'coloredSpellsYouCastCostLessThisTurn',
  id: 'lower.colored-spells-you-cast-cost-less-this-turn',
  needs: ['effect:playerSpellsCostLess'],
  lower(clause, ctx) {
    const list = arg(clause, 'spells');
    const amount = arg(clause, 'amount');
    if (list?.kind !== 'typeList' || list.colors === undefined || list.colors.length === 0) {
      return failure(clause);
    }
    if (
      amount === undefined ||
      !isIrAmount(amount) ||
      (amount.kind === 'number' && amount.value < 1)
    ) {
      return failure(clause);
    }
    const blocked = missingFeatures(['effect:playerSpellsCostLess']);
    if (blocked.length > 0) return failure(clause, blocked);
    const colors: Color[] = [];
    for (const word of list.colors) {
      const letter = LETTERS[word];
      if (letter === undefined) return failure(clause);
      colors.push(letter);
    }
    const lowered = lowerAmount(amount, ctx, clause.rule);
    if (!lowered.ok) return lowered;
    const spells: ObjectFilter =
      colors.length === 1 ? { colors } : { anyOf: colors.map((c) => ({ colors: [c] })) };
    const effect: Effect = {
      kind: 'playerSpellsCostLess',
      player: { kind: 'you' },
      spells,
      amount: lowered.value,
      duration: 'endOfTurn',
    };
    return { ok: true, value: [effect], rule: clause.rule };
  },
};

export const JUDITH_MANA_LOWERINGS: readonly Lowering<IrClause, Effects>[] = [
  COLORED_SPELLS_COST_LESS_THIS_TURN,
];
