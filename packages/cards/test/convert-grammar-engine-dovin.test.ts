// Dovin, Grand Arbiter (deck support issue 178; CR 603.7, 603.2c, 510.3a, 514.2, 606.4): the REAL Oracle text of the golden corpus goes through the grammar with no override and is played in an
// engine scenario with 3 and 4 seats: the +1 makes a delayed ability that puts a loyalty counter on him for each creature that deals combat damage to a player this turn.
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

const DOVIN = real('Dovin, Grand Arbiter');
const LIBRARY = Array.from({ length: 14 }, () => 'Island');

function table(seats: 3 | 4) {
  let b = scenario({ seats }).define(DOVIN);
  for (let seat = 0; seat < seats; seat += 1) {
    b = b.seat(seat).library(...LIBRARY);
    if (seat === 0) {
      b = b
        .battlefield(DOVIN.name)
        .battlefield('Grizzly Bears', { label: 'bears' })
        .battlefield('Giant Spider', { label: 'spider' });
    }
  }
  return b.at('precombatMain', { active: 0 }).build();
}

describe('Dovin, Grand Arbiter', () => {
  test('is valid', () => expect(validateCard(DOVIN)).toEqual([]));

  test('+1: a loyalty counter for each creature that deals combat damage to a player (3 seats)', () => {
    const g = table(3);
    g.act(0).activate(DOVIN.name, { ability: 0 });
    g.passAll();
    g.expect.counters(DOVIN.name, { loyalty: 4 });
    g.advanceTo('declareAttackers');
    g.act(0).attack(['bears', 'spider'], { player: 1 });
    g.advanceTo('combatDamage');
    g.passAll();
    g.expect.counters(DOVIN.name, { loyalty: 6 });
    g.expect.invariants();
  });

  test('-1: a Thopter and 1 life (4 seats)', () => {
    const g = table(4);
    g.act(0).activate(DOVIN.name, { ability: 1 });
    g.passAll();
    g.expect.zone('Thopter', 'battlefield', { seat: 0, count: 1 });
    g.expect.life(0, 41);
    g.expect.counters(DOVIN.name, { loyalty: 2 });
  });
});
