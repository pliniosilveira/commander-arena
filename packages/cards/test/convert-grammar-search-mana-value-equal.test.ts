// "Search your library for a creature card with mana value equal to 1 plus the sacrificed creature's mana value" (the Birthing Pod family), SYNTHETIC cards with the real wording.
// Pins (read from the CR text): CR 701.23 and 701.23b (search, a stated quality may find nothing), CR 202.3 (mana value, an exact match), CR 107.3c, CR 608.2h and 113.7a (the
// sacrificed creature as it last was), CR 701.24 (shuffle).
import { type CardDefinition, validateCard } from '@commander-arena/engine';
import { type ScenarioGame, scenario } from '@commander-arena/engine/testing';
import { describe, expect, test } from 'vitest';
import { parsed, parseOnly, spellCard } from './convert-grammar-helpers';
import { syntheticCard } from './convert-helpers';
import { dropped } from './parser-p5-helpers';

const vanilla = (name: string, mana: string) =>
  parsed(`SYNTHETIC Parsed ${name}`, 'Creature — Beast', '', {
    manaCost: mana,
    colors: ['G'],
    power: '1',
    toughness: '1',
  });
const TWO = vanilla('Two', '{1}{G}'); // mana value 2
const THREE = vanilla('Three', '{2}{G}'); // mana value 3
const FOUR = vanilla('Four', '{3}{G}'); // mana value 4
const FILLER = Array.from({ length: 6 }, () => 'Forest');

const PLUS_ONE = parsed(
  'SYNTHETIC Parsed Plus One',
  'Sorcery',
  "As an additional cost to cast this spell, sacrifice a creature.\nSearch your library for a creature card with mana value equal to 1 plus the sacrificed creature's mana value, put that card onto the battlefield, then shuffle.",
  { manaCost: '{G}', colors: ['G'] },
);
const SAME = parsed(
  'SYNTHETIC Parsed Same Value',
  'Sorcery',
  "As an additional cost to cast this spell, sacrifice a creature.\nSearch your library for a creature card with mana value equal to the sacrificed creature's mana value, put that card onto the battlefield, then shuffle.",
  { manaCost: '{G}', colors: ['G'] },
);

describe('the cards are valid and lower to an exact limit', () => {
  test('validateCard', () => {
    expect(validateCard(PLUS_ONE as CardDefinition)).toEqual([]);
    expect(validateCard(SAME as CardDefinition)).toEqual([]);
  });

  test('1 plus the sacrificed creature’s mana value, exactly', () => {
    expect(PLUS_ONE.faces[0]?.spell?.effect).toMatchObject({
      kind: 'search',
      filter: {
        types: ['creature'],
        manaValueExact: true,
        manaValueAtMost: {
          kind: 'sum',
          of: [1, { kind: 'manaValueOf', of: { kind: 'sacrificedCost' } }],
        },
      },
      destinations: [{ zone: 'battlefield', count: 1 }],
      shuffle: true,
    });
  });

  test('the mana value of the sacrificed creature alone', () => {
    expect(SAME.faces[0]?.spell?.effect).toMatchObject({
      kind: 'search',
      filter: {
        manaValueExact: true,
        manaValueAtMost: { kind: 'manaValueOf', of: { kind: 'sacrificedCost' } },
      },
    });
  });
});

describe('the activated forms of the Birthing Pod cards are read (SYNTHETIC cards)', () => {
  test.each([
    [
      'Artifact',
      "{2}, {T}, Sacrifice another artifact: Search your library for an artifact card with mana value equal to 1 plus the sacrificed artifact's mana value, put that card onto the battlefield, then shuffle. Activate only as a sorcery.",
    ],
    [
      'Artifact',
      "{1}{G}, {T}, Sacrifice a creature: Search your library for a creature card with mana value equal to 1 plus the sacrificed creature's mana value, put that card onto the battlefield, then shuffle. Activate only as a sorcery.",
    ],
  ])('%s: %s', (type, text) => {
    const imported = parseOnly(
      syntheticCard({ name: 'SYNTHETIC Pod', typeLine: type, manaCost: '{3}', oracleText: text }),
    );
    expect(imported.support.status).toBe('supported');
    expect(imported.support.unparsed).toEqual([]);
  });
});

