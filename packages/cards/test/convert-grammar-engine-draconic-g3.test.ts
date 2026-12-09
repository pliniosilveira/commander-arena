// Draconic Destruction deck (issue 157), group 3: the REAL Oracle text of the golden corpus goes through the grammar as cards with no override and is played through applyAction.
// Flameblast Dragon: "Whenever this creature attacks, you may pay {X}{R}. If you do, it deals X damage to any target." (CR 107.3f, 118.1, 608.2c, 603.3d).
// Thundermaw Hellkite: "When this creature enters, it deals 1 damage to each creature with flying your opponents control. Tap those creatures." (CR 120.3, 701.26a, 608.2c).
// Foe-Razer Regent: "Whenever a creature you control fights, put two +1/+1 counters on it at the beginning of the next end step." (CR 701.14a, 603.7, 603.7c, 122.6).
// The numbers are those the engine's comments cite and the rules text the CR file gives.
import { readFileSync } from 'node:fs';
import { type CardDefinition, validateCard } from '@commander-arena/engine';
import { type ScenarioGame, scenario } from '@commander-arena/engine/testing';
import { describe, expect, test } from 'vitest';
import { fromGoldenCard, importCard, parseGolden } from '../src/index';
import { NO_OVERRIDES } from './convert-grammar-helpers';

const GOLDEN = parseGolden(
  readFileSync(new URL('./fixtures/corpus/golden.jsonl', import.meta.url), 'utf8'),
);

function real(name: string): CardDefinition {
  const card = GOLDEN.find((c) => c.name === name);
  if (card === undefined) throw new Error(`${name} is not in the golden corpus`);
  const imported = importCard(fromGoldenCard(card), undefined, NO_OVERRIDES);
  expect(imported.support.unparsed, name).toEqual([]);
  expect(imported.support.status, name).toBe('supported');
  return imported.definition;
}

const DRAGON = real('Flameblast Dragon');
const HELLKITE = real('Thundermaw Hellkite');
const REGENT = real('Foe-Razer Regent');
const BEARS = 'Grizzly Bears'; // 2/2
const ANGEL = 'Serra Angel'; // 4/4 flying, vigilance
const HAWK = "Healer's Hawk"; // 1/1 flying, lifelink
const YARGLE = 'Yargle, Glutton of Urborg'; // 9/3
const LIBRARY = Array.from({ length: 8 }, () => 'Plains');

test.each([DRAGON, HELLKITE, REGENT])('$name is a valid card', (card) => {
  expect(validateCard(card)).toEqual([]);
});

