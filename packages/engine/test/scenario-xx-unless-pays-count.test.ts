// "That player may pay {1} for each artifact they control. If they don't, creatures can't attack this combat." (Overencumbered): `unlessPays` with `xIsCount`, and `restrictGroup` of
// `cantAttack` for this combat. The permanent is SYNTHETIC (defined in this file); the artifacts and creatures are fixtures of the engine.
// Pins: CR 118.12a (pay or else: the player asked is the one the selector names, here the player whose turn it is, never the controller of the ability), CR 107.3 (the {X} of the cost is
// the count, worked out for the player asked as they are asked), CR 118.3 (a cost that cannot be paid is not paid), CR 508.1a and 511.3 (the ban reads every creature as attackers are
// declared and ends with the combat). Rule numbers not cited elsewhere in the code were not looked up.
import { describe, expect, test } from 'vitest';
import { type Ability, type CardDefinition, validateCard } from '../src/index';
import { type ScenarioGame, scenario } from '../src/testing/index';
import { singleFaceCard } from './dsl-helpers';

const TOLL = 'SYNTHETIC Toll Keeper';
const BEARS = 'Grizzly Bears';
const LIBRARY = Array.from({ length: 12 }, () => 'Plains');

const pay = (filter: object, more: object = {}, cost: readonly string[] = ['X']): Ability => ({
  kind: 'triggered',
  trigger: { kind: 'step', step: 'beginCombat', whose: 'opponent' },
  effect: {
    kind: 'unlessPays',
    player: { kind: 'triggerPlayer' },
    cost: [{ kind: 'mana', symbols: [...cost] }],
    xIsCount: filter,
    ...more,
    effect: {
      kind: 'restrictGroup',
      creatures: { types: ['creature'] },
      restriction: 'cantAttack',
      duration: 'thisCombat',
    },
  } as never,
});

const card = (ability: Ability): CardDefinition =>
  singleFaceCard({
    name: TOLL,
    manaCost: ['1'],
    types: ['enchantment'],
    colors: [],
    colorIdentity: [],
    oracleText: 'SYNTHETIC',
    abilities: [ability],
  });

const issues = (ability: Ability) => validateCard(card(ability)).map((i) => i.message);
const ARTIFACTS = { types: ['artifact'], controller: 'you' } as const;

describe('the shape is validated', () => {
  test('a count of artifacts the player controls, paid with {X}', () => {
    expect(issues(pay(ARTIFACTS))).toEqual([]);
  });
  test('not a count of another zone, of a stack kind, with a hand size, or with a cost that is not {X}', () => {
    expect(issues(pay({ ...ARTIFACTS, zone: 'graveyard' }))).not.toEqual([]);
    expect(issues(pay({ ...ARTIFACTS, stackKind: 'spell' }))).not.toEqual([]);
    expect(issues(pay(ARTIFACTS, { xIsHandSize: true }))).not.toEqual([]);
    expect(issues(pay(ARTIFACTS, {}, ['2']))).not.toEqual([]);
  });
  test('a group rule change of cantAttack lasts this combat or the turn, not another time', () => {
    const group = (duration: string): Ability => ({
      kind: 'triggered',
      trigger: { kind: 'step', step: 'beginCombat', whose: 'each' },
      effect: {
        kind: 'restrictGroup',
        creatures: { types: ['creature'] },
        restriction: 'cantAttack',
        duration: duration as never,
      },
    });
    expect(issues(group('thisCombat'))).toEqual([]);
    expect(issues(group('untilEndOfTurn'))).toEqual([]);
    expect(issues(group('untilYourNextTurn'))).not.toEqual([]);
  });
});

/**
 * Seat 0 controls the permanent and three artifacts; it is the combat of seat 1, who has `artifacts` Sol Rings and `lands` Plains and a creature; seat 2 has a creature. Sol Ring is the
 * artifact because it is one every fixture has; it also pays, so the lands are what the cost is bought with.
 */
function atCombat(artifacts: number, lands: number): ScenarioGame {
  const g = scenario({ seats: 3 })
    .define(card(pay(ARTIFACTS)))
    .seat(0)
    .library(...LIBRARY)
    .battlefield(TOLL)
    .battlefield('Sol Ring', 'Sol Ring', 'Sol Ring')
    .battlefield(BEARS, { label: 'owner' })
    .seat(1)
    .library(...LIBRARY)
    .battlefield(...Array.from({ length: artifacts }, () => 'Sol Ring'))
    .battlefield(...Array.from({ length: lands }, () => 'Plains'))
    .battlefield(BEARS, { label: 'raider' })
    .seat(2)
    .library(...LIBRARY)
    .battlefield(BEARS, { label: 'third' })
    .at('precombatMain', { active: 1, turn: 4 })
    .build();
  g.advanceTo('beginningOfCombat', { attack: false });
  g.expect.stack([`${TOLL} (ability)`]);
  return g;
}

describe('unlessPays with xIsCount', () => {
  test('the count is of the artifacts of the player asked, not of the controller of the ability', () => {
    const g = atCombat(1, 1);
    g.passAll();
    const asked = g.state.pending;
    expect(asked?.kind).toBe('confirmOptional');
    expect(asked?.seat).toBe(1);
    g.act(1).accept();
    const paying = g.state.pending;
    if (paying?.kind !== 'payMana') throw new Error('expected the payment of one generic mana');
    expect(paying.totalCost).toEqual(['1']);
  });

  test('two artifacts are {2}', () => {
    const g = atCombat(2, 2);
    g.passAll();
    g.act(1).accept();
    const paying = g.state.pending;
    if (paying?.kind !== 'payMana') throw new Error('expected the payment of two generic mana');
    expect(paying.totalCost).toEqual(['2']);
  });

  test('nothing to count: nothing is asked, the cost is paid and creatures can attack', () => {
    const g = atCombat(0, 2);
    g.passAll();
    expect(g.state.pending?.kind).not.toBe('confirmOptional');
    g.passAll();
    g.expect.legal(1, { declareAttackers: [{ attacker: 'raider', target: { player: 0 } }] });
  });

  test('paid: creatures of every player can attack', () => {
    const g = atCombat(1, 1);
    g.passAll();
    g.act(1).accept();
    g.act(1).payAuto();
    g.passAll();
    g.expect.legal(1, { declareAttackers: [{ attacker: 'raider', target: { player: 0 } }] });
  });

  test('not paid: no creature can attack this combat, whoever it was going to attack', () => {
    const g = atCombat(1, 1);
    g.passAll();
    g.act(1).decline();
    g.passAll();
    g.expect.illegal(1, { declareAttackers: [{ attacker: 'raider', target: { player: 0 } }] });
    g.expect.illegal(1, { declareAttackers: [{ attacker: 'raider', target: { player: 2 } }] });
    g.expect.canAttack('raider', false);
  });

  test('the artifacts counted may pay for the cost: two Sol Rings and no land are asked, and pay {2}', () => {
    const g = atCombat(2, 0);
    g.passAll();
    expect(g.state.pending?.kind).toBe('confirmOptional');
    g.act(1).accept();
    g.act(1).payAuto();
    g.passAll();
    g.expect.legal(1, { declareAttackers: [{ attacker: 'raider', target: { player: 0 } }] });
  });
});
