/**
 * Static ability rules of the colors of an object: "~ is all colors." (Transguild Courier, Fallaji Wayfarer; CR 105.1, 604.3, 613.1e), the engine's `allColors`, and "Each other
 * multicolored creature you control gets +1/+1 for each of its colors." (Knight of New Alara; CR 105.2, 613.4c), the engine's `colorsOfAffected`.
 */
import { fail, literal, optional, pattern, quiet, sequence } from '../../combinators';
import type { IrNoun, IrStatic } from '../../ir/types';
import { defineRule, family, quietly } from '../registry';
import { staticOf } from './angels-words';

/**
 * `static.is-all-colors`: "~ is all colors." (CR 105.1: the five colors; CR 604.3, 613.3: a characteristic-defining ability, which works in every zone and is applied first in the color
 * layer). Said of the permanent itself, whose name or type the text may use ("This creature"). Fallaji Wayfarer adds a second sentence, "This ability doesn't affect its color identity."
 * (CR 903.4: the color identity is read from the card's mana cost and text, never from its colors), which is read with it and changes nothing. Not read: another subject, a group ("Creatures you
 * control are all colors"), a condition or a duration, "all colors" in addition to another color, any other second sentence.
 */
export const STATIC_IS_ALL_COLORS = defineRule<IrStatic>({
  id: 'static.is-all-colors',
  family: 'static',
  leading: [],
  cites: [
    'CR 105.1 (Colors)',
    'CR 604.3 (Handling Static Abilities)',
    'CR 613.1e (Interaction of Continuous Effects)',
    'CR 903.4 (Commander)',
  ],
  examples: [
    '~ is all colors.',
    '~ is all colors. This ability doesn’t affect its color identity.',
    "~ is all colors. This ability doesn't affect its color identity.",
  ],
  rejects: [
    '~ is all colors',
    '~ is all colors until end of turn.',
    '~ is all colors and has flying.',
    '~ is all colors. This ability affects its color identity.',
    "~ is all colors. This ability doesn't affect its color identity",
    '~ is every color.',
    '~ is all color.',
    'Creatures you control are all colors.',
    'Enchanted creature is all colors.',
    '~ is all colors in addition to its other colors.',
  ],
  parse: (ctx, pos) => {
    const r = sequence(
      quiet(family<IrNoun>('noun', { only: ['noun.self'] })),
      pattern(/ is all colors(?![\p{L}\p{N}])/iu),
      literal('.'),
      optional(pattern(/ this ability doesn['’]t affect its color identity\./iu), undefined),
    )(ctx, pos);
    if (!r.ok) return r;
    const [noun] = r.value;
    return {
      ok: true,
      value: staticOf('static.is-all-colors', noun, [{ kind: 'allColors' }], pos, r.pos),
      pos: r.pos,
    };
  },
});

/**
 * `static.pt-for-each-of-its-colors`: "Each other multicolored creature you control gets +1/+1 for each of its colors." (CR 105.2: how many of the five colors an object has, a color counted once;
 * CR 611.3a, 613.4c: the bonus follows the colors the creature has now and is not locked in). A bonus for each creature of the group on its own, +1 or +0 for each of power and toughness
 * (not both 0). Not read: another step, a subject that is not creatures with a color count, a duration, "for each color among" a group, another count.
 */
export const STATIC_PT_FOR_EACH_OF_ITS_COLORS = defineRule<IrStatic>({
  id: 'static.pt-for-each-of-its-colors',
  family: 'static',
  leading: ['each'],
  cites: [
    'CR 105.2 (Colors)',
    'CR 611.3a (Continuous Effects)',
    'CR 613.4c (Interaction of Continuous Effects)',
    'CR 604.1 (Handling Static Abilities)',
  ],
  examples: [
    'Each other multicolored creature you control gets +1/+1 for each of its colors.',
    'Each multicolored creature you control gets +1/+0 for each of its colors.',
  ],
  rejects: [
    'Each other multicolored creature you control gets +1/+1 for each of its colors',
    'Each other multicolored creature you control gets +2/+2 for each of its colors.',
    'Each other multicolored creature you control gets +0/+0 for each of its colors.',
    'Each other multicolored creature you control gets -1/-1 for each of its colors.',
    'Each other multicolored creature you control gets +1/+1 for each of its color.',
    'Each other multicolored creature you control gets +1/+1 for each color among permanents you control.',
    'Each other creature you control gets +1/+1 for each of its colors.',
    'Each other multicolored creature gets +1/+1 for each of its colors.',
    'Each other multicolored creature you control gets +1/+1 for each of its colors until end of turn.',
    'Each other multicolored land you control gets +1/+1 for each of its colors.',
  ],
  parse: (ctx, pos) => {
    const r = sequence(
      quiet(family<IrNoun>('noun', { only: ['noun.each-permanent'] })),
      pattern(/ gets \+([01])\/\+([01])(?![\p{L}\p{N}/])/u),
      pattern(/ for each of its colors(?![\p{L}\p{N}])/iu),
      literal('.'),
    )(ctx, pos);
    if (!r.ok) return r;
    const [subject, step] = r.value;
    const power = Number(step[1]);
    const toughness = Number(step[2]);
    if (power === 0 && toughness === 0) return fail(ctx, pos);
    // Only the creatures that have a color count and are yours: nothing else of the subject is dropped.
    const { raw: _raw, zone, types, controller, colorCount, ...rest } = subject.filter;
    void _raw;
    if (
      types?.join() !== 'creature' ||
      controller !== 'you' ||
      colorCount === undefined ||
      (zone !== undefined && zone !== 'battlefield') ||
      Object.keys(rest).length > 0
    ) {
      return fail(ctx, pos);
    }
    return {
      ok: true,
      value: staticOf(
        'static.pt-for-each-of-its-colors',
        subject,
        [{ kind: 'ptColorsOfAffected', power: power === 1, toughness: toughness === 1 }],
        pos,
        r.pos,
      ),
      pos: r.pos,
    };
  },
});

/**
 * `static.each-is-all-colors`: "Each nonland permanent you control is all colors." (Leyline of the Guildpact; CR 105.1, 611.3a, 613.1e): the permanents of the group have the five colors while the
 * source is on the battlefield, replacing the ones they had (CR 105.3), in layer 5. Said of a group with "each"; lowered to the engine's static `setColors`. Not read: a group that does not say
 * "each", "in addition to their other colors", a condition or a duration.
 */
export const STATIC_EACH_IS_ALL_COLORS = defineRule<IrStatic>({
  id: 'static.each-is-all-colors',
  family: 'static',
  leading: ['each'],
  cites: [
    'CR 105.1 (Colors)',
    'CR 105.3 (Colors)',
    'CR 611.3a (Continuous Effects)',
    'CR 613.1e (Interaction of Continuous Effects)',
  ],
  examples: [
    'Each nonland permanent you control is all colors.',
    'Each creature you control is all colors.',
  ],
  rejects: [
    'Each nonland permanent you control is all colors',
    'Each nonland permanent you control is all colors until end of turn.',
    'Each nonland permanent you control is all colors in addition to its other colors.',
    'Each nonland permanent you control is every color.',
    'Each nonland permanent you control is all colors and has flying.',
  ],
  parse: (ctx, pos) => {
    const r = sequence(
      quiet(family<IrNoun>('noun', { only: ['noun.each-permanent'] })),
      pattern(/ is all colors(?![\p{L}\p{N}])/iu),
      literal('.'),
    )(ctx, pos);
    if (!r.ok) return r;
    const [subject] = r.value;
    return {
      ok: true,
      value: staticOf(
        'static.each-is-all-colors',
        subject,
        [{ kind: 'setColors', colors: ['white', 'blue', 'black', 'red', 'green'] }],
        pos,
        r.pos,
      ),
      pos: r.pos,
    };
  },
});

export const ALL_COLORS_STATIC_RULES = [
  STATIC_IS_ALL_COLORS,
  STATIC_EACH_IS_ALL_COLORS,
  STATIC_PT_FOR_EACH_OF_ITS_COLORS,
].map(quietly);
