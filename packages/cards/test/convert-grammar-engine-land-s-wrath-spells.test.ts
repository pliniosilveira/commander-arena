// Treacherous Terrain ("~ deals damage to each opponent equal to the number of lands that player controls") and Struggle // Survive ("Each player shuffles their graveyard into their
// library", the aftermath half). The REAL Oracle text from the golden corpus, run through `applyAction` with the scenario DSL, with three seats. Pins: CR 120.3 and 109.4 (each
// opponent is hurt for the lands they control), CR 101.4 (APNAP order), CR 701.24 (shuffle), CR 404.1 (graveyard), CR 702.127a (aftermath).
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

const TERRAIN = real('Treacherous Terrain');
const STRUGGLE = real('Struggle // Survive');
const FILLER = Array.from({ length: 12 }, () => 'Plains');

describe('Treacherous Terrain', () => {
  test('each opponent is dealt damage equal to the lands they control, and not their own lands', () => {
    const b = scenario({ seats: 3 }).define(TERRAIN);
    b.seat(0)
      .hand(TERRAIN.name)
      .battlefield(...Array.from({ length: 7 }, () => 'Mountain'), 'Forest')
      .library(...FILLER);
    b.seat(1)
      .battlefield('Plains', 'Plains', 'Plains')
      .library(...FILLER);
    b.seat(2)
      .battlefield('Island')
      .library(...FILLER);
    const g = b.at('precombatMain', { active: 0, turn: 1 }).build();
    g.act(0).cast(TERRAIN.name, { pay: true });
    g.passAll();
    g.expect.life(0, 40);
    g.expect.life(1, 37);
    g.expect.life(2, 39);
    g.expect.invariants();
  });

  test('a creature or an artifact is not a land, and a count of your own lands is another sentence', () => {
    expect(
      dropped(
        '~ deals damage to each opponent equal to the number of lands you control.',
        'sorcery',
      ),
    ).toBeDefined();
    expect(
      dropped(
        '~ deals damage to each opponent equal to the number of nonland permanents that player controls.',
        'sorcery',
      ),
    ).toBeDefined();
  });
});

describe('Struggle // Survive', () => {
  test('is supported and valid', () => {
    expect(STRUGGLE.name).toBe('Struggle // Survive');
  });

  test('Survive: every player puts their graveyard into their library and shuffles it', () => {
    const b = scenario({ seats: 3 }).define(STRUGGLE);
    b.seat(0)
      .graveyard(STRUGGLE.name, 'Plains', 'Plains')
      .battlefield('Forest', 'Forest', 'Forest')
      .library(...FILLER);
    b.seat(1)
      .graveyard('Plains', 'Plains', 'Plains')
      .library(...FILLER);
    b.seat(2)
      .graveyard('Mountain')
      .library(...FILLER);
    const g = b.at('precombatMain', { active: 0, turn: 1 }).build();
    g.act(0).cast(STRUGGLE.name, { face: 1, pay: true });
    g.passAll();
    g.expect.librarySize(0, 14);
    g.expect.librarySize(1, 15);
    g.expect.librarySize(2, 13);
    g.expect.invariants();
  });
});
