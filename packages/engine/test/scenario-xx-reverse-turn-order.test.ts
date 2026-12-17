// "Reverse the game's turn order." (Aeon Engine; effect `reverseTurnOrder`, `GameState.turnOrderReversed`). No Comprehensive Rule defines reversing: the basis is the card text and its
// rulings of 2019-08-23 on top of CR 103.1 (the default turn order proceeds clockwise). Pins: the next normal turn is the previous seat's (rulings 1 and 3), reversing again gives the
// default order back (ruling 2), two players left see no change (ruling 4), CR 101.4 and 603.3b (APNAP uses the turn order), CR 117.3d (priority passes in turn order), CR 500.7
// (extra turns: the order goes on from the player whose turn they followed), CR 725.4 and 726.4 (the monarch or initiative passes to the next player in turn order), CR 800.4a and
// 800.4m (a player who has left), CR 803.1b (left and right are seats, not turn order). Cards are SYNTHETIC (src/cards/fixtures/synthetic-reverse-turn-order.ts).
import { describe, expect, test } from 'vitest';
import { getView, stateHash } from '../src/index';
import { copyCandidates } from '../src/rules/enters-copy';
import { type ScenarioGame, scenario } from '../src/testing/index';

const LEVER = 'SYNTHETIC Aeon Lever';
const TAPPER = 'SYNTHETIC Each Opponent Tapper';
const DISCARD = 'SYNTHETIC Round Table Discard';
const LEFT = 'SYNTHETIC Left Compass';
const RIGHT = 'SYNTHETIC Right Compass';
const PULSE = 'SYNTHETIC Upkeep Pulse';
const LESSON = 'SYNTHETIC Time Lesson'; // instant: take an extra turn after this one
const HOUR = 'SYNTHETIC Borrowed Hour'; // instant: target player takes an extra turn after this one
const BEARS = 'Grizzly Bears';
const ANGEL = 'Serra Angel';
const FILLER = Array.from({ length: 12 }, () => 'Island');

type Builder = ReturnType<typeof scenario>;
type At = Parameters<Builder['at']>[1];

/** A table of `n` seats with libraries; `stock` stocks the seats, `at` places the game (seat 0 is active at its precombat main by default). */
function table(
  n: number,
  stock: (b: Builder) => void = () => {},
  at: At = {},
  reversed = false,
): ScenarioGame {
  const b = scenario({ seats: n });
  for (let seat = 0; seat < n; seat += 1) b.seat(seat).library(...FILLER);
  stock(b);
  return b
    .at('precombatMain', {
      active: 0,
      turn: 3,
      ...(reversed ? { turnOrderReversed: true as const } : {}),
      ...at,
    })
    .build();
}

/** The seat of each turn from the next one on, `turns` of them (the walk stops at each upkeep). */
function seatsOfNextTurns(g: ScenarioGame, turns: number): number[] {
  const seen: number[] = [];
  for (let i = 0; i < turns; i += 1) {
    g.advanceTo('upkeep', { turn: 'next' });
    seen.push(g.state.turn.activeSeat);
  }
  return seen;
}

/** `seat` concedes: priority is passed along until it is theirs (nobody has more than a pass in succession, so the step does not end). */
function concedeSeat(g: ScenarioGame, seat: number): void {
  for (let i = 0; i < 4 && g.state.pending?.seat !== seat; i += 1) {
    const holder = g.state.pending?.seat;
    if (holder === undefined) break;
    g.act(holder).pass();
  }
  g.act(seat).concede();
}

/** Seat `seat` activates the lever and it resolves. */
function pullLever(g: ScenarioGame, seat: number, label = LEVER): void {
  g.act(seat).activate(label);
  g.passAll();
}

const lever = (b: Builder, seat: number, ...extra: string[]) =>
  b
    .seat(seat)
    .battlefield(LEVER)
    .battlefield(...extra);

