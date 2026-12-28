/**
 * Effect rule of the Blame Game deck (Immortal Obligation): "For as long as that creature has a duty counter on it, it is goaded, can't attack you or a permanent you control, and can't
 * block creatures you control."
 */
import { fail, literal, pattern, sequence } from '../../combinators';
import type { IrArg, IrNameArg, IrNoun } from '../../ir/types';
import { defineRule, family } from '../registry';
import { readQuotedAbility } from '../static/quoted';
import { type Clauses, makeClause } from './operands';

const ID = 'effect.held-by-counter';

const A = 'is goaded';
const B = "can['’]t attack you or a permanent you control";
const C = "can['’]t block creatures you control";
const BOUNDARY = '(?![\\p{L}\\p{N}])';

/** One to three of the items in their order, joined as an English list is: "A", "A and B", "A, B, and C". */
const ITEMS = new RegExp(
  `(?:${A}, ${B}, and ${C}|${A} and ${B}|${A} and ${C}|${B} and ${C}|${A}|${B}|${C})${BOUNDARY}`,
  'iu',
);

/**
 * `effect.held-by-counter`: "For as long as that creature has a duty counter on it, it is goaded, can't attack you or a permanent you control, and can't block creatures you control."
 * (Immortal Obligation; CR 611.2b, 122.1, 701.15a, 508.1a, 509.1a): the creature an instruction before it named is, while it has a counter of the kind, goaded by the controller, barred
 * from attacking the controller and the planeswalkers they control, and barred from blocking the creatures they control. The engine's `heldByCounter`. One to three of the items, in that
 * order, joined as a list is ("A", "A and B", "A, B, and C"). Not read: another subject than "that creature", "a" counter of no kind, another item, another order, "until end of turn".
 */
export const EFFECT_HELD_BY_COUNTER = defineRule<Clauses>({
  id: ID,
  family: 'effect',
  leading: ['for'],
  cites: [
    'CR 611.2b (Continuous Effects)',
    'CR 122.1 (Counters)',
    'CR 701.15a (Goad)',
    'CR 508.1a (Declare Attackers Step)',
    'CR 509.1a (Declare Blockers Step)',
  ],
  examples: [
    "for as long as that creature has a duty counter on it, it is goaded, can't attack you or a permanent you control, and can't block creatures you control",
    'For as long as that creature has a duty counter on it, it is goaded, can’t attack you or a permanent you control, and can’t block creatures you control',
    "for as long as that creature has a duty counter on it, it is goaded and can't block creatures you control",
    "for as long as that creature has a duty counter on it, it can't attack you or a permanent you control",
    'for as long as that creature has a duty counter on it, it is goaded',
  ],
  rejects: [
    "for as long as that creature has a counter on it, it is goaded, can't attack you or a permanent you control, and can't block creatures you control",
    "for as long as target creature has a duty counter on it, it is goaded, can't attack you or a permanent you control, and can't block creatures you control",
    "for as long as that creature has a duty counter on it, it is goaded, can't attack you or a permanent you control, and can't block creatures you control until end of turn",
    "for as long as that creature has a duty counter on it, it is goaded, can't block creatures you control, and can't attack you or a permanent you control",
    "for as long as that creature has a duty counter on it, it is goaded, can't attack you or a permanent you control and can't block creatures you control",
    "for as long as that creature has a duty counter on it, it is goaded, can't attack you, and can't block creatures you control",
    "for as long as that creature has a duty counter on it, it is goaded and can't attack you or a permanent you control, and can't block creatures you control",
    "for as long as that creature has a duty counter on it, it can't block creatures an opponent controls",
    'as long as that creature has a duty counter on it, it is goaded',
    'for as long as that creature has a duty counter on it, it is goaded,',
    'for as long as that creature has a duty counter on it, ',
  ],
  parse: (ctx, pos) => {
    const head = sequence(
      literal('for as long as '),
      family<IrNoun>('noun', { only: ['noun.that-object'] }),
      pattern(/ has an? ([a-z]+) counter on it, it /iu),
    )(ctx, pos);
    if (!head.ok) return head;
    const [, subject, counter] = head.value;
    if (!/^that creature$/iu.test(subject.filter.raw)) return fail(ctx, pos);
    const items = pattern(ITEMS)(ctx, head.pos);
    if (!items.ok) return items;
    const at = items.pos;
    const words = items.value[0];
    const found = [
      ...(new RegExp(A, 'iu').test(words) ? (['goaded'] as const) : []),
      ...(new RegExp(B, 'iu').test(words) ? (['cantAttackYou'] as const) : []),
      ...(new RegExp(C, 'iu').test(words) ? (['cantBlockYours'] as const) : []),
    ];
    // Nothing may follow that continues the sentence (",", "until end of turn").
    if (/^,/u.test(ctx.text.slice(at))) return fail(ctx, pos);
    const span = { start: pos, end: at };
    const named: IrNameArg = {
      kind: 'name',
      name: (counter[1] ?? '').toLowerCase(),
      span,
      rule: ID,
    };
    const args: Record<string, IrArg> = { objects: subject, counter: named };
    for (const key of found) {
      args[key] = { kind: 'flag', value: true, span, rule: ID };
    }
    return { ok: true, value: [makeClause(ID, 'heldByCounter', args, span)], pos: at };
  },
});

const ABILITY_ID = 'effect.ability-while-counter';

/**
 * `effect.ability-while-counter`: "For as long as that creature has a bounty counter on it, it has \"When this creature dies, each opponent draws a card and gains 2 life.\""
 * (Mathas, Fiend Seeker; CR 611.2b, 122.1, 613.1f): the creature an instruction before it named has the quoted ability only while it has a counter of the kind. The engine's `grantAbility`
 * with `whileHasCounter`. Not read: another subject than "that creature", "a" counter of no kind, "gains" for "has", a keyword, a quoted ability that is not triggered or activated.
 */
