/** The question of an untargeted division of counters (CR 608.2d, Vastwood Hydra) as pure text: one counter at a time, the creature chosen on the board. */
import type { ObjectId, ObjectView } from '@commander-arena/engine';
import { describe, expect, test } from 'vitest';
import {
  DISTRIBUTE_COUNTERS_BADGE,
  distributeCountersDetail,
  distributeCountersPrompt,
  isDistributeCounters,
} from '../src/ui/decisions/permanents-distribute-counters';

const index = new Map<ObjectId, ObjectView>([
  ['o1', { id: 'o1', name: 'Vastwood Hydra' } as unknown as ObjectView],
  ['o2', { id: 'o2', name: 'Grizzly Bears' } as unknown as ObjectView],
]);

describe('distribute counters question', () => {
  test('only the purpose distributeCounters is this question', () => {
    expect(isDistributeCounters({ purpose: 'distributeCounters' })).toBe(true);
    expect(isDistributeCounters({ purpose: 'bolster' })).toBe(false);
    expect(isDistributeCounters({ purpose: 'moveCounters' })).toBe(false);
  });

  test('the prompt names the source and the bar says what a click does', () => {
    expect(distributeCountersPrompt({ source: 'o1' }, index)).toContain('Vastwood Hydra');
    expect(distributeCountersDetail([], index)).toMatch(/next counter/);
    expect(distributeCountersDetail(['o2'], index)).toBe(
      'Grizzly Bears gets the next counter. Click it again to take it back.',
    );
    expect(DISTRIBUTE_COUNTERS_BADGE).toBe('Gets a counter');
  });
});
