// Urza Assembles the Titans (Commodore Guff deck, issue 1209): the REAL Oracle text (the corpus's golden.jsonl) goes through the grammar as a card with no override and is played through
// applyAction in engine scenarios with three seats. Pins: CR 702.155a and 714.3b (read ahead), CR 701.22a (Scry), CR 701.20a (Reveal), CR 608.2d (the "you may" of the reveal, asked as it
// resolves), CR 606.3 (one loyalty activation a turn for each permanent), CR 611.2c (a rule of the game covers a planeswalker that comes later in the turn), CR 714.4 (the Saga is sacrificed
// after its last chapter), and the rulings of 2022-09-09 (the same ability twice or two abilities). The planeswalkers beside it are SYNTHETIC, defined here.
import { type CardDefinition, validateCard } from '@commander-arena/engine';
import { scenario } from '@commander-arena/engine/testing';
import { describe, expect, test } from 'vitest';
import { real } from './agatha-helpers';
import { parsed } from './convert-grammar-helpers';
import { dropped, readAll } from './parser-p5-helpers';

const URZA = real('Urza Assembles the Titans');
const SAGA = 'Urza Assembles the Titans';
const SIX = 'SYNTHETIC Parsed Six Walker';
const SEVEN = 'SYNTHETIC Parsed Seven Walker';
const LATE = 'SYNTHETIC Parsed Late Walker';

const walker = (name: string, manaCost: string): CardDefinition =>
  parsed(name, 'Legendary Planeswalker — Urza', '+1: You gain 1 life.\n0: Draw a card.', {
    manaCost,
    colors: ['W'],
    loyalty: '3',
  });

const PLAINS = Array.from({ length: 12 }, () => 'Plains');
const FILLER = Array.from({ length: 10 }, () => 'Island');

type Build = ReturnType<typeof scenario>;

const table = (seat0: (b: Build) => Build) =>
  seat0(
    scenario({ seats: 3 })
      .define(URZA)
      .define(walker(SIX, '{4}{W}{W}'))
      .define(walker(SEVEN, '{5}{W}{W}'))
      .define(walker(LATE, '{W}'))
      .seat(0),
  )
    .seat(1)
    .library(...FILLER)
    .seat(2)
    .library(...FILLER)
    .at('precombatMain', { active: 0 })
    .build();

type Game = ReturnType<typeof table>;

function castReading(g: Game, chapter: '1' | '2' | '3'): void {
  g.act(0).cast(SAGA, { pay: true });
  g.passAll();
  g.act(0).chooseOption(chapter);
}

describe('the real card, whole', () => {
  test('it is valid and reads as read ahead and three chapters', () => {
    expect(validateCard(URZA)).toEqual([]);
    expect(URZA.faces[0]?.abilities).toMatchObject([
      { kind: 'keyword', keyword: { kind: 'readAhead' } },
      {
        kind: 'triggered',
        trigger: { kind: 'chapter', from: 1, to: 1 },
        effect: {
          kind: 'sequence',
          effects: [
            { kind: 'scry', count: 4 },
            {
              kind: 'may',
              effect: { kind: 'revealTop', ifMatches: { types: ['planeswalker'] }, to: 'hand' },
            },
          ],
        },
      },
      {
        kind: 'triggered',
        trigger: { kind: 'chapter', from: 2, to: 2 },
        effect: {
          kind: 'moveToZone',
          objects: { kind: 'choose', filter: { types: ['planeswalker'], manaValueAtMost: 6 } },
          to: 'battlefield',
        },
        optional: true,
      },
      {
        kind: 'triggered',
        trigger: { kind: 'chapter', from: 3, to: 3 },
        effect: { kind: 'yourPlaneswalkersLoyaltyTimesThisTurn', times: 2 },
      },
    ]);
    // The chapter I ability has no "you may" of its own: the scry is always done.
    expect(URZA.faces[0]?.abilities[1]).not.toHaveProperty('optional');
  });
});

describe('chapter I: scry 4, then you may reveal; a planeswalker card goes to the hand', () => {
  const game = () =>
    table((b) =>
      b
        .hand(SAGA)
        .battlefield(...PLAINS)
        .library('Island', { label: 'a' })
        .library(SIX, { label: 'w' })
        .library('Forest', { label: 'b' })
        .library('Swamp', { label: 'c' })
        .library('Mountain'),
    );

  test('the planeswalker card on top is put into the hand', () => {
    const g = game();
    castReading(g, '1');
    g.passAll();
    g.act(0).arrange({ top: ['w'], other: ['a', 'b', 'c'] });
    g.expect.pending('confirmOptional', 0);
    g.act(0).accept();
    g.expect.zone(SIX, 'hand', { seat: 0 });
  });

  test('another card stays on top', () => {
    const g = game();
    castReading(g, '1');
    g.passAll();
    g.act(0).arrange({ top: ['a', 'w'], other: ['b', 'c'] });
    g.act(0).accept();
    g.expect.handSize(0, 0);
    expect(g.state.seats[0]?.library[0]).toBe(g.id('a'));
  });

  test('the reveal may be declined', () => {
    const g = game();
    castReading(g, '1');
    g.passAll();
    g.act(0).arrange({ top: ['w'], other: ['a', 'b', 'c'] });
    g.act(0).decline();
    g.expect.handSize(0, 0);
    expect(g.state.seats[0]?.library[0]).toBe(g.id('w'));
  });
});

