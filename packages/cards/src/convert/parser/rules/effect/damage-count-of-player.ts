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

const PER_PLAYER_ID = 'effect.damage-count-of-each-player';

/**
 * `effect.damage-count-of-each-player`: "~ deals damage to each player equal to twice the number of nonbasic lands that player controls" (Price of Progress; CR 120.3, 109.4, 608.2h): each
 * player, or each opponent, is dealt at the same time the number (times two with "twice") of permanents of the kind they control. The lowering is `lower/damage-count-of-player.ts`.
 * The plain "each opponent ... the number of lands" is `effect.damage-count-of-each-opponent`.
 */
export const EFFECT_DAMAGE_COUNT_OF_EACH_PLAYER = defineRule<Clauses>({
  id: PER_PLAYER_ID,
  family: 'effect',
  leading: ['~'],
  cites: [
    'CR 120.3 (Damage)',
    'CR 109.4 (Controllers and Owners)',
    'CR 608.2h (Resolving Spells and Abilities)',
  ],
  examples: [
    '~ deals damage to each player equal to twice the number of nonbasic lands that player controls',
    '~ deals damage to each player equal to the number of creatures that player controls',
    '~ deals damage to each opponent equal to twice the number of artifacts that player controls',
    '~ deals damage to each opponent equal to the number of nonbasic lands that player controls',
  ],
  rejects: [
    '~ deals damage to each opponent equal to the number of lands that player controls',
    '~ deals damage to each player equal to twice the number of nonbasic lands you control',
    '~ deals damage to each player equal to thrice the number of lands that player controls',
    '~ deals damage to target player equal to twice the number of nonbasic lands that player controls',
    '~ deals damage to each player equal to twice the number of nonbasic creatures that player controls',
    '~ deals damage to each player equal to the number of lands that player controls and you gain 1 life',
  ],
  parse: single(
    PER_PLAYER_ID,
    spanned(
      pattern(
        /~ deals damage to each (player|opponent(?= equal to (?:twice |the number of nonbasic )))(?: equal to )(twice )?the number of (nonbasic lands|artifacts|creatures|enchantments|lands) that player controls(?![\p{L}\p{N}])(?!\s+and\b|,)/iu,
      ),
    ),
    ({ value, span }) => ({
      verb: 'damageEachPlayerCount',
      args: {
        players: { kind: 'name', name: (value[1] ?? '').toLowerCase(), span, rule: PER_PLAYER_ID },
        type: { kind: 'name', name: (value[3] ?? '').toLowerCase(), span, rule: PER_PLAYER_ID },
        ...(value[2] === undefined
          ? {}
          : { twice: { kind: 'flag' as const, value: true, span, rule: PER_PLAYER_ID } }),
      },
    }),
  ),
});

const EACH_PLAYER_ID = 'effect.for-each-player-damage-player-and-creatures-count';

/**
 * `effect.for-each-player-damage-player-and-creatures-count`: "For each player, ~ deals damage to that player and each creature that player controls equal to the number of creatures
 * they control." (Incite Rebellion; CR 120.3, 608.2c, 101.4): every player, the controller included, is dealt as many damage as the creatures they control, and so is each of those
 * creatures. The lowering is `lower/damage-count-of-player.ts`. Not read: another kind counted, "each opponent", a target, a second instruction.
 */
export const EFFECT_FOR_EACH_PLAYER_DAMAGE_PLAYER_AND_CREATURES_COUNT = defineRule<Clauses>({
  id: EACH_PLAYER_ID,
  family: 'effect',
  leading: ['for'],
  cites: [
    'CR 120.3 (Damage)',
    'CR 608.2c (Resolving Spells and Abilities)',
    'CR 101.4 (APNAP Order)',
  ],
  examples: [
    'for each player, ~ deals damage to that player and each creature that player controls equal to the number of creatures they control',
  ],
  rejects: [
    'for each player, ~ deals damage to that player and each creature that player controls equal to the number of lands they control',
    'for each opponent, ~ deals damage to that player and each creature that player controls equal to the number of creatures they control',
    'for each player, ~ deals damage to that player equal to the number of creatures they control',
    'for each player, ~ deals damage to that player and each creature that player controls equal to the number of creatures you control',
    'for each player, ~ deals damage to that player and each creature that player controls equal to the number of creatures they control and you gain 1 life',
  ],
  parse: single(
    EACH_PLAYER_ID,
    spanned(
      pattern(
        /for each player, ~ deals damage to that player and each creature that player controls equal to the number of creatures they control(?![\p{L}\p{N}])(?!\s+and\b|,)/iu,
      ),
    ),
    () => ({ verb: 'damageEachPlayerAndCreaturesCount', args: {} }),
  ),
});

export const DAMAGE_COUNT_OF_PLAYER_EFFECT_RULES = [
  EFFECT_DAMAGE_COUNT_OF_EACH_OPPONENT,
  EFFECT_DAMAGE_COUNT_OF_EACH_PLAYER,
  // Incite Rebellion (issue 211).
  EFFECT_FOR_EACH_PLAYER_DAMAGE_PLAYER_AND_CREATURES_COUNT,
];
