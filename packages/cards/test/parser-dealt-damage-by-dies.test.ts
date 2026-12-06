// "Whenever a creature dealt damage by this creature this turn dies" (Vampiric Dragon, Markov Enforcer; CR 120.3, 603.10a).
// The two cards are read from their real Oracle text in the golden corpus; the other lines are SYNTHETIC near misses the grammar must not read.

import { readFileSync } from 'node:fs';
import { describe, expect, test } from 'vitest';
import { fromGoldenCard, importCard, parseGolden } from '../src/index';
import { NO_OVERRIDES } from './convert-grammar-helpers';
import { dropped, readAll } from './parser-p5-helpers';

describe('the two cards read as a whole from their real Oracle text', () => {
  const golden = parseGolden(
    readFileSync(new URL('./fixtures/corpus/golden.jsonl', import.meta.url), 'utf8'),
  );
  test.each(['Vampiric Dragon', 'Markov Enforcer'])('%s is supported', (name) => {
    const card = golden.find((c) => c.name === name);
    if (card === undefined) throw new Error(`${name} is not in the golden corpus`);
    const imported = importCard(fromGoldenCard(card), undefined, NO_OVERRIDES);
    expect(imported.support.unparsed).toEqual([]);
    expect(imported.support.status).toBe('supported');
  });
});

describe('"a creature dealt damage by ~ this turn dies" lowers to a dies trigger on the source-damage filter', () => {
  test('the real line of Vampiric Dragon', () => {
    const parsed = readAll(
      'Whenever a creature dealt damage by this creature this turn dies, put a +1/+1 counter on this creature.',
      'creature',
    );
    expect(parsed.abilities).toEqual([
      {
        kind: 'triggered',
        trigger: {
          kind: 'dies',
          what: { types: ['creature'], dealtDamageBySourceThisTurn: true },
        },
        effect: {
          kind: 'addCounters',
          objects: { kind: 'this' },
          counter: '+1/+1',
          count: 1,
        },
      },
    ]);
  });

  test.each([
    'Whenever a creature dealt damage by this creature dies, draw a card.',
    'Whenever another creature dealt damage by this creature this turn dies, draw a card.',
    'Whenever a creature you control dealt damage by this creature this turn dies, draw a card.',
    'Whenever a creature dealt combat damage by this creature this turn dies, draw a card.',
    'Whenever a creature dealt damage by this creature this turn dies or enters, draw a card.',
    'Whenever a permanent dealt damage by this creature this turn dies, draw a card.',
  ])('another wording is dropped, never half read (SYNTHETIC): %s', (text) => {
    expect(dropped(text, 'creature').reason).toBeDefined();
  });
});
