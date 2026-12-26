/**
 * `trigger.cast-self-not-from-exile`: "you cast this spell from anywhere other than exile" (Rory Williams; CR 601.2a, 601.2i, 603.2): the spell's own cast trigger, only when it is cast from
 * a zone that is not exile, so a card cast from suspend does not trigger it. The zone is read as the spell is cast. Tried before `trigger.cast-self`, whose phrase is its prefix.
 */
import { pattern } from '../../combinators';
import type { IrTrigger } from '../../ir/types';
import { defineRule, family, spanned } from '../registry';

const ID = 'trigger.cast-self-not-from-exile';

export const TRIGGER_CAST_SELF_NOT_FROM_EXILE = defineRule<IrTrigger>({
  id: ID,
  family: 'trigger',
  leading: ['you'],
  cites: [
    'CR 601.2a (Casting Spells)',
    'CR 601.2i (Casting Spells)',
    'CR 603.2 (Handling Triggered Abilities)',
  ],
  examples: [
    'you cast this spell from anywhere other than exile',
    'you cast ~ from anywhere other than exile',
  ],
  rejects: [
    'you cast this spell from anywhere other than your hand',
    'you cast this spell from exile',
    'you cast this spell',
  ],
  parse: (ctx, pos) => {
    const cast = family<IrTrigger>('trigger', { only: ['trigger.cast-self'] })(ctx, pos);
    if (!cast.ok) return cast;
    const tail = spanned(pattern(/ from anywhere other than exile(?![\p{L}\p{N}])/iu))(
      ctx,
      cast.pos,
    );
    if (!tail.ok) return tail;
    return {
      ok: true,
      value: {
        ...cast.value,
        args: {
          notFromExile: { kind: 'flag', value: true, span: tail.value.span, rule: ID },
        },
        span: { start: pos, end: tail.pos },
        rule: ID,
      },
      pos: tail.pos,
    };
  },
});

export const CAST_NOT_FROM_EXILE_TRIGGER_RULES = [TRIGGER_CAST_SELF_NOT_FROM_EXILE];
