// Leonin Arbiter and Phantom Nishoba (issue 216). The REAL Oracle texts (the golden corpus's golden.jsonl) go through the grammar with no override and are played. Pins: CR 116.2d
// (the special action that ignores a static rule), CR 510.2 and 615.5 (one counter for damage dealt at the same time), CR 702.19 (trample).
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
  return imported.definition;
}

const ARBITER = real('Leonin Arbiter');
const NISHOBA = real('Phantom Nishoba');

describe('Leonin Arbiter and Phantom Nishoba', () => {
  test('both cards are valid', () => {
    for (const card of [ARBITER, NISHOBA]) expect(validateCard(card)).toEqual([]);
  });

  test('the lock asks {2} to be ignored', () => {
    expect(JSON.stringify(ARBITER)).toContain(
      '"kind":"cantSearchLibraries","ignore":[{"kind":"mana","symbols":["2"]}]',
    );
  });

  test('Nishoba blocked by two creatures loses one counter and its controller gains life for its damage', () => {
    const g = scenario({ seats: 2 })
      .define(NISHOBA)
      .seat(0)
      .library('Plains', 'Plains')
      .battlefield(NISHOBA.name, { counters: { '+1/+1': 7 } })
      .seat(1)
      .library('Plains', 'Plains')
      .battlefield('Grizzly Bears', 'Grizzly Bears')
      .at('precombatMain', { active: 0, turn: 3 })
      .build();
    g.advanceTo('declareAttackers');
    g.act(0).attack(NISHOBA.name, { player: 1 });
    g.advanceTo('declareBlockers', { block: false });
    g.act(1).declareBlockers([
      { blocker: 'Grizzly Bears[0]', attacker: NISHOBA.name },
      { blocker: 'Grizzly Bears[1]', attacker: NISHOBA.name },
    ]);
    g.advanceTo('combatDamage');
    g.act(0).defaultDamage();
    // A trigger for each recipient of the damage (ROADMAP): the same total, ordered by their controller.
    g.act(0).orderTriggers(0, 1);
    g.passAll();
    g.expect.damage(NISHOBA.name, 0);
    expect(g.object(NISHOBA.name).counters['+1/+1']).toBe(6);
    // Lethal damage to each Bear is 2; the other 3 of its 7 goes to the player (trample).
    g.expect.life(1, 37);
    g.expect.life(0, 47);
    g.expect.invariants();
  });
});
