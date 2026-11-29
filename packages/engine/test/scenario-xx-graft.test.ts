// Graft (CR 702.58a, 702.58b): "This permanent enters with N +1/+1 counters on it" and "Whenever another
// creature enters, if this permanent has a +1/+1 counter on it, you may move a +1/+1 counter from this
// permanent onto that creature." Pins: CR 702.58a (the static and the trigger, any player's creature, "another"),
// CR 603.4 (intervening "if": no trigger without a counter), CR 702.58b (each instance works separately),
// CR 122.1, 122.6 (counters move), CR 614.1c (enters with counters). Cards are SYNTHETIC
// (src/cards/fixtures/synthetic-graft.ts) or real fixtures. Written for any number of seats.
import { describe, test } from 'vitest';
import { type ScenarioGame, scenario } from '../src/testing/index';

const FROG = 'SYNTHETIC Graft Frog'; // 0/0 {1}{G}, Graft 3
const DOUBLE = 'SYNTHETIC Double Graft Frog'; // 0/0 {2}{G}, Graft 1 twice
const LAND = 'SYNTHETIC Graft Land'; // Graft 1
const BEARS = 'Grizzly Bears'; // 2/2 {1}{G}

const cast = (g: ScenarioGame, seat: 0 | 1 | 2, card: string): void => {
  g.act(seat).cast({ name: card, zone: 'hand', nth: 0 }, { pay: true });
  g.passAll();
};

describe('CR 702.58a (Graft): the static ability', () => {
  test('a creature with graft 3 enters with three +1/+1 counters', () => {
    const g = scenario().seat(0).hand(FROG).battlefield('Forest', 'Forest').build();
    cast(g, 0, FROG);
    g.expect.zone(FROG, 'battlefield', { seat: 0 });
    g.expect.counters(FROG, { '+1/+1': 3 });
    g.expect.pt(FROG, 3, 3);
    g.expect.invariants();
  });

  test('it does not trigger on its own entering ("another")', () => {
    const g = scenario().seat(0).hand(FROG).battlefield('Forest', 'Forest').build();
    cast(g, 0, FROG);
    g.expect.stack([]);
    g.expect.counters(FROG, { '+1/+1': 3 });
  });

  test('two instances put their counters on it together (702.58b)', () => {
    const g = scenario().seat(0).hand(DOUBLE).battlefield('Forest', 'Forest', 'Forest').build();
    cast(g, 0, DOUBLE);
    g.expect.counters(DOUBLE, { '+1/+1': 2 });
  });
});

describe('CR 702.58a (Graft): the triggered ability', () => {
  const board = () =>
    scenario()
      .seat(0)
      .battlefield(FROG, { counters: { '+1/+1': 3 } })
      .battlefield('Forest', 'Forest')
      .hand(BEARS)
      .build();

  test('accepting moves a counter onto the creature that entered', () => {
    const g = board();
    cast(g, 0, BEARS);
    g.act(0).accept();
    g.passAll();
    g.expect.counters(FROG, { '+1/+1': 2 });
    g.expect.counters(BEARS, { '+1/+1': 1 });
    g.expect.pt(BEARS, 3, 3);
    g.expect.pt(FROG, 2, 2);
    g.expect.invariants();
  });

  test('declining moves nothing', () => {
    const g = board();
    cast(g, 0, BEARS);
    g.act(0).decline();
    g.passAll();
    g.expect.counters(FROG, { '+1/+1': 3 });
    g.expect.counters(BEARS, {});
  });

  test('a creature of another player triggers it too, and the counter goes onto it', () => {
    // Seat 2 holds the turn and casts the creature.
    const h = scenario({ seats: 3 })
      .seat(0)
      .battlefield(FROG, { counters: { '+1/+1': 3 } })
      .seat(2)
      .hand(BEARS)
      .battlefield('Forest', 'Forest')
      .at('precombatMain', { active: 2 })
      .build();
    cast(h, 2, BEARS);
    // The Frog's controller, seat 0, answers the question.
    h.act(0).accept();
    h.passAll();
    h.expect.counters(FROG, { '+1/+1': 2 });
    h.expect.counters(BEARS, { '+1/+1': 1 });
    h.expect.invariants();
  });

  test('no +1/+1 counter on it: it does not trigger (intervening "if", CR 603.4)', () => {
    const g = scenario()
      .seat(0)
      .battlefield(FROG)
      .battlefield('Forest', 'Forest')
      .hand(BEARS)
      .build();
    cast(g, 0, BEARS);
    g.expect.stack([]);
    g.expect.counters(BEARS, {});
  });

  test('the last counter can be moved, leaving the grafted creature to die as 0/0', () => {
    const g = scenario()
      .seat(0)
      .battlefield(FROG, { counters: { '+1/+1': 1 } })
      .battlefield('Forest', 'Forest')
      .hand(BEARS)
      .build();
    cast(g, 0, BEARS);
    g.act(0).accept();
    g.passAll();
    g.expect.zone(FROG, 'graveyard', { seat: 0 });
    g.expect.counters(BEARS, { '+1/+1': 1 });
  });

  test('a land with graft carries the counter and moves it onto a creature', () => {
    const g = scenario().seat(0).hand(LAND).hand(BEARS).battlefield('Forest', 'Forest').build();
    g.act(0).playLand({ name: LAND, zone: 'hand', nth: 0 });
    g.expect.counters(LAND, { '+1/+1': 1 });
    cast(g, 0, BEARS);
    g.act(0).accept();
    g.passAll();
    g.expect.counters(LAND, {});
    g.expect.counters(BEARS, { '+1/+1': 1 });
    g.expect.invariants();
  });

  test('each instance works separately: two instances, two triggers', () => {
    const g = scenario()
      .seat(0)
      .battlefield(DOUBLE, { counters: { '+1/+1': 2 } })
      .battlefield('Forest', 'Forest')
      .hand(BEARS)
      .build();
    cast(g, 0, BEARS);
    // Two triggers of the same source: the controller orders them, then answers each question.
    if (g.state.pending?.kind === 'orderTriggers') {
      g.act(0).orderTriggers(0, 1);
    }
    g.act(0).accept();
    g.passAll();
    g.act(0).accept();
    g.passAll();
    g.expect.counters(BEARS, { '+1/+1': 2 });
    g.expect.counters(DOUBLE, {});
  });
});
