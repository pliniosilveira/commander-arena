// Ryan Sinclair (the real card of the golden corpus): "Whenever Ryan attacks, exile cards from the top of your library until you exile a nonland card. You may cast the exiled card without
// paying its mana cost if it's a spell with mana value less than or equal to Ryan's power. Put the exiled cards not cast this way on the bottom of your library in a random order." Pins
// CR 608.2g (cast as the ability resolves) and 401.4.
import { scenario } from '@commander-arena/engine/testing';
import { describe, expect, test } from 'vitest';
import { real, synthetic } from './play-paradox-helpers';

const RYAN = real('Ryan Sinclair');
const PUP = synthetic('SYNTHETIC Pup', { manaCost: ['1'], power: 1, toughness: 1 });
const WURM = synthetic('SYNTHETIC Wurm', { manaCost: ['5'], power: 5, toughness: 5 });

function game(top: string) {
  let b = scenario({ seats: 3 });
  for (const c of [RYAN, PUP, WURM]) b = b.define(c);
  b = b.seat(0).battlefield(RYAN.name).library('Forest', top, 'Island');
  b = b.seat(1).library('Forest');
  b = b.seat(2).library('Forest');
  const g = b.at('precombatMain', { active: 0 }).build();
  g.advanceTo('declareAttackers');
  g.act(0).attack([RYAN.name], { player: 1 });
  g.passAll();
  return g;
}

describe('Ryan Sinclair', () => {
  test('a card of mana value up to his power may be cast; the others go to the bottom', () => {
    const g = game(PUP.name);
    g.act(0).accept();
    g.passAll();
    g.expect.zone(PUP.name, 'battlefield');
    expect(g.state.seats[0]?.library).toHaveLength(2);
    g.expect.invariants();
  });

  test('declining puts the card with the rest, not into the hand', () => {
    const g = game(PUP.name);
    g.act(0).decline();
    g.passAll();
    expect(g.state.seats[0]?.hand).toHaveLength(0);
    expect(g.state.seats[0]?.library).toHaveLength(3);
    g.expect.invariants();
  });

  test('a more expensive card is not offered', () => {
    const g = game(WURM.name);
    expect(g.state.pending?.kind).not.toBe('confirmOptional');
    expect(g.state.seats[0]?.library).toHaveLength(3);
    expect(g.state.seats[0]?.hand).toHaveLength(0);
  });
});
