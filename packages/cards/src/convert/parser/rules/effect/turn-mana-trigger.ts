/**
 * Effect rule: "Until end of turn, whenever a player taps an Island for mana, that player adds an additional {U}." (High Tide; CR 605.1b, 605.4a, 611.2a: a triggered mana
 * ability that lasts the turn). The engine's `turnManaTrigger`.
 */
import { pattern } from '../../combinators';
import type { IrDuration } from '../../ir/types';
import { BOUNDARY } from '../noun/phrases';
import { defineRule, quietly } from '../registry';
import { type Clauses, single } from './operands';

const ID = 'effect.until-eot-land-adds-mana';

const LAND_TYPES: Readonly<Record<string, string>> = {
  plains: 'Plains',
  island: 'Island',
  swamp: 'Swamp',
  mountain: 'Mountain',
  forest: 'Forest',
};

/**
 * `effect.until-eot-land-adds-mana`: any player, a basic land type and one mana symbol, to the end of the sentence. Not read: another duration, "you tap" (another tapper), a
 * quality of the land besides its type, more than one mana, a choice of mana.
 */
export const EFFECT_UNTIL_EOT_LAND_ADDS_MANA = defineRule<Clauses>({
  id: ID,
  family: 'effect',
  leading: ['until'],
  cites: [
    'CR 605.1b (Mana Abilities)',
    'CR 605.4a (Mana Abilities)',
    'CR 611.2a (Continuous Effects)',
  ],
  examples: [
    'Until end of turn, whenever a player taps an Island for mana, that player adds an additional {U}',
    'until end of turn, whenever a player taps a Swamp for mana, that player adds an additional {B}',
  ],
  rejects: [
    'Until your next turn, whenever a player taps an Island for mana, that player adds an additional {U}',
    'Until end of turn, whenever you tap an Island for mana, add an additional {U}',
    'Until end of turn, whenever a player taps an Island for mana, that player adds an additional {U}{U}',
    'Until end of turn, whenever a player taps a land for mana, that player adds an additional {U}',
    'Whenever a player taps an Island for mana, that player adds an additional {U}',
  ],
  parse: single(
    ID,
    pattern(
      new RegExp(
        `until end of turn, whenever a player taps an? (plains|island|swamp|mountain|forest) for mana, that player adds an additional \\{([wubrgc])\\}${BOUNDARY}(?!\\s*\\{)`,
        'iu',
      ),
    ),
    (m) => {
      const span = { start: 0, end: 0 };
      const duration: IrDuration = { kind: 'duration', scope: 'untilEndOfTurn', span, rule: ID };
      return {
        verb: 'turnManaTrigger',
        duration,
        args: {
          land: {
            kind: 'name',
            name: LAND_TYPES[(m[1] ?? '').toLowerCase()] ?? '',
            span,
            rule: ID,
          },
          mana: {
            kind: 'manaSpec',
            what: { kind: 'symbols', symbols: [(m[2] ?? '').toUpperCase()] },
            span,
            rule: ID,
          },
        },
      };
    },
  ),
});

export const TURN_MANA_TRIGGER_EFFECT_RULES = [EFFECT_UNTIL_EOT_LAND_ADDS_MANA].map(quietly);
