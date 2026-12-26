/**
 * `effect.return-different-mana-values` (Agadeem's Awakening; CR 115.1, 601.2c, 202.3): "return from your graveyard to the battlefield any number of target creature cards that each have a
 * different mana value X or less". The same instruction as "return target creature cards from your graveyard to the battlefield" (`effect.return`): the engine's `moveToZone` of the targets of
 * one slot of any number of cards, no two of one mana value and none above X.
 */
import { pattern } from '../../combinators';
import type { IrNoun, IrZoneSpec } from '../../ir/types';
import { BOUNDARY } from '../noun/phrases';
import { defineRule, quietly, spanned } from '../registry';
import { type Clauses, single } from './operands';

const ID = 'effect.return-different-mana-values';
const HEAD = 'return from your graveyard to the battlefield ';
const CARDS = 'any number of target creature cards that each have a different mana value x or less';

/**
 * Not read: another zone order, another graveyard or destination, another card type, "up to" or a number, a fixed limit, no limit, words after it.
 */
export const EFFECT_RETURN_DIFFERENT_MANA_VALUES = defineRule<Clauses>({
  id: ID,
  family: 'effect',
  leading: ['return'],
  cites: ['CR 115.1 (Targets)', 'CR 601.2c (Casting Spells)', 'CR 202.3 (Mana Value)'],
  examples: [
    'return from your graveyard to the battlefield any number of target creature cards that each have a different mana value X or less',
  ],
  rejects: [
    'return from a graveyard to the battlefield any number of target creature cards that each have a different mana value X or less',
    'return from your graveyard to your hand any number of target creature cards that each have a different mana value X or less',
    'return from your graveyard to the battlefield any number of target creature cards with mana value X or less',
    'return from your graveyard to the battlefield any number of target creature cards that each have a different mana value',
    'return from your graveyard to the battlefield up to two target creature cards that each have a different mana value X or less',
  ],
  parse: single(
    ID,
    spanned(pattern(new RegExp(`${HEAD}${CARDS}${BOUNDARY}(?![^.])`, 'iu'))),
    ({ span }) => {
      const objects: IrNoun = {
        kind: 'noun',
        det: 'target',
        filter: {
          raw: CARDS,
          types: ['creature'],
          zone: 'graveyard',
          card: true,
          controller: 'you',
          manaValueAtMostX: true,
        },
        upTo: false,
        plural: true,
        other: false,
        anyNumber: true,
        differentManaValues: true,
        span,
        rule: ID,
      };
      const to: IrZoneSpec = {
        kind: 'zoneSpec',
        zone: 'battlefield',
        whose: 'you',
        span,
        rule: ID,
      };
      return { verb: 'return', args: { objects, to } };
    },
  ),
});

export const RETURN_DIFFERENT_MANA_VALUES_EFFECT_RULES = [EFFECT_RETURN_DIFFERENT_MANA_VALUES].map(
  quietly,
);
