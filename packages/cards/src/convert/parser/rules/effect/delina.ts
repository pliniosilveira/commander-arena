/**
 * `effect.roll-for-copy-token`: the whole of Delina's attack ability: "choose target creature you control, then roll a d20" and its two rows (CR 115.1, 706.2, 706.3a, 707.9b,
 * 508.4). The rows are sentences here (`normalize.ts` writes a results table that way). Read as one instruction, as the second row runs the whole table again.
 */
import { pattern } from '../../combinators';
import type { IrNoun } from '../../ir/types';
import { defineRule, spanned } from '../registry';
import { type Clauses, makeClause } from './operands';

const TEXT =
  /choose target creature you control, then roll a d20\. If the result is 1 to 14, create a tapped and attacking token that['’]s a copy of that creature, except it['’]s not legendary and it has "At end of combat, exile ~\." If the result is 15 to 20, create one of those tokens\. You may roll again(?![\p{L}\p{N}])/iu;

export const EFFECT_ROLL_FOR_COPY_TOKEN = defineRule<Clauses>({
  id: 'effect.roll-for-copy-token',
  family: 'effect',
  leading: ['choose'],
  cites: [
    'CR 115.1 (Targets)',
    'CR 706.2 (Rolling a Die)',
    'CR 706.3a (Rolling a Die)',
    'CR 707.9b (Copying Objects)',
    'CR 508.4 (Declare Attackers Step)',
  ],
  examples: [
    'choose target creature you control, then roll a d20. If the result is 1 to 14, create a tapped and attacking token that\'s a copy of that creature, except it\'s not legendary and it has "At end of combat, exile ~." If the result is 15 to 20, create one of those tokens. You may roll again',
  ],
  rejects: [
    'choose target creature you control, then roll a d20',
    'choose target creature you control, then roll a d6. If the result is 1 to 14, create a tapped and attacking token that\'s a copy of that creature, except it\'s not legendary and it has "At end of combat, exile ~." If the result is 15 to 20, create one of those tokens. You may roll again',
    'choose target creature, then roll a d20. If the result is 1 to 14, create a tapped and attacking token that\'s a copy of that creature, except it\'s not legendary and it has "At end of combat, exile ~." If the result is 15 to 20, create one of those tokens. You may roll again',
    "choose target creature you control, then roll a d20. If the result is 1 to 14, create a tapped and attacking token that's a copy of that creature, except it's not legendary. If the result is 15 to 20, create one of those tokens. You may roll again",
  ],
  parse: (ctx, pos) => {
    const r = spanned(pattern(TEXT))(ctx, pos);
    if (!r.ok) return r;
    const span = r.value.span;
    const target: IrNoun = {
      kind: 'noun',
      det: 'target',
      filter: { types: ['creature'], controller: 'you', raw: 'target creature you control' },
      upTo: false,
      plural: false,
      other: false,
      span,
      rule: 'effect.roll-for-copy-token',
    };
    return {
      ok: true,
      value: [makeClause('effect.roll-for-copy-token', 'rollForCopyToken', { target }, span)],
      pos: r.pos,
    };
  },
});
