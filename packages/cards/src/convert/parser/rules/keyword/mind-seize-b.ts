/**
 * The keyword line of the Mind Seize deck, group B (issue 239): "If ~ was kicked, it has split second." (Molten Disaster, CR 702.61a, 702.33d).
 */
import { map, pattern } from '../../combinators';
import type { IrKeyword } from '../../ir/types';
import { defineRule, node } from '../registry';

/**
 * `keyword.split-second-if-kicked`: the spell has split second when it was kicked. The engine's `splitSecond` with `onlyKicked`. Not read: another condition, another keyword, "this spell".
 */
export const KEYWORD_SPLIT_SECOND_IF_KICKED = defineRule<readonly IrKeyword[]>({
  id: 'keyword.split-second-if-kicked',
  family: 'keyword',
  leading: ['if'],
  cites: ['CR 702.61a (Split Second)', 'CR 702.33d (Kicker)'],
  examples: ['If ~ was kicked, it has split second.'],
  rejects: [
    'If ~ was kicked, it has flying.',
    'If ~ was not kicked, it has split second.',
    'If ~ was kicked, it has split second and can’t be countered.',
    'If ~ was bargained, it has split second.',
  ],
  parse: map(
    node<RegExpExecArray, IrKeyword>(
      'keyword.split-second-if-kicked',
      pattern(/if ~ was kicked, it has split second\./iu),
      () => ({ kind: 'keyword', name: 'split second', params: [], onlyKicked: true }),
    ),
    (keyword): readonly IrKeyword[] => [keyword],
  ),
});

export const MIND_SEIZE_B_KEYWORD_RULES = [KEYWORD_SPLIT_SECOND_IF_KICKED];
