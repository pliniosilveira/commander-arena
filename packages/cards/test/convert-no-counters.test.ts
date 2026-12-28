// Issue 1348: "with no counters on them" was read as "with a counter named 'no'", so Damning Verdict destroyed nothing. The REAL Oracle
// text of Damning Verdict (the precon snapshot's card data) goes through the grammar with no override and is played. Pin: CR 122.1.
import type { CardDefinition } from '@commander-arena/engine';
import { scenario } from '@commander-arena/engine/testing';
import { describe, expect, test } from 'vitest';
import { fromGoldenCard, importCard } from '../src/index';
import { NO_OVERRIDES } from './convert-grammar-helpers';
import { dropped, readAll } from './parser-p5-helpers';

const TEXT = 'Destroy all creatures with no counters on them.';

function damningVerdict(): CardDefinition {
  const imported = importCard(
    fromGoldenCard({
      oracleId: '355ed7ef-bfa6-4538-99fb-a2d203eb7005',
      name: 'Damning Verdict',
      layout: 'normal',
      colorIdentity: ['W'],
      edhrecRank: null,
      faces: [
        {
          name: 'Damning Verdict',
          manaCost: '{3}{W}{W}',
          typeLine: 'Sorcery',
          oracleText: TEXT,
          power: null,
          toughness: null,
          loyalty: null,
          defense: null,
          colors: ['W'],
        },
      ],
      source: 'precon snapshot',
      acceptance: true,
    }),
    undefined,
    NO_OVERRIDES,
  );
  expect(imported.support.status).toBe('supported');
  return imported.definition;
}

const BEARS = 'Grizzly Bears';
const PLAINS = ['Plains', 'Plains', 'Plains', 'Plains', 'Plains'];

describe('"with no counters on them" (CR 122.1)', () => {
  test('reads as the objects with no counter of any kind', () => {
    const json = JSON.stringify(readAll(TEXT, 'sorcery').spell);
    expect(json).toContain('"noCounter":true');
    expect(json).not.toContain('hasCounter');
  });

  test('"with any counters on them" is not read as a counter named "any"', () => {
    expect(dropped('Destroy all creatures with any counters on them.', 'sorcery')).toBeTruthy();
  });

  test('Damning Verdict destroys every creature without a counter, on every side', () => {
    const card = damningVerdict();
    const g = scenario({ seats: 3 })
      .define(card)
      .seat(0)
      .hand(card.name)
      .library(...PLAINS)
      .battlefield(...PLAINS)
      .battlefield(BEARS, { label: 'mine' })
      .battlefield(BEARS, { label: 'kept', counters: { '+1/+1': 1 } })
      .seat(1)
      .library(...PLAINS)
      .battlefield(BEARS, { label: 'theirs' })
      .battlefield(BEARS, { label: 'stunned', counters: { stun: 1 } })
      .seat(2)
      .library(...PLAINS)
      .battlefield(BEARS, { label: 'third' })
      .build();
    g.act(0).cast(card.name, { pay: true });
    g.passAll();
    const left = g.find({ name: BEARS }).filter((c) => c.zone === 'battlefield');
    expect(left).toHaveLength(2);
    expect(g.find({ name: BEARS }).filter((c) => c.zone === 'graveyard')).toHaveLength(3);
  });
});
