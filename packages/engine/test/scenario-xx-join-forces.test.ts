// Join forces and a counter that puts the spell on the bottom of a library. Pins: CR 207.2c (join forces is an ability word), CR 118.3 (a player who can pay nothing is
// not asked), CR 605.3a (mana abilities while paying), CR 608.2c (the total is the X of what follows), CR 701.6a and 614.1a (a countered spell goes to the bottom
// instead of a graveyard). Rulings of Spell Crumple (2011-09-22): a spell that can't be countered stays where it is, and the countering spell still goes to the bottom.
// All cards are SYNTHETIC (src/cards/fixtures/synthetic-join-forces.ts).
import { describe, expect, test } from 'vitest';
import { scenario } from '../src/testing/index';

const STUDY = 'SYNTHETIC Shared Study';
const ROT = 'SYNTHETIC Shared Rot';
const CRUMPLE = 'SYNTHETIC Crumple';
const LIBRARY = ['Island', 'Island', 'Island', 'Island', 'Island', 'Island'] as const;

function table() {
  return scenario({ seats: 3 })
    .seat(0)
    .hand(STUDY, ROT)
    .battlefield('Island', 'Island', 'Swamp', 'Island')
    .library(...LIBRARY)
    .seat(1)
    .battlefield('Island', 'Island')
    .library(...LIBRARY)
    .seat(2)
    .library(...LIBRARY)
    .build();
}

describe('join forces', () => {
  test('each player is asked in turn order from the caster, and each draws the total', () => {
    const g = table();
    g.act(0).cast(STUDY).pay();
    g.passAll();
    expect(g.state.pending).toMatchObject({
      kind: 'chooseX',
      seat: 0,
      purpose: 'payAnyAmount',
      sharedBy: 0,
      min: 0,
      max: 3,
    });
    g.act(0).chooseX(1);
    g.act(0).payAuto();
    expect(g.state.pending).toMatchObject({ kind: 'chooseX', seat: 1, sharedBy: 0, max: 2 });
    g.act(1).chooseX(2);
    g.act(1).payAuto();
    // Seat 2 has no mana, so is not asked.
    g.expect.handSize(0, 4);
    g.expect.handSize(1, 3);
    g.expect.handSize(2, 3);
    g.expect.stack([]);
  });

  test('the third seat is asked after the second and its mana counts', () => {
    const g = scenario({ seats: 3 })
      .seat(0)
      .hand(STUDY)
      .battlefield('Island')
      .library(...LIBRARY)
      .seat(1)
      .library(...LIBRARY)
      .seat(2)
      .battlefield('Island', 'Island')
      .library(...LIBRARY)
      .build();
    g.act(0).cast(STUDY).pay();
    g.passAll();
    expect(g.state.pending).toMatchObject({ kind: 'chooseX', seat: 2, max: 2 });
    g.act(2).chooseX(2);
    g.act(2).payAuto();
    for (const seat of [0, 1, 2] as const) g.expect.handSize(seat, 2);
  });

  test('paying nothing, or backing out of the payment, adds nothing and the others are still asked', () => {
    const g = table();
    g.act(0).cast(STUDY).pay();
    g.passAll();
    g.act(0).chooseX(0);
    g.act(1).chooseX(2);
    g.act(1).cancel();
    g.expect.handSize(0, 1);
    g.expect.handSize(1, 0);
    g.expect.stack([]);
  });

  test('a player who leaves the game while asked is skipped', () => {
    const g = table();
    g.act(0).cast(STUDY).pay();
    g.passAll();
    g.act(0).chooseX(1);
    g.act(0).payAuto();
    g.act(1).concede();
    g.expect.handSize(0, 2);
    g.expect.handSize(2, 1);
    g.expect.stack([]);
  });

  test('mill: each player mills the total', () => {
    const g = table();
    g.act(0).cast(ROT).pay();
    g.passAll();
    g.act(0).chooseX(2);
    g.act(0).payAuto();
    g.act(1).chooseX(1);
    g.act(1).payAuto();
    for (const seat of [1, 2] as const) expect(g.state.seats[seat]?.graveyard).toHaveLength(3);
    // The caster's graveyard also holds the spell.
    expect(g.state.seats[0]?.graveyard).toHaveLength(4);
  });
});

describe('a counter that puts the spell on the bottom of its library', () => {
  function duel(spell: string) {
    return scenario({ seats: 3 })
      .seat(0)
      .hand(spell)
      .battlefield('Forest', 'Forest', 'Mountain')
      .seat(1)
      .battlefield('Grizzly Bears')
      .seat(2)
      .hand(CRUMPLE)
      .battlefield('Island', 'Island', 'Island')
      .library('Island')
      .build();
  }

  /** Seat 0 casts `spell` and seat 2 answers it with the counter, which resolves first. */
  function answered(spell: string) {
    const g = duel(spell);
    const cast = g.act(0).cast(spell);
    if (spell === 'Lightning Bolt') cast.targets(['Grizzly Bears']).pay();
    else cast.pay();
    g.pass(0);
    g.pass(1);
    g.act(2).cast(CRUMPLE).targets([spell]).pay();
    g.pass(2);
    g.pass(0);
    g.pass(1);
    return g;
  }

  test('the countered spell and the counter go to the bottom of their owners libraries', () => {
    const g = answered('Lightning Bolt');
    g.expect.stack([]);
    expect(g.state.seats[0]?.graveyard).toHaveLength(0);
    g.expect.zone('Lightning Bolt', 'library', { seat: 0 });
    g.expect.zone(CRUMPLE, 'library', { seat: 2 });
    const bottom = g.state.seats[2]?.library.at(-1);
    expect(bottom === undefined ? '' : g.state.objects[bottom]?.zone).toBe('library');
  });

  test('a spell that can’t be countered stays, and the counter still goes to the bottom', () => {
    const g = answered('SYNTHETIC Stubborn Insight');
    g.expect.stack(['SYNTHETIC Stubborn Insight']);
    g.expect.zone(CRUMPLE, 'library', { seat: 2 });
    g.passAll();
    expect(g.state.seats[0]?.graveyard).toHaveLength(1);
  });
});
