// "Equipped creature gets +1/+1 for each land on the battlefield with the same name as the exiled card" (`linkedExileNameCount`, Strata Scythe), after "search your library for a land
// card, exile it" (a `linked` search destination). Pins: CR 607.2a (the two abilities are linked), CR 201.2 (names), CR 613.4c (layer 7c), CR 400.7 (a new object has no link).
// Cards are SYNTHETIC (src/cards/fixtures/synthetic-forged-in-stone.ts).
import { describe, expect, test } from 'vitest';
import { syntheticCard, validateCard } from '../src/index';
import { scenario } from '../src/testing/index';

const SCYTHE = 'SYNTHETIC Echo Scythe';
const BEARS = 'Grizzly Bears';
const SMASHER = 'SYNTHETIC Cache Smasher';
const LIBRARY = ['Forest', 'Island', 'Island', 'Island', 'Island', 'Island'];

const start = () =>
  scenario({ seats: 3 })
    .seat(0)
    .library(...LIBRARY)
    .hand(SCYTHE)
    .battlefield(BEARS, 'Forest', 'Forest', 'Plains')
    .seat(1)
    .library(...LIBRARY)
    .battlefield('Forest', 'Island')
    .seat(2)
    .library(...LIBRARY)
    .battlefield('Forest');

/** Cast the Scythe, let its trigger search, find `found` (nothing with null), and equip the Bears. */
const castAndEquip = (found: string | null) => {
  const g = start().build();
  g.act(0).cast(SCYTHE).pay();
  g.passAll();
  g.expect.pending('chooseCards', 0);
  if (found === null) g.act(0).chooseCards();
  else g.act(0).chooseCards(g.id({ name: found, zone: 'library', seat: 0, nth: 0 }));
  g.act(0).activate(SCYTHE).targets([BEARS]).pay();
  g.passAll();
  g.expect.attached(SCYTHE, BEARS);
  return g;
};

describe('a count of the lands named like the exiled card', () => {
  test('the card is valid', () => {
    expect(validateCard(syntheticCard(SCYTHE))).toEqual([]);
  });

  test("counts every player's lands of that name", () => {
    const g = castAndEquip('Forest');
    expect(g.find({ name: 'Forest', zone: 'exile' })).toHaveLength(1);
    // Two Forests of seat 0 (one paid for the Scythe), one of seat 1, one of seat 2.
    g.expect.pt(BEARS, 6, 6);
  });

  test('a land of another name is not counted', () => {
    const g = castAndEquip('Island');
    g.expect.pt(BEARS, 3, 3);
  });

  test('a Scythe destroyed before its trigger resolves exiles the land and links nothing', () => {
    const g = start().seat(0).hand(SMASHER).battlefield('Mountain').build();
    g.act(0).cast(SCYTHE).pay();
    g.pass().pass().pass();
    g.act(0).cast(SMASHER).targets([SCYTHE]).pay();
    g.pass().pass().pass();
    g.passAll();
    g.act(0).chooseCards(g.id({ name: 'Forest', zone: 'library', seat: 0, nth: 0 }));
    expect(g.find({ name: 'Forest', zone: 'exile' })).toHaveLength(1);
    g.expect.zone(SCYTHE, 'graveyard');
  });

  test('nothing exiled gives nothing', () => {
    const g = castAndEquip(null);
    g.expect.pt(BEARS, 2, 2);
  });
});
