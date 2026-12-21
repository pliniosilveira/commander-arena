// "{T}, Remove a depletion counter from this land: Add {W}{W}. If there are no depletion counters on this land, sacrifice it." (Remote Farm shape): a mana ability whose extra
// effect (`also`) sacrifices its own permanent when a test on it holds, in the same activation.
// Pins: CR 605.1a (a mana ability may do more than add mana), CR 605.3b (it resolves at once, the extra effect with it), CR 118.3 (the counter is removed as a cost, before the test
// is read), CR 122.1 (counters), CR 701.21a (sacrifice).
// The card is SYNTHETIC, defined here.
import { describe, expect, test } from 'vitest';
import { singleFace } from '../src/cards/fixtures/helpers';
import { type Ability, type CardDefinition, validateCard } from '../src/index';
import { scenario } from '../src/testing/index';

const FARM = 'SYNTHETIC Depletion Farm';
const farmAbility = (effect: unknown): Ability =>
  ({
    kind: 'mana',
    cost: [{ kind: 'tap' }, { kind: 'removeCounters', counter: 'depletion', count: 1 }],
    production: { kind: 'fixed', mana: ['W', 'W'] },
    also: [
      {
        kind: 'conditional',
        condition: {
          kind: 'amountIs',
          amount: { kind: 'countersOn', of: { kind: 'this' }, counter: 'depletion' },
          compare: { cmp: 'equal', value: 0 },
        },
        effect,
      },
    ],
  }) as unknown as Ability;
const withAbility = (ability: Ability): CardDefinition =>
  singleFace({
    name: FARM,
    manaCost: null,
    types: ['land'],
    colors: [],
    colorIdentity: ['W'],
    oracleText:
      'SYNTHETIC: {T}, Remove a depletion counter from this land: Add {W}{W}. If there are no depletion counters on this land, sacrifice it.',
    abilities: [ability],
  });
const farm = withAbility(farmAbility({ kind: 'sacrifice', objects: { kind: 'this' } }));

const LIBRARY = Array.from({ length: 6 }, () => 'Plains');

const game = (counters: number) =>
  scenario()
    .define(farm)
    .seat(0)
    .library(...LIBRARY)
    .battlefield(FARM, { counters: { depletion: counters } })
    .hand('Serra Angel')
    .battlefield('Plains', 'Plains', 'Plains')
    .seat(1)
    .library(...LIBRARY)
    .at('precombatMain', { active: 0, turn: 3 })
    .build();

describe('the ability is valid only for the permanent itself', () => {
  test('the card is valid', () => {
    expect(validateCard(farm)).toEqual([]);
  });

  test('another permanent, a player who sacrifices or a choice is refused', () => {
    const refused = [
      { kind: 'sacrifice', objects: { kind: 'choose', filter: { types: ['land'] } } },
      { kind: 'sacrifice', objects: { kind: 'this' }, player: { kind: 'you' } },
      { kind: 'destroy', objects: { kind: 'this' } },
    ];
    for (const effect of refused) {
      expect(validateCard(withAbility(farmAbility(effect))).length).toBeGreaterThan(0);
    }
  });
});

describe('the depletion land', () => {
  test('with two counters, tapping it removes one, adds the mana and keeps the land', () => {
    const g = game(2);
    g.act(0).tapForMana(FARM);
    g.expect.pool(0, { W: 2 });
    g.expect.counters(FARM, { depletion: 1 });
    g.expect.zone(FARM, 'battlefield', { seat: 0 });
    g.expect.invariants();
  });

  test('with the last counter removed, the mana is added and the land is sacrificed', () => {
    const g = game(1);
    g.act(0).tapForMana(FARM);
    g.expect.pool(0, { W: 2 });
    g.expect.zone(FARM, 'graveyard', { seat: 0 });
    g.expect.invariants();
  });

  test('with no counter, the cost cannot be paid', () => {
    const g = game(0);
    expect(g.act(0).try.tapForMana(FARM).ok).toBe(false);
  });

  test('paying a spell with it removes the last counter and sacrifices it with the payment', () => {
    const g = game(1);
    // Serra Angel costs {3}{W}{W}: the land's {W}{W} and the three Plains.
    g.act(0).cast('Serra Angel').pay();
    g.expect.zone(FARM, 'graveyard', { seat: 0 });
    g.expect.stack(['Serra Angel']);
    g.expect.invariants();
  });
});
