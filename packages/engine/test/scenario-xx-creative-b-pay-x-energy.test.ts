// "{W}{U}{U}, {T}, Pay X {E}: Draw X cards." (Creative Energy deck, issue 114: Sphinx of the Revelation). The `energy` cost with `countX` removes X energy counters from the
// player, X announced as the ability is activated (CR 107.3a, 602.2b); X can't be more than the energy the player has (CR 107.14, 118.3), and the effect reads the same X.
// Cards are SYNTHETIC.
import { describe, expect, test } from 'vitest';
import { singleFace } from '../src/cards/fixtures/helpers';
import { type CardDefinition, type Cost, validateCard } from '../src/index';
import { scenario } from '../src/testing/index';

const SPHINX = 'SYNTHETIC Energy Seer';
const LIBRARY = ['Plains', 'Plains', 'Plains', 'Plains', 'Plains', 'Plains'] as const;

const seer = (cost: readonly Cost[]): CardDefinition =>
  singleFace({
    name: SPHINX,
    manaCost: ['2'],
    types: ['artifact'],
    colors: [],
    colorIdentity: [],
    oracleText: '{T}, Pay X {E}: Draw X cards.',
    abilities: [
      {
        kind: 'activated',
        cost,
        effect: { kind: 'draw', player: { kind: 'you' }, count: { kind: 'x' } },
      },
    ],
  });

const PAY_X: Cost = { kind: 'energy', count: 1, countX: true };
const SEER = seer([{ kind: 'tap' }, PAY_X]);

const board = (card: CardDefinition, energy: number, seats: 3 | 4 = 3) => {
  let b = scenario({ seats })
    .define(card)
    .seat(0)
    .library(...LIBRARY)
    .energy(energy);
  b = b.battlefield(SPHINX);
  for (let s = 1; s < seats; s++) b = b.seat(s).library(...LIBRARY);
  return b.at('precombatMain', { active: 0 }).build();
};

describe('pay X energy as the cost of an activated ability (CR 107.3a, 107.14, 118.3, 602.2b)', () => {
  test('the card is valid', () => {
    expect(validateCard(SEER)).toEqual([]);
  });

  test('X is asked, at most the energy the player has', () => {
    const g = board(SEER, 3);
    g.act(0).activate(SPHINX);
    expect(g.state.pending).toMatchObject({ kind: 'chooseX', min: 0, max: 3 });
  });

  test('X = 2: two energy counters are paid and the effect draws two cards', () => {
    const g = board(SEER, 3);
    g.act(0).activate(SPHINX, { x: 2 });
    g.expect.energy(0, 1);
    g.passAll();
    g.expect.handSize(0, 2);
  });

  test('X = 0 pays nothing and draws nothing; a player with no energy may still activate it for 0', () => {
    const g = board(SEER, 0, 4);
    g.act(0).activate(SPHINX, { x: 0 });
    g.expect.energy(0, 0);
    g.passAll();
    g.expect.handSize(0, 0);
  });

  test('an X above the energy the player has is refused (CR 118.3)', () => {
    const g = board(SEER, 2);
    expect(() => g.act(0).activate(SPHINX, { x: 3 })).toThrow();
    g.expect.energy(0, 2);
  });

  test('a fixed number of energy with countX is invalid', () => {
    expect(
      validateCard(seer([{ kind: 'tap' }, { kind: 'energy', count: 2, countX: true }])).length,
    ).toBeGreaterThan(0);
  });
});
