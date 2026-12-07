// "At end of combat, if ~ and at least two other creatures attacked this combat, draw a card." (Kytheon, Hero of Akros's trigger; CR 508.1, 511.1, 603.4; rule numbers unchecked, the CR
// text was not available): the condition is read from the creatures declared as attackers in the combat that is ending (`CombatState.attackers`), as the step begins and again as the ability
// resolves; the permanent itself must be one of them, and at least `others` more. The card is the SYNTHETIC "Pack Leader", written to the AST the parser lowers.
import { describe, expect, test } from 'vitest';
import { validateCard } from '../src/index';
import { scenario } from '../src/testing/index';
import { singleFaceCard } from './dsl-helpers';

const LEADER = 'SYNTHETIC Pack Leader';
const BEARS = 'Grizzly Bears';
const GOBLIN = 'Raging Goblin';
const HAWK = "Healer's Hawk";
const LIBRARY = Array.from({ length: 12 }, () => 'Mountain');

const leader = singleFaceCard({
  name: LEADER,
  manaCost: ['1', 'W'],
  types: ['creature'],
  subtypes: ['Human'],
  colors: ['W'],
  colorIdentity: ['W'],
  power: 2,
  toughness: 1,
  oracleText:
    'At end of combat, if ~ and at least two other creatures attacked this combat, draw a card.',
  abilities: [
    {
      kind: 'triggered',
      trigger: { kind: 'step', step: 'combatEnd', whose: 'you' },
      interveningIf: { kind: 'thisAndOthersAttackedThisCombat', others: 2 },
      effect: { kind: 'draw', player: { kind: 'you' }, count: 1 },
    },
  ],
});

const combat = (attackers: string[]) => {
  const g = scenario({ seats: 3 })
    .seat(0)
    .define(leader)
    .library(...LIBRARY)
    .battlefield(LEADER, BEARS, GOBLIN, HAWK)
    .seat(1)
    .library(...LIBRARY)
    .seat(2)
    .library(...LIBRARY)
    .at('precombatMain', { active: 0 })
    .build();
  g.advanceTo('declareAttackers', { attack: false });
  g.act(0).declareAttackers(attackers.map((attacker) => ({ attacker, target: { player: 1 } })));
  g.advanceTo('endOfCombat');
  return g;
};

describe('the card is valid', () => {
  test('validateCard', () => {
    expect(validateCard(leader)).toEqual([]);
  });

  test('others is a positive whole number', () => {
    const bad = {
      ...leader,
      faces: [
        {
          ...leader.faces[0],
          abilities: [
            {
              kind: 'triggered',
              trigger: { kind: 'step', step: 'combatEnd', whose: 'you' },
              interveningIf: { kind: 'thisAndOthersAttackedThisCombat', others: 0 },
              effect: { kind: 'draw', player: { kind: 'you' }, count: 1 },
            },
          ],
        },
      ],
    } as unknown as typeof leader;
    expect(
      validateCard(bad)
        .map((i) => i.message)
        .join('\n'),
    ).toMatch(/others/);
  });
});

describe('"if ~ and at least two other creatures attacked this combat"', () => {
  test('it and two others attacked: the trigger goes on the stack and resolves (CR 603.4)', () => {
    const g = combat([LEADER, BEARS, GOBLIN]);
    expect(g.state.stack).toHaveLength(1);
    g.passAll();
    expect(g.state.seats[0]?.hand).toHaveLength(1);
  });

  test('it and one other attacked: it does not trigger', () => {
    const g = combat([LEADER, BEARS]);
    expect(g.state.stack).toHaveLength(0);
  });

  test('three others attacked but not it: it does not trigger', () => {
    const g = combat([BEARS, GOBLIN, HAWK]);
    expect(g.state.stack).toHaveLength(0);
  });

  test('it and three others attacked: it triggers once', () => {
    const g = combat([LEADER, BEARS, GOBLIN, HAWK]);
    expect(g.state.stack).toHaveLength(1);
  });
});
