/**
 * The words of "Whenever another creature dealt damage this turn by a Spider you controlled dies" (Shelob, Child of Ungoliant; `ObjectFilter.dealtDamageThisTurnBy`, CR 120.3, 113.7a),
 * from a SYNTHETIC trigger written here. No DOM.
 */
import type { Trigger } from '@commander-arena/engine';
import { describe, expect, test } from 'vitest';
import { triggerWording } from '../src/game/trigger-text';

const dies = (subtype: string): Trigger => ({
  kind: 'dies',
  what: {
    types: ['creature'],
    other: true,
    dealtDamageThisTurnBy: { subtypes: [subtype], controller: 'you' },
  },
});

describe('a creature dealt damage this turn by a kind of source you controlled', () => {
  test('the trigger says the kind and that you controlled it', () => {
    const text = triggerWording(dies('Spider'), { self: 'SYNTHETIC Brood Matron' }) ?? '';
    expect(text).toContain('dealt damage this turn by a Spider you controlled');
    expect(text).toContain('dies');
  });

  test('"an" before a vowel', () => {
    const text = triggerWording(dies('Elf'), { self: 'SYNTHETIC Brood Matron' }) ?? '';
    expect(text).toContain('by an Elf you controlled');
  });
});
