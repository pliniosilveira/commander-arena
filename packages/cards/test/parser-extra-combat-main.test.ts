// "After this main phase, there is an additional combat phase followed by an additional main phase" (Seize the Day; CR 500.8, 505.1a).
// The engine runs the same node in packages/engine/test/scenario-xx-extra-combat-main.test.ts. SYNTHETIC wording of a sorcery.
import { describe, expect, test } from 'vitest';
import { read, readAll } from './parser-p5-helpers';

const TEXT =
  'You gain 1 life. After this main phase, there is an additional combat phase followed by an additional main phase.';

describe('an additional combat phase followed by an additional main phase', () => {
  test('a sorcery reads it as extraCombat with thenMain', () => {
    expect(read(TEXT, 'sorcery').unparsed).toEqual([]);
    const spell = readAll(TEXT, 'sorcery').spell;
    const effects = spell?.effect?.kind === 'sequence' ? spell.effect.effects : [];
    expect(effects[1]).toEqual({ kind: 'extraCombat', thenMain: true });
  });
});
