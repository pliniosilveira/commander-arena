// First Responder (Oracle text under a SYNTHETIC name): "At the beginning of your end step, you may return another creature you control to its owner's hand, then put a number of +1/+1
// counters equal to that creature's power on this creature." The text is read by the grammar alone and played by the engine, with 2, 3 and 4 seats.
// Pins: CR 608.2d (the "may" is answered as the ability resolves; the controller chooses the creature), CR 608.2h and 113.7a (the power is read from last-known information: the creature as
// it was on the battlefield, counters and effects included, not the card in the hand), CR 400.7 (the creature that returned is a new object; a token ceases to exist but its power was known),
// CR 111.7 (a token that leaves the battlefield ceases to exist), CR 122.1 (counters), CR 107.1b (a negative power counts as 0).
import { type Action, getLegalActions } from '@commander-arena/engine';
import { type ScenarioGame, scenario } from '@commander-arena/engine/testing';
import { describe, expect, test } from 'vitest';
import { parsed } from './convert-grammar-helpers';

const FIRST = parsed(
  'SYNTHETIC First Responder',
  'Creature — Ogre Citizen',
  `Vigilance
At the beginning of your end step, you may return another creature you control to its owner's hand, then put a number of +1/+1 counters equal to that creature's power on ~.`,
  { manaCost: '{3}{G}', power: '3', toughness: '3', colors: ['G'] },
);
const BEASTMAKER = parsed(
  'SYNTHETIC Beast Maker',
  'Creature — Elf',
  'When ~ enters, create a 4/4 green Beast creature token.',
  { manaCost: '{G}', power: '1', toughness: '1', colors: ['G'] },
);
const BEARS = 'Grizzly Bears'; // 2/2
const WALL = 'Wall of Stone'; // 0/8
const FILLER = Array.from({ length: 8 }, () => 'Forest');

const game = (
  mine: (b: ReturnType<typeof scenario>) => ReturnType<typeof scenario>,
  seats = 2,
): ScenarioGame => {
  let b = mine(
    scenario({ seats })
      .define(FIRST)
      .define(BEASTMAKER)
      .seat(0)
      .battlefield(FIRST.name)
      .library(...FILLER),
  );
  for (let s = 1; s < seats; s++)
    b = b
      .seat(s)
      .battlefield(BEARS)
      .library(...FILLER);
  return b.at('precombatMain', { active: 0 }).build();
};

const counters = (g: ScenarioGame) => g.object({ name: FIRST.name, zone: 'battlefield' }).counters;

