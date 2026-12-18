// "Discard a card, then draw a card. If a land card is discarded this way, draw an additional card." (Lord Windgrace +2, issue 208), run by the engine through a SYNTHETIC sorcery.
// Pins: CR 608.2c (the condition reads what the discard before it did), CR 701.9a (the discarded card is a card of the hand), CR 701.9b (a card is "discarded this way" when the
// discard happened, even when a replacement effect sends it to exile instead of the graveyard, CR 614.1a), and an empty hand (nothing is discarded, so no extra card).
// Cards: the SYNTHETIC "Land Looter" and "Hollow Warden" of this file and the real Forest, Grizzly Bears and Plains.
import { describe, expect, test } from 'vitest';
import { validateCard } from '../src/index';
import { scenario } from '../src/testing/index';
import { singleFaceCard } from './dsl-helpers';
import { chooseCardsDecision } from './pending-helpers';

const LOOTER = 'SYNTHETIC Land Looter';
const WARDEN = 'SYNTHETIC Hollow Warden';
const LIBRARY = Array.from({ length: 12 }, () => 'Plains');

const looter = singleFaceCard({
  name: LOOTER,
  manaCost: ['U'],
  types: ['sorcery'],
  colors: ['U'],
  colorIdentity: ['U'],
  oracleText:
    'Discard a card, then draw a card. If a land card is discarded this way, draw an additional card.',
  spell: {
    effect: {
      kind: 'sequence',
      effects: [
        { kind: 'discard', player: { kind: 'you' }, count: 1 },
        { kind: 'draw', player: { kind: 'you' }, count: 1 },
        {
          kind: 'conditional',
          condition: { kind: 'thisWayAtLeast', what: 'discardedLand', count: 1 },
          effect: { kind: 'draw', player: { kind: 'you' }, count: 1 },
        },
      ],
    },
  },
});

// "If a card would be put into your graveyard from anywhere, exile it instead." (the shape of Hades, Sorcerer of Eld)
const warden = singleFaceCard({
  name: WARDEN,
  manaCost: ['1'],
  types: ['artifact'],
  colors: [],
  colorIdentity: [],
  oracleText:
    'If a card or token would be put into your graveyard from anywhere, exile it instead.',
  abilities: [{ kind: 'replacement', replacement: { kind: 'exileInsteadOfYourGraveyard' } }],
});

const game = (hand: readonly string[], onBattlefield: readonly string[] = []) => {
  const b = scenario({ seats: 3 })
    .define(looter)
    .define(warden)
    .seat(0)
    .library(...LIBRARY)
    .pool('U')
    .hand(LOOTER);
  for (const card of hand) b.hand(card);
  if (onBattlefield.length > 0) b.battlefield(...onBattlefield);
  return b
    .seat(1)
    .library(...LIBRARY)
    .seat(2)
    .library(...LIBRARY)
    .at('precombatMain', { active: 0 })
    .build();
};

describe('"If a land card is discarded this way, draw an additional card" (CR 608.2c)', () => {
  test('is a valid card', () => {
    expect(validateCard(looter)).toEqual([]);
  });

  test('a land discarded: the card is drawn and one more', () => {
    const g = game(['Forest', 'Grizzly Bears']);
    g.act(0).cast(LOOTER, { pay: true });
    g.passAll();
    g.expect.pending('chooseCards', 0);
    chooseCardsDecision(g);
    g.act(0).chooseCards('Forest');
    g.expect.zone('Forest', 'graveyard', { seat: 0 });
    // Two cards left in hand (Grizzly Bears) plus two drawn.
    g.expect.handSize(0, 3);
    g.expect.librarySize(0, 10);
    g.expect.invariants();
  });

  test('a nonland card discarded: one card only', () => {
    const g = game(['Forest', 'Grizzly Bears']);
    g.act(0).cast(LOOTER, { pay: true });
    g.passAll();
    g.act(0).chooseCards('Grizzly Bears');
    g.expect.zone('Grizzly Bears', 'graveyard', { seat: 0 });
    g.expect.handSize(0, 2);
    g.expect.librarySize(0, 11);
  });

  test('an empty hand discards nothing: one card only (the condition is not met)', () => {
    const g = game([]);
    g.act(0).cast(LOOTER, { pay: true });
    g.passAll();
    g.expect.handSize(0, 1);
    g.expect.librarySize(0, 11);
  });

  test('a land discarded and exiled instead of going to the graveyard is still discarded this way (CR 701.9b, 614.1a)', () => {
    const g = game(['Forest', 'Grizzly Bears'], [WARDEN]);
    g.act(0).cast(LOOTER, { pay: true });
    g.passAll();
    g.act(0).chooseCards('Forest');
    g.expect.zone('Forest', 'exile', { seat: 0 });
    g.expect.handSize(0, 3);
    g.expect.librarySize(0, 10);
  });
});
