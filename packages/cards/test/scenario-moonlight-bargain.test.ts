// Nature's Vengeance deck (issue 208): Moonlight Bargain read from its real Oracle text and run by the engine at three seats. "Look at the top five cards of your library. For each card,
// put that card into your graveyard unless you pay 2 life. Then put the rest into your hand."
// Pins: CR 701.20e (the cards are looked at by their controller alone), CR 119.4 (life is paid only while the life total is at least the amount), CR 119.3 (each payment is a loss of
// life of its own), CR 608.2c (the cards not paid for go to the graveyard, then the rest go into the hand), CR 401.2 (a library of fewer cards is looked at in full).
import { scenario } from '@commander-arena/engine/testing';
import { describe, expect, test } from 'vitest';
import { real } from './agatha-helpers';

const BARGAIN = real('Moonlight Bargain');
const TOP = ['Grizzly Bears', 'Giant Spider', 'Llanowar Elves', 'Serra Angel', 'Sol Ring'];

const build = (life: number, library: readonly string[]) =>
  scenario({ seats: 3 })
    .define(BARGAIN)
    .seat(0)
    .life(life)
    .hand(BARGAIN.name)
    .battlefield('Swamp', { count: 5 })
    .library(...library)
    .seat(1)
    .library('Island', 'Island')
    .seat(2)
    .library('Island', 'Island')
    .at('precombatMain', { active: 0, turn: 3 })
    .build();

describe('Moonlight Bargain', () => {
  test('the lowering is a look at the top five, each card kept paid for with 2 life, the rest into the graveyard', () => {
    expect(BARGAIN.faces[0]?.spell?.effect).toEqual({
      kind: 'lookAtTop',
      count: 5,
      take: { filter: {}, max: 5, to: 'hand', hidden: true, payLife: 2 },
      rest: 'graveyard',
    });
  });

  test('keeping two cards costs 4 life, the other three go into the graveyard, and nobody else sees the cards', () => {
    const g = build(20, [...TOP, 'Island']);
    g.act(0).cast(BARGAIN.name, { pay: true });
    g.passAll();
    expect(g.view(0).pendingCards?.map((c) => c.name)).toEqual(TOP);
    expect(g.view(1).pendingCards).toBeUndefined();
    expect(g.view(2).pendingCards).toBeUndefined();
    g.act(0).chooseCards('Serra Angel', 'Sol Ring');
    g.expect.life(0, 16);
    g.expect.life(1, 40);
    g.expect.life(2, 40);
    g.expect.zone('Serra Angel', 'hand', { seat: 0 });
    g.expect.zone('Sol Ring', 'hand', { seat: 0 });
    for (const name of ['Grizzly Bears', 'Giant Spider', 'Llanowar Elves']) {
      g.expect.zone(name, 'graveyard', { seat: 0 });
    }
    g.expect.zone('Island', 'library', { seat: 0 });
    g.expect.invariants();
  });

  test('keeping none costs nothing and all five go into the graveyard', () => {
    const g = build(20, [...TOP, 'Island']);
    g.act(0).cast(BARGAIN.name, { pay: true });
    g.passAll();
    g.act(0).chooseCards();
    g.expect.life(0, 20);
    for (const name of TOP) g.expect.zone(name, 'graveyard', { seat: 0 });
    g.expect.invariants();
  });

  test('with 3 life only one card can be paid for (CR 119.4)', () => {
    const g = build(3, [...TOP, 'Island']);
    g.act(0).cast(BARGAIN.name, { pay: true });
    g.passAll();
    g.act(0).chooseCards('Sol Ring');
    g.expect.life(0, 1);
    g.expect.zone('Sol Ring', 'hand', { seat: 0 });
    g.expect.zone('Serra Angel', 'graveyard', { seat: 0 });
    g.expect.invariants();
  });
});
