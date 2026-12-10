/**
 * Effect rule of the Fantastic Four deck (Ultimate Nullification): "Exile all creatures and graveyards." (CR 701.13, 404.1, 406.1).
 */
import { literal, pattern, sequence } from '../../combinators';
import type { IrNoun } from '../../ir/types';
import { defineRule, family, spanned } from '../registry';
import { type Clauses, makeClause } from './operands';

const RULE = 'effect.exile-all-and-graveyards';

/**
 * `effect.exile-all-and-graveyards`: "exile all creatures and graveyards" (CR 701.13, 404.1, 608.2c): two exile instructions of one sentence, the group of permanents and every
 * graveyard, each fixed as the effect resolves. The group is one `noun.all-permanents` phrase ("all creatures", "all nonland permanents"). Not read: a single graveyard, "and its
 * graveyard", a target, a missing "all", other words after "graveyards".
 */
export const EFFECT_EXILE_ALL_AND_GRAVEYARDS = defineRule<Clauses>({
  id: RULE,
  family: 'effect',
  leading: ['exile'],
  cites: [
    'CR 701.13 (Exile)',
    'CR 404.1 (Graveyard)',
    'CR 608.2c (Resolving Spells and Abilities)',
  ],
  examples: ['exile all creatures and graveyards', 'exile all nonland permanents and graveyards'],
  rejects: [
    'exile all creatures and graveyard',
    'exile all creatures and its graveyard',
    'exile target creature and graveyards',
    'exile creatures and graveyards',
    'exile all creatures and graveyards and draw a card',
    'exile all graveyards',
    'exile all creatures and all graveyards',
  ],
  parse: (ctx, pos) => {
    const r = sequence(
      literal('exile '),
      family<IrNoun>('noun', { only: ['noun.all-permanents'] }),
      spanned(pattern(/ and graveyards(?![\p{L}\p{N}])/iu)),
    )(ctx, pos);
    if (!r.ok) return r;
    const [, group, tail] = r.value;
    const graveyards: IrNoun = {
      kind: 'noun',
      det: 'each',
      filter: { zone: 'graveyard', card: true, raw: 'graveyards' },
      upTo: false,
      plural: true,
      other: false,
      span: tail.span,
      rule: RULE,
    };
    const first = makeClause(RULE, 'exile', { objects: group }, group.span);
    const second = makeClause(RULE, 'exile', { objects: graveyards }, tail.span);
    return { ok: true, value: [{ ...first, connector: 'and' }, second], pos: r.pos };
  },
});
