// Forces of the Imperium deck, group C: Triumph of Saint Katherine, read from its real Oracle text and run by the engine.
// "When this creature is put into your graveyard from the battlefield, exile it and the top six cards of your library in a face-down pile. If you do, shuffle that pile and put it back on top of your library."
// Pins: CR 700.4 (put into a graveyard from the battlefield), CR 406.3 (face down), CR 701.24 (shuffle), CR 603.10a (the card the creature became), the ruling of 2024-01-12 (nothing is exiled
// with fewer than six cards in the library or with the card gone from the graveyard). The CR text was not available here: the numbers are those the engine's comments cite.
import { scenario } from '@commander-arena/engine/testing';
import { describe, expect, test } from 'vitest';
import { real } from './agatha-helpers';

const TRIUMPH = real('Triumph of Saint Katherine');
const BOLT = 'Lightning Bolt';
const SEVEN = ['Forest', 'Island', 'Swamp', 'Mountain', 'Plains', 'Forest', 'Island'];

describe('the parsed ability', () => {
  test('a death trigger of its own card with the pile effect', () => {
    expect(TRIUMPH.faces[0]?.abilities.find((a) => a.kind === 'triggered')).toMatchObject({
      trigger: { kind: 'dies', what: { kind: 'this' }, graveyardOwner: 'you' },
      effect: { kind: 'exilePileShuffleBack', objects: { kind: 'thisCard' }, count: 6 },
    });
  });
});

describe('Triumph of Saint Katherine in a game', () => {
  const world = (library: readonly string[], seats: 2 | 3 = 2) =>
    scenario({ seats })
      .define(TRIUMPH)
      .seat(0)
      .library(...library)
      .battlefield(TRIUMPH.name)
      .seat(1)
      .library('Plains', 'Plains', 'Plains')
      .hand(BOLT, 'Lightning Bolt')
      .battlefield('Mountain', 'Mountain')
      .at('precombatMain', { active: 1 })
      .build();

  const kill = (g: ReturnType<typeof world>) => {
    // A 5/5: two Lightning Bolts.
    g.act(1).cast('Lightning Bolt[1]', { targets: [TRIUMPH.name], pay: true });
    g.passAll();
    g.act(1).cast(BOLT, { targets: [TRIUMPH.name], pay: true });
    g.passAll();
  };

  test('dying with seven cards in the library: it and the top six go back on top, shuffled', () => {
    const g = world(SEVEN);
    const before = g.state.seats[0]?.library ?? [];
    kill(g);
    const library = g.state.seats[0]?.library ?? [];
    g.expect.zone(TRIUMPH.name, 'library', { seat: 0 });
    expect(library.length).toBe(8);
    expect(g.state.exile).toEqual([]);
    // The seventh card was not touched; it is still the bottom card.
    expect(library[7]).toBe(before[6]);
  });

  test('with fewer than six cards in the library, nothing is exiled and it stays in the graveyard', () => {
    const g = world(['Forest', 'Island']);
    kill(g);
    g.expect.zone(TRIUMPH.name, 'graveyard', { seat: 0 });
    expect(g.state.seats[0]?.library.length).toBe(2);
  });

  test('at three seats only its owner library is used', () => {
    const g = world(SEVEN, 3);
    kill(g);
    g.expect.zone(TRIUMPH.name, 'library', { seat: 0 });
    expect(g.state.seats[1]?.library.length).toBe(3);
  });
});
