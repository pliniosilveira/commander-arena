/**
 * Trigger rule of Brotherhood Scribe (issue 124): "Whenever you get one or more {E} during your turn" (CR 107.14, 122.1, 603.2, 603.2c). The engine's `energyGained` trigger: once for each
 * getting of energy counters, however many counters it gives.
 */
import { choice, map, optional, pattern } from '../../combinators';
import type { IrNoun, IrTrigger } from '../../ir/types';
import { defineRule, quietly, spanned } from '../registry';
import { makeNoun } from './subjects';

const ID = 'trigger.energy-gained';

/**
 * `trigger.energy-gained`: "you get one or more {E}", "you get one or more {E} during your turn", "an opponent gets one or more {E}", "a player gets one or more {E}" (CR 107.14, 603.2c: one trigger
 * for each time energy counters are gotten, however many; the player is relative to the controller of the ability, and "during your turn" is a turn of the controller). Not read: a number of
 * {E} ("you get {E}{E}"), "one or more energy counters", another turn than "your turn", "each opponent", a trailing word.
 */
export const TRIGGER_ENERGY_GAINED = defineRule<IrTrigger>({
  id: ID,
  family: 'trigger',
  leading: ['you', 'an', 'a'],
  cites: [
    'CR 107.14 (Energy)',
    'CR 122.1 (Counters)',
    'CR 603.2 (Handling Triggered Abilities)',
    'CR 603.2c (Handling Triggered Abilities)',
  ],
  examples: [
    'you get one or more {E}',
    'you get one or more {E} during your turn',
    'an opponent gets one or more {E}',
    'a player gets one or more {E} during your turn',
  ],
  rejects: [
    'you get {E}{E}',
    'you get one or more {E} during an opponent’s turn',
    'you get one or more {E} during your turns',
    'you get one or more energy counters',
    'you gets one or more {E}',
    'an opponent get one or more {E}',
    'each opponent gets one or more {E}',
    'a creature gets one or more {E}',
    'you get one or more {E} or',
  ],
  parse: (ctx, pos) => {
    const who = spanned(
      choice(
        map(pattern(/you get one or more \{E\}(?![\p{L}\p{N}{])/iu), () => 'you' as const),
        map(
          pattern(/an opponent gets one or more \{E\}(?![\p{L}\p{N}{])/iu),
          () => 'opponent' as const,
        ),
        map(pattern(/a player gets one or more \{E\}(?![\p{L}\p{N}{])/iu), () => 'any' as const),
      ),
    )(ctx, pos);
    if (!who.ok) return who;
    const during = optional(
      pattern(/ during your turn(?![\p{L}\p{N}])(?!\s+or(?![\p{L}\p{N}]))/iu),
      null,
    )(ctx, who.pos);
    if (!during.ok) return during;
    const kind = who.value.value;
    const actor: IrNoun =
      kind === 'you'
        ? makeNoun(ID, who.value.span, 'you', { raw: 'you' })
        : makeNoun(ID, who.value.span, kind === 'opponent' ? 'eachOpponent' : 'eachPlayer', {
            raw: kind === 'opponent' ? 'an opponent' : 'a player',
          });
    return {
      ok: true,
      value: {
        kind: 'trigger',
        event: 'energyGained',
        actor,
        ...(during.value === null ? {} : { duringTurn: 'you' as const }),
        args: {},
        span: { start: pos, end: during.pos },
        rule: ID,
      },
      pos: during.pos,
    };
  },
});

export const ENERGY_GAINED_TRIGGER_RULES = [TRIGGER_ENERGY_GAINED].map(quietly);
