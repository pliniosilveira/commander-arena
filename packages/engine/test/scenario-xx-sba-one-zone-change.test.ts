// A permanent that two state-based actions put into the graveyard in the same check moves once (CR 704.3: all applicable state-based actions are
// performed at the same time as one event). Pins: CR 704.5f (a creature with toughness 0 or less goes to its owner's graveyard), CR 704.5i (a
// planeswalker with 0 loyalty goes to its owner's graveyard), CR 120.3c and 120.3d (damage from a source with infect gives a creature -1/-1 counters
// and takes loyalty counters off a planeswalker). The creature planeswalker is SYNTHETIC, defined here.
import { describe, expect, test } from 'vitest';
import { checkStateBasedActions } from '../src/rules/sba';
import { scenario } from '../src/testing/index';
import { singleFaceCard } from './dsl-helpers';

const PINGER = 'SYNTHETIC Infect Pinger'; // 1/1 infect, {T}: 1 damage to any target

/** SYNTHETIC: a 1/1 creature that is also a planeswalker with loyalty 1, and no abilities. */
const WALKER = singleFaceCard({
  name: 'SYNTHETIC Creature Walker 1/1',
  manaCost: ['1', 'W'],
  types: ['creature', 'planeswalker'],
  subtypes: ['Human'],
  colors: ['W'],
  colorIdentity: ['W'],
  power: 1,
  toughness: 1,
  loyalty: 1,
  oracleText: '',
});

describe('CR 704.3, 704.5f, 704.5i: toughness 0 and loyalty 0 in one check', () => {
  test('1 infect damage leaves it 0/0 with 0 loyalty: it goes to the graveyard once and the game goes on', () => {
    const g = scenario()
      .define(WALKER)
      .seat(0)
      .battlefield(PINGER)
      .seat(1)
      .battlefield(WALKER.name)
      .build();
    g.act(0).activate(PINGER, { targets: [WALKER.name] });
    g.passAll();
    g.expect.zone(WALKER.name, 'graveyard', { seat: 1 });
    expect(g.events.filter((e) => e.kind === 'died')).toHaveLength(1);
    g.expect.invariants();
  });

  test('one check with both conditions moves the permanent once', () => {
    const g = scenario()
      .define(WALKER)
      .seat(1)
      .battlefield(WALKER.name, { counters: { loyalty: 0, '-1/-1': 1 } })
      .build();
    const once = checkStateBasedActions(g.state);
    expect(once.performed).toBe(true);
    expect(once.events.filter((e) => e.kind === 'died')).toHaveLength(1);
    expect(once.state.battlefield).toEqual([]);
  });
});
