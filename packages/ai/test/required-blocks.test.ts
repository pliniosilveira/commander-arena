// CR 509.1c (D-206): "must be blocked if able". Every agent's declaration goes through `withinBlockBudget`, which first adds the blocks the requirement
// asks for. The decision is built by hand: it is the shape the engine sends (`mustBeBlocked` on the attacker).
import type { DeclareBlockersDecision, ObjectId } from '@commander-arena/engine';
import { describe, expect, test } from 'vitest';
import { withinBlockBudget, withRequiredBlocks } from '../src/legal';

const id = (n: number) => `o${n}` as ObjectId;

function decision(
  attackers: readonly { id: number; must?: true; lure?: true; min?: number; max?: number }[],
  candidates: readonly {
    blocker: number;
    canBlock: readonly number[];
    must?: true;
    mustBlockAttackers?: readonly number[];
  }[],
  room?: number,
): DeclareBlockersDecision {
  return {
    kind: 'declareBlockers',
    seat: 1,
    attackers: attackers.map((a) => ({
      attacker: id(a.id),
      target: { kind: 'player', seat: 1 },
      minBlockers: a.min ?? 1,
      ...(a.must === true ? { mustBeBlocked: true as const } : {}),
      ...(a.lure === true ? { mustBeBlockedByAll: true as const } : {}),
      ...(a.max === undefined ? {} : { maxBlockers: a.max }),
    })),
    candidates: candidates.map((c) => ({
      blocker: id(c.blocker),
      canBlock: c.canBlock.map(id),
      ...(c.must === true ? { mustBlock: true as const } : {}),
      ...(c.mustBlockAttackers === undefined
        ? {}
        : { mustBlockAttackers: c.mustBlockAttackers.map(id) }),
    })),
    ...(room === undefined ? {} : { maxBlockers: room }),
  } as unknown as DeclareBlockersDecision;
}

