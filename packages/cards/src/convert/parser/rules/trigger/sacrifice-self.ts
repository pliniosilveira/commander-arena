/**
 * Trigger rule of Ordeal of Nylea: "When you sacrifice this Aura" (CR 701.21a, 603.10a): the permanent with the ability is the one sacrificed, the ability looking back at it as it was
 * on the battlefield.
 */
import { choice, literal, map, satisfy, sequence } from '../../combinators';
import type { IrTrigger } from '../../ir/types';
import { defineRule, family, quietly, spanned } from '../registry';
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

/**
 * `trigger.enters-and-sacrifice-self`: "~ enters and when you sacrifice it" (Heaped Harvest, CR 603.2, 603.6a, 603.10a): one ability that two events cause, each by its own words
 * ("When ~ enters and when you sacrifice it, ..."). It lowers to one engine ability for each event, sharing the effect, as `trigger.enters-and-upkeep` does. "it" is the permanent
 * with the ability.
 */
export const TRIGGER_ENTERS_AND_SACRIFICE_SELF = quietly(
  defineRule<IrTrigger>({
    id: 'trigger.enters-and-sacrifice-self',
    family: 'trigger',
    leading: ['~'],
    cites: [
      'CR 603.2c (Handling Triggered Abilities)',
      'CR 603.6a (Handling Triggered Abilities)',
      'CR 701.21a (Sacrifice)',
    ],
    examples: ['~ enters and when you sacrifice it', '~ enters and when you sacrifice ~'],
    rejects: [
      '~ enters and whenever you sacrifice a permanent',
      '~ enters or when you sacrifice it',
      '~ enters and when an opponent sacrifices it',
      '~ enters and when you sacrifice another creature',
      '~ dies and when you sacrifice it',
      'another creature enters and when you sacrifice it',
    ],
    parse: (ctx, pos) => {
      const r = sequence(
        satisfy(
          family<IrTrigger>('trigger', { only: ['trigger.enters'] }),
          (t) => t.subject?.det === 'self',
        ),
        literal(' and when you sacrifice '),
        spanned(choice(literal('it'), literal('~'))),
      )(ctx, pos);
      if (!r.ok) return r;
      const [enters, , self] = r.value;
      const rule = 'trigger.enters-and-sacrifice-self';
      const sacrifice: IrTrigger = {
        kind: 'trigger',
        event: 'sacrifice',
        actor: makeNoun(rule, self.span, 'you', { raw: 'you' }),
        subject: makeNoun(rule, self.span, 'self', { raw: '~' }),
        selfSacrificed: true,
        args: {},
        span: { start: pos, end: r.pos },
        rule,
      };
      return {
        ok: true,
        value: { ...enters, span: { start: pos, end: r.pos }, rule, alternatives: [sacrifice] },
        pos: r.pos,
      };
    },
  }),
);

export const SACRIFICE_SELF_TRIGGER_RULES = [TRIGGER_SACRIFICE_SELF];
