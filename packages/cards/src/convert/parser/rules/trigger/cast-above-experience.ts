/**
 * The cast trigger of Mizzix of the Izmagnus: "you cast an instant or sorcery spell with mana value greater than the number of experience counters you have" (CR 202.3, 122.1: both are read
 * as the spell is cast).
 */
import { fail, literal, sequence } from '../../combinators';
import type { IrTrigger } from '../../ir/types';
import { EXPERIENCE_YOU_HAVE } from '../amount/experience';
import { defineRule, family } from '../registry';

/**
 * `trigger.cast-above-experience`: tried before `trigger.cast`, whose phrase is a prefix of this one. Not read: "this spell", another comparison, another kind of counter or of amount.
 */
export const TRIGGER_CAST_ABOVE_EXPERIENCE = defineRule<IrTrigger>({
  id: 'trigger.cast-above-experience',
  family: 'trigger',
  leading: ['you'],
  cites: ['CR 601.2i (Casting Spells)', 'CR 202.3 (Mana Value)', 'CR 122.1 (Counters)'],
  examples: [
    'you cast an instant or sorcery spell with mana value greater than the number of experience counters you have',
    'you cast a spell with mana value greater than the number of experience counters you have',
  ],
  rejects: [
    'you cast an instant or sorcery spell with mana value greater than the number of experience counters',
    'you cast an instant or sorcery spell with mana value less than the number of experience counters you have',
    'you cast an instant or sorcery spell with mana value greater than the number of cards in your hand',
    'you cast an instant or sorcery spell with mana value greater than 3',
    'you cast an instant or sorcery spell',
  ],
  parse: (ctx, pos) => {
    const cast = family<IrTrigger>('trigger', { only: ['trigger.cast'] })(ctx, pos);
    if (!cast.ok) return cast;
    const test = sequence(
      literal(' with mana value greater than '),
      EXPERIENCE_YOU_HAVE,
    )(ctx, cast.pos);
    if (!test.ok) return fail(ctx, cast.pos);
    return {
      ok: true,
      value: {
        ...cast.value,
        manaValueAboveExperience: true,
        span: { start: pos, end: test.pos },
        rule: 'trigger.cast-above-experience',
      },
      pos: test.pos,
    };
  },
});

export const CAST_ABOVE_EXPERIENCE_TRIGGER_RULES = [TRIGGER_CAST_ABOVE_EXPERIENCE];
