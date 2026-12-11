/**
 * Lowerings of the Enduring cycle (deck support issue 578, Enduring Tenacity): the instruction that makes the card an enchantment after it returned.
 */
import type { Color, Effect } from '@commander-arena/engine';
import type { IrClause } from '../ir/types';
import { CREATURE_TYPES } from '../rules/noun/creature-types';
import { arg, type Effects, failure } from './clauses';
import { colorLetter } from './nouns';
import type { Lowering } from './types';

/**
 * "It's an enchantment." (CR 205.1a, 613.1d, 611.2a): the permanent the instruction before put onto the battlefield (the engine's `moved`) has the card type enchantment and no
 * other, and so no creature type (CR 205.3d), for good. After any other instruction "it" may name something else, so the sentence is not lowered.
 */
const BECOMES_ONLY_ENCHANTMENT: Lowering<IrClause, Effects> = {
  head: 'becomesOnlyEnchantment',
  id: 'lower.becomes-only-enchantment',
  needs: ['effect:setTypes', 'selector:moved'],
  lower: (clause, ctx) => {
    if (ctx.movedOnto === null) return failure(clause);
    const effect: Effect = {
      kind: 'setTypes',
      objects: { kind: 'moved' },
      types: ['enchantment'],
      duration: 'permanent',
    };
    return { ok: true, value: [effect], rule: clause.rule };
  },
};

/**
 * "It's a Spirit Detective." (Otherworldly Escort, CR 205.3d, 613.1d, 611.2a): the permanent the instruction before put onto the battlefield (the engine's `moved`) has exactly these
 * creature types for good, the card types staying. After any other instruction "it" may name something else, so the sentence is not lowered.
 */
const BECOMES_CREATURE_TYPES: Lowering<IrClause, Effects> = {
  head: 'becomesCreatureTypes',
  id: 'lower.becomes-creature-types',
  needs: ['effect:setTypes', 'selector:moved'],
  lower: (clause, ctx) => {
    const types = arg(clause, 'types');
    if (ctx.movedOnto === null || types?.kind !== 'typeList' || types.subtypes.length === 0) {
      return failure(clause);
    }
    const effect: Effect = {
      kind: 'setTypes',
      objects: { kind: 'moved' },
      subtypes: types.subtypes,
      duration: 'permanent',
    };
    return { ok: true, value: [effect], rule: clause.rule };
  },
};

/**
 * "It's a green Mutant with base power and toughness 3/3." (The Master, Transcendent, CR 105.3, 205.3d, 613.1e, 613.4b): the permanent the instruction before put onto the battlefield
 * (the engine's `moved`) has exactly this color, these creature types (the card types staying) and this base power and toughness, for good. After any other instruction "it" may name
 * something else, so the sentence is not lowered.
 */
const BECOMES_COLORED_CREATURE: Lowering<IrClause, Effects> = {
  head: 'becomesColoredCreature',
  id: 'lower.becomes-colored-creature',
  needs: ['effect:setTypes', 'effect:setColors', 'effect:setPt', 'selector:moved'],
  lower: (clause, ctx) => {
    const types = arg(clause, 'types');
    const colorSpec = arg(clause, 'colors');
    const pt = arg(clause, 'basePt');
    if (
      ctx.movedOnto === null ||
      types?.kind !== 'typeList' ||
      types.subtypes.length === 0 ||
      !types.subtypes.every((t) => CREATURE_TYPES.has(t)) ||
      colorSpec?.kind !== 'colorSpec' ||
      pt?.kind !== 'basePt'
    ) {
      return failure(clause);
    }
    const colors: Color[] = [];
    for (const word of colorSpec.colors) {
      const letter = colorLetter(word);
      if (letter === undefined) return failure(clause);
      colors.push(letter);
    }
    const objects = { kind: 'moved' } as const;
    return {
      ok: true,
      value: [
        { kind: 'setColors', objects, colors, duration: 'permanent' },
        { kind: 'setTypes', objects, subtypes: [...types.subtypes], duration: 'permanent' },
        {
          kind: 'setPt',
          objects,
          power: pt.power,
          toughness: pt.toughness,
          duration: 'permanent',
        },
      ],
      rule: clause.rule,
    };
  },
};

export const ENDURING_LOWERINGS = [
  BECOMES_ONLY_ENCHANTMENT,
  BECOMES_CREATURE_TYPES,
  BECOMES_COLORED_CREATURE,
];
