// An activated ability that would do nothing is not a candidate of the HeuristicAgent (`doesNothing` in
// src/heuristic-activations.ts): "Tap an untapped legendary creature you control: Untap this artifact" on an untapped
// artifact. In the AI pilot games the agent tapped its two blockers to untap an untapped Leyline Dowser, because its
// play-out came out a few points better than passing's by chance. The view is SYNTHETIC: only the fields the ranking
// reads, the ability as the engine parses that wording.
import type { GameView, PriorityDecision } from '@commander-arena/engine';
import { describe, expect, test } from 'vitest';
import { doesNothing, ownActivations } from '../src/heuristic-activations';

const untapSelf = {
  kind: 'activated',
  cost: [{ kind: 'tapUntapped', count: 1 }],
  effect: { kind: 'untap', objects: { kind: 'this' } },
};
const mill = {
  kind: 'activated',
  cost: [{ kind: 'mana', symbols: ['1'] }, { kind: 'tap' }],
  effect: { kind: 'mill', count: 1 },
};

function board(tapped: boolean): { view: GameView; d: PriorityDecision } {
  const view = {
    viewer: 0,
    battlefield: [
      {
        id: 'o1',
        controller: 0,
        tapped,
        activated: [
          { abilityIndex: 0, ability: mill },
          { abilityIndex: 1, ability: untapSelf },
        ],
      },
    ],
  } as unknown as GameView;
  const d = {
    kind: 'priority',
    seat: 0,
    options: [
      { kind: 'pass' },
      { kind: 'activate', object: 'o1', abilityIndex: 0 },
      { kind: 'activate', object: 'o1', abilityIndex: 1 },
    ],
  } as unknown as PriorityDecision;
  return { view, d };
}

describe('an ability that would do nothing', () => {
  test('"Untap this artifact" on an untapped artifact is left out of the candidates', () => {
    const { view, d } = board(false);
    expect(doesNothing(view, { kind: 'activate', object: 'o1', abilityIndex: 1 })).toBe(true);
    expect(ownActivations(view, d).map((a) => a.abilityIndex)).toEqual([0]);
  });

  test('on a tapped artifact it is a candidate', () => {
    const { view, d } = board(true);
    expect(ownActivations(view, d).map((a) => a.abilityIndex)).toEqual([0, 1]);
  });
});
