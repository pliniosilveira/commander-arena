// "Each opponent skips their next untap step" (CR 614.10, 614.10a, 500.11), a morph cost that returns Islands (CR 702.37e, 118.3, 903.9b), "+2/-2 or -2/+2" chosen on resolution
// (CR 608.2d) and a suspended card that loses a time counter for each spell an opponent casts (CR 702.62b, 113.6b). Cards are SYNTHETIC (src/cards/fixtures/synthetic-turn-up-tide.ts).
import { describe, expect, test } from 'vitest';
import { isFeatureSupported, syntheticCard, validateCard } from '../src/index';
import type { ScenarioGame } from '../src/testing/index';
import { scenario } from '../src/testing/index';

const ELEMENTAL = 'SYNTHETIC Morph Tide Elemental';
const SAGE = 'SYNTHETIC Morph Tide Sage';
const SHAPER = 'SYNTHETIC Morph Tide Shaper';
const DRYAD = 'SYNTHETIC Tide Island Dryad';
const WATCHER = 'SYNTHETIC Suspend Spell Watcher';
const BEARS = 'Grizzly Bears';
const MURMUR = 'SYNTHETIC Tide Murmur';
const FILLER = Array.from({ length: 10 }, () => 'Plains');

type Builder = ReturnType<typeof scenario>;

function game(
  mine: (b: Builder) => Builder,
  theirs: (b: Builder, seat: number) => Builder = (b) => b,
  seats = 3,
): ScenarioGame {
  let b = mine(
    scenario({ seats })
      .seat(0)
      .library(...FILLER),
  );
  for (let s = 1; s < seats; s++) b = theirs(b.seat(s).library(...FILLER), s);
  return b.at('precombatMain', { active: 0, turn: 3 }).build();
}

const owed = (g: ScenarioGame, seat: number) => g.state.seats[seat]?.untapStepsToSkip ?? 0;
const tapped = (g: ScenarioGame, seat: number) => g.object({ name: BEARS, seat }).tapped;
const nextTurn = (g: ScenarioGame) => g.advanceTo('upkeep', { turn: 'next' });
const up = (g: ScenarioGame, name: string) => {
  g.act(0).turnFaceUp(name, { pay: true });
};

describe('the cards are known to the engine', () => {
  test('they validate and use supported features', () => {
    for (const name of [ELEMENTAL, SAGE, SHAPER, DRYAD, WATCHER]) {
      expect(validateCard(syntheticCard(name)), name).toEqual([]);
    }
    expect(isFeatureSupported('effect:skipNextUntapStep')).toBe(true);
    expect(isFeatureSupported('ability:morphReturn')).toBe(true);
  });

  test('a return cost has {0} for mana, a positive count and no sacrifice', () => {
    const sage = syntheticCard(SAGE);
    const issues = (returned: object, cost = ['0']) =>
      JSON.stringify(
        validateCard({
          ...sage,
          faces: sage.faces.map((f) => ({
            ...f,
            alternativeCosts: [
              { kind: 'morph', cost: [{ kind: 'mana', symbols: cost }], ...returned },
            ],
          })),
        } as typeof sage),
      );
    const filter = { subtypes: ['Island'] };
    expect(issues({ turnUpReturn: { filter, count: 2 } })).toBe('[]');
    expect(issues({ turnUpReturn: { filter, count: 0 } })).toContain('positive');
    expect(issues({ turnUpReturn: { filter, count: 2 } }, ['U'])).toContain('{0}');
  });
});

describe('"each opponent skips their next untap step"', () => {
  const setup = () =>
    game(
      (b) =>
        b
          .battlefield(ELEMENTAL, { faceDown: 'morph' })
          .battlefield('Island', { count: 2 })
          .battlefield(BEARS, { tapped: true }),
      (b) => b.battlefield(BEARS, { tapped: true }),
    );

  test('every opponent keeps their permanents tapped through their next untap step and untaps in the one after', () => {
    const g = setup();
    up(g, ELEMENTAL);
    g.passAll();
    expect([owed(g, 0), owed(g, 1), owed(g, 2)]).toEqual([0, 1, 1]);
    nextTurn(g);
    expect(g.state.turn.activeSeat).toBe(1);
    expect(tapped(g, 1)).toBe(true);
    expect(owed(g, 1)).toBe(0);
    nextTurn(g);
    expect(tapped(g, 2)).toBe(true);
    nextTurn(g); // the controller's own untap step happens
    expect(tapped(g, 0)).toBe(false);
    nextTurn(g);
    expect(tapped(g, 1)).toBe(false);
    g.expect.invariants();
  });

  test('two of them are two skipped steps (CR 614.10a)', () => {
    const g = game(
      (b) =>
        b
          .battlefield(ELEMENTAL, { faceDown: 'morph', label: 'a' })
          .battlefield(ELEMENTAL, { faceDown: 'morph', label: 'b' })
          .battlefield('Island', { count: 4 }),
      (b) => b.battlefield(BEARS, { tapped: true }),
      2,
    );
    up(g, 'a');
    g.passAll();
    up(g, 'b');
    g.passAll();
    expect(owed(g, 1)).toBe(2);
    nextTurn(g);
    nextTurn(g);
    nextTurn(g);
    expect(tapped(g, 1)).toBe(true);
    expect(owed(g, 1)).toBe(0);
    nextTurn(g);
    nextTurn(g);
    expect(tapped(g, 1)).toBe(false);
  });
});

