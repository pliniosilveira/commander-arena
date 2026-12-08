// The planeswalker Arlinn, the Pack's Hope // Arlinn, the Moon's Fury (the REAL Oracle text of the corpus's golden.jsonl) reads through the grammar with no override, and its two
// last lines are played as SYNTHETIC planeswalkers through applyAction with four seats: a timed permission to cast one kind of spell as though it had flash plus a timed replacement
// effect that gives the creatures its controller's permanents enter an additional counter ("until your next turn"), and a planeswalker that becomes a creature until end of turn.
// Pins: CR 601.3b and 702.8a (cast as though it had flash), CR 614.1c and 614.12 (enters with additional counters), CR 611.2a (until your next turn), CR 205.1a, 613.1d, 613.4b
// (becoming a creature). CR numbers unchecked: the CR text was not available when this was written.
import { readFileSync } from 'node:fs';
import { validateCard } from '@commander-arena/engine';
import { scenario } from '@commander-arena/engine/testing';
import { describe, expect, test } from 'vitest';
import { fromGoldenCard, importCard, parseGolden } from '../src/index';
import { NO_OVERRIDES, parsed, parseOnly, spellCard } from './convert-grammar-helpers';

const GOLDEN = parseGolden(
  readFileSync(new URL('./fixtures/corpus/golden.jsonl', import.meta.url), 'utf8'),
);

const BEARS = 'Grizzly Bears'; // {1}{G} 2/2
const DIVINATION = 'Divination'; // {2}{U} sorcery
const MINE = { name: BEARS, seat: 0, zone: 'battlefield' } as const;
const THEIRS = { name: BEARS, seat: 1, zone: 'battlefield' } as const;
const WOLF_CALL = 'SYNTHETIC Wolf Call'; // {1}{G} instant, a 2/2 green Wolf token
const FILL = Array.from({ length: 8 }, () => 'Swamp');

describe('the real card reads', () => {
  test("Arlinn, the Pack's Hope // Arlinn, the Moon's Fury is supported", () => {
    const card = GOLDEN.find(
      (c) => c.name === "Arlinn, the Pack's Hope // Arlinn, the Moon's Fury",
    );
    if (card === undefined) throw new Error('not in the golden corpus');
    const imported = importCard(fromGoldenCard(card), undefined, NO_OVERRIDES);
    expect(imported.support.unparsed).toEqual([]);
    expect(imported.support.status).toBe('supported');
  });
});

describe('near misses are not read', () => {
  test.each([
    'Until your next turn, you may cast creature spells as though they had flash, and each creature you control enters with two additional +1/+1 counters on it.',
    'Until your next turn, you may cast creature spells as though they had flash, and each creature enters with an additional +1/+1 counter on it.',
    'Until your next turn, you may cast creature spells as though they had flash, and each creature you control enters tapped.',
  ])('%s', (text) => {
    expect(
      parseOnly(spellCard('SYNTHETIC Near Miss', text, { type: 'Sorcery' })).support.status,
    ).toBe('unsupported');
  });
});

