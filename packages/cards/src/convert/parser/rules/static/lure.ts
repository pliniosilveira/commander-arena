/**
 * Static statement of a lure (Treeshaker Chimera, CR 509.1c): "All creatures able to block ~ do so." Every creature that can block `~` must, as far as the maximum number of
 * requirements allows. The engine's `restriction` `mustBeBlockedByAll`.
 */
import { pattern } from '../../combinators';
import type { IrStatic } from '../../ir/types';
import { defineRule, quietly } from '../registry';
import { staticOf, subjectNoun } from './angels-words';

const ID = 'static.all-able-block-self';

/**
 * `static.all-able-block-self`: "All creatures able to block ~ do so." Not read: another span ("this turn"), "target creature", a condition, "creatures you control", a missing period.
 */
export const STATIC_ALL_ABLE_BLOCK_SELF = defineRule<IrStatic>({
  id: ID,
  family: 'static',
  leading: ['all'],
  cites: [
    'CR 509.1c (Declare Blockers Step)',
    'CR 509.1b (Declare Blockers Step)',
    'CR 604.1 (Handling Static Abilities)',
  ],
  examples: ['All creatures able to block ~ do so.'],
  rejects: [
    'All creatures able to block ~ do so',
    'All creatures able to block ~ this turn do so.',
    'All creatures able to block target creature do so.',
    'All creatures you control able to block ~ do so.',
    'All creatures able to block ~ do so if you control a Wizard.',
    'Creatures able to block ~ do so.',
    'All creatures able to block ~ and do so.',
  ],
  parse: (ctx, pos) => {
    const r = pattern(/all creatures able to block ~ do so\./iu)(ctx, pos);
    if (!r.ok) return r;
    return {
      ok: true,
      value: staticOf(
        ID,
        subjectNoun('self', '~', { start: pos, end: r.pos }, ID),
        [{ kind: 'restriction', restriction: 'mustBeBlockedByAll' }],
        pos,
        r.pos,
      ),
      pos: r.pos,
    };
  },
});

export const LURE_STATIC_RULES = [STATIC_ALL_ABLE_BLOCK_SELF].map(quietly);
