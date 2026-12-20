/**
 * Conditions of the Virtue and Valor deck (issue 139): what the permanent an Aura enchants is ("enchanted permanent is a creature", Careful Cultivation) and how many Auras are
 * attached to the permanent itself ("~ is enchanted by exactly one Aura", Timber Paladin). Read after "as long as" of a static ability (CR 611.3a), where the engine reads the host
 * through layers 1, 4 and 5 and the attachments themselves (CR 613.8).
 */
import { choice, fail, map, pattern } from '../../combinators';
import type { IrCondition } from '../../ir/types';
import { BOUNDARY } from '../noun/phrases';
import { defineRule, spanned } from '../registry';

/**
 * `condition.host-is-creature`: "enchanted permanent is a creature" (CR 303.4b, 205.2: the permanent an Aura is attached to is a creature now, through layers 1 and 4 (an animated
 * land counts)). The engine's `objectMatches` of the permanent the source is attached to, with the type. Issue 1129 (Rune of Mortality, CR 301.5, 205.3g): or "is an Equipment", the
 * artifact subtype. Only "enchanted". Not read: "equipped permanent is a creature", "enchanted permanent is an artifact", "enchanted permanent isn't a creature", "enchanted creature
 * is a creature", "enchanted permanent is a creature or".
 */
export const CONDITION_HOST_IS_CREATURE = defineRule<IrCondition>({
  id: 'condition.host-is-creature',
  family: 'condition',
  leading: ['enchanted'],
  cites: ['CR 303.4b (Auras)', 'CR 205.2 (Card Types)', 'CR 611.3a (Continuous Effects)'],
  examples: [
    'enchanted permanent is a creature',
    'Enchanted permanent is a creature',
    'enchanted permanent is an Equipment',
  ],
  rejects: [
    'enchanted permanent is a creature.',
    'equipped permanent is a creature',
    'enchanted permanent is an artifact',
    "enchanted permanent isn't a creature",
    'enchanted creature is a creature',
    'enchanted permanent is a creature or',
    'enchanted permanent is a creature and',
    'enchanted permanent is',
    'enchanted permanent is an Equipment or a creature',
    'equipped permanent is an Equipment',
    'enchanted permanent is a Equipment',
  ],
  parse: (ctx, pos) => {
    const r = spanned(
      pattern(
        new RegExp(
          `enchanted permanent is (a creature|an Equipment)${BOUNDARY}(?! (?:or|and)${BOUNDARY})`,
          'iu',
        ),
      ),
    )(ctx, pos);
    if (!r.ok) return r;
    const equipment = /equipment$/iu.test(ctx.text.slice(pos, r.pos));
    return {
      ok: true,
      value: {
        kind: 'condition',
        test: {
          kind: 'attachedTo',
          filter: equipment
            ? { subtypes: ['Equipment'], raw: 'enchanted permanent is an Equipment' }
            : { types: ['creature'], raw: 'enchanted permanent is a creature' },
          via: 'enchanted',
        },
        span: { start: pos, end: r.pos },
        rule: 'condition.host-is-creature',
      },
      pos: r.pos,
    };
  },
});

const COUNTS = new Map<string, number>([
  ['one', 1],
  ['two', 2],
]);

/**
 * `condition.this-enchanted-by-count`: "~ is enchanted by exactly one Aura", "~ is enchanted by exactly two Auras", "~ is enchanted by three or more Auras" (CR 303.4, 611.3a: the
 * Auras attached to the permanent, of any controller, counted as the board changes). The engine's `amountIs` of a `countOf` of the Auras attached to the source. "One" and "two" are
 * read with "exactly" and the singular or the plural that goes with them, "three or more" with the plural. Not read: "exactly three Auras", "at least two Auras", "exactly one Aura you
 * control", "an Aura", "exactly one Equipment", "exactly one Auras", "exactly two Aura", "enchanted by one Aura".
 */
