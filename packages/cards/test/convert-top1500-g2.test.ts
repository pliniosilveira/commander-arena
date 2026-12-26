// Top 1,500 cards, group 2: the REAL Oracle texts (golden.jsonl) through the grammar with no override, played through applyAction.
import { readFileSync } from 'node:fs';
import type { CardDefinition } from '@commander-arena/engine';
import { validateCard } from '@commander-arena/engine';
import { scenario } from '@commander-arena/engine/testing';
import { describe, expect, test } from 'vitest';
import { fromGoldenCard, importCard, parseGolden } from '../src/index';
import { NO_OVERRIDES } from './convert-grammar-helpers';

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

describe('Razorkin Needlehead', () => {
  test('has first strike only during its controller’s turn, and pings a drawing opponent', () => {
    const card = real('Razorkin Needlehead');
    for (const active of [0, 1, 2] as const) {
      const g = scenario({ seats: 3 })
        .define(card)
        .seat(0)
        .battlefield(card.name)
        .seat(1)
        .library('Plains', 'Plains')
        .seat(2)
        .library('Plains', 'Plains')
        .at('precombatMain', { active, turn: 4 })
        .build();
      g.expect.derived(card.name, { keywords: active === 0 ? ['firstStrike'] : [] });
    }
    const g = scenario({ seats: 3 })
      .define(card)
      .seat(0)
      .battlefield(card.name)
      .seat(1)
      .library('Plains', 'Plains')
      .at('upkeep', { active: 1, turn: 4 })
      .build();
    g.advanceTo('precombatMain');
    g.expect.life(1, 39);
    g.expect.life(2, 40);
  });
});

describe('City of Traitors', () => {
  const card = real('City of Traitors');
  const game = () =>
    scenario({ seats: 3 })
      .define(card)
      .seat(0)
      .hand(card.name, 'Plains')
      .library('Plains', 'Plains')
      .seat(1)
      .library('Plains', 'Plains')
      .seat(2)
      .library('Plains', 'Plains')
      .at('precombatMain', { active: 0, turn: 3 })
      .build();

  test('playing it does not sacrifice it; playing another land does', () => {
    const g = game();
    g.act(0).playLand(card.name);
    g.passAll();
    g.expect.zone(card.name, 'battlefield');
  });

  test('playing another land sacrifices it', () => {
    const g = scenario({ seats: 3 })
      .define(card)
      .seat(0)
      .battlefield(card.name)
      .hand('Plains')
      .at('precombatMain', { active: 0, turn: 3 })
      .build();
    g.act(0).playLand('Plains');
    g.passAll();
    g.expect.zone(card.name, 'graveyard');
  });

  test('another player’s land does not', () => {
    const g = scenario({ seats: 3 })
      .define(card)
      .seat(0)
      .battlefield(card.name)
      .seat(1)
      .library('Plains')
      .hand('Plains')
      .at('precombatMain', { active: 1, turn: 3 })
      .build();
    g.act(1).playLand('Plains');
    g.passAll();
    g.expect.zone(card.name, 'battlefield');
  });
});
