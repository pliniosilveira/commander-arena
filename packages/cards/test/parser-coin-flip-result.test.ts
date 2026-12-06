// "If you win the flip" / "if you lose the flip" after "flip a coin" (CR 705.2) through the whole pipeline. The engine runs the same nodes in
// packages/engine/test/scenario-coin-flip.test.ts.
import { describe, expect, test, vi } from 'vitest';

vi.mock('@commander-arena/engine', async (importOriginal) =>
  (await import('./blocked-features')).blockFeatures(
    await importOriginal<typeof import('@commander-arena/engine')>(),
  ),
);

import { read, readAll, withoutFeature } from './parser-p5-helpers';

const TEXT =
  '{T}: Flip a coin. If you win the flip, you gain 5 life. If you lose the flip, you lose 2 life.';

describe('the flip result in a conditional', () => {
  test('a won flip and a lost flip are two conditionals after the flip', () => {
    const [ability] = readAll(TEXT, 'artifact').abilities;
    expect(ability?.kind).toBe('activated');
    if (ability?.kind !== 'activated') return;
    expect(ability.effect).toMatchObject({ kind: 'sequence' });
    const effects = ability.effect.kind === 'sequence' ? ability.effect.effects : [];
    expect(effects[1]).toMatchObject({
      kind: 'conditional',
      condition: { kind: 'coinFlipWon' },
    });
    expect(effects[2]).toMatchObject({
      kind: 'conditional',
      condition: { kind: 'not', term: { kind: 'coinFlipWon' } },
    });
  });

  test('without a flip before it the condition is dropped, never half read (SYNTHETIC)', () => {
    expect(
      read('{T}: If you win the flip, you gain 5 life.', 'artifact').unparsed.length,
    ).toBeGreaterThan(0);
  });

  test('without condition:coinFlipWon in the engine the ability is not read', () => {
    expect(withoutFeature('condition:coinFlipWon', TEXT, 'artifact').reason).toBeDefined();
  });
});
