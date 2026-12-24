/**
 * "... while this card is in your graveyard" after an event (Boneyard Scourge; CR 113.6b: the ability works while its card is in the graveyard).
 */
import { literal, pattern, satisfy, sequence } from '../../combinators';
import type { IrTrigger } from '../../ir/types';
import { defineRule, family } from '../registry';

/**
 * `trigger.dies-while-in-graveyard`: "a Dragon you control dies while this card is in your graveyard" (CR 113.6b, 603.6c, 603.10a): the death trigger of another object, of an
 * ability that works only from the graveyard. The lowering refuses a subject that is the card itself. Not read: another event, "~ is" for another zone, "while it's in your
 * graveyard", "in a graveyard", "while ~ is on the battlefield".
 */
export const TRIGGER_DIES_WHILE_IN_GRAVEYARD = defineRule<IrTrigger>({
  id: 'trigger.dies-while-in-graveyard',
  family: 'trigger',
  leading: ['a', 'an', 'another', 'one'],
  cites: [
    'CR 113.6b (Abilities)',
    'CR 603.6c (Handling Triggered Abilities)',
    'CR 603.10a (Handling Triggered Abilities)',
  ],
  examples: [
    'a Dragon you control dies while this card is in your graveyard',
    'another creature you control dies while ~ is in your graveyard',
  ],
  rejects: [
    'a Dragon you control dies while this card is on the battlefield',
    'a Dragon you control dies while this card is in a graveyard',
    'a Dragon you control dies while this card is in your hand',
    'a Dragon you control dies',
    'a Dragon you control enters while this card is in your graveyard',
    '~ dies while this card is in your graveyard',
  ],
  parse: (ctx, pos) => {
    const r = sequence(
      satisfy(
        family<IrTrigger>('trigger', { only: ['trigger.dies'] }),
        (t) => t.subject !== undefined && t.subject.det !== 'self' && t.alternatives === undefined,
      ),
      literal(' while '),
      pattern(/(?:this card|~) is in your graveyard(?![\p{L}\p{N}])/iu),
    )(ctx, pos);
    if (!r.ok) return r;
    const [dies] = r.value;
    return {
      ok: true,
      value: {
        ...dies,
        whileInGraveyard: true,
        span: { start: pos, end: r.pos },
        rule: 'trigger.dies-while-in-graveyard',
      },
      pos: r.pos,
    };
  },
});

export const WHILE_IN_GRAVEYARD_TRIGGER_RULES = [TRIGGER_DIES_WHILE_IN_GRAVEYARD];
