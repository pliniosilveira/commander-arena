// Painful Quandary: the REAL Oracle text of the golden corpus ("Whenever an opponent casts a spell, that player loses 5 life unless they discard a card.") goes through the grammar with
// no override and is played through applyAction. Pins: CR 118.12a (a payment that stops an instruction: the payer chooses first), CR 701.9 (Discard), CR 118.3 (a cost that cannot be paid
// is not paid, nobody is asked), CR 603.2 (a trigger of every opponent's spell), CR 101.4 (more than one opponent: only the caster answers).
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
  expect(validateCard(imported.definition), name).toEqual([]);
  return imported.definition;
}

const BOLT = 'Lightning Bolt';
const quandary = real('Painful Quandary');

/** Seat 1 casts a Bolt at seat 0, who controls the Quandary; seat 1 holds `hand` besides. */
function cast(hand: readonly string[], seats: 2 | 3 = 2) {
  const b = scenario({ seats })
    .define(quandary)
    .seat(0)
    .life(20)
    .battlefield(quandary.name)
    .library('Plains', 'Plains')
    .seat(1)
    .life(20)
    .hand(BOLT, ...hand)
    .battlefield('Mountain')
    .library('Plains', 'Plains');
  const g = (seats === 3 ? b.seat(2).life(20).library('Plains', 'Plains') : b)
    .at('precombatMain', { active: 1 })
    .build();
  g.act(1).cast(BOLT, { targets: [{ player: 0 }], pay: true });
  for (let i = 0; i < seats; i++) g.pass();
  return g;
}

describe('Painful Quandary', () => {
  test('the caster discards a card and loses no life (CR 118.12a, 701.9)', () => {
    const g = cast(['Grizzly Bears']);
    g.expect.pending('confirmOptional', 1);
    g.act(1).accept();
    g.expect.zone('Grizzly Bears', 'graveyard', { seat: 1 });
    g.expect.life(1, 20);
    g.expect.invariants();
  });

  test('the caster declines: they lose 5 life and keep the card', () => {
    const g = cast(['Grizzly Bears']);
    g.act(1).decline();
    g.expect.zone('Grizzly Bears', 'hand', { seat: 1 });
    g.expect.life(1, 15);
    g.expect.life(0, 20);
    g.expect.invariants();
  });

  test('with no card in hand nobody is asked and they lose 5 life (CR 118.3)', () => {
    const g = cast([]);
    g.expect.life(1, 15);
    g.expect.invariants();
  });

  test('with three seats only the caster answers and loses the life (CR 101.4)', () => {
    const g = cast(['Grizzly Bears'], 3);
    g.expect.pending('confirmOptional', 1);
    g.act(1).decline();
    g.expect.life(1, 15);
    g.expect.life(2, 20);
    g.expect.invariants();
  });
});
