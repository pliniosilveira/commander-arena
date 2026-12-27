// Unstoppable Slasher, The Skullspore Nexus, Battle Angels of Tyr: the real cards of the golden corpus, imported through the grammar and played through applyAction
// (CR 603.4, 603.10a, 107.1b, 122.1, 608.2c, 702.116a). Rulings (Scryfall): Skullspore uses the power of the dead creatures as they last existed; Battle Angels checks each
// condition as the ability resolves and each one stands alone; a single opponent means no myriad tokens. No rulings for the Slasher.
import { scenario } from '@commander-arena/engine/testing';
import { describe, expect, test } from 'vitest';
import { parsed } from './convert-grammar-helpers';
import { realCard } from './g4-helpers';

const SLASHER = realCard('Unstoppable Slasher');
const NEXUS = realCard('The Skullspore Nexus');
const ANGELS = realCard('Battle Angels of Tyr');

const DESTROY = parsed('SYNTHETIC G4 Doom', 'Instant', 'Destroy target creature.', {
  manaCost: '{B}',
  colors: ['B'],
});
const WRATH = parsed('SYNTHETIC G4 Wrath', 'Sorcery', 'Destroy all creatures.', {
  manaCost: '{B}',
  colors: ['B'],
});
const GIANT = parsed('SYNTHETIC G4 Giant', 'Creature — Giant', '', {
  manaCost: '{3}',
  power: '3',
  toughness: '3',
});
const FILLER = Array.from({ length: 30 }, () => 'Swamp');

describe('Unstoppable Slasher', () => {
  const board = () =>
    scenario({ seats: 3 })
      .define(SLASHER)
      .define(DESTROY)
      .seat(0)
      .library(...FILLER)
      .hand(DESTROY.name, DESTROY.name)
      .battlefield(SLASHER.name, 'Swamp', 'Swamp')
      .seat(1)
      .library(...FILLER)
      .seat(2)
      .library(...FILLER)
      .at('precombatMain', { active: 0 })
      .build();

  test('it returns tapped with two stun counters when it had no counters, and not a second time', () => {
    const g = board();
    g.act(0).cast(`${DESTROY.name}[0]`, { targets: [SLASHER.name], pay: true });
    g.passAll();
    g.passAll();
    g.expect.zone(SLASHER.name, 'battlefield', { seat: 0 });
    const back = g.object(SLASHER.name);
    expect(back.tapped).toBe(true);
    expect(back.counters.stun).toBe(2);
    g.act(0).cast(DESTROY.name, { targets: [SLASHER.name], pay: true });
    g.passAll();
    g.expect.zone(SLASHER.name, 'graveyard', { seat: 0 });
    g.expect.invariants();
  });

  test('its combat damage takes half the life, rounded up', () => {
    const g = board();
    g.advanceTo('declareAttackers', { attack: false });
    g.act(0).declareAttackers([{ attacker: SLASHER.name, target: { player: 1 } }]);
    g.passAll();
    g.advanceTo('combatDamage');
    g.passAll();
    // 40 - 2 combat damage = 38, then half of 38 rounded up.
    g.expect.life(1, 19);
  });
});

describe('The Skullspore Nexus', () => {
  const board = (extra: string[] = []) =>
    scenario({ seats: 3 })
      .define(NEXUS)
      .define(WRATH)
      .define(GIANT)
      .seat(0)
      .library(...FILLER)
      .hand(WRATH.name)
      .battlefield(NEXUS.name, 'Grizzly Bears', GIANT.name, 'Swamp', ...extra)
      .seat(1)
      .library(...FILLER)
      .battlefield('Grizzly Bears')
      .seat(2)
      .library(...FILLER)
      .at('precombatMain', { active: 0 })
      .build();

  test('your nontoken creatures die together: one token with their total power', () => {
    const g = board();
    g.act(0).cast(WRATH.name, { pay: true });
    g.passAll();
    g.passAll();
    g.expect.zone('Fungus Dinosaur', 'battlefield', { seat: 0 });
    g.expect.pt('Fungus Dinosaur', 5, 5);
    g.expect.invariants();
  });

  test('the counters the dead creatures had count, and an opponent’s creature does not', () => {
    const g = scenario({ seats: 2 })
      .define(NEXUS)
      .define(DESTROY)
      .seat(0)
      .library(...FILLER)
      .hand(DESTROY.name)
      .battlefield(NEXUS.name, 'Swamp')
      .battlefield('Grizzly Bears', { counters: { '+1/+1': 3 } })
      .seat(1)
      .library(...FILLER)
      .at('precombatMain', { active: 0 })
      .build();
    g.act(0).cast(DESTROY.name, { targets: ['Grizzly Bears'], pay: true });
    g.passAll();
    g.passAll();
    g.expect.pt('Fungus Dinosaur', 5, 5);
  });
});

describe('Battle Angels of Tyr', () => {
  const board = (hand: number, lands: number, life: number) =>
    scenario({ seats: 3 })
      .define(ANGELS)
      .seat(0)
      .library(...FILLER)
      .battlefield(ANGELS.name, 'Swamp', 'Swamp', 'Swamp')
      .seat(1)
      .library(...FILLER)
      .life(life)
      .hand(...Array.from({ length: hand }, () => 'Swamp'))
      .battlefield(...Array.from({ length: lands }, () => 'Swamp'))
      .seat(2)
      .library(...FILLER)
      .life(30)
      .hand('Swamp')
      .battlefield('Swamp', 'Swamp', 'Swamp')
      .at('precombatMain', { active: 0 })
      .build();
  const attack = (g: ReturnType<typeof board>) => {
    g.advanceTo('declareAttackers', { attack: false });
    g.act(0).declareAttackers([{ attacker: ANGELS.name, target: { player: 1 } }]);
    g.passAll();
    // Myriad asks (may) for a token attacking the other opponent; decline it.
    if (g.state.pending?.kind === 'confirmOptional') g.act(0).choose({ kind: 'declineOptional' });
    g.passAll();
    g.advanceTo('combatDamage');
    g.passAll();
  };

  test('the player with most cards, lands and life: all three', () => {
    const g = board(3, 5, 44);
    attack(g);
    // Seat 1 has the most cards (3 to 1 and 0) and lands (5 to 3 and 3), but 44 - 4 = 40 life ties the controller's 40: no life.
    g.expect.handSize(0, 1);
    g.expect.zone('Treasure', 'battlefield', { seat: 0 });
    g.expect.life(0, 40);
  });

  test('more life than each other player gives 3 life', () => {
    const g = board(0, 0, 50);
    attack(g);
    g.expect.handSize(0, 0);
    g.expect.noObject('Treasure');
    g.expect.life(0, 43);
    g.expect.invariants();
  });
});
