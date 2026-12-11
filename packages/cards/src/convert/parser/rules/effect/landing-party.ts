/**
 * Effect rules of the Landing Party deck (Strange new worlds cards): instructions that read "the number of differently named lands you control" (CR 201.2). The lowerings are in
 * `lower/landing-party.ts`.
 */
import { pattern, sequence } from '../../combinators';
import type { IrAmount } from '../../ir/types';
import { defineRule, family } from '../registry';
import { type Clauses, makeClause } from './operands';

const PUT_ID = 'effect.put-creature-or-spacecraft-from-hand-with-counters';

/**
 * `effect.put-creature-or-spacecraft-from-hand-with-counters`: "you may put a creature or Spacecraft card from your hand onto the battlefield. It enters with X additional +1/+1 counters
 * on it if it's a creature and X additional charge counters on it if it's a Spacecraft, where X is the number of differently named lands you control." (Chief Montgomery Scott; CR 608.2d,
 * 110.2a, 122.6, 614.1c, 201.2): the two sentences are one instruction, kept together by the segmenter. The player may choose none or one card; the permanent enters under their control
 * with the counters of each kind its types call for, X read once as the instruction runs. The engine's `moveToZone` of an optional `choose` from the hand with `withCountersAmount`. Not read:
 * another kind of card, another kind of counter, another amount, "tapped", another zone.
 */
export const EFFECT_PUT_CREATURE_OR_SPACECRAFT_FROM_HAND_WITH_COUNTERS = defineRule<Clauses>({
  id: PUT_ID,
  family: 'effect',
  leading: ['you', 'put'],
  cites: [
    'CR 608.2d (Resolving Spells and Abilities)',
    'CR 110.2a (Permanents)',
    'CR 122.6 (Counters)',
    'CR 614.1c (Replacement Effects)',
    'CR 201.2 (Name)',
  ],
  examples: [
    "you may put a creature or Spacecraft card from your hand onto the battlefield. It enters with X additional +1/+1 counters on it if it's a creature and X additional charge counters on it if it's a Spacecraft, where X is the number of differently named lands you control",
    'you may put a creature or Spacecraft card from your hand onto the battlefield. It enters with X additional +1/+1 counters on it if it’s a creature and X additional charge counters on it if it’s a Spacecraft, where X is the number of differently named lands you control',
  ],
  rejects: [
    'you may put a creature or Spacecraft card from your hand onto the battlefield',
    "you may put a creature or Spacecraft card from your hand onto the battlefield. It enters with X additional +1/+1 counters on it if it's a creature and X additional charge counters on it if it's a Spacecraft, where X is the number of lands you control",
    "you may put a creature or Vehicle card from your hand onto the battlefield. It enters with X additional +1/+1 counters on it if it's a creature and X additional charge counters on it if it's a Spacecraft, where X is the number of differently named lands you control",
    "you may put a creature or Spacecraft card from your hand onto the battlefield tapped. It enters with X additional +1/+1 counters on it if it's a creature and X additional charge counters on it if it's a Spacecraft, where X is the number of differently named lands you control",
    "you may put a creature or Spacecraft card from your graveyard onto the battlefield. It enters with X additional +1/+1 counters on it if it's a creature and X additional charge counters on it if it's a Spacecraft, where X is the number of differently named lands you control",
    "you may put a creature or Spacecraft card from your hand onto the battlefield. It enters with X additional +1/+1 counters on it if it's a creature and X additional time counters on it if it's a Spacecraft, where X is the number of differently named lands you control",
    "put a creature or Spacecraft card from your hand onto the battlefield. It enters with X additional +1/+1 counters on it if it's a creature and X additional charge counters on it if it's a Spacecraft, where X is the number of differently named lands you control",
    "you may put a creature or Spacecraft card from your hand onto the battlefield. It enters with X additional +1/+1 counters on it if it's a creature and X additional charge counters on it if it's a Spacecraft, where X is the number of differently named lands you control, then draw a card",
  ],
  parse: (ctx, pos) => {
    const r = sequence(
      pattern(
        /you may put a creature or Spacecraft card from your hand onto the battlefield\. it enters with X additional \+1\/\+1 counters on it if it['’]s a creature and X additional charge counters on it if it['’]s a Spacecraft, where X is /iu,
      ),
      family<IrAmount>('amount', { only: ['amount.number-of-different-names'] }),
      pattern(/(?!\s*,\s*then\b)(?![\p{L}\p{N}])/u),
    )(ctx, pos);
    if (!r.ok) return r;
    return {
      ok: true,
      value: [
        makeClause(
          PUT_ID,
          'putFromHandWithCounters',
          { limit: r.value[1] },
          { start: pos, end: r.pos },
        ),
      ],
      pos: r.pos,
    };
  },
});

export const LANDING_PARTY_EFFECT_RULES = [
  EFFECT_PUT_CREATURE_OR_SPACECRAFT_FROM_HAND_WITH_COUNTERS,
];
