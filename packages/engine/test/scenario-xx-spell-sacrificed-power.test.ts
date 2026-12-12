// "As an additional cost to cast this spell, sacrifice a creature. Draw cards equal to the sacrificed creature's power."
// Pins: CR 118.8 (additional costs), CR 601.2b, 601.2h (the cost is paid as the spell is cast), CR 701.21 (sacrifice),
// CR 113.7a and 608.2h (the creature is read as it last existed: counters and effects count), CR 118.3 (a cost can't be
// paid without the resources), CR 701.6a (a countered spell's costs stay paid), CR 121.1 (draw).
// The spell is SYNTHETIC; the creatures and Counterspell are real fixtures.
import { describe, expect, test } from 'vitest';
import { singleFace } from '../src/cards/fixtures/helpers';
import { getLegalActions, validateCard } from '../src/index';
import { type ScenarioGame, scenario } from '../src/testing/index';
import { choosePermanentDecision } from './pending-helpers';

const LEGACY = 'SYNTHETIC Legacy Draw';
const BEARS = 'Grizzly Bears'; // 2/2
const WALL = 'Wall of Stone'; // 0/8
const V55 = 'SYNTHETIC Vanilla 5/5';

const legacy = singleFace({
  name: LEGACY,
  manaCost: ['1', 'G'],
  types: ['sorcery'],
  colors: ['G'],
  colorIdentity: ['G'],
  oracleText:
    "As an additional cost to cast this spell, sacrifice a creature.\nDraw cards equal to the sacrificed creature's power.",
  additionalCosts: [{ kind: 'sacrifice', what: { types: ['creature'] } }],
  spell: {
    effect: {
      kind: 'draw',
      player: { kind: 'you' },
      count: { kind: 'powerOf', of: { kind: 'sacrificedCost' } },
    },
  },
});

const LIB = ['Plains', 'Plains', 'Plains', 'Plains', 'Plains', 'Plains', 'Plains', 'Plains'];

const game = (
  mine: (b: ReturnType<typeof scenario>) => ReturnType<typeof scenario>,
  seats = 2,
): ScenarioGame => {
  let b = mine(
    scenario({ seats })
      .define(legacy)
      .seat(0)
      .hand(LEGACY)
      .battlefield('Forest', 'Forest')
      .library(...LIB),
  );
  for (let s = 1; s < seats; s++) b = b.seat(s).library(...LIB);
  return b.at('precombatMain', { active: 0 }).build();
};

describe('the sacrificed creature’s power read by the spell (CR 118.8, 608.2h)', () => {
  test('the definition validates', () => {
    expect(validateCard(legacy)).toEqual([]);
  });

  test('draws cards equal to the power of the one creature sacrificed', () => {
    const g = game((b) => b.battlefield(V55));
    g.act(0).cast(LEGACY, { pay: true });
    g.expect.zone(V55, 'graveyard', { seat: 0 });
    g.passAll();
    g.expect.handSize(0, 5);
    g.expect.invariants();
  });

  test('the caster chooses among several creatures and the chosen one’s power counts', () => {
    const g = game((b) => b.battlefield(BEARS, V55));
    g.act(0).cast(LEGACY, { pay: true });
    expect(choosePermanentDecision(g)).toMatchObject({ purpose: 'sacrifice', forCost: true });
    g.act(0).choosePermanents(BEARS);
    g.passAll();
    g.expect.handSize(0, 2);
    g.expect.zone(V55, 'battlefield', { seat: 0 });
  });

  test('power modified by counters when it was sacrificed counts (last-known information)', () => {
    const g = game((b) => b.battlefield(BEARS, { counters: { '+1/+1': 2 } }));
    g.act(0).cast(LEGACY, { pay: true });
    g.passAll();
    g.expect.handSize(0, 4);
  });

  test('a creature with 0 power draws nothing', () => {
    const g = game((b) => b.battlefield(WALL));
    g.act(0).cast(LEGACY, { pay: true });
    g.expect.zone(WALL, 'graveyard', { seat: 0 });
    g.passAll();
    g.expect.handSize(0, 0);
  });

  test('a creature with negative power draws nothing', () => {
    const g = game((b) => b.battlefield(WALL, { counters: { '-1/-1': 1 } }));
    g.act(0).cast(LEGACY, { pay: true });
    g.passAll();
    g.expect.handSize(0, 0);
  });

  test('with a creature the spell is offered (CR 601.2b)', () => {
    const g = game((b) => b.battlefield(BEARS));
    expect(getLegalActions(g.state, 0).some((a) => a.kind === 'castSpell')).toBe(true);
  });

  test('without a creature the spell cannot be cast (CR 118.3)', () => {
    const g = game((b) => b);
    expect(getLegalActions(g.state, 0).some((a) => a.kind === 'castSpell')).toBe(false);
    expect(g.act(0).try.cast(LEGACY).ok).toBe(false);
  });

  test('a creature of another player that you control can be sacrificed, and its power counts', () => {
    // Seat 1's 5/5 stolen: built as seat 1's card under seat 0's control.
    const stolen = scenario()
      .define(legacy)
      .seat(0)
      .hand(LEGACY)
      .battlefield('Forest', 'Forest')
      .library(...LIB)
      .seat(1)
      .battlefield(V55, { controller: 0 })
      .library(...LIB)
      .at('precombatMain', { active: 0 })
      .build();
    stolen.act(0).cast(LEGACY, { pay: true });
    // It goes to its owner's graveyard (CR 701.21a, 400.3).
    stolen.expect.zone(V55, 'graveyard', { seat: 1 });
    stolen.passAll();
    stolen.expect.handSize(0, 5);
    stolen.expect.invariants();
  });

  test('the sacrifice is paid even if the spell is countered, and nothing is drawn (CR 701.6a)', () => {
    const g = scenario()
      .define(legacy)
      .seat(0)
      .hand(LEGACY)
      .battlefield('Forest', 'Forest')
      .battlefield(V55)
      .library(...LIB)
      .seat(1)
      .hand('Counterspell')
      .battlefield('Island', 'Island')
      .library(...LIB)
      .at('precombatMain', { active: 0 })
      .build();
    g.act(0).cast(LEGACY, { pay: true });
    g.act(0).pass();
    g.act(1).cast('Counterspell', { targets: [LEGACY], pay: true });
    g.passAll();
    g.expect.zone(V55, 'graveyard', { seat: 0 });
    g.expect.zone(LEGACY, 'graveyard', { seat: 0 });
    g.expect.handSize(0, 0);
  });

  test('three seats: only the caster draws, and the sacrificed creature’s owner is its owner', () => {
    const g = scenario({ seats: 3 })
      .define(legacy)
      .seat(0)
      .hand(LEGACY)
      .battlefield('Forest', 'Forest')
      .library(...LIB)
      .seat(1)
      .library(...LIB)
      .battlefield(V55, { controller: 0 })
      .seat(2)
      .library(...LIB)
      .battlefield(BEARS)
      .at('precombatMain', { active: 0 })
      .build();
    g.act(0).cast(LEGACY, { pay: true });
    g.expect.zone(V55, 'graveyard', { seat: 1 });
    g.expect.zone(BEARS, 'battlefield', { seat: 2 });
    g.passAll();
    g.expect.handSize(0, 5);
    g.expect.handSize(1, 0);
    g.expect.handSize(2, 0);
    g.expect.invariants();
  });
});
