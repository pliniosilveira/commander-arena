// Group A of the Eldrazi Incursion deck (issue 115): the mana restrictions `spendOnly.colorless` with `subtypes` and `abilitiesOfPermanents` (Eldrazi Temple; CR 106.6, 105.2c, 109.2)
// and `spendOnly.devoid` (Corrupted Crossroads; CR 106.6, 702.114a).
// The plays through applyAction are in packages/cards/test/convert-grammar-engine-eldrazi-incursion-a.test.ts.
import { describe, expect, test } from 'vitest';
import { type CardDefinition, syntheticCard, validateCard } from '../src/index';
import { restrictionAllows } from '../src/mana';

const withMana = (spendOnly: unknown): CardDefinition => {
  const card = syntheticCard('SYNTHETIC Plain Zombie');
  const [face] = card.faces;
  if (face === undefined) throw new Error('no face');
  const ability = {
    kind: 'mana',
    cost: [{ kind: 'tap' }],
    production: { kind: 'fixed', mana: ['C', 'C'] },
    spendOnly,
  };
  return { ...card, faces: [{ ...face, abilities: [ability] }] } as never;
};
const messages = (card: CardDefinition) => validateCard(card).map((i) => i.message);

describe('validateCard: colorless spells of a subtype and the abilities of colorless permanents', () => {
  test('accepts colorless with subtypes, and with the abilities of permanents', () => {
    expect(messages(withMana({ colorless: true, subtypes: ['Eldrazi'] }))).toEqual([]);
    expect(
      messages(
        withMana({
          colorless: true,
          subtypes: ['Eldrazi'],
          alsoAbilities: true,
          abilitiesOfPermanents: true,
        }),
      ),
    ).toEqual([]);
  });

  test('refuses the abilities without subtypes, a card type with colorless, and abilitiesOfPermanents without alsoAbilities', () => {
    expect(messages(withMana({ colorless: true, alsoAbilities: true })).join(' | ')).toContain(
      'colorless names nothing else',
    );
    expect(
      messages(withMana({ colorless: true, subtypes: ['Eldrazi'], types: ['creature'] })).join(
        ' | ',
      ),
    ).toContain('colorless names nothing else');
    expect(
      messages(withMana({ subtypes: ['Eldrazi'], abilitiesOfPermanents: true })).join(' | '),
    ).toContain('abilitiesOfPermanents needs alsoAbilities');
    expect(
      messages(
        withMana({ subtypes: ['Eldrazi'], alsoAbilities: true, abilitiesOfPermanents: false }),
      ).join(' | '),
    ).toContain('must be true');
  });
});

describe('restrictionAllows: colorless Eldrazi spells or abilities of colorless Eldrazi', () => {
  const temple = {
    kind: 'spellMatch',
    subtypes: ['Eldrazi'],
    alsoAbilities: true,
    colorless: true,
    abilitiesOfPermanents: true,
  } as const;
  const source = (colors: readonly string[], onBattlefield: boolean, subtypes = ['Eldrazi']) => ({
    ability: true as const,
    source: { types: ['creature'], subtypes, colors, onBattlefield },
  });

  test('a colorless Eldrazi spell, not a colored one nor a colorless spell of another type', () => {
    expect(
      restrictionAllows(temple, { types: ['creature'], subtypes: ['Eldrazi'], colors: [] }),
    ).toBe(true);
    expect(
      restrictionAllows(temple, { types: ['creature'], subtypes: ['Eldrazi'], colors: ['G'] }),
    ).toBe(false);
    expect(restrictionAllows(temple, { types: ['artifact'], subtypes: [], colors: [] })).toBe(
      false,
    );
  });

  test('the ability of a colorless Eldrazi permanent, not of a colored one, of a card off the battlefield, or of a source that does not say', () => {
    expect(restrictionAllows(temple, source([], true))).toBe(true);
    expect(restrictionAllows(temple, source(['B'], true))).toBe(false);
    expect(restrictionAllows(temple, source([], false))).toBe(false);
    expect(restrictionAllows(temple, source([], true, ['Golem']))).toBe(false);
    expect(restrictionAllows(temple, { ability: true })).toBe(false);
  });

  test('without abilitiesOfPermanents (an Elemental source, D-151) a card off the battlefield still counts', () => {
    const sources = { kind: 'spellMatch', subtypes: ['Elemental'], alsoAbilities: true } as const;
    expect(restrictionAllows(sources, source(['R'], false, ['Elemental']))).toBe(true);
  });
});

describe('the restriction to a spell with devoid', () => {
  test('validateCard accepts it alone and refuses it with anything else', () => {
    expect(messages(withMana({ devoid: true }))).toEqual([]);
    expect(messages(withMana({ devoid: true, colorless: true })).join(' | ')).toContain(
      'devoid names nothing else',
    );
    expect(messages(withMana({ devoid: false })).join(' | ')).toContain('must be true');
  });

  test('restrictionAllows: a spell with devoid, not a colorless spell without it, never an ability', () => {
    const devoid = { kind: 'spellMatch', devoid: true } as const;
    expect(restrictionAllows(devoid, { types: ['creature'], colors: [], devoid: true })).toBe(true);
    expect(restrictionAllows(devoid, { types: ['artifact'], colors: [], devoid: false })).toBe(
      false,
    );
    expect(restrictionAllows(devoid, { types: ['creature'], colors: ['G'] })).toBe(false);
    expect(
      restrictionAllows(devoid, {
        ability: true,
        source: { types: ['creature'], subtypes: [], colors: [], onBattlefield: true },
      }),
    ).toBe(false);
  });
});
