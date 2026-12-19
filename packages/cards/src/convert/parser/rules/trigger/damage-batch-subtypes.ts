/**
 * Trigger rule of the Teenage Mutant Ninja Turtles Commander deck (Heroes in a Half Shell): a group of creatures of any of several creature types dealing combat damage at once
 * ("one or more Mutants, Ninjas, and/or Turtles you control deal combat damage to a player", CR 603.2c).
 */
import {
  choice,
  fail,
  literal,
  type ParseContext,
  type ParseResult,
  type Parser,
  pattern,
  sequence,
} from '../../combinators';
import type { IrFilter, IrNoun, IrTrigger } from '../../ir/types';
import { CREATURE_TYPES } from '../noun/creature-types';
import { NO_PARTS, toFilter, withoutZone } from '../noun/phrases';
import { SUBTYPE_WORD_NUMBERED } from '../noun/subtypes';
import { defineRule, spanned } from '../registry';
import { makeNoun } from './subjects';

const NOT_IN_WORD = '(?![\\p{L}\\p{N}])';

/**
 * The creature types of "Mutants, Ninjas, and/or Turtles you control" (CR 205.3m): two or more different creature types said in the plural, two joined by " and/or ", more by commas and a
 * last ", and/or"; a creature of any one of them is in the group. Read as the filter of the permanents the controller controls, a choice (`anyOf`) of the types.
 */
const AND_OR_TYPES: Parser<IrFilter> = (ctx, pos) => {
  const plural = typeList(ctx, pos, ' and/or ', ', and/or ', true);
  if (plural === undefined) return fail(ctx, pos);
  return groupYouControl(ctx, pos, plural.kinds, plural.at);
};

/**
 * The same group said with the types as adjectives of "creatures" (Prosperous Thief: "Ninja or Rogue creatures you control"): two or more different creature types in the singular,
 * two joined by " or ", more by commas and a last ", or ", then " creatures".
 */
const OR_TYPE_CREATURES: Parser<IrFilter> = (ctx, pos) => {
  const singular = typeList(ctx, pos, ' or ', ', or ', false);
  if (singular === undefined) return fail(ctx, pos);
  const noun = literal(' creatures')(ctx, singular.at);
  if (!noun.ok) return fail(ctx, pos);
  return groupYouControl(ctx, pos, singular.kinds, noun.pos);
};

/**
 * Two or more different creature types (CR 205.3m), all in the plural or all in the singular: two joined by `two`, more by ", " and `last` before the last one. Where the list ends, or
 * undefined.
 */
function typeList(
  ctx: ParseContext,
  pos: number,
  two: string,
  last: string,
  plural: boolean,
): { readonly kinds: readonly string[]; readonly at: number } | undefined {
  const first = SUBTYPE_WORD_NUMBERED(ctx, pos);
  if (!first.ok) return undefined;
  const words = [first.value];
  let at = first.pos;
  for (;;) {
    const sep = choice(literal(last), literal(two), literal(', '))(ctx, at);
    if (!sep.ok) return undefined;
    const word = SUBTYPE_WORD_NUMBERED(ctx, sep.pos);
    if (!word.ok) return undefined;
    words.push(word.value);
    at = word.pos;
    // Two types: `two`; three or more: ", " between and `last` before the last.
    if (sep.value === last && words.length < 3) return undefined;
    if (sep.value === two && words.length !== 2) return undefined;
    if (sep.value !== ', ') break;
  }
  if (
    new Set(words.map((w) => w.subtype)).size !== words.length ||
    words.some((w) => (w.plural === true) !== plural || !CREATURE_TYPES.has(w.subtype))
  ) {
    return undefined;
  }
  return { kinds: words.map((w) => w.subtype), at };
}

