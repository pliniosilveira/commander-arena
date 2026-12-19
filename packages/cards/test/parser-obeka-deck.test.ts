// Issue 1130 (Obeka deck): the grammar of the lines that blocked the deck. The REAL lines are the Oracle text of the cards (the golden corpus holds them); the others are near misses the
// grammar must not read.
import { describe, expect, test } from 'vitest';
import { read, withoutFeature } from './parser-p5-helpers';

const TYRANT =
  'At the beginning of your upkeep, each player loses 1 life. Put a +1/+1 counter on this creature for each 1 life lost this way.';

describe('Blood Tyrant: "for each 1 life lost this way" (CR 119.3, 608.2c)', () => {
  test('the real line: the loss, then counters for the life lost', () => {
    const parsed = read(TYRANT, 'creature');
    expect(parsed.unparsed).toEqual([]);
    expect(parsed.abilities).toEqual([
      {
        kind: 'triggered',
        trigger: { kind: 'upkeep', whose: 'you' },
        effect: {
          kind: 'sequence',
          effects: [
            { kind: 'loseLife', player: { kind: 'eachPlayer' }, amount: 1 },
            {
              kind: 'addCounters',
              objects: { kind: 'this' },
              counter: '+1/+1',
              count: { kind: 'lifeLostThisWay' },
            },
          ],
        },
      },
    ]);
  });

  test('without the engine feature the line is flagged, not half run', () => {
    const first = withoutFeature('amount:lifeLostThisWay', TYRANT, 'creature');
    expect(first.reason).toBe('notRunnable');
  });

  test.each([
    [
      'no loss before it',
      'At the beginning of your upkeep, put a +1/+1 counter on this creature for each 1 life lost this way.',
    ],
    ['two life', TYRANT.replace('each 1 life', 'each 2 life')],
  ])('not read: %s', (_name, text) => {
    const parsed = read(text, 'creature');
    expect(parsed.abilities).toEqual([]);
    expect(parsed.unparsed).toHaveLength(1);
  });
});

const OBEKA =
  'Whenever Obeka deals combat damage to a player, you get that many additional upkeep steps after this phase.';

describe('Obeka, Splitter of Seconds: "you get that many additional upkeep steps after this phase" (CR 500.10, 500.11)', () => {
  test('the real line: added upkeep steps, as many as the combat damage', () => {
    const parsed = read(OBEKA.replace('Obeka', '~'), 'creature');
    expect(parsed.unparsed).toEqual([]);
    expect(parsed.abilities).toEqual([
      {
        kind: 'triggered',
        trigger: { kind: 'dealsCombatDamage', what: { kind: 'this' }, to: 'player' },
        effect: {
          kind: 'extraBeginningPhase',
          upkeepOnly: true,
          count: { kind: 'triggerDamage' },
        },
      },
    ]);
  });

  test('without the engine feature the line is flagged, not half run', () => {
    const first = withoutFeature('effect:extraBeginningPhase', OBEKA.replace('Obeka', '~'));
    expect(first.reason).toBe('notRunnable');
  });

  test.each([
    [
      'an attack trigger',
      'Whenever ~ attacks, you get that many additional upkeep steps after this phase.',
    ],
    ['a draw step', OBEKA.replace('Obeka', '~').replace('upkeep steps', 'draw steps')],
    ['after this turn', OBEKA.replace('Obeka', '~').replace('this phase', 'this turn')],
  ])('not read: %s', (_name, text) => {
    const parsed = read(text, 'creature');
    expect(parsed.abilities).toEqual([]);
    expect(parsed.unparsed).toHaveLength(1);
  });
});

const PRODDER =
  "At the beginning of your upkeep, reveal the top card of your library. Any opponent may have you put that card into your graveyard. If a player does, this creature deals damage to that player equal to that card's mana value. Otherwise, put that card into your hand.";

describe('Sin Prodder: "Any opponent may have you put that card into your graveyard" (CR 701.20a, 101.4, 608.2d)', () => {
  test('the real line: one upkeep trigger with the engine’s revealTopAnyOpponentMay', () => {
    const parsed = read(PRODDER, 'creature');
    expect(parsed.unparsed).toEqual([]);
    expect(parsed.abilities).toEqual([
      {
        kind: 'triggered',
        trigger: { kind: 'upkeep', whose: 'you' },
        effect: { kind: 'revealTopAnyOpponentMay' },
      },
    ]);
  });

  test('without the engine feature the line is flagged, not half run', () => {
    const first = withoutFeature('effect:revealTopAnyOpponentMay', PRODDER);
    expect(first.reason).toBe('notRunnable');
    expect(first.needs).toContain('effect:revealTopAnyOpponentMay');
  });

  test.each([
    ['any player', PRODDER.replace('Any opponent', 'Any player')],
    ['two cards', PRODDER.replace('top card', 'top two cards')],
    ['power', PRODDER.replace('mana value', 'power')],
    ['exile', PRODDER.replace('into your graveyard', 'into exile')],
    ['one sentence missing', PRODDER.replace(/ Otherwise, put that card into your hand\./u, '')],
    ['extra instruction', PRODDER.replace('into your hand.', 'into your hand and draw a card.')],
  ])('not read: %s', (_name, text) => {
    const parsed = read(text, 'creature');
    expect(parsed.abilities).toEqual([]);
    expect(parsed.unparsed).toHaveLength(1);
  });
});
