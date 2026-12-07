// "... destroy target creature you control unless you pay {3} and repeat this process." (Crooked Scales; CR 118.12a, 608.2c), read through the whole pipeline.
import { describe, expect, test } from 'vitest';
import { read, readAll } from './parser-p5-helpers';

const TEXT =
  '{4}, {T}: Flip a coin. If you win the flip, destroy target creature an opponent controls. If you lose the flip, destroy target creature you control unless you pay {3} and repeat this process.';

describe('the payment that repeats the process', () => {
  test('the whole ability is read as one repeatable process', () => {
    expect(read(TEXT, 'artifact').unparsed).toEqual([]);
    const [ability] = readAll(TEXT, 'artifact').abilities;
    expect(ability?.kind).toBe('activated');
    if (ability?.kind !== 'activated') return;
    expect(ability.effect.kind).toBe('repeatable');
    expect(JSON.stringify(ability.effect)).toContain('"repeat":true');
    expect(ability.targets?.length).toBe(2);
  });

  test('the words in a triggered ability are dropped, never half read', () => {
    expect(
      read(
        'At the beginning of your upkeep, destroy target creature you control unless you pay {3} and repeat this process.',
        'artifact',
      ).unparsed.length,
    ).toBeGreaterThan(0);
  });
});