describe('Flameblast Dragon', () => {
  /** Seat 0 has the Dragon and `mountains` Mountains and `plains` Plains; seats 1 and 2 have a Bears each. Stopped at the declare attackers step. */
  const board = (mountains: number, plains = 0) => {
    const b = scenario({ seats: 3 })
      .define(DRAGON)
      .seat(0)
      .library(...LIBRARY)
      .battlefield(DRAGON.name, { label: 'dragon' });
    for (let i = 0; i < mountains; i += 1) b.battlefield('Mountain', { label: `m${i}` });
    for (let i = 0; i < plains; i += 1) b.battlefield('Plains');
    return b
      .seat(1)
      .library(...LIBRARY)
      .battlefield(BEARS, { label: 'b1' })
      .seat(2)
      .library(...LIBRARY)
      .battlefield(BEARS, { label: 'b2' })
      .at('precombatMain', { active: 0, turn: 3 })
      .build();
  };
  /** The Dragon attacks seat 1 and its trigger targets `target`; the game stops at the question of X. */
  const attackAndTarget = (g: ScenarioGame, target: string) => {
    g.advanceTo('declareAttackers', { attack: false });
    g.act(0).attack(['dragon'], { player: 1 });
    g.expect.pending('targets', 0);
    g.act(0).chooseTargets(target);
    g.passAll();
  };

  test('I pay {X}{R} as the ability resolves and it deals X damage to the target chosen when it triggered (CR 107.3f, 603.3d)', () => {
    const g = board(3);
    attackAndTarget(g, 'b1');
    const d = g.state.pending;
    expect(d?.kind).toBe('chooseX');
    if (d?.kind !== 'chooseX') return;
    expect(d.min).toBe(0);
    // Three Mountains pay {R} and two generic: X is at most 2.
    expect(d.max).toBe(2);
    g.act(0).chooseX(2);
    g.act(0).payAuto();
    g.passAll();
    g.expect.zone(BEARS, 'graveyard', { seat: 1 });
    g.expect.zone(BEARS, 'battlefield', { seat: 2 });
    g.expect.invariants();
  });

  test('X = 1 deals exactly 1 damage and costs {1}{R}: one Mountain stays untapped', () => {
    const g = board(3);
    attackAndTarget(g, 'b2');
    g.act(0).chooseX(1);
    g.act(0).payAuto();
    g.passAll();
    g.expect.damage('b2', 1);
    g.expect.zone(BEARS, 'battlefield', { seat: 2 });
    // {1}{R} is two mana, not one: X = 1 taps two of the three Mountains, and X = 2 would tap all of them.
    const tapped = ['m0', 'm1', 'm2'].filter((label) => g.state.objects[g.id(label)]?.tapped);
    expect(tapped).toHaveLength(2);
    g.expect.invariants();
  });

  test('X = 0: nothing is paid and no damage is dealt', () => {
    const g = board(3);
    attackAndTarget(g, 'b1');
    g.act(0).chooseX(0);
    g.passAll();
    g.expect.damage('b1', 0);
    g.expect.zone(BEARS, 'battlefield', { seat: 1 });
    g.expect.invariants();
  });

  test('the {R} must be paid: with only Plains the offer is not made (CR 118.3)', () => {
    const g = board(0, 3);
    g.advanceTo('declareAttackers', { attack: false });
    g.act(0).attack(['dragon'], { player: 1 });
    g.act(0).chooseTargets('b1');
    g.passAll();
    expect(g.state.pending?.kind).not.toBe('chooseX');
    g.expect.damage('b1', 0);
    g.expect.invariants();
  });

  test('it can target a player: X damage to an opponent (CR 120.3)', () => {
    const g = board(2);
    g.advanceTo('declareAttackers', { attack: false });
    g.act(0).attack(['dragon'], { player: 1 });
    g.act(0).chooseTargets({ player: 2 });
    g.passAll();
    g.act(0).chooseX(1);
    g.act(0).payAuto();
    g.passAll();
    g.expect.life(2, 39);
    g.expect.invariants();
  });
});

describe('Thundermaw Hellkite', () => {
  const board = () =>
    scenario({ seats: 3 })
      .define(HELLKITE)
      .seat(0)
      .library(...LIBRARY)
      .hand(HELLKITE.name)
      .battlefield('Mountain', 'Mountain', 'Mountain', 'Mountain', 'Mountain')
      .battlefield(ANGEL, { label: 'mine' })
      .seat(1)
      .library(...LIBRARY)
      .battlefield(ANGEL, { label: 'angel1' })
      .battlefield(HAWK, { label: 'hawk1' })
      .battlefield(BEARS, { label: 'bears1' })
      .seat(2)
      .library(...LIBRARY)
      .battlefield(ANGEL, { label: 'angel2' })
      .at('precombatMain', { active: 0, turn: 3 })
      .build();

  test('1 damage to each creature with flying my opponents control, then they are tapped; my creatures and non-fliers are untouched (CR 608.2c)', () => {
    const g = board();
    g.act(0).cast(HELLKITE.name, { pay: true });
    g.passAll();
    g.expect.damage('angel1', 1);
    g.expect.damage('angel2', 1);
    g.expect.tapped('angel1', true);
    g.expect.tapped('angel2', true);
    g.expect.tapped('bears1', false);
    g.expect.damage('bears1', 0);
    g.expect.damage('mine', 0);
    g.expect.tapped('mine', false);
    // The 1/1 flier dies of the damage, so there is nothing of it left to tap.
    g.expect.zone(HAWK, 'graveyard', { seat: 1 });
    g.expect.invariants();
  });

  test('a creature that dies has nothing to tap and the others are tapped all the same', () => {
    const g = board();
    g.act(0).cast(HELLKITE.name, { pay: true });
    g.passAll();
    g.expect.zone(HAWK, 'battlefield', { seat: 1, count: 0 });
    g.expect.tapped('angel1', true);
    g.expect.invariants();
  });
});

