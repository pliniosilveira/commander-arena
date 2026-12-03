// The Tricky Terrain deck (issue 117), miscellaneous group, Lair of the Hydra: "{X}{G}: Until end of turn, this land becomes an X/X green Hydra creature. It's still a land. X can't be
// 0." Read from the real card of the golden corpus and played through applyAction (CR 107.3a, 602.2b: X is announced as the ability is activated; 613.1d, 613.1e, 613.4b, 205.1b).
import { getLegalActions } from '@commander-arena/engine';
import { scenario } from '@commander-arena/engine/testing';
import { describe, expect, test } from 'vitest';
import { real } from './agatha-helpers';

const HYDRA = real('Lair of the Hydra');
const NAME = HYDRA.name;
const FILLER = Array.from({ length: 40 }, () => 'Island');

/** The index of the "{X}{G}" ability among the derived abilities of the land. */
const ABILITY = HYDRA.faces[0]?.abilities.findIndex((a) => a.kind === 'activated') ?? -1;

const game = (forests: number) =>
  scenario()
    .define(HYDRA)
    .seat(0)
    .library(...FILLER)
    .battlefield(NAME)
    .battlefield(...Array.from({ length: forests }, () => 'Forest'))
    .seat(1)
    .library(...FILLER)
    .at('precombatMain', { active: 0 })
    .build();

const offered = (g: ReturnType<typeof game>) =>
  getLegalActions(g.state, 0).some(
    (a) => a.kind === 'activate' && a.object === g.id(NAME) && a.abilityIndex === ABILITY,
  );

describe('Lair of the Hydra', () => {
  test('the ability has the flag of "X can\'t be 0"', () => {
    const ability = HYDRA.faces[0]?.abilities[ABILITY];
    expect(ability?.kind === 'activated' && ability.xNotZero).toBe(true);
  });

  test('it becomes an X/X green Hydra creature that is still a land (CR 613.4b, 205.1b)', () => {
    const g = game(4);
    g.act(0).activate(NAME, { ability: ABILITY, x: 3, pay: true });
    g.passAll();
    g.expect.derived(NAME, { types: ['land', 'creature'], colors: ['G'], subtypes: ['Hydra'] });
    g.expect.pt(NAME, 3, 3);
    g.expect.invariants();
  });

  test('X of one is a 1/1', () => {
    const g = game(2);
    g.act(0).activate(NAME, { ability: ABILITY, x: 1, pay: true });
    g.passAll();
    g.expect.pt(NAME, 1, 1);
  });

  test('X is bounded by the mana that can pay it: two Forests and the land itself allow an X of two at most', () => {
    const g = game(2);
    expect(() => g.act(0).activate(NAME, { ability: ABILITY, x: 3, pay: true })).toThrow();
  });

  test('X can not be announced as 0 (CR 107.3a)', () => {
    const g = game(2);
    expect(() => g.act(0).activate(NAME, { ability: ABILITY, x: 0, pay: true })).toThrow();
  });

  test('it is offered only when X = 1 can be paid', () => {
    expect(offered(game(1))).toBe(true);
    expect(offered(game(0))).toBe(false);
  });

  test('the effect ends at the cleanup step', () => {
    const g = game(3);
    g.act(0).activate(NAME, { ability: ABILITY, x: 2, pay: true });
    g.passAll();
    g.expect.derived(NAME, { types: ['land', 'creature'] });
    g.advanceTo('cleanup');
    g.expect.derived(NAME, { types: ['land'] });
  });
});
