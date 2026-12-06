// "If ~ is on the battlefield, flip a coin." and the flip that exiles ~ and returns it at the next end step (Frenetic Sliver; CR 400.7, 705.2).
// SYNTHETIC wording of the activated ability, read through the whole pipeline.
import { describe, expect, test } from 'vitest';
import { read, readAll } from './parser-p5-helpers';

const TEXT =
  "{0}: If ~ is on the battlefield, flip a coin. If you win the flip, exile ~ and return it to the battlefield under its owner's control at the beginning of the next end step. If you lose the flip, sacrifice it.";

describe('the source on the battlefield as a leading condition', () => {
  test('the whole ability is read', () => {
    expect(read(TEXT, 'creature').unparsed).toEqual([]);
    const [ability] = readAll(TEXT, 'creature').abilities;
    expect(ability?.kind).toBe('activated');
    if (ability?.kind !== 'activated' || ability.effect.kind !== 'sequence') return;
    expect(ability.effect.effects[0]).toMatchObject({
      kind: 'conditional',
      condition: { kind: 'thisOnBattlefield' },
    });
    expect(ability.effect.effects[1]).toMatchObject({
      kind: 'conditional',
      condition: { kind: 'coinFlipWon' },
    });
  });

  test('another zone is dropped, never half read', () => {
    expect(
      read('{0}: If ~ is in a graveyard, flip a coin.', 'creature').unparsed.length,
    ).toBeGreaterThan(0);
  });
});
