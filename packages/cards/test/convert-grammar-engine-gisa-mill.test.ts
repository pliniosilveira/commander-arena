// Gisa and Geralf deck, mill group: "At the beginning of your first main phase, mill three cards. Then you may pay {1} and 3 life. If you do, put a card from among those cards into your hand."
// and "At the beginning of your upkeep, mill three cards. Then if your library has no cards in it, exile this enchantment and put five cards from your graveyard on top of your library in any
// order." The cards are SYNTHETIC (the names are made up; the wording is the Oracle text of the golden corpus). Each goes through the grammar with no override, is defined in an engine
// scenario and is played through applyAction. Pins: CR 701.17a (Mill), CR 608.2c (a later instruction reads what an earlier one did), CR 608.2d (the player chooses), CR 118.12 (pay
// "if you do"), CR 119.4 (pay life), CR 401.1 and 401.4 (a library; cards put on top arranged by their owner), CR 404.1 (graveyard), CR 603.4 is not used (no intervening if).
import { type CardDefinition, validateCard } from '@commander-arena/engine';
import { scenario } from '@commander-arena/engine/testing';
import { describe, expect, test } from 'vitest';
import { fromGoldenCard, type GoldenCard, importCard } from '../src/index';
import { NO_OVERRIDES } from './convert-grammar-helpers';

function golden(name: string, manaCost: string, oracleText: string, colors: string[]): GoldenCard {
  return {
    oracleId: null,
    name,
    layout: 'normal',
    colorIdentity: colors,
    edhrecRank: null,
    faces: [
      {
        name,
        manaCost,
        typeLine: 'Enchantment',
        oracleText,
        power: null,
        toughness: null,
        loyalty: null,
        defense: null,
        colors,
      },
    ],
    source: 'engine-fixture',
  } as GoldenCard;
}

function imported(card: GoldenCard): CardDefinition {
  const result = importCard(fromGoldenCard(card), undefined, NO_OVERRIDES);
  expect(result.support.unparsed, card.name).toEqual([]);
  expect(result.support.status, card.name).toBe('supported');
  return result.definition;
}

const RIPPLES = 'SYNTHETIC Ripples Like';
const STILLNESS = 'SYNTHETIC Stillness Like';

const ripples = imported(
  golden(
    RIPPLES,
    '{1}{B}',
    'At the beginning of your first main phase, mill three cards. Then you may pay {1} and 3 life. If you do, put a card from among those cards into your hand.',
    ['B'],
  ),
);
const stillness = imported(
  golden(
    STILLNESS,
    '{1}{U}',
    'At the beginning of your upkeep, mill three cards. Then if your library has no cards in it, exile this enchantment and put five cards from your graveyard on top of your library in any order.',
    ['U'],
  ),
);

const pendingOf = (g: { state: { pending: { kind: string } | null } }) => g.state.pending;

describe('mill three, then pay {1} and 3 life to put a card from among them into your hand', () => {
  const game = (life = 20, lands = 1) =>
    scenario()
      .define(ripples)
      .seat(0)
      .life(life)
      .battlefield(RIPPLES)
      .battlefield(...Array.from({ length: lands }, () => 'Plains'))
      .library('Island', 'Forest', 'Swamp', 'Mountain', 'Mountain')
      .seat(1)
      .library('Plains', 'Plains')
      .at('end', { active: 1, turn: 2 })
      .build();

  test('the nodes are valid', () => {
    expect(validateCard(ripples)).toEqual([]);
  });

  test('paying: three cards are milled and one of them is put into the hand; {1} and 3 life are paid', () => {
    const g = game();
    g.advanceTo('precombatMain', { turn: 'next' });
    g.expect.step('precombatMain', { active: 0, turn: 3 });
    g.passAll();
    expect(g.state.seats[0]?.graveyard).toHaveLength(3);
    // "You may pay": the offer, then the choice among the three cards milled (and not the card below them).
    const offer = pendingOf(g);
    expect(offer?.kind, JSON.stringify(offer)).toBe('confirmOptional');
    g.act(0).accept();
    if (g.state.pending?.kind === 'payMana') g.act(0).payAuto();
    const d = g.state.pending;
    if (d?.kind !== 'chooseCards') throw new Error(`expected chooseCards, got ${d?.kind}`);
    expect(d.legal).toHaveLength(3);
    expect(d.min).toBe(1);
    g.act(0).chooseCards(d.legal[0] as never);
    // One card was drawn in the draw step before the first main phase; the card taken is the second.
    expect(g.state.seats[0]?.hand).toHaveLength(2);
    expect(g.state.seats[0]?.graveyard).toHaveLength(2);
    g.expect.life(0, 17);
    g.expect.invariants();
  });

  test('declining: the cards are milled and nothing else happens', () => {
    const g = game();
    g.advanceTo('precombatMain', { turn: 'next' });
    g.passAll();
    g.act(0).decline();
    expect(g.state.seats[0]?.graveyard).toHaveLength(3);
    expect(g.state.seats[0]?.hand).toHaveLength(1);
    g.expect.life(0, 20);
  });

  test('cannot pay {1} without a land: no card is taken and no life is paid', () => {
    const g = game(20, 0);
    g.advanceTo('precombatMain', { turn: 'next' });
    g.passAll();
    expect(g.state.seats[0]?.graveyard).toHaveLength(3);
    if (g.state.pending?.kind === 'confirmOptional') g.act(0).accept();
    expect(g.state.seats[0]?.hand).toHaveLength(1);
    g.expect.life(0, 20);
  });
});

