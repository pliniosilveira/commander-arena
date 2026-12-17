// Blunder suite (issue 1073), "you may" abilities whose effect falls on a target: the HeuristicAgent (seat 0) has cast a
// creature that "may exile another target creature" as it enters. "Exile", "lose", "discard" and "sacrifice" in such a text are
// what happens to the target, not a price the agent pays, so the target decides the answer: an opponent's is accepted, the
// agent's own is declined.
//
// Convention of the blunder suite: a case the agent gets right today is a plain `test`; a case it gets
// wrong today is `test.fails` with a one-line comment saying what it does instead. A case is never weakened to make it pass.
import type { CardDefinition } from '@commander-arena/engine';
import { type ScenarioGame, scenario } from '@commander-arena/engine/testing';
import { describe, expect, test } from 'vitest';
import { DRAINER, JAILER } from './cards';
import { blunderAgent, playUntilPass } from './drive';

const ANGEL = 'Serra Angel'; // 4/4 flying vigilance
const BEARS = 'Grizzly Bears'; // 2/2
const LIBRARY = { count: 10 } as const;

/** Seat 0 casts `card`; its enters trigger is put on the stack, and the agent answers until the stack is empty. */
async function enters(
  card: CardDefinition,
  mine: string[],
  theirs: string[],
): Promise<ScenarioGame> {
  const g = scenario()
    .define(card)
    .seat(0)
    .hand(card.name)
    .battlefield('Plains', 'Plains', ...mine)
    .landsPlayed(1)
    .library('Island', LIBRARY)
    .seat(1)
    .battlefield(...theirs)
    .library('Island', LIBRARY)
    .at('precombatMain', { active: 0 })
    .build();
  g.act(0).cast(card.name, { pay: true });
  g.pass();
  g.pass();
  await playUntilPass(g, 0, blunderAgent());
  return g;
}

describe('"you may exile another target creature" as the creature enters', () => {
  test("the opponent's best creature is exiled", async () => {
    // It once targeted the Angel and then declined (issue 1073): the exile costs nothing and removes the opponent's only threat.
    const g = await enters(JAILER, [BEARS], [ANGEL]);
    expect(g.find({ name: ANGEL, zone: 'exile' })).toHaveLength(1);
    expect(g.find({ name: BEARS, zone: 'battlefield' })).toHaveLength(1);
  });

  test('with only its own creature to target, it keeps the creature', async () => {
    // The trigger must target (CR 603.3d), but the "may" is answered as it resolves: exiling its own Bears gains nothing.
    const g = await enters(JAILER, [BEARS], []);
    expect(g.find({ name: BEARS, zone: 'battlefield' })).toHaveLength(1);
  });
});

describe('"you may have target player lose 3 life"', () => {
  test('the opponent loses the life', async () => {
    // It once targeted the opponent and then declined: the life is the opponent's, and the creature would grow.
    const g = await enters(DRAINER, [], [BEARS]);
    g.expect.life(1, 37);
    g.expect.life(0, 40);
  });
});
