// "If a nontoken creature would enter and it wasn't cast, exile it instead." (`exileUncastEnteringInstead`, Containment Priest's ability). Pins: CR 614.1a and 614.12 (a
// replacement effect of a permanent on the battlefield, read on what the permanent would be there), CR 616.1c (a copy effect applies first), CR 614.12 (it affects neither itself
// nor what enters with it), tokens untouched. Cards are SYNTHETIC (src/cards/fixtures/synthetic-forged-in-stone.ts) or real fixtures.
import { describe, expect, test } from 'vitest';
import { syntheticCard, validateCard } from '../src/index';
import { scenario } from '../src/testing/index';

const WARDEN = 'SYNTHETIC Uncast Warden';
const ONE = 'SYNTHETIC Raise One';
const ALL = 'SYNTHETIC Raise All';
const IDOL = 'SYNTHETIC Copying Idol';
const AS_BEAST = 'SYNTHETIC Raise As Beast';
const SPRITE = 'SYNTHETIC Grove Sprite';
const BEARS = 'Grizzly Bears';
const RING = 'Sol Ring';
const LIBRARY = Array.from({ length: 8 }, () => 'Island');
const SWAMPS = ['Swamp', 'Swamp', 'Swamp'] as const;

const table = (seats: number) => {
  let b = scenario({ seats });
  for (let s = 0; s < seats; s += 1) b = b.seat(s).library(...LIBRARY);
  return b;
};

describe('exiling what enters without being cast', () => {
  test('the card is valid', () => {
    expect(validateCard(syntheticCard(WARDEN))).toEqual([]);
  });

  test('a creature an effect returns is exiled, for another player at a table of three', () => {
    const g = table(3)
      .seat(2)
      .battlefield(WARDEN)
      .seat(0)
      .hand(ONE)
      .graveyard(BEARS)
      .battlefield(...SWAMPS)
      .build();
    g.act(0).cast(ONE).targets([BEARS]).pay();
    g.passAll();
    g.expect.zone(BEARS, 'exile');
  });

  test('a noncreature card returned as a creature is exiled', () => {
    const g = table(2)
      .seat(1)
      .battlefield(WARDEN)
      .seat(0)
      .hand(AS_BEAST)
      .graveyard(RING)
      .battlefield(...SWAMPS)
      .build();
    g.act(0).cast(AS_BEAST).targets([RING]).pay();
    g.passAll();
    g.expect.zone(RING, 'exile');
  });

  test('a cast creature enters', () => {
    const g = table(2)
      .seat(1)
      .battlefield(WARDEN)
      .seat(0)
      .hand(BEARS)
      .battlefield('Forest', 'Forest')
      .build();
    g.act(0).cast(BEARS).pay();
    g.passAll();
    g.expect.zone(BEARS, 'battlefield');
  });

  test('a noncreature permanent that was not cast enters', () => {
    const g = table(2)
      .seat(0)
      .hand(ONE)
      .graveyard(RING)
      .battlefield(WARDEN, ...SWAMPS)
      .build();
    g.act(0).cast(ONE).targets([RING]).pay();
    g.passAll();
    g.expect.zone(RING, 'battlefield');
  });

  test('it does not exile itself, nor what enters with it', () => {
    const g = table(2)
      .seat(0)
      .hand(ALL)
      .graveyard(WARDEN, BEARS)
      .battlefield(...SWAMPS)
      .build();
    g.act(0).cast(ALL).pay();
    g.passAll();
    g.expect.zone(WARDEN, 'battlefield');
    g.expect.zone(BEARS, 'battlefield');
  });

  test('a noncreature that would enter as a copy of a creature is exiled', () => {
    const g = table(2)
      .seat(0)
      .hand(ONE)
      .graveyard(IDOL)
      .battlefield(WARDEN, BEARS, ...SWAMPS)
      .build();
    g.act(0).cast(ONE).targets([IDOL]).pay();
    g.passAll();
    g.act(0).choosePermanents(BEARS);
    g.expect.zone(IDOL, 'exile');
  });

  test('the same artifact that copies nothing enters', () => {
    const g = table(2)
      .seat(0)
      .hand(ONE)
      .graveyard(IDOL)
      .battlefield(WARDEN, ...SWAMPS)
      .build();
    g.act(0).cast(ONE).targets([IDOL]).pay();
    g.passAll();
    g.act(0).choosePermanents();
    g.expect.zone(IDOL, 'battlefield');
  });

  test('a land that is a creature is played, not cast, and is exiled', () => {
    const g = table(2).seat(1).battlefield(WARDEN).seat(0).hand(SPRITE).build();
    g.act(0).playLand(SPRITE);
    g.expect.zone(SPRITE, 'exile');
  });
});
