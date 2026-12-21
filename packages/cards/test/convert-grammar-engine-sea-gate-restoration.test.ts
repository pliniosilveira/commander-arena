// Sea Gate Restoration // Sea Gate, Reborn (top-1000 commander cards, group G1), the REAL card of the golden corpus imported through the grammar only and played through applyAction.
// "Draw cards equal to the number of cards in your hand plus one. You have no maximum hand size for the rest of the game." The amount is a number of cards in the hand plus a whole number,
// worked out as the instruction runs (the spell itself is on the stack, not in the hand).
// Pins: CR 608.2c (an instruction is carried out in the order written, so the count is read when the draw happens), CR 121.1 (Drawing a card), CR 402.2 (Hand Size: a player has no
// maximum hand size once an effect says so) and CR 514.1 (Cleanup Step: the discard down to the maximum hand size), CR 107.1b (a calculation never gives less than 0).
import { scenario } from '@commander-arena/engine/testing';
import { describe, expect, test } from 'vitest';
import { real } from './agatha-helpers';
import { parsed } from './convert-grammar-helpers';

const GATE = real('Sea Gate Restoration // Sea Gate, Reborn');
const ISLANDS = Array.from({ length: 7 }, () => 'Island');

const build = (hand: readonly string[], seats = 3) => {
  const b = scenario({ seats })
    .define(GATE)
    .seat(0)
    .hand(GATE.name, ...hand)
    .battlefield(...ISLANDS)
    .library('Forest', { count: 12 });
  for (let s = 1; s < seats; s += 1)
    b.seat(s).hand('Plains', 'Plains').library('Island', { count: 3 });
  return b.at('precombatMain', { active: 0 }).build();
};

describe('Sea Gate Restoration', () => {
  test('the grammar reads the draw as the cards in the hand plus one, then no maximum hand size', () => {
    expect(GATE.faces[0]?.spell?.effect).toEqual({
      kind: 'sequence',
      effects: [
        {
          kind: 'draw',
          player: { kind: 'you' },
          count: {
            kind: 'sum',
            of: [{ kind: 'countOf', filter: { zone: 'hand', controller: 'you' } }, 1],
          },
        },
        { kind: 'noMaxHandSizeForGame' },
      ],
    });
  });

  test('with three other cards in hand it draws four: the spell on the stack is not in the hand', () => {
    const g = build(['Plains', 'Plains', 'Plains']);
    g.act(0).cast(GATE.name, { pay: true });
    g.passAll();
    g.expect.handSize(0, 7);
    g.expect.zone(GATE.name, 'graveyard', { seat: 0 });
    g.expect.invariants();
  });

  test('with an empty hand it draws one card', () => {
    const g = build([]);
    g.act(0).cast(GATE.name, { pay: true });
    g.passAll();
    g.expect.handSize(0, 1);
  });

  test('it counts the cards when it resolves, not when it was cast', () => {
    const g = build(['Plains', 'Plains']);
    g.act(0).cast(GATE.name, { pay: true });
    g.passAll();
    g.expect.handSize(0, 3 + 2);
  });

  test('the cards of the other players do not count (three seats)', () => {
    const g = build(['Plains']);
    g.act(0).cast(GATE.name, { pay: true });
    g.passAll();
    g.expect.handSize(0, 3);
    g.expect.handSize(1, 2);
    g.expect.handSize(2, 2);
  });

  test('afterwards the cleanup step discards nothing, however many cards are in hand', () => {
    const g = build(['Plains', 'Plains', 'Plains', 'Plains', 'Plains']);
    g.act(0).cast(GATE.name, { pay: true });
    g.passAll();
    g.expect.handSize(0, 11);
    g.passAll();
    g.expect.noEvent({ kind: 'discarded' });
    expect(g.state.pending?.kind).not.toBe('discard');
    g.expect.handSize(0, 11);
  });
});

describe('a whole number added to a count is read wherever an amount is', () => {
  test('a creature with power and toughness equal to the lands you control plus 1', () => {
    const lander = parsed(
      'SYNTHETIC Plus Lander',
      'Creature — Elemental',
      "~'s power and toughness are each equal to the number of lands you control plus 1.",
      { manaCost: '{G}', power: '*', toughness: '*', colors: ['G'] },
    );
    const g = scenario({ seats: 3 })
      .define(lander)
      .seat(0)
      .battlefield(lander.name)
      .battlefield('Forest', 'Forest', 'Forest')
      .seat(1)
      .battlefield('Forest', 'Forest')
      .at('precombatMain', { active: 0 })
      .build();
    g.expect.pt(lander.name, 4, 4);
  });

  test('a life gain of the creatures you control plus 2', () => {
    const gain = parsed(
      'SYNTHETIC Plus Gain',
      'Sorcery',
      'You gain life equal to the number of creatures you control plus 2.',
      { manaCost: '{W}', colors: ['W'] },
    );
    const g = scenario({ seats: 3 })
      .define(gain)
      .seat(0)
      .hand(gain.name)
      .battlefield('Plains', 'Grizzly Bears', 'Grizzly Bears')
      .seat(1)
      .battlefield('Grizzly Bears')
      .at('precombatMain', { active: 0 })
      .build();
    g.act(0).cast(gain.name, { pay: true });
    g.passAll();
    g.expect.life(0, 44);
  });
});
