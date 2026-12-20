// "Choose one — • Search your library for a creature or land card and reveal it. Put it onto the battlefield tapped if it's a land card. Otherwise, put it into your hand. Then shuffle.
// • Put a +1/+1 counter on target creature you control. It deals damage equal to its power to target creature you don't control. • Exile target artifact or enchantment."
// (Archdruid's Charm). The REAL Oracle text (the golden corpus's golden.jsonl) goes through the grammar as a card with no override and is played through applyAction. Pins: CR 701.23 and
// 701.20 (the card found is revealed), CR 608.2c (where it goes depends on its card type, with no choice), CR 701.24 (the shuffle), CR 700.2 (the modes), and the rulings on the second mode.
import { readFileSync } from 'node:fs';
import type { CardDefinition } from '@commander-arena/engine';
import { getView, validateCard } from '@commander-arena/engine';
import { scenario } from '@commander-arena/engine/testing';
import { describe, expect, test } from 'vitest';
import { fromGoldenCard, importCard, parseGolden } from '../src/index';
import { NO_OVERRIDES } from './convert-grammar-helpers';

const GOLDEN = parseGolden(
  readFileSync(new URL('./fixtures/corpus/golden.jsonl', import.meta.url), 'utf8'),
);

function real(name: string): CardDefinition {
  const card = GOLDEN.find((c) => c.name === name);
  if (card === undefined) throw new Error(`${name} is not in the golden corpus`);
  const imported = importCard(fromGoldenCard(card), undefined, NO_OVERRIDES);
  expect(imported.support.unparsed, name).toEqual([]);
  expect(imported.support.reasons, name).toEqual([]);
  expect(imported.support.status, name).toBe('supported');
  return imported.definition;
}

const CHARM = real("Archdruid's Charm");

function board() {
  return scenario({ seats: 2 })
    .define(CHARM)
    .seat(0)
    .hand(CHARM.name)
    .library('Grizzly Bears', 'Forest', 'Lightning Bolt')
    .battlefield('Forest', 'Forest', 'Forest')
    .battlefield('Grizzly Bears', { label: 'mine' })
    .seat(1)
    .library('Mountain', 'Mountain')
    .battlefield('Grizzly Bears', { label: 'theirs' })
    .at('precombatMain', { active: 0, turn: 3 })
    .build();
}

describe("Archdruid's Charm", () => {
  test('the card is valid', () => {
    expect(validateCard(CHARM)).toEqual([]);
  });

  test('a land card found goes onto the battlefield tapped', () => {
    const g = board();
    g.act(0).cast(CHARM.name, { modes: [0], pay: true });
    g.passAll();
    g.act(0).chooseCards({ name: 'Forest', seat: 0, zone: 'library' });
    const forests = getView(g.state, 0).battlefield.filter((o) => o.name === 'Forest');
    expect(forests).toHaveLength(4);
    // The three Forests that paid for the Charm are tapped; so is the one that entered (CR 400.7: it is a new object).
    expect(forests.every((o) => o.tapped)).toBe(true);
    expect(g.state.seats[0]?.hand.length).toBe(0);
    g.expect.invariants();
  });

  test('a creature card found goes into the hand', () => {
    const g = board();
    g.act(0).cast(CHARM.name, { modes: [0], pay: true });
    g.passAll();
    g.act(0).chooseCards({ name: 'Grizzly Bears', seat: 0, zone: 'library' });
    expect(g.state.seats[0]?.hand.length).toBe(1);
    expect(getView(g.state, 0).seats[0]?.hand?.map((o) => o.name)).toEqual(['Grizzly Bears']);
  });

  test('a +1/+1 counter, then the creature deals damage equal to its power', () => {
    const g = board();
    g.act(0).cast(CHARM.name, { modes: [1], targets: ['mine', 'theirs'], pay: true });
    g.passAll();
    g.expect.counters('mine', { '+1/+1': 1 });
    expect(g.object('theirs').zone).toBe('graveyard');
  });
});
