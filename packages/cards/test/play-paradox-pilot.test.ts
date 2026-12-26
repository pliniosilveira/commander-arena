// Become the Pilot (the real card of the golden corpus): "Enchant noncommander creature. You control enchanted creature. Enchanted creature gets +2/+2 and can't be blocked unless it's
// attacking its owner or a permanent its owner controls." Pins CR 509.1b.
import { getView } from '@commander-arena/engine';
import { scenario } from '@commander-arena/engine/testing';
import { describe, expect, test } from 'vitest';
import { real, synthetic } from './play-paradox-helpers';

const PILOT = real('Become the Pilot');
const BEAR = synthetic('SYNTHETIC Bear', { power: 1, toughness: 1 });
const WALL = synthetic('SYNTHETIC Wall', { power: 0, toughness: 7 });

function game() {
  let b = scenario({ seats: 3 });
  for (const c of [PILOT, BEAR, WALL]) b = b.define(c);
  b = b
    .seat(0)
    .battlefield('Island', 'Island', 'Island', 'Island', 'Island')
    .hand(PILOT.name)
    .library('Forest', 'Forest');
  b = b.seat(1).battlefield(BEAR.name, WALL.name).library('Forest', 'Forest', 'Forest');
  b = b.seat(2).battlefield(WALL.name).library('Forest', 'Forest', 'Forest');
  const g = b.at('precombatMain', { active: 0 }).build();
  g.act(0).cast(PILOT.name, { pay: true, targets: [BEAR.name] });
  g.passAll();
  g.advanceTo('upkeep', { turn: 6 });
  g.advanceTo('declareAttackers');
  return g;
}

describe('Become the Pilot', () => {
  test('cannot be blocked while attacking a player who does not own it', () => {
    const g = game();
    const bear = () => getView(g.state, 0).battlefield.find((p) => p.name === BEAR.name);
    expect(bear()?.controller).toBe(0);
    expect(bear()?.power).toBe(3);
    g.act(0).attack([BEAR.name], { player: 2 });
    g.passAll();
    g.advanceTo('postcombatMain');
    expect(g.state.seats[2]?.life).toBe(37);
  });

  test('can be blocked while attacking its owner', () => {
    const g = game();
    g.act(0).attack([BEAR.name], { player: 1 });
    g.passAll();
    g.act(1).declareBlockers([{ blocker: { name: WALL.name, seat: 1 }, attacker: BEAR.name }]);
    g.advanceTo('postcombatMain');
    expect(g.state.seats[1]?.life).toBe(40);
  });
});
