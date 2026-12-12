// Sudden Salvation (deck support issue 178; CR 115.1, 700.4, 110.2, 109.4, 102.2, 608.2c): the REAL Oracle text of the golden corpus goes through the grammar with no override and is
// played in an engine scenario with 3 and 4 seats. The other cards are SYNTHETIC.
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
  return imported.definition;
}

const SALVATION = real('Sudden Salvation');
const SWEEP = parsed('SYNTHETIC Parsed Artifact Sweep', 'Sorcery', 'Destroy all artifacts.', {
  manaCost: '{1}',
  colors: ['W'],
});
const LIBRARY = Array.from({ length: 12 }, () => 'Plains');

function table(seats: 3 | 4) {
  let b = scenario({ seats }).define(SALVATION).define(SWEEP);
  for (let seat = 0; seat < seats; seat += 1) {
    b = b.seat(seat).library(...LIBRARY);
    if (seat === 0) {
      b = b.hand(SWEEP.name, SALVATION.name).battlefield('Plains', { count: 5 });
      b = b.battlefield('Sol Ring');
    }
    if (seat === 1) b = b.battlefield('Sol Ring');
    if (seat === 2) b = b.battlefield('Sol Ring');
  }
  return b.at('precombatMain', { active: 0 }).build();
}

describe('Sudden Salvation', () => {
  test('is valid', () => expect(validateCard(SALVATION)).toEqual([]));

  test('returns the cards tapped under their owners and draws once per opponent who controls one (3 seats)', () => {
    const g = table(3);
    g.act(0).cast(SWEEP.name, { pay: true });
    g.passAll();
    g.expect.zone('Sol Ring', 'graveyard', { seat: 1 });
    g.act(0).cast(SALVATION.name, {
      pay: true,
      targets: [
        { name: 'Sol Ring', zone: 'graveyard', seat: 0 },
        { name: 'Sol Ring', zone: 'graveyard', seat: 1 },
        { name: 'Sol Ring', zone: 'graveyard', seat: 2 },
      ],
    });
    g.passAll();
    g.expect.zone('Sol Ring', 'battlefield', { seat: 0 });
    g.expect.zone('Sol Ring', 'battlefield', { seat: 1 });
    g.expect.zone('Sol Ring', 'battlefield', { seat: 2 });
    g.expect.tapped({ name: 'Sol Ring', seat: 1, zone: 'battlefield' }, true);
    // Two opponents control one of them: two cards (the hand held the spells only).
    g.expect.handSize(0, 2);
    g.expect.invariants();
  });

  test('your own cards alone draw nothing; one opponent draws one card (4 seats)', () => {
    const own = table(4);
    own.act(0).cast(SWEEP.name, { pay: true });
    own.passAll();
    own.act(0).cast(SALVATION.name, {
      pay: true,
      targets: [{ name: 'Sol Ring', zone: 'graveyard', seat: 0 }],
    });
    own.passAll();
    own.expect.handSize(0, 0);

    const g = table(4);
    g.act(0).cast(SWEEP.name, { pay: true });
    g.passAll();
    g.act(0).cast(SALVATION.name, {
      pay: true,
      targets: [{ name: 'Sol Ring', zone: 'graveyard', seat: 2 }],
    });
    g.passAll();
    g.expect.zone('Sol Ring', 'battlefield', { seat: 2 });
    g.expect.handSize(0, 1);
  });
});
