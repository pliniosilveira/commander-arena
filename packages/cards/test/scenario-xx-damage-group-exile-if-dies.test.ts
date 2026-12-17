// SYNTHETIC cards carrying real Oracle lines (Anger of the Gods, Demonfire): "~ deals N damage to each creature. If a creature dealt damage this way would die this turn,
// exile it instead." Pins CR 120.3 (damage dealt), 615.6 (prevented damage is not dealt), 614.1a and 614.6 (a replacement effect: exile instead of dying), 700.4 (Dies).
import { scenario } from '@commander-arena/engine/testing';
import { describe, test } from 'vitest';
import { parsed } from './convert-grammar-helpers';

const ANGER = parsed(
  'Synthetic Wrath of Fire',
  'Sorcery',
  '~ deals 3 damage to each creature. If a creature dealt damage this way would die this turn, exile it instead.',
  { manaCost: '{1}{R}{R}' },
);
const BOLT = parsed(
  'Synthetic Exile Bolt',
  'Instant',
  '~ deals 3 damage to any target. If a creature dealt damage this way would die this turn, exile it instead.',
  { manaCost: '{1}{R}' },
);

const WALL = parsed(
  'Synthetic Fogged Wall',
  'Creature — Wall',
  'Prevent all damage that would be dealt to ~.',
  { manaCost: '{1}', power: '0', toughness: '4' },
);

function board() {
  return scenario({ seats: 2 })
    .define(ANGER)
    .define(BOLT)
    .define(WALL)
    .seat(0)
    .hand(ANGER.name, 'Lightning Bolt', 'Murder')
    .battlefield(
      'Mountain',
      'Mountain',
      'Mountain',
      'Mountain',
      'Swamp',
      'Swamp',
      'Swamp',
      'Grizzly Bears',
    )
    .seat(1)
    .battlefield('Serra Angel', WALL.name)
    .at('precombatMain', { active: 0, turn: 3 })
    .build();
}

describe('"~ deals 3 damage to each creature. If a creature dealt damage this way would die this turn, exile it instead."', () => {
  test('a creature that dies of the damage is exiled, not put into a graveyard', () => {
    const g = board();
    g.act(0).cast(ANGER.name, { pay: true });
    g.passAll();
    g.expect.zone('Grizzly Bears', 'exile', { seat: 0 });
    g.expect.noObject('Grizzly Bears', { zone: 'graveyard' });
    g.expect.zone('Serra Angel', 'battlefield', { seat: 1 });
    g.expect.invariants();
  });

  test('a creature that survived the damage is exiled if it dies later this turn', () => {
    const g = board();
    g.act(0).cast(ANGER.name, { pay: true });
    g.passAll();
    g.act(0).cast('Lightning Bolt', { targets: ['Serra Angel'], pay: true });
    g.passAll();
    g.expect.zone('Serra Angel', 'exile', { seat: 1 });
    g.expect.invariants();
  });

  test('a creature whose damage was prevented was not dealt damage this way: it is not marked (CR 615.6)', () => {
    const g = board();
    g.act(0).cast(ANGER.name, { pay: true });
    g.passAll();
    g.act(0).cast('Murder', { targets: [WALL.name], pay: true });
    g.passAll();
    g.expect.zone(WALL.name, 'graveyard', { seat: 1 });
  });
});

describe('"~ deals 3 damage to any target. If a creature dealt damage this way would die this turn, exile it instead."', () => {
  const anyTarget = () =>
    scenario({ seats: 2 })
      .define(BOLT)
      .define(WALL)
      .seat(0)
      .hand(BOLT.name)
      .battlefield('Mountain', 'Mountain')
      .seat(1)
      .battlefield('Grizzly Bears', WALL.name)
      .at('precombatMain', { active: 0, turn: 3 })
      .build();

  test('a creature target that dies is exiled', () => {
    const g = anyTarget();
    g.act(0).cast(BOLT.name, { targets: ['Grizzly Bears'], pay: true });
    g.passAll();
    g.expect.zone('Grizzly Bears', 'exile', { seat: 1 });
    g.expect.noObject('Grizzly Bears', { zone: 'graveyard' });
    g.expect.invariants();
  });

  test('a creature whose damage is prevented is not marked', () => {
    const g = anyTarget();
    g.act(0).cast(BOLT.name, { targets: [WALL.name], pay: true });
    g.passAll();
    g.expect.zone(WALL.name, 'battlefield', { seat: 1 });
  });
});

describe('"~ deals 3 damage to target creature or planeswalker. If that creature or planeswalker would die this turn, exile it instead."', () => {
  const FANGED = parsed(
    'Synthetic Fanged Bolt',
    'Instant',
    '~ deals 3 damage to target creature or planeswalker. If that creature or planeswalker would die this turn, exile it instead.',
    { manaCost: '{1}{R}' },
  );
  const game = () =>
    scenario({ seats: 2 })
      .define(FANGED)
      .seat(0)
      .hand(FANGED.name)
      .battlefield('Mountain', 'Mountain')
      .seat(1)
      .battlefield('Grizzly Bears')
      .at('precombatMain', { active: 0, turn: 3 })
      .build();

  test('a creature that dies of it is exiled, not put into a graveyard', () => {
    const g = game();
    g.act(0).cast(FANGED.name, { targets: ['Grizzly Bears'], pay: true });
    g.passAll();
    g.expect.zone('Grizzly Bears', 'exile', { seat: 1 });
    g.expect.noObject('Grizzly Bears', { zone: 'graveyard' });
    g.expect.invariants();
  });
});

describe('"Target creature gets -3/-3 until end of turn. If that creature would die this turn, exile it instead."', () => {
  const SHRIVEL = parsed(
    'Synthetic Exiling Shrivel',
    'Instant',
    'Target creature gets -3/-3 until end of turn. If that creature would die this turn, exile it instead.',
    { manaCost: '{1}{B}' },
  );
  const game = () =>
    scenario({ seats: 2 })
      .define(SHRIVEL)
      .seat(0)
      .hand(SHRIVEL.name, 'Murder')
      .battlefield('Swamp', 'Swamp', 'Swamp', 'Swamp', 'Swamp')
      .seat(1)
      .battlefield('Grizzly Bears', 'Serra Angel')
      .at('precombatMain', { active: 0, turn: 3 })
      .build();

  test('a creature the change kills is exiled, not put into a graveyard', () => {
    const g = game();
    g.act(0).cast(SHRIVEL.name, { targets: ['Grizzly Bears'], pay: true });
    g.passAll();
    g.expect.zone('Grizzly Bears', 'exile', { seat: 1 });
    g.expect.noObject('Grizzly Bears', { zone: 'graveyard' });
    g.expect.invariants();
  });

  test('a creature that survives the change is marked: it is exiled if it dies later this turn', () => {
    const g = game();
    g.act(0).cast(SHRIVEL.name, { targets: ['Serra Angel'], pay: true });
    g.passAll();
    g.expect.pt('Serra Angel', 1, 1);
    g.expect.zone('Serra Angel', 'battlefield', { seat: 1 });
    g.act(0).cast('Murder', { targets: ['Serra Angel'], pay: true });
    g.passAll();
    g.expect.zone('Serra Angel', 'exile', { seat: 1 });
    g.expect.invariants();
  });
});
