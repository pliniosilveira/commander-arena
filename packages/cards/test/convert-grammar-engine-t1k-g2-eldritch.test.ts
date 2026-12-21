// Eldritch Evolution (top-1000 group G2), read from its real Oracle text and run by the engine: "As an additional cost to cast this spell, sacrifice a creature. Search your library for a
// creature card with mana value X or less, where X is 2 plus the sacrificed creature's mana value. Put that card onto the battlefield, then shuffle. Exile Eldritch Evolution."
// The X of the noun is the sentence's own definition, not an X announced for the spell (the card has no {X}).
// Pins (read from the CR text): CR 107.3c (the text defines X), CR 601.2b-h (the sacrifice is an additional cost), CR 701.23 and 701.23b (search, a stated quality may find nothing),
// CR 608.2h and 113.7a (the spell reads the creature it sacrificed as it last was), CR 202.3 (mana value), CR 701.24 (shuffle).
import { type CardDefinition, validateCard } from '@commander-arena/engine';
import { type ScenarioGame, scenario } from '@commander-arena/engine/testing';
import { describe, expect, test } from 'vitest';
import { real } from './agatha-helpers';
import { parsed, parseOnly, spellCard } from './convert-grammar-helpers';
import { dropped, readAll } from './parser-p5-helpers';

const EVOLUTION = real('Eldritch Evolution');
const vanilla = (name: string, mana: string, color: 'G' | 'W') =>
  parsed(`SYNTHETIC Parsed ${name}`, 'Creature — Beast', '', {
    manaCost: mana,
    colors: [color],
    power: '1',
    toughness: '1',
  });
const ZERO = vanilla('Zero', '{0}', 'G'); // mana value 0
const TWO = vanilla('Two', '{1}{G}', 'G'); // mana value 2
const FOUR = vanilla('Four', '{3}{G}', 'G'); // mana value 4
const FIVE = vanilla('Five', '{4}{G}', 'G'); // mana value 5
const SIX = vanilla('Six', '{5}{G}', 'G'); // mana value 6
const FILLER = Array.from({ length: 6 }, () => 'Forest');

describe('the card is valid', () => {
  test('validateCard', () => {
    expect(validateCard(EVOLUTION as CardDefinition)).toEqual([]);
  });

  test('the parsed spell: the sacrifice cost, the search with the defined limit, the exile', () => {
    const face = EVOLUTION.faces[0];
    expect(face?.additionalCosts).toMatchObject([{ kind: 'sacrifice' }]);
    expect(face?.spell?.effect).toMatchObject({
      kind: 'sequence',
      effects: [
        {
          kind: 'search',
          player: { kind: 'you' },
          filter: {
            types: ['creature'],
            manaValueAtMost: {
              kind: 'sum',
              of: [2, { kind: 'manaValueOf', of: { kind: 'sacrificedCost' } }],
            },
          },
          destinations: [{ zone: 'battlefield', count: 1 }],
          shuffle: true,
        },
        { kind: 'exile', objects: { kind: 'thisSpell' } },
      ],
    });
  });
});

describe('the grammar reads the definition of X after the noun and nothing near it (SYNTHETIC lines)', () => {
  test('a limit another sentence would define is not read', () => {
    for (const text of [
      // No "mana value X or less" in the noun: there is no X to define.
      "As an additional cost to cast this spell, sacrifice a creature.\nSearch your library for a creature card, where X is 2 plus the sacrificed creature's mana value. Put that card onto the battlefield, then shuffle.",
      // Not an amount the grammar reads.
      'As an additional cost to cast this spell, sacrifice a creature.\nSearch your library for a creature card with mana value X or less, where X is the moon. Put that card onto the battlefield, then shuffle.',
    ]) {
      expect(dropped(text, 'sorcery'), text).toBeDefined();
    }
  });

  test('without a sacrifice there is no sacrificed creature: the card is not supported', () => {
    const imported = parseOnly(
      spellCard(
        'SYNTHETIC No Sacrifice',
        "Search your library for a creature card with mana value X or less, where X is 2 plus the sacrificed creature's mana value. Put that card onto the battlefield, then shuffle.",
        { type: 'Sorcery', manaCost: '{1}{G}' },
      ),
    );
    expect(imported.support.status).toBe('unsupported');
  });

  test('a spell with its own X still reads it as the announced X', () => {
    const [ability] = [
      readAll(
        'Search your library for a creature card with mana value X or less and put it onto the battlefield.',
        'sorcery',
      ).spell?.effect,
    ];
    expect(ability).toMatchObject({
      kind: 'search',
      filter: { manaValueAtMost: { kind: 'x' } },
    });
  });
});

/** Whether the engine takes this library card as the card the search finds (it rejects one the filter does not name). */
const pickable = (g: ScenarioGame, name: string) => {
  const card = g.find({ name, zone: 'library', seat: 0 })[0];
  if (card === undefined) throw new Error(`${name} is not in the library`);
  return g.act(0).try.action({ kind: 'chooseCards', objects: [card.id] }).ok;
};

