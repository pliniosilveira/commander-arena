/**
 * `effect.do-the-same-for`: "do the same for Aura cards" (Estrid, the Masked; CR 608.2c, 608.2d): the instruction before it, "Return all non-Aura enchantment cards from your graveyard to the
 * battlefield", is done again for the cards of another kind. Read only after that one instruction (the lowering says which), and only for "<type or Aura> cards".
 */
import { literal, map, pattern, sequence } from '../../combinators';
import type { IrNameArg } from '../../ir/types';
import { BOUNDARY } from '../noun/phrases';
import { defineRule, spanned } from '../registry';
import { type Clauses, single } from './operands';

const KIND = map(
  spanned(
    pattern(
      new RegExp(`(Aura|artifact|creature|enchantment|land|planeswalker) cards${BOUNDARY}`, 'iu'),
    ),
  ),
  ({ span, value }): IrNameArg => ({
    kind: 'name',
    name: value[1] ?? '',
    span,
    rule: 'effect.do-the-same-for',
  }),
);

export const EFFECT_DO_THE_SAME_FOR = defineRule<Clauses>({
  id: 'effect.do-the-same-for',
  family: 'effect',
  leading: ['do'],
  cites: [
    'CR 608.2c (Resolving Spells and Abilities)',
    'CR 608.2d (Resolving Spells and Abilities)',
  ],
  examples: ['do the same for Aura cards', 'do the same for creature cards'],
  rejects: [
    'do the same',
    'do the same for Aura',
    'do the same for Aura cards you control',
    'do the same for Auras',
    'do the same for Aura cards and',
    'do the same for each player',
    'do the same for Aura or creature cards',
  ],
  parse: single(
    'effect.do-the-same-for',
    sequence(literal('do the same for '), KIND),
    ([, kind]) => ({ verb: 'doTheSameFor', args: { kind } }),
  ),
});
