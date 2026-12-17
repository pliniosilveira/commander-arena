// "For each {B} in a cost, you may pay 2 life rather than pay that mana." (K'rrik, Son of Yawgmoth; CR 107.4f, 118.3, 119.4, 604.1) and the card's other lines: Lifelink, and "Whenever
// you cast a black spell, put a +1/+1 counter on ~." (CR 603.2, 601.2i). The real card of the golden corpus is read through the grammar only (no override) and played in an engine
// scenario on three seats; the other cards are SYNTHETIC. The CR text file was not in the worktree, so no rule was looked up: the cases come from the card's rulings.
import { readFileSync } from 'node:fs';
import { validateCard } from '@commander-arena/engine';
import { scenario } from '@commander-arena/engine/testing';
import { describe, expect, test } from 'vitest';
import { fromGoldenCard, type GoldenCard, importCard, parseGolden } from '../src/index';
import { NO_OVERRIDES, parsed } from './convert-grammar-helpers';
import { dropped, readAll, withoutFeature } from './parser-p5-helpers';

const cards: readonly GoldenCard[] = parseGolden(
  readFileSync(new URL('./fixtures/corpus/golden.jsonl', import.meta.url), 'utf8'),
);
const golden = cards.find((c) => c.name === "K'rrik, Son of Yawgmoth");
if (golden === undefined) throw new Error("K'rrik is not in the golden corpus");
const KRRIK = importCard(fromGoldenCard(golden), undefined, NO_OVERRIDES);
const KRRIK_NAME = golden.name;

const LINE = 'For each {B} in a cost, you may pay 2 life rather than pay that mana.';

describe('the card reads', () => {
  test("K'rrik: supported, nothing left unparsed, validateCard is clean", () => {
    expect(KRRIK.support.status).toBe('supported');
    expect(KRRIK.support.unparsed).toEqual([]);
    expect(validateCard(KRRIK.definition)).toEqual([]);
  });

  test('its abilities: lifelink, the permission for {B}, and a counter for each black spell cast', () => {
    const abilities = KRRIK.definition.faces[0]?.abilities ?? [];
    expect(abilities).toContainEqual({ kind: 'keyword', keyword: { kind: 'lifelink' } });
    expect(abilities).toContainEqual({
      kind: 'static',
      static: { kind: 'payLifeForColoredMana', color: 'B' },
    });
    expect(abilities).toContainEqual(
      expect.objectContaining({
        kind: 'triggered',
        trigger: expect.objectContaining({
          kind: 'castSpell',
          by: 'you',
          filter: expect.objectContaining({ colors: ['B'] }),
        }),
        effect: expect.objectContaining({ kind: 'addCounters', counter: '+1/+1', count: 1 }),
      }),
    );
  });

  test('the sentence is read for another color, as the permission of that color', () => {
    const lowered = parsed('SYNTHETIC Red Payer', 'Creature — Bear', LINE.replace('{B}', '{R}'), {
      manaCost: '{1}{R}',
      power: '2',
      toughness: '2',
      colors: ['R'],
    });
    expect(lowered.faces[0]?.abilities).toEqual([
      { kind: 'static', static: { kind: 'payLifeForColoredMana', color: 'R' } },
    ]);
  });

  test('the sentence alone reads, with no leftover', () => {
    readAll(LINE, 'creature');
  });

  test.each([
    'For each {B} in a cost, you may pay 2 life rather than pay that mana',
    'For each {C} in a cost, you may pay 2 life rather than pay that mana.',
    'For each {1} in a cost, you may pay 2 life rather than pay that mana.',
    'For each {B} in a cost, you may pay 1 life rather than pay that mana.',
    'For each {B} in a cost, each opponent may pay 2 life rather than pay that mana.',
    'For each {B} in a cost, you may pay 2 life rather than pay that mana. Draw a card.',
  ])('%s stays unread', (text) => {
    dropped(text, 'creature');
  });

  test('without the engine feature the line is dropped whole, not half read', () => {
    withoutFeature('static:payLifeForColoredMana', LINE);
  });
});

const BEAR = parsed('SYNTHETIC Black Reader', 'Creature — Bear', '', {
  manaCost: '{B}{B}',
  power: '2',
  toughness: '2',
  colors: ['B'],
});
const GOLEM = parsed('SYNTHETIC Plain Golem', 'Artifact Creature — Golem', '', {
  manaCost: '{3}',
  power: '3',
  toughness: '3',
  colors: [],
});
const PAYER = parsed('SYNTHETIC Second Payer', 'Creature — Bear', LINE, {
  manaCost: '{1}{B}',
  power: '2',
  toughness: '2',
  colors: ['B'],
});
const SNARE = parsed('SYNTHETIC Counter Snare', 'Instant', 'Counter target spell.', {
  manaCost: '{U}{U}',
  colors: ['U'],
});
const FILLER = ['Island', 'Island', 'Island', 'Island'] as const;

function table(setup: (b: ReturnType<typeof scenario>) => void) {
  const b = scenario({ seats: 3 })
    .define(KRRIK.definition)
    .define(BEAR)
    .define(GOLEM)
    .define(SNARE);
  setup(b);
  return b.at('precombatMain', { active: 0, turn: 3 }).build();
}

