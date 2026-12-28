// SYNTHETIC object views: the chip and the block refusal of `ObjectView.unblockableBy` (CR 509.1b, Rikku).
import type { ObjectView } from '@commander-arena/engine';
import { describe, expect, test } from 'vitest';
import { chipsOf } from '../src/ui/board/keywords';
import { blockRefusals } from '../src/ui/decisions/block-reasons';

const creature = (extra: Partial<ObjectView>) =>
  ({
    keywords: [],
    types: ['creature'],
    colors: [],
    controller: 0,
    ...extra,
  }) as unknown as ObjectView;

describe('a creature some players cannot block this turn', () => {
  test('has a chip that says whose creatures cannot block it', () => {
    expect(chipsOf(creature({ unblockableBy: [1] }))).toMatchObject([
      { short: 'Unbl', full: "Can't be blocked by an opponent's creatures this turn" },
    ]);
    expect(chipsOf(creature({ unblockableBy: [1, 2] }))[0]?.full).toBe(
      "Can't be blocked by 2 opponents' creatures this turn",
    );
    expect(chipsOf(creature({}))).toEqual([]);
  });

  test('a barred blocker is told why, and another player is not', () => {
    const attacker = creature({ unblockableBy: [1] });
    expect(blockRefusals(attacker, creature({ controller: 1 }), [])).toEqual([
      "can't be blocked by your creatures this turn",
    ]);
    expect(blockRefusals(attacker, creature({ controller: 2 }), [])).toEqual([]);
  });
});
