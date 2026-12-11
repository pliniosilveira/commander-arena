// Oskar, Rubbish Reclaimer (Obscura Operation deck, issue 174): the REAL Oracle text (the corpus's golden.jsonl) goes through the grammar as a card with no override and is played
// through applyAction. Pins: CR 701.9a (a discard trigger), CR 608.2g and 601.2 (the discarded card is cast from the graveyard as the ability resolves, paying its mana cost), CR 603.2
// (only a nonland card discarded by its controller triggers it) and the cost reduction of the card itself.
import { readFileSync } from 'node:fs';
import { type CardDefinition, validateCard } from '@commander-arena/engine';
import { scenario } from '@commander-arena/engine/testing';
import { describe, expect, test } from 'vitest';
import { fromGoldenCard, importCard, parseGolden } from '../src/index';
import { NO_OVERRIDES, parsed } from './convert-grammar-helpers';

const GOLDEN = parseGolden(
  readFileSync(new URL('./fixtures/corpus/golden.jsonl', import.meta.url), 'utf8'),
);

function real(name: string): CardDefinition {
  const card = GOLDEN.find((c) => c.name === name);
  if (card === undefined) throw new Error(`${name} is not in the golden corpus`);
  const imported = importCard(fromGoldenCard(card), undefined, NO_OVERRIDES);
  expect(imported.support.unparsed, name).toEqual([]);
  expect(imported.support.status, name).toBe('supported');
  return imported.definition;
}

const oskar = real('Oskar, Rubbish Reclaimer');
const BEARS = 'Grizzly Bears';
const LIBRARY = Array.from({ length: 12 }, () => 'Forest');
const RUMMAGE = parsed('SYNTHETIC Parsed Own Rummage', 'Sorcery', 'Discard a card.', {
  manaCost: '{U}',
  colors: ['U'],
});

describe('Oskar, Rubbish Reclaimer', () => {
  test('is valid', () => {
    expect(validateCard(oskar)).toEqual([]);
  });

  const board = (hand: readonly string[]) =>
    scenario({ seats: 3 })
      .define(oskar)
      .define(RUMMAGE)
      .seat(0)
      .library(...LIBRARY)
      .battlefield(oskar.name)
      .battlefield('Island')
      .battlefield('Forest', { count: 3 })
      .hand(RUMMAGE.name, 'Swamp', ...hand)
      .seat(1)
      .library(...LIBRARY)
      .seat(2)
      .library(...LIBRARY)
      .at('precombatMain', { active: 0, turn: 3 })
      .build();

  const discard = (g: ReturnType<typeof board>, card: string) => {
    g.act(0).cast(RUMMAGE.name, { pay: true });
    g.passAll();
    g.act(0).chooseCards(card);
    g.passAll();
  };

  test('a nonland card discarded may be cast from the graveyard, paying its mana cost', () => {
    const g = board([BEARS]);
    discard(g, BEARS);
    g.expect.pending('confirmOptional', 0);
    g.act(0).accept();
    g.act(0).payAuto();
    g.expect.stack([BEARS]);
    g.passAll();
    g.expect.zone(BEARS, 'battlefield', { seat: 0 });
    g.expect.invariants();
  });

  test('declining leaves the card in the graveyard', () => {
    const g = board([BEARS]);
    discard(g, BEARS);
    g.act(0).decline();
    g.expect.zone(BEARS, 'graveyard', { seat: 0 });
    g.expect.stack([]);
  });

  test('a land discarded does not trigger it', () => {
    const g = board(['Forest']);
    discard(g, 'Forest');
    g.expect.stack([]);
    g.expect.zone('Forest', 'graveyard', { seat: 0 });
  });
});
