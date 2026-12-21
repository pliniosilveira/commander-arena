// Narset deck (issue 1149): conditions on the spells cast this turn. REAL Oracle text from the golden corpus (Focus the Mind, Rally the Monastery, Traxos, Academy Guardian,
// Effortless Master, Sage of the Skies), SYNTHETIC filler spells, read through the grammar only and played through applyAction.
// Pins: CR 601.2f (the total cost is determined before the spell becomes cast), CR 601.2i (a spell becomes cast, and "when you cast" triggers, after that), CR 603.4 (intervening
// "if"), CR 614.12 (an enters replacement reads the game as the permanent would enter), CR 707.10 (a copy of a spell is not cast), CR 707.10f and 608.3f (a copy of a permanent
// spell becomes a token), CR 118.7a (only generic mana is reduced), CR 102.2 (an opponent's spells are not yours).
import { getView } from '@commander-arena/engine';
import { scenario } from '@commander-arena/engine/testing';
import { describe, expect, test } from 'vitest';
import { real } from './agatha-helpers';
import { parsed } from './convert-grammar-helpers';

const FOCUS = real('Focus the Mind');
const RALLY = real('Rally the Monastery');
const TRAXOS = real('Traxos, Academy Guardian');
const MASTER = real('Effortless Master');
const SAGE = real('Sage of the Skies');

const CANTRIP = parsed('SYNTHETIC Cantrip', 'Instant', 'Draw a card.', { manaCost: '{U}' });
const SORCERY = parsed('SYNTHETIC Study', 'Sorcery', 'Draw a card.', { manaCost: '{U}' });
const BEAR = parsed('SYNTHETIC Bear', 'Creature — Bear', '', {
  manaCost: '{1}',
  power: '2',
  toughness: '2',
});
const BIG = parsed('SYNTHETIC Big', 'Creature — Giant', '', {
  manaCost: '{5}',
  power: '5',
  toughness: '5',
});

const FILLER = Array.from({ length: 30 }, () => 'Island');
const ALL = [FOCUS, RALLY, TRAXOS, MASTER, SAGE, CANTRIP, SORCERY, BEAR, BIG];

const game = (
  hand: readonly string[],
  lands: Readonly<Record<string, number>>,
  options: { readonly active?: 0 | 1; readonly opponentHand?: readonly string[] } = {},
) => {
  let b = scenario();
  for (const card of ALL) b = b.define(card);
  b = b.seat(0);
  for (const card of hand) b = b.hand(card);
  for (const [land, count] of Object.entries(lands)) b = b.battlefield(land, { count });
  b = b.library(...FILLER).seat(1);
  for (const card of options.opponentHand ?? []) b = b.hand(card);
  return b
    .battlefield('Island', { count: 2 })
    .battlefield(BIG.name, { label: 'big' })
    .library(...FILLER)
    .at('precombatMain', { active: options.active ?? 0, turn: 3 })
    .build();
};

const untapped = (g: ReturnType<typeof game>, seat: 0 | 1) =>
  getView(g.state, seat).battlefield.filter(
    (o) => o.controller === seat && o.types.includes('land') && !o.tapped,
  ).length;

describe('Focus the Mind: "costs {2} less to cast if you\'ve cast another spell this turn"', () => {
  test('the first spell of the turn costs its full {4}{U}: four lands are not enough', () => {
    const g = game([FOCUS.name], { Island: 4 });
    expect(() => g.act(0).cast(FOCUS.name).pay()).toThrow();
  });

  test('the spell being cast is not yet cast while its cost is determined (CR 601.2f, 601.2i): five lands pay the full cost, and it draws three, then discards one', () => {
    const g = game([FOCUS.name], { Island: 5 });
    g.act(0).cast(FOCUS.name).pay();
    expect(untapped(g, 0)).toBe(0);
    g.passAll();
    g.expect.handSize(0, 3);
    g.act(0).chooseCards({ name: 'Island', zone: 'hand', nth: 0 });
    g.passAll();
    g.expect.handSize(0, 2);
    g.expect.zone(FOCUS.name, 'graveyard');
    g.expect.invariants();
  });

  test('after another spell this turn it costs {2}{U}, whether or not that spell resolved', () => {
    const g = game([CANTRIP.name, FOCUS.name], { Island: 4 });
    g.act(0).cast(CANTRIP.name).pay();
    // Still on the stack: it was cast all the same.
    g.act(0).cast(FOCUS.name).pay();
    expect(untapped(g, 0)).toBe(0);
    g.passAll();
    g.act(0).chooseCards({ name: 'Island', zone: 'hand', nth: 0 });
    g.passAll();
    g.expect.zone(FOCUS.name, 'graveyard');
  });

  test("an opponent's spell is not yours (CR 102.2): in response to it, Focus the Mind still costs {4}{U}", () => {
    const g = game([FOCUS.name], { Island: 4 }, { active: 1, opponentHand: [SORCERY.name] });
    g.act(1).cast(SORCERY.name).pay();
    g.act(1).pass();
    expect(() => g.act(0).cast(FOCUS.name).pay()).toThrow();
  });
});

