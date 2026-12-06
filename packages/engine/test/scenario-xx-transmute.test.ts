// Transmute (CR 702.53a): "Transmute [cost]" means "[Cost], Discard this card: Search your library for a card with the same mana value as the discarded card, reveal it, put it into
// your hand, then shuffle. Activate only as a sorcery." Cards are SYNTHETIC (src/cards/fixtures/synthetic-keywords.ts) or real fixtures.
// Pins: CR 702.53a (from the hand, discard as a cost, the same mana value as the card discarded, sorcery timing), CR 701.23b (a search for a stated quality may find nothing),
// CR 701.20 (the card found is revealed), CR 701.24 (the library is shuffled).
import { describe, expect, test } from 'vitest';
import { syntheticCard, validateCard } from '../src/index';
import { scenario } from '../src/testing/index';

const MIXTURE = 'SYNTHETIC Transmuter'; // mana value 2, Transmute {1}

describe('Transmute {1} on a card of mana value 2', () => {
  const build = (step: 'precombatMain' | 'beginningOfCombat' = 'precombatMain') =>
    scenario()
      .seat(0)
      .hand(MIXTURE)
      .battlefield('Mountain')
      .library('Sol Ring', 'Lightning Bolt', 'Grizzly Bears', 'Divination', 'Counterspell')
      .seat(1)
      .library('Plains')
      .at(step, { active: 0 })
      .build();

  test('the card is valid', () => {
    expect(validateCard(syntheticCard(MIXTURE))).toEqual([]);
  });

  test('the cost is paid and the card discarded, then the search offers cards of mana value 2 only', () => {
    const g = build();
    g.act(0).activate(MIXTURE, { pay: true });
    g.expect.zone(MIXTURE, 'graveyard', { seat: 0 });
    g.expect.tapped({ name: 'Mountain', zone: 'battlefield' });
    g.passAll();
    g.expect.pending('chooseCards', 0);
    const d = g.state.pending;
    if (d?.kind !== 'chooseCards') throw new Error('expected the search');
    expect(d.min).toBe(0); // CR 701.23b
    expect(d.max).toBe(1);
    expect(d.reveal).toBe(true);
    // The Bears and the Counterspell: not the cards of mana value 1 (Sol Ring, Bolt) or 3 (Divination).
    expect(d.legal).toHaveLength(2);
  });

  test('the card chosen is revealed and goes to the hand, then the library is shuffled', () => {
    const g = build();
    g.act(0).activate(MIXTURE, { pay: true });
    g.passAll();
    const mark = g.mark();
    g.act(0).chooseCards('Grizzly Bears');
    g.expect.zone('Grizzly Bears', 'hand', { seat: 0 });
    g.expect.librarySize(0, 4);
    g.expect.eventLog(
      [
        { kind: 'librarySearched', seat: 0, found: 1 },
        { kind: 'cardsRevealed', seat: 0, names: ['Grizzly Bears'] },
        { kind: 'zoneChanged', fromZone: 'library', toZone: 'hand' },
        { kind: 'libraryShuffled', seat: 0 },
      ],
      { since: mark },
    );
    g.expect.invariants();
  });

  test('"Activate only as a sorcery" (CR 702.53a, 602.5d): not outside the main phase of the player', () => {
    const g = build('beginningOfCombat');
    expect(() => g.act(0).activate(MIXTURE, { pay: true })).toThrow();
  });
});
