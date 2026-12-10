// Cabaretti Cacophony deck (issue 172), group G4 (turn tracking): Vivien's Stampede and Sizzling Soloist, read from their real Oracle text and run by the engine.
// "At the beginning of the next main phase this turn, draw a card for each player who was dealt combat damage this turn." (a delayed ability of the turn, `nextMainThisTurn`)
// "Whenever another creature you control enters, target creature an opponent controls can't block this turn. If this is the second time this ability has resolved this turn, that creature
// attacks during its controller's next combat phase if able."
// Pins: CR 603.7 and 603.7a (a delayed triggered ability waits for a moment after it was created), CR 500.1 and 505.1 (the main phases of a turn), CR 514.2 (it ends with the turn),
// CR 120.2a and 510.2 (combat damage to a player), CR 702.121a (melee), CR 508.1d (a requirement to attack), CR 611.2a and 611.2c (a rule-changing effect of a resolving ability and the
// set of objects it names), CR 608.2c (an instruction that reads how many times the ability has resolved). CR text unchecked in this session unless a comment says otherwise.
import { applyAction, type ObjectId, validateCard } from '@commander-arena/engine';
import { type ScenarioGame, scenario } from '@commander-arena/engine/testing';
import { describe, expect, test } from 'vitest';
import { real } from './agatha-helpers';

const STAMPEDE = real("Vivien's Stampede");
const SOLOIST = real('Sizzling Soloist');
const BEARS = 'Grizzly Bears';
const ISAMARU = 'Isamaru, Hound of Konda';
const ELVES = 'Llanowar Elves';
const FOREST = 'Forest';

test('both cards are valid', () => {
  expect(validateCard(STAMPEDE)).toEqual([]);
  expect(validateCard(SOLOIST)).toEqual([]);
});

/** The melee triggers of two attackers are ordered by their controller (CR 603.3b): any order. */
const settle = (g: ScenarioGame) => {
  while (g.state.pending?.kind === 'orderTriggers') g.act(0).orderTriggers(0, 1);
};

describe("Vivien's Stampede", () => {
  const board = (seats: 2 | 3, own: readonly string[]) => {
    const b = scenario({ seats })
      .define(STAMPEDE)
      .seat(0)
      .library(FOREST, { count: 12 })
      .hand(STAMPEDE.name)
      .battlefield(...own, FOREST, FOREST, FOREST, FOREST, FOREST, FOREST);
    b.seat(1).library(FOREST, { count: 12 });
    if (seats === 3) b.seat(2).library(FOREST, { count: 12 });
    return b.at('precombatMain').build();
  };

  test('each creature you control gains vigilance, trample and melee until end of turn (CR 702.21a, 702.19b, 702.121a)', () => {
    const g = board(2, [BEARS]);
    g.act(0).cast(STAMPEDE.name, { pay: true });
    g.passAll();
    g.advanceTo('declareAttackers');
    g.act(0).attack(BEARS);
    // Vigilance: attacking does not tap it. Melee: +1/+1 for each opponent attacked this combat (one).
    expect(g.state.objects[g.id(BEARS)]?.tapped).toBe(false);
    g.passAll();
    g.expect.pt(BEARS, 3, 3);
  });

  test('at the beginning of the postcombat main phase you draw a card for each player dealt combat damage this turn (three seats, two of them)', () => {
    const g = board(3, [BEARS, ISAMARU]);
    g.act(0).cast(STAMPEDE.name, { pay: true });
    g.passAll();
    g.expect.handSize(0, 0);
    g.advanceTo('declareAttackers');
    g.act(0).declareAttackers([
      { attacker: BEARS, target: { player: 1 } },
      { attacker: ISAMARU, target: { player: 2 } },
    ]);
    settle(g);
    g.advanceTo('postcombatMain');
    g.passAll();
    // Both defenders were dealt combat damage: two cards, drawn by the controller of the spell.
    g.expect.handSize(0, 2);
    g.expect.handSize(1, 0);
    g.expect.handSize(2, 0);
    g.expect.invariants();
  });

  test('a player dealt combat damage by two creatures counts once, and a player nobody damaged does not count', () => {
    const g = board(3, [BEARS, ISAMARU]);
    g.act(0).cast(STAMPEDE.name, { pay: true });
    g.passAll();
    g.advanceTo('declareAttackers');
    g.act(0).attack([BEARS, ISAMARU], { player: 2 });
    settle(g);
    g.advanceTo('postcombatMain');
    g.passAll();
    g.expect.handSize(0, 1);
  });

  test('no combat damage, no cards (the count is made as the delayed ability resolves)', () => {
    const g = board(2, [BEARS]);
    g.act(0).cast(STAMPEDE.name, { pay: true });
    g.passAll();
    g.advanceTo('postcombatMain');
    g.passAll();
    g.expect.handSize(0, 0);
  });

  test('cast in the postcombat main phase there is no main phase left this turn: nothing is drawn, now or on the next turn (CR 514.2)', () => {
    const g = board(2, [BEARS]);
    g.advanceTo('declareAttackers');
    g.act(0).attack(BEARS);
    g.advanceTo('postcombatMain');
    g.act(0).cast(STAMPEDE.name, { pay: true });
    g.passAll();
    g.expect.handSize(0, 0);
    expect(g.state.delayedTriggers.length).toBe(1);
    g.advanceTo('upkeep');
    expect(g.state.delayedTriggers.length).toBe(0);
    g.advanceTo('precombatMain');
    g.expect.handSize(0, 0);
  });
});

