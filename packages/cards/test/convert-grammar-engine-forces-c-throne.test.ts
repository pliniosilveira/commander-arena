// Forces of the Imperium deck, group C: The Golden Throne, read from its real Oracle text and run by the engine.
// "If you would lose the game, instead exile The Golden Throne and your life total becomes 1." / "{T}, Sacrifice a creature: Add three mana in any combination of colors."
// Pins: CR 104.3 (ways to lose), CR 614.1a (replacement effect of a permanent), CR 119.5 (a life total that becomes a number). The CR text was not available here: the numbers are those the
// engine's comments cite.
import { scenario } from '@commander-arena/engine/testing';
import { describe, expect, test } from 'vitest';
import { real } from './agatha-helpers';

const THRONE = real('The Golden Throne');
const BOLT = 'Lightning Bolt';
const LIBRARY = Array.from({ length: 12 }, () => 'Plains');

describe('the parsed abilities', () => {
  test('the loss of the game is replaced; the mana ability is read as before', () => {
    expect(THRONE.faces[0]?.abilities[0]).toEqual({
      kind: 'replacement',
      replacement: { kind: 'loseGameInstead', lifeTotal: 1 },
    });
    expect(THRONE.faces[0]?.abilities[1]).toMatchObject({ kind: 'mana' });
  });
});

describe('The Golden Throne in a game', () => {
  const world = (seats: 2 | 3 = 2) =>
    scenario({ seats })
      .define(THRONE)
      .seat(0)
      .life(3)
      .library(...LIBRARY)
      .battlefield(THRONE.name)
      .seat(1)
      .library(...LIBRARY)
      .hand(BOLT)
      .battlefield('Mountain')
      .at('precombatMain', { active: 1 })
      .build();

  test('lethal damage: it is exiled, the life total becomes 1 and the game goes on', () => {
    const g = world();
    g.act(1).cast(BOLT, { targets: [{ player: 0 }], pay: true });
    g.passAll();
    g.expect.life(0, 1);
    g.expect.hasLost(0, false);
    g.expect.zone(THRONE.name, 'exile', { seat: 0 });
    expect(g.state.result).toBeNull();
  });

  test('at three seats the other players are unaffected', () => {
    const g = world(3);
    g.act(1).cast(BOLT, { targets: [{ player: 0 }], pay: true });
    g.passAll();
    g.expect.life(0, 1);
    g.expect.hasLost(1, false);
    g.expect.hasLost(2, false);
  });
});
