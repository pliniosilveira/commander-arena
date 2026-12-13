// "As an additional cost to cast this spell, you may remove any number of +1/+1 counters from among creatures you control. This spell costs {2} less to cast for each counter removed
// this way" (Frenzied Metabolism): an optional additional cost announced as the spell is cast that lowers the total cost determined at CR 601.2f.
// Pins (rule numbers the repository's own comments already cite; the rules text is not in this worktree, so none is quoted): CR 118.8 and 601.2b (an optional additional cost is
// announced as the spell is cast), CR 601.2f (the total cost: reductions take generic mana only), CR 122.1 (counters), CR 733 (cancel rewinds the cast, counters included).
// Scryfall ruling of the real card (2022-10-07, wotc): the cost can't go below {G}{G}, and any number of counters may be removed even if they won't reduce the cost any further.
// Cards are SYNTHETIC.
import { describe, expect, test } from 'vitest';
import { getLegalActions, isFeatureSupported, validateCard } from '../src/index';
import type { ScenarioGame } from '../src/testing/index';
import { scenario } from '../src/testing/index';
import { singleFaceCard } from './dsl-helpers';
import { choosePermanentDecision, chooseXDecision } from './pending-helpers';

const TITAN = 'SYNTHETIC Counter Titan'; // {6}{G}{G}, costs {2} less for each +1/+1 counter removed
const BEARS = 'Grizzly Bears';
const COST = {
  kind: 'removeCountersReduction',
  counter: '+1/+1',
  among: { types: ['creature'], controller: 'you' },
  reduction: 2,
} as const;

const titan = singleFaceCard({
  name: TITAN,
  manaCost: ['6', 'G', 'G'],
  types: ['creature'],
  colors: ['G'],
  colorIdentity: ['G'],
  power: 5,
  toughness: 5,
  oracleText:
    'As an additional cost to cast this spell, you may remove any number of +1/+1 counters from among creatures you control. This spell costs {2} less to cast for each counter removed this way.',
  additionalCosts: [COST],
});

const forests = (n: number): string[] => Array.from({ length: n }, () => 'Forest');
const LIBRARY = Array.from({ length: 6 }, () => 'Plains');

type Setup = (b: ReturnType<typeof scenario>) => ReturnType<typeof scenario>;
function start(lands: number, mine: Setup = (b) => b, seats = 2) {
  const base = mine(
    scenario({ seats })
      .define(titan)
      .seat(0)
      .hand(TITAN, { label: 'titan' })
      .library(...LIBRARY)
      .battlefield(...forests(lands)),
  );
  let b = base;
  for (let s = 1; s < seats; s += 1) b = b.seat(s).library(...LIBRARY);
  return b.seat(0).at('precombatMain', { active: 0, turn: 3 }).build();
}
const bears =
  (label: string, counters: number): Setup =>
  (b) =>
    b.battlefield(BEARS, { label, counters: counters === 0 ? {} : { '+1/+1': counters } });
const both =
  (...setups: Setup[]): Setup =>
  (b) =>
    setups.reduce((acc, f) => f(acc), b);
const castable = (g: ScenarioGame): boolean =>
  getLegalActions(g.state, 0).some((a) => a.kind === 'castSpell' && a.object === g.id('titan'));
const tappedForests = (g: ScenarioGame): number =>
  Object.values(g.state.objects).filter((o) => o.zone === 'battlefield' && o.tapped).length; // only the lands are tapped in these scenarios

