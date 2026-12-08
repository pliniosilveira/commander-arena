// The mana group of the From Cute to Brute deck, read through the grammar only (no fixture override): the devotion bonus, the conditional life of a mana ability, the mana that can be
// spent on a creature spell of the chosen type or a legendary creature spell, and the triggered mana ability that adds "one additional mana". The names are SYNTHETIC test names; the
// lines are the rules text the grammar must read.
import { describe, expect, test } from 'vitest';
import { parsed, parseOnly } from './convert-grammar-helpers';
import { syntheticCard } from './convert-helpers';

const abilitiesOf = (name: string, typeLine: string, text: string, extra = {}) =>
  parsed(name, typeLine, text, extra).faces[0]?.abilities ?? [];

describe('"Your devotion to each color and each combination of colors is increased by one."', () => {
  test('is the static devotionBonus of its controller', () => {
    const abilities = abilitiesOf(
      'SYNTHETIC Devotion Reader',
      'Legendary Artifact',
      'Your devotion to each color and each combination of colors is increased by one.',
    );
    expect(abilities).toEqual([{ kind: 'static', static: { kind: 'devotionBonus', amount: 1 } }]);
  });
});

describe('"{T}: Add one mana of any color. If you control a God, a Demigod, or a legendary enchantment, you gain 1 life."', () => {
  const abilities = abilitiesOf(
    'SYNTHETIC Pantheon Reader',
    'Artifact',
    '{T}: Add one mana of any color. If you control a God, a Demigod, or a legendary enchantment, you gain 1 life.',
  );

  test('is one mana ability with a conditional life gain', () => {
    expect(abilities).toHaveLength(1);
    expect(abilities[0]).toMatchObject({
      kind: 'mana',
      cost: [{ kind: 'tap' }],
      production: { kind: 'anyColor' },
      also: [
        {
          kind: 'conditional',
          effect: { kind: 'gainLife', player: { kind: 'you' }, amount: 1 },
        },
      ],
    });
  });

  test('the condition is any of the three kinds', () => {
    const ability = abilities[0];
    if (ability?.kind !== 'mana') throw new Error('not a mana ability');
    const [also] = ability.also ?? [];
    if (also?.kind !== 'conditional') throw new Error('not conditional');
    expect(also.condition).toEqual({
      kind: 'or',
      terms: [
        { kind: 'controlsAtLeast', filter: { subtypes: ['God'] }, count: 1 },
        { kind: 'controlsAtLeast', filter: { subtypes: ['Demigod'] }, count: 1 },
        {
          kind: 'controlsAtLeast',
          filter: { types: ['enchantment'], supertypes: ['legendary'] },
          count: 1,
        },
      ],
    });
  });

  test.each([
    '{T}: Add {G}. If you control a God, draw a card.',
    '{T}: Add {G}. If you control a God, you lose 1 life.',
    '{T}: Add {G}. If you control a God, a Demigod, a Dragon, or a legendary enchantment, you gain 1 life.',
  ])('another test or effect on a later sentence stays unsupported: %s', (text) => {
    const imported = parseOnly(
      syntheticCard({
        name: 'SYNTHETIC Unread Reader',
        typeLine: 'Artifact',
        oracleText: text,
        manaCost: '{1}',
      }),
    );
    expect(imported.support.status).toBe('unsupported');
  });
});

describe('"Spend this mana only to cast a creature spell of the chosen type or a legendary creature spell."', () => {
  test('is a spendOnly of the chosen type or a legendary creature spell', () => {
    const abilities = abilitiesOf(
      'SYNTHETIC Crest Reader',
      'Legendary Artifact',
      'As ~ enters, choose a creature type.\n{T}: Add {G}. Spend this mana only to cast a creature spell of the chosen type or a legendary creature spell.',
    );
    expect(abilities).toContainEqual({
      kind: 'mana',
      cost: [{ kind: 'tap' }],
      production: { kind: 'fixed', mana: ['G'] },
      spendOnly: { types: ['creature'], chosenType: true, orLegendary: true },
    });
  });
});

describe('"Whenever you tap a nonland permanent for mana, add one additional mana of any type that permanent produced."', () => {
  test('reads as the triggered mana ability of one mana of a type the permanent produced', () => {
    const abilities = abilitiesOf(
      'SYNTHETIC Doubler Reader',
      'Legendary Creature — Human Artificer',
      'Whenever you tap a nonland permanent for mana, add one additional mana of any type that permanent produced.',
      { power: '2', toughness: '2' },
    );
    expect(abilities).toHaveLength(1);
    expect(abilities[0]).toMatchObject({
      kind: 'triggered',
      trigger: { kind: 'tappedForMana' },
      effect: { kind: 'addMana' },
    });
  });

  test('says the same as the wording without "additional"', () => {
    const extra = { power: '2', toughness: '2' };
    const withWord = abilitiesOf(
      'SYNTHETIC Doubler Reader',
      'Legendary Creature — Human Artificer',
      'Whenever you tap a nonland permanent for mana, add one additional mana of any type that permanent produced.',
      extra,
    );
    const without = abilitiesOf(
      'SYNTHETIC Doubler Reader',
      'Legendary Creature — Human Artificer',
      'Whenever you tap a nonland permanent for mana, add one mana of any type that permanent produced.',
      extra,
    );
    expect(withWord).toEqual(without);
  });
});