describe("K'rrik in a game of three seats (CR 107.4f, 118.3, 603.2)", () => {
  test("a black spell is paid with life, and K'rrik gets a +1/+1 counter", () => {
    const g = table((b) => {
      b.seat(0)
        .hand(BEAR.name)
        .battlefield(KRRIK_NAME)
        .library(...FILLER);
      b.seat(1).library(...FILLER);
      b.seat(2).library(...FILLER);
    });
    g.expect.legal(0, { cast: BEAR.name });
    g.act(0).cast(BEAR.name, { pay: true });
    g.expect.life(0, 36);
    g.expect.life(1, 40);
    g.expect.life(2, 40);
    g.passAll();
    g.expect.counters(KRRIK_NAME, { '+1/+1': 1 });
    g.expect.pt(KRRIK_NAME, 3, 3);
    g.expect.zone(BEAR.name, 'battlefield', { seat: 0 });
    g.expect.invariants();
  });

  test('a spell that is not black costs mana, gets no counter, and cannot be paid with life', () => {
    const g = table((b) => {
      b.seat(0)
        .hand(GOLEM.name)
        .battlefield(KRRIK_NAME)
        .library(...FILLER);
      b.seat(1).library(...FILLER);
      b.seat(2).library(...FILLER);
    });
    g.expect.illegal(0, { cast: GOLEM.name });
    const paid = table((b) => {
      b.seat(0)
        .hand(GOLEM.name)
        .battlefield(KRRIK_NAME, 'Island', 'Island', 'Island')
        .library(...FILLER);
      b.seat(1).library(...FILLER);
      b.seat(2).library(...FILLER);
    });
    paid.act(0).cast(GOLEM.name, { pay: true });
    paid.passAll();
    paid.expect.life(0, 40);
    paid.expect.counters(KRRIK_NAME, {});
  });

  test('the counter comes even when the black spell is countered (ruling)', () => {
    const g = table((b) => {
      b.seat(0)
        .hand(BEAR.name)
        .battlefield(KRRIK_NAME)
        .library(...FILLER);
      b.seat(1)
        .hand(SNARE.name)
        .battlefield('Island', 'Island')
        .library(...FILLER);
      b.seat(2).library(...FILLER);
    });
    g.act(0).cast(BEAR.name, { pay: true });
    g.act(0).pass();
    g.act(1).cast(SNARE.name, { targets: [BEAR.name], pay: true });
    g.passAll();
    g.expect.zone(BEAR.name, 'graveyard', { seat: 0 });
    g.expect.counters(KRRIK_NAME, { '+1/+1': 1 });
    g.expect.life(0, 36);
    g.expect.invariants();
  });

  test("an opponent's K'rrik pays nothing for me and does not trigger on my spells", () => {
    const g = table((b) => {
      b.seat(0)
        .hand(BEAR.name)
        .library(...FILLER);
      b.seat(1)
        .battlefield(KRRIK_NAME)
        .library(...FILLER);
      b.seat(2)
        .battlefield(KRRIK_NAME)
        .library(...FILLER);
    });
    g.expect.illegal(0, { cast: BEAR.name });
    const paid = table((b) => {
      b.seat(0)
        .hand(BEAR.name)
        .battlefield('Swamp', 'Swamp')
        .library(...FILLER);
      b.seat(1)
        .battlefield(KRRIK_NAME)
        .library(...FILLER);
      b.seat(2).library(...FILLER);
    });
    paid.act(0).cast(BEAR.name, { pay: true });
    paid.passAll();
    paid.expect.life(0, 40);
    paid.expect.life(1, 40);
    paid.expect.counters({ name: KRRIK_NAME, seat: 1 }, {});
  });

  test("K'rrik and another permanent with the same line pay a {B} with life once, and only K'rrik counts the spell", () => {
    // Two K'rrik cannot stay on the battlefield together (CR 704.5j, the legend rule), so the second permission is a SYNTHETIC creature with the same line.
    const g = table((b) => {
      b.define(PAYER);
      b.seat(0)
        .hand(BEAR.name)
        .battlefield(KRRIK_NAME, PAYER.name)
        .library(...FILLER);
      b.seat(1).library(...FILLER);
      b.seat(2).library(...FILLER);
    });
    g.act(0).cast(BEAR.name, { pay: true });
    g.expect.life(0, 36);
    g.passAll();
    g.expect.counters(KRRIK_NAME, { '+1/+1': 1 });
    g.expect.counters(PAYER.name, {});
  });

  test("casting K'rrik itself: its {B/P} are life or black mana as for any Phyrexian symbol", () => {
    const g = table((b) => {
      b.seat(0)
        .hand(KRRIK_NAME)
        .battlefield('Island', 'Island', 'Island', 'Island')
        .library(...FILLER);
      b.seat(1).library(...FILLER);
      b.seat(2).library(...FILLER);
    });
    g.expect.legal(0, { cast: KRRIK_NAME });
    g.act(0).cast(KRRIK_NAME, { pay: true });
    g.expect.life(0, 34);
  });
});
