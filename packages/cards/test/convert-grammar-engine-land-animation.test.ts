// Waker of the Wilds ("{X}{G}{G}: Put X +1/+1 counters on target land you control. That land becomes a 0/0 Elemental creature with haste. It's still a land.") and Obuun, Mul Daya
// Ancestor ("up to one target land you control becomes an X/X Elemental creature with trample and haste until end of turn, where X is ~'s power"). The REAL Oracle text from the golden
// corpus, run through `applyAction` with the scenario DSL. Pins: CR 611.2a (no duration: the effect lasts as long as the permanent is on the battlefield), CR 613.1d, 613.1f and 613.4b
// (the layers), CR 205.1b (it is still a land), CR 115.1 (an optional target, "up to one"), CR 608.2h (X is read as the effect resolves).
import { readFileSync } from 'node:fs';
import { type CardDefinition, validateCard } from '@commander-arena/engine';
import { scenario } from '@commander-arena/engine/testing';
import { describe, expect, test } from 'vitest';
import { fromGoldenCard, type GoldenCard, importCard, parseGolden } from '../src/index';
import { NO_OVERRIDES } from './convert-grammar-helpers';
import { dropped } from './parser-p5-helpers';

const GOLDEN: readonly GoldenCard[] = parseGolden(
  readFileSync(new URL('./fixtures/corpus/golden.jsonl', import.meta.url), 'utf8'),
);

const real = (name: string): CardDefinition => {
  const card = GOLDEN.find((c) => c.name === name);
  if (card === undefined) throw new Error(`${name} is not in the golden corpus`);
  const imported = importCard(fromGoldenCard(card), undefined, NO_OVERRIDES);
  expect(imported.support.unparsed, name).toEqual([]);
  expect(imported.support.status, name).toBe('supported');
  expect(validateCard(imported.definition), name).toEqual([]);
  return imported.definition;
};

const WAKER = real('Waker of the Wilds');
const OBUUN = real('Obuun, Mul Daya Ancestor');
const FILLER = Array.from({ length: 12 }, () => 'Plains');

describe('Waker of the Wilds', () => {
  const build = () =>
    scenario()
      .define(WAKER)
      .seat(0)
      .battlefield(WAKER.name, 'Forest', 'Forest', 'Forest', 'Forest', 'Mountain')
      .library(...FILLER)
      .seat(1)
      .library(...FILLER)
      .at('precombatMain', { active: 0, turn: 1 })
      .build();

  test('X counters go on the land, which becomes a 0/0 Elemental creature with haste and is still a land', () => {
    const g = build();
    g.act(0).activate(WAKER.name, { x: 2, targets: ['Mountain'], pay: true });
    g.passAll();
    g.expect.counters('Mountain', { '+1/+1': 2 });
    g.expect.pt('Mountain', 2, 2);
    g.expect.derived('Mountain', {
      types: ['creature', 'land'],
      subtypes: ['Elemental', 'Mountain'],
      keywords: ['haste'],
    });
    g.expect.invariants();
  });

  test('with X = 0 the land is a 0/0 creature and dies (CR 704.5f)', () => {
    const g = build();
    g.act(0).activate(WAKER.name, { x: 0, targets: ['Mountain'], pay: true });
    g.passAll();
    g.expect.zone('Mountain', 'graveyard', { seat: 0 });
  });

  test('the change has no end: it lasts past the end of the turn (CR 611.2a)', () => {
    const g = build();
    g.act(0).activate(WAKER.name, { x: 1, targets: ['Mountain'], pay: true });
    g.passAll();
    g.advanceTo('precombatMain', { turn: 'next' });
    g.advanceTo('precombatMain', { turn: 'next' });
    g.expect.pt('Mountain', 1, 1);
  });

  test.each([
    "That land becomes a 0/0 Elemental creature with haste until end of turn. It's still a land.",
    'That land becomes a 0/0 Elemental creature with haste.',
  ])('near miss is not read: %s', (text) => {
    expect(
      dropped(`{X}{G}{G}: Put X +1/+1 counters on target land you control. ${text}`, 'creature'),
    ).toBeDefined();
  });
});

describe('Obuun, Mul Daya Ancestor', () => {
  const build = () =>
    scenario()
      .define(OBUUN)
      .seat(0)
      .battlefield(OBUUN.name, 'Forest')
      .library(...FILLER)
      .seat(1)
      .library(...FILLER)
      .at('upkeep', { active: 0, turn: 1 })
      .build();

  test("at the beginning of combat the land becomes an X/X creature, X being Obuun's power", () => {
    const g = build();
    g.advanceTo('beginningOfCombat');
    // The trigger has up to one target: take the land.
    g.act(0).chooseTargets('Forest');
    g.passAll();
    g.expect.derived('Forest', { types: ['creature', 'land'], keywords: ['haste', 'trample'] });
    // Obuun is a 3/3 here (its printed size and no counters); the land is as big as Obuun's power as the trigger resolved (CR 608.2h).
    g.expect.pt('Obuun, Mul Daya Ancestor', 3, 3);
    g.expect.pt('Forest', 3, 3);
  });
});
