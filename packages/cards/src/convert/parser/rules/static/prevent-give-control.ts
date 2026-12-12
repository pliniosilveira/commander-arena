/**
 * Static rule of the permanent whose damage hands it to an opponent (Khârn the Betrayer): "If damage would be dealt to ~, prevent that damage and an opponent of your choice
 * gains control of it."
 */
import { literal, pattern, sequence } from '../../combinators';
import type { IrStatic } from '../../ir/types';
import { defineRule, quietly, spanned } from '../registry';
import { staticOf, subjectNoun } from './angels-words';

/**
 * `static.prevent-damage-to-self-give-control`: "If damage would be dealt to ~, prevent that damage and an opponent of your choice gains control of it." (Khârn the Betrayer;
 * CR 615.1, 615.5, 613.1b, 611.2a): all the damage that would be dealt to the permanent is prevented, and the controller chooses an opponent who gains control of it, with no
 * duration. The engine's `preventDamageToThis` with `giveControlToOpponent`. Not read: another recipient, one kind of damage, another chooser or recipient of control, a limited
 * duration, a part left out, a trailing word.
 */
export const STATIC_PREVENT_DAMAGE_TO_SELF_GIVE_CONTROL = defineRule<IrStatic>({
  id: 'static.prevent-damage-to-self-give-control',
  family: 'static',
  leading: ['if'],
  cites: [
    'CR 615.1 (Prevention Effects)',
    'CR 615.5 (Prevention Effects)',
    'CR 613.1b (Layer 2)',
    'CR 604.1 (Handling Static Abilities)',
  ],
  examples: [
    'If damage would be dealt to ~, prevent that damage and an opponent of your choice gains control of it.',
  ],
  rejects: [
    'If damage would be dealt to ~, prevent that damage and an opponent of your choice gains control of it',
    'If damage would be dealt to ~, prevent that damage and target opponent gains control of it.',
    'If damage would be dealt to ~, prevent that damage and you gain control of it.',
    'If damage would be dealt to ~, prevent that damage and an opponent of your choice gains control of it until end of turn.',
    'If combat damage would be dealt to ~, prevent that damage and an opponent of your choice gains control of it.',
    'If damage would be dealt to another creature, prevent that damage and an opponent of your choice gains control of it.',
    'If damage would be dealt to ~, prevent that damage.',
    'If damage would be dealt to ~, prevent that damage and an opponent of your choice gains control of it. Draw a card.',
  ],
  parse: (ctx, pos) => {
    const id = 'static.prevent-damage-to-self-give-control';
    const r = sequence(
      literal('if damage would be dealt to '),
      spanned(literal('~')),
      pattern(
        /, prevent that damage and an opponent of your choice gains control of it(?![\p{L}\p{N}])/iu,
      ),
      literal('.'),
    )(ctx, pos);
    if (!r.ok) return r;
    const [, self] = r.value;
    return {
      ok: true,
      value: staticOf(
        id,
        subjectNoun('self', '~', self.span, id),
        [{ kind: 'preventDamageToThis', scope: 'all', giveControlToOpponent: true }],
        pos,
        r.pos,
      ),
      pos: r.pos,
    };
  },
});

export const PREVENT_GIVE_CONTROL_STATIC_RULES = [
  quietly(STATIC_PREVENT_DAMAGE_TO_SELF_GIVE_CONTROL),
];
