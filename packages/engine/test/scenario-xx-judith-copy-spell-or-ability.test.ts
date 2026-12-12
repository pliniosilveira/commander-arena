// "Copy target instant spell, sorcery spell, activated ability, or triggered ability. You may choose new targets for the copy."
// (Return the Favor shape; CR 707.10, 707.10c, 113.3b, 113.3c, 115.1). Pins: one slot that takes an instant or sorcery spell or an ability of
// any player (not a creature spell), the copy belongs to the controller of the copying spell, and it may be aimed anew among three opponents.
// Cards are SYNTHETIC (src/cards/fixtures/synthetic-copies.ts, synthetic-copy-ability.ts) or real fixtures.
import { describe, expect, test } from 'vitest';
import { syntheticCard, validateCard } from '../src/index';
import { scenario } from '../src/testing/index';

const FAVOR = 'SYNTHETIC Favor Twin';
const PRICK = 'SYNTHETIC Prick Rod'; // {1},{T}: 1 damage to target player
const BOLT = 'SYNTHETIC Copy Bolt'; // {R} instant: 2 damage to any target
const BEARS = 'Grizzly Bears';
const LIBRARY = Array.from({ length: 10 }, () => 'Swamp');

const board = () =>
  scenario({ seats: 4 })
    .define(syntheticCard(PRICK))
    .seat(0)
    .library(...LIBRARY)
    .hand(FAVOR, BOLT, BEARS)
    .battlefield('Island', 'Island', 'Mountain', 'Forest', 'Forest')
    .seat(1)
    .library(...LIBRARY)
    .battlefield(PRICK, 'Mountain', 'Mountain')
    .seat(2)
    .library(...LIBRARY)
    .seat(3)
    .library(...LIBRARY)
    .at('precombatMain', { active: 0, turn: 3 })
    .build();

describe('copy target instant spell, sorcery spell, activated ability, or triggered ability', () => {
  test('the card passes the engine validation', () => {
    expect(validateCard(syntheticCard(FAVOR))).toEqual([]);
  });

  test("it copies an opponent's activated ability, which its controller aims anew among three opponents", () => {
    const g = board();
    g.act(0).pass();
    g.act(1).activate(PRICK, { targets: [{ player: 0 }], pay: true });
    g.act(1).pass();
    g.act(2).pass();
    g.act(3).pass();
    const ability = g.state.stack.at(-1) ?? '';
    g.act(0).cast(FAVOR, { targets: [ability], pay: true });
    g.passAll();
    g.expect.pending('targets', 0);
    g.act(0).chooseTargets({ player: 3 });
    g.passAll();
    g.expect.life(0, 39);
    g.expect.life(3, 39);
    g.expect.invariants();
  });

  test('it copies an instant spell', () => {
    const g = board();
    g.act(0).cast(BOLT, { targets: [{ player: 2 }], pay: true });
    g.act(0).cast(FAVOR, { targets: [{ name: BOLT, zone: 'stack' }], pay: true });
    g.passAll();
    g.act(0).chooseTargets({ player: 3 });
    g.passAll();
    g.expect.life(2, 38);
    g.expect.life(3, 38);
  });

  test('a creature spell is not a legal target', () => {
    const g = board();
    g.act(0).cast(BEARS, { pay: true });
    expect(() =>
      g.act(0).cast(FAVOR, { targets: [{ name: BEARS, zone: 'stack' }], pay: true }),
    ).toThrow();
  });
});
