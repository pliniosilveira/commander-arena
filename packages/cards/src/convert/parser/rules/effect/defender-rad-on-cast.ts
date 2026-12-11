/**
 * Effect rule of Nuka-Nuke Launcher: "until the end of defending player's next turn, that player gets two rad counters whenever they cast a spell" (CR 603.7, 603.7c, 500.1, 514.2,
 * 122.1i, 728.1). Read in the body of a triggered ability whose event has a defending player (an attack).
 */
import { fail, pattern } from '../../combinators';
import type { IrAmount } from '../../ir/types';
import { defineRule, spanned } from '../registry';
import { type Clauses, makeClause } from './operands';

const RULE = 'effect.defender-gets-rad-whenever-they-cast';

const NUMBERS: Readonly<Record<string, number>> = {
  a: 1,
  one: 1,
  two: 2,
  three: 3,
  four: 4,
  five: 5,
};

/**
 * `effect.defender-gets-rad-whenever-they-cast`: "until the end of defending player's next turn, that player gets two rad counters whenever they cast a spell" (CR 603.7, 603.7c: a delayed
 * triggered ability made as this resolves, about the player the effect names then; CR 500.1, 514.2: it ends with that player's next turn, this turn not counted; CR 122.1i: the player puts
 * the counters on themselves). The engine's `delayedCast` with `castBy` `defendingPlayer` and `gainRad` of the player who cast. Not read: another player ("you", "target player", "each
 * opponent"), another duration ("until end of turn", "your next turn"), another kind of counter, another event ("whenever they cast a creature spell", "whenever they draw a card"), a
 * number that is not a whole number written out, "that many", the clause without the duration.
 */
export const EFFECT_DEFENDER_GETS_RAD_WHENEVER_THEY_CAST = defineRule<Clauses>({
  id: RULE,
  family: 'effect',
  leading: ['until'],
  cites: [
    'CR 603.7 (Delayed Triggered Abilities)',
    'CR 603.7c (Delayed Triggered Abilities)',
    'CR 500.1 (Beginning of the Turn)',
    'CR 514.2 (Cleanup Step)',
    'CR 122.1i (Counters)',
    'CR 728.1 (Radiation)',
  ],
  examples: [
    "until the end of defending player's next turn, that player gets two rad counters whenever they cast a spell",
    'until the end of defending player’s next turn, that player gets three rad counters whenever they cast a spell',
    "until the end of defending player's next turn, that player gets a rad counter whenever they cast a spell",
  ],
  rejects: [
    "until the end of defending player's next turn, that player gets two rad counters",
    "until the end of defending player's next turn, you get two rad counters whenever they cast a spell",
    "until the end of defending player's next turn, that player gets two rad counters whenever they cast a creature spell",
    "until the end of defending player's next turn, that player gets two poison counters whenever they cast a spell",
    "until the end of defending player's next turn, that player gets that many rad counters whenever they cast a spell",
    "until the end of defending player's next turn, that player gets two rad counters whenever you cast a spell",
    "until the end of defending player's next turn, that player gets 0 rad counters whenever they cast a spell",
    "until the end of defending player's next turn, that player gets two rad counters whenever they cast a spell and",
    'until end of turn, that player gets two rad counters whenever they cast a spell',
    'until the end of your next turn, that player gets two rad counters whenever they cast a spell',
    "until the end of defending player's next turn, that player gets two rad counter whenever they cast a spell",
  ],
  parse: (ctx, pos) => {
    const r = spanned(
      pattern(
        /until the end of defending player['’]s next turn, that player gets (?:(a|one) rad counter|(two|three|four|five) rad counters) whenever they cast a spell(?![\p{L}\p{N}'’])(?!\s+and\b)/iu,
      ),
    )(ctx, pos);
    if (!r.ok) return fail(ctx, pos);
    const { span } = r.value;
    const word = (r.value.value[1] ?? r.value.value[2] ?? '').toLowerCase();
    const value = NUMBERS[word];
    if (value === undefined) return fail(ctx, pos);
    const amount: IrAmount = { kind: 'number', value, span };
    return {
      ok: true,
      value: [makeClause(RULE, 'defenderRadWheneverTheyCast', { amount }, span)],
      pos: r.pos,
    };
  },
});

export const DEFENDER_RAD_ON_CAST_EFFECT_RULES = [EFFECT_DEFENDER_GETS_RAD_WHENEVER_THEY_CAST];
