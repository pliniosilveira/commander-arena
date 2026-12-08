// SYNTHETIC fixtures of the blind review and judge tests (tools/ai/plan-review.test.ts, plan-judge.test.ts): only the summary fields
// the review reads, and plans in the planner's format.
import type { PlanSummary } from '@commander-arena/ai';
import type { EvalFile } from './plan-review-data.ts';

export const object = (id: string, name: string, controller = 1) => ({
  id,
  name,
  controller,
  types: 'Creature',
  cost: null,
  pt: null,
  tapped: false,
  sick: false,
  commander: false,
  token: false,
});

export const summary = {
  you: 1,
  turn: 5,
  activeSeat: 1,
  step: 'precombatMain',
  seats: [],
  battlefield: [object('o1', 'Grizzly Bears'), object('o2', 'Serra Angel', 0)],
  yourHand: [object('o5', 'Forest'), object('o6', 'Shock'), object('o7', 'Counterspell')],
  commandZone: [],
  graveyards: [{ seat: 0, cards: [{ id: 'o9', name: 'Lightning Bolt' }] }],
  exile: [],
  stack: [],
  combat: [],
  commanderDamage: {},
  manaNow: [],
  legalNow: [],
  decklists: [],
} as unknown as PlanSummary;

export const step = (s: Record<string, unknown>) => ({
  object: null,
  ability: null,
  targets: [],
  modes: [],
  x: null,
  attacks: [],
  ...s,
});

export const plan = (steps: Record<string, unknown>[], extra: Record<string, unknown> = {}) => ({
  rationale: 'Because.',
  steps: steps.map(step),
  responses: [],
  blocks: [],
  ...extra,
});

export const answer = (p: unknown, failure: string | null = null) => ({
  answer: { plan: p, failure },
});
export const land = (id: string) => plan([{ action: 'playLand', object: id }]);
export const shock = plan([
  { action: 'playLand', object: 'o5' },
  { action: 'cast', object: 'o6', targets: [{ object: 'o2', player: null }] },
]);

export function evalFile(): EvalFile {
  return {
    arms: ['sonnet', 'opus', 'haiku', 'down', 'offline'],
    positions: [
      {
        label: 'game 1, turn 5, seat 1',
        summary,
        // sonnet and haiku wrote the same plan in other words; the failed call and the offline arm are not reviewed.
        arms: [
          answer(land('o5')),
          answer(shock),
          answer({ ...land('o5'), rationale: 'Other words.' }),
          answer(null, 'timeout'),
          answer(null),
        ],
      },
      {
        label: 'game 1, turn 7, seat 1',
        summary,
        arms: [
          answer(shock),
          answer(plan([])),
          answer(land('o9')),
          answer(null, 'timeout'),
          answer(null),
        ],
      },
    ],
  };
}
