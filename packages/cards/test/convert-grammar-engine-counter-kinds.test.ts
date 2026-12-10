// Kinds of counters (issue 171, group G1): the REAL Oracle text of Perrie, Storm of Forms, Denry Klin and Bribe Taker (the corpus's golden.jsonl, taken from the issue) goes through the grammar
// as a card with no override, is defined in an engine scenario and played through applyAction. Pins: CR 122.1 (kinds of counters), CR 614.12a and 122.6 (a permanent that enters with a
// counter of the kind its controller chose), CR 608.2c (one instance of the instruction per kind).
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

const NAMES = [
  'Perrie, the Pulverizer',
  'Exotic Pets',
  'Storm of Forms',
  'Bribe Taker',
  'Skyship Plunderer',
  'Denry Klin, Editor in Chief',
];

describe('the six cards of group G1 read as supported and valid', () => {
  for (const name of NAMES) {
    test(name, () => {
      expect(validateCard(real(name))).toEqual([]);
    });
  }
});

describe('Storm of Forms: "copy it for each kind of counter among permanents you control"', () => {
  const storm = real('Storm of Forms');
  const stack = (counters: Record<string, number>[]) => {
    const b = scenario()
      .define(storm)
      .seat(0)
      .hand(storm.name)
      .battlefield('Island', 'Island', 'Island', 'Island');
    for (const c of counters) b.battlefield('Forest', { counters: c });
    return b.seat(1).battlefield('Grizzly Bears').at('precombatMain').build();
  };

  const copies = (counters: Record<string, number>[]) => {
    const g = stack(counters);
    g.act(0).cast(storm.name, { pay: true, targets: ['Grizzly Bears'] });
    g.passAll();
    return g.events.filter((e) => e.kind === 'spellCopied').length;
  };

  test('no counters: no copy (CR 122.1)', () => {
    expect(copies([])).toBe(0);
  });

  test('one kind on two permanents is one copy; two kinds are two copies, whatever the number of counters', () => {
    expect(copies([{ '+1/+1': 2 }, { '+1/+1': 1 }])).toBe(1);
    expect(copies([{ '+1/+1': 2 }, { shield: 1 }])).toBe(2);
  });
});

describe('Denry Klin: "enters with your choice of a +1/+1, first strike, or vigilance counter on it"', () => {
  const denry = real('Denry Klin, Editor in Chief');

  test('the question lists the three kinds and the creature enters with the one chosen (CR 614.12a)', () => {
    const g = scenario()
      .define(denry)
      .seat(0)
      .hand(denry.name)
      .battlefield('Plains', 'Plains', 'Island', 'Island')
      .seat(1)
      .battlefield('Forest')
      .at('precombatMain')
      .build();
    g.act(0).cast(denry.name, { pay: true });
    g.passAll();
    g.act(0).chooseOption('first strike');
    g.expect.counters(denry.name, { 'first strike': 1 });
  });
});

describe('Bribe Taker: "for each kind of counter on permanents you control, you may put your choice of a +1/+1 counter or a counter of that kind on this creature"', () => {
  const taker = real('Bribe Taker');

  test('with two kinds on the board the trigger resolves one instance per kind', () => {
    const g = scenario()
      .define(taker)
      .seat(0)
      .hand(taker.name)
      .battlefield('Forest', 'Forest', 'Forest', 'Forest', 'Forest', 'Forest')
      .battlefield('Grizzly Bears', { counters: { shield: 1, '+1/+1': 1 } })
      .seat(1)
      .battlefield('Forest')
      .at('precombatMain')
      .build();
    g.act(0).cast(taker.name, { pay: true });
    g.passAll();
    g.expect.pending('chooseOption');
    g.act(0).chooseOption('a counter of that kind (+1/+1)');
    g.act(0).chooseOption('a counter of that kind (shield)');
    g.expect.counters(taker.name, { shield: 1, '+1/+1': 1 });
  });
});
