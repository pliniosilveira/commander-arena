// Brass Knuckles: "When you cast this spell, copy it. (The copy becomes a token.)", "Equipped creature has double strike as long as two or more Equipment are attached to it." and
// "Equip {1}" (CR 707.10 copying a spell, 707.10f a copy of a permanent spell becomes a token, 301.5 Equipment, 611.3a conditional static abilities, 702.4 double strike). The wording is
// the real one under a SYNTHETIC name. Rulings (Scryfall, 2022-04-29): a copy of a permanent spell enters the battlefield as a token; more double strike does not add strikes.
import { validateCard } from '@commander-arena/engine';
import { scenario } from '@commander-arena/engine/testing';
import { describe, expect, test } from 'vitest';
import { parsed } from './convert-grammar-helpers';

const KNUCKLES = parsed(
  'SYNTHETIC Knuckles',
  'Artifact — Equipment',
  'When you cast this spell, copy it. (The copy becomes a token.)\nEquipped creature has double strike as long as two or more Equipment are attached to it.\nEquip {1}',
  { manaCost: '{4}' },
);
const SWORD = parsed(
  'SYNTHETIC Plain Sword',
  'Artifact — Equipment',
  'Equipped creature gets +1/+0.\nEquip {1}',
  { manaCost: '{1}' },
);
const LIBRARY = ['Forest', 'Forest', 'Forest'] as const;

const board = () =>
  scenario()
    .define(KNUCKLES)
    .define(SWORD)
    .seat(0)
    .life(20)
    .library(...LIBRARY)
    .battlefield(
      'Grizzly Bears',
      SWORD.name,
      'Forest',
      'Forest',
      'Forest',
      'Forest',
      'Forest',
      'Forest',
      'Forest',
      'Forest',
    )
    .hand(KNUCKLES.name)
    .seat(1)
    .life(20)
    .library(...LIBRARY)
    .at('precombatMain', { active: 0 })
    .build();

describe('the parsed card', () => {
  test('is valid', () => {
    expect(validateCard(KNUCKLES)).toEqual([]);
  });
});

describe('Brass Knuckles (CR 301.5, 611.3a, 707.10)', () => {
  test('casting it copies it: the copy becomes a token Equipment (ruling 2022-04-29)', () => {
    const g = board();
    g.act(0).cast(KNUCKLES.name, { pay: true });
    g.passAll();
    g.expect.zone(KNUCKLES.name, 'battlefield', { seat: 0, count: 2 });
    const tokens = g
      .find({ name: KNUCKLES.name, zone: 'battlefield', seat: 0 })
      .filter((o) => o.card === null);
    expect(tokens).toHaveLength(1);
    g.expect.invariants();
  });

  test('one Equipment attached does not give double strike; two do', () => {
    const g = board();
    g.act(0).cast(KNUCKLES.name, { pay: true });
    g.passAll();
    const [first, second] = g.find({ name: KNUCKLES.name, zone: 'battlefield', seat: 0 });
    expect(first).toBeDefined();
    expect(second).toBeDefined();
    if (first === undefined || second === undefined) return;
    g.act(0).activate(first.id, { targets: ['Grizzly Bears'], pay: true });
    g.passAll();
    g.expect.derived('Grizzly Bears', { keywords: [] });
    g.act(0).activate(second.id, { targets: ['Grizzly Bears'], pay: true });
    g.passAll();
    g.expect.derived('Grizzly Bears', { keywords: ['doubleStrike'] });
  });

  test('a different Equipment counts toward the two', () => {
    const g = board();
    g.act(0).cast(KNUCKLES.name, { pay: true });
    g.passAll();
    const [first] = g.find({ name: KNUCKLES.name, zone: 'battlefield', seat: 0 });
    if (first === undefined) throw new Error('no Knuckles');
    g.act(0).activate(first.id, { targets: ['Grizzly Bears'], pay: true });
    g.passAll();
    g.act(0).activate(SWORD.name, { targets: ['Grizzly Bears'], pay: true });
    g.passAll();
    g.expect.derived('Grizzly Bears', { keywords: ['doubleStrike'] });
  });
});
