// "Copy target activated or triggered ability you control from a creature source. You may choose new targets for the copy." (Echo, Perceptive Prodigy).
// Pins: CR 707.10 and 707.10c (a copy of an ability, new targets), CR 113.7a (the source of an ability is the object that generated it, as it last was once it has left), CR 605.3b (a mana
// ability never uses the stack, so it is never a target). Only an ability whose source is a creature is a legal target, whoever controls the player-facing copy; four seats.
// Cards are SYNTHETIC (src/cards/fixtures/synthetic-bard-misc.ts, synthetic-copy-ability.ts) or real fixtures.
import { describe, expect, test } from 'vitest';
import { syntheticCard, validateCard } from '../src/index';
import { scenario } from '../src/testing/index';

const ECHO = 'SYNTHETIC Creature Echo';
const GOBLIN = 'SYNTHETIC Pricking Goblin'; // {T}: 1 damage to target player (a creature source)
const ROD = 'SYNTHETIC Prick Rod'; // {1},{T}: 1 damage to target player (an artifact source)
const SCOUT = 'SYNTHETIC Needling Scout'; // creature: when it enters, 1 damage to target player
const LIBRARY = Array.from({ length: 10 }, () => 'Swamp');

const top = (g: { readonly state: { readonly stack: readonly string[] } }): string =>
  g.state.stack.at(-1) ?? '';

describe('the cards are valid', () => {
  test.each([ECHO, GOBLIN])('%s', (name) => {
    expect(validateCard(syntheticCard(name))).toEqual([]);
  });
});

const board = () =>
  scenario({ seats: 4 })
    .define(syntheticCard(ECHO))
    .define(syntheticCard(GOBLIN))
    .define(syntheticCard(ROD))
    .define(syntheticCard(SCOUT))
    .seat(0)
    .library(...LIBRARY)
    .hand(SCOUT)
    .battlefield(ECHO, GOBLIN, ROD, 'Mountain', 'Mountain', 'Mountain', 'Mountain')
    .seat(1)
    .library(...LIBRARY)
    .seat(2)
    .library(...LIBRARY)
    .seat(3)
    .library(...LIBRARY)
    .at('precombatMain', { active: 0, turn: 3 })
    .build();

describe('an ability from a creature source', () => {
  test('an activated ability of a creature is copied and the copy may be aimed at another opponent', () => {
    const g = board();
    g.act(0).activate(GOBLIN, { targets: [{ player: 1 }] });
    g.act(0).activate(ECHO, { targets: [top(g)], pay: true });
    g.expect.stack([`${ECHO} (ability)`, `${GOBLIN} (ability)`]);
    g.passAll();
    g.expect.pending('targets', 0);
    g.act(0).chooseTargets({ player: 3 });
    g.passAll();
    g.expect.life(1, 39);
    g.expect.life(3, 39);
    g.expect.life(2, 40);
    g.expect.invariants();
  });

  test('a triggered ability of a creature is copied (CR 603.3)', () => {
    const g = board();
    g.act(0).cast(SCOUT, { pay: true });
    g.passAll();
    g.expect.pending('targets', 0);
    g.act(0).chooseTargets({ player: 1 });
    g.act(0).activate(ECHO, { targets: [top(g)], pay: true });
    g.passAll();
    g.act(0).chooseTargets({ player: 2 });
    g.passAll();
    g.expect.life(1, 39);
    g.expect.life(2, 39);
    g.expect.invariants();
  });
});

describe('an ability from another kind of source is no target', () => {
  test('an ability of an artifact cannot be chosen', () => {
    const g = board();
    g.act(0).activate(ROD, { targets: [{ player: 1 }], pay: true });
    expect(() => g.act(0).activate(ECHO, { targets: [top(g)], pay: true })).toThrow();
    g.expect.stack([`${ROD} (ability)`]);
  });

  test('an opponent’s creature ability is no target of "you control"', () => {
    const g = scenario({ seats: 3 })
      .define(syntheticCard(ECHO))
      .define(syntheticCard(GOBLIN))
      .seat(0)
      .library(...LIBRARY)
      .battlefield(ECHO, 'Mountain', 'Mountain')
      .seat(1)
      .library(...LIBRARY)
      .battlefield(GOBLIN)
      .seat(2)
      .library(...LIBRARY)
      .at('precombatMain', { active: 1, turn: 3 })
      .build();
    g.act(1).activate(GOBLIN, { targets: [{ player: 0 }] });
    g.act(1).pass();
    expect(() => g.act(0).activate(ECHO, { targets: [top(g)], pay: true })).toThrow();
  });
});
