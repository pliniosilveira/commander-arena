// "Damage can't be prevented this turn. If a source you control would deal damage this turn to an opponent or a permanent an opponent controls, it deals triple that damage
// instead. Flashback {4}{R}{R}{R}" (Isengard Unleashed), read by the grammar with no override and run by the engine through `applyAction` with the scenario DSL. The cards are
// SYNTHETIC: their only text is the real line, the name replaced. Pins: CR 614.1a (an effect that says "instead" is a replacement effect), CR 614.5 (each effect gets one
// opportunity for an event: two resolutions multiply by 9), CR 120.3 (the same source deals the tripled damage), CR 102.2 (an opponent is any other player), CR 615.12 (damage that
// can't be prevented), CR 611.2a (for the turn), CR 702.34a (flashback).
import { scenario } from '@commander-arena/engine/testing';
import { describe, test } from 'vitest';
import { parsed } from './convert-grammar-helpers';

const TEXT =
  "Damage can't be prevented this turn. If a source you control would deal damage this turn to an opponent or a permanent an opponent controls, it deals triple that damage instead.\nFlashback {4}{R}{R}{R}";
const unleashed = parsed('SYNTHETIC Isengard Unleashed', 'Sorcery', TEXT, {
  manaCost: '{2}{R}{R}{R}',
  colors: ['R'],
});
const bolt = parsed('SYNTHETIC Plain Bolt', 'Instant', '~ deals 3 damage to any target.', {
  manaCost: '{R}',
  colors: ['R'],
});
const ward = parsed(
  'SYNTHETIC Shield Spell',
  'Instant',
  'Prevent all damage that would be dealt to target creature this turn.',
  { manaCost: '{W}', colors: ['W'] },
);
const wall = parsed('SYNTHETIC Big Wall', 'Creature — Wall', 'Defender', {
  manaCost: '{2}',
  power: '0',
  toughness: '20',
});
const attacker = parsed('SYNTHETIC Two Two', 'Creature — Bear', '', {
  manaCost: '{1}{G}',
  power: '2',
  toughness: '2',
  colors: ['G'],
});

const LIBRARY = Array.from({ length: 12 }, () => 'Forest');
const MOUNTAINS = (n: number) => Array.from({ length: n }, () => 'Mountain');

const table = (spells: readonly string[], lands = 6, seats = 2) => {
  let b = scenario({ seats })
    .define(unleashed)
    .define(bolt)
    .define(ward)
    .define(wall)
    .define(attacker)
    .seat(0)
    .life(40)
    .hand(...spells)
    .library(...LIBRARY)
    .battlefield(...MOUNTAINS(lands), 'Plains', attacker.name)
    .battlefield(wall.name, { label: 'mine' });
  for (let s = 1; s < seats; s++) {
    b = b
      .seat(s)
      .life(40)
      .library(...LIBRARY)
      .battlefield(wall.name, { label: `theirs${s}` });
  }
  return b.at('precombatMain', { active: 0 }).build();
};

// The first matching card of the hand: a hand with two of one name is ambiguous for the DSL.
const first = (name: string) => ({ name, zone: 'hand' as const, nth: 0 });
const play = (g: ReturnType<typeof table>) => {
  g.act(0).cast(first(unleashed.name), { pay: true });
  g.passAll();
};
const shoot = (g: ReturnType<typeof table>, target: string | { player: number }) => {
  g.act(0).cast(first(bolt.name), { targets: [target], pay: true });
  g.passAll();
};

describe('Isengard Unleashed (CR 614.1a, 120.3)', () => {
  test('damage to an opponent is tripled', () => {
    const g = table([unleashed.name, bolt.name]);
    play(g);
    shoot(g, { player: 1 });
    g.expect.life(1, 31);
  });

  test('without the spell the damage is dealt as it is', () => {
    const g = table([bolt.name]);
    shoot(g, { player: 1 });
    g.expect.life(1, 37);
  });

  test('damage to a permanent an opponent controls is tripled', () => {
    const g = table([unleashed.name, bolt.name]);
    play(g);
    shoot(g, 'theirs1');
    g.expect.damage('theirs1', 9);
  });

  test('the controller is not dealt more damage, nor their own permanents', () => {
    const g = table([unleashed.name, bolt.name, bolt.name]);
    play(g);
    shoot(g, { player: 0 });
    g.expect.life(0, 37);
    shoot(g, 'mine');
    g.expect.damage('mine', 3);
  });

  test("a prevention shield does not stop the damage: it can't be prevented (CR 615.12)", () => {
    const g = table([unleashed.name, ward.name, bolt.name]);
    play(g);
    g.act(0).cast(ward.name, { targets: ['theirs1'], pay: true });
    g.passAll();
    shoot(g, 'theirs1');
    g.expect.damage('theirs1', 9);
  });

  test('combat damage of an attacking creature is tripled', () => {
    const g = table([unleashed.name]);
    play(g);
    g.advanceTo('declareAttackers');
    g.act(0).attack([attacker.name]);
    g.advanceTo('endOfCombat');
    g.expect.life(1, 34);
  });

  test('two resolutions multiply by nine (CR 614.5)', () => {
    const g = table([unleashed.name, unleashed.name, bolt.name], 11);
    play(g);
    play(g);
    shoot(g, { player: 1 });
    g.expect.life(1, 13);
  });

  test('it flashes back', () => {
    const g = scenario()
      .define(unleashed)
      .define(bolt)
      .seat(0)
      .life(40)
      .library(...LIBRARY)
      .graveyard(unleashed.name)
      .hand(bolt.name)
      .battlefield(...MOUNTAINS(8))
      .seat(1)
      .life(40)
      .library(...LIBRARY)
      .at('precombatMain', { active: 0 })
      .build();
    g.act(0).cast(unleashed.name, { alternative: 'flashback', pay: true });
    g.passAll();
    shoot(g, { player: 1 });
    g.expect.life(1, 31);
  });

  test('it lasts for the turn only (CR 611.2a)', () => {
    const g = table([unleashed.name, bolt.name, bolt.name]);
    play(g);
    g.advanceTo('precombatMain', { turn: 'next' });
    g.advanceTo('precombatMain', { turn: 'next' });
    shoot(g, { player: 1 });
    g.expect.life(1, 37);
  });

  test('every opponent of a three-seat table is dealt triple (CR 102.2)', () => {
    const g = table([unleashed.name, bolt.name, bolt.name], 7, 3);
    play(g);
    shoot(g, { player: 1 });
    shoot(g, { player: 2 });
    g.expect.life(1, 31);
    g.expect.life(2, 31);
  });
});
