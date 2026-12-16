/**
 * The words after a bare "permanent" that say which card types it has (CR 205.2a, 110.1): "legendary permanent that's an artifact, creature, or enchantment" (Bounty Agent), "permanent
 * that's an artifact or creature". The same meaning as "artifact, creature, or enchantment" said as a clause after the noun, as `withColorList` does for colors: the permanent has at
 * least one of the types.
 */
import { type Parser, pattern, quiet } from '../../combinators';
import type { IrFilter } from '../../ir/types';
import { BOUNDARY, PERMANENT_TYPES, typeChoice } from './phrases';

/** " that's a" or " that's an": the verb and the article. The article must agree with the first type word. */
const LEAD = /[ ]that['’]s (an?)[ ]/iu;

const CHOICE = typeChoice(PERMANENT_TYPES);
const ONE = pattern(new RegExp(`(${PERMANENT_TYPES})${BOUNDARY}`, 'iu'));

/**
 * `phrase`, optionally followed by " that's a(n) A, B, or C" (a choice of permanent types: the filter becomes a choice with one member for each, which the object must match one of
 * besides everything the phrase says) or " that's a(n) A" (one type, the engine's `types`). Only a phrase that names no type, no subtype and no choice of its own is read this way
 * ("creature that's an artifact" is left alone, with the clause unread, so the sentence stops there and is never half run).
 */
export function withTypeClause(phrase: Parser<IrFilter>): Parser<IrFilter> {
  return (ctx, pos) => {
    const base = phrase(ctx, pos);
    if (!base.ok) return base;
    const filter = base.value;
    if (
      (filter.types?.length ?? 0) > 0 ||
      (filter.subtypes?.length ?? 0) > 0 ||
      filter.anyOf !== undefined
    ) {
      return base;
    }
    const lead = quiet(pattern(LEAD))(ctx, base.pos);
    if (!lead.ok) return base;
    const article = (lead.value[1] ?? '').toLowerCase();
    const first = quiet(ONE)(ctx, lead.pos);
    if (!first.ok) return base;
    const vowel = /^[aeiou]/iu.test(first.value[1] ?? '');
    if (vowel !== (article === 'an')) return base;
    const choice = quiet(CHOICE)(ctx, lead.pos);
    const types = choice.ok ? choice.value : [(first.value[1] ?? '').toLowerCase()];
    const at = choice.ok ? choice.pos : first.pos;
    const raw = ctx.text.slice(pos, at);
    if (types.length === 1) return { ok: true, value: { ...filter, types, raw }, pos: at };
    return {
      ok: true,
      value: { ...filter, anyOf: types.map((t): IrFilter => ({ types: [t], raw: t })), raw },
      pos: at,
    };
  };
}
