// "Choose up to three target creature cards with total mana value 8 or less in your graveyard. Return each of them to the battlefield with a counter on it. They're artifacts in
// addition to their other types." (The War in Heaven, chapter III; CR 115.1, 202.3, 608.2b, 122.6, 205.1b, 400.7). The slot is `max` 3 with a total mana value limit.
// The cards are SYNTHETIC.
import { describe, expect, test } from 'vitest';
import { singleFace } from '../src/cards/fixtures/helpers';
import { derive } from '../src/rules/derive';
import { scenario } from '../src/testing/index';

const BODY = (name: string, mv: number) =>
  singleFace({
    name,
    manaCost: [String(mv)],
    types: ['creature'],
    subtypes: ['Zombie'],
    colors: [],
    colorIdentity: [],
    power: 1,
    toughness: 1,
    oracleText: 'SYNTHETIC vanilla',
    abilities: [],
  });

const TWO = BODY('SYNTHETIC Two', 2);
const THREE = BODY('SYNTHETIC Three', 3);
const FOUR = BODY('SYNTHETIC Four', 4);
const FIVE = BODY('SYNTHETIC Five', 5);
const ONE = BODY('SYNTHETIC One', 1);

const WAR = singleFace({
  name: 'SYNTHETIC War',
  manaCost: ['B'],
  types: ['sorcery'],
  colors: ['B'],
  colorIdentity: ['B'],
  oracleText: 'SYNTHETIC: up to three target creature cards with total mana value 8 or less.',
  abilities: [],
  spell: {
    targets: [
      {
        id: 't1',
        what: {
          kind: 'object',
          filter: { zone: 'graveyard', controller: 'you', types: ['creature'] },
        },
        min: 0,
        max: 3,
        totalManaValueAtMost: 8,
      },
    ],
    effect: {
      kind: 'sequence',
      effects: [
        {
          kind: 'moveToZone',
          objects: { kind: 'target', id: 't1' },
          to: 'battlefield',
          withCounters: { counter: 'necrodermis', count: 1 },
        },
        {
          kind: 'setTypes',
          objects: { kind: 'moved' },
          types: ['artifact'],
          additive: true,
          duration: 'permanent',
        },
      ],
    },
  },
});

function game(seats: 2 | 3) {
  let b = scenario({ seats })
    .define(ONE)
    .define(TWO)
    .define(THREE)
    .define(FOUR)
    .define(FIVE)
    .define(WAR);
  b = b
    .seat(0)
    .hand(WAR.name)
    .graveyard(ONE.name, TWO.name, THREE.name, FOUR.name, FIVE.name)
    .pool('B');
  for (let s = 1; s < seats; s += 1) b = b.seat(s as 1 | 2);
  return b.at('precombatMain', { active: 0 }).build();
}

describe('up to three target creature cards with total mana value 8 or less', () => {
  test.each([2, 3] as const)(
    'three cards within the total return with a counter and are artifacts (%i seats)',
    (seats) => {
      const g = game(seats);
      g.act(0).cast(WAR.name, { targets: [TWO.name, THREE.name, ONE.name], pay: true });
      g.passAll();
      for (const name of [ONE.name, TWO.name, THREE.name]) {
        g.expect.zone(name, 'battlefield', { seat: 0 });
        g.expect.counters(name, { necrodermis: 1 });
        expect(derive(g.state, g.object(name)).types).toEqual(['creature', 'artifact']);
      }
      g.expect.zone(FOUR.name, 'graveyard', { seat: 0 });
      g.expect.invariants();
    },
  );

  test('fewer than three, or none, is allowed', () => {
    const g = game(2);
    g.act(0).cast(WAR.name, { targets: [FIVE.name], pay: true });
    g.passAll();
    g.expect.zone(FIVE.name, 'battlefield', { seat: 0 });
    const none = game(2);
    none.act(0).cast(WAR.name, { targets: [], pay: true });
    none.passAll();
    none.expect.zone(FIVE.name, 'graveyard', { seat: 0 });
  });

  test('a set above the total is not a legal choice', () => {
    const g = game(2);
    expect(() => g.act(0).cast(WAR.name, { targets: [FIVE.name, FOUR.name], pay: true })).toThrow();
  });

  test('a fourth target is not allowed', () => {
    const g = game(2);
    expect(() =>
      g.act(0).cast(WAR.name, { targets: [ONE.name, TWO.name, THREE.name, FOUR.name], pay: true }),
    ).toThrow();
  });
});
