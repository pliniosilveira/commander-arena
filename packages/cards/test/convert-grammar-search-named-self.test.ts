// "search your library for up to three cards named ~, reveal them, put them into your hand" (Squadron Hawk, Tempest Hawk, Embermage Goblin, Howling Wolf and the cards like them; CR 201.2,
// 701.23): the cards found have the name of the card the text is on, so the engine's filter `named` is that name. SYNTHETIC cards; the Oracle wording is that of reports/families.json.
// Played through applyAction.
import { type CardDefinition, validateCard } from '@commander-arena/engine';
import { scenario } from '@commander-arena/engine/testing';
import { describe, expect, test } from 'vitest';
import type { ImportedCard } from '../src/index';
import { parseOnly } from './convert-grammar-helpers';
import { syntheticCard } from './convert-helpers';
import { dropped } from './parser-p5-helpers';

const parse = (name: string, text: string): ImportedCard =>
  parseOnly(
    syntheticCard({
      name,
      typeLine: 'Creature — Bird',
      oracleText: text.replaceAll('~', name),
      manaCost: '{1}{W}',
      colors: ['W'],
      power: '1',
      toughness: '1',
    }),
  );

const supported = (imported: ImportedCard): CardDefinition => {
  expect(imported.support.unparsed).toEqual([]);
  expect(imported.support.reasons).toEqual([]);
  expect(imported.support.status).toBe('supported');
  expect(validateCard(imported.definition)).toEqual([]);
  return imported.definition;
};

const SQUADRON = supported(
  parse(
    'SYNTHETIC Squad Hawk',
    'When ~ enters, you may search your library for up to three cards named ~, reveal them, put them into your hand, then shuffle.',
  ),
);
const SINGLE = supported(
  parse(
    'SYNTHETIC Lone Hawk',
    'Whenever ~ deals combat damage to a player, you may search your library for a card named ~, reveal it, put it into your hand, then shuffle.',
  ),
);
const FILLER = Array.from({ length: 8 }, () => 'Island');

describe('the grammar reads the text', () => {
  test('both are search effects whose filter names the card', () => {
    expect(JSON.stringify(SQUADRON.faces[0])).toContain('"named":"SYNTHETIC Squad Hawk"');
    expect(JSON.stringify(SINGLE.faces[0])).toContain('"named":"SYNTHETIC Lone Hawk"');
  });

  test.each([
    'When ~ enters, you may search your library for up to three cards named Bob, reveal them, put them into your hand, then shuffle.',
    'When ~ enters, you may search your library for three cards named ~, reveal them, put them into your hand, then shuffle.',
    'When ~ enters, you may search your library for a card named ~ or a land card, reveal it, put it into your hand, then shuffle.',
  ])('%s stays unread', (text) => {
    dropped(text, 'creature');
  });
});

describe('the search in play', () => {
  test('up to three copies are found, the other cards are not offered, and they go to the hand', () => {
    const g = scenario()
      .define(SQUADRON)
      .seat(0)
      .hand(SQUADRON.name)
      .battlefield('Plains', 'Plains')
      .library(SQUADRON.name, SQUADRON.name, SQUADRON.name, SQUADRON.name, ...FILLER)
      .seat(1)
      .library(...FILLER)
      .build();
    g.act(0).cast(SQUADRON.name, { pay: true });
    g.passAll();
    for (let i = 0; i < 6 && g.state.pending?.kind === 'confirmOptional'; i += 1) {
      g.act(0).accept();
      g.passAll();
    }
    const pending = g.state.pending;
    if (pending?.kind !== 'chooseCards') throw new Error('expected a search choice');
    // Only the four copies in the library are offered, not the basic lands.
    expect(pending.legal).toHaveLength(4);
    const taken = pending.legal.slice(0, 3);
    g.act(0).chooseCards(...taken);
    // A card that changes zone is a new object (CR 400.7): three cards are in the hand, nine are left in the library (one copy and the eight lands).
    expect(g.state.seats[0]?.hand).toHaveLength(3);
    expect(g.state.seats[0]?.library).toHaveLength(9);
    g.expect.invariants();
  });
});
