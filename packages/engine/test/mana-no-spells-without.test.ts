// Powerstone (CR 106.6, 111.10): "This mana can't be spent to cast a nonartifact spell." The restriction
// kind noSpellsWithout, its validation and the preset that carries it.
import { describe, expect, test } from 'vitest';
import { TOKEN_PRESETS, validateAbility } from '../src/index';
import { restrictionAllows } from '../src/mana/index';

const ONLY: { kind: 'noSpellsWithout'; types: readonly string[] } = {
  kind: 'noSpellsWithout',
  types: ['artifact'],
};

function powerstoneMana() {
  const mana = TOKEN_PRESETS.Powerstone.abilities?.find((a) => a.kind === 'mana');
  if (mana?.kind !== 'mana') throw new Error('no mana ability');
  return mana;
}

describe('noSpellsWithout', () => {
  test('an artifact spell and any ability take the mana, a nonartifact spell does not', () => {
    expect(restrictionAllows(ONLY, { types: ['artifact'] })).toBe(true);
    expect(restrictionAllows(ONLY, { types: ['artifact', 'creature'] })).toBe(true);
    expect(restrictionAllows(ONLY, { types: ['creature'] })).toBe(false);
    expect(restrictionAllows(ONLY, { types: ['instant'] })).toBe(false);
    expect(restrictionAllows(ONLY, { ability: true })).toBe(true);
  });

  test('the Powerstone preset carries it on its mana ability and validates', () => {
    expect(TOKEN_PRESETS.Powerstone.name).toBe('Powerstone');
    const mana = powerstoneMana();
    expect(mana.spendOnly).toEqual({ noSpellsWithout: ['artifact'] });
    expect(validateAbility(mana)).toEqual([]);
  });

  test('it stands alone and needs a non-empty list of card types', () => {
    const mana = powerstoneMana();
    const withOnly = (spendOnly: object) => validateAbility({ ...mana, spendOnly } as never);
    expect(withOnly({ noSpellsWithout: ['artifact'], xCost: true })).not.toEqual([]);
    expect(withOnly({ noSpellsWithout: [] })).not.toEqual([]);
    expect(withOnly({ noSpellsWithout: ['nope'] })).not.toEqual([]);
  });
});
