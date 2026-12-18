// "This ability costs {1} more to activate for each card in your hand" (Loreseeker's Stone): the generic part of an activated ability's
// mana cost goes up by an amount that reads the game as the ability is activated (`costIncreasedBy`).
// Pins: CR 601.2f (the total cost is the cost plus all increases, minus all reductions, locked in once determined), CR 602.2b
// (activating follows the casting steps), CR 118.7a (reductions take generic mana only: an increase is generic mana too).
// The card is SYNTHETIC (src/cards/fixtures/synthetic-ability-costs.ts).
import { describe, expect, test } from 'vitest';
import { syntheticCard, validateCard } from '../src/index';
import { twoSeatGame } from './two-seat-helpers';

const LAMP = 'SYNTHETIC Heavy Lamp'; // {3},{T}: draw three; {1} more for each card in your hand
const TRINKET = 'SYNTHETIC Trinket 1';
const BEARS = 'Grizzly Bears';

const canActivate = (g: ReturnType<typeof twoSeatGame>, card: string): boolean =>
  g.legalActions(0).some((a) => a.kind === 'activate' && a.object === g.id(card));

/** The mana symbols the ability on the stack was paid with. */
const paidFor = (g: ReturnType<typeof twoSeatGame>): readonly string[] => {
  const top = g.state.stack[g.state.stack.length - 1];
  const ability = top === undefined ? undefined : g.state.objects[top]?.stack?.ability;
  if (ability?.kind !== 'activated') return [];
  return ability.cost.flatMap((c) => (c.kind === 'mana' ? c.symbols : []));
};

test('the card is valid', () => {
  expect(validateCard(syntheticCard(LAMP))).toEqual([]);
});

describe('"costs {1} more to activate for each card in your hand" (CR 601.2f)', () => {
  test('with an empty hand the printed cost is paid: {3}', () => {
    const g = twoSeatGame((b) => b.battlefield(LAMP).battlefield('Mountain', { count: 3 }));
    expect(canActivate(g, LAMP)).toBe(true);
    g.act(0).activate(LAMP, { pay: true });
    expect(paidFor(g)).toEqual(['3']);
    g.passAll();
    g.expect.handSize(0, 3);
    g.expect.invariants();
  });

  test('each card in hand adds {1}: two cards make it {5}', () => {
    const g = twoSeatGame((b) =>
      b.battlefield(LAMP).hand(BEARS, { count: 2 }).battlefield('Mountain', { count: 5 }),
    );
    expect(canActivate(g, LAMP)).toBe(true);
    g.act(0).activate(LAMP, { pay: true });
    expect(paidFor(g)).toEqual(['5']);
    g.passAll();
    g.expect.handSize(0, 5);
  });

  test('four lands do not pay for it with two cards in hand', () => {
    const g = twoSeatGame((b) =>
      b.battlefield(LAMP).hand(BEARS, { count: 2 }).battlefield('Mountain', { count: 4 }),
    );
    expect(canActivate(g, LAMP)).toBe(false);
  });

  test("an opponent's hand is not counted", () => {
    const g = twoSeatGame(
      (b) => b.battlefield(LAMP).battlefield('Mountain', { count: 3 }),
      (b) => b.hand(TRINKET, { count: 4 }),
    );
    expect(canActivate(g, LAMP)).toBe(true);
    g.act(0).activate(LAMP, { pay: true });
    expect(paidFor(g)).toEqual(['3']);
  });
});
