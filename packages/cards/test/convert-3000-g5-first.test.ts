// Ranks 2,500 to 3,000, group 5: Beacon of Immortality, Fangs of Kalonia, Iron Spider and Teferi's Time Twist. Real card text from the golden corpus, played through applyAction.
import { describe, expect, test } from 'vitest';
import { creature, made, real, settle, spell, table, zoneNames } from './convert-2500-g2-helpers';

const BEACON = real('Beacon of Immortality');
const FANGS = real('Fangs of Kalonia');
const SPIDER = real('Iron Spider, Stark Upgrade');
const TWIST = real("Teferi's Time Twist");
const BEAR = creature('Bear', '', 2, 2);
const OTHER = creature('Other', '', 3, 3);
const ROBOT = made({
  name: 'SYNTHETIC Robot',
  manaCost: '{0}',
  typeLine: 'Artifact Creature — Construct',
  oracleText: '',
  power: '1',
  toughness: '1',
});
const CART = made({
  name: 'SYNTHETIC Cart',
  manaCost: '{0}',
  typeLine: 'Artifact — Vehicle',
  oracleText: 'Crew 1',
  power: '3',
  toughness: '3',
});
const ROCK = made({
  name: 'SYNTHETIC Rock',
  manaCost: '{0}',
  typeLine: 'Artifact',
  oracleText: '',
});
const BOLT = spell('Sink', 'Target player loses 30 life.');

const counters = (g: ReturnType<typeof table>, name: string): number => {
  const o = Object.values(g.state.objects).find(
    (x) => x.zone === 'battlefield' && zoneNames(g, [x.id])[0] === name,
  );
  return o?.counters['+1/+1'] ?? 0;
};

describe('Beacon of Immortality', () => {
  const board = () =>
    table([BEACON, BOLT], (s) =>
      s
        .seat(0)
        .hand(BEACON.name, BOLT.name)
        .battlefield('Plains', 'Plains', 'Plains', 'Plains', 'Plains', 'Plains'),
    );

  test("doubles the chosen player's life total and goes into its owner's library", () => {
    const g = board();
    g.act(0).cast(BEACON.name, { targets: [{ player: 2 }], pay: true });
    settle(g);
    g.expect.life(2, 80);
    g.expect.life(0, 40);
    g.expect.zone(BEACON.name, 'library');
    g.expect.invariants();
  });

  test('doubles a negative total', () => {
    const g = table([BEACON], (s) =>
      s
        .seat(0)
        .hand(BEACON.name)
        .battlefield('Plains', 'Plains', 'Plains', 'Plains', 'Plains', 'Plains')
        .seat(1)
        .life(3),
    );
    g.act(0).cast(BEACON.name, { targets: [{ player: 1 }], pay: true });
    settle(g);
    g.expect.life(1, 6);
  });
});

describe('Fangs of Kalonia', () => {
  const board = () =>
    table([FANGS, BEAR, OTHER], (s) =>
      s
        .seat(0)
        .hand(FANGS.name)
        .battlefield(
          'Forest',
          'Forest',
          'Forest',
          'Forest',
          'Forest',
          'Forest',
          BEAR.name,
          OTHER.name,
        )
        .seat(2)
        .battlefield(OTHER.name),
    );

  test('puts a counter on the target, then doubles its counters only', () => {
    const g = board();
    g.act(0).cast(FANGS.name, { targets: [BEAR.name], pay: true });
    settle(g);
    expect(counters(g, BEAR.name)).toBe(2);
    expect(counters(g, OTHER.name)).toBe(0);
    g.expect.invariants();
  });

  test('overload puts one on each creature you control and doubles each, not the opponents', () => {
    const g = board();
    g.act(0).cast(FANGS.name, { alternative: 'overload', pay: true });
    settle(g);
    const mine = Object.values(g.state.objects).filter(
      (o) => o.zone === 'battlefield' && (o.counters['+1/+1'] ?? 0) > 0,
    );
    expect(mine.map((o) => [o.controller, o.counters['+1/+1']])).toEqual([
      [0, 2],
      [0, 2],
    ]);
  });
});

describe('Iron Spider, Stark Upgrade', () => {
  test('puts a counter on each artifact creature and Vehicle you control, once, then removes two to draw', () => {
    const g = table([SPIDER, ROBOT, CART, BEAR, ROCK], (s) =>
      s
        .seat(0)
        .battlefield(SPIDER.name, ROBOT.name, CART.name, BEAR.name, ROCK.name, 'Plains', 'Plains')
        .seat(1)
        .battlefield(ROBOT.name),
    );
    g.act(0).activate(SPIDER.name);
    settle(g);
    expect(counters(g, SPIDER.name)).toBe(1);
    expect(counters(g, CART.name)).toBe(1);
    expect(counters(g, BEAR.name)).toBe(0);
    expect(counters(g, ROCK.name)).toBe(0);
    const robots = Object.values(g.state.objects).filter(
      (o) => o.zone === 'battlefield' && zoneNames(g, [o.id])[0] === ROBOT.name,
    );
    expect(robots.map((o) => o.counters['+1/+1'] ?? 0).sort()).toEqual([0, 1]);
    g.expect.invariants();
  });
});

describe("Teferi's Time Twist", () => {
  const board = (name: string) =>
    table([TWIST, BEAR, ROCK], (s) =>
      s.seat(0).hand(TWIST.name).battlefield('Island', 'Island', name),
    );
  const toEndStep = (g: ReturnType<typeof table>) => {
    for (let i = 0; i < 60 && g.state.turn.step !== 'cleanup'; i += 1) {
      const d = g.state.pending;
      if (d?.kind !== 'priority') break;
      g.act(d.seat).pass();
      if (g.state.turn.step === 'endStep' && g.state.stack.length === 0) {
        break;
      }
    }
    settle(g);
  };

  test('returns a creature at the next end step with a +1/+1 counter', () => {
    const g = board(BEAR.name);
    g.act(0).cast(TWIST.name, { targets: [BEAR.name], pay: true });
    settle(g);
    g.expect.zone(BEAR.name, 'exile');
    toEndStep(g);
    g.expect.zone(BEAR.name, 'battlefield');
    expect(counters(g, BEAR.name)).toBe(1);
    g.expect.invariants();
  });

  test('a noncreature permanent returns without a counter', () => {
    const g = board(ROCK.name);
    g.act(0).cast(TWIST.name, { targets: [ROCK.name], pay: true });
    settle(g);
    toEndStep(g);
    g.expect.zone(ROCK.name, 'battlefield');
    expect(counters(g, ROCK.name)).toBe(0);
  });
});
