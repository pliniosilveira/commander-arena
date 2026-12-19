// Budoka Gardener // Dokai, Weaver of Life (issue 208, flip cards, CR 710): the REAL card data (the corpus's golden.jsonl) goes through the importer with no override and is played through
// applyAction in an engine scenario. Pins: CR 710.1a/710.1b/710.2 (the bottom half is used on the battlefield once flipped), CR 710.1c (color and mana cost stay the top half's), CR 710.4 (flipping is
// one way), CR 110.5b (the permanent starts unflipped), CR 608.2c (X is counted as the ability resolves).
import { type CardDefinition, manaValue, validateCard } from '@commander-arena/engine';
import { scenario } from '@commander-arena/engine/testing';
import { describe, expect, test } from 'vitest';
import { real } from './agatha-helpers';

describe('Budoka Gardener // Dokai, Weaver of Life', () => {
  const budoka: CardDefinition = real('Budoka Gardener // Dokai, Weaver of Life');
  const [top, bottom] = budoka.faces;

  test('it is a valid flip card: two halves, the bottom without a mana cost, green on both', () => {
    expect(validateCard(budoka)).toEqual([]);
    expect(budoka.layout).toBe('flip');
    expect(budoka.faces).toHaveLength(2);
    // The data of Scryfall lists no colors for either half; the top half has those of its mana cost (CR 202.2).
    expect(top?.name).toBe('Budoka Gardener');
    expect(top?.manaCost).toEqual(['1', 'G']);
    expect(top?.colors).toEqual(['G']);
    expect(top?.supertypes).toEqual([]);
    expect([top?.power, top?.toughness]).toEqual([2, 1]);
    expect(bottom?.name).toBe('Dokai, Weaver of Life');
    expect(bottom?.manaCost).toBeNull();
    expect(bottom?.supertypes).toEqual(['legendary']);
    expect([bottom?.power, bottom?.toughness]).toEqual([3, 3]);
  });

  test('both halves are read: the land line with its flip, and the Elemental ability', () => {
    expect(top?.abilities).toMatchObject([
      {
        kind: 'activated',
        cost: [{ kind: 'tap' }],
        effect: {
          kind: 'sequence',
          effects: [
            {
              kind: 'moveToZone',
              objects: {
                kind: 'choose',
                filter: { zone: 'hand', types: ['land'], controller: 'you' },
                optional: true,
              },
              to: 'battlefield',
            },
            {
              kind: 'conditional',
              condition: { kind: 'controlsAtLeast', filter: { types: ['land'] }, count: 10 },
              effect: { kind: 'flip', objects: { kind: 'this' } },
            },
          ],
        },
      },
    ]);
    expect(bottom?.abilities).toMatchObject([
      {
        kind: 'activated',
        cost: [{ kind: 'mana', symbols: ['4', 'G', 'G'] }, { kind: 'tap' }],
        effect: {
          kind: 'createToken',
          token: {
            kind: 'custom',
            definition: { name: 'Elemental', colors: ['G'], types: ['creature'] },
            ptAmount: { kind: 'countOf', filter: { types: ['land'], controller: 'you' } },
          },
        },
      },
    ]);
  });

  const table = (lands: number, hand: readonly string[]) => {
    const forests = Array.from({ length: lands }, () => 'Forest');
    return scenario({ seats: 2 })
      .define(budoka)
      .seat(0)
      .battlefield(budoka.name, { label: 'gardener' })
      .battlefield(...forests)
      .hand(...hand)
      .library('Forest', 'Forest', 'Forest', 'Forest')
      .seat(1)
      .library('Forest', 'Forest', 'Forest', 'Forest')
      .at('precombatMain', { active: 0 })
      .build();
  };

  test('nine lands and a Forest from the hand: it flips into Dokai, keeping the top half color and mana cost; next turn Dokai makes an X/X Elemental', () => {
    const g = table(9, ['Forest']);
    const before = g.view(0).battlefield.find((o) => o.id === g.id('gardener'));
    expect(before?.name).toBe('Budoka Gardener');
    expect(before?.flipped).toBeUndefined();

    g.act(0).activate('gardener');
    g.passAll();
    g.act(0).chooseCards('Forest');
    g.passAll();

    const flipped = g.view(0).battlefield.find((o) => o.id === g.id('gardener'));
    expect(flipped?.flipped).toBe(true);
    expect(flipped?.name).toBe('Dokai, Weaver of Life');
    expect(flipped?.supertypes).toEqual(['legendary']);
    expect(flipped?.manaCost).toEqual(['1', 'G']);
    expect(manaValue(flipped?.manaCost ?? [])).toBe(2);
    expect(flipped?.colors).toEqual(['G']);
    g.expect.pt('gardener', 3, 3);
    g.expect.derived('gardener', { colors: ['G'], supertypes: ['legendary'] });
    expect(g.events.filter((e) => e.kind === 'flipped')).toHaveLength(1);

    // Next turn of seat 0 : it untaps, a land is added by none, and the ability makes an Elemental as big as the lands there are as it resolves.
    g.advanceTo('precombatMain', { turn: 'next' });
    g.advanceTo('precombatMain', { turn: 'next' });
    expect(g.state.turn.activeSeat).toBe(0);
    g.act(0).activate('gardener', { pay: true });
    g.passAll();
    const tokens = g.find({ name: 'Elemental', zone: 'battlefield' });
    expect(tokens).toHaveLength(1);
    const view = g.view(0).battlefield.find((o) => o.id === tokens[0]?.id);
    expect(view?.colors).toEqual(['G']);
    expect([view?.power, view?.toughness]).toEqual([10, 10]);
    expect(g.events.filter((e) => e.kind === 'flipped')).toHaveLength(1);
    g.expect.invariants();
  });

  test('with eight lands the tenth is not there: nothing flips', () => {
    const g = table(8, ['Forest']);
    g.act(0).activate('gardener');
    g.passAll();
    g.act(0).chooseCards('Forest');
    g.passAll();
    expect(g.events.filter((e) => e.kind === 'flipped')).toEqual([]);
    expect(g.view(0).battlefield.find((o) => o.id === g.id('gardener'))?.name).toBe(
      'Budoka Gardener',
    );
  });

  test('the card in the hand is the top half: Dokai is not a card with a mana cost or a name to cast', () => {
    const g = table(3, [budoka.name]);
    const card = g.view(0).seats[0]?.hand?.find((c) => c.name === 'Budoka Gardener');
    expect(card).toBeDefined();
    expect(card?.flipped).toBeUndefined();
  });
});
