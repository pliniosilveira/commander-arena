// "If you would lose the game, instead exile ~ and your life total becomes 1" (The Golden Throne): the replacement `loseGameInstead` (CR 104.3, 614.1a, 119.5, 614.5) of the
// permanents a player controls, for the losses of the state-based actions and of an effect. Cards are SYNTHETIC (src/cards/fixtures/synthetic-lose-replacement.ts).
import { describe, expect, test } from 'vitest';
import { syntheticCard, validateCard } from '../src/index';
import { scenario } from '../src/testing/index';

const RELIC = 'SYNTHETIC Last Breath Relic';
const RELIC_TWO = 'SYNTHETIC Last Breath Relic Two';
const HERALD = 'SYNTHETIC Doom Herald'; // "At the beginning of your end step, each opponent loses the game."
const BOLT = 'Lightning Bolt';
const LIBRARY = Array.from({ length: 12 }, () => 'Plains');

describe('the cards are valid', () => {
  test.each([RELIC, RELIC_TWO])('%s', (name) => {
    expect(validateCard(syntheticCard(name))).toEqual([]);
  });

  test('the life total is a positive whole number', () => {
    const card = syntheticCard(RELIC);
    const bad = {
      ...card,
      faces: card.faces.map((face) => ({
        ...face,
        abilities: [
          { kind: 'replacement' as const, replacement: { kind: 'loseGameInstead' as const, lifeTotal: 0 } },
        ],
      })),
    };
    expect(
      validateCard(bad as never)
        .map((i) => i.message)
        .join('|'),
    ).toMatch(/life total/);
  });
});

describe('a loss by a state-based action is replaced (CR 704.5a, 614.1a)', () => {
  const lethal = () => {
    const g = scenario()
      .seat(0)
      .life(3)
      .library(...LIBRARY)
      .battlefield(RELIC)
      .seat(1)
      .library(...LIBRARY)
      .hand(BOLT)
      .battlefield('Mountain')
      .at('precombatMain', { active: 1 })
      .build();
    g.act(1).cast(BOLT, { targets: [{ player: 0 }], pay: true });
    g.passAll();
    return g;
  };

  test('0 life: the permanent is exiled, the life total becomes 1, and the player stays in the game', () => {
    const g = lethal();
    g.expect.hasLost(0, false);
    g.expect.life(0, 1);
    g.expect.zone(RELIC, 'exile', { seat: 0 });
    expect(g.state.result).toBeNull();
    g.expect.eventLog([{ kind: 'lifeChanged', seat: 0, from: 0, to: 1 }], { partial: true });
  });

  test('a player with no such permanent loses as before', () => {
    const g = scenario()
      .seat(0)
      .life(3)
      .library(...LIBRARY)
      .seat(1)
      .library(...LIBRARY)
      .hand(BOLT)
      .battlefield('Mountain')
      .at('precombatMain', { active: 1 })
      .build();
    g.act(1).cast(BOLT, { targets: [{ player: 0 }], pay: true });
    g.passAll();
    g.expect.hasLost(0, true);
  });

  test('the permanent of another player replaces nothing for this one', () => {
    const g = scenario()
      .seat(0)
      .life(3)
      .library(...LIBRARY)
      .seat(1)
      .library(...LIBRARY)
      .hand(BOLT)
      .battlefield('Mountain', RELIC)
      .at('precombatMain', { active: 1 })
      .build();
    g.act(1).cast(BOLT, { targets: [{ player: 0 }], pay: true });
    g.passAll();
    g.expect.hasLost(0, true);
    g.expect.zone(RELIC, 'battlefield', { seat: 1 });
  });

  test('the life total becomes the number of the card, from more or less', () => {
    const g = scenario()
      .seat(0)
      .life(3)
      .library(...LIBRARY)
      .battlefield(RELIC_TWO)
      .seat(1)
      .library(...LIBRARY)
      .hand(BOLT)
      .battlefield('Mountain')
      .at('precombatMain', { active: 1 })
      .build();
    g.act(1).cast(BOLT, { targets: [{ player: 0 }], pay: true });
    g.passAll();
    g.expect.life(0, 3);
    g.expect.hasLost(0, false);
  });

  test('ten poison counters are not undone: the player loses at the next check once the permanent is gone', () => {
    const g = scenario()
      .seat(0)
      .poison(10)
      .library(...LIBRARY)
      .battlefield(RELIC)
      .seat(1)
      .library(...LIBRARY)
      .at('precombatMain', { active: 1 })
      .build();
    g.act(1).pass();
    g.expect.zone(RELIC, 'exile', { seat: 0 });
    g.expect.hasLost(0, true);
  });
});

describe('a loss by an effect is replaced (CR 104.3e)', () => {
  test('"each opponent loses the game": the opponent with the permanent stays at the life total of the card', () => {
    const g = scenario()
      .seat(0)
      .library(...LIBRARY)
      .battlefield(HERALD)
      .seat(1)
      .library(...LIBRARY)
      .battlefield(RELIC_TWO)
      .at('precombatMain', { active: 0 })
      .build();
    g.advanceTo('end');
    g.passAll();
    g.expect.hasLost(1, false);
    g.expect.life(1, 3);
    g.expect.zone(RELIC_TWO, 'exile', { seat: 1 });
    expect(g.state.result).toBeNull();
  });

  test('with three opponents, only the one with the permanent is saved', () => {
    const g = scenario({ seats: 3 })
      .seat(0)
      .library(...LIBRARY)
      .battlefield(HERALD)
      .seat(1)
      .library(...LIBRARY)
      .battlefield(RELIC)
      .seat(2)
      .library(...LIBRARY)
      .at('precombatMain', { active: 0 })
      .build();
    g.advanceTo('end');
    g.passAll();
    g.expect.hasLost(1, false);
    g.expect.hasLost(2, true);
    expect(g.state.result).toBeNull();
  });
});
