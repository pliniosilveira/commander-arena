// A spell that helps the player it targets ("Target player draws two cards") goes to the agent itself, not to the
// opponent the player-target scoring ranks first (src/casual-player-help.ts; the AI pilot games aimed Deep Analysis at
// the opponent twice). The text table is SYNTHETIC wording of the shapes read; the game uses the SYNTHETIC fixture
// Deep Study ("Target player draws two cards.") of src/cards/fixtures/synthetic-prismari-g2.ts.
import { scenario } from '@commander-arena/engine/testing';
import { describe, expect, test } from 'vitest';
import { helpsTargetPlayer } from '../src/casual-player-help';
import { answer } from './casual-helpers';

describe('what reads as helping its target player', () => {
  test.each([
    ['Target player draws two cards.', true],
    ['Target player may draw a card.', true],
    ['Target player gains 3 life.', true],
    [
      'Target player gains X life, where X is the greatest power among creatures they control.',
      true,
    ],
    ['Target player creates a Treasure token.', true],
    ['Target player scries 2.', true],
    [
      'Target player may put a card named Kamber into their hand from their library, then shuffle.',
      true,
    ],
    ['Creatures target player controls get +2/+2 until end of turn. Untap them.', true],
    ['Target player draws two cards and loses 2 life.', false],
    ['Target player discards two cards.', false],
    ['Target player loses 1 life and you gain 1 life.', false],
    ['Target player mills three cards.', false],
    ['Target player sacrifices a creature of their choice.', false],
    ["Exile target player's graveyard.", false],
    ['Draw a card.', false],
  ])('%s', (text, helps) => {
    expect(helpsTargetPlayer(text)).toBe(helps);
  });
});

describe('where a helpful player-targeted spell goes', () => {
  test('"Target player draws two cards" targets the agent itself', async () => {
    const g = scenario()
      .seat(0)
      .hand('SYNTHETIC Deep Study')
      .battlefield('Island', 'Island', 'Island', 'Island')
      .library('Plains', 'Plains', 'Plains')
      .seat(1)
      .library('Plains', 'Plains', 'Plains')
      .build();
    g.act(0).cast('SYNTHETIC Deep Study');
    expect(await answer(g)).toEqual({
      kind: 'chooseTargets',
      targets: [expect.objectContaining({ kind: 'player', seat: 0 })],
    });
  });
});
