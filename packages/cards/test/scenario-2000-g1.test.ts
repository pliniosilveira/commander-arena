// Cards of the last top 2,000 group 1 (casting restrictions, costs, spell control, extra turns), read from their real Oracle text and run by the engine.
import { type ScenarioGame, scenario } from '@commander-arena/engine/testing';
import { describe, test } from 'vitest';
import { real } from './agatha-helpers';

const ISLANDS = Array.from({ length: 10 }, () => 'Island');

function withLibraries(seats: 2 | 3 | 4 = 3) {
  const b = scenario({ seats });
  for (let s = 0; s < seats; s += 1) b.seat(s).library(...ISLANDS);
  return b;
}

// CR 701.6 (Counter), 614.1a ("instead"), 118.12a: Stubborn Denial.
describe('Stubborn Denial', () => {
  const DENIAL = real('Stubborn Denial');

  function cast(ferocious: boolean): ScenarioGame {
    const b = withLibraries().define(DENIAL);
    b.seat(0).hand(DENIAL.name).battlefield('Island');
    if (ferocious) b.seat(0).battlefield('Yargle, Glutton of Urborg');
    b.seat(1).hand('Divination').battlefield('Island', { count: 4 });
    const g = b.at('precombatMain', { active: 1, turn: 4 }).build();
    g.act(1).cast('Divination', { pay: true });
    g.act(1).pass();
    g.act(2).pass();
    g.act(0).cast(DENIAL.name, { targets: ['Divination'], pay: true });
    g.act(0).pass();
    g.act(1).pass();
    g.act(2).pass();
    return g;
  }

  test('without ferocious, the controller of the spell may pay {1}', () => {
    const g = cast(false);
    g.act(1).accept();
    g.act(1).payAuto();
    g.expect.zone('Divination', 'stack');
  });

  test('with ferocious, the spell is countered and nothing is asked', () => {
    const g = cast(true);
    g.expect.zone('Divination', 'graveyard');
    g.expect.invariants();
  });
});
