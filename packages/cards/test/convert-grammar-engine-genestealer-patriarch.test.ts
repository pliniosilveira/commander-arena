// Genestealer Patriarch: the REAL card of the golden corpus, read through the grammar only and played through applyAction. "Whenever a creature with an infection counter on it dies,
// you create a token that's a copy of that creature, except it's a Tyranid in addition to its other types." (CR 603.10a, 707.2, 111.4, 707.9b). The copy is made of the creature as it last
// existed on the battlefield (rulings): the copiable values only, no counters. Built for several seats: the creature may belong to any player, the token is the Patriarch's controller's.
import { readFileSync } from 'node:fs';
import type { CardDefinition } from '@commander-arena/engine';
import { scenario } from '@commander-arena/engine/testing';
import { describe, expect, test } from 'vitest';
import { fromGoldenCard, type GoldenCard, importCard, parseGolden } from '../src/index';
import { NO_OVERRIDES } from './convert-grammar-helpers';

const cards: readonly GoldenCard[] = parseGolden(
  readFileSync(new URL('./fixtures/corpus/golden.jsonl', import.meta.url), 'utf8'),
);

function real(name: string): CardDefinition {
  const card = cards.find((c) => c.name === name);
  if (card === undefined) throw new Error(`${name} is not in the golden corpus`);
  const imported = importCard(fromGoldenCard(card), undefined, NO_OVERRIDES);
  expect(imported.support.status, name).toBe('supported');
  expect(imported.support.unparsed, name).toEqual([]);
  return imported.definition;
}

const PATRIARCH = real('Genestealer Patriarch');
const BEARS = 'Grizzly Bears';
const BOLT = 'Lightning Bolt'; // {R}

function game(infected: boolean) {
  return scenario({ seats: 3 })
    .define(PATRIARCH)
    .seat(0)
    .battlefield(PATRIARCH.name, 'Mountain')
    .hand(BOLT)
    .seat(2)
    .battlefield(BEARS, infected ? { counters: { infection: 1 } } : {})
    .at('precombatMain', { active: 0 })
    .build();
}

describe('Genestealer Patriarch', () => {
  test('a creature with an infection counter dies: its token copy, a Tyranid too, for the Patriarch’s controller', () => {
    const g = game(true);
    g.act(0).cast(BOLT, { targets: [BEARS], pay: true });
    g.passAll();
    g.expect.zone(BEARS, 'graveyard');
    const copies = g.state.battlefield
      .map((id) => g.state.objects[id])
      .filter((o) => o?.token?.characteristics.name === BEARS);
    expect(copies).toHaveLength(1);
    expect(copies[0]?.controller).toBe(0);
    expect(copies[0]?.token?.characteristics.subtypes).toEqual(['Bear', 'Tyranid']);
    // The token has no counters: it copies the printed creature, not what happened to it (ruling).
    expect(Object.values(copies[0]?.counters ?? {}).every((n) => n === 0)).toBe(true);
  });

  test('a creature with no infection counter dies: nothing is copied', () => {
    const g = game(false);
    g.act(0).cast(BOLT, { targets: [BEARS], pay: true });
    g.passAll();
    g.expect.zone(BEARS, 'graveyard');
    expect(g.state.battlefield.filter((id) => g.state.objects[id]?.token != null)).toHaveLength(0);
  });
});
