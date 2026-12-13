/**
 * Static ability rule of a group that loses its abilities and has base power and toughness (Sludge Monster): "Non-Horror creatures with slime counters on them lose all abilities
 * and have base power and toughness 2/2." (CR 613.1f abilities, 613.4b base power and toughness, 613.7 timestamps, 604.1). The same two effects as `static.attached-becomes`, said of a
 * group the permanent names instead of the permanent it is attached to.
 */
import { fail, literal, pattern, sequence } from '../../combinators';
import type { IrNoun, IrStatic } from '../../ir/types';
import { BASE_PT } from '../effect/becomes';
import { defineRule, family, quietly } from '../registry';
import { quotedMana } from './grants';

const GROUPS = [
  'noun.plain-permanents',
  'noun.other-permanents',
  'noun.other-subtype-permanents',
  'noun.all-permanents',
];

/**
 * `static.group-loses-abilities-base-pt`: "Non-Horror creatures with slime counters on them lose all abilities and have base power and toughness 2/2." The engine's static
 * `loseAllAbilities` and `setPt` with the group as the subject (layers 6 and 7b; counters and +N/+N effects still apply on top, CR 613.4c). The group is named by types, colors and
 * counters, which no layer 6 effect changes (the engine refuses a group that names a keyword). Not read: a singular subject, one effect alone, other effects after them, a duration or a
 * condition, "all other abilities", base power and toughness that are not numbers.
 */
export const STATIC_GROUP_LOSES_ABILITIES_BASE_PT = defineRule<IrStatic>({
  id: 'static.group-loses-abilities-base-pt',
  family: 'static',
  leading: [],
  cites: [
    'CR 613.1f (Interaction of Continuous Effects)',
    'CR 613.4b (Interaction of Continuous Effects)',
    'CR 613.7 (Interaction of Continuous Effects)',
    'CR 604.1 (Handling Static Abilities)',
  ],
  examples: [
    'Non-Horror creatures with slime counters on them lose all abilities and have base power and toughness 2/2.',
    'Creatures you control lose all abilities and have base power and toughness 1/1.',
  ],
  rejects: [
    'Non-Horror creatures with slime counters on them lose all abilities and have base power and toughness 2/2',
    'Non-Horror creatures with slime counters on them lose all abilities.',
    'Non-Horror creatures with slime counters on them have base power and toughness 2/2.',
    'Non-Horror creatures with slime counters on them lose all abilities and have power and toughness 2/2.',
    'Non-Horror creatures with slime counters on them lose all abilities and have base power and toughness 2/2 until end of turn.',
    'Non-Horror creatures with slime counters on them lose all abilities and have base power and toughness X/X.',
    'Non-Horror creatures with slime counters on them loses all abilities and have base power and toughness 2/2.',
    'Non-Horror creatures with slime counters on them lose all other abilities and have base power and toughness 2/2.',
    'Non-Horror creatures with slime counters on them lose all abilities and have base power and toughness 2/2 and flying.',
    'Enchanted creature loses all abilities and has base power and toughness 2/2.',
  ],
  parse: (ctx, pos) => {
    const subject = family<IrNoun>('noun', { only: GROUPS })(ctx, pos);
    if (!subject.ok) return subject;
    if (!subject.value.plural) return fail(ctx, pos);
    const r = sequence(
      pattern(/ lose all abilities and have /iu),
      BASE_PT('static.group-loses-abilities-base-pt'),
      literal('.'),
    )(ctx, subject.pos);
    if (!r.ok) return r;
    const [, basePt] = r.value;
    return {
      ok: true,
      value: {
        kind: 'static',
        subject: subject.value,
        effects: [
          { kind: 'loseAllAbilities' },
          { kind: 'basePt', power: basePt.power, toughness: basePt.toughness },
        ],
        span: { start: pos, end: r.pos },
        rule: 'static.group-loses-abilities-base-pt',
      },
      pos: r.pos,
    };
  },
});

/**
 * `static.group-base-pt-loses-creature-types`: "Nonlegendary creatures enchanted player controls have base power and toughness 3/3 and lose all creature types." (Curse of Conformity;
 * CR 613.4b base power and toughness, 205.3m and 613.1d creature types, 613.7 timestamps, 303.4m). The engine's static `setPt` and `setTypes` with `loseCreatureTypes`, the group as the
 * subject (layers 4 and 7b; counters and +N/+N effects still apply on top, CR 613.4c; a changeling still loses every type, CR 613.3). Not read: a singular subject, one effect alone,
 * the effects in the other order, a duration or a condition, "all other", base power and toughness that are not numbers, "have the creature types".
 */
