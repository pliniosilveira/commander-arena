/**
 * Lowering of Majestic Myriarch's keywords (CR 702, 613.1f, 611.2a, 608.2c): "~ gains flying until end of turn if you control a creature with flying. The same is true for ...".
 */
import type { Effect } from '@commander-arena/engine';
import type { IrClause } from '../ir/types';
import { grantedKeyword } from '../rules/keyword/vocabulary';
import { arg, type Effects, failure } from './clauses';
import type { Lowering } from './types';

/**
 * One `conditional` for each keyword, in the order of the text: when the controller controls a creature with the keyword (read as the instruction resolves, so a keyword another ability
 * gave before then counts, as the ruling says), the permanent itself gains it until end of turn. Only keywords without parameters, which `ObjectFilter.keywords` reads: a landwalk or a
 * protection is a family of variants and is not lowered (honest: unsupported).
 */
export const SELF_GAINS_KEYWORDS_IF_CONTROL: Lowering<IrClause, Effects> = {
  head: 'selfGainsKeywordsIfControl',
  id: 'lower.self-gains-keywords-if-control',
  needs: [
    'effect:conditional',
    'effect:grantKeyword',
    'condition:controlsAtLeast',
    'selector:keywords',
    'duration:untilEndOfTurn',
  ],
  lower(clause) {
    const words = arg(clause, 'keywords');
    if (words?.kind !== 'keywordList') return failure(clause);
    const effects: Effect[] = [];
    for (const name of words.names) {
      const keyword = grantedKeyword(name);
      if (keyword === undefined || Object.keys(keyword).length !== 1) return failure(clause);
      effects.push({
        kind: 'conditional',
        condition: {
          kind: 'controlsAtLeast',
          filter: { types: ['creature'], keywords: [keyword.kind] },
          count: 1,
        },
        effect: {
          kind: 'grantKeyword',
          objects: { kind: 'this' },
          keyword,
          duration: 'untilEndOfTurn',
        },
      });
    }
    return { ok: true, value: effects, rule: clause.rule };
  },
};

export const SELF_GAINS_KEYWORDS_LOWERINGS: readonly Lowering<IrClause, Effects>[] = [
  SELF_GAINS_KEYWORDS_IF_CONTROL,
];
