/**
 * Noun rule of the Blood Rites deck (Clavileño, First of the Blessed): "target attacking Vampire that isn't a Demon".
 */
import { fail, pattern } from '../../combinators';
import type { IrNoun } from '../../ir/types';
import { defineRule, family } from '../registry';
import { SUBTYPE_WORD_NUMBERED } from './subtypes';

const ID = 'noun.target-permanent-that-isnt-subtype';

/**
 * `noun.target-permanent-that-isnt-subtype`: "target attacking Vampire that isn't a Demon", "target creature that isn't an Elf" (CR 115.1, 205.3d: a target that has none of the creature
 * type, the engine's `notSubtypes`). The words before " that isn't a(n)" are one `noun.target-permanent` that denies no type or subtype of its own; the word after it is one singular
 * creature type. Not read: "up to", a count, a plural, "that's a", two types, "that isn't" with no article, a word that is not a creature type, a type said twice.
 */
export const NOUN_TARGET_PERMANENT_THAT_ISNT_SUBTYPE = defineRule<IrNoun>({
  id: ID,
  family: 'noun',
  leading: ['target'],
  cites: ['CR 115.1 (Targets)', 'CR 205.3d (Subtypes)'],
  examples: [
    "target attacking Vampire that isn't a Demon",
    "target creature that isn't a Demon",
    "target creature that isn't an Elf",
    'target creature that isn’t a Human',
  ],
  rejects: [
    "target creature that isn't a Demon or an Elf",
    "target creature that isn't Demon",
    "target creature that isn't a Demons",
    "target creature that isn't a Banana",
    "target creature that's a Demon",
    "up to one target creature that isn't a Demon",
    "two target creatures that isn't a Demon",
    "target creatures that aren't Demons",
    "each creature that isn't a Demon",
    "target creature that isn't a Demon you control",
    "target creature that isn't a",
  ],
  parse: (ctx, pos) => {
    // Looked at first, so that a "target ..." without the words stops where it always did (the diagnostics of the rules that read it).
    const seen = pattern(/(?=target [^.,;:]*? that isn['’]t an? )/iu)(ctx, pos);
    if (!seen.ok) return seen;
    const base = family<IrNoun>('noun', { only: ['noun.target-permanent'] })(ctx, pos);
    if (!base.ok) return base;
    const target = base.value;
    if (target.plural || target.upTo || target.count !== undefined) return fail(ctx, pos);
    if ((target.filter.notSubtypes?.length ?? 0) > 0 || target.filter.anyOf !== undefined) {
      return fail(ctx, pos);
    }
    const lead = pattern(/ that isn['’]t an? /iu)(ctx, base.pos);
    if (!lead.ok) return fail(ctx, pos);
    const word = SUBTYPE_WORD_NUMBERED(ctx, lead.pos);
    if (!word.ok || word.value.plural === true) return fail(ctx, pos);
    // "that isn't a Demon or an Elf": a choice of two is not read.
    if (/^(?:,| or | and )/u.test(ctx.text.slice(word.pos, word.pos + 5))) return fail(ctx, pos);
    if (target.filter.subtypes?.includes(word.value.subtype) === true) return fail(ctx, pos);
    const noun: IrNoun = {
      ...target,
      filter: {
        ...target.filter,
        notSubtypes: [word.value.subtype],
        raw: ctx.text.slice(pos, word.pos),
      },
      span: { start: pos, end: word.pos },
      rule: ID,
    };
    return { ok: true, value: noun, pos: word.pos };
  },
});

export const TARGET_ISNT_SUBTYPE_NOUN_RULES = [NOUN_TARGET_PERMANENT_THAT_ISNT_SUBTYPE];
