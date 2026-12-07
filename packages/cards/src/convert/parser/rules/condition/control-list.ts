/**
 * Condition rule of the From Cute to Brute deck (Altar of the Pantheon): "you control a God, a Demigod, or a legendary enchantment" (CR 603.4, 205.3m, 205.4: a list of what the
 * player may control, each with its article).
 */
import { BASIC_LAND_TYPES } from '@commander-arena/engine';
import { fail, literal, map, type Parser, pattern, satisfy } from '../../combinators';
import type { IrCondition, IrFilter } from '../../ir/types';
import { permanentPhrase, withoutZone } from '../noun/phrases';
import { defineRule, spanned } from '../registry';

const ID = 'condition.control-a-list';

/** One member of the list: "a God", "a legendary enchantment", with its article. A phrase that names a controller of its own, or only a basic land type, is not one. */
const MEMBER: Parser<IrFilter> = (ctx, pos) => {
  const article = pattern(/an? /iu)(ctx, pos);
  if (!article.ok) return article;
  const phrase = satisfy(
    map(permanentPhrase(false, 'notBasicLand'), withoutZone),
    (filter) =>
      filter.controller === undefined &&
      !(filter.subtypes ?? []).some((t) => t in BASIC_LAND_TYPES),
  )(ctx, article.pos);
  return phrase;
};

/**
 * `condition.control-a-list`: "you control a God, a Demigod, or a legendary enchantment", "you control a God or a Demigod": at least one permanent that matches one of two or
 * three kinds, each said with its article (CR 603.4, 614.12). The engine's `or` of a `control` of each kind. Not read: one kind (`condition.control-a`), a list with no "or", a
 * member with no article, a basic land type ("an Island or a Mountain" is `condition.control-land-type`), a member that names its own controller, more than three kinds.
 */
export const CONDITION_CONTROL_A_LIST = defineRule<IrCondition>({
  id: ID,
  family: 'condition',
  leading: ['you'],
  cites: [
    'CR 603.4 (Handling Triggered Abilities)',
    'CR 205.3m (Subtypes)',
    'CR 205.4 (Supertypes)',
  ],
  examples: [
    'you control a God, a Demigod, or a legendary enchantment',
    'you control a God or a Demigod',
    'you control a legendary creature or an artifact',
  ],
  rejects: [
    'you control a God',
    'you control a God, a Demigod, a legendary enchantment',
    'you control a God, Demigod, or a legendary enchantment',
    'you control a God, a Demigod, or',
    'you control an Island or a Mountain',
    'you control a God or a creature you control',
    'you control a God, a Demigod, a Dragon, or a legendary enchantment',
    'you control a God and a Demigod',
  ],
  parse: (ctx, pos) => {
    const head = literal('you control ')(ctx, pos);
    if (!head.ok) return head;
    const members: { filter: IrFilter; span: { start: number; end: number } }[] = [];
    let at = head.pos;
    for (;;) {
      const m = spanned(MEMBER)(ctx, at);
      if (!m.ok) return members.length === 0 ? m : fail(ctx, pos);
      members.push({ filter: m.value.value, span: m.value.span });
      at = m.pos;
      // The separator: ", " (more follow), ", or " or " or " (the last one).
      const last = pattern(/(?:, or | or )/iu)(ctx, at);
      if (last.ok) {
        const final = spanned(MEMBER)(ctx, last.pos);
        if (!final.ok) return fail(ctx, pos);
        members.push({ filter: final.value.value, span: final.value.span });
        at = final.pos;
        break;
      }
      const more = literal(', ')(ctx, at);
      if (!more.ok) return fail(ctx, pos);
      at = more.pos;
    }
    // Two or three kinds, and the list ends there (a further member would be dropped).
    if (members.length < 2 || members.length > 3) return fail(ctx, pos);
    if (pattern(/(?: or | and )/iu)(ctx, at).ok) return fail(ctx, pos);
    const span = { start: pos, end: at };
    const terms = members.map(
      (m): IrCondition => ({
        kind: 'condition',
        test: {
          kind: 'control',
          noun: {
            kind: 'noun',
            det: 'a',
            filter: m.filter,
            upTo: false,
            plural: false,
            other: false,
            span: m.span,
            rule: ID,
          },
        },
        span: m.span,
        rule: ID,
      }),
    );
    return {
      ok: true,
      value: { kind: 'condition', test: { kind: 'or', terms }, span, rule: ID },
      pos: at,
    };
  },
});

export const CONTROL_LIST_CONDITION_RULES = [CONDITION_CONTROL_A_LIST];
