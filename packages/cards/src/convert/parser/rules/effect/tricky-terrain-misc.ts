/**
 * Effect rules of the Tricky Terrain deck (issue 117), miscellaneous group: a land that becomes a creature whose size is the X of its own activation (Lair of the Hydra).
 */
import { fail, literal, pattern, sequence } from '../../combinators';
import type {
  IrBasePt,
  IrClause,
  IrColorSpec,
  IrDuration,
  IrNoun,
  IrTypeList,
} from '../../ir/types';
import { defineRule, family, spanned } from '../registry';
import { CREATURE_TYPE_LIST } from './becomes';
import { type Clauses, makeClause } from './operands';

const X_ID = 'effect.lead-becomes-land-creature-ability-x';

/**
 * `effect.lead-becomes-land-creature-ability-x`: "Until end of turn, ~ becomes an X/X green Hydra creature. It's still a land." (Lair of the Hydra, CR 107.3a, 602.2b, 611.2a, 613.1d, 613.1e,
 * 613.4b, 205.1b): the land creature of `effect.lead-becomes-land-creature-where-x` whose X is the X announced for the activated ability that has the effect (its cost has an {X}; "X can't be
 * 0" is the restriction `restriction.x-not-zero`). No keyword, no "where X is". Only `~` itself. Not read: another duration, another subject, a number for the power and toughness, a
 * "where X is" (the other rule), no color, no creature type, a keyword, "that's still a land", the second sentence left out.
 */
export const EFFECT_LEAD_BECOMES_LAND_CREATURE_ABILITY_X = defineRule<Clauses>({
  id: X_ID,
  family: 'effect',
  leading: ['until'],
  cites: [
    'CR 107.3a (Numbers and Symbols)',
    'CR 602.2b (Activating Activated Abilities)',
    'CR 611.2a (Continuous Effects)',
    'CR 613.1d (Interaction of Continuous Effects)',
    'CR 613.1e (Interaction of Continuous Effects)',
    'CR 613.4b (Interaction of Continuous Effects)',
    'CR 205.1b (Type Line)',
  ],
  examples: [
    "until end of turn, ~ becomes an X/X green Hydra creature. It's still a land",
    'Until end of turn, ~ becomes an X/X green Hydra creature. It’s still a land',
    "Until end of turn, ~ becomes an X/X blue and red Elemental creature. It's still a land",
  ],
  rejects: [
    'Until end of turn, ~ becomes an X/X green Hydra creature.',
    "Until end of turn, ~ becomes an X/X green Hydra creature. It's still a planeswalker",
    "Until end of turn, ~ becomes a 3/3 green Hydra creature. It's still a land",
    "Until end of turn, ~ becomes an X/Y green Hydra creature. It's still a land",
    "Until your next turn, ~ becomes an X/X green Hydra creature. It's still a land",
    "Until end of turn, target land becomes an X/X green Hydra creature. It's still a land",
    "Until end of turn, ~ becomes an X/X Hydra creature. It's still a land",
    "Until end of turn, ~ becomes an X/X green creature. It's still a land",
    "Until end of turn, ~ becomes an X/X green Hydra creature with reach. It's still a land",
    "Until end of turn, ~ becomes an X/X green Hydra creature, where X is your life. It's still a land",
    "Until end of turn, ~ becomes an X/X green Hydra creature. It's still a land and you draw a card",
  ],
  parse: (ctx, pos) => {
    const r = sequence(
      family<IrDuration>('duration'),
      literal(', '),
      family<IrNoun>('noun', { only: ['noun.self'] }),
      literal(' becomes an X/X '),
      spanned(
        pattern(
          /(white|blue|black|red|green)(?: and (white|blue|black|red|green))?(?![\p{L}\p{N}]) /iu,
        ),
      ),
      spanned(CREATURE_TYPE_LIST),
      pattern(/ creature\. It['’]s still a land(?![\p{L}\p{N}])/iu),
    )(ctx, pos);
    if (!r.ok) return r;
    const [duration, , subject, , colorWords, types] = r.value;
    const colors = [colorWords.value[1], colorWords.value[2]]
      .filter((c): c is string => c !== undefined)
      .map((c) => c.toLowerCase());
    if (new Set(colors).size !== colors.length) return fail(ctx, pos);
    const basePt: IrBasePt = {
      kind: 'basePt',
      power: 0,
      toughness: 0,
      x: true,
      span: types.span,
      rule: X_ID,
    };
    const typeList: IrTypeList = {
      kind: 'typeList',
      subtypes: types.value,
      cardTypes: ['creature'],
      additive: true,
      span: types.span,
      rule: X_ID,
    };
    const colorSpec: IrColorSpec = { kind: 'colorSpec', colors, span: colorWords.span, rule: X_ID };
    const becomes: IrClause = {
      ...makeClause(
        X_ID,
        'becomes',
        { objects: subject, types: typeList, colors: colorSpec, basePt },
        types.span,
      ),
      duration,
    };
    return { ok: true, value: [becomes], pos: r.pos };
  },
});

export const TRICKY_TERRAIN_MISC_EFFECT_RULES = [EFFECT_LEAD_BECOMES_LAND_CREATURE_ABILITY_X];
