// "At the beginning of your upkeep, repeat the following process for each opponent in turn order. Reveal the top card of your library. That player may pay life equal to that card's mana
// value. If they do, exile that card. Otherwise, put it into your hand." (CR 701.20a, 119.4, 202.3, 101.4). The first block is the real Oracle text of Protection Racket (the golden corpus
// holds it); the others are near misses the grammar must not read.
import { describe, expect, test } from 'vitest';

import { read, withoutFeature } from './parser-p5-helpers';

const REAL =
  "At the beginning of your upkeep, repeat the following process for each opponent in turn order. Reveal the top card of your library. That player may pay life equal to that card's mana value. If they do, exile that card. Otherwise, put it into your hand.";

describe('Protection Racket (CR 701.20a, 119.4)', () => {
  test('the real text: one upkeep trigger with a revealTopPayLife of each opponent', () => {
    const parsed = read(REAL, 'enchantment');
    expect(parsed.unparsed).toEqual([]);
    expect(parsed.abilities).toEqual([
      {
        kind: 'triggered',
        trigger: { kind: 'upkeep', whose: 'you' },
        effect: { kind: 'revealTopPayLife', players: { kind: 'eachOpponent' } },
      },
    ]);
  });

  test('without the engine feature the line is flagged, not half run', () => {
    const first = withoutFeature('effect:revealTopPayLife', REAL);
    expect(first.reason).toBe('notRunnable');
    expect(first.needs).toContain('effect:revealTopPayLife');
  });

  test.each([
    ['each player', REAL.replace('each opponent', 'each player')],
    ['two cards', REAL.replace('top card', 'top two cards')],
    ['power', REAL.replace('mana value', 'power')],
    ['graveyard', REAL.replace('into your hand', 'into your graveyard')],
    ['one sentence missing', REAL.replace(/ If they do, exile that card\./u, '')],
    ['extra instruction', REAL.replace('into your hand.', 'into your hand and draw a card.')],
  ])('not read: %s', (_name, text) => {
    const parsed = read(text, 'enchantment');
    expect(parsed.abilities).toEqual([]);
    expect(parsed.unparsed).toHaveLength(1);
  });
});
