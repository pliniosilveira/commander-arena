// Hail, Caesar! deck (issue 122), the miscellaneous group: the REAL Oracle text of Gary Clone, Legate Lanius, Rose, Charisma Bobblehead, White Glove Gourmand, Wild Wasteland,
// Survivor's Med Kit, Caesar, Legion's Emperor and Desdemona, Freedom's Edge (the corpus's golden.jsonl, taken from the issue) goes through the grammar as a card with no override,
// is defined in an engine scenario and played through applyAction.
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

describe('Gary Clone: "each creature you control named ~ gets +1/+0 until end of turn" (CR 201.2, 611.2c)', () => {
  const gary = real('Gary Clone');

  test('the card is valid', () => {
    expect(validateCard(gary)).toEqual([]);
  });

  test('when it attacks, every creature you control with its name gets +1/+0 and other creatures do not', () => {
    const g = scenario()
      .define(gary)
      .seat(0)
      .battlefield(gary.name)
      .battlefield(gary.name)
      .battlefield('Grizzly Bears')
      .seat(1)
      .battlefield('Forest')
      .at('precombatMain')
      .build();
    g.advanceTo('declareAttackers');
    g.act(0).attack([`${gary.name}[0]`]);
    g.passAll();
    g.expect.pt(`${gary.name}[0]`, 2, 3);
    g.expect.pt(`${gary.name}[1]`, 2, 3);
    g.expect.pt('Grizzly Bears', 2, 2);
    g.expect.invariants();
  });
});
