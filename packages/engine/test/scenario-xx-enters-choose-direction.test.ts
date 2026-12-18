// "As this creature enters, choose left or right." with "Each player may attack only the nearest opponent in the chosen direction and planeswalkers controlled by that opponent."
// (Pramikon, Sky Rampart; `asEntersChoose` of `direction`, static `attackOnlyNearestChosen`). Pins: CR 614.12a (the controller chooses before the permanent enters), CR 101.4 (left and
// right), CR 803.1a and 803.1b (left and right are the seats as they sit; a player's nearest opponent in that direction is the one they may attack), CR 800.4a (a player who left the game
// is skipped), CR 506.3 (players, planeswalkers and battles can be attacked; only the first two are named here), CR 508.1a, and the card's rulings of 2019-08-23: two disagreeing
// copies leave no one to attack with three or more players; with no choice the ability does nothing. The card is SYNTHETIC, defined in this file.
import { describe, expect, test } from 'vitest';
import { singleFace } from '../src/cards/fixtures/helpers';
import type { ChooseOptionDecision } from '../src/index';
import { type ScenarioGame, scenario } from '../src/testing/index';

const RAMPART = 'SYNTHETIC Sky Rampart';
const rampart = singleFace({
  name: RAMPART,
  manaCost: ['U', 'R', 'W'],
  supertypes: ['legendary'],
  types: ['creature'],
  subtypes: ['Wall'],
  colors: ['U', 'R', 'W'],
  colorIdentity: ['U', 'R', 'W'],
  power: 1,
  toughness: 5,
  oracleText:
    'Flying, defender\nAs this creature enters, choose left or right.\nEach player may attack only the nearest opponent in the chosen direction and planeswalkers controlled by that opponent.',
  abilities: [
    { kind: 'keyword', keyword: { kind: 'flying' } },
    { kind: 'keyword', keyword: { kind: 'defender' } },
    { kind: 'replacement', replacement: { kind: 'asEntersChoose', what: 'direction' } },
    { kind: 'static', static: { kind: 'attackOnlyNearestChosen' } },
  ],
});
const BEARS = 'Grizzly Bears';
const WALKER = 'SYNTHETIC Vanilla Planeswalker';
const BATTLE = 'SYNTHETIC Vanilla Battle';
const FILLER = Array.from({ length: 10 }, () => 'Island');

type Builder = ReturnType<typeof scenario>;

/** `n` seats, each with a Grizzly Bears labelled `bears<seat>`; `stock` adds the rest; `active` is the seat whose precombat main it is. */
function table(n: number, stock: (b: Builder) => void, active = 0): ScenarioGame {
  const b = scenario({ seats: n }).define(rampart);
  for (let seat = 0; seat < n; seat += 1) {
    b.seat(seat)
      .library(...FILLER)
      .battlefield(BEARS, { label: `bears${seat}` });
  }
  stock(b);
  return b.at('precombatMain', { active, turn: 3 }).build();
}

/** The players the active seat's Grizzly Bears may attack, among the seats of the game: each one tried on a fresh game from `make` (a legal declaration is applied). */
function attackablePlayers(make: () => ScenarioGame, n: number): number[] {
  const open: number[] = [];
  for (let target = 0; target < n; target += 1) {
    const g = make();
    const seat = g.state.turn.activeSeat;
    if (target === seat) continue;
    g.advanceTo('declareAttackers', { attack: false });
    const r = g
      .act(seat)
      .try.declareAttackers([{ attacker: `bears${seat}`, target: { player: target } }]);
    if (r.ok) open.push(target);
  }
  return open;
}

/** A rampart of seat `owner` that chose `direction`. */
const placed =
  (direction: 'left' | 'right', owner = 0, label = 'rampart') =>
  (b: Builder) =>
    b.seat(owner).battlefield(RAMPART, { label, chosen: { direction } });

function question(g: ScenarioGame): ChooseOptionDecision {
  const d = g.state.pending;
  if (d?.kind !== 'chooseOption') throw new Error(`expected chooseOption, got ${d?.kind}`);
  return d;
}

describe('the choice as it enters (CR 614.12a, 101.4)', () => {
  const cast = (): ScenarioGame => {
    const g = scenario({ seats: 3 })
      .define(rampart)
      .seat(0)
      .hand(RAMPART)
      .battlefield('Island', 'Mountain', 'Plains')
      .build();
    g.act(0).cast(RAMPART, { pay: true });
    g.passAll();
    return g;
  };

  test('the controller is asked left or right while the spell is still on the stack', () => {
    const g = cast();
    const d = question(g);
    expect(d.seat).toBe(0);
    expect(d.purpose).toBe('direction');
    expect(d.options).toEqual(['left', 'right']);
    expect(d.source).toBe(g.id(RAMPART));
    g.expect.zone(RAMPART, 'stack');
  });

  test('the answer is kept on the permanent and logged', () => {
    const g = cast();
    const before = g.mark();
    g.act(0).chooseOption('right');
    g.expect.zone(RAMPART, 'battlefield', { seat: 0 });
    g.expect.chosen(RAMPART, { direction: 'right' });
    g.expect.eventLog([{ kind: 'optionChosen', seat: 0, purpose: 'direction', option: 'right' }], {
      since: before,
    });
    g.expect.invariants();
  });

  test('only left and right are answers, and only from the controller', () => {
    const g = cast();
    for (const bad of ['up', 'Left', 'seat:1', '']) {
      expect(g.act(0).try.action({ kind: 'chooseOption', option: bad }).ok, bad).toBe(false);
    }
    expect(g.act(1).try.action({ kind: 'chooseOption', option: 'left' }).ok).toBe(false);
  });
});