describe('withinBlockBudget adds the blocks a requirement asks for (CR 509.1c)', () => {
  test('an attacker that must be blocked gets a blocker when the agent chose none', () => {
    const d = decision([{ id: 1, must: true }], [{ blocker: 2, canBlock: [1] }]);
    expect(withinBlockBudget(d, [])).toEqual([{ blocker: id(2), attacker: id(1) }]);
  });

  test('a blocker that blocks something else already is left where it is', () => {
    const d = decision(
      [{ id: 1, must: true }, { id: 3 }],
      [
        { blocker: 2, canBlock: [1, 3] },
        { blocker: 4, canBlock: [1] },
      ],
    );
    const blocks = withinBlockBudget(d, [{ blocker: id(2), attacker: id(3) }]);
    expect(blocks).toContainEqual({ blocker: id(4), attacker: id(1) });
    expect(blocks).toContainEqual({ blocker: id(2), attacker: id(3) });
  });

  test('the only creature able to block it leaves the attacker the agent chose', () => {
    const d = decision([{ id: 1, must: true }, { id: 3 }], [{ blocker: 2, canBlock: [1, 3] }]);
    expect(withinBlockBudget(d, [{ blocker: id(2), attacker: id(3) }])).toEqual([
      { blocker: id(2), attacker: id(1) },
    ]);
  });

  test('only as many chosen blocks give way as the requirement needs', () => {
    const d = decision(
      [{ id: 1, must: true }, { id: 3 }],
      [
        { blocker: 2, canBlock: [1, 3] },
        { blocker: 4, canBlock: [1, 3] },
      ],
    );
    const blocks = withinBlockBudget(d, [
      { blocker: id(2), attacker: id(3) },
      { blocker: id(4), attacker: id(3) },
    ]);
    expect(blocks).toHaveLength(2);
    expect(blocks.filter((b) => b.attacker === id(1))).toHaveLength(1);
  });

  test('menace needs two blockers: both are added, or none when there are not two', () => {
    const two = decision(
      [{ id: 1, must: true, min: 2 }],
      [
        { blocker: 2, canBlock: [1] },
        { blocker: 3, canBlock: [1] },
      ],
    );
    expect(withinBlockBudget(two, [])).toHaveLength(2);
    const one = decision([{ id: 1, must: true, min: 2 }], [{ blocker: 2, canBlock: [1] }]);
    expect(withinBlockBudget(one, [])).toEqual([]);
  });

  test('adds a supporting blocker so a must-block creature can legally block menace', () => {
    const d = decision(
      [{ id: 1, min: 2 }],
      [
        { blocker: 2, canBlock: [1], must: true },
        { blocker: 3, canBlock: [1] },
      ],
    );
    expect(withinBlockBudget(d, [])).toEqual([
      { blocker: id(2), attacker: id(1) },
      { blocker: id(3), attacker: id(1) },
    ]);
  });

  test('does not count illegal partial menace blocks as satisfying a must-block requirement', () => {
    const d = decision(
      [{ id: 1, min: 2 }],
      [
        { blocker: 2, canBlock: [1], must: true },
        { blocker: 3, canBlock: [] },
      ],
    );
    expect(withinBlockBudget(d, [])).toEqual([]);
  });

  test('does not exceed an attacker maximum when two creatures must block', () => {
    const d = decision(
      [{ id: 1, max: 1 }],
      [
        { blocker: 2, canBlock: [1], must: true },
        { blocker: 3, canBlock: [1], must: true },
      ],
    );
    expect(withinBlockBudget(d, [])).toEqual([{ blocker: id(2), attacker: id(1) }]);
  });

  test('finds a full declaration without enumerating irrelevant attacker assignments', () => {
    const attackers = Array.from({ length: 9 }, (_, i) => i + 1);
    const blockers = Array.from({ length: 10 }, (_, i) => ({
      blocker: i + 20,
      canBlock: attackers,
      must: true as const,
    }));
    const d = decision(
      attackers.map((id) => ({ id, max: 1 })),
      blockers,
    );
    expect(withRequiredBlocks(d, [])).toHaveLength(9);
  });

  test('an attacker with no requirement is not blocked by the helper', () => {
    const d = decision([{ id: 1 }], [{ blocker: 2, canBlock: [1] }]);
    expect(withinBlockBudget(d, [])).toEqual([]);
  });

  test('a creature that must block is assigned a legal attacker', () => {
    const d = decision([{ id: 1 }], [{ blocker: 2, canBlock: [1], must: true }]);
    expect(withinBlockBudget(d, [])).toEqual([{ blocker: id(2), attacker: id(1) }]);
  });

  test('competing requirements are both met when separate blockers can satisfy them', () => {
    const d = decision(
      [{ id: 1, must: true }, { id: 3 }],
      [
        { blocker: 2, canBlock: [3], must: true },
        { blocker: 4, canBlock: [1] },
      ],
    );
    expect(withinBlockBudget(d, [])).toEqual([
      { blocker: id(2), attacker: id(3) },
      { blocker: id(4), attacker: id(1) },
    ]);
  });
});

describe('a lure: all creatures able to block it do so (CR 509.1c)', () => {
  test('every creature that can block it is added, the others are left alone', () => {
    const d = decision(
      [{ id: 1, lure: true }, { id: 5 }],
      [
        { blocker: 2, canBlock: [1] },
        { blocker: 3, canBlock: [1, 5] },
        { blocker: 4, canBlock: [5] },
      ],
    );
    expect(withinBlockBudget(d, [])).toEqual(
      expect.arrayContaining([
        { blocker: id(2), attacker: id(1) },
        { blocker: id(3), attacker: id(1) },
      ]),
    );
    expect(withinBlockBudget(d, [])).toHaveLength(2);
  });

  test('a block the agent chose elsewhere for a creature able to block the lure gives way', () => {
    const d = decision(
      [{ id: 1, lure: true }, { id: 5 }],
      [
        { blocker: 2, canBlock: [1] },
        { blocker: 3, canBlock: [1, 5] },
      ],
    );
    const blocks = withinBlockBudget(d, [{ blocker: id(3), attacker: id(5) }]);
    expect(blocks).toHaveLength(2);
    expect(blocks.every((b) => b.attacker === id(1))).toBe(true);
  });

  test('a lure that nothing can legally block (menace, one creature) leaves the agent free', () => {
    const d = decision(
      [{ id: 1, lure: true, min: 2 }, { id: 5 }],
      [{ blocker: 2, canBlock: [1, 5] }],
    );
    expect(withinBlockBudget(d, [{ blocker: id(2), attacker: id(5) }])).toEqual([
      { blocker: id(2), attacker: id(5) },
    ]);
  });
});