describe('the lever (Aeon Engine): reverse the turn order', () => {
  test('four seats: after seat 0 reverses it the turns go 3, 2, 1, 0 (ruling 1)', () => {
    const g = table(4, (b) => lever(b, 0));
    pullLever(g, 0);
    expect(g.state.turnOrderReversed).toBe(true);
    g.expect.zone(LEVER, 'exile');
    g.expect.eventLog([{ kind: 'turnOrderReversed', reversed: true }]);
    expect(getView(g.state, 2).turnOrderReversed).toBe(true);
    expect(seatsOfNextTurns(g, 4)).toEqual([3, 2, 1, 0]);
    g.expect.invariants();
  });

  test('the default order has no flag, and the view says nothing about it', () => {
    const g = table(4);
    expect(g.state.turnOrderReversed).toBeUndefined();
    expect(getView(g.state, 0).turnOrderReversed).toBeUndefined();
    expect(seatsOfNextTurns(g, 4)).toEqual([1, 2, 3, 0]);
  });

  test('three seats: 0, then 2, then 1', () => {
    const g = table(3, (b) => lever(b, 0));
    pullLever(g, 0);
    expect(seatsOfNextTurns(g, 3)).toEqual([2, 1, 0]);
    g.expect.invariants();
  });

  test('the reverser need not be the active player: the next turn is still the one before the active player’s', () => {
    const g = table(4, (b) => lever(b, 2), { priority: 2 });
    pullLever(g, 2);
    expect(seatsOfNextTurns(g, 2)).toEqual([3, 2]);
  });

  test('two seats: the order is the same, and the state differs only by the flag (ruling 4)', () => {
    const g = table(2, (b) => lever(b, 0));
    pullLever(g, 0);
    expect(seatsOfNextTurns(g, 3)).toEqual([1, 0, 1]);

    const plain = table(2);
    const flagged = table(2, () => {}, {}, true);
    seatsOfNextTurns(plain, 3);
    seatsOfNextTurns(flagged, 3);
    const { turnOrderReversed: _flag, ...rest } = flagged.state;
    expect(flagged.state.turnOrderReversed).toBe(true);
    expect(stateHash(rest as typeof flagged.state)).toBe(stateHash(plain.state));
  });

  test('a game with two players left sees no change either (ruling 4)', () => {
    const g = table(4, (b) => lever(b, 0));
    concedeSeat(g, 1);
    concedeSeat(g, 3);
    g.expect.hasLost(1);
    g.expect.hasLost(3);
    expect(g.state.pending?.kind).toBe('priority');
    pullLever(g, 0);
    expect(seatsOfNextTurns(g, 3)).toEqual([2, 0, 2]);
  });

  test('reversing twice gives the default order and the flag is gone, not false (ruling 2)', () => {
    const g = table(4, (b) => {
      b.seat(0).battlefield(LEVER, { label: 'first' }).battlefield(LEVER, { label: 'second' });
    });
    pullLever(g, 0, 'first');
    expect(g.state.turnOrderReversed).toBe(true);
    pullLever(g, 0, 'second');
    expect('turnOrderReversed' in g.state).toBe(false);
    g.expect.eventLog([
      { kind: 'turnOrderReversed', reversed: true },
      { kind: 'turnOrderReversed', reversed: false },
    ]);
    expect(seatsOfNextTurns(g, 4)).toEqual([1, 2, 3, 0]);
  });

  test('reversing a reversed game from the start gives the default order again, flag removed', () => {
    const g = table(4, (b) => lever(b, 0), {}, true);
    expect(g.state.turnOrderReversed).toBe(true);
    pullLever(g, 0);
    expect('turnOrderReversed' in g.state).toBe(false);
    expect(seatsOfNextTurns(g, 4)).toEqual([1, 2, 3, 0]);
  });

  test('a reversed game replays to the same hash', () => {
    const play = () => {
      const g = table(4, (b) => lever(b, 0));
      pullLever(g, 0);
      seatsOfNextTurns(g, 3);
      return stateHash(g.state);
    };
    expect(play()).toBe(play());
  });
});