describe('each player may attack only the nearest opponent in the chosen direction (CR 803.1a, 803.1b)', () => {
  test.each([
    // Four seats: left is the next seat clockwise, right the one before, for every player, whoever controls the permanent.
    { n: 4, direction: 'left', active: 0, open: [1] },
    { n: 4, direction: 'left', active: 2, open: [3] },
    { n: 4, direction: 'left', active: 3, open: [0] },
    { n: 4, direction: 'right', active: 0, open: [3] },
    { n: 4, direction: 'right', active: 1, open: [0] },
    { n: 4, direction: 'right', active: 2, open: [1] },
    // Three seats.
    { n: 3, direction: 'left', active: 0, open: [1] },
    { n: 3, direction: 'left', active: 2, open: [0] },
    { n: 3, direction: 'right', active: 0, open: [2] },
    { n: 3, direction: 'right', active: 1, open: [0] },
    // Two seats: the only opponent is the nearest either way.
    { n: 2, direction: 'left', active: 0, open: [1] },
    { n: 2, direction: 'right', active: 1, open: [0] },
  ] as const)(
    '$n seats, $direction: seat $active may attack $open',
    ({ n, direction, active, open }) => {
      expect(attackablePlayers(() => table(n, placed(direction, 1 % n), active), n)).toEqual(open);
    },
  );

  test('without the permanent every opponent is open', () => {
    expect(attackablePlayers(() => table(4, () => {}), 4)).toEqual([1, 2, 3]);
  });

  test('a player who has left the game is skipped: the next seat still in the game is the nearest (CR 800.4a)', () => {
    const make = () => {
      const g = table(4, placed('left', 2));
      g.act(0).pass();
      g.act(1).concede();
      g.expect.hasLost(1);
      return g;
    };
    expect(attackablePlayers(make, 4)).toEqual([2]);
  });

  test('a planeswalker of the nearest opponent may be attacked; one of another opponent, and a battle, may not', () => {
    const attack = (target: string) => {
      const g = table(4, (b) => {
        placed('left')(b);
        b.seat(1).battlefield(WALKER, { label: 'near walker' });
        b.seat(2).battlefield(WALKER, { label: 'far walker' });
        b.seat(0).battlefield(BATTLE, { label: 'battle', protector: 1 });
      });
      g.advanceTo('declareAttackers', { attack: false });
      return g.act(0).try.declareAttackers([{ attacker: 'bears0', target }]).ok;
    };
    expect(attack('near walker')).toBe(true);
    expect(attack('far walker')).toBe(false);
    expect(attack('battle')).toBe(false);
  });

  test('two permanents that chose different directions leave nothing to attack with three or more players (ruling)', () => {
    const make = () =>
      table(4, (b) => {
        placed('left', 0, 'left one')(b);
        placed('right', 2, 'right one')(b);
      });
    expect(attackablePlayers(make, 4)).toEqual([]);
  });

  test('with two players, two permanents that chose different directions still agree on the opponent', () => {
    const make = () =>
      table(2, (b) => {
        placed('left', 0, 'left one')(b);
        placed('right', 1, 'right one')(b);
      });
    expect(attackablePlayers(make, 2)).toEqual([1]);
  });

  test('a permanent that chose nothing restricts nothing (ruling)', () => {
    expect(attackablePlayers(() => table(4, (b) => b.seat(0).battlefield(RAMPART)), 4)).toEqual([
      1, 2, 3,
    ]);
  });

  test('cast, answered and then attacked with, in a game of three', () => {
    const make = () => {
      const g = scenario({ seats: 3 })
        .define(rampart)
        .seat(0)
        .hand(RAMPART)
        .battlefield('Island', 'Mountain', 'Plains')
        .battlefield(BEARS, { label: 'bears0' })
        .library(...FILLER)
        .seat(1)
        .library(...FILLER)
        .seat(2)
        .library(...FILLER)
        .build();
      g.act(0).cast(RAMPART, { pay: true });
      g.passAll();
      g.act(0).chooseOption('right');
      g.expect.invariants();
      return g;
    };
    expect(attackablePlayers(make, 3)).toEqual([2]);
  });
});
