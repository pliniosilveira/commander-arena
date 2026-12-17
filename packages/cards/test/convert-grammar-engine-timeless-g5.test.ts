// Parsed text is only worth something if the engine runs it as written. This test imports a SYNTHETIC card through the grammar, defines it in an engine scenario and plays it through
// applyAction: "{R}, {T}, Discard a card: ~ deals damage to target creature equal to the discarded card's mana value" (CR 602.2b, 701.9a, 202.3, 608.2h). The name starts with
// "SYNTHETIC"; the wording is that of the real card of the Timeless Wisdom slice, with its name replaced by ~. No real card's text is claimed.
import { validateCard } from '@commander-arena/engine';
import { scenario } from '@commander-arena/engine/testing';
import { describe, expect, test } from 'vitest';
import { parsed } from './convert-grammar-helpers';

const pinger = parsed(
  'SYNTHETIC Parsed Discard Pinger',
  'Creature — Human Wizard',
  '{R}, {T}, Discard a card: ~ deals damage to target creature equal to the discarded card’s mana value.',
  { manaCost: '{2}{R}', colors: ['R'], power: '1', toughness: '1' },
);
const wall = parsed('SYNTHETIC Parsed Big Wall', 'Creature — Wall', '', {
  manaCost: '{3}',
  power: '0',
  toughness: '9',
});

describe('"Discard a card: ~ deals damage to target creature equal to the discarded card’s mana value."', () => {
  test('the card is valid', () => {
    expect(validateCard(pinger)).toEqual([]);
  });

  const game = (...hand: string[]) =>
    scenario()
      .seat(0)
      .define(pinger)
      .battlefield(pinger.name, 'Mountain')
      .hand(...hand)
      .seat(1)
      .define(wall)
      .battlefield(wall.name)
      .build();

  test('the damage is the mana value of the card discarded', () => {
    const g = game('Lightning Bolt');
    g.act(0).activate(pinger.name, { targets: [wall.name] });
    g.act(0).payAuto();
    g.passAll();
    g.expect.damage(wall.name, 1);
  });

  test('a land discarded deals no damage', () => {
    const g = game('Forest');
    g.act(0).activate(pinger.name, { targets: [wall.name] });
    g.act(0).payAuto();
    g.passAll();
    g.expect.damage(wall.name, 0);
  });
});
