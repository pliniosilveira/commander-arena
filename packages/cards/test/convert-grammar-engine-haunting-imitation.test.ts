// Haunting Imitation (deck support issue 178; CR 701.20a, 608.2c, 608.2n, 707.9): the REAL Oracle text of the golden corpus goes through the grammar with no override and is played in an
// engine scenario with 3 and 4 seats. The other cards are the engine's own.
import { readFileSync } from 'node:fs';
import { type CardDefinition, validateCard } from '@commander-arena/engine';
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
  return imported.definition;
}

const IMITATION = real('Haunting Imitation');

function table(seats: 3 | 4, tops: readonly (string | undefined)[]) {
  let b = scenario({ seats }).define(IMITATION);
  for (let seat = 0; seat < seats; seat += 1) {
    const top = tops[seat];
    b = b.seat(seat).library(...(top === undefined ? [] : [top]), ...Array(10).fill('Plains'));
    if (seat === 0) b = b.hand(IMITATION.name).battlefield('Island', { count: 4 });
  }
  return b.at('precombatMain', { active: 0 }).build();
}

describe('Haunting Imitation', () => {
  test('is valid', () => expect(validateCard(IMITATION)).toEqual([]));

  test('makes a 1/1 flying Spirit copy of each creature card revealed (3 seats)', () => {
    const g = table(3, ['Grizzly Bears', 'Giant Spider', 'Sol Ring']);
    g.act(0).cast(IMITATION.name, { pay: true });
    g.passAll();
    const bears = g.find({ name: 'Grizzly Bears', zone: 'battlefield', seat: 0 });
    expect(bears).toHaveLength(1);
    expect(g.find({ name: 'Giant Spider', zone: 'battlefield', seat: 0 })).toHaveLength(1);
    const token = { name: 'Grizzly Bears', zone: 'battlefield', seat: 0 } as const;
    g.expect.pt(token, 1, 1);
    g.expect.derived(token, { subtypes: ['Bear', 'Spirit'], keywords: ['flying'] });
    g.expect.zone(IMITATION.name, 'graveyard', { seat: 0 });
    g.expect.invariants();
  });

  test("with no creature card revealed it returns to its owner's hand (4 seats)", () => {
    const g = table(4, ['Sol Ring', undefined, 'Plains', 'Sol Ring']);
    g.act(0).cast(IMITATION.name, { pay: true });
    g.passAll();
    g.expect.zone(IMITATION.name, 'hand', { seat: 0 });
    g.expect.invariants();
  });

  test('one creature card of an opponent keeps it in the graveyard (4 seats)', () => {
    const g = table(4, ['Plains', 'Plains', 'Giant Spider', 'Plains']);
    g.act(0).cast(IMITATION.name, { pay: true });
    g.passAll();
    g.expect.zone(IMITATION.name, 'graveyard', { seat: 0 });
    expect(g.find({ name: 'Giant Spider', zone: 'battlefield', seat: 0 })).toHaveLength(1);
  });
});
