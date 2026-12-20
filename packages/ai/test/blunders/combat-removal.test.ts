// Blunder suite, the other side's instant removal in combat (issue 1152, after the tricks of best-answers.test.ts):
// - a 5/5 attacks into two 3/3s and the attacker has open mana and a deck of Murders: the double block that would
//   kill the 5/5 for one 3/3 becomes, after a Murder on one blocker, two lost 3/3s and a live 5/5 (the blowout);
// - the removal the defender likely holds is no reason to keep an attacker home: it could take that creature at the
//   end of the turn as well (a card for a card), so the agent's 5/5 attacks, and its commander attacks an empty board.
//
// Each case has its control: the same position with a deck of lands, where the agent takes the other line (or the
// same one, for the attacks: removal must not change them). The suite's convention (see profile.test.ts): a case the
// agent gets wrong today is `test.fails`.
import type { Action, CardDefinition } from '@commander-arena/engine';
import { scenario } from '@commander-arena/engine/testing';
import { describe, expect, test } from 'vitest';
import { askHeuristic, creature } from '../heuristic-helpers';
import { blunderAgent, nameOf } from './drive';

const V3 = 'SYNTHETIC Vanilla 3/3';
const V5 = 'SYNTHETIC Vanilla 5/5';

/** A 4/4 for {4}: a SYNTHETIC test card. */
const FOUR: CardDefinition = creature('SYNTHETIC Brute 4/4', 4, 4, [], { cost: ['4'] });
const V4 = FOUR.name;

/** The agent's commander, a 3/3 for {2}{G}: a SYNTHETIC test card. */
const CAPTAIN: CardDefinition = creature('SYNTHETIC Captain 3/3', 3, 3, [], {
  cost: ['2', 'G'],
  commander: true,
});

type Builder = ReturnType<typeof scenario>;

/** The other side's hand, open Swamps and deck: Murders, or (the control) lands only. */
const holder = (b: Builder, murders: boolean): Builder =>
  murders
    ? b
        .hand('Murder', 'Murder', 'Swamp')
        .battlefield('Swamp', 'Swamp', 'Swamp')
        .library('Murder', { count: 10 })
        .library('Swamp', { count: 10 })
    : b
        .hand('Swamp', 'Swamp', 'Swamp')
        .battlefield('Swamp', 'Swamp', 'Swamp')
        .library('Swamp', { count: 20 });

/** Seat 0's blocks, as [blocker, attacker] names, when seat 1 attacks with a 5/5 into two 3/3s. */
async function blocksOf(murders: boolean): Promise<[string, string][]> {
  const b = scenario()
    .seat(0)
    .battlefield('Forest', 'Forest', 'Forest', V3, V3)
    .library('Forest', { count: 10 })
    .seat(1)
    .battlefield(V5);
  const g = holder(b, murders).at('precombatMain', { active: 1 }).build();
  g.advanceTo('declareAttackers');
  g.act(1).attack([{ name: V5, seat: 1, zone: 'battlefield', nth: 0 }]);
  g.advanceTo('declareBlockers', { block: false });
  const action: Action = await askHeuristic(g, blunderAgent());
  if (action.kind !== 'declareBlockers')
    throw new Error(`declareBlockers expected: ${action.kind}`);
  return action.blocks.map((x) => [nameOf(g, x.blocker), nameOf(g, x.attacker)]);
}

describe('removal is likely on the attacking side', () => {
  test('two 3/3s do not double-block a 5/5 whose controller can Murder one of them', async () => {
    // Wrong to double-block here: a Murder on one 3/3 lets the 5/5 kill the other and live.
    expect(await blocksOf(true)).not.toEqual([
      [V3, V5],
      [V3, V5],
    ]);
  }, 60_000);

  test('control: with no removal in the deck, the two 3/3s double-block and kill the 5/5', async () => {
    expect(await blocksOf(false)).toEqual([
      [V3, V5],
      [V3, V5],
    ]);
  }, 60_000);
});

/** The attackers seat 0 declares, by name, with `mine` (and its `commander`) against a defender with `theirs`. */
async function attackersOf(
  mine: readonly string[],
  theirs: readonly string[],
  murders: boolean,
  commander?: string,
): Promise<string[]> {
  let b = scenario().define(CAPTAIN).define(FOUR).seat(0);
  if (commander !== undefined) b = b.battlefield(commander, { commander: true, casts: 1 });
  b = b
    .battlefield('Forest', 'Forest', 'Forest', ...mine)
    .landsPlayed(1)
    .library('Forest', { count: 10 })
    .seat(1);
  if (theirs.length > 0) b = b.battlefield(...theirs);
  const g = holder(b, murders).at('precombatMain', { active: 0 }).build();
  g.advanceTo('declareAttackers', { attack: false });
  const action: Action = await askHeuristic(g, blunderAgent());
  if (action.kind !== 'declareAttackers')
    throw new Error(`declareAttackers expected: ${action.kind}`);
  return action.attacks.map((a) => nameOf(g, a.attacker));
}

describe('removal is likely on the defending side', () => {
  test('a 5/5 still attacks past a 4/4 into open Swamps and a deck of Murders', async () => {
    expect(await attackersOf([V5], [V4], true)).toEqual([V5]);
  }, 60_000);

  test('the commander still attacks an empty board into a deck of Murders', async () => {
    expect(await attackersOf([], [], true, CAPTAIN.name)).toEqual([CAPTAIN.name]);
  }, 60_000);

  test('control: with no removal in the deck, the same attacks', async () => {
    expect(await attackersOf([V5], [V4], false)).toEqual([V5]);
    expect(await attackersOf([], [], false, CAPTAIN.name)).toEqual([CAPTAIN.name]);
  }, 60_000);
});
