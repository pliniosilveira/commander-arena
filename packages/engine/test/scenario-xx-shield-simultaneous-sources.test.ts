// A prevention shield and damage from two or more sources at the same time: the shielded player (or the controller of the shielded permanent)
// chooses which damage the shield prevents. Pins: CR 615.7 (Prevention Effects: a shield for a number of damage; with two or more applicable
// sources at the same time the player or controller chooses which damage it prevents; once at 0, the rest is dealt), CR 510.2 (combat damage is
// dealt at the same time), CR 702.15b (Lifelink: only damage that is dealt gains life). The question is asked only when the choice can change
// something: when the shields cannot prevent all of that damage. Brace Three is SYNTHETIC (`src/cards/fixtures/synthetic-damage-order.ts`).
import { describe, expect, test } from 'vitest';
import { getLegalActions } from '../src/index';
import { type ScenarioGame, scenario } from '../src/testing/index';
import { chooseOptionDecision } from './pending-helpers';

const BRACE3 = 'SYNTHETIC Brace Three'; // Prevent the next 3 damage that would be dealt to you this turn.
const ANGEL = 'Serra Angel'; // 4/4 flying, vigilance
const HAWK = "Healer's Hawk"; // 1/1 flying, lifelink
const BEARS = 'Grizzly Bears'; // 2/2

/** Seat 1 casts Brace Three in seat 0's main phase; seat 0 then attacks with `attackers`, unblocked, to the combat damage step. */
function toDamage(attackers: readonly string[]): ScenarioGame {
  const g = scenario()
    .seat(0)
    .battlefield(...attackers)
    .seat(1)
    .battlefield('Plains')
    .hand(BRACE3)
    .at('precombatMain', { active: 0, priority: 1 })
    .build();
  g.act(1).cast(BRACE3, { pay: true });
  g.passAll();
  g.advanceTo('declareAttackers');
  g.act(0).attack([...attackers]);
  g.advanceTo('declareBlockers');
  if (g.state.pending?.kind === 'declareBlockers') g.act(1).noBlocks();
  g.advanceTo('combatDamage');
  return g;
}

/** The option of the question that puts `name`'s damage first. */
function optionFor(g: ScenarioGame, name: string): string {
  const d = chooseOptionDecision(g);
  const choice = d.replacement?.choices.find(
    (c) => 'object' in c && c.object === g.id(name) && c.kind === 'shieldSource',
  );
  if (choice === undefined) throw new Error(`no choice for ${name}`);
  return choice.option;
}

describe('CR 615.7: the shielded player chooses which damage the shield prevents', () => {
  test('two attackers whose 5 damage exceeds the 3 shield: the defending player is asked before any damage is dealt', () => {
    const g = toDamage([ANGEL, HAWK]);
    const d = chooseOptionDecision(g);
    expect(d.purpose).toBe('replacement');
    expect(d.seat).toBe(1);
    expect(d.options).toHaveLength(2);
    expect(d.replacement?.resume).toMatchObject({ step: 'regular', answers: [] });
    expect(getLegalActions(g.state, 1).filter((a) => a.kind === 'chooseOption')).toHaveLength(2);
    g.expect.life(1, 40);
  });

  test("the Hawk's damage first: the shield prevents its 1 and 2 of the Angel's; no life is gained", () => {
    const g = toDamage([ANGEL, HAWK]);
    g.act(1).chooseOption(optionFor(g, HAWK));
    expect(g.state.pending?.kind).toBe('priority');
    g.expect.life(1, 38);
    g.expect.life(0, 40);
  });

  test("the Angel's damage first: the shield prevents 3 of its 4; the Hawk deals 1 and its controller gains 1", () => {
    const g = toDamage([ANGEL, HAWK]);
    g.act(1).chooseOption(optionFor(g, ANGEL));
    g.expect.life(1, 38);
    g.expect.life(0, 41);
  });

  test('the order of declaration does not decide it: Hawk declared first, the Angel chosen', () => {
    const g = toDamage([HAWK, ANGEL]);
    g.act(1).chooseOption(optionFor(g, ANGEL));
    g.expect.life(1, 38);
    g.expect.life(0, 41);
  });

  test('a shield that prevents all of that damage asks nothing', () => {
    const g = toDamage([BEARS, HAWK]);
    expect(g.state.pending?.kind).toBe('priority');
    g.expect.life(1, 40);
    g.expect.life(0, 40);
  });
});

describe('CR 615.7: a shielded permanent: its controller chooses', () => {
  const SHIELD2 = 'SYNTHETIC Shield Two'; // Prevent the next 2 damage that would be dealt to any target this turn.
  const SPIDER = 'Giant Spider'; // 2/4, reach

  function blockedByTwo(): ScenarioGame {
    const g = scenario()
      .seat(0)
      .battlefield(SPIDER, 'Plains')
      .hand(SHIELD2)
      .seat(1)
      .battlefield(BEARS, HAWK)
      .at('precombatMain', { active: 0 })
      .build();
    g.act(0).cast(SHIELD2, { targets: [SPIDER], pay: true });
    g.passAll();
    g.advanceTo('declareAttackers');
    g.act(0).attack(SPIDER);
    g.advanceTo('declareBlockers');
    g.act(1).declareBlockers([
      { blocker: BEARS, attacker: SPIDER },
      { blocker: HAWK, attacker: SPIDER },
    ]);
    g.passAll();
    g.act(0).assignDamage([{ from: SPIDER, to: BEARS, amount: 2 }]);
    return g;
  }

  test('a creature blocked by two whose 3 damage exceeds its 2 shield: its controller, the attacking player, is asked', () => {
    const g = blockedByTwo();
    const d = chooseOptionDecision(g);
    expect(d.seat).toBe(0);
    expect(d.replacement?.choices.find((c) => c.option === optionFor(g, HAWK))).toMatchObject({
      outcome: { amount: 1, prevented: 1 },
      traits: ['lifelink'],
    });
  });

  test("the Hawk's damage first: no life gained by the blocking player, 1 damage on the Spider", () => {
    const g = blockedByTwo();
    g.act(0).chooseOption(optionFor(g, HAWK));
    g.expect.damage(SPIDER, 1);
    g.expect.life(1, 40);
  });

  test("the Bears' damage first: the Hawk's 1 is dealt and its controller gains 1", () => {
    const g = blockedByTwo();
    g.act(0).chooseOption(optionFor(g, BEARS));
    g.expect.damage(SPIDER, 1);
    g.expect.life(1, 41);
  });
});
