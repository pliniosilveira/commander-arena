/**
 * "You may cast the discarded card without paying its mana cost" (Malcolm, Alluring Scoundrel; CR 608.2g, 701.9a): the card the discard before it put into a graveyard, cast as
 * the ability resolves. The binding pass marks that discard (`ir/fold-token.ts`); the lowering refuses the words without one.
 */
import { literal } from '../../combinators';
import { defineRule } from '../registry';
import { type Clauses, single } from './operands';

export const EFFECT_CAST_DISCARDED_CARD = defineRule<Clauses>({
  id: 'effect.cast-discarded-card',
  family: 'effect',
  leading: ['cast'],
  cites: ['CR 608.2g (Resolving Spells and Abilities)', 'CR 701.9a (Discard)'],
  examples: ['cast the discarded card without paying its mana cost'],
  rejects: [
    'cast the discarded card',
    'cast the discarded cards without paying their mana costs',
    'cast that card without paying its mana cost',
    'play the discarded card without paying its mana cost',
  ],
  parse: single(
    'effect.cast-discarded-card',
    literal('cast the discarded card without paying its mana cost'),
    () => ({ verb: 'castDiscarded', args: {} }),
  ),
});

export const CAST_DISCARDED_RULES = [EFFECT_CAST_DISCARDED_CARD];
