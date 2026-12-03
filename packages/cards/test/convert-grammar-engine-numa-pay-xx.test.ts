// Numa, Joraga Chieftain (Elven Empire deck): the REAL Oracle text goes through the grammar with no override and is played through applyAction.
// "At the beginning of combat on your turn, you may pay {X}{X}. When you do, distribute X +1/+1 counters among any number of target Elves."
// Pins: CR 107.3f ({X}{X}: twice X mana), CR 603.12 (the reflexive ability: its targets and its division are chosen as it goes on the stack, CR 603.3d, 601.2d: each target gets
// at least 1), CR 608.2b (a target that became illegal gets nothing; the original division stays), CR 101.4 (three seats: an Elf of any player may be targeted).
import { type CardDefinition, type ChosenTarget, validateCard } from '@commander-arena/engine';
import { type ScenarioGame, scenario } from '@commander-arena/engine/testing';
import { describe, expect, test } from 'vitest';
import { real } from './agatha-helpers';

const NUMA = real('Numa, Joraga Chieftain');
const ELVES = 'Llanowar Elves'; // 1/1 Elf Druid
const BEARS = 'Grizzly Bears'; // not an Elf
const LIBRARY = Array.from({ length: 8 }, () => 'Plains');

const start = (lands: number, seats: 3 | 4 = 3) => {
  let b = scenario({ seats })
    .define(NUMA as CardDefinition)
    .seat(0)
    .library(...LIBRARY)
    .battlefield(NUMA.name, ELVES, BEARS, ...Array.from({ length: lands }, () => 'Forest'))
    .seat(1)
    .library(...LIBRARY)
    .battlefield(ELVES, 'Mountain')
    .hand('Lightning Bolt')
    .seat(2)
    .library(...LIBRARY);
  if (seats === 4) b = b.seat(3).library(...LIBRARY);
  return b.at('precombatMain', { active: 0 }).build();
};

const divide = (g: ScenarioGame, picks: readonly (readonly [object, number])[]) =>
  g.act(0).try.action({
    kind: 'chooseTargets',
    targets: picks.map(
      ([who, share]): ChosenTarget => ({
        kind: 'object',
        id: g.id(who as never),
        specId: 't1',
        share,
      }),
    ),
  });

const MINE = { name: ELVES, seat: 0 } as const;
const THEIRS = { name: ELVES, seat: 1 } as const;

describe('Numa, Joraga Chieftain', () => {
  test('the real card is valid; {X}{X} is a payment of {2} made X times and the reflexive ability divides the number paid', () => {
    expect(validateCard(NUMA)).toEqual([]);
    expect(NUMA.faces[0]?.abilities[0]).toMatchObject({
      kind: 'triggered',
      effect: {
        kind: 'payAnyAmount',
        cost: ['2'],
        reflexive: {
          targets: [{ id: 't1', divide: { total: { kind: 'triggerDamage' } } }],
          effect: { kind: 'distributeCounters', counter: '+1/+1' },
        },
      },
    });
  });

  test.each([3, 4] as const)(
    '%i seats: pay {X}{X} with X = 2 (four mana), then divide two counters among two Elves, one of them an opponent’s',
    (seats) => {
      const g = start(5, seats);
      g.advanceTo('beginningOfCombat');
      g.passAll();
      g.expect.pending('chooseX', 0);
      // Five lands and a mana Elf: six mana, at most three payments of {2}.
      expect(g.state.pending).toMatchObject({ kind: 'chooseX', purpose: 'payAnyAmount', max: 3 });
      g.act(0).chooseX(2);
      g.act(0).payAuto();
      g.expect.pending('targets', 0);
      expect(
        divide(g, [
          [MINE, 1],
          [THEIRS, 1],
        ]).ok,
      ).toBe(true);
      g.passAll();
      g.expect.pt(MINE, 2, 2);
      g.expect.pt(THEIRS, 2, 2);
      g.expect.pt({ name: BEARS, seat: 0 }, 2, 2);
      g.expect.invariants();
    },
  );

  test('the shares add up to X and each target gets at least 1 (CR 601.2d); a Bear is no Elf', () => {
    const g = start(4);
    g.advanceTo('beginningOfCombat');
    g.passAll();
    g.act(0).chooseX(2);
    g.act(0).payAuto();
    expect(divide(g, [[MINE, 1]]).ok).toBe(false);
    expect(
      divide(g, [
        [MINE, 2],
        [THEIRS, 0],
      ]).ok,
    ).toBe(false);
    expect(divide(g, [[{ name: BEARS, seat: 0 }, 2]]).ok).toBe(false);
    expect(divide(g, [[MINE, 2]]).ok).toBe(true);
    g.passAll();
    g.expect.pt(MINE, 3, 3);
  });

  test('paying nothing, or declining with X = 0, creates no reflexive ability', () => {
    const g = start(4);
    g.advanceTo('beginningOfCombat');
    g.passAll();
    g.act(0).chooseX(0);
    g.passAll();
    g.expect.pt(MINE, 1, 1);
    g.expect.pending('declareAttackers', 0);
  });

  test('a target that became illegal gets nothing; its share is not given to the other Elf (CR 608.2b, the ruling)', () => {
    const g = start(4);
    g.advanceTo('beginningOfCombat');
    g.passAll();
    g.act(0).chooseX(2);
    g.act(0).payAuto();
    expect(
      divide(g, [
        [MINE, 1],
        [THEIRS, 1],
      ]).ok,
    ).toBe(true);
    g.act(0).pass();
    g.act(1).cast('Lightning Bolt', { targets: [THEIRS], pay: true });
    g.passAll();
    g.expect.zone(ELVES, 'graveyard', { seat: 1 });
    g.expect.pt(MINE, 2, 2);
    g.expect.invariants();
  });
});
