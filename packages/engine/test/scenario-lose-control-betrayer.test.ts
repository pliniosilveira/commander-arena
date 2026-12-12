// "When you lose control of this creature, draw two cards." and "If damage would be dealt to this creature, prevent that damage and an opponent of your choice gains control of it."
// (the shape of Khârn the Betrayer): the trigger `losesControlOfThis` and the prevention `giveControlToOpponent`. The card is SYNTHETIC (src/cards/fixtures/synthetic-betrayer.ts). Pins:
// CR 613.1b and 110.2 (a control change), CR 603.2 (the trigger, of the player who lost control), CR 615.1 and 615.5 (the prevention and its additional effect), CR 611.2a (no
// duration), CR 616.1 (the affected player is asked, here the controller of the creature). The CR text file was not in the worktree, so no rule was looked up here.
import { describe, expect, test } from 'vitest';
import { syntheticCard, validateCard } from '../src/index';
import { scenario } from '../src/testing/index';
import { chooseOptionDecision } from './pending-helpers';

const BETRAYER = 'SYNTHETIC Betrayer';
const BOLT = 'Lightning Bolt';
const LIB = Array.from({ length: 10 }, () => 'Plains');

describe('the card', () => {
  test('valid', () => {
    expect(validateCard(syntheticCard(BETRAYER))).toEqual([]);
  });
});

describe('two seats: the only opponent gets it, nothing is asked', () => {
  const build = () =>
    scenario()
      .seat(0)
      .library(...LIB)
      .battlefield(BETRAYER)
      .seat(1)
      .battlefield('Mountain', 'Mountain', 'Mountain')
      .hand(BOLT)
      .at('precombatMain', { active: 1, priority: 1 })
      .build();

  test('damage is prevented, the opponent gains control and the previous controller draws two', () => {
    const g = build();
    g.act(1).cast(`${BOLT}[0]`, { pay: true, targets: [`${BETRAYER}[0]`] });
    g.passAll();
    g.expect.zone(BETRAYER, 'battlefield', { seat: 1 });
    // The trigger of the player who lost control (not of the new controller) resolved too.
    g.expect.handSize(0, 2);
    g.expect.handSize(1, 0);
    g.expect.invariants();
  });
});

describe('three seats: the controller chooses the opponent', () => {
  const build = () =>
    scenario({ seats: 3 })
      .seat(0)
      .library(...LIB)
      .battlefield(BETRAYER)
      .seat(1)
      .battlefield('Mountain', 'Mountain', 'Mountain')
      .hand(BOLT)
      .seat(2)
      .at('precombatMain', { active: 1, priority: 1 })
      .build();

  test('asked of the controller of the creature, who picks the other opponent', () => {
    const g = build();
    g.act(1).cast(`${BOLT}[0]`, { pay: true, targets: [`${BETRAYER}[0]`] });
    g.passAll();
    const d = chooseOptionDecision(g);
    expect(d.purpose).toBe('replacement');
    expect(d.seat).toBe(0);
    expect(d.options).toEqual(['give:1', 'give:2']);
    g.act(0).chooseOption('give:2');
    g.expect.zone(BETRAYER, 'battlefield', { seat: 2 });
    g.passAll();
    g.expect.handSize(0, 2);
    g.expect.handSize(1, 0);
    g.expect.handSize(2, 0);
    g.expect.invariants();
  });

  test('the other answer gives it to the other opponent', () => {
    const g = build();
    g.act(1).cast(`${BOLT}[0]`, { pay: true, targets: [`${BETRAYER}[0]`] });
    g.passAll();
    g.act(0).chooseOption('give:1');
    g.expect.zone(BETRAYER, 'battlefield', { seat: 1 });
    g.expect.invariants();
  });

  test('it was not dealt the damage and stays whole', () => {
    const g = build();
    g.act(1).cast(`${BOLT}[0]`, { pay: true, targets: [`${BETRAYER}[0]`] });
    g.passAll();
    g.act(0).chooseOption('give:2');
    g.expect.damage(BETRAYER, 0);
  });
});

describe('losing control to another effect, and getting it back', () => {
  const build = () =>
    scenario()
      .seat(0)
      .library(...LIB)
      .battlefield(BETRAYER)
      .seat(1)
      .library(...LIB)
      .battlefield('Mountain', 'Mountain')
      .hand('SYNTHETIC Borrow Creature')
      .at('precombatMain', { active: 1, priority: 1 })
      .build();

  test('each player who loses control draws two: the thief when it goes back, the owner when it was taken', () => {
    const g = build();
    g.act(1).cast('SYNTHETIC Borrow Creature[0]', {
      pay: true,
      targets: [`${BETRAYER}[0]`],
    });
    g.passAll(); // the spell resolves: seat 1 controls it, seat 0's trigger goes on the stack
    g.expect.zone(BETRAYER, 'battlefield', { seat: 1 });
    g.passAll(); // seat 0's trigger resolves
    g.expect.handSize(0, 2);
    g.expect.handSize(1, 0);
    g.advanceTo('cleanup');
    g.passAll();
    g.expect.zone(BETRAYER, 'battlefield', { seat: 0 });
    g.expect.handSize(1, 2); // the thief lost control when the effect ended
    g.expect.handSize(0, 2);
    g.expect.invariants();
  });

  test('a creature that leaves the battlefield is not lost control of', () => {
    const g = scenario()
      .seat(0)
      .library(...LIB)
      .battlefield(BETRAYER)
      .seat(1)
      .battlefield('Swamp', 'Swamp', 'Swamp')
      .hand('Murder')
      .at('precombatMain', { active: 1, priority: 1 })
      .build();
    g.act(1).cast('Murder[0]', { pay: true, targets: [`${BETRAYER}[0]`] });
    g.passAll();
    g.expect.zone(BETRAYER, 'graveyard', { seat: 0 });
    g.expect.handSize(0, 0);
  });
});

describe('combat damage dealt to it (CR 510.2: the question is asked before any damage is dealt)', () => {
  test('a blocked attacker deals combat damage to it: prevented, the chosen opponent gets it', () => {
    const g = scenario({ seats: 3 })
      .seat(0)
      .library(...LIB)
      .battlefield(BETRAYER)
      .seat(1)
      .battlefield('Grizzly Bears')
      .seat(2)
      .at('precombatMain', { active: 1 })
      .build();
    g.advanceTo('declareAttackers');
    g.act(1).attack([{ attacker: 'Grizzly Bears', target: { player: 0 } }]);
    g.advanceTo('declareBlockers');
    g.act(0).declareBlockers([{ blocker: BETRAYER, attacker: 'Grizzly Bears' }]);
    for (let i = 0; i < 10 && g.state.pending?.kind !== 'chooseOption'; i += 1) g.passAll();
    const d = chooseOptionDecision(g);
    expect(d.options).toEqual(['give:1', 'give:2']);
    g.act(0).chooseOption('give:2');
    g.expect.zone(BETRAYER, 'battlefield', { seat: 2 });
    g.expect.damage(BETRAYER, 0);
    g.expect.invariants();
  });
});
