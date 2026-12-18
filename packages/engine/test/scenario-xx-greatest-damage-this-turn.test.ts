// "~ deals X damage divided as you choose among any number of target creatures, where X is the greatest amount of damage dealt by a source to a permanent or player this turn."
// (Impact Resonance): the `Amount` `greatestDamageThisTurn` over `TurnLog.damageByPair`. Pins: CR 120.3 (damage dealt, after prevention), CR 601.2d (the total is read as the spell
// is cast), the Scryfall ruling that the whole turn counts and that X is the most from a single source to a single permanent or player (not a sum over sources). Cards are SYNTHETIC
// (src/cards/fixtures/synthetic-divide.ts) or real fixtures.
import { describe, expect, test } from 'vitest';
import { syntheticCard, validateCard } from '../src/index';
import { scenario } from '../src/testing/index';
import { targetsDecision } from './pending-helpers';

const ECHO = 'SYNTHETIC Echo Volley';
const BOLT = 'Lightning Bolt';
const V22 = 'SYNTHETIC Vanilla 2/2';
const V55 = 'SYNTHETIC Vanilla 5/5';

const game = () =>
  scenario({ seats: 3 })
    .seat(0)
    .hand(ECHO)
    .hand(BOLT, { label: 'bolt1' })
    .hand(BOLT, { label: 'bolt2' })
    .battlefield('Mountain', 'Mountain', 'Mountain', 'Mountain')
    .seat(1)
    .battlefield(V55, { label: 'big' })
    .battlefield(V22, { label: 'small' })
    .seat(2)
    .build();

describe('the greatest damage of one source to one permanent or player this turn', () => {
  test('the card is valid', () => {
    expect(validateCard(syntheticCard(ECHO))).toEqual([]);
  });

  test('no damage this turn: X is 0', () => {
    const g = game();
    g.act(0).cast(ECHO);
    expect(targetsDecision(g).specs[0]?.divide).toBe(0);
  });

  test('two sources dealing 3 each: X is 3, not their sum', () => {
    const g = game();
    g.act(0).cast('bolt1', { targets: [{ player: 1 }], pay: true });
    g.passAll();
    g.act(0).cast('bolt2', { targets: ['big'], pay: true });
    g.passAll();
    g.act(0).cast(ECHO);
    expect(targetsDecision(g).specs[0]?.divide).toBe(3);
  });

  test('the damage is divided among the targets', () => {
    const g = game();
    g.act(0).cast('bolt1', { targets: [{ player: 2 }], pay: true });
    g.passAll();
    g.act(0).cast(ECHO, { targets: ['small', 'big'], divide: [2, 1], pay: true });
    g.passAll();
    g.expect.zone(V22, 'graveyard', { seat: 1 });
    g.expect.damage('big', 1);
    g.expect.invariants();
  });

  test('the count starts afresh each turn', () => {
    const g = game();
    g.act(0).cast('bolt1', { targets: [{ player: 1 }], pay: true });
    g.passAll();
    g.advanceTo('upkeep', { turn: 'next' });
    expect(g.state.turnLog.damageByPair).toBeUndefined();
  });
});
