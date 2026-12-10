/**
 * Lowering of the Klingon Fury deck, Concerted Effort: "Creatures you control gain flying until end of turn if a creature you control has flying. The same is true for fear, ..."
 * (CR 702.9, 702.14, 702.16, 611.2a, 611.2c, 613.1f).
 */
import type { Effect, Keyword } from '@commander-arena/engine';
import type { IrClause } from '../ir/types';
import { arg, type Effects, failure } from './clauses';
import type { Lowering } from './types';

const KINDS: Readonly<Record<string, Keyword['kind']>> = {
  flying: 'flying',
  fear: 'fear',
  'first strike': 'firstStrike',
  'double strike': 'doubleStrike',
  landwalk: 'landwalk',
  protection: 'protection',
  trample: 'trample',
  vigilance: 'vigilance',
};

/** The engine's `shareKeywords` of the creatures you control, with the keywords the sentences name. */
export const CREATURES_SHARE_KEYWORDS: Lowering<IrClause, Effects> = {
  head: 'creaturesShareKeywords',
  id: 'lower.creatures-share-keywords',
  needs: ['effect:shareKeywords'],
  lower(clause) {
    if (clause.optional) return failure(clause);
    const list = arg(clause, 'keywords');
    if (list?.kind !== 'keywordList') return failure(clause);
    const keywords: Keyword['kind'][] = [];
    for (const name of list.names) {
      const kind = KINDS[name];
      if (kind === undefined) return failure(clause);
      keywords.push(kind);
    }
    const effect: Effect = {
      kind: 'shareKeywords',
      objects: { kind: 'each', filter: { types: ['creature'], controller: 'you' } },
      keywords,
    };
    return { ok: true, value: [effect], rule: clause.rule };
  },
};
