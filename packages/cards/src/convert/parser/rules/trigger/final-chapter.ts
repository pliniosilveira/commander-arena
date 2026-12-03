/**
 * Trigger rule of the Enduring Enchantments deck, group A (Narci, Fable Singer): "the final chapter ability of a Saga you control resolves" (CR 714.2, 714.2d, 603.2).
 */
import { fail, literal, pattern, sequence } from '../../combinators';
import type { IrTrigger } from '../../ir/types';
import { defineRule } from '../registry';
import { objectSubject } from './subjects';

const ID = 'trigger.final-chapter-resolves';

/**
 * `trigger.final-chapter-resolves`: "the final chapter ability of a Saga you control resolves" (CR 714.2d: the chapter ability with the greatest chapter number its Saga has; CR 603.2).
 * The engine's `finalChapterResolves`: the subject is the Saga, which "that Saga" in the effect names. Only a Saga is read (the engine reads no other permanent's chapters). Not read:
 * "a chapter ability", "the first chapter ability", another permanent, "~'s", "triggers", a plural.
 */
export const TRIGGER_FINAL_CHAPTER_RESOLVES = defineRule<IrTrigger>({
  id: ID,
  family: 'trigger',
  leading: ['the'],
  cites: ['CR 714.2 (Saga)', 'CR 714.2d (Saga)', 'CR 603.2 (Handling Triggered Abilities)'],
  examples: [
    'the final chapter ability of a Saga you control resolves',
    'the final chapter ability of a Saga resolves',
  ],
  rejects: [
    'the final chapter ability of a creature you control resolves',
    'the final chapter ability of Sagas you control resolves',
    'the first chapter ability of a Saga you control resolves',
    'a chapter ability of a Saga you control resolves',
    'the final chapter ability of a Saga you control triggers',
    'the final chapter ability of a Saga you control resolves or attacks',
    'the final chapter ability of ~ resolves',
    'the final chapter ability resolves',
  ],
  parse: (ctx, pos) => {
    const r = sequence(
      literal('the final chapter ability of '),
      objectSubject(ID),
      pattern(/ resolves(?![\p{L}\p{N}])/iu),
    )(ctx, pos);
    if (!r.ok) return r;
    const subject = r.value[1];
    if (subject.filter.subtypes?.length !== 1 || subject.filter.subtypes[0] !== 'Saga') {
      return fail(ctx, pos);
    }
    return {
      ok: true,
      value: {
        kind: 'trigger',
        event: 'finalChapterResolves',
        subject,
        args: {},
        span: { start: pos, end: r.pos },
        rule: ID,
      },
      pos: r.pos,
    };
  },
});

export const FINAL_CHAPTER_TRIGGER_RULES = [TRIGGER_FINAL_CHAPTER_RESOLVES] as const;
