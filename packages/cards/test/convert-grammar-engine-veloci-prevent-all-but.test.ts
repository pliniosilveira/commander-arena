// Veloci-Ramp-Tor deck (issue 137), group B: "If a source would deal damage to another Dinosaur you control, prevent all but 1 of that damage." (CR 615.1, 120.3, 109.4). The wording is that of
// Temple Altisaur; every card name starts with "SYNTHETIC". The table has three seats: a Dinosaur of another player is not covered ("you control"), whichever seat it sits at.
import { scenario } from '@commander-arena/engine/testing';
import { describe, test } from 'vitest';
import { parsed } from './convert-grammar-helpers';

const FILLER = ['Island', 'Forest', 'Plains', 'Swamp'] as const;

const altisaur = parsed(
  'SYNTHETIC Parsed Altisaur',
  'Creature — Dinosaur',
  'If a source would deal damage to another Dinosaur you control, prevent all but 1 of that damage.',
  { manaCost: '{3}{W}', power: '3', toughness: '4', colors: ['W'] },
);
const lizard = parsed('SYNTHETIC Parsed Lizard', 'Creature — Dinosaur', 'Vigilance', {
  manaCost: '{G}',
  power: '2',
  toughness: '4',
  colors: ['G'],
});
const bear = parsed('SYNTHETIC Parsed Bear', 'Creature — Bear', 'Vigilance', {
  manaCost: '{G}',
  power: '2',
  toughness: '4',
  colors: ['G'],
});
const bolt = parsed('SYNTHETIC Parsed Bolt', 'Sorcery', '~ deals 3 damage to target creature.', {
  manaCost: '{R}',
  colors: ['R'],
});
const spark = parsed('SYNTHETIC Parsed Spark', 'Sorcery', '~ deals 1 damage to target creature.', {
  manaCost: '{R}',
  colors: ['R'],
});

const board = (spell: string) =>
  scenario({ seats: 3 })
    .define(altisaur)
    .define(lizard)
    .define(bear)
    .define(bolt)
    .define(spark)
    .seat(0)
    .library(...FILLER)
    .hand(spell)
    .battlefield('Mountain')
    .battlefield(altisaur.name)
    .battlefield(lizard.name)
    .battlefield(bear.name)
    .seat(1)
    .library(...FILLER)
    .battlefield(lizard.name)
    .seat(2)
    .library(...FILLER)
    .at('precombatMain', { active: 0 })
    .build();

describe('"If a source would deal damage to another Dinosaur you control, prevent all but 1 of that damage."', () => {
  test('another Dinosaur you control is dealt only 1 of 3 damage', () => {
    const g = board(bolt.name);
    g.act(0).cast(bolt.name, { targets: [{ name: lizard.name, seat: 0 }], pay: true });
    g.passAll();
    g.expect.damage({ name: lizard.name, seat: 0 }, 1);
    g.expect.invariants();
  });

  test('damage of 1 is not changed: all but 1 leaves 1', () => {
    const g = board(spark.name);
    g.act(0).cast(spark.name, { targets: [{ name: lizard.name, seat: 0 }], pay: true });
    g.passAll();
    g.expect.damage({ name: lizard.name, seat: 0 }, 1);
  });

  test('the Altisaur itself is dealt all the damage ("another")', () => {
    const g = board(bolt.name);
    g.act(0).cast(bolt.name, { targets: [altisaur.name], pay: true });
    g.passAll();
    g.expect.damage(altisaur.name, 3);
  });

  test('a creature that is not a Dinosaur is dealt all the damage', () => {
    const g = board(bolt.name);
    g.act(0).cast(bolt.name, { targets: [bear.name], pay: true });
    g.passAll();
    g.expect.damage(bear.name, 3);
  });

  test('a Dinosaur of another player is dealt all the damage ("you control")', () => {
    const g = board(bolt.name);
    g.act(0).cast(bolt.name, { targets: [{ name: lizard.name, seat: 1 }], pay: true });
    g.passAll();
    g.expect.damage({ name: lizard.name, seat: 1 }, 3);
  });
});
