// The cards of the "cast" group of the Kellan, the Kid deck (issue 1148), read from the golden corpus and played. Surge of Brilliance: "Paradox — Draw a card for each spell you've
// cast this turn from anywhere other than your hand." with foretell; CR 601.2a (a spell is cast from the zone its card was in), CR 702.143a (Foretell), and the card's ruling: cast
// from exile, it counts itself. River Song's Diary: a spell cast from a hand is exiled with the artifact as it resolves (CR 607.2a, 614.1a), and at four or more cards exiled with it
// (CR 603.4, intervening "if") one of them is picked at random and may be cast without paying its mana cost as the ability resolves (CR 608.2d, 608.2g).
import { type ScenarioGame, scenario } from '@commander-arena/engine/testing';
import { describe, expect, test } from 'vitest';
import { real } from './agatha-helpers';
import { parsed } from './convert-grammar-helpers';

const SURGE = real('Surge of Brilliance');
const DIARY = real("River Song's Diary");
const PEEK = parsed('SYNTHETIC Peek', 'Instant', 'Draw a card.', { manaCost: '{U}' });
const LIB = Array.from({ length: 8 }, () => 'Island');

describe('Surge of Brilliance', () => {
  test('lowers the paradox count to the spells cast this turn not from the hand', () => {
    expect(SURGE.faces[0]?.spell?.effect).toMatchObject({
      kind: 'draw',
      count: { kind: 'spellsCastThisTurn', notFromHand: true },
    });
  });

  function table() {
    return scenario()
      .define(SURGE)
      .seat(0)
      .library(...LIB)
      .hand(SURGE.name)
      .battlefield('Island', { count: 4 })
      .seat(1)
      .library(...LIB)
      .at('precombatMain', { active: 0, turn: 3 })
      .build();
  }

  test('cast from the hand on its own it draws nothing', () => {
    const g = table();
    g.act(0).cast(SURGE.name, { pay: true });
    g.passAll();
    expect(g.state.seats[0]?.hand).toHaveLength(0);
  });

  test('foretold and cast from exile on a later turn, it counts itself and draws one', () => {
    const g = table();
    g.act(0).foretell(SURGE.name, { pay: true });
    g.advanceTo('precombatMain', { turn: 'next' });
    g.advanceTo('precombatMain', { turn: 'next' });
    const before = g.state.seats[0]?.hand.length ?? 0;
    g.act(0).cast(SURGE.name, { alternative: 'foretell', pay: true });
    g.passAll();
    expect(g.state.seats[0]?.hand).toHaveLength(before + 1);
  });
});

describe("River Song's Diary", () => {
  test('lowers to an exile on resolution linked to it and a free cast of one of the linked cards at random', () => {
    expect(DIARY.faces[0]?.abilities[0]).toMatchObject({
      kind: 'triggered',
      trigger: {
        kind: 'castSpell',
        filter: { castFromHand: true, anyOf: [{ types: ['instant'] }, { types: ['sorcery'] }] },
        by: 'any',
      },
      effect: { kind: 'exileOnResolve', spell: { kind: 'triggerSubject' }, linked: true },
    });
    expect(DIARY.faces[0]?.abilities[1]).toMatchObject({
      kind: 'triggered',
      interveningIf: { kind: 'amountIs', compare: { cmp: 'atLeast', value: 4 } },
      effect: { kind: 'castFree', objects: { kind: 'linkedExile' }, atRandom: true },
    });
  });

  /** Seat 0 controls the Diary and holds `count` Peeks and Surge of Brilliance, with mana to cast them; seat 1 holds a Peek and an Island. */
  function board(count: number): ScenarioGame {
    const b = scenario().define(DIARY).define(PEEK).define(SURGE);
    b.seat(0)
      .library(...LIB, ...LIB)
      .battlefield(DIARY.name)
      .battlefield('Island', { count: 7 });
    for (let i = 0; i < count; i += 1) b.hand(PEEK.name);
    b.hand(SURGE.name);
    b.seat(1)
      .library(...LIB, ...LIB)
      .hand(PEEK.name)
      .battlefield('Island');
    return b.at('precombatMain', { active: 0, turn: 3 }).build();
  }

  const castPeeks = (g: ScenarioGame, count: number) => {
    for (let i = 0; i < count; i += 1) {
      g.act(0).cast({ name: PEEK.name, seat: 0, zone: 'hand', nth: 0 }, { pay: true });
      g.passAll();
    }
  };
  const inExile = (g: ScenarioGame) => g.find({ name: PEEK.name, zone: 'exile' }).length;

  test("an instant cast from its caster's hand, by any player, is exiled as it resolves", () => {
    const g = board(2);
    castPeeks(g, 1);
    expect(inExile(g)).toBe(1);
    // The opponent answers a Peek of seat 0 with one of their own, cast from their hand.
    g.act(0).cast({ name: PEEK.name, seat: 0, zone: 'hand', nth: 0 }, { pay: true });
    g.act(0).pass();
    g.act(1).cast({ name: PEEK.name, seat: 1, zone: 'hand', nth: 0 }, { pay: true });
    g.passAll();
    expect(inExile(g)).toBe(3);
    expect(g.find({ name: PEEK.name, zone: 'exile', seat: 1 })).toHaveLength(1);
  });

  test('a spell cast from exile is not (foretold Surge of Brilliance goes to the graveyard)', () => {
    const g = board(0);
    g.act(0).foretell(SURGE.name, { pay: true });
    g.advanceTo('precombatMain', { turn: 5 });
    g.act(0).cast(SURGE.name, { alternative: 'foretell', pay: true });
    g.passAll();
    g.expect.zone(SURGE.name, 'graveyard');
  });

  test('at four cards exiled with it, one is picked at random and may be cast for free at the upkeep', () => {
    const g = board(4);
    castPeeks(g, 4);
    expect(inExile(g)).toBe(4);
    g.advanceTo('upkeep', { turn: 5 });
    g.passAll();
    const d = g.state.pending;
    expect(d?.kind).toBe('chooseCards');
    if (d?.kind !== 'chooseCards') return;
    // CR 608.2d: nobody chooses which card: the question is about the one picked.
    expect(d.legal).toHaveLength(1);
    const before = g.state.seats[0]?.hand.length ?? 0;
    const nth = g.find({ name: PEEK.name, zone: 'exile' }).findIndex((o) => o.id === d.legal[0]);
    g.act(0).chooseCards({ name: PEEK.name, zone: 'exile', nth });
    g.passAll();
    expect(g.state.seats[0]?.hand).toHaveLength(before + 1);
    // Cast from exile, not from a hand: it is not exiled again, and goes to the graveyard.
    expect(inExile(g)).toBe(3);
    g.expect.zone(PEEK.name, 'graveyard');
    g.expect.invariants();
  });

  test('with three cards exiled with it the upkeep ability does not trigger (CR 603.4)', () => {
    const g = board(3);
    castPeeks(g, 3);
    g.advanceTo('upkeep', { turn: 5 });
    expect(g.state.stack).toHaveLength(0);
    expect(g.state.pending?.kind).not.toBe('chooseCards');
  });
});
