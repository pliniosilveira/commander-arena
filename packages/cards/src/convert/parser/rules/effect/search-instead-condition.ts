/**
 * `effect.search-instead-if`: "Search your library for a Demon card, reveal it, put it into your hand, then shuffle. If there are four or more card types among cards in your
 * graveyard, instead search your library for any card, put it into your hand, then shuffle." (Demonic Counsel, delirium; CR 701.23, 608.2c): two whole searches, the second
 * made instead of the first when the condition holds as the spell resolves. Both searches are read by `effect.search`.
 */
import { literal, map, pattern, sequence } from '../../combinators';
import type { IrArg, IrCondition } from '../../ir/types';
import { defineRule, family } from '../registry';
import { type Clauses, single } from './operands';

const RULE = 'effect.search-instead-if';

const search = () => family<Clauses>('effect', { only: ['effect.search'] });

export const EFFECT_SEARCH_INSTEAD_IF = defineRule<Clauses>({
  id: RULE,
  family: 'effect',
  leading: ['search'],
  cites: ['CR 701.23 (Search)', 'CR 608.2c (Resolving Spells and Abilities)'],
  examples: [
    'search your library for a Demon card, reveal it, put it into your hand, then shuffle. If there are four or more card types among cards in your graveyard, instead search your library for any card, put it into your hand, then shuffle',
  ],
  rejects: [
    'search your library for a Demon card, reveal it, put it into your hand, then shuffle. If there are four or more card types among cards in your graveyard, search your library for any card, put it into your hand, then shuffle',
    'search your library for a Demon card, reveal it, put it into your hand, then shuffle. Instead search your library for any card, put it into your hand, then shuffle',
  ],
  parse: single(
    RULE,
    (ctx, pos) => {
      const head = sequence(
        search(),
        pattern(/\. if /iu),
        family<IrCondition>('condition'),
        literal(', instead '),
        map(search(), (c) => c),
      )(ctx, pos);
      if (!head.ok) return head;
      const [base, , condition, , wider] = head.value;
      return { ok: true, value: { base, condition, wider }, pos: head.pos };
    },
    ({ base, condition, wider }) => {
      const [first] = base;
      const [second] = wider;
      const args: Record<string, IrArg> = { condition };
      for (const [name, arg] of Object.entries(first?.args ?? {})) args[name] = arg;
      for (const [name, arg] of Object.entries(second?.args ?? {})) args[`alt_${name}`] = arg;
      return { verb: 'searchInsteadIf', args };
    },
  ),
});

export const SEARCH_INSTEAD_CONDITION_EFFECT_RULES = [EFFECT_SEARCH_INSTEAD_IF];
