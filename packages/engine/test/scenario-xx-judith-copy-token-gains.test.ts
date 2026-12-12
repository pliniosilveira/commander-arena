// "Copy target creature spell you control. The copy gains haste and \"At the beginning of the end step, sacrifice this token.\""
// (Choreographed Sparks shape; CR 707.10, 707.10f, 608.3f, 613.1f). Pins: the copy of a creature spell becomes a token as it
// resolves, has haste and the end step trigger for as long as it stays, and the original (a card) has neither.
// Cards are SYNTHETIC (src/cards/fixtures/synthetic-copies.ts) and the real Grizzly Bears.
import { describe, expect, test } from 'vitest';
import { type GameObject, syntheticCard, validateCard } from '../src/index';
import { derive } from '../src/rules/derive';
import { scenario } from '../src/testing/index';

const TWIN = 'SYNTHETIC Haste Twin';
const BEARS = 'Grizzly Bears';
const FILLER = Array.from({ length: 12 }, () => 'Plains');

const game = () =>
  scenario()
    .seat(0)
    .life(20)
    .hand(BEARS, TWIN)
    .battlefield('Forest', 'Forest', 'Mountain', 'Mountain')
    .library(...FILLER)
    .seat(1)
    .library(...FILLER)
    .build();

describe('the copy of a creature spell gains haste and a sacrifice at the end step (CR 707.10f, 613.1f)', () => {
  test('the card passes the engine validation', () => {
    expect(validateCard(syntheticCard(TWIN))).toEqual([]);
  });

  test('the token has haste, the card does not, and the token is sacrificed at the end step', () => {
    const g = game();
    g.act(0).cast(BEARS, { pay: true });
    g.act(0).cast(TWIN, { targets: [{ name: BEARS, zone: 'stack' }], pay: true });
    g.pass();
    g.pass(); // the instant resolves: the copy is on the stack
    g.pass();
    g.pass(); // the copy resolves: a token
    g.pass();
    g.pass(); // the original resolves
    const creatures = () =>
      g.state.battlefield
        .map((id) => g.state.objects[id])
        .filter(
          (o): o is GameObject => o !== undefined && derive(g.state, o).types.includes('creature'),
        );
    const hasHaste = (o: GameObject) =>
      derive(g.state, o).abilities.some((a) => a.kind === 'keyword' && a.keyword.kind === 'haste');
    expect(creatures()).toHaveLength(2);
    const token = creatures().find((o) => o.token !== null);
    const card = creatures().find((o) => o.token === null);
    expect(token).toBeDefined();
    expect(card).toBeDefined();
    if (token === undefined || card === undefined) return;
    expect(hasHaste(token)).toBe(true);
    expect(hasHaste(card)).toBe(false);
    g.advanceTo('end');
    g.pass();
    g.pass();
    expect(creatures().filter((o) => o.token !== null)).toHaveLength(0);
    expect(creatures()).toHaveLength(1);
  });
});
