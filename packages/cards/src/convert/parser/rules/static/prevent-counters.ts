/**
 * Static rule of the Teenage Mutant Ninja Turtles Commander deck (Vigor): damage prevented before it is dealt to the other creatures the controller controls, with a counter
 * put on the creature for each point prevented.
 */
import { literal, sequence } from '../../combinators';
import type { IrStatic } from '../../ir/types';
import { defineRule, quietly, spanned } from '../registry';
import { staticOf, subjectNoun } from './angels-words';

/**
 * `static.prevent-to-other-put-counters`: "If damage would be dealt to another creature you control, prevent that damage. Put a +1/+1 counter on that creature for each 1 damage
 * prevented this way." (Vigor; CR 615.1, 615.5, 122.6, 120.3, 109.4): all the damage of every event whose recipient is a creature the controller controls, other than this one, from any
 * source, is prevented, and the controller puts a +1/+1 counter on that creature for each point of it. The engine's `preventDamageAround` with `dealtToYourOther` and
 * `countersPrevented`. Not read: this creature too ("a creature you control"), a recipient of another kind, another counter, another amount ("for each 2"), a part left out, a trailing word.
 */
export const STATIC_PREVENT_TO_OTHER_PUT_COUNTERS = defineRule<IrStatic>({
  id: 'static.prevent-to-other-put-counters',
  family: 'static',
  leading: ['if'],
  cites: [
    'CR 615.1 (Prevention Effects)',
    'CR 615.5 (Prevention Effects)',
    'CR 122.6 (Counters)',
    'CR 120.3 (Damage)',
    'CR 109.4 (Objects)',
    'CR 604.1 (Handling Static Abilities)',
  ],
  examples: [
    'If damage would be dealt to another creature you control, prevent that damage. Put a +1/+1 counter on that creature for each 1 damage prevented this way.',
  ],
  rejects: [
    'If damage would be dealt to another creature you control, prevent that damage. Put a +1/+1 counter on that creature for each 1 damage prevented this way',
    'If damage would be dealt to a creature you control, prevent that damage. Put a +1/+1 counter on that creature for each 1 damage prevented this way.',
    'If damage would be dealt to another creature, prevent that damage. Put a +1/+1 counter on that creature for each 1 damage prevented this way.',
    'If damage would be dealt to another creature you control, prevent that damage.',
    'If damage would be dealt to another creature you control, prevent that damage. Put a -1/-1 counter on that creature for each 1 damage prevented this way.',
    'If damage would be dealt to another creature you control, prevent that damage. Put a +1/+1 counter on that creature for each 2 damage prevented this way.',
    'If damage would be dealt to another creature you control, prevent that damage. Put a +1/+1 counter on that creature for each 1 damage prevented this way. Draw a card.',
  ],
  parse: (ctx, pos) => {
    const id = 'static.prevent-to-other-put-counters';
    const r = sequence(
      spanned(
        literal(
          'if damage would be dealt to another creature you control, prevent that damage. put a +1/+1 counter on that creature for each 1 damage prevented this way',
        ),
      ),
      literal('.'),
    )(ctx, pos);
    if (!r.ok) return r;
    const [found] = r.value;
    return {
      ok: true,
      value: staticOf(
        id,
        subjectNoun('self', '~', found.span, id),
        [
          {
            kind: 'preventDamageAround',
            scope: 'all',
            events: 'dealtToYourOther',
            recipients: { raw: 'creature', types: ['creature'] },
            countersPrevented: '+1/+1',
          },
        ],
        pos,
        r.pos,
      ),
      pos: r.pos,
    };
  },
});

export const PREVENT_COUNTERS_STATIC_RULES = [quietly(STATIC_PREVENT_TO_OTHER_PUT_COUNTERS)];
