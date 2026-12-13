// Deathleaper, Terror Weapon: the REAL card of the golden corpus, read through the grammar only and played through applyAction. "Creatures you control that entered this turn have
// double strike." is a static ability whose group is read from the turn log (CR 400.7, 611.3a, 702.4): a creature that came in this turn has it, one that was there before does not,
// and the next turn it is gone. Stand-ins are the engine's real fixtures.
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

const DEATHLEAPER = real('Deathleaper, Terror Weapon');
const BEARS = 'Grizzly Bears'; // {1}{G}

describe('Deathleaper, Terror Weapon', () => {
  test('reads the group from the turn log: the static ability asks for permanents that entered this turn', () => {
    expect(JSON.stringify(DEATHLEAPER.faces[0]?.abilities?.[2])).toContain(
      '"enteredThisTurn":true',
    );
  });

  test('a creature that entered this turn has double strike, one that was already there does not', () => {
    const g = scenario()
      .define(DEATHLEAPER)
      .seat(0)
      .hand(BEARS)
      .battlefield(DEATHLEAPER.name, 'Forest', 'Forest')
      .seat(1)
      .battlefield('Llanowar Elves')
      .build();
    g.act(0).cast(BEARS, { pay: true });
    g.passAll();
    g.expect.stack([]);
    g.expect.derived(BEARS, { keywords: ['doubleStrike'] });
    g.expect.derived('Llanowar Elves', { keywords: [] });
    // Deathleaper was already on the battlefield (a scenario puts it there before the turn), so it does not have the keyword itself.
    g.expect.derived(DEATHLEAPER.name, { keywords: ['flash', 'haste'] });
  });

  test('the group ends with the turn: the next turn the creature has no double strike', () => {
    const g = scenario()
      .define(DEATHLEAPER)
      .seat(0)
      .hand(BEARS)
      .battlefield(DEATHLEAPER.name, 'Forest', 'Forest')
      .library('Forest', 'Forest', 'Forest')
      .seat(1)
      .library('Forest', 'Forest', 'Forest')
      .build();
    g.act(0).cast(BEARS, { pay: true });
    g.passAll();
    g.expect.derived(BEARS, { keywords: ['doubleStrike'] });
    g.advanceTo('precombatMain', { turn: 'next' });
    g.expect.derived(BEARS, { keywords: [] });
  });
});
