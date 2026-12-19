// "Draw a card for each spell you've cast this turn from anywhere other than your hand." (Surge of Brilliance, paradox; the Kellan, the Kid deck, issue 1148): the amount
// `spellsCastThisTurn` with `notFromHand`. Pins: CR 601.2a (a spell is cast from the zone its card was in), CR 601.2i (it counts once it is cast; the resolving spell counts itself when
// it was cast from elsewhere, per the card's ruling), CR 707.10 (a copy is not cast). Cards are SYNTHETIC (src/cards/fixtures/synthetic-cast-elsewhere.ts, synthetic-jump-start.ts).
import { describe, expect, test } from 'vitest';
import { syntheticCard, validateCard } from '../src/index';
import { scenario } from '../src/testing/index';
import { chooseCardsDecision } from './pending-helpers';

const PARADOX = 'SYNTHETIC Paradox Draw'; // {1}{U} instant, jump-start: draw a card for each spell cast this turn not from the hand
const JUMP = 'SYNTHETIC Jump Draw'; // {1}{U} instant, jump-start: draw a card
const FILLER = Array.from({ length: 8 }, () => 'Island');

function game(graveyard: readonly string[], hand: readonly string[]) {
  const b = scenario()
    .seat(0)
    .library(...FILLER)
    .pool('UUUUUUUU');
  for (const card of graveyard) b.graveyard(card);
  for (const card of hand) b.hand(card);
  return b
    .seat(1)
    .library(...FILLER)
    .at('precombatMain', { active: 0 })
    .build();
}

type Game = ReturnType<typeof game>;
const handSize = (g: Game) => g.state.seats[0]?.hand.length ?? 0;

/** Casts `name` from the graveyard with jump-start, discarding `discard` from the hand, and resolves it. */
function jumpStart(g: Game, name: string, discard: string) {
  g.act(0).cast(name, { alternative: 'jumpStart', pay: true });
  chooseCardsDecision(g);
  g.act(0).chooseCards({ name: discard, zone: 'hand', seat: 0 });
  g.passAll();
}

test('the card is valid; notFromHand is a flag of the count only', () => {
  expect(validateCard(syntheticCard(PARADOX))).toEqual([]);
  const withCount = (count: object) => {
    const card = syntheticCard(PARADOX);
    const face = card.faces[0];
    return {
      ...card,
      faces: [{ ...face, spell: { effect: { kind: 'draw', player: { kind: 'you' }, count } } }],
    };
  };
  expect(
    validateCard(withCount({ kind: 'spellsCastThisTurn', notFromHand: false }) as never).length,
  ).toBeGreaterThan(0);
  expect(
    validateCard(withCount({ kind: 'greatestManaValueCast', notFromHand: true }) as never).length,
  ).toBeGreaterThan(0);
});

describe('"for each spell you\'ve cast this turn from anywhere other than your hand" (CR 601.2a)', () => {
  test('cast from the hand with no other spell: it draws nothing, itself not counted', () => {
    const g = game([], [PARADOX]);
    g.act(0).cast(PARADOX, { pay: true });
    g.passAll();
    expect(handSize(g)).toBe(0);
  });

  test('a spell cast from the hand before it is not counted', () => {
    const g = game([], [JUMP, PARADOX]);
    g.act(0).cast(JUMP, { pay: true });
    g.passAll();
    const before = handSize(g); // PARADOX and the card JUMP drew
    g.act(0).cast(PARADOX, { pay: true });
    g.passAll();
    expect(handSize(g)).toBe(before - 1);
  });

  test('a spell cast from the graveyard before it is counted', () => {
    const g = game([JUMP], [PARADOX, 'Island']);
    jumpStart(g, JUMP, 'Island');
    const before = handSize(g); // PARADOX and the card JUMP drew
    g.act(0).cast(PARADOX, { pay: true });
    g.passAll();
    expect(handSize(g)).toBe(before - 1 + 1);
  });

  test("cast from the graveyard itself, it counts itself (the card's ruling)", () => {
    const g = game([PARADOX], ['Island', 'Plains']);
    jumpStart(g, PARADOX, 'Island');
    expect(handSize(g)).toBe(1 + 1); // the Plains and the card it drew
  });

  test("another player's spell cast from a graveyard is not counted", () => {
    const g = scenario()
      .seat(0)
      .library(...FILLER)
      .pool('UUUU')
      .hand(PARADOX)
      .seat(1)
      .library(...FILLER)
      .pool('UUUU')
      .graveyard(JUMP)
      .hand('Island')
      .hand('Plains')
      .at('precombatMain', { active: 0 })
      .build();
    g.act(0).cast(PARADOX, { pay: true });
    // The opponent answers with an instant cast from their graveyard, which resolves first.
    g.act(0).pass();
    g.act(1).cast(JUMP, { alternative: 'jumpStart', pay: true });
    g.act(1).chooseCards({ name: 'Island', zone: 'hand', seat: 1 });
    g.passAll();
    expect(g.state.seats[0]?.hand).toHaveLength(0);
  });
});