describe('extra turns (CR 500.7, ruling 3)', () => {
  test('reversed during an extra turn: the next normal turn is the previous seat’s from the last player who took a normal turn', () => {
    const g = table(4, (b) => {
      b.seat(0).hand(LESSON).battlefield('Island');
      b.seat(0).battlefield(LEVER);
    });
    g.act(0).cast(LESSON, { pay: true });
    g.passAll();
    g.advanceTo('precombatMain', { turn: 'next' });
    expect(g.state.turn).toMatchObject({ activeSeat: 0, extra: true });
    pullLever(g, 0);
    expect(seatsOfNextTurns(g, 2)).toEqual([3, 2]);
    g.expect.invariants();
  });

  test('pending extra turns keep their order; the normal turn after them counts from the player whose turn they followed', () => {
    const g = table(4, (b) => {
      b.seat(0).hand(LESSON, HOUR).battlefield('Island', { count: 2 });
      b.seat(2).battlefield(LEVER);
    });
    g.act(0).cast(LESSON, { pay: true });
    g.passAll();
    g.act(0).cast(HOUR, { pay: true, targets: [{ player: 2 }] });
    g.passAll();
    expect(g.state.extraTurns).toEqual([0, 2]);
    g.advanceTo('precombatMain', { turn: 'next' });
    expect(g.state.turn).toMatchObject({ activeSeat: 2, extra: true });
    pullLever(g, 2);
    g.advanceTo('upkeep', { turn: 'next' });
    expect(g.state.turn).toMatchObject({ activeSeat: 0, extra: true });
    expect(seatsOfNextTurns(g, 2)).toEqual([3, 2]);
  });

  test('reversed before the extra turn: the extra turn is still taken first, then the order goes on backwards', () => {
    const g = table(4, (b) => {
      b.seat(0).hand(LESSON).battlefield('Island');
      b.seat(0).battlefield(LEVER);
    });
    g.act(0).cast(LESSON, { pay: true });
    g.passAll();
    pullLever(g, 0);
    g.advanceTo('upkeep', { turn: 'next' });
    expect(g.state.turn).toMatchObject({ activeSeat: 0, extra: true });
    expect(seatsOfNextTurns(g, 2)).toEqual([3, 2]);
  });
});

