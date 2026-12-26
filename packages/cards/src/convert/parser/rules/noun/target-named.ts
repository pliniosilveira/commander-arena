/**
 * "another target creature named Fenric" (The Curse of Fenric; CR 115.1, 201.2): a target permanent whose name is exactly the words after "named". The permanent is
 * read by `noun.target-permanent`; a name is one or more capitalised words.
 */
import { map, pattern, sequence } from '../../combinators';
import type { IrNoun } from '../../ir/types';
import { defineRule, family } from '../registry';

export const NOUN_TARGET_NAMED = defineRule<IrNoun>({
  id: 'noun.target-named',
  family: 'noun',
  leading: ['target', 'another'],
  cites: ['CR 115.1 (Targets)', 'CR 201.2 (Name)'],
  examples: ['another target creature named Fenric', 'target creature named Fenric'],
  rejects: [
    'another target creature named fenric',
    'another target creature',
    'a creature named Fenric',
  ],
  parse: map(
    sequence(
      family<IrNoun>('noun', { only: ['noun.target-permanent'] }),
      pattern(/ named (\p{Lu}[\p{L}'’-]*(?: \p{Lu}[\p{L}'’-]*)*)/u),
    ),
    ([noun, name]): IrNoun => ({
      ...noun,
      filter: { ...noun.filter, named: name[1] ?? '' },
      span: { start: noun.span.start, end: noun.span.end + name[0].length },
      rule: 'noun.target-named',
    }),
  ),
});
