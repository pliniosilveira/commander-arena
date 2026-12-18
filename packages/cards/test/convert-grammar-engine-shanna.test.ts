// The Shanna deck (issue 1122): Heroic Feast and Shanna, Purifying Blade, read through the grammar only from their real card data (the golden corpus lines) and played through
// applyAction at 3 seats. CR 119.9 (a gain of 0 life is no event), 603.3d (the targets of a trigger are chosen as it is put on the stack), 107.3f (X chosen as the ability resolves,
// Shanna's ruling of 2022-09-09), 119.3 (life gained this turn).
import { readFileSync } from 'node:fs';
import { type CardDefinition, validateCard } from '@commander-arena/engine';
import { scenario } from '@commander-arena/engine/testing';
import { describe, expect, test } from 'vitest';
import { fromGoldenCard, importCard, parseGolden } from '../src/index';
import { NO_OVERRIDES, parsed } from './convert-grammar-helpers';

const GOLDEN = parseGolden(
  readFileSync(new URL('./fixtures/corpus/golden.jsonl', import.meta.url), 'utf8'),
);

function real(name: string): CardDefinition {
  const card = GOLDEN.find((c) => c.name === name);
  if (card === undefined) throw new Error(`${name} is not in the golden corpus`);
  const imported = importCard(fromGoldenCard(card), undefined, NO_OVERRIDES);
  expect(imported.support.unparsed, name).toEqual([]);
  expect(imported.support.reasons, name).toEqual([]);
  expect(imported.support.status, name).toBe('supported');
  expect(validateCard(imported.definition), name).toEqual([]);
  return imported.definition;
}

const FILLER = Array.from({ length: 14 }, () => 'Plains');
const BEARS = 'Grizzly Bears';
const GAIN_TWO = parsed('SYNTHETIC Gain Two', 'Sorcery', 'You gain 2 life.', {
  manaCost: '{W}',
  colors: ['W'],
});
const EACH_GAINS = parsed('SYNTHETIC Each Gains', 'Sorcery', 'Each player gains 3 life.', {
  manaCost: '{W}',
  colors: ['W'],
});

describe('Heroic Feast', () => {
  const feast = real('Heroic Feast');

  /** Seat 0 controls the Feast and three Grizzly Bears; seats 1 and 2 control one each. Seat 0's main phase. */
  const start = () => {
    const b = scenario({ seats: 3 })
      .define(feast)
      .define(GAIN_TWO)
      .define(EACH_GAINS)
      .at('precombatMain', { active: 0, turn: 2 });
    b.seat(0)
      .hand(GAIN_TWO.name, EACH_GAINS.name)
      .battlefield(feast.name)
      .battlefield(BEARS, { count: 3 })
      .battlefield('Plains', { count: 2 })
      .library(...FILLER);
    b.seat(1)
      .battlefield(BEARS)
      .library(...FILLER);
    b.seat(2)
      .battlefield(BEARS)
      .library(...FILLER);
    return b.build();
  };

  test('the life gain trigger takes up to as many targets as the life gained, of creatures I control', () => {
    const face = feast.faces[0];
    expect(
      face?.abilities.find((a) => a.kind === 'triggered' && a.trigger.kind === 'lifeGained'),
    ).toMatchObject({
      trigger: { kind: 'lifeGained', who: 'you' },
      targets: [
        {
          what: { kind: 'object', filter: { types: ['creature'], controller: 'you' } },
          upToTriggerAmount: true,
        },
      ],
      effect: { kind: 'addCounters', counter: '+1/+1', count: 1 },
    });
  });

  test('2 life gained: two of my creatures get a +1/+1 counter each, a third cannot be chosen', () => {
    const g = start();
    g.act(0).cast(GAIN_TWO.name, { pay: true });
    g.passAll();
    const mine = (nth: number) => ({
      name: BEARS,
      zone: 'battlefield' as const,
      controller: 0,
      nth,
    });
    expect(() => g.act(0).chooseTargets(mine(0), mine(1), mine(2))).toThrow();
    g.act(0).chooseTargets(mine(0), mine(1));
    g.passAll();
    g.expect.life(0, 42);
    g.expect.counters(mine(0), { '+1/+1': 1 });
    g.expect.counters(mine(1), { '+1/+1': 1 });
    g.expect.counters(mine(2), {});
    g.expect.invariants();
  });

  test('an opponent gaining life does not trigger it, and their creatures are not legal targets', () => {
    const g = start();
    g.act(0).cast(EACH_GAINS.name, { pay: true });
    g.passAll();
    // Only my own gain of 3 triggers it: up to three of my creatures.
    expect(() =>
      g.act(0).chooseTargets({ name: BEARS, zone: 'battlefield', seat: 1, nth: 0 }),
    ).toThrow();
    g.act(0).chooseTargets(
      { name: BEARS, zone: 'battlefield', seat: 0, nth: 0 },
      { name: BEARS, zone: 'battlefield', seat: 0, nth: 1 },
      { name: BEARS, zone: 'battlefield', seat: 0, nth: 2 },
    );
    g.passAll();
    for (let nth = 0; nth < 3; nth += 1) {
      g.expect.counters({ name: BEARS, zone: 'battlefield', seat: 0, nth }, { '+1/+1': 1 });
    }
    g.expect.counters({ name: BEARS, zone: 'battlefield', seat: 1, nth: 0 }, {});
    g.expect.counters({ name: BEARS, zone: 'battlefield', seat: 2, nth: 0 }, {});
    expect(g.state.stack.length).toBe(0);
    g.expect.invariants();
  });

  test('up to: no target at all puts no counter', () => {
    const g = start();
    g.act(0).cast(GAIN_TWO.name, { pay: true });
    g.passAll();
    g.act(0).chooseTargets();
    g.passAll();
    for (let nth = 0; nth < 3; nth += 1) {
      g.expect.counters({ name: BEARS, zone: 'battlefield', seat: 0, nth }, {});
    }
  });
});

