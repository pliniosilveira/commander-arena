// Veloci-Ramp-Tor deck (issue 137), group B: "Whenever another creature you control enters, ~ deals 2 damage to it. If a Dinosaur is dealt damage this way, ~ gets +2/+0 until end of turn."
// (CR 120.2, 120.3, 603.2, 608.2c, 615.6). The wording is that of Marauding Raptor; every card name starts with "SYNTHETIC". The table has three seats: a creature of another player that
// enters does not start the ability ("you control").
import { scenario } from '@commander-arena/engine/testing';
import { describe, test } from 'vitest';
import { parsed } from './convert-grammar-helpers';

const FILLER = ['Island', 'Forest', 'Plains', 'Swamp'] as const;

const raptor = parsed(
  'SYNTHETIC Parsed Raptor',
  'Creature — Dinosaur',
  'Whenever another creature you control enters, ~ deals 2 damage to it. If a Dinosaur is dealt damage this way, ~ gets +2/+0 until end of turn.',
  { manaCost: '{R}', power: '2', toughness: '2', colors: ['R'] },
);
const big = parsed('SYNTHETIC Parsed Big Lizard', 'Creature — Dinosaur', 'Vigilance', {
  manaCost: '{G}',
  power: '3',
  toughness: '3',
  colors: ['G'],
});
const small = parsed('SYNTHETIC Parsed Small Lizard', 'Creature — Dinosaur', 'Vigilance', {
  manaCost: '{G}',
  power: '1',
  toughness: '1',
  colors: ['G'],
});
const bear = parsed('SYNTHETIC Parsed Bear', 'Creature — Bear', 'Vigilance', {
  manaCost: '{G}',
  power: '3',
  toughness: '3',
  colors: ['G'],
});
const warded = parsed(
  'SYNTHETIC Parsed Warded Lizard',
  'Creature — Dinosaur',
  'Protection from red',
  {
    manaCost: '{G}',
    power: '3',
    toughness: '3',
    colors: ['G'],
  },
);

const board = (hand: string) =>
  scenario({ seats: 3 })
    .define(raptor)
    .define(big)
    .define(small)
    .define(bear)
    .define(warded)
    .seat(0)
    .library(...FILLER)
    .hand(hand)
    .battlefield(raptor.name)
    .battlefield('Forest')
    .seat(1)
    .library(...FILLER)
    .seat(2)
    .library(...FILLER)
    .at('precombatMain', { active: 0 })
    .build();

describe('"~ deals 2 damage to it. If a Dinosaur is dealt damage this way, ~ gets +2/+0 until end of turn."', () => {
  test('a Dinosaur that enters is dealt 2 damage and the Raptor gets +2/+0', () => {
    const g = board(big.name);
    g.act(0).cast(big.name, { pay: true });
    g.passAll();
    g.expect.damage(big.name, 2);
    g.expect.pt(raptor.name, 4, 2);
    g.expect.invariants();
  });

  test('a creature that is not a Dinosaur is dealt the damage and nothing is pumped', () => {
    const g = board(bear.name);
    g.act(0).cast(bear.name, { pay: true });
    g.passAll();
    g.expect.damage(bear.name, 2);
    g.expect.pt(raptor.name, 2, 2);
  });

  test('a Dinosaur that dies of the damage still counts: it was dealt damage this way (CR 608.2h)', () => {
    const g = board(small.name);
    g.act(0).cast(small.name, { pay: true });
    g.passAll();
    g.expect.zone(small.name, 'graveyard', { seat: 0 });
    g.expect.pt(raptor.name, 4, 2);
  });

  test('damage that is prevented is not dealt: no pump (CR 615.6)', () => {
    const g = board(warded.name);
    g.act(0).cast(warded.name, { pay: true });
    g.passAll();
    g.expect.damage(warded.name, 0);
    g.expect.pt(raptor.name, 2, 2);
  });
});
