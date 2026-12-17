/**
 * `effect.block-tax-this-turn`: "This turn, creatures can't block unless their controller pays {X} for each blocking creature they control." (War Cadence; CR 509.1c, 509.1d, 611.2a,
 * 611.2c): a continuous effect made as the ability resolves, read where blockers are declared for the rest of the turn; each creature declared as a blocker costs {X} to its controller,
 * the X of the ability fixed as it resolves. The engine's `blockTaxThisTurn`. Not read: another cost than {X}, another duration, "creatures you control", a tax on attacking.
 */
import { pattern } from '../../combinators';
import { defineRule } from '../registry';
import { type Clauses, makeClause } from './operands';

const ID = 'effect.block-tax-this-turn';

export const EFFECT_BLOCK_TAX_THIS_TURN = defineRule<Clauses>({
  id: ID,
  family: 'effect',
  leading: ['this'],
  cites: [
    'CR 509.1c (Declare Blockers Step)',
    'CR 509.1d (Declare Blockers Step)',
    'CR 611.2a (Continuous Effects)',
    'CR 611.2c (Continuous Effects)',
  ],
  examples: [
    "this turn, creatures can't block unless their controller pays {X} for each blocking creature they control",
    'this turn, creatures can’t block unless their controller pays {X} for each blocking creature they control',
  ],
  rejects: [
    "this turn, creatures can't block unless their controller pays {2} for each blocking creature they control",
    "this turn, creatures can't attack unless their controller pays {X} for each attacking creature they control",
    "this turn, creatures you control can't block unless their controller pays {X} for each blocking creature they control",
    "this turn, creatures can't block unless their controller pays {X}",
  ],
  parse: (ctx, pos) => {
    const r = pattern(
      /this turn, creatures can['’]t block unless their controller pays \{X\} for each blocking creature they control(?![\p{L}\p{N}])/iu,
    )(ctx, pos);
    if (!r.ok) return r;
    return {
      ok: true,
      value: [makeClause(ID, 'blockTaxThisTurn', {}, { start: pos, end: r.pos })],
      pos: r.pos,
    };
  },
});
