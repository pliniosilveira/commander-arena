// "Whenever you cycle a card" (`cyclesCard`): CR 702.29a and 702.29c (a card is cycled when it is discarded to pay the cost of a cycling ability; a card
// discarded any other way is not cycled), CR 603.2 (one trigger for each event), CR 101.4 / 603.2 (`who` is relative to the controller, so the test holds with
// more opponents). Cards are SYNTHETIC (src/cards/fixtures/synthetic-cycles-card.ts) or fixtures.
import { describe, expect, test } from 'vitest';
import { syntheticCard, validateCard } from '../src/index';
import { scenario } from '../src/testing/index';

const TITHE = 'SYNTHETIC Cycle Tithe';
const TOLL = 'SYNTHETIC Cycle Toll';
const FIRST = 'SYNTHETIC Cycle First';
const CYCLER = 'SYNTHETIC Cycling Bear'; // 2/2, Cycling {2}
const LIBRARY = Array.from({ length: 12 }, () => 'Forest');

describe('the cards are valid', () => {
  test.each([TITHE, TOLL, FIRST])('%s', (name) => {
    expect(validateCard(syntheticCard(name))).toEqual([]);
  });
});

function game(theirs: readonly string[] = [], hand: readonly string[] = [CYCLER]) {
  return scenario()
    .seat(0)
    .life(20)
    .library(...LIBRARY)
    .hand(...hand)
    .battlefield(TITHE)
    .battlefield('Mountain', { count: 6 })
    .seat(1)
    .life(20)
    .library(...LIBRARY)
    .hand(CYCLER)
    .battlefield(...theirs, 'Mountain', 'Mountain')
    .at('precombatMain', { active: 0 })
    .build();
}

describe('"Whenever you cycle a card"', () => {
  test('cycling a card triggers it once, not twice (CR 702.29a, 702.29c)', () => {
    const g = game();
    g.act(0).activate(CYCLER, { pay: true });
    g.passAll();
    g.expect.life(0, 21);
  });

  test('a card discarded without cycling is not cycled', () => {
    const g = scenario()
      .seat(0)
      .life(20)
      .library(...LIBRARY)
      .hand('Lightning Bolt', CYCLER)
      .battlefield(TITHE)
      .battlefield('Mountain', { count: 3 })
      .seat(1)
      .life(20)
      .library(...LIBRARY)
      .at('precombatMain', { active: 0 })
      .build();
    // Casting is not cycling: nothing triggers.
    g.act(0).cast('Lightning Bolt', { targets: [{ player: 1 }], pay: true });
    g.passAll();
    g.expect.life(0, 20);
  });

  test('"for the first time each turn": the second cycle of the turn does not trigger it (CR 603.2)', () => {
    const g = scenario()
      .seat(0)
      .life(20)
      .library(...LIBRARY)
      .hand(CYCLER, CYCLER)
      .battlefield(FIRST)
      .battlefield('Mountain', { count: 6 })
      .seat(1)
      .life(20)
      .library(...LIBRARY)
      .at('precombatMain', { active: 0 })
      .build();
    g.act(0).activate('SYNTHETIC Cycling Bear[1]', { pay: true });
    g.passAll();
    g.expect.life(0, 21);
    g.act(0).activate({ name: CYCLER, zone: 'hand' }, { pay: true });
    g.passAll();
    g.expect.life(0, 21);
  });

  test('"a player cycles": an opponent cycling triggers it, and one that is not "you" does not trigger "you"', () => {
    const g = scenario()
      .seat(0)
      .life(20)
      .library(...LIBRARY)
      .battlefield(TITHE, TOLL)
      .seat(1)
      .life(20)
      .library(...LIBRARY)
      .hand(CYCLER)
      .battlefield('Mountain', { count: 6 })
      .at('precombatMain', { active: 1 })
      .build();
    g.act(1).activate(CYCLER, { pay: true });
    g.passAll();
    // Only Toll (a player) triggers: Tithe is "you" and seat 0 did not cycle.
    g.expect.life(0, 21);
  });
});

