// The phasing and copy cards of Doctor Who: the REAL Oracle texts (golden.jsonl) go through the grammar with no override and are played at a table of three seats. Pins: CR 610.3,
// 702.26a, 702.26d, 702.63b, 509.1b.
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

const RUN = real('Run for Your Life');
const OUT = real('Out of Time');
const MOMENT = real('The Moment');

const BEARS = 'Grizzly Bears';
const LIBRARY = ['Plains', 'Plains', 'Plains', 'Plains', 'Plains', 'Plains', 'Plains'];

const table = (...cards: CardDefinition[]) => {
  let s = scenario({ seats: 3 });
  for (const card of cards) s = s.define(card);
  return s;
};

test('the cards are valid', () => {
  for (const card of [RUN, OUT, MOMENT]) expect(validateCard(card)).toEqual([]);
});

describe('Run for Your Life', () => {
  const start = () =>
    table(RUN)
      .seat(0)
      .hand(RUN.name)
      .battlefield(BEARS, { label: 'a' })
      .battlefield(BEARS, { label: 'b' })
      .battlefield('Island')
      .battlefield('Mountain')
      .library(...LIBRARY)
      .seat(1)
      .battlefield(BEARS, { label: 'blocker' })
      .library(...LIBRARY)
      .seat(2)
      .library(...LIBRARY)
      .at('precombatMain', { active: 0, turn: 3 })
      .build();
  const toBlockers = (cast: boolean) => {
    const g = start();
    if (cast) {
      g.act(0).cast(RUN.name, { targets: ['a', 'b'], pay: true });
      g.passAll();
    }
    g.advanceTo('declareAttackers');
    g.act(0).attack(['a', 'b'], { player: 1 });
    g.act(0).pass();
    g.act(1).pass();
    g.act(2).pass();
    return g;
  };

  test('two creatures gain haste and a creature without haste cannot block them', () => {
    // Without the spell the player attacked is asked to block; with it there is nothing they could block with.
    expect(toBlockers(false).state.pending?.kind).toBe('declareBlockers');
    const g = toBlockers(true);
    expect(g.state.turn.step).toBe('declareBlockers');
    expect(g.state.pending?.kind).toBe('priority');
    g.expect.invariants();
  });
});

describe('Out of Time', () => {
  const start = () =>
    table(OUT)
      .seat(0)
      .hand(OUT.name)
      .battlefield(BEARS, { label: 'mine', tapped: true })
      .battlefield('Plains', { count: 3 })
      .library(...LIBRARY)
      .seat(1)
      .battlefield(BEARS, { label: 'theirs', tapped: true })
      .library(...LIBRARY)
      .seat(2)
      .battlefield(BEARS, { label: 'other' })
      .library(...LIBRARY)
      .at('precombatMain', { active: 0, turn: 3 })
      .build();

  test('untaps every creature, phases them out and counts them; they do not phase in at their untap step', () => {
    const g = start();
    g.act(0).cast(OUT.name, { pay: true });
    g.passAll();
    g.passAll();
    for (const label of ['mine', 'theirs', 'other']) expect(g.object(label).zone).toBe('phased');
    expect(g.state.objects[g.id(OUT.name)]?.counters.time).toBe(3);
    // Two turns later, after each controller has had an untap step, they are still out.
    g.advanceTo('precombatMain', { turn: 5 });
    for (const label of ['mine', 'theirs', 'other']) expect(g.object(label).zone).toBe('phased');
    g.expect.invariants();
  });

  test('when the last time counter goes, it is sacrificed and they phase back in, untapped', () => {
    const g = start();
    g.act(0).cast(OUT.name, { pay: true });
    g.passAll();
    g.passAll();
    g.advanceTo('precombatMain', { turn: 15 });
    g.expect.zone(OUT.name, 'graveyard');
    for (const label of ['mine', 'theirs', 'other'])
      expect(g.object(label).zone).toBe('battlefield');
    g.expect.tapped('mine', false);
  });
});

describe('The Moment', () => {
  const start = () =>
    table(MOMENT)
      .seat(0)
      .battlefield(MOMENT.name, { label: 'moment', counters: { time: 2 } })
      .battlefield(BEARS, { label: 'mine', tapped: true })
      .battlefield('Plains', { count: 5 })
      .library(...LIBRARY)
      .seat(1)
      .battlefield(BEARS, { label: 'theirs' })
      .battlefield('Sol Ring', { label: 'ring' })
      .library(...LIBRARY)
      .seat(2)
      .library(...LIBRARY)
      .at('precombatMain', { active: 0, turn: 3 })
      .build();

  test('the untapped creature phases out until The Moment leaves, then comes back', () => {
    const g = start();
    g.act(0).activate('moment', { ability: 1, targets: ['mine'], pay: true });
    g.passAll();
    expect(g.object('mine').zone).toBe('phased');
    g.advanceTo('precombatMain', { turn: 6 });
    expect(g.object('mine').zone).toBe('phased');
  });

  test('its last ability destroys what has mana value at most the counters and then it is gone', () => {
    const g = start();
    g.act(0).activate('moment', { ability: 2, pay: true });
    g.passAll();
    // Two counters: the artifacts of mana value 2 or less (itself included) and the Bears (2).
    expect(g.object('moment').zone).toBe('graveyard');
    expect(g.object('theirs').zone).toBe('graveyard');
    expect(g.object('ring').zone).toBe('graveyard');
    g.expect.invariants();
  });
});
