/**
 * `condition.host-is-either-creature-type`: "equipped creature is a Human or an Angel", "enchanted creature is a Zombie or a Vampire" (Bladed Bracers; CR 303.4b, 301.5a, 205.3m: the
 * permanent an Aura or an Equipment is attached to has one of two creature types, looked at as the board changes, CR 611.3a). The engine's `objectMatches` of the permanent the source is
 * attached to, as the permanent is after layers 1 and 4 (CR 613.1d): a type-changing effect counts. One type alone ("equipped creature is a Human") is `condition.it-matches`, which a
 * static ability reads as the same test. Not read: one type, three types, a type line of two words, "and", "isn't", a land, a plural, a period.
 */
import { fail, literal, type Parser, pattern, sequence } from '../../combinators';
import type { IrCondition, IrFilter } from '../../ir/types';
import { CREATURE_TYPE_LIST } from '../effect/becomes';
import { BOUNDARY } from '../noun/phrases';
import { defineRule } from '../registry';

const ARTICLE = pattern(/an? /iu);

/** One creature type with its article ("a Human", "an Angel"): a single type, never a list of two words of a type line. */
const ARTICLE_TYPE: Parser<string> = (ctx, pos) => {
  const a = ARTICLE(ctx, pos);
  if (!a.ok) return a;
  const list = CREATURE_TYPE_LIST(ctx, a.pos);
  if (!list.ok) return list;
  const [only, ...more] = list.value;
  return only !== undefined && more.length === 0
    ? { ok: true, value: only, pos: list.pos }
    : fail(ctx, pos);
};

export const CONDITION_HOST_IS_EITHER_CREATURE_TYPE = defineRule<IrCondition>({
  id: 'condition.host-is-either-creature-type',
  family: 'condition',
  leading: ['enchanted', 'equipped'],
  cites: [
    'CR 303.4b (Auras)',
    'CR 301.5a (Equipment)',
    'CR 205.3m (Creature Types)',
    'CR 611.3a (Continuous Effects)',
  ],
  examples: [
    'equipped creature is a Human or an Angel',
    'Equipped creature is a Human or an Angel',
    'enchanted creature is a Zombie or a Vampire',
  ],
  rejects: [
    'equipped creature is a Human or an Angel.',
    'equipped creature is a Human',
    'equipped creature is a Human and',
    'equipped creature is a Human or',
    'equipped creature is a Human or an Angel or a Soldier',
    "equipped creature isn't a Human",
    'equipped creature is a Human Soldier',
    'equipped creature is a creature',
    'equipped creature is a banana',
    'equipped land is a Human',
    'equipped creatures are Humans',
    'target creature is a Human',
  ],
  parse: (ctx, pos) => {
    const lead = pattern(/(enchanted|equipped) creature is /iu)(ctx, pos);
    if (!lead.ok) return lead;
    const via = (lead.value[1] ?? '').toLowerCase() === 'equipped' ? 'equipped' : 'enchanted';
    const first = ARTICLE_TYPE(ctx, lead.pos);
    if (!first.ok) return first;
    const second = sequence(literal(' or '), ARTICLE_TYPE)(ctx, first.pos);
    if (!second.ok) return second;
    const end = pattern(new RegExp(`${BOUNDARY}(?! (?:or|and)${BOUNDARY})`, 'u'))(ctx, second.pos);
    if (!end.ok) return end;
    const types = [first.value, second.value[1]];
    const raw = `${via} creature is ${types.join(' or ')}`;
    const filter: IrFilter = {
      types: ['creature'],
      anyOf: types.map((t): IrFilter => ({ subtypes: [t], raw: t })),
      raw,
    };
    return {
      ok: true,
      value: {
        kind: 'condition',
        test: { kind: 'attachedTo', filter, via },
        span: { start: pos, end: end.pos },
        rule: 'condition.host-is-either-creature-type',
      },
      pos: end.pos,
    };
  },
});

export const HOST_TYPE_CONDITION_RULES = [CONDITION_HOST_IS_EITHER_CREATURE_TYPE];