describe('the limit may be the sacrificed creature’s mana value alone (SYNTHETIC)', () => {
  const PLAIN = parsed(
    'SYNTHETIC Parsed Plain Evolution',
    'Sorcery',
    "As an additional cost to cast this spell, sacrifice a creature.\nSearch your library for a creature card with mana value X or less, where X is the sacrificed creature's mana value. Put that card onto the battlefield, then shuffle.",
    { manaCost: '{G}', colors: ['G'] },
  );

  test('the lowering is the mana value of the sacrificed creature', () => {
    expect(PLAIN.faces[0]?.spell?.effect).toMatchObject({
      kind: 'search',
      filter: { manaValueAtMost: { kind: 'manaValueOf', of: { kind: 'sacrificedCost' } } },
    });
    expect(validateCard(PLAIN as CardDefinition)).toEqual([]);
  });

  test('a mana value 2 creature sacrificed finds mana value 2 and not 4', () => {
    const g = scenario()
      .define(PLAIN)
      .define(TWO)
      .define(FOUR)
      .seat(0)
      .hand(PLAIN.name)
      .battlefield('Forest')
      .battlefield(TWO.name)
      .library(FOUR.name, TWO.name, ...FILLER)
      .seat(1)
      .library(...FILLER)
      .at('precombatMain', { active: 0 })
      .build();
    g.act(0).cast(PLAIN.name, { pay: true });
    g.passAll();
    expect(pickable(g, FOUR.name)).toBe(false);
    g.act(0).chooseCards(TWO.name);
    g.passAll();
    g.expect.zone(TWO.name, 'battlefield', { seat: 0 });
  });
});

describe('Eldritch Evolution is played', () => {
  const game = (sacrifice: CardDefinition, library: CardDefinition[], seats: 2 | 3 = 2) => {
    let b = scenario({ seats })
      .define(EVOLUTION)
      .define(ZERO)
      .define(TWO)
      .define(FOUR)
      .define(FIVE)
      .define(SIX)
      .seat(0)
      .hand(EVOLUTION.name)
      .battlefield('Forest', 'Forest', 'Forest')
      .battlefield(sacrifice.name)
      .library(...library.map((c) => c.name), ...FILLER)
      .seat(1)
      .library(...FILLER);
    if (seats === 3) b = b.seat(2).library(...FILLER);
    return b.at('precombatMain', { active: 0 }).build();
  };

  test.each([2, 3] as const)(
    'at %i seats, sacrificing a mana value 2 creature finds one of mana value 4 or less (X is 2 + 2)',
    (seats) => {
      const g = game(TWO, [SIX, FIVE, FOUR], seats);
      g.act(0).cast(EVOLUTION.name, { pay: true });
      g.passAll();
      g.act(0).chooseCards(FOUR.name);
      g.passAll();
      g.expect.zone(TWO.name, 'graveyard', { seat: 0 });
      g.expect.zone(FOUR.name, 'battlefield', { seat: 0 });
      g.expect.zone(FIVE.name, 'library', { seat: 0 });
      g.expect.zone(SIX.name, 'library', { seat: 0 });
      // The spell ends in exile, not the graveyard.
      g.expect.zone(EVOLUTION.name, 'exile', { seat: 0 });
      g.expect.noObject(EVOLUTION.name, { zone: 'graveyard' });
      g.expect.invariants();
    },
  );

  test('a card above the limit is not a choice (CR 202.3)', () => {
    const g = game(TWO, [FIVE, FOUR]);
    g.act(0).cast(EVOLUTION.name, { pay: true });
    g.passAll();
    expect(pickable(g, FIVE.name)).toBe(false);
  });

  test('sacrificing a mana value 0 creature finds only up to mana value 2', () => {
    const g = game(ZERO, [FOUR, TWO]);
    g.act(0).cast(EVOLUTION.name, { pay: true });
    g.passAll();
    expect(pickable(g, FOUR.name)).toBe(false);
    g.act(0).chooseCards(TWO.name);
    g.passAll();
    g.expect.zone(TWO.name, 'battlefield', { seat: 0 });
  });

  test('a bigger sacrifice raises the limit: mana value 4 finds mana value 6', () => {
    const g = game(FOUR, [SIX]);
    g.act(0).cast(EVOLUTION.name, { pay: true });
    g.passAll();
    g.act(0).chooseCards(SIX.name);
    g.passAll();
    g.expect.zone(SIX.name, 'battlefield', { seat: 0 });
  });

  test('the search may find nothing (CR 701.23b) and the spell is still exiled', () => {
    const g = game(ZERO, [SIX]);
    g.act(0).cast(EVOLUTION.name, { pay: true });
    g.passAll();
    g.expect.zone(SIX.name, 'library', { seat: 0 });
    g.expect.zone(EVOLUTION.name, 'exile', { seat: 0 });
  });
});
