// The Buckle Up deck (issue 176), the crew group: the lines of Kotori, Pilot Prodigy, Prodigy's Prototype, Shorikai, Genesis Engine, Swift Reconfiguration and Imposter Mech read through the
// whole pipeline, with SYNTHETIC variants and the near misses the grammar must not read. The engine runs what is lowered in convert-grammar-engine-buckle-up-crew.test.ts.
import { describe, expect, test } from 'vitest';

import { DECLARED_NEEDS } from '../src/convert/parser/index';
import { readAll, read as readFace, withoutFeature } from './parser-p5-helpers';

const NOT_READ = (text: string, type: Parameters<typeof readFace>[1] = 'creature') => {
  const parsed = readFace(text, type);
  expect(parsed.spell, text).toBeNull();
  expect(parsed.abilities, text).toEqual([]);
  expect(parsed.unparsed, text).toHaveLength(1);
};

describe('"Vehicles you control have crew 2." (CR 702.122a, 613.1f)', () => {
  test('the real line of Kotori, and another power', () => {
    for (const power of [2, 3]) {
      expect(readAll(`Vehicles you control have crew ${power}.`, 'creature').abilities).toEqual([
        {
          kind: 'static',
          static: {
            kind: 'grantKeyword',
            subject: { kind: 'filter', filter: { subtypes: ['Vehicle'], controller: 'you' } },
            keyword: { kind: 'crew', power },
          },
        },
      ]);
    }
  });

  test('the near misses are not read', () => {
    for (const line of [
      'Vehicles you control have crew.',
      'Vehicles you control have crew 0.',
      'Vehicles you control have crew two.',
      'Vehicles you control have crew {2}.',
      'Vehicles you control have crew 2',
      'Vehicles you control have crew 2 and crew 3.',
    ]) {
      NOT_READ(line);
    }
  });

  test('the line names the feature the engine lacks (D-068)', () => {
    const missing = withoutFeature('keyword:crew', 'Vehicles you control have crew 2.', 'creature');
    expect(missing).toMatchObject({ reason: 'notRunnable' });
    expect(missing.needs).toContain('keyword:crew');
    expect(DECLARED_NEEDS).toContain('keyword:crew');
  });
});

describe('"~ crews Vehicles as though its power were 2 greater." in the Pilot token', () => {
  test('the real token line reads as the crew bonus of the token', () => {
    const parsed = readAll(
      'Create a 1/1 colorless Pilot creature token with "~ crews Vehicles as though its power were 2 greater."',
      'instant',
    );
    expect(JSON.stringify(parsed.spell)).toContain('"kind":"crewSaddleBonus","amount":2');
  });

  test('the near misses are not read', () => {
    for (const line of [
      'Create a 1/1 colorless Pilot creature token with "~ crews Vehicles as though its power were two greater."',
      'Create a 1/1 colorless Pilot creature token with "~ crews Vehicles as though its power were 2 less."',
      'Create a 1/1 colorless Pilot creature token with "Creatures you control crew Vehicles as though their power were 2 greater."',
    ]) {
      const parsed = readFace(line, 'instant');
      expect(JSON.stringify(parsed.spell ?? null), line).not.toContain('crewSaddleBonus');
    }
  });
});

describe('"Enchant creature or Vehicle" and the Aura of Swift Reconfiguration', () => {
  test('the Aura makes the enchanted permanent a Vehicle artifact with crew 5', () => {
    const parsed = readAll(
      'Enchant creature or Vehicle\nEnchanted permanent is a Vehicle artifact with crew 5 and it loses all other card types.',
      'enchantment',
      ['Aura'],
    );
    expect(parsed.abilities).toContainEqual({
      kind: 'static',
      static: {
        kind: 'setTypes',
        subject: { kind: 'attached' },
        types: ['artifact'],
        subtypes: ['Vehicle'],
      },
    });
    expect(parsed.abilities).toContainEqual({
      kind: 'static',
      static: {
        kind: 'grantKeyword',
        subject: { kind: 'attached' },
        keyword: { kind: 'crew', power: 5 },
      },
    });
  });
});

describe('"... enter as a copy of a creature an opponent controls, except it\'s a Vehicle artifact with crew 3 ..." (CR 707.9b)', () => {
  test('the exception names the card types, the subtype and the crew; the engine feature is named when missing', () => {
    const text =
      "You may have ~ enter as a copy of a creature an opponent controls, except it's a Vehicle artifact with crew 3 and it loses all other card types.";
    const parsed = readAll(text, 'artifact');
    expect(JSON.stringify(parsed.abilities)).toContain('"setTypes":["artifact"]');
    const missing = withoutFeature('ability:copyEntersSetsTypes', text, 'artifact');
    expect(missing).toMatchObject({ reason: 'notRunnable' });
    expect(missing.needs).toContain('ability:copyEntersSetsTypes');
  });
});
