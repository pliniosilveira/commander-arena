// Graft (CR 702.58a, 702.58b), issue 188 (Quantum Quandrix): the REAL Oracle text of Llanowar Reborn and Plaxcaster Frogling (the corpus's golden.jsonl) goes through the grammar
// as a card with no override, is defined in an engine scenario and is played through applyAction.
import { readFileSync } from 'node:fs';
import { type CardDefinition, validateCard } from '@commander-arena/engine';
import { scenario } from '@commander-arena/engine/testing';
import { describe, expect, test } from 'vitest';
import { fromGoldenCard, importCard, parseGolden } from '../src/index';
import { NO_OVERRIDES } from './convert-grammar-helpers';

const GOLDEN = parseGolden(
  readFileSync(new URL('./fixtures/corpus/golden.jsonl', import.meta.url), 'utf8'),
);

/** The real card of the golden corpus, imported through the grammar only; it must read as supported. */
function real(name: string): CardDefinition {
  const card = GOLDEN.find((c) => c.name === name);
  if (card === undefined) throw new Error(`${name} is not in the golden corpus`);
  const imported = importCard(fromGoldenCard(card), undefined, NO_OVERRIDES);
  expect(imported.support.unparsed, name).toEqual([]);
  expect(imported.support.status, name).toBe('supported');
  return imported.definition;
}

const BEARS = 'Grizzly Bears';
const LIBRARY = Array.from({ length: 8 }, () => 'Island');

describe('Graft on the real cards', () => {
  const reborn = real('Llanowar Reborn');
  const frog = real('Plaxcaster Frogling');

  test('both are valid cards that carry the graft keyword with its number', () => {
    expect(validateCard(reborn)).toEqual([]);
    expect(validateCard(frog)).toEqual([]);
    const graftOf = (c: CardDefinition) =>
      c.faces[0]?.abilities.flatMap((a) =>
        a.kind === 'keyword' && a.keyword.kind === 'graft' ? [a.keyword.count] : [],
      );
    expect(graftOf(reborn)).toEqual([1]);
    expect(graftOf(frog)).toEqual([3]);
  });

  test('Plaxcaster Frogling enters with three counters and moves one onto a creature that enters', () => {
    const g = scenario()
      .define(frog)
      .seat(0)
      .library(...LIBRARY)
      .hand(frog.name, BEARS)
      .battlefield('Forest', 'Forest', 'Island', 'Forest', 'Forest')
      .at('precombatMain', { active: 0 })
      .build();
    g.act(0).cast({ name: frog.name, zone: 'hand', nth: 0 }, { pay: true });
    g.passAll();
    g.expect.counters(frog.name, { '+1/+1': 3 });
    g.act(0).cast({ name: BEARS, zone: 'hand', nth: 0 }, { pay: true });
    g.passAll();
    g.act(0).accept();
    g.passAll();
    g.expect.counters(frog.name, { '+1/+1': 2 });
    g.expect.counters(BEARS, { '+1/+1': 1 });
  });

  test('Llanowar Reborn enters tapped with a counter and moves it onto a creature that enters', () => {
    const g = scenario()
      .define(reborn)
      .seat(0)
      .library(...LIBRARY)
      .hand(reborn.name, BEARS)
      .battlefield('Forest', 'Forest')
      .at('precombatMain', { active: 0 })
      .build();
    g.act(0).playLand({ name: reborn.name, zone: 'hand', nth: 0 });
    g.expect.counters(reborn.name, { '+1/+1': 1 });
    g.expect.tapped(reborn.name, true);
    g.act(0).cast({ name: BEARS, zone: 'hand', nth: 0 }, { pay: true });
    g.passAll();
    g.act(0).accept();
    g.passAll();
    g.expect.counters(reborn.name, {});
    g.expect.counters(BEARS, { '+1/+1': 1 });
  });
});
