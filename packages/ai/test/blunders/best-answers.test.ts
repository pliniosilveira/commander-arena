// Blunder suite, the opponents' best answers (issue 1152): a strong player plans against the answer an opponent
// is likely to have, not against the average of its hands. Each position gives an opponent a deck made almost
// only of one answer (SPEC A31: the decklists are known) and the mana to cast it, so the answer is close to
// certain, and the agent (seat 0) has a line that the answer punishes and one it does not:
// - a counterspell: one big spell is countered and the turn is lost; two smaller ones leave one on the board;
// - a counterspell again: the smaller spell first draws the counter out, and the big one then resolves;
// - a pump trick: the agent's commander attacking alone into an untapped blocker dies to block-and-pump for no
//   damage (a plain creature may take that risk: the trade is even); the same commander blocking an attacker
//   that the trick turns into its killer;
// - a board wipe the opponent can cast on its turn: more creatures cast now die with the rest (unless the
//   wipe would cost the opponent more than the agent: then it is not cast);
// - a commander the opponent casts next turn: the only removal spent on a 1/1 leaves nothing for it.
// The last case is the other side, at a table of four: the agent is at 20 life and a defender at 4 has no
// blocker, so the lethal attack is right however the two other opponents could answer.
//
// Each case has its control: the same position without the answer in the opponent's deck, where the agent
// takes the other line, so a case passes because the agent reads the answer, not because it never takes the line.
//
// The suite's convention (see profile.test.ts): a case the agent gets wrong today is `test.fails` with a
// one-line comment saying what it does instead; it becomes a plain `test` with the change that fixes it.
import type { Action, CardDefinition } from '@commander-arena/engine';
import { type ScenarioGame, scenario } from '@commander-arena/engine/testing';
import { describe, expect, test } from 'vitest';
import { askHeuristic, creature } from '../heuristic-helpers';
import { blunderAgent, nameOf, playUntilPass } from './drive';

const V2 = 'SYNTHETIC Vanilla 2/2';
const V3 = 'SYNTHETIC Vanilla 3/3';
const GROWTH = 'SYNTHETIC Growth Spurt';
const WRATH = 'SYNTHETIC Wrath';

/** An 8/8 for {7}: a SYNTHETIC test card. */
const TITAN: CardDefinition = creature('SYNTHETIC Titan 8/8', 8, 8, [], { cost: ['7'] });
/** A 4/4 for {4}: a SYNTHETIC test card. */
const FOUR: CardDefinition = creature('SYNTHETIC Brute 4/4', 4, 4, [], { cost: ['4'] });
/** A 6/6 flier for {4}{B}{B}, the opponent's commander: a SYNTHETIC test card. */
const DRAGON: CardDefinition = creature('SYNTHETIC Night Dragon 6/6', 6, 6, ['flying'], {
  cost: ['4', 'B', 'B'],
  commander: true,
});

/** The agent's commander, a 3/3 for {2}{G}: a SYNTHETIC test card. */
const CAPTAIN: CardDefinition = creature('SYNTHETIC Captain 3/3', 3, 3, [], {
  cost: ['2', 'G'],
  commander: true,
});

/** The opponent (seat 1) of the counterspell cases: two open Islands, and a deck of Counterspells. */
const counterDeck = (b: ReturnType<typeof scenario>) =>
  b
    .hand('Counterspell', 'Counterspell', 'Island')
    .battlefield('Island', 'Island')
    .library('Counterspell', { count: 10 })
    .library('Island', { count: 10 });

/** Seat 0 in its first main phase with `hand` and `lands`, the opponent set up by `opp`. */
function mainPhase(
  hand: readonly string[],
  lands: readonly string[],
  opp: (b: ReturnType<typeof scenario>) => ReturnType<typeof scenario>,
  mine: readonly string[] = [],
  commander?: string,
): ScenarioGame {
  let b = scenario().define(TITAN).define(FOUR).define(DRAGON).define(CAPTAIN).seat(0);
  if (hand.length > 0) b = b.hand(...hand);
  if (commander !== undefined) b = b.battlefield(commander, { commander: true, casts: 1 });
  b = b
    .battlefield(...lands, ...mine)
    .landsPlayed(1)
    .library('Forest', { count: 10 })
    .seat(1);
  return opp(b).at('precombatMain', { active: 0 }).build();
}

