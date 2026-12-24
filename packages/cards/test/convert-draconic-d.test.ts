// Crosis, the Purger, Fortunate Few and Scion of the Ur-Dragon (issue 215, group D). The REAL Oracle texts (the golden corpus's golden.jsonl) go through the grammar with no override;
// their engine nodes are played in the engine tests scenario-xx-reveal-discard-color, scenario-xx-choose-spare-destroy-rest and scenario-xx-search-graveyard-copy, and Fortunate Few
// is also played here. Pins: CR 608.2d (choices as the spell resolves), CR 701.8 (destroy).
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

const CROSIS = real('Crosis, the Purger');
const FEW = real('Fortunate Few');
const SCION = real('Scion of the Ur-Dragon');

describe('Draconic Domination, group D', () => {
  test('the three cards are valid', () => {
    for (const card of [CROSIS, FEW, SCION]) expect(validateCard(card)).toEqual([]);
  });

  test('Crosis chooses a color, reveals the hand and discards the cards of that color', () => {
    const json = JSON.stringify(CROSIS);
    expect(json).toContain('"kind":"chooseColor"');
    expect(json).toContain('"revealsHand":true');
    expect(json).toContain('"cards":{"chosenColor":true}');
  });

  test('Scion searches into the graveyard and copies the card until end of turn', () => {
    const json = JSON.stringify(SCION);
    expect(json).toContain('"inZone":"graveyard"');
    expect(json).toContain('"duration":"untilEndOfTurn"');
  });

  test('Fortunate Few spares the chosen permanents and destroys the rest', () => {
    const g = scenario({ seats: 2 })
      .define(FEW)
      .seat(0)
      .library('Plains', 'Plains')
      .hand(FEW.name)
      .battlefield('Plains', 'Plains', 'Plains', 'Plains', 'Plains', 'Grizzly Bears')
      .seat(1)
      .library('Plains', 'Plains')
      .battlefield('Raging Goblin', 'Grizzly Bears')
      .at('precombatMain', { active: 0 })
      .build();
    g.act(0).cast(FEW.name, { pay: true });
    g.passAll();
    g.act(0).choosePermanents({ name: 'Raging Goblin', seat: 1 });
    g.act(1).choosePermanents({ name: 'Grizzly Bears', seat: 0 });
    g.expect.zone('Grizzly Bears', 'battlefield', { seat: 0 });
    g.expect.zone('Grizzly Bears', 'graveyard', { seat: 1 });
    g.expect.zone('Raging Goblin', 'battlefield', { seat: 1 });
  });
});
