/**
 * Lowering of group 9 of the Undead Unleashed deck: "You may exile a creature card from among the cards milled this way. If you do, ~ becomes a copy of that card, except it has this ability."
 * (Shadow Kin): the engine's `becomeCopy` of this permanent, of the card the exile before it moved (`moved`, which `ctx.chosenExiled` says is the case), for good (`permanent`), with the
 * resolving ability among the copiable values (`withThisAbility`, CR 707.9b). The name and every other value are the card's own: the text keeps none.
 */
import type { Effect } from '@commander-arena/engine';
import type { IrClause } from '../ir/types';
import { type Effects, failure, operand } from './clauses';
import { missingFeatures } from './features';
import type { Lowering } from './types';

const BECOME_COPY_OF_THAT_CARD_KEEPING_ABILITY: Lowering<IrClause, Effects> = {
  head: 'becomeCopyOfThatCardKeepingAbility',
  id: 'lower.become-copy-of-that-card-keeping-ability',
  needs: ['effect:becomeCopy', 'selector:moved'],
  lower(clause, ctx) {
    const of = operand(clause, 'of');
    if (
      of?.kind !== 'noun' ||
      clause.args.thisAbility?.kind !== 'flag' ||
      ctx.owner !== 'ability'
    ) {
      return failure(clause);
    }
    // CR 608.2c, 400.7j: "that card" is the one card the exile before it moved; after any other instruction it names something this lowering does not know.
    if (of.det !== 'anaphor' || of.ref !== 'moved' || !ctx.chosenExiled) return failure(clause);
    const missing = missingFeatures(['selector:moved']);
    if (missing.length > 0) return { ok: false, needs: missing, at: of.span, rule: of.rule };
    const copy: Effect = {
      kind: 'becomeCopy',
      objects: { kind: 'this' },
      of: { kind: 'moved' },
      duration: 'permanent',
      withThisAbility: true,
    };
    return { ok: true, value: [copy], rule: clause.rule };
  },
};

export const UNDEAD_UNLEASHED_E_LOWERINGS: readonly Lowering<IrClause, Effects>[] = [
  BECOME_COPY_OF_THAT_CARD_KEEPING_ABILITY,
];
