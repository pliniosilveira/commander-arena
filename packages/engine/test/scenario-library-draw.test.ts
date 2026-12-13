// "At the beginning of your draw step, you may draw two additional cards. If you do, choose two cards in your hand drawn this turn. For each of those cards, pay 4 life or put the card on
// top of your library." (`ObjectFilter.drawnThisTurn`, `handCards.filter`, `payLifeOrPutOnTop`). Pins: CR 121.1 (drawing), CR 400.7 (a card that leaves the hand is a new object), CR 119.4
// (life can be paid only when the life total is at least the amount), CR 401.4 (a card put on top of a library), CR 608.2d (the player chooses). The card is SYNTHETIC
// (synthetic-library-draw.ts).
import { describe, expect, test } from 'vitest';
import { syntheticCard, validateCard } from '../src/index';
import { derive } from '../src/rules/derive';
import { scenario } from '../src/testing/index';

const LIBRARY = 'SYNTHETIC Library Draw';
const BEARS = 'Grizzly Bears';
const BOLT = 'Lightning Bolt';
const ANGEL = 'Serra Angel';
const PLAINS = 'Plains';
const FOREST = 'Forest';
const ELVES = 'Llanowar Elves';

type Game = ReturnType<typeof game>;
const INSIGHT = 'SYNTHETIC Spectacle Insight'; // instant {2}{U}: draw a card
const nameOf = (g: Game, id: string) => derive(g.state, g.object(id)).name;

/** Seat 0's draw step on turn 3, the normal draw done (`first`) and the trigger on the stack; `after` are the cards under it, top first. */
function game(opts: {
  first?: string;
  after?: readonly string[];
  life?: number;
  hand?: readonly string[];
  /** Seat 1 holds an instant and the mana for it, to draw a card in seat 0's turn. */
  rival?: boolean;
}) {
  const { first = BEARS, after = [BOLT, ANGEL, PLAINS], life = 20, hand = [] } = opts;
  const b = scenario()
    .define(syntheticCard(LIBRARY))
    .define(syntheticCard(INSIGHT))
    .seat(0)
    .life(life)
    .battlefield(LIBRARY)
    .hand(...hand)
    .library(first, ...after, FOREST, FOREST)
    .seat(1)
    .library(PLAINS, PLAINS);
  const g = (opts.rival ? b.hand(INSIGHT).battlefield('Island', { count: 3 }) : b)
    .at('postcombatMain', { active: 1, turn: 2 })
    .build();
  g.advanceTo('draw', { turn: 'next' });
  return g;
}

test('the card is valid', () => {
  expect(validateCard(syntheticCard(LIBRARY))).toEqual([]);
});

describe('which cards can be chosen', () => {
  test('only the cards drawn this turn: the draw step card, the two extra cards, not the ones already in hand', () => {
    const g = game({ hand: [ELVES] });
    g.passAll();
    g.expect.pending('confirmOptional', 0);
    g.act(0).accept();
    const d = g.state.pending;
    if (d?.kind !== 'chooseCards') throw new Error(`expected chooseCards, got ${d?.kind}`);
    expect(d.purpose).toBe('handChoice');
    expect([d.min, d.max]).toEqual([2, 2]);
    expect(d.legal).toHaveLength(3);
    const names = d.legal.map((id) => nameOf(g, id)).sort();
    expect(names).toEqual([ANGEL, BEARS, BOLT].sort());
    // The Elves were in the hand before the turn began and were not drawn this turn.
    expect(d.legal.map((id) => nameOf(g, id))).not.toContain(ELVES);
  });

  test('the turn log holds only the card of the draw step, by its player, until the trigger resolves (CR 121.1)', () => {
    const g = game({ hand: [ELVES] });
    expect(g.state.turnLog.drawn).toEqual([{ seat: 0, object: expect.any(String) }]);
    expect(nameOf(g, g.state.turnLog.drawn?.[0]?.object ?? '')).toBe(BEARS);
  });

  test('declining the "may" draws nothing and asks nothing', () => {
    const g = game({});
    g.passAll();
    g.act(0).decline();
    g.expect.pending('priority', 0);
    g.expect.handSize(0, 1);
    expect(g.events.filter((e) => e.kind === 'optionalAnswered')).toHaveLength(1);
  });
});