describe('Foe-Razer Regent', () => {
  /** Seat 0 has `others` Regents on the battlefield and a Regent in hand with seven Forests; seat 1 has `theirs`. */
  const board = (others: number, theirs: string) => {
    const b = scenario({ seats: 3 })
      .define(REGENT)
      .seat(0)
      .library(...LIBRARY)
      .hand(REGENT.name);
    for (let i = 0; i < others; i += 1) b.battlefield(REGENT.name, { label: `other${i}` });
    return b
      .battlefield('Forest', 'Forest', 'Forest', 'Forest', 'Forest', 'Forest', 'Forest')
      .seat(1)
      .library(...LIBRARY)
      .battlefield(theirs, { label: 'theirs' })
      .seat(2)
      .library(...LIBRARY)
      .at('precombatMain', { active: 0, turn: 3 })
      .build();
  };
  /** Cast the Regent in hand, have it fight `theirs`, and let everything resolve. */
  const castAndFight = (g: ScenarioGame) => {
    g.act(0).cast(REGENT.name, { pay: true });
    g.passAll();
    // The one legal target is chosen for me; the "you may" question is asked as the ability resolves (CR 608.2d).
    if (g.state.pending?.kind === 'targets') g.act(0).chooseTargets('theirs');
    g.passAll();
    g.expect.pending('confirmOptional', 0);
    g.act(0).accept();
    // Two Regents of mine trigger for the creature that fought: the triggers are ordered (CR 603.3b).
    if (g.state.pending?.kind === 'orderTriggers') g.act(0).orderTriggers(0, 1);
    g.passAll();
  };

  test('the creature that fought gets two +1/+1 counters at the beginning of the next end step, not at once (CR 603.7, 603.7c)', () => {
    const g = board(0, BEARS);
    castAndFight(g);
    g.expect.zone(BEARS, 'graveyard', { seat: 1 });
    // The delayed ability waits for the end step.
    g.expect.counters(`${REGENT.name}[0]`, {});
    g.advanceTo('end');
    g.passAll();
    g.expect.counters(`${REGENT.name}[0]`, { '+1/+1': 2 });
    g.expect.invariants();
  });

  test('each Regent I control triggers for the creature that fought: two Regents, four counters', () => {
    const g = board(1, BEARS);
    castAndFight(g);
    g.expect.counters(`${REGENT.name}[1]`, {});
    g.advanceTo('end');
    // Two delayed abilities of mine, to be ordered; each puts two counters on the Regent that fought.
    if (g.state.pending?.kind === 'orderTriggers') g.act(0).orderTriggers(0, 1);
    g.passAll();
    g.expect.counters(`${REGENT.name}[1]`, { '+1/+1': 4 });
    g.expect.counters('other0', {});
    g.expect.invariants();
  });

  test('a creature that died in the fight is a new object by the end step: nothing is put on it (CR 400.7, 603.7c)', () => {
    const g = board(0, YARGLE);
    castAndFight(g);
    // The Regent (4/5) takes 9 and Yargle (9/3) takes 4: both die.
    g.expect.zone(REGENT.name, 'graveyard', { seat: 0 });
    g.expect.zone(YARGLE, 'graveyard', { seat: 1 });
    g.advanceTo('end');
    g.passAll();
    g.expect.zone(REGENT.name, 'graveyard', { seat: 0 });
    g.expect.invariants();
  });

  test('a creature of another player that fights does not trigger it', () => {
    const g = scenario({ seats: 3 })
      .define(REGENT)
      .seat(0)
      .library(...LIBRARY)
      .battlefield(REGENT.name, { label: 'mine' })
      .seat(1)
      .library(...LIBRARY)
      .hand(REGENT.name)
      .battlefield('Forest', 'Forest', 'Forest', 'Forest', 'Forest', 'Forest', 'Forest')
      .seat(2)
      .library(...LIBRARY)
      .battlefield(BEARS, { label: 'theirs' })
      .at('precombatMain', { active: 1, turn: 2 })
      .build();
    g.act(1).cast(REGENT.name, { pay: true });
    g.passAll();
    if (g.state.pending?.kind === 'targets') g.act(1).chooseTargets('theirs');
    g.passAll();
    g.act(1).accept();
    g.passAll();
    g.expect.zone(BEARS, 'graveyard', { seat: 2 });
    g.advanceTo('end');
    g.passAll();
    g.expect.counters('mine', {});
    g.expect.invariants();
  });
});
