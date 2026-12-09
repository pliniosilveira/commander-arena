// "Exile cards from the top of your library until you exile a nonland permanent card. Put that card onto the battlefield or into your hand." (Illuna, Apex of Wishes): the
// `exileUntilFound` outcome `battlefieldOrHand`.
// Pins: CR 701.13 (exile from the top until a card matches), CR 608.2d (the controller chooses as the effect resolves), CR 110.2a (a permanent put onto the battlefield enters under the
// control of the player who puts it there), CR 400.7 (the other cards stay exiled). Card: SYNTHETIC Wish Dig (src/cards/fixtures/synthetic-reveal.ts).
import { describe, expect, test } from 'vitest';
import { syntheticCard, validateCard } from '../src/index';
import { scenario } from '../src/testing/index';

const DIG = 'SYNTHETIC Wish Dig';
const BEARS = 'Grizzly Bears';

const game = (library: readonly string[]) =>
  scenario()
    .seat(0)
    .hand(DIG)
    .battlefield('Forest', 'Forest', 'Forest')
    .library(...library, 'Island')
    .seat(1)
    .build();

const resolve = (library: readonly string[]) => {
  const g = game(library);
  g.act(0).cast(DIG, { pay: true });
  g.passAll();
  return g;
};

describe('the card is valid', () => {
  test(DIG, () => {
    expect(validateCard(syntheticCard(DIG))).toEqual([]);
  });
});

describe('exile until a nonland permanent card, then battlefield or hand', () => {
  test('the controller is asked with the two options; the lands before it stay exiled', () => {
    const g = resolve(['Plains', 'Plains', BEARS]);
    g.expect.zone('Plains', 'exile');
    g.expect.zone(BEARS, 'exile');
    expect(g.state.pending).toMatchObject({
      kind: 'chooseOption',
      seat: 0,
      purpose: 'effect',
      options: ['Put it onto the battlefield', 'Put it into your hand'],
    });
  });

  test('onto the battlefield: under the control of the controller, the other cards stay exiled', () => {
    const g = resolve(['Plains', BEARS]);
    g.act(0).chooseOption('Put it onto the battlefield');
    g.expect.zone(BEARS, 'battlefield', { seat: 0 });
    g.expect.zone('Plains', 'exile');
    g.expect.pending('priority', 0);
  });

  test('into the hand: the other cards stay exiled', () => {
    const g = resolve(['Plains', BEARS]);
    g.act(0).chooseOption('Put it into your hand');
    g.expect.zone(BEARS, 'hand', { seat: 0 });
    g.expect.zone('Plains', 'exile');
  });

  test('an instant is not a permanent card: it is exiled past, and stays exiled', () => {
    const g = resolve(['Lightning Bolt', BEARS]);
    g.act(0).chooseOption('Put it into your hand');
    g.expect.zone('Lightning Bolt', 'exile');
    g.expect.zone(BEARS, 'hand', { seat: 0 });
  });

  test('a library with no such card: everything is exiled and nobody is asked', () => {
    const g = resolve(['Plains', 'Plains']);
    g.expect.zone('Plains', 'exile');
    g.expect.pending('priority', 0);
  });
});