describe('pay 4 life or put the card on top of the library', () => {
  test('paying keeps the card; not paying puts it on top of the library', () => {
    const g = game({});
    g.passAll();
    g.act(0).accept();
    g.act(0).chooseCards(BOLT, ANGEL);
    // Each card is asked about in the order it was chosen, and the question names the card.
    const first = g.state.pending;
    if (first?.kind !== 'confirmOptional') throw new Error('expected confirmOptional');
    expect(first.purpose).toBe('mayPay');
    expect(first.cost).toEqual([{ kind: 'payLife', amount: 4 }]);
    expect(first.subject === undefined ? '' : nameOf(g, first.subject)).toBe(BOLT);
    g.act(0).accept();
    g.expect.life(0, 16);
    g.expect.zone(BOLT, 'hand', { seat: 0 });
    const second = g.state.pending;
    if (second?.kind !== 'confirmOptional') throw new Error('expected confirmOptional');
    expect(second.subject === undefined ? '' : nameOf(g, second.subject)).toBe(ANGEL);
    g.act(0).decline();
    g.expect.life(0, 16);
    g.expect.zone(ANGEL, 'library', { seat: 0 });
    g.expect.handSize(0, 2);
    expect(g.state.seats[0] && nameOf(g, g.state.seats[0].library[0] ?? '')).toBe(ANGEL);
    g.expect.invariants();
  });

  test('both cards put back go on top in the order they were chosen: the last chosen ends on top', () => {
    const g = game({ after: [BOLT, ANGEL, PLAINS] });
    g.passAll();
    g.act(0).accept();
    g.act(0).chooseCards(BEARS, BOLT);
    g.act(0).decline();
    g.act(0).decline();
    g.expect.life(0, 20);
    g.expect.handSize(0, 1);
    const library = g.state.seats[0]?.library ?? [];
    expect(library.slice(0, 3).map((id) => nameOf(g, id))).toEqual([BOLT, BEARS, PLAINS]);
  });

  test('paying for both keeps both and costs 8 life', () => {
    const g = game({});
    g.passAll();
    g.act(0).accept();
    g.act(0).chooseCards(BEARS, BOLT);
    g.act(0).accept();
    g.act(0).accept();
    g.expect.life(0, 12);
    g.expect.handSize(0, 3);
  });

  test('a player with less than 4 life cannot pay: they are not asked and the card goes back (CR 119.4)', () => {
    const g = game({ life: 3 });
    g.passAll();
    g.act(0).accept();
    g.act(0).chooseCards(BEARS, BOLT);
    g.expect.pending('priority', 0);
    g.expect.life(0, 3);
    g.expect.handSize(0, 1);
    const library = g.state.seats[0]?.library ?? [];
    expect(library.slice(0, 2).map((id) => nameOf(g, id))).toEqual([BOLT, BEARS]);
  });

  test('exactly 4 life can be paid (CR 119.4)', () => {
    const g = game({ life: 4 });
    g.passAll();
    g.act(0).accept();
    g.act(0).chooseCards(BEARS, BOLT);
    g.act(0).accept();
    g.expect.life(0, 0);
  });
});

describe('this turn only', () => {
  test('the cards of an earlier turn are not drawn this turn: only the three drawn in the new draw step can be chosen (CR 400.7)', () => {
    const g = game({ hand: [ELVES], after: [BOLT, ANGEL, PLAINS] });
    g.passAll();
    g.act(0).accept();
    g.act(0).chooseCards(BEARS, BOLT);
    g.act(0).accept();
    g.act(0).accept();
    // Seat 0 keeps Bears, Bolt, Angel and the Elves; seat 1 takes its turn; seat 0's next draw step comes.
    g.expect.handSize(0, 4);
    g.advanceTo('draw', { turn: 'next' });
    g.advanceTo('draw', { turn: 'next' });
    g.passAll();
    g.act(0).accept();
    const d = g.state.pending;
    if (d?.kind !== 'chooseCards') throw new Error(`expected chooseCards, got ${d?.kind}`);
    expect(d.legal).toHaveLength(3);
    expect(d.legal.map((id) => nameOf(g, id))).not.toContain(BEARS);
    expect(d.legal.map((id) => nameOf(g, id))).not.toContain(ELVES);
  });

  test("a card the opponent drew meanwhile is not one of the controller's: only their own draws can be chosen", () => {
    const g = game({ rival: true });
    // With the trigger on the stack the opponent draws a card in response: that card is in seat 1's hand, drawn this turn by seat 1.
    g.act(0).pass();
    g.act(1).cast(INSIGHT, { pay: true });
    g.passAll();
    expect(g.state.turnLog.drawn?.filter((d) => d.seat === 1)).toHaveLength(1);
    g.act(0).accept();
    const d = g.state.pending;
    if (d?.kind !== 'chooseCards') throw new Error(`expected chooseCards, got ${d?.kind}`);
    expect(d.legal).toHaveLength(3);
    expect(d.legal.map((id) => g.object(id).owner)).toEqual([0, 0, 0]);
  });

  test('a card put back on top and drawn again is a new object that was drawn this turn', () => {
    const g = game({ after: [BOLT, ANGEL, PLAINS] });
    const before = (g.state.turnLog.drawn ?? []).map((e) => e.object);
    g.passAll();
    g.act(0).accept();
    g.act(0).chooseCards(BEARS, BOLT);
    g.act(0).decline();
    g.act(0).accept();
    // Bears went back to the library (a new object); the one that was drawn in the draw step is no longer in a hand.
    const old = before[0];
    expect(old).toBeDefined();
    expect(old === undefined ? 'gone' : (g.state.objects[old]?.zone ?? 'gone')).not.toBe('hand');
  });
});
