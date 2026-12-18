// Blunder suite (issue 1084), a creature that all combat damage to is prevented ("Prevent all combat damage that would be dealt to this
// creature", CR 615.1, 615.6): no block or attack kills it, deathtouch included, so it blocks a bigger creature for free and stops an attacker
// that would trade with any other creature of its size. The AI read such a creature as an ordinary one and expected it to die in a block (in
// the reported game it did not expect Seraph of the Sword to block). The cards are SYNTHETIC (the engine's Angels fixtures) or real fixtures.
//
// Convention of the blunder suite: a case the agent gets right today is a plain `test`; a case it gets
// wrong today is `test.fails` with a one-line comment saying what it does instead. A case is never weakened to make it pass.
import { type GameView, getView, type ObjectView } from '@commander-arena/engine';
import { scenario } from '@commander-arena/engine/testing';
import { describe, expect, test } from 'vitest';
import { duel, gangWins } from '../../src/heuristic-duel';
import { askHeuristic } from '../heuristic-helpers';
import { blunderAgent, nameOf } from './drive';

const SHIELDED = 'SYNTHETIC Shielded Seraph'; // 3/3 flying, all combat damage to it is prevented
const V3 = 'SYNTHETIC Vanilla 3/3';
const V5 = 'SYNTHETIC Vanilla 5/5';
const RATS = 'Typhoid Rats'; // 1/1 deathtouch
const BEARS = 'Grizzly Bears'; // 2/2
const IDOL = 'SYNTHETIC Stubborn Idol'; // "Damage can't be prevented."

const object = (view: GameView, name: string): ObjectView => {
  const o = view.battlefield.find((x) => x.name === name);
  if (o === undefined) throw new Error(`${name} is not on the battlefield`);
  return o;
};

describe('the duel reads the prevention', () => {
  const view = getView(
    scenario()
      .seat(0)
      .battlefield(V5, RATS, BEARS)
      .library('Plains', { count: 10 })
      .seat(1)
      .battlefield(SHIELDED)
      .library('Plains', { count: 10 })
      .build().state,
    0,
  );
  const seraph = object(view, SHIELDED);

  test('a 5/5 or a deathtouch creature does not kill it in a block', () => {
    expect(duel(object(view, V5), seraph)).toEqual({ attackerDies: false, blockerDies: false });
    expect(duel(object(view, RATS), seraph)).toEqual({ attackerDies: true, blockerDies: false });
  });

  test('it attacks into a 2/2 and survives; two blockers do not win it', () => {
    expect(duel(seraph, object(view, BEARS))).toEqual({ attackerDies: false, blockerDies: true });
    expect(gangWins(seraph, object(view, V5), object(view, RATS))).toBe(false);
  });
});

describe('when it does not apply', () => {
  test('with "damage can\'t be prevented" in play it is an ordinary 3/3 (CR 615.12)', () => {
    const view = getView(
      scenario()
        .seat(0)
        .battlefield(V5, IDOL)
        .library('Plains', { count: 10 })
        .seat(1)
        .battlefield(SHIELDED)
        .library('Plains', { count: 10 })
        .build().state,
      0,
    );
    expect(object(view, SHIELDED).combatDamagePrevented).toBeUndefined();
    expect(duel(object(view, V5), object(view, SHIELDED))).toEqual({
      attackerDies: false,
      blockerDies: true,
    });
  });
});

describe('decisions', () => {
  test('at 20 life, it blocks a 5/5 for free', async () => {
    // Wrong before the fix: the agent took 5 damage, as if the 3/3 died in the block.
    const g = scenario()
      .seat(0)
      .battlefield(SHIELDED)
      .library('Plains', { count: 10 })
      .seat(1)
      .battlefield(V5)
      .library('Plains', { count: 10 })
      .at('precombatMain', { active: 1 })
      .build();
    g.advanceTo('declareAttackers');
    g.act(1).attack([{ name: V5, seat: 1, zone: 'battlefield', nth: 0 }]);
    g.advanceTo('declareBlockers', { block: false });
    const action = await askHeuristic(g, blunderAgent());
    if (action.kind !== 'declareBlockers')
      throw new Error(`declareBlockers expected: ${action.kind}`);
    expect(action.blocks.map((b) => [nameOf(g, b.blocker), nameOf(g, b.attacker)])).toEqual([
      [SHIELDED, V5],
    ]);
  });

  test('a 3/3 does not attack into it: the 3/3 dies and the Seraph does not', async () => {
    // Wrong before the fix: the agent attacked, expecting a trade.
    const g = scenario()
      .seat(0)
      .battlefield(V3)
      .library('Plains', { count: 10 })
      .seat(1)
      .battlefield(SHIELDED)
      .library('Plains', { count: 10 })
      .at('precombatMain', { active: 0 })
      .build();
    g.advanceTo('declareAttackers', { attack: false });
    const action = await askHeuristic(g, blunderAgent());
    if (action.kind !== 'declareAttackers')
      throw new Error(`declareAttackers expected: ${action.kind}`);
    expect(action.attacks).toEqual([]);
  });
});