export const CONDITION_THIS_ENCHANTED_BY_COUNT = defineRule<IrCondition>({
  id: 'condition.this-enchanted-by-count',
  family: 'condition',
  leading: ['~'],
  cites: ['CR 303.4 (Auras)', 'CR 611.3a (Continuous Effects)'],
  examples: [
    '~ is enchanted by exactly one Aura',
    '~ is enchanted by exactly two Auras',
    '~ is enchanted by three or more Auras',
  ],
  rejects: [
    '~ is enchanted by exactly one Aura.',
    '~ is enchanted by exactly three Auras',
    '~ is enchanted by at least two Auras',
    '~ is enchanted by exactly one Aura you control',
    '~ is enchanted by an Aura',
    '~ is enchanted by exactly one Equipment',
    '~ is enchanted by exactly one Auras',
    '~ is enchanted by exactly two Aura',
    '~ is enchanted by one Aura',
    '~ is enchanted by three or more Aura',
    '~ is enchanted',
  ],
  parse: (ctx, pos) => {
    const r = spanned(
      choice(
        map(
          pattern(new RegExp(`~ is enchanted by exactly (one|two) (Auras?)${BOUNDARY}`, 'u')),
          (m) => ({ exactly: m[1] ?? '', noun: m[2] ?? '' }),
        ),
        map(
          pattern(new RegExp(`~ is enchanted by three or more (Auras?)${BOUNDARY}`, 'u')),
          (m) => ({ exactly: '', noun: m[1] ?? '' }),
        ),
      ),
    )(ctx, pos);
    if (!r.ok) return r;
    const { exactly, noun } = r.value.value;
    const value = exactly === '' ? 3 : COUNTS.get(exactly);
    // "one Aura", "two Auras", "three or more Auras": the noun's number agrees with the count.
    if (value === undefined || (noun === 'Aura') !== (value === 1)) return fail(ctx, pos);
    return {
      ok: true,
      value: {
        kind: 'condition',
        test: {
          kind: 'attachedCount',
          attachment: { subtypes: ['Aura'], raw: noun },
          compare: exactly === '' ? { cmp: 'atLeast', value } : { cmp: 'equal', value },
        },
        span: { start: pos, end: r.pos },
        rule: 'condition.this-enchanted-by-count',
      },
      pos: r.pos,
    };
  },
});

const WORD_COUNTS = new Map<string, number>([
  ['two', 2],
  ['three', 3],
  ['four', 4],
]);

/**
 * `condition.equipment-attached-to-it`: "two or more Equipment are attached to it" (Brass Knuckles; CR 301.5, 611.3a: the Equipment attached to the permanent, of any controller, counted
 * as the board changes). "It" is the permanent the Equipment is attached to, the one the statement is about ("Equipped creature has double strike as long as ..."). The engine's
 * `amountIs` of a `countOf` of the Equipment attached to that host, this one included. Not read: "one or more", "exactly", "at least", "Auras" or "Aura" (the plural noun is
 * Equipment, which has no other form), "attached to ~", "attached to that creature", "are attached to it and".
 */
export const CONDITION_EQUIPMENT_ATTACHED_TO_IT = defineRule<IrCondition>({
  id: 'condition.equipment-attached-to-it',
  family: 'condition',
  leading: ['two', 'three', 'four'],
  cites: ['CR 301.5 (Equipment)', 'CR 611.3a (Continuous Effects)'],
  examples: [
    'two or more Equipment are attached to it',
    'three or more Equipment are attached to it',
  ],
  rejects: [
    'two or more Equipment are attached to it.',
    'one or more Equipment are attached to it',
    'two Equipment are attached to it',
    'two or more Auras are attached to it',
    'two or more Equipment are attached to ~',
    'two or more Equipment are attached to that creature',
    'two or more Equipment is attached to it',
    'two or more Equipment are attached to it and',
  ],
  parse: (ctx, pos) => {
    const r = spanned(
      pattern(new RegExp(`(two|three|four) or more Equipment are attached to it${BOUNDARY}`, 'u')),
    )(ctx, pos);
    if (!r.ok) return r;
    const value = WORD_COUNTS.get(r.value.value[1] ?? '');
    if (value === undefined) return fail(ctx, pos);
    return {
      ok: true,
      value: {
        kind: 'condition',
        test: {
          kind: 'attachedCount',
          attachment: { subtypes: ['Equipment'], raw: 'Equipment' },
          compare: { cmp: 'atLeast', value },
          onHost: true,
        },
        span: { start: pos, end: r.pos },
        rule: 'condition.equipment-attached-to-it',
      },
      pos: r.pos,
    };
  },
});

export const VIRTUE_AURA_CONDITION_RULES = [
  CONDITION_HOST_IS_CREATURE,
  CONDITION_THIS_ENCHANTED_BY_COUNT,
  CONDITION_EQUIPMENT_ATTACHED_TO_IT,
];
