// "Whenever you create one or more tokens for the first time each turn" (`tokenCreated` with `firstTimeEachTurn`): CR 111.2 (a token is created by the player who makes it),
// CR 603.2 (one trigger for the first creation, not for each token). Cards are SYNTHETIC (src/cards/fixtures/synthetic-token-first.ts, synthetic-gisa-g2.ts).
import { describe, expect, test } from 'vitest';
import { syntheticCard, validateCard } from '../src/index';
import { scenario } from '../src/testing/index';

const WATCHER = 'SYNTHETIC Token First Tithe';
const SWARM = 'SYNTHETIC Rat Swarm'; // {1}{B} sorcery: two 1/1 Rat tokens
const LIBRARY = Array.from({ length: 12 }, () => 'Forest');

test('the card is valid', () => {
  expect(validateCard(syntheticCard(WATCHER))).toEqual([]);
});

function game() {
  return scenario()
    .seat(0)
    .life(20)
    .library(...LIBRARY)
    .hand(SWARM, SWARM)
    .battlefield(WATCHER)
    .battlefield('Swamp', { count: 4 })
    .seat(1)
    .life(20)
    .library(...LIBRARY)
    .hand(SWARM)
    .battlefield('Swamp', { count: 2 })
    .at('precombatMain', { active: 0 })
    .build();
}

describe('"for the first time each turn"', () => {
  test('two tokens made together trigger it once', () => {
    const g = game();
    g.act(0).cast({ name: SWARM, zone: 'hand', nth: 0 }, { pay: true });
    g.passAll();
    g.expect.life(0, 21);
  });

  test('a second creation in the same turn does not trigger it again', () => {
    const g = game();
    g.act(0).cast({ name: SWARM, zone: 'hand', nth: 0 }, { pay: true });
    g.passAll();
    g.act(0).cast({ name: SWARM, zone: 'hand', nth: 0 }, { pay: true });
    g.passAll();
    g.expect.life(0, 21);
  });

  test('an opponent creating tokens does not trigger "you"', () => {
    const g = scenario()
      .seat(0)
      .life(20)
      .library(...LIBRARY)
      .battlefield(WATCHER)
      .seat(1)
      .life(20)
      .library(...LIBRARY)
      .hand(SWARM)
      .battlefield('Swamp', { count: 2 })
      .at('precombatMain', { active: 1 })
      .build();
    g.act(1).cast(SWARM, { pay: true });
    g.passAll();
    g.expect.life(0, 20);
  });
});
