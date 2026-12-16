// The Judith deck (issue 948), damage group: the real lines of End the Festivities, Fear, Fire, Foes! and Crackle with Power read through the whole pipeline, and near misses the grammar
// must not read. The engine runs what is lowered in convert-grammar-engine-judith-damage.test.ts.
import { describe, expect, test } from 'vitest';
import { read } from './parser-p5-helpers';

const NOT_READ = (text: string) => {
  const parsed = read(text, 'sorcery');
  expect(parsed.spell ?? null, text).toBeNull();
  expect(parsed.unparsed, text).toHaveLength(1);
};

describe('End the Festivities: "each opponent and each creature and planeswalker they control"', () => {
  test('the real line: damage to each opponent and to the creatures and planeswalkers every opponent controls', () => {
    const parsed = read(
      '~ deals 1 damage to each opponent and each creature and planeswalker they control.',
      'sorcery',
    );
    expect(parsed.unparsed).toEqual([]);
    expect(JSON.stringify(parsed.spell)).toContain('"eachOpponent"');
    expect(JSON.stringify(parsed.spell)).toContain('"opponent"');
    expect(JSON.stringify(parsed.spell)).toContain('"planeswalker"');
  });

  test.each([
    '~ deals 1 damage to each player and each creature and planeswalker they control.',
    '~ deals 1 damage to target player and each creature and planeswalker they control.',
  ])('near miss (SYNTHETIC): %s', NOT_READ);
});

describe('Fear, Fire, Foes!: "each other creature with the same controller"', () => {
  const TEXT =
    "Damage can't be prevented this turn. ~ deals X damage to target creature and 1 damage to each other creature with the same controller.";

  test('the real text: the group is the other creatures of the controller of the target, the target left out', () => {
    const parsed = read(TEXT, 'sorcery');
    expect(parsed.unparsed).toEqual([]);
    const json = JSON.stringify(parsed.spell);
    expect(json).toContain(
      '"controlledBy":{"kind":"controllerOf","of":{"kind":"target","id":"t1"}}',
    );
    expect(json).toContain('"except":{"kind":"target","id":"t1"}');
  });

  test.each([
    '~ deals 1 damage to each other creature with the same controller.',
    '~ deals X damage to target creature and 1 damage to each creature with the same controller.',
    '~ deals X damage to target creature and 1 damage to each other creature with the same owner.',
  ])('near miss (SYNTHETIC), no target before it or no "other": %s', NOT_READ);
});

describe('Crackle with Power: "five times X damage to each of up to X targets"', () => {
  test('the real line: a slot of up to X targets of any kind, and five times X damage to each', () => {
    const parsed = read('~ deals five times X damage to each of up to X targets.', 'sorcery');
    expect(parsed.unparsed).toEqual([]);
    expect(parsed.spell?.targets).toEqual([
      { id: 't1', what: { kind: 'anyTarget' }, countX: true, min: 0 },
    ]);
    expect(JSON.stringify(parsed.spell?.effect)).toContain(
      '"amount":{"kind":"multiple","factor":5,"of":{"kind":"x"}}',
    );
  });

  test.each([
    '~ deals five times X damage to each of up to two targets you control.',
    '~ deals one times X damage to each of up to X targets.',
    '~ deals five times Y damage to each of up to X targets.',
  ])('near miss (SYNTHETIC): %s', NOT_READ);
});
