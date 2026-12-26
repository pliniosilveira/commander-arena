// CasualAgent and the secretly chosen number (`secretNumberGuess`, The Toymaker's Trap; CR 608.2c-d): it answers the choice, the opponent and the guess with three seats. SYNTHETIC card.
import { type CardDefinition, syntheticCard } from '@commander-arena/engine';
import { scenario } from '@commander-arena/engine/testing';
import { expect, test } from 'vitest';
import { answer } from './casual-helpers';

const base = syntheticCard('SYNTHETIC Divided Enterer');
const TRAP: CardDefinition = {
  ...base,
  name: 'SYNTHETIC Number Trap',
  faces: [
    {
      ...base.faces[0],
      name: 'SYNTHETIC Number Trap',
      types: ['enchantment'],
      power: null,
      toughness: null,
      abilities: [
        {
          kind: 'triggered',
          trigger: { kind: 'upkeep', whose: 'you' },
          effect: { kind: 'secretNumberGuess', min: 1, max: 5 },
        },
      ],
    },
  ],
} as CardDefinition;

test('every question of the trap gets a legal answer', async () => {
  const library = Array.from({ length: 12 }, () => 'Mountain');
  const g = scenario({ seats: 3 })
    .define(TRAP)
    .seat(0)
    .battlefield(TRAP.name)
    .library(...library)
    .seat(1)
    .library(...library)
    .seat(2)
    .library(...library)
    .build();
  do {
    g.advanceTo('upkeep', { turn: 'next' });
  } while (g.state.turn.activeSeat !== 0);
  g.passAll();
  const asked: string[] = [];
  while (g.state.pending?.kind === 'chooseOption') {
    const d = g.state.pending;
    asked.push(`${d.seat} ${d.purpose}`);
    const action = await answer(g);
    if (action.kind !== 'chooseOption') throw new Error(`answered ${action.kind}`);
    g.act(d.seat).choose(action);
  }
  expect(asked).toHaveLength(3);
  expect(asked[0]).toBe('0 secretNumber');
  expect(asked[2]).toMatch(/ numberGuess$/);
});
