/**
 * Effect rule of Mr. House, President and CEO: "Roll a six-sided die plus an additional six-sided die for each mana from Treasures spent to activate this ability." (CR 706.1, 706.2,
 * 601.2h, 602.2b).
 */
import { pattern, satisfy } from '../../combinators';
import { defineRule } from '../registry';
import { type Clauses, single } from './operands';

const ID = 'effect.roll-die-plus-die-per-treasure-mana';

const SIDES: Readonly<Record<string, number>> = {
  four: 4,
  six: 6,
  eight: 8,
  ten: 10,
  twelve: 12,
  twenty: 20,
};

/**
 * `effect.roll-die-plus-die-per-treasure-mana`: "Roll a six-sided die plus an additional six-sided die for each mana from Treasures spent to activate this ability." (CR 706.1: the dice are
 * rolled together; CR 602.2b, 601.2h: the mana spent on the activation, by the sources that made it). The engine's `rollDie` of 1 plus the mana from Treasures spent as `dice`. Not read: dice of
 * two sizes, mana from another kind of source, mana spent to cast a spell, an addition other than one die for each mana.
 */
export const EFFECT_ROLL_DIE_PLUS_DIE_PER_TREASURE_MANA = defineRule<Clauses>({
  id: ID,
  family: 'effect',
  leading: ['roll'],
  cites: [
    'CR 706.1 (Rolling a Die)',
    'CR 706.2 (Rolling a Die)',
    'CR 601.2h (Casting Spells)',
    'CR 602.2b (Activating Activated Abilities)',
  ],
  examples: [
    'roll a six-sided die plus an additional six-sided die for each mana from Treasures spent to activate this ability',
    'Roll a twenty-sided die plus an additional twenty-sided die for each mana from Treasures spent to activate this ability',
  ],
  rejects: [
    'roll a six-sided die',
    'roll a six-sided die plus an additional four-sided die for each mana from Treasures spent to activate this ability',
    'roll a six-sided die plus an additional six-sided die for each mana from Clues spent to activate this ability',
    'roll a six-sided die plus an additional six-sided die for each mana from Treasures spent to cast this spell',
    'roll a six-sided die plus an additional six-sided die for each Treasure you control',
    'roll a seven-sided die plus an additional seven-sided die for each mana from Treasures spent to activate this ability',
  ],
  parse: single(
    ID,
    satisfy(
      pattern(
        /roll a ([a-z]+)-sided die plus an additional ([a-z]+)-sided die for each mana from Treasures spent to activate this ability(?![\p{L}\p{N}])/iu,
      ),
      (m) => {
        const first = (m[1] ?? '').toLowerCase();
        return SIDES[first] !== undefined && first === (m[2] ?? '').toLowerCase();
      },
    ),
    (m) => ({
      verb: 'rollDiePlusPerTreasureMana',
      args: {
        sides: {
          kind: 'number',
          value: SIDES[(m[1] ?? '').toLowerCase()] ?? 0,
          span: { start: 0, end: 0 },
        },
      },
    }),
  ),
});

export const ROLL_DIE_PER_TREASURE_MANA_EFFECT_RULES = [EFFECT_ROLL_DIE_PLUS_DIE_PER_TREASURE_MANA];
