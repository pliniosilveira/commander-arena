// Gathering Place (issue 1052, the "flying unicorn" deck), read from its real Oracle text and run by the engine at three seats.
// Pins: CR 602.5b (an "Activate only if" restriction is checked as the ability is activated), here two tests joined by "or if": the land entered this turn
// (CR 400.7, read from the turn log) or its controller controls a basic land (CR 205.4c). The colourless ability has no restriction.
import { type ScenarioGame, scenario } from '@commander-arena/engine/testing';
import { describe, expect, test } from 'vitest';
import { real } from './agatha-helpers';

const PLACE = real('Gathering Place');
const FILLER = Array.from({ length: 10 }, () => 'Island');

/** Seat 0 is active in its main phase; `inPlay` puts the land on the battlefield since an earlier turn, otherwise it is in hand. */
function board(options: { inPlay: boolean; basic?: string }): ScenarioGame {
  const b = scenario({ seats: 3 }).define(PLACE);
  for (let seat = 0; seat < 3; seat += 1) b.seat(seat).library(...FILLER);
  if (options.inPlay) b.seat(0).battlefield(PLACE.name);
  else b.seat(0).hand(PLACE.name);
  if (options.basic !== undefined) b.seat(0).battlefield(options.basic);
  return b.at('precombatMain', { active: 0, turn: 3 }).build();
}

describe('Gathering Place', () => {
  test('the turn it enters, it taps for green even without a basic land', () => {
    const g = board({ inPlay: false });
    g.act(0).playLand(PLACE.name);
    g.act(0).tapForMana(PLACE.name, { ability: 1, color: 'G' });
    g.expect.pool(0, { G: 1 });
    g.expect.invariants();
  });

  test('a later turn, with no basic land, only the colourless ability can be activated', () => {
    const g = board({ inPlay: true, basic: 'Command Tower' });
    expect(() => g.act(0).tapForMana(PLACE.name, { ability: 1, color: 'W' })).toThrow();
    g.act(0).tapForMana(PLACE.name, { ability: 0 });
    g.expect.pool(0, { C: 1 });
  });

  test('a later turn, a basic land lets it tap for white', () => {
    const g = board({ inPlay: true, basic: 'Plains' });
    g.act(0).tapForMana(PLACE.name, { ability: 1, color: 'W' });
    g.expect.pool(0, { W: 1 });
  });

  test('a basic land of another player does not count', () => {
    const b = scenario({ seats: 3 }).define(PLACE);
    for (let seat = 0; seat < 3; seat += 1) b.seat(seat).library(...FILLER);
    b.seat(0).battlefield(PLACE.name);
    b.seat(1).battlefield('Forest');
    b.seat(2).battlefield('Plains');
    const g = b.at('precombatMain', { active: 0, turn: 3 }).build();
    expect(() => g.act(0).tapForMana(PLACE.name, { ability: 1, color: 'G' })).toThrow();
  });
});
