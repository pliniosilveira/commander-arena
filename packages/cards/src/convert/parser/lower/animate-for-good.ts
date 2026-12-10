/**
 * Lowerings of Druid Class's "target land you control becomes a creature with haste and \"~'s power and toughness are each equal to the number of lands you control.\" It's still a land"
 * (issue 895; CR 611.2a, 613.1d, 613.1f, 613.4a): no duration, so each effect lasts for as long as the permanent stays on the battlefield (the engine's `permanent`). The quoted
 * ability is `lower.gain-static-ability`'s.
 */
import type { IrClause } from '../ir/types';
import { grantedKeyword } from '../rules/keyword/vocabulary';
import { arg, type Effects, eachObject, failure } from './clauses';
import { missingFeatures } from './features';
import type { Lowering } from './types';

/** "Target land you control becomes a creature" for good: the engine's additive `setTypes` with `permanent`; the creature types and the other card types are left alone ("It's still a land"). */
export const BECOMES_CREATURE_FOR_GOOD: Lowering<IrClause, Effects> = {
  head: 'becomesCreatureForGood',
  id: 'lower.becomes-creature-for-good',
  needs: ['effect:setTypes'],
  lower(clause, ctx) {
    const types = arg(clause, 'types');
    if (types?.kind !== 'typeList' || types.additive !== true || types.subtypes.length > 0) {
      return failure(clause);
    }
    if (types.cardTypes?.join() !== 'creature') return failure(clause);
    return eachObject(clause, ctx, (objects) => ({
      kind: 'setTypes',
      objects,
      types: ['creature'],
      additive: true,
      duration: 'permanent',
    }));
  },
};

/** "... with haste" for good: the engine's `grantKeyword` with `permanent`, a keyword without parameters. */
export const GRANT_KEYWORD_FOR_GOOD: Lowering<IrClause, Effects> = {
  head: 'lastingKeyword',
  id: 'lower.grant-keyword-for-good',
  needs: ['effect:grantKeyword'],
  lower(clause, ctx) {
    const word = arg(clause, 'keyword');
    if (word?.kind !== 'keywordName' || word.protection !== undefined) return failure(clause);
    const keyword = grantedKeyword(word.name);
    if (keyword === undefined) return failure(clause);
    if (
      keyword.kind === 'afflict' ||
      keyword.kind === 'mobilize' ||
      keyword.kind === 'firebending' ||
      keyword.kind === 'landwalk'
    ) {
      const blocked = missingFeatures([`keyword:${keyword.kind}`]);
      if (blocked.length > 0) {
        return { ok: false, needs: blocked, at: clause.span, rule: clause.rule };
      }
    }
    return eachObject(clause, ctx, (objects) => ({
      kind: 'grantKeyword',
      objects,
      keyword,
      duration: 'permanent',
    }));
  },
};

export const ANIMATE_FOR_GOOD_LOWERINGS: readonly Lowering<IrClause, Effects>[] = [
  BECOMES_CREATURE_FOR_GOOD,
  GRANT_KEYWORD_FOR_GOOD,
];
