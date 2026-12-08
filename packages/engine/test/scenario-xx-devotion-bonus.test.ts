// "Your devotion to each color and each combination of colors is increased by one." (CR 700.5; the static `devotionBonus`), through the engine. Cards are SYNTHETIC
// (src/cards/fixtures/synthetic-devotion-bonus.ts); the readers of devotion are the fixtures of scenario-xx-amounts.test.ts.
import { describe, expect, test } from 'vitest';
import { syntheticCard, validateCard } from '../src/index';
import { scenario } from '../src/testing/index';

const ALTAR = 'SYNTHETIC Devotion Altar';
const DEVOTION = 'SYNTHETIC Blood Devotion'; // gain life equal to your devotion to black and red
const MERCHANT = 'SYNTHETIC Dark Merchant'; // enters: each opponent loses X, X = devotion to black; you gain it
const IDOL = 'SYNTHETIC Hybrid Idol'; // artifact {B}{B/R}{2/B}{G/P}{1}: devotion to black and red 3
const BODY = 'SYNTHETIC White Devotion Body'; // {W}{W} toughness equal to your devotion to white
const LIB = Array.from({ length: 12 }, () => 'Plains');

type Builder = ReturnType<typeof scenario>;

function table(seats: 2 | 3 | 4, mine: (b: Builder) => Builder, other: (b: Builder) => Builder) {
  let b = scenario({ seats });
  for (let i = 0; i < seats; i++)
    b = b
      .seat(i)
      .life(20)
      .library(...LIB);
  b = other(b.seat(1)).seat(0);
  return mine(b).at('precombatMain').build();
}

describe('the card is valid', () => {
  test(ALTAR, () => expect(validateCard(syntheticCard(ALTAR))).toEqual([]));

  test('the bonus is a whole number of at least 1', () => {
    const card = syntheticCard(ALTAR);
    const face = card.faces[0];
    if (face === undefined) throw new Error('no face');
    const edit = (amount: unknown) =>
      validateCard({
        ...card,
        faces: [
          { ...face, abilities: [{ kind: 'static', static: { kind: 'devotionBonus', amount } }] },
        ],
      } as never);
    expect(edit(0)).not.toEqual([]);
    expect(edit(1.5)).not.toEqual([]);
    expect(edit(2)).toEqual([]);
  });
});

describe.each([2, 3, 4] as const)('devotionBonus with %i seats (CR 700.5)', (seats) => {
  const cast = (b: Builder) =>
    b.hand(DEVOTION).battlefield('Swamp').battlefield('Mountain').battlefield(IDOL);
  const same = (b: Builder) => b;

  test('without the Altar the devotion to black and red is 3', () => {
    const g = table(seats, cast, same);
    g.act(0).cast(DEVOTION, { pay: true });
    g.passAll();
    g.expect.life(0, 23);
  });

  test('one Altar adds one to the devotion to a combination of colors, not one for each color', () => {
    const g = table(seats, (b) => cast(b).battlefield(ALTAR), same);
    g.act(0).cast(DEVOTION, { pay: true });
    g.passAll();
    g.expect.life(0, 24);
  });

  test('two Altars add two', () => {
    const g = table(
      seats,
      (b) => cast(b).battlefield(ALTAR, { label: 'a' }).battlefield(ALTAR, { label: 'b' }),
      same,
    );
    g.act(0).cast(DEVOTION, { pay: true });
    g.passAll();
    g.expect.life(0, 25);
  });

  test("another player's Altar adds nothing to my devotion", () => {
    const g = table(seats, cast, (b) => b.battlefield(ALTAR));
    g.act(0).cast(DEVOTION, { pay: true });
    g.passAll();
    g.expect.life(0, 23);
  });

  test('the bonus reaches a single color too', () => {
    const g = table(
      seats,
      (b) => b.hand(MERCHANT).battlefield('Swamp', { count: 5 }).battlefield(ALTAR),
      same,
    );
    g.act(0).cast(MERCHANT, { pay: true });
    g.passAll();
    // The Merchant's own {B}{B} and the Altar's one: each opponent loses 3, and you gain it all.
    for (let s = 1; s < seats; s++) g.expect.life(s, 17);
    g.expect.life(0, 20 + 3 * (seats - 1));
  });

  test('a creature whose toughness is a devotion grows with it', () => {
    const g = table(seats, (b) => b.battlefield(BODY).battlefield(ALTAR), same);
    // {W}{W} is devotion 2, the Altar one more.
    g.expect.pt(BODY, 2, 3);
  });
});
