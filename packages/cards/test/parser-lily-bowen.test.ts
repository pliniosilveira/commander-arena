// "Double the number of +1/+1 counters on ~ if its power is 16 or less. Otherwise, remove all but one +1/+1 counter from it, then you gain 1 life for each +1/+1 counter removed
// this way." (Lily Bowen, Raging Grandma; the wording is real, her name replaced by ~): the engine's `removeAllCounters` with `keep`, and a power condition on the permanent
// itself. Every other line is SYNTHETIC: near misses the grammar must not read. The engine runs it in packages/engine/test/scenario-xx-lily-bowen.test.ts.
import { syntheticCard, validateCard } from '@commander-arena/engine';
import { describe, expect, test } from 'vitest';
import { dropped, readAll } from './parser-p5-helpers';

const UPKEEP =
  'At the beginning of your upkeep, double the number of +1/+1 counters on ~ if its power is 16 or less. Otherwise, remove all but one +1/+1 counter from it, then you gain 1 life for each +1/+1 counter removed this way.';

describe('Lily Bowen, Raging Grandma: the upkeep trigger', () => {
  test('doubles at power 16 or less, otherwise keeps one counter and gains life for the rest', () => {
    const { abilities } = readAll(UPKEEP, 'creature');
    expect(abilities).toHaveLength(1);
    const ability = abilities[0];
    if (ability?.kind !== 'triggered') throw new Error('not a trigger');
    expect(JSON.stringify(ability.effect)).toEqual(expect.stringContaining('"removeAllCounters"'));
    expect(JSON.stringify(ability.effect)).toEqual(expect.stringContaining('"keep":1'));
    expect(JSON.stringify(ability.effect)).toEqual(
      expect.stringContaining('"cmp":"atMost","value":16'),
    );
    const card = syntheticCard('SYNTHETIC Growth Scales');
    const face = card.faces[0];
    if (face === undefined) throw new Error('no face');
    expect(validateCard({ ...card, faces: [{ ...face, abilities }] } as never)).toEqual([]);
  });

  test.each([
    'At the beginning of your upkeep, remove all but two +1/+1 counters from ~.',
    'At the beginning of your upkeep, remove all but one counter from ~.',
    'At the beginning of your upkeep, put a +1/+1 counter on target creature if its power is 3 or less.',
  ])('%s is not read', (text) => {
    expect(dropped(text, 'creature').ability).toBeDefined();
  });
});
