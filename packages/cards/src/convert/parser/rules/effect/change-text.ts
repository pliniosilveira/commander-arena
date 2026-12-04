/**
 * Effect rule of issue 135 (New Blood): "Change the text of that creature by replacing all instances of one creature type with Vampire." (CR 612.1, 612.2, 613.1c).
 */
import { fail, literal, pattern, satisfy, sequence } from '../../combinators';
import type { IrNameArg, IrNoun } from '../../ir/types';
import { CREATURE_TYPES } from '../noun/creature-types';
import { defineRule, family, spanned } from '../registry';
import { type Clauses, single } from './operands';

const RULE = 'effect.change-text-creature-type';

/**
 * `effect.change-text-creature-type`: "change the text of that creature by replacing all instances of one creature type with Vampire" (CR 612.1, 612.2, 613.1c, 611.2a): a
 * text-changing effect of layer 3 on one permanent, with no end. The creature type replaced is the one the controller chooses as the effect resolves ("one creature type": any
 * creature type, whether or not the text has it), and the word written is a creature type of the table of CR 205.3m. The permanent is one the text named before ("that creature",
 * "that permanent") or a target. Not read: another word to replace ("a land type", "one color word"), a count other than one, a duration, a group of permanents, and a word that is no
 * creature type.
 */
export const EFFECT_CHANGE_TEXT_CREATURE_TYPE = defineRule<Clauses>({
  id: RULE,
  family: 'effect',
  leading: ['change'],
  cites: [
    'CR 612.1 (Text-Changing Effects)',
    'CR 612.2 (Text-Changing Effects)',
    'CR 613.1c (Interaction of Continuous Effects)',
    'CR 611.2a (Continuous Effects)',
  ],
  examples: [
    'change the text of that creature by replacing all instances of one creature type with Vampire',
    'Change the text of that creature by replacing all instances of one creature type with Vampire',
    'change the text of that permanent by replacing all instances of one creature type with Zombie',
    'change the text of target creature by replacing all instances of one creature type with Vampire',
  ],
  rejects: [
    'change the text of that creature',
    'change the text of that creature by replacing all instances of one creature type',
    'change the text of that creature by replacing all instances of one creature type with',
    'change the text of that creature by replacing all instances of one creature type with Vampires',
    'change the text of that creature by replacing all instances of one creature type with Artifact',
    'change the text of that creature by replacing all instances of one color word with blue',
    'change the text of that creature by replacing all instances of one basic land type with Swamp',
    'change the text of that creature by replacing all instances of two creature types with Vampire',
    'change the text of that creature by replacing one instance of one creature type with Vampire',
    'change the text of that creature by replacing all instances of one creature type with Vampire until end of turn',
    'change the text of that creature by replacing all instances of one creature type with Vampire and draw a card',
    'change the text of creatures by replacing all instances of one creature type with Vampire',
    'change the text of that card by replacing all instances of one creature type with Vampire',
    'change the text of it by replacing all instances of one creature type with Vampire',
  ],
  parse: single(
    RULE,
    (ctx, pos) => {
      const lead = literal('change the text of ')(ctx, pos);
      if (!lead.ok) return lead;
      const subject = family<IrNoun>('noun', {
        only: ['noun.that-object', 'noun.target-permanent'],
      })(ctx, lead.pos);
      if (!subject.ok) return subject;
      if (subject.value.plural || subject.value.upTo) return fail(ctx, lead.pos);
      const words = sequence(
        literal(' by replacing all instances of one creature type with '),
        spanned(
          satisfy(pattern(/[A-Z][\p{L}’'-]*(?![\p{L}\p{N}’'-])/u), (m) =>
            CREATURE_TYPES.has(m[0] ?? ''),
          ),
        ),
      )(ctx, subject.pos);
      if (!words.ok) return words;
      const [, written] = words.value;
      const name: IrNameArg = {
        kind: 'name',
        name: written.value[0] ?? '',
        span: written.span,
        rule: RULE,
      };
      return {
        ok: true,
        value: { noun: subject.value, name },
        pos: words.pos,
      };
    },
    ({ noun, name }) => ({ verb: 'changeText', args: { objects: noun, to: name } }),
  ),
});

export const CHANGE_TEXT_EFFECT_RULES = [EFFECT_CHANGE_TEXT_CREATURE_TYPE];
