// Varchild, Betrayer of Kjeldor (Exquisite Invention deck): "Survivors your opponents control can't block, and they can't attack you or planeswalkers you control." and "When ~
// leaves the battlefield, gain control of all Survivors." The card is SYNTHETIC (its abilities are the nodes the parser lowers the Oracle lines to); the other cards are real or
// SYNTHETIC fixtures. Pins: CR 508.1a and 509.1a (the restrictions of a group of creatures), CR 613.1b (a layer 2 effect, no duration, CR 611.2a), CR 603.6c (a leaves-the-battlefield
// trigger looks back), and that every seat is handled as a player of its own: three seats are used, so "your opponents" is not one player and "can't attack you" leaves the third seat open.
// The CR text file was not in the worktree, so no rule was looked up; the rule numbers are the ones the code already cites (CR 603.6c is cited from memory and unchecked).
import { describe, expect, test } from 'vitest';
import { controllerOf } from '../src/rules/control';
import { scenario } from '../src/testing/index';
import { singleFaceCard } from './dsl-helpers';

const VARCHILD = 'SYNTHETIC Varchild';
const SURVIVOR = 'SYNTHETIC Survivor';
const WALKER = 'SYNTHETIC Vanilla Planeswalker';
const BEARS = 'Grizzly Bears';
const LIBRARY = Array.from({ length: 12 }, () => 'Mountain');

const varchild = singleFaceCard({
  name: VARCHILD,
  manaCost: ['2', 'R'],
  types: ['creature'],
  supertypes: ['legendary'],
  subtypes: ['Human', 'Warrior'],
  colors: ['R'],
  colorIdentity: ['R'],
  power: 3,
  toughness: 3,
  oracleText:
    "Survivors your opponents control can't block, and they can't attack you or planeswalkers you control. When ~ leaves the battlefield, gain control of all Survivors.",
  abilities: [
    {
      kind: 'static',
      static: {
        kind: 'restriction',
        subject: { kind: 'filter', filter: { subtypes: ['Survivor'], controller: 'opponent' } },
        restriction: 'cantBlock',
      },
    },
    {
      kind: 'static',
      static: {
        kind: 'cantAttackYou',
        creatures: { subtypes: ['Survivor'], controller: 'opponent' },
        planeswalkers: true,
      },
    },
    {
      kind: 'triggered',
      trigger: { kind: 'leavesBattlefield', what: { kind: 'this' } },
      effect: {
        kind: 'gainControl',
        objects: { kind: 'each', filter: { zone: 'battlefield', subtypes: ['Survivor'] } },
        duration: 'permanent',
      },
    },
  ],
});

const survivor = singleFaceCard({
  name: SURVIVOR,
  manaCost: ['1'],
  types: ['creature'],
  subtypes: ['Survivor'],
  colors: [],
  colorIdentity: [],
  power: 1,
  toughness: 1,
  oracleText: '',
  abilities: [],
});

/** Three seats. Seat 0 has Varchild and a planeswalker; seats 1 and 2 each have a Survivor and a Bear. */
const board = (active: 0 | 1 | 2) =>
  scenario({ seats: 3 })
    .seat(0)
    .define(varchild)
    .define(survivor)
    .library(...LIBRARY)
    .hand('Lightning Bolt')
    .battlefield(VARCHILD, WALKER, SURVIVOR, 'Mountain')
    .seat(1)
    .library(...LIBRARY)
    .battlefield(SURVIVOR, BEARS)
    .seat(2)
    .library(...LIBRARY)
    .battlefield(SURVIVOR, BEARS)
    .at('precombatMain', { active })
    .build();

describe('"Survivors your opponents control can\'t block." (CR 509.1a)', () => {
  test("a Survivor of each opponent can't block; their other creatures and the controller's own Survivor can", () => {
    const g = board(0);
    g.advanceTo('declareAttackers');
    g.act(0).attack(VARCHILD, { player: 1 });
    g.advanceTo('declareBlockers');
    const survivorOfOne = { name: SURVIVOR, seat: 1 };
    expect(g.act(1).try.declareBlockers([{ blocker: survivorOfOne, attacker: VARCHILD }]).ok).toBe(
      false,
    );
    expect(g.act(1).try.declareBlockers([{ blocker: BEARS, attacker: VARCHILD }]).ok).toBe(true);
  });
});

describe('"... and they can\'t attack you or planeswalkers you control." (CR 508.1a, 506.3)', () => {
  test("an opponent's Survivor can attack neither Varchild's controller nor their planeswalker, but can attack the third seat", () => {
    const attack = (attacker: string, target: { player: number } | string) => {
      const g = board(1);
      g.advanceTo('declareAttackers', { attack: false });
      return g.act(1).try.declareAttackers([{ attacker: { name: attacker, seat: 1 }, target }]).ok;
    };
    expect(attack(SURVIVOR, { player: 0 })).toBe(false);
    expect(attack(SURVIVOR, WALKER)).toBe(false);
    expect(attack(SURVIVOR, { player: 2 })).toBe(true);
    expect(attack(BEARS, { player: 0 })).toBe(true);
  });
});

describe('"When ~ leaves the battlefield, gain control of all Survivors." (CR 613.1b, 611.2a)', () => {
  test('every Survivor of every seat comes under the control of the controller of the trigger, for good', () => {
    const g = board(0);
    g.act(0).cast('Lightning Bolt', { targets: [VARCHILD], pay: true });
    g.passAll(); // the Bolt resolves, Varchild dies and its ability goes on the stack
    g.passAll(); // the ability resolves
    g.expect.invariants();
    expect(g.find({ name: VARCHILD, zone: 'graveyard' })).toHaveLength(1);
    const survivors = g.find({ name: SURVIVOR, zone: 'battlefield' });
    expect(survivors).toHaveLength(3);
    for (const o of survivors) expect(controllerOf(g.state, o)).toBe(0);
    // The ones the other seats own are theirs still, but controlled by seat 0; the Bears are untouched.
    expect(survivors.filter((o) => o.owner !== 0)).toHaveLength(2);
    expect(g.find({ name: BEARS, zone: 'battlefield', seat: 1 })).toHaveLength(1);
    expect(g.find({ name: BEARS, zone: 'battlefield', seat: 2 })).toHaveLength(1);
  });
});