describe('the card is valid and supported', () => {
  test('validate', () => expect(validateCard(titan)).toEqual([]));
  test.each(['cost:removeCountersReduction', 'ability:optionalRemoveCountersReduction'] as const)(
    '%s',
    (ref) => expect(isFeatureSupported(ref)).toBe(true),
  );
  test('what validateCard refuses: a zero reduction, an opponent’s permanents, a second such cost, a choice of ways', () => {
    const faceWith = (costs: readonly unknown[]) =>
      ({ ...titan, faces: [{ ...titan.faces[0], additionalCosts: costs }] }) as never;
    expect(validateCard(faceWith([{ ...COST, reduction: 0 }])).length).toBeGreaterThan(0);
    expect(
      validateCard(faceWith([{ ...COST, among: { types: ['creature'], controller: 'opponent' } }]))
        .length,
    ).toBeGreaterThan(0);
    expect(validateCard(faceWith([COST, COST])).length).toBeGreaterThan(0);
    expect(
      validateCard({
        ...titan,
        faces: [
          {
            ...titan.faces[0],
            additionalCosts: undefined,
            additionalCostChoice: [[COST], [{ kind: 'payLife', amount: 2 }]],
          },
        ],
      } as never).length,
    ).toBeGreaterThan(0);
  });
});

describe('the number of counters removed (CR 118.8, 601.2b, 601.2f)', () => {
  test('none removed: the spell costs its whole mana cost and the counters stay', () => {
    const g = start(8, bears('a', 3));
    const cast = g.act(0).cast('titan');
    const d = chooseXDecision(g);
    expect([d.purpose, d.min, d.max]).toEqual(['removeCountersReduction', 0, 3]);
    cast.x(0);
    g.act(0).payAuto();
    expect(tappedForests(g)).toBe(8);
    g.expect.counters('a', { '+1/+1': 3 });
    g.passAll();
    g.expect.zone(TITAN, 'battlefield');
    g.expect.invariants();
  });

  test('each counter removed takes {2} off the generic part: one counter is {4}{G}{G}', () => {
    const g = start(6, bears('a', 3));
    const cast = g.act(0).cast('titan');
    // The whole cost (8 mana) is out of reach with six lands: the fewest removed that leaves it payable is one.
    expect(chooseXDecision(g).min).toBe(1);
    cast.x(1);
    g.expect.counters('a', { '+1/+1': 2 });
    g.act(0).payAuto();
    expect(tappedForests(g)).toBe(6);
    g.passAll();
    g.expect.zone(TITAN, 'battlefield');
  });

  test('the reduction stops at the colored part: {G}{G} is the least, however many counters come off (the ruling)', () => {
    const g = start(2, bears('a', 5));
    const cast = g.act(0).cast('titan');
    const d = chooseXDecision(g);
    expect([d.min, d.max]).toEqual([3, 5]);
    cast.x(5);
    g.expect.counters('a', {});
    g.act(0).payAuto();
    expect(tappedForests(g)).toBe(2);
    g.passAll();
    g.expect.zone(TITAN, 'battlefield');
    g.expect.invariants();
  });

  test('exactly as many counters as the cast needs: nothing is asked, they come off', () => {
    const g = start(2, bears('a', 3));
    g.act(0).cast('titan');
    g.expect.counters('a', {});
    g.expect.pending('payMana', 0);
    g.act(0).payAuto();
    g.passAll();
    g.expect.zone(TITAN, 'battlefield');
  });

  test('no counter of the kind among the creatures: nothing is asked', () => {
    const g = start(
      8,
      both(bears('plain', 0), (b) =>
        b.battlefield(BEARS, { label: 'charged', counters: { charge: 4 } }),
      ),
    );
    g.act(0).cast('titan');
    g.expect.pending('payMana', 0);
    g.expect.counters('charged', { charge: 4 });
  });

  test('the spell is offered only when the counters make its cost payable', () => {
    expect(castable(start(2, bears('a', 2)))).toBe(false);
    expect(castable(start(2, bears('a', 3)))).toBe(true);
    // CR 601.2f: the colored mana is never taken off: with one land {G}{G} cannot be paid, whatever the counters.
    expect(castable(start(1, bears('a', 9)))).toBe(false);
    expect(castable(start(8))).toBe(true);
  });

  test('cancel puts the counters back and rewinds the cast (CR 733)', () => {
    const g = start(5, both(bears('a', 2), bears('b', 2)));
    const before = g.positionHash();
    const cast = g.act(0).cast('titan');
    cast.x(2);
    // Two of four counters came off; the question of which creature is open.
    expect(choosePermanentDecision(g).purpose).toBe('removeCountersCost');
    g.act(0).cancel();
    g.expect.position(before);
    g.expect.counters('a', { '+1/+1': 2 });
    g.expect.counters('b', { '+1/+1': 2 });
    g.expect.pending('priority', 0);
  });

  test('cancel at the number question rewinds too', () => {
    const g = start(8, bears('a', 3));
    const before = g.positionHash();
    g.act(0).cast('titan');
    g.act(0).cancel();
    g.expect.position(before);
  });
});