describe('Rally the Monastery', () => {
  test('first spell of the turn: {3}{W} is not paid with three lands', () => {
    const g = game([RALLY.name], { Plains: 3 });
    expect(() => g.act(0).cast(RALLY.name).modes(0).pay()).toThrow();
  });

  test('after another spell it costs {1}{W}; the first mode makes two 1/1 white Monks with prowess', () => {
    const g = game([CANTRIP.name, RALLY.name], { Island: 1, Plains: 2 });
    g.act(0).cast(CANTRIP.name).pay();
    g.passAll();
    g.act(0).cast(RALLY.name).modes(0).pay();
    g.passAll();
    const monks = g.find({ name: 'Monk', zone: 'battlefield', seat: 0 });
    expect(monks).toHaveLength(2);
    g.expect.derived({ name: 'Monk', zone: 'battlefield', nth: 0 }, { keywords: ['prowess'] });
    g.expect.pt({ name: 'Monk', zone: 'battlefield', nth: 0 }, 1, 1);
    g.expect.invariants();
  });

  test('the third mode destroys a creature with power 4 or greater', () => {
    const g = game([CANTRIP.name, RALLY.name], { Island: 1, Plains: 2 });
    g.act(0).cast(CANTRIP.name).pay();
    g.passAll();
    g.act(0).cast(RALLY.name).modes(2).targets(['big']).pay();
    g.passAll();
    g.expect.zone(BIG.name, 'graveyard', { seat: 1 });
  });
});

describe('Traxos, Academy Guardian: "costs {2} less to cast if you\'ve cast a noncreature spell this turn"', () => {
  test('a creature spell earlier in the turn does not count: {3}{U} is not paid with three lands left', () => {
    const g = game([BEAR.name, TRAXOS.name], { Island: 4 });
    g.act(0).cast(BEAR.name).pay();
    g.passAll();
    expect(() => g.act(0).cast(TRAXOS.name).pay()).toThrow();
  });

  test('after a noncreature spell it costs {1}{U}, and it has flying, vigilance and prowess', () => {
    const g = game([CANTRIP.name, TRAXOS.name], { Island: 3 });
    g.act(0).cast(CANTRIP.name).pay();
    g.passAll();
    g.act(0).cast(TRAXOS.name).pay();
    g.passAll();
    g.expect.zone(TRAXOS.name, 'battlefield');
    g.expect.derived(TRAXOS.name, { keywords: ['flying', 'vigilance', 'prowess'] });
    g.expect.pt(TRAXOS.name, 1, 5);
  });
});

describe('Effortless Master: "enters with two +1/+1 counters on it if you\'ve cast two or more spells this turn"', () => {
  test('cast as the only spell of the turn it counts itself once: no counters (4/3)', () => {
    const g = game([MASTER.name], { Island: 2, Mountain: 2 });
    g.act(0).cast(MASTER.name).pay();
    g.passAll();
    g.expect.counters(MASTER.name, {});
    g.expect.pt(MASTER.name, 4, 3);
    g.expect.derived(MASTER.name, { keywords: ['vigilance', 'menace'] });
  });

  test('with another spell cast this turn, itself included it is two (ruling 2025-04-04): it enters with two +1/+1 counters', () => {
    const g = game([CANTRIP.name, MASTER.name], { Island: 3, Mountain: 2 });
    g.act(0).cast(CANTRIP.name).pay();
    g.passAll();
    g.act(0).cast(MASTER.name).pay();
    g.passAll();
    g.expect.counters(MASTER.name, { '+1/+1': 2 });
    g.expect.pt(MASTER.name, 6, 5);
    g.expect.invariants();
  });
});

describe('Sage of the Skies: "When you cast this spell, if you\'ve cast another spell this turn, copy this spell."', () => {
  test('the first spell of the turn: it does not count itself, so nothing is copied', () => {
    const g = game([SAGE.name], { Plains: 3 });
    g.act(0).cast(SAGE.name).pay();
    g.passAll();
    expect(g.find({ name: SAGE.name, zone: 'battlefield', seat: 0 })).toHaveLength(1);
  });

  test('after another spell it is copied, and the copy becomes a token (CR 707.10f, 608.3f); the copy is not cast, so it does not copy itself again (CR 707.10)', () => {
    const g = game([CANTRIP.name, SAGE.name], { Island: 1, Plains: 3 });
    g.act(0).cast(CANTRIP.name).pay();
    g.passAll();
    g.act(0).cast(SAGE.name).pay();
    g.passAll();
    g.passAll();
    const sages = g.find({ name: SAGE.name, zone: 'battlefield', seat: 0 });
    expect(sages).toHaveLength(2);
    expect(sages.filter((s) => s.token !== null)).toHaveLength(1);
    expect(sages.filter((s) => s.card !== null)).toHaveLength(1);
    g.expect.derived(
      { name: SAGE.name, zone: 'battlefield', nth: 0 },
      {
        keywords: ['flying', 'lifelink'],
      },
    );
    g.expect.invariants();
  });
});
