/**
 * `effect.reveal-top-enters-with-total-mana-value`: "each player reveals the top card of their library. ~ enters with X +1/+1 counters on it, where X is the total mana value of all
 * cards revealed this way" (Naya Soulbeast's cast trigger; CR 701.20a, 202.3, 614.1c, 122.6): every player reveals the top card of their library as the trigger resolves, and the spell
 * this trigger is about remembers the counters its permanent will enter with (known from then on, as the ruling says). Two sentences the segmenter keeps together. The engine's
 * `revealTopCard` of every player, then `spellEntersWithCounters` of the total mana value of the cards `moved` names. Not read: another counter, another group of players, a stat other
 * than mana value.
 */
import { pattern } from '../../combinators';
import { defineRule } from '../registry';
import { type Clauses, makeClause } from './operands';

const ID = 'effect.reveal-top-enters-with-total-mana-value';

export const EFFECT_REVEAL_TOP_ENTERS_WITH_TOTAL_MANA_VALUE = defineRule<Clauses>({
  id: ID,
  family: 'effect',
  leading: ['each'],
  cites: [
    'CR 701.20a (Reveal)',
    'CR 202.3 (Mana Cost and Color)',
    'CR 614.1c (Replacement Effects)',
    'CR 122.6 (Counters)',
  ],
  examples: [
    'each player reveals the top card of their library. ~ enters with X +1/+1 counters on it, where X is the total mana value of all cards revealed this way',
  ],
  rejects: [
    'each player reveals the top card of their library',
    'each opponent reveals the top card of their library. ~ enters with X +1/+1 counters on it, where X is the total mana value of all cards revealed this way',
    'each player reveals the top card of their library. ~ enters with X -1/-1 counters on it, where X is the total mana value of all cards revealed this way',
    'each player reveals the top card of their library. ~ enters with X +1/+1 counters on it, where X is the total power of all cards revealed this way',
  ],
  parse: (ctx, pos) => {
    const r = pattern(
      /each player reveals the top card of their library\. ~ enters with X \+1\/\+1 counters on it, where X is the total mana value of all cards revealed this way(?![\p{L}\p{N}])/iu,
    )(ctx, pos);
    if (!r.ok) return r;
    return {
      ok: true,
      value: [makeClause(ID, 'revealTopEntersWithTotalManaValue', {}, { start: pos, end: r.pos })],
      pos: r.pos,
    };
  },
});