describe('"Morph—Return two Islands you control to their owner\'s hand."', () => {
  const asked = (g: ScenarioGame) => {
    const d = g.state.pending;
    if (d?.kind !== 'choosePermanent') throw new Error(`expected choosePermanent, got ${d?.kind}`);
    return d;
  };

  test('the two chosen Islands return to their owners and the turn-up draws two', () => {
    const g = game((b) =>
      b
        .battlefield(SAGE, { faceDown: 'morph' })
        .battlefield('Island', { count: 2 })
        .battlefield('Island', { label: 'third' })
        .battlefield('Forest'),
    );
    const before = g.state.seats[0]?.hand.length ?? 0;
    up(g, SAGE);
    const d = asked(g);
    expect(d.purpose).toBe('bounce');
    expect([d.min, d.max, d.legal.length]).toEqual([2, 2, 3]);
    g.act(0).choosePermanents('third', { name: 'Island', nth: 0 });
    expect(g.object(SAGE).faceDown).toBeUndefined();
    g.passAll();
    expect(g.state.seats[0]?.hand.length).toBe(before + 4);
    g.expect.invariants();
  });

  test("an Island another player owns goes to its owner's hand", () => {
    const g = game(
      (b) => b.battlefield(SAGE, { faceDown: 'morph' }).battlefield('Island'),
      (b, s) => (s === 1 ? b.battlefield('Island', { controller: 0 }) : b),
    );
    up(g, SAGE);
    const d = asked(g);
    g.act(0).choose({ kind: 'choosePermanents', objects: d.legal });
    expect(g.state.seats[1]?.hand.length).toBe(1);
  });

  test('cancel takes the action back, and one Island is not enough', () => {
    const g = game((b) =>
      b.battlefield(SAGE, { faceDown: 'morph' }).battlefield('Island', { count: 2 }),
    );
    up(g, SAGE);
    g.act(0).cancel();
    expect(g.state.pending?.kind).toBe('priority');
    expect(g.object(SAGE).faceDown).toBeDefined();
    const one = game((b) => b.battlefield(SAGE, { faceDown: 'morph' }).battlefield('Island'));
    one.expect.illegal(0, { turnFaceUp: SAGE });
  });

  test('a returned commander may go to the command zone (CR 903.9b)', () => {
    for (const move of [true, false]) {
      const g = game((b) =>
        b
          .battlefield(SAGE, { faceDown: 'morph' })
          .battlefield(DRYAD, { commander: true })
          .battlefield('Island'),
      );
      up(g, SAGE);
      g.act(0).choose({ kind: 'choosePermanents', objects: asked(g).legal });
      expect(g.state.pending?.kind).toBe('commanderZone');
      if (move) g.act(0).sendToCommandZone();
      else g.act(0).declineCommandZone();
      expect(g.object(SAGE).faceDown).toBeUndefined();
      g.expect.zone(DRYAD, move ? 'command' : 'hand');
      expect(g.state.turnUpReturn).toBeUndefined();
      g.passAll();
      g.expect.invariants();
    }
  });
});

describe('"+2/-2 or -2/+2 until end of turn"', () => {
  const cast = (seat: number, choice: string) => {
    const g = game(
      (b) => b.battlefield(SHAPER, { faceDown: 'morph' }).battlefield('Island'),
      (b, s) => (s === 2 ? b.battlefield(BEARS) : b),
    );
    up(g, SHAPER);
    g.act(0).chooseTargets({ name: BEARS, seat });
    g.passAll();
    g.act(0).chooseOption(choice);
    return g;
  };

  test('the controller chooses as it resolves: -2/+2 on the Bears', () => {
    const g = cast(2, '-2/+2');
    g.expect.pt({ name: BEARS, seat: 2 }, 0, 4);
  });

  test('+2/-2 kills a 2/2', () => {
    const g = cast(2, '+2/-2');
    g.expect.zone(BEARS, 'graveyard');
    g.expect.invariants();
  });
});

describe('"Whenever an opponent casts a spell, if this card is suspended, remove a time counter from it"', () => {
  const counters = (g: ScenarioGame) =>
    g.state.exile.map((id) => g.state.objects[id]?.counters.time ?? 0);
  const setup = () =>
    game(
      (b) => b.hand(WATCHER, MURMUR).battlefield('Island').battlefield('Mountain'),
      (b) => b.hand(MURMUR).battlefield('Mountain'),
    );

  test('each spell of each opponent takes a counter, the last one casts the card; its own spells take none', () => {
    const g = setup();
    g.act(0).suspend(WATCHER, { pay: true });
    expect(counters(g)).toEqual([2]);
    g.act(0).cast(MURMUR, { pay: true });
    g.passAll();
    expect(counters(g)).toEqual([2]);
    g.pass();
    g.act(1).cast({ name: MURMUR, seat: 1 }, { pay: true });
    g.passAll();
    expect(counters(g)).toEqual([1]);
    g.expect.invariants();
  });

  test('a card that is not suspended does nothing', () => {
    const g = game(
      (b) => b.exile(WATCHER),
      (b) => b.hand(MURMUR).battlefield('Mountain'),
    );
    g.pass();
    g.act(1).cast({ name: MURMUR, seat: 1 }, { pay: true });
    expect(g.state.stack.length).toBe(1);
  });
});
