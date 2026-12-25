// The untap step's question and a permanent that holds another one only while it stays tapped (CR 502.3, 611.2b): the agent keeps it tapped.
import type { ChoosePermanentDecision, GameView } from '@commander-arena/engine';
import { expect, test } from 'vitest';
import { chooseUntapStep } from '../src/casual-permanents';

test('keeps tapped what holds a permanent, and untaps the rest', () => {
  const view = {
    viewer: 0,
    battlefield: [
      { id: 'holder', controller: 0 },
      { id: 'other', controller: 0 },
      { id: 'held', controller: 0, controlEnds: { whileControlling: 'holder', tapped: true } },
    ],
  } as unknown as GameView;
  const d = { legal: ['holder', 'other'] } as unknown as ChoosePermanentDecision;
  expect(chooseUntapStep(view, d)).toEqual({ kind: 'choosePermanents', objects: ['other'] });
});
