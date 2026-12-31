// "~ deals damage to target player equal to the number of cards in that player's hand." (Runeflare Trap, Sudden Impact, Toil // Trouble, Storm Seeker, Gaze of Adamaro; CR 402.1, 115.1,
// 120.3): the damage is the size of the hand of the one player the spell targets, counted as it resolves. SYNTHETIC cards with the real wording, played through applyAction.
import { validateCard } from '@commander-arena/engine';
import { scenario } from '@commander-arena/engine/testing';
import { describe, expect, test } from 'vitest';
import { parsed, parseOnly, spellCard } from './convert-grammar-helpers';

const TEXT = "~ deals damage to target player equal to the number of cards in that player's hand.";
const IMPACT = parsed('SYNTHETIC Hand Impact', 'Sorcery', TEXT, { manaCost: '{R}', colors: ['R'] });

describe('the card is valid', () => {
  test('it passes the card validator', () => {
    expect(validateCard(IMPACT)).toEqual([]);
  });
});

describe('what stays unread, whole', () => {
  test.each([
    "~ deals damage to any target equal to the number of cards in that player's hand.",
    "~ deals damage to target creature equal to the number of cards in that player's hand.",
    "~ deals damage to target player equal to the number of cards in that player's hand plus 1.",
  ])('%s', (text) => {
    expect(parseOnly(spellCard('SYNTHETIC X', text)).support.status, text).not.toBe('supported');
  });
});

describe('in a game', () => {
  const hit = (cardsInHand: number) => {
    const g = scenario()
      .define(IMPACT)
      .seat(0)
      .hand(IMPACT.name)
      .battlefield('Mountain')
      .seat(1)
      .hand(...Array.from({ length: cardsInHand }, () => 'Island'))
      .at('precombatMain', { active: 0, turn: 3 })
      .build();
    g.act(0).cast(IMPACT.name, { pay: true, targets: [{ player: 1 }] });
    g.passAll();
    return g;
  };

  test('the target takes damage equal to the cards in their hand', () => {
    const g = hit(4);
    g.expect.life(1, 36);
    g.expect.invariants();
  });

  test('an empty hand takes none', () => {
    const g = hit(0);
    g.expect.life(1, 40);
    g.expect.invariants();
  });
});
