// "Colorless spells you cast from your hand with mana value 7 or greater have \"Cascade, cascade.\"" (Zhulodok, Void Gorger): two `grantKeywordToSpells` of cascade whose filter names
// colorless spells cast from the hand with mana value 7 or more. Pins: CR 702.85a (Cascade: a triggered ability of the spell as it is cast), CR 202.3 (mana value of the spell),
// CR 601.2a (cast from the hand), CR 613.1f (an ability given to a spell). Cards are SYNTHETIC but for the real Forest and Island.
import { describe, expect, test } from 'vitest';
import { singleFace } from '../src/cards/fixtures/helpers';
import { type CardDefinition, validateCard } from '../src/index';
import { scenario } from '../src/testing/index';

const GORGER = 'SYNTHETIC Void Gorger';
const BIG = 'SYNTHETIC Colorless Seven';
const SMALL = 'SYNTHETIC Colorless Six';
const COLORED = 'SYNTHETIC Green Seven';

const grant = {
  kind: 'static' as const,
  static: {
    kind: 'grantKeywordToSpells' as const,
    what: {
      controller: 'you' as const,
      colorless: true as const,
      castFromHand: true as const,
      manaValue: { cmp: 'atLeast' as const, value: 7 },
    },
    keyword: { kind: 'cascade' as const },
  },
};
const gorger: CardDefinition = singleFace({
  name: GORGER,
  manaCost: ['3'],
  types: ['creature'],
  colors: [],
  colorIdentity: [],
  power: 3,
  toughness: 3,
  oracleText:
    'SYNTHETIC: colorless spells you cast from your hand with mana value 7 or greater have "Cascade, cascade."',
  abilities: [grant, grant],
});
const spell = (name: string, cost: string[], colors: ('G' | 'U')[]): CardDefinition =>
  singleFace({
    name,
    manaCost: cost,
    types: ['sorcery'],
    colors,
    colorIdentity: colors,
    oracleText: 'SYNTHETIC: a sorcery with no abilities.',
    spell: { effect: { kind: 'gainLife', player: { kind: 'you' }, amount: 1 } },
  });

const build = (cast: string, withGranter = true) => {
  const b = scenario()
    .define(gorger)
    .define(spell(BIG, ['7'], []))
    .define(spell(SMALL, ['6'], []))
    .define(spell(COLORED, ['6', 'G'], ['G']))
    .seat(0);
  return (withGranter ? b.battlefield(GORGER) : b)
    .hand(cast)
    .battlefield('Forest', 'Forest', 'Forest', 'Forest', 'Forest', 'Forest', 'Forest')
    .library('Island', 'Island', 'Island')
    .seat(1)
    .library('Island', 'Island')
    .at('precombatMain', { active: 0 })
    .build();
};

describe('Cascade, cascade given to colorless spells of mana value 7 or more cast from the hand', () => {
  test('the SYNTHETIC granter passes validateCard', () => {
    expect(validateCard(gorger)).toEqual([]);
  });

  test('a colorless spell of mana value 7 has two cascade triggers above it', () => {
    const g = build(BIG);
    g.act(0).cast(BIG, { pay: true });
    g.expect.stack([`${BIG} (ability)`, `${BIG} (ability)`, BIG]);
  });

  test('a colorless spell of mana value 6 has none', () => {
    const g = build(SMALL);
    g.act(0).cast(SMALL, { pay: true });
    g.expect.stack([SMALL]);
  });

  test('a colored spell of mana value 7 has none', () => {
    const g = build(COLORED);
    g.act(0).cast(COLORED, { pay: true });
    g.expect.stack([COLORED]);
  });

  test('without the permanent there is none', () => {
    const g = build(BIG, false);
    g.act(0).cast(BIG, { pay: true });
    g.expect.stack([BIG]);
  });
});