const forests = (n: number): string[] => Array.from({ length: n }, () => 'Forest');

/** An opponent of the controls: the same open lands, and a deck of lands only. */
const quiet = (b: ReturnType<typeof scenario>) =>
  b.battlefield('Island', 'Island').hand('Island').library('Island', { count: 20 });

describe('a counterspell is likely', () => {
  test('with seven lands, two smaller creatures, not one big one, go into two open Islands', async () => {
    // Wrong to tap out for the 8/8 here: one Counterspell takes the whole turn, while of a 4/4 and a 3/3 one stays.
    const g = mainPhase([TITAN.name, FOUR.name, V3], forests(7), counterDeck);
    const { cast } = await playUntilPass(g, 0);
    expect(cast).not.toContain(TITAN.name);
    expect(cast.length).toBeGreaterThan(0);
  });

  test('with nine lands, the 2/2 is cast first to draw the counter, then the 8/8', async () => {
    // Wrong to lead with the 8/8 here: the 2/2 first costs nothing, and a counter spent on it lets the 8/8 resolve.
    const g = mainPhase([TITAN.name, V2], forests(9), counterDeck);
    const { cast } = await playUntilPass(g, 0);
    expect(cast).toEqual([V2, TITAN.name]);
  });

  test('control: with no counterspell in the deck, the 8/8 is cast, and first', async () => {
    expect(
      (await playUntilPass(mainPhase([TITAN.name, FOUR.name, V3], forests(7), quiet), 0)).cast,
    ).toEqual([TITAN.name]);
    expect((await playUntilPass(mainPhase([TITAN.name, V2], forests(9), quiet), 0)).cast).toEqual([
      TITAN.name,
      V2,
    ]);
  });
});

/** The attackers seat 0 declares, by name, with its board `mine` (and its `commander`) against `opp`. */
async function attackers(
  mine: readonly string[],
  opp: (b: ReturnType<typeof scenario>) => ReturnType<typeof scenario>,
  commander?: string,
): Promise<string[]> {
  const g = mainPhase([], forests(3), opp, mine, commander);
  g.advanceTo('declareAttackers', { attack: false });
  const action: Action = await askHeuristic(g, blunderAgent());
  if (action.kind !== 'declareAttackers')
    throw new Error(`declareAttackers expected: ${action.kind}`);
  return action.attacks.map((a) => nameOf(g, a.attacker));
}

describe('a pump trick is likely', () => {
  /** The opponent of the trick cases: an untapped 2/2, an open Forest, and a deck of +3/+3 tricks (or none). */
  const tricks =
    (deck: boolean) =>
    (b: ReturnType<typeof scenario>): ReturnType<typeof scenario> =>
      deck
        ? b
            .hand(GROWTH, GROWTH, 'Forest')
            .battlefield('Grizzly Bears', 'Forest')
            .library(GROWTH, { count: 10 })
            .library('Forest', { count: 10 })
        : b
            .hand('Forest', 'Forest')
            .battlefield('Grizzly Bears', 'Forest')
            .library('Forest', { count: 20 });

  test('a plain 3/3 attacks anyway: losing it to the trick is an even trade', async () => {
    // Not a blunder to attack: the trick is spent on a creature worth a card, and with no trick the 3 damage is free.
    expect(await attackers([V3], tricks(true))).toEqual([V3]);
  });

  test('the agent commander, a 3/3 cast once, stays home', async () => {
    // Wrong to attack here: the 2/2 blocks and the trick kills the commander, which then costs {2} more than its body to bring back.
    expect(await attackers([], tricks(true), CAPTAIN.name)).toEqual([]);
  });

  test('control: with no trick in the deck, the commander attacks into the 2/2', async () => {
    expect(await attackers([], tricks(false), CAPTAIN.name)).toEqual([CAPTAIN.name]);
  });
});