describe('the +1 line (a timed flash permission and a timed enters-with-counters effect)', () => {
  const wolfCall = parsed(WOLF_CALL, 'Instant', 'Create a 2/2 green Wolf creature token.', {
    manaCost: '{1}{G}',
  });
  const walker = parsed(
    'SYNTHETIC Pack Walker',
    'Legendary Planeswalker — Arlinn',
    [
      '+1: Until your next turn, you may cast creature spells as though they had flash, and each creature you control enters with an additional +1/+1 counter on it.',
      '−3: Create two 2/2 green Wolf creature tokens.',
    ].join('\n'),
    { loyalty: '4' },
  );
  const name = walker.name;

  const board = () =>
    scenario({ seats: 4 })
      .define(walker)
      .define(wolfCall)
      .seat(0)
      .library(...FILL)
      .hand(BEARS, DIVINATION, WOLF_CALL)
      .battlefield(name, { counters: { loyalty: 4 } })
      .battlefield('Forest', { count: 3 })
      .battlefield('Island', { count: 3 })
      .seat(1)
      .library(...FILL)
      .hand(BEARS)
      .battlefield('Forest', { count: 3 })
      .seat(2)
      .library(...FILL)
      .seat(3)
      .library(...FILL)
      .at('precombatMain', { active: 0, turn: 5 })
      .build();

  test('is valid', () => {
    expect(validateCard(walker)).toEqual([]);
  });

  test('a creature spell can be cast at the end step of the controller, a sorcery cannot', () => {
    const g = board();
    g.advanceTo('end');
    g.expect.illegal(0, { cast: BEARS });
    const h = board();
    h.act(0).activate(name, { ability: 0 });
    h.passAll();
    h.expect.counters(name, { loyalty: 5 });
    h.advanceTo('end');
    h.expect.legal(0, { cast: BEARS });
    h.expect.illegal(0, { cast: DIVINATION });
  });

  test('a creature the controller casts enters with an additional +1/+1 counter', () => {
    const g = board();
    g.act(0).activate(name, { ability: 0 });
    g.passAll();
    g.act(0).cast(BEARS, { pay: true });
    g.passAll();
    g.expect.counters(MINE, { '+1/+1': 1 });
    g.expect.pt(MINE, 3, 3);
    g.expect.invariants();
  });

  test('a creature of an opponent enters as usual in their own turn', () => {
    const g = board();
    g.act(0).activate(name, { ability: 0 });
    g.passAll();
    g.advanceTo('precombatMain', { turn: 'next' });
    g.act(1).cast(BEARS, { pay: true });
    g.passAll();
    g.expect.counters(THEIRS, {});
    g.expect.pt(THEIRS, 2, 2);
  });

  test('it lasts through the turns of the opponents and ends as the next turn of the controller begins', () => {
    const g = board();
    g.act(0).activate(name, { ability: 0 });
    g.passAll();
    g.advanceTo('end', { turn: 'next' });
    for (const seat of [1, 2, 3] as const) g.act(seat).pass();
    g.expect.legal(0, { cast: BEARS });
    g.advanceTo('end', { turn: 8 });
    g.act(3).pass();
    g.expect.legal(0, { cast: BEARS });
    g.advanceTo('upkeep', { turn: 9 });
    g.expect.illegal(0, { cast: BEARS });
    expect(
      g.state.continuousEffects.some(
        (e) =>
          e.change.kind === 'playerCastAsThoughFlash' ||
          e.change.kind === 'groupEntersWithCounters',
      ),
    ).toBe(false);
  });

  test('a creature cast after the effect ended has no counter', () => {
    const g = board();
    g.act(0).activate(name, { ability: 0 });
    g.passAll();
    g.advanceTo('precombatMain', { turn: 9 });
    g.act(0).cast(BEARS, { pay: true });
    g.passAll();
    g.expect.counters(MINE, {});
    g.expect.invariants();
  });

  test('a creature token the controller creates enters with the counter too', () => {
    const g = board();
    g.act(0).activate(name, { ability: 0 });
    g.passAll();
    g.act(0).cast(WOLF_CALL, { pay: true });
    g.passAll();
    g.expect.counters('Wolf', { '+1/+1': 1 });
    g.expect.pt('Wolf', 3, 3);
    g.expect.invariants();
  });
});

describe('the 0 line (a planeswalker that becomes a creature until end of turn)', () => {
  const walker = parsed(
    'SYNTHETIC Moon Walker',
    'Legendary Planeswalker — Arlinn',
    '0: Until end of turn, ~ becomes a 5/5 Werewolf creature with trample, indestructible, and haste.',
    { loyalty: '4' },
  );
  const name = walker.name;

  const board = () =>
    scenario({ seats: 4 })
      .define(walker)
      .seat(0)
      .library(...FILL)
      .battlefield(name, { counters: { loyalty: 4 } })
      .seat(1)
      .library(...FILL)
      .seat(2)
      .library(...FILL)
      .seat(3)
      .library(...FILL)
      .at('precombatMain', { active: 0, turn: 5 })
      .build();

  test('is valid', () => {
    expect(validateCard(walker)).toEqual([]);
  });

  test('it is a 5/5 Werewolf creature with trample, indestructible and haste, and keeps its loyalty', () => {
    const g = board();
    g.act(0).activate(name, { ability: 0 });
    g.passAll();
    g.expect.pt(name, 5, 5);
    g.expect.derived(name, {
      types: ['creature'],
      subtypes: ['Werewolf'],
      keywords: ['trample', 'indestructible', 'haste'],
    });
    g.expect.counters(name, { loyalty: 4 });
    g.expect.invariants();
  });

  test('it is a planeswalker again as the turn ends', () => {
    const g = board();
    g.act(0).activate(name, { ability: 0 });
    g.passAll();
    g.advanceTo('upkeep', { turn: 'next' });
    g.expect.derived(name, { types: ['planeswalker'], subtypes: ['Arlinn'] });
    g.expect.invariants();
  });
});
