// The spare-mana ability rule of the main phases (`spareAbility`, `heuristic-main.ts`) and a land still in
// hand: the rule waits for a land that may still be played, but not for one held back for combat
// (`planLand`), whose mana the hand does not need. An Equipment equipped after combat adds nothing to the
// attack it was for. The ranking is given, so only the rule's own gates are tested.
import type { PriorityDecision } from '@commander-arena/engine';
import { type ScenarioGame, scenario } from '@commander-arena/engine/testing';
import { describe, expect, test } from 'vitest';
import type { RankedActivation } from '../src/heuristic-activations';
import { spareAbility } from '../src/heuristic-main';
import { DEFAULT_WEIGHTS } from '../src/weights';
import { SERVO_WORKS } from './blunders/cards';

const BEARS = 'Grizzly Bears';
const SPIDER = 'Giant Spider'; // {3}{G}

/** Seat 0 in its precombat main phase, no land played yet: Servo Works, `mine` and `hand`. */
function position(mine: string[], hand: string[], bears: { tapped?: boolean } = {}): ScenarioGame {
  return scenario()
    .define(SERVO_WORKS)
    .seat(0)
    .battlefield(SERVO_WORKS.name, ...mine)
    .battlefield(BEARS, bears)
    .hand(...hand)
    .library('Island', { count: 10 })
    .seat(1)
    .library('Island', { count: 10 })
    .at('precombatMain', { active: 0 })
    .build();
}

/** What the rule plays when the Servo Works ability gains 2 on the sample. */
function spare(g: ScenarioGame) {
  const view = g.view(0);
  const d = view.pending as PriorityDecision;
  const servo = { kind: 'activate', object: g.id(SERVO_WORKS.name), abilityIndex: 0 } as const;
  const ranked: RankedActivation[] = [{ action: servo, gain: 2, commander: false }];
  expect(d.options).toContainEqual(expect.objectContaining(servo));
  return spareAbility(view, d, () => ranked, DEFAULT_WEIGHTS);
}

describe('a land still in hand in the first main phase', () => {
  test('held back for combat (Grizzly Bears can attack, the hand needs no mana): the ability is used', () => {
    const g = position(['Forest', 'Forest'], ['Forest']);
    expect(spare(g)).toMatchObject({ kind: 'activate', object: g.id(SERVO_WORKS.name) });
  });

  test('needed for Giant Spider: nothing is spent before the land is played', () => {
    const g = position(['Forest', 'Forest', 'Forest'], ['Forest', SPIDER]);
    expect(spare(g)).toBeNull();
  });

  test('no creature can attack, so the land is not held: nothing is spent before it is played', () => {
    const g = position(['Forest', 'Forest'], ['Forest'], { tapped: true });
    expect(spare(g)).toBeNull();
  });
});