describe('chapter II: a planeswalker card with mana value 6 or less from the hand', () => {
  test('mana value 6: put onto the battlefield; mana value 7 stays', () => {
    const g = table((b) =>
      b
        .hand(SAGA, SIX, SEVEN)
        .battlefield(...PLAINS)
        .library(...FILLER),
    );
    castReading(g, '2');
    g.passAll();
    g.act(0).accept();
    g.expect.zone(SIX, 'battlefield', { seat: 0 });
    g.expect.zone(SEVEN, 'hand', { seat: 0 });
  });

  test('declined: nothing moves', () => {
    const g = table((b) =>
      b
        .hand(SAGA, SIX)
        .battlefield(...PLAINS)
        .library(...FILLER),
    );
    castReading(g, '2');
    g.passAll();
    g.act(0).decline();
    g.expect.zone(SIX, 'hand', { seat: 0 });
  });
});

describe('chapter III: loyalty abilities of your planeswalkers twice this turn', () => {
  test('twice on a planeswalker, a third refused, and twice on one cast later; once the next turn', () => {
    const g = table((b) =>
      b
        .hand(SAGA, LATE)
        .battlefield(SIX, ...PLAINS)
        .library(...FILLER),
    );
    castReading(g, '3');
    g.passAll();
    g.expect.zone(SAGA, 'graveyard', { seat: 0 });
    g.act(0).activate(SIX, { ability: 0 });
    g.passAll();
    g.act(0).activate(SIX, { ability: 1 });
    g.passAll();
    g.expect.illegal(0, { activate: SIX, ability: 0 });
    g.act(0).cast(LATE, { pay: true });
    g.passAll();
    g.act(0).activate(LATE, { ability: 0 });
    g.passAll();
    g.act(0).activate(LATE, { ability: 0 });
    g.passAll();
    g.expect.illegal(0, { activate: LATE, ability: 0 });
    g.advanceTo('precombatMain', { turn: 'next' });
    g.advanceTo('precombatMain', { turn: 'next' });
    g.advanceTo('precombatMain', { turn: 'next' });
    expect(g.state.turn.activeSeat).toBe(0);
    g.act(0).activate(SIX, { ability: 0 });
    g.passAll();
    g.expect.illegal(0, { activate: SIX, ability: 0 });
  });
});

describe('the grammar reads only the whole wording (SYNTHETIC lines)', () => {
  test('"scry N, then you may reveal ..." in a trigger: the "you may" is the reveal\'s alone', () => {
    const [ability] = readAll(
      'When ~ enters, scry 2, then you may reveal the top card of your library. If a creature card is revealed this way, draw a card.',
      'creature',
    ).abilities;
    expect(ability).toMatchObject({
      kind: 'triggered',
      effect: {
        kind: 'sequence',
        effects: [
          { kind: 'scry', count: 2 },
          { kind: 'may', effect: { kind: 'revealTop' } },
        ],
      },
    });
    expect(ability).not.toHaveProperty('optional');
  });

  test('a "you may" of the whole trigger is still the ability\'s own', () => {
    const [ability] = readAll(
      'Whenever you scry, you may reveal the top card of your library. If a land card is revealed this way, put it onto the battlefield tapped.',
      'creature',
    ).abilities;
    expect(ability).toMatchObject({ kind: 'triggered', optional: true });
  });

  test('the permission for planeswalkers: other numbers, durations and players are not read', () => {
    for (const line of [
      'When ~ enters, you may activate the loyalty abilities of planeswalkers you control three times this turn rather than only once.',
      'When ~ enters, you may activate the loyalty abilities of planeswalkers you control twice each turn rather than only once.',
      'When ~ enters, you may activate the loyalty abilities of planeswalkers your opponents control twice this turn rather than only once.',
    ]) {
      expect(dropped(line, 'creature').text).toBe(line);
    }
  });

  test('without "you may" the permission is not read', () => {
    const line =
      'When ~ enters, activate the loyalty abilities of planeswalkers you control twice this turn rather than only once.';
    expect(dropped(line, 'creature').reason).toBe('notRunnable');
  });
});
