// Validation of the condition `triggerPlayerControlsAtLeast` (Turf War: "if that player controls one or more lands with contested counters on them", CR 603.4, 109.4, 122.1): the
// permanents of the player the event of a trigger is about. Only the intervening "if" or a conditional effect of a trigger about a player may read it, and its filter names no controller
// and no zone but the battlefield. The cards are SYNTHETIC.
import { describe, expect, test } from 'vitest';
import { singleFace } from '../src/cards/fixtures/helpers';
import { type Ability, type Condition, validateCard } from '../src/index';

const CONTESTED: Condition = {
  kind: 'triggerPlayerControlsAtLeast',
  filter: { types: ['land'], hasCounter: 'contested' },
  count: 1,
};

const enchantment = (ability: Ability) =>
  singleFace({
    name: 'SYNTHETIC Contested Probe',
    manaCost: ['1', 'R'],
    types: ['enchantment'],
    colors: ['R'],
    colorIdentity: ['R'],
    oracleText: 'SYNTHETIC: an intervening if about the player of the trigger.',
    abilities: [ability],
  });

const messages = (ability: Ability) => validateCard(enchantment(ability)).map((i) => i.message);

const DAMAGE_TO_PLAYER = { kind: 'dealsCombatDamage', what: { types: ['creature'] }, to: 'player' };
const EFFECT = { kind: 'draw', player: { kind: 'triggerPlayer' }, count: 1 };

const triggered = (condition: Condition, trigger: unknown = DAMAGE_TO_PLAYER) =>
  ({ kind: 'triggered', trigger, effect: EFFECT, interveningIf: condition }) as Ability;

describe('triggerPlayerControlsAtLeast', () => {
  test('is valid as the intervening "if" of a trigger about the player dealt combat damage', () => {
    expect(messages(triggered(CONTESTED))).toEqual([]);
  });

  test('is valid in a conditional effect of a trigger about a player, and refused where no player is the one of the event', () => {
    const conditional = (trigger: unknown) =>
      ({
        kind: 'triggered',
        trigger,
        effect: { kind: 'conditional', condition: CONTESTED, effect: EFFECT },
      }) as Ability;
    expect(messages(conditional(DAMAGE_TO_PLAYER))).toEqual([]);
    const entering = { kind: 'entersBattlefield', what: { kind: 'this' } };
    expect(messages(conditional(entering))).not.toEqual([]);
    expect(messages(triggered(CONTESTED, entering))).not.toEqual([]);
  });

  test('names no controller of its own, no zone but the battlefield, and a positive count', () => {
    const filtered = (filter: object, count = 1): Condition =>
      ({ kind: 'triggerPlayerControlsAtLeast', filter, count }) as Condition;
    expect(messages(triggered(filtered({ types: ['land'], controller: 'you' })))).not.toEqual([]);
    expect(messages(triggered(filtered({ types: ['land'], zone: 'graveyard' })))).not.toEqual([]);
    expect(messages(triggered(filtered({ types: ['land'] }, 0)))).not.toEqual([]);
  });
});
