// CasualAgent and the revealing draw replacement (CR 614.1a, Abundance): it always uses the replacement, and names the kind of card it needs: a land while it has fewer than five lands.
import type {
  ChooseOptionDecision,
  ConfirmOptionalDecision,
  GameView,
} from '@commander-arena/engine';
import { describe, expect, test } from 'vitest';
import { chooseOptionAnswer } from '../src/casual-options';
import { confirmOptional } from '../src/casual-permanents';

const viewWithLands = (lands: number): GameView =>
  ({
    viewer: 0,
    seats: [{ id: 0, libraryCount: 30 }],
    battlefield: Array.from({ length: lands }, (_, i) => ({
      id: i,
      controller: 0,
      types: ['land'],
    })),
  }) as unknown as GameView;

const kind = {
  kind: 'chooseOption',
  seat: 0,
  purpose: 'drawRevealKind',
  options: ['land', 'nonland'],
} as unknown as ChooseOptionDecision;

describe('the agent and the revealing replacement of a draw', () => {
  test('it accepts the replacement', () => {
    const d = {
      kind: 'confirmOptional',
      seat: 0,
      purpose: 'drawReveal',
    } as unknown as ConfirmOptionalDecision;
    expect(confirmOptional(d, viewWithLands(2))).toEqual({ kind: 'acceptOptional' });
  });

  test('few lands: it asks for a land; enough lands: a nonland card', () => {
    expect(chooseOptionAnswer(viewWithLands(3), kind)).toEqual({
      kind: 'chooseOption',
      option: 'land',
    });
    expect(chooseOptionAnswer(viewWithLands(6), kind)).toEqual({
      kind: 'chooseOption',
      option: 'nonland',
    });
  });
});