describe('the creatures the counters come off (CR 122.1)', () => {
  test('one counter at a time, from the creature the caster chooses, among several', () => {
    const g = start(4, both(bears('a', 2), bears('b', 1), bears('c', 1)));
    const cast = g.act(0).cast('titan');
    expect(chooseXDecision(g).max).toBe(4);
    cast.x(2);
    const first = choosePermanentDecision(g);
    expect([first.purpose, first.forCost, first.min, first.max, first.legal.length]).toEqual([
      'removeCountersCost',
      true,
      1,
      1,
      3,
    ]);
    g.act(0).choosePermanents('b');
    g.expect.counters('b', {});
    // One counter is still owed; b has none left to give.
    expect(choosePermanentDecision(g).legal.length).toBe(2);
    g.act(0).choosePermanents('a');
    g.expect.counters('a', { '+1/+1': 1 });
    g.expect.counters('c', { '+1/+1': 1 });
    g.act(0).payAuto();
    expect(tappedForests(g)).toBe(4);
    g.passAll();
    g.expect.zone(TITAN, 'battlefield');
    g.expect.invariants();
  });

  test('a creature without the counter, or one outside the candidates, is no legal choice', () => {
    const g = start(4, both(bears('a', 2), bears('b', 2), bears('none', 0)));
    const cast = g.act(0).cast('titan');
    cast.x(2);
    expect(() => g.act(0).choosePermanents('none')).toThrow();
    expect(() => g.act(0).choosePermanents('a', 'b')).toThrow();
    g.act(0).choosePermanents('a');
    g.expect.counters('a', { '+1/+1': 1 });
    g.act(0).choosePermanents('a');
    g.expect.counters('a', {});
    g.expect.counters('b', { '+1/+1': 2 });
  });

  test('one creature holds them all: the engine removes them and says so', () => {
    const g = start(4, both(bears('a', 3), bears('none', 0)));
    const cast = g.act(0).cast('titan');
    cast.x(2);
    g.expect.counters('a', { '+1/+1': 1 });
    g.expect.eventLog([
      { kind: 'permanentsChosen', purpose: 'removeCountersCost', automatic: true },
    ]);
  });
});

describe('a table of four: only the caster’s own creatures count', () => {
  test('counters on the opponents’ creatures are not offered and stay where they are', () => {
    const g = start(
      6,
      both(bears('mine', 3), (b) =>
        b
          .seat(1)
          .battlefield(BEARS, { label: 'theirs', counters: { '+1/+1': 4 } })
          .seat(2)
          .battlefield(BEARS, { label: 'also theirs', counters: { '+1/+1': 4 } })
          .seat(3)
          .battlefield(BEARS, { label: 'third', counters: { '+1/+1': 4 } })
          .seat(0),
      ),
      4,
    );
    const cast = g.act(0).cast('titan');
    const d = chooseXDecision(g);
    expect([d.min, d.max]).toEqual([1, 3]);
    cast.x(3);
    g.expect.counters('mine', {});
    g.expect.counters('theirs', { '+1/+1': 4 });
    g.expect.counters('also theirs', { '+1/+1': 4 });
    g.expect.counters('third', { '+1/+1': 4 });
    g.act(0).payAuto();
    g.passAll();
    g.expect.zone(TITAN, 'battlefield');
  });

  test('an opponent’s counters do not make the spell castable', () => {
    const g = start(
      2,
      (b) =>
        b
          .seat(1)
          .battlefield(BEARS, { counters: { '+1/+1': 6 } })
          .seat(0),
      3,
    );
    expect(castable(g)).toBe(false);
  });
});
