// "Reveal cards from the top of your library until you reveal a nonland card, then put all cards revealed this way into your hand." (Treasure Hunt): `revealUntil` with `put: 'hand'`
// and `rest: 'hand'`. Pins: CR 701.20a (reveal: every card revealed is shown to every player), CR 608.2c (the instructions in order), and the rulings of the card: the cards put into
// the hand are the nonland card found and every land above it; with no nonland card the whole library is revealed and put into the hand. The sorcery is SYNTHETIC, defined here.
import { describe, expect, test } from 'vitest';
import { validateCard } from '../src/index';
import { type ScenarioGame, scenario } from '../src/testing/index';
import { singleFaceCard } from './dsl-helpers';

const HUNT = 'SYNTHETIC Treasure Hunt';
const BEARS = 'Grizzly Bears';

const hunt = singleFaceCard({
  name: HUNT,
  manaCost: ['1', 'U'],
  types: ['sorcery'],
  colors: ['U'],
  colorIdentity: ['U'],
  oracleText:
    'Reveal cards from the top of your library until you reveal a nonland card, then put all cards revealed this way into your hand.',
  spell: {
    effect: {
      kind: 'revealUntil',
      filter: { notTypes: ['land'] },
      put: 'hand',
      rest: 'hand',
    },
  },
});

/** Seat 0 casts the sorcery with `library` (top first); seats 1 and 2 are opponents. */
const game = (library: readonly string[]): ScenarioGame => {
  const g = scenario({ seats: 3 })
    .define(hunt)
    .seat(0)
    .library(...library)
    .hand(HUNT)
    .battlefield('Island', { count: 2 })
    .seat(1)
    .library('Forest', 'Swamp')
    .seat(2)
    .library('Forest', 'Swamp')
    .at('precombatMain', { active: 0 })
    .build();
  g.act(0).cast(HUNT, { pay: true });
  g.passAll();
  return g;
};

describe('the card is valid', () => {
  test('revealUntil that puts the card found and the rest into the hand', () => {
    expect(validateCard(hunt)).toEqual([]);
  });

  test('the rest goes into the hand only with the card found put into the hand, from your own library', () => {
    const face = hunt.faces[0];
    const effect = face?.spell?.effect;
    if (face === undefined || effect?.kind !== 'revealUntil') throw new Error('unexpected card');
    const withEffect = (changed: typeof effect) =>
      ({ ...hunt, faces: [{ ...face, spell: { effect: changed } }] }) as typeof hunt;
    expect(validateCard(withEffect({ ...effect, put: 'battlefield' })).length).toBeGreaterThan(0);
    expect(validateCard(withEffect({ ...effect, put: 'none' })).length).toBeGreaterThan(0);
    expect(
      validateCard(withEffect({ ...effect, from: { kind: 'eachOpponent' } })).length,
    ).toBeGreaterThan(0);
  });
});

describe('"... until you reveal a nonland card, then put all cards revealed this way into your hand"', () => {
  test('the lands above the nonland card and the card itself go into the hand; the cards below stay', () => {
    const g = game(['Plains', 'Mountain', BEARS, 'Swamp', 'Forest']);
    const hand = g.state.seats[0]?.hand.length ?? 0;
    expect(hand).toBe(3);
    g.expect.zone('Plains', 'hand', { seat: 0 });
    g.expect.zone('Mountain', 'hand', { seat: 0 });
    g.expect.zone(BEARS, 'hand', { seat: 0 });
    expect(g.state.seats[0]?.library).toHaveLength(2);
    g.expect.zone('Swamp', 'library', { seat: 0 });
    g.expect.invariants();
  });

  test('a nonland card on top is the only card put into the hand (ruling)', () => {
    const g = game([BEARS, 'Plains']);
    expect(g.state.seats[0]?.hand).toHaveLength(1);
    g.expect.zone(BEARS, 'hand', { seat: 0 });
    g.expect.zone('Plains', 'library', { seat: 0 });
  });

  test('a library of lands only is revealed to its end and all of it goes into the hand (ruling)', () => {
    const g = game(['Plains', 'Mountain', 'Forest']);
    expect(g.state.seats[0]?.hand).toHaveLength(3);
    expect(g.state.seats[0]?.library).toHaveLength(0);
    g.expect.invariants();
  });

  test('every card revealed is public, in one event, and the opponents keep their libraries', () => {
    const g = game(['Plains', BEARS]);
    const revealed = g.events.filter((e) => e.kind === 'cardsRevealed');
    expect(revealed).toHaveLength(1);
    expect(revealed[0]?.kind === 'cardsRevealed' ? revealed[0].cards.length : 0).toBe(2);
    expect(g.state.seats[1]?.library).toHaveLength(2);
    expect(g.state.seats[2]?.library).toHaveLength(2);
  });
});
