// "Permanents your opponents control lose hexproof and indestructible until end of turn" (Shadowspear; CR 613.1f, 611.2c): one `loseKeywordEffect` for each keyword.
// The engine runs the same nodes in packages/engine/test/scenario-xx-lose-keyword-effect.test.ts. SYNTHETIC wording of an artifact.
import { describe, expect, test } from 'vitest';
import { read, readAll } from './parser-p5-helpers';

const TEXT =
  '{1}: Permanents your opponents control lose hexproof and indestructible until end of turn.';
const GROUP = { kind: 'each', filter: { controller: 'opponent', zone: 'battlefield' } };

describe('a group of permanents loses keywords', () => {
  test('one effect for each keyword, until end of turn', () => {
    expect(read(TEXT, 'artifact').unparsed).toEqual([]);
    const [ability] = readAll(TEXT, 'artifact').abilities;
    expect(ability?.kind).toBe('activated');
    if (ability?.kind !== 'activated') return;
    const effects = ability.effect.kind === 'sequence' ? ability.effect.effects : [ability.effect];
    expect(effects).toEqual([
      {
        kind: 'loseKeywordEffect',
        objects: GROUP,
        keyword: 'hexproof',
        duration: 'untilEndOfTurn',
      },
      {
        kind: 'loseKeywordEffect',
        objects: GROUP,
        keyword: 'indestructible',
        duration: 'untilEndOfTurn',
      },
    ]);
  });

  test('without a duration it is dropped, never half read', () => {
    expect(
      read('{1}: Permanents your opponents control lose hexproof.', 'artifact').unparsed.length,
    ).toBeGreaterThan(0);
  });
});
