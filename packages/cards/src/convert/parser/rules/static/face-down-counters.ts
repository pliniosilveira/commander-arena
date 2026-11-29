/**
 * Static rule of the Disguise deck: "Face-down creatures you control enter with a flying counter on them." (Veiled Ascension). The lowering is the one of
 * `static.others-enter-with-counters` (`lower/angels.ts`): the engine's `othersEnterWithCounters`, whose filter reads the status the permanent has as it enters (`facing`).
 */
import { fail, literal, pattern, quiet, sequence } from '../../combinators';
import type { IrAmount, IrNoun, IrStatic } from '../../ir/types';
import { defineRule, family, quietly } from '../registry';
import { staticOf } from './angels-words';

/**
 * `static.face-down-enter-with-counter`: "Face-down creatures you control enter with a flying counter on them." (CR 614.1c, 614.12, 122.1b, 122.6, 708.2: a replacement effect of a
 * permanent on the battlefield for the face-down permanents of its controller that enter, which are put on as they enter, so a keyword counter gives the keyword at once). The
 * subject must say "face-down" (the unqualified groups are `static.others-enter-with-counters`, and say "additional"), and be plural and the controller's own. Not read: a face-up
 * group, another controller, "additional", a number of counters, "on it", a trailing clause.
 */
export const STATIC_FACE_DOWN_ENTER_WITH_COUNTER = defineRule<IrStatic>({
  id: 'static.face-down-enter-with-counter',
  family: 'static',
  leading: ['face-down'],
  cites: [
    'CR 614.1c (Replacement Effects)',
    'CR 614.12 (Replacement Effects)',
    'CR 122.1b (Counters)',
    'CR 122.6 (Counters)',
    'CR 708.2 (Face-Down Spells and Permanents)',
  ],
  examples: [
    'Face-down creatures you control enter with a flying counter on them.',
    'Face-down creatures you control enter with a +1/+1 counter on them.',
  ],
  rejects: [
    'Face-down creatures you control enter with a flying counter on them',
    'Face-down creatures enter with a flying counter on them.',
    'Face-down creatures your opponents control enter with a flying counter on them.',
    'Face-down creatures you control enter with an additional flying counter on them.',
    'Face-down creatures you control enter with two flying counters on them.',
    'Face-down creatures you control enter with a flying counter on it.',
    'Face-down creatures you control enters with a flying counter on them.',
    'Face-down creatures you control enter with a flying counter on them and draw a card.',
    'Creatures you control enter with a flying counter on them.',
    'Face-up creatures you control enter with a flying counter on them.',
  ],
  parse: (ctx, pos) => {
    const id = 'static.face-down-enter-with-counter';
    const subject = quiet(family<IrNoun>('noun', { only: ['noun.plain-permanents'] }))(ctx, pos);
    if (!subject.ok) return subject;
    const noun = subject.value;
    if (noun.filter.controller !== 'you' || noun.filter.facing !== 'down' || !noun.plural) {
      return fail(ctx, pos);
    }
    const tail = sequence(
      pattern(/ enter with an? /iu),
      pattern(/([+-]\d+\/[+-]\d+|[a-z]+(?: strike)?) counter(?![\p{L}\p{N}])/iu),
      literal(' on them.'),
    )(ctx, subject.pos);
    if (!tail.ok) return tail;
    const [, kind] = tail.value;
    const count: IrAmount = {
      kind: 'number',
      value: 1,
      span: { start: subject.pos, end: tail.pos },
    };
    return {
      ok: true,
      value: staticOf(
        id,
        noun,
        [{ kind: 'othersEnterWithCounters', counter: (kind[1] ?? '').toLowerCase(), count }],
        pos,
        tail.pos,
      ),
      pos: tail.pos,
    };
  },
});

export const FACE_DOWN_COUNTER_STATIC_RULES = [STATIC_FACE_DOWN_ENTER_WITH_COUNTER].map(quietly);
