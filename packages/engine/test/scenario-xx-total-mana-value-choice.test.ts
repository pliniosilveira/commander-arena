// Technomancer: "return any number of artifact creature cards with total mana value 6 or less from your graveyard to the battlefield" (CR 202.3, 608.2d, 400.3).
// The choice is the engine's `ChooseSelector.totalManaValueAtMost`. The cards are SYNTHETIC.
import { describe, expect, test } from 'vitest';
import { singleFace } from '../src/cards/fixtures/helpers';
import { getLegalActions } from '../src/index';
import { scenario } from '../src/testing/index';

const BODY = (name: string, mv: number, types: ('artifact' | 'creature')[]) =>
  singleFace({
    name,
    manaCost: [String(mv)],
    types,
    colors: [],
    colorIdentity: [],
    ...(types.includes('creature') ? { power: 1, toughness: 1 } : {}),
    oracleText: 'SYNTHETIC vanilla',
    abilities: [],
  });

const TWO = BODY('SYNTHETIC Two', 2, ['artifact', 'creature']);
const THREE = BODY('SYNTHETIC Three', 3, ['artifact', 'creature']);
const FIVE = BODY('SYNTHETIC Five', 5, ['artifact', 'creature']);
const PLAIN = BODY('SYNTHETIC Plain Creature', 1, ['creature']);

const REANIMATE = singleFace({
  name: 'SYNTHETIC Reanimate',
  manaCost: ['B'],
  types: ['sorcery'],
  colors: ['B'],
  colorIdentity: ['B'],
  oracleText:
    'SYNTHETIC: return any number of artifact creature cards with total mana value 6 or less.',
  abilities: [],
  spell: {
    effect: {
      kind: 'moveToZone',
      objects: {
        kind: 'choose',
        filter: { zone: 'graveyard', controller: 'you', types: ['artifact', 'creature'] },
        anyNumber: true,
        optional: true,
        totalManaValueAtMost: 6,
      },
      to: 'battlefield',
    },
  },
});

function game(seats: 2 | 3) {
  let b = scenario({ seats })
    .define(TWO)
    .define(THREE)
    .define(FIVE)
    .define(PLAIN)
    .define(REANIMATE);
  b = b
    .seat(0)
    .hand(REANIMATE.name)
    .graveyard(TWO.name, THREE.name, FIVE.name, PLAIN.name)
    .pool('B');
  for (let s = 1; s < seats; s += 1) b = b.seat(s as 1 | 2);
  return b.at('precombatMain', { active: 0 }).build();
}

describe('any number of cards with total mana value 6 or less', () => {
  test.each([2, 3] as const)('cards within the total return (%i seats)', (seats) => {
    const g = game(seats);
    g.act(0).cast(REANIMATE.name, { pay: true });
    g.passAll();
    g.act(0).chooseCards(TWO.name, THREE.name);
    g.expect.zone(TWO.name, 'battlefield', { seat: 0 });
    g.expect.zone(THREE.name, 'battlefield', { seat: 0 });
    g.expect.zone(FIVE.name, 'graveyard', { seat: 0 });
    g.expect.zone(PLAIN.name, 'graveyard', { seat: 0 });
  });

  test('a set above the total is refused, and a card that is not an artifact creature is not offered', () => {
    const g = game(2);
    g.act(0).cast(REANIMATE.name, { pay: true });
    g.passAll();
    expect(() => g.act(0).chooseCards(THREE.name, FIVE.name)).toThrow();
    expect(() => g.act(0).chooseCards(PLAIN.name)).toThrow();
    expect(
      getLegalActions(g.state, 0).some((a) => a.kind === 'chooseCards' && a.objects.length === 0),
    ).toBe(true);
  });

  test('choosing none is allowed', () => {
    const g = game(2);
    g.act(0).cast(REANIMATE.name, { pay: true });
    g.passAll();
    g.act(0).chooseCards();
    g.expect.zone(TWO.name, 'graveyard', { seat: 0 });
  });
});
