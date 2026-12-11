/**
 * Static rule of the Teenage Mutant Ninja Turtles Commander deck (Vigor): damage prevented before it is dealt to the other creatures the controller controls, with a counter
 * put on the creature for each point prevented.
 */
import { literal, type Parser, pattern, sequence } from '../../combinators';
import type { IrNoun, IrStatic } from '../../ir/types';
import { defineRule, family, quietly, spanned } from '../registry';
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

const ATTACHED: Parser<IrNoun> = family<IrNoun>('noun', { only: ['noun.attached-permanent'] });

/**
 * `static.prevent-to-attached-put-counters`: "If equipped creature would be dealt damage, prevent that damage and put that many +1/+1 counters on it." (Panther Habit; CR 615.1,
 * 615.5, 122.6, 120.3, 301.5, 303.4): all the damage of every event whose recipient is the permanent the Equipment or Aura is attached to is prevented, and the controller of the
 * Equipment or Aura puts as many counters on that permanent as the damage prevented. The engine's `preventDamageToThis` of the attached permanent with `countersPrevented`. Not read: another
 * recipient ("~", "you"), another counter or a counter with no kind, "that much" for "that many", a part left out, a trailing word, a condition.
 */
export const STATIC_PREVENT_TO_ATTACHED_PUT_COUNTERS = defineRule<IrStatic>({
  id: 'static.prevent-to-attached-put-counters',
  family: 'static',
  leading: ['if'],
  cites: [
    'CR 615.1 (Prevention Effects)',
    'CR 615.5 (Prevention Effects)',
    'CR 122.6 (Counters)',
    'CR 120.3 (Damage)',
    'CR 301.5 (Artifacts)',
    'CR 604.1 (Handling Static Abilities)',
  ],
  examples: [
    'If equipped creature would be dealt damage, prevent that damage and put that many +1/+1 counters on it.',
    'If enchanted creature would be dealt damage, prevent that damage and put that many -1/-1 counters on it.',
  ],
  rejects: [
    'If equipped creature would be dealt damage, prevent that damage and put that many +1/+1 counters on it',
    'If equipped creature would be dealt damage, prevent that damage.',
    'If equipped creature would be dealt damage, prevent that damage and put that many charge counters on it.',
    'If equipped creature would be dealt damage, prevent that damage and put that many counters on it.',
    'If equipped creature would be dealt damage, prevent that damage and put that much +1/+1 counters on it.',
    'If equipped creature would be dealt combat damage, prevent that damage and put that many +1/+1 counters on it.',
    'If equipped creatures would be dealt damage, prevent that damage and put that many +1/+1 counters on it.',
    'If ~ would be dealt damage, prevent that damage and put that many +1/+1 counters on it.',
    'If you would be dealt damage, prevent that damage and put that many +1/+1 counters on it.',
    'If equipped creature would be dealt damage, prevent that damage and put that many +1/+1 counters on it. Draw a card.',
  ],
  parse: (ctx, pos) => {
    const r = sequence(
      literal('if '),
      ATTACHED,
      literal(' would be dealt damage, prevent that damage and put that many '),
      pattern(/([+-]1\/[+-]1) counters on it(?![\p{L}\p{N}])/iu),
      literal('.'),
    )(ctx, pos);
    if (!r.ok) return r;
    const [, subject, , counter] = r.value;
    return {
      ok: true,
      value: {
        kind: 'static',
        subject,
        effects: [
          { kind: 'preventDamageToThis', scope: 'all', countersPrevented: counter[1] ?? '' },
        ],
        span: { start: pos, end: r.pos },
        rule: 'static.prevent-to-attached-put-counters',
      },
      pos: r.pos,
    };
  },
});

export const PREVENT_COUNTERS_STATIC_RULES = [
  quietly(STATIC_PREVENT_TO_OTHER_PUT_COUNTERS),
  quietly(STATIC_PREVENT_TO_ATTACHED_PUT_COUNTERS),
];
