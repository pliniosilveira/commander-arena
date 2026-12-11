/**
 * Lowering of "Search your library for a basic land card. If evidence was collected, instead search your library for a creature or land card. Reveal that card, put it into your hand, then
 * shuffle." (Analyze the Pollen, CR 701.23, 701.59c, 608.2c). Same contract as effects.ts: each declares the engine features it needs and is checked before it runs.
 */
import type { Effect } from '@commander-arena/engine';
import type { IrClause, IrNoun } from '../ir/types';
import { arg, type Effects, failure } from './clauses';
import { SEARCH } from './effects-more';
import type { Lowering } from './types';

/**
 * The engine's `conditional` on `additionalCostPaid` (the face's optional collect evidence, CR 701.59c) between the two searches of the text, each one the search of a card of a kind that is
 * revealed, put into the hand and followed by a shuffle (the one `search` lowering reads them). The card found is "it" and "that card" for what follows.
 */
const SEARCH_INSTEAD_IF_EVIDENCE: Lowering<IrClause, Effects> = {
  head: 'searchInsteadIfEvidence',
  id: 'lower.search-instead-if-evidence',
  needs: ['effect:search', 'effect:conditional', 'condition:additionalCostPaid'],
  lower(clause, ctx) {
    const base = arg(clause, 'cards');
    const wider = arg(clause, 'alternative');
    if (base?.kind !== 'noun' || wider?.kind !== 'noun') return failure(clause);
    if (ctx.owner !== 'spell') return failure(clause);
    const one = (cards: IrNoun): Effect | undefined => {
      const searched = SEARCH.lower(
        {
          ...clause,
          verb: 'search',
          args: {
            cards,
            destinations: {
              kind: 'destinations',
              items: [
                {
                  kind: 'zoneSpec',
                  zone: 'hand',
                  whose: 'you',
                  count: 1,
                  span: clause.span,
                  rule: clause.rule,
                },
              ],
              span: clause.span,
              rule: clause.rule,
            },
            reveal: { kind: 'flag', value: true, span: clause.span, rule: clause.rule },
            shuffle: { kind: 'flag', value: true, span: clause.span, rule: clause.rule },
          },
        },
        ctx,
      );
      const [effect, ...rest] = searched.ok ? searched.value : [];
      return effect !== undefined && rest.length === 0 ? effect : undefined;
    };
    const otherwise = one(base);
    const instead = one(wider);
    if (otherwise === undefined || instead === undefined) return failure(clause);
    return {
      ok: true,
      value: [
        {
          kind: 'conditional',
          condition: { kind: 'additionalCostPaid' },
          effect: instead,
          else: otherwise,
        },
      ],
      rule: clause.rule,
    };
  },
};

export const SEARCH_INSTEAD_EVIDENCE_LOWERINGS: readonly Lowering<IrClause, Effects>[] = [
  SEARCH_INSTEAD_IF_EVIDENCE,
];