describe('a board wipe comes on the opponent turn', () => {
  test('with three creatures out, the two in hand are kept against four lands and a deck of wipes', async () => {
    // Wrong to cast them here: the wipe the opponent casts on its turn takes them with the three already out.
    const g = mainPhase(
      [V2, V3],
      forests(5),
      (b) =>
        b
          .hand(WRATH, WRATH, 'Plains')
          .battlefield('Plains', 'Plains', 'Plains', 'Plains')
          .library(WRATH, { count: 10 })
          .library('Plains', { count: 10 }),
      [FOUR.name, FOUR.name, FOUR.name],
    );
    const { cast } = await playUntilPass(g, 0);
    expect(cast).toEqual([]);
  });

  test('the two creatures are cast when the wipe would cost the opponent more than the agent', async () => {
    // Wrong to hold them here: four 5/5s of its own die to its wipe, so it will not cast it, and the two are needed.
    const g = mainPhase(
      [V2, V3],
      forests(5),
      (b) =>
        b
          .hand(WRATH, WRATH, 'Plains')
          .battlefield('Plains', 'Plains', 'Plains', 'Plains')
          .battlefield('SYNTHETIC Vanilla 5/5', { count: 4 })
          .library(WRATH, { count: 10 })
          .library('Plains', { count: 10 }),
      [FOUR.name, FOUR.name, FOUR.name],
    );
    expect([...(await playUntilPass(g, 0)).cast].sort()).toEqual([V2, V3].sort());
  });

  test('control: with no wipe in the deck, the two creatures are cast', async () => {
    const g = mainPhase(
      [V2, V3],
      forests(5),
      (b) =>
        b
          .hand('Plains')
          .battlefield('Plains', 'Plains', 'Plains', 'Plains')
          .library('Plains', { count: 20 }),
      [FOUR.name, FOUR.name, FOUR.name],
    );
    expect([...(await playUntilPass(g, 0)).cast].sort()).toEqual([V2, V3].sort());
  });
});

describe("the opponent's commander comes next turn", () => {
  test('the only removal is kept for the 6/6 commander, not spent on a 1/1', async () => {
    // Wrong to spend Murder on the 1/1 here: the commander comes down next turn and nothing else answers it.
    const g = mainPhase(['Murder'], ['Swamp', 'Swamp', 'Swamp'], (b) =>
      b
        .commander(DRAGON.name)
        .battlefield('SYNTHETIC Vanilla 1/1')
        .battlefield('Swamp', { count: 6 })
        .hand('Swamp')
        .library('Swamp', { count: 10 }),
    );
    const { cast } = await playUntilPass(g, 0);
    expect(cast).not.toContain('Murder');
  });

  test('control: with no commander, Murder goes on the 1/1', async () => {
    const g = mainPhase(['Murder'], ['Swamp', 'Swamp', 'Swamp'], (b) =>
      b
        .battlefield('SYNTHETIC Vanilla 1/1')
        .battlefield('Swamp', { count: 6 })
        .hand('Swamp')
        .library('Swamp', { count: 10 }),
    );
    expect((await playUntilPass(g, 0)).cast).toEqual(['Murder']);
  });
});

