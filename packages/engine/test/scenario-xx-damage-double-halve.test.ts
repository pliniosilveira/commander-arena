// "If a source would deal damage to an opponent, it deals double that damage to that player instead." (Fiendish Duo) and Gisela, Blade of Goldnight's
// doubling for an opponent or a permanent an opponent controls plus "prevent half that damage, rounded up" for you and your permanents: the replacement `damageDouble`
// with `recipients`, and the static `preventDamageAround` with `half`. The cards are SYNTHETIC (src/cards/fixtures/synthetic-damage-bonus.ts). Pins: CR 614.1a, 615.1,
// CR 102.2 (an opponent, at every seat count), CR 120.3 (the doubled damage is dealt by the same source, so it is commander damage in its final amount),
// CR 614.5 (each effect applies once), CR 616.1 (the damaged player orders the effects that change the event), CR 107.1a (rounding up).
import { describe, expect, test } from 'vitest';
import { syntheticCard, validateCard } from '../src/index';
import { scenario } from '../src/testing/index';
import { chooseOptionDecision } from './pending-helpers';

const DUO = 'SYNTHETIC Twin Fiend';
const ANGEL = 'SYNTHETIC Blade Angel';
const BOLT = 'Lightning Bolt';
const V55 = 'SYNTHETIC Vanilla 5/5';
const WALKER = 'SYNTHETIC Loyalty Walker';

describe('the cards are valid', () => {
  test.each([DUO, ANGEL])('%s', (name) => {
    expect(validateCard(syntheticCard(name))).toEqual([]);
  });
});

describe('to an opponent (the doubling of players only)', () => {
  test('a Bolt at an opponent deals 6, at the controller 3, at a creature of an opponent 3', () => {
    const g = scenario()
      .seat(0)
      .battlefield(DUO, 'Mountain', 'Mountain', 'Mountain')
      .hand(BOLT, BOLT, BOLT)
      .seat(1)
      .battlefield(V55, { label: 'theirs' })
      .at('precombatMain', { active: 0 })
      .build();
    g.act(0).cast(`${BOLT}[0]`, { pay: true, targets: [{ player: 1 }] });
    g.passAll();
    g.expect.life(1, 34);
    g.act(0).cast(`${BOLT}[0]`, { pay: true, targets: [{ player: 0 }] });
    g.passAll();
    g.expect.life(0, 37);
    g.act(0).cast(`${BOLT}[0]`, { pay: true, targets: ['theirs'] });
    g.passAll();
    g.expect.damage('theirs', 3);
  });

  test('a source of an opponent is doubled when it hits another opponent, and not when it hits the controller (3 seats)', () => {
    const g = scenario({ seats: 3 })
      .seat(0)
      .battlefield(DUO)
      .seat(1)
      .battlefield('Mountain', 'Mountain')
      .hand(BOLT, BOLT)
      .seat(2)
      .at('precombatMain', { active: 1 })
      .build();
    g.act(1).cast(`${BOLT}[0]`, { pay: true, targets: [{ player: 2 }] });
    g.passAll();
    g.expect.life(2, 34); // seat 2 is an opponent of the controller of the effect
    g.act(1).cast(`${BOLT}[0]`, { pay: true, targets: [{ player: 0 }] });
    g.passAll();
    g.expect.life(0, 37);
  });

  test('every opponent is covered at four seats', () => {
    const g = scenario({ seats: 4 })
      .seat(0)
      .battlefield(DUO, 'Mountain', 'Mountain', 'Mountain')
      .hand(BOLT, BOLT, BOLT)
      .seat(1)
      .seat(2)
      .seat(3)
      .at('precombatMain', { active: 0 })
      .build();
    for (const seat of [1, 2, 3] as const) {
      g.act(0).cast(`${BOLT}[0]`, { pay: true, targets: [{ player: seat }] });
      g.passAll();
    }
    g.expect.life(1, 34);
    g.expect.life(2, 34);
    g.expect.life(3, 34);
  });

  test('combat: a 2/2 attacker deals 4 to the defending player', () => {
    const g = scenario()
      .seat(0)
      .battlefield(DUO, 'Grizzly Bears')
      .seat(1)
      .at('precombatMain', { active: 0 })
      .build();
    g.advanceTo('declareAttackers');
    g.act(0).attack(['Grizzly Bears']);
    g.advanceTo('endOfCombat');
    g.expect.life(1, 36);
  });

  test('a lethal edge: 3 damage to an opponent at 6 life is 6 and the player loses', () => {
    const g = scenario()
      .seat(0)
      .battlefield(DUO, 'Mountain')
      .hand(BOLT)
      .seat(1)
      .life(6)
      .at('precombatMain', { active: 0 })
      .build();
    g.act(0).cast(BOLT, { pay: true, targets: [{ player: 1 }] });
    g.passAll();
    g.expect.hasLost(1);
  });

  test('without the creature on the battlefield the damage is not doubled', () => {
    const g = scenario()
      .seat(0)
      .battlefield('Mountain')
      .hand(BOLT)
      .seat(1)
      .at('precombatMain', { active: 0 })
      .build();
    g.act(0).cast(BOLT, { pay: true, targets: [{ player: 1 }] });
    g.passAll();
    g.expect.life(1, 37);
  });
});

