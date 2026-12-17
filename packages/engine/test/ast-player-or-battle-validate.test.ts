// "Whenever ~ deals combat damage to a player or battle" (`dealsCombatDamage` with `to: 'playerOrBattle'`): what `validateCard` allows. The rules run in the card test of
// packages/cards (parser-sac-it-all-granted.test.ts). Pins: CR 120.2a, 510.2 (the damaged object may be a battle, which is not a player).
import { describe, expect, test } from 'vitest';
import { singleFace } from '../src/cards/fixtures/helpers';
import { type Effect, validateCard } from '../src/index';

const permanent = (effect: Effect) =>
  singleFace({
    name: 'SYNTHETIC Battle Hitter',
    manaCost: ['1'],
    types: ['enchantment'],
    colors: [],
    colorIdentity: [],
    oracleText: 'Test.',
    abilities: [
      {
        kind: 'triggered',
        trigger: { kind: 'dealsCombatDamage', what: { kind: 'this' }, to: 'playerOrBattle' },
        effect,
      },
    ],
  });

describe("a recipient 'playerOrBattle'", () => {
  test('is valid with an effect that reads no damaged player', () => {
    expect(
      validateCard(
        permanent({ kind: 'createToken', token: { kind: 'preset', preset: 'Treasure' }, count: 1 }),
      ),
    ).toEqual([]);
  });

  test("has no 'that player' (a battle may have been damaged)", () => {
    expect(
      validateCard(permanent({ kind: 'loseLife', player: { kind: 'triggerPlayer' }, amount: 1 }))
        .length,
    ).toBeGreaterThan(0);
  });
});
