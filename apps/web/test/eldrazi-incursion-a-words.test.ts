// The words of the mana restrictions of group A of the Eldrazi Incursion deck (issue 115): Eldrazi Temple's "colorless Eldrazi spells or activate abilities of colorless Eldrazi"
// (CR 106.6, 105.2c, 109.2) and Corrupted Crossroads' "a spell with devoid" (CR 106.6, 702.114a), on the card and in the tooltip of the pool.
import type { ManaAbility } from '@commander-arena/engine';
import { describe, expect, test } from 'vitest';
import { manaRestrictionWording, restrictionWords } from '../src/game/angels-text';

describe('the words of the restrictions', () => {
  test('Eldrazi Temple', () => {
    const temple: ManaAbility = {
      kind: 'mana',
      cost: [{ kind: 'tap' }],
      production: { kind: 'fixed', mana: ['C', 'C'] },
      spendOnly: {
        subtypes: ['Eldrazi'],
        colorless: true,
        alsoAbilities: true,
        abilitiesOfPermanents: true,
      },
    };
    expect(manaRestrictionWording(temple)).toBe(
      '{T}: Add {C}{C}. Spend this mana only to cast colorless Eldrazi spells or activate abilities of colorless Eldrazi',
    );
    expect(
      restrictionWords({
        kind: 'spellMatch',
        subtypes: ['Eldrazi'],
        alsoAbilities: true,
        colorless: true,
        abilitiesOfPermanents: true,
      }),
    ).toBe(
      'Spend only to cast colorless Eldrazi spells or activate abilities of colorless Eldrazi',
    );
  });

  test('Corrupted Crossroads', () => {
    const crossroads: ManaAbility = {
      kind: 'mana',
      cost: [{ kind: 'tap' }, { kind: 'payLife', amount: 1 }],
      production: { kind: 'anyColor' },
      spendOnly: { devoid: true },
    };
    expect(manaRestrictionWording(crossroads)).toContain(
      'Spend this mana only to cast a spell with devoid',
    );
    expect(restrictionWords({ kind: 'spellMatch', devoid: true })).toBe(
      'Spend only to cast a spell with devoid',
    );
  });

  test('Obsidian Obelisk (CR 105.2b): a multicolored spell', () => {
    const obelisk: ManaAbility = {
      kind: 'mana',
      cost: [{ kind: 'tap' }],
      production: { kind: 'anyColor' },
      spendOnly: { multicolored: true },
    };
    expect(manaRestrictionWording(obelisk)).toBe(
      '{T}: Add one mana of any color. Spend this mana only to cast a multicolored spell',
    );
    expect(restrictionWords({ kind: 'spellMatch', multicolored: true })).toBe(
      'Spend only to cast a multicolored spell',
    );
  });
});
