/**
 * Effect rule of the Blame Game deck (Feather, Radiant Arbiter): the three sentences of its trigger, kept together by `joinLookAtTop` in `segment.ts`.
 */
import { fail, pattern } from '../../combinators';
import type { IrManaSpec } from '../../ir/types';
import { defineRule } from '../registry';
import { type Clauses, makeClause } from './operands';

const ID = 'effect.choose-creatures-pay-copy-spell';

/**
 * `effect.choose-creatures-pay-copy-spell`: "you may choose any number of other creatures that spell could target and pay {2} for each of those creatures. If you do, for each of those
 * creatures, copy that spell. The copy targets that creature." (Feather, Radiant Arbiter; CR 707.10, 707.10e, 115.3, 118.3): the controller of a trigger about a spell that was cast chooses
 * none, some or all of the other creatures a copy of it could target, pays the mana once for each, and a copy of the spell is made for each, aimed at that creature alone. The engine's
 * `copySpell.chooseAndPay`. Not read: another number or kind of permanent, "a creature", a cost that is not mana, a different second or third sentence, "choose new targets".
 */
export const EFFECT_CHOOSE_CREATURES_PAY_COPY_SPELL = defineRule<Clauses>({
  id: ID,
  family: 'effect',
  leading: ['you', 'choose'],
  cites: [
    'CR 707.10 (Copying Objects)',
    'CR 707.10e (Copying Objects)',
    'CR 115.3 (Targets)',
    'CR 118.3 (Costs)',
  ],
  examples: [
    'you may choose any number of other creatures that spell could target and pay {2} for each of those creatures. If you do, for each of those creatures, copy that spell. The copy targets that creature',
    'choose any number of other creatures that spell could target and pay {2} for each of those creatures. If you do, for each of those creatures, copy that spell. The copy targets that creature',
    'you may choose any number of other creatures that spell could target and pay {1}{W} for each of those creatures. If you do, for each of those creatures, copy that spell. The copy targets that creature',
  ],
  rejects: [
    'you may choose any number of other creatures that spell could target and pay {2} for each of those creatures',
    'you may choose any number of creatures that spell could target and pay {2} for each of those creatures. If you do, for each of those creatures, copy that spell. The copy targets that creature',
    'you may choose any number of other permanents that spell could target and pay {2} for each of those creatures. If you do, for each of those creatures, copy that spell. The copy targets that creature',
    'you may choose any number of other creatures that spell could target and pay 2 life for each of those creatures. If you do, for each of those creatures, copy that spell. The copy targets that creature',
    'you may choose any number of other creatures that spell could target and pay {2} for each of those creatures. If you do, for each of those creatures, copy that spell. You may choose new targets for the copy',
    'you may choose any number of other creatures that spell could target and pay {2} for each of those creatures. If you do, copy that spell. The copy targets that creature',
    'you may choose any number of other creatures that spell could target and pay {2} for each of those creatures. If you do, for each of those creatures, copy that spell. The copy targets that creature and',
  ],
  parse: (ctx, pos) => {
    const head = pattern(
      /(?:you may )?choose any number of other creatures that spell could target and pay ((?:\{(?:\d+|[WUBRGC])\})+) for each of those creatures\. if you do, for each of those creatures, copy that spell\. the copy targets that creature(?![\p{L}\p{N}'’])/iu,
    )(ctx, pos);
    if (!head.ok) return fail(ctx, pos);
    const symbols = [...(head.value[1] ?? '').matchAll(/\{([^}]+)\}/gu)].map((m) =>
      (m[1] ?? '').toUpperCase(),
    );
    const span = { start: pos, end: head.pos };
    const mana: IrManaSpec = {
      kind: 'manaSpec',
      what: { kind: 'symbols', symbols },
      span,
      rule: ID,
    };
    return {
      ok: true,
      value: [makeClause(ID, 'copyChooseAndPay', { mana }, span)],
      pos: head.pos,
    };
  },
});

export const CHOOSE_COPY_PAY_EFFECT_RULES = [EFFECT_CHOOSE_CREATURES_PAY_COPY_SPELL];
