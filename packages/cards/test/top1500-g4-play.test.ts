// Top 1,500 cards, group 4: the REAL Oracle texts (golden.jsonl) through the grammar with no override, played through applyAction.
// Pins: CR 608.2c (instructions in order, what "that many" counts), 101.4 (APNAP), 701.9a (discard), 121.1 (draw).
import { readFileSync } from 'node:fs';
import type { CardDefinition } from '@commander-arena/engine';
import { validateCard } from '@commander-arena/engine';
import { type ScenarioGame, scenario } from '@commander-arena/engine/testing';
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

const LIBRARY = Array.from({ length: 12 }, () => 'Plains');
const size = (g: ScenarioGame, seat: number, zone: 'hand' | 'graveyard' | 'library'): number =>
  g.state.seats[seat]?.[zone].length ?? -1;

/** Passes priority until the stack is empty or a decision that is not priority is pending. */
function settle(g: ScenarioGame): void {
  for (let i = 0; i < 60; i += 1) {
    const d = g.state.pending;
    if (d?.kind === 'priority' && g.state.stack.length > 0) g.passAll();
    else return;
  }
}

describe('Dark Deal', () => {
  test('each player draws one fewer than they discarded, never fewer than none', () => {
    const card = real('Dark Deal');
    const g = scenario({ seats: 4 })
      .define(card)
      .seat(0)
      .hand(card.name, 'Forest', 'Forest', 'Forest')
      .battlefield('Swamp', 'Swamp', 'Swamp')
      .library(...LIBRARY)
      .seat(1)
      .hand('Forest', 'Forest', 'Forest', 'Forest', 'Forest')
      .library(...LIBRARY)
      .seat(2)
      .hand('Forest')
      .library(...LIBRARY)
      .seat(3)
      .library(...LIBRARY)
      .at('precombatMain', { active: 0, turn: 3 })
      .build();
    g.act(0).cast(card.name).pay();
    settle(g);
    expect([0, 1, 2, 3].map((s) => size(g, s, 'hand'))).toEqual([2, 4, 0, 0]);
    expect([1, 2, 3].map((s) => size(g, s, 'graveyard'))).toEqual([5, 1, 0]);
  });
});

describe('Peer into the Abyss', () => {
  test('rounds the cards drawn and the life lost up', () => {
    const card = real('Peer into the Abyss');
    const g = scenario({ seats: 3 })
      .define(card)
      .seat(0)
      .hand(card.name)
      .battlefield('Swamp', 'Swamp', 'Swamp', 'Swamp', 'Swamp', 'Swamp', 'Swamp')
      .library(...LIBRARY)
      .seat(2)
      .life(7)
      .library('Plains', 'Plains', 'Plains', 'Plains', 'Plains')
      .at('precombatMain', { active: 0, turn: 3 })
      .build();
    g.act(0)
      .cast(card.name, { targets: [{ player: 2 }] })
      .pay();
    settle(g);
    expect(size(g, 2, 'hand')).toBe(3);
    expect(size(g, 2, 'library')).toBe(2);
    g.expect.life(2, 3);
    g.expect.life(0, 40);
  });
});
