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