describe('a table of four', () => {
  test('three 2/2s kill the defender at 4 life with no blocker, whatever the two others hold', async () => {
    // Wrong to hold back here: the agent at 20 survives any answer of the other two, and a player is out.
    let b = scenario({ seats: 4 }).seat(0).battlefield(V2, V2, V2).library('Forest', { count: 10 });
    b = b.seat(1).battlefield('Island', 'Island').hand('Counterspell', GROWTH);
    b = b.library('Counterspell', { count: 10 });
    b = b.seat(2).life(4).library('Forest', { count: 10 });
    b = b.seat(3).battlefield('Forest', 'Forest').hand(GROWTH, GROWTH);
    b = b.library(GROWTH, { count: 10 });
    const g = b.at('precombatMain', { active: 0 }).build();
    g.advanceTo('declareAttackers', { attack: false });
    const action = await askHeuristic(g, blunderAgent());
    if (action.kind !== 'declareAttackers')
      throw new Error(`declareAttackers expected: ${action.kind}`);
    const atSeat2 = action.attacks.filter((a) => a.target.kind === 'player' && a.target.seat === 2);
    expect(atSeat2).toHaveLength(3);
  });

  test('control: with the defender at 20, the 2/2s do not all go at it', async () => {
    let b = scenario({ seats: 4 }).seat(0).battlefield(V2, V2, V2).library('Forest', { count: 10 });
    b = b.seat(1).battlefield('Island', 'Island').hand('Counterspell', GROWTH);
    b = b.library('Counterspell', { count: 10 });
    b = b.seat(2).library('Forest', { count: 10 });
    b = b.seat(3).battlefield('Forest', 'Forest').hand(GROWTH, GROWTH);
    b = b.library(GROWTH, { count: 10 });
    const g = b.at('precombatMain', { active: 0 }).build();
    g.advanceTo('declareAttackers', { attack: false });
    const action = await askHeuristic(g, blunderAgent());
    if (action.kind !== 'declareAttackers')
      throw new Error(`declareAttackers expected: ${action.kind}`);
    const atSeat2 = action.attacks.filter((a) => a.target.kind === 'player' && a.target.seat === 2);
    expect(atSeat2.length).toBeLessThan(3);
  });
});

/** Seat 0's blocks, as [blocker, attacker] names, when seat 1 attacks with Grizzly Bears into `mine` (and its `commander`). */
async function blocksOf(
  mine: readonly string[],
  trick: boolean,
  commander?: string,
): Promise<[string, string][]> {
  let b = scenario().define(CAPTAIN).seat(0);
  if (commander !== undefined) b = b.battlefield(commander, { commander: true, casts: 1 });
  b = b
    .battlefield(...forests(3), ...mine)
    .library('Forest', { count: 10 })
    .seat(1);
  b = trick
    ? b
        .hand(GROWTH, GROWTH, 'Forest')
        .battlefield('Grizzly Bears', 'Forest')
        .library(GROWTH, { count: 10 })
        .library('Forest', { count: 10 })
    : b
        .hand('Forest', 'Forest')
        .battlefield('Grizzly Bears', 'Forest')
        .library('Forest', { count: 20 });
  const g = b.at('precombatMain', { active: 1 }).build();
  g.advanceTo('declareAttackers');
  g.act(1).attack([{ name: 'Grizzly Bears', seat: 1, zone: 'battlefield', nth: 0 }]);
  g.advanceTo('declareBlockers', { block: false });
  const action: Action = await askHeuristic(g, blunderAgent());
  if (action.kind !== 'declareBlockers')
    throw new Error(`declareBlockers expected: ${action.kind}`);
  return action.blocks.map((x) => [nameOf(g, x.blocker), nameOf(g, x.attacker)]);
}

describe('a pump trick is likely, on the other side of the combat', () => {
  // The attacker's 2/2 comes in with an open Forest and a deck of +3/+3 tricks: a block by a 3/3 kills it, unless
  // the trick makes it a 5/5 that kills the blocker.
  test('a plain 3/3 blocks anyway: losing it to the trick is an even trade', async () => {
    // Not a blunder to block: the trick is spent on a creature worth a card, and with no trick the 2/2 dies.
    expect(await blocksOf([V3], true)).toEqual([[V3, 'Grizzly Bears']]);
  });

  test('the agent commander, a 3/3 cast once, does not block', async () => {
    // Wrong to block here: the trick kills the commander, which then costs {2} more than its body to bring back; 2 damage out of 20 is cheap.
    expect(await blocksOf([], true, CAPTAIN.name)).toEqual([]);
  });

  test('control: with no trick in the deck, the commander blocks the 2/2', async () => {
    expect(await blocksOf([], false, CAPTAIN.name)).toEqual([[CAPTAIN.name, 'Grizzly Bears']]);
  });
});
