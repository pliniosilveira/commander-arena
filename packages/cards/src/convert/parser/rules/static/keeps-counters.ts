/**
 * Static ability rule of the Devour for Power deck (Skullbriar, the Walking Grave): "Counters remain on ~ as it moves to any zone other than a player's hand or library." (CR 122.1,
 * 604.1). The engine's static `keepsCounters`.
 */
import { literal, pattern, sequence } from '../../combinators';
import type { IrStatic } from '../../ir/types';
import { defineRule, spanned } from '../registry';
import { staticOf, subjectNoun } from './angels-words';

/**
 * `static.keeps-counters`: "Counters remain on ~ as it moves to any zone other than a player's hand or library." (CR 122.1, 604.1): the permanent keeps its counters as it changes zones,
 * except to a hand or a library. Not read: another permanent, "a graveyard" or other zones listed, a counter kind ("+1/+1 counters remain"), a condition and a missing period.
 */
export const STATIC_KEEPS_COUNTERS = defineRule<IrStatic>({
  id: 'static.keeps-counters',
  family: 'static',
  leading: ['counters'],
  cites: ['CR 122.1 (Counters)', 'CR 604.1 (Handling Static Abilities)'],
  examples: [
    "Counters remain on ~ as it moves to any zone other than a player's hand or library.",
    'Counters remain on ~ as it moves to any zone other than a player’s hand or library.',
    "counters remain on ~ as it moves to any zone other than a player's hand or library.",
  ],
  rejects: [
    "Counters remain on ~ as it moves to any zone other than a player's hand or library",
    "Counters remain on creatures you control as they move to any zone other than a player's hand or library.",
    "+1/+1 counters remain on ~ as it moves to any zone other than a player's hand or library.",
    "Counters remain on ~ as it moves to any zone other than a player's hand.",
    'Counters remain on ~ as it moves to any zone.',
    "Counters remain on target creature as it moves to any zone other than a player's hand or library.",
    "Counters remain on ~ as it moves to any zone other than a player's hand or library as long as you control a Zombie.",
  ],
  parse: (ctx, pos) => {
    const r = sequence(
      pattern(/counters remain on /iu),
      spanned(literal('~')),
      pattern(/ as it moves to any zone other than a player['’]s hand or library\./iu),
    )(ctx, pos);
    if (!r.ok) return r;
    const [, self] = r.value;
    return {
      ok: true,
      value: staticOf(
        'static.keeps-counters',
        subjectNoun('self', '~', self.span, 'static.keeps-counters'),
        [{ kind: 'keepsCounters' }],
        pos,
        r.pos,
      ),
      pos: r.pos,
    };
  },
});

export const KEEPS_COUNTERS_STATIC_RULES = [STATIC_KEEPS_COUNTERS];
