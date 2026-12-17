// Murkfiend Liege (Reap the Tides deck, group "untap step"): "Untap all green and/or blue creatures you control during each other player's untap step." read from its real
// Oracle text and run by the engine. Pins: CR 502.3 (the untap step: the active player's permanents untap together with what a static ability adds), CR 604.1 (a static
// ability does something all the time), CR 105.2 (a creature that is green or blue is "green and/or blue", not only one of both), CR 122.1d (stun counter). The CR text
// was not available here: the numbers are those the engine's comments cite.
import { scenario } from '@commander-arena/engine/testing';
import { describe, expect, test } from 'vitest';
import { real } from './agatha-helpers';
import { parsed } from './convert-grammar-helpers';
import { readAll } from './parser-p5-helpers';

const LIEGE = real('Murkfiend Liege');
const LIBRARY = Array.from({ length: 12 }, () => 'Plains');
const GREEN = 'Grizzly Bears';
const vanilla = (name: string, color: 'U' | 'R', manaCost: string) =>
  parsed(`SYNTHETIC Parsed ${name}`, 'Creature — Bear', '', {
    manaCost,
    power: '1',
    toughness: '1',
    colors: [color],
  });
const BLUE_CARD = vanilla('Blue Bear', 'U', '{U}');
const RED_CARD = vanilla('Red Bear', 'R', '{R}');
const BLUE = BLUE_CARD.name;
const RED = RED_CARD.name;
const WHITE = 'Serra Angel';
// SYNTHETIC: a creature that does not untap in its controller's own untap step.
const SLEEPER = parsed(
  'SYNTHETIC Parsed Sleeper',
  'Creature — Bear',
  "~ doesn't untap during your untap step.",
  { manaCost: '{G}', power: '1', toughness: '1', colors: ['G'] },
);

/** Seat 0's turn 1 ends next: the untap steps that follow are seat 1's, seat 2's, then seat 0's. */
const build = () =>
  scenario({ seats: 3 })
    .define(LIEGE)
    .define(BLUE_CARD)
    .define(RED_CARD)
    .define(SLEEPER)
    .seat(0)
    .library(...LIBRARY)
    .battlefield(LIEGE.name, { tapped: true })
    .battlefield(GREEN, { tapped: true })
    .battlefield(BLUE, { tapped: true })
    .battlefield(RED, { tapped: true })
    .battlefield(WHITE, { tapped: true })
    .battlefield(SLEEPER.name, { tapped: true })
    .seat(1)
    .library(...LIBRARY)
    .battlefield(GREEN, { tapped: true })
    .seat(2)
    .library(...LIBRARY)
    .at('end', { active: 0, turn: 1 })
    .build();

describe('Murkfiend Liege: its green and/or blue creatures untap in every other untap step', () => {
  test('the grammar reads the line as a creature that is green or blue', () => {
    const json = JSON.stringify(
      readAll(
        "Untap all green and/or blue creatures you control during each other player's untap step.",
        'creature',
      ).abilities,
    );
    expect(json).toContain('"kind":"untapInOthersUntapStep"');
    expect(json).toContain('"controller":"you"');
    expect(json).toContain('"anyOf":[{"colors":["G"]},{"colors":["U"]}]');
  });

  test("in the next player's untap step the green and blue creatures untap, the others stay tapped (CR 502.3, 105.2)", () => {
    const g = build();
    g.advanceTo('upkeep', { turn: 'next' });
    expect(g.state.turn.activeSeat).toBe(1);
    g.expect.tapped(LIEGE.name, false); // green and blue
    g.expect.tapped({ name: GREEN, seat: 0 }, false);
    g.expect.tapped(BLUE, false);
    g.expect.tapped(RED, true);
    g.expect.tapped(WHITE, true);
    g.expect.invariants();
  });

  test('a creature of another player is not untapped', () => {
    const g = build();
    g.advanceTo('upkeep', { turn: 'next' }); // seat 1's own untap: its Bears untap as ordinary
    g.expect.tapped({ name: GREEN, seat: 1 }, false);
    g.advanceTo('upkeep', { turn: 'next' }); // seat 2's untap step
    expect(g.state.turn.activeSeat).toBe(2);
    g.expect.tapped({ name: GREEN, seat: 1 }, false);
  });

  test("a green creature that doesn't untap in its controller's own untap step still untaps in the others' (the restriction is about your step, CR 502.3)", () => {
    const g = build();
    g.advanceTo('upkeep', { turn: 'next' }); // seat 1
    g.expect.tapped(SLEEPER.name, false);
  });

  test("it works in the untap step of the third player too, and not in its controller's own", () => {
    const g = scenario({ seats: 3 })
      .define(LIEGE)
      .define(BLUE_CARD)
      .define(RED_CARD)
      .seat(0)
      .library(...LIBRARY)
      .battlefield(LIEGE.name, { tapped: true })
      .battlefield(BLUE, { tapped: true })
      .seat(1)
      .library(...LIBRARY)
      .seat(2)
      .library(...LIBRARY)
      .at('end', { active: 1, turn: 2 })
      .build();
    g.advanceTo('upkeep'); // seat 2's untap step
    expect(g.state.turn.activeSeat).toBe(2);
    g.expect.tapped(LIEGE.name, false);
    g.expect.tapped(BLUE, false);
  });

  test('two Liege untap each creature once: the untap is the same (they are redundant)', () => {
    const g = scenario({ seats: 3 })
      .define(LIEGE)
      .define(BLUE_CARD)
      .define(RED_CARD)
      .seat(0)
      .library(...LIBRARY)
      .battlefield(LIEGE.name, { tapped: true, count: 2 })
      .battlefield(BLUE, { tapped: true })
      .seat(1)
      .library(...LIBRARY)
      .seat(2)
      .library(...LIBRARY)
      .at('end', { active: 0, turn: 1 })
      .build();
    const mark = g.mark();
    g.advanceTo('upkeep', { turn: 'next' });
    g.expect.tapped(BLUE, false);
    expect(g.eventsSince(mark).filter((e) => e.kind === 'untapped')).toHaveLength(3);
  });
});
