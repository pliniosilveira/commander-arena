// "Whenever ~ enters or a planeswalker you control dies, look at the top seven cards of your library. You may reveal a planeswalker card from among them and put it into your hand. Put the
// rest on the bottom of your library in a random order." (Carth the Lion, issue 1144), on a SYNTHETIC creature with only that line (Carth's other line is built elsewhere). Pins: CR 603.2c
// (one ability that two events cause, each with its own subject), CR 603.6a (an enters trigger), CR 700.4 and 603.6c (dies: a leaves-the-battlefield trigger, which looks back), CR 109.4
// (a planeswalker "you control", not an opponent's), CR 701.20 (reveal).
import { scenario } from '@commander-arena/engine/testing';
import { describe, expect, test } from 'vitest';
import { parsed } from './convert-grammar-helpers';

const LION = parsed(
  'SYNTHETIC Seeker Lion',
  'Creature — Human Warrior',
  'Whenever ~ enters or a planeswalker you control dies, look at the top seven cards of your library. You may reveal a planeswalker card from among them and put it into your hand. Put the rest on the bottom of your library in a random order.',
  { manaCost: '{2}{B}{G}', power: '3', toughness: '5', colors: ['B', 'G'] },
);
const WALKER = parsed(
  'SYNTHETIC Seeker Walker',
  'Legendary Planeswalker — Jace',
  '+1: You gain 1 life.',
  { manaCost: '{2}{U}', loyalty: '1', colors: ['U'] },
);
const PREY = parsed(
  'SYNTHETIC Seeker Prey',
  'Legendary Planeswalker — Chandra',
  '+1: You gain 1 life.',
  {
    manaCost: '{2}{R}',
    loyalty: '2',
    colors: ['R'],
  },
);
const FILLER = Array.from({ length: 8 }, () => 'Forest');

function board(seats: 2 | 3 = 2) {
  const b = scenario({ seats }).define(LION).define(WALKER).define(PREY);
  b.seat(0)
    .library('Grizzly Bears', PREY.name, ...FILLER)
    .hand(LION.name)
    .battlefield(WALKER.name)
    .battlefield('Forest', { count: 2 })
    .battlefield('Swamp', { count: 2 });
  for (let seat = 1; seat < seats; seat++) {
    b.seat(seat)
      .library(...FILLER)
      .battlefield(WALKER.name)
      .hand('Lightning Bolt')
      .battlefield('Mountain');
  }
  return b.at('precombatMain', { active: 0 }).build();
}

describe('Whenever ~ enters or a planeswalker you control dies, look at the top seven', () => {
  test('when it enters, a planeswalker card among the top seven may go to the hand', () => {
    const g = board();
    g.act(0).cast(LION.name, { pay: true });
    g.passAll();
    g.passAll();
    g.expect.pending('chooseCards', 0);
    g.act(0).chooseCards(PREY.name);
    g.expect.zone(PREY.name, 'hand', { seat: 0, count: 1 });
    g.expect.zone('Grizzly Bears', 'library', { seat: 0, count: 1 });
    g.expect.invariants();
  });

  test('a planeswalker of its controller dying triggers it too', () => {
    const g = scenario({ seats: 3 }).define(LION).define(WALKER).define(PREY);
    g.seat(0)
      .library('Grizzly Bears', PREY.name, ...FILLER)
      .battlefield(LION.name)
      .battlefield(WALKER.name);
    g.seat(1)
      .library(...FILLER)
      .hand('Lightning Bolt')
      .battlefield('Mountain');
    g.seat(2).library(...FILLER);
    const game = g.at('precombatMain', { active: 1 }).build();
    game.act(1).cast('Lightning Bolt', { targets: [WALKER.name], pay: true });
    game.passAll();
    game.expect.zone(WALKER.name, 'graveyard', { seat: 0 });
    game.passAll();
    game.expect.pending('chooseCards', 0);
    game.act(0).chooseCards(PREY.name);
    game.expect.zone(PREY.name, 'hand', { seat: 0, count: 1 });
    game.expect.invariants();
  });

  test("an opponent's planeswalker dying does not trigger it", () => {
    const g = scenario({ seats: 3 }).define(LION).define(WALKER).define(PREY);
    g.seat(0)
      .library('Grizzly Bears', PREY.name, ...FILLER)
      .battlefield(LION.name)
      .hand('Lightning Bolt')
      .battlefield('Mountain');
    g.seat(1)
      .library(...FILLER)
      .battlefield(WALKER.name);
    g.seat(2).library(...FILLER);
    const game = g.at('precombatMain', { active: 0 }).build();
    game.act(0).cast('Lightning Bolt', { targets: [WALKER.name], pay: true });
    game.passAll();
    game.expect.zone(WALKER.name, 'graveyard', { seat: 1 });
    game.passAll();
    expect(game.state.pending?.kind).not.toBe('chooseCards');
    expect(game.state.stack).toHaveLength(0);
    game.expect.zone(PREY.name, 'library', { seat: 0, count: 1 });
  });
});