describe('Shanna, Purifying Blade', () => {
  const shanna = real('Shanna, Purifying Blade');

  /** Seat 0 controls Shanna and `lands` Islands, and gains `gain` life (a sorcery of 2 life, cast `gain / 2` times) before its end step. */
  const start = (lands: number, casts: number) => {
    const b = scenario({ seats: 3 })
      .define(shanna)
      .define(GAIN_TWO)
      .at('precombatMain', { active: 0, turn: 2 });
    b.seat(0)
      .hand(...Array.from({ length: casts }, () => GAIN_TWO.name))
      .battlefield(shanna.name)
      .battlefield('Plains', { count: Math.max(1, casts) })
      .battlefield('Island', { count: lands })
      .library(...FILLER);
    b.seat(1).library(...FILLER);
    b.seat(2).library(...FILLER);
    const g = b.build();
    for (let k = 0; k < casts; k += 1) {
      g.act(0).cast({ name: GAIN_TWO.name, zone: 'hand', nth: 0 }, { pay: true });
      g.passAll();
    }
    return g;
  };
  const handSize = (g: ReturnType<typeof start>) => g.state.seats[0]?.hand.length ?? 0;

  test('the end step offer is a payAnyAmount of generic mana capped by the life gained this turn', () => {
    const face = shanna.faces[0];
    expect(face?.abilities).toContainEqual({ kind: 'keyword', keyword: { kind: 'lifelink' } });
    expect(face?.abilities.find((a) => a.kind === 'triggered')).toMatchObject({
      trigger: { kind: 'endStep', whose: 'you' },
      effect: {
        kind: 'payAnyAmount',
        symbol: '1',
        atMost: { kind: 'lifeGainedThisTurn' },
        ifPaid: { kind: 'draw', player: { kind: 'you' }, count: { kind: 'x' } },
      },
    });
  });

  test('no life gained: nobody is asked and nothing is drawn', () => {
    const g = start(5, 0);
    g.advanceTo('end');
    g.passAll();
    expect(g.state.pending?.kind).not.toBe('chooseX');
    expect(handSize(g)).toBe(0);
  });

  test('4 life gained, 5 Islands: X is from 0 to 4, and X = 3 pays {3} and draws three cards', () => {
    const g = start(5, 2);
    g.expect.life(0, 44);
    g.advanceTo('end');
    g.passAll();
    const d = g.state.pending;
    if (d?.kind !== 'chooseX') throw new Error('not asked');
    expect([d.min, d.max]).toEqual([0, 4]);
    g.act(0).chooseX(3);
    g.act(0).payAuto();
    g.passAll();
    expect(handSize(g)).toBe(3);
    g.expect.invariants();
  });

  test('the most is the mana I have when that is less than the life gained', () => {
    const g = start(1, 2);
    g.advanceTo('end');
    g.passAll();
    const d = g.state.pending;
    if (d?.kind !== 'chooseX') throw new Error('not asked');
    expect(d.max).toBe(1);
  });

  test('X = 0 draws nothing', () => {
    const g = start(5, 1);
    g.advanceTo('end');
    g.passAll();
    g.act(0).chooseX(0);
    g.passAll();
    expect(handSize(g)).toBe(0);
  });
});
