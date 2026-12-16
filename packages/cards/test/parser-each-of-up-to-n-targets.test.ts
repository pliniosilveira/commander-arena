// "each of up to three targets" (Jaya's Immolating Inferno, CR 115.1, 115.4, 601.2c): one slot of any target with none to N targets, each dealt the damage. The line is the real
// Oracle text of the acceptance card of the golden corpus (name replaced by ~); the siblings over other numbers are SYNTHETIC and the near misses are what the grammar must not read.
// The engine runs what is lowered in convert-grammar-engine-jaya.test.ts.
import { describe, expect, test } from 'vitest';
import { dropped, read, readAll } from './parser-p5-helpers';

const T1 = { kind: 'target', id: 't1' } as const;

const spellOf = (text: string, type: 'instant' | 'sorcery' = 'sorcery') => {
  const spell = readAll(text, type).spell;
  if (spell === null || spell === undefined) throw new Error(`"${text}" has no spell`);
  return spell;
};

describe('"each of up to three targets" (Jaya\'s Immolating Inferno, CR 115.1, 601.2c)', () => {
  test('the real line: one slot of any target, none to three, each dealt X damage', () => {
    expect(spellOf('~ deals X damage to each of up to three targets.')).toEqual({
      targets: [{ id: 't1', what: { kind: 'anyTarget' }, min: 0, max: 3 }],
      effect: { kind: 'dealDamage', amount: { kind: 'x' }, to: T1 },
      x: true,
    });
  });

  test.each([
    ['~ deals 2 damage to each of up to two targets.', 2, 2],
    ['~ deals 4 damage to each of up to five targets.', 4, 5],
  ])('a sibling over another number (SYNTHETIC): %s', (text, amount, max) => {
    const spell = spellOf(text);
    expect(spell.targets).toEqual([{ id: 't1', what: { kind: 'anyTarget' }, min: 0, max }]);
    expect(spell.effect).toEqual({ kind: 'dealDamage', amount, to: T1 });
  });

  test.each([
    '~ deals X damage to each of up to one target.',
    '~ deals X damage to each of up to three target.',
    '~ deals X damage to each of up to three other targets you control.',
    '~ deals X damage to each of up to three targets you control.',
    '~ deals X damage to each of up to three creatures.',
    '~ deals X damage to each of three targets.',
    '~ deals X damage to each of up to targets.',
  ])('another wording is dropped, never half read: %s', (text) => {
    expect(read(text, 'sorcery').spell).toBeNull();
    expect(dropped(text, 'sorcery').reason).toBe('unrecognised');
  });
});