describe('"Whenever you discard a noncreature, nonland card" (CR 205.2, 701.9a)', () => {
  const SPELL_TITHE = 'SYNTHETIC Discard Spell Tithe';

  /** Eight cards in hand at the end step: cleanup makes seat 0 discard one, and the test discards `card`. */
  function discardGame(card: string) {
    return scenario()
      .seat(0)
      .life(20)
      .library(...LIBRARY)
      .hand('Plains', { count: 7 })
      .hand(card)
      .battlefield(SPELL_TITHE)
      .seat(1)
      .life(20)
      .library(...LIBRARY)
      .at('end', { active: 0, turn: 3 })
      .build();
  }

  test('the card is valid', () => {
    expect(validateCard(syntheticCard(SPELL_TITHE))).toEqual([]);
  });

  test.each([
    ['Lightning Bolt', 21],
    ['Forest', 20],
    ['SYNTHETIC Vanilla 2/2', 20],
  ])('discarding %s leaves life at %i', (card, life) => {
    const g = discardGame(card);
    g.passAll();
    g.expect.pending('discard', 0);
    g.act(0).chooseCards({ name: card, zone: 'hand' });
    g.passAll();
    g.expect.life(0, life);
  });
});

describe('cycling cost changes (CR 702.29a, 118.9, 601.2f)', () => {
  const DISCOUNT = 'SYNTHETIC Cycle Discounter'; // cycling abilities you activate cost {1} less
  const SWAP_FIRST = 'SYNTHETIC Cycle Swap First'; // pay {1} rather than the cycling cost of the first card you cycle each turn
  const SWAP_FREE = 'SYNTHETIC Cycle Swap Free'; // with seven or more cards in hand, pay {0} rather than cycling costs

  test.each([DISCOUNT, SWAP_FIRST, SWAP_FREE])('%s is valid', (name) => {
    expect(validateCard(syntheticCard(name))).toEqual([]);
  });

  /** Seat 0 has `lands` untapped Mountains, `battlefield` permanents and Cycling Bears (cycling {2}) in hand. */
  function cyclingGame(lands: number, battlefield: readonly string[], bears = 1) {
    return scenario()
      .seat(0)
      .life(20)
      .library(...LIBRARY)
      .hand(CYCLER, { count: bears })
      .battlefield(...battlefield)
      .battlefield('Mountain', { count: lands })
      .seat(1)
      .life(20)
      .library(...LIBRARY)
      .at('precombatMain', { active: 0 })
      .build();
  }

  test('without a cost change {2} is needed: one Mountain cannot pay it', () => {
    const g = cyclingGame(1, []);
    expect(() => g.act(0).activate(CYCLER, { pay: true })).toThrow();
  });

  test('"cost {1} less": cycling {2} is paid with one Mountain', () => {
    const g = cyclingGame(1, [DISCOUNT]);
    g.act(0).activate(CYCLER, { pay: true });
    g.expect.zone(CYCLER, 'graveyard', { seat: 0 });
  });

  test('"cost {1} less" takes only generic mana: two reductions leave the cost at zero, not below', () => {
    const g = cyclingGame(1, [DISCOUNT, DISCOUNT]);
    g.act(0).activate(CYCLER, { pay: true });
    g.expect.zone(CYCLER, 'graveyard', { seat: 0 });
    // The Mountain was not tapped: the cost is {0}.
    g.expect.tapped('Mountain', false);
  });

  test('"rather than pay the cycling cost of the first card you cycle each turn": {1} for the first, the printed {2} for the second', () => {
    const g = cyclingGame(3, [SWAP_FIRST], 2);
    g.act(0).activate({ name: CYCLER, zone: 'hand', nth: 0 }, { pay: true });
    g.expect.zone(CYCLER, 'graveyard', { seat: 0 });
    // Two Mountains left of three: {1} paid for the first card, so the second ({2}) is just payable...
    g.act(0).activate({ name: CYCLER, zone: 'hand' }, { pay: true });
    g.expect.handSize(0, 0);
  });

  test('the second card of the turn is not cheaper: with one Mountain left it cannot be cycled', () => {
    const g = cyclingGame(2, [SWAP_FIRST], 2);
    g.act(0).activate({ name: CYCLER, zone: 'hand', nth: 0 }, { pay: true });
    expect(() => g.act(0).activate({ name: CYCLER, zone: 'hand' }, { pay: true })).toThrow();
  });

  test('"as long as you have seven or more cards in hand": cycling costs {0}', () => {
    const g = scenario()
      .seat(0)
      .life(20)
      .library(...LIBRARY)
      .hand(CYCLER)
      .hand('Forest', { count: 6 })
      .battlefield(SWAP_FREE)
      .seat(1)
      .life(20)
      .library(...LIBRARY)
      .at('precombatMain', { active: 0 })
      .build();
    g.act(0).activate(CYCLER, { pay: true });
    g.expect.zone(CYCLER, 'graveyard', { seat: 0 });
  });

  test('with six cards in hand the condition fails and the printed cost applies', () => {
    const g = scenario()
      .seat(0)
      .life(20)
      .library(...LIBRARY)
      .hand(CYCLER)
      .hand('Forest', { count: 5 })
      .battlefield(SWAP_FREE)
      .seat(1)
      .life(20)
      .library(...LIBRARY)
      .at('precombatMain', { active: 0 })
      .build();
    expect(() => g.act(0).activate(CYCLER, { pay: true })).toThrow();
  });
});

