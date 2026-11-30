// Blunder suite (issue 624), what the board score did not see: the HeuristicAgent (seat 0) holds permanents
// whose abilities look at the library, fetch a land or eat a doomed creature for a scry. The board score of
// `evaluate.ts` saw none of it, so each of these abilities scored no better than passing and was never used.
//
// Convention of the blunder suite: a case the agent gets right today is a plain `test`; a case it gets
// wrong today is `test.fails` with a one-line comment saying what it does instead. Those are the known
// blunders later phases must fix: when one starts passing, vitest reports it, and it becomes a plain test.
// A case is never weakened to make it pass. Each case is a blunder in its own position, never a general
// rule: a move a strong player could defend there does not belong here. Its comment says in one line why.
import type { Action, CardDefinition } from '@commander-arena/engine';
import { scenario } from '@commander-arena/engine/testing';
import { describe, expect, test } from 'vitest';
import { FETCH_LAND, PAGE_TOME, SCRY_ORB, SEED_SATCHEL, SEER_OUTLET } from './cards';
import { blunderAgent, isActivation, playUntilPass } from './drive';

const BEARS = 'Grizzly Bears';
const V1 = 'SYNTHETIC Vanilla 1/1';
const LIBRARY = { count: 10 } as const;

/** Seat 0 holds priority in seat 1's end step with `mine` on the battlefield and `top` as its library. */
function endStep(mine: string[], defs: CardDefinition[], top = 'Island') {
  let b = scenario();
  for (const d of defs) b = b.define(d);
  const g = b
    .seat(0)
    .battlefield(...mine)
    .library(top, LIBRARY)
    .seat(1)
    .library('Island', LIBRARY)
    .at('end', { active: 1 })
    .build();
  g.act(1).pass();
  return g;
}

const activated = (actions: readonly Action[]) =>
  actions.flatMap((a) => (a.kind === 'activate' ? [a] : []));

describe('spare mana at the end of the opposing turn goes to an ability the board does not show', () => {
  test('a page tome with two spare lands draws, not scries', async () => {
    // Wrong to pass or scry here: the hand is empty, the lands untap next, and a card beats a look at one.
    const g = endStep([PAGE_TOME.name, 'Island', 'Island'], [PAGE_TOME]);
    const { actions } = await playUntilPass(g, 0);
    expect(activated(actions).map((a) => a.abilityIndex)).toEqual([1]);
  });

  test('one spare land and "{1}: Scry 1": it scries', async () => {
    // Wrong to pass here: the hand is empty, the land untaps next, and the scry costs nothing else.
    const g = endStep([SCRY_ORB.name, 'Island'], [SCRY_ORB]);
    expect(activated((await playUntilPass(g, 0)).actions)).toHaveLength(1);
  });

  test('an untapped fetch land is cracked at the end of the opposing turn', async () => {
    // Wrong to pass here: the land it fetches untaps next turn, and the fetch land itself makes no mana.
    const g = endStep([FETCH_LAND.name, 'Island'], [FETCH_LAND], 'Forest');
    expect(activated((await playUntilPass(g, 0)).actions)).toHaveLength(1);
  });

  test('a satchel that reveals a land with two spare lands is used', async () => {
    // Wrong to pass here: every branch gives something, and the two lands untap next turn.
    const g = endStep([SEED_SATCHEL.name, 'Island', 'Island'], [SEED_SATCHEL], 'Forest');
    expect(activated((await playUntilPass(g, 0)).actions)).toHaveLength(1);
  });

  test('a satchel that reveals a creature with two spare lands is used', async () => {
    // Wrong to pass here: the creature card makes a 1/1 token, and the two lands untap next turn.
    const g = endStep([SEED_SATCHEL.name, 'Island', 'Island'], [SEED_SATCHEL], BEARS);
    expect(activated((await playUntilPass(g, 0)).actions)).toHaveLength(1);
  });
});

describe('a doomed creature is given to an outlet that only scries', () => {
  test('in response to Murder on Grizzly Bears, the scry outlet eats the Bears', async () => {
    // Wrong to pass here: the Bears die anyway, and the outlet turns their death into a free scry.
    const g = scenario()
      .define(SEER_OUTLET)
      .seat(0)
      .battlefield(SEER_OUTLET.name, BEARS, V1)
      .library('Island', LIBRARY)
      .seat(1)
      .hand('Murder')
      .battlefield('Swamp', { count: 3 })
      .library('Island', LIBRARY)
      .at('precombatMain', { active: 1 })
      .build();
    const bears = g.id(BEARS);
    g.act(1).cast('Murder').targets([bears]).pay();
    g.act(1).pass();
    const { actions } = await playUntilPass(g, 0, blunderAgent(), 4);
    expect(actions[0]).toMatchObject({ kind: 'activate', object: g.id(SEER_OUTLET.name) });
    expect(actions.flatMap((a) => (a.kind === 'choosePermanents' ? a.objects : []))).toEqual([
      bears,
    ]);
  });

  test('with no creature doomed, the scry outlet eats nothing', async () => {
    // Wrong here: a scry is not worth a 2/2 that nothing threatens.
    const g = scenario()
      .define(SEER_OUTLET)
      .seat(0)
      .battlefield(SEER_OUTLET.name, BEARS, V1)
      .library('Island', LIBRARY)
      .seat(1)
      .library('Island', LIBRARY)
      .at('end', { active: 1 })
      .build();
    g.act(1).pass();
    expect((await playUntilPass(g, 0)).actions.filter(isActivation)).toEqual([]);
  });
});
