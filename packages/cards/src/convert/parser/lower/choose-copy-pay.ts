/**
 * Lowering of Feather, Radiant Arbiter's trigger (CR 707.10, 707.10e): the engine's `copySpell.chooseAndPay`.
 */
import type { Effect } from '@commander-arena/engine';
import type { IrClause } from '../ir/types';
import { arg, type Effects, failure } from './clauses';
import type { Lowering } from './types';

/**
 * "You may choose any number of other creatures that spell could target and pay {2} for each of those creatures. If you do, for each of those creatures, copy that spell. The copy targets
 * that creature.": only in a trigger about a spell that was cast (the `triggerSubject`), whose source is a creature (so "other" leaves it out). Choosing none is the "you may".
 */
const COPY_CHOOSE_AND_PAY: Lowering<IrClause, Effects> = {
  head: 'copyChooseAndPay',
  id: 'lower.copy-choose-and-pay',
  needs: ['effect:copySpell', 'selector:copyChooseAndPay', 'selector:triggerSubject'],
  lower: (clause, ctx) => {
    const mana = arg(clause, 'mana');
    if (mana?.kind !== 'manaSpec' || mana.what.kind !== 'symbols') return failure(clause);
    if (!ctx.faceTypes.includes('creature')) return failure(clause);
    const effect: Effect = {
      kind: 'copySpell',
      spell: { kind: 'triggerSubject' },
      newTargets: 'no',
      chooseAndPay: {
        filter: { zone: 'battlefield', types: ['creature'], other: true },
        cost: mana.what.symbols,
      },
    };
    return { ok: true, value: [effect], rule: clause.rule };
  },
};

export const CHOOSE_COPY_PAY_LOWERINGS = [COPY_CHOOSE_AND_PAY];
