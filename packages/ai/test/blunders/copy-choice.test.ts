// Blunder suite, what a creature enters as a copy of (issue 1299): a creature brought back from the graveyard copied an 8/8 that
// was a 0/0 with eight +1/+1 counters, and died as it entered. A copy has the printed values and no counters (CR 707.2). The
// cards are SYNTHETIC or fixtures of the engine.
//
// Convention of the blunder suite: see `abilities.test.ts`.
import type { CardDefinition } from '@commander-arena/engine';
import { type ScenarioGame, scenario } from '@commander-arena/engine/testing';
import { describe, expect, test } from 'vitest';
import { chooseEntersCopy } from '../../src/casual-dragons';
import { askHeuristic, creature } from '../heuristic-helpers';
import { blunderAgent, nameOf } from './drive';

const OOZE = 'SYNTHETIC Mirror Ooze'; // {3}{U}, 0/0: may enter as a copy of any creature
const WALKER = 'SYNTHETIC Hollow Walker'; // 0/0, on the battlefield only with counters
const V1 = 'SYNTHETIC Vanilla 1/1';
const V3 = 'SYNTHETIC Vanilla 3/3';
const V5 = 'SYNTHETIC Vanilla 5/5';
const LIBRARY = { count: 10 } as const;
const HOLLOW: CardDefinition = creature(WALKER, 0, 0);

type Builder = ReturnType<typeof scenario>;

/** The Ooze is entering for seat 0, with what `theirs` puts on seat 1's side: its question is pending. */
function entering(theirs: (b: Builder) => Builder): ScenarioGame {
  const mine = scenario()
    .define(HOLLOW)
    .seat(0)
    .hand(OOZE)
    .battlefield('Island', { count: 4 })
    .library('Island', LIBRARY)
    .seat(1);
  const g = theirs(mine).library('Island', LIBRARY).at('precombatMain', { active: 0 }).build();
  g.act(0).cast(OOZE, { pay: true });
  g.passAll();
  return g;
}

async function copied(g: ScenarioGame): Promise<string[]> {
  const a = await askHeuristic(g, blunderAgent());
  if (a.kind !== 'choosePermanents') throw new Error(`choosePermanents expected: ${a.kind}`);
  const names = a.objects.map((id) => nameOf(g, id));
  g.choose(a);
  return names;
}

describe('a copy does not have the counters of the creature it copies', () => {
  test('the 3/3 is copied, not the 0/0 with eight +1/+1 counters', async () => {
    const g = entering((b) => b.battlefield(WALKER, { counters: { '+1/+1': 8 } }).battlefield(V3));
    expect(await copied(g)).toEqual([V3]);
    // The Ooze is there, as a 3/3.
    expect(g.view(0).battlefield.filter((o) => o.controller === 0 && o.power === 3)).toHaveLength(
      1,
    );
  });

  test('a 1/1 is better than a copy that dies', async () => {
    const g = entering((b) => b.battlefield(WALKER, { counters: { '+1/+1': 8 } }).battlefield(V1));
    expect(await copied(g)).toEqual([V1]);
  });

  test('a 5/5 shrunk by -1/-1 counters is copied at its full size', async () => {
    const g = entering((b) => b.battlefield(V5, { counters: { '-1/-1': 3 } }).battlefield(V3));
    expect(await copied(g)).toEqual([V5]);
  });

  test('exception: counters do not make a creature worse to copy, the 5/5 with one is still the best', async () => {
    const g = entering((b) => b.battlefield(V5, { counters: { '+1/+1': 1 } }).battlefield(V3));
    expect(await copied(g)).toEqual([V5]);
  });

  test('exception: a card encoded on a creature (cipher) wants the one that is big now, counters and all', () => {
    const g = entering((b) => b.battlefield(WALKER, { counters: { '+1/+1': 8 } }).battlefield(V3));
    const view = g.view(0);
    const d = view.pending;
    if (d?.kind !== 'choosePermanent') throw new Error('the question of the copy is expected');
    const a = chooseEntersCopy(view, { ...d, purpose: 'cipher' });
    expect(a.kind === 'choosePermanents' ? a.objects.map((id) => nameOf(g, id)) : []).toEqual([
      WALKER,
    ]);
  });
});