describe('what reads the turn order follows it (CR 101.4, 603.3b, 117.3d)', () => {
  const hands = (b: Builder, n: number) => {
    for (let seat = 0; seat < n; seat += 1) {
      b.seat(seat)
        .hand(BEARS, { label: `c${seat}` })
        .hand(ANGEL);
    }
  };
  const askedSeat = (g: ScenarioGame): number => {
    const d = g.state.pending;
    if (d?.kind !== 'chooseCards') throw new Error(`expected a choice of cards, got ${d?.kind}`);
    return d.seat;
  };

  test('"each player discards a card" asks 0, 3, 2, 1 when reversed (CR 101.4), and 0, 1, 2, 3 when not', () => {
    for (const reversed of [true, false]) {
      const g = table(
        4,
        (b) => {
          hands(b, 4);
          b.seat(0).hand(DISCARD).pool('UUUU');
        },
        {},
        reversed,
      );
      g.act(0).cast(DISCARD, { pay: true });
      g.passAll();
      const asked: number[] = [];
      for (let i = 0; i < 4; i += 1) {
        const seat = askedSeat(g);
        asked.push(seat);
        g.act(seat).chooseCards(`c${seat}`);
      }
      expect(asked).toEqual(reversed ? [0, 3, 2, 1] : [0, 1, 2, 3]);
    }
  });

  test('the starting point is the active player, whoever that is', () => {
    const g = table(
      4,
      (b) => {
        hands(b, 4);
        b.seat(2).hand(DISCARD).pool('UUUU');
      },
      { active: 2, priority: 2 },
      true,
    );
    g.act(2).cast(DISCARD, { pay: true });
    g.passAll();
    const asked: number[] = [];
    for (let i = 0; i < 4; i += 1) {
      const seat = askedSeat(g);
      asked.push(seat);
      g.act(seat).chooseCards(`c${seat}`);
    }
    expect(asked).toEqual([2, 1, 0, 3]);
  });

  test('"for each opponent" asks in turn order from the controller: 3, 2, 1 when reversed (Nihiloor’s order)', () => {
    for (const reversed of [true, false]) {
      const g = table(
        4,
        (b) => {
          b.seat(0).hand(TAPPER).pool('UUUU').battlefield(BEARS, { label: 'mine' });
          for (const seat of [1, 2, 3]) b.seat(seat).battlefield(ANGEL);
        },
        {},
        reversed,
      );
      g.act(0).cast(TAPPER, { pay: true });
      g.passAll();
      g.passAll();
      const forPlayers: number[] = [];
      for (let i = 0; i < 3; i += 1) {
        const d = g.state.pending;
        if (d?.kind !== 'choosePermanent')
          throw new Error(`expected a permanent choice, got ${d?.kind}`);
        forPlayers.push(d.forPlayer ?? -1);
        g.act(0).choosePermanents();
      }
      expect(forPlayers).toEqual(reversed ? [3, 2, 1] : [1, 2, 3]);
    }
  });

  test('triggers of every player are put on the stack in turn order: the last one placed resolves first (CR 603.3b)', () => {
    for (const reversed of [true, false]) {
      const g = table(
        4,
        (b) => {
          for (let seat = 0; seat < 4; seat += 1) b.seat(seat).battlefield(PULSE);
        },
        {},
        reversed,
      );
      g.advanceTo('upkeep', { turn: 'next' });
      const active = g.state.turn.activeSeat;
      expect(active).toBe(reversed ? 3 : 1);
      // The triggers go on the stack as the upkeep begins, active player's first, so the other players' resolve before it.
      const life = () => g.state.seats.map((s) => s.life);
      const before = life();
      for (let i = 0; i < 4; i += 1) g.passAll();
      expect(life().map((l, s) => l - (before[s] ?? 0))).toEqual([1, 1, 1, 1]);
      const gains = g
        .eventsSince(0)
        .flatMap((e) => (e.kind === 'lifeGained' && e.amount === 1 ? [e.seat] : []));
      const order = [
        active,
        ...(reversed ? [active - 1, active - 2, active - 3] : [active + 1, active + 2, active + 3]),
      ].map((s) => (s + 4) % 4);
      // Resolution order is the reverse of placement (the stack is last in, first out).
      expect(gains.slice(-4)).toEqual([...order].reverse());
    }
  });

  test('priority goes to the previous seat after the active player passes (CR 117.3d)', () => {
    const g = table(4, () => {}, {}, true);
    g.act(0).pass();
    expect(g.state.pending).toMatchObject({ kind: 'priority', seat: 3 });
    g.act(3).pass();
    expect(g.state.pending).toMatchObject({ kind: 'priority', seat: 2 });
    const plain = table(4);
    plain.act(0).pass();
    expect(plain.state.pending).toMatchObject({ kind: 'priority', seat: 1 });
  });

  test('a spell cast after the reversal is answered in the new order', () => {
    const g = table(4, (b) => {
      lever(b, 0, 'Island');
      b.seat(0).battlefield('Island');
    });
    pullLever(g, 0);
    g.act(0).pass();
    expect(g.state.pending).toMatchObject({ kind: 'priority', seat: 3 });
  });
});

describe('"exile two creature cards from graveyards" (The Mimeoplasm) lists the graveyards in turn order from the controller', () => {
  test.each([
    [false, ['bears0', 'angel1', 'spider2', 'elves3']],
    [true, ['bears0', 'elves3', 'spider2', 'angel1']],
  ])('reversed %s', (reversed, expected) => {
    const g = table(
      4,
      (b) => {
        b.seat(0).graveyard(BEARS, { label: 'bears0' });
        b.seat(1).graveyard(ANGEL, { label: 'angel1' });
        b.seat(2).graveyard('Giant Spider', { label: 'spider2' });
        b.seat(3).graveyard('Llanowar Elves', { label: 'elves3' });
      },
      {},
      reversed,
    );
    const rule = {
      kind: 'entersAsCopy',
      what: { types: ['creature'] },
      optional: true,
      duration: 'permanent',
      exileTwoFromGraveyards: { counter: '+1/+1' },
    } as never;
    expect(copyCandidates(g.state, 0, rule, null)).toEqual(expected.map((l) => g.id(l)));
  });
});