describe('wordings that stay unread are dropped whole', () => {
  test.each([
    // The amount is not one the grammar reads.
    'As an additional cost to cast this spell, sacrifice a creature.\nSearch your library for a creature card with mana value equal to the moon, put that card onto the battlefield, then shuffle.',
    // Several cards: an exact limit is read for one.
    "As an additional cost to cast this spell, sacrifice a creature.\nSearch your library for up to two creature cards with mana value equal to the sacrificed creature's mana value, put them onto the battlefield, then shuffle.",
  ])('%s', (text) => {
    expect(dropped(text, 'sorcery'), text).toBeDefined();
  });
});

test('without a sacrifice there is no sacrificed creature: the card is not supported', () => {
  const imported = parseOnly(
    spellCard(
      'SYNTHETIC No Sacrifice',
      "Search your library for a creature card with mana value equal to 1 plus the sacrificed creature's mana value, put that card onto the battlefield, then shuffle.",
      { type: 'Sorcery', manaCost: '{1}{G}' },
    ),
  );
  expect(imported.support.status).toBe('unsupported');
});

/** Whether the engine takes this library card as the card the search finds (it rejects one the filter does not name). */
const pickable = (g: ScenarioGame, name: string) => {
  const card = g.find({ name, zone: 'library', seat: 0 })[0];
  if (card === undefined) throw new Error(`${name} is not in the library`);
  return g.act(0).try.action({ kind: 'chooseCards', objects: [card.id] }).ok;
};

describe('the search is played', () => {
  const game = (spell: CardDefinition, sacrifice: CardDefinition, library: CardDefinition[]) =>
    scenario()
      .define(spell)
      .define(TWO)
      .define(THREE)
      .define(FOUR)
      .seat(0)
      .hand(spell.name)
      .battlefield('Forest')
      .battlefield(sacrifice.name)
      .library(...library.map((c) => c.name), ...FILLER)
      .seat(1)
      .library(...FILLER)
      .at('precombatMain', { active: 0 })
      .build();

  test('sacrificing mana value 2 finds mana value 3 and nothing smaller or larger (CR 202.3)', () => {
    const g = game(PLUS_ONE, TWO, [FOUR, TWO, THREE]);
    g.act(0).cast(PLUS_ONE.name, { pay: true });
    g.passAll();
    expect(pickable(g, FOUR.name)).toBe(false);
    expect(pickable(g, TWO.name)).toBe(false);
    g.act(0).chooseCards(THREE.name);
    g.passAll();
    g.expect.zone(TWO.name, 'graveyard', { seat: 0 });
    g.expect.zone(THREE.name, 'battlefield', { seat: 0 });
    g.expect.zone(FOUR.name, 'library', { seat: 0 });
    g.expect.invariants();
  });

  test('the same value: sacrificing mana value 2 finds mana value 2 only', () => {
    const g = game(SAME, TWO, [THREE, FOUR]);
    g.act(0).cast(SAME.name, { pay: true });
    g.passAll();
    expect(pickable(g, THREE.name)).toBe(false);
    expect(pickable(g, FOUR.name)).toBe(false);
  });

  test('nothing of that mana value in the library: the search finds nothing (CR 701.23b)', () => {
    const g = game(PLUS_ONE, TWO, [FOUR, TWO]);
    g.act(0).cast(PLUS_ONE.name, { pay: true });
    g.passAll();
    g.expect.zone(FOUR.name, 'library', { seat: 0 });
    g.expect.zone(TWO.name, 'library', { seat: 0 });
    g.expect.invariants();
  });
});
