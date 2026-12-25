/**
 * Join forces (an ability word, CR 207.2c): "Starting with you, each player may pay any amount of mana." (Minds Aglow, Shared Trauma) and "each player starting with you may pay ..." (Mana-Charged Dragon). The sentence after it says what the
 * total buys ("..., where X is the total amount of mana paid this way"), and the lowering of the sentences reads the two as one engine `payTogether`.
 */
import { pattern } from '../../combinators';
import { defineRule, quietly } from '../registry';
import { type Clauses, makeClause } from './operands';

const RULE = 'effect.join-forces';

export const EFFECT_JOIN_FORCES = defineRule<Clauses>({
  id: RULE,
  family: 'effect',
  leading: ['starting', 'each'],
  cites: ['CR 207.2c (Text Box)', 'CR 118.1 (Costs)', 'CR 608.2c (Resolving Spells and Abilities)'],
  examples: [
    'starting with you, each player may pay any amount of mana',
    // Mana-Charged Dragon: the same offer with the start said after the players.
    'each player starting with you may pay any amount of mana',
  ],
  rejects: [
    'starting with you, each player may pay {1}',
    'starting with you, each player may pay any amount of life',
    'starting with you, each opponent may pay any amount of mana',
    'starting with the next opponent, each player may pay any amount of mana',
    'each player may pay any amount of mana',
    'starting with you, each player pays any amount of mana',
    'each player starting with the next opponent may pay any amount of mana',
    'each opponent starting with you may pay any amount of mana',
  ],
  parse: (ctx, pos) => {
    const r = pattern(
      /(?:starting with you, each player|each player starting with you) may pay any amount of mana(?![\p{L}\p{N}])/iu,
    )(ctx, pos);
    if (!r.ok) return r;
    return {
      ok: true,
      value: [makeClause(RULE, 'payTogether', {}, { start: pos, end: r.pos })],
      pos: r.pos,
    };
  },
});

export const JOIN_FORCES_EFFECT_RULES = [quietly(EFFECT_JOIN_FORCES)];
