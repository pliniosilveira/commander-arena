// "Whenever you roll one or more dice" (Vrondiss, Rage of Ancients; Barbarian Class), "you may have ~ deal 1 damage to itself" and "If you would roll one or more dice, instead roll that many
// dice plus one and ignore the lowest roll" (Barbarian Class). The first line of each block is the real Oracle text of the acceptance cards of the golden corpus read through the whole
// pipeline; the other lines are SYNTHETIC variants and the near misses the grammar must not read. The engine runs what is lowered in packages/engine/test/scenario-dice-roll.test.ts.
import { describe, expect, test, vi } from 'vitest';

vi.mock('@commander-arena/engine', async (importOriginal) =>
  (await import('./blocked-features')).blockFeatures(
    await importOriginal<typeof import('@commander-arena/engine')>(),
  ),
);

import { DECLARED_NEEDS } from '../src/convert/parser/index';
import { readAll, read as readFace, withoutFeature } from './parser-p5-helpers';

const NOT_READ = (text: string, type: Parameters<typeof readFace>[1] = 'creature') => {
  const parsed = readFace(text, type);
  expect(parsed.spell, text).toBeNull();
  expect(parsed.abilities, text).toEqual([]);
  expect(parsed.unparsed, text).toHaveLength(1);
};

const YOU = { kind: 'you' } as const;
const THIS = { kind: 'this' } as const;

describe('"Whenever you roll one or more dice, you may have ~ deal 1 damage to itself." (CR 706.1, 603.2, 120.3)', () => {
  test('the real ability of Vrondiss, Rage of Ancients', () => {
    expect(
      readAll(
        'Whenever you roll one or more dice, you may have ~ deal 1 damage to itself.',
        'creature',
      ).abilities,
    ).toEqual([
      {
        kind: 'triggered',
        trigger: { kind: 'rollsDice', who: 'you' },
        effect: { kind: 'dealDamage', amount: 1, to: THIS },
        optional: true,
      },
    ]);
  });

  test('an opponent and a player, with the verb of a third person (SYNTHETIC)', () => {
    expect(
      readAll('Whenever an opponent rolls one or more dice, you gain 1 life.', 'enchantment')
        .abilities,
    ).toMatchObject([{ trigger: { kind: 'rollsDice', who: 'opponent' } }]);
    expect(
      readAll('Whenever a player rolls one or more dice, you gain 1 life.', 'enchantment')
        .abilities,
    ).toMatchObject([{ trigger: { kind: 'rollsDice', who: 'any' } }]);
  });

  test('the near misses are not read', () => {
    for (const line of [
      'Whenever you roll a die, draw a card.',
      'Whenever you roll dice, draw a card.',
      'Whenever you roll two or more dice, draw a card.',
      'Whenever you rolled one or more dice, draw a card.',
      'Whenever an opponent roll one or more dice, draw a card.',
      'Whenever you rolls one or more dice, draw a card.',
      'Whenever each opponent rolls one or more dice, draw a card.',
      'Whenever you roll one or more dice and, draw a card.',
    ]) {
      NOT_READ(line, 'enchantment');
    }
    for (const line of [
      'Whenever you roll one or more dice, you may have ~ deal 1 damage to himself.',
      'Whenever you roll one or more dice, you may have ~ deal damage to itself.',
    ]) {
      NOT_READ(line);
    }
  });

  test('the line names the feature the engine lacks (D-068)', () => {
    const line = 'Whenever you roll one or more dice, draw a card.';
    const missing = withoutFeature('trigger:rollsDice', line, 'enchantment');
    expect(missing, line).toMatchObject({ reason: 'notRunnable' });
    expect(missing.needs).toContain('trigger:rollsDice');
    expect(DECLARED_NEEDS).toContain('trigger:rollsDice');
  });
});

describe('"If you would roll one or more dice, instead roll that many dice plus one and ignore the lowest roll." (CR 614.1a, 706.6)', () => {
  const LINE =
    'If you would roll one or more dice, instead roll that many dice plus one and ignore the lowest roll.';

  test('the real ability of Barbarian Class', () => {
    expect(readAll(LINE, 'enchantment').abilities).toEqual([
      { kind: 'replacement', replacement: { kind: 'rollDiceExtraIgnoreLowest' } },
    ]);
  });

  test('the near misses are not read', () => {
    for (const line of [
      'If you would roll one or more dice, roll that many dice plus one and ignore the lowest roll.',
      'If you would roll one or more dice, instead roll that many dice plus two and ignore the lowest roll.',
      'If you would roll one or more dice, instead roll that many dice plus one and ignore the highest roll.',
      'If an opponent would roll one or more dice, instead roll that many dice plus one and ignore the lowest roll.',
      'If you would roll a die, instead roll two dice and ignore the lowest roll.',
    ]) {
      NOT_READ(line, 'enchantment');
    }
  });

  test('the line names the feature the engine lacks (D-068)', () => {
    const missing = withoutFeature('replacement:rollDiceExtraIgnoreLowest', LINE, 'enchantment');
    expect(missing).toMatchObject({ reason: 'notRunnable' });
    expect(missing.needs).toContain('replacement:rollDiceExtraIgnoreLowest');
    expect(DECLARED_NEEDS).toContain('replacement:rollDiceExtraIgnoreLowest');
  });
});

describe('"Whenever you roll one or more dice, target creature you control gets +2/+0 and gains menace until end of turn." (Barbarian Class)', () => {
  test('the trigger and its pump read together', () => {
    expect(
      readAll(
        'Whenever you roll one or more dice, target creature you control gets +2/+0 and gains menace until end of turn.',
        'enchantment',
      ).abilities,
    ).toMatchObject([{ kind: 'triggered', trigger: { kind: 'rollsDice', who: YOU.kind } }]);
  });
});
