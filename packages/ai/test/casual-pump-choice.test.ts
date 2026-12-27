// CasualAgent and "+2/-2 or -2/+2 until end of turn" (CR 608.2d): it destroys an opponent's creature when it can, weakens it otherwise, and never destroys its own.
import type { ChooseOptionDecision, GameView } from '@commander-arena/engine';
import { describe, expect, test } from 'vitest';
import { chooseOptionAnswer } from '../src/casual-options';

const view = (controller: number, toughness: number, damage = 0): GameView =>
  ({
    viewer: 0,
    seats: [],
    stack: [{ id: 'ability', targets: [{ kind: 'object', id: 'c' }] }],
    battlefield: [{ id: 'c', controller, types: ['creature'], power: 2, toughness, damage }],
    exile: [],
  }) as unknown as GameView;

const decision = {
  kind: 'chooseOption',
  seat: 0,
  purpose: 'effect',
  source: 'ability',
  options: ['+2/-2', '-2/+2'],
} as unknown as ChooseOptionDecision;

const pick = (v: GameView) => {
  const action = chooseOptionAnswer(v, decision);
  return action.kind === 'chooseOption' ? action.option : null;
};

describe('the agent chooses one of two changes of power and toughness', () => {
  test("on an opponent's creature: destroy it when it can, else lower its power", () => {
    expect(pick(view(1, 2))).toBe('+2/-2');
    expect(pick(view(1, 4, 2))).toBe('+2/-2');
    expect(pick(view(1, 4))).toBe('-2/+2');
  });

  test('on its own creature: raise its power unless that destroys it', () => {
    expect(pick(view(0, 4))).toBe('+2/-2');
    expect(pick(view(0, 2))).toBe('-2/+2');
  });
});

// Liliana of the Dark Realms: "+X/+X or -X/-X": a change of X is worked out only as it runs, so its sign decides (CR 608.2d, 608.2h).
describe('the agent chooses the sign of a change of X', () => {
  const ofX = { ...decision, options: ['+X/+X', '-X/-X'] } as ChooseOptionDecision;
  const pickX = (v: GameView) => {
    const action = chooseOptionAnswer(v, ofX);
    return action.kind === 'chooseOption' ? action.option : null;
  };

  test("the minus on an opponent's creature, the plus on its own", () => {
    expect(pickX(view(1, 4))).toBe('-X/-X');
    expect(pickX(view(0, 4))).toBe('+X/+X');
  });
});
