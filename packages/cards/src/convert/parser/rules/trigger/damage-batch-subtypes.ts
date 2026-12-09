/**
 * Trigger rule of the Teenage Mutant Ninja Turtles Commander deck (Heroes in a Half Shell): a group of creatures of any of several creature types dealing combat damage at once
 * ("one or more Mutants, Ninjas, and/or Turtles you control deal combat damage to a player", CR 603.2c).
 */
import { choice, fail, literal, type Parser, pattern, sequence } from '../../combinators';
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
  const first = SUBTYPE_WORD_NUMBERED(ctx, pos);
  if (!first.ok) return first;
  const kinds = [first.value];
  let at = first.pos;
  for (;;) {
    const sep = choice(literal(', and/or '), literal(' and/or '), literal(', '))(ctx, at);
    if (!sep.ok) return fail(ctx, pos);
    const word = SUBTYPE_WORD_NUMBERED(ctx, sep.pos);
    if (!word.ok) return fail(ctx, pos);
    kinds.push(word.value);
    at = word.pos;
    const last = sep.value !== ', ';
    // Two types: " and/or "; three or more: ", " between and ", and/or " before the last.
    if (sep.value === ', and/or ' && kinds.length < 3) return fail(ctx, pos);
    if (sep.value === ' and/or ' && kinds.length !== 2) return fail(ctx, pos);
    if (last) break;
  }
  const end = pattern(/ you control(?![\p{L}\p{N}'’])/iu)(ctx, at);
  if (!end.ok) return end;
  if (
    new Set(kinds.map((w) => w.subtype)).size !== kinds.length ||
    kinds.some((w) => w.plural !== true || !CREATURE_TYPES.has(w.subtype))
  ) {
    return fail(ctx, pos);
  }
  const base = withoutZone(
    toFilter('battlefield', { ...NO_PARTS, controller: 'you' }, ctx.text.slice(pos, end.pos)),
  );
  const anyOf = kinds.map((w): IrFilter => ({ subtypes: [w.subtype], raw: w.subtype }));
  return { ok: true, value: { ...base, anyOf }, pos: end.pos };
};

/**
 * `trigger.combat-damage-batch-subtypes`: "one or more Mutants, Ninjas, and/or Turtles you control deal combat damage to a player" (CR 510.2: combat damage is dealt at once in a step;
 * CR 603.2c: one trigger for the whole event; CR 205.3m: creature types). The engine's `combatDamageBatch` of the creatures of any of the types the controller controls. Not read: "an
 * opponent", one creature ("deals"), a type said in the singular, a list of "or" or "and" alone, one type (the general rule reads it), a controller other than "you".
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
  ],
  parse: (ctx, pos) => {
    const r = sequence(
      spanned(sequence(literal('one or more '), AND_OR_TYPES)),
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
