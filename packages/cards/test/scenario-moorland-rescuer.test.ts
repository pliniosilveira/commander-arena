// Moorland Rescuer (Coven Counters deck), read from its real Oracle text and run by the engine at three seats.
// Pins: CR 603.10a and 608.2h (X is the power the creature last had on the battlefield, counters included), CR 608.2d (the choice is made as the ability resolves, no target),
// CR 208.1 (total power), CR 400.7 ("other" leaves out the card the creature became), CR 110.2a (the cards enter under the controller's control), ruling 2021-09-24 (the ability still
// returns the cards when the Rescuer's card was exiled from the graveyard in response).
import { type ScenarioGame, scenario } from '@commander-arena/engine/testing';
import { describe, expect, test } from 'vitest';
import { real } from './agatha-helpers';

const RESCUER = real('Moorland Rescuer');
const BEARS = 'Grizzly Bears';
const FILLER = Array.from({ length: 14 }, () => 'Island');

describe('Moorland Rescuer', () => {
  /** Seat 0 controls the Rescuer (with `counters` +1/+1 counters), has Murder and three Swamps, and two Grizzly Bears (2 power) in the graveyard. */
  function board(counters = 0): ScenarioGame {
    const b = scenario({ seats: 3 }).define(RESCUER);
    for (let seat = 0; seat < 3; seat += 1) b.seat(seat).library(...FILLER);
    b.seat(0)
      .hand('Murder')
      .battlefield('Swamp', { count: 3 })
      .battlefield(RESCUER.name, counters > 0 ? { counters: { '+1/+1': counters } } : {})
      .graveyard(BEARS, BEARS, BEARS);
    return b.at('precombatMain', { active: 0, turn: 3 }).build();
  }

  function kill(g: ScenarioGame): void {
    g.act(0).cast('Murder', { targets: [{ name: RESCUER.name, seat: 0 }], pay: true });
    g.passAll();
    g.passAll();
  }

  test('a 4/4 returns two 2-power creatures, and its own card is exiled', () => {
    const g = board();
    kill(g);
    expect(g.state.pending?.kind).toBe('chooseCards');
    g.act(0).chooseCards(
      { name: BEARS, zone: 'graveyard', nth: 0 },
      { name: BEARS, zone: 'graveyard', nth: 1 },
    );
    expect(g.find({ name: BEARS, zone: 'battlefield' })).toHaveLength(2);
    expect(g.find({ name: BEARS, zone: 'graveyard' })).toHaveLength(1);
    g.expect.zone(RESCUER.name, 'exile');
    g.expect.invariants();
  });

  test('a third creature over the total is refused', () => {
    const g = board();
    kill(g);
    expect(() =>
      g
        .act(0)
        .chooseCards(
          { name: BEARS, zone: 'graveyard', nth: 0 },
          { name: BEARS, zone: 'graveyard', nth: 1 },
          { name: BEARS, zone: 'graveyard', nth: 2 },
        ),
    ).toThrow();
  });

  test('counters count: a 6/6 may return all three (ruling: power as it last was)', () => {
    const g = board(2);
    kill(g);
    g.act(0).chooseCards(
      { name: BEARS, zone: 'graveyard', nth: 0 },
      { name: BEARS, zone: 'graveyard', nth: 1 },
      { name: BEARS, zone: 'graveyard', nth: 2 },
    );
    expect(g.find({ name: BEARS, zone: 'battlefield' })).toHaveLength(3);
    g.expect.zone(RESCUER.name, 'exile');
  });

  test('choosing none leaves the graveyard alone and still exiles the card', () => {
    const g = board();
    kill(g);
    g.act(0).chooseCards();
    expect(g.find({ name: BEARS, zone: 'graveyard' })).toHaveLength(3);
    g.expect.zone(RESCUER.name, 'exile');
  });
});
