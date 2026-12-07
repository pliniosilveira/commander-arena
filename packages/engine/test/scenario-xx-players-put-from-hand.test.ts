// "Each player may put a land card from their hand onto the battlefield, then each opponent who didn't draws a card" (Kynaios and Tiro of Meletis): `eachPlayerMayPutFromHand`
// and `actedThisWay` `put` with `didnt`. Pins: CR 101.4 (players choose in turn order), CR 608.2d (the choice, "may"), CR 603.6a (the lands enter together),
// CR 110.2a (each under its owner's control), CR 608.2c (who did and who didn't). The card is SYNTHETIC; defined here.
import { describe, expect, test } from 'vitest';
import { scenario } from '../src/testing/index';
import { singleFaceCard } from './dsl-helpers';

const SPELL = 'SYNTHETIC Land Offer';
const FOREST = 'Forest';
const ISLAND = 'Island';
const BEARS = 'Grizzly Bears';

const CARD = singleFaceCard({
  name: SPELL,
  manaCost: ['G'],
  types: ['sorcery'],
  colors: ['G'],
  colorIdentity: ['G'],
  oracleText:
    "Each player may put a land card from their hand onto the battlefield, then each opponent who didn't draws a card.",
  spell: {
    effect: {
      kind: 'sequence',
      effects: [
        {
          kind: 'eachPlayerMayPutFromHand',
          players: { kind: 'eachPlayer' },
          filter: { zone: 'hand', types: ['land'], controller: 'you' },
        },
        {
          kind: 'draw',
          player: {
            kind: 'actedThisWay',
            act: 'put',
            didnt: true,
            of: { kind: 'eachOpponent' },
          },
          count: 1,
        },
      ],
    },
  },
});

/** Seat 0 casts; seats 1 and 2 hold the given hands and have a card to draw. */
const board = (hands: readonly (readonly string[])[], active = 0) => {
  const b = scenario({ seats: 3 }).define(CARD);
  b.seat(active)
    .hand(SPELL, ...(hands[0] ?? []))
    .pool('G');
  for (const offset of [1, 2]) {
    const seat = (active + offset) % 3;
    b.seat(seat)
      .hand(...(hands[offset] ?? []))
      .library(BEARS);
  }
  return b.at('precombatMain', { active }).build();
};

describe('each player may put a land card from their hand onto the battlefield (CR 101.4, 608.2d)', () => {
  test('the players choose in turn order, and the lands enter together under their owners', () => {
    const g = board([[FOREST], [ISLAND], [FOREST]]);
    g.act(0).cast(SPELL, { pay: true });
    g.passAll();
    g.expect.pending('chooseCards', 0);
    g.act(0).chooseCards({ name: FOREST, seat: 0 });
    // Nothing has entered yet: the choices are held until the last player has chosen (CR 603.6a).
    g.expect.zone(FOREST, 'hand', { seat: 0 });
    g.expect.pending('chooseCards', 1);
    g.act(1).chooseCards({ name: ISLAND, seat: 1 });
    g.expect.pending('chooseCards', 2);
    g.act(2).chooseCards({ name: FOREST, seat: 2 });
    g.expect.zone(FOREST, 'battlefield', { seat: 0 });
    g.expect.zone(ISLAND, 'battlefield', { seat: 1 });
    g.expect.zone(FOREST, 'battlefield', { seat: 2 });
    // Everybody put one: nobody drew.
    g.expect.handSize(1, 0);
    g.expect.handSize(2, 0);
    g.expect.invariants();
  });

  test('each opponent who put no land draws a card, whether they chose none or had none', () => {
    const g = board([[FOREST], [ISLAND], [BEARS]]);
    g.act(0).cast(SPELL, { pay: true });
    g.passAll();
    g.act(0).chooseCards({ name: FOREST, seat: 0 });
    // Seat 1 declines the land it could put (the choice is a "may").
    g.act(1).chooseCards();
    // Seat 2 has no land card in hand: nothing is asked and the effect goes on.
    g.expect.zone(FOREST, 'battlefield', { seat: 0 });
    g.expect.zone(ISLAND, 'hand', { seat: 1 });
    g.expect.handSize(1, 2);
    g.expect.handSize(2, 2);
    g.expect.invariants();
  });

  test('the controller who put nothing does not draw: only opponents are told from the ones who did', () => {
    const g = board([[], [ISLAND], [FOREST]]);
    g.act(0).cast(SPELL, { pay: true });
    g.passAll();
    g.act(1).chooseCards({ name: ISLAND, seat: 1 });
    g.act(2).chooseCards({ name: FOREST, seat: 2 });
    g.expect.handSize(0, 0);
    g.expect.handSize(1, 0);
    g.expect.handSize(2, 0);
  });

  test('with the active seat last, the order wraps from that seat', () => {
    const g = board([[FOREST], [ISLAND], [BEARS]], 2);
    g.act(2).cast(SPELL, { pay: true });
    g.passAll();
    g.expect.pending('chooseCards', 2);
    g.act(2).chooseCards({ name: FOREST, seat: 2 });
    g.expect.pending('chooseCards', 0);
    g.act(0).chooseCards({ name: ISLAND, seat: 0 });
    g.expect.zone(FOREST, 'battlefield', { seat: 2 });
    g.expect.zone(ISLAND, 'battlefield', { seat: 0 });
    // Seat 1 had no land card to put, so it draws (its hand of one Bears and the card drawn).
    g.expect.handSize(1, 2);
    expect(g.state.stack).toHaveLength(0);
  });
});
