/**
 * `static.attached-land-creature`: "Enchanted land is a 6/4 green Elemental creature. It's still a land." (Vastwood Zendikon; CR 613.1d, 613.1e, 613.1f, 613.4b, 205.1b, 303.4b):
 * the land an Aura is attached to is also a creature of the types named, with the colors, the numbers and the keywords written; it keeps its land types, so the card types and the
 * creature types are added (layer 4), then the colors (layer 5), the keywords (layer 6) and the base power and toughness (layer 7b). Not read: another subject than "enchanted land",
 * a color word that is not one color, "base power and toughness", a second type besides creature, a missing second sentence.
 */
import { fail, literal, map, optional, pattern, sequence } from '../../combinators';
import type { IrNoun, IrStatic, IrStaticEffect } from '../../ir/types';
import { COLOR, CREATURE_TYPE_LIST } from '../effect/becomes';
import { KEYWORD_WORDS } from '../keyword/list';
import { defineRule, family } from '../registry';

const ID = 'static.attached-land-creature';

export const STATIC_ATTACHED_LAND_CREATURE = defineRule<IrStatic>({
  id: ID,
  family: 'static',
  leading: ['enchanted'],
  cites: [
    'CR 613.1d (Interaction of Continuous Effects)',
    'CR 613.1e (Interaction of Continuous Effects)',
    'CR 613.1f (Interaction of Continuous Effects)',
    'CR 613.4b (Interaction of Continuous Effects)',
    'CR 205.1b (Type Line)',
    'CR 303.4b (Enchantments)',
  ],
  examples: [
    "Enchanted land is a 6/4 green Elemental creature. It's still a land.",
    "Enchanted land is a 4/4 Elemental creature with reach and haste. It's still a land.",
    "Enchanted land is a 2/6 white Wall creature with defender. It's still a land.",
  ],
  rejects: [
    "Enchanted land is a 6/4 green Elemental creature. It's still a land",
    'Enchanted land is a 6/4 green Elemental creature.',
    "Enchanted land is a 6/4 green Elemental creature with. It's still a land.",
    "Enchanted creature is a 6/4 green Elemental creature. It's still a land.",
    "Enchanted land is a green Elemental creature. It's still a land.",
    "Enchanted land is a 6/4 green Elemental. It's still a land.",
    "Enchanted land is a 6/4 green Elemental creature with base power and toughness 1/1. It's still a land.",
    "~ is a 6/4 green Elemental creature. It's still a land.",
  ],
  parse: (ctx, pos) => {
    const r = sequence(
      family<IrNoun>('noun', { only: ['noun.attached-permanent'] }),
      pattern(/ is an? (\d+)\/(\d+) /u),
      optional(
        map(sequence(COLOR, literal(' ')), ([c]) => c),
        null,
      ),
      CREATURE_TYPE_LIST,
      literal(' creature'),
      optional(
        map(sequence(literal(' with '), KEYWORD_WORDS), ([, k]) => k),
        [] as string[],
      ),
      pattern(/\. It['’]s still a land\./u),
    )(ctx, pos);
    if (!r.ok) return r;
    const [subject, pt, colors, subtypes, , keywords] = r.value;
    if (subject.filter.types?.length !== 1 || subject.filter.types[0] !== 'land') {
      return fail(ctx, pos);
    }
    const effects: IrStaticEffect[] = [
      { kind: 'addTypes', subtypes, types: ['creature'] },
      ...(colors === null ? [] : [{ kind: 'setColors' as const, colors }]),
      ...keywords.map((keyword) => ({ kind: 'grantKeyword' as const, keyword })),
      { kind: 'basePt', power: Number(pt[1]), toughness: Number(pt[2]) },
    ];
    return {
      ok: true,
      value: {
        kind: 'static',
        subject,
        effects,
        span: { start: pos, end: r.pos },
        rule: ID,
      },
      pos: r.pos,
    };
  },
});