describe('the requirements as far as the limits and costs let them be (CR 509.1c)', () => {
  test('"No more than one creature can block each combat": one of the two creatures that must block blocks', () => {
    const d = {
      ...decision(
        [{ id: 1 }],
        [
          { blocker: 2, canBlock: [1], must: true },
          { blocker: 3, canBlock: [1], must: true },
        ],
      ),
      maxBlockers: 1,
    };
    expect(withinBlockBudget(d, [])).toHaveLength(1);
  });

  test('while blocking costs mana no requirement adds a block: no player is required to pay a cost to block', () => {
    const d = {
      ...decision([{ id: 1 }], [{ blocker: 2, canBlock: [1], must: true }]),
      blockCost: { cost: ['1'], affordable: 1, source: id(9) },
    };
    expect(withRequiredBlocks(d, [])).toEqual([]);
    expect(withinBlockBudget(d, [])).toEqual([]);
  });

  test('a tax on one creature only (CR 509.1c, 509.1d): the creature that blocks for free still must, and is never trimmed', () => {
    const d = {
      ...decision(
        [{ id: 1 }, { id: 4 }],
        [
          { blocker: 2, canBlock: [1, 4] },
          { blocker: 3, canBlock: [1, 4], must: true },
        ],
      ),
      blockCost: { cost: ['3'], affordable: 0, source: id(9), blockers: [id(2)] },
    };
    expect(withRequiredBlocks(d, [])).toEqual([{ blocker: id(3), attacker: id(1) }]);
    expect(
      withinBlockBudget(d, [
        { blocker: id(2), attacker: id(1) },
        { blocker: id(3), attacker: id(4) },
      ]),
    ).toEqual([{ blocker: id(3), attacker: id(4) }]);
    const paid = { ...d, blockCost: { ...d.blockCost, affordable: 1 } };
    expect(
      withinBlockBudget(paid, [
        { blocker: id(2), attacker: id(1) },
        { blocker: id(3), attacker: id(4) },
      ]),
    ).toEqual([
      { blocker: id(2), attacker: id(1) },
      { blocker: id(3), attacker: id(4) },
    ]);
  });
});

describe('"block it this turn if able" and a limit on blockers (CR 509.1b, 509.1c)', () => {
  test('the bound creature is moved to the attacker it must block', () => {
    const d = decision(
      [{ id: 1 }, { id: 3 }],
      [{ blocker: 2, canBlock: [1, 3], mustBlockAttackers: [1] }],
    );
    expect(withinBlockBudget(d, [{ blocker: id(2), attacker: id(3) }])).toEqual([
      { blocker: id(2), attacker: id(1) },
    ]);
  });

  test('with room for one blocker the required one blocks, not the one the agent chose', () => {
    const d = decision(
      [{ id: 1 }, { id: 3 }],
      [
        { blocker: 2, canBlock: [1], mustBlockAttackers: [1] },
        { blocker: 4, canBlock: [3] },
      ],
      1,
    );
    expect(withinBlockBudget(d, [{ blocker: id(4), attacker: id(3) }])).toEqual([
      { blocker: id(2), attacker: id(1) },
    ]);
  });
});
