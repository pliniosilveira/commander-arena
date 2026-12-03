/**
 * Static rules of group B of the Veloci-Ramp-Tor deck (issue 137): damage prevented before it is dealt to the other permanents of a kind that the controller controls.
 */
import { literal, pattern, sequence } from '../../combinators';
import type { IrStatic } from '../../ir/types';
import { WHAT_IT_IS } from '../condition/recursion';
import { defineRule, quietly, spanned } from '../registry';
import { staticOf, subjectNoun } from './angels-words';

/**
 * `static.prevent-all-but-to-other`: "If a source would deal damage to another Dinosaur you control, prevent all but 1 of that damage." (Temple Altisaur; CR 615.1, 120.3, 109.4, 604.1):
 * the damage of every event whose recipient is a permanent the controller controls, other than this one, that the words describe, is prevented but for the number of points named. The
 * engine's `preventDamageAround` with `dealtToYourOther` and `keep`. Not read: "all but 0", "a Dinosaur" (this one included), "you control" left out, a player, "this turn", a trailing word.
 */
export const STATIC_PREVENT_ALL_BUT_TO_OTHER = defineRule<IrStatic>({
  id: 'static.prevent-all-but-to-other',
  family: 'static',
  leading: ['if'],
  cites: [
    'CR 615.1 (Prevention Effects)',
    'CR 120.3 (Damage)',
    'CR 109.4 (Objects)',
    'CR 604.1 (Handling Static Abilities)',
  ],
  examples: [
    'If a source would deal damage to another Dinosaur you control, prevent all but 1 of that damage.',
    'If a source would deal damage to another creature you control, prevent all but 2 of that damage.',
  ],
  rejects: [
    'If a source would deal damage to another Dinosaur you control, prevent all but 1 of that damage',
    'If a source would deal damage to a Dinosaur you control, prevent all but 1 of that damage.',
    'If a source would deal damage to another Dinosaur, prevent all but 1 of that damage.',
    'If a source would deal damage to another Dinosaur you control, prevent all but 0 of that damage.',
    'If a source would deal damage to another Dinosaur you control, prevent all of that damage.',
    'If a source would deal damage to another Dinosaur you control, prevent all but 1 of that damage this turn.',
    'If a source would deal damage to you or a planeswalker you control, prevent all but 1 of that damage.',
  ],
  parse: (ctx, pos) => {
    const r = sequence(
      spanned(
        sequence(
          literal('if a source would deal damage to another '),
          WHAT_IT_IS,
          literal(' you control, prevent all but '),
          pattern(/([1-9]\d*)(?![\p{L}\p{N}])/u),
          literal(' of that damage'),
        ),
      ),
      literal('.'),
    )(ctx, pos);
    if (!r.ok) return r;
    const [found] = r.value;
    const [, recipients, , keepWords] = found.value;
    return {
      ok: true,
      value: staticOf(
        'static.prevent-all-but-to-other',
        subjectNoun('self', '~', found.span, 'static.prevent-all-but-to-other'),
        [
          {
            kind: 'preventDamageAround',
            scope: 'all',
            events: 'dealtToYourOther',
            recipients,
            keep: Number(keepWords[1]),
          },
        ],
        pos,
        r.pos,
      ),
      pos: r.pos,
    };
  },
});

export const VELOCI_B_STATIC_RULES = [quietly(STATIC_PREVENT_ALL_BUT_TO_OTHER)];
