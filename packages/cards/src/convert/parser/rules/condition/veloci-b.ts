/**
 * Conditions of group B of the Veloci-Ramp-Tor deck (issue 137): what an instruction that dealt damage did.
 */
import { pattern, quiet, sequence } from '../../combinators';
import type { IrCondition } from '../../ir/types';
import { defineRule } from '../registry';
import { WHAT_IT_IS } from './recursion';

/**
 * `condition.dealt-damage-this-way`: "a Dinosaur is dealt damage this way" (Marauding Raptor; CR 608.2c, 120.3, 615.6: damage that is prevented is not dealt): the object the damage
 * of the instruction before it went to is what the filter says, and some damage was dealt to it. The lowering reads it only after one `dealDamage` to one object (the engine's `thisWay`
 * `damageDealt` and `objectMatches`), and refuses it anywhere else. Not read: "a creature was dealt damage this way", "is dealt damage this turn", "is dealt combat damage this way",
 * "if damage is dealt this way", a plural.
 */
export const CONDITION_DEALT_DAMAGE_THIS_WAY = defineRule<IrCondition>({
  id: 'condition.dealt-damage-this-way',
  family: 'condition',
  leading: ['a', 'an'],
  cites: [
    'CR 608.2c (Resolving Spells and Abilities)',
    'CR 120.3 (Damage)',
    'CR 615.6 (Prevention Effects)',
  ],
  examples: ['a Dinosaur is dealt damage this way', 'a creature is dealt damage this way'],
  rejects: [
    'a Dinosaur was dealt damage this way',
    'a Dinosaur is dealt damage this turn',
    'a Dinosaur is dealt combat damage this way',
    'a Dinosaur is dealt damage this way or another way',
    'a Dinosaur is dealt damage',
  ],
  parse: (ctx, pos) => {
    const r = sequence(
      quiet(sequence(pattern(/an? /iu), WHAT_IT_IS)),
      pattern(/ is dealt damage this way(?![\p{L}\p{N}])/iu),
    )(ctx, pos);
    if (!r.ok) return r;
    return {
      ok: true,
      value: {
        kind: 'condition',
        test: { kind: 'dealtDamageThisWay', filter: r.value[0][1] },
        span: { start: pos, end: r.pos },
        rule: 'condition.dealt-damage-this-way',
      },
      pos: r.pos,
    };
  },
});

export const VELOCI_B_CONDITION_RULES = [CONDITION_DEALT_DAMAGE_THIS_WAY];
