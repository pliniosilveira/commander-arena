// The Merciless Rage deck (issue 203), group A+E: the REAL Oracle text of the deck's cards (the corpus's golden.jsonl) goes through the grammar as a card with no override, is
// defined in an engine scenario and is played through applyAction, so the nodes the parser writes for the real text are what the engine runs. Helper cards are real fixtures or
// SYNTHETIC with their own names.
import { readFileSync } from 'node:fs';
import { type CardDefinition, validateCard } from '@commander-arena/engine';
import { type ScenarioGame, scenario } from '@commander-arena/engine/testing';
import { describe, expect, test } from 'vitest';
import { fromGoldenCard, importCard, parseGolden } from '../src/index';
import { NO_OVERRIDES } from './convert-grammar-helpers';

const GOLDEN = parseGolden(
  readFileSync(new URL('./fixtures/corpus/golden.jsonl', import.meta.url), 'utf8'),
);

/** The real card of the golden corpus, imported through the grammar only; it must read as supported. */
function real(name: string): CardDefinition {
  const card = GOLDEN.find((c) => c.name === name);
  if (card === undefined) throw new Error(`${name} is not in the golden corpus`);
  const imported = importCard(fromGoldenCard(card), undefined, NO_OVERRIDES);
  expect(imported.support.unparsed, name).toEqual([]);
  expect(imported.support.status, name).toBe('supported');
  return imported.definition;
}

const FILLER = Array.from({ length: 14 }, () => 'Plains');
const BEARS = 'Grizzly Bears';
const TIDY = 'SYNTHETIC Tidy Discard'; // {B} sorcery: discard a card

const boneMiser = real('Bone Miser');
const netherworld = real('Call to the Netherworld');
const RATS = 'Typhoid Rats'; // a black creature card

describe('Bone Miser: "Whenever you discard a noncreature, nonland card, draw a card." (CR 701.9a, 205.2)', () => {
  test('the real card is valid', () => {
    expect(validateCard(boneMiser)).toEqual([]);
  });

  /** Seat 0 casts the Tidy spell and discards `card` with Bone Miser in play; the hand holds only that card (and the spell). */
  const discarding = (card: string): ScenarioGame => {
    const g = scenario()
      .define(boneMiser)
      .seat(0)
      .hand(TIDY, card)
      .battlefield(boneMiser.name, 'Swamp')
      .library(...FILLER)
      .seat(1)
      .library(...FILLER)
      .at('precombatMain')
      .build();
    g.act(0).cast(TIDY, { pay: true });
    g.passAll();
    // With one card in the hand the discard is not a choice (CR 701.9a).
    if (g.state.pending?.kind === 'discard' || g.state.pending?.kind === 'chooseCards')
      g.act(0).chooseCards(card);
    g.passAll();
    return g;
  };

  test('an instant card and a noncreature artifact card draw a card', () => {
    const bolt = discarding('Lightning Bolt');
    bolt.expect.handSize(0, 1);
    bolt.expect.zone('Lightning Bolt', 'graveyard', { seat: 0 });
    const ring = discarding('Sol Ring');
    ring.expect.handSize(0, 1);
  });

  test('a creature card (the Zombie token trigger only) and a land card (the mana trigger only) draw nothing', () => {
    const creature = discarding(BEARS);
    creature.expect.handSize(0, 0);
    const land = discarding('Plains');
    land.expect.handSize(0, 0);
  });
});

describe('Call to the Netherworld: "Return target black creature card from your graveyard to your hand." (CR 105.1, 404.1)', () => {
  const start = () =>
    scenario()
      .define(netherworld)
      .seat(0)
      .hand(netherworld.name)
      .graveyard(RATS, BEARS)
      .battlefield('Swamp')
      .library(...FILLER)
      .seat(1)
      .graveyard('Typhoid Rats')
      .library(...FILLER)
      .at('precombatMain')
      .build();

  test('the real card is valid', () => {
    expect(validateCard(netherworld)).toEqual([]);
  });

  test('a black creature card of my graveyard returns to my hand', () => {
    const g = start();
    g.act(0).cast(netherworld.name, {
      targets: [{ name: RATS, zone: 'graveyard', seat: 0 }],
      pay: true,
    });
    g.passAll();
    g.expect.zone(RATS, 'hand', { seat: 0 });
    g.expect.zone(BEARS, 'graveyard', { seat: 0 });
    g.expect.zone(RATS, 'graveyard', { seat: 1 });
  });

  test("a creature card that is not black, and a black card of the opponent's graveyard, are no targets: with no black creature card of mine there is no cast", () => {
    const g = scenario()
      .define(netherworld)
      .seat(0)
      .hand(netherworld.name)
      .graveyard(BEARS)
      .battlefield('Swamp')
      .library(...FILLER)
      .seat(1)
      .graveyard(RATS)
      .library(...FILLER)
      .at('precombatMain')
      .build();
    g.expect.illegal(0, { cast: netherworld.name });
  });
});
