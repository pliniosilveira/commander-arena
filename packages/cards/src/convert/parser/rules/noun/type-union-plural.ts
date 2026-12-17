/**
 * Noun rule of the groups "Artifacts and creatures your opponents control", "Artifacts, creatures, and lands your opponents control", "Creatures and nonbasic lands your opponents control"
 * (Blind Obedience, Frozen Aether, Thalia, Heretic Cathar; CR 110.1, 205.2a, 205.4).
 */
import { choice, fail, literal, map, optional, pattern, sequence } from '../../combinators';
import type { IrFilter, IrNoun } from '../../ir/types';
import { defineRule, node } from '../registry';
import { BOUNDARY, CONTROL_SUFFIX, NO_PARTS, toFilter } from './phrases';

const TYPE = new RegExp(`(?:artifact|creature|enchantment|land|planeswalker)s${BOUNDARY}`, 'iu');

/** One member of the list: a permanent type said in the plural, "nonbasic" before a land. */
const MEMBER = map(
  sequence(optional(pattern(/nonbasic /iu), undefined), pattern(TYPE)),
  ([nonbasic, word]): IrFilter => {
    const type = (word[0] ?? '').toLowerCase().replace(/s$/u, '');
    return {
      types: [type],
      ...(nonbasic === undefined ? {} : { notSupertypes: ['basic'] }),
      raw: `${nonbasic === undefined ? '' : 'nonbasic '}${type}`,
    };
  },
);

/**
 * `noun.type-union-plural`: two or three permanent types said in the plural and joined by "and" ("Artifacts and creatures", "Artifacts, creatures, and lands"), each with
 * its own "nonbasic" if it is a land, then who controls them ("your opponents control", "you control") or nobody. Every permanent that is any of them, each once; the controller applies to all.
 * Not read: "or", "other", one type alone (`noun.plain-permanents`), a type said in the singular, a type that is not a permanent type, a subtype, a repeated type, a list with no "and", more than three
 * types, "nonbasic" before a type other than land.
 */
export const NOUN_TYPE_UNION_PLURAL = defineRule<IrNoun>({
  id: 'noun.type-union-plural',
  family: 'noun',
  leading: [],
  cites: ['CR 110.1 (Permanents)', 'CR 205.2a (Card Types)', 'CR 205.4 (Supertypes)'],
  examples: [
    'artifacts and creatures your opponents control',
    'artifacts and creatures',
    'artifacts, creatures, and lands your opponents control',
    'artifacts, creatures and lands',
    'creatures and nonbasic lands your opponents control',
    'artifacts and lands your opponents control',
  ],
  rejects: [
    'artifacts or creatures your opponents control',
    'creatures your opponents control',
    'artifacts and creature your opponents control',
    'artifacts and Goblins',
    'artifacts and artifacts',
    'artifacts and instants',
    'other artifacts and creatures',
    'artifacts, creatures, enchantments, and lands',
    'nonbasic artifacts and creatures',
    'artifacts and',
  ],
  parse: node<IrFilter, IrNoun>(
    'noun.type-union-plural',
    (ctx, pos) => {
      const first = MEMBER(ctx, pos);
      if (!first.ok) return first;
      const members: IrFilter[] = [first.value];
      let at = first.pos;
      for (;;) {
        const next = choice(
          map(sequence(literal(', '), MEMBER), ([, m]) => ({ m, last: false })),
          map(sequence(literal(', and '), MEMBER), ([, m]) => ({ m, last: true })),
          map(sequence(literal(' and '), MEMBER), ([, m]) => ({ m, last: true })),
        )(ctx, at);
        if (!next.ok) break;
        members.push(next.value.m);
        at = next.pos;
        if (next.value.last) break;
      }
      const types = members.map((m) => m.types?.[0] ?? '');
      const lands = members.filter((m) => m.notSupertypes !== undefined);
      if (
        members.length < 2 ||
        members.length > 3 ||
        new Set(types).size !== types.length ||
        lands.some((m) => m.types?.[0] !== 'land')
      ) {
        return fail(ctx, pos);
      }
      const controller = optional(CONTROL_SUFFIX, undefined)(ctx, at);
      if (!controller.ok) return controller;
      const raw = ctx.text.slice(pos, controller.pos);
      return {
        ok: true,
        value: {
          ...toFilter('battlefield', { ...NO_PARTS, controller: controller.value }, raw),
          anyOf: members,
        },
        pos: controller.pos,
      };
    },
    (filter) => ({
      kind: 'noun',
      det: 'each',
      filter,
      upTo: false,
      plural: true,
      other: false,
    }),
  ),
});

export const TYPE_UNION_PLURAL_NOUN_RULES = [NOUN_TYPE_UNION_PLURAL];
