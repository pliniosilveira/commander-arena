// Squad (CR 702.157a): "As an additional cost to cast this spell, you may pay [cost] any number of times" and "When this creature enters, if its squad cost was paid, create a
// token that's a copy of it for each time its squad cost was paid."
// Pins: the count is asked as the spell is cast, up to the most the whole cost could be paid (CR 601.2b, 601.2f); each payment adds the cost to the total; one token per payment,
// all created together; the question is not asked when the cost cannot be paid even once; a countered spell makes no token; the token is not cast and makes no more tokens;
// a creature that has lost the ability as it enters does not trigger; the spell is not "kicked" (Squad is no Kicker). Squad does not look at an opponent, so it is the same at
// any table size.
// Cards: the SYNTHETIC cards of this file, and the real Counterspell and basic lands.
import { describe, expect, test } from 'vitest';
import { checkInvariants, validateCard } from '../src/index';
import { type ScenarioGame, scenario } from '../src/testing/index';
import { singleFaceCard } from './dsl-helpers';

const SOLDIER = 'SYNTHETIC Squad Soldier';
const HUSH = 'SYNTHETIC Squad Hush';
const COUNTERSPELL = 'Counterspell';

/** A 2/2 for {1}{W} with Squad {1}{W} and nothing else. */
const soldier = singleFaceCard({
  name: SOLDIER,
  manaCost: ['1', 'W'],
  types: ['creature'],
  subtypes: ['Human', 'Soldier'],
  colors: ['W'],
  colorIdentity: ['W'],
  power: 2,
  toughness: 2,
  oracleText: 'Squad {1}{W}',
  abilities: [
    { kind: 'keyword', keyword: { kind: 'squad', cost: [{ kind: 'mana', symbols: ['1', 'W'] }] } },
  ],
});

/** "Creatures lose all abilities." */
const hush = singleFaceCard({
  name: HUSH,
  manaCost: ['2', 'U'],
  types: ['enchantment'],
  colors: ['U'],
  colorIdentity: ['U'],
  oracleText: 'Creatures lose all abilities.',
  abilities: [
    {
      kind: 'static',
      static: {
        kind: 'loseAllAbilities',
        subject: { kind: 'filter', filter: { zone: 'battlefield', types: ['creature'] } },
      },
    },
  ],
});

const game = (lands: number, seats = 2): ScenarioGame => {
  let b = scenario({ seats })
    .seat(0)
    .define(soldier)
    .define(hush)
    .hand(SOLDIER)
    .battlefield('Plains', { count: lands })
    .seat(1)
    .hand(COUNTERSPELL)
    .battlefield('Island', { count: 2 });
  for (let seat = 2; seat < seats; seat += 1) b = b.seat(seat).battlefield('Island');
  return b.build();
};

const tapped = (g: ScenarioGame): number =>
  g.find({ name: 'Plains', zone: 'battlefield' }).filter((o) => o.tapped).length;

/** The spell resolves, then its enters trigger. */
const resolveAll = (g: ScenarioGame): void => {
  for (let i = 0; i < 12 && g.state.stack.length > 0; i += 1) {
    if (g.state.pending?.kind !== 'priority') throw new Error(`pending ${g.state.pending?.kind}`);
    g.pass();
  }
};

const soldiers = (g: ScenarioGame) => g.find({ name: SOLDIER, zone: 'battlefield' });

describe('the squad card is valid', () => {
  test('validates', () => {
    expect(validateCard(soldier)).toEqual([]);
  });
});

