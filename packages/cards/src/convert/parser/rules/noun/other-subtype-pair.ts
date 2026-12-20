/**
 * Noun rule of the day and night work (issue 345, Hound Tamer // Untamed Pup): "other Wolves and Werewolves you control" (CR 205.3m, 611.3a), the subject of "Other Wolves and
 * Werewolves you control have trample."; Yuriko deck (issue 1120, Silver-Fur Master): "other Ninja and Rogue creatures you control", the two types said in the singular before "creatures", the
 * subject of "Other Ninja and Rogue creatures you control get +1/+1." (the creatures that are a Ninja or a Rogue or both); Judith deck (issue 1137, Raphael, Fiendish Savior): "other Demons,
 * Devils, Imps, and Tieflings you control", a list of more than two.
 */
import { fail, literal, many, map, optional, pattern, sequence } from '../../combinators';
import type { IrFilter, IrNoun } from '../../ir/types';
import { defineRule, node } from '../registry';
import { CREATURE_TYPES } from './creature-types';
import { NO_PARTS, toFilter } from './phrases';
import { SUBTYPE_WORD_NUMBERED } from './subtypes';

/**
 * `noun.other-subtype-pair`: "other Wolves and Werewolves you control": `noun.subtype-pair` with "other": two creature types said in the plural, joined by "and", one "you control"
 * for both, and every such permanent but the source (CR 611.3a). The engine's `anyOf` of the two types with the controller on the group and the noun's `other`. Not read: no "other", a
 * controller other than "you", no controller, one type, a third type, a type said in the singular (a type that is its own plural, "Treefolk", is both), a word that is no creature type, the same type twice.
 * With "creatures" after the second type both types are said in the singular instead (CR 205.3m: "Ninja and Rogue creatures" are the creatures with either type), and the group is creatures only.
 * Three or more types are a list with commas and ", and" before the last ("other Demons, Devils, Imps, and Tieflings you control"), all in the plural, every one different; a list is not read
 * with "creatures" after it, nor without the comma before "and".
 */
export const NOUN_OTHER_SUBTYPE_PAIR = defineRule<IrNoun>({
  id: 'noun.other-subtype-pair',
  family: 'noun',
  leading: ['other'],
  cites: ['CR 205.3m (Subtypes)', 'CR 611.3a (Continuous Effects)'],
  examples: [
    'other Wolves and Werewolves you control',
    'other Skeletons and Zombies you control',
    'other Elves and Wolves you control',
    // A type that is its own plural (Treefolk, Merfolk) reads in the plural slot.
    'other Plants and Treefolk you control',
    // Silver-Fur Master: two creature types said in the singular, then "creatures".
    'other Ninja and Rogue creatures you control',
    'other Elf and Treefolk creatures you control',
    // Raphael, Fiendish Savior: a list of four types.
    'other Demons, Devils, Imps, and Tieflings you control',
    'other Wolves, Werewolves, and Elves you control',
  ],
  rejects: [
    'Wolves and Werewolves you control',
    'other Wolves and Werewolves',
    'other Wolves and Werewolves your opponents control',
    'other Wolves you control',
    'other Wolves, Werewolves and Elves you control',
    'other Wolves, Werewolves, and Wolves you control',
    'other Wolves, Werewolf, and Elves you control',
    'other Wolf, Werewolf, and Elf creatures you control',
    'other Wolf and Werewolf you control',
    'other Wolves and Werewolf you control',
    'other Wolves and Bananas you control',
    'other Wolves and Wolves you control',
    'other Wolves or Werewolves you control',
    'another Wolves and Werewolves you control',
    'other Ninjas and Rogues creatures you control',
    'other Ninja and Rogue creatures',
    'other Ninja and Rogue creature you control',
    'other Ninja and Ninja creatures you control',
    'other Ninja and Equipment creatures you control',
  ],
  parse: node<IrFilter, IrNoun>(
    'noun.other-subtype-pair',
    (ctx, pos) => {
      const r = sequence(
        literal('other '),
        SUBTYPE_WORD_NUMBERED,
        // Raphael, Fiendish Savior: the middle of a list of three or more, each after a comma; the last then comes after ", and".
        many(map(sequence(literal(', '), SUBTYPE_WORD_NUMBERED), ([, w]) => w)),
        optional(
          map(literal(','), () => true),
          false,
        ),
        literal(' and '),
        SUBTYPE_WORD_NUMBERED,
        optional(
          map(literal(' creatures'), () => true),
          false,
        ),
        pattern(/ you control(?![\p{L}\p{N}'’])/iu),
      )(ctx, pos);
      if (!r.ok) return r;
      const [, first, middle, comma, , last, creatures] = r.value;
      const kinds = [first, ...middle, last];
      // A pair has no comma; a list has one before "and" and is said in the plural only.
      if (comma !== middle.length > 0 || (middle.length > 0 && creatures)) return fail(ctx, pos);
      // Without "creatures" both types are plural ("Wolves and Werewolves"); with it both are singular ("Ninja and Rogue creatures"). A type that is its own plural is both.
      const wrongNumber = creatures;
      if (
        new Set(kinds.map((w) => w.subtype)).size !== kinds.length ||
        kinds.some((w) => w.plural === wrongNumber || !CREATURE_TYPES.has(w.subtype))
      ) {
        return fail(ctx, pos);
      }
      const raw = ctx.text.slice(pos, r.pos);
      const base = toFilter(
        'battlefield',
        { ...NO_PARTS, controller: 'you', types: creatures ? ['creature'] : [] },
        raw,
      );
      const anyOf = kinds.map((w): IrFilter => ({ subtypes: [w.subtype], raw: w.subtype }));
      return { ok: true, value: { ...base, anyOf }, pos: r.pos };
    },
    (filter) => ({
      kind: 'noun',
      det: 'each',
      filter,
      upTo: false,
      plural: true,
      other: true,
    }),
  ),
});