export const STATIC_GROUP_BASE_PT_LOSES_CREATURE_TYPES = defineRule<IrStatic>({
  id: 'static.group-base-pt-loses-creature-types',
  family: 'static',
  leading: [],
  cites: [
    'CR 613.4b (Interaction of Continuous Effects)',
    'CR 613.1d (Interaction of Continuous Effects)',
    'CR 205.3m (Subtypes)',
    'CR 613.7 (Interaction of Continuous Effects)',
    'CR 303.4m (Aura)',
  ],
  examples: [
    'Nonlegendary creatures enchanted player controls have base power and toughness 3/3 and lose all creature types.',
    'Creatures your opponents control have base power and toughness 1/1 and lose all creature types.',
  ],
  rejects: [
    'Nonlegendary creatures enchanted player controls have base power and toughness 3/3 and lose all creature types',
    'Nonlegendary creatures enchanted player controls lose all creature types.',
    'Nonlegendary creatures enchanted player controls have base power and toughness 3/3.',
    'Nonlegendary creatures enchanted player controls lose all creature types and have base power and toughness 3/3.',
    'Nonlegendary creatures enchanted player controls have base power and toughness 3/3 and loses all creature types.',
    'Nonlegendary creatures enchanted player controls have base power and toughness 3/3 and lose all other creature types.',
    'Nonlegendary creatures enchanted player controls have base power and toughness X/X and lose all creature types.',
    'Nonlegendary creatures enchanted player controls have base power and toughness 3/3 and lose all creature types until end of turn.',
    'Enchanted creature has base power and toughness 3/3 and loses all creature types.',
  ],
  parse: (ctx, pos) => {
    const subject = family<IrNoun>('noun', { only: GROUPS })(ctx, pos);
    if (!subject.ok) return subject;
    if (!subject.value.plural) return fail(ctx, pos);
    const r = sequence(
      pattern(/ have /iu),
      BASE_PT('static.group-base-pt-loses-creature-types'),
      pattern(/ and lose all creature types(?![\p{L}\p{N}])/iu),
      literal('.'),
    )(ctx, subject.pos);
    if (!r.ok) return r;
    const [, basePt] = r.value;
    return {
      ok: true,
      value: {
        kind: 'static',
        subject: subject.value,
        effects: [
          { kind: 'basePt', power: basePt.power, toughness: basePt.toughness },
          { kind: 'loseCreatureTypes' },
        ],
        span: { start: pos, end: r.pos },
        rule: 'static.group-base-pt-loses-creature-types',
      },
      pos: r.pos,
    };
  },
});

/**
 * `static.group-has-mana-ability-and-loses-others`: "All lands have "{T}: Add one mana of any color" and lose all other abilities." (Toxicrene; CR 613.1f Layer 6 abilities, 613.7
 * timestamps, 605.1a mana abilities): a group has one mana ability in quotes and loses every other ability, in the one effect, so the ability it is given stays (the lowering keeps the
 * order the text says: the abilities go, then the mana ability is given, both with the timestamp of the permanent). The engine's `loseAllAbilities` and `grantAbility` with the group as
 * the subject. Not read: another ability than a mana ability in the quotes, "all abilities" (no "other"), the singular, other effects, a duration or a condition, the quote and the
 * loss in the other order.
 */
export const STATIC_GROUP_HAS_MANA_ABILITY_AND_LOSES_OTHERS = defineRule<IrStatic>({
  id: 'static.group-has-mana-ability-and-loses-others',
  family: 'static',
  leading: [],
  cites: [
    'CR 613.1f (Interaction of Continuous Effects)',
    'CR 613.7 (Interaction of Continuous Effects)',
    'CR 605.1a (Mana Abilities)',
  ],
  examples: [
    'All lands have "{T}: Add one mana of any color" and lose all other abilities.',
    'All lands have "{T}: Add {C}" and lose all other abilities.',
  ],
  rejects: [
    'All lands have "{T}: Add one mana of any color" and lose all abilities.',
    'All lands have "{T}: Add one mana of any color" and lose all other abilities',
    'All land has "{T}: Add one mana of any color" and loses all other abilities.',
    'All lands have "{T}: Add one mana of any color" and lose all other abilities until end of turn.',
    'All lands have "{T}: Add one mana of any color" and have flying.',
    'All lands lose all other abilities and have "{T}: Add one mana of any color".',
    'All lands have "Sacrifice ~: Draw a card." and lose all other abilities.',
    'All lands have "{T}: Add one mana of any color" and lose all other abilities. Draw a card.',
  ],
  parse: (ctx, pos) => {
    const subject = family<IrNoun>('noun', { only: GROUPS })(ctx, pos);
    if (!subject.ok) return subject;
    if (!subject.value.plural) return fail(ctx, pos);
    const head = literal(' have ')(ctx, subject.pos);
    if (!head.ok) return head;
    const granted = quotedMana(false)(ctx, head.pos);
    if (!granted.ok) return granted;
    const tail = literal(' and lose all other abilities.')(ctx, granted.pos);
    if (!tail.ok) return tail;
    return {
      ok: true,
      value: {
        kind: 'static',
        subject: subject.value,
        // The abilities go first and the one it is given comes after, so it stays (CR 613.7: effects of one source keep the order they are written in).
        effects: [{ kind: 'loseAllAbilities' }, ...granted.value],
        span: { start: pos, end: tail.pos },
        rule: 'static.group-has-mana-ability-and-loses-others',
      },
      pos: tail.pos,
    };
  },
});

export const GROUP_LOSES_STATIC_RULES = [
  STATIC_GROUP_LOSES_ABILITIES_BASE_PT,
  STATIC_GROUP_BASE_PT_LOSES_CREATURE_TYPES,
].map(quietly);

/** Before `static.permanents`, which reads the group and the quoted ability and stops at the quote. */
export const GROUP_LOSES_EARLY_STATIC_RULES = [STATIC_GROUP_HAS_MANA_ABILITY_AND_LOSES_OTHERS].map(
  quietly,
);