/** " you control" after the types: the filter of the creatures of any of the types the controller controls (`anyOf`). */
function groupYouControl(
  ctx: ParseContext,
  pos: number,
  kinds: readonly string[],
  at: number,
): ParseResult<IrFilter> {
  const end = pattern(/ you control(?![\p{L}\p{N}'’])/iu)(ctx, at);
  if (!end.ok) return end;
  const base = withoutZone(
    toFilter('battlefield', { ...NO_PARTS, controller: 'you' }, ctx.text.slice(pos, end.pos)),
  );
  const anyOf = kinds.map((k): IrFilter => ({ subtypes: [k], raw: k }));
  return { ok: true, value: { ...base, anyOf }, pos: end.pos };
}

/**
 * `trigger.combat-damage-batch-subtypes`: "one or more Mutants, Ninjas, and/or Turtles you control deal combat damage to a player", "one or more Ninja or Rogue creatures you control
 * deal combat damage to a player" (CR 510.2: combat damage is dealt at once in a step;
 * CR 603.2c: one trigger for the whole event; CR 205.3m: creature types). The engine's `combatDamageBatch` of the creatures of any of the types the controller controls. Not read: "an
 * opponent", one creature ("deals"), a type said in the singular without "creatures", a plural list of "or" or "and" alone, one type (the general rule reads it), a controller other than "you".
 */
export const TRIGGER_COMBAT_DAMAGE_BATCH_SUBTYPES = defineRule<IrTrigger>({
  id: 'trigger.combat-damage-batch-subtypes',
  family: 'trigger',
  leading: ['one'],
  cites: [
    'CR 510.2 (Combat Damage Step)',
    'CR 603.2c (Handling Triggered Abilities)',
    'CR 205.3m (Subtypes)',
  ],
  examples: [
    'one or more Mutants, Ninjas, and/or Turtles you control deal combat damage to a player',
    'one or more Elves and/or Wolves you control deal combat damage to a player',
    // Prosperous Thief: the types as adjectives of "creatures".
    'one or more Ninja or Rogue creatures you control deal combat damage to a player',
  ],
  rejects: [
    'one or more Mutants, Ninjas, and/or Turtles you control deal combat damage to an opponent',
    'one or more Mutants, Ninjas, and/or Turtles you control deals combat damage to a player',
    'one or more Mutants, Ninjas, and/or Turtles you control deal damage to a player',
    'one or more Mutants, Ninjas, and/or Turtles you control deal combat damage to a creature',
    'one or more Mutants, Ninjas, and/or Turtles deal combat damage to a player',
    'one or more Mutants, Ninjas, and/or Turtles an opponent controls deal combat damage to a player',
    'one or more Mutants, Ninjas, or Turtles you control deal combat damage to a player',
    'one or more Mutants, Ninjas and/or Turtles you control deal combat damage to a player',
    'one or more Mutant, Ninja, and/or Turtle you control deal combat damage to a player',
    'one or more Mutants, Ninjas, and/or Mutants you control deal combat damage to a player',
    'one or more Mutants you control deal combat damage to a player and Ninjas',
    'two or more Mutants, Ninjas, and/or Turtles you control deal combat damage to a player',
    'one or more Ninja and/or Rogue creatures you control deal combat damage to a player',
    'one or more Ninjas or Rogues creatures you control deal combat damage to a player',
    'one or more Ninja or Rogue creatures deal combat damage to a player',
    'one or more Ninja or Ninja creatures you control deal combat damage to a player',
    'one or more Ninja, Rogue or Elf creatures you control deal combat damage to a player',
    'one or more Ninja or Rogue creatures you control deals combat damage to a player',
  ],
  parse: (ctx, pos) => {
    const r = sequence(
      spanned(sequence(literal('one or more '), choice(AND_OR_TYPES, OR_TYPE_CREATURES))),
      spanned(pattern(new RegExp(` deal combat damage to a player${NOT_IN_WORD}`, 'iu'))),
    )(ctx, pos);
    if (!r.ok) return r;
    const [group, words] = r.value;
    const id = 'trigger.combat-damage-batch-subtypes';
    const subject: IrNoun = { ...makeNoun(id, group.span, 'a', group.value[1]), plural: true };
    const said = 'a player';
    const recipient = makeNoun(
      id,
      { start: words.span.end - said.length, end: words.span.end },
      'eachPlayer',
      { raw: said },
    );
    return {
      ok: true,
      value: {
        kind: 'trigger',
        event: 'combatDamageBatch',
        subject,
        damaged: 'player',
        recipient,
        args: {},
        span: { start: pos, end: r.pos },
        rule: id,
      },
      pos: r.pos,
    };
  },
});

export const DAMAGE_BATCH_SUBTYPES_TRIGGER_RULES = [TRIGGER_COMBAT_DAMAGE_BATCH_SUBTYPES];
