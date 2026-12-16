/**
 * Trigger rule of Ordeal of Nylea: "When you sacrifice this Aura" (CR 701.21a, 603.10a): the permanent with the ability is the one sacrificed, the ability looking back at it as it was
 * on the battlefield.
 */
import { literal, map, sequence } from '../../combinators';
import type { IrTrigger } from '../../ir/types';
import { defineRule, spanned } from '../registry';
import { makeNoun, youNoun } from './subjects';

/**
 * `trigger.sacrifice-self`: "you sacrifice ~" (the card's own name or "this Aura", "this creature" and the like, which normalisation turns into `~`). The controller of the ability
 * sacrifices the permanent itself. The engine's `permanentSacrificed` with `by: 'you'` and `self`. Not read: another player sacrificing it, "~ is sacrificed", another permanent,
 * "during your turn", "a" or "another" before the permanent.
 */
export const TRIGGER_SACRIFICE_SELF = defineRule<IrTrigger>({
  id: 'trigger.sacrifice-self',
  family: 'trigger',
  leading: ['you'],
  cites: ['CR 701.21a (Sacrifice)', 'CR 603.10a (Handling Triggered Abilities)'],
  examples: ['you sacrifice ~'],
  rejects: [
    'a player sacrifices ~',
    'an opponent sacrifices ~',
    '~ is sacrificed',
    'you sacrifice a permanent',
    'you sacrifice another creature',
    'you sacrifice ~ during your turn',
    'you sacrifice',
    'you sacrificed ~',
    'you sacrifice ~ or ~',
  ],
  parse: (ctx, pos) => {
    const r = sequence(
      youNoun('trigger.sacrifice-self'),
      literal(' sacrifice '),
      spanned(map(literal('~'), () => null)),
    )(ctx, pos);
    if (!r.ok) return r;
    const [actor, , self] = r.value;
    return {
      ok: true,
      value: {
        kind: 'trigger',
        event: 'sacrifice',
        actor,
        subject: makeNoun('trigger.sacrifice-self', self.span, 'self', { raw: '~' }),
        selfSacrificed: true,
        args: {},
        span: { start: pos, end: r.pos },
        rule: 'trigger.sacrifice-self',
      },
      pos: r.pos,
    };
  },
});

export const SACRIFICE_SELF_TRIGGER_RULES = [TRIGGER_SACRIFICE_SELF];
