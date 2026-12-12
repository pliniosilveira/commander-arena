/**
 * `effect.damage-count-of-each-opponent`: "~ deals damage to each opponent equal to the number of lands that player controls" (Treacherous Terrain; CR 120.3, 109.4, 608.2c, 101.4): the
 * spell deals to each opponent as many damage as the permanents of the kind that opponent controls, counted for each of them. The lowering is `lower/damage-count-of-player.ts`. Not
 * read: "each player", a target, a count of what you control, another phrase after "equal to", a second instruction.
 */
import { pattern } from '../../combinators';
import { defineRule, spanned } from '../registry';
import { type Clauses, single } from './operands';

const ID = 'effect.damage-count-of-each-opponent';

export const EFFECT_DAMAGE_COUNT_OF_EACH_OPPONENT = defineRule<Clauses>({
  id: ID,
  family: 'effect',
  leading: ['~'],
  cites: [
    'CR 120.3 (Damage)',
    'CR 109.4 (Controllers and Owners)',
    'CR 608.2c (Resolving Spells and Abilities)',
    'CR 101.4 (APNAP Order)',
  ],
  examples: [
    '~ deals damage to each opponent equal to the number of lands that player controls',
    '~ deals damage to each opponent equal to the number of creatures that player controls',
  ],
  rejects: [
    '~ deals damage to each opponent equal to the number of lands you control',
    '~ deals damage to each player equal to the number of lands that player controls',
    '~ deals damage to target opponent equal to the number of lands that player controls',
    '~ deals damage to each opponent equal to the number of lands that player controls and you gain 1 life',
    '~ deals damage to each opponent equal to the number of lands that player owns',
    '~ deals damage to each opponent equal to the number of land that player controls',
    '~ deals damage to each opponent equal to the number of nonland permanents that player controls',
    '~ deals damage to each opponent equal to the number of cards in that player’s hand',
  ],
  parse: single(
    ID,
    spanned(
      pattern(
        /~ deals damage to each opponent equal to the number of (artifact|creature|enchantment|land)s that player controls(?![\p{L}\p{N}])(?!\s+and\b|,)/iu,
      ),
    ),
    ({ value, span }) => ({
      verb: 'damageEachOpponentCount',
      args: { type: { kind: 'name', name: (value[1] ?? '').toLowerCase(), span, rule: ID } },
    }),
  ),
});

export const DAMAGE_COUNT_OF_PLAYER_EFFECT_RULES = [EFFECT_DAMAGE_COUNT_OF_EACH_OPPONENT];
