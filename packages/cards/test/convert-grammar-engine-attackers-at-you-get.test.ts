// "−3: Until your next turn, whenever a creature attacks you or a planeswalker you control, it gets -5/-0 until end of turn." (Jace, Reality Sculptor, issue 1144), on a SYNTHETIC
// planeswalker with only that line (the rest of Jace is built elsewhere). Pins: CR 603.7 (a delayed triggered ability made as the ability resolves), CR 500.1 (it lasts until its
// controller's next turn begins), CR 508.1b (a creature attacks a player or a planeswalker; an attack on another player is not one on "you"), CR 611.2a, three seats.
import { scenario } from '@commander-arena/engine/testing';
import { describe, test } from 'vitest';
import { parsed } from './convert-grammar-helpers';

const WALKER = parsed(
  'SYNTHETIC Sculptor Walker',
  'Legendary Planeswalker — Jace',
  '−3: Until your next turn, whenever a creature attacks you or a planeswalker you control, it gets -5/-0 until end of turn.',
  { manaCost: '{3}{U}{U}', loyalty: '6', colors: ['U'] },
);
const OTHER_WALKER = parsed(
  'SYNTHETIC Sculptor Friend',
  'Legendary Planeswalker — Chandra',
  '+1: You gain 1 life.',
  { manaCost: '{2}{R}', loyalty: '9', colors: ['R'] },
);
const OGRE = parsed('SYNTHETIC Sculptor Ogre', 'Creature — Ogre', '', {
  manaCost: '{4}{R}',
  power: '6',
  toughness: '6',
  colors: ['R'],
});
const LANDS = Array.from({ length: 10 }, () => 'Island');

function board() {
  const g = scenario({ seats: 3 })
    .define(WALKER)
    .define(OTHER_WALKER)
    .define(OGRE)
    .seat(0)
    .library(...LANDS)
    .battlefield(WALKER.name)
    .battlefield(OTHER_WALKER.name)
    .battlefield(OGRE.name, { label: 'mine' })
    .seat(1)
    .library(...LANDS)
    .battlefield(OGRE.name, { label: 'theirs' })
    .seat(2)
    .library(...LANDS)
    .battlefield(OGRE.name, { label: 'third' })
    .at('precombatMain', { active: 0, turn: 3 })
    .build();
  g.act(0).activate(WALKER.name, { ability: 0 });
  g.passAll();
  return g;
}

describe('Until your next turn, whenever a creature attacks you or a planeswalker you control, it gets -5/-0', () => {
  test('a creature attacking the controller gets -5/-0', () => {
    const g = board();
    g.advanceTo('upkeep', { turn: 'next' });
    g.advanceTo('declareAttackers', { attack: false });
    g.act(1).attack('theirs', { player: 0 });
    g.passAll();
    g.expect.pt('theirs', 1, 6);
    g.expect.invariants();
  });

  test("a creature attacking the controller's planeswalker gets -5/-0", () => {
    const g = board();
    g.advanceTo('upkeep', { turn: 'next' });
    g.advanceTo('declareAttackers', { attack: false });
    g.act(1).attack('theirs', OTHER_WALKER.name);
    g.passAll();
    g.expect.pt('theirs', 1, 6);
  });

  test('a creature attacking another opponent is not changed', () => {
    const g = board();
    g.advanceTo('upkeep', { turn: 'next' });
    g.advanceTo('declareAttackers', { attack: false });
    g.act(1).attack('theirs', { player: 2 });
    g.passAll();
    g.expect.pt('theirs', 6, 6);
  });

  test("the controller's own attackers are not changed", () => {
    const g = board();
    g.advanceTo('declareAttackers', { attack: false });
    g.act(0).attack('mine', { player: 1 });
    g.passAll();
    g.expect.pt('mine', 6, 6);
  });

  test("it ends as the controller's next turn begins", () => {
    const g = board();
    // Turns of seats 1 and 2 pass, then seat 0's next turn begins, then seat 1 attacks again.
    g.advanceTo('upkeep', { turn: 'next' });
    g.advanceTo('upkeep', { turn: 'next' });
    g.advanceTo('upkeep', { turn: 'next' });
    g.advanceTo('upkeep', { turn: 'next' });
    g.advanceTo('declareAttackers', { attack: false });
    g.act(1).attack('theirs', { player: 0 });
    g.passAll();
    g.expect.pt('theirs', 6, 6);
  });
});
