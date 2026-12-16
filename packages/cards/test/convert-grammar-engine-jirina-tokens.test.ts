// "When ~ enters, create a 1/1 white Human Soldier creature token for each time you've cast a commander from the command zone this game."
// (the Jirina Kudro wording; CR 903.8, 111.1, 603.6a): "a commander" counts the controller's commanders, all of them added, the same count as
// "your commander". SYNTHETIC card imported through the grammar and played through applyAction.
import { scenario } from '@commander-arena/engine/testing';
import { describe, expect, test } from 'vitest';
import { parsed } from './convert-grammar-helpers';

const JIRINA = parsed(
  'SYNTHETIC Parsed Jirina',
  'Legendary Creature — Human Soldier',
  "When ~ enters, create a 1/1 white Human Soldier creature token for each time you've cast a commander from the command zone this game.",
  { manaCost: '{W}', colors: ['W'], power: '3', toughness: '3' },
);

const game = (casts: number, seats: 2 | 3 | 4 = 2) => {
  const b = scenario({ seats })
    .seat(0)
    .define(JIRINA)
    .commander('Isamaru, Hound of Konda', { casts, label: 'cmd' })
    .hand(JIRINA.name)
    .battlefield('Plains');
  for (let s = 1; s < seats; s += 1) b.seat(s as 1 | 2 | 3);
  return b.at('precombatMain', { active: 0 }).build();
};

const tokens = (g: ReturnType<typeof game>) =>
  g.find({ name: 'Human Soldier', zone: 'battlefield' });

describe('tokens for each commander cast (CR 903.8, 111.1)', () => {
  test.each([
    [0, 0],
    [1, 1],
    [3, 3],
  ])('%i casts make %i tokens', (casts, count) => {
    const g = game(casts);
    g.act(0).cast(JIRINA.name, { pay: true });
    g.passAll();
    expect(tokens(g)).toHaveLength(count);
    g.expect.invariants();
  });

  test("the tokens are the controller's, in a four-seat game", () => {
    const g = game(2, 4);
    g.act(0).cast(JIRINA.name, { pay: true });
    g.passAll();
    const made = tokens(g);
    expect(made).toHaveLength(2);
    for (const t of made) expect(t.controller).toBe(0);
  });

  test('another player casting their commander does not count', () => {
    const g = scenario()
      .seat(0)
      .define(JIRINA)
      .hand(JIRINA.name)
      .battlefield('Plains')
      .seat(1)
      .commander('Grizzly Bears', { casts: 4, label: 'theirs' })
      .at('precombatMain', { active: 0 })
      .build();
    g.act(0).cast(JIRINA.name, { pay: true });
    g.passAll();
    expect(tokens(g)).toHaveLength(0);
  });
});
