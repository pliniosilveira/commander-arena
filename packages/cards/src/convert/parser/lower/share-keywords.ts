/**
 * Lowering of Odric, Lunarch Marshal's sharing of keywords (CR 702, 613.1f, 611.2a, 611.2c, 608.2c): "creatures you control gain first strike until end of turn if a creature you control has
 * first strike. The same is true for flying, ...".
 */
import type { Effect } from '@commander-arena/engine';
import type { IrClause } from '../ir/types';
import { grantedKeyword } from '../rules/keyword/vocabulary';
import { arg, type Effects, failure } from './clauses';
import type { Lowering } from './types';

/**
 * One `conditional` for each keyword, in the order of the text: when the controller controls a creature with the keyword (read as the instruction resolves, so a keyword an earlier
 * instruction of the same ability gave counts, as the ruling says), each creature they control then (CR 611.2c) gains it until end of turn. Only keywords without parameters, which
 * `ObjectFilter.keywords` reads.
 */
export const SHARE_KEYWORDS: Lowering<IrClause, Effects> = {
  head: 'shareKeywords',
  id: 'lower.share-keywords',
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
          objects: {
            kind: 'each',
            filter: { zone: 'battlefield', types: ['creature'], controller: 'you' },
          },
          keyword,
          duration: 'untilEndOfTurn',
        },
      });
    }
    return { ok: true, value: effects, rule: clause.rule };
  },
};

export const SHARE_KEYWORDS_LOWERINGS: readonly Lowering<IrClause, Effects>[] = [SHARE_KEYWORDS];
