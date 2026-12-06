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

describe('flip a coin until you lose a flip', () => {
  const UNTIL = 'At the beginning of combat on your turn, flip a coin until you lose a flip.';

  test('the engine repeats the flip while it is won', () => {
    const [ability] = readAll(UNTIL, 'creature', ['Human']).abilities;
    expect(ability?.kind).toBe('triggered');
    if (ability?.kind !== 'triggered') return;
    expect(ability.effect).toEqual({
      kind: 'repeatWhile',
      effects: [
        {
          kind: 'chooseOne',
          options: [
            { label: 'Heads', effect: { kind: 'coinFlip', call: 'heads' } },
            { label: 'Tails', effect: { kind: 'coinFlip', call: 'tails' } },
          ],
        },
      ],
      condition: { kind: 'coinFlipWon' },
    });
  });

  test.each([
    UNTIL.replace('lose a flip', 'win a flip'),
    UNTIL.replace('lose a flip', 'lose a flip or choose to stop flipping'),
    UNTIL.replace('flip a coin', 'flip two coins'),
  ])('another wording is dropped, never half read (SYNTHETIC): %s', (text) => {
    expect(read(text, 'creature').unparsed.length).toBeGreaterThan(0);
  });

  test.each(['effect:repeatWhile', 'condition:coinFlipWon'] as const)(
    'without %s in the engine the ability is not read',
    (feature) => {
      expect(withoutFeature(feature, UNTIL, 'creature', ['Human']).reason).toBeDefined();
    },
  );
});