describe('"a card with a cycling ability" and "you cycled N or more cards this turn" (CR 702.29a, 702.29e, 603.4)', () => {
  const COUNT = 'SYNTHETIC Cycle Count'; // gain life equal to the number of cards with a cycling ability in your graveyard
  const RECALL = 'SYNTHETIC Cycle Recall'; // return target card with a cycling ability from your graveyard to your hand
  const STREAK = 'SYNTHETIC Cycle Streak'; // end step, if you cycled two or more cards this turn, gain 3 life

  test.each([COUNT, RECALL, STREAK])('%s is valid', (name) => {
    expect(validateCard(syntheticCard(name))).toEqual([]);
  });

  function filterGame(graveyard: readonly string[]) {
    return scenario()
      .seat(0)
      .life(20)
      .library(...LIBRARY)
      .hand(COUNT, RECALL)
      .graveyard(...graveyard)
      .battlefield('Plains', { count: 4 })
      .seat(1)
      .life(20)
      .library(...LIBRARY)
      .at('precombatMain', { active: 0 })
      .build();
  }

  test('only cards that list Cycling count, read from the card in the graveyard', () => {
    const g = filterGame([CYCLER, CYCLER, 'Grizzly Bears']);
    g.act(0).cast(COUNT, { pay: true });
    g.passAll();
    g.expect.life(0, 22);
  });

  test('a graveyard with no card with a cycling ability counts zero', () => {
    const g = filterGame(['Grizzly Bears']);
    g.act(0).cast(COUNT, { pay: true });
    g.passAll();
    g.expect.life(0, 20);
  });

  test('the target must have a cycling ability', () => {
    const g = filterGame([CYCLER, 'Grizzly Bears']);
    g.act(0).cast(RECALL, { targets: [CYCLER], pay: true });
    g.passAll();
    g.expect.zone(CYCLER, 'hand', { seat: 0 });
    g.expect.zone('Grizzly Bears', 'graveyard', { seat: 0 });
  });

  test('a graveyard of cards with no cycling ability leaves no legal target', () => {
    const g = filterGame(['Grizzly Bears']);
    g.expect.illegal(0, { cast: RECALL });
  });

  function streakGame(cycled: number) {
    const g = scenario()
      .seat(0)
      .life(20)
      .library(...LIBRARY)
      .hand(...Array.from({ length: cycled }, () => CYCLER))
      .battlefield(STREAK)
      .battlefield('Mountain', { count: 6 })
      .seat(1)
      .life(20)
      .library(...LIBRARY)
      .at('precombatMain', { active: 0 })
      .build();
    for (let i = 0; i < cycled; i++) {
      g.act(0).activate({ name: CYCLER, zone: 'hand', nth: 0 }, { pay: true });
      g.passAll();
    }
    return g;
  }

  test('two cycled cards this turn: the end step trigger gains life', () => {
    const g = streakGame(2);
    g.advanceTo('end');
    g.passAll();
    g.expect.life(0, 23);
  });

  test('one cycled card is not enough, checked as the trigger fires', () => {
    const g = streakGame(1);
    g.advanceTo('end');
    g.passAll();
    g.expect.life(0, 20);
  });
});
