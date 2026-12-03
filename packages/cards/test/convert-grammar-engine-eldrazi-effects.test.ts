// Eldrazi Unbound deck (issue 130), group C (triggered effects): the REAL Oracle text of each card (the golden corpus) goes through the grammar with no override, is defined in an
// engine scenario and is played through applyAction.
import { readFileSync } from 'node:fs';
import { type CardDefinition, validateCard } from '@commander-arena/engine';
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

const LIBRARY = Array.from({ length: 10 }, () => 'Island');

// Tyrite Sanctum: "{2}, {T}: Target legendary creature becomes a God in addition to its other types. Put a +1/+1 counter on it." (CR 205.3m, 205.1b, 611.2a, 613.1d, 122.1).
const SANCTUM = real('Tyrite Sanctum');

describe('Tyrite Sanctum', () => {
  const game = () =>
    scenario({ seats: 3 })
      .define(SANCTUM)
      .seat(0)
      .library(...LIBRARY)
      .battlefield(SANCTUM.name, 'Island', 'Island')
      .seat(1)
      .library(...LIBRARY)
      .battlefield('Isamaru, Hound of Konda')
      .seat(2)
      .library(...LIBRARY)
      .at('precombatMain', { active: 0 })
      .build();

  test('the card is valid', () => {
    expect(validateCard(SANCTUM)).toEqual([]);
  });

  test('a legendary creature (any player’s) becomes a God and gets a +1/+1 counter, for good', () => {
    const g = game();
    g.act(0).activate(SANCTUM.name, { ability: 1, targets: ['Isamaru, Hound of Konda'], pay: true });
    g.passAll();
    g.expect.derived('Isamaru, Hound of Konda', { subtypes: ['Dog', 'God'] });
    g.expect.pt('Isamaru, Hound of Konda', 3, 3);
    g.expect.invariants();
  });
});

// Matter Reshaper: "When this creature dies, reveal the top card of your library. You may put that card onto the battlefield if it's a permanent card with mana value 3 or less.
// Otherwise, put that card into your hand." (CR 701.20a, 608.2c, 608.2d, 202.3, 110.4a). Ruling: a card not put onto the battlefield for any reason goes into the hand.
const RESHAPER = real('Matter Reshaper');

describe('Matter Reshaper', () => {
  const game = (top: string) =>
    scenario({ seats: 3 })
      .define(RESHAPER)
      .seat(0)
      .library(top, ...LIBRARY)
      .hand('Lightning Bolt')
      .battlefield(RESHAPER.name, 'Mountain')
      .seat(1)
      .library(...LIBRARY)
      .seat(2)
      .library(...LIBRARY)
      .at('precombatMain', { active: 0 })
      .build();

  const kill = (g: ReturnType<typeof game>) => {
    g.act(0).cast('Lightning Bolt', { targets: [RESHAPER.name], pay: true });
    g.passAll();
  };

  test('the card is valid', () => {
    expect(validateCard(RESHAPER)).toEqual([]);
  });

  test('a permanent card with mana value 3 or less may be put onto the battlefield', () => {
    const g = game('Grizzly Bears');
    kill(g);
    g.act(0).accept();
    g.passAll();
    g.expect.zone('Grizzly Bears', 'battlefield', { seat: 0 });
    g.expect.zone(RESHAPER.name, 'graveyard', { seat: 0 });
    g.expect.invariants();
  });

  test('declining the put sends the card to the hand', () => {
    const g = game('Grizzly Bears');
    kill(g);
    g.act(0).decline();
    g.passAll();
    g.expect.zone('Grizzly Bears', 'hand', { seat: 0 });
    g.expect.invariants();
  });

  test('a permanent card with mana value 4 or more is put into the hand without a question', () => {
    const g = game('Serra Angel');
    kill(g);
    g.passAll();
    g.expect.zone('Serra Angel', 'hand', { seat: 0 });
    g.expect.invariants();
  });

  test('a land (mana value 0) is a permanent card of the limit', () => {
    const g = game('Island');
    kill(g);
    g.act(0).accept();
    g.passAll();
    g.expect.zone('Island', 'battlefield', { seat: 0 });
  });

  test('a card that is not a permanent card goes into the hand', () => {
    const g = game('Lightning Bolt');
    kill(g);
    g.passAll();
    g.expect.zone('Lightning Bolt', 'hand', { seat: 0, count: 1 });
  });
});

// Omarthis, Ghostfire Initiate: "When Omarthis dies, manifest a number of cards from the top of your library equal to the number of counters on it." (CR 701.40a, 122.1, 603.10a: the
// counters it had as it last existed, of every kind). The card text of the other two abilities is real too.
const OMARTHIS = real('Omarthis, Ghostfire Initiate');

describe('Omarthis, Ghostfire Initiate', () => {
  const game = (counters: Record<string, number>) =>
    scenario({ seats: 3 })
      .define(OMARTHIS)
      .seat(0)
      .library(...LIBRARY)
      .hand('Lightning Bolt')
      .battlefield('Mountain')
      .battlefield(OMARTHIS.name, { counters })
      .seat(1)
      .library(...LIBRARY)
      .seat(2)
      .library(...LIBRARY)
      .at('precombatMain', { active: 0 })
      .build();

  test('the card is valid', () => {
    expect(validateCard(OMARTHIS)).toEqual([]);
  });

  test('it manifests one card for each counter it had, of every kind', () => {
    const g = game({ '+1/+1': 2, stun: 1 });
    g.act(0).cast('Lightning Bolt', { targets: [OMARTHIS.name], pay: true });
    g.passAll();
    g.expect.zone(OMARTHIS.name, 'graveyard', { seat: 0 });
    g.expect.librarySize(0, LIBRARY.length - 3);
    g.expect.invariants();
  });

  test('with one counter it manifests one card', () => {
    const g = game({ '+1/+1': 1 });
    g.act(0).cast('Lightning Bolt', { targets: [OMARTHIS.name], pay: true });
    g.passAll();
    g.expect.librarySize(0, LIBRARY.length - 1);
  });
});
