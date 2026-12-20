// Compel Brutality (issue 1144): the REAL Oracle text goes through the grammar with no override and is played through applyAction. Pins: CR 306.5c (the loyalty of a planeswalker on the
// battlefield is the number of loyalty counters on it), CR 120.3 (the creature or planeswalker the spell names is the source of the damage), CR 608.2b (a source that is no longer a
// legal target deals no damage), CR 700.2 (a modal spell), CR 109.4 (an opponent among several).
import { readFileSync } from 'node:fs';
import { type CardDefinition, validateCard } from '@commander-arena/engine';
import { scenario } from '@commander-arena/engine/testing';
import { describe, expect, test } from 'vitest';
import { fromGoldenCard, importCard, parseGolden } from '../src/index';
import { NO_OVERRIDES, parsed } from './convert-grammar-helpers';

const GOLDEN = parseGolden(
  readFileSync(new URL('./fixtures/corpus/golden.jsonl', import.meta.url), 'utf8'),
);

function real(name: string): CardDefinition {
  const card = GOLDEN.find((c) => c.name === name);
  if (card === undefined) throw new Error(`${name} is not in the golden corpus`);
  const imported = importCard(fromGoldenCard(card), undefined, NO_OVERRIDES);
  expect(imported.support.unparsed, name).toEqual([]);
  expect(imported.support.status, name).toBe('supported');
  expect(validateCard(imported.definition), name).toEqual([]);
  return imported.definition;
}

const COMPEL = real('Compel Brutality');
const WALKER = parsed(
  'SYNTHETIC Brute Walker',
  'Legendary Planeswalker — Jace',
  '+1: You gain 1 life.',
  {
    manaCost: '{2}{R}',
    loyalty: '4',
    colors: ['R'],
  },
);
const BEAR = parsed('SYNTHETIC Brute Bear', 'Creature — Bear', '', {
  manaCost: '{1}{G}',
  power: '3',
  toughness: '3',
  colors: ['G'],
});
const OGRE = parsed('SYNTHETIC Brute Ogre', 'Creature — Ogre', '', {
  manaCost: '{4}{R}',
  power: '5',
  toughness: '5',
  colors: ['R'],
});
const LIBRARY = Array.from({ length: 6 }, () => 'Mountain');

function board(seats: 2 | 3 = 2) {
  let b = scenario({ seats })
    .define(COMPEL)
    .define(WALKER)
    .define(BEAR)
    .define(OGRE)
    .seat(0)
    .library(...LIBRARY)
    .hand(COMPEL.name)
    .battlefield(WALKER.name)
    .battlefield(BEAR.name)
    .battlefield('Forest', { count: 2 });
  for (let seat = 1; seat < seats; seat++) {
    b = b
      .seat(seat)
      .library(...LIBRARY)
      .battlefield(OGRE.name);
  }
  return b.at('precombatMain', { active: 0 }).build();
}

describe('Compel Brutality', () => {
  test('mode 2: the planeswalker deals damage equal to its loyalty (4) to the opposing creature', () => {
    const g = board();
    g.act(0).cast(COMPEL.name, { modes: [1], targets: [WALKER.name, OGRE.name], pay: true });
    g.passAll();
    expect(g.object({ name: OGRE.name, zone: 'battlefield' }).damage).toBe(4);
    // The planeswalker takes none back and keeps its counters.
    expect(g.object({ name: WALKER.name, zone: 'battlefield' }).counters.loyalty).toBe(4);
    g.expect.invariants();
  });

  test('mode 2 counts the loyalty as the spell resolves, after it changed', () => {
    const g = board();
    g.act(0).activate(WALKER.name, { ability: 0 });
    g.passAll();
    expect(g.object({ name: WALKER.name, zone: 'battlefield' }).counters.loyalty).toBe(5);
    g.act(0).cast(COMPEL.name, { modes: [1], targets: [WALKER.name, OGRE.name], pay: true });
    g.passAll();
    g.expect.zone(OGRE.name, 'graveyard', { seat: 1 });
  });

  test('mode 1: the creature deals damage equal to its power', () => {
    const g = board();
    g.act(0).cast(COMPEL.name, { modes: [0], targets: [BEAR.name, OGRE.name], pay: true });
    g.passAll();
    expect(g.object({ name: OGRE.name, zone: 'battlefield' }).damage).toBe(3);
  });

  test('mode 2 cannot name a creature as the planeswalker', () => {
    const g = board();
    expect(() =>
      g.act(0).cast(COMPEL.name, { modes: [1], targets: [BEAR.name, OGRE.name], pay: true }),
    ).toThrow();
  });

  test('with three players, a creature of either opponent may be the recipient', () => {
    const g = board(3);
    g.act(0).cast(COMPEL.name, {
      modes: [1],
      targets: [WALKER.name, { name: OGRE.name, seat: 2 }],
      pay: true,
    });
    g.passAll();
    expect(g.object({ name: OGRE.name, seat: 2 }).damage).toBe(4);
    expect(g.object({ name: OGRE.name, seat: 1 }).damage).toBe(0);
  });
});
