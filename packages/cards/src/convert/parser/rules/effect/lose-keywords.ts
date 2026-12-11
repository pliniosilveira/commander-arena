/**
 * Effect rule of the Heads I Win deck (Shadowspear): "Permanents your opponents control lose hexproof and indestructible until end of turn."
 */
import { fail, literal, sequence } from '../../combinators';
import type { IrDuration, IrNoun } from '../../ir/types';
import { KEYWORD_WORDS } from '../keyword/list';
import { defineRule, family, spanned } from '../registry';
import { type Clauses, single } from './operands';

/**
 * `effect.lose-keywords-group`: "permanents your opponents control lose hexproof and indestructible until end of turn" (CR 613.1f, 611.2c, 613.7): the permanents the words
 * name as the effect begins lose each keyword listed (parameterless keywords only; the lowering checks them again), for the turn. The group is "permanents" and who controls
 * them, nothing else. Not read: one object ("target creature loses flying", `effect.loses-keyword`'s own wording), "can't have", another duration.
 */
export const EFFECT_LOSE_KEYWORDS_GROUP = defineRule<Clauses>({
  id: 'effect.lose-keywords-group',
  family: 'effect',
  leading: ['permanents', 'creatures', 'nonland'],
  cites: [
    'CR 613.1f (Interaction of Continuous Effects)',
    'CR 611.2c (Continuous Effects)',
    'CR 613.7 (Interaction of Continuous Effects)',
  ],
  examples: [
    'permanents your opponents control lose hexproof and indestructible until end of turn',
    'Permanents your opponents control lose hexproof until end of turn',
    // Exterminatus (CR 613.1f): a group filtered by type.
    'nonland permanents your opponents control lose indestructible until end of turn',
  ],
  rejects: [
    'permanents your opponents control lose hexproof and indestructible',
    'permanents your opponents control lose hexproof and indestructible until your next turn',
    "permanents your opponents control lose hexproof and can't have hexproof until end of turn",
    'permanents your opponents control lose all abilities until end of turn',
    'permanents your opponents control lose hexproof and indestructible until end of turn and draw a card',
  ],
  parse: single(
    'effect.lose-keywords-group',
    (ctx, pos) => {
      const subject = family<IrNoun>('noun', { only: ['noun.plain-permanents'] })(ctx, pos);
      if (!subject.ok) return subject;
      const noun = subject.value;
      if (!noun.plural || noun.det !== 'each' || noun.other) return fail(ctx, pos);
      const words = spanned(sequence(literal(' lose '), KEYWORD_WORDS))(ctx, subject.pos);
      if (!words.ok) return words;
      const tail = sequence(literal(' '), family<IrDuration>('duration'))(ctx, words.pos);
      if (!tail.ok) return tail;
      return {
        ok: true,
        value: { noun, names: words.value.value[1], duration: tail.value[1], end: tail.pos, pos },
        pos: tail.pos,
      };
    },
    ({ noun, names, duration, end, pos }) => ({
      verb: 'loseKeywords',
      args: {
        objects: noun,
        keywords: {
          kind: 'keywordList',
          names,
          span: { start: pos, end },
          rule: 'effect.lose-keywords-group',
        },
      },
      duration,
    }),
  ),
});

export const LOSE_KEYWORDS_EFFECT_RULES = [EFFECT_LOSE_KEYWORDS_GROUP];