describe('the squad question (CR 702.157a, 601.2b)', () => {
  test('is asked as the spell is cast, with the cost and the most times it could be paid', () => {
    const g = game(6);
    g.act(0).cast(SOLDIER);
    const d = g.state.pending;
    expect(d?.kind).toBe('chooseX');
    if (d?.kind !== 'chooseX') throw new Error('not chooseX');
    expect(d.purpose).toBe('squad');
    expect(d.seat).toBe(0);
    expect(d.min).toBe(0);
    // {1}{W} to cast and {1}{W} each time: 6 lands pay it twice.
    expect(d.max).toBe(2);
    expect(d.cost).toEqual([{ kind: 'mana', symbols: ['1', 'W'] }]);
    g.expect.invariants();
  });

  test('0 times: the spell costs its mana cost and makes no token', () => {
    const g = game(6);
    g.act(0).cast(SOLDIER, { squads: 0 });
    g.act(0).payAuto();
    expect(tapped(g)).toBe(2);
    resolveAll(g);
    expect(soldiers(g)).toHaveLength(1);
    expect(soldiers(g)[0]?.squads).toBeUndefined();
    g.expect.invariants();
  });

  test('N times: the total has the squad cost N times and N token copies enter together', () => {
    const g = game(6);
    g.act(0).cast(SOLDIER, { squads: 2 });
    g.act(0).payAuto();
    expect(tapped(g)).toBe(6);
    expect(g.find({ name: SOLDIER, zone: 'stack' })[0]?.stack?.squads).toBe(2);
    resolveAll(g);
    const all = soldiers(g);
    expect(all).toHaveLength(3);
    expect(all.filter((o) => o.token !== null)).toHaveLength(2);
    // The tokens are copies with the same characteristics (CR 707.2).
    for (const o of all) g.expect.pt(o.id, 2, 2);
    // A token is not cast: none of them made more tokens.
    expect(g.state.stack).toHaveLength(0);
    g.expect.invariants();
  });

  test('is not asked when the cost cannot be paid even once', () => {
    const g = game(3);
    g.act(0).cast(SOLDIER);
    g.expect.pending('payMana', 0);
    g.act(0).payAuto();
    resolveAll(g);
    expect(soldiers(g)).toHaveLength(1);
  });

  test('is not the kicker: the spell on the stack is not kicked', () => {
    const g = game(6);
    g.act(0).cast(SOLDIER, { squads: 1 });
    const spell = g.find({ name: SOLDIER, zone: 'stack' })[0];
    expect(spell?.stack?.kicked).not.toBe(true);
    expect(spell?.stack?.kicks).toBeUndefined();
  });

  test('works the same at a table of four', () => {
    const g = game(6, 4);
    g.act(0).cast(SOLDIER, { squads: 2 });
    g.act(0).payAuto();
    resolveAll(g);
    expect(soldiers(g)).toHaveLength(3);
    expect(checkInvariants(g.state)).toEqual([]);
  });
});

describe('what squad does and does not do', () => {
  test('a countered spell makes no token (the permanent never enters)', () => {
    const g = game(6);
    g.act(0).cast(SOLDIER, { squads: 2 });
    g.act(0).payAuto();
    g.act(0).pass();
    g.act(1).cast(COUNTERSPELL, { targets: [{ name: SOLDIER, zone: 'stack' }] });
    g.act(1).payAuto();
    resolveAll(g);
    expect(soldiers(g)).toHaveLength(0);
  });

  test('a creature that has lost its abilities as it enters does not trigger, however much was paid', () => {
    const g = scenario()
      .seat(0)
      .define(soldier)
      .define(hush)
      .hand(SOLDIER)
      .battlefield('Plains', { count: 6 })
      .battlefield(HUSH)
      .seat(1)
      .build();
    g.act(0).cast(SOLDIER, { squads: 2 });
    g.act(0).payAuto();
    resolveAll(g);
    expect(soldiers(g)).toHaveLength(1);
    g.expect.invariants();
  });

  test('a token copy is not cast and has no squad count, so it makes no more tokens', () => {
    const g = game(4);
    g.act(0).cast(SOLDIER, { squads: 1 });
    g.act(0).payAuto();
    resolveAll(g);
    const token = soldiers(g).find((o) => o.token !== null);
    expect(token?.squads).toBeUndefined();
    expect(soldiers(g)).toHaveLength(2);
  });
});
