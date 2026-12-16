/**
 * Lowerings of Kathril, Aspect Warper's keyword counters (CR 122.1b, 122.6, 608.2c, 608.2d): "Put a flying counter on any creature you control if a creature card in your graveyard has
 * flying. Repeat this process for first strike, ..." and "Then put a +1/+1 counter on ~ for each counter put on a creature this way."
 */
import { type Effect, KEYWORD_COUNTERS } from '@commander-arena/engine';
import type { IrClause } from '../ir/types';
import { arg, type Effects, failure } from './clauses';
import type { Lowering } from './types';

/**
 * One `conditional` for each keyword, in the order of the text: when a creature card in the controller's graveyard has the keyword (read as the instruction comes up, CR 608.2c), the
 * controller chooses a creature they control as the effect resolves (a `chooseObjects` with `automatic`, which asks nothing when only one creature can be chosen, CR 608.2d) and puts a counter of the
 * keyword's kind on it, whichever creature they chose for the keywords before. The keyword is the kind of counter CR 122.1b lets a counter be; a family that is no such kind (landwalk,
 * protection) is not lowered.
 */
export const KEYWORD_COUNTERS_GRAVEYARD: Lowering<IrClause, Effects> = {
  head: 'keywordCountersGraveyard',
  id: 'lower.keyword-counters-graveyard',
  needs: [
    'effect:conditional',
    'effect:sequence',
    'effect:chooseObjects',
    'effect:addCounters',
    'condition:cardsInGraveyard',
    'selector:keywords',
    'selector:chosen',
    'selector:chooseObjectsAutomatic',
  ],
  lower(clause) {
    const words = arg(clause, 'keywords');
    if (words?.kind !== 'keywordList') return failure(clause);
    const effects: Effect[] = [];
    for (const name of words.names) {
      const keyword = KEYWORD_COUNTERS[name];
      if (keyword === undefined) return failure(clause);
      const id = `keywordCounter${effects.length}`;
      effects.push({
        kind: 'conditional',
        condition: {
          kind: 'cardsInGraveyard',
          compare: { cmp: 'atLeast', value: 1 },
          filter: { types: ['creature'], keywords: [keyword.kind] },
        },
        effect: {
          kind: 'sequence',
          effects: [
            {
              kind: 'chooseObjects',
              id,
              filter: { zone: 'battlefield', types: ['creature'], controller: 'you' },
              count: 1,
              exactly: true,
              automatic: true,
            },
            {
              kind: 'addCounters',
              objects: { kind: 'chosen', id },
              counter: name,
              count: 1,
            },
          ],
        },
      });
    }
    return { ok: true, value: effects, rule: clause.rule };
  },
};

/**
 * "Then put a +1/+1 counter on ~ for each counter put on a creature this way": the counters the `addCounters` effects before it really put (a replacement or a prevention may change or stop
 * them), the engine's `thisWay` `countersPut`. Only after the instruction above (the validator wants an `addCounters` before it in the same sequence).
 */
export const COUNTER_ON_THIS_PER_COUNTER_PUT: Lowering<IrClause, Effects> = {
  head: 'counterOnThisPerCounterPut',
  id: 'lower.counter-on-this-per-counter-put',
  needs: ['effect:addCounters', 'amount:thisWay'],
  lower(clause) {
    return {
      ok: true,
      value: [
        {
          kind: 'addCounters',
          objects: { kind: 'this' },
          counter: '+1/+1',
          count: { kind: 'thisWay', what: 'countersPut' },
        },
      ],
      rule: clause.rule,
    };
  },
};

export const KEYWORD_COUNTERS_GRAVEYARD_LOWERINGS: readonly Lowering<IrClause, Effects>[] = [
  KEYWORD_COUNTERS_GRAVEYARD,
  COUNTER_ON_THIS_PER_COUNTER_PUT,
];
