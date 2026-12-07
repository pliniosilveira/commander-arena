// Nicol Bolas, the Ravager // Nicol Bolas, the Arisen (issue 143), read from the golden corpus through the grammar with no override and played with the scenario DSL.
// Pins: "Exile all but the bottom card of target player's library." (CR 701.13 Exile, CR 401.1 Library, CR 115.1 targets; rules text unchecked): only the library of the target player is
// touched, the bottom card stays, and a library of one card loses nothing. Four seats: the other opponents and the controller are untouched.
import { scenario } from '@commander-arena/engine/testing';
import { describe, expect, test } from 'vitest';
import { real } from './agatha-helpers';

const BOLAS = real('Nicol Bolas, the Ravager // Nicol Bolas, the Arisen');

const MINUS_TWELVE =
  BOLAS.faces[1]?.abilities.findIndex(
    (a) => a.kind === 'activated' && a.cost.some((c) => c.kind === 'loyalty' && c.change === -12),
  ) ?? -1;

type Library = readonly string[];

function build(l0: Library, l1: Library, l2: Library, l3: Library) {
  return scenario({ seats: 4 })
    .define(BOLAS)
    .seat(0)
    .library(...l0)
    .battlefield(BOLAS.name, { face: 1, counters: { loyalty: 12 }, label: 'bolas' })
    .seat(1)
    .library(...l1)
    .seat(2)
    .library(...l2)
    .seat(3)
    .library(...l3)
    .at('precombatMain', { active: 0, turn: 3 })
    .build();
}

describe('Nicol Bolas, the Arisen -12', () => {
  test('the ability is read', () => {
    expect(MINUS_TWELVE).toBeGreaterThanOrEqual(0);
  });

  test('exiles every card but the bottom one of the target library, and no other library', () => {
    const g = build(
      ['Plains', 'Plains'],
      ['Island', 'Island', 'Island'],
      ['Forest', 'Forest', 'Forest', 'Forest', 'Swamp'],
      ['Mountain', 'Mountain', 'Mountain'],
    );
    g.act(0).activate('bolas', { ability: MINUS_TWELVE, targets: [{ player: 2 }] });
    g.passAll();
    g.expect.librarySize(2, 1);
    g.expect.zone('Swamp', 'library', { seat: 2 });
    g.expect.zone('Forest', 'exile', { seat: 2, count: 4 });
    g.expect.librarySize(0, 2);
    g.expect.librarySize(1, 3);
    g.expect.librarySize(3, 3);
  });

  test('a library of one card loses nothing', () => {
    const g = build(['Plains', 'Plains'], ['Island'], ['Forest'], ['Mountain']);
    g.act(0).activate('bolas', { ability: MINUS_TWELVE, targets: [{ player: 1 }] });
    g.passAll();
    g.expect.librarySize(1, 1);
    g.expect.zone('Island', 'library', { seat: 1 });
  });

  test('the controller may be the target: all but the bottom card of their own library', () => {
    const g = build(['Plains', 'Plains', 'Swamp'], ['Island'], ['Forest'], ['Mountain']);
    g.act(0).activate('bolas', { ability: MINUS_TWELVE, targets: [{ player: 0 }] });
    g.passAll();
    g.expect.librarySize(0, 1);
    g.expect.zone('Swamp', 'library', { seat: 0 });
  });
});