describe('left and right are seats, not turn order (CR 803.1b)', () => {
  /** Seat 0 controls the compass and a Grizzly Bears; seat 0 may attack only the nearest opponent the compass names. */
  const attackTarget = (compass: string, reversed: boolean, target: 1 | 2 | 3): boolean => {
    const g = table(
      4,
      (b) => b.seat(0).battlefield(compass).battlefield(BEARS, { label: 'attacker' }),
      {},
      reversed,
    );
    g.act(0).activate(compass);
    g.passAll();
    g.advanceTo('declareAttackers', { attack: false });
    return g.act(0).try.declareAttackers([{ attacker: 'attacker', target: { player: target } }]).ok;
  };

  test.each([false, true])(
    'left stays seat 1 and right stays seat 3 with the turn order reversed: %s',
    (reversed) => {
      expect(attackTarget(LEFT, reversed, 1)).toBe(true);
      expect(attackTarget(LEFT, reversed, 2)).toBe(false);
      expect(attackTarget(LEFT, reversed, 3)).toBe(false);
      expect(attackTarget(RIGHT, reversed, 3)).toBe(true);
      expect(attackTarget(RIGHT, reversed, 1)).toBe(false);
      expect(attackTarget(RIGHT, reversed, 2)).toBe(false);
    },
  );
});

describe('a player leaves a reversed game (CR 800.4a, 725.4, 726.4)', () => {
  test('the monarch leaves on another player’s turn: the active player becomes the monarch', () => {
    const g = table(4, () => {}, { monarch: 2, priority: 2 }, true);
    g.act(2).concede();
    g.expect.hasLost(2);
    g.expect.monarch(0);
  });

  test('the active player leaves while the monarch: the next player in the reversed order takes it, not seat 1 (CR 725.4)', () => {
    const g = table(4, () => {}, { monarch: 0 }, true);
    g.act(0).concede();
    g.expect.hasLost(0);
    g.expect.monarch(3);
    g.expect.eventLog([{ kind: 'monarchChanged', from: 0, to: 3 }]);
  });

  test('the active player leaves while it has the initiative: the next player in the reversed order takes it (CR 726.4)', () => {
    const g = table(4, () => {}, { initiative: 0 }, true);
    g.act(0).concede();
    g.expect.hasLost(0);
    g.expect.initiative(3);
  });

  test('the active player leaves and the next seat in the reversed order has gone too: the one after takes the monarchy', () => {
    const g = table(4, () => {}, { monarch: 0 }, true);
    concedeSeat(g, 3);
    concedeSeat(g, 0);
    g.expect.monarch(2);
  });

  test('the next turn skips the seat that left and goes on backwards', () => {
    const g = table(4, () => {}, {}, true);
    concedeSeat(g, 3);
    g.expect.hasLost(3);
    expect(seatsOfNextTurns(g, 3)).toEqual([2, 1, 0]);
    g.expect.invariants();
  });

  test('a seat passed over expires what lasted until its turn began, in the reversed direction (CR 800.4m)', () => {
    const g = table(4, (b) => b.seat(3).battlefield(LEFT), { priority: 3 }, true);
    g.act(3).activate(LEFT);
    g.passAll();
    expect(g.state.continuousEffects).toHaveLength(1);
    concedeSeat(g, 3);
    g.expect.hasLost(3);
    // The turn of seat 3 would have come next; it is passed over and the effect ends there.
    g.advanceTo('upkeep', { turn: 'next' });
    expect(g.state.turn.activeSeat).toBe(2);
    expect(g.state.continuousEffects).toHaveLength(0);
  });
  test('every seat passed over on the way expires its effects: with seats 3 and 2 gone the turn is seat 1’s (CR 800.4m)', () => {
    const g = table(4, (b) => b.seat(2).battlefield(LEFT), { priority: 2 }, true);
    g.act(2).activate(LEFT);
    g.passAll();
    expect(g.state.continuousEffects).toHaveLength(1);
    concedeSeat(g, 3);
    concedeSeat(g, 2);
    g.advanceTo('upkeep', { turn: 'next' });
    expect(g.state.turn.activeSeat).toBe(1);
    expect(g.state.continuousEffects).toHaveLength(0);
  });
});