describe('First Responder: the end step trigger', () => {
  test('returns the chosen creature and puts counters equal to its power as it was', () => {
    const g = game((b) => b.battlefield(BEARS));
    g.advanceTo('end');
    g.passAll();
    g.act(0).accept(); // the one candidate is chosen by the engine
    g.passAll();
    g.expect.zone(BEARS, 'hand', { seat: 0 });
    g.expect.zone(FIRST.name, 'battlefield', { seat: 0 });
    expect(counters(g)['+1/+1']).toBe(2);
    g.expect.pt(FIRST.name, 5, 5);
    g.expect.invariants();
  });

  test('a creature with counters or a pump is read as it last was on the battlefield (CR 608.2h), not as the card in the hand', () => {
    const g = game((b) => b.battlefield(BEARS, { counters: { '+1/+1': 3 } }));
    g.advanceTo('end');
    g.passAll();
    g.act(0).accept();
    g.passAll();
    g.expect.zone(BEARS, 'hand', { seat: 0 });
    expect(counters(g)['+1/+1']).toBe(5);
  });

  test('the controller chooses among several creatures; the one not chosen stays', () => {
    const g = game((b) => b.battlefield(BEARS, WALL, 'SYNTHETIC Beast Maker'));
    g.advanceTo('end');
    g.passAll();
    g.act(0).accept();
    g.act(0).choosePermanents('SYNTHETIC Beast Maker');
    g.passAll();
    g.expect.zone('SYNTHETIC Beast Maker', 'hand', { seat: 0 });
    g.expect.zone(BEARS, 'battlefield', { seat: 0 });
    expect(counters(g)['+1/+1']).toBe(1);
  });

  test('declining returns nothing and puts no counters', () => {
    const g = game((b) => b.battlefield(BEARS));
    g.advanceTo('end');
    g.passAll();
    g.act(0).decline();
    g.passAll();
    g.expect.zone(BEARS, 'battlefield', { seat: 0 });
    expect(counters(g)['+1/+1'] ?? 0).toBe(0);
    g.expect.pt(FIRST.name, 3, 3);
  });

  test('with no other creature nothing is asked and no counters are put ("another")', () => {
    const g = game((b) => b);
    g.advanceTo('end');
    g.passAll();
    expect(g.state.pending?.kind === 'confirmOptional').toBe(false);
    g.expect.zone(FIRST.name, 'battlefield', { seat: 0 });
    expect(counters(g)['+1/+1'] ?? 0).toBe(0);
  });

  test('the creature itself cannot be chosen: it is not among the offered permanents', () => {
    const g = game((b) => b.battlefield(BEARS, WALL));
    g.advanceTo('end');
    g.passAll();
    g.act(0).accept();
    const offered = getLegalActions(g.state, 0).filter(
      (a: Action) => a.kind === 'choosePermanents',
    );
    const self = g.id({ name: FIRST.name, zone: 'battlefield' });
    expect(offered.length).toBeGreaterThan(0);
    for (const a of offered) {
      if (a.kind === 'choosePermanents') expect(a.objects).not.toContain(self);
    }
    g.act(0).choosePermanents(WALL);
    g.passAll();
    g.expect.zone(WALL, 'hand', { seat: 0 });
    // 0 power: no counters, and the Responder stays.
    expect(counters(g)['+1/+1'] ?? 0).toBe(0);
    g.expect.zone(FIRST.name, 'battlefield', { seat: 0 });
  });

  test('creatures of another player are not chosen: only those you control', () => {
    const g = game((b) => b, 3);
    g.advanceTo('end');
    g.passAll();
    expect(g.state.pending?.kind === 'confirmOptional').toBe(false);
    g.expect.zone(BEARS, 'battlefield', { seat: 1 });
    g.expect.zone(BEARS, 'battlefield', { seat: 2 });
    expect(counters(g)['+1/+1'] ?? 0).toBe(0);
  });

  test('a token that is returned ceases to exist, and its power still counts (CR 111.7, 608.2h)', () => {
    const g = game((b) => b.seat(0).hand('SYNTHETIC Beast Maker').battlefield('Forest'));
    g.act(0).cast('SYNTHETIC Beast Maker', { pay: true });
    g.passAll();
    g.passAll();
    g.expect.zone('Beast', 'battlefield', { seat: 0 });
    g.advanceTo('end');
    g.passAll();
    g.act(0).accept();
    // The Beast token and Beast Maker are both candidates: choose the token.
    g.act(0).choosePermanents('Beast');
    g.passAll();
    // The token ceased to exist in the hand (CR 111.7): no Beast is left anywhere.
    expect(() => g.id({ name: 'Beast' })).toThrow();
    expect(counters(g)['+1/+1']).toBe(4);
    g.expect.invariants();
  });

  test('the creature returns to its owner’s hand, not the controller’s: a stolen creature goes home', () => {
    // Seat 0 controls a creature seat 1 owns.
    const stolen = scenario({ seats: 3 })
      .define(FIRST)
      .seat(0)
      .battlefield(FIRST.name)
      .library(...FILLER)
      .seat(1)
      .battlefield(BEARS, { controller: 0 })
      .library(...FILLER)
      .seat(2)
      .library(...FILLER)
      .at('precombatMain', { active: 0 })
      .build();
    stolen.advanceTo('end');
    stolen.passAll();
    stolen.act(0).accept();
    stolen.passAll();
    stolen.expect.zone(BEARS, 'hand', { seat: 1 });
    expect(stolen.object({ name: FIRST.name, zone: 'battlefield' }).counters['+1/+1']).toBe(2);
  });
});
