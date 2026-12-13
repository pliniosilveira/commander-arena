// "~ enters with two +1/+1 counters on it for each time you've cast your commander from the command zone this game." (the Swarmlord wording; CR 903.8, 614.12, 122.6): counted as the
// permanent enters. SYNTHETIC card imported through the grammar and played through applyAction.
import { scenario } from '@commander-arena/engine/testing';
import { describe, expect, test } from 'vitest';
import { parsed } from './convert-grammar-helpers';

const SWARM = parsed(
  'SYNTHETIC Parsed Swarm Lord',
  'Creature — Tyranid',
  "Rapid Regeneration — ~ enters with two +1/+1 counters on it for each time you've cast your commander from the command zone this game.",
  { manaCost: '{G}', colors: ['G'], power: '1', toughness: '1' },
);
const SINGLE = parsed(
  'SYNTHETIC Parsed Swarm Single',
  'Creature — Tyranid',
  "~ enters with a +1/+1 counter on it for each time you've cast your commander from the command zone this game.",
  { manaCost: '{G}', colors: ['G'], power: '1', toughness: '1' },
);

const game = (name: string, casts: number, seats: 2 | 3 | 4 = 2) => {
  const b = scenario({ seats })
    .seat(0)
    .define(SWARM)
    .define(SINGLE)
    .commander('Isamaru, Hound of Konda', { casts, label: 'cmd' })
    .hand(name)
    .battlefield('Forest');
  for (let s = 1; s < seats; s += 1) b.seat(s as 1 | 2 | 3);
  return b.at('precombatMain', { active: 0 }).build();
};

describe('enters with counters for each commander cast (CR 903.8, 614.12)', () => {
  test.each([
    [0, 0],
    [1, 2],
    [3, 6],
  ])('%i casts: two counters each makes %i', (casts, counters) => {
    const g = game(SWARM.name, casts);
    g.act(0).cast(SWARM.name, { pay: true });
    g.passAll();
    expect(g.object({ name: SWARM.name, zone: 'battlefield' }).counters['+1/+1'] ?? 0).toBe(
      counters,
    );
    g.expect.invariants();
  });

  test('"a counter" is one for each cast, in a four-seat game', () => {
    const g = game(SINGLE.name, 2, 4);
    g.act(0).cast(SINGLE.name, { pay: true });
    g.passAll();
    expect(g.object({ name: SINGLE.name, zone: 'battlefield' }).counters['+1/+1']).toBe(2);
  });

  test('another player casting their commander does not count', () => {
    const g = scenario()
      .seat(0)
      .define(SWARM)
      .hand(SWARM.name)
      .battlefield('Forest')
      .seat(1)
      .commander('Grizzly Bears', { casts: 4, label: 'theirs' })
      .at('precombatMain', { active: 0 })
      .build();
    g.act(0).cast(SWARM.name, { pay: true });
    g.passAll();
    expect(g.object({ name: SWARM.name, zone: 'battlefield' }).counters['+1/+1'] ?? 0).toBe(0);
  });
});