describe('mill three, then with an empty library exile this and put five cards from the graveyard on top', () => {
  const game = (library: readonly string[], graveyard: readonly string[]) => {
    let b = scenario().define(stillness).seat(0).battlefield(STILLNESS);
    for (const name of graveyard) b = b.graveyard(name);
    b = b.library(...library);
    return b.seat(1).library('Plains', 'Plains').at('end', { active: 1, turn: 2 }).build();
  };

  test('the nodes are valid', () => {
    expect(validateCard(stillness)).toEqual([]);
  });

  test('a library of more than three cards: three are milled and the enchantment stays', () => {
    const g = game(['Island', 'Island', 'Island', 'Island'], []);
    g.advanceTo('upkeep', { turn: 'next' });
    g.passAll();
    expect(g.state.seats[0]?.library).toHaveLength(1);
    expect(g.state.seats[0]?.graveyard).toHaveLength(3);
    g.expect.zone(STILLNESS, 'battlefield', { seat: 0 });
    expect(pendingOf(g)?.kind).toBe('priority');
  });

  test('a library of exactly three cards: it is emptied, the enchantment is exiled and five cards go back on top in the order chosen', () => {
    const g = game(
      ['Island', 'Forest', 'Swamp'],
      ['Mountain', 'Plains', 'Mountain', 'Plains', 'Island', 'Forest'],
    );
    g.advanceTo('upkeep', { turn: 'next' });
    g.passAll();
    g.expect.zone(STILLNESS, 'exile', { seat: 0 });
    const d = g.state.pending;
    if (d?.kind !== 'chooseCards') throw new Error(`expected chooseCards, got ${d?.kind}`);
    expect(d.purpose).toBe('putOnTop');
    expect(d.zone).toBe('graveyard');
    // Nine cards in the graveyard (six, and the three milled): five are chosen.
    expect(d.legal).toHaveLength(9);
    expect(d.min).toBe(5);
    expect(d.max).toBe(5);
    // Five of the nine, in an order of the player's own (not the order of the graveyard).
    const chosen = [5, 1, 4, 0, 7].map((i) => d.legal[i] as string);
    expect(new Set(chosen.map((id) => id)).size).toBe(5);
    const nameOf = (id: string): string => {
      const card =
        g.state.cards[g.state.objects[id as keyof typeof g.state.objects]?.card ?? ('' as never)];
      return g.state.definitions[card?.definition ?? ('' as never)]?.name ?? '?';
    };
    // The cards are new objects in the library (CR 400.7), so the order is read from the names, taken before the move.
    const expected = chosen.map(nameOf);
    g.act(0).chooseCards(...(chosen as never[]));
    const library = g.state.seats[0]?.library ?? [];
    expect(library).toHaveLength(5);
    // The first card chosen is on top (CR 401.4).
    expect(library.map(nameOf)).toEqual(expected);
    expect(g.state.seats[0]?.graveyard).toHaveLength(4);
    g.expect.invariants();
  });

  test('a library of fewer than three cards is emptied too (CR 701.17a)', () => {
    const g = game(['Island'], ['Mountain', 'Plains']);
    g.advanceTo('upkeep', { turn: 'next' });
    g.passAll();
    g.expect.zone(STILLNESS, 'exile', { seat: 0 });
    const d = g.state.pending;
    if (d?.kind !== 'chooseCards') throw new Error(`expected chooseCards, got ${d?.kind}`);
    // Three in the graveyard: all are put back, and with exactly the cards asked for there is a choice of order only.
    expect(d.legal).toHaveLength(3);
    expect(d.min).toBe(3);
  });
});