describe('Gisela: double to an opponent or their permanents, half (rounded up) prevented for you and your permanents', () => {
  test('a Bolt at an opponent deals 6; at a 5/5 of an opponent kills it; at their planeswalker removes 6 loyalty', () => {
    const g = scenario()
      .seat(0)
      .battlefield(ANGEL, 'Mountain', 'Mountain', 'Mountain')
      .hand(BOLT, BOLT, BOLT)
      .seat(1)
      .battlefield(V55)
      .battlefield(WALKER, { label: 'jace', counters: { loyalty: 6 } })
      .at('precombatMain', { active: 0 })
      .build();
    g.act(0).cast(`${BOLT}[0]`, { pay: true, targets: [{ player: 1 }] });
    g.passAll();
    g.expect.life(1, 34);
    g.act(0).cast(`${BOLT}[0]`, { pay: true, targets: [{ name: V55, seat: 1 }] });
    g.passAll();
    g.expect.zone(V55, 'graveyard', { seat: 1 });
    g.act(0).cast(`${BOLT}[0]`, { pay: true, targets: ['jace'] });
    g.passAll();
    g.expect.zone(WALKER, 'graveyard', { seat: 1 });
  });

  test('3 damage to you deals 1 (half of 3, 2, is prevented); to your 5/5 and to your planeswalker the same', () => {
    const g = scenario()
      .seat(0)
      .battlefield(ANGEL, 'Mountain', 'Mountain', 'Mountain')
      .hand(BOLT, BOLT, BOLT)
      .battlefield(V55, { label: 'mine' })
      .battlefield(WALKER, { label: 'jace', counters: { loyalty: 6 } })
      .seat(1)
      .at('precombatMain', { active: 0 })
      .build();
    g.act(0).cast(`${BOLT}[0]`, { pay: true, targets: [{ player: 0 }] });
    g.passAll();
    g.expect.life(0, 39);
    g.act(0).cast(`${BOLT}[0]`, { pay: true, targets: ['mine'] });
    g.passAll();
    g.expect.damage('mine', 1);
    g.act(0).cast(`${BOLT}[0]`, { pay: true, targets: ['jace'] });
    g.passAll();
    g.expect.counters('jace', { loyalty: 5 });
  });

  test('half of an even amount is prevented: 2 combat damage to the controller deals 1', () => {
    const g = scenario()
      .seat(0)
      .battlefield(ANGEL)
      .seat(1)
      .battlefield('Grizzly Bears')
      .at('precombatMain', { active: 1 })
      .build();
    g.advanceTo('declareAttackers');
    g.act(1).attack(['Grizzly Bears']);
    g.advanceTo('endOfCombat');
    g.expect.life(0, 39);
  });

  test('a source of an opponent is doubled too: an opponent that hits another opponent deals double, and half of what hits the controller (3 seats)', () => {
    const g = scenario({ seats: 3 })
      .seat(0)
      .battlefield(ANGEL)
      .seat(1)
      .battlefield('Mountain', 'Mountain')
      .hand(BOLT, BOLT)
      .seat(2)
      .at('precombatMain', { active: 1 })
      .build();
    g.act(1).cast(`${BOLT}[0]`, { pay: true, targets: [{ player: 2 }] });
    g.passAll();
    g.expect.life(2, 34);
    g.act(1).cast(`${BOLT}[0]`, { pay: true, targets: [{ player: 0 }] });
    g.passAll();
    g.expect.life(0, 39);
  });

  test('the doubled combat damage is dealt by the same source: 10 commander damage from a 5-power commander', () => {
    const g = scenario()
      .seat(0)
      .battlefield(ANGEL, { commander: true })
      .seat(1)
      .at('precombatMain', { active: 0 })
      .build();
    g.advanceTo('declareAttackers');
    g.act(0).attack([ANGEL]);
    g.advanceTo('endOfCombat');
    g.expect.life(1, 30);
    g.expect.commanderDamage(1, ANGEL, 10);
  });

  test('prevented damage is not commander damage: 5 to the controller from a commander of an opponent is 2 dealt', () => {
    const g = scenario()
      .seat(0)
      .battlefield(ANGEL)
      .seat(1)
      .battlefield(V55, { commander: true })
      .at('precombatMain', { active: 1 })
      .build();
    g.advanceTo('declareAttackers');
    g.act(1).attack([V55]);
    g.advanceTo('endOfCombat');
    g.expect.life(0, 38);
    g.expect.commanderDamage(0, V55, 2);
  });

  test('two of them: damage to the controller of the second is doubled by the first and halved by the second; halving first is never worse, so nothing is asked (CR 616.1)', () => {
    // Doubled first: 3 -> 6, half prevented: 3 dealt. Halved first: 3 -> 1, doubled: 2 dealt. The default order (prevention first) gives the player the 2.
    const g = scenario()
      .seat(0)
      .battlefield(ANGEL, 'Mountain')
      .hand(BOLT)
      .seat(1)
      .battlefield(ANGEL)
      .at('precombatMain', { active: 0 })
      .build();
    g.act(0).cast(BOLT, { pay: true, targets: [{ player: 1 }] });
    g.passAll();
    expect(g.state.pending?.kind).toBe('priority');
    g.expect.life(1, 38);
  });

  test('two on one side: each applies once to the event, so 3 damage to their controller is halved twice (3 -> 1 -> 0)', () => {
    const g = scenario()
      .seat(0)
      .battlefield(ANGEL, ANGEL, 'Mountain')
      .hand(BOLT)
      .seat(1)
      .battlefield('Mountain')
      .hand(BOLT)
      .at('precombatMain', { active: 1, priority: 1 })
      .build();
    g.act(1).cast(BOLT, { pay: true, targets: [{ player: 0 }] });
    g.passAll();
    // Two effects, each once: 3 -> prevent 2 -> 1 -> prevent 1 -> 0.
    g.expect.life(0, 40);
  });

  test('without the creature on the battlefield nothing is prevented', () => {
    const g = scenario()
      .seat(0)
      .battlefield('Mountain')
      .hand(BOLT)
      .seat(1)
      .at('precombatMain', { active: 0 })
      .build();
    g.act(0).cast(BOLT, { pay: true, targets: [{ player: 0 }] });
    g.passAll();
    g.expect.life(0, 37);
  });
});