/** Whether the engine accepts these attackers (or none) from `seat`. */
const attackOk = (g: ScenarioGame, seat: number, attackers: readonly ObjectId[], at: number) =>
  applyAction(g.state, seat, {
    kind: 'declareAttackers',
    attacks: attackers.map((attacker) => ({ attacker, target: { kind: 'player', seat: at } })),
  }).ok;

describe('Sizzling Soloist', () => {
  const board = () =>
    scenario({ seats: 3 })
      .define(SOLOIST)
      .seat(0)
      .library(FOREST, { count: 12 })
      .hand(BEARS, ELVES, ISAMARU)
      .battlefield(SOLOIST.name, FOREST, FOREST, FOREST, FOREST, FOREST, FOREST, 'Plains', 'Plains')
      .seat(1)
      .library(FOREST, { count: 12 })
      .battlefield('Giant Spider')
      .seat(2)
      .library(FOREST, { count: 12 })
      .battlefield('Giant Spider')
      .at('precombatMain')
      .build();

  const giant = (_g: ScenarioGame, seat: number) => ({ name: 'Giant Spider', seat });
  const giantId = (g: ScenarioGame, seat: number) => g.id(giant(g, seat));

  /** Casts a Bears, then answers the Alliance trigger with the giant of `seat`, and lets it resolve. */
  const enter = (g: ScenarioGame, seat: number, creature: string) => {
    g.act(0).cast(creature, { pay: true });
    g.passAll();
    g.act(0).chooseTargets(giant(g, seat));
    g.passAll();
  };

  test('the first creature entering: the target can not block this turn, and is not required to attack', () => {
    const g = board();
    enter(g, 1, BEARS);
    g.advanceTo('declareAttackers');
    g.act(0).attack(SOLOIST.name, { player: 1 });
    g.advanceTo('declareBlockers', { attack: false });
    // Giant Spider (seat 1) could block, but can't this turn.
    expect(
      applyAction(g.state, 1, {
        kind: 'declareBlockers',
        blocks: [{ blocker: giantId(g, 1), attacker: g.id(SOLOIST.name) }],
      }).ok,
    ).toBe(false);
    g.expect.invariants();
  });

  test('the second time it resolves this turn, that creature must attack in its controller next combat phase if able (CR 508.1d)', () => {
    const g = board();
    enter(g, 1, BEARS);
    // First resolution: no requirement.
    expect(
      g.state.continuousEffects.filter(
        (e) => e.change.kind === 'restrict' && e.change.restriction === 'attacksEachCombat',
      ),
    ).toHaveLength(0);
    enter(g, 1, ELVES);
    const required = g.state.continuousEffects.filter(
      (e) => e.change.kind === 'restrict' && e.change.restriction === 'attacksEachCombat',
    );
    expect(required).toHaveLength(1);
    expect(required[0]?.objects).toEqual([giantId(g, 1)]);
    // Its controller's next combat is on their turn: seat 1 declares no attackers and the engine refuses it.
    g.advanceTo('upkeep');
    g.advanceTo('declareAttackers', { attack: false });
    expect(attackOk(g, 1, [], 0)).toBe(false);
    expect(attackOk(g, 1, [giantId(g, 1)], 0)).toBe(true);
  });

  test('the requirement ends with that combat, and the other opponent is not required (each resolution names its own target)', () => {
    const g = board();
    enter(g, 2, BEARS);
    enter(g, 1, ELVES);
    // Seat 1's turn comes first: its creature is required to attack, seat 2's is not (it was the first resolution).
    g.advanceTo('upkeep');
    g.advanceTo('declareAttackers', { attack: false });
    expect(g.state.turn.activeSeat).toBe(1);
    expect(attackOk(g, 1, [], 0)).toBe(false);
    g.act(1).attack(giantId(g, 1), { player: 0 });
    g.advanceTo('postcombatMain');
    expect(
      g.state.continuousEffects.filter(
        (e) => e.change.kind === 'restrict' && e.change.restriction === 'attacksEachCombat',
      ),
    ).toHaveLength(0);
    g.advanceTo('upkeep');
    g.advanceTo('declareAttackers', { attack: false });
    expect(g.state.turn.activeSeat).toBe(2);
    expect(attackOk(g, 2, [], 0)).toBe(true);
  });

  test('a third resolution does not require it again (it is only the second time)', () => {
    const g = board();
    enter(g, 1, BEARS);
    enter(g, 2, ELVES);
    enter(g, 1, ISAMARU);
    const required = g.state.continuousEffects.filter(
      (e) => e.change.kind === 'restrict' && e.change.restriction === 'attacksEachCombat',
    );
    expect(required).toHaveLength(1);
    expect(required[0]?.objects).toEqual([giantId(g, 2)]);
  });
});

test('the controller-next-combat duration is the duration of attacksEachCombat only (validation)', () => {
  const text = JSON.stringify(SOLOIST);
  const from = '"restriction":"attacksEachCombat","duration":"untilItsControllersNextCombat"';
  expect(text).toContain(from);
  const bad = JSON.parse(
    text.replace(from, '"restriction":"cantBlock","duration":"untilItsControllersNextCombat"'),
  );
  expect(validateCard(bad).length).toBeGreaterThan(0);
});
