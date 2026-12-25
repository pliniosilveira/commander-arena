/**
 * Effect rule of the Evasive Maneuvers deck (issue 218): an ability of a card that works from the command zone.
 */
import { pattern } from '../../combinators';
import type { IrNoun } from '../../ir/types';
import { defineRule, quietly, spanned } from '../registry';
import { type Clauses, makeClause } from './operands';

const ID = 'effect.put-self-from-command-zone';

/**
 * `effect.put-self-from-command-zone`: "put ~ onto the battlefield from the command zone" (Derevi, Empyrial Tactician; CR 113.6b, 400.7): the card of the ability, which must be
 * in the command zone, goes onto the battlefield; it is no cast. Only the lowering of an ordinary activated ability allows it, which then works from the command zone. Not read:
 * another card, another zone, tapped, "you may".
 */
export const EFFECT_PUT_SELF_FROM_COMMAND_ZONE = defineRule<Clauses>({
  id: ID,
  family: 'effect',
  leading: ['put'],
  cites: ['CR 113.6b (Abilities)', 'CR 400.7 (General)', 'CR 903.8 (Commander)'],
  examples: [
    'put ~ onto the battlefield from the command zone',
    'Put ~ onto the battlefield from the command zone',
  ],
  rejects: [
    'put ~ onto the battlefield from the command zone tapped',
    'put ~ onto the battlefield from your graveyard',
    'put ~ into your hand from the command zone',
    'put it onto the battlefield from the command zone',
    'you may put ~ onto the battlefield from the command zone',
  ],
  parse: (ctx, pos) => {
    const r = spanned(
      pattern(/put ~ onto the battlefield from the command zone(?![\p{L}\p{N}])(?!\s+tapped)/iu),
    )(ctx, pos);
    if (!r.ok) return r;
    const span = r.value.span;
    const objects: IrNoun = {
      kind: 'noun',
      det: 'self',
      filter: { raw: '~' },
      upTo: false,
      plural: false,
      other: false,
      span,
      rule: ID,
    };
    return {
      ok: true,
      value: [makeClause(ID, 'putSelfFromCommandZone', { objects }, span)],
      pos: r.pos,
    };
  },
});

export const COMMAND_ZONE_EFFECT_RULES = [quietly(EFFECT_PUT_SELF_FROM_COMMAND_ZONE)];
