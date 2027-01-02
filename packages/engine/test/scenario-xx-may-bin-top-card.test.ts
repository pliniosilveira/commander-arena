// The "may put that card into your graveyard" question of Explore (CR 701.44a) names the card it is about, so the player knows what "yes" does.
import { describe, expect, test } from 'vitest';
import { scenario } from '../src/testing/index';
import { singleFaceCard } from './dsl-helpers';

// SYNTHETIC card: "{0}: Target creature you control explores."
const SCOUT = singleFaceCard({
  name: 'SYNTHETIC Scout Bell',
  manaCost: ['0'],
  types: ['artifact'],
  colors: [],
  colorIdentity: [],
  oracleText: '{0}: Target creature you control explores.',
  abilities: [
    {
      kind: 'activated',
      cost: [{ kind: 'mana', symbols: ['0'] }],
      targets: [
        { id: 'c', what: { kind: 'object', filter: { types: ['creature'], controller: 'you' } } },
      ],
      effect: { kind: 'explore', objects: { kind: 'target', id: 'c' } },
    },
  ],
} as never);

describe('the question that puts a revealed card into the graveyard', () => {
  test('names the nonland card explore revealed', () => {
    const g = scenario()
      .define(SCOUT)
      .seat(0)
      .library('Llanowar Elves', 'Plains')
      .battlefield(SCOUT.name)
      .battlefield('Grizzly Bears')
      .at('precombatMain', { active: 0, turn: 3 })
      .build();
    g.act(0).activate(SCOUT.name, { targets: ['Grizzly Bears'], pay: true });
    g.passAll();
    expect(g.state.pending).toMatchObject({
      kind: 'confirmOptional',
      mayBin: { card: 'Llanowar Elves' },
    });
  });
});
