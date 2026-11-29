import { fail, pattern, sequence } from '../../combinators';
import type { IrTypeList } from '../../ir/types';
import { defineRule, spanned } from '../registry';
import { CREATURE_TYPE_LIST } from './becomes';
import { type Clauses, makeClause } from './operands';

/**
 * `effect.it-is-an-enchantment`: "It's an enchantment." (Enduring Tenacity: "When ~ dies, if it was a creature, return it to the battlefield under its owner's control. It's an
 * enchantment.", CR 205.1a, 613.1d, 611.2a). The sentence after the instruction that returned the card: the permanent that came back is only an enchantment, for good, so it has no
 * other card type and no creature type (the engine's `setTypes` of what was moved, with no end). Not read: another card type, "in addition to its other types" (another rule), "until
 * end of turn", another subject, a plural, a second type.
 */
export const EFFECT_IT_IS_AN_ENCHANTMENT = defineRule<Clauses>({
  id: 'effect.it-is-an-enchantment',
  family: 'effect',
  leading: ['it', 'it’s', "it's"],
  cites: [
    'CR 205.1a (Type Line)',
    'CR 613.1d (Interaction of Continuous Effects)',
    'CR 611.2a (Continuous Effects)',
  ],
  examples: ["It's an enchantment", 'It’s an enchantment', 'It is an enchantment'],
  rejects: [
    "It's an enchantment in addition to its other types",
    "It's an enchantment until end of turn",
    "It's an artifact",
    "It's an enchantment creature",
    "It's an enchantments",
    "They're enchantments",
    "It's an enchantment and",
    'It is not an enchantment',
  ],
  parse: (ctx, pos) => {
    const r = pattern(/it(?:['’]s| is) an enchantment(?![\p{L}\p{N}])/iu)(ctx, pos);
    if (!r.ok) return fail(ctx, pos);
    const span = { start: pos, end: r.pos };
    return {
      ok: true,
      value: [makeClause('effect.it-is-an-enchantment', 'becomesOnlyEnchantment', {}, span)],
      pos: r.pos,
    };
  },
});

/**
 * `effect.it-is-creature-types`: "It's a Spirit Detective." (Otherworldly Escort: "When this creature dies, if it's not a Spirit, return it to the battlefield under its owner's control with
 * four charge counters on it. It's a Spirit Detective.", CR 205.3d, 613.1d, 611.2a). The sentence after the instruction that returned the card: the permanent that came back has exactly
 * these creature types (replacing the ones it had, the card types stay) for as long as it is on the battlefield (the engine's `setTypes` of what was moved, with no end). Not read: a
 * card type, a color, "in addition to its other types", a duration, another subject, a plural, a word that is no creature type.
 */
export const EFFECT_IT_IS_CREATURE_TYPES = defineRule<Clauses>({
  id: 'effect.it-is-creature-types',
  family: 'effect',
  leading: ['it', 'it’s', "it's"],
  cites: [
    'CR 205.3d (Subtypes)',
    'CR 613.1d (Interaction of Continuous Effects)',
    'CR 611.2a (Continuous Effects)',
  ],
  examples: ["It's a Spirit Detective", 'It’s a Spirit', 'It is an Elk Wizard'],
  rejects: [
    "It's a Spirit Detective in addition to its other types",
    "It's a Spirit Detective until end of turn",
    "It's a Spirit artifact",
    "It's a Spirits",
    "It's a blue Spirit",
    "They're Spirits",
    "It's a Spirit and",
    "It's an enchantment",
    "It's a Banana",
    'It is not a Spirit',
  ],
  parse: (ctx, pos) => {
    const r = sequence(
      pattern(/it(?:['’]s| is) an? /iu),
      spanned(CREATURE_TYPE_LIST),
      pattern(/(?![\p{L}\p{N}])/u),
    )(ctx, pos);
    if (!r.ok) return fail(ctx, pos);
    const [, types] = r.value;
    const typeList: IrTypeList = {
      kind: 'typeList',
      subtypes: types.value,
      span: types.span,
      rule: 'effect.it-is-creature-types',
    };
    return {
      ok: true,
      value: [
        makeClause(
          'effect.it-is-creature-types',
          'becomesCreatureTypes',
          { types: typeList },
          { start: pos, end: r.pos },
        ),
      ],
      pos: r.pos,
    };
  },
});

export const ENDURING_EFFECT_RULES = [EFFECT_IT_IS_AN_ENCHANTMENT, EFFECT_IT_IS_CREATURE_TYPES];