export const EFFECT_ABILITY_WHILE_COUNTER = defineRule<Clauses>({
  id: ABILITY_ID,
  family: 'effect',
  leading: ['for'],
  cites: [
    'CR 611.2b (Continuous Effects)',
    'CR 122.1 (Counters)',
    'CR 613.1f (Interaction of Continuous Effects)',
  ],
  examples: [
    'For as long as that creature has a bounty counter on it, it has "When ~ dies, each opponent draws a card and gains 2 life."',
  ],
  rejects: [
    'For as long as target creature has a bounty counter on it, it has "When ~ dies, draw a card."',
    'For as long as that creature has a counter on it, it has "When ~ dies, draw a card."',
    'For as long as that creature has a bounty counter on it, it gains "When ~ dies, draw a card."',
    'For as long as that creature has a bounty counter on it, it has flying',
    'For as long as that creature has a bounty counter on it, it has "Flying."',
    'as long as that creature has a bounty counter on it, it has "When ~ dies, draw a card."',
  ],
  parse: (ctx, pos) => {
    const head = sequence(
      literal('for as long as '),
      family<IrNoun>('noun', { only: ['noun.that-object'] }),
      pattern(/ has an? ([a-z]+) counter on it, it has /iu),
    )(ctx, pos);
    if (!head.ok) return head;
    const [, subject, counter] = head.value;
    if (!/^that creature$/iu.test(subject.filter.raw)) return fail(ctx, pos);
    const quoted = readQuotedAbility(ctx, head.pos, { mana: false });
    if (!quoted.ok) return quoted;
    const kind = quoted.value.ability.kind;
    if (kind !== 'triggered' && kind !== 'activated') return fail(ctx, pos);
    const span = { start: pos, end: quoted.pos };
    const named: IrNameArg = {
      kind: 'name',
      name: (counter[1] ?? '').toLowerCase(),
      span,
      rule: ABILITY_ID,
    };
    return {
      ok: true,
      value: [
        makeClause(
          ABILITY_ID,
          'grantAbilityWhileCounter',
          { objects: subject, counter: named, ability: quoted.value },
          span,
        ),
      ],
      pos: quoted.pos,
    };
  },
});

const LOSE_ID = 'effect.lose-land-types-while-counter';

/**
 * `effect.lose-land-types-while-counter`: "For as long as that land has a blight counter on it, it loses all land types and abilities and has \"{T}: Add {C}.\"" (Ultima, Origin of Oblivion;
 * CR 611.2b, 122.1, 205.3i, 613.1d, 613.1f): the land an instruction before it named loses its land types and its abilities and has the quoted mana ability, only while it has a counter of
 * the kind. The engine's `setTypes.loseLandTypes`, `loseAllAbilities` and `grantAbility`, each `whileHasCounter`. Not read: another subject than "that land", "a" counter of no kind, only
 * the types or only the abilities, a quoted ability that is not a mana ability.
 */
export const EFFECT_LOSE_LAND_TYPES_WHILE_COUNTER = defineRule<Clauses>({
  id: LOSE_ID,
  family: 'effect',
  leading: ['for'],
  cites: [
    'CR 611.2b (Continuous Effects)',
    'CR 122.1 (Counters)',
    'CR 205.3i (Subtypes)',
    'CR 613.1d (Interaction of Continuous Effects)',
    'CR 613.1f (Interaction of Continuous Effects)',
  ],
  examples: [
    'For as long as that land has a blight counter on it, it loses all land types and abilities and has "{T}: Add {C}."',
  ],
  rejects: [
    'For as long as target land has a blight counter on it, it loses all land types and abilities and has "{T}: Add {C}."',
    'For as long as that creature has a blight counter on it, it loses all land types and abilities and has "{T}: Add {C}."',
    'For as long as that land has a counter on it, it loses all land types and abilities and has "{T}: Add {C}."',
    'For as long as that land has a blight counter on it, it loses all abilities and has "{T}: Add {C}."',
    'For as long as that land has a blight counter on it, it loses all land types and abilities and has "When ~ dies, draw a card."',
    'For as long as that land has a blight counter on it, it loses all land types and abilities',
  ],
  parse: (ctx, pos) => {
    const head = sequence(
      literal('for as long as '),
      family<IrNoun>('noun', { only: ['noun.that-object'] }),
      pattern(/ has an? ([a-z]+) counter on it, it loses all land types and abilities and has /iu),
    )(ctx, pos);
    if (!head.ok) return head;
    const [, subject, counter] = head.value;
    if (!/^that land$/iu.test(subject.filter.raw)) return fail(ctx, pos);
    const quoted = readQuotedAbility(ctx, head.pos, { mana: true });
    if (!quoted.ok) return quoted;
    if (quoted.value.ability.kind !== 'activated') return fail(ctx, pos);
    const span = { start: pos, end: quoted.pos };
    const named: IrNameArg = {
      kind: 'name',
      name: (counter[1] ?? '').toLowerCase(),
      span,
      rule: LOSE_ID,
    };
    const args = { objects: subject, counter: named, ability: quoted.value };
    return {
      ok: true,
      value: [makeClause(LOSE_ID, 'loseLandTypesWhileCounter', args, span)],
      pos: quoted.pos,
    };
  },
});

export const HELD_BY_COUNTER_EFFECT_RULES = [
  EFFECT_HELD_BY_COUNTER,
  EFFECT_ABILITY_WHILE_COUNTER,
  EFFECT_LOSE_LAND_TYPES_WHILE_COUNTER,
];
