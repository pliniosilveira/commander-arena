// "You may cast this card from your graveyard as long as you control a black or green permanent." (Marang River Prowler, deck support issue 196; CR 611.3a, 113.6b, 105.1, 105.2):
// colors joined with "or" before a noun mean at least one of them. The card name is SYNTHETIC; the sentence is the real wording.
import { scenario } from '@commander-arena/engine/testing';
import { describe, expect, test } from 'vitest';
import { parsed } from './convert-grammar-helpers';

const PROWLER = parsed(
  'SYNTHETIC Parsed River Prowler',
  'Creature — Human Rogue',
  'You may cast this card from your graveyard as long as you control a black or green permanent.',
  { manaCost: '{2}{U}', colors: ['U'], power: '3', toughness: '5' },
);
const BLACK = 'Typhoid Rats';
const GREEN = 'Llanowar Elves';
const RED = 'Raging Goblin';

function game(permanent: string | undefined) {
  const b = scenario()
    .define(PROWLER)
    .seat(0)
    .graveyard(PROWLER.name)
    .battlefield('Island', { count: 3 });
  return (permanent === undefined ? b : b.battlefield(permanent))
    .at('precombatMain', { active: 0 })
    .build();
}

describe('"as long as you control a black or green permanent"', () => {
  test('a black permanent allows the cast from the graveyard', () => {
    const g = game(BLACK);
    g.act(0).cast(PROWLER.name, { pay: true });
    g.passAll();
    g.expect.zone(PROWLER.name, 'battlefield', { seat: 0 });
    g.expect.invariants();
  });

  test('a green permanent allows it too', () => {
    const g = game(GREEN);
    g.act(0).cast(PROWLER.name, { pay: true });
    g.passAll();
    g.expect.zone(PROWLER.name, 'battlefield', { seat: 0 });
  });

  test('a permanent of another color, or none, does not', () => {
    expect(() => game(RED).act(0).cast(PROWLER.name, { pay: true })).toThrow();
    expect(() => game(undefined).act(0).cast(PROWLER.name, { pay: true })).toThrow();
  });
});
