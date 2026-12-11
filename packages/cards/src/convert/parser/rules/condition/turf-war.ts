/**
 * Condition of Turf War (CR 603.4, 109.4): "that player controls one or more lands with contested counters on them", the intervening "if" of a trigger about a player dealt combat damage.
 * What the engine can run is the lowering's business (`lower/conditions.ts`, `thatPlayerControlsAtLeast`).
 */
import { literal, map, type Parser, satisfy, sequence } from '../../combinators';
import type { IrCondition } from '../../ir/types';
import { quantity } from '../amount/index';
import { permanentPhrase, withoutZone } from '../noun/phrases';
import { defineRule, spanned } from '../registry';

const COUNT: Parser<number> = satisfy(quantity, (n) => n >= 1);

/**
 * `condition.that-player-controls-at-least`: "that player controls one or more lands with contested counters on them" (Turf War; CR 603.4, 109.4, 122.1): the player the event of the trigger
 * is about controls at least that many permanents of a plural kind that names no controller of its own. Not read: "at most", "fewer", a singular kind, "an opponent controls", "you
 * control", "each opponent controls", a missing "or more", a controller stated twice.
 */
export const CONDITION_THAT_PLAYER_CONTROLS_AT_LEAST = defineRule<IrCondition>({
  id: 'condition.that-player-controls-at-least',
  family: 'condition',
  leading: ['that'],
  cites: ['CR 603.4 (Triggered Abilities)', 'CR 109.4 (Objects)', 'CR 122.1 (Counters)'],
  examples: [
    'that player controls one or more lands with contested counters on them',
    'that player controls three or more creatures',
    'that player controls two or more nonbasic lands',
  ],
  rejects: [
    'that player controls one or more lands with contested counters on them.',
    'that player controls one or fewer lands',
    'that player controls one land with a contested counter on it',
    'that player controls one or more',
    'that player controls one or more land',
    'that player controls zero or more lands',
    'that player controls one or more lands you control',
    'that opponent controls one or more lands',
    'an opponent controls one or more lands',
    'that player controls more lands than you',
    'you control one or more lands',
  ],
  parse: (ctx, pos) => {
    const r = sequence(
      literal('that player controls '),
      spanned(COUNT),
      literal(' or more '),
      spanned(
        satisfy(
          map(permanentPhrase(true, 'all'), withoutZone),
          (filter) => filter.controller === undefined,
        ),
      ),
    )(ctx, pos);
    if (!r.ok) return r;
    const [, count, , kind] = r.value;
    const span = { start: pos, end: r.pos };
    return {
      ok: true,
      value: {
        kind: 'condition',
        test: {
          kind: 'thatPlayerControlsAtLeast',
          of: {
            kind: 'noun',
            det: 'each',
            filter: kind.value,
            upTo: false,
            plural: true,
            other: false,
            span: kind.span,
            rule: 'condition.that-player-controls-at-least',
          },
          count: count.value,
        },
        span,
        rule: 'condition.that-player-controls-at-least',
      },
      pos: r.pos,
    };
  },
});

export const TURF_WAR_CONDITION_RULES = [CONDITION_THAT_PLAYER_CONTROLS_AT_LEAST];
